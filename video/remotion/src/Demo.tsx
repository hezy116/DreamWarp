import React from "react";
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { homeClip, stories, type HomeClip, type StoryClip } from "./generatedData";
import { FPS, buildSegments, eventTime, totalFrames, type Segment } from "./timeline";

const GOLD = "#f4dfb4";
const GOLD_DEEP = "#d9b578";
const CYAN = "#7dd3fc";
const FONT_SERIF = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", Georgia, serif';
const FONT_SANS = '"Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/* ---------- shared backgrounds & chrome ---------- */

const StarBackdrop: React.FC<{ dim?: number }> = ({ dim = 1 }) => {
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
    <AbsoluteFill style={{ backgroundColor: "#06070d", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 55% at ${28 + Math.sin(frame / 160) * 5}% 26%, rgba(46, 72, 138, ${0.34 * dim}), transparent 70%),
            radial-gradient(52% 50% at ${74 + Math.cos(frame / 190) * 5}% 68%, rgba(120, 74, 156, ${0.28 * dim}), transparent 70%),
            radial-gradient(46% 46% at 52% 52%, rgba(217, 181, 120, ${0.12 * dim}), transparent 72%)`,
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
              opacity: 0.28 * dim + 0.5 * tw * dim,
              boxShadow: `0 0 ${s.r * 4}px ${s.color}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

const ChapterTag: React.FC<{ index: string; title: string; sub?: string }> = ({ index, title, sub }) => {
  const frame = useCurrentFrame();
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  return (
    <div
      style={{
        position: "absolute",
        left: 64,
        top: 44,
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "12px 22px 12px 14px",
        borderRadius: 999,
        background: "rgba(9, 10, 18, 0.78)",
        border: "1px solid rgba(244, 223, 180, 0.28)",
        boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
        transform: `translateY(${(1 - enter) * -18}px)`,
        opacity: enter,
        fontFamily: FONT_SANS,
        zIndex: 30,
      }}
    >
      <span
        style={{
          display: "grid",
          placeItems: "center",
          width: 38,
          height: 38,
          borderRadius: "50%",
          background: `linear-gradient(135deg, ${GOLD}, ${GOLD_DEEP})`,
          color: "#1b1408",
          fontFamily: FONT_MONO,
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        {index}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ color: "#fff5dc", fontSize: 22, fontWeight: 700, letterSpacing: 1 }}>{title}</span>
        {sub ? <span style={{ color: "#a9b4c8", fontSize: 14 }}>{sub}</span> : null}
      </div>
    </div>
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
        gap: 7,
        padding: "6px 14px",
        borderRadius: 999,
        background: palettes.bg,
        border: `1px solid ${palettes.border}`,
        color: palettes.color,
        fontSize: 16,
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

/* ---------- screen card for recorded browser clips ---------- */

const CARD = { left: 80, top: 46, width: 1760, height: 990 };

const ScreenCard: React.FC<{
  children: React.ReactNode;
  url?: string;
  live?: boolean;
  innerTransform?: string;
  innerOrigin?: string;
}> = ({ children, url, live, innerTransform, innerOrigin }) => {
  return (
    <div
      style={{
        position: "absolute",
        left: CARD.left,
        top: CARD.top,
        width: CARD.width,
        height: CARD.height,
        borderRadius: 26,
        overflow: "hidden",
        background: "#05060b",
        border: "1px solid rgba(244, 223, 180, 0.34)",
        boxShadow:
          "0 0 0 1px rgba(255,255,255,0.04), 0 0 60px rgba(217, 181, 120, 0.18), 0 40px 120px rgba(0, 0, 0, 0.75)",
        zIndex: 10,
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
      {/* subtle top gloss + bottom vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.045) 0%, transparent 10%), radial-gradient(120% 90% at 50% 50%, transparent 62%, rgba(4,5,10,0.5) 100%)",
        }}
      />
      {url ? (
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 50,
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "7px 18px",
            borderRadius: 999,
            background: "rgba(7, 9, 16, 0.82)",
            border: "1px solid rgba(148, 163, 184, 0.22)",
            fontFamily: FONT_MONO,
            fontSize: 14,
            color: "#c9d4e5",
            zIndex: 20,
          }}
        >
          <span style={{ display: "flex", gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#f87171", display: "block" }} />
            <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#fbbf24", display: "block" }} />
            <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#34d399", display: "block" }} />
          </span>
          <span>{url}</span>
          {live ? (
            <span
              style={{
                marginLeft: 6,
                padding: "2px 9px",
                borderRadius: 999,
                background: "rgba(52, 211, 153, 0.16)",
                border: "1px solid rgba(52, 211, 153, 0.6)",
                color: "#a7f3d0",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.6,
              }}
            >
              ● LIVE
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const VideoFill: React.FC<{ src: string; trimStartSec: number; durationInFrames: number }> = ({
  src,
  trimStartSec,
  durationInFrames,
}) => {
  return (
    <OffthreadVideo
      src={staticFile(src)}
      trimBefore={Math.max(0, Math.round(trimStartSec * FPS))}
      durationInFrames={durationInFrames}
      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
    />
  );
};

/* ---------- Intro ---------- */

const IntroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const titleIn = spring({ frame: frame - 12, fps: FPS, config: { damping: 200 }, durationInFrames: 40 });
  const subIn = spring({ frame: frame - 36, fps: FPS, config: { damping: 200 }, durationInFrames: 40 });
  const chipIn = spring({ frame: frame - 62, fps: FPS, config: { damping: 200 }, durationInFrames: 36 });
  const glow = 0.55 + 0.25 * Math.sin(t * 1.6);
  const fadeOut = interpolate(frame, [5 * FPS, 6 * FPS], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <StarBackdrop />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 22 }}>
        <div
          style={{
            position: "absolute",
            width: 980,
            height: 520,
            borderRadius: "50%",
            background: `radial-gradient(closest-side, rgba(244,223,180,${0.16 * glow}), rgba(125,211,252,${0.08 * glow}), transparent)`,
            filter: "blur(12px)",
          }}
        />
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 18,
            letterSpacing: 6,
            color: CYAN,
            opacity: titleIn * 0.9,
            textTransform: "uppercase",
          }}
        >
          CS172 · COMPUTER VISION I FINAL PROJECT
        </div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 132,
            fontWeight: 800,
            letterSpacing: 8,
            background: `linear-gradient(135deg, #fff8e6 0%, ${GOLD} 45%, #c99a52 100%)`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            opacity: titleIn,
            transform: `translateY(${(1 - titleIn) * 30}px)`,
            textShadow: "0 20px 80px rgba(244, 223, 180, 0.25)",
          }}
        >
          幻梦空间 DreamWarp
        </div>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 42,
            color: "#f6efe0",
            letterSpacing: 4,
            opacity: subIn,
            transform: `translateY(${(1 - subIn) * 22}px)`,
          }}
        >
          写下开头，<span style={{ color: GOLD }}>让梦境自己长完</span>
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 18, opacity: chipIn, transform: `translateY(${(1 - chipIn) * 18}px)` }}>
          <Chip tone="gold">✨ AI 造梦工坊 · 真实调用 DeepSeek</Chip>
          <Chip tone="cyan">🪄 像素空间多视角视错觉</Chip>
          <Chip tone="dark">🎬 2.5D 交互放映厅 · 剧情星图</Chip>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------- Home: typing + option selection ---------- */

