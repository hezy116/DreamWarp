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

  /**
   * Minimalist 2,400+ ultra-fine pinpoint starfield (bgCanvas) +
   * 48 flowing luminous dream fireflies with bokeh glow & trails (fgCanvas).
   */
  function createDreamSkyAndFireflies(bgCanvas, fgCanvas) {
    const bgCtx = bgCanvas.getContext("2d");
    const fgCtx = fgCanvas.getContext("2d");
    let W = 0;
    let H = 0;
    let mx = 0.5;
    let my = 0.5;
    let curMx = 0.5;
    let curMy = 0.5;
    let accent = "#d9b578";
    let accent2 = "#f4dfb4";
    let isLight = false;

    function syncThemeColors() {
      const cs = getComputedStyle(document.body);
      accent = (cs.getPropertyValue("--accent") || "#d9b578").trim();
      accent2 = (cs.getPropertyValue("--accent-2") || "#f4dfb4").trim();
      const th = document.body.getAttribute("data-theme") || "";
      isLight = th === "ivory-atelier" || th === "song-scroll" || th === "moma-whitecube";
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

    // 2,400+ ultra-fine pinpoint stars (diagonal Milky Way band + uniform deep sky)
    function hash(n) {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return x - Math.floor(x);
    }

    const stars = Array.from({ length: 2400 }, (_, i) => {
      const inBand = i < 1100;
      let x = hash(i * 3 + 1);
      let y;
      if (inBand) {
        const bandCenter = 0.78 - x * 0.58;
        const offset = (hash(i * 3 + 2) + hash(i * 3 + 3) - 1.0) * 0.24;
        y = Math.max(0.01, Math.min(0.99, bandCenter + offset));
      } else {
        y = hash(i * 3 + 2);
      }
      const depth = 0.15 + hash(i * 5 + 4) * 0.85;
      return {
        x,
        y,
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

      // --- 1. Background Ultra-Fine Starfield ---
      bgCtx.clearRect(0, 0, W, H);
      stars.forEach((s) => {
        const px = ((s.x + (curMx - 0.5) * -0.035 * s.depth + 1) % 1) * W;
        const py = ((s.y + (curMy - 0.5) * -0.025 * s.depth + 1) % 1) * H;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * s.speed + s.phase));
        const baseA = isLight ? 0.34 : 0.78;
        bgCtx.globalAlpha = baseA * tw * (0.4 + 0.6 * s.depth);
        if (s.tint === 1) bgCtx.fillStyle = accent2;
        else if (s.tint === 2) bgCtx.fillStyle = accent;
        else bgCtx.fillStyle = isLight ? "#3a3128" : "#f8f5ec";
        bgCtx.fillRect(px, py, s.r * 1.4, s.r * 1.4);
      });
      bgCtx.globalAlpha = 1;

      // --- 2. Foreground Flowing Luminous Fireflies ---
      fgCtx.clearRect(0, 0, W, H);
      fireflies.forEach((f) => {
        const rawX = (f.x + t * f.vx) % 1.08 - 0.04;
        const rawY = f.y + Math.sin(t * f.freq + f.phase) * f.ampY;
        let px = rawX * W;
        let py = ((rawY + 1) % 1) * H;

        // Gentle cursor swirl interaction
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
        const coreCol = f.mint ? "#a7f3d0" : "#fde68a";
        const glowCol = f.mint ? "rgba(110, 231, 183, 0.24)" : "rgba(253, 224, 130, 0.28)";

        // Delicate fading trail
        for (let k = f.trail.length - 1; k >= 1; k--) {
          const tp = f.trail[k];
          fgCtx.globalAlpha = (1 - k / f.trail.length) * 0.34 * pulse;
          fgCtx.fillStyle = coreCol;
          fgCtx.beginPath();
          fgCtx.arc(tp.x, tp.y, f.r * (1 - k * 0.11), 0, Math.PI * 2);
          fgCtx.fill();
        }

        // Soft radial bokeh halo
        const grad = fgCtx.createRadialGradient(px, py, 0, px, py, f.r * 5.2);
        grad.addColorStop(0, coreCol);
        grad.addColorStop(0.28, glowCol);
        grad.addColorStop(1, "transparent");
        fgCtx.globalAlpha = (isLight ? 0.55 : 0.92) * pulse;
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

  window.DreamCinemaReel = {
    createReelController,
    createOperatorPlayground,
    createDreamSkyAndFireflies,
  };
})();
