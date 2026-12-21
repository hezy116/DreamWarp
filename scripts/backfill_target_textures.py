"""Backfill target_texture / target_depth_texture & verify pixel parity on all indexed manifests."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.compiler import verify_core_transition_parity


def main() -> None:
    outputs_root = ROOT / "outputs"
    idx = json.loads((outputs_root / "index.json").read_text(encoding="utf-8"))

    updated_manifests = 0
    verified_cores = 0
    max_mae = 0.0

    for demo in idx["demos"]:
        m_path = outputs_root / demo["manifest"]
        manifest = json.loads(m_path.read_text(encoding="utf-8"))
        segs = manifest.get("segments", [])
        changed = False

        for i, seg in enumerate(segs):
            t_type = seg.get("type")
            if t_type not in ("warp", "jigsaw", "quad_swap"):
                continue
            src_rel = seg.get("texture")
            if not src_rel:
                continue

            op = seg.get("warp") if t_type == "warp" else t_type
            tgt_rel = None
            if i + 1 < len(segs):
                nxt = segs[i + 1]
                if nxt.get("type") == "zoom_out" and nxt.get("inner_texture"):
                    tgt_rel = nxt["inner_texture"]
                elif nxt.get("type") == "zoom_in" and nxt.get("outer_texture"):
                    tgt_rel = nxt["outer_texture"]

            if tgt_rel is None:
                src_p = Path(src_rel)
                if src_p.stem.startswith("stage_") and src_p.stem[6:].isdigit():
                    nxt_idx = int(src_p.stem[6:]) + 1
                    cand = (src_p.parent / f"stage_{nxt_idx}{src_p.suffix}").as_posix()
                    if (outputs_root / cand).exists():
                        tgt_rel = cand

            if not tgt_rel or not (outputs_root / tgt_rel).exists():
                continue

            with Image.open(outputs_root / src_rel) as im0, Image.open(outputs_root / tgt_rel) as im1:
                mae, mx = verify_core_transition_parity(im0, im1, op, max_mae=1.5)
            verified_cores += 1
            max_mae = max(max_mae, mae)

            if seg.get("target_texture") != tgt_rel:
                seg["target_texture"] = tgt_rel
                changed = True

            tgt_p = Path(tgt_rel)
            depth_cand = (tgt_p.parent / f"{tgt_p.stem}_depth.png").as_posix()
            if (outputs_root / depth_cand).exists() and seg.get("target_depth_texture") != depth_cand:
                seg["target_depth_texture"] = depth_cand
                changed = True

            print(f"[BACKFILL OK] {demo['id']} seg{i} ({op}) -> {tgt_rel} (MAE={mae:.3f}/255, Max={mx:.1f}/255)")

        if changed:
            m_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            updated_manifests += 1

    print(
        f"SUMMARY: verified_cores={verified_cores}, updated_manifests={updated_manifests}, "
        f"max_mae={max_mae:.3f}/255"
    )


if __name__ == "__main__":
    main()
