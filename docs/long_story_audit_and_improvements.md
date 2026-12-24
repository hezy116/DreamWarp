# DreamWarp 长故事（10–22 幕）生成审计与改进报告

> **历史专题档案**：记录早期 10–22 幕长故事的定量审计与算子多样性正则设计；最新已扩展至 56 幕多结局空间树，详见 [README.md](../README.md) 与 [EVOLUTION.md](EVOLUTION.md)。

## 一、长故事定量审计发现的问题

基于 [audit_summary.json](../outputs/audit_long22/audit_summary.json) 对两部 **22 幕（7 核心、21 次过渡）** 超长故事、1 部 **10 幕**网页端故事与 3 部 **7 幕**测试故事的实测审计：

| 故事 ID | 幕数 | 唯一算子 / 总核数 | 重复算子统计 | 最小 Margin / 负核数 | 最高阶段荧光占比 | 最小 / 平均 CLIP |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **[four_seasons_scroll_22](../outputs/stories/four_seasons_scroll_22/contact_sheet.png)** (`1144726`) | 22 | `5 / 7` | `rotate180: 3` | `-3.38 / 2` | `0.237` | `13.61 / 22.91` |
| **[clockwork_odyssey_22](../outputs/stories/clockwork_odyssey_22/contact_sheet.png)** (`1144725`) | 22 | `6 / 7` | `rotate180: 2` | `-2.33 / 1` | `0.244` | `13.74 / 22.43` |
| **[custom_b02a0f](../outputs/stories/custom_b02a0f/contact_sheet.png)** (`1144701`) | 10 | `3 / 3` | 无 | `-0.23 / 1` | `0.120` | `21.21 / 24.13` |
| **[encanto_living_tiles](../outputs/stories/encanto_living_tiles/contact_sheet.png)** (`1144564`) | 7 | `1 / 2` | `quad_swap: 2` | `+3.03 / 0` | `0.000` | `20.53 / 24.60` |
| **[finding_nemo_escape](../outputs/stories/finding_nemo_escape/contact_sheet.png)** (`1144564`) | 7 | `2 / 2` | 无 | `+3.58 / 0` | `0.487` | `15.16 / 19.37` |
| **[toy_story_paper_plane](../outputs/stories/toy_story_paper_plane/contact_sheet.png)** (`1144565`) | 7 | `1 / 2` | `quad_swap: 2` | `+4.09 / 0` | `0.026` | `20.81 / 26.88` |

暴露出的 **4 个共性工程与算法短板**：
1. **多核故事算子重复扎堆**：Stage II 赛马逐核独立打分，`rotate180` 在《山河四季长卷》中连夺 3 核、《魔法满屋》与《玩具总动员》均出现 `quad_swap` 包揽 2/2 核，削弱长故事的视觉算子多样性。
2. **故事导演未自动支持 13/16/22 幕**：[director.py](../dreamwarp/director.py) 此前端到端自动编排上限被锁在 `10` 幕。
3. **22 幕前端胶囊条与 WebGL2 显存压力**：21 个分幕胶囊换行堆叠占空间、自动播放时当前胶囊不跟随滚动；跨 20 组作品切换时 `textureCache` 只进不出，存在显存堆积风险。
4. **离线单文件体积膨胀**：内嵌 20 组作品（含两部 22 幕长片）后全尺寸 WebP 体积偏大。

---

## 二、已落地的改进方案（Git Tag `v1.3-long22-improvements`）

1. **同故事算子多样性正则化（[compiler.py](../dreamwarp/compiler.py)）**：
   - 在 Stage II 胜出算子选择中统计 `used_ops_by_story[sid]`，同一算子在该故事中每重复一次施加 `-2.5` 惩罚，促使长故事自动轮换不同视错觉算子。
2. **`StoryDirector` 扩展至 4/7/10/13/16/22 幕（[director.py](../dreamwarp/director.py)）**：
   - 新增 `target_stages` 可选参数与长文本自动分档（`>= 260` 字或 `>= 9` 句自动启用 22 幕拓扑），并在提示词中加入长故事算子去重指引。
3. **WebGL2 22 幕交互与显存管理升级（[app.js](../web/app.js) · [style.css](../web/style.css)）**：
   - 新增 `pruneTextureCache`（LRU 上限 96 张纹理，切换作品时通过 `gl.deleteTexture` 回收非当前作品显存）；
   - `.segment-pills` 改为单行横向平滑滚动并高亮居中 `scrollIntoView`，HUD 同步显示 `Stage X/22`。
4. **单文件导出尺寸自适应（[export_standalone_html.py](../scripts/export_standalone_html.py)）**：
   - 新增 `--rgb-max-size 768` 与 `--rgb-quality 88`，在保持全屏 768px 画布清晰度的同时大幅压缩 20 组作品打包体积。

---

## 三、Git 版本演进记录

- `v1.0-baseline`：22 幕长故事前的 v7 完整基线快照
- `v1.1-pixar3-and-long22-spec`：拉取《玩具总动员》并保存两套 22 幕分镜
- `v1.2-long22-generated`：收录 22 幕长故事与新作品产出及审计数据
- `v1.3-long22-improvements`：落地算子多样性正则、22 幕导演/WebGL2 显存与滚动优化
