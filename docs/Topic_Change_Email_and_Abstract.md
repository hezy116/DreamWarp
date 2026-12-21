# CS172 Final Project 项目摘要与更换题目申请邮件

---

## 一、项目摘要（Project Abstract）

### 中文摘要

**项目名称**：DreamWarp（幻梦空间）：面向故事编排的像素空间多视图视错觉生成与 2.5D 交互影院系统

**项目简介**：
受 Visual Anagrams（CVPR 2024）启发，传统多视图视错觉通常局限于单张图像的静态旋转或对称翻转，难以承载连贯的多幕叙事与丰富的视觉交互。本项目构建了一套端到端的**像素空间多视图视错觉生成与 2.5D 实时交互系统 DreamWarp**，将单图视错觉拓展至 4 / 7 / 10 幕多核心连续故事影院：

1. **像素空间等变生成与对称超分**：采用 `DeepFloyd IF (64×64 → 256×256)` 像素级多视图扩散采样，彻底解决潜空间非等变导致的副视角模糊问题；引入 **Swin2SR 4× 对称像素超分**（12 种双射算子对称融合误差均 $< 10^{-6}$），并将 Stage I/II 改造为显存自适应 Batch 并行与 PyTorch 原生 SDPA 加速，实现 **2.19× 零画质损失提速**。
2. **丰富算子库与自研正交亮度反相 `luma_invert`**：支持 `inner_circle`（内圆转盘）、`concentric_rings`（三环密码锁）、`hybrid`（频域高低通分离）、`quad_swap`、`roll_x_half`、`transpose`、`rgb_cycle` 等 12 种双射算子与频域混合；针对 RGB 反相（`color_invert`）易将饱和色彩畸变为荧光青的痛点，提出沿灰度轴的 Householder 正交反射算子 **`luma_invert`**（$\|H^T H - I\|_\infty < 10^{-7}$），在保持高斯白噪声分布的同时**仅翻转昼夜明暗、保留物体色相**。
3. **SigLIP-384 多算子赛马与 M2 无边框外绘**：升级 **SigLIP-Base-384** 联合对称混淆度（Concealment Score $C$）、真实感锚点与 HSV 荧光惩罚进行 Stage I 64p 多算子自动赛马，将《枕中记》反相荧光伪影占比从 **59.32% 降至 0.02%**；外绘阶段结合 9 通道 `SDXL 1.0 Inpainting`、边界环 CIE Lab 亮度/色度解耦对齐及 6 层拉普拉斯金字塔融合，实现无缝无框线跨幕缩放。
4. **AI 故事导演与 60fps 2.5D WebGL2 交互播放器**：集成 LLM 故事导演自动分镜与 Prompt 互斥审计，结合 `Depth Anything V2` 单目深度估计，在 WebGL2 端实现 **8 步视差遮挡（POM）**、鼠标直接按住拧动/滚轮穿行、X-Ray 原理与混淆矩阵透视，并打包为单文件离线 HTML（含 **14 组**完整故事与消融演示，双击即可体验）。

---

### English Abstract

**Title**: DreamWarp: Story-Driven Pixel-Space Multi-View Optical Illusions and 2.5D Interactive Cinema

**Abstract**:
Inspired by Visual Anagrams (CVPR 2024), existing multi-view optical illusions are typically restricted to single-image static rotations or flips, lacking multi-stage narrative continuity and depth-aware interactivity. We present **DreamWarp**, an end-to-end pixel-space optical illusion generation and 2.5D WebGL2 rendering system that extends single-shot anagrams into coherent 4-, 7-, and 10-stage story-driven visual sequences:

1. **Pixel-Space Equivariant Diffusion & Symmetric Super-Resolution**: We perform multi-view denoising directly in pixel space via `DeepFloyd IF (64×64 → 256×256)` to eliminate latent-space non-equivariance artifacts, followed by **Swin2SR 4× symmetric pixel super-resolution** (enforcing exact pixel equivariance across 12 bijective operators with error $< 10^{-6}$). Using native PyTorch SDPA and VRAM-adaptive batching, Stage I achieves a **2.19× lossless speedup**.
2. **Expanded Operator Grammar & Orthogonal `luma_invert`**: Beyond standard flips and rotations, we support 12 bijective operators plus frequency-domain `hybrid` illusions (`inner_circle`, `concentric_rings`, `quad_swap`, `roll_x_half`, `transpose`, `rgb_cycle`, etc.). To eliminate garish neon-cyan artifacts caused by naive RGB inversion (`1 - x`), we introduce **`luma_invert`**, an exact Householder reflection along the luminance axis ($\|H^T H - I\|_\infty < 10^{-7}$) that flips day/night brightness while preserving natural object hues.
3. **SigLIP-384 Multi-Operator Tournament & Frameless M2 Outpainting**: Stage I candidates compete across multiple operators using **SigLIP-Base-384** with symmetric Concealment Score ($C$), realism anchor scoring, and an HSV neon-artifact penalty—reducing neon pixel artifacts in our *Golden Millet Dream* benchmark from **59.32% to 0.02%**. Seamless zoom layers are synthesized via 9-channel `SDXL 1.0 Inpainting` with decoupled CIE Lab boundary matching and 6-level Laplacian pyramid blending.
4. **LLM Story Director & 60fps 2.5D WebGL2 Viewer**: An LLM-powered Story Director compiles arbitrary narratives into validated multi-core storyboards with prompt-disjointness auditing. Paired with `Depth Anything V2` depth maps, our WebGL2 player delivers real-time 8-step Parallax Occlusion Mapping (POM), direct drag/wheel manipulation, an X-Ray confusion-matrix overlay, and a self-contained offline HTML showcase featuring **14 interactive demos**.

---

## 二、发给助教的更换题目申请邮件（草稿）

**邮件主题**：`[CS172 Final Project] 申请更换小组题目 — [小组编号] [成员姓名与学号]`

**正文**：

尊敬的 [助教姓名] 助教：

您好！我们是 CS172 课程项目第 **[小组编号]** 小组（成员：[成员姓名与学号]）。现特写信向您诚恳申请更换本小组的 Final Project 选题，具体情况如下：

此前我们小组按原计划选定了《**[原定题目名称]**》作为课程项目题目，并投入了大量时间进行调研、代码实现与多次实验调试。但在实际推进与反复验证后，我们发现受限于该方向本身的技术瓶颈与实验条件，最终呈现的视觉效果和稳定度始终难以达到我们设想的预期，较难支撑起一个完整、高质量的 Final Project 展示。

为了对课程成果负责，我们及时结合课程推荐的 Visual Anagrams / LookingGlass 视觉错觉方向，设计并完整实现了一个全新项目——**《DreamWarp（幻梦空间）：面向故事编排的像素空间多视图视错觉生成与 2.5D 交互影院系统》**。在项目推进过程中，我们针对像素空间等变性、语义混淆度、无边框空间外绘、生成效率以及色彩反相畸变等核心问题进行了**六轮系统性迭代与消融实验**：
- 实现了包含 12 种双射视错觉算子与频域混合的像素空间生成管线，并自研了保持色相的正交亮度反相算子 `luma_invert`；
- 结合 Swin2SR 4× 对称超分、SigLIP-384 多算子自动赛马与真实感防荧光筛选、以及 6 层拉普拉斯金字塔无边框外绘，大幅提升了跨幕叙事连贯性与画面质量；
- 完成了支持 2.5D 视差遮挡（POM）、X-Ray 原理透视与 AI 自动分镜的 60fps WebGL2 交互系统，并已制作出包含 **14 组经典故事与对比实验** 的单文件离线演示网页（双击即可在浏览器中直接体验全部功能）。

目前该项目已基本成熟并达到了较好的视觉与交互效果。附件中为您附上**新题目的中文/英文摘要**以及可直接打开体验的离线演示文件 **`DreamWarp_Standalone_Demo.html`**（或关键效果对比图）。

请问我们小组是否可以申请将 Final Project 题目更换为 **DreamWarp（幻梦空间）**？如获同意，我们将第一时间在课程组队/选题登记表中更新题目与摘要信息。

感谢您在百忙之中审阅我们的申请，期待您的回复！

此致
敬礼！

[成员姓名与学号]
[联系电话 / 邮箱]
2026年12月20日

---

## 三、发送前检查清单

1. 替换文中所有 `[...]` 占位符（`[助教姓名]`、`[小组编号]`、`[原定题目名称]`、`[成员姓名与学号]`、`[联系电话 / 邮箱]`）。
2. 附件建议附上：[DreamWarp_Standalone_Demo.html](../outputs/DreamWarp_Standalone_Demo.html)（若邮箱限制附件大小在 10MB 以内，可压缩为 `.zip` 或附带关键对比图 [comparison_grid.png](../outputs/ablation_color_invert/comparison_grid.png) 与 [frameless_ablation.png](../outputs/ablation_frameless/frameless_ablation.png)）。
3. 如原课题仍需补充说明“尝试过什么”，可在邮件第二段括号或句中简短补一句原题目的具体难点（例如 3DGS/散斑/卷帘门重构中的具体问题）。
