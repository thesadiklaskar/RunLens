import type {
  ArtifactPreview,
  RedactionLogEntry,
  RunDetails,
  RunDiff,
  RunRecord,
  StorageStats,
  VaultStatus,
  VerifyReport,
} from "../types";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

async function tauriInvoke<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

async function webFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export const runlensApi = {
  async listRuns(workspacePath: string, webToken: string): Promise<RunRecord[]> {
    if (isTauriRuntime()) {
      return tauriInvoke("list_runs", { workspacePath: workspacePath || null, limit: 200 });
    }
    if (webToken) {
      return webFetch("/api/runs", webToken);
    }
    return DEMO_RUNS;
  },

  async getRunDetails(
    workspacePath: string,
    webToken: string,
    runRef: string
  ): Promise<RunDetails> {
    if (isTauriRuntime()) {
      return tauriInvoke("get_run_detail", { workspacePath: workspacePath || null, runRef });
    }
    if (webToken) {
      return webFetch(`/api/runs/${encodeURIComponent(runRef)}`, webToken);
    }
    return buildDemoDetails(runRef);
  },

  async diffRuns(
    workspacePath: string,
    webToken: string,
    runA: string,
    runB: string
  ): Promise<RunDiff> {
    if (isTauriRuntime()) {
      return tauriInvoke("diff_runs", {
        workspacePath: workspacePath || null,
        runA,
        runB,
      });
    }
    if (webToken) {
      return webFetch(
        `/api/diff?a=${encodeURIComponent(runA)}&b=${encodeURIComponent(runB)}`,
        webToken
      );
    }
    return DEMO_DIFF;
  },

  async verifyAudit(workspacePath: string, webToken: string): Promise<VerifyReport> {
    if (isTauriRuntime()) {
      return tauriInvoke("verify_audit", { workspacePath: workspacePath || null });
    }
    if (webToken) {
      return webFetch("/api/verify", webToken);
    }
    return { total_runs: 3, verified_runs: 3, broken_run_id: null, valid: true };
  },

  async listRedactions(
    workspacePath: string,
    webToken: string
  ): Promise<RedactionLogEntry[]> {
    if (isTauriRuntime()) {
      return tauriInvoke("list_redactions", { workspacePath: workspacePath || null });
    }
    if (webToken) {
      return webFetch("/api/redactions", webToken);
    }
    return DEMO_REDACTIONS;
  },

  async getStorageStats(
    workspacePath: string,
    webToken: string
  ): Promise<StorageStats> {
    if (isTauriRuntime()) {
      return tauriInvoke("get_storage_stats", { workspacePath: workspacePath || null });
    }
    if (webToken) {
      return webFetch("/api/stats", webToken);
    }
    return {
      total_runs: 3,
      total_objects: 11,
      raw_bytes: 512400,
      compressed_bytes: 189200,
      db_bytes: 49152,
    };
  },

  async getArtifactPreview(
    workspacePath: string,
    webToken: string,
    blake3Hash: string,
    relPath: string
  ): Promise<ArtifactPreview> {
    if (isTauriRuntime()) {
      return tauriInvoke("get_artifact_preview", {
        workspacePath: workspacePath || null,
        blake3Hash,
        relPath,
      });
    }
    if (webToken) {
      const res = await fetch(`/api/artifacts/${encodeURIComponent(blake3Hash)}`, {
        headers: { Authorization: `Bearer ${webToken}` },
      });
      const blob = await res.blob();
      if (relPath.match(/\.(png|jpg|jpeg|svg)$/i)) {
        return { mime: "image/png", data_url: URL.createObjectURL(blob), text_preview: null };
      }
      return { mime: "text/plain", data_url: null, text_preview: await blob.text() };
    }
    return { mime: "text/plain", data_url: null, text_preview: "Preview unavailable in demo mode." };
  },

  async exportBundle(workspacePath: string, runRef: string): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke("export_run_bundle", {
        workspacePath: workspacePath || null,
        runRef,
      });
    }
    throw new Error("Bundle export requires desktop runtime or `runlens export` CLI.");
  },

  async addRunTag(workspacePath: string, runRef: string, tag: string): Promise<void> {
    if (isTauriRuntime()) {
      return tauriInvoke("add_run_tag", {
        workspacePath: workspacePath || null,
        runRef,
        tag,
      });
    }
  },

  async getVaultStatus(workspacePath: string, webToken: string): Promise<VaultStatus> {
    if (isTauriRuntime()) {
      return tauriInvoke("fetch_vault_status", { workspacePath: workspacePath || null });
    }
    if (webToken) {
      return webFetch("/api/vault", webToken);
    }
    return {
      enabled: false,
      cipher: "None (Zstd CAS)",
      kdf: "None",
      keychain_backed: false,
      unlocked: true,
    };
  },

  async toggleVault(
    workspacePath: string,
    enable: boolean,
    passphrase?: string
  ): Promise<VaultStatus> {
    if (isTauriRuntime()) {
      return tauriInvoke("toggle_vault", {
        workspacePath: workspacePath || null,
        enable,
        passphrase: passphrase ?? null,
      });
    }
    throw new Error("Vault toggling requires Desktop runtime or `runlens vault` CLI.");
  },
};

