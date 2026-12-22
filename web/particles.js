/* Pure-WebGL2 Feature-Matched Optimal-Transport Particle Morphing Engine. */
(() => {
  const PARTICLE_VS = `#version 300 es
  precision highp float;

  in vec2 a_srcUV;
  in vec2 a_dstUV;
  in float a_seed;

  out vec3 v_col;
  out float v_alpha;
  out float v_glow;

  uniform sampler2D u_tex0;
  uniform sampler2D u_tex1;
  uniform sampler2D u_depthTex0;
  uniform int u_hasDepth;
  uniform float u_alpha;
  uniform int u_trajMode; // 0=vortex, 1=wind, 2=implode, 3=ot_flow
  uniform vec2 u_pointer;
  uniform int u_pointerActive;
  uniform int u_pointerDown;
  uniform float u_canvasSize;

  vec2 uvToNDC(vec2 uv) {
    return vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  }

  void main() {
    float seed = a_seed;
    vec3 c0 = texture(u_tex0, a_srcUV).rgb;
    vec3 c1 = texture(u_tex1, a_dstUV).rgb;
    float d0 = u_hasDepth == 1 ? texture(u_depthTex0, a_srcUV).r : (1.0 - length(a_srcUV - 0.5));

    // Depth-staggered liftoff & landing so foreground lifts smoothly first
    float stagger = (1.0 - d0) * 0.16 + seed * 0.14;
    float p = clamp((u_alpha * 1.30 - stagger) / 0.70, 0.0, 1.0);
    float easeP = p * p * (3.0 - 2.0 * p);
    float mid = sin(p * 3.14159265);

    vec2 p0 = uvToNDC(a_srcUV);
    vec2 p1 = uvToNDC(a_dstUV);
    vec2 delta = p1 - p0;
    vec2 perp = vec2(-delta.y, delta.x);
    float arcDir = seed >= 0.5 ? 1.0 : -1.0;

    // Curved optimal-transport base path between color-matched source & target
    vec2 pos = mix(p0, p1, easeP) + perp * (0.18 * mid * arcDir);
    float zLift = mid * (0.22 + 0.48 * seed);

    if (u_trajMode == 0) {
      // 0: dust_vortex (spiral swirl along OT flow)
      float r = length(pos);
      float theta = mid * (1.8 + (1.2 - min(r, 1.2)) * 1.6) + (seed - 0.5) * 0.35 * mid;
      float cs = cos(theta);
      float sn = sin(theta);
      vec2 rot = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
      pos = mix(pos, rot * (1.0 + 0.08 * mid), mid * 0.85);
    } else if (u_trajMode == 1) {
      // 1: dust_wind (curl-like undulating wind ribbons)
      float wave1 = sin(pos.y * 4.2 + u_alpha * 6.2831 + seed * 2.5);
      float wave2 = cos(pos.x * 3.6 - u_alpha * 5.2 + d0 * 3.1);
      pos += vec2(0.28 * wave1 + 0.14 * mid, 0.20 * wave2) * mid;
    } else if (u_trajMode == 2) {
      // 2: dust_implode (gather near center then bloom into matched target)
      float collapse = exp(-pow((p - 0.46) / 0.20, 2.0));
      vec2 centerJitter = vec2(cos(seed * 6.2831), sin(seed * 6.2831)) * (0.08 + 0.22 * seed);
      pos = mix(pos, centerJitter, collapse * 0.82);
    } else {
      // 3: ot_flow (clean color-matched optimal transport ribbon stream)
      float ribbon = sin(dot(p0, vec2(3.1, 2.7)) + seed * 3.14159) * 0.12;
      pos += vec2(ribbon, -ribbon * 0.6) * mid;
    }

    // Interactive pointer physics: hover swirls nearby dust; hold-click attracts into vortex
    if (u_pointerActive == 1 && mid > 0.01) {
      vec2 toPtr = u_pointer - pos;
      float dist = length(toPtr) + 0.05;
      float falloff = exp(-dist * dist * 2.6) * mid;
      vec2 tang = vec2(-toPtr.y, toPtr.x) / dist;
      if (u_pointerDown == 1) {
        pos += (toPtr * 0.72 + tang * 0.55) * falloff * 0.85;
      } else {
        pos += (tang * 0.65 - toPtr * 0.28) * falloff * 0.40;
      }
    }

    float persp = 1.0 / (1.0 + zLift * 0.26);
    gl_Position = vec4(pos * persp, 0.0, 1.0);

    vec3 trueCol = mix(c0, c1, easeP);
    float lum = dot(trueCol, vec3(0.299, 0.587, 0.114));
    vec3 sheen = mix(vec3(0.65, 0.90, 1.0), vec3(1.0, 0.88, 0.58), seed);
    v_col = mix(trueCol, max(trueCol, sheen * (0.45 + 0.55 * lum)), mid * 0.26);
    v_glow = mid * (0.28 + 0.42 * lum);
    v_alpha = mix(1.0, 0.82 + 0.18 * seed, mid);

    // Full grid-covering point size at endpoints so brightness NEVER drops; shrinks into fine dust mid-flight
    float gridStep = max(u_canvasSize / 128.0, 2.0);
    float baseSize = gridStep * 1.65;
    float dustSize = gridStep * (0.85 + 0.45 * seed);
    gl_PointSize = mix(baseSize, dustSize, mid);
  }`;

  const PARTICLE_FS = `#version 300 es
  precision highp float;

  in vec3 v_col;
  in float v_alpha;
  in float v_glow;
  out vec4 outColor;

  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d);
    if (r2 > 0.25) discard;
    float edge = smoothstep(0.25, 0.09, r2);
    vec3 col = clamp(v_col * (1.0 + v_glow * 0.35), 0.0, 1.0);
    outColor = vec4(col, edge * v_alpha);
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

  function rgbKey(r, g, b, u, v) {
    const rf = r / 255.0;
    const gf = g / 255.0;
    const bf = b / 255.0;
    const maxC = Math.max(rf, gf, bf);
    const minC = Math.min(rf, gf, bf);
    const lum = 0.299 * rf + 0.587 * gf + 0.114 * bf;
    const sat = maxC > 1e-4 ? (maxC - minC) / maxC : 0.0;
    let hue = 0.0;
    if (sat > 0.08 && maxC - minC > 1e-4) {
      const d = maxC - minC;
      if (maxC === rf) hue = ((gf - bf) / d + (gf < bf ? 6 : 0)) / 6.0;
      else if (maxC === gf) hue = ((bf - rf) / d + 2) / 6.0;
      else hue = ((rf - gf) / d + 4) / 6.0;
    }
    // Quantized hue bucket + luminance + spatial tie-breaker for coherent color-block transport
    const hBucket = sat > 0.16 ? Math.floor(hue * 12.0) : 13;
    return hBucket * 10.0 + lum * 4.0 + (u * 0.5 + v * 0.5);
  }

  class DreamParticleMorph {
    constructor(gl) {
      this.gl = gl;
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, PARTICLE_VS));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, PARTICLE_FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog));
      }
      this.prog = prog;

      this.N = 128;
      this.count = this.N * this.N;
      this.pairCache = new Map();
      this.maxPairs = 16;

      this.sampleCanvas = (typeof document !== "undefined" && document.createElement)
        ? document.createElement("canvas")
        : null;
      if (this.sampleCanvas) {
        this.sampleCanvas.width = this.N;
        this.sampleCanvas.height = this.N;
        this.sampleCtx = this.sampleCanvas.getContext("2d", { willReadFrequently: true });
      }

      // Default identity grid VBO fallback
      const def = new Float32Array(this.count * 5);
      let p = 0;
      for (let j = 0; j < this.N; j++) {
        for (let i = 0; i < this.N; i++) {
          const u = (i + 0.5) / this.N;
          const v = (j + 0.5) / this.N;
          def[p++] = u;
          def[p++] = v;
          def[p++] = u;
          def[p++] = v;
          def[p++] = ((i * 73856093 ^ j * 19349663) >>> 0) % 1000 / 1000.0;
        }
      }
      this.defaultVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.defaultVbo);
      gl.bufferData(gl.ARRAY_BUFFER, def, gl.STATIC_DRAW);

      this.locSrc = gl.getAttribLocation(prog, "a_srcUV");
      this.locDst = gl.getAttribLocation(prog, "a_dstUV");
      this.locSeed = gl.getAttribLocation(prog, "a_seed");
      this.u = {
        tex0: gl.getUniformLocation(prog, "u_tex0"),
        tex1: gl.getUniformLocation(prog, "u_tex1"),
        depthTex0: gl.getUniformLocation(prog, "u_depthTex0"),
        hasDepth: gl.getUniformLocation(prog, "u_hasDepth"),
        alpha: gl.getUniformLocation(prog, "u_alpha"),
        trajMode: gl.getUniformLocation(prog, "u_trajMode"),
        pointer: gl.getUniformLocation(prog, "u_pointer"),
        pointerActive: gl.getUniformLocation(prog, "u_pointerActive"),
        pointerDown: gl.getUniformLocation(prog, "u_pointerDown"),
        canvasSize: gl.getUniformLocation(prog, "u_canvasSize"),
      };
    }

    _extractKeys(img) {
      const N = this.N;
      const keys = new Float32Array(this.count);
      if (!this.sampleCtx || !img || !img.width || !img.height) {
        for (let k = 0; k < this.count; k++) keys[k] = k;
        return keys;
      }
      this.sampleCtx.drawImage(img, 0, 0, N, N);
      const rgba = this.sampleCtx.getImageData(0, 0, N, N).data;
      let idx = 0;
      for (let j = 0; j < N; j++) {
        const v = (j + 0.5) / N;
        for (let i = 0; i < N; i++) {
          const u = (i + 0.5) / N;
          const off = idx * 4;
          keys[idx] = rgbKey(rgba[off], rgba[off + 1], rgba[off + 2], u, v);
          idx++;
        }
      }
      return keys;
    }

    getPairBuffer(pairKey, img0, img1) {
      if (!pairKey || !img0 || !img1 || !this.sampleCtx) {
        return this.defaultVbo;
      }
      if (this.pairCache.has(pairKey)) {
        const hit = this.pairCache.get(pairKey);
        this.pairCache.delete(pairKey);
        this.pairCache.set(pairKey, hit);
        return hit;
      }

      const N = this.N;
      const count = this.count;
      const keys0 = this._extractKeys(img0);
      const keys1 = this._extractKeys(img1);
      const idx0 = new Int32Array(count);
      const idx1 = new Int32Array(count);
      for (let k = 0; k < count; k++) {
        idx0[k] = k;
        idx1[k] = k;
      }
      idx0.sort((a, b) => keys0[a] - keys0[b]);
      idx1.sort((a, b) => keys1[a] - keys1[b]);

      const packed = new Float32Array(count * 5);
      for (let k = 0; k < count; k++) {
        const s = idx0[k];
        const d = idx1[k];
        const su = ((s % N) + 0.5) / N;
        const sv = (Math.floor(s / N) + 0.5) / N;
        const du = ((d % N) + 0.5) / N;
        const dv = (Math.floor(d / N) + 0.5) / N;
        const base = k * 5;
        packed[base] = su;
        packed[base + 1] = sv;
        packed[base + 2] = du;
        packed[base + 3] = dv;
        packed[base + 4] = (((s * 2654435761) >>> 0) % 1000) / 1000.0;
      }

      const gl = this.gl;
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);

      this.pairCache.set(pairKey, vbo);
      if (this.pairCache.size > this.maxPairs) {
        const oldestKey = this.pairCache.keys().next().value;
        const oldestVbo = this.pairCache.get(oldestKey);
        if (oldestVbo) gl.deleteBuffer(oldestVbo);
        this.pairCache.delete(oldestKey);
      }
      return vbo;
    }

    draw(tex0, tex1, depthTex0, hasDepth, alpha, trajMode, pointerNDC, pointerActive, pointerDown, canvasSize, pairVbo = null) {
      const gl = this.gl;
      gl.useProgram(this.prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, pairVbo || this.defaultVbo);

      const stride = 5 * 4;
      gl.enableVertexAttribArray(this.locSrc);
      gl.vertexAttribPointer(this.locSrc, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.locDst);
      gl.vertexAttribPointer(this.locDst, 2, gl.FLOAT, false, stride, 2 * 4);
      gl.enableVertexAttribArray(this.locSeed);
      gl.vertexAttribPointer(this.locSeed, 1, gl.FLOAT, false, stride, 4 * 4);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex0);
      gl.uniform1i(this.u.tex0, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex1);
      gl.uniform1i(this.u.tex1, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, depthTex0);
      gl.uniform1i(this.u.depthTex0, 2);

      gl.uniform1i(this.u.hasDepth, hasDepth ? 1 : 0);
      gl.uniform1f(this.u.alpha, alpha);
      gl.uniform1i(this.u.trajMode, trajMode);
      gl.uniform2f(this.u.pointer, pointerNDC[0], pointerNDC[1]);
      gl.uniform1i(this.u.pointerActive, pointerActive ? 1 : 0);
      gl.uniform1i(this.u.pointerDown, pointerDown ? 1 : 0);
      gl.uniform1f(this.u.canvasSize, canvasSize);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.POINTS, 0, this.count);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(this.locDst);
      gl.disableVertexAttribArray(this.locSeed);
    }
  }

  window.DreamParticleMorph = DreamParticleMorph;
})();
