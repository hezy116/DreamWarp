# DreamWarp Agent Handoff Document

> **新 Agent 工作目录**：`~\Desktop\CS172\Project\DreamWarp`（即 `C:\Users\T14\Desktop\CS172\Project\DreamWarp`）  
> **当前版本**：v6.6（含 v5 60fps 深色演示短片、介绍页亮点化与面向观众改写、全站浅色模式） · **在线展厅**：[`https://hezy116.github.io/DreamWarp/`](https://hezy116.github.io/DreamWarp/)  
> **交接时间**：2026-12-30（新增 §0.9：演示视频 v5 与介绍页面向观众改写；§0 设计已由后续提交实现，见 §0.9）

---


## 0. 【当前最高优先级任务】项目介绍页「亮点功能与技术」改造（设计已定，待实施）

> 用户原话（2026-12-29）：  
> “项目介绍栏目，我主要想介绍项目的亮点功能及其技术，例如 2.5D、不同算子、大模型故事编排/剧情分支、diffusion 生图/扩图、场景变换等等。若我有遗漏帮我补充，然后先设计一份讲解顺序和网页设计计划。”  
> 用户随后要求：“将这个设计写入交接文档，确保另一个 agent 阅读后能准确把握项目要求和实施方式。”  
> **状态：页面改造已实现并完成本地验证。验证与部署方式见 §6。**

### 0.1 当前基线（改之前先理解，避免重复踩坑）

- **视频 v4**：`video/out/dreamwarp_demo.mp4` 已是 93.28s / 5,597 帧，只呈现「造梦工坊真实生成 + 完整交互流程（2.5D → 魔镜×分叉 → 终章分叉×四结局 → 剧情星图）」。**视频已展示操作效果；介绍页用于随后深入讲亮点与技术**，不要把页面做成第二个播放器。
- **用户最在意“保留原版介绍页气质”**：此前将 `web/cinema_gallery.html` 整页重写为简洁汇报页（`fbabbfd` / `cd9439d`）被用户明确否决（“这次改动不好，撤回。应该参照之前的介绍页，做小的微调和改动”）。现已恢复原版 B612 粒子星球 + 蚀刻/纪念碑谷插画 + 互动展台页面，并做过如下小步微调（`d2dea3b`）：
  - 章节顺序已重排为 **工坊 `#chapter-workshop`（CHAPTER I）→ 2.5D `#chapter-25d`（II）→ 剧情树 `#chapter-spatial`（III）→ 算子 `#chapter-operators`（IV）→ 美学 `#chapter-aesthetics`（V）→ 片库 `#chapter-catalog`**；右侧标尺 `00 星河 / 01 工坊 / 02 2.5D / 03 剧情树 / 04 算子 / 05 美学 / 06 片库`，内联脚本 `sections` 数组顺序与之一致。
  - 算子章尾部新增 `#videoOps`「《零点钟楼》七幕核心算子 · 真实舞台图」（7 组 chronos 舞台图 A→B，点击 tab 重播 2.4s DOM+rAF 变换）。
  - 右侧标尺新增 `#presentToggle`「🎤 讲解模式」（快捷键 `P`，切 `body.present-mode` 隐藏 `.chapter-art` / `.illus-tag`）；新增 ← → ↑ ↓ / PageUp / PageDown 章节翻页（落点偏移 64px）。
  - 展品计数 60（开屏/片库）并由 `../outputs/index.json` 动态覆盖。
  - 浅色模式（`59a69bb`）：`home.html` / `cinema_gallery.html` / `index.html` 共享 `localStorage["dreamwarp_color_mode"] = "light" | "dark"`，`<body>` 后紧邻内联脚本首帧前把 `data-theme` 设为 `ivory-atelier`（浅色）或 `obsidian-louvre`（深色）；导航新增 `.mode-toggle#colorModeToggle`；切换时 gallery 调用 `particlePlanet.syncThemeColors()` 与 `skyCtrl.syncThemeColors()`。**所有新增章节/组件必须同时适配浅色与深色**。
- **硬约束**：
  - **不得改动主页 `web/home.html`**（及其 `home.css / home.js`），也不改放映厅 `web/index.html` 的行为（本任务范围内）。
  - 保持原版视觉语言：B612 粒子星球、两种插画风（`chapter-banner` / `chapter-banner.alt` 交错）、`.split-showcase`、`.stage-frame`、`.op-tabs` / `.op-tab`、`.plain-note`、`.op-footnote`、`.opening-stats` 数字胶囊；**不要引入新配色体系、不要整页重写**。
  - 零外部 CDN；新图片一律在 `web/cinema_gallery.html` 中写**字面** `../outputs/...png`（`scripts/build_gh_pages.py` 的正则只识别字面 `../outputs/*.png|jpg|jpeg` 并转 WebP；动态拼接 `CB + "stage.png"` 会漏转并在审计 404）；新增引用前确认 `web/../outputs/...` 源文件存在。
  - 页面为单文件内联 CSS/JS，解锁缓存靠刷新（无 `?v=`）；若改 `home.css/home.js/style.css/app.js/storymap.js` 才需按 §5 递增版本号。
  - 所有新数据/指标必须来自仓库真实记录（`README.md`、`video/README.md`、`docs/EVOLUTION.md`、`docs/color_invert_improvement_report.md`、`outputs/**/metrics.json`、`outputs/stories/chronos_clocktower_mystery_22/storyboard.json` 等），**禁止编造分数**；若某候选算子级别的打分数据找不到，就退回展示汇总指标卡。

### 0.2 亮点清单（用户列的 + 补充的，页面内容依据）

用户已列：2.5D、不同算子、大模型故事编排/剧情分支、Diffusion 生图/扩图、场景变换。  
需补充并纳入页面的亮点（均有现成素材/指标）：

| 板块 | 亮点 | 技术要点 / 可展示素材 | 真实数据（可用于页面数字胶囊/卡片） |
| --- | --- | --- | --- |
| 生成核心 | 像素空间多视角扩散 | DeepFloyd IF Stage I 64p → Stage II 256p；像素空间对 K≥2 视图同步去噪（避免潜空间 VAE 非等变导致副视角糊）；K=3 单图三视角 `rot180_luma`；原生 SDPA 真 Batch | Stage I 提速 2.19×；样本：白昼古井↔午夜银河（`little_prince_v5_spatial_tree/branch_well_stage_0/1.png`）、雪山村落↔白须老者（`stage2_v3/scale_3.png` 与 `stage2_v3/stage_4_rot180.png`）、三视角 `tri_view_chronos_observatory_v5`（先确认文件存在） |
| 自研算子 | `luma_invert` + 12+1 可逆算子家族 | Householder 正交亮度反相（‖HᵀH−I‖∞ < 10⁻⁷），只翻明暗保留色相；双射 T / T⁻¹ 可逆；其余：`inner_circle`、`quad_swap`、`transpose`、`rotate180`、`rgb_cycle`、`concentric_rings`、`roll_x_half`、`flip_v`、`hybrid`、`jigsaw`、K=3 `rot180_luma` 等（准确名单以 `README.md` / `docs/color_invert_improvement_report.md` 为准） | 《枕中记》荧光伪影 **59.32% → 0.02%**，CLIP **23.15 → 28.49**；chronos 7 幕真实舞台图已在 `#videoOps` |
| 质量裁判 | SigLIP-384 赛马 + 四层护栏 | K×K 交叉相似度矩阵、隐藏度 C、交叉 Margin Δ、负 Margin ×3.5 强惩罚、HSV 防荧光惩罚、四层防残缺人体护栏、同故事算子防重复正则 | 三传送门空间树 **C=0.901 / Δ=+4.95**（13 幕 anatomy_penalty 全 0）；hybrid 瀑布骷髅 **C=0.967 / Margin +10.97**；最高 CLIP **32.2** |
| 图像质量 | Swin2SR 4× 对称超分 + SDXL 零退化精修 | 双向/K 向对称超分；SDXL 域对齐 strength=0.16 | 超分后再外绘，细节不糊 |
| 场景变换 | 2.6–2.8× 偏心无边框外绘 + 多传送门空间树 | 释放约 85% 外围画布；6 层拉普拉斯金字塔 + 局部径向 CIE Lab 对齐；同一全景嵌入多个传送门，零切屏空间分叉；`zoom_in / zoom_out / dual_portal_out / dual_portal_in / rotate180 / depth_peel` 等转场 | 外绘跳变 MAE **20.65 → 0.22**；《小王子》**66 段 · 66 节点 · 6 结局 · 0 处硬切** |
| 画幅 | 多分辨率画幅 | `1:1` 1024 / `16:9` 1280×768 / `4:3` 1024×768 / `3:4` 768×1024 | 多分辨率四重奏最高 **CLIP 32.2**（京都电车） |
| 2.5D 底层 | Depth Anything V2 + WebGL2 8 步 POM | 离线深度估计 + 缩放深度连续对齐；8 步视差遮挡；权重驱动 1.6% 过采样消边框扭曲；`target_texture` 终态零跳变；纪念碑谷法线浮雕打光 | 本地首帧 **8.1s → 1.6s**；稳定 60fps；放映厅现有 4 场景展台可复用 |
| 交互细节 | 魔镜透视 / 分叉 / 剧情星图 / depth_peel | 仅在分叉口按住 Shift（或右键）开圆形水波魔镜实时预览支线；悬停 1.15s 或点击 / 数字键 1·2·3 选择；线索道具解锁隐藏结局；星图点击已探索节点逆变换回溯，未解锁严格锁定；终章 `depth_peel` 拖拽剥离 2.5D 景深层；结局自回归流式“结局回响” | 《零点钟楼》**25 节点 · 2 分叉 · 4 结局**；支线 A 得「双生印记」解锁结局三，支线 B 得「天鹅绒假面」解锁结局四 |
| 故事导演 | 两遍 DeepSeek 编排 + 审计重试 + 透明工作台 | Pass 1 故事圣经（`visual_bible` / 因果信物）；Pass 2 动态分镜 4–22 幕（或分片组装 56 幕 DAG）+ 转场算子选择；主体名词重叠、JSON 校验、失败自动重试；中文自定义画风自动英文化；网页端透明可改 | 真实调用《月牙泉下莲铃归》：Pass 1 **6.9s** + Pass 2 **11.5s**，一次通过（`video/public/recordings/home_dream_dunhuang_deer.response.json`，gitignored） |
| 工程落地 | Slurm CS172 自动编译 + 纯静态零 CDN | submit / poll / pull / `verify_phase2` 全自动；17 部精选 WebP 静态站约 21 MB；shader 分 bundle 懒链接、纹理渐进加载、LRU 96 显存回收 | 22 幕长片约 2h19m；7 幕约 5.5 分钟；gh-pages 419 文件 / 21.37 MB |

### 0.3 讲解顺序（建议 15 分钟；8–10 分钟精简版见下）

主线：**“一句话 → 一部可交互 2.5D 电影”**；先总览，再按「故事层 → 画面层 → 质量层 → 场景层 → 交互层 → 落地数据」展开。视频已经演过操作，讲解重点讲“技术为什么成立”。

| 序 | 时间 | 主题 | 关键话术 / 要点 | 网页章节 |
| --- | --- | --- | --- | --- |
| 0 | 0:00–0:40 | 开场定位 | 视频看效果，下面拆技术：两大关键词「像素空间可逆」「连续无切屏」 | 00 星河 |
| 1 | 0:40–1:30 | 五步全景 | 故事导演 → 像素扩散 → 赛马护栏 → 超分外绘 → 2.5D 交付 | 01 全貌 |
| 2 | 1:30–3:30 | 大模型故事编排 | 两遍 LLM：故事圣经 → 动态分镜与算子选择；因果信物、Prompt 互斥审计、自动重试；真实耗时 6.9+11.5s | 02 故事 |
| 3 | 3:30–5:00 | 剧情分支 | 小王子 66 段/6 结局；《零点钟楼》25 节点/2 分叉/4 结局；线索解锁、多传送门空间树、零切屏 | 03 分支 |
| 4 | 5:00–7:00 | 像素空间多视角扩散 | 为什么在像素空间而非潜空间；K≥2 同步去噪；K=3 三视角；现场揭示 2–3 组真实双视图 | 04 扩散 |
| 5 | 7:00–9:00 | 12+1 算子 × luma_invert | 算子=双射可逆（T 与 T⁻¹）；现场玩 4 原生展台 + 7 组 chronos；重点讲 luma_invert 为何不产生荧光伪影 | 05 算子 |
| 6 | 9:00–10:00 | 质量裁判与护栏 | SigLIP-384 赛马矩阵、隐藏度 C、负 Margin、防荧光/人体护栏；59.32%→0.02%、CLIP 23.15→28.49 | 04 下半（或 05 末尾） |
| 7 | 10:00–12:00 | 超分 · 外绘 · 场景变换 | Swin2SR 4× → SDXL 精修 → 2.8× 偏心外绘 → 6 层金字塔 + Lab 消接缝；多传送门；多画幅；MAE 20.65→0.22 | 06 外绘 |
| 8 | 12:00–14:00 | 2.5D 与交互放映厅 | Depth Anything V2 + 8 步 POM；2.5D 定格；魔镜、悬停分叉、星图回溯、depth_peel、结局回响 | 07 2.5D |
| 9 | 14:00–15:00 | 实测与落地 | CS172 编译表、17 部精选静态站、性能 8.1s→1.6s、60fps；收尾回扣主线 | 08 数据 / 09 片库 |

**8–10 分钟精简版**：0 → 1 → 2（精简）→ 4 → 5（重点 luma_invert）→ 7（只讲外绘 + 多画幅）→ 8 → 9 收尾；剧情分支与护栏留给提问展开。

### 0.4 网页目标结构（建议 9 章 + 片库；默认实施口径）

> 用户尚未逐条批准以下默认项，但交接时以“按此默认实施”为准；若用户临时改动以用户为准：  
> **默认 A**：新增两章各自独立成章 ——「04 像素空间扩散 × 质量护栏」「06 超分 · 外绘 · 场景变换」。  
> **默认 B**：原 `#spatialCanvas`（空间 zoom + 传送门演示）与 SVG 剧情树**留在 03 剧情分支**；06 另做独立外绘滑块与画幅切换，避免重复大画布。

| 章 | anchor（建议 id） | 来源 | 核心内容 | 互动 / 组件 |
| --- | --- | --- | --- | --- |
| 00 星河 | `#act-opening` | 保留原 B612 开场 | 原版视觉；统计更新为 60 部展品 · 12+1 可逆算子 · 4 结局 · 0 硬切；增加 3 个“亮点导览”胶囊（故事编排 / 像素扩散 / 2.5D 放映）直达章节 | 原 `b612ParticleCanvas` 不动 |
| 01 全貌 · 五步管线 | `#chapter-overview`（新增） | **新增（短章）** | 5 张步骤卡：故事导演 → 像素空间扩散 → 赛马与护栏 → 超分·外绘·多画幅 → 2.5D / WebGL2；每卡一句原理 + 一个数字 | 点击步骤卡平滑滚动到对应章节；使用 `.chapter-num` + 自定义轻量卡片，沿用旧风格与浅/深色变量 |
| 02 大模型故事编排 | `#chapter-workshop` | 扩充原“工坊”章（原 CHAPTER I → 新 CHAPTER II） | 保留原 banner / 统计 / 三个入口按钮；新增两遍 LLM 流程图（Pass 1 圣经 / Pass 2 分镜）、真实调用《月牙泉下莲铃归》卡片（6.9s + 11.5s、7 幕节拍）、`因果信物 / 互斥审计 / 自动重试 / 自定义画风英文化` 标签 | 静态卡片 + 保留按钮（去造梦工坊 / 打开故事导演 / 架构画册） |
| 03 剧情分支 × 空间树 | `#chapter-spatial` | 扩充原“剧情树”章（→ CHAPTER III） | 保留原 SVG 树 + `#spatialCanvas` 空间 zoom；改/补文案：DAG 分支、25 节点 2 分叉 4 结局、66 段 6 结局、线索解锁、多传送门零切屏、魔镜/星图一句串联 | 保留原 tree/scrubber/portals；补《零点钟楼》链接按钮 |
| 04 像素空间扩散 × 质量护栏 | `#chapter-diffusion`（新增） | **新增章（→ CHAPTER IV）** | 上半：DeepFloyd IF Stage I/II、像素空间同步去噪 K=2/K=3、为何不用潜空间；下半：SigLIP-384 赛马、C/Δ、负 Margin ×3.5、防荧光/人体护栏、算子防重；实测指标卡 | ① 双视图揭示滑块（3 组 tab，拖动/自动演示 A→B）；② 赛马打分矩阵（2–4 个候选按钮切换显示 C、Δ、惩罚；数据来自真实 metrics，缺则用汇总卡） |
| 05 12+1 算子 × luma_invert | `#chapter-operators` | 扩充原“算子”章（→ CHAPTER V） | 保留原 4 算子原生展台 + `#videoOps` 7 组 chronos 舞台图；新增 12+1 算子全景胶囊条（几何/色彩/频域分组）与 luma_invert 原理小图（正交亮度反相 vs 通道反相）；补可逆性 T/T⁻¹ 与防重复说明 | 保留原 canvas 与 `#videoOps`；胶囊点击可高亮对应 op（如 luma / quad / rgb / rot180 可直接切原 tab） |
| 06 超分 · 外绘 · 场景变换 | `#chapter-outpaint`（新增） | **新增章（→ CHAPTER VI）** | Swin2SR 4× 对称超分 → SDXL 0.16 精修 → 2.6–2.8× 偏心外绘（6 层拉普拉斯 + 局部 CIE Lab，MAE 20.65→0.22）→ 多传送门全景（零切屏）→ 多画幅 1:1/16:9/4:3/3:4；多传送门与 `zoom/dual_portal/rotate180` 转场族说明 | ① 外绘揭示滑块：拖动中线对比“中心原画幅 ↔ 2.8× 外绘全景”（用真实舞台图/外绘图，先确认素材存在）；② 画幅胶囊切换同一场景（四个 frame 比例） |
| 07 2.5D 景深 × 交互放映厅 | `#chapter-25d` | 扩充原“2.5D”章（→ CHAPTER VII） | 保留 4 场景 tab、自动/互动视角、转盘、景深对比、浮雕打光；新增技术条：Depth Anything V2 → 8 步 POM → 1.6% 权重过采样 → `target_texture` 零跳变；新增交互说明卡：2.5D 定格 / depth_peel / 魔镜透视 / 悬停分叉 / 星图逆变换回溯 / 结局回响；加放映厅直达 | 保留原 `#depth25dCanvas` 全部控件 |
| 08 五重美学 × 实测数据 | `#chapter-aesthetics` | 原“美学”章保留（→ CHAPTER VIII）+ 内嵌数据板 | 保留 5 重画风帷幕；章内追加紧凑数据板：CS172 编译表（chronos 2h19m、dunhuang 5.5m 等）、关键实测（luma_invert、小王子 66 段 0 硬切、CLIP 32.2、首帧 8.1→1.6s）、17 部精选静态站 21.37 MB | 静态数据卡/小表；无需新交互（可选保留 hover 自动切帧） |
| 09 片库 | `#chapter-catalog` | 原样保留 | 60 部作品动态目录 + 筛选 | 原 `outputs/index.json` 逻辑不动 |

**右侧标尺与 `sections` 顺序（必须一致）**：
```js
// ruler labels: 00 星河 / 01 全貌 / 02 故事 / 03 分支 / 04 扩散 / 05 算子 / 06 外绘 / 07 2.5D / 08 美学·实测 / 09 片库
const sections = [
  "#act-opening", "#chapter-overview", "#chapter-workshop", "#chapter-spatial",
  "#chapter-diffusion", "#chapter-operators", "#chapter-outpaint", "#chapter-25d",
  "#chapter-aesthetics", "#chapter-catalog"
].map((s) => document.querySelector(s));
```
- CHAPTER 编号须同步：I 五步管线总览 / II 大模型故事编排 / III 剧情分支 × 空间树 / IV 像素空间扩散 × 质量护栏 / V 12+1 算子 / VI 超分·外绘·场景变换 / VII 2.5D × 交互放映厅 / VIII 五重美学 × 实测数据；`#chapter-catalog` 保持 `FULL ARCHIVE · 60 EXHIBITS`。
- 现有 `#chapter-workshop` 的 `chapter-banner.alt` 等类名与插画 SVG 保留即可，重排后插画左右交替不必强求严格交替，但尽量保持“左文右图 / 左图右文”的节奏。
- 原 `#videoOps` 视频同款算子块（7 组 chronos 舞台图 A→B，tab 重播）**必须保留**；新增章节不要破坏其 id / JS。
- 原 `#presentToggle` 讲解模式、键盘翻节、浅/深色切换、动态计数 60 必须继续工作；`present-mode` 下新增插画/标签同样隐藏（用 `.chapter-art` / `.illus-tag` 类即可自动隐藏）。

### 0.5 新交互组件实现规格（轻量、默认静态、点击演示、零外部库）

1. **五步管线导览（`#chapter-overview`）**
   - DOM 结构建议：5 个 `<a class="pipe-card" href="#chapter-...">`，卡片含序号、名称、一句原理、关键数字胶囊；点击由浏览器锚点或脚本平滑滚动（`scroll-margin-top` 需匹配旧页 ~64px；可沿用现有 `window.scrollTo` 偏移写法）。
   - 第 1 步 → `#chapter-workshop`；第 2、3 步 → `#chapter-diffusion`（扩散/护栏）；第 4 步 → `#chapter-outpaint`；第 5 步 → `#chapter-25d`（并附 `index.html?story=story_chronos_clocktower_mystery_22` 按钮）。
2. **双视图揭示滑块（04 章）**
   - 复刻旧章 `.split-showcase` / `.stage-frame` 视觉：左侧 `stage-frame` 内叠放 `<img A>`（底）与 `<img B>`（上层用 `clip-path: inset(0 0 0 X%)` 或双 `img` + 可拖动竖线分割），右侧 `.op-tabs` 样式 3 个样本 tab（如 白昼古井↔午夜银河 / 雪山村落↔白须老者 / 三视角或 chronos 样本）＋一句 `plain-note` ＋「▶ 自动演示」按钮。
   - 交互：拖动分隔线或点击自动演示（B 从 0→100% 揭示再回落，3–4 秒）；tab 切换换图并重置。**默认停在揭示 100%（展示结果）或 50%**，避免停在纯 A 看不出双义。
   - 图片全部字面 `../outputs/...png`；先用 `ls` / `test -f` 确认输出文件存在（如三视角/瀑布样本不在 outputs 则改用已存在素材）。
3. **赛马打分矩阵（04 下半）**
   - 用 `<button>` 行切换 2–4 个候选（例如候选 A/B，或对应不同算子），右侧显示 `隐藏度 C`、`Cross-Margin Δ`、`荧光惩罚`、`人体护栏`、`总分`；底部一句总结（负 Margin ×3.5 强惩罚、同故事算子防重复）。
   - 真实数据优先从 `outputs/stories/*/metrics.json` 或实验记录中找；若没有逐候选数据，**不要编造**，改为 3–4 个汇总指标卡（C=0.901/Δ=+4.95、C=0.967/+10.97、59.32%→0.02%、CLIP 23.15→28.49）。
4. **外绘揭示滑块 + 多画幅切换（06 章）**
   - 外绘滑块：同一容器内「中心画幅局部」vs「2.8× 外绘全景」两层真实图，拖动分隔线揭示；标注 `2.6×–2.8× 偏心外绘 · 6 层拉普拉斯 + 局部 CIE Lab · MAE 20.65 → 0.22`。可用现有舞台图不同景别（如 `stage_0` 与 `stage_3` 全景）或已有外绘素材；确保真实且像素一致可对齐，避免假拉伸。
   - 多画幅：4 个胶囊 `1:1 / 16:9 / 4:3 / 3:4`，切换容器 `aspect-ratio` 与对应素材（同故事多画幅图或占位说明不得误导；若素材比例不全，至少展示真实 4 种比例各一幅样例并标明出处）。
   - 场景变换说明区：列 `zoom_in / zoom_out / dual_portal_out / dual_portal_in / rotate180 / depth_peel`，引用 03 章的 `#spatialCanvas` 作为现场演示入口。

### 0.6 视觉 / 文案规范（保持“原版介绍页 + 小步微调”）

- 每章统一节奏：`chapter-num`（CHAPTER X · …）→ `h2`（短标题）→ `chapter-accent-rule` → `chapter-lead` 1–2 句 → 2–3 条 `plain-note` 加粗要点 → 互动展台 / 数字胶囊（`opening-stats` 复用）→ `op-footnote` 来源/补充说明。**禁止大段文字**。
- 新插画使用同一套内联 SVG（铜版线稿 / 纪念碑谷几何），放在 `.chapter-art` 中（`aria-hidden="true"`）；`讲解模式` 会隐藏它们。
- 数字胶囊复用 `.opening-stats` / `.opening-stat`；小标签复用 `.op-chip`？旧页无 `.op-chip`，可自建少量 scoped class（前缀如 `.hl-` / `.pipeline-` / `.diff-` / `.outpaint-`），颜色全部用现有 CSS 变量（`var(--ink)`、`var(--muted)`、`var(--accent)`、`var(--accent-2)`、`var(--frame-bg)`、`var(--frame-border)`、`var(--surface)`、`var(--ghost-bg)`）；**不要引入新的全局变量体系**。
- 浅色适配：新组件尽量只用上述变量；对硬编码颜色添加 `body[data-theme="ivory-atelier"] ...` 覆盖，遵循 `59a69bb` 的象牙纸主题（文字深墨、强调深金 #8f5620/#7a4318、描边加深、禁浅黄浅蓝文字压在浅底）。
- 交互组件保持“默认静态、点击才动”：不要自动轮播抢讲解；`pair`/tab 点击才播放；按钮/滑杆文字可读，键盘不劫持输入框。
- 外部链接只用站内相对路径：`index.html?story=...` 仅可使用 `scripts/build_gh_pages.py` 的 `CURATED_STORY_IDS` 中的 id（17 部，如 `story_chronos_clocktower_mystery_22`、`story_little_prince_grand_odyssey_56`、`story_watercolor_floating_garden_16x9` 等）；`dream_dunhuang_deer` **不在** gh-pages 精选清单中，不要做 `index.html?story=story_dream_dunhuang_deer` 链接。`home.html` 与 `../docs/DreamWarp_Architecture_Guide.html` 链接可继续用。

### 0.7 实施批次与验收（务必按顺序）

1. **第 1 批：结构重排 + 总览**
   - 给现有章节移动 DOM 到 0.4 顺序；插入 `#chapter-overview`；更新 CHAPTER 编号、右侧标尺、`sections` 数组、JS 注释与 `opening` 导览胶囊；更新各章文案与数字胶囊（02/03/05/07/08）。
   - 验收：10 个标尺项、`sections`、键盘翻页、讲解模式（P）、动态计数 60、原 4 算子 / `#videoOps` / 2.5D / 帷幕 / 片库全部正常；无 JS 语法错误。
2. **第 2 批：新增 04 扩散×护栏、06 外绘×场景变换两章 + 4 个轻量交互**
   - 按 0.5 实现；先确认每张新引用图片真实存在；所有 `../outputs/...png` 字面引用。
   - 验收（无头 Edge 即可，脚本模式参考 `video/` 下 Playwright，需 `channel: "msedge"`）：04/06 章章节号/标尺正确；tab 切换 → 图片加载成功；滑块拖动/自动演示无 JS 错误；赛马矩阵按钮切换数据更新；外绘滑块与画幅切换正常；浅/深色、390px 无横向溢出。
3. **第 3 批：验收、文档、部署**
   - 跑：`python scripts/verify_phase2.py`（ALL PASSED）、`node --check` 检查被改 JS、Playwright 截图检查深/浅色 + 移动端 + 讲解模式。
   - 如只改 `web/cinema_gallery.html` 内联样式/脚本，无需改 `?v=`；若改任何外链 JS/CSS 按 §5 递增版本并同步 `index.html` / `home.html`。
   - 提交 `main`（代理推送：`git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main`）。
   - 重建 gh-pages：`python scripts/build_gh_pages.py --out ../gh_pages_site`（必须 `[PASS]` 且审计通过；当前基线 17 部 / 419 文件 / 约 21.37 MB）；在 `../gh_pages_site` 提交并推 `gh-pages`；确认线上 `web/cinema_gallery.html` 更新。
   - 更新 `README.md` / `docs/EVOLUTION.md`（新增 Slide 28 记录本次“亮点化改造”）/ 本 HANDOFF §6 交班状态；`video/README.md` 无需改（视频未变）。
4. **验收清单（另一 Agent 完成时逐项自查）**
   - [ ] 页面仍是原版 B612 + 插画 + 互动展台气质，非整页重写；主页 `web/home.html` 未改。
   - [ ] 章节顺序、CHAPTER 编号、标尺、`sections` 数组、`#presentToggle`、键盘翻页一致。
   - [ ] 00 星河导览胶囊可跳到 01/02/03/04/05/06/07 对应章节。
   - [ ] 04 扩散揭示滑块 + 赛马矩阵、06 外绘滑块 + 画幅切换正常，数据真实。
   - [ ] 原 4 算子展台、`#videoOps` 7 算子、`#spatialCanvas` 剧情树、`#depth25dCanvas` 2.5D、5 重帷幕、片库全部未破坏。
   - [ ] 深色 / 浅色逐章截图文字、按钮、灯条、星图、浮层不“糊在背景里”；390px 无横向溢出。
   - [ ] 所有字面 `../outputs/...png` 均存在；gh-pages `build_gh_pages.py` 通过；`verify_phase2.py` 通过；`main` / `gh-pages` 已推送。


### 0.8 附：演示视频 v4 制作交接（已完成；素材/经验可复用）

> 本节对应 `video/`，完整细节见 `video/README.md`。视频已交付（`main@9195d13`，README 对齐 `ae68202`），**不是当前待办**；但若用户要求改视频、补镜头、重录或用视频素材做介绍页，下一 Agent 按本节即可接手，避免重踩坑。

**成片状态**
- 最终文件：`video/out/dreamwarp_demo.mp4`（gitignored），**93.28s / 5,597 帧 / 1920×1080 @ 60fps CFR，H.264 High CRF 16，77,100,884 字节（约 77.1 MB）**；全片 1× 真实录制素材，无加速、无预重定时；`verify` 自检 0 暗帧。
- 归档（均 gitignored，`video/out/archive/`）：v2 `dreamwarp_demo_v2_168s.mp4`（168.70s / 10,122 帧 / 139 MB）、v3 `dreamwarp_demo_v3_91s.mp4`（91.02s / 5,461 帧 / 88.8 MB）、v3.5 `dreamwarp_demo_v35_86s.mp4`（86.02s / 5,161 帧 / 85.5 MB）。
- **v4 用户定稿口径**（不要擅自加回旧板块）：删去开头“四站旅程”议程；**取消算子展示、画风万花筒、五步管线**；只用 1× 舒适节奏完整呈现 **“一个故事的生成过程 + 完整播放与互动流程”**：真实造梦工坊调用 → 主推 22 幕分支长片《零点钟楼：逆流时砂与双生真凶》的海报 → 2.5D 定格展演 → 魔镜透视×分叉选择 → 终章分叉×四结局 → 剧情星图。旧视频中的 7 种算子舞台图已迁入项目介绍页 `#videoOps`，画风由原版五重帷幕承载，技术讲解由介绍页/汇报人负责。
- v4 时间线（`timeline.ts` 计算）：开场 3.6s → 工坊·写开头/选规格 14.57s → 工坊·真实调用等待 3.20s → 工坊·结果 8.03s → 主推长片海报 4.80s → 2.5D 定格 7.60s → 魔镜×分叉 15.27s → 终章分叉×结局 16.90s → 剧情星图 15.52s → 片尾 3.80s = 93.28s。

**管线与关键文件（`video/`）**
| 文件 / 目录 | 作用 |
| --- | --- |
| `story_specs.json` · `generate_storyboards.py` | 演示故事规格（4/7/13/22 幕 × 5 大画风 + 自定义敦煌），可经真实 `/api/dream` 批量生成分镜 |
| `recorder.mjs` | Playwright（`channel: "msedge"`）驱动网页并录制：模式 `home`（真实 `/api/dream` 并保存响应）、`hold`、`lens`、`ending`、`feature`（一次跑 hold→lens→ending→map）、`map`、`stories`；CDP `Page.startScreencast` 抓 1920×1080 JPEG q92 帧并去重+记时戳；`glide()` 用 raw CDP `Input.dispatchMouseEvent` 每 16ms fire-and-forget 保证鼠标平滑；rAF 合成 `pointermove` 做 2.5D 轻晃；v4 `home` 打字 44ms/字、滑行 420–520ms；`ending` 用 raw CDP 左键在 `#glCanvas` 从 28% 拖到 72% 完成 `depth_peel` |
| `assemble_clip.py` | OpenCV 将捕获帧重采样为 CFR 60fps MP4 到 `video/public/recordings/`，并写同名 `*.timeline.json` 事件时间轴 |
| `build_video_data.mjs` | 汇总 timeline / storyboard / manifest，复制舞台图/景深图到 `video/public/assets/`，生成 `video/remotion/src/generatedData.ts`（gitignored） |
| `remotion/src/{index.ts,Root.tsx,timeline.ts,Demo.tsx}` | Remotion 4.0.551 合成工程，composition `DreamWarpDemo`，1920×1080 @ 60fps；v4 只保留开场、造梦工坊（写开头/等待/结果）、交互放映厅（海报/2.5D/魔镜×分叉/终章分叉×结局/星图）、片尾 |
| `auto_pipeline.py` · `cluster_jobs.py` | 集群提交/轮询/拉回与无人值守“轮询→拉回→录放映厅→生成数据→渲染”；`cluster_jobs.json` 记录各任务状态（含 1183283 `CANCELLED`） |
| `make_fast_stories.py` · `preview_stills.mjs` | `make_fast_stories.py` 是 v3.5 遗留的 1.6× 预重定时脚本（v4 不用）；`preview_stills.mjs` 渲染预览静帧 |

**v4 录制素材（`video/public/recordings/`，全部 gitignored）**
- `home_dream_dunhuang_deer.mp4`：47.81s（1,461 捕获帧 → 2,888 CFR 帧），现场真实调用 `deepseek-chat`：Pass 1 6.9s + Pass 2 11.5s 一次通过生成《月牙泉下莲铃归》（7 幕 · 4:3 · 自定义敦煌画风「敦煌壁画 · 鎏金青绿 · 飞天藻井」）；响应存同目录 `home_dream_dunhuang_deer.response.json`。
- `feature_lens.mp4`（17.25s）：分叉一 Shift 魔镜预览支线 A/B → 悬停 1.15s 入支线 A → 2.5D 轻晃（成片取 15.27s）。
- `feature_ending.mp4`（18.72s，v4 新录）：自动穿行时按 1 选支线 A 解锁结局三 → Shift 魔镜依次预览结局一/二/三 → 悬停结局三（线索「双生印记」）→ `depth_peel` 拖拽剥离 28%→72% → `#endingStoryPanel` 结局回响（成片取 16.90s）。
- `feature_hold.mp4`（10.4s，复用）2.5D 定格展演；`feature_map.mp4`（15.98s，复用）剧情星图完整巡览（成片各取 7.60s / 15.52s）。

**集群编译与素材状态**
- 主推《零点钟楼》`chronos_clocktower_mystery_22`（CS172 约 2h19m，25 节点·2 分叉·4 结局·7 算子）；`dream_bronze_furnace`（22 幕，约 2h19m）；`dream_inverted_sundial`（7 幕，约 1h23m）；`dream_lantern_bridge`（13 幕，约 12min）；`dream_candle_fleet`（13 幕，约 10min，备选未剪入）；`dream_whale_library`（4 幕，约 38min）。
- **重要未完成项（无碍当前视频，但若重编译需知晓）**：`dream_dunhuang_deer` 在仓库/线上仍是已编译的 v3 分镜《九色鹿与莲花铃》（任务 1182273，约 5.5min，CLIP 23.0–26.6）。v4 重录 `home` 捕获的新《月牙泉下莲铃归》分镜曾提交 1183283，因 CS172 满载（预计排队到 21:09）已 `scancel`，状态记于 `cluster_jobs.json` 为 `CANCELLED`；录屏后已从备份把 `outputs/stories/dream_dunhuang_deer/` 恢复为 v3 编译版并通过 `verify_phase2.py`。**若未来重录 `home`，注意它会写入新 `storyboard.json`，未编译前要恢复备份以保持线上与本地一致，并重跑 `verify_phase2.py`。**
- 旧视频的 7 种算子舞台图（`chronos` 真实舞台图 A→B）现由 `web/cinema_gallery.html#videoOps` 使用，源文件在 `outputs/stories/chronos_clocktower_mystery_22/`；不要删除。
- 视频只在本地产出，**不进入 gh-pages**（`build_gh_pages.py` 只复制 `web/` 与架构画册）。

**重新生成命令（PowerShell，从仓库根）**
```powershell
python scripts/serve_web.py --port 8000          # 读取 gitignored .env 的 DeepSeek Key / 集群配置
cd video
node recorder.mjs feature                        # 或分别 hold / lens / ending / map；工坊真实录制：node recorder.mjs home --story dream_dunhuang_deer
node build_video_data.mjs --home-story dream_dunhuang_deer
npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16 --gl=angle --concurrency=8 --image-format=jpeg --jpeg-quality=90 --x264-preset=veryfast --pixel-format=yuv420p
```
- 本机渲染约 19 分钟；可先 `npm run studio` 预览，`node preview_stills.mjs` 出静帧。
- 环境：Node 18+（`video/` 内 `npm install`，Playwright 1.66.1 + Remotion 4.0.551 + React 18）、Python + OpenCV（`cv2`）、Microsoft Edge（`channel: "msedge"`，无需下载 Chromium）、本地 `serve_web.py`。`.env`、`video/node_modules/`、`video/public/recordings/`、`video/public/assets/`、`video/out/`、`generatedData.ts` 均已 gitignore，**绝不提交密钥/大录屏**。

**踩坑与修复记录（重做时必看）**
1. **Remotion `OffthreadVideo` 的 `playbackRate` 会在约 83 帧后变黑**：v3.5 万花筒改用 `make_fast_stories.py` 把 1.6× 烘焙进 mp4v 片段；v4 已完全取消快放。不要直接依赖 `playbackRate`。另外避免 `OffthreadVideo` 嵌套 `Sequence` 引起挂载偏移，尽量用绝对时间线与固定帧定位。
2. **录屏鼠标卡顿**：旧 `glide()` 每步 `await page.mouse.move()` 等 Playwright 往返（40–70ms）导致光标跳、工坊段像卡住；必须用 raw CDP 16ms fire-and-forget。
3. **终章 `depth_peel` 拖拽**：Playwright 高层的鼠标拖拽可能不生效，需 raw CDP `Input.dispatchMouseEvent` 按住左键在 `#glCanvas` 上从画布 28% 拖到 72%。
4. **录屏真实性与结果等待**：`home` 必须等真实 `/api/dream` 返回并出现结果页（v4 真实等待约 25s）；等待头尾可在 Remotion 剪辑时裁掉，但不要伪造加载。
5. **干跑/重跑前检查**：确认 `video/public/recordings/*.mp4` 与 `.timeline.json` 时间戳对应、`outputs/stories/<主推 id>/storyboard.json` 与已编译舞台图一致（必要时从备份恢复）、`generatedData.ts` 重新生成；成片生成后像本轮一样用 OpenCV 做一次暗帧/帧间差自检。
6. **集群约束**：只取消/轮询自己提交的 `dw-` 演示任务，绝不碰用户自己的集群任务；恒源云 3090 已关机，不再使用（其密码从未写入仓库，也不要在文档/命令中出现）。



### 0.9 演示视频 v5 与介绍页面向观众改写（2026-12-30 已完成并接入本地预览）

> 用户最新反馈：前一版新视频“中文配音像汉奸”，要求“正常的高质量汉语配音，像宣传视频语音包、自然像真人”，并检查修复卡顿；随后设定目标：视频清晰、分辨率高、流畅无卡顿，普通话高质量语音有“活人感”，有科技感（参考何同学、3Blue1Brown），完整流畅地展示和解说一个完整故事的生成与演示环节；网页项目介绍板块按清晰主线和逻辑排序，面向观众而非软件工程师，专业词汇必须解释；以观众视角反复审视视频与网页配合。  
> **注意**：上一 Agent（Codex）曾声称已把视频工作写入 `HANDOFF.md`，但该文件当时实际没有“镜钟/视频 v5”相关记录（只留下 `video/README.md` 的「下一版录制与网页接入」小节与工作区未提交改动）。视频与网页现状以 `video/README.md` 的「v5」节和本节为准。

- **最终成片**：`video/out/dreamwarp-demo-v5-60fps.mp4`（**74,410,141 字节 ≈ 74.4 MB**，gitignored；2026-12-30 03:30 复审修订版）+ 封面 `video/out/dreamwarp-demo-v5-60fps.jpg`（28.6s 魔镜画面）；中间无音轨母版 `video/out/mirror-v5-1080p60-video.mp4`。规格：**1920×1080 @ 60 fps CFR / 4,543 帧 / 75.72 s**，H.264 High（libx264 `veryfast` CRF 16，maxrate 20M，视频 7.7 Mbps），AAC 48 kHz 立体声，整体 **−16.6 LUFS / 真峰值 −4.1 dBTP / LRA 19.2**。
- **结构**：片头卡 1.8s → 造梦工坊 22.5s（输入故事开头 6s / 《镜钟迷宫》生成记录 6s / 浏览分镜与三条结局 6s / 查看后台任务 4.5s）→ 2.5D 景深 3s → 按住 Shift 魔镜预览 5s → 《镜钟迷宫》完整放映 · 已编译版本 41.02s → 片尾卡 2.4s。工坊与交互段每个镜头对当前操作区域做 1.23–1.36× 平滑推近（科技感运镜）；第 3 镜镜头目标 `(0.60, 0.54, 1.25)` 随右侧分镜栏推近，第 3 镜内先把页面滚到分镜栏，再把分镜时间线内层滚动框（`max-height:560px; overflow-y:auto`）平滑滚完 SEG 01–07 并在三张结局卡（归还时间 / 留在书库 / 驶入星海）上停留至镜头结束。
- **配音（替换旧 TTS）**：旧版用 Piper `zh_CN-huayan-medium` 与临时生成的 Sound 语音，听感生硬、口音不自然。v5 改用 **Microsoft Edge TTS 神经语音**（`edge-tts`，`zh-CN-YunyangNeural` 普通话新闻播音男声），`video/out/make-narration.py` 逐句生成、裁静音、按画面时间摆放、峰值归一；另备 3 套可直接替换的完整母带：`video/out/voice-candidates/{YunjianNeural,YunxiNeural,XiaoxiaoNeural}/narration-v5.wav`（与成片同时间线，换配音只需替换 `mix-v5.py` 的语音参数重混，视频流 copy）。解说词 6 句（含 1.8s 片头偏移）：2.25–7.71s 输入开头；8.00–12.94s 生成记录；14.00–19.47s「沿着分镜往下看，每一幕的剧情、字幕和转场，还有三条结局，都已经写好。」（与画面里的 SEG 卡、转场徽标、三张结局卡逐项对应）；19.80–23.86s 提交任务；24.35–27.56s 2.5D 定格；27.60–33.14s 魔镜预览并引出完整放映。完整放映段（32.3–73.3s）不压解说，只留轻音效与钟摆滴答。
- **流畅度修复（30fps → 60fps 逐帧重录）**：旧版整片 30fps，缩放/滚动/转场在 60Hz 屏幕上有明显抖动；更早的真人时间抓屏 `home_mirror_clock_labyrinth_demo.mp4` 在 60fps 下 91% 是重复帧。v5 全部用虚拟时钟逐帧步进重录：
  - `node video/recorder.mjs cinema --id mirror_clock_labyrinth --dark --capture-fps 60` → `video/public/recordings/dark_mirror_clock_labyrinth_cinema_60fps.mp4`（41.32s / 2,479 帧；成片取 0–41.02s，无重复帧）。`--capture-fps` 是本次给 `recorder.mjs` 新增的参数（默认 30，向后兼容）。
  - `video/out/record-workshop-dark-60.mjs`、`record-interaction-dark-60.mjs`：Playwright `page.clock.runFor(1000/60)` + CDP `Page.captureScreenshot` 逐帧截图 → `video/out/workshop-dark-60.mp4`（1,350 帧 / 22.5s）、`interaction-dark-60.mp4`（480 帧 / 8s）。旧 30fps 深色源备份于 `video/out/archive/dark30/`。
  - `video/out/build-v5-60.py` 统一渲染（含片头/片尾深空星点+青蓝光晕+扫光卡，Bahnschrift 技术字体），`video/out/make-effects-v5.py` 生成与新时间线对齐的音效（键入/点击 tick、7 个转场与 4 个段落切换的 sweep、影院段每 1.2s 柔和 tick），`video/out/mix-v5.py` 两段 `loudnorm` 混音。
- **客观验收**（`python video/out/verify-v5.py video/out/dreamwarp-demo-v5-60fps.mp4`，复审修订版实测）：H.264 1920×1080 @60fps / 4,543 帧 / 75.72s / 7.7 Mbps；无亮度 <5 的暗帧（最低 5.0）；平均帧间差 1.20，2s 动效均值 0.16–4.56；重复帧仅出现在片头淡入与片尾字卡（星点微闪的静态段），录制段落无冻结/跳帧；音频 −16.6 LUFS / −4.1 dBTP / LRA 19.2 / 无削波（解码峰值 0.623）；语音 6 句落在 2.2–7.7 / 8.0–12.9 / 14.0–19.4 / 19.8–23.8 / 24.3–27.5 / 27.6–33.1s，与画面对应；影院段 7 次转场 tick 落在 35.2 / 39.8 / 45.7 / 50.5 / 55.4 / 61.0 / 66.2s。
- **复审修订（2026-12-30 03:30，严格观众视角自查后修复）**：
  1. **后台任务段曾露出报错**：旧录屏里轮询状态显示「查询 Job #1183840 状态失败：HTTP 404」——`record-workshop-dark-60.mjs` 的 mock 路由 `'**/api/job*'` 中 `*` 不跨 `/`，匹配不到页面实际请求的 `/api/job/1183840?story_id=…`。改为谓词路由 `u => u.pathname.startsWith('/api/job/')` 并返回与 `serve_web.py` 相同结构 `{ok, job_id, state:'PENDING', pulled, manifest}`，画面现在显示「🚀 GPU Job #1183840 · 状态：PENDING」。
  2. **分镜与三条结局真正入镜**：分镜时间线是内层滚动框，旧录屏只滚页面窗口，SEG 05–07 与三张结局卡从未显示（标题与解说却不符）。现在 12–18s 先把页面滚到分镜栏（约 1460px，1.5s），再用 4.0s 平滑滚完时间线内部（SEG 01–07 → 归还时间 / 留在书库 / 驶入星海，结尾 0.5s 停在结局卡上）；第 4 镜顶部仍保留三张结局卡，随「提交集群 GPU 生成」按钮一起入镜。
  3. **解说第 3 句与画面对齐**：改为「沿着分镜往下看，每一幕的剧情、字幕和转场，还有三条结局，都已经写好。」（语速 +11%，实测 14.00–19.47s，与第 4 句间隔 0.33s），四套候选音色母带全部按新词重生成。
  4. **细节一致性**：预览里的 `home.html` 样例区入口「亮点与 54 部展品」同步为「60 部展品」（与仓库/介绍页一致，也是画面里最后一次出现的数字）；片尾小字由「《镜钟迷宫》现场生成 · …」改为「从一句话到交互放映 · 像素空间变换 · 2.5D 景深 · 多结局互动」，不再与「已编译版本」放映的标注冲突；README 中三处「54 部展品」更新为 60。
  5. **重录与重渲**：`record-workshop-dark-60.mjs` 重录 3m52s（CDP 截图加 `optimizeForSpeed:true`，旧片段备份 `video/out/archive/workshop-dark-60-before-404fix.mp4`，旧成片备份 `archive/dreamwarp-demo-v5-60fps-before-404fix.mp4`）；`build-v5-60.py` 重渲 5m42s；`mix-v5.py` 重混（−16.6 LUFS / −4.1 dBTP）；预览目录与 gh-pages 已同步并重新发布。
- **真实性与待办**：工坊段是对已保存的真实 `/api/dream` 记录与 GPU 提交的逐帧回放；完整放映段采用已编译的 `mirror_clock_labyrinth`，片内字幕与网页脚注均标明「已编译版本」。旧短片任务 1183840 已于 2026-12-29 22:09 被取消，不再监看。三部经典短篇新任务见 §6，当前由 `video/out/watch-classic-preview.py` 实时轮询、完成后拉回并发布候选。
- **网页视频接入**：`web/cinema_gallery.html` 的 `#chapter-overview` 顶部有 `#project-demo`（默认 `hidden`，`scripts/build_gh_pages.py --demo-video <mp4>` 或 `web/assets/dreamwarp-demo.mp4` 存在时启用）；本地预览服务（`video/out/serve-mirror-preview.py`，端口 8769）的 `video/out/mirror-preview-web` 已同步最新页面 + 视频 + 封面，并补齐 24 张缺失作品图（页面 0 个 404）。预览：`http://127.0.0.1:8769/web/cinema_gallery.html#project-demo`。
- **介绍页面向观众改写（`web/cinema_gallery.html`）**：
  - 主线顺序：00 星河 → 01 全貌（演示视频 + 五步管线）→ 02 大模型故事编排 → 03 剧情分支与空间树 → 04 画面生成与质量关卡 → 05 12+1 可逆算子 → 06 超分、外绘与场景变换 → 07 2.5D 交互放映厅 → 08 五重美学与实测 → 09 片库。开头亮点导览扩为 7 个胶囊（桌面 4×2 网格）。01 章新增阅读引导与“第五章算子 / 第六章外绘”对照提示。
  - 文案改为“白话解释在前、术语在后”：故事圣经/因果信物/转场算子/有向无环图/Prompt 互斥/JSON 校验/潜空间 VAE/SDPA/SigLIP/隐藏度 C/领先幅度 Δ/HSV/人体护栏/Householder 反射/拉普拉斯金字塔/CIE Lab/MAE/POM/WebGL2/target_texture/LRU/manifest/verify_phase2/硬切/K=3 等全部补充了直白解释；修正 16:9 预设（1280×768 实为 5:3 接近 16:10）说明；海报/标题/按钮与静态 fallback（`opPlain`、`depth25dPlain`）与 JS 数据同步。
  - `web/home.html` 介绍入口的“54 部展品”更新为 60；`#project-demo` 脚注明示“真实生成记录逐帧回放 + 已编译版本放映 + 新 GPU 任务排队”。
  - 验证：1440px 深/浅主题 0 控制台错误、390px `scrollWidth == clientWidth == 390`；所有交互（扩散双/三视角切换、评分矩阵、画幅切换、四算子、7 视频算子、2.5D 四场景、讲解模式）切换正常；`verify_phase2.py` ALL PASSED；内联脚本 `node --check` 通过。
- **后续可选**：把成片随 gh-pages 发布（`python scripts/build_gh_pages.py --out ../gh_pages_site --demo-video video/out/dreamwarp-demo-v5-60fps.mp4 --demo-preview`，成片 77.4 MB 低于 GitHub 100 MB 单文件限制）；若只想改配音，用 `voice-candidates` 中另一音色重跑 `mix-v5.py` 并复制到预览目录即可。


---

## 1. 仓库与服务当前状态

- **Git 分支与最新提交**（以 `git log` 为准；以下为 2026-12-30 交接时状态）：
  - `main`：2026-12-30 新增 `e1dd1f6`（视频 v5 管线 + 介绍页面向观众改写 + 文档）、`eeda796`（gh-pages 审计允许省略 `story_` 前缀）、`79dc64f`（记录 v5 部署与线上验证）与 `721cead`（v5 复审修订：任务状态、分镜与三条结局入镜、解说第 3 句，及文档数字同步）；此前节点包括 `77e2fc9`（介绍页亮点化：00–09 标尺、五步管线、扩散/评分/外绘/画幅展台）、`2d2f555` / `e40773f`（HANDOFF 交接设计 + v4 视频管线）、`59a69bb`（全站浅色模式）、`d2dea3b`（恢复原版介绍页 + 小步微调）等。
  - `gh-pages`：由 `scripts/build_gh_pages.py` 构建的 17 部精选 WebP 静态展厅；2026-12-30 已发布到 **`4676573`**（介绍页新文案 + v5 首版成片，叠加在架构画册更新 `03bbd38` 之上），随后于 03:30 复审后发布 **`0f9d002`**（421 文件 / 93.66 MB，含更新后的 `web/assets/dreamwarp-demo.mp4` 74,410,141 字节）；线上 `https://hezy116.github.io/DreamWarp/web/cinema_gallery.html` 与视频地址已验证（视频 200 OK）。每次 `main` 的 `web/` 或 `docs/DreamWarp_Architecture_Guide.html` 改动后必须重建并推送。
- **本地 Web 服务**：2026-12-30 交接时 `serve_web.py --port 8000`（仓库根）与 `video/out/serve-mirror-preview.py --port 8769`（`video/out/mirror-preview-web`）仍在运行；新会话可按需停止/重启。
- **GitHub 推送代理**：本机访问 GitHub 需走本地代理 `127.0.0.1:7897`：
  ```powershell
  git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main
  ```

---

## 2. 必读文档索引（工作目录内相对路径）

1. `README.md`：项目总览、目录结构、核心实测指标与运行命令。
2. `docs/EVOLUTION.md`：项目完整演进史（v1 → v6.1，共 22 阶段）。
3. `docs/DreamWarp_Architecture_Guide.html`：零门槛交互式技术原理画册（由 `scripts/build_architecture_guide_html.py` 生成）。
4. `docs/color_invert_improvement_report.md`：Householder 正交亮度反相 `luma_invert` 与防荧光护栏报告。
5. `docs/long_story_audit_and_improvements.md`：长故事叙事审计与改进报告。
6. `docs/5min_showcase_plan.md`：5 分钟项目展示脚本（网页为主战场 · 时间轴/选片/操作卡/问答预案）。
7. `docs/ai_dream_homepage_plan.md`：AI 续梦主页与创作过程展示方案（输入补全故事、固定风格/长短选项、主页信息架构、答辩创作过程脚本、分期实施）。
8. `web/home.html` + `home.css` + `home.js`：**AI 造梦工坊主页（已实现 P0，gh-pages 根入口）**；预设缓存 `outputs/dream_presets.json` 由 `scripts/build_dream_presets.py` 生成；后端新增 `StoryDirector.complete_dream()` 与 `/api/dream`；`dreamwarp/__init__.py` 自动加载本机 gitignored `.env`（`LLM_API_KEY / LLM_BASE_URL / LLM_MODEL=deepseek-flash`）。
9. `video/README.md`：**演示视频 v4 管线完整说明**（录制模式、素材清单、实测记录、历史版本；§0.8 为交接摘要）。

---

## 3. 常用命令（均在 `DreamWarp\` 根目录下执行）

```powershell
# 1. 启动本地 WebGL2 展厅 + Story Director API 服务（默认端口 8000）
python scripts/serve_web.py --port 8000
# 访问：
# - AI 造梦工坊主页：http://127.0.0.1:8000/web/home.html
# - 项目介绍（互动展台）：http://127.0.0.1:8000/web/cinema_gallery.html
# - 交互放映厅：      http://127.0.0.1:8000/web/index.html

# 2. 前端改动后必跑：全量 10 个 JS 语法检查 + Phase 2 契约验收
Get-ChildItem web\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
python scripts/verify_phase2.py

# 3. 算子数学单元测试
python scripts/verify_iter1_ops.py; python scripts/verify_iter3.py

# 4. 重新生成技术架构 HTML 画册
python scripts/build_architecture_guide_html.py

# 5. 完整更新并发布 gh-pages 在线展厅（build_gh_pages.py 仅负责本地生成静态目录，不提交也不推送）
python scripts/build_gh_pages.py --out ..\gh_pages_site
git -C ..\gh_pages_site init -b gh-pages; git -C ..\gh_pages_site add -A; git -C ..\gh_pages_site commit -m "deploy(gh-pages): update static gallery"
git -C ..\gh_pages_site -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push --force https://github.com/hezy116/DreamWarp.git gh-pages
```

---

## 4. 核心模块与当前架构契约

### 4.1 后端生成与编排管线（`dreamwarp/`）
- `if_anagrams.py`：`DeepFloyd IF` 像素空间多视角扩散，支持 12+1 双射算子、自研正交亮度反相 `luma_invert` 与 `K=3` 三视角 `rot180_luma`，启用 SDPA 真 Batch 并行。
- `scorer.py`：`SigLIP-Base-384` 多算子赛马评分、负 Margin 强惩罚（`3.5×`）、HSV 防荧光惩罚与防残缺人体护栏。
- `pixel_sr.py`：`Swin2SR 4×` 对称融合超分与 `K` 向交集投影。
- `sdxl_zoom.py` & `color_transfer.py`：`2.6×–2.8×` 偏心无边框外绘、多传送门空间树（`multi_portal_outpaint`）、6 层拉普拉斯金字塔融合与局部径向 CIE Lab 边界对齐；支持 `1:1 / 16:9 / 4:3 / 3:4` 多分辨率。
- `depth.py`：`Depth Anything V2` 离线深度估计与缩放边界连续对齐（`align_zoom_depth_maps`）。
- `director.py` & `compiler.py`：Pass 1 故事圣经 + Pass 2 分镜双阶段 LLM 架构师、语义路由、因果信物审计与多核/分叉编译；《小王子》旗舰长片 `outputs/stories/little_prince_grand_odyssey_56` 为 **66 段连续变换 · 66 节点 · 6 结局 · 0 处硬切**。

### 4.2 前端画廊与放映厅（`web/`）
- **全站统一主题**：除 `docs/DreamWarp_Architecture_Guide.html` 外，造梦工坊主页 / 项目介绍页 / 放映厅全部固定使用 `obsidian-louvre`（与造梦工坊一致的星云渐变 + 星空萤火虫）；项目介绍页底部主题切换条与放映厅「视觉基调」下拉均已移除，`?theme=` 与 localStorage 主题不再生效。
- **项目介绍页 / 互动展台（`web/cinema_gallery.html` + `web/cinema_reel.js`）**：
  - 顶部为全站统一的 `.site-nav`（造梦工坊 / 项目介绍 / 交互放映厅 / 架构画册），与主页、放映厅一致；默认背景采用主页同款星云渐变 + 固定全屏星空/萤火虫（`#dreamSkyBg` / `#dreamFirefliesFg` 为 `position: fixed`），仍保留 8 套视觉基调切换（主题切换条）。
  - 开屏 `36,000` 颗 WebGL2 星尘粒子 + 同步 3D 半透明底图构成 B612 星球，可变形为 **12 重**梦境场景（已隔离 `quadVao` / `particleVao`、使用 `premultipliedAlpha: true` 并带有 3D 微漂浮效果）。
  - 放映厅已移除剧情星图侧栏单独的萤火虫画布（`#mapFirefliesCanvas` / `DreamStoryMap.initFireflies` 已删除），仅保留主页同款背景星空萤火虫。
  - **加载性能（`v60`）**：`shader.js` 拆分为 zoom/warp/tile 三个专用程序（zoom ~0.66s、tile ~0.26s 先/并行链接，warp ~2-3s、transition ~0.4s 后台懒链接）；`app.js` 按段落类型切换 bundle。`selectManifest` 改为渐进加载：先只加载起始幕 + 下一幕贴图立即出首帧/遮罩，其余贴图按播放顺序每批 4 张后台加载（`loadToken` 取消旧队列；`isSegmentLoaded`/`ensureSegmentTextures` 按需补载；`pendingTextureLoads` 去重）。实测本地首帧从 ~8.1s 降到 ~1.6s；切换展品 ~0.7s 并正确回到起始幕 + 开场遮罩。
  - 内容定位为「设计思路、亮点与互动细节」：CHAPTER I 4 大算子展台、CHAPTER II 空间剧情树、CHAPTER III 2.5D 展台、CHAPTER IV 五重画风帷幕、CHAPTER V AI 造梦工坊入口、CHAPTER VI 典藏片库（不重复主页/架构画册的冗长文字介绍）。
  - 注意：`.container { position: relative }` 使 `offsetTop` 相对容器而非文档，滚动定位/标尺高亮必须用 `getBoundingClientRect().top + scrollY`。
  - 注：第三章 2.5D 展品的浮雕打光由 `DEPTH25D_DATA.*.isMonument` 控制，项目介绍页不存在 `#depthLightBtn`。
- **交互放映厅（`web/index.html` + `app.js` + `style.css` + `shader.js` + `storymap.js` + `mechanisms.js` + `freeform.js` + `particles.js` + `transitions.js` + `monument.js` + `director_studio.js`）**：
  - **开场模式选择遮罩（`#startOverlay`）**：载入作品后先由用户选择「互动探索开始」或「影院连播开始」。
  - **波动魔镜（`canUseMagicLens()`）**：严格限定仅在**剧情分叉路口**可用；提示文案为「按住 Shift 打开魔镜」（右键仍可用），开启后指针靠近分叉点（UV 距离 ≤ 0.17）才实时预览对应分支，远离时提示「靠近分叉点窥探分支」；非分叉片段、结局面板与 ending 节点均隐藏提示灯；自由探索梦境分支同步使用 Shift + 靠近分叉点文案；魔镜通过 `u_aspect` 保持正圆。
  - **2.5D POM 立体视差（`shader.js`）**：`#parallaxBtn` 的「✨ 2.5D 定格展演」**默认开启**，只在画面真正定格（段首/段尾停留、identity 静止幕、暂停/结局定格）时生效；每次定格显示金色提示「✦ 在画面上移动鼠标观看 2.5D 效果」；定格倒计时结束后若鼠标仍在画布上（`pointerOnCanvas`）则保持 2.5D 并等待鼠标离开画布才进入下一幕。着色器采用**按 `u_pomWeight` 驱动的 1.6% 过采样**（`overscan = 0.016 * pomW`，移除旧 `borderGuard` 边缘渐隐）消除边框带扭曲；权重为 0（关闭/转场/运动）时返回原始 `uv` 保证开关前后逐像素一致。**纪念碑谷 2.5D 法线浮雕打光默认关闭**（仅存在于**放映厅顶部设置菜单** `#galleryPopover` 内的 `#depthLightBtn` 开关）。
  - **剧情星图侧栏（`storymap.js`）**：**无边框、透明底板、支持上下滚动**的纵向星图，直接浮于页面星空之上；大号发光星辰徽章（当前金色星芒、已探索冰蓝光轨、已抵达结局翠绿、未解锁灰虚线）+ 星尘/星云背景；单节点标题在右侧大字号显示，多分支节点在下方双行显示；直线段默认折叠为 `⋯ ×N` 胶囊并支持点击展开/收起；点击蓝色已探索星辰快速倒序逆变换回溯，未到达/未解锁节点严格锁定；弹窗版采用同一纵向滚动星图（线性故事也可查看），保留滚动位置与焦点居中；终章显示自回归流式尾声面板。
  - **开发模式收纳**：底部时间轴与倍速调试栏默认隐藏，仅在开启「🛠 开发模式」时显示（纪念碑谷转轮与实验滤镜已移除）。

---

## 5. 硬性工程约束（务必遵守）

1. **Shell 环境**：本机为 **Windows PowerShell 5.1**，多命令串联请使用 `;`（勿使用 `&&` 或 `||`），勿假设 POSIX 工具存在。
2. **零外部依赖**：`web/` 目录下禁止引入任何外部 CDN 链接，保证离线与 GitHub Pages 可独立运行。
3. **DOM 与 Shader 契约**：`verify_phase2.py` 会校验 `web/app.js` 中所有 `document.getElementById(...)` 在 `web/index.html` 中均存在、无 TDZ、所有 54 部 `manifest` 及 12 个 DAG 资产完整，且 `web/shader.js` 中 `applyMagicLens(` 出现次数 `<= 2`。
4. **敏感信息与大文件**：`.env`（含本地 LLM API Key 与 Slurm 集群 SSH 配置）与大体积原始 PNG 均在 `.gitignore` 中，切勿提交到仓库。
5. **浏览器缓存版本号（`?v=`）**：
   - `web/cinema_gallery.html` CSS 为内联，仅引用 `cinema_reel.js?v=v52`（已移除底部 8 套基调切换条）。
   - `web/home.html` 引用 `home.css?v=4`、`home.js?v=6`、`cinema_reel.js?v=v52`；`web/cinema_gallery.html` 为内联样式/脚本，无 `?v=` 版本号。
   - `web/index.html` 当前为混合版本号：`style.css` 为 `v58`（底部交互提示条单行 + 浅色模式对比度覆盖），`cinema_reel.js` 为 `v52`，`shader.js` 为 `v60`，`app.js` 为 `v62`（浅色/深色模式切换 + 星图刷新），`storymap.js` 为 `v54`（浅色星图调色板），`mechanisms.js` 为 `v47`，`freeform.js` 为 `v29`，`particles.js` / `transitions.js` / `monument.js` / `director_studio.js` 为 `v28`。
   - 修改任意 `web/*.js` 或 `web/style.css` 后，请把**对应引用标签的 `?v=` 递增**（或统一递增全部引用版本号），防止浏览器命中旧缓存。
   - **浅色模式**：`home.html` / `cinema_gallery.html` / `index.html` 共享 `localStorage["dreamwarp_color_mode"] = "light" | "dark"`，`<body>` 后紧邻的内联脚本在首帧前把 `data-theme` 设为 `ivory-atelier`（浅色）或 `obsidian-louvre`（深色）；每页导航新增 `.mode-toggle#colorModeToggle` 按钮，切换时同步调用 `syncThemeColors()`（天空/萤火虫/粒子）并重绘剧情星图。架构画册 `docs/DreamWarp_Architecture_Guide.html` 的 `#themeBtn` 读写同一 key（`html[data-theme]`）。
6. **性能契约（2026-12-27 优化，务必不要回退）**：
   - `shader.js` 拆为 `FRAGMENT_SHADER_SRC`（核心 modes 0/1/2）与 `TRANSITION_FRAGMENT_SHADER_SRC`（mode 3 电影转场，仅用 `samplePlain` 轻量采样）。**切勿在 mode 3 里重新调用 `sampleOut`（POM）**：单程序时这台 Intel UHD 首次打开要阻塞 ~9.5s 编译；拆分后核心 2.7s、转场 0.8s 后台懒编译。`verify_phase2.py` 仍校验 `u_mode == 3`、`u_warpType == 20..24`、`applyMagicLens(` ≤ 2。
   - `app.js` 主程序用 `KHR_parallel_shader_compile` 非阻塞轮询；`render()` 开头有 `if (!shaderReady) return;`；转场程序未就绪时走纯静帧回退并在就绪后自动重绘；玩家天空/萤火虫 `ensurePlayerSky()` 延迟到 shader 就绪后创建。主 WebGL 上下文为 `antialias:false, preserveDrawingBuffer:false`。
   - `cinema_reel.js` 所有 rAF 循环经 `createVisibilityLoop` 在离屏/标签页隐藏时自动暂停；环境天空层 DPR 上限 1x、30fps 节流、萤火虫用预渲染 sprite、星空按 tint×alpha 分桶批量 fill。`storymap.js` 萤火虫仅在星图画布可见时运行。
   - 修改性能相关代码后建议用无头 Edge 实测（1440×900，DPR 1/2）：播放器首帧就绪 ≤5s、待机与连播 ~54–56fps、画廊 DPR2 ~56fps。

---

## 6. 交班状态、已知小项与后续待办

- **亮点功能与技术改造**：`web/cinema_gallery.html` 已加入 00–09 标尺、五步管线、两遍 DeepSeek 编排、两／三视角揭示、真实 SigLIP 矩阵、算子导览、2.8× 外绘对比、四画幅切换与实测数据板；2026-12-30 进一步把全页文案改为面向观众的白话解释（详见 §0.9），并在演示视频下方加真实性脚注。保留原有 B612、剧情树、四算子与七组钟楼素材、2.5D 展台、帷幕和片库。评分展示已归档的指标，画幅使用四部作品的真实输出。
- **演示视频 v5（2026-12-30）**：`video/out/dreamwarp-demo-v5-60fps.mp4` — 1920×1080 @ 60fps，75.72s / 4,543 帧，74.4 MB（复审修订版，74,410,141 字节）；片内为 Edge TTS `zh-CN-YunyangNeural` 普通话神经语音解说 + 对齐音效（−16.6 LUFS / −4.1 dBTP），另备 `YunjianNeural` / `YunxiNeural` / `XiaoxiaoNeural` 三套候选母带。此前 Codex 尝试的 Sound 私有音色已废弃，不再使用。旧 Pipper/自然时间抓屏版本与 404 旧片段备份在 `video/out/archive/`。影院段仍为已编译的 `mirror_clock_labyrinth`（片内已标注「已编译版本」）；新分镜 `mirror_clock_labyrinth_demo` 的任务 1183840 已取消，待三部经典短篇（见下条）完成后可重录并替换首页演示。详见 §0.9。
- **新故事生成（2026-12-30）**：Slurm 任务 `1184556`（杰克与魔豆）、`1184557`（拇指姑娘）、`1184558`（爱丽丝梦游仙境）均为 `PENDING (Priority)`；当前 `squeue --start` 估计依次为 04:20、04:46、06:21 CST。CS172 分区节点 GPU 均已分配；集群唯一观测到的空闲 L40 分区只允许其他账户，不能使用。`video/out/classic-shortlist-jobs.json` 保存映射，`video/out/watch-classic-preview.py` 已改为轮询、完成后自动 `pull_story`、检查多结局并同步至本地候选页。完成后仍须逐条实测路线时长（≤30s）、剧情连贯性与算子覆盖，选片后再重录并替换首页演示。
- **验证与发布**：本地 `verify_phase2.py`、内联 JS 语法检查、Edge 交互及 390px 深浅色检查通过。GitHub Pages 静态产物已在忽略目录 `dist_gh_pages/` 完成构建与审计，包含 17 部作品、419 个文件，约 21.40 MB。在线站点由 `gh-pages` 分支发布。

- **上次交班进度**：截至 `main@` 最新提交（含 v52 取景一致性修复，`gh-pages` 已同步重建）。Antigravity 阶段的所有需求均已完成；Claude 接手后完成部署脚本两项小修（`88fdad5`）、整站性能优化（`cbb46fb`）、5 分钟展示方案（`76913be`）以及播放衔接/掉帧修复（`0810dde`：《小王子 56 幕》连续播放 58.6–60fps、切幕无长任务、段间边界像素级连续），**无半途中断的未完成代码改动**，等待用户指派下一项新任务。
- **项目介绍页（`web/cinema_gallery.html`，导航「📖 项目介绍」）**：定位为设计思路 + 互动展台（算子 / 2.5D / 剧情树 / 五重画风 / 工坊入口 / 典藏片库），冗长的项目总览与说明已删除；粒子彩蛋 12 重场景；顶部为统一 `.site-nav`、背景与主页一致（星空固定全屏）。
  - 2026-12 汇报向微调（保留原版 B612 星球与互动展台设计，未重写）：章节顺序重排为 工坊 `#chapter-workshop` → 2.5D `#chapter-25d` → 剧情树 `#chapter-spatial` → 算子 `#chapter-operators` → 美学 `#chapter-aesthetics` → 片库 `#chapter-catalog`，CHAPTER 编号、右侧标尺顺序与内联脚本的 `sections` 数组同步更新；算子章节尾部新增 `#videoOps`「《零点钟楼》七幕核心算子 · 真实舞台图」（7 组 chronos 舞台图 A→B，点击 tab 重播 2.4s 变换，14 张字面 `../outputs/...png`）；右侧标尺新增 `#presentToggle`「🎤 讲解模式」（切换 `body.present-mode` 隐藏 `.chapter-art` / `.illus-tag`，快捷键 `P`），并支持方向键 / PageUp/PageDown 按章节平滑滚动（偏移 64px）；剧情树章节补充魔镜透视 / 分叉选择 / 剧情星图说明与《零点钟楼》直达按钮；展品计数改为 60 并由 `outputs/index.json` 动态覆盖。
- **AI 造梦工坊（主页）**：
  - 入口：`web/home.html`（本地 `http://127.0.0.1:8000/web/home.html`；gh-pages 根 `index.html` 已重定向到它）。
  - 三种结果来源：进入 `web/home.html` → 输入任意故事/残片/开头（输入框 placeholder 每 3.8 秒随机轮换小故事，也可点「🎲 换个灵感」随机填入）→「✨ 自动补全并生成梦境动画」：有 `.env` LLM Key 且本机 `serve_web.py` 运行时走 `/api/dream` 实时生成（`deepseek-flash`，4 幕约 30–40 秒）；输入内容命中预设且选项一致时直接展示与预生成成片一致的缓存分镜；纯静态站/无 Key 时走缓存或提示。
  - 密钥安全：API Key 只写在被 `.gitignore` 忽略的本机 `.env` 中，**绝不要提交 `.env` 或把 Key 写进前端/文档**（GitHub Pages 为纯静态站不携带后端 Key）。
  - 验证/重建：`python scripts/build_dream_presets.py` 重建预设；`python scripts/verify_phase2.py` 与全部 JS `node --check`；gh-pages 由 `scripts/build_gh_pages.py` 构建（已复制 `dream_presets.json`、根重定向至 `web/home.html`）。
- **已知非阻塞小项**：
  1. ~~`build_gh_pages.py` docstring 写 15 部~~ → 已修正为 17 部；`build_site()` 重建输出目录时会**保留 `.git`**（不再整目录 `rmtree`），重复发布保留 gh-pages 历史；`.gitignore` 已加入 `dist_gh_pages/`。
  2. `HANDOFF.md` 当前为未跟踪文件（`?? HANDOFF.md`），仅用于本次交接时可保持未跟踪，如需长期留存再由用户决定提交或写入 `.gitignore`。
  3. 电影转场 segment（`ripple_dissolve / page_curl / light_sweep / depth_dissolve / depth_peel`）现在使用轻量 `samplePlain` 采样，转场内部不再叠加 2.5D POM 视差/法线打光（静态镜头不受影响，视觉几乎无差异）。
  4. 环境天空/萤火星尘层：画廊按 1x 渲染（DPR>1 略软但画廊 DPR2 由 33fps → 56fps）；放映厅传 `{ scale: 0.75, minFrameMs: 50 }`（约 0.75x / 20fps），为全屏 POM 让出 GPU 余量。
  5. 播放衔接（`0810dde`）：段末 `timelineT` 改为在 0.999 处平滑钳制（原 0.985→0.999 硬跳会在每段末尾造成一次细微“顿挫”）；`lockToTarget` 改为在 `main()` 中统一用 `sampleOut`（含 overcanvas/POM）对目标做淡入，保证 warp / quad_swap 结束帧与下一段首帧像素级连续（quad_swap 分支绑定目标深度作为双深度槽）。**不要再把 `lockToTarget` 恢复为直接 `texture(u_tex1)` 采样，也不要恢复 `sampleOut` 到 mode 3。**
  6. **POM 取景一致性（`v60` 现行，重要）**：`applyPOM` 以 `u_pomWeight`（app.js 传入 `pomWeightCur`）驱动 1.6% 过采样裁切 `baseUV = 0.5 + (uv-0.5)*(1-0.032*pomW)`：`pomW <= 0.0005` 时直接返回原始 `uv`（关闭/转场/运动逐像素不变）；视差向量过零时仍保持同一 `baseUV` 只跳过步进，杜绝单帧弹跳；最大位移 ≤ 0.0133 UV < 0.016 边距，采样永不越界。旧 `borderGuard` 在画面外圈 5% 用 smoothstep 把位移压到 0，导致边框带局部梯度约 40% 的均匀扭曲，已在 `0f2a0d8` 移除。`samplePlain`（mode 3 转场）、`mode 2`（quad_swap/jigsaw）、`flip_v` / `color_invert` 统一走相同取景与 POM。
  7. **2.5D POM 只在静止定格生效（`v53`，消除虚影/错位）**：`app.js` 的 `computePomWeight(seg, localU, easedAlpha)` 在单张贴图静止（段首/段尾停留、identity 段）时权重为 1，在 `localU ∈ [0.06, 0.94]`（任何 zoom 交叉淡化、warp、quad_swap 滑动、lock 淡入期间）权重平滑降为 0；段边界两侧权重都为 1 且共享同一贴图+深度图，边界仍逐像素连续。原因：成对 inner/outer、warp 源/目标贴图的深度图由 Depth Anything 分别估计，深度尺度差异大，交叉淡化时对两层施加不同 POM 位移会产生双边缘虚影与主体平移。另将 POM 位移强度减半（`maxShift` 系数 0.015→0.0075、钳制 ±0.008）降低物体轮廓拖影。
  8. **zoom 过渡（`v55` 已恢复原效果）**：`shader.js` mode 1 保持 `fullFrameLock / boxFeather`（alpha 0.12–0.72 中心核心渐显，0.86–1.0 内框羽化边缘向整幅过渡并锁满全画幅），**不再使用扩张圆形光圈**（v53–v54 曾短暂改为 iris 遮罩，用户反馈会短暂露出完整矩形原图、偏好旧版自然中心过渡）。
  9. **2.5D 定格展演默认开启（`v61` 现行）**：`#parallaxBtn` 位于画面下方 `.utility-hint-strip` 常驻可见（「✨ 2.5D 定格展演: 开/关」，默认开启）。`computePomTarget()` + 平滑 `pomWeightCur` 严格控制：关闭时全程为 0；开启时只在真正静止（段首/段尾停留 `dwellRemaining > 0.3`、`identity` 静止幕、暂停/结局定格、`dwellHeldForPointer` 鼠标停留挂起）时启用，停留结束前 0.3s 提前淡出；推拉/转场/等待互动/分支选择/回溯期间严格为 0。每次定格显示 `#pomHintBadge`「✦ 在画面上移动鼠标观看 2.5D 效果」（与魔镜提示/结局面板互斥）。`#viewportCard` 的 `pointerenter/pointerleave` 维护 `pointerOnCanvas`：定格倒计时归零瞬间若鼠标仍在画布上，倒计时挂在 `0.0001s` 并保持 2.5D，鼠标离开后下一帧才继续进入下一幕（自动影院结局停留不受限）。定格展示为「活照片」微呼吸漂移 `sin(0.42t+φ)*0.92 / sin(0.27t+0.7φ+1.3)*0.55` + 鼠标移动轻晃视角（`pomPointerActive` 优先，±0.95/±0.55），`maxShift` 0.014，过采样边距 0.016。
  11. **项目介绍页第三章 2.5D 互动视角（`cinema_reel.js v52`）**：`createDepth25DShowcase` 支持 `mode=auto|interactive`；自动模式保持 Lissajous 运镜，互动模式合并鼠标倾斜 `(u*0.55, v*0.45)` 与转盘环绕向量 `(sinθ, -cosθ)*0.9`（clamp ±1.1）；新增 `setMode/getMode/setPointer/setDialAngle/getDialAngle/resetInteractive`。`cinema_gallery.html` 增加 `🎥 自动运镜` / `🖐 互动视角` 切换、右下角纪念碑谷风格 SVG 转盘 `#depth25dDial`（`#depth25dDialRotor` 用 `rotate(deg 48 48)`，拖动旋转/双击复位/方向键微调），场景 tab、深度/透视滑杆、景深图对比在两种模式下均有效。
  10. **底部操作提示按时机显示（`#interactCue`）**：仅在需要操作时出现（互动机关等待操作 `showMech`、互动转场 `isWaiting`、分叉选择 `atChoice`、回溯 `rewindState`）；机关完成收起（`completedInteractSegs`）、自动影院模式、开场遮罩或结局面板显示时调用 `hideCue()` 隐藏，不再常驻「沉浸观赏中 / 可拖拽旋转画面机关」等泛提示。
  10. 协程/合成性能：侧栏 `.map-node-halo` 改为静态（SVG `r` 或 CSS transform 动画会每帧重绘整张星图 SVG，导致核显掉帧）；`lampBreath*` 灯效与 `dreamTextReveal` 只用 opacity/transform（禁止动画 text-shadow/box-shadow/filter blur）；`updateHUD` 仅在交互机关/选项出现时才采样 backdrop（避免切幕时 ~30-50ms `getImageData` 卡顿），seg-pill DOM 更新带缓存。
