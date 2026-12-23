/**
 * DreamWarp Cinema Reel Engine — Exact WebGL-Matched Zoom, Optical Transforms,
 * Subconscious Flashlight + Transform Preview, & Full-Bleed Ambient Dream Backdrop.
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

    // Matches shader.js coreMask = 1.0 - smoothstep(0.24, 0.36, rInner)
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
    // Exact projective camera math matching DreamWarp/web/shader.js u_mode == 1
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
    if (outerImg) {
      ctx.drawImage(outerImg, ox, oy, ow, oh);
    }

    // At u = 0, show 100% pure outerImg (zero floating center sticker!)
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

  function renderFlipV(ctx, W, H, srcImg, dstImg, rawA) {
    const a = easeInOutCubic(rawA);
    const c = Math.cos(a * Math.PI);
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W * 0.5, H * 0.5);
    ctx.scale(1, Math.max(0.03, Math.abs(c)));
    if (c >= 0 && srcImg) {
      ctx.drawImage(srcImg, -W * 0.5, -H * 0.5, W, H);
    } else if (dstImg) {
      ctx.drawImage(dstImg, -W * 0.5, -H * 0.5, W, H);
    }
    ctx.restore();
  }

  function renderLumaInvert(ctx, W, H, srcImg, dstImg, rawA) {
    const a = easeInOutCubic(rawA);
    if (srcImg) ctx.drawImage(srcImg, 0, 0, W, H);
    if (!dstImg || a <= 0.005) return;
    const sweepR = Math.hypot(W, H) * a;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W * 0.15, H * 0.15, sweepR, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = Math.min(1, 0.35 + 0.65 * a);
    ctx.drawImage(dstImg, 0, 0, W, H);
    ctx.restore();

    if (a > 0.03 && a < 0.97) {
      ctx.save();
      ctx.strokeStyle = "rgba(244, 223, 180, 0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W * 0.15, H * 0.15, sweepR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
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

  function renderTransition(ctx, W, H, tr, srcImg, dstImg, alpha) {
    const t = tr.type || "rotate180";
    if (t === "zoom_in") {
      renderZoomPair(ctx, W, H, srcImg, dstImg, tr.scale, tr.center, alpha);
    } else if (t === "zoom_out") {
      renderZoomPair(ctx, W, H, dstImg, srcImg, tr.scale, tr.center, 1 - alpha);
    } else if (t === "rotate180") {
      renderRotate180(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "flip_v") {
      renderFlipV(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "luma_invert") {
      renderLumaInvert(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "quad_swap") {
      renderQuadSwap(ctx, W, H, srcImg, dstImg, alpha);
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
    let hoverScrub = false;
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

      if (autoPlay && !hoverScrub) {
        targetT += dt * (opts.autoSpeed || 0.36);
        if (targetT > maxT + 0.35) targetT = 0;
      }

      const diff = targetT - curT;
      if (Math.abs(diff) > 0.0008) {
        curT += diff * (hoverScrub ? 0.22 : 0.14);
        draw();
      } else if (autoPlay) {
        draw();
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    if (opts.enableHoverScrub) {
      canvas.addEventListener("mousemove", (e) => {
        hoverScrub = true;
        const rect = canvas.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        targetT = frac * maxT;
      });
      canvas.addEventListener("mouseleave", () => {
        hoverScrub = false;
      });
    }

    return {
      setTargetT(t) { targetT = Math.max(0, Math.min(maxT, t)); },
      setAutoPlay(v) { autoPlay = Boolean(v); },
      isAutoPlay() { return autoPlay; },
      getMaxT() { return maxT; },
      destroy() { if (rafId) cancelAnimationFrame(rafId); },
    };
  }

  function createFlashlightStage(opts) {
    const canvas = opts.canvas;
    const ctx = canvas.getContext("2d");
    let imgA = null;
    let imgB = null;
    let curX = 0.5;
    let curY = 0.5;
    let tgtX = 0.5;
    let tgtY = 0.5;
    let hovering = false;
    let t0 = 0;
    let animMode = null; // { op, alpha, dir }

    function loadPair(srcA, srcB) {
      Promise.all([loadImage(srcA), loadImage(srcB)]).then(([a, b]) => {
        imgA = a;
        imgB = b;
      });
    }

    loadPair(opts.imgA, opts.imgB);

    canvas.addEventListener("mousemove", (e) => {
      hovering = true;
      const r = canvas.getBoundingClientRect();
      tgtX = Math.max(0.05, Math.min(0.95, (e.clientX - r.left) / r.width));
      tgtY = Math.max(0.05, Math.min(0.95, (e.clientY - r.top) / r.height));
    });
    canvas.addEventListener("mouseleave", () => {
      hovering = false;
    });

    function frame(ts) {
      if (!t0) t0 = ts;
      const elapsed = (ts - t0) / 1000;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      if (animMode) {
        animMode.alpha += 0.014 * animMode.dir;
        if (animMode.alpha >= 1.15) {
          animMode.alpha = 1.0;
          animMode.dir = -1;
        } else if (animMode.alpha <= -0.1) {
          animMode = null;
        }
      }

      if (animMode) {
        const clampedA = Math.max(0, Math.min(1, animMode.alpha));
        renderTransition(ctx, W, H, { type: animMode.op }, imgA, imgB, clampedA);
      } else {
        if (!hovering) {
          tgtX = 0.5 + 0.22 * Math.cos(elapsed * 0.68);
          tgtY = 0.5 + 0.16 * Math.sin(elapsed * 0.92);
        }
        curX += (tgtX - curX) * 0.14;
        curY += (tgtY - curY) * 0.14;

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
      }
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    return {
      setPair(srcA, srcB) {
        animMode = null;
        loadPair(srcA, srcB);
      },
      playTransform(opType) {
        animMode = { op: opType || "luma_invert", alpha: 0, dir: 1 };
      },
    };
  }

  function createDreamBackdrop(canvas) {
    const ctx = canvas.getContext("2d");
    let W = 0;
    let H = 0;
    let mx = 0.5;
    let my = 0.5;
    let accent = "#d9b578";
    let accent2 = "#f4dfb4";
    let isLight = false;

    const stars = Array.from({ length: 110 }, (_, i) => ({
      x: ((i * 73 + 19) % 1000) / 1000,
      y: ((i * 137 + 41) % 1000) / 1000,
      z: 0.25 + ((i * 29) % 75) / 100,
      r: 0.8 + ((i * 17) % 16) / 10,
      phase: i * 0.61,
      vx: (((i % 7) - 3) * 0.004),
      vy: -0.006 - ((i % 5) * 0.002),
    }));

    function syncThemeColors() {
      const cs = getComputedStyle(document.body);
      accent = (cs.getPropertyValue("--accent") || "#d9b578").trim();
      accent2 = (cs.getPropertyValue("--accent-2") || "#f4dfb4").trim();
      const th = document.body.getAttribute("data-theme") || "";
      isLight = th === "ivory-atelier" || th === "song-scroll" || th === "moma-whitecube";
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth || window.innerWidth;
      H = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", (e) => {
      mx = e.clientX / Math.max(1, window.innerWidth);
      my = e.clientY / Math.max(1, window.innerHeight);
    }, { passive: true });

    resize();
    syncThemeColors();

    let t0 = 0;
    function draw(ts) {
      if (!t0) t0 = ts;
      const t = (ts - t0) / 1000;
      ctx.clearRect(0, 0, W, H);

      // 1. Drifting volumetric dream light beams
      ctx.save();
      ctx.globalAlpha = isLight ? 0.14 : 0.12;
      for (let b = 0; b < 3; b++) {
        const bx = W * (0.28 + b * 0.22 + 0.06 * Math.sin(t * 0.25 + b * 1.7) + (mx - 0.5) * 0.05);
        const g = ctx.createLinearGradient(bx - 120, 0, bx + 160, H);
        g.addColorStop(0, "transparent");
        g.addColorStop(0.35, b % 2 === 0 ? accent : accent2);
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(bx - 90, 0);
        ctx.lineTo(bx + 90, 0);
        ctx.lineTo(bx + 260, H);
        ctx.lineTo(bx - 210, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 2. Subtle rotating astrolabe rings behind title
      const cx = W * 0.5 + (mx - 0.5) * 18;
      const cy = H * 0.48 + (my - 0.5) * 14;
      const baseR = Math.min(W, H) * 0.31;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = isLight ? 0.14 : 0.16;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, t * 0.04, t * 0.04 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.24, -t * 0.03, -t * 0.03 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 3. Multi-depth twinkling stars & floating motes
      stars.forEach((s) => {
        const px = ((s.x + t * s.vx + 10) % 1) * W + (mx - 0.5) * 32 * s.z;
        const py = ((s.y + t * s.vy + 10) % 1) * H + (my - 0.5) * 24 * s.z;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + s.phase));
        ctx.save();
        ctx.globalAlpha = (isLight ? 0.32 : 0.65) * tw * s.z;
        ctx.fillStyle = s.z > 0.65 ? accent2 : accent;
        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      requestAnimationFrame(draw);
    }

    requestAnimationFrame(draw);

    return { syncThemeColors };
  }

  window.DreamCinemaReel = {
    createReelController,
    createFlashlightStage,
    createDreamBackdrop,
  };
})();
