"""Build & strictly validate two 22-stage (7-core, 21-transition) long storyboards."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector


def _make_22stage(
    sid: str,
    title: str,
    story_input: str,
    style: str,
    causal_props: List[str],
    core_ops: Sequence[str],
    stages_spec: List[Dict[str, str]],
) -> Dict[str, Any]:
    assert len(stages_spec) == 22
    assert len(core_ops) == 7
    transitions: List[Dict[str, Any]] = [{"type": "zoom_in", "scale": 2.0, "center": [0.5, 0.5]}]
    for k, op in enumerate(core_ops):
        transitions.append({"type": op, "core": k + 1})
        if k < len(core_ops) - 1:
            transitions.append({"type": "dual_portal_out", "scale": 2.4, "center": [0.28, 0.5]})
            transitions.append({"type": "dual_portal_in", "scale": 2.4, "center": [0.72, 0.5]})
    transitions.append({"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]})
    assert len(transitions) == 21
    return {
        "id": sid,
        "title": title,
        "story_input": story_input,
        "style": style,
        "causal_props": causal_props,
        "stages": [
            {
                "label": f"S{i}",
                "subtitle": st["subtitle"],
                "narrative_role": st["narrative_role"],
                "prompt": st["prompt"],
            }
            for i, st in enumerate(stages_spec)
        ],
        "transitions": transitions,
    }


def build_all() -> List[Dict[str, Any]]:
    clockwork = _make_22stage(
        sid="clockwork_odyssey_22",
        title="时空怀表：二十二幕奇幻漫游",
        story_input=(
            "学者在书桌微光下用银钥匙旋开古铜怀表，表盘裂变出旋转星象齿轮；"
            "齿轮推开悬浮书架与彩砖阶梯，通往倒悬玻璃花房与镜面雪湖；"
            "微弱萤火野花中浮现暗夜白猫头鹰，指引他步入暖金烛火宫阙与星霜空庭；"
            "再从深海古老沉船跃升云端黄金飞船，最终穿越晨雾灯塔与星空归门，在书桌晨光下合拢怀表。"
        ),
        style="luminous storybook oil painting, antique brass, starry indigo, warm candlelight",
        causal_props=["brass pocket watch", "silver key", "starry compass"],
        core_ops=["inner_circle", "quad_swap", "flip_v", "hybrid", "luma_invert", "transpose", "color_invert"],
        stages_spec=[
            {
                "subtitle": "学者在书桌烛火下用银钥匙旋开古老古铜怀表",
                "narrative_role": "setup_action",
                "prompt": "an oil painting of a scholar sitting at an oak desk turning a silver key inside an open brass pocket watch beside a glowing starry compass under warm candlelight",
            },
            {
                "subtitle": "嵌满刻度与罗马数字的古铜怀表表盘",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of an ornate antique brass pocket watch dial with Roman numerals, deep indigo and warm gold",
            },
            {
                "subtitle": "旋转咬合的金色星象齿轮与银色指针",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of interlocking golden celestial gears spinning around a silver key axis, deep indigo and warm gold",
            },
            {
                "subtitle": "双圆形铜框左接星象齿轮、右启悬浮书房书架",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin circular brass portals where a spinning brass pocket watch gear opens into floating library bookshelves beside a glowing starry compass",
            },
            {
                "subtitle": "半空中漂浮错落的古老木质书架",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of floating wooden library bookshelves drifting in warm dust, warm ochre and amber",
            },
            {
                "subtitle": "螺旋攀升的暖金彩砖空中阶梯",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a spiraling stone staircase climbing through glowing clouds, warm ochre and amber",
            },
            {
                "subtitle": "双座石拱门左出空中阶梯、右望镜面雪山冰湖",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin stone archways guiding a traveler holding a silver key from floating stairs toward a mirror alpine lake beneath a glass conservatory",
            },
            {
                "subtitle": "倒映雪峰与冷杉的平静镜面高山湖泊",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of snow peaks mirrored across a tranquil alpine lake, crystal cyan and ivory",
            },
            {
                "subtitle": "倒悬于云端之上的水晶玻璃花房",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of an upside-down crystal glass greenhouse hanging in sky mist, crystal cyan and ivory",
            },
            {
                "subtitle": "双面琉璃窗左辞倒悬花房、右入暗夜萤火草坡",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin stained glass windows linking an inverted glass conservatory on the left to a wildflower meadow lit by a starry compass on the right",
            },
            {
                "subtitle": "近看细碎繁密野花与点点金色萤火",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of thousands of tiny wildflowers and glowing golden fireflies filling dark grass",
            },
            {
                "subtitle": "远观暗夜森林间发光的纯白猫头鹰剪影",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a bold glowing white owl silhouette against deep midnight forest",
            },
            {
                "subtitle": "双扇雕花木门左别白枭夜林、右入朱红金灯宫殿",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin carved wooden doors bridging a midnight owl forest beside a radiant crimson lantern palace hall guided by a brass pocket watch",
            },
            {
                "subtitle": "昼日辉煌的朱红宫殿长廊与金灯",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a sunlit crimson imperial palace corridor with glowing gold lanterns and vermilion pillars",
            },
            {
                "subtitle": "暗夜霜雪覆满空庭的静谧红檐回廊",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a quiet dark midnight courtyard with silver frost mist and glowing red eaves",
            },
            {
                "subtitle": "双座古铜圆镜左映霜雪空庭、右通幽蓝深海沉船",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin bronze mirrors reflecting a frost courtyard on the left and a sunken wooden galleon beside a silver key on the right",
            },
            {
                "subtitle": "深海蓝雾中静卧的古老木质沉船",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a sunken wooden galleon resting on seabed sand, deep ocean blue and gold",
            },
            {
                "subtitle": "穿行于金色云海间的飞翔蒸汽飞船",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a soaring golden airship gliding above sunlit clouds, deep ocean blue and gold",
            },
            {
                "subtitle": "双扇舷窗左眺云端飞船、右现晨雾海岸灯塔",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin brass portholes framing a soaring airship on the left and a pale misty lighthouse beside a starry compass on the right",
            },
            {
                "subtitle": "浅蓝晨雾与银白海浪环绕的孤独灯塔",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a lonely coastal lighthouse surrounded by pale blue morning mist and bright silver waves",
            },
            {
                "subtitle": "深靛夜空下暖金星光点亮的归途拱门",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a warm golden starlight archway glowing inside a deep indigo midnight sky",
            },
            {
                "subtitle": "晨光洒满书桌，学者合拢怀表与银钥匙归于平静",
                "narrative_role": "resolution_action",
                "prompt": "an oil painting of morning sunlight streaming across an oak desk as a scholar gently closes the brass pocket watch beside the silver key and starry compass",
            },
        ],
    )

    seasons = _make_22stage(
        sid="four_seasons_scroll_22",
        title="山河四季长卷：二十二幕东方画境",
        story_input=(
            "书斋案头展开一卷青绿山水长卷，钤下朱砂印章，乘一叶木舟顺春溪桃花而入；"
            "穿过江南烟雨白莲、盛夏绿水晚霞古塔、金秋稻浪与红叶山寺；"
            "再经初冬朱红暖殿入夜霜庭、大雪木屋化作白须山翁，寒冬冰林蜕变为暖春花谷，终归画案收卷。"
        ),
        style="classical Chinese landscape oil painting, mineral jade green, vermilion seal red, warm gold",
        causal_props=["jade ink scroll", "vermilion seal", "wooden skiff"],
        core_ops=["hybrid", "transpose", "roll_x_half", "rotate180", "luma_invert", "rotate180", "rgb_cycle"],
        stages_spec=[
            {
                "subtitle": "晨光书案前画师在青绿山水长卷上落墨钤下朱砂印章",
                "narrative_role": "setup_action",
                "prompt": "an oil painting of an artist unrolling a luminous jade ink scroll on a wooden desk while pressing a vermilion seal beside a miniature carved wooden skiff",
            },
            {
                "subtitle": "春风里满山细碎繁密的粉色桃花落英",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of dense tiny pink peach blossoms and soft green leaves filling the entire frame",
            },
            {
                "subtitle": "暮色深山间亮起温暖灯火的世外木屋剪影",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a bold glowing warm wooden cottage silhouette against dark twilight hills",
            },
            {
                "subtitle": "双座江南月洞门左别桃源灯火、右入烟雨断桥柳岸",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin circular moon gates linking a glowing cottage beside a floating wooden skiff to weeping willows on misty West Lake",
            },
            {
                "subtitle": "细雨垂柳下撑着油纸伞的白衣女子",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a white-robed woman holding a paper umbrella under weeping willows, jade and ivory",
            },
            {
                "subtitle": "如镜湖面盛开的洁白莲花与垂柳倒影",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of blooming white lotus flowers and willow reflections on calm mirror lake, jade and ivory",
            },
            {
                "subtitle": "双扇竹窗左辞白莲静水、右见盛夏青绿江流木舟",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin bamboo window frames showing white lotus reflections on the left and a wooden skiff gliding past a jade ink scroll river on the right",
            },
            {
                "subtitle": "盛夏碧水青山间顺流而下的一叶木舟",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a lone wooden skiff drifting along a summer emerald river canyon, jade and sunset amber",
            },
            {
                "subtitle": "夕阳晚霞映照的江岸古塔与飞檐",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of an ancient riverside pagoda silhouetted against glowing sunset clouds, jade and sunset amber",
            },
            {
                "subtitle": "双面画屏左收江岸古塔、右展金秋层叠稻浪梯田",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin silk folding screens stamped with a vermilion seal bridging a sunset pagoda beside golden autumn terraced rice fields",
            },
            {
                "subtitle": "秋阳照耀下金色起伏的丰收稻浪梯田",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of golden terraced autumn rice fields glowing in harvest sunlight, amber and crimson",
            },
            {
                "subtitle": "枫叶云海环抱的山巅古刹飞檐",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a crimson maple hilltop temple nestled in swirling autumn clouds, amber and crimson",
            },
            {
                "subtitle": "双扇朱漆廊门左别秋山古刹、右入初冬暖灯大殿",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin red lacquer doors bridging an autumn mountain temple on the left into a warm lantern palace hall marked by a vermilion seal on the right",
            },
            {
                "subtitle": "初冬白昼里朱红柱廊与金色暖灯大殿",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a bright sunlit crimson hall with vermilion wooden pillars and warm gold lanterns",
            },
            {
                "subtitle": "寒夜微霜降临后的暗夜红檐寂静空庭",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a dark midnight frost courtyard with silver mist and dim red timber eaves",
            },
            {
                "subtitle": "双格雕花木窗左映夜霜空庭、右望大雪静谧山村",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin carved wooden windows connecting a midnight frost courtyard to a snow-covered alpine village beside a parked wooden skiff",
            },
            {
                "subtitle": "银装素裹的雪山松林与温暖灯火木屋",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of snow-covered wooden cottages nestled under winter pines, slate blue and snow white",
            },
            {
                "subtitle": "慈眉善目的白须雪山老者肖像",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a wise bearded old mountain sage portrait in winter cloak, slate blue and snow white",
            },
            {
                "subtitle": "双扇冰霜圆窗左别白须山翁、右启蓝冰森林",
                "narrative_role": "causal_bridge",
                "prompt": "an oil painting of twin frosted round windows linking a winter mountain sage on the left to a deep cobalt frozen forest beside a jade ink scroll on the right",
            },
            {
                "subtitle": "深冬静谧冰封的幽蓝水晶林海",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a frozen cobalt blue winter forest coated in sparkling ice crystals",
            },
            {
                "subtitle": "冬去春来生机勃发的翠绿花谷秘境",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a lush emerald green spring valley bursting with fresh blossoms and sunlit leaves",
            },
            {
                "subtitle": "书斋晨曦中缓缓卷拢山河长卷，案头留下一枚朱砂印章与木舟",
                "narrative_role": "resolution_action",
                "prompt": "an oil painting of soft dawn light illuminating a quiet scholar desk as the painter gently rolls up the jade ink scroll beside the vermilion seal and carved wooden skiff",
            },
        ],
    )

    specs = [clockwork, seasons]
    out_dir = ROOT / "outputs" / "storyboards_long22"
    out_dir.mkdir(parents=True, exist_ok=True)
    for sb in specs:
        StoryDirector.validate_storyboard(sb, expected_stages=22, require_narrative_metadata=True)
        audit = StoryDirector.audit_narrative_coherence(sb)
        max_ov = max(
            StoryDirector.audit_prompt_overlap(sb["stages"][c]["prompt"], sb["stages"][c + 1]["prompt"])
            for c in range(1, 20, 3)
        )
        print(
            f"[VALIDATED 22] {sb['id']} cores={len(audit['stage_prop_hits'])//3} "
            f"max_overlap={max_ov:.2f} open_wc={audit['opening_wc']} close_wc={audit['closing_wc']} "
            f"prop_hits={sum(1 for h in audit['stage_prop_hits'] if h > 0)}/22"
        )
        (out_dir / f"{sb['id']}.json").write_text(json.dumps(sb, indent=2, ensure_ascii=False), encoding="utf-8")
    return specs


if __name__ == "__main__":
    build_all()
