"""Pure-NumPy CIE Lab Reinhard Color Transfer for cross-stage tonal consistency."""

from __future__ import annotations

from typing import Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from .if_anagrams import gaussian_lowpass


def rgb_to_lab(arr_u8: np.ndarray) -> np.ndarray:
    """Convert uint8 sRGB image [H, W, 3] to CIE L*a*b* float32."""
    rgb = np.asarray(arr_u8, dtype=np.float32) / 255.0
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)

    # sRGB -> XYZ (D65)
    m = np.array(
        [
            [0.4124564, 0.3575761, 0.1804375],
            [0.2126729, 0.7151522, 0.0721750],
            [0.0193339, 0.1191920, 0.9503041],
        ],
        dtype=np.float32,
    )
    xyz = lin @ m.T
    xyz_ref = np.array([0.95047, 1.00000, 1.08883], dtype=np.float32)
    t = xyz / xyz_ref
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f = np.where(t > eps, np.cbrt(np.maximum(t, 0.0)), (kappa * t + 16.0) / 116.0)

    L = 116.0 * f[..., 1] - 16.0
    a = 500.0 * (f[..., 0] - f[..., 1])
    b = 200.0 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1).astype(np.float32)


def lab_to_rgb(lab: np.ndarray) -> np.ndarray:
    """Convert CIE L*a*b* float32 [H, W, 3] back to uint8 sRGB."""
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    fy = (L + 16.0) / 116.0
    fx = a / 500.0 + fy
    fz = fy - b / 200.0

    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    xr = np.where(fx ** 3 > eps, fx ** 3, (116.0 * fx - 16.0) / kappa)
    yr = np.where(L > kappa * eps, ((L + 16.0) / 116.0) ** 3, L / kappa)
    zr = np.where(fz ** 3 > eps, fz ** 3, (116.0 * fz - 16.0) / kappa)

    xyz = np.stack([xr * 0.95047, yr * 1.00000, zr * 1.08883], axis=-1)
    m_inv = np.array(
        [
            [3.2404542, -1.5371385, -0.4985314],
            [-0.9692660, 1.8760108, 0.0415560],
            [0.0556434, -0.2040259, 1.0572252],
        ],
        dtype=np.float32,
    )
    lin = np.clip(xyz @ m_inv.T, 0.0, 1.0)
    srgb = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * (lin ** (1.0 / 2.4)) - 0.055)
    return np.clip(srgb * 255.0, 0.0, 255.0).round().astype(np.uint8)


def reinhard_lab_transfer(src_pil: Image.Image, ref_pil: Image.Image, alpha: float = 0.40) -> Image.Image:
    """Harmonize src_pil color & luminance statistics toward ref_pil in CIE Lab space."""
    if alpha <= 0.0:
        return src_pil.convert("RGB")
    src_lab = rgb_to_lab(np.asarray(src_pil.convert("RGB")))
    ref_lab = rgb_to_lab(np.asarray(ref_pil.convert("RGB")))

    mu_s = src_lab.mean(axis=(0, 1), keepdims=True)
    sd_s = np.maximum(src_lab.std(axis=(0, 1), keepdims=True), 1e-4)
    mu_r = ref_lab.mean(axis=(0, 1), keepdims=True)
    sd_r = np.maximum(ref_lab.std(axis=(0, 1), keepdims=True), 1e-4)

    ratio = np.clip(sd_r / sd_s, 0.55, 1.85)
    matched = (src_lab - mu_s) * ratio + mu_r
    blended = src_lab * (1.0 - float(alpha)) + matched * float(alpha)
    return Image.fromarray(lab_to_rgb(blended))


def soft_palette_anchor(
    src_pil: Image.Image,
    ref_pil: Image.Image,
    alpha_l: float = 0.14,
    alpha_ab: float = 0.32,
) -> Image.Image:
    """Gently harmonize src_pil global color temperature toward ref_pil while preserving luminance contrast."""
    a_l = float(max(0.0, min(1.0, alpha_l)))
    a_ab = float(max(0.0, min(1.0, alpha_ab)))
    if a_l <= 0.0 and a_ab <= 0.0:
        return src_pil.convert("RGB")
    src_lab = rgb_to_lab(np.asarray(src_pil.convert("RGB")))
    ref_lab = rgb_to_lab(np.asarray(ref_pil.convert("RGB")))

    mu_s = src_lab.mean(axis=(0, 1), keepdims=True)
    sd_s = np.maximum(src_lab.std(axis=(0, 1), keepdims=True), 1e-4)
    mu_r = ref_lab.mean(axis=(0, 1), keepdims=True)
    sd_r = np.maximum(ref_lab.std(axis=(0, 1), keepdims=True), 1e-4)

    ratio = np.clip(sd_r / sd_s, 0.75, 1.35)
    matched = (src_lab - mu_s) * ratio + mu_r
    w = np.array([a_l, a_ab, a_ab], dtype=np.float32)
    blended = src_lab * (1.0 - w) + matched * w
    return Image.fromarray(lab_to_rgb(blended))


def _radial_dist(h: int, w: int) -> np.ndarray:
    cx = (w - 1) / 2.0
    cy = (h - 1) / 2.0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)


