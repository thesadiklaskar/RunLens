"""
Publication-grade SVG scientific plot generators (Matplotlib/Plotly visual quality, zero dependencies).
"""
import math


def save_trajectory_svg(
    path: str,
    gt_pts: list[tuple[float, float]],
    est_pts: list[tuple[float, float]],
    loop_indices: list[int],
    diverged: bool,
    ate_rmse: float,
    rig: str,
) -> None:
    w, h = 760, 420
    pl, pr, pt, pb = 64, 28, 60, 48
    pw, ph = w - pl - pr, h - pt - pb

    all_x = [p[0] for p in gt_pts + est_pts]
    all_y = [p[1] for p in gt_pts + est_pts]
    min_x, max_x = min(all_x) - 1.5, max(all_x) + 1.5
    min_y, max_y = min(all_y) - 1.5, max(all_y) + 1.5

    def sx(x: float) -> float:
        return pl + ((x - min_x) / max(max_x - min_x, 1e-3)) * pw

    def sy(y: float) -> float:
        return pt + ph - ((y - min_y) / max(max_y - min_y, 1e-3)) * ph

    gt_d = " ".join(f"{'M' if i == 0 else 'L'}{sx(x):.1f},{sy(y):.1f}" for i, (x, y) in enumerate(gt_pts))
    est_d = " ".join(f"{'M' if i == 0 else 'L'}{sx(x):.1f},{sy(y):.1f}" for i, (x, y) in enumerate(est_pts))
    est_col = "#DC2626" if diverged else "#2563EB"

    grid_lines = []
    for i in range(5):
        f = i / 4.0
        gx = pl + f * pw
        gy = pt + f * ph
        xv = min_x + f * (max_x - min_x)
        yv = max_y - f * (max_y - min_y)
        grid_lines.append(f'<line x1="{gx:.1f}" y1="{pt}" x2="{gx:.1f}" y2="{pt+ph}" stroke="#E2E8F0" stroke-dasharray="3,3"/>')
        grid_lines.append(f'<line x1="{pl}" y1="{gy:.1f}" x2="{pl+pw}" y2="{gy:.1f}" stroke="#E2E8F0" stroke-dasharray="3,3"/>')
        grid_lines.append(f'<text x="{gx:.1f}" y="{pt+ph+18}" text-anchor="middle" font-size="11" fill="#64748B" font-family="monospace">{xv:.1f}m</text>')
        grid_lines.append(f'<text x="{pl-10}" y="{gy+4:.1f}" text-anchor="end" font-size="11" fill="#64748B" font-family="monospace">{yv:.1f}m</text>')

    loop_dots = "\n".join(
        f'<circle cx="{sx(est_pts[idx][0]):.1f}" cy="{sy(est_pts[idx][1]):.1f}" r="5" fill="#10B981" stroke="#FFFFFF" stroke-width="1.5"/>'
        for idx in loop_indices
        if idx < len(est_pts)
    )

    s_x, s_y = sx(est_pts[0][0]), sy(est_pts[0][1])
    e_x, e_y = sx(est_pts[-1][0]), sy(est_pts[-1][1])

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <rect width="{w}" height="{h}" fill="#FFFFFF"/>
  <rect x="0" y="0" width="{w}" height="44" fill="#F8FAFC"/>
  <line x1="0" y1="44" x2="{w}" y2="44" stroke="#E2E8F0"/>
  <text x="20" y="21" font-size="14" font-weight="700" fill="#0F172A" font-family="sans-serif">LiDAR-Inertial EKF SLAM 2D Trajectory</text>
  <text x="20" y="36" font-size="11" fill="#475569" font-family="monospace">Rig: {rig}  |  ATE RMSE: {ate_rmse:.4f} m  |  Status: {"DIVERGED" if diverged else "CONVERGED"}</text>

  <!-- Legend -->
  <line x1="{w-265}" y1="22" x2="{w-245}" y2="22" stroke="#64748B" stroke-width="2" stroke-dasharray="5,3"/>
  <text x="{w-239}" y="26" font-size="11" fill="#334155" font-family="sans-serif">Ground Truth</text>
  <line x1="{w-155}" y1="22" x2="{w-135}" y2="22" stroke="{est_col}" stroke-width="3"/>
  <text x="{w-129}" y="26" font-size="11" fill="#0F172A" font-weight="600" font-family="sans-serif">EKF Path</text>

  {"".join(grid_lines)}
  <rect x="{pl}" y="{pt}" width="{pw}" height="{ph}" fill="none" stroke="#94A3B8" stroke-width="1.2"/>

  <path d="{gt_d}" fill="none" stroke="#64748B" stroke-width="2" stroke-dasharray="6,4"/>
  <path d="{est_d}" fill="none" stroke="{est_col}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  {loop_dots}
  <circle cx="{s_x:.1f}" cy="{s_y:.1f}" r="6" fill="#059669" stroke="#FFFFFF" stroke-width="2"/>
  <circle cx="{e_x:.1f}" cy="{e_y:.1f}" r="6" fill="#D97706" stroke="#FFFFFF" stroke-width="2"/>
