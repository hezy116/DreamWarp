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

  // Drives an rAF loop only while its canvas is on screen and the tab is visible,
  // so off-screen sections (operator playground, 2.5D stage, scrolled-away hero, hidden
  // story map) stop consuming CPU/GPU entirely.
  function createVisibilityLoop(el, step) {
    let rafId = null;
    let running = false;
    let inView = true;
    let tabVisible = document.visibilityState !== "hidden";
    function onFrame(ts) {
      rafId = null;
      if (!running || !inView || !tabVisible) return;
      step(ts);
      if (running && inView && tabVisible) rafId = requestAnimationFrame(onFrame);
    }
    function sync() {
      const shouldRun = running && inView && tabVisible;
      if (shouldRun && rafId === null) {
        rafId = requestAnimationFrame(onFrame);
      } else if (!shouldRun && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
    if (el && typeof IntersectionObserver === "function") {
      const io = new IntersectionObserver((entries) => {
        for (const en of entries) inView = en.isIntersecting;
        sync();
      }, { rootMargin: "100px 0px" });
      io.observe(el);
    }
    document.addEventListener("visibilitychange", () => {
      tabVisible = document.visibilityState !== "hidden";
      sync();
    });
    return {
      start() { running = true; sync(); },
      stop() { running = false; sync(); },
      isActive() { return running && inView && tabVisible; },
      isInView() { return inView; },
    };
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
    if (rawA <= 0.001 && srcImg) {
      ctx.drawImage(srcImg, 0, 0, W, H);
      return;
    }
    if (rawA >= 0.999 && dstImg) {
      ctx.drawImage(dstImg, 0, 0, W, H);
      return;
    }
    const a = easeInOutCubic(Math.max(0, Math.min(1, rawA)));
    const angle = a * Math.PI;
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    if (srcImg) {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate(angle);
      ctx.globalAlpha = 1.0;
      ctx.drawImage(srcImg, -W * 0.5, -H * 0.5, W, H);
      ctx.restore();
    }
    if (dstImg && a > 0.01) {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate(angle - Math.PI);
      ctx.globalAlpha = a;
      ctx.drawImage(dstImg, -W * 0.5, -H * 0.5, W, H);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderQuadSwap(ctx, W, H, srcImg, dstImg, rawA) {
    if (rawA <= 0.001 && srcImg) {
      ctx.drawImage(srcImg, 0, 0, W, H);
      return;
    }
    if (rawA >= 0.999 && dstImg) {
      ctx.drawImage(dstImg, 0, 0, W, H);
      return;
    }

    const moveProg = Math.max(0, Math.min(1, rawA / 0.94));
    const a = easeInOutCubic(moveProg);
    const lockAlpha = rawA > 0.94 ? easeInOutCubic(Math.min(1, (rawA - 0.94) / 0.06)) : 0;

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

    if (srcImg && lockAlpha < 0.99) {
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
    }

    if (dstImg && lockAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = lockAlpha;
      ctx.drawImage(dstImg, 0, 0, W, H);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderRgbCycle(ctx, W, H, srcImg, dstImg, rawA) {
    const a = easeInOutCubic(Math.max(0, Math.min(1, rawA)));
    ctx.save();
    ctx.fillStyle = "#08070a";
    ctx.fillRect(0, 0, W, H);
    if (srcImg) {
      ctx.globalAlpha = 1.0;
      ctx.filter = `hue-rotate(${(a * 120).toFixed(1)}deg) saturate(${(1 + 0.12 * Math.sin(a * Math.PI)).toFixed(2)})`;
      ctx.drawImage(srcImg, 0, 0, W, H);
      ctx.filter = "none";
    }
    if (dstImg && a > 0.04) {
      ctx.globalAlpha = Math.pow(a, 0.9);
      ctx.drawImage(dstImg, 0, 0, W, H);
    }
    if (a > 0.04 && a < 0.96) {
      const sheenX = a * W;
      const g = ctx.createLinearGradient(sheenX - 70, 0, sheenX + 70, 0);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, `rgba(244,223,180,${(0.22 * Math.sin(a * Math.PI)).toFixed(2)})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function renderInnerCircle(ctx, W, H, img, rawA, dstImg) {
    if (!img) return;
    if (rawA <= 0.002) {
      ctx.drawImage(img, 0, 0, W, H);
      return;
    }
    if (rawA >= 0.998 && dstImg) {
      ctx.drawImage(dstImg, 0, 0, W, H);
      return;
    }

    const a = easeInOutCubic(Math.max(0, Math.min(1, rawA)));
    const cx = W * 0.5;
    const cy = H * 0.5;
    const R = W * 0.42;

    ctx.save();
    ctx.drawImage(img, 0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(a * Math.PI);
    ctx.drawImage(img, -cx, -cy, W, H);
    ctx.restore();

    if (dstImg && rawA > 0.94) {
      ctx.save();
      ctx.globalAlpha = easeInOutCubic(Math.min(1, (rawA - 0.94) / 0.06));
      ctx.drawImage(dstImg, 0, 0, W, H);
      ctx.restore();
    }

    const moving = Math.sin(a * Math.PI);
    if (moving > 0.03) {
      ctx.strokeStyle = `rgba(244, 223, 180, ${(0.72 * moving).toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      const theta = a * Math.PI;
      const hx = cx + Math.cos(theta) * R;
      const hy = cy + Math.sin(theta) * R;
      ctx.globalAlpha = moving;
      ctx.beginPath();
      ctx.arc(hx, hy, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#ffe082";
      ctx.fill();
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
    } else if (t === "rgb_cycle") {
      renderRgbCycle(ctx, W, H, srcImg, dstImg, alpha);
    } else if (t === "inner_circle") {
      renderInnerCircle(ctx, W, H, srcImg, alpha);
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

    const pausePoints = Array.isArray(opts.pausePoints) ? opts.pausePoints : [];
    const loopFadeSec = typeof opts.loopFadeSec === "number" ? opts.loopFadeSec : 0.65;
    let curT = 0;
    let targetT = 0;
    let autoPlay = Boolean(opts.autoPlay);
    let lastTs = 0;
    let lastReportedT = -1;
    let activePause = null; // { t, remaining, total, isEnd }
    let triggeredPauses = new Set();
    let loopFadeAlpha = 0;
    let fadeDir = 0; // 1 fading out, -1 fading in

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

      if (loopFadeAlpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(8, 7, 10, ${Math.min(0.95, loopFadeAlpha).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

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
        if (fadeDir === 1) {
          loopFadeAlpha += dt / Math.max(0.2, loopFadeSec);
          if (loopFadeAlpha >= 1.0) {
            loopFadeAlpha = 1.0;
            curT = 0;
            targetT = 0;
            triggeredPauses.clear();
            activePause = null;
            fadeDir = -1;
          }
        } else if (fadeDir === -1) {
          loopFadeAlpha -= dt / Math.max(0.2, loopFadeSec);
          if (loopFadeAlpha <= 0) {
            loopFadeAlpha = 0;
            fadeDir = 0;
          }
        } else if (activePause) {
          activePause.remaining -= dt;
          if (typeof opts.onPauseState === "function") {
            opts.onPauseState({ ...activePause });
          }
          if (activePause.remaining <= 0) {
            const wasEnd = activePause.isEnd;
            activePause = null;
            if (typeof opts.onPauseState === "function") opts.onPauseState(null);
            if (wasEnd) fadeDir = 1;
          }
        } else {
          const prevT = targetT;
          targetT += dt * (opts.autoSpeed || 0.34);
          for (const pt of pausePoints) {
            if (!triggeredPauses.has(pt.t) && prevT < pt.t && targetT >= pt.t) {
              targetT = pt.t;
              curT = pt.t;
              triggeredPauses.add(pt.t);
              activePause = { t: pt.t, remaining: pt.hold, total: pt.hold, isEnd: pt.t >= maxT - 0.01 };
              if (typeof opts.onPauseState === "function") {
                opts.onPauseState({ ...activePause });
              }
              break;
            }
          }
          if (!activePause && targetT >= maxT) {
            targetT = maxT;
            curT = maxT;
            activePause = { t: maxT, remaining: 3.5, total: 3.5, isEnd: true };
            if (typeof opts.onPauseState === "function") {
              opts.onPauseState({ ...activePause });
            }
          }
        }
      }

      const diff = targetT - curT;
      if (Math.abs(diff) > 0.0008) {
        curT += diff * 0.14;
        draw();
      } else if (fadeDir !== 0 || loopFadeAlpha > 0.005) {
        draw();
      }
    }

    const loop = createVisibilityLoop(canvas, tick);
    loop.start();

    return {
      setTargetT(t) {
        activePause = null;
        fadeDir = 0;
        loopFadeAlpha = 0;
        triggeredPauses.clear();
        if (typeof opts.onPauseState === "function") opts.onPauseState(null);
        targetT = Math.max(0, Math.min(maxT, t));
      },
      setAutoPlay(v) {
        autoPlay = Boolean(v);
        if (!autoPlay) {
          activePause = null;
          if (typeof opts.onPauseState === "function") opts.onPauseState(null);
        }
      },
      isAutoPlay() { return autoPlay; },
      destroy() { loop.stop(); },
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
    let lastTs = 0;
    let idlePhase = 1.0;

    function setOperator(cfg) {
      mode = cfg.mode || "luma_invert";
      demoAnim = null;
      idlePhase = 1.0;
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
      demoAnim = { t: 0 };
    });

    function frame(ts) {
      if (!t0) t0 = ts;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const elapsed = (ts - t0) / 1000;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      let demoProg = null;
      if (demoAnim) {
        demoAnim.t += dt;
        const t = demoAnim.t;
        if (t < 1.7) {
          demoProg = t / 1.7;
        } else if (t < 5.3) {
          demoProg = 1.0;
        } else if (t < 7.0) {
          demoProg = 1.0 - (t - 5.3) / 1.7;
        } else {
          demoAnim = null;
          idlePhase = 0;
        }
      }

      if (!hovering && !demoAnim) {
        if (mode === "luma_invert") {
          tgtX = 0.5 + 0.22 * Math.cos(elapsed * 0.68);
          tgtY = 0.5 + 0.16 * Math.sin(elapsed * 0.92);
        } else {
          const CYCLE = 8.6;
          idlePhase = (idlePhase + dt) % CYCLE;
          let wave = 0;
          if (idlePhase < 1.8) {
            wave = 0;
          } else if (idlePhase < 3.5) {
            wave = (idlePhase - 1.8) / 1.7;
          } else if (idlePhase < 6.9) {
            wave = 1.0;
          } else {
            wave = 1.0 - (idlePhase - 6.9) / 1.7;
          }
          tgtX = wave;
          tgtY = wave;
        }
      }

      if (!hovering && !demoAnim && mode !== "luma_invert") {
        curX = tgtX;
        curY = tgtY;
      } else {
        curX += (tgtX - curX) * 0.18;
        curY += (tgtY - curY) * 0.18;
        if (hovering) {
          if (curX < 0.005) curX = 0;
          else if (curX > 0.995) curX = 1;
          if (curY < 0.005) curY = 0;
          else if (curY > 0.995) curY = 1;
        }
      }

      const prog = demoProg !== null ? Math.max(0, Math.min(1, demoProg)) : (mode === "hybrid" ? curY : curX);

      if (mode === "luma_invert" && demoProg === null) {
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
      } else if (mode === "inner_circle") {
        renderInnerCircle(ctx, W, H, imgA, prog, imgB);
      } else if (mode === "rgb_cycle") {
        renderRgbCycle(ctx, W, H, imgA, imgB, prog);
      } else if (mode === "quad_swap") {
        renderQuadSwap(ctx, W, H, imgA, imgB, prog);
      } else {
        renderTransition(ctx, W, H, { type: mode }, imgA, imgB, prog);
      }

    }

    const loop = createVisibilityLoop(canvas, frame);
    loop.start();

    return {
      setOperator,
      triggerDemo() { demoAnim = { t: 0 }; },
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
  function createDreamSkyAndFireflies(bgCanvas, fgCanvas, getOrbitCenterFn, opts) {
    const options = opts || {};
    const resScale = typeof options.scale === "number" ? options.scale : 1;
    const minFrameMs = typeof options.minFrameMs === "number" ? options.minFrameMs : 30;
    const bgCtx = bgCanvas.getContext("2d");
    const fgCtx = fgCanvas.getContext("2d");
    let W = 0;
    let H = 0;
    let mx = 0.5;
    let my = 0.5;
    let curMx = 0.5;
    let curMy = 0.5;
    let pal = getThemeCanvasPalette();

    // Soft glows are pre-rendered into tiny sprites once per theme instead of building
    // dozens of radial gradients on every frame; stars are batched into 16 alpha levels
    // per tint so 2,500 stars render with <50 fill() calls instead of 2,500 style swaps.
    const STAR_LEVELS = 16;
    const STAR_COUNT = 2500;
    const BUCKET_COUNT = 3 * STAR_LEVELS;
    let glowSpriteWarm = null;
    let glowSpriteMint = null;
    let coreSpriteWarm = null;
    let coreSpriteMint = null;
    let starFillStyles = [];
    const starBuckets = Array.from({ length: BUCKET_COUNT }, () => new Float32Array(STAR_COUNT * 3));
    const starCounts = new Int32Array(BUCKET_COUNT);

    function makeSprite(size, coreCol, glowCol) {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d");
      const r = size * 0.5;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, coreCol);
      if (glowCol) {
        grad.addColorStop(0.30, glowCol);
        grad.addColorStop(1, "rgba(0,0,0,0)");
      } else {
        grad.addColorStop(0.5, coreCol);
        grad.addColorStop(1, "rgba(0,0,0,0)");
      }
      g.fillStyle = grad;
      g.beginPath();
      g.arc(r, r, r, 0, Math.PI * 2);
      g.fill();
      return c;
    }

    function hexToRgb(hex) {
      const h = String(hex || "#ffffff").replace("#", "");
      const full = h.length === 3 ? h.split("").map((ch) => ch + ch).join("") : h.padEnd(6, "0");
      const n = parseInt(full, 16) || 0xffffff;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function syncThemeColors() {
      pal = getThemeCanvasPalette();
      glowSpriteWarm = makeSprite(64, pal.ffA, pal.ffAGlow);
      glowSpriteMint = makeSprite(64, pal.ffB, pal.ffBGlow);
      coreSpriteWarm = makeSprite(32, pal.ffA, null);
      coreSpriteMint = makeSprite(32, pal.ffB, null);
      starFillStyles = [];
      for (let tint = 0; tint < 3; tint++) {
        const [r, g, b] = hexToRgb(pal.starCols[tint]);
        for (let lv = 0; lv < STAR_LEVELS; lv++) {
          const a = ((lv + 0.5) / STAR_LEVELS).toFixed(3);
          starFillStyles.push(`rgba(${r},${g},${b},${a})`);
        }
      }
    }

    function resize() {
      // Soft star/glow layers do not need retina density: two full-screen translucent
      // canvases at DPR 2 were the main compositor bottleneck on integrated GPUs
      // (gallery measured 33 fps at DPR 2 -> 56 fps when capped to 1x). Callers can pass
      // a lower `scale` (player uses 0.75x) to leave headroom for the POM shader.
      const dpr = Math.min(window.devicePixelRatio || 1, 1) * resScale;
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
    const stars = Array.from({ length: STAR_COUNT }, (_, i) => {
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
    let lastDrawTs = -1e9;
    function draw(ts) {
      // Ambient star/firefly layer: ~20-30 fps is visually indistinguishable for slow glows
      // and halves 2D raster + full-screen compositing cost while the WebGL stage animates.
      if (ts - lastDrawTs < minFrameMs) return;
      lastDrawTs = ts;
      if (!t0) t0 = ts;
      const t = (ts - t0) / 1000;
      curMx += (mx - curMx) * 0.06;
      curMy += (my - curMy) * 0.06;

      const ocRaw = typeof getOrbitCenterFn === "function" ? getOrbitCenterFn() : null;
      const oc = ocRaw && Number.isFinite(ocRaw.x) && Number.isFinite(ocRaw.y)
        ? ocRaw
        : { x: W * 0.72, y: H * 0.50 };
      const maxDim = Math.max(W, H);

      // --- 1. Background Ultra-Fine Orbiting Starfield (batched rects per tint+alpha bucket) ---
      bgCtx.clearRect(0, 0, W, H);
      starCounts.fill(0);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const ang = s.angle0 + t * s.omega;
        const rad = s.distNorm * maxDim;
        const px = oc.x + Math.cos(ang) * rad + (curMx - 0.5) * -26 * s.depth;
        const py = oc.y + Math.sin(ang) * rad * s.ellipY + (curMy - 0.5) * -20 * s.depth;
        if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * s.speed + s.phase));
        const alpha = pal.starAlpha * tw * (0.42 + 0.58 * s.depth);
        const lv = Math.min(STAR_LEVELS - 1, (alpha * STAR_LEVELS) | 0);
        const bi = s.tint * STAR_LEVELS + lv;
        const arr = starBuckets[bi];
        const p = starCounts[bi] * 3;
        starCounts[bi]++;
        const sz = s.r * pal.starScale;
        arr[p] = px;
        arr[p + 1] = py;
        arr[p + 2] = sz;
      }
      for (let bi = 0; bi < BUCKET_COUNT; bi++) {
        const count = starCounts[bi];
        if (!count) continue;
        const arr = starBuckets[bi];
        bgCtx.fillStyle = starFillStyles[bi];
        bgCtx.beginPath();
        for (let k = 0; k < count; k++) {
          const p = k * 3;
          bgCtx.rect(arr[p], arr[p + 1], arr[p + 2], arr[p + 2]);
        }
        bgCtx.fill();
      }

      // --- 2. Foreground Flowing Luminous Fireflies (pre-rendered sprites) ---
      fgCtx.clearRect(0, 0, W, H);
      for (let fi = 0; fi < fireflies.length; fi++) {
        const f = fireflies[fi];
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
        const coreSprite = f.mint ? coreSpriteMint : coreSpriteWarm;
        const glowSprite = f.mint ? glowSpriteMint : glowSpriteWarm;

        for (let k = f.trail.length - 1; k >= 1; k--) {
          const tp = f.trail[k];
          const tr = f.r * (1 - k * 0.11);
          fgCtx.globalAlpha = (1 - k / f.trail.length) * (pal.isLight ? 0.42 : 0.34) * pulse;
          fgCtx.drawImage(coreSprite, tp.x - tr, tp.y - tr, tr * 2, tr * 2);
        }

        const R = f.r * 5.2;
        fgCtx.globalAlpha = (pal.isLight ? 0.82 : 0.92) * pulse;
        fgCtx.drawImage(glowSprite, px - R, py - R, R * 2, R * 2);
      }
      fgCtx.globalAlpha = 1;
    }

    const loop = createVisibilityLoop(bgCanvas, draw);
    loop.start();
    return { syncThemeColors };
  }

  /**
   * High-density 22,500-particle WebGL2 luminous stardust planet sculpture with hover-sweep
   * 3D vortex morphing across multiple semantic DreamWarp worlds (B612 <-> Monument Valley / Star Well / Ship).
   */
  function createMorphingParticlePlanet(opts) {
    const canvas = opts.canvas;
    const states = opts.states || [];
    const N = 36000;
    const MORPH_SEQ = [0];
    for (let i = 1; i < states.length; i++) {
      MORPH_SEQ.push(i, 0);
    }
    const SAMPLE_SZ = 360;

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
      const isAlphaMask = stCfg.mask === "alpha";
      const sc = stCfg.scale || 0.9;

      if (isAlphaMask) {
        _sampleCtx.drawImage(img, 0, 0, SAMPLE_SZ, SAMPLE_SZ);
        const probe = _sampleCtx.getImageData(0, 0, SAMPLE_SZ, SAMPLE_SZ).data;
        let minX = SAMPLE_SZ, maxX = 0, minY = SAMPLE_SZ, maxY = 0;
        for (let y = 0; y < SAMPLE_SZ; y++) {
          for (let x = 0; x < SAMPLE_SZ; x++) {
            if (probe[(y * SAMPLE_SZ + x) * 4 + 3] > 65) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX > minX && maxY > minY) {
          const bw = maxX - minX + 1, bh = maxY - minY + 1;
          const span = Math.max(bw, bh);
          const dstSize = SAMPLE_SZ * sc;
          const dw = (bw / span) * dstSize;
          const dh = (bh / span) * dstSize;
          const srcScaleX = img.width / SAMPLE_SZ;
          const srcScaleY = img.height / SAMPLE_SZ;
          _sampleCtx.clearRect(0, 0, SAMPLE_SZ, SAMPLE_SZ);
          _sampleCtx.drawImage(
            img,
            minX * srcScaleX, minY * srcScaleY, bw * srcScaleX, bh * srcScaleY,
            (SAMPLE_SZ - dw) * 0.5, (SAMPLE_SZ - dh) * 0.5, dw, dh
          );
        }
      } else {
        const pad = SAMPLE_SZ * ((1 - sc) * 0.5);
        _sampleCtx.drawImage(img, pad, pad, SAMPLE_SZ * sc, SAMPLE_SZ * sc);
      }

      const data = _sampleCtx.getImageData(0, 0, SAMPLE_SZ, SAMPLE_SZ).data;
      const stateCanvas = document.createElement("canvas");
      stateCanvas.width = SAMPLE_SZ;
      stateCanvas.height = SAMPLE_SZ;
      stateCanvas.getContext("2d").drawImage(_sampleCanvas, 0, 0);

      const raw = [];
      for (let y = 0; y < SAMPLE_SZ; y++) {
        for (let x = 0; x < SAMPLE_SZ; x++) {
          const idx = (y * SAMPLE_SZ + x) * 4;
          let r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const a = data[idx + 3];
          const nx = (x / SAMPLE_SZ) - 0.5;
          const ny = (y / SAMPLE_SZ) - 0.5;

          if (isAlphaMask) {
            if (a <= 115) continue;
            const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
            if (a < 210 && maxC < 52) continue;
            if (maxC - minC > 24 || maxC > 180) {
              r = Math.min(255, Math.round(r * 1.1 + 10));
              g = Math.min(255, Math.round(g * 1.08 + 8));
              b = Math.min(255, Math.round(b * 1.08 + 8));
            }
          } else {
            const dist = Math.hypot(nx, ny);
            const rMax = 0.455 * sc;
            const rSoft = 0.39 * sc;
            if (dist > rMax) continue;
            if (dist > rSoft) {
              const keepProb = 1 - (dist - rSoft) / Math.max(0.01, rMax - rSoft);
              if (hash(x * 131 + y * 977 + stIdx * 37) > keepProb) continue;
            }
          }

          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          raw.push({ x: nx, y: ny, r, g, b, lum });
        }
      }

      if (raw.length === 0) return null;

      const ringCount = isAlphaMask ? 0 : 2000;
      const mainCount = N - ringCount;
      const out = [];

      for (let i = 0; i < mainCount; i++) {
        const srcIdx = Math.floor((i * raw.length) / mainCount) % raw.length;
        const p = raw[srcIdx];
        const jx = (hash(i * 7 + stIdx * 13) - 0.5) * 0.0024;
        const jy = (hash(i * 11 + stIdx * 17) - 0.5) * 0.0024;
        const px = p.x + jx;
        const py = p.y + jy;
        out.push({
          x: px,
          y: py,
          r: p.r / 255,
          g: p.g / 255,
          b: p.b / 255,
          lum: p.lum,
          angle: Math.atan2(py, px),
          dist: Math.hypot(px, py),
          hueBucket: rgbToHueBucket(p.r, p.g, p.b),
          size: 0.90 + p.lum * 0.55 + hash(i * 19) * 0.30,
          seed: hash(i * 23 + 3),
        });
      }

      for (let k = 0; k < ringCount; k++) {
        const ang = (k / ringCount) * Math.PI * 2 + hash(k * 29) * 0.08;
        const rad = 0.455 + hash(k * 31) * 0.042;
        const rx = Math.cos(ang) * rad;
        const ry = Math.sin(ang) * rad * 0.42;
        const cosTilt = Math.cos(-0.26), sinTilt = Math.sin(-0.26);
        const tx = rx * cosTilt - ry * sinTilt;
        const ty = rx * sinTilt + ry * cosTilt;
        const sample = raw[Math.floor(hash(k * 41) * raw.length)];
        out.push({
          x: tx,
          y: ty,
          r: Math.min(1, (sample.r * 0.6 + 100) / 255),
          g: Math.min(1, (sample.g * 0.6 + 92) / 255),
          b: Math.min(1, (sample.b * 0.6 + 75) / 255),
          lum: 0.78,
          angle: Math.atan2(ty, tx),
          dist: Math.hypot(tx, ty),
          hueBucket: 15,
          size: 0.85 + hash(k * 43) * 0.45,
          seed: hash(k * 47),
        });
      }

      out.sort((a, b) => (a.hueBucket - b.hueBucket) || (a.angle - b.angle));

      const posArr = new Float32Array(N * 2);
      const colArr = new Float32Array(N * 3);
      const metaArr = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) {
        const p = out[i];
        posArr[i * 2] = p.x;
        posArr[i * 2 + 1] = p.y;
        colArr[i * 3] = p.r;
        colArr[i * 3 + 1] = p.g;
        colArr[i * 3 + 2] = p.b;
        metaArr[i * 4] = p.size;
        metaArr[i * 4 + 1] = p.seed;
        metaArr[i * 4 + 2] = p.angle;
        metaArr[i * 4 + 3] = p.dist;
      }
      return { out, posArr, colArr, metaArr, stateCanvas, isCircle: !isAlphaMask, scale: sc };
    }

    // WebGL2 gl.POINTS (36,000 fine stardust) + synchronized 3D translucent underlay quad
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, preserveDrawingBuffer: false, premultipliedAlpha: true, powerPreference: "high-performance" });
    let glProg = null;
    let glLocs = null;
    let quadProg = null;
    let quadLocs = null;
    let quadVbo = null;
    let quadVao = null;
    let particleVao = null;
    const glBufs = new Array(states.length).fill(null);

    if (gl) {
      const qVsSrc = `#version 300 es
        precision highp float;
        in vec2 a_qpos;
        uniform float u_tiltX;
        uniform float u_tiltY;
        uniform float u_bobY;
        out vec2 v_uv;
        void main() {
          v_uv = a_qpos + vec2(0.5);
          float cTY = cos(u_tiltY);
          float sTY = sin(u_tiltY);
          float cTX = cos(u_tiltX);
          float sTX = sin(u_tiltX);
          float rx = a_qpos.x * cTY;
          float rz = a_qpos.x * sTY;
          float ry = a_qpos.y * cTX - rz * sTX;
          float rz2 = a_qpos.y * sTX + rz * cTX;
          float persp = 1.0 / max(0.55, 1.0 - rz2 * 0.34);
          gl_Position = vec4(rx * 1.66 * persp, -ry * 1.66 * persp + u_bobY, 0.0, 1.0);
        }
      `;
      const qFsSrc = `#version 300 es
        precision highp float;
        precision highp int;
        in vec2 v_uv;
        uniform sampler2D u_tex;
        uniform float u_underlayAlpha;
        uniform float u_scale;
        uniform int u_isCircle;
        uniform int u_isLight;
        out vec4 outColor;
        void main() {
          vec4 tex = texture(u_tex, v_uv);
          float mask = 1.0;
          if (u_isCircle == 1) {
            float d = length(v_uv - vec2(0.5)) / max(0.2, u_scale);
            mask = smoothstep(0.455, 0.25, d);
          } else {
            mask = smoothstep(0.42, 0.92, tex.a);
          }
          float a = mask * tex.a * u_underlayAlpha;
          if (a < 0.004) discard;
          vec3 rgb = u_isLight == 1 ? tex.rgb : clamp(tex.rgb * 1.08, 0.0, 1.0);
          outColor = vec4(rgb * a, a);
        }
      `;
      const vsSrc = `#version 300 es
        precision highp float;
        precision highp int;
        in vec2 a_pos0;
        in vec3 a_col0;
        in vec4 a_meta0;
        in vec2 a_pos1;
        in vec3 a_col1;
        in vec4 a_meta1;

        uniform float u_time;
        uniform float u_prog;
        uniform float u_swirlDir;
        uniform float u_tiltX;
        uniform float u_tiltY;
        uniform float u_bobY;
        uniform float u_dpr;
        uniform int u_isLight;

        out vec3 v_col;
        out float v_twinkle;
        out float v_edgeFade;

        float easeInOutCubic(float x) {
          float t = clamp(x, 0.0, 1.0);
          return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
        }

        void main() {
          float prog = clamp(u_prog, 0.0, 1.0);
          vec2 nxy;
          float z = 0.0;
          vec3 col;
          float sz;
          float seed = a_meta1.y;

          if (prog >= 0.999) {
            float breathe = 1.0 + 0.006 * sin(u_time * 1.6 + seed * 6.2831);
            nxy = a_pos1 * breathe;
            col = a_col1;
            sz = a_meta1.x;
          } else {
            float stagger = (0.5 + 0.5 * sin(a_meta0.z * 2.0 + a_meta0.y * 6.2831)) * 0.22;
            float u = easeInOutCubic((prog - stagger) / 0.78);
            float arc = sin(u * 3.14159265);
            vec2 lxy = mix(a_pos0, a_pos1, u);
            float twist = arc * (1.85 + 1.3 * 0.5 * (a_meta0.w + a_meta1.w)) * u_swirlDir;
            float ct = cos(twist);
            float st = sin(twist);
            float rBoost = 1.0 + arc * (0.14 + 0.11 * a_meta0.y);
            nxy = vec2(lxy.x * ct - lxy.y * st, lxy.x * st + lxy.y * ct) * rBoost;
            z = arc * (0.42 * sin(a_meta0.z + a_meta0.y * 6.2831));
            col = mix(a_col0, a_col1, u);
            sz = mix(a_meta0.x, a_meta1.x, u) * (1.0 + arc * 0.40);
          }

          float floatWeight = smoothstep(0.75, 1.0, prog);
          float edgeLift = smoothstep(0.16, 0.48, a_meta1.w);
          float phaseA = u_time * (0.72 + seed * 0.78) + seed * 6.2831 + a_meta1.z * 2.0;
          float phaseB = u_time * (0.52 + (1.0 - seed) * 0.62) + seed * 19.3;
          float driftAmp = mix(0.0038, 0.0095, edgeLift * 0.68 + seed * 0.32);
          vec2 floatXY = vec2(
            sin(phaseA) * 0.72 + cos(phaseB * 1.25) * 0.28,
            cos(phaseA * 0.88) * 0.72 + sin(phaseB * 1.12) * 0.28
          ) * driftAmp;
          float riseWave = sin(u_time * (0.45 + seed * 0.50) + seed * 31.4) * 0.0055 * edgeLift;
          float floatZ = sin(phaseB * 0.9 + a_meta1.z) * (0.022 + 0.036 * edgeLift);

          nxy += (floatXY + vec2(0.0, -riseWave)) * floatWeight;
          z += floatZ * floatWeight;

          float cTY = cos(u_tiltY);
          float sTY = sin(u_tiltY);
          float cTX = cos(u_tiltX);
          float sTX = sin(u_tiltX);

          float rx = nxy.x * cTY - z * sTY;
          float rz = nxy.x * sTY + z * cTY;
          float ry = nxy.y * cTX - rz * sTX;
          float rz2 = nxy.y * sTX + rz * cTX;
          float persp = 1.0 / max(0.55, 1.0 - rz2 * 0.34);

          vec2 ndc = vec2(rx * 1.66 * persp, -ry * 1.66 * persp + u_bobY);
          v_edgeFade = smoothstep(0.99, 0.84, max(abs(ndc.x), abs(ndc.y)));
          gl_Position = vec4(ndc, 0.0, 1.0);
          float basePt = sz * persp * u_dpr * (u_isLight == 1 ? 1.58 : 1.78);
          gl_PointSize = clamp(basePt, 1.50, 3.30);

          if (u_isLight == 1) {
            float avg = (col.r + col.g + col.b) / 3.0;
            v_col = clamp((avg + (col - avg) * 1.48) * 0.62, 0.05, 0.84);
          } else {
            v_col = clamp(col * 1.22, 0.0, 1.0);
          }
          v_twinkle = 0.78 + 0.22 * sin(u_time * (2.0 + seed * 2.5) + seed * 20.0);
        }
      `;
      const fsSrc = `#version 300 es
        precision highp float;
        precision highp int;
        in vec3 v_col;
        in float v_twinkle;
        in float v_edgeFade;
        uniform int u_isLight;
        out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 9.5);
          float halo = exp(-d * d * 2.3) * (u_isLight == 1 ? 0.30 : 0.48);
          float alpha = clamp((core * 0.95 + halo) * v_twinkle, 0.0, 1.0) * (u_isLight == 1 ? 0.86 : 0.88) * v_edgeFade;
          if (alpha < 0.002) discard;
          vec3 rgb = u_isLight == 1 ? v_col : clamp(v_col * (1.06 + 0.34 * core), 0.0, 1.0);
          outColor = vec4(rgb * alpha, alpha);
        }
      `;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      try {
        glProg = gl.createProgram();
        gl.attachShader(glProg, compile(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(glProg, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(glProg);
        if (!gl.getProgramParameter(glProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(glProg));
        glLocs = {
          pos0: gl.getAttribLocation(glProg, "a_pos0"),
          col0: gl.getAttribLocation(glProg, "a_col0"),
          meta0: gl.getAttribLocation(glProg, "a_meta0"),
          pos1: gl.getAttribLocation(glProg, "a_pos1"),
          col1: gl.getAttribLocation(glProg, "a_col1"),
          meta1: gl.getAttribLocation(glProg, "a_meta1"),
          time: gl.getUniformLocation(glProg, "u_time"),
          prog: gl.getUniformLocation(glProg, "u_prog"),
          swirlDir: gl.getUniformLocation(glProg, "u_swirlDir"),
          tiltX: gl.getUniformLocation(glProg, "u_tiltX"),
          tiltY: gl.getUniformLocation(glProg, "u_tiltY"),
          bobY: gl.getUniformLocation(glProg, "u_bobY"),
          dpr: gl.getUniformLocation(glProg, "u_dpr"),
          isLight: gl.getUniformLocation(glProg, "u_isLight"),
        };

        quadProg = gl.createProgram();
        gl.attachShader(quadProg, compile(gl.VERTEX_SHADER, qVsSrc));
        gl.attachShader(quadProg, compile(gl.FRAGMENT_SHADER, qFsSrc));
        gl.linkProgram(quadProg);
        if (!gl.getProgramParameter(quadProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(quadProg));
        quadLocs = {
          qpos: gl.getAttribLocation(quadProg, "a_qpos"),
          tiltX: gl.getUniformLocation(quadProg, "u_tiltX"),
          tiltY: gl.getUniformLocation(quadProg, "u_tiltY"),
          bobY: gl.getUniformLocation(quadProg, "u_bobY"),
          tex: gl.getUniformLocation(quadProg, "u_tex"),
          underlayAlpha: gl.getUniformLocation(quadProg, "u_underlayAlpha"),
          scale: gl.getUniformLocation(quadProg, "u_scale"),
          isCircle: gl.getUniformLocation(quadProg, "u_isCircle"),
          isLight: gl.getUniformLocation(quadProg, "u_isLight"),
        };
        quadVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5,-0.5, 0.5,-0.5, -0.5,0.5, -0.5,0.5, 0.5,-0.5, 0.5,0.5]), gl.STATIC_DRAW);

        quadVao = gl.createVertexArray();
        gl.bindVertexArray(quadVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
        gl.enableVertexAttribArray(quadLocs.qpos);
        gl.vertexAttribPointer(quadLocs.qpos, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        particleVao = gl.createVertexArray();
      } catch (e) {
        console.warn("WebGL2 particle shader fallback:", e);
        glProg = null;
      }
    }

    const ctx2d = !glProg ? canvas.getContext("2d") : null;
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

    function uploadCloudToGL(cloud, idx) {
      if (!gl || !glProg || !cloud) return;
      const makeVbo = (arr) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
        return b;
      };
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cloud.stateCanvas);
      glBufs[idx] = {
        pos: makeVbo(cloud.posArr),
        col: makeVbo(cloud.colArr),
        meta: makeVbo(cloud.metaArr),
        tex,
        isCircle: cloud.isCircle ? 1 : 0,
        scale: cloud.scale,
      };
    }

    // Load states 0 and initial target immediately; lazy-load remaining states in background
    const priorityIndices = Array.from(new Set([0, initState, Math.min(1, states.length - 1)])).filter((i) => i >= 0 && i < states.length);
    Promise.all(priorityIndices.map((idx) => loadImage(states[idx].img).then((im) => ({ idx, cloud: sampleStateParticles(im, states[idx], idx) }))))
      .then((loaded) => {
        loaded.forEach(({ idx, cloud }) => {
          stateClouds[idx] = cloud;
          uploadCloudToGL(cloud, idx);
        });
        notifyState(toIdx);
        const rest = states.map((_, idx) => idx).filter((idx) => !priorityIndices.includes(idx));
        rest.forEach((idx) => {
          loadImage(states[idx].img).then((im) => {
            const c = sampleStateParticles(im, states[idx], idx);
            stateClouds[idx] = c;
            uploadCloudToGL(c, idx);
          });
        });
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

    function bindVec(vbo, loc, size) {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }

    let t0 = 0;
    function draw() {
      const nowMs = performance.now();
      if (!t0) t0 = nowMs;
      const t = (nowMs - t0) / 1000;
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

      const toCloud = stateClouds[toIdx] || stateClouds[fromIdx];
      if (!toCloud) {
        return;
      }

      let rawProg = 1;
      if (freezeMorphAlpha !== null) {
        rawProg = freezeMorphAlpha;
      } else if (isMorphing) {
        rawProg = Math.max(0, (nowMs - morphStartMs) / 1650);
        if (rawProg >= 1) {
          rawProg = 1;
          isMorphing = false;
          fromIdx = toIdx;
        }
      }

      if (gl && gl.isContextLost()) {
        return;
      }

      if (gl && glProg && glBufs[toIdx]) {
        const b0 = glBufs[fromIdx] || glBufs[toIdx];
        const b1 = glBufs[toIdx];
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        // Pass 1: Synchronized 3D translucent underlay (fades to 0 during 0.16..0.82 vortex flight)
        const baseUnderA = pal.isLight ? 0.66 : 0.58;
        const bobY = (Math.sin(t * 1.05) * 9.0) / Math.max(1, cssH);
        const tiltYVal = curTiltY + Math.sin(t * 0.52) * 0.055;
        if (quadProg && quadVbo && quadVao) {
          const drawUnderlay = (buf, alphaVal) => {
            if (!buf || !buf.tex || alphaVal <= 0.005) return;
            gl.bindVertexArray(quadVao);
            gl.useProgram(quadProg);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, buf.tex);
            gl.uniform1i(quadLocs.tex, 0);
            gl.uniform1f(quadLocs.tiltX, curTiltX);
            gl.uniform1f(quadLocs.tiltY, tiltYVal);
            gl.uniform1f(quadLocs.bobY, bobY);
            gl.uniform1f(quadLocs.underlayAlpha, alphaVal);
            gl.uniform1f(quadLocs.scale, buf.scale);
            gl.uniform1i(quadLocs.isCircle, buf.isCircle);
            gl.uniform1i(quadLocs.isLight, pal.isLight ? 1 : 0);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            gl.bindVertexArray(null);
          };
          if (rawProg >= 0.999) {
            drawUnderlay(b1, baseUnderA);
          } else {
            const fadeOut = 1.0 - smoothstep(0.0, 0.16, rawProg);
            const fadeIn = smoothstep(0.82, 1.0, rawProg);
            drawUnderlay(b0, baseUnderA * fadeOut);
            drawUnderlay(b1, baseUnderA * fadeIn);
          }
        }

        // Pass 2: 36,000 ultra-fine luminous floating stardust particles
        if (particleVao) gl.bindVertexArray(particleVao);
        gl.useProgram(glProg);
        bindVec(b0.pos, glLocs.pos0, 2);
        bindVec(b0.col, glLocs.col0, 3);
        bindVec(b0.meta, glLocs.meta0, 4);
        bindVec(b1.pos, glLocs.pos1, 2);
        bindVec(b1.col, glLocs.col1, 3);
        bindVec(b1.meta, glLocs.meta1, 4);

        gl.uniform1f(glLocs.time, t);
        gl.uniform1f(glLocs.prog, rawProg);
        gl.uniform1f(glLocs.swirlDir, swirlDir);
        gl.uniform1f(glLocs.tiltX, curTiltX);
        gl.uniform1f(glLocs.tiltY, tiltYVal);
        gl.uniform1f(glLocs.bobY, bobY);
        gl.uniform1f(glLocs.dpr, dpr);
        gl.uniform1i(glLocs.isLight, pal.isLight ? 1 : 0);

        gl.drawArrays(gl.POINTS, 0, N);
        if (particleVao) gl.bindVertexArray(null);
      } else if (ctx2d) {
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.clearRect(0, 0, cssW, cssH);
        const cx = cssW * 0.5, cy = cssH * 0.5;
        const scalePx = Math.min(cssW, cssH) * 0.94;
        const arr = toCloud.out;
        for (let i = 0; i < arr.length; i += 2) {
          const p = arr[i];
          ctx2d.fillStyle = `rgb(${Math.round(p.r * 255)},${Math.round(p.g * 255)},${Math.round(p.b * 255)})`;
          ctx2d.fillRect(cx + p.x * scalePx, cy + p.y * scalePx, 1.4, 1.4);
        }
      }

    }

    const loop = createVisibilityLoop(canvas, draw);
    loop.start();

    return {
      morphNext,
      syncThemeColors,
      getCenterInViewport,
    };
  }

  function createDepth25DShowcase(opts) {
    const canvas = opts.canvas;
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false });
    const ctx2d = gl ? null : canvas.getContext("2d");

    let targetCamX = 0, targetCamY = 0;
    let camX = 0, camY = 0;
    let mode = opts.mode === "interactive" ? "interactive" : "auto";
    let pointerActive = false;
    let pointerX = 0, pointerY = 0; // normalized [-1, 1], +x right / +y down
    let dialAngle = 0; // radians, 0 = dial pointer at top (12 o'clock), clockwise positive
    let dialTouched = false;
    let strength = typeof opts.strength === "number" ? opts.strength : 0.022;
    let relief = typeof opts.relief === "number" ? opts.relief : (opts.isMonument ? 0.30 : 0.0);
    let split = typeof opts.split === "number" ? opts.split : 0.0;
    let colorImg = null, depthImg = null;
    let imgAspect = 4 / 3;
    let texColor = null, texDepth = null;
    let readyColor = false, readyDepth = false;

    function updateAspectBox(w, h) {
      if (!w || !h) return;
      imgAspect = w / h;
      const baseW = 768;
      const targetH = Math.max(380, Math.min(768, Math.round(baseW / imgAspect)));
      if (canvas.width !== baseW || canvas.height !== targetH) {
        canvas.width = baseW;
        canvas.height = targetH;
      }
      canvas.style.aspectRatio = `${w} / ${h}`;
    }

    let prog = null, quadVbo = null, locs = {};
    if (gl) {
      const vs = `#version 300 es
      in vec2 aPos;
      out vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        vUv.y = 1.0 - vUv.y;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }`;
      const fs = `#version 300 es
      precision highp float;
      in vec2 vUv;
      uniform sampler2D uColorTex;
      uniform sampler2D uDepthTex;
      uniform vec2 uCam;
      uniform float uStrength;
      uniform float uRelief;
      uniform float uSplit;
      out vec4 fragColor;

      vec2 pomUv(vec2 uv, vec2 shift) {
        vec2 zoomed = (uv - 0.5) * 0.94 + 0.5;
        vec2 cur = zoomed;
        float layerDepth = 1.0 / 8.0;
        float curLayer = 0.0;
        vec2 delta = shift / 8.0;
        float dVal = 1.0 - texture(uDepthTex, clamp(cur, 0.002, 0.998)).r;
        for (int i = 0; i < 8; i++) {
          if (curLayer >= dVal) break;
          cur -= delta;
          dVal = 1.0 - texture(uDepthTex, clamp(cur, 0.002, 0.998)).r;
          curLayer += layerDepth;
        }
        vec2 prev = cur + delta;
        float afterD = dVal - curLayer;
        float beforeD = (1.0 - texture(uDepthTex, clamp(prev, 0.002, 0.998)).r) - (curLayer - layerDepth);
        float w = afterD / max(0.0001, afterD - beforeD);
        return clamp(mix(cur, prev, clamp(w, 0.0, 1.0)), 0.002, 0.998);
      }

      void main() {
        vec2 shift = clamp(uCam * uStrength, vec2(-0.024), vec2(0.024));
        vec2 uv = pomUv(vUv, shift);
        vec3 col = texture(uColorTex, uv).rgb;
        float dCenter = texture(uDepthTex, uv).r;
        if (uRelief > 0.001) {
          float eps = 0.006;
          float dL = texture(uDepthTex, clamp(uv - vec2(eps, 0.0), 0.002, 0.998)).r;
          float dR = texture(uDepthTex, clamp(uv + vec2(eps, 0.0), 0.002, 0.998)).r;
          float dU = texture(uDepthTex, clamp(uv - vec2(0.0, eps), 0.002, 0.998)).r;
          float dD = texture(uDepthTex, clamp(uv + vec2(0.0, eps), 0.002, 0.998)).r;
          vec3 nrm = normalize(vec3((dL - dR) * 2.2, (dU - dD) * 2.2, 0.14));
          vec3 lightDir = normalize(vec3(-uCam.x * 0.9 + 0.25, -uCam.y * 0.9 - 0.35, 0.85));
          float ndl = clamp(dot(nrm, lightDir), 0.0, 1.0);
          col *= mix(1.0, 0.84 + 0.30 * ndl + 0.08 * dCenter, uRelief);
        }

        if (uSplit > 0.01 && vUv.x > 1.0 - uSplit) {
          vec3 depthVis = mix(vec3(0.07, 0.09, 0.16), vec3(0.95, 0.82, 0.56), pow(dCenter, 0.92));
          col = depthVis;
        }
        if (uSplit > 0.01 && uSplit < 0.99) {
          float edge = abs(vUv.x - (1.0 - uSplit));
          if (edge < 0.004) col = mix(col, vec3(0.96, 0.85, 0.58), 1.0 - edge / 0.004);
        }
        fragColor = vec4(col, 1.0);
      }`;

      function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      }
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);

      quadVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

      texColor = gl.createTexture();
      texDepth = gl.createTexture();
      [texColor, texDepth].forEach((t) => {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
      locs = {
        aPos: gl.getAttribLocation(prog, "aPos"),
        uColorTex: gl.getUniformLocation(prog, "uColorTex"),
        uDepthTex: gl.getUniformLocation(prog, "uDepthTex"),
        uCam: gl.getUniformLocation(prog, "uCam"),
        uStrength: gl.getUniformLocation(prog, "uStrength"),
        uRelief: gl.getUniformLocation(prog, "uRelief"),
        uSplit: gl.getUniformLocation(prog, "uSplit"),
      };
    }

    function setScene(scene) {
      readyColor = false;
      readyDepth = false;
      relief = typeof scene.relief === "number" ? scene.relief : (scene.isMonument ? 0.30 : 0.0);
      const imC = new Image();
      imC.onload = () => {
        colorImg = imC;
        updateAspectBox(imC.naturalWidth, imC.naturalHeight);
        if (gl) {
          gl.bindTexture(gl.TEXTURE_2D, texColor);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imC);
        }
        readyColor = true;
      };
      imC.src = scene.img;

      const imD = new Image();
      imD.onload = () => {
        depthImg = imD;
        if (gl) {
          gl.bindTexture(gl.TEXTURE_2D, texDepth);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imD);
        }
        readyDepth = true;
      };
      imD.src = scene.depthImg;
    }

    if (opts.img && opts.depthImg) {
      setScene({ img: opts.img, depthImg: opts.depthImg });
    }

    function draw(nowMs) {
      const t = nowMs * 0.001;
      if (mode === "interactive") {
        // 互动视角：鼠标移动倾斜视角 + 转盘旋转绕场景转动视角（两者可叠加）
        let tx = pointerActive ? Math.max(-1, Math.min(1, pointerX)) * 0.55 : 0;
        let ty = pointerActive ? Math.max(-1, Math.min(1, pointerY)) * 0.45 : 0;
        if (dialTouched) {
          tx += Math.sin(dialAngle) * 0.9;
          ty += -Math.cos(dialAngle) * 0.9;
        }
        targetCamX = Math.max(-1.1, Math.min(1.15, tx));
        targetCamY = Math.max(-1.1, Math.min(1.15, ty));
      } else {
        targetCamX = Math.sin(t * 0.65) * 0.68;
        targetCamY = Math.sin(t * 1.05) * 0.42;
      }
      camX += (targetCamX - camX) * 0.14;
      camY += (targetCamY - camY) * 0.14;

      if (gl && readyColor && readyDepth) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
        gl.enableVertexAttribArray(locs.aPos);
        gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texColor);
        gl.uniform1i(locs.uColorTex, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texDepth);
        gl.uniform1i(locs.uDepthTex, 1);

        gl.uniform2f(locs.uCam, camX, camY);
        gl.uniform1f(locs.uStrength, strength);
        gl.uniform1f(locs.uRelief, relief);
        gl.uniform1f(locs.uSplit, split);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d && readyColor) {
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        ctx2d.drawImage(colorImg, 0, 0, canvas.width, canvas.height);
      }
    }
    const loop = createVisibilityLoop(canvas, draw);
    loop.start();

    return {
      setScene,
      setStrength(v) { strength = Math.max(0.004, Math.min(0.036, Number(v) || 0.022)); },
      setRelief(v) { relief = Math.max(0.0, Math.min(1.0, Number(v) || 0.28)); },
      setSplit(v) { split = Math.max(0.0, Math.min(1.0, Number(v) || 0.0)); },
      getSplit() { return split; },
      setMode(next) {
        mode = next === "interactive" ? "interactive" : "auto";
        if (mode !== "interactive") pointerActive = false;
      },
      getMode() { return mode; },
      setPointer(u, v, inside) {
        pointerActive = Boolean(inside);
        if (pointerActive) {
          pointerX = Math.max(-1, Math.min(1, Number(u) || 0));
          pointerY = Math.max(-1, Math.min(1, Number(v) || 0));
        }
      },
      setDialAngle(rad) {
        dialAngle = Number(rad) || 0;
        dialTouched = true;
      },
      getDialAngle() { return dialAngle; },
      resetInteractive() {
        pointerActive = false;
        pointerX = 0;
        pointerY = 0;
        dialAngle = 0;
        dialTouched = false;
      },
    };
  }

  window.DreamCinemaReel = {
    createReelController,
    createOperatorPlayground,
    createDreamSkyAndFireflies,
    createMorphingParticlePlanet,
    createDepth25DShowcase,
  };
})();
