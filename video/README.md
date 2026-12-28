# DreamWarp 演示视频管线 v3（60fps 真帧录制 + Remotion 合成）

本目录用于生成“科技发布会风格”的 DreamWarp 演示视频：**真实调用 DeepSeek `/api/dream` 录制造梦工坊使用流程**，并以一部 **22 幕分支长片《零点钟楼：逆流时砂与双生真凶》** 为主推，简要展示 **魔镜透视、剧情星图**，再把 **2.5D 定格展演作为主推算子** 重点展示、其余 7 种像素空间算子快速演示，随后用 5 部不同画风的短篇展示风格多样性，最后回到五步技术管线。视频里出现的每一个故事都同步提交到**学校 Slurm 集群**编译成真正的 2.5D 交互动画。

## v3 改动（相对 v2）

- **修复造梦工坊段的卡顿**：旧 `home` 录制中，`glide()` 的每一步都 `await page.mouse.move()`（一次完整协议往返 40–70ms）再 `sleep(18)`，名义 560ms 的滑行被拖成 2 秒以上、光标以约 14Hz 跳着走；同时每字 44ms 的输入让画面每秒只有 12 个左右的新状态。v3 把 `glide()` 改为 **raw CDP `Input.dispatchMouseEvent` 16ms 定时 fire-and-forget**（真实时长、30fps 连续轨迹），输入 `delay: 26`，滑行 260–360ms，生成前流程从 ~28.8s 压到 **~8.5s**；新 `home` 片段 41s / 1,222 帧（~30 唯一帧/秒，全程无卡顿停顿）。
- **总时长压缩到 1.5 分钟以内**：成片 168.7s（10,122 帧）→ 91.0s（5,461 帧）→ **86.0s（5,161 帧）**。每站只讲大致功能：开场 3.4s、议程 5.0s、造梦工坊 9.9s + 2.6s + 6.5s、主推长片海报 4.4s、魔镜 8.9s、星图 8.3s、算子 17.9s、万花筒 **5×2.2s（素材 1.6× 快放）**、管线 4.6s、片尾 3.6s。
- **2.5D 定格展演移入算子板块并作为主推算子**：原“细节 1/4”整段取消，`operators` 段改为 `1.2s 片头（2.5D 金色主推算子徽章 + 7 算子列队）→ 7.0s 2.5D 定格展演（大画面 + 真实景深图扫描线 + 关键说明）→ 7×1.15s 算子快速演示 → 1.7s 8 宫格回顾`。
- **录屏手势与流程同步精简**：`lens` 重录为 10.4s（视频取 8.9s），`map` 重录为 16.0s（视频取 8.3s，只保留 打开星图 → 展开「已探索 5 幕」→ 滚到终章 → 展开预览「未解锁 4 幕」）；`stories` 段每部 **2.2s、`make_fast_stories.py` 预重定时 1.6× 快放片段**（2.5D 轻晃更快；Remotion 4.0.551 的 `OffthreadVideo playbackRate` 会在约 83 帧后变黑，故改为烘焙进 mp4v 片段），底部栏改为「标题 + 一句 logline」静态展示。
- **文案与来源标注**：新实时生成的《九色鹿与莲花铃》提交学校 CS172 集群编译（任务 1182273），文案中的编译来源统一为「学校集群 CS172」。

## v2 改动（相对 v1）

- **录制改为 60fps 真帧**：`recorder.mjs` 用 CDP `Page.startScreencast`（JPEG q92，1920×1080）抓帧并去重，记录每帧时间戳 → `video/assemble_clip.py` 用 OpenCV 重采样为 **CFR 60fps MP4**（`public/recordings/*.mp4` + `*.timeline.json` 事件时间轴）。彻底消除 v1 “Playwright 25fps WebM 放进 60fps 时间线”造成的 2-3 上下抖动。
- **平滑手势**：`glide()` 真实鼠标缓动移动、`wheelScrollSmooth()` 5–6px 微步滚轮、合成 rAF 60Hz `pointermove` 做 2.5D 视角轻晃；录制画布内注入光标环/点击涟漪。
- **网页小修**：底部交互提示条（`web/style.css?v=v57`）固定单行、长文本省略号收缩，魔镜长标签不再把画布顶跳。
- **展示结构重排（四站旅程）**：`开场 → 展示计划（议程）→ 第 1 站 造梦工坊（真实调用）→ 第 2 站 主推长片（海报 3D 环 + 2.5D / 魔镜 / 星图 三段细节 + 7 种算子逐帧对比）→ 第 3 站 风格万花筒（5 部短篇）→ 第 4 站 五步管线 → 片尾`。
- **Remotion 重写**：`timeline.ts` 输出四站分段；`Demo.tsx` 全新组件（固定顶部站点徽章 + 四站路线轨 + 底部进度条、绝对定位交叉淡入 `FadeSwap` 的固定几何步骤条、真实舞台图驱动的 7 种算子动画 `inner_circle / luma_invert / quad_swap / transpose / rotate180 / rgb_cycle / concentric_rings`）。

