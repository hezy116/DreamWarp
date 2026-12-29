/**
 * DreamWarp 60fps demo recorder (CDP screencast -> CFR 60fps MP4 via assemble_clip.py).
 *
 * Modes:
 *   node recorder.mjs home --story dream_dunhuang_deer
 *       Drives web/home.html with a REAL /api/dream call: types the seed, picks the pills,
 *       clicks generate, waits for the live LLM result, then smoothly scrolls the result.
 *       Captures the exact storyboard returned by the API into outputs/stories/<id>/storyboard.json.
 *       With --submit, records the real GPU submission and saves the matching response and job ID.
 *   node recorder.mjs stories [--ids id1,id2]
 *       Records the 2.5D hold showcase (auto cinema, smooth rAF pointer look) for every story
 *       that has outputs/stories/<id>/manifest.json. Writes public/recordings/story_<id>.mp4.
 *   node recorder.mjs lens --id chronos_clocktower_mystery_22
 *       Records the interactive fork choice point: holds Shift and sweeps the magic lens over
 *       both branch hotspots, then releases and hovers into branch A.
 *       Writes public/recordings/feature_lens.mp4.
 *   node recorder.mjs map --id chronos_clocktower_mystery_22
 *       Auto-plays the whole branching story once (unlocking past nodes + clue), then records
 *       opening the story-map modal, scrolling (微步平滑滚动), expanding collapsed chains, closing.
 *       Writes public/recordings/feature_map.mp4.
 *   node recorder.mjs all
 *
 * Every clip is captured at ~50-60fps through CDP Page.startScreencast (JPEG frames with
 * timestamps), resampled to CFR 60fps, and saved with a matching *.timeline.json (event times
 * relative to the first captured frame).
 */
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SPECS_PATH = path.join(__dirname, "story_specs.json");
const REC_DIR = path.join(__dirname, "public", "recordings");
const RAW_DIR = path.join(REC_DIR, "raw");
const BASE = process.env.DW_BASE_URL || "http://127.0.0.1:8000";
const FPS = 60;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const mode = args[0] || "all";
const VIEWPORT = { width: 1920, height: 1080 };
function argValue(name, fallback = "") {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const specs = JSON.parse(fs.readFileSync(SPECS_PATH, "utf-8"));
const specById = Object.fromEntries(specs.map((s) => [s.id, s]));
fs.mkdirSync(RAW_DIR, { recursive: true });

/* ---------------- injected cursor overlay ---------------- */
const CURSOR_INIT = () => {
  const ensure = () => {
    if (document.getElementById("__demo_cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__demo_cursor { position: fixed; left: 0; top: 0; width: 32px; height: 32px; margin: -16px 0 0 -16px;
        pointer-events: none; z-index: 2147483647; transition: transform .06s linear; will-change: left, top; }
      #__demo_cursor .ring { position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(253,230,138,.95);
        box-shadow: 0 0 16px rgba(253,230,138,.8), inset 0 0 8px rgba(253,230,138,.35); }
      #__demo_cursor .dot { position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px;
        border-radius: 50%; background: #fff7d6; box-shadow: 0 0 8px #fde68a; }
      #__demo_cursor.clicking { transform: scale(.78); }
      #__demo_cursor.clicking .ring { border-color: #7dd3fc; box-shadow: 0 0 18px rgba(125,211,252,.9); }
      .__demo_ripple { position: fixed; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%;
        border: 2px solid rgba(125,211,252,.95); pointer-events: none; z-index: 2147483646;
        animation: __demoRipple .55s ease-out forwards; }
      @keyframes __demoRipple { to { transform: scale(4.2); opacity: 0; } }
    `;
    document.head.appendChild(style);
    const el = document.createElement("div");
    el.id = "__demo_cursor";
    el.innerHTML = '<div class="ring"></div><div class="dot"></div>';
    el.style.left = "960px";
    el.style.top = "540px";
    document.body.appendChild(el);
    window.__lastCursor = { x: 960, y: 540 };
    const move = (e) => {
      if (typeof e.clientX !== "number" || typeof e.clientY !== "number") return;
      el.style.left = e.clientX + "px";
      el.style.top = e.clientY + "px";
      window.__lastCursor = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("mousemove", move, true);
    window.addEventListener("pointerdown", (e) => {
      el.classList.add("clicking");
      const r = document.createElement("div");
      r.className = "__demo_ripple";
      r.style.left = e.clientX + "px";
      r.style.top = e.clientY + "px";
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 650);
    }, true);
    window.addEventListener("pointerup", () => el.classList.remove("clicking"), true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensure);
  else ensure();
};

async function launch() {
  return chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-features=CalculateNativeWinOcclusion"],
  });
}

async function newPage(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  await context.addInitScript((theme) => {
    localStorage.setItem("dreamwarp_color_mode", theme);
  }, args.includes("--dark") ? "dark" : "light");
  const page = await context.newPage();
  await page.addInitScript(CURSOR_INIT);
  return { context, page };
}

/* ---------------- CDP screencast 60fps capture ---------------- */
class ScreencastRecorder {
  constructor(page, name, captureRate = 1) {
    this.page = page;
    this.name = name;
    this.captureRate = captureRate;
    this.events = [];
    this.cdp = null;
    this._onFrame = this._onFrame.bind(this);
  }
  async start() {
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.packPath = path.join(RAW_DIR, `${this.name}.${process.pid}.pack`);
    this.fd = fs.openSync(this.packPath, "w");
    this.off = 0;
    this.frames = [];
    this.lastBuf = null;
    this.t0 = null;
    this.startedAt = Date.now() / 1000;
    this.cdp.on("Page.screencastFrame", this._onFrame);
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 92,
      maxWidth: VIEWPORT.width,
      maxHeight: VIEWPORT.height,
      everyNthFrame: 1,
    });
    const t = Date.now();
    while (!this.t0 && Date.now() - t < 5000) await sleep(20);
  }
  async _onFrame(ev) {
    try {
      const ts = ev.metadata.timestamp;
      if (this.t0 === null) {
        this.t0 = ts;
        this.t0WallDeltaMs = Math.round((this.startedAt - ts) * 1000);
      }
      const buf = Buffer.from(ev.data, "base64");
      if (!this.lastBuf || !buf.equals(this.lastBuf)) {
        fs.writeSync(this.fd, buf, 0, buf.length, this.off);
        this.frames.push({ t: +((ts - this.t0) * this.captureRate).toFixed(4), off: this.off, len: buf.length });
        this.off += buf.length;
        this.lastBuf = buf;
      }
    } catch (err) {
      console.error("[screencast frame error]", err.message);
    }
    try {
      await this.cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId });
    } catch (_) {}
  }
  mark(name, extra = {}) {
    this.events.push({ name, abs: Date.now() / 1000, ...extra });
  }
  async stop({ discard = false } = {}) {
    const endedAbs = Date.now() / 1000;
    try {
      await this.cdp.send("Page.stopScreencast");
    } catch (_) {}
    await sleep(120);
    try {
      this.cdp.off("Page.screencastFrame", this._onFrame);
    } catch (_) {}
    fs.closeSync(this.fd);
    if (discard) {
      fs.unlinkSync(this.packPath);
      return;
    }
    const t0 = this.t0 ?? this.startedAt;
    if (!this.frames.length) throw new Error(`no screencast frames captured for ${this.name}`);
    const meta = {
      name: this.name,
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      fps: FPS,
      t0,
      t0WallDeltaMs: this.t0WallDeltaMs,
      endedT: +((endedAbs - t0) * this.captureRate).toFixed(3),
      pack: this.packPath,
      frames: this.frames,
    };
    const metaPath = path.join(RAW_DIR, `${this.name}.${process.pid}.frames.json`);
    fs.writeFileSync(metaPath, JSON.stringify(meta));
    const outPath = path.join(REC_DIR, `${this.name}.mp4`);
    const r = spawnSync("python", [path.join(__dirname, "assemble_clip.py"), metaPath, outPath], { encoding: "utf-8" });
    const msg = (r.stdout || "").trim() || (r.stderr || "").trim();
    if (msg) console.log(msg);
    if (r.status !== 0) throw new Error(`assemble_clip failed for ${this.name}: ${r.stderr}`);
    const events = this.events.map((e) => ({ name: e.name, t: +(Math.max(0, e.abs - t0) * this.captureRate).toFixed(3) }));
    const timeline = {
      name: this.name,
      viewport: VIEWPORT,
      fps: FPS,
      clip: `recordings/${this.name}.mp4`,
      duration: meta.endedT,
      capturedFrames: this.frames.length,
      uniqueFrames: this.frames.length,
      events,
    };
    fs.writeFileSync(path.join(REC_DIR, `${this.name}.timeline.json`), JSON.stringify(timeline, null, 2));
    console.log(`[saved] ${outPath} (${(fs.statSync(outPath).size / 1048576).toFixed(1)} MB, ${timeline.duration}s, ${this.frames.length} frames, t0delta=${this.t0WallDeltaMs}ms)`);
    return timeline;
  }
}

/* ---------------- smooth cursor helpers ---------------- */
async function cursorPos(page) {
  try {
    return await page.evaluate(() => window.__lastCursor || { x: 960, y: 540 });
  } catch (_) {
    return { x: 960, y: 540 };
  }
}

// Glide the real mouse along an ease-in-out path using raw fire-and-forget CDP
// mouseMoved events every ~16ms. Playwright's `page.mouse.move` waits a full protocol
// round-trip per step (~40-70ms under load), which turned a nominal 560ms glide into a
// 2s+ stuttering 14fps cursor; raw CDP keeps the real duration and a smooth 30fps path.
async function glide(page, x, y, durMs = 600) {
  const cur = await cursorPos(page);
  const cdp = await cdpFor(page);
  const steps = Math.max(6, Math.round(durMs / 16));
  const dx = x - cur.x;
  const dy = y - cur.y;
  const interval = Math.max(8, durMs / steps);
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: +(cur.x + dx * e).toFixed(1),
      y: +(cur.y + dy * e).toFixed(1),
      button: "none",
      buttons: 0,
    }).catch(() => {});
    await sleep(interval);
  }
  cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 }).catch(() => {});
  await sleep(48);
}

async function glideClick(page, x, y, durMs = 600, preClickMs = 140) {
  await glide(page, x, y, durMs);
  await sleep(preClickMs);
  await page.mouse.click(x, y);
}

async function centerOf(page, selector) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: "visible", timeout: 20000 });
  const box = await el.boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

const _cdpCache = new WeakMap();
async function cdpFor(page) {
  let cdp = _cdpCache.get(page);
  if (!cdp) {
    cdp = await page.context().newCDPSession(page);
    _cdpCache.set(page, cdp);
  }
  return cdp;
}

// Micro-step wheel scrolling over a raw CDP session. Playwright's `mouse.wheel` waits a full
// round-trip per step (~100ms), which crawls; raw CDP sends are fire-and-forget so the pace is
// set by `intervalMs` alone (~12px / 18ms ≈ 650px/s → a natural, continuous scroll).
async function wheelScrollSmooth(page, totalPx, { stepPx = 12, intervalMs = 18 } = {}) {
  const dir = totalPx >= 0 ? 1 : -1;
  const steps = Math.max(1, Math.round(Math.abs(totalPx) / stepPx));
  const cur = await cursorPos(page);
  const cdp = await cdpFor(page);
  for (let i = 0; i < steps; i++) {
    cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cur.x, y: cur.y, deltaX: 0, deltaY: dir * stepPx }).catch(() => {});
    await sleep(intervalMs);
  }
  await sleep(200);
}

// Smooth synthetic pointer look (rAF ~60Hz, no Playwright round-trip latency): circle around the
// canvas centre so the 2.5D POM parallax sways gently. Resolves after durMs.
async function syntheticPointerLook(page, durMs, rxFrac = 0.215, ryFrac = 0.155) {
  await page.evaluate(
    ([durMs, rxFrac, ryFrac]) =>
      new Promise((resolve) => {
        const canvas = document.getElementById("glCanvas");
        const card = document.getElementById("viewportCard");
        if (!canvas) return resolve(false);
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const rx = rect.width * rxFrac;
        const ry = rect.height * ryFrac;
        try {
          card.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false, pointerType: "mouse" }));
        } catch (_) {}
        const start = performance.now();
        const emit = (x, y) => {
          canvas.dispatchEvent(
            new PointerEvent("pointermove", { bubbles: true, cancelable: false, clientX: x, clientY: y, pointerId: 7, pointerType: "mouse", isPrimary: true })
          );
        };
        function step(now) {
          const u = Math.max(0, Math.min(1, (now - start) / durMs));
          const ramp = u < 0.12 ? (u / 0.12) * (u / 0.12) * (3 - 2 * (u / 0.12)) : 1;
          const a = -Math.PI / 2 + u * Math.PI * 2;
          const rad = u < 0.12 ? ramp : 1;
          emit(cx + Math.cos(a) * rx * rad, cy + Math.sin(a) * ry * rad);
          if (u >= 1) {
            resolve(true);
            return;
          }
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      }),
    [durMs, rxFrac, ryFrac]
  );
}

/* ---------------- mode: home (real /api/dream) ---------------- */
async function recordHome(browser, storyId) {
  const spec = specById[storyId];
  if (!spec) throw new Error(`Unknown story spec: ${storyId}`);
  const submit = args.includes("--submit");
  const { context, page } = await newPage(browser);
  if (spec.interactive_endings) {
    await page.route("**/api/dream", async (route) => {
      await route.continue({ postData: {
        ...route.request().postDataJSON(),
        story_id: storyId,
        interactive_endings: true,
      } });
    });
  }
  const gpuSeeds = Number(argValue("--gpu-seeds", "4"));
  if (submit && gpuSeeds !== 4) {
    if (!Number.isInteger(gpuSeeds) || gpuSeeds < 1 || gpuSeeds > 6) throw new Error("--gpu-seeds must be between 1 and 6");
    await page.route("**/api/compile", async (route) => {
      await route.continue({ postData: { ...route.request().postDataJSON(), seeds: gpuSeeds } });
    });
  }
  let resolveDream;
  const dreamResponsePromise = new Promise((resolve) => (resolveDream = resolve));
  page.on("response", async (resp) => {
    try {
      if (resp.url().includes("/api/dream") && resp.request().method() === "POST") {
        const data = await resp.json();
        if (data && data.ok === false) console.error(`[home] /api/dream returned an error: ${String(data.error || "").slice(0, 400)}`);
        resolveDream(data);
      }
    } catch (_) {}
  });
  console.log(`[home] recording real /api/dream flow for ${storyId} ...`);
  await page.goto(`${BASE}/web/home.html`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector("#dreamGenerateBtn", { timeout: 20000 });
  const rec = new ScreencastRecorder(page, `home_${storyId}`);
  await rec.start();
  await sleep(1500);
  rec.mark("home_ready");

  // 1) focus textarea and type the seed text at a natural human pace (raw-CDP glides stay smooth)
  const inputC = await centerOf(page, "#dreamSeedInput");
  await glideClick(page, inputC.x, inputC.y, 520, 120);
  rec.mark("input_clicked");
  await sleep(280);
  await page.keyboard.type(spec.seed_text, { delay: 44 });
  rec.mark("typing_done");
  await sleep(380);

  // 2) pick style / length / aspect / tone pills — relaxed, readable pauses
  const clickPill = async (sel, label) => {
    const c = await centerOf(page, sel);
    await glideClick(page, c.x, c.y, 480, 110);
    rec.mark(`pill_${label}`);
    await sleep(360);
  };
  await clickPill(`#styleOptions .pill[data-style="${spec.style_preset}"]`, "style");
  await clickPill(`#lengthOptions .pill[data-stages="${spec.target_stages}"]`, "length");
  await clickPill(`#aspectOptions .pill[data-aspect="${spec.aspect_ratio}"]`, "aspect");
  await clickPill(`#toneOptions .pill[data-tone="${spec.tone}"]`, "tone");
  if (spec.style_preset === "custom" && spec.custom_style) {
    const sum = await centerOf(page, ".adv-box summary");
    await glideClick(page, sum.x, sum.y, 420, 100);
    await sleep(340);
    const cs = await centerOf(page, "#customStyleInput");
    await glideClick(page, cs.x, cs.y, 380, 90);
    await sleep(220);
    await page.keyboard.type(spec.custom_style, { delay: 44 });
    rec.mark("custom_style_done");
    await sleep(300);
  }

  // 3) click generate -> REAL /api/dream call
  const genC = await centerOf(page, "#dreamGenerateBtn");
  await glideClick(page, genC.x, genC.y, 460, 120);
  rec.mark("generate_clicked");
  const outcome = await page.waitForFunction(
    () => {
      const r = document.getElementById("dreamResult");
      if (r && !r.classList.contains("hidden")) return "ok";
      const s = document.getElementById("dreamStatus");
      if (s && !s.classList.contains("hidden") && s.classList.contains("error")) return "err:" + (s.textContent || "").slice(0, 400);
      return false;
    },
    null,
    { timeout: 215000, polling: 400 }
  );
  const outcomeVal = await outcome.jsonValue();
  if (outcomeVal !== "ok") throw new Error(`home UI reported an error instead of a result -> ${outcomeVal}`);
  rec.mark("result_shown");
  console.log(`[home] live result rendered at t=${(Date.now() / 1000 - rec.t0).toFixed(1)}s`);

  // Persist the EXACT storyboard returned by the real /api/dream call so the animation
  // compiled on the school cluster matches the story shown in the video 1:1.
  const dreamData = await Promise.race([dreamResponsePromise, sleep(8000).then(() => null)]);
  if (dreamData && dreamData.ok && dreamData.storyboard) {
    fs.writeFileSync(path.join(REC_DIR, `home_${storyId}.response.json`), JSON.stringify(dreamData, null, 2));
  } else if (submit) {
    throw new Error("GPU submission requires the exact live /api/dream response");
  } else {
    console.warn("[home] WARNING: did not capture /api/dream response JSON");
  }
  if (dreamData?.ok && dreamData.storyboard && !submit) {
    const sb = { ...dreamData.storyboard };
    sb.id = storyId;
    sb.dream_story = dreamData.story || {};
    sb.video_spec = spec;
    sb.generation_meta = {
      source: "live /api/dream (recorded in home UI)",
      llm_model: (dreamData.trace || {}).model || ((dreamData.trace || {}).pass2 || {}).model || null,
      estimated_minutes: dreamData.estimated_minutes,
      audit_valid: (dreamData.audit || {}).valid,
    };
    const outDir = path.join(ROOT, "outputs", "stories", storyId);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "storyboard.json"), JSON.stringify(sb, null, 2) + "\n");
    console.log(`[home] captured live storyboard -> outputs/stories/${storyId}/storyboard.json (${(sb.stages || []).length} stages, title=${sb.title})`);
  }

  await sleep(1100);
  // 4) smoothly scroll through the result cards with tiny wheel steps (~600 px/s)
  const grid = await page.evaluate(() => {
    const r = document.getElementById("dreamResult").getBoundingClientRect();
    return { x: 960, y: 620 };
  });
  await glide(page, grid.x, grid.y, 520);
  await sleep(200);
  rec.mark("scroll_start");
  await wheelScrollSmooth(page, 470, { stepPx: 12, intervalMs: 18 });
  rec.mark("scroll_bible");
  await sleep(320);
  await wheelScrollSmooth(page, 560, { stepPx: 12, intervalMs: 18 });
  rec.mark("scroll_generate");
  await sleep(420);

  // 5) Bring the GPU submission button into view.
  // storyboard card, so bring it on-screen first and only mark the hover when it really is.
  const compileBtn = page.locator("#compileDreamBtn");
  if (await compileBtn.isVisible().catch(() => false)) {
    await compileBtn.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" })).catch(() => {});
    await sleep(900);
    const box = await compileBtn.boundingBox();
    if (box && box.y > 70 && box.y + box.height < 1080 - 40) {
      rec.mark("scroll_compile");
      await glide(page, box.x + box.width / 2, box.y + box.height / 2, 500);
      await sleep(480);
      rec.mark("compile_hover");
      if (submit) {
        const jobResponse = page.waitForResponse((response) =>
          new URL(response.url()).pathname === "/api/compile" && response.request().method() === "POST",
          { timeout: 65000 },
        );
        rec.mark("compile_clicked");
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        const response = await jobResponse;
        const job = await response.json();
        if (!response.ok() || !job.ok || !job.job_id) throw new Error(job.error || "GPU submission failed");
        const submittedStoryboard = response.request().postDataJSON().storyboard;
        const jobFile = path.join(REC_DIR, `home_${storyId}.job.json`);
        fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));
        if (!isDeepStrictEqual(submittedStoryboard, dreamData.storyboard) || job.story_id !== dreamData.storyboard.id) {
          throw new Error(`GPU job ${job.job_id} did not use the storyboard shown in the workshop`);
        }
        await page.locator("#compileProgress").filter({ hasText: String(job.job_id) }).waitFor();
        rec.mark("compile_accepted");
        await sleep(2200);
      }
    }
  }
  if (submit && !rec.events.some((event) => event.name === "compile_accepted")) {
    throw new Error("The GPU submission button was not available to record");
  }
  await sleep(500);
  rec.mark("home_end");
  await rec.stop();
  await context.close();
}

