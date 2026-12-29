/**
 * Collects recording timelines + storyboard/manifest metadata into a typed TS module
 * consumed by the Remotion composition.
 *
 *   node build_video_data.mjs [--home-story dream_dunhuang_deer]
 *
 * Inputs:
 *   video/public/recordings/home_<id>.mp4 + .timeline.json + .response.json
 *   video/public/recordings/story_<id>.mp4 + .timeline.json (kaleidoscope shorts)
 *   video/public/recordings/feature_hold.mp4 / feature_lens.mp4 / feature_map.mp4
 *   outputs/stories/<id>/storyboard.json + manifest.json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const REC_DIR = path.join(__dirname, "public", "recordings");
const ASSET_DIR = path.join(__dirname, "public", "assets");
const OUT_TS = path.join(__dirname, "remotion", "src", "generatedData.ts");

const args = process.argv.slice(2);
function argValue(name, fallback = "") {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const STYLE_LABELS = {
  watercolor_storybook: "治愈水彩绘本",
  monument_valley: "纪念碑谷",
  oil_painting: "古典油画",
  ukiyo_e_woodblock: "浮世绘木刻版画",
  ink_wash_scroll: "东方水墨青绿长卷",
  custom: "自定义画风",
};
const STYLE_ICONS = {
  watercolor_storybook: "📖",
  monument_valley: "🏛",
  oil_painting: "🎨",
  ukiyo_e_woodblock: "🌊",
  ink_wash_scroll: "🖌",
  custom: "✨",
};
const OP_LABELS = {
  zoom_in: "推近",
  zoom_out: "拉远",
  rotate180: "翻转180°",
  rotate90: "旋转90°",
  luma_invert: "明暗反相",
  color_invert: "色彩反相",
  rgb_cycle: "色相循环",
  quad_swap: "四宫格交换",
  transpose: "对角折叠",
  inner_circle: "内圆转盘",
  concentric_rings: "同心圆环",
  roll_x_half: "横向卷轴",
  flip_v: "上下镜像",
  flip_h: "左右镜像",
  hybrid: "远近隐藏",
  dual_portal_out: "双门拉远",
  dual_portal_in: "双门推近",
  jigsaw: "拼图",
  transition: "转场",
  warp: "光学变换",
};
const opLabel = (o) => OP_LABELS[o] || o;

// Kaleidoscope order: short → epic, one work per visual style (+ custom Dunhuang).
const KALEIDO_ORDER = [
  "dream_whale_library",
  "dream_inverted_sundial",
  "dream_dunhuang_deer",
  "dream_lantern_bridge",
  "dream_bronze_furnace",
];
const FEATURE_ID = "chronos_clocktower_mystery_22";

const specs = JSON.parse(fs.readFileSync(path.join(__dirname, "story_specs.json"), "utf-8"));
const specById = Object.fromEntries(specs.map((s) => [s.id, s]));
const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch (_) {
    return null;
  }
};
const fileExists = (p) => fs.existsSync(p);

function lengthLabel(stages) {
  if (stages >= 22) return "史诗长篇";
  if (stages >= 12) return "长篇";
  if (stages >= 7) return "中篇";
  return "短篇";
}

/* ---------------- kaleidoscope stories ---------------- */
const stories = [];
for (const id of KALEIDO_ORDER) {
  const spec = specById[id];
  if (!spec) continue;
  const clipRel = `recordings/story_${id}.mp4`;
  const clipPath = path.join(__dirname, "public", clipRel);
  if (!fileExists(clipPath)) continue;
  // optional 1.6x retimed 132-frame clip (2.2s @ 60fps) for the brisk style showcase
  const fastRel = `recordings/story_${id}_fast.mp4`;
  const useFast = fileExists(path.join(__dirname, "public", fastRel));
  const timeline = readJson(path.join(REC_DIR, `story_${id}.timeline.json`));
  const sb = readJson(path.join(ROOT, "outputs", "stories", id, "storyboard.json")) || {};
  const manifest = readJson(path.join(ROOT, "outputs", "stories", id, "manifest.json"));
  const dream = sb.dream_story || {};
  const stages = sb.stages || [];
  const transitions = sb.transitions || [];
  const ops = transitions.map((t) => t && t.type).filter(Boolean);
  const events = (timeline && timeline.events) || [];
  const lastT = events.length ? events[events.length - 1].t : 12;
  const beats = [];
  stages.slice(0, 4).forEach((st) => {
    if (Array.isArray(st.narration_beats) && st.narration_beats.length) beats.push(String(st.narration_beats[0]));
    else if (st.subtitle) beats.push(String(st.subtitle));
  });
  const rawStyle = sb.style || spec.style_preset;
  const knownStyle = Boolean(STYLE_LABELS[rawStyle]);
  stories.push({
    id,
    title: dream.title || sb.title || spec.title_hint || id,
    logline: dream.logline || "",
    styleId: rawStyle,
    styleLabel: knownStyle ? STYLE_LABELS[rawStyle] : "自定义画风",
    styleIcon: STYLE_ICONS[rawStyle] || "✨",
    customStyle: knownStyle ? "" : spec.custom_style || rawStyle,
    stages: stages.length || spec.target_stages,
    aspect: sb.aspect_ratio || spec.aspect_ratio,
    tone: spec.tone,
    ops,
    opLabels: ops.map(opLabel),
    beats,
    hasAnimation: Boolean(manifest),
    clip: useFast ? fastRel : clipRel,
    clipDuration: useFast ? 132 / 60 : Math.max(10, lastT + 1.0),
    fast: useFast,
    events,
    lengthLabel: lengthLabel(stages.length || spec.target_stages),
    isHomeGenerated: id === argValue("--home-story", "dream_dunhuang_deer"),
  });
}

