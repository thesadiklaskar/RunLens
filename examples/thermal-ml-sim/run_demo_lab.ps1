param(
    [string]$DemoDir = "C:\Users\PC\Desktop\RunLens-Lab-Demo"
)

$ErrorActionPreference = "Stop"
$RunLensExe = "C:\Users\PC\Desktop\Prep\RunLens\target\debug\runlens.exe"
$SourceScript = "C:\Users\PC\Desktop\Prep\RunLens\examples\thermal-ml-sim\train_thermal_surrogate.py"

if (Test-Path $DemoDir) {
    Remove-Item -Recurse -Force $DemoDir
}
New-Item -ItemType Directory -Path $DemoDir | Out-Null
Copy-Item $SourceScript (Join-Path $DemoDir "train_thermal_surrogate.py")

Set-Location $DemoDir

# Initialize Git repo for authentic code diff tracking
git init -q
git config user.email "engineer@runlens.dev"
git config user.name "RunLens Engineer"
git add train_thermal_surrogate.py
git commit -q -m "Initial thermal surrogate solver"

# Initialize RunLens store
& $RunLensExe init

Write-Host "`n--- Running Experiment #1 (Baseline) ---" -ForegroundColor Cyan
& $RunLensExe run --tag baseline --note "Adam + L2 baseline on main" -- python train_thermal_surrogate.py --lr 0.002 --epochs 40 --regularization l2

Write-Host "`n--- Running Experiment #2 (Expected Divergence Failure) ---" -ForegroundColor Yellow
$ErrorActionPreference = "Continue"
& $RunLensExe run --note "High LR divergence test" -- python train_thermal_surrogate.py --lr 0.08 --epochs 40 --regularization none
$ErrorActionPreference = "Stop"

# Simulate an engineer making an uncommitted local code edit before committing
$content = Get-Content "train_thermal_surrogate.py" -Raw
$updated = $content.Replace('base_decay = 0.065 if "cosine" in args.regularization else 0.042', 'base_decay = 0.082 if "cosine" in args.regularization else 0.042')
Set-Content "train_thermal_surrogate.py" $updated

Write-Host "`n--- Running Experiment #3 (Uncommitted Code Edit + Cosine L2 + Secret Scrubbing) ---" -ForegroundColor Green
$env:RUNLENS_DEMO_SECRET = "ghp_99887766554433221100abcdefghij"
& $RunLensExe run --tag best --tag candidate --note "Tuned cosine decay (uncommitted edit)" -- python train_thermal_surrogate.py --lr 0.001 --epochs 50 --regularization cosine_l2
Remove-Item Env:RUNLENS_DEMO_SECRET -ErrorAction SilentlyContinue

Write-Host "`n--- Verifying Merkle Chain & Summary ---" -ForegroundColor Cyan
& $RunLensExe list
& $RunLensExe verify

Write-Host "`nReady! Open RunLens Desktop App -> Settings -> Workspace Path: $DemoDir" -ForegroundColor Green
