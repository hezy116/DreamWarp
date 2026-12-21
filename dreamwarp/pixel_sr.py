"""Structure-Preserving Symmetric 4x Pixel-Space Super-Resolution via Swin2SR."""

from __future__ import annotations

import gc
from pathlib import Path
from typing import Tuple

import numpy as np
import torch
from PIL import Image

from .if_anagrams import (
    HYBRID_VIEW_SIGMA_256,
    apply_pixel_transform,
    gaussian_lowpass,
    tensor_to_pil,
)

BIJECTIVE_TRANSFORMS = {
    "rotate180",
    "rotate90",
    "flip_v",
    "color_invert",
    "luma_invert",
    "jigsaw",
    "quad_swap",
    "roll_x_half",
    "rgb_cycle",
    "transpose",
    "inner_circle",
    "concentric_rings",
}


def pil_to_unit_tensor(img: Image.Image) -> torch.Tensor:
    """Convert an RGB PIL image into a (1, 3, H, W) float32 tensor in [-1, 1]."""
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 127.5 - 1.0
    return torch.from_numpy(arr).permute(2, 0, 1).unsqueeze(0).contiguous()


def fuse_symmetric_sr(
    u0: torch.Tensor,
    u1: torch.Tensor,
    transform: str,
) -> Tuple[torch.Tensor, torch.Tensor]:
    """
    Symmetrically fuse two 1024x1024 SR views in canonical [-1, 1] pixel space
    so that T(canon_1024) == view1_1024 holds with exact pixel equivariance.
    """
    u1_back = apply_pixel_transform(u1, transform, inverse=True)
    canon_1024 = (0.5 * (u0 + u1_back)).clamp(-1.0, 1.0)
    if transform == "luma_invert":
        # Project (m*1 + d) into [-1, 1]^3 \cap T([-1, 1]^3): |m| + ||d||_inf <= 1
        m = canon_1024.mean(dim=1, keepdim=True).clamp(-1.0, 1.0)
        d = canon_1024 - m
        d_max = d.abs().amax(dim=1, keepdim=True).clamp(min=1e-6)
        headroom = (1.0 - m.abs() - 1e-5).clamp(min=0.0)
        scale = torch.minimum(torch.ones_like(d_max), headroom / d_max)
        canon_1024 = (m + d * scale).clamp(-1.0, 1.0)
    view1_1024 = apply_pixel_transform(canon_1024, transform, inverse=False).clamp(-1.0, 1.0)
    return canon_1024, view1_1024


class PixelSuperRes:
    """Offline Swin2SR 4x pixel-space upscaler with symmetric multi-view fusion."""

    def __init__(self, model_dir: str | Path = "~/models/swin2sr-x4", device: str = "cuda") -> None:
        from transformers import AutoImageProcessor, Swin2SRForImageSuperResolution

        resolved = str(Path(model_dir).expanduser())
        print(f"[PixelSR] Loading Swin2SR from {resolved}...", flush=True)
        self.device = device
        self.processor = AutoImageProcessor.from_pretrained(resolved, local_files_only=True)
        self.model = (
            Swin2SRForImageSuperResolution.from_pretrained(resolved, local_files_only=True)
            .to(self.device)
            .eval()
        )

    @torch.inference_mode()
    def upscale_pil(self, img: Image.Image) -> Image.Image:
        """Upscale a PIL RGB image by 4x in pixel space."""
        rgb = img.convert("RGB")
        target_h, target_w = rgb.height * 4, rgb.width * 4
        inputs = self.processor(rgb, return_tensors="pt")
        pixel_values = inputs["pixel_values"].to(self.device)
        out = self.model(pixel_values).reconstruction
        out = out[:, :, :target_h, :target_w].clamp(0.0, 1.0)
        arr = (out[0].permute(1, 2, 0).cpu().numpy() * 255.0).round().astype(np.uint8)
        return Image.fromarray(arr)

    def upscale_anagram_pair(
        self,
        canonical_pil: Image.Image,
        transform: str,
    ) -> Tuple[Image.Image, Image.Image]:
        """
        Upscale a 256x256 visual anagram pair to 1024x1024 while preserving
        exact pixel-space equivariance across views.
        """
        if transform == "identity":
            u0 = self.upscale_pil(canonical_pil)
            return u0, u0.copy()

        if transform == "hybrid":
            canon_1024_pil = self.upscale_pil(canonical_pil)
            canon_t = pil_to_unit_tensor(canon_1024_pil)
            sigma = HYBRID_VIEW_SIGMA_256 * (canon_t.shape[-1] / 256.0)
            view1_t = gaussian_lowpass(canon_t, sigma)
            return canon_1024_pil, tensor_to_pil(view1_t)

        if transform in BIJECTIVE_TRANSFORMS:
            canon_t_256 = pil_to_unit_tensor(canonical_pil)
            view1_t_256 = apply_pixel_transform(canon_t_256, transform, inverse=False)
            view1_in_pil = tensor_to_pil(view1_t_256)

            u0_pil = self.upscale_pil(canonical_pil)
            u1_pil = self.upscale_pil(view1_in_pil)

            u0_t = pil_to_unit_tensor(u0_pil)
            u1_t = pil_to_unit_tensor(u1_pil)
            canon_1024, view1_1024 = fuse_symmetric_sr(u0_t, u1_t, transform)
            return tensor_to_pil(canon_1024), tensor_to_pil(view1_1024)

        raise ValueError(f"Unsupported transform for PixelSuperRes: {transform}")

    def unload(self) -> None:
        del self.model
        del self.processor
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()