/* ---------------- home live clip ---------------- */
const homeStoryId = argValue("--home-story", "dream_dunhuang_deer");
let homeClip = null;
{
  const tl = readJson(path.join(REC_DIR, `home_${homeStoryId}.timeline.json`));
  const clipPath = path.join(__dirname, "public", `recordings/home_${homeStoryId}.mp4`);
  if (tl && fileExists(clipPath)) {
    const resp = readJson(path.join(REC_DIR, `home_${homeStoryId}.response.json`));
    const sb = (resp && resp.storyboard) || readJson(path.join(ROOT, "outputs", "stories", homeStoryId, "storyboard.json")) || {};
    const dream = (resp && resp.story) || sb.dream_story || {};
    const stages = sb.stages || [];
    const transitions = sb.transitions || [];
    const events = tl.events || [];
    const rawStyle = sb.style || "custom";
    const knownStyle = Boolean(STYLE_LABELS[rawStyle]);
    const spec = specById[homeStoryId] || {};
    homeClip = {
      storyId: homeStoryId,
      clip: `recordings/home_${homeStoryId}.mp4`,
      clipDuration: Math.max(10, (events.length ? events[events.length - 1].t : 20) + 1.0),
      events,
      seedText: dream.seed_text || spec.seed_text || "",
      title: dream.title || sb.title || homeStoryId,
      logline: dream.logline || "",
      storyText: dream.story || "",
      styleId: rawStyle,
      styleLabel: knownStyle ? STYLE_LABELS[rawStyle] : "自定义画风",
      customStyle: knownStyle ? "" : spec.custom_style || rawStyle,
      stages: stages.length,
      aspect: sb.aspect_ratio || spec.aspect_ratio || "4:3",
      tone: spec.tone || "",
      ops: transitions.map((t) => t && t.type).filter(Boolean),
      opLabels: transitions.map((t) => opLabel(t && t.type)),
      stageCards: stages.slice(0, 8).map((st) => ({
        label: st.label || "",
        subtitle: st.subtitle || "",
        action: st.action_beat || "",
        beats: Array.isArray(st.narration_beats) ? st.narration_beats.slice(0, 2) : [],
      })),
    };
  }
}