## 目录结构

```text
video/
├── story_specs.json          # 6 个演示故事（4/7/13/22 幕 × 5 大画风 + 自定义敦煌画风）
├── generate_storyboards.py   # 通过真实 /api/dream 批量生成 storyboard.json
├── recorder.mjs              # 60fps CDP 录屏：home / stories / hold / lens / map / feature
├── assemble_clip.py          # 帧包 → CFR 60fps MP4
├── make_fast_stories.py      # 万花筒短篇 → 1.6× 重定时 132 帧快放片段（*_fast.mp4）
├── build_video_data.mjs      # 汇总 timeline / storyboard / manifest → generatedData.ts
├── cluster_jobs.py           # 提交 / 轮询 / 拉回学校集群 Slurm 任务
├── auto_pipeline.py          # 无人值守：轮询集群 → 拉回 → 录放映厅 → 生成数据 → 渲染成片
├── remotion/                 # Remotion 合成工程（1920×1080 @ 60fps）
│   ├── src/index.ts · Root.tsx · timeline.ts · Demo.tsx
│   └── src/generatedData.ts  # 自动生成（gitignored）
├── public/recordings/        # 60fps 录制产物 *.mp4 + *.timeline.json（gitignored）
├── public/assets/            # 构建时从 outputs 复制的舞台图/景深图（gitignored）
└── out/                      # 渲染成片（gitignored）
```

## 故事清单（`story_specs.json`）

| ID | 生成标题 | 风格 | 幕数 | 画幅 | 视频中的角色 |
| --- | --- | --- | --- | --- | --- |
| `chronos_clocktower_mystery_22` | 零点钟楼：逆流时砂与双生真凶 | 古典油画 | 22 | 1:1 | **第 2 站主推长片**（25 节点 · 2 分叉 · 4 结局 · 7 种核心算子） |
| `dream_whale_library` | 鲸腹里的星图图书馆 | 治愈水彩绘本 | 4（短） | 16:9 | 第 3 站万花筒 |
| `dream_inverted_sundial` | 日晷钟楼翻转时 | 纪念碑谷 | 7（短） | 1:1 | 第 3 站万花筒 |
| `dream_dunhuang_deer` | 九色鹿与莲花铃 | 自定义（敦煌壁画 · 鎏金青绿 · 飞天藻井） | 7（中篇） | 4:3 | **第 1 站实时生成** → 第 3 站万花筒 |
| `dream_lantern_bridge` | 纸伞上的鲤鱼旗 | 浮世绘木刻版画 | 13（长） | 16:9 | 第 3 站万花筒 |
| `dream_bronze_furnace` | 青铜炉开青莲花 | 东方水墨青绿长卷 | 22（史诗） | 3:4 | 第 3 站万花筒 |
| `dream_candle_fleet` | 雪山守夜人的铜灯 | 古典写实油画 | 13（长） | 4:3 | 备选（已编译，未剪入） |

> `dream_dunhuang_deer` 的分镜由 `recorder.mjs home` 在录制造梦工坊真实调用时直接捕获，视频里展示的故事与提交集群编译的 `storyboard.json` 为同一份。
> 主推长片的 3 段录制（v3 精简版）：
> - `feature_hold.mp4`：`recorder.mjs hold` — 自动影院播放第 1 幕，2.5D 定格展演 + 合成鼠标绕行视差（约 10s；成片作为“主推算子”取 7.0s）。
> - `feature_lens.mp4`：`recorder.mjs lens` — `?t=5.28` 直达分叉一：按住 Shift 打开魔镜 → 靠近支线 A 光点 → 靠近支线 B 光点 → 松开并悬停 1.2s 进入支线 A（10.4s）。
> - `feature_map.mp4`：`recorder.mjs map` — 先用 1/3 数字键自动穿行（支线 A → 结局三《双生画廊的对峙》，1.2×）解锁全部路线，再打开剧情星图：展开「已探索 5 幕」→ 滚到终章 → 展开预览「未解锁 4 幕」→ 继续展开并关闭（16.0s；成片取前 8.3s）。

