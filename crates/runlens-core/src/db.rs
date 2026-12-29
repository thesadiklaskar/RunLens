use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashSet;
use std::path::Path;

use runlens_security::audit::{compute_chain_hash, RunChainPayload, GENESIS_HASH};

use crate::models::{
    ArtifactEntry, MetricEntry, ParamEntry, RedactionLogEntry, RunRecord, RunStatus,
    TelemetrySample, VerifyReport,
};
use crate::CoreError;

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS schema_meta (
    version INTEGER PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    seq_num INTEGER NOT NULL UNIQUE,
    status TEXT NOT NULL,
    command TEXT NOT NULL,
    working_dir TEXT NOT NULL,
    git_commit TEXT,
    git_branch TEXT,
    git_dirty INTEGER NOT NULL DEFAULT 0,
    code_diff_hash TEXT,
    env_hash TEXT,
    log_hash TEXT,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    duration_ms INTEGER,
    exit_code INTEGER,
    os_info TEXT NOT NULL,
    prev_chain_hash TEXT NOT NULL,
    chain_hash TEXT NOT NULL,
    notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_seq ON runs(seq_num DESC);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);

CREATE TABLE IF NOT EXISTS params (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    source TEXT NOT NULL,
    PRIMARY KEY (run_id, key, source)
);

CREATE TABLE IF NOT EXISTS metrics (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value_num REAL,
    value_text TEXT,
    unit TEXT,
    source TEXT NOT NULL,
    PRIMARY KEY (run_id, key)
);

