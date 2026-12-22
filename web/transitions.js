/* Interactive Feature-Driven Transitions: Mosaic Flip (click-shatter) & Paint-to-Reveal (glowing brush). */
(() => {
  const MOSAIC_VS = `#version 300 es
  precision highp float;

  in vec2 a_center; // tile center in UV [0, 1]
  in vec2 a_corner; // corner offset in UV
  in vec2 a_uv;     // vertex UV in [0, 1]
  in float a_seed;

  out vec2 v_uv;
  out vec2 v_local;
  out float v_flip;
  out float v_front;

  uniform float u_alpha;
  uniform vec2 u_epicenter;

  void main() {
    float dist = length(a_center - u_epicenter) / 1.415;
    float delay = dist * 0.45 + a_seed * 0.12;
    float p = clamp((u_alpha * 1.57 - delay) / 0.57, 0.0, 1.0);
    float ease = p * p * (3.0 - 2.0 * p);
    float theta = ease * 3.14159265;
    float cosT = cos(theta);
    float sinT = sin(theta);

    // Axis perpendicular to radial wave from epicenter
    vec2 dir = a_center - u_epicenter;
    float dl = length(dir);
    vec2 axis = dl > 1e-4 ? normalize(vec2(-dir.y, dir.x)) : vec2(0.0, 1.0);
    vec2 perp = vec2(-axis.y, axis.x);

    float cPar = dot(a_corner, axis);
    float cPerp = dot(a_corner, perp);
    float persp = 1.0 / (1.0 + sinT * 0.16);
    vec2 offset = (axis * cPar + perp * (cPerp * abs(cosT))) * persp;
    vec2 uvPos = a_center + offset;

    v_uv = a_uv;
    v_local = a_corner;
    v_flip = sinT;
    v_front = cosT >= 0.0 ? 1.0 : 0.0;

    gl_Position = vec4(uvPos.x * 2.0 - 1.0, 1.0 - uvPos.y * 2.0, 0.0, 1.0);
  }`;

  const MOSAIC_FS = `#version 300 es
  precision highp float;

  in vec2 v_uv;
  in vec2 v_local;
  in float v_flip;
  in float v_front;
  out vec4 outColor;

  uniform sampler2D u_tex0;
  uniform sampler2D u_tex1;

  void main() {
    vec4 col0 = texture(u_tex0, clamp(v_uv, 0.0, 1.0));
    vec4 col1 = texture(u_tex1, clamp(v_uv, 0.0, 1.0));
    vec3 base = mix(col1.rgb, col0.rgb, v_front);
    float edge = smoothstep(0.024, 0.036, max(abs(v_local.x), abs(v_local.y)));
    vec3 bevel = vec3(1.0, 0.88, 0.56) * v_flip * edge * 0.55;
    float shade = 1.0 - v_flip * 0.14;
    outColor = vec4(clamp(base * shade + bevel, 0.0, 1.0), 1.0);
  }`;

  const PAINT_VS = `#version 300 es
  precision highp float;
  in vec2 a_pos;
  out vec2 v_uv;
  void main() {
    v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }`;

  const PAINT_FS = `#version 300 es
  precision highp float;

  in vec2 v_uv;
  out vec4 outColor;

  uniform sampler2D u_tex0;
  uniform sampler2D u_tex1;
  uniform sampler2D u_maskTex;
  uniform float u_alpha;
  uniform float u_time;

  void main() {
    float painted = texture(u_maskTex, v_uv).r;
    // Organic auto-brush ribbon sweep coupled with u_alpha so auto-play also tears beautifully
    float wave = sin(v_uv.y * 7.5 + u_time * 1.4) * 0.08 + cos(v_uv.x * 5.0) * 0.05;
    float sweep = smoothstep(u_alpha * 1.24 - 0.18, u_alpha * 1.24 - 0.02, v_uv.x + wave);
    float autoMask = 1.0 - sweep;
    float m = clamp(max(painted, autoMask), 0.0, 1.0);

    vec3 c0 = texture(u_tex0, v_uv).rgb;
    vec3 c1 = texture(u_tex1, v_uv).rgb;
    float rim = exp(-pow((m - 0.5) * 9.0, 2.0));
    vec3 rimCol = mix(c0, c1, 0.5) * 1.35 + vec3(0.45, 0.85, 1.0) * 0.45;
    vec3 col = mix(c0, c1, smoothstep(0.35, 0.65, m));
    col = mix(col, clamp(rimCol, 0.0, 1.0), rim * 0.75);
    outColor = vec4(col, 1.0);
  }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  class DreamFeatureTransitions {
    constructor(gl) {
      this.gl = gl;

      // 1) Mosaic Flip program + 16x16 stained-glass tile mesh
      this.mosaicProg = gl.createProgram();
      gl.attachShader(this.mosaicProg, compile(gl, gl.VERTEX_SHADER, MOSAIC_VS));
      gl.attachShader(this.mosaicProg, compile(gl, gl.FRAGMENT_SHADER, MOSAIC_FS));
      gl.linkProgram(this.mosaicProg);
      if (!gl.getProgramParameter(this.mosaicProg, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(this.mosaicProg));
      }

      const G = 16;
      const verts = [];
      const step = 1.0 / G;
      const corners = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [0.5, 0.5],
      ];
      for (let j = 0; j < G; j++) {
        for (let i = 0; i < G; i++) {
          const cx = (i + 0.5) * step;
          const cy = (j + 0.5) * step;
          const seed = (((i * 73856093) ^ (j * 19349663)) >>> 0) % 1000 / 1000.0;
          for (const [ox, oy] of corners) {
            const dx = ox * step;
            const dy = oy * step;
            verts.push(cx, cy, dx, dy, cx + dx, cy + dy, seed);
          }
        }
      }
      this.mosaicCount = verts.length / 7;
      this.mosaicVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mosaicVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

      this.mLoc = {
        center: gl.getAttribLocation(this.mosaicProg, "a_center"),
        corner: gl.getAttribLocation(this.mosaicProg, "a_corner"),
        uv: gl.getAttribLocation(this.mosaicProg, "a_uv"),
        seed: gl.getAttribLocation(this.mosaicProg, "a_seed"),
        tex0: gl.getUniformLocation(this.mosaicProg, "u_tex0"),
        tex1: gl.getUniformLocation(this.mosaicProg, "u_tex1"),
        alpha: gl.getUniformLocation(this.mosaicProg, "u_alpha"),
        epicenter: gl.getUniformLocation(this.mosaicProg, "u_epicenter"),
      };
      this.epicenter = [0.5, 0.5];

      // 2) Paint-to-Reveal program + 256x256 interactive brush mask
      this.paintProg = gl.createProgram();
      gl.attachShader(this.paintProg, compile(gl, gl.VERTEX_SHADER, PAINT_VS));
      gl.attachShader(this.paintProg, compile(gl, gl.FRAGMENT_SHADER, PAINT_FS));
      gl.linkProgram(this.paintProg);
      if (!gl.getProgramParameter(this.paintProg, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(this.paintProg));
      }
      this.paintVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paintVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      this.pLoc = {
        pos: gl.getAttribLocation(this.paintProg, "a_pos"),
        tex0: gl.getUniformLocation(this.paintProg, "u_tex0"),
        tex1: gl.getUniformLocation(this.paintProg, "u_tex1"),
        maskTex: gl.getUniformLocation(this.paintProg, "u_maskTex"),
        alpha: gl.getUniformLocation(this.paintProg, "u_alpha"),
        time: gl.getUniformLocation(this.paintProg, "u_time"),
      };

      this.maskCanvas = (typeof document !== "undefined" && document.createElement)
        ? document.createElement("canvas")
        : null;
      if (this.maskCanvas) {
        this.maskCanvas.width = 256;
        this.maskCanvas.height = 256;
        this.maskCtx = this.maskCanvas.getContext("2d");
      }
      this.maskTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.maskDirty = false;
      this.covGrid = new Uint8Array(256);
      this.covCount = 0;
    }

    setEpicenter(u, v) {
      this.epicenter = [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v))];
    }

    resetMask() {
      this.covGrid.fill(0);
      this.covCount = 0;
      if (!this.maskCtx) return;
      this.maskCtx.fillStyle = "#000000";
      this.maskCtx.fillRect(0, 0, 256, 256);
      this.maskDirty = true;
    }

    getCoverage() {
      return this.covCount / 256.0;
    }

    paintAt(u, v, radius = 0.10) {
      const cu = Math.max(0, Math.min(1, u));
      const cv = Math.max(0, Math.min(1, v));
      for (let gj = 0; gj < 16; gj++) {
        for (let gi = 0; gi < 16; gi++) {
          const idx = gj * 16 + gi;
          if (this.covGrid[idx]) continue;
          const dx = (gi + 0.5) / 16 - cu;
          const dy = (gj + 0.5) / 16 - cv;
          if (dx * dx + dy * dy <= radius * radius) {
            this.covGrid[idx] = 1;
            this.covCount++;
          }
        }
      }
      if (!this.maskCtx) return;
      const x = cu * 256;
      const y = cv * 256;
      const r = radius * 256;
      const grad = this.maskCtx.createRadialGradient(x, y, r * 0.25, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      this.maskCtx.fillStyle = grad;
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, r, 0, Math.PI * 2);
      this.maskCtx.fill();
      this.maskDirty = true;
    }

    drawMosaic(tex0, tex1, alpha) {
      const gl = this.gl;
      gl.useProgram(this.mosaicProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mosaicVbo);
      const stride = 7 * 4;
      gl.enableVertexAttribArray(this.mLoc.center);
      gl.vertexAttribPointer(this.mLoc.center, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.mLoc.corner);
      gl.vertexAttribPointer(this.mLoc.corner, 2, gl.FLOAT, false, stride, 2 * 4);
      gl.enableVertexAttribArray(this.mLoc.uv);
      gl.vertexAttribPointer(this.mLoc.uv, 2, gl.FLOAT, false, stride, 4 * 4);
      gl.enableVertexAttribArray(this.mLoc.seed);
      gl.vertexAttribPointer(this.mLoc.seed, 1, gl.FLOAT, false, stride, 6 * 4);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex0);
      gl.uniform1i(this.mLoc.tex0, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex1);
      gl.uniform1i(this.mLoc.tex1, 1);
      gl.uniform1f(this.mLoc.alpha, alpha);
      gl.uniform2f(this.mLoc.epicenter, this.epicenter[0], this.epicenter[1]);

      gl.drawArrays(gl.TRIANGLES, 0, this.mosaicCount);
      gl.disableVertexAttribArray(this.mLoc.center);
      gl.disableVertexAttribArray(this.mLoc.corner);
      gl.disableVertexAttribArray(this.mLoc.uv);
      gl.disableVertexAttribArray(this.mLoc.seed);
    }

    drawPaint(tex0, tex1, alpha, timeSec) {
      const gl = this.gl;
      if (this.maskDirty && this.maskCanvas) {
        gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.maskCanvas);
        this.maskDirty = false;
      }

      gl.useProgram(this.paintProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paintVbo);
      gl.enableVertexAttribArray(this.pLoc.pos);
      gl.vertexAttribPointer(this.pLoc.pos, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex0);
      gl.uniform1i(this.pLoc.tex0, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex1);
      gl.uniform1i(this.pLoc.tex1, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(this.pLoc.maskTex, 2);
      gl.uniform1f(this.pLoc.alpha, alpha);
      gl.uniform1f(this.pLoc.time, timeSec);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  window.DreamFeatureTransitions = DreamFeatureTransitions;
})();