const DEMO_RUNS: RunRecord[] = [
  {
    id: "01J0DEMO000000000000000003",
    seq_num: 3,
    status: "success",
    command: "python train_physics_net.py --lr 0.0005 --epochs 120 --batch-size 64",
    working_dir: "/workspace/cfd-surrogate",
    git_commit: "8f3a21c9",
    git_branch: "exp/l2-regularization",
    git_dirty: true,
    code_diff_hash: "a1b2c3",
    env_hash: "e1f2",
    log_hash: "l1",
    started_at: "2026-12-29T11:42:10Z",
    ended_at: "2026-12-29T11:45:18Z",
    duration_ms: 188420,
    exit_code: 0,
    os_info: "windows x86_64",
    prev_chain_hash: "998877",
    chain_hash: "aa11bb22",
    notes: "Switched to CosineAnnealingLR + gradient clipping 1.0",
    tags: ["best", "candidate"],
    metrics: [
      { key: "val_loss", value_num: 0.0184, value_text: null, unit: null, source: "stdout" },
      { key: "accuracy", value_num: 0.964, value_text: null, unit: null, source: "stdout" },
    ],
  },
  {
    id: "01J0DEMO000000000000000002",
    seq_num: 2,
    status: "failed",
    command: "python train_physics_net.py --lr 0.005 --epochs 120 --batch-size 128",
    working_dir: "/workspace/cfd-surrogate",
    git_commit: "8f3a21c9",
    git_branch: "exp/l2-regularization",
    git_dirty: true,
    code_diff_hash: "a1b2c0",
    env_hash: "e1f2",
    log_hash: "l2",
    started_at: "2026-12-29T11:20:05Z",
    ended_at: "2026-12-29T11:21:14Z",
    duration_ms: 69100,
    exit_code: 1,
    os_info: "windows x86_64",
    prev_chain_hash: "112233",
    chain_hash: "998877",
    notes: "Diverged at epoch 18 (NaN gradients)",
    tags: [],
    metrics: [
      { key: "val_loss", value_num: 0.412, value_text: null, unit: null, source: "stdout" },
      { key: "accuracy", value_num: 0.712, value_text: null, unit: null, source: "stdout" },
    ],
  },
  {
    id: "01J0DEMO000000000000000001",
    seq_num: 1,
    status: "success",
    command: "python train_physics_net.py --lr 0.001 --epochs 80 --batch-size 64",
    working_dir: "/workspace/cfd-surrogate",
    git_commit: "4d190e02",
    git_branch: "main",
    git_dirty: false,
    code_diff_hash: null,
    env_hash: "e1f0",
    log_hash: "l0",
    started_at: "2026-12-29T10:15:00Z",
    ended_at: "2026-12-29T10:17:40Z",
    duration_ms: 160210,
    exit_code: 0,
    os_info: "windows x86_64",
    prev_chain_hash: "000000",
    chain_hash: "112233",
    notes: "Clean baseline on main",
    tags: ["baseline"],
    metrics: [
      { key: "val_loss", value_num: 0.0312, value_text: null, unit: null, source: "stdout" },
      { key: "accuracy", value_num: 0.931, value_text: null, unit: null, source: "stdout" },
    ],
  },
];

const DEMO_REDACTIONS: RedactionLogEntry[] = [
  {
    run_id: DEMO_RUNS[0].id,
    seq_num: 3,
    rule_name: "SENSITIVE_ENV_KEY",
    location: "env",
    count: 3,
    created_at: "2026-12-29T11:42:10Z",
  },
];

function buildDemoDetails(runRef: string): RunDetails {
  const run =
    DEMO_RUNS.find((r) => r.id === runRef || `#r${r.seq_num}` === runRef) ?? DEMO_RUNS[0];
  return {
    run,
    params: [
      { key: "lr", value: run.seq_num === 3 ? "0.0005" : "0.001", source: "cli" },
      { key: "epochs", value: run.seq_num === 1 ? "80" : "120", source: "cli" },
      { key: "batch-size", value: run.seq_num === 2 ? "128" : "64", source: "cli" },
    ],
    artifacts: [],
    telemetry: Array.from({ length: 16 }, (_, idx) => ({
      ts_offset_ms: idx * 250,
      cpu_pct: 32 + Math.sin(idx * 0.6) * 20 + idx * 1.1,
      ram_mb: 6120 + idx * 35,
      gpu_pct: null,
      vram_mb: null,
    })),
    log_text: `[RunLens] Snapshot git=8f3a21c9 (dirty=true)\n[INFO] val_loss=0.0184 accuracy=0.964`,
    code_diff: `--- a/train_physics_net.py\n+++ b/train_physics_net.py\n- optimizer = Adam(model.parameters(), lr=args.lr)\n+ optimizer = AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)`,
    env_vars: {
      PYTHONUNBUFFERED: "1",
      AWS_SECRET_ACCESS_KEY: "[REDACTED:ENV_KEY:9f21]",
    },
    redaction_count: 1,
  };
}

const DEMO_DIFF: RunDiff = {
  run_a: DEMO_RUNS[2],
  run_b: DEMO_RUNS[0],
  param_deltas: [
    { key: "lr", source: "cli", status: "modified", value_a: "0.001", value_b: "0.0005" },
  ],
  env_deltas: [],
  metric_deltas: [
    { key: "val_loss", value_a: 0.0312, value_b: 0.0184, abs_delta: -0.0128, pct_delta: -41.03 },
    { key: "accuracy", value_a: 0.931, value_b: 0.964, abs_delta: 0.033, pct_delta: 3.54 },
  ],
  artifact_diffs: [],
  code_diff_lines: [],
};
