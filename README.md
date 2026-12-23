# 幻梦空间 DreamWarp — 故事驱动的交互式多视角视错觉与 2.5D 景深渲染系统

> **CS172 Computer Vision I Final Project**  
> 受 *Visual Anagrams*（CVPR 2024）、*Factorized Diffusion*（CVPR 2024）与 *LookingGlass*（CVPR 2025）启发，构建了一套集**像素空间多视角扩散生成**、**SigLIP-384 多算子赛马与负 Margin 筛选**、**Swin2SR 4× 对称超分**、**SDXL M2 无边框外绘**、**Depth Anything V2 2.5D POM 景深**与 **60fps WebGL2 交互播放器**于一体的完整计算机视觉系统。

---

## 一、项目简介与核心架构

DreamWarp 旨在突破传统扩散模型生成图“只能静态观赏、无法连续叙事”的局限，将**数学双射视错觉（Visual Anagrams）**、**频域感知分解（Hybrid Frequency）**、**无边框多尺度空间穿越（Zoom / Dual Portal）**与 **2.5D 视差遮挡网格（POM）**统一到同一条数据驱动管线中：

```text
  中文 / 英文故事文本
         │
         ▼
  [StoryDirector]  (dreamwarp/director.py)
  ├─ 支持 LLM_API_KEY (OpenAI 兼容接口) 或零 API 双语词库自动分镜
  ├─ 4 / 7 / 10 / 13 / 16 / 22 幕动态编排 + 叙事因果信物约束 + Prompt 互斥审计
         │  输出标准化 storyboard.json
         ▼
  [DeepFloyd IF Stage I (64×64) + Stage II (256×256)]  (dreamwarp/if_anagrams.py)
  ├─ 纯像素空间同步施加 12 种双射算子 / 自研正交 luma_invert / 频域 hybrid
  ├─ 原生 SDPA + 显存自适应真·Batch 并行（Stage I 提速 2.19×，零画质损失）
         │
         ▼
  [SigLIP-Base-384 赛马筛选 & 护栏]  (dreamwarp/scorer.py)
  ├─ K×K 混淆矩阵、对称 Concealment Score (C)、负 Margin 强惩罚
  ├─ 真实感正负锚点 + HSV 荧光惩罚 + 同故事算子多样性正则
         │
         ▼
  [Swin2SR 4× 对称像素超分 & SDXL M2 无边框外绘]  (pixel_sr.py, sdxl_zoom.py, color_transfer.py)
  ├─ 双向对称超分融合：0.5 * (SR(I) + T⁻¹(SR(T(I))))（误差 < 1e-6）
  ├─ 9 通道 SDXL Inpaint + CIE Lab 亮度/色度解耦对齐 + 6 层拉普拉斯金字塔 M2 融合
         │
         ▼
  [Depth Anything V2 & 60fps WebGL2 2.5D 播放器]  (dreamwarp/depth.py, web/)
  └─ 8 步 POM 视差遮挡 · target_texture 终态零跳变融合 · LRU 纹理显存管理 · X-Ray 透视
```

---

## 二、核心技术亮点

1. **像素空间多视角扩散与自研正交 `luma_invert`（`dreamwarp/if_anagrams.py`）**
   - 直接在 `DeepFloyd IF` 像素空间对 $K \ge 2$ 视图同步去噪，避免潜空间 VAE 非等变导致的副视角模糊。
   - 涵盖 `rotate180`、`rotate90`、`flip_v`、`quad_swap`、`roll_x_half`、`rgb_cycle`、`transpose`、`jigsaw`、`inner_circle`、`concentric_rings`、`hybrid`（频域高低通分解）以及自研 **Householder 正交亮度反相算子 `luma_invert`**（$\|H^T H - I\|_\infty < 10^{-7}$），只翻转昼夜明暗而保留物体色相，彻底根治传统 `1-x` 反相带来的荧光青伪影。
