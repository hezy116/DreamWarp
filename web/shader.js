/* WebGL2 shaders supporting all 7 DreamWarp optical & spatial operators. */

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
out vec2 v_screenUV;

uniform int u_useCustomUV;

void main() {
  v_screenUV = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  if (u_useCustomUV == 1) {
    v_uv = a_uv;
  } else {
    v_uv = v_screenUV;
  }
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 v_uv;
in vec2 v_screenUV;
out vec4 outColor;

uniform sampler2D u_tex0;
uniform sampler2D u_tex1;
uniform sampler2D u_depthTex0;
uniform sampler2D u_depthTex1;

// u_mode: 0 = warp (incl. flip_v, color_invert), 1 = zoom (in/out), 2 = jigsaw tile, 3 = cinema transitions (20..23)
uniform int u_mode;
// u_warpType: 0=identity, 3=rotate180/90, 4=flip_v, 5=color_invert, 8=inner_circle, 9=concentric_rings, 10=hybrid, 11=roll_x_half, 12=rgb_cycle, 13=transpose, 14=luma_invert, 20=ripple_dissolve, 21=page_curl, 22=light_sweep, 23=depth_dissolve
uniform int u_warpType;
uniform int u_hasDepth;
uniform int u_hasTarget;
uniform int u_depthPreview;
uniform int u_parallaxOn;
uniform int u_xrayGrid;
uniform int u_monumentLight;
uniform int u_magicLens;
uniform vec2 u_lensCenter;
uniform float u_lensRadius;
uniform vec2 u_parallax;
uniform float u_alpha;
uniform float u_time;
uniform float u_strength;
uniform float u_zoomScale;
uniform vec2 u_zoomCenter;

vec3 turboDepthColor(float d) {
  float c = clamp(d, 0.0, 1.0);
  float r = clamp(1.6 * c - 0.35, 0.05, 1.0);
  float g = clamp(1.4 * sin(3.14159265 * c) * 0.85 + 0.12, 0.05, 1.0);
  float b = clamp(1.25 * (1.0 - c) + 0.10, 0.05, 1.0);
  return vec3(r, g, b);
}

vec2 applyPOM(vec2 uv, sampler2D dTex) {
  if (u_hasDepth == 0 || u_parallaxOn == 0 || dot(u_parallax, u_parallax) < 1e-5) {
    return uv;
  }
  float edgeGuard = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vec2 maxShift = vec2(-u_parallax.x, u_parallax.y) * 0.018 * edgeGuard;
  const int STEPS = 6;
  float layerStep = 1.0 / float(STEPS);
  vec2 uvStep = maxShift * layerStep;
  vec2 curUV = uv;
  float curLayer = 1.0;
  float sampledD = texture(dTex, clamp(curUV, 0.0, 1.0)).r;
  vec2 prevUV = curUV;
  float prevD = sampledD;
  float prevLayer = curLayer;
  for (int i = 0; i < STEPS; i++) {
    if (sampledD >= curLayer) {
      break;
    }
    prevUV = curUV;
    prevD = sampledD;
    prevLayer = curLayer;
    curUV += uvStep;
    curLayer -= layerStep;
    sampledD = texture(dTex, clamp(curUV, 0.0, 1.0)).r;
  }
  float afterD = sampledD - curLayer;
  float beforeD = prevD - prevLayer;
  float w = afterD / (afterD - beforeD + 1e-5);
  return clamp(mix(curUV, prevUV, clamp(w, 0.0, 1.0)), 0.0, 1.0);
}

vec3 overlayXrayGrid(vec3 baseCol, vec2 warpedUV, vec2 origUV) {
  if (u_xrayGrid == 0) return baseCol;
  vec2 g = abs(fract(warpedUV * 16.0 - 0.5) - 0.5) / max(fwidth(warpedUV * 16.0), vec2(0.002));
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  float disp = clamp(length(warpedUV - origUV) * 2.5, 0.0, 1.0);
  vec3 gridCol = mix(vec3(0.15, 0.85, 1.0), vec3(0.95, 0.35, 0.85), disp);
  return mix(baseCol, gridCol, line * 0.55 + disp * 0.15);
}

vec4 sampleOut(sampler2D tex, sampler2D dTex, vec2 uv) {
  vec2 pomUV = applyPOM(uv, dTex);
  if (u_depthPreview == 1 && u_hasDepth == 1) {
    return vec4(turboDepthColor(texture(dTex, pomUV).r), 1.0);
  }
  vec4 col = texture(tex, pomUV);
  if ((u_parallaxOn == 1 || u_monumentLight == 1) && u_hasDepth == 1) {
    float eps = 1.0 / 256.0;
    float dL = texture(dTex, clamp(pomUV - vec2(eps, 0.0), 0.0, 1.0)).r;
    float dR = texture(dTex, clamp(pomUV + vec2(eps, 0.0), 0.0, 1.0)).r;
    float dU = texture(dTex, clamp(pomUV - vec2(0.0, eps), 0.0, 1.0)).r;
    float dD = texture(dTex, clamp(pomUV + vec2(0.0, eps), 0.0, 1.0)).r;
    vec3 norm = normalize(vec3((dL - dR) * 5.0, (dU - dD) * 5.0, 1.0));
    vec3 lightDir = normalize(vec3(-0.35 + u_parallax.x * 0.85, 0.45 + u_parallax.y * 0.85, 0.82));
    float ndl = max(dot(norm, lightDir), 0.0);
    float rim = pow(1.0 - max(norm.z, 0.0), 1.6) * (u_monumentLight == 1 ? 0.28 : 0.16);
    float baseAmb = u_monumentLight == 1 ? 0.82 : 0.88;
    float diffGain = u_monumentLight == 1 ? 0.30 : 0.20;
    col.rgb = clamp(col.rgb * (baseAmb + diffGain * ndl) + vec3(1.0, 0.94, 0.85) * (rim * ndl), 0.0, 1.0);
  }
  return col;
}

vec4 lockToTarget(vec4 col) {
  if (u_hasTarget == 1 && u_alpha > 0.88) {
    float lockW = smoothstep(0.88, 1.0, clamp(u_alpha, 0.0, 1.0));
    vec4 tgt = sampleOut(u_tex1, u_depthTex1, v_screenUV);
    return mix(col, tgt, lockW);
  }
  return col;
}

vec4 sampleMagicAlt(vec2 uv) {
  if (u_hasTarget == 1) {
    return sampleOut(u_tex1, u_depthTex1, uv);
  }
  if (u_mode == 0) {
    if (u_warpType == 14) {
      vec4 c = sampleOut(u_tex0, u_depthTex0, uv);
      float m = (c.r + c.g + c.b) / 3.0;
      return vec4(clamp(c.rgb + vec3(1.0 - 2.0 * m), 0.0, 1.0), 1.0);
    }
    if (u_warpType == 5) {
      vec4 c = sampleOut(u_tex0, u_depthTex0, uv);
      return vec4(1.0 - c.rgb, 1.0);
    }
    if (u_warpType == 12) {
      vec4 c = sampleOut(u_tex0, u_depthTex0, uv);
      return vec4(c.g, c.b, c.r, 1.0);
    }
    if (u_warpType == 4) {
      return sampleOut(u_tex0, u_depthTex0, vec2(uv.x, 1.0 - uv.y));
    }
    if (u_warpType == 13) {
      return sampleOut(u_tex0, u_depthTex0, vec2(uv.y, uv.x));
    }
    if (u_warpType == 11) {
      return sampleOut(u_tex0, u_depthTex0, vec2(fract(uv.x - 0.5), uv.y));
    }
    if (u_warpType == 8) {
      vec2 d = uv - vec2(0.5);
      vec2 u2 = length(d) <= 0.42 ? vec2(0.5) - d : uv;
      return sampleOut(u_tex0, u_depthTex0, u2);
    }
    if (u_warpType == 9) {
      vec2 d = uv - vec2(0.5);
      float r = length(d);
      vec2 u2 = uv;
      if (r <= 0.27) u2 = vec2(0.5) - d;
      else if (r <= 0.46) u2 = vec2(0.5) + vec2(d.y, -d.x);
      return sampleOut(u_tex0, u_depthTex0, clamp(u2, 0.0, 1.0));
    }
    if (u_warpType == 3) {
      return sampleOut(u_tex0, u_depthTex0, vec2(1.0) - uv);
    }
  }
  return sampleOut(u_tex0, u_depthTex0, uv);
}

vec4 applyMagicLens(vec4 baseCol) {
  if (u_magicLens == 0) return baseCol;
  vec2 toPx = v_screenUV - u_lensCenter;
  float dLens = length(toPx);
  if (dLens > u_lensRadius + 0.04) return baseCol;
  vec2 dir = dLens > 1e-4 ? toPx / dLens : vec2(0.0);
  float waveEnv = 1.0 - smoothstep(0.0, u_lensRadius, dLens);
  float ripAmp = sin(dLens * 52.0 - u_time * 5.6) * 0.014 * waveEnv;
  vec2 ripUV = clamp(v_screenUV + dir * ripAmp, 0.0, 1.0);
  vec4 altCol = sampleMagicAlt(ripUV);
  float mask = smoothstep(u_lensRadius - 0.022, u_lensRadius + 0.012, dLens);
  float shimmer = 0.65 + 0.35 * sin(atan(toPx.y, toPx.x) * 6.0 + u_time * 3.8);
  float rim = exp(-pow((dLens - u_lensRadius) / 0.009, 2.0)) * 0.85 * shimmer;
  vec3 col = mix(altCol.rgb, baseCol.rgb, mask) + vec3(0.48, 0.90, 1.0) * rim;
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}

vec2 applyWarp(vec2 dst, int warpType, float alpha, float strength) {
  if (warpType == 3 && abs(alpha) >= 1e-6) {
    float phi = -alpha * strength;
    float c = cos(phi);
    float s = sin(phi);
    return vec2(c * dst.x - s * dst.y, s * dst.x + c * dst.y);
  }
  return dst;
}

void main() {
  if (u_mode == 2) {
    // Jigsaw tile pass: v_uv directly samples the source tile texture
    outColor = applyMagicLens(lockToTarget(texture(u_tex0, clamp(v_uv, 0.0, 1.0))));
    return;
  }

  if (u_mode == 0) {
    if (u_warpType == 4) {
      // flip_v: smooth 3D horizontal-axis mirror flip
      float theta = clamp(u_alpha, 0.0, 1.0) * 3.14159265;
      float cosT = cos(theta);
      float denom = sign(cosT) * max(abs(cosT), 0.025);
      float ySrc = (v_uv.y - 0.5) / denom + 0.5;
      if (ySrc < 0.0 || ySrc > 1.0) {
        outColor = applyMagicLens(vec4(0.02, 0.03, 0.07, 1.0));
        return;
      }
      float shade = 0.35 + 0.65 * abs(cosT);
      vec4 col = texture(u_tex0, vec2(v_uv.x, ySrc));
      outColor = applyMagicLens(lockToTarget(vec4(col.rgb * shade, 1.0)));
      return;
    }

    if (u_warpType == 5) {
      // color_invert: radial chromatic inversion wave
      vec4 col = texture(u_tex0, v_uv);
      float r = length(v_uv - vec2(0.5)) / 0.7072;
      float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
      vec3 invCol = 1.0 - col.rgb;
      outColor = applyMagicLens(lockToTarget(vec4(mix(col.rgb, invCol, wave), 1.0)));
      return;
    }

    if (u_warpType == 8) {
      // inner_circle: exact 180-deg inner-circle dial rotation (outer frame stays static)
      float a = clamp(u_alpha, 0.0, 1.0);
      vec2 d = v_uv - vec2(0.5);
      float r = length(d);
      float R = 0.42;
      vec2 uv = v_uv;
      if (r <= R) {
        float phi = -a * 3.14159265;
        float c = cos(phi);
        float s = sin(phi);
        uv = clamp(vec2(0.5) + vec2(c * d.x - s * d.y, s * d.x + c * d.y), 0.0, 1.0);
      }
      vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
      float seam = sin(a * 3.14159265) * exp(-pow((r - R) / 0.008, 2.0));
      col.rgb += vec3(0.18, 0.55, 0.72) * seam;
      vec4 base = lockToTarget(vec4(clamp(col.rgb, 0.0, 1.0), 1.0));
      outColor = applyMagicLens(vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0));
      return;
    }

    if (u_warpType == 9) {
      // concentric_rings: counter-rotating 3-zone vault lock (inner 180 CCW, mid 90 CW, outer static)
      float a = clamp(u_alpha, 0.0, 1.0);
      vec2 d = v_uv - vec2(0.5);
      float r = length(d);
      float R1 = 0.27;
      float R2 = 0.46;
      vec2 uv = v_uv;
      if (r <= R1) {
        float phi = a * 3.14159265;
        float c = cos(phi);
        float s = sin(phi);
        uv = clamp(vec2(0.5) + vec2(c * d.x - s * d.y, s * d.x + c * d.y), 0.0, 1.0);
      } else if (r <= R2) {
        float phi = -a * 1.57079633;
        float c = cos(phi);
        float s = sin(phi);
        uv = clamp(vec2(0.5) + vec2(c * d.x - s * d.y, s * d.x + c * d.y), 0.0, 1.0);
      }
      vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
      float seam1 = sin(a * 3.14159265) * exp(-pow((r - R1) / 0.007, 2.0));
      float seam2 = sin(a * 3.14159265) * exp(-pow((r - R2) / 0.007, 2.0));
      col.rgb += vec3(0.22, 0.65, 0.85) * (seam1 + seam2);
      vec4 base = lockToTarget(vec4(clamp(col.rgb, 0.0, 1.0), 1.0));
      outColor = applyMagicLens(vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0));
      return;
    }

    if (u_warpType == 10) {
      // hybrid: compute POM ONCE, then run fast 7x7 Gaussian low-pass directly on u_tex0
      float a = clamp(u_alpha, 0.0, 1.0);
      vec2 pomUV = applyPOM(v_uv, u_depthTex0);
      if (a < 0.005) {
        if (u_depthPreview == 1 && u_hasDepth == 1) {
          outColor = applyMagicLens(vec4(turboDepthColor(texture(u_depthTex0, pomUV).r), 1.0));
        } else {
          outColor = applyMagicLens(texture(u_tex0, pomUV));
        }
        return;
      }
      float sigmaUV = a * (u_strength / 256.0);
      float stepUV = sigmaUV * 0.8;
      vec3 acc = vec3(0.0);
      float wSum = 0.0;
      for (int iy = -3; iy <= 3; iy++) {
        for (int ix = -3; ix <= 3; ix++) {
          vec2 off = vec2(float(ix), float(iy)) * stepUV;
          float d2 = dot(off, off) / max(2.0 * sigmaUV * sigmaUV, 1e-8);
          float w = exp(-d2);
          vec2 suv = clamp(pomUV + off, 0.0, 1.0);
          vec3 rgb = (u_depthPreview == 1 && u_hasDepth == 1)
            ? turboDepthColor(texture(u_depthTex0, suv).r)
            : texture(u_tex0, suv).rgb;
          acc += w * rgb;
          wSum += w;
        }
      }
      outColor = applyMagicLens(lockToTarget(vec4(acc / wSum, 1.0)));
      return;
    }

    if (u_warpType == 11) {
      // roll_x_half: cyclic horizontal scroll by half width
      float a = clamp(u_alpha, 0.0, 1.0);
      vec2 uv = vec2(fract(v_uv.x - a * 0.5), v_uv.y);
      vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
      vec4 base = lockToTarget(col);
      outColor = applyMagicLens(vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0));
      return;
    }

    if (u_warpType == 12) {
      // rgb_cycle: orthogonal radial channel permutation (R,G,B) -> (G,B,R)
      vec4 col = sampleOut(u_tex0, u_depthTex0, v_uv);
      float r = length(v_uv - vec2(0.5)) / 0.7072;
      float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
      vec3 cycCol = vec3(col.g, col.b, col.r);
      outColor = applyMagicLens(lockToTarget(vec4(mix(col.rgb, cycCol, wave), 1.0)));
      return;
    }

    if (u_warpType == 13) {
      // transpose: smooth 3D fold across the main diagonal u = v
      float theta = clamp(u_alpha, 0.0, 1.0) * 3.14159265;
      float cosT = cos(theta);
      float denom = sign(cosT) * max(abs(cosT), 0.025);
      vec2 p = v_uv - vec2(0.5);
      vec2 dPar = vec2(0.5 * (p.x + p.y));
      vec2 dPerp = p - dPar;
      vec2 src = vec2(0.5) + dPar + dPerp / denom;
      if (src.x < 0.0 || src.x > 1.0 || src.y < 0.0 || src.y > 1.0) {
        outColor = applyMagicLens(vec4(0.02, 0.03, 0.07, 1.0));
        return;
      }
      float shade = 0.35 + 0.65 * abs(cosT);
      vec4 col = texture(u_tex0, src);
      outColor = applyMagicLens(lockToTarget(vec4(col.rgb * shade, 1.0)));
      return;
    }

    if (u_warpType == 14) {
      // luma_invert: orthogonal Householder luminance reflection (flips brightness, preserves hue)
      vec4 col = sampleOut(u_tex0, u_depthTex0, v_uv);
      float r = length(v_uv - vec2(0.5)) / 0.7072;
      float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
      float meanRgb = (col.r + col.g + col.b) / 3.0;
      vec3 invLuma = clamp(col.rgb + vec3(1.0 - 2.0 * meanRgb), 0.0, 1.0);
      outColor = applyMagicLens(lockToTarget(vec4(mix(col.rgb, invLuma, wave), 1.0)));
      return;
    }

    vec2 dst = v_uv * 2.0 - 1.0;
    vec2 src = applyWarp(dst, u_warpType, u_alpha, u_strength);
    vec2 uv = clamp(src * 0.5 + 0.5, 0.0, 1.0);
    vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
    vec4 base = lockToTarget(col);
    outColor = applyMagicLens(vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0));
    return;
  }

  if (u_mode == 3) {
    float a = clamp(u_alpha, 0.0, 1.0);
    if (u_warpType == 20) {
      // ripple_dissolve: radial water ripple expanding from center with specular crest
      vec2 d = v_uv - vec2(0.5);
      float r = length(d) / 0.7072;
      float front = a * 1.35 - 0.15;
      float waveEnv = exp(-pow((r - front) * 9.0, 2.0)) * sin(a * 3.14159265);
      float ripple = sin((r - front) * 42.0) * 0.032 * waveEnv;
      vec2 dir = r > 1e-4 ? d / length(d) : vec2(0.0);
      vec4 c0 = sampleOut(u_tex0, u_depthTex0, clamp(v_uv + dir * ripple, 0.0, 1.0));
      vec4 c1 = sampleOut(u_tex1, u_depthTex1, clamp(v_uv - dir * ripple * 0.45, 0.0, 1.0));
      float mask = smoothstep(front - 0.18, front + 0.06, r);
      vec3 col = mix(c1.rgb, c0.rgb, mask);
      col += vec3(0.45, 0.78, 1.0) * waveEnv * 0.32;
      outColor = vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv + dir * ripple, v_uv), 1.0);
      return;
    }

    if (u_warpType == 21) {
      // page_curl: 3D page-turn curl sweeping right-to-left
      float curlX = 1.18 - a * 1.36;
      float radius = 0.13 * sin(a * 3.14159265) + 0.025;
      float dist = v_uv.x - curlX;
      vec4 c1 = sampleOut(u_tex1, u_depthTex1, v_uv);
      if (dist > radius) {
        float shadow = smoothstep(radius, radius + 0.22, dist);
        vec3 col = c1.rgb * (0.35 + 0.65 * shadow);
        outColor = vec4(overlayXrayGrid(col, v_uv, v_uv), 1.0);
        return;
      }
      if (dist > 0.0) {
        float theta = asin(clamp(dist / max(radius, 1e-4), 0.0, 1.0));
        float arcFront = curlX + radius * theta;
        float arcBack = curlX + radius * (3.14159265 - theta);
        float shade = 0.55 + 0.45 * cos(theta);
        if (arcBack <= 1.0) {
          vec4 cBack = sampleOut(u_tex0, u_depthTex0, vec2(arcBack, v_uv.y));
          vec3 paper = mix(cBack.rgb * 0.72, vec3(0.92, 0.89, 0.82), 0.32) * shade;
          outColor = vec4(overlayXrayGrid(paper, vec2(arcBack, v_uv.y), v_uv), 1.0);
          return;
        }
        vec4 cFront = sampleOut(u_tex0, u_depthTex0, vec2(clamp(arcFront, 0.0, 1.0), v_uv.y));
        outColor = vec4(overlayXrayGrid(cFront.rgb * shade, vec2(arcFront, v_uv.y), v_uv), 1.0);
        return;
      }
      vec4 c0 = sampleOut(u_tex0, u_depthTex0, v_uv);
      outColor = vec4(overlayXrayGrid(c0.rgb, v_uv, v_uv), 1.0);
      return;
    }

    if (u_warpType == 22) {
      // light_sweep: warm golden volumetric beam sweeping diagonally across scene
      float diag = (v_uv.x * 0.72 + v_uv.y * 0.28);
      float sweepPos = -0.22 + a * 1.44;
      float beam = exp(-pow((diag - sweepPos) / 0.085, 2.0)) * sin(a * 3.14159265);
      float reveal = 1.0 - smoothstep(sweepPos - 0.06, sweepPos + 0.08, diag);
      vec4 c0 = sampleOut(u_tex0, u_depthTex0, v_uv);
      vec4 c1 = sampleOut(u_tex1, u_depthTex1, v_uv);
      vec3 col = mix(c0.rgb, c1.rgb, reveal) + vec3(1.0, 0.84, 0.48) * beam * 0.55;
      outColor = vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv, v_uv), 1.0);
      return;
    }

    if (u_warpType == 24) {
      // depth_peel: 2.5D 5-layer depth parallax peeling (foreground layers slide aside first)
      float d0 = u_hasDepth == 1 ? texture(u_depthTex0, v_uv).r : (1.0 - length(v_uv - vec2(0.5)));
      float layer = floor(clamp(d0, 0.0, 0.999) * 5.0) / 5.0;
      float lp = clamp((a * 1.45 - (1.0 - layer) * 0.45) / 0.55, 0.0, 1.0);
      float easeL = lp * lp * (3.0 - 2.0 * lp);
      float side = v_uv.x >= 0.5 ? 1.0 : -1.0;
      vec2 peelUV = v_uv - vec2(side * easeL * (0.28 + 0.35 * layer), 0.0);
      float inBounds = step(0.0, peelUV.x) * step(peelUV.x, 1.0);
      float fgAlpha = (1.0 - easeL) * inBounds;
      vec4 c0 = sampleOut(u_tex0, u_depthTex0, clamp(peelUV, 0.0, 1.0));
      vec2 peekUV = clamp(v_uv + vec2(u_parallax.x * 0.03 * (1.0 - a), 0.0), 0.0, 1.0);
      vec4 c1 = sampleOut(u_tex1, u_depthTex1, peekUV);
      float edgeGlow = exp(-pow((fgAlpha - 0.5) * 6.0, 2.0)) * sin(a * 3.14159265);
      vec3 col = mix(c1.rgb, c0.rgb, fgAlpha) + vec3(0.45, 0.85, 1.0) * edgeGlow * 0.25;
      outColor = applyMagicLens(vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), peelUV, v_uv), 1.0));
      return;
    }

    // u_warpType == 23: depth_dissolve (foreground depth dissolves into glowing dust first)
    float d0 = u_hasDepth == 1 ? texture(u_depthTex0, v_uv).r : (1.0 - length(v_uv - vec2(0.5)));
    float n = fract(sin(dot(floor(v_uv * 220.0), vec2(12.9898, 78.233))) * 43758.5453);
    float order = clamp((1.0 - d0) * 0.65 + n * 0.35, 0.0, 1.0);
    float thresh = a * 1.24 - 0.12;
    float edgeGlow = exp(-pow((order - thresh) * 14.0, 2.0)) * sin(a * 3.14159265);
    float mask = smoothstep(thresh - 0.08, thresh + 0.08, order);
    vec2 driftUV = clamp(v_uv + vec2(0.0, -0.025 * (1.0 - mask) * (1.0 - a)), 0.0, 1.0);
    vec4 c0 = sampleOut(u_tex0, u_depthTex0, driftUV);
    vec4 c1 = sampleOut(u_tex1, u_depthTex1, v_uv);
    vec3 col = mix(c1.rgb, c0.rgb, mask) + vec3(0.45, 0.85, 1.0) * edgeGlow * 0.65;
    outColor = vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv, v_uv), 1.0);
    return;
  }

  // u_mode == 1: Continuous multi-scale zoom (supports off-center twin-portal camera swoops + 2.5D DoF)
  float curZoom = pow(max(u_zoomScale, 1.0001), clamp(u_alpha, 0.0, 1.0));
  float wCam = (1.0 - 1.0 / curZoom) / max(1.0 - 1.0 / max(u_zoomScale, 1.0001), 1e-4);
  vec2 camCenter = mix(vec2(0.5, 0.5), u_zoomCenter, wCam);
  vec2 uvOuter = camCenter + (v_uv - vec2(0.5, 0.5)) / curZoom;
  vec2 uvInner = (uvOuter - u_zoomCenter) * u_zoomScale + vec2(0.5, 0.5);
  vec2 uvOuterC = clamp(uvOuter, 0.0, 1.0);
  vec4 colOuter = sampleOut(u_tex0, u_depthTex0, uvOuterC);

  float rInner = length(uvInner - vec2(0.5));
  float coreMask = 1.0 - smoothstep(0.28, 0.38, rInner);

  if (u_hasDepth == 1 && u_depthPreview == 0) {
    float dOuter = texture(u_depthTex0, uvOuterC).r;
    float midFly = sin(clamp(u_alpha, 0.0, 1.0) * 3.14159265);
    float dofBlur = smoothstep(0.52, 0.95, dOuter) * midFly * 0.0055 * (1.0 - coreMask);
    if (dofBlur > 0.0003) {
      vec3 bAcc = colOuter.rgb;
      bAcc += texture(u_tex0, clamp(uvOuterC + vec2(dofBlur, 0.0), 0.0, 1.0)).rgb;
      bAcc += texture(u_tex0, clamp(uvOuterC - vec2(dofBlur, 0.0), 0.0, 1.0)).rgb;
      bAcc += texture(u_tex0, clamp(uvOuterC + vec2(0.0, dofBlur), 0.0, 1.0)).rgb;
      bAcc += texture(u_tex0, clamp(uvOuterC - vec2(0.0, dofBlur), 0.0, 1.0)).rgb;
      colOuter = vec4(bAcc * 0.2, 1.0);
    }
  }

  float inBox = step(0.0, uvInner.x) * step(uvInner.x, 1.0) * step(0.0, uvInner.y) * step(uvInner.y, 1.0);
  if (inBox > 0.5 && u_alpha > 0.005) {
    vec2 uvInnerC = clamp(uvInner, 0.001, 0.999);
    vec4 colInner = sampleOut(u_tex1, u_depthTex1, uvInnerC);
    float fullFrameLock = smoothstep(0.86, 1.0, u_alpha);
    float edgeDist = min(min(uvInner.x, 1.0 - uvInner.x), min(uvInner.y, 1.0 - uvInner.y));
    float boxFeather = mix(smoothstep(0.0, 0.20, edgeDist), 1.0, smoothstep(0.94, 1.0, u_alpha));
    float coreReveal = smoothstep(0.12, 0.72, u_alpha);
    float wInner = mix(coreMask * coreReveal, boxFeather, fullFrameLock);
    outColor = applyMagicLens(mix(colOuter, colInner, clamp(wInner, 0.0, 1.0)));
  } else {
    outColor = applyMagicLens(colOuter);
  }
}
`;

window.DreamWarpShaders = {
  VERTEX_SHADER_SRC,
  FRAGMENT_SHADER_SRC,
};
