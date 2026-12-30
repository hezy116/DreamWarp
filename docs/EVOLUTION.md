# DreamWarp（幻梦空间）完整演进史（v1 → v6.2 · 23 阶段）

> 一句话定位：**像素空间多视图视错觉生成 + 多分辨率无边框外绘 + 60fps 2.5D WebGL2 故事互动影院**（CS172 Final Project）

---

## 总览页：23 阶段演进路线与核心成果指标

```mermaid
flowchart LR
  S1["阶段1 v1/v2→v3<br/>像素空间架构定型"] --> S2["阶段2 Iter 1<br/>强视错觉算子+隐藏度"]
  S2 --> S3["阶段3 Iter 2/3<br/>2.5D POM+AI多核导演"]
  S3 --> S4["阶段4 v4<br/>Swin2SR+M2无边框外绘"]
  S4 --> S5["阶段5 v5<br/>SigLIP赛马+2.19×提速"]
  S5 --> S6["阶段6 v6<br/>luma_invert+单文件交付"]
  S6 --> S7["阶段7 v7/v8<br/>负Margin·零跳变·22幕长片"]
  S7 --> S8["阶段8 v8<br/>四层防残缺人体护栏"]
  S8 --> S9["阶段9 v9<br/>电影字幕·新转场·DAG分支"]
  S9 --> S10["阶段10 v10-A<br/>65k发光灰尘粒子转场"]
  S10 --> S11["阶段11 v11-B<br/>纪念碑谷套件·2.5D光影"]
  S11 --> S12["阶段12 v12-C<br/>魔镜透视·画笔圈门"]
  S12 --> S13["阶段13 v2.4<br/>通用画布机关·纪念碑谷童话"]
  S13 --> S14["阶段14 v3.0<br/>5部22幕超长解谜DAG"]
  S14 --> S15["阶段15 v3.1<br/>剧情星图·拟音音效"]
  S15 --> S16["阶段16 v4.0<br/>双阶段叙事·树状分叉"]
  S16 --> S17["阶段17 v4.1<br/>语义路由·字图对齐"]
  S17 --> S18["阶段18 v5.0<br/>纯净光学空间回归"]
  S18 --> S19["阶段19 v5.1<br/>可控导演·五重画风"]
  S19 --> S20["阶段20 v5.2<br/>艺术画廊·36k星尘星球"]
  S20 --> S21["阶段21 v6.0<br/>多分辨率·56幕小王子·Pages"]
  S21 --> S22["阶段22 v6.1<br/>零硬切·2.5D防畸变·放映厅"]
  S22 --> S23["阶段23 v6.2<br/>造梦工坊·2.5D定格·星图重构"]
```

| 核心维度 | 演进成果量化指标 |
| :--- | :--- |
| **生成模型与超分** | DeepFloyd IF (64→256p) + **Swin2SR 4× 对称像素超分**（12 双射算子对称误差 `< 1e-6`） + 9-ch SDXL 1024 外绘 |
| **视错觉算法突破** | 12 种双射算子 + 频域 Hybrid；自研正交亮度反相 **`luma_invert`**（$H^TH=I$） |
| **语义与真实感筛选** | CLIP-B/32 → **SigLIP-Base-384** + 真实感锚点/HSV 惩罚 + **负 Margin 强惩罚**；《枕中记》荧光伪影 **`59.32% → 0.02%`** |
| **交互与性能工程** | Stage I Batch 零损提速 **`2.19×`**；WebGL2 缩放初始帧跳变 MAE **`20.65 → 0.22`**；`target_texture` 终态零跳变 + LRU 显存管理；单文件离线 HTML |

---

## Slide 1 · 阶段一（v1/v2 → v3）：从潜空间伪影到像素空间架构定型

- **当时的问题**：
  1. **v1 (SD 1.5 NFSD)**：采样经历 39 次 VAE 编解码往返，画面严重霓虹过饱和与“迷幻笔触”，旋转中间帧畸变。
  2. **v2 (SD 1.5 潜空间)**：VAE 潜特征（`64×64×4`）不满足像素级旋转/剪切严格等变，副视角经常塌缩为抽象色块。
  3. **工程瓶颈**：T5-XXL 在 CPU cgroup 下因线程争抢编码耗时约 25 分钟。
- **核心改进**：
  - 放弃潜空间，全面切换到 **DeepFloyd IF-I/II 纯像素空间多视角扩散** + **9 通道 SDXL 1024 空间外绘**。
  - T5-XXL 改 GPU `bfloat16` 编码并释放显存（`25 min → 2 s`）。
- **改进效果**：彻底摆脱迷幻/模糊糊画，《雪山村落 ↔ 老人》CLIP 对角分达到 **`[34.8, 34.8]`**。

| v1 (SD 1.5 NFSD · 过饱和迷幻) | v2 (SD 1.5 潜空间 · 抽象糊画) | v3 (DeepFloyd IF 像素空间 · 高清写实) |
| :---: | :---: | :---: |
| ![v1](../outputs/stage1_mvp/stage1_contact_sheet.png) | ![v2](../outputs/stage1_v2/stage1_v2_contact_sheet.png) | ![v3](../outputs/stage1_v3/stage1_v3_contact_sheet.png) |

---

## Slide 2 · 阶段二（Iter 1）：破除“AI PPT 感”——强视错觉算子与隐藏度度量

- **当时的问题**：
  1. 早期 `wave` 正弦波幅太弱、`vortex` 大振幅剪切撕裂 UNet 邻域变成灰白噪点；连续推拉镜头过多显得像“AI PPT”。
  2. 朴素 CLIP 只看正样本相似度，“背景几乎没变”也能拿高分。
- **核心改进**：
  - 淘汰弱算子，引入强几何/视觉算子：**`inner_circle`（内圆转盘）**、**`concentric_rings`（三环密码锁）**、**`hybrid`（CVPR 频域高斯高低通分解）**，并用双传送门实现零平移转场。
  - `scorer.py` 引入 $K\times K$ 混淆矩阵、对称 **Concealment Score ($C$)** 与交叉间隔 **Cross-Margin ($\Delta$)**。
- **改进效果**：`hybrid_waterfall_skull` 实现近看森林瀑布、退远/虚焦直变发光骷髅（**`C = 0.967, Δ = +10.97`**）；`rings_ship_captain` 实现帆船三环扭转重构为老船长（`C = 0.687`）。

![Iter 1 精选强算子图集](../outputs/iter1_showcase/contact_sheet.png)

---

## Slide 3 · 阶段三（Iter 2 & 3）：2.5D POM 景深视差与 AI 多核故事导演

- **当时的问题**：
  1. 初版故事导演按标点硬截断为 4 幕且会静默回退默认图，丢失长故事后半剧情；
  2. 共享背景词或引导步长失衡，导致一侧视角吞噬另一侧（如旧版 `dial_cabin_owl` 两侧都是猫头鹰轮廓）；
  3. 2D 缩放缺立体感，初版顶点置换+采样模糊出现卡顿与画面“流动”错觉。
- **核心改进**：
  - 接入自定义 DeepSeek / OpenAI 兼容 API，解锁 **4 / 7 / 10 幕动态多核编排**与**同义词互斥审计**（`audit_prompt_overlap`）+ 引导增量 **L2 范数平衡**。
  - 离线部署 `Depth Anything V2` 深度估计，WebGL2 升级纯片元 **8 步 POM 视差遮挡** + 鼠标直接按住拧动转盘 + **X-Ray 混淆矩阵透视面板**。
- **改进效果**：彻底解决视角吞噬（《棋盘温室与星洞茶杯》10 幕 3 核心完整还原），WebGL2 稳定 **60fps** 无流动畸变。

| Iter 3 视角互斥与范数平衡前后对比 | 10 幕 3 核心长故事《棋盘温室与星洞茶杯》 |
| :---: | :---: |
| ![Iter 3 Ablation](../outputs/iter3_ablation/ablation_iter3.png) | ![Checkerboard Greenhouse](../outputs/stories/checkerboard_greenhouse/contact_sheet.png) |

---

## Slide 4 · 阶段四（v4）：消除 256p 纹理断层与外绘边界方框

- **当时的问题**：
  1. 中心区（IF 256p 直接双三次放大）与外围区（SDXL 1024p）存在明显质感断层、明暗方块接缝；
  2. WebGL2 `zoom_out` 初始帧因硬切换露出方形贴片边界，亮度跳变明显。
- **核心改进**：
  - 离线部署 **Swin2SR 4× 对称像素超分**，保证超分后依然满足精确可逆变换：$I_{1024} = \frac{1}{2}(\text{SR}(I) + T^{-1}(\text{SR}(T(I))))$；
  - 提出 **M2 无边框外绘方案**：宽径向羽化掩膜 + 边界环带 CIE Lab 对齐 + 6 层拉普拉斯金字塔多频段融合；
  - 修复 WebGL2 `zoom_out` 的 `coreMask` 过渡与 `boxFeather` 算法。
- **改进效果**：四路消融（`M0 / M1 / M2 / M3`）确认 **M2 无接缝且不破坏中心保真度**；WebGL2 缩放初始帧跳变 MAE 从 **`20.65 → 0.22`**。

| M0~M3 四路无边框外绘消融对比 | WebGL2 缩放初始帧方块边界与闪烁修复 |
| :---: | :---: |
| ![Frameless Ablation](../outputs/ablation_frameless/frameless_ablation.png) | ![Zoom Fix](../outputs/ablation_frameless/zoom_transition_fix.png) |

---

## Slide 5 · 阶段五（v5）：SigLIP 语义跃迁、多算子赛马与 2.19× 零损加速

- **当时的问题**：CLIP ViT-B/32（224px）分辨力较弱导致部分故事（如旧版《小王子》`custom_f58b0b`）语义略显抽象；算子预先写死且较单一；多故事生成耗时偏长。
- **核心改进**：
  - 打分模型升级为 **`SigLIP-Base-384`**（576 tokens @ 384px）；
  - 新增 4 个高稳定全画幅双射算子 **`quad_swap / roll_x_half / rgb_cycle / transpose`**，并上线 **Stage I 64p 多算子赛马机制**；
  - 关掉注意力切片启用 PyTorch 2.5 原生 SDPA + 显存自适应真·Batch 并行（Stage I 提速 **`2.19×`**：`103.98s → 47.44s`，Stage II 提速 **`1.42×`**，完全零画质损失）。
