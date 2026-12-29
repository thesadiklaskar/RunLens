<p align="center">
  <img src="assets/runlens-icon.svg" width="88" height="88" alt="RunLens Logo" />
</p>

<h1 align="center">RunLens</h1>

<p align="center">
  <strong>Zero-Cloud, Git-Grade Experiment &amp; Simulation Control for Scientists and Engineers</strong>
</p>

<p align="center">
  <em>Version 0.1.0 • 100% Local • Zero API Keys • Apache-2.0 Licensed</em>
</p>

<p align="center">
  <a href="#license--third-party-attributions">License (Apache-2.0)</a> •
  <a href="#why-runlens-was-built-the-real-world-problem">Problem Solved</a> •
  <a href="#technology-stack-what-why--for-what-purpose">Tech Stack</a> •
  <a href="#complete-feature-walkthrough--visual-showcase">Screenshots (15)</a> •
  <a href="#current-project-position--honest-limitations">Honest Scope</a> •
  <a href="#quick-start-windows-portable-exe--cli">Quick Start</a>
</p>

---

## Why RunLens Was Built (The Real-World Problem)

Scientists, robotics engineers, ML researchers, and numerical simulation teams run dozens of local experiments every day—tuning hyperparameters, CLI flags, environment variables, and quick uncommitted code tweaks.

**Why existing tools break down in real engineering teams:**
1. **Git alone tracks commits, not executions:** Git cannot tell you which CLI flags (`--imu-rate-hz 400 --voxel-leaf-m 0.10`), uncommitted working-tree tweaks (`kalman_gain = 1.42`), runtime environment variables, CPU/RAM load, or output plots produced a specific result three days ago.
2. **Cloud MLOps platforms fail NDA & air-gapped environments:** In big tech R&D, defense, biotech, autonomous robotics, and quantitative finance, sending proprietary source code, sensor logs, or simulation outputs to external SaaS servers—or provisioning third-party API keys—violates strict security policies.
3. **Manual folder & spreadsheet chaos:** Engineers accumulate `trajectory_final_v3_fixed.png` files and lose exact reproducibility during team handoffs or technical reviews.

**How RunLens solves this locally:** Prefix any command with `runlens run -- <command>`. Without touching the internet or needing any API key, RunLens captures your Git branch/HEAD + uncommitted diff, parsed CLI parameters, secret-scrubbed environment variables, live hardware telemetry, color-coded stdout/stderr logs, parsed metrics, and modified output artifacts into an immutable, deduplicated local store (`.runlens/`), viewable in a native desktop app or headless SSH web UI.

---

## Technology Stack: What, Why & For What Purpose

Every technology in RunLens was selected for **zero-cloud operation, low overhead, memory safety, and enterprise auditability**:

| Layer | Technology / Crate | Why It Was Chosen | Exact Purpose in RunLens |
| :--- | :--- | :--- | :--- |
| **Core Engine** | **Rust** (2021) + `tokio` | Memory-safe, single native binary with zero runtime dependencies (no Python/JVM needed). | Process supervision, async log streaming, signal handling, and cross-crate orchestration. |
| **Metadata Ledger** | **SQLite (WAL mode)** via `rusqlite` (`bundled`) | Acid-compliant embedded database statically compiled into the binary; zero server setup. | Stores runs, tags, notes, parsed metrics, CLI params, scrubbed env, telemetry samples, and audit ledger. |
| **Artifact Storage** | **BLAKE3** + **Zstd** CAS | BLAKE3 is cryptographically collision-resistant and fast; Zstd gives high compression ratios. | Content-Addressable Store (`.runlens/objects/`) that deduplicates identical files across runs (`79% Saved` observed in the 8-run robotics lab). |
| **Git & File Tracking** | `git2` (`libgit2`) + `ignore` + `similar` | Direct native Git inspection without shelling out fragile CLI parses; respects `.gitignore`. | Captures branch/commit hash, dirty working-tree patches, cross-branch code diffs, and line-by-line JSON/CSV artifact diffs. |
| **Hardware Telemetry** | `sysinfo` + `nvml-wrapper` | Lightweight local sampling directly from OS & NVIDIA driver APIs without cloud agents. | Samples CPU %, RAM MB, and (when NVIDIA NVML is present) GPU % and VRAM MB during runs. |
| **5-Layer Security** | `regex`, `aes-gcm`, `argon2`, `keyring`, `zeroize` | Defense-in-depth before anything hits disk, plus native OS credential storage. | Pre-write secret redaction (`[REDACTED:...]`), optional `AES-256-GCM` + `Argon2id` vault encryption (`RLV1`) backed by Windows/macOS/Linux Keychain, BLAKE3 Merkle audit chain, and Zip-Slip path guard. |
| **Desktop App Shell** | **Tauri v2** | Uses OS native WebView2 instead of shipping a 150 MB Chromium Electron bundle. | Delivers a ~13.5 MB standalone Windows executable (`runlens-desktop.exe`) with strict CSP (`default-src 'self'`). |
| **UI & Charts** | **React 18**, **TypeScript**, **Tailwind CSS v4**, **Zustand**, **Chart.js** | Fast reactive UI, strict typing, high-FPS canvas telemetry charts, clean split layouts. | Interactive Run Explorer, Split Code Diff, Visual Curtain Slider, Trend Analytics, Security Audit Center, and System/White theme switcher. |
| **Offline Typography** | `@fontsource/inter`, `@fontsource/jetbrains-mono` | Ensures crisp enterprise UI & monospace logs/code without fetching Google Fonts online. | `.woff2` font files bundled directly inside the desktop binary for 100% air-gapped use. |
| **Headless SSH Mode** | `axum` | Fast embedded localhost HTTP server bound strictly to `127.0.0.1`. | Powers `runlens ui --port 7420` with a 256-bit ephemeral bearer token for remote GPU servers over SSH tunnels. |

