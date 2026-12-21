# 幻梦空间 DreamWarp — 故事驱动的交互式多视角视错觉与 2.5D 景深渲染系统

> **CS172 Computer Vision I Final Project**  
> 受 *Visual Anagrams*（CVPR 2024）、*Factorized Diffusion*（CVPR 2024）与 *LookingGlass*（CVPR 2025）启发，构建了一套集**像素空间多视角扩散生成**、**Concealment 混淆矩阵防坍塌筛选**、**SDXL 1024 空间无缝扩展与精修**、**Depth Anything V2 单目 2.5D 视差景深**与 **60fps WebGL2 交互播放器**于一体的完整计算机视觉系统。

---

## 一、项目简介与系统架构

DreamWarp 旨在解决传统扩散模型生成图“只能看、不能变”的局限，将**数学双射视错觉（Visual Anagrams）**、**频域感知分解（Hybrid Frequency）**、**多尺度空间穿越（Infinite Zoom / Dual Portal）**与 **2.5D 深度视差网格（Depth-Displaced Mesh）**统一到同一条数据驱动管线中：

```text
  中文 / 英文故事文本
         │
         ▼
  [StoryDirector]  (dreamwarp/director.py)
  ├─ 支持 LLM_API_KEY (OpenAI 兼容接口) 或零 API 双语词库自动分镜
         │  输出标准化 storyboard.json
         ▼
  [DeepFloyd IF Stage I (64×64) + Stage II (256×256)]  (dreamwarp/if_anagrams.py)
  ├─ 在像素空间对 K 个视图同步施加精确双射/频域分解去噪，彻底避免 VAE 插值模糊
         │
         ▼
  [CLIP ViT-B/32 Concealment 混淆矩阵筛选]  (dreamwarp/scorer.py)
  ├─ 计算 K×K 交叉相似度矩阵、对称 Concealment Score (C) 与 Cross-Margin (Δ)
         │
         ▼
  [SDXL 1.0 Inpaint 空间衔接 & CIE Lab 色彩对齐]  (dreamwarp/sdxl_zoom.py, color_transfer.py)
  ├─ 9 通道 Inpaint 实现 zoom_in / zoom_out / dual_portal 无缝外绘
  ├─ 纯 NumPy CIE Lab Reinhard 色彩统计对齐，消除跨模型色调跳变
         │
         ▼
  [Depth Anything V2 Small 单目深度估计]  (dreamwarp/depth.py)
  ├─ 生成平滑 512×512 深度图并自动注入 manifest.json
         │
         ▼
  [60fps WebGL2 2.5D 视差交互播放器]  (web/index.html, shader.js, app.js)
  └─ 96×96 深度置换 3D 视差网格 · 穿框 DoF 景深虚化 · 实时深度预览 · 故事导演面板
```

---

## 二、核心功能与算法实现方式

### 1. 像素空间多视角扩散与精确算子库（`dreamwarp/if_anagrams.py`）
* **为什么采用像素空间 DeepFloyd IF**：早期实验（v1/v2）使用 SD 1.5 Latent 空间扩散时，VAE 解码会破坏旋转/拼图/波浪后的像素等变性，导致副视角模糊或出现怪异笔触；切换到像素空间 `IF-I-XL (64×64)` + `IF-II-M (256×256)` + `T5-XXL (GPU bf16 缓存)` 后，所有像素级变换都严格可逆（`det J = 1`）。
* **支持 $K \ge 2$ 任意多视角联合去噪**：在每一步逆扩散采样中，将噪声图 $x_t$ 分别通过正向算子 $T_k(x_t)$ 送入 UNet 计算条件/无条件噪声估计，再通过逆算子 $T_k^{-1}(\hat{\epsilon}_k)$ 映射回标准空间加权平均。
* **已实现的 8 种核心视错觉算子**：
  * **刚体与镜像双射**：`rotate180`（180° 倒置）、`rotate90`（90° 旋转）、`flip_v`（水平轴 3D 镜像翻转）、`color_invert`（色彩负片反相 $-x$）。
  * **分区几何重构双射（`max_err = 0.00e+00`）**：
    * `jigsaw`：确定性 $4\times 4$ 无不动点错排 + 单块 90° 旋转拼图重组；
    * `inner_circle`（$R = 0.42$）：外框景物保持静止，仅中心圆形机关转盘旋转 180°；
    * `concentric_rings`（$R_1 = 0.27, R_2 = 0.46$）：同心三环密码锁——内盘逆转 180°、中环顺转 90°、外框静止（GLSL 与 PyTorch 坐标等价误差 `2.98e-08`）。
  * **频域分解算子（零像素移动）**：`hybrid`——基于可分离反射填充高斯低通滤波器 $G_\sigma$，在每步去噪中按 $\epsilon_{\text{comb}} = G_\sigma(\epsilon_{\text{low}}) + (\epsilon_{\text{high}} - G_\sigma(\epsilon_{\text{high}}))$ 合成高频近景与低频远景，实现“近看是 A、退远或高斯虚焦直接变为 B”。

