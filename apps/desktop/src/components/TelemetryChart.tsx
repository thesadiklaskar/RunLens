import { useMemo } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
  Legend,
  type ChartOptions,
} from "chart.js";
import { Line } from "react-chartjs-2";
import type { TelemetrySample } from "../types";
import { useAppStore } from "../store/useAppStore";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler, Legend);

export function TelemetryChart({ samples }: { samples: TelemetrySample[] }) {
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const isDark = resolvedTheme === "dark";

  const pts = useMemo(() => {
    if (samples.length === 0) return [];
    if (samples.length === 1) {
      return [
        samples[0],
        { ...samples[0], ts_offset_ms: Math.max(samples[0].ts_offset_ms + 200, 200) },
      ];
    }
    return samples;
  }, [samples]);

  if (pts.length === 0) {
    return (
      <div
        className="h-36 flex items-center justify-center rounded-lg border text-xs"
        style={{
          borderColor: "var(--border-hairline)",
          color: "var(--text-muted)",
          backgroundColor: "var(--bg-subtle)",
        }}
      >
        No telemetry samples recorded.
      </div>
    );
  }

  const avgCpu = pts.reduce((acc, s) => acc + s.cpu_pct, 0) / pts.length;
  const peakRam = Math.max(...pts.map((s) => s.ram_mb));
  const gpuSamples = pts.filter((s) => s.gpu_pct !== null);
  const avgGpu =
    gpuSamples.length > 0
      ? gpuSamples.reduce((acc, s) => acc + (s.gpu_pct ?? 0), 0) / gpuSamples.length
      : null;

  const gridColor = isDark ? "rgba(148, 163, 184, 0.12)" : "rgba(15, 23, 42, 0.06)";
  const tickColor = isDark ? "#94A3B8" : "#64748B";
  const cpuColor = isDark ? "#3B82F6" : "#2563EB";
  const ramColor = isDark ? "#10B981" : "#059669";
  const gpuColor = isDark ? "#F59E0B" : "#D97706";

  const datasets = [
    {
      label: "CPU %",
      data: pts.map((s) => Number(s.cpu_pct.toFixed(1))),
      borderColor: cpuColor,
      backgroundColor: isDark ? "rgba(59, 130, 246, 0.18)" : "rgba(37, 99, 235, 0.12)",
      fill: true,
      tension: 0.32,
      borderWidth: 2,
      pointRadius: pts.length <= 16 ? 3 : 0,
      pointHoverRadius: 5,
      yAxisID: "yCpu",
    },
    {
      label: "RAM (MB)",
      data: pts.map((s) => Math.round(s.ram_mb)),
      borderColor: ramColor,
      backgroundColor: "transparent",
      borderDash: [4, 3],
      tension: 0.25,
      borderWidth: 1.75,
      pointRadius: 0,
      pointHoverRadius: 4,
      yAxisID: "yRam",
    },
  ];

  if (avgGpu !== null) {
    datasets.push({
      label: "GPU %",
      data: pts.map((s) => Number((s.gpu_pct ?? 0).toFixed(1))),
      borderColor: gpuColor,
      backgroundColor: "transparent",
      borderDash: [],
      tension: 0.3,
      borderWidth: 1.75,
      pointRadius: 0,
      pointHoverRadius: 4,
      yAxisID: "yCpu",
    });
  }

  const data = {
    labels: pts.map((s) => `${(s.ts_offset_ms / 1000).toFixed(1)}s`),
    datasets,
  };

  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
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
        ticks: { color: tickColor, font: { size: 10 }, maxTicksLimit: 5 },
      },
      yCpu: {
        type: "linear",
        position: "left",
        min: 0,
        max: 100,
        grid: { color: gridColor },
        ticks: {
          color: tickColor,
          font: { size: 10 },
          stepSize: 50,
          callback: (v) => `${v}%`,
        },
      },
      yRam: {
        type: "linear",
        position: "right",
        grid: { drawOnChartArea: false },
        ticks: {
          color: ramColor,
          font: { size: 10 },
          maxTicksLimit: 3,
          callback: (v) => `${v}M`,
        },
      },
    },
  };

  return (
    <div
      className="rounded-lg border p-3"
      style={{
        borderColor: "var(--border-hairline)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <span className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
          Hardware Telemetry
        </span>
        <div className="flex items-center gap-3 text-[11px] font-mono-tabular">
          <span className="inline-flex items-center gap-1" style={{ color: cpuColor }}>
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cpuColor }} />
            CPU: {avgCpu.toFixed(1)}%
          </span>
          {avgGpu !== null && (
            <span className="inline-flex items-center gap-1" style={{ color: gpuColor }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: gpuColor }} />
              GPU: {avgGpu.toFixed(1)}%
            </span>
          )}
          <span className="inline-flex items-center gap-1" style={{ color: ramColor }}>
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ramColor }} />
            RAM: {peakRam.toFixed(0)} MB
          </span>
        </div>
      </div>
      <div className="h-32 w-full">
        <Line data={data} options={options} />
      </div>
    </div>
  );
}
