/* Freeform Buttonless Branching: Magic Lens Gaze-to-Branch + Freehand Draw-a-Portal Lasso. */
(() => {
  class DreamFreeformInteract {
    constructor(canvas, monumentKit = null) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.monumentKit = monumentKit;
      this.choices = [];
      this.onSelect = null;
      this.pointerUV = [0.5, 0.5];
      this.pointerActive = false;
      this.hoveredIdx = -1;
      this.dwellSec = 0;
      this.dwellTargetSec = 1.15;
      this.lastTickStep = -1;
      this.drawing = false;
      this.strokePts = [];
      this.flashEffect = null; // { x, y, r, age }
      this._bindEvents();
    }

    _toUV(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
      const v = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(rect.height, 1)));
      return [u, v];
    }

    _bindEvents() {
      const c = this.canvas;
      c.addEventListener("contextmenu", (e) => e.preventDefault());
      c.addEventListener("pointerdown", (e) => {
        if (!this.choices.length) return;
        const [u, v] = this._toUV(e.clientX, e.clientY);
        this.pointerUV = [u, v];
        this.pointerActive = true;
        if (e.button === 2) {
          this.drawing = false;
          return;
        }
        this.drawing = true;
        this.strokePts = [{ u, v }];
        c.setPointerCapture(e.pointerId);
      });

      c.addEventListener("pointermove", (e) => {
        const [u, v] = this._toUV(e.clientX, e.clientY);
        this.pointerUV = [u, v];
        this.pointerActive = true;
        if (this.drawing) {
          this.strokePts.push({ u, v });
          if (this.strokePts.length > 160) this.strokePts.shift();
        }
      });

      const finishStroke = () => {
        if (!this.drawing) return;
        this.drawing = false;
        const pts = this.strokePts;
        this.strokePts = [];
        if (!this.choices.length || pts.length < 4) return;
        let minU = 1, maxU = 0, minV = 1, maxV = 0, sumU = 0, sumV = 0;
        for (const p of pts) {
          minU = Math.min(minU, p.u);
          maxU = Math.max(maxU, p.u);
          minV = Math.min(minV, p.v);
          maxV = Math.max(maxV, p.v);
          sumU += p.u;
          sumV += p.v;
        }
        const spanPx = ((maxU - minU) + (maxV - minV)) * this.canvas.width;
        if (spanPx < 36) return;
        const cu = sumU / pts.length;
        const cv = sumV / pts.length;

        let bestIdx = -1;
        let bestDist = 999;
        this.choices.forEach((ch, idx) => {
          if (!Array.isArray(ch.region)) return;
          const d = Math.hypot(cu - ch.region[0], cv - ch.region[1]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        });
        if (bestIdx >= 0 && (bestDist <= 0.42 || this.choices.length > 0)) {
          const chosen = this.choices[bestIdx];
          this.flashEffect = {
            x: cu * this.canvas.width,
            y: cv * this.canvas.height,
            r: 18,
            age: 0,
          };
          if (this.monumentKit) this.monumentKit.playSnapChord();
          const cb = this.onSelect;
          this.clear();
          if (cb) cb(chosen);
        }
      };

      c.addEventListener("pointerup", finishStroke);
      c.addEventListener("pointercancel", finishStroke);
      c.addEventListener("pointerleave", () => {
        this.pointerActive = false;
        this.hoveredIdx = -1;
        this.dwellSec = 0;
      });
    }

    setChoices(choices, onSelect) {
      this.choices = Array.isArray(choices) ? choices : [];
      this.onSelect = onSelect;
      this.hoveredIdx = -1;
      this.dwellSec = 0;
      this.drawing = false;
      this.strokePts = [];
      this.canvas.classList.remove("hidden");
    }

    clear() {
      this.choices = [];
      this.onSelect = null;
      this.hoveredIdx = -1;
      this.dwellSec = 0;
      this.drawing = false;
      this.strokePts = [];
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.classList.add("hidden");
    }

    step(dt, nowSec, lensActive = false) {
      if (!this.choices.length && !this.flashEffect) return;
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Draw subtle clue rings at spatial anchors
      let newHover = -1;
      let minHoverDist = 0.17;
      this.choices.forEach((ch, idx) => {
        if (!Array.isArray(ch.region)) return;
        const [rx, ry] = ch.region;
        const dPtr = this.pointerActive ? Math.hypot(this.pointerUV[0] - rx, this.pointerUV[1] - ry) : 999;
        if (dPtr < minHoverDist) {
          minHoverDist = dPtr;
          newHover = idx;
        }
        const x = rx * W;
        const y = ry * H;
        const pulse = 1.0 + 0.14 * Math.sin(nowSec * 3.2 + idx * 1.7);
        const nearBoost = dPtr < 0.28 ? 1.0 : 0.45;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 24 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.42 * nearBoost})`;
        ctx.lineWidth = 2.0;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(253, 230, 138, ${0.75 * nearBoost})`;
        ctx.fill();

        if (dPtr < 0.30 && ch.label) {
          ctx.font = "600 13px sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(248, 250, 252, 0.92)";
          ctx.shadowColor = "rgba(2, 6, 23, 0.95)";
          ctx.shadowBlur = 6;
          ctx.fillText(ch.label, x, y - 34);
        }
        ctx.restore();
      });

      // Gaze dwell charging (paused whenever Magic Lens is active so inspection never auto-triggers)
      if (!this.drawing && !lensActive && newHover >= 0) {
        if (newHover !== this.hoveredIdx) {
          this.hoveredIdx = newHover;
          this.dwellSec = 0;
          this.lastTickStep = -1;
        }
        this.dwellSec += dt;
        const frac = Math.min(1.0, this.dwellSec / this.dwellTargetSec);
        const step = Math.floor(frac * 5);
        if (step !== this.lastTickStep && this.monumentKit) {
          this.lastTickStep = step;
          this.monumentKit.playTick(frac);
        }
        const px = this.pointerUV[0] * W;
        const py = this.pointerUV[1] * H;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 32, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
        ctx.strokeStyle = "rgba(253, 230, 138, 0.95)";
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();

        if (this.dwellSec >= this.dwellTargetSec) {
          const chosen = this.choices[newHover];
          if (this.monumentKit) this.monumentKit.playSnapChord();
          const cb = this.onSelect;
          this.clear();
          if (cb) cb(chosen);
          return;
        }
      } else {
        this.hoveredIdx = -1;
        this.dwellSec = 0;
      }

      // Draw freehand glowing portal lasso stroke
      if (this.drawing && this.strokePts.length >= 2) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(this.strokePts[0].u * W, this.strokePts[0].v * H);
        for (let i = 1; i < this.strokePts.length; i++) {
          ctx.lineTo(this.strokePts[i].u * W, this.strokePts[i].v * H);
        }
        ctx.strokeStyle = "rgba(125, 211, 252, 0.92)";
        ctx.shadowColor = "rgba(253, 230, 138, 0.9)";
        ctx.shadowBlur = 12;
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();
      }

      // Portal burst ring feedback
      if (this.flashEffect) {
        this.flashEffect.age += dt;
        const f = this.flashEffect;
        const alpha = Math.max(0, 1.0 - f.age * 2.2);
        if (alpha <= 0) {
          this.flashEffect = null;
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r + f.age * 220, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(253, 230, 138, ${alpha})`;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  window.DreamFreeformInteract = DreamFreeformInteract;
})();
