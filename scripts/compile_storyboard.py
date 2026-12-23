"""Cluster GPU compilation entrypoint for an arbitrary validated storyboard.json."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.compiler import DreamCompiler  # noqa: E402
from dreamwarp.director import StoryDirector  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile a single storyboard.json on GPU.")
    parser.add_argument("--storyboard", required=True, help="Path to storyboard.json")
    parser.add_argument("--outputs", default=str(ROOT / "outputs"), help="Outputs root directory")
    parser.add_argument("--if-seeds", nargs="+", type=int, default=[101, 202, 303, 404, 505, 606])
    parser.add_argument("--sdxl-seeds", nargs="+", type=int, default=[701, 702])
    args = parser.parse_args()

    sb_path = Path(args.storyboard)
    sb = json.loads(sb_path.read_text(encoding="utf-8"))
    StoryDirector.validate_storyboard(sb)

    compiler = DreamCompiler()
    summaries = compiler.compile_batch(
        storyboards=[sb],
        outputs_root=Path(args.outputs),
        if_seeds=args.if_seeds,
        sdxl_seeds=args.sdxl_seeds,
        t5_cache_name=f"{sb['id']}_t5_embeds.pt",
    )
    print(json.dumps(summaries, indent=2, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
