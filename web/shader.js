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

// Shared fragment prelude: uniforms + POM / sampling / lens helpers.
const FRAGMENT_COMMON_SRC = `#version 300 es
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
uniform sampler2D u_lensTex;
uniform int u_hasLensTex;

// u_mode: 0 = warp (incl. flip_v, color_invert), 1 = zoom (in/out), 2 = jigsaw tile, 3 = cinema transitions (20..24)
uniform int u_mode;
// u_warpType: 0=identity, 3=rotate180/90, 4=flip_v, 5=color_invert, 8=inner_circle, 9=concentric_rings, 10=hybrid, 11=roll_x_half, 12=rgb_cycle, 13=transpose, 14=luma_invert, 20=ripple_dissolve, 21=page_curl, 22=light_sweep, 23=depth_dissolve, 24=depth_peel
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
uniform float u_aspect;
uniform vec2 u_parallax;
uniform float u_pomWeight;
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
  if (u_hasDepth == 0 || u_parallaxOn == 0) {
    return uv;
  }
  // Weight-driven overscan (instead of the old screen-space borderGuard fade):
  // the previous borderGuard attenuated the parallax shift to zero across the outer 5% of
  // the frame, which compressed/stretched that border band (up to ~40% local gradient) and
  // made the whole frame edge look uniformly warped while the interior swayed.
  // Here we zoom the sampling frame inward by a margin equal to the maximum possible shift
  // (0.016 UV at full weight) so every ray-march sample stays inside [0,1] with no
  // spatially-varying attenuation. The margin is driven by the smoothed pom weight, so:
  //  - weight 0 (2.5D off, transitions, motion) returns uv untouched -> bit-identical framing;
  //  - weight 1 keeps a constant crop even when the parallax vector crosses zero (no bounce).
  float pomW = clamp(u_pomWeight, 0.0, 1.0);
  if (pomW <= 0.0005) {
    return uv;
  }
  float overscan = 0.016 * pomW;
  vec2 baseUV = vec2(0.5) + (uv - vec2(0.5)) * (1.0 - 2.0 * overscan);
  if (dot(u_parallax, u_parallax) < 1e-8) {
    return baseUV;
  }
  // Depth-edge guard: fade displacement to zero at silhouettes where soft depth maps smear.
  float dC = texture(dTex, baseUV).r;
  vec2 eps = vec2(0.004, 0.0);
  float dL = texture(dTex, clamp(baseUV - eps, 0.0, 1.0)).r;
  float dR = texture(dTex, clamp(baseUV + eps, 0.0, 1.0)).r;
  float dU = texture(dTex, clamp(baseUV - eps.yx, 0.0, 1.0)).r;
  float dD = texture(dTex, clamp(baseUV + eps.yx, 0.0, 1.0)).r;
  float depthGrad = abs(dL - dR) + abs(dU - dD);
  float edgeGuard = 1.0 - smoothstep(0.045, 0.18, depthGrad);
  vec2 maxShift = clamp(vec2(-u_parallax.x, u_parallax.y) * 0.014, vec2(-0.014), vec2(0.014)) * edgeGuard;
  if (dot(maxShift, maxShift) < 1e-12) {
    return baseUV;
  }
  const int STEPS = 8;
  float layerStep = 1.0 / float(STEPS);
  vec2 uvStep = maxShift * layerStep;
  vec2 curUV = baseUV;
  float curLayer = 1.0;
  float sampledD = dC;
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
  if (u_monumentLight == 1 && u_hasDepth == 1) {
    float eps = 1.0 / 256.0;
    float dL = texture(dTex, clamp(pomUV - vec2(eps, 0.0), 0.0, 1.0)).r;
    float dR = texture(dTex, clamp(pomUV + vec2(eps, 0.0), 0.0, 1.0)).r;
    float dU = texture(dTex, clamp(pomUV - vec2(0.0, eps), 0.0, 1.0)).r;
    float dD = texture(dTex, clamp(pomUV + vec2(0.0, eps), 0.0, 1.0)).r;
    vec3 norm = normalize(vec3((dL - dR) * 5.0, (dU - dD) * 5.0, 1.0));
    vec3 lightDir = normalize(vec3(-0.35 + u_parallax.x * 0.85, 0.45 + u_parallax.y * 0.85, 0.82));
    float ndl = max(dot(norm, lightDir), 0.0);
    float rim = pow(1.0 - max(norm.z, 0.0), 1.6) * 0.28;
    float baseAmb = 0.82;
    float diffGain = 0.30;
    col.rgb = clamp(col.rgb * (baseAmb + diffGain * ndl) + vec3(1.0, 0.94, 0.85) * (rim * ndl), 0.0, 1.0);
  }
  return col;
}

// Lightweight sampler for cinematic transitions (mode 3). It keeps depth-preview support
// but skips POM / monument relief; avoiding 10+ duplicated POM loops inside mode 3 keeps
// the monolithic shader ~3x faster to compile on ANGLE/D3D11 (blocks first paint).
vec4 samplePlain(sampler2D tex, sampler2D dTex, vec2 uv) {
  if (u_depthPreview == 1 && u_hasDepth == 1) {
    return vec4(turboDepthColor(texture(dTex, uv).r), 1.0);
  }
  return texture(tex, uv);
}

// Kept as a pass-through wrapper: the lock-to-target crossfade is applied ONCE in main()
// with POM-aware target sampling, so the end of a warp / quad_swap / transition blends into
// exactly the same view (2.5D parallax) that the next segment starts with.
vec4 lockToTarget(vec4 col) {
  return col;
}

vec4 sampleMagicAlt(vec2 uv) {
  if (u_hasLensTex == 1) {
    return texture(u_lensTex, uv);
  }
  if (u_hasTarget == 1) {
    return texture(u_tex1, uv);
  }
  vec2 altUV = uv;
  if (u_mode == 0) {
    if (u_warpType == 4) {
      altUV = vec2(uv.x, 1.0 - uv.y);
    } else if (u_warpType == 13) {
      altUV = vec2(uv.y, uv.x);
    } else if (u_warpType == 11) {
      altUV = vec2(fract(uv.x - 0.5), uv.y);
    } else if (u_warpType == 8) {
      vec2 d = uv - vec2(0.5);
      if (length(d) <= 0.42) altUV = vec2(0.5) - d;
    } else if (u_warpType == 9) {
      vec2 d = uv - vec2(0.5);
      float r = length(d);
      if (r <= 0.27) altUV = vec2(0.5) - d;
      else if (r <= 0.46) altUV = vec2(0.5) + vec2(d.y, -d.x);
    } else if (u_warpType == 3) {
      altUV = vec2(1.0) - uv;
    }
  }
  vec4 c = texture(u_tex0, clamp(altUV, 0.0, 1.0));
  if (u_mode == 0) {
    if (u_warpType == 14) {
      float m = (c.r + c.g + c.b) / 3.0;
      return vec4(clamp(c.rgb + vec3(1.0 - 2.0 * m), 0.0, 1.0), 1.0);
    }
    if (u_warpType == 5) {
      return vec4(1.0 - c.rgb, 1.0);
    }
    if (u_warpType == 12) {
      return vec4(c.g, c.b, c.r, 1.0);
    }
  }
  return c;
}

vec4 applyMagicLens(vec4 baseCol) {
  if (u_magicLens == 0) return baseCol;
  float asp = u_aspect > 0.01 ? u_aspect : 1.0;
  vec2 aspectScale = asp >= 1.0 ? vec2(asp, 1.0) : vec2(1.0, 1.0 / asp);
  vec2 toPx = (v_screenUV - u_lensCenter) * aspectScale;
  float dLens = length(toPx);
  if (dLens > u_lensRadius + 0.04) return baseCol;
  vec2 dir = dLens > 1e-4 ? (toPx / dLens) / aspectScale : vec2(0.0);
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
`;

