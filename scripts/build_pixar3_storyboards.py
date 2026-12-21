"""Build & strictly validate 3 v7 narrative-layered storyboards (Encanto, Finding Nemo, Toy Story)."""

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
    causal_props: List[str],
    op1: str,
    op2: str,
    stages_spec: List[Dict[str, str]],
) -> Dict[str, Any]:
    assert len(stages_spec) == 7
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
        "transitions": [
            {"type": "zoom_in", "scale": 2.0, "center": [0.5, 0.5]},
            {"type": op1, "core": 1},
            {"type": "dual_portal_out", "scale": 2.4, "center": [0.28, 0.5]},
            {"type": "dual_portal_in", "scale": 2.4, "center": [0.72, 0.5]},
            {"type": op2, "core": 2},
            {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
        ],
    }


def build_all() -> List[Dict[str, Any]]:
    encanto = _make_7stage(
        sid="encanto_living_tiles",
        title="魔法满屋：活砖阶梯与晚风山谷",
        story_input=(
            "我站在门廊的红砖地上，脚下的地砖微微震动，像琴键一样一排排整齐地向上翻折、错位。"
            "墙上的彩色瓷砖顺着裂缝滑落，在半空中排成一条悬浮的石阶。"
            "我踏上阶梯向上奔跑，身后的客厅木梁如风琴般折叠收拢，屋顶的瓦片向两侧滑开，露出被夕阳染成橘红色的天空。"
            "等我跑完最后一级，悬空的砖石在同一瞬间轻轻落回原位，在脚下拼出一条通往山谷的鹅卵石小径，四周原本紧闭的木窗全部敞开，灌满了山间的晚风。"
        ),
        style="warm storybook oil painting, terracotta red, hand-painted ceramic mosaic, golden sunset",
        causal_props=["painted ceramic tiles", "terracotta roof tiles", "wooden windows"],
        op1="quad_swap",
        op2="transpose",
        stages_spec=[
            {
                "subtitle": "门廊红砖微微震动如琴键翻折，墙面彩色瓷砖滑落半空",
                "narrative_role": "setup_action",
                "prompt": (
                    "an oil painting of a vibrant Colombian casita porch where red brick floor tiles ripple upward "
                    "like piano keys while colorful painted ceramic tiles slide off the plaster wall into midair under warm afternoon light"
                ),
            },
            {
                "subtitle": "门廊红砖与彩绘瓷砖整齐错位翻折",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of colorful painted ceramic tiles and red porch bricks tilting upward in rhythmic golden sunlight, terracotta and sunset amber",
            },
            {
                "subtitle": "悬浮半空旋转延伸的彩砖石阶",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a floating spiral staircase made of hovering stone steps climbing into warm glowing dust, terracotta and sunset amber",
            },
            {
                "subtitle": "双扇雕花木拱门连起向上奔跑的悬浮石阶与折叠收拢的客厅木梁",
                "narrative_role": "causal_bridge",
                "prompt": (
                    "an oil painting of twin carved wooden casita arches framing a floating stone staircase on the left "
                    "and folding accordion timber rafters beneath parting terracotta roof tiles on the right"
                ),
            },
            {
                "subtitle": "屋顶赤陶瓦片向两侧滑开，露出橘红色夕阳天空",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of parting terracotta roof tiles opening wide to reveal a glowing orange sunset sky, warm amber and valley twilight",
            },
            {
                "subtitle": "悬空砖石落回脚下，拼出通往山谷的鹅卵石小径",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a winding cobblestone footpath leading down into a lush twilight mountain valley, warm amber and valley twilight",
            },
            {
                "subtitle": "四周木窗全部敞开，山间晚风吹拂着通往山谷的鹅卵石小径与安详古宅",
                "narrative_role": "resolution_action",
                "prompt": (
                    "an oil painting of wide open wooden windows around a glowing hillside house as evening valley breeze sweeps "
                    "across a finished cobblestone path of settled painted ceramic tiles and terracotta roof tiles toward sunset peaks"
                ),
            },
        ],
    )

    nemo = _make_7stage(
        sid="finding_nemo_escape",
        title="海底总动员：气泡诊所与珊瑚海",
        story_input=(
            "我贴在玻璃壁的内侧，眼前是一间安静干燥的牙科诊所，空气中漂浮着细小的灰尘，墙上的挂钟秒针走得又慢又响。"
            "我顺着角落里一根细小的塑料气泡管向上游动，细密的气泡在玻璃上炸开，模糊了外面锐利的桌角与白墙。"
            "随着一声闷响，我撞开顶端松动的滤网，跌入一条漆黑狭窄的金属排水管。"
            "冰凉的水流猛地推着我向前加速，管道壁上的铁锈在飞逝中连成模糊的暗红线条，尽头一道不断扩大的蔚蓝光斑猛地张开，将我直接抛进了阳光穿透、鱼群翻涌的宽阔珊瑚海。"
        ),
        style="luminous cinematic oil painting, translucent aquarium turquoise vs rusty crimson iron and sunlit coral sea",
        causal_props=["aquarium bubble tube", "metal drainpipe", "coral reef"],
        op1="hybrid",
        op2="luma_invert",
        stages_spec=[
            {
                "subtitle": "贴在鱼缸玻璃壁内侧，凝视安静干燥的牙科诊所、微尘与墙上挂钟",
                "narrative_role": "setup_action",
                "prompt": (
                    "an oil painting from inside a clear aquarium looking out through glass at a quiet dry dental clinic "
                    "with floating sunlit dust motes, a slow ticking wall clock, and a plastic aquarium bubble tube in the corner"
                ),
            },
            {
                "subtitle": "细密晶莹的气泡沿玻璃壁密集炸开",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of thousands of tiny sparkling air bubbles and fine translucent water droplets densely coating glass underwater",
            },
            {
                "subtitle": "隔水虚焦浮现的牙科诊所白色挂钟与锐利灯光轮廓",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a bold glowing white round wall clock silhouette looming behind dark aquarium water",
            },
            {
                "subtitle": "双圆形舷窗左连气泡管与松动滤网、右通漆黑狭窄的金属排水管",
                "narrative_role": "causal_bridge",
                "prompt": (
                    "an oil painting of twin circular portholes bridging a rising plastic aquarium bubble tube beside a loose filter grate "
                    "on the left into a dark narrow rusty metal drainpipe rushing with cold water on the right"
                ),
            },
            {
                "subtitle": "漆黑锈红金属排水管内急流飞逝，尽头亮起光斑",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting inside a dark rusty metal drainpipe with streaking crimson iron walls rushing toward a glowing circular exit",
            },
            {
                "subtitle": "阳光穿透、热带鱼群翻涌的宽阔珊瑚海",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a sunlit vibrant coral reef seabed teeming with bright tropical fish beneath shimmering ocean rays",
            },
            {
                "subtitle": "从高处金属排水口一跃而出，投入阳光万丈、鱼群穿梭的辽阔珊瑚大海",
                "narrative_role": "resolution_action",
                "prompt": (
                    "an oil painting of a vast sunlit ocean coral reef teeming with swirling schools of colorful fish "
                    "bursting free below a gleaming metal drainpipe outlet under golden sunbeams"
                ),
            },
        ],
    )

    toy_story = _make_7stage(
        sid="toy_story_paper_plane",
        title="玩具总动员：地板攀绳与纸飞机飞翔",
        story_input=(
            "我贴着冰冷的木地板，视线里只有一双双放大了数倍的棕色鞋底和如柱子般矗立的桌腿，床单边缘垂下来，像一面昏黄的幕布。"
            "随着一阵急促的脚步声远离，我顺着拖在地板上的红色毛线一路向上攀爬，桌脚渐渐被甩在下方，书桌表面的台灯、铅笔和草稿纸像平铺的沙盘一样展开。"
            "我站上窗台边缘，借着窗外吹进来的穿堂风跃上一架折叠整齐的纸飞机，整间卧室瞬间在下方倾斜、后退，窗框外的蓝天和修剪整齐的草坪顺着机翼迎面铺开。"
        ),
        style="miniature scale storybook oil painting, warm bedroom wood ochre, crimson yarn, crisp paper white and sky blue",
        causal_props=["red yarn thread", "folded paper airplane", "bedroom window"],
        op1="transpose",
        op2="transpose",
        stages_spec=[
            {
                "subtitle": "贴着冰冷木地板仰望巨大棕色鞋底、如柱桌腿与拖地的红色毛线",
                "narrative_role": "setup_action",
                "prompt": (
                    "an oil painting from a tiny low floor perspective looking up at giant brown shoe soles, towering wooden table legs, "
                    "a hanging cream bedsheet curtain, and a trailing red yarn thread on cold floorboards"
                ),
            },
            {
                "subtitle": "巨大木桌腿旁垂落摇曳的鲜红毛线",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of towering wooden table legs beside a dangling crimson red yarn thread in warm room light, wood ochre and sky blue",
            },
            {
                "subtitle": "书桌上如沙盘般铺开的发光台灯、黄色铅笔与草稿纸",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a glowing brass desk lamp, yellow wooden pencils, and scattered sketch papers on a tabletop, wood ochre and sky blue",
            },
            {
                "subtitle": "双重木窗画框左接缠绕红毛线的书桌沙盘、右连窗台边缘待飞的白色纸飞机",
                "narrative_role": "causal_bridge",
                "prompt": (
                    "an oil painting of twin sunlit wooden frames showing a red yarn thread climbing onto a pencil-strewn study desk "
                    "on the left and a crisp folded paper airplane perched on an open bedroom window sill on the right"
                ),
            },
            {
                "subtitle": "窗台边缘迎着穿堂风停驻的折纸白飞机",
                "narrative_role": "core_trigger",
                "prompt": "an oil painting of a crisp white folded paper airplane poised on a sunlit wooden window sill, sky blue and warm sunlit cream",
            },
            {
                "subtitle": "倾斜后退的卧室窗口外铺开的晴朗蓝天与绿草坪",
                "narrative_role": "core_metamorphosis",
                "prompt": "an oil painting of a tilted sunlit bedroom window opening onto bright blue sky and manicured green lawn, sky blue and warm sunlit cream",
            },
            {
                "subtitle": "乘着白色纸飞机掠过倾斜后退的卧室窗口，蓝天与翠绿草坪顺着机翼迎面铺开",
                "narrative_role": "resolution_action",
                "prompt": (
                    "an oil painting of a tiny rider soaring on a white folded paper airplane gliding out past a tilting bedroom window "
                    "with a trailing red yarn thread toward boundless blue sky and sunlit green backyard lawn"
                ),
            },
        ],
    )

    specs = [encanto, nemo, toy_story]
    out_dir = ROOT / "outputs" / "storyboards_v7"
    out_dir.mkdir(parents=True, exist_ok=True)
    for sb in specs:
        StoryDirector.validate_storyboard(sb, expected_stages=7, require_narrative_metadata=True)
        audit = StoryDirector.audit_narrative_coherence(sb)
        ov1 = StoryDirector.audit_prompt_overlap(sb["stages"][1]["prompt"], sb["stages"][2]["prompt"])
        ov4 = StoryDirector.audit_prompt_overlap(sb["stages"][4]["prompt"], sb["stages"][5]["prompt"])
        print(
            f"[VALIDATED] {sb['id']} op1={sb['transitions'][1]['type']}(ov={ov1:.2f}) "
            f"op2={sb['transitions'][4]['type']}(ov={ov4:.2f}) prop_hits={audit['stage_prop_hits']}"
        )
        (out_dir / f"{sb['id']}.json").write_text(json.dumps(sb, indent=2, ensure_ascii=False), encoding="utf-8")
    return specs


if __name__ == "__main__":
    build_all()
