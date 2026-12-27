# DreamWarp Agent Handoff Document

> **新 Agent 工作目录**：`~\Desktop\CS172\Project\DreamWarp`（即 `C:\Users\T14\Desktop\CS172\Project\DreamWarp`）  
> **当前版本**：v6.1 · **在线展厅**：[`https://hezy116.github.io/DreamWarp/`](https://hezy116.github.io/DreamWarp/)  
> **交接时间**：2026-12-27

---

## 1. 仓库与服务当前状态

- **Git 分支与最新提交**：
  - `main`：`0810dde`（含最新源码、文档与 54 部展品清单；除本交接文档 `HANDOFF.md` 暂处于未跟踪状态外，其余工作区干净）
  - `gh-pages`：`4eedaa8`（由 `scripts/build_gh_pages.py` 构建的 17 部精选 WebP 静态展厅，415 文件 / `21.12 MB`）
- **本地 Web 服务**：**端口 `8000` 已主动关闭**（释放给新会话按需启动）。
- **GitHub 推送代理**：本机访问 GitHub 需走本地代理 `127.0.0.1:7897`：
  ```powershell
  git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main
  ```

---

## 2. 必读文档索引（工作目录内相对路径）

1. `README.md`：项目总览、目录结构、核心实测指标与运行命令。
2. `docs/EVOLUTION.md`：项目完整演进史（v1 → v6.1，共 22 阶段）。
3. `docs/DreamWarp_Architecture_Guide.html`：零门槛交互式技术原理画册（由 `scripts/build_architecture_guide_html.py` 生成）。
4. `docs/color_invert_improvement_report.md`：Householder 正交亮度反相 `luma_invert` 与防荧光护栏报告。
5. `docs/long_story_audit_and_improvements.md`：长故事叙事审计与改进报告。
6. `docs/5min_showcase_plan.md`：5 分钟项目展示脚本（网页为主战场 · 时间轴/选片/操作卡/问答预案）。
7. `docs/ai_dream_homepage_plan.md`：AI 续梦主页与创作过程展示方案（输入补全故事、固定风格/长短选项、主页信息架构、答辩创作过程脚本、分期实施）。
8. `web/home.html` + `home.css` + `home.js`：**AI 造梦工坊主页（已实现 P0，gh-pages 根入口）**；预设缓存 `outputs/dream_presets.json` 由 `scripts/build_dream_presets.py` 生成；后端新增 `StoryDirector.complete_dream()` 与 `/api/dream`；`dreamwarp/__init__.py` 自动加载本机 gitignored `.env`（`LLM_API_KEY / LLM_BASE_URL / LLM_MODEL=deepseek-flash`）。

---

## 3. 常用命令（均在 `DreamWarp\` 根目录下执行）

```powershell
# 1. 启动本地 WebGL2 展厅 + Story Director API 服务（默认端口 8000）
python scripts/serve_web.py --port 8000
# 访问：
# - AI 造梦工坊主页：http://127.0.0.1:8000/web/home.html
# - 项目介绍（互动展台）：http://127.0.0.1:8000/web/cinema_gallery.html
# - 交互放映厅：      http://127.0.0.1:8000/web/index.html

# 2. 前端改动后必跑：全量 10 个 JS 语法检查 + Phase 2 契约验收
Get-ChildItem web\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
python scripts/verify_phase2.py

# 3. 算子数学单元测试
python scripts/verify_iter1_ops.py; python scripts/verify_iter3.py

# 4. 重新生成技术架构 HTML 画册
python scripts/build_architecture_guide_html.py

# 5. 完整更新并发布 gh-pages 在线展厅（build_gh_pages.py 仅负责本地生成静态目录，不提交也不推送）
python scripts/build_gh_pages.py --out ..\gh_pages_site
git -C ..\gh_pages_site init -b gh-pages; git -C ..\gh_pages_site add -A; git -C ..\gh_pages_site commit -m "deploy(gh-pages): update static gallery"
git -C ..\gh_pages_site -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push --force https://github.com/hezy116/DreamWarp.git gh-pages
```

---

## 4. 核心模块与当前架构契约

### 4.1 后端生成与编排管线（`dreamwarp/`）
- `if_anagrams.py`：`DeepFloyd IF` 像素空间多视角扩散，支持 12+1 双射算子、自研正交亮度反相 `luma_invert` 与 `K=3` 三视角 `rot180_luma`，启用 SDPA 真 Batch 并行。
- `scorer.py`：`SigLIP-Base-384` 多算子赛马评分、负 Margin 强惩罚（`3.5×`）、HSV 防荧光惩罚与防残缺人体护栏。
- `pixel_sr.py`：`Swin2SR 4×` 对称融合超分与 `K` 向交集投影。
- `sdxl_zoom.py` & `color_transfer.py`：`2.6×–2.8×` 偏心无边框外绘、多传送门空间树（`multi_portal_outpaint`）、6 层拉普拉斯金字塔融合与局部径向 CIE Lab 边界对齐；支持 `1:1 / 16:9 / 4:3 / 3:4` 多分辨率。
- `depth.py`：`Depth Anything V2` 离线深度估计与缩放边界连续对齐（`align_zoom_depth_maps`）。
- `director.py` & `compiler.py`：Pass 1 故事圣经 + Pass 2 分镜双阶段 LLM 架构师、语义路由、因果信物审计与多核/分叉编译；《小王子》旗舰长片 `outputs/stories/little_prince_grand_odyssey_56` 为 **66 段连续变换 · 66 节点 · 6 结局 · 0 处硬切**。

### 4.2 前端画廊与放映厅（`web/`）
- **全站统一主题**：除 `docs/DreamWarp_Architecture_Guide.html` 外，造梦工坊主页 / 项目介绍页 / 放映厅全部固定使用 `obsidian-louvre`（与造梦工坊一致的星云渐变 + 星空萤火虫）；项目介绍页底部主题切换条与放映厅「视觉基调」下拉均已移除，`?theme=` 与 localStorage 主题不再生效。
- **项目介绍页 / 互动展台（`web/cinema_gallery.html` + `web/cinema_reel.js`）**：
  - 顶部为全站统一的 `.site-nav`（造梦工坊 / 项目介绍 / 交互放映厅 / 架构画册），与主页、放映厅一致；默认背景采用主页同款星云渐变 + 固定全屏星空/萤火虫（`#dreamSkyBg` / `#dreamFirefliesFg` 为 `position: fixed`），仍保留 8 套视觉基调切换（主题切换条）。
  - 开屏 `36,000` 颗 WebGL2 星尘粒子 + 同步 3D 半透明底图构成 B612 星球，可变形为 **12 重**梦境场景（已隔离 `quadVao` / `particleVao`、使用 `premultipliedAlpha: true` 并带有 3D 微漂浮效果）。
  - 放映厅已移除剧情星图侧栏单独的萤火虫画布（`#mapFirefliesCanvas` / `DreamStoryMap.initFireflies` 已删除），仅保留主页同款背景星空萤火虫。
  - **加载性能（`v60`）**：`shader.js` 拆分为 zoom/warp/tile 三个专用程序（zoom ~0.66s、tile ~0.26s 先/并行链接，warp ~2-3s、transition ~0.4s 后台懒链接）；`app.js` 按段落类型切换 bundle。`selectManifest` 改为渐进加载：先只加载起始幕 + 下一幕贴图立即出首帧/遮罩，其余贴图按播放顺序每批 4 张后台加载（`loadToken` 取消旧队列；`isSegmentLoaded`/`ensureSegmentTextures` 按需补载；`pendingTextureLoads` 去重）。实测本地首帧从 ~8.1s 降到 ~1.6s；切换展品 ~0.7s 并正确回到起始幕 + 开场遮罩。
  - 内容定位为「设计思路、亮点与互动细节」：CHAPTER I 4 大算子展台、CHAPTER II 空间剧情树、CHAPTER III 2.5D 展台、CHAPTER IV 五重画风帷幕、CHAPTER V AI 造梦工坊入口、CHAPTER VI 典藏片库（不重复主页/架构画册的冗长文字介绍）。
  - 注意：`.container { position: relative }` 使 `offsetTop` 相对容器而非文档，滚动定位/标尺高亮必须用 `getBoundingClientRect().top + scrollY`。
  - 注：第三章 2.5D 展品的浮雕打光由 `DEPTH25D_DATA.*.isMonument` 控制，项目介绍页不存在 `#depthLightBtn`。
- **交互放映厅（`web/index.html` + `app.js` + `style.css` + `shader.js` + `storymap.js` + `mechanisms.js` + `freeform.js` + `particles.js` + `transitions.js` + `monument.js` + `director_studio.js`）**：
  - **开场模式选择遮罩（`#startOverlay`）**：载入作品后先由用户选择「互动探索开始」或「影院连播开始」。
  - **波动魔镜（`canUseMagicLens()`）**：严格限定仅在**剧情分叉路口**可用，按指针距离预览不同分支结局；非分叉片段与结局隐藏提示灯，魔镜通过 `u_aspect` 保持正圆。
  - **2.5D POM 立体视差（`shader.js`）**：采用 **2.2% 均匀内缩过采样（`OVERSCAN = 0.022`）** + 8 步射线步进消除边缘拉伸畸变，放映厅采用平滑自主李萨如运镜；**纪念碑谷 2.5D 法线浮雕打光默认关闭**（仅存在于**放映厅顶部设置菜单** `#galleryPopover` 内的 `#depthLightBtn` 开关）。
  - **剧情星图侧栏（`storymap.js`）**：带萤火虫背景，直线段默认折叠（且已修复折叠节点上方连线），点击已探索节点可快速倒序逆变换回溯，未到达/未解锁节点严格锁定；终章显示自回归流式尾声面板。
  - **开发模式收纳**：底部时间轴与倍速调试栏默认隐藏，仅在开启「🛠 开发模式」时显示（纪念碑谷转轮与实验滤镜已移除）。

---

## 5. 硬性工程约束（务必遵守）

1. **Shell 环境**：本机为 **Windows PowerShell 5.1**，多命令串联请使用 `;`（勿使用 `&&` 或 `||`），勿假设 POSIX 工具存在。
2. **零外部依赖**：`web/` 目录下禁止引入任何外部 CDN 链接，保证离线与 GitHub Pages 可独立运行。
3. **DOM 与 Shader 契约**：`verify_phase2.py` 会校验 `web/app.js` 中所有 `document.getElementById(...)` 在 `web/index.html` 中均存在、无 TDZ、所有 54 部 `manifest` 及 12 个 DAG 资产完整，且 `web/shader.js` 中 `applyMagicLens(` 出现次数 `<= 2`。
4. **敏感信息与大文件**：`.env`（含本地 LLM API Key 与 Slurm 集群 SSH 配置）与大体积原始 PNG 均在 `.gitignore` 中，切勿提交到仓库。
5. **浏览器缓存版本号（`?v=`）**：
   - `web/cinema_gallery.html` CSS 为内联，仅引用 `cinema_reel.js?v=v52`（已移除底部 8 套基调切换条）。
   - 新增 `web/home.html` 引用 `home.css?v=3`、`home.js?v=5`、`cinema_reel.js?v=v52`；`web/cinema_gallery.html` 为内联样式/脚本，无 `?v=` 版本号。
   - `web/index.html` 当前为混合版本号：`style.css` 为 `v54`，`cinema_reel.js` 为 `v52`，`shader.js` 为 `v59`，`app.js` 为 `v60`，`storymap.js` 为 `v51`，`mechanisms.js` 为 `v47`，`freeform.js` 为 `v29`，`particles.js` / `transitions.js` / `monument.js` / `director_studio.js` 为 `v28`。
   - 修改任意 `web/*.js` 或 `web/style.css` 后，请把**对应引用标签的 `?v=` 递增**（或统一递增全部引用版本号），防止浏览器命中旧缓存。
6. **性能契约（2026-12-27 优化，务必不要回退）**：
   - `shader.js` 拆为 `FRAGMENT_SHADER_SRC`（核心 modes 0/1/2）与 `TRANSITION_FRAGMENT_SHADER_SRC`（mode 3 电影转场，仅用 `samplePlain` 轻量采样）。**切勿在 mode 3 里重新调用 `sampleOut`（POM）**：单程序时这台 Intel UHD 首次打开要阻塞 ~9.5s 编译；拆分后核心 2.7s、转场 0.8s 后台懒编译。`verify_phase2.py` 仍校验 `u_mode == 3`、`u_warpType == 20..24`、`applyMagicLens(` ≤ 2。
   - `app.js` 主程序用 `KHR_parallel_shader_compile` 非阻塞轮询；`render()` 开头有 `if (!shaderReady) return;`；转场程序未就绪时走纯静帧回退并在就绪后自动重绘；玩家天空/萤火虫 `ensurePlayerSky()` 延迟到 shader 就绪后创建。主 WebGL 上下文为 `antialias:false, preserveDrawingBuffer:false`。
   - `cinema_reel.js` 所有 rAF 循环经 `createVisibilityLoop` 在离屏/标签页隐藏时自动暂停；环境天空层 DPR 上限 1x、30fps 节流、萤火虫用预渲染 sprite、星空按 tint×alpha 分桶批量 fill。`storymap.js` 萤火虫仅在星图画布可见时运行。
   - 修改性能相关代码后建议用无头 Edge 实测（1440×900，DPR 1/2）：播放器首帧就绪 ≤5s、待机与连播 ~54–56fps、画廊 DPR2 ~56fps。

---

## 6. 交班状态、已知小项与后续待办

- **上次交班进度**：截至 `main@` 最新提交（含 v52 取景一致性修复，`gh-pages` 已同步重建）。Antigravity 阶段的所有需求均已完成；Claude 接手后完成部署脚本两项小修（`88fdad5`）、整站性能优化（`cbb46fb`）、5 分钟展示方案（`76913be`）以及播放衔接/掉帧修复（`0810dde`：《小王子 56 幕》连续播放 58.6–60fps、切幕无长任务、段间边界像素级连续），**无半途中断的未完成代码改动**，等待用户指派下一项新任务。
- **项目介绍页（`web/cinema_gallery.html`，导航「📖 项目介绍」）**：定位为设计思路 + 互动展台（算子 / 2.5D / 剧情树 / 五重画风 / 工坊入口 / 典藏片库），冗长的项目总览与说明已删除；粒子彩蛋 12 重场景；顶部为统一 `.site-nav`、背景与主页一致（星空固定全屏）。
- **AI 造梦工坊（主页）**：
  - 入口：`web/home.html`（本地 `http://127.0.0.1:8000/web/home.html`；gh-pages 根 `index.html` 已重定向到它）。
  - 三种结果来源：进入 `web/home.html` → 输入任意故事/残片/开头（输入框 placeholder 每 3.8 秒随机轮换小故事，也可点「🎲 换个灵感」随机填入）→「✨ 自动补全并生成梦境动画」：有 `.env` LLM Key 且本机 `serve_web.py` 运行时走 `/api/dream` 实时生成（`deepseek-flash`，4 幕约 30–40 秒）；输入内容命中预设且选项一致时直接展示与预生成成片一致的缓存分镜；纯静态站/无 Key 时走缓存或提示。
  - 密钥安全：API Key 只写在被 `.gitignore` 忽略的本机 `.env` 中，**绝不要提交 `.env` 或把 Key 写进前端/文档**（GitHub Pages 为纯静态站不携带后端 Key）。
  - 验证/重建：`python scripts/build_dream_presets.py` 重建预设；`python scripts/verify_phase2.py` 与全部 JS `node --check`；gh-pages 由 `scripts/build_gh_pages.py` 构建（已复制 `dream_presets.json`、根重定向至 `web/home.html`）。
- **已知非阻塞小项**：
  1. ~~`build_gh_pages.py` docstring 写 15 部~~ → 已修正为 17 部；`build_site()` 重建输出目录时会**保留 `.git`**（不再整目录 `rmtree`），重复发布保留 gh-pages 历史；`.gitignore` 已加入 `dist_gh_pages/`。
  2. `HANDOFF.md` 当前为未跟踪文件（`?? HANDOFF.md`），仅用于本次交接时可保持未跟踪，如需长期留存再由用户决定提交或写入 `.gitignore`。
  3. 电影转场 segment（`ripple_dissolve / page_curl / light_sweep / depth_dissolve / depth_peel`）现在使用轻量 `samplePlain` 采样，转场内部不再叠加 2.5D POM 视差/法线打光（静态镜头不受影响，视觉几乎无差异）。
  4. 环境天空/萤火星尘层：画廊按 1x 渲染（DPR>1 略软但画廊 DPR2 由 33fps → 56fps）；放映厅传 `{ scale: 0.75, minFrameMs: 50 }`（约 0.75x / 20fps），为全屏 POM 让出 GPU 余量。
  5. 播放衔接（`0810dde`）：段末 `timelineT` 改为在 0.999 处平滑钳制（原 0.985→0.999 硬跳会在每段末尾造成一次细微“顿挫”）；`lockToTarget` 改为在 `main()` 中统一用 `sampleOut`（含 overcanvas/POM）对目标做淡入，保证 warp / quad_swap 结束帧与下一段首帧像素级连续（quad_swap 分支绑定目标深度作为双深度槽）。**不要再把 `lockToTarget` 恢复为直接 `texture(u_tex1)` 采样，也不要恢复 `sampleOut` 到 mode 3。**
  6. **POM 取景一致性（`v52`，重要）**：`applyPOM` 只要 `u_hasDepth==1 && u_parallaxOn==1` 就**始终应用同一 2.2% 过采样取景**（仅当 `dot(u_parallax)<1e-8` 时跳过光线步进返回 `baseUV`）。旧逻辑在视差接近 0 时提前 `return uv`，导致每次 zoom 过渡中点（`parallaxScale = 1 - sin(easedAlpha*π)` 过零）或播放启动瞬间整幅画面在 1.0× 与 1.044× 之间**单帧弹跳**（即“画面突然抖动”的根因）。同时 `samplePlain`（mode 3 转场）、`mode 2`（quad_swap/jigsaw，改用 `sampleOut` + 绑定源/目标双深度）、`flip_v` / `color_invert` 也统一走相同取景与 POM，使任意相邻段边界在非零视差下逐像素连续（已用 `framingtest` 验证 mean=0, max=1/255）。
  7. **2.5D POM 只在静止定格生效（`v53`，消除虚影/错位）**：`app.js` 的 `computePomWeight(seg, localU, easedAlpha)` 在单张贴图静止（段首/段尾停留、identity 段）时权重为 1，在 `localU ∈ [0.06, 0.94]`（任何 zoom 交叉淡化、warp、quad_swap 滑动、lock 淡入期间）权重平滑降为 0；段边界两侧权重都为 1 且共享同一贴图+深度图，边界仍逐像素连续。原因：成对 inner/outer、warp 源/目标贴图的深度图由 Depth Anything 分别估计，深度尺度差异大，交叉淡化时对两层施加不同 POM 位移会产生双边缘虚影与主体平移。另将 POM 位移强度减半（`maxShift` 系数 0.015→0.0075、钳制 ±0.008）降低物体轮廓拖影。
  8. **zoom 过渡（`v55` 已恢复原效果）**：`shader.js` mode 1 保持 `fullFrameLock / boxFeather`（alpha 0.12–0.72 中心核心渐显，0.86–1.0 内框羽化边缘向整幅过渡并锁满全画幅），**不再使用扩张圆形光圈**（v53–v54 曾短暂改为 iris 遮罩，用户反馈会短暂露出完整矩形原图、偏好旧版自然中心过渡）。
  9. **2.5D 定格展演为可选按钮（`v59`）**：`#parallaxBtn` 位于画面下方 `.utility-hint-strip` 常驻可见（「✨ 2.5D 定格展演: 关/开」，默认关闭、无白名单）。`computePomTarget()` + 平滑 `pomWeightCur` 严格控制：关闭时全程为 0；开启时只在真正静止（段首/段尾停留 `dwellRemaining > 0.3`、`identity` 静止幕、暂停/结局定格）时启用，停留结束前 0.3s 提前淡出；推拉/转场/等待互动/分支选择/回溯期间严格为 0。着色器 `applyPOM` **已移除 2.2% 静态过采样裁切**（改为画面四边 5% 平滑归零的 `borderGuard` + 深度边缘保护 `edgeGuard`），因此 `u_parallax=0` 时返回原始 `uv`：开/关 2.5D 在转场帧逐像素完全一致（mean=0 max=0）。定格展示改为自然的「活照片」方式：连续低频微呼吸漂移 `sin(0.42t+φ)*0.92 / sin(0.27t+0.7φ+1.3)*0.55`（不重启、不来回扫，相位随幕号变化），定格时鼠标/触摸在画布上移动可直接轻晃视角（`pomPointerActive` 优先，±0.95/±0.55），`maxShift` 0.014。
  11. **项目介绍页第三章 2.5D 互动视角（`cinema_reel.js v52`）**：`createDepth25DShowcase` 支持 `mode=auto|interactive`；自动模式保持 Lissajous 运镜，互动模式合并鼠标倾斜 `(u*0.55, v*0.45)` 与转盘环绕向量 `(sinθ, -cosθ)*0.9`（clamp ±1.1）；新增 `setMode/getMode/setPointer/setDialAngle/getDialAngle/resetInteractive`。`cinema_gallery.html` 增加 `🎥 自动运镜` / `🖐 互动视角` 切换、右下角纪念碑谷风格 SVG 转盘 `#depth25dDial`（`#depth25dDialRotor` 用 `rotate(deg 48 48)`，拖动旋转/双击复位/方向键微调），场景 tab、深度/透视滑杆、景深图对比在两种模式下均有效。
  10. **底部操作提示按时机显示（`#interactCue`）**：仅在需要操作时出现（互动机关等待操作 `showMech`、互动转场 `isWaiting`、分叉选择 `atChoice`、回溯 `rewindState`）；机关完成收起（`completedInteractSegs`）、自动影院模式、开场遮罩或结局面板显示时调用 `hideCue()` 隐藏，不再常驻「沉浸观赏中 / 可拖拽旋转画面机关」等泛提示。
  10. 协程/合成性能：侧栏 `.map-node-halo` 改为静态（SVG `r` 或 CSS transform 动画会每帧重绘整张星图 SVG，导致核显掉帧）；`lampBreath*` 灯效与 `dreamTextReveal` 只用 opacity/transform（禁止动画 text-shadow/box-shadow/filter blur）；`updateHUD` 仅在交互机关/选项出现时才采样 backdrop（避免切幕时 ~30-50ms `getImageData` 卡顿），seg-pill DOM 更新带缓存。