/* ---------------- featured 22-stage branching story ---------------- */
function buildFeature() {
  const dir = path.join(ROOT, "outputs", "stories", FEATURE_ID);
  const sb = readJson(path.join(dir, "storyboard.json"));
  const manifest = readJson(path.join(dir, "manifest.json"));
  if (!sb || !manifest) return null;
  fs.mkdirSync(path.join(ASSET_DIR, FEATURE_ID), { recursive: true });
  const stages = sb.stages || [];
  const transitions = sb.transitions || [];
  const ops = transitions.map((t) => t && t.type);
  const stageImgs = [];
  for (let i = 0; i < stages.length; i++) {
    const src = path.join(dir, `stage_${i}.png`);
    if (!fileExists(src)) continue;
    const rel = `assets/${FEATURE_ID}/stage_${i}.png`;
    fs.copyFileSync(src, path.join(__dirname, "public", rel));
    stageImgs.push({
      index: i,
      src: rel,
      label: stages[i].label || `S${i}`,
      subtitle: stages[i].subtitle || "",
      prompt: stages[i].prompt || "",
    });
  }
  const depthSrc = path.join(dir, "stage_1_depth.png");
  let depthImg = "";
  if (fileExists(depthSrc)) {
    depthImg = `assets/${FEATURE_ID}/stage_1_depth.png`;
    fs.copyFileSync(depthSrc, path.join(__dirname, "public", depthImg));
  }
  const SPATIAL = new Set(["zoom_in", "zoom_out", "dual_portal_out", "dual_portal_in", "transition"]);
  const cores = [];
  transitions.forEach((t, idx) => {
    if (SPATIAL.has(t.type)) return;
    const a = stages[idx];
    const b = stages[idx + 1];
    if (!a || !b) return;
    cores.push({
      op: t.type,
      opLabel: opLabel(t.type),
      a: idx,
      b: idx + 1,
      subA: a.subtitle || "",
      subB: b.subtitle || "",
      promptA: a.prompt || "",
      promptB: b.prompt || "",
      imgA: `assets/${FEATURE_ID}/stage_${idx}.png`,
      imgB: `assets/${FEATURE_ID}/stage_${idx + 1}.png`,
    });
  });
  const posterIdx = [1, 4, 5, 7, 10, 13, 16, 19];
  const posterImgs = posterIdx
    .filter((i) => fileExists(path.join(dir, `stage_${i}.png`)))
    .map((i) => ({
      src: `assets/${FEATURE_ID}/stage_${i}.png`,
      caption: stages[i].subtitle || `S${i}`,
      index: i,
    }));
  const dag = manifest.dag || {};
  const nodes = dag.nodes || {};
  const forks = Object.values(nodes).filter((n) => Array.isArray(n.choices) && n.choices.length > 0);
  const endings = Object.values(nodes).filter((n) => n.ending);
  const readClip = (name) => {
    const tl = readJson(path.join(REC_DIR, `${name}.timeline.json`));
    if (!tl || !fileExists(path.join(__dirname, "public", `recordings/${name}.mp4`))) return null;
    const ev = tl.events || [];
    return {
      clip: `recordings/${name}.mp4`,
      duration: tl.duration || (ev.length ? ev[ev.length - 1].t + 0.5 : 15),
      events: ev,
    };
  };
  return {
    id: FEATURE_ID,
    title: sb.title || manifest.title || FEATURE_ID,
    logline: sb.story_input || "",
    styleLabel: "古典油画",
    styleIcon: "🎨",
    tone: "时钟解谜 · 悬疑推理",
    stages: stages.length,
    totalNodes: Object.keys(nodes).length,
    forks: forks.length,
    endings: endings.length,
    aspect: "1:1",
    ops,
    opLabels: ops.map(opLabel),
    cores,
    stageImgs,
    posterImgs,
    depthImg,
    clips: {
      hold: readClip("feature_hold"),
      lens: readClip("feature_lens"),
      ending: readClip("feature_ending"),
      map: readClip("feature_map"),
    },
  };
}
const feature = buildFeature();

/* ---------------- emit TS ---------------- */
const banner = `// AUTO-GENERATED by video/build_video_data.mjs — do not edit by hand.\n`;
const content =
  banner +
  `export type TimelineEvent = { name: string; t: number };
export type StoryClip = {
  id: string; title: string; logline: string; styleId: string; styleLabel: string; styleIcon: string;
  customStyle: string; stages: number; aspect: string; tone: string; ops: string[]; opLabels: string[];
  beats: string[]; hasAnimation: boolean; clip: string; clipDuration: number; fast: boolean; events: TimelineEvent[];
  lengthLabel: string; isHomeGenerated: boolean;
};
export type HomeClip = {
  storyId: string; clip: string; clipDuration: number; events: TimelineEvent[]; seedText: string; title: string;
  logline: string; storyText: string; styleId: string; styleLabel: string; customStyle: string; stages: number; aspect: string; tone: string;
  ops: string[]; opLabels: string[];
  stageCards: { label: string; subtitle: string; action: string; beats: string[] }[];
};
export type CoreOp = {
  op: string; opLabel: string; a: number; b: number; subA: string; subB: string; promptA: string; promptB: string;
  imgA: string; imgB: string;
};
export type FeatureClip = {
  id: string; title: string; logline: string; styleLabel: string; styleIcon: string; tone: string;
  stages: number; totalNodes: number; forks: number; endings: number; aspect: string;
  ops: string[]; opLabels: string[]; cores: CoreOp[];
  stageImgs: { index: number; src: string; label: string; subtitle: string; prompt: string }[];
  posterImgs: { src: string; caption: string; index: number }[];
  depthImg: string;
  clips: {
    [k: string]: { clip: string; duration: number; events: TimelineEvent[] } | null;
  };
};

export const stories: StoryClip[] = ${JSON.stringify(stories, null, 2)};

export const homeClip: HomeClip | null = ${JSON.stringify(homeClip, null, 2)};

export const feature: FeatureClip | null = ${JSON.stringify(feature, null, 2)};
`;
fs.writeFileSync(OUT_TS, content);
console.log(
  `[build_video_data] stories=${stories.length} home=${homeClip ? homeClip.storyId : "none"} feature=${feature ? `${feature.id} cores=${feature.cores.length} imgs=${feature.stageImgs.length}` : "none"} -> ${OUT_TS}`
);