/* ---------------- mode: stories (2.5D hold showcase) ---------------- */
async function recordStoryHold(browser, storyId, opts = {}) {
  const outName = opts.outName || `story_${storyId}`;
  const holdMs = opts.holdMs || 5300;
  const manifest = path.join(ROOT, "outputs", "stories", storyId, "manifest.json");
  if (!fs.existsSync(manifest)) {
    console.log(`[skip] ${storyId}: manifest not pulled yet (${manifest})`);
    return false;
  }
  const { context, page } = await newPage(browser);
  try {
    console.log(`[story] recording 60fps 2.5D hold clip for ${storyId} (${outName}) ...`);
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#startCinemaBtn", { timeout: 60000 });
    await sleep(900);
    const rec = new ScreencastRecorder(page, outName);
    await rec.start();
    await sleep(700);
    rec.mark("overlay_ready");
    const startC = await centerOf(page, "#startCinemaBtn");
    await glideClick(page, startC.x, startC.y, 480);
    rec.mark("start_clicked");
    await page.waitForSelector("#pomHintBadge:not(.hidden)", { timeout: 25000 });
    rec.mark("hold_hint");
    await sleep(120);
    await syntheticPointerLook(page, holdMs);
    rec.mark("pointer_look_done");
    await sleep(260);
    rec.mark("story_end");
    await rec.stop();
    return true;
  } finally {
    await context.close();
  }
}

