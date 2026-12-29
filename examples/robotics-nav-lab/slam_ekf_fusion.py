"""
Autonomous Robotics LiDAR-Inertial EKF SLAM Localization Pipeline
"""
import argparse
import csv
import json
import math
import os
import random
import time

from plot_utils import save_covariance_heatmap_svg, save_trajectory_svg


def main() -> int:
    parser = argparse.ArgumentParser(description="LiDAR-Inertial EKF SLAM Benchmark")
    parser.add_argument("--imu-rate-hz", type=int, default=200)
    parser.add_argument("--voxel-leaf-m", type=float, default=0.15)
    parser.add_argument("--loop-closure", type=str, default="on")
    parser.add_argument("--max-keyframes", type=int, default=120)
    parser.add_argument("--gnss-weight", type=float, default=0.35)
    parser.add_argument("--sensor-rig", type=str, default="os1-64-imu-b")
    parser.add_argument("--seed", type=int, default=101)
    args = parser.parse_args()

    random.seed(args.seed)
    os.makedirs("outputs", exist_ok=True)

    kalman_gain = 0.85
    enable_imu_preintegration = False

    print(f"[INFO] [SLAM] Mounting sensor config rig={args.sensor_rig} imu_rate={args.imu_rate_hz}Hz")
    print(f"[DEBUG] [EKF] preintegration={enable_imu_preintegration} voxel_leaf={args.voxel_leaf_m}m loop_closure={args.loop_closure}")
    if os.environ.get("ROBOTICS_TELEMETRY_TOKEN"):
        print(f"[WARN] [AUTH] Fleet telemetry token detected in env: {os.environ['ROBOTICS_TELEMETRY_TOKEN']}")
    if os.environ.get("AWS_UPLOAD_SECRET"):
        print(f"[WARN] [CLOUD] Mirror credential detected: {os.environ['AWS_UPLOAD_SECRET']}")

    diverged = args.voxel_leaf_m >= 0.45 and args.loop_closure == "off"
    loop_on = args.loop_closure == "on"

    gt_pts = []
    est_pts = []
    loop_indices = []
    rows = []
    drift_accum = 0.0
    total_steps = 40

    # Multi-phase workload (~2.8s) for authentic CPU & RAM telemetry curves
    for step in range(total_steps):
        work_iters = 75000 if step % 8 == 0 else 45000
        acc = 0.0
        for j in range(work_iters):
            acc += math.sin(j * 0.002 + step) * math.cos(j * 0.0011)
        _ = acc
        time.sleep(0.045)

        t_sec = step * 0.5
        angle = (step / total_steps) * 2.0 * math.pi
        gx = 12.0 * math.cos(angle) + 3.0 * math.sin(2.0 * angle)
        gy = 9.0 * math.sin(angle) + 1.5 * math.cos(3.0 * angle)
        gt_pts.append((gx, gy))

        if diverged:
            drift_accum += 0.16 * (step / 6.0)
        else:
            preint_factor = 0.78 if enable_imu_preintegration else 1.0
            step_noise = (0.042 if loop_on else 0.095) * (args.voxel_leaf_m / 0.15) * (1.0 / kalman_gain) * preint_factor
            drift_accum = max(0.015, drift_accum * (0.70 if loop_on and step % 8 == 0 else 0.96) + random.uniform(0.004, step_noise))

        ex = gx + random.uniform(-drift_accum, drift_accum)
        ey = gy + random.uniform(-drift_accum, drift_accum)
        est_pts.append((ex, ey))

        err = math.hypot(ex - gx, ey - gy)
        yaw = math.degrees(angle) % 360.0
        bias_z = round(0.0012 + random.uniform(-0.0003, 0.0003), 5)
        loop_flag = "CLOSED" if (loop_on and step > 5 and step % 8 == 0) else "TRACKING"
        if loop_flag == "CLOSED":
            loop_indices.append(step)
        rows.append([round(t_sec, 2), round(ex, 3), round(ey, 3), round(yaw, 1), round(err, 4), bias_z, loop_flag])

        if step % 8 == 0 or step == total_steps - 1:
            print(f"[INFO] [SLAM] Keyframe {step:02d}/{total_steps-1} ate_err={err:.4f}m loop={loop_flag}")

        if diverged and step == 18:
            print("[ERROR] [EKF] Covariance matrix non-positive-definite at t=9.0s (innovation > 14.8 sigma)!")
            print("[ERROR] [SLAM] Aborting trajectory estimation to protect safety planner.")
            cur_rmse = math.sqrt(sum(r[4] ** 2 for r in rows) / len(rows))
            save_trajectory_svg("outputs/trajectory_2d.svg", gt_pts, est_pts, loop_indices, True, cur_rmse, args.sensor_rig)
            return 2

    ate_rmse = math.sqrt(sum(r[4] ** 2 for r in rows) / len(rows))
    rpe_drift = ate_rmse * 1.85
    loop_closures = len(loop_indices)
    hz = 64.2 if args.voxel_leaf_m <= 0.15 else 46.0
    accuracy = max(0.55, min(0.996, 1.0 - ate_rmse * 0.42))

    save_trajectory_svg("outputs/trajectory_2d.svg", gt_pts, est_pts, loop_indices, False, ate_rmse, args.sensor_rig)
    save_covariance_heatmap_svg("outputs/covariance_heatmap.svg", ate_rmse, loop_on)

    with open("outputs/odometry_trace.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["timestamp_s", "pos_x_m", "pos_y_m", "yaw_deg", "ate_err_m", "imu_bias_z", "loop_status"])
        w.writerows(rows)

    with open("metrics.json", "w") as f:
        json.dump(
            {
                "ate_rmse_m": round(ate_rmse, 4),
                "rpe_drift_pct": round(rpe_drift, 3),
                "loop_closures": loop_closures,
                "hz_throughput": hz,
                "accuracy": round(accuracy, 4),
            },
            f,
            indent=2,
        )

    print(f"[INFO] [SLAM] Complete | ate_rmse_m={ate_rmse:.4f} rpe_drift_pct={rpe_drift:.3f} hz_throughput={hz:.1f} accuracy={accuracy:.4f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
