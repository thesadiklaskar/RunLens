import { useMemo, useState } from "react";
import {
  GitBranch,
  GitCommit,
  Search,
  ArrowLeftRight,
  Tag,
  CheckCircle2,
  Database,
  ShieldCheck,
  ArrowUpDown,
  Activity,
} from "lucide-react";
import type { RunRecord, StorageStats, VerifyReport } from "../types";
import { useAppStore } from "../store/useAppStore";
import { StatusBadge } from "./StatusBadge";

interface RunExplorerProps {
  runs: RunRecord[];
  stats: StorageStats | null;
  verifyReport: VerifyReport | null;
  loading?: boolean;
}

function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(0).padStart(2, "0");
  return `${min}m ${rem}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RunExplorer({ runs, stats, verifyReport, loading }: RunExplorerProps) {
  const {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    selectedRunId,
    setSelectedRunId,
    compareIds,
    toggleCompareId,
    setActiveTab,
  } = useAppStore();

  const [sortBy, setSortBy] = useState<"seq" | "duration">("seq");
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = runs.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        `#r${r.seq_num}`.includes(q) ||
        r.command.toLowerCase().includes(q) ||
        (r.git_branch ?? "").toLowerCase().includes(q) ||
        (r.notes ?? "").toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      const diff =
        sortBy === "seq"
          ? a.seq_num - b.seq_num
          : (a.duration_ms ?? 0) - (b.duration_ms ?? 0);
      return sortAsc ? diff : -diff;
    });
  }, [runs, searchQuery, statusFilter, sortBy, sortAsc]);

  const successCount = runs.filter((r) => r.status === "success").length;
  const passRate = runs.length > 0 ? Math.round((successCount / runs.length) * 100) : 0;
  const [cmpA, cmpB] = compareIds;

  const toggleSort = (col: "seq" | "duration") => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(false);
    }
  };

  return (
    <div className="flex flex-col h-full relative min-w-0">
      {/* Workspace KPI Strip (Overflow-safe) */}
      <div
        className="grid grid-cols-2 xl:grid-cols-4 gap-2 px-4 py-2.5 border-b text-xs shrink-0"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="rounded-md border px-3 py-2 flex items-center justify-between gap-2 overflow-hidden min-w-0"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
        >
          <span className="inline-flex items-center gap-1.5 truncate" style={{ color: "var(--text-muted)" }}>
            <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent-primary)" }} />
            Runs
          </span>
          <span className="font-mono-tabular font-semibold text-sm shrink-0">{runs.length}</span>
        </div>

        <div
          className="rounded-md border px-3 py-2 flex items-center justify-between gap-2 overflow-hidden min-w-0"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
        >
          <span className="inline-flex items-center gap-1.5 truncate" style={{ color: "var(--text-muted)" }}>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--status-success)" }} />
            Pass
          </span>
          <span className="font-mono-tabular font-semibold text-sm shrink-0">{passRate}%</span>
        </div>

        <div
          className="rounded-md border px-3 py-2 flex items-center justify-between gap-2 overflow-hidden min-w-0"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
        >
          <span className="inline-flex items-center gap-1.5 truncate" style={{ color: "var(--text-muted)" }}>
            <Database className="w-3.5 h-3.5 shrink-0" />
            CAS
          </span>
          <span className="font-mono-tabular font-semibold text-xs truncate">
            {stats ? formatBytes(stats.compressed_bytes) : "—"}
          </span>
        </div>

        <div
          className="rounded-md border px-3 py-2 flex items-center justify-between gap-2 overflow-hidden min-w-0"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
        >
          <span className="inline-flex items-center gap-1.5 truncate" style={{ color: "var(--text-muted)" }}>
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--status-success)" }} />
            Audit
          </span>
          <span
            className="font-semibold text-[11px] shrink-0"
            style={{
              color: verifyReport?.valid ? "var(--status-success)" : "var(--status-error)",
            }}
          >
            {verifyReport?.valid ? "VERIFIED" : "CHECK"}
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b shrink-0"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="relative flex-1 min-w-[160px] max-w-md">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--text-muted)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by #id, command, branch, tag, or note..."
            className="w-full pl-8 pr-3 py-1.5 rounded-md border text-xs outline-none transition-colors"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
            }}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(cmpA || cmpB) && (
            <button
              disabled={!cmpA || !cmpB}
              onClick={() => setActiveTab("diff")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: "var(--accent-primary)" }}
              title="Open selected runs in Diff Arena"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Compare{" "}
              <span className="font-mono-tabular">
                {cmpA ? `#r${runs.find((r) => r.id === cmpA)?.seq_num ?? "?"}` : "?"} ↔{" "}
                {cmpB ? `#r${runs.find((r) => r.id === cmpB)?.seq_num ?? "?"}` : "?"}
              </span>
            </button>
          )}
          {(["all", "success", "failed", "running"] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className="px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "transparent",
                  color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                  border: `1px solid ${active ? "var(--accent-primary)" : "var(--border-hairline)"}`,
                }}
              >
                {st}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Data Table */}
      <div className="flex-1 overflow-auto min-h-0 min-w-0">
        {loading && runs.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-12 rounded-md border animate-pulse"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                }}
              />
            ))}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11px] uppercase tracking-wider sticky top-0 z-10"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
              >
                <th className="py-2 px-3 w-10">Diff</th>
                <th
                  className="py-2 px-2 w-16 cursor-pointer select-none whitespace-nowrap"
                  onClick={() => toggleSort("seq")}
                >
                  <span className="inline-flex items-center gap-1">
                    Run <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </span>
                </th>
                <th className="py-2 px-2 w-24">Status</th>
                <th className="py-2 px-3 min-w-[180px]">Command & Notes</th>
                <th className="py-2 px-3 w-40">Key Metrics</th>
                <th className="py-2 px-3 w-28">Git</th>
                <th
                  className="py-2 px-3 w-20 text-right cursor-pointer select-none whitespace-nowrap"
                  onClick={() => toggleSort("duration")}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    Time <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((run) => {
                const isSelected = selectedRunId === run.id;
                const isPinned = cmpA === run.id || cmpB === run.id;
                return (
                  <tr
                    key={run.id}
                    onClick={() => setSelectedRunId(run.id)}
                    className="border-b cursor-pointer transition-colors"
                    style={{
                      borderColor: "var(--border-hairline)",
                      backgroundColor: isSelected
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)",
                    }}
                  >
                    <td
                      className="py-2.5 px-3"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompareId(run.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isPinned}
                        onChange={() => {}}
                        className="cursor-pointer accent-blue-600"
                        title="Pin for side-by-side diff"
                      />
                    </td>
                    <td className="py-2.5 px-2 font-mono-tabular font-semibold text-xs whitespace-nowrap">
                      #r{run.seq_num}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="py-2.5 px-3 max-w-[280px]">
                      <div className="font-mono-tabular text-xs truncate" title={run.command}>
                        {run.command}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {run.tags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium"
                            style={{
                              backgroundColor: "var(--bg-subtle)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {t}
                          </span>
                        ))}
                        {run.notes && (
                          <span
                            className="text-[11px] truncate"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {run.notes}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-xs">
                      {run.metrics.length === 0 ? (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {run.metrics.slice(0, 2).map((m) => (
                            <div key={m.key} className="flex justify-between gap-2">
                              <span className="truncate" style={{ color: "var(--text-muted)" }}>
                                {m.key}
                              </span>
                              <span className="font-medium shrink-0">
                                {m.value_num !== null
                                  ? m.value_num.toFixed(4)
                                  : m.value_text}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      {run.git_branch ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 max-w-[100px] truncate">
                            <GitBranch className="w-3 h-3 shrink-0" />
                            <span className="truncate">{run.git_branch}</span>
                          </span>
                          <span
                            className="inline-flex items-center gap-1 font-mono-tabular text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            <GitCommit className="w-3 h-3 shrink-0" />
                            {run.git_commit?.slice(0, 7) ?? "—"}
                            {run.git_dirty && (
                              <span style={{ color: "var(--status-warning)" }}>*</span>
                            )}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                          No Git
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2.5 px-3 text-right font-mono-tabular text-xs whitespace-nowrap"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {formatDuration(run.duration_ms)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