/* ---------------- mode: lens (magic lens at a freeform fork) ---------------- */
async function recordFeatureLens(browser, storyId) {
  const { context, page } = await newPage(browser);
  try {
    console.log(`[lens] recording magic-lens fork clip for ${storyId} ...`);
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}&t=5.28`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#startInteractiveBtn", { timeout: 60000 });
    await sleep(1100);
    const rec = new ScreencastRecorder(page, "feature_lens");
    await rec.start();
    await sleep(600);
    rec.mark("overlay_ready");
    const startC = await centerOf(page, "#startInteractiveBtn");
    await glideClick(page, startC.x, startC.y, 460, 100);
    rec.mark("start_clicked");
    await page.waitForSelector("#interactCue:not(.hidden)", { timeout: 20000 });
    rec.mark("fork_ready");
    await sleep(750);

    const cb = await page.locator("#glCanvas").boundingBox();
    const px = (u, v) => ({ x: cb.x + u * cb.width, y: cb.y + v * cb.height });
    const pA = px(0.26, 0.48);
    const pB = px(0.74, 0.48);
    const pN = px(0.5, 0.2);

    await glide(page, pN.x, pN.y, 420);
    await sleep(320);
    rec.mark("neutral");
    await page.keyboard.down("Shift");
    rec.mark("shift_down");
    await sleep(480);
    await glide(page, pA.x, pA.y, 720);
    rec.mark("lens_a");
    await sleep(950);
    await glide(page, pB.x, pB.y, 950);
    rec.mark("lens_b");
    await sleep(950);
    await page.keyboard.up("Shift");
    rec.mark("shift_up");
    await sleep(380);
    await glide(page, pA.x, pA.y, 620);
    rec.mark("hover_a");
    await sleep(1750); // ~1.2s dwell enters branch A; portal transition starts
    rec.mark("branch_entered");
    await sleep(1500); // portal transition → branch A scene fades in
    rec.mark("branch_arrived");
    await sleep(260);
    await syntheticPointerLook(page, 2400); // gentle 2.5D look on the branch A scene
    rec.mark("branch_look_done");
    await sleep(420);
    rec.mark("lens_end");
    await rec.stop();
  } finally {
    await context.close();
  }
}

/* ---------------- mode: ending (drive to final fork, lens previews, choose ending 3) ---------------- */
async function driveToFinalFork(page, log) {
  await page.evaluate(() => {
    const s = document.getElementById("speedSlider");
    if (s) {
      s.value = "1.2";
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  const s0 = await centerOf(page, "#startInteractiveBtn");
  await page.mouse.click(s0.x, s0.y);
  await sleep(160);
  await page.mouse.move(24, 1052); // park the pointer off-canvas so auto-play can advance
  const t0 = Date.now();
  let lastChoiceAt = 0;
  let choiceCount = 0;
  let lastLog = 0;
  for (let iter = 0; iter < 2400; iter++) {
    await sleep(260);
    const st = await page.evaluate(() => {
      const cueEl = document.getElementById("interactCue");
      const panel = document.getElementById("endingStoryPanel");
      const playBtn = document.getElementById("playBtn");
      const top = document.getElementById("topHudPill");
      const icEl = document.getElementById("interactCanvas");
      const overlayEl = document.getElementById("dagOverlay");
      const cueTxt = cueEl && !cueEl.classList.contains("hidden") ? cueEl.textContent || "" : "";
      const icOpen = Boolean(icEl && !icEl.classList.contains("hidden"));
      return {
        cue: cueTxt,
        ending: Boolean(panel && !panel.classList.contains("hidden")),
        play: playBtn ? playBtn.textContent : "",
        top: top ? top.textContent : "",
        forkLive: Boolean(icOpen || (overlayEl && !overlayEl.classList.contains("hidden"))),
        atChoicePool: cueTxt.includes("请选择梦境分支"),
      };
    });
    const elapsed = (Date.now() - t0) / 1000;
    if (elapsed - lastLog > 10) {
      lastLog = elapsed;
      log(`[ending] drive t=${elapsed.toFixed(0)}s ${st.top} | cue=${st.cue.slice(0, 20)} | play=${st.play}`);
    }
    if (st.ending) {
      log(`[ending] unexpectedly reached an ending at ${elapsed.toFixed(0)}s`);
      return { elapsed, choiceCount, atFinalFork: false };
    }
    if (st.atChoicePool && st.forkLive && Date.now() - lastChoiceAt > 900) {
      if (choiceCount === 0) {
        choiceCount = 1;
        lastChoiceAt = Date.now();
        log(`[ending] fork #1: press 1 (支线 A)`);
        await page.keyboard.press("1");
        await sleep(700);
        continue;
      }
      // at the final fork: leave the prompt live for the recorded mouse interaction
      log(`[ending] reached final fork at ${elapsed.toFixed(0)}s`);
      await sleep(500);
      return { elapsed, choiceCount, atFinalFork: true };
    }
    if (st.play.includes("自动穿行") && !st.atChoicePool) {
      await page.keyboard.press("Space");
      await sleep(260);
    }
  }
  throw new Error("drive to final fork did not converge within the loop budget");
}

