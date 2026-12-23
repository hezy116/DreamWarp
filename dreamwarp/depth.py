"""Offline Depth Anything V2 monocular depth estimator and manifest depth-map injector."""

from __future__ import annotations

import gc
import json
from pathlib import Path
from typing import Dict, List

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFilter


class DepthEstimator:
    """Zero-network Depth Anything V2 Small estimator producing smooth 2.5D relief maps."""

    def __init__(self, model_dir: str = "~/models/depth-anything-v2-small", device: str = "cuda") -> None:
        from transformers import AutoImageProcessor, AutoModelForDepthEstimation

        self.device = torch.device(device if torch.cuda.is_available() else "cpu")
        resolved = str(Path(model_dir).expanduser())
        self.processor = AutoImageProcessor.from_pretrained(resolved, local_files_only=True)
        self.model = AutoModelForDepthEstimation.from_pretrained(resolved, local_files_only=True).to(self.device)
        self.model.eval()
        for p in self.model.parameters():
            p.requires_grad_(False)

    @torch.no_grad()
    def estimate(self, image: Image.Image, out_size: int = 512) -> Image.Image:
        """Return 8-bit grayscale depth map ('L'): 255 = close foreground, 0 = far background."""
        rgb = image.convert("RGB")
        inputs = self.processor(images=rgb, return_tensors="pt")
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        outputs = self.model(**inputs)
        pred = outputs.predicted_depth.unsqueeze(1).float()
        resized = F.interpolate(pred, size=(out_size, out_size), mode="bilinear", align_corners=False)
        arr = resized[0, 0].detach().cpu().numpy()

        p_lo, p_hi = np.percentile(arr, [2.0, 98.0])
        if p_hi - p_lo < 1e-6:
            norm = np.zeros_like(arr, dtype=np.float32)
        else:
            norm = np.clip((arr - p_lo) / (p_hi - p_lo), 0.0, 1.0)
        depth_pil = Image.fromarray((norm * 255.0).round().astype(np.uint8), mode="L")
        return depth_pil.filter(ImageFilter.GaussianBlur(radius=2.0))

    def unload(self) -> None:
        del self.model, self.processor
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()


_DEPTH_KEY_MAP: Dict[str, str] = {
    "texture": "depth_texture",
    "target_texture": "target_depth_texture",
    "outer_texture": "outer_depth_texture",
    "inner_texture": "inner_depth_texture",
    "left_texture": "left_depth_texture",
    "right_texture": "right_depth_texture",
}


def inject_depth_into_manifest(
    manifest_path: Path,
    outputs_root: Path,
    estimator: DepthEstimator,
    out_size: int = 512,
) -> List[Path]:
    """Generate depth maps for all textures referenced in manifest.json and inject depth_texture keys."""
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    generated: List[Path] = []
    cache_rel: Dict[str, str] = {}

    for seg in manifest.get("segments", []):
        for tex_key, depth_key in _DEPTH_KEY_MAP.items():
            if tex_key not in seg:
                continue
            rel_img = seg[tex_key]
            if rel_img in cache_rel:
                seg[depth_key] = cache_rel[rel_img]
                continue

            src_path = outputs_root / rel_img
            if not src_path.exists():
                continue
            rel_p = Path(rel_img)
            depth_rel = (rel_p.parent / f"{rel_p.stem}_depth.png").as_posix()
            depth_abs = outputs_root / depth_rel
            if not depth_abs.exists():
                with Image.open(src_path) as im:
                    depth_img = estimator.estimate(im, out_size=out_size)
                depth_img.save(depth_abs)
                generated.append(depth_abs)
            cache_rel[rel_img] = depth_rel
            seg[depth_key] = depth_rel

    align_zoom_depth_maps(manifest_path, outputs_root)
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return generated


def align_zoom_depth_maps(manifest_path: Path, outputs_root: Path, blend: float = 0.45) -> int:
    """
    Gently align each zoom inner_depth_texture mean/std toward the corresponding crop of
    outer_depth_texture so 2.5D POM parallax crosses zoom boundaries without sudden depth jumps.
    """
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    aligned = 0
    seen_inner: set[str] = set()
    for seg in manifest.get("segments", []):
        if seg.get("type") not in ("zoom", "zoom_in", "zoom_out"):
            continue
        out_rel = seg.get("outer_depth_texture")
        in_rel = seg.get("inner_depth_texture")
        if not out_rel or not in_rel or in_rel in seen_inner:
            continue
        out_abs = outputs_root / out_rel
        in_abs = outputs_root / in_rel
        if not out_abs.exists() or not in_abs.exists():
            continue
        seen_inner.add(in_rel)
        scale = max(1.2, float(seg.get("scale", 2.0)))
        ctr = seg.get("center") or [0.5, 0.5]
        cx_f, cy_f = float(ctr[0]), float(ctr[1])
        with Image.open(out_abs) as im_o, Image.open(in_abs) as im_i:
            o_arr = np.asarray(im_o.convert("L"), dtype=np.float32)
            i_arr = np.asarray(im_i.convert("L"), dtype=np.float32)
            oh, ow = o_arr.shape
            cw, ch = max(32, int(round(ow / scale))), max(32, int(round(oh / scale)))
            x0 = max(0, min(ow - cw, int(round(cx_f * ow)) - cw // 2))
            y0 = max(0, min(oh - ch, int(round(cy_f * oh)) - ch // 2))
            crop = o_arr[y0 : y0 + ch, x0 : x0 + cw]
            mu_c, sd_c = float(crop.mean()), max(8.0, float(crop.std()))
            mu_i, sd_i = float(i_arr.mean()), max(8.0, float(i_arr.std()))
            ratio = float(np.clip(sd_c / sd_i, 0.72, 1.38))
            matched = np.clip((i_arr - mu_i) * ratio + mu_c, 0.0, 255.0)
            out_arr = np.clip((1.0 - float(blend)) * i_arr + float(blend) * matched, 0.0, 255.0)
            Image.fromarray(out_arr.round().astype(np.uint8), mode="L").save(in_abs)
            aligned += 1
    return aligned
