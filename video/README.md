# DreamWarp 演示视频管线（v4 长片 · v5 60fps 深色短片）


## v5 · 《镜钟迷宫》60fps 深色短片（2026-12-30，当前展示成片）

> **成片**：`video/out/dreamwarp-demo-v5-60fps.mp4`（**2026-12-30 03:30 复审修订版**，74,410,141 字节 ≈ 74.4 MB，gitignored）+ 封面 `video/out/dreamwarp-demo-v5-60fps.jpg`（28.6s）。
> **规格**：1920×1080 @ **60 fps** CFR，**75.72 秒 / 4,543 帧**；H.264 High（libx264 `veryfast` CRF 16，maxrate 20M，视频约 7.7 Mbps）；AAC 48 kHz 立体声；整体响度 **−16.6 LUFS**、真峰值 **−4.1 dBTP**、LRA 19.2。
> **结构**：片头卡 1.8s（DREAMWARP · 幻梦空间 / 《镜钟迷宫》· 从一句话到交互放映）→ 造梦工坊 22.5s（输入开头 6s →《镜钟迷宫》生成记录 6s → 浏览分镜与三条结局 6s → 查看后台任务 4.5s）→ 2.5D 景深 3s → Shift 魔镜预览 5s → 《镜钟迷宫》完整放映 · 已编译版本 41.02s → 片尾卡 2.4s。全部为 60fps 逐帧录制后 1:1 剪辑，无快放；运镜在每个工坊/交互段落对当前操作区域做 1.23–1.36× 平滑推近（第 3 镜镜头目标 `(0.60, 0.54, 1.25)` 跟随右侧分镜栏）。

### 相对上一版深色 30fps 版（`video/out/mirror-dark-mainland-hq.mp4`，2026-12-30 02:06）修复了什么
1. **配音（替换为普通话神经语音包）**：旧版依次使用 Piper `zh_CN-huayan-medium` 与临时生成的「Sound」语音，听感生硬、带有不自然口音。v5 使用 Microsoft Edge TTS 神经语音（`edge-tts`），成片选用 `zh-CN-YunyangNeural`（普通话新闻播音男声，沉稳自然）。`video/out/make-narration.py` 负责逐句合成、裁静音、按画面节奏摆放并峰值归一；`video/out/voice-candidates/` 另备三套可直接替换的完整母带（`YunjianNeural` 宣传片男声 / `YunxiNeural` 年轻男声 / `XiaoxiaoNeural` 温暖女声，均为 `narration-v5.wav`，同为 75.72s 时间线）。
2. **解说逻辑（与画面逐段对应）**：
   | 时间（含 1.8s 片头） | 画面 | 解说 |
   | --- | --- | --- |
   | 2.25–7.71s | 输入故事开头 | 在造梦工坊写下《镜钟迷宫》的开头：守钟人转动迷宫钟，白昼书房翻成星海。 |
   | 8.00–12.94s | 生成记录 | 大模型把它补全成故事，拆成分镜，还设计了三条不同的结局。 |
   | 14.00–19.47s | 浏览分镜与三条结局 | 沿着分镜往下看，每一幕的剧情、字幕和转场，还有三条结局，都已经写好。 |
   | 19.80–23.86s | 查看后台任务 | 点击提交，后台就会按分镜为每一幕生成画面。 |
   | 24.35–27.56s | 2.5D 定格 | 定格时移动鼠标，前景和背景立刻错开。 |
   | 27.60–33.14s | 魔镜预览 → 接完整放映 | 按住 Shift 打开魔镜，预览另一条支线。现在，让故事自己往下走。 |
   32.3–73.3s 的完整放映段不再压解说，只保留轻音效与钟摆滴答，让观众专心看故事。
3. **卡顿修复（30fps → 60fps 逐帧重录）**：旧版整片 30fps，在 60Hz 屏幕上缩放/滚动/转场时有明显抖动；且原始工坊录屏（`home_mirror_clock_labyrinth_demo.mp4`）按真实时间抓屏，60fps 下 91% 是重复帧。v5 全部改为虚拟时钟逐帧步进：
   - `video/recorder.mjs cinema --id mirror_clock_labyrinth --dark --capture-fps 60`：驱动播放器时钟逐帧前进 1/60s 再截图，输出 `video/public/recordings/dark_mirror_clock_labyrinth_cinema_60fps.mp4`（41.32s / 2,479 帧；成片取 0–41.02s，该区间无重复帧）。`--capture-fps` 为新增参数（默认 30）。
   - `video/out/record-workshop-dark-60.mjs` 与 `record-interaction-dark-60.mjs`：Playwright `page.clock.runFor(1000/60)` 步进 + CDP `Page.captureScreenshot`，分别输出 `video/out/workshop-dark-60.mp4`（1,350 帧 / 22.5s）与 `interaction-dark-60.mp4`（480 帧 / 8s）。
   - 旧 30fps 源片段已备份在 `video/out/archive/dark30/`。
