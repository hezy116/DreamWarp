import React from "react";
import {
  AbsoluteFill,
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
import { feature, homeClip, type TimelineEvent } from "./generatedData";
import { FPS, buildSegments, eventTime, type Segment } from "./timeline";

const GOLD = "#f4dfb4";
const GOLD_DEEP = "#d9b578";
const CYAN = "#7dd3fc";
const FONT_SERIF = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", Georgia, serif';
const FONT_SANS = '"Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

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

const VideoFill: React.FC<{ src: string; trimStartSec: number; durationInFrames: number }> = ({
  src,
  trimStartSec,
  durationInFrames,
}) => (
  <OffthreadVideo
    src={staticFile(src)}
    trimBefore={Math.max(0, Math.round(trimStartSec * FPS))}
    durationInFrames={durationInFrames}
    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
  />
);

/* ===================================================================== */
/*  global chrome: station tag + route rail + progress                    */
/* ===================================================================== */

const STATIONS = [
  { n: "01", label: "造梦工坊" },
  { n: "02", label: "交互放映厅" },
];

function chapterMeta(seg: Segment): { idx: string; title: string; sub: string; active: number } {
  switch (seg.kind) {
    case "homeTyping":
    case "homeLoading":
    case "homeResult":
      return { idx: "01", title: "第 1 站 · AI 造梦工坊 · 真实调用 DeepSeek", sub: "写下开头 → 故事 · 故事圣经 · 分镜与算子，一键编排（Playwright 真实操作页面录制）", active: 0 };
    case "featurePoster":
      return { idx: "02", title: "第 2 站 · 主推长片 · 《零点钟楼：逆流时砂与双生真凶》", sub: "22 幕 · 25 节点 · 2 次分叉 · 4 结局 · 学校集群 CS172 真实编译", active: 1 };
    case "featureHold":
      return { idx: "02", title: "第 2 站 · 交互放映厅 · 2.5D 定格展演", sub: "自动影院开场：画面定格，移动鼠标轻晃视角，看见真实 2.5D 景深视差", active: 1 };
    case "featureLens":
      return { idx: "02", title: "第 2 站 · 交互放映厅 · 魔镜透视 × 分叉选择", sub: "按住 Shift 靠近分叉光点预览支线 A / B → 松开悬停进入支线 A", active: 1 };
    case "featureEnding":
      return { idx: "02", title: "第 2 站 · 交互放映厅 · 终章分叉 × 结局回响", sub: "终章四重命运：魔镜预览可抵达的结局 → 悬停选择结局三 → 拖拽剥离进入结局", active: 1 };
    case "featureMap":
      return { idx: "02", title: "第 2 站 · 交互放映厅 · 剧情星图", sub: "整条故事路线铺成星图：已探索回望 · 折叠章节展开 · 未解锁支线预览", active: 1 };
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
          maxWidth: 1180,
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
  const titleIn = spring({ frame: frame - 6, fps: FPS, config: { damping: 200 }, durationInFrames: 32 });
  const subIn = spring({ frame: frame - 18, fps: FPS, config: { damping: 200 }, durationInFrames: 30 });
  const chipIn = spring({ frame: frame - 32, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const glow = 0.55 + 0.25 * Math.sin(t * 1.8);
  const fadeOut = interpolate(frame, [duration - 20, duration], [1, 0], clamp);
  const push = interpolate(frame, [0, duration], [1.06, 1.0], clamp);
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <StarBackdrop warm={0.4} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20, transform: `scale(${push})` }}>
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
      <LightSweep period={140} strength={0.1} />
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
  const rTypingDone = rel("typing_done", 4);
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
      { t: Math.max(0.3, rStyle - 0.35), s: 1.19, ox: 50, oy: 42.8 },
      { t: rStyle + 0.45, s: 1.14, ox: 50, oy: 51.5 },
      { t: rLength + 0.45, s: 1.15, ox: 50, oy: 55.5 },
      { t: rAspect + 0.45, s: 1.16, ox: 50, oy: 59.5 },
      { t: rTone + 0.45, s: 1.18, ox: 50, oy: 63.5 },
      { t: rTone + 0.95, s: 1.14, ox: 50, oy: 67.5 },
      { t: rCustomDone - 0.25, s: 1.13, ox: 50, oy: 72.5 },
      { t: rGen - 0.55, s: 1.22, ox: 33.5, oy: 84.2 },
      { t: rGen + 0.2, s: 1.29, ox: 33.5, oy: 84.4 },
    ],
    t
  );
  const custom = homeClip.customStyle || homeClip.styleLabel;
  const items = [
    { from: 0, n: 1, title: "写下梦境开头", detail: "一句开头即可 —— AI 会保留每个具体意象" },
    { from: Math.max(1, Math.round((rStyle - 0.12) * FPS)), n: 2, title: "选择画风与规格", detail: `${custom} · ${homeClip.stages} 幕 · ${homeClip.aspect} · ${homeClip.tone}` },
    { from: Math.round((rTone + 0.4) * FPS), n: 3, title: "填写自定义画风", detail: `${custom}（写进画风圣经，贯穿每一幕）` },
    { from: Math.round((rCustomDone + 0.1) * FPS), n: 4, title: "点击生成 · 真实调用 DeepSeek", detail: "POST /api/dream：一句话 → 故事 · 圣经 · 分镜与算子" },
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
      { t: 0.8, s: 1.02, ox: 50, oy: 50 },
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
      { t: 0.65, s: 1.01, ox: 50, oy: 48 },
      { t: rBible - 0.15, s: 1.01, ox: 50, oy: 49 },
      { t: rBible + 0.55, s: 1.04, ox: 50, oy: 51 },
      { t: rGen + 0.45, s: 1.07, ox: 50, oy: 56 },
      { t: rHover - 0.15, s: 1.1, ox: 50, oy: 64 },
    ],
    t
  );
  const flash = interpolate(frame, [0, 16], [1, 0], clamp);
  void resultShown;
  const items = [
    { from: 0, n: 4, title: "审阅 · ① 补全的梦境故事", detail: `${homeClip.title} · 每个意象都被保留（全文可编辑）` },
    { from: Math.round((rBible - 0.12) * FPS), n: 4, title: "审阅 · ② 故事圣经与分镜剧本", detail: "主角 · 画风圣经 · 因果信物 · 每幕 Prompt 与转场算子" },
    { from: Math.round((rGen - 0.12) * FPS), n: 4, title: "审阅 · ③ 逐幕分镜 → 提交 GPU 编译", detail: `${homeClip.stages} 幕分镜一键编排 → storyboard.json 就绪` },
  ];
  const enter = interpolate(frame, [0, 16], [0, 1], clamp);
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
  const spin = -22 + t * 4.4;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 30 });
  const exit = interpolate(frame, [duration - 20, duration], [1, 0], clamp);
  const push = interpolate(frame, [0, duration], [1.0, 1.04], clamp);
  const titleIn = spring({ frame: frame - 6, fps: FPS, config: { damping: 200 }, durationInFrames: 28 });
  const subIn = spring({ frame: frame - 16, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  const chipIn = spring({ frame: frame - 28, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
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
            const z = Math.cos(rad);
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
      <div style={{ position: "absolute", left: "50%", top: 690, width: 1180, height: 300, transform: "translate(-50%, -50%)", borderRadius: "50%", background: "radial-gradient(closest-side, rgba(244,223,180,0.16), rgba(125,211,252,0.06), transparent 75%)", filter: "blur(18px)", opacity: enter }} />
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
/*  feature detail scenes (2.5D / magic lens / ending / story map)        */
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
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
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
          opacity: interpolate(frame, [6, 24], [0, 1], clamp),
          transform: `translateX(${interpolate(frame, [6, 24], [26, 0], clamp)}px)`,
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
          opacity: interpolate(frame, [8, 24], [0, 1], clamp),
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
  <div style={{ fontFamily: FONT_MONO, fontSize: 14, letterSpacing: 2, color: CYAN, opacity: 0.95 }}>{children}</div>
);

const PanelBullet: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = GOLD }) => (
  <div style={{ display: "flex", gap: 9, alignItems: "flex-start", marginBottom: 11 }}>
    <span style={{ width: 7, height: 7, borderRadius: "50%", marginTop: 8, background: color, boxShadow: `0 0 10px ${color}`, flex: "none" }} />
    <span style={{ fontFamily: FONT_SANS, fontSize: 17.5, color: "#d5deec", lineHeight: 1.5 }}>{children}</span>
  </div>
);

const relTime = (events: TimelineEvent[], trimStart: number, name: string, fallback: number) => Math.max(0, eventTime(events, name, trimStart + fallback) - trimStart);

const FeatureHoldScene: React.FC<{ duration: number; clip: string; trimStart: number; events: TimelineEvent[] }> = ({ duration, clip, trimStart, events }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const lookDone = relTime(events, trimStart, "pointer_look_done", 6.5);
  const captionItems: FadeItem[] = [
    { from: 0, text: "✦ 自动影院开场 · 画面定格，2.5D 景深视差自动淡入" },
    { from: Math.round(1.5 * FPS), text: "鼠标绕行：前景（钟楼立面）与背景（彩窗与烛光）以不同速度错动" },
    { from: Math.round(3.5 * FPS), text: "景深来自 Depth Anything V2 的真实预测 · WebGL2 视差遮蔽（POM）逐像素渲染" },
    { from: Math.round(Math.max(5.4, lookDone - 1.3) * FPS), text: "定格只在鼠标停留画布时保持 —— 移开才进入下一幕" },
  ];
  const scan = (frame * 2.2) % 100;
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>AUTO CINEMA · 2.5D 定格</PanelKicker>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", marginTop: 8, letterSpacing: 1 }}>2.5D 定格展演</div>
          <div style={{ height: 2, background: `linear-gradient(90deg, ${GOLD}, transparent)`, margin: "14px 0 18px" }} />
          <PanelBullet>每幕定格，景深视差自动淡入</PanelBullet>
          <PanelBullet>移动鼠标 = 轻晃视角看进画面深处</PanelBullet>
          <PanelBullet>鼠标停在画布上定格保持，移开进入下一幕</PanelBullet>
          <div style={{ flex: 1 }} />
          {feature.depthImg ? (
            <div style={{ borderRadius: 16, overflow: "hidden", border: "1px solid rgba(125,211,252,0.35)", position: "relative", background: "#060810" }}>
              <Img src={staticFile(feature.depthImg)} style={{ width: "100%", height: 260, objectFit: "cover", display: "block", opacity: 0.92 }} />
              <div style={{ position: "absolute", left: 0, top: `${scan}%`, width: "100%", height: 3, background: "linear-gradient(90deg, transparent, rgba(125,211,252,0.95), transparent)", boxShadow: "0 0 16px rgba(125,211,252,0.8)" }} />
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "8px 12px", background: "linear-gradient(0deg, rgba(4,6,12,0.92), transparent)", fontFamily: FONT_SANS, fontSize: 14.5, color: "#cfefff" }}>
                真实景深图 · Depth Anything V2
              </div>
            </div>
          ) : null}
        </>
      }
    />
  );
};