const HomeTypingScene: React.FC<{ clip: HomeClip; trimStart: number; duration: number }> = ({
  clip,
  trimStart,
  duration,
}) => {
  const frame = useCurrentFrame();
  const srcT = trimStart + frame / FPS;
  const ev = clip.events;
  const typingDone = eventTime(ev, "typing_done", 0);
  const genClick = eventTime(ev, "generate_clicked", 99);
  const inputClicked = eventTime(ev, "input_clicked", 0);
  const pillStyle = eventTime(ev, "pill_style", 0);
  const customDone = eventTime(ev, "custom_style_done", pillStyle + 3);
  const zoom = interpolate(frame, [0, duration * 0.55, duration], [1.0, 1.045, 1.06], clamp);
  const origin = srcT < typingDone ? "50% 42%" : "50% 56%";
  let step = "① 输入梦境原料";
  let detail = "任意开头、残片或一段故事，都可以成为梦的种子";
  if (srcT >= inputClicked && srcT < typingDone) {
    step = "① 输入梦境原料";
    detail = "AI 会保留你写下的每一个具体意象";
  } else if (srcT >= typingDone && srcT < pillStyle) {
    step = "② 选择动画风格";
    detail = `画风：${clip.styleLabel}`;
  } else if (srcT >= pillStyle && srcT < customDone) {
    step = "③ 选择故事长短 · 画幅 · 氛围";
    detail = `${clip.stages} 幕 · ${clip.aspect} · 真实 /api/dream 实时续梦`;
  } else if (srcT >= customDone) {
    step = "④ 点击生成 · 真实调用 DeepSeek";
    detail = "自动补全梦境故事 → 故事圣经 → 分镜剧本";
  }
  const stepIn = spring({ frame: frame % 40, fps: FPS, config: { damping: 200 }, durationInFrames: 20 });
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} />
      <ChapterTag index="01" title="AI 造梦工坊 · 真实调用" sub="Playwright 自动操作 · 非静态录屏素材" />
      <ScreenCard url="127.0.0.1:8000/web/home.html" live innerTransform={`scale(${zoom})`} innerOrigin={origin}>
        <VideoFill src={clip.clip} trimStartSec={trimStart} durationInFrames={duration} />
      </ScreenCard>
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 34,
          transform: `translateX(-50%) translateY(${(1 - stepIn) * 10}px)`,
          display: "flex",
          alignItems: "center",
          gap: 16,
          padding: "14px 28px",
          borderRadius: 18,
          background: "rgba(8, 10, 18, 0.86)",
          border: "1px solid rgba(244, 223, 180, 0.35)",
          boxShadow: "0 18px 50px rgba(0,0,0,0.55)",
          zIndex: 30,
          maxWidth: 1500,
        }}
      >
        <span style={{ color: GOLD, fontFamily: FONT_SERIF, fontSize: 26, fontWeight: 700, whiteSpace: "nowrap" }}>{step}</span>
        <span style={{ width: 1, height: 24, background: "rgba(244,223,180,0.3)" }} />
        <span style={{ color: "#cdd7e8", fontFamily: FONT_SANS, fontSize: 20 }}>{detail}</span>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Home: loading (real API wait, condensed) ---------- */