4. **科技感片头/片尾与声音设计**：`video/out/build-v5-60.py` 统一渲染 — 片头/片尾卡为 1920×1080 深空渐变 + 青蓝光晕 + 星点微闪 + 扫光带 + Bahnschrift 技术字体；场景间保留深色 UI 录制 + 顶部青色细线字幕条 + 推近运镜。`video/out/make-effects-v5.py` 生成与新时间线对齐的音效床（键入/点击 tick；7.8s / 24.25s / 27.22s / 32.22s 及影院 7 个转场时刻的 airy sweep；38.5s 起每 1.2s 一次的柔和钟摆 tick），`video/out/mix-v5.py` 用两段 `loudnorm`（语音 I=−16 → 总混音 I=−13.5 / TP=−1.2）混音。
5. **诚实标注**：造梦工坊段是对已保存的真实生成记录（含真实 `/api/dream` 响应与 GPU 提交）的逐帧回放；完整放映段采用已编译的 `mirror_clock_labyrinth` 版本，片内字幕标注「已编译版本」，介绍页视频下方脚注同步说明。旧分镜任务 1183840 已于 2026-12-29 22:09 取消。新候选任务见 `video/out/classic-shortlist-jobs.json`，由 `video/out/watch-classic-preview.py` 自动轮询和拉取；三部经典故事生成后要按实际分支路线实测 ≤30s，再制作最终片段。

### 严格观众视角复审修订（2026-12-30 03:30）
6. **后台任务段不再露出报错**：旧录屏的轮询状态显示「查询 Job #1183840 状态失败：HTTP 404」——mock 路由 `'**/api/job*'` 中的 `*` 不跨 `/`，匹配不到页面实际请求的 `/api/job/1183840?story_id=…`。`record-workshop-dark-60.mjs` 改为谓词路由 `u => u.pathname.startsWith('/api/job/')`，返回与 `serve_web.py` 相同结构 `{ok, job_id, state:'PENDING', pulled:false, manifest}`，画面显示「🚀 GPU Job #1183840 · 状态：PENDING」。
7. **分镜与三条结局真正入镜**：分镜时间线是内层滚动框（`home.css`：`.storyboard-timeline { max-height:560px; overflow-y:auto }`），旧录屏只滚页面窗口，SEG 05–07 与三张结局卡从未出现，标题和解说却写着“三条结局”。新录制在 12.0–13.5s 把页面滚到分镜栏（约 1460px），13.5–17.5s 用 smoothstep 平滑滚完时间线内部（SEG 01–07 → 归还时间 / 留在书库 / 驶入星海），最后 0.5s 停在结局卡上；第 3 镜镜头目标改为 `(0.60, 0.54, 1.25)` 跟随右侧分镜栏；第 4 镜 `scrollIntoView` 后顶部仍保留三张结局卡。CDP 截图加 `optimizeForSpeed: true`，整段重录耗时 3m52s。
8. **解说第 3 句与画面对齐**：改为「沿着分镜往下看，每一幕的剧情、字幕和转场，还有三条结局，都已经写好。」（语速 +11%，实测 14.00–19.47s，与第 4 句间隔 0.33s），画面里的分镜卡正好展示剧情（action beat）、字幕节拍和转场徽标，结尾落在三张结局卡；四套候选音色母带全部按新词重生成。
9. **细节一致性**：预览目录的 `home.html` 样例区入口「亮点与 54 部展品」同步为「60 部展品」（与仓库、介绍页一致，也是画面里最后一次出现的数字）；片尾小字由「《镜钟迷宫》现场生成 · …」改为「从一句话到交互放映 · 像素空间变换 · 2.5D 景深 · 多结局互动」，不再与「已编译版本」放映的标注冲突；主 `README.md` 三处「54 部展品」更新为 60。
10. **备份**：旧工坊片段 `video/out/archive/workshop-dark-60-before-404fix.mp4`，旧成片 `video/out/archive/dreamwarp-demo-v5-60fps-before-404fix.mp4`。

