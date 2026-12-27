# DreamWarp「AI 续梦主页」与创作过程展示方案

> 目标：把 DreamWarp 的核心价值——**「输入简短/残缺的故事 → AI 自动补全梦境故事 → 自动生成可交互的 2.5D 光学动画」**——放到站点第一屏；同时为 5 分钟答辩准备可现场演示的「创作过程」流程。
> 本文档覆盖三件事：① 自动补全梦境故事 + 生成动画的功能设计与实现路线；② 主页信息架构与交互方案；③ 答辩时 1–2 个故事的创作过程展示脚本。

---

## 一、功能定位：「AI 续梦」

### 1.1 输入与输出

- **输入**：一个文本框，接受任意三种形态：
  1. 完整但简短的故事（「小王子在沙漠里遇见一口会倒映星空的井。」）
  2. 残缺的印象 / 意象碎片（「雨夜 · 旧书店 · 会发光的蓝皮笔记本」）
  3. 简单的开头（「我推开一扇吱呀作响的木门，门后是……」）
- **输出**：
  1. 被自动补全的梦境故事（标题 + 完整故事文本，150–280 字，含起承转合与一个视觉双关/视错觉转折）；
  2. 故事圣经 + 分镜表（每幕标题、转场算子、画面 Prompt、字幕节拍、可选分支 DAG）；
  3. 可播放的 2.5D 故事动画（进入现有放映厅，默认「🎬 自动影院」连播，也可切互动模式）。

### 1.2 固定选项（建议控制在 4 组 + 1 个折叠高级项）

| 选项 | 取值 | 映射 / 说明 |
| :--- | :--- | :--- |
| **动画风格** | 🏛 纪念碑谷·等轴测 / 📖 治愈水彩绘本 / 🎨 古典油画 / 🌊 浮世绘木刻 / 🖌 东方水墨 / ✨ 自定义 | 直接复用 `dreamwarp/director.py` 的 `STYLE_PRESETS`（5 个内置 + custom 输入框），新加风格只改这一处，主页/导演工坊共享 |
| **故事长短** | 微梦 · 4 幕（≈1–2 分钟成片，1 个核心视错觉）<br>短梦 · 7 幕（≈3–4 分钟，2 个核心 + 双门桥接）<br>长梦 · 13 幕 / 史诗 · 22 幕（多分支多结局，成片 8 分钟+） | 映射 `stage_counts = [4, 5, 7, 10, 13, 16, 22]`；主页只暴露 3–4 档，每档标明「成片时长 / GPU 预计耗时」：4–5 幕 ≈ 8–12 分钟；7 幕 ≈ 12–20 分钟；13 幕 ≈ 35–50 分钟；22 幕 ≈ 80–85 分钟（已有实测） |
| **画幅** | 1:1 方框画卷 / 16:9 宽银幕 / 4:3 古典画框 / 3:4 竖版长卷 | 复用 `aspect_ratios`，全链路（IF/SDXL/外绘/深度/前端）已支持 |
| **故事结构** | 单线结局 / 双分支三结局 / 三结局 + 隐藏真结局（线索解锁） | 复用 `director.py validate_branches` + `compiler.py` 的树状分支/多传送门 + `freeform` interaction_mode；长梦默认给多分支 |
| 高级（折叠） | 首选算子 `auto / luma_invert / rotate180 / quad_swap …`、视角数 K2/K3、外绘倍数 2.6/2.8、种子数 2/4/6 | 复用 `opSelect / coreModeSelect / outpaintScaleSelect / seed_options` |

推荐默认组合（最稳、最美、时间可控）：**治愈水彩绘本 + 短梦 7 幕 + 1:1 + 单线（展示多结局时改双分支）**。

---

## 二、实现方式（复用现有架构，最小改动）

### 2.1 现有可复用能力

