"""Fast GPU Ablation for Idea A (Circular Bezel Seam Hiding) + Idea B (Symmetric 4x Swin2SR)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import reinhard_lab_transfer
from dreamwarp.depth import DepthEstimator
from dreamwarp.if_anagrams import apply_pixel_transform, gaussian_lowpass, HYBRID_VIEW_SIGMA_256, tensor_to_pil
from dreamwarp.pixel_sr import PixelSuperRes, pil_to_unit_tensor
from dreamwarp.scorer import CLIPScorer
from dreamwarp.sdxl_zoom import SDXLInfiniteZoom


def _lanczos_pair(img_256: Image.Image, op: str) -> Tuple[Image.Image, Image.Image]:
    c1024 = img_256.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    if op == "hybrid":
        ct = pil_to_unit_tensor(c1024)
        v1 = gaussian_lowpass(ct, HYBRID_VIEW_SIGMA_256 * 4.0)
        return c1024, tensor_to_pil(v1)
    vt256 = apply_pixel_transform(pil_to_unit_tensor(img_256), op, inverse=False)
    v1024 = tensor_to_pil(vt256).resize((1024, 1024), Image.Resampling.LANCZOS)
    return c1024, v1024


def _make_sr_sheet(rows: List[Tuple[str, Image.Image, Image.Image, Dict, Dict]], out_path: Path) -> None:
    tile = 320
    pad = 16
    hdr = 44
    w = tile * 4 + pad * 5
    h = len(rows) * (tile + hdr + pad) + pad
    sheet = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_i, (name, bef, aft, m_b, m_a) in enumerate(rows):
        y0 = pad + r_i * (tile + hdr + pad)
        draw.text(
            (pad, y0 + 4),
            f"{name} | Before C={m_b['concealment']:.3f} CLIP={[round(x, 1) for x in m_b['diag']]} "
            f"-> After C={m_a['concealment']:.3f} CLIP={[round(x, 1) for x in m_a['diag']]}",
            fill=(56, 189, 248),
            font=font,
        )
        # 2x center crop (512x512 -> 256:768)
        bef_crop = bef.crop((320, 320, 704, 704)).resize((tile, tile), Image.Resampling.NEAREST)
        aft_crop = aft.crop((320, 320, 704, 704)).resize((tile, tile), Image.Resampling.NEAREST)
        panels = [
            ("Before Full (256->1024)", bef.resize((tile, tile), Image.Resampling.LANCZOS)),
            ("After Full (Swin2SR)", aft.resize((tile, tile), Image.Resampling.LANCZOS)),
            ("Before 2.6x Center Crop", bef_crop),
            ("After 2.6x Center Crop", aft_crop),
        ]
        for c_i, (lbl, im) in enumerate(panels):
            x0 = pad + c_i * (tile + pad)
            draw.text((x0, y0 + 22), lbl, fill=(226, 232, 240), font=font)
            sheet.paste(im, (x0, y0 + hdr))

    sheet.save(out_path)


def _make_seam_sheet(pairs: List[Tuple[str, Image.Image, Image.Image]], out_path: Path) -> None:
    tile = 420
    pad = 20
    hdr = 36
    w = tile * 2 + pad * 3
    h = len(pairs) * (tile + hdr + pad) + pad
    sheet = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_i, (title, bef, aft) in enumerate(pairs):
        y0 = pad + r_i * (tile + hdr + pad)
        draw.text((pad, y0 + 8), f"{title} — BEFORE (Old Outpaint)", fill=(248, 113, 113), font=font)
        draw.text((pad * 2 + tile, y0 + 8), f"{title} — AFTER (Idea A Bezel + Idea B Swin2SR)", fill=(74, 222, 128), font=font)
        sheet.paste(bef.resize((tile, tile), Image.Resampling.LANCZOS), (pad, y0 + hdr))
        sheet.paste(aft.resize((tile, tile), Image.Resampling.LANCZOS), (pad * 2 + tile, y0 + hdr))

    sheet.save(out_path)


def main() -> None:
    out_dir = ROOT / "outputs" / "ablation_ab"
    imp_dir = out_dir / "improved_greenhouse"
    out_dir.mkdir(parents=True, exist_ok=True)
    imp_dir.mkdir(parents=True, exist_ok=True)

    gh_dir = ROOT / "outputs" / "stories" / "checkerboard_greenhouse"
    sb = json.loads((gh_dir / "storyboard.json").read_text(encoding="utf-8"))
    it1_mf = json.loads((ROOT / "outputs" / "iter1_showcase" / "manifest.json").read_text(encoding="utf-8"))

    def _find_seg(seg_id: str) -> Dict:
        for s in it1_mf["segments"]:
            if seg_id in s.get("texture", ""):
                return s
        raise KeyError(seg_id)

    seg_rings = _find_seg("rings_ship_captain")
    seg_hybrid = _find_seg("hybrid_waterfall_skull")

    sr_cases = [
        (
            "greenhouse_color_invert",
            "color_invert",
            Image.open(gh_dir / "stage_7.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            [sb["stages"][7]["prompt"], sb["stages"][8]["prompt"]],
        ),
        (
            "iter1_concentric_rings",
            "concentric_rings",
            Image.open(ROOT / "outputs" / seg_rings["texture"]).convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            [seg_rings["prompt_from"], seg_rings["prompt_to"]],
        ),
        (
            "iter1_hybrid_waterfall",
            "hybrid",
            Image.open(ROOT / "outputs" / seg_hybrid["texture"]).convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
            [seg_hybrid["prompt_from"], seg_hybrid["prompt_to"]],
        ),
    ]

    scorer = CLIPScorer(device="cuda")
    sr = PixelSuperRes(model_dir="~/models/swin2sr-x4", device="cuda")

    metrics_report: Dict[str, Dict] = {}
    sr_rows = []
    try:
        for name, op, img_256, prompts in sr_cases:
            bef_c, bef_v = _lanczos_pair(img_256, op)
            aft_c, aft_v = sr.upscale_anagram_pair(img_256, op)
            m_b = scorer.anagram_selection_score(scorer.score_matrix([bef_c, bef_v], prompts))
            m_a = scorer.anagram_selection_score(scorer.score_matrix([aft_c, aft_v], prompts))
            metrics_report[name] = {"op": op, "before": m_b, "after": m_a}
            sr_rows.append((name, bef_c, aft_c, m_b, m_a))
            print(
                f"[Ablation-B] {name}: C {m_b['concealment']:.3f}->{m_a['concealment']:.3f}, "
                f"CLIP {[round(x, 2) for x in m_b['diag']]}->{[round(x, 2) for x in m_a['diag']]}",
                flush=True,
            )

        # Upscale all 3 greenhouse cores for Idea A + B seam ablation
        s1_256 = Image.open(gh_dir / "stage_1.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)
        s4_256 = Image.open(gh_dir / "stage_4.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)
        s7_256 = Image.open(gh_dir / "stage_7.png").convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)

        s1_sr, s2_sr = sr.upscale_anagram_pair(s1_256, "jigsaw")
        s4_sr, s5_sr = sr.upscale_anagram_pair(s4_256, "flip_v")
        s7_sr, s8_sr = sr.upscale_anagram_pair(s7_256, "color_invert")
    finally:
        sr.unload()

    _make_sr_sheet(sr_rows, out_dir / "sr_ablation.png")
    (out_dir / "metrics.json").write_text(json.dumps(metrics_report, indent=2, ensure_ascii=False), encoding="utf-8")

    # Test 2: Idea A + B Combined Seam Hiding on checkerboard_greenhouse
    zoomer = SDXLInfiniteZoom(model_dir="~/models/sdxl-inpaint")
    try:
        def _best_dual(left_im: Image.Image, right_im: Image.Image, prompt: str, tag: str) -> Image.Image:
            best_im, best_sc = None, -1e9
            for seed in (801, 802):
                cand = zoomer.dual_portal_outpaint(left_im, right_im, prompt=prompt, scale=2.4, seed=seed)
                sc = scorer.score_pairs([cand], [prompt])[0]
                if sc > best_sc:
                    best_sc, best_im = sc, cand
            assert best_im is not None
            print(f"[Ablation-A] {tag} CLIP={best_sc:.2f}", flush=True)
            return best_im

        s3_new = _best_dual(s2_sr, s4_sr, sb["stages"][3]["prompt"], "stage_3")
        s6_new = _best_dual(s5_sr, s7_sr, sb["stages"][6]["prompt"], "stage_6")

        s9_best, s9_sc = None, -1e9
        for seed in (801, 802):
            cand = zoomer.outpaint_layer(s8_sr, prompt=sb["stages"][9]["prompt"], seed=seed)
            sc = scorer.score_pairs([cand], [sb["stages"][9]["prompt"]])[0]
            if sc > s9_sc:
                s9_sc, s9_best = sc, cand
        assert s9_best is not None
        s9_new = reinhard_lab_transfer(s9_best, s8_sr, alpha=0.35)
        print(f"[Ablation-A] stage_9 CLIP={s9_sc:.2f}", flush=True)
    finally:
        zoomer.unload()

    to_save = {
        "stage_1.png": s1_sr,
        "stage_2.png": s2_sr,
        "stage_3.png": s3_new,
        "stage_4.png": s4_sr,
        "stage_5.png": s5_sr,
        "stage_6.png": s6_new,
        "stage_7.png": s7_sr,
        "stage_8.png": s8_sr,
        "stage_9.png": s9_new,
    }
    for fname, im in to_save.items():
        im.save(imp_dir / fname)

    # Generate depth maps for improved stages so deployment needs no second GPU job
    depth_est = DepthEstimator(model_dir="~/models/depth-anything-v2-small", device="cuda")
    try:
        for idx in range(1, 10):
            d_pil = depth_est.estimate(to_save[f"stage_{idx}.png"])
            d_pil.save(imp_dir / f"stage_{idx}_depth.png")
    finally:
        depth_est.unload()

    seam_pairs = [
        ("Stage 3 (Twin Glass Arches)", Image.open(gh_dir / "stage_3.png").convert("RGB"), s3_new),
        ("Stage 6 (Split Pocket Watch)", Image.open(gh_dir / "stage_6.png").convert("RGB"), s6_new),
        ("Stage 9 (Zoom-Out Bezel)", Image.open(gh_dir / "stage_9.png").convert("RGB"), s9_new),
    ]
    _make_seam_sheet(seam_pairs, out_dir / "seam_ablation.png")
    print("[Ablation] ALL DONE.", flush=True)


if __name__ == "__main__":
    main()