### 客观验收（`python video/out/verify-v5.py video/out/dreamwarp-demo-v5-60fps.mp4`，复审修订版实测）
- 视频：H.264 1920×1080 @ 60fps，4,543 帧 / 75.72s，7.7 Mbps；全片无亮度 <5 的暗帧（最低 5.0）；平均帧间差 1.20。仅有重复帧出现在片头淡入/片尾字卡（星点微闪与淡出，属静态设计），实际录制段落无冻结、无丢帧式跳变；动效 2s 窗口均值为 0.16–4.56（最高在 14–16s 分镜滚动段），分布连续。
- 音频：AAC 48 kHz 双声道，−16.6 LUFS，真峰值 −4.1 dBTP，LRA 19.2，无削波（解码峰值 0.623）；语音 6 句分别落在 2.2–7.7 / 8.0–12.9 / 14.0–19.4 / 19.8–23.8 / 24.3–27.5 / 27.6–33.1s，与画面对应；影院段 7 次转场 sweep 落在 35.2 / 39.8 / 45.7 / 50.5 / 55.4 / 61.0 / 66.2s。
- 成片字节数：74,410,141（≈74.4 MB），封面 `video/out/dreamwarp-demo-v5-60fps.jpg` 取自 28.6s。
- 网页：介绍页（`web/cinema_gallery.html`）在 1440px 深/浅主题与 390px 移动端零报错、无横向溢出；视频组件在本地预览页（`http://127.0.0.1:8769/web/cinema_gallery.html#project-demo`，`video/out/mirror-preview-web`）元数据为 1920×1080 / 75.72s，交互展台（扩散揭示、评分矩阵、算子、2.5D、画幅、讲解模式）全部可切换。

### 复现命令（仓库根目录）
```powershell
python scripts/serve_web.py --port 8000        # 供 recorder.mjs 使用（index.html + outputs）
python video/out/record-workshop-dark-60.mjs   # 依赖 8769 预览服务上的 web/home.html
node video/recorder.mjs cinema --id mirror_clock_labyrinth --dark --capture-fps 60
python video/out/record-interaction-dark-60.mjs
python video/out/build-v5-60.py video/out/mirror-v5-1080p60-video.mp4
python video/out/make-effects-v5.py
# 生成语音（需 edge-tts；本机装在 job tmp 的 tts/ 目录，PYTHONPATH 指向它）
python video/out/make-narration.py zh-CN-YunyangNeural video/out/voice-candidates/YunyangNeural/narration-v5.wav 1.8 75.72
python video/out/mix-v5.py video/out/mirror-v5-1080p60-video.mp4 video/out/voice-candidates/YunyangNeural/narration-v5.wav video/out/mirror-effects-v5.wav video/out/dreamwarp-demo-v5-60fps.mp4
python video/out/verify-v5.py video/out/dreamwarp-demo-v5-60fps.mp4
```
- 更换配音：把上面 `mix-v5.py` 里的语音换为 `video/out/voice-candidates/<另一音色>/narration-v5.wav` 重新混音即可（视频流直接 copy，数秒完成）。
- 同步本地预览页：`python video/out/update-preview-web.py dreamwarp-demo-v5-60fps.mp4`（把仓库 `web/cinema_gallery.html` 复制到 `video/out/mirror-preview-web/web/` 并启用 `#project-demo` 视频）。

## 下一版录制与网页接入

