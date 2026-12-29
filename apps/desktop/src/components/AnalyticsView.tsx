import { useMemo, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Filler,
  Legend,
  type ChartOptions,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { TrendingUp, Award, Clock } from "lucide-react";
import type { RunRecord } from "../types";
import { useAppStore } from "../store/useAppStore";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Filler, Legend);

export function AnalyticsView({ runs }: { runs: RunRecord[] }) {
  const { setSelectedRunId, setActiveTab, resolvedTheme } = useAppStore();
  const isDark = resolvedTheme === "dark";

  const metricKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of runs) {
      for (const m of r.metrics) {
        if (m.value_num !== null) keys.add(m.key);
      }
    }
    return Array.from(keys).sort();
  }, [runs]);

  const [selectedMetric, setSelectedMetric] = useState<string>(metricKeys[0] ?? "accuracy");
  const activeMetric = metricKeys.includes(selectedMetric)
    ? selectedMetric
    : metricKeys[0] ?? "";

  const orderedRuns = useMemo(
    () =>
      [...runs]
        .sort((a, b) => a.seq_num - b.seq_num)
        .map((r) => {
          const val = r.metrics.find((m) => m.key === activeMetric)?.value_num ?? null;
          return { run: r, val };
        })
        .filter((x): x is { run: RunRecord; val: number } => x.val !== null),
    [runs, activeMetric]
  );

  const bestEntry =
    orderedRuns.length > 0
      ? orderedRuns.reduce((best, cur) =>
          /(loss|err|mae|rmse|latency|jerk|drift)/i.test(activeMetric)
            ? cur.val < best.val
              ? cur
              : best
            : cur.val > best.val
            ? cur
            : best
        )
      : null;

  const accent = isDark ? "#3B82F6" : "#2563EB";
  const bestColor = isDark ? "#10B981" : "#059669";
  const tickColor = isDark ? "#94A3B8" : "#64748B";
  const gridColor = isDark ? "rgba(148, 163, 184, 0.12)" : "rgba(15, 23, 42, 0.06)";

  const chartData = {
    labels: orderedRuns.map((x) => `#r${x.run.seq_num}`),
    datasets: [
      {
        label: activeMetric,
        data: orderedRuns.map((x) => x.val),
        borderColor: accent,
        backgroundColor: isDark ? "rgba(59, 130, 246, 0.18)" : "rgba(37, 99, 235, 0.10)",
        fill: true,
        tension: 0.25,
        borderWidth: 2.5,
        pointRadius: orderedRuns.map((x) => (x.run.id === bestEntry?.run.id ? 6 : 4)),
        pointBackgroundColor: orderedRuns.map((x) =>
          x.run.id === bestEntry?.run.id ? bestColor : accent
        ),
        pointBorderColor: isDark ? "#111827" : "#FFFFFF",
        pointBorderWidth: 2,
      },
    ],
  };

  const chartOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_evt, elements) => {
      if (elements.length > 0) {
        const idx = elements[0].index;
        const target = orderedRuns[idx];
        if (target) {
          setSelectedRunId(target.run.id);
          setActiveTab("explorer");
        }
      }
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: isDark ? "#1E293B" : "#0F172A",
        titleFont: { family: "JetBrains Mono, monospace", size: 11 },
        bodyFont: { family: "JetBrains Mono, monospace", size: 11 },
        padding: 8,
        cornerRadius: 6,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: tickColor, font: { family: "JetBrains Mono, monospace", size: 11 } },
      },
      y: {
        grid: { color: gridColor },
        ticks: { color: tickColor, font: { family: "JetBrains Mono, monospace", size: 11 } },
      },
    },
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      <div
        className="rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <TrendingUp className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <span className="text-xs font-semibold">Metric Progression & Leaderboard</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Metric:
          </span>
          <select
            value={activeMetric}
            onChange={(e) => setSelectedMetric(e.target.value)}
            className="px-2.5 py-1 rounded-md border text-xs font-mono-tabular"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
            }}
          >
            {metricKeys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div
          className="rounded-lg border p-3 flex items-center justify-between"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            <Award className="w-4 h-4" style={{ color: "var(--status-success)" }} />
            Best Run
          </span>
          <span className="font-mono-tabular font-semibold text-xs">
            {bestEntry ? `#r${bestEntry.run.seq_num} (${bestEntry.val.toFixed(4)})` : "—"}
          </span>
        </div>

        <div
          className="rounded-lg border p-3 flex items-center justify-between"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Data Points
          </span>
          <span className="font-mono-tabular font-semibold text-xs">
            {orderedRuns.length} / {runs.length}
          </span>
        </div>

        <div
          className="rounded-lg border p-3 flex items-center justify-between"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            <Clock className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
            Avg Duration
          </span>
          <span className="font-mono-tabular font-semibold text-xs">
            {runs.length > 0
              ? `${(
                  runs.reduce((s, r) => s + (r.duration_ms ?? 0), 0) /
                  runs.length /
                  1000
                ).toFixed(2)}s`
              : "—"}
          </span>
        </div>
      </div>

      {/* Interactive Chart.js Canvas */}
      <div
        className="rounded-lg border p-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="text-xs font-semibold mb-3">
          {activeMetric || "Metric"} Across Runs
        </div>
        {orderedRuns.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs" style={{ color: "var(--text-muted)" }}>
            No numeric data points available.
          </div>
        ) : (
          <div className="h-60 w-full">
            <Line data={chartData} options={chartOptions} />
          </div>
        )}
      </div>

      {/* Leaderboard Table */}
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
          Leaderboard ({activeMetric})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono-tabular">
            <thead>
              <tr
                className="border-b"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
              >
                <th className="py-2 px-4">Run</th>
                <th className="py-2 px-4">Branch</th>
                <th className="py-2 px-4">Tags</th>
                <th className="py-2 px-4 text-right">{activeMetric}</th>
                <th className="py-2 px-4 text-right">Duration</th>
              </tr>
            </thead>
            <tbody>
              {orderedRuns.map(({ run, val }) => (
                <tr
                  key={run.id}
                  onClick={() => {
                    setSelectedRunId(run.id);
                    setActiveTab("explorer");
                  }}
                  className="border-b last:border-b-0 cursor-pointer hover:opacity-80"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <td className="py-2 px-4 font-semibold">#r{run.seq_num}</td>
                  <td className="py-2 px-4">{run.git_branch ?? "—"}</td>
                  <td className="py-2 px-4">{run.tags.join(", ") || "—"}</td>
                  <td className="py-2 px-4 text-right font-semibold">{val.toFixed(4)}</td>
                  <td className="py-2 px-4 text-right">
                    {run.duration_ms ? `${(run.duration_ms / 1000).toFixed(2)}s` : "—"}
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