---

## Complete Feature Walkthrough & Visual Showcase

### 1. Run Explorer, Live Telemetry & Color-Coded Logs
Browse every tracked experiment with instant filtering (`All` / `Success` / `Failed` / `Running`), resizable split panes, **Chart.js** hardware telemetry (`CPU %`, `RAM MB`), `vault-encrypted` status badges, and searchable syntax-highlighted logs.

![Run Explorer & Color-Coded Logs](docs/screenshots/01-run-explorer-logs.png)

---

### 2. Unified & Side-by-Side Split Code Diff
Inspect **both committed Git history across branches AND uncommitted working-tree edits** directly inside the Run Inspector using Unified or Side-by-Side Split views—so a parameter edit in code is captured even before `git commit`.

![Side-by-Side Split Code Diff](docs/screenshots/02-split-code-diff.png)

---

### 3. Deep Artifact, Table & Vector Plot Inspector
Every file generated or modified during a run is stored in the BLAKE3/Zstd CAS and rendered inline by format:

* **Structured JSON Metrics (`metrics.json`):** Formatted inline preview with CAS hash and byte size.

  ![JSON Metrics Artifact](docs/screenshots/03-artifact-json-metrics.png)

* **2D Uncertainty Heatmaps (`covariance_heatmap.svg`):** Crisp vector SVG rendering with **4K Zoom** inspection.

  ![Covariance Heatmap SVG](docs/screenshots/04-artifact-covariance-heatmap.png)

* **CSV Time-Series & Telemetry Tables (`odometry_trace.csv`):** Scrollable structured data table for sensor and odometry traces.

  ![Odometry Trace CSV Table](docs/screenshots/05-artifact-odometry-csv.png)

* **Trajectory & Convergence Plots (`trajectory_2d.svg`):** High-precision LiDAR-Inertial EKF SLAM trajectory comparison against ground truth.

  ![SLAM 2D Trajectory Plot](docs/screenshots/06-artifact-trajectory-svg.png)

---

### 4. Parsed CLI Parameters & Secret-Scrubbed Environment
Every execution automatically parses CLI flags and records a sanitized environment snapshot:

* **Parsed CLI Parameters (`Params`):** Clean key-value table of every flag passed to the run (`gnss-weight`, `imu-rate-hz`, `loop-closure`, `max-keyframes`, `seed`, `sensor-rig`, `voxel-leaf-m`).

  ![Parsed CLI Parameters](docs/screenshots/07-inspector-cli-params.png)

* **Sanitized Environment Variables (`Env`):** Sensitive keys are scrubbed in-memory before touching disk (`[REDACTED:ENV_KEY:aafc]`).

  ![Sanitized Environment Variables](docs/screenshots/08-inspector-sanitized-env.png)

---

### 5. Visual Diff Arena (Metrics, Params, Artifacts & Curtain Slider)
Select any two runs from Run Explorer (`Compare #r5 ↔ #r8`) or open Diff Arena directly to audit regressions and improvements:

* **Metric Deltas, Parameter Diffs & Code Changes:** Color-coded percentage deltas (`Green = Improved • Red = Regressed`), CLI/Env diffs, and cross-branch code diffs.

  ![Diff Arena Metrics & Params](docs/screenshots/09-diff-arena-metrics-params.png)

* **Line-by-Line JSON Diff & Heatmap Curtain Slider:** Compare `metrics.json` values alongside an interactive **Curtain Slider** over `covariance_heatmap.svg` (also supports **Side-by-Side** and **Pixel Heatmap** views).

  ![Diff Arena JSON & Heatmap Curtain Slider](docs/screenshots/10-diff-arena-json-heatmap.png)

