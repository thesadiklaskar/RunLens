import { useEffect, useMemo, useState } from "react";
import { Search, Activity, ArrowLeftRight, TrendingUp, ShieldCheck, Settings, Sun, Monitor, Terminal } from "lucide-react";
import type { NavTab, RunRecord } from "../types";
import { useAppStore } from "../store/useAppStore";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  runs: RunRecord[];
}

export function CommandPalette({ open, onClose, runs }: CommandPaletteProps) {
  const { setActiveTab, setSelectedRunId, setThemePreference } = useAppStore();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const items = useMemo(() => {
    const actions: {
      id: string;
      label: string;
      hint: string;
      icon: typeof Activity;
      run: () => void;
    }[] = [
      { id: "nav-explorer", label: "Go to Run Explorer", hint: "View", icon: Activity, run: () => setActiveTab("explorer" as NavTab) },
      { id: "nav-diff", label: "Go to Diff Arena", hint: "View", icon: ArrowLeftRight, run: () => setActiveTab("diff" as NavTab) },
      { id: "nav-analytics", label: "Go to Trend Analytics", hint: "View", icon: TrendingUp, run: () => setActiveTab("analytics" as NavTab) },
      { id: "nav-security", label: "Go to Security & Audit", hint: "View", icon: ShieldCheck, run: () => setActiveTab("security" as NavTab) },
      { id: "nav-settings", label: "Go to Settings", hint: "View", icon: Settings, run: () => setActiveTab("settings" as NavTab) },
      { id: "theme-system", label: "Theme: System (Auto White/Dark)", hint: "Theme", icon: Monitor, run: () => setThemePreference("system") },
      { id: "theme-white", label: "Theme: Enterprise White", hint: "Theme", icon: Sun, run: () => setThemePreference("white") },
    ];

    for (const r of runs.slice(0, 20)) {
      actions.push({
        id: `run-${r.id}`,
        label: `#r${r.seq_num} — ${r.command}`,
        hint: r.status.toUpperCase(),
        icon: Terminal,
        run: () => {
          setSelectedRunId(r.id);
          setActiveTab("explorer");
        },
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 10);
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
    );
  }, [query, runs, setActiveTab, setSelectedRunId, setThemePreference]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-elevated)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-2.5 px-3.5 py-2.5 border-b"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: "var(--text-muted)" }} />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && items.length > 0) {
                items[0].run();
                onClose();
              }
            }}
            placeholder="Jump to run (#r5), screen, or theme..."
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <span
            className="px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular"
            style={{ borderColor: "var(--border-hairline)", color: "var(--text-muted)" }}
          >
            ESC
          </span>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              No matching commands or runs.
            </div>
          ) : (
            items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left text-xs cursor-pointer transition-colors hover:opacity-90"
                  style={{ color: "var(--text-primary)" }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--accent-soft)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent-primary)" }} />
                    <span className="truncate font-mono-tabular">{item.label}</span>
                  </span>
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0 font-medium"
                    style={{ backgroundColor: "var(--bg-subtle)", color: "var(--text-muted)" }}
                  >
                    {item.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
