"""Controlled Frameless (No-Idea-A) 4-Way Outpaint Ablation: M0 vs M1 vs M2 vs M3."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import lab_to_rgb, rgb_to_lab
from dreamwarp.if_anagrams import gaussian_lowpass
from dreamwarp.pixel_sr import PixelSuperRes
from dreamwarp.scorer import CLIPScorer
from dreamwarp.sdxl_zoom import SDXLInfiniteZoom

FRAMELESS_NEG = (
    "frame, border, bezel, porthole, circular frame, window frame, arch, mirror frame, "
    "square box, rectangular patch, floating sticker, collage, split screen, "
    "blurry, distorted, ugly, text, watermark, low quality"
)


def _radial_dist(h: int, w: int, cx: float | None = None, cy: float | None = None) -> np.ndarray:
    cx = (w - 1) / 2.0 if cx is None else cx
    cy = (h - 1) / 2.0 if cy is None else cy
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)


def boundary_ring_lab_match(
    outer_pil: Image.Image,
    inner_512: Image.Image,
    r_in: float = 145.0,
    r_out: float = 220.0,
    alpha: float = 0.55,
) -> Image.Image:
    """Match outer_pil Lab mean/std (estimated on surround ring) to inner_512's boundary annulus."""
    out_lab = rgb_to_lab(np.asarray(outer_pil.convert("RGB"), dtype=np.uint8))
    in_lab = rgb_to_lab(np.asarray(inner_512.convert("RGB"), dtype=np.uint8))

    r_in_grid = _radial_dist(512, 512)
    ann_in = (r_in_grid >= r_in) & (r_in_grid <= r_out)

    r_out_grid = _radial_dist(1024, 1024)
    ann_out = (r_out_grid >= 220.0) & (r_out_grid <= 440.0)

    src_pixels = out_lab[ann_out]
    ref_pixels = in_lab[ann_in]

    src_mu = src_pixels.mean(axis=0)
    src_sd = src_pixels.std(axis=0) + 1e-5
    ref_mu = ref_pixels.mean(axis=0)
    ref_sd = np.clip(ref_pixels.std(axis=0), 1.0, None)

    scale = np.clip(ref_sd / src_sd, 0.70, 1.45)
    matched = (out_lab - src_mu) * scale + ref_mu
    blended = (1.0 - alpha) * out_lab + alpha * matched
    return Image.fromarray(lab_to_rgb(blended))


def _downsample2x(t: torch.Tensor) -> torch.Tensor:
    b = gaussian_lowpass(t, sigma=1.2)
    return F.interpolate(b, scale_factor=0.5, mode="bilinear", align_corners=False)


def _upsample2x(t: torch.Tensor, target_hw: Tuple[int, int]) -> torch.Tensor:
    u = F.interpolate(t, size=target_hw, mode="bilinear", align_corners=False)
    return gaussian_lowpass(u, sigma=1.0)


def laplacian_pyramid_blend(
    inner_canvas: Image.Image,
    outer_img: Image.Image,
    mask_01: np.ndarray,
    levels: int = 6,
) -> Image.Image:
    """6-level Burt & Adelson multi-band Laplacian pyramid blend in float32."""
    t_in = torch.from_numpy(np.asarray(inner_canvas.convert("RGB"), dtype=np.float32)).permute(2, 0, 1).unsqueeze(0)
    t_out = torch.from_numpy(np.asarray(outer_img.convert("RGB"), dtype=np.float32)).permute(2, 0, 1).unsqueeze(0)
    t_m = torch.from_numpy(mask_01.astype(np.float32))[None, None, :, :]

    gp_in, gp_out, gp_m = [t_in], [t_out], [t_m]
    for _ in range(levels - 1):
        gp_in.append(_downsample2x(gp_in[-1]))
        gp_out.append(_downsample2x(gp_out[-1]))
        gp_m.append(_downsample2x(gp_m[-1]))

    lp_in, lp_out = [], []
    for k in range(levels - 1):
        hw = (gp_in[k].shape[-2], gp_in[k].shape[-1])
        lp_in.append(gp_in[k] - _upsample2x(gp_in[k + 1], hw))
        lp_out.append(gp_out[k] - _upsample2x(gp_out[k + 1], hw))
    lp_in.append(gp_in[-1])
    lp_out.append(gp_out[-1])

    blended_pyr = [gp_m[k] * lp_in[k] + (1.0 - gp_m[k]) * lp_out[k] for k in range(levels)]
    cur = blended_pyr[-1]
    for k in range(levels - 2, -1, -1):
        hw = (blended_pyr[k].shape[-2], blended_pyr[k].shape[-1])
        cur = _upsample2x(cur, hw) + blended_pyr[k]

    arr = cur[0].permute(1, 2, 0).clamp(0.0, 255.0).round().numpy().astype(np.uint8)
    return Image.fromarray(arr)


