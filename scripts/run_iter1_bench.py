"""Iteration 1 GPU Benchmark: inner_circle, concentric_rings, hybrid + Concealment audit."""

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

from dreamwarp.if_anagrams import (  # noqa: E402
    HYBRID_VIEW_SIGMA_256,
    encode_prompts_cpu,
    run_stage1_pixel_anagrams,
    run_stage2_multiview_sr,
)
from dreamwarp.scorer import CLIPScorer  # noqa: E402


TASKS: List[Dict[str, Any]] = [
    {
        "name": "dial_cabin_owl",
        "title": "1. Inner-Circle Dial: Autumn Cabin -> Perched Owl (R=0.42, 180 deg)",
        "subtitle": "内圆机关转盘：外框秋林纹丝不动，中心圆盘旋转 180° 后木屋化作猫头鹰",
        "transform": "inner_circle",
        "labels": ["Mountain Cabin (Direct)", "Perched Owl (Inner Circle 180)"],
        "prompts": [
            "a cozy oil painting of a mountain cabin in autumn woods",
            "an oil painting of a majestic owl perched in autumn woods",
        ],
        "seeds": [101, 202, 303, 404, 505, 606],
    },
    {
        "name": "rings_ship_captain",
        "title": "2. Concentric Vault Lock: Sailing Ship -> Sea Captain (3-Zone Spin)",
        "subtitle": "同心圆环密码锁：内盘逆转 180°、中环顺转 90°、外浪不动，帆船重组为老船长",
        "transform": "concentric_rings",
        "labels": ["Sailing Ship (Direct)", "Sea Captain (Concentric Rings)"],
        "prompts": [
            "a vintage oil painting of a tall sailing ship on stormy ocean waves",
            "a vintage oil painting of a bearded old sea captain surrounded by stormy ocean waves",
        ],
        "seeds": [101, 202, 303, 404, 505, 606],
    },
    {
        "name": "hybrid_waterfall_skull",
        "title": "3. Hybrid Frequency: Forest Waterfall (Near) -> Glowing Skull (Far)",
        "subtitle": "频域混合错觉（像素零移动）：近看是绿林瀑布细节，退远或虚焦直接浮现发光骷髅",
        "transform": "hybrid",
        "labels": ["Forest Waterfall (High-Freq Near)", "Glowing Skull (Low-Freq Far)"],
        "prompts": [
            "a richly detailed oil painting of a lush green forest waterfall with rocks and foliage",
            "a dramatic high-contrast painting of a glowing white human skull on a dark background",
        ],
        "seeds": [101, 202, 303, 404, 505, 606],
    },
    {
        "name": "hybrid_flowers_lion",
        "title": "4. Hybrid Frequency: Garden Flowers (Near) -> Golden Lion (Far)",
        "subtitle": "频域混合错觉（像素零移动）：近看是繁花绿叶，退远或高斯低通后化作怒吼金狮",
        "transform": "hybrid",
        "labels": ["Garden Flowers (High-Freq Near)", "Golden Lion (Low-Freq Far)"],
        "prompts": [
            "a finely detailed botanical oil painting of colorful garden flowers and dense green leaves",
            "a bold high-contrast portrait painting of a roaring golden lion face",
        ],
        "seeds": [101, 202, 303, 404, 505, 606],
    },
]


def _make_contact_sheet(rows: List[Dict[str, Any]], out_path: Path) -> None:
    tile = 256
    pad_top = 48
    row_h = tile + pad_top
    w = tile * 2
    h = row_h * len(rows)
    sheet = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r_idx, row in enumerate(rows):
        y0 = r_idx * row_h
        m = row["metrics"]
        diag = m["diag"]
        draw.text(
            (8, y0 + 6),
            f"{row['name']} ({row['transform']}) seed={row['seed']} | C={m['concealment']:.3f} Margin={m['margin']:+.2f}",
            fill=(56, 189, 248),
            font=font,
        )
        draw.text(
            (8, y0 + 24),
            f"V0 CLIP={diag[0]:.1f} | V1 CLIP={diag[1]:.1f}",
            fill=(226, 232, 240),
            font=font,
        )
        sheet.paste(row["canon"].resize((tile, tile), Image.Resampling.LANCZOS), (0, y0 + pad_top))
        sheet.paste(row["view1"].resize((tile, tile), Image.Resampling.LANCZOS), (tile, y0 + pad_top))

    sheet.save(out_path)


