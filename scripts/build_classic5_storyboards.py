"""Build & validate 7-stage (2-core) DreamWarp storyboards for 5 classic stories."""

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
) -> Dict[str, Any]:
    assert len(stages_spec) == 7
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
            {"type": op1, "core": 1},
            {"type": "dual_portal_out", "scale": 2.4, "center": [0.28, 0.5]},
            {"type": "dual_portal_in", "scale": 2.4, "center": [0.72, 0.5]},
            {"type": op2, "core": 2},
            {"type": "zoom_out", "scale": 2.0, "center": [0.5, 0.5]},
        ],
    }


def build_all() -> List[Dict[str, Any]]:
    specs: List[Dict[str, Any]] = [
        _make_7stage(
            sid="peach_blossom_spring",
            title="桃花源记：落英秘境",
            story_input=(
                "武陵渔人缘溪划舟，忽逢满林落英缤纷的桃花岸，尽头山壁微露光亮。"
                "穿过窄口后，豁然开朗出炊烟袅袅的世外村落与金色梯田。"
                "渔人离开后沿着记号再寻故道，却只见云雾漫过空山幽涧，桃花源再无踪影。"
            ),
            style="classical Chinese landscape ink and warm oil painting, luminous mist",
            op1="hybrid",
            op2="roll_x_half",
            stages_spec=[
                {
                    "subtitle": "武陵渔人缘溪划舟，两岸桃花落英漫水",
                    "prompt": "an oil painting of a lone wooden skiff gliding down a petal-strewn river toward a glowing narrow mountain cave, pink peach trees framing the rocky cliffs, misty morning light",
                },
                {
                    "subtitle": "芳草鲜美，满林繁密桃花落英掩映山谷",
                    "prompt": "an oil painting of dense pink peach blossoms and tiny green leaves filling a bright misty valley",
                },
                {
                    "subtitle": "豁然开朗，暮色山坡间亮起世外木屋灯火",
                    "prompt": "an oil painting of a glowing wooden village cottage silhouette on a dark twilight hillside",
                },
                {
                    "subtitle": "石头古桥连接隐世村舍与晨光中的金色梯田",
                    "prompt": "an oil painting of a misty stone bridge crossing a stream, cozy glowing village cottages under twilight trees, sunlit terraced fields glowing under morning mist",
                },
                {
                    "subtitle": "土地平旷，金色稻浪与温暖木檐沐浴晨晖",
                    "prompt": "an oil painting of golden terraced rice fields and warm timber eaves under amber dawn",
                },
                {
                    "subtitle": "再寻故道，空山幽涧中唯留一叶扁舟渐远",
                    "prompt": "an oil painting of a misty empty mountain gorge with a lone wooden skiff drifting in slate mist",
                },
                {
                    "subtitle": "云雾合拢群峰，唯有一片桃花随溪水飘出空山",
                    "prompt": "an oil painting of towering cloud-veiled mountain peaks closing over a quiet gorge while a fisherman watches a single pink peach petal drift away on the stream",
                },
            ],
        ),
        _make_7stage(
            sid="jack_and_beanstalk",
            title="杰克与魔豆：云端城堡",
            story_input=(
                "夜雨中小屋窗下的魔法豌豆破土而出，直入九霄云端。"
                "杰克顺着翠绿藤蔓攀上高空，发现云海之上悬浮着巨人的金色城堡。"
                "他取走金竖琴顺藤逃离，斩断魔豆后，清晨阳光照亮草地上的金蛋与家园。"
            ),
            style="storybook oil painting, rich emerald and golden light, heroic fairytale",
            op1="flip_v",
            op2="quad_swap",
            stages_spec=[
                {
                    "subtitle": "夜雨木窗外，魔法豌豆闪耀翠光直指云霄",
                    "prompt": "an oil painting of an open wooden cottage window during warm night rain, glowing magic green seeds sprouting upward into starry mist, cozy fairytale lighting",
                },
                {
                    "subtitle": "参天魔豆藤蔓盘旋而上，直穿云海",
                    "prompt": "an oil painting of a towering emerald beanstalk spiraling upward into luminous clouds, emerald and gold",
                },
                {
                    "subtitle": "云巅之上颠倒悬浮的巨人黄金城堡",
                    "prompt": "an oil painting of a majestic golden giant castle floating among glowing clouds, emerald and gold",
                },
                {
                    "subtitle": "双层云拱门贯穿金色空中城堡与流光金竖琴大厅",
                    "prompt": "an oil painting of twin radiant cloud arches spanning the upper sky, giant golden castle battlements beside a gleaming harp hall bathed in sunlight",
                },
                {
                    "subtitle": "云中大厅里泛着微光的古老黄金竖琴",
                    "prompt": "an oil painting of an ornate gleaming golden harp resting on sunlit mist, warm amber and indigo",
                },
                {
                    "subtitle": "风暴云隙间倾泻而下的万千闪耀金币",
                    "prompt": "an oil painting of shimmering coins and bright sparks cascading down stormy twilight sky, warm amber and indigo",
                },
                {
                    "subtitle": "魔豆倒伏晨光草地，金色蛋辉映温暖农舍",
                    "prompt": "an oil painting of a sunlit green farmhouse meadow at dawn, felled giant vine leaves resting on grass while radiant golden eggs gleam beside the cottage",
                },
            ],
        ),
        _make_7stage(
            sid="golden_millet_dream",
            title="枕中记：黄粱一梦",
            story_input=(
                "邯郸客舍烛火摇曳，炉上黄粱微沸，书生枕着青花瓷枕沉沉入梦。"
                "转瞬身入青云宫阙，金榜朱门繁华宴饮数十年；"
                "一朝霜雪夜醒回首，炉上那锅黄米饭竟尚未熟透。"
            ),
            style="classical Chinese silk-palette oil painting, warm candle gold vs indigo frost",
            op1="inner_circle",
            op2="color_invert",
            stages_spec=[
                {
                    "subtitle": "邯郸客舍微光中，黄粱犹在炉火之上，书生倦卧",
                    "prompt": "an oil painting of a warm candlelit ancient Handan inn with a steaming clay pot of yellow millet on the stove, a scholar resting his head on a porcelain pillow",
                },
                {
                    "subtitle": "一尊幽光流转的青花仙枕",
                    "prompt": "an oil painting of an ornate ceramic pillow glowing softly in warm candlelight, deep indigo and warm gold",
                },
                {
                    "subtitle": "黄袍华盖，登科入主巍峨金色宫阙",
                    "prompt": "an oil painting of a grand golden imperial palace pavilion under hanging silk lanterns, deep indigo and warm gold",
                },
                {
                    "subtitle": "青铜双镜照见宫阙浮华与朱红盛宴长廊",
                    "prompt": "an oil painting of twin ornate bronze mirrors framing silk palace screens, imperial golden rooftops turning into a lavish crimson feast hall",
                },
                {
                    "subtitle": "朱门金殿昼夜笙歌的盛大宴饮",
                    "prompt": "an oil painting of a radiant crimson imperial banquet hall filled with bright celebratory lanterns",
                },
                {
                    "subtitle": "繁华尽褪，清冷蓝夜庭院唯余微霜残烟",
                    "prompt": "an oil painting of a quiet moonlit courtyard with fading blue incense smoke and silver frost",
                },
                {
                    "subtitle": "惊醒于寒舍油灯下，炉中黄粱仍未熟透",
                    "prompt": "an oil painting of an awakening scholar sitting upright inside the humble Handan inn under soft dawn light while the pot of yellow millet still steams unfinished",
                },
            ],
        ),
        _make_7stage(
            sid="up_floating_house",
            title="飞屋环游记：云巅瀑布",
            story_input=(
                "彩色小木屋挂满成千上万只气球，冲破都市屋顶飞向蓝天。"
                "穿行于云海之上偶遇艳丽奇鸟，无数彩色气球在暮色中渐化作天堂瀑布，"
                "最终彩屋安然落在了南美高原瀑布旁的悬崖之巅。"
            ),
            style="vibrant storybook oil painting, sunlit cumulus clouds, rich saturation",
            op1="rotate180",
            op2="hybrid",
            stages_spec=[
                {
                    "subtitle": "彩屋冲破都市灰瓦屋檐，曳着气球腾空而起",
                    "prompt": "an oil painting of towering vintage city rooftops looking up as a cheerful painted wooden house lifts into the sunny sky beneath a bright canopy of balloons",
                },
                {
                    "subtitle": "万千彩色气球牵引着飞入碧空的彩绘木屋",
                    "prompt": "an oil painting of a painted wooden cottage lifted by a cluster of vibrant balloons in blue sky",
                },
                {
                    "subtitle": "穿云振翅而过的南美巨嘴绚丽大鸟",
                    "prompt": "an oil painting of an exotic toucan bird with vibrant plumage soaring across sunlit clouds in blue sky",
                },
                {
                    "subtitle": "两片晴空云窗一边翔鸟凌空、一边满空漫舞彩球",
                    "prompt": "an oil painting of twin sunlit cloud windows floating above warm golden mist, vibrant jungle bird wingbeats beside drifting rainbow balloons",
                },
                {
                    "subtitle": "近看漫天细碎缤纷的气球与柔雾云丝",
                    "prompt": "an oil painting of thousands of tiny colorful floating balloons and fine misty clouds filling the canvas",
                },
                {
                    "subtitle": "远观暮色暗崖间凌空垂落的发光天堂瀑布",
                    "prompt": "an oil painting of a bold luminous waterfall cascading down a dark cliff silhouette at dusk",
                },
                {
                    "subtitle": "金色晚霞里，小木屋静静停驻在天堂瀑布悬崖之巅",
                    "prompt": "an oil painting of golden sunset clouds illuminating the painted wooden house perched peacefully right beside thundering Paradise Falls atop a dramatic cliff",
                },
            ],
        ),
        _make_7stage(
            sid="spirited_away",
            title="千与千寻：油屋与海原电车",
            story_input=(
                "穿过幽静红砖隧道与青苔石阶，荒废的古镇悄然苏醒。"
                "夜幕降临，空无一人的红木桥化作灯火通明的巍峨油屋；"
                "天际泛白，红色海上列车驶过如镜的海原，白龙在落日云海间翻腾护送。"
            ),
            style="luminous anime-inspired oil painting, crimson lacquer and twilight ocean blue",
            op1="color_invert",
            op2="flip_v",
            stages_spec=[
                {
                    "subtitle": "走出红色古旧隧道，青苔石阶通向神秘小镇",
                    "prompt": "an oil painting of looking out from an ancient red brick tunnel onto mossy stone steps and overgrown lantern shrines warmed by afternoon mist",
                },
                {
                    "subtitle": "晨光微雾下空荡寂静的朱红木桥",
                    "prompt": "an oil painting of a sunlit empty red wooden bridge and misty hills under a bright pale sky",
                },
                {
                    "subtitle": "夜色合拢，万盏灯笼点亮百丈金色油屋",
                    "prompt": "an oil painting of a glowing golden bathhouse tower lit by countless lanterns in deep indigo night",
                },
                {
                    "subtitle": "朱红桥廊连起灯火油屋与夕照如镜的广阔海原",
                    "prompt": "an oil painting of ornate vermilion bridge arches overlooking glowing night lanterns beside a vast tranquil twilight ocean reflecting sunset skies",
                },
                {
                    "subtitle": "红色复古电车安静滑过如镜海面",
                    "prompt": "an oil painting of a vintage red train gliding across a calm mirror sea under sunset glow, crimson and blue",
                },
                {
                    "subtitle": "云海余晖里凌空盘旋的修长白龙",
                    "prompt": "an oil painting of a majestic white dragon coiling gracefully through swirling dusk haze, crimson and blue",
                },
                {
                    "subtitle": "海天尽头晚霞漫卷，海上电车驶向辽阔归途",
                    "prompt": "an oil painting of an endless shallow mirror ocean painted in golden sunset and twilight blue while the crimson sea train glides smoothly toward distant stars",
                },
            ],
        ),
    ]

    for sb in specs:
        raw_txt = json.dumps(sb, ensure_ascii=False)
        assert "\u65c5" not in raw_txt, f"Forbidden char found in {sb['id']}"
        validated = StoryDirector.validate_storyboard(sb, expected_stages=7)
        out_dir = ROOT / "outputs" / "stories" / validated["id"]
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "storyboard.json").write_text(
            json.dumps(validated, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"[VALIDATED] {validated['id']} ({validated['title']}) -> ops={[t['type'] for t in validated['transitions'] if t['type'] not in ('zoom_in', 'zoom_out', 'dual_portal_out', 'dual_portal_in')]}")

    return specs


if __name__ == "__main__":
    build_all()
