"""9-Channel SDXL 1.0 Inpainting Infinite Zoom Outpainter (1024x1024, zero square seam)."""

from __future__ import annotations

import gc
from pathlib import Path
from typing import Tuple

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFilter
from diffusers import StableDiffusionXLInpaintPipeline

from .color_transfer import boundary_ring_lab_match, laplacian_pyramid_blend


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


class SDXLInfiniteZoom:
    """Offline SDXL 1.0 Inpainting wrapper for inside-out 2x multi-scale zoom layers."""

    def __init__(self, model_dir: str | Path = "~/models/sdxl-inpaint") -> None:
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
    ) -> Tuple[Image.Image, Image.Image, Image.Image]:
        """
        Place `inner_512` at center (512, 512) through a soft wide circular disk (r=244 blur=24)
        onto a blurred ambient background, with a wide radial freeze mask (r=184 blur=38).
        """
        inner_512 = inner_pil.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)

        ambient = inner_512.resize((1024, 1024), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=44))
        if desaturate_ambient > 0.0:
            frac = float(np.clip(desaturate_ambient, 0.0, 1.0))
            ambient = Image.blend(ambient, ambient.convert("L").convert("RGB"), frac)
        inner_canvas = ambient.copy()
        inner_canvas.paste(inner_512, (256, 256))

        disk_alpha = Image.new("L", (1024, 1024), 0)
        ImageDraw.Draw(disk_alpha).ellipse([512 - 244, 512 - 244, 512 + 244, 512 + 244], fill=255)
        disk_alpha = disk_alpha.filter(ImageFilter.GaussianBlur(radius=24))
        canvas = Image.composite(inner_canvas, ambient, disk_alpha)

        # Wide radial freeze mask (~5 latent px feather) for seamless frameless outpainting
        mask = Image.new("L", (1024, 1024), 255)
        ImageDraw.Draw(mask).ellipse([512 - 184, 512 - 184, 512 + 184, 512 + 184], fill=0)
        mask = mask.filter(ImageFilter.GaussianBlur(radius=38))
        return canvas, mask, inner_512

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
    ) -> Image.Image:
        canvas, mask, inner_512 = self._build_ambient_canvas_and_mask(
            inner_pil, desaturate_ambient=desaturate_ambient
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
            strength=0.99,
            generator=gen,
        ).images[0]

        if color_match:
            out = boundary_ring_lab_match(
                out,
                inner_512,
                r_in=145.0,
                r_out=220.0,
                alpha=color_match_alpha,
                alpha_l=color_match_alpha_l,
                alpha_ab=color_match_alpha_ab,
            )

        keep_mask = Image.new("L", (1024, 1024), 0)
        ImageDraw.Draw(keep_mask).ellipse([512 - 204, 512 - 204, 512 + 204, 512 + 204], fill=255)
        keep_mask = keep_mask.filter(ImageFilter.GaussianBlur(radius=18))
        mask_01 = np.asarray(keep_mask, dtype=np.float32) / 255.0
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
        """
        Generate a 1024x1024 scene embedding two circular portals (`left_pil` and `right_pil`)
        at `left_center` and `right_center` for zero-pan twin-portal camera swoops.
        """
        sz = int(round(1024.0 / scale))
        l_small = left_pil.convert("RGB").resize((sz, sz), Image.Resampling.LANCZOS)
        r_small = right_pil.convert("RGB").resize((sz, sz), Image.Resampling.LANCZOS)

        # Richly blurred ambient texture background (no flat solid horizontal bars)
        l_amb = np.asarray(
            l_small.resize((1024, 1024), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=48)),
            dtype=np.float32,
        )
        r_amb = np.asarray(
            r_small.resize((1024, 1024), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=48)),
            dtype=np.float32,
        )
        t_x = np.linspace(0.0, 1.0, 1024, dtype=np.float32)[None, :, None]
        smooth_x = t_x * t_x * (3.0 - 2.0 * t_x)
        canvas = Image.fromarray(np.clip((1.0 - smooth_x) * l_amb + smooth_x * r_amb, 0, 255).astype(np.uint8))

        rad_paste = int(round(sz * 0.45))
        rad_m = int(round(sz * 0.39))
        rad_k = int(round(sz * 0.39))

        for pil_patch, (cx_f, cy_f) in ((l_small, left_center), (r_small, right_center)):
            cx, cy = int(round(cx_f * 1024)), int(round(cy_f * 1024))
            patch_layer = canvas.copy()
            patch_layer.paste(pil_patch, (cx - sz // 2, cy - sz // 2))
            disk_m = Image.new("L", (1024, 1024), 0)
            ImageDraw.Draw(disk_m).ellipse([cx - rad_paste, cy - rad_paste, cx + rad_paste, cy + rad_paste], fill=255)
            disk_m = disk_m.filter(ImageFilter.GaussianBlur(radius=16))
            canvas = Image.composite(patch_layer, canvas, disk_m)

        mask = Image.new("L", (1024, 1024), 255)
        draw_m = ImageDraw.Draw(mask)
        keep_alpha = Image.new("L", (1024, 1024), 0)
        draw_k = ImageDraw.Draw(keep_alpha)

        for cx_f, cy_f in (left_center, right_center):
            cx, cy = int(round(cx_f * 1024)), int(round(cy_f * 1024))
            draw_m.ellipse([cx - rad_m, cy - rad_m, cx + rad_m, cy + rad_m], fill=0)
            draw_k.ellipse([cx - rad_k, cy - rad_k, cx + rad_k, cy + rad_k], fill=255)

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
            strength=0.99,
            generator=gen,
        ).images[0]

        mask_01 = np.asarray(keep_alpha, dtype=np.float32) / 255.0
        return laplacian_pyramid_blend(canvas, out, mask_01, levels=pyramid_levels)

    def unload(self) -> None:
        del self.pipe
        torch.cuda.empty_cache()
        gc.collect()
