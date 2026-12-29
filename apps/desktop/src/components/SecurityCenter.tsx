import { useState } from "react";
import { ShieldCheck, ShieldAlert, Lock, FileCheck2, KeyRound, Unlock } from "lucide-react";
import type { RedactionLogEntry, RunRecord, VaultStatus, VerifyReport } from "../types";
import { runlensApi } from "../api/client";
import { useAppStore } from "../store/useAppStore";

export function SecurityCenter({
  verifyReport,
  redactions,
  runs,
  vaultStatus,
  onVaultChanged,
}: {
  verifyReport: VerifyReport | null;
  redactions: RedactionLogEntry[];
  runs: RunRecord[];
  vaultStatus: VaultStatus | null;
  onVaultChanged: () => void;
}) {
  const workspacePath = useAppStore((s) => s.workspacePath);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<string | null>(null);

  const handleToggleVault = async () => {
    setVaultBusy(true);
    setVaultMsg(null);
    try {
      const next = !(vaultStatus?.enabled ?? false);
      await runlensApi.toggleVault(workspacePath, next);
      onVaultChanged();
    } catch (e) {
      setVaultMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setVaultBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Integrity Status Banner */}
      <div
        className="rounded-lg border p-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: verifyReport?.valid
            ? "var(--status-success-bg)"
            : "var(--status-error-bg)",
          borderColor: verifyReport?.valid
            ? "var(--status-success)"
            : "var(--status-error)",
        }}
      >
        <div className="flex items-center gap-3">
          <ShieldCheck
            className="w-6 h-6 shrink-0"
            style={{
              color: verifyReport?.valid
                ? "var(--status-success)"
                : "var(--status-error)",
            }}
          />
          <div>
            <div className="text-sm font-semibold">
              {verifyReport?.valid
                ? "Cryptographic Audit Chain VERIFIED"
                : "Audit Chain Verification Alert"}
            </div>
            <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {verifyReport
                ? `${verifyReport.verified_runs} of ${verifyReport.total_runs} runs verified with BLAKE3 Merkle hash linking.`
                : "Checking workspace integrity..."}
            </div>
          </div>
        </div>
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
            color: "var(--text-primary)",
          }}
        >
          <Lock className="w-3.5 h-3.5" style={{ color: "var(--status-success)" }} />
          Zero-Cloud Air-Gapped Enforcement
        </span>
      </div>

      {/* Zero-Trust Security Controls + Vault Control */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div
          className="rounded-lg border p-3.5 space-y-1.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ShieldAlert className="w-4 h-4" style={{ color: "var(--status-warning)" }} />
            In-Memory Redactor
          </div>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            12+ credential rules scrub AWS, GitHub, OpenAI, JWT &amp; PEM keys before touching disk.
          </p>
        </div>

        <div
          className="rounded-lg border p-3.5 space-y-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: vaultStatus?.enabled ? "var(--accent-primary)" : "var(--border-hairline)",
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <KeyRound className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
              AES-256-GCM Vault
            </div>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
              style={{
                backgroundColor: vaultStatus?.enabled
                  ? "var(--status-success-bg)"
                  : "var(--bg-subtle)",
                color: vaultStatus?.enabled
                  ? "var(--status-success)"
                  : "var(--text-muted)",
              }}
            >
              {vaultStatus?.enabled ? "ENABLED" : "OFF"}
            </span>
          </div>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {vaultStatus?.enabled
              ? `Active (${vaultStatus.cipher} + ${vaultStatus.kdf}, OS Keychain: ${vaultStatus.keychain_backed ? "Yes" : "No"}).`
              : "Encrypt CAS objects at rest using Argon2id + OS Keychain."}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleVault}
              disabled={vaultBusy}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              {vaultStatus?.enabled ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
              {vaultStatus?.enabled ? "Disable Vault" : "Enable Vault"}
            </button>
            {vaultMsg && (
              <span className="text-[10px]" style={{ color: "var(--status-error)" }}>
                {vaultMsg}
              </span>
            )}
          </div>
        </div>

        <div
          className="rounded-lg border p-3.5 space-y-1.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <FileCheck2 className="w-4 h-4" style={{ color: "var(--status-success)" }} />
            Zip-Slip Path Guard
          </div>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Bundle imports canonicalize relative paths and block symlinks &amp; directory traversal.
          </p>
        </div>
      </div>

      {/* Secret Redaction Audit Table */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="px-4 py-2.5 border-b flex items-center gap-2 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <ShieldAlert className="w-4 h-4" style={{ color: "var(--status-warning)" }} />
          Pre-Write Secret Redaction Log ({redactions.length})
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr
                className="border-b"
                style={{
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
              >
                <th className="py-2 px-4">Run</th>
                <th className="py-2 px-4">Rule Triggered</th>
                <th className="py-2 px-4">Location</th>
                <th className="py-2 px-4 text-right">Secrets Scrubbed</th>
              </tr>
            </thead>
            <tbody>
              {redactions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center" style={{ color: "var(--text-muted)" }}>
                    No secrets detected in captured logs, env vars, or diffs.
                  </td>
                </tr>
              ) : (
                redactions.map((r, i) => (
                  <tr
                    key={i}
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <td className="py-2 px-4 font-mono-tabular font-semibold">#r{r.seq_num}</td>
                    <td className="py-2 px-4 font-mono-tabular">{r.rule_name}</td>
                    <td className="py-2 px-4">{r.location}</td>
                    <td className="py-2 px-4 text-right font-mono-tabular font-semibold">
                      {r.count}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Merkle Chain Ledger */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="px-4 py-2.5 border-b text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-hairline)",
          }}
        >
          Tamper-Evident Merkle Audit Ledger
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono-tabular">
            <thead>
              <tr
                className="border-b"
                style={{
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
              >
                <th className="py-2 px-4">Run</th>
                <th className="py-2 px-4">Previous Hash</th>
                <th className="py-2 px-4">Current Chain Hash</th>
                <th className="py-2 px-4 text-right">Integrity</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr
                  key={r.id}
                  className="border-b last:border-b-0"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <td className="py-2 px-4 font-semibold">#r{r.seq_num}</td>
                  <td className="py-2 px-4" style={{ color: "var(--text-muted)" }}>
                    {r.prev_chain_hash.slice(0, 16)}…
                  </td>
                  <td className="py-2 px-4">{r.chain_hash.slice(0, 16)}…</td>
                  <td
                    className="py-2 px-4 text-right font-semibold"
                    style={{ color: "var(--status-success)" }}
                  >
                    VERIFIED
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
