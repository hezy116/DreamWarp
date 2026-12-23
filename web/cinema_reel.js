/**
 * DreamWarp Cinema Reel Engine:
 * - Exact WebGL-matched projective zoom (renderZoomPair)
 * - Per-operator native physics playground (luma_invert, hybrid, concentric_rings, quad_swap)
 * - Dense 2,400+ Ultra-Fine Starfield + 48 Flowing Dream Fireflies (createDreamSkyAndFireflies)
 * Exposes window.DreamCinemaReel.
 */
(function () {
  "use strict";

  const IMG_CACHE = new Map();

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (IMG_CACHE.has(src)) return IMG_CACHE.get(src);
    const p = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
    IMG_CACHE.set(src, p);
    return p;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
    return t * t * (3 - 2 * t);
  }

  function easeInOutCubic(x) {
    const t = Math.max(0, Math.min(1, x));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  const _featherBuf = document.createElement("canvas");
  let _featherCtx = null;

  function drawFeatheredInner(ctx, innerImg, dx, dy, dw, dh, alpha) {
    if (!innerImg || dw <= 2 || dh <= 2 || alpha <= 0.005) return;
    const size = Math.max(64, Math.min(1024, Math.round(Math.max(dw, dh))));
    if (_featherBuf.width !== size || _featherBuf.height !== size) {
      _featherBuf.width = size;
      _featherBuf.height = size;
      _featherCtx = _featherBuf.getContext("2d");
    }
    const fctx = _featherCtx;
    fctx.clearRect(0, 0, size, size);
    fctx.globalCompositeOperation = "source-over";
    fctx.drawImage(innerImg, 0, 0, size, size);

    fctx.globalCompositeOperation = "destination-in";
    const g = fctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.24, size * 0.5, size * 0.5, size * 0.36);
    g.addColorStop(0.0, "rgba(255,255,255,1)");
    g.addColorStop(1.0, "rgba(255,255,255,0)");
    fctx.fillStyle = g;
    fctx.fillRect(0, 0, size, size);
    fctx.globalCompositeOperation = "source-over";

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(_featherBuf, dx, dy, dw, dh);
    ctx.restore();
  }

  function renderZoomPair(ctx, W, H, outerImg, innerImg, scale, center, u) {
    const sc = Math.max(1.0001, Number(scale || 2.8));
    const a = Math.max(0, Math.min(1, u));
    const curZoom = Math.pow(sc, a);
    const wCam = (1 - 1 / curZoom) / Math.max(1 - 1 / sc, 1e-4);
    const cx0 = center && center[0] !== undefined ? center[0] : 0.5;
    const cy0 = center && center[1] !== undefined ? center[1] : 0.5;
    const camX = 0.5 + (cx0 - 0.5) * wCam;
    const camY = 0.5 + (cy0 - 0.5) * wCam;

    const ow = W * curZoom;
    const oh = H * curZoom;
    const ox = W * 0.5 - camX * ow;
    const oy = H * 0.5 - camY * oh;

    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    if (outerImg) ctx.drawImage(outerImg, ox, oy, ow, oh);

    if (innerImg && a > 0.08) {
      const iw = ow / sc;
      const ih = oh / sc;
      const ix = ox + cx0 * ow - iw * 0.5;
      const iy = oy + cy0 * oh - ih * 0.5;
      const coreReveal = smoothstep(0.12, 0.72, a);
      const fullLock = smoothstep(0.86, 1.0, a);

      if (coreReveal > 0.005) {
        drawFeatheredInner(ctx, innerImg, ix, iy, iw, ih, coreReveal * (1 - fullLock));
      }
      if (fullLock > 0.005) {
        ctx.save();
        ctx.globalAlpha = fullLock;
        ctx.drawImage(innerImg, ix, iy, iw, ih);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function renderRotate180(ctx, W, H, srcImg, dstImg, rawA) {
    const a = easeInOutCubic(rawA);
    const angle = a * Math.PI;
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    if (srcImg && a < 0.98) {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate(angle);
      ctx.globalAlpha = 1 - Math.pow(a, 1.5);
      ctx.drawImage(srcImg, -W * 0.5, -H * 0.5, W, H);
      ctx.restore();
    }
    if (dstImg && a > 0.02) {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate(angle - Math.PI);
      ctx.globalAlpha = Math.pow(a, 0.85);
      ctx.drawImage(dstImg, -W * 0.5, -H * 0.5, W, H);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderQuadSwap(ctx, W, H, srcImg, dstImg, rawA) {
    const a = easeInOutCubic(rawA);
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    const hw = W * 0.5;
    const hh = H * 0.5;
    const pairs = [
      [0, 0, 1, 1],
      [1, 0, 0, 1],
      [0, 1, 1, 0],
      [1, 1, 0, 0],
    ];
    if (srcImg && a < 0.95) {
      ctx.save();
      ctx.globalAlpha = 1 - Math.pow(a, 1.8);
      pairs.forEach(([sx, sy, tx, ty]) => {
        const dx = (sx + (tx - sx) * a) * hw;
        const dy = (sy + (ty - sy) * a) * hh;
        ctx.drawImage(
          srcImg,
          sx * srcImg.width * 0.5,
          sy * srcImg.height * 0.5,
          srcImg.width * 0.5,
          srcImg.height * 0.5,
          dx,
          dy,
          hw,
          hh
        );
      });
      ctx.restore();
    }
    if (dstImg && a > 0.18) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (a - 0.18) / 0.65);
      ctx.drawImage(dstImg, 0, 0, W, H);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderHybridDefocus(ctx, W, H, img, rawA) {
    if (!img) return;
    const a = Math.max(0, Math.min(1, rawA));
    const scale = 1.0 - 0.22 * a;
    const blurPx = a * 16.0;
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    ctx.filter = blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : "none";
    const dw = W * scale;
    const dh = H * scale;
    ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
    ctx.filter = "none";
    ctx.restore();
  }

  function renderConcentricRings(ctx, W, H, img, rawA) {
    if (!img) return;
    const a = easeInOutCubic(rawA);
    const cx = W * 0.5;
    const cy = H * 0.5;
    const R1 = W * 0.27;
    const R2 = W * 0.46;

    ctx.save();
    ctx.drawImage(img, 0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R2, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-a * Math.PI * 0.5);
    ctx.drawImage(img, -cx, -cy, W, H);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R1, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(a * Math.PI);
    ctx.drawImage(img, -cx, -cy, W, H);
    ctx.restore();

    const seamAlpha = 0.22 + 0.55 * Math.sin(a * Math.PI);
    ctx.strokeStyle = `rgba(244, 223, 180, ${seamAlpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function renderTransition(ctx, W, H, tr, srcImg, dstImg, alpha) {
    const t = tr.type || "rotate180";
    if (t === "zoom_in") {
      renderZoomPair(ctx, W, H, srcImg, dstImg, tr.scale, tr.center, alpha);
    } else if (t === "zoom_out") {
      renderZoomPair(ctx, W, H, dstImg, srcImg, tr.scale, tr.center, 1 - alpha);
    } else if (t === "rotate180") {
      renderRotate180(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "quad_swap") {
      renderQuadSwap(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "hybrid") {
      renderHybridDefocus(ctx, W, H, srcImg, alpha);
    } else if (t === "concentric_rings") {
      renderConcentricRings(ctx, W, H, srcImg, alpha);
    } else {
      if (srcImg) ctx.drawImage(srcImg, 0, 0, W, H);
      if (dstImg && alpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = easeInOutCubic(alpha);
        ctx.drawImage(dstImg, 0, 0, W, H);
        ctx.restore();
      }
    }
  }

  function createReelController(opts) {
    const canvas = opts.canvas;
    const ctx = canvas.getContext("2d");
    const stages = opts.stages || [];
    const transitions = opts.transitions || [];
    const maxT = Math.max(1, transitions.length);
    const images = new Array(stages.length).fill(null);

    let curT = 0;
    let targetT = 0;
    let autoPlay = Boolean(opts.autoPlay);
    let rafId = null;
    let lastTs = 0;
    let lastReportedT = -1;

    Promise.all(stages.map((s) => loadImage(s.img))).then((loaded) => {
      loaded.forEach((im, i) => { images[i] = im; });
      draw();
    });

    function draw() {
      const W = canvas.width;
      const H = canvas.height;
      const clamped = Math.max(0, Math.min(maxT, curT));
      const idx = Math.min(maxT - 1, Math.floor(clamped));
      const alpha = clamped - idx;
      const tr = transitions[idx] || { type: "rotate180" };
      renderTransition(ctx, W, H, tr, images[idx], images[idx + 1], alpha);

      if (typeof opts.onUpdate === "function" && Math.abs(clamped - lastReportedT) > 0.002) {
        lastReportedT = clamped;
        const activeStageIdx = Math.min(stages.length - 1, Math.round(clamped));
        opts.onUpdate(clamped, activeStageIdx, idx, alpha);
      }
    }

    function tick(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (autoPlay) {
        targetT += dt * (opts.autoSpeed || 0.34);
        if (targetT > maxT + 0.35) targetT = 0;
      }

      const diff = targetT - curT;
      if (Math.abs(diff) > 0.0008) {
        curT += diff * 0.14;
        draw();
      } else if (autoPlay) {
        draw();
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return {
      setTargetT(t) { targetT = Math.max(0, Math.min(maxT, t)); },
      setAutoPlay(v) { autoPlay = Boolean(v); },
      isAutoPlay() { return autoPlay; },
      destroy() { if (rafId) cancelAnimationFrame(rafId); },
    };
  }

  function createOperatorPlayground(opts) {
    const canvas = opts.canvas;
    const ctx = canvas.getContext("2d");
    let mode = opts.mode || "luma_invert";
    let imgA = null;
    let imgB = null;
    let curX = 0.5;
    let curY = 0.5;
    let tgtX = 0.5;
    let tgtY = 0.5;
    let hovering = false;
    let demoAnim = null;
    let t0 = 0;

    function setOperator(cfg) {
      mode = cfg.mode || "luma_invert";
      demoAnim = null;
      Promise.all([loadImage(cfg.imgA), loadImage(cfg.imgB || null)]).then(([a, b]) => {
        imgA = a;
        imgB = b;
      });
    }

    setOperator({ mode, imgA: opts.imgA, imgB: opts.imgB });

    canvas.addEventListener("mousemove", (e) => {
      hovering = true;
      const r = canvas.getBoundingClientRect();
      tgtX = Math.max(0.02, Math.min(0.98, (e.clientX - r.left) / r.width));
      tgtY = Math.max(0.02, Math.min(0.98, (e.clientY - r.top) / r.height));
    });
    canvas.addEventListener("mouseleave", () => {
      hovering = false;
    });
    canvas.addEventListener("click", () => {
      demoAnim = { alpha: 0, dir: 1 };
    });

    function frame(ts) {
      if (!t0) t0 = ts;
      const elapsed = (ts - t0) / 1000;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      if (demoAnim) {
        demoAnim.alpha += 0.014 * demoAnim.dir;
        if (demoAnim.alpha >= 1.18) {
          demoAnim.alpha = 1.0;
          demoAnim.dir = -1;
        } else if (demoAnim.alpha <= -0.08) {
          demoAnim = null;
        }
      }

      if (!hovering) {
        if (mode === "luma_invert") {
          tgtX = 0.5 + 0.22 * Math.cos(elapsed * 0.68);
          tgtY = 0.5 + 0.16 * Math.sin(elapsed * 0.92);
        } else {
          const wave = 0.5 - 0.5 * Math.cos(elapsed * 0.9);
          tgtX = wave;
          tgtY = wave;
        }
      }
      curX += (tgtX - curX) * 0.14;
      curY += (tgtY - curY) * 0.14;

      const prog = demoAnim ? Math.max(0, Math.min(1, demoAnim.alpha)) : (mode === "hybrid" ? curY : curX);

      if (mode === "luma_invert" && !demoAnim) {
        if (imgA) ctx.drawImage(imgA, 0, 0, W, H);
        if (imgB) {
          const px = curX * W;
          const py = curY * H;
          const rad = Math.min(W, H) * (hovering ? 0.28 : 0.22);

          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(imgB, 0, 0, W, H);
          const rim = ctx.createRadialGradient(px, py, rad * 0.65, px, py, rad);
          rim.addColorStop(0.0, "rgba(0,0,0,0)");
          rim.addColorStop(1.0, "rgba(10,9,12,0.52)");
          ctx.fillStyle = rim;
          ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
          ctx.restore();

          ctx.save();
          ctx.strokeStyle = "rgba(244, 223, 180, 0.78)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = "rgba(217, 181, 120, 0.34)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(px, py, rad + 10 + 3 * Math.sin(elapsed * 3.0), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (mode === "hybrid") {
        renderHybridDefocus(ctx, W, H, imgA, prog);
      } else if (mode === "concentric_rings") {
        renderConcentricRings(ctx, W, H, imgA, prog);
      } else if (mode === "quad_swap") {
        renderQuadSwap(ctx, W, H, imgA, imgB, prog);
      } else {
        renderTransition(ctx, W, H, { type: mode }, imgA, imgB, prog);
      }

      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    return {
      setOperator,
      triggerDemo() { demoAnim = { alpha: 0, dir: 1 }; },
    };
  }

  const THEME_CANVAS_PALETTES = {
    "obsidian-louvre": { isLight: false, starCols: ["#f8f5ec", "#f4dfb4", "#d9b578"], starAlpha: 0.84, starScale: 1.45, ffA: "#fde68a", ffAGlow: "rgba(253,224,130,0.28)", ffB: "#a7f3d0", ffBGlow: "rgba(110,231,183,0.24)" },
    "velvet-cinema":   { isLight: false, starCols: ["#fff2e6", "#f7d9a8", "#e5988b"], starAlpha: 0.85, starScale: 1.45, ffA: "#fcd34d", ffAGlow: "rgba(252,211,77,0.28)", ffB: "#fda4af", ffBGlow: "rgba(253,164,175,0.25)" },
    "celestial-atlas": { isLight: false, starCols: ["#eef6ff", "#9ed8ff", "#f3d796"], starAlpha: 0.88, starScale: 1.45, ffA: "#7dd3fc", ffAGlow: "rgba(125,211,252,0.30)", ffB: "#fde68a", ffBGlow: "rgba(253,230,138,0.26)" },
    "pastel-pavilion": { isLight: false, starCols: ["#fff7f2", "#f8c3b4", "#98dfd6"], starAlpha: 0.84, starScale: 1.45, ffA: "#fbcfe8", ffAGlow: "rgba(251,207,232,0.28)", ffB: "#99f6e4", ffBGlow: "rgba(153,246,228,0.26)" },
    "emerald-salon":   { isLight: false, starCols: ["#effaf4", "#8ff0c8", "#e7cf8e"], starAlpha: 0.85, starScale: 1.45, ffA: "#6ee7b7", ffAGlow: "rgba(110,231,183,0.28)", ffB: "#fde68a", ffBGlow: "rgba(253,230,138,0.25)" },
    "ivory-atelier":   { isLight: true,  starCols: ["#4a3520", "#9a5b25", "#b87333"], starAlpha: 0.74, starScale: 1.75, ffA: "#c26d1f", ffAGlow: "rgba(194,109,31,0.34)", ffB: "#1d7a6e", ffBGlow: "rgba(29,122,110,0.30)" },
    "song-scroll":     { isLight: true,  starCols: ["#1f2924", "#a63426", "#1f5c4e"], starAlpha: 0.74, starScale: 1.75, ffA: "#b83b2a", ffAGlow: "rgba(184,59,42,0.32)", ffB: "#1e6f5c", ffBGlow: "rgba(30,111,92,0.30)" },
    "moma-whitecube":  { isLight: true,  starCols: ["#18181b", "#4338ca", "#be185d"], starAlpha: 0.70, starScale: 1.75, ffA: "#4f46e5", ffAGlow: "rgba(79,70,229,0.32)", ffB: "#db2777", ffBGlow: "rgba(219,39,119,0.28)" },
  };

  function getThemeCanvasPalette() {
    const th = document.body.getAttribute("data-theme") || "obsidian-louvre";
    return THEME_CANVAS_PALETTES[th] || THEME_CANVAS_PALETTES["obsidian-louvre"];
  }

  /**
   * Minimalist 2,500 ultra-fine pinpoint starfield slowly orbiting the planet center (bgCanvas) +
   * 48 flowing luminous dream fireflies with bokeh glow & trails (fgCanvas).
   */
  function createDreamSkyAndFireflies(bgCanvas, fgCanvas, getOrbitCenterFn) {
    const bgCtx = bgCanvas.getContext("2d");
    const fgCtx = fgCanvas.getContext("2d");
    let W = 0;
    let H = 0;
    let mx = 0.5;
    let my = 0.5;
    let curMx = 0.5;
    let curMy = 0.5;
    let pal = getThemeCanvasPalette();

    function syncThemeColors() {
      pal = getThemeCanvasPalette();
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = bgCanvas.clientWidth || window.innerWidth;
      H = bgCanvas.clientHeight || window.innerHeight;
      [bgCanvas, fgCanvas].forEach((c) => {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      });
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", (e) => {
      mx = e.clientX / Math.max(1, window.innerWidth);
      my = e.clientY / Math.max(1, window.innerHeight);
    }, { passive: true });
    resize();
    syncThemeColors();

    function hash(n) {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return x - Math.floor(x);
    }

    // 2,500 ultra-fine pinpoint stars in polar coordinates orbiting the planet center
    const stars = Array.from({ length: 2500 }, (_, i) => {
      const isInnerSwirl = i < 1450;
      const depth = 0.15 + hash(i * 5 + 4) * 0.85;
      const distNorm = isInnerSwirl
        ? 0.11 + Math.pow(hash(i * 3 + 1), 0.82) * 0.84
        : 0.18 + Math.pow(hash(i * 3 + 1), 0.72) * 1.27;
      const omega = isInnerSwirl
        ? -(0.014 + 0.038 * (1 - distNorm))
        : -(0.008 + 0.014 * depth);
      return {
        distNorm,
        angle0: hash(i * 3 + 2) * Math.PI * 2,
        omega,
        ellipY: isInnerSwirl ? 0.93 : 0.96,
        depth,
        r: 0.35 + hash(i * 7 + 5) * 0.82,
        phase: hash(i * 11 + 6) * Math.PI * 2,
        speed: 0.6 + hash(i * 13 + 7) * 1.4,
        tint: i % 5 === 0 ? 1 : (i % 7 === 0 ? 2 : 0),
      };
    });

    // 48 flowing dream fireflies with smooth organic wave currents & light trails
    const fireflies = Array.from({ length: 48 }, (_, i) => ({
      x: hash(i * 17 + 100),
      y: hash(i * 19 + 200),
      vx: 0.018 + hash(i * 23 + 300) * 0.022,
      ampY: 0.03 + hash(i * 29 + 400) * 0.05,
      freq: 0.7 + hash(i * 31 + 500) * 0.9,
      phase: hash(i * 37 + 600) * Math.PI * 2,
      r: 1.8 + hash(i * 41 + 700) * 2.2,
      mint: i % 3 === 0,
      trail: [],
    }));

    let t0 = 0;
    function draw(ts) {
      if (!t0) t0 = ts;
      const t = (ts - t0) / 1000;
      curMx += (mx - curMx) * 0.06;
      curMy += (my - curMy) * 0.06;

      const ocRaw = typeof getOrbitCenterFn === "function" ? getOrbitCenterFn() : null;
      const oc = ocRaw && Number.isFinite(ocRaw.x) && Number.isFinite(ocRaw.y)
        ? ocRaw
        : { x: W * 0.72, y: H * 0.50 };
      const maxDim = Math.max(W, H);

      // --- 1. Background Ultra-Fine Orbiting Starfield ---
      bgCtx.clearRect(0, 0, W, H);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const ang = s.angle0 + t * s.omega;
        const rad = s.distNorm * maxDim;
        const px = oc.x + Math.cos(ang) * rad + (curMx - 0.5) * -26 * s.depth;
        const py = oc.y + Math.sin(ang) * rad * s.ellipY + (curMy - 0.5) * -20 * s.depth;
        if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * s.speed + s.phase));
        bgCtx.globalAlpha = pal.starAlpha * tw * (0.42 + 0.58 * s.depth);
        bgCtx.fillStyle = pal.starCols[s.tint];
        const sz = s.r * pal.starScale;
        bgCtx.fillRect(px, py, sz, sz);
      }
      bgCtx.globalAlpha = 1;

      // --- 2. Foreground Flowing Luminous Fireflies ---
      fgCtx.clearRect(0, 0, W, H);
      fireflies.forEach((f) => {
        const rawX = (f.x + t * f.vx) % 1.08 - 0.04;
        const rawY = f.y + Math.sin(t * f.freq + f.phase) * f.ampY;
        let px = rawX * W;
        let py = ((rawY + 1) % 1) * H;

        const dx = px - curMx * W;
        const dy = py - curMy * H;
        const d = Math.hypot(dx, dy);
        if (d < 180 && d > 1) {
          const push = (1 - d / 180) * 28;
          px += (dx / d) * push;
          py += (dy / d) * push;
        }

        if (f.trail.length > 0 && Math.abs(px - f.trail[0].x) > W * 0.5) {
          f.trail.length = 0;
        }
        f.trail.unshift({ x: px, y: py });
        if (f.trail.length > 7) f.trail.pop();

        const pulse = 0.45 + 0.55 * Math.sin(t * 2.2 + f.phase);
        const coreCol = f.mint ? pal.ffB : pal.ffA;
        const glowCol = f.mint ? pal.ffBGlow : pal.ffAGlow;

        for (let k = f.trail.length - 1; k >= 1; k--) {
          const tp = f.trail[k];
          fgCtx.globalAlpha = (1 - k / f.trail.length) * (pal.isLight ? 0.42 : 0.34) * pulse;
          fgCtx.fillStyle = coreCol;
          fgCtx.beginPath();
          fgCtx.arc(tp.x, tp.y, f.r * (1 - k * 0.11), 0, Math.PI * 2);
          fgCtx.fill();
        }

        const grad = fgCtx.createRadialGradient(px, py, 0, px, py, f.r * 5.2);
        grad.addColorStop(0, coreCol);
        grad.addColorStop(0.30, glowCol);
        grad.addColorStop(1, "transparent");
        fgCtx.globalAlpha = (pal.isLight ? 0.82 : 0.92) * pulse;
        fgCtx.fillStyle = grad;
        fgCtx.beginPath();
        fgCtx.arc(px, py, f.r * 5.2, 0, Math.PI * 2);
        fgCtx.fill();
      });
      fgCtx.globalAlpha = 1;

      requestAnimationFrame(draw);
    }

    requestAnimationFrame(draw);
    return { syncThemeColors };
  }

  /**
   * Luminous colored-particle planet sculpture with hover-sweep 3D vortex morphing
   * across multiple semantic DreamWarp worlds (B612 <-> Monument Valley / Star Well / Lantern Ship).
   */
  function createMorphingParticlePlanet(opts) {
    const canvas = opts.canvas;
    const ctx = canvas.getContext("2d");
    const states = opts.states || [];
    const N = 3600;
    const MORPH_SEQ = [0, 1, 0, 2, 0, 3];
    const SAMPLE_SZ = 160;

    let pal = getThemeCanvasPalette();
    function syncThemeColors() {
      pal = getThemeCanvasPalette();
    }
    syncThemeColors();

    function hash(n) {
      const x = Math.sin(n * 91.3458 + 147.921) * 47453.5453;
      return x - Math.floor(x);
    }

    function rgbToHueBucket(r, g, b) {
      const rn = r / 255, gn = g / 255, bn = b / 255;
      const mx = Math.max(rn, gn, bn), mn = Math.min(rn, gn, bn);
      const d = mx - mn;
      const l = (mx + mn) * 0.5;
      if (d < 0.08) return 12 + Math.min(3, Math.floor(l * 4));
      let h = 0;
      if (mx === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      else if (mx === gn) h = ((bn - rn) / d + 2) / 6;
      else h = ((rn - gn) / d + 4) / 6;
      return Math.min(11, Math.floor(h * 12));
    }

    const _sampleCanvas = document.createElement("canvas");
    _sampleCanvas.width = SAMPLE_SZ;
    _sampleCanvas.height = SAMPLE_SZ;
    const _sampleCtx = _sampleCanvas.getContext("2d", { willReadFrequently: true });

    function sampleStateParticles(img, stCfg, stIdx) {
      if (!img) return null;
      _sampleCtx.clearRect(0, 0, SAMPLE_SZ, SAMPLE_SZ);
      _sampleCtx.drawImage(img, 0, 0, SAMPLE_SZ, SAMPLE_SZ);
      const data = _sampleCtx.getImageData(0, 0, SAMPLE_SZ, SAMPLE_SZ).data;

      const raw = [];
      const isAlphaMask = stCfg.mask === "alpha";
      let minX = SAMPLE_SZ, maxX = 0, minY = SAMPLE_SZ, maxY = 0;

      if (isAlphaMask) {
        for (let y = 0; y < SAMPLE_SZ; y++) {
          for (let x = 0; x < SAMPLE_SZ; x++) {
            const a = data[(y * SAMPLE_SZ + x) * 4 + 3];
            if (a > 75) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
      }
      const boxCx = isAlphaMask && maxX > minX ? (minX + maxX) * 0.5 : SAMPLE_SZ * 0.5;
      const boxCy = isAlphaMask && maxY > minY ? (minY + maxY) * 0.5 : SAMPLE_SZ * 0.5;
      const boxSpan = isAlphaMask && maxX > minX
        ? Math.max(maxX - minX, maxY - minY, 32)
        : SAMPLE_SZ;

      for (let y = 0; y < SAMPLE_SZ; y++) {
        for (let x = 0; x < SAMPLE_SZ; x++) {
          const idx = (y * SAMPLE_SZ + x) * 4;
          let r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const a = data[idx + 3];
          let nx, ny;

          if (isAlphaMask) {
            if (a <= 75) continue;
            nx = (x - boxCx) / boxSpan;
            ny = (y - boxCy) / boxSpan;
            // Boost vivid details (rose, golden scarf, glass rim) so colored stardust reads crisply
            const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
            if (maxC - minC > 24 || maxC > 180) {
              r = Math.min(255, Math.round(r * 1.1 + 10));
              g = Math.min(255, Math.round(g * 1.08 + 8));
              b = Math.min(255, Math.round(b * 1.08 + 8));
            }
          } else {
            nx = (x / SAMPLE_SZ) - 0.5;
            ny = (y / SAMPLE_SZ) - 0.5;
            const dist = Math.hypot(nx, ny);
            if (dist > 0.45) continue;
            if (dist > 0.38) {
              const keepProb = 1 - (dist - 0.38) / 0.07;
              if (hash(x * 131 + y * 977 + stIdx * 37) > keepProb) continue;
            }
          }

          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          raw.push({
            x: nx * (stCfg.scale || 0.9),
            y: ny * (stCfg.scale || 0.9),
            r, g, b, lum,
          });
        }
      }

      if (raw.length === 0) return null;

      // For circle-masked scenes, add ~180 delicate orbiting ring stardust particles
      const ringCount = isAlphaMask ? 0 : 180;
      const mainCount = N - ringCount;
      const out = [];

      // Deterministic even subsampling / padding to exact count N
      for (let i = 0; i < mainCount; i++) {
        const srcIdx = Math.floor((i * raw.length) / mainCount) % raw.length;
        const p = raw[srcIdx];
        const jx = (hash(i * 7 + stIdx * 13) - 0.5) * 0.005;
        const jy = (hash(i * 11 + stIdx * 17) - 0.5) * 0.005;
        const px = p.x + jx;
        const py = p.y + jy;
        const angle = Math.atan2(py, px);
        const dist = Math.hypot(px, py);
        out.push({
          x: px,
          y: py,
          r: p.r,
          g: p.g,
          b: p.b,
          lum: p.lum,
          angle,
          dist,
          hueBucket: rgbToHueBucket(p.r, p.g, p.b),
          size: (0.95 + p.lum * 1.15 + hash(i * 19) * 0.55),
          seed: hash(i * 23 + 3),
          glow: p.lum > 0.62 && (i % 7 === 0),
        });
      }

      for (let k = 0; k < ringCount; k++) {
        const ang = (k / ringCount) * Math.PI * 2 + hash(k * 29) * 0.1;
        const rad = 0.46 + hash(k * 31) * 0.04;
        const rx = Math.cos(ang) * rad;
        const ry = Math.sin(ang) * rad * 0.42;
        const cosTilt = Math.cos(-0.26), sinTilt = Math.sin(-0.26);
        const tx = rx * cosTilt - ry * sinTilt;
        const ty = rx * sinTilt + ry * cosTilt;
        const sample = raw[Math.floor(hash(k * 41) * raw.length)];
        out.push({
          x: tx,
          y: ty,
          r: Math.min(255, Math.round(sample.r * 0.6 + 100)),
          g: Math.min(255, Math.round(sample.g * 0.6 + 92)),
          b: Math.min(255, Math.round(sample.b * 0.6 + 75)),
          lum: 0.78,
          angle: Math.atan2(ty, tx),
          dist: Math.hypot(tx, ty),
          hueBucket: 15,
          size: 1.15 + hash(k * 43) * 0.75,
          seed: hash(k * 47),
          glow: k % 4 === 0,
        });
      }

      // Sort by (hueBucket, angle) so matching colors travel in cohesive swirling ribbons
      out.sort((a, b) => (a.hueBucket - b.hueBucket) || (a.angle - b.angle));
      return out;
    }

    const stateClouds = new Array(states.length).fill(null);
    let seqPos = 0;
    const initState = Math.max(0, Math.min(states.length - 1, opts.initialStateIndex || 0));
    if (initState > 0) {
      const found = MORPH_SEQ.indexOf(initState);
      if (found >= 0) seqPos = found;
    }

    const freezeMorphAlpha = typeof opts.freezeMorphAlpha === "number" && !Number.isNaN(opts.freezeMorphAlpha)
      ? Math.max(0.02, Math.min(0.98, opts.freezeMorphAlpha))
      : null;

    let fromIdx = freezeMorphAlpha !== null ? 0 : initState;
    let toIdx = initState;
    let morphStartMs = 0;
    let isMorphing = false;
    let swirlDir = 1;
    let lastTriggerMs = 0;
    let insideOrb = false;
    let hoverTiltX = 0;
    let hoverTiltY = 0;
    let curTiltX = 0;
    let curTiltY = 0;

    function notifyState(idx) {
      if (typeof opts.onStateChange === "function" && states[idx]) {
        opts.onStateChange(states[idx], idx);
      }
    }

    Promise.all(states.map((st, idx) => loadImage(st.img).then((im) => sampleStateParticles(im, st, idx))))
      .then((clouds) => {
        clouds.forEach((c, i) => { stateClouds[i] = c; });
        notifyState(toIdx);
      });

    function morphNext() {
      const now = performance.now();
      if (isMorphing) return;
      if (now - lastTriggerMs < 1800) return;
      const nextSeqPos = (seqPos + 1) % MORPH_SEQ.length;
      const nextIdx = MORPH_SEQ[nextSeqPos];
      if (!stateClouds[nextIdx] || !stateClouds[toIdx]) return;

      lastTriggerMs = now;
      seqPos = nextSeqPos;
      fromIdx = toIdx;
      toIdx = nextIdx;
      swirlDir *= -1;
      morphStartMs = now;
      isMorphing = true;
      notifyState(toIdx);
    }

    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const rad = Math.min(rect.width, rect.height);
      hoverTiltY = Math.max(-0.5, Math.min(0.5, dx / Math.max(1, rect.width))) * 0.32;
      hoverTiltX = Math.max(-0.5, Math.min(0.5, dy / Math.max(1, rect.height))) * -0.26;

      const dist = Math.hypot(dx, dy);
      const nowInside = dist < rad * 0.44;
      if (nowInside && !insideOrb) {
        morphNext();
      }
      insideOrb = nowInside;
    }, { passive: true });

    canvas.addEventListener("mouseleave", () => {
      insideOrb = false;
      hoverTiltX = 0;
      hoverTiltY = 0;
    }, { passive: true });

    canvas.addEventListener("click", () => {
      lastTriggerMs = 0;
      morphNext();
    });

    function getCenterInViewport() {
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
    }

    let t0 = 0;
    function draw(ts) {
      if (!t0) t0 = ts;
      const t = (ts - t0) / 1000;
      curTiltX += (hoverTiltX - curTiltX) * 0.08;
      curTiltY += (hoverTiltY - curTiltY) * 0.08;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 520;
      const cssH = canvas.clientHeight || 520;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const fromCloud = stateClouds[fromIdx];
      const toCloud = stateClouds[toIdx] || fromCloud;
      if (!toCloud) {
        requestAnimationFrame(draw);
        return;
      }

      let rawProg = 1;
      if (freezeMorphAlpha !== null) {
        rawProg = freezeMorphAlpha;
      } else if (isMorphing) {
        rawProg = (ts - morphStartMs) / 1650;
        if (rawProg >= 1) {
          rawProg = 1;
          isMorphing = false;
          fromIdx = toIdx;
        }
      }

      const cx = cssW * 0.5;
      const cy = cssH * 0.5 + Math.sin(t * 1.15) * 6;
      const scalePx = Math.min(cssW, cssH) * 0.94;
      const cosTY = Math.cos(curTiltY + Math.sin(t * 0.55) * 0.04);
      const sinTY = Math.sin(curTiltY + Math.sin(t * 0.55) * 0.04);
      const cosTX = Math.cos(curTiltX);
      const sinTX = Math.sin(curTiltX);

      const isLight = pal.isLight;
      ctx.save();
      ctx.globalCompositeOperation = isLight ? "source-over" : "lighter";

      const activeFrom = fromCloud || toCloud;

      for (let i = 0; i < N; i++) {
        const a = activeFrom[i];
        const b = toCloud[i];

        let nx, ny, z, r, g, bl, sz, streak = 0;
        if (rawProg >= 0.999) {
          const breathe = 1 + 0.008 * Math.sin(t * 1.8 + b.seed * 6.28);
          nx = b.x * breathe + Math.cos(t * 1.3 + b.seed * 12) * 0.0022;
          ny = b.y * breathe + Math.sin(t * 1.1 + b.seed * 9) * 0.0022;
          z = 0;
          r = b.r; g = b.g; bl = b.b;
          sz = b.size;
        } else {
          const stagger = (0.5 + 0.5 * Math.sin(a.angle * 2 + a.seed * 6.28)) * 0.22;
          const localU = Math.max(0, Math.min(1, (rawProg - stagger) / 0.78));
          const u = easeInOutCubic(localU);
          const arc = Math.sin(u * Math.PI);

          const lx = a.x + (b.x - a.x) * u;
          const ly = a.y + (b.y - a.y) * u;
          const twist = arc * (1.85 + 1.3 * (a.dist + b.dist) * 0.5) * swirlDir;
          const cosTw = Math.cos(twist), sinTw = Math.sin(twist);
          const radialBoost = 1 + arc * (0.28 + 0.22 * a.seed);

          nx = (lx * cosTw - ly * sinTw) * radialBoost;
          ny = (lx * sinTw + ly * cosTw) * radialBoost;
          z = arc * (0.45 * Math.sin(a.angle + a.seed * 6.28));

          r = a.r + (b.r - a.r) * u;
          g = a.g + (b.g - a.g) * u;
          bl = a.b + (b.b - a.b) * u;
          sz = (a.size + (b.size - a.size) * u) * (1 + arc * 0.45);
          streak = arc;
        }

        // Gentle 3D cursor tilt projection
        const rx = nx * cosTY - z * sinTY;
        const rz = nx * sinTY + z * cosTY;
        const ry = ny * cosTX - rz * sinTX;
        const rz2 = ny * sinTX + rz * cosTX;
        const persp = 1 / Math.max(0.55, 1 - rz2 * 0.34);

        const px = cx + rx * scalePx * persp;
        const py = cy + ry * scalePx * persp;
        const finalR = sz * persp * (cssW / 520);

        const twinkle = 0.78 + 0.22 * Math.sin(t * (2.0 + b.seed * 2.5) + b.seed * 20);
        let rr, gg, bb;
        if (isLight) {
          const avg = (r + g + bl) / 3;
          const sat = 1.38;
          const lumScale = 0.62;
          rr = Math.min(215, Math.max(12, Math.round((avg + (r - avg) * sat) * lumScale)));
          gg = Math.min(215, Math.max(12, Math.round((avg + (g - avg) * sat) * lumScale)));
          bb = Math.min(215, Math.max(12, Math.round((avg + (bl - avg) * sat) * lumScale)));
        } else {
          rr = Math.min(255, Math.max(0, Math.round(r)));
          gg = Math.min(255, Math.max(0, Math.round(g)));
          bb = Math.min(255, Math.max(0, Math.round(bl)));
        }

        if (b.glow && !isLight && streak < 0.05) {
          ctx.fillStyle = `rgba(${rr},${gg},${bb},${(0.18 * twinkle).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(px, py, finalR * 3.1, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${rr},${gg},${bb},${((isLight ? 0.94 : 0.88) * twinkle).toFixed(2)})`;
        const boxMul = isLight ? 1.55 : 1.35;
        ctx.fillRect(px - finalR * 0.65, py - finalR * 0.65, finalR * boxMul, finalR * boxMul);

        if (streak > 0.05) {
          const sx = px - (ny * swirlDir) * streak * 10;
          const sy = py + (nx * swirlDir) * streak * 10;
          ctx.strokeStyle = `rgba(${rr},${gg},${bb},${(0.32 * streak).toFixed(2)})`;
          ctx.lineWidth = Math.max(0.8, finalR * 0.8);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
      }

      ctx.restore();
      requestAnimationFrame(draw);
    }

    requestAnimationFrame(draw);

    return {
      morphNext,
      syncThemeColors,
      getCenterInViewport,
    };
  }

  window.DreamCinemaReel = {
    createReelController,
    createOperatorPlayground,
    createDreamSkyAndFireflies,
    createMorphingParticlePlanet,
  };
})();
