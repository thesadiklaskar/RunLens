"""
Thermal Physics Surrogate Model Simulation (Zero-Dependency Scientific Workload)
Generates authentic training logs, metrics.json, CSV predictions, and real PNG plots.
"""
import argparse
import csv
import json
import math
import os
import random
import struct
import time
import zlib


def write_png(path: str, width: int, height: int, pixels: bytearray) -> None:
    """Writes an RGB bytearray (width * height * 3) as a standard PNG file."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", crc)

    raw_rows = bytearray()
    stride = width * 3
    for y in range(height):
        raw_rows.append(0)  # Filter type 0 (None)
        raw_rows.extend(pixels[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png_bytes)


def draw_line_plot_png(path: str, train_losses: list[float], val_losses: list[float]) -> None:
    w, h = 640, 320
    buf = bytearray([255] * (w * h * 3))

    def set_px(x: int, y: int, rgb: tuple[int, int, int]) -> None:
        if 0 <= x < w and 0 <= y < h:
            idx = (y * w + x) * 3
            buf[idx], buf[idx + 1], buf[idx + 2] = rgb

    def draw_thick_line(x0: int, y0: int, x1: int, y1: int, rgb: tuple[int, int, int], r: int = 1) -> None:
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for s in range(steps + 1):
            t = s / steps
            cx = int(round(x0 + (x1 - x0) * t))
            cy = int(round(y0 + (y1 - y0) * t))
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    set_px(cx + dx, cy + dy, rgb)

    # Subtle gridlines
    pad_l, pad_r, pad_t, pad_b = 48, 24, 24, 36
    for frac in [0.0, 0.25, 0.5, 0.75, 1.0]:
        gy = int(pad_t + frac * (h - pad_t - pad_b))
        for gx in range(pad_l, w - pad_r):
            set_px(gx, gy, (226, 232, 240))
    # Axes
    for gy in range(pad_t, h - pad_b):
        set_px(pad_l, gy, (100, 116, 139))
    for gx in range(pad_l, w - pad_r):
        set_px(gx, h - pad_b, (100, 116, 139))

    max_v = max(max(train_losses), max(val_losses), 0.1)
    n = max(len(train_losses) - 1, 1)

    def to_xy(i: int, val: float) -> tuple[int, int]:
        x = int(pad_l + (i / n) * (w - pad_l - pad_r))
        y = int(h - pad_b - min(val / max_v, 1.0) * (h - pad_t - pad_b))
        return x, y

    for i in range(len(train_losses) - 1):
        x0, y0 = to_xy(i, train_losses[i])
        x1, y1 = to_xy(i + 1, train_losses[i + 1])
        draw_thick_line(x0, y0, x1, y1, (37, 99, 235), r=1)  # Cobalt blue

    for i in range(len(val_losses) - 1):
        x0, y0 = to_xy(i, val_losses[i])
        x1, y1 = to_xy(i + 1, val_losses[i + 1])
        draw_thick_line(x0, y0, x1, y1, (5, 150, 105), r=1)  # Emerald green

    write_png(path, w, h, buf)


def draw_thermal_heatmap_png(path: str, lr: float, reg: str) -> None:
    w, h = 320, 200
    buf = bytearray(w * h * 3)
    phase = 0.45 if "cosine" in reg else 0.15
    sharpness = 2.4 if lr <= 0.002 else 1.1
    for y in range(h):
        ny = (y / h) * 2.0 - 1.0
        for x in range(w):
            nx = (x / w) * 2.0 - 1.0
            r2 = nx * nx + ny * ny
            field = math.exp(-r2 * sharpness) * (0.78 + 0.22 * math.cos(nx * 5.0 + phase) * math.sin(ny * 4.0))
            t = max(0.0, min(1.0, field))
            red = int(255 * min(1.0, t * 1.6))
            green = int(255 * max(0.0, 1.0 - abs(t - 0.55) * 2.0))
            blue = int(255 * max(0.0, 1.0 - t * 1.4))
            idx = (y * w + x) * 3
            buf[idx], buf[idx + 1], buf[idx + 2] = red, green, blue
    write_png(path, w, h, buf)


def main() -> int:
    parser = argparse.ArgumentParser(description="Thermal Surrogate Solver")
    parser.add_argument("--lr", type=float, default=0.001)
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--regularization", type=str, default="l2")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    random.seed(args.seed)
    os.makedirs("outputs", exist_ok=True)

    print(f"[ThermalNet] Starting surrogate solve | lr={args.lr} epochs={args.epochs} reg={args.regularization}")
    if os.environ.get("RUNLENS_DEMO_SECRET"):
        print(f"[WARN] Upstream mirror token detected: {os.environ['RUNLENS_DEMO_SECRET']}")

    train_losses = []
    val_losses = []
    diverged = args.lr > 0.02

    base_decay = 0.065 if "cosine" in args.regularization else 0.042
    for ep in range(1, args.epochs + 1):
        # Light CPU work so hardware telemetry records an authentic execution curve
        acc = 0.0
        for k in range(35000):
            acc += math.sin(k * 0.001 + ep) * math.cos(k * 0.0007)
        _ = acc
        time.sleep(0.03)

        if diverged:
            t_loss = 0.45 * math.exp(ep * 0.05) + random.uniform(0.01, 0.05)
            v_loss = t_loss * 1.15
        else:
            t_loss = 0.58 * math.exp(-base_decay * ep) + 0.012 + random.uniform(-0.003, 0.003)
            v_loss = 0.62 * math.exp(-base_decay * 0.92 * ep) + (0.015 if "cosine" in args.regularization else 0.028) + random.uniform(-0.004, 0.004)

        train_losses.append(max(0.005, t_loss))
        val_losses.append(max(0.005, v_loss))

        if ep % 10 == 0 or ep == args.epochs:
            accuracy = max(0.45, min(0.992, 1.0 - val_losses[-1] * 1.35))
            print(f"[Epoch {ep:03d}/{args.epochs}] train_loss={train_losses[-1]:.4f} val_loss={val_losses[-1]:.4f} accuracy={accuracy:.4f}")

        if diverged and ep >= 20:
            print("[ERROR] Gradient explosion detected (NaN loss at epoch 20). Aborting run.")
            draw_line_plot_png("outputs/loss_curve.png", train_losses, val_losses)
            return 1

    final_val = val_losses[-1]
    final_train = train_losses[-1]
    final_acc = max(0.5, min(0.995, 1.0 - final_val * 1.35))
    mae_k = final_val * 42.5
    rmse_k = final_val * 54.0

    # Generate real PNG plots
    draw_line_plot_png("outputs/loss_curve.png", train_losses, val_losses)
    draw_thermal_heatmap_png("outputs/thermal_heatmap.png", args.lr, args.regularization)

    # Generate real CSV predictions table
    with open("outputs/predictions.csv", "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["sensor_id", "true_temp_k", "pred_temp_k", "abs_error_k", "status"])
        for i in range(1, 21):
            true_t = 310.0 + i * 4.2
            err = round(random.uniform(-mae_k, mae_k), 3)
            pred_t = round(true_t + err, 3)
            status = "OK" if abs(err) < 2.0 else "DRIFT"
            writer.writerow([f"TH-{i:03d}", round(true_t, 2), pred_t, round(abs(err), 3), status])

    with open("metrics.json", "w") as f:
        json.dump(
            {
                "train_loss": round(final_train, 5),
                "val_loss": round(final_val, 5),
                "accuracy": round(final_acc, 5),
                "mae_kelvin": round(mae_k, 3),
                "rmse_kelvin": round(rmse_k, 3),
            },
            f,
            indent=2,
        )

    print(f"[ThermalNet] Finished! mae_kelvin={mae_k:.3f} rmse_kelvin={rmse_k:.3f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