- **改进效果**：新版《小王子 v5》三核心隐匿度提升至 **`C = 0.828 / 0.790 / 0.898`**，“飞鸟离星 / 沙漠玫瑰”等故事意象清晰可辨。

| v5 新增 4 大双射算子与 SigLIP 评测 | 旧版《小王子》对比 | 新版《小王子 v5》（多算子赛马 + M2 无缝） |
| :---: | :---: | :---: |
| ![v5 Ops](../outputs/ablation_v5/v5_ops_siglip_test.png) | ![Old Little Prince](../outputs/stories/custom_f58b0b/contact_sheet.png) | ![Little Prince v5](../outputs/stories/little_prince_v5/contact_sheet.png) |

---

## Slide 6 · 阶段六（v6 终版）：自研 `luma_invert` 正交算子根治“荧光蓝鬼屋”并单文件交付

- **当时的问题**：《枕中记》高饱和朱红大殿经旧 `color_invert` ($1-x$) 反相后变成 **`50.21%` 荧光青像素**，外绘 Lab 色彩对齐又将其进一步染色扩展，导致结尾寒舍全屋呈现 **`59.32%` 荧光青“鬼屋”**。
- **核心改进（最终采用方案 B）**：
  1. **自研 Householder 正交亮度反相算子 `luma_invert`**：$T(x)=x-\frac{2}{3}(R+G+B)\mathbf{1}$（$\|H^T H - I\|_\infty = 5.30\times 10^{-8}, \det H=-1$），严格保持高斯白噪声先验，**只反转昼夜明暗、保留红/金色相**；WebGL2（`u_warpType==14`）同步实装。
  2. **SigLIP 真实感正负锚点 + HSV 荧光惩罚**：零额外耗时淘汰畸变颜色候选图。
  3. **外绘亮度/色度解耦**：`alpha_l = 0.50, alpha_ab = 0.12` + 环绕画布弱饱和 `0.55`，阻断反相色跨幕污染。
  4. **单文件离线演示打包**：`export_standalone_html.py` 内嵌多组作品 WebP 与 WebGL2 播放器，双击 HTML 即可体验。
- **改进效果**：
  - 《枕中记》荧光占比：**`50.21% → 0.27%`**（S5）、**`59.32% → 0.02%`**（S6），保留朱红廊柱同时结局回归暖色调木屋（`CLIP 23.15 → 28.49`）；
  - 新生成经典故事《白蛇传》中，`transpose` 实现“白衣持伞女子 ↔ 西湖白莲”（**`C = 0.936`**），`luma_invert` 在赛马中击败带荧光惩罚的 `color_invert`（**`C = 0.806`**）。

| 《枕中记》`color_invert` 改进前后 2 行 4 列对比 | 新经典《白蛇传：断桥烟雨与金山潮涌》 |
| :---: | :---: |
| ![Color Invert Before After](../outputs/ablation_color_invert/comparison_grid.png) | ![White Snake](../outputs/stories/white_snake_west_lake/contact_sheet.png) |

---

## Slide 7 · 阶段七（v7 / v8）：语义隔离强化、终态零跳变与 22 幕超长故事

- **当时的问题**：
  1. 部分视错觉作品虽对角分数尚可，但出现**双语义分离度不足**（负 Margin，变换后图像与原描述分反超目标描述）；
  2. WebGL2 中核心变换终态与下一段 `stage_2.png` 切换时存在细微跳变；
  3. 22 幕超长故事中同故事核心算子容易重复扎堆（如 `rotate180` / `quad_swap` 连用），且前端多胶囊换行拥挤、跨 20 组作品切换存在纹理显存堆积。
- **核心改进**：
  1. **`scorer.py` 负 Margin 强惩罚**：对变换后语义与原描述混淆的候选施加强惩罚，显著压低双语义黏连样本的入选率。
  2. **WebGL2 `target_texture` 终态零跳变融合 + 编译期断言**：在 `shader.js` 与 `app.js` 中对终态纹理做平滑过渡融合，彻底消除段间切换闪烁。
  3. **`director.py` 叙事分层与因果信物约束 + 22 幕扩展**：将动态编排扩展至 **4 / 7 / 10 / 13 / 16 / 22 幕**，在分镜阶段保留核心动作与因果信物。
  4. **长故事算子多样性正则与显存管理**：`compiler.py` 对同故事重复算子施加 `-2.5` 惩罚；`app.js` 新增 `pruneTextureCache`（LRU 上限 96 张纹理并调用 `gl.deleteTexture` 回收显存）与单行横向滚动胶囊条；`export_standalone_html.py` 支持 `--rgb-max-size 768` 自适应压缩。
- **相关实测报告**：详见 [long_story_audit_and_improvements.md](long_story_audit_and_improvements.md)。

---

## Slide 8 · 阶段八（v8）：四层防残缺人体护栏与集群实测

- **当时的问题**：当核心视错觉图包含人物时，切块/转盘/平移算子（如 `quad_swap`、`jigsaw`、`inner_circle`、`transpose`）容易在边界截断头部或四肢，且 `64×64` 阶段缺少负向解剖引导与人体畸形淘汰机制，导致变换前后出现不完整、瘆人的人体。
- **核心改进（四层联动防护）**：
  1. **分镜与构图隔离（`director.py`）**：`audit_core_human_safety` 强制人物表演留在 SDXL 1024p 叙事幕；切块/转盘/平移类核心算子禁止出现人物；整图核心算子出现人物时必须显式约束为 `centered bust portrait`、`head-and-shoulders portrait` 或 `full-body distant silhouette`。
  2. **赛马算子池护栏（`compiler.py`）**：检测到核心幕含人物词时，自动将 Stage I 赛马池限制在安全整图算子（`rotate180` / `flip_v` / `luma_invert` / `hybrid`）。
  3. **扩散负向解剖保护（`if_anagrams.py` / `sdxl_zoom.py`）**：将 IF 无条件引导与 SDXL 默认负向提示升级为包含 `cropped head, headless, severed limbs, disembodied torso, distorted creepy face`。
  4. **SigLIP 畸形人体淘汰（`scorer.py`）**：`score_realism` 新增 `ANATOMY_POS_PROMPT` / `ANATOMY_NEG_PROMPT` 对照并计入 `anatomy_penalty`。
- **集群实测结果（`lighthouse_keeper_v8`，Slurm Job `1155016`）**：
  - `[Compiler Anatomy Guard]` 成功将含人物核心 `core_1` 限制在 `['rotate180', 'flip_v', 'luma_invert']`；
  - 7 个阶段全部取得 **`anatomy_penalty = 0.0`**（`anatomy_gap = 4.59 ~ 12.48`，`neon_ratio <= 0.0379`）；
  - `core_4`（`transpose@202`）取得 `C = 0.861, Margin = +2.82`，全片零肢体截断或畸形。

---

## Slide 9 · 阶段九（v9）：电影化字幕、多样化 WebGL2 转场与 Story DAG 分支

- **当时的问题**：长故事播报与视觉变形同框抢注意力；跨核心转场长期依赖固定推拉；线性时间轴缺乏互动抉择能力。
- **核心改进**：
  1. **电影化宽银幕字幕与呼吸节奏（`web/index.html`、`web/app.js`、`web/style.css`）**：新增顶部轻量化参数徽标 + 底部渐变宽银幕字幕条，自动穿行在幕首/幕尾自动短暂停顿（`0.75s / 0.95s`），变形中段自动淡化文字让位画面。
  2. **4 种 WebGL2 实时电影转场（`web/shader.js` `u_mode == 3`）**：实装 **`ripple_dissolve`**（径向水波折射）、**`page_curl`**（3D 书页翻折与背投影）、**`light_sweep`**（暖金光束扫掠）与 **`depth_dissolve`**（深度引导星尘消散），并支持在顶部下拉框实时切换预览。
  3. **Story DAG 分支剧情引擎（`web/app.js`、`lighthouse_branching_dag`）**：支持有向图节点状态机、画面空间传送门热区点击与键盘 `1/2` 快捷抉择、轨迹面包屑、返回分叉口重选与多结局卡片。

---

## Slide 10 · 阶段十（v10-A）：65,536 颗 GPU 发光灰尘粉碎重组粒子转场

- **当时的问题**：`depth_dissolve` 仅在片元着色器中按像素原地消融，缺乏真正飞舞的细碎发光尘埃轨迹。
- **核心改进（`web/particles.js` `DreamParticleMorph`）**：
  - 在 WebGL2 中直接渲染 **`256×256 = 65,536` 颗细碎发光粒子**，按 Depth Anything V2 深度图由近到远剥离起飞；
  - 支持 **`dust_vortex`**（星河螺旋）、**`dust_wind`**（3D 流体晚风）与 **`dust_implode`**（奇点坍缩爆发）三种轨迹，且飞行途中支持鼠标实时引力漩涡拨动。
- **新增测试故事**：`starlight_hourglass`（《星砂沙漏》，触发 `inset=56px` 边框自缩）与 `ember_phoenix_lantern`（《余烬灯笼》，`rgb_cycle C=0.951, Margin=+6.93`）。

---

## Slide 11 · 阶段十一（v11-B）：纪念碑谷主题套件与 2.5D 深度法线动态阳光

- **核心改进（`web/shader.js`、`web/monument.js`、`dreamwarp/director.py`）**：
  - **2.5D 深度法线动态阳光（`u_monumentLight`）**：基于深度图中心差分实时计算表面法线，随鼠标移动带动柔和方向阳光与阶梯高光；
  - **极简机械机关 + 弹簧磁吸 + Web Audio 八音盒音效**：拖拽旋转几何算子时触发五声音阶木琴滴答声，松手靠近端点时平滑弹簧吸附并奏响 C 大九和弦；
  - **`StoryDirector` 等轴测风格预设（`style_preset="monument_valley"`）**：从风格上彻底消除写实人脸恐怖谷。
