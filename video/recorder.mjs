/**
 * Playwright recorder for the DreamWarp demo video (Plan B).
 *
 * Modes:
 *   node recorder.mjs home --story dream_inverted_sundial
 *       Drives web/home.html with a REAL /api/dream call (local serve_web.py + DeepSeek),
 *       types the seed text, picks style/length/aspect/tone, clicks generate, shows the result.
 *   node recorder.mjs stories [--ids id1,id2]
 *       Records the player (2.5D hold + star-chart sidebar) for each generated story that has
 *       outputs/stories/<id>/manifest.json.
 *   node recorder.mjs all
 *
 * Outputs: video/recordings/*.webm + matching *.timeline.json (event times in seconds).
 * Uses the locally installed Microsoft Edge (no browser download required).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SPECS_PATH = path.join(__dirname, "story_specs.json");
const REC_DIR = path.join(__dirname, "public", "recordings");
const RAW_DIR = path.join(REC_DIR, "raw");
const BASE = process.env.DW_BASE_URL || "http://127.0.0.1:8000";
const VIEWPORT = { width: 1920, height: 1080 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const mode = args[0] || "all";
function argValue(name, fallback = "") {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const specs = JSON.parse(fs.readFileSync(SPECS_PATH, "utf-8"));
const specById = Object.fromEntries(specs.map((s) => [s.id, s]));

fs.mkdirSync(RAW_DIR, { recursive: true });

const CURSOR_INIT = () => {
  const ensure = () => {
    if (document.getElementById("__demo_cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__demo_cursor { position: fixed; left: 0; top: 0; width: 30px; height: 30px; margin: -15px 0 0 -15px;
        pointer-events: none; z-index: 2147483647; transition: transform .08s ease-out; }
      #__demo_cursor .ring { position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(253,230,138,.95);
        box-shadow: 0 0 14px rgba(253,230,138,.75), inset 0 0 8px rgba(253,230,138,.35); }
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
    document.body.appendChild(el);
    const move = (e) => {
      el.style.left = e.clientX + "px";
      el.style.top = e.clientY + "px";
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

async function newRecordedPage(browser, name) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    recordVideo: { dir: RAW_DIR, size: VIEWPORT },
  });
  const page = await context.newPage();
  await page.addInitScript(CURSOR_INIT);
  const t0 = Date.now();
  const events = [];
  const mark = (name, extra = {}) => events.push({ name, t: +((Date.now() - t0) / 1000).toFixed(3), ...extra });
  return { context, page, t0, events, mark, name };
}

async function finishRecording(session) {
  const { context, page, events, name } = session;
  const video = page.video();
  await context.close();
  const rawPath = await video.path();
  const dst = path.join(REC_DIR, `${name}.webm`);
  fs.copyFileSync(rawPath, dst);
  fs.writeFileSync(path.join(REC_DIR, `${name}.timeline.json`), JSON.stringify({ name, viewport: VIEWPORT, events }, null, 2));
  console.log(`[saved] ${dst} (${(fs.statSync(dst).size / 1048576).toFixed(1)} MB)`);
}

async function smoothMove(page, x, y, steps = 26) {
  await page.mouse.move(x, y, { steps });
}

async function centerOf(page, selector) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: "visible", timeout: 20000 });
  const box = await el.boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

async function recordHome(browser, storyId) {
  const spec = specById[storyId];
  if (!spec) throw new Error(`Unknown story spec: ${storyId}`);
  const session = await newRecordedPage(browser, `home_${storyId}`);
  const { page, mark } = session;
  let resolveDream;
  const dreamResponsePromise = new Promise((resolve) => { resolveDream = resolve; });
  page.on("response", async (resp) => {
    try {
      if (resp.url().includes("/api/dream") && resp.request().method() === "POST") {
        const data = await resp.json();
        resolveDream(data);
      }
    } catch (_) {}
  });
  console.log(`[home] recording real /api/dream flow for ${storyId} ...`);
  await page.goto(`${BASE}/web/home.html`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector("#dreamGenerateBtn", { timeout: 20000 });
  await sleep(2200);
  mark("home_ready");

  // 1) focus textarea and type the seed text like a human
  const inputSel = "#dreamSeedInput";
  const inputC = await centerOf(page, inputSel);
  await smoothMove(page, inputC.x, inputC.y, 22);
  await sleep(350);
  await page.mouse.click(inputC.x, inputC.y);
  mark("input_clicked");
  await sleep(350);
  await page.keyboard.type(spec.seed_text, { delay: 42 });
  mark("typing_done");
  await sleep(450);

  // 2) pick style / length / aspect / tone pills
  const clickPill = async (sel, label) => {
    const c = await centerOf(page, sel);
    await smoothMove(page, c.x, c.y, 20);
    await sleep(220);
    await page.mouse.click(c.x, c.y);
    mark(`pill_${label}`);
    await sleep(380);
  };
  await clickPill(`#styleOptions .pill[data-style="${spec.style_preset}"]`, "style");
  await clickPill(`#lengthOptions .pill[data-stages="${spec.target_stages}"]`, "length");
  await clickPill(`#aspectOptions .pill[data-aspect="${spec.aspect_ratio}"]`, "aspect");
  await clickPill(`#toneOptions .pill[data-tone="${spec.tone}"]`, "tone");
  if (spec.style_preset === "custom" && spec.custom_style) {
    await page.locator(".adv-box summary").first().click();
    await sleep(300);
    const cs = await centerOf(page, "#customStyleInput");
    await smoothMove(page, cs.x, cs.y, 16);
    await page.mouse.click(cs.x, cs.y);
    await page.keyboard.type(spec.custom_style, { delay: 38 });
    mark("custom_style_done");
    await sleep(300);
  }

  // 3) click generate -> REAL /api/dream call
  const genC = await centerOf(page, "#dreamGenerateBtn");
  await smoothMove(page, genC.x, genC.y, 20);
  await sleep(250);
  await page.mouse.click(genC.x, genC.y);
  mark("generate_clicked");
  await page.waitForSelector("#dreamResult:not(.hidden)", { timeout: 210000 });
  mark("result_shown");
  console.log(`[home] live result rendered at t=${((Date.now() - session.t0) / 1000).toFixed(1)}s`);
  // Persist the EXACT storyboard returned by the real /api/dream call so the animation
  // compiled on the school cluster matches the story shown in the video 1:1.
  const dreamData = await Promise.race([dreamResponsePromise, sleep(8000).then(() => null)]);
  if (dreamData && dreamData.ok && dreamData.storyboard) {
    fs.writeFileSync(
      path.join(REC_DIR, `home_${storyId}.response.json`),
      JSON.stringify(dreamData, null, 2)
    );
    const sb = dreamData.storyboard;
    sb.id = storyId;
    sb.dream_story = dreamData.story || {};
    sb.video_spec = spec;
    sb.generation_meta = {
      source: "live /api/dream (recorded in home UI)",
      llm_model: (dreamData.trace || {}).model || null,
      estimated_minutes: dreamData.estimated_minutes,
      audit_valid: (dreamData.audit || {}).valid,
    };
    const outDir = path.join(ROOT, "outputs", "stories", storyId);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "storyboard.json"), JSON.stringify(sb, null, 2) + "\n");
    console.log(`[home] captured live storyboard -> outputs/stories/${storyId}/storyboard.json (${(sb.stages || []).length} stages, title=${sb.title})`);
  } else {
    console.warn("[home] WARNING: did not capture /api/dream response JSON");
  }
  await sleep(1800);

  // 4) scroll through result cards slowly (real wheel events)
  await page.mouse.move(960, 760, { steps: 18 });
  await sleep(300);
  for (let i = 0; i < 9; i++) {
    await page.mouse.wheel(0, 140);
    await sleep(260);
  }
  mark("result_scroll_1");
  await sleep(900);
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 150);
    await sleep(260);
  }
  mark("result_scroll_2");
  await sleep(1600);
  // hover the compile button if visible (without clicking to avoid a duplicate cluster job)
  const compileBtn = page.locator("#compileDreamBtn");
  if (await compileBtn.isVisible().catch(() => false)) {
    const box = await compileBtn.boundingBox();
    if (box) {
      await smoothMove(page, box.x + box.width / 2, box.y + box.height / 2, 18);
      await sleep(900);
      mark("compile_hover");
    }
  }
  await sleep(1400);
  mark("home_end");
  await finishRecording(session);
}

async function recordStory(browser, storyId) {
  const manifest = path.join(ROOT, "outputs", "stories", storyId, "manifest.json");
  if (!fs.existsSync(manifest)) {
    console.log(`[skip] ${storyId}: manifest not pulled yet (${manifest})`);
    return false;
  }
  const session = await newRecordedPage(browser, `story_${storyId}`);
  const { page, mark } = session;
  console.log(`[story] recording player clip for ${storyId} ...`);
  await page.goto(`${BASE}/web/index.html?story=story_${storyId}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#startOverlay:not(.hidden)", { timeout: 60000 });
  await sleep(1400);
  mark("overlay_ready");
  const startC = await centerOf(page, "#startCinemaBtn");
  await smoothMove(page, startC.x, startC.y, 18);
  await sleep(300);
  await page.mouse.click(startC.x, startC.y);
  mark("start_clicked");

  // wait for a 2.5D hold hint, then move the mouse across the canvas to show pointer-look parallax
  try {
    await page.waitForSelector("#pomHintBadge:not(.hidden)", { timeout: 25000 });
    mark("hold_hint");
  } catch (_) {
    mark("hold_hint_timeout");
  }
  await sleep(700);
  const canvasBox = await page.locator("#glCanvas").boundingBox();
  if (canvasBox) {
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2;
    const rx = canvasBox.width * 0.28;
    const ry = canvasBox.height * 0.22;
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      await page.mouse.move(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
      await sleep(70);
    }
    mark("pointer_look_done");
  }
  await sleep(1200);
  // if the hold is still up, keep hovering gently; otherwise let motion play and capture next hold
  try {
    await page.waitForSelector("#pomHintBadge:not(.hidden)", { timeout: 12000 });
    mark("second_hold");
    await sleep(1800);
  } catch (_) {
    await sleep(1800);
  }
  await sleep(900);
  mark("story_end");
  await finishRecording(session);
  return true;
}

async function main() {
  const browser = await launch();
  try {
    if (mode === "home" || mode === "all") {
      const storyId = argValue("--story", "dream_inverted_sundial");
      await recordHome(browser, storyId);
    }
    if (mode === "stories" || mode === "all") {
      const idsArg = argValue("--ids", "");
      const ids = idsArg ? idsArg.split(",").map((s) => s.trim()).filter(Boolean) : specs.map((s) => s.id);
      for (const id of ids) {
        await recordStory(browser, id);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[recorder error]", err);
  process.exit(1);
});
