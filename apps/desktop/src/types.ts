export type RunStatus = "running" | "success" | "failed" | "cancelled" | "crashed";

export type ThemePreference = "system" | "white";

export type NavTab = "explorer" | "diff" | "analytics" | "security" | "settings";

export interface MetricEntry {
  key: string;
  value_num: number | null;
  value_text: string | null;
  unit: string | null;
  source: string;
}

export interface RunRecord {
  id: string;
  seq_num: number;
  status: RunStatus;
  command: string;
  working_dir: string;
  git_commit: string | null;
  git_branch: string | null;
  git_dirty: boolean;
  code_diff_hash: string | null;
  env_hash: string | null;
  log_hash: string | null;
  started_at: string;
  ended_at: string | null;
  duration_ms: number | null;
  exit_code: number | null;
  os_info: string;
  prev_chain_hash: string;
  chain_hash: string;
  notes: string | null;
  tags: string[];
  metrics: MetricEntry[];
}

export interface ParamEntry {
  key: string;
  value: string;
  source: string;
}

export interface ArtifactEntry {
  id: string;
  run_id: string;
  rel_path: string;
  media_type: string;
  blake3_hash: string;
  raw_size: number;
  compressed_size: number;
  change_type: string;
}

export interface TelemetrySample {
  ts_offset_ms: number;
  cpu_pct: number;
  ram_mb: number;
  gpu_pct: number | null;
  vram_mb: number | null;
}

export interface RunDetails {
  run: RunRecord;
  params: ParamEntry[];
  artifacts: ArtifactEntry[];
  telemetry: TelemetrySample[];
  log_text: string;
  code_diff: string;
  env_vars: Record<string, string>;
  redaction_count: number;
}

export interface ParamDelta {
  key: string;
  source: string;
  status: "added" | "removed" | "modified";
  value_a: string | null;
  value_b: string | null;
}

export interface MetricDelta {
  key: string;
  value_a: number | null;
  value_b: number | null;
  abs_delta: number | null;
  pct_delta: number | null;
}

export interface ArtifactDiff {
  rel_path: string;
  media_type: string;
  status: "added" | "removed" | "modified" | "unchanged";
  hash_a: string | null;
  hash_b: string | null;
  size_a: number | null;
  size_b: number | null;
  text_diff?: DiffLine[] | null;
}

export interface DiffLine {
  tag: "equal" | "insert" | "delete";
  content: string;
}

export interface RunDiff {
  run_a: RunRecord;
  run_b: RunRecord;
  param_deltas: ParamDelta[];
  env_deltas: ParamDelta[];
  metric_deltas: MetricDelta[];
  artifact_diffs: ArtifactDiff[];
  code_diff_lines: DiffLine[];
}

export interface VerifyReport {
  total_runs: number;
  verified_runs: number;
  broken_run_id: string | null;
  valid: boolean;
}

export interface RedactionLogEntry {
  run_id: string;
  seq_num: number;
  rule_name: string;
  location: string;
  count: number;
  created_at: string;
}

export interface StorageStats {
  total_runs: number;
  total_objects: number;
  raw_bytes: number;
  compressed_bytes: number;
  db_bytes: number;
}

export interface ArtifactPreview {
  mime: string;
  data_url: string | null;
  text_preview: string | null;
}

export interface VaultStatus {
  enabled: boolean;
  cipher: string;
  kdf: string;
  keychain_backed: boolean;
  unlocked: boolean;
}
