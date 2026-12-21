"""Compile specified v6 storyboards in one DreamCompiler session on GPU."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.compiler import DreamCompiler


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile v6 storyboards with DreamCompiler.")
    parser.add_argument("--storyboards", nargs="+", required=True, help="Paths to storyboard JSON files.")
    parser.add_argument("--t5-cache", default="v6_color_invert_t5_embeds.pt")
    args = parser.parse_args()

    sbs = [json.loads(Path(p).read_text(encoding="utf-8")) for p in args.storyboards]
    outputs_root = ROOT / "outputs"
    compiler = DreamCompiler(models_root="~/models", device="cuda")
    summaries = compiler.compile_batch(
        storyboards=sbs,
        outputs_root=outputs_root,
        if_seeds=(101, 202, 303, 404),
        sdxl_seeds=(701, 702),
        t5_cache_name=args.t5_cache,
        enable_pixel_sr=True,
        enable_depth=True,
        enable_color_transfer=True,
        enable_op_tournament=True,
        stage2_top_k=2,
    )
    print(json.dumps(summaries, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
