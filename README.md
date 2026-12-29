# 幻梦空间 DreamWarp — 故事驱动的交互式多视角视错觉与 2.5D 景深渲染系统

> **CS172 Computer Vision I Final Project** · **在线展厅（GitHub Pages）：[`https://hezy116.github.io/DreamWarp/`](https://hezy116.github.io/DreamWarp/)**  
> 受 *Visual Anagrams*（CVPR 2024）、*Factorized Diffusion*（CVPR 2024）与 *LookingGlass*（CVPR 2025）启发，将**像素空间多视角扩散**、**SigLIP-384 多算子赛马**、**Swin2SR 对称超分**、**SDXL 多分辨率无边框外绘与多传送门空间树**、**Depth Anything V2 2.5D POM 景深**与 **WebGL2 电影艺术画廊 / 交互放映厅**融为一体。

---

## 一、一分钟看懂 DreamWarp

DreamWarp 让传统“只能静态看”的视错觉图像变成**连续可交互的故事电影**。整个项目由四大板块构成：

1. **沉浸式电影艺术画廊（`web/cinema_gallery.html` + `cinema_reel.js`）**：
   - 开屏即见 **36,000 颗星尘粒子**聚成的 3D B612 星球，鼠标掠过可平滑飞散重组为 **8 重代表性梦境场景**；
   - 手绘童话感按钮、4 大魔术算子原生互动展台、5 重画风帷幕，以及 **13 星域 · 56 幕 · 6 重结局《小王子》SVG 剧情星图**；全站（除架构画册）统一采用与造梦工坊一致的暗夜星云主题。
   - **项目介绍页「亮点功能与技术」**：从 B612 星河进入全貌 → 故事编排 → 剧情分支 → 像素扩散与质量护栏 → 算子 → 超分与外绘 → 2.5D → 美学与实测 → 片库。可以拖动滑块比较真实双视角、三视角和外绘样片，切换真实 SigLIP 评分矩阵与四种画幅。保留原有展台与《零点钟楼》七幕变换，右侧标尺支持方向键 / PageUp / PageDown 翻节，按 `P` 开启讲解模式。片库计数读取当前站点的 `outputs/index.json`。
   - **浅色模式**：全部网页（造梦工坊主页、项目介绍页、交互放映厅与架构画册）均提供「☀️ 浅色 / 🌙 深色」切换并跨页记忆偏好；浅色为象牙纸主题（深墨文字、深金强调、深色描边），天空星尘、粒子星球、剧情星图、底部提示灯条与全部浮层均配套调整对比度。
2. **60fps WebGL2 2.5D 交互放映厅（`web/index.html` + `app.js` + `shader.js` 等）**：
   - 自适应 `1:1`、`16:9`、`4:3`、`3:4` 多种画幅，搭配星空萤火虫背景、**入场模式选择遮罩**（互动探索 / 影院连播）、画布底端透明渐隐字幕与**无边框呼吸发光交互/魔镜提示灯**；
   - 右侧**无边框纵向滚动剧情星图侧栏**（大号发光星辰徽章 + 清晰标题、星尘/星云底图、直链章节默认折叠并支持展开、点击蓝色已探索星辰快速倒序逆变换回溯、未解锁节点严格锁定、终章自回归流式尾声面板；弹窗版同样纵向滚动）；
   - 仅在剧情**分叉路口**开放**圆形动态水波魔镜透视**：提示「按住 Shift 打开魔镜」，靠近分叉点才实时预览对应分支，结局处不提示；自由探索梦境分支同步支持；
   - **2.5D 定格展演默认开启**：只在画面真正定格时展示景深视差，每次定格提示「在画面上移动鼠标观看 2.5D 效果」；采用**权重驱动的 1.6% 过采样**替代旧边缘渐隐，彻底消除边框带扭曲；倒计时结束后需鼠标离开画布才进入下一幕；纪念碑谷法线浮雕打光默认关闭，可按需开启；时间轴控制栏收纳进「🛠 开发模式」。
3. **纯净光学视错觉与多分辨率管线（`dreamwarp/`）**：
   - 在 `DeepFloyd IF` 像素空间同步施加 12+1 种双射算子（含自研 Householder 正交亮度反相 `luma_invert` 与 `K=3` 三视角 `rot180_luma`）→ `SigLIP-384` 多算子赛马 + 负 Margin / 防荧光 / 防残缺人体护栏 → `Swin2SR 4×` 对称超分与零退化 SDXL 精修 → `2.6×–2.8×` 偏心无边框外绘与多传送门空间树 → `Depth Anything V2` 2.5D 深度图对齐。
4. **可视化故事导演工坊（`director.py` + `director_studio.js` + `serve_web.py`）**：
   - 输入任意中文/英文故事，选择画风与分辨率，通过 LLM 自动编排分镜并支持在网页端全程审阅、修改后提交集群生成。

```text
  中文 / 英文故事文本 + 画风 / 分辨率选项
         │
         ▼
  [StoryDirector]  (dreamwarp/director.py, web/director_studio.js)
  ├─ 双阶段故事圣经 + 动态长篇分镜（支持 4–22 幕及分片组装 56 幕 DAG）
  ├─ 叙事因果信物约束 + 语义路由 + Prompt 互斥审计
         │  输出 storyboard.json
         ▼
  [DeepFloyd IF Stage I (64p) + Stage II (256p)]  (dreamwarp/if_anagrams.py)
  ├─ 纯像素空间同步施加 12 双射算子 / 正交 luma_invert / 频域 hybrid / K=3 rot180_luma
  ├─ 原生 SDPA + 自适应 Batch 并行（Stage I 提速 2.19×）
         │
         ▼
  [SigLIP-Base-384 赛马筛选 & 四层护栏]  (dreamwarp/scorer.py)
  ├─ K×K 混淆矩阵 · 隐藏度 C · 负 Margin 强惩罚（3.5×）· HSV 防荧光惩罚
  ├─ 四层防残缺人体护栏 + 同故事算子防重复正则
         │
         ▼
  [Swin2SR 4× 对称超分 & 多分辨率无边框外绘]  (pixel_sr.py, sdxl_zoom.py, color_transfer.py)
  ├─ 双向/K向对称超分 + 零退化 SDXL 域对齐（strength=0.16）
  ├─ 2.6×–2.8× 偏心外绘 · 多传送门空间树 · 6 层拉普拉斯金字塔 + 局部 CIE Lab 对齐
         │
         ▼
  [Depth Anything V2 & WebGL2 双端交付]  (dreamwarp/depth.py, web/, scripts/build_gh_pages.py)
  └─ 8 步 POM 景深视差 · target_texture 终态零跳变 · gh-pages 精选 WebP 在线展厅
```

---

## 二、核心技术亮点

1. **像素空间多视角扩散与自研正交 `luma_invert`（`dreamwarp/if_anagrams.py`）**
   - 直接在 `DeepFloyd IF` 像素空间对 $K \ge 2$ 视图同步去噪，避免潜空间 VAE 非等变导致的副视角模糊。
   - 自研 **Householder 正交亮度反相算子 `luma_invert`**（$\|H^T H - I\|_\infty < 10^{-7}$），只翻转昼夜明暗而保留物体色相，彻底根治传统 `1-x` 反相带来的荧光青伪影。
2. **SigLIP-Base-384 赛马、负 Margin 强惩罚与四层防残缺人体护栏（`scorer.py`、`director.py`、`compiler.py`）**
   - 计算 $K \times K$ 交叉相似度矩阵、对称 **Concealment Score ($C$)** 与 **Cross-Margin ($\Delta$)**；对单边未变身（负 Margin）、荧光伪影及残缺人体施加强惩罚，且含人物核心自动禁用切块类算子。
3. **Swin2SR 对称超分与多分辨率无边框外绘（`pixel_sr.py`、`sdxl_zoom.py`、`color_transfer.py`）**
   - 支持 **`1:1`（1024×1024）、`16:9`（1280×768）、`4:3`（1024×768）、`3:4`（768×1024）** 多种画幅；
   - `2.6×–2.8×` 偏心外绘释放约 85% 外围画布，结合局部径向 CIE Lab 对齐与 6 层拉普拉斯金字塔融合消除方框接缝；`multi_portal_outpaint` 在同一全景图内嵌入多个分支传送门，实现零切屏空间分叉。
4. **电影艺术画廊、60fps WebGL2 放映厅与剧情星图（`web/`）**
   - 画廊主视觉由 36,000 颗粒子 + 同步 3D 半透明底图驱动，8 套基调全局自适应配色；精选 4 大代表性算子（`luma_invert`、`quad_swap`、`rgb_cycle`、`rotate180`）与 4 组大场景 2.5D 立体景深展品（含纪念碑谷专属浮雕打光）；
   - 放映厅具备权重驱动过采样 8 步 POM 定格立体视差（无边框扭曲）、`target_texture` 终态零跳变融合、LRU 96 纹理显存回收、Shift/右键分叉口圆形水波魔镜、通用画布物理机关与无边框纵向滚动大字号剧情星图。
5. **可控故事导演与零门槛在线部署（`director.py`、`scripts/build_gh_pages.py`）**
   - 网页端「故事导演」支持提示词/画风/分辨率透明查看与手动编辑；
   - `build_gh_pages.py` 一键将精选展品与介绍页引用转为 WebP 并生成纯静态站点（17 部精选作品、约 21 MB），通过 `gh-pages` 分支直接面向任何人开放浏览。

---

## 三、代表性作品与实测指标

| 作品 / 实验 | 算子与技术要点 | 核心实测指标 | 说明 |
| :--- | :--- | :--- | :--- |
| `little_prince_grand_odyssey_56` | 5 分片组装 + 13 星域树 + 双门桥接 | **66 段连续变换 · 66 节点 · 6 结局 · 0 处硬切** | 跨越 B612、六行星、地球麦田雪峰与三重玫瑰归宿 |
| 多分辨率四重奏（`16:9` / `4:3` / `3:4`） | 多画幅外绘 + 垂直/180°/四象限 | 最高 **`CLIP = 32.2`**（京都电车） | 涵盖吉卜力水彩、赛博浮世绘、穆夏鎏金与纪念碑谷 |
| 《影之书店》五重画风平行演绎 | `quad_swap` / `luma_invert` 等 | 5 种风格同剧本对照 | 几何、油画、水彩、浮世绘、水墨平行对照 |
| `little_prince_v5_spatial_tree` | `v5.0` 纯净三传送门空间树 | **`C = 0.901, Δ = +4.95`**, 3-Portal `CLIP = 23.71` | 13 幕全 `anatomy_penalty = 0.0`；零 PPT 切屏 |
| `tri_view_chronos_observatory_v5` | `v5.0` 单图三视角 `K=3` | **`[19.64, 22.15, 21.52]`**, `MAE = 0.1467 / 0.4106` | `rotate180 + luma_invert` 单图三变 |
| `hybrid_waterfall_skull` | `hybrid` + 1024p 精修 | **`C = 0.967, Margin = +10.97`** | 近看瀑布森林，退远/虚焦浮现发光骷髅 |
| 《枕中记》终版（Plan B） | `luma_invert` + 护栏 | 荧光占比 **`59.32% → 0.02%`** | 保留朱红与暖木色调，CLIP `23.15 → 28.49` |
| M2 无边框外绘 & Stage I 加速 | 6 层拉普拉斯 + SDPA 真 Batch | 跳变 MAE **`20.65 → 0.22`** / **提速 2.19×** | 消除方框边界跳变与推理瓶颈 |

---

## 四、最新项目目录结构

```text
DreamWarp/
├── dreamwarp/                         # 核心算法与生成管线
│   ├── if_anagrams.py                 # DeepFloyd IF 像素扩散、12+1 双射算子、luma_invert 与 K=3
│   ├── scorer.py                      # SigLIP-384 / CLIP 赛马、负 Margin 与防荧光/人体护栏
│   ├── pixel_sr.py                    # Swin2SR 4× 对称融合超分与 K 向投影
│   ├── sdxl_zoom.py                   # 9 通道 SDXL 偏心无边框外绘、多传送门与独立场景生成
│   ├── color_transfer.py              # 纯 NumPy CIE Lab 解耦色彩对齐与局部边界对齐
│   ├── depth.py                       # Depth Anything V2 离线深度估计与缩放深度连续对齐
│   ├── director.py                    # 双阶段故事架构师、语义路由、因果约束与分镜审计
│   └── compiler.py                    # 多核/分叉故事编译器、SDXL 零退化精修与算子防重正则
├── web/                               # 纯零依赖前端（艺术画廊 + 60fps WebGL2 放映厅）
│   ├── cinema_gallery.html            # 项目介绍页 & 互动展台（B612 粒子星球、4 算子展台 + 视频同款 7 算子舞台图、2.5D、剧情树、5 重画风帷幕、工坊、片库；已按汇报顺序微调 + 讲解模式）
│   ├── home.html · home.css · home.js # AI 造梦工坊主页（输入任意故事/意象 → AI 补全梦境并编排分镜）
│   ├── cinema_reel.js                 # 画廊 3D 粒子星球、星空萤火虫与原生算子展台引擎
│   ├── index.html                     # 60fps WebGL2 2.5D 放映厅主页面（含故事心流侧栏）
│   ├── app.js · style.css             # 放映厅主控逻辑、多画幅自适应与双模式交互
│   ├── shader.js · particles.js       # WebGL2 8 步 POM 渲染、target_texture 融合与 65k 粒子
│   ├── transitions.js · mechanisms.js # 画面特征互动转场与通用画布物理机关
│   ├── freeform.js · storymap.js      # Shift/右键波动魔镜、画笔圈门与无边框纵向滚动 SVG 剧情星图手账
│   ├── monument.js · director_studio.js # Web Audio 程序化拟音与可视化故事导演工坊
│   └── assets/                        # 前端静态底图（如 b612_planet.png）
├── scripts/                           # 运行、编排、部署与验收脚本
│   ├── serve_web.py                   # 本地 WebGL2 + Story Director API 服务
│   ├── build_gh_pages.py              # 方案 A 精选展厅 WebP 打包与零 404 静态站构建器
│   ├── verify_phase2.py               # 全量展品清单、DAG 可达性、DOM 契约与 HTTP 烟雾验收
│   ├── verify_iter1_ops.py / verify_iter3.py # CPU 数学等变性与算子单元测试
│   ├── text_to_dream.py               # “文字故事 -> Slurm 编译 -> 拉回注册”命令行入口
│   ├── compile_storyboard.py          # 集群单剧本编译入口
│   ├── build_little_prince_odyssey56.py / assemble_little_prince_odyssey56.py # 56 幕小王子分片与组装
│   ├── build_multires_showcase.py     # 多分辨率（16:9 / 4:3 / 3:4）展示剧本生成器
│   ├── build_architecture_guide_html.py # 离线 HTML 架构指南生成脚本
│   └── export_standalone_html.py      # 单文件离线 HTML 演示打包脚本
├── docs/                              # 项目文档与离线技术指南
│   ├── DreamWarp_Architecture_Guide.html # 零门槛交互式架构与原理解析指南（推荐先读）
│   ├── EVOLUTION.md                   # 项目完整演进史（v1 → v6.0 · 21 阶段）
│   ├── color_invert_improvement_report.md # luma_invert 正交反相与护栏专题报告
│   └── long_story_audit_and_improvements.md # 10–22 幕长故事审计与改进报告
├── outputs/                           # 展品索引 index.json（60 部）与各故事 manifest/metrics
├── .env.example                       # API Key 与远程 Slurm 集群配置模板
├── requirements.txt                   # Python 依赖清单
└── README.md                          # 本文档
```

> **双分支说明**：`main` 分支托管源码、文档与全部 60 部展品清单（原始 PNG 体积 730+ MB 由 `.gitignore` 忽略）；`gh-pages` 分支托管压缩打包后的精选在线展厅（17 部代表作 WebP，约 21 MB），供浏览器免安装直接访问。

---

## 五、快速上手与运行指南

### 1. 免安装在线体验（推荐）
直接访问 GitHub Pages 在线展厅：
👉 **[`https://hezy116.github.io/DreamWarp/`](https://hezy116.github.io/DreamWarp/)**  
可完整体验艺术画廊、36,000 粒子星球、魔术算子展台、66 幕《小王子》6 结局星图与全部 17 部精选展品的 2.5D 交互放映。

### 2. 本地启动完整版（含全部 60 部展品与 AI 故事导演）
```bash
git clone https://github.com/hezy116/DreamWarp.git
cd DreamWarp
pip install -r requirements.txt

# （可选）配置 LLM_API_KEY 与集群 SSH 参数
cp .env.example .env

# 启动本地 WebGL2 + Story Director 服务
python scripts/serve_web.py
```
启动后在浏览器打开：
- ✨ AI 造梦工坊主页（新）：`http://localhost:8000/web/home.html`（输入任意开头/意象，AI 补全梦境故事并编排分镜；`.env` 配置 `LLM_API_KEY` / `LLM_MODEL=deepseek-flash` 后实时续梦）
- 交互放映厅：`http://localhost:8000/web/index.html`
- 艺术画廊：`http://localhost:8000/web/cinema_gallery.html`

> 造梦预设缓存：`python scripts/build_dream_presets.py` 生成 `outputs/dream_presets.json`（主页示例胶囊与纯静态站兜底）。

### 3. 运行测试与更新在线展厅
```bash
# 全量前端/清单/DAG 验收与本地 HTTP 烟雾测试
python scripts/verify_phase2.py

# 算子与数学单元测试
python scripts/verify_iter1_ops.py
python scripts/verify_iter3.py

# 重新生成方案 A 静态 WebP 展厅包
python scripts/build_gh_pages.py --out dist_gh_pages

# 更新图文版架构指南 HTML
python scripts/build_architecture_guide_html.py
```

### 4. 通过文字故事自动生成新作品
```bash
# 1) 本地试运行分镜解析（不占用 GPU）
python scripts/text_to_dream.py "推开星象书房的圆形拱窗，看见翠绿瀑布森林，退远虚焦化作发光骷髅。" --op hybrid --dry-run

# 2) 一键提交集群 GPU 编译并自动拉回注册到 outputs/index.json
python scripts/text_to_dream.py "你的任意中文故事..." --op auto
```

### 5. 生成演示视频（真实调用 + 学校集群动画 + Remotion 合成）

`video/` 目录包含演示视频管线。当前展示短片为 **v5（《镜钟迷宫》60fps 深色短片，75.72 秒 / 4,543 帧 / 1920×1080 @ 60fps，Edge TTS 普通话神经语音 + 片头片尾，成片 `video/out/dreamwarp-demo-v5-60fps.mp4`，详见 [`video/README.md`](video/README.md)「v5」节）**；此前 **v4 长片**（CDP 60fps 真帧录制 → CFR 60fps MP4 → Remotion 合成，成片 93.28 秒 / 5,597 帧，全部 1× 真实录制素材、不加速）仍是 `video/out/dreamwarp_demo.mp4`：放慢节奏，只完整呈现“一个故事的生成过程 + 完整播放与互动流程”——真实调用 `/api/dream` 录制造梦工坊（现场生成新分镜《月牙泉下莲铃归》），再以 22 幕分支长片《零点钟楼：逆流时砂与双生真凶》为主推，依次展示 **2.5D 定格展演 → 魔镜透视 × 分叉选择 → 终章分叉 × 四重命运（魔镜预览三结局、悬停结局三、depth_peel 拖拽剥离、结局回响）→ 剧情星图**。v4 已取消四站旅程开场、算子展示、画风万花筒与五步管线板块，相关算子素材以「视频同款 7 算子」小块并入介绍页算子章节。详见 [`video/README.md`](video/README.md)。

```bash
python video/generate_storyboards.py --server http://127.0.0.1:8000   # 真实生成分镜
cd video && node recorder.mjs home --story dream_dunhuang_deer && cd .. # 真实录制造梦工坊流程（60fps）
python video/cluster_jobs.py --submit --seeds 4 --ids dream_dunhuang_deer  # 新分镜提交学校集群
python video/cluster_jobs.py --poll                                     # 轮询并拉回注册
cd video && node recorder.mjs stories --ids dream_dunhuang_deer         # 用新编译舞台图补录其 2.5D 短篇
node recorder.mjs hold && node recorder.mjs lens && node recorder.mjs map && node recorder.mjs stories
node build_video_data.mjs --home-story dream_dunhuang_deer
npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16
```

---

## 六、团队协作与深度文档索引

* **提交规范**：请从 `main` 拉取分支；提交前确保 `verify_phase2.py`、`verify_iter1_ops.py`、`verify_iter3.py` 与 `node --check web/app.js web/shader.js web/cinema_reel.js` 全部通过。切勿提交 `.env`、API Key、模型权重或大体积 PNG。
* **深度文档索引**：
  * **交互式架构与原理指南（新人首选）**：[在线网页版（GitHub Pages）](https://hezy116.github.io/DreamWarp/docs/DreamWarp_Architecture_Guide.html) · [本地离线版 `docs/DreamWarp_Architecture_Guide.html`](docs/DreamWarp_Architecture_Guide.html)
  * **完整演进史（v1 → v6.1 · 22 阶段）**：[docs/EVOLUTION.md](docs/EVOLUTION.md)
  * **正交亮度反相 `luma_invert` 专题报告**：[docs/color_invert_improvement_report.md](docs/color_invert_improvement_report.md)
  * **长故事审计与改进报告**：[docs/long_story_audit_and_improvements.md](docs/long_story_audit_and_improvements.md)
