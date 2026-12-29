$ErrorActionPreference = "Stop"
$env:PATH = "C:\Users\PC\.cargo\bin;$env:PATH"

$Root = "C:\Users\PC\Desktop\Prep\RunLens"
Set-Location $Root

Write-Host "=== 1. Rust Workspace Unit & Integration Tests ===" -ForegroundColor Cyan
cargo test --workspace
if ($LASTEXITCODE -ne 0) { throw "cargo test failed" }

Write-Host "`n=== 2. Release Binary Build (runlens-cli) ===" -ForegroundColor Cyan
cargo build --release -p runlens-cli
if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed" }

Write-Host "`n=== 3. Frontend Tests & Production Build ===" -ForegroundColor Cyan
Set-Location (Join-Path $Root "apps\desktop")
npm test
if ($LASTEXITCODE -ne 0) { throw "npm test failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }

Write-Host "`n=== 4. Robotics R&D Demo + Vault Verification ===" -ForegroundColor Cyan
Set-Location $Root
powershell -ExecutionPolicy Bypass -File (Join-Path $Root "examples\robotics-nav-lab\run_robotics_demo.ps1")
if ($LASTEXITCODE -ne 0) { throw "robotics demo failed" }

Write-Host "`nALL VERIFICATION CHECKS PASSED!" -ForegroundColor Green
