import { Monitor, Sun, FolderOpen, KeyRound, Database, Loader2 } from "lucide-react";
import type { StorageStats } from "../types";
import { useAppStore } from "../store/useAppStore";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SettingsView({
  onRefresh,
  stats,
  loading,
}: {
  onRefresh: () => void;
  stats: StorageStats | null;
  loading?: boolean;
}) {
  const {
    themePreference,
    setThemePreference,
    resolvedTheme,
    workspacePath,
    setWorkspacePath,
    webToken,
    setWebToken,
  } = useAppStore();

  const savingsPct =
    stats && stats.raw_bytes > 0
      ? Math.max(
          0,
          Math.round(((stats.raw_bytes - stats.compressed_bytes) / stats.raw_bytes) * 100)
        )
      : 0;

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-3xl space-y-5">
        <div>
          <h2 className="text-base font-semibold">Settings &amp; Diagnostics</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Configure theme, local project workspace, and storage diagnostics.
          </p>
        </div>

        {/* Theme Switcher */}
        <div
          className="rounded-lg border p-4 flex flex-col gap-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div>
            <div className="text-xs font-semibold">Interface Theme</div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              System follows OS Light/Dark mode; White forces Enterprise White. Active:{" "}
              <span className="font-semibold capitalize">{resolvedTheme}</span>.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => setThemePreference("system")}
              className="flex items-center gap-3 p-3 rounded-lg border text-left cursor-pointer transition-colors"
              style={{
                borderColor:
                  themePreference === "system"
                    ? "var(--accent-primary)"
                    : "var(--border-hairline)",
                backgroundColor:
                  themePreference === "system" ? "var(--accent-soft)" : "transparent",
              }}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <div>
                <div className="text-xs font-semibold">System Theme</div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Follows OS White / Dark automatically
                </div>
              </div>
            </button>

            <button
              onClick={() => setThemePreference("white")}
              className="flex items-center gap-3 p-3 rounded-lg border text-left cursor-pointer transition-colors"
              style={{
                borderColor:
                  themePreference === "white"
                    ? "var(--accent-primary)"
                    : "var(--border-hairline)",
                backgroundColor:
                  themePreference === "white" ? "var(--accent-soft)" : "transparent",
              }}
            >
              <Sun className="w-4 h-4 shrink-0" />
              <div>
                <div className="text-xs font-semibold">White Theme</div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Always crisp Alabaster White
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Workspace Connection */}
        <div
          className="rounded-lg border p-4 flex flex-col gap-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <FolderOpen className="w-4 h-4" />
            Local Project Workspace
          </div>
          <input
            type="text"
            value={workspacePath}
            onChange={(e) => setWorkspacePath(e.target.value)}
            placeholder="e.g. C:\Users\PC\Desktop\RunLens-Lab-Demo"
            className="w-full px-3 py-2 rounded-md border text-xs font-mono-tabular outline-none"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
            }}
          />

          <div className="flex items-center gap-2 text-xs font-semibold mt-1">
            <KeyRound className="w-4 h-4" />
            Headless Web Token (Optional, for remote SSH mode)
          </div>
          <input
            type="password"
            value={webToken}
            onChange={(e) => setWebToken(e.target.value)}
            placeholder="Paste 256-bit bearer token"
            className="w-full px-3 py-2 rounded-md border text-xs font-mono-tabular outline-none"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
            }}
          />

          <div className="pt-1">
            <button
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium text-white cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loading ? "Loading Workspace..." : "Reconnect & Reload Store"}
            </button>
          </div>
        </div>

        {/* Storage & CAS Diagnostics */}
        <div
          className="rounded-lg border p-4 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Database className="w-4 h-4" />
            CAS Storage &amp; SQLite WAL Diagnostics
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
            <div className="p-2.5 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Runs</div>
              <div className="font-semibold text-sm mt-0.5">{stats?.total_runs ?? 0}</div>
            </div>
            <div className="p-2.5 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>CAS Blobs</div>
              <div className="font-semibold text-sm mt-0.5">{stats?.total_objects ?? 0}</div>
            </div>
            <div className="p-2.5 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Zstd Size</div>
              <div className="font-semibold text-sm mt-0.5">
                {stats ? formatBytes(stats.compressed_bytes) : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded border" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Saved</div>
              <div className="font-semibold text-sm mt-0.5" style={{ color: "var(--status-success)" }}>
                {savingsPct}%
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
