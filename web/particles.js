/* True Color-Bucket Move / Replicate (Split) / Vanish (Dim) Particle Reassembly Engine (Zero Cross-Fade Backdrop). */
(() => {
  const PARTICLE_VS = `#version 300 es
  precision highp float;

  in vec2 a_srcUV;
  in vec2 a_dstUV;
  in float a_seed;
  in float a_role; // 0.0 = move, 1.0 = vanish/dim, 2.0 = replicate/split

  out vec3 v_col;
  out float v_alpha;
  out float v_mid;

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
    float role = a_role;
    vec3 c0 = texture(u_tex0, a_srcUV).rgb;
    vec3 c1 = texture(u_tex1, a_dstUV).rgb;
    float d0 = u_hasDepth == 1 ? texture(u_depthTex0, a_srcUV).r : (1.0 - length(a_srcUV - 0.5));

    float stagger = (1.0 - d0) * 0.14 + seed * 0.12;
    float p = clamp((u_alpha * 1.26 - stagger) / 0.74, 0.0, 1.0);
    float easeP = p * p * (3.0 - 2.0 * p);
    float mid = sin(p * 3.14159265);

    vec2 p0 = uvToNDC(a_srcUV);
    vec2 p1 = uvToNDC(a_dstUV);
    vec2 delta = p1 - p0;
    vec2 perp = vec2(-delta.y, delta.x);
    float arcDir = seed >= 0.5 ? 1.0 : -1.0;

    vec2 pos = mix(p0, p1, easeP) + perp * (0.16 * mid * arcDir);
    float zLift = mid * (0.20 + 0.45 * seed);

    if (role > 0.5 && role < 1.5) {
      // Vanish/dim excess source pixels: drift outward & slightly upward as fading embers
      vec2 outDir = normalize(p0 + vec2(cos(seed * 6.2831), sin(seed * 6.2831)) * 0.25 + vec2(1e-4));
      pos = p0 + outDir * (0.32 * easeP) + vec2(0.0, 0.14 * easeP);
    }

    if (u_trajMode == 0) {
      float r = length(pos);
      float theta = mid * (1.6 + (1.2 - min(r, 1.2)) * 1.4) + (seed - 0.5) * 0.30 * mid;
      float cs = cos(theta);
      float sn = sin(theta);
      vec2 rot = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
      pos = mix(pos, rot * (1.0 + 0.06 * mid), mid * 0.80);
    } else if (u_trajMode == 1) {
      float wave1 = sin(pos.y * 4.2 + u_alpha * 6.2831 + seed * 2.5);
      float wave2 = cos(pos.x * 3.6 - u_alpha * 5.2 + d0 * 3.1);
      pos += vec2(0.24 * wave1 + 0.12 * mid, 0.18 * wave2) * mid;
    } else if (u_trajMode == 2) {
      float collapse = exp(-pow((p - 0.46) / 0.20, 2.0));
      vec2 centerJitter = vec2(cos(seed * 6.2831), sin(seed * 6.2831)) * (0.07 + 0.20 * seed);
      pos = mix(pos, centerJitter, collapse * 0.78);
    } else {
      float ribbon = sin(dot(p0, vec2(3.1, 2.7)) + seed * 3.14159) * 0.10;
      pos += vec2(ribbon, -ribbon * 0.5) * mid;
    }

    // Interactive pointer physics: hover swirls nearby dust; hold-left-click attracts into vortex
    if (u_pointerActive == 1 && mid > 0.01) {
      vec2 toPtr = u_pointer - pos;
      float dist = length(toPtr) + 0.05;
      float falloff = exp(-dist * dist * 2.6) * mid;
      vec2 tang = vec2(-toPtr.y, toPtr.x) / dist;
      if (u_pointerDown == 1) {
        pos += (toPtr * 0.75 + tang * 0.55) * falloff * 0.88;
      } else {
        pos += (tang * 0.65 - toPtr * 0.25) * falloff * 0.42;
      }
    }

    float persp = 1.0 / (1.0 + zLift * 0.25);
    gl_Position = vec4(pos * persp, 0.0, 1.0);

    vec3 trueCol = (role > 0.5 && role < 1.5) ? c0 : ((role > 1.5) ? mix(c0, c1, smoothstep(0.15, 0.65, p)) : mix(c0, c1, easeP));
    v_col = clamp(trueCol * (1.0 + mid * 0.65), 0.0, 1.0);
    v_mid = mid;

    if (role > 0.5 && role < 1.5) {
      // Vanish/dim particle
      v_alpha = 1.0 - smoothstep(0.18, 0.78, p);
    } else if (role > 1.5) {
      // Replicate/split particle: hidden behind parent at p=0, splits out & arrives 100% solid at p=1
      v_alpha = smoothstep(0.10, 0.42, p);
    } else {
      // Move particle: 100% solid at endpoints, slightly luminous dust mid-flight
      v_alpha = mix(1.0, 0.88 + 0.12 * seed, mid);
    }

    float cellPx = max(u_canvasSize / 256.0, 2.0);
    float solidSize = cellPx * 1.15;
    float dustSize = (1.45 + 1.10 * seed) * (u_canvasSize / 768.0);
    if (role > 0.5 && role < 1.5) {
      gl_PointSize = mix(solidSize, 0.6, smoothstep(0.15, 0.85, p));
    } else if (role > 1.5) {
      gl_PointSize = mix(dustSize, solidSize, smoothstep(0.75, 1.0, p));
    } else {
      gl_PointSize = mix(solidSize, dustSize, mid);
    }
  }`;

  const PARTICLE_FS = `#version 300 es
  precision highp float;

  in vec3 v_col;
  in float v_alpha;
  in float v_mid;
  out vec4 outColor;

  void main() {
    if (v_alpha <= 0.005) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d);
    // Solid gapless square micro-pixel at endpoints (v_mid -> 0); glowing circular dust speck mid-flight (v_mid -> 1)
    if (v_mid > 0.15 && r2 > 0.25) discard;
    float disc = smoothstep(0.25, 0.04, r2);
    float shape = mix(1.0, disc, smoothstep(0.05, 0.45, v_mid));
    outColor = vec4(v_col, shape * v_alpha);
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

  function buildProgram(gl, vsSrc, fsSrc) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  // 64 perceptual color buckets: 12 hue x 4 lum (0..47) + 16 achromatic lum (48..63)
  function colorBucket64(r, g, b) {
    const rf = r / 255.0;
    const gf = g / 255.0;
    const bf = b / 255.0;
    const maxC = Math.max(rf, gf, bf);
    const minC = Math.min(rf, gf, bf);
    const lum = 0.299 * rf + 0.587 * gf + 0.114 * bf;
    const sat = maxC > 1e-4 ? (maxC - minC) / maxC : 0.0;
    if (sat <= 0.16 || maxC - minC <= 1e-4) {
      return 48 + Math.min(15, Math.floor(lum * 16.0));
    }
    const d = maxC - minC;
    let hue = 0.0;
    if (maxC === rf) hue = ((gf - bf) / d + (gf < bf ? 6 : 0)) / 6.0;
    else if (maxC === gf) hue = ((bf - rf) / d + 2) / 6.0;
    else hue = ((rf - gf) / d + 4) / 6.0;
    const hBin = Math.min(11, Math.floor(hue * 12.0));
    const lBin = Math.min(3, Math.floor(lum * 4.0));
    return hBin * 4 + lBin;
  }

  class DreamParticleMorph {
    constructor(gl) {
      this.gl = gl;
      this.prog = buildProgram(gl, PARTICLE_VS, PARTICLE_FS);
      this.N = 256;
      this.baseCount = this.N * this.N;
      this.pairCache = new Map();
      this.maxPairs = 10;

      this.sampleCanvas = (typeof document !== "undefined" && document.createElement)
        ? document.createElement("canvas")
        : null;
      if (this.sampleCanvas) {
        this.sampleCanvas.width = this.N;
        this.sampleCanvas.height = this.N;
        this.sampleCtx = this.sampleCanvas.getContext("2d", { willReadFrequently: true });
      }

      const def = new Float32Array(this.baseCount * 6);
      let p = 0;
      for (let j = 0; j < this.N; j++) {
        for (let i = 0; i < this.N; i++) {
          const u = (i + 0.5) / this.N;
          const v = (j + 0.5) / this.N;
          def[p++] = u;
          def[p++] = v;
          def[p++] = u;
          def[p++] = v;
          def[p++] = (((i * 73856093) ^ (j * 19349663)) >>> 0) % 1000 / 1000.0;
          def[p++] = 0.0;
        }
      }
      this.defaultVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.defaultVbo);
      gl.bufferData(gl.ARRAY_BUFFER, def, gl.STATIC_DRAW);
      this.defaultPair = { vbo: this.defaultVbo, count: this.baseCount };

      this.locSrc = gl.getAttribLocation(this.prog, "a_srcUV");
      this.locDst = gl.getAttribLocation(this.prog, "a_dstUV");
      this.locSeed = gl.getAttribLocation(this.prog, "a_seed");
      this.locRole = gl.getAttribLocation(this.prog, "a_role");
      this.u = {
        tex0: gl.getUniformLocation(this.prog, "u_tex0"),
        tex1: gl.getUniformLocation(this.prog, "u_tex1"),
        depthTex0: gl.getUniformLocation(this.prog, "u_depthTex0"),
        hasDepth: gl.getUniformLocation(this.prog, "u_hasDepth"),
        alpha: gl.getUniformLocation(this.prog, "u_alpha"),
        trajMode: gl.getUniformLocation(this.prog, "u_trajMode"),
        pointer: gl.getUniformLocation(this.prog, "u_pointer"),
        pointerActive: gl.getUniformLocation(this.prog, "u_pointerActive"),
        pointerDown: gl.getUniformLocation(this.prog, "u_pointerDown"),
        canvasSize: gl.getUniformLocation(this.prog, "u_canvasSize"),
      };
    }

    _bucketPixels(img) {
      const N = this.N;
      const count = this.baseCount;
      const B = 64;
      const buckets = Array.from({ length: B }, () => []);
      if (!this.sampleCtx || !img || !img.width || !img.height) {
        for (let k = 0; k < count; k++) buckets[0].push(k);
        return buckets;
      }
      this.sampleCtx.drawImage(img, 0, 0, N, N);
      const rgba = this.sampleCtx.getImageData(0, 0, N, N).data;
      for (let k = 0; k < count; k++) {
        const off = k * 4;
        const b = colorBucket64(rgba[off], rgba[off + 1], rgba[off + 2]);
        buckets[b].push(k);
      }
      return buckets;
    }

    getPairBuffer(pairKey, img0, img1) {
      if (!pairKey || !img0 || !img1 || !this.sampleCtx) {
        return this.defaultPair;
      }
      if (this.pairCache.has(pairKey)) {
        const hit = this.pairCache.get(pairKey);
        this.pairCache.delete(pairKey);
        this.pairCache.set(pairKey, hit);
        return hit;
      }

      const N = this.N;
      const B = 64;
      const b0 = this._bucketPixels(img0);
      const b1 = this._bucketPixels(img1);

      let totalParticles = this.baseCount;
      for (let b = 0; b < B; b++) {
        if (b1[b].length > b0[b].length) {
          totalParticles += (b1[b].length - b0[b].length);
        }
      }

      const packed = new Float32Array(totalParticles * 6);
      let ptr = 0;
      const pushParticle = (sIdx, dIdx, seedIdx, role) => {
        packed[ptr++] = ((sIdx % N) + 0.5) / N;
        packed[ptr++] = (Math.floor(sIdx / N) + 0.5) / N;
        packed[ptr++] = ((dIdx % N) + 0.5) / N;
        packed[ptr++] = (Math.floor(dIdx / N) + 0.5) / N;
        packed[ptr++] = (((seedIdx * 2654435761) >>> 0) % 1000) / 1000.0;
        packed[ptr++] = role;
      };

      for (let b = 0; b < B; b++) {
        const listA = b0[b];
        const listB = b1[b];
        const nA = listA.length;
        const nB = listB.length;
        const m = Math.min(nA, nB);

        // 1. Matched pixels: Move from A -> B
        for (let k = 0; k < m; k++) {
          pushParticle(listA[k], listB[k], listA[k], 0.0);
        }
        // 2. Excess source pixels: Vanish / Dim smoothly
        for (let k = m; k < nA; k++) {
          pushParticle(listA[k], listA[k], listA[k], 1.0);
        }
        // 3. Excess target pixels: Replicate / Split from matching-color parent in A
        for (let k = m; k < nB; k++) {
          const parentIdx = nA > 0 ? listA[k % nA] : listB[k];
          pushParticle(parentIdx, listB[k], listB[k] ^ k, 2.0);
        }
      }

      const gl = this.gl;
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
      const entry = { vbo, count: totalParticles };

      this.pairCache.set(pairKey, entry);
      if (this.pairCache.size > this.maxPairs) {
        const oldestKey = this.pairCache.keys().next().value;
        const oldest = this.pairCache.get(oldestKey);
        if (oldest && oldest.vbo) gl.deleteBuffer(oldest.vbo);
        this.pairCache.delete(oldestKey);
      }
      return entry;
    }

    draw(tex0, tex1, depthTex0, hasDepth, alpha, trajMode, pointerNDC, pointerActive, pointerDown, canvasSize, pairInfo = null) {
      const gl = this.gl;
      const activePair = (pairInfo && pairInfo.vbo) ? pairInfo : this.defaultPair;

      gl.clearColor(0.015, 0.02, 0.04, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(this.prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, activePair.vbo);

      const stride = 6 * 4;
      gl.enableVertexAttribArray(this.locSrc);
      gl.vertexAttribPointer(this.locSrc, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.locDst);
      gl.vertexAttribPointer(this.locDst, 2, gl.FLOAT, false, stride, 2 * 4);
      gl.enableVertexAttribArray(this.locSeed);
      gl.vertexAttribPointer(this.locSeed, 1, gl.FLOAT, false, stride, 4 * 4);
      gl.enableVertexAttribArray(this.locRole);
      gl.vertexAttribPointer(this.locRole, 1, gl.FLOAT, false, stride, 5 * 4);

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
      gl.drawArrays(gl.POINTS, 0, activePair.count);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(this.locDst);
      gl.disableVertexAttribArray(this.locSeed);
      gl.disableVertexAttribArray(this.locRole);
    }
  }

  window.DreamParticleMorph = DreamParticleMorph;
})();
