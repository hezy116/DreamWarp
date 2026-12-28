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
  | { kind: "featureHold"; from: number; duration: number; clip: string; trimStart: number; events: TimelineEvent[] }
  | { kind: "featureLens"; from: number; duration: number; clip: string; trimStart: number; events: TimelineEvent[] }
  | { kind: "featureMap"; from: number; duration: number; clip: string; trimStart: number; events: TimelineEvent[] }
  | { kind: "operators"; from: number; duration: number }
  | {
      kind: "story";
      from: number;
      duration: number;
      index: number;
      total: number;
      clip: string;
      trimStart: number;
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

  // 00 — cold open + showcase plan (agenda)
  push({ kind: "intro", duration: Math.round(5.4 * FPS) });
  push({ kind: "agenda", duration: Math.round(6.6 * FPS) });

  // 01 — AI dream workshop: real /api/dream call (typing -> loading -> result)
  if (homeClip) {
    const ev = homeClip.events;
    const homeReady = eventTime(ev, "home_ready", 1.0);
    const genClick = eventTime(ev, "generate_clicked", homeReady + 9);
    const resultShown = eventTime(ev, "result_shown", genClick + 40);
    const scrollBible = eventTime(ev, "scroll_bible", resultShown + 2.5);
    const scrollGenerate = eventTime(ev, "scroll_generate", scrollBible + 2);
    const compileHover = eventTime(ev, "compile_hover", 0);
    const homeEnd = eventTime(ev, "home_end", homeClip.clipDuration);
    const typingStart = Math.max(0, homeReady - 0.75);
    const typingDur = Math.min(31, Math.max(4, genClick + 0.32 - typingStart));
    push({ kind: "homeTyping", duration: Math.round(typingDur * FPS), trimStart: typingStart });

    push({ kind: "homeLoading", duration: Math.round(3.6 * FPS), trimStart: genClick + 0.18 });

    const resStart = Math.max(0, resultShown - 0.4);
    // Only extend to the compile-button hover when it was a genuine on-screen hover; otherwise
    // end shortly after the story-bible timeline scroll.
    const hoverOk = compileHover > scrollGenerate + 0.4 && compileHover < homeEnd - 0.1;
    const resEnd = Math.min(homeClip.clipDuration, hoverOk ? compileHover + 1.35 : scrollGenerate + 1.7);
    const resDur = Math.min(15, Math.max(4, resEnd - resStart));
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

  // 02 — featured long story (22-stage branching clocktower)
  push({ kind: "featurePoster", duration: Math.round(6.4 * FPS) });
  const hold = clipOf("hold");
  if (hold) {
    const h = eventTime(hold.events, "hold_hint", 1.0);
    // start just after the recording's start-overlay fade has finished, so the clip opens
    // cleanly on the 2.5D hold stage (otherwise ~0.1s of the fading overlay flashes first).
    const trimStart = Math.max(0, h + 0.13);
    const dur = Math.min(7.2, Math.max(3, hold.duration - trimStart - 0.05));
    push({ kind: "featureHold", duration: Math.round(dur * FPS), clip: hold.clip, trimStart, events: hold.events });
  }
  const lens = clipOf("lens");
  if (lens) {
    const e = lens.events;
    const startClick = eventTime(e, "start_clicked", 1.0);
    const branchEntered = eventTime(e, "branch_entered", lens.duration - 2.2);
    const lensEnd = eventTime(e, "lens_end", lens.duration);
    const trimStart = Math.max(0, startClick + 0.32);
    const endT = Math.min(lens.duration, (branchEntered > 0 ? branchEntered : lensEnd) + 1.55);
    const dur = Math.max(4, endT - trimStart);
    push({ kind: "featureLens", duration: Math.round(dur * FPS), clip: lens.clip, trimStart, events: lens.events });
  }
  const mapClip = clipOf("map");
  if (mapClip) {
    const e = mapClip.events;
    const mapOpen = eventTime(e, "map_open", 1.0);
    const mapClose = eventTime(e, "map_close", mapClip.duration - 1.2);
    const trimStart = Math.max(0, mapOpen - 1.15);
    const endT = Math.min(mapClip.duration, mapClose + 0.9);
    const dur = Math.max(4, endT - trimStart);
    push({ kind: "featureMap", duration: Math.round(dur * FPS), clip: mapClip.clip, trimStart, events: mapClip.events });
  }
  // operators & semantic metamorphosis (Remotion-built from real compiled stage images)
  if (feature) {
    const n = feature.cores.length;
    const secs = 1.35 + n * 2.7 + 2.1;
    push({ kind: "operators", duration: Math.round(secs * FPS) });
  }

  // 03 — style kaleidoscope: short stories across visual styles
  stories.forEach((clip, index) => {
    const hold = eventTime(clip.events, "hold_hint", 1.2);
    const trimStart = Math.max(0, hold + 0.13);
    const dur = Math.min(4.7, Math.max(2.5, clip.clipDuration - trimStart - 0.05));
    push({
      kind: "story",
      duration: Math.round(dur * FPS),
      index,
      total: stories.length,
      clip: clip.clip,
      trimStart,
      events: clip.events,
    });
  });

  // 04 — five-step pipeline recap + outro
  push({ kind: "pipeline", duration: Math.round(6.8 * FPS) });
  push({ kind: "outro", duration: Math.round(5.2 * FPS) });
  return segs;
}

export function totalFrames(): number {
  const segs = buildSegments();
  const last = segs[segs.length - 1];
  return last.from + last.duration;
}
