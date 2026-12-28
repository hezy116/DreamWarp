import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { feature, homeClip, stories, type CoreOp, type StoryClip, type TimelineEvent } from "./generatedData";
import { FPS, buildSegments, eventTime, type Segment } from "./timeline";

const GOLD = "#f4dfb4";
const GOLD_DEEP = "#d9b578";
const CYAN = "#7dd3fc";
const FONT_SERIF = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", Georgia, serif';
const FONT_SANS = '"Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const EASE = Easing.inOut(Easing.cubic);

/* ===================================================================== */
/*  shared building blocks                                               */
/* ===================================================================== */

const StarBackdrop: React.FC<{ dim?: number; warm?: number }> = ({ dim = 1, warm = 0 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const stars = React.useMemo(
    () =>
      new Array(170).fill(0).map((_, i) => ({
        x: random(`sx-${i}`) * width,
        y: random(`sy-${i}`) * height,
        r: 0.7 + random(`sr-${i}`) * 1.9,
        phase: random(`sp-${i}`) * Math.PI * 2,
        speed: 0.02 + random(`ss-${i}`) * 0.05,
        color: ["#f4dfb4", "#cfe8ff", "#d9c8ff", "#ffffff"][i % 4],
      })),
    [width, height]
  );
  const drift = (frame * 0.12) % width;
  return (
    <AbsoluteFill style={{ backgroundColor: "#05060c", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(58% 54% at ${28 + Math.sin(frame / 170) * 6}% 24%, rgba(46, 72, 138, ${0.32 * dim}), transparent 70%),
            radial-gradient(52% 50% at ${74 + Math.cos(frame / 200) * 6}% 70%, rgba(${120 + warm * 60}, 74, 156, ${0.26 * dim}), transparent 70%),
            radial-gradient(46% 46% at 52% 52%, rgba(217, 181, 120, ${(0.11 + warm * 0.05) * dim}), transparent 72%)`,
        }}
      />
      {stars.map((s, i) => {
        const x = (s.x + drift * (0.3 + (i % 5) * 0.16)) % width;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(frame * s.speed + s.phase));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: s.y,
              width: s.r,
              height: s.r,
              borderRadius: "50%",
              background: s.color,
              opacity: 0.26 * dim + 0.5 * tw * dim,
              boxShadow: `0 0 ${s.r * 4}px ${s.color}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

// Diagonal light sweep that crosses the frame every few seconds.
const LightSweep: React.FC<{ period?: number; strength?: number }> = ({ period = 210, strength = 0.09 }) => {
  const frame = useCurrentFrame();
  const u = (frame % period) / period;
  const x = interpolate(u, [0, 1], [-40, 140]);
  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden", mixBlendMode: "screen" }}>
      <div
        style={{
          position: "absolute",
          top: "-20%",
          bottom: "-20%",
          left: `${x}%`,
          width: 420,
          transform: "rotate(18deg)",
          background: `linear-gradient(90deg, transparent, rgba(244,223,180,${strength}), rgba(255,255,255,${strength * 1.2}), rgba(125,211,252,${strength * 0.8}), transparent)`,
          filter: "blur(10px)",
        }}
      />
    </AbsoluteFill>
  );
};

const Chip: React.FC<{ children: React.ReactNode; tone?: "gold" | "cyan" | "dark"; style?: React.CSSProperties }> = ({
  children,
  tone = "dark",
  style,
}) => {
  const palettes = {
    gold: { bg: "rgba(244, 223, 180, 0.16)", border: "rgba(244, 223, 180, 0.62)", color: "#fff3d4" },
    cyan: { bg: "rgba(125, 211, 252, 0.14)", border: "rgba(125, 211, 252, 0.55)", color: "#dff4ff" },
    dark: { bg: "rgba(10, 12, 22, 0.72)", border: "rgba(148, 163, 184, 0.32)", color: "#dfe7f3" },
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "5px 13px",
        borderRadius: 999,
        background: palettes.bg,
        border: `1px solid ${palettes.border}`,
        color: palettes.color,
        fontSize: 15,
        fontWeight: 600,
        fontFamily: FONT_SANS,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </span>
  );
};

type FadeItem = { from: number; node?: React.ReactNode; text?: string };

// Absolutely stacked cross-fade slots: content changes never resize or move the box.
const FadeSwap: React.FC<{
  items: FadeItem[];
  frame: number;
  inFrames?: number;
  style?: React.CSSProperties;
  itemStyle?: React.CSSProperties;
}> = ({ items, frame, inFrames = 10, style, itemStyle }) => {
  const sorted = React.useMemo(() => [...items].sort((a, b) => a.from - b.from), [items]);
  return (
    <div style={{ position: "relative", overflow: "hidden", ...style }}>
      {sorted.map((it, i) => {
        const nextFrom = i + 1 < sorted.length ? sorted[i + 1].from : Infinity;
        const inA = interpolate(frame, [it.from, it.from + inFrames], [0, 1], clamp);
        const outA = nextFrom === Infinity ? 1 : interpolate(frame, [nextFrom - inFrames, nextFrom], [1, 0], clamp);
        const op = Math.max(0, Math.min(inA, outA));
        if (op <= 0.001) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: "100%",
              height: "100%",
              opacity: op,
              display: "flex",
              alignItems: "center",
              ...itemStyle,
            }}
          >
            {it.node ?? it.text}
          </div>
        );
      })}
    </div>
  );
};

type Rect = { left: number; top: number; width: number; height: number };

const ScreenCard: React.FC<{
  rect: Rect;
  radius?: number;
  innerTransform?: string;
  innerOrigin?: string;
  glow?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ rect, radius = 24, innerTransform, innerOrigin, glow = "rgba(217,181,120,0.2)", children, style }) => {
  const frame = useCurrentFrame();
  const sweep = ((frame % 260) / 260) * 200 - 50;
  return (
    <div
      style={{
        position: "absolute",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        borderRadius: radius,
        overflow: "hidden",
        background: "#05060b",
        border: "1px solid rgba(244, 223, 180, 0.34)",
        boxShadow: `0 0 0 1px rgba(255,255,255,0.04), 0 0 70px ${glow}, 0 40px 120px rgba(0, 0, 0, 0.78)`,
        zIndex: 10,
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: innerTransform,
          transformOrigin: innerOrigin || "50% 50%",
        }}
      >
        {children}
      </div>
      {/* specular streak */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          width: "34%",
          left: `${sweep}%`,
          pointerEvents: "none",
          background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.055), transparent)",
          transform: "skewX(-16deg)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          borderRadius: radius,
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05), inset 0 0 90px rgba(3,4,9,0.32)",
        }}
      />
    </div>
  );
};

const VideoFill: React.FC<{ src: string; trimStartSec: number; durationInFrames: number; playbackRate?: number }> = ({
  src,
  trimStartSec,
  durationInFrames,
  playbackRate = 1,
}) => (
  <OffthreadVideo
    src={staticFile(src)}
    trimBefore={Math.max(0, Math.round(trimStartSec * FPS))}
    durationInFrames={durationInFrames}
    playbackRate={playbackRate}
    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
  />
);

/* ===================================================================== */
/*  global chrome: station tag + route rail + progress                    */
/* ===================================================================== */

const STATIONS = [
  { n: "01", label: "造梦工坊", short: "真实调用" },
  { n: "02", label: "主推长片", short: "零点钟楼 · 22 幕" },
  { n: "03", label: "风格万花筒", short: "5 部短篇巡礼" },
  { n: "04", label: "技术管线", short: "五步对号入座" },
];

function chapterMeta(seg: Segment): { idx: string; title: string; sub: string; active: number } {
  switch (seg.kind) {
    case "homeTyping":
    case "homeLoading":
    case "homeResult":
      return { idx: "01", title: "第 1 站 · AI 造梦工坊 · 真实调用 DeepSeek", sub: "一句话 → 故事 · 故事圣经 · 分镜与算子，一键编排（Playwright 真实操作页面录制）", active: 0 };
    case "featurePoster":
      return { idx: "02", title: "第 2 站 · 主推长片 · 《零点钟楼：逆流时砂与双生真凶》", sub: "22 幕 · 25 节点 · 2 次分叉 · 4 结局 · 学校集群 CS172 真实编译", active: 1 };
    case "featureLens":
      return { idx: "02", title: "第 2 站 · 主推长片 · 交互一：魔镜透视", sub: "按住 Shift 靠近分叉光点 → 魔镜实时预览两条隐藏支线", active: 1 };
    case "featureMap":
      return { idx: "02", title: "第 2 站 · 主推长片 · 交互二：剧情星图", sub: "整条故事路线铺成星图：已探索回望 · 折叠章节展开 · 未解锁支线预览", active: 1 };
    case "operators":
      return { idx: "02", title: "第 2 站 · 主推长片 · 主推算子：2.5D 定格展演 × 7 种算子", sub: "2.5D 定格展演作为主推算子重点展示，其余 7 种像素空间算子快速演示", active: 1 };
    case "story":
      return { idx: "03", title: "第 3 站 · 风格万花筒 · 短篇巡礼", sub: "五部短篇均由造梦工坊真实生成 · 学校集群 CS172 真实编译出片", active: 2 };
    case "pipeline":
      return { idx: "04", title: "第 4 站 · 五步造梦管线", sub: "把前面亲眼看到的每一步，对应回技术管线", active: 3 };
    case "outro":
      return { idx: "04", title: "幻梦空间 DreamWarp", sub: "写下开头，让梦境自己长完", active: 3 };
    default:
      return { idx: "", title: "", sub: "", active: -1 };
  }
}

