/**
 * DreamWarp Cinema Reel Engine:
 * - Exact WebGL-matched projective zoom (renderZoomPair)
 * - Per-operator native physics playground (luma_invert, hybrid, concentric_rings, quad_swap)
 * - 3D Particle Dream Planet & Spiral Starlight Galaxy (createDreamPlanet3D)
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

    // Middle ring: rotate -a * pi/2
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R2, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-a * Math.PI * 0.5);
    ctx.drawImage(img, -cx, -cy, W, H);
    ctx.restore();

    // Inner disk: rotate +a * pi
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R1, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(a * Math.PI);
    ctx.drawImage(img, -cx, -cy, W, H);
    ctx.restore();

    // Subtle golden ring seam glow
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

  /**
   * Native per-operator interactive playground:
   * - luma_invert: moving moonlight aperture
   * - hybrid: vertical mouse pullback + defocus blur revealing hidden silhouette
   * - concentric_rings: horizontal mouse twist rotating 3 concentric rings
   * - quad_swap: horizontal mouse slide rearranging 2x2 quadrants
   */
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
    let demoAnim = null; // { alpha, dir }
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
      triggerDemo() {
        demoAnim = { alpha: 0, dir: 1 };
      },
    };
  }

  /**
   * 3D Floating Dream Planet + Tilted Stardust Rings + 3D Spiral Starlight Galaxy.
   * Depth-sorted back-to-front with smooth mouse-steered 3D perspective & theme reactivity.
   */
  function createDreamPlanet3D(canvas) {
    const ctx = canvas.getContext("2d");
    let W = 0;
    let H = 0;
    let mx = 0.5;
    let my = 0.5;
    let curYaw = 0;
    let curPitch = 0;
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

    // Build Fibonacci Sphere (600 planet surface particles)
    const spherePts = [];
    const N_SPHERE = 600;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N_SPHERE; i++) {
      const y = 1 - (i / (N_SPHERE - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      spherePts.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        sz: 1.05 + (i % 5) * 0.25,
        bright: 0.55 + ((i * 19) % 45) / 100,
      });
    }

    // Build 2 tilted 3D planetary rings (380 particles)
    const ringPts = [];
    for (let i = 0; i < 380; i++) {
      const band = i < 240 ? 0 : 1;
      const rad = band === 0 ? 1.48 + ((i * 17) % 100) / 260 : 1.92 + ((i * 23) % 100) / 340;
      const ang = (i * 0.137) % (Math.PI * 2);
      const tilt = band === 0 ? 0.42 : -0.32;
      const x0 = Math.cos(ang) * rad;
      const z0 = Math.sin(ang) * rad;
      const y0 = Math.sin(ang) * rad * Math.sin(tilt);
      ringPts.push({
        x: x0,
        y: y0,
        z: z0 * Math.cos(tilt),
        sz: band === 0 ? 1.25 : 0.95,
        band,
      });
    }

    // Build 3D Spiral Starlight Galaxy River (750 perspective particles)
    const galaxyPts = [];
    for (let i = 0; i < 750; i++) {
      const u = ((i * 37) % 1000) / 1000;
      const arm = i % 2 === 0 ? 1 : -1;
      const spread = (((i * 71) % 100) / 100 - 0.5) * (0.28 + 0.45 * Math.sin(u * Math.PI));
      const rx = (u - 0.5) * 2.5;
      const ry = arm * Math.sin(u * Math.PI * 1.4) * 0.18 + spread * 0.72 + (u - 0.5) * -0.58;
      const rz = (((i * 53) % 1000) / 1000 - 0.5) * 2.2;
      galaxyPts.push({
        x: rx,
        y: ry,
        z: rz,
        r: 0.75 + ((i * 13) % 18) / 10,
        phase: i * 0.43,
        warm: i % 3 !== 0,
      });
    }

    let t0 = 0;
    function draw(ts) {
      if (!t0) t0 = ts;
      const t = (ts - t0) / 1000;
      ctx.clearRect(0, 0, W, H);

      const tgtYaw = (mx - 0.5) * 0.65;
      const tgtPitch = (my - 0.5) * 0.42;
      curYaw += (tgtYaw - curYaw) * 0.06;
      curPitch += (tgtPitch - curPitch) * 0.06;

      const cx = W * 0.5;
      const cy = H * 0.48;
      const focal = Math.min(W, H) * 1.15;
      const planetR = Math.min(W, H) * 0.185;

      // 1. Project & draw 3D Spiral Starlight Galaxy
      const gSin = Math.sin(curYaw * 0.35 + t * 0.025);
      const gCos = Math.cos(curYaw * 0.35 + t * 0.025);
      galaxyPts.forEach((p) => {
        const x1 = p.x * gCos - p.z * gSin;
        const z1 = p.x * gSin + p.z * gCos;
        const y1 = p.y + Math.sin(t * 0.4 + p.phase) * 0.015;
        const depth = 2.6 + z1;
        if (depth <= 0.25) return;
        const sc = focal / (depth * Math.min(W, H) * 0.58);
        const sx = cx + x1 * Math.min(W, H) * 0.42 * sc;
        const sy = cy + (y1 - curPitch * 0.22) * Math.min(W, H) * 0.42 * sc;
        if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) return;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.4 + p.phase));
        const alpha = Math.min(0.85, (isLight ? 0.34 : 0.72) * tw * (1.35 / depth));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.warm ? accent2 : accent;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.6, p.r * sc * 0.78), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 2. Soft Planet Atmosphere Halo
      const halo = ctx.createRadialGradient(cx, cy, planetR * 0.35, cx, cy, planetR * 1.75);
      halo.addColorStop(0.0, isLight ? "rgba(166,108,56,0.12)" : "rgba(217,181,120,0.18)");
      halo.addColorStop(0.55, isLight ? "rgba(166,108,56,0.04)" : "rgba(217,181,120,0.06)");
      halo.addColorStop(1.0, "transparent");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, planetR * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // 3. Rotate & Depth-Sort Planet Surface + 3D Rings
      const pYaw = t * 0.16 + curYaw;
      const pPitch = 0.24 + curPitch;
      const cyY = Math.cos(pYaw), syY = Math.sin(pYaw);
      const cpX = Math.cos(pPitch), spX = Math.sin(pPitch);

      const renderList = [];
      spherePts.forEach((p) => {
        const x1 = p.x * cyY - p.z * syY;
        const z1 = p.x * syY + p.z * cyY;
        const y2 = p.y * cpX - z1 * spX;
        const z2 = p.y * spX + z1 * cpX;
        // Lambertian lighting from upper-right-front
        const light = Math.max(0.14, x1 * 0.55 - y2 * 0.45 + z2 * 0.65);
        renderList.push({
          x: x1, y: y2, z: z2,
          r: p.sz,
          alpha: (isLight ? 0.55 : 0.88) * light * p.bright,
          color: light > 0.58 ? accent2 : accent,
        });
      });

      const rYaw = -t * 0.22 + curYaw * 1.25;
      const rcY = Math.cos(rYaw), rsY = Math.sin(rYaw);
      ringPts.forEach((p) => {
        const x1 = p.x * rcY - p.z * rsY;
        const z1 = p.x * rsY + p.z * rcY;
        const y2 = p.y * cpX - z1 * spX;
        const z2 = p.y * spX + z1 * cpX;
        renderList.push({
          x: x1, y: y2, z: z2,
          r: p.sz,
          alpha: (isLight ? 0.42 : 0.72) * (z2 > 0 ? 1.0 : 0.45),
          color: p.band === 0 ? accent2 : accent,
        });
      });

      renderList.sort((a, b) => a.z - b.z);
      renderList.forEach((pt) => {
        const dist = 3.6 - pt.z;
        const sc = 3.6 / Math.max(1.2, dist);
        const sx = cx + pt.x * planetR * sc;
        const sy = cy + pt.y * planetR * sc;
        ctx.save();
        ctx.globalAlpha = Math.max(0.06, Math.min(0.95, pt.alpha));
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sx, sy, pt.r * sc, 0, Math.PI * 2);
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
    createOperatorPlayground,
    createDreamPlanet3D,
  };
})();
