# DreamWarp 演示视频管线 v2（60fps 真帧录制 + Remotion 合成）

本目录用于生成“科技发布会风格”的 DreamWarp 演示视频：**真实调用 DeepSeek `/api/dream` 录制造梦工坊使用流程**，并以一部 **22 幕分支长片《零点钟楼：逆流时砂与双生真凶》** 为主推，逐项细看 **2.5D 定格展演、魔镜透视、剧情星图、算子与语义变换**，再用 5 部不同画风的短篇展示风格多样性，最后回到五步技术管线。视频里出现的每一个故事都同步提交到**学校 Slurm 集群**编译成真正的 2.5D 交互动画。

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
| `dream_dunhuang_deer` | 月牙泉下莲花铃 | 自定义（敦煌壁画 · 鎏金青绿 · 飞天藻井） | 7（短） | 4:3 | **第 1 站实时生成** → 第 3 站万花筒 |
| `dream_lantern_bridge` | 纸伞上的鲤鱼旗 | 浮世绘木刻版画 | 13（长） | 16:9 | 第 3 站万花筒 |
| `dream_bronze_furnace` | 青铜炉开青莲花 | 东方水墨青绿长卷 | 22（史诗） | 3:4 | 第 3 站万花筒 |
| `dream_candle_fleet` | 雪山守夜人的铜灯 | 古典写实油画 | 13（长） | 4:3 | 备选（已编译，未剪入） |

> `dream_dunhuang_deer` 的分镜由 `recorder.mjs home` 在录制造梦工坊真实调用时直接捕获，视频里展示的故事与提交集群编译的 `storyboard.json` 为同一份。
> 主推长片的 3 段细节录制：
> - `feature_hold.mp4`：`recorder.mjs hold` — 自动影院播放第 1 幕，2.5D 定格展演 + 合成鼠标绕行视差（7.6s）。
> - `feature_lens.mp4`：`recorder.mjs lens` — `?t=5.28` 直达分叉一：按住 Shift 打开魔镜 → 靠近支线 A 光点 → 靠近支线 B 光点 → 松开并悬停 1.2s 进入支线 A。
> - `feature_map.mp4`：`recorder.mjs map` — 先用 1/3 数字键自动穿行（支线 A → 结局三《双生画廊的对峙》，1.2×）解锁全部路线，再打开剧情星图：纵向滚动、点击 `⋯ ×N` 折叠章节展开（已探索 / 未解锁）、关闭。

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

# 3) 录制 60fps 片段
cd video
node recorder.mjs hold                 # 主推长片 2.5D 定格
node recorder.mjs lens                 # 主推长片 魔镜透视
node recorder.mjs map                  # 主推长片 剧情星图（含自动穿行）
node recorder.mjs stories              # 6 部故事的 2.5D 定格轻晃（万花筒用前 5 部）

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

## 成片与实测记录（v2）

- 最终成片：`video/out/dreamwarp_demo.mp4`（见下方“v2 渲染记录”）。
- 主推长片 `chronos_clocktower_mystery_22` 集群任务 1180369（22 幕，约 2 小时 19 分钟，TITAN X Pascal）。
- 其余故事任务：1179499 whale（约 38 分钟）、1180366 inverted（约 1 小时 23 分钟）、1180368 lantern（约 12 分钟）、1180370 dunhuang（约 6 分钟）、1180367 candle（约 10 分钟）。
- 实测在 TITAN X Pascal 节点上，4 幕故事（4 seeds、每核 2 个候选算子）约需 36 分钟，因此 `scripts/text_to_dream.py` 的 `_slurm_time_for_stages` 已按幕数放宽为 2 / 2.5 / 3.5 / 5 小时，避免任务被中途杀掉。
- 注意：Windows 下 `npx` 是 `npx.cmd`，`auto_pipeline.py` 已用 `shutil.which` 解析可执行文件。