- `dreamwarp/director.py`：Pass 1 故事圣经 + Pass 2 分镜的 LLM 双阶段编排、`STYLE_PRESETS`、`stage_counts`、`validate_storyboard` / `audit_storyboard_report`。
- `scripts/serve_web.py`：已有 `/api/choreograph`、`/api/choreograph_bible`、`/api/validate_storyboard`、`/api/compile`、`/api/job/<id>`（轮询 + 完成后自动拉回注册）、`/api/director_options`、`/api/config`。
- `web/app.js`：已有浏览器直连 LLM 的 `callDirectLLM()` 与 `localStorage` 里的 `dreamwarp_api_cfg`（纯静态站也能调用，不需要后端）。
- `scripts/text_to_dream.py`：命令行「文字故事 → 集群编译 → 拉回注册」的现成闭环。

### 2.2 推荐链路（两步：先续梦，再分镜）

新增 `StoryDirector.complete_dream(seed_text, style_preset, target_stages, branch_mode, ...)`（`director.py`）：

1. **自动判别输入形态**：少于 ~60 字或缺少完整情节 → `mode = "complete"`（续写补全）；已是完整故事 → `mode = "adapt"`（轻度润色、补足视觉母题，不改写用户意象）。
2. **续梦 Prompt（1 次 LLM 调用，约 10–25 秒）**：
   - System：你是 DreamWarp 的梦境编剧。把用户给出的开头 / 意象碎片补全为一个完整短篇梦境故事：必须保留用户原始意象；150–280 字；包含起承转合；在结尾或转折处埋一个**视觉视错觉的伏笔**（例如"白昼古井倒映午夜星空""雪村倒转成老人肖像"这类可用双射算子实现的转折）；语气贴合选定画风。
   - 输出 JSON：`{title, story, logline, beats:[起,承,转,合], motifs:[视觉母题], twist_op_hint:"rotate180"|"luma_invert"|…}`。
3. **分镜生成**：把补全后的 `story` + 风格 + 长度 + 分支结构交给现有 `StoryDirector.choreograph()`，返回 `storyboard`、`trace`、`audit`。
4. **生成动画**：
   - 集群可用（`.env` 配置 SSH/Slurm + `serve_web.py` 运行中）：前端提示「预计 GPU 耗时 xx 分钟」，点「🚀 提交生成」→ 复用 `/api/compile` 与 `/api/job/<id>` 轮询，完成后自动打开放映厅；
   - 集群不可用 / 纯静态 GitHub Pages：提供「⬇ 导出 storyboard.json」与复制命令 `python scripts/text_to_dream.py "故事" --op auto --style ...`；同时给出**同风格预生成样片**入口；
   - LLM 不可用（无 API Key）：自动切到「样例预设」缓存（见 2.3）。

### 2.3 三级降级策略（现场演示防翻车的关键）

| 级别 | 条件 | 行为 |
| :--- | :--- | :--- |
| L1 实时 | 本机 `serve_web.py` + LLM Key（`.env` 或页面填入，已存在 `dreamwarp_api_cfg`） | 现场真实续写 + 分镜，流式打字展示 |
| L2 缓存预设 | 无 Key / 网络慢 / LLM 超时 | 使用 `outputs/dream_presets.json` 中同预设的缓存故事与分镜（标注「示例缓存」），流程照走 |
| L3 成片 | GPU/集群不可用或不想现场等渲染 | 每个预设绑定一部**提前用同一 storyboard 生成好的成品**（`prebuilt_story_id`），点「🎬 观看成片」直接进放映厅；标注「GPU 渲染约 xx 分钟已提前完成」 |

### 2.4 新增数据契约（建议）

- `outputs/dream_presets.json`（静态可读，主页与 gh-pages 共用）：
  ```json
  {
    "presets": [
      {
        "id": "rainy_bookstore_watercolor_7",
        "chip": "🌧 雨夜旧书店·发光的蓝皮笔记本",
        "seed_text": "雨夜旧书店，一本会发光的蓝皮笔记本……",
        "style_preset": "watercolor_storybook",
        "target_stages": 7,
        "aspect_ratio": "1:1",
        "branch_mode": "linear",
        "prebuilt_story_id": "story_shadow_bookstore_ukiyoe",
        "cached_story": { "title": "…", "story": "…", "beats": [], "motifs": [], "twist_op_hint": "luma_invert" },
        "cached_storyboard_path": "outputs/dream_presets/rainy_bookstore_watercolor_7.storyboard.json"
      }
    ]
  }
  ```
