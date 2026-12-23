"""Build 4 diverse multi-resolution & new-illustration-style storyboards for GPU showcase."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector  # noqa: E402


def _make_storyboards() -> list[dict]:
    return [
        {
            "id": "watercolor_floating_garden_16x9",
            "title": "浮空向日葵水彩花房 (16:9 吉卜力水彩)",
            "aspect_ratio": "16:9",
            "style": "ghibli_watercolor",
            "theme": "default",
            "skip_palette_anchor": True,
            "story_input": (
                "盛夏午后，我推开悬崖木屋通往山谷的雕花铁门，远处云海里飘浮着一座向日葵玻璃花房。"
                "走近玻璃花房时，正午阳光突然被夏夜的银蓝星河翻转替代，白昼向日葵化作发光的仲夏夜萤火虫花海。"
                "穿过萤火虫花房后，镜头退远成整片被星河与漂浮岛屿环绕的午夜山谷。"
            ),
            "causal_props": ["sunflower glass conservatory", "brass watering can"],
            "stages": [
                {
                    "label": "S0 云崖木屋推门",
                    "subtitle": "盛夏午后，推开悬崖木屋门扉，云海尽头浮现一座向日葵水彩玻璃花房",
                    "narrative_role": "setup_action",
                    "action_beat": "推开木门望见远方浮空玻璃花房",
                    "narration_beats": [
                        "山风掀起画纸，悬崖木屋的铁门缓缓敞开。",
                        "云海彼端，一座向日葵玻璃花房正沐浴在盛夏日光里。",
                    ],
                    "prompt": (
                        "a luminous Studio Ghibli hand-painted watercolor storybook widescreen illustration of "
                        "a sunlit cliffside wooden cottage porch with an open wrought-iron gate, a brass watering can "
                        "beside blooming daisies, looking across misty turquoise clouds toward a distant sunflower "
                        "glass conservatory, delicate ink linework, translucent sunlit washes"
                    ),
                },
                {
                    "label": "S1 白昼向日葵花房",
                    "subtitle": "步入玻璃花房，金色向日葵与透明水彩光斑在穹顶下舒展",
                    "narrative_role": "core_trigger",
                    "action_beat": "花房内正午阳光正炽",
                    "narration_beats": [
                        "玻璃穹顶折射出温暖的蜜金色光线。",
                        "每一片向日葵花瓣都像刚落笔的透明水彩。",
                    ],
                    "prompt": (
                        "a luminous Studio Ghibli watercolor illustration of golden sunflowers blooming inside "
                        "an arched sunlit glass conservatory, soft honey sunlight, delicate ink outlines, crisp bright paper"
                    ),
                },
                {
                    "label": "S2 仲夏夜萤火虫花湾",
                    "subtitle": "明暗一念翻转：炽烈白昼退去，花房竟化作流萤飞舞的仲夏星夜湖湾",
                    "narrative_role": "core_metamorphosis",
                    "action_beat": "正交亮度反相，白昼花房直接翻入仲夏流萤夜",
                    "narration_beats": [
                        "阳光与阴影在瞬间彼此交换位置。",
                        "花瓣变成幽蓝夜色里闪烁的翡翠流萤与星光湖湾。",
                    ],
                    "prompt": (
                        "a luminous Studio Ghibli watercolor illustration of glowing golden fireflies and luminous "
                        "blue starflowers blooming inside a midnight indigo glass pavilion under deep starry sky, delicate ink lines"
                    ),
                },
                {
                    "label": "S3 星河环抱的浮空山谷",
                    "subtitle": "退远俯瞰整片被星海环抱的仲夏山谷，铜壶安静留在花房石阶旁",
                    "narrative_role": "resolution_action",
                    "action_beat": "镜头拉远至星河与浮岛环绕的夜谷全景",
                    "narration_beats": [
                        "夜风拂过石阶旁的铜水壶，水面倒映着整片星河。",
                        "浮空花房与山谷一起沉入静谧的仲夏梦境。",
                    ],
                    "prompt": (
                        "a luminous Studio Ghibli hand-painted watercolor widescreen illustration of a sweeping "
                        "midnight floating valley ringed by silver Milky Way stars, a glowing glass conservatory "
                        "on a mossy cliff terrace with a tiny brass watering can on stone steps, serene moonlight reflections"
                    ),
                },
            ],
            "transitions": [
                {"type": "zoom_in", "scale": 2.6, "center": [0.55, 0.48]},
                {"type": "luma_invert", "lock_op": True},
                {"type": "zoom_out", "scale": 2.6, "center": [0.5, 0.5]},
            ],
        },
        {
            "id": "cyber_kyoto_rain_4x3",
            "title": "霓虹雨夜京都与云端电车 (4:3 新海诚浮世绘)",
            "aspect_ratio": "4:3",
            "style": "shinkai_ukiyoe",
            "theme": "default",
            "skip_palette_anchor": True,
            "story_input": (
                "雨夜里我在积水的京都石板街撑伞等待，水面灯笼倒影竟倒转成驶向云端的空中电车站台。"
                "乘着电车穿过积雨云，最终停靠在夕阳金云环绕的海上天桥。"
            ),
            "causal_props": ["paper umbrella", "amber street lantern"],
            "stages": [
                {
                    "label": "S0 雨巷石板与纸伞",
                    "subtitle": "细雨落满京都石板窄巷，一把红纸伞与暖黄街灯照亮水洼",
                    "narrative_role": "setup_action",
                    "action_beat": "雨夜纸伞停在街灯水洼前",
                    "narration_beats": [
                        "雨滴敲打红纸伞面，青石板积水像一面微颤的镜子。",
                        "水洼倒影里，暖黄灯笼与霓虹招牌正在悄悄错位。",
                    ],
                    "prompt": (
                        "a Makoto Shinkai and modern ukiyo-e anime film illustration of a rainy Kyoto stone alley "
                        "at twilight, a vermilion paper umbrella resting near a glowing amber street lantern and "
                        "neon shop reflections shimmering on rain puddles, crisp ink linework, dramatic sky glow"
                    ),
                },
                {
                    "label": "S1 霓虹水上木桥",
                    "subtitle": "水洼中浮现朱红木桥与满街霓虹灯笼倒影",
                    "narrative_role": "core_trigger",
                    "action_beat": "聚焦桥影与灯火对称轴",
                    "narration_beats": [
                        "桥身倒映在深蓝水面上，分不清上下。",
                        "灯笼光影随涟漪轻轻晃动，即将翻转。",
                    ],
                    "prompt": (
                        "a Makoto Shinkai and ukiyo-e woodblock anime illustration of a crimson wooden bridge "
                        "with glowing amber lanterns reflected over deep Prussian blue canal water, bold graphic clouds"
                    ),
                },
                {
                    "label": "S2 180°云端空中电车",
                    "subtitle": "世界 180 度倒转！水面桥梁竟翻成驶向积雨云的空中电车站台",
                    "narrative_role": "core_metamorphosis",
                    "action_beat": "画面 180 度旋转变为云端电车",
                    "narration_beats": [
                        "地平线倒悬过来，深蓝水波化作高空夜云。",
                        "灯光连成一条悬在云海里的电车轨道。",
                    ],
                    "prompt": (
                        "a Makoto Shinkai and ukiyo-e anime illustration of an elevated vintage train car gliding "
                        "across twilight clouds above glowing golden city lights, dramatic billowing cumulus sky"
                    ),
                },
                {
                    "label": "S3 夕阳海天站台",
                    "subtitle": "电车停在金色夕阳与海上铁轨交汇的天桥，纸伞靠在长椅旁",
                    "narrative_role": "resolution_action",
                    "action_beat": "走出电车站在金色海上天桥",
                    "narration_beats": [
                        "积雨云散开，晚霞把整片海面染成玫瑰与琥珀色。",
                        "纸伞还静静倚在站台木椅边，雨已经停了。",
                    ],
                    "prompt": (
                        "a Makoto Shinkai anime film illustration of a serene seaside train platform suspended "
                        "above mirror-calm golden sunset ocean, a vermilion paper umbrella leaning against a wooden bench "
                        "beside an amber station lantern, towering luminous pink-gold clouds"
                    ),
                },
            ],
            "transitions": [
                {"type": "zoom_in", "scale": 2.6, "center": [0.5, 0.54]},
                {"type": "rotate180", "lock_op": True},
                {"type": "zoom_out", "scale": 2.6, "center": [0.5, 0.45]},
            ],
        },
        {
            "id": "artnouveau_celestial_tower_3x4",
            "title": "新艺术星盘塔与镜湖星海 (3:4 穆夏鎏金)",
            "aspect_ratio": "3:4",
            "style": "art_nouveau",
            "theme": "default",
            "skip_palette_anchor": False,
            "story_input": (
                "仰望新艺术鎏金拱门上的彩绘星盘穹顶，垂直镜像翻折后化作深谷镜湖中的倒影星座，"
                "最后推远成整座伫立在繁星群峰间的琉璃观星塔。"
            ),
            "causal_props": ["gilded brass astrolabe", "stained glass arch"],
            "stages": [
                {
                    "label": "S0 鎏金拱门与星盘",
                    "subtitle": "穿过藤蔓缠绕的新艺术鎏金拱门，仰望高悬的彩绘玻璃星盘",
                    "narrative_role": "setup_action",
                    "action_beat": "手持黄铜星盘走进鎏金拱门",
                    "narration_beats": [
                        "铜铃在拱门顶端轻响，金色藤蔓纹理沿着石柱攀升。",
                        "正中央的彩绘玻璃星盘正倒映着远方星云。",
                    ],
                    "prompt": (
                        "an Alphonse Mucha Art Nouveau gilded storybook portrait illustration of an ornate "
                        "botanical stained-glass archway framing a cosmic observatory hall, a gilded brass astrolabe "
                        "resting on a carved marble pedestal, flowing golden filigree borders, rich jewel tones"
                    ),
                },
                {
                    "label": "S1 彩绘星盘穹顶",
                    "subtitle": "鎏金星环与玫瑰花窗在穹顶正中展开",
                    "narrative_role": "core_trigger",
                    "action_beat": "星盘穹顶纹理向水平轴聚拢",
                    "narration_beats": [
                        "十二星座的鎏金线条缓缓亮起。",
                        "穹顶正下方似乎有一面看不见的水面。",
                    ],
                    "prompt": (
                        "an Alphonse Mucha Art Nouveau illustration of an ornate gilded celestial stained-glass "
                        "rose dome with swirling gold stars and ivory floral filigree, symmetrical jewel palette"
                    ),
                },
                {
                    "label": "S2 镜湖倒影星海",
                    "subtitle": "上下镜像翻折：高悬的鎏金穹顶竟变成深谷镜湖里的倒影星宫",
                    "narrative_role": "core_metamorphosis",
                    "action_beat": "垂直镜像翻转揭示水下星宫",
                    "narration_beats": [
                        "穹顶沿着中轴线折入湖面。",
                        "原本向上延伸的花窗倒悬成水波深处的琉璃城。",
                    ],
                    "prompt": (
                        "an Alphonse Mucha Art Nouveau illustration of a mirror-calm mountain lake reflecting "
                        "a luminous golden underwater star palace and crescent moon, emerald and gold filigree"
                    ),
                },
                {
                    "label": "S3 群峰琉璃观星塔",
                    "subtitle": "镜头沿塔身纵向退远，观星塔与湖底星宫在夜色群峰间上下呼应",
                    "narrative_role": "resolution_action",
                    "action_beat": "纵向拉远展现竖构图天地对称塔景",
                    "narration_beats": [
                        "高耸的琉璃塔尖刺破靛蓝夜空。",
                        "石阶上的黄铜星盘仍在微微旋转，记录着这段奇遇。",
                    ],
                    "prompt": (
                        "an Alphonse Mucha Art Nouveau gilded vertical poster illustration of a towering "
                        "stained-glass celestial tower rising between misty pine peaks above a mirror lake, "
                        "a gilded brass astrolabe glowing on the foreground balcony, intricate gold leaf borders"
                    ),
                },
            ],
            "transitions": [
                {"type": "zoom_in", "scale": 2.6, "center": [0.5, 0.42]},
                {"type": "flip_v", "lock_op": True},
                {"type": "zoom_out", "scale": 2.6, "center": [0.5, 0.56]},
            ],
        },
        {
            "id": "monument_cloud_archipelago_16x9",
            "title": "纪念碑谷 · 云海灯塔群岛 (16:9 宽银幕)",
            "aspect_ratio": "16:9",
            "style": "monument_valley",
            "theme": "monument",
            "skip_palette_anchor": True,
            "story_input": (
                "宽阔的粉彩等轴测云海之上，石桥回廊的四块几何露台突然滑移重组，"
                "拼成通往孤岛灯塔的浮空阶梯，最后全景拉开成整片粉色云海群岛。"
            ),
            "causal_props": ["pastel stone archway", "ivory lighthouse"],
            "stages": [
                {
                    "label": "S0 云海粉彩长廊",
                    "subtitle": "晨雾中的纪念碑谷宽银幕长廊，尽头拱门正等待机关启动",
                    "narrative_role": "setup_action",
                    "action_beat": "穿行等轴测石桥望向中央拱门",
                    "narration_beats": [
                        "粉珊瑚色与薄荷绿的石阶悬浮在静谧云海上方。",
                        "远方那扇拱门后的四块石台正在发出微光。",
                    ],
                    "prompt": (
                        "a minimalist pastel isometric Monument Valley widescreen illustration of long "
                        "coral-pink and mint-turquoise Escher stone bridges floating over soft lavender clouds, "
                        "a tiny distant silhouette traveler approaching a central pastel stone archway"
                    ),
                },
                {
                    "label": "S1 四象限回廊机关",
                    "subtitle": "四块对称的几何石台与阶梯静静咬合",
                    "narrative_role": "core_trigger",
                    "action_beat": "石台准备按 2x2 象限滑移",
                    "narration_beats": [
                        "四座小石塔分别占据画面的四个角落。",
                        "机关咬合声响起，石阶即将重新排列。",
                    ],
                    "prompt": (
                        "a minimalist pastel isometric Monument Valley illustration of four symmetrical "
                        "geometric stone courtyards with turquoise stairs and coral arches over lavender mist"
                    ),
                },
                {
                    "label": "S2 重组浮空灯塔",
                    "subtitle": "2×2 滑块顺滑错位重组，碎裂回廊竟合拢成一座发光的象牙灯塔",
                    "narrative_role": "core_metamorphosis",
                    "action_beat": "四象限滑块合拢为灯塔",
                    "narration_beats": [
                        "原本分散在四角的石台向中心交汇。",
                        "一座高耸的象牙白灯塔稳稳立在云海中央。",
                    ],
                    "prompt": (
                        "a minimalist pastel isometric Monument Valley illustration of a tall luminous "
                        "ivory lighthouse tower rising from turquoise stepped terraces and pastel arches"
                    ),
                },
                {
                    "label": "S3 群岛日出全景",
                    "subtitle": "镜头向宽银幕两侧拉远，整片云海灯塔群岛在晨曦中连成一体",
                    "narrative_role": "resolution_action",
                    "action_beat": "拉远展示宽银幕群岛全景",
                    "narration_beats": [
                        "金色晨光穿过每一座粉彩拱门。",
                        "灯塔的光束指引着下一段幻梦航程。",
                    ],
                    "prompt": (
                        "a minimalist pastel isometric Monument Valley widescreen panorama of floating "
                        "pastel archipelago islands linked by impossible staircases around a glowing ivory lighthouse, "
                        "warm apricot sunrise clouds and serene shadows"
                    ),
                },
            ],
            "transitions": [
                {"type": "zoom_in", "scale": 2.6, "center": [0.5, 0.5]},
                {"type": "quad_swap", "lock_op": True},
                {"type": "zoom_out", "scale": 2.6, "center": [0.5, 0.5]},
            ],
        },
    ]


def main() -> None:
    out_stories = ROOT / "outputs" / "stories"
    for sb in _make_storyboards():
        StoryDirector.validate_storyboard(sb, expected_stages=4, require_narrative_metadata=True)
        d = out_stories / sb["id"]
        d.mkdir(parents=True, exist_ok=True)
        p = d / "storyboard.json"
        p.write_text(json.dumps(sb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[OK] Validated & wrote {p} ({sb['aspect_ratio']})")


if __name__ == "__main__":
    main()
