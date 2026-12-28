# DreamWarp 演示视频管线 v3（60fps 真帧录制 + Remotion 合成）

本目录用于生成“科技发布会风格”的 DreamWarp 演示视频：**真实调用 DeepSeek `/api/dream` 录制造梦工坊使用流程**，并以一部 **22 幕分支长片《零点钟楼：逆流时砂与双生真凶》** 为主推，简要展示 **魔镜透视、剧情星图**，再把 **2.5D 定格展演作为主推算子** 重点展示、其余 7 种像素空间算子快速演示，随后用 5 部不同画风的短篇展示风格多样性，最后回到五步技术管线。视频里出现的每一个故事都同步提交到**学校 Slurm 集群**编译成真正的 2.5D 交互动画。

## v3 改动（相对 v2）

- **修复造梦工坊段的卡顿**：旧 `home` 录制中，`glide()` 的每一步都 `await page.mouse.move()`（一次完整协议往返 40–70ms）再 `sleep(18)`，名义 560ms 的滑行被拖成 2 秒以上、光标以约 14Hz 跳着走；同时每字 44ms 的输入让画面每秒只有 12 个左右的新状态。v3 把 `glide()` 改为 **raw CDP `Input.dispatchMouseEvent` 16ms 定时 fire-and-forget**（真实时长、30fps 连续轨迹），输入 `delay: 26`，滑行 260–360ms，生成前流程从 ~28.8s 压到 **~8.5s**；新 `home` 片段 41s / 1,222 帧（~30 唯一帧/秒，全程无卡顿停顿）。
- **总时长压缩到约 1.5 分钟**：成片 168.7s（10,122 帧）→ **91.0s（5,461 帧）**。每站只讲大致功能：开场 3.4s、议程 5.0s、造梦工坊 9.9s + 2.6s + 6.5s、主推长片海报 4.4s、魔镜 8.9s、星图 8.3s、算子 17.9s、万花筒 5×3.2s、管线 4.6s、片尾 3.6s。
- **2.5D 定格展演移入算子板块并作为主推算子**：原“细节 1/4”整段取消，`operators` 段改为 `1.2s 片头（2.5D 金色主推算子徽章 + 7 算子列队）→ 7.0s 2.5D 定格展演（大画面 + 真实景深图扫描线 + 关键说明）→ 7×1.15s 算子快速演示 → 1.7s 8 宫格回顾`。
- **录屏手势与流程同步精简**：`lens` 重录为 10.4s（视频取 8.9s），`map` 重录为 16.0s（视频取 8.3s，只保留 打开星图 → 展开「已探索 5 幕」→ 滚到终章 → 展开预览「未解锁 4 幕」）；`stories` 段每部 3.2s、底部栏改为「标题 + 一句 logline」静态展示。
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

- **最终成片**：`video/out/dreamwarp_demo.mp4` — 1920×1080 @ 60fps CFR，H.264（High）CRF 16，**168.70 秒 / 10,122 帧**，138,996,895 字节（约 139 MB，约 6.59 Mbps），目录已 gitignore。
  - 渲染：`npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16 --gl=angle --concurrency=8 --image-format=jpeg --jpeg-quality=90 --x264-preset=veryfast --pixel-format=yuv420p`（本机 4 核 8 线程实测约 28 分钟；`--gl=angle` + JPEG 帧比默认 swangle/PNG 快约 2.5 倍；若中途出现静态图瞬时 404 直接重跑即可，最终成片已校验）。
