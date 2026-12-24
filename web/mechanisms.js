/* Universal On-Canvas Physical Mechanisms derived directly from DreamWarp optical/spatial operators. */
(() => {
  const ROTARY_OPS = new Set(["inner_circle", "concentric_rings", "rotate180", "rotate90"]);
  const FOLD_OPS = new Set(["flip_v", "transpose"]);
  const SLIDE_OPS = new Set(["quad_swap", "jigsaw", "roll_x_half"]);
  const OPTICAL_OPS = new Set(["luma_invert", "color_invert", "rgb_cycle", "hybrid"]);
  const PORTAL_OPS = new Set(["zoom", "zoom_in", "zoom_out"]);

  function classifyMechanism(seg) {
    if (!seg) return null;
    const op = seg.warp || seg.type;
    if (ROTARY_OPS.has(op)) return { kind: "rotary", op };
    if (FOLD_OPS.has(op)) return { kind: "fold", op };
    if (SLIDE_OPS.has(op)) return { kind: "slide", op };
    if (OPTICAL_OPS.has(op)) return { kind: "optical", op };
    if (PORTAL_OPS.has(op)) {
      const c = Array.isArray(seg.center) ? seg.center : [0.5, 0.5];
      return { kind: "portal", op, center: c };
    }
    return null;
  }

  class DreamOnCanvasMechanisms {
    constructor(canvas, monumentKit = null, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.monumentKit = monumentKit;
      this.onProgress = callbacks.onProgress || (() => {});
      this.onComplete = callbacks.onComplete || (() => {});
      this.onRightLens = callbacks.onRightLens || (() => {});
      this.onPointerMoveUV = callbacks.onPointerMoveUV || (() => {});

      this.active = false;
      this.seg = null;
      this.mech = null;
      this.localU = 0;
      this.dragging = false;
      this.lastTickStep = -1;
      this.lastAngle = 0;
      this.startU = 0;
      this.startV = 0;
      this.hoverUV = [0.5, 0.5];
      this.pointerInside = false;
      this.backdropImg = null;
      this._sampleCanvas = document.createElement("canvas");
      this._sampleCanvas.width = 32;
      this._sampleCanvas.height = 32;
      this._sampleCtx = this._sampleCanvas.getContext("2d", { willReadFrequently: true });
      this._sampleData = null;
      this._pulseRaf = null;

      this._bindEvents();
    }

    setBackdropImage(img) {
      if (!img || this.backdropImg === img) return;
      this.backdropImg = img;
      try {
        this._sampleCtx.clearRect(0, 0, 32, 32);
        this._sampleCtx.drawImage(img, 0, 0, 32, 32);
        this._sampleData = this._sampleCtx.getImageData(0, 0, 32, 32).data;
      } catch (_) {
        this._sampleData = null;
      }
    }

    _sampleLocalContrast(u, v) {
      let luma = 0.25;
      if (this._sampleData) {
        const cx = Math.max(0, Math.min(31, Math.round(u * 31)));
        const cy = Math.max(0, Math.min(31, Math.round(v * 31)));
        let sum = 0, cnt = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const x = Math.max(0, Math.min(31, cx + dx));
            const y = Math.max(0, Math.min(31, cy + dy));
            const i = (y * 32 + x) * 4;
            sum += (0.299 * this._sampleData[i] + 0.587 * this._sampleData[i + 1] + 0.114 * this._sampleData[i + 2]) / 255;
            cnt++;
          }
        }
        luma = sum / Math.max(1, cnt);
      }
      const isLight = luma > 0.54;
      return isLight
        ? {
            isLight: true,
            ring: "#0b132b",
            ringSoft: "rgba(11, 19, 43, 0.72)",
            halo: "rgba(255, 251, 240, 0.92)",
            accent: "#1d4ed8",
            knobFill: "#0b132b",
            knobStroke: "#fff9eb",
            ripple: "rgba(11, 19, 43, ",
          }
        : {
            isLight: false,
            ring: "#ffe082",
            ringSoft: "rgba(255, 224, 130, 0.88)",
            halo: "rgba(9, 11, 18, 0.82)",
            accent: "#7dd3fc",
            knobFill: "#090b12",
            knobStroke: "#ffe082",
            ripple: "rgba(255, 224, 130, ",
          };
    }

    _ensurePulseLoop() {
      if (this._pulseRaf) return;
      const tick = () => {
        if (!this.active) {
          this._pulseRaf = null;
          return;
        }
        this.draw();
        this._pulseRaf = requestAnimationFrame(tick);
      };
      this._pulseRaf = requestAnimationFrame(tick);
    }

    _toUV(clientX, clientY) {
      const r = this.canvas.getBoundingClientRect();
      return [
        Math.max(0, Math.min(1, (clientX - r.left) / Math.max(r.width, 1))),
        Math.max(0, Math.min(1, (clientY - r.top) / Math.max(r.height, 1))),
      ];
    }

    _emitProgress(u) {
      const clamped = Math.max(0, Math.min(1, u));
      this.localU = clamped;
      const step = Math.floor(clamped * 8);
      if (step !== this.lastTickStep && this.monumentKit) {
        this.lastTickStep = step;
        this.monumentKit.playTick(clamped);
      }
      this.onProgress(clamped);
      this.draw();
    }

    _bindEvents() {
      const c = this.canvas;
      c.addEventListener("contextmenu", (e) => e.preventDefault());
      c.addEventListener("dragstart", (e) => e.preventDefault());
      c.addEventListener("wheel", (e) => {
        if (!this.active) return;
        e.preventDefault();
      }, { passive: false });

      c.addEventListener("pointerdown", (e) => {
        if (!this.active || !this.mech) return;
        const [u, v] = this._toUV(e.clientX, e.clientY);
        this.hoverUV = [u, v];
        this.pointerInside = true;
        this.onPointerMoveUV(u, v, e.buttons);

        if (e.button === 2) {
          this.onRightLens(true);
          return;
        }
        if (e.button !== 0) return;

        if (this.mech.kind === "portal") {
          const [cx, cy] = this.mech.center;
          if (Math.hypot(u - cx, v - cy) <= 0.22) {
            if (this.monumentKit) this.monumentKit.playSnapChord();
            this.onComplete(1.0);
          }
          return;
        }

        if (this.mech.kind === "optical") {
          // Clicking center pulse ring OR dragging vertical slider on right edge
          if (u < 0.78) {
            if (this.monumentKit) this.monumentKit.playSnapChord();
            this.onComplete(1.0);
            return;
          }
        }

        this.dragging = true;
        this.startU = u;
        this.startV = v;
        this.lastAngle = Math.atan2(v - 0.5, u - 0.5);
        c.setPointerCapture(e.pointerId);
        this.draw();
      });

      c.addEventListener("pointermove", (e) => {
        const [u, v] = this._toUV(e.clientX, e.clientY);
        this.hoverUV = [u, v];
        this.pointerInside = true;
        this.onPointerMoveUV(u, v, e.buttons);

        if (!this.dragging || !this.mech) {
          if (this.active) this.draw();
          return;
        }

        if (this.mech.kind === "rotary") {
          const ang = Math.atan2(v - 0.5, u - 0.5);
          let dAng = ang - this.lastAngle;
          if (dAng > Math.PI) dAng -= 2 * Math.PI;
          if (dAng < -Math.PI) dAng += 2 * Math.PI;
          this.lastAngle = ang;
          this._emitProgress(this.localU + Math.abs(dAng) / Math.PI * (dAng >= 0 ? 1 : -1));
        } else if (this.mech.kind === "fold") {
          if (this.mech.op === "flip_v") {
            const delta = (v - this.startV) * 1.85;
            this.startV = v;
            this._emitProgress(this.localU + Math.abs(delta) * (delta >= 0 ? 1 : -1));
          } else {
            const diagDelta = ((u - this.startU) - (v - this.startV)) * 1.35;
            this.startU = u;
            this.startV = v;
            this._emitProgress(this.localU + diagDelta);
          }
        } else if (this.mech.kind === "slide") {
          const dx = (u - this.startU) * 1.85;
          this.startU = u;
          this._emitProgress(this.localU + dx);
        } else if (this.mech.kind === "optical") {
          const dy = (this.startV - v) * 1.65;
          this.startV = v;
          this._emitProgress(this.localU + dy);
        }
      });

      const endDrag = (e) => {
        if (e && e.button === 2) {
          this.onRightLens(false);
          return;
        }
        if (!this.dragging) return;
        this.dragging = false;
        if (this.localU >= 0.58) {
          if (this.monumentKit) this.monumentKit.playSnapChord();
          this.onComplete(1.0);
        } else if (this.localU < 0.15) {
          this._emitProgress(0.0);
        }
        this.draw();
      };

      c.addEventListener("pointerup", endDrag);
      c.addEventListener("pointercancel", endDrag);
      c.addEventListener("pointerleave", () => {
        this.pointerInside = false;
        this.onRightLens(false);
        if (this.active) this.draw();
      });
    }

    sync(seg, localU, shouldShow) {
      const mech = classifyMechanism(seg);
      if (!shouldShow || !mech) {
        this.clear();
        return;
      }
      this.active = true;
      this.seg = seg;
      this.mech = mech;
      this.localU = Math.max(0, Math.min(1, localU));
      this.canvas.classList.remove("hidden");
      this.draw();
      this._ensurePulseLoop();
    }

    clear() {
      this.active = false;
      this.seg = null;
      this.mech = null;
      this.dragging = false;
      if (this._pulseRaf) {
        cancelAnimationFrame(this._pulseRaf);
        this._pulseRaf = null;
      }
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.classList.add("hidden");
    }

    getPromptHint(seg) {
      const mech = classifyMechanism(seg);
      if (!mech) return null;
      if (mech.kind === "rotary") return "⚙️ 旋转机关 · 抓住圆环把手顺/逆时针拧转 180° 开启（松手过半自动磁吸）";
      if (mech.kind === "fold") return mech.op === "flip_v"
        ? "🪞 翻折机关 · 上下跨过虚线折痕翻开对称世界"
        : "📐 对角折纸 · 沿对角线方向拖拽翻折重组";
      if (mech.kind === "slide") return mech.op === "quad_swap"
        ? "🧩 滑块机关 · 左右拖动四宫格滑块完成重组"
        : "🎞 卷轴机关 · 左右拉开全景卷轴揭示新场景";
      if (mech.kind === "optical") return "🌓 光影脉冲 · 点击画面中心脉冲环，或拖动右侧滑杆翻转光影";
      return "🚪 传送门 · 点击发光门环穿过进入下一幕";
    }

    draw() {
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (!this.active || !this.mech) return;

      const u = this.localU;
      const kind = this.mech.kind;
      const pulsePhase = (performance.now() * 0.0012) % 1;
      const pulseEase = 1 - Math.pow(1 - pulsePhase, 2);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (kind === "rotary") {
        const cx = W * 0.5;
        const cy = H * 0.5;
        const r = this.mech.op === "concentric_rings" ? W * 0.27 : (this.mech.op === "inner_circle" ? W * 0.42 : W * 0.34);
        const pal = this._sampleLocalContrast(0.5, 0.5);

        ctx.beginPath();
        ctx.arc(cx, cy, r + pulseEase * 24, 0, Math.PI * 2);
        ctx.strokeStyle = `${pal.ripple}${(0.55 * (1 - pulsePhase)).toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = 6.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = pal.ringSoft;
        ctx.setLineDash([9, 6]);
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.setLineDash([]);

        if (u > 0.01) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, u * Math.PI);
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = 5;
          ctx.stroke();
        }

        const theta = u * Math.PI;
        const px = cx + Math.cos(theta) * r;
        const py = cy + Math.sin(theta) * r;
        const kPal = this._sampleLocalContrast(px / W, py / H);
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.fillStyle = kPal.knobFill;
        ctx.fill();
        ctx.strokeStyle = kPal.knobStroke;
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = kPal.knobStroke;
        ctx.fill();
      } else if (kind === "fold") {
        const pal = this._sampleLocalContrast(0.5, 0.5);
        ctx.beginPath();
        if (this.mech.op === "flip_v") {
          ctx.moveTo(W * 0.14, H * 0.5);
          ctx.lineTo(W * 0.86, H * 0.5);
        } else {
          ctx.moveTo(W * 0.14, H * 0.14);
          ctx.lineTo(W * 0.86, H * 0.86);
        }
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.strokeStyle = pal.ringSoft;
        ctx.setLineDash([9, 7]);
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.setLineDash([]);

        const hx = this.mech.op === "flip_v" ? W * 0.5 : W * (0.5 + (u - 0.5) * 0.25);
        const hy = this.mech.op === "flip_v" ? H * (0.5 + (u - 0.5) * 0.35) : H * (0.5 - (u - 0.5) * 0.25);
        ctx.beginPath();
        ctx.arc(hx, hy, 15 + pulseEase * 16, 0, Math.PI * 2);
        ctx.strokeStyle = `${pal.ripple}${(0.6 * (1 - pulsePhase)).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(hx, hy, 15, 0, Math.PI * 2);
        ctx.fillStyle = pal.knobFill;
        ctx.fill();
        ctx.strokeStyle = pal.knobStroke;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (kind === "slide") {
        const pal = this._sampleLocalContrast(0.5, 0.78);
        if (this.mech.op === "quad_swap") {
          ctx.strokeStyle = pal.halo;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(W * 0.5, H * 0.08);
          ctx.lineTo(W * 0.5, H * 0.92);
          ctx.moveTo(W * 0.08, H * 0.5);
          ctx.lineTo(W * 0.92, H * 0.5);
          ctx.stroke();
          ctx.strokeStyle = pal.ringSoft;
          ctx.setLineDash([7, 6]);
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const y = H * 0.78;
        ctx.beginPath();
        ctx.moveTo(W * 0.28, y);
        ctx.lineTo(W * 0.72, y);
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = pal.ringSoft;
        ctx.lineWidth = 3.2;
        ctx.stroke();
        const kx = W * (0.28 + u * 0.44);
        ctx.beginPath();
        ctx.arc(kx, y, 14 + pulseEase * 14, 0, Math.PI * 2);
        ctx.strokeStyle = `${pal.ripple}${(0.6 * (1 - pulsePhase)).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(kx, y, 14, 0, Math.PI * 2);
        ctx.fillStyle = pal.knobFill;
        ctx.fill();
        ctx.strokeStyle = pal.knobStroke;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (kind === "optical") {
        const pal = this._sampleLocalContrast(0.5, 0.5);
        const cx = W * 0.5;
        const cy = H * 0.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 30 + pulseEase * 28, 0, Math.PI * 2);
        ctx.strokeStyle = `${pal.ripple}${(0.65 * (1 - pulsePhase)).toFixed(2)})`;
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 28 + u * 18, 0, Math.PI * 2);
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.strokeStyle = pal.ring;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fillStyle = pal.ring;
        ctx.fill();

        const rPal = this._sampleLocalContrast(0.90, 0.5);
        const rx = W * 0.90;
        ctx.beginPath();
        ctx.moveTo(rx, H * 0.28);
        ctx.lineTo(rx, H * 0.72);
        ctx.strokeStyle = rPal.halo;
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = rPal.ringSoft;
        ctx.lineWidth = 3.2;
        ctx.stroke();
        const ky = H * (0.72 - u * 0.44);
        ctx.beginPath();
        ctx.arc(rx, ky, 13, 0, Math.PI * 2);
        ctx.fillStyle = rPal.knobFill;
        ctx.fill();
        ctx.strokeStyle = rPal.knobStroke;
        ctx.lineWidth = 2.8;
        ctx.stroke();
      } else if (kind === "portal") {
        const [cxu, cyu] = this.mech.center;
        const pal = this._sampleLocalContrast(cxu, cyu);
        const cx = cxu * W;
        const cy = cyu * H;
        ctx.beginPath();
        ctx.arc(cx, cy, 34 + pulseEase * 28, 0, Math.PI * 2);
        ctx.strokeStyle = `${pal.ripple}${(0.72 * (1 - pulsePhase)).toFixed(2)})`;
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = 6.5;
        ctx.stroke();
        ctx.strokeStyle = pal.ring;
        ctx.setLineDash([7, 5]);
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fillStyle = pal.ring;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  window.DreamOnCanvasMechanisms = DreamOnCanvasMechanisms;
})();
