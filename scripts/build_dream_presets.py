"""Generate outputs/dream_presets.json (curated showcase presets for the AI Dream Workshop home page).

Each preset binds a poetic seed text + fixed style/length/aspect options to an already-rendered
story (prebuilt_story_id) and embeds its storyboard as an offline cache (L2/L3 fallback for static
GitHub Pages or when the LLM is unavailable).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent

ANAGRAM_OPS = {
    "rotate180", "rotate90", "flip_v", "color_invert", "luma_invert", "jigsaw", "quad_swap",
    "roll_x_half", "rgb_cycle", "transpose", "inner_circle", "concentric_rings", "hybrid",
}

PRESETS: List[Dict[str, Any]] = [
    {
        "id": "bookstore_monument",
        "chip": "🏛 雨夜旧书店 · 纪念碑谷",
        "label": "雨夜旧书店 · 纪念碑谷 7 幕",
        "seed_text": "雨夜里，我在一条地图上找不到的窄巷尽头推开了一家旧书店的门。戴老花镜的店主不收钱，只让我从书架上带走一样东西……",
        "style_preset": "monument_valley",
        "target_stages": 7,
        "aspect_ratio": "1:1",
        "tone": "治愈童话",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_shadow_bookstore_monument",
        "sb_slug": "shadow_bookstore_monument",
        "cover_emoji": "🏛",
    },
    {
        "id": "bookstore_oil",
        "chip": "🎨 雨夜旧书店 · 古典油画",
        "label": "雨夜旧书店 · 古典油画 7 幕",
        "seed_text": "雨夜里，我在一条地图上找不到的窄巷尽头推开了一家旧书店的门。戴老花镜的店主不收钱，只让我从书架上带走一样东西……",
        "style_preset": "oil_painting",
        "target_stages": 7,
        "aspect_ratio": "1:1",
        "tone": "古典诗意",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_shadow_bookstore_oil",
        "sb_slug": "shadow_bookstore_oil",
        "cover_emoji": "🎨",
    },
    {
        "id": "bookstore_ukiyoe",
        "chip": "🌊 雨夜旧书店 · 浮世绘",
        "label": "雨夜旧书店 · 浮世绘 7 幕",
        "seed_text": "雨夜里，我在一条地图上找不到的窄巷尽头推开了一家旧书店的门。戴老花镜的店主不收钱，只让我从书架上带走一样东西……",
        "style_preset": "ukiyo_e_woodblock",
        "target_stages": 7,
        "aspect_ratio": "1:1",
        "tone": "古典诗意",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_shadow_bookstore_ukiyoe",
        "sb_slug": "shadow_bookstore_ukiyoe",
        "cover_emoji": "🌊",
    },
    {
        "id": "bookstore_ink",
        "chip": "🖌 雨夜旧书店 · 东方水墨",
        "label": "雨夜旧书店 · 东方水墨 7 幕",
        "seed_text": "雨夜里，我在一条地图上找不到的窄巷尽头推开了一家旧书店的门。戴老花镜的店主不收钱，只让我从书架上带走一样东西……",
        "style_preset": "ink_wash_scroll",
        "target_stages": 7,
        "aspect_ratio": "1:1",
        "tone": "古典诗意",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_shadow_bookstore_ink",
        "sb_slug": "shadow_bookstore_ink",
        "cover_emoji": "🖌",
    },
    {
        "id": "floating_garden_watercolor",
        "chip": "🌻 浮空花房 · 水彩 16:9",
        "label": "浮空花房 · 治愈水彩 4 幕 16:9",
        "seed_text": "盛夏午后，我推开悬崖木屋通往山谷的雕花铁门，远处云海里飘着一座向日葵玻璃花房……",
        "style_preset": "watercolor_storybook",
        "target_stages": 4,
        "aspect_ratio": "16:9",
        "tone": "治愈童话",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_watercolor_floating_garden_16x9",
        "sb_slug": "watercolor_floating_garden_16x9",
        "cover_emoji": "🌻",
    },
    {
        "id": "kyoto_rain_ukiyoe",
        "chip": "🏮 雨夜京都 · 空中电车",
        "label": "雨夜京都 · 浮世绘 4 幕 4:3",
        "seed_text": "雨夜里我在积水的京都石板街撑伞等待，水面灯笼倒影竟倒转成驶向云端的空中电车站台……",
        "style_preset": "ukiyo_e_woodblock",
        "target_stages": 4,
        "aspect_ratio": "4:3",
        "tone": "悬疑梦境",
        "preferred_op": "rotate180",
        "prebuilt_story_id": "story_cyber_kyoto_rain_4x3",
        "sb_slug": "cyber_kyoto_rain_4x3",
        "cover_emoji": "🏮",
    },
    {
        "id": "cloud_archipelago_monument",
        "chip": "🏛 云端群岛 · 16:9 纪念碑谷",
        "label": "云海群岛 · 纪念碑谷 4 幕 16:9",
        "seed_text": "宽阔的粉彩等轴测云海之上，石桥回廊的四块几何露台突然滑移重组，拼成通往孤岛灯塔的浮空阶梯……",
        "style_preset": "monument_valley",
        "target_stages": 4,
        "aspect_ratio": "16:9",
        "tone": "治愈童话",
        "preferred_op": "quad_swap",
        "prebuilt_story_id": "story_monument_cloud_archipelago_16x9",
        "sb_slug": "monument_cloud_archipelago_16x9",
        "cover_emoji": "🏛",
    },
    {
        "id": "ink_scroll_epic_22",
        "chip": "🖌 山海长卷 · 22 幕史诗",
        "label": "山海长卷 · 长梦 22 幕",
        "seed_text": "画师执青玉毛笔与朱砂印章立于山水画卷前。卷轴横移展开千里青绿山河，水面倒影翻转浮现云中仙阁……",
        "style_preset": "ink_wash_scroll",
        "target_stages": 22,
        "aspect_ratio": "1:1",
        "tone": "史诗奇幻",
        "preferred_op": "auto",
        "prebuilt_story_id": "story_ink_scroll_nine_realms_22",
        "sb_slug": "ink_scroll_nine_realms_22",
        "cover_emoji": "🖌",
    },
]


def build_cached_story(sb: Dict[str, Any], preset: Dict[str, Any]) -> Dict[str, Any]:
    stages = sb.get("stages") or []
    beats = []
    for st in stages[:4]:
        beats.append(str(st.get("action_beat") or st.get("subtitle") or st.get("label") or "").strip())
    motifs = sb.get("causal_props") or []
    twist = "auto"
    for tr in sb.get("transitions") or []:
        t = str(tr.get("type") or "")
        if t in ANAGRAM_OPS:
            twist = t
            break
    return {
        "title": sb.get("title") or preset["label"],
        "story": sb.get("story_input") or preset["seed_text"],
        "logline": (stages[0].get("subtitle") if stages else "") or "",
        "beats": [b for b in beats if b],
        "motifs": list(motifs)[:6],
        "twist_op_hint": twist,
        "seed_text": preset["seed_text"],
        "style_preset": preset["style_preset"],
        "target_stages": preset["target_stages"],
        "tone": preset["tone"],
        "preferred_op": preset["preferred_op"],
        "cached": True,
    }


def main() -> None:
    out_presets = []
    for preset in PRESETS:
        sb_path = ROOT / "outputs" / "stories" / preset["sb_slug"] / "storyboard.json"
        if not sb_path.exists():
            raise FileNotFoundError(f"Missing storyboard for preset {preset['id']}: {sb_path}")
        sb = json.loads(sb_path.read_text(encoding="utf-8"))
        entry = {k: v for k, v in preset.items() if k != "sb_slug"}
        entry["cached_story"] = build_cached_story(sb, preset)
        entry["cached_storyboard"] = sb
        out_presets.append(entry)
    out = {"version": 1, "presets": out_presets}
    dst = ROOT / "outputs" / "dream_presets.json"
    dst.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[PASS] Wrote {dst.relative_to(ROOT)} with {len(out_presets)} presets")


if __name__ == "__main__":
    main()