- **新增测试故事**：`monument_impossible_spire`（《纪念碑谷：不可能尖塔与回声阶梯》，`rotate180 C=0.830` + `transpose C=0.743`）与 `monument_pastel_citadel`（《纪念碑谷：潮汐回廊与星辰方尖碑》，`quad_swap` + `color_invert C=0.964, Margin=+8.38`）。

---

## Slide 12 · 阶段十二（v12-C）：光学魔镜透视与画笔圈门自由分支交互

- **当时的问题**：虽然已具备 Story DAG 分支剧情，但用户仍需点击底部弹窗按钮来选择分支，与画面本身的探索感仍有割裂。
- **核心改进（`web/shader.js`、`web/freeform.js`、`web/app.js`）**：
  1. **光学魔镜透视（`u_magicLens` / `u_lensCenter` / `u_lensRadius`）**：在片元着色器中实现局部透视透镜，鼠标悬停可提前窥见另一视图或线索暗门；在微光锚点停留 **1.15s 注视充能**即可直接触发分支跳转。
  2. **画笔圈门（`DreamFreeformInteract`）**：在交互叠层 `#interactCanvas` 上直接用鼠标/触控手绘套索圈画传送门，自动匹配最近的场景线索锚点并进入对应分支，实现去按钮化的自由探索。
  3. **呼吸微光线索锚点**：在画布关键空间坐标（`[0.24, 0.45]`、`[0.76, 0.45]`、`[0.50, 0.72]`）渲染柔和呼吸光环提示，既保持画面纯净又引导玩家发现三条命运分支。
- **新增自由分支测试故事（7 幕 + 3 结局 DAG）**：
  - `mirror_clock_labyrinth`（《镜钟迷宫：白昼书房与星海秘门》，Job `1156200`，耗时 29m24s）：`inner_circle@202`（`C=0.734, Margin=+2.97`）与 `luma_invert@101`（`C=0.678`），触发 `inset=79px@512` 边框自缩，7 幕 `anatomy_penalty=0.0`，搭载 3 结局自由分支 DAG。
  - `monument_sky_sanctuary`（《纪念碑谷：浮空圣殿的三种命运》，Job `1156201`，耗时 30m16s）：`rotate180@101` 与 `transpose@202`，触发 `inset=82px@512` 边框自缩，7 幕 `anatomy_penalty=0.0`，结合纪念碑谷 2.5D 光影套件与 3 结局自由分支 DAG。

---

## Slide 13 · 阶段十三（v2.4）：通用画布物理机关、真粒子重组与 5 部纪念碑谷童话

- **核心改进**：
  1. **真微粒 Move / Replicate / Vanish 重组（`web/particles.js`）**：删除底图渐暗取巧，按 64 个感知色相/亮度桶精确配对像素移动、分裂复制与暗淡消散，首尾 100% 无缝微方格保亮，飞行中收细为 `1.45–2.55 px` 发光尘埃。
  2. **通用画布物理机关（`web/mechanisms.js`）**：直接从 `manifest.json` 的算子类型自动推导 5 类画面机关（旋转/翻折/滑块/脉冲/传送门），严格分离 `🎮 互动模式` 与 `🎬 自动影院`，消除点击暂停与拖拽进度条冲突；配合右键水波魔镜、点击敲碎 `mosaic_flip` 与 `depth_peel` 景深层剥离。
  3. **Story Director 一键纪念碑谷风格**：新增 `#stylePresetSelect`，任意中文故事均可直接生成等轴测纪念碑谷风格。
- **新增 5 部纪念碑谷与童话测试故事（全部 7 幕 `anatomy_penalty=0.0`）**：
  - `monument_clockwork_garden`（`1157023`）、`monument_prism_lighthouse`（`1157024`）、`little_prince_monument`（`1157025`）、`jack_beanstalk_monument`（`1157026`）、`spirited_away_monument`（`1157027`）。

---

## Slide 14 · 阶段十四（v3.0）：5 部 22 幕 7 核心超长解谜故事与跨支线伏笔 DAG

- **核心设计**：每部作品包含 **22 幕（7 个不同视错觉核心）** + **4 结局互动尾声**，构建双分叉口、正反差平行支线与跨支线持久化线索（`grants_clue` / `requires_clue`）：回溯并探索另一支线获得伏笔信物后，可解锁第 4 个「隐藏真结局」。
- **5 部史诗长片（Slurm `1157186..1157190` 全部 `COMPLETED`）**：
  - `chronos_clocktower_mystery_22`（《零点钟楼：逆流时砂与双生真凶》，`1157186`，01:25:22）
  - `monument_echoes_of_babel_22`（《纪念碑谷：巴别回声塔与遗忘之冠》，`1157187`，01:21:26）
  - `abyssal_lighthouse_paradox_22`（《深海灯塔：沉没游轮与雾中回信》，`1157188`，01:23:47）
  - `ink_scroll_nine_realms_22`（《山海长卷：墨龙觉醒与九重梦境》，`1157189`，01:21:20）
  - `monument_glass_dreamscape_22`（《纪念碑谷：琉璃梦境与逆重力学院》，`1157190`，01:25:26）

---

## Slide 15 · 阶段十五（v3.1）：交互式剧情星图手账与 Web Audio 程序化拟音套件

- **全新交互组件**：
  1. **交互式剧情星图与线索手账（`web/storymap.js`、`#storyMapBtn`）**：实时绘制当前故事的 SVG 有向分支星座图与已收集线索手账，点击任意已探索节点即可直接回溯跳转并保留跨支线线索。
  2. **程序化拟音音效与静音开关（`web/monument.js`、`#soundBtn`）**：新增琉璃碎裂声 `playGlassShatter`、魔镜水波共鸣 `playWaterShimmer`、线索拾取 `playClueChime` 与真结局解锁和弦 `playSecretUnlock`。

---

## Slide 16 · 阶段十六（v4.0）：双阶段叙事架构师、同源树状分叉编译与《小王子》重制

- **当时的问题**：长故事虽有分镜与机关，但缺少统一的主角/色调圣经与三幕情感弧线，相邻场景偶尔色调跳跃；此外，早期分支只是共享逻辑节点而非真正从同一张分叉图生长出的视觉分支，结尾也缺乏对开篇伏笔的视觉回响。
- **核心改进**：
  1. **双阶段叙事架构师（`dreamwarp/director.py`）**：新增 Pass 1 `choreograph_story_bible`（主角造型、统一 `visual_bible`、三幕弧线、`causal_props` 与视错觉隐喻链 `metaphor_chain`），指导 Pass 2 生成带分段台词节拍 `narration_beats` 的连贯剧本，并扩展 `validate_branches` 校验树状分叉拓扑。
  2. **温和全局色温锚定（`dreamwarp/color_transfer.py`）**：新增 `soft_palette_anchor(alpha_l=0.14, alpha_ab=0.32)`，在不影响核心双射校验与昼夜反相算子的前提下，让全片非核心 SDXL 镜头保持同一世界观色温。
  3. **同源树状分叉编译器（`dreamwarp/compiler.py`）**：支持 `storyboard.json` 中的 `branches` 字段，从完全同一张 `stage_{fork_stage}.png` 分叉编译多条独立分支（生成 `branch_{id}_stage_*.png` 与独立 `contact_sheet_branch_{id}.png`），并自动导出带 `grants_clue`、`requires_clue` 与 `flashback` 的 `dag`。
  4. **多节拍台词与伏笔回响卡片（`web/app.js`、`web/index.html`、`web/style.css`）**：支持 `narration_beats` 节拍点与暂停点击切换台词，并在分叉/结局幕右上角弹出 `#flashbackCard` 记忆缩略图与金句回响。
- **基准重制作品（`little_prince_remake_tree`，Slurm Job `1160939`，01:05:32）**：
  - 共享主干 `S0..S4`（B612 告别 → `rotate180` 玫瑰化纸鹤 → 一镜到底降落撒哈拉十字路口）从同一张 `stage_4.png` 分叉出 3 条视觉分支：
    - **分支 A（`fox`，`transpose`）**：金色麦田与赤狐（`C=0.719`，获得线索「狐狸的秘密」）；
    - **分支 B（`well`，`luma_invert`）**：白昼石井翻转午夜星井（`C=0.597, MAE=0.451/255`）；
    - **隐藏真结局 C（`true_return`，`quad_swap`）**：携带狐狸的秘密重返 B612 玫瑰身旁（`C=0.773`）。
  - 全片 16 张图像全部 `anatomy_penalty=0.0`，主干与全部 3 条分支核心零跳变校验通过。

---

## Slide 17 · 阶段十七（v4.1）：语义驱动场景路由与《小王子》字图对齐重制

- **当时的问题**：`v4.0` 连续多次使用 `zoom_out`（`S2 纸鹤 → S3 沙丘 → S4 路口 → A1 麦田 / B1 石井`），导致 SDXL 被中心图死死劫持而画不出麦田、古井或结局玫瑰，CLIP 分最低跌至 `10.91`；同时单幕元素过载、核心 `A2/A3` 主次轮廓失衡引发负 Margin（`-4.78`）。
- **核心改进**：
  1. **独立场景生图 `generate_scene`（`dreamwarp/sdxl_zoom.py`）**：复用已加载的 `sdxl-inpaint` 管线传入全白掩膜与 `strength=1.0`，实现零额外模型下载的 1024p 独立场景生成，彻底打破跨地点转场的中心劫持。
  2. **语义→算子硬路由与防连续 `zoom_out` 护栏（`dreamwarp/director.py`、`compiler.py`）**：同地推拉仅用单次 `zoom_in/zoom_out`（严禁连续两次 `zoom_out`）；跨地点/结局重逢改用 `standalone + transition`；新增 `_render_sdxl_with_semantic_gate`（`CLIP < 21.5` 自动追加种子重抽）。
- **《小王子》v4.1 实测（`little_prince_semantic_tree`，Slurm `1162454`，01:22:44）**：
  - `S3` 撒哈拉沙丘山脊 `CLIP=25.32`、`A1` 金色麦田山坡 `CLIP=23.68`、`B1` 沙漠石灰岩古井 `CLIP=21.62`、`C3` 重逢红玫瑰 `CLIP=25.52`；
  - `fox` 核心（麦捆 ↔ 赤狐 `rotate180`）`C=0.886, Margin=+3.88`、`well` 核心 `C=0.841, Margin=+0.50`、`true_return` 核心 `C=0.885, Margin=+3.69`；全片 15 幕 `anatomy_penalty=0.0`。