### 2. Concealment 混淆矩阵防坍塌筛选（`dreamwarp/scorer.py`）
* **解决的问题**：单纯使用配对 CLIP 相似度会导致“两帧长得几乎一样、靠共同背景同时骗高分”的伪样本入选。
* **实现方法**：使用本地离线 CLIP ViT-B/32 计算 $K \times K$ 相似度矩阵 $S_{ij} = 100 \cdot \cos(E_{\text{img}}(v_i), E_{\text{txt}}(p_j))$，并计算：
  * **对称 Concealment Score**：$C = \frac{1}{2K}\left(\sum_i \text{softmax}(S_{i,:}/\tau)_i + \sum_j \text{softmax}(S_{:,j}/\tau)_j\right) \in [0, 1]$（$\tau = 3.0$）；
  * **Cross-Margin**：$\Delta = \min_i (S_{ii} - \max_{j\ne i} S_{ij})$；
  * **联合目标**：$\text{score} = \text{balanced}(S_{\text{diag}}) + 12.0 \cdot C + 0.5 \cdot \min(\Delta, 10.0)$。

### 3. 空间无缝衔接与色彩对齐（`dreamwarp/sdxl_zoom.py`、`dreamwarp/color_transfer.py`）
* **9 通道 SDXL 1.0 Inpainting 外绘**：
  * `outpaint_layer`（`zoom_in` / `zoom_out`）：将核心画面嵌入 1024 画布中心，用模糊环境外延 + 圆角方形渐变掩码消除方形接缝；
  * `dual_portal_outpaint`：在 `(0.28, 0.5)` 与 `(0.72, 0.5)` 同步嵌入双圆窗/双镜/双页魔法书（`scale=2.4`），实现零平移双通道镜头穿梭。
* **CIE Lab Reinhard 色彩对齐（`color_transfer.py`）**：
  * 统计参考画作在 CIE Lab 空间（$L^*$ 亮度、$a^*/b^*$ 冷暖色调）的均值与标准差，对 SDXL 外绘层做 38% 轻柔对齐，消除跨模型色调跳变。

### 4. 单目深度估计与 WebGL2 2.5D 视差引擎（`dreamwarp/depth.py`、`web/`）
* **离线深度生成（`DepthEstimator`）**：使用 `Depth Anything V2 Small` 对画作估计相对深度，经 `[2%, 98%]` 分位数鲁棒归一化与 `radius=2.0` 高斯平滑后保存为 `*_depth.png`，自动注入 `manifest.json`。
* **WebGL2 2.5D 渲染管线（`web/shader.js` & `web/app.js`）**：
  * **96×96 深度置换网格**：顶点着色器通过 `textureLod(u_depthTex0, baseUV, 0.0).r` 采样深度并结合边缘保护 `edgeGuard`，随鼠标移动呈现平滑 3D 立体浮雕视差；
  * **穿越景深（DoF）与加速推近**：`zoom_in` / `zoom_out` 穿窗或穿镜时，前景框体顶点获得更大径向位移并叠加 5-tap 景深散景虚化；
  * **实操功能**：支持顶部 **`2.5D 视差`** 开关、**`深度预览`**（Turbo 伪彩色深度缓冲实时查看）、**`对比视图`**、滚轮/滑块单步精调与分段胶囊快速跳转。

### 5. 任意文字故事自动编排（`dreamwarp/director.py`、`dreamwarp/compiler.py`、`scripts/text_to_dream.py`）
* 支持两种剧本解析方式：
  1. 配置 `LLM_API_KEY`（OpenAI 兼容接口）由大模型按视觉构图原则编排 4 幕零平移分镜；
  2. 零 API 离线双语解析器（分句、算子关键词路由 + 80+ 词条中英视觉短语词库），自动匹配 `hybrid` / `color_invert` / `concentric_rings` / `inner_circle` 等算子约束的英文 Prompt，校验通过后自动上传集群编译并回传注册到网页。

---

## 三、项目目录结构与实测成果