- **结构（四站旅程，60fps）**：
  | 时间 | 段落 | 时长 | 内容 |
  | --- | --- | --- | --- |
  | 0.0–5.4s | 开场 | 5.4s | 幻梦空间 DreamWarp · 旋转光环与流光扫过 |
  | 5.4–12.0s | 展示计划 | 6.6s | 四站路线卡片依次点亮：造梦工坊 → 主推长片 → 风格万花筒 → 五步管线 |
  | 12.0–40.8s | 第 1 站 造梦工坊（打字/选规格） | 28.8s | 60fps 真实录制：输入「鸣沙山·九色鹿·月牙泉」→ 选自定义/7 幕/4:3/史诗奇幻 → 填写自定义画风 → 点击生成；镜头随步骤平滑推拉 |
  | 40.8–44.4s | 第 1 站 真实调用 | 3.6s | `POST /api/dream` 卡片（录制时真实等待 89.5s，DeepSeek `deepseek-chat`，视频中加速） |
  | 44.4–52.4s | 第 1 站 结果 | 8.0s | ① 补全的梦境故事《九色鹿与莲花铃》→ ② 故事圣经·分镜剧本 → ③ 逐幕分镜时间线滚动 |
  | 52.4–58.8s | 第 2 站 海报 | 6.4s | 《零点钟楼：逆流时砂与双生真凶》3D 行星环（8 张真实舞台图） |
  | 58.8–66.0s | 细节 1/4 · 2.5D 定格 | 7.2s | 自动影院定格展演 + 合成鼠标绕行视差 + Depth Anything V2 景深图扫描线 |
  | 66.0–82.6s | 细节 2/4 · 魔镜透视 | 16.6s | 分叉一：按住 Shift → 靠近支线 A / B 光点分别在圆形魔镜中窥探真实舞台图 → 松开悬停进入支线 A |
  | 82.6–110.9s | 细节 3/4 · 剧情星图 | 28.3s | 1/3 数字键自动穿行解锁 17/25 幕 → 打开星图：展开「已探索 5 幕」、预览「未解锁 4 幕」支线 B、滚回顶展开「已探索 2/4 幕」、滚到终章四重命运 |
  | 110.9–133.2s | 细节 4/4 · 算子与语义变换 | 22.4s | 7 种算子逐帧对比：内圆转盘 / 明暗反相 / 四宫格交换 / 对角折叠 / 翻转180° / 色相循环 / 同心圆环 + 变换前后语义卡片 + 7 宫格回顾 |
  | 133.2–156.7s | 第 3 站 风格万花筒 | 5×4.7s | 鲸腹里的星图图书馆（水彩）→ 日晷钟楼翻转时（纪念碑谷）→ 九色鹿与莲花铃（自定义敦煌 · 第 1 站实时生成）→ 纸伞上的鲤鱼旗（浮世绘）→ 青铜炉开青莲花（水墨青绿） |
  | 156.7–163.5s | 第 4 站 五步管线 | 6.8s | 五步卡片依次点亮并标注「已展示于 …」 |
  | 163.5–168.7s | 片尾 | 5.2s | 幻梦空间 DreamWarp · 四站回顾 · 链接 |
- **帧节奏自检**（对最终成片逐帧灰度差统计）：`featureHold` 段内最大帧间差 3.7、`lens` 段（含魔镜开合与传送门转场）段内最大 5.1，均无 >6 的跳变；5 个 `story` 段段内最大 3.9–4.9；`story` 段无重复帧长游程（去重后平均 30–40 唯一帧/秒，CFR 重采样后为均匀 1–3 帧保持，无 v1 的 2-3 交替抖动）；`featureHold` 与各短篇开场不再有起始遮罩残影；仅有的 >8 帧间跳变全部来自真实界面/转场事件：段落间硬切（如 hold→lens、map→operators 边界）、模态星图开/合（帧 5023 / 6599）、页面平滑滚动起点、算子槽位切换与 recap 切入。
- **画面规范的修正**：一段发现的录制瑕疵——60fps 片段若从 `hold_hint - 0.05s` 起剪，会带入约 0.1s 的“起始模式选择遮罩”淡出残影；已把 `featureHold` 与所有 `story` 段的裁剪起点改为 `hold_hint + 0.13s`，并让故事段星空背景常驻、仅卡片交叉淡入，消除了段首闪烁与故事间的纯黑帧。
- **集群与云端编译记录**（恒源云 3090 实例仅用于本次 dunhuang 编译，编译拉回后已关机；后续流程继续使用学校 CS172 集群；SSH 密码未写入任何仓库文件）：
  | 故事 | 编译位置 / 任务 | 备注 |
| --- | --- | --- |
| `chronos_clocktower_mystery_22`（22 幕主推长片） | 学校 Slurm 集群 CS172（TITAN X Pascal，约 2h19m） | 25 节点 · 2 分叉 · 4 结局 · 7 种核心算子 |
| `dream_whale_library`（4 幕） | 学校集群 1179499（约 38 分钟） | 水彩 · 16:9 |
| `dream_inverted_sundial`（7 幕） | 学校集群 1180366（约 1h23m） | 纪念碑谷 · 1:1 |
| `dream_dunhuang_deer`（7 幕 · 第 1 站实时生成《九色鹿与莲花铃》） | **恒源云 RTX 3090**（4 seeds，约 4 分钟） | 新分镜重新提交学校集群（1181976）后因 CS172 全部 GPU 被更高优先级分区占用（Slurm 预计 23:56 才启动）而取消，改在云端 3090 用同一 `compile_storyboard.py` 编译并拉回注册 |
| `dream_lantern_bridge`（13 幕） | 学校集群 1180368（约 12 分钟） | 浮世绘 · 16:9 |
| `dream_bronze_furnace`（22 幕） | 学校集群 1180369（约 2h19m） | 水墨青绿 · 3:4 |
| `dream_candle_fleet`（13 幕） | 学校集群 1180367（约 10 分钟） | 备选，未剪入成片 |
| （旧版 dunhuang 分镜） | 学校集群 1180370（约 6 分钟） | 旧版《月牙泉下莲花铃》已被新实时生成的《九色鹿与莲花铃》替换 |