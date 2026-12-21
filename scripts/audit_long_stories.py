"""Quantitative audit of long (10-22 stage) DreamWarp stories for operator diversity, separation, realism, and UI scalability."""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.color_transfer import rgb_to_lab
from dreamwarp.scorer import CLIPScorer


def audit_story(story_dir: Path) -> Dict[str, Any]:
    manifest = json.loads((story_dir / "manifest.json").read_text(encoding="utf-8"))
    metrics = json.loads((story_dir / "metrics.json").read_text(encoding="utf-8"))
    segs = manifest.get("segments", [])
    n_stages = len(segs) + 1

    core_ops: List[str] = []
    margins: List[float] = []
    concealments: List[float] = []
    neon_ratios: List[float] = []
    penalties: List[float] = []

    for s in segs:
        if "confusion_matrix" in s:
            op = s.get("warp") or s.get("type")
            core_ops.append(op)
            margins.append(float(s.get("margin", 0.0)))
            concealments.append(float(s.get("concealment", 0.0)))
            neon_ratios.append(float(s.get("max_neon_ratio", 0.0)))
            penalties.append(float(s.get("realism_penalty", 0.0)))

    op_counts = Counter(core_ops)
    repeated_ops = {op: cnt for op, cnt in op_counts.items() if cnt > 1}

    # Measure Lab brightness/color jump across dual_portal bridges
    bridge_lab_jumps: List[float] = []
    for k in range(3, n_stages - 2, 3):
        p_l = story_dir / f"stage_{k - 1}.png"
        p_b = story_dir / f"stage_{k}.png"
        p_r = story_dir / f"stage_{k + 1}.png"
        if p_l.exists() and p_b.exists() and p_r.exists():
            l_mu = rgb_to_lab(np.asarray(Image.open(p_l).convert("RGB"))).mean(axis=(0, 1))
            b_mu = rgb_to_lab(np.asarray(Image.open(p_b).convert("RGB"))).mean(axis=(0, 1))
            r_mu = rgb_to_lab(np.asarray(Image.open(p_r).convert("RGB"))).mean(axis=(0, 1))
            mid_mu = 0.5 * (l_mu + r_mu)
            bridge_lab_jumps.append(round(float(np.linalg.norm(b_mu - mid_mu)), 2))

    # Measure actual HSV neon ratio on all stages
    stage_neons: List[float] = []
    for i in range(n_stages):
        sp = story_dir / f"stage_{i}.png"
        if sp.exists():
            with Image.open(sp) as im:
                stage_neons.append(round(CLIPScorer.hsv_neon_ratio(im), 4))

    return {
        "id": story_dir.name,
        "title": manifest.get("title", ""),
        "stages": n_stages,
        "segments": len(segs),
        "core_ops": core_ops,
        "unique_ops": len(op_counts),
        "repeated_ops": repeated_ops,
        "min_margin": round(min(margins), 2) if margins else 0.0,
        "neg_margin_count": sum(1 for m in margins if m < 0),
        "min_concealment": round(min(concealments), 3) if concealments else 0.0,
        "max_core_neon": round(max(neon_ratios), 4) if neon_ratios else 0.0,
        "max_stage_neon": max(stage_neons) if stage_neons else 0.0,
        "max_bridge_lab_jump": max(bridge_lab_jumps) if bridge_lab_jumps else 0.0,
        "avg_bridge_lab_jump": round(float(np.mean(bridge_lab_jumps)), 2) if bridge_lab_jumps else 0.0,
        "min_stage_clip": round(min(metrics.get("stage_scores", [0.0])), 2),
        "avg_stage_clip": round(float(np.mean(metrics.get("stage_scores", [0.0]))), 2),
    }


def main() -> None:
    stories_root = ROOT / "outputs" / "stories"
    targets = [
        "clockwork_odyssey_22",
        "four_seasons_scroll_22",
        "custom_b02a0f",
        "encanto_living_tiles",
        "finding_nemo_escape",
        "toy_story_paper_plane",
    ]
    reports = [audit_story(stories_root / sid) for sid in targets if (stories_root / sid).exists()]
    out_dir = ROOT / "outputs" / "audit_long22"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "audit_summary.json").write_text(json.dumps(reports, indent=2, ensure_ascii=False), encoding="utf-8")

    for r in reports:
        print(
            f"[{r['id']}] stages={r['stages']} unique_ops={r['unique_ops']}/{len(r['core_ops'])} "
            f"repeated={r['repeated_ops']} min_Margin={r['min_margin']} neg_M={r['neg_margin_count']} "
            f"min_C={r['min_concealment']} max_neon={r['max_stage_neon']:.3f} "
            f"bridge_Lab_jump(avg/max)={r['avg_bridge_lab_jump']}/{r['max_bridge_lab_jump']} "
            f"CLIP(min/avg)={r['min_stage_clip']}/{r['avg_stage_clip']}"
        )


if __name__ == "__main__":
    main()
