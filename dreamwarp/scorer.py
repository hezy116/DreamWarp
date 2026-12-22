"""Offline SigLIP / CLIP Scorer for Best-of-N Visual Anagram & Multi-Operator Selection."""

from __future__ import annotations

import gc
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Sequence

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image


class CLIPScorer:
    """Zero-network semantic scorer (auto-prefers SigLIP-Base-384, falls back to CLIP ViT-B/32)."""

    REALISM_POS_PROMPT = "a natural realistic harmonious classical oil painting with balanced colors"
    REALISM_NEG_PROMPT = "garish neon fluorescent cyan magenta radioactive haunted unnatural inverted color artifact"
    ANATOMY_POS_PROMPT = "complete harmonious intact framing with well-proportioned anatomy and no cropped body parts"
    ANATOMY_NEG_PROMPT = "headless body, cropped human torso, severed limbs, distorted creepy uncanny face, deformed anatomy, cut off person"

    def __init__(
        self,
        model_dir: str | None = None,
        device: str = "cuda",
    ) -> None:
        self.device = torch.device(device if (device == "cpu" or torch.cuda.is_available()) else "cpu")
        if model_dir is None:
            siglip_default = Path("~/models/siglip-base-384").expanduser()
            clip_default = Path("~/PocketLight-Studio/pretrained/clip-vit-base-patch32").expanduser()
            resolved_path = siglip_default if siglip_default.exists() else clip_default
        else:
            resolved_path = Path(os.path.expanduser(model_dir))
        resolved = str(resolved_path)

        cfg_path = resolved_path / "config.json"
        model_type = ""
        if cfg_path.exists():
            try:
                model_type = json.loads(cfg_path.read_text(encoding="utf-8")).get("model_type", "")
            except Exception:
                model_type = ""

        if model_type == "siglip":
            from transformers import AutoImageProcessor, PreTrainedTokenizerFast, SiglipModel

            self.backend = "siglip"
            self.dtype = torch.float16 if self.device.type == "cuda" else torch.float32
            self.image_processor = AutoImageProcessor.from_pretrained(resolved, local_files_only=True)
            tok_json = resolved_path / "tokenizer.json"
            if tok_json.exists():
                self.tokenizer = PreTrainedTokenizerFast(
                    tokenizer_file=str(tok_json),
                    eos_token="</s>",
                    unk_token="<unk>",
                    pad_token="</s>",
                    model_max_length=64,
                )
            else:
                from transformers import AutoProcessor

                self.tokenizer = AutoProcessor.from_pretrained(resolved, local_files_only=True).tokenizer
            self.processor = None
            self.model = (
                SiglipModel.from_pretrained(resolved, torch_dtype=self.dtype, local_files_only=True)
                .to(self.device)
                .eval()
            )
        else:
            from transformers import CLIPModel, CLIPProcessor

            self.backend = "clip"
            self.dtype = torch.float32
            self.processor = CLIPProcessor.from_pretrained(resolved, local_files_only=True)
            self.model = CLIPModel.from_pretrained(resolved, local_files_only=True).to(self.device).eval()

        for p in self.model.parameters():
            p.requires_grad_(False)
        print(f"[Scorer] Loaded {self.backend.upper()} from {resolved}", flush=True)

    @torch.no_grad()
    def score_pairs(self, images: Sequence[Image.Image], prompts: Sequence[str]) -> List[float]:
        """Return semantic alignment score for each paired (image_i, prompt_i)."""
        assert len(images) == len(prompts)
        scores: List[float] = []
        for img, prompt in zip(images, prompts):
            scores.append(self.score_matrix([img], [prompt])[0][0])
        return scores

    @torch.no_grad()
    def score_matrix(self, images: Sequence[Image.Image], prompts: Sequence[str]) -> List[List[float]]:
        """Return KxM semantic alignment matrix between images[i] and prompts[j]."""
        if not images or not prompts:
            return []
        rgb_images = [im.convert("RGB") for im in images]
        if self.backend == "siglip":
            t_in = self.tokenizer(
                [p.lower().strip() for p in prompts],
                padding="max_length",
                max_length=64,
                truncation=True,
                return_tensors="pt",
            )
            p_in = self.image_processor(images=rgb_images, return_tensors="pt")
            outputs = self.model(
                input_ids=t_in["input_ids"].to(self.device),
                pixel_values=p_in["pixel_values"].to(device=self.device, dtype=self.dtype),
            )
            # Calibrated log-odds shifted into ~5-30 positive range while preserving relative margin scale
            mat = outputs.logits_per_image.float() + 20.0
            return [[float(x) for x in row] for row in mat.detach().cpu().tolist()]

        inputs = self.processor(
            text=list(prompts),
            images=rgb_images,
            return_tensors="pt",
            padding=True,
            truncation=True,
        )
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        outputs = self.model(**inputs)
        img_emb = F.normalize(outputs.image_embeds.float(), dim=-1)
        txt_emb = F.normalize(outputs.text_embeds.float(), dim=-1)
        mat = (img_emb @ txt_emb.T) * 100.0
        return [[float(x) for x in row] for row in mat.detach().cpu().tolist()]

    def unload(self) -> None:
        del self.model
        if getattr(self, "processor", None) is not None:
            del self.processor
        if getattr(self, "image_processor", None) is not None:
            del self.image_processor
        if getattr(self, "tokenizer", None) is not None:
            del self.tokenizer
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()

    @staticmethod
    def balanced_score(scores: Sequence[float]) -> float:
        """Favor candidates where ALL views are simultaneously clear and recognizable."""
        if not scores:
            return 0.0
        mn = min(scores)
        mx = max(scores)
        return float(mn - 0.3 * (mx - mn))

    @staticmethod
    def concealment_score(sim_matrix: Sequence[Sequence[float]], temperature: float = 3.0) -> float:
        """Compute symmetric Visual Anagrams Concealment Score C in [0, 1]."""
        k = len(sim_matrix)
        if k < 2:
            return 1.0
        mat = torch.tensor(sim_matrix, dtype=torch.float32) / float(temperature)
        p_row = torch.softmax(mat, dim=1)
        p_col = torch.softmax(mat, dim=0)
        diag_row = torch.diag(p_row).mean().item()
        diag_col = torch.diag(p_col).mean().item()
        return float(0.5 * (diag_row + diag_col))

    @staticmethod
    def cross_margin(sim_matrix: Sequence[Sequence[float]]) -> float:
        """Minimum margin between true prompt score S[i][i] and strongest competing prompt S[i][j!=i]."""
        k = len(sim_matrix)
        if k < 2:
            return 0.0
        margins: List[float] = []
        for i in range(k):
            off_max = max(float(sim_matrix[i][j]) for j in range(k) if j != i)
            margins.append(float(sim_matrix[i][i]) - off_max)
        return float(min(margins))

    @staticmethod
    def hsv_neon_ratio(img: Image.Image) -> float:
        """Compute fraction of pixels falling into garish high-saturation neon cyan or neon magenta."""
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
        return float((neon_cyan | neon_magenta).mean())

    @torch.no_grad()
    def score_realism(self, images: Sequence[Image.Image]) -> List[Dict[str, float]]:
        """Score naturalness vs neon color artifacts and anatomy framing integrity."""
        if not images:
            return []
        mat = self.score_matrix(
            images,
            [
                self.REALISM_POS_PROMPT,
                self.REALISM_NEG_PROMPT,
                self.ANATOMY_POS_PROMPT,
                self.ANATOMY_NEG_PROMPT,
            ],
        )
        reports: List[Dict[str, float]] = []
        for i, img in enumerate(images):
            pos = float(mat[i][0])
            neg = float(mat[i][1])
            anat_pos = float(mat[i][2])
            anat_neg = float(mat[i][3])
            anchor_gap = pos - neg
            anatomy_gap = anat_pos - anat_neg
            neon_ratio = self.hsv_neon_ratio(img)
            anchor_pen = max(0.0, 1.5 - anchor_gap) * 1.2
            neon_pen = max(0.0, neon_ratio - 0.06) * 28.0
            anatomy_pen = max(0.0, 1.0 - anatomy_gap) * 2.2
            penalty = min(anchor_pen + neon_pen + anatomy_pen, 18.0)
            reports.append(
                {
                    "pos": round(pos, 2),
                    "neg": round(neg, 2),
                    "anchor_gap": round(anchor_gap, 2),
                    "anatomy_gap": round(anatomy_gap, 2),
                    "anatomy_penalty": round(anatomy_pen, 3),
                    "neon_ratio": round(neon_ratio, 4),
                    "penalty": round(penalty, 3),
                }
            )
        return reports

    @classmethod
    def anagram_selection_score(
        cls,
        sim_matrix: Sequence[Sequence[float]],
        temperature: float = 3.0,
        realism_reports: Sequence[Dict[str, float]] | None = None,
    ) -> Dict[str, Any]:
        """Combined objective favoring high clarity, balanced views, strong concealment, and natural color."""
        k = len(sim_matrix)
        diag = [float(sim_matrix[i][i]) for i in range(k)]
        balanced = cls.balanced_score(diag)
        concealment = cls.concealment_score(sim_matrix, temperature=temperature)
        margin = cls.cross_margin(sim_matrix)
        if realism_reports:
            realism_penalty = max(float(r["penalty"]) for r in realism_reports)
            max_neon_ratio = max(float(r["neon_ratio"]) for r in realism_reports)
            min_anchor_gap = min(float(r["anchor_gap"]) for r in realism_reports)
            max_anatomy_penalty = max(float(r.get("anatomy_penalty", 0.0)) for r in realism_reports)
        else:
            realism_penalty = 0.0
            max_neon_ratio = 0.0
            min_anchor_gap = 0.0
            max_anatomy_penalty = 0.0
        margin_term = 0.5 * min(margin, 10.0) if margin >= 0.0 else 3.5 * margin
        total = balanced + 12.0 * concealment + margin_term - realism_penalty
        return {
            "diag": diag,
            "balanced": float(balanced),
            "concealment": float(concealment),
            "margin": float(margin),
            "realism_penalty": float(realism_penalty),
            "max_neon_ratio": float(max_neon_ratio),
            "min_anchor_gap": float(min_anchor_gap),
            "max_anatomy_penalty": float(max_anatomy_penalty),
            "total": float(total),
            "matrix": [[round(float(v), 2) for v in row] for row in sim_matrix],
        }


SemanticScorer = CLIPScorer