const TopChrome: React.FC<{ meta: { idx: string; title: string; sub: string; active: number }; opacity: number }> = ({ meta, opacity }) => {
  if (meta.active < 0) return null;
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 60, opacity, pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 48,
          top: 16,
          height: 64,
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "8px 26px 8px 10px",
          borderRadius: 999,
          background: "rgba(8, 10, 18, 0.82)",
          border: "1px solid rgba(244, 223, 180, 0.3)",
          boxShadow: "0 12px 36px rgba(0,0,0,0.5)",
          maxWidth: 1090,
        }}
      >
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 44,
            height: 44,
            borderRadius: "50%",
            background: `linear-gradient(135deg, ${GOLD}, ${GOLD_DEEP})`,
            color: "#1b1408",
            fontFamily: FONT_MONO,
            fontWeight: 800,
            fontSize: 17,
            flex: "none",
          }}
        >
          {meta.idx}
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span style={{ color: "#fff5dc", fontSize: 21, fontWeight: 700, letterSpacing: 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {meta.title}
          </span>
          <span style={{ color: "#9facc4", fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{meta.sub}</span>
        </div>
      </div>
      {/* route rail */}
      <div style={{ position: "absolute", right: 48, top: 20, display: "flex", alignItems: "center", gap: 8 }}>
        {STATIONS.map((st, i) => {
          const on = i === meta.active;
          const done = i < meta.active;
          return (
            <React.Fragment key={st.n}>
              {i > 0 ? <div style={{ width: 14, height: 2, background: done || on ? "rgba(244,223,180,0.65)" : "rgba(148,163,184,0.28)" }} /> : null}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 13px",
                  borderRadius: 999,
                  background: on ? "rgba(244,223,180,0.18)" : "rgba(8,10,18,0.72)",
                  border: `1px solid ${on ? "rgba(244,223,180,0.8)" : done ? "rgba(244,223,180,0.4)" : "rgba(148,163,184,0.26)"}`,
                  boxShadow: on ? "0 0 26px rgba(244,223,180,0.28)" : "none",
                }}
              >
                <span style={{ fontFamily: FONT_MONO, fontSize: 12.5, fontWeight: 800, color: on ? GOLD : done ? "rgba(244,223,180,0.75)" : "#7f8ca2" }}>{st.n}</span>
                <span style={{ fontFamily: FONT_SANS, fontSize: 15, fontWeight: on ? 800 : 600, color: on ? "#fff5dc" : done ? "#cfd7e5" : "#8491a8" }}>{st.label}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

const ProgressBar: React.FC<{ frame: number; total: number }> = ({ frame, total }) => {
  const p = Math.max(0, Math.min(1, frame / Math.max(1, total - 1)));
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 5, background: "rgba(255,255,255,0.06)", zIndex: 80 }}>
      <div
        style={{
          width: `${p * 100}%`,
          height: "100%",
          background: `linear-gradient(90deg, ${GOLD_DEEP}, ${GOLD}, ${CYAN})`,
          boxShadow: "0 0 16px rgba(244,223,180,0.65)",
        }}
      />
    </div>
  );
};

/* ===================================================================== */
/*  00 — intro                                                           */
/* ===================================================================== */

const IntroScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const titleIn = spring({ frame: frame - 10, fps: FPS, config: { damping: 200 }, durationInFrames: 36 });
  const subIn = spring({ frame: frame - 30, fps: FPS, config: { damping: 200 }, durationInFrames: 36 });
  const chipIn = spring({ frame: frame - 52, fps: FPS, config: { damping: 200 }, durationInFrames: 32 });
  const glow = 0.55 + 0.25 * Math.sin(t * 1.8);
  const fadeOut = interpolate(frame, [duration - 22, duration], [1, 0], clamp);
  const push = interpolate(frame, [0, duration], [1.06, 1.0], clamp);
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <StarBackdrop warm={0.4} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20, transform: `scale(${push})` }}>
        {/* rotating halo rings */}
        {[0, 1, 2].map((k) => (
          <div
            key={k}
            style={{
              position: "absolute",
              width: 760 + k * 190,
              height: 760 + k * 190,
              borderRadius: "50%",
              border: `1.5px solid rgba(244,223,180,${0.16 - k * 0.04})`,
              borderTopColor: `rgba(244,223,180,${0.5 - k * 0.12})`,
              borderLeftColor: `rgba(125,211,252,${0.35 - k * 0.1})`,
              transform: `rotate(${t * (14 - k * 5) * (k % 2 ? -1 : 1)}deg)`,
              boxShadow: `0 0 50px rgba(217,181,120,${0.08 * glow})`,
            }}
          />
        ))}
        <div
          style={{
            position: "absolute",
            width: 1000,
            height: 540,
            borderRadius: "50%",
            background: `radial-gradient(closest-side, rgba(244,223,180,${0.18 * glow}), rgba(125,211,252,${0.09 * glow}), transparent)`,
            filter: "blur(16px)",
          }}
        />
        <div style={{ fontFamily: FONT_MONO, fontSize: 17, letterSpacing: 7, color: CYAN, opacity: titleIn * 0.92 }}>
          CS172 · COMPUTER VISION I FINAL PROJECT
        </div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 148,
            fontWeight: 800,
            letterSpacing: 10,
            background: `linear-gradient(110deg, #fff8e6 0%, ${GOLD} 30%, #fff3d4 45%, #c99a52 60%, ${GOLD} 80%, #fff8e6 100%)`,
            backgroundSize: "220% 100%",
            backgroundPosition: `${interpolate(frame, [0, duration], [0, 100], clamp)}% 0%`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            opacity: titleIn,
            transform: `translateY(${(1 - titleIn) * 34}px) scale(${0.94 + titleIn * 0.06})`,
            filter: "drop-shadow(0 24px 70px rgba(244, 223, 180, 0.28))",
          }}
        >
          幻梦空间
        </div>
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 34,
            letterSpacing: 22,
            color: "#dbe7f7",
            opacity: subIn,
            transform: `translateY(${(1 - subIn) * 20}px)`,
            marginTop: -18,
          }}
        >
          DREAMWARP
        </div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 38,
            color: "#f6efe0",
            letterSpacing: 4,
            opacity: subIn,
            marginTop: 12,
            transform: `translateY(${(1 - subIn) * 20}px)`,
          }}
        >
          写下开头，<span style={{ color: GOLD }}>让梦境自己长完</span>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 18, opacity: chipIn, transform: `translateY(${(1 - chipIn) * 16}px)` }}>
          <Chip tone="gold">✨ 真实调用 DeepSeek</Chip>
          <Chip tone="cyan">🪄 像素空间多视角视错觉</Chip>
          <Chip tone="dark">🎬 2.5D 放映厅 · 魔镜 · 剧情星图</Chip>
        </div>
      </AbsoluteFill>
      <LightSweep period={150} strength={0.1} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  00b — agenda (the showcase plan announced up-front)                   */
/* ===================================================================== */

const AGENDA_CARDS = [
  { n: "01", icon: "✍️", title: "造梦工坊", lines: ["一句开头 → DeepSeek 真实续写", "故事 · 故事圣经 · 分镜一键生成"], color: "#f4dfb4" },
  { n: "02", icon: "🎬", title: "主推长片《零点钟楼》", lines: ["22 幕 · 4 结局 · 7 种光学算子", "主推 2.5D 定格展演 · 魔镜 · 星图"], color: "#7dd3fc" },
  { n: "03", icon: "🎨", title: "风格万花筒", lines: ["5 部短篇巡礼：水彩 / 纪念碑谷", "敦煌壁画 / 浮世绘 / 水墨长卷"], color: "#c4b5fd" },
  { n: "04", icon: "🧭", title: "五步造梦管线", lines: ["把前面看到的每一步", "对应回从文字到电影的技术管线"], color: "#86efac" },
];

const AgendaScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const exit = interpolate(frame, [duration - 16, duration], [1, 0], clamp);
  // each station card lights up in sequence
  const stepT = 0.82;
  const activeIdx = Math.max(-1, Math.min(3, Math.floor((t - 0.55) / stepT)));
  const beamP = interpolate(t, [0.5, 0.5 + stepT * 3 + 0.35], [0, 1], clamp);
  const CARD_W = 424;
  const GAP = 24;
  const X0 = (1920 - (CARD_W * 4 + GAP * 3)) / 2;
  return (
    <AbsoluteFill style={{ opacity: exit }}>
      <StarBackdrop dim={0.85} warm={0.3} />
      <AbsoluteFill style={{ opacity: enter }}>
        <div style={{ position: "absolute", top: 78, width: "100%", textAlign: "center" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 18, letterSpacing: 6, color: CYAN }}>SHOWCASE PLAN · 展示路线</div>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 64, fontWeight: 800, color: "#fff6e2", letterSpacing: 4, marginTop: 12, textShadow: "0 12px 50px rgba(244,223,180,0.28)" }}>
            四站旅程：<span style={{ color: GOLD }}>造梦工坊 → 22 幕长片 → 五种画风</span>
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 22, color: "#a8b5cb", marginTop: 12 }}>
            从真实调用 DeepSeek 的造梦工坊，到 GPU 编译的分支长片与五种画风短篇 —— 按顺序看完 DreamWarp
          </div>
        </div>
        {/* connector beam */}
        <div style={{ position: "absolute", left: X0 + 50, top: 506, height: 3, width: (CARD_W * 4 + GAP * 3 - 100) * beamP, background: `linear-gradient(90deg, ${GOLD_DEEP}, ${CYAN})`, boxShadow: "0 0 18px rgba(244,223,180,0.7)", opacity: 0.85 }} />
        {AGENDA_CARDS.map((c, i) => {
          const on = i === activeIdx;
          const done = i < activeIdx;
          const appear = spring({ frame: frame - 5 - i * 4, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
          const lift = on ? -12 : 0;
          const glowAmt = on ? 0.5 : done ? 0.2 : 0.06;
          return (
            <div
              key={c.n}
              style={{
                position: "absolute",
                left: X0 + i * (CARD_W + GAP),
                top: 300,
                width: CARD_W,
                height: 430,
                borderRadius: 28,
                padding: "30px 30px 26px",
                background: on ? "linear-gradient(180deg, rgba(28,26,40,0.96), rgba(10,11,20,0.96))" : "linear-gradient(180deg, rgba(16,17,28,0.92), rgba(8,9,16,0.92))",
                border: `1.5px solid ${on ? c.color : done ? "rgba(244,223,180,0.34)" : "rgba(148,163,184,0.24)"}`,
                boxShadow: `0 24px 70px rgba(0,0,0,0.55), 0 0 ${60 * glowAmt}px ${c.color}${on ? "55" : "22"}`,
                opacity: appear * (on || done ? 1 : 0.78),
                transform: `translateY(${(1 - appear) * 36 + lift}px) scale(${on ? 1.035 : 1})`,
                boxSizing: "border-box",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontFamily: FONT_MONO, fontSize: 20, fontWeight: 800, color: on ? c.color : "#8d9ab0", letterSpacing: 2 }}>STATION {c.n}</span>
                <span style={{ fontSize: 40 }}>{c.icon}</span>
              </div>
              <div style={{ height: 3, marginTop: 18, background: on ? `linear-gradient(90deg, ${c.color}, transparent)` : "rgba(148,163,184,0.2)", borderRadius: 2 }} />
              <div style={{ fontFamily: FONT_SERIF, fontSize: 36, fontWeight: 800, color: on ? "#fff7e4" : "#d7dfec", marginTop: 22, lineHeight: 1.25 }}>{c.title}</div>
              <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                {c.lines.map((l, k) => (
                  <div key={k} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 9, background: on ? c.color : "#64748b", boxShadow: on ? `0 0 12px ${c.color}` : "none", flex: "none" }} />
                    <span style={{ fontFamily: FONT_SANS, fontSize: 21, color: on ? "#e7ecf5" : "#9aa7bc", lineHeight: 1.45 }}>{l}</span>
                  </div>
                ))}
              </div>
              {done ? (
                <div style={{ position: "absolute", right: 26, bottom: 22, fontFamily: FONT_MONO, fontSize: 15, color: "rgba(244,223,180,0.75)" }}>✓ STATION {c.n}</div>
              ) : null}
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 0, right: 0, top: 800, textAlign: "center", fontFamily: FONT_SANS, fontSize: 21, color: "#9fadc4", opacity: interpolate(t, [0.9, 1.5], [0, 1], clamp) }}>
          ▸ 主推长片：魔镜透视 · 剧情星图 · 2.5D 定格展演（主推算子）与 7 种算子
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 846, textAlign: "center", fontFamily: FONT_SANS, fontSize: 18, color: "#7f8da6", opacity: interpolate(t, [1.5, 2.1], [0, 1], clamp) }}>
          所有画面均为真实页面录制 · 所有成片均由学校 Slurm 集群 CS172 真实 GPU 编译
        </div>
      </AbsoluteFill>
      <LightSweep period={190} strength={0.07} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  01 — home live recording (typing / loading / result)                  */
/* ===================================================================== */

const HOME_CARD: Rect = { left: 160, top: 76, width: 1600, height: 900 };