const HomeLoadingScene: React.FC<{ clip: HomeClip; trimStart: number; duration: number }> = ({
  clip,
  trimStart,
  duration,
}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const steps = [
    ["①", "补全梦境故事", "DeepSeek 实时续写"],
    ["②", "提炼故事圣经", "主角 · 画风 · 因果信物"],
    ["③", "编排分镜与算子", "每幕 Prompt · 转场 · 字幕"],
    ["④", "结构校验", "DAG 可达性 · 安全护栏"],
  ];
  const active = Math.min(steps.length - 1, Math.floor((t / (duration / FPS)) * steps.length));
  const ring = (t * 160) % 360;
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} />
      <ChapterTag index="01" title="AI 造梦工坊 · 真实调用" sub="等待 /api/dream 返回（视频中已加速）" />
      <ScreenCard url="127.0.0.1:8000/web/home.html" live>
        <VideoFill src={clip.clip} trimStartSec={trimStart} durationInFrames={duration} />
        <AbsoluteFill style={{ background: "rgba(5, 7, 14, 0.74)", backdropFilter: "blur(2px)" }} />
      </ScreenCard>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", zIndex: 25 }}>
        <div
          style={{
            width: 980,
            padding: "38px 46px",
            borderRadius: 28,
            background: "rgba(10, 12, 22, 0.9)",
            border: "1px solid rgba(244, 223, 180, 0.32)",
            boxShadow: "0 30px 90px rgba(0,0,0,0.65), 0 0 70px rgba(244,223,180,0.12)",
            display: "flex",
            gap: 38,
            alignItems: "center",
          }}
        >
          <div style={{ position: "relative", width: 120, height: 120, flex: "none" }}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                border: "3px solid rgba(244, 223, 180, 0.16)",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                border: "3px solid transparent",
                borderTopColor: GOLD,
                borderRightColor: CYAN,
                transform: `rotate(${ring}deg)`,
                boxShadow: "0 0 24px rgba(244,223,180,0.35)",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                fontSize: 40,
              }}
            >
              ✨
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: FONT_SERIF, fontSize: 34, fontWeight: 700, color: "#fff5dc", marginBottom: 6 }}>
              AI 正在续写你的梦境…
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 17, color: "#9fb0c9", marginBottom: 20 }}>
              真实调用 <span style={{ fontFamily: FONT_MONO, color: CYAN }}>POST /api/dream</span> · DeepSeek 实时生成 · 非预录缓存
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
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
                      padding: "12px 16px",
                      borderRadius: 14,
                      background: cur ? "rgba(244,223,180,0.12)" : "rgba(255,255,255,0.03)",
                      border: `1px solid ${cur ? "rgba(244,223,180,0.55)" : "rgba(148,163,184,0.16)"}`,
                      opacity: done ? 0.72 : cur ? 1 : 0.42,
                    }}
                  >
                    <span style={{ fontFamily: FONT_MONO, color: done ? "#6ee7b7" : cur ? GOLD : "#7f8ca2", fontSize: 20, fontWeight: 800 }}>
                      {done ? "✓" : s[0]}
                    </span>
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
    </AbsoluteFill>
  );
};

