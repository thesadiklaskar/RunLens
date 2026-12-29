import { useEffect, useMemo, useState } from "react";
import {
  Copy,
  Check,
  ShieldAlert,
  FileCode,
  Terminal,
  FolderOutput,
  Sliders,
  X,
  Search,
  Sparkles,
  Loader2,
  Download,
  Maximize2,
} from "lucide-react";
import type { ArtifactEntry, ArtifactPreview, RunDetails } from "../types";
import { runlensApi } from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { StatusBadge } from "./StatusBadge";
import { TelemetryChart } from "./TelemetryChart";
import { CodeDiffBlock } from "./CodeDiffBlock";

function CsvTablePreview({ text }: { text: string }) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0) return null;
  const rows = lines.slice(0, 50).map((l) => l.split(","));
  return (
    <div
      className="overflow-auto max-h-64 rounded border"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <table className="w-full text-left border-collapse text-[11px] font-mono-tabular">
        <thead className="sticky top-0" style={{ backgroundColor: "var(--bg-subtle)" }}>
          <tr>
            {rows[0].map((col, idx) => (
              <th
                key={idx}
                className="px-2.5 py-1.5 border-b font-semibold whitespace-nowrap"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(1).map((r, rIdx) => (
            <tr key={rIdx} className="border-b last:border-b-0" style={{ borderColor: "var(--border-hairline)" }}>
              {r.map((cell, cIdx) => (
                <td key={cIdx} className="px-2.5 py-1 whitespace-nowrap">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ColoredLogViewer({ logText }: { logText: string }) {
  const [logSearch, setLogSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | "warn" | "error">("all");
  const [copiedLogs, setCopiedLogs] = useState(false);

  const lines = useMemo(() => {
    const raw = logText ? logText.split(/\r?\n/) : [];
    return raw
      .map((line, idx) => ({ num: idx + 1, text: line }))
      .filter(({ text }) => {
        if (
          levelFilter === "error" &&
          !/(\[ERROR\]|\[FATAL\]|\[stderr\]|Exception|Traceback|NaN|Aborting)/i.test(text)
        ) {
          return false;
        }
        if (levelFilter === "warn" && !/(\[WARN|WARNING|\[REDACTED:)/i.test(text)) {
          return false;
        }
        if (logSearch.trim() && !text.toLowerCase().includes(logSearch.toLowerCase())) {
          return false;
        }
        return true;
      });
  }, [logText, levelFilter, logSearch]);

  const renderStyledLine = (line: string) => {
    const parts = line.split(/(\[[^\]]+\]|\b[a-zA-Z_][a-zA-Z0-9_]*=-?\d+(?:\.\d+)?)/g);
    return parts.map((part, idx) => {
      if (!part) return null;
      if (/^\[REDACTED:/.test(part)) {
        return (
          <span
            key={idx}
            className="px-1 py-0.5 rounded font-semibold"
            style={{
              backgroundColor: "var(--status-warning-bg)",
              color: "var(--status-warning)",
            }}
          >
            {part}
          </span>
        );
      }
      if (/^\[(ERROR|FATAL|stderr)/i.test(part)) {
        return (
          <span
            key={idx}
            className="px-1 py-0.5 rounded font-semibold"
            style={{
              backgroundColor: "var(--status-error-bg)",
              color: "var(--status-error)",
            }}
          >
            {part}
          </span>
        );
      }
      if (/^\[WARN/i.test(part)) {
        return (
          <span
            key={idx}
            className="px-1 py-0.5 rounded font-semibold"
            style={{
              backgroundColor: "var(--status-warning-bg)",
              color: "var(--status-warning)",
            }}
          >
            {part}
          </span>
        );
      }
      if (/^\[.+\]$/.test(part)) {
        return (
          <span key={idx} className="font-semibold" style={{ color: "var(--accent-primary)" }}>
            {part}
          </span>
        );
      }
      if (/^[a-zA-Z_][a-zA-Z0-9_]*=-?\d/.test(part)) {
        const [k, v] = part.split("=");
        return (
          <span key={idx}>
            <span style={{ color: "var(--text-secondary)" }}>{k}=</span>
            <span className="font-semibold" style={{ color: "var(--status-success)" }}>
              {v}
            </span>
          </span>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[140px]">
          <Search
            className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2"
            style={{ color: "var(--text-muted)" }}
          />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Search logs..."
            className="w-full pl-7 pr-2 py-1 rounded border text-[11px] outline-none"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-hairline)",
              color: "var(--text-primary)",
            }}
          />
        </div>
        <div className="flex items-center gap-1">
          {(["all", "warn", "error"] as const).map((lvl) => (
            <button
              key={lvl}
              onClick={() => setLevelFilter(lvl)}
              className="px-2 py-0.5 rounded text-[10px] font-medium uppercase cursor-pointer border"
              style={{
                backgroundColor: levelFilter === lvl ? "var(--accent-soft)" : "transparent",
                color: levelFilter === lvl ? "var(--accent-primary)" : "var(--text-muted)",
                borderColor:
                  levelFilter === lvl ? "var(--accent-primary)" : "var(--border-hairline)",
              }}
            >
              {lvl}
            </button>
          ))}
          <button
            onClick={() => {
              navigator.clipboard.writeText(logText);
              setCopiedLogs(true);
              setTimeout(() => setCopiedLogs(false), 1200);
            }}
            className="px-2 py-0.5 rounded text-[10px] border cursor-pointer"
            style={{
              borderColor: "var(--border-hairline)",
              color: "var(--text-secondary)",
            }}
          >
            {copiedLogs ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div
        className="rounded-md border overflow-auto max-h-80 font-mono-tabular text-[11px]"
        style={{
          backgroundColor: "var(--log-bg)",
          borderColor: "var(--border-hairline)",
        }}
      >
        {lines.length === 0 ? (
          <div className="p-4 text-center" style={{ color: "var(--text-muted)" }}>
            No matching log lines.
          </div>
        ) : (
          lines.map(({ num, text }) => {
            const isErr = /(\[ERROR\]|\[FATAL\]|\[stderr\]|Exception|Aborting)/i.test(text);
            const isWarn = /(\[WARN|\[REDACTED:)/i.test(text);
            return (
              <div
                key={num}
                className="flex border-b last:border-b-0"
                style={{
                  borderColor: "var(--border-hairline)",
                  backgroundColor: isErr
                    ? "var(--status-error-bg)"
                    : isWarn
                    ? "var(--status-warning-bg)"
                    : "transparent",
                }}
              >
                <span
                  className="w-9 shrink-0 select-none text-right pr-2 py-1 border-r"
                  style={{
                    color: "var(--log-gutter)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  {num}
                </span>
                <span className="px-2.5 py-1 whitespace-pre-wrap break-all flex-1">
                  {renderStyledLine(text)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function RunInspector({
  details,
  loading,
  onClose,
}: {
  details: RunDetails | null;
  loading?: boolean;
  onClose: () => void;
}) {
  const { workspacePath, webToken } = useAppStore();
  const [copied, setCopied] = useState(false);
  const [subTab, setSubTab] = useState<"logs" | "diff" | "artifacts" | "params" | "env">("logs");
  const [activeArtifact, setActiveArtifact] = useState<ArtifactEntry | null>(null);
  const [preview, setPreview] = useState<ArtifactPreview | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (details && details.artifacts.length > 0) {
      setActiveArtifact(details.artifacts[0]);
    } else {
      setActiveArtifact(null);
      setPreview(null);
    }
  }, [details?.run.id, details?.artifacts]);

  useEffect(() => {
    if (!activeArtifact) {
      setPreview(null);
      return;
    }
    runlensApi
      .getArtifactPreview(
        workspacePath,
        webToken,
        activeArtifact.blake3_hash,
        activeArtifact.rel_path
      )
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [activeArtifact, workspacePath, webToken]);

  if (loading && !details) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 p-6 text-xs" style={{ color: "var(--text-muted)" }}>
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: "var(--accent-primary)" }} />
        <span>Loading run snapshot...</span>
      </div>
    );
  }

  if (!details) return null;

  const copyCommand = () => {
    navigator.clipboard.writeText(details.run.command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-3">
      {/* Header Summary Card */}
      <div
        className="rounded-lg border p-3.5 flex flex-col gap-2.5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-tabular text-base font-bold">
              #r{details.run.seq_num}
            </span>
            <StatusBadge status={details.run.status} />
            {details.redaction_count > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                style={{
                  color: "var(--status-warning)",
                  backgroundColor: "var(--status-warning-bg)",
                }}
              >
                <ShieldAlert className="w-3 h-3" />
                {details.redaction_count} scrubbed
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={async () => {
                try {
                  const p = await runlensApi.exportBundle(workspacePath, `#r${details.run.seq_num}`);
                  setExportMsg(`Saved ${p.split(/[\\/]/).pop()}`);
                  setTimeout(() => setExportMsg(null), 2500);
                } catch (e) {
                  setExportMsg(e instanceof Error ? e.message : "Export failed");
                  setTimeout(() => setExportMsg(null), 2500);
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] cursor-pointer hover:opacity-80"
              style={{
                color: "var(--text-secondary)",
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-canvas)",
              }}
              title="Export portable .runlens bundle"
            >
              <Download className="w-3 h-3" />
              {exportMsg ?? "Export"}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="p-1 rounded-md border hover:opacity-80 cursor-pointer"
              style={{
                color: "var(--text-secondary)",
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-canvas)",
              }}
              title="Close Inspector"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border font-mono-tabular text-xs"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span className="truncate" title={details.run.command}>
            {details.run.command}
          </span>
          <button
            onClick={copyCommand}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] shrink-0 cursor-pointer"
            style={{
              backgroundColor: "var(--bg-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        {details.run.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            {details.run.metrics.map((m) => (
              <div
                key={m.key}
                className="px-2.5 py-1.5 rounded border flex items-center justify-between text-xs font-mono-tabular"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <span className="truncate inline-flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                  <Sparkles className="w-3 h-3 shrink-0 opacity-60" />
                  {m.key}
                </span>
                <span className="font-semibold shrink-0 ml-1">
                  {m.value_num !== null ? m.value_num.toFixed(4) : m.value_text}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Telemetry Chart */}
      <TelemetryChart samples={details.telemetry} />

      {/* Detail Sub-tabs Card */}
      <div
        className="rounded-lg border flex flex-col"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="flex items-center gap-1 px-2 pt-1.5 border-b overflow-x-auto"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {[
            { id: "logs", label: "Logs", icon: Terminal },
            { id: "diff", label: "Code Diff", icon: FileCode },
            {
              id: "artifacts",
              label: `Artifacts (${details.artifacts.length})`,
              icon: FolderOutput,
            },
            { id: "params", label: `Params (${details.params.length})`, icon: Sliders },
            {
              id: "env",
              label: `Env (${Object.keys(details.env_vars).length})`,
              icon: ShieldAlert,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as typeof subTab)}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border-b-2 -mb-px cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  borderColor: active ? "var(--accent-primary)" : "transparent",
                  color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="p-3 font-mono-tabular text-xs">
          {subTab === "logs" && <ColoredLogViewer logText={details.log_text} />}

          {subTab === "diff" && <CodeDiffBlock patchText={details.code_diff} />}

          {subTab === "artifacts" && (
            <div className="flex flex-col gap-3">
              {details.artifacts.length === 0 ? (
                <span style={{ color: "var(--text-muted)" }}>
                  No new or modified artifacts detected.
                </span>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    {details.artifacts.map((a) => {
                      const selected = activeArtifact?.id === a.id;
                      return (
                        <button
                          key={a.id}
                          onClick={() => setActiveArtifact(a)}
                          className="flex items-center justify-between px-3 py-2 rounded border text-left cursor-pointer"
                          style={{
                            borderColor: selected
                              ? "var(--accent-primary)"
                              : "var(--border-hairline)",
                            backgroundColor: selected
                              ? "var(--accent-soft)"
                              : "transparent",
                          }}
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">{a.rel_path}</div>
                            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                              {a.media_type} • {a.change_type} • {a.blake3_hash.slice(0, 8)}
                            </div>
                          </div>
                          <span className="text-[11px] shrink-0 ml-2" style={{ color: "var(--text-secondary)" }}>
                            {(a.raw_size / 1024).toFixed(1)} KB
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {preview?.data_url && (
                    <div
                      className="rounded-lg border p-2.5 flex flex-col gap-2"
                      style={{
                        borderColor: "var(--border-hairline)",
                        backgroundColor: "var(--bg-canvas)",
                      }}
                    >
                      <div className="flex items-center justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
                        <span>{activeArtifact?.rel_path}</span>
                        <button
                          onClick={() => setZoomImageUrl(preview.data_url)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer"
                          style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
                        >
                          <Maximize2 className="w-3 h-3" />
                          Zoom
                        </button>
                      </div>
                      <img
                        src={preview.data_url}
                        alt={activeArtifact?.rel_path}
                        onClick={() => setZoomImageUrl(preview.data_url)}
                        className="w-full rounded border object-contain max-h-72 bg-white cursor-zoom-in"
                        style={{ borderColor: "var(--border-hairline)" }}
                      />
                    </div>
                  )}

                  {preview?.text_preview && activeArtifact?.rel_path.endsWith(".csv") && (
                    <CsvTablePreview text={preview.text_preview} />
                  )}

                  {preview?.text_preview && !activeArtifact?.rel_path.endsWith(".csv") && (
                    <pre
                      className="p-2.5 rounded border whitespace-pre-wrap break-words max-h-64 overflow-auto m-0"
                      style={{
                        borderColor: "var(--border-hairline)",
                        backgroundColor: "var(--bg-canvas)",
                      }}
                    >
                      {preview.text_preview}
                    </pre>
                  )}
                </>
              )}
            </div>
          )}

          {subTab === "params" && (
            <div className="rounded border overflow-auto max-h-72" style={{ borderColor: "var(--border-hairline)" }}>
              {details.params.length === 0 ? (
                <div className="p-3" style={{ color: "var(--text-muted)" }}>
                  No CLI flags captured.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0" style={{ backgroundColor: "var(--bg-subtle)" }}>
                    <tr className="border-b" style={{ borderColor: "var(--border-hairline)" }}>
                      <th className="px-3 py-1.5">Parameter</th>
                      <th className="px-3 py-1.5 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {details.params.map((p) => (
                      <tr
                        key={`${p.source}-${p.key}`}
                        className="border-b last:border-b-0"
                        style={{ borderColor: "var(--border-hairline)" }}
                      >
                        <td className="px-3 py-1.5" style={{ color: "var(--text-secondary)" }}>
                          {p.key}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold">{p.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {subTab === "env" && (
            <div className="rounded border overflow-auto max-h-80" style={{ borderColor: "var(--border-hairline)" }}>
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0" style={{ backgroundColor: "var(--bg-subtle)" }}>
                  <tr className="border-b" style={{ borderColor: "var(--border-hairline)" }}>
                    <th className="px-2.5 py-1.5 w-44">Variable</th>
                    <th className="px-2.5 py-1.5">Sanitized Value</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(details.env_vars).map(([k, v]) => (
                    <tr
                      key={k}
                      className="border-b last:border-b-0"
                      style={{ borderColor: "var(--border-hairline)" }}
                    >
                      <td
                        className="px-2.5 py-1.5 font-medium align-top break-all"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {k}
                      </td>
                      <td
                        className="px-2.5 py-1.5 break-all"
                        style={{
                          color: v.startsWith("[REDACTED:")
                            ? "var(--status-warning)"
                            : "var(--text-primary)",
                        }}
                      >
                        {v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal for Artifacts */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-6"
          onClick={() => setZoomImageUrl(null)}
        >
          <div
            className="relative max-w-5xl max-h-[90vh] bg-white rounded-xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setZoomImageUrl(null)}
              className="absolute top-3 right-3 p-1.5 rounded-md bg-slate-900 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomImageUrl}
              alt="Artifact Zoom"
              className="max-w-full max-h-[82vh] object-contain rounded"
            />
          </div>
        </div>
      )}
    </div>
  );
}