type ZoomKey = { t: number; s: number; ox: number; oy: number };
function interpZoom(keys: ZoomKey[], t: number) {
  if (!keys.length) return { s: 1, ox: 50, oy: 50 };
  if (t <= keys[0].t) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b.t) {
      const u = (t - a.t) / Math.max(0.0001, b.t - a.t);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      return { s: a.s + (b.s - a.s) * e, ox: a.ox + (b.ox - a.ox) * e, oy: a.oy + (b.oy - a.oy) * e };
    }
  }
  return keys[keys.length - 1];
}

const StepBar: React.FC<{
  frame: number;
  total?: number;
  items: { from: number; n: number; title: string; detail: string }[];
}> = ({ frame, total = 5, items }) => {
  const badgeItems: FadeItem[] = items.map((it) => ({
    from: it.from,
    node: (
      <span style={{ fontFamily: FONT_MONO, fontSize: 17, fontWeight: 800, color: "#1b1408", letterSpacing: 0.5 }}>
        步骤 {it.n}/{total}
      </span>
    ),
  }));
  const titleItems: FadeItem[] = items.map((it) => ({
    from: it.from,
    node: (
      <span style={{ fontFamily: FONT_SERIF, fontSize: 25, fontWeight: 800, color: GOLD, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{it.title}</span>
    ),
  }));
  const detailItems: FadeItem[] = items.map((it) => ({
    from: it.from,
    node: (
      <span style={{ fontFamily: FONT_SANS, fontSize: 19, color: "#cdd7e8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{it.detail}</span>
    ),
  }));
  return (
    <div
      style={{
        position: "absolute",
        left: 260,
        top: 994,
        width: 1400,
        height: 68,
        borderRadius: 20,
        background: "rgba(8, 10, 18, 0.9)",
        border: "1px solid rgba(244, 223, 180, 0.36)",
        boxShadow: "0 18px 50px rgba(0,0,0,0.55), 0 0 40px rgba(244,223,180,0.08)",
        display: "flex",
        alignItems: "center",
        gap: 20,
        padding: "0 22px",
        boxSizing: "border-box",
        zIndex: 40,
      }}
    >
      <div style={{ width: 132, height: 38, borderRadius: 12, background: `linear-gradient(135deg, ${GOLD}, ${GOLD_DEEP})`, flex: "none", position: "relative", boxShadow: "0 0 22px rgba(244,223,180,0.35)" }}>
        <FadeSwap items={badgeItems} frame={frame} inFrames={8} style={{ position: "absolute", inset: 0 }} itemStyle={{ justifyContent: "center" }} />
      </div>
      <div style={{ width: 468, height: 36, position: "relative", flex: "none" }}>
        <FadeSwap items={titleItems} frame={frame} inFrames={9} style={{ position: "absolute", inset: 0 }} itemStyle={{ justifyContent: "flex-start" }} />
      </div>
      <div style={{ width: 1, height: 26, background: "rgba(244,223,180,0.3)", flex: "none" }} />
      <div style={{ flex: 1, height: 32, position: "relative", minWidth: 0 }}>
        <FadeSwap items={detailItems} frame={frame} inFrames={9} style={{ position: "absolute", inset: 0 }} itemStyle={{ justifyContent: "flex-start" }} />
      </div>
    </div>
  );
};

const HomeTypingScene: React.FC<{ duration: number; trimStart: number }> = ({ duration, trimStart }) => {
  const frame = useCurrentFrame();
  if (!homeClip) return null;
  const ev = homeClip.events;
  const rel = (name: string, fallback: number) => eventTime(ev, name, trimStart + fallback) - trimStart;
  const rInput = rel("input_clicked", 0.6);
  const rTypingDone = rel("typing_done", rInput + 5);
  const rStyle = rel("pill_style", rTypingDone + 0.8);
  const rLength = rel("pill_length", rStyle + 0.8);
  const rAspect = rel("pill_aspect", rLength + 0.8);
  const rTone = rel("pill_tone", rAspect + 0.8);
  const rCustomDone = rel("custom_style_done", rTone + 2.2);
  const rGen = rel("generate_clicked", rCustomDone + 1.2);
  const t = frame / FPS;
  const zoom = interpZoom(
    [
      { t: 0, s: 1.13, ox: 50, oy: 41.5 },
      { t: Math.max(0.2, rStyle - 0.32), s: 1.19, ox: 50, oy: 42.8 },
      { t: rStyle + 0.45, s: 1.14, ox: 50, oy: 51.5 },
      { t: rLength + 0.45, s: 1.15, ox: 50, oy: 55.5 },
      { t: rAspect + 0.45, s: 1.16, ox: 50, oy: 59.5 },
      { t: rTone + 0.45, s: 1.18, ox: 50, oy: 63.5 },
      { t: rTone + 0.85, s: 1.14, ox: 50, oy: 67.5 },
      { t: rCustomDone - 0.25, s: 1.13, ox: 50, oy: 72.5 },
      { t: rGen - 0.5, s: 1.22, ox: 33.5, oy: 84.2 },
      { t: rGen + 0.2, s: 1.29, ox: 33.5, oy: 84.4 },
    ],
    t
  );
  const custom = homeClip.customStyle || homeClip.styleLabel;
  const items = [
    { from: 0, n: 1, title: "写下梦境开头", detail: "一句开头即可 —— AI 会保留每个具体意象" },
    { from: Math.max(1, Math.round((rStyle - 0.1) * FPS)), n: 2, title: "选择画风与规格", detail: `${custom} · ${homeClip.stages} 幕 · ${homeClip.aspect} · ${homeClip.tone}` },
    { from: Math.round((rTone + 0.35) * FPS), n: 3, title: "填写自定义画风", detail: `${custom}（写进画风圣经，贯穿每一幕）` },
    { from: Math.round((rCustomDone + 0.12) * FPS), n: 4, title: "点击生成 · 真实调用 DeepSeek", detail: "POST /api/dream：一句话 → 故事 · 圣经 · 分镜与算子" },
  ];
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} warm={0.2} />
      <AbsoluteFill style={{ opacity: enter, transform: `translateY(${(1 - enter) * 22}px) scale(${0.97 + enter * 0.03})` }}>
        <ScreenCard rect={HOME_CARD} innerTransform={`scale(${zoom.s})`} innerOrigin={`${zoom.ox}% ${zoom.oy}%`}>
          <VideoFill src={homeClip.clip} trimStartSec={trimStart} durationInFrames={duration} />
        </ScreenCard>
        <StepBar frame={frame} total={4} items={items} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const HomeLoadingScene: React.FC<{ duration: number; trimStart: number }> = ({ duration, trimStart }) => {
  const frame = useCurrentFrame();
  if (!homeClip) return null;
  const t = frame / FPS;
  const steps = [
    ["①", "补全梦境故事", "DeepSeek 实时续写"],
    ["②", "提炼故事圣经", "主角 · 画风 · 因果信物"],
    ["③", "编排分镜与算子", "每幕 Prompt · 转场 · 字幕"],
    ["④", "结构校验", "DAG 可达性 · 安全护栏"],
  ];
  const active = Math.min(steps.length - 1, Math.floor((t / (duration / FPS)) * steps.length));
  const ring = (t * 190) % 360;
  const zoom = interpZoom(
    [
      { t: 0, s: 1.28, ox: 33.5, oy: 84.4 },
      { t: 0.7, s: 1.02, ox: 50, oy: 50 },
    ],
    t
  );
  const waitSec = Math.max(1, Math.round(eventTime(homeClip.events, "result_shown", 0) - eventTime(homeClip.events, "generate_clicked", 0)));
  const items = [{ from: 0, n: 4, title: "真实调用 DeepSeek /api/dream", detail: `等待真实响应（录制时 ${waitSec} 秒 · 视频中加速展示；实时生成，非预录缓存）` }];
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} warm={0.2} />
      <ScreenCard rect={HOME_CARD} innerTransform={`scale(${zoom.s})`} innerOrigin={`${zoom.ox}% ${zoom.oy}%`}>
        <VideoFill src={homeClip.clip} trimStartSec={trimStart} durationInFrames={duration} />
        <AbsoluteFill style={{ background: "rgba(4, 6, 13, 0.78)" }} />
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <div
            style={{
              width: 960,
              padding: "34px 44px",
              borderRadius: 28,
              background: "rgba(10, 12, 22, 0.94)",
              border: "1px solid rgba(244, 223, 180, 0.36)",
              boxShadow: "0 30px 90px rgba(0,0,0,0.65), 0 0 80px rgba(244,223,180,0.14)",
              display: "flex",
              gap: 36,
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", width: 116, height: 116, flex: "none" }}>
              <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: "3px solid rgba(244, 223, 180, 0.16)" }} />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "3px solid transparent",
                  borderTopColor: GOLD,
                  borderRightColor: CYAN,
                  transform: `rotate(${ring}deg)`,
                  boxShadow: "0 0 26px rgba(244,223,180,0.35)",
                }}
              />
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 40 }}>✨</div>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: FONT_SERIF, fontSize: 34, fontWeight: 700, color: "#fff5dc", marginBottom: 4 }}>AI 正在续写你的梦境…</div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 17, color: "#9fb0c9", marginBottom: 18 }}>
                真实调用 <span style={{ fontFamily: FONT_MONO, color: CYAN }}>POST /api/dream</span> · DeepSeek 实时生成 · 非预录缓存
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 11 }}>
                {steps.map((s, i) => {
                  const done = i < active;
                  const cur = i === active;
                  return (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "11px 16px",
                        borderRadius: 14,
                        background: cur ? "rgba(244,223,180,0.12)" : "rgba(255,255,255,0.03)",
                        border: `1px solid ${cur ? "rgba(244,223,180,0.55)" : "rgba(148,163,184,0.16)"}`,
                        opacity: done ? 0.75 : cur ? 1 : 0.45,
                      }}
                    >
                      <span style={{ fontFamily: FONT_MONO, color: done ? "#6ee7b7" : cur ? GOLD : "#7f8ca2", fontSize: 20, fontWeight: 800 }}>{done ? "✓" : s[0]}</span>
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ color: cur ? "#fff5dc" : "#c7d2e3", fontSize: 19, fontWeight: 700 }}>{s[1]}</span>
                        <span style={{ color: "#8d9bb3", fontSize: 13.5 }}>{s[2]}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </AbsoluteFill>
      </ScreenCard>
      <StepBar frame={frame} total={4} items={items} />
    </AbsoluteFill>
  );
};

