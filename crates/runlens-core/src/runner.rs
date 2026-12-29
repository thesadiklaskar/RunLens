use chrono::Utc;
use std::collections::BTreeMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use sysinfo::System;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use ulid::Ulid;

use runlens_security::audit::{compute_chain_hash, RunChainPayload};
use runlens_security::redactor::SecretRedactor;
use runlens_security::vault::VaultKey;

use crate::cas::CasStore;
use crate::db::RunDatabase;
use crate::metrics::{extract_metrics, parse_cli_params};
use crate::models::{ArtifactEntry, RunRecord, RunStatus, TelemetrySample};
use crate::snapshot::{capture_git_snapshot, classify_media_type, snapshot_workspace_files};
use crate::{CoreError, DB_FILE, OBJECTS_DIR, RUNLENS_DIR};

pub struct RunOptions {
    pub command_args: Vec<String>,
    pub tags: Vec<String>,
    pub note: Option<String>,
    pub sample_interval_ms: u64,
    pub max_artifact_bytes: u64,
}

pub struct RunOutcome {
    pub run_id: String,
    pub seq_num: i64,
    pub status: RunStatus,
    pub exit_code: Option<i32>,
    pub duration_ms: i64,
    pub artifacts_captured: usize,
    pub secrets_redacted: usize,
}