// Core modes: 0 = optical warps, 1 = multi-scale zoom, 2 = jigsaw tiles.
// Specialized scene bodies: splitting the old monolithic core (mode 0/1/2 in one program)
// into three small programs cuts first-paint shader compile time on ANGLE/D3D11 from ~4.5s
// to ~0.3s for the zoom program; warp (~2s) and tile (~0.2s) link in parallel/lazily.
const FRAGMENT_ZOOM_BODY = `vec4 computeScene() {
  if (u_mode != 1) {
    return texture(u_tex0, clamp(v_uv, 0.0, 1.0));
  }
  // u_mode == 1: Continuous multi-scale zoom
  float curZoom = pow(max(u_zoomScale, 1.0001), clamp(u_alpha, 0.0, 1.0));
  float wCam = (1.0 - 1.0 / curZoom) / max(1.0 - 1.0 / max(u_zoomScale, 1.0001), 1e-4);
  vec2 camCenter = mix(vec2(0.5, 0.5), u_zoomCenter, wCam);
  vec2 uvOuter = camCenter + (v_uv - vec2(0.5, 0.5)) / curZoom;
  vec2 uvInner = (uvOuter - u_zoomCenter) * u_zoomScale + vec2(0.5, 0.5);
  vec2 uvOuterC = clamp(uvOuter, 0.0, 1.0);
  vec4 colOuter = sampleOut(u_tex0, u_depthTex0, uvOuterC);

  float rInner = length(uvInner - vec2(0.5));
  float coreMask = 1.0 - smoothstep(0.24, 0.36, rInner);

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
    // Natural zoom transition: the center core picture fades in first, then the inner
    // frame's feathered box dissolves in from the edges until it locks full-frame at 1.0
    // (original effect requested by the user — do not replace with an iris mask).
    float fullFrameLock = smoothstep(0.86, 1.0, u_alpha);
    float edgeDist = min(min(uvInner.x, 1.0 - uvInner.x), min(uvInner.y, 1.0 - uvInner.y));
    float boxFeather = mix(smoothstep(0.0, 0.20, edgeDist), 1.0, smoothstep(0.94, 1.0, u_alpha));
    float coreReveal = smoothstep(0.12, 0.72, u_alpha);
    float wInner = mix(coreMask * coreReveal, boxFeather, fullFrameLock);
    return mix(colOuter, colInner, clamp(wInner, 0.0, 1.0));
  }
  return colOuter;
}
`;