def _build_wide_canvas_and_mask(inner_512: Image.Image) -> Tuple[Image.Image, Image.Image]:
    """Wide radial feather canvas (disk r=244 blur=24) + mask (freeze r=184 blur=38)."""
    ambient = inner_512.resize((1024, 1024), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=44))
    inner_canvas = ambient.copy()
    inner_canvas.paste(inner_512, (256, 256))

    disk_alpha = Image.new("L", (1024, 1024), 0)
    ImageDraw.Draw(disk_alpha).ellipse([512 - 244, 512 - 244, 512 + 244, 512 + 244], fill=255)
    disk_alpha = disk_alpha.filter(ImageFilter.GaussianBlur(radius=24))
    canvas = Image.composite(inner_canvas, ambient, disk_alpha)

    mask = Image.new("L", (1024, 1024), 255)
    ImageDraw.Draw(mask).ellipse([512 - 184, 512 - 184, 512 + 184, 512 + 184], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=38))
    return canvas, mask


def _run_m0_or_m1(
    zoomer: SDXLInfiniteZoom,
    inner_512: Image.Image,
    prompt: str,
    seed: int,
) -> Image.Image:
    """Standard frameless outpaint (r_freeze=216 blur=14, alpha r_keep=208 blur=12, bezel_hint=False)."""
    return zoomer.outpaint_layer(
        inner_512,
        prompt=prompt,
        negative_prompt=FRAMELESS_NEG,
        num_steps=35,
        guidance_scale=7.5,
        seed=seed,
        bezel_hint=False,
    )


def _run_m2(
    zoomer: SDXLInfiniteZoom,
    inner_512: Image.Image,
    prompt: str,
    seed: int,
) -> Image.Image:
    """Wide radial feather + Boundary-Ring Lab Match + 6-level Laplacian Pyramid blend."""
    canvas, mask = _build_wide_canvas_and_mask(inner_512)
    gen = torch.Generator(device="cpu").manual_seed(int(seed))
    out = zoomer.pipe(
        prompt=prompt,
        negative_prompt=FRAMELESS_NEG,
        image=canvas,
        mask_image=mask,
        height=1024,
        width=1024,
        num_inference_steps=35,
        guidance_scale=7.5,
        strength=0.99,
        generator=gen,
    ).images[0]

    out_matched = boundary_ring_lab_match(out, inner_512, r_in=145.0, r_out=220.0, alpha=0.55)
    keep_mask = Image.new("L", (1024, 1024), 0)
    ImageDraw.Draw(keep_mask).ellipse([512 - 204, 512 - 204, 512 + 204, 512 + 204], fill=255)
    keep_mask = keep_mask.filter(ImageFilter.GaussianBlur(radius=18))
    mask_01 = np.asarray(keep_mask, dtype=np.float32) / 255.0
    return laplacian_pyramid_blend(canvas, out_matched, mask_01, levels=6)


def _run_m3(
    zoomer: SDXLInfiniteZoom,
    m2_img: Image.Image,
    prompt: str,
    seed: int,
) -> Image.Image:
    """Whole-canvas low-strength SDXL SDEdit harmonization (strength=0.26)."""
    all_white = Image.new("L", (1024, 1024), 255)
    gen = torch.Generator(device="cpu").manual_seed(int(seed) + 17)
    return zoomer.pipe(
        prompt=prompt,
        negative_prompt=FRAMELESS_NEG,
        image=m2_img,
        mask_image=all_white,
        height=1024,
        width=1024,
        num_inference_steps=35,
        guidance_scale=6.5,
        strength=0.26,
        generator=gen,
    ).images[0]


def compute_metrics(
    img_1024: Image.Image,
    inner_512: Image.Image,
    scorer: CLIPScorer,
    prompt: str,
) -> Dict[str, float]:
    clip_val = float(scorer.score_pairs([img_1024], [prompt])[0])

    arr = np.asarray(img_1024.convert("RGB"), dtype=np.float32)
    ref = np.asarray(inner_512.convert("RGB"), dtype=np.float32)
    mse = float(np.mean((arr[320:704, 320:704] - ref[64:448, 64:448]) ** 2))
    center_psnr = 100.0 if mse < 1e-8 else float(10.0 * math.log10((255.0 ** 2) / mse))

    gray = np.mean(arr, axis=2)
    gx = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1]))
    gy = np.abs(np.diff(gray, axis=0, prepend=gray[:1, :]))
    gmag = np.sqrt(gx * gx + gy * gy)

    r_grid = _radial_dist(1024, 1024)
    seam_band = (r_grid >= 195.0) & (r_grid <= 248.0)
    ref_band = ((r_grid >= 130.0) & (r_grid < 195.0)) | ((r_grid > 248.0) & (r_grid <= 320.0))
    seam_grad_ratio = float(gmag[seam_band].mean() / (gmag[ref_band].mean() + 1e-6))

    return {
        "clip": round(clip_val, 3),
        "center_psnr": round(center_psnr, 2),
        "seam_grad_ratio": round(seam_grad_ratio, 3),
    }


