"""Local CPU verification for Iteration 1 operators, GLSL parity, and Concealment Score."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.if_anagrams import (  # noqa: E402
    RING_R1,
    RING_R2,
    apply_pixel_transform,
    gaussian_lowpass,
)
from dreamwarp.pixel_sr import BIJECTIVE_TRANSFORMS, fuse_symmetric_sr, fuse_symmetric_sr_k  # noqa: E402
from dreamwarp.scorer import CLIPScorer  # noqa: E402


def verify_bijections() -> None:
    torch.manual_seed(42)
    for size in (64, 256):
        x = torch.randn(1, 3, size, size)
        for op in (
            "inner_circle",
            "concentric_rings",
            "quad_swap",
            "roll_x_half",
            "rgb_cycle",
            "transpose",
        ):
            y = apply_pixel_transform(x, op, inverse=False)
            x_rec = apply_pixel_transform(y, op, inverse=True)
            err = float((x - x_rec).abs().max().item())
            assert err == 0.0, f"{op}@{size} non-zero roundtrip error: {err}"
            print(f"[PASS] {op}@{size} bijection max_err={err:.2e}")

    for op in sorted(BIJECTIVE_TRANSFORMS):
        u0 = torch.rand(1, 3, 64, 64) * 2.0 - 1.0
        u1 = torch.rand(1, 3, 64, 64) * 2.0 - 1.0
        c, v = fuse_symmetric_sr(u0, u1, op)
        diff = float((apply_pixel_transform(c, op, inverse=False) - v).abs().max().item())
        assert diff < 1e-6, f"fuse_symmetric_sr {op} diff={diff}"
    print(f"[PASS] fuse_symmetric_sr exact equivariance across all {len(BIJECTIVE_TRANSFORMS)} bijective ops")


def verify_glsl_concentric_parity() -> None:
    h = w = 64
    yy, xx = torch.meshgrid(
        torch.arange(h, dtype=torch.float32),
        torch.arange(w, dtype=torch.float32),
        indexing="ij",
    )
    # Normalized UV coordinates matching pixel centers (i + 0.5) / N
    v_uv = (yy + 0.5) / h
    u_uv = (xx + 0.5) / w
    coord_img = torch.stack([u_uv, v_uv, torch.zeros_like(u_uv)], dim=0).unsqueeze(0)

    # PyTorch forward transform
    pt_fwd = apply_pixel_transform(coord_img, "concentric_rings", inverse=False)[0]

    # Exact GLSL inverse-sampling coordinate formula at alpha = 1.0
    dx = u_uv - 0.5
    dy = v_uv - 0.5
    r = torch.sqrt(dx * dx + dy * dy)
    phi = torch.zeros_like(r)
    phi = torch.where(r <= RING_R1, torch.full_like(r, math.pi), phi)
    phi = torch.where((r > RING_R1) & (r <= RING_R2), torch.full_like(r, -math.pi * 0.5), phi)

    c = torch.cos(phi)
    s = torch.sin(phi)
    u_src = 0.5 + (c * dx - s * dy)
    v_src = 0.5 + (s * dx + c * dy)

    # Compare on interior pixels away from 1-pixel discrete ring boundaries
    interior = (
        (r <= RING_R1 - 0.02)
        | ((r >= RING_R1 + 0.02) & (r <= RING_R2 - 0.02))
        | (r >= RING_R2 + 0.02)
    )
    err_u = (pt_fwd[0][interior] - u_src[interior]).abs().max().item()
    err_v = (pt_fwd[1][interior] - v_src[interior]).abs().max().item()
    max_err = max(err_u, err_v)
    assert max_err < 1e-5, f"GLSL vs PyTorch concentric_rings mismatch: {max_err}"
    print(f"[PASS] GLSL vs PyTorch concentric_rings coordinate parity max_err={max_err:.2e}")


def verify_gaussian_lowpass() -> None:
    const_img = torch.full((1, 3, 64, 64), 0.37)
    out_const = gaussian_lowpass(const_img, sigma=2.5)
    err_const = float((out_const - const_const_val(0.37, const_img)).abs().max().item())
    assert err_const < 1e-5, f"gaussian_lowpass constant error: {err_const}"

    yy, xx = torch.meshgrid(torch.arange(64), torch.arange(64), indexing="ij")
    checker = (((yy + xx) % 2) * 2.0 - 1.0).float().view(1, 1, 64, 64).repeat(1, 3, 1, 1)
    out_check = gaussian_lowpass(checker, sigma=2.0)
    amp_ratio = float(out_check[:, :, 8:-8, 8:-8].abs().max().item())
    assert amp_ratio < 0.05, f"gaussian_lowpass did not attenuate checkerboard enough: {amp_ratio}"
    print(f"[PASS] gaussian_lowpass const_err={err_const:.2e}, checkerboard_residual={amp_ratio:.4f}")


def const_const_val(v: float, ref: torch.Tensor) -> torch.Tensor:
    return torch.full_like(ref, v)


def verify_concealment_scorer() -> None:
    crisp = [[32.0, 20.0], [19.0, 32.0]]
    collapsed = [[35.0, 34.5], [34.5, 35.0]]
    m_crisp = CLIPScorer.anagram_selection_score(crisp)
    m_coll = CLIPScorer.anagram_selection_score(collapsed)
    assert m_crisp["concealment"] > 0.95, f"Expected high concealment for crisp: {m_crisp}"
    assert m_coll["concealment"] < 0.60, f"Expected low concealment for collapsed: {m_coll}"
    assert m_crisp["total"] > m_coll["total"], f"Crisp should outrank collapsed: {m_crisp} vs {m_coll}"
    print(
        f"[PASS] Concealment scorer: crisp(C={m_crisp['concealment']:.3f}, tot={m_crisp['total']:.2f}) "
        f"> collapsed(C={m_coll['concealment']:.3f}, tot={m_coll['total']:.2f})"
    )


def verify_3view_equivariance() -> None:
    torch.manual_seed(11)
    for txs in (["identity", "rotate90", "rotate180"], ["identity", "rotate180", "rot180_luma"]):
        u_views = [torch.rand((1, 3, 64, 64)) * 2.0 - 1.0 for _ in range(3)]
        v0, v1, v2 = fuse_symmetric_sr_k(u_views, txs)
        err01 = float((apply_pixel_transform(v0, txs[1], inverse=False) - v1).abs().max().item())
        err02 = float((apply_pixel_transform(v0, txs[2], inverse=False) - v2).abs().max().item())
        assert err01 < 1e-6 and err02 < 1e-6, f"3-view equivariance failed for {txs}: {err01}, {err02}"
    print("[PASS] 3-view (K=3) fuse_symmetric_sr_k exact equivariance verified")


if __name__ == "__main__":
    verify_bijections()
    verify_glsl_concentric_parity()
    verify_gaussian_lowpass()
    verify_concealment_scorer()
    verify_3view_equivariance()
    print("ALL ITERATION 1 UNIT TESTS PASSED.")
