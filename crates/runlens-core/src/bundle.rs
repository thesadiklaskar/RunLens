use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use ulid::Ulid;

use runlens_security::audit::{compute_chain_hash, RunChainPayload};
use runlens_security::path_guard::safe_join_within;
use runlens_security::vault::VaultKey;

use crate::cas::CasStore;
use crate::db::RunDatabase;
use crate::models::{ArtifactEntry, RunDetails, RunRecord};
use crate::{CoreError, DB_FILE, OBJECTS_DIR, RUNLENS_DIR};

#[derive(Debug, Serialize, Deserialize)]
pub struct RunBundle {
    pub format_version: u32,
    pub details: RunDetails,
    /// Map of blake3_hash -> raw bytes (zstd-compressed when saved to file)
    pub blobs: BTreeMap<String, Vec<u8>>,
}

/// Exports a run and all its CAS blobs into a single zstd-compressed portable `.runlens` bundle.
pub fn export_bundle(
    db: &RunDatabase,
    cas: &CasStore,
    run_ref: &str,
    out_path: &Path,
    vault_key: Option<&VaultKey>,
) -> Result<(), CoreError> {
    let details = crate::diff::get_run_details(db, cas, run_ref, vault_key)?;
    let mut blobs = BTreeMap::new();

    for opt_hash in [
        details.run.code_diff_hash.as_ref(),
        details.run.env_hash.as_ref(),
        details.run.log_hash.as_ref(),
    ]
    .into_iter()
    .flatten()
    {
        if cas.exists(opt_hash) {
            blobs.insert(opt_hash.clone(), cas.get_bytes(opt_hash, vault_key)?);
        }
    }

    for art in &details.artifacts {
        if cas.exists(&art.blake3_hash) {
            blobs.insert(
                art.blake3_hash.clone(),
                cas.get_bytes(&art.blake3_hash, vault_key)?,
            );
        }
    }

    let bundle = RunBundle {
        format_version: 1,
        details,
        blobs,
    };
    let json_bytes = serde_json::to_vec(&bundle)?;
    let compressed = zstd::encode_all(json_bytes.as_slice(), 3)?;
    std::fs::write(out_path, compressed)?;
    Ok(())
}

/// Validates a `.runlens` bundle and guards against Zip-Slip path traversal.
pub fn inspect_bundle(bundle_path: &Path, project_root: &Path) -> Result<RunBundle, CoreError> {
    let compressed = std::fs::read(bundle_path)?;
    let json_bytes = zstd::decode_all(compressed.as_slice())?;
    let bundle: RunBundle = serde_json::from_slice(&json_bytes)?;

    for art in &bundle.details.artifacts {
        safe_join_within(project_root, &art.rel_path)?;
    }
    Ok(bundle)
}

/// Imports a `.runlens` bundle into the current workspace's SQLite + CAS store
/// with Zip-Slip path protection and fresh Merkle audit linking.
pub fn import_bundle(
    bundle_path: &Path,
    workspace_root: &Path,
    vault_key: Option<&VaultKey>,
) -> Result<i64, CoreError> {
    let bundle = inspect_bundle(bundle_path, workspace_root)?;
    let rl = workspace_root.join(RUNLENS_DIR);
    let mut db = RunDatabase::open(&rl.join(DB_FILE))?;
    let cas = CasStore::new(rl.join(OBJECTS_DIR));

    for bytes in bundle.blobs.values() {
        cas.put_bytes(bytes, vault_key)?;
    }

    let new_id = Ulid::new().to_string();
    let (seq_num, prev_chain_hash) = db.next_seq_and_prev_hash()?;
    let r = &bundle.details.run;

    let payload = RunChainPayload {
        run_id: &new_id,
        seq_num,
        command: &r.command,
        status: r.status.as_str(),
        git_commit: r.git_commit.as_deref(),
        code_diff_hash: r.code_diff_hash.as_deref(),
        env_hash: r.env_hash.as_deref(),
        started_at: &r.started_at,
        exit_code: r.exit_code,
    };
    let chain_hash = compute_chain_hash(&prev_chain_hash, &payload);

    let new_record = RunRecord {
        id: new_id.clone(),
        seq_num,
        status: r.status.clone(),
        command: r.command.clone(),
        working_dir: workspace_root.to_string_lossy().into_owned(),
        git_commit: r.git_commit.clone(),
        git_branch: r.git_branch.clone(),
        git_dirty: r.git_dirty,
        code_diff_hash: r.code_diff_hash.clone(),
        env_hash: r.env_hash.clone(),
        log_hash: r.log_hash.clone(),
        started_at: r.started_at.clone(),
        ended_at: r.ended_at.clone(),
        duration_ms: r.duration_ms,
        exit_code: r.exit_code,
        os_info: r.os_info.clone(),
        prev_chain_hash,
        chain_hash,
        notes: r.notes.clone(),
        tags: r.tags.clone(),
        metrics: r.metrics.clone(),
    };

    db.insert_run(&new_record)?;
    db.insert_params(&new_id, &bundle.details.params)?;
    db.insert_metrics(&new_id, &r.metrics)?;
    let new_arts: Vec<ArtifactEntry> = bundle
        .details
        .artifacts
        .iter()
        .map(|a| ArtifactEntry {
            id: Ulid::new().to_string(),
            run_id: new_id.clone(),
            ..a.clone()
        })
        .collect();
    db.insert_artifacts(&new_arts)?;
    db.insert_telemetry(&new_id, &bundle.details.telemetry)?;
    for t in &r.tags {
        db.add_tag(&new_id, t)?;
    }
    db.add_tag(&new_id, "imported")?;

    Ok(seq_num)
}
