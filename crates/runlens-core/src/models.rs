use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RunStatus {
    Running,
    Success,
    Failed,
    Cancelled,
    Crashed,
}

impl RunStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Success => "success",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::Crashed => "crashed",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Self {
        match s {
            "running" => Self::Running,
            "success" => Self::Success,
            "failed" => Self::Failed,
            "cancelled" => Self::Cancelled,
            _ => Self::Crashed,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunRecord {
    pub id: String,
    pub seq_num: i64,
    pub status: RunStatus,
    pub command: String,
    pub working_dir: String,
    pub git_commit: Option<String>,
    pub git_branch: Option<String>,
    pub git_dirty: bool,
    pub code_diff_hash: Option<String>,
    pub env_hash: Option<String>,
    pub log_hash: Option<String>,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub duration_ms: Option<i64>,
    pub exit_code: Option<i32>,
    pub os_info: String,
    pub prev_chain_hash: String,
    pub chain_hash: String,
    pub notes: Option<String>,
    pub tags: Vec<String>,
    pub metrics: Vec<MetricEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParamEntry {
    pub key: String,
    pub value: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetricEntry {
    pub key: String,
    pub value_num: Option<f64>,
    pub value_text: Option<String>,
    pub unit: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtifactEntry {
    pub id: String,
    pub run_id: String,
    pub rel_path: String,
    pub media_type: String,
    pub blake3_hash: String,
    pub raw_size: i64,
    pub compressed_size: i64,
    pub change_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetrySample {
    pub ts_offset_ms: i64,
    pub cpu_pct: f64,
    pub ram_mb: f64,
    pub gpu_pct: Option<f64>,
    pub vram_mb: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedactionLogEntry {
    pub run_id: String,
    pub seq_num: i64,
    pub rule_name: String,
    pub location: String,
    pub count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunDetails {
    pub run: RunRecord,
    pub params: Vec<ParamEntry>,
    pub artifacts: Vec<ArtifactEntry>,
    pub telemetry: Vec<TelemetrySample>,
    pub log_text: String,
    pub code_diff: String,
    pub env_vars: std::collections::BTreeMap<String, String>,
    pub redaction_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParamDelta {
    pub key: String,
    pub source: String,
    pub status: String, // "added" | "removed" | "modified"
    pub value_a: Option<String>,
    pub value_b: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetricDelta {
    pub key: String,
    pub value_a: Option<f64>,
    pub value_b: Option<f64>,
    pub abs_delta: Option<f64>,
    pub pct_delta: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtifactDiff {
    pub rel_path: String,
    pub media_type: String,
    pub status: String, // "added" | "removed" | "modified" | "unchanged"
    pub hash_a: Option<String>,
    pub hash_b: Option<String>,
    pub size_a: Option<i64>,
    pub size_b: Option<i64>,
    #[serde(default)]
    pub text_diff: Option<Vec<DiffLine>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffLine {
    pub tag: String, // "equal" | "insert" | "delete"
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunDiff {
    pub run_a: RunRecord,
    pub run_b: RunRecord,
    pub param_deltas: Vec<ParamDelta>,
    pub env_deltas: Vec<ParamDelta>,
    pub metric_deltas: Vec<MetricDelta>,
    pub artifact_diffs: Vec<ArtifactDiff>,
    pub code_diff_lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerifyReport {
    pub total_runs: usize,
    pub verified_runs: usize,
    pub broken_run_id: Option<String>,
    pub valid: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageStats {
    pub total_runs: usize,
    pub total_objects: usize,
    pub raw_bytes: u64,
    pub compressed_bytes: u64,
    pub db_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GcReport {
    pub deleted_runs: usize,
    pub deleted_objects: usize,
    pub reclaimed_bytes: u64,
}
