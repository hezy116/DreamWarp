import { feature, homeClip, stories, type TimelineEvent } from "./generatedData";

export const FPS = 60;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export type ClipWindow = { clip: string; duration: number; events: TimelineEvent[] };

export type Segment =
  | { kind: "intro"; from: number; duration: number }
  | { kind: "agenda"; from: number; duration: number }
  | { kind: "homeTyping"; from: number; duration: number; trimStart: number }
  | { kind: "homeLoading"; from: number; duration: number; trimStart: number }
  | {
      kind: "homeResult";
      from: number;
      duration: number;
      trimStart: number;
      resultShown: number;
      scrollBible: number;
      scrollGenerate: number;
      compileHover: number;
    }
  | { kind: "featurePoster"; from: number; duration: number }
  | { kind: "featureLens"; from: number; duration: number; clip: string; trimStart: number; events: TimelineEvent[] }
  | { kind: "featureMap"; from: number; duration: number; clip: string; trimStart: number; events: TimelineEvent[] }
  | {
      kind: "operators";
      from: number;
      duration: number;
      clip: string;
      trimStart: number;
      events: TimelineEvent[];
      introSec: number;
      leadSec: number;
      quickSec: number;
      recapSec: number;
    }
  | {
      kind: "story";
      from: number;
      duration: number;
      index: number;
      total: number;
      clip: string;
      trimStart: number;
      rate: number;
      events: TimelineEvent[];
    }
  | { kind: "pipeline"; from: number; duration: number }
  | { kind: "outro"; from: number; duration: number };

type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

export function eventTime(events: TimelineEvent[], name: string, fallback = 0): number {
  const ev = events.find((e) => e.name === name);
  return ev && Number.isFinite(ev.t) ? ev.t : fallback;
}

export function buildSegments(): Segment[] {
  const segs: Segment[] = [];
  let cursor = 0;
  const push = (seg: DistributiveOmit<Segment, "from">) => {
    const s = { ...seg, from: cursor } as Segment;
    cursor += s.duration;
    segs.push(s);
  };
  const clipOf = (name: string): ClipWindow | null => (feature && feature.clips ? feature.clips[name] : null);

  // 00 — cold open + compact showcase plan
  push({ kind: "intro", duration: Math.round(3.4 * FPS) });
  push({ kind: "agenda", duration: Math.round(5.0 * FPS) });

  // 01 — AI dream workshop: real /api/dream call (typing -> loading -> result), brief & snappy
  if (homeClip) {
    const ev = homeClip.events;
    const homeReady = eventTime(ev, "home_ready", 1.0);
    const genClick = eventTime(ev, "generate_clicked", homeReady + 9);
    const resultShown = eventTime(ev, "result_shown", genClick + 40);
    const scrollBible = eventTime(ev, "scroll_bible", resultShown + 2.5);
    const scrollGenerate = eventTime(ev, "scroll_generate", scrollBible + 2);
    const compileHover = eventTime(ev, "compile_hover", 0);
    const homeEnd = eventTime(ev, "home_end", homeClip.clipDuration);
    const typingStart = Math.max(0, homeReady - 0.55);
    const typingDur = Math.min(13, Math.max(4, genClick + 0.3 - typingStart));
    push({ kind: "homeTyping", duration: Math.round(typingDur * FPS), trimStart: typingStart });

    push({ kind: "homeLoading", duration: Math.round(2.6 * FPS), trimStart: genClick + 0.18 });

    const resStart = Math.max(0, resultShown - 0.35);
    // Extend to the compile-button hover only when it was a genuine on-screen hover.
    const hoverOk = compileHover > scrollGenerate + 0.3 && compileHover < homeEnd - 0.08;
    const resEnd = Math.min(homeClip.clipDuration, homeEnd, hoverOk ? compileHover + 0.8 : scrollGenerate + 1.4);
    const resDur = Math.min(9, Math.max(4, resEnd - resStart));
    push({
      kind: "homeResult",
      duration: Math.round(resDur * FPS),
      trimStart: resStart,
      resultShown,
      scrollBible,
      scrollGenerate,
      compileHover,
    });
  }

  // 02 — featured long story (22-stage branching clocktower): poster + brief lens + brief star map
  push({ kind: "featurePoster", duration: Math.round(4.4 * FPS) });
  const lens = clipOf("lens");
  if (lens) {
    const e = lens.events;
    const startClick = eventTime(e, "start_clicked", 1.0);
    const branchEntered = eventTime(e, "branch_entered", lens.duration - 1.2);
    const lensEnd = eventTime(e, "lens_end", lens.duration);
    const trimStart = Math.max(0, startClick + 0.32);
    const endT = Math.min(lens.duration, (branchEntered > 0 ? branchEntered : lensEnd) + 0.85);
    const dur = Math.max(4, endT - trimStart);
    push({ kind: "featureLens", duration: Math.round(dur * FPS), clip: lens.clip, trimStart, events: lens.events });
  }
  const mapClip = clipOf("map");
  if (mapClip) {
    const e = mapClip.events;
    const mapOpen = eventTime(e, "map_open", 1.0);
    const mapExpandFuture = eventTime(e, "map_expand_future", mapOpen + 5);
    const trimStart = Math.max(0, mapOpen - 0.9);
    const endT = Math.min(mapClip.duration, mapExpandFuture + 0.8);
    const dur = Math.max(4, endT - trimStart);
    push({ kind: "featureMap", duration: Math.round(dur * FPS), clip: mapClip.clip, trimStart, events: mapClip.events });
  }
  // operators: 2.5D freeze-frame showcase as the LEAD "operator", then 7 quick pixel-op slots
  const hold = clipOf("hold");
  if (feature && hold) {
    const h = eventTime(hold.events, "hold_hint", 1.0);
    const trimStart = Math.max(0, h + 0.13);
    const introSec = 1.2;
    const leadSec = Math.min(7.0, Math.max(4.0, hold.duration - trimStart - 0.05));
    const quickSec = 1.15;
    const recapSec = 1.7;
    const n = feature.cores.length;
    const secs = introSec + leadSec + quickSec * n + recapSec;
    push({
      kind: "operators",
      duration: Math.round(secs * FPS),
      clip: hold.clip,
      trimStart,
      events: hold.events,
      introSec,
      leadSec,
      quickSec,
      recapSec,
    });
  }

  // 03 — style kaleidoscope: five short stories across visual styles
  stories.forEach((clip, index) => {
    const fast = Boolean((clip as { fast?: boolean }).fast);
    if (fast) {
      // pre-retimed 1.6x clip (132 frames): brisk 2.2s per story, 2.5D drift reads faster
      push({
        kind: "story",
        duration: Math.round(clip.clipDuration * FPS),
        index,
        total: stories.length,
        clip: clip.clip,
        trimStart: 0,
        rate: 1,
        events: clip.events,
      });
      return;
    }
    const holdT = eventTime(clip.events, "hold_hint", 1.2);
    const trimStart = Math.max(0, holdT + 0.13);
    const dur = Math.min(2.2, Math.max(1.6, clip.clipDuration - trimStart - 0.05));
    push({
      kind: "story",
      duration: Math.round(dur * FPS),
      index,
      total: stories.length,
      clip: clip.clip,
      trimStart,
      rate: 1,
      events: clip.events,
    });
  });

  // 04 — five-step pipeline recap + outro
  push({ kind: "pipeline", duration: Math.round(4.6 * FPS) });
  push({ kind: "outro", duration: Math.round(3.6 * FPS) });
  return segs;
}

export function totalFrames(): number {
  const segs = buildSegments();
  const last = segs[segs.length - 1];
  return last.from + last.duration;
}