const HomeResultScene: React.FC<{
  duration: number;
  trimStart: number;
  resultShown: number;
  scrollBible: number;
  scrollGenerate: number;
  compileHover: number;
}> = ({ duration, trimStart, resultShown, scrollBible, scrollGenerate, compileHover }) => {
  const frame = useCurrentFrame();
  if (!homeClip) return null;
  const rBible = Math.max(0.2, scrollBible - trimStart);
  const rGen = Math.max(rBible + 0.4, scrollGenerate - trimStart);
  const rHover = compileHover > 0 ? compileHover - trimStart : rGen + 1;
  const t = frame / FPS;
  const zoom = interpZoom(
    [
      { t: 0, s: 1.05, ox: 50, oy: 50 },
      { t: 0.55, s: 1.01, ox: 50, oy: 48 },
      { t: rBible - 0.15, s: 1.01, ox: 50, oy: 49 },
      { t: rBible + 0.5, s: 1.04, ox: 50, oy: 51 },
      { t: rGen + 0.45, s: 1.07, ox: 50, oy: 56 },
      { t: rHover - 0.1, s: 1.1, ox: 50, oy: 64 },
    ],
    t
  );
  const flash = interpolate(frame, [0, 16], [1, 0], clamp);
  const items = [
    { from: 0, n: 4, title: "审阅 · ① 补全的梦境故事", detail: `${homeClip.title} · 每个意象都被保留（全文可编辑）` },
    { from: Math.round((rBible - 0.12) * FPS), n: 4, title: "审阅 · ② 故事圣经与分镜剧本", detail: "主角 · 画风圣经 · 因果信物 · 每幕 Prompt 与转场算子" },
    { from: Math.round((rGen - 0.12) * FPS), n: 4, title: "审阅 · ③ 逐幕分镜 → 提交 GPU 编译", detail: `${homeClip.stages} 幕分镜一键编排 → storyboard.json 就绪，成片见第 3 站` },
  ];
  const enter = interpolate(frame, [0, 14], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} warm={0.2} />
      <AbsoluteFill style={{ opacity: enter }}>
        <ScreenCard rect={HOME_CARD} innerTransform={`scale(${zoom.s})`} innerOrigin={`${zoom.ox}% ${zoom.oy}%`}>
          <VideoFill src={homeClip.clip} trimStartSec={trimStart} durationInFrames={duration} />
        </ScreenCard>
        <div style={{ position: "absolute", left: 1268, top: 928, zIndex: 35, opacity: interpolate(frame, [8, 24], [0, 1], clamp), transform: `translateY(${interpolate(frame, [8, 24], [12, 0], clamp)}px)` }}>
          <Chip tone="gold" style={{ fontSize: 16, padding: "8px 16px", boxShadow: "0 10px 30px rgba(0,0,0,0.45)", background: "rgba(8,10,18,0.92)" }}>
            ✨ 已捕获真实分镜 · storyboard.json
          </Chip>
        </div>
        <StepBar frame={frame} total={4} items={items} />
      </AbsoluteFill>
      <div style={{ position: "absolute", left: HOME_CARD.left, top: HOME_CARD.top, width: HOME_CARD.width, height: HOME_CARD.height, background: "rgba(244, 223, 180, 0.2)", opacity: flash * 0.5, pointerEvents: "none", zIndex: 15, borderRadius: 24 }} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  02 — featured long story poster                                       */
/* ===================================================================== */

const FeaturePosterScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const t = frame / FPS;
  const dur = duration / FPS;
  const imgs = feature.posterImgs;
  const N = Math.max(1, imgs.length);
  const radius = 470;
  const spin = -22 + t * 5.2; // slow orbit of the poster carousel
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const exit = interpolate(frame, [duration - 18, duration], [1, 0], clamp);
  const push = interpolate(frame, [0, duration], [1.0, 1.04], clamp);
  const titleIn = spring({ frame: frame - 6, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const subIn = spring({ frame: frame - 14, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  const chipIn = spring({ frame: frame - 24, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
  const bg = imgs[Math.floor((t / Math.max(1, dur)) * imgs.length) % N];
  const stats = [`${feature.stages} 幕`, `${feature.totalNodes} 节点`, `${feature.forks} 次分叉`, `${feature.endings} 个结局`, `${feature.cores.length} 种光学算子`, `1:1 ${feature.styleLabel}`];
  return (
    <AbsoluteFill style={{ opacity: exit }}>
      <StarBackdrop dim={0.5} warm={0.5} />
      {bg ? (
        <AbsoluteFill style={{ opacity: 0.28, overflow: "hidden" }}>
          <Img src={staticFile(bg.src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.25 + t * 0.02}) translateY(${-40 - t * 6}px)`, filter: "blur(2px) saturate(1.15) brightness(0.75)" }} />
          <AbsoluteFill style={{ background: "radial-gradient(60% 60% at 50% 45%, rgba(5,6,12,0.35), rgba(5,6,12,0.92))" }} />
        </AbsoluteFill>
      ) : null}
      {/* carousel */}
      <div style={{ position: "absolute", inset: 0, perspective: 1500, opacity: enter }}>
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 690,
            width: 0,
            height: 0,
            transformStyle: "preserve-3d",
            transform: `rotateX(-8deg) rotateY(${spin}deg) scale(${0.86 + enter * 0.14})`,
          }}
        >
          {imgs.map((im, i) => {
            const ang = (i / N) * 360;
            const rad = ((spin + ang) * Math.PI) / 180;
            const z = Math.cos(rad); // facing depth
            const op = interpolate(z, [-0.55, 0.25], [0, 1], clamp);
            return (
              <div
                key={im.src}
                style={{
                  position: "absolute",
                  left: -105,
                  top: -105,
                  width: 210,
                  height: 210,
                  borderRadius: 22,
                  overflow: "hidden",
                  border: "2px solid rgba(244,223,180,0.55)",
                  boxShadow: `0 0 ${30 + z * 30}px rgba(244,223,180,0.28), 0 24px 60px rgba(0,0,0,0.6)`,
                  transform: `rotateY(${ang}deg) translateZ(${radius}px)`,
                  opacity: op,
                  background: "#0b0c14",
                }}
              >
                <Img src={staticFile(im.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
            );
          })}
        </div>
      </div>
      {/* glowing floor reflection ring */}
      <div style={{ position: "absolute", left: "50%", top: 690, width: 1180, height: 300, transform: "translate(-50%, -50%)", borderRadius: "50%", background: "radial-gradient(closest-side, rgba(244,223,180,0.16), rgba(125,211,252,0.06), transparent 75%)", filter: "blur(18px)", opacity: enter }} />
      {/* title overlay */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 98, transform: `scale(${push})` }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 18, letterSpacing: 6, color: CYAN, opacity: subIn }}>MAIN FEATURE · 主推长片 · 22 幕分支史诗</div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 86,
            fontWeight: 800,
            letterSpacing: 3,
            marginTop: 14,
            opacity: titleIn,
            transform: `translateY(${(1 - titleIn) * 26}px)`,
            background: `linear-gradient(110deg, #fff8e6 0%, ${GOLD} 35%, #ffd9a0 50%, ${GOLD_DEEP} 65%, #fff8e6 100%)`,
            backgroundSize: "200% 100%",
            backgroundPosition: `${interpolate(frame, [0, duration], [0, 100], clamp)}% 0%`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            filter: "drop-shadow(0 16px 50px rgba(244,223,180,0.3))",
            whiteSpace: "nowrap",
          }}
        >
          {feature.title}
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 23, color: "#c5d1e4", marginTop: 16, opacity: subIn * 0.95, maxWidth: 1420, textAlign: "center", lineHeight: 1.5 }}>
          雾夜钟楼里的 22 幕分支史诗：7 次“换一种看法”的像素空间视错觉 · 2 次分叉通往 4 个结局
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 26, opacity: chipIn, transform: `translateY(${(1 - chipIn) * 16}px)`, flexWrap: "wrap", justifyContent: "center", maxWidth: 1360 }}>
          {stats.map((s, i) => (
            <Chip key={s} tone={i % 2 === 0 ? "gold" : "cyan"} style={{ fontSize: 19, padding: "8px 18px", boxShadow: "0 8px 26px rgba(0,0,0,0.4)" }}>
              {s}
            </Chip>
          ))}
        </div>
      </AbsoluteFill>
      <LightSweep period={170} strength={0.09} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  feature detail scenes (2.5D / magic lens / story map)                 */
/* ===================================================================== */

const DETAIL_CARD: Rect = { left: 48, top: 110, width: 1496, height: 842 };
const DETAIL_PANEL = { left: 1568, top: 110, width: 304, height: 842 };
const DETAIL_BAR = { left: 48, top: 966, width: 1824, height: 80 };

const DetailFrame: React.FC<{
  duration: number;
  clip: string;
  trimStart: number;
  panel: React.ReactNode;
  captionItems: FadeItem[];
}> = ({ duration, clip, trimStart, panel, captionItems }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const push = interpolate(t, [0, duration / FPS], [1.012, 1.034], clamp);
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.7} warm={0.35} />
      <ScreenCard
        rect={DETAIL_CARD}
        innerTransform={`scale(${push})`}
        glow="rgba(125, 211, 252, 0.16)"
        style={{ opacity: enter, transform: `translateY(${(1 - enter) * 24}px) scale(${0.975 + enter * 0.025}) rotateY(${(1 - enter) * -4}deg)`, perspective: 1600 }}
      >
        <VideoFill src={clip} trimStartSec={trimStart} durationInFrames={duration} />
      </ScreenCard>
      {/* side panel */}
      <div
        style={{
          position: "absolute",
          left: DETAIL_PANEL.left,
          top: DETAIL_PANEL.top,
          width: DETAIL_PANEL.width,
          height: DETAIL_PANEL.height,
          borderRadius: 24,
          background: "linear-gradient(180deg, rgba(16,18,30,0.94), rgba(8,9,16,0.94))",
          border: "1px solid rgba(244,223,180,0.28)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.55)",
          padding: "26px 22px",
          boxSizing: "border-box",
          opacity: interpolate(frame, [6, 26], [0, 1], clamp),
          transform: `translateX(${interpolate(frame, [6, 26], [26, 0], clamp)}px)`,
          display: "flex",
          flexDirection: "column",
          zIndex: 20,
        }}
      >
        {panel}
      </div>
      {/* caption bar */}
      <div
        style={{
          position: "absolute",
          left: DETAIL_BAR.left,
          top: DETAIL_BAR.top,
          width: DETAIL_BAR.width,
          height: DETAIL_BAR.height,
          borderRadius: 20,
          background: "rgba(8,10,18,0.9)",
          border: "1px solid rgba(244,223,180,0.3)",
          boxShadow: "0 16px 44px rgba(0,0,0,0.5)",
          padding: "0 26px",
          boxSizing: "border-box",
          opacity: interpolate(frame, [8, 26], [0, 1], clamp),
          zIndex: 20,
        }}
      >
        <FadeSwap
          items={captionItems}
          frame={frame}
          inFrames={10}
          style={{ position: "absolute", inset: "0 26px", height: 78 }}
          itemStyle={{ fontFamily: FONT_SANS, fontSize: 24, color: "#e6ecf6", fontWeight: 600, gap: 12 }}
        />
      </div>
    </AbsoluteFill>
  );
};

const PanelKicker: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontFamily: FONT_MONO, fontSize: 14, letterSpacing: 2.4, color: CYAN, opacity: 0.95 }}>{children}</div>
);

const PanelBullet: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = GOLD }) => (
  <div style={{ display: "flex", gap: 9, alignItems: "flex-start", marginBottom: 11 }}>
    <span style={{ width: 7, height: 7, borderRadius: "50%", marginTop: 8, background: color, boxShadow: `0 0 10px ${color}`, flex: "none" }} />
    <span style={{ fontFamily: FONT_SANS, fontSize: 17.5, color: "#d5deec", lineHeight: 1.5 }}>{children}</span>
  </div>
);

const relTime = (events: TimelineEvent[], trimStart: number, name: string, fallback: number) => Math.max(0, eventTime(events, name, trimStart + fallback) - trimStart);

