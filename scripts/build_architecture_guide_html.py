"""Generate a self-contained, progressive HTML architecture & principle guide for DreamWarp."""

from __future__ import annotations

import argparse
import base64
import io
from pathlib import Path
from typing import Dict

from PIL import Image

IMAGE_SPECS = {
    "v1": "stage1_mvp/stage1_contact_sheet.png",
    "v3": "stage1_v3/stage1_v3_contact_sheet.png",
    "iter1": "iter1_showcase/contact_sheet.png",
    "frameless": "ablation_frameless/frameless_ablation.png",
    "luma_cmp": "ablation_color_invert/comparison_grid.png",
    "white_snake": "stories/white_snake_west_lake/contact_sheet.png",
    "seasons_22": "stories/four_seasons_scroll_22/contact_sheet.png",
    "watercolor_16x9": "stories/watercolor_floating_garden_16x9/contact_sheet.png",
    "lp56_returns": "stories/lp56_p5_b612_returns/contact_sheet.png",
}


def encode_webp_b64(img_path: Path, max_width: int = 1100, quality: int = 84) -> str:
    """Resize if needed and encode image to a base64 WebP data URI."""
    with Image.open(img_path) as im:
        rgb = im.convert("RGB")
        if rgb.width > max_width:
            new_h = max(1, int(round(rgb.height * (max_width / rgb.width))))
            rgb = rgb.resize((max_width, new_h), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        rgb.save(buf, format="WEBP", quality=quality, method=4)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{b64}"


def build_html(imgs: Dict[str, str]) -> str:
    """Assemble the complete offline HTML guide."""
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DreamWarp（幻梦空间）· 项目架构与原理解析指南</title>
  <style>
    :root {{
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-alt: #f1f5f9;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #0284c7;
      --accent-soft: #e0f2fe;
      --accent-2: #7c3aed;
      --accent-2-soft: #ede9fe;
      --ok: #059669;
      --ok-soft: #d1fae5;
      --warn: #d97706;
      --warn-soft: #fef3c7;
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --shadow: 0 6px 24px rgba(15, 23, 42, 0.06);
    }}
    [data-theme="dark"] {{
      --bg: #0b1120;
      --surface: #111827;
      --surface-alt: #1e293b;
      --border: #334155;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-soft: rgba(56, 189, 248, 0.14);
      --accent-2: #a78bfa;
      --accent-2-soft: rgba(167, 139, 250, 0.14);
      --ok: #34d399;
      --ok-soft: rgba(52, 211, 153, 0.14);
      --warn: #fbbf24;
      --warn-soft: rgba(251, 191, 36, 0.14);
      --code-bg: #020617;
      --code-text: #e2e8f0;
      --shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    html {{ scroll-behavior: smooth; }}
    body {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.75;
      font-size: 16px;
    }}
    .layout {{
      max-width: 1320px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 270px minmax(0, 1fr);
      gap: 28px;
      padding: 24px 24px 64px;
    }}
    .sidebar {{
      position: sticky;
      top: 20px;
      align-self: start;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px 16px;
      box-shadow: var(--shadow);
      max-height: calc(100vh - 40px);
      overflow-y: auto;
    }}
    .brand-row {{
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }}
    .brand-title {{ font-weight: 800; font-size: 1.05rem; color: var(--accent); }}
    .theme-btn {{
      background: var(--surface-alt);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 4px 10px;
      font-size: 0.78rem;
      cursor: pointer;
    }}
    .toc a {{
      display: block;
      text-decoration: none;
      color: var(--muted);
      font-size: 0.86rem;
      padding: 5px 10px;
      border-radius: 8px;
      margin-bottom: 2px;
      transition: all 0.15s ease;
    }}
    .toc a.sub {{ padding-left: 22px; font-size: 0.81rem; }}
    .toc a:hover, .toc a.active {{
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 600;
    }}
    main {{ display: flex; flex-direction: column; gap: 28px; }}
    .hero {{
      background: linear-gradient(135deg, var(--accent-soft), var(--accent-2-soft));
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 28px 32px;
      box-shadow: var(--shadow);
    }}
    .hero-badge {{
      display: inline-block;
      background: var(--accent);
      color: #ffffff;
      font-size: 0.76rem;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      margin-bottom: 10px;
    }}
    .hero h1 {{ font-size: 1.85rem; line-height: 1.3; margin-bottom: 10px; }}
    .hero p {{ color: var(--muted); max-width: 820px; }}
    section.card {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 26px 30px;
      box-shadow: var(--shadow);
    }}
    h2 {{
      font-size: 1.38rem;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 2px solid var(--surface-alt);
      display: flex;
      align-items: center;
      gap: 10px;
    }}
    h3 {{ font-size: 1.12rem; margin: 22px 0 10px; color: var(--accent); }}
    p {{ margin-bottom: 12px; }}
    ul, ol {{ padding-left: 22px; margin-bottom: 12px; }}
    li {{ margin-bottom: 6px; }}
    .kpi-grid {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 14px;
      margin-top: 16px;
    }}
    .kpi {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }}
    .kpi-num {{ font-size: 1.35rem; font-weight: 800; color: var(--accent); }}
    .kpi-lbl {{ font-size: 0.82rem; color: var(--muted); margin-top: 4px; }}
    .callout {{
      border-radius: 12px;
      padding: 14px 18px;
      margin: 14px 0;
      border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }}
    .callout.why {{ border-left-color: var(--accent-2); background: var(--accent-2-soft); }}
    .callout.ok {{ border-left-color: var(--ok); background: var(--ok-soft); }}
    .callout.warn {{ border-left-color: var(--warn); background: var(--warn-soft); }}
    .callout-title {{ font-weight: 700; margin-bottom: 4px; font-size: 0.94rem; }}
    .dept-grid {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 14px;
      margin: 16px 0;
    }}
    .dept-card {{
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
    }}
    .dept-tag {{
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--accent);
      background: var(--surface);
      border: 1px solid var(--border);
      padding: 2px 8px;
      border-radius: 999px;
      margin-bottom: 8px;
    }}
    .dept-card h4 {{ font-size: 1rem; margin-bottom: 6px; }}
    .dept-card p {{ font-size: 0.88rem; color: var(--muted); margin-bottom: 6px; }}
    .dept-file {{ font-family: ui-monospace, Consolas, monospace; font-size: 0.78rem; color: var(--accent-2); }}
    .svg-wrap {{
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      margin: 16px 0;
      overflow-x: auto;
    }}
    figure {{
      margin: 16px 0;
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px;
      text-align: center;
    }}
    figure img {{
      max-width: 100%;
      border-radius: 8px;
      cursor: zoom-in;
      display: block;
      margin: 0 auto;
    }}
    figcaption {{ font-size: 0.84rem; color: var(--muted); margin-top: 8px; }}
    .fig-row {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 14px;
    }}
    table {{
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      font-size: 0.9rem;
    }}
    th, td {{
      border: 1px solid var(--border);
      padding: 9px 12px;
      text-align: left;
    }}
    th {{ background: var(--surface-alt); font-weight: 700; }}
    code {{
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 0.86em;
      background: var(--surface-alt);
      padding: 2px 6px;
      border-radius: 5px;
    }}
    pre {{
      background: var(--code-bg);
      color: var(--code-text);
      padding: 14px 16px;
      border-radius: 10px;
      overflow-x: auto;
      font-size: 0.83rem;
      line-height: 1.55;
      margin: 10px 0;
    }}
    details {{
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 14px;
      margin: 12px 0;
      background: var(--surface-alt);
    }}
    summary {{ cursor: pointer; font-weight: 600; font-size: 0.92rem; color: var(--accent); }}
    .demo-box {{
      border: 1px solid var(--border);
      background: var(--surface-alt);
      border-radius: 14px;
      padding: 18px;
      margin: 16px 0;
    }}
    .demo-controls {{
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
    }}
    .demo-btn {{
      padding: 6px 14px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      cursor: pointer;
      font-size: 0.85rem;
      font-weight: 600;
    }}
    .demo-btn.active {{
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
    }}
    .swatch-row {{
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
    }}
    .swatch {{
      border-radius: 10px;
      padding: 16px 12px;
      color: #ffffff;
      text-shadow: 0 1px 3px rgba(0,0,0,0.6);
      font-size: 0.84rem;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.2);
      transition: background-color 0.1s linear;
    }}
    .matrix-mini {{ width: auto; min-width: 320px; margin: 10px 0; background: var(--surface); }}
    .matrix-mini td, .matrix-mini th {{ text-align: center; padding: 8px 14px; }}
    .diag-cell {{ background: var(--ok-soft); font-weight: 700; }}
    .bad-cell {{ background: #fee2e2; color: #991b1b; font-weight: 700; }}
    .timeline {{ border-left: 3px solid var(--accent); padding-left: 18px; margin: 14px 0; }}
    .tl-item {{ margin-bottom: 16px; position: relative; }}
    .tl-item::before {{
      content: "";
      width: 11px; height: 11px;
      background: var(--accent);
      border-radius: 50%;
      position: absolute;
      left: -25px; top: 7px;
    }}
    .lightbox {{
      position: fixed; inset: 0;
      background: rgba(2, 6, 23, 0.86);
      display: none; align-items: center; justify-content: center;
      z-index: 999; padding: 24px; cursor: zoom-out;
    }}
    .lightbox.open {{ display: flex; }}
    .lightbox img {{ max-width: 96vw; max-height: 92vh; border-radius: 10px; }}
    @media (max-width: 920px) {{
      .layout {{ grid-template-columns: 1fr; }}
      .sidebar {{ position: static; max-height: none; }}
    }}
  </style>
</head>
<body>
<div class="layout">
  <aside class="sidebar">
    <div class="brand-row">
      <span class="brand-title">DreamWarp 指南</span>
      <div style="display:flex;gap:6px;align-items:center;">
        <a class="theme-btn" href="../web/cinema_gallery.html" style="text-decoration:none;">← 画廊</a>
        <button class="theme-btn" id="themeBtn">🌙 夜间</button>
      </div>
    </div>
    <nav class="toc" id="toc">
      <a href="#ch1">1. 先看效果：项目在做什么</a>
      <a href="#ch2">2. 全局鸟瞰：五大部门协作</a>
      <a href="#ch3">3. 核心原理拆解</a>
      <a href="#ch3-1" class="sub">3.1 一画双意：像素空间扩散</a>
      <a href="#ch3-2" class="sub">3.2 魔术算子与 luma_invert</a>
      <a href="#ch3-3" class="sub">3.3 质检裁判：Margin 与防荧光</a>
      <a href="#ch3-4" class="sub">3.4 对称超分与无边框外绘</a>
      <a href="#ch3-5" class="sub">3.5 浏览器 60fps 2.5D 影院</a>
      <a href="#ch4">4. 长故事与多结局空间树（至 56 幕）</a>
      <a href="#ch5">5. 踩坑与打磨：九阶段完整演进</a>
      <a href="#ch6">6. 快速上手与文件速查</a>
    </nav>
  </aside>

  <main>
    <header class="hero">
      <span class="hero-badge">CS172 · 循序渐进全解版 · v6.0 最新结构</span>
      <h1>DreamWarp（幻梦空间）：架构、原理与实现全解</h1>
      <p>
        这份指南不堆砌晦涩论文术语，而是用“生活类比 + 架构图 + 交互小实验 + 真实生成图”，
        带你从零理清：<strong>一段中文故事，是如何一步步变成可拖拽旋转、自带 2.5D 立体景深的视错觉互动电影的。</strong>
      </p>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-num">12 + 1 种</div><div class="kpi-lbl">精确可逆魔术算子（含自研 luma_invert 与 K=3）</div></div>
        <div class="kpi"><div class="kpi-num">4 ~ 66 幕</div><div class="kpi-lbl">支持 13 星域 · 6 结局 · 0 硬切《小王子》史诗编年史</div></div>
        <div class="kpi"><div class="kpi-num">4 种画幅</div><div class="kpi-lbl">1:1 / 16:9 / 4:3 / 3:4 多分辨率无边框外绘</div></div>
        <div class="kpi"><div class="kpi-num">36,000 粒子</div><div class="kpi-lbl">60fps WebGL2 艺术画廊与 GitHub Pages 在线展厅</div></div>
      </div>
    </header>

    <section class="card" id="ch1">
      <h2>1. 先看效果：这个项目到底在做什么？</h2>
      <p>
        普通 AI 绘本是“一段话画一张图，像幻灯片一样生硬翻页”。而 <strong>DreamWarp</strong> 做的是<strong>“一镜到底的视错觉变身电影”</strong>：
      </p>
      <div class="callout">
        <div class="callout-title">💡 一句话大白话</div>
        你输入一个中文故事，系统先生成“会变魔术的核心画”（比如白衣女子对角翻折后直接变成湖面两朵白莲，不用切画面），再用多分辨率空间外绘把画面四周无缝扩大，最后在浏览器里用 60fps 的 2.5D 景深动画把所有场景串成一条带多分支结局的连续镜头。
      </div>
      <div class="fig-row">
        <figure>
          <img src="{imgs['white_snake']}" alt="白蛇传 7 幕分镜" />
          <figcaption>图 1-1：《白蛇传》（7 幕）—— S1 白衣持伞女子对角翻折成 S2 西湖白莲，最终镜头拉远展现雷峰塔</figcaption>
        </figure>
        <figure>
          <img src="{imgs['seasons_22']}" alt="山河四季长卷 22 幕" />
          <figcaption>图 1-2：《山河四季长卷》（22 幕 · 7 核心）—— 从春溪桃花一路连续变形穿过四季，最后在画案卷拢</figcaption>
        </figure>
      </div>
      <div class="fig-row" style="margin-top:14px;">
        <figure>
          <img src="{imgs['watercolor_16x9']}" alt="16:9 水彩浮空花房" />
          <figcaption>图 1-3：《浮空花房 · 仲夏流萤夜》（16:9 · 1280×768）—— 吉卜力治愈水彩宽银幕正交亮度反相</figcaption>
        </figure>
        <figure>
          <img src="{imgs['lp56_returns']}" alt="56 幕小王子终章分片" />
          <figcaption>图 1-4：56 幕《小王子》终章（十三星域与六重归途）—— 携不同支线线索解锁枯萎/盛放/双星三重玫瑰宿命</figcaption>
        </figure>
      </div>
    </section>

    <section class="card" id="ch2">
      <h2>2. 全局鸟瞰：一段文字如何变成 60fps 交互电影？</h2>
      <p>
        整个项目像一家<strong>五部门协作的数字电影制片厂</strong>，由总调度官 <code>compiler.py</code> 把各部门串成流水线。先看全局流向图，再看每个部门负责什么：
      </p>
      <div class="svg-wrap">
        <svg viewBox="0 0 1040 190" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg" style="font-family: sans-serif;">
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
            </marker>
          </defs>
          <rect x="10" y="30" width="175" height="115" rx="14" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
          <text x="97" y="58" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">① 编剧导演室</text>
          <text x="97" y="80" text-anchor="middle" font-size="12" fill="#334155">拆幕 / 剧情树 / 信物</text>
          <text x="97" y="100" text-anchor="middle" font-size="12" fill="#334155">选画风与多画幅比例</text>
          <text x="97" y="125" text-anchor="middle" font-size="11" fill="#0369a1">director.py</text>

          <line x1="185" y1="87" x2="218" y2="87" stroke="#0284c7" stroke-width="2.2" marker-end="url(#arr)"/>

          <rect x="220" y="30" width="185" height="115" rx="14" fill="#ede9fe" stroke="#7c3aed" stroke-width="2"/>
          <text x="312" y="58" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">② 魔术画师部</text>
          <text x="312" y="80" text-anchor="middle" font-size="12" fill="#334155">像素空间多视角扩散</text>
          <text x="312" y="100" text-anchor="middle" font-size="12" fill="#334155">64p 赛马 → 256p 精绘</text>
          <text x="312" y="125" text-anchor="middle" font-size="11" fill="#6d28d9">if_anagrams.py</text>

          <line x1="405" y1="87" x2="438" y2="87" stroke="#0284c7" stroke-width="2.2" marker-end="url(#arr)"/>

          <rect x="440" y="30" width="185" height="115" rx="14" fill="#d1fae5" stroke="#059669" stroke-width="2"/>
          <text x="532" y="58" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">③ 质检与高清部</text>
          <text x="532" y="80" text-anchor="middle" font-size="12" fill="#334155">SigLIP 判分离/防荧光</text>
          <text x="532" y="100" text-anchor="middle" font-size="12" fill="#334155">Swin2SR 4× 对称放大</text>
          <text x="532" y="125" text-anchor="middle" font-size="11" fill="#047857">scorer.py + pixel_sr.py</text>

          <line x1="625" y1="87" x2="658" y2="87" stroke="#0284c7" stroke-width="2.2" marker-end="url(#arr)"/>

          <rect x="660" y="30" width="185" height="115" rx="14" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
          <text x="752" y="58" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">④ 扩景与景深部</text>
          <text x="752" y="80" text-anchor="middle" font-size="12" fill="#334155">多分辨率外绘/多传送门</text>
          <text x="752" y="100" text-anchor="middle" font-size="12" fill="#334155">提取每幕 2.5D 深度图</text>
          <text x="752" y="125" text-anchor="middle" font-size="11" fill="#b45309">sdxl_zoom / color / depth</text>

          <line x1="845" y1="87" x2="878" y2="87" stroke="#0284c7" stroke-width="2.2" marker-end="url(#arr)"/>

          <rect x="880" y="30" width="150" height="115" rx="14" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
          <text x="955" y="58" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">⑤ 画廊与影院</text>
          <text x="955" y="80" text-anchor="middle" font-size="12" fill="#334155">WebGL2 60fps 交互</text>
          <text x="955" y="100" text-anchor="middle" font-size="12" fill="#334155">gh-pages 在线展厅</text>
          <text x="955" y="125" text-anchor="middle" font-size="11" fill="#0369a1">web/ + build_gh_pages.py</text>
        </svg>
      </div>

      <div class="dept-grid">
        <div class="dept-card">
          <span class="dept-tag">部门 1 · 编剧导演</span>
          <h4>StoryDirector</h4>
          <p>把中文长故事拆成 4~56 幕剧本与分支 DAG，支持网页端审阅改写，并定好因果信物与画幅比例。</p>
          <div class="dept-file">dreamwarp/director.py · director_studio.js</div>
        </div>
        <div class="dept-card">
          <span class="dept-tag">部门 2 · 魔术画师</span>
          <h4>DeepFloyd IF 多视角生成</h4>
          <p>直接在像素画纸上同时满足“正看是 A、变换后是 B”。支持显存自适应 Batch 并行，零损提速 2.19×。</p>
          <div class="dept-file">dreamwarp/if_anagrams.py</div>
        </div>
        <div class="dept-card">
          <span class="dept-tag">部门 3 · 质检与修图</span>
          <h4>SigLIP 裁判 + Swin2SR 超分</h4>
          <p>用混淆矩阵和真实感打分挑出最优图，再用正反对称超分把 256p 无损放大到 1024p。</p>
          <div class="dept-file">dreamwarp/scorer.py · pixel_sr.py</div>
        </div>
        <div class="dept-card">
          <span class="dept-tag">部门 4 · 扩景与景深</span>
          <h4>多分辨率外绘 + 色彩/深度</h4>
          <p>支持 <code>1:1 / 16:9 / 4:3 / 3:4</code> 无边框外绘与多传送门空间树，再为每幕配对齐的灰白景深图。</p>
          <div class="dept-file">sdxl_zoom.py · color_transfer.py · depth.py</div>
        </div>
        <div class="dept-card">
          <span class="dept-tag">部门 5 · 画廊与影院</span>
          <h4>WebGL2 艺术画廊 &amp; 在线展厅</h4>
          <p>36,000 星尘粒子画廊、60fps 2.5D 放映厅、Shift 波动魔镜与无边框纵向滚动星图，以及 21.33 MB WebP 在线展厅自动打包。</p>
          <div class="dept-file">cinema_gallery.html · app.js · build_gh_pages.py</div>
        </div>
      </div>
    </section>

    <section class="card" id="ch3">
      <h2>3. 五大核心原理拆解（循序渐进版）</h2>

      <h3 id="ch3-1">3.1 一画双意的秘密：为什么要“像素空间多视角扩散”？</h3>
      <p>
        想象<strong>两位画师合画一张草稿纸</strong>：画师甲正向看纸，每一步往“雪山村落”改一笔；画师乙把同一张草稿倒转 180°（或做别的魔术变换），每一步往“白须老人”改一笔，然后再把乙的修改反变换回来，两人取平均值落笔。几十步后，这张图就同时藏进了两个毫无违和感的世界。
      </p>
      <div class="callout why">
        <div class="callout-title">⚙️ 为什么不能用常见的 Stable Diffusion 潜空间，而要用 DeepFloyd IF 像素空间？</div>
        常见扩散模型为了省显存，会把图片先压缩成一张极小的“密码本”（潜空间）。密码本里每个小格子负责原图一块 8×8 的不规则区域，<strong>旋转或对角翻折后格子对不上号</strong>，结果就是正面还行、变身后的第二视角直接糊成抽象画。DeepFloyd IF 直接在普通 RGB 像素画纸上画画，任何可逆像素变换都严丝合缝。
      </div>
      <div class="fig-row">
        <figure>
          <img src="{imgs['v1']}" alt="v1 潜空间伪影" />
          <figcaption>图 3-1（早期 v1 潜空间）：频繁压缩往返导致霓虹偏色与怪异细节</figcaption>
        </figure>
        <figure>
          <img src="{imgs['v3']}" alt="v3 像素空间" />
          <figcaption>图 3-2（切换 DeepFloyd IF 像素空间）：正反两面均清晰自然（CLIP 达 34.8）</figcaption>
        </figure>
      </div>

      <h3 id="ch3-2">3.2 12+1 种魔术手法与自研 <code>luma_invert</code>（为什么旧反相会变鬼屋？）</h3>
      <p>项目把所有视错觉魔术（算子）分成三大类：</p>
      <ul>
        <li><strong>空间搬家类（不改颜色，只换位置）</strong>：<code>rotate180</code>（颠倒）、<code>flip_v</code>（水面倒影）、<code>transpose</code>（对角线翻折）、<code>quad_swap</code>（2×2 滑块）、<code>roll_x_half</code>（横移卷轴）、<code>inner_circle</code>（内圆转盘）、<code>concentric_rings</code>（三环密码锁）、<code>jigsaw</code>（4×4 拼图）。</li>
        <li><strong>视觉频域类（近看细节、远看轮廓）</strong>：<code>hybrid</code> —— 近看是细碎野花或气泡，退远虚焦（高斯低通滤波）立刻浮现猫头鹰或挂钟轮廓。</li>
        <li><strong>色彩变换类</strong>：<code>rgb_cycle</code>（红绿蓝通道轮换）、<code>color_invert</code>（经典反相 $1 - x$），以及我们自研的 <strong><code>luma_invert</code>（正交亮度反相）</strong>。</li>
      </ul>
      <div class="callout warn">
        <div class="callout-title">🚨 踩坑发现：普通反相为什么会把《枕中记》变成“荧光蓝鬼屋”？</div>
        在 RGB 里，高饱和朱红 <code>(0.90, 0.15, 0.10)</code> 经过 $1 - x$ 反相，数学上必然变成刺眼的<strong>荧光青色</strong> <code>(0.10, 0.85, 0.90)</code>。如果再由外绘把这股青色扩散到整间客舍，就会变成鬼屋。
      </div>
      <div class="callout ok">
        <div class="callout-title">✅ 解决之道：只翻亮度、不动色相的 <code>luma_invert</code></div>
        我们在归一化像素空间沿着“纯灰轴”做了一次镜面反射：$T(x) = x - 2\bar{{x}}\mathbf{{1}}$。它就像只把白天的阳光和黑夜的阴影对调，但<strong>红柱子依然保持暖红、金灯笼依然保持金色</strong>，同时数学上依然严格保正交（不破坏 AI 去噪规律）。
      </div>

      <div class="demo-box">
        <div class="demo-controls">
          <strong>🧪 交互小实验：体验两种反相对“朱红大殿”色板的影响</strong>
          <button class="demo-btn active" id="btnInvColor">普通 color_invert (1 - x)</button>
          <button class="demo-btn" id="btnInvLuma">自研 luma_invert (保色相)</button>
          <label>变换进度 α = <strong id="invAlphaVal">1.00</strong>
            <input type="range" id="invAlpha" min="0" max="1" step="0.02" value="1" />
          </label>
        </div>
        <div class="swatch-row">
          <div class="swatch" id="sw1">朱红宫殿柱子 (225, 42, 30)</div>
          <div class="swatch" id="sw2">暖金灯笼光晕 (242, 190, 85)</div>
          <div class="swatch" id="sw3">明亮日间天空 (235, 240, 248)</div>
        </div>
      </div>

      <div class="fig-row">
        <figure>
          <img src="{imgs['luma_cmp']}" alt="color_invert vs luma_invert 对比" />
          <figcaption>图 3-3：《枕中记》对比——上行原版 50%~59% 荧光青鬼屋；下行 <code>luma_invert</code> 降到 0.02% 且保住红柱</figcaption>
        </figure>
        <figure>
          <img src="{imgs['iter1']}" alt="Iter 1 强算子图集" />
          <figcaption>图 3-4：内圆转盘、三环密码锁与频域 Hybrid（近看瀑布、远看骷髅，C=0.967）</figcaption>
        </figure>
      </div>

      <h3 id="ch3-3">3.3 质检裁判（<code>scorer.py</code>）如何挑出“真变身、不鬼屋”的好图？</h3>
      <p>每次生成都会同时画出多组种子和多种算子（Stage I 多算子赛马），由升级后的 <strong>SigLIP-Base-384</strong> 充当质检裁判，看 4 个指标：</p>
      <ul>
        <li><strong>隐藏度 $C$ 与木桶短板 <code>Margin</code></strong>：把两张视角图和两句描述做成 <code>2×2</code> 打分矩阵。只要其中有一面变身后还像旧图，<code>Margin</code> 就会变负数；我们添加了 <strong><code>3.5 × Margin</code> 的负 Margin 强惩罚</strong>，直接淘汰“假变身”候选。</li>
        <li><strong>真实感锚点 + HSV 荧光惩罚</strong>：零成本顺带对比“自然古典油画”和“刺眼荧光伪影”两句锚点，加上荧光青/品红像素占比惩罚。</li>
        <li><strong>同故事算子防重复惩罚</strong>：长故事里同一算子每重复赢一次扣 <code>2.5</code> 分，避免 22 幕里连续出现三次 <code>rotate180</code>。</li>
      </ul>

      <div class="demo-box">
        <div class="demo-controls">
          <strong>🧪 交互小实验：点击切换“好变身” vs “单边没变身”，看裁判怎么判</strong>
          <button class="demo-btn active" id="btnMatGood">真变身（《桃花源记》Margin +11.68）</button>
          <button class="demo-btn" id="btnMatBad">单边翻车（旧《枕中记》Margin -3.73）</button>
        </div>
        <div id="matContainer"></div>
      </div>

      <h3 id="ch3-4">3.4 从 256p 到 1024p 无缝大世界：对称超分与“透明描图纸”外绘</h3>
      <p>魔术画师输出的图只有 <code>256×256</code>，直接塞进 <code>1024×1024</code> 大画面会显得中心模糊、四周有方框。我们分两步完美衔接：</p>
      <ol>
        <li><strong>Swin2SR 4× 对称超分（<code>pixel_sr.py</code>）</strong>：先把原图 $I$ 放大 4 倍，再把变换图 $T(I)$ 也放大 4 倍并反变换回来，两张取平均：$I_{{1024}} = \frac{{1}}{{2}}(\text{{SR}}(I) + T^{{-1}}(\text{{SR}}(T(I))))$，确保超分后视错觉误差小于 $10^{{-6}}$。</li>
        <li><strong>M2 无边框外绘（<code>sdxl_zoom.py</code> + <code>color_transfer.py</code>）</strong>：用大范围羽化圆掩膜让 SDXL 往外自然续画；再按 6 层粗细频段做<strong>拉普拉斯金字塔融合</strong>（就像 6 张不同粗细的透明描图纸叠加，粗色块渐变、细笔触各自对接）；遇到反相算子时<strong>只对齐亮度 <code>alpha_l=0.50</code>、压低色度 <code>alpha_ab=0.12</code></strong>，防止反相色传染到外面。</li>
      </ol>
      <figure>
        <img src="{imgs['frameless']}" alt="M0~M3 无边框消融对比" />
        <figcaption>图 3-5：四路消融实验——左起原版 256p 有明显方框，M2（金字塔无边框）接缝彻底消失且中心保真</figcaption>
      </figure>

      <h3 id="ch3-5">3.5 浏览器里的 60fps 2.5D 交互影院（<code>web/</code>）</h3>
      <ul>
        <li><strong>2.5D 定格展演与 POM 立体视差</strong>：<code>depth.py</code> 用 Depth Anything V2 给每张图算出黑白景深图，WebGL2 片元着色器以<strong>权重驱动的 1.6% 过采样 + 8 步射线步进</strong>稳跑 60fps，彻底消除旧 <code>borderGuard</code> 造成的边框带扭曲（权重为 0 时返回原始 <code>uv</code>，关闭/转场取景逐像素一致）。放映厅「✨ 2.5D 定格展演」默认开启，只在静止定格时生效并提示「在画面上移动鼠标观看 2.5D 效果」；倒计时归零后若鼠标仍在画布上会等待鼠标离开才进入下一幕；<code>align_zoom_depth_maps</code> 保证缩放边界深度连续不裂边（法线浮雕打光默认关闭，可按需开启）。</li>
        <li><strong><code>target_texture</code> 终态零跳变融合</strong>：核心段在 $\alpha \in [0.88, 1.0]$ 平滑锁定融合到精确的 <code>stage_{{i+1}}.png</code>，消除实时近似算子切换时的微小跳变。</li>
        <li><strong>艺术画廊与多画幅放映厅</strong>：<code>cinema_gallery.html</code> 以 <strong>36,000 颗星尘粒子</strong>呈现 B612 星球与 8 重梦境变形；放映厅支持 <code>1:1 / 16:9 / 4:3 / 3:4</code> 自适应画幅、入场模式选择遮罩；分叉口圆形水波魔镜仅在剧情分叉处可用，提示「按住 Shift 打开魔镜」，指针靠近分叉点才实时预览对应分支（结局处不提示）；右侧<strong>无边框纵向滚动剧情星图</strong>采用大号发光星辰徽章、清晰大字号标题与星尘/星云背景，支持折叠章节展开、点击蓝色已探索星辰快速倒序回溯与终章自回归流式尾声；另有开发模式收纳与 LRU 96 纹理显存回收。</li>
      </ul>
    </section>

    <section class="card" id="ch4">
      <h2>4. 长故事如何讲得有因果？（4 幕 → 22 幕 → 56 幕多结局空间树）</h2>
      <p>如果把 22 幕全挤在魔术核里，故事会变成一堆无意义的风景名词。我们采用<strong>“3K + 1 拓扑 + 叙事分层”</strong>让长故事既能变魔术、又有起承转合：</p>
      <div class="svg-wrap">
        <svg viewBox="0 0 980 125" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg" style="font-family: sans-serif;">
          <rect x="10" y="25" width="140" height="72" rx="12" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
          <text x="80" y="55" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">S0 放大引入</text>
          <text x="80" y="76" text-anchor="middle" font-size="11" fill="#475569">人物+动作+信物</text>
          <line x1="150" y1="61" x2="188" y2="61" stroke="#0284c7" stroke-width="2"/>
          <rect x="190" y="25" width="165" height="72" rx="12" fill="#ede9fe" stroke="#7c3aed" stroke-width="2"/>
          <text x="272" y="55" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">S1 ↔ S2 核心魔术 1</text>
          <text x="272" y="76" text-anchor="middle" font-size="11" fill="#475569">单主体标志性意象</text>
          <line x1="355" y1="61" x2="393" y2="61" stroke="#0284c7" stroke-width="2"/>
          <rect x="395" y="25" width="175" height="72" rx="12" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
          <text x="482" y="55" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">S3 双传送门桥接</text>
          <text x="482" y="76" text-anchor="middle" font-size="11" fill="#475569">左圆出 S2 → 右圆进 S4</text>
          <line x1="570" y1="61" x2="608" y2="61" stroke="#0284c7" stroke-width="2"/>
          <rect x="610" y="25" width="165" height="72" rx="12" fill="#ede9fe" stroke="#7c3aed" stroke-width="2"/>
          <text x="692" y="55" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">S4 ↔ S5 核心魔术 k</text>
          <text x="692" y="76" text-anchor="middle" font-size="11" fill="#475569">可循环扩至 7 核 22 幕</text>
          <line x1="775" y1="61" x2="813" y2="61" stroke="#0284c7" stroke-width="2"/>
          <rect x="815" y="25" width="150" height="72" rx="12" fill="#d1fae5" stroke="#059669" stroke-width="2"/>
          <text x="890" y="55" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">S_last 拉远收尾</text>
          <text x="890" y="76" text-anchor="middle" font-size="11" fill="#475569">信物呼应+结局动作</text>
        </svg>
      </div>
      <table>
        <thead><tr><th>舞台类型</th><th>负责画师 &amp; 分辨率</th><th>写作规则</th><th>为什么这样分工？</th></tr></thead>
        <tbody>
          <tr><td><strong>起承转合幕</strong><br>(S0 / 双门桥接 / 结尾)</td><td>SDXL Inpaint<br><code>1024×1024</code></td><td><strong>必须写清人物 + 动词 + 因果信物</strong>（&ge; 12 词）</td><td>没有双视角冲突，大画幅能稳稳表现动作和故事因果</td></tr>
          <tr><td><strong>视错觉核心幕</strong><br>(每组变身两侧)</td><td>DeepFloyd IF<br><code>64×64 → 256×256</code></td><td><strong>精简单主体</strong>（10~22 词），两侧核心名词互斥</td><td>64p 像素级联立方程越聚焦越稳，不易画崩</td></tr>
        </tbody>
      </table>
      <p><code>director.py</code> 还会强制检查 <code>causal_props</code>（比如青花瓷枕、黄粱陶锅、油纸伞）是否在开场、中段和结局反复出现，确保长故事有头有尾。</p>
      <div class="callout ok">
        <div class="callout-title">🌌 v5.0 → v6.0 空间树与超长分片组装：从线性 22 幕到 56 幕 13 星域 6 结局</div>
        通过 <code>multi_portal_outpaint</code>，单张全景图可以在不同偏心坐标同时嵌入多个支线入口传送门（如《小王子》撒哈拉全景同时藏入麦田、古井与 B612 纸鹤），点击即可一镜 <code>zoom_in</code> 直钻对应支线；再配合分片编译与组装（<code>build_little_prince_odyssey56.py</code> + <code>assemble_little_prince_odyssey56.py</code>），实现跨越 13 座星域、56 幕连续变换、携带「掌灯人微光」与「狐狸的秘密」解锁 6 重命运结局的超长交互编年史。
      </div>
    </section>

    <section class="card" id="ch5">
      <h2>5. 踩坑与打磨：九个阶段的完整演进</h2>
      <div class="timeline">
        <div class="tl-item"><strong>阶段 1（v1/v2 → v3）</strong>：放弃 SD 1.5 潜空间偏色糊画，改用 DeepFloyd IF 像素空间 + SDXL 外绘，T5-XXL 改 GPU 2 秒极速编码。</div>
        <div class="tl-item"><strong>阶段 2（Iter 1）</strong>：淘汰无力/崩坏的 <code>wave/vortex</code>，引入 <code>inner_circle / concentric_rings / hybrid</code> 与混淆矩阵 $C / \text{{Margin}}$ 度量。</div>
        <div class="tl-item"><strong>阶段 3（Iter 2 &amp; 3）</strong>：接入网页端自定义 LLM 导演、<code>Depth Anything V2</code> + 纯片元 8 步 POM 视差、X-Ray 透视和直接拧动交互。</div>
        <div class="tl-item"><strong>阶段 4（v4）</strong>：部署 Swin2SR 4× 对称超分 + M2 拉普拉斯金字塔无边框外绘 + WebGL2 缩放闪帧修复（跳变 MAE <code>20.65 → 0.22</code>）。</div>
        <div class="tl-item"><strong>阶段 5（v5）</strong>：裁判升级 SigLIP-Base-384，新增 4 大高稳双射算子 + Stage I 赛马；启用 SDPA 真 Batch 并行（提速 <strong>2.19×</strong> 零画质损失）。</div>
        <div class="tl-item"><strong>阶段 6（v6 / v3.x）</strong>：自研 <code>luma_invert</code> + 负 Margin 强惩罚消灭荧光鬼屋；<code>target_texture</code> 消除跨幕跳变；防残缺人体四层护栏与交互式剧情星图手账上线。</div>
        <div class="tl-item"><strong>阶段 7（v5.0）</strong>：回归纯净光学核心，推出 <code>2.6×–2.8×</code> 偏心多传送门空间树、<code>K=3</code> 三视角核心与零退化 SDXL 域对齐，实现主流程零 PPT 切屏。</div>
        <div class="tl-item"><strong>阶段 8（v5.2）</strong>：升级电影艺术画廊主页（36,000 粒子 B612 星球、8 基调、4 算子原生展台、5 重画风帷幕）并重构放映厅「故事发展心流」侧栏。</div>
        <div class="tl-item"><strong>阶段 9（v6.0）</strong>：全链路支持 <code>16:9 / 4:3 / 3:4</code> 多分辨率、合成 13 星域 6 结局《小王子》史诗编年史，并发布 <code>gh-pages</code> 在线展厅。</div>
        <div class="tl-item"><strong>阶段 10（v6.1）</strong>：实现《小王子》<strong>66 段 · 0 硬切</strong>闭环；2.5D POM 升级均匀过采样防边缘畸变与自主运镜；放映厅上线入场模式遮罩、分叉口圆形水波魔镜与可折叠剧情星图，<code>gh-pages</code> 扩充至 17 部精选作品。</div>
        <div class="tl-item"><strong>阶段 11（v6.2 现行版）</strong>：AI 造梦工坊主页与 DeepSeek 续梦上线；着色器拆分 + 渐进贴图加载将首帧降至约 1.6s；2.5D 定格展演默认开启、按权重 1.6% 过采样修复边框扭曲并加入鼠标离开画布门控；魔镜改为「按住 Shift 打开魔镜 · 靠近分叉点预览」；剧情星图重构为无边框纵向滚动大号星辰星图。</div>
      </div>
    </section>

    <section class="card" id="ch6">
      <h2>6. 快速上手与核心文件速查</h2>
      <details open>
        <summary>📌 常用启动、验收与打包命令（点击展开/收起）</summary>
        <pre># 1. 在线免安装体验（GitHub Pages 精选展厅）
https://hezy116.github.io/DreamWarp/

# 2. 启动带 AI 故事导演与全部 54 部展品的本地服务
python DreamWarp/scripts/serve_web.py
# 然后访问 http://localhost:8000/web/cinema_gallery.html

# 3. 运行全量展品、DAG 可达性与 DOM 契约验收
python DreamWarp/scripts/verify_phase2.py

# 4. 重新构建方案 A 在线展厅 WebP 静态包
python DreamWarp/scripts/build_gh_pages.py --out dist_gh_pages</pre>
      </details>
      <details>
        <summary>📂 核心源码模块速查表</summary>
        <table>
          <thead><tr><th>文件路径</th><th>职责简述</th></tr></thead>
          <tbody>
            <tr><td><code>dreamwarp/director.py</code></td><td>双阶段故事架构师、4–56 幕拓扑、语义路由与因果信物审计</td></tr>
            <tr><td><code>dreamwarp/if_anagrams.py</code></td><td>12+1 视错觉算子（含 <code>luma_invert</code>、<code>K=3</code>）、SDPA 真 Batch 像素扩散</td></tr>
            <tr><td><code>dreamwarp/scorer.py</code></td><td>SigLIP-Base-384 打分、负 Margin 强惩罚（3.5×）、HSV 防荧光惩罚</td></tr>
            <tr><td><code>dreamwarp/pixel_sr.py</code></td><td>Swin2SR 4× 对称融合超分与 K 向交集投影</td></tr>
            <tr><td><code>dreamwarp/sdxl_zoom.py</code> · <code>color_transfer.py</code></td><td>偏心无边框外绘、多传送门空间树、6 层金字塔融合与局部 Lab 对齐</td></tr>
            <tr><td><code>dreamwarp/compiler.py</code> · <code>depth.py</code></td><td>多核/分叉流水线、SDXL 零退化精修、2.5D 深度生成与缩放对齐</td></tr>
            <tr><td><code>web/cinema_gallery.html</code> · <code>cinema_reel.js</code></td><td>艺术画廊主页、36k 星尘星球变形、8 基调与原生算子展台</td></tr>
            <tr><td><code>web/index.html</code> · <code>app.js</code> · <code>shader.js</code></td><td>60fps WebGL2 放映厅、多画幅自适应、默认开启的 2.5D 定格展演与 Shift 魔镜</td></tr>
            <tr><td><code>web/storymap.js</code> · <code>mechanisms.js</code> · <code>freeform.js</code></td><td>无边框纵向滚动大字号剧情星图、通用画布物理机关、Shift/右键波动魔镜与拟音</td></tr>
            <tr><td><code>scripts/build_gh_pages.py</code> · <code>verify_phase2.py</code></td><td>WebP 轻量静态展厅打包器与全链路验收脚本</td></tr>
          </tbody>
        </table>
      </details>
    </section>
  </main>
</div>

<div class="lightbox" id="lightbox"><img id="lightboxImg" alt="放大预览" /></div>

<script>
(() => {{
  // 1. Light/Dark theme toggle
  const themeBtn = document.getElementById("themeBtn");
  themeBtn.addEventListener("click", () => {{
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "light" : "dark");
    themeBtn.textContent = isDark ? "🌙 夜间" : "☀️ 日间";
  }});

  // 2. Click-to-zoom lightbox
  const lb = document.getElementById("lightbox");
  const lbImg = document.getElementById("lightboxImg");
  document.querySelectorAll("figure img").forEach((im) => {{
    im.addEventListener("click", () => {{
      lbImg.src = im.src;
      lb.classList.add("open");
    }});
  }});
  lb.addEventListener("click", () => lb.classList.remove("open"));

  // 3. Interactive color_invert vs luma_invert demo
  let invMode = "color";
  const btnC = document.getElementById("btnInvColor");
  const btnL = document.getElementById("btnInvLuma");
  const rng = document.getElementById("invAlpha");
  const rngVal = document.getElementById("invAlphaVal");
  const baseCols = [
    {{ el: document.getElementById("sw1"), name: "朱红宫殿柱子", rgb: [225, 42, 30] }},
    {{ el: document.getElementById("sw2"), name: "暖金灯笼光晕", rgb: [242, 190, 85] }},
    {{ el: document.getElementById("sw3"), name: "明亮日间天空", rgb: [235, 240, 248] }},
  ];
  function updateSwatches() {{
    const a = parseFloat(rng.value);
    rngVal.textContent = a.toFixed(2);
    for (const c of baseCols) {{
      const [r0, g0, b0] = c.rgb.map((v) => v / 255);
      let rt, gt, bt;
      if (invMode === "color") {{
        rt = 1 - r0; gt = 1 - g0; bt = 1 - b0;
      }} else {{
        const d = 1 - 2 * ((r0 + g0 + b0) / 3);
        rt = Math.max(0, Math.min(1, r0 + d));
        gt = Math.max(0, Math.min(1, g0 + d));
        bt = Math.max(0, Math.min(1, b0 + d));
      }}
      const rr = Math.round((r0 * (1 - a) + rt * a) * 255);
      const gg = Math.round((g0 * (1 - a) + gt * a) * 255);
      const bb = Math.round((b0 * (1 - a) + bt * a) * 255);
      c.el.style.backgroundColor = `rgb(${{rr}}, ${{gg}}, ${{bb}})`;
      c.el.textContent = `${{c.name}} → RGB(${{rr}}, ${{gg}}, ${{bb}})`;
    }}
  }}
  btnC.onclick = () => {{ invMode = "color"; btnC.classList.add("active"); btnL.classList.remove("active"); updateSwatches(); }};
  btnL.onclick = () => {{ invMode = "luma"; btnL.classList.add("active"); btnC.classList.remove("active"); updateSwatches(); }};
  rng.oninput = updateSwatches;
  updateSwatches();

  // 4. Interactive Confusion Matrix demo
  const btnMG = document.getElementById("btnMatGood");
  const btnMB = document.getElementById("btnMatBad");
  const matBox = document.getElementById("matContainer");
  function renderMat(good) {{
    if (good) {{
      matBox.innerHTML = `
        <table class="matrix-mini">
          <tr><th>视角 \\ 描述</th><th>描述 P0（稻田）</th><th>描述 P1（扁舟）</th></tr>
          <tr><th>视角 V0（原图）</th><td class="diag-cell">24.84</td><td>10.38</td></tr>
          <tr><th>视角 V1（翻折）</th><td>10.62</td><td class="diag-cell">22.30</td></tr>
        </table>
        <p><strong>结论：</strong>两行都是“自己人分数最高”（V0: 24.84 &gt; 10.38；V1: 22.30 &gt; 10.62），最小间隔 <strong>Margin = +11.68</strong>，隐藏度 C = 0.986，顺利放行！</p>
      `;
    }} else {{
      matBox.innerHTML = `
        <table class="matrix-mini">
          <tr><th>视角 \\ 描述</th><th>描述 P0（瓷枕）</th><th>描述 P1（宫殿）</th></tr>
          <tr><th>视角 V0（原图）</th><td class="diag-cell">24.62</td><td>16.05</td></tr>
          <tr><th>视角 V1（转盘）</th><td class="bad-cell">21.73 (误认!)</td><td>17.99</td></tr>
        </table>
        <p><strong>结论：</strong>第 2 行转完后反而更像旧描述“瓷枕”（21.73 &gt; 17.99），短板 <strong>Margin = -3.73</strong>，新裁判直接按 <code>3.5 × Margin</code> 重罚淘汰！</p>
      `;
    }}
  }}
  btnMG.onclick = () => {{ btnMG.classList.add("active"); btnMB.classList.remove("active"); renderMat(true); }};
  btnMB.onclick = () => {{ btnMB.classList.add("active"); btnMG.classList.remove("active"); renderMat(false); }};
  renderMat(true);
}})();
</script>
</body>
</html>
"""


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Build standalone DreamWarp HTML architecture guide.")
    parser.add_argument("--outputs-dir", type=Path, default=repo_root / "outputs")
    parser.add_argument("--out", type=Path, default=repo_root / "docs" / "DreamWarp_Architecture_Guide.html")
    parser.add_argument("--max-width", type=int, default=1100)
    parser.add_argument("--quality", type=int, default=84)
    args = parser.parse_args()

    imgs: Dict[str, str] = {}
    for key, rel in IMAGE_SPECS.items():
        fp = args.outputs_dir / rel
        if not fp.exists():
            raise FileNotFoundError(f"Missing guide image '{key}': {fp}")
        imgs[key] = encode_webp_b64(fp, max_width=args.max_width, quality=args.quality)

    html = build_html(imgs)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf-8")
    size_mb = args.out.stat().st_size / (1024 * 1024)
    print(f"Built {args.out.resolve()} ({size_mb:.2f} MB, {len(imgs)} embedded WebP figures)")


if __name__ == "__main__":
    main()
