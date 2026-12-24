# DreamWarp `luma_invert` 正交亮度反相改进方案与经典故事 Prompt 报告

> **历史专题档案**：记录 `luma_invert` 与负 Margin 护栏的设计推导与实测数据；最新全局架构请参见 [README.md](../README.md) 与 [EVOLUTION.md](EVOLUTION.md)。

## 一、问题定位：为什么 `color_invert` 有时自然，有时变成“荧光蓝鬼屋”？

1. **RGB 直接反相（$x \mapsto 1 - x$）的色相畸变**
   - 仅当两视图恰好落在“浅白蓝雾 $\leftrightarrow$ 深靛蓝夜+暖金灯火”互补色对时，反相才自然（如《千与千寻》`S1 -> S2`）。
   - 《枕中记》原版 `S4` 要求 `"radiant crimson imperial banquet hall"`（大面积高饱和朱红大殿）。直接反相后，朱红 `(0.90, 0.15, 0.10)` 在数学上必然映成**高饱和荧光青（Neon Cyan）** `(0.10, 0.85, 0.90)`，导致 `S5` 庭院荧光像素占比高达 **`50.21%`**。
2. **外绘边界色彩匹配的“跨幕染色”**
   - 进入 `S5 -> S6 (zoom_out)` 回到寒舍时，旧版 `boundary_ring_lab_match(alpha=0.55)` 将 `S5` 边缘的青蓝 Lab 均值同步给 `S6`，使整间木屋进一步恶化为 **`59.32%` 荧光青像素**。
3. **旧选择器缺乏真实感约束**
   - 旧版只评判语义与混淆度，不惩罚反常荧光色彩，使得 `S5` 虽呈荧光鬼屋仍拿高分（真实感正负锚点差 `-1.34`）。

---

## 二、最终采用方案：`luma_invert` 正交算子 + 防荧光护栏（方案 B）

为了在**保留朱红大殿等丰富色彩语义**的前提下彻底消灭“荧光蓝鬼屋”，我们最终选定并保留了以下 3 项协同改进：

1. **自研正交亮度反相算子 `luma_invert`（[if_anagrams.py](../dreamwarp/if_anagrams.py) · [pixel_sr.py](../dreamwarp/pixel_sr.py) · [shader.js](../web/shader.js)）**
   - 沿像素空间灰度轴 $\mathbf{1}=(1,1,1)$ 做 **Householder 镜面反射**：
     $$T(x) = x - \frac{2}{3}(R + G + B)\mathbf{1}$$
   - **严格正交对合**：$\|H^T H - I\|_\infty = 5.30\times 10^{-8}, \det H = -1, T^{-1}=T$，完全保持高斯白噪声分布。
   - **仅翻明暗、保留色相**：对 $x=m\mathbf{1}+d$（$\sum d_i=0$），变换结果 $T(x)=-m\mathbf{1}+d$ 仅反转亮度（昼 $\leftrightarrow$ 夜），**红依然偏红、金依然偏金**，从数学根源杜绝红变青。
   - **Swin2SR 4× 超分与 WebGL2 对齐**：超分融合时投影回 $\{|m|+\|d\|_\infty \le 1\}$ 保持精确等变（12 算子误差均 $<10^{-6}$），WebGL2 端（`u_warpType == 14`）同步实现径向水波亮度反相动画。
2. **SigLIP 真实感锚点 + HSV 荧光惩罚选择器（[scorer.py](../dreamwarp/scorer.py)）**
   - 同批前向零成本评估正/负真实感锚点，并统计 HSV 高饱和荧光青/品红像素比例 `hsv_neon_ratio`，对荧光伪影候选项直接在 Stage I/II 赛马与 SDXL 外绘筛选中扣分淘汰。
