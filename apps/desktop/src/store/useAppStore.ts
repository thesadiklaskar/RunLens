import { create } from "zustand";
import type { NavTab, ThemePreference } from "../types";

interface AppState {
  themePreference: ThemePreference;
  resolvedTheme: "white" | "dark";
  activeTab: NavTab;
  workspacePath: string;
  webToken: string;
  selectedRunId: string | null;
  compareIds: [string | null, string | null];
  searchQuery: string;
  statusFilter: string;

  setThemePreference: (pref: ThemePreference) => void;
  setResolvedTheme: (t: "white" | "dark") => void;
  setActiveTab: (tab: NavTab) => void;
  setWorkspacePath: (path: string) => void;
  setWebToken: (token: string) => void;
  setSelectedRunId: (id: string | null) => void;
  toggleCompareId: (id: string) => void;
  setCompareIds: (ids: [string | null, string | null]) => void;
  openDiffPair: (a: string, b: string) => void;
  setSearchQuery: (q: string) => void;
  setStatusFilter: (s: string) => void;
}

const storedTheme = (localStorage.getItem("runlens.theme") as ThemePreference | null) ?? "system";
const storedWorkspace = localStorage.getItem("runlens.workspace") ?? "";

export const useAppStore = create<AppState>((set) => ({
  themePreference: storedTheme === "white" ? "white" : "system",
  resolvedTheme: "white",
  activeTab: "explorer",
  workspacePath: storedWorkspace,
  webToken: localStorage.getItem("runlens.webToken") ?? "",
  selectedRunId: null,
  compareIds: [null, null],
  searchQuery: "",
  statusFilter: "all",

  setThemePreference: (pref) => {
    localStorage.setItem("runlens.theme", pref);
    set({ themePreference: pref });
  },
  setResolvedTheme: (resolvedTheme) => set({ resolvedTheme }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setWorkspacePath: (workspacePath) => {
    localStorage.setItem("runlens.workspace", workspacePath);
    set({ workspacePath, selectedRunId: null, compareIds: [null, null] });
  },
  setWebToken: (webToken) => {
    localStorage.setItem("runlens.webToken", webToken);
    set({ webToken });
  },
  setSelectedRunId: (selectedRunId) => set({ selectedRunId }),
  toggleCompareId: (id) =>
    set((state) => {
      const [a, b] = state.compareIds;
      if (a === id) return { compareIds: [b, null] };
      if (b === id) return { compareIds: [a, null] };
      if (!a) return { compareIds: [id, b] };
      if (!b) return { compareIds: [a, id] };
      return { compareIds: [b, id] };
    }),
  setCompareIds: (compareIds) => set({ compareIds }),
  openDiffPair: (a, b) => set({ compareIds: [a, b], activeTab: "diff" }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
}));