2. **SigLIP-Base-384 多算子赛马、负 Margin 强惩罚与四层防残缺人体护栏（`dreamwarp/scorer.py`、`director.py`、`compiler.py`）**
   - 计算 $K \times K$ 交叉相似度矩阵、对称 **Concealment Score ($C$)** 与 **Cross-Margin ($\Delta$)**，并对双语义黏连（负 Margin）、过度荧光（HSV 惩罚）与残缺人体/畸形解剖（`ANATOMY_POS/NEG_PROMPT`）施加强惩罚；分镜与编译器联动禁止切块/转盘算子切割人体。
3. **Swin2SR 对称超分与 M2 无边框外绘（`dreamwarp/pixel_sr.py`、`sdxl_zoom.py`、`color_transfer.py`）**
   - 对 256p 核心图做严格保持像素等变性的 `Swin2SR 4×` 对称超分至 1024p；外绘阶段结合宽径向羽化掩膜、边界环 CIE Lab 解耦色彩对齐与 6 层拉普拉斯金字塔融合，消除方框接缝与跨模型色调跳变。
4. **WebGL2 2.5D POM 交互播放器、电影化字幕与 Story DAG（`web/shader.js`、`app.js`）**
   - 基于 `Depth Anything V2` 深度图实现纯片元 **8 步视差遮挡（POM）**、鼠标按住直接拧动转盘/拖拽进度、`target_texture` 终态零跳变融合、X-Ray 混淆矩阵透视叠层与 **LRU 96 纹理显存回收**；
   - 新增 **电影宽银幕字幕与节奏停顿**、**画面特征互动转场**（`ot_particles` 64 桶分色 Move/Replicate/Vanish 真微粒重组 / `mosaic_flip` 点击敲碎琉璃彩砖 / `depth_peel` 2.5D 景深层剥离 + `ripple_dissolve` / `page_curl` / `light_sweep` / `depth_dissolve`）、**通用画布物理机关**（[mechanisms.js](web/mechanisms.js)：5 类算子自动推导旋转/翻折/滑块/脉冲/传送门机关 + `🎮 互动模式` / `🎬 自动影院` 严格分离）、**右键波动魔镜透视与画笔圈门**（[freeform.js](web/freeform.js)）、**跨支线线索解锁与剧情星图**（[storymap.js](web/storymap.js) SVG 分支星座图 + 线索手账快速回溯）与 **Web Audio 程序化拟音音效**（[monument.js](web/monument.js)）。
5. **AI 故事导演、同源树状分叉编译与单文件离线打包（`dreamwarp/director.py`、`compiler.py`、`scripts/export_standalone_html.py`）**
   - **双阶段故事架构师（`v4.0`）**：`choreograph_story_bible` 先生成主角设定、`visual_bible`、三幕弧线与视错觉隐喻链，再拆解带 `narration_beats` 多节拍台词的分镜剧本；
   - **同源树状分叉编译 & 全局色温锚定（`v4.0`）**：支持从同一张核心分叉图（`stage_fork.png`）向多条视觉分支（`branches`）平行外绘并自动导出 `dag`，非核心镜头通过 `soft_palette_anchor` 保持全局色调连贯；前端新增多节拍台词切换与 `#flashbackCard` 伏笔回响浮窗。
   - **语义驱动场景路由 & 独立场景生图（`v4.1`）**：`sdxl_zoom.py` 新增 `generate_scene`（全白掩膜 `strength=1.0` 无中心劫持生图），`director.py` / `compiler.py` 禁止连续两次 `zoom_out` 并启用 `CLIP < 21.5` 语义门控重抽，确保跨地点跳转与结局重逢 100% 字图对应。
   - **回归纯净光学核心与多传送门连续空间树（`v5.0`）**：将外绘升级为 `2.6×–2.8×` 偏心扩展、中性外环底布 + 窄缝光晕与局部径向 CIE Lab 边界对齐（`localized_boundary_lab_match`），根治中心劫持与色温漂移；新增 `multi_portal_outpaint` 在同一全景图内嵌入 2–3 个非对称坐标传送门实现零切屏空间分叉；引入 6 种子正 Margin 优先赛马、单图三视角 `K=3` 核心（`rot180_luma` + `fuse_symmetric_sr_k`）与零退化 SDXL 等变域对齐（`refine_anagram_views_symmetric`）；前端实现深度边界连续对齐（`align_zoom_depth_maps`）并将 PPT 式切换退居可选「实验滤镜」。
   - 支持 OpenAI/DeepSeek 兼容接口或零 API 双语解析器，覆盖 **4–22 幕**自动编排与 Prompt 互斥审计；可将精选故事与 WebGL2 播放器打包为单文件离线 HTML。

