/**
 * DreamWarp Cinema Reel Engine — 60fps Multi-Act Continuous Spatial & Optical Renderer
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

  function easeInOutCubic(x) {
    const t = Math.max(0, Math.min(1, x));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // Offscreen feather buffer for seamless zoom_in / zoom_out center insertion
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
    const g = fctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.30, size * 0.5, size * 0.5, size * 0.50);
    g.addColorStop(0.0, "rgba(255,255,255,1)");
    g.addColorStop(0.72, "rgba(255,255,255,0.92)");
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
    // u = 0 -> outer view; u = 1 -> inner view fills canvas
    const cx = (center && center[0] !== undefined ? center[0] : 0.5) * W;
    const cy = (center && center[1] !== undefined ? center[1] : 0.5) * H;
    const sc = Math.max(1.5, Number(scale || 2.8));
    const zoom = Math.pow(sc, u);

    if (outerImg) {
      const ow = W * zoom;
      const oh = H * zoom;
      const ox = cx - cx * zoom + (W * 0.5 - cx) * u;
      const oy = cy - cy * zoom + (H * 0.5 - cy) * u;
      ctx.save();
      ctx.drawImage(outerImg, ox, oy, ow, oh);
      ctx.restore();
    }

    if (innerImg) {
      const innerScale = zoom / sc;
      const iw = W * innerScale;
      const ih = H * innerScale;
      const ix = cx * (1 - u) + (W * 0.5) * u - iw * 0.5;
      const iy = cy * (1 - u) + (H * 0.5) * u - ih * 0.5;
      const maskAlpha = Math.min(1, 0.72 + 0.28 * u);
      if (u > 0.94) {
        ctx.save();
        ctx.globalAlpha = (u - 0.94) / 0.06;
        ctx.drawImage(innerImg, ix, iy, iw, ih);
        ctx.restore();
      }
      drawFeatheredInner(ctx, innerImg, ix, iy, iw, ih, maskAlpha);
    }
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
    // Moonlight radial/diagonal sweep with subtle luminescence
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
    // 4 quadrants: 0:(0,0), 1:(1,0), 2:(0,1), 3:(1,1) -> swap diagonally (0<->3, 1<->2)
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
        ctx.drawImage(srcImg, sx * srcImg.width * 0.5, sy * srcImg.height * 0.5, srcImg.width * 0.5, srcImg.height * 0.5, dx, dy, hw, hh);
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
      // Smooth cross-zoom fallback for dual_portal / others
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
        targetT += dt * (opts.autoSpeed || 0.42);
        if (targetT > maxT + 0.35) targetT = 0;
      }

      const diff = targetT - curT;
      if (Math.abs(diff) > 0.0008) {
        curT += diff * (hoverScrub ? 0.22 : 0.12);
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
      setTargetT(t) {
        targetT = Math.max(0, Math.min(maxT, t));
      },
      setAutoPlay(v) {
        autoPlay = Boolean(v);
      },
      isAutoPlay() {
        return autoPlay;
      },
      getMaxT() {
        return maxT;
      },
      destroy() {
        if (rafId) cancelAnimationFrame(rafId);
      },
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
      if (!hovering) {
        tgtX = 0.5 + 0.22 * Math.cos(elapsed * 0.7);
        tgtY = 0.5 + 0.16 * Math.sin(elapsed * 0.95);
      }
      curX += (tgtX - curX) * 0.14;
      curY += (tgtY - curY) * 0.14;

      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (imgA) ctx.drawImage(imgA, 0, 0, W, H);

      if (imgB) {
        const px = curX * W;
        const py = curY * H;
        const rad = Math.min(W, H) * (hovering ? 0.27 : 0.22);

        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(imgB, 0, 0, W, H);

        // Soft rim feather inside the spotlight
        const rim = ctx.createRadialGradient(px, py, rad * 0.65, px, py, rad);
        rim.addColorStop(0.0, "rgba(0,0,0,0)");
        rim.addColorStop(1.0, "rgba(10,9,12,0.55)");
        ctx.fillStyle = rim;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
        ctx.restore();

        // Concentric shimmering gold lens rings
        ctx.save();
        ctx.strokeStyle = "rgba(244, 223, 180, 0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(217, 181, 120, 0.32)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, rad + 10 + 3 * Math.sin(elapsed * 3.0), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    return {
      setPair(srcA, srcB) {
        loadPair(srcA, srcB);
      },
    };
  }

  window.DreamCinemaReel = {
    createReelController,
    createFlashlightStage,
  };
})();
