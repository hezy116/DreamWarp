import { homeClip, stories, type HomeClip, type StoryClip, type TimelineEvent } from "./generatedData";

export const FPS = 60;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export type Segment =
  | { kind: "intro"; from: number; duration: number }
  | { kind: "homeTyping"; from: number; duration: number; clip: HomeClip; trimStart: number }
  | { kind: "homeLoading"; from: number; duration: number; clip: HomeClip; trimStart: number }
  | { kind: "homeResult"; from: number; duration: number; clip: HomeClip; trimStart: number; resultShown: number; scroll1: number; scroll2: number; compileHover: number }
  | { kind: "story"; from: number; duration: number; clip: StoryClip; index: number; trimStart: number }
  | { kind: "pipeline"; from: number; duration: number }
  | { kind: "outro"; from: number; duration: number };

export function eventTime(events: TimelineEvent[], name: string, fallback = 0): number {
  const ev = events.find((e) => e.name === name);
  return ev ? ev.t : fallback;
}

type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

export function buildSegments(): Segment[] {
  const segs: Segment[] = [];
  let cursor = 0;
  const push = (seg: DistributiveOmit<Segment, "from">) => {
    const s = { ...seg, from: cursor } as Segment;
    cursor += s.duration;
    segs.push(s);
  };

  // Intro
  push({ kind: "intro", duration: 6 * FPS });

  // Chapter 1: real home-page live generation
  if (homeClip) {
    const ev = homeClip.events;
    const genClick = eventTime(ev, "generate_clicked", 9);
    const resultShown = eventTime(ev, "result_shown", genClick + 40);
    const homeEnd = eventTime(ev, "home_end", homeClip.clipDuration);
    const scroll1 = eventTime(ev, "result_scroll_1", resultShown + 4);
    const scroll2 = eventTime(ev, "result_scroll_2", scroll1 + 4);
    const compileHover = eventTime(ev, "compile_hover", scroll2 + 3);

    // typing + option selection (real-time, max 18s); start just before the first click
    const firstAction = eventTime(ev, "input_clicked", 1);
    const typingStart = Math.max(0.4, firstAction - 1.4);
    const typingDur = Math.min(18, Math.max(4, genClick + 0.4 - typingStart));
    push({ kind: "homeTyping", duration: Math.round(typingDur * FPS), clip: homeClip, trimStart: typingStart });

    // real API loading (synthetic condensed 3.6s from the real waiting segment)
    const loadTrim = Math.min(genClick + 0.25, Math.max(0, homeClip.clipDuration - 4));
    push({ kind: "homeLoading", duration: Math.round(3.6 * FPS), clip: homeClip, trimStart: loadTrim });

    // result reveal + scroll to the "③ 提交集群 GPU 生成" card (stop before the sample gallery)
    const resStart = Math.max(0, resultShown - 0.35);
    const resEnd = Math.min(homeEnd, scroll1 + 2.2);
    const resDur = Math.min(14.5, Math.max(4, resEnd - resStart));
    push({
      kind: "homeResult",
      duration: Math.round(resDur * FPS),
      clip: homeClip,
      trimStart: resStart,
      resultShown,
      scroll1,
      scroll2,
      compileHover,
    });
  }

  // Chapter 2: generated stories montage
  stories.forEach((clip, index) => {
    const hold = eventTime(clip.events, "hold_hint", 1.6);
    const trimStart = Math.max(0, Math.min(clip.clipDuration - 5.5, hold - 0.5));
    push({ kind: "story", duration: Math.round(5.5 * FPS), clip, index, trimStart });
  });

  // Chapter 3: pipeline
  push({ kind: "pipeline", duration: Math.round(6.5 * FPS) });

  // Outro
  push({ kind: "outro", duration: Math.round(5 * FPS) });
  return segs;
}

export function totalFrames(): number {
  const segs = buildSegments();
  const last = segs[segs.length - 1];
  return last.from + last.duration;
}