- v4 及之前的录制默认启用象牙纸浅色主题；v5 展示短片按「深色主题 + 科技感」要求，用 `--dark`（`recorder.mjs` / 两个 `record-*-dark-60.mjs`）在打开网页前写入 `dreamwarp_color_mode=dark`。
- 工坊录制的 `home --story <id> --submit` 会真实点击「提交集群 GPU 生成」，核对提交的故事板和工坊的实时响应，并保存响应和任务编号到 `public/recordings/`。后续放映素材应从该任务的产物录制。
- 项目介绍页的第一个内容区可嵌入成片。用 `python scripts/build_gh_pages.py --demo-video <成片路径.mp4>` 构建预览，或把发布版放在 `web/assets/dreamwarp-demo.mp4` 后按常规命令构建。没有成片时，页面隐藏播放器。
- 《镜钟迷宫》首版的实录分镜包含 7 幕主线和「归还时间、留在书库、驶入星海」三条结局。录制并提交用 `node video/recorder.mjs home --story mirror_clock_labyrinth_demo --submit --gpu-seeds 2`，完成后用 `python video/auto_pipeline.py --short-story mirror_clock_labyrinth_demo` 拉回本任务、录制放映并构建最终网页。
- 排队时可录制入库版做预览：`node video/recorder.mjs short --id mirror_clock_labyrinth`。合成时传 `python video/render_short_demo.py --preview-playback mirror_clock_labyrinth --out video/out/mirror-clock-preview.mp4`，构建网页时加 `--demo-preview`。视频和网页都会标明使用已编译样片。正式成片需对应实录提交的 manifest。

本目录用于生成 DreamWarp 演示视频：**放慢节奏，只完整呈现“一个故事的生成过程 + 完整播放与互动流程”**——真实调用 DeepSeek `/api/dream` 录制造梦工坊，再以 22 幕分支长片 **《零点钟楼：逆流时砂与双生真凶》** 为主推，依次展示 **2.5D 定格展演 → 魔镜透视 × 分叉选择 → 终章分叉 × 四重命运 → 剧情星图**。v4 成片 **93.28 秒 / 5,597 帧 @ 60fps**，全部使用 1× 真实录制素材（不加速、不预重定时）。

> **v4 调整（按最新反馈）**：删去开头的“四站旅程”议程；取消算子展示、画风万花筒与五步管线板块；不再使用 `1.6×` 快放短篇，录制手势与段落时长整体放慢。旧视频里的 7 种算子舞台图素材并入原版项目介绍页 `web/cinema_gallery.html` 的算子章节（新增「《零点钟楼》七幕核心算子 · 真实舞台图」点击重播），该页仅做小步微调：章节按汇报顺序重排、新增讲解模式与键盘翻节；主页 `web/home.html` 未改动。

## v4 改动（相对 v3.5）

- **取消的板块**：开头的“四站旅程”议程（`AgendaScene`）、算子展示、风格万花筒、五步管线全部移除；`Demo.tsx` 只保留开场、造梦工坊（写开头/真实调用/结果）与交互放映厅（海报 / 2.5D 定格 / 魔镜×分叉 / 终章分叉×结局 / 剧情星图）与片尾。
- **放慢节奏**：不再使用 v3 的“生成前 8.5s 快剪”与 v3.5 的 `make_fast_stories.py` 1.6× 预重定时快放。`recorder.mjs` 恢复舒适节奏：输入 `delay: 44ms`、光标滑行 420–520ms、选规格每项停留 360ms、生成后等待真实结果、结果页缓慢滚动与悬停。各段直接取 1× 素材（只剪掉等待头尾）：开场 3.6s → 造梦工坊 打字 14.6s + 等待 3.2s + 结果 8.0s → 海报 4.8s → 2.5D 定格 7.6s → 魔镜×分叉 15.3s → 终章分叉×结局 16.9s → 剧情星图 15.5s → 片尾 3.8s。
- **重录造梦工坊（真实 `/api/dream`）**：现场生成新分镜 **《月牙泉下莲铃归》**（敦煌壁画 · 鎏金青绿 · 飞天藻井，7 幕 · 4:3 · 史诗奇幻，`deepseek-chat` Pass 1 `6.9s` + Pass 2 `11.5s`，一次通过）；录屏 47.8s 原始素材（`home_dream_dunhuang_deer.mp4`，1,461 捕获帧 → 2,888 CFR 帧），响应存于 gitignored `public/recordings/home_dream_dunhuang_deer.response.json`。因 CS172 分区当时满载（提交 1183283 后预计 21:09 才启动，已 `scancel`，记录于 `cluster_jobs.json` 状态 `CANCELLED`），该新分镜未编译；`outputs/stories/dream_dunhuang_deer/` 仍保留 v3 已编译的《九色鹿与莲花铃》，录屏后已从备份原样恢复并通过 `verify_phase2.py`。
- **重录魔镜×分叉（`feature_lens`，17.25s）**：按住 Shift → 魔镜靠近分叉一支线 A / 支线 B → 松开 → 悬停光点 1.15s 进入支线 A → 进入支线 A 场景并合成鼠标轻晃 2.5D（17.3s 素材，成片取 15.3s）。
- **新增终章分叉×结局录制（`feature_ending`，18.72s，`recorder.mjs ending`）**：`driveToFinalFork()` 以 1.2× 自动穿行进终章（第一次分叉按键 1 走支线 A 解锁结局三），随后真实操作：按住 Shift 用魔镜依次预览结局一 / 二 / 三 → 悬停结局三（线索「双生印记」）→ 自动切入 `depth_peel` 过渡 → 在 `#glCanvas` 用 raw CDP 左键从 28% 拖到 72% 完成 2.5D 景深剥离 → `#endingStoryPanel` 结局回响面板出现（成片取 16.9s）。
- **保留复用**：`feature_hold.mp4`（2.5D 定格展演 10.4s，取 7.6s）与 `feature_map.mp4`（剧情星图完整巡览 16.0s，取 15.5s）。
- **素材迁往网页**：旧视频里的 7 种算子舞台图素材并入原版 `web/cinema_gallery.html` 的算子章节（新增 `#videoOps`「《零点钟楼》七幕核心算子 · 真实舞台图」，7 组 chronos 真实舞台图 A→B，点击 tab 重播 2.4s 变换）；画风展示继续由原版五重帷幕（第 V 章）承载；原版页面仅做小步微调（章节按汇报顺序重排为 工坊 → 2.5D → 剧情树 → 算子 → 美学 → 片库；新增「🎤 讲解模式」与方向键翻节；展品计数 60）。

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
├── recorder.mjs              # 60fps CDP 录屏：home / hold / lens / ending / feature / map / stories
├── assemble_clip.py          # 帧包 → CFR 60fps MP4
├── make_fast_stories.py      # v3.5 遗留：万花筒短篇 1.6× 重定时快放片段（v4 已不再使用）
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