const FRAGMENT_WARP_BODY = `vec4 computeScene() {
  if (u_mode != 0) {
    return texture(u_tex0, clamp(v_uv, 0.0, 1.0));
  }
      if (u_warpType == 4) {
        float theta = clamp(u_alpha, 0.0, 1.0) * 3.14159265;
        float cosT = cos(theta);
        float denom = sign(cosT) * max(abs(cosT), 0.025);
        float ySrc = (v_uv.y - 0.5) / denom + 0.5;
        if (ySrc < 0.0 || ySrc > 1.0) {
          return vec4(0.02, 0.03, 0.07, 1.0);
        }
        float shade = 0.35 + 0.65 * abs(cosT);
        vec4 col = sampleOut(u_tex0, u_depthTex0, vec2(v_uv.x, ySrc));
        return lockToTarget(vec4(col.rgb * shade, 1.0));
      }

      if (u_warpType == 5) {
        vec4 col = sampleOut(u_tex0, u_depthTex0, v_uv);
        float r = length(v_uv - vec2(0.5)) / 0.7072;
        float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
        vec3 invCol = 1.0 - col.rgb;
        return lockToTarget(vec4(mix(col.rgb, invCol, wave), 1.0));
      }

      if (u_warpType == 8) {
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
        return vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0);
      }

      if (u_warpType == 9) {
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
        return vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0);
      }

      if (u_warpType == 10) {
        float a = clamp(u_alpha, 0.0, 1.0);
        vec2 pomUV = applyPOM(v_uv, u_depthTex0);
        if (a < 0.005) {
          if (u_depthPreview == 1 && u_hasDepth == 1) {
            return vec4(turboDepthColor(texture(u_depthTex0, pomUV).r), 1.0);
          }
          return texture(u_tex0, pomUV);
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
        return lockToTarget(vec4(acc / wSum, 1.0));
      }

      if (u_warpType == 11) {
        float a = clamp(u_alpha, 0.0, 1.0);
        vec2 uv = vec2(fract(v_uv.x - a * 0.5), v_uv.y);
        vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
        vec4 base = lockToTarget(col);
        return vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0);
      }

      if (u_warpType == 12) {
        vec4 col = sampleOut(u_tex0, u_depthTex0, v_uv);
        float r = length(v_uv - vec2(0.5)) / 0.7072;
        float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
        vec3 cycCol = vec3(col.g, col.b, col.r);
        return lockToTarget(vec4(mix(col.rgb, cycCol, wave), 1.0));
      }

      if (u_warpType == 13) {
        float theta = clamp(u_alpha, 0.0, 1.0) * 3.14159265;
        float cosT = cos(theta);
        float denom = sign(cosT) * max(abs(cosT), 0.025);
        vec2 p = v_uv - vec2(0.5);
        vec2 dPar = vec2(0.5 * (p.x + p.y));
        vec2 dPerp = p - dPar;
        vec2 src = vec2(0.5) + dPar + dPerp / denom;
        if (src.x < 0.0 || src.x > 1.0 || src.y < 0.0 || src.y > 1.0) {
          return vec4(0.02, 0.03, 0.07, 1.0);
        }
        float shade = 0.35 + 0.65 * abs(cosT);
        vec4 col = texture(u_tex0, src);
        return lockToTarget(vec4(col.rgb * shade, 1.0));
      }

      if (u_warpType == 14) {
        vec4 col = sampleOut(u_tex0, u_depthTex0, v_uv);
        float r = length(v_uv - vec2(0.5)) / 0.7072;
        float wave = smoothstep(r - 0.22, r + 0.05, clamp(u_alpha, 0.0, 1.0) * 1.27 - 0.05);
        float meanRgb = (col.r + col.g + col.b) / 3.0;
        vec3 invLuma = clamp(col.rgb + vec3(1.0 - 2.0 * meanRgb), 0.0, 1.0);
        return lockToTarget(vec4(mix(col.rgb, invLuma, wave), 1.0));
      }

      vec2 dst = v_uv * 2.0 - 1.0;
      vec2 src = applyWarp(dst, u_warpType, u_alpha, u_strength);
      vec2 uv = clamp(src * 0.5 + 0.5, 0.0, 1.0);
      vec4 col = sampleOut(u_tex0, u_depthTex0, uv);
      vec4 base = lockToTarget(col);
      return vec4(overlayXrayGrid(base.rgb, uv, v_uv), 1.0);
  
  return texture(u_tex0, clamp(v_uv, 0.0, 1.0));
}
`;