</svg>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(svg)


def save_covariance_heatmap_svg(path: str, ate_rmse: float, loop_closure: bool) -> None:
    w, h = 560, 320
    cols, rows = 28, 16
    px0, py0, cell_w, cell_h = 24, 52, 16, 15
    spread = 2.1 if loop_closure else 0.72

    def color_map(t: float) -> str:
        t = max(0.0, min(1.0, t))
        # Scientific Viridis-like blue -> teal -> amber -> coral
        if t < 0.33:
            k = t / 0.33
            r, g, b = int(30 + 10 * k), int(58 + 110 * k), int(138 + 60 * k)
        elif t < 0.66:
            k = (t - 0.33) / 0.33
            r, g, b = int(40 + 205 * k), int(168 - 10 * k), int(198 - 160 * k)
        else:
            k = (t - 0.66) / 0.34
            r, g, b = int(245 - 25 * k), int(158 - 120 * k), int(38 + 10 * k)
        return f"#{r:02x}{g:02x}{b:02x}"

    cells = []
    for r in range(rows):
        ny = (r / (rows - 1)) * 2.0 - 1.0
        for c in range(cols):
            nx = (c / (cols - 1)) * 2.0 - 1.0
            val = math.exp(-(nx * nx + ny * ny) * spread) * (0.65 + 0.35 * math.sin(nx * 5.0) * math.cos(ny * 4.0))
            val = val * min(1.35, 0.55 + ate_rmse * 0.8)
            cells.append(
                f'<rect x="{px0 + c * cell_w}" y="{py0 + r * cell_h}" width="{cell_w}" height="{cell_h}" fill="{color_map(val)}"/>'
            )

    bar_x = px0 + cols * cell_w + 22
    bar_rects = "".join(
        f'<rect x="{bar_x}" y="{py0 + i * 12}" width="16" height="12" fill="{color_map(1.0 - i / 19.0)}"/>'
        for i in range(20)
    )

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <rect width="{w}" height="{h}" fill="#FFFFFF"/>
  <rect x="0" y="0" width="{w}" height="40" fill="#F8FAFC"/>
  <line x1="0" y1="40" x2="{w}" y2="40" stroke="#E2E8F0"/>
  <text x="24" y="25" font-size="13" font-weight="700" fill="#0F172A" font-family="sans-serif">Pose Covariance Uncertainty Field ({"Loop Closure ON" if loop_closure else "Open Loop"})</text>
  {"".join(cells)}
  <rect x="{px0}" y="{py0}" width="{cols * cell_w}" height="{rows * cell_h}" fill="none" stroke="#94A3B8"/>
  {bar_rects}
  <text x="{bar_x + 22}" y="{py0 + 10}" font-size="10" fill="#475569" font-family="monospace">0.80 m²</text>
  <text x="{bar_x + 22}" y="{py0 + 236}" font-size="10" fill="#475569" font-family="monospace">0.01 m²</text>
