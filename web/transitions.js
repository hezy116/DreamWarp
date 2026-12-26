/* Interactive Feature-Driven Transition: Mosaic Flip (click-shatter stained glass). */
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
    }

    setEpicenter(u, v) {
      this.epicenter = [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v))];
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
  }

  window.DreamFeatureTransitions = DreamFeatureTransitions;
})();