# 2) （可选）把新分镜提交学校集群编译。注意：home 录制会把真实响应写回 outputs/stories/dream_dunhuang_deer/storyboard.json；
#    若集群繁忙不编译新分镜，需按 v4 记录恢复已编译的 v3 分镜，避免线上展品与本地分镜不一致。
cd ..
python video/cluster_jobs.py --submit --seeds 4 --ids dream_dunhuang_deer
python video/cluster_jobs.py --poll
#    若 CS172 分区长时间排队，可在任意单卡 24GB GPU 机器上用同一管线编译：
#    （同步 dreamwarp/*.py、scripts/compile_storyboard.py 与 storyboard.json，
#     模型目录 ~/models 下放 t5-xxl / if-i-xl / if-ii-m / swin2sr-x4 / sdxl-inpaint /
#     depth-anything-v2-small / siglip-base-384，然后：）
#    HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python scripts/compile_storyboard.py \
#        --storyboard outputs/stories/dream_dunhuang_deer/storyboard.json --if-seeds 101 202 303 404

# 3) 录制 v4 所需的 60fps 片段（均取 1× 素材，不加速）
cd video
node recorder.mjs hold                 # 主推长片 2.5D 定格展演
node recorder.mjs lens                 # 分叉一：魔镜透视 × 支线选择
node recorder.mjs ending               # 终章分叉：魔镜预览三结局 → 悬停结局三 → 拖拽剥离 → 结局回响
node recorder.mjs map                  # 剧情星图完整巡览（含自动穿行）
#   recorder.mjs feature 可一次跑 hold → lens → ending → map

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

## 成片与实测记录（v4）

- **最终成片**：`video/out/dreamwarp_demo.mp4` — 1920×1080 @ 60fps CFR，H.264（High）CRF 16，**93.28 秒 / 5,597 帧**，77,100,884 字节（约 77.1 MB，约 6.61 Mbps），`out/` 已 gitignore。
  - 渲染命令：`npx remotion render remotion/src/index.ts DreamWarpDemo out/dreamwarp_demo.mp4 --codec h264 --crf 16 --gl=angle --concurrency=8 --image-format=jpeg --jpeg-quality=90 --x264-preset=veryfast --pixel-format=yuv420p`（本机约 19 分钟）。