---

## 三、代表性量化成果

| 作品 / 实验 | 算子与技术要点 | 核心实测指标 | 说明 |
| :--- | :--- | :--- | :--- |
| `hybrid_waterfall_skull` | `hybrid` + 1024p 精修 | `C = 0.967`, `Margin = +10.97` | 近看瀑布森林，退远/虚焦浮现发光骷髅 |
| M2 无边框外绘与缩放修复 | 6 层拉普拉斯 + `coreMask` | 初始帧跳变 MAE **`20.65 → 0.22`** | 消除缩放方框边界与跨幕色温跳变 |
| Stage I 推理并行加速 | 原生 SDPA + 自适应 Batch | Stage I 提速 **`2.19×`** | `103.98s → 47.44s`，零画质损失 |
| 《枕中记》终版（Plan B） | `luma_invert` + 护栏 | 荧光占比 **`59.32% → 0.02%`** | 保留朱红与暖木色调，CLIP `23.15 → 28.49` |
| 《白蛇传》 | `transpose` + `luma_invert` | `transpose C = 0.936`, `luma C = 0.806` | 白衣女子 ↔ 西湖白莲；断桥昼夜无荧光转换 |
| 22 幕超长故事 | `four_seasons_scroll_22` 等 | 22 幕 / 7 核心 / 算子多样性正则 | 端到端自动编排与 WebGL2 LRU 流畅播放 |
| 四层防残缺人体护栏 | `lighthouse_keeper_v8` | 7 幕 **`anatomy_penalty = 0.0`** | 含人物核心自动限制为安全整图算子，零肢体截断 |
| 交互分支与新转场 | `lighthouse_branching_dag` | 9 节点 / **3 结局** / 4 种新转场 | 支持双门热区抉择与电影宽银幕字幕 |
| 65k 发光灰尘粒子转场 | `starlight_hourglass` / `ember_phoenix_lantern` | **`65,536` 粒子** / 3 种 3D 轨迹 | 深度引导剥离 + 鼠标实时引力漩涡拨动 |
| 纪念碑谷主题套件 | `monument_impossible_spire` / `monument_pastel_citadel` | **`C = 0.830 / 0.964`** | 等轴测无恐怖谷几何建筑 + 2.5D 法线阳光 + 八音盒磁吸 |
| `v5.0` 纯净连续空间树 | `little_prince_v5_spatial_tree` | **`C = 0.901, Δ = +4.95`**, 3-Portal `CLIP = 23.71` | 13 幕全 `anatomy_penalty = 0.0`；`MAE = 0.0042/255`；零 PPT 切屏 |
| `v5.0` 单图三视角 `K=3` | `tri_view_chronos_observatory_v5` | **`[19.64, 22.15, 21.52]`**, `MAE = 0.1467 / 0.4106` | `rotate180 + luma_invert` 单图三变；`S0=22.35, S4=23.79`；全 `0.0` 惩罚 |

---

## 四、目录结构