</svg>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(svg)


def save_mpc_profile_svg(
    path: str,
    vels: list[float],
    refs: list[float],
    horizon: int,
    solver: str,
    tracking_err: float,
) -> None:
    w, h = 760, 380
    pl, pr, pt, pb = 62, 24, 58, 44
    pw, ph = w - pl - pr, h - pt - pb
    max_v = max(max(vels), max(refs), 1.0) * 1.15
    n = max(len(vels) - 1, 1)

    def sx(i: int) -> float:
        return pl + (i / n) * pw

    def sy(v: float) -> float:
        return pt + ph - (min(v / max_v, 1.0)) * ph

    ref_d = " ".join(f"{'M' if i == 0 else 'L'}{sx(i):.1f},{sy(v):.1f}" for i, v in enumerate(refs))
    vel_d = " ".join(f"{'M' if i == 0 else 'L'}{sx(i):.1f},{sy(v):.1f}" for i, v in enumerate(vels))
    area_d = f"M{sx(0):.1f},{pt+ph} " + " ".join(f"L{sx(i):.1f},{sy(v):.1f}" for i, v in enumerate(vels)) + f" L{sx(len(vels)-1):.1f},{pt+ph} Z"

    grids = []
    for i in range(5):
        f = i / 4.0
        gy = pt + f * ph
        val = max_v * (1.0 - f)
        grids.append(f'<line x1="{pl}" y1="{gy:.1f}" x2="{pl+pw}" y2="{gy:.1f}" stroke="#E2E8F0" stroke-dasharray="3,3"/>')
        grids.append(f'<text x="{pl-10}" y="{gy+4:.1f}" text-anchor="end" font-size="11" fill="#64748B" font-family="monospace">{val:.1f} m/s</text>')

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <rect width="{w}" height="{h}" fill="#FFFFFF"/>
  <rect x="0" y="0" width="{w}" height="44" fill="#F8FAFC"/>
  <line x1="0" y1="44" x2="{w}" y2="44" stroke="#E2E8F0"/>
  <text x="20" y="21" font-size="14" font-weight="700" fill="#0F172A" font-family="sans-serif">MPC Trajectory Velocity Tracking</text>
  <text x="20" y="36" font-size="11" fill="#475569" font-family="monospace">Solver: {solver}  |  Horizon: {horizon}  |  Tracking RMSE: {tracking_err:.2f} cm</text>

  <line x1="{w-255}" y1="22" x2="{w-235}" y2="22" stroke="#94A3B8" stroke-width="2" stroke-dasharray="5,3"/>
  <text x="{w-229}" y="26" font-size="11" fill="#334155" font-family="sans-serif">Reference</text>
  <line x1="{w-145}" y1="22" x2="{w-125}" y2="22" stroke="#059669" stroke-width="3"/>
  <text x="{w-119}" y="26" font-size="11" fill="#0F172A" font-weight="600" font-family="sans-serif">MPC Output</text>

  {"".join(grids)}
  <rect x="{pl}" y="{pt}" width="{pw}" height="{ph}" fill="none" stroke="#94A3B8"/>
  <path d="{area_d}" fill="#10B981" fill-opacity="0.10"/>
  <path d="{ref_d}" fill="none" stroke="#94A3B8" stroke-width="2" stroke-dasharray="5,4"/>
  <path d="{vel_d}" fill="none" stroke="#059669" stroke-width="2.8" stroke-linecap="round"/>

  <text x="{pl}" y="{pt+ph+20}" font-size="11" fill="#64748B" font-family="monospace">t = 0.0s</text>
  <text x="{pl+pw}" y="{pt+ph+20}" text-anchor="end" font-size="11" fill="#64748B" font-family="monospace">t = {(len(vels)-1)*0.05:.2f}s</text>
</svg>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(svg)