- **成片结构（v4：一个故事的完整生成 + 完整交互流程，全部 1× 素材）**：
  | 时间 | 段落 | 时长 | 内容 |
  | --- | --- | --- | --- |
  | 0.0–3.6s | 开场 | 3.6s | 幻梦空间 DreamWarp · 旋转光环与流光扫过（无议程） |
  | 3.6–18.17s | 造梦工坊 · 写开头 / 选规格 | 14.57s | 慢节奏真实操作：输入开头（44ms/字）→ 选 自定义 / 7 幕 / 4:3 / 史诗奇幻 → 填写自定义画风「敦煌壁画 · 鎏金青绿 · 飞天藻井」→ 点击生成；4 步步骤条平滑推近 |
  | 18.17–21.37s | 造梦工坊 · 真实调用 | 3.20s | `POST /api/dream` 卡片等待；真实调用 `deepseek-chat`：Pass 1 `6.9s` + Pass 2 `11.5s`，现场生成新分镜《月牙泉下莲铃归》 |
  | 21.37–29.40s | 造梦工坊 · 结果 | 8.03s | ① 梦境故事《月牙泉下莲铃归》→ ② 故事圣经 · 分镜剧本 → ③ 逐幕分镜与「提交故事板 GPU 生成」按钮（真实滚动与悬停） |
  | 29.40–34.20s | 主推长片海报 | 4.80s | 《零点钟楼：逆流时砂与双生真凶》3D 行星环（真实舞台图） |
  | 34.20–41.80s | 交互放映厅 · 2.5D 定格展演 | 7.60s | 自动影院首幕定格，景深视差随合成鼠标绕行；右侧真实 Depth Anything V2 景深图扫描线 |
  | 41.80–57.07s | 交互放映厅 · 魔镜透视 × 分叉选择 | 15.27s | 分叉一：按住 Shift → 魔镜分别预览支线 A / B 的真实舞台图 → 松开 → 光点悬停 1.15s 进入支线 A → 进入支线 A 场景并轻晃 2.5D |
  | 57.07–73.97s | 交互放映厅 · 终章分叉 × 四重命运 | 16.90s | 终章：按住 Shift 用魔镜依次预览结局一 / 二 / 三 → 悬停结局三（凭支线 A 线索「双生印记」解锁）→ 进入结局三的 `depth_peel` 过渡 → 左键拖拽剥离 2.5D 景深层（横跨画布 28%→72%）→ 结局回响面板出现 |
  | 73.97–89.48s | 交互放映厅 · 剧情星图 | 15.52s | 打开星图自动定位当前章 → 展开「已探索」→ 滚到终章四重命运 → 展开预览「未解锁」支线 B → 继续展开更早节点并关闭 |
  | 89.48–93.28s | 片尾 | 3.80s | 两站回顾（造梦工坊 / 交互放映厅）与链接 |
- **流畅度与帧节奏自检**（OpenCV 对最终成片逐帧 320×180 灰度差统计）：
  - 全片 **0 个暗帧**（最低段平均亮度 6.1 出现在开场淡入，无 <3 帧）；`homeTyping` 段运动帧占比 74.3%、最大帧间差 3.8、无 >8 跳变（旧版卡顿彻底消失；节奏由放慢的手势/打字驱动而非加速）；`homeLoading` 最大 2.9；`featureHold` 最大 3.9；`featureLens` 最大 5.5；`outro` 最大 1.2。
  - 段内仅有的 >8 帧间差均为真实 UI/转场事件：`homeResult` 11 帧（8.4–10.4，帧 1315–1323，结果页真实内容渲染与滚动）；`featurePoster` 1 帧 9.5（帧 1836 行星环切入）；`featureEnding` 1 帧 8.1（帧 4180 拖拽剥离开始）；`featureMap` 2 帧——26.3（帧 4498 打开剧情星图模态）与 27.7（帧 5346 关闭星图模态）。
  - 段落边界均为 Remotion 淡入淡出（帧间差 6.1–37.2，无黑帧）；总帧数 5,597 = 93.28s @ 60fps，与 `timeline.ts` 计算一致。