3. **外绘亮度/色度解耦 + 底层弱饱和（[color_transfer.py](../dreamwarp/color_transfer.py) · [sdxl_zoom.py](../dreamwarp/sdxl_zoom.py) · [compiler.py](../dreamwarp/compiler.py)）**
   - `zoom_in / zoom_out` 邻接色彩算子时，Lab 边界对齐拆分为 **`alpha_l = 0.50, alpha_ab = 0.12`**，环绕模糊底图弱饱和 **`desaturate_ambient = 0.55`**，消除框线同时阻断青色扩散。

---

## 三、改进前后效果对比（Before vs After + 新经典《白蛇传》）

对比图见：[comparison_grid.png](../outputs/ablation_color_invert/comparison_grid.png)

| 作品 / 版本 | 核心 2 算子 | 核心语义 `[S4, S5]` | 隐藏度 $C$ | 真实感正负锚点差 (`S5 / S6`) | 荧光像素占比 `S5 / S6` | `S6` 结局语义分 / Lab $(L,a^*,b^*)$ | 罚分 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **改进前：《枕中记》原版** ([接触表](../outputs/stories/golden_millet_dream/contact_sheet.png)) | 旧 `color_invert`（无护栏） | `[24.13, 26.27]` | `0.797` | `-1.34 / +1.79` | **`50.21% / 59.32%`** | `23.15` / `(59.1, -19.1, -9.4)` | `15.00` |
| **改进后：《枕中记》终版** ([接触表](../outputs/stories/golden_millet_dream_planB/contact_sheet.png)) | **`luma_invert` + 护栏** | **`[27.84, 26.41]`** | `0.689` | **`+3.93 / +6.78`** | **`0.27% / 0.02%`** | **`28.49`** / `(37.4, +8.2, +5.3)` | **`0.00`** |
| **新经典：《白蛇传》** ([接触表](../outputs/stories/white_snake_west_lake/contact_sheet.png)) | **`luma_invert`**（赛马胜出） | `[14.46, 15.23]` | **`0.806`** | `+1.12 / +8.80` | **`0.54% / 0.01%`** | `21.80` / `(43.7, +1.8, +4.4)` | `0.45` |

- **定量跃升**：`S5` 荧光伪影从 **50.21% → 0.27%**，`S6` 全屋荧光染青从 **59.32% → 0.02%**（降幅 > 99.5%）；同时 `S4/S5` 保留正宗朱红廊柱并实现白昼↔星夜翻转，结尾 `S6` 回归温暖木屋，`CLIP` 升至 **`28.49`**。
- **《白蛇传》实测**：第一核心经赛马选出 `transpose@303`（$C=0.936$），白衣持伞女子对角翻折成西湖白莲垂柳效果极佳；第二核心 `luma_invert` 在赛马中击败带霓虹惩罚的 `color_invert`（$C=0.806$），结尾雷峰塔晚霞荷塘自然切题。

---

## 四、经典故事完整 Prompt 整理

### 1. 《枕中记：黄粱一梦》（终版 `golden_millet_dream_planB`）
| 幕次 | 算子 | 中文字幕 | 英文 Prompt |
| :---: | :--- | :--- | :--- |
| **S0** | `zoom_in` (2.0×) | 邯郸古客舍烛火微明，炉灶陶锅黄粱微沸，书生斜倚桌案 | `an oil painting of a warm candlelit wooden Handan inn interior with a steaming clay pot of yellow millet on an earthen stove and a tired scholar resting beside a ceramic pillow` |
| **S1** | `inner_circle` | 幽光流转的青花仙枕 | `an oil painting of an ornate blue-and-white porcelain pillow glowing softly under warm candlelight, deep indigo and warm gold` |
| **S2** | `dual_portal_out` | 金榜高悬的巍峨宫阙华盖 | `an oil painting of a grand golden imperial palace pavilion beneath hanging silk lanterns, deep indigo and warm gold` |
| **S3** | `dual_portal_in` | 双扇雕花朱木拱门连起金殿仙枕与灯火夜宴 | `an oil painting of twin carved wooden palace archways framing silk screens, golden imperial halls beside a lantern-lit banquet courtyard` |
| **S4** | **`luma_invert`** | 朱门金殿昼夜笙歌的盛大红灯宴饮 | `an oil painting of a radiant sunlit crimson imperial banquet hall with glowing gold lanterns and vermilion pillars` |
| **S5** | `zoom_out` (2.0×) | 繁华尽褪，暗夜寒舍庭院微霜残烟 | `an oil painting of a quiet dark midnight courtyard with silver frost mist and fading incense smoke` |
| **S6** | — | 惊醒于寒舍晨光下，炉上黄粱仍未熟透 | `an oil painting of an awakening scholar sitting upright inside a warm humble wooden inn at dawn while the clay pot of yellow millet still steams on the stove` |

