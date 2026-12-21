# 幻梦空间（DreamWarp）进化路线图

> **核心原则**：小步快跑、先验后扩、每阶段设置明确的**止损/决策闸门**，避免在不可控的生成效果上浪费时间。

## 环境分工
- **本地环境（ThinkPad：Python 3.10.11 + `torch 2.10.0+cpu` + Node.js `v24.15.0`）**：
  - 负责全部几何/光学变换数学建模、正逆变换可逆性验证、60fps WebGL2 交互播放器、Story Director 编排器与可视化检查。
- **远程 GPU 集群（Slurm `CS172` 分区，RTX 2080 Ti 11GB）**：
  - 离线加载 `DeepFloyd IF (IF-I-XL 64×64 + IF-II-M 256×256 + T5-XXL)`、`SDXL 1.0 Inpainting (1024×1024)` 与 `CLIP ViT-B/32`，由 `DreamCompiler` 批量编译多幕梦境。

---

## Stage 0（已完成 ✅）：连续形变算子与网页预览器底座
- [x] 实现连续可逆几何算子（`radial_stretch`、`swirl`、`rotate180`、`rotate90`）与解析雅可比采样密度。
- [x] 拉普拉斯金字塔重构误差 `< 1.8e-7`。
- [x] 搭建 60fps WebGL2 交互查看器（滚轮穿行、时间轴滑块、自动穿行、对比视图）。

## Stage 1（已完成 ✅）：单图双视角光学魔术（v1 → v2 → v3 演进）
- [x] **v1（SD 1.5 NFSD）**：验证了拉普拉斯金字塔参数化相比像素优化消除高频噪点的有效性，但蒸馏优化易出现过饱和笔触。
- [x] **v2（SD 1.5 原生隐空间 DDIM + CLIP Best-of-N）**：画质变自然，但 SD 1.5 潜空间方向敏感导致复杂反转不够清晰。
- [x] **v3（DeepFloyd IF 像素空间多视角扩散 + CLIP Best-of-4）**：`雪山村落 ↔ 老人 (180°)` CLIP `[34.8, 34.8]`、`花瓶鲜花 ↔ 蓝眼白猫 (180°)` CLIP `[32.6, 32.8]`、`竹林瀑布 ↔ 大熊猫 (90°)` CLIP `[35.4, 32.6]`，达到零伪影高辨识度。

## Stage 2（已完成 ✅）：多尺度无限缩放 + 像素魔术混合长链
- [x] 升级为 **9 通道 SDXL 1.0 Inpainting（1024×1024）** 由内向外有机圆角扩画，彻底消除早期方框接缝。
- [x] 跑通 5 阶段长链（木屋圆窗 → 月夜林湖 → 森林拱门 → 雪山村落 ↔ 蓝袍老人），全程高清连贯。

## Stage 3（已完成 ✅）：7 种视觉语法表 + Story Director + 统一编译器
- **核心架构**：`用户故事` → `StoryDirector (storyboard.json)` → `DreamCompiler (IF + SDXL + CLIP)` → `WebGL2 60fps 播放器`。
- **7 种零伪影视觉叙事语法**：
  1. **像素空间原地反转（DeepFloyd IF）**：`rotate180`（颠倒）、`rotate90`（重力偏转）、`flip_v`（镜面/倒影翻折）、`color_invert`（昼夜/正负片反相）、`jigsaw`（4×4 碎片飞舞重组）。
  2. **跨画布空间运镜（SDXL 1024 Inpainting）**：`zoom_in`（穿窗推进）、`zoom_out`（拉远揭示画中画）、`pan_scroll`（无缝长卷横移）。
- **落地成果**：
  - [x] 扩展 `if_anagrams.py` 与 `sdxl_zoom.py` 全部 7 种算子，并通过 CPU 严格可逆性单测（`max_err = 0.00e+00`）。
  - [x] 实现 `StoryDirector`（支持实时输入故事自动编排 `storyboard.json`）与数据驱动 `DreamCompiler`。
  - [x] 在 WebGL2 播放器中加入 `jigsaw` 16 块碎片飞舞重组、`flip_v` 3D 镜面翻折、`color_invert` 径向反相闪变、`pan_scroll` 横移与 Story Director 交互抽屉。
  - [x] 端到端编译 3 套风格与变换组合完全不同的旗舰梦境（*《雪夜归途》*、*《碎梦花猫》*、*《冰火反转》*，Slurm Job `1126180`）。