def main() -> None:
    models_root = Path("~/models").expanduser()
    out_dir = ROOT / "outputs" / "iter1_showcase"
    out_dir.mkdir(parents=True, exist_ok=True)

    all_prompts: List[str] = []
    for t in TASKS:
        all_prompts.extend(t["prompts"])

    cache_path = ROOT / "cache" / "iter1_t5_embeds.pt"
    import torch

    if cache_path.exists():
        cached = torch.load(cache_path, map_location="cpu", weights_only=True)
        if "" in cached and all(p in cached for p in all_prompts):
            prompt_embeds = cached
            print(f"[Iter1] Loaded cached T5 embeddings from {cache_path}", flush=True)
        else:
            prompt_embeds = encode_prompts_cpu(all_prompts, models_root / "t5-xxl")
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            torch.save(prompt_embeds, cache_path)
    else:
        prompt_embeds = encode_prompts_cpu(all_prompts, models_root / "t5-xxl")
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        torch.save(prompt_embeds, cache_path)

    cands_64 = run_stage1_pixel_anagrams(
        tasks=TASKS,
        prompt_embeds=prompt_embeds,
        if_i_dir=models_root / "if-i-xl",
        device="cuda",
        num_steps=50,
        guidance_scale=10.0,
    )
    cands_256 = run_stage2_multiview_sr(
        candidates_64=cands_64,
        prompt_embeds=prompt_embeds,
        if_ii_dir=models_root / "if-ii-m",
        device="cuda",
        num_steps=50,
        guidance_scale=4.0,
        noise_level=250,
    )

    scorer = CLIPScorer(device="cuda")
    segments: List[Dict[str, Any]] = []
    sheet_rows: List[Dict[str, Any]] = []
    summary_items: List[Dict[str, Any]] = []

    for task in TASKS:
        tname = task["name"]
        group = [c for c in cands_256 if c["task_name"] == tname]
        best_item, best_metrics, best_total = None, None, -1e9
        for item in group:
            sim_mat = scorer.score_matrix([item["canonical_pil"], item["view1_pil"]], task["prompts"])
            metrics = scorer.anagram_selection_score(sim_mat)
            if metrics["total"] > best_total:
                best_total = metrics["total"]
                best_item = item
                best_metrics = metrics
        assert best_item is not None and best_metrics is not None

        canon_name = f"{tname}_canonical.png"
        view1_name = f"{tname}_view1.png"
        best_item["canonical_pil"].save(out_dir / canon_name)
        best_item["view1_pil"].save(out_dir / view1_name)

        tr = task["transform"]
        strength = math.pi if tr == "inner_circle" else (HYBRID_VIEW_SIGMA_256 if tr == "hybrid" else 1.0)
        segments.append(
            {
                "type": "warp",
                "title": task["title"],
                "subtitle": task["subtitle"],
                "prompt_from": task["labels"][0],
                "prompt_to": task["labels"][1],
                "warp": tr,
                "strength": strength,
                "texture": f"iter1_showcase/{canon_name}",
                "confusion_matrix": best_metrics["matrix"],
                "concealment": round(best_metrics["concealment"], 4),
                "margin": round(best_metrics["margin"], 2),
                "clip_diag": [round(v, 2) for v in best_metrics["diag"]],
            }
        )
        sheet_rows.append(
            {
                "name": tname,
                "transform": tr,
                "seed": best_item["seed"],
                "metrics": best_metrics,
                "canon": best_item["canonical_pil"],
                "view1": best_item["view1_pil"],
            }
        )
        summary_items.append(
            {
                "name": tname,
                "transform": tr,
                "best_seed": best_item["seed"],
                "clip_diag": [round(v, 2) for v in best_metrics["diag"]],
                "concealment": round(best_metrics["concealment"], 4),
                "margin": round(best_metrics["margin"], 2),
                "confusion_matrix": best_metrics["matrix"],
            }
        )
        print(
            f"[Iter1] {tname} ({tr}) seed={best_item['seed']} CLIP={[round(v, 1) for v in best_metrics['diag']]} "
            f"C={best_metrics['concealment']:.3f} Margin={best_metrics['margin']:+.2f}",
            flush=True,
        )

    # Retroactive audit on old dream_odyssey wave core (stage_1 -> stage_2) if present
    wave_audit: Dict[str, Any] | None = None
    odyssey_dir = ROOT / "outputs" / "stories" / "dream_odyssey"
    s1_path = odyssey_dir / "stage_1.png"
    s2_path = odyssey_dir / "stage_2.png"
    sb_path = odyssey_dir / "storyboard.json"
    if s1_path.exists() and s2_path.exists() and sb_path.exists():
        sb = json.loads(sb_path.read_text(encoding="utf-8"))
        p1 = sb["stages"][1]["prompt"]
        p2 = sb["stages"][2]["prompt"]
        img1 = Image.open(s1_path).convert("RGB")
        img2 = Image.open(s2_path).convert("RGB")
        mat_wave = scorer.score_matrix([img1, img2], [p1, p2])
        m_wave = scorer.anagram_selection_score(mat_wave)
        wave_audit = {
            "source": "dream_odyssey core_1 (wave: Lighthouse -> Starry Whale)",
            "clip_diag": [round(v, 2) for v in m_wave["diag"]],
            "concealment": round(m_wave["concealment"], 4),
            "margin": round(m_wave["margin"], 2),
            "confusion_matrix": m_wave["matrix"],
        }
        print(
            f"[Audit Old Wave] CLIP={wave_audit['clip_diag']} "
            f"C={wave_audit['concealment']:.3f} Margin={wave_audit['margin']:+.2f}",
            flush=True,
        )

    _make_contact_sheet(sheet_rows, out_dir / "contact_sheet.png")

    manifest = {
        "id": "iter1_showcase",
        "title": "Iteration 1 Showcase: Inner-Circle Dial + Concentric Lock + Hybrid Frequency",
        "segments": segments,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    summary = {
        "tasks": summary_items,
        "old_wave_audit": wave_audit,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print("[Iter1] Saved manifest.json, summary.json, and contact_sheet.png.", flush=True)


if __name__ == "__main__":
    main()