### 2. 《白蛇传：断桥烟雨与金山潮涌》（`white_snake_west_lake`）
| 幕次 | 算子 | 中文字幕 | 英文 Prompt |
| :---: | :--- | :--- | :--- |
| **S0** | `zoom_in` (2.0×) | 西湖烟雨朦胧，游人撑油纸伞漫步青石断桥 | `an oil painting of misty West Lake in spring rain with weeping willows and a weathered stone arch bridge leading toward a sunlit lakeside pavilion` |
| **S1** | **`transpose`** (赛马胜出) | 细雨垂柳下撑着油纸伞的优雅白衣女子 | `an oil painting of an elegant white-robed woman holding a paper umbrella beneath weeping willows, misty jade and ivory` |
| **S2** | `dual_portal_out` | 如镜湖水中倒映的翠柳浮萍与碧波莲花 | `an oil painting of serene reflections of emerald willow branches and floating lotus blossoms on a tranquil lake, misty jade and ivory` |
| **S3** | `dual_portal_in` | 双座江南雕花月洞门遥望西湖烟雨与金山古刹 | `an oil painting of twin classical Jiangnan circular moon gates in a whitewashed garden wall framing misty West Lake willows beside a hilltop temple sanctuary` |
| **S4** | **`luma_invert`** (赛马胜出) | 暖金烛火与朱红廊柱映照的金山寺宏伟殿堂 | `an oil painting of a sunlit golden hilltop temple hall with warm vermilion eaves and glowing incense lanterns` |
| **S5** | `zoom_out` (2.0×) | 雷雨暗夜中银白浪涛翻涌拍岸的沧江水幕 | `an oil painting of towering silver-white ocean waves surging through a dark stormy midnight sea` |
| **S6** | — | 雨霁天晴，晚霞映照西湖荷塘与远处的雷峰古塔 | `an oil painting of a serene golden sunset clearing over West Lake lotus ponds with an ancient pagoda silhouetted against soft glowing clouds` |

### 3. 前序经典故事索引（[`build_classic5_storyboards.py`](../scripts/build_classic5_storyboards.py)）
- **《桃花源记：落英秘境》** ([contact_sheet](../outputs/stories/peach_blossom_spring/contact_sheet.png))：`hybrid`（桃花落英 ↔ 暮色灯火木屋）+ `transpose`（金色稻浪 ↔ 空山扁舟）
- **《杰克与魔豆：云端城堡》** ([contact_sheet](../outputs/stories/jack_and_beanstalk/contact_sheet.png))：`transpose`（参天魔豆 ↔ 黄金城堡）+ `transpose`（黄金竖琴 ↔ 倾泻金币）
- **《飞屋奇遇：云巅瀑布》** ([contact_sheet](../outputs/stories/up_floating_house/contact_sheet.png))：`rotate180`（彩球木屋 ↔ 巨嘴鸟）+ `hybrid`（满屏彩球 ↔ 发光天堂瀑布）
- **《千与千寻：油屋与海原电车》** ([contact_sheet](../outputs/stories/spirited_away/contact_sheet.png))：`color_invert`（晨光红木桥 ↔ 夜幕油屋）+ `rotate180`（海上列车 ↔ 白龙）
