"""GPU Verification for v5 Upgrade: SigLIP-Base-384 + 4 New Operators + Stage I Tournament."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.if_anagrams import (
    apply_pixel_transform,
    encode_prompts_cpu,
    gaussian_lowpass,
    run_stage1_pixel_anagrams,
    run_stage2_multiview_sr,
    tensor_to_pil,
)
from dreamwarp.pixel_sr import PixelSuperRes
from dreamwarp.scorer import CLIPScorer


def _make_sheet(rows: List[Tuple[str, Image.Image, Image.Image, Dict[str, Any]]], out_path: Path) -> None:
    tile = 340
    pad = 16
    hdr = 42
    w = tile * 2 + pad * 3
    h = len(rows) * (tile + hdr + pad) + pad
    sheet = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_i, (label, v0, v1, met) in enumerate(rows):
        y0 = pad + r_i * (tile + hdr + pad)
        draw.text(
            (pad, y0 + 6),
            f"{label} | SigLIP Scores={[round(x, 1) for x in met['diag']]} C={met['concealment']:.3f} Margin={met['margin']:.2f}",
            fill=(56, 189, 248),
            font=font,
        )
        draw.text((pad, y0 + 24), "View 0 (Canonical)", fill=(226, 232, 240), font=font)
        draw.text((pad * 2 + tile, y0 + 24), "View 1 (Transformed)", fill=(226, 232, 240), font=font)
        sheet.paste(v0.resize((tile, tile), Image.Resampling.LANCZOS), (pad, y0 + hdr))
        sheet.paste(v1.resize((tile, tile), Image.Resampling.LANCZOS), (pad * 2 + tile, y0 + hdr))

    sheet.save(out_path)


def main() -> None:
    out_dir = ROOT / "outputs" / "ablation_v5"
    out_dir.mkdir(parents=True, exist_ok=True)
    report: Dict[str, Any] = {"diagnostic": {}, "ops": {}}

    # Load diagnostic pairs: crisp waterfall/skull vs abstract old Little Prince jigsaw
    it1_mf = json.loads((ROOT / "outputs" / "iter1_showcase" / "manifest.json").read_text(encoding="utf-8"))
    wf_seg = next(s for s in it1_mf["segments"] if "hybrid_waterfall_skull" in s.get("texture", ""))
    wf_im = Image.open(ROOT / "outputs" / wf_seg["texture"]).convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)
    wf_v1 = Image.open(ROOT / "outputs" / "iter1_showcase" / "hybrid_waterfall_skull_view1.png").convert("RGB")
    wf_prompts = [wf_seg["prompt_from"], wf_seg["prompt_to"]]

    lp_dir = ROOT / "outputs" / "stories" / "custom_f58b0b"
    lp_sb = json.loads((lp_dir / "storyboard.json").read_text(encoding="utf-8"))
    lp_s1 = Image.open(lp_dir / "stage_1.png").convert("RGB")
    lp_s2 = Image.open(lp_dir / "stage_2.png").convert("RGB")
    lp_old_prompts = [lp_sb["stages"][1]["prompt"], lp_sb["stages"][2]["prompt"]]

    # Diagnostic 1: Old CLIP ViT-B/32 vs New SigLIP-Base-384
    clip_scorer = CLIPScorer(model_dir="~/PocketLight-Studio/pretrained/clip-vit-base-patch32", device="cuda")
    report["diagnostic"]["clip_waterfall_skull"] = clip_scorer.anagram_selection_score(
        clip_scorer.score_matrix([wf_im, wf_v1], wf_prompts)
    )
    report["diagnostic"]["clip_lp_old_jigsaw"] = clip_scorer.anagram_selection_score(
        clip_scorer.score_matrix([lp_s1, lp_s2], lp_old_prompts)
    )
    clip_scorer.unload()

    siglip = CLIPScorer(device="cuda")  # auto-selects ~/models/siglip-base-384
    report["diagnostic"]["siglip_waterfall_skull"] = siglip.anagram_selection_score(
        siglip.score_matrix([wf_im, wf_v1], wf_prompts)
    )
    lp_old_siglip = siglip.anagram_selection_score(siglip.score_matrix([lp_s1, lp_s2], lp_old_prompts))
    report["diagnostic"]["siglip_lp_old_jigsaw"] = lp_old_siglip
    print("[Diag] CLIP vs SigLIP done.", flush=True)

    # Check 2: Stage I Tournament across 4 spatial ops on Little Prince Core 1 (single-subject + shared palette) + rgb_cycle
    lp_p0 = "an oil painting of a single red rose inside a glass dome on a tiny planet, deep starry blue and warm gold palette"
    lp_p1 = "an oil painting of a giant flock of birds flying across a starry sky, deep starry blue and warm gold palette"
    rgb_p0 = "an oil painting of a glowing crimson rose garden under warm golden sunlight"
    rgb_p1 = "an oil painting of a luminous emerald forest with glowing turquoise fireflies"

    prompt_embeds = encode_prompts_cpu([lp_p0, lp_p1, rgb_p0, rgb_p1], "~/models/t5-xxl")

    spatial_ops = ["quad_swap", "roll_x_half", "transpose", "rotate180"]
    tasks = [
        {"name": f"lp_{op}", "prompts": [lp_p0, lp_p1], "transform": op, "seeds": [101, 202, 303, 404]}
        for op in spatial_ops
    ]
    tasks.append({"name": "rgb_cycle", "prompts": [rgb_p0, rgb_p1], "transform": "rgb_cycle", "seeds": [101, 202]})

    cands_64 = run_stage1_pixel_anagrams(tasks, prompt_embeds, "~/models/if-i-xl", device="cuda")

    # Score all 64p candidates with SigLIP and pick best seed per operator
    best64_by_op: Dict[str, Tuple[float, Dict[str, Any]]] = {}
    for item in cands_64:
        op = item["transform"]
        x64 = item["img_64"].float()
        v1_64 = apply_pixel_transform(x64, op, inverse=False)
        sim64 = siglip.score_matrix([tensor_to_pil(x64), tensor_to_pil(v1_64)], item["prompts"])
        m64 = siglip.anagram_selection_score(sim64)
        item["m64"] = m64
        if op not in best64_by_op or m64["total"] > best64_by_op[op][0]:
            best64_by_op[op] = (m64["total"], item)
        print(f"[64p] {op}@{item['seed']}: C={m64['concealment']:.3f} tot={m64['total']:.2f}", flush=True)

    stage2_inputs = [v[1] for v in best64_by_op.values()]
    cands_256 = run_stage2_multiview_sr(stage2_inputs, prompt_embeds, "~/models/if-ii-m", device="cuda")

    sr = PixelSuperRes(model_dir="~/models/swin2sr-x4", device="cuda")
    rows: List[Tuple[str, Image.Image, Image.Image, Dict[str, Any]]] = [
        ("OLD LP jigsaw (S1/S2)", lp_s1, lp_s2, lp_old_siglip)
    ]
    try:
        for item in cands_256:
            op = item["transform"]
            c1024, v1024 = sr.upscale_anagram_pair(item["canonical_pil"], op)
            m1024 = siglip.anagram_selection_score(siglip.score_matrix([c1024, v1024], item["prompts"]))
            report["ops"][op] = {"seed": item["seed"], "stage1": item["m64"], "stage2_sr": m1024}
            c1024.save(out_dir / f"{op}_canon.png")
            v1024.save(out_dir / f"{op}_view1.png")
            if op in ("quad_swap", "roll_x_half", "transpose", "rgb_cycle"):
                rows.append((f"NEW {op}@{item['seed']}", c1024, v1024, m1024))
            print(f"[1024p] {op}@{item['seed']}: Scores={[round(x, 1) for x in m1024['diag']]} C={m1024['concealment']:.3f}", flush=True)
    finally:
        sr.unload()
        siglip.unload()

    _make_sheet(rows, out_dir / "v5_ops_siglip_test.png")
    (out_dir / "metrics.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print("[v5Test] ALL DONE.", flush=True)


if __name__ == "__main__":
    main()
