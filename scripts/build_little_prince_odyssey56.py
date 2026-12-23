"""Build & validate the 56-stage, 13-realm, 6-ending Little Prince Grand Odyssey across 5 Slurm GPU packs."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector  # noqa: E402

MV_STYLE = (
    "minimalist pastel isometric Monument Valley storybook illustration, crisp matte Escher geometry, "
    "ivory, coral-pink, lavender, turquoise, sunlit gold and midnight indigo accents"
)


def _make_pack(
    sid: str,
    title: str,
    story_input: str,
    causal_props: List[str],
    core_ops: Sequence[str],
    stages_spec: List[Dict[str, str]],
) -> Dict[str, Any]:
    n_cores = len(core_ops)
    expected = 3 * n_cores + 1
    assert len(stages_spec) == expected, f"{sid}: expected {expected} stages, got {len(stages_spec)}"
    transitions: List[Dict[str, Any]] = [{"type": "zoom_in", "scale": 2.6, "center": [0.5, 0.5]}]
    for k, op in enumerate(core_ops):
        transitions.append({"type": op, "core": k + 1, "lock_op": True})
        if k < n_cores - 1:
            transitions.append({"type": "dual_portal_out", "scale": 2.4, "center": [0.28, 0.5]})
            transitions.append({"type": "dual_portal_in", "scale": 2.4, "center": [0.72, 0.5]})
    transitions.append({"type": "zoom_out", "scale": 2.6, "center": [0.5, 0.5]})

    sb: Dict[str, Any] = {
        "id": sid,
        "title": title,
        "story_input": story_input,
        "style": MV_STYLE,
        "theme": "monument",
        "skip_palette_anchor": True,
        "causal_props": causal_props,
        "stages": [
            {
                "label": st["label"],
                "subtitle": st["subtitle"],
                "narrative_role": st["narrative_role"],
                "action_beat": st.get("action_beat", ""),
                "narration_beats": st.get("narration_beats", [st["subtitle"]]),
                "prompt": st["prompt"],
            }
            for st in stages_spec
        ],
        "transitions": transitions,
    }
    StoryDirector.validate_storyboard(sb, expected_stages=expected, require_narrative_metadata=True)
    return sb


def build_all() -> List[Dict[str, Any]]:
    p1 = _make_pack(
        sid="lp56_p1_b612_orbit",
        title="小王子漫游记 · 上篇：B612 与近星群岛",
        story_input="小王子告别 B612 的玻璃罩红玫瑰，乘纸鹤越过星海，依次造访只爱发号施令的国王星球与沉醉掌声的虚荣者星球。",
        causal_props=["glass rose dome", "golden scarf"],
        core_ops=["rotate180", "quad_swap", "flip_v"],
        stages_spec=[
            {
                "label": "S0 · B612 火山台阶的告别",
                "subtitle": "小王子披着金色围巾站在小行星左侧，回头望向玻璃罩中微微颤动的红玫瑰",
                "narrative_role": "setup_action",
                "action_beat": "星域 I · B612 启程",
                "narration_beats": ["“再见了，我的玫瑰。”", "小王子整理好金色围巾，借着一群白色候鸟的翅膀离开 B612。"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf standing on pastel asteroid steps beside miniature volcanoes facing a glowing glass rose dome on the right",
            },
            {
                "label": "S1 · 玻璃罩里的珊瑚红玫瑰",
                "subtitle": "水晶玻璃罩下，唯一的红玫瑰正散发柔和暖光",
                "narrative_role": "core_trigger",
                "action_beat": "玫瑰低语",
                "narration_beats": ["花瓣在玻璃罩中轻轻舒展，等待他归来。"],
                "prompt": "a minimalist pastel isometric illustration of a glowing coral-red rose inside a glass dome on an ivory pedestal",
            },
            {
                "label": "S2 · 乘风振翅的白色纸鹤群",
                "subtitle": "世界倒转，玫瑰化作飞越淡紫星云的白色纸鹤群",
                "narrative_role": "core_metamorphosis",
                "action_beat": "乘风远行",
                "narration_beats": ["白色纸鹤展开翅膀，托起小王子飞向第一颗小行星。"],
                "prompt": "an isometric matte Escher illustration of white origami birds soaring upward above lavender cloud arches and turquoise sky",
            },
            {
                "label": "S3 · 星门桥：从候鸟星云到国王王座",
                "subtitle": "双拱门左接候鸟云海，右通紫红绒袍国王的赤金小行星",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 II · 造访 B325 国王星",
                "narration_beats": ["远处传来威严却孤单的叹息：“臣民啊，靠近些。”"],
                "prompt": "a minimalist pastel isometric illustration of twin pastel stone arches linking soaring origami birds on the left to a crimson royal throne platform beside a glass rose dome",
            },
            {
                "label": "S4 · 孤单国王的紫红王座",
                "subtitle": "整颗小行星都被厚重华丽的紫红王袍与赤金王冠占满",
                "narrative_role": "core_trigger",
                "action_beat": "权力的空座",
                "narration_beats": ["“我命令太阳在傍晚才落下。”国王一本正经地说道。"],
                "prompt": "a minimalist pastel isometric illustration of an ornate crimson and gold royal throne topped with a gilded crown on a tiny pastel floating pedestal",
            },
            {
                "label": "S5 · 旋转日落星盘仪",
                "subtitle": "四块星盘滑移咬合，王座化作记录黄昏与黎明的金色星象仪",
                "narrative_role": "core_metamorphosis",
                "action_beat": "日落命令",
                "narration_beats": ["星盘缓缓转动，原来真正的王权只属于懂得等待日落的人。"],
                "prompt": "an isometric matte Escher illustration of interlocking golden celestial astrolabe rings and sunset sundial steps in coral and turquoise",
            },
            {
                "label": "S6 · 星门桥：辞别国王赴虚荣剧场",
                "subtitle": "双窗框左别国王日落星盘，右现高礼帽矗立的银白剧场",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 III · 造访 B326 虚荣者星",
                "narration_beats": ["“大人们真是奇怪。”小王子带着金色围巾飞向下一颗小星。"],
                "prompt": "a minimalist pastel isometric illustration of twin celestial archways bridging a golden astrolabe on the left to a silver stage pedestal with a golden scarf banner on the right",
            },
            {
                "label": "S7 · 礼帽剧场的掌声高台",
                "subtitle": "银白剧场中央立着一顶随时准备致敬的华丽高礼帽",
                "narrative_role": "core_trigger",
                "action_beat": "独角戏舞台",
                "narration_beats": ["“崇拜我吧！”虚荣者只要听见掌声就立刻摘帽致意。"],
                "prompt": "a minimalist pastel isometric illustration of a tall silver-trimmed top hat resting on a spotlighted pastel theater podium",
            },
            {
                "label": "S8 · 镜湖倒影的空荡彩带剧场",
                "subtitle": "上下翻折，喧嚣舞台映出冷清寂静的彩带倒影长廊",
                "narrative_role": "core_metamorphosis",
                "action_beat": "掌声散尽",
                "narration_beats": ["当掌声停下，水面只剩下独自回响的风声。"],
                "prompt": "an isometric matte Escher illustration of an empty pastel theater colonnade with drifting ribbons mirrored in tranquil lavender water",
            },
            {
                "label": "S9 · 星桥回望近星群岛",
                "subtitle": "小王子站在银白星桥上，手扶玻璃玫瑰信物望向远方更幽深的星海",
                "narrative_role": "resolution_action",
                "action_beat": "离开近星群岛",
                "narration_beats": ["前方还有四颗奇特的小行星，在夜色里闪着微光。"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf standing on a silver star bridge holding a glowing glass rose dome gazing toward distant floating planets",
            },
        ],
    )

    p2 = _make_pack(
        sid="lp56_p2_asteroids_west",
        title="小王子漫游记 · 远星四重奏",
        story_input="小王子造访极速昼夜交替的掌灯人星球、数着星星的商人星球、沉默的酒鬼星球，最终在地理学家的指引下望向地球。",
        causal_props=["brass streetlamp", "parchment star atlas"],
        core_ops=["luma_invert", "rotate180", "luma_invert", "quad_swap"],
        stages_spec=[
            {
                "label": "S0 · 极速旋转的掌灯人小星",
                "subtitle": "白昼与黑夜每分钟交替一次，掌灯人守着唯一一盏铜街灯",
                "narrative_role": "setup_action",
                "action_beat": "星域 IV · B329 掌灯人星",
                "narration_beats": ["“早安！晚安！”掌灯人刚点亮灯火，白昼又追了上来。"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf beside a brass streetlamp and a parchment star atlas on a small sunlit ivory asteroid",
            },
            {
                "label": "S1 · 白昼微光中的铜街灯柱",
                "subtitle": "正午日光下，铜街灯安静立在浅白石阶中央",
                "narrative_role": "core_trigger",
                "action_beat": "日落瞬间",
                "narration_beats": ["“这是我唯一觉得不荒唐的大人，因为他关心的是灯火本身。”"],
                "prompt": "a minimalist pastel isometric illustration of a solitary antique brass streetlamp standing on sunlit ivory stone steps",
            },
            {
                "label": "S2 · 午夜星海万灯齐明",
                "subtitle": "明暗一念翻转，孤灯竟化作深蓝夜空下万千星灯照亮的码头",
                "narrative_role": "core_metamorphosis",
                "action_beat": "守灯人结局分支点",
                "narration_beats": ["整片银河化作无数盏彼此呼应的暖金星灯。"],
                "prompt": "an isometric matte Escher illustration of glowing golden star lanterns illuminating a deep midnight indigo stone terrace",
            },
            {
                "label": "S3 · 星门桥：携星灯赴商人金库",
                "subtitle": "双门左出万灯夜台，右入堆满铜算盘与星辰账本的石室",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 V · B328 商人星",
                "narration_beats": ["下一颗行星上，有人正忙着把天上的星星写进账本。"],
                "prompt": "a minimalist pastel isometric illustration of twin brass portals linking glowing midnight lanterns on the left to an ivory counting house with a brass streetlamp and parchment atlas on the right",
            },
            {
                "label": "S4 · 算盘与锁住星光的金库抽屉",
                "subtitle": "沉重金库抽屉与黄铜算盘堆成高塔，锁住冰冷数字",
                "narrative_role": "core_trigger",
                "action_beat": "拥有星星的人",
                "narration_beats": ["“五亿颗星星写进纸条锁进抽屉，它们就归我了。”"],
                "prompt": "a minimalist pastel isometric illustration of stacked brass abacus frames and locked golden ledger drawers on an ivory pedestal",
            },
            {
                "label": "S5 · 倒转破笼而出的发光玻璃星笼",
                "subtitle": "180 度翻转，沉重账本化作飞散金色星辉的透明星笼",
                "narrative_role": "core_metamorphosis",
                "action_beat": "星光不可私有",
                "narration_beats": ["“我的花每天都需要我浇水，可你对星星却毫无用处。”"],
                "prompt": "an isometric matte Escher illustration of an open crystalline birdcage releasing golden stars into a turquoise twilight sky",
            },
            {
                "label": "S6 · 星门桥：穿过雾霭酒瓶庭院",
                "subtitle": "双门左别星笼，右见被琥珀空瓶与沉默围困的 B327 星",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 VI · B327 酒鬼星",
                "narration_beats": ["沉默的酒鬼低着头，试图忘记自己的羞愧。"],
                "prompt": "a minimalist pastel isometric illustration of twin stone arches connecting a glowing star cage on the left to a misty courtyard with amber glass bottles and a parchment atlas on the right",
            },
            {
                "label": "S7 · 琥珀空瓶环绕的孤寂石阶",
                "subtitle": "昼光下，琥珀玻璃瓶静静列在沉寂石阶之间",
                "narrative_role": "core_trigger",
                "action_beat": "无言的循环",
                "narration_beats": ["空瓶里盛满往事的回声，却映不出半点星光。"],
                "prompt": "a minimalist pastel isometric illustration of amber glass bottles lined up along sunlit coral stone steps",
            },
            {
                "label": "S8 · 雨夜清澈镜水中的蓝月石阶",
                "subtitle": "明暗翻转，沉闷空瓶化作午夜蓝雨洗净后的清澈月光阶梯",
                "narrative_role": "core_metamorphosis",
                "action_beat": "走出迷雾",
                "narration_beats": ["夜雨落下，把沉重的心事冲刷成澄澈的蓝。"],
                "prompt": "an isometric matte Escher illustration of rain-washed midnight blue stone stairs reflecting a bright silver crescent moon",
            },
            {
                "label": "S9 · 星门桥：推开地理学家的羊皮卷殿堂",
                "subtitle": "双框左离月夜石阶，右展铺满羊皮海图与铜灯的 B330 高塔",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 VII · B330 地理学家星",
                "narration_beats": ["“什么是‘转瞬即逝’？”地理学家提醒他，花朵终会凋零。"],
                "prompt": "a minimalist pastel isometric illustration of twin marble archways linking moonlit blue steps on the left to a grand scholar library with a parchment atlas and brass lamp on the right",
            },
            {
                "label": "S10 · 羊皮星图与未曾踏足的典籍山",
                "subtitle": "四方典籍与羊皮地图静卧在地理学家的石桌四隅",
                "narrative_role": "core_trigger",
                "action_beat": "永恒与瞬逝",
                "narration_beats": ["“我推荐你去地球看看，那颗行星名声很响亮。”"],
                "prompt": "a minimalist pastel isometric illustration of four stacks of leather books and unrolled parchment star maps on an ivory oak library table",
            },
            {
                "label": "S11 · 四块重组为蔚蓝旋转地球仪",
                "subtitle": "2×2 滑块严丝合缝合拢，地图拼出悬浮于星海中的蔚蓝地球",
                "narrative_role": "core_metamorphosis",
                "action_beat": "地球坐标显现",
                "narration_beats": ["海洋与大陆在眼前旋转，撒哈拉的金色沙海正等待他的降落。"],
                "prompt": "an isometric matte Escher illustration of a luminous turquoise and ivory terrestrial globe suspended above golden celestial rings",
            },
            {
                "label": "S12 · 地球引力星门前的深思",
                "subtitle": "小王子握紧铜灯与星图望向蔚蓝地球，心里却挂念着独自留守的玫瑰",
                "narrative_role": "resolution_action",
                "action_beat": "降临地球前夜",
                "narration_beats": ["“我的玫瑰是转瞬即逝的……”他纵身跃入地球的夜空。"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf holding a brass streetlamp and parchment atlas standing before a glowing blue Earth portal",
            },
        ],
    )

    p3 = _make_pack(
        sid="lp56_p3_earth_desert_roses",
        title="小王子漫游记 · 撒哈拉、千朵玫瑰与麦田",
        story_input="小王子降落在撒哈拉沙漠遇见修飞机的飞行员，画下箱子里的小羊后走进五千朵玫瑰花园，又在金色麦田驯服了赤狐。",
        causal_props=["wooden sheep box", "golden wheat sheaf"],
        core_ops=["rotate180", "luma_invert", "rotate180"],
        stages_spec=[
            {
                "label": "S0 · 撒哈拉坠机沙海与飞行员",
                "subtitle": "广袤金色沙丘上停着折翼双翼飞机，小王子正请求画一只小绵羊",
                "narrative_role": "setup_action",
                "action_beat": "星域 VIII · 撒哈拉初遇",
                "narration_beats": ["“请给我画一只绵羊！”", "飞行员画了一只带孔的木箱：“你要的绵羊就在里面。”"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf beside a pastel biplane on sweeping Sahara sand dunes next to a wooden sheep box",
            },
            {
                "label": "S1 · 折断的琥珀木质螺旋桨",
                "subtitle": "烈日下，坏掉的飞机螺旋桨斜插在温暖沙丘中",
                "narrative_role": "core_trigger",
                "action_beat": "等待修好翅膀",
                "narration_beats": ["水只够喝八天了，飞行员必须修好发动机。"],
                "prompt": "a minimalist pastel isometric illustration of a weathered amber biplane propeller resting on sunlit golden Sahara sand",
            },
            {
                "label": "S2 · 180°翻出木箱里熟睡的小绵羊",
                "subtitle": "世界倒转，螺旋桨竟化作木箱窗口里安睡的卷毛小绵羊",
                "narrative_role": "core_metamorphosis",
                "action_beat": "用心看见的小羊",
                "narration_beats": ["“正是我想要的那一只！你看，它睡着了。”"],
                "prompt": "an isometric matte Escher illustration of a fluffy white sleeping lamb curled inside a pastel wooden box window under soft lavender clouds",
            },
            {
                "label": "S3 · 地球三岔绿洲：玫瑰墙与麦田",
                "subtitle": "双拱门左离小羊木箱，右启漫山红玫瑰与远方金色麦田的岔路",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 IX · 五千朵玫瑰花园",
                "narration_beats": ["穿过沙漠石墙，眼前突然出现五千朵一模一样的红玫瑰……"],
                "prompt": "a minimalist pastel isometric illustration of twin desert arches linking a wooden sheep box on the left to a blooming garden of coral-red roses and a golden wheat sheaf on the right",
            },
            {
                "label": "S4 · 阳光下盛开的五千朵红玫瑰",
                "subtitle": "满山玫瑰整齐盛放，令小王子一度伤心地以为自己并不富有",
                "narrative_role": "core_trigger",
                "action_beat": "动摇与眼泪",
                "narration_beats": ["“我原以为我拥有世上独一无二的花，原来只是一朵寻常玫瑰。”"],
                "prompt": "a minimalist pastel isometric illustration of lush rows of coral-red roses blooming across sunlit pastel garden terraces",
            },
            {
                "label": "S5 · 午夜月光下唯一发光的孤傲玫瑰",
                "subtitle": "明暗翻转，喧嚣花海化作深蓝月夜里唯一亮着暖光的专属玫瑰",
                "narrative_role": "core_metamorphosis",
                "action_beat": "独一无二的真谛",
                "narration_beats": ["在心底发光的，永远只有你曾倾注时间的那一朵。"],
                "prompt": "an isometric matte Escher illustration of one radiant glowing coral-red rose standing alone in a quiet midnight indigo moonlit courtyard",
            },
            {
                "label": "S6 · 玫瑰石墙通往金色麦田山坡",
                "subtitle": "双门左别月夜玫瑰，右见麦穗摇曳的秋日麦田与木箱",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 X · 金色麦田与赤狐",
                "narration_beats": ["苹果树与麦田之间，一只赤狐正在沙地边轻声呼唤。"],
                "prompt": "a minimalist pastel isometric illustration of twin stone portals bridging a moonlit rose courtyard on the left to golden wheat terraces beside a wooden sheep box on the right",
            },
            {
                "label": "S7 · 阳光石台上的金色麦捆",
                "subtitle": "束起的金色麦穗闪耀着小王子金发般的色泽",
                "narrative_role": "core_trigger",
                "action_beat": "驯服之约",
                "narration_beats": ["“如果你驯服了我，我的生活就会充满阳光。”"],
                "prompt": "a minimalist pastel isometric illustration of a large tied sheaf of golden wheat stalks standing on a sunlit harvest pedestal",
            },
            {
                "label": "S8 · 暮色石阶上端坐的赤狐",
                "subtitle": "180 度倒转，金色麦捆化作尾巴雪白的橙红赤狐",
                "narrative_role": "core_metamorphosis",
                "action_beat": "狐狸的秘密",
                "narration_beats": ["“只有用心才能看清。你为你玫瑰花费的时间，才使她如此重要。”"],
                "prompt": "an isometric matte Escher illustration of a seated orange-copper fox with a white-tipped tail resting on lavender twilight stone steps",
            },
            {
                "label": "S9 · 麦浪夕阳下的约定与离别",
                "subtitle": "小王子与赤狐并肩坐在麦浪山坡看夕阳，准备启程前往雪峰与星井",
                "narrative_role": "resolution_action",
                "action_beat": "结局 II · 麦田夕阳（或携羁绊继续）",
                "narration_beats": ["“今后我每次看金色的麦浪，都会想起你的头发。”"],
                "prompt": "a minimalist pastel isometric illustration of rolling golden wheatfield hills at sunset with a tiny figure in a golden scarf sitting beside a fox holding a golden wheat sheaf",
            },
        ],
    )

    p4 = _make_pack(
        sid="lp56_p4_peaks_train_well",
        title="小王子漫游记 · 雪峰、快车与午夜星井",
        story_input="小王子登上地球冰雪高峰听见寂寞回音，随后经过风驰电掣的星辰快车铁道，最终与飞行员一起在沙漠深处找到闪烁星光的古井。",
        causal_props=["golden pocket compass", "limestone well bucket"],
        core_ops=["quad_swap", "luma_invert", "flip_v"],
        stages_spec=[
            {
                "label": "S0 · 雪峰回音谷的冰晶山道",
                "subtitle": "小王子手持金色罗盘登上高耸雪峰，山谷却只重复着他自己的回音",
                "narrative_role": "setup_action",
                "action_beat": "星域 XI · 雪峰与星辰快车",
                "narration_beats": ["“做我的朋友吧，我很孤单……”群山却只答：“很孤单……很孤单……”"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf climbing snowy pastel mountain peaks holding a golden pocket compass beside a limestone well bucket",
            },
            {
                "label": "S1 · 四座雪峰冰晶尖塔",
                "subtitle": "寒风中四座冷白与淡紫的雪峰并立，映着荒凉天际",
                "narrative_role": "core_trigger",
                "action_beat": "冰封回音",
                "narration_beats": ["“这颗行星好干燥，好尖锐，连树枝都不肯弯一弯。”"],
                "prompt": "a minimalist pastel isometric illustration of four sharp snow-capped pastel mountain spires rising out of lavender mist",
            },
            {
                "label": "S2 · 四块合拢成午夜星辰快车",
                "subtitle": "2×2 几何滑移，雪峰瞬间重组为划破夜空的发光快车与铁道信号灯",
                "narrative_role": "core_metamorphosis",
                "action_beat": "扳道工与快车结局分叉",
                "narration_beats": ["“他们去哪儿？”“追赶什么都没有的远方，只有孩子把鼻子贴在窗玻璃上。”"],
                "prompt": "an isometric matte Escher illustration of a glowing turquoise and gold express train gliding along a starry midnight viaduct past signal lamps",
            },
            {
                "label": "S3 · 星门桥：从铁道信号灯赴沙漠古井",
                "subtitle": "双框左别快车信号灯，右现撒哈拉深处静默等待的石灰岩古井",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 XII · 沙漠星环神井",
                "narration_beats": ["“沙漠之所以美丽，是因为它在某个角落藏着一口井。”"],
                "prompt": "a minimalist pastel isometric illustration of twin railway signal arches linking an express train viaduct on the left to a desert courtyard with a limestone well bucket and golden compass on the right",
            },
            {
                "label": "S4 · 烈日白昼的洁白石灰岩古井",
                "subtitle": "正午沙海之中，洁白古井架着木滑轮，井水映出碧蓝晴空",
                "narrative_role": "core_trigger",
                "action_beat": "干渴尽头",
                "narration_beats": ["滑轮吱呀响起，像是沉睡许久的风铃被唤醒。"],
                "prompt": "a minimalist pastel isometric illustration of a white limestone desert well with wooden pulley and turquoise water under bright noon sun",
            },
            {
                "label": "S5 · 午夜金色星环神井",
                "subtitle": "明暗翻转，白昼古井化作深蓝夜空下流转金色行星光环的神井",
                "narrative_role": "core_metamorphosis",
                "action_beat": "星光泉水",
                "narration_beats": ["“这口井的水不是普通的水，它诞生于星空下的长途跋涉。”"],
                "prompt": "an isometric matte Escher illustration of a radiant golden-ringed well glowing beneath a deep midnight starry sky",
            },
            {
                "label": "S6 · 星井水桶与沙壁倒影长廊",
                "subtitle": "双圆镜左映神井清泉，右照通往天际的沙岩倒影阶梯",
                "narrative_role": "causal_bridge",
                "action_beat": "周年之夜将至",
                "narration_beats": ["一年前小王子降落的那颗星，今晚正好悬在古井正上方。"],
                "prompt": "a minimalist pastel isometric illustration of twin circular portals showing a golden-ringed well on the left and desert sandstone stairs with a limestone bucket and golden compass on the right",
            },
            {
                "label": "S7 · 沙海石壁与静置铜桶",
                "subtitle": "金色沙岩台地上，盛满星水的铜桶映出整片银河",
                "narrative_role": "core_trigger",
                "action_beat": "微光约定",
                "narration_beats": ["一条金色小蛇在沙壁下闪过微光，那是回到星星的阶梯。"],
                "prompt": "a minimalist pastel isometric illustration of sunlit desert sandstone steps with a shining brass water bucket at the center",
            },
            {
                "label": "S8 · 镜面翻转的星河归途阶梯",
                "subtitle": "上下镜像翻折，石阶在水光中延展成直通 B612 的银河天梯",
                "narrative_role": "core_metamorphosis",
                "action_beat": "星辰归途开启",
                "narration_beats": ["“这具躯壳太沉重了，我没法带着它回到那么远的星球。”"],
                "prompt": "an isometric matte Escher illustration of an upside-down luminous celestial staircase ascending into deep indigo Milky Way clouds",
            },
            {
                "label": "S9 · 星空石墙上金色闪光的一瞬",
                "subtitle": "小王子站在石墙边缘回望飞行员与罗盘，准备跃入三条不同命运的 B612 归途",
                "narrative_role": "resolution_action",
                "action_beat": "五重命运分叉枢纽",
                "narration_beats": ["“今晚看天空吧！在五亿颗星星里，有一颗会替我微笑。”"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf standing on a desert stone wall beside a golden pocket compass gazing up at a glowing Milky Way staircase",
            },
        ],
    )

    p5 = _make_pack(
        sid="lp56_p5_b612_returns",
        title="小王子漫游记 · 终章：归途与玫瑰的双重命运",
        story_input="重返 B612 后迎来两种截然不同的命运：若曾忘记给玻璃罩添火，玫瑰会凋零化为新生花种；若铭记狐狸的守护，玫瑰会在星夜永远盛放；而地球上的飞行员也听见了五亿颗星铃的笑声。",
        causal_props=["glass rose dome", "brass watering can"],
        core_ops=["rotate180", "luma_invert", "quad_swap", "rgb_cycle"],
        stages_spec=[
            {
                "label": "S0 · 重返寒霜笼罩的 B612",
                "subtitle": "迟归的小王子踏上覆满淡紫夜霜的 B612，心急奔向玻璃罩",
                "narrative_role": "setup_action",
                "action_beat": "星域 XIII-A · 枯萎分线",
                "narration_beats": ["火山安静地熄了火，玻璃罩里一片寂静。"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf walking across frost-tinted pastel B612 steps toward a dim glass rose dome beside a brass watering can",
            },
            {
                "label": "S1 · 玻璃罩中垂首凋零的玫瑰",
                "subtitle": "最后一片珊瑚红花瓣轻落在象牙石台上，化作金色星尘",
                "narrative_role": "core_trigger",
                "action_beat": "枯萎的玫瑰",
                "narration_beats": ["“我曾经太年轻，还不懂得如何去爱她。”"],
                "prompt": "a minimalist pastel isometric illustration of a wilted crimson rose shedding golden petals inside a misty glass dome on an ivory pedestal",
            },
            {
                "label": "S2 · 180°化作破土新芽与金色花种",
                "subtitle": "世界倒转，凋零花瓣化作火山沃土里苏醒的翡翠新芽",
                "narrative_role": "core_metamorphosis",
                "action_beat": "结局 IV · 枯萎与新生守望",
                "narration_beats": ["离别不是终结，新种的幼苗正继承着那份独一无二的温柔。"],
                "prompt": "an isometric matte Escher illustration of tender emerald sprouts and glowing golden seeds rising from warm pastel asteroid soil",
            },
            {
                "label": "S3 · 晨曦门：如果始终用心守护呢？",
                "subtitle": "双拱门左别新生幼苗的守望，右展晨曦沐浴、生机勃勃的 B612",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 XIII-B · 盛放分线",
                "narration_beats": ["若把狐狸的秘密与星井之水一并带回，B612 会迎来怎样的清晨？"],
                "prompt": "a minimalist pastel isometric illustration of twin morning archways linking emerald rose sprouts on the left to a sunlit pastel rose terrace with a brass watering can on the right",
            },
            {
                "label": "S4 · 晨光玻璃罩里盛放的红玫瑰",
                "subtitle": "浇下星井清泉，珊瑚红玫瑰在朝阳里骄傲而温柔地盛放",
                "narrative_role": "core_trigger",
                "action_beat": "重逢与灌溉",
                "narration_beats": ["“我就知道你会回来的，我可不害怕小老虎。”玫瑰微笑着说。"],
                "prompt": "a minimalist pastel isometric illustration of a vibrant blooming coral-red rose inside a sunlit crystal glass dome",
            },
            {
                "label": "S5 · 午夜星辉中永不凋谢的玫瑰圣殿",
                "subtitle": "明暗翻转，晨光花罩化作满天星河映照的永恒玫瑰圣殿",
                "narrative_role": "core_metamorphosis",
                "action_beat": "结局 V · 盛放永驻",
                "narration_beats": ["黑夜无法令她褪色，整颗 B612 都成为玫瑰的星光花园。"],
                "prompt": "an isometric matte Escher illustration of a radiant eternal coral-red rose glowing beneath a starry midnight indigo dome",
            },
            {
                "label": "S6 · 星门桥：隔空相望的地球沙漠夜空",
                "subtitle": "双圆框左守 B612 永放玫瑰，右连地球撒哈拉仰望星空的飞行员",
                "narrative_role": "causal_bridge",
                "action_beat": "星域 XIII-C · 隐藏真结局",
                "narration_beats": ["六年过去了，飞行员总在沙漠夜空下听见星星的笑声。"],
                "prompt": "a minimalist pastel isometric illustration of twin starlight portals connecting a glowing midnight rose on the left to Sahara dunes with a brass watering can and wooden sheep box on the right",
            },
            {
                "label": "S7 · 撒哈拉星空下的小羊画箱",
                "subtitle": "四方沙丘之间，带孔木箱安静守候在沙海中央",
                "narrative_role": "core_trigger",
                "action_beat": "小羊与嘴套的牵挂",
                "narration_beats": ["“小羊到底有没有吃掉那朵玫瑰呢？”"],
                "prompt": "a minimalist pastel isometric illustration of a wooden sheep box resting under midnight Sahara stars surrounded by four quiet sand dunes",
            },
            {
                "label": "S8 · 五亿颗会发笑的金色星铃银河",
                "subtitle": "四块沙丘重组为悬满五亿只金色星铃的璀璨银河",
                "narrative_role": "core_metamorphosis",
                "action_beat": "五亿铃铛回响",
                "narration_beats": ["每一颗星星都化作会轻轻发笑的金色铃铛！"],
                "prompt": "an isometric matte Escher illustration of five hundred million glowing golden star bells chiming across a swirling indigo Milky Way",
            },
            {
                "label": "S9 · 星铃桥：听见夜空的微笑",
                "subtitle": "双拱门左连五亿金色星铃银河，右启晨光初醒的翡翠山谷",
                "narrative_role": "causal_bridge",
                "action_beat": "双星共鸣",
                "narration_beats": ["“因为宇宙里某处有一朵我们看不见的玫瑰，所以夜空才会如此美丽。”"],
                "prompt": "a minimalist pastel isometric illustration of twin starlight arches bridging chiming golden star bells on the left to emerald morning hills beside a glass rose dome on the right",
            },
            {
                "label": "S10 · 星铃下的双星守望",
                "subtitle": "夜空金铃随风轻响，温柔照亮沙海与遥远天际",
                "narrative_role": "core_trigger",
                "action_beat": "星光色韵共鸣",
                "narration_beats": ["只要抬头仰望，夜空就会回答所有的思念。"],
                "prompt": "a minimalist pastel isometric illustration of golden starlight bells chiming over indigo dunes and coral horizon clouds",
            },
            {
                "label": "S11 · 翡翠晨露中的星光花海",
                "subtitle": "色调流转，靛蓝星铃化作翡翠清晨里漫山闪烁的星星花瓣",
                "narrative_role": "core_metamorphosis",
                "action_beat": "万物生机共鸣",
                "narration_beats": ["地球的晨露与 B612 的朝霞在同一刻彼此呼应。"],
                "prompt": "an isometric matte Escher illustration of luminous emerald and turquoise morning starflowers blooming across soft mint hills",
            },
            {
                "label": "S12 · 双星重逢：宇宙最温柔的童话",
                "subtitle": "右侧飞行员与小羊望向夜空，左侧 B612 的小王子与盛放玫瑰微笑招手",
                "narrative_role": "resolution_action",
                "action_beat": "隐藏真结局 VI · 双星相望",
                "narration_beats": ["“如果你们经过非洲沙漠，请停留片刻——如果你们遇见一个金色头发的孩子，请务必写信告诉我，他回来了。”"],
                "prompt": "a minimalist pastel isometric illustration of a tiny figure in a golden scarf beside a blooming glass rose dome and brass watering can on a floating asteroid waving across starry space toward desert dunes",
            },
        ],
    )
    return [p1, p2, p3, p4, p5]


def main() -> None:
    out_stories = ROOT / "outputs" / "stories"
    packs = build_all()
    total_stages = sum(len(sb["stages"]) for sb in packs)
    for sb in packs:
        d = out_stories / sb["id"]
        d.mkdir(parents=True, exist_ok=True)
        p = d / "storyboard.json"
        p.write_text(json.dumps(sb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[OK] {sb['id']}: {len(sb['stages'])} stages -> {p}")
    print(f"TOTAL_ODYSSEY_STAGES={total_stages}")


if __name__ == "__main__":
    main()