---

## Slide 18 · 阶段十八（v5.0）：回归纯净光学核心与多传送门连续空间树

- **当时的问题**：`v4.1` 引入过多独立镜头与 `page_curl` / `ripple_dissolve` 等过渡效果，反而冲淡了“中心图多语义视错觉 + 连续空间外绘拉远/拉近”的原始沉浸感；同时标准 `2.0×` 居中外绘留白偏少，容易被中心物体劫持外围构图。
- **核心改进**：
  1. **零劫持偏心多实体外绘（`dreamwarp/color_transfer.py`、`sdxl_zoom.py`）**：外绘比例提升至 `2.6×–2.8×`（释放约 `85–87%` 周围画布）并支持任意偏心坐标 `center=[cx, cy]`；采用中性外环底布 + 窄缝光晕 + 局部径向高斯权重 CIE Lab 边界对齐（`localized_boundary_lab_match`），防止核心颜色污染外围新实体。
  2. **多传送门空间树分叉（`dreamwarp/sdxl_zoom.py`、`compiler.py`、`director.py`）**：新增 `multi_portal_outpaint` 与 `fork_mode="multi_portal"`，在单张全景图的不同非对称坐标嵌入 2–3 个分支入口传送门，选分支时直接一镜 `zoom_in` 钻入对应位置，主流程实现**零 PPT 切屏**。
  3. **更强多语义核心（`dreamwarp/if_anagrams.py`、`pixel_sr.py`、`compiler.py`）**：默认 6 种子（`101..606`）并发筛选并优先正 Margin 候选；新增复合双射算子 `rot180_luma` 与 `K=3` 对称超分融合 `fuse_symmetric_sr_k`；新增零退化对称 SDXL 域对齐 `refine_anagram_views_symmetric`（`strength=0.16`），仅在 Concealment 与 Margin 双提升时采纳。
  4. **2.5D 深度连续与纯净播放器（`dreamwarp/depth.py`、`web/index.html`、`web/shader.js`）**：新增 `align_zoom_depth_maps` 对齐缩放边界深度，并在前端将 PPT 式转场全部降级为可选「实验滤镜」（默认「原片连续镜头 (推荐)」）。
- **v5.0 双旗舰测试作品实测**：
  - `little_prince_v5_spatial_tree`（Slurm `1163097`，`00:11:57`）：`core_1` SDXL 精修采纳（`C: 0.866 → 0.901`, `Margin: 2.79 → 4.95`, `MAE=0.0042/255`）；`S3` 撒哈拉三传送门全景（`CLIP=23.71`）同框嵌入纸鹤群、金色麦捆与白色古井并一镜直钻 A/B/C 三条支线；13 张图全部 `anatomy_penalty=0.0`。
  - `tri_view_chronos_observatory_v5`（Slurm `1163098`，`00:34:50`）：`K=3` 单图三视角核心（白昼日晷 ↔ `rotate180` 碧海帆船 ↔ `luma_invert` 午夜星海灯船）得分 `[19.64, 22.15, 21.52]`（`MAE=0.1467 / 0.4106`），首尾外绘 `S0=22.35`、`S4=23.79`，全部 5 幕 `anatomy_penalty=0.0`。

---

## Slide 19 · 阶段十九（v5.1）：可控故事导演工坊与五重画风平行演绎

- **当时的问题**：长故事编排过程藏在后台代码里，创作者无法先看清 LLM 生成的画风、算子、分镜和英文 Prompt 就直接送去 GPU 跑图；同时单次超时后缺少细粒度审阅入口。
- **核心改进**：
  1. **可视化故事导演工坊（`web/director_studio.js`、`dreamwarp/director.py`）**：将自然故事输入、画风预设、分镜结构、算子分配与每幕 Prompt 全部透明化，支持在网页端逐条审阅、手动改写后再提交集群编译。
  2. **同剧本五重画风平行演绎（`shadow_bookstore_*`）**：同一段《雨夜旧书店》故事分别在纪念碑谷几何、古典油画、治愈水彩、浮世绘版画与东方水墨 5 种视觉语言中完成端到端编排与对比验证。

---

## Slide 20 · 阶段二十（v5.2）：电影艺术画廊主页、36,000 星尘粒子星球与放映厅重构

- **当时的问题**：旧版网页偏像工具工作台，画幅占比偏小且文字压在画面上；按钮线条生硬，主页第一眼缺乏“梦境与电影开幕感”。
- **核心改进**：
  1. **电影艺术画廊主页（`web/cinema_gallery.html`、`web/cinema_reel.js`）**：
     - 开屏主视觉采用 **36,000 颗 WebGL2 星尘粒子 + 同步 3D 半透明底图**绘成 B612 星球，围绕旋转星河与 48 只流动萤火虫，鼠标掠过可飞散重组为 **8 重代表性梦境场景**；
     - 去除板块间生硬分割线，加入 8 套一键切换视觉基调、手绘童话感按钮边框、4 大算子原生互动展台、5 重画风风琴帷幕与 4 组高清 Style A/B 主题插画。
  2. **放映厅重构（`web/index.html`、`web/style.css`、`web/app.js`）**：与画廊共享 8 套基调与星空萤火虫背景，将所有提示、节点与旁白心流移至右侧独立「故事发展心流」侧栏，彻底解放中央画布视野。

---

## Slide 21 · 阶段二十一（v6.0）：多分辨率全景引擎、56 幕《小王子》十三星域编年史与 GitHub Pages 在线展厅

- **核心改进**：
  1. **全链路多分辨率支持（`if_anagrams.py`、`color_transfer.py`、`sdxl_zoom.py`、`compiler.py`、`serve_web.py`、`web/app.js`）**：打通 `1:1`（1024×1024）、`16:9`（1280×768）、`4:3`（1024×768）、`3:4`（768×1024）生成与前端自适应画幅，并实测上线 4 部代表作（`watercolor_floating_garden_16x9`、`cyber_kyoto_rain_4x3`、`artnouveau_celestial_tower_3x4`、`monument_cloud_archipelago_16x9`）。
  2. **56 幕 13 星域 6 结局《小王子》史诗编年史（`build_little_prince_odyssey56.py`、`assemble_little_prince_odyssey56.py`）**：5 分片并发编译并合成为 **51 段连续变换 · 54 个 DAG 节点 · 6 重命运结局**（含线索解锁玫瑰三重归宿），同步升级画廊第二幕交互式 SVG 6 结局剧情星图。
- **GitHub Pages 轻量在线展厅（`scripts/build_gh_pages.py`、`gh-pages` 分支）**：精选 15 部代表作与画廊素材批量转为高画质 WebP（387 个文件、仅 **17.70 MB**），推送至独立 `gh-pages` 分支并通过零 404 纯静态实测，实现浏览器免安装分享直开。

---

## Slide 22 · 阶段二十二（v6.1）：零硬切长片精修、2.5D 过采样防畸变与影院放映厅沉浸重构

- **当时的问题**：
  1. 《小王子》十三星域长片在跨星域接缝处存在 3 处直接切图，且部分交互关卡完成状态与字幕提示存在竞态；
  2. 2.5D POM 视差在画幅边缘因非均匀 `edgeGuard` 缩放和边界 clamp 出现轻微拉伸扭曲，鼠标跟随视差在放映厅中反而不如自动运镜自然；
  3. 放映厅底部控制栏过重，魔镜非 1:1 画幅下呈椭圆，且缺乏开场模式选择与可折叠的连续星图交互。
- **核心改进**：
  1. **《小王子》零硬切 66 段完整版（`outputs/stories/little_prince_grand_odyssey_56`）**：补齐 `identity` 终章停留与双传送门桥梁，达成 **66 段连续变换 · 66 节点 · 6 结局 · 0 处硬切**，并修复 `luma_invert` 交互完成竞态（`pendingSnapComplete` + `pendingDagAdvanceNodeId`）。
  2. **2.5D 均匀内缩过采样（`web/shader.js`、`web/cinema_reel.js`）**：以 `OVERSCAN = 0.022` 均匀内缩采样本底替代非均匀 `edgeGuard`，配合有界最大偏移（`<= 0.016`）消除边缘像素拉丝与几何弯折；将放映厅与画廊第三章 2.5D 演示升级为**平滑自主运镜**，并默认关闭纪念碑谷 2.5D 法线浮雕打光。
  3. **画廊与放映厅交互精炼（`web/cinema_gallery.html`、`web/index.html`、`web/app.js`、`web/storymap.js`）**：
     - 画廊第一章精选 `luma_invert`、`quad_swap`（无人工接缝）、`rgb_cycle` 与经典 1024p `rotate180`（雪村 ↔ 老人肖像），第三章升级 4 组大场景立体展品；
     - 放映厅新增半透明**入场模式选择遮罩**（`#startOverlay`）、删除冗杂的纪念碑谷转轮与实验滤镜、时间轴栏收纳至「🛠 开发模式」、仅在**分叉路口**启用**圆形按距离选分支水波魔镜**，并将侧栏升级为**萤火虫可折叠剧情星图 + 快速倒序回溯 + 终章自回归流式尾声面板**；
     - 同步扩充 `gh-pages` 在线展厅至 **17 部精选作品（约 21 MB）**。

---

## Slide 23 · 阶段二十三（v6.2）：AI 造梦工坊主页、2.5D 定格展演与无边框纵向星图

- **当时的问题**：
  1. 现场用故事实时生成动画等待时间长、节奏不可控，需要更完整的“输入 → 续梦 → 成片”入口；
  2. 放映厅 2.5D 视差在关闭/转场/定格间取景不一致，且外圈 5% `borderGuard` 渐隐导致画面边框带统一扭曲；2.5D 默认关闭、缺少观看引导，定格倒计时结束后会被动切幕；
  3. 魔镜提示仍写“右键”，且只要开启就固定预览最近分支，未体现“靠近分叉点”；结局处仍有冗余提示；
  4. 剧情星图侧栏有边框、节点与文字偏小，视觉上像 PPT 默认思维导图。
