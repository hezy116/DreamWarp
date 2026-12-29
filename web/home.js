/* DreamWarp AI 造梦工坊主页逻辑（零依赖，兼容本地 serve_web.py 与 GitHub Pages 纯静态部署） */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const COLOR_MODE_KEY = "dreamwarp_color_mode";
  let homeSkyCtrl = null;

  const STYLE_LABELS = {
    watercolor_storybook: "📖 治愈水彩绘本",
    monument_valley: "🏛 纪念碑谷·等轴测",
    oil_painting: "🎨 古典写实油画",
    ukiyo_e_woodblock: "🌊 浮世绘木刻",
    ink_wash_scroll: "🖌 东方水墨长卷",
    custom: "✨ 自定义画风",
  };
  const STYLE_FALLBACK = {
    ghibli_watercolor: "watercolor_storybook",
    shinkai_ukiyoe: "ukiyo_e_woodblock",
  };
  const OP_LABELS = {
    zoom_in: "推近",
    zoom_out: "拉远",
    dual_portal_out: "双门拉远",
    dual_portal_in: "双门推近",
    rotate180: "倒转 180°",
    rotate90: "旋转 90°",
    flip_v: "上下镜像",
    luma_invert: "亮度反相",
    color_invert: "负片反色",
    transpose: "对角翻折",
    quad_swap: "四象限重组",
    roll_x_half: "横向卷轴",
    rgb_cycle: "三原色轮换",
    inner_circle: "内圆旋转",
    concentric_rings: "同心圆环",
    hybrid: "高频/低频双义",
    jigsaw: "拼图重组",
    transition: "转场",
  };
  const SPATIAL_OPS = new Set(["zoom_in", "zoom_out", "dual_portal_out", "dual_portal_in"]);
  const EST_MINUTES = { 4: 10, 5: 10, 7: 15, 10: 25, 13: 40, 16: 55, 22: 85 };

  // 输入框会随机轮换的小故事 / 印象 / 开头（也是「换个灵感」按钮的抽取池）
  const PLACEHOLDERS = [
    "我推开一扇吱呀作响的木门，门后是……",
    "雨夜里，我在一条地图上找不到的窄巷尽头推开了一家旧书店的门……",
    "盛夏午后，我推开悬崖木屋的雕花铁门，云海飘着一座向日葵玻璃花房……",
    "雨夜京都的石板街上，水洼里的灯笼倒影倒转成驶向云端的电车……",
    "粉彩云海之上，四块几何露台突然滑移重组，拼成通往灯塔的浮空阶梯……",
    "画师执青玉毛笔立在山水长卷前，墨迹化作千里青绿山河……",
    "小王子在沙漠里遇见一口会倒映星空的井。",
    "钟楼的钟声敲响第十三下，我才发现镜子里的人早已转过身去。",
    "雪夜、旧车站、一盏不肯熄灭的绿灯、口袋里发烫的钥匙。",
    "山的那边住着一条会写信的鲸鱼，它把信折成纸船寄给月亮。",
  ];

  const SAMPLES = [
    { id: "story_shadow_bookstore_monument", emoji: "🏛", title: "影之书店 · 纪念碑谷", badge: "🏛 纪念碑谷 · 7 幕", desc: "雨夜旧书店里的无封皮薄册，四象限滑移重组为火车站台的长椅。" },
    { id: "story_shadow_bookstore_ukiyoe", emoji: "🌊", title: "影之书店 · 浮世绘", badge: "🌊 浮世绘 · 7 幕", desc: "同一个故事，换成木刻版画与暖色灯笼的东方雨夜。" },
    { id: "story_watercolor_floating_garden_16x9", emoji: "🌻", title: "浮空花房 · 水彩 16:9", badge: "📖 水彩绘本 · 4 幕", desc: "盛夏午后推开悬崖木门，云海里的向日葵玻璃花房在昼夜翻转间点亮流萤。" },
    { id: "story_cyber_kyoto_rain_4x3", emoji: "🏮", title: "雨夜京都 · 空中电车", badge: "🌊 浮世绘 · 4 幕 4:3", desc: "积水石板街的灯笼倒影倒转成驶向云端的空中电车站台。" },
    { id: "story_monument_cloud_archipelago_16x9", emoji: "🏛", title: "云端群岛 · 16:9 纪念碑谷", badge: "🏛 纪念碑谷 · 4 幕", desc: "石桥回廊的四块几何露台滑移重组，拼成通往孤岛灯塔的浮空阶梯。" },
    { id: "story_little_prince_v5_spatial_tree", emoji: "🌹", title: "小王子：玫瑰、麦田与星井", badge: "🌹 三传送门 · 3 结局", desc: "B612 的玫瑰倒转成纸鹤，一镜拉远至撒哈拉三叉山谷，三条支线零切屏直钻。" },
    { id: "story_ink_scroll_nine_realms_22", emoji: "🖌", title: "山海长卷 · 22 幕史诗", badge: "🖌 东方水墨 · 22 幕", desc: "画师执青玉毛笔立于山水卷前，千里山河昼夜翻转，墨龙于九重梦境中醒来。" },
    { id: "story_little_prince_grand_odyssey_56", emoji: "👑", title: "小王子 · 十三星域与六重归途", badge: "👑 旗舰长片 · 66 段 6 结局", desc: "跨越 B612、六颗小行星、地球麦田雪峰与三重玫瑰归宿的零硬切长片。" },
  ];

  const LOADING_MSGS = [
    "正在理解你的梦境原料…",
    "正在补全梦境故事与视觉伏笔…",
    "正在编排故事圣经与分镜剧本…",
    "正在核对转场算子与画面 Prompt…",
  ];

  const state = {
    presets: [],
    activePresetId: null,
    activePresetForWatch: null,
    story: null,
    storyboard: null,
    audit: null,
    source: null,
    estimated: null,
    notice: "",
    backend: false,
    hasServerKey: false,
    loading: false,
    compileTimer: null,
    indexDemos: null,
    placeholderIdx: 0,
  };

  // ---------- small helpers ----------
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const deepCopy = (o) => JSON.parse(JSON.stringify(o));
  const norm = (s) => String(s || "").replace(/\s+/g, "").trim();

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function setStatus(msg, isErr) {
    const box = $("dreamStatus");
    if (!msg) { box.classList.add("hidden"); box.textContent = ""; return; }
    box.textContent = msg;
    box.classList.remove("hidden");
    box.classList.toggle("error", Boolean(isErr));
  }

  function setLoading(on) {
    state.loading = on;
    const btn = $("dreamGenerateBtn");
    btn.disabled = on;
    btn.textContent = on ? "✨ 正在造梦…" : "✨ 自动补全并生成梦境动画";
  }

  async function fetchJson(url, options, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 60000);
    try {
      const resp = await fetch(url, Object.assign({ signal: ctrl.signal }, options || {}));
      const text = await resp.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      if (!resp.ok) {
        const msg = (data && (data.error || data.message)) || `HTTP ${resp.status}`;
        throw new Error(msg);
      }
      if (!data) throw new Error("返回内容不是合法 JSON");
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function localizeAsset(style) {
    return STYLE_LABELS[style] ? style : (STYLE_FALLBACK[style] || "watercolor_storybook");
  }

  // ---------- option pills ----------
  function setupPillGroup(groupId, defaultVal, onChange) {
    const group = $(groupId);
    const pills = Array.from(group.querySelectorAll(".pill"));
    function activate(btn) {
      pills.forEach((p) => p.classList.toggle("active", p === btn));
      if (onChange) onChange();
    }
    pills.forEach((btn) => btn.addEventListener("click", () => activate(btn)));
    const initial = pills.find((p) => p.dataset[Object.keys(p.dataset)[0]] === defaultVal) || pills[0];
    if (initial) activate(initial);
  }

  function setPill(groupId, attr, value) {
    const group = $(groupId);
    if (!group) return;
    const pills = Array.from(group.querySelectorAll(".pill"));
    let target = pills.find((p) => p.dataset[attr] === String(value));
    if (!target && attr === "style") {
      const fb = STYLE_FALLBACK[value];
      if (fb) target = pills.find((p) => p.dataset.style === fb);
    }
    if (!target) return;
    pills.forEach((p) => p.classList.toggle("active", p === target));
  }

  function getStyle() {
    const a = document.querySelector("#styleOptions .pill.active");
    return a ? a.dataset.style : "watercolor_storybook";
  }
  function getStages() {
    const a = document.querySelector("#lengthOptions .pill.active");
    return a ? Number(a.dataset.stages) || 7 : 7;
  }
  function getAspect() {
    const a = document.querySelector("#aspectOptions .pill.active");
    return a ? a.dataset.aspect : "1:1";
  }
  function getTone() {
    const a = document.querySelector("#toneOptions .pill.active");
    return a ? a.dataset.tone : "治愈童话";
  }

  function collectOptions() {
    return {
      style_preset: getStyle(),
      custom_style: ($("customStyleInput").value || "").trim(),
      target_stages: getStages(),
      aspect_ratio: getAspect(),
      tone: getTone(),
      preferred_op: $("opSelect").value || "auto",
      core_mode: $("coreModeSelect").value || "k2",
      outpaint_scale: Number($("outpaintScaleSelect").value) || 2.8,
    };
  }

  function estimateMinutes(stages) {
    return EST_MINUTES[stages] || Math.max(8, Math.round(stages * 2.4));
  }

  function updateMeta() {
    const stages = getStages();
    const mins = estimateMinutes(stages);
    $("genMeta").textContent = `AI 续梦约 20 秒 · ${stages} 幕 GPU 渲染约 ${mins} 分钟`;
  }

  // ---------- API prefs (shared localStorage key with player's Story Director) ----------
  const API_CFG_KEY = "dreamwarp_api_cfg";
  function loadApiPrefs() {
    try {
      const raw = localStorage.getItem(API_CFG_KEY);
      if (!raw) return;
      const cfg = JSON.parse(raw);
      if (cfg.baseUrl) $("apiBaseUrl").value = cfg.baseUrl;
      if (cfg.model) $("apiModel").value = cfg.model;
      if (cfg.apiKey) $("apiKeyInput").value = cfg.apiKey;
    } catch (_) {}
  }
  function saveApiPrefs() {
    try {
      const prevRaw = localStorage.getItem(API_CFG_KEY);
      const prev = prevRaw ? JSON.parse(prevRaw) : {};
      const cfg = Object.assign({ provider: "deepseek" }, prev, {
        baseUrl: $("apiBaseUrl").value.trim(),
        model: $("apiModel").value.trim(),
        apiKey: $("apiKeyInput").value.trim(),
      });
      localStorage.setItem(API_CFG_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }
  function getApiPayload() {
    return {
      api_key: $("apiKeyInput").value.trim() || null,
      base_url: $("apiBaseUrl").value.trim() || null,
      model: $("apiModel").value.trim() || null,
      use_local_key: true,
    };
  }

  async function detectBackend() {
    const hint = $("apiHint");
    try {
      const r = await fetch("/api/config", { cache: "no-store" });
      if (!r.ok) throw new Error("no-api");
      const data = await r.json();
      if (!data || !data.ok) throw new Error("no-api");
      state.backend = true;
      if (!$("apiBaseUrl").value && data.default_base_url) $("apiBaseUrl").value = data.default_base_url;
      if (!$("apiModel").value && data.default_model) $("apiModel").value = data.default_model;
      const typedKey = $("apiKeyInput").value.trim();
      if (data.has_local_key && !typedKey) {
        state.hasServerKey = true;
        hint.textContent = "⏳ 已连接本地 serve_web.py，正在验证本机检测到的 LLM Key…";
        // Probe with a tiny request: local ~/.claude settings token may not be a valid LLM key.
        try {
          const probe = await fetchJson(
            "/api/test_key",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ use_local_key: true }),
            },
            14000
          );
          if (!probe || !probe.ok) throw new Error("key-invalid");
          hint.textContent = "✅ 已连接本地 serve_web.py 且 LLM 已连通：输入任意开头即可实时续梦并编排分镜。";
        } catch (probeErr) {
          state.hasServerKey = false;
          const reason = String((probeErr && probeErr.message) || probeErr).slice(0, 60);
          hint.textContent = `⚠ 已连接本地 serve_web.py，但本机检测到的 LLM Key 无法连通（${reason}）：请在下方填写有效 API Key 实时续梦；不填则输入输入框里随机提示的小故事，走示例缓存流程。`;
        }
      } else {
        state.hasServerKey = false;
        hint.textContent = data.has_local_key
          ? "✅ 已连接本地 serve_web.py：已填写 API Key，可直接实时续梦与编排分镜。"
          : "✅ 已连接本地 serve_web.py（未检测到本机 Key）：可在下方填写 API Key 实时续梦，或直接使用示例缓存。";
      }
    } catch (_) {
      state.backend = false;
      state.hasServerKey = false;
      hint.textContent = "📦 当前为纯静态展示模式（GitHub Pages）：实时续梦不可用，输入框会随机变换小故事，填一个即可体验示例缓存流程；本地运行 python scripts/serve_web.py 并配置 LLM Key 后即可实时续写任意故事。";
    }
  }

  // ---------- presets ----------
  function updatePresetBadge(text, isPreset) {
    const b = $("presetBadge");
    if (!b) return;
    b.textContent = text;
    b.classList.toggle("preset", Boolean(isPreset));
  }

  function applyPreset(preset) {
    if (!preset) return;
    state.activePresetId = preset.id;
    $("dreamSeedInput").value = preset.seed_text || "";
    setPill("styleOptions", "style", preset.style_preset || "watercolor_storybook");
    setPill("lengthOptions", "stages", preset.target_stages || 7);
    setPill("aspectOptions", "aspect", preset.aspect_ratio || "1:1");
    setPill("toneOptions", "tone", preset.tone || "治愈童话");
    if (preset.preferred_op && Array.from($("opSelect").options).some((o) => o.value === preset.preferred_op)) {
      $("opSelect").value = preset.preferred_op;
    } else {
      $("opSelect").value = "auto";
    }
    $("customStyleInput").value = "";
    updatePresetBadge("示例预设 · " + (preset.label || preset.id), true);
    updateMeta();
    setStatus("");
  }

  function seedMatchesPreset(preset, seed) {
    const s = norm(seed);
    if (!s) return false;
    const ps = norm(preset.seed_text).replace(/[…\.]+$/g, "");
    if (!ps) return false;
    if (s === ps || s === norm(preset.seed_text)) return true;
    if (s.length >= 8 && ps.includes(s.slice(0, Math.min(16, s.length)))) return true;
    if (ps.length >= 10 && s.includes(ps.slice(0, 14))) return true;
    const kw = presetKeywordFamily(preset);
    return Boolean(kw && kw.test(s));
  }

  function presetKeywordFamily(preset) {
    const groups = {
      bookstore: /旧书店|书店|窄巷|老花镜|蓝墨|书页|书签/,
      garden: /花房|向日葵|水彩|悬崖木屋|玻璃花房/,
      kyoto: /京都|电车|石板街|灯笼倒影/,
      cloud: /群岛|云海|灯塔|等轴|露台|浮空阶梯/,
      ink: /画卷|毛笔|山水|墨龙|九重梦境|朱砂/,
    };
    for (const key of Object.keys(groups)) {
      if (preset.id.indexOf(key) === 0 || (key === "garden" && preset.id.indexOf("floating_garden") === 0)) return groups[key];
    }
    return null;
  }

  function findMatchingPreset(seed, opts) {
    const matches = state.presets.filter((p) => seedMatchesPreset(p, seed));
    if (!matches.length) return null;
    const sameOpts = (p) =>
      localizeAsset(p.style_preset) === opts.style_preset &&
      Number(p.target_stages) === Number(opts.target_stages) &&
      String(p.aspect_ratio || "1:1") === String(opts.aspect_ratio || "1:1");
    const byId = matches.find((p) => p.id === state.activePresetId && sameOpts(p));
    if (byId) return byId;
    const byStyle = matches.find(sameOpts);
    if (byStyle) return byStyle;
    const byIdLoose = matches.find((p) => p.id === state.activePresetId);
    if (byIdLoose) return byIdLoose;
    return matches.find((p) => localizeAsset(p.style_preset) === opts.style_preset) || matches[0];
  }

  // ---------- generate ----------
  function isExactPresetSelection(seed, opts) {
    if (!state.activePresetId) return null;
    const preset = state.presets.find((p) => p.id === state.activePresetId);
    if (!preset || !preset.cached_story || !preset.cached_storyboard) return null;
    if (norm(seed) !== norm(preset.seed_text)) return null;
    const same =
      localizeAsset(preset.style_preset) === opts.style_preset &&
      Number(preset.target_stages) === Number(opts.target_stages) &&
      String(preset.aspect_ratio || "1:1") === String(opts.aspect_ratio || "1:1") &&
      String(preset.tone || "治愈童话") === String(opts.tone || "治愈童话");
    return same ? preset : null;
  }

  async function onGenerateClick(forceLive) {
    if (state.loading) return;
    const seed = $("dreamSeedInput").value.trim();
    if (!seed) {
      setStatus("先在输入框写下一个开头、一个印象或一段故事；也可以点「🎲 换个灵感」。", true);
      $("dreamSeedInput").focus();
      return;
    }
    const opts = collectOptions();
    const apiPayload = getApiPayload();
    const matchedPreset = findMatchingPreset(seed, opts);
    const exactPreset = forceLive === true ? null : isExactPresetSelection(seed, opts);
    if (exactPreset) {
      state.activePresetForWatch = exactPreset;
      applyCachedPreset(
        exactPreset,
        state.backend
          ? "示例预设：展示与预生成成片一致的缓存分镜（修改文字/选项，或点「↻ 换个版本」即可让 AI 实时重写）。"
          : "示例预设：展示与预生成成片一致的缓存分镜。"
      );
      return;
    }
    const useLive = state.backend && (state.hasServerKey || Boolean(apiPayload.api_key));

    setLoading(true);
    setStatus(LOADING_MSGS[0], false);
    let msgIdx = 0;
    const msgTimer = setInterval(() => {
      msgIdx = (msgIdx + 1) % LOADING_MSGS.length;
      setStatus(LOADING_MSGS[msgIdx], false);
    }, 3800);

    try {
      if (useLive) {
        try {
          const data = await fetchJson(
            "/api/dream",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(Object.assign({ seed_text: seed }, opts, apiPayload)),
            },
            190000
          );
          if (!data.ok) throw new Error(data.error || "生成失败");
          state.story = data.story;
          state.storyboard = data.storyboard;
          state.audit = data.audit || null;
          state.source = "live";
          state.estimated = data.estimated_minutes || estimateMinutes((data.storyboard.stages || []).length);
          state.notice = "";
          state.activePresetForWatch = matchedPreset;
          setStatus("");
          renderResult();
          return;
        } catch (err) {
          if (matchedPreset) {
            const msg = String((err && err.message) || err).slice(0, 120);
            await delay(300);
            applyCachedPreset(matchedPreset, `AI 实时续梦暂不可用（${msg}），已为你展示示例缓存结果。`);
            return;
          }
          throw err;
        }
      }

      // static mode / no LLM key
      if (matchedPreset) {
        await delay(520);
        applyCachedPreset(
          matchedPreset,
          state.backend
            ? "未检测到可用 LLM Key：已展示示例缓存结果（可在「🔑 API 设置」填写 Key 后重试实时续梦）。"
            : "当前为纯静态展示模式：已使用示例缓存演示完整流程（本地运行 serve_web.py + LLM Key 可实时续写任意故事）。"
        );
        return;
      }
      throw new Error(
        state.backend
          ? "未检测到 LLM API Key：请展开「🔑 API 设置」填写 Key；或直接输入输入框中提示的小故事体验示例流程。"
          : "当前是纯静态展示模式，无法实时续写任意故事。可以输入输入框中提示的小故事体验示例缓存；或本地运行 python scripts/serve_web.py 并配置 LLM Key。"
      );
    } catch (err) {
      setStatus((err && err.message) || String(err), true);
    } finally {
      clearInterval(msgTimer);
      setLoading(false);
    }
  }

  function applyCachedPreset(preset, notice) {
    state.story = deepCopy(preset.cached_story);
    state.storyboard = deepCopy(preset.cached_storyboard);
    state.audit = null;
    state.source = "cached";
    const n = (state.storyboard.stages || []).length || preset.target_stages || 7;
    state.estimated = estimateMinutes(n);
    state.notice = notice || "";
    state.activePresetForWatch = preset;
    setStatus("");
    renderResult();
  }

  // ---------- render result ----------
  function firstCoreOp(sb) {
    for (const tr of (sb && sb.transitions) || []) {
      const t = tr && tr.type;
      if (t && OP_LABELS[t] && !SPATIAL_OPS.has(t)) return t;
    }
    for (const tr of (sb && sb.transitions) || []) {
      const t = tr && tr.type;
      if (t && OP_LABELS[t]) return t;
    }
    return "auto";
  }

  function formatBibleValue(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "string" || typeof v === "number") return String(v);
    if (Array.isArray(v)) {
      return v
        .map((item) => {
          if (item && typeof item === "object") {
            const op = item.operator || item.op || item.type || (item.core_index !== undefined ? `核心 ${item.core_index}` : "");
            const desc = item.causal_meaning || item.meaning || item.description || item.text || "";
            return [op, desc].filter(Boolean).join(" · ");
          }
          return String(item || "");
        })
        .filter(Boolean)
        .join(" → ");
    }
    if (typeof v === "object") {
      return Object.keys(v)
        .map((k) => v[k])
        .filter((x) => typeof x === "string" || typeof x === "number")
        .join(" → ");
    }
    return String(v);
  }

  function renderBible() {
    const box = $("storyBibleBox");
    box.innerHTML = "";
    const sb = state.storyboard || {};
    const story = state.story || {};
    const bible = sb.story_bible || {};
    const rows = [];
    const motifs = (story.motifs && story.motifs.length ? story.motifs : (sb.causal_props || bible.causal_props || []));
    if (motifs && motifs.length) rows.push(["视觉母题", motifs.join(" · ")]);
    const twist = story.twist_op_hint && story.twist_op_hint !== "auto" ? story.twist_op_hint : firstCoreOp(sb);
    rows.push(["视错觉伏笔", `${OP_LABELS[twist] || twist}（${twist}）`]);
    if (bible.protagonist) rows.push(["主角设定", bible.protagonist]);
    const vstyle = bible.visual_bible || sb.visual_bible;
    if (vstyle) rows.push(["画风圣经", vstyle]);
    if (bible.metaphor_chain) {
      const mc = formatBibleValue(bible.metaphor_chain);
      if (mc) rows.push(["隐喻链", mc]);
    }
    if (bible.emotional_arc) {
      const ea = formatBibleValue(bible.emotional_arc);
      if (ea) rows.push(["情感弧线", ea]);
    }
    if (sb.causal_props && sb.causal_props.length) rows.push(["因果信物", sb.causal_props.join(" · ")]);
    if (story.logline) rows.push(["一句话", story.logline]);
    rows.forEach(([k, v]) => {
      const row = el("div", "bible-row");
      row.appendChild(el("span", "bible-k", k));
      row.appendChild(el("span", "bible-v", v));
      box.appendChild(row);
    });
  }

  function renderTimeline() {
    const wrap = $("storyboardTimeline");
    wrap.innerHTML = "";
    const sb = state.storyboard || {};
    const stages = sb.stages || [];
    const transitions = sb.transitions || [];
    function appendStage(st, label, outTr) {
      const card = el("div", "stage-card");
      const head = el("div", "stage-card-head");
      head.appendChild(el("span", "stage-idx", label));
      head.appendChild(el("span", "stage-sub", st.subtitle || st.label || label));
      const outOp = outTr && outTr.type;
      if (outOp) {
        const badge = el("span", "stage-op-badge" + (SPATIAL_OPS.has(outOp) ? " zoom" : ""), `→ ${OP_LABELS[outOp] || outOp}`);
        head.appendChild(badge);
      }
      card.appendChild(head);
      const action = st.action_beat || st.narrative_role || "";
      if (action) card.appendChild(el("div", "stage-action", action));
      if (Array.isArray(st.narration_beats) && st.narration_beats.length) {
        const beats = el("div", "stage-beats");
        st.narration_beats.forEach((b) => beats.appendChild(el("span", "", b)));
        card.appendChild(beats);
      }
      if (st.prompt) {
        const det = el("details", "stage-prompt");
        det.appendChild(el("summary", "", "🖼 英文画面 Prompt"));
        det.appendChild(el("code", "", st.prompt));
        card.appendChild(det);
      }
      wrap.appendChild(card);
    }
    stages.forEach((stage, idx) => {
      appendStage(stage, `SEG ${String(idx + 1).padStart(2, "0")}`, transitions[idx]);
    });
    (sb.branches || []).forEach((branch) => {
      branch.stages.forEach((stage, idx) => {
        appendStage(stage, branch.choice_label, branch.transitions[idx + 1]);
      });
    });
  }

  function clearCompileState() {
    if (state.compileTimer) {
      clearInterval(state.compileTimer);
      state.compileTimer = null;
    }
    const progress = $("compileProgress");
    progress.classList.add("hidden");
    progress.textContent = "";
    const liveBtn = $("watchLiveBtn");
    liveBtn.classList.add("hidden");
    liveBtn.removeAttribute("href");
    $("compileDreamBtn").disabled = false;
    $("compileDreamBtn").textContent = "🚀 提交集群 GPU 生成";
  }

  function renderResult() {
    const story = state.story || {};
    const sb = state.storyboard || {};
    const stages = sb.stages || [];
    const n = stages.length || getStages();
    const styleKey = localizeAsset(sb.style || story.style_preset || getStyle());
    const aspect = sb.aspect_ratio || getAspect();

    $("dreamResult").classList.remove("hidden");
    $("resultTitle").textContent = story.title || sb.title || "未命名的梦";
    $("resultLogline").textContent = story.logline || "";
    $("resultStory").value = story.story || "";
    const beatsBox = $("resultBeats");
    beatsBox.innerHTML = "";
    (story.beats || []).forEach((b, i) => {
      beatsBox.appendChild(el("span", "beat-chip", `${["起", "承", "转", "合", "续", "合"][i] || "·"} ${b}`));
    });
    $("resultSource").textContent = state.source === "live" ? "✨ AI 实时生成" : "📦 示例缓存";
    $("resultSource").classList.toggle("cached", state.source !== "live");
    const branchCount = (sb.branches || []).length;
    $("resultMeta").textContent = `${STYLE_LABELS[styleKey] || styleKey} · ${n} 幕${branchCount ? ` · ${branchCount} 条支线` : ""} · ${aspect} · ${getTone()}`;
    $("auditBadge").textContent = state.audit ? "结构校验已通过" : "";

    renderBible();
    renderTimeline();

    const srcText = state.source === "live" ? "AI 实时生成" : "示例缓存";
    $("genDesc").textContent =
      `分镜共 ${n} 幕，预计 GPU 渲染约 ${state.estimated || estimateMinutes(n)} 分钟 · 来源：${srcText}` +
      (state.notice ? ` · ${state.notice}` : "") +
      (state.backend ? " · 可提交集群生成或导出 JSON。" : " · 当前为静态模式：可观看预生成成片或导出 storyboard.json。");

    clearCompileState();
    const compileBtn = $("compileDreamBtn");
    compileBtn.classList.toggle("hidden", !state.backend);
    const replanBtn = $("replanStoryBtn");
    replanBtn.classList.toggle("hidden", !state.backend);
    $("regenStoryBtn").classList.toggle("hidden", !state.backend);

    const prebuilt = state.activePresetForWatch;
    const prebuiltBtn = $("watchPrebuiltBtn");
    if (prebuilt && prebuilt.prebuilt_story_id) {
      prebuiltBtn.href = `index.html?story=${encodeURIComponent(prebuilt.prebuilt_story_id)}`;
      prebuiltBtn.textContent = `🎬 观看预生成成片 · ${prebuilt.label || prebuilt.id}`;
      prebuiltBtn.classList.remove("hidden");
    } else {
      prebuiltBtn.classList.add("hidden");
      prebuiltBtn.removeAttribute("href");
    }

    $("dreamResult").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- result actions ----------
  async function onReplanClick() {
    if (!state.backend || state.loading) return;
    const text = $("resultStory").value.trim();
    if (!text) { setStatus("故事正文为空，无法重排分镜。", true); return; }
    const opts = collectOptions();
    const apiPayload = getApiPayload();
    const btn = $("replanStoryBtn");
    btn.disabled = true;
    const oldLabel = btn.textContent;
    btn.textContent = "⏳ 正在重排分镜…";
    try {
      const data = await fetchJson(
        "/api/choreograph",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            Object.assign(
              {
                story: text,
                story_id: (state.storyboard && state.storyboard.id) || undefined,
                preferred_op: opts.preferred_op,
                target_stages: opts.target_stages,
                style_preset: opts.style_preset,
                custom_style: opts.custom_style,
                core_mode: opts.core_mode,
                outpaint_scale: opts.outpaint_scale,
                aspect_ratio: opts.aspect_ratio,
              },
              apiPayload
            )
          ),
        },
        180000
      );
      if (!data.ok) throw new Error(data.error || "重排失败");
      if (state.story) state.story.story = text;
      state.storyboard = data.storyboard;
      state.audit = data.audit || null;
      state.source = "live";
      state.estimated = estimateMinutes((data.storyboard.stages || []).length);
      state.notice = "";
      const seed = $("dreamSeedInput").value.trim();
      state.activePresetForWatch = findMatchingPreset(seed || (state.story && state.story.seed_text) || "", opts);
      renderResult();
    } catch (err) {
      setStatus("重排分镜失败：" + ((err && err.message) || err), true);
    } finally {
      btn.disabled = false;
      btn.textContent = oldLabel;
    }
  }

  function pollCompile(jobId, sid) {
    if (state.compileTimer) clearInterval(state.compileTimer);
    const progress = $("compileProgress");
    const liveBtn = $("watchLiveBtn");
    const tick = async () => {
      try {
        const jd = await fetchJson(
          `/api/job/${encodeURIComponent(jobId)}?story_id=${encodeURIComponent(sid)}`,
          { cache: "no-store" },
          15000
        );
        if (!jd.ok) throw new Error(jd.error || "查询失败");
        const st = jd.state || "UNKNOWN";
        let msg = `🚀 GPU Job #${jobId} · 状态：${st}`;
        if (st === "COMPLETED") {
          if (state.compileTimer) { clearInterval(state.compileTimer); state.compileTimer = null; }
          msg += jd.pulled ? " · 已拉回并注册" : " · 正在拉回产物…";
          const manifest = jd.manifest || `stories/${sid}/manifest.json`;
          liveBtn.href = `index.html?demo=${encodeURIComponent(manifest)}&mode=auto`;
          liveBtn.classList.remove("hidden");
          msg += " · ✅ 成片已就绪，点击「观看生成成片」";
        } else if (["FAILED", "CANCELLED", "TIMEOUT", "NODE_FAIL"].indexOf(st) >= 0) {
          if (state.compileTimer) { clearInterval(state.compileTimer); state.compileTimer = null; }
          msg += " · ⚠ 生成未成功，请查看集群日志或稍后重试";
        }
        progress.textContent = msg;
      } catch (err) {
        progress.textContent = `查询 Job #${jobId} 状态失败：${(err && err.message) || err}`;
      }
    };
    tick();
    state.compileTimer = setInterval(tick, 5000);
  }

  async function onCompileClick() {
    if (!state.backend || !state.storyboard) return;
    const btn = $("compileDreamBtn");
    const progress = $("compileProgress");
    btn.disabled = true;
    btn.textContent = "⏳ 正在提交集群…";
    progress.classList.remove("hidden");
    progress.textContent = "正在把 storyboard 提交到 GPU 集群…（需要本机已配置 .env 的 Slurm 集群 SSH 参数）";
    try {
      const data = await fetchJson(
        "/api/compile",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storyboard: state.storyboard, seeds: 4 }),
        },
        60000
      );
      if (!data.ok) throw new Error(data.error || "提交失败");
      const jobId = data.job_id;
      const sid = data.story_id || state.storyboard.id;
      progress.textContent = `🚀 已提交 GPU 集群 · Job #${jobId} · 状态：排队中…`;
      pollCompile(jobId, sid);
    } catch (err) {
      progress.textContent = "⚠ 提交失败：" + ((err && err.message) || err);
    } finally {
      btn.disabled = false;
      btn.textContent = "🚀 提交集群 GPU 生成";
    }
  }

  function onExportClick() {
    if (!state.storyboard) return;
    const payload = deepCopy(state.storyboard);
    if (state.story) payload.dream_story = deepCopy(state.story);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dream_storyboard_${(state.storyboard && state.storyboard.id) || "dream"}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 800);
  }

  // ---------- samples ----------
  function getIndexDemos() {
    if (state.indexDemos) return Promise.resolve(state.indexDemos);
    return fetch("../outputs/index.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { demos: [] }))
      .then((j) => { state.indexDemos = j.demos || []; return state.indexDemos; })
      .catch(() => { state.indexDemos = []; return []; });
  }

  async function loadSampleCover(sample, img) {
    try {
      const demos = await getIndexDemos();
      const demo = demos.find((d) => d.id === sample.id);
      if (!demo) return;
      const m = await fetch("../outputs/" + demo.manifest, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      if (!m || !Array.isArray(m.segments)) return;
      for (const seg of m.segments) {
        const tex = seg.outer_texture || seg.texture || seg.inner_texture || seg.target_texture || seg.image;
        if (tex) {
          img.onload = () => img.classList.add("loaded");
          img.src = "../outputs/" + tex;
          return;
        }
      }
    } catch (_) {}
  }

  function renderSamples() {
    const grid = $("samplesGrid");
    grid.innerHTML = "";
    SAMPLES.forEach((sample) => {
      const card = el("a", "sample-card");
      card.href = `index.html?story=${encodeURIComponent(sample.id)}`;
      const cover = el("div", "sample-cover");
      const badge = el("span", "sample-badge", sample.badge);
      const img = document.createElement("img");
      img.alt = sample.title;
      img.loading = "lazy";
      const emoji = el("span", "sample-emoji", sample.emoji || "🌙");
      cover.appendChild(badge);
      cover.appendChild(img);
      cover.appendChild(emoji);
      card.appendChild(cover);
      const body = el("div", "sample-body");
      body.appendChild(el("div", "sample-title", sample.title));
      body.appendChild(el("div", "sample-desc", sample.desc));
      body.appendChild(el("div", "sample-go", "进入放映厅观看 →"));
      card.appendChild(body);
      grid.appendChild(card);
      loadSampleCover(sample, img);
    });
  }

  // ---------- init ----------
  function bindEvents() {
    $("dreamGenerateBtn").addEventListener("click", onGenerateClick);
    $("dreamRandomBtn").addEventListener("click", () => {
      const cur = $("dreamSeedInput").value.trim();
      let pick = PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)];
      if (PLACEHOLDERS.length > 1 && pick === cur) {
        pick = PLACEHOLDERS[(PLACEHOLDERS.indexOf(pick) + 1) % PLACEHOLDERS.length];
      }
      $("dreamSeedInput").value = pick;
      state.activePresetId = null;
      updatePresetBadge("自由创作", false);
      state.placeholderIdx = PLACEHOLDERS.indexOf(pick);
      setStatus("");
      $("dreamSeedInput").focus();
    });
    $("regenStoryBtn").addEventListener("click", () => { if (!state.loading) onGenerateClick(true); });
    $("replanStoryBtn").addEventListener("click", onReplanClick);
    $("compileDreamBtn").addEventListener("click", onCompileClick);
    $("exportStoryboardBtn").addEventListener("click", onExportClick);
    $("backToEditBtn").addEventListener("click", () => {
      $("composer").scrollIntoView({ behavior: "smooth", block: "center" });
      $("dreamSeedInput").focus();
    });
    $("viewSamplesHint").addEventListener("click", (e) => {
      e.preventDefault();
      $("samples").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    ["apiBaseUrl", "apiModel", "apiKeyInput"].forEach((id) => $(id).addEventListener("input", saveApiPrefs));
    $("dreamSeedInput").addEventListener("input", () => {
      const val = $("dreamSeedInput").value;
      if (!val.trim()) {
        state.activePresetId = null;
        updatePresetBadge("自由创作", false);
      }
    });
    $("dreamSeedInput").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        onGenerateClick();
      }
    });
  }

  function rotatePlaceholder() {
    const input = $("dreamSeedInput");
    if (document.activeElement === input || input.value.trim()) return;
    state.placeholderIdx = (state.placeholderIdx + 1) % PLACEHOLDERS.length;
    input.placeholder = PLACEHOLDERS[state.placeholderIdx];
  }

  function initBackground() {
    try {
      if (window.DreamCinemaReel && typeof window.DreamCinemaReel.createDreamSkyAndFireflies === "function") {
        homeSkyCtrl = window.DreamCinemaReel.createDreamSkyAndFireflies(
          $("homeSkyBg"),
          $("homeFirefliesFg"),
          undefined,
          { scale: 1, minFrameMs: 33 }
        );
      }
    } catch (_) {}
  }

  function isLightMode() {
    return document.body.getAttribute("data-theme") === "ivory-atelier";
  }

  function applyColorMode(light, persist) {
    document.body.setAttribute("data-theme", light ? "ivory-atelier" : "obsidian-louvre");
    if (homeSkyCtrl && typeof homeSkyCtrl.syncThemeColors === "function") homeSkyCtrl.syncThemeColors();
    const btn = $("colorModeToggle");
    if (btn) {
      btn.textContent = light ? "🌙 深色" : "☀️ 浅色";
      btn.setAttribute("aria-pressed", light ? "true" : "false");
      btn.title = light ? "切换为深色模式" : "切换为浅色模式";
    }
    if (persist) {
      try { localStorage.setItem(COLOR_MODE_KEY, light ? "light" : "dark"); } catch (_) {}
    }
  }

  function initColorMode() {
    const btn = $("colorModeToggle");
    if (btn) btn.addEventListener("click", () => applyColorMode(!isLightMode(), true));
    applyColorMode(isLightMode(), false);
  }

  async function init() {
    initBackground();
    initColorMode();
    loadApiPrefs();
    setupPillGroup("styleOptions", "watercolor_storybook", updateMeta);
    setupPillGroup("lengthOptions", "7", updateMeta);
    setupPillGroup("aspectOptions", "1:1", updateMeta);
    setupPillGroup("toneOptions", "治愈童话", null);
    $("dreamSeedInput").placeholder = PLACEHOLDERS[0];
    setInterval(rotatePlaceholder, 3800);
    bindEvents();
    renderSamples();
    detectBackend();

    try {
      const r = await fetch("../outputs/dream_presets.json", { cache: "no-store" });
      if (r.ok) {
        const data = await r.json();
        state.presets = Array.isArray(data.presets) ? data.presets : [];
      }
    } catch (_) {
      state.presets = [];
    }
    const qs = new URLSearchParams(window.location.search || "");
    const presetId = qs.get("preset");
    if (presetId) {
      const preset = state.presets.find((p) => p.id === presetId);
      if (preset) {
        applyPreset(preset);
        if (qs.get("auto") === "1") setTimeout(onGenerateClick, 400);
      }
    }
    updateMeta();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