const FeatureLensScene: React.FC<{ duration: number; clip: string; trimStart: number; events: TimelineEvent[] }> = ({ duration, clip, trimStart, events }) => {
  const frame = useCurrentFrame();
  if (!feature) return null;
  const rFork = relTime(events, trimStart, "fork_ready", 1.6);
  const rShift = relTime(events, trimStart, "shift_down", rFork + 1.5);
  const rA = relTime(events, trimStart, "lens_a", rShift + 1.4);
  const rB = relTime(events, trimStart, "lens_b", rA + 2.1);
  const rUp = relTime(events, trimStart, "shift_up", rB + 0.95);
  const rHover = relTime(events, trimStart, "hover_a", rUp + 1.3);
  const rEnter = relTime(events, trimStart, "branch_entered", rHover + 1.75);
  const rArrived = relTime(events, trimStart, "branch_arrived", rEnter + 1.5);
  const captionItems: FadeItem[] = [
    { from: 0, text: "🔀 分叉一 · 双线抉择：画面上亮起两枚分叉光点 —— 支线 A / 支线 B" },
    { from: Math.round(Math.max(0.3, rShift - 0.85) * FPS), text: "🔦 按住 Shift 打开魔镜 · 靠近任意一枚分叉光点" },
    { from: Math.round((rA - 0.35) * FPS), text: "✨ 魔镜透视 · 支线 A「破译青铜家族密板」—— 透镜里是这条支线的真实舞台图" },
    { from: Math.round((rB - 0.35) * FPS), text: "✨ 魔镜透视 · 支线 B「潜入铁梯机关追查假面」—— 魔镜指向光标靠近的分支" },
    { from: Math.round((rUp + 0.05) * FPS), text: "松开 Shift · 把光标悬停在想走的光点上 1.2 秒即可进入支线" },
    { from: Math.round((rHover + 0.2) * FPS), text: "悬停光点 · 传送门倒计时启动…" },
    { from: Math.round((rEnter + 0.25) * FPS), text: "✓ 已进入支线 A —— 一镜钻入所选新章节" },
    { from: Math.round((rArrived + 0.45) * FPS), text: "支线 A 场景抵达 · 定格后继续 2.5D 轻晃观看所选剧情线" },
  ];
  const aActive = frame >= (rA - 0.4) * FPS && frame < (rB - 0.4) * FPS;
  const bActive = frame >= (rB - 0.4) * FPS && frame < (rShift + 0.6) * FPS;
  const shiftOn = frame >= rShift * FPS && frame < rUp * FPS;
  const chosen = frame >= (rEnter - 0.1) * FPS;
  const cardStyle = (on: boolean, col: string): React.CSSProperties => ({
    padding: "12px 14px",
    borderRadius: 14,
    border: `1px solid ${on ? col : "rgba(148,163,184,0.25)"}`,
    background: on ? "rgba(125,211,252,0.12)" : "rgba(255,255,255,0.025)",
    boxShadow: on ? `0 0 26px ${col}55` : "none",
    marginBottom: 10,
    opacity: on || chosen ? 1 : 0.62,
    transform: `scale(${on ? 1.03 : 1})`,
  });
  void rFork;
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>MAGIC LENS · 魔镜 × 分叉</PanelKicker>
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

const FeatureEndingScene: React.FC<{ duration: number; clip: string; trimStart: number; events: TimelineEvent[] }> = ({ duration, clip, trimStart, events }) => {
  const frame = useCurrentFrame();
  const rShift = relTime(events, trimStart, "shift_down", 0.4);
  const rE1 = relTime(events, trimStart, "lens_end1", 2.1);
  const rE2 = relTime(events, trimStart, "lens_end2", 4.5);
  const rE3 = relTime(events, trimStart, "lens_end3", 6.6);
  const rUp = relTime(events, trimStart, "shift_up", 7.6);
  const rHover = relTime(events, trimStart, "hover_end3", 8.6);
  const rEnter = relTime(events, trimStart, "choice_entered", 10.4);
  const rPeel = relTime(events, trimStart, "peel_ready", 10.9);
  const rEnding = relTime(events, trimStart, "ending_shown", 13.7);
  const captionItems: FadeItem[] = [
    { from: 0, text: "🔀 终章抉择 · 四重命运：在最后的星门前选择故事的结局" },
    { from: Math.round(Math.max(0.2, rShift - 0.15) * FPS), text: "🔦 按住 Shift 打开魔镜 · 依次靠近光点预览可抵达的结局" },
    { from: Math.round((rE1 - 0.15) * FPS), text: "✨ 魔镜预览 · 结局一「重回猫头鹰齿轮 · 时砂倒流」" },
    { from: Math.round((rE2 - 0.15) * FPS), text: "✨ 魔镜预览 · 结局二「封存熔炉警铃 · 缄默结局」" },
    { from: Math.round((rE3 - 0.15) * FPS), text: "✨ 魔镜预览 · 结局三「凭双生印记 · 揭露伪装」—— 支线 A 线索已解锁" },
    { from: Math.round(Math.max(rUp - 0.05, rE3 + 1.05) * FPS), text: "松开 Shift · 把光标悬停在结局三光点 1.2 秒进入结局" },
    { from: Math.round((rHover + 0.3) * FPS), text: "悬停光点 · 传送门倒计时启动…" },
    { from: Math.round((rEnter + 0.25) * FPS), text: "✓ 选择结局三 · 进入结局转场：按住左键左右拖拽剥离 2.5D 景深层" },
    { from: Math.round((rPeel + 0.1) * FPS), text: "拖拽剥离景深层… 结局场景正在显现" },
    { from: Math.round((rEnding - 0.55) * FPS), text: "✦ 终章回响 · 结局三《双生画廊的对峙》—— 尾声旁白实时浮现" },
  ];
  const shiftOn = frame >= rShift * FPS && frame < rUp * FPS;
  const chosen = frame >= (rEnter - 0.1) * FPS;
  const f = frame / FPS;
  const activeIdx = f >= rE1 && f < rE2 - 0.25 ? 0 : f >= rE2 && f < rE3 - 0.25 ? 1 : (f >= rE3 && f < rUp) || chosen ? 2 : -1;
  const endCards = [
    { tag: "结局一", title: "重回猫头鹰齿轮 · 时砂倒流", sub: "常驻结局" },
    { tag: "结局二", title: "封存熔炉警铃 · 缄默结局", sub: "常驻结局" },
    { tag: "结局三 · 已解锁", title: "凭「双生印记」· 揭露伪装", sub: "支线 A 线索解锁" },
    { tag: "🔒 需支线 B 线索", title: "凭「天鹅绒假面」· 真相终局", sub: "黑手天鹅绒假面", locked: true },
  ];
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>FINAL FORK · 终章分叉</PanelKicker>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 29, fontWeight: 800, color: "#fff5dc", marginTop: 8, letterSpacing: 0.5, whiteSpace: "nowrap" }}>终章抉择 · 四重命运</div>
          <div style={{ height: 2, background: `linear-gradient(90deg, ${GOLD}, transparent)`, margin: "12px 0 14px" }} />
          <div style={{ fontFamily: FONT_MONO, fontSize: 14.5, color: shiftOn ? "#a7f3d0" : "#8d9bb3", marginBottom: 10 }}>
            {shiftOn ? "● SHIFT 按住中 · 魔镜预览结局" : chosen ? "✓ 已选择 · 结局三" : "○ 等待按住 Shift"}
          </div>
          <PanelBullet color={GOLD}>终章四重命运：结局三需支线 A 线索解锁</PanelBullet>
          <PanelBullet color={CYAN}>魔镜预览各结局 → 悬停 1.2 秒选择</PanelBullet>
          <PanelBullet color="#86efac">拖拽剥离 2.5D 景深层进入结局场景</PanelBullet>
          <div style={{ flex: 1 }} />
          {endCards.map((c, i) => {
            const on = activeIdx === i && !c.locked;
            const picked = chosen && i === 2;
            return (
              <div
                key={c.tag}
                style={{
                  padding: "8px 11px",
                  borderRadius: 13,
                  border: `1px solid ${on || picked ? (i === 2 ? "rgba(134,239,172,0.85)" : "rgba(244,223,180,0.75)") : "rgba(148,163,184,0.25)"}`,
                  background: on || picked ? "rgba(244,223,180,0.11)" : "rgba(255,255,255,0.025)",
                  boxShadow: on || picked ? "0 0 22px rgba(244,223,180,0.22)" : "none",
                  marginBottom: 7,
                  opacity: c.locked ? 0.5 : on || picked || activeIdx < 0 ? (activeIdx >= 0 || chosen ? 0.72 : 1) : 0.62,
                  transform: `scale(${on ? 1.025 : 1})`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 11.5, color: i === 2 ? "#86efac" : i === 1 ? CYAN : GOLD, letterSpacing: 0.6 }}>{c.tag}</span>
                  <span style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: "#7f8da6" }}>{c.sub}</span>
                </div>
                <div style={{ fontFamily: FONT_SANS, fontSize: 16, fontWeight: 700, color: "#eef4ff", marginTop: 3, lineHeight: 1.3 }}>{c.title}</div>
              </div>
            );
          })}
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
  const rS1 = relTime(events, trimStart, "map_scroll_1", rExpPast + 1.8);
  const rExpFut = relTime(events, trimStart, "map_expand_future", rS1 + 2.5);
  const rTop = relTime(events, trimStart, "map_scroll_top", rExpFut + 1.5);
  const rExp2 = relTime(events, trimStart, "map_expand_past2", rTop + 1.0);
  const rExp4 = relTime(events, trimStart, "map_expand_past4", rExp2 + 1.5);
  const rS2 = relTime(events, trimStart, "map_scroll_2", rExp4 + 2.0);
  const rClose = relTime(events, trimStart, "map_close", duration / FPS - 1.2);
  const captionItems: FadeItem[] = [
    { from: 0, text: "🗺 点击「剧情星图」——把整条故事路线铺成一张可滚动的星图" },
    { from: Math.round(Math.max(0.3, rReady - 0.45) * FPS), text: "星图自动定位到当前章节：金 = 当前所在 · 蓝 = 已探索（可点击回溯）· 虚线 = 尚未踏足" },
    { from: Math.round((rExpPast - 0.35) * FPS), text: "点击「⋯ 已探索 5 幕」：折叠的连续章节逐格展开" },
    { from: Math.round((rS1 + 0.35) * FPS), text: "滚到终章：四重命运与当前结局（结局三）高亮" },
    { from: Math.round((rExpFut - 0.35) * FPS), text: "点击「⋯ 未解锁 4 幕」：尚未踏足的支线 B 也能展开预览" },
    { from: Math.round((rTop - 0.1) * FPS), text: "滚回旅程起点：主线与支线 A 的已探索光轨一目了然" },
    { from: Math.round((rExp2 - 0.35) * FPS), text: "展开支线 A 的折叠章节「已探索 2 幕」：获线索 · 双生家族红衣印记" },
    { from: Math.round((rExp4 - 0.35) * FPS), text: "展开开篇「已探索 4 幕」：主线、支线、合流与终章全部逐格展开" },
    { from: Math.round((rS2 - 0.25) * FPS), text: "一路滚到终章四重命运：常驻结局 / 线索解锁结局 / 当前所在结局" },
    { from: Math.round((rClose - 0.2) * FPS), text: "关闭星图 · 回到正在播放的章节继续旅程" },
  ];
  void rS1;
  return (
    <DetailFrame
      duration={duration}
      clip={clip}
      trimStart={trimStart}
      captionItems={captionItems}
      panel={
        <>
          <PanelKicker>STORY MAP · 剧情星图</PanelKicker>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", marginTop: 8, letterSpacing: 1 }}>剧情星图</div>
          <div style={{ height: 2, background: `linear-gradient(90deg, ${GOLD}, transparent)`, margin: "14px 0 16px" }} />
          <PanelBullet>纵向滚动：一次纵览整条故事路线</PanelBullet>
          <PanelBullet color={CYAN}>蓝色星辰 = 走过的章节，点击即可回溯</PanelBullet>
          <PanelBullet>折叠章节点击展开 · 未解锁支线可预览</PanelBullet>
          <div style={{ flex: 1 }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {[feature.totalNodes, feature.forks, feature.endings].map((v, i) => (
              <div key={i} style={{ borderRadius: 14, padding: "12px 6px", textAlign: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(148,163,184,0.2)" }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: 28, fontWeight: 800, color: GOLD }}>{v}</div>
                <div style={{ fontFamily: FONT_SANS, fontSize: 14, color: "#9fadc4", marginTop: 2 }}>{["节点", "分叉", "结局"][i]}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, fontFamily: FONT_SANS, fontSize: 14.5, color: "#8fa0b8", lineHeight: 1.5 }}>
            本次演示路线：守钟 → 支线 A（获「双生印记」）→ 合流 → 终章抉择 → 结局三《双生画廊的对峙》
          </div>
        </>
      }
    />
  );
};

/* ===================================================================== */
/*  03 — outro                                                            */
/* ===================================================================== */

const OutroScene: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  const exit = interpolate(frame, [duration - 16, duration], [1, 0], clamp);
  const lines = ["01 造梦工坊 · 真实调用 DeepSeek", "02 交互放映厅 · 2.5D · 魔镜 · 剧情星图"];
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
    case "homeTyping":
      return <HomeTypingScene duration={seg.duration} trimStart={seg.trimStart} />;
    case "homeLoading":
      return <HomeLoadingScene duration={seg.duration} trimStart={seg.trimStart} />;
    case "homeResult":
      return <HomeResultScene duration={seg.duration} trimStart={seg.trimStart} resultShown={seg.resultShown} scrollBible={seg.scrollBible} scrollGenerate={seg.scrollGenerate} compileHover={seg.compileHover} />;
    case "featurePoster":
      return <FeaturePosterScene duration={seg.duration} />;
    case "featureHold":
      return <FeatureHoldScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
    case "featureLens":
      return <FeatureLensScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
    case "featureEnding":
      return <FeatureEndingScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
    case "featureMap":
      return <FeatureMapScene duration={seg.duration} clip={seg.clip} trimStart={seg.trimStart} events={seg.events} />;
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
  const showChrome = cur.kind !== "intro" && cur.kind !== "outro";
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