const FRAGMENT_TILE_BODY = `vec4 computeScene() {
  if (u_mode != 2) {
    return texture(u_tex0, clamp(v_uv, 0.0, 1.0));
  }
      // Jigsaw / quad_swap tiles: use the same POM sampling as neighbouring zoom / warp
      // segments so the 2.5D viewpoint does not jump at segment boundaries.
      vec2 qUV = clamp(v_uv, 0.0, 1.0);
      return sampleOut(u_tex0, u_depthTex0, qUV);
  
  return texture(u_tex0, clamp(v_uv, 0.0, 1.0));
}
`;

// Mode 3 only: cinema transitions (ripple / page curl / light sweep / depth dissolve / depth peel).
// Split into its own program so it links lazily in the background; previously the monolithic
// shader took 7-9s to link on integrated GPUs (ANGLE/D3D11) and blocked first paint.
const FRAGMENT_TRANSITION_BODY = `vec4 computeScene() {
  if (u_mode == 3) {
    float a = clamp(u_alpha, 0.0, 1.0);
    if (u_warpType == 20) {
      vec2 d = v_uv - vec2(0.5);
      float r = length(d) / 0.7072;
      float front = a * 1.35 - 0.15;
      float waveEnv = exp(-pow((r - front) * 9.0, 2.0)) * sin(a * 3.14159265);
      float ripple = sin((r - front) * 42.0) * 0.032 * waveEnv;
      vec2 dir = r > 1e-4 ? d / length(d) : vec2(0.0);
      vec4 c0 = samplePlain(u_tex0, u_depthTex0, clamp(v_uv + dir * ripple, 0.0, 1.0));
      vec4 c1 = samplePlain(u_tex1, u_depthTex1, clamp(v_uv - dir * ripple * 0.45, 0.0, 1.0));
      float mask = smoothstep(front - 0.18, front + 0.06, r);
      vec3 col = mix(c1.rgb, c0.rgb, mask);
      col += vec3(0.45, 0.78, 1.0) * waveEnv * 0.32;
      return vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv + dir * ripple, v_uv), 1.0);
    }

    if (u_warpType == 21) {
      float curlX = 1.18 - a * 1.36;
      float radius = 0.13 * sin(a * 3.14159265) + 0.025;
      float dist = v_uv.x - curlX;
      vec4 c1 = samplePlain(u_tex1, u_depthTex1, v_uv);
      if (dist > radius) {
        float shadow = smoothstep(radius, radius + 0.22, dist);
        vec3 col = c1.rgb * (0.35 + 0.65 * shadow);
        return vec4(overlayXrayGrid(col, v_uv, v_uv), 1.0);
      }
      if (dist > 0.0) {
        float theta = asin(clamp(dist / max(radius, 1e-4), 0.0, 1.0));
        float arcFront = curlX + radius * theta;
        float arcBack = curlX + radius * (3.14159265 - theta);
        float shade = 0.55 + 0.45 * cos(theta);
        if (arcBack <= 1.0) {
          vec4 cBack = samplePlain(u_tex0, u_depthTex0, vec2(arcBack, v_uv.y));
          vec3 paper = mix(cBack.rgb * 0.72, vec3(0.92, 0.89, 0.82), 0.32) * shade;
          return vec4(overlayXrayGrid(paper, vec2(arcBack, v_uv.y), v_uv), 1.0);
        }
        vec4 cFront = samplePlain(u_tex0, u_depthTex0, vec2(clamp(arcFront, 0.0, 1.0), v_uv.y));
        return vec4(overlayXrayGrid(cFront.rgb * shade, vec2(arcFront, v_uv.y), v_uv), 1.0);
      }
      vec4 c0 = samplePlain(u_tex0, u_depthTex0, v_uv);
      return vec4(overlayXrayGrid(c0.rgb, v_uv, v_uv), 1.0);
    }

    if (u_warpType == 22) {
      float diag = (v_uv.x * 0.72 + v_uv.y * 0.28);
      float sweepPos = -0.22 + a * 1.44;
      float beam = exp(-pow((diag - sweepPos) / 0.085, 2.0)) * sin(a * 3.14159265);
      float reveal = 1.0 - smoothstep(sweepPos - 0.06, sweepPos + 0.08, diag);
      vec4 c0 = samplePlain(u_tex0, u_depthTex0, v_uv);
      vec4 c1 = samplePlain(u_tex1, u_depthTex1, v_uv);
      vec3 col = mix(c0.rgb, c1.rgb, reveal) + vec3(1.0, 0.84, 0.48) * beam * 0.55;
      return vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv, v_uv), 1.0);
    }

    if (u_warpType == 24) {
      float d0 = u_hasDepth == 1 ? texture(u_depthTex0, v_uv).r : (1.0 - length(v_uv - vec2(0.5)));
      float layer = floor(clamp(d0, 0.0, 0.999) * 5.0) / 5.0;
      float lp = clamp((a * 1.45 - (1.0 - layer) * 0.45) / 0.55, 0.0, 1.0);
      float easeL = lp * lp * (3.0 - 2.0 * lp);
      float side = v_uv.x >= 0.5 ? 1.0 : -1.0;
      vec2 peelUV = v_uv - vec2(side * easeL * (0.28 + 0.35 * layer), 0.0);
      float inBounds = step(0.0, peelUV.x) * step(peelUV.x, 1.0);
      float fgAlpha = (1.0 - easeL) * inBounds;
      vec4 c0 = samplePlain(u_tex0, u_depthTex0, clamp(peelUV, 0.0, 1.0));
      vec2 peekUV = clamp(v_uv + vec2(u_parallax.x * 0.03 * (1.0 - a), 0.0), 0.0, 1.0);
      vec4 c1 = samplePlain(u_tex1, u_depthTex1, peekUV);
      float edgeGlow = exp(-pow((fgAlpha - 0.5) * 6.0, 2.0)) * sin(a * 3.14159265);
      vec3 col = mix(c1.rgb, c0.rgb, fgAlpha) + vec3(0.45, 0.85, 1.0) * edgeGlow * 0.25;
      return vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), peelUV, v_uv), 1.0);
    }

    float d0 = u_hasDepth == 1 ? texture(u_depthTex0, v_uv).r : (1.0 - length(v_uv - vec2(0.5)));
    float n = fract(sin(dot(floor(v_uv * 220.0), vec2(12.9898, 78.233))) * 43758.5453);
    float order = clamp((1.0 - d0) * 0.65 + n * 0.35, 0.0, 1.0);
    float thresh = a * 1.24 - 0.12;
    float edgeGlow = exp(-pow((order - thresh) * 14.0, 2.0)) * sin(a * 3.14159265);
    float mask = smoothstep(thresh - 0.08, thresh + 0.08, order);
    vec2 driftUV = clamp(v_uv + vec2(0.0, -0.025 * (1.0 - mask) * (1.0 - a)), 0.0, 1.0);
    vec4 c0 = samplePlain(u_tex0, u_depthTex0, driftUV);
    vec4 c1 = samplePlain(u_tex1, u_depthTex1, v_uv);
    vec3 col = mix(c1.rgb, c0.rgb, mask) + vec3(0.45, 0.85, 1.0) * edgeGlow * 0.65;
    return vec4(overlayXrayGrid(clamp(col, 0.0, 1.0), v_uv, v_uv), 1.0);
  }
  return texture(u_tex0, v_uv);
}
`;