- **核心改进**：
  1. **AI 造梦工坊主页（`web/home.html`、`home.js`、`home.css`、`dreamwarp/director.py`、`scripts/build_dream_presets.py`）**：输入任意故事/残片/开头即可由 DeepSeek 实时补全梦境并编排分镜；预设缓存命中时直接展示预生成成片；全站统一 `obsidian-louvre` 暗夜星云主题与 `.site-nav`。
  2. **性能与 2.5D 定格展演（`web/shader.js`、`app.js`、`index.html`）**：
     - 着色器拆分为 zoom/warp/tile 三个程序 + 转场程序后台懒链接；`selectManifest` 渐进式加载起始幕与后续贴图，首帧从约 8.1s 降至约 1.6s；
     - `#parallaxBtn`「✨ 2.5D 定格展演」默认开启，仅静止定格时生效并提示「✦ 在画面上移动鼠标观看 2.5D 效果」；`#viewportCard` 维护 `pointerOnCanvas`，倒计时归零后需鼠标离开画布才进入下一幕；
     - 以 `u_pomWeight` 驱动的 1.6% 过采样（`overscan = 0.016 * pomW`）替代旧 `borderGuard` 边缘渐隐，彻底消除边框带扭曲；权重为 0 时返回原始 `uv`，开关/转场取景逐像素一致。
  3. **魔镜交互修正（`web/app.js`、`index.html`）**：提示改为「按住 Shift 打开魔镜」；指针进入分叉点 0.17 UV 范围才实时预览该分支，否则提示「靠近分叉点窥探分支」；结局处不提示；自由探索梦境分支同步更新文案与交互。
  4. **无边框纵向滚动剧情星图（`web/storymap.js`、`style.css`）**：侧栏加宽至 480px 并改为无边框透明底板，直接浮于页面星空之上，支持上下滚动；大号发光星辰徽章（当前金色星芒、已探索冰蓝光轨、已抵达结局翠绿、未解锁灰虚线）+ 星尘/星云背景，单节点右侧大字号标题、多分支下方双行标签；直线段折叠为 `⋯ ×N` 胶囊，点击展开/收起；弹窗版同步改为纵向滚动星图并支持线性故事；`style.css?v=v56`、`storymap.js?v=v53`、`app.js?v=v61`、`shader.js?v=v60`。
- **在线部署**：`main` 提交后执行 `scripts/build_gh_pages.py --out ../gh_pages_site` 重建 17 部精选 WebP 静态站（419 文件 / 21.33 MB）并推送 `gh-pages`。

---

## Slide 24 · 阶段二十四（v6.3）：单行提示条修复 + 演示视频 v2（60fps 真帧录制 · 四站旅程）

- **当时的问题**：
  1. 放映厅底部交互提示条宽度随文案自适应：魔镜长标签（如「✨ 魔镜透视：支线 B · 潜入铁梯机关追查假面」）会把提示条挤成两行，画布高度随之被动跳动；
  2. 演示视频 v1 用 Playwright 固定 25fps 的 WebM 录屏放进 60fps Remotion 时间线，出现 2-3 帧节奏抖动；步骤说明框每 40 帧重新弹跳、框宽随文案重排抖动；滚轮与指针位移存在大步跳变；
  3. v1 叙事顺序零散：造梦工坊、长片、短篇、管线被轮流切碎，主推长片也没有足够篇幅细看 2.5D、魔镜、剧情星图与算子语义。
- **核心改进**：
  1. **单行固定高度提示条（`web/style.css`、`web/index.html` `style.css?v=v57`）**：`.utility-hint-strip` 改为 `flex-wrap: nowrap`，`.interact-cue` / `.lens-hint-badge` 使用 `flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 0.9rem`；实测长标签下提示条恒定单行（高度 ≈ 40.27px）、徽章文字不被截断、画布高度不变。
  2. **60fps 真帧录制管线（`video/recorder.mjs`、`video/assemble_clip.py`）**：CDP `Page.startScreencast`（JPEG q92 · 1920×1080 · `everyNthFrame:1`）逐帧去重并记录时间戳，OpenCV 重采样为 **CFR 60fps MP4**；平滑手势（缓动真实鼠标、CDP 微步滚轮、rAF 合成 `pointermove` 2.5D 轻晃、画布内注入光标环/点击涟漪）；模式 `home / stories / hold / lens / map`。
  3. **演示视频 v2「四站旅程」（`video/remotion/src/timeline.ts`、`Demo.tsx`、`build_video_data.mjs`）**：开场 → 展示计划 → **第 1 站 造梦工坊**（真实 DeepSeek `/api/dream` 响应，60fps 操作录制）→ **第 2 站 主推长片《零点钟楼：逆流时砂与双生真凶》**（3D 行星环海报 + 细节 1/4 **2.5D 定格展演** + 细节 2/4 **魔镜透视**（按住 Shift 靠近 A/B 光点窥探支线并悬停进入支线 A）+ 细节 3/4 **剧情星图**（展开折叠的已探索章节、预览未解锁支线 B、滚完整条路线）+ 细节 4/4 **7 种算子与语义变换**（真实舞台图驱动的 `inner_circle / luma_invert / quad_swap / transpose / rotate180 / rgb_cycle / concentric_rings` CSS 动画 + 变换前后语义卡片））→ **第 3 站 风格万花筒**（水彩 / 纪念碑谷 / 自定义敦煌 / 浮世绘 / 水墨 5 部短篇，其中敦煌来自第 1 站实时生成并由真实 GPU 编译（新分镜重新提交学校集群后因 CS172 全部 GPU 被其他分区占用而取消 1181976，临时改在恒源云 RTX 3090 上用同一 `compile_storyboard.py` 管线编译，约 4 分钟；实例随后已关机，后续仍使用学校集群））→ **第 4 站 五步管线** → 片尾。顶部固定站点徽章 + 四站路线轨 + 底部进度条；步骤条固定几何 + 绝对定位交叉淡入（无弹跳、无重排）。
  4. **自定义画风英文化（`dreamwarp/director.py`）**：新增 `StoryDirector._english_style_phrase()` 将中文自定义画风（如「敦煌壁画 · 鎏金青绿 · 飞天藻井」）映射为英文 prompt 短语，Pass 1/Pass 2 提示词统一使用英文风格短语，并在校验前对模型回显的中文风格标签做安全清洗，修复 `/api/dream` 在自定义画风下偶发 `Stage 0 prompt must be pure English` 的 400 错误。
- **实测记录**：见 `video/README.md`「成片与实测记录（v2）」。
- **集群与云端编译**：新的《九色鹿与莲花铃》分镜（学校集群任务 1181976 因 CS172 全部 GPU 被更高优先级分区占用、Slurm 预计 23:56 后才启动而 `scancel`）在恒源云 RTX 3090（24GB）上编译：镜像下载 T5-XXL / DeepFloyd IF-I-XL / IF-II-M / SDXL-Inpaint / Swin2SR / Depth Anything V2 Small / SigLIP-Base-384，4 seeds 全流程约 4 分钟，产出的 `manifest.json` / 7 张舞台图 / 景深图 / `metrics.json` 与集群产物同构并注册回 `outputs/index.json`。
- **在线部署**：`main` 提交后执行 `scripts/build_gh_pages.py --out ../gh_pages_site` 重建 17 部精选 WebP 静态站（419 文件 / 21.33 MB）并推送 `gh-pages`。

---

## Slide 25 · 阶段二十四修订（v6.3 / 演示视频 v3）：修复造梦工坊卡顿 · 91 秒精简版 · 2.5D 作为主推算子

- **当时的问题**：
  1. v2 成片的造梦工坊段明显卡顿：`glide()` 每步都 `await page.mouse.move()`（一次协议往返 40–70ms）再 `sleep(18)`，名义 560ms 的滑行被拖成 2 秒以上、光标以约 14Hz 跳着走；44ms/字输入下画面每秒只有约 12 个新状态；
  2. v2 成片 168.7s 过长，各板块讲解过细；
  3. 2.5D 定格展演放在长片“细节 1/4”，与“算子与语义变换”分开；用户要求把 2.5D 放进算子板块作为主推算子，其余算子跟在后面快速演示。
- **核心改进**：
  1. **录制手势修复（`video/recorder.mjs`）**：`glide()` 改用 raw CDP `Input.dispatchMouseEvent`（16ms 定时、fire-and-forget、ease-in-out）→ 滑行恢复真实时长与约 30fps 连续轨迹；`home` 输入 `delay: 26`、滑行 260–360ms、等待缩短，生成前流程 8.5s；`lens` 重录 10.4s、`map` 重录 16.0s（视频取前 8.3s）；`home` 捕获真实 `/api/dream` 响应写回 `storyboard.json`，并修正 `llm_model` 读取 `trace.pass2.model` 回退。
  2. **91.0s 精简时间线（`video/remotion/src/timeline.ts`、`Demo.tsx`）**：总帧数 10,122 → 5,461 帧（91.02s）→ **5,161 帧（86.02s）**：开场 3.4s、议程 5.0s、造梦工坊 9.9 + 2.6 + 6.5s（4 步步骤条）、海报 4.4s、魔镜 8.9s、星图 8.3s、算子 17.9s、万花筒 **5×2.2s、素材 1.6× 快放**（底部栏改为静态「标题 + 一句 logline」）、管线 4.6s、片尾 3.6s；各段说明文案压缩为“大致功能”。
  3. **2.5D 定格展演成为主推算子**：`operators` 段 = 1.2s 片头（2.5D 金色主推算子徽章 + 7 算子列队）→ 7.0s 2.5D 定格大画面（真实 Depth Anything V2 景深图 + 扫描线 + 4 条说明）→ 7×1.15s 算子快速演示 → 1.7s 8 宫格回顾；原独立 `featureHold` 段与 `FeatureHoldScene` 取消。修复 `OffthreadVideo` 在 Sequence 中段挂载时帧计数偏移（包进嵌套 `<Sequence from={leadStart}>`），避免 2.5D 片段晚读 1.2s 并在最后 1.2s 读空变黑。
  4. **集群重编译（学校集群 CS172）**：v3 重录 `home` 现场生成新的《九色鹿与莲花铃》7 幕分镜（`rotate180` + `luma_invert` 两个 core · 4:3），提交 CS172 任务 1182273（00:55 启动、约 5.5 分钟 COMPLETED），拉回注册并通过 `verify_phase2`；用新舞台图重录 `story_dream_dunhuang_deer` 2.5D 短篇。文案中的编译来源统一为「学校集群 CS172」。