```text
DreamWarp/
├── dreamwarp/
│   ├── if_anagrams.py      # DeepFloyd IF 像素扩散、12 双射算子、luma_invert 与 hybrid
│   ├── scorer.py           # SigLIP-384 / CLIP K×K 混淆矩阵、负 Margin 与 HSV 护栏
│   ├── pixel_sr.py         # Swin2SR 4× 对称像素超分融合
│   ├── sdxl_zoom.py        # 9 通道 SDXL 1.0 Inpaint 与 M2 无边框外绘
│   ├── color_transfer.py   # 纯 NumPy CIE Lab 解耦色彩对齐
│   ├── depth.py            # Depth Anything V2 离线深度估计与 Manifest 注入
│   ├── director.py         # 故事导演 (4–22 幕分镜、因果约束与 Prompt 互斥校验)
│   └── compiler.py         # 多核故事批量编译器与算子多样性正则
├── scripts/
│   ├── serve_web.py        # 本地 WebGL2 + Story Director API 服务
│   ├── text_to_dream.py    # 本地“文字故事 -> Slurm 编译 -> 拉回注册”脚本
│   ├── compile_storyboard.py # 集群单剧本编译入口
│   ├── export_standalone_html.py # 单文件离线 HTML 演示打包脚本
│   └── verify_iter1_ops.py / verify_iter3.py # 本地 CPU 数学与算子单元测试
├── web/                    # WebGL2 播放器前端 (index.html, shader.js, app.js, style.css)
├── docs/                   # 架构指南 HTML 与专题技术报告
├── outputs/                # 故事配置、指标 JSON 与索引（渲染大图在 GitHub Releases）
├── .env.example            # 环境变量配置模板
├── requirements.txt        # Python 依赖清单
└── README.md               # 本文档
```

---

## 五、快速上手与运行指南

### 1. 本地启动 WebGL2 交互播放器
```bash
# 克隆仓库并安装依赖
git clone https://github.com/hezy116/DreamWarp.git
cd DreamWarp
pip install -r requirements.txt

# （可选）配置环境变量，用于 LLM 分镜或远程 Slurm 集群提交
cp .env.example .env

# 启动本地 WebGL2 + Story Director 服务
python scripts/serve_web.py
```
* 打开浏览器访问 `http://localhost:8000/web/`（更新代码后按 `Ctrl + F5` 强刷）。
* **离线完整演示包**：仓库仅托管源码、配置与文档；包含全部高清渲染图层的单文件独立播放器 `DreamWarp_Standalone_Demo.html` 请前往 GitHub **Releases** 下载，下载后直接用浏览器打开即可零配置体验。

### 2. 通过任意文字故事自动生成新场景
```bash
# 1) 本地试运行分镜解析与英文 Prompt 生成（不占用 GPU）
python scripts/text_to_dream.py "推开星象书房的圆形拱窗，看见翠绿瀑布森林，退远虚焦化作发光骷髅，最后拉远收进怀表。" --op hybrid --dry-run

# 2) 一键提交集群 GPU 编译并自动拉回注册到 outputs/index.json（需先在 .env 配置 DREAMWARP_SSH_*）
python scripts/text_to_dream.py "你的任意中文故事..." --op auto
```

### 3. 本地 CPU 数学与算子单元测试
```bash
python scripts/verify_iter1_ops.py
python scripts/verify_iter3.py
```

### 4. 集群离线 GPU 环境说明
* 计算节点无外网时，请在 Slurm 脚本中保持 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`、`OMP_NUM_THREADS=4`，并根据集群情况调整 `scripts/slurm_*.sh` 或 `.env` 中的 `DREAMWARP_SLURM_*`。
* 离线模型默认加载自 `~/models/`（`t5-xxl`、`if-i-xl`、`if-ii-m`、`sdxl-inpaint`、`depth-anything-v2-small`、`clip-vit-base-patch32` 等）。

---

## 六、团队协作与文档索引

* **分支与 PR**：请从 `main` 拉取功能分支，提交 PR 前请确认通过 `verify_iter1_ops.py`、`verify_iter3.py` 及 `node --check web/app.js web/shader.js`。
* **大文件与密钥**：切勿提交 `.env`、个人 API Key、模型权重（`*.pt`/`*.safetensors`）或生成图（`outputs/**/*.png`）。
* **深度文档索引**：
  * 交互式架构与原理解析（推荐新人首先阅读）：[docs/DreamWarp_Architecture_Guide.html](docs/DreamWarp_Architecture_Guide.html)
  * 项目完整演进史（v1 → v8）：[docs/EVOLUTION.md](docs/EVOLUTION.md)
  * 正交亮度反相 `luma_invert` 与色彩护栏专题报告：[docs/color_invert_improvement_report.md](docs/color_invert_improvement_report.md)
  * 10–22 幕超长故事审计与改进报告：[docs/long_story_audit_and_improvements.md](docs/long_story_audit_and_improvements.md)