## Stage 4（待启动 ⏳）：CVPR 风格项目官网与答辩消融展示
- [ ] 在官网整合沉浸式故事播放 + v1/v2/v3 三代演进消融对比（定量 CLIP 曲线与视觉对比）。
- [ ] 整理答辩 Slides 与现场演示流程（实时 Story Director 编排 + 3 套高清成品 60fps 演示）。

---

## CV 硬核升级三步走路线图（去 PPT 化迭代）

### Iteration 1：Concealment 混淆矩阵筛选 + 强反差新算子（✅ 已完成）
- [x] `dreamwarp/scorer.py`：新增 $K\times K$ 交叉相似度矩阵、对称 **Concealment Score ($C$)** 与 **Cross-Margin ($\Delta$)** 联合筛选，淘汰“两帧雷同骗高分”的伪样本。
- [x] `dreamwarp/if_anagrams.py` + `web/shader.js`：上线 3 种零插值/频域算子——**内圆转盘 (`inner_circle`)**、**同心圆环密码锁 (`concentric_rings`)** 与 **CVPR 2024 频域混合 (`hybrid` 高斯低通/高通)**，本地单元测试与 GLSL 坐标等价性 `max_err = 2.98e-08`。
- [x] 集群基准验证（`outputs/iter1_showcase/`）：
  - `hybrid_waterfall_skull`：**$C = 0.967$**，**Margin $= +10.97$**（近看瀑布、退远/虚焦直接变发光骷髅）；
  - `rings_ship_captain`：$C = 0.687$，帆船与老船长双向语义清晰；
  - `hybrid_flowers_lion`：$C = 0.874$，Margin $= +5.21$；
  - `dial_cabin_owl`：$C = 0.899$（秋林外框高分但左视木屋偏抽象，后续可调低 `owl` 权重或更换更对称几何目标）。

### 方案 A：任意中文文字故事 → 全自动生成流水线（✅ 已完成）
- [x] `dreamwarp/director.py`：新增 `validate_storyboard`、OpenAI 兼容 LLM 编排与零 API 双语词库解析器（自动识别 `hybrid`/`color_invert`/`concentric_rings`/`inner_circle`/`jigsaw`/`flip_v`/`rotate180` 并生成 4 幕零平移剧本）。
- [x] `scripts/compile_storyboard.py` + `scripts/text_to_dream.py`：一键实现本地解析 → `scp` 上传集群 → 提交 Slurm GPU 编译 → 自动拉回并置顶写入 `outputs/index.json`。
- [x] 端到端实测：`starry_owl_watch`（Slurm Job `1128061`，耗时 `00:06:18`，`C=0.792`）全自动跑通。

### Iteration 2：2.5D 深度视差网格穿越 + 1024px 多视角一致超分（✅ 已完成）
- [x] `dreamwarp/depth.py`：离线接入 `Depth Anything V2 Small`，为 `iter1_showcase`、`starry_owl_watch`、`dream_odyssey`、`alice_wonderland`、`snowy_return` 生成 34 张平滑 512×512 深度图并注入 `manifest.json`。
- [x] `web/shader.js` + `web/app.js` + `web/index.html`：升级为 `96×96` 深度置换 3D 视差网格 + 穿越景深虚化（DoF）+ 实时鼠标 3D 浮雕交互，新增 `2.5D 视差` 与 `深度预览` 开关。
- [x] `dreamwarp/mv_upscale.py`：基于 SDXL Inpaint 实现分阶段显存调度（`VAE / 双 CLIP / UNet` 轮流上卡）的 `256 -> 1024` 多视角等变精修与 Concealment 保护门控；`hybrid_waterfall_skull` 通过保护门控升级至原生 1024p（`C=0.922, Margin=+8.50`），其余 3 组由消融门控自动保留更清晰的基线。

### Iteration 3：X-Ray CV 原理透视叠层 + 物理交互 + 算法细节优化（✅ 已完成）
- [x] `dreamwarp/director.py`：新增 `audit_prompt_overlap` 互斥去重校验与 `hybrid` 均匀纹理规则。
- [x] `dreamwarp/if_anagrams.py`：新增引导增量 L2 范数平衡与余弦时间步 CFG 调度；`dial_new` Concealment 从 `0.899` 提升至 `0.922`。
- [x] `dreamwarp/color_transfer.py` + `dreamwarp/compiler.py`：纯 NumPy CIE Lab Reinhard 色彩对齐融入空间外绘管线。
- [x] `web/shader.js` + `web/app.js` + `web/index.html`：升级 8 步 POM 视差遮挡、鼠标直接按住拧动圆盘/拖拽进度、X-Ray 原理网格与 $K\times K$ 混淆矩阵热力图叠层、摄像头人脸测距触发。