/// Executes a command under RunLens supervision, streaming output in real time,
/// sampling hardware telemetry, redacting secrets, and atomically persisting to SQLite + CAS.
pub async fn execute_run(
    workspace_root: &Path,
    opts: RunOptions,
    vault_key: Option<&VaultKey>,
) -> Result<RunOutcome, CoreError> {
    if opts.command_args.is_empty() {
        return Err(CoreError::InvalidState("no command provided".to_string()));
    }

    let rl_dir = workspace_root.join(RUNLENS_DIR);
    let mut db = RunDatabase::open(&rl_dir.join(DB_FILE))?;
    let cas = CasStore::new(rl_dir.join(OBJECTS_DIR));
    let redactor = SecretRedactor::new();

    let run_id = Ulid::new().to_string();
    let (seq_num, prev_chain_hash) = db.next_seq_and_prev_hash()?;
    let started_at = Utc::now().to_rfc3339();
    let timer = Instant::now();

    // 1. Capture & redact command string + CLI params
    let raw_cmd = opts.command_args.join(" ");
    let cmd_redacted = redactor.redact_text(&raw_cmd);
    let cli_params = parse_cli_params(&opts.command_args[1..]);

    // 2. Capture & redact environment variables
    let raw_env: BTreeMap<String, String> = std::env::vars().collect();
    let (clean_env, env_redactions) = redactor.redact_env(&raw_env);
    let env_json = serde_json::to_vec_pretty(&clean_env)?;
    let env_blob = cas.put_bytes(&env_json, vault_key)?;

    // 3. Capture & redact Git snapshot
    let git_snap = capture_git_snapshot(workspace_root);
    let diff_redacted = redactor.redact_text(&git_snap.diff_text);
    let code_diff_hash = if !diff_redacted.sanitized.is_empty() {
        Some(
            cas.put_bytes(diff_redacted.sanitized.as_bytes(), vault_key)?
                .blake3_hash,
        )
    } else {
        None
    };

    // 4. Pre-run workspace file snapshot
    let pre_files = snapshot_workspace_files(workspace_root, opts.max_artifact_bytes);

    let os_info = format!("{} {}", std::env::consts::OS, std::env::consts::ARCH);
    let initial_payload = RunChainPayload {
        run_id: &run_id,
        seq_num,
        command: &cmd_redacted.sanitized,
        status: RunStatus::Running.as_str(),
        git_commit: git_snap.commit.as_deref(),
        code_diff_hash: code_diff_hash.as_deref(),
        env_hash: Some(&env_blob.blake3_hash),
        started_at: &started_at,
        exit_code: None,
    };
    let initial_chain = compute_chain_hash(&prev_chain_hash, &initial_payload);

    let record = RunRecord {
        id: run_id.clone(),
        seq_num,
        status: RunStatus::Running,
        command: cmd_redacted.sanitized.clone(),
        working_dir: workspace_root.to_string_lossy().into_owned(),
        git_commit: git_snap.commit.clone(),
        git_branch: git_snap.branch.clone(),
        git_dirty: git_snap.dirty,
        code_diff_hash: code_diff_hash.clone(),
        env_hash: Some(env_blob.blake3_hash.clone()),
        log_hash: None,
        started_at: started_at.clone(),
        ended_at: None,
        duration_ms: None,
        exit_code: None,
        os_info,
        prev_chain_hash: prev_chain_hash.clone(),
        chain_hash: initial_chain,
        notes: opts.note.clone(),
        tags: opts.tags.clone(),
        metrics: Vec::new(),
    };

    db.insert_run(&record)?;
    db.insert_params(&run_id, &cli_params)?;
    db.insert_redactions(&run_id, "cli", &cmd_redacted.events, &started_at)?;
    db.insert_redactions(&run_id, "env", &env_redactions, &started_at)?;
    db.insert_redactions(&run_id, "diff", &diff_redacted.events, &started_at)?;
    for tag in &opts.tags {
        db.add_tag(&run_id, tag)?;
    }

    // 5. Spawn child process (record wall-clock start for fresh metrics.json check)
    let run_sys_start = std::time::SystemTime::now();
    let mut cmd = Command::new(&opts.command_args[0]);
    cmd.args(&opts.command_args[1..])
        .current_dir(workspace_root)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| {
        CoreError::InvalidState(format!("failed to spawn '{}': {e}", opts.command_args[0]))
    })?;

    let stdout_pipe = child.stdout.take().expect("stdout piped");
    let stderr_pipe = child.stderr.take().expect("stderr piped");

    let log_buf = Arc::new(Mutex::new(String::new()));
    let log_buf_out = Arc::clone(&log_buf);
    let log_buf_err = Arc::clone(&log_buf);

    let out_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stdout_pipe).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            println!("{line}");
            if let Ok(mut buf) = log_buf_out.lock() {
                buf.push_str(&line);
                buf.push('\n');
            }
        }
    });

    let err_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr_pipe).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            eprintln!("{line}");
            if let Ok(mut buf) = log_buf_err.lock() {
                buf.push_str("[stderr] ");
                buf.push_str(&line);
                buf.push('\n');
            }
        }
    });

    // 6. Background hardware telemetry sampler
    let telemetry_samples = Arc::new(Mutex::new(Vec::<TelemetrySample>::new()));
    let tele_ref = Arc::clone(&telemetry_samples);
    let (stop_tx, mut stop_rx) = tokio::sync::oneshot::channel::<()>();
    let interval_ms = opts.sample_interval_ms.clamp(150, 500);

    let tele_task = tokio::spawn(async move {
        let mut sys = System::new_all();
        let nvml = nvml_wrapper::Nvml::init().ok();

        let record_sample = |sys: &mut System,
                             nvml_opt: Option<&nvml_wrapper::Nvml>,
                             vec_mutex: &Arc<Mutex<Vec<TelemetrySample>>>,
                             elapsed_ms: i64| {
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            let cpu_pct = sys.global_cpu_usage() as f64;
            let ram_mb = (sys.used_memory() as f64) / (1024.0 * 1024.0);

            let (gpu_pct, vram_mb) = if let Some(nv) = nvml_opt {
                if let Ok(dev) = nv.device_by_index(0) {
                    let g_pct = dev.utilization_rates().ok().map(|u| u.gpu as f64);
                    let v_mb = dev
                        .memory_info()
                        .ok()
                        .map(|m| (m.used as f64) / (1024.0 * 1024.0));
                    (g_pct, v_mb)
                } else {
                    (None, None)
                }
            } else {
                (None, None)
            };

            if let Ok(mut vec) = vec_mutex.lock() {
                vec.push(TelemetrySample {
                    ts_offset_ms: elapsed_ms,
                    cpu_pct,
                    ram_mb,
                    gpu_pct,
                    vram_mb,
                });
            }
        };

        record_sample(
            &mut sys,
            nvml.as_ref(),
            &tele_ref,
            timer.elapsed().as_millis() as i64,
        );
        loop {
            tokio::select! {
                _ = tokio::time::sleep(std::time::Duration::from_millis(interval_ms)) => {
                    record_sample(&mut sys, nvml.as_ref(), &tele_ref, timer.elapsed().as_millis() as i64);
                }
                _ = &mut stop_rx => {
                    record_sample(&mut sys, nvml.as_ref(), &tele_ref, timer.elapsed().as_millis() as i64);
                    break;
                }
            }
        }
    });

    // 7. Wait for child or Ctrl+C
    let mut was_cancelled = false;
    let exit_status = tokio::select! {
        res = child.wait() => Some(res?),
        _ = tokio::signal::ctrl_c() => {
            was_cancelled = true;
            let _ = child.kill().await;
            None
        }
    };

    let _ = stop_tx.send(());
    let _ = tokio::join!(out_task, err_task, tele_task);

    let duration_ms = timer.elapsed().as_millis() as i64;
    let ended_at = Utc::now().to_rfc3339();
    let exit_code = exit_status.and_then(|s| s.code());
    let final_status = if was_cancelled {
        RunStatus::Cancelled
    } else if exit_code == Some(0) {
        RunStatus::Success
    } else {
        RunStatus::Failed
    };

    // 8. Scrub & store captured logs
    let raw_log = log_buf.lock().map(|g| g.clone()).unwrap_or_default();
    let log_redacted = redactor.redact_text(&raw_log);
    let log_blob = cas.put_bytes(log_redacted.sanitized.as_bytes(), vault_key)?;
    db.insert_redactions(&run_id, "stdout", &log_redacted.events, &ended_at)?;

    // 9. Parse metrics from scrubbed stdout + fresh JSON files
    let metrics = extract_metrics(&log_redacted.sanitized, workspace_root, run_sys_start);
    db.insert_metrics(&run_id, &metrics)?;

    // 10. Post-run workspace file diff -> capture new/modified artifacts into CAS
    let post_files = snapshot_workspace_files(workspace_root, opts.max_artifact_bytes);
    let mut artifacts = Vec::new();
    for (rel_path, fp) in &post_files {
        let change_type = match pre_files.get(rel_path) {
            None => Some("created"),
            Some(old_fp) if old_fp != fp => Some("modified"),
            _ => None,
        };
        if let Some(ct) = change_type {
            let full_path = workspace_root.join(rel_path);
            if let Ok(blob) = cas.put_file(&full_path, vault_key) {
                artifacts.push(ArtifactEntry {
                    id: Ulid::new().to_string(),
                    run_id: run_id.clone(),
                    rel_path: rel_path.clone(),
                    media_type: classify_media_type(rel_path).to_string(),
                    blake3_hash: blob.blake3_hash,
                    raw_size: blob.raw_size as i64,
                    compressed_size: blob.compressed_size as i64,
                    change_type: ct.to_string(),
                });
            }
        }
    }
    let artifacts_captured = artifacts.len();
    db.insert_artifacts(&artifacts)?;

    let samples = telemetry_samples
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    db.insert_telemetry(&run_id, &samples)?;

    // 11. Finalize Merkle chain hash
    let final_payload = RunChainPayload {
        run_id: &run_id,
        seq_num,
        command: &cmd_redacted.sanitized,
        status: final_status.as_str(),
        git_commit: git_snap.commit.as_deref(),
        code_diff_hash: code_diff_hash.as_deref(),
        env_hash: Some(&env_blob.blake3_hash),
        started_at: &started_at,
        exit_code,
    };
    let final_chain = compute_chain_hash(&prev_chain_hash, &final_payload);

    db.finalize_run(
        &run_id,
        final_status.clone(),
        &ended_at,
        duration_ms,
        exit_code,
        Some(&log_blob.blake3_hash),
        &final_chain,
    )?;

    let secrets_redacted = cmd_redacted.events.iter().map(|e| e.count).sum::<usize>()
        + env_redactions.iter().map(|e| e.count).sum::<usize>()
        + diff_redacted.events.iter().map(|e| e.count).sum::<usize>()
        + log_redacted.events.iter().map(|e| e.count).sum::<usize>();

    Ok(RunOutcome {
        run_id,
        seq_num,
        status: final_status,
        exit_code,
        duration_ms,
        artifacts_captured,
        secrets_redacted,
    })
}