const FRAGMENT_MAIN_SRC = `void main() {
  vec4 baseCol = computeScene();
  // Lock-to-target crossfade (single exit): sample the target through the same POM /
  // overscan path the next segment starts with, avoiding a visible pop at cut points.
  if (u_mode != 1 && u_hasTarget == 1 && u_alpha > 0.88) {
    float lockW = smoothstep(0.88, 1.0, clamp(u_alpha, 0.0, 1.0));
    vec4 tgtCol = sampleOut(u_tex1, u_depthTex1, v_screenUV);
    baseCol = mix(baseCol, tgtCol, lockW);
  }
  outColor = applyMagicLens(baseCol);
}
`;

const FRAGMENT_ZOOM_SHADER_SRC = FRAGMENT_COMMON_SRC + FRAGMENT_ZOOM_BODY + FRAGMENT_MAIN_SRC;
const FRAGMENT_WARP_SHADER_SRC = FRAGMENT_COMMON_SRC + FRAGMENT_WARP_BODY + FRAGMENT_MAIN_SRC;
const FRAGMENT_TILE_SHADER_SRC = FRAGMENT_COMMON_SRC + FRAGMENT_TILE_BODY + FRAGMENT_MAIN_SRC;
const TRANSITION_FRAGMENT_SHADER_SRC = FRAGMENT_COMMON_SRC + FRAGMENT_TRANSITION_BODY + FRAGMENT_MAIN_SRC;

window.DreamWarpShaders = {
  VERTEX_SHADER_SRC,
  FRAGMENT_ZOOM_SHADER_SRC,
  FRAGMENT_WARP_SHADER_SRC,
  FRAGMENT_TILE_SHADER_SRC,
  TRANSITION_FRAGMENT_SHADER_SRC,
};
