/* Route A: Pure-WebGL2 3D Dream Space Explorer (Depth-Unprojected Mesh + Skybox + Particles). */
(() => {
  const SKY_VS = `#version 300 es
  precision highp float;
  in vec2 a_pos;
  out vec2 v_ndc;
  void main() {
    v_ndc = a_pos;
    gl_Position = vec4(a_pos, 0.999, 1.0);
  }`;

  const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 v_ndc;
  out vec4 outColor;
  uniform mat4 u_invViewProj;
  uniform float u_time;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec4 farPt = u_invViewProj * vec4(v_ndc, 1.0, 1.0);
    vec3 dir = normalize(farPt.xyz / max(farPt.w, 1e-4));
    float elev = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 deep = vec3(0.02, 0.03, 0.08);
    vec3 mid = vec3(0.06, 0.11, 0.24);
    vec3 glow = vec3(0.16, 0.22, 0.42);
    vec3 col = mix(deep, mid, smoothstep(0.15, 0.65, elev));
    float nebula = sin(dir.x * 3.5 + u_time * 0.15) * cos(dir.z * 3.1 - u_time * 0.1) * 0.5 + 0.5;
    col = mix(col, glow, nebula * 0.28);

    vec3 cell = floor(dir * 140.0);
    float s = hash(cell);
    if (s > 0.985) {
      float twinkle = 0.65 + 0.35 * sin(u_time * 2.4 + s * 100.0);
      col += vec3(0.85, 0.92, 1.0) * twinkle * smoothstep(0.985, 1.0, s) * 1.3;
    }
    outColor = vec4(col, 1.0);
  }`;

  const MESH_VS = `#version 300 es
  precision highp float;
  in vec2 a_uv;
  out vec2 v_uv;
  out float v_depth;
  out float v_dist;
  uniform sampler2D u_depthTex;
  uniform mat4 u_mvp;
  uniform float u_relief;

  void main() {
    v_uv = a_uv;
    float d = texture(u_depthTex, a_uv).r;
    v_depth = d;
    // Unproject image onto a curved dream chamber relief (near = closer to camera, far = deeper)
    float z = -1.35 - (1.0 - d) * u_relief;
    float spread = 1.0 + (1.0 - d) * (0.28 * u_relief);
    vec3 pos = vec3((a_uv.x * 2.0 - 1.0) * spread * 1.32, (1.0 - a_uv.y * 2.0) * spread * 1.32, z);
    v_dist = length(pos);
    gl_Position = u_mvp * vec4(pos, 1.0);
  }`;

  const MESH_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  in float v_depth;
  in float v_dist;
  out vec4 outColor;
  uniform sampler2D u_rgbTex;
  uniform sampler2D u_depthTex;
  uniform float u_fog;

  void main() {
    vec3 rgb = texture(u_rgbTex, v_uv).rgb;
    float eps = 1.0 / 256.0;
    float dL = texture(u_depthTex, clamp(v_uv - vec2(eps, 0.0), 0.0, 1.0)).r;
    float dR = texture(u_depthTex, clamp(v_uv + vec2(eps, 0.0), 0.0, 1.0)).r;
    float dU = texture(u_depthTex, clamp(v_uv - vec2(0.0, eps), 0.0, 1.0)).r;
    float dD = texture(u_depthTex, clamp(v_uv + vec2(0.0, eps), 0.0, 1.0)).r;
    float grad = abs(dR - dL) + abs(dD - dU);
    // Soften steep depth cliffs and outer perimeter into dream mist so edges never look torn
    float cliffMist = smoothstep(0.07, 0.28, grad) * 0.72;
    float edgeFade = smoothstep(0.0, 0.09, min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y)));
    float distMist = clamp((1.0 - exp(-v_dist * 0.12 * u_fog)), 0.0, 0.75);
    float mist = clamp(max(cliffMist, distMist) * 0.85, 0.0, 0.92);
    vec3 fogCol = vec3(0.04, 0.07, 0.15);
    vec3 col = mix(rgb, fogCol, mist);
    col = mix(fogCol, col, edgeFade);
    outColor = vec4(col, 1.0);
  }`;

  const PARTICLE_VS = `#version 300 es
  precision highp float;
  in vec3 a_seed;
  out float v_alpha;
  uniform mat4 u_mvp;
  uniform float u_time;

  void main() {
    vec3 p = a_seed;
    p.x += sin(u_time * 0.45 + a_seed.z * 5.0) * 0.18;
    p.y += mod(u_time * 0.08 + a_seed.y + 1.5, 3.0) - 1.5 - a_seed.y;
    v_alpha = 0.35 + 0.45 * sin(u_time * 1.8 + a_seed.x * 11.0);
    gl_Position = u_mvp * vec4(p, 1.0);
    gl_PointSize = clamp(18.0 / max(gl_Position.w, 0.2), 2.0, 7.0);
  }`;

  const PARTICLE_FS = `#version 300 es
  precision highp float;
  in float v_alpha;
  out vec4 outColor;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = dot(d, d);
    if (r > 0.25) discard;
    float soft = 1.0 - r * 4.0;
    outColor = vec4(0.65, 0.88, 1.0, soft * clamp(v_alpha, 0.1, 0.85));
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

  function link(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    return p;
  }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4Invert(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (Math.abs(det) < 1e-8) return inv;
    det = 1.0 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }

  function mat4View(camPos, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    // Forward direction from yaw/pitch (looking toward -Z when yaw=0, pitch=0)
    const fx = sy * cp, fy = sp, fz = -cy * cp;
    const rx = cy, ry = 0, rz = sy;
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;
    const px = camPos[0], py = camPos[1], pz = camPos[2];
    return new Float32Array([
      rx, ux, -fx, 0,
      ry, uy, -fy, 0,
      rz, uz, -fz, 0,
      -(rx * px + ry * py + rz * pz),
      -(ux * px + uy * py + uz * pz),
      (fx * px + fy * py + fz * pz),
      1,
    ]);
  }

  class DreamExplore3D {
    constructor(canvas, onExit) {
      this.canvas = canvas;
      this.onExit = onExit;
      this.gl = canvas.getContext("webgl2", { antialias: true });
      this.active = false;
      this.rafId = null;
      this.relief = 1.15;
      this.fog = 0.85;
      this.keys = new Set();
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this.resetCamera();
      if (!this.gl) return;
      this._initGL();
      this._bindEvents();
    }

    _initGL() {
      const gl = this.gl;
      this.skyProg = link(gl, SKY_VS, SKY_FS);
      this.meshProg = link(gl, MESH_VS, MESH_FS);
      this.partProg = link(gl, PARTICLE_VS, PARTICLE_FS);

      // Fullscreen quad for skybox
      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

      // 160x160 grid for 3D depth-displaced mesh
      const N = 160;
      const uvs = new Float32Array((N + 1) * (N + 1) * 2);
      let p = 0;
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          uvs[p++] = i / N;
          uvs[p++] = j / N;
        }
      }
      const indices = new Uint32Array(N * N * 6);
      let ip = 0;
      const stride = N + 1;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = j * stride + i;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices[ip++] = a; indices[ip++] = c; indices[ip++] = b;
          indices[ip++] = b; indices[ip++] = c; indices[ip++] = d;
        }
      }
      this.meshIndexCount = ip;
      this.meshVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.meshVBO);
      gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
      this.meshIBO = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.meshIBO);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

      // 320 floating dream particles
      this.particleCount = 320;
      const seeds = new Float32Array(this.particleCount * 3);
      for (let i = 0; i < this.particleCount; i++) {
        seeds[i * 3 + 0] = (Math.random() - 0.5) * 4.2;
        seeds[i * 3 + 1] = (Math.random() - 0.5) * 2.8;
        seeds[i * 3 + 2] = -0.3 - Math.random() * 3.4;
      }
      this.partVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVBO);
      gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

      // Textures
      this.rgbTex = this._makeSolidTex([20, 30, 50, 255]);
      this.depthTex = this._makeSolidTex([128, 128, 128, 255]);
    }

    _makeSolidTex(rgba) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    _loadImageToTex(src, tex) {
      return new Promise((resolve) => {
        if (!src) return resolve(false);
        const img = new Image();
        if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
        img.onload = () => {
          const gl = this.gl;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = src;
      });
    }

    _bindEvents() {
      const c = this.canvas;
      this._onKeyDown = (e) => {
        if (!this.active) return;
        const k = e.key.toLowerCase();
        if (k === "escape") {
          e.preventDefault();
          this.close();
          if (this.onExit) this.onExit();
          return;
        }
        if (k === "r") {
          this.resetCamera();
          return;
        }
        if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) {
          e.preventDefault();
          this.keys.add(k);
        }
      };
      this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
      this._onPointerDown = (e) => {
        if (!this.active) return;
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        c.setPointerCapture(e.pointerId);
      };
      this._onPointerMove = (e) => {
        if (!this.active || !this.dragging) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.yaw += dx * 0.0055;
        this.pitch = Math.max(-1.15, Math.min(1.15, this.pitch - dy * 0.0055));
      };
      this._onPointerUp = () => { this.dragging = false; };
      this._onWheel = (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.camPos[2] = Math.max(-1.25, Math.min(1.35, this.camPos[2] + e.deltaY * 0.0012));
      };

      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      c.addEventListener("pointerdown", this._onPointerDown);
      c.addEventListener("pointermove", this._onPointerMove);
      c.addEventListener("pointerup", this._onPointerUp);
      c.addEventListener("pointercancel", this._onPointerUp);
      c.addEventListener("wheel", this._onWheel, { passive: false });
    }

    resetCamera() {
      this.camPos = [0.0, 0.0, 0.45];
      this.yaw = 0.0;
      this.pitch = 0.0;
    }

    setRelief(v) { this.relief = Math.max(0.2, Math.min(2.4, Number(v) || 1.15)); }
    setFog(v) { this.fog = Math.max(0.0, Math.min(2.0, Number(v) || 0.85)); }
    isActive() { return this.active; }

    async open(rgbSrc, depthSrc) {
      if (!this.gl) return;
      this.resetCamera();
      await Promise.all([
        this._loadImageToTex(rgbSrc, this.rgbTex),
        this._loadImageToTex(depthSrc, this.depthTex),
      ]);
      this.active = true;
      this.lastTick = performance.now();
      const loop = (now) => {
        if (!this.active) return;
        const dt = Math.min(0.05, (now - this.lastTick) / 1000.0);
        this.lastTick = now;
        this._step(dt);
        this._draw(now * 0.001);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    close() {
      this.active = false;
      this.keys.clear();
      this.dragging = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _step(dt) {
      const spd = 1.15 * dt;
      const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = Math.sin(this.yaw);
      if (this.keys.has("w") || this.keys.has("arrowup")) {
        this.camPos[0] += fx * spd; this.camPos[2] += fz * spd;
      }
      if (this.keys.has("s") || this.keys.has("arrowdown")) {
        this.camPos[0] -= fx * spd; this.camPos[2] -= fz * spd;
      }
      if (this.keys.has("a") || this.keys.has("arrowleft")) {
        this.camPos[0] -= rx * spd; this.camPos[2] -= rz * spd;
      }
      if (this.keys.has("d") || this.keys.has("arrowright")) {
        this.camPos[0] += rx * spd; this.camPos[2] += rz * spd;
      }
      this.camPos[0] = Math.max(-1.45, Math.min(1.45, this.camPos[0]));
      this.camPos[1] = Math.max(-0.85, Math.min(0.85, this.camPos[1]));
      this.camPos[2] = Math.max(-1.15, Math.min(1.45, this.camPos[2]));
    }

    _draw(tSec) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.02, 0.03, 0.07, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const proj = mat4Perspective(1.05, this.canvas.width / Math.max(this.canvas.height, 1), 0.08, 40.0);
      const view = mat4View(this.camPos, this.yaw, this.pitch);
      const mvp = mat4Mul(proj, view);
      const invVP = mat4Invert(mvp);

      // 1. Skybox
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.skyProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      const skyPos = gl.getAttribLocation(this.skyProg, "a_pos");
      gl.enableVertexAttribArray(skyPos);
      gl.vertexAttribPointer(skyPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, "u_invViewProj"), false, invVP);
      gl.uniform1f(gl.getUniformLocation(this.skyProg, "u_time"), tSec);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 2. 3D Depth-Unprojected Mesh
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(this.meshProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.meshVBO);
      const uvLoc = gl.getAttribLocation(this.meshProg, "a_uv");
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.meshIBO);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.rgbTex);
      gl.uniform1i(gl.getUniformLocation(this.meshProg, "u_rgbTex"), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
      gl.uniform1i(gl.getUniformLocation(this.meshProg, "u_depthTex"), 1);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, "u_mvp"), false, mvp);
      gl.uniform1f(gl.getUniformLocation(this.meshProg, "u_relief"), this.relief);
      gl.uniform1f(gl.getUniformLocation(this.meshProg, "u_fog"), this.fog);
      gl.drawElements(gl.TRIANGLES, this.meshIndexCount, gl.UNSIGNED_INT, 0);

      // 3. Floating particles
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(this.partProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVBO);
      const seedLoc = gl.getAttribLocation(this.partProg, "a_seed");
      gl.enableVertexAttribArray(seedLoc);
      gl.vertexAttribPointer(seedLoc, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.partProg, "u_mvp"), false, mvp);
      gl.uniform1f(gl.getUniformLocation(this.partProg, "u_time"), tSec);
      gl.drawArrays(gl.POINTS, 0, this.particleCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    dispose() {
      this.close();
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
    }
  }

  window.DreamExplore3D = DreamExplore3D;
})();