/* ---------- Home: result reveal ---------- */

const HomeResultScene: React.FC<{
  clip: HomeClip;
  trimStart: number;
  duration: number;
  resultShown: number;
  scroll1: number;
  scroll2: number;
  compileHover: number;
}> = ({ clip, trimStart, duration, resultShown, scroll1, scroll2, compileHover }) => {
  const frame = useCurrentFrame();
  const srcT = trimStart + frame / FPS;
  const zoom = interpolate(frame, [0, duration * 0.5, duration], [1.02, 1.035, 1.045], clamp);
  let step = "① 补全的梦境故事";
  let detail = "标题 · 一句话摘要 · 起承转合节拍";
  if (srcT >= scroll1 - 0.4 && srcT < scroll1 + 0.4) {
    step = "② 故事圣经 · 分镜剧本";
    detail = "主角设定 · 画风圣经 · 每幕 Prompt 与转场算子";
  } else if (srcT >= scroll1 + 0.4) {
    step = "③ 提交集群 GPU 生成";
    detail = "同一份 storyboard.json → 学校 Slurm 集群出片";
  }
  const cardIn = spring({ frame: frame - 8, fps: FPS, config: { damping: 200 }, durationInFrames: 30 });
  const badgeIn = spring({ frame: frame - 4, fps: FPS, config: { damping: 200 }, durationInFrames: 26 });
  const shownFlash = interpolate(frame, [0, 16], [1, 0], clamp);
  return (
    <AbsoluteFill>
      <StarBackdrop dim={0.75} />
      <ChapterTag index="01" title="AI 造梦工坊 · 实时生成结果" sub="真实 DeepSeek 响应 · 视频中的故事同步编译为动画" />
      <ScreenCard url="127.0.0.1:8000/web/home.html" live innerTransform={`scale(${zoom})`} innerOrigin="50% 52%">
        <VideoFill src={clip.clip} trimStartSec={trimStart} durationInFrames={duration} />
      </ScreenCard>
      <div
        style={{
          position: "absolute",
          right: 66,
          bottom: 38,
          zIndex: 32,
          opacity: badgeIn,
          transform: `translateY(${(1 - badgeIn) * 14}px)`,
        }}
      >
        <Chip tone="gold" style={{ fontSize: 17, padding: "9px 18px", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
          ✨ AI 实时生成 · 已捕获分镜
        </Chip>
      </div>
      <div
        style={{
          position: "absolute",
          left: 66,
          bottom: 38,
          zIndex: 32,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: "18px 26px",
          borderRadius: 20,
          background: "rgba(8, 10, 18, 0.86)",
          border: "1px solid rgba(244, 223, 180, 0.34)",
          boxShadow: "0 18px 50px rgba(0,0,0,0.55)",
          opacity: cardIn,
          transform: `translateY(${(1 - cardIn) * 18}px)`,
          maxWidth: 860,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontFamily: FONT_SERIF, fontSize: 30, fontWeight: 800, color: "#fff5dc" }}>{clip.title}</span>
          <Chip tone="cyan" style={{ fontSize: 14, padding: "4px 11px" }}>{clip.styleLabel}</Chip>
          <Chip tone="dark" style={{ fontSize: 14, padding: "4px 11px" }}>{clip.stages} 幕 · {clip.aspect}</Chip>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 20 }}>
          <span style={{ color: GOLD, fontFamily: FONT_SERIF, fontWeight: 700 }}>{step}</span>
          <span style={{ color: "#94a3b8" }}>·</span>
          <span style={{ color: "#cdd7e8", fontFamily: FONT_SANS }}>{detail}</span>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(244, 223, 180, 0.18)",
          opacity: shownFlash * 0.55,
          pointerEvents: "none",
          zIndex: 15,
        }}
      />
    </AbsoluteFill>
  );
};

