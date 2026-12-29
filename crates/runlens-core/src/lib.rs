pub mod bundle;
pub mod cas;
pub mod db;
pub mod diff;
pub mod metrics;
pub mod models;
pub mod runner;
pub mod snapshot;
pub mod vault_mgr;

use std::path::{Path, PathBuf};
use thiserror::Error;

pub const RUNLENS_DIR: &str = ".runlens";
pub const DB_FILE: &str = "index.db";
pub const OBJECTS_DIR: &str = "objects";
pub const CONFIG_FILE: &str = "config.toml";
pub const IGNORE_FILE: &str = ".runlensignore";

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("RunLens is not initialized in this directory (run `runlens init` first)")]
    NotInitialized,

    #[error("run not found: {0}")]
    RunNotFound(String),

    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("security error: {0}")]
    Security(#[from] runlens_security::SecurityError),

    #[error("io error: {0}")]
    Io(#[from] std::io::Error),

    #[error("serialization error: {0}")]
    Serde(#[from] serde_json::Error),

    #[error("invalid bundle or state: {0}")]
    InvalidState(String),
}

/// Locates `.runlens` by walking up from `start_dir`.
pub fn find_workspace_root(start_dir: &Path) -> Result<PathBuf, CoreError> {
    let mut cur = start_dir.to_path_buf();
    loop {
        if cur.join(RUNLENS_DIR).is_dir() {
            return Ok(cur);
        }
        if !cur.pop() {
            return Err(CoreError::NotInitialized);
        }
    }
}

/// Initializes `.runlens/` directory, SQLite WAL database, and `.runlensignore`.
pub fn init_workspace(root: &Path) -> Result<PathBuf, CoreError> {
    let rl_dir = root.join(RUNLENS_DIR);
    std::fs::create_dir_all(rl_dir.join(OBJECTS_DIR))?;

    let db_path = rl_dir.join(DB_FILE);
    let _db = db::RunDatabase::open(&db_path)?;

    let cfg_path = rl_dir.join(CONFIG_FILE);
    if !cfg_path.exists() {
        let default_cfg = r#"# RunLens Project Configuration
[storage]
zstd_level = 3
max_artifact_size_mb = 256

[telemetry]
sample_interval_ms = 500

[security]
redact_secrets = true
"#;
        std::fs::write(&cfg_path, default_cfg)?;
    }

    let ignore_path = root.join(IGNORE_FILE);
    if !ignore_path.exists() {
        let default_ignore =
            ".git/\n.runlens/\nnode_modules/\ntarget/\n__pycache__/\n.venv/\nvenv/\n*.pyc\n*.tmp\n";
        std::fs::write(&ignore_path, default_ignore)?;
    }

    Ok(rl_dir)
}