def boundary_ring_lab_match(
    outer_pil: Image.Image,
    inner_512: Image.Image,
    r_in: float = 145.0,
    r_out: float = 220.0,
    alpha: float = 0.55,
    alpha_l: float | None = None,
    alpha_ab: float | None = None,
) -> Image.Image:
    """Match outer_pil CIE Lab mean/std (on surround ring) toward inner_512's boundary annulus."""
    a_l = float(alpha if alpha_l is None else alpha_l)
    a_ab = float(alpha if alpha_ab is None else alpha_ab)
    if a_l <= 0.0 and a_ab <= 0.0:
        return outer_pil.convert("RGB")
    out_rgb = outer_pil.convert("RGB")
    in_512 = inner_512.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    oh, ow = out_rgb.height, out_rgb.width

    out_lab = rgb_to_lab(np.asarray(out_rgb, dtype=np.uint8))
    in_lab = rgb_to_lab(np.asarray(in_512, dtype=np.uint8))

    r_in_grid = _radial_dist(512, 512)
    ann_in = (r_in_grid >= r_in) & (r_in_grid <= r_out)

    r_out_grid = _radial_dist(oh, ow)
    scale_dim = oh / 1024.0
    ann_out = (r_out_grid >= 220.0 * scale_dim) & (r_out_grid <= 440.0 * scale_dim)

    src_pixels = out_lab[ann_out]
    ref_pixels = in_lab[ann_in]

    src_mu = src_pixels.mean(axis=0)
    src_sd = src_pixels.std(axis=0) + 1e-5
    ref_mu = ref_pixels.mean(axis=0)
    ref_sd = np.clip(ref_pixels.std(axis=0), 1.0, None)

    scale = np.clip(ref_sd / src_sd, 0.70, 1.45)
    matched = (out_lab - src_mu) * scale + ref_mu
    w = np.array([a_l, a_ab, a_ab], dtype=np.float32)
    blended = (1.0 - w) * out_lab + w * matched
    return Image.fromarray(lab_to_rgb(blended))


def localized_boundary_lab_match(
    outer_pil: Image.Image,
    inner_patch: Image.Image,
    center_xy: Tuple[float, float] = (0.5, 0.5),
    patch_size: int | Tuple[int, int] = 512,
    r_in: float = 145.0,
    r_out: float = 220.0,
    alpha_l: float = 0.55,
    alpha_ab: float = 0.55,
    falloff_sigma: float = 140.0,
) -> Image.Image:
    """
    Match outer_pil CIE Lab statistics toward inner_patch ONLY near the seam around center_xy,
    decaying smoothly to 0 in the outer canvas so global color is never hijacked.
    """
    a_l = float(alpha_l)
    a_ab = float(alpha_ab)
    if a_l <= 0.0 and a_ab <= 0.0:
        return outer_pil.convert("RGB")
    out_rgb = outer_pil.convert("RGB")
    oh, ow = out_rgb.height, out_rgb.width
    if isinstance(patch_size, (tuple, list)):
        pw, ph = max(64, int(patch_size[0])), max(64, int(patch_size[1]))
    else:
        pw = ph = max(64, int(patch_size))
    in_resized = inner_patch.convert("RGB").resize((pw, ph), Image.Resampling.LANCZOS)

    out_lab = rgb_to_lab(np.asarray(out_rgb, dtype=np.uint8))
    in_lab = rgb_to_lab(np.asarray(in_resized, dtype=np.uint8))

    sx = pw / 512.0
    sy = ph / 512.0
    yy_p, xx_p = np.mgrid[0:ph, 0:pw].astype(np.float32)
    r_in_grid = np.sqrt(((xx_p - (pw - 1) * 0.5) / sx) ** 2 + ((yy_p - (ph - 1) * 0.5) / sy) ** 2)
    ann_in = (r_in_grid >= r_in) & (r_in_grid <= r_out)
    if not np.any(ann_in):
        ann_in = r_in_grid >= 128.0

    cx = float(center_xy[0]) * (ow - 1)
    cy = float(center_xy[1]) * (oh - 1)
    yy, xx = np.mgrid[0:oh, 0:ow].astype(np.float32)
    r_out_grid = np.sqrt(((xx - cx) / sx) ** 2 + ((yy - cy) / sy) ** 2)

    r_seam_lo = max(16.0, float(r_in))
    r_seam_hi = max(r_seam_lo + 24.0, float(r_out) + 48.0)
    ann_out = (r_out_grid >= r_seam_lo) & (r_out_grid <= r_seam_hi)
    if not np.any(ann_out):
        ann_out = r_out_grid <= r_seam_hi

    src_pixels = out_lab[ann_out]
    ref_pixels = in_lab[ann_in]
    src_mu = src_pixels.mean(axis=0)
    src_sd = src_pixels.std(axis=0) + 1e-5
    ref_mu = ref_pixels.mean(axis=0)
    ref_sd = np.clip(ref_pixels.std(axis=0), 1.0, None)

    scale = np.clip(ref_sd / src_sd, 0.72, 1.40)
    matched = (out_lab - src_mu) * scale + ref_mu

    r_excess = np.maximum(0.0, r_out_grid - r_seam_hi) * min(sx, sy)
    sig = max(24.0, float(falloff_sigma))
    radial_w = np.exp(-0.5 * (r_excess / sig) ** 2)[..., None]
    w = np.array([a_l, a_ab, a_ab], dtype=np.float32) * radial_w
    blended = (1.0 - w) * out_lab + w * matched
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
    """Multi-band Burt & Adelson Laplacian pyramid blend in float32 (mask=1 keeps inner)."""
    t_in = torch.from_numpy(np.asarray(inner_canvas.convert("RGB"), dtype=np.float32)).permute(2, 0, 1).unsqueeze(0)
    t_out = torch.from_numpy(np.asarray(outer_img.convert("RGB"), dtype=np.float32)).permute(2, 0, 1).unsqueeze(0)
    t_m = torch.from_numpy(np.clip(mask_01, 0.0, 1.0).astype(np.float32))[None, None, :, :]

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