/* ---------- Story montage scene ---------- */

const StoryScene: React.FC<{ clip: StoryClip; index: number; total: number; trimStart: number; duration: number }> = ({
  clip,
  index,
  total,
  trimStart,
  duration,
}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const durSec = duration / FPS;
  const zoom = interpolate(frame, [0, duration], [1.03, 1.085], clamp);
  const panX = interpolate(frame, [0, duration], index % 2 === 0 ? [-0.6, 0.6] : [0.6, -0.6], clamp);
  const enter = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 24 });
  const exit = interpolate(frame, [duration - 20, duration], [1, 0], clamp);
  const titleIn = spring({ frame: frame - 14, fps: FPS, config: { damping: 200 }, durationInFrames: 30 });
  const beatIdx = Math.min(clip.beats.length - 1, Math.floor(t / (durSec / Math.max(1, clip.beats.length))));
  const beat = clip.beats[Math.max(0, beatIdx)] || clip.logline || "";
  const aspectLabel = clip.aspect === "3:4" ? "3:4 竖版长卷" : clip.aspect === "16:9" ? "16:9 宽银幕" : clip.aspect === "4:3" ? "4:3 古典画框" : "1:1 方框画卷";
  const opLabels = clip.ops.map((o) =>
    o === "zoom_in" ? "推近" : o === "zoom_out" ? "拉远" : o === "rotate180" ? "翻转180" :
    o === "luma_invert" ? "明暗反相" : o === "dual_portal_out" ? "双门拉远" : o === "dual_portal_in" ? "双门推近" :
    o === "inner_circle" ? "内圆" : o === "flip_v" ? "上下镜像" : o === "flip_h" ? "左右镜像" :
    o === "rotate90" ? "旋转90" : o === "color_invert" ? "色彩反相" : o
  );
  return (
    <AbsoluteFill style={{ opacity: enter * exit }}>
      <StarBackdrop dim={0.65} />
      <ChapterTag
        index="02"
        title={`作品画廊 · ${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`}
        sub="AI 造梦工坊生成的真实故事 · 学校集群 GPU 编译成片"
      />
      <ScreenCard
        url={`hezy116.github.io/DreamWarp/web/index.html?story=story_${clip.id}`}
        innerTransform={`translateX(${panX}%) scale(${zoom})`}
      >
        <VideoFill src={clip.clip} trimStartSec={trimStart} durationInFrames={duration} />
      </ScreenCard>
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          bottom: 24,
          zIndex: 32,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 30,
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 22}px)`,
        }}
      >
        <div
          style={{
            padding: "18px 28px",
            borderRadius: 22,
            background: "rgba(7, 9, 16, 0.84)",
            border: "1px solid rgba(244, 223, 180, 0.32)",
            boxShadow: "0 18px 50px rgba(0,0,0,0.55)",
            maxWidth: 1180,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <Chip tone="gold" style={{ fontSize: 15, padding: "4px 12px" }}>
              {clip.styleIcon} {clip.styleLabel}{clip.customStyle ? ` · ${clip.customStyle}` : ""}
            </Chip>
            <Chip tone="cyan" style={{ fontSize: 15, padding: "4px 12px" }}>{clip.stages} 幕 · {aspectLabel}</Chip>
            <Chip tone="dark" style={{ fontSize: 15, padding: "4px 12px" }}>{clip.tone}</Chip>
            <Chip tone="dark" style={{ fontFamily: FONT_MONO, fontSize: 13, padding: "4px 12px" }}>
              {opLabels.length > 9
                ? `${opLabels.slice(0, 3).join(" → ")} → ⋯ → ${opLabels[opLabels.length - 1]}（共 ${opLabels.length} 个算子）`
                : opLabels.join(" → ")}
            </Chip>
          </div>
          <div style={{ fontFamily: FONT_SERIF, fontSize: 38, fontWeight: 800, color: "#fff5dc", letterSpacing: 1 }}>
            {clip.title}
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 21, color: "#d5dfef", marginTop: 8, lineHeight: 1.45 }}>
            {beat}
          </div>
        </div>
        <div
          style={{
            padding: "12px 20px",
            borderRadius: 16,
            background: "rgba(7, 9, 16, 0.8)",
            border: "1px solid rgba(125, 211, 252, 0.35)",
            color: "#cfefff",
            fontFamily: FONT_SANS,
            fontSize: 18,
            fontWeight: 600,
            whiteSpace: "nowrap",
          }}
        >
          ✨ 2.5D 定格展演 · 移动鼠标轻晃视角
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Pipeline ---------- */

const PipelineScene: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const steps = [
    { icon: "✍", title: "一句话故事", sub: "任意开头 / 残片 / 完整故事" },
    { icon: "🧠", title: "AI 实时续梦", sub: "DeepSeek 补全 · 故事圣经" },
    { icon: "🎞", title: "分镜编排", sub: "Prompt · 视错觉算子 · 字幕" },
    { icon: "🎨", title: "像素空间扩散", sub: "DeepFloyd IF · SigLIP 赛马" },
    { icon: "🖼", title: "超分 · 外绘 · 景深", sub: "Swin2SR · SDXL · Depth V2" },
    { icon: "🎬", title: "2.5D 放映厅", sub: "WebGL2 POM · 剧情星图" },
  ];
  const active = Math.min(steps.length - 1, Math.floor(t / 0.95));
  const progress = interpolate(t, [0, steps.length * 0.95], [0, 1], clamp);
  const inA = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 30 });
  return (
    <AbsoluteFill style={{ opacity: inA }}>
      <StarBackdrop dim={0.9} />
      <ChapterTag index="03" title="从一行文字到一部电影" sub="真实 AI 调用 × 学校集群 GPU × 零依赖 WebGL2 放映厅" />
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          top: 400,
          display: "flex",
          alignItems: "stretch",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        {steps.map((s, i) => {
          const on = i === active;
          const done = i < active;
          return (
            <React.Fragment key={i}>
              <div
                style={{
                  flex: 1,
                  padding: "26px 16px 22px",
                  borderRadius: 22,
                  background: on
                    ? "linear-gradient(180deg, rgba(244,223,180,0.18), rgba(20,18,28,0.9))"
                    : "rgba(12, 14, 24, 0.78)",
                  border: `1.5px solid ${on ? "rgba(244,223,180,0.8)" : done ? "rgba(125,211,252,0.4)" : "rgba(148,163,184,0.2)"}`,
                  boxShadow: on ? "0 0 46px rgba(244,223,180,0.28), 0 20px 50px rgba(0,0,0,0.5)" : "0 14px 36px rgba(0,0,0,0.35)",
                  transform: `translateY(${on ? -12 : 0}px) scale(${on ? 1.05 : 1})`,
                  textAlign: "center",
                  opacity: on ? 1 : done ? 0.9 : 0.55,
                }}
              >
                <div style={{ fontSize: 46, marginBottom: 10 }}>{s.icon}</div>
                <div style={{ fontFamily: FONT_SERIF, fontSize: 21, fontWeight: 800, color: on ? "#fff5dc" : "#d7e0ef", whiteSpace: "nowrap" }}>
                  {s.title}
                </div>
                <div style={{ fontFamily: FONT_SANS, fontSize: 15.5, color: "#93a3bb", marginTop: 8, lineHeight: 1.4 }}>
                  {s.sub}
                </div>
              </div>
              {i < steps.length - 1 ? (
                <div style={{ alignSelf: "center", width: 26, height: 2, background: "rgba(148,163,184,0.25)", position: "relative" }}>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: `linear-gradient(90deg, ${GOLD}, ${CYAN})`,
                      width: progress > (i + 1) / steps.length ? "100%" : "0%",
                    }}
                  />
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 130,
          transform: "translateX(-50%)",
          display: "flex",
          gap: 18,
        }}
      >
        <Chip tone="gold">真实 DeepSeek 调用</Chip>
        <Chip tone="cyan">学校 Slurm 集群 GPU 编译</Chip>
        <Chip tone="dark">故事与动画 1:1 同步</Chip>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Outro ---------- */

const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const inA = spring({ frame, fps: FPS, config: { damping: 200 }, durationInFrames: 36 });
  const fadeOut = interpolate(frame, [4.2 * FPS, 5 * FPS], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <StarBackdrop dim={0.9} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20, opacity: inA }}>
        <div
          style={{
            fontFamily: FONT_SERIF,
            fontSize: 104,
            fontWeight: 800,
            letterSpacing: 6,
            background: `linear-gradient(135deg, #fff8e6 0%, ${GOLD} 48%, #c99a52 100%)`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            transform: `scale(${0.94 + 0.06 * inA})`,
          }}
        >
          幻梦空间 DreamWarp
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 30, color: "#dbe4f3", letterSpacing: 1 }}>
          写下开头，让梦境自己长完
        </div>
        <div
          style={{
            marginTop: 16,
            padding: "16px 38px",
            borderRadius: 999,
            background: "rgba(10, 12, 22, 0.85)",
            border: "1px solid rgba(244, 223, 180, 0.5)",
            boxShadow: `0 0 ${40 + Math.sin(t * 3) * 12}px rgba(244, 223, 180, 0.22)`,
            fontFamily: FONT_MONO,
            fontSize: 30,
            color: "#fff3d4",
            letterSpacing: 1,
          }}
        >
          hezy116.github.io/DreamWarp
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 20 }}>
          <Chip tone="gold">✨ AI 造梦工坊</Chip>
          <Chip tone="cyan">🎬 2.5D 交互放映厅</Chip>
          <Chip tone="dark">🗺 剧情星图</Chip>
          <Chip tone="dark">🪄 像素空间视错觉</Chip>
        </div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 16, color: "#7d8ca4", marginTop: 26, letterSpacing: 3 }}>
          CS172 COMPUTER VISION I FINAL PROJECT
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------- global chrome ---------- */

