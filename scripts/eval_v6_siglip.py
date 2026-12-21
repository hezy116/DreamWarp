"""Evaluate Baseline, Plan A, Plan B, and White Snake uniformly with SigLIP semantic + realism metrics."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.scorer import CLIPScorer


def eval_story(scorer: CLIPScorer, story_dir: Path, core_idx: int = 4) -> Dict[str, Any]:
    sb = json.loads((story_dir / "storyboard.json").read_text(encoding="utf-8"))
    manifest = json.loads((story_dir / "manifest.json").read_text(encoding="utf-8"))
    p0 = sb["stages"][core_idx]["prompt"]
    p1 = sb["stages"][core_idx + 1]["prompt"]
    s4 = Image.open(story_dir / f"stage_{core_idx}.png").convert("RGB")
    s5 = Image.open(story_dir / f"stage_{core_idx + 1}.png").convert("RGB")
    s6 = Image.open(story_dir / f"stage_{core_idx + 2}.png").convert("RGB")

    sim = scorer.score_matrix([s4, s5], [p0, p1])
    real_45 = scorer.score_realism([s4, s5])
    real_6 = scorer.score_realism([s6])[0]
    m_core = scorer.anagram_selection_score(sim, realism_reports=real_45)
    s6_sem = scorer.score_pairs([s6], [sb["stages"][core_idx + 2]["prompt"]])[0]

    seg = manifest["segments"][core_idx]
    op_used = seg.get("warp") or seg.get("type")
    return {
        "id": sb["id"],
        "title": sb["title"],
        "op_used": op_used,
        "core_siglip_diag": [round(x, 2) for x in m_core["diag"]],
        "core_concealment": round(m_core["concealment"], 4),
        "core_margin": round(m_core["margin"], 2),
        "core_realism_penalty": round(m_core["realism_penalty"], 3),
        "core_max_neon_ratio": round(m_core["max_neon_ratio"], 4),
        "core_min_anchor_gap": round(m_core["min_anchor_gap"], 2),
        "s4_realism": real_45[0],
        "s5_realism": real_45[1],
        "s6_realism": real_6,
        "s6_semantic_score": round(s6_sem, 2),
    }


def main() -> None:
    stories_root = ROOT / "outputs" / "stories"
    targets = [
        "golden_millet_dream",
        "golden_millet_dream_planA",
        "golden_millet_dream_planB",
        "white_snake_west_lake",
    ]
    scorer = CLIPScorer(device="cuda")
    results: Dict[str, Any] = {}
    for sid in targets:
        sdir = stories_root / sid
        if sdir.exists():
            results[sid] = eval_story(scorer, sdir, core_idx=4)
    scorer.unload()

    out_dir = ROOT / "outputs" / "ablation_color_invert"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "cluster_siglip_metrics.json"
    out_file.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved {out_file}")
    print(json.dumps(results, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