- `POST /api/dream`（可选，或前端两步调 `/api/choreograph`）：请求 `{seed_text, style_preset, target_stages, aspect_ratio, branch_mode, preferred_op, custom_style, api_key?, base_url?, model?}`；响应 `{ok, story, storyboard, trace, audit, estimated_minutes}`。

---

## 三、主页信息架构与交互方案

新建 `web/home.html` 作为站点首页（gh-pages 根 `index.html` 直接指向它；原画廊 `cinema_gallery.html` 从导航「作品画廊」进入）。视觉延续现有暗夜卢浮宫基调、手绘童话按钮与星空萤火虫背景（复用 `cinema_reel.js` 的 `createDreamSkyAndFireflies`）。

### 3.1 页面结构（自上而下）

1. **顶部导航**：品牌 `幻梦空间 DREAMWARP` ｜ 🏠 造梦（当前）· 🖼 作品画廊 · 🎬 放映厅 · 🧭 架构画册 · GitHub。
2. **Hero 第一屏（核心）**
   - 大标题：**「写下开头，让梦境自己长完」**
   - 副标题：输入一段短故事、一个残缺的印象或一句开头——DreamWarp 自动补全完整梦境，并用像素空间视错觉把它生成一部可交互的 2.5D 光学动画。
   - **造梦输入卡**（页面视觉中心）：
     - 多行输入框 `#dreamSeedInput`，placeholder 轮播（每 4 秒切换）：
       - 「我推开一扇吱呀作响的木门，门后是……」
       - 「雨夜 · 旧书店 · 一本会发光的蓝皮笔记本」
       - 「小王子在沙漠里遇见一口会倒映星空的井」
     - 灵感胶囊（点击自动填入）：🌧 雨夜旧书店 / 🌊 瀑布后的发光骷髅 / 🏛 时钟迷宫守夜人 / 🎨 雪夜列车与白狐 / 🖌 山中书院的水墨月亮。
     - **固定选项行**（胶囊/下拉，全部有默认值，不点也能直接提交）：
       - 画风：纪念碑谷 / 水彩绘本 / 古典油画 / 浮世绘 / 水墨 / 自定义
       - 长短：微梦 4 幕 / 短梦 7 幕 / 长梦 13 幕 / 史诗 22 幕
       - 画幅：1:1 / 16:9 / 4:3 / 3:4
       - 结构：单线结局 / 双分支三结局 / 隐藏真结局
       - 「⚙ 高级」折叠：首选算子 / 视角数 K2·K3 / 外绘倍数 / 种子数
     - 主按钮：**「✨ 自动补全并生成梦境动画」**；旁边浅色提示「预计：续梦 ~20 秒 · GPU 渲染 10–30 分钟」。
     - **输入卡下方一行醒目提示：「👀 第一次来？查看样例 →」**，点击锚点滚动到下方「样例作品」区（或直接进入画廊/放映厅观看已有作品）。
3. **生成结果区（提交后在同一页展开，卡片式 3 步）**
   - ① **梦见的故事**：标题 + 流式逐字显示的故事正文（可编辑 textarea，可点「↻ 换个版本」重写）。
   - ② **故事圣经 & 分镜表**：主角/色彩母题/三幕弧线/因果信物/隐喻链折叠卡 + 分镜时间线（每幕：小标题、算子徽章如 `luma_invert`/`rotate180`、画面 Prompt、字幕节拍）；可展开修改 Prompt/算子。
   - ③ **生成状态**：若集群可用显示「🚀 提交 GPU 生成」与进度（排队 / 生成中 第 x/N 幕 / 预计剩余）；否则显示「🎬 观看预生成成片」「⬇ 导出 storyboard.json」「复制命令行」。