- **实测记录**：最终成片 `video/out/dreamwarp_demo.mp4` — 1920×1080 @ 60fps，**86.02 秒 / 5,161 帧**，85,454,944 字节（约 85.5 MB，7.95 Mbps），H.264 CRF 16；万花筒加速改为 `video/make_fast_stories.py` 预重定时 1.6× 片段（每部 2.2s，规避 Remotion `playbackRate` 83 帧后黑屏）；逐帧节奏自检、2.5D 主推段修复记录与集群编译表见 `video/README.md`「成片与实测记录（v3）」。


---

## Slide 26 · 阶段二十四修订（v6.4 / 演示视频 v4 + 项目介绍页小步微调）

- **当时的问题**：
  1. v3.5 虽然压到 86s，但造梦工坊被快剪、画风短篇用 1.6× 快放，节奏过快；开头四站旅程议程、算子快速演示、风格万花筒与五步管线占用了时间，而用户希望视频只完整呈现「一个故事的生成过程 + 完整播放与互动流程」，技术细节留到现场讲解；
  2. 首次尝试把 `web/cinema_gallery.html` 整体重写为简洁汇报页（提交 `fbabbfd` / `cd9439d`）后，用户明确反馈“这次改动不好，撤回。应该参照之前的介绍页，做小的微调和改动”。原版介绍页的 B612 粒子星球、蚀刻插画、互动展台整体气质应保留。
- **核心改进**：
  1. **撤回整页重写**：以回退提交 `fbd7d45`（revert `fbabbfd` 页面重写）与 `309ac4b`（revert `cd9439d` 文档）恢复原版 `web/cinema_gallery.html`（B612 粒子星球 + 6 章互动展台 + `cinema_reel.js`），随后在其上做小步微调。
  2. **演示视频 v4（`9195d13`）**：删除 `AgendaScene`、`OperatorScene`、`StyleScene`、`PipelineScene`；成片 **93.28s / 5,597 帧** = 开场 3.6s → 造梦工坊 打字 14.57s + 真实调用 3.20s + 结果 8.03s → 主推长片海报 4.80s → 2.5D 定格 7.60s → 魔镜×分叉 15.27s → 终章分叉×四重命运 16.90s → 剧情星图 15.52s → 片尾 3.80s，全部 1× 素材（不加速）。`recorder.mjs` 恢复舒适节奏（`delay: 44ms`、滑行 420–520ms）；新增 `ending` 模式与 `driveToFinalFork()`：Shift 魔镜依次预览结局一/二/三 → 悬停结局三 → `depth_peel` → raw CDP 左键在 `#glCanvas` 从 28% 拖至 72% 完成剥离 → 结局回响面板（18.72s 素材）。v4 现场生成新分镜《月牙泉下莲铃归》（敦煌壁画 · 7 幕 · 4:3，`deepseek-chat` Pass1 6.9s + Pass2 11.5s）；提交 CS172 任务 1183283 因分区满载 `scancel`，`outputs/stories/dream_dunhuang_deer/` 恢复为 v3 已编译《九色鹿与莲花铃》并通过 `verify_phase2`。
  3. **介绍页小步微调（保留原版，改动集中在 `web/cinema_gallery.html`）**：
     - **按汇报顺序重排章节**：仅移动原有章节块 —— 工坊（原 V→I）→ 2.5D（原 III→II）→ 剧情树（原 II→III）→ 算子（原 I→IV）→ 美学（原 IV→V）→ 片库（VI）；CHAPTER 编号、右侧标尺（00 星河 / 01 工坊 / 02 2.5D / 03 剧情树 / 04 算子 / 05 美学 / 06 片库）与脚本 `sections` 数组同步更新，不改任何展台逻辑；
     - **把旧视频算子素材并入算子章节**：章节尾部新增 `#videoOps`「《零点钟楼》七幕核心算子 · 真实舞台图」—— 7 组 chronos 真实舞台图（`stage_1/2/4/5/7/8/10/11/13/14/16/17/19/20.png`，字面 `../outputs/...png` 引用，构建时转 WebP），点击 7 个胶囊 tab 重播 2.4s 的 `inner_circle / luma_invert / quad_swap / transpose / rotate180 / rgb_cycle / concentric_rings` 变换（DOM+rAF 逐帧动画，语义 A→B 卡与设计巧思）；默认停在结果帧 B、不自动播放，避免抢讲解；
     - **讲解友好**：右侧标尺新增「🎤 讲解模式」按钮（`#presentToggle`，快捷键 `P`），切换 `body.present-mode` 隐藏装饰 `.chapter-art` 与 `.illus-tag`；新增 ←→↑↓ / PageUp/PageDown 章节翻页（按 `-64px` 偏移平滑滚动）；章节内补充魔镜透视 / 分叉选择 / 剧情星图一句说明与《零点钟楼》直达按钮；展品计数由 54 更新为 60（开屏、片库标题与说明）并由 `outputs/index.json` 动态同步。
- **实测记录**：成片 `video/out/dreamwarp_demo.mp4` — 1920×1080 @ 60fps，H.264 CRF 16，**93.28 秒 / 5,597 帧**，77,100,884 字节（约 77.1 MB，6.61 Mbps）；逐帧自检全片 0 暗帧，段内 >8 跳变仅来自真实 UI（结果页 10.4、海报 9.5、拖拽 8.1、星图开/关 26.3/27.7）。介绍页微调经无头 Edge 验证：章节顺序、标尺、7 算子 tab 切换与动画落位、讲解模式（插画 display:none）、方向键翻节（落点 64px）、动态计数 60 全部通过，零外部依赖；历史版本归档 `video/out/archive/`（v2 168s / v3 91s / v3.5 86s）。详见 `video/README.md`「成片与实测记录（v4）」。
- **在线部署**：`main` 提交后以 `scripts/build_gh_pages.py --out ../gh_pages_site` 重建静态站并推送 `gh-pages`。


---

## Slide 27 · 全站浅色模式（v6.5）：跨页偏好 + 象牙纸主题对比度校正

- **需求**：所有网页都增加浅色模式选项，且文字、按钮、特效与背景不能太相近（保证可读性）。
- **核心改进**：
  1. **统一开关与跨页记忆**：`home.html`、`cinema_gallery.html`、`index.html` 导航栏新增 `.mode-toggle#colorModeToggle`（深色显示「☀️ 浅色」、浅色显示「🌙 深色」）；三页与 `docs/DreamWarp_Architecture_Guide.html`（`#themeBtn`）共享 `localStorage["dreamwarp_color_mode"] = "light" | "dark"`。各页 `<body>` 后紧邻内联脚本在首帧前把 `data-theme` 设为 `ivory-atelier`（浅色）或 `obsidian-louvre`（深色），避免闪烁；架构画册的 `html[data-theme]` 与同一 key 同步。
  2. **造梦工坊（`web/home.css` + `home.js`）**：新增完整象牙纸浅色主题（`--ink #211b15` / `--muted #544a3f` / `--gold #8f5620` / `--gold-soft #7a4318`），逐项覆写输入框、胶囊选项、结果卡、故事圣经、分镜卡、样例卡与管线面板的深色渐变底；按钮与标题金渐变改为深金系；`homeSkyCtrl.syncThemeColors()` 让星空/萤火虫切换浅色调色板。
  3. **项目介绍页（`web/cinema_gallery.html`）**：复用既有 `body[data-theme="ivory-atelier"]` 变量，同时覆写导航（浅色磨砂底 + 深墨文字）、讲解按钮、视频算子小块与 B612 粒子标题；切换时调用 `particlePlanet.syncThemeColors()` 与 `skyCtrl.syncThemeColors()`，星尘/萤火虫改为棕金与深青。
  4. **交互放映厅（`web/style.css` + `app.js` + `storymap.js`）**：`applyColorMode()` 切换 `data-theme`、同步天空调色板并强制重绘内联/弹窗剧情星图；`storymap.js` 增加 `LIGHT_PALETTES`（浅色星芯 + 深色环/深色标签）与浅色星点/连线渐变；`style.css` 追加浅色覆盖：顶部导航与下拉框、开始遮罩卡片、底部提示灯条（激活态改深金/深青，不再用浅黄浅蓝）、HUD、Story Director 抽屉与表单、错误/审计徽章、星图弹窗浅色纸面背景、画布内深色遮罩组件（`top-hud-pill` / `cinema-beat` / DAG 卡片 / 线索徽章）的浅字与对比度、X-Ray 面板浅底深字等。另修复 640px 以下工具栏按钮溢出。
  5. **架构画册**：`#themeBtn` 接入共享 localStorage 与首帧脚本，按钮文字与全站统一（深色「☀️ 浅色」/ 浅色「🌙 深色」），并补齐 ≤920px 单列布局 `minmax(0,1fr)` 与表格横向滚动，移动端可正常看到切换按钮。
  6. **缓存版本**：`style.css?v=v58`、`storymap.js?v=v54`、`app.js?v=v62`（index.html）；`home.css?v=4`、`home.js?v=6`（home.html）。
- **实测记录**：无头 Edge 逐页截图与脚本验证 —— 默认深色不变；点击切换后 `body[data-theme]` / localStorage 正确切换并可回切；跨页导航（主页 → 介绍页 → 放映厅 → 架构画册）自动保持浅色；浅色下放映厅开始遮罩、互动画面、底部灯条、剧情星图弹窗、Story Director 抽屉、展厅设置浮层、主页结果页/分镜卡、介绍页各章节、架构画册均文字清晰；390px 移动端四页 `scrollWidth == clientWidth == 390` 且切换按钮可见；`verify_phase2.py` 全部通过。

---

## Slide 28 · 项目介绍页的亮点功能与技术