### 目录结构
```text
DreamWarp/
├── dreamwarp/
│   ├── if_anagrams.py      # DeepFloyd IF K-view 像素扩散 + 精确算子/频域分解 + 范数平衡调度
│   ├── scorer.py           # 离线 CLIP ViT-B/32 K×K 混淆矩阵与 Concealment 打分
│   ├── sdxl_zoom.py        # 9 通道 SDXL 1.0 Inpaint (Zoom / DualPortal)
│   ├── color_transfer.py   # 纯 NumPy CIE Lab Reinhard 色彩统计对齐
│   ├── depth.py            # Depth Anything V2 离线深度估计与 Manifest 注入
│   ├── director.py         # 故事导演 (LLM API 分镜解析、Prompt 互斥校验与拓扑校验)
│   └── compiler.py         # 数据驱动多核故事批量编译器
├── scripts/
│   ├── serve_web.py        # 本地 WebGL2 + Story Director API 服务
│   ├── text_to_dream.py    # 本地一键“文字故事 -> Slurm 编译 -> 拉回并注册网页”工具
│   ├── compile_storyboard.py # 集群单剧本编译入口
│   ├── verify_iter1_ops.py / verify_iter3.py # 本地 CPU 单元测试
│   └── run_iter1_bench.py / run_iter3_ablation.py # 基准与消融脚本
├── web/
│   ├── index.html          # 精简播放器界面与 Story Director 抽屉
│   ├── shader.js           # GLSL ES 3.00 2.5D POM 视差 + 全部活跃算子 + X-Ray 网格
│   ├── app.js              # WebGL2 渲染循环、鼠标直控拧动、视图模式与交互控制
│   └── style.css           # 深色毛玻璃 UI 样式
├── outputs/
│   ├── index.json          # 精选 5 组代表作索引
│   ├── iter1_showcase/     # 精选算子展示（瀑布骷髅、同心圆环船长等）
│   ├── iter3_ablation/     # Iter 3 优化消融展示
│   ├── stage1_v3/          # 经典雪山村落 <-> 老人肖像
│   └── stories/            # checkerboard_greenhouse, starry_owl_watch 等
├── ROADMAP.md              # 阶段开发进度与迭代路线图
└── README.md               # 本文档（项目介绍与运行手册）
```

### 代表性作品与定量指标

| 作品 / 实验 | 算子组合 | 核心实测指标 | 说明 |
| :--- | :--- | :--- | :--- |
| `hybrid_waterfall_skull` (`iter1_showcase`) | `hybrid` + 1024p 精修 | CLIP `[30.7, 26.0]`, **`C=0.922`**, **`Margin=+8.50`** | 近看森林瀑布，退远/虚焦浮现发光骷髅（256p 基线 `C=0.969`） |
| `rings_ship_captain` (`iter1_showcase`) | `concentric_rings` | CLIP `[33.6, 34.4]`, `C=0.687`, `Margin=+1.36` | 同心圆环旋转将帆船重组为老船长 |
| `starry_owl_watch` (`Text-to-Dream`) | `zoom_in` → `hybrid` → `zoom_out` | CLIP `[32.0, 32.1, 23.5, 28.8]`, `C=0.792` | 中文一句话自动生成 4 幕完整场景 |
| `exp_a_triple` (单图 $K=3$) | `Direct` → `wave` → `rotate180` | CLIP `[30.0, 31.7, 31.8]` | 单张画布同时承载雪山村落、破浪帆船、老人肖像 |
| `dream_odyssey` (10 幕零平移) | `zoom` + `wave` + `dual_portal` + `color_invert` | `color_invert` `[35.4, 34.8]`, `wave` `[34.4, 36.4]` | 0 次平移完成 10 幕串联（含 `vortex` 过强失真对照） |

---

## 四、运行方法与操作指南

