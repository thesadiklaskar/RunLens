param(
    [string]$DemoDir = "C:\Users\PC\Desktop\RunLens-Lab-Demo"
)

$ErrorActionPreference = "Stop"
$ReleaseExe = "C:\Users\PC\Desktop\Prep\RunLens\target\release\runlens.exe"
$DebugExe = "C:\Users\PC\Desktop\Prep\RunLens\target\debug\runlens.exe"
$RunLensExe = if (Test-Path $ReleaseExe) { $ReleaseExe } else { $DebugExe }
$SrcDir = "C:\Users\PC\Desktop\Prep\RunLens\examples\robotics-nav-lab"

if (Test-Path $DemoDir) {
    Remove-Item -Recurse -Force $DemoDir
}
New-Item -ItemType Directory -Path (Join-Path $DemoDir "src") | Out-Null
New-Item -ItemType Directory -Path (Join-Path $DemoDir "configs") | Out-Null

Copy-Item (Join-Path $SrcDir "plot_utils.py") (Join-Path $DemoDir "src\plot_utils.py")
Copy-Item (Join-Path $SrcDir "slam_ekf_fusion.py") (Join-Path $DemoDir "src\slam_ekf_fusion.py")
Copy-Item (Join-Path $SrcDir "mpc_motion_planner.py") (Join-Path $DemoDir "src\mpc_motion_planner.py")

Set-Content (Join-Path $DemoDir "README.md") "# Autonomous Navigation Stack (SLAM + MPC)`nLocal R&D workspace tracked by RunLens."
Set-Content (Join-Path $DemoDir "configs\sensor_rig.yaml") "lidar: OS1-128`nimu_hz: 400`ngnss_frame: ENU`n"

Set-Location $DemoDir

# Initialize Git repo
git init -q
git config user.email "robotics-rd@runlens.dev"
git config user.name "Autonomous Systems Team"
git add README.md configs/sensor_rig.yaml src/plot_utils.py src/slam_ekf_fusion.py src/mpc_motion_planner.py
git commit -q -m "Initial EKF SLAM and MPC trajectory planner baseline"

& $RunLensExe init

Write-Host "`n--- #r1: EKF SLAM Baseline (main) ---" -ForegroundColor Cyan
& $RunLensExe run --tag slam --tag baseline --note "OS1-64 LiDAR EKF baseline without loop closure" -- python src/slam_ekf_fusion.py --imu-rate-hz 200 --voxel-leaf-m 0.25 --loop-closure off --max-keyframes 100 --gnss-weight 0.20 --sensor-rig os1-64-imu-a --seed 101

Write-Host "`n--- #r2: MPC Motion Planner Baseline (main) ---" -ForegroundColor Cyan
& $RunLensExe run --tag mpc --tag baseline --note "OSQP cold-start horizon=15" -- python src/mpc_motion_planner.py --horizon 15 --dt-ms 50 --max-vel 2.8 --jerk-weight 0.9 --obstacle-margin 0.55 --solver osqp

# Branch feat/ekf-imu-preintegration + Commit 2
git checkout -q -b feat/ekf-imu-preintegration

Write-Host "`n--- #r3: EKF Covariance Divergence Failure ---" -ForegroundColor Yellow
$ErrorActionPreference = "Continue"
& $RunLensExe run --tag slam --note "Aggressive voxel downsample + no loop closure (diverged)" -- python src/slam_ekf_fusion.py --imu-rate-hz 100 --voxel-leaf-m 0.50 --loop-closure off --max-keyframes 80 --gnss-weight 0.10 --sensor-rig os1-64-imu-a --seed 102
$ErrorActionPreference = "Stop"

# Commit real engineering improvements to slam_ekf_fusion.py
$slamCode = Get-Content "src\slam_ekf_fusion.py" -Raw
$slamCode = $slamCode.Replace("kalman_gain = 0.85", "kalman_gain = 1.15").Replace("enable_imu_preintegration = False", "enable_imu_preintegration = True")
Set-Content "src\slam_ekf_fusion.py" $slamCode
git add src/slam_ekf_fusion.py
git commit -q -m "Enable IMU preintegration and tune Kalman gain to 1.15"