- 在原有 B612 粒子开场、插画和互动展台之间加入五步管线总览，并把讲解顺序调整为故事编排、剧情分支、像素扩散与质量护栏、算子、超分与外绘、2.5D 放映、美学与实测、片库。
- 扩散章用白昼古井、雪山村落与时砂观星台显示真实两视角和三视角结果。评分矩阵读取页面内引用的已归档数值，原始记录来自《小王子》三传送门空间树和《时砂观星台》的 manifest，人体惩罚来自对应 metrics。
- 外绘章按《小王子》空间树的 2.8× 缩放比例与中心坐标放置内画幅，拖动比较原画范围与全景。画幅展台使用四部作品的原始输出。16:9 标签沿用管线预设，对应 1280×768 样片。
- 右侧标尺、键盘翻节和讲解模式同步使用新顺序。新增图片通过现有 GitHub Pages 构建脚本转为 WebP。

---

## Slide 29 · 演示视频 v5（60fps + 普通话神经语音 + 片头片尾）与介绍页面向观众改写

- **背景与问题**：v4 之后的深色 30fps 短片（`mirror-dark-mainland-hq.mp4`，71.87s）存在三类硬伤：① 配音依次使用 Piper `zh_CN-huayan-medium` 与临时生成的 Sound 语音，听感生硬、口音不自然；② 整片 30fps，缩放/滚动/转场在 60Hz 屏幕上有明显抖动，且早期真人时间抓屏在 60fps 下九成以上是重复帧；③ 解说文案与画面（如 2.5D 段画面是守钟人而非书架）不完全对应。项目介绍页虽已完成亮点化改造，但大量术语（潜空间 VAE、SDPA、SigLIP、Householder、POM、LRU、manifest 等）对普通观众不友好，缺少清晰主线引导。
- **视频 v5 修复**：
  1. **普通话神经语音**：`edge-tts` `zh-CN-YunyangNeural`（新闻播音男声）替换全部旧语音；`video/out/make-narration.py` 逐句合成、裁静音、按画面排程并峰值归一；另生成 `YunjianNeural / YunxiNeural / XiaoxiaoNeural` 三套同时间线候选母带（`video/out/voice-candidates/`）。
  2. **解说逻辑重写**：6 句解说与画面对应（输入开头 → 生成记录 → 浏览分镜与三条结局 → 提交任务 → 2.5D 定格 → 魔镜预览并引出完整放映），32 秒后的完整放映段不压解说，只留轻音效与钟摆滴答。
  3. **60fps 逐帧重录**：`recorder.mjs` 新增 `--capture-fps 60`，虚拟时钟逐帧步进录制 41.32s / 2,479 帧影院段；新写 `record-workshop-dark-60.mjs` / `record-interaction-dark-60.mjs`（`page.clock.runFor(1000/60)` + CDP 截图）分别重录 22.5s（1,350 帧）与 8s（480 帧）；旧 30fps 源备份到 `video/out/archive/dark30/`。
  4. **科技感包装**：`build-v5-60.py` 加 1.8s 片头卡与 2.4s 片尾卡（深空渐变、青蓝光晕、星点、扫光、Bahnschrift 字体、中文大字），场景保持深色 UI + 推近运镜；`make-effects-v5.py` 重新对齐 tick/sweep/钟摆音效；`mix-v5.py` 两段 loudnorm 混音（−16.6 LUFS / −4.1 dBTP）。
  5. **成片与验收**：`video/out/dreamwarp-demo-v5-60fps.mp4` — 1920×1080 @ 60fps，75.72s / 4,543 帧，74,410,141 字节（≈74.4 MB，复审修订后），H.264 7.7 Mbps + AAC 48k 双声道；`verify-v5.py` 检查无暗帧、录制段无重复帧；片内字幕与网页脚注标注影院段为“已编译版本”（新提交任务 1183840 已取消，待三部经典短篇完成后替换）。
  6. **严格观众视角复审修订**：重看成片发现三处与「解说逻辑清晰、画面与解说一致」不符的问题并修复——① 后台任务段因 mock 路由 `'**/api/job*'` 不匹配 `/api/job/<id>`，画面露出「查询 Job #1183840 状态失败：HTTP 404」，改为谓词路由返回 `{ok, state:'PENDING'}`，画面显示正常排队状态；② 分镜时间线是内层滚动框，旧录屏只滚窗口，SEG 05–07 与三张结局卡从未入镜，改为先滚到分镜栏再平滑滚完时间线，结尾停在三张结局卡上，第 3 镜镜头也随之右移跟随分镜栏（`(0.60, 0.54, 1.25)`）；③ 解说第 3 句改为「沿着分镜往下看，每一幕的剧情、字幕和转场，还有三条结局，都已经写好。」，与画面里的分镜卡（剧情、字幕节拍、转场徽标）和结局卡逐项对应。另把预览首页入口的「54 部展品」统一为 60，片尾小字改为「从一句话到交互放映 · …」以免与“已编译版本”标注冲突。
- **介绍页面向观众改写（`web/cinema_gallery.html`）**：
  - 主线顺序保持 00 星河 → 01 全貌（演示视频 + 五步管线）→ 02 故事编排 → 03 剧情分支 → 04 画面生成与质量关卡 → 05 可逆算子 → 06 超分外绘 → 07 2.5D 与交互 → 08 画风与实测 → 09 片库；开头亮点导览扩为 7 个章节胶囊（桌面 4×2 网格）；01 章增加阅读引导和“算子/外绘”对照提示。
  - 全部专业词汇补充白话解释（故事圣经、因果信物、转场算子、有向无环图、潜空间、VAE、SDPA、SigLIP、隐藏度 C、领先幅度 Δ、HSV、人体护栏、Householder 反射、拉普拉斯金字塔、CIE Lab、MAE、POM、WebGL2、target_texture、LRU、manifest、verify_phase2、硬切、K=3 等）；静态 fallback 与 JS 数据同步；修正 16:9 预设对应 1280×768（5:3）的说明。
  - 主页 `web/home.html` 的介绍入口计数 54→60；本地预览站（8769）同步新页面、新视频与封面并补齐 24 张缺失作品图，页面 0 个 404。
- **验证与部署**：`verify_phase2.py` ALL PASSED；内联脚本 `node --check` 通过；1440px 深/浅主题与 390px 移动端零控制台错误、无横向溢出；交互展台（扩散双/三视角、评分矩阵、画幅、四算子、7 视频算子、2.5D 场景、讲解模式）切换正常。详见 `video/README.md`「v5」节与 `HANDOFF.md` §0.9。

---

## Slide 30 · 演示视频 v6（故事连贯播放 + 6 套语音包）与 2.5D / 魔镜移入介绍页

- **用户反馈**：① 语音风格太正式，需要多套语音包选择；② 视频要展示故事连贯播放，不再单独介绍 2.5D 和魔镜；两者放到网页端，其中魔镜和剧情星图一起介绍。
- **视频 v6**：删除原 2.5D 景深 3s 与 Shift 魔镜 5s 两镜，成片变为 片头 1.8s → 造梦工坊 22.5s（输入开头 / 生成记录 / 浏览分镜与三条结局 / 查看后台任务）→ 《镜钟迷宫》完整放映 · 已编译版本 41.02s 一镜到底 → 片尾 2.4s，共 67.72s / 4,063 帧；1920×1080@60fps，7.65 Mbps，−16.1 LUFS / −4.1 dBTP，66,056,526 字节。`build-v5-60.py` 场景表与推近目标缩为 4+1；`make-effects-v5.py` 音效床按新时间线重算（切镜 sweep 7.72/13.72/19.72/24.22，放映内转场 sweep = 24.3 + 原偏移，钟摆 tick 30.5–64.6s，片尾 sweep 65.36）。
- **语音包**：`make-narration.py` 改写为 5 句 v6 解说（新增可选 `[rate_shift%] [pitch_shift_hz]` 参数，自动微调容差收紧到 +0.05s），一次生成 6 套同时间线母带 `narration-v6.wav`：Yunxi 云希（自然轻快，v6 默认成片）、Yunjian 云健（宣传片男声）、Xiaoxiao 晓晓（温暖女声）、Xiaoyi 晓伊（元气女声）、Yunxia 云夏（少年男声）、Yunyang 云扬（v5 新闻播音，对照）；`make-voice-lab.py` 生成试听页 `http://127.0.0.1:8769/voice-lab/index.html`（每音色 11s 试听片段 + 完整旁白 mp3）。选定后只需重混约 20 秒即可换声，视频流不重渲。
- **新解说逻辑**：2.25–7.73 输入开头 → 8.00–12.93 生成记录 → 14.00–19.60 浏览分镜与三条结局 → 19.90–23.99 提交任务 → 24.60–28.01「现在，请欣赏《镜钟迷宫》的完整放映。」→ 放映段不压解说，只留轻音效与钟摆滴答。
- **网页承接（`web/cinema_gallery.html`）**：
  - 第三章改为「CHAPTER III · 剧情分支、魔镜与剧情星图」，新增「魔镜 × 剧情星图：放映厅里的两件互动工具」：白话说明魔镜（按住 Shift/右键，镜片实时透出另一条支线；悬停 1.15s 或点击 / 1·2·3 选择）与剧情星图（蓝色光轨＝走过的路、金色虚线＝待解锁分支、绿色星辰＝抵达结局；点回已点亮节点倒放并撤销选择），配两张真实素材——4.9s 魔镜录屏 `assets/interaction-mirror.mp4` 与真实剧情星图截图 `assets/storymap-mirror.jpg`（含三个结局名）。
  - 第七章 `#chapter-25d` 顶部说明“视频不再单独演示这一节”，加入 2.9s 真实 2.5D 录屏 `assets/interaction-25d.mp4`；底部卡片精简为「2.5D 定格与景深剥离」+「魔镜与剧情星图 · 见第三章」。
  - 概览 `#project-demo` 文案改为“编排分镜、看三条结局、提交任务 → 连续放映”，脚注改为“片内提交的新 GPU 任务显示为排队中”。
- **验证与发布**：`verify-v5.py` 无暗帧、录制段无重复帧；1440px 深/浅主题与 390px 移动端无控制台报错（仅 favicon）、无横向溢出，两段新视频 1280×720 可播；gh-pages 重建 427 文件 / 87.94 MB 并推送 `067dc80`（叠在架构画册 `ef0d4cf` 之上）。

---

## Slide 31 · 演示视频 v7（功能解说 + 影院全屏连播 + 结局/剧情星图运镜）与网页「影院全屏」