- **录制片段清单（`video/public/recordings/`，gitignored）**：
  | 片段 | 时长 | 事件要点 |
  | --- | --- | --- |
  | `home_dream_dunhuang_deer.mp4` | 47.81s（1,461 捕获帧 → 2,888 CFR 帧） | home_ready 1.59 → generate_clicked 15.09 → result_shown 40.17（真实等待 ~25s）→ scroll_compile 46.18 → compile_hover 47.31；响应 `home_dream_dunhuang_deer.response.json` |
  | `feature_hold.mp4` | 10.4s | hold_hint 2.05 → pointer_look_done 9.82 → story_end 10.08（沿用 v2/v3 素材） |
  | `feature_lens.mp4` | 17.25s | start_clicked 1.45、fork_ready 3.36、shift_down 5.03、lens_a 6.44、lens_b 8.62、shift_up 9.59、hover_a 10.86、branch_entered 12.62、branch_arrived 14.12、look_done 16.83 |
  | `feature_ending.mp4` | 18.72s | neutral 2.18、shift_down 2.25、lens_end1 3.93、lens_end2 6.33、lens_end3 8.47、shift_up 9.47、hover_end3 10.41、choice_entered 12.21、peel_ready 12.68、peel_done 15.23、ending_shown 15.51、ending_end 18.72 |
  | `feature_map.mp4` | 15.98s | map_open 1.41 → map_expand_past 3.91 → map_scroll_1 5.40 → map_expand_future 7.98 → map_expand_past2/4 10.31 / 11.77 → map_close 15.52（v3 精简版复用） |
- **集群编译记录**（全部使用学校 Slurm 集群 CS172；恒源云 3090 实例已关机仅用于 v2 的旧 dunhuang 编译；SSH 密码未写入任何仓库文件）：
  | 故事 | 编译位置 / 任务 | 备注 |
  | --- | --- | --- |
  | `chronos_clocktower_mystery_22`（22 幕主推长片） | 学校 Slurm 集群 CS172（TITAN X Pascal，约 2h19m） | 25 节点 · 2 分叉 · 4 结局 · 7 种核心算子 |
  | `dream_whale_library`（4 幕） | 学校集群 1179499（约 38 分钟） | 水彩 · 16:9 |
  | `dream_inverted_sundial`（7 幕） | 学校集群 1180366（约 1h23m） | 纪念碑谷 · 1:1 |
  | `dream_dunhuang_deer`（7 幕 · **已入库为 v3 编译版《九色鹿与莲花铃》**） | 学校集群 1182273（约 5.5 分钟） | 2026-12-29 00:55 启动、01:01 COMPLETED；CLIP 23.0–26.6；`verify_phase2` 全部通过。v4 重录 `home` 捕获的新分镜《月牙泉下莲铃归》（7 幕 · 4:3 · `zoom_in / rotate180 / dual_portal_out / dual_portal_in / luma_invert / zoom_out`）曾提交任务 1183283，因 CS172 满载（预计 21:09 启动）已 `scancel`，状态记于 `cluster_jobs.json` 为 `CANCELLED`；本地 `outputs/stories/dream_dunhuang_deer/` 已恢复为上述 v3 编译版 |
  | `dream_lantern_bridge`（13 幕） | 学校集群 1180368（约 12 分钟） | 浮世绘 · 16:9 |
  | `dream_bronze_furnace`（22 幕） | 学校集群 1180369（约 2h19m） | 水墨青绿 · 3:4 |
  | `dream_candle_fleet`（13 幕） | 学校集群 1180367（约 10 分钟） | 备选分镜，已入库 |
  | （旧版 dunhuang 分镜） | 学校集群 1180370（约 6 分钟） | 旧版《月牙泉下莲花铃》已被替换 |
- **历史版本归档**（`video/out/archive/`，gitignored）：v2 `dreamwarp_demo_v2_168s.mp4`（168.70s / 10,122 帧 / 139 MB）、v3 `dreamwarp_demo_v3_91s.mp4`（91.02s / 5,461 帧 / 88.8 MB）、v3.5 `dreamwarp_demo_v35_86s.mp4`（86.02s / 5,161 帧 / 85.5 MB）。
- **v3/v3.5 历史要点**：v3 修复造梦工坊卡顿（raw CDP 16ms `glide()`）并压缩到 91s（四站旅程 + 主推算子 2.5D + 7 算子快速演示 + 风格万花筒 + 五步管线）；v3.5 再压到 86s（万花筒 5×2.2s，`make_fast_stories.py` 预重定时 1.6×，因 Remotion `OffthreadVideo playbackRate` 会在约 83 帧后变黑）。v4 按最新反馈取消上述加速与算子/画风/管线板块，相关素材已迁往新版项目介绍页 `web/cinema_gallery.html`。
