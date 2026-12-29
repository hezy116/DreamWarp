/* Interactive Story Constellation Map & Clue Codex.
 * Vertical star-chart: borderless, vertically scrollable, large glowing star nodes with
 * readable labels, luminous past trails, stardust future paths, collapsible straight chains. */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const OP_STRIP_RE = /\s*\((?:zoom_in|zoom_out|rotate180|rotate90|flip_v|luma_invert|color_invert|quad_swap|jigsaw|hybrid|inner_circle|concentric_rings|roll_x_half|rgb_cycle|transpose|transition|dual_portal_in|dual_portal_out)\)\s*$/i;

  const PALETTES = {
    current: {
      ring: "#f7d98f",
      halo: "253, 224, 130",
      haloOp: 0.6,
      core1: "#6a4d18",
      core2: "#2b1f08",
      inner: "#7d5c22",
      text: "#fff6da",
      sub: "#ecd6a2",
      tag: "#f7d98f",
      ray: "#ffe6a3",
    },
    past: {
      ring: "#5fc8fb",
      halo: "56, 189, 248",
      haloOp: 0.48,
      core1: "#17486b",
      core2: "#0a2236",
      inner: "#1c5a81",
      text: "#eef9ff",
      sub: "#9fd0ee",
      tag: "#7dd3fc",
      ray: "#9adcff",
    },
    pastEnding: {
      ring: "#4fe0aa",
      halo: "52, 211, 153",
      haloOp: 0.48,
      core1: "#125442",
      core2: "#072a22",
      inner: "#176750",
      text: "#effff8",
      sub: "#9fe6cc",
      tag: "#6ee7b7",
      ray: "#8df0c8",
    },
    locked: {
      ring: "#8b9ab3",
      halo: "148, 163, 184",
      haloOp: 0.16,
      core1: "#1b2231",
      core2: "#0f131e",
      inner: "#232b3d",
      text: "#b3c0d4",
      sub: "#8090a7",
      tag: "#8b9ab3",
      ray: "#8b9ab3",
    },
  };

  const STAR_COLORS = ["#f4dfb4", "#cfe8ff", "#d9c8ff", "#ffffff", "#a5e8ff"];
  const STAR_COLORS_LIGHT = ["#9a6a1e", "#155e85", "#5b4a9a", "#4a4238", "#0b6fa0"];

  /* 浅色模式：节点改用浅色星芯 + 深色环/深色文字，保证在象牙纸背景上的对比度 */
  const LIGHT_PALETTES = {
    current: {
      ring: "#8a5410", halo: "190, 130, 45", haloOp: 0.30,
      core1: "#f2d18c", core2: "#c99440", inner: "#e3bb6b",
      text: "#2a1a06", sub: "#5f3d12", tag: "#7a4310", ray: "#b67c1c",
    },
    past: {
      ring: "#0b5a86", halo: "11, 90, 134", haloOp: 0.24,
      core1: "#cfe8f5", core2: "#93c0d8", inner: "#b1d6e6",
      text: "#082235", sub: "#12475f", tag: "#0b5a86", ray: "#2b86ad",
    },
    pastEnding: {
      ring: "#0f6b4e", halo: "15, 107, 78", haloOp: 0.24,
      core1: "#c8ebd9", core2: "#8fccb0", inner: "#a9dcc3",
      text: "#07291d", sub: "#0f513c", tag: "#0f6b4e", ray: "#2c9a73",
    },
    locked: {
      ring: "#5f6673", halo: "95, 102, 115", haloOp: 0.14,
      core1: "#e6e2da", core2: "#cbc5ba", inner: "#d7d2c8",
      text: "#434b57", sub: "#625b52", tag: "#5f6673", ray: "#7d8490",
    },
  };

  function getActivePalettes() {
    const light = typeof document !== "undefined" && document.body && document.body.getAttribute("data-theme") === "ivory-atelier";
    return light ? LIGHT_PALETTES : PALETTES;
  }

  function cleanNodeLabel(rawTitle, fallbackIdx) {
    let s = String(rawTitle || "")
      .replace(OP_STRIP_RE, "")
      .replace(/^\d+\.\s*/, "")
      .replace(/^(?:S|P\d+_S|A|B|C)\d+\s*[·.\-]\s*/i, "")
      .trim();
    if (s.includes("→")) {
      const parts = s.split("→").map((p) => p.trim()).filter(Boolean);
      s = parts[parts.length - 1] || s;
    }
    if (!s) s = `第 ${fallbackIdx + 1} 幕`;
    return s;
  }

  /* Split "结局 IV · 枯萎玫瑰与新生花蕾" or "结局 B · 沙漠星井…" into { tag, main }. */
  function splitEndingTitle(rawTitle) {
    const s = String(rawTitle || "").trim();
    const m = s.match(/^(隐藏真结局|隐藏结局|真结局|结局\s*[IVXLC0-9A-Za-z]+)\s*[·:：\-—]\s*(.+)$/);
    if (m) return { tag: m[1].replace(/\s+/g, " "), main: m[2].trim() };
    return { tag: "", main: s };
  }

  function charWidthFactor(ch) {
    if (/\s/.test(ch)) return 0.32;
    if (/[·—…]/.test(ch)) return 1.0;
    const cp = ch.codePointAt(0);
    if (cp > 0x2e7f) return 1.02;
    if (/[A-Z]/.test(ch)) return 0.68;
    if (/[ilI1.,:;'|!]/.test(ch)) return 0.34;
    return 0.58;
  }

  function estimateTextWidth(str, fs) {
    let w = 0;
    for (const ch of String(str)) w += charWidthFactor(ch) * fs;
    return w;
  }

  function fitText(str, maxPx, fs) {
    const s = String(str);
    if (estimateTextWidth(s, fs) <= maxPx) return s;
    const ellW = estimateTextWidth("…", fs);
    let out = "";
    let w = 0;
    for (const ch of s) {
      const cw = charWidthFactor(ch) * fs;
      if (w + cw + ellW > maxPx) break;
      out += ch;
      w += cw;
    }
    out = out.trim();
    return `${out || s.slice(0, 1)}…`;
  }

  function wrapTextLines(str, maxPx, fs, maxLines = 2) {
    const s = String(str || "").trim();
    if (!s) return [""];
    if (maxLines <= 1) return [fitText(s, maxPx, fs)];
    const lines = [];
    let rest = s;
    while (rest.length > 0 && lines.length < maxLines) {
      if (lines.length === maxLines - 1) {
        lines.push(fitText(rest, maxPx, fs));
        break;
      }
      let w = 0;
      let cut = 0;
      for (const ch of rest) {
        const cw = charWidthFactor(ch) * fs;
        if (w + cw > maxPx) break;
        w += cw;
        cut += ch.length;
      }
      if (cut <= 0) cut = rest.codePointAt(0) > 0xffff ? 2 : 1;
      if (cut >= rest.length) {
        lines.push(rest);
        rest = "";
        break;
      }
      let breakAt = cut;
      for (let i = cut - 1; i >= Math.floor(cut * 0.55); i--) {
        if (/[\s·，、,/|—:：]/.test(rest[i])) {
          breakAt = i + 1;
          break;
        }
      }
      const head = rest.slice(0, breakAt).trim();
      if (head) lines.push(head);
      rest = rest.slice(breakAt).trim();
    }
    return lines.length ? lines : [""];
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function fmt(n) {
    return (Math.round(n * 10) / 10).toString();
  }

  class DreamStoryMap {
    constructor(modalEl, onJumpNode) {
      this.modalEl = modalEl;
      this.onJumpNode = onJumpNode || (() => {});
      this.isOpen = false;
      this.expandedChains = new Set();
      this._uid = 0;
      this._lastManifestId = null;
      this._lastContainer = null;
      this._lastManifest = null;
      this._lastNavState = null;
      this._lastInlineActiveKey = null;
      this._modalManifest = null;
      this._modalNavState = null;
      this._modalScrollEl = null;
      this._justOpenedModal = false;
      this._pendingFocus = null;
    }

    open(manifest, navState) {
      this.isOpen = true;
      this._justOpenedModal = true;
      this._pendingFocus = null;
      if (this.modalEl) this.modalEl.classList.remove("hidden");
      this.render(manifest, navState);
    }

    close() {
      this.isOpen = false;
      if (this.modalEl) this.modalEl.classList.add("hidden");
    }

    toggle(manifest, navState) {
      if (this.isOpen) this.close();
      else this.open(manifest, navState);
    }

    _rerenderForMode(mode) {
      if (mode === "modal") this._rerenderModal();
      else this._rerenderInline();
    }

    _rerenderInline() {
      if (this._lastContainer && this._lastManifest) {
        this.renderInline(this._lastContainer, this._lastManifest, this._lastNavState);
      }
    }

    _rerenderModal() {
      if (this._modalManifest) {
        this._justOpenedModal = false;
        this.render(this._modalManifest, this._modalNavState);
      }
    }

    _buildDagTopology(dag) {
      const nodes = dag.nodes || {};
      const startId = dag.start;
      const layers = [];
      const depthMap = new Map();
      const inDeg = new Map();
      const outDeg = new Map();
      const parents = new Map();
      const queue = [{ id: startId, d: 0 }];
      const seen = new Set([startId]);

      while (queue.length > 0) {
        const { id, d } = queue.shift();
        depthMap.set(id, d);
        if (!layers[d]) layers[d] = [];
        layers[d].push(id);
        const nd = nodes[id];
        if (!nd) continue;
        const outs = [];
        if (nd.next) outs.push(nd.next);
        if (Array.isArray(nd.choices)) {
          nd.choices.forEach((c) => c.next && outs.push(c.next));
        }
        outDeg.set(id, outs.length);
        for (const nxt of outs) {
          if (!nodes[nxt]) continue;
          inDeg.set(nxt, (inDeg.get(nxt) || 0) + 1);
          if (!parents.has(nxt)) parents.set(nxt, []);
          parents.get(nxt).push(id);
          if (!seen.has(nxt)) {
            seen.add(nxt);
            queue.push({ id: nxt, d: d + 1 });
          }
        }
      }
      return { nodes, startId, layers, depthMap, inDeg, outDeg, parents };
    }

    _buildCollapsedDagView(dag) {
      const { nodes, startId, layers, inDeg, outDeg } = this._buildDagTopology(dag);
      const isAnchor = (nid) => {
        const nd = nodes[nid];
        if (!nd) return true;
        if (nid === startId) return true;
        if ((outDeg.get(nid) || 0) !== 1) return true;
        if ((inDeg.get(nid) || 0) > 1) return true;
        if (nd.grants_clue || nd.ending) return true;
        return false;
      };

      const chainMetaByHead = new Map();
      const hiddenMemberToHead = new Map();
      const visitedChainHeads = new Set();

      for (const layer of layers) {
        for (const nid of layer) {
          if (visitedChainHeads.has(nid) || hiddenMemberToHead.has(nid) || isAnchor(nid)) continue;
          const run = [nid];
          let cur = nodes[nid] && nodes[nid].next;
          while (cur && nodes[cur] && !isAnchor(cur) && !visitedChainHeads.has(cur) && !hiddenMemberToHead.has(cur)) {
            run.push(cur);
            cur = nodes[cur].next;
          }
          if (run.length >= 2) {
            const chainId = `dag_${run[0]}`;
            visitedChainHeads.add(run[0]);
            const tailNext = (nodes[run[run.length - 1]] && nodes[run[run.length - 1]].next) || null;
            chainMetaByHead.set(run[0], { chainId, members: run, tailNext });
            for (let k = 1; k < run.length; k++) {
              hiddenMemberToHead.set(run[k], run[0]);
            }
          }
        }
      }

      const displayLayers = [];
      for (const layer of layers) {
        const row = [];
        for (const nid of layer) {
          const headId = hiddenMemberToHead.get(nid);
          if (headId) {
            const meta = chainMetaByHead.get(headId);
            if (meta && this.expandedChains.has(meta.chainId)) {
              row.push({ type: "node", id: nid });
            }
          } else if (chainMetaByHead.has(nid)) {
            const meta = chainMetaByHead.get(nid);
            if (this.expandedChains.has(meta.chainId)) {
              row.push({ type: "node", id: nid, collapseChainId: meta.chainId });
            } else {
              row.push({ type: "chain", id: meta.chainId, meta });
            }
          } else {
            row.push({ type: "node", id: nid });
          }
        }
        if (row.length > 0) displayLayers.push(row);
      }
      return { nodes, displayLayers, chainMetaByHead, hiddenMemberToHead };
    }

    _layoutCfg(mode, W) {
      const big = mode === "modal" && W >= 620;
      if (big) {
        return {
          mode,
          big: true,
          fsMain: 19,
          fsTag: 13.5,
          fsSub: 14,
          fsCol: [19, 17.5, 16.5, 15.5],
          railX: 92,
          labelGap: 28,
          belowGap: 18,
          labelPad: 26,
          rowSingle: 114,
          rowCol: [0, 114, 176, 188, 180],
          r: { current: 32, past: 28, locked: 24, ending: 31 },
          multiR: { 2: 0.94, 3: 0.86, 4: 0.78 },
          topPad: 68,
          bottomPad: 88,
          collapseW: 76,
          collapseH: 28,
          collapseFs: 13,
        };
      }
      return {
        mode,
        big: false,
        fsMain: 16.5,
        fsTag: 12.5,
        fsSub: 12.5,
        fsCol: [16.5, 15, 14.5, 13.5],
        railX: 52,
        labelGap: 18,
        belowGap: 14,
        labelPad: 12,
        rowSingle: 92,
        rowCol: [0, 92, 142, 156, 148],
        r: { current: 25, past: 22, locked: 19, ending: 24 },
        multiR: { 2: 0.94, 3: 0.9, 4: 0.8 },
        topPad: 42,
        bottomPad: 58,
        collapseW: 60,
        collapseH: 24,
        collapseFs: 11.5,
      };
    }

    _radius(cfg, state, kind, n) {
      let r;
      if (state === "current") r = cfg.r.current;
      else if (state === "past") r = cfg.r.past + (kind === "ending" ? 1.5 : 0);
      else r = cfg.r.locked + (kind === "ending" ? 2 : 0);
      if (n > 1) r *= cfg.multiR[Math.min(n, 4)] || 0.74;
      return Math.round(r * 10) / 10;
    }

    _multiColumns(n, W) {
      if (n === 2) return [W * 0.25, W * 0.75];
      if (n === 3) return [W * 0.17, W * 0.5, W * 0.83];
      const m = W * 0.12;
      return Array.from({ length: n }, (_, i) => m + (i * (W - 2 * m)) / (n - 1));
    }

    _belowMaxPx(xs, x, W) {
      const gap = xs.length > 1 ? xs[1] - xs[0] : W;
      const edge = 2 * Math.min(x, W - x) - 8;
      return Math.max(76, Math.min(gap - 10, edge));
    }

    _edgeStyle(nd, nid, nextId, historyIdxMap, clues, reqClue) {
      const i1 = historyIdxMap.get(nid);
      const i2 = historyIdxMap.get(nextId);
      const isPastEdge = i1 !== undefined && i2 !== undefined && Math.abs(i2 - i1) === 1;
      if (isPastEdge) return "past";
      if (reqClue && !clues.has(reqClue)) return "clue";
      return "future";
    }

    _drawEdgePath(group, uid, d, style) {
      if (style === "past") {
        group.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: `url(#${uid}-edge-past)`,
          "stroke-width": 10,
          "stroke-linecap": "round",
          opacity: 0.16,
        }));
        group.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: `url(#${uid}-edge-past)`,
          "stroke-width": 2.8,
          "stroke-linecap": "round",
        }));
      } else if (style === "clue") {
        group.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: `url(#${uid}-edge-clue)`,
          "stroke-width": 2.6,
          "stroke-dasharray": "1.5 8",
          "stroke-linecap": "round",
          opacity: 0.9,
        }));
      } else {
        group.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: `url(#${uid}-edge-future)`,
          "stroke-width": 2.6,
          "stroke-dasharray": "0.1 8",
          "stroke-linecap": "round",
          opacity: 0.75,
        }));
      }
    }

    _drawStar(svg, uid, cfg, spec) {
      const {
        cx, cy, r, state, kind, badgeText, countTag, isCurrent,
        tag, lines, sub, labelSide, fs, tip, onClick,
      } = spec;
      const lightTheme = getActivePalettes() === LIGHT_PALETTES;
      const pal = getActivePalettes()[state] || PALETTES[state];
      const g = svgEl("g", {
        class: `map-node map-node-${state}${kind === "choice" ? " map-node-choice" : ""}${kind === "ending" ? " map-node-ending" : ""}${kind === "chain" ? " map-chain-pill" : ""}`,
      });
      if (tip) {
        const t = svgEl("title");
        t.textContent = tip;
        g.appendChild(t);
      }

      // Soft radial halo (static gradient — no SVG/CSS animation, so the map never repaints per frame).
      g.appendChild(svgEl("circle", {
        cx: fmt(cx),
        cy: fmt(cy),
        r: fmt(r + (isCurrent ? 27 : 19)),
        fill: `url(#${uid}-halo-${state})`,
        class: "map-node-halo",
      }));
      if (isCurrent || state === "past") {
        g.appendChild(svgEl("circle", {
          cx: fmt(cx),
          cy: fmt(cy),
          r: fmt(r + (isCurrent ? 10 : 6.5)),
          fill: "none",
          stroke: pal.ring,
          "stroke-opacity": isCurrent ? 0.4 : 0.2,
          "stroke-width": isCurrent ? 1.4 : 1.1,
        }));
      } else {
        g.appendChild(svgEl("circle", {
          cx: fmt(cx),
          cy: fmt(cy),
          r: fmt(r + 6.5),
          fill: "none",
          stroke: pal.ring,
          "stroke-opacity": 0.3,
          "stroke-width": 1.2,
          "stroke-dasharray": "2 6",
          "stroke-linecap": "round",
        }));
      }

      // Four-point star rays behind the disc (current = large golden sparkle, past = small glint).
      const rayLen = r + (isCurrent ? 22 : (state === "past" ? 11 : 0));
      if (rayLen > r) {
        const hw = isCurrent ? 4.4 : 2.6;
        g.appendChild(svgEl("path", {
          d: `M ${fmt(cx)} ${fmt(cy - rayLen)} L ${fmt(cx + hw)} ${fmt(cy - hw)} L ${fmt(cx + rayLen)} ${fmt(cy)} L ${fmt(cx + hw)} ${fmt(cy + hw)} L ${fmt(cx)} ${fmt(cy + rayLen)} L ${fmt(cx - hw)} ${fmt(cy + hw)} L ${fmt(cx - rayLen)} ${fmt(cy)} L ${fmt(cx - hw)} ${fmt(cy - hw)} Z`,
          fill: pal.ray,
          opacity: isCurrent ? 0.95 : 0.8,
        }));
        if (isCurrent) {
          const d = rayLen * 0.6;
          const w = 2.4;
          g.appendChild(svgEl("path", {
            d: `M ${fmt(cx)} ${fmt(cy - d)} L ${fmt(cx + w)} ${fmt(cy - w)} L ${fmt(cx + d)} ${fmt(cy)} L ${fmt(cx + w)} ${fmt(cy + w)} L ${fmt(cx)} ${fmt(cy + d)} L ${fmt(cx - w)} ${fmt(cy + w)} L ${fmt(cx - d)} ${fmt(cy)} L ${fmt(cx - w)} ${fmt(cy - w)} Z`,
            fill: pal.ray,
            opacity: 0.55,
            transform: `rotate(45 ${fmt(cx)} ${fmt(cy)})`,
          }));
        }
      }

      // Core disc
      g.appendChild(svgEl("circle", {
        cx: fmt(cx),
        cy: fmt(cy),
        r: fmt(r),
        fill: `url(#${uid}-core-${state})`,
        stroke: pal.ring,
        "stroke-width": isCurrent ? 3 : (state === "locked" ? 1.8 : 2.3),
        "stroke-dasharray": state === "locked" ? "2.5 4.5" : null,
        "stroke-linecap": state === "locked" ? "round" : null,
        class: "map-node-core",
      }));
      // Inner rim highlight
      g.appendChild(svgEl("circle", {
        cx: fmt(cx),
        cy: fmt(cy),
        r: fmt(r - 5.2),
        fill: "none",
        stroke: pal.ring,
        "stroke-opacity": state === "locked" ? 0.22 : 0.42,
        "stroke-width": 1,
      }));

      // Badge glyph / chapter number
      let badgeFs;
      if (kind === "ending") badgeFs = r * (state === "locked" ? 0.84 : 0.92);
      else if (kind === "chain") badgeFs = r * 1.0;
      else badgeFs = r * (String(badgeText).length > 1 ? 0.74 : 0.86);
      const badge = svgEl("text", {
        x: fmt(cx),
        y: fmt(cy + 0.5),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": fmt(badgeFs),
        "font-weight": 800,
        "font-family": 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Microsoft YaHei", monospace',
        fill: state === "locked" ? pal.text : pal.ring,
        class: "map-node-badge",
      });
      badge.textContent = badgeText;
      g.appendChild(badge);

      // Collapsed chain count tag (×N)
      if (countTag) {
        const tw = cfg.big ? 46 : 38;
        const th = cfg.big ? 25 : 21;
        const tx = cx + r * 0.52;
        const ty = cy - r - (cfg.big ? 19 : 15);
        g.appendChild(svgEl("rect", {
          x: fmt(tx),
          y: fmt(ty),
          width: tw,
          height: th,
          rx: th / 2,
          fill: lightTheme ? "#fffdf8" : "#0a1220",
          "fill-opacity": 0.94,
          stroke: pal.ring,
          "stroke-width": 1.2,
        }));
        const ct = svgEl("text", {
          x: fmt(tx + tw / 2),
          y: fmt(ty + th / 2 + 0.5),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": cfg.big ? 14.5 : 12.5,
          "font-weight": 700,
          "font-family": 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
          fill: pal.ring,
        });
        ct.textContent = countTag;
        g.appendChild(ct);
      }

      // Fork marker: small diamond on the top-right rim for choice nodes.
      if (kind === "choice") {
        const dx = cx + r * 0.76;
        const dy = cy - r * 0.76;
        const s = cfg.big ? 7.5 : 6.2;
        g.appendChild(svgEl("path", {
          d: `M ${fmt(dx)} ${fmt(dy - s)} L ${fmt(dx + s)} ${fmt(dy)} L ${fmt(dx)} ${fmt(dy + s)} L ${fmt(dx - s)} ${fmt(dy)} Z`,
          fill: pal.ring,
          stroke: pal.core2,
          "stroke-width": 1.6,
        }));
      }

      // Labels — composed of optional tag, main title lines and optional hint line.
      const strong = isCurrent || state === "past";
      const items = [];
      if (labelSide === "right") {
        if (tag) items.push({ text: tag, fs: cfg.fsTag, weight: 700, fill: pal.tag, gap: 4 });
        lines.forEach((ln) => items.push({ text: ln, fs, weight: strong ? 600 : 500, fill: pal.text, gap: 0 }));
        if (sub) items.push({ text: sub, fs: cfg.fsSub, weight: 400, fill: pal.sub, gap: 4 });
        const total = items.reduce((s, it, i) => s + it.fs * 1.32 + (i < items.length - 1 ? it.gap : 0), 0);
        let yCur = cy - total / 2;
        const tx = cx + r + cfg.labelGap;
        items.forEach((it, i) => {
          const lh = it.fs * 1.32;
          const t = svgEl("text", {
            x: fmt(tx),
            y: fmt(yCur + lh / 2),
            "text-anchor": "start",
            "dominant-baseline": "central",
            "font-size": fmt(it.fs),
            "font-weight": it.weight,
            fill: it.fill,
            class: "map-label",
          });
          t.textContent = it.text;
          g.appendChild(t);
          yCur += lh + (i < items.length - 1 ? it.gap : 0);
        });
      } else {
        lines.forEach((ln) => items.push({ text: ln, fs, weight: strong ? 600 : 500, fill: pal.text, gap: 0, main: true }));
        if (tag) items.push({ text: tag, fs: cfg.fsTag, weight: 700, fill: pal.tag, gap: 0 });
        if (sub) items.push({ text: sub, fs: cfg.fsSub, weight: 400, fill: pal.sub, gap: 0 });
        let yCur = cy + r + cfg.belowGap;
        const mainCount = lines.length;
        items.forEach((it, i) => {
          const lh = it.fs * 1.3;
          const t = svgEl("text", {
            x: fmt(cx),
            y: fmt(yCur + lh / 2),
            "text-anchor": "middle",
            "dominant-baseline": "central",
            "font-size": fmt(it.fs),
            "font-weight": it.weight,
            fill: it.fill,
            class: "map-label",
          });
          t.textContent = it.text;
          g.appendChild(t);
          yCur += lh + (i === mainCount - 1 && (tag || sub) ? 5 : 0);
        });
      }

      if (onClick) {
        g.style.cursor = "pointer";
        g.addEventListener("click", onClick);
      }
      svg.appendChild(g);
      return g;
    }

    _drawCollapsePill(svg, cfg, W, p) {
      const pw = cfg.collapseW;
      const ph = cfg.collapseH;
      const x = W - pw - 2;
      const y = p.y - p.r - 6 - ph;
      const g = svgEl("g", { class: "map-chain-collapse-btn", role: "button", "aria-label": "收起展开的连续章节" });
      g.appendChild(svgEl("rect", {
        x: fmt(x),
        y: fmt(y),
        width: pw,
        height: ph,
        rx: ph / 2,
        fill: "rgba(10, 20, 34, 0.72)",
        stroke: "rgba(125, 211, 252, 0.45)",
        "stroke-width": 1.2,
      }));
      const t = svgEl("text", {
        x: fmt(x + pw / 2),
        y: fmt(y + ph / 2 + 0.5),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": cfg.collapseFs,
        "font-weight": 600,
        fill: "#9adcff",
      });
      t.textContent = "⌃ 收起";
      g.appendChild(t);
      g.style.cursor = "pointer";
      g.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._pendingFocus = p.collapseChainId;
        this.expandedChains.delete(p.collapseChainId);
        this._rerenderForMode(cfg.mode);
      });
      svg.appendChild(g);
    }

    _centerOn(containerEl, el, smooth) {
      if (!containerEl || !el) return;
      const cRect = containerEl.getBoundingClientRect();
      if (cRect.height < 10) return;
      const eRect = el.getBoundingClientRect();
      const delta = (eRect.top + eRect.height / 2) - (cRect.top + cRect.height * 0.44);
      const max = Math.max(0, containerEl.scrollHeight - containerEl.clientHeight);
      const top = Math.max(0, Math.min(max, containerEl.scrollTop + delta));
      if (!smooth) {
        containerEl.scrollTop = top;
        return;
      }
      try {
        containerEl.scrollTo({ top, behavior: "smooth" });
      } catch (e) {
        containerEl.scrollTop = top;
      }
    }

    _activeKey(manifest, navState) {
      if (manifest && manifest.dag && manifest.dag.nodes && navState && navState.dagState) {
        return `dag:${navState.dagState.currentNodeId}`;
      }
      return `seg:${navState ? (navState.currentSeg || 0) : 0}`;
    }

    _buildChart(manifest, navState, W, mode) {
      const cfg = this._layoutCfg(mode, W);
      const uid = `sm${++this._uid}`;
      const isModal = mode === "modal";
      const svg = svgEl("svg", { xmlns: SVG_NS, class: "story-map-chart", "data-mode": mode });
      const focusKey = this._pendingFocus;
      const placed = [];
      const pos = new Map();
      const edgeList = [];
      let activePlaced = null;
      let focusPlaced = null;
      let H = 0;
      let total = 0;
      let lit = 0;

      const jump = (target) => {
        if (isModal) {
          this.close();
          this.onJumpNode(target);
        } else {
          this.onJumpNode(target);
        }
      };

      const allNodes = manifest.dag && manifest.dag.nodes;
      const dagState = navState && navState.dagState;

      if (allNodes && dagState) {
        const { displayLayers, chainMetaByHead, hiddenMemberToHead } = this._buildCollapsedDagView(manifest.dag);
        const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
        const historyIdxMap = new Map();
        history.forEach((nid, i) => historyIdxMap.set(nid, i));
        const curIdx = history.length - 1;
        const clues = dagState.discoveredClues || new Map();
        total = Object.keys(allNodes).length;
        lit = new Set(history).size;

        let cursorY = cfg.topPad;
        displayLayers.forEach((arr) => {
          const n = arr.length;
          const step = n === 1 ? cfg.rowSingle : cfg.rowCol[Math.min(n, 4)];
          const cy = cursorY + step / 2;
          cursorY += step;
          const xs = n === 1 ? [cfg.railX] : this._multiColumns(n, W);
          arr.forEach((item, colIdx) => {
            const x = xs[colIdx];
            if (item.type === "chain") {
              const meta = item.meta;
              const len = meta.members.length;
              const containsCurrent = meta.members.includes(dagState.currentNodeId);
              const anyVisited = meta.members.some((m) => historyIdxMap.has(m));
              const state = containsCurrent ? "current" : (anyVisited ? "past" : "locked");
              let main;
              let tag = null;
              if (containsCurrent) {
                const curNd = allNodes[dagState.currentNodeId] || {};
                main = cleanNodeLabel(curNd.title || dagState.currentNodeId, curNd.segment || 0);
                tag = "当前章节";
              } else {
                main = `${anyVisited ? "已探索" : "未解锁"} ${len} 幕`;
              }
              const r = this._radius(cfg, state, "chain", n);
              const fs = n === 1 ? cfg.fsMain : cfg.fsCol[Math.min(n, 4) - 1];
              const maxLabelPx = n === 1 ? (W - (x + r + cfg.labelGap) - cfg.labelPad) : this._belowMaxPx(xs, x, W);
              const p = {
                key: item.id, x, y: cy, n, r, fs, maxLabelPx, state,
                labelSide: n === 1 ? "right" : "below",
                kind: "chain", badgeText: "⋯", countTag: `×${len}`, isCurrent: containsCurrent,
                tag, sub: "点击展开", main,
                tip: containsCurrent ? `当前所在折叠章节（共 ${len} 幕）· 点击展开` : `折叠的连续 ${len} 幕 · 点击展开`,
                onClick: () => {
                  this._pendingFocus = meta.members[0];
                  this.expandedChains.add(meta.chainId);
                  this._rerenderForMode(mode);
                },
                collapseChainId: null,
              };
              placed.push(p);
              pos.set(item.id, p);
              if (containsCurrent) activePlaced = p;
              if (focusKey && item.id === focusKey) focusPlaced = p;
              return;
            }

            const nid = item.id;
            const nd = allNodes[nid] || {};
            const hIdx = historyIdxMap.get(nid);
            const isCurrent = dagState.currentNodeId === nid;
            const isPast = hIdx !== undefined && hIdx < curIdx;
            const isEnd = Boolean(nd.ending);
            const isChoice = Array.isArray(nd.choices) && nd.choices.length > 0;
            const clueLocked = Boolean(nd.requires_clue && !clues.has(nd.requires_clue));
            const state = isCurrent ? "current" : (isPast ? "past" : "locked");
            const rawTitle = isEnd
              ? (nd.ending_title || nd.title || "结局")
              : (nd.title || (manifest.segments[nd.segment] && manifest.segments[nd.segment].title) || nid);
            let main;
            let tag = null;
            let endTag = "";
            if (isEnd) {
              const sp = splitEndingTitle(rawTitle);
              main = cleanNodeLabel(sp.main, nd.segment || 0);
              endTag = sp.tag || "结局";
              tag = `✦ ${endTag}`;
            } else {
              main = cleanNodeLabel(rawTitle, nd.segment || 0);
            }
            if (isCurrent) tag = endTag ? `当前所在 · ${endTag}` : "当前所在";
            else if (clueLocked && !isPast) tag = tag ? `${tag} · 需线索` : "线索未解锁";
            const segIdx = typeof nd.segment === "number" ? nd.segment : 0;
            const kind = isEnd ? "ending" : (isChoice ? "choice" : "normal");
            const r = this._radius(cfg, state, kind, n);
            const fs = n === 1 ? cfg.fsMain : cfg.fsCol[Math.min(n, 4) - 1];
            const maxLabelPx = n === 1 ? (W - (x + r + cfg.labelGap) - cfg.labelPad) : this._belowMaxPx(xs, x, W);
            const tip = isCurrent
              ? `当前所在：${rawTitle}`
              : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : (clueLocked ? `线索未解锁：${rawTitle}` : `未解锁节点：${rawTitle}`));
            const p = {
              key: nid, x, y: cy, n, r, fs, maxLabelPx, state,
              labelSide: n === 1 ? "right" : "below",
              kind, badgeText: isEnd ? "★" : String(segIdx + 1), countTag: null, isCurrent,
              tag, sub: null, main, tip,
              onClick: isPast ? () => jump({ type: "dag", nodeId: nid }) : null,
              collapseChainId: item.collapseChainId || null,
            };
            placed.push(p);
            pos.set(nid, p);
            if (isCurrent) activePlaced = p;
            if (focusKey && nid === focusKey) focusPlaced = p;
          });
        });
        H = Math.max(240, cursorY + cfg.bottomPad);

        const resolvePosKey = (nid) => {
          if (pos.has(nid)) return nid;
          const headMeta = chainMetaByHead.get(nid);
          if (headMeta && !this.expandedChains.has(headMeta.chainId) && pos.has(headMeta.chainId)) {
            return headMeta.chainId;
          }
          const headId = hiddenMemberToHead.get(nid);
          if (headId) {
            const meta = chainMetaByHead.get(headId);
            if (meta && !this.expandedChains.has(meta.chainId) && pos.has(meta.chainId)) {
              return meta.chainId;
            }
          }
          return null;
        };

        const drawnEdges = new Set();
        Object.entries(allNodes).forEach(([nid, nd]) => {
          const k1 = resolvePosKey(nid);
          if (!k1) return;
          const p1 = pos.get(k1);
          const outs = [];
          if (nd.next) outs.push({ next: nd.next, req: null });
          if (Array.isArray(nd.choices)) {
            nd.choices.forEach((c) => c.next && outs.push({ next: c.next, req: c.requires_clue || null }));
          }
          outs.forEach((o) => {
            const k2 = resolvePosKey(o.next);
            if (!k2 || k1 === k2) return;
            const eKey = `${k1}->${k2}`;
            if (drawnEdges.has(eKey)) return;
            drawnEdges.add(eKey);
            const p2 = pos.get(k2);
            const style = this._edgeStyle(nd, nid, o.next, historyIdxMap, clues, o.req);
            edgeList.push({
              x1: p1.x, y1: p1.y + p1.r + 7,
              x2: p2.x, y2: p2.y - p2.r - 7,
              style,
            });
          });
        });
      } else {
        // Linear story: vertical star rail with collapsible straight ranges.
        const segs = Array.isArray(manifest.segments) ? manifest.segments : [];
        const currentSeg = navState ? Math.max(0, Math.min(segs.length - 1, navState.currentSeg || 0)) : 0;
        total = segs.length;
        lit = navState && typeof navState.maxReachedSeg === "number"
          ? Math.min(segs.length, Math.max(currentSeg, navState.maxReachedSeg) + 1)
          : currentSeg + 1;

        const rows = [];
        const pushRange = (startIdx, endIdx, chainId, isPastGroup) => {
          if (startIdx > endIdx) return;
          const count = endIdx - startIdx + 1;
          if (count >= 2 && !this.expandedChains.has(chainId)) {
            rows.push({ type: "chain", chainId, startIdx, endIdx, count, isPastGroup });
          } else {
            for (let k = startIdx; k <= endIdx; k++) {
              rows.push({
                type: "seg",
                idx: k,
                collapseChainId: (count >= 2 && k === startIdx) ? chainId : null,
              });
            }
          }
        };
        rows.push({ type: "seg", idx: 0 });
        if (currentSeg > 1) pushRange(1, currentSeg - 1, "lin_past", true);
        if (currentSeg > 0 && currentSeg < segs.length - 1) rows.push({ type: "seg", idx: currentSeg });
        if (currentSeg + 1 <= segs.length - 2) pushRange(currentSeg + 1, segs.length - 2, "lin_future", false);
        if (segs.length > 1) rows.push({ type: "seg", idx: segs.length - 1 });

        let cursorY = cfg.topPad;
        rows.forEach((row) => {
          const cy = cursorY + cfg.rowSingle / 2;
          cursorY += cfg.rowSingle;
          const x = cfg.railX;
          if (row.type === "chain") {
            const state = row.isPastGroup ? "past" : "locked";
            const r = this._radius(cfg, state, "chain", 1);
            const p = {
              key: row.chainId, x, y: cy, n: 1, r, fs: cfg.fsMain,
              maxLabelPx: W - (x + r + cfg.labelGap) - cfg.labelPad,
              state, labelSide: "right",
              kind: "chain", badgeText: "⋯", countTag: `×${row.count}`, isCurrent: false,
              tag: null, sub: "点击展开",
              main: row.isPastGroup ? `已走过 ${row.count} 幕` : `后续 ${row.count} 幕`,
              tip: `折叠的连续 ${row.count} 幕 · 点击展开`,
              onClick: () => {
                this._pendingFocus = `seg_${row.startIdx}`;
                this.expandedChains.add(row.chainId);
                this._rerenderForMode(mode);
              },
              collapseChainId: null,
              linPast: row.isPastGroup,
            };
            placed.push(p);
            pos.set(row.chainId, p);
            if (focusKey && row.chainId === focusKey) focusPlaced = p;
            return;
          }

          const i = row.idx;
          const seg = segs[i] || {};
          const isCurrent = i === currentSeg;
          const isPast = i < currentSeg;
          const state = isCurrent ? "current" : (isPast ? "past" : "locked");
          const rawTitle = seg.subtitle || seg.action_beat || seg.title || `第 ${i + 1} 幕`;
          const main = cleanNodeLabel(rawTitle, i);
          const kind = seg.choices || seg.branch ? "choice" : "normal";
          const r = this._radius(cfg, state, kind, 1);
          const p = {
            key: `seg_${i}`, x, y: cy, n: 1, r, fs: cfg.fsMain,
            maxLabelPx: W - (x + r + cfg.labelGap) - cfg.labelPad,
            state, labelSide: "right",
            kind, badgeText: String(i + 1), countTag: null, isCurrent,
            tag: isCurrent ? "当前所在" : null, sub: null, main,
            tip: isCurrent
              ? `当前所在：${rawTitle}`
              : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : `未解锁幕：${rawTitle}`),
            onClick: isPast ? () => jump({ type: "linear", segIdx: i }) : null,
            collapseChainId: row.collapseChainId || null,
            linPast: isPast,
          };
          placed.push(p);
          pos.set(p.key, p);
          if (isCurrent) activePlaced = p;
          if (focusKey && p.key === focusKey) focusPlaced = p;
        });
        H = Math.max(240, cursorY + cfg.bottomPad);

        for (let k = 0; k < placed.length - 1; k++) {
          const a = placed[k];
          const b = placed[k + 1];
          edgeList.push({
            x1: a.x, y1: a.y + a.r + 7,
            x2: b.x, y2: b.y - b.r - 7,
            style: a.linPast ? "past" : "future",
          });
        }
      }

      // ---- defs (unique ids per rendered chart so inline + modal never collide) ----
      const defs = svgEl("defs");
      const activePalettes = getActivePalettes();
      const lightTheme = activePalettes === LIGHT_PALETTES;
      Object.entries(activePalettes).forEach(([k, p]) => {
        const core = svgEl("radialGradient", { id: `${uid}-core-${k}`, cx: "40%", cy: "36%", r: "76%" });
        core.appendChild(svgEl("stop", { offset: "0%", "stop-color": p.core1 }));
        core.appendChild(svgEl("stop", { offset: "100%", "stop-color": p.core2 }));
        defs.appendChild(core);
        const halo = svgEl("radialGradient", { id: `${uid}-halo-${k}` });
        halo.appendChild(svgEl("stop", { offset: "0%", "stop-color": `rgb(${p.halo})`, "stop-opacity": p.haloOp }));
        halo.appendChild(svgEl("stop", { offset: "42%", "stop-color": `rgb(${p.halo})`, "stop-opacity": (p.haloOp * 0.42).toFixed(3) }));
        halo.appendChild(svgEl("stop", { offset: "100%", "stop-color": `rgb(${p.halo})`, "stop-opacity": 0 }));
        defs.appendChild(halo);
      });
      // Nebula blobs stay fully inside the chart width so their soft edges never get clipped
      // into a visible rectangle against the page background.
      const nebulas = [
        [0.32, 0.04, "96, 165, 250", 0.15, 0.28, 0.1],
        [0.68, 0.24, "167, 139, 250", 0.14, 0.27, 0.09],
        [0.3, 0.52, "217, 181, 120", 0.1, 0.27, 0.09],
        [0.7, 0.8, "56, 189, 248", 0.11, 0.27, 0.1],
      ];
      nebulas.forEach((nb, i) => {
        const rg = svgEl("radialGradient", { id: `${uid}-neb-${i}` });
        rg.appendChild(svgEl("stop", { offset: "0%", "stop-color": `rgb(${nb[2]})`, "stop-opacity": nb[3] }));
        rg.appendChild(svgEl("stop", { offset: "52%", "stop-color": `rgb(${nb[2]})`, "stop-opacity": (nb[3] * 0.38).toFixed(3) }));
        rg.appendChild(svgEl("stop", { offset: "100%", "stop-color": `rgb(${nb[2]})`, "stop-opacity": 0 }));
        defs.appendChild(rg);
      });
      (lightTheme
        ? [["past", "#0b6fa0", "#4a5fc0"], ["clue", "#a9741c", "#8a5a12"], ["future", "#8a8f98", "#6f7580"]]
        : [["past", "#38bdf8", "#8b9df9"], ["clue", "#f0cd8e", "#b98a4e"], ["future", "#b6c4da", "#7d8ca6"]]
      ).forEach(([k, a, b]) => {
        const lg = svgEl("linearGradient", {
          id: `${uid}-edge-${k}`,
          gradientUnits: "userSpaceOnUse",
          x1: 0, y1: 0, x2: 0, y2: fmt(H),
        });
        lg.appendChild(svgEl("stop", { offset: "0%", "stop-color": a }));
        lg.appendChild(svgEl("stop", { offset: "100%", "stop-color": b }));
        defs.appendChild(lg);
      });
      svg.appendChild(defs);
      svg.setAttribute("viewBox", `0 0 ${W} ${fmt(H)}`);

      // ---- starfield + nebula backdrop (static) ----
      const bg = svgEl("g", { class: "map-bg", "aria-hidden": "true" });
      nebulas.forEach((nb, i) => {
        bg.appendChild(svgEl("ellipse", {
          cx: fmt(W * nb[0]),
          cy: fmt(H * nb[1]),
          rx: fmt(W * nb[4]),
          ry: fmt(Math.min(H * nb[5], 620)),
          fill: `url(#${uid}-neb-${i})`,
        }));
      });
      let seed = 2166136261;
      for (const ch of String(manifest.id || "story")) {
        seed ^= ch.charCodeAt(0);
        seed = Math.imul(seed, 16777619);
      }
      const rnd = () => {
        seed = Math.imul(seed ^ (seed >>> 15), 2246822519);
        seed = Math.imul(seed ^ (seed >>> 13), 3266489917);
        seed ^= seed >>> 16;
        return (seed >>> 0) / 4294967296;
      };
      const starCount = Math.min(190, Math.max(30, Math.round((W * H) / 11000)));
      for (let i = 0; i < starCount; i++) {
        bg.appendChild(svgEl("circle", {
          cx: fmt(rnd() * W),
          cy: fmt(rnd() * H),
          r: fmt(0.5 + rnd() * 1.15),
          fill: (lightTheme ? STAR_COLORS_LIGHT : STAR_COLORS)[Math.floor(rnd() * (lightTheme ? STAR_COLORS_LIGHT : STAR_COLORS).length)],
          opacity: fmt(0.14 + rnd() * 0.4),
        }));
      }
      const sparkCount = Math.min(14, Math.max(4, Math.round(starCount / 16)));
      for (let i = 0; i < sparkCount; i++) {
        const sx = rnd() * W;
        const sy = rnd() * H;
        const s = 3 + rnd() * 4.5;
        const w = 1 + s * 0.16;
        bg.appendChild(svgEl("path", {
          d: `M ${fmt(sx)} ${fmt(sy - s)} L ${fmt(sx + w)} ${fmt(sy - w)} L ${fmt(sx + s)} ${fmt(sy)} L ${fmt(sx + w)} ${fmt(sy + w)} L ${fmt(sx)} ${fmt(sy + s)} L ${fmt(sx - w)} ${fmt(sy + w)} L ${fmt(sx - s)} ${fmt(sy)} L ${fmt(sx - w)} ${fmt(sy - w)} Z`,
          fill: lightTheme ? (i % 3 === 0 ? "#a96416" : "#0b6fa0") : (i % 3 === 0 ? "#f4dfb4" : "#bfe3ff"),
          opacity: fmt(0.26 + rnd() * 0.28),
        }));
      }
      svg.appendChild(bg);

      // ---- edges ----
      const edgeGroup = svgEl("g", { class: "map-edges", "aria-hidden": "true" });
      let edgeSeq = 0;
      edgeList.forEach((e) => {
        edgeSeq++;
        const dy = Math.max(10, e.y2 - e.y1);
        let d;
        if (Math.abs(e.x1 - e.x2) < 1) {
          const sway = Math.sin(edgeSeq * 1.87) * (cfg.big ? 9 : 6);
          d = `M ${fmt(e.x1)} ${fmt(e.y1)} C ${fmt(e.x1 + sway)} ${fmt(e.y1 + dy * 0.38)}, ${fmt(e.x2 - sway)} ${fmt(e.y2 - dy * 0.38)}, ${fmt(e.x2)} ${fmt(e.y2)}`;
        } else {
          d = `M ${fmt(e.x1)} ${fmt(e.y1)} C ${fmt(e.x1)} ${fmt(e.y1 + dy * 0.42)}, ${fmt(e.x2)} ${fmt(e.y2 - dy * 0.42)}, ${fmt(e.x2)} ${fmt(e.y2)}`;
        }
        this._drawEdgePath(edgeGroup, uid, d, e.style);
      });
      svg.appendChild(edgeGroup);

      // ---- stars + labels ----
      let activeEl = null;
      let focusEl = null;
      placed.forEach((p) => {
        const lines = wrapTextLines(p.main, p.maxLabelPx, p.fs, 2);
        const g = this._drawStar(svg, uid, cfg, {
          cx: p.x,
          cy: p.y,
          r: p.r,
          state: p.state,
          kind: p.kind,
          badgeText: p.badgeText,
          countTag: p.countTag,
          isCurrent: p.isCurrent,
          tag: p.tag,
          lines,
          sub: p.sub,
          labelSide: p.labelSide,
          fs: p.fs,
          tip: p.tip,
          onClick: p.onClick,
        });
        if (p === activePlaced) activeEl = g;
        if (p === focusPlaced) focusEl = g;
        if (p.collapseChainId) this._drawCollapsePill(svg, cfg, W, p);
      });

      return { svg, activeEl, focusEl, lit, total };
    }

    renderInline(containerEl, manifest, navState) {
      if (!containerEl) return;
      const prevManifestId = this._lastManifestId;
      if (manifest && manifest.id !== this._lastManifestId) {
        this._lastManifestId = manifest.id;
        this.expandedChains.clear();
      }
      this._lastContainer = containerEl;
      this._lastManifest = manifest;
      this._lastNavState = navState;

      if (!manifest || !Array.isArray(manifest.segments) || manifest.segments.length === 0) {
        containerEl.innerHTML = "";
        return;
      }

      const sameStory = manifest.id === prevManifestId;
      const prevScroll = containerEl.scrollTop;
      const prevActiveKey = this._lastInlineActiveKey;
      const W = Math.max(280, Math.round(containerEl.clientWidth || 452));
      const chart = this._buildChart(manifest, navState, W, "inline");
      containerEl.innerHTML = "";
      containerEl.appendChild(chart.svg);

      const activeKey = this._activeKey(manifest, navState);
      this._lastInlineActiveKey = activeKey;
      const pendingFocus = this._pendingFocus;
      this._pendingFocus = null;

      if (pendingFocus && chart.focusEl) {
        this._centerOn(containerEl, chart.focusEl, true);
      } else if (sameStory && activeKey === prevActiveKey) {
        containerEl.scrollTop = prevScroll;
      } else if (chart.activeEl) {
        this._centerOn(containerEl, chart.activeEl, sameStory);
      } else {
        containerEl.scrollTop = 0;
      }
    }

    render(manifest, navState) {
      if (!this.modalEl) return;
      this._modalManifest = manifest;
      this._modalNavState = navState;
      const prevScrollEl = this._modalScrollEl;
      const prevScroll = prevScrollEl ? prevScrollEl.scrollTop : 0;
      this.modalEl.innerHTML = "";
      this._modalScrollEl = null;

      const card = document.createElement("div");
      card.className = "story-map-card";

      const header = document.createElement("div");
      header.className = "story-map-header";
      const headMain = document.createElement("div");
      headMain.className = "story-map-head-main";
      const title = document.createElement("div");
      title.className = "story-map-title";
      title.textContent = `🗺 剧情星图 · ${manifest ? manifest.title : ""}`;
      const sub = document.createElement("div");
      sub.className = "story-map-sub";
      headMain.appendChild(title);
      headMain.appendChild(sub);
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "story-map-close";
      closeBtn.setAttribute("aria-label", "关闭剧情星图");
      closeBtn.textContent = "✕ 关闭";
      closeBtn.onclick = () => this.close();
      header.appendChild(headMain);
      header.appendChild(closeBtn);
      card.appendChild(header);

      const codex = document.createElement("div");
      codex.className = "story-map-codex";
      card.appendChild(codex);

      const scrollWrap = document.createElement("div");
      scrollWrap.className = "story-map-scroll";
      card.appendChild(scrollWrap);
      this.modalEl.appendChild(card);

      if (!manifest || !Array.isArray(manifest.segments) || manifest.segments.length === 0) {
        codex.textContent = "尚未载入故事。";
        return;
      }

      const W = Math.max(300, Math.round(scrollWrap.clientWidth || 820));
      const chart = this._buildChart(manifest, navState, W, "modal");
      scrollWrap.appendChild(chart.svg);
      this._modalScrollEl = scrollWrap;

      const clues = navState && navState.dagState && navState.dagState.discoveredClues
        ? Array.from(navState.dagState.discoveredClues.values())
        : [];
      sub.textContent = `已点亮 ${chart.lit} / ${chart.total} 幕 · 上下滚动浏览 · 点击蓝色星辰倒序回溯 · 点击 ⋯ 展开折叠章节`;
      if (clues.length > 0) {
        codex.textContent = `已收集线索 (${clues.length})：${clues.map((c) => `🔑 ${c}`).join(" · ")}`;
        codex.classList.add("has-clues");
      } else {
        codex.textContent = "蓝色光轨＝已走过的路 · 金色虚线＝需要线索解锁的分支 · 绿色星辰＝已抵达的结局";
      }

      const pendingFocus = this._pendingFocus;
      this._pendingFocus = null;
      if (pendingFocus && chart.focusEl) {
        this._centerOn(scrollWrap, chart.focusEl, true);
      } else if (this._justOpenedModal) {
        this._justOpenedModal = false;
        scrollWrap.scrollTop = 0;
        if (chart.activeEl) this._centerOn(scrollWrap, chart.activeEl, false);
      } else {
        scrollWrap.scrollTop = prevScroll;
      }
    }
  }

  window.DreamStoryMap = DreamStoryMap;
})();
