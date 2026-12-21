# DreamWarp 项目演进全记录：从初版原型到 Iteration 3

> 本文档按时间线完整记录 **DreamWarp（幻梦空间）** 从 Day 1 到 Iteration 3 的**每一步改进流程、旧方法的真实局限，以及为什么这样改的工程与算法依据**。

---

## 演进总览（9 个阶段）

```text
Phase 0 (Stage 0)       连续形变数学基线 + 拉普拉斯金字塔校验 (1.79e-7)
   │
Phase 1 (Stage 1 v1)    SD 1.5 NFSD + SyncTweedies ──▶ [暴露局限：39次VAE往返色偏、迷幻笔触]
   │
Phase 2 (Stage 1 v2)    SD 1.5 潜空间 Visual Anagrams ──▶ [暴露局限：潜空间非等变、副视角模糊]
   │
Phase 3 (Stage 1/2 v3)  切换到像素空间 DeepFloyd IF + 9通道 SDXL 1024 ──▶ [画质跃迁：CLIP 32~35]
   │
Phase 4 (Stage 3)       数据驱动故事导演 + 11幕《爱丽丝梦游奇境》
   │
Phase 5 (Exp A/B)       单图三视图 K=3 + 零平移《星海奇境》──▶ [暴露局限：wave弱/vortex崩/PPT感/CLIP骗分]
   │
Phase 6 (Iter 1)        Concealment 混淆矩阵 + 内圆转盘 / 同心圆环 / Hybrid 频域 (C=0.967)
   │
Phase 7 (Plan A + Web)  修复4幕硬截断与静默回退 Bug + DeepSeek 10幕编排 + 网页自定义 API
   │
Phase 8 (Iter 2)        Depth Anything V2 2.5D 景深网格 + 分阶段显存 1024p 精修与消融门控
   │
Phase 9 (Iter 3)        Prompt 互斥 + 范数平衡时间步调度 + Lab 色彩对齐 + POM 遮挡 + X-Ray/直接交互
```

---

## 各阶段详细记录（旧方法局限 → 改进目的 → 落地结果）

### Phase 0：Stage 0 数学基线与 WebGL2 渲染原型
* **做了什么**：实现 `warps.py`（连续双射网格）、`pyramid.py`（拉普拉斯金字塔，重构误差 `1.79e-7`）与初代 60fps WebGL2 播放器。
* **目的**：先打通“数学精确可逆 + 前端实时流畅播放”的基础底座。

### Phase 1：Stage 1 v1（SD 1.5 NFSD + SyncTweedies）— **已淘汰**
* **旧方法**：尝试用 Stable Diffusion 1.5 的 NFSD（无噪声得分蒸馏）和 SyncTweedies 在潜空间做多尺度视角对齐。
* **暴露的局限**：
  1. 采样过程中需要经历 **39 次 VAE 编解码往返**，导致画面严重过饱和偏霓虹色；
  2. NFSD 优化出来的画面带有浓重的“迷幻油画/怪异细节”伪影，局部语义不清晰。
* **改进目的**：必须放弃强依赖潜空间高频往返蒸馏的路线，寻找更干净的多视图生成范式。

### Phase 2：Stage 1 v2（SD 1.5 潜空间 Visual Anagrams）— **已淘汰**
* **旧方法**：改用标准 DDIM 多视角噪声平均，但在 SD 1.5 的 `64×64×4` 潜空间中直接做旋转与形变。
* **暴露的局限**：SD 1.5 的 VAE 潜特征并不具备严格的像素旋转/剪切等变性（一个潜变量像素对应原图 `8×8` 的非对称感受野），导致**正面清晰、旋转后的副视角严重模糊或像抽象派涂鸦**。
* **改进目的**：认识到“要让视错觉严丝合缝，扩散必须直接在**像素空间**进行”。

### Phase 3：Stage 1 & 2 v3（DeepFloyd IF 像素空间 + 9 通道 SDXL 1024）— **架构定型**
* **做了什么**：引入像素空间大模型 `DeepFloyd IF-I-XL (64×64)` + `IF-II-M (256×256)` + `T5-XXL`，搭配 9 通道 `SDXL 1.0 Inpainting (1024×1024)` 做空间外绘扩展。
* **工程攻坚与解决**：
  * 解决计算节点离线下载卡死：用 ModelScope 8 线程断点续传脚本完成 24GB 权重部署；
  * 解决 T5-XXL 在 CPU cgroup 下因 OpenMP 线程争抢卡死 25 分钟的问题：改用 GPU `bfloat16` 编码（2 秒完成并立刻释放显存）。
* **落地结果**：画质产生质变（如《雪山村落 ↔ 老人》CLIP 达 `[34.8, 34.8]`），摆脱了抽象糊画。

### Phase 4：Stage 3（数据驱动 StoryDirector 与《爱丽丝》11 幕长故事）
* **旧方法局限**：单张视错觉图只能变一次，无法讲完整故事；手动拼接多张图接缝明显。
* **改进目的**：构建 `StoryDirector` + `DreamCompiler` + SDXL `bridge_outpaint`（320px 双端桥接），跑通了包含 11 幕、10 次过渡、6 种算子的《爱丽丝梦游奇境》。

