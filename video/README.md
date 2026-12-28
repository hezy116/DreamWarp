# DreamWarp 演示视频管线（方案 B：程序化录制 + Remotion 合成）

本目录用于生成“科技发布会风格”的 DreamWarp 演示视频：**真实调用 DeepSeek `/api/dream` 录制造梦工坊使用流程**，并把视频中出现的每一个故事同步提交到**学校 Slurm 集群**编译成真正的 2.5D 交互动画，再用 Remotion 做镜头推拉、标注、转场与节奏剪辑。

## 目录结构

```text
video/
├── story_specs.json          # 6 个演示故事（覆盖 4/7/13/22 幕 × 5 大画风 + 自定义画风）
├── generate_storyboards.py   # 通过真实 /api/dream 批量生成 storyboard.json
├── recorder.mjs              # Playwright 自动录制：home 真实调用流程 + 各故事放映厅片段
├── build_video_data.mjs      # 汇总 timeline / storyboard → Remotion generatedData.ts
├── cluster_jobs.py           # 提交 / 轮询 / 拉回学校集群 Slurm 任务
├── auto_pipeline.py          # 无人值守：轮询集群 → 拉回 → 录放映厅 → 生成数据 → 渲染成片
├── remotion/                 # Remotion 合成工程（1920×1080 @ 60fps）
│   ├── src/index.ts · Root.tsx · timeline.ts · Demo.tsx
│   └── src/generatedData.ts  # 自动生成（gitignored）
├── public/recordings/        # 录制产物（gitignored）
└── out/                      # 渲染成片（gitignored）
```

## 故事清单（`story_specs.json`）

| ID | 生成标题 | 风格 | 幕数 | 画幅 | 氛围 |
| --- | --- | --- | --- | --- | --- |
| `dream_whale_library` | 鲸腹里的星图图书馆 | 治愈水彩绘本 | 4（短） | 16:9 | 治愈童话 |
| `dream_inverted_sundial` | 日晷钟楼翻转时 | 纪念碑谷 | 7（短） | 1:1 | 史诗奇幻 |
| `dream_candle_fleet` | 雪山守夜人的铜灯 | 古典写实油画 | 13（长） | 4:3 | 古典诗意 |
| `dream_lantern_bridge` | 纸伞上的鲤鱼旗 | 浮世绘木刻版画 | 13（长） | 16:9 | 悬疑梦境 |
| `dream_bronze_furnace` | 青铜炉开青莲花 | 东方水墨青绿长卷 | 22（史诗） | 3:4 | 古典诗意 |
| `dream_dunhuang_deer` | 月牙泉下莲花铃 | 自定义（敦煌壁画 · 鎏金青绿 · 飞天藻井） | 7（短） | 4:3 | 史诗奇幻 |

> `dream_dunhuang_deer` 的分镜由 `recorder.mjs home` 在录制造梦工坊真实调用时直接捕获，视频里展示的故事与提交集群编译的 `storyboard.json` 为同一份。
> 22 幕长故事若使用 `deepseek-flash` 容易返回空/截断，可临时用 `LLM_MODEL=deepseek-chat python scripts/serve_web.py --port 8004` 生成；`director.py` 的 prompt 重叠校验已排除画风/笔触填充词，并强化了核心双视图主体互斥要求。

## 完整流程

```powershell
# 0) 启动本地服务（读取 .env 的 DeepSeek Key 与学校集群 SSH 配置）
python scripts/serve_web.py --port 8000

# 1) 真实调用 /api/dream 生成全部故事分镜（或单独 --only id --force）
python video/generate_storyboards.py --server http://127.0.0.1:8000

# 2) 录制造梦工坊真实调用流程（会捕获本次真实响应并写入 outputs/stories/<id>/storyboard.json，
#    保证视频里的故事与集群编译出的动画 1:1 一致）
cd video
node recorder.mjs home --story dream_lantern_bridge

# 3) 提交学校集群（CS172 分区；QOS 每用户 2 GPU，自动排队）
cd ..
python video/cluster_jobs.py --submit --seeds 4
python video/cluster_jobs.py --watch

# 4) 录制每个故事的放映厅片段（2.5D 定格 + 剧情星图侧栏）
cd video
node recorder.mjs stories

# 5) 生成 Remotion 数据并渲染成片
node build_video_data.mjs --home-story dream_dunhuang_deer
npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16
```

也可以在第 3 步之后直接一键跑完剩余流程（等待集群期间保持后台运行即可）：

```powershell
python video/auto_pipeline.py --interval 60 --timeout-hours 24 --home-story dream_dunhuang_deer
```

## 成片与实测记录

- 最终成片：`video/out/dreamwarp_demo.mp4`（1920×1080 @ 60fps，H.264 CRF 16，79.95 秒，约 75 MB；目录已 gitignore）。
- 6 个故事全部由真实 `/api/dream` 生成分镜，并已在学校集群 CS172 编译完成、拉回到 `outputs/stories/dream_*` 并注册进 `outputs/index.json`：

| 故事 | 集群任务 | 备注 |
| --- | --- | --- |
| `dream_whale_library`（4 幕） | 1179499，37.6 分钟 | 首个完成 |
| `dream_inverted_sundial`（7 幕） | 1180366 | 重提后 2 小时时限 |
| `dream_dunhuang_deer`（7 幕，自定义画风） | 1180370 | 分镜来自 `recorder.mjs home` 的真实响应 |
| `dream_candle_fleet`（13 幕） | 1180367 | 3.5 小时时限 |
| `dream_lantern_bridge`（13 幕） | 1180368 | 3.5 小时时限 |
| `dream_bronze_furnace`（22 幕） | 1180369 | 5 小时时限，`deepseek-chat` 生成分镜 |

- 实测在 TITAN X Pascal 节点上，4 幕故事（4 seeds、每核 2 个候选算子）约需 36 分钟，因此 `scripts/text_to_dream.py` 的 `_slurm_time_for_stages` 已按幕数放宽为 2 / 2.5 / 3.5 / 5 小时，避免任务被中途杀掉。
- 注意：Windows 下 `npx` 是 `npx.cmd`，`auto_pipeline.py` 已用 `shutil.which` 解析可执行文件。

## 环境要求

- Node.js 18+、`npm install`（本目录 `package.json`：`playwright` + `remotion` + React）
- Microsoft Edge（Playwright 使用 `channel: "msedge"`，无需额外下载浏览器）
- 本地 `scripts/serve_web.py`（真实 DeepSeek Key 在 gitignored `.env`）
- 学校集群 SSH（`.env` 中的 `DREAMWARP_SSH_*` / `DREAMWARP_SLURM_*`，`scripts/text_to_dream.py` 会同步代码并 `sbatch`）

> 注：`.env` 与 `video/public/recordings/`、`video/out/`、`video/node_modules/`、`video/remotion/src/generatedData.ts` 均已加入 `.gitignore`，不会提交密钥或大体积录屏。
