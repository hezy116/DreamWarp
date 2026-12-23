"""9-Channel SDXL 1.0 Inpainting Infinite Zoom Outpainter (1024x1024, zero square seam)."""

from __future__ import annotations

import gc
from pathlib import Path
from typing import Sequence, Tuple

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFilter

from .color_transfer import (
    laplacian_pyramid_blend,
    localized_boundary_lab_match,
    reinhard_lab_transfer,
)
from .if_anagrams import tensor_to_pil
from .pixel_sr import fuse_symmetric_sr_k, pil_to_unit_tensor


DEFAULT_NEGATIVE_PROMPT = (
    "blurry, distorted, ugly, square box, rectangular patch, floating sticker, "
    "hard rectangular seam, flat solid bar, collage, split screen, text, watermark, low quality, "
    "cropped head, headless, severed limbs, disembodied torso, deformed hands, extra limbs, distorted creepy face"
)
_SINGLE_BEZEL_KWS = (
    "bezel",
    "porthole",
    "circular frame",
    "circular portal",
    "mirror frame",
    "watch",
    "archway",
    "window frame",
)
_DUAL_BEZEL_KWS = (
    "twin",
    "arches",
    "mirrors",
    "watch",
    "portals",
    "circular frame",
    "bezel",
)


def _with_bezel_hint(prompt: str, dual: bool = False) -> str:
    lower = (prompt or "").lower()
    kws = _DUAL_BEZEL_KWS if dual else _SINGLE_BEZEL_KWS
    if any(k in lower for k in kws):
        return prompt
    if dual:
        return (
            f"{prompt}, featuring two ornate sculpted circular portal frames with decorative rims "
            "enclosing the left and right scenes, cohesive painterly lighting and brushwork"
        )
    return (
        f"{prompt}, framed by an ornate circular sculpted bezel rim seamlessly bridging the inner "
        "scene and outer oil painting, cohesive brushwork and lighting"
    )


def detect_border_frame_inset(inner_512: Image.Image, max_frac: float = 0.16) -> int:
    """Detect painted horizontal/vertical picture-frame borders in the outer margin of a 512px patch."""
    arr = np.asarray(inner_512.convert("RGB"), dtype=np.float32)
    gray = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    h, w = gray.shape
    max_px = max(8, int(round(min(h, w) * max_frac)))
    s0, s1 = int(w * 0.20), int(w * 0.80)
    r0, r1 = int(h * 0.20), int(h * 0.80)

    def _scan_lines(strip: np.ndarray) -> int:
        # strip shape: (max_px, span), ordered from outer border inward
        best = 0
        for idx in range(4, strip.shape[0]):
            cur = strip[idx]
            prev = strip[idx - 2]
            diff = cur - prev
            mean_step = abs(float(diff.mean()))
            if mean_step > 10.0 and (mean_step / (float(diff.std()) + 1e-5)) > 0.75:
                if min(float(cur.std()), float(prev.std())) < 36.0:
                    best = idx + 1
        return best

    top_inset = _scan_lines(gray[:max_px, s0:s1])
    bot_inset = _scan_lines(gray[h - max_px :, s0:s1][::-1])
    left_inset = _scan_lines(gray[r0:r1, :max_px].T)
    right_inset = _scan_lines(gray[r0:r1, w - max_px :].T[::-1])
    return int(min(max_px, max(top_inset, bot_inset, left_inset, right_inset)))


def compute_safe_outpaint_radii(inner_512: Image.Image) -> Tuple[int, int, int, int]:
    """Compute safe (r_disk, r_freeze, r_keep, inset) radii so outer frame borders are never pasted back."""
    inset = detect_border_frame_inset(inner_512)
    r_disk = max(168, min(224, 256 - inset - 8))
    r_freeze = max(140, min(176, 256 - inset - 24))
    r_keep = max(146, min(182, 256 - inset - 18))
    return r_disk, r_freeze, r_keep, inset