CREATE TABLE IF NOT EXISTS artifacts (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    rel_path TEXT NOT NULL,
    media_type TEXT NOT NULL,
    blake3_hash TEXT NOT NULL,
    raw_size INTEGER NOT NULL,
    compressed_size INTEGER NOT NULL,
    change_type TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artifacts_run ON artifacts(run_id);

CREATE TABLE IF NOT EXISTS telemetry_samples (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    ts_offset_ms INTEGER NOT NULL,
    cpu_pct REAL NOT NULL,
    ram_mb REAL NOT NULL,
    gpu_pct REAL,
    vram_mb REAL
);

CREATE TABLE IF NOT EXISTS tags (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (run_id, tag)
);

CREATE TABLE IF NOT EXISTS redaction_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    rule_name TEXT NOT NULL,
    location TEXT NOT NULL,
    count INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
"#;

pub struct RunDatabase {
    conn: Connection,
}

impl RunDatabase {
    pub fn open(db_path: &Path) -> Result<Self, CoreError> {
        let conn = Connection::open(db_path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA foreign_keys = ON;
            ",
        )?;
        conn.execute_batch(SCHEMA_SQL)?;
        conn.execute("INSERT OR IGNORE INTO schema_meta (version) VALUES (1)", [])?;
        Ok(Self { conn })
    }

    pub fn next_seq_and_prev_hash(&self) -> Result<(i64, String), CoreError> {
        let row: Option<(i64, String)> = self
            .conn
            .query_row(
                "SELECT seq_num, chain_hash FROM runs ORDER BY seq_num DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match row {
            Some((seq, hash)) => Ok((seq + 1, hash)),
            None => Ok((1, GENESIS_HASH.to_string())),
        }
    }

    pub fn insert_run(&mut self, run: &RunRecord) -> Result<(), CoreError> {
        self.conn.execute(
            "INSERT INTO runs (
                id, seq_num, status, command, working_dir,
                git_commit, git_branch, git_dirty, code_diff_hash, env_hash, log_hash,
                started_at, ended_at, duration_ms, exit_code, os_info,
                prev_chain_hash, chain_hash, notes
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
            params![
                run.id,
                run.seq_num,
                run.status.as_str(),
                run.command,
                run.working_dir,
                run.git_commit,
                run.git_branch,
                run.git_dirty as i32,
                run.code_diff_hash,
                run.env_hash,
                run.log_hash,
                run.started_at,
                run.ended_at,
                run.duration_ms,
                run.exit_code,
                run.os_info,
                run.prev_chain_hash,
                run.chain_hash,
                run.notes,
            ],
        )?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn finalize_run(
        &mut self,
        run_id: &str,
        status: RunStatus,
        ended_at: &str,
        duration_ms: i64,
        exit_code: Option<i32>,
        log_hash: Option<&str>,
        chain_hash: &str,
    ) -> Result<(), CoreError> {
        self.conn.execute(
            "UPDATE runs SET status = ?1, ended_at = ?2, duration_ms = ?3, exit_code = ?4, log_hash = ?5, chain_hash = ?6 WHERE id = ?7",
            params![status.as_str(), ended_at, duration_ms, exit_code, log_hash, chain_hash, run_id],
        )?;
        Ok(())
    }

    pub fn insert_params(&mut self, run_id: &str, items: &[ParamEntry]) -> Result<(), CoreError> {
        let tx = self.conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT OR REPLACE INTO params (run_id, key, value, source) VALUES (?1, ?2, ?3, ?4)",
            )?;
            for p in items {
                stmt.execute(params![run_id, p.key, p.value, p.source])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn insert_metrics(&mut self, run_id: &str, items: &[MetricEntry]) -> Result<(), CoreError> {
        let tx = self.conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT OR REPLACE INTO metrics (run_id, key, value_num, value_text, unit, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )?;
            for m in items {
                stmt.execute(params![
                    run_id,
                    m.key,
                    m.value_num,
                    m.value_text,
                    m.unit,
                    m.source
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn insert_artifacts(&mut self, items: &[ArtifactEntry]) -> Result<(), CoreError> {
        let tx = self.conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO artifacts (id, run_id, rel_path, media_type, blake3_hash, raw_size, compressed_size, change_type) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            )?;
            for a in items {
                stmt.execute(params![
                    a.id,
                    a.run_id,
                    a.rel_path,
                    a.media_type,
                    a.blake3_hash,
                    a.raw_size,
                    a.compressed_size,
                    a.change_type
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn insert_telemetry(
        &mut self,
        run_id: &str,
        samples: &[TelemetrySample],
    ) -> Result<(), CoreError> {
        let tx = self.conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO telemetry_samples (run_id, ts_offset_ms, cpu_pct, ram_mb, gpu_pct, vram_mb) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )?;
            for s in samples {
                stmt.execute(params![
                    run_id,
                    s.ts_offset_ms,
                    s.cpu_pct,
                    s.ram_mb,
                    s.gpu_pct,
                    s.vram_mb
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn insert_redactions(
        &mut self,
        run_id: &str,
        location: &str,
        events: &[runlens_security::redactor::RedactionEvent],
        created_at: &str,
    ) -> Result<(), CoreError> {
        if events.is_empty() {
            return Ok(());
        }
        let tx = self.conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO redaction_events (run_id, rule_name, location, count, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            )?;
            for ev in events {
                stmt.execute(params![
                    run_id,
                    ev.rule_name,
                    location,
                    ev.count as i64,
                    created_at
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn add_tag(&mut self, run_ref: &str, tag: &str) -> Result<(), CoreError> {
        let run = self.resolve_run(run_ref)?;
        self.conn.execute(
            "INSERT OR IGNORE INTO tags (run_id, tag) VALUES (?1, ?2)",
            params![run.id, tag],
        )?;
        Ok(())
    }

    pub fn update_notes(&mut self, run_ref: &str, notes: &str) -> Result<(), CoreError> {
        let run = self.resolve_run(run_ref)?;
        self.conn.execute(
            "UPDATE runs SET notes = ?1 WHERE id = ?2",
            params![notes, run.id],
        )?;
        Ok(())
    }

    /// Resolves `#r14`, `14`, or a ULID prefix to a `RunRecord`.
    pub fn resolve_run(&self, run_ref: &str) -> Result<RunRecord, CoreError> {
        let trimmed = run_ref
            .trim()
            .trim_start_matches('#')
            .trim_start_matches('r');
        if let Ok(seq) = trimmed.parse::<i64>() {
            if let Some(run) = self.get_run_where("seq_num = ?1", params![seq])? {
                return Ok(run);
            }
        }
        if let Some(run) = self.get_run_where(
            "id = ?1 OR id LIKE ?2",
            params![run_ref, format!("{run_ref}%")],
        )? {
            return Ok(run);
        }
        Err(CoreError::RunNotFound(run_ref.to_string()))
    }

    fn get_run_where<P: rusqlite::Params>(
        &self,
        where_clause: &str,
        p: P,
    ) -> Result<Option<RunRecord>, CoreError> {
        let sql = format!(
            "SELECT id, seq_num, status, command, working_dir, git_commit, git_branch, git_dirty,
             code_diff_hash, env_hash, log_hash, started_at, ended_at, duration_ms, exit_code,
             os_info, prev_chain_hash, chain_hash, notes
             FROM runs WHERE {where_clause} LIMIT 1"
        );
        let mut run_opt: Option<RunRecord> = self
            .conn
            .query_row(&sql, p, |r| {
                Ok(RunRecord {
                    id: r.get(0)?,
                    seq_num: r.get(1)?,
                    status: RunStatus::from_str(&r.get::<_, String>(2)?),
                    command: r.get(3)?,
                    working_dir: r.get(4)?,
                    git_commit: r.get(5)?,
                    git_branch: r.get(6)?,
                    git_dirty: r.get::<_, i32>(7)? != 0,
                    code_diff_hash: r.get(8)?,
                    env_hash: r.get(9)?,
                    log_hash: r.get(10)?,
                    started_at: r.get(11)?,
                    ended_at: r.get(12)?,
                    duration_ms: r.get(13)?,
                    exit_code: r.get(14)?,
                    os_info: r.get(15)?,
                    prev_chain_hash: r.get(16)?,
                    chain_hash: r.get(17)?,
                    notes: r.get(18)?,
                    tags: Vec::new(),
                    metrics: Vec::new(),
                })
            })
            .optional()?;

        if let Some(ref mut run) = run_opt {
            run.tags = self.get_tags(&run.id)?;
            run.metrics = self.get_metrics(&run.id)?;
        }
        Ok(run_opt)
    }

    pub fn list_runs(&self, limit: usize) -> Result<Vec<RunRecord>, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, seq_num, status, command, working_dir, git_commit, git_branch, git_dirty,
             code_diff_hash, env_hash, log_hash, started_at, ended_at, duration_ms, exit_code,
             os_info, prev_chain_hash, chain_hash, notes
             FROM runs ORDER BY seq_num DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |r| {
            Ok(RunRecord {
                id: r.get(0)?,
                seq_num: r.get(1)?,
                status: RunStatus::from_str(&r.get::<_, String>(2)?),
                command: r.get(3)?,
                working_dir: r.get(4)?,
                git_commit: r.get(5)?,
                git_branch: r.get(6)?,
                git_dirty: r.get::<_, i32>(7)? != 0,
                code_diff_hash: r.get(8)?,
                env_hash: r.get(9)?,
                log_hash: r.get(10)?,
                started_at: r.get(11)?,
                ended_at: r.get(12)?,
                duration_ms: r.get(13)?,
                exit_code: r.get(14)?,
                os_info: r.get(15)?,
                prev_chain_hash: r.get(16)?,
                chain_hash: r.get(17)?,
                notes: r.get(18)?,
                tags: Vec::new(),
                metrics: Vec::new(),
            })
        })?;

        let mut runs = Vec::new();
        for row in rows {
            let mut r = row?;
            r.tags = self.get_tags(&r.id)?;
            r.metrics = self.get_metrics(&r.id)?;
            runs.push(r);
        }
        Ok(runs)
    }

    pub fn get_tags(&self, run_id: &str) -> Result<Vec<String>, CoreError> {
        let mut stmt = self
            .conn
            .prepare("SELECT tag FROM tags WHERE run_id = ?1 ORDER BY tag")?;
        let rows = stmt.query_map(params![run_id], |r| r.get(0))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_params(&self, run_id: &str) -> Result<Vec<ParamEntry>, CoreError> {
        let mut stmt = self
            .conn
            .prepare("SELECT key, value, source FROM params WHERE run_id = ?1 ORDER BY key")?;
        let rows = stmt.query_map(params![run_id], |r| {
            Ok(ParamEntry {
                key: r.get(0)?,
                value: r.get(1)?,
                source: r.get(2)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_metrics(&self, run_id: &str) -> Result<Vec<MetricEntry>, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT key, value_num, value_text, unit, source FROM metrics WHERE run_id = ?1 ORDER BY key",
        )?;
        let rows = stmt.query_map(params![run_id], |r| {
            Ok(MetricEntry {
                key: r.get(0)?,
                value_num: r.get(1)?,
                value_text: r.get(2)?,
                unit: r.get(3)?,
                source: r.get(4)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_artifacts(&self, run_id: &str) -> Result<Vec<ArtifactEntry>, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, run_id, rel_path, media_type, blake3_hash, raw_size, compressed_size, change_type
             FROM artifacts WHERE run_id = ?1 ORDER BY rel_path",
        )?;
        let rows = stmt.query_map(params![run_id], |r| {
            Ok(ArtifactEntry {
                id: r.get(0)?,
                run_id: r.get(1)?,
                rel_path: r.get(2)?,
                media_type: r.get(3)?,
                blake3_hash: r.get(4)?,
                raw_size: r.get(5)?,
                compressed_size: r.get(6)?,
                change_type: r.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_telemetry(&self, run_id: &str) -> Result<Vec<TelemetrySample>, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT ts_offset_ms, cpu_pct, ram_mb, gpu_pct, vram_mb
             FROM telemetry_samples WHERE run_id = ?1 ORDER BY ts_offset_ms",
        )?;
        let rows = stmt.query_map(params![run_id], |r| {
            Ok(TelemetrySample {
                ts_offset_ms: r.get(0)?,
                cpu_pct: r.get(1)?,
                ram_mb: r.get(2)?,
                gpu_pct: r.get(3)?,
                vram_mb: r.get(4)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn list_redactions(&self, limit: usize) -> Result<Vec<RedactionLogEntry>, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT re.run_id, r.seq_num, re.rule_name, re.location, re.count, re.created_at
             FROM redaction_events re
             JOIN runs r ON r.id = re.run_id
             ORDER BY re.id DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |r| {
            Ok(RedactionLogEntry {
                run_id: r.get(0)?,
                seq_num: r.get(1)?,
                rule_name: r.get(2)?,
                location: r.get(3)?,
                count: r.get(4)?,
                created_at: r.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_redaction_count_for_run(&self, run_id: &str) -> Result<i64, CoreError> {
        let count: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(count), 0) FROM redaction_events WHERE run_id = ?1",
            params![run_id],
            |r| r.get(0),
        )?;
        Ok(count)
    }

    /// Verifies the cryptographic Merkle hash chain across all runs in order.
    pub fn verify_audit_chain(&self) -> Result<VerifyReport, CoreError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, seq_num, command, status, git_commit, code_diff_hash, env_hash, started_at, exit_code, prev_chain_hash, chain_hash
             FROM runs ORDER BY seq_num ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, Option<i32>>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
            ))
        })?;

        let mut expected_prev = GENESIS_HASH.to_string();
        let mut total = 0usize;
        let mut verified = 0usize;

        for row in rows {
            let (
                id,
                seq_num,
                command,
                status,
                git_commit,
                code_diff_hash,
                env_hash,
                started_at,
                exit_code,
                prev_hash,
                chain_hash,
            ) = row?;
            total += 1;

            if status == "running" {
                expected_prev = chain_hash;
                verified += 1;
                continue;
            }

            let payload = RunChainPayload {
                run_id: &id,
                seq_num,
                command: &command,
                status: &status,
                git_commit: git_commit.as_deref(),
                code_diff_hash: code_diff_hash.as_deref(),
                env_hash: env_hash.as_deref(),
                started_at: &started_at,
                exit_code,
            };
            let recomputed = compute_chain_hash(&prev_hash, &payload);
            if prev_hash != expected_prev || recomputed != chain_hash {
                return Ok(VerifyReport {
                    total_runs: total,
                    verified_runs: verified,
                    broken_run_id: Some(format!("#r{seq_num} ({id})")),
                    valid: false,
                });
            }
            expected_prev = chain_hash;
            verified += 1;
        }

        Ok(VerifyReport {
            total_runs: total,
            verified_runs: verified,
            broken_run_id: None,
            valid: true,
        })
    }

    /// Collects all referenced CAS hashes so `gc` knows what is safe to delete.
    pub fn referenced_hashes(&self) -> Result<HashSet<String>, CoreError> {
        let mut set = HashSet::new();
        let mut s1 = self
            .conn
            .prepare("SELECT code_diff_hash, env_hash, log_hash FROM runs")?;
        let rows = s1.query_map([], |r| {
            Ok((
                r.get::<_, Option<String>>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })?;
        for row in rows {
            let (a, b, c) = row?;
            if let Some(h) = a {
                set.insert(h);
            }
            if let Some(h) = b {
                set.insert(h);
            }
            if let Some(h) = c {
                set.insert(h);
            }
        }

        let mut s2 = self.conn.prepare("SELECT blake3_hash FROM artifacts")?;
        let rows2 = s2.query_map([], |r| r.get::<_, String>(0))?;
        for h in rows2 {
            set.insert(h?);
        }
        Ok(set)
    }

    pub fn delete_untagged_runs_older_than(
        &mut self,
        cutoff_iso: &str,
    ) -> Result<usize, CoreError> {
        let count = self.conn.execute(
            "DELETE FROM runs WHERE started_at < ?1 AND id NOT IN (SELECT DISTINCT run_id FROM tags)",
            params![cutoff_iso],
        )?;
        Ok(count)
    }

    pub fn get_storage_stats(
        &self,
        cas: &crate::cas::CasStore,
        db_path: &Path,
    ) -> Result<crate::models::StorageStats, CoreError> {
        let total_runs: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM runs", [], |r| r.get(0))?;
        let raw_bytes: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(raw_size), 0) FROM artifacts",
            [],
            |r| r.get(0),
        )?;
        let objs = cas.list_all_hashes()?;
        let compressed_bytes: u64 = objs.iter().map(|(_, sz)| *sz).sum();
        let db_bytes = std::fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);

        Ok(crate::models::StorageStats {
            total_runs: total_runs as usize,
            total_objects: objs.len(),
            raw_bytes: raw_bytes.max(0) as u64,
            compressed_bytes,
            db_bytes,
        })
    }
}