## 完整流程

```powershell
# 0) 启动本地服务（读取 .env 的 DeepSeek Key 与学校集群 SSH 配置）
python scripts/serve_web.py --port 8000

# 1) 录制造梦工坊真实调用流程（捕获真实 /api/dream 响应并写入 outputs/stories/<id>/storyboard.json）
cd video
node recorder.mjs home --story dream_dunhuang_deer

# 2) 把这份新分镜提交学校集群，轮询并拉回（完成后再录它的放映厅片段）
cd ..
python video/cluster_jobs.py --submit --seeds 4 --ids dream_dunhuang_deer
python video/cluster_jobs.py --poll
#    若 CS172 分区长时间排队，可在任意单卡 24GB GPU 机器上用同一管线编译：
#    （同步 dreamwarp/*.py、scripts/compile_storyboard.py 与 storyboard.json，
#     模型目录 ~/models 下放 t5-xxl / if-i-xl / if-ii-m / swin2sr-x4 / sdxl-inpaint /
#     depth-anything-v2-small / siglip-base-384，然后：）
#    HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python scripts/compile_storyboard.py \
#        --storyboard outputs/stories/dream_dunhuang_deer/storyboard.json --if-seeds 101 202 303 404

# 2b) 拉回后补录第 1 站实时生成故事的 2.5D 定格短篇（新编译的舞台图）
node recorder.mjs stories --ids dream_dunhuang_deer

# 3) 录制 60fps 片段
cd video
node recorder.mjs hold                 # 主推长片 2.5D 定格（算子段主推）
node recorder.mjs lens                 # 主推长片 魔镜透视
node recorder.mjs map                  # 主推长片 剧情星图（含自动穿行）
node recorder.mjs stories              # 6 部故事的 2.5D 定格轻晃（万花筒用前 5 部）
python make_fast_stories.py            # 万花筒 5 部 → 1.6× 快放片段（2.2s/部）

# 4) 生成 Remotion 数据并渲染成片
node build_video_data.mjs --home-story dream_dunhuang_deer
npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16 \
  --gl=angle --concurrency=8 --image-format=jpeg --jpeg-quality=90 --x264-preset=veryfast --pixel-format=yuv420p
```

也可以一键等待集群并跑完剩余流程：

```powershell
python video/auto_pipeline.py --interval 60 --timeout-hours 24 --home-story dream_dunhuang_deer
```

## 环境要求

- Node.js 18+、`npm install`（本目录 `package.json`：`playwright` + `remotion` + React）
- Python + OpenCV（`cv2`，`assemble_clip.py` 编码 CFR 60fps MP4）
- Microsoft Edge（Playwright 使用 `channel: "msedge"`，无需额外下载浏览器）
- 本地 `scripts/serve_web.py`（真实 DeepSeek Key 在 gitignored `.env`）
- 学校集群 SSH（`.env` 中的 `DREAMWARP_SSH_*` / `DREAMWARP_SLURM_*`，`scripts/text_to_dream.py` 会同步代码并 `sbatch`）

> 注：`.env` 与 `video/public/recordings/`、`video/public/assets/`、`video/out/`、`video/node_modules/`、`video/remotion/src/generatedData.ts` 均已加入 `.gitignore`，不会提交密钥或大体积录屏。

## 成片与实测记录（v3）

- **最终成片**：`video/out/dreamwarp_demo.mp4` — 1920×1080 @ 60fps CFR，H.264（High）CRF 16，**86.02 秒 / 5,161 帧**，85,454,944 字节（约 85.5 MB，约 7.95 Mbps），目录已 gitignore；旧版 v2 成片（168.70s / 10,122 帧 / 139 MB，即 2:48 版本）已归档到 `video/out/archive/dreamwarp_demo_v2_168s.mp4`，91s 版备份于任务临时目录（`out/` 顶层只保留当前成片）。
  - 渲染：`npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16 --gl=angle --concurrency=8 --image-format=jpeg --jpeg-quality=90 --x264-preset=veryfast --pixel-format=yuv420p`（本机 4 核 8 线程实测约 13 分钟）。