async function recordFeatureEnding(browser, storyId) {
  const { context, page } = await newPage(browser);
  try {
    console.log(`[ending] auto-playing to the final fork for ${storyId} ...`);
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#startInteractiveBtn", { timeout: 60000 });
    await sleep(1200);
    const driven = await driveToFinalFork(page, console.log);
    if (!driven.atFinalFork) throw new Error("did not reach final fork");
    await page
      .waitForFunction(
        () => {
          const ic = document.getElementById("interactCanvas");
          const cue = document.getElementById("interactCue");
          return ic && !ic.classList.contains("hidden") && cue && !cue.classList.contains("hidden") && (cue.textContent || "").includes("请选择梦境分支");
        },
        null,
        { timeout: 15000 }
      )
      .catch(() => {});
    await sleep(700);

    const rec = new ScreencastRecorder(page, "feature_ending");
    await rec.start();
    await sleep(700);
    rec.mark("ending_rec");

    const cb = await page.locator("#glCanvas").boundingBox();
    const px = (u, v) => ({ x: cb.x + u * cb.width, y: cb.y + v * cb.height });
    const p1 = px(0.22, 0.44); // end_1 · 重回猫头鹰齿轮
    const p2 = px(0.78, 0.44); // end_2 · 封存熔炉警铃
    const p3 = px(0.34, 0.72); // end_3 · 凭「双生印记」揭露伪装
    const pN = px(0.5, 0.2);

    await glide(page, pN.x, pN.y, 520);
    await sleep(320);
    rec.mark("neutral");
    await page.keyboard.down("Shift");
    rec.mark("shift_down");
    await sleep(500);
    await glide(page, p1.x, p1.y, 760);
    rec.mark("lens_end1");
    await sleep(1000);
    await glide(page, p2.x, p2.y, 950);
    rec.mark("lens_end2");
    await sleep(1000);
    await glide(page, p3.x, p3.y, 760);
    rec.mark("lens_end3");
    await sleep(1000);
    await page.keyboard.up("Shift");
    rec.mark("shift_up");
    await sleep(420);
    // stay hovering end_3 for ~1.15s dwell → ending 3 portal
    await glide(page, p3.x, p3.y, 320);
    rec.mark("hover_end3");
    await sleep(1800);
    rec.mark("choice_entered");
    // ending 3 plays the depth_peel transition: drag left → right on the stage to peel the
    // depth layer and reveal the ending scene (completes once localU ≥ 0.35)
    await page
      .waitForFunction(
        () => {
          const cue = document.getElementById("interactCue");
          const cv = document.getElementById("glCanvas");
          const r = cv.getBoundingClientRect();
          if (!cue || cue.classList.contains("hidden") || !(cue.textContent || "").includes("拖拽剥离")) return false;
          const x = r.left + r.width * 0.5;
          const y = r.top + r.height * 0.5;
          const el = document.elementFromPoint(x, y);
          return Boolean(el && (el.id === "glCanvas" || el.closest("#viewportCard") === null || el.tagName === "CANVAS"));
        },
        null,
        { timeout: 9000 }
      )
      .catch(() => {});
    await sleep(450);
    rec.mark("peel_ready");
    const gb = await page.locator("#glCanvas").boundingBox();
    const yMid = gb.y + gb.height * 0.52;
    const x0 = gb.x + gb.width * 0.28;
    const x1 = gb.x + gb.width * 0.72;
    const cdp = await cdpFor(page);
    await glide(page, x0, yMid, 420);
    await sleep(220);
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: yMid, button: "left", buttons: 1, clickCount: 1 }).catch(() => {});
    const peelSteps = 30;
    for (let i = 1; i <= peelSteps; i++) {
      const x = x0 + ((x1 - x0) * i) / peelSteps;
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: +x.toFixed(1), y: yMid, button: "left", buttons: 1 }).catch(() => {});
      await sleep(24);
    }
    await sleep(220);
    rec.mark("peel_drag");
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: yMid, button: "left", buttons: 0, clickCount: 1 }).catch(() => {});
    rec.mark("peel_done");
    await page.waitForSelector("#endingStoryPanel:not(.hidden)", { timeout: 15000 });
    rec.mark("ending_shown");
    await sleep(3200); // let the epilogue stream + ending panel be read
    rec.mark("ending_end");
    await rec.stop();
    console.log(`[ending] drive summary: ${JSON.stringify(driven)}`);
  } finally {
    await context.close();
  }
}

