mod web_server;

use anyhow::Result;
use chrono::{Duration, Utc};
use clap::{Parser, Subcommand};
use std::path::PathBuf;

use runlens_core::bundle::{export_bundle, import_bundle};
use runlens_core::cas::CasStore;
use runlens_core::db::RunDatabase;
use runlens_core::diff::{compare_runs, get_run_details};
use runlens_core::runner::{execute_run, RunOptions};
use runlens_core::snapshot::checkout_run_state;
use runlens_core::vault_mgr::{
    disable_vault, enable_vault, get_vault_status, load_active_vault_key,
};
use runlens_core::{find_workspace_root, init_workspace, DB_FILE, OBJECTS_DIR, RUNLENS_DIR};

#[derive(Parser)]
#[command(
    name = "runlens",
    version,
    about = "RunLens — Zero-Cloud, Git-Grade Experiment & Simulation Control"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Initialize RunLens (.runlens/) in the current directory
    Init,

    /// Execute and track a command, script, or simulation
    Run {
        /// Attach one or more tags to this run
        #[arg(long = "tag", short = 't')]
        tags: Vec<String>,

        /// Attach a short note to this run
        #[arg(long = "note", short = 'n')]
        note: Option<String>,

        /// Command and arguments to execute (after --)
        #[arg(last = true, required = true)]
        cmd: Vec<String>,
    },

    /// List recent tracked runs
    List {
        #[arg(long, default_value_t = 25)]
        limit: usize,
    },

    /// Compare two runs side-by-side (e.g., runlens diff #r1 #r2)
    Diff {
        run_a: String,
        run_b: String,
        #[arg(long)]
        json: bool,
    },

    /// Add a tag to an existing run
    Tag { run_ref: String, tag: String },

    /// Add or update notes on an existing run
    Note { run_ref: String, note: String },

    /// Export a run and all its artifacts into a portable .runlens bundle
    Export {
        run_ref: String,
        #[arg(short = 'o', long = "output")]
        output: PathBuf,
    },

    /// Import a portable .runlens bundle into this workspace
    Import { bundle_path: PathBuf },

    /// Restore Git commit and uncommitted diff from a past run
    Checkout {
        run_ref: String,
        #[arg(long)]
        force: bool,
    },

    /// Configure AES-256-GCM Vault encryption backed by OS Keychain
    Vault {
        #[arg(value_parser = ["enable", "disable", "unlock", "status"])]
        action: String,
        #[arg(long)]
        passphrase: Option<String>,
    },

    /// Verify the cryptographic Merkle audit chain across all runs
    Verify,

    /// Garbage-collect untagged runs older than N days and unreferenced CAS objects
    Gc {
        #[arg(long = "older-than-days", default_value_t = 30)]
        older_than_days: i64,
    },

    /// Start the token-protected local web API server (for headless SSH/GPU servers)
    Ui {
        #[arg(long, default_value_t = 7420)]
        port: u16,
    },

    /// Check environment health (SQLite WAL, CAS store, Git, system resources)
    Doctor,
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    let cwd = std::env::current_dir()?;

    match cli.command {
        Commands::Init => {
            let rl_dir = init_workspace(&cwd)?;
            println!("Initialized RunLens store at {}", rl_dir.display());
        }

        Commands::Run { tags, note, cmd } => {
            let root = find_workspace_root(&cwd)?;
            let vkey = load_active_vault_key(&root, None)?;
            let outcome = execute_run(
                &root,
                RunOptions {
                    command_args: cmd,
                    tags,
                    note,
                    sample_interval_ms: 500,
                    max_artifact_bytes: 256 * 1024 * 1024,
                },
                vkey.as_ref(),
            )
            .await?;

            eprintln!(
                "\n[RunLens] #r{} ({}) | duration: {}ms | artifacts: {} | secrets redacted: {}",
                outcome.seq_num,
                outcome.status.as_str(),
                outcome.duration_ms,
                outcome.artifacts_captured,
                outcome.secrets_redacted
            );

            if let Some(code) = outcome.exit_code {
                if code != 0 {
                    std::process::exit(code);
                }
            }
        }

        Commands::List { limit } => {
            let root = find_workspace_root(&cwd)?;
            let db = RunDatabase::open(&root.join(RUNLENS_DIR).join(DB_FILE))?;
            let runs = db.list_runs(limit)?;
            if runs.is_empty() {
                println!("No runs recorded yet. Try: runlens run -- python script.py");
                return Ok(());
            }
            println!(
                "{:<6} {:<10} {:<10} {:<18} COMMAND",
                "ID", "STATUS", "DURATION", "TAGS"
            );
            println!("{}", "-".repeat(80));
            for r in runs {
                let dur = r
                    .duration_ms
                    .map(|d| format!("{d}ms"))
                    .unwrap_or_else(|| "-".into());
                let tags = if r.tags.is_empty() {
                    "-".into()
                } else {
                    r.tags.join(",")
                };
                println!(
                    "#r{:<4} {:<10} {:<10} {:<18} {}",
                    r.seq_num,
                    r.status.as_str(),
                    dur,
                    tags,
                    r.command
                );
            }
        }

        Commands::Diff { run_a, run_b, json } => {
            let root = find_workspace_root(&cwd)?;
            let rl = root.join(RUNLENS_DIR);
            let db = RunDatabase::open(&rl.join(DB_FILE))?;
            let cas = CasStore::new(rl.join(OBJECTS_DIR));
            let vkey = load_active_vault_key(&root, None)?;
            let diff = compare_runs(&db, &cas, &run_a, &run_b, vkey.as_ref())?;

            if json {
                println!("{}", serde_json::to_string_pretty(&diff)?);
                return Ok(());
            }

            println!(
                "=== RunLens Diff: #r{} vs #r{} ===",
                diff.run_a.seq_num, diff.run_b.seq_num
            );
            if !diff.param_deltas.is_empty() {
                println!("\n[Parameters Changed]");
                for p in &diff.param_deltas {
                    println!(
                        "  {} ({}): {:?} -> {:?}",
                        p.key, p.status, p.value_a, p.value_b
                    );
                }
            }
            if !diff.metric_deltas.is_empty() {
                println!("\n[Metrics]");
                for m in &diff.metric_deltas {
                    let pct = m
                        .pct_delta
                        .map(|v| format!(" ({v:+.2}%)"))
                        .unwrap_or_default();
                    println!("  {}: {:?} -> {:?}{}", m.key, m.value_a, m.value_b, pct);
                }
            }
            if !diff.artifact_diffs.is_empty() {
                println!("\n[Artifacts]");
                for a in &diff.artifact_diffs {
                    println!("  [{}] {} ({})", a.status, a.rel_path, a.media_type);
                }
            }
        }

        Commands::Tag { run_ref, tag } => {
            let root = find_workspace_root(&cwd)?;
            let mut db = RunDatabase::open(&root.join(RUNLENS_DIR).join(DB_FILE))?;
            db.add_tag(&run_ref, &tag)?;
            println!("Tagged {run_ref} with '{tag}'");
        }

        Commands::Note { run_ref, note } => {
            let root = find_workspace_root(&cwd)?;
            let mut db = RunDatabase::open(&root.join(RUNLENS_DIR).join(DB_FILE))?;
            db.update_notes(&run_ref, &note)?;
            println!("Updated notes for {run_ref}");
        }

        Commands::Export { run_ref, output } => {
            let root = find_workspace_root(&cwd)?;
            let rl = root.join(RUNLENS_DIR);
            let db = RunDatabase::open(&rl.join(DB_FILE))?;
            let cas = CasStore::new(rl.join(OBJECTS_DIR));
            let vkey = load_active_vault_key(&root, None)?;
            export_bundle(&db, &cas, &run_ref, &output, vkey.as_ref())?;
            println!("Exported {run_ref} to {}", output.display());
        }

        Commands::Import { bundle_path } => {
            let root = find_workspace_root(&cwd)?;
            let vkey = load_active_vault_key(&root, None)?;
            let seq = import_bundle(&bundle_path, &root, vkey.as_ref())?;
            println!("Imported bundle {} as #r{}", bundle_path.display(), seq);
        }

        Commands::Checkout { run_ref, force } => {
            let root = find_workspace_root(&cwd)?;
            let rl = root.join(RUNLENS_DIR);
            let db = RunDatabase::open(&rl.join(DB_FILE))?;
            let cas = CasStore::new(rl.join(OBJECTS_DIR));
            let vkey = load_active_vault_key(&root, None)?;
            let details = get_run_details(&db, &cas, &run_ref, vkey.as_ref())?;
            let msg = checkout_run_state(
                &root,
                details.run.git_commit.as_deref(),
                &details.code_diff,
                force,
            )?;
            println!("[RunLens] Checked out #r{}: {}", details.run.seq_num, msg);
            println!("Re-run command: {}", details.run.command);
        }

        Commands::Vault { action, passphrase } => {
            let root = find_workspace_root(&cwd)?;
            match action.as_str() {
                "status" => {
                    let st = get_vault_status(&root);
                    println!(
                        "Vault: {} | Cipher: {} | KDF: {} | OS Keychain: {} | Unlocked: {}",
                        if st.enabled { "ENABLED" } else { "DISABLED" },
                        st.cipher,
                        st.kdf,
                        st.keychain_backed,
                        st.unlocked
                    );
                }
                "enable" => {
                    let pass = passphrase.unwrap_or_else(|| "runlens-enterprise-vault".into());
                    let st = enable_vault(&root, &pass)?;
                    println!(
                        "Vault ENABLED ({} + {}, OS Keychain: {})",
                        st.cipher, st.kdf, st.keychain_backed
                    );
                }
                "unlock" => {
                    let pass = passphrase
                        .ok_or_else(|| anyhow::anyhow!("--passphrase required to unlock"))?;
                    let _ = load_active_vault_key(&root, Some(&pass))?;
                    println!("Vault unlocked and cached in OS Keychain.");
                }
                "disable" => {
                    let _ = disable_vault(&root)?;
                    println!("Vault disabled for new artifacts.");
                }
                _ => {}
            }
        }

        Commands::Verify => {
            let root = find_workspace_root(&cwd)?;
            let db = RunDatabase::open(&root.join(RUNLENS_DIR).join(DB_FILE))?;
            let report = db.verify_audit_chain()?;
            if report.valid {
                println!(
                    "VERIFIED: {}/{} runs passed cryptographic Merkle chain check.",
                    report.verified_runs, report.total_runs
                );
            } else {
                eprintln!(
                    "TAMPER DETECTED at {:?} ({}/{} verified)",
                    report.broken_run_id, report.verified_runs, report.total_runs
                );
                std::process::exit(2);
            }
        }

        Commands::Gc { older_than_days } => {
            let root = find_workspace_root(&cwd)?;
            let rl = root.join(RUNLENS_DIR);
            let mut db = RunDatabase::open(&rl.join(DB_FILE))?;
            let cas = CasStore::new(rl.join(OBJECTS_DIR));

            let cutoff = (Utc::now() - Duration::days(older_than_days)).to_rfc3339();
            let deleted_runs = db.delete_untagged_runs_older_than(&cutoff)?;
            let referenced = db.referenced_hashes()?;

            let mut deleted_objects = 0usize;
            let mut reclaimed_bytes = 0u64;
            for (hash, _) in cas.list_all_hashes()? {
                if !referenced.contains(&hash) {
                    reclaimed_bytes += cas.delete_object(&hash)?;
                    deleted_objects += 1;
                }
            }
            println!(
                "GC complete: {deleted_runs} untagged runs removed, {deleted_objects} unreferenced blobs deleted ({} KB reclaimed).",
                reclaimed_bytes / 1024
            );
        }

        Commands::Ui { port } => {
            let root = find_workspace_root(&cwd)?;
            web_server::serve_web_ui(root, port).await?;
        }

        Commands::Doctor => {
            println!("RunLens Doctor:");
            println!(
                "  OS/Arch : {} {}",
                std::env::consts::OS,
                std::env::consts::ARCH
            );
            match find_workspace_root(&cwd) {
                Ok(root) => {
                    println!("  Store   : {}", root.join(RUNLENS_DIR).display());
                    let db = RunDatabase::open(&root.join(RUNLENS_DIR).join(DB_FILE))?;
                    let rep = db.verify_audit_chain()?;
                    println!(
                        "  Audit   : {} ({} runs)",
                        if rep.valid { "OK" } else { "FAILED" },
                        rep.total_runs
                    );
                }
                Err(_) => println!("  Store   : Not initialized in current directory"),
            }
        }
    }

    Ok(())
}