- **结构（四站旅程，60fps）**：
  | 时间 | 段落 | 时长 | 内容 |
  | --- | --- | --- | --- |
  | 0.0–3.4s | 开场 | 3.4s | 幻梦空间 DreamWarp · 旋转光环与流光扫过 |
  | 3.4–8.4s | 展示计划 | 5.0s | 四站路线卡片快速依次点亮：造梦工坊 → 主推长片 → 风格万花筒 → 五步管线 |
  | 8.4–18.3s | 第 1 站 造梦工坊（写开头/选规格） | 9.9s | 重录的顺滑 60fps 流程：8.5 秒完成 输入开头 → 选 自定义 / 7 幕 / 4:3 / 史诗奇幻 → 填写自定义画风 → 点击生成；镜头随 4 步平滑推拉 |
  | 18.3–20.9s | 第 1 站 真实调用 | 2.6s | `POST /api/dream` 卡片（录制时真实等待 24.3s，DeepSeek `deepseek-chat`，视频中加速） |
  | 20.9–27.3s | 第 1 站 结果 | 6.5s | ① 补全的梦境故事《九色鹿与莲花铃》→ ② 故事圣经·分镜剧本 → ③ 逐幕分镜与「提交故事板 GPU 生成」按钮 |
  | 27.3–31.7s | 第 2 站 海报 | 4.4s | 《零点钟楼：逆流时砂与双生真凶》3D 行星环（8 张真实舞台图） |
  | 31.7–40.6s | 第 2 站 · 交互一 魔镜透视 | 8.9s | 分叉一：按住 Shift → 靠近支线 A / B 光点分别在圆形魔镜中窥探真实舞台图 → 松开悬停进入支线 A |
  | 40.6–48.9s | 第 2 站 · 交互二 剧情星图 | 8.3s | 打开星图（自动定位当前章节）→ 展开「已探索 5 幕」→ 滚到终章四重命运 → 展开预览「未解锁 4 幕」支线 B |
  | 48.9–66.8s | 第 2 站 · 主推算子：2.5D 定格展演 × 7 种算子 | 17.9s | 1.2s 片头（2.5D 金色主推算子徽章 + 7 算子列队）→ **7.0s 2.5D 定格展演**（大画面 + 真实 Depth Anything V2 景深图扫描线 + 4 条说明）→ **7×1.15s 算子快速演示**（内圆转盘 / 明暗反相 / 四宫格交换 / 对角折叠 / 翻转180° / 色相循环 / 同心圆环）→ 1.7s 8 宫格回顾 |
  | 66.8–77.8s | 第 3 站 风格万花筒 | 5×2.2s | 鲸腹里的星图图书馆（水彩）→ 日晷钟楼翻转时（纪念碑谷）→ 九色鹿与莲花铃（自定义敦煌 · 第 1 站实时生成 · 学校集群编译）→ 纸伞上的鲤鱼旗（浮世绘）→ 青铜炉开青莲花（水墨青绿）；**素材 1.6× 快放**，底部栏为「标题 + 一句 logline」 |
  | 77.8–82.4s | 第 4 站 五步管线 | 4.6s | 五步卡片依次点亮并标注「已展示于 …」 |
  | 82.4–86.0s | 片尾 | 3.6s | 幻梦空间 DreamWarp · 四站回顾 · 链接 |
- **流畅度与帧节奏自检**（对最终成片逐帧灰度差统计）：
  - 造梦工坊卡顿修复：旧 `home` 片段（v2）在打字/选规格阶段只有约 12–19 个唯一帧/秒；v3 重录片段 40.9s / 1,222 帧（≈30 唯一帧/秒），`home` 录像中的滑行由 raw CDP 16ms 步进驱动。成片 `homeTyping` 段 60.0 帧/秒全部有变化、段内最大帧间差 5.2（无 >8 跳变），`homeLoading` 最大 3.1，`homeResult` 仅有的 >8 跳变来自真实结果页出现（帧 1273–1297）与页面平滑滚动（帧 1365–1376、1530 起、1640 段落边界）。
  - `featureLens` 段内最大 7.9（无 >8 跳变）；`featureMap` 唯一 >8 跳变是星图模态打开（帧 2493）；`operators` 的 >8 跳变来自算子快速演示的槽位切换（帧 3562 / 3631 / 3709–3710）、`rotate180` 本身的全幅快速旋转（帧 3751–3757，最大 25.3）与快速演示→回顾切入（帧 3907）；片头→2.5D 段（帧 3004）与 2.5D→快速演示（帧 3424）经淡入淡出均无 >8 跳变，2.5D 段（帧 3004–3424）画面亮度全程稳定在 43.6–48.2、无变黑；其余段落（intro / agenda / poster / stories / pipeline / outro）均无 >8 异常跳变（poster 背景交叉淡入帧 1706 最大 9.8）。
  - 5 个 `story` 段（每部 2.2s / 1.6× 快放，132 帧）段内最大帧间差 5.1–6.5（无 >8 跳变，全段 60 帧/秒有变化），故事间星空背景连续（段落边界帧平均亮度 14.3–14.4，无黑帧）；stories→pipeline 边界差 5.0。