def _build_grid_sheet(
    rows: List[Tuple[str, List[Tuple[str, Image.Image, Dict[str, float]]]]],
    out_path: Path,
    crop_mode: bool = False,
) -> None:
    tile = 320
    pad = 16
    hdr = 42
    w = tile * 4 + pad * 5
    h = len(rows) * (tile + hdr + pad) + pad
    sheet = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_i, (scene_name, cols) in enumerate(rows):
        y0 = pad + r_i * (tile + hdr + pad)
        draw.text((pad, y0 + 4), f"Scene: {scene_name}", fill=(56, 189, 248), font=font)
        for c_i, (m_name, im, met) in enumerate(cols):
            x0 = pad + c_i * (tile + pad)
            draw.text(
                (x0, y0 + 22),
                f"{m_name} | CLIP={met['clip']:.1f} PSNR={met['center_psnr']:.1f} SGR={met['seam_grad_ratio']:.2f}",
                fill=(226, 232, 240),
                font=font,
            )
            panel = im.crop((512, 256, 1024, 768)) if crop_mode else im
            sheet.paste(panel.resize((tile, tile), Image.Resampling.LANCZOS), (x0, y0 + hdr))

    sheet.save(out_path)


def main() -> None:
    out_dir = ROOT / "outputs" / "ablation_frameless"
    out_dir.mkdir(parents=True, exist_ok=True)

    gh_dir = ROOT / "outputs" / "stories" / "checkerboard_greenhouse"
    it1_dir = ROOT / "outputs" / "iter1_showcase"

    scenes = [
        (
            "teacup_mist",
            Image.open(gh_dir / "stage_8.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            "an oil painting of thick glowing blue mist swirling outward across a dark dreamlike room "
            "filled with twinkling starlight, seamless continuous atmosphere, cohesive painterly brushwork",
        ),
        (
            "greenhouse_watches",
            Image.open(gh_dir / "stage_4.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            "an oil painting of an endless surreal sky conservatory with lush hanging vines, warm clouds, "
            "and glowing brass lanterns extending seamlessly outward, rich oil brushwork",
        ),
        (
            "stormy_ocean",
            Image.open(it1_dir / "rings_ship_captain_canonical.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            "an oil painting of a vast turbulent ocean continuing seamlessly outward with towering foaming "
            "waves, dramatic tempest clouds, and golden storm light, cohesive oil painting",
        ),
    ]

    # Step A: Upscale 256p cores with Swin2SR once, then unload SR
    sr = PixelSuperRes(model_dir="~/models/swin2sr-x4", device="cuda")
    prepared: List[Tuple[str, Image.Image, Image.Image, str]] = []
    try:
        for s_name, im_256, prompt in scenes:
            lanczos_512 = im_256.resize((512, 512), Image.Resampling.LANCZOS)
            sr_1024 = sr.upscale_pil(im_256)
            sr_512 = sr_1024.resize((512, 512), Image.Resampling.LANCZOS)
            prepared.append((s_name, lanczos_512, sr_512, prompt))
    finally:
        sr.unload()

    # Step B: Run M0, M1, M2, M3 via SDXLInfiniteZoom
    scorer = CLIPScorer(device="cuda")
    zoomer = SDXLInfiniteZoom(model_dir="~/models/sdxl-inpaint")
    metrics_all: Dict[str, Dict[str, Dict[str, float]]] = {}
    grid_rows: List[Tuple[str, List[Tuple[str, Image.Image, Dict[str, float]]]]] = []

    try:
        for s_name, lanczos_512, sr_512, prompt in prepared:
            seed = 901
            m0 = _run_m0_or_m1(zoomer, lanczos_512, prompt, seed)
            m1 = _run_m0_or_m1(zoomer, sr_512, prompt, seed)
            m2 = _run_m2(zoomer, sr_512, prompt, seed)
            m3 = _run_m3(zoomer, m2, prompt, seed)

            cols = []
            metrics_all[s_name] = {}
            for tag, im, ref_512 in (
                ("M0_256p", m0, lanczos_512),
                ("M1_SwinSR", m1, sr_512),
                ("M2_LapPyr", m2, sr_512),
                ("M3_SDEdit", m3, sr_512),
            ):
                met = compute_metrics(im, ref_512, scorer, prompt)
                metrics_all[s_name][tag] = met
                cols.append((tag, im, met))
                im.save(out_dir / f"{s_name}_{tag}.png")
                print(f"[Frameless] {s_name} {tag}: {met}", flush=True)
            grid_rows.append((s_name, cols))
    finally:
        zoomer.unload()

    _build_grid_sheet(grid_rows, out_dir / "frameless_ablation.png", crop_mode=False)
    _build_grid_sheet(grid_rows, out_dir / "frameless_seam_crops.png", crop_mode=True)
    (out_dir / "metrics.json").write_text(json.dumps(metrics_all, indent=2, ensure_ascii=False), encoding="utf-8")
    print("[Frameless] ALL DONE.", flush=True)


if __name__ == "__main__":
    main()