const FeatureLensScene: React.FC<{ duration: number; clip: string; trimStart: number; events: TimelineEvent[] }> = ({ duration, clip, trimStart, events }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const rFork = relTime(events, trimStart, "fork_ready", 1.4);
  const rShift = relTime(events, trimStart, "shift_down", rFork + 2);
  const rA = relTime(events, trimStart, "lens_a", rShift + 2.5);
  const rB = relTime(events, trimStart, "lens_b", rA + 3.2);
  const rUp = relTime(events, trimStart, "shift_up", rB + 0.7);
  const rHover = relTime(events, trimStart, "hover_a", rUp + 2);
  const rEnter = relTime(events, trimStart, "branch_entered", rHover + 2);
  const captionItems: FadeItem[] = [
    { from: 0, text: "🔀 双线抉择：分叉处亮起两枚光点 —— 支线 A / 支线 B" },
    { from: Math.round(Math.max(0.2, rShift - 0.35) * FPS), text: "🔦 按住 Shift：靠近光点，魔镜实时预览该支线的真实舞台图" },
    { from: Math.round((rA - 0.3) * FPS), text: "✨ 支线 A · 破译青铜家族密板" },
    { from: Math.round((rB - 0.3) * FPS), text: "✨ 支线 B · 潜入铁梯机关追查假面" },
    { from: Math.round(Math.max(rUp + 0.02, rB + 0.3) * FPS), text: "松开 Shift · 悬停光点 1.2 秒即可进入支线" },
    { from: Math.round((rEnter - 0.1) * FPS), text: "✓ 已进入支线 A —— 剧情星图同步点亮新章节" },
  ];
  const aActive = frame >= (rA - 0.45) * FPS && frame < (rB - 0.45) * FPS;
  const bActive = frame >= (rB - 0.45) * FPS && frame < (rShift + 0.05) * FPS;
  const shiftOn = frame >= rShift * FPS && frame < rUp * FPS;
  const chosen = frame >= (rEnter - 0.1) * FPS;
  const cardStyle = (on: boolean, col: string): React.CSSProperties => ({
    padding: "13px 14px",
    borderRadius: 14,
    border: `1px solid ${on ? col : "rgba(148,163,184,0.25)"}`,
    background: on ? "rgba(125,211,252,0.12)" : "rgba(255,255,255,0.025)",
    boxShadow: on ? `0 0 26px ${col}55` : "none",
    marginBottom: 10,
    opacity: on || chosen ? 1 : 0.62,
    transform: `scale(${on ? 1.03 : 1})`,
  });
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>MAGIC LENS · 交互一</PanelKicker>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", marginTop: 8, letterSpacing: 1 }}>魔镜透视</div>
          <div style={{ height: 2, background: `linear-gradient(90deg, ${CYAN}, transparent)`, margin: "14px 0 16px" }} />
          <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: shiftOn ? "#a7f3d0" : "#8d9bb3", marginBottom: 12 }}>
            {shiftOn ? "● SHIFT 按住中 · 魔镜开启" : chosen ? "✓ 已进入支线 A" : "○ 等待按住 Shift"}
          </div>
          <PanelBullet color={CYAN}>按住 Shift：靠近分叉光点，圆形透镜预览该支线</PanelBullet>
          <PanelBullet color={CYAN}>松开并悬停 1.2 秒进入所选支线</PanelBullet>
          <div style={{ flex: 1 }} />
          <div style={cardStyle(aActive || chosen, "rgba(125,211,252,0.85)")}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: CYAN, letterSpacing: 1 }}>支线 A · 光点 ①</div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 17.5, fontWeight: 700, color: "#eef6ff", marginTop: 5 }}>破译青铜家族密板</div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 14.5, color: "#93a3bb", marginTop: 4 }}>隐藏支线 A · 解锁线索「双生家族红衣印记」</div>
          </div>
          <div style={cardStyle(bActive, "rgba(244,223,180,0.85)")}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: GOLD, letterSpacing: 1 }}>支线 B · 光点 ②</div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 17.5, fontWeight: 700, color: "#fff5dc", marginTop: 5 }}>潜入铁梯机关追查假面</div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 14.5, color: "#93a3bb", marginTop: 4 }}>隐藏支线 B · 解锁线索「黑手天鹅绒假面」</div>
          </div>
        </>
      }
    />
  );
};