class SDXLInfiniteZoom:
    """Offline SDXL 1.0 Inpainting wrapper for inside-out 2x multi-scale zoom layers."""

    def __init__(self, model_dir: str | Path = "~/models/sdxl-inpaint") -> None:
        from diffusers import StableDiffusionXLInpaintPipeline

        resolved = str(Path(model_dir).expanduser())
        print(f"[SDXL-Inpaint] Loading pipeline from {resolved}...", flush=True)
        self.pipe = StableDiffusionXLInpaintPipeline.from_pretrained(
            resolved,
            torch_dtype=torch.float16,
            variant="fp16",
            local_files_only=True,
        )
        self.pipe.enable_model_cpu_offload()
        self.pipe.enable_vae_slicing()

    @staticmethod
    def _build_ambient_canvas_and_mask(
        inner_pil: Image.Image,
        desaturate_ambient: float = 0.0,
        r_disk: int | None = None,
        r_freeze: int | None = None,
        scale: float = 2.6,
        center: Tuple[float, float] = (0.5, 0.5),
        neutral_outer: bool = True,
    ) -> Tuple[Image.Image, Image.Image, Image.Image, Tuple[float, float], int, int]:
        """
        Place `inner_pil` resized to `sz = 1024 / scale` at `center=(cx, cy)` through a soft circular disk
        onto a neutral outer canvas (when neutral_outer=True) or blurred ambient background, so SDXL
        has up to 87% unconstrained canvas for multi-entity spatial storytelling.
        """
        sc = max(1.5, float(scale))
        sz = max(128, min(768, int(round(1024.0 / sc))))
        patch_ratio = sz / 512.0

        inner_512 = inner_pil.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        auto_disk, auto_freeze, auto_keep, _ = compute_safe_outpaint_radii(inner_512)
        r_disk_512 = auto_disk if r_disk is None else r_disk
        r_freeze_512 = auto_freeze if r_freeze is None else r_freeze

        r_disk_s = max(48, int(round(r_disk_512 * patch_ratio)))
        r_freeze_s = max(40, int(round(r_freeze_512 * patch_ratio)))
        r_keep_s = max(42, int(round(auto_keep * patch_ratio)))

        half = sz // 2
        cx = int(round(max(half, min(1024 - half, float(center[0]) * 1024.0))))
        cy = int(round(max(half, min(1024 - half, float(center[1]) * 1024.0))))
        eff_center = (cx / 1024.0, cy / 1024.0)

        inner_patch = inner_pil.convert("RGB").resize((sz, sz), Image.Resampling.LANCZOS)
        if neutral_outer:
            mean_rgb = tuple(int(v) for v in np.asarray(inner_patch, dtype=np.float32).mean(axis=(0, 1)))
            neutral_rgb = tuple(int(0.65 * 138 + 0.35 * c) for c in mean_rgb)
            ambient = Image.new("RGB", (1024, 1024), neutral_rgb)
            halo = Image.new("RGB", (1024, 1024), neutral_rgb)
            halo.paste(inner_patch, (cx - half, cy - half))
            halo_blur = halo.filter(ImageFilter.GaussianBlur(radius=30))
            halo_mask = Image.new("L", (1024, 1024), 0)
            r_halo = r_disk_s + 36
            ImageDraw.Draw(halo_mask).ellipse([cx - r_halo, cy - r_halo, cx + r_halo, cy + r_halo], fill=255)
            halo_mask = halo_mask.filter(ImageFilter.GaussianBlur(radius=28))
            ambient = Image.composite(halo_blur, ambient, halo_mask)
        else:
            ambient = inner_512.resize((1024, 1024), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=44))

        if desaturate_ambient > 0.0:
            frac = float(np.clip(desaturate_ambient, 0.0, 1.0))
            ambient = Image.blend(ambient, ambient.convert("L").convert("RGB"), frac)

        inner_canvas = ambient.copy()
        inner_canvas.paste(inner_patch, (cx - half, cy - half))

        disk_alpha = Image.new("L", (1024, 1024), 0)
        ImageDraw.Draw(disk_alpha).ellipse([cx - r_disk_s, cy - r_disk_s, cx + r_disk_s, cy + r_disk_s], fill=255)
        disk_alpha = disk_alpha.filter(ImageFilter.GaussianBlur(radius=max(10, int(round(22 * patch_ratio)))))
        canvas = Image.composite(inner_canvas, ambient, disk_alpha)

        mask = Image.new("L", (1024, 1024), 255)
        ImageDraw.Draw(mask).ellipse([cx - r_freeze_s, cy - r_freeze_s, cx + r_freeze_s, cy + r_freeze_s], fill=0)
        mask = mask.filter(ImageFilter.GaussianBlur(radius=max(14, int(round(34 * patch_ratio)))))
        return canvas, mask, inner_patch, eff_center, sz, r_keep_s

    @torch.no_grad()
    def outpaint_layer(
        self,
        inner_pil: Image.Image,
        prompt: str,
        negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
        num_steps: int = 35,
        guidance_scale: float = 7.5,
        seed: int = 42,
        bezel_hint: bool = False,
        color_match: bool = True,
        color_match_alpha: float = 0.55,
        color_match_alpha_l: float | None = None,
        color_match_alpha_ab: float | None = None,
        desaturate_ambient: float = 0.0,
        pyramid_levels: int = 6,
        scale: float = 2.6,
        center: Tuple[float, float] = (0.5, 0.5),
        neutral_outer: bool = True,
    ) -> Image.Image:
        inner_512_probe = inner_pil.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        r_disk, r_freeze, _, inset = compute_safe_outpaint_radii(inner_512_probe)
        if inset > 0:
            print(
                f"[SDXL-Inpaint] Detected painted border frame (inset={inset}px@512) -> "
                f"shrinking masks (disk={r_disk}, freeze={r_freeze})",
                flush=True,
            )
        canvas, mask, inner_patch, eff_center, sz, r_keep_s = self._build_ambient_canvas_and_mask(
            inner_pil,
            desaturate_ambient=desaturate_ambient,
            r_disk=r_disk,
            r_freeze=r_freeze,
            scale=scale,
            center=center,
            neutral_outer=neutral_outer,
        )
        eff_prompt = _with_bezel_hint(prompt, dual=False) if bezel_hint else prompt
        gen = torch.Generator(device="cpu").manual_seed(int(seed))

        out = self.pipe(
            prompt=eff_prompt,
            negative_prompt=negative_prompt,
            image=canvas,
            mask_image=mask,
            height=1024,
            width=1024,
            num_inference_steps=num_steps,
            guidance_scale=guidance_scale,
            strength=1.0 if neutral_outer else 0.99,
            generator=gen,
        ).images[0]

        if color_match:
            a_l = color_match_alpha if color_match_alpha_l is None else color_match_alpha_l
            a_ab = color_match_alpha if color_match_alpha_ab is None else color_match_alpha_ab
            out = localized_boundary_lab_match(
                out,
                inner_patch,
                center_xy=eff_center,
                patch_size=sz,
                r_in=max(95.0, float((r_keep_s / max(sz, 1)) * 512.0 - 42.0)),
                r_out=max(165.0, float((r_keep_s / max(sz, 1)) * 512.0 + 24.0)),
                alpha_l=a_l,
                alpha_ab=a_ab,
                falloff_sigma=max(90.0, float(sz) * 0.36),
            )

        cx_px = int(round(eff_center[0] * 1024.0))
        cy_px = int(round(eff_center[1] * 1024.0))
        keep_mask = Image.new("L", (1024, 1024), 0)
        ImageDraw.Draw(keep_mask).ellipse(
            [cx_px - r_keep_s, cy_px - r_keep_s, cx_px + r_keep_s, cy_px + r_keep_s], fill=255
        )
        keep_mask = keep_mask.filter(ImageFilter.GaussianBlur(radius=max(10, int(round(18 * (sz / 512.0))))))
        mask_01 = np.asarray(keep_mask, dtype=np.float32) / 255.0
        return laplacian_pyramid_blend(canvas, out, mask_01, levels=pyramid_levels)

    @torch.no_grad()
    def generate_scene(
        self,
        prompt: str,
        negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
        num_steps: int = 35,
        guidance_scale: float = 7.5,
        seed: int = 42,
    ) -> Image.Image:
        """Generate an unconstrained 1024x1024 standalone scene with zero center-context hijacking."""
        canvas = Image.new("RGB", (1024, 1024), (128, 128, 128))
        mask = Image.new("L", (1024, 1024), 255)
        gen = torch.Generator(device="cpu").manual_seed(int(seed))
        return self.pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            image=canvas,
            mask_image=mask,
            height=1024,
            width=1024,
            num_inference_steps=num_steps,
            guidance_scale=guidance_scale,
            strength=1.0,
            generator=gen,
        ).images[0]

    @torch.no_grad()
    def multi_portal_outpaint(
        self,
        portal_specs: Sequence[Tuple[Image.Image, Tuple[float, float], float]],
        prompt: str,
        negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
        num_steps: int = 35,
        guidance_scale: float = 7.5,
        seed: int = 42,
        bezel_hint: bool = False,
        pyramid_levels: int = 6,
    ) -> Image.Image:
        """
        Generate a 1024x1024 scene embedding 2+ portals at arbitrary asymmetric coordinates and scales.
        `portal_specs`: list of `(pil_img, (cx, cy), scale)`.
        """
        assert len(portal_specs) >= 1, "multi_portal_outpaint requires at least 1 portal"
        canvas = Image.new("RGB", (1024, 1024), (138, 138, 142))
        mask = Image.new("L", (1024, 1024), 255)
        draw_m = ImageDraw.Draw(mask)
        keep_alpha = Image.new("L", (1024, 1024), 0)
        draw_k = ImageDraw.Draw(keep_alpha)

        resolved_portals = []
        for pil_patch, (cx_f, cy_f), sc_val in portal_specs:
            sz = max(96, min(640, int(round(1024.0 / max(1.5, float(sc_val))))))
            half = sz // 2
            cx = int(round(max(half, min(1024 - half, float(cx_f) * 1024.0))))
            cy = int(round(max(half, min(1024 - half, float(cy_f) * 1024.0))))
            p_resized = pil_patch.convert("RGB").resize((sz, sz), Image.Resampling.LANCZOS)

            rad_paste = int(round(sz * 0.44))
            rad_m = int(round(sz * 0.37))
            rad_k = int(round(sz * 0.37))

            patch_layer = canvas.copy()
            patch_layer.paste(p_resized, (cx - half, cy - half))
            disk_m = Image.new("L", (1024, 1024), 0)
            ImageDraw.Draw(disk_m).ellipse([cx - rad_paste, cy - rad_paste, cx + rad_paste, cy + rad_paste], fill=255)
            disk_m = disk_m.filter(ImageFilter.GaussianBlur(radius=max(10, int(round(sz * 0.045)))))
            canvas = Image.composite(patch_layer, canvas, disk_m)

            draw_m.ellipse([cx - rad_m, cy - rad_m, cx + rad_m, cy + rad_m], fill=0)
            draw_k.ellipse([cx - rad_k, cy - rad_k, cx + rad_k, cy + rad_k], fill=255)
            resolved_portals.append((p_resized, (cx / 1024.0, cy / 1024.0), sz))

        mask = mask.filter(ImageFilter.GaussianBlur(radius=20))
        keep_alpha = keep_alpha.filter(ImageFilter.GaussianBlur(radius=14))

        eff_prompt = _with_bezel_hint(prompt, dual=True) if bezel_hint else prompt
        gen = torch.Generator(device="cpu").manual_seed(int(seed))
        out = self.pipe(
            prompt=eff_prompt,
            negative_prompt=negative_prompt,
            image=canvas,
            mask_image=mask,
            height=1024,
            width=1024,
            num_inference_steps=num_steps,
            guidance_scale=guidance_scale,
            strength=1.0,
            generator=gen,
        ).images[0]

        for p_resized, eff_ctr, sz in resolved_portals:
            out = localized_boundary_lab_match(
                out,
                p_resized,
                center_xy=eff_ctr,
                patch_size=sz,
                r_in=135.0,
                r_out=215.0,
                alpha_l=0.45,
                alpha_ab=0.45,
                falloff_sigma=max(75.0, float(sz) * 0.30),
            )

        mask_01 = np.asarray(keep_alpha, dtype=np.float32) / 255.0
        return laplacian_pyramid_blend(canvas, out, mask_01, levels=pyramid_levels)

    @torch.no_grad()
    def dual_portal_outpaint(
        self,
        left_pil: Image.Image,
        right_pil: Image.Image,
        prompt: str,
        scale: float = 2.4,
        left_center: Tuple[float, float] = (0.28, 0.5),
        right_center: Tuple[float, float] = (0.72, 0.5),
        negative_prompt: str = DEFAULT_NEGATIVE_PROMPT,
        num_steps: int = 35,
        guidance_scale: float = 7.5,
        seed: int = 42,
        bezel_hint: bool = False,
        pyramid_levels: int = 6,
    ) -> Image.Image:
        """Backward-compatible 2-portal wrapper around `multi_portal_outpaint`."""
        return self.multi_portal_outpaint(
            portal_specs=[(left_pil, left_center, scale), (right_pil, right_center, scale)],
            prompt=prompt,
            negative_prompt=negative_prompt,
            num_steps=num_steps,
            guidance_scale=guidance_scale,
            seed=seed,
            bezel_hint=bezel_hint,
            pyramid_levels=pyramid_levels,
        )

    @torch.no_grad()
    def refine_anagram_views_symmetric(
        self,
        views_1024: Sequence[Image.Image],
        transforms: Sequence[str],
        prompts: Sequence[str],
        strength: float = 0.16,
        num_steps: int = 20,
        seed: int = 42,
    ) -> list[Image.Image]:
        """
        Harmonize IF+Swin2SR anagram views into the SDXL brushwork domain while preserving
        exact pixel-space equivariance via symmetric inverse fusion.
        """
        mask_zero = Image.new("L", (1024, 1024), 255)
        refined_tensors: list[torch.Tensor] = []
        for idx, (v_pil, p_txt) in enumerate(zip(views_1024, prompts)):
            v_rgb = v_pil.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
            gen = torch.Generator(device="cpu").manual_seed(int(seed) + idx * 13)
            out_pil = self.pipe(
                prompt=p_txt,
                negative_prompt=DEFAULT_NEGATIVE_PROMPT,
                image=v_rgb,
                mask_image=mask_zero,
                height=1024,
                width=1024,
                num_inference_steps=num_steps,
                guidance_scale=5.5,
                strength=float(strength),
                generator=gen,
            ).images[0]
            out_pil = reinhard_lab_transfer(out_pil, v_rgb, alpha=0.80)
            refined_tensors.append(pil_to_unit_tensor(out_pil))
        fused_tensors = fuse_symmetric_sr_k(refined_tensors, transforms)
        return [tensor_to_pil(t) for t in fused_tensors]

    def unload(self) -> None:
        del self.pipe
        torch.cuda.empty_cache()
        gc.collect()