- **用户反馈**：① 旁白改为对项目各功能的解说；② 播放故事时从网页远景推到播放器近景，再全屏按流畅节奏快速播完整故事，每一幕文字提示清晰，旁白在关键幕解读故事；到达终点后拉远镜头，展示剧情星图和结局文字弹出效果。
- **网页新功能（真实可用，非视频特效）**：放映厅工具栏新增「⛶ 影院全屏」按钮（`web/player_fullscreen.js`、`web/style.css?v=v59`、`web/index.html`）：`body.cinema-fullscreen` 隐藏顶栏/侧栏/工具栏，画面铺满 100vh，放大字幕，按 Esc 或再点按钮退出；暴露 `window.__dreamWarpSetCinemaFullscreen` / `__dreamWarpIsCinemaFullscreen`。
- **60fps 实录（`video/out/record-cinema-full-60.mjs`）**：Playwright 录 repo 播放器 `?story=story_mirror_clock_labyrinth`：远景 2.5s → 点「影院连播」正常布局 2.1s → 点「影院全屏」→ 以 `__dreamWarpCaptureRate=1.5` 快放 7 幕到结局（24.1s，每幕底部字幕清晰）→ 终章全屏停留 → Esc 回到页面，右侧「终章回响」结局面板逐字打出（约 1.9s）→ 点「返回剧情星图」→ 点「🗺 剧情星图」打开完整星图。原片 2206 帧 / 36.77s（`video/out/cinema-full-dark-60.mp4`）。
- **成片 v7**：片头 1.8s → 造梦工坊 22.5s（同 v6）→ 《镜钟迷宫》· 交互放映厅 4.6s（全景 → 推近到播放器，卡面与每幕字幕完整可见）→ 影院全屏 · 自动连播 24.13s（慢推 1.0→1.055×）→ 抵达终点 · 结局一 1.1s（推近到底部结局条）→ 终章回响 · 结局文字浮现 3.17s（1.6× 特写右侧结局文字逐字弹出，再拉回全页）→ 剧情星图 · 走过的路线 1.67s → 剧情星图 · 完整全貌 2.1s → 片尾 2.4s。共 **63.47s / 3,808 帧**，1920×1080@60fps，H.264 约 8.0 Mbps，AAC 48k 立体声，**−15.0 LUFS / −4.1 dBTP**，63,269,370 字节；封面 `dreamwarp-demo-v5-60fps.jpg`（33.2s 全屏钟面）。
- **旁白（13 句，Yunxi 云希默认）**：前 5 句解说项目功能（造梦工坊写开头 → 故事圣经/分镜/三条结局 → 分镜表剧情字幕转场 → 提交后台集群生成 → 交互放映厅把 2.5D/魔镜/剧情星图装进一页并全屏开演），放映段只在关键幕解读（迷宫钟 → 猫头鹰徽记 → 魔镜双面 → 白昼书架 → 午夜星海 → 守钟人凝望 → 时间回流结局），结尾解说结局文字浮现与星图点亮（2.25–60.96s）。`make-narration.py` 改写为 v7 13 句；`make-effects-v5.py` 按 63.47s 时间线重算（切镜/转场 sweep 31.15/35.10/38.30/41.34/45.35/48.80，结局 49.89/53.00/54.10/57.27/58.94，钟摆 tick 28.95–61.0s）。6 套候选母带 `narration-v7.wav` 生成 5 套（云希/云健/晓伊/云夏/云扬）；晓晓在服务端连接中断（`ConnectionClosedBeforeAudio`，多次重试未果），试听页已标注暂时不可用。
- **渲染**：`build-v7-60.py`（`camera()` 支持 (x0,y0,s0)→(x1,y1,s1) 平滑推拉），渲染后与旁白/音效混音（`mix-v5.py`）。
- **验证**：3,808 帧 / 63.47s；无暗帧（最低亮度 5.0）；重复帧 344（集中在片头/片尾字卡与慢推停顿）；修复了复审发现的两处取景缺陷——近景推近改为保留整张舞台卡与底部字幕（1.2×），结局文字特写改为 1.6× 右对齐使全文可见；预览 8769 页面全屏按钮/Esc 冒烟测试通过（`cinema-fullscreen` 切换、顶栏隐藏、退出恢复）；gh-pages 重建 428 文件 / 85.43 MB 并推送 `c697319`（叠在架构画册 `5d1e2fa` 之上，发布仓库已还原被构建带入的架构画册 WIP）。

---

## Slide 32 · 演示视频 v8（通用功能旁白 + 《山海长卷》单结局快放）与展示故事素材选项

- **用户反馈**：① 旁白要解说项目各部分的通用功能，而不是具体故事（例：输入一个故事或片段，大模型自动补全成梦境故事并设计剧情与结局）；② 给一些展示故事的素材选项，现在的故事（镜钟迷宫）不够好，《山海长卷》作保底，但要控制时长——选定一条结局并适当加速动画播放、减少每一幕等待。
- **旁白 v8（13 句，全部故事无关，可复用于任何已编译故事）**：`make-narration.py` 改写：功能 5 句（输入一句话/故事/片段 → 补全梦境故事 + 剧情与结局 → 故事圣经/画风/逐幕分镜/分支与多条结局 → 分镜表明画面、字幕、转场并预览 → 提交集群生成装配）+ 放映功能 8 句（影院全屏自动连播与逐幕字幕 → 分叉口按数字键选支线 / 按住 Shift 魔镜预览 → 推近/翻转/色相流转等转场 → 分镜转场字幕剧情自动呈现 → 终章线索解锁额外结局 → 本片选结局三「星夜墨龙」、终点自动浮现结局标题与摘要 → 退出全屏结局文字逐字浮现 → 剧情星图点亮走过的路线、虚线是未解锁结局）。Yunxi 云希 2.25–64.66s，13 句；其余 4 套候选 `narration-v8.wav`（云健/晓伊/云夏/云扬）同时间线；晓晓仍因服务端断连未生成（试听页注明）。
- **展示故事：改用《山海长卷：墨龙觉醒与九重梦境》（`story_ink_scroll_nine_realms_22`）**：25 幕 / 4 结局 / 两处抉择。成片走 **支线 A（唤醒雪山星夜墨龙）→ 凭线索「墨龙金鳞信物」在终章 4 选 1 中选结局三 · 星夜墨龙腾空（景深剥离转场，金鳞巨龙）**，路线 17 幕。用真实交互界面按键完成两次选择（分叉口按 1、终章按 3），画面短暂显示分叉光点与提示。
- **加速与时长**：录制时 `__dreamWarpCaptureRate=3.0`（v7 为 1.5）并保持速度滑杆最大 1.2 —— 每幕停留与转场同时缩短到约 1/2，17 幕放映段 27.98s（原速约 5 分钟）；成片总长 67.32s（片头 1.8 + 造梦工坊 22.5 + 山海长卷放映序列 40.62 + 片尾 2.4）。
- **新/改文件**：`video/out/record-ink-60.mjs`（Playwright 60fps 实录：远景 → 影院连播 → 影院全屏 → K=3 连播 → 分叉口切互动模式停 0.93s 按 1 → 继续 → 终章停 1.1s 按 3 → 结局全屏停留 → Esc → 终章回响逐字 → 返回剧情星图 → 星图弹窗；产出 `cinema-ink-dark-60.mp4` 2,437 帧 + `.frames.json`）；`video/out/build-v8-60.py`（改编自 v7：新录制、边界 ENDING_F=1955 / PANEL_END_F=2021 / MAP_INLINE_END_F=2211 / MAP_MODAL_END_F=2311，镜位沿用 v7 复审修正后的参数，星图弹窗改为 (0.482,0.46,1.0→1.12) 以容纳 4 个结局）；`video/out/make-effects-v5.py` 按 67.32s 重算（16 个快放转场 sweep、两次按键 tick 37.52/54.58、结局 56.83/57.95、星图 61.12/62.79、钟摆 tick 29.05–64.8s）；`make-voice-lab.py` 更新为 v8 13 句与 `narration-v8.wav`（67.32s）。
- **成片 v8**：`video/out/dreamwarp-demo-v5-60fps.mp4` — 1920×1080@60fps，**67.32s / 4,039 帧 / 63,503,285 字节**，H.264 ~7.5 Mbps + AAC 48k 立体声，**−15.0 LUFS / −4.1 dBTP / LRA 2.6**；封面 `dreamwarp-demo-v5-60fps.jpg`（56.6s 全屏金鳞墨龙）。验证：无暗帧（最低 5.0）；重复帧 245；平均帧间差 1.83；抽帧复核 34 个时间点（推近近景保整卡与字幕、分叉/终章选择浮层、结局条推近、结局面板 1.6× 特写、拉回全页、内联星图、星图弹窗 4 结局）。
- **故事素材选项页**：`video/out/make-story-options.py` → `video/out/mirror-preview-web/story-options.html`（`http://127.0.0.1:8769/story-options.html`）：6 个带分支+多结局的已编译故事（山海长卷 / 零点钟楼 / 小王子 56 幕 6 结局 / 小王子 v5 空间树 6 幕 / 浮空圣殿 / 镜钟迷宫），每个含画风、路线幕数、按 K=3 估算时长、结局一览、路线缩略图与预览链接；并列出仓库中另有但未上线的分支故事（深海灯塔、巴别回声塔、琉璃梦境、星盘花钟、暴风雨灯塔、小王子 v4 系列）。
- **网页文案**：`web/cinema_gallery.html` 的演示区标题/导语/脚注改为《山海长卷》+ 支线 A → 结局三 · 星夜墨龙腾空（3 倍速实录快放）。因并行代理 Codex 正在同一文件里做未提交的章节重排 WIP，本次用 `git update-index` 只提交了基于 HEAD 的精简改动（3 行），不触碰其工作区改动。
- **发布**：main **`fe66486`**；gh-pages **`948b478`**（视频/封面改名 `assets/dreamwarp-demo-v8.mp4/.jpg`，叠在 `bb131bd` 之上）；本地预览 8769 已同步 `dreamwarp-demo-v8.mp4`、更新后的 `cinema_gallery.html`、`story-options.html`、voice-lab v8。