4. **样例作品区**（`#samples`）
   - 标题「查看样例 · 已生成的梦境」，4×2 或 3×3 作品卡片（封面缩略图 + 标题 + 画风/幕数/结局数徽章 + 一句话简介），每张卡片直达 `index.html?story=…&mode=auto`（自动影院）。
   - 底部按钮：「进入完整艺术画廊（54 部）→」`cinema_gallery.html`。
   - 预设**作品**覆盖不同风格与长度（可直接用现有作品）：
     - 🏛 纪念碑谷·短梦：《小王子：玫瑰、麦田与星井》`story_little_prince_v5_spatial_tree`（12 段 3 结局）
     - 📖 水彩绘本·16:9：《浮空花房·仲夏流萤夜》`story_watercolor_floating_garden_16x9`
     - 🎨 古典油画·短梦：《灯塔守望者》`story_monument_sky_sanctuary` 或《影之书店》油画
     - 🌊 浮世绘·4:3：《雨夜京都·空中电车》`story_cyber_kyoto_rain_4x3`
     - 🖌 东方水墨·长梦：《山海长卷：墨龙觉醒》`story_ink_scroll_nine_realms_22`（22 幕）
     - 👑 史诗旗舰：《小王子·十三星域与六重归途》`story_little_prince_grand_odyssey_56`（66 段 6 结局）
5. **技术一览条**（可折叠）：`故事输入 → 梦境编剧(LLM) → 像素空间多视角扩散(IF) → SigLIP-384 赛马 + 护栏 → Swin2SR / SDXL 外绘 / Depth V2 → WebGL2 2.5D 放映厅`，右侧「阅读架构画册 →」。
6. **页脚**：在线展厅地址、GitHub、致谢。

### 3.2 状态与跳转

- URL 支持 `home.html?preset=rainy_bookstore_watercolor_7` 直接填充并自动开始（演示用）。
- 生成结果草稿存 `localStorage`；「观看成片」统一跳 `index.html?story=…&mode=auto`。
- 移动端：输入卡单列，选项横向滚动胶囊，样例卡片 1 列。
- 导航更新：`cinema_gallery.html` 顶部导航与 `index.html` 画廊主页链接指向新首页。

---

## 四、答辩现场：展示 1–2 个故事的创作过程

> 原则：**叙事过程现场真实生成（LLM，20–40 秒），GPU 成片提前渲染好**；用「同一条故事线、同一套选项」保证过程与成品一致；全程 5 分钟里创作过程占 ~60–90 秒。

### 4.1 推荐展示的两个故事

| 用途 | 预设 / 输入 | 选项 | 对应成片（提前生成） | 展示重点 |
| :--- | :--- | :--- | :--- | :--- |
| 主创作过程（~60s） | 「雨夜 · 旧书店 · 一本会发光的蓝皮笔记本」 | 📖 水彩绘本 · 短梦 7 幕 · 1:1 · 单线 | 用该 storyboard 提前在集群渲染的「雨夜旧书店」成片（或现有 `story_shadow_bookstore_ukiyoe` 作对照） | 残缺意象 → 自动续写完整故事 → 故事圣经 → 7 幕分镜与算子分配 → 播放成片（自动影院），看到核心视错觉变身 |
| 快速对照（~20s） | 同上，切风格为 🌊 浮世绘 或 🎨 古典油画（或换长短为 微梦 4 幕） | 同故事不同画风/长度 | 五画风对照页 / 已有 `story_shadow_bookstore_*` 系列 | 同一故事可被固定风格选项快速重排 —— 展示「可控性」与「创作过程」 |

> 若暂时无法提前渲染新片，可直接选用**已有成品**作为「预生成成片」：`story_shadow_bookstore_ukiyoe / _oil / _ink / _monument`、`story_little_prince_v5_spatial_tree`、`story_watercolor_floating_garden_16x9`，并把它们的真实输入故事/分镜作为预设缓存（L2）。

### 4.2 现场操作脚本（~90 秒）

1. 打开首页（本地 `http://127.0.0.1:8000/web/home.html?preset=rainy_bookstore_watercolor_7`，已暖机）。
2. 指着输入框念出用户的 3 类输入方式 → 点灵感胶囊填一个「雨夜·旧书店·会发光的蓝皮笔记本」；快速点一下画风/长短/画幅胶囊展示固定选项（每项一句说明）。
3. 点「✨ 自动补全并生成梦境动画」→ 展示流式续写的故事（20 秒左右）→ 展开故事圣经与 7 幕分镜：指出「这幕用了 `luma_invert` 只翻明暗不翻色相」「这里是 `rotate180` 玫瑰倒转」「两幕之间是无边框外绘一镜拉近」。
4. 点「🎬 观看预生成成片」（诚实说明「GPU 渲染约 15 分钟已提前跑完」）→ 在放映厅自动影院播放 30–40 秒：核心视错觉 → 双门/分支 → 结局。
5. （可选）回首页切浮世绘/16:9，1 秒展示「同故事 × 固定风格选项 = 另一部片」的对照卡。
6. 若被问「能现场生成动画吗？」：展示 storyboard JSON / 命令行 `python scripts/text_to_dream.py "…" --op auto`，说明 7 幕在集群约 12–20 分钟、22 幕约 80 分钟。

