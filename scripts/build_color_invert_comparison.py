"""Generate quantitative pixel metrics and visual comparison figure for color_invert ablation."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import rgb_to_lab
from dreamwarp.scorer import CLIPScorer


def hsv_neon_mask(img: Image.Image) -> np.ndarray:
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    delta = maxc - minc
    s = np.where(maxc > 1e-6, delta / np.maximum(maxc, 1e-6), 0.0)
    v = maxc
    h = np.zeros_like(maxc)
    nz = delta > 1e-6
    rc = np.where(nz, (maxc - r) / np.maximum(delta, 1e-6), 0.0)
    gc = np.where(nz, (maxc - g) / np.maximum(delta, 1e-6), 0.0)
    bc = np.where(nz, (maxc - b) / np.maximum(delta, 1e-6), 0.0)
    is_r = nz & (r == maxc)
    is_g = nz & (~is_r) & (g == maxc)
    is_b = nz & (~is_r) & (~is_g)
    h = np.where(is_r, bc - gc, h)
    h = np.where(is_g, 2.0 + rc - bc, h)
    h = np.where(is_b, 4.0 + gc - rc, h)
    h = (h * 60.0) % 360.0
    neon_cyan = (h >= 162.0) & (h <= 206.0) & (s >= 0.52) & (v >= 0.42)
    neon_magenta = (h >= 285.0) & (h <= 338.0) & (s >= 0.58) & (v >= 0.45)
    return neon_cyan | neon_magenta


def render_mask_overlay(img: Image.Image) -> Image.Image:
    base = np.asarray(img.convert("RGB"), dtype=np.float32)
    mask = hsv_neon_mask(img)
    gray = np.asarray(img.convert("L").convert("RGB"), dtype=np.float32) * 0.45
    highlight = np.zeros_like(base)
    highlight[..., 0] = 255.0
    highlight[..., 1] = 64.0
    highlight[..., 2] = 96.0
    out = np.where(mask[..., None], 0.72 * highlight + 0.28 * base, gray)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def main() -> None:
    stories_root = ROOT / "outputs" / "stories"
    siglip_path = ROOT / "outputs" / "ablation_color_invert" / "cluster_siglip_metrics.json"
    siglip_data = json.loads(siglip_path.read_text(encoding="utf-8"))

    rows_spec = [
        ("golden_millet_dream", "Before (Baseline): Old color_invert (No Guardrails)"),
        ("golden_millet_dream_planB", "After (Final): Orthogonal luma_invert + Guardrails"),
    ]

    pixel_stats: Dict[str, Any] = {}
    for sid in [r[0] for r in rows_spec] + ["white_snake_west_lake"]:
        sdir = stories_root / sid
        st = {}
        for idx in (4, 5, 6):
            im = Image.open(sdir / f"stage_{idx}.png").convert("RGB")
            lab = rgb_to_lab(np.asarray(im))
            st[f"s{idx}"] = {
                "neon_ratio": round(CLIPScorer.hsv_neon_ratio(im), 4),
                "lab_mean": [round(float(lab[..., c].mean()), 2) for c in range(3)],
            }
        pixel_stats[sid] = st

    out_dir = ROOT / "outputs" / "ablation_color_invert"
    (out_dir / "pixel_color_metrics.json").write_text(
        json.dumps(pixel_stats, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    tile = 320
    pad = 16
    hdr_h = 52
    row_lbl_h = 34
    cols = 4
    w = pad + cols * (tile + pad)
    h = hdr_h + len(rows_spec) * (row_lbl_h + tile + pad) + 20
    canvas = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()

    draw.text((pad, 14), "DreamWarp color_invert Improvement: Before (Baseline) vs After (Orthogonal luma_invert + Guardrails)", fill=(248, 250, 252), font=font)
    col_titles = [
        "S4 (Canonical Banquet Hall)",
        "S5 (Inverted Courtyard)",
        "S6 (zoom_out Humble Inn)",
        "S5 Neon Artifact Mask (Red=Cyan/Mag)",
    ]
    for c_i, ct in enumerate(col_titles):
        draw.text((pad + c_i * (tile + pad), 34), ct, fill=(148, 163, 184), font=font)

    for r_i, (sid, r_title) in enumerate(rows_spec):
        y_top = hdr_h + r_i * (row_lbl_h + tile + pad)
        m = siglip_data[sid]
        p = pixel_stats[sid]
        hdr_color = (248, 113, 113) if r_i == 0 else (74, 222, 128)
        stat_line = (
            f"{r_title}  |  op={m['op_used']}  |  C={m['core_concealment']:.3f}  |  "
            f"S5 Neon={p['s5']['neon_ratio']*100:.2f}%  |  S6 Neon={p['s6']['neon_ratio']*100:.2f}%  |  "
            f"S5 Gap={m['s5_realism']['anchor_gap']:+.2f}  |  Pen={m['core_realism_penalty']:.2f}"
        )
        draw.text((pad, y_top + 10), stat_line, fill=hdr_color, font=font)

        s4 = Image.open(stories_root / sid / "stage_4.png").convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
        s5 = Image.open(stories_root / sid / "stage_5.png").convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
        s6 = Image.open(stories_root / sid / "stage_6.png").convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
        ov = render_mask_overlay(s5)

        for c_i, panel in enumerate((s4, s5, s6, ov)):
            x0 = pad + c_i * (tile + pad)
            y0 = y_top + row_lbl_h
            canvas.paste(panel, (x0, y0))

    grid_path = out_dir / "comparison_grid.png"
    canvas.save(grid_path)
    print(f"Saved {grid_path} ({canvas.size[0]}x{canvas.size[1]})")


if __name__ == "__main__":
    main()