* **CSV Trace Diff & Converged Trajectory Comparison (`#r5` vs `#r8`):** Spot exact row-level drift changes in `odometry_trace.csv` and overlay two `trajectory_2d.svg` plots.

  ![Diff Arena CSV & Trajectory Comparison](docs/screenshots/11-diff-arena-csv-trajectory.png)

* **Baseline vs. Final Candidate Overlay (`#r8` vs `#r1`):** Visually contrast a divergent baseline run (`#r1`) against a converged loop-closed SLAM run (`#r8`).

  ![Baseline vs Converged Trajectory Curtain Slider](docs/screenshots/12-diff-arena-baseline-comparison.png)

---

### 6. Multi-Run Trend Analytics & Leaderboard
Track any numeric metric across experiments with an interactive **Chart.js** progression curve, automatic Best Run detection (`#r7` at `0.9948`), average duration stats, and clickable leaderboard.

![Multi-Run Trend Analytics](docs/screenshots/13-trend-analytics.png)

---

### 7. Five-Layer Zero-Trust Local Security & Merkle Audit
* **In-Memory Pre-Write Redactor:** Scrubs AWS keys, GitHub PATs, OpenAI/Anthropic keys, JWTs, PEM private keys, and sensitive env vars *before* writing to SQLite/CAS.
* **AES-256-GCM Vault + OS Keychain:** Optional encryption-at-rest (`Argon2id` + Windows Credential Manager / macOS Keychain / Linux Secret Service).
* **BLAKE3 Merkle Audit Chain:** Cryptographically chains every run (`runlens verify`) to detect post-hoc tampering.
* **Zip-Slip & Path Traversal Guard:** Canonicalizes relative paths and blocks symlinks on bundle import/checkout.
* **Air-Gapped CSP & Offline Fonts:** Zero external network calls.

![Security & Audit Center](docs/screenshots/14-security-audit-vault.png)

---

### 8. Settings, Enterprise Themes & CAS Storage Diagnostics
Switch between **System Theme** (auto-follows OS Light/Dark) and **White Theme** (always crisp Alabaster White), reconnect any local `.runlens` workspace or headless SSH token, and inspect Zstd CAS deduplication savings (`79% Saved` in the 8-run robotics demo).

![Settings & Storage Diagnostics](docs/screenshots/15-settings-diagnostics.png)

---

## Current Project Position & Honest Limitations (`v0.1.0`)

This section documents **exactly** where RunLens stands today—what is verified and working versus what is out of scope in `v0.1.0`:

### Verified & Working Today (Tested on Windows 11 `x86_64`)
* **Core Engine & Security Tests:** `cargo test --workspace` passes **10/10 tests** (`6` unit tests in `runlens-security` for redaction, AES-256-GCM vault roundtrip/tamper rejection, Merkle chain tamper detection, and Zip-Slip path guard; `3` unit tests + `1` end-to-end integration test in `runlens-core` covering run, diff, verify, export/import, GC, and tamper detection).
* **Frontend Tests & Production Build:** `vitest run` passes **4/4 UI tests**, and `tsc -b && vite build` compiles with 0 TypeScript errors and bundles all `.woff2` fonts locally.
* **End-to-End Robotics Simulation Verification:** The 8-run EKF SLAM + MPC Navigation demo (`examples/robotics-nav-lab/`) runs cleanly end-to-end, verifies **8/8 runs** on the BLAKE3 Merkle audit chain (`runlens verify`, `runlens doctor`), enables OS Keychain + AES-256-GCM vault encryption on `#r8`, exports `best_slam_candidate.runlens`, and achieves **79% Zstd CAS compression savings** (`33.0 KB` across `37` CAS blobs).
* **Standalone Windows Binaries Built:** `runlens-desktop-v0.1.0-windows-x86_64.exe` (~13.5 MB) and `runlens-v0.1.0-windows-x86_64.exe` (~9.2 MB) are compiled and ready for portable use.

