"""Generate 6 SDXL dual-portal optical bridges + Depth Anything V2 maps for Little Prince 56 Odyssey."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Dict, List

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.depth import DepthEstimator  # noqa: E402
from dreamwarp.sdxl_zoom import SDXLInfiniteZoom  # noqa: E402

BRIDGE_SPECS: List[Dict[str, object]] = [
    {
        "name": "bridge_p1_p2",
        "left": "lp56_p1_b612_orbit/stage_9.png",
        "right": "lp56_p2_asteroids_west/stage_0.png",
        "seed": 701,
        "prompt": (
            "Monument Valley isometric pastel geometric stone bridge over twilight lavender clouds "
            "linking an asteroid archipelago archway on the left to a tiny revolving lamplighter planetoid on the right, "
            "clean flat-shaded architectural planes, soft golden rim light, zero text"
        ),
    },
    {
        "name": "bridge_p2_p3",
        "left": "lp56_p2_asteroids_west/stage_12.png",
        "right": "lp56_p3_earth_desert_roses/stage_0.png",
        "seed": 702,
        "prompt": (
            "Monument Valley isometric pastel geometric star-gate terrace bridging a celestial astrolabe library on the left "
            "to warm Sahara desert sand dunes and a turquoise biplane wing on the right, clean flat-shaded planes, zero text"
        ),
    },
    {
        "name": "bridge_p3_p4",
        "left": "lp56_p3_earth_desert_roses/stage_9.png",
        "right": "lp56_p4_peaks_train_well/stage_0.png",
        "seed": 703,
        "prompt": (
            "Monument Valley isometric pastel geometric staircase ridge transitioning from sunlit golden wheatfield terraces on the left "
            "to crystalline icy alpine mountain spires on the right, serene pastel gradients, clean minimalist geometry, zero text"
        ),
    },
    {
        "name": "bridge_p4_end4",
        "left": "lp56_p4_peaks_train_well/stage_9.png",
        "right": "lp56_p5_b612_returns/stage_0.png",
        "seed": 704,
        "prompt": (
            "Monument Valley isometric pastel starry stone colonnade connecting a glowing desert starlight wall on the left "
            "to a frost-kissed B612 asteroid terrace and glass dome on the right, clean pastel geometry, zero text"
        ),
    },
    {
        "name": "bridge_p4_end5",
        "left": "lp56_p4_peaks_train_well/stage_9.png",
        "right": "lp56_p5_b612_returns/stage_3.png",
        "seed": 705,
        "prompt": (
            "Monument Valley isometric pastel dawn archway linking a golden starlight stone wall on the left "
            "to a warm coral-pink blooming rose conservatory terrace on the right, luminous morning mist, clean geometry, zero text"
        ),
    },
    {
        "name": "bridge_p4_end6",
        "left": "lp56_p4_peaks_train_well/stage_9.png",
        "right": "lp56_p5_b612_returns/stage_6.png",
        "seed": 706,
        "prompt": (
            "Monument Valley isometric pastel twin-star sky bridge uniting a golden starlight desert wall on the left "
            "with a deep indigo Sahara night courtyard under five hundred golden star bells on the right, clean geometry, zero text"
        ),
    },
]


def main() -> None:
    stories_dir = ROOT / "outputs" / "stories"
    out_dir = stories_dir / "lp56_bridges"
    out_dir.mkdir(parents=True, exist_ok=True)

    models_dir = Path.home() / "models"
    zoomer = SDXLInfiniteZoom(model_dir=models_dir / "sdxl-inpaint")

    generated_paths: List[Path] = []
    for spec in BRIDGE_SPECS:
        name = str(spec["name"])
        left_p = stories_dir / str(spec["left"])
        right_p = stories_dir / str(spec["right"])
        out_p = out_dir / f"{name}.png"
        with Image.open(left_p) as li, Image.open(right_p) as ri:
            bridge_img = zoomer.dual_portal_outpaint(
                li.convert("RGB"),
                ri.convert("RGB"),
                prompt=str(spec["prompt"]),
                scale=2.4,
                left_center=(0.28, 0.5),
                right_center=(0.72, 0.5),
                seed=int(spec["seed"]),
                target_size=(1024, 1024),
            )
        bridge_img.save(out_p)
        generated_paths.append(out_p)
        print(f"[Bridge SDXL] Saved {out_p}")

    zoomer.unload()

    depth_est = DepthEstimator(model_dir=models_dir / "depth-anything-v2-small")
    for p in generated_paths:
        with Image.open(p) as im:
            d_img = depth_est.estimate(im.convert("RGB"), out_size=512)
        d_out = p.with_name(f"{p.stem}_depth.png")
        d_img.save(d_out)
        print(f"[Bridge Depth] Saved {d_out}")
    depth_est.unload()

    # Compose 3x2 contact sheet for visual verification
    cell = 384
    sheet = Image.new("RGB", (cell * 3, cell * 2), (14, 16, 24))
    for idx, p in enumerate(generated_paths):
        r, c = divmod(idx, 3)
        with Image.open(p) as im:
            sheet.paste(im.convert("RGB").resize((cell, cell), Image.Resampling.LANCZOS), (c * cell, r * cell))
    sheet.save(out_dir / "contact_sheet.png")
    print(f"[Bridge Done] Saved contact_sheet.png ({len(generated_paths)} bridges)")


if __name__ == "__main__":
    main()