/* ---------------- mode: map (full playthrough -> star-chart modal) ---------------- */
async function drivePlaythroughToEnding(page, log) {
  await page.evaluate(() => {
    const s = document.getElementById("speedSlider");
    if (s) {
      s.value = "1.2";
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  const s0 = await centerOf(page, "#startInteractiveBtn");
  await page.mouse.click(s0.x, s0.y);
  // park the pointer outside the stage card: the 2.5D hold keeps dwelling while the pointer
  // rests on the canvas, so the auto-driver must leave it for scenes to advance.
  await sleep(160);
  await page.mouse.move(24, 1052);
  const t0 = Date.now();
  let lastChoiceAt = 0;
  let choiceCount = 0;
  let lastLog = 0;
  for (let iter = 0; iter < 2400; iter++) {
    await sleep(260);
    const st = await page.evaluate(() => {
      const cueEl = document.getElementById("interactCue");
      const panel = document.getElementById("endingStoryPanel");
      const playBtn = document.getElementById("playBtn");
      const top = document.getElementById("topHudPill");
      const icEl = document.getElementById("interactCanvas");
      const overlayEl = document.getElementById("dagOverlay");
      return {
        cue: cueEl && !cueEl.classList.contains("hidden") ? cueEl.textContent || "" : "",
        ending: Boolean(panel && !panel.classList.contains("hidden")),
        play: playBtn ? playBtn.textContent : "",
        top: top ? top.textContent : "",
        // digit keys only work once the freeform hotspot canvas (or the DAG overlay) is actually up;
        // the cue text can appear a moment earlier, at the end-of-segment dwell.
        forkLive: Boolean((icEl && !icEl.classList.contains("hidden")) || (overlayEl && !overlayEl.classList.contains("hidden"))),
      };
    });
    const elapsed = (Date.now() - t0) / 1000;
    if (elapsed - lastLog > 8) {
      lastLog = elapsed;
      log(`[map] drive t=${elapsed.toFixed(0)}s ${st.top} | cue=${st.cue.slice(0, 26)} | play=${st.play}`);
    }
    if (st.ending) {
      log(`[map] ending reached after ${elapsed.toFixed(0)}s (choices made: ${choiceCount})`);
      return { elapsed, choiceCount };
    }
    if (st.cue.includes("选择梦境分支") && st.forkLive && Date.now() - lastChoiceAt > 900) {
      // first fork -> 1 (支线 A), final fork -> 3 (结局三 · 凭「双生印记」)
      const key = choiceCount === 0 ? "1" : "3";
      lastChoiceAt = Date.now();
      choiceCount++;
      log(`[map] fork #${choiceCount}: press ${key}`);
      await page.keyboard.press(key);
      await sleep(600);
      continue;
    }
    if (st.play.includes("自动穿行") && !st.cue.includes("选择梦境分支")) {
      // paused waiting for manual drag interaction -> Space toggles #playBtn (自动穿行)
      await page.keyboard.press("Space");
      await sleep(260);
    }
  }
  throw new Error("playthrough did not reach an ending within the loop budget");
}

async function recordFeatureMap(browser, storyId) {
  const { context, page } = await newPage(browser);
  try {
    console.log(`[map] auto-playing ${storyId} to unlock the full story route ...`);
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#startInteractiveBtn", { timeout: 60000 });
    await sleep(1200);
    const driven = await drivePlaythroughToEnding(page, console.log);
    await sleep(900);

    const rec = new ScreencastRecorder(page, "feature_map");
    await rec.start();
    await sleep(600);
    rec.mark("map_rec");
    const mapBtn = await centerOf(page, "#storyMapBtn");
    await glideClick(page, mapBtn.x, mapBtn.y, 440, 80);
    rec.mark("map_open");
    await page.waitForSelector(".story-map-card", { timeout: 10000 });
    await sleep(1100); // mask/starfield entrance + auto-centering on the current node
    rec.mark("map_ready");

    // Smooth wheel via raw CDP (fire-and-forget so steps are paced by sleep, not by
    // Playwright round-trip latency): ~14px every 18ms → a natural, steady scroll.
    const cdp = await context.newCDPSession(page);
    const findPill = async (matchText, opts = {}) =>
      page.evaluate(
        ([mt, rightOnly]) => {
          const scEl = document.querySelector(".story-map-scroll");
          const scR = scEl.getBoundingClientRect();
          const pills = [...document.querySelectorAll(".story-map-card .map-chain-pill")];
          for (const g of pills) {
            const txt = g.textContent || "";
            if (mt && !txt.includes(mt)) continue;
            const r = g.getBoundingClientRect();
            if (r.width < 10 || r.top < scR.top + 24 || r.bottom > scR.bottom - 20) continue;
            if (rightOnly && r.left < scR.left + scR.width * 0.5) continue;
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: txt.replace(/\s+/g, " ").slice(0, 30) };
          }
          return null;
        },
        [matchText, Boolean(opts.rightOnly)]
      );

    // If the target pill is scrolled out of view, wheel smoothly until it sits near the middle.
    const bringPillIntoView = async (matchText, opts = {}) => {
      const info = await page.evaluate(
        ([mt, rightOnly]) => {
          const scEl = document.querySelector(".story-map-scroll");
          const scR = scEl.getBoundingClientRect();
          for (const g of [...document.querySelectorAll(".story-map-card .map-chain-pill")]) {
            const txt = g.textContent || "";
            if (mt && !txt.includes(mt)) continue;
            const r = g.getBoundingClientRect();
            if (rightOnly && r.left < scR.left + scR.width * 0.5) continue;
            return { dy: r.top + r.height / 2 - (scR.top + scR.height * 0.55) };
          }
          return null;
        },
        [matchText, Boolean(opts.rightOnly)]
      );
      if (!info) return false;
      await wheelScrollSmooth(page, Math.round(info.dy), { stepPx: 16, intervalMs: 16 });
      await sleep(200);
      return true;
    };

    const clickPillByText = async (matchText, label, opts = {}) => {
      let target = await findPill(matchText, opts);
      if (!target) {
        await bringPillIntoView(matchText, opts);
        target = await findPill(matchText, opts);
      }
      if (!target) {
        console.warn(`[map] chain pill not found for "${matchText}"`);
        return false;
      }
      await glide(page, target.x, target.y, 460);
      await sleep(70);
      await page.mouse.click(target.x, target.y);
      rec.mark(label);
      console.log(`[map] clicked chain pill: ${target.text}`);
      await sleep(opts.afterMs || 750);
      return true;
    };

    const scrollToEdge = async (edge, label, { stepPx = 16, intervalMs = 16 } = {}) => {
      const cur = await cursorPos(page);
      const state = await page.evaluate(() => {
        const el = document.querySelector(".story-map-scroll");
        return { top: el.scrollTop, max: el.scrollHeight - el.clientHeight };
      });
      const target = edge === "top" ? 0 : state.max;
      const delta = target - state.top;
      if (Math.abs(delta) < 1) return state.top;
      const dir = delta >= 0 ? 1 : -1;
      const steps = Math.max(1, Math.round(Math.abs(delta) / stepPx));
      for (let i = 0; i < steps; i++) {
        cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cur.x, y: cur.y, deltaX: 0, deltaY: dir * stepPx }).catch(() => {});
        await sleep(intervalMs);
      }
      await sleep(220);
      const after = await page.evaluate(() => Math.round(document.querySelector(".story-map-scroll").scrollTop));
      if (label) rec.mark(label);
      console.log(`[map] smooth scroll ${edge}: ${Math.round(state.top)} -> ${after} (target ${Math.round(target)}, ${steps} steps)`);
      return after;
    };

    await sleep(650); // hold on the auto-centered view (current ending highlighted in gold)
    // bottom → expand the final trunk chain (已探索 5 幕: nodes 16..20) and settle on the ending
    await clickPillByText("已探索 5 幕", "map_expand_past");
    await scrollToEdge("bottom", "map_scroll_1");
    await sleep(250);
    // preview of the still-locked branch B (未解锁 4 幕)
    await clickPillByText("未解锁 4 幕", "map_expand_future", { rightOnly: true });
    await sleep(250);
    // retrace to the beginning of the star route
    await scrollToEdge("top", "map_scroll_top");
    await sleep(220);
    // expand remaining collapsed explored chains at the top (a7..a8, then n1..n4)
    await clickPillByText("已探索 2 幕", "map_expand_past2");
    await clickPillByText("已探索 4 幕", "map_expand_past4", { afterMs: 650 });
    await sleep(180);
    // guided tour of the fully expanded 25-node route: top → bottom
    await scrollToEdge("bottom", "map_scroll_2");
    await sleep(500);

    const closeBtn = await centerOf(page, ".story-map-close");
    await glideClick(page, closeBtn.x, closeBtn.y, 480, 80);
    rec.mark("map_close");
    await sleep(450);
    rec.mark("map_end");
    await rec.stop();
    console.log(`[map] drive summary: ${JSON.stringify(driven)}`);
  } finally {
    await context.close();
  }
}