### 1. 本地启动 WebGL2 交互播放器（推荐：含网页端自定义 API 与一键编排）
```bash
# 克隆仓库并安装依赖
git clone <your-repo-url> DreamWarp
cd DreamWarp
pip install -r requirements.txt

# （可选）配置环境变量，用于 LLM 分镜或远程 Slurm 集群提交
cp .env.example .env

# 启动本地 WebGL2 + Story Director 服务
python scripts/serve_web.py
```
（若仅需纯静态浏览已生成作品，也可用 `python -m http.server 8000`。）
* 打开浏览器访问 `http://localhost:8000/web/`（若刚更新过代码，按 `Ctrl + F5` 强制刷新缓存）。
* **离线完整演示包**：仓库仅托管源码与文档；包含全部实测高清渲染图的单文件独立播放器 `DreamWarp_Standalone_Demo.html` 请前往 GitHub **Releases** 下载，下载后直接用浏览器打开即可零配置体验。
* **网页端自定义 API 与故事导演**：点击顶部 **`🎬 故事导演`**，可在 **`API 设置`** 中选择本机 DeepSeek 或填写自定义 OpenAI/DeepSeek/通义接口，输入任意长故事后点击 **`✨ AI 智能分镜`**，可直接在页面上微调每幕英文 Prompt 并点击 **`🚀 提交集群 GPU 生成`**。
* **交互方式**：
  * 顶部下拉框切换作品（推荐优先体验 `Text-to-Dream`、`Iter 1 (CV Upgrade)`、`Zero-Pan Epic`）；
  * 在画布上移动鼠标即可体验 **2.5D 深度视差**；
  * 点击 **`▶ 自动穿行`** 或使用鼠标滚轮/底部滑块逐帧观察形变过程；
  * 点击 **`深度预览: 关`** 可实时查看单目深度缓冲，点击 **`对比视图: 关`** 可并排对比基准视图。

### 2. 通过任意文字故事自动生成新场景（方案 A）
```bash
# 1) 仅在本地试运行分镜解析与英文 Prompt 生成（不占用 GPU）
python scripts/text_to_dream.py "推开星象书房的圆形拱窗，看见翠绿瀑布森林，退远虚焦化作发光骷髅，最后拉远收进怀表。" --op hybrid --dry-run

# 2) 一键提交集群 GPU 编译并自动拉回注册到 outputs/index.json
# （需先通过环境变量或 .env 配置 DREAMWARP_SSH_HOST / DREAMWARP_SSH_PORT 等）
python scripts/text_to_dream.py "你的任意中文故事..." --op auto

# 3) 若希望后台排队而不阻塞当前终端，可先 --no-wait 提交，完成后再 --pull 拉回
python scripts/text_to_dream.py "你的故事..." --id my_dream --no-wait
python scripts/text_to_dream.py --pull my_dream
```
* 可选配置大模型编排（否则自动使用内置零 API 双语解析器）：
  ```bash
  export LLM_API_KEY="your-api-key"
  export LLM_BASE_URL="https://api.deepseek.com"
  export LLM_MODEL="deepseek-chat"
  ```

### 3. 本地 CPU 数学与算子单元测试
```bash
python scripts/verify_iter1_ops.py
python scripts/verify_iter3.py
```

### 4. 集群离线 GPU 环境说明
* **计算节点无外网**：所有 Slurm 任务脚本均需设置 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`、`OMP_NUM_THREADS=4`，并根据所在集群修改 `scripts/slurm_*.sh` 中的 `--partition` 或在 `.env` 中配置 `DREAMWARP_SLURM_*`。
* **集群离线模型目录（`~/models/`）**：
  * `~/models/t5-xxl`（T5-v1.1-XXL bf16）
  * `~/models/if-i-xl`（DeepFloyd IF-I-XL-v1.0）
  * `~/models/if-ii-m`（DeepFloyd IF-II-M-v1.0）
  * `~/models/sdxl-inpaint`（SDXL 1.0 Inpainting fp16）
  * `~/models/depth-anything-v2-small`（Depth Anything V2 Small）
  * `~/models/clip-vit-base-patch32`（CLIP ViT-B/32）

---

## 五、协作开发与文档索引

### 团队协作规范
1. **分支与 PR**：请从 `main` 拉取功能分支（如 `feat/new-operator`），提交 PR 前请确保通过 `scripts/verify_iter1_ops.py`、`scripts/verify_iter3.py` 及 `node --check web/app.js web/shader.js`。
2. **大文件与密钥**：切勿提交 `.env`、个人 API Key、大型模型权重（`*.pt`/`*.safetensors`）或生成图（`outputs/**/*.png`），这些均已加入 `.gitignore`。

### 相关文档与架构指南
* 交互式架构与原理解析（推荐新人首先阅读）：[docs/DreamWarp_Architecture_Guide.html](docs/DreamWarp_Architecture_Guide.html)
* 核心优化空间大白话原理解析：[OPTIMIZATION_GUIDE.md](OPTIMIZATION_GUIDE.md)
* 项目从 Day 1 到 Iteration 3 的完整演进与踩坑记录：[EVOLUTION_HISTORY.md](EVOLUTION_HISTORY.md)
* 阶段开发进度与待办清单：[ROADMAP.md](ROADMAP.md)
