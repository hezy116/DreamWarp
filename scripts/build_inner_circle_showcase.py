"""Generate 4 high-contrast 1024x1024 inner_circle candidate pairs on GPU."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.compiler import DreamCompiler  # noqa: E402


def _make_storyboards() -> List[Dict[str, Any]]:
    return [
        {
            "id": "ic_lighthouse_balloon",
            "title": "灯塔与热气球",
            "style": "storybook_illustration",
            "theme": "default",
            "skip_palette_anchor": True,
            "stages": [
                {
                    "label": "S0 红白灯塔",
                    "subtitle": "圆窗中央矗立着红白相间的海岸灯塔与碧蓝海浪",
                    "prompt": (
                        "a crisp storybook illustration inside a circular brass ship porthole frame showing "
                        "a bold red-and-white striped coastal lighthouse standing on a dark cliff above turquoise sea waves "
                        "under bright sunlit sky, clean clear silhouette"
                    ),
                },
                {
                    "label": "S1 彩色热气球",
                    "subtitle": "旋转内圆后，灯塔化作飘浮在云海中的金红条纹热气球",
                    "prompt": (
                        "a crisp storybook illustration inside a circular brass ship porthole frame showing "
                        "a bold red-and-gold striped hot air balloon floating high among fluffy white clouds above distant blue mountains, "
                        "clean clear silhouette"
                    ),
                },
            ],
            "transitions": [{"type": "inner_circle", "lock_op": True}],
        },
        {
            "id": "ic_owl_rose",
            "title": "雪鸮与红玫瑰",
            "style": "oil_painting",
            "theme": "default",
            "skip_palette_anchor": True,
            "stages": [
                {
                    "label": "S0 星夜雪鸮",
                    "subtitle": "金色圆环内，一只雪白猫头鹰停驻在星夜松枝上",
                    "prompt": (
                        "a crisp classical storybook painting inside an ornate circular golden wreath frame showing "
                        "a snow-white barn owl with big bright amber eyes perched upright on a dark pine branch under starry indigo night sky, "
                        "centered subject, sharp contrast"
                    ),
                },
                {
                    "label": "S1 玻璃红玫瑰",
                    "subtitle": "内圆旋转半周，雪鸮化作晶莹玻璃罩中盛放的红玫瑰",
                    "prompt": (
                        "a crisp classical storybook painting inside an ornate circular golden wreath frame showing "
                        "a large blooming crimson red rose with emerald green leaves inside a glowing crystal glass cloche dome "
                        "against deep midnight blue background, centered subject"
                    ),
                },
            ],
            "transitions": [{"type": "inner_circle", "lock_op": True}],
        },
        {
            "id": "ic_sailboat_castle",
            "title": "白帆船与云巅城堡",
            "style": "watercolor_storybook",
            "theme": "default",
            "skip_palette_anchor": True,
            "stages": [
                {
                    "label": "S0 碧海白帆船",
                    "subtitle": "深蓝星环中央，一艘高扬白帆的木船破浪前行",
                    "prompt": (
                        "a luminous watercolor storybook illustration inside a circular gold-and-navy celestial ring showing "
                        "a classic wooden sailing ship with tall white sails gliding across bright turquoise ocean waves, "
                        "clear centered silhouette"
                    ),
                },
                {
                    "label": "S1 雪峰月下城堡",
                    "subtitle": "内圆倒转，白帆船化作新月下雪峰之巅的尖塔城堡",
                    "prompt": (
                        "a luminous watercolor storybook illustration inside a circular gold-and-navy celestial ring showing "
                        "a fairytale castle with tall glowing spires perched atop a snowy blue mountain under a golden crescent moon, "
                        "clear centered silhouette"
                    ),
                },
            ],
            "transitions": [{"type": "inner_circle", "lock_op": True}],
        },
        {
            "id": "ic_monument_pagoda_crane",
            "title": "珊瑚宝塔与纸鹤新月",
            "style": "monument_valley",
            "theme": "monument",
            "skip_palette_anchor": True,
            "stages": [
                {
                    "label": "S0 珊瑚宝塔",
                    "subtitle": "石拱圆窗内，珊瑚红几何宝塔矗立在淡紫水面之上",
                    "prompt": (
                        "a minimalist Monument Valley pastel isometric illustration inside a circular stone archway medallion showing "
                        "a coral-red geometric pagoda tower with turquoise steps rising above calm lavender water, "
                        "clean matte shapes"
                    ),
                },
                {
                    "label": "S1 纸鹤与金月",
                    "subtitle": "转动石盘，宝塔化作掠过深蓝夜空的白纸鹤与弯月",
                    "prompt": (
                        "a minimalist Monument Valley pastel isometric illustration inside a circular stone archway medallion showing "
                        "a soaring white origami paper crane gliding beneath a glowing golden crescent moon over deep indigo clouds, "
                        "clean matte shapes"
                    ),
                },
            ],
            "transitions": [{"type": "inner_circle", "lock_op": True}],
        },
    ]


def _save_sheet(summaries: List[Dict[str, Any]], out_root: Path) -> None:
    tile_w, tile_h = 440, 440
    header_h = 54
    pad = 16
    cols = 2
    rows = len(summaries)
    sheet = Image.new("RGB", (cols * tile_w + (cols + 1) * pad, rows * (tile_h + header_h) + pad), (12, 11, 18))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for r, s in enumerate(summaries):
        sid = s["id"]
        sdir = out_root / "stories" / sid
        img0 = Image.open(sdir / "stage_0.png").convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        img1 = Image.open(sdir / "stage_1.png").convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        y0 = pad + r * (tile_h + header_h)
        sc = s.get("stage_scores", [0.0, 0.0])
        title_line = f"{sid} | CLIP={sc[0]:.1f}, {sc[1]:.1f}"
        draw.text((pad, y0 + 8), title_line, fill=(244, 223, 180), font=font)
        draw.text((pad, y0 + 28), "0 deg (stage_0)", fill=(160, 210, 255), font=font)
        draw.text((pad * 2 + tile_w, y0 + 28), "180 deg inner_circle (stage_1)", fill=(160, 255, 200), font=font)
        sheet.paste(img0, (pad, y0 + header_h))
        sheet.paste(img1, (pad * 2 + tile_w, y0 + header_h))

    sheet_path = out_root / "inner_circle_candidates_sheet.png"
    sheet.save(sheet_path)
    print(f"[Sheet] Saved contact sheet -> {sheet_path}", flush=True)


def main() -> None:
    out_root = ROOT / "outputs" / "inner_circle_candidates"
    out_root.mkdir(parents=True, exist_ok=True)
    storyboards = _make_storyboards()

    compiler = DreamCompiler()
    summaries = compiler.compile_batch(
        storyboards=storyboards,
        outputs_root=out_root,
        if_seeds=[101, 202, 303, 404, 505, 606, 707, 808],
        sdxl_seeds=[701, 702],
        t5_cache_name="inner_circle_showcase_t5.pt",
        enable_pixel_sr=True,
        enable_depth=True,
        enable_color_transfer=False,
        enable_op_tournament=True,
        enable_sdxl_domain_refine=True,
        stage2_top_k=3,
    )
    _save_sheet(summaries, out_root)
    (out_root / "summaries.json").write_text(
        json.dumps(summaries, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(summaries, indent=2, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