/* ---------------- short interactive story, from first frame to story map ---------------- */
async function recordCinema(browser, storyId) {
  const { context, page } = await newPage(browser);
  const captureFps = Number(argValue("--capture-fps", "30"));
  if (!Number.isInteger(captureFps) || captureFps < 1 || captureFps > 60) throw new Error("--capture-fps must be an integer between 1 and 60");
  const prefix = args.includes("--dark") ? "dark" : "short";
  const name = `${prefix}_${storyId}_cinema${captureFps === 60 ? "_60fps" : ""}`;
  const pack = path.join(RAW_DIR, `${name}.${process.pid}.pack`);
  const metaPath = path.join(RAW_DIR, `${name}.${process.pid}.frames.json`);
  try {
    // Drive the player's clock one frame at a time. Screenshot latency never advances the story.
    await page.addInitScript((fps) => {
      let time = performance.now();
      let nextFrame;
      window.__dreamWarpScheduleFrame = (callback) => { nextFrame = callback; };
      window.__dreamWarpFrameReady = () => Boolean(nextFrame);
      window.__dreamWarpStepFrame = () => {
        const callback = nextFrame;
        nextFrame = null;
        time += 1000 / fps;
        callback(time);
        return !document.getElementById("endingStoryPanel").classList.contains("hidden");
      };
    }, captureFps);
    await page.route("**/web/app.js?*", (route) => route.fulfill({ path: path.join(ROOT, "web", "app.js"), contentType: "text/javascript" }));
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded" });
    const start = page.locator("#startCinemaBtn");
    await start.waitFor();
    await page.locator("#speedSlider").evaluate((slider) => {
      slider.value = slider.max;
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.addStyleTag({ content: "#__demo_cursor, .__demo_ripple { display: none !important }" });
    await start.click();
    await page.mouse.move(8, VIEWPORT.height - 8);
    await page.waitForFunction(() => window.__dreamWarpFrameReady(), null, { timeout: 30000 });
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    let offset = 0;
    let endingAt = null;
    const fd = fs.openSync(pack, "w");
    try {
      for (let index = 0; index < 120 * captureFps; index++) {
        const state = await page.evaluate(() => window.__dreamWarpFrameReady() ? window.__dreamWarpStepFrame() : null);
        if (state === null) {
          await page.waitForFunction(() => window.__dreamWarpFrameReady(), null, { timeout: 30000 });
          index--;
          continue;
        }
        const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 91 });
        const frame = Buffer.from(data, "base64");
        fs.writeSync(fd, frame);
        frames.push({ t: index / captureFps, off: offset, len: frame.length });
        offset += frame.length;
        if (state && endingAt === null) endingAt = index;
        if (index % (captureFps * 5) === 0) console.log(`[cinema] ${index / captureFps}s captured`);
        if (endingAt !== null && index - endingAt >= Math.round(1.8 * captureFps)) break;
      }
    } finally {
      fs.closeSync(fd);
    }
    if (endingAt === null) throw new Error("The story did not reach an ending within 120 seconds");
    const duration = frames.length / captureFps;
    fs.writeFileSync(metaPath, JSON.stringify({ name, ...VIEWPORT, pack, frames, endedT: duration }));
    const clip = path.join(REC_DIR, `${name}.mp4`);
    const stagedClip = path.join(REC_DIR, `${name}.${process.pid}.mp4`);
    const result = spawnSync("python", [path.join(__dirname, "assemble_clip.py"), metaPath, stagedClip, "--fps", String(captureFps)], { stdio: "inherit" });
    if (result.status !== 0) throw new Error(`assemble_clip failed for ${name}`);
    fs.renameSync(stagedClip, clip);
    fs.writeFileSync(path.join(REC_DIR, `${name}.timeline.json`), JSON.stringify({
      name, viewport: VIEWPORT, fps: captureFps, captureFps, duration, capturedFrames: frames.length,
      clip: `recordings/${name}.mp4`, events: [{ name: "cinema_start", t: 0 }, { name: "cinema_end", t: duration }],
    }, null, 2));
  } finally {
    await context.close();
  }
}