const FeatureMapScene: React.FC<{ duration: number; clip: string; trimStart: number; events: TimelineEvent[] }> = ({ duration, clip, trimStart, events }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const rReady = relTime(events, trimStart, "map_ready", 1.4);
  const rExpPast = relTime(events, trimStart, "map_expand_past", rReady + 1.6);
  const rExpFut = relTime(events, trimStart, "map_expand_future", rExpPast + 3.0);
  const captionItems: FadeItem[] = [
    { from: 0, text: "🗺 打开剧情星图：整条故事路线铺成一张可滚动的星图" },
    { from: Math.round((rReady - 0.25) * FPS), text: "金 = 当前所在 · 蓝 = 已探索（可点击回溯）· 虚线 = 尚未踏足" },
    { from: Math.round((rExpPast - 0.3) * FPS), text: "点击折叠章节「已探索 5 幕」：连续章节逐格展开" },
    { from: Math.round((rExpFut - 0.3) * FPS), text: "「未解锁 4 幕」：尚未踏足的支线 B 也能展开预览" },
  ];
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>STORY MAP · 交互二</PanelKicker>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", marginTop: 8, letterSpacing: 1 }}>剧情星图</div>
          <div style={{ height: 2, background: `linear-gradient(90deg, ${GOLD}, transparent)`, margin: "14px 0 16px" }} />
          <PanelBullet>纵向滚动：一次纵览整条故事路线</PanelBullet>
          <PanelBullet color={CYAN}>蓝色星辰 = 走过的章节，点击即可回溯</PanelBullet>
          <PanelBullet>折叠章节点击展开 · 未解锁支线可预览</PanelBullet>
          <div style={{ flex: 1 }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {[
              [feature.totalNodes, "节点"],
              [feature.forks, "分叉"],
              [feature.endings, "结局"],
            ].map(([v, k]) => (
              <div key={String(k)} style={{ borderRadius: 14, padding: "12px 6px", textAlign: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(148,163,184,0.2)" }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: 28, fontWeight: 800, color: GOLD }}>{v}</div>
                <div style={{ fontFamily: FONT_SANS, fontSize: 14, color: "#9fadc4", marginTop: 2 }}>{k}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, fontFamily: FONT_SANS, fontSize: 14.5, color: "#8fa0b8", lineHeight: 1.5 }}>
            本次演示路线：守钟 → 支线 A（获「双生印记」）→ 合流 → 结局三《双生画廊的对峙》
          </div>
        </>
      }
    />
  );
};

/* ===================================================================== */
/*  02d — operators & semantic metamorphosis (real stage images)          */
/* ===================================================================== */

const OP_META: Record<string, { glyph: string; en: string; note: string }> = {
  inner_circle: { glyph: "◉", en: "inner_circle", note: "圆形镜头由中心扩张并旋转：钟表内盘直接“转”成另一幅主体" },
  luma_invert: { glyph: "◐", en: "luma_invert", note: "正交亮度翻转：白昼亮部与暗部对调，色相与暖光仍然保留" },
  quad_swap: { glyph: "❖", en: "quad_swap", note: "2×2 四宫格滑块重排：四块画面滑动换位，拼出完整构图" },
  transpose: { glyph: "◪", en: "transpose", note: "沿对角线翻折：画面矩阵转置，竖向空间斜向展开" },
  rotate180: { glyph: "↻", en: "rotate180", note: "整幅画面倒转 180°：上下颠倒的视角揭开另一重真相" },
  rgb_cycle: { glyph: "◔", en: "rgb_cycle", note: "色相在色轮上流转：冷绿与炽金互换，工业厂房烧成熔炉" },
  concentric_rings: { glyph: "◎", en: "concentric_rings", note: "同心圆环逐层旋转锁合：星盘机关开启最后的密室" },
  hybrid: { glyph: "◌", en: "hybrid", note: "远近频域分离：近看细密纹理，退远浮现隐藏的剪影" },
};

const OperatorAnimation: React.FC<{ core: CoreOp; p: number }> = ({ core, p }) => {
  const meta = OP_META[core.op] || { glyph: "✦", en: core.op, note: "像素空间视错觉" };
  const ep = EASE(p);
  const imgStyle: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  let layerA: React.CSSProperties = { ...imgStyle };
  let layerB: React.CSSProperties = { ...imgStyle, opacity: 0 };
  const extras: React.ReactNode[] = [];

  if (core.op === "inner_circle") {
    const R = 76 * ep; // clip radius %
    layerA = { ...imgStyle, transform: `scale(${1 + 0.1 * ep}) rotate(${16 * ep}deg)` };
    layerB = { ...imgStyle, clipPath: `circle(${R}% at 50% 50%)`, transform: `scale(${1.16 - 0.16 * ep}) rotate(${-12 * (1 - ep)}deg)` };
    const size = 6 * R * 3; // 600 * R/100 * 2
    extras.push(
      <div key="ring" style={{ position: "absolute", left: "50%", top: "50%", width: `${(R / 100) * 600 * 2}px`, height: `${(R / 100) * 600 * 2}px`, maxWidth: 1400, maxHeight: 1400, transform: "translate(-50%, -50%)", borderRadius: "50%", border: "3px solid rgba(125,211,252,0.9)", boxShadow: "0 0 34px rgba(125,211,252,0.65), inset 0 0 26px rgba(125,211,252,0.35)", opacity: ep < 0.97 ? 1 : 0, pointerEvents: "none" }} />
    );
    void size;
  } else if (core.op === "luma_invert") {
    const inv = interpolate(p, [0, 0.55], [0, 100], clamp);
    layerA = { ...imgStyle, filter: `invert(${inv}%) brightness(${1 + 0.08 * ep})`, transform: `scale(${1.0 + 0.05 * ep})` };
    layerB = { ...imgStyle, opacity: interpolate(p, [0.38, 0.9], [0, 1], clamp), transform: `scale(${1.07 - 0.07 * ep})` };
    extras.push(
      <div key="sweep" style={{ position: "absolute", top: 0, bottom: 0, width: 90, left: `${interpolate(p, [0, 1], [-15, 110], clamp)}%`, background: "linear-gradient(90deg, transparent, rgba(255,236,190,0.65), transparent)", filter: "blur(4px)", opacity: Math.sin(Math.min(1, p) * Math.PI), pointerEvents: "none" }} />
    );
  } else if (core.op === "quad_swap") {
    const tile = 300;
    const es = Easing.out(Easing.cubic)(Math.min(1, p / 0.9));
    layerA = { ...imgStyle, opacity: interpolate(p, [0.35, 1], [1, 0.12], clamp), transform: `scale(${1.04 - 0.04 * es})` };
    layerB = { ...imgStyle, opacity: 0 };
    const quads = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    quads.forEach(([cx, cy], qi) => {
      const sx = (1 - cx - cx) * tile; // swapped horizontal displacement
      const sy = (1 - cy - cy) * tile;
      extras.push(
        <div key={`q${qi}`} style={{ position: "absolute", left: cx * 300, top: cy * 300, width: 300, height: 300, overflow: "hidden", borderRadius: 4, transform: `translate(${sx * (1 - es)}px, ${sy * (1 - es)}px)`, boxShadow: "0 0 0 1.5px rgba(5,6,12,0.9), 0 10px 30px rgba(0,0,0,0.4)" }}>
          <Img src={staticFile(core.imgB)} style={{ position: "absolute", left: -cx * 300, top: -cy * 300, width: 600, height: 600, objectFit: "cover" }} />
        </div>
      );
    });
  } else if (core.op === "transpose") {
    const s = Math.min(200, p * 118);
    layerA = { ...imgStyle, transform: `scale(${1.03 - 0.03 * ep})` };
    layerB = { ...imgStyle, clipPath: `polygon(0% 0%, ${s}% 0%, 0% ${s}%)`, transform: `scale(${1.05 - 0.05 * ep})` };
    extras.push(
      <div key="diag" style={{ position: "absolute", left: "50%", top: "50%", width: "160%", height: 4, background: "linear-gradient(90deg, transparent, rgba(125,211,252,0.95), transparent)", transform: `translate(-50%, -50%) rotate(-45deg) translateX(${interpolate(p, [0, 1], [-80, 80], clamp)}%)`, boxShadow: "0 0 22px rgba(125,211,252,0.8)", opacity: Math.sin(Math.min(1, p) * Math.PI), pointerEvents: "none" }} />
    );
  } else if (core.op === "rotate180") {
    layerA = { ...imgStyle, transform: `rotate(${p * 180}deg) scale(${1 - 0.12 * ep})`, opacity: interpolate(p, [0.42, 0.82], [1, 0], clamp) };
    layerB = { ...imgStyle, opacity: interpolate(p, [0.32, 0.74], [0, 1], clamp), transform: `rotate(${-(1 - p) * 180}deg) scale(${0.86 + 0.14 * ep})` };
  } else if (core.op === "rgb_cycle") {
    layerA = { ...imgStyle, filter: `hue-rotate(${p * 210}deg) saturate(${1 + 0.15 * ep})`, transform: `scale(${1.0 + 0.05 * ep})` };
    layerB = { ...imgStyle, opacity: interpolate(p, [0.34, 0.86], [0, 1], clamp), filter: `hue-rotate(${(1 - p) * 150}deg)`, transform: `scale(${1.06 - 0.06 * ep})` };
  } else if (core.op === "concentric_rings") {
    const R = 78 * ep;
    layerA = { ...imgStyle, transform: `scale(${1 + 0.06 * ep})` };
    layerB = { ...imgStyle, clipPath: `circle(${R}% at 50% 50%)`, transform: `scale(${1.12 - 0.12 * ep})` };
    [0.0, 0.14, 0.28].forEach((off, k) => {
      const rr = Math.max(0, Math.min(1, p * 1.12 - off));
      if (rr <= 0) return;
      const size = 600 * rr * 0.95;
      extras.push(
        <div key={`r${k}`} style={{ position: "absolute", left: "50%", top: "50%", width: size, height: size, transform: "translate(-50%, -50%)", borderRadius: "50%", border: `${2.5 - k * 0.4}px solid rgba(244,223,180,${0.85 - k * 0.22})`, boxShadow: `0 0 22px rgba(244,223,180,${0.5 - k * 0.12})`, opacity: 1 - rr * 0.45, pointerEvents: "none" }} />
      );
    });
  } else {
    // generic cross-dissolve
    layerB = { ...imgStyle, opacity: ep };
  }

  return (
    <div style={{ position: "relative", width: 600, height: 600, borderRadius: 26, overflow: "hidden", background: "#0b0c14", boxShadow: "0 30px 90px rgba(0,0,0,0.65), 0 0 0 1px rgba(244,223,180,0.4)" }}>
      <Img src={staticFile(core.imgA)} style={layerA} />
      {layerB.opacity !== 0 ? <Img src={staticFile(core.imgB)} style={layerB} /> : null}
      {extras}
      <div style={{ position: "absolute", left: 16, top: 16, padding: "6px 12px", borderRadius: 999, background: "rgba(6,8,15,0.78)", border: "1px solid rgba(244,223,180,0.35)", fontFamily: FONT_MONO, fontSize: 14, color: "#f4e7c8" }}>
        S{core.a} → S{core.b} · {meta.en}
      </div>
      <div style={{ position: "absolute", right: 16, top: 16, width: 46, height: 46, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(6,8,15,0.78)", border: "1px solid rgba(125,211,252,0.5)", color: CYAN, fontSize: 24, boxShadow: "0 0 22px rgba(125,211,252,0.3)", transform: `scale(${1 + 0.12 * Math.sin(p * Math.PI)})` }}>
        {meta.glyph}
      </div>
    </div>
  );
};

const Lead2D5Panel: React.FC<{ frame: number }> = ({ frame }) => {
  if (!feature) return null;
  const scan = (frame * 2.2) % 100;
  return (
    <>
      <PanelKicker>PRIMARY · 主推算子</PanelKicker>
      <div style={{ display: "inline-flex", alignSelf: "flex-start", alignItems: "center", gap: 6, marginTop: 12, padding: "4px 12px", borderRadius: 999, background: "rgba(244,223,180,0.16)", border: "1px solid rgba(244,223,180,0.6)", fontFamily: FONT_SANS, fontSize: 14, fontWeight: 700, color: "#fff3d4" }}>
        ★ 重点展示
      </div>
      <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", marginTop: 10, letterSpacing: 1 }}>2.5D 定格展演</div>
      <div style={{ height: 2, background: `linear-gradient(90deg, ${GOLD}, transparent)`, margin: "14px 0 18px" }} />
      <PanelBullet>每幕定格，景深视差自动淡入</PanelBullet>
      <PanelBullet>移动鼠标 = 轻晃视角看进画面深处</PanelBullet>
      <PanelBullet>鼠标停在画布上定格保持，移开进入下一幕</PanelBullet>
      <div style={{ flex: 1 }} />
      {feature.depthImg ? (
        <div style={{ borderRadius: 16, overflow: "hidden", border: "1px solid rgba(125,211,252,0.35)", position: "relative", background: "#060810" }}>
          <Img src={staticFile(feature.depthImg)} style={{ width: "100%", height: 250, objectFit: "cover", display: "block", opacity: 0.92 }} />
          <div style={{ position: "absolute", left: 0, top: `${scan}%`, width: "100%", height: 3, background: "linear-gradient(90deg, transparent, rgba(125,211,252,0.95), transparent)", boxShadow: "0 0 16px rgba(125,211,252,0.8)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "8px 12px", background: "linear-gradient(0deg, rgba(4,6,12,0.92), transparent)", fontFamily: FONT_SANS, fontSize: 14.5, color: "#cfefff" }}>
            真实景深图 · Depth Anything V2
          </div>
        </div>
      ) : null}
    </>
  );
};

const OperatorScene: React.FC<{
  duration: number;
  clip: string;
  trimStart: number;
  events: TimelineEvent[];
  introSec: number;
  leadSec: number;
  quickSec: number;
  recapSec: number;
}> = ({ duration, clip, trimStart, events, introSec, leadSec, quickSec, recapSec }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const cores = feature.cores;
  const n = cores.length;
  const introF = Math.round(introSec * FPS);
  const leadF = Math.round(leadSec * FPS);
  const quickF = Math.round(quickSec * FPS);
  const recapF = Math.round(recapSec * FPS);
  const leadStart = introF;
  const quickStart = leadStart + leadF;
  const outroF = duration - recapF;
  const exit = interpolate(frame, [duration - 16, duration], [1, 0], clamp);
  void events;
  void trimStart;

  if (frame < introF) {
    const u = frame / introF;
    return (
      <AbsoluteFill style={{ opacity: exit }}>
        <StarBackdrop dim={0.8} warm={0.4} />
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 24 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 19, letterSpacing: 6, color: CYAN, opacity: interpolate(frame, [0, 12], [0, 1], clamp) }}>OPERATORS · 主推算子与语义变换</div>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 88, fontWeight: 800, letterSpacing: 4, opacity: interpolate(frame, [3, 16], [0, 1], clamp), transform: `scale(${interpolate(frame, [0, introF], [0.92, 1.0], clamp)})`, background: `linear-gradient(110deg, #fff8e6, ${GOLD} 45%, #ffd9a0 60%, ${GOLD_DEEP})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
            2.5D 定格展演 × 7 种算子
          </div>
          <div style={{ display: "flex", gap: 11, marginTop: 8, justifyContent: "center", flexWrap: "wrap", maxWidth: 1760 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 20px", borderRadius: 999, border: "1.5px solid rgba(244,223,180,0.85)", background: "rgba(244,223,180,0.2)", color: "#fff5dc", fontFamily: FONT_SANS, fontSize: 22, fontWeight: 800, boxShadow: "0 0 30px rgba(244,223,180,0.35)", transform: `scale(${interpolate(u, [0.1, 0.4], [0.9, 1.06], clamp)})` }}>
              <span style={{ color: GOLD, fontSize: 24 }}>✦</span>2.5D 定格展演<span style={{ fontFamily: FONT_MONO, fontSize: 13, color: GOLD, letterSpacing: 1 }}>主推</span>
            </div>
            {cores.map((c, i) => {
              const on = u > 0.3 + (i / n) * 0.55;
              const meta = OP_META[c.op] || { glyph: "✦", en: c.op, note: "" };
              return (
                <div key={c.op} style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 14px", borderRadius: 999, border: `1px solid ${on ? "rgba(125,211,252,0.6)" : "rgba(148,163,184,0.25)"}`, background: on ? "rgba(125,211,252,0.1)" : "rgba(10,12,22,0.7)", color: on ? "#e9f4ff" : "#8593a9", fontFamily: FONT_SANS, fontSize: 18, fontWeight: on ? 700 : 500, transform: `scale(${on ? 1.04 : 1})` }}>
                  <span style={{ color: on ? CYAN : "#64748b", fontSize: 19 }}>{meta.glyph}</span>
                  {c.opLabel}
                </div>
              );
            })}
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 21, color: "#9fadc4", opacity: interpolate(u, [0.45, 0.9], [0, 1], clamp) }}>
            先看 2.5D 定格视差，再看 7 种像素空间算子快速“换一种看法”
          </div>
        </AbsoluteFill>
        <LightSweep period={90} strength={0.09} />
      </AbsoluteFill>
    );
  }

  // ---- LEAD: 2.5D freeze-frame showcase (primary operator) ----
  if (frame < quickStart) {
    const lf = frame - leadStart;
    const captionItems: FadeItem[] = [
      { from: 0, text: "✦ 2.5D 定格展演（主推算子）：每幕停驻，移动鼠标轻晃视角看进画面深处" },
      { from: Math.round(1.5 * FPS), text: "前景与背景按真实景深以不同速度错动，产生立体视差" },
      { from: Math.round(3.3 * FPS), text: "景深来自 Depth Anything V2 真实预测 · WebGL2 视差遮蔽逐像素渲染" },
      { from: Math.round(5.2 * FPS), text: "定格只在鼠标停留画布时保持 —— 移开才进入下一幕" },
    ];
    const leadExit = interpolate(lf, [leadF - 8, leadF], [1, 0], clamp);
    return (
      <AbsoluteFill style={{ opacity: leadExit }}>
        {/* nested Sequence so OffthreadVideo's frame counter starts at the lead's own frame 0
            (inside the operators Sequence it mounts at frame 72 and would otherwise read
            trimBefore + sequenceFrame, ending early in black) */}
        <Sequence from={leadStart} durationInFrames={leadF}>
          <DetailFrame duration={leadF} clip={clip} trimStart={trimStart} captionItems={captionItems} panel={<Lead2D5Panel frame={lf} />} />
        </Sequence>
      </AbsoluteFill>
    );
  }

  // ---- RECAP ----
  if (frame >= outroF) {
    const f = frame - outroF;
    const enter = spring({ frame: f, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
    const tiles = [
      {
        glyph: "✦",
        label: "2.5D 定格展演",
        sub: "主推算子 · Depth Anything V2",
        img: (feature.posterImgs[0] && feature.posterImgs[0].src) || (feature.stageImgs[0] && feature.stageImgs[0].src) || "",
        lead: true,
      },
      ...cores.map((c) => {
        const meta = OP_META[c.op] || { glyph: "✦", en: c.op, note: "" };
        return { glyph: meta.glyph, label: c.opLabel, sub: `S${c.a} → S${c.b} · ${meta.en}`, img: c.imgB, lead: false };
      }),
    ];
    return (
      <AbsoluteFill style={{ opacity: exit }}>
        <StarBackdrop dim={0.8} warm={0.4} />
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column" }}>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 56, fontWeight: 800, color: "#fff5dc", letterSpacing: 3, marginBottom: 28, opacity: enter }}>
            主推 2.5D 定格展演 · 7 种算子“换”出多重真相
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "nowrap", justifyContent: "center", maxWidth: 1720 }}>
            {tiles.map((t, i) => {
              const a = spring({ frame: f - 4 - i * 3, fps: FPS, config: { damping: 200 }, durationInFrames: 20 });
              return (
                <div key={t.label} style={{ width: 196, borderRadius: 18, overflow: "hidden", background: "rgba(12,14,24,0.92)", border: `1px solid ${t.lead ? "rgba(244,223,180,0.85)" : "rgba(244,223,180,0.3)"}`, boxShadow: t.lead ? "0 0 34px rgba(244,223,180,0.3)" : "0 18px 50px rgba(0,0,0,0.5)", opacity: a, transform: `translateY(${(1 - a) * 26}px)` }}>
                  <div style={{ position: "relative", height: 148 }}>
                    {t.img ? <Img src={staticFile(t.img)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(0deg, rgba(6,8,14,0.85), transparent 55%)" }} />
                    <div style={{ position: "absolute", left: 10, top: 10, width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(6,8,15,0.8)", border: "1px solid rgba(125,211,252,0.5)", color: CYAN, fontSize: 17 }}>{t.glyph}</div>
                  </div>
                  <div style={{ padding: "10px 12px 12px" }}>
                    <div style={{ fontFamily: FONT_SERIF, fontSize: 21, fontWeight: 800, color: GOLD }}>{t.label}</div>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 11.5, color: "#7f93ad", marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.sub}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
        <LightSweep period={80} strength={0.08} />
      </AbsoluteFill>
    );
  }

  // ---- QUICK operator slots (1.15s each) ----
  const slot = Math.max(0, Math.min(n - 1, Math.floor((frame - quickStart) / quickF)));
  const lf = frame - quickStart - slot * quickF;
  const core = cores[slot];
  const meta = OP_META[core.op] || { glyph: "✦", en: core.op, note: "像素空间视错觉" };
  const enterSlot = spring({ frame: lf, fps: FPS, config: { damping: 200 }, durationInFrames: 16 });
  const exitSlot = slot < n - 1 ? interpolate(lf, [quickF - 10, quickF], [1, 0], clamp) : 1;
  const p = interpolate(lf, [8, quickF - 12], [0, 1], clamp);
  const pEased = EASE(p);
  return (
    <AbsoluteFill style={{ opacity: exitSlot }}>
      <StarBackdrop dim={0.75} warm={0.35} />
      <AbsoluteFill style={{ opacity: enterSlot, transform: `translateY(${(1 - enterSlot) * 22}px) scale(${0.985 + enterSlot * 0.015})` }}>
        {/* image card */}
        <div style={{ position: "absolute", left: 120, top: 220, transform: `perspective(1600px) rotateY(${(1 - enterSlot) * 8}deg)` }}>
          <OperatorAnimation core={core} p={p} />
        </div>
        <div style={{ position: "absolute", left: 120, top: 846, width: 600, textAlign: "center", fontFamily: FONT_SANS, fontSize: 17.5, color: "#94a3b8" }}>
          真实舞台图 · 学校集群 CS172 编译产出 · {core.opLabel}由像素空间重排完成
        </div>
        {/* right column */}
        <div style={{ position: "absolute", left: 806, top: 172, width: 1050 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 20, fontWeight: 800, color: CYAN, letterSpacing: 2 }}>快速演示 · OPERATOR {String(slot + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</div>
            <div style={{ height: 1, flex: 1, background: "linear-gradient(90deg, rgba(125,211,252,0.6), transparent)" }} />
            <div style={{ fontFamily: FONT_MONO, fontSize: 16, color: "#8fa0b8" }}>S{core.a} → S{core.b}</div>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 8 }}>
            <div style={{ fontFamily: FONT_SERIF, fontSize: 92, fontWeight: 800, color: "#fff6e2", letterSpacing: 4, textShadow: "0 14px 46px rgba(244,223,180,0.3)" }}>{core.opLabel}</div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 26, color: GOLD_DEEP, letterSpacing: 1 }}>{meta.en}</div>
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 23, color: "#b9c6da", marginTop: 6, lineHeight: 1.5 }}>{meta.note}</div>

          <div style={{ marginTop: 26, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ position: "relative", padding: "16px 24px", borderRadius: 20, background: "rgba(12,14,24,0.86)", border: "1px solid rgba(148,163,184,0.3)", height: 104, boxSizing: "border-box", opacity: 1 - pEased * 0.35 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: "#8fa0b8", letterSpacing: 1.4 }}>变换前 · VIEW 0 · S{core.a}</div>
              <div style={{ fontFamily: FONT_SERIF, fontSize: 28, fontWeight: 700, color: "#dbe4f1", marginTop: 8, lineHeight: 1.35, overflow: "hidden", height: 40, whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{core.subA}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginLeft: 10 }}>
              <div style={{ width: 48, height: 48, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(244,223,180,0.14)", border: "1px solid rgba(244,223,180,0.55)", color: GOLD, fontSize: 24, transform: `translateY(${Math.sin(p * Math.PI * 2) * 4}px) rotate(${pEased * 180}deg)`, boxShadow: "0 0 22px rgba(244,223,180,0.3)" }}>{meta.glyph}</div>
              <div style={{ flex: 1, height: 3, borderRadius: 2, background: `linear-gradient(90deg, ${GOLD_DEEP}, ${CYAN})`, backgroundSize: `${Math.max(4, pEased * 100)}% 100%`, backgroundRepeat: "no-repeat", boxShadow: "0 0 14px rgba(244,223,180,0.5)" }} />
            </div>
            <div style={{ position: "relative", padding: "16px 24px", borderRadius: 20, background: "linear-gradient(180deg, rgba(40,32,20,0.86), rgba(14,13,20,0.9))", border: "1px solid rgba(244,223,180,0.55)", height: 108, boxSizing: "border-box", opacity: 0.35 + pEased * 0.65, boxShadow: `0 0 ${30 * pEased}px rgba(244,223,180,0.16)` }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: GOLD_DEEP, letterSpacing: 1.4 }}>变换后 · VIEW 1 · S{core.b}</div>
              <div style={{ fontFamily: FONT_SERIF, fontSize: 30, fontWeight: 800, color: "#fff4d9", marginTop: 8, lineHeight: 1.35, overflow: "hidden", height: 42, whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{core.subB}</div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <LightSweep period={60} strength={0.07} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  03 — style kaleidoscope                                               */
/* ===================================================================== */

const STORY_CARD: Rect = { left: 160, top: 86, width: 1600, height: 900 };

const aspectLabel = (a: string) => (a === "3:4" ? "3:4 竖版长卷" : a === "16:9" ? "16:9 宽银幕" : a === "4:3" ? "4:3 古典画框" : "1:1 方框画卷");

const StoryScene: React.FC<{ clip: StoryClip; index: number; total: number; duration: number; trimStart: number; rate?: number }> = ({
  clip,
  index,
  total,
  duration,
  trimStart,
  rate = 1,
}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const durSec = duration / FPS;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 16 });
  const exit = interpolate(frame, [duration - 10, duration], [1, 0], clamp);
  const dir = index % 2 === 0 ? 1 : -1;
  const zoom = interpolate(t, [0, durSec], [1.03, 1.07], clamp);
  const panX = interpolate(t, [0, durSec], [-0.5 * dir, 0.5 * dir], clamp);
  const subtitle = clip.logline || (clip.beats.length ? clip.beats[0] : "");
  return (
    <AbsoluteFill>
      {/* keep the starfield continuous across story→story transitions; only the card fades */}
      <StarBackdrop dim={0.6} warm={0.35} />
      <AbsoluteFill style={{ opacity: enter * exit }}>
      <div style={{ position: "absolute", inset: 0, perspective: 1700, opacity: enter, transform: `translateX(${(1 - enter) * 30 * dir}px)` }}>
        <ScreenCard rect={STORY_CARD} innerTransform={`translate(${panX}%, 0%) scale(${zoom})`} glow={`rgba(125,211,252,${0.1 + index * 0.02})`}>
          <VideoFill src={clip.clip} trimStartSec={trimStart} durationInFrames={duration} playbackRate={rate} />
        </ScreenCard>
      </div>
      {/* bottom info bar */}
      <div
        style={{
          position: "absolute",
          left: 160,
          top: 994,
          width: 1600,
          height: 74,
          borderRadius: 20,
          background: "rgba(8,10,18,0.9)",
          border: "1px solid rgba(244,223,180,0.32)",
          boxShadow: "0 16px 44px rgba(0,0,0,0.5)",
          display: "flex",
          alignItems: "center",
          gap: 20,
          padding: "0 24px",
          boxSizing: "border-box",
          opacity: interpolate(frame, [2, 12], [0, 1], clamp),
          zIndex: 30,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 74, flex: "none" }}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 25, fontWeight: 800, color: GOLD, lineHeight: 1 }}>{String(index + 1).padStart(2, "0")}</span>
          <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: "#7f8da6", marginTop: 2 }}>/ {String(total).padStart(2, "0")}</span>
        </div>
        <div style={{ width: 1, height: 40, background: "rgba(244,223,180,0.25)", flex: "none" }} />
        <div style={{ width: 560, flex: "none", display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ fontFamily: FONT_SERIF, fontSize: 29, fontWeight: 800, color: "#fff5dc", letterSpacing: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{clip.title}</span>
          <div style={{ width: 560, height: 26, fontFamily: FONT_SANS, fontSize: 17.5, color: "#bfcbe0", lineHeight: "26px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", opacity: interpolate(frame, [3, 12], [0, 1], clamp) }}>{subtitle}</div>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "nowrap", flex: "none" }}>
          {clip.isHomeGenerated ? <Chip tone="gold" style={{ fontSize: 14, padding: "5px 11px" }}>✨ 第 1 站实时生成 · 学校集群编译</Chip> : null}
          <Chip tone="gold" style={{ fontSize: 14, padding: "5px 11px" }}>{clip.styleIcon} {clip.styleLabel}{clip.customStyle ? ` · ${clip.customStyle}` : ""}</Chip>
          <Chip tone="cyan" style={{ fontSize: 14, padding: "5px 11px" }}>{clip.lengthLabel} · {clip.stages} 幕 · {aspectLabel(clip.aspect)}</Chip>
        </div>
      </div>
      {/* progress dots for the kaleidoscope */}
      <div style={{ position: "absolute", right: 28, top: 50, display: "flex", flexDirection: "column", gap: 10, zIndex: 55, opacity: enter * exit }}>
        {new Array(total).fill(0).map((_, i) => (
          <div key={i} style={{ width: 8, height: i === index ? 28 : 8, borderRadius: 4, background: i === index ? GOLD : i < index ? "rgba(244,223,180,0.5)" : "rgba(148,163,184,0.3)", boxShadow: i === index ? "0 0 12px rgba(244,223,180,0.8)" : "none" }} />
        ))}
      </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  04 — pipeline + outro                                                 */
/* ===================================================================== */

const PipelineScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const steps = [
    { icon: "✍", title: "一句话故事", sub: "任意开头 · 残片 · 完整故事", tag: "第 1 站", color: GOLD },
    { icon: "🧠", title: "AI 实时续梦", sub: "DeepSeek 续写故事 · 圣经 · 分镜算子", tag: "第 1 站", color: GOLD },
    { icon: "🔀", title: "像素空间视错觉", sub: "DeepFloyd IF · SigLIP 赛马 · 7 种算子", tag: "主推长片 / 万花筒", color: CYAN },
    { icon: "🖼", title: "超分 · 外绘 · 景深", sub: "Swin2SR · SDXL Inpaint · Depth Anything V2", tag: "主推长片 / 万花筒", color: CYAN },
    { icon: "🎬", title: "2.5D 交互放映厅", sub: "WebGL2 POM · 2.5D 定格 · 魔镜 · 剧情星图", tag: "第 2 站", color: "#86efac" },
  ];
  const sd = 0.7;
  const active = Math.min(steps.length - 1, Math.floor((t - 0.3) / sd));
  const inA = spring({ frame: frame - 4, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
  const exit = interpolate(frame, [duration - 14, duration], [1, 0], clamp);
  const prog = interpolate(t, [0.3, 0.3 + steps.length * sd], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ opacity: exit }}>
      <StarBackdrop dim={0.9} warm={0.3} />
      <AbsoluteFill style={{ opacity: inA, transform: `translateY(${(1 - inA) * 20}px)` }}>
        <div style={{ position: "absolute", top: 190, width: "100%", textAlign: "center" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 18, letterSpacing: 6, color: CYAN }}>STATION 04 · FIVE-STEP PIPELINE</div>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 62, fontWeight: 800, color: "#fff6e2", letterSpacing: 3, marginTop: 10 }}>
            回到五步造梦管线：<span style={{ color: GOLD }}>每一步都已在前面亲眼所见</span>
          </div>
        </div>
        <div style={{ position: "absolute", left: 80, right: 80, top: 400, display: "flex", alignItems: "stretch", justifyContent: "space-between", gap: 14 }}>
          {steps.map((s, i) => {
            const on = t > 0.3 && i === active;
            const done = t > 0.3 && i < active;
            const a = spring({ frame: frame - 6 - i * 3, fps: FPS, config: { damping: 200 }, durationInFrames: 20 });
            return (
              <React.Fragment key={i}>
                {i > 0 ? (
                  <div style={{ display: "flex", alignItems: "center", width: 22, flex: "none" }}>
                    <div style={{ height: 3, width: `${prog * 100}%`, minWidth: 4, borderRadius: 2, background: `linear-gradient(90deg, ${GOLD_DEEP}, ${CYAN})`, boxShadow: "0 0 10px rgba(244,223,180,0.55)" }} />
                  </div>
                ) : null}
                <div
                  style={{
                    flex: 1,
                    minHeight: 330,
                    padding: "26px 18px 22px",
                    borderRadius: 24,
                    boxSizing: "border-box",
                    background: on ? "linear-gradient(180deg, rgba(244,223,180,0.2), rgba(16,15,26,0.94))" : "linear-gradient(180deg, rgba(18,19,30,0.9), rgba(9,10,18,0.92))",
                    border: `1.5px solid ${on ? "rgba(244,223,180,0.8)" : done ? "rgba(244,223,180,0.36)" : "rgba(148,163,184,0.24)"}`,
                    boxShadow: on ? "0 22px 60px rgba(0,0,0,0.5), 0 0 46px rgba(244,223,180,0.22)" : "0 14px 40px rgba(0,0,0,0.4)",
                    opacity: a * (on || done ? 1 : 0.72),
                    transform: `translateY(${(1 - a) * 26 + (on ? -10 : 0)}px) scale(${on ? 1.035 : 1})`,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ width: 58, height: 58, borderRadius: 18, display: "grid", placeItems: "center", fontSize: 30, background: on ? "rgba(244,223,180,0.16)" : "rgba(255,255,255,0.04)", border: `1px solid ${on ? "rgba(244,223,180,0.55)" : "rgba(148,163,184,0.2)"}` }}>{s.icon}</div>
                    <span style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 800, color: on || done ? GOLD : "#64748b" }}>{String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <div style={{ fontFamily: FONT_SERIF, fontSize: 26.5, fontWeight: 800, color: on ? "#fff7e4" : "#d6deeb", marginTop: 20, whiteSpace: "nowrap" }}>{s.title}</div>
                  <div style={{ fontFamily: FONT_SANS, fontSize: 16.5, color: "#96a4ba", marginTop: 10, lineHeight: 1.5, flex: 1 }}>{s.sub}</div>
                  <div style={{ display: "inline-flex", alignSelf: "flex-start", padding: "5px 12px", borderRadius: 999, border: `1px solid ${s.color}66`, color: on ? s.color : "#8fa0b8", fontFamily: FONT_SANS, fontSize: 14.5, fontWeight: 600, background: on ? `${s.color}1f` : "transparent" }}>
                    ↳ 已展示于 {s.tag}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 790, textAlign: "center", fontFamily: FONT_SANS, fontSize: 21, color: "#93a3bb" }}>
          一句话 → 分镜 → 视错觉舞台图 → 超分外绘景深 → 2.5D 交互成片：全程真实接口调用 + 学校集群 CS172 真实 GPU 编译
        </div>
      </AbsoluteFill>
      <LightSweep period={170} strength={0.07} />
    </AbsoluteFill>
  );
};

const OutroScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  const exit = interpolate(frame, [duration - 16, duration], [1, 0], clamp);
  const lines = ["01 造梦工坊 · 真实调用 DeepSeek", "02 主推长片 · 2.5D 定格 × 7 种算子", "03 风格万花筒 · 5 种画风短篇", "04 五步造梦管线"];
  return (
    <AbsoluteFill style={{ opacity: exit }}>
      <StarBackdrop warm={0.5} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", transform: `scale(${interpolate(t, [0, duration / FPS], [0.97, 1.03], clamp)})` }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 18, letterSpacing: 6, color: CYAN, opacity: enter }}>THANK YOU FOR DREAMING WITH US</div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 136,
            fontWeight: 800,
            letterSpacing: 10,
            marginTop: 18,
            background: `linear-gradient(110deg, #fff8e6 0%, ${GOLD} 32%, #ffd9a0 48%, ${GOLD_DEEP} 64%, #fff8e6 100%)`,
            backgroundSize: "200% 100%",
            backgroundPosition: `${interpolate(frame, [0, duration], [100, 0], clamp)}% 0%`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            opacity: enter,
            transform: `translateY(${(1 - enter) * 28}px)`,
            filter: "drop-shadow(0 20px 60px rgba(244,223,180,0.3))",
          }}
        >
          幻梦空间 DreamWarp
        </div>
        <div style={{ fontFamily: FONT_SERIF, fontSize: 40, color: "#f4eee2", letterSpacing: 4, marginTop: 10, opacity: enter }}>
          写下开头，<span style={{ color: GOLD }}>让梦境自己长完</span>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 38 }}>
          {lines.map((l, i) => {
            const a = spring({ frame: frame - 14 - i * 4, fps: FPS, config: { damping: 200 }, durationInFrames: 20 });
            return (
              <Chip key={i} tone={i % 2 === 0 ? "gold" : "cyan"} style={{ fontSize: 19, padding: "9px 18px", opacity: a, transform: `translateY(${(1 - a) * 16}px)` }}>
                {l}
              </Chip>
            );
          })}
        </div>
        <div style={{ marginTop: 48, padding: "16px 34px", borderRadius: 18, background: "rgba(8,10,18,0.82)", border: "1px solid rgba(244,223,180,0.3)", fontFamily: FONT_MONO, fontSize: 20, color: "#cfe0f2", display: "flex", gap: 28, opacity: interpolate(frame, [32, 48], [0, 1], clamp) }}>
          <span>github.com/hezy116/DreamWarp</span>
          <span style={{ color: "#55657c" }}>·</span>
          <span style={{ color: GOLD }}>hezy116.github.io/DreamWarp</span>
        </div>
      </AbsoluteFill>
      <LightSweep period={120} strength={0.08} />
    </AbsoluteFill>
  );
};

/* ===================================================================== */
/*  segment router + root composition                                     */
/* ===================================================================== */

const SegmentView: React.FC<{ seg: Segment }> = ({ seg }) => {
  switch (seg.kind) {
    case "intro":
      return <IntroScene duration={seg.duration} />;
    case "agenda":
      return <AgendaScene duration={seg.duration} />;
    case "homeTyping":
      return <HomeTypingScene duration={seg.duration} trimStart={seg.trimStart} />;
    case "homeLoading":
      return <HomeLoadingScene duration={seg.duration} trimStart={seg.trimStart} />;
    case "homeResult":
      return <HomeResultScene duration={seg.duration} trimStart={seg.trimStart} resultShown={seg.resultShown} scrollBible={seg.scrollBible} scrollGenerate={seg.scrollGenerate} compileHover={seg.compileHover} />;
    case "featurePoster":
      return <FeaturePosterScene duration={seg.duration} />;
    case "featureLens":
      return <FeatureLensScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
    case "featureMap":
      return <FeatureMapScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
    case "operators":
      return <OperatorScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} introSec={seg.introSec} leadSec={seg.leadSec} quickSec={seg.quickSec} recapSec={seg.recapSec} />;
    case "story": {
      const clip = stories[seg.index];
      if (!clip) return null;
      return <StoryScene clip={clip} index={seg.index} total={seg.total} duration={seg.duration} trimStart={seg.trimStart} rate={seg.rate} />;
    }
    case "pipeline":
      return <PipelineScene duration={seg.duration} />;
    case "outro":
      return <OutroScene duration={seg.duration} />;
    default:
      return null;
  }
};

export const Demo: React.FC = () => {
  const frame = useCurrentFrame();
  const segs = React.useMemo(() => buildSegments(), []);
  const total = React.useMemo(() => {
    const last = segs[segs.length - 1];
    return last.from + last.duration;
  }, [segs]);
  let cur: Segment = segs[0];
  for (const s of segs) {
    if (frame >= s.from && frame < s.from + s.duration) {
      cur = s;
      break;
    }
  }
  const meta = chapterMeta(cur);
  // chrome appears after the intro/agenda; the outro plays clean without it
  const showChrome = cur.kind !== "intro" && cur.kind !== "agenda" && cur.kind !== "outro";
  const chromeOp = interpolate(frame, [0, 1], [1, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: "#05060c" }}>
      {segs.map((seg, i) => (
        <Sequence key={i} from={seg.from} durationInFrames={seg.duration}>
          <SegmentView seg={seg} />
        </Sequence>
      ))}
      {showChrome ? <TopChrome meta={meta} opacity={chromeOp} /> : null}
      <ProgressBar frame={frame} total={total} />
    </AbsoluteFill>
  );
};
