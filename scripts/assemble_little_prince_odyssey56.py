"""Assemble the 5 compiled Little Prince Odyssey packs + 6 optical bridges into a zero-hard-cut 67-segment, 13-realm, 6-ending DAG manifest."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.depth import align_zoom_depth_maps  # noqa: E402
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


def _seg_endpoints(seg: Dict[str, Any]) -> Tuple[str, str]:
    typ = seg.get("type", "")
    if typ in ("zoom_out", "dual_portal_out"):
        return str(seg.get("inner_texture", "")), str(seg.get("outer_texture", ""))
    if typ in ("zoom_in", "dual_portal_in"):
        return str(seg.get("outer_texture", "")), str(seg.get("inner_texture", ""))
    return str(seg.get("texture", "")), str(seg.get("target_texture", ""))


def _make_bridge_pair(
    bridge_stem: str,
    left_tex: str,
    left_depth: str,
    right_tex: str,
    right_depth: str,
    prompt_from: str,
    prompt_mid: str,
    prompt_to: str,
    subtitle_out: str,
    subtitle_in: str,
) -> List[Dict[str, Any]]:
    bridge_tex = f"{TARGET_REL}/{bridge_stem}.png"
    bridge_depth = f"{TARGET_REL}/{bridge_stem}_depth.png"
    return [
        {
            "title": f"{prompt_from} → {prompt_mid} (dual_portal_out)",
            "subtitle": subtitle_out,
            "prompt_from": prompt_from,
            "prompt_to": prompt_mid,
            "action_beat": "星桥拉远展开跨星域双传送门",
            "narration_beats": [subtitle_out],
            "type": "zoom_out",
            "scale": 2.4,
            "center": [0.28, 0.5],
            "outer_texture": bridge_tex,
            "inner_texture": left_tex,
            "outer_depth_texture": bridge_depth,
            "inner_depth_texture": left_depth,
        },
        {
            "title": f"{prompt_mid} → {prompt_to} (dual_portal_in)",
            "subtitle": subtitle_in,
            "prompt_from": prompt_mid,
            "prompt_to": prompt_to,
            "action_beat": "星桥推近潜入下一星域",
            "narration_beats": [subtitle_in],
            "type": "zoom_in",
            "scale": 2.4,
            "center": [0.72, 0.5],
            "outer_texture": bridge_tex,
            "inner_texture": right_tex,
            "outer_depth_texture": bridge_depth,
            "inner_depth_texture": right_depth,
        },
    ]


def main() -> None:
    stories_dir = ROOT / "outputs" / "stories"
    out_dir = stories_dir / TARGET_ID
    out_dir.mkdir(parents=True, exist_ok=True)

    bridges_dir = stories_dir / "lp56_bridges"
    for png in bridges_dir.glob("bridge_*.png"):
        shutil.copy2(png, out_dir / png.name)

    pack_segments: Dict[str, List[Dict[str, Any]]] = {}
    for p_idx, pid in enumerate(PACK_IDS):
        m_path = stories_dir / pid / "manifest.json"
        if not m_path.exists():
            raise FileNotFoundError(f"Missing compiled pack manifest: {m_path}")
        m = json.loads(m_path.read_text(encoding="utf-8"))
        pack_dir = stories_dir / pid

        for png in pack_dir.glob("stage_*.png"):
            shutil.copy2(png, out_dir / f"p{p_idx + 1}_{png.name}")

        segs_out: List[Dict[str, Any]] = []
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
            segs_out.append(s_copy)
        pack_segments[pid] = segs_out

    all_segments: List[Dict[str, Any]] = []
    o1 = len(all_segments)
    all_segments.extend(pack_segments["lp56_p1_b612_orbit"])

    b12 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p1_p2",
            f"{TARGET_REL}/p1_stage_9.png",
            f"{TARGET_REL}/p1_stage_9_depth.png",
            f"{TARGET_REL}/p2_stage_0.png",
            f"{TARGET_REL}/p2_stage_0_depth.png",
            "近星群岛",
            "星门桥 · 驶向极速小行星",
            "掌灯人小星",
            "镜头自近星群岛缓缓拉远，星桥彼端浮现极速自转的掌灯人星球。",
            "穿越几何星桥，落入每分钟一次日落的 B329 星球。",
        )
    )

    o2 = len(all_segments)
    all_segments.extend(pack_segments["lp56_p2_asteroids_west"])

    b23 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p2_p3",
            f"{TARGET_REL}/p2_stage_12.png",
            f"{TARGET_REL}/p2_stage_12_depth.png",
            f"{TARGET_REL}/p3_stage_0.png",
            f"{TARGET_REL}/p3_stage_0_depth.png",
            "星盘典籍山",
            "星门桥 · 降落地球撒哈拉",
            "撒哈拉坠机沙海",
            "自地理学家的星盘高台拉远，远方沙丘上出现一架迫降的双翼机。",
            "循着金色沙丘推近，与沙漠里的飞行员初次相遇。",
        )
    )

    o3 = len(all_segments)
    all_segments.extend(pack_segments["lp56_p3_earth_desert_roses"])

    b34 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p3_p4",
            f"{TARGET_REL}/p3_stage_9.png",
            f"{TARGET_REL}/p3_stage_9_depth.png",
            f"{TARGET_REL}/p4_stage_0.png",
            f"{TARGET_REL}/p4_stage_0_depth.png",
            "金色麦浪夕阳",
            "星门桥 · 登临雪峰回音谷",
            "雪峰回音谷",
            "告别夕阳麦浪山坡，山脊尽头升起一座冰晶雪峰。",
            "推近冰晶山道，听见群峰之间空灵的回音。",
        )
    )

    o4 = len(all_segments)
    all_segments.extend(pack_segments["lp56_p4_peaks_train_well"])

    b4e4 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p4_end4",
            f"{TARGET_REL}/p4_stage_9.png",
            f"{TARGET_REL}/p4_stage_9_depth.png",
            f"{TARGET_REL}/p5_stage_0.png",
            f"{TARGET_REL}/p5_stage_0_depth.png",
            "星空石墙",
            "星门桥 · 寒霜归途",
            "寒霜笼罩的 B612",
            "星光石墙缓缓裂开一道门廊，遥望远方覆着薄霜的 B612。",
            "沿着星阶推近，回到阔别已久的微小星球。",
        )
    )

    o5 = len(all_segments)
    all_segments.extend(pack_segments["lp56_p5_b612_returns"])

    # Branch bridges for Endings V and VI from Starlight Wall (p4_stage_9)
    b4e5 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p4_end5",
            f"{TARGET_REL}/p4_stage_9.png",
            f"{TARGET_REL}/p4_stage_9_depth.png",
            f"{TARGET_REL}/p5_stage_3.png",
            f"{TARGET_REL}/p5_stage_3_depth.png",
            "星空石墙",
            "晨曦桥 · 携带狐狸之约归来",
            "晨光玫瑰花房",
            "带着「狐狸的秘密」拉远视野，晨曦拱门彼端暖意涌动。",
            "推近晨光玻璃罩，珊瑚红玫瑰依旧含露等待。",
        )
    )

    b4e6 = len(all_segments)
    all_segments.extend(
        _make_bridge_pair(
            "bridge_p4_end6",
            f"{TARGET_REL}/p4_stage_9.png",
            f"{TARGET_REL}/p4_stage_9_depth.png",
            f"{TARGET_REL}/p5_stage_6.png",
            f"{TARGET_REL}/p5_stage_6_depth.png",
            "星空石墙",
            "双星桥 · 五亿星铃的回响",
            "沙漠夜空与玫瑰圣殿",
            "掌灯人的微光点亮星梯，夜空尽头同时映出地球与 B612。",
            "推近星铃庭院，听见五亿颗星星一起发笑的声音。",
        )
    )

    # Build linear baseline DAG nodes up to end of p5 (before b4e5/b4e6 branch bridges)
    nodes: Dict[str, Any] = {}
    main_count = b4e5
    for i in range(main_count):
        seg = all_segments[i]
        nid = f"n{i}"
        node: Dict[str, Any] = {
            "segment": i,
            "title": seg.get("prompt_to") or seg.get("title") or f"第 {i + 1} 幕",
            "subtitle": seg.get("subtitle") or "",
        }
        if i + 1 < main_count:
            node["next"] = f"n{i + 1}"
        nodes[nid] = node

    # Add DAG nodes for b4e5 and b4e6 bridge pairs
    nodes[f"n{b4e5}"] = {
        "segment": b4e5,
        "title": all_segments[b4e5]["prompt_to"],
        "subtitle": all_segments[b4e5]["subtitle"],
        "next": f"n{b4e5 + 1}",
    }
    nodes[f"n{b4e5 + 1}"] = {
        "segment": b4e5 + 1,
        "title": all_segments[b4e5 + 1]["prompt_to"],
        "subtitle": all_segments[b4e5 + 1]["subtitle"],
        "next": f"n{o5 + 3}",
    }
    nodes[f"n{b4e6}"] = {
        "segment": b4e6,
        "title": all_segments[b4e6]["prompt_to"],
        "subtitle": all_segments[b4e6]["subtitle"],
        "next": f"n{b4e6 + 1}",
    }
    nodes[f"n{b4e6 + 1}"] = {
        "segment": b4e6 + 1,
        "title": all_segments[b4e6 + 1]["prompt_to"],
        "subtitle": all_segments[b4e6 + 1]["subtitle"],
        "next": f"n{o5 + 6}",
    }

    # Realm 4 (Lamp Lighter) grants clue & offers Ending I or continuing
    nodes[f"n{o2 + 2}"]["grants_clue"] = {"id": "lamp_spark", "label": "掌灯人的微光：忠于守护的灯火"}
    nodes[f"n{o2 + 2}"]["prompt_title"] = "✨ 掌灯人的极速小行星 · 去留抉择"
    nodes[f"n{o2 + 2}"]["prompt_desc"] = "每天 1440 次日落的星球上，是否留下陪伴孤独的掌灯人，还是继续航向下一颗行星？"
    nodes[f"n{o2 + 2}"]["choices"] = [
        {"label": "留守灯塔 · 成为星海守灯人（结局 I）", "next": "end_lamplighter"},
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

    # Realm 10 (Wheatfield & Fox) grants fox_tame clue & offers Ending II or continuing via bridge_p3_p4
    nodes[f"n{o3 + 8}"]["grants_clue"] = {"id": "fox_tame", "label": "狐狸的秘密：用心才能看清"}
    nodes[f"n{o3 + 8}"]["prompt_title"] = "🦊 金色麦浪 · 留在麦田还是继续远行？"
    nodes[f"n{o3 + 8}"]["prompt_desc"] = "你已驯服赤狐并懂得了玫瑰的唯一。要留在夕阳麦浪山坡，还是奔赴雪峰与沙漠古井？"
    nodes[f"n{o3 + 8}"]["choices"] = [
        {"label": "并肩麦田 · 守候金色麦浪的约定（结局 II）", "next": "end_wheatfield"},
        {"label": "携羁绊起航 · 攀登雪峰并寻找沙漠星井", "next": f"n{b34}"},
    ]
    nodes["end_wheatfield"] = {
        "segment": o3 + 8,
        "title": "结局 II · 金色麦浪的约定",
        "subtitle": "小王子与赤狐在夕阳下的金色麦浪里定下约定：每次麦风吹起，都是想念的回声。",
        "ending": True,
        "ending_title": "结局 II · 金色麦浪的约定",
        "ending_summary": "留在夕阳麦田，把驯服与被爱的秘密留给整片金黄大地。",
    }

    # Realm 11 (Express Train) offers Ending III or continuing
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

    # Realm 12 end (Starlight Wall) branches via 3 optical bridges into 3 B612 Return Destinies
    nodes[f"n{o4 + 8}"]["prompt_title"] = "🌟 周年星门 · 决定 B612 与玫瑰的命运"
    nodes[f"n{o4 + 8}"]["prompt_desc"] = "跃入星梯重返 B612：玫瑰是否枯萎，取决于你是否集齐了「掌灯人微光」与「狐狸的秘密」！"
    nodes[f"n{o4 + 8}"]["choices"] = [
        {"label": "归途 I · 寒霜玫瑰与新生花种（结局 IV）", "next": f"n{b4e4}"},
        {
            "label": "归途 II · 星井润泽、永不枯萎的玫瑰（结局 V · 需「狐狸的秘密」）",
            "next": f"n{b4e5}",
            "requires_clue": "fox_tame",
            "locked_hint": "需在地球麦田与赤狐订下「驯服之约」方可解锁",
        },
        {
            "label": "归途 III · 五亿星铃与双星相望（隐藏结局 VI · 需「掌灯人微光」）",
            "next": f"n{b4e6}",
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
    last_main_idx = b4e5 - 1
    nodes[f"n{last_main_idx}"]["ending"] = True
    nodes[f"n{last_main_idx}"]["ending_title"] = "结局 VI · 五亿星铃与双星相望"
    nodes[f"n{last_main_idx}"]["ending_summary"] = "B612 的盛放玫瑰与地球沙漠的飞行员在五亿颗星铃的笑声里隔空重逢。"
    nodes[f"n{last_main_idx}"].pop("next", None)

    # Zero-Hard-Cut DAG Continuity Assertion
    jumps: List[str] = []
    for uid, u in nodes.items():
        u_seg = all_segments[int(u["segment"])]
        _, u_end = _seg_endpoints(u_seg)
        targets: List[str] = []
        if u.get("next"):
            targets.append(str(u["next"]))
        for ch in u.get("choices") or []:
            if ch.get("next"):
                targets.append(str(ch["next"]))
        for vid in targets:
            v = nodes[vid]
            if int(v["segment"]) == int(u["segment"]):
                continue
            v_seg = all_segments[int(v["segment"])]
            v_start, _ = _seg_endpoints(v_seg)
            if u_end != v_start:
                jumps.append(f"{uid}(seg={u['segment']}, end={u_end}) -> {vid}(seg={v['segment']}, start={v_start})")
    if jumps:
        raise AssertionError("Hard-cut detected in DAG:\n  " + "\n  ".join(jumps))

    manifest = {
        "id": f"story_{TARGET_ID}",
        "title": "小王子 · 十三星域与六重归途",
        "story_input": "跨越十三座星域、56 幕连续变换与六重命运归途的小王子史诗漫游。",
        "aspect_ratio": "1:1",
        "width": 1024,
        "height": 1024,
        "theme": "monument",
        "interaction_mode": "freeform",
        "segments": all_segments,
        "dag": {"start": "n0", "nodes": nodes},
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    aligned = align_zoom_depth_maps(manifest_path, ROOT / "outputs")
    print(f"[Assembled] {TARGET_ID}: {len(all_segments)} segments, {len(nodes)} DAG nodes, 6 endings, 0 hard-cuts, {aligned} depth maps aligned")

    register_story_in_index(TARGET_ID)
    # Keep clean poetic label without Text-to-Dream prefix
    idx_path = ROOT / "outputs" / "index.json"
    idx_data = json.loads(idx_path.read_text(encoding="utf-8"))
    for d in idx_data.get("demos") or []:
        if d.get("id") == f"story_{TARGET_ID}":
            d["label"] = "👑 小王子 · 十三星域与六重归途"
    idx_path.write_text(json.dumps(idx_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
