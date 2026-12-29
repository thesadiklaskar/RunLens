import { useEffect, useState, useCallback, useRef } from "react";
import {
  Activity,
  ArrowLeftRight,
  ShieldCheck,
  Settings,
  RefreshCw,
  Monitor,
  Sun,
  FolderGit2,
  TrendingUp,
  Loader2,
  Search,
} from "lucide-react";
import { useAppStore } from "./store/useAppStore";
import { runlensApi } from "./api/client";
import type {
  RedactionLogEntry,
  RunDetails,
  RunDiff,
  RunRecord,
  StorageStats,
  VaultStatus,
  VerifyReport,
} from "./types";
import { RunExplorer } from "./components/RunExplorer";
import { RunInspector } from "./components/RunInspector";
import { DiffArena } from "./components/DiffArena";
import { AnalyticsView } from "./components/AnalyticsView";
import { SecurityCenter } from "./components/SecurityCenter";
import { SettingsView } from "./components/SettingsView";
import { SplitHandleX } from "./components/SplitHandleX";
import { CommandPalette } from "./components/CommandPalette";

export function App() {
  const {
    themePreference,
    setThemePreference,
    setResolvedTheme,
    activeTab,
    setActiveTab,
    workspacePath,
    webToken,
    selectedRunId,
    setSelectedRunId,
    compareIds,
    setCompareIds,
  } = useAppStore();

  const [sidebarWidth, setSidebarWidth] = useState(212);
  const [inspectorWidth, setInspectorWidth] = useState(460);

  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selectedDetails, setSelectedDetails] = useState<RunDetails | null>(null);
  const [diffData, setDiffData] = useState<RunDiff | null>(null);
  const [verifyReport, setVerifyReport] = useState<VerifyReport | null>(null);
  const [redactions, setRedactions] = useState<RedactionLogEntry[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Global Cmd/Ctrl+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Track initial load per workspace so closing the inspector via `×` stays closed!
  const didInitialAutoSelect = useRef(false);

  useEffect(() => {
    didInitialAutoSelect.current = false;
  }, [workspacePath]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const next =
        themePreference === "white" ? "white" : mq.matches ? "dark" : "white";
      setResolvedTheme(next);
      document.documentElement.setAttribute("data-theme", next);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [themePreference, setResolvedTheme]);

  const loadWorkspace = useCallback(async () => {
    setErrorMsg(null);
    setLoadingWorkspace(true);
    try {
      const [rList, vRep, redList, st, vSt] = await Promise.all([
        runlensApi.listRuns(workspacePath, webToken),
        runlensApi.verifyAudit(workspacePath, webToken),
        runlensApi.listRedactions(workspacePath, webToken),
        runlensApi.getStorageStats(workspacePath, webToken),
        runlensApi.getVaultStatus(workspacePath, webToken),
      ]);
      setRuns(rList);
      setVerifyReport(vRep);
      setRedactions(redList);
      setStorageStats(st);
      setVaultStatus(vSt);

      if (!didInitialAutoSelect.current && rList.length > 0) {
        didInitialAutoSelect.current = true;
        setSelectedRunId(rList[0].id);
      }

      // Sanitize compareIds so stale IDs from another workspace never show `#r?`
      const validIds = new Set(rList.map((r) => r.id));
      const [curA, curB] = useAppStore.getState().compareIds;
      const aOk = curA && validIds.has(curA);
      const bOk = curB && validIds.has(curB);
      if (!aOk || !bOk) {
        if (rList.length >= 2) {
          // Prefer two runs of the same script when available for a meaningful default diff
          const latest = rList[0];
          const sameBase = rList.find(
            (r) =>
              r.id !== latest.id &&
              r.command.split(" ").slice(0, 2).join(" ") ===
                latest.command.split(" ").slice(0, 2).join(" ")
          );
          setCompareIds([sameBase ? sameBase.id : rList[1].id, latest.id]);
        } else {
          setCompareIds([null, null]);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingWorkspace(false);
    }
  }, [workspacePath, webToken, setSelectedRunId, setCompareIds]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!selectedRunId) {
      setSelectedDetails(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    runlensApi
      .getRunDetails(workspacePath, webToken, selectedRunId)
      .then((d) => {
        if (!cancelled) setSelectedDetails(d);
      })
      .catch(() => {
        if (!cancelled) setSelectedDetails(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRunId, workspacePath, webToken]);

  useEffect(() => {
    const [a, b] = compareIds;
    if (activeTab === "diff" && a && b) {
      let cancelled = false;
      setLoadingDiff(true);
      runlensApi
        .diffRuns(workspacePath, webToken, a, b)
        .then((d) => {
          if (!cancelled) setDiffData(d);
        })
        .catch(() => {
          if (!cancelled) setDiffData(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingDiff(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [activeTab, compareIds, workspacePath, webToken]);

  const navItems = [
    { id: "explorer", label: "Run Explorer", icon: Activity },
    { id: "diff", label: "Diff Arena", icon: ArrowLeftRight },
    { id: "analytics", label: "Trend Analytics", icon: TrendingUp },
    { id: "security", label: "Security & Audit", icon: ShieldCheck },
    { id: "settings", label: "Settings", icon: Settings },
  ] as const;

  const isBusy = loadingWorkspace || loadingDetail || loadingDiff;

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Resizable Left Rail */}
      <aside
        className="shrink-0 h-full flex flex-col justify-between overflow-hidden"
        style={{
          width: `${sidebarWidth}px`,
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div>
          <div
            className="h-12 px-4 flex items-center gap-2.5 border-b"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <svg viewBox="0 0 512 512" className="w-6 h-6 shrink-0">
              <rect x="24" y="24" width="464" height="464" rx="108" fill="#2563EB" />
              <circle cx="256" cy="256" r="144" stroke="#FFFFFF" strokeWidth="28" fill="none" />
              <path d="M196 322 V190" stroke="#FFFFFF" strokeWidth="26" strokeLinecap="round" />
              <path d="M196 270 C196 228 316 250 316 202 V190" stroke="#93C5FD" strokeWidth="24" strokeLinecap="round" fill="none" />
              <circle cx="316" cy="182" r="26" fill="#34D399" />
            </svg>
            <div className="leading-tight min-w-0">
              <div className="font-semibold text-sm tracking-tight truncate">RunLens</div>
              <div className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                Experiment Control
              </div>
            </div>
          </div>

          <nav className="p-2 flex flex-col gap-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t shrink-0" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: vaultStatus?.enabled
                  ? "var(--accent-primary)"
                  : "var(--status-success)",
              }}
            />
            <span className="truncate">
              {vaultStatus?.enabled ? "Vault AES-256 Active" : "Local Store Ready"}
            </span>
          </div>
        </div>
      </aside>

      {/* Drag Handle: Sidebar <-> Main */}
      <SplitHandleX
        onDragDelta={(dx) =>
          setSidebarWidth((w) => Math.min(Math.max(w + dx, 176), 300))
        }
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Global Real-Time Loading Bar */}
        {isBusy && (
          <div
            className="h-0.5 w-full absolute top-0 left-0 z-30 animate-pulse"
            style={{ backgroundColor: "var(--accent-primary)" }}
          />
        )}

        <header
          className="h-12 px-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-semibold text-sm shrink-0">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
            {workspacePath && (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-[11px] font-mono-tabular truncate max-w-md"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
                title={workspacePath}
              >
                <FolderGit2 className="w-3 h-3 shrink-0" />
                <span className="truncate">{workspacePath}</span>
              </span>
            )}
            {errorMsg && (
              <span
                className="px-2 py-0.5 rounded text-[11px] truncate"
                style={{
                  backgroundColor: "var(--status-error-bg)",
                  color: "var(--status-error)",
                }}
              >
                {errorMsg}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Always-Visible Theme Switcher Pill */}
            <div
              className="inline-flex rounded-md border p-0.5"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              <button
                onClick={() => setThemePreference("system")}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    themePreference === "system" ? "var(--bg-surface)" : "transparent",
                  color:
                    themePreference === "system"
                      ? "var(--accent-primary)"
                      : "var(--text-muted)",
                }}
                title="Follow OS Light/Dark Mode"
              >
                <Monitor className="w-3 h-3" />
                System
              </button>
              <button
                onClick={() => setThemePreference("white")}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    themePreference === "white" ? "var(--bg-surface)" : "transparent",
                  color:
                    themePreference === "white"
                      ? "var(--accent-primary)"
                      : "var(--text-muted)",
                }}
                title="Always Enterprise White"
              >
                <Sun className="w-3 h-3" />
                White
              </button>
            </div>

            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs cursor-pointer"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-muted)",
              }}
              title="Open Command Palette (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick Jump...</span>
              <kbd
                className="px-1 py-0.2 rounded border text-[10px] font-mono-tabular"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                Ctrl+K
              </kbd>
            </button>
            <button
              onClick={loadWorkspace}
              disabled={loadingWorkspace}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs cursor-pointer shrink-0 disabled:opacity-60"
              style={{
                borderColor: "var(--border-hairline)",
                color: "var(--text-secondary)",
              }}
            >
              {loadingWorkspace ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {loadingWorkspace ? "Loading..." : "Refresh"}
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex">
          {activeTab === "explorer" && (
            <>
              <div className="flex-1 min-w-0 h-full overflow-hidden">
                <RunExplorer
                  runs={runs}
                  stats={storageStats}
                  verifyReport={verifyReport}
                  loading={loadingWorkspace}
                />
              </div>

              {selectedRunId && (
                <>
                  <SplitHandleX
                    onDragDelta={(dx) =>
                      setInspectorWidth((w) => Math.min(Math.max(w - dx, 340), 720))
                    }
                  />
                  <div
                    className="shrink-0 h-full overflow-hidden"
                    style={{ width: `${inspectorWidth}px` }}
                  >
                    <RunInspector
                      details={selectedDetails}
                      loading={loadingDetail}
                      onClose={() => setSelectedRunId(null)}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {activeTab === "diff" && (
            <div className="flex-1 min-w-0 h-full overflow-hidden">
              <DiffArena diff={diffData} runs={runs} loading={loadingDiff} />
            </div>
          )}

          {activeTab === "analytics" && (
            <div className="flex-1 min-w-0 h-full overflow-hidden">
              <AnalyticsView runs={runs} />
            </div>
          )}

          {activeTab === "security" && (
            <div className="flex-1 min-w-0 h-full overflow-hidden">
              <SecurityCenter
                verifyReport={verifyReport}
                redactions={redactions}
                runs={runs}
                vaultStatus={vaultStatus}
                onVaultChanged={loadWorkspace}
              />
            </div>
          )}

          {activeTab === "settings" && (
            <div className="flex-1 min-w-0 h-full overflow-hidden">
              <SettingsView onRefresh={loadWorkspace} stats={storageStats} loading={loadingWorkspace} />
            </div>
          )}
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        runs={runs}
      />
    </div>
  );
}

export default App;