async function recordShortPlayback(browser, storyId) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "outputs", "stories", storyId, "manifest.json"), "utf8"));
  const nodes = manifest.dag?.nodes || {};
  const fork = Object.values(nodes).find((node) => (node.choices || []).some((choice) =>
    manifest.segments[nodes[choice.next]?.segment]?.transition === "depth_peel"
  ));
  const peelChoice = fork?.choices.find((choice) => manifest.segments[nodes[choice.next].segment].transition === "depth_peel");
  if (!peelChoice?.region) throw new Error("A branch with a depth-peel ending and a visible hotspot is required");

  const { context, page } = await newPage(browser);
  try {
    await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#startInteractiveBtn").waitFor({ timeout: 60000 });
    const hold = new ScreencastRecorder(page, `short_${storyId}_hold`);
    await hold.start();
    await sleep(700);
    const start = await centerOf(page, "#startInteractiveBtn");
    hold.mark("start_click");
    await glideClick(page, start.x, start.y, 500);
    await page.locator("#pomHintBadge:not(.hidden)").waitFor({ timeout: 20000 });
    hold.mark("hold_hint");
    await syntheticPointerLook(page, 5600);
    hold.mark("hold_end");
    await page.evaluate(() => document.getElementById("viewportCard").dispatchEvent(new PointerEvent("pointerleave")));
    await page.mouse.move(24, VIEWPORT.height - 28);
    await sleep(3100);
    hold.mark("motion_end");
    await hold.stop();

    const forkReady = page.locator("#interactCanvas:not(.hidden)");
    for (let i = 0; i < 180 && !(await forkReady.isVisible()); i++) {
      if ((await page.locator("#playBtn").textContent()).includes("自动穿行")) await page.keyboard.press("Space");
      await sleep(500);
    }
    await forkReady.waitFor({ timeout: 10000 });
    const playback = new ScreencastRecorder(page, `short_${storyId}_playback`);
    await playback.start();
    playback.mark("fork_ready");
    const canvas = await page.locator("#glCanvas").boundingBox();
    const point = ([u, v]) => [canvas.x + u * canvas.width, canvas.y + v * canvas.height];
    await glide(page, ...point([0.5, 0.18]), 480);
    await page.keyboard.down("Shift");
    playback.mark("mirror_open");
    await sleep(560);
    for (const choice of fork.choices) {
      await glide(page, ...point(choice.region), 900);
      await sleep(1600);
    }
    await glide(page, ...point(peelChoice.region), 700);
    await page.keyboard.up("Shift");
    playback.mark("choose_ending");
    await page.waitForFunction(() => {
      const cue = document.getElementById("interactCue");
      return !cue.classList.contains("hidden") && cue.textContent.includes("拖拽剥离");
    }, null, { timeout: 15000 });
    playback.mark("peel_ready");
    const [x0, y] = point([0.28, 0.52]);
    const [x1] = point([0.72, 0.52]);
    const cdp = await cdpFor(page);
    await glide(page, x0, y, 560);
    await sleep(620);
    playback.mark("peel_drag");
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y, button: "left", buttons: 1, clickCount: 1 });
    for (let step = 1; step <= 36; step++) {
      const x = x0 + (x1 - x0) * step / 36;
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
      await sleep(28);
    }
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y, button: "left", buttons: 0, clickCount: 1 });
    await page.locator("#endingStoryPanel:not(.hidden)").waitFor({ timeout: 15000 });
    playback.mark("ending_shown");
    await sleep(3600);
    const map = await centerOf(page, "#storyMapBtn");
    playback.mark("map_open");
    await glideClick(page, map.x, map.y, 680);
    await page.locator(".story-map-card").waitFor();
    playback.mark("map_ready");
    await sleep(1700);
    const group = page.locator(".story-map-card .map-chain-pill").first();
    if (await group.count()) {
      await group.scrollIntoViewIfNeeded();
      const box = await group.boundingBox();
      await glideClick(page, box.x + box.width / 2, box.y + box.height / 2, 540);
      await sleep(780);
    }
    const visited = page.locator(".story-map-card .map-node-past:not(.map-chain-pill)").last();
    if (await visited.count()) {
      await visited.scrollIntoViewIfNeeded();
      const box = await visited.boundingBox();
      await glideClick(page, box.x + box.width / 2, box.y + box.height / 2, 620);
      playback.mark("rewind");
    }
    await sleep(4200);
    playback.mark("map_end");
    await playback.stop();
  } finally {
    await context.close();
  }
}

