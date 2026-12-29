# Third-Party Open-Source Licenses & Attributions

RunLens itself is licensed under the **Apache License 2.0** (`LICENSE`). Below is the breakdown of open-source Rust crates, frontend npm packages, and offline fonts bundled or linked in this workspace.

---

## 1. Core Rust Crates (`Cargo.toml`)

| Crate | Purpose in RunLens | License |
| :--- | :--- | :--- |
| `tokio` (1.43) | Async process supervision & I/O runtime | MIT |
| `clap` (4.5) | CLI subcommand & flag parser | MIT OR Apache-2.0 |
| `anyhow` / `thiserror` | Structured error handling | MIT OR Apache-2.0 |
| `tracing` / `tracing-subscriber` | Diagnostic logging | MIT |
| `serde` / `serde_json` | JSON serialization for metrics, manifests, IPC | MIT OR Apache-2.0 |
| `ulid` / `chrono` | Monotonic run identifiers & RFC3339 timestamps | MIT / MIT OR Apache-2.0 |
| `rusqlite` (0.32, `bundled`) | Embedded SQLite WAL database (statically bundled) | MIT (SQLite is Public Domain) |
| `blake3` (1.5) | Cryptographic hashing for CAS deduplication & Merkle chain | CC0-1.0 OR Apache-2.0 |
| `zstd` (0.13) | High-speed lossless artifact compression | BSD-3-Clause |
| `ignore` (0.4) | `.gitignore`-aware workspace file scanning | Unlicense OR MIT |
| `similar` (2.6) | Unified & line-by-line code/JSON/CSV diffing | Apache-2.0 |
| `aes-gcm` (0.10) | Authenticated AES-256-GCM artifact encryption (`RLV1`) | Apache-2.0 OR MIT |
| `argon2` (0.5) | Memory-hard password-based key derivation (`Argon2id`) | MIT OR Apache-2.0 |
| `keyring` (3.6) | OS Credential Manager / Keychain / Secret Service integration | MIT OR Apache-2.0 |
| `rand` / `hex` / `zeroize` | Secure nonces, tokens, hex encoding & memory zeroization | MIT OR Apache-2.0 |
| `regex` (1.11) | Pre-write in-memory secret redaction patterns | MIT OR Apache-2.0 |
| `sysinfo` (0.33) | Cross-platform CPU & RAM telemetry sampling | MIT |
| `nvml-wrapper` (0.10) | Optional NVIDIA GPU & VRAM utilization sampling | MIT OR Apache-2.0 |
| `git2` (0.19) | `libgit2` bindings for branch, HEAD commit & uncommitted diffs | MIT OR Apache-2.0 |
| `axum` (0.7) / `tower-http` (0.6) | Localhost-only headless SSH web server & static serving | MIT |
| `tauri` (2.2) / `tauri-build` (2.0) | Native desktop webview shell & IPC bridge | Apache-2.0 OR MIT |

---

## 2. Frontend Packages & Bundled Fonts (`apps/desktop/package.json`)

| Package | Purpose in RunLens | License |
| :--- | :--- | :--- |
| `react` / `react-dom` (18.3) | Desktop UI rendering | MIT |
| `zustand` (5.0) | Lightweight client state management | MIT |
| `chart.js` (4.6) / `react-chartjs-2` (6.0) | Hardware telemetry & multi-run trend charts | MIT |
| `lucide-react` (0.469) | Enterprise vector icons | ISC |
| `@tanstack/react-virtual` (3.11) | Virtualized list support | MIT |
| `@tauri-apps/api` (2.2) | Native Tauri IPC bindings | Apache-2.0 OR MIT |
| `tailwindcss` (4.0) / `@tailwindcss/vite` | Utility-first styling & design tokens | MIT |
| `@fontsource/inter` (6.0) | Bundled offline `Inter` `.woff2` UI font (zero CDN calls) | OFL-1.1 (SIL Open Font License) |
| `@fontsource/jetbrains-mono` (6.0) | Bundled offline `JetBrains Mono` `.woff2` code/log font | OFL-1.1 (SIL Open Font License) |

> **Note:** No proprietary, GPL-copyleft, or cloud-telemetry SDKs are included in RunLens binaries.
