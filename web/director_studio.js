/**
 * DreamWarp Director Studio — Transparent, human-editable Pass 1/2 Storyboard Workbench.
 * Exposes window.DreamDirectorStudio.
 */
(function () {
  "use strict";

  const ALL_OPS = [
    "zoom_in",
    "zoom_out",
    "dual_portal_out",
    "dual_portal_in",
    "rotate180",
    "rotate90",
    "flip_v",
    "luma_invert",
    "color_invert",
    "transpose",
    "quad_swap",
    "roll_x_half",
    "rgb_cycle",
    "inner_circle",
    "concentric_rings",
    "hybrid",
    "jigsaw",
    "transition",
  ];

  const SPATIAL_SET = new Set(["zoom_in", "zoom_out", "dual_portal_out", "dual_portal_in"]);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function wordCount(str) {
    const m = String(str || "").match(/[a-zA-Z]+/g);
    return m ? m.length : 0;
  }

  function fieldInput(labelText, val, onInput, placeholder) {
    const wrap = el("label", "dir-field");
    wrap.appendChild(el("span", "dir-field-lbl", labelText));
    const inp = document.createElement("input");
    inp.type = "text";
    inp.value = val || "";
    if (placeholder) inp.placeholder = placeholder;
    inp.addEventListener("input", () => onInput(inp.value));
    wrap.appendChild(inp);
    return wrap;
  }

  function renderBibleBox(storyBible, callbacks) {
    if (!storyBible || typeof storyBible !== "object") return null;
    const box = el("div", "dir-bible-box");
    const head = el("div", "dir-bible-head");
    head.appendChild(el("strong", "", "📜 Pass 1 · 故事圣经（Story Bible · 可直接修改后重排分镜）"));
    if (typeof callbacks.onGenerateFromBible === "function") {
      const btn = el("button", "btn primary dir-mini-btn", "② 按此圣经生成/重排分镜 (Pass 2)");
      btn.type = "button";
      btn.addEventListener("click", () => callbacks.onGenerateFromBible(storyBible));
      head.appendChild(btn);
    }
    box.appendChild(head);

    const grid = el("div", "dir-bible-grid");
    grid.appendChild(
      fieldInput("主角设定 (protagonist)", storyBible.protagonist || "", (v) => {
        storyBible.protagonist = v;
      })
    );
    grid.appendChild(
      fieldInput("统一画风圣经 (visual_bible)", storyBible.visual_bible || "", (v) => {
        storyBible.visual_bible = v;
      })
    );
    grid.appendChild(
      fieldInput(
        "核心因果信物 (causal_props 逗号分隔)",
        Array.isArray(storyBible.causal_props) ? storyBible.causal_props.join(", ") : "",
        (v) => {
          storyBible.causal_props = v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        }
      )
    );
    const arc = storyBible.emotional_arc || {};
    storyBible.emotional_arc = arc;
    grid.appendChild(
      fieldInput("三幕弧线 · 起/承/转", [arc.act1_setup || "", arc.act2_conflict || "", arc.act3_resolution || ""].join(" | "), (v) => {
        const parts = v.split("|").map((s) => s.trim());
        arc.act1_setup = parts[0] || "";
        arc.act2_conflict = parts[1] || "";
        arc.act3_resolution = parts[2] || "";
      })
    );
    box.appendChild(grid);
    return box;
  }

  function renderStageCard(st, idxPrefix, onChange) {
    const card = el("div", "dir-stage-card");
    const head = el("div", "dir-stage-head");
    const titleSpan = el("span", "", `${idxPrefix} · ${st.label || "Stage"}`);
    const wcBadge = el("span", "dir-wc-badge", `${wordCount(st.prompt)} words`);
    head.appendChild(titleSpan);
    head.appendChild(wcBadge);
    card.appendChild(head);

    card.appendChild(
      fieldInput("标题 (label)", st.label || "", (v) => {
        st.label = v;
        titleSpan.textContent = `${idxPrefix} · ${v || "Stage"}`;
        onChange();
      })
    );
    card.appendChild(
      fieldInput("字幕 (subtitle)", st.subtitle || "", (v) => {
        st.subtitle = v;
        onChange();
      })
    );
    card.appendChild(
      fieldInput("节奏标签 (action_beat)", st.action_beat || "", (v) => {
        st.action_beat = v;
        onChange();
      })
    );

    const beatsWrap = el("label", "dir-field");
    beatsWrap.appendChild(el("span", "dir-field-lbl", "多节拍台词 (narration_beats 每行一句)"));
    const beatsTa = el("textarea", "dir-beats-edit");
    beatsTa.rows = 2;
    beatsTa.value = Array.isArray(st.narration_beats) ? st.narration_beats.join("\n") : "";
    beatsTa.addEventListener("input", () => {
      const lines = beatsTa.value
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      st.narration_beats = lines.length ? lines : undefined;
      onChange();
    });
    beatsWrap.appendChild(beatsTa);
    card.appendChild(beatsWrap);

    const pWrap = el("label", "dir-field");
    pWrap.appendChild(el("span", "dir-field-lbl", "英文生成提示词 (prompt)"));
    const ta = el("textarea", "dir-prompt-edit");
    ta.rows = 3;
    ta.value = st.prompt || "";
    ta.addEventListener("input", () => {
      st.prompt = ta.value;
      wcBadge.textContent = `${wordCount(ta.value)} words`;
      onChange();
    });
    pWrap.appendChild(ta);
    card.appendChild(pWrap);
    return card;
  }

  function renderTransitionCard(tr, idxLabel, onChange) {
    const card = el("div", "dir-trans-card");
    const top = el("div", "dir-trans-head", `${idxLabel} 算子/镜头`);
    card.appendChild(top);

    const sel = document.createElement("select");
    sel.className = "dir-trans-sel";
    const curType = String(tr.type || "rotate180");
    if (!ALL_OPS.includes(curType)) ALL_OPS.push(curType);
    ALL_OPS.forEach((op) => {
      const o = document.createElement("option");
      o.value = op;
      o.textContent = op;
      if (op === curType) o.selected = true;
      sel.appendChild(o);
    });
    card.appendChild(sel);

    const paramsWrap = el("div", "dir-trans-params");
    function rebuildParams() {
      paramsWrap.innerHTML = "";
      const t = tr.type;
      if (SPATIAL_SET.has(t)) {
        const c = Array.isArray(tr.center) && tr.center.length === 2 ? tr.center : [0.5, 0.5];
        tr.center = [Number(c[0]), Number(c[1])];
        tr.scale = Number(tr.scale || 2.8);

        const sLbl = el("label", "dir-mini-num");
        sLbl.appendChild(el("span", "", "scale"));
        const sIn = document.createElement("input");
        sIn.type = "number";
        sIn.step = "0.1";
        sIn.min = "1.4";
        sIn.max = "3.4";
        sIn.value = String(tr.scale);
        sIn.addEventListener("input", () => {
          tr.scale = Number(sIn.value) || 2.8;
          onChange();
        });
        sLbl.appendChild(sIn);
        paramsWrap.appendChild(sLbl);

        const xLbl = el("label", "dir-mini-num");
        xLbl.appendChild(el("span", "", "cx"));
        const xIn = document.createElement("input");
        xIn.type = "number";
        xIn.step = "0.02";
        xIn.min = "0.15";
        xIn.max = "0.85";
        xIn.value = String(tr.center[0]);
        xIn.addEventListener("input", () => {
          tr.center[0] = Number(xIn.value) || 0.5;
          onChange();
        });
        xLbl.appendChild(xIn);
        paramsWrap.appendChild(xLbl);

        const yLbl = el("label", "dir-mini-num");
        yLbl.appendChild(el("span", "", "cy"));
        const yIn = document.createElement("input");
        yIn.type = "number";
        yIn.step = "0.02";
        yIn.min = "0.15";
        yIn.max = "0.85";
        yIn.value = String(tr.center[1]);
        yIn.addEventListener("input", () => {
          tr.center[1] = Number(yIn.value) || 0.5;
          onChange();
        });
        yLbl.appendChild(yIn);
        paramsWrap.appendChild(yLbl);
      } else if (t === "transition") {
        paramsWrap.appendChild(
          fieldInput("filter", tr.transition_name || "ot_particles", (v) => {
            tr.transition_name = v;
            onChange();
          })
        );
      } else {
        const lk = el("label", "dir-chk-inline");
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = Boolean(tr.lock_op);
        chk.addEventListener("change", () => {
          tr.lock_op = chk.checked;
          onChange();
        });
        lk.appendChild(chk);
        lk.appendChild(el("span", "", "锁定算子 (lock_op)"));
        paramsWrap.appendChild(lk);
      }
    }
    sel.addEventListener("change", () => {
      tr.type = sel.value;
      rebuildParams();
      onChange();
    });
    rebuildParams();
    card.appendChild(paramsWrap);
    return card;
  }

  function renderVisualTab(sb, onChange) {
    const wrap = el("div", "dir-visual-wrap");
    if (!sb) {
      wrap.appendChild(el("div", "dir-empty-hint", "请先输入故事并点击「✨ AI 一键两步编排」，或点击「📂 载入当前作品剧本」查看与修改已有剧本。"));
      return wrap;
    }

    // Global storyboard metadata bar
    const meta = el("div", "dir-global-bar");
    meta.appendChild(
      fieldInput("作品标题 (title)", sb.title || "", (v) => {
        sb.title = v;
        onChange();
      })
    );
    meta.appendChild(
      fieldInput("故事 ID (id)", sb.id || "", (v) => {
        sb.id = v;
        onChange();
      })
    );
    meta.appendChild(
      fieldInput("风格标识 (style)", sb.style || "monument_valley", (v) => {
        sb.style = v;
        onChange();
      })
    );
    meta.appendChild(
      fieldInput("统一视觉圣经 (visual_bible)", sb.visual_bible || "", (v) => {
        sb.visual_bible = v;
        onChange();
      })
    );
    const palLbl = el("label", "dir-chk-inline");
    const palChk = document.createElement("input");
    palChk.type = "checkbox";
    palChk.checked = Boolean(sb.skip_palette_anchor);
    palChk.addEventListener("change", () => {
      sb.skip_palette_anchor = palChk.checked;
      onChange();
    });
    palLbl.appendChild(palChk);
    palLbl.appendChild(el("span", "", "保留独立昼夜色温 (skip_palette_anchor)"));
    meta.appendChild(palLbl);
    wrap.appendChild(meta);

    // Trunk stages + transitions
    const track = el("div", "dir-track");
    const stages = sb.stages || [];
    const transitions = sb.transitions || [];
    stages.forEach((st, i) => {
      track.appendChild(renderStageCard(st, `S${i}`, onChange));
      if (i < transitions.length) {
        track.appendChild(renderTransitionCard(transitions[i], `T${i}`, onChange));
      }
    });
    wrap.appendChild(track);

    // Branches (if tree/multi_portal storyboard)
    if (Array.isArray(sb.branches) && sb.branches.length > 0) {
      sb.branches.forEach((br, bi) => {
        const det = document.createElement("details");
        det.className = "dir-branch-section";
        if (bi === 0) det.open = true;
        const sum = document.createElement("summary");
        sum.textContent = `🌿 分支 ${br.id} (fork_stage=${br.fork_stage ?? "?"}) · ${br.choice_label || br.ending_title || ""}`;
        det.appendChild(sum);

        const bMeta = el("div", "dir-global-bar");
        bMeta.appendChild(
          fieldInput("入口文案 (choice_label)", br.choice_label || "", (v) => {
            br.choice_label = v;
            onChange();
          })
        );
        bMeta.appendChild(
          fieldInput("结局标题 (ending_title)", br.ending_title || "", (v) => {
            br.ending_title = v;
            onChange();
          })
        );
        det.appendChild(bMeta);

        const bTrack = el("div", "dir-track");
        const bStages = br.stages || [];
        const bTrans = br.transitions || [];
        bStages.forEach((bst, k) => {
          if (k < bTrans.length) {
            bTrack.appendChild(renderTransitionCard(bTrans[k], `${br.id}.T${k}`, onChange));
          }
          bTrack.appendChild(renderStageCard(bst, `${br.id}.S${k}`, onChange));
        });
        det.appendChild(bTrack);
        wrap.appendChild(det);
      });
    }

    if (Array.isArray(sb.design_notes) && sb.design_notes.length > 0) {
      wrap.appendChild(el("div", "dir-notes", `设计说明：${sb.design_notes.join(" | ")}`));
    }
    return wrap;
  }

  function renderJsonTab(sb, callbacks) {
    const wrap = el("div", "dir-json-wrap");
    const ta = document.createElement("textarea");
    ta.className = "dir-json-ta";
    ta.rows = 16;
    ta.value = sb ? JSON.stringify(sb, null, 2) : "{}";

    const bar = el("div", "dir-json-bar");
    const applyBtn = el("button", "btn primary dir-mini-btn", "✔ 应用 JSON 修改并同步到卡片");
    applyBtn.type = "button";
    const fmtBtn = el("button", "btn secondary dir-mini-btn", "✨ 格式化");
    fmtBtn.type = "button";
    const errEl = el("span", "dir-json-err", "");

    applyBtn.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(ta.value);
        errEl.textContent = "";
        if (typeof callbacks.onReplaceStoryboard === "function") {
          callbacks.onReplaceStoryboard(parsed);
        }
      } catch (e) {
        errEl.textContent = `JSON 解析失败: ${e.message}`;
      }
    });
    fmtBtn.addEventListener("click", () => {
      try {
        ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
        errEl.textContent = "";
      } catch (e) {
        errEl.textContent = `JSON 格式错误: ${e.message}`;
      }
    });

    bar.appendChild(applyBtn);
    bar.appendChild(fmtBtn);
    bar.appendChild(errEl);
    wrap.appendChild(bar);
    wrap.appendChild(ta);
    return wrap;
  }

  function renderTraceTab(trace, audit) {
    const wrap = el("div", "dir-trace-box");

    // Audit Summary
    const auditSec = el("div", "dir-audit-grid");
    if (audit) {
      const statusBadge = el(
        "div",
        `dir-badge ${audit.valid ? "ok" : "err"}`,
        audit.valid ? `✅ 结构校验通过 (${audit.stage_count} 幕 · ${audit.branch_count} 分支)` : `❌ 校验失败: ${audit.error}`
      );
      auditSec.appendChild(statusBadge);
      if (audit.narrative) {
        const nar = audit.narrative;
        const nBadge = el(
          "div",
          `dir-badge ${nar.warnings && nar.warnings.length ? "warn" : "ok"}`,
          `开篇词数=${nar.opening_wc || 0} · 终幕词数=${nar.closing_wc || 0} · 信物=${(nar.causal_props || []).join("/") || "无"}`
        );
        auditSec.appendChild(nBadge);
      }
      (audit.core_audits || []).forEach((ca) => {
        const bad = Boolean(ca.human_safety_warning) || ca.overlap_jaccard > 0.35;
        auditSec.appendChild(
          el(
            "div",
            `dir-badge ${bad ? "warn" : "ok"}`,
            `${ca.scope}[${ca.index}] ${ca.op} · Jaccard=${ca.overlap_jaccard} · words=${ca.word_counts.join("/")}${
              ca.human_safety_warning ? " ⚠ " + ca.human_safety_warning : ""
            }`
          )
        );
      });
    } else {
      auditSec.appendChild(el("div", "dir-badge warn", "点击「✅ 校验剧本」可运行离线结构与词汇互斥审计。"));
    }
    wrap.appendChild(auditSec);

    // LLM Trace
    if (trace) {
      if (trace.options) {
        const optPre = el("pre", "dir-trace-pre", JSON.stringify(trace.options, null, 2));
        const dOpt = document.createElement("details");
        dOpt.open = true;
        const sOpt = document.createElement("summary");
        sOpt.textContent = "⚙ 本次编排传入参数 (Options)";
        dOpt.appendChild(sOpt);
        dOpt.appendChild(optPre);
        wrap.appendChild(dOpt);
      }
      [
        ["Pass 1 · 故事圣经 Prompt", trace.pass1],
        ["Pass 2 · 场景与转场 Prompt", trace.pass2],
      ].forEach(([title, p]) => {
        if (!p) return;
        const det = document.createElement("details");
        const sum = document.createElement("summary");
        sum.textContent = `${title}${p.model ? ` · ${p.model}` : ""}${p.latency_ms ? ` (${p.latency_ms}ms)` : ""}${
          p.attempts ? ` · attempts=${p.attempts}` : ""
        }`;
        det.appendChild(sum);
        if (p.system_prompt) {
          det.appendChild(el("div", "dir-trace-lbl", "System Prompt:"));
          det.appendChild(el("pre", "dir-trace-pre", p.system_prompt));
        }
        if (p.user_prompt) {
          det.appendChild(el("div", "dir-trace-lbl", "User Prompt:"));
          det.appendChild(el("pre", "dir-trace-pre", p.user_prompt));
        }
        wrap.appendChild(det);
      });
    } else {
      wrap.appendChild(el("div", "dir-empty-hint", "当前剧本为本地读取或尚未调用 LLM；通过「AI 一键两步编排」后可在此查看完整 System/User Prompt 与耗时。"));
    }
    return wrap;
  }

  let activeTab = "visual";

  function render(opts) {
    const container = opts.container;
    if (!container) return;
    const sb = opts.storyboard || null;
    const bible = opts.storyBible || (sb && sb.story_bible) || null;
    const trace = opts.trace || null;
    const audit = opts.audit || null;
    const onChange = typeof opts.onStoryboardChange === "function" ? opts.onStoryboardChange : () => {};

    container.innerHTML = "";

    const bibleBox = renderBibleBox(bible, opts);
    if (bibleBox) container.appendChild(bibleBox);

    const tabs = el("div", "dir-tabs");
    [
      ["visual", "🎬 场景与转场可视化编辑"],
      ["json", "🧾 完整 JSON 源码"],
      ["trace", "🔎 LLM 过程与质量审计"],
    ].forEach(([tid, label]) => {
      const btn = el("button", `dir-tab-btn${activeTab === tid ? " active" : ""}`, label);
      btn.type = "button";
      btn.addEventListener("click", () => {
        activeTab = tid;
        render(opts);
      });
      tabs.appendChild(btn);
    });
    container.appendChild(tabs);

    const body = el("div", "dir-tab-body");
    if (activeTab === "visual") {
      body.appendChild(renderVisualTab(sb, onChange));
    } else if (activeTab === "json") {
      body.appendChild(renderJsonTab(sb, opts));
    } else {
      body.appendChild(renderTraceTab(trace, audit));
    }
    container.appendChild(body);
  }

  window.DreamDirectorStudio = {
    render,
    setTab(tid) {
      activeTab = tid;
    },
  };
})();
