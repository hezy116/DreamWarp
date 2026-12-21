"""Iteration 3 GPU Ablation: Old (fixed 0.5 avg + shared prompt) vs New (norm_balance + time_schedule + disjoint prompts) + Lab color transfer."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import reinhard_lab_transfer  # noqa: E402
from dreamwarp.depth import DepthEstimator, inject_depth_into_manifest  # noqa: E402
from dreamwarp.if_anagrams import (  # noqa: E402
    HYBRID_VIEW_SIGMA_256,
    encode_prompts_cpu,
    run_stage1_pixel_anagrams,
    run_stage2_multiview_sr,
)
from dreamwarp.scorer import CLIPScorer  # noqa: E402

SEEDS = [101, 202, 303]

PAIRS: List[Dict[str, Any]] = [
    {
        "group": "inner_circle",
        "variant": "old",
        "name": "dial_old",
        "transform": "inner_circle",
        "prompts": [
            "a cozy oil painting of a mountain cabin in autumn woods",
            "an oil painting of a majestic owl perched in autumn woods",
        ],
        "norm_balance": False,
        "time_schedule": False,
    },
    {
        "group": "inner_circle",
        "variant": "new",
        "name": "dial_new",
        "transform": "inner_circle",
        "prompts": [
            "a cozy oil painting of a wooden mountain cabin on snowy winter hills",
            "a baroque oil painting portrait of a golden owl against a dark starry night sky",
        ],
        "norm_balance": True,
        "time_schedule": True,
    },
    {
        "group": "hybrid",
        "variant": "old",
        "name": "hybrid_old",
        "transform": "hybrid",
        "prompts": [
            "a richly detailed oil painting of colorful butterflies and blooming garden flowers",
            "a dramatic high-contrast painting of a glowing white owl on a dark background",
        ],
        "norm_balance": False,
        "time_schedule": False,
    },
    {
        "group": "hybrid",
        "variant": "new",
        "name": "hybrid_new",
        "transform": "hybrid",
        "prompts": [
            "a richly detailed oil painting of dense tiny colorful wildflowers, green moss and small pebbles, uniform fine texture",
            "a dramatic high-contrast painting of a glowing white owl silhouette on a pitch black night background",
        ],
        "norm_balance": True,
        "time_schedule": True,
    },
]


def _make_ablation_sheet(items: List[Dict[str, Any]], out_path: Path) -> None:
    tile = 256
    pad_top = 48
    row_h = tile + pad_top
    sheet = Image.new("RGB", (tile * 4, row_h * 2), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_idx, grp in enumerate(["inner_circle", "hybrid"]):
        old_it = next(x for x in items if x["group"] == grp and x["variant"] == "old")
        new_it = next(x for x in items if x["group"] == grp and x["variant"] == "new")
        y0 = r_idx * row_h
        draw.text(
            (8, y0 + 6),
            f"[{grp}] OLD (shared/unbalanced): C={old_it['concealment']:.3f} Margin={old_it['margin']:+.2f} CLIP={[round(v,1) for v in old_it['clip_diag']]}",
            fill=(248, 113, 113),
            font=font,
        )
        draw.text(
            (8, y0 + 24),
            f"[{grp}] NEW (disjoint+norm+sched): C={new_it['concealment']:.3f} Margin={new_it['margin']:+.2f} CLIP={[round(v,1) for v in new_it['clip_diag']]}",
            fill=(74, 222, 128),
            font=font,
        )
        sheet.paste(old_it["canon"], (0, y0 + pad_top))
        sheet.paste(old_it["view1"], (tile, y0 + pad_top))
        sheet.paste(new_it["canon"], (tile * 2, y0 + pad_top))
        sheet.paste(new_it["view1"], (tile * 3, y0 + pad_top))

    sheet.save(out_path)


def main() -> None:
    models_root = Path("~/models").expanduser()
    out_dir = ROOT / "outputs" / "iter3_ablation"
    out_dir.mkdir(parents=True, exist_ok=True)

    all_prompts = [p for row in PAIRS for p in row["prompts"]]
    prompt_embeds = encode_prompts_cpu(all_prompts, models_root / "t5-xxl")

    cands_256_all: List[Dict[str, Any]] = []
    for mode_flag in (False, True):
        sub = [
            {
                "name": p["name"],
                "prompts": p["prompts"],
                "transform": p["transform"],
                "seeds": SEEDS,
            }
            for p in PAIRS
            if p["norm_balance"] == mode_flag
        ]
        c64 = run_stage1_pixel_anagrams(
            tasks=sub,
            prompt_embeds=prompt_embeds,
            if_i_dir=models_root / "if-i-xl",
            device="cuda",
            num_steps=50,
            guidance_scale=10.0,
            norm_balance=mode_flag,
            time_schedule=mode_flag,
        )
        c256 = run_stage2_multiview_sr(
            candidates_64=c64,
            prompt_embeds=prompt_embeds,
            if_ii_dir=models_root / "if-ii-m",
            device="cuda",
            num_steps=50,
            guidance_scale=4.0,
            noise_level=250,
            norm_balance=mode_flag,
        )
        cands_256_all.extend(c256)

    scorer = CLIPScorer(device="cuda")
    results: List[Dict[str, Any]] = []
    segments: List[Dict[str, Any]] = []

    for row in PAIRS:
        group = [c for c in cands_256_all if c["task_name"] == row["name"]]
        best_item, best_m, best_tot = None, None, -1e9
        for item in group:
            mat = scorer.score_matrix([item["canonical_pil"], item["view1_pil"]], row["prompts"])
            m = scorer.anagram_selection_score(mat)
            if m["total"] > best_tot:
                best_tot = m["total"]
                best_item = item
                best_m = m
        assert best_item is not None and best_m is not None
        canon_path = out_dir / f"{row['name']}_canonical.png"
        v1_path = out_dir / f"{row['name']}_view1.png"
        best_item["canonical_pil"].save(canon_path)
        best_item["view1_pil"].save(v1_path)

        results.append(
            {
                "group": row["group"],
                "variant": row["variant"],
                "name": row["name"],
                "transform": row["transform"],
                "best_seed": best_item["seed"],
                "clip_diag": [round(v, 2) for v in best_m["diag"]],
                "concealment": round(best_m["concealment"], 4),
                "margin": round(best_m["margin"], 2),
                "confusion_matrix": best_m["matrix"],
                "canon": best_item["canonical_pil"],
                "view1": best_item["view1_pil"],
            }
        )
        if row["variant"] == "new":
            tr = row["transform"]
            strength = math.pi if tr == "inner_circle" else HYBRID_VIEW_SIGMA_256
            segments.append(
                {
                    "type": "warp",
                    "title": f"Iter 3 Optimized ({tr}): {row['name']}",
                    "subtitle": f"互斥 Prompt + 范数平衡 + 时间步调度（C={best_m['concealment']:.3f}, Margin={best_m['margin']:+.2f}）",
                    "prompt_from": row["prompts"][0],
                    "prompt_to": row["prompts"][1],
                    "warp": tr,
                    "strength": strength,
                    "texture": f"iter3_ablation/{row['name']}_canonical.png",
                    "confusion_matrix": best_m["matrix"],
                    "concealment": round(best_m["concealment"], 4),
                    "margin": round(best_m["margin"], 2),
                }
            )
        print(
            f"[Iter3 Ablation] {row['name']} ({row['variant']}) seed={best_item['seed']} "
            f"CLIP={[round(v,1) for v in best_m['diag']]} C={best_m['concealment']:.3f} Margin={best_m['margin']:+.2f}",
            flush=True,
        )

    _make_ablation_sheet(results, out_dir / "ablation_iter3.png")

    # Test Lab color transfer on checkerboard_greenhouse stage_6 -> stage_5
    cg_dir = ROOT / "outputs" / "stories" / "checkerboard_greenhouse"
    color_transfer_info = None
    if (cg_dir / "stage_5.png").exists() and (cg_dir / "stage_6.png").exists():
        ref_im = Image.open(cg_dir / "stage_5.png").convert("RGB")
        src_im = Image.open(cg_dir / "stage_6.png").convert("RGB")
        matched_im = reinhard_lab_transfer(src_im, ref_im, alpha=0.45)
        matched_im.save(out_dir / "color_transfer_stage6_matched.png")
        color_transfer_info = "Saved color_transfer_stage6_matched.png (alpha=0.45)"

    manifest_path = out_dir / "manifest.json"
    manifest = {
        "id": "iter3_ablation",
        "title": "Iteration 3 Optimized Showcase: Disjoint Prompts + Norm-Balanced Scheduling",
        "segments": segments,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    depth_est = DepthEstimator(model_dir=str(models_root / "depth-anything-v2-small"), device="cuda")
    inject_depth_into_manifest(manifest_path, ROOT / "outputs", depth_est, out_size=512)
    depth_est.unload()

    json_summary = {
        "ablation": [
            {k: v for k, v in r.items() if k not in ("canon", "view1")} for r in results
        ],
        "color_transfer": color_transfer_info,
    }
    (out_dir / "ablation_iter3.json").write_text(
        json.dumps(json_summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print("[Iter3 Ablation] Completed.", flush=True)


if __name__ == "__main__":
    main()