### Current Boundaries & Honest Limitations (Not Yet Implemented)
1. **Desktop App vs. CLI Separation:** `runlens-desktop.exe` is an inspection, diffing, analytics, verification, and vault UI over a `.runlens/` store; executing new tracked experiments (`runlens run -- <cmd>`) uses the `runlens.exe` CLI binary from your terminal.
2. **Single-Machine Local Architecture:** There is **no central team server, cloud sync, or multi-user RBAC**. Teams share checkpoints offline by exporting and importing `.runlens` bundle files (`runlens export` / `runlens import`).
3. **OS Build Verification Status:** All binaries and live UI screenshots were built and tested on **Windows 11 (`x86_64`)**. Automated macOS (`.dmg`) and Linux (`.AppImage`/`.deb`) builds are configured in [`.github/workflows/release.yml`](.github/workflows/release.yml) but have not yet been executed on macOS/Linux hosts locally.
4. **Portable Windows `.exe` vs. `.msi`/NSIS Installer:** In local Windows packaging, WiX/NSIS toolchains require external downloads that timed out offline, so local `v0.1.0` Windows artifacts ship as **portable standalone `.exe` binaries** (no installation wizard needed). Pushing a `v*` tag triggers GitHub Actions to generate `.msi` and NSIS setup installers on GitHub runners.
5. **GPU Telemetry Scope:** CPU and RAM sampling (`sysinfo`) work across systems; GPU/VRAM sampling uses `nvml-wrapper` and only activates when an NVIDIA GPU + NVML driver (`nvml.dll` / `libnvidia-ml.so`) is installed. Apple Metal and AMD ROCm GPU counters are not implemented.
6. **Table Horizontal Density at `1280px`:** At the default `1280px` window width with the `460px` right Inspector open, the rightmost `KEY METRICS` and `GIT` columns of the Run Explorer table extend past the right fold and require horizontal scrolling or dragging the `SplitHandleX` divider wider.
7. **No Container / OS ABI Snapshotting:** RunLens guarantees exact reproducibility of source diffs, CLI flags, scrubbed env vars, and generated artifacts—not system-level C++ ABIs or Docker container images.

---

## Quick Start (Windows Portable `.exe` & CLI)

1. **Download from GitHub Releases:** Grab the latest portable executables from **[GitHub Releases](https://github.com/thesadiklaskar/RunLens/releases)**:
   * `runlens-desktop-v0.1.0-windows-x86_64.exe` — Double-click to launch the native Desktop UI (requires Windows Edge WebView2, built into Windows 10/11).
   * `runlens-v0.1.0-windows-x86_64.exe` (rename to `runlens.exe` and add its folder to `PATH`) — Standalone CLI binary.
   * *Or download `RunLens-v0.1.0-windows-x86_64-portable.zip` containing both binaries and license files.*
2. **Initialize in any project folder:**
   ```bash
   runlens init
   ```
3. **Track any script or simulation (Python, C++, Rust, Julia, MATLAB):**
   ```bash
   runlens run --tag baseline -- python src/slam_ekf_fusion.py --imu-rate-hz 400 --voxel-leaf-m 0.10
   ```
4. **Compare, verify, export, or restore:**
   ```bash
   runlens list
   runlens diff #r5 #r8
   runlens verify
   runlens export #r8 -o best_slam_candidate.runlens
   runlens checkout #r8
   ```
5. **Open the workspace in Desktop UI or Headless SSH mode:**
   * Launch `runlens-desktop.exe` and enter your workspace path (e.g., `C:\Users\PC\Desktop\RunLens-Lab-Demo`) in **Settings -> Local Project Workspace**.
   * Or on a headless Linux/GPU SSH server:
     ```bash
     runlens ui --port 7420   # Localhost-only server protected by a 256-bit ephemeral bearer token
     ```

---

## Building from Source & Running Verification

### Prerequisites
* **Rust** (`stable` toolchain via `rustup`)
* **Node.js** (`v20+` / `npm`)

### Run All Tests & Build
```powershell
.\scripts\verify_all.ps1
```

### Build Desktop Binary Locally
```bash
cd apps/desktop
npm install
npm run tauri build -- --no-bundle   # Outputs target/release/runlens-desktop.exe
```

---

## Repository Structure

```text
RunLens/
├── .github/workflows/           # Cross-platform CI & Release installer pipelines
├── apps/desktop/                # Tauri v2 + React + TypeScript + Tailwind + Chart.js UI
├── assets/                      # Brand SVG icon
├── crates/
│   ├── runlens-security/        # Redactor, AES-256-GCM + OS Keychain, Merkle chain, Path guard
│   ├── runlens-core/            # SQLite WAL, BLAKE3/Zstd CAS, runner, telemetry, diff, bundles
│   └── runlens-cli/             # CLI binary & token-authenticated localhost web server
├── docs/screenshots/            # 15 verified unique application screenshots
├── examples/robotics-nav-lab/   # Zero-dependency EKF SLAM + MPC simulation suite
├── scripts/                     # End-to-end verification script
├── LICENSE                      # Apache License 2.0 full text
└── THIRD_PARTY_LICENSES.md      # Explicit per-crate & frontend npm license attributions
```

---

## License & Third-Party Attributions

* **Project License:** Licensed under the **[Apache License, Version 2.0](LICENSE)** (`LICENSE`).
* **Open-Source Dependencies & Bundled Fonts:** See **[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)** for the full breakdown of all Rust crates (`MIT`, `Apache-2.0`, `BSD-3-Clause`, `CC0-1.0`), npm packages (`MIT`, `ISC`), and offline `.woff2` fonts (`OFL-1.1`).