/* ---------------- main ---------------- */
async function main() {
  const browser = await launch();
  try {
    if (mode === "home" || mode === "all") {
      const storyId = argValue("--story", "dream_dunhuang_deer");
      await recordHome(browser, storyId);
    }
    if (mode === "stories" || mode === "all") {
      const idsArg = argValue("--ids", "");
      const ids = idsArg ? idsArg.split(",").map((s) => s.trim()).filter(Boolean) : specs.map((s) => s.id);
      for (const id of ids) {
        await recordStoryHold(browser, id);
      }
    }
    if (mode === "feature" || mode === "hold") {
      const fid = argValue("--id", "chronos_clocktower_mystery_22");
      // long 2.5D hold clip for the featured story
      await recordStoryHold(browser, fid, { outName: "feature_hold", holdMs: 7600 });
    }
    if (mode === "feature") {
      const fid = argValue("--id", "chronos_clocktower_mystery_22");
      await recordFeatureLens(browser, fid);
      await recordFeatureEnding(browser, fid);
      await recordFeatureMap(browser, fid);
    }
    if (mode === "ending") {
      await recordFeatureEnding(browser, argValue("--id", "chronos_clocktower_mystery_22"));
    }
    if (mode === "lens") {
      await recordFeatureLens(browser, argValue("--id", "chronos_clocktower_mystery_22"));
    }
    if (mode === "map") {
      await recordFeatureMap(browser, argValue("--id", "chronos_clocktower_mystery_22"));
    }
    if (mode === "short") {
      const storyId = argValue("--id", "mirror_clock_labyrinth_demo");
      await recordCinema(browser, storyId);
      await recordShortPlayback(browser, storyId);
    }
    if (mode === "cinema") {
      await recordCinema(browser, argValue("--id", "mirror_clock_labyrinth"));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[recorder error]", err);
  process.exit(1);
});
