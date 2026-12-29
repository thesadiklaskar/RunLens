import type { RunStatus } from "../types";

const STATUS_STYLE: Record<
  RunStatus,
  { label: string; color: string; bg: string; dot: string }
> = {
  success: {
    label: "Success",
    color: "var(--status-success)",
    bg: "var(--status-success-bg)",
    dot: "var(--status-success)",
  },
  failed: {
    label: "Failed",
    color: "var(--status-error)",
    bg: "var(--status-error-bg)",
    dot: "var(--status-error)",
  },
  running: {
    label: "Running",
    color: "var(--accent-primary)",
    bg: "var(--accent-soft)",
    dot: "var(--accent-primary)",
  },
  cancelled: {
    label: "Cancelled",
    color: "var(--status-warning)",
    bg: "var(--status-warning-bg)",
    dot: "var(--status-warning)",
  },
  crashed: {
    label: "Crashed",
    color: "var(--status-error)",
    bg: "var(--status-error-bg)",
    dot: "var(--status-error)",
  },
};

export function StatusBadge({ status }: { status: RunStatus }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.crashed;
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium"
      style={{ color: s.color, backgroundColor: s.bg }}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${status === "running" ? "animate-pulse" : ""}`}
        style={{ backgroundColor: s.dot }}
      />
      {s.label}
    </span>
  );
}