const GlobalChrome: React.FC = () => {
  const frame = useCurrentFrame();
  const total = totalFrames();
  const pct = Math.max(0, Math.min(1, frame / Math.max(1, total - 1)));
  const show = interpolate(frame, [0, 30, total - 30, total], [0, 1, 1, 0], clamp);
  return (
    <>
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          boxShadow: "inset 0 0 180px rgba(0, 0, 0, 0.72)",
          zIndex: 40,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 4,
          background: "rgba(255,255,255,0.06)",
          zIndex: 50,
          opacity: show,
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct * 100}%`,
            background: `linear-gradient(90deg, ${GOLD}, ${CYAN})`,
            boxShadow: "0 0 12px rgba(244, 223, 180, 0.7)",
          }}
        />
      </div>
    </>
  );
};

/* ---------- main composition ---------- */

export const Demo: React.FC = () => {
  const segments = React.useMemo(() => buildSegments(), []);
  return (
    <AbsoluteFill style={{ backgroundColor: "#06070d" }}>
      {segments.map((seg, i) => (
        <Sequence key={i} from={seg.from} durationInFrames={seg.duration}>
          <SegmentView seg={seg} />
        </Sequence>
      ))}
      <GlobalChrome />
    </AbsoluteFill>
  );
};

const SegmentView: React.FC<{ seg: Segment }> = ({ seg }) => {
  switch (seg.kind) {
    case "intro":
      return <IntroScene />;
    case "homeTyping":
      return <HomeTypingScene clip={seg.clip} trimStart={seg.trimStart} duration={seg.duration} />;
    case "homeLoading":
      return <HomeLoadingScene clip={seg.clip} trimStart={seg.trimStart} duration={seg.duration} />;
    case "homeResult":
      return (
        <HomeResultScene
          clip={seg.clip}
          trimStart={seg.trimStart}
          duration={seg.duration}
          resultShown={seg.resultShown}
          scroll1={seg.scroll1}
          scroll2={seg.scroll2}
          compileHover={seg.compileHover}
        />
      );
    case "story":
      return (
        <StoryScene
          clip={seg.clip}
          index={seg.index}
          total={stories.length}
          trimStart={seg.trimStart}
          duration={seg.duration}
        />
      );
    case "pipeline":
      return <PipelineScene />;
    case "outro":
      return <OutroScene />;
    default:
      return null;
  }
};
