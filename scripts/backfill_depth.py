"""Fast CPU/GPU depth backfill for stories missing 2.5D depth maps."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.depth import DepthEstimator, inject_depth_into_manifest  # noqa: E402


def main() -> None:
    outputs_root = ROOT / "outputs"
    est = DepthEstimator(model_dir="~/models/depth-anything-v2-small", device="cpu")
    targets = [
        outputs_root / "stories" / "checkerboard_greenhouse" / "manifest.json",
        outputs_root / "stories" / "shattered_cat" / "manifest.json",
        outputs_root / "stories" / "frost_and_fire" / "manifest.json",
    ]
    for mpath in targets:
        if mpath.exists():
            created = inject_depth_into_manifest(mpath, outputs_root, est, out_size=512)
            print(f"[BackfillDepth] {mpath.parent.name}: generated {len(created)} depth maps", flush=True)
    est.unload()


if __name__ == "__main__":
    main()
