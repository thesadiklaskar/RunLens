import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, SlidersHorizontal, Columns2, Flame, ArrowUpDown, Loader2 } from "lucide-react";
import type { ArtifactDiff, RunDiff, RunRecord } from "../types";
import { runlensApi } from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { CodeDiffBlock } from "./CodeDiffBlock";

function isLowerBetterMetric(key: string): boolean {
  return /(loss|err|mae|rmse|latency|jerk|drift|fp_rate|time|cost)/i.test(key);
}

function PixelDiffCanvas({ urlA, urlB }: { urlA: string; urlB: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const imgA = new Image();
    const imgB = new Image();
    let loaded = 0;

    const renderDiff = () => {
      loaded += 1;
      if (loaded < 2 || !canvasRef.current) return;
      const w = Math.max(imgA.width, imgB.width, 1);
      const h = Math.max(imgA.height, imgB.height, 1);
      const canvas = canvasRef.current;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const offA = document.createElement("canvas");
      offA.width = w;
      offA.height = h;
      const ctxA = offA.getContext("2d")!;
      ctxA.drawImage(imgA, 0, 0);

      const offB = document.createElement("canvas");
      offB.width = w;
      offB.height = h;
      const ctxB = offB.getContext("2d")!;
      ctxB.drawImage(imgB, 0, 0);

      const dA = ctxA.getImageData(0, 0, w, h);
      const dB = ctxB.getImageData(0, 0, w, h);
      const out = ctx.createImageData(w, h);

      for (let i = 0; i < dA.data.length; i += 4) {
        const diff =
          Math.abs(dA.data[i] - dB.data[i]) +
          Math.abs(dA.data[i + 1] - dB.data[i + 1]) +
          Math.abs(dA.data[i + 2] - dB.data[i + 2]);
        if (diff > 24) {
          out.data[i] = 239;
          out.data[i + 1] = 68;
          out.data[i + 2] = 68;
          out.data[i + 3] = 255;
        } else {
          out.data[i] = Math.round(dB.data[i] * 0.3 + 170);
          out.data[i + 1] = Math.round(dB.data[i + 1] * 0.3 + 170);
          out.data[i + 2] = Math.round(dB.data[i + 2] * 0.3 + 170);
          out.data[i + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
    };

    imgA.onload = renderDiff;
    imgB.onload = renderDiff;
    imgA.src = urlA;
    imgB.src = urlB;
  }, [urlA, urlB]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full max-h-80 object-contain rounded border bg-white"
      style={{ borderColor: "var(--border-hairline)" }}
    />
  );
}

function ImageArtifactComparator({
  art,
  seqA,
  seqB,
  mode,
  sliderPct,
  onSliderChange,
}: {
  art: ArtifactDiff;
  seqA: number;
  seqB: number;
  mode: "slider" | "side" | "heatmap";
  sliderPct: number;
  onSliderChange: (val: number) => void;
}) {
  const { workspacePath, webToken } = useAppStore();
  const [urlA, setUrlA] = useState<string | null>(null);
  const [urlB, setUrlB] = useState<string | null>(null);

  useEffect(() => {
    if (art.hash_a) {
      runlensApi
        .getArtifactPreview(workspacePath, webToken, art.hash_a, art.rel_path)
        .then((p) => setUrlA(p.data_url))
        .catch(() => setUrlA(null));
    } else {
      setUrlA(null);
    }
    if (art.hash_b) {
      runlensApi
        .getArtifactPreview(workspacePath, webToken, art.hash_b, art.rel_path)
        .then((p) => setUrlB(p.data_url))
        .catch(() => setUrlB(null));
    } else {
      setUrlB(null);
    }
  }, [art, workspacePath, webToken]);

  if (!urlA && !urlB) {
    return (
      <div className="text-[11px] font-mono-tabular" style={{ color: "var(--text-muted)" }}>
        Loading visual artifact...
      </div>
    );
  }

  // If image only exists in ONE run (ADDED or REMOVED), render a clean single-run image card
  if (!urlA || !urlB) {
    const onlyUrl = urlA ?? urlB;
    const ownerSeq = urlA ? seqA : seqB;
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-mono-tabular" style={{ color: "var(--text-muted)" }}>
          Present only in #r{ownerSeq}
        </span>
        {onlyUrl && (
          <img
            src={onlyUrl}
            alt={art.rel_path}
            className="w-full max-h-72 object-contain rounded border bg-white"
            style={{ borderColor: "var(--border-hairline)" }}
          />
        )}
      </div>
    );
  }

  if (mode === "side") {
    return (
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-mono-tabular" style={{ color: "var(--text-muted)" }}>
            Run A (#r{seqA})
          </span>
          <img
            src={urlA}
            alt="Run A"
            className="w-full max-h-72 object-contain rounded border bg-white"
            style={{ borderColor: "var(--border-hairline)" }}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-mono-tabular" style={{ color: "var(--text-muted)" }}>
            Run B (#r{seqB})
          </span>
          <img
            src={urlB}
            alt="Run B"
            className="w-full max-h-72 object-contain rounded border bg-white"
            style={{ borderColor: "var(--border-hairline)" }}
          />
        </div>
      </div>
    );
  }

  if (mode === "heatmap") {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          Red pixels highlight visual differences between #r{seqA} and #r{seqB}:
        </span>
        <PixelDiffCanvas urlA={urlA} urlB={urlB} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative rounded border overflow-hidden bg-white"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <img src={urlB} alt="Run B" className="w-full max-h-80 object-contain block" />
        <img
          src={urlA}
          alt="Run A"
          className="w-full max-h-80 object-contain absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
        />
        <div
          className="absolute inset-y-0 w-0.5 pointer-events-none"
          style={{ left: `${sliderPct}%`, backgroundColor: "var(--accent-primary)" }}
        />
        <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-mono-tabular bg-slate-900/80 text-white">
          Run A: #r{seqA}
        </div>
        <div className="absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-mono-tabular bg-blue-600/90 text-white">
          Run B: #r{seqB}
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={sliderPct}
        onChange={(e) => onSliderChange(Number(e.target.value))}
        className="w-full accent-blue-600 cursor-pointer"
      />
    </div>
  );
}

export function DiffArena({
  diff,
  runs,
  loading,
}: {
  diff: RunDiff | null;
  runs: RunRecord[];
  loading?: boolean;
}) {
  const { compareIds, openDiffPair } = useAppStore();
  const [sliderPct, setSliderPct] = useState(50);
  const [artifactMode, setArtifactMode] = useState<"side" | "slider" | "heatmap">("slider");

  const runAId = compareIds[0] ?? (runs.length >= 2 ? runs[1].id : runs[0]?.id ?? "");
  const runBId = compareIds[1] ?? (runs.length >= 1 ? runs[0].id : "");

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Run Selector Header */}
      <div
        className="rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Run A:
            </span>
            <select
              value={runAId}
              onChange={(e) => openDiffPair(e.target.value, runBId)}
              className="px-2.5 py-1.5 rounded-md border text-xs font-mono-tabular max-w-[260px]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  #r{r.seq_num} — {r.command.slice(0, 36)}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => runAId && runBId && openDiffPair(runBId, runAId)}
            className="p-1.5 rounded-md border cursor-pointer hover:opacity-80"
            style={{
              borderColor: "var(--border-hairline)",
              color: "var(--text-secondary)",
            }}
            title="Swap Run A and Run B"
          >
            <ArrowUpDown className="w-3.5 h-3.5 rotate-90" />
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Run B:
            </span>
            <select
              value={runBId}
              onChange={(e) => openDiffPair(runAId, e.target.value)}
              className="px-2.5 py-1.5 rounded-md border text-xs font-mono-tabular max-w-[260px]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--accent-primary)",
                color: "var(--text-primary)",
              }}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  #r{r.seq_num} — {r.command.slice(0, 36)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {diff && (
          <div className="text-xs font-mono-tabular" style={{ color: "var(--text-muted)" }}>
            {diff.metric_deltas.length} metrics • {diff.param_deltas.length} param changes •{" "}
            {diff.artifact_diffs.length} artifacts
          </div>
        )}
      </div>

      {loading ? (
        <div
          className="flex items-center justify-center py-20 gap-2 text-xs rounded-lg border"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-muted)",
          }}
        >
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: "var(--accent-primary)" }} />
          <span>Computing side-by-side diff...</span>
        </div>
      ) : !diff ? (
        <div
          className="flex flex-col items-center justify-center py-16 gap-2 p-8 text-center rounded-lg border"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-muted)",
          }}
        >
          <ArrowLeftRight className="w-8 h-8 opacity-50" />
          <div className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            Need at least 2 runs to compare
          </div>
          <p className="text-xs max-w-md">
            Run two experiments with `runlens run` and select them above to compare metrics,
            parameters, code diffs, and visual artifacts.
          </p>
        </div>
      ) : (
        <>
          {/* Metric Deltas */}
          <div
            className="rounded-lg border overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div
              className="px-4 py-2.5 border-b text-xs font-semibold flex items-center justify-between"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <span>Metric Deltas ({diff.metric_deltas.length})</span>
              <span className="text-[11px] font-normal" style={{ color: "var(--text-muted)" }}>
                Green = Improved • Red = Regressed
              </span>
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
                    <th className="py-2 px-4">Metric</th>
                    <th className="py-2 px-4">Run A (#r{diff.run_a.seq_num})</th>
                    <th className="py-2 px-4">Run B (#r{diff.run_b.seq_num})</th>
                    <th className="py-2 px-4 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.metric_deltas.map((m) => {
                    const delta = m.abs_delta ?? 0;
                    const improved = isLowerBetterMetric(m.key) ? delta <= 0 : delta >= 0;
                    return (
                      <tr
                        key={m.key}
                        className="border-b last:border-b-0"
                        style={{ borderColor: "var(--border-hairline)" }}
                      >
                        <td className="py-2 px-4 font-medium">{m.key}</td>
                        <td className="py-2 px-4">{m.value_a?.toFixed(4) ?? "—"}</td>
                        <td className="py-2 px-4 font-semibold">
                          {m.value_b?.toFixed(4) ?? "—"}
                        </td>
                        <td
                          className="py-2 px-4 text-right font-semibold"
                          style={{
                            color:
                              Math.abs(delta) < 1e-9
                                ? "var(--text-muted)"
                                : improved
                                ? "var(--status-success)"
                                : "var(--status-error)",
                          }}
                        >
                          {m.abs_delta !== null
                            ? `${delta >= 0 ? "+" : ""}${m.abs_delta.toFixed(4)}`
                            : "—"}
                          {m.pct_delta !== null
                            ? ` (${m.pct_delta >= 0 ? "+" : ""}${m.pct_delta.toFixed(2)}%)`
                            : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Parameter & Env Changes */}
          {(diff.param_deltas.length > 0 || diff.env_deltas.length > 0) && (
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
                Parameter & Environment Changes ({diff.param_deltas.length + diff.env_deltas.length})
              </div>
              <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                {[...diff.param_deltas, ...diff.env_deltas].map((p) => (
                  <div
                    key={`${p.source}-${p.key}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-mono-tabular"
                  >
                    <span className="font-medium">
                      {p.key}{" "}
                      <span
                        className="text-[10px] uppercase px-1.5 py-0.5 rounded ml-1"
                        style={{
                          backgroundColor: "var(--bg-subtle)",
                          color: "var(--text-muted)",
                        }}
                      >
                        {p.source}
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className="px-1.5 py-0.5 rounded max-w-[220px] truncate"
                        style={{
                          backgroundColor: "var(--diff-del-bg)",
                          color: "var(--diff-del-text)",
                        }}
                        title={p.value_a ?? ""}
                      >
                        {p.value_a ?? "∅"}
                      </span>
                      <span>→</span>
                      <span
                        className="px-1.5 py-0.5 rounded max-w-[220px] truncate"
                        style={{
                          backgroundColor: "var(--diff-add-bg)",
                          color: "var(--diff-add-text)",
                        }}
                        title={p.value_b ?? ""}
                      >
                        {p.value_b ?? "∅"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Code Diff */}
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
              Code & Uncommitted Git Diff
            </div>
            <div className="p-3">
              <CodeDiffBlock
                lines={diff.code_diff_lines}
                emptyMessage="No code differences between these two runs."
              />
            </div>
          </div>

          {/* Visual Artifact Diff */}
          <div
            className="rounded-lg border overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between flex-wrap gap-2"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <span className="text-xs font-semibold">
                Artifact & Plot Comparison ({diff.artifact_diffs.length})
              </span>
              <div className="flex items-center gap-1">
                {[
                  { id: "slider", label: "Curtain Slider", icon: SlidersHorizontal },
                  { id: "side", label: "Side-by-Side", icon: Columns2 },
                  { id: "heatmap", label: "Pixel Heatmap", icon: Flame },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = artifactMode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setArtifactMode(m.id as typeof artifactMode)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                      }}
                    >
                      <Icon className="w-3 h-3" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 space-y-3">
              {diff.artifact_diffs.length === 0 ? (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  No artifacts recorded in either run.
                </span>
              ) : (
                diff.artifact_diffs.map((art) => (
                  <div
                    key={art.rel_path}
                    className="p-3 rounded border flex flex-col gap-2"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <div className="flex items-center justify-between text-xs font-mono-tabular">
                      <span className="font-medium">{art.rel_path}</span>
                      <span
                        className="px-2 py-0.5 rounded text-[10px] uppercase font-semibold"
                        style={{
                          backgroundColor:
                            art.status === "modified"
                              ? "var(--diff-mod-bg)"
                              : art.status === "added"
                              ? "var(--diff-add-bg)"
                              : "var(--bg-subtle)",
                          color:
                            art.status === "modified"
                              ? "var(--diff-mod-text)"
                              : art.status === "added"
                              ? "var(--diff-add-text)"
                              : "var(--text-secondary)",
                        }}
                      >
                        {art.status}
                      </span>
                    </div>

                    {art.media_type === "image" ? (
                      <ImageArtifactComparator
                        art={art}
                        seqA={diff.run_a.seq_num}
                        seqB={diff.run_b.seq_num}
                        mode={artifactMode}
                        sliderPct={sliderPct}
                        onSliderChange={setSliderPct}
                      />
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-3 text-[11px] font-mono-tabular">
                          <div className="p-2 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
                            #r{diff.run_a.seq_num}: {art.hash_a?.slice(0, 12) ?? "None"} ({art.size_a ?? 0} B)
                          </div>
                          <div className="p-2 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
                            #r{diff.run_b.seq_num}: {art.hash_b?.slice(0, 12) ?? "None"} ({art.size_b ?? 0} B)
                          </div>
                        </div>
                        {art.text_diff && art.text_diff.length > 0 && (
                          <CodeDiffBlock lines={art.text_diff} allowSplitToggle={false} />
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
