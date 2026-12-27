/* Interactive Story Constellation Map & Clue Codex.
 * Game-style quest tree: medallion nodes with chapter numbers / ending stars, glowing
 * curved branch lines, collapsible straight chains, and an inline vertical star-chart panel. */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const OP_STRIP_RE = /\s*\((?:zoom_in|zoom_out|rotate180|rotate90|flip_v|luma_invert|color_invert|quad_swap|jigsaw|hybrid|inner_circle|concentric_rings|roll_x_half|rgb_cycle|transpose|transition|dual_portal_in|dual_portal_out)\)\s*$/i;

  const PALETTES = {
    current: {
      ring: "#f5d98b",
      glow: "rgba(253, 230, 138, 0.30)",
      fill: "#2f2410",
      inner: "#4a3817",
      text: "#fff4cf",
      sub: "#ecd7a4",
    },
    past: {
      ring: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.22)",
      fill: "#0b2233",
      inner: "#12354f",
      text: "#e6f6ff",
      sub: "#a9dbf8",
    },
    pastEnding: {
      ring: "#34d399",
      glow: "rgba(52, 211, 153, 0.24)",
      fill: "#082a22",
      inner: "#0e4033",
      text: "#e4fff5",
      sub: "#a7efd4",
    },
    locked: {
      ring: "rgba(148, 163, 184, 0.52)",
      glow: "rgba(148, 163, 184, 0.07)",
      fill: "#121623",
      inner: "#1a2031",
      text: "#9aa8bc",
      sub: "#75859b",
    },
  };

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

  class DreamStoryMap {
    constructor(modalEl, onJumpNode) {
      this.modalEl = modalEl;
      this.onJumpNode = onJumpNode || (() => {});
      this.isOpen = false;
      this.expandedChains = new Set();
      this._lastManifestId = null;
      this._lastContainer = null;
      this._lastManifest = null;
      this._lastNavState = null;
      this._modalManifest = null;
      this._modalNavState = null;
    }

    open(manifest, navState) {
      this.isOpen = true;
      this.render(manifest, navState);
      this.modalEl.classList.remove("hidden");
    }

    close() {
      this.isOpen = false;
      this.modalEl.classList.add("hidden");
    }

    toggle(manifest, navState) {
      if (this.isOpen) this.close();
      else this.open(manifest, navState);
    }

    _rerenderInline() {
      if (this._lastContainer && this._lastManifest) {
        this.renderInline(this._lastContainer, this._lastManifest, this._lastNavState);
      }
    }

    _rerenderModal() {
      if (this._modalManifest) this.render(this._modalManifest, this._modalNavState);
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

    _paletteFor(state, kind) {
      if (state === "current") return PALETTES.current;
      if (state === "past") return kind === "ending" ? PALETTES.pastEnding : PALETTES.past;
      return PALETTES.locked;
    }

    /* Draw a game-style medallion node with optional label below (or to the right). */
    _drawMedallion(svg, opts) {
      const {
        cx,
        cy,
        state,
        kind,
        badgeText,
        countTag,
        lines,
        maxLabelPx,
        labelSide = "below",
        fontSize,
        isCurrent,
        tip,
        onClick,
      } = opts;
      const pal = this._paletteFor(state, kind);
      const g = svgEl("g", {
        class: `map-node map-node-${state}${kind === "choice" ? " map-node-choice" : ""}${kind === "ending" ? " map-node-ending" : ""}${kind === "chain" ? " map-chain-pill" : ""}`,
      });
      if (tip) {
        const t = svgEl("title");
        t.textContent = tip;
        g.appendChild(t);
      }

      const r = isCurrent ? 19 : 17;
      // Soft outer glow (static — no SVG animation to avoid repainting the whole map).
      g.appendChild(svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: (r + (isCurrent ? 8 : 5.5)).toFixed(1),
        fill: "none",
        stroke: pal.glow,
        "stroke-width": isCurrent ? 9 : 6,
        class: "map-node-halo",
      }));
      // Main medallion disc
      g.appendChild(svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: r.toFixed(1),
        fill: pal.fill,
        stroke: pal.ring,
        "stroke-width": isCurrent ? 2.6 : 1.9,
        "stroke-dasharray": state === "locked" ? "3 3" : null,
        class: "map-node-core",
      }));
      // Inner rim highlight
      g.appendChild(svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: (r - 4.4).toFixed(1),
        fill: pal.inner,
        "fill-opacity": state === "locked" ? 0.45 : 0.72,
        stroke: pal.ring,
        "stroke-width": 0.8,
        "stroke-opacity": state === "locked" ? 0.35 : 0.55,
      }));
      // Badge glyph / chapter number
      const badgeEl = svgEl("text", {
        x: cx.toFixed(1),
        y: (cy + 0.6).toFixed(1),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": kind === "ending" ? (isCurrent ? 17 : 15) : (String(badgeText).length > 1 ? 12 : 13.5),
        "font-weight": 800,
        "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fill: pal.ring,
      });
      badgeEl.textContent = badgeText;
      g.appendChild(badgeEl);

      // Fork marker: small diamond on the top-right rim for choice nodes.
      if (kind === "choice") {
        const dx = cx + r * 0.74;
        const dy = cy - r * 0.74;
        const s = 4.6;
        g.appendChild(svgEl("path", {
          d: `M ${dx.toFixed(1)} ${(dy - s).toFixed(1)} L ${(dx + s).toFixed(1)} ${dy.toFixed(1)} L ${dx.toFixed(1)} ${(dy + s).toFixed(1)} L ${(dx - s).toFixed(1)} ${dy.toFixed(1)} Z`,
          fill: pal.ring,
          stroke: pal.fill,
          "stroke-width": 1.4,
        }));
      }

      // Collapsed chain count tag (×N)
      if (countTag) {
        const tagW = 28;
        const tagH = 15;
        const tx = cx + r - 6;
        const ty = cy - r - 9;
        g.appendChild(svgEl("rect", {
          x: tx.toFixed(1),
          y: ty.toFixed(1),
          width: tagW,
          height: tagH,
          rx: 7.5,
          fill: "#0b1320",
          stroke: pal.ring,
          "stroke-width": 1,
        }));
        const ct = svgEl("text", {
          x: (tx + tagW / 2).toFixed(1),
          y: (ty + tagH / 2 + 0.5).toFixed(1),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": 9.5,
          "font-weight": 700,
          fill: pal.ring,
        });
        ct.textContent = countTag;
        g.appendChild(ct);
      }

      // Label lines
      const fs = fontSize || (labelSide === "right" ? 13 : (maxLabelPx >= 180 ? 12.5 : (maxLabelPx >= 120 ? 11.5 : 10.8)));
      const lineH = fs + 2.6;
      if (labelSide === "right") {
        const tx = cx + r + 13;
        const nLines = lines.length;
        const startY = cy + 4.4 - ((nLines - 1) * lineH) / 2;
        lines.forEach((ln, i) => {
          const t = svgEl("text", {
            x: tx.toFixed(1),
            y: (startY + i * lineH).toFixed(1),
            "text-anchor": "start",
            "font-size": fs,
            "font-weight": isCurrent ? 700 : 500,
            fill: i === 0 ? pal.text : pal.sub,
          });
          t.textContent = ln;
          g.appendChild(t);
        });
      } else {
        const firstY = cy + r + (lines.length > 1 ? 14.5 : 17);
        lines.forEach((ln, i) => {
          const t = svgEl("text", {
            x: cx.toFixed(1),
            y: (firstY + i * lineH).toFixed(1),
            "text-anchor": "middle",
            "font-size": fs,
            "font-weight": isCurrent ? 700 : 500,
            fill: pal.text,
          });
          t.textContent = ln;
          g.appendChild(t);
        });
      }

      if (onClick) {
        g.style.cursor = "pointer";
        g.addEventListener("click", onClick);
      }
      svg.appendChild(g);
      return g;
    }

    _drawEdgePath(svg, d, style) {
      if (style === "past") {
        svg.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: "rgba(56, 189, 248, 0.16)",
          "stroke-width": 7,
          "stroke-linecap": "round",
        }));
        svg.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: "#38bdf8",
          "stroke-width": 2.2,
          "stroke-linecap": "round",
        }));
      } else if (style === "clue") {
        svg.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: "rgba(217, 181, 120, 0.5)",
          "stroke-width": 1.5,
          "stroke-dasharray": "3 5",
          "stroke-linecap": "round",
        }));
      } else {
        svg.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: "rgba(148, 163, 184, 0.30)",
          "stroke-width": 1.4,
          "stroke-dasharray": "4 5",
          "stroke-linecap": "round",
        }));
      }
    }

    _edgeStyle(nd, nid, nextId, historyIdxMap, clues, reqClue) {
      const i1 = historyIdxMap.get(nid);
      const i2 = historyIdxMap.get(nextId);
      const isPastEdge = i1 !== undefined && i2 !== undefined && Math.abs(i2 - i1) === 1;
      if (isPastEdge) return "past";
      if (reqClue && !clues.has(reqClue)) return "clue";
      return "future";
    }

    _chainLabel(meta, nodes, historyIdxMap, curIdx, dagState) {
      const containsCurrent = meta.members.includes(dagState.currentNodeId);
      const anyVisited = meta.members.some((m) => historyIdxMap.has(m));
      const len = meta.members.length;
      if (containsCurrent) {
        const curNd = nodes[dagState.currentNodeId];
        const curTitle = cleanNodeLabel((curNd && curNd.title) || dagState.currentNodeId, (curNd && curNd.segment) || 0);
        return { title: `${curTitle}（+${len} 幕）`, containsCurrent, anyVisited };
      }
      return {
        title: anyVisited ? `已探索 ${len} 幕 · 点击展开` : `未解锁 ${len} 幕 · 点击展开`,
        containsCurrent,
        anyVisited,
      };
    }

    renderInline(containerEl, manifest, navState) {
      if (!containerEl) return;
      if (manifest && manifest.id !== this._lastManifestId) {
        this._lastManifestId = manifest.id;
        this.expandedChains.clear();
      }
      this._lastContainer = containerEl;
      this._lastManifest = manifest;
      this._lastNavState = navState;

      containerEl.innerHTML = "";
      if (!manifest || !Array.isArray(manifest.segments) || manifest.segments.length === 0) return;

      const svg = svgEl("svg", { xmlns: SVG_NS, class: "story-map-inline-svg" });
      let activeEl = null;

      if (manifest.dag && manifest.dag.nodes && navState && navState.dagState) {
        const dagState = navState.dagState;
        const { nodes, displayLayers, chainMetaByHead, hiddenMemberToHead } = this._buildCollapsedDagView(manifest.dag);
        const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
        const historyIdxMap = new Map();
        history.forEach((nid, i) => historyIdxMap.set(nid, i));
        const curIdx = history.length - 1;
        const clues = dagState.discoveredClues || new Map();

        const W = 460;
        const rows = displayLayers;
        const rowStep = rows.length > 12 ? 70 : 76;
        const topPad = 34;
        const H = topPad + (rows.length - 1) * rowStep + 76;
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

        const pos = new Map();
        const metaByKey = new Map();
        rows.forEach((arr, d) => {
          const y = topPad + d * rowStep;
          const n = arr.length;
          const margin = n === 1 ? 0 : (n === 2 ? 98 : 74);
          const maxLabelPx = n === 1 ? 300 : (n === 2 ? 188 : (n === 3 ? 148 : 104));
          const fs = maxLabelPx >= 180 ? 12.5 : (maxLabelPx >= 120 ? 11.5 : 10.8);
          arr.forEach((item, colIdx) => {
            const x = n === 1 ? W / 2 : margin + (colIdx / (n - 1)) * (W - 2 * margin);
            pos.set(item.id, { x, y, n, maxLabelPx, fs, single: n === 1 });
          });
        });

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

        // Edges (drawn first so they sit behind medallions)
        const drawnEdges = new Set();
        for (const [nid, nd] of Object.entries(nodes)) {
          const k1 = resolvePosKey(nid);
          if (!k1) continue;
          const p1 = pos.get(k1);
          const outs = [];
          if (nd.next) outs.push({ next: nd.next, req: null });
          if (Array.isArray(nd.choices)) {
            nd.choices.forEach((c) => c.next && outs.push({ next: c.next, req: c.requires_clue || null }));
          }
          for (const o of outs) {
            const k2 = resolvePosKey(o.next);
            if (!k2 || k1 === k2) continue;
            const eKey = `${k1}->${k2}`;
            if (drawnEdges.has(eKey)) continue;
            drawnEdges.add(eKey);
            const p2 = pos.get(k2);
            const style = this._edgeStyle(nd, nid, o.next, historyIdxMap, clues, o.req);
            const y1 = p1.y + 20;
            const y2 = p2.y - 20;
            const midY = (y1 + y2) * 0.5;
            const dPath = `M ${p1.x.toFixed(1)} ${y1.toFixed(1)} C ${p1.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${y2.toFixed(1)}`;
            this._drawEdgePath(svg, dPath, style);
          }
        }

        // Nodes & collapsed straight-chain medallions
        rows.forEach((arr) => {
          arr.forEach((item) => {
            const p = pos.get(item.id);
            if (!p) return;

            if (item.type === "chain") {
              const meta = item.meta;
              const { title, containsCurrent, anyVisited } = this._chainLabel(meta, nodes, historyIdxMap, curIdx, dagState);
              const state = containsCurrent ? "current" : (anyVisited ? "past" : "locked");
              const lines = wrapTextLines(title, p.maxLabelPx, p.fs, 2);
              const tipText = containsCurrent
                ? `当前所在折叠章节（共 ${meta.members.length} 幕）· 点击展开`
                : `折叠的连续 ${meta.members.length} 幕 · 点击展开`;
              const g = this._drawMedallion(svg, {
                cx: p.x,
                cy: p.y,
                state,
                kind: "chain",
                badgeText: "⋯",
                countTag: `×${meta.members.length}`,
                lines,
                maxLabelPx: p.maxLabelPx,
                fontSize: p.fs,
                isCurrent: containsCurrent,
                tip: tipText,
                onClick: () => {
                  this.expandedChains.add(meta.chainId);
                  this._rerenderInline();
                },
              });
              if (containsCurrent) activeEl = g;
              return;
            }

            const nid = item.id;
            const nd = nodes[nid];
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
            const concise = cleanNodeLabel(rawTitle, nd.segment || 0);
            const lines = wrapTextLines(concise, p.maxLabelPx, p.fs, 2);
            const segIdx = typeof nd.segment === "number" ? nd.segment : 0;
            const badgeText = isEnd ? "★" : String(segIdx + 1);
            const tipText = isCurrent
              ? `当前所在：${rawTitle}`
              : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : (clueLocked ? `线索未解锁：${rawTitle}` : `未解锁节点：${rawTitle}`));

            const g = this._drawMedallion(svg, {
              cx: p.x,
              cy: p.y,
              state,
              kind: isEnd ? "ending" : (isChoice ? "choice" : "normal"),
              badgeText,
              lines,
              maxLabelPx: p.maxLabelPx,
              fontSize: p.fs,
              isCurrent,
              tip: tipText,
              onClick: isPast ? () => this.onJumpNode({ type: "dag", nodeId: nid }) : null,
            });
            if (isCurrent) activeEl = g;

            if (item.collapseChainId) {
              const colBtn = svgEl("text", {
                x: String(W - 12),
                y: (p.y - 20).toFixed(1),
                "text-anchor": "end",
                "font-size": 10.5,
                fill: "#7dd3fc",
                class: "map-chain-collapse-btn",
              });
              colBtn.textContent = "⌃ 收起";
              colBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                this.expandedChains.delete(item.collapseChainId);
                this._rerenderInline();
              });
              svg.appendChild(colBtn);
            }
          });
        });
      } else {
        // Linear story: vertical quest timeline with collapsible straight ranges.
        const segs = manifest.segments;
        const currentSeg = navState ? Math.max(0, Math.min(segs.length - 1, navState.currentSeg || 0)) : 0;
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
        if (segs.length - 2 >= currentSeg + 1) pushRange(currentSeg + 1, segs.length - 2, "lin_future", false);
        if (segs.length > 1 && currentSeg < segs.length - 1) rows.push({ type: "seg", idx: segs.length - 1 });

        const W = 460;
        const railX = 64;
        const rowStep = 64;
        const topPad = 36;
        const H = Math.max(180, topPad + (rows.length - 1) * rowStep + 62);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

        // Timeline rail segments
        for (let r = 0; r < rows.length - 1; r++) {
          const y1 = topPad + r * rowStep + 21;
          const y2 = topPad + (r + 1) * rowStep - 21;
          const curItem = rows[r];
          const isPastEdge = curItem.type === "chain" ? curItem.isPastGroup : (curItem.idx < currentSeg);
          if (isPastEdge) {
            svg.appendChild(svgEl("line", { x1: railX, y1, x2: railX, y2, stroke: "rgba(56,189,248,0.16)", "stroke-width": 7, "stroke-linecap": "round" }));
            svg.appendChild(svgEl("line", { x1: railX, y1, x2: railX, y2, stroke: "#38bdf8", "stroke-width": 2.2, "stroke-linecap": "round" }));
          } else {
            svg.appendChild(svgEl("line", { x1: railX, y1, x2: railX, y2, stroke: "rgba(148,163,184,0.30)", "stroke-width": 1.5, "stroke-dasharray": "4 5", "stroke-linecap": "round" }));
          }
        }

        const labelMaxPx = W - (railX + 44) - 18;
        rows.forEach((row, r) => {
          const cy = topPad + r * rowStep;
          if (row.type === "chain") {
            const title = row.isPastGroup
              ? `已走过 ${row.count} 幕 · 点击展开`
              : `后续 ${row.count} 幕 · 点击展开`;
            const state = row.isPastGroup ? "past" : "locked";
            const lines = wrapTextLines(title, labelMaxPx, 12.5, 2);
            const g = this._drawMedallion(svg, {
              cx: railX,
              cy,
              state,
              kind: "chain",
              badgeText: "⋯",
              countTag: `×${row.count}`,
              lines,
              maxLabelPx: labelMaxPx,
              labelSide: "right",
              fontSize: 12.5,
              isCurrent: false,
              tip: `折叠的连续 ${row.count} 幕 · 点击展开`,
              onClick: () => {
                this.expandedChains.add(row.chainId);
                this._rerenderInline();
              },
            });
            return;
          }

          const i = row.idx;
          const seg = segs[i];
          const isCurrent = i === currentSeg;
          const isPast = i < currentSeg;
          const state = isCurrent ? "current" : (isPast ? "past" : "locked");
          const rawTitle = seg.action_beat || seg.title || `第 ${i + 1} 幕`;
          const concise = cleanNodeLabel(rawTitle, i);
          const lines = wrapTextLines(concise, labelMaxPx, 12.5, 2);
          const tipText = isCurrent
            ? `当前所在：${rawTitle}`
            : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : `未解锁幕：${rawTitle}`);
          const g = this._drawMedallion(svg, {
            cx: railX,
            cy,
            state,
            kind: "normal",
            badgeText: String(i + 1),
            lines,
            maxLabelPx: labelMaxPx,
            labelSide: "right",
            fontSize: 12.5,
            isCurrent,
            tip: tipText,
            onClick: isPast ? () => this.onJumpNode({ type: "linear", segIdx: i }) : null,
          });
          if (isCurrent) activeEl = g;

          if (row.collapseChainId) {
            const colBtn = svgEl("text", {
              x: String(W - 12),
              y: (cy - 22).toFixed(1),
              "text-anchor": "end",
              "font-size": 10.5,
              fill: "#7dd3fc",
              class: "map-chain-collapse-btn",
            });
            colBtn.textContent = "⌃ 收起";
            colBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              this.expandedChains.delete(row.collapseChainId);
              this._rerenderInline();
            });
            svg.appendChild(colBtn);
          }
        });
      }

      containerEl.appendChild(svg);
      if (activeEl && typeof activeEl.scrollIntoView === "function") {
        activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }

    render(manifest, navState) {
      if (!this.modalEl) return;
      this._modalManifest = manifest;
      this._modalNavState = navState;
      this.modalEl.innerHTML = "";
      const card = document.createElement("div");
      card.className = "story-map-card";

      const header = document.createElement("div");
      header.className = "story-map-header";
      const title = document.createElement("div");
      title.className = "story-map-title";
      title.textContent = `🗺 剧情星图与线索手账 · ${manifest ? manifest.title : ""}`;
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "btn secondary";
      closeBtn.textContent = "✕ 关闭";
      closeBtn.onclick = () => this.close();
      header.appendChild(title);
      header.appendChild(closeBtn);
      card.appendChild(header);

      const dagState = navState && navState.dagState ? navState.dagState : null;
      if (!manifest || !manifest.dag || !manifest.dag.nodes || !dagState) {
        const empty = document.createElement("div");
        empty.className = "story-map-empty";
        empty.textContent = "当前作品为线性故事，请在右侧星图直接点击已探索节点倒序回溯。";
        card.appendChild(empty);
        this.modalEl.appendChild(card);
        return;
      }

      const { nodes, displayLayers, chainMetaByHead, hiddenMemberToHead } = this._buildCollapsedDagView(manifest.dag);
      const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
      const historyIdxMap = new Map();
      history.forEach((nid, i) => historyIdxMap.set(nid, i));
      const curIdx = history.length - 1;
      const clues = dagState.discoveredClues || new Map();

      const cols = displayLayers.length;
      const maxRows = displayLayers.reduce((m, arr) => Math.max(m, arr.length), 1);
      const colStep = 128;
      const rowStep = 112;
      const padX = 84;
      const W = Math.max(840, padX * 2 + Math.max(0, cols - 1) * colStep);
      const H = Math.max(320, 92 + Math.max(0, maxRows - 1) * rowStep);
      const svg = svgEl("svg", { xmlns: SVG_NS, viewBox: `0 0 ${W} ${H}`, class: "story-map-svg" });

      const pos = new Map();
      displayLayers.forEach((arr, d) => {
        const x = cols === 1 ? W / 2 : padX + d * ((W - padX * 2) / Math.max(1, cols - 1));
        const span = (arr.length - 1) * rowStep;
        arr.forEach((item, rowIdx) => {
          const y = H / 2 - span / 2 + rowIdx * rowStep;
          pos.set(item.id, { x, y, maxLabelPx: 112, fs: 11 });
        });
      });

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

      // Edges (left -> right horizontal curves)
      const drawnEdges = new Set();
      for (const [nid, nd] of Object.entries(nodes)) {
        const k1 = resolvePosKey(nid);
        if (!k1) continue;
        const p1 = pos.get(k1);
        const outs = [];
        if (nd.next) outs.push({ next: nd.next, req: null });
        if (Array.isArray(nd.choices)) {
          nd.choices.forEach((c) => c.next && outs.push({ next: c.next, req: c.requires_clue || null }));
        }
        for (const o of outs) {
          const k2 = resolvePosKey(o.next);
          if (!k2 || k1 === k2) continue;
          const eKey = `${k1}->${k2}`;
          if (drawnEdges.has(eKey)) continue;
          drawnEdges.add(eKey);
          const p2 = pos.get(k2);
          const style = this._edgeStyle(nd, nid, o.next, historyIdxMap, clues, o.req);
          const x1 = p1.x + 21;
          const x2 = p2.x - 21;
          const midX = (x1 + x2) * 0.5;
          const dPath = `M ${x1.toFixed(1)} ${p1.y.toFixed(1)} C ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${midX.toFixed(1)} ${p2.y.toFixed(1)}, ${x2.toFixed(1)} ${p2.y.toFixed(1)}`;
          this._drawEdgePath(svg, dPath, style);
        }
      }

      // Nodes
      displayLayers.forEach((arr) => {
        arr.forEach((item) => {
          const p = pos.get(item.id);
          if (!p) return;
          if (item.type === "chain") {
            const meta = item.meta;
            const { title, containsCurrent, anyVisited } = this._chainLabel(meta, nodes, historyIdxMap, curIdx, dagState);
            const state = containsCurrent ? "current" : (anyVisited ? "past" : "locked");
            this._drawMedallion(svg, {
              cx: p.x,
              cy: p.y,
              state,
              kind: "chain",
              badgeText: "⋯",
              countTag: `×${meta.members.length}`,
              lines: wrapTextLines(title, p.maxLabelPx, p.fs, 2),
              maxLabelPx: p.maxLabelPx,
              fontSize: p.fs,
              isCurrent: containsCurrent,
              tip: `折叠的连续 ${meta.members.length} 幕 · 点击展开`,
              onClick: () => {
                this.expandedChains.add(meta.chainId);
                this._rerenderModal();
              },
            });
            return;
          }
          const nid = item.id;
          const nd = nodes[nid];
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
          const segIdx = typeof nd.segment === "number" ? nd.segment : 0;
          const concise = cleanNodeLabel(rawTitle, segIdx);
          const tipText = isCurrent
            ? `当前所在：${rawTitle}`
            : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : (clueLocked ? `线索未解锁：${rawTitle}` : `未解锁节点：${rawTitle}`));
          this._drawMedallion(svg, {
            cx: p.x,
            cy: p.y,
            state,
            kind: isEnd ? "ending" : (isChoice ? "choice" : "normal"),
            badgeText: isEnd ? "★" : String(segIdx + 1),
            lines: wrapTextLines(concise, p.maxLabelPx, p.fs, 2),
            maxLabelPx: p.maxLabelPx,
            fontSize: p.fs,
            isCurrent,
            tip: tipText,
            onClick: isPast ? () => {
              this.close();
              this.onJumpNode({ type: "dag", nodeId: nid });
            } : null,
          });
          if (item.collapseChainId) {
            const colBtn = svgEl("text", {
              x: (p.x + 58).toFixed(1),
              y: (p.y - 24).toFixed(1),
              "text-anchor": "end",
              "font-size": 10.5,
              fill: "#7dd3fc",
              class: "map-chain-collapse-btn",
            });
            colBtn.textContent = "⌃ 收起";
            colBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              this.expandedChains.delete(item.collapseChainId);
              this._rerenderModal();
            });
            svg.appendChild(colBtn);
          }
        });
      });

      const scrollWrap = document.createElement("div");
      scrollWrap.className = "story-map-scroll";
      scrollWrap.appendChild(svg);
      card.appendChild(scrollWrap);

      const codex = document.createElement("div");
      codex.className = "story-map-codex";
      const clueItems = Array.from(clues.values());
      codex.textContent = clueItems.length > 0
        ? `已收集线索 (${clueItems.length})：${clueItems.map((c) => `🔑 ${c}`).join(" · ")}  |  点击蓝色已探索节点可倒序逆变换回溯 · 点击 ⋯ 展开折叠章节`
        : "点击蓝色已探索节点可倒序逆变换回溯到分叉口 · 未触发或需线索解锁的节点不可直接跳转 · 点击 ⋯ 展开折叠章节";
      card.appendChild(codex);

      this.modalEl.appendChild(card);
    }
  }

  window.DreamStoryMap = DreamStoryMap;
})();