Write-Host "`n--- #r4: EKF SLAM + IMU Preintegration (feat/ekf-imu-preintegration) ---" -ForegroundColor Cyan
& $RunLensExe run --tag slam --tag ekf-v2 --note "Enabled loop closure + IMU preintegration" -- python src/slam_ekf_fusion.py --imu-rate-hz 200 --voxel-leaf-m 0.15 --loop-closure on --max-keyframes 160 --gnss-weight 0.40 --sensor-rig os1-64-imu-b --seed 103

# Simulate uncommitted local code edit + leaked secrets scrubbed automatically
$slamCode = Get-Content "src\slam_ekf_fusion.py" -Raw
$slamCode = $slamCode.Replace("kalman_gain = 1.15", "kalman_gain = 1.42")
Set-Content "src\slam_ekf_fusion.py" $slamCode

Write-Host "`n--- #r5: EKF SLAM Best Candidate (Uncommitted Diff + Secret Scrubbing) ---" -ForegroundColor Green
$env:ROBOTICS_TELEMETRY_TOKEN = "ghp_RobotFleet99887766554433221100abc"
$env:AWS_UPLOAD_SECRET = "AKIAIOSFODNN7EXAMPLE"
& $RunLensExe run --tag slam --tag best --tag candidate --note "Adaptive Kalman gain 1.42 + 400Hz IMU (uncommitted)" -- python src/slam_ekf_fusion.py --imu-rate-hz 400 --voxel-leaf-m 0.10 --loop-closure on --max-keyframes 240 --gnss-weight 0.55 --sensor-rig os1-128-imu-pro --seed 104
Remove-Item Env:ROBOTICS_TELEMETRY_TOKEN -ErrorAction SilentlyContinue
Remove-Item Env:AWS_UPLOAD_SECRET -ErrorAction SilentlyContinue

Write-Host "`n--- #r6: MPC Warm-Start Horizon=25 ---" -ForegroundColor Cyan
& $RunLensExe run --tag mpc --tag exp --note "OSQP warm-start horizon=25" -- python src/mpc_motion_planner.py --horizon 25 --dt-ms 40 --max-vel 3.4 --jerk-weight 1.4 --obstacle-margin 0.65 --solver osqp_warm

Write-Host "`n--- #r7: MPC Production Candidate Horizon=30 ---" -ForegroundColor Green
& $RunLensExe run --tag mpc --tag best --tag prod-candidate --note "Tuned jerk smoothness + warm-start solver" -- python src/mpc_motion_planner.py --horizon 30 --dt-ms 35 --max-vel 3.6 --jerk-weight 1.8 --obstacle-margin 0.70 --solver osqp_warm

Write-Host "`n--- Exporting Portable Bundle & Enabling AES-256-GCM Vault ---" -ForegroundColor Cyan
& $RunLensExe export "#r5" -o "best_slam_candidate.runlens"
if ($LASTEXITCODE -ne 0) { throw "export failed" }
& $RunLensExe vault enable --passphrase "robotics-rd-enterprise"
if ($LASTEXITCODE -ne 0) { throw "vault enable failed" }
& $RunLensExe vault status
if ($LASTEXITCODE -ne 0) { throw "vault status failed" }

Write-Host "`n--- #r8: Vault-Encrypted Final Verification Run ---" -ForegroundColor Green
& $RunLensExe run --tag slam --tag vault-encrypted --tag release --note "Final encrypted verification run (AES-256-GCM + OS Keychain)" -- python src/slam_ekf_fusion.py --imu-rate-hz 400 --voxel-leaf-m 0.10 --loop-closure on --max-keyframes 260 --gnss-weight 0.60 --sensor-rig os1-128-imu-pro --seed 105
if ($LASTEXITCODE -ne 0) { throw "#r8 run failed" }

Write-Host "`n--- Verifying Merkle Chain & Diff ---" -ForegroundColor Cyan
& $RunLensExe verify
if ($LASTEXITCODE -ne 0) { throw "verify failed" }
& $RunLensExe diff "#r1" "#r8"
if ($LASTEXITCODE -ne 0) { throw "diff failed" }

Write-Host "`nReady! Open RunLens -> Settings -> Workspace Path: $DemoDir" -ForegroundColor Green