### Phase 5：Exp A（单图 $K=3$）与 Exp B（《星海奇境》10 幕零平移）
* **旧方法局限**：长故事里横向平移（Pan）太多，希望能用纯粹的非刚体扭曲（`wave` 正弦波浪、`vortex` 泰勒漩涡、`dual_portal` 双镜）替代平移，并验证单图三视图 $K=3$。
* **落地与暴露的新局限**：
  * 单图 $K=3$（雪村→帆船→老人 `CLIP=[30.0, 31.7, 31.8]`）与 `dual_portal` 双镜穿越成功；
  * **但暴露了 4 个新短板**：
    1. `wave` 偏移太小导致前后两帧长得几乎一样；
    2. `vortex` 双向大振幅剪切破坏了 UNet 局部邻域，直接糊成灰白噪点（`CLIP=[22.2, 24.5]`）；
    3. 朴素 CLIP 只看正样本相似度，导致“背景雷同却没变身”的样本也能拿高分；
    4. 画中画 Zoom 套娃过多，整体观感像“高级版 AI PPT”。

### Phase 6：Iteration 1（Concealment 混淆矩阵 + 内圆转盘 / 同心圆环 / Hybrid 频域）
* **改进目的**：淘汰 `wave/vortex` 弱算子，从**几何重构**与**人眼视觉频域**两方面做出真正反直觉的强错觉，并修补 CLIP 骗分漏洞。
* **做了什么**：
  * `scorer.py` 引入 $K\times K$ 混淆矩阵、对称 **Concealment Score ($C$)** 与 **Cross-Margin ($\Delta$)**；
  * 新增 `inner_circle`（内圆转盘）、`concentric_rings`（三环密码锁，GLSL 与 PyTorch 坐标误差 `2.98e-08`）与 `hybrid`（CVPR 2024 频域高斯高/低通分解）。
* **实测成果**：`hybrid_waterfall_skull` 取得 **`C=0.967, Margin=+10.97`**（近看瀑布、退远/虚焦直接变成发光骷髅）；`rings_ship_captain` 实现帆船原地扭转重组为老船长。

### Phase 7：方案 A（任意文字故事自动生成 + 网页端自定义 API）
* **旧方法局限（在用户故事 `custom_d02fbf` 上暴露）**：
  1. `director.py` 此前硬编码按标点截断前 4 句、固定 4 幕，丢掉了长故事后面 80% 的情节；
  2. 未配置 API 时离线词库未命中会静默套用默认的“瀑布+猫头鹰”，导致画面与故事完全脱节。
* **改进目的与结果**：
  * 接入 DeepSeek / OpenAI 兼容接口（支持网页端自定义 `Base URL / Model / Key` 与连通性测试），解锁 **4 / 7 / 10 幕动态多核编排**、网页端可编辑 Prompt 卡片与 `serve_web.py` 一键集群提交回传；
  * 严禁静默回退默认图；重跑用户的《棋盘温室与星洞茶杯》10 幕 3 核心（`checkerboard_greenhouse`）彻底还原全部情节。

### Phase 8：Iteration 2（2.5D 深度视差网格 + 分阶段 1024p 精修）
* **旧方法局限**：2D 平面 UV 缩放缺乏前后景立体遮挡感；256p 核心图嵌进 1024p 外框存在清晰度断层。
* **做了什么**：
  * 离线接入 `Depth Anything V2 Small` 为核心故事批量生成平滑 512×512 深度图，WebGL2 升级为 `96×96` 深度置换网格 + 穿框 DoF 景深虚化 + 实时深度缓冲预览；
  * 实现 `MultiViewSDXLRefiner`（`VAE / 双 CLIP / UNet` 分阶段轮流上卡调度，解决 10.58 GiB GPU OOM），并加装 Concealment 保护门控（`hybrid_waterfall_skull` 通过门控升级至 1024p）。
* **工程修复**：排查并修复了 GLSL ES 3.00 顶点/片元着色器 `int` 默认精度不一致导致的 `Loading...` 卡死问题，以及 `compiler.py` 中 1024p 精修异常跳过深度估计的问题。

### Phase 9：Iteration 3（互斥 Prompt + 范数平衡调度 + Lab 色彩对齐 + POM + 物理/X-Ray 交互）
* **旧方法局限**：
  1. `dial_cabin_owl`、`starry_owl_watch` 中因共用背景词或单一前景过大，导致一侧视角吞噬另一侧；
  2. 多视图等权平均未考虑各视角预测噪声模长差异，且时间步权重全程固定；
  3. IF 核心与 SDXL 桥接层偶有冷暖色调跳变；
  4. 顶点置换网格在大视差下边缘易拉伸，且播放器缺少直接拧动器官与 CV 原理可视化。
* **改进落地**：
  * `director.py` 增加 `audit_prompt_overlap`（Jaccard > 0.48 自动拦截重写）与 `hybrid` 均匀纹理规则；
  * `if_anagrams.py` 增加**引导增量 L2 范数平衡**（`_balance_guidance_deltas`）与**余弦时间步 CFG 调度**；
  * 新增 `color_transfer.py`（纯 NumPy CIE Lab Reinhard 色彩对齐）融入 `compiler.py`；
  * WebGL2 升级 **8 步 POM 视差遮挡射线步进**、**鼠标直接按住拧动转盘/拖拽进度**、**X-Ray 原理网格与 $K\times K$ 混淆矩阵热力图叠层**，以及**摄像头人脸测距触发 Hybrid 远近切换**。