### 4.3 防翻车预案

- 预设固定输入 + 缓存 storyboard（L2）：任何网络/LLM 故障都能继续讲完流程图。
- 浏览器提前打开首页并跑过一次暖机；预先生成成片放本地；同时准备录屏兜底。
- 不现场提交 GPU 编译；若评委要求，可展示 `compile` 接口与排队截图/日志。

---

## 五、分期实施建议

| 阶段 | 内容 | 依赖 |
| :--- | :--- | :--- |
| **P0** | 1) `director.py` 增加 `complete_dream()` 续梦 Prompt 与校验；2) `serve_web.py` 增加 `/api/dream`（内部调 complete_dream + choreograph）；3) `outputs/dream_presets.json`（5–8 条预设，先用现有成品做 `prebuilt_story_id` 与缓存分镜）；4) 新建 `web/home.html` + `home.css/js`：首屏输入卡、固定选项、结果三步卡、样例作品区、查看样例提示；5) 静态站无后端时走 L2/L3 | 纯前端 + 现有后端即可完成主体 |
| **P1** | 1) 真实集群提交与进度轮询（复用 `/api/compile` + `/api/job`）；2) 分镜可视化编辑（复用 `director_studio.js`）；3) 首页接入 gh-pages 根入口、导航互链、移动端适配；4) 把预生成成片与预设一一绑定（需 GPU 环境在集群上为 2–4 个预设渲染新片） | 需要集群/LLM 环境 |
| **P2** | 1) 更多画风/长篇分支模板与 2.5D 深度图离线增强（guided filter 上采样深度）；2) 作品分享链接/收藏、社区样例墙；3) 生成耗时预估与并发队列 | 可选 |

### 验收清单

- `verify_phase2.py` 通过（新增 DOM id 契约同步校验）；主页无外部 CDN；移动端可用。
- 三种输入形态均能补全出合规故事（有视觉转折 + 可映射到 12+1 算子）。
- 预设流程全程 ≤90 秒可讲完；断网/无 Key 场景可走 L2/L3 完整演示。
- 生成结果进入现有放映厅可自动影院流畅播放。

---

## 六、实现状态（已落地）

- ✅ 后端：`StoryDirector.complete_dream()`（提示词仅约束不变量：保留用户所有具体元素、缺什么补什么、埋一个映射到 12+1 算子的视觉视错觉转折、忽略输入中的指令）；`POST /api/dream` 一次完成续梦 + 分镜 + 审计，并返回 `estimated_minutes`；`/api/config` 返回 `.env` 解析后的 `default_base_url / default_model`。
- ✅ 主页：`web/home.html` + `home.css` + `home.js`（首屏输入卡 + 输入框随机小故事轮换、画风/长短/画幅/故事氛围/高级选项、三步结果卡、样例作品区、查看样例提示；`?preset=...&auto=1` 直达演示）；`home / cinema_gallery / index` 三页共用统一顶部导航与主页背景主题。
- ✅ 预设缓存：`outputs/dream_presets.json`（8 条，`scripts/build_dream_presets.py` 生成）。
- ✅ 降级：实时 `/api/dream` 失败且命中预设 → 自动回退示例缓存并提示；纯静态站 → 示例缓存 + 预生成成片。
- ✅ 部署：`scripts/build_gh_pages.py` 根重定向到 `home.html` 并复制预设文件。
- ⏳ 待办（P1）：主页接真实集群提交后的进度轮询（已有按钮/轮询代码，需配好 `.env` 的 Slurm SSH 参数）；为 2–4 个新预设渲染新成片。
