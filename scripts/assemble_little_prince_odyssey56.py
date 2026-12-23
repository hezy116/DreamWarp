"""Assemble the 5 compiled Little Prince Odyssey packs into a unified 56-stage, 13-realm, 6-ending DAG manifest."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.text_to_dream import register_story_in_index  # noqa: E402

PACK_IDS = [
    "lp56_p1_b612_orbit",
    "lp56_p2_asteroids_west",
    "lp56_p3_earth_desert_roses",
    "lp56_p4_peaks_train_well",
    "lp56_p5_b612_returns",
]
TARGET_ID = "little_prince_grand_odyssey_56"
TARGET_REL = f"stories/{TARGET_ID}"


def main() -> None:
    stories_dir = ROOT / "outputs" / "stories"
    out_dir = stories_dir / TARGET_ID
    out_dir.mkdir(parents=True, exist_ok=True)

    all_segments: List[Dict[str, Any]] = []
    pack_seg_offsets: Dict[str, int] = {}

    for p_idx, pid in enumerate(PACK_IDS):
        m_path = stories_dir / pid / "manifest.json"
        if not m_path.exists():
            raise FileNotFoundError(f"Missing compiled pack manifest: {m_path}")
        m = json.loads(m_path.read_text(encoding="utf-8"))
        pack_dir = stories_dir / pid

        # Copy all png textures into TARGET_ID with pack prefix
        for png in pack_dir.glob("stage_*.png"):
            dst = out_dir / f"p{p_idx + 1}_{png.name}"
            shutil.copy2(png, dst)

        pack_seg_offsets[pid] = len(all_segments)
        for seg in m.get("segments") or []:
            s_copy = dict(seg)
            for k in (
                "texture",
                "target_texture",
                "outer_texture",
                "inner_texture",
                "depth_texture",
                "target_depth_texture",
                "outer_depth_texture",
                "inner_depth_texture",
            ):
                if s_copy.get(k):
                    fname = Path(s_copy[k]).name
                    s_copy[k] = f"{TARGET_REL}/p{p_idx + 1}_{fname}"
            all_segments.append(s_copy)

    # Build rich 13-realm, 6-ending Story DAG connecting all 56 stages seamlessly
    n_total = len(all_segments)
    nodes: Dict[str, Any] = {}
    for i, seg in enumerate(all_segments):
        nid = f"n{i}"
        node: Dict[str, Any] = {
            "segment": i,
            "title": seg.get("prompt_to") or seg.get("title") or f"第 {i + 1} 幕",
            "subtitle": seg.get("subtitle") or "",
        }
        if i + 1 < n_total:
            node["next"] = f"n{i + 1}"
        nodes[nid] = node

    # Helper offsets
    o1 = pack_seg_offsets["lp56_p1_b612_orbit"]
    o2 = pack_seg_offsets["lp56_p2_asteroids_west"]
    o3 = pack_seg_offsets["lp56_p3_earth_desert_roses"]
    o4 = pack_seg_offsets["lp56_p4_peaks_train_well"]
    o5 = pack_seg_offsets["lp56_p5_b612_returns"]

    # Realm 4 (Lamp Lighter) grants clue & offers Ending 1 or continuing to Merchant/Earth
    nodes[f"n{o2 + 2}"]["grants_clue"] = {"id": "lamp_spark", "label": "掌灯人的微光：忠于守护的灯火"}
    nodes[f"n{o2 + 2}"]["prompt_title"] = "✨ 掌灯人的极速小行星 · 去留抉择"
    nodes[f"n{o2 + 2}"]["prompt_desc"] = "每天 1440 次日落的星球上，是否留下陪伴孤独的掌灯人，还是继续航向下一颗行星？"
    nodes[f"n{o2 + 2}"]["choices"] = [
        {"label": "留守灯塔 · 成为星海守灯人（结局 I）", "next": f"end_lamplighter"},
        {"label": "携微光起航 · 造访商人、酒鬼与地理学家", "next": f"n{o2 + 3}"},
    ]
    nodes["end_lamplighter"] = {
        "segment": o2 + 2,
        "title": "结局 I · 星海守灯人",
        "subtitle": "你留在极速昼夜的 B329 星球点亮万千星灯，成为航船永远不灭的坐标。",
        "ending": True,
        "ending_title": "结局 I · 星海守灯人",
        "ending_summary": "陪伴唯一不荒唐的大人，在每一分钟一次的日落里点亮温柔的星海。",
    }

    # Realm 10 (Wheatfield & Fox) grants fox_tame clue & offers Ending 2 or continuing to Snow Peaks & Well
    nodes[f"n{o3 + 8}"]["grants_clue"] = {"id": "fox_tame", "label": "狐狸的秘密：用心才能看清"}
    nodes[f"n{o3 + 8}"]["prompt_title"] = "🦊 金色麦浪 · 留在麦田还是继续远行？"
    nodes[f"n{o3 + 8}"]["prompt_desc"] = "你已驯服赤狐并懂得了玫瑰的唯一。要留在夕阳麦浪山坡，还是奔赴雪峰与沙漠古井？"
    nodes[f"n{o3 + 8}"]["choices"] = [
        {"label": "并肩麦田 · 守候金色麦浪的约定（结局 II）", "next": "end_wheatfield"},
        {"label": "携羁绊起航 · 攀登雪峰并寻找沙漠星井", "next": f"n{o4}"},
    ]
    nodes["end_wheatfield"] = {
        "segment": o3 + 8,
        "title": "结局 II · 金色麦浪的约定",
        "subtitle": "小王子与赤狐在夕阳下的金色麦浪里定下约定：每次麦风吹起，都是想念的回声。",
        "ending": True,
        "ending_title": "结局 II · 金色麦浪的约定",
        "ending_summary": "留在夕阳麦田，把驯服与被爱的秘密留给整片金黄大地。",
    }

    # Realm 11 (Express Train) offers Ending 3 or continuing to Midnight Star Well
    nodes[f"n{o4 + 2}"]["prompt_title"] = "🚂 午夜星辰快车 · 登车远行还是下车寻井？"
    nodes[f"n{o4 + 2}"]["prompt_desc"] = "星辰快车呼啸而过，是否乘车追逐无尽地平线，还是随小王子深入撒哈拉寻找星井？"
    nodes[f"n{o4 + 2}"]["choices"] = [
        {"label": "登上快车 · 永不停歇的星际漫游（结局 III）", "next": "end_train"},
        {"label": "下车寻水 · 走入撒哈拉午夜星环神井", "next": f"n{o4 + 3}"},
    ]
    nodes["end_train"] = {
        "segment": o4 + 2,
        "title": "结局 III · 星际快车漫游者",
        "subtitle": "把鼻子贴在快车窗玻璃上，随星辰铁道驶向永不重复的银河远方。",
        "ending": True,
        "ending_title": "结局 III · 星际快车漫游者",
        "ending_summary": "乘着午夜星辰快车穿越雪峰与星海，永远保持孩童般的好奇。",
    }

    # Realm 12 end (Starlight Wall) branches into 3 B612 Return Destinies (Endings 4, 5, 6)!
    nodes[f"n{o4 + 8}"]["prompt_title"] = "🌟 周年星门 · 决定 B612 与玫瑰的命运"
    nodes[f"n{o4 + 8}"]["prompt_desc"] = "跃入星梯重返 B612：玫瑰是否枯萎，取决于你是否集齐了「掌灯人微光」与「狐狸的秘密」！"
    nodes[f"n{o4 + 8}"]["choices"] = [
        {"label": "归途 I · 寒霜玫瑰与新生花种（结局 IV）", "next": f"n{o5}"},
        {
            "label": "归途 II · 星井润泽、永不枯萎的玫瑰（结局 V · 需「狐狸的秘密」）",
            "next": f"n{o5 + 3}",
            "requires_clue": "fox_tame",
            "locked_hint": "需在地球麦田与赤狐订下「驯服之约」方可解锁",
        },
        {
            "label": "归途 III · 五亿星铃与双星相望（隐藏结局 VI · 需「掌灯人微光」）",
            "next": f"n{o5 + 6}",
            "requires_clue": "lamp_spark",
            "locked_hint": "需造访 B329 掌灯人获得「微光」方可解锁",
        },
    ]

    # Ending IV: Wilted rose -> new sprout
    nodes[f"n{o5 + 2}"]["ending"] = True
    nodes[f"n{o5 + 2}"]["ending_title"] = "结局 IV · 枯萎玫瑰与新生花种"
    nodes[f"n{o5 + 2}"]["ending_summary"] = "迟归令玫瑰化作星尘，但你在火山旁埋下新的花种，学会了真正的责任与守望。"
    nodes[f"n{o5 + 2}"].pop("next", None)

    # Ending V: Blooming eternal rose
    nodes[f"n{o5 + 5}"]["ending"] = True
    nodes[f"n{o5 + 5}"]["ending_title"] = "结局 V · 永不枯萎的盛放玫瑰"
    nodes[f"n{o5 + 5}"]["ending_summary"] = "携狐狸的秘密与星井清泉归来，珊瑚红玫瑰在午夜星辉里永远盛放。"
    nodes[f"n{o5 + 5}"].pop("next", None)

    # Ending VI: Secret true ending (Aviator + B612 twin stars)
    last_idx = n_total - 1
    nodes[f"n{last_idx}"]["ending"] = True
    nodes[f"n{last_idx}"]["ending_title"] = "结局 VI · 五亿星铃与双星相望"
    nodes[f"n{last_idx}"]["ending_summary"] = "B612 的盛放玫瑰与地球沙漠的飞行员在五亿颗星铃的笑声里隔空重逢。"
    nodes[f"n{last_idx}"].pop("next", None)

    manifest = {
        "id": f"story_{TARGET_ID}",
        "title": "小王子 · 十二星域与五重归途",
        "story_input": "跨越十三座星域、56 幕连续变换与六重命运归途的小王子史诗漫游。",
        "aspect_ratio": "1:1",
        "width": 1024,
        "height": 1024,
        "theme": "monument",
        "interaction_mode": "freeform",
        "segments": all_segments,
        "dag": {"start": "n0", "nodes": nodes},
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[Assembled] {TARGET_ID}: {len(all_segments)} segments, {len(nodes)} DAG nodes, 6 endings")
    register_story_in_index(TARGET_ID)


if __name__ == "__main__":
    main()
