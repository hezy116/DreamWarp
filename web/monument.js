/* Monument Valley Web Audio Pentatonic Music-Box / Marimba Chime Kit (zero dependencies). */
(() => {
  const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  const SNAP_CHORD_HZ = [523.25, 659.25, 783.99, 1174.66];

  class DreamMonumentKit {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastTickMs = 0;
    }

    _ensureCtx() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          this.ctx = new AC();
        } catch (_) {
          return null;
        }
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _playTone(freq, duration = 0.18, gainPeak = 0.06, delay = 0.0) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    setMuted(m) {
      this.muted = Boolean(m);
    }

    playTick(progress = 0.5) {
      const nowMs = performance.now();
      if (nowMs - this.lastTickMs < 65) return;
      this.lastTickMs = nowMs;
      const clamped = Math.max(0, Math.min(0.999, Number(progress) || 0));
      const idx = Math.floor(clamped * PENTATONIC_HZ.length);
      this._playTone(PENTATONIC_HZ[idx], 0.11, 0.045, 0.0);
    }

    playSnapChord() {
      SNAP_CHORD_HZ.forEach((hz, i) => {
        this._playTone(hz, 0.42, 0.055, i * 0.045);
      });
    }

    playGlassShatter() {
      [1318.5, 1760.0, 2093.0, 1567.98].forEach((hz, i) => {
        this._playTone(hz, 0.14, 0.04, i * 0.022);
      });
    }

    playWaterShimmer() {
      const nowMs = performance.now();
      if (nowMs - this.lastTickMs < 240) return;
      this.lastTickMs = nowMs;
      [659.25, 987.77].forEach((hz, i) => {
        this._playTone(hz, 0.24, 0.032, i * 0.05);
      });
    }

    playClueChime() {
      [783.99, 1046.5, 1318.5].forEach((hz, i) => {
        this._playTone(hz, 0.28, 0.05, i * 0.055);
      });
    }

    playSecretUnlock() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((hz, i) => {
        this._playTone(hz, 0.48, 0.055, i * 0.055);
      });
    }
  }

  window.DreamMonumentKit = DreamMonumentKit;
})();