- **万花筒加速修复记录**：先尝试 Remotion `OffthreadVideo playbackRate={1.6}` + 2.2s 时长，渲染后发现每部在本地第 84 帧（≈132/1.6）起画面变黑（`durationInFrames/rate` 截断）。改为 `video/make_fast_stories.py` 预重定时：从 `hold_hint+0.13s` 起取 216 帧源画面按 1.6× 重采样成 132 帧 2.2s 的 `story_<id>_fast.mp4`（mp4v），`build_video_data.mjs` 自动采用（`fast: true`）；重抽 4020/4094/4128/4335/4530 帧确认全程有画面后再渲染，最终 5 个 story 段逐帧校验通过。
- **渲染修复记录**：首次 v3 渲染发现 2.5D 主推片段在 `OperatorScene` 内部 72 帧处才挂载 `OffthreadVideo`，其帧计数相对外层 `Sequence` 起点，导致视频从 3.38s 而非 2.18s 开始读、并在最后 1.2s（帧 3352–3424）读到源尾而变黑；已把 2.5D 展演包进嵌套 `<Sequence from={leadStart}>` 重新对齐 `trimBefore`，重抽 3010/3352/3418 帧确认画面正常后重渲染（首版 87,450,878 字节被覆盖，最终版 88,810,533 字节）。
- **集群编译记录**（后续流程全部使用学校 Slurm 集群 CS172；恒源云 3090 实例已关机仅用于 v2 的旧 dunhuang 编译；SSH 密码未写入任何仓库文件）：
  | 故事 | 编译位置 / 任务 | 备注 |
  | --- | --- | --- |
  | `chronos_clocktower_mystery_22`（22 幕主推长片） | 学校 Slurm 集群 CS172（TITAN X Pascal，约 2h19m） | 25 节点 · 2 分叉 · 4 结局 · 7 种核心算子 |
  | `dream_whale_library`（4 幕） | 学校集群 1179499（约 38 分钟） | 水彩 · 16:9 |
  | `dream_inverted_sundial`（7 幕） | 学校集群 1180366（约 1h23m） | 纪念碑谷 · 1:1 |
  | `dream_dunhuang_deer`（7 幕 · v3 第 1 站实时生成《九色鹿与莲花铃》） | **学校集群 1182273（约 5.5 分钟）** | 2026-12-29 00:55 启动、01:01 COMPLETED；新分镜（`rotate180` + `luma_invert` 两个 core，4:3）由 `recorder.mjs home` 现场捕获后直接 `cluster_jobs.py --submit --seeds 4` 提交并拉回，CLIP 分数 23.0–26.6；`verify_phase2` 全部通过 |
  | `dream_lantern_bridge`（13 幕） | 学校集群 1180368（约 12 分钟） | 浮世绘 · 16:9 |
  | `dream_bronze_furnace`（22 幕） | 学校集群 1180369（约 2h19m） | 水墨青绿 · 3:4 |
  | `dream_candle_fleet`（13 幕） | 学校集群 1180367（约 10 分钟） | 备选，未剪入成片 |
  | （旧版 dunhuang 分镜） | 学校集群 1180370（约 6 分钟） | 旧版《月牙泉下莲花铃》已被替换 |
- **v2 历史记录**：成片 168.70 秒 / 10,122 帧 / 138,996,895 字节（约 139 MB，6.59 Mbps）；四站结构含单独“细节 1/4 2.5D 定格展演”段、万花筒每部 4.7s、旧 dunhuang 编译于恒源云 RTX 3090（约 4 分钟，实例已关机）。
