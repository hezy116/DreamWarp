"""Build & validate 3 v6 storyboards: Plan A, Plan B (luma_invert), and classic White Snake."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector


def _make_7stage(
    sid: str,
    title: str,
    story_input: str,
    style: str,
    op1: str,
    op2: str,
    stages_spec: List[Dict[str, str]],
    lock_op1: bool = False,
    lock_op2: bool = False,
) -> Dict[str, Any]:
    assert len(stages_spec) == 7
    tr1: Dict[str, Any] = {"type": op1, "core": 1}
    tr2: Dict[str, Any] = {"type": op2, "core": 2}
    if lock_op1:
        tr1["lock_op"] = True
    if lock_op2:
        tr2["lock_op"] = True
    return {
        "id": sid,
        "title": title,
        "story_input": story_input,
        "style": style,
        "stages": [
            {"label": f"S{i}", "subtitle": st["subtitle"], "prompt": st["prompt"]}
            for i, st in enumerate(stages_spec)
        ],
        "transitions": [
            {"type": "zoom_in", "scale": 2.0, "center": [0.5, 0.5]},
            tr1,
            {"type": "dual_portal_out", "scale": 2.4, "center": [0.28, 0.5]},
            {"type": "dual_portal_in", "scale": 2.4, "center": [0.72, 0.5]},
            tr2,
            {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
        ],
    }


def build_all() -> List[Dict[str, Any]]:
    golden_story = (
        "邯郸客舍烛火摇曳，炉上黄粱微沸，书生枕着青花瓷枕沉沉入梦。"
        "转瞬身入青云宫阙，金榜朱门繁华宴饮数十年；一朝霜雪夜醒回首，炉上那锅黄米饭竟尚未熟透。"
    )
    golden_shared_head = [
        {
            "subtitle": "邯郸古客舍烛火微明，炉灶陶锅黄粱微沸，书生斜倚桌案",
            "prompt": (
                "an oil painting of a warm candlelit wooden Handan inn interior with a steaming clay pot "
                "of yellow millet on an earthen stove and a tired scholar resting beside a ceramic pillow"
            ),
        },
        {
            "subtitle": "幽光流转的青花仙枕",
            "prompt": "an oil painting of an ornate blue-and-white porcelain pillow glowing softly under warm candlelight, deep indigo and warm gold",
        },
        {
            "subtitle": "金榜高悬的巍峨宫阙华盖",
            "prompt": "an oil painting of a grand golden imperial palace pavilion beneath hanging silk lanterns, deep indigo and warm gold",
        },
        {
            "subtitle": "双扇雕花朱木拱门连起金殿仙枕与灯火夜宴",
            "prompt": "an oil painting of twin carved wooden palace archways framing silk screens, golden imperial halls beside a lantern-lit banquet courtyard",
        },
    ]
    golden_shared_tail = {
        "subtitle": "惊醒于寒舍晨光下，炉上黄粱仍未熟透",
        "prompt": (
            "an oil painting of an awakening scholar sitting upright inside a warm humble wooden inn at dawn "
            "while the clay pot of yellow millet still steams on the stove"
        ),
    }

    golden_millet = _make_7stage(
        sid="golden_millet_dream_planB",
        title="枕中记：黄粱一梦 (正交亮度反相 luma_invert)",
        story_input=golden_story,
        style="classical Chinese silk-palette oil painting, rich vermilion gold and midnight frost",
        op1="inner_circle",
        op2="luma_invert",
        lock_op1=True,
        lock_op2=True,
        stages_spec=golden_shared_head
        + [
            {
                "subtitle": "朱门金殿昼夜笙歌的盛大红灯宴饮",
                "prompt": "an oil painting of a radiant sunlit crimson imperial banquet hall with glowing gold lanterns and vermilion pillars",
            },
            {
                "subtitle": "繁华尽褪，暗夜寒舍庭院微霜残烟",
                "prompt": "an oil painting of a quiet dark midnight courtyard with silver frost mist and fading incense smoke",
            },
            golden_shared_tail,
        ],
    )

    white_snake = _make_7stage(
        sid="white_snake_west_lake",
        title="白蛇传：断桥烟雨与金山潮涌",
        story_input=(
            "三月西湖烟雨朦胧，白衣女子撑着油纸伞走过青石断桥，水中倒映柳影与莲华。"
            "转眼金山古刹钟声大作，水漫金山间银浪翻涌；雨霁风止，暮色荷塘边唯余雷峰塔静静矗立。"
        ),
        style="luminous Jiangnan ink-oil painting, misty jade willow mist, warm temple gold, midnight silver waves",
        op1="flip_v",
        op2="luma_invert",
        lock_op1=False,
        lock_op2=False,
        stages_spec=[
            {
                "subtitle": "西湖烟雨朦胧，游人撑油纸伞漫步青石断桥",
                "prompt": "an oil painting of misty West Lake in spring rain with weeping willows and a weathered stone arch bridge leading toward a sunlit lakeside pavilion",
            },
            {
                "subtitle": "细雨垂柳下撑着油纸伞的优雅白衣女子",
                "prompt": "an oil painting of an elegant white-robed woman holding a paper umbrella beneath weeping willows, misty jade and ivory",
            },
            {
                "subtitle": "如镜湖水中倒映的翠柳浮萍与碧波莲花",
                "prompt": "an oil painting of serene reflections of emerald willow branches and floating lotus blossoms on a tranquil lake, misty jade and ivory",
            },
            {
                "subtitle": "双座江南雕花月洞门遥望西湖烟雨与金山古刹",
                "prompt": "an oil painting of twin classical Jiangnan circular moon gates in a whitewashed garden wall framing misty West Lake willows beside a hilltop temple sanctuary",
            },
            {
                "subtitle": "暖金烛火与朱红廊柱映照的金山寺宏伟殿堂",
                "prompt": "an oil painting of a sunlit golden hilltop temple hall with warm vermilion eaves and glowing incense lanterns",
            },
            {
                "subtitle": "雷雨暗夜中银白浪涛翻涌拍岸的沧江水幕",
                "prompt": "an oil painting of towering silver-white ocean waves surging through a dark stormy midnight sea",
            },
            {
                "subtitle": "雨霁天晴，晚霞映照西湖荷塘与远处的雷峰古塔",
                "prompt": "an oil painting of a serene golden sunset clearing over West Lake lotus ponds with an ancient pagoda silhouetted against soft glowing clouds",
            },
        ],
    )

    specs = [golden_millet, white_snake]
    out_dir = ROOT / "outputs" / "storyboards_v6"
    out_dir.mkdir(parents=True, exist_ok=True)
    for sb in specs:
        StoryDirector.validate_storyboard(sb, expected_stages=7)
        for c_idx in (1, 4):
            ov = StoryDirector.audit_prompt_overlap(sb["stages"][c_idx]["prompt"], sb["stages"][c_idx + 1]["prompt"])
            print(f"[VALIDATED] {sb['id']} core_{c_idx} ({sb['transitions'][c_idx]['type']}) overlap={ov:.2f}")
        (out_dir / f"{sb['id']}.json").write_text(json.dumps(sb, indent=2, ensure_ascii=False), encoding="utf-8")
    return specs


if __name__ == "__main__":
    build_all()
