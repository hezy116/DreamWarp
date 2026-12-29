(() => {
  const WARP_TYPE_MAP = {
    identity: 0,
    rotate180: 3,
    flip_v: 4,
    color_invert: 5,
    inner_circle: 8,
    concentric_rings: 9,
    hybrid: 10,
    roll_x_half: 11,
    rgb_cycle: 12,
    transpose: 13,
    luma_invert: 14,
  };
  const TRANSITION_TYPE_MAP = {
    ripple_dissolve: 20,
    page_curl: 21,
    light_sweep: 22,
    depth_dissolve: 23,
    depth_peel: 24,
  };
  const PARTICLE_TRANSITIONS = {
    dust_vortex: 0,
    dust_wind: 1,
    dust_implode: 2,
    ot_particles: 3,
  };
  const FEATURE_TRANSITIONS = {
    mosaic_flip: "mosaic_flip",
  };

  const canvas = document.getElementById("glCanvas");
  // Fullscreen post-processing quad: MSAA and a preserved back-buffer are pure overhead
  // here (no geometry edges to smooth, nothing reads the canvas back), so disable both
  // for much better frame pacing on integrated GPUs.
  const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
  if (!gl) {
    alert("WebGL2 is required to run DreamWarp Viewer.");
    return;
  }

  function compileShader(type, src) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  // Link programs without blocking the main thread: with KHR_parallel_shader_compile
  // the GPU-process compile overlaps manifest + texture loading, and we poll completion
  // instead of stalling on LINK_STATUS.
  const parallelCompileExt = gl.getExtension("KHR_parallel_shader_compile");
  let vertexShader = null;
  try {
    vertexShader = compileShader(gl.VERTEX_SHADER, window.DreamWarpShaders.VERTEX_SHADER_SRC);
  } catch (err) {
    console.error("WebGL2 Shader Error:", err);
    const st = document.getElementById("stageTitle");
    if (st) st.textContent = `WebGL2 Error: ${err.message || err}`;
    return;
  }

  function createProgramBundle(fragSrc) {
    const prog = gl.createProgram();
    gl.attachShader(prog, vertexShader);
    gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    return { program: prog, ready: false, failed: false, posLoc: -1, uvLoc: -1, uniforms: null };
  }

  // Specialized programs: zoom (mode 1, ~0.6s) is needed first for most stories and links
  // almost immediately; warp (mode 0, ~2-3s) and tile (mode 2, ~0.2s) link in parallel and
  // are painted as soon as they are ready. Cinema transitions (mode 3) are linked lazily.
  let zoomBundle = null;
  let warpBundle = null;
  let tileBundle = null;
  let transBundle = null;
  let transCompileStarted = false;
  try {
    zoomBundle = createProgramBundle(window.DreamWarpShaders.FRAGMENT_ZOOM_SHADER_SRC);
    warpBundle = createProgramBundle(window.DreamWarpShaders.FRAGMENT_WARP_SHADER_SRC);
    tileBundle = createProgramBundle(window.DreamWarpShaders.FRAGMENT_TILE_SHADER_SRC);
  } catch (err) {
    console.error("WebGL2 Shader Error:", err);
    const st = document.getElementById("stageTitle");
    if (st) st.textContent = `WebGL2 Error: ${err.message || err}`;
    return;
  }

  let shaderReady = false;
  let activeBundle = null;
  let posLoc = -1;
  let uvLoc = -1;
  let uniforms = {};
  let particleMorph = null;
  let featureTransitions = null;
  const monumentKit = window.DreamMonumentKit ? new window.DreamMonumentKit() : null;

  // 1x1 neutral fallback depth texture so TEXTURE2/TEXTURE3 are always complete
  const fallbackDepthTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, fallbackDepthTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // Fullscreen quad buffer
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  // Dynamic 16-tile (96 vertices * 4 floats: x, y, u, v) buffer for Jigsaw
  const jigsawBuf = gl.createBuffer();
  const jigsawVerts = new Float32Array(16 * 6 * 4);

  function bundleLinkComplete(bundle) {
    if (!bundle || bundle.ready || bundle.failed) return true;
    if (parallelCompileExt && !gl.getProgramParameter(bundle.program, parallelCompileExt.COMPLETION_STATUS_KHR)) {
      return false;
    }
    return true;
  }

  function activateBundle(bundle) {
    if (!bundle || !bundle.ready) return false;
    if (activeBundle !== bundle) {
      gl.useProgram(bundle.program);
      activeBundle = bundle;
      posLoc = bundle.posLoc;
      uvLoc = bundle.uvLoc;
      uniforms = bundle.uniforms;
    }
    return true;
  }

  function finalizeBundle(bundle) {
    if (!bundle || bundle.ready || bundle.failed) return;
    try {
      const p = bundle.program;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p) || "Program link failed");
      }
      bundle.posLoc = gl.getAttribLocation(p, "a_pos");
      bundle.uvLoc = gl.getAttribLocation(p, "a_uv");
      bundle.uniforms = {
        useCustomUV: gl.getUniformLocation(p, "u_useCustomUV"),
        parallaxOn: gl.getUniformLocation(p, "u_parallaxOn"),
        hasDepth: gl.getUniformLocation(p, "u_hasDepth"),
        hasTarget: gl.getUniformLocation(p, "u_hasTarget"),
        depthPreview: gl.getUniformLocation(p, "u_depthPreview"),
        xrayGrid: gl.getUniformLocation(p, "u_xrayGrid"),
        monumentLight: gl.getUniformLocation(p, "u_monumentLight"),
        magicLens: gl.getUniformLocation(p, "u_magicLens"),
        lensCenter: gl.getUniformLocation(p, "u_lensCenter"),
        lensRadius: gl.getUniformLocation(p, "u_lensRadius"),
        aspect: gl.getUniformLocation(p, "u_aspect"),
        lensTex: gl.getUniformLocation(p, "u_lensTex"),
        hasLensTex: gl.getUniformLocation(p, "u_hasLensTex"),
        parallax: gl.getUniformLocation(p, "u_parallax"),
        pomWeight: gl.getUniformLocation(p, "u_pomWeight"),
        tex0: gl.getUniformLocation(p, "u_tex0"),
        tex1: gl.getUniformLocation(p, "u_tex1"),
        depthTex0: gl.getUniformLocation(p, "u_depthTex0"),
        depthTex1: gl.getUniformLocation(p, "u_depthTex1"),
        mode: gl.getUniformLocation(p, "u_mode"),
        warpType: gl.getUniformLocation(p, "u_warpType"),
        alpha: gl.getUniformLocation(p, "u_alpha"),
        time: gl.getUniformLocation(p, "u_time"),
        strength: gl.getUniformLocation(p, "u_strength"),
        zoomScale: gl.getUniformLocation(p, "u_zoomScale"),
        zoomCenter: gl.getUniformLocation(p, "u_zoomCenter"),
      };
      bundle.ready = true;
    } catch (err) {
      bundle.failed = true;
      console.error("WebGL2 Shader Error:", err);
      if (bundle === zoomBundle) {
        const st = document.getElementById("stageTitle");
        if (st) st.textContent = `WebGL2 Error: ${err.message || err}`;
      }
    }
  }

  // Deferred until the main program is linked so the ambient sky/firefly canvas does not
  // compete with GPU-process shader compilation during page load.
  function ensurePlayerSky() {
    if (!shaderReady) return;
    if (playerSkyBg && playerFirefliesFg && window.DreamCinemaReel && !playerSkyCtrl) {
      playerSkyCtrl = window.DreamCinemaReel.createDreamSkyAndFireflies(playerSkyBg, playerFirefliesFg, undefined, { scale: 0.75, minFrameMs: 50 });
      playerSkyCtrl.syncThemeColors();
    }
  }

  function pollShaderBundles() {
    let pendingWork = false;
    let newlyReady = false;
    for (const b of [zoomBundle, warpBundle, tileBundle]) {
      if (!b || b.ready || b.failed) continue;
      if (bundleLinkComplete(b)) {
        finalizeBundle(b);
        if (b.ready) newlyReady = true;
      } else {
        pendingWork = true;
      }
    }
    if (!shaderReady) {
      if (zoomBundle && zoomBundle.failed) return;
      if (zoomBundle && zoomBundle.ready) {
        particleMorph = window.DreamParticleMorph ? new window.DreamParticleMorph(gl) : null;
        featureTransitions = window.DreamFeatureTransitions ? new window.DreamFeatureTransitions(gl) : null;
        shaderReady = true;
        activateBundle(zoomBundle);
        if (currentManifest) render();
        ensurePlayerSky();
        newlyReady = false;
      } else {
        pendingWork = true;
      }
    }
    if (shaderReady) {
      if (!transCompileStarted && window.DreamWarpShaders.TRANSITION_FRAGMENT_SHADER_SRC) {
        transCompileStarted = true;
        try {
          transBundle = createProgramBundle(window.DreamWarpShaders.TRANSITION_FRAGMENT_SHADER_SRC);
        } catch (err) {
          console.warn("Cinema transition shader unavailable:", err);
          transBundle = { program: null, ready: false, failed: true, posLoc: -1, uvLoc: -1, uniforms: null };
        }
      }
      if (transBundle && !transBundle.ready && !transBundle.failed) {
        if (bundleLinkComplete(transBundle)) {
          finalizeBundle(transBundle);
          if (transBundle.ready) newlyReady = true;
        } else {
          pendingWork = true;
        }
      }
      if (newlyReady && currentManifest) render();
    }
    if (pendingWork) setTimeout(pollShaderBundles, 24);
  }
  setTimeout(pollShaderBundles, 0);

  // DOM elements
  const presetSelect = document.getElementById("presetSelect");
  const viewModeSelect = document.getElementById("viewModeSelect");
  const playModeBtn = document.getElementById("playModeBtn");
  const storyMapBtn = document.getElementById("storyMapBtn");
  const soundBtn = document.getElementById("soundBtn");
  const storyMapModal = document.getElementById("storyMapModal");
  const cinemaSubBtn = document.getElementById("cinemaSubBtn");
  const magicLensBtn = document.getElementById("magicLensBtn");
  const mechCanvas = document.getElementById("mechCanvas");
  const interactCanvas = document.getElementById("interactCanvas");
  const freeformInteract = (window.DreamFreeformInteract && interactCanvas)
    ? new window.DreamFreeformInteract(interactCanvas, monumentKit)
    : null;
  const storyMap = (window.DreamStoryMap && storyMapModal)
    ? new window.DreamStoryMap(storyMapModal, (target) => handleMapNodeJump(target))
    : null;
  const onCanvasMech = (window.DreamOnCanvasMechanisms && mechCanvas)
    ? new window.DreamOnCanvasMechanisms(mechCanvas, monumentKit, {
        onProgress: (u) => {
          if (!currentManifest) return;
          const { idx } = getSegmentAndLocalAlpha(timelineT);
          timelineT = idx + Math.max(0, Math.min(0.995, u));
          render();
        },
        onComplete: () => {
          if (!currentManifest) return;
          const { idx } = getSegmentAndLocalAlpha(timelineT);
          completedInteractSegs.add(idx);
          waitingForInteract = null;
          playing = false;
          playBtn.textContent = "▶ 自动穿行";
          springSnapTarget = Math.min(currentManifest.segments.length, idx + 0.998);
          pendingSnapComplete = true;
          render();
        },
        onRightLens: (on) => {
          if (on && !rightMouseLens && !magicLensMode && !shiftLens) {
            lockMagicLensPreview(lastPointerUV[0], lastPointerUV[1]);
          } else if (!on && !magicLensMode && !shiftLens) {
            clearMagicLensPreview();
          }
          rightMouseLens = on;
          render();
        },
        onPointerMoveUV: (u, v, buttons) => {
          pointerActive = true;
          lastPointerUV = [u, v];
          rightMouseLens = Boolean(buttons & 2) && canUseMagicLens();
        },
      })
    : null;
  const parallaxBtn = document.getElementById("parallaxBtn");
  const depthLightBtn = document.getElementById("depthLightBtn");
  const startOverlay = document.getElementById("startOverlay");
  const startStoryTitle = document.getElementById("startStoryTitle");
  const startStoryDesc = document.getElementById("startStoryDesc");
  const startInteractiveBtn = document.getElementById("startInteractiveBtn");
  const startCinemaBtn = document.getElementById("startCinemaBtn");
  const xrayPanel = document.getElementById("xrayPanel");
  const hudOverlay = document.getElementById("hudOverlay");
  const topHudPill = document.getElementById("topHudPill");
  const interactCue = document.getElementById("interactCue");
  const clueTray = document.getElementById("clueTray");
  const flashbackCard = document.getElementById("flashbackCard");
  const flashbackImg = document.getElementById("flashbackImg");
  const flashbackTag = document.getElementById("flashbackTag");
  const flashbackQuote = document.getElementById("flashbackQuote");
  const cinemaBar = document.getElementById("cinemaBar");
  const cinemaBeat = document.getElementById("cinemaBeat");
  const cinemaText = document.getElementById("cinemaText");
  const cinemaBeatsDots = document.getElementById("cinemaBeatsDots");
  const dagOverlay = document.getElementById("dagOverlay");
  const viewportCard = document.getElementById("viewportCard");
  const theaterLayout = document.getElementById("theaterLayout");
  const directorBtn = document.getElementById("directorBtn");
  const devModeBtn = document.getElementById("devModeBtn");
  const controlDock = document.getElementById("controlDock");
  const gallerySettingsBtn = document.getElementById("gallerySettingsBtn");
  const galleryPopover = document.getElementById("galleryPopover");
  const canvasGrid = document.getElementById("canvasGrid");
  const directorDrawer = document.getElementById("directorDrawer");
  const apiServerHint = document.getElementById("apiServerHint");
  const apiProviderSelect = document.getElementById("apiProviderSelect");
  const apiBaseUrl = document.getElementById("apiBaseUrl");
  const apiModel = document.getElementById("apiModel");
  const apiKeyInput = document.getElementById("apiKeyInput");
  const testApiBtn = document.getElementById("testApiBtn");
  const apiStatusText = document.getElementById("apiStatusText");
  const storyInput = document.getElementById("storyInput");
  const opSelect = document.getElementById("opSelect");
  const stylePresetSelect = document.getElementById("stylePresetSelect");
  const customStyleInput = document.getElementById("customStyleInput");
  const stageCountSelect = document.getElementById("stageCountSelect");
  const coreModeSelect = document.getElementById("coreModeSelect");
  const outpaintScaleSelect = document.getElementById("outpaintScaleSelect");
  const seedCountSelect = document.getElementById("seedCountSelect");
  const skipPaletteChk = document.getElementById("skipPaletteChk");
  const bibleBtn = document.getElementById("bibleBtn");
  const choreographBtn = document.getElementById("choreographBtn");
  const loadCurrentSbBtn = document.getElementById("loadCurrentSbBtn");
  const validateSbBtn = document.getElementById("validateSbBtn");
  const compileStoryBtn = document.getElementById("compileStoryBtn");
  const downloadSbBtn = document.getElementById("downloadSbBtn");
  const directorStatus = document.getElementById("directorStatus");
  const directorPreview = document.getElementById("directorPreview");

  const referenceCard = document.getElementById("referenceCard");
  const refImg = document.getElementById("refImg");
  const refTitle = document.getElementById("refTitle");
  const segmentBadge = document.getElementById("segmentBadge");
  const stageTitle = document.getElementById("stageTitle");
  const storySubtitle = document.getElementById("storySubtitle");
  const stagePrompts = document.getElementById("stagePrompts");
  const playBtn = document.getElementById("playBtn");
  const resetBtn = document.getElementById("resetBtn");
  const timelineSlider = document.getElementById("timelineSlider");
  const tValue = document.getElementById("tValue");
  const speedSlider = document.getElementById("speedSlider");
  const speedValue = document.getElementById("speedValue");
  const segmentPills = document.getElementById("segmentPills");
  const galleryHomeLink = document.getElementById("galleryHomeLink");
  const aspectRatioSelect = document.getElementById("aspectRatioSelect");
  const aspectBadge = document.getElementById("aspectBadge");
  const liveStoryMap = document.getElementById("liveStoryMap");
  const mapLegend = document.getElementById("mapLegend");
  const endingStoryPanel = document.getElementById("endingStoryPanel");
  const endingStoryTitle = document.getElementById("endingStoryTitle");
  const endingStreamText = document.getElementById("endingStreamText");
  const endingReturnMapBtn = document.getElementById("endingReturnMapBtn");
  const endingRewindForkBtn = document.getElementById("endingRewindForkBtn");
  const endingRestartBtn = document.getElementById("endingRestartBtn");
  const dwellProgressBar = document.getElementById("dwellProgressBar");
  const lensHintBadge = document.getElementById("lensHintBadge");
  const pomHintBadge = document.getElementById("pomHintBadge");
  const playerSkyBg = document.getElementById("playerSkyBg");
  const playerFirefliesFg = document.getElementById("playerFirefliesFg");

  const textureCache = new Map();
  let playerSkyCtrl = null;
  let currentManifest = null;
  let timelineT = 0;
  let playing = false;
  let speed = 0.30;
  let lastFrameTime = performance.now();
  const scheduleAnimation = window.__dreamWarpScheduleFrame || requestAnimationFrame.bind(window);
  let compareOpen = false;
  // 2.5D 定格展演默认开启：只在画面真正定格时展示景深视差，推拉/转场/互动等待时自动关闭。
  let parallaxEnabled = true;
  let depthLightEnabled = false;
  let cinemaSubEnabled = true;
  let interactiveMode = true;
  let magicLensMode = false;
  let rightMouseLens = false;
  let shiftLens = false;
  let pointerDown = false;
  let waitingForInteract = null;
  const completedInteractSegs = new Set();
  let maxReachedSeg = 0;
  let rewindState = null;
  let dwellTotal = 0;
  let dagSubtreeDepths = new Map();
  let lastMapRenderKey = "";
  let lastPillsKey = "";
  let autoEndingHold = false;
  let lastPointerUV = [0.5, 0.5];
  let lastLensTargetUV = [0.5, 0.5];
  let lensUV = [0.5, 0.5];
  let lockedLensTexKey = null;
  let lockedLensLabel = "";
  let devMode = false;
  let pendingSnapComplete = false;
  let pendingDagAdvanceNodeId = null;
  let endingStreamTimer = null;

  function isMonumentStyleStory() {
    return Boolean(currentManifest && currentManifest.theme === "monument");
  }

  function showStartOverlay(manifest) {
    if (!startOverlay || !manifest) return;
    if (startStoryTitle) {
      startStoryTitle.textContent = manifest.title || "幻梦空间";
    }
    if (startStoryDesc) {
      const segCount = Array.isArray(manifest.segments) ? manifest.segments.length : 1;
      const hasDag = Boolean(manifest.dag && manifest.dag.nodes);
      const branchHint = hasDag ? " · 含多结局分支剧情" : "";
      startStoryDesc.textContent = `全片共 ${segCount} 幕连续光学幻境${branchHint}。请选择一种观演方式开启本片：`;
    }
    startOverlay.classList.remove("hidden");
  }

  function startFromOverlay(useInteractive) {
    interactiveMode = Boolean(useInteractive);
    if (playModeBtn) {
      playModeBtn.textContent = interactiveMode ? "🎮 互动模式" : "🎬 自动影院";
      playModeBtn.classList.toggle("primary", interactiveMode);
      playModeBtn.classList.toggle("secondary", !interactiveMode);
    }
    if (startOverlay) startOverlay.classList.add("hidden");
    playing = true;
    playBtn.textContent = "⏸ 暂停";
    render();
  }

  const INTERACTIVE_TR_SET = new Set([
    "mosaic_flip",
    "ot_particles",
    "depth_peel",
    "dust_vortex",
    "dust_wind",
    "dust_implode",
  ]);

  function isDualPortalSeg(seg) {
    if (!seg) return false;
    if ((seg.title || "").includes("dual_portal")) return true;
    return Array.isArray(seg.center) && (Math.abs(seg.center[0] - 0.5) > 0.05 || Math.abs(seg.center[1] - 0.5) > 0.05);
  }

  function getResolvedTransition(seg) {
    if (!seg) return null;
    if (seg.type === "transition") {
      return transitionOverride !== "auto" ? transitionOverride : (seg.transition || "ripple_dissolve");
    }
    if (isDualPortalSeg(seg)) return null;
    if (transitionOverride !== "auto" && (seg.type === "zoom" || seg.type === "zoom_in" || seg.type === "zoom_out")) {
      return transitionOverride;
    }
    return null;
  }

  let pomWeightCur = 0.0;
  let pomPointerActive = false;
  let pomPointerX = 0.0;
  let pomPointerY = 0.0;

  // 2.5D 定格展演目标权重：仅当画面真正静止（start/end 停留、identity 静止幕、暂停在定格
  // 帧）时才为 1；任何镜头运动（zoom 推拉、warp、quad_swap、转场、弹簧吸附、星图回溯、
  // 等待互动 / 选择分支）期间严格为 0，避免过渡中错位/虚影。平滑值 pomWeightCur 在
  // animate() 中缓慢趋近目标值，保证进出定格时柔和过渡、不在运动中启用。
  function computePomTarget(overlayUp) {
    if (!parallaxEnabled || !currentManifest || overlayUp) return 0;
    if (rewindState || springSnapTarget !== null) return 0;
    if (magicLensMode || rightMouseLens || shiftLens) return 0;
    const st = getSegmentAndLocalAlpha(timelineT);
    const seg = st.seg;
    if (!seg) return 0;
    if (seg.type === "warp" && seg.warp === "identity") return 1;
    const atRest = st.localU <= 0.002 || st.localU >= 0.997;
    if (!atRest) return 0;
    if (waitingForInteract) return 0;
    // 计时结束但鼠标仍停在画布上：保持 2.5D 开启，直到鼠标离开画布才进入下一幕。
    if (dwellHeldForPointer) return 1;
    // 停留倒计时快结束前 0.3 秒就淡出，确保真正开始运动时权重已经归零。
    if (dwellRemaining > 0.3) return 1;
    if (!playing && dwellRemaining <= 0) return 1; // 用户暂停 / 结局停留的静止画面
    return 0;
  }

  function triggerTextReveal(el) {
    if (!el) return;
    el.classList.remove("dream-text-reveal");
    void el.offsetWidth;
    el.classList.add("dream-text-reveal");
  }

  function setCueText(text, isBeat = false, withAutoBtn = false, segIdx = -1) {
    if (!interactCue) return;
    const prevKey = interactCue.dataset.cueKey || "";
    const nextKey = `${isBeat ? "1" : "0"}:${text}`;
    interactCue.classList.remove("hidden", "active-beat", "glow-active", "subtle");
    interactCue.classList.add(isBeat ? "active-beat" : "subtle");
    if (isBeat) interactCue.classList.add("glow-active");
    if (prevKey !== nextKey) {
      interactCue.dataset.cueKey = nextKey;
      interactCue.textContent = "";
      const span = document.createElement("span");
      span.textContent = text;
      interactCue.appendChild(span);
      if (withAutoBtn) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cue-btn";
        btn.textContent = "⚡ 自动演示";
        btn.onclick = (e) => {
          e.stopPropagation();
          if (segIdx >= 0) completedInteractSegs.add(segIdx);
          waitingForInteract = null;
          playing = true;
          playBtn.textContent = "⏸ 暂停";
          render();
        };
        interactCue.appendChild(btn);
      }
      if (isBeat) triggerTextReveal(interactCue);
    }
  }
  function hideCue() {
    if (!interactCue) return;
    if (!interactCue.classList.contains("hidden")) interactCue.classList.add("hidden");
    interactCue.classList.remove("active-beat", "glow-active");
    interactCue.dataset.cueKey = "";
  }

  let springSnapTarget = null;
  let lastTickStep = -1;
  const transitionOverride = "auto";
  let manualBeatState = { segIdx: -1, beatIdx: -1 };
  let lastDotsKey = "";
  let dwellRemaining = 0;
  let dwellHeldForPointer = false;
  let pointerOnCanvas = false;
  let lastDwellSeg = -1;
  let lastEndDwellSeg = -1;
  let dagState = null;
  let depthPreviewEnabled = false;
  let xrayEnabled = false;
  let dragState = null;
  let targetParallax = [0.0, 0.0];
  let curParallax = [0.0, 0.0];
  let pointerActive = false;
  let activeChoreography = null;
  let activeStoryBible = null;
  let activeDirectorTrace = null;
  let activeDirectorAudit = null;
  const BUNDLE = window.DREAMWARP_BUNDLE || null;
  let standaloneMode = Boolean(BUNDLE);

  function resolveAssetUrl(relPath, bustCache = true) {
    if (BUNDLE && BUNDLE.assets && BUNDLE.assets[relPath]) {
      return BUNDLE.assets[relPath];
    }
    return bustCache ? `../outputs/${relPath}?v=${Date.now()}` : `../outputs/${relPath}`;
  }

  const MAX_CACHED_TEXTURES = 96;
  const SEGMENT_TEXTURE_KEYS = [
    "texture",
    "target_texture",
    "outer_texture",
    "inner_texture",
    "left_texture",
    "right_texture",
    "depth_texture",
    "target_depth_texture",
    "outer_depth_texture",
    "inner_depth_texture",
    "left_depth_texture",
    "right_depth_texture",
  ];
  const pendingTextureLoads = new Map();
  let pendingRenderAfterLoad = false;
  let manifestLoadToken = 0;

  function segmentTextureKeys(seg) {
    const keys = [];
    if (!seg) return keys;
    for (const k of SEGMENT_TEXTURE_KEYS) {
      if (seg[k]) keys.push(seg[k]);
    }
    return keys;
  }

  function isSegmentLoaded(idx) {
    const seg = currentManifest && currentManifest.segments && currentManifest.segments[idx];
    if (!seg) return true;
    for (const k of segmentTextureKeys(seg)) {
      if (!textureCache.has(k)) return false;
    }
    return true;
  }

  function ensureSegmentTextures(idx) {
    if (!currentManifest || !currentManifest.segments) return;
    const seg = currentManifest.segments[idx];
    if (!seg) return;
    for (const k of segmentTextureKeys(seg)) {
      if (!textureCache.has(k) && !pendingTextureLoads.has(k)) loadTexture(k).catch(() => {});
    }
  }

  function pruneTextureCache(activePaths) {
    if (textureCache.size <= MAX_CACHED_TEXTURES) return;
    for (const [k, entry] of textureCache.entries()) {
      if (textureCache.size <= MAX_CACHED_TEXTURES) break;
      if (activePaths.has(k)) continue;
      if (entry && entry.tex) gl.deleteTexture(entry.tex);
      textureCache.delete(k);
    }
  }

  function loadTexture(relPath) {
    if (textureCache.has(relPath)) {
      const hit = textureCache.get(relPath);
      textureCache.delete(relPath);
      textureCache.set(relPath, hit);
      return Promise.resolve(hit);
    }
    if (pendingTextureLoads.has(relPath)) return pendingTextureLoads.get(relPath);
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      const src = resolveAssetUrl(relPath, true);
      if (!src.startsWith("data:")) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => {
        pendingTextureLoads.delete(relPath);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        const entry = { tex, src: img.src, img };
        textureCache.set(relPath, entry);
        if (pendingRenderAfterLoad && shaderReady && currentManifest) {
          pendingRenderAfterLoad = false;
          render();
        }
        resolve(entry);
      };
      img.onerror = () => {
        pendingTextureLoads.delete(relPath);
        reject(new Error(`Failed to load texture: ${relPath}`));
      };
      img.src = src;
    });
    pendingTextureLoads.set(relPath, p);
    return p;
  }

  function smoothstep(x) {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  }

  function poeticSegTitle(rawTitle, fallbackIdx) {
    const clean = String(rawTitle || `第 ${fallbackIdx + 1} 幕`)
      .replace(/\s*\((?:zoom_in|zoom_out|rotate180|rotate90|flip_v|luma_invert|color_invert|quad_swap|jigsaw|hybrid|inner_circle|concentric_rings|roll_x_half|rgb_cycle|transpose|transition|dual_portal_in|dual_portal_out)\)\s*$/i, "")
      .replace(/^\d+\.\s*/, "")
      .trim();
    return clean || `第 ${fallbackIdx + 1} 幕`;
  }

  function getSegmentAndLocalAlpha(t) {
    const segs = currentManifest.segments;
    const maxT = segs.length;
    const clamped = Math.max(0, Math.min(maxT, t));
    let idx = Math.floor(clamped);
    if (idx >= segs.length) idx = segs.length - 1;
    const localU = clamped - idx;
    return { idx, seg: segs[idx], localU };
  }

  function updateFlashbackCard(seg, activeNode) {
    if (!flashbackCard || !flashbackImg || !flashbackQuote || !flashbackTag) return;
    const fb = (activeNode && activeNode.flashback) || (seg && seg.flashback) || null;
    if (!fb || !fb.image) {
      flashbackCard.classList.add("hidden");
      return;
    }
    const targetSrc = resolveAssetUrl(fb.image, false);
    if (flashbackImg.dataset.rel !== fb.image) {
      flashbackImg.dataset.rel = fb.image;
      flashbackImg.src = targetSrc;
    }
    flashbackTag.textContent = fb.title ? `✨ ${fb.title}` : "✨ 伏笔回响";
    flashbackQuote.textContent = fb.quote || "";
    flashbackCard.classList.remove("hidden");
  }

  function getSegDestTexKey(seg) {
    if (!seg) return null;
    if (seg.type === "zoom_out") return seg.outer_texture || seg.target_texture || seg.texture || null;
    if (seg.type === "zoom_in" || seg.type === "zoom") return seg.inner_texture || seg.target_texture || seg.texture || null;
    return seg.target_texture || seg.texture || seg.inner_texture || seg.outer_texture || null;
  }

  function getBranchDestTexKey(nextNodeId, currentVisibleKey) {
    if (!currentManifest || !currentManifest.dag || !currentManifest.dag.nodes) return null;
    const nodes = currentManifest.dag.nodes;
    const nxt = nodes[nextNodeId];
    if (!nxt || typeof nxt.segment !== "number") return null;
    const seg = currentManifest.segments[nxt.segment];
    let texKey = getSegDestTexKey(seg);
    if ((!texKey || texKey === currentVisibleKey) && nxt.next && nodes[nxt.next]) {
      const nxt2 = nodes[nxt.next];
      const seg2 = currentManifest.segments[nxt2.segment];
      const tex2 = getSegDestTexKey(seg2);
      if (tex2) texKey = tex2;
    }
    return texKey;
  }

  function getChoiceAnchorUV(ch, idx, total) {
    if (Array.isArray(ch.region) && ch.region.length === 2) {
      return [ch.region[0], ch.region[1]];
    }
    if (dagOverlay && !dagOverlay.classList.contains("hidden")) {
      const btns = dagOverlay.querySelectorAll(".dag-actions button");
      const btn = btns[idx];
      if (btn) {
        const cRect = canvas.getBoundingClientRect();
        const bRect = btn.getBoundingClientRect();
        if (cRect.width > 10 && cRect.height > 10) {
          return [
            Math.max(0.05, Math.min(0.95, (bRect.left + bRect.width * 0.5 - cRect.left) / cRect.width)),
            Math.max(0.05, Math.min(0.95, (bRect.top + bRect.height * 0.5 - cRect.top) / cRect.height)),
          ];
        }
      }
    }
    return [(idx + 0.5) / Math.max(1, total), 0.58];
  }

  function isAtChoicePoint() {
    if (!currentManifest || !currentManifest.dag || !dagState || !currentManifest.dag.nodes) return false;
    const node = currentManifest.dag.nodes[dagState.currentNodeId];
    if (!node || node.ending || !Array.isArray(node.choices) || node.choices.length === 0) return false;
    const overlayOpen = (dagOverlay && !dagOverlay.classList.contains("hidden")) ||
      (interactCanvas && !interactCanvas.classList.contains("hidden"));
    const { localU } = getSegmentAndLocalAlpha(timelineT);
    return overlayOpen || localU >= 0.82;
  }

  function isSceneTransitioning() {
    if (!currentManifest || !currentManifest.segments || currentManifest.segments.length === 0) return false;
    if (rewindState !== null || springSnapTarget !== null) return true;
    if (playing && dwellRemaining <= 0) {
      const { localU } = getSegmentAndLocalAlpha(timelineT);
      if (localU > 0.03 && localU < 0.97) return true;
    }
    return false;
  }

  function canUseMagicLens() {
    if (!currentManifest || !currentManifest.segments || currentManifest.segments.length === 0) return false;
    if (startOverlay && !startOverlay.classList.contains("hidden")) return false;
    if (endingStoryPanel && !endingStoryPanel.classList.contains("hidden")) return false;
    if (isSceneTransitioning()) return false;
    return isAtChoicePoint();
  }

  function clearMagicLensPreview() {
    lockedLensTexKey = null;
    lockedLensLabel = "";
  }

  // 魔镜靠近判定半径（UV 空间）：与自由探索光点悬停半径一致。只有指针靠近分叉点时才
  // 锁定对应分支预览；否则返回空标签，界面提示“靠近分叉点”。
  const MAGIC_LENS_NEAR_FORK = 0.17;

  function computeMagicLensTarget(u, v) {
    if (!currentManifest || !currentManifest.segments || currentManifest.segments.length === 0 || !canUseMagicLens()) {
      clearMagicLensPreview();
      return;
    }
    const { idx, seg, localU } = getSegmentAndLocalAlpha(timelineT);
    const currentVisibleKey = getSegDestTexKey(seg);

    if (isAtChoicePoint()) {
      const node = currentManifest.dag.nodes[dagState.currentNodeId];
      const unlocked = node.choices.filter(isChoiceUnlocked);
      const pool = unlocked.length > 0 ? unlocked : node.choices;
      let bestChoice = pool[0];
      let bestDist = Infinity;
      pool.forEach((ch, ci) => {
        const [ax, ay] = getChoiceAnchorUV(ch, ci, pool.length);
        const d = Math.hypot(u - ax, v - ay);
        if (d < bestDist) {
          bestDist = d;
          bestChoice = ch;
        }
      });
      if (bestChoice && bestChoice.next && bestDist <= MAGIC_LENS_NEAR_FORK) {
        lockedLensTexKey = getBranchDestTexKey(bestChoice.next, currentVisibleKey);
        lockedLensLabel = bestChoice.label || "";
        return;
      }
      // 未靠近任何分叉点：不展示分支预览，等待玩家靠近。
      clearMagicLensPreview();
      return;
    }

    // Default: show the next scene
    if (localU < 0.85) {
      if (seg.type === "warp" && !seg.target_texture) {
        lockedLensTexKey = null;
      } else {
        lockedLensTexKey = getSegDestTexKey(seg);
      }
      lockedLensLabel = "";
      return;
    }

    if (currentManifest.dag && dagState && currentManifest.dag.nodes) {
      const node = currentManifest.dag.nodes[dagState.currentNodeId];
      const nextId = node ? (node.next || pickDefaultNextDagNode(node)) : null;
      if (nextId) {
        lockedLensTexKey = getBranchDestTexKey(nextId, currentVisibleKey);
        lockedLensLabel = "";
        return;
      }
    } else if (idx + 1 < currentManifest.segments.length) {
      lockedLensTexKey = getSegDestTexKey(currentManifest.segments[idx + 1]);
      lockedLensLabel = "";
      return;
    }
    lockedLensTexKey = null;
    lockedLensLabel = "";
  }

  function lockMagicLensPreview(u, v) {
    if (!currentManifest || !currentManifest.segments || currentManifest.segments.length === 0 || !canUseMagicLens()) {
      clearMagicLensPreview();
      return;
    }
    lensUV = [u, v];
    computeMagicLensTarget(u, v);
  }

  // 魔镜开启期间指针移动时实时刷新“靠近哪个分叉点”的预览目标。
  function refreshMagicLensPreview(u, v) {
    if (!canUseMagicLens()) return;
    computeMagicLensTarget(u, v);
  }

  function hideEndingInSidebar() {
    if (endingStreamTimer) {
      clearTimeout(endingStreamTimer);
      endingStreamTimer = null;
    }
    if (endingStoryPanel) endingStoryPanel.classList.add("hidden");
    if (liveStoryMap) liveStoryMap.classList.remove("hidden");
    if (mapLegend) mapLegend.classList.remove("hidden");
    refreshStoryMapUI();
  }

  function showEndingInSidebar(title, summary) {
    if (!endingStoryPanel || !endingStoryTitle || !endingStreamText) return;
    if (endingStreamTimer) {
      clearTimeout(endingStreamTimer);
      endingStreamTimer = null;
    }
    if (liveStoryMap) liveStoryMap.classList.add("hidden");
    if (mapLegend) mapLegend.classList.add("hidden");
    endingStoryPanel.classList.remove("hidden");
    endingStoryTitle.textContent = title || "✦ 终章回响";

    if (endingRewindForkBtn) {
      let hasFork = false;
      if (currentManifest && currentManifest.dag && dagState && Array.isArray(dagState.history)) {
        const nodes = currentManifest.dag.nodes || {};
        for (let i = dagState.history.length - 2; i >= 0; i--) {
          const nd = nodes[dagState.history[i]];
          if (nd && Array.isArray(nd.choices) && nd.choices.length > 0) {
            hasFork = true;
            break;
          }
        }
      }
      endingRewindForkBtn.classList.toggle("hidden", !hasFork);
    }

    const fullText = String(summary || "故事在这里画上温柔的句点。你可以返回星图，重新踏入不同的时空分支。").trim();
    endingStreamText.innerHTML = "";
    const cursor = document.createElement("span");
    cursor.className = "streaming-cursor";
    endingStreamText.appendChild(cursor);

    let pos = 0;
    function stepToken() {
      if (pos >= fullText.length) {
        cursor.remove();
        endingStreamTimer = null;
        return;
      }
      const chunkLen = Math.min(fullText.length - pos, (pos % 3 === 0 ? 2 : 1));
      const chunk = fullText.slice(pos, pos + chunkLen);
      pos += chunkLen;
      const span = document.createElement("span");
      span.className = "tok-fade";
      span.textContent = chunk;
      endingStreamText.insertBefore(span, cursor);
      const lastCh = chunk[chunk.length - 1];
      const delay = /[，。！？…；—]/.test(lastCh) ? 165 : (32 + Math.floor(Math.random() * 24));
      endingStreamTimer = setTimeout(stepToken, delay);
    }
    stepToken();
  }

  function updateHUD(idx, seg, localU) {
    const total = currentManifest.segments.length;
    const trLabel = (seg.type === "transition" ? (seg.transition || "ripple_dissolve") : seg.type).toUpperCase();
    const badgeStr = `Stage ${idx + 1}/${total + 1} · Seg ${idx + 1}/${total} · ${trLabel} · α=${localU.toFixed(2)}`;
    segmentBadge.textContent = badgeStr;
    topHudPill.textContent = `第 ${idx + 1} 幕 · 共 ${total} 幕`;
    stageTitle.textContent = seg.title || currentManifest.title;
    storySubtitle.textContent = seg.subtitle || "";
    stagePrompts.textContent = `${seg.prompt_from || ""}  →  ${seg.prompt_to || ""}`;
    tValue.textContent = timelineT.toFixed(2);
    timelineSlider.value = String(timelineT);

    const isGeomDial = ["rotate180", "rotate90", "flip_v", "transpose", "inner_circle", "concentric_rings", "quad_swap", "jigsaw"].includes(seg.warp || seg.type);
    const isDagOpen = !dagOverlay.classList.contains("hidden") || (interactCanvas && !interactCanvas.classList.contains("hidden"));
    const isInteractableMechSeg = !seg.no_interact && seg.warp !== "identity" && (
      seg.type === "warp" || seg.type === "quad_swap" || seg.type === "jigsaw"
    );
    const showMech = interactiveMode && !playing && !rewindState && springSnapTarget === null &&
      !isDagOpen && !completedInteractSegs.has(idx) && (
        isInteractableMechSeg || (waitingForInteract && waitingForInteract.segIdx === idx)
      );
    const activeNode = (dagState && currentManifest && currentManifest.dag && currentManifest.dag.nodes)
      ? currentManifest.dag.nodes[dagState.currentNodeId]
      : null;

    // Sample the scene backdrop (32x32 GPU readback) ONLY when an interactive mechanism or
    // choice overlay is about to be shown; doing it on every segment change in cinema
    // playback caused a ~15-30ms main-thread hitch at each cut.
    if (interactiveMode && (showMech || (activeNode && Array.isArray(activeNode.choices) && !playing))) {
      const bgTexKey = seg.type === "zoom_out"
        ? (seg.inner_texture || seg.outer_texture || seg.texture)
        : (seg.outer_texture || seg.texture || seg.inner_texture);
      const bgEntry = bgTexKey ? textureCache.get(bgTexKey) : null;
      if (bgEntry && bgEntry.img) {
        if (onCanvasMech && typeof onCanvasMech.setBackdropImage === "function") {
          onCanvasMech.setBackdropImage(bgEntry.img);
        }
        if (freeformInteract && typeof freeformInteract.setBackdropImage === "function") {
          freeformInteract.setBackdropImage(bgEntry.img);
        }
      }
    }

    if (onCanvasMech) {
      onCanvasMech.sync(seg, localU, showMech);
    }

    hudOverlay.classList.toggle("hidden", cinemaSubEnabled);
    topHudPill.classList.toggle("hidden", !cinemaSubEnabled);
    cinemaBar.classList.toggle("hidden", !cinemaSubEnabled);
    updateFlashbackCard(seg, activeNode);

    if (cinemaSubEnabled) {
      const beats = Array.isArray(seg.narration_beats) && seg.narration_beats.length > 0
        ? seg.narration_beats
        : null;
      let subText = seg.subtitle || seg.title || currentManifest.title;
      let activeBeatIdx = 0;
      if (beats) {
        if (!playing && manualBeatState.segIdx === idx && manualBeatState.beatIdx >= 0) {
          activeBeatIdx = manualBeatState.beatIdx % beats.length;
        } else {
          if (playing) manualBeatState.segIdx = -1;
          activeBeatIdx = Math.min(beats.length - 1, Math.floor(Math.max(0, Math.min(0.9999, localU)) * beats.length));
        }
        subText = beats[activeBeatIdx];
        if (cinemaBeatsDots) {
          const dotsKey = `${idx}:${beats.length}:${activeBeatIdx}`;
          if (dotsKey !== lastDotsKey) {
            lastDotsKey = dotsKey;
            cinemaBeatsDots.innerHTML = "";
            for (let b = 0; b < beats.length; b++) {
              const d = document.createElement("span");
              d.className = "beat-dot" + (b === activeBeatIdx ? " active" : "");
              cinemaBeatsDots.appendChild(d);
            }
          }
          cinemaBeatsDots.classList.remove("hidden");
        }
      } else if (cinemaBeatsDots) {
        cinemaBeatsDots.classList.add("hidden");
      }
      const isClimactic = Boolean(
        beats && activeBeatIdx === beats.length - 1 && waitingForInteract && waitingForInteract.segIdx === idx
      );
      cinemaBar.classList.toggle("climactic", isClimactic);
      const isAutoEnding = Boolean(!interactiveMode && activeNode && activeNode.ending && localU >= 0.88);
      const cleanBeatTitle = isAutoEnding
        ? `🏁 ${activeNode.ending_title || activeNode.title || "结局达成"}`
        : (seg.action_beat || poeticSegTitle(seg.title, idx) || `第 ${idx + 1} 幕`)
            .replace(/\s*\([^)]*\)\s*/g, "")
            .trim();
      const displaySubText = isAutoEnding && activeNode.ending_summary
        ? activeNode.ending_summary
        : subText;
      cinemaBeat.textContent = cleanBeatTitle;
      if (cinemaText.dataset.lastText !== displaySubText) {
        cinemaText.dataset.lastText = displaySubText;
        cinemaText.textContent = displaySubText;
        triggerTextReveal(cinemaText);
      }
      const isMidMorph = localU > 0.18 && localU < 0.82;
      cinemaBar.classList.toggle("cinema-mid", isMidMorph);
    }

    const activeTr = getResolvedTransition(seg);
    const isWaiting = Boolean(waitingForInteract && waitingForInteract.segIdx === idx);
    const atChoice = isAtChoicePoint();
    const isWarpSeg = !seg.no_interact && seg.warp !== "identity" && (
      seg.type === "warp" || seg.type === "quad_swap" || seg.type === "jigsaw"
    );

    if (interactCue) {
      const overlayVisible = Boolean(startOverlay && !startOverlay.classList.contains("hidden"));
      const endingShown = Boolean(endingStoryPanel && !endingStoryPanel.classList.contains("hidden"));
      const isAutoCinema = !interactiveMode;
      if (overlayVisible || endingShown || isAutoCinema) {
        // 自动影院 / 开场遮罩 / 结局面板：无需操作提示
        hideCue();
      } else if (rewindState) {
        setCueText(`⏪ 正在倒序逆变换穿越回「${rewindState.targetLabel || "上一节点"}」`, true, false, idx);
      } else if (atChoice) {
        setCueText("🔀 请选择梦境分支（点击光点 / 画圈或按 1·2·3）", true, false, idx);
      } else if (activeTr === "mosaic_flip") {
        if (isWaiting) setCueText("🪟 点击画面任意处敲碎彩砖", true, true, idx); else hideCue();
      } else if (PARTICLE_TRANSITIONS[activeTr] !== undefined) {
        if (isWaiting) setCueText("✨ 按住左键划过画面吸聚并释放微尘", true, true, idx); else hideCue();
      } else if (activeTr === "depth_peel") {
        if (isWaiting) setCueText("🧱 按住左键左右拖拽剥离 2.5D 景深层", true, true, idx); else hideCue();
      } else if (isWarpSeg && !completedInteractSegs.has(idx) && showMech) {
        // 仅当画面机关真正处于待操作状态时才显示提示；机关完成/收起后隐藏。
        const hint = (onCanvasMech && onCanvasMech.getPromptHint(seg)) || "⚙️ 拖拽画面机关完成变身";
        setCueText(hint, isWaiting || showMech, isWaiting, idx);
      } else {
        hideCue();
      }
    }

    if (lensHintBadge) {
      const transitioning = isSceneTransitioning();
      const isEndingNow = Boolean(
        (endingStoryPanel && !endingStoryPanel.classList.contains("hidden")) ||
        (activeNode && activeNode.ending) ||
        autoEndingHold
      );
      const isOverlayOpen = Boolean(startOverlay && !startOverlay.classList.contains("hidden"));
      const showLensHint = atChoice && !isEndingNow && !transitioning && !isOverlayOpen;
      if (!showLensHint) {
        lensHintBadge.classList.add("hidden");
        lensHintBadge.classList.remove("glow-active");
      } else {
        const isLensOn = magicLensMode || rightMouseLens || shiftLens;
        lensHintBadge.classList.remove("hidden");
        lensHintBadge.textContent = isLensOn
          ? (lockedLensLabel ? `✨ 魔镜透视：${lockedLensLabel}` : "✨ 靠近分叉点窥探分支")
          : "🔦 按住 Shift 打开魔镜";
        lensHintBadge.classList.add("glow-active");
      }
    }

    if (pomHintBadge) {
      const overlayOpen = Boolean(startOverlay && !startOverlay.classList.contains("hidden"));
      const endingOpen = Boolean(endingStoryPanel && !endingStoryPanel.classList.contains("hidden"));
      const lensHintShown = Boolean(lensHintBadge && !lensHintBadge.classList.contains("hidden"));
      const pomHoldActive = Boolean(
        parallaxEnabled && !overlayOpen && !endingOpen && !lensHintShown && !atChoice &&
        computePomTarget(overlayOpen) > 0.5
      );
      pomHintBadge.classList.toggle("hidden", !pomHoldActive);
      pomHintBadge.classList.toggle("glow-active", pomHoldActive);
    }

    let pastDagSegs = null;
    if (currentManifest.dag && dagState && Array.isArray(dagState.history)) {
      pastDagSegs = new Set();
      const nodes = currentManifest.dag.nodes || {};
      for (let h = 0; h < dagState.history.length - 1; h++) {
        const nd = nodes[dagState.history[h]];
        if (nd && typeof nd.segment === "number") pastDagSegs.add(nd.segment);
      }
    }

    const pillsKey = `${currentManifest.id}|${idx}|${dagState ? dagState.currentNodeId : ""}|${dagState && dagState.history ? dagState.history.length : 0}|${pastDagSegs ? pastDagSegs.size : ""}|${playing ? 1 : 0}`;
    if (pillsKey !== lastPillsKey) {
      lastPillsKey = pillsKey;
      const pills = segmentPills.querySelectorAll(".seg-pill");
      pills.forEach((p, i) => {
        const wasActive = p.classList.contains("active");
        const isCur = i === idx;
        const isLocked = pastDagSegs ? (!isCur && !pastDagSegs.has(i)) : (i > idx);
        p.classList.toggle("active", isCur);
        p.classList.toggle("locked", isLocked);
        p.disabled = isLocked;
        if (i === idx && !wasActive) {
          p.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        }
      });
    }

    refreshStoryMapUI();

    if (compareOpen) {
      const refPath = seg.inner_texture || seg.right_texture || seg.texture;
      const fullRef = resolveAssetUrl(refPath, false);
      if (refImg.dataset.path !== refPath) {
        refImg.dataset.path = refPath;
        refImg.src = fullRef;
        refTitle.textContent = seg.inner_texture || seg.right_texture ? "Target Stage" : "Canonical Base Image (α = 0)";
      }
    }

    if (xrayEnabled) {
      const opKey = seg.warp || seg.type;
      const formulas = {
        inner_circle: "R(θ) for r ≤ 0.42 · outer fixed",
        concentric_rings: "in: +180° · mid: -90° · out: 0°",
        hybrid: "G_σ(I_low) + (I_high - G_σ(I_high))",
        jigsaw: "4×4 derangement + 90°·k_i",
        quad_swap: "2×2 quadrant permutation (det J = 1)",
        roll_x_half: "u' = (u + 0.5) mod 1 (periodic roll)",
        rgb_cycle: "(R, G, B)' = (G, B, R) (channel cycle)",
        transpose: "(x', y') = (y, x) (diagonal fold)",
        rotate180: "x' = -x, y' = -y (det J = 1)",
        flip_v: "y' = 1 - y (mirror plane)",
        color_invert: "I' = 1 - I (pixel involution)",
        luma_invert: "x' = x - 2·mean(x)·1 (Householder luma)",
        zoom_in: "POM 8-step + 9-ch SDXL zoom",
        zoom_out: "POM 8-step + DoF outpaint",
        ripple_dissolve: "Radial sine wave refraction dissolve",
        page_curl: "Cylindrical 3D page-turn curl + shadow",
        light_sweep: "Diagonal volumetric beam reveal",
        depth_dissolve: "Depth-ordered stardust dissolution",
        dust_vortex: "65,536-particle 3D Archimedean spiral dust",
        dust_wind: "65,536-particle 3D curl-wind dust ribbons",
        dust_implode: "65,536-particle singularity implode/burst",
      };
      let html = `<div class="xray-formula">OP: ${opKey} | ${formulas[opKey] || "Exact Bijection"}</div>`;
      if (typeof seg.concealment === "number") {
        html += `<div>Concealment <strong>C = ${seg.concealment.toFixed(3)}</strong> · Margin <strong>Δ = ${seg.margin ?? "-"}</strong></div>`;
      } else {
        html += `<div>2.5D POM Ray-Marching (8 steps) · α = ${localU.toFixed(2)}</div>`;
      }
      if (Array.isArray(seg.confusion_matrix)) {
        html += `<table class="xray-matrix"><tr><th></th><th>P0</th><th>P1</th></tr>`;
        seg.confusion_matrix.forEach((row, r) => {
          html += `<tr><th>V${r}</th>` + row.map((v, c) => `<td class="${r === c ? "xray-diag" : "xray-off"}">${Number(v).toFixed(1)}</td>`).join("") + `</tr>`;
        });
        html += `</table>`;
      }
      xrayPanel.innerHTML = html;
    }
  }

  function bindFullscreenQuad(useParallax) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(uvLoc);
    gl.uniform1i(uniforms.useCustomUV, 0);
    gl.uniform1i(uniforms.parallaxOn, useParallax ? 1 : 0);
    return 6;
  }

  function bindDepthPair(d0Path, d1Path) {
    const d0 = d0Path ? textureCache.get(d0Path) : null;
    const d1 = d1Path ? textureCache.get(d1Path) : null;
    const hasD = d0 ? 1 : 0;
    gl.uniform1i(uniforms.hasDepth, hasD);
    gl.uniform1i(uniforms.depthPreview, depthPreviewEnabled ? 1 : 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, d0 ? d0.tex : fallbackDepthTex);
    gl.uniform1i(uniforms.depthTex0, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, (d1 || d0) ? (d1 || d0).tex : fallbackDepthTex);
    gl.uniform1i(uniforms.depthTex1, 3);
    return hasD === 1;
  }

  function drawJigsaw(seg, alpha) {
    const perm = seg.jigsaw_perm;
    const rots = seg.jigsaw_rots;
    const nTiles = perm.length;
    const grid = Math.round(Math.sqrt(nTiles));
    const stepUV = 1.0 / grid;
    const stepNDC = 2.0 / grid;
    let ptr = 0;

    for (let dst = 0; dst < nTiles; dst++) {
      const src = perm[dst];
      const sr = Math.floor(src / grid);
      const sc = src % grid;
      const dr = Math.floor(dst / grid);
      const dc = dst % grid;

      // Staggered tile motion
      const stagger = ((src * 7 + dst * 3) % nTiles) / nTiles * 0.25;
      const localA = smoothstep((alpha - stagger) / 0.75);

      // UV corners of source tile
      const u0 = sc * stepUV;
      const u1 = (sc + 1) * stepUV;
      const v0 = sr * stepUV;
      const v1 = (sr + 1) * stepUV;

      // Center in NDC [-1, 1] (top-left (-1, +1), bottom-right (+1, -1))
      const sx = -1.0 + (sc + 0.5) * stepNDC;
      const sy = 1.0 - (sr + 0.5) * stepNDC;
      const dx = -1.0 + (dc + 0.5) * stepNDC;
      const dy = 1.0 - (dr + 0.5) * stepNDC;

      const cx = sx + (dx - sx) * localA;
      const cy = sy + (dy - sy) * localA + Math.sin(localA * Math.PI) * 0.08;
      const scale = 1.0 - 0.14 * Math.sin(localA * Math.PI);
      const half = (stepNDC * 0.5) * scale;

      // CW rotation by rots[dst] * 90 deg -> in NDC (y-up) angle is negative
      const ang = -localA * rots[dst] * (Math.PI * 0.5);
      const c = Math.cos(ang);
      const s = Math.sin(ang);

      const corners = [
        [-half, half, u0, v0],
        [half, half, u1, v0],
        [-half, -half, u0, v1],
        [half, -half, u1, v1],
      ];
      const tris = [0, 2, 1, 1, 2, 3];
      for (const idx of tris) {
        const [lx, ly, u, v] = corners[idx];
        jigsawVerts[ptr++] = cx + (lx * c - ly * s);
        jigsawVerts[ptr++] = cy + (lx * s + ly * c);
        jigsawVerts[ptr++] = u;
        jigsawVerts[ptr++] = v;
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, jigsawBuf);
    gl.bufferData(gl.ARRAY_BUFFER, jigsawVerts.subarray(0, ptr), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);
    gl.uniform1i(uniforms.useCustomUV, 1);
    gl.drawArrays(gl.TRIANGLES, 0, nTiles * 6);
  }

  function render() {
    if (!shaderReady || !currentManifest || !currentManifest.segments || currentManifest.segments.length === 0) {
      return;
    }
    const { idx, seg, localU } = getSegmentAndLocalAlpha(timelineT);
    if (!isSegmentLoaded(idx)) {
      pendingRenderAfterLoad = true;
      ensureSegmentTextures(idx);
      return;
    }
    const easedAlpha = smoothstep(localU);
    const resolvedTrName = getResolvedTransition(seg);
    const isParticleTr = Boolean(resolvedTrName && PARTICLE_TRANSITIONS[resolvedTrName] !== undefined && particleMorph);
    const isFeatureTr = Boolean(resolvedTrName && FEATURE_TRANSITIONS[resolvedTrName] && featureTransitions);
    const isCinemaTr = Boolean(resolvedTrName && !isParticleTr && !isFeatureTr && TRANSITION_TYPE_MAP[resolvedTrName] !== undefined);
    const useTransProgram = Boolean(isCinemaTr && transBundle && transBundle.ready);
    let renderBundle = null;
    if (useTransProgram) {
      renderBundle = transBundle;
    } else if (isCinemaTr || isParticleTr || isFeatureTr) {
      renderBundle = (warpBundle && warpBundle.ready) ? warpBundle : ((zoomBundle && zoomBundle.ready) ? zoomBundle : null);
    } else if (seg.type === "zoom" || seg.type === "zoom_in" || seg.type === "zoom_out") {
      renderBundle = (zoomBundle && zoomBundle.ready) ? zoomBundle : null;
    } else if (seg.type === "jigsaw" || seg.type === "quad_swap") {
      renderBundle = (tileBundle && tileBundle.ready) ? tileBundle : null;
    } else {
      renderBundle = (warpBundle && warpBundle.ready) ? warpBundle : null;
    }
    if (!renderBundle) return;
    activateBundle(renderBundle);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.02, 0.03, 0.07, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const lensAllowed = canUseMagicLens();
    if (!lensAllowed && (magicLensMode || rightMouseLens || shiftLens)) {
      magicLensMode = false;
      rightMouseLens = false;
      shiftLens = false;
      clearMagicLensPreview();
      if (magicLensBtn) magicLensBtn.textContent = "🔦 魔镜透视: 按住 Shift";
    }
    const isLensActive = (magicLensMode || rightMouseLens || shiftLens) && lensAllowed;
    const timeSec = (window.__dreamWarpScheduleFrame ? lastFrameTime : performance.now()) * 0.001;
    const px = curParallax[0] * pomWeightCur;
    const py = curParallax[1] * pomWeightCur;
    gl.uniform2f(uniforms.parallax, px, py);
    gl.uniform1f(uniforms.pomWeight, pomWeightCur);
    gl.uniform1f(uniforms.time, timeSec);
    gl.uniform1i(uniforms.xrayGrid, xrayEnabled ? 1 : 0);
    gl.uniform1i(uniforms.monumentLight, (depthLightEnabled && isMonumentStyleStory()) ? 1 : 0);
    gl.uniform1i(uniforms.magicLens, isLensActive ? 1 : 0);
    gl.uniform2f(uniforms.lensCenter, lensUV[0], lensUV[1]);
    gl.uniform1f(uniforms.lensRadius, 0.22);
    gl.uniform1f(uniforms.aspect, canvas.width / Math.max(1, canvas.height));

    const lensEntry = (isLensActive && lockedLensTexKey) ? textureCache.get(lockedLensTexKey) : null;
    if (lensEntry && lensEntry.tex) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, lensEntry.tex);
      gl.uniform1i(uniforms.lensTex, 4);
      gl.uniform1i(uniforms.hasLensTex, 1);
    } else {
      gl.uniform1i(uniforms.hasLensTex, 0);
    }
    if (dagOverlay) {
      dagOverlay.classList.toggle("lens-peeking", isLensActive && !dagOverlay.classList.contains("hidden"));
    }

    if (resolvedTrName && PARTICLE_TRANSITIONS[resolvedTrName] !== undefined && particleMorph) {
      const isZoomOut = seg.type === "zoom_out";
      const srcTex = isZoomOut ? (seg.inner_texture || seg.texture) : (seg.outer_texture || seg.texture);
      const dstTex = isZoomOut ? (seg.outer_texture || seg.target_texture) : (seg.inner_texture || seg.target_texture);
      const srcDepth = isZoomOut ? (seg.inner_depth_texture || seg.depth_texture) : (seg.outer_depth_texture || seg.depth_texture);
      const e0 = textureCache.get(srcTex);
      const e1 = textureCache.get(dstTex || srcTex);
      if (!e0 || !e1) return;
      const d0Entry = srcDepth ? textureCache.get(srcDepth) : null;
      const d0Tex = d0Entry ? d0Entry.tex : fallbackDepthTex;
      if (easedAlpha <= 0.004 || easedAlpha >= 0.996) {
        const showTex = easedAlpha >= 0.996 ? e1.tex : e0.tex;
        const vertCount = bindFullscreenQuad(false);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, showTex);
        gl.uniform1i(uniforms.tex0, 0);
        gl.uniform1i(uniforms.hasTarget, 0);
        gl.uniform1i(uniforms.mode, 0);
        gl.uniform1i(uniforms.warpType, 0);
        gl.uniform1f(uniforms.alpha, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      } else {
        const pairKey = `${srcTex}->${dstTex || srcTex}`;
        const pairVbo = particleMorph.getPairBuffer(pairKey, e0.img, e1.img);
        particleMorph.draw(
          e0.tex,
          e1.tex,
          d0Tex,
          Boolean(d0Entry),
          easedAlpha,
          PARTICLE_TRANSITIONS[resolvedTrName],
          curParallax,
          pointerActive,
          pointerDown,
          canvas.width,
          pairVbo
        );
        gl.useProgram(activeBundle.program);
      }
    } else if (resolvedTrName && FEATURE_TRANSITIONS[resolvedTrName] && featureTransitions) {
      const isZoomOut = seg.type === "zoom_out";
      const srcTex = isZoomOut ? (seg.inner_texture || seg.texture) : (seg.outer_texture || seg.texture);
      const dstTex = isZoomOut ? (seg.outer_texture || seg.target_texture) : (seg.inner_texture || seg.target_texture);
      const e0 = textureCache.get(srcTex);
      const e1 = textureCache.get(dstTex || srcTex);
      if (!e0 || !e1) return;
      featureTransitions.drawMosaic(e0.tex, e1.tex, easedAlpha);
      gl.useProgram(activeBundle.program);
    } else if (resolvedTrName) {
      const isZoomOut = seg.type === "zoom_out";
      const srcTex = isZoomOut ? (seg.inner_texture || seg.texture) : (seg.outer_texture || seg.texture);
      const dstTex = isZoomOut ? (seg.outer_texture || seg.target_texture) : (seg.inner_texture || seg.target_texture);
      const srcDepth = isZoomOut ? (seg.inner_depth_texture || seg.depth_texture) : (seg.outer_depth_texture || seg.depth_texture);
      const dstDepth = isZoomOut ? (seg.outer_depth_texture || seg.target_depth_texture) : (seg.inner_depth_texture || seg.target_depth_texture);
      const e0 = textureCache.get(srcTex);
      const e1 = textureCache.get(dstTex || srcTex);
      if (!e0 || !e1) return;
      if (useTransProgram) {
        const trCode = TRANSITION_TYPE_MAP[resolvedTrName] ?? 20;
        const hasD = bindDepthPair(srcDepth, dstDepth);
        const vertCount = bindFullscreenQuad(parallaxEnabled && hasD);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, e0.tex);
        gl.uniform1i(uniforms.tex0, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, e1.tex);
        gl.uniform1i(uniforms.tex1, 1);
        gl.uniform1i(uniforms.hasTarget, 1);
        gl.uniform1i(uniforms.mode, 3);
        gl.uniform1i(uniforms.warpType, trCode);
        gl.uniform1f(uniforms.alpha, easedAlpha);
        gl.uniform1f(uniforms.strength, seg.strength ?? 1.0);
        gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      } else {
        // Transition program is still linking in the background: show a plain still
        // (the HUD still updates; the real transition appears as soon as the link completes).
        const vertCount = bindFullscreenQuad(false);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, (easedAlpha >= 0.5 ? e1 : e0).tex);
        gl.uniform1i(uniforms.tex0, 0);
        gl.uniform1i(uniforms.hasTarget, 0);
        gl.uniform1i(uniforms.mode, 0);
        gl.uniform1i(uniforms.warpType, 0);
        gl.uniform1f(uniforms.alpha, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      }
    } else if (seg.type === "zoom" || seg.type === "zoom_in" || seg.type === "zoom_out") {
      const hasD = bindDepthPair(seg.outer_depth_texture, seg.inner_depth_texture);
      const vertCount = bindFullscreenQuad(parallaxEnabled && hasD);
      const e0 = textureCache.get(seg.outer_texture);
      const e1 = textureCache.get(seg.inner_texture);
      if (!e0 || !e1) return;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e0.tex);
      gl.uniform1i(uniforms.tex0, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, e1.tex);
      gl.uniform1i(uniforms.tex1, 1);

      gl.uniform1i(uniforms.hasTarget, isLensActive ? 1 : 0);
      gl.uniform1i(uniforms.mode, 1);
      gl.uniform1f(uniforms.alpha, seg.type === "zoom_out" ? 1.0 - easedAlpha : easedAlpha);
      gl.uniform1f(uniforms.zoomScale, seg.scale || 2.0);
      const ctr = seg.center || [0.5, 0.5];
      gl.uniform2f(uniforms.zoomCenter, ctr[0], ctr[1]);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    } else if (seg.type === "jigsaw" || seg.type === "quad_swap") {
      // depthTex0 = source depth (POM inside the moving tiles), depthTex1 = target depth
      // (used by the lock-to-target crossfade in shader main()).
      const hasQuadD = bindDepthPair(seg.depth_texture, seg.target_depth_texture);
      gl.uniform1i(uniforms.parallaxOn, parallaxEnabled && hasQuadD ? 1 : 0);
      const e0 = textureCache.get(seg.texture);
      if (!e0) return;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e0.tex);
      gl.uniform1i(uniforms.tex0, 0);

      const eTgt = seg.target_texture ? textureCache.get(seg.target_texture) : null;
      if (eTgt) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, eTgt.tex);
        gl.uniform1i(uniforms.tex1, 1);
      }
      gl.uniform1i(uniforms.hasTarget, eTgt ? 1 : 0);
      gl.uniform1f(uniforms.alpha, easedAlpha);
      gl.uniform1i(uniforms.mode, 2);
      drawJigsaw(seg, localU);
    } else {
      const hasD = bindDepthPair(seg.depth_texture, seg.target_depth_texture);
      const vertCount = bindFullscreenQuad(parallaxEnabled && hasD);
      const e0 = textureCache.get(seg.texture);
      if (!e0) return;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, e0.tex);
      gl.uniform1i(uniforms.tex0, 0);

      const eTgt = seg.target_texture ? textureCache.get(seg.target_texture) : null;
      if (eTgt) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, eTgt.tex);
        gl.uniform1i(uniforms.tex1, 1);
      }
      gl.uniform1i(uniforms.hasTarget, eTgt ? 1 : 0);
      gl.uniform1i(uniforms.mode, 0);
      gl.uniform1i(uniforms.warpType, WARP_TYPE_MAP[seg.warp] ?? 0);
      gl.uniform1f(uniforms.alpha, easedAlpha);
      gl.uniform1f(uniforms.strength, seg.strength ?? 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    }

    updateHUD(idx, seg, localU);
  }

  async function selectManifest(manifestPath) {
    const loadToken = ++manifestLoadToken;
    let manifest;
    if (BUNDLE && BUNDLE.manifests && BUNDLE.manifests[manifestPath]) {
      manifest = BUNDLE.manifests[manifestPath];
    } else {
      const resp = await fetch(`../outputs/${manifestPath}?v=${Date.now()}`);
      manifest = await resp.json();
    }
    if (loadToken !== manifestLoadToken) return;

    // 渐进加载：只先加载起始幕与下一幕（首帧立即可见），其余贴图按播放顺序后台分批加载，
    // 避免 56 幕长片（124 张贴图 / 75 MB）阻塞选择展品与首帧显示。
    const startNode0 = (manifest.dag && manifest.dag.nodes) ? manifest.dag.nodes[manifest.dag.start] : null;
    const startSegIdx = (startNode0 && typeof startNode0.segment === "number") ? startNode0.segment : 0;
    const segOrder = [];
    for (let i = startSegIdx; i < manifest.segments.length; i++) segOrder.push(i);
    for (let i = 0; i < startSegIdx; i++) segOrder.push(i);
    const orderedPaths = [];
    const activePaths = new Set();
    for (const i of segOrder) {
      for (const k of segmentTextureKeys(manifest.segments[i])) {
        if (!activePaths.has(k)) {
          activePaths.add(k);
          orderedPaths.push(k);
        }
      }
    }
    const initialPaths = [];
    const initialSet = new Set();
    for (const idx of [startSegIdx, startSegIdx + 1, 0]) {
      const seg = manifest.segments[idx];
      if (!seg) continue;
      for (const k of segmentTextureKeys(seg)) {
        if (!initialSet.has(k)) {
          initialSet.add(k);
          initialPaths.push(k);
        }
      }
    }
    await Promise.all(initialPaths.map((k) => loadTexture(k).catch(() => null)));
    if (loadToken !== manifestLoadToken) return;
    pruneTextureCache(activePaths);
    pendingRenderAfterLoad = false;

    const firstSeg = manifest.segments.find((_, i) => i === startSegIdx) || (manifest.segments && manifest.segments[0]) || {};
    const probeKey = firstSeg.texture || firstSeg.outer_texture || firstSeg.inner_texture || firstSeg.left_texture;
    const probeEntry = probeKey ? textureCache.get(probeKey) : null;
    const natW = Number(manifest.width) || (probeEntry && probeEntry.img && probeEntry.img.naturalWidth) || 1024;
    const natH = Number(manifest.height) || (probeEntry && probeEntry.img && probeEntry.img.naturalHeight) || 1024;
    canvas.width = natW;
    canvas.height = natH;
    if (mechCanvas) { mechCanvas.width = natW; mechCanvas.height = natH; }
    if (interactCanvas) { interactCanvas.width = natW; interactCanvas.height = natH; }
    document.documentElement.style.setProperty("--stage-aspect", String(natW / Math.max(1, natH)));
    const ar = natW / Math.max(1, natH);
    if (aspectBadge) {
      aspectBadge.textContent = ar > 1.45 ? "宽银幕画卷" : (ar > 1.12 ? "经典横幅" : (ar < 0.88 ? "竖屏画卷" : "方框画卷"));
    }
    if (theaterLayout) {
      theaterLayout.dataset.layout = ar > 1.45 ? "wide" : (ar < 0.88 ? "portrait" : "square");
    }

    currentManifest = manifest;
    timelineT = 0;
    dwellRemaining = 0;
    dwellTotal = 0;
    dwellHeldForPointer = false;
    autoEndingHold = false;
    rewindState = null;
    pendingSnapComplete = false;
    pendingDagAdvanceNodeId = null;
    maxReachedSeg = 0;
    lastMapRenderKey = "";
    lastPillsKey = "";
    waitingForInteract = null;
    completedInteractSegs.clear();
    springSnapTarget = null;
    lastDwellSeg = -1;
    lastEndDwellSeg = -1;
    updateDwellBar();
    hideEndingInSidebar();
    timelineSlider.max = String(manifest.segments.length);
    timelineSlider.value = "0";

    if (manifest.dag && manifest.dag.nodes) {
      computeDagSubtreeDepths(manifest.dag);
      dagState = {
        currentNodeId: manifest.dag.start,
        history: [manifest.dag.start],
        promptShownForNode: null,
        discoveredClues: new Map(),
      };
      const startNode = manifest.dag.nodes[manifest.dag.start];
      if (startNode && typeof startNode.segment === "number") {
        timelineT = startNode.segment;
        maxReachedSeg = startNode.segment;
      }
      grantNodeClue(startNode);
      updateClueTray();
      hideDagOverlay();
    } else {
      dagSubtreeDepths = new Map();
      dagState = null;
      updateClueTray();
      hideDagOverlay();
    }

    segmentPills.innerHTML = "";
    manifest.segments.forEach((seg, i) => {
      const cleanTitle = poeticSegTitle(seg.title, i);
      const btn = document.createElement("button");
      btn.className = "seg-pill";
      btn.textContent = cleanTitle;
      btn.onclick = () => {
        if (currentManifest && currentManifest.dag && dagState) {
          const nodes = currentManifest.dag.nodes || {};
          for (let h = dagState.history.length - 2; h >= 0; h--) {
            const nid = dagState.history[h];
            if (nodes[nid] && nodes[nid].segment === i) {
              handleMapNodeJump({ type: "dag", nodeId: nid });
              return;
            }
          }
          return;
        }
        handleMapNodeJump({ type: "linear", segIdx: i });
      };
      segmentPills.appendChild(btn);
    });

    ensurePlayerSky();

    playing = false;
    playBtn.textContent = "▶ 自动穿行";
    render();
    showStartOverlay(manifest);

    // 后台按播放顺序分批加载剩余贴图（切换展品时旧队列自动作废）
    const remaining = orderedPaths.filter((k) => !textureCache.has(k));
    if (remaining.length) {
      (async () => {
        const CHUNK = 4;
        for (let i = 0; i < remaining.length; i += CHUNK) {
          if (loadToken !== manifestLoadToken) return;
          await Promise.all(remaining.slice(i, i + CHUNK).map((k) => loadTexture(k).catch(() => null)));
        }
      })();
    }
  }

  let apiBackendAvailable = false;
  let compilePollTimer = null;

  const PROVIDER_PRESETS = {
    local_deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", useLocal: true },
    deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", useLocal: false },
    openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", useLocal: false },
    qwen: { baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", useLocal: false },
    custom: { baseUrl: "", model: "", useLocal: false },
  };

  function getApiPayload() {
    const prov = apiProviderSelect.value;
    const customKey = apiKeyInput.value.trim();
    return {
      api_key: customKey || null,
      base_url: apiBaseUrl.value.trim() || "https://api.deepseek.com/v1",
      model: apiModel.value.trim() || "deepseek-chat",
      use_local_key: prov === "local_deepseek" && !customKey,
    };
  }

  function saveApiPrefs() {
    try {
      localStorage.setItem(
        "dreamwarp_api_cfg",
        JSON.stringify({
          provider: apiProviderSelect.value,
          baseUrl: apiBaseUrl.value,
          model: apiModel.value,
          apiKey: apiKeyInput.value,
        })
      );
    } catch (_) {}
  }

  function loadApiPrefs() {
    try {
      const raw = localStorage.getItem("dreamwarp_api_cfg");
      if (!raw) return;
      const cfg = JSON.parse(raw);
      if (cfg.provider && PROVIDER_PRESETS[cfg.provider]) apiProviderSelect.value = cfg.provider;
      if (cfg.baseUrl) apiBaseUrl.value = cfg.baseUrl;
      if (cfg.model) apiModel.value = cfg.model;
      if (cfg.apiKey) apiKeyInput.value = cfg.apiKey;
    } catch (_) {}
  }

  function setDirectorStatus(msg, isErr = false) {
    directorStatus.textContent = msg;
    directorStatus.classList.remove("hidden", "err");
    if (isErr) directorStatus.classList.add("err");
  }

  function renderEditableStoryboard(sb, trace = null, audit = null, bible = null) {
    activeChoreography = sb;
    if (bible !== undefined && bible !== null) activeStoryBible = bible;
    else if (sb && sb.story_bible) activeStoryBible = sb.story_bible;
    if (trace !== undefined && trace !== null) activeDirectorTrace = trace;
    if (audit !== undefined && audit !== null) activeDirectorAudit = audit;

    if (window.DreamDirectorStudio && typeof window.DreamDirectorStudio.render === "function") {
      window.DreamDirectorStudio.render({
        container: directorPreview,
        storyboard: activeChoreography,
        storyBible: activeStoryBible,
        trace: activeDirectorTrace,
        audit: activeDirectorAudit,
        onStoryboardChange: () => {},
        onReplaceStoryboard: (nextSb) => {
          renderEditableStoryboard(nextSb, activeDirectorTrace, null, nextSb.story_bible || activeStoryBible);
          setDirectorStatus("已应用 JSON 修改到可视化卡片，可点击「✅ 校验剧本」确认结构合法性。");
        },
        onGenerateFromBible: (editedBible) => {
          activeStoryBible = editedBible;
          choreographStory(storyInput.value, editedBible);
        },
      });
      return;
    }

    const stages = sb ? (sb.stages || []) : [];
    const transitions = sb ? (sb.transitions || []) : [];
    directorPreview.innerHTML = "";
    stages.forEach((st, i) => {
      const card = document.createElement("div");
      card.className = "dir-stage-card";
      const head = document.createElement("div");
      head.className = "dir-stage-head";
      head.textContent = `S${i} · ${st.label || "Stage"}`;
      card.appendChild(head);
      const ta = document.createElement("textarea");
      ta.className = "dir-prompt-edit";
      ta.rows = 3;
      ta.value = st.prompt || "";
      ta.addEventListener("input", () => {
        activeChoreography.stages[i].prompt = ta.value;
      });
      card.appendChild(ta);
      directorPreview.appendChild(card);
      if (i < transitions.length) {
        const opSpan = document.createElement("span");
        opSpan.className = "dir-op";
        opSpan.style.alignSelf = "center";
        opSpan.textContent = `──[${String(transitions[i].type || "").toUpperCase()}]──▶`;
        directorPreview.appendChild(opSpan);
      }
    });
  }

  function enableStandaloneModeUi() {
    apiBackendAvailable = false;
    standaloneMode = true;
    const localOpt = apiProviderSelect.querySelector('option[value="local_deepseek"]');
    if (localOpt) {
      localOpt.disabled = true;
      localOpt.hidden = true;
    }
    if (apiProviderSelect.value === "local_deepseek") {
      apiProviderSelect.value = "deepseek";
      apiBaseUrl.value = PROVIDER_PRESETS.deepseek.baseUrl;
      apiModel.value = PROVIDER_PRESETS.deepseek.model;
    }
    apiStatusText.textContent = "离线单文件模式（填自己的 Key 可体验 AI 分镜）";
    apiStatusText.className = "api-status ok";
    apiServerHint.textContent = "全部 12 组作品与 WebGL2/2.5D/X-Ray 已离线内嵌；填写自己的 API Key 可在线体验 AI 分镜并导出 JSON";
  }

  async function callDirectLLM(messages, maxTokens = 2200) {
    const payload = getApiPayload();
    const apiKey = (payload.api_key || "").trim();
    if (!apiKey) {
      throw new Error("请先填写你自己的 API Key（离线包不包含作者密钥）");
    }
    const baseUrl = (payload.base_url || "https://api.deepseek.com/v1").replace(/\/+$/, "");
    const model = payload.model || "deepseek-chat";
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.5,
        max_tokens: maxTokens,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || `HTTP ${resp.status}`;
      throw new Error(msg);
    }
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) {
      throw new Error("API 未返回有效文本内容");
    }
    return content;
  }

  function extractJsonObject(text) {
    const cleaned = String(text || "").replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("模型返回中未找到有效 JSON 对象");
    }
    return JSON.parse(cleaned.slice(start, end + 1));
  }

  async function detectBackendApi() {
    if (BUNDLE && location.protocol === "file:") {
      enableStandaloneModeUi();
      return;
    }
    try {
      const resp = await fetch("/api/config", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      apiBackendAvailable = true;
      if (data.has_local_key) {
        apiStatusText.textContent = "已检测到本机 DeepSeek API";
        apiStatusText.className = "api-status ok";
      } else {
        apiStatusText.textContent = "请填写 API Key";
        apiStatusText.className = "api-status";
      }
    } catch (_) {
      if (BUNDLE) {
        enableStandaloneModeUi();
        return;
      }
      apiBackendAvailable = false;
      apiStatusText.textContent = "纯静态模式（请用 serve_web.py 启动）";
      apiStatusText.className = "api-status err";
      apiServerHint.textContent = "提示：请使用 python DreamWarp/scripts/serve_web.py 启动以启用 AI 分镜与一键集群生成";
    }
  }

  function collectDirectorOptions() {
    const rawStages = stageCountSelect ? stageCountSelect.value : "auto";
    return {
      preferred_op: opSelect ? opSelect.value : "auto",
      style_preset: stylePresetSelect ? stylePresetSelect.value : "monument_valley",
      custom_style: customStyleInput ? customStyleInput.value.trim() : "",
      target_stages: rawStages && rawStages !== "auto" ? Number(rawStages) : null,
      core_mode: coreModeSelect ? coreModeSelect.value : "k2",
      outpaint_scale: outpaintScaleSelect ? Number(outpaintScaleSelect.value) : 2.8,
      skip_palette_anchor: skipPaletteChk ? Boolean(skipPaletteChk.checked) : true,
      aspect_ratio: aspectRatioSelect ? aspectRatioSelect.value : "1:1",
    };
  }

  async function choreographStory(text, bibleOverride = null) {
    const cleanText = (text || "").trim();
    if (!cleanText) {
      setDirectorStatus("请先输入一段故事描述。", true);
      return;
    }
    if (!apiBackendAvailable && !standaloneMode) {
      setDirectorStatus("当前为纯静态 http.server 模式，请改用 python DreamWarp/scripts/serve_web.py 启动后使用 AI 分镜。", true);
      return;
    }
    choreographBtn.disabled = true;
    choreographBtn.textContent = "⏳ AI 编排中...";
    setDirectorStatus("正在调用 LLM 执行两步编排（Pass 1 故事圣经 + Pass 2 场景与转场）...");
    try {
      let sb;
      let trace = null;
      let audit = null;
      const opts = collectDirectorOptions();
      if (apiBackendAvailable) {
        const resp = await fetch("/api/choreograph", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            story: cleanText,
            ...opts,
            story_bible_override: bibleOverride || null,
            ...getApiPayload(),
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || `HTTP ${resp.status}`);
        }
        sb = data.storyboard;
        trace = data.trace || null;
        audit = data.audit || null;
      } else {
        const pref = opSelect.value;
        const sysPrompt = [
          "You are the DreamWarp Optical Story Director.",
          "Return ONLY valid JSON with keys: id (snake_case), title (Chinese), style (English), causal_props (1-3 recurring English physical prop phrases),",
          "stages ([{label, subtitle, narrative_role, prompt}]), transitions ([{type, core?, scale?, center?}]), design_notes (string[]).",
          "Choose 4 stages (1 core), 7 stages (2 cores), or 10 stages (3 cores) matching story length.",
          "Core transition operators must be chosen from:",
          "quad_swap, roll_x_half, rgb_cycle, transpose, luma_invert, rotate180, flip_v, color_invert, inner_circle, concentric_rings, hybrid, jigsaw.",
          "Topology for 7 stages: zoom_in -> core1 -> dual_portal_out(scale 2.4, center [0.28,0.5]) -> dual_portal_in(scale 2.4, center [0.72,0.5]) -> core2 -> zoom_out.",
          "Put characters + concrete verbs/actions + causal_props in SDXL stages (S0, dual_portal bridges, S_last, 16-40 words). Keep core stage prompts concise (10-22 words, single iconic causal prop/subject).",
          pref && pref !== "auto" ? `Prefer using operator '${pref}' for the primary core transition.` : "",
        ].filter(Boolean).join(" ");
        const raw = await callDirectLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: cleanText },
          ],
          2200
        );
        sb = extractJsonObject(raw);
        if (!sb || !Array.isArray(sb.stages) || !Array.isArray(sb.transitions)) {
          throw new Error("分镜 JSON 缺少 stages 或 transitions 字段");
        }
        if (!sb.id) sb.id = `custom_${Date.now().toString(36)}`;
        if (!sb.title) sb.title = "自定义梦境剧本";
      }
      renderEditableStoryboard(sb, trace, audit, sb.story_bible || bibleOverride || activeStoryBible);
      if (standaloneMode && !apiBackendAvailable) {
        setDirectorStatus(`分镜编排完成：共 ${sb.stages.length} 幕（可直接微调英文 Prompt，并点击「⬇ 导出 JSON」保存剧本）。`);
      } else {
        setDirectorStatus(`分镜编排完成：共 ${sb.stages.length} 幕（可在下方 3 个标签页查看圣经、编辑 Prompt/转场参数、查看 LLM 全过程与校验结果）。`);
      }
    } catch (err) {
      setDirectorStatus(`编排失败：${err.message}`, true);
    } finally {
      choreographBtn.disabled = false;
      choreographBtn.textContent = "✨ AI 一键两步编排";
    }
  }

  async function refreshIndexAndSelect(targetManifest = null) {
    let idx;
    if (BUNDLE && BUNDLE.index) {
      idx = BUNDLE.index;
    } else {
      const resp = await fetch(`../outputs/index.json?v=${Date.now()}`);
      idx = await resp.json();
    }
    presetSelect.innerHTML = "";
    for (const item of idx.demos) {
      const opt = document.createElement("option");
      opt.value = item.manifest;
      opt.textContent = item.label;
      presetSelect.appendChild(opt);
    }
    const chosen = targetManifest || (idx.demos[0] && idx.demos[0].manifest) || "stage0_test/manifest.json";
    presetSelect.value = chosen;
    await selectManifest(chosen);
  }

  function updateClueTray() {
    if (!clueTray) return;
    if (!dagState || !dagState.discoveredClues || dagState.discoveredClues.size === 0) {
      clueTray.classList.add("hidden");
      clueTray.innerHTML = "";
      return;
    }
    clueTray.classList.remove("hidden");
    clueTray.innerHTML = "";
    for (const label of dagState.discoveredClues.values()) {
      const b = document.createElement("span");
      b.className = "clue-badge";
      b.textContent = `🔑 ${label}`;
      clueTray.appendChild(b);
    }
  }

  function grantNodeClue(node) {
    if (!node || !node.grants_clue || !dagState || !dagState.discoveredClues) return;
    const { id, label } = node.grants_clue;
    if (!id || dagState.discoveredClues.has(id)) return;
    dagState.discoveredClues.set(id, label || id);
    if (monumentKit) monumentKit.playClueChime();
    updateClueTray();
  }

  function computeDagSubtreeDepths(dag) {
    dagSubtreeDepths = new Map();
    if (!dag || !dag.nodes) return;
    const nodes = dag.nodes;
    const visiting = new Set();
    function dfs(nid) {
      if (dagSubtreeDepths.has(nid)) return dagSubtreeDepths.get(nid);
      if (!nodes[nid] || visiting.has(nid)) return 0;
      visiting.add(nid);
      const nd = nodes[nid];
      let best = 0;
      if (nd.next) best = Math.max(best, 1 + dfs(nd.next));
      if (Array.isArray(nd.choices)) {
        for (const c of nd.choices) {
          if (c && c.next) best = Math.max(best, 1 + dfs(c.next));
        }
      }
      visiting.delete(nid);
      dagSubtreeDepths.set(nid, best);
      return best;
    }
    for (const nid of Object.keys(nodes)) dfs(nid);
  }

  function pickDefaultNextDagNode(node) {
    if (!node) return null;
    if (node.next) return node.next;
    if (!Array.isArray(node.choices) || node.choices.length === 0) return null;
    const unlocked = node.choices.filter(isChoiceUnlocked);
    const pool = unlocked.length > 0 ? unlocked : node.choices;
    const visitedSet = new Set((dagState && dagState.history) || []);
    let bestChoice = pool[0];
    let bestScore = -1e9;
    pool.forEach((ch, idx) => {
      const unvisitedBonus = visitedSet.has(ch.next) ? 0 : 1000;
      const depthScore = (dagSubtreeDepths.get(ch.next) || 0) * 10;
      const score = unvisitedBonus + depthScore - idx * 0.01;
      if (score > bestScore) {
        bestScore = score;
        bestChoice = ch;
      }
    });
    return bestChoice ? bestChoice.next : null;
  }

  function getSegmentPacing(seg, idx, activeNode) {
    if (!seg) return { speedMult: 1.0, startDwell: 0.65, endDwell: 2.8 };
    let baseSpeed = 0.92;
    if (typeof seg.speed_mult === "number" && seg.speed_mult > 0) {
      baseSpeed = seg.speed_mult;
    } else if (seg.type === "warp" || seg.type === "quad_swap" || seg.type === "jigsaw") {
      baseSpeed = 0.72;
    } else if (isDualPortalSeg(seg)) {
      baseSpeed = 1.12;
    }

    const moodTxt = `${seg.action_beat || ""} ${seg.subtitle || ""}`;
    if (/(风暴|坠落|破笼|飞翔|奔跑|急转|闪电|惊醒|碎裂)/.test(moodTxt)) {
      baseSpeed *= 1.16;
    } else if (/(凝望|守望|重逢|星海|归途|告别|沉思|结局|安眠|温柔)/.test(moodTxt)) {
      baseSpeed *= 0.84;
    }

    const beatsLen = Array.isArray(seg.narration_beats)
      ? seg.narration_beats.reduce((acc, b) => acc + String(b || "").length, 0)
      : 0;
    const charCount = String(seg.subtitle || "").length + beatsLen;
    const isFirst = (dagState && dagState.history && dagState.history.length <= 1) || idx === 0;
    const startDwell = isFirst ? 2.6 : 0.65;
    let endDwell = Math.max(2.6, Math.min(4.6, 2.5 + charCount * 0.032));
    if (seg.type === "warp" || seg.type === "quad_swap" || seg.type === "jigsaw") {
      endDwell = Math.min(5.2, endDwell + 0.8);
    }
    const isFinalLinear = Boolean(currentManifest && !currentManifest.dag && idx >= currentManifest.segments.length - 1);
    if ((activeNode && activeNode.ending) || isFinalLinear) {
      endDwell = 4.5;
    }
    return {
      speedMult: Math.max(0.45, Math.min(1.65, baseSpeed)),
      startDwell,
      endDwell,
    };
  }

  function updateDwellBar() {
    if (!dwellProgressBar) return;
    if (dwellRemaining <= 0 || dwellTotal <= 0) {
      dwellProgressBar.style.width = "0%";
      return;
    }
    const pct = Math.max(0, Math.min(100, ((dwellTotal - dwellRemaining) / dwellTotal) * 100));
    dwellProgressBar.style.width = `${pct.toFixed(1)}%`;
  }

  function buildNavState() {
    const curSeg = currentManifest
      ? Math.max(0, Math.min(currentManifest.segments.length - 1, Math.floor(timelineT)))
      : 0;
    return {
      dagState,
      currentSeg: curSeg,
      maxReachedSeg: Math.max(maxReachedSeg, curSeg),
    };
  }

  function refreshStoryMapUI() {
    if (!storyMap || !liveStoryMap || !currentManifest) return;
    const nav = buildNavState();
    const clueKey = dagState && dagState.discoveredClues ? Array.from(dagState.discoveredClues.keys()).join(",") : "";
    const histKey = dagState && dagState.history ? dagState.history.join(">") : "";
    const key = `${currentManifest.id}|${nav.currentSeg}|${nav.maxReachedSeg}|${dagState ? dagState.currentNodeId : ""}|${histKey}|${clueKey}`;
    if (key === lastMapRenderKey) return;
    lastMapRenderKey = key;
    storyMap.renderInline(liveStoryMap, currentManifest, nav);
  }

  function getMaxManualT() {
    if (!currentManifest || !currentManifest.segments) return 0;
    const maxT = currentManifest.segments.length;
    if (currentManifest.dag && dagState && currentManifest.dag.nodes) {
      const node = currentManifest.dag.nodes[dagState.currentNodeId];
      const segIdx = node && typeof node.segment === "number" ? node.segment : 0;
      return Math.min(maxT, segIdx + 0.998);
    }
    const curSeg = Math.max(0, Math.min(maxT - 1, Math.floor(timelineT)));
    const seg = currentManifest.segments[curSeg];
    const resolvedTr = getResolvedTransition(seg);
    const needsInteract = interactiveMode && Boolean(
      (resolvedTr && INTERACTIVE_TR_SET.has(resolvedTr)) ||
      seg.type === "warp" || seg.type === "quad_swap" || seg.type === "jigsaw"
    );
    if (needsInteract && !completedInteractSegs.has(curSeg)) {
      return curSeg;
    }
    return Math.min(maxT, Math.max(maxReachedSeg, curSeg) + 0.998);
  }

  function startReverseRewind(target) {
    if (!currentManifest || !target) return;
    playing = false;
    playBtn.textContent = "▶ 自动穿行";
    waitingForInteract = null;
    dwellRemaining = 0;
    dwellTotal = 0;
    autoEndingHold = false;
    pendingSnapComplete = false;
    pendingDagAdvanceNodeId = null;
    updateDwellBar();
    hideEndingInSidebar();
    hideDagOverlay();

    if (target.type === "dag" && currentManifest.dag && dagState) {
      const nodes = currentManifest.dag.nodes || {};
      const targetIdx = dagState.history.indexOf(target.nodeId);
      if (targetIdx < 0 || targetIdx >= dagState.history.length - 1) return;
      const hops = dagState.history.slice(targetIdx).reverse();
      const tNode = nodes[target.nodeId];
      const targetLabel = (tNode && (tNode.ending_title || tNode.title)) || target.nodeId;
      rewindState = {
        mode: "dag",
        hops,
        hopPos: 0,
        targetIdx,
        targetLabel,
        segSpeed: Math.max(2.6, Math.min(7.0, hops.length / 1.4)),
      };
      render();
      return;
    }

    if (target.type === "linear") {
      const curSeg = Math.floor(timelineT);
      if (target.segIdx < 0 || target.segIdx > curSeg) return;
      const dist = Math.max(0.25, timelineT - target.segIdx);
      const tSeg = currentManifest.segments[target.segIdx];
      rewindState = {
        mode: "linear",
        targetSeg: target.segIdx,
        targetLabel: poeticSegTitle(tSeg && tSeg.title, target.segIdx),
        segSpeed: Math.max(2.6, Math.min(7.0, dist / 1.3)),
      };
      render();
    }
  }

  function handleMapNodeJump(target) {
    if (!currentManifest || !target) return;
    if (target.type === "dag" && currentManifest.dag && dagState) {
      const idx = dagState.history.indexOf(target.nodeId);
      if (idx >= 0 && idx < dagState.history.length - 1) {
        startReverseRewind(target);
      }
      return;
    }
    if (target.type === "linear") {
      const curSeg = Math.floor(timelineT);
      if (target.segIdx < curSeg || (target.segIdx === curSeg && timelineT > curSeg + 0.05)) {
        startReverseRewind(target);
      }
    }
  }

  function jumpToDagNode(nodeId) {
    handleMapNodeJump({ type: "dag", nodeId });
  }

  function isChoiceUnlocked(ch) {
    if (!ch || !ch.requires_clue) return true;
    return Boolean(dagState && dagState.discoveredClues && dagState.discoveredClues.has(ch.requires_clue));
  }

  function syncStateAfterSeek(newT) {
    waitingForInteract = null;
    lastDwellSeg = -1;
    lastEndDwellSeg = -1;
    hideDagOverlay();
    const minSeg = Math.floor(newT);
    for (const s of [...completedInteractSegs]) {
      if (s >= minSeg) completedInteractSegs.delete(s);
    }
    if (currentManifest && currentManifest.dag && dagState) {
      const segIdx = Math.max(0, Math.min(minSeg, currentManifest.segments.length - 1));
      const nodes = currentManifest.dag.nodes || {};
      let matchedId = null;
      let histIdx = -1;
      for (let i = dagState.history.length - 1; i >= 0; i--) {
        const nid = dagState.history[i];
        if (nodes[nid] && nodes[nid].segment === segIdx) {
          matchedId = nid;
          histIdx = i;
          break;
        }
      }
      if (!matchedId) {
        for (const [nid, node] of Object.entries(nodes)) {
          if (node && node.segment === segIdx) {
            matchedId = nid;
            break;
          }
        }
      }
      if (matchedId) {
        dagState.currentNodeId = matchedId;
        dagState.history = histIdx >= 0 ? dagState.history.slice(0, histIdx + 1) : [matchedId];
        dagState.promptShownForNode = null;
      }
    }
  }

  function hideDagOverlay() {
    dagOverlay.classList.add("hidden");
    dagOverlay.classList.remove("lens-peeking");
    dagOverlay.innerHTML = "";
    if (viewportCard) viewportCard.classList.remove("dag-open");
    if (freeformInteract) freeformInteract.clear();
  }

  function chooseDagBranch(nextNodeId) {
    if (!currentManifest || !currentManifest.dag || !dagState) return;
    const nextNode = currentManifest.dag.nodes[nextNodeId];
    if (!nextNode) return;
    dagState.currentNodeId = nextNodeId;
    dagState.history.push(nextNodeId);
    dagState.promptShownForNode = null;
    if (nextNode.ending && monumentKit) {
      monumentKit.playSecretUnlock();
    }
    grantNodeClue(nextNode);
    hideEndingInSidebar();
    hideDagOverlay();
    const nxtSegIdx = typeof nextNode.segment === "number" ? nextNode.segment : 0;
    timelineT = nxtSegIdx;
    maxReachedSeg = Math.max(maxReachedSeg, nxtSegIdx);
    lastDwellSeg = -1;
    lastEndDwellSeg = -1;
    dwellRemaining = 0;
    dwellTotal = 0;
    pendingSnapComplete = false;
    pendingDagAdvanceNodeId = null;
    waitingForInteract = null;
    const nxtSegObj = currentManifest.segments[nxtSegIdx];
    if (nextNode.ending && nxtSegObj && (nxtSegObj.no_interact || nxtSegObj.warp === "identity")) {
      playing = false;
      playBtn.textContent = "▶ 自动穿行";
      render();
      showEndingInSidebar(nextNode.ending_title || nextNode.title, nextNode.ending_summary);
      return;
    }
    dwellRemaining = 0.6;
    dwellTotal = 0.6;
    if (startOverlay) startOverlay.classList.add("hidden");
    playing = true;
    playBtn.textContent = "⏸ 暂停";
    render();
  }

  function rewindDagBranch() {
    if (!currentManifest || !currentManifest.dag || !dagState) return;
    const nodes = currentManifest.dag.nodes;
    for (let i = dagState.history.length - 2; i >= 0; i--) {
      const nid = dagState.history[i];
      if (nodes[nid] && Array.isArray(nodes[nid].choices) && nodes[nid].choices.length > 0) {
        dagState.history = dagState.history.slice(0, i + 1);
        dagState.currentNodeId = nid;
        dagState.promptShownForNode = null;
        timelineT = Math.min((nodes[nid].segment || 0) + 0.96, currentManifest.segments.length);
        playing = false;
        playBtn.textContent = "▶ 自动穿行";
        render();
        showDagPromptForNode(nodes[nid]);
        return;
      }
    }
  }

  function showDagPromptForNode(node) {
    if (!node) return;
    grantNodeClue(node);
    const { seg } = getSegmentAndLocalAlpha(timelineT);
    updateFlashbackCard(seg, node);
    dagState.promptShownForNode = dagState.currentNodeId;
    playing = false;
    playBtn.textContent = "▶ 自动穿行";

    if (node.ending) {
      hideDagOverlay();
      render();
      showEndingInSidebar(node.ending_title || node.title, node.ending_summary);
      return;
    }

    const isFreeformNode = currentManifest.interaction_mode === "freeform" && !node.ending && Array.isArray(node.choices) && node.choices.some((c) => Array.isArray(c.region));
    if (isFreeformNode && freeformInteract) {
      dagOverlay.classList.add("hidden");
      dagOverlay.innerHTML = "";
      const unlocked = node.choices.filter(isChoiceUnlocked);
      const locked = node.choices.filter((c) => !isChoiceUnlocked(c));
      cinemaBeat.textContent = node.prompt_title || "🔦 自由探索分叉口";
      cinemaText.textContent = locked.length > 0
        ? `按住 Shift 打开魔镜 · 靠近分叉点探索 · ${locked[0].locked_hint || "还有隐藏暗门待其他支线线索解锁"}`
        : "按住 Shift 打开魔镜 · 靠近分叉点窥探分支，松开魔镜悬停光点 1.2s 或左键画圈进入分支（也可按 1/2/3 键）";
      cinemaBar.classList.remove("cinema-mid");
      setCueText("🔦 分支抉择 · 按住 Shift 打开魔镜靠近分叉点（松开悬停 1.2s 或左键画圈开传送门）", true, false, -1);
      freeformInteract.setChoices(unlocked, (ch) => chooseDagBranch(ch.next));
      render();
      return;
    }

    dagOverlay.innerHTML = "";
    dagOverlay.classList.remove("hidden");
    if (viewportCard) viewportCard.classList.add("dag-open");

    if (Array.isArray(node.choices) && node.choices.length > 0) {
      node.choices.forEach((ch, idx) => {
        if (Array.isArray(ch.region) && ch.region.length === 2) {
          const unlocked = isChoiceUnlocked(ch);
          const hs = document.createElement("button");
          hs.className = "dag-hotspot" + (!unlocked ? " locked" : (ch.requires_clue ? " unlocked-secret" : ""));
          hs.style.left = `${ch.region[0] * 100}%`;
          hs.style.top = `${ch.region[1] * 100}%`;
          hs.disabled = !unlocked;
          hs.textContent = unlocked
            ? `[${idx + 1}] ${ch.requires_clue ? "✨ " : ""}${ch.label}`
            : `🔒 ${ch.locked_hint || ch.label}`;
          if (unlocked) hs.onclick = () => chooseDagBranch(ch.next);
          dagOverlay.appendChild(hs);
        }
      });
    }

    const card = document.createElement("div");
    card.className = "dag-card";
    const title = document.createElement("div");
    title.className = "dag-card-title";
    title.textContent = node.ending ? `🏁 ${node.ending_title || node.title || "结局达成"}` : `🔀 ${node.prompt_title || "选择你的梦境路线"}`;
    card.appendChild(title);

    const desc = document.createElement("div");
    desc.className = "dag-card-desc";
    desc.textContent = node.ending ? (node.ending_summary || "你已抵达本条分支线的终点，可以返回上一分叉口体验不同结局或从头重温。") : (node.prompt_desc || "点击画面光点或下方选项进入不同分支剧情（支持按键盘 1 / 2 键）：");
    card.appendChild(desc);

    const actions = document.createElement("div");
    actions.className = "dag-actions";
    if (node.ending) {
      const btnBack = document.createElement("button");
      btnBack.className = "btn secondary";
      btnBack.textContent = "↺ 返回上一分叉口重选";
      btnBack.onclick = () => rewindDagBranch();
      actions.appendChild(btnBack);

      const btnRestart = document.createElement("button");
      btnRestart.className = "btn secondary";
      btnRestart.textContent = "⏮ 从头开始";
      btnRestart.onclick = () => selectManifest(presetSelect.value);
      actions.appendChild(btnRestart);
    } else if (Array.isArray(node.choices)) {
      node.choices.forEach((ch, idx) => {
        const unlocked = isChoiceUnlocked(ch);
        const b = document.createElement("button");
        b.className = (idx === 0 ? "btn primary" : "btn secondary") + (!unlocked ? " locked" : (ch.requires_clue ? " unlocked-secret" : ""));
        b.disabled = !unlocked;
        b.textContent = unlocked
          ? `[${idx + 1}] ${ch.requires_clue ? "✨ " : ""}${ch.label}`
          : `🔒 ${ch.locked_hint || ch.label}`;
        if (unlocked) b.onclick = () => chooseDagBranch(ch.next);
        actions.appendChild(b);
      });
    }
    card.appendChild(actions);
    dagOverlay.appendChild(card);
  }

  function animate(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000.0))
      * (window.__dreamWarpCaptureRate || 1);
    lastFrameTime = now;
    let dirty = false;

    if (!parallaxEnabled) dwellHeldForPointer = false;
    const overlayUp = Boolean(startOverlay && !startOverlay.classList.contains("hidden"));
    const pomTarget = computePomTarget(overlayUp);
    if (!parallaxEnabled || pomTarget === 0) {
      // 关闭时全程为 0；开启时变化过程（推拉 / 转场 / 回溯 / 等待互动等）严格关闭 2.5D
      targetParallax[0] = 0.0;
      targetParallax[1] = 0.0;
    } else {
      // 固定场景定格：自然的「活照片」微呼吸 + 鼠标/触摸轻轻转头看景。
      // 不重启、不来回扫：连续低频漂浮相位贯穿全程，画面停稳时随权重淡入，离开前淡出。
      const stNow = getSegmentAndLocalAlpha(timelineT);
      if (pomPointerActive) {
        targetParallax[0] = Math.max(-1, Math.min(1, pomPointerX)) * 0.95;
        targetParallax[1] = Math.max(-1, Math.min(1, pomPointerY)) * 0.55;
      } else {
        const tSec = now * 0.001;
        const phase = (stNow.idx || 0) * 1.7;
        targetParallax[0] = Math.sin(tSec * 0.42 + phase) * 0.92;
        targetParallax[1] = Math.sin(tSec * 0.27 + phase * 0.7 + 1.3) * 0.55;
      }
      if (overlayUp && !playing) {
        targetParallax[0] = 0.0;
        targetParallax[1] = 0.0;
      }
    }
    const dx = targetParallax[0] - curParallax[0];
    const dy = targetParallax[1] - curParallax[1];
    if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
      curParallax[0] += dx * 0.14;
      curParallax[1] += dy * 0.14;
      dirty = true;
    }
    const pdx = pomTarget - pomWeightCur;
    if (Math.abs(pdx) > 0.0005) {
      pomWeightCur += pdx * Math.min(1, dt * (pomTarget > pomWeightCur ? 9 : 14));
      if (Math.abs(pomTarget - pomWeightCur) < 0.002) pomWeightCur = pomTarget;
      dirty = true;
    } else if (pomWeightCur !== pomTarget) {
      pomWeightCur = pomTarget;
      dirty = true;
    }

    if (freeformInteract) {
      freeformInteract.step(dt, now * 0.001, magicLensMode || rightMouseLens || shiftLens);
    }

    if (rewindState && currentManifest) {
      if (rewindState.mode === "linear") {
        timelineT -= dt * rewindState.segSpeed;
        if (timelineT <= rewindState.targetSeg) {
          timelineT = rewindState.targetSeg;
          maxReachedSeg = rewindState.targetSeg;
          for (const s of [...completedInteractSegs]) {
            if (s >= rewindState.targetSeg) completedInteractSegs.delete(s);
          }
          lastDwellSeg = -1;
          lastEndDwellSeg = -1;
          rewindState = null;
          playing = true;
          playBtn.textContent = "⏸ 暂停";
        }
        render();
      } else if (rewindState.mode === "dag" && dagState && currentManifest.dag) {
        const nodes = currentManifest.dag.nodes || {};
        const hopId = rewindState.hops[rewindState.hopPos];
        const hopNode = nodes[hopId];
        const hopSeg = hopNode && typeof hopNode.segment === "number" ? hopNode.segment : 0;
        timelineT -= dt * rewindState.segSpeed;
        if (timelineT <= hopSeg) {
          if (rewindState.hopPos + 1 < rewindState.hops.length) {
            rewindState.hopPos += 1;
            const prevId = rewindState.hops[rewindState.hopPos];
            const prevNode = nodes[prevId];
            dagState.currentNodeId = prevId;
            timelineT = (prevNode && typeof prevNode.segment === "number" ? prevNode.segment : 0) + 0.996;
          } else {
            timelineT = hopSeg;
            const removed = dagState.history.slice(rewindState.targetIdx + 1);
            for (const rid of removed) {
              if (nodes[rid] && typeof nodes[rid].segment === "number") {
                completedInteractSegs.delete(nodes[rid].segment);
              }
            }
            if (hopNode && typeof hopNode.segment === "number") {
              completedInteractSegs.delete(hopNode.segment);
            }
            dagState.history = dagState.history.slice(0, rewindState.targetIdx + 1);
            dagState.promptShownForNode = null;
            lastDwellSeg = -1;
            lastEndDwellSeg = -1;
            rewindState = null;
            if (interactiveMode && hopNode && Array.isArray(hopNode.choices) && hopNode.choices.length > 0) {
              render();
              showDagPromptForNode(hopNode);
              scheduleAnimation(animate);
              return;
            }
            playing = true;
            playBtn.textContent = "⏸ 暂停";
          }
        }
        render();
      }
      scheduleAnimation(animate);
      return;
    }

    if (springSnapTarget !== null && currentManifest) {
      const diff = springSnapTarget - timelineT;
      if (Math.abs(diff) < 0.004) {
        timelineT = springSnapTarget;
        springSnapTarget = null;
        if (monumentKit) monumentKit.playSnapChord();

        if (pendingSnapComplete) {
          pendingSnapComplete = false;
          const { idx: snapIdx, seg: snapSeg } = getSegmentAndLocalAlpha(timelineT);
          const snapNode = (currentManifest.dag && dagState && currentManifest.dag.nodes)
            ? currentManifest.dag.nodes[dagState.currentNodeId]
            : null;
          if (snapNode && snapNode.ending) {
            playing = false;
            playBtn.textContent = "▶ 自动穿行";
            render();
            showEndingInSidebar(snapNode.ending_title || snapNode.title, snapNode.ending_summary);
            scheduleAnimation(animate);
            return;
          }
          if (interactiveMode && snapNode && Array.isArray(snapNode.choices) && snapNode.choices.length > 0) {
            render();
            showDagPromptForNode(snapNode);
            scheduleAnimation(animate);
            return;
          }
          const pacing = getSegmentPacing(snapSeg, snapIdx, snapNode);
          dwellRemaining = pacing.endDwell;
          dwellTotal = pacing.endDwell;
          pendingDagAdvanceNodeId = snapNode ? dagState.currentNodeId : null;
          lastEndDwellSeg = snapIdx;
          updateDwellBar();
          playing = true;
          playBtn.textContent = "⏸ 暂停";
        }
      } else {
        timelineT += diff * Math.min(1.0, dt * 14.0);
      }
      dirty = true;
    }

    if (playing && currentManifest) {
      const { idx: playIdx, seg: playSeg, localU: playU } = getSegmentAndLocalAlpha(timelineT);
      const activeNode = (currentManifest.dag && dagState && currentManifest.dag.nodes)
        ? currentManifest.dag.nodes[dagState.currentNodeId]
        : null;
      const playTr = getResolvedTransition(playSeg);
      const isNoInteract = Boolean(playSeg.no_interact || playSeg.warp === "identity");
      const isInteractiveWarp = !isNoInteract && (playSeg.type === "warp" || playSeg.type === "quad_swap" || playSeg.type === "jigsaw");
      const isInteractivePlay = Boolean((playTr && INTERACTIVE_TR_SET.has(playTr)) || isInteractiveWarp);
      if (interactiveMode && isInteractivePlay && playU < 0.06 && !completedInteractSegs.has(playIdx)) {
        timelineT = playIdx;
        playing = false;
        playBtn.textContent = "▶ 自动穿行";
        waitingForInteract = { segIdx: playIdx, trName: playTr || playSeg.warp || playSeg.type };
        dwellRemaining = 0;
        dwellTotal = 0;
        pendingDagAdvanceNodeId = null;
        updateDwellBar();
        render();
        scheduleAnimation(animate);
        return;
      }

      const pacing = getSegmentPacing(playSeg, playIdx, activeNode);
      const effSpeed = speed * pacing.speedMult;

      if (dwellRemaining > 0) {
        // 每次新定格（倒计时 > 0.01s）都清空“鼠标停留挂起”状态；只有在倒计时归零的瞬间
        // 鼠标仍停在画布上时，才把倒计时挂在 0.0001s 等待鼠标离开画布再进入下一幕。
        if (dwellRemaining > 0.01) dwellHeldForPointer = false;
        const nextRemain = dwellRemaining - dt;
        if (nextRemain <= 0 && parallaxEnabled && pointerOnCanvas && !autoEndingHold) {
          dwellRemaining = 0.0001;
          dwellHeldForPointer = true;
        } else {
          dwellRemaining = Math.max(0, nextRemain);
          if (dwellRemaining === 0) dwellHeldForPointer = false;
        }
        updateDwellBar();
        if (dwellRemaining === 0) {
          dwellTotal = 0;
          updateDwellBar();
          if (autoEndingHold) {
            autoEndingHold = false;
            playing = false;
            playBtn.textContent = "▶ 自动穿行";
            render();
            if (activeNode && activeNode.ending) {
              showEndingInSidebar(activeNode.ending_title || activeNode.title, activeNode.ending_summary);
            } else if (!currentManifest.dag) {
              showEndingInSidebar(currentManifest.ending_title || currentManifest.title, currentManifest.ending_summary);
            }
            scheduleAnimation(animate);
            return;
          }
          if (
            currentManifest.dag &&
            dagState &&
            activeNode &&
            pendingDagAdvanceNodeId &&
            pendingDagAdvanceNodeId === dagState.currentNodeId
          ) {
            pendingDagAdvanceNodeId = null;
            const nextId = interactiveMode ? activeNode.next : pickDefaultNextDagNode(activeNode);
            if (nextId) {
              const nxt = currentManifest.dag.nodes[nextId];
              dagState.currentNodeId = nextId;
              dagState.history.push(nextId);
              grantNodeClue(nxt);
              const nxtSeg = nxt && typeof nxt.segment === "number" ? nxt.segment : 0;
              timelineT = nxtSeg;
              maxReachedSeg = Math.max(maxReachedSeg, nxtSeg);
              lastDwellSeg = -1;
              lastEndDwellSeg = -1;
              const nxtSegObj = currentManifest.segments[nxtSeg];
              if (nxt && nxt.ending && nxtSegObj && (nxtSegObj.no_interact || nxtSegObj.warp === "identity")) {
                playing = false;
                playBtn.textContent = "▶ 自动穿行";
                render();
                showEndingInSidebar(nxt.ending_title || nxt.title, nxt.ending_summary);
                scheduleAnimation(animate);
                return;
              }
              dirty = true;
            } else {
              playing = false;
              playBtn.textContent = "▶ 自动穿行";
            }
          }
        }
      } else if (currentManifest.dag && dagState) {
        const segIdx = activeNode && typeof activeNode.segment === "number" ? activeNode.segment : 0;
        maxReachedSeg = Math.max(maxReachedSeg, segIdx);
        const segEnd = segIdx + 1.0;
        if (lastDwellSeg !== segIdx && (timelineT - segIdx) < 0.04) {
          lastDwellSeg = segIdx;
          dwellRemaining = pacing.startDwell;
          dwellTotal = pacing.startDwell;
          pendingDagAdvanceNodeId = null;
          updateDwellBar();
        } else {
          timelineT += dt * effSpeed;
          // Clamp smoothly at the very end of the segment. Snapping from 0.985 to 0.999
          // produced a visible one-frame "kick" at the end of every zoom/warp.
          if (timelineT >= segEnd - 0.001) {
            timelineT = segEnd - 0.001;
            dirty = true;
            if (!interactiveMode) {
              if (activeNode && activeNode.ending) {
                autoEndingHold = true;
                dwellRemaining = pacing.endDwell;
                dwellTotal = pacing.endDwell;
                pendingDagAdvanceNodeId = null;
                updateDwellBar();
                render();
                scheduleAnimation(animate);
                return;
              }
              if (lastEndDwellSeg !== segIdx) {
                lastEndDwellSeg = segIdx;
                dwellRemaining = pacing.endDwell;
                dwellTotal = pacing.endDwell;
                pendingDagAdvanceNodeId = dagState.currentNodeId;
                updateDwellBar();
                render();
                scheduleAnimation(animate);
                return;
              }
            } else if (activeNode && (activeNode.ending || (Array.isArray(activeNode.choices) && activeNode.choices.length > 0))) {
              render();
              showDagPromptForNode(activeNode);
              scheduleAnimation(animate);
              return;
            } else if (activeNode && activeNode.next) {
              if (lastEndDwellSeg !== segIdx) {
                lastEndDwellSeg = segIdx;
                dwellRemaining = pacing.endDwell;
                dwellTotal = pacing.endDwell;
                pendingDagAdvanceNodeId = dagState.currentNodeId;
                updateDwellBar();
                render();
                scheduleAnimation(animate);
                return;
              }
            } else {
              playing = false;
              playBtn.textContent = "▶ 自动穿行";
            }
          } else {
            dirty = true;
          }
        }
      } else {
        const maxT = currentManifest.segments.length;
        const curSeg = Math.min(Math.floor(timelineT), maxT - 1);
        maxReachedSeg = Math.max(maxReachedSeg, curSeg);
        if (lastDwellSeg !== curSeg && (timelineT - curSeg) < 0.04) {
          lastDwellSeg = curSeg;
          dwellRemaining = pacing.startDwell;
          dwellTotal = pacing.startDwell;
          updateDwellBar();
        } else {
          timelineT += dt * effSpeed;
          if (timelineT >= curSeg + 0.998 && curSeg !== lastEndDwellSeg) {
            lastEndDwellSeg = curSeg;
            timelineT = Math.min(maxT, curSeg + 0.998);
            dwellRemaining = pacing.endDwell;
            dwellTotal = pacing.endDwell;
            updateDwellBar();
            if (curSeg >= maxT - 1) {
              autoEndingHold = true;
            }
          } else if (timelineT >= maxT) {
            timelineT = maxT - 0.002;
            playing = false;
            playBtn.textContent = "▶ 自动穿行";
            showEndingInSidebar(currentManifest.ending_title || currentManifest.title, currentManifest.ending_summary);
          }
          dirty = true;
        }
      }
    }
    const lensAllowed = canUseMagicLens();
    if (!lensAllowed && rightMouseLens) {
      rightMouseLens = false;
      if (!magicLensMode && !shiftLens) clearMagicLensPreview();
    }
    if ((magicLensMode || rightMouseLens || shiftLens) && lensAllowed) {
      const ldx = lastPointerUV[0] - lensUV[0];
      const ldy = lastPointerUV[1] - lensUV[1];
      if (Math.abs(ldx) < 0.001 && Math.abs(ldy) < 0.001) {
        lensUV[0] = lastPointerUV[0];
        lensUV[1] = lastPointerUV[1];
      } else {
        lensUV[0] += ldx * 0.48;
        lensUV[1] += ldy * 0.48;
      }
      // 魔镜开启时随指针移动实时更新“靠近的分叉点”预览与提示文字。
      if (
        Math.abs(lastPointerUV[0] - lastLensTargetUV[0]) > 0.002 ||
        Math.abs(lastPointerUV[1] - lastLensTargetUV[1]) > 0.002
      ) {
        lastLensTargetUV = [lastPointerUV[0], lastPointerUV[1]];
        refreshMagicLensPreview(lastPointerUV[0], lastPointerUV[1]);
      }
      dirty = true;
    }
    if (dirty && currentManifest) {
      render();
    }
    scheduleAnimation(animate);
  }

  if (cinemaBar) {
    cinemaBar.style.cursor = "pointer";
    cinemaBar.addEventListener("click", () => {
      if (!currentManifest || playing) return;
      const { idx, seg } = getSegmentAndLocalAlpha(timelineT);
      if (!Array.isArray(seg.narration_beats) || seg.narration_beats.length <= 1) return;
      if (manualBeatState.segIdx !== idx) {
        manualBeatState = { segIdx: idx, beatIdx: 1 };
      } else {
        manualBeatState.beatIdx = (manualBeatState.beatIdx + 1) % seg.narration_beats.length;
      }
      render();
    });
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("dragstart", (e) => e.preventDefault());
  // 2.5D 定格展演：定格时鼠标/触摸可轻轻转头看景（转场中权重为 0，不会被使用）
  canvas.addEventListener("pointermove", (e) => {
    if (!parallaxEnabled) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pomPointerActive = true;
    pomPointerX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    pomPointerY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
  }, { passive: true });
  const clearPomPointer = () => { pomPointerActive = false; };
  canvas.addEventListener("pointerleave", clearPomPointer, { passive: true });
  canvas.addEventListener("pointercancel", clearPomPointer, { passive: true });

  // 跟踪鼠标是否停留在画布（含画布上的叠加层）区域：定格倒计时结束后需鼠标离开画布才进入下一幕。
  if (viewportCard) {
    viewportCard.addEventListener("pointerenter", () => { pointerOnCanvas = true; });
    viewportCard.addEventListener("pointerleave", () => { pointerOnCanvas = false; });
  }
  window.addEventListener("blur", () => { pointerOnCanvas = false; });

  canvas.addEventListener("pointerdown", (e) => {
    if (!currentManifest) return;
    const rect = canvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const nx = u * 2.0 - 1.0;
    const ny = v * 2.0 - 1.0;
    lastPointerUV = [u, v];
    if (e.button === 2) {
      if (!canUseMagicLens()) return;
      if (!rightMouseLens && !magicLensMode && !shiftLens) {
        lockMagicLensPreview(u, v);
      }
      rightMouseLens = true;
      pointerActive = true;
      if (monumentKit) monumentKit.playWaterShimmer();
      render();
      return;
    }
    pointerDown = true;
    const { idx, seg, localU } = getSegmentAndLocalAlpha(timelineT);
    const activeTr = getResolvedTransition(seg);
    if (activeTr === "mosaic_flip" && featureTransitions) {
      featureTransitions.setEpicenter(u, v);
      if (monumentKit) monumentKit.playGlassShatter();
      completedInteractSegs.add(idx);
      waitingForInteract = null;
      if (!playing && (localU < 0.08 || localU > 0.92)) {
        timelineT = idx + 0.01;
        playing = true;
        playBtn.textContent = "⏸ 暂停";
      }
      render();
      return;
    }
    if (activeTr && PARTICLE_TRANSITIONS[activeTr] !== undefined) {
      if (waitingForInteract && waitingForInteract.segIdx === idx) {
        completedInteractSegs.add(idx);
        waitingForInteract = null;
        if (localU < 0.05) timelineT = idx + 0.01;
        playing = true;
        playBtn.textContent = "⏸ 暂停";
      }
      render();
      return;
    }
    if (activeTr === "depth_peel") {
      dragState = {
        isDepthPeel: true,
        segIdx: idx,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        width: Math.max(rect.width, 1),
      };
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const nx = u * 2.0 - 1.0;
    const ny = v * 2.0 - 1.0;
    lastPointerUV = [u, v];
    pointerActive = true;
    rightMouseLens = Boolean(e.buttons & 2) && canUseMagicLens();

    if (dragState && dragState.isDepthPeel && currentManifest) {
      if (!dragState.moved && Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) <= 8) {
        return;
      }
      dragState.moved = true;
      const dx = e.clientX - dragState.lastX;
      dragState.lastX = e.clientX;
      const segMin = dragState.segIdx;
      const segMax = segMin + 0.998;
      timelineT = Math.max(segMin, Math.min(segMax, timelineT + (dx / dragState.width) * 1.8));
      render();
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    if (e.button === 2) {
      rightMouseLens = false;
      if (!magicLensMode && !shiftLens) clearMagicLensPreview();
      render();
      return;
    }
    pointerDown = false;
    if (dragState && dragState.isDepthPeel && dragState.moved && currentManifest) {
      const { idx, localU } = getSegmentAndLocalAlpha(timelineT);
      if (localU >= 0.35) {
        completedInteractSegs.add(idx);
        waitingForInteract = null;
        playing = true;
        playBtn.textContent = "⏸ 暂停";
      } else if (!waitingForInteract) {
        playing = true;
        playBtn.textContent = "⏸ 暂停";
      }
    }
    dragState = null;
  });
  canvas.addEventListener("pointercancel", () => {
    dragState = null;
    pointerDown = false;
    rightMouseLens = false;
  });

  canvas.addEventListener("pointerleave", () => {
    pointerActive = false;
    pointerDown = false;
    rightMouseLens = false;
  });

  if (startInteractiveBtn) {
    startInteractiveBtn.addEventListener("click", () => startFromOverlay(true));
  }
  if (startCinemaBtn) {
    startCinemaBtn.addEventListener("click", () => startFromOverlay(false));
  }

  playModeBtn.addEventListener("click", () => {
    interactiveMode = !interactiveMode;
    playModeBtn.textContent = interactiveMode ? "🎮 互动模式" : "🎬 自动影院";
    playModeBtn.classList.toggle("primary", interactiveMode);
    playModeBtn.classList.toggle("secondary", !interactiveMode);
    if (!interactiveMode) {
      if (waitingForInteract) {
        completedInteractSegs.add(waitingForInteract.segIdx);
        waitingForInteract = null;
      }
      hideDagOverlay();
      playing = true;
      playBtn.textContent = "⏸ 暂停";
    } else if (
      !waitingForInteract &&
      (!dagOverlay || dagOverlay.classList.contains("hidden")) &&
      (!endingStoryPanel || endingStoryPanel.classList.contains("hidden"))
    ) {
      playing = true;
      playBtn.textContent = "⏸ 暂停";
    }
    render();
  });

  if (storyMapBtn && storyMap) {
    storyMapBtn.addEventListener("click", () => {
      storyMap.toggle(currentManifest, buildNavState());
    });
    storyMapModal.addEventListener("click", (e) => {
      if (e.target === storyMapModal) storyMap.close();
    });
  }

  if (soundBtn && monumentKit) {
    soundBtn.addEventListener("click", () => {
      monumentKit.setMuted(!monumentKit.muted);
      soundBtn.textContent = monumentKit.muted ? "🔇 音效: 关" : "🔊 音效: 开";
      if (!monumentKit.muted) monumentKit.playTick(0.6);
    });
  }

  cinemaSubBtn.addEventListener("click", () => {
    cinemaSubEnabled = !cinemaSubEnabled;
    cinemaSubBtn.textContent = cinemaSubEnabled ? "🎞 电影字幕: 开" : "🎞 电影字幕: 关";
    render();
  });

  magicLensBtn.addEventListener("click", () => {
    if (!canUseMagicLens()) {
      magicLensMode = false;
      clearMagicLensPreview();
      magicLensBtn.textContent = "🔦 魔镜透视: 按住 Shift";
      return;
    }
    magicLensMode = !magicLensMode;
    if (magicLensMode) {
      lockMagicLensPreview(lastPointerUV[0], lastPointerUV[1]);
    } else if (!rightMouseLens && !shiftLens) {
      clearMagicLensPreview();
    }
    magicLensBtn.textContent = magicLensMode ? "🔦 魔镜透视: 锁定开" : "🔦 魔镜透视: 按住 Shift";
    render();
  });

  if (devModeBtn && controlDock) {
    devModeBtn.addEventListener("click", () => {
      devMode = !devMode;
      devModeBtn.textContent = devMode ? "🛠 开发模式: 开" : "🛠 开发模式: 关";
      controlDock.classList.toggle("hidden", !devMode);
      document.body.classList.toggle("dev-mode", devMode);
    });
  }

  if (endingReturnMapBtn) {
    endingReturnMapBtn.addEventListener("click", () => {
      hideEndingInSidebar();
    });
  }
  if (endingRewindForkBtn) {
    endingRewindForkBtn.addEventListener("click", () => {
      if (!currentManifest || !currentManifest.dag || !dagState) return;
      const nodes = currentManifest.dag.nodes || {};
      for (let i = dagState.history.length - 2; i >= 0; i--) {
        const nid = dagState.history[i];
        if (nodes[nid] && Array.isArray(nodes[nid].choices) && nodes[nid].choices.length > 0) {
          startReverseRewind({ type: "dag", nodeId: nid });
          return;
        }
      }
    });
  }
  if (endingRestartBtn) {
    endingRestartBtn.addEventListener("click", () => {
      resetBtn.click();
    });
  }

  window.addEventListener("keydown", (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (e.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
      e.preventDefault();
      playBtn.click();
      return;
    }
    if (e.key === "Shift") {
      if (!shiftLens && !rightMouseLens && !magicLensMode) {
        lockMagicLensPreview(lastPointerUV[0], lastPointerUV[1]);
      }
      shiftLens = true;
      render();
    }
    if (!currentManifest || !currentManifest.dag || !dagState) return;
    const node = currentManifest.dag.nodes[dagState.currentNodeId];
    if (!node || !Array.isArray(node.choices)) return;
    if (dagOverlay.classList.contains("hidden") && (!interactCanvas || interactCanvas.classList.contains("hidden"))) return;
    const idx = parseInt(e.key, 10) - 1;
    if (idx >= 0 && idx < node.choices.length && isChoiceUnlocked(node.choices[idx])) {
      chooseDagBranch(node.choices[idx].next);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "Shift") {
      shiftLens = false;
      if (!rightMouseLens && !magicLensMode) clearMagicLensPreview();
      render();
    }
  });

  if (dagOverlay) {
    dagOverlay.addEventListener("contextmenu", (e) => e.preventDefault());
    dagOverlay.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
      const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
      lastPointerUV = [u, v];
      pointerActive = true;
      rightMouseLens = Boolean(e.buttons & 2) && canUseMagicLens();
    });
    dagOverlay.addEventListener("pointerdown", (e) => {
      if (e.button === 2) {
        if (!canUseMagicLens()) return;
        const rect = canvas.getBoundingClientRect();
        const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
        const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
        lastPointerUV = [u, v];
        if (!rightMouseLens && !magicLensMode && !shiftLens) {
          lockMagicLensPreview(u, v);
        }
        rightMouseLens = true;
        pointerActive = true;
        if (monumentKit) monumentKit.playWaterShimmer();
        render();
      }
    });
    dagOverlay.addEventListener("pointerup", (e) => {
      if (e.button === 2) {
        rightMouseLens = false;
        if (!magicLensMode && !shiftLens) clearMagicLensPreview();
        render();
      }
    });
  }

  if (interactCanvas) {
    interactCanvas.addEventListener("pointermove", (e) => {
      const rect = interactCanvas.getBoundingClientRect();
      const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
      const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
      lastPointerUV = [u, v];
      pointerActive = true;
      rightMouseLens = Boolean(e.buttons & 2) && canUseMagicLens();
    });
    interactCanvas.addEventListener("pointerdown", (e) => {
      if (e.button === 2) {
        if (!canUseMagicLens()) return;
        const rect = interactCanvas.getBoundingClientRect();
        const u = (e.clientX - rect.left) / Math.max(rect.width, 1);
        const v = (e.clientY - rect.top) / Math.max(rect.height, 1);
        lastPointerUV = [u, v];
        if (!rightMouseLens && !magicLensMode && !shiftLens) {
          lockMagicLensPreview(u, v);
        }
        rightMouseLens = true;
        render();
      }
    });
    interactCanvas.addEventListener("pointerup", (e) => {
      if (e.button === 2) {
        rightMouseLens = false;
        if (!magicLensMode && !shiftLens) clearMagicLensPreview();
        render();
      }
    });
  }

  parallaxBtn.addEventListener("click", () => {
    parallaxEnabled = !parallaxEnabled;
    parallaxBtn.textContent = parallaxEnabled ? "✨ 2.5D 定格展演: 开" : "✨ 2.5D 定格展演: 关";
    parallaxBtn.classList.toggle("primary", parallaxEnabled);
    parallaxBtn.classList.toggle("secondary", !parallaxEnabled);
    if (!parallaxEnabled) {
      curParallax = [0.0, 0.0];
      targetParallax = [0.0, 0.0];
      pomWeightCur = 0.0;
      pomPointerActive = false;
      dwellHeldForPointer = false;
    }
    render();
  });

  if (depthLightBtn) {
    depthLightBtn.addEventListener("click", () => {
      depthLightEnabled = !depthLightEnabled;
      depthLightBtn.textContent = depthLightEnabled ? "✨ 2.5D 光影: 开" : "✨ 2.5D 光影: 关";
      render();
    });
  }

  if (gallerySettingsBtn && galleryPopover) {
    gallerySettingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      galleryPopover.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      if (!galleryPopover.classList.contains("hidden") && !galleryPopover.contains(e.target) && e.target !== gallerySettingsBtn) {
        galleryPopover.classList.add("hidden");
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") galleryPopover.classList.add("hidden");
    });
  }

  viewModeSelect.addEventListener("change", () => {
    const mode = viewModeSelect.value;
    compareOpen = mode === "compare";
    depthPreviewEnabled = mode === "depth";
    xrayEnabled = mode === "xray";
    if (canvasGrid) canvasGrid.classList.toggle("compare-mode", compareOpen);
    referenceCard.classList.toggle("hidden", !compareOpen);
    xrayPanel.classList.toggle("hidden", !xrayEnabled);
    render();
  });

  // Controls
  timelineSlider.addEventListener("input", (e) => {
    if (!currentManifest) return;
    playing = false;
    rewindState = null;
    playBtn.textContent = "▶ 自动穿行";
    const minT = (currentManifest.dag && dagState && currentManifest.dag.nodes[dagState.currentNodeId])
      ? (currentManifest.dag.nodes[dagState.currentNodeId].segment || 0)
      : 0;
    const maxAllowed = getMaxManualT();
    timelineT = Math.max(minT, Math.min(maxAllowed, parseFloat(e.target.value)));
    if (!currentManifest.dag) syncStateAfterSeek(timelineT);
    render();
  });

  speedSlider.addEventListener("input", (e) => {
    speed = parseFloat(e.target.value);
    speedValue.textContent = `${speed.toFixed(2)}x`;
  });

  playBtn.addEventListener("click", () => {
    rewindState = null;
    autoEndingHold = false;
    playing = !playing;
    if (playing && waitingForInteract) {
      completedInteractSegs.add(waitingForInteract.segIdx);
      waitingForInteract = null;
    }
    playBtn.textContent = playing ? "⏸ 暂停" : "▶ 自动穿行";
  });

  resetBtn.addEventListener("click", () => {
    playing = false;
    rewindState = null;
    dwellRemaining = 0;
    dwellTotal = 0;
    dwellHeldForPointer = false;
    autoEndingHold = false;
    pendingSnapComplete = false;
    pendingDagAdvanceNodeId = null;
    lastDwellSeg = -1;
    lastEndDwellSeg = -1;
    waitingForInteract = null;
    completedInteractSegs.clear();
    maxReachedSeg = 0;
    updateDwellBar();
    hideEndingInSidebar();
    playBtn.textContent = "▶ 自动穿行";
    if (currentManifest && currentManifest.dag && currentManifest.dag.nodes) {
      dagState = {
        currentNodeId: currentManifest.dag.start,
        history: [currentManifest.dag.start],
        promptShownForNode: null,
        discoveredClues: new Map(),
      };
      const startNode = currentManifest.dag.nodes[currentManifest.dag.start];
      timelineT = startNode && typeof startNode.segment === "number" ? startNode.segment : 0;
      grantNodeClue(startNode);
      updateClueTray();
      hideDagOverlay();
    } else {
      timelineT = 0;
    }
    if (startOverlay) startOverlay.classList.add("hidden");
    playing = true;
    playBtn.textContent = "⏸ 暂停";
    render();
  });

  directorBtn.addEventListener("click", () => {
    directorDrawer.classList.toggle("hidden");
  });

  apiProviderSelect.addEventListener("change", () => {
    const p = PROVIDER_PRESETS[apiProviderSelect.value];
    if (p && p.baseUrl) {
      apiBaseUrl.value = p.baseUrl;
      apiModel.value = p.model;
    }
    saveApiPrefs();
  });
  [apiBaseUrl, apiModel, apiKeyInput].forEach((el) => el.addEventListener("input", saveApiPrefs));

  testApiBtn.addEventListener("click", async () => {
    if (!apiBackendAvailable && !standaloneMode) {
      apiStatusText.textContent = "请先用 serve_web.py 启动";
      apiStatusText.className = "api-status err";
      return;
    }
    apiStatusText.textContent = "测试中...";
    apiStatusText.className = "api-status";
    try {
      if (apiBackendAvailable) {
        const resp = await fetch("/api/test_key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(getApiPayload()),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        apiStatusText.textContent = `连接成功 (${data.model}, ${data.latency_ms}ms)`;
        apiStatusText.className = "api-status ok";
      } else {
        const t0 = performance.now();
        await callDirectLLM([{ role: "user", content: "Reply OK" }], 8);
        const ms = Math.round(performance.now() - t0);
        apiStatusText.textContent = `连接成功 (${apiModel.value || "model"}, ${ms}ms)`;
        apiStatusText.className = "api-status ok";
      }
    } catch (err) {
      apiStatusText.textContent = `失败: ${err.message}`;
      apiStatusText.className = "api-status err";
    }
  });

  if (stylePresetSelect && skipPaletteChk) {
    stylePresetSelect.addEventListener("change", () => {
      const sp = stylePresetSelect.value;
      skipPaletteChk.checked = sp === "monument_valley" || sp === "ukiyo_e_woodblock";
    });
  }

  if (coreModeSelect && stageCountSelect) {
    coreModeSelect.addEventListener("change", () => {
      if (coreModeSelect.value === "k3" && stageCountSelect.value === "auto") {
        stageCountSelect.value = "5";
      }
    });
  }

  if (bibleBtn) {
    bibleBtn.addEventListener("click", async () => {
      const cleanText = (storyInput.value || "").trim();
      if (!cleanText) {
        setDirectorStatus("请先输入一段故事描述。", true);
        return;
      }
      if (!apiBackendAvailable) {
        setDirectorStatus("请使用 python DreamWarp/scripts/serve_web.py 启动以单独生成故事圣经。", true);
        return;
      }
      bibleBtn.disabled = true;
      bibleBtn.textContent = "⏳ 生成圣经...";
      try {
        const resp = await fetch("/api/choreograph_bible", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            story: cleanText,
            ...collectDirectorOptions(),
            ...getApiPayload(),
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        activeStoryBible = data.story_bible;
        activeDirectorTrace = { pass1: data.trace, options: collectDirectorOptions() };
        renderEditableStoryboard(activeChoreography, activeDirectorTrace, activeDirectorAudit, activeStoryBible);
        setDirectorStatus("Pass 1 故事圣经已生成！可直接修改主角、画风圣经或信物，再点「② 按此圣经生成/重排分镜」。");
      } catch (err) {
        setDirectorStatus(`圣经生成失败：${err.message}`, true);
      } finally {
        bibleBtn.disabled = false;
        bibleBtn.textContent = "① 仅生成故事圣经";
      }
    });
  }

  if (loadCurrentSbBtn) {
    loadCurrentSbBtn.addEventListener("click", async () => {
      const mPath = presetSelect.value || "";
      const m = mPath.match(/stories\/([^/]+)\/manifest\.json/);
      if (!m) {
        setDirectorStatus("当前加载的作品不是 stories/<id>/manifest.json 格式，无法读取 storyboard.json。", true);
        return;
      }
      if (!apiBackendAvailable) {
        setDirectorStatus("请使用 python DreamWarp/scripts/serve_web.py 启动以从服务器读取现有剧本。", true);
        return;
      }
      try {
        const resp = await fetch(`/api/storyboard/${encodeURIComponent(m[1])}`);
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        if (data.storyboard.story_input) storyInput.value = data.storyboard.story_input;
        renderEditableStoryboard(data.storyboard, null, data.audit, data.storyboard.story_bible || null);
        setDirectorStatus(`已载入《${data.storyboard.title || m[1]}》完整剧本（含提示词、算子参数与分叉），可直接查看或修改！`);
      } catch (err) {
        setDirectorStatus(`载入剧本失败：${err.message}`, true);
      }
    });
  }

  if (validateSbBtn) {
    validateSbBtn.addEventListener("click", async () => {
      if (!activeChoreography) {
        setDirectorStatus("当前工作台还没有可校验的剧本。", true);
        return;
      }
      if (!apiBackendAvailable) {
        setDirectorStatus("离线模式跳过后端校验。", false);
        return;
      }
      try {
        const resp = await fetch("/api/validate_storyboard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storyboard: activeChoreography }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
        activeDirectorAudit = data.audit;
        renderEditableStoryboard(activeChoreography, activeDirectorTrace, activeDirectorAudit, activeStoryBible);
        if (data.audit.valid) {
          setDirectorStatus(`✅ 剧本校验通过（${data.audit.stage_count} 幕 · ${data.audit.branch_count} 分支），可在「🔎 LLM 过程与质量审计」查看详细指标。`);
        } else {
          setDirectorStatus(`❌ 校验发现问题：${data.audit.error}`, true);
        }
      } catch (err) {
        setDirectorStatus(`校验失败：${err.message}`, true);
      }
    });
  }

  choreographBtn.addEventListener("click", () => {
    choreographStory(storyInput.value, activeStoryBible);
  });

  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      storyInput.value = btn.dataset.story || "";
      choreographStory(storyInput.value);
    });
  });

  compileStoryBtn.addEventListener("click", async () => {
    if (!apiBackendAvailable && standaloneMode) {
      setDirectorStatus("当前为离线单文件展示包，无法直连校园 GPU 集群出片。可先点击「⬇ 导出 JSON」保存分镜剧本，在配置好集群环境的电脑上编译。", false);
      return;
    }
    if (!apiBackendAvailable) {
      setDirectorStatus("请改用 python DreamWarp/scripts/serve_web.py 启动以提交集群任务。", true);
      return;
    }
    if (!activeChoreography) {
      await choreographStory(storyInput.value);
      if (!activeChoreography) return;
    }
    compileStoryBtn.disabled = true;
    compileStoryBtn.textContent = "⏳ 提交中...";
    try {
      const seedsVal = seedCountSelect ? Number(seedCountSelect.value) : 6;
      const resp = await fetch("/api/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storyboard: activeChoreography, seeds: seedsVal }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);

      const jobId = data.job_id;
      const sid = data.story_id;
      setDirectorStatus(`已提交 Slurm GPU 任务 ${jobId}（故事 ID: ${sid}），每 15 秒自动刷新进度，完成后将自动拉回并播放...`);

      if (compilePollTimer) clearInterval(compilePollTimer);
      compilePollTimer = setInterval(async () => {
        try {
          const jr = await fetch(`/api/job/${jobId}?story_id=${encodeURIComponent(sid)}`);
          const jd = await jr.json();
          if (!jd.ok) return;
          setDirectorStatus(`Slurm 任务 ${jobId} 状态：${jd.state}（故事 ID: ${sid}）`);
          if (jd.state === "COMPLETED" && jd.pulled) {
            clearInterval(compilePollTimer);
            compilePollTimer = null;
            compileStoryBtn.disabled = false;
            compileStoryBtn.textContent = "🚀 提交集群 GPU 生成";
            setDirectorStatus(`生成完成并已加载《${activeChoreography.title}》！`);
            await refreshIndexAndSelect(jd.manifest);
          } else if (["FAILED", "CANCELLED", "TIMEOUT", "OUT_OF_MEMORY"].includes(jd.state)) {
            clearInterval(compilePollTimer);
            compilePollTimer = null;
            compileStoryBtn.disabled = false;
            compileStoryBtn.textContent = "🚀 提交集群 GPU 生成";
            setDirectorStatus(`Slurm 任务 ${jobId} 异常结束：${jd.state}`, true);
          }
        } catch (_) {}
      }, 15000);
    } catch (err) {
      compileStoryBtn.disabled = false;
      compileStoryBtn.textContent = "🚀 提交集群 GPU 生成";
      setDirectorStatus(`提交失败：${err.message}`, true);
    }
  });

  downloadSbBtn.addEventListener("click", () => {
    if (!activeChoreography) {
      setDirectorStatus("请先点击「AI 智能分镜」生成剧本。", true);
      return;
    }
    const blob = new Blob([JSON.stringify(activeChoreography, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `storyboard_${activeChoreography.id}.json`;
    a.click();
  });

  presetSelect.addEventListener("change", (e) => {
    selectManifest(e.target.value).catch(console.error);
  });

  // 浅色 / 深色模式切换（持久化于 localStorage，天空、萤火虫与剧情星图同步换色）
  const COLOR_MODE_KEY = "dreamwarp_color_mode";
  function isLightColorMode() {
    return document.body.getAttribute("data-theme") === "ivory-atelier";
  }
  function applyColorMode(light, persist) {
    document.body.setAttribute("data-theme", light ? "ivory-atelier" : "obsidian-louvre");
    if (playerSkyCtrl) playerSkyCtrl.syncThemeColors();
    const btn = document.getElementById("colorModeToggle");
    if (btn) {
      btn.textContent = light ? "🌙 深色" : "☀️ 浅色";
      btn.setAttribute("aria-pressed", light ? "true" : "false");
      btn.title = light ? "切换为深色模式" : "切换为浅色模式";
    }
    if (persist) {
      try { localStorage.setItem(COLOR_MODE_KEY, light ? "light" : "dark"); } catch (_) {}
    }
    try {
      lastMapRenderKey = null;
      refreshStoryMapUI();
      if (storyMap && storyMap.isOpen && typeof storyMap._rerenderModal === "function") storyMap._rerenderModal();
    } catch (_) {}
  }
  // 兼容旧调用：启动时读取已保存的偏好（早期内联脚本已先设置 body data-theme）
  function applyPlayerTheme() {
    applyColorMode(isLightColorMode(), false);
  }

  async function init() {
    loadApiPrefs();
    await detectBackendApi();
    const qs = new URLSearchParams(window.location.search || "");
    ensurePlayerSky();
    applyPlayerTheme();
    const colorModeBtn = document.getElementById("colorModeToggle");
    if (colorModeBtn) colorModeBtn.addEventListener("click", () => applyColorMode(!isLightColorMode(), true));
    const storyParam = qs.get("story");
    let demoParam = qs.get("demo");
    if (!demoParam && storyParam) {
      const slug = storyParam.replace(/^story_/, "");
      demoParam = `stories/${slug}/manifest.json`;
    }
    try {
      await refreshIndexAndSelect(demoParam || null);
    } catch (err) {
      console.error("DREAMWARP_INIT_ERR:", err && (err.stack || err));
      await selectManifest("stage0_test/manifest.json");
    }
    if (qs.get("open") === "director" && directorDrawer) {
      directorDrawer.classList.remove("hidden");
    }
    if (qs.get("mode") === "auto") {
      interactiveMode = false;
      playModeBtn.textContent = "🎬 自动影院";
      playModeBtn.classList.remove("primary");
      playModeBtn.classList.add("secondary");
      render();
    }
    if (qs.get("lens") === "1") {
      magicLensMode = true;
      magicLensBtn.textContent = "🔦 魔镜透视: 锁定开";
    }
    if (qs.get("map") === "1" && storyMap) {
      storyMap.open(currentManifest, buildNavState());
    }
    if (qs.has("t") && currentManifest) {
      const tReq = parseFloat(qs.get("t"));
      if (!Number.isNaN(tReq)) {
        timelineT = Math.max(0, Math.min(currentManifest.segments.length, tReq));
        syncStateAfterSeek(timelineT);
        render();
      }
    }
    scheduleAnimation(animate);
  }

  init();
})();
