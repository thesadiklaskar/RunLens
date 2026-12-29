import { describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useAppStore } from "../store/useAppStore";
import { CodeDiffBlock } from "../components/CodeDiffBlock";
import { StatusBadge } from "../components/StatusBadge";
import { CommandPalette } from "../components/CommandPalette";
import type { RunRecord } from "../types";

const SAMPLE_RUNS: RunRecord[] = [
  {
    id: "01J0TEST0001",
    seq_num: 1,
    status: "success",
    command: "python src/slam_ekf_fusion.py --imu-rate-hz 400",
    working_dir: "/repo",
    git_commit: "abc1234",
    git_branch: "main",
    git_dirty: false,
    code_diff_hash: null,
    env_hash: null,
    log_hash: null,
    started_at: "2026-12-29T12:00:00Z",
    ended_at: "2026-12-29T12:00:02Z",
    duration_ms: 2100,
    exit_code: 0,
    os_info: "windows x86_64",
    prev_chain_hash: "0000",
    chain_hash: "1111",
    notes: "Baseline SLAM",
    tags: ["baseline"],
    metrics: [{ key: "accuracy", value_num: 0.95, value_text: null, unit: null, source: "stdout" }],
  },
];

describe("RunLens Enterprise UI", () => {
  beforeEach(() => {
    useAppStore.setState({
      themePreference: "system",
      resolvedTheme: "white",
      activeTab: "explorer",
      selectedRunId: null,
      compareIds: [null, null],
    });
  });

  it("supports System and White theme preferences in store", () => {
    const { setThemePreference } = useAppStore.getState();
    setThemePreference("white");
    expect(useAppStore.getState().themePreference).toBe("white");
    setThemePreference("system");
    expect(useAppStore.getState().themePreference).toBe("system");
  });

  it("renders StatusBadge correctly", () => {
    render(<StatusBadge status="success" />);
    expect(screen.getByText("Success")).toBeInTheDocument();
  });

  it("toggles Unified and Split modes in CodeDiffBlock", () => {
    const patch = "--- a/slam.py\n+++ b/slam.py\n@@ -1,2 +1,2 @@\n-kalman = 0.85\n+kalman = 1.42";
    render(<CodeDiffBlock patchText={patch} />);
    expect(screen.getByText("-kalman = 0.85")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Split"));
    expect(screen.getByText("+kalman = 1.42")).toBeInTheDocument();
  });

  it("filters runs inside CommandPalette", () => {
    let closed = false;
    render(<CommandPalette open={true} onClose={() => { closed = true; }} runs={SAMPLE_RUNS} />);
    const input = screen.getByPlaceholderText(/Jump to run/i);
    fireEvent.change(input, { target: { value: "slam_ekf_fusion" } });
    const runItem = screen.getByText(/#r1 — python src\/slam_ekf_fusion\.py/i);
    fireEvent.click(runItem);
    expect(closed).toBe(true);
    expect(useAppStore.getState().selectedRunId).toBe("01J0TEST0001");
  });
});
