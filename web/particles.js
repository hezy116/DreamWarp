/* Pure-WebGL2 65,536-Particle Glowing Dust Shatter & Trajectory Morphing Engine. */
(() => {
  const PARTICLE_VS = `#version 300 es
  precision highp float;

  in vec3 a_particle; // (u, v, seed)
  out vec3 v_col;
  out float v_alpha;
  out float v_glow;

  uniform sampler2D u_tex0;
  uniform sampler2D u_tex1;
  uniform sampler2D u_depthTex0;
  uniform int u_hasDepth;
  uniform float u_alpha;
  uniform int u_trajMode; // 0=vortex, 1=wind, 2=implode
  uniform vec2 u_pointer;
  uniform int u_pointerActive;
  uniform float u_canvasSize;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv0 = a_particle.xy;
    float seed = a_particle.z;

    // Deterministic organic target pairing across canvas so dust flows visibly
    float h1 = hash12(uv0 * 127.1 + seed * 19.3);
    float h2 = hash12(uv0 * 269.5 + seed * 43.7);
    vec2 swirlTarget = clamp(uv0 + (vec2(h1, h2) - 0.5) * 0.14, 0.002, 0.998);

    vec3 c0 = texture(u_tex0, uv0).rgb;
    vec3 c1 = texture(u_tex1, uv0).rgb;
    float d0 = u_hasDepth == 1 ? texture(u_depthTex0, uv0).r : (1.0 - length(uv0 - 0.5));

    // Foreground shatters into glowing dust first
    float stagger = (1.0 - d0) * 0.24 + seed * 0.22;
    float p = clamp((u_alpha * 1.46 - stagger) / 0.54, 0.0, 1.0);
    float easeP = p * p * (3.0 - 2.0 * p);
    float mid = sin(p * 3.14159265);

    vec2 p0 = vec2(uv0.x * 2.0 - 1.0, 1.0 - uv0.y * 2.0);
    vec2 p1 = vec2(uv0.x * 2.0 - 1.0, 1.0 - uv0.y * 2.0);
    vec2 midDrift = (swirlTarget - uv0) * vec2(2.0, -2.0) * mid;

    vec2 pos = mix(p0, p1, easeP) + midDrift;
    float zLift = mid * (0.35 + 0.65 * seed);

    if (u_trajMode == 0) {
      // 0: dust_vortex (3D Archimedean spiral swirl)
      float r = length(pos);
      float theta = mid * (2.6 + (1.2 - min(r, 1.2)) * 2.4) + seed * 0.4 * mid;
      float cs = cos(theta);
      float sn = sin(theta);
      vec2 rot = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
      pos = mix(pos, rot * (1.0 + 0.12 * mid), mid);
    } else if (u_trajMode == 1) {
      // 1: dust_wind (3D curl-like undulating night wind ribbons)
      float wave1 = sin(pos.y * 4.5 + u_alpha * 6.2831 + seed * 2.5);
      float wave2 = cos(pos.x * 3.8 - u_alpha * 5.2 + d0 * 3.1);
      pos += vec2(0.42 * wave1 + 0.22 * mid, 0.28 * wave2) * mid;
    } else {
      // 2: dust_implode (collapse to radiant singularity then burst outward)
      float collapse = exp(-pow((p - 0.45) / 0.18, 2.0));
      vec2 burstDir = normalize(pos + vec2(1e-4, 1e-4)) * (0.18 + 0.35 * seed);
      pos = mix(pos, burstDir * 0.25, collapse * 0.88) + burstDir * (mid * (1.0 - collapse) * 0.6);
    }

    // Live pointer gravity/swirl interaction during flight
    if (u_pointerActive == 1 && mid > 0.02) {
      vec2 toPtr = u_pointer - pos;
      float dist = length(toPtr) + 0.05;
      float force = exp(-dist * dist * 3.2) * mid * 0.32;
      vec2 tang = vec2(-toPtr.y, toPtr.x) / dist;
      pos += (tang * 0.85 + toPtr * 0.35) * force;
    }

    // Perspective projection feel
    float persp = 1.0 / (1.0 + zLift * 0.35);
    gl_Position = vec4(pos * persp, 0.0, 1.0);

    float lum = dot(mix(c0, c1, easeP), vec3(0.299, 0.587, 0.114));
    vec3 starTint = mix(vec3(0.45, 0.85, 1.0), vec3(1.0, 0.82, 0.42), seed);
    v_col = mix(mix(c0, c1, easeP), starTint, mid * 0.65);
    v_glow = mid * (0.5 + 0.5 * lum);
    v_alpha = mix(0.95, 0.55 + 0.45 * seed, mid);
    gl_PointSize = mix(1.9, 3.2, mid) * (0.75 + 0.5 * seed) * (u_canvasSize / 768.0);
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
    float core = exp(-r2 * 14.0);
    vec3 col = v_col * (1.0 + v_glow * 0.95);
    outColor = vec4(col, core * v_alpha);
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

      const N = 256;
      this.count = N * N;
      const data = new Float32Array(this.count * 3);
      let p = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          data[p++] = (i + 0.5) / N;
          data[p++] = (j + 0.5) / N;
          data[p++] = Math.random();
        }
      }
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

      this.attrLoc = gl.getAttribLocation(prog, "a_particle");
      this.u = {
        tex0: gl.getUniformLocation(prog, "u_tex0"),
        tex1: gl.getUniformLocation(prog, "u_tex1"),
        depthTex0: gl.getUniformLocation(prog, "u_depthTex0"),
        hasDepth: gl.getUniformLocation(prog, "u_hasDepth"),
        alpha: gl.getUniformLocation(prog, "u_alpha"),
        trajMode: gl.getUniformLocation(prog, "u_trajMode"),
        pointer: gl.getUniformLocation(prog, "u_pointer"),
        pointerActive: gl.getUniformLocation(prog, "u_pointerActive"),
        canvasSize: gl.getUniformLocation(prog, "u_canvasSize"),
      };
    }

    draw(tex0, tex1, depthTex0, hasDepth, alpha, trajMode, pointerNDC, pointerActive, canvasSize) {
      const gl = this.gl;
      gl.useProgram(this.prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(this.attrLoc);
      gl.vertexAttribPointer(this.attrLoc, 3, gl.FLOAT, false, 0, 0);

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
      gl.uniform1f(this.u.canvasSize, canvasSize);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, this.count);
      gl.disable(gl.BLEND);
    }
  }

  window.DreamParticleMorph = DreamParticleMorph;
})();
