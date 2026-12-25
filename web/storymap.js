/* Interactive Story Constellation Map & Clue Codex (Inline Sidebar + Full Modal SVG Navigator). */
(() => {
  const OP_STRIP_RE = /\s*\((?:zoom_in|zoom_out|rotate180|rotate90|flip_v|luma_invert|color_invert|quad_swap|jigsaw|hybrid|inner_circle|concentric_rings|roll_x_half|rgb_cycle|transpose|transition|dual_portal_in|dual_portal_out)\)\s*$/i;

  function shortNodeLabel(rawTitle, fallbackIdx, maxLen = 11) {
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
    return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
  }

  class DreamStoryMap {
    constructor(modalEl, onJumpNode) {
      this.modalEl = modalEl;
      this.onJumpNode = onJumpNode || (() => {});
      this.isOpen = false;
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

    _buildDagTopology(dag) {
      const nodes = dag.nodes || {};
      const startId = dag.start;
      const layers = [];
      const depthMap = new Map();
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
        for (const nxt of outs) {
          if (!seen.has(nxt) && nodes[nxt]) {
            seen.add(nxt);
            queue.push({ id: nxt, d: d + 1 });
          }
        }
      }
      return { nodes, startId, layers, depthMap };
    }

    renderInline(containerEl, manifest, navState) {
      if (!containerEl) return;
      containerEl.innerHTML = "";
      if (!manifest || !Array.isArray(manifest.segments) || manifest.segments.length === 0) return;

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      let activeEl = null;

      if (manifest.dag && manifest.dag.nodes && navState && navState.dagState) {
        const dagState = navState.dagState;
        const { nodes, layers } = this._buildDagTopology(manifest.dag);
        const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
        const historyIdxMap = new Map();
        history.forEach((nid, i) => historyIdxMap.set(nid, i));
        const curIdx = history.length - 1;
        const clues = dagState.discoveredClues || new Map();

        const W = 330;
        const rowStep = 56;
        const H = Math.max(240, layers.length * rowStep + 48);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

        const pos = new Map();
        layers.forEach((arr, d) => {
          const y = 28 + d * rowStep;
          if (arr.length === 1) {
            pos.set(arr[0], { x: 84, y, single: true });
          } else {
            const usableW = W - 76;
            arr.forEach((nid, colIdx) => {
              const x = 44 + (colIdx / Math.max(1, arr.length - 1)) * usableW;
              pos.set(nid, { x, y, single: false });
            });
          }
        });

        // Edges
        for (const [nid, nd] of Object.entries(nodes)) {
          const p1 = pos.get(nid);
          if (!p1) continue;
          const outs = [];
          if (nd.next) outs.push({ next: nd.next, req: null });
          if (Array.isArray(nd.choices)) {
            nd.choices.forEach((c) => c.next && outs.push({ next: c.next, req: c.requires_clue || null }));
          }
          for (const o of outs) {
            const p2 = pos.get(o.next);
            if (!p2) continue;
            const i1 = historyIdxMap.get(nid);
            const i2 = historyIdxMap.get(o.next);
            const isPastEdge = i1 !== undefined && i2 !== undefined && Math.abs(i2 - i1) === 1;
            const path = document.createElementNS(svgNS, "path");
            const midY = (p1.y + p2.y) * 0.5;
            path.setAttribute("d", `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${p1.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`);
            path.setAttribute("fill", "none");
            path.setAttribute("stroke", isPastEdge ? "#7dd3fc" : "rgba(148,163,184,0.24)");
            path.setAttribute("stroke-width", isPastEdge ? "2.4" : "1.3");
            if (o.req && !clues.has(o.req)) {
              path.setAttribute("stroke-dasharray", "4 4");
            }
            svg.appendChild(path);
          }
        }

        // Nodes
        for (const [nid, nd] of Object.entries(nodes)) {
          const p = pos.get(nid);
          if (!p) continue;
          const hIdx = historyIdxMap.get(nid);
          const isCurrent = dagState.currentNodeId === nid;
          const isPast = hIdx !== undefined && hIdx < curIdx;
          const isEnd = Boolean(nd.ending);
          const isChoice = Array.isArray(nd.choices) && nd.choices.length > 0;
          const clueLocked = Boolean(nd.requires_clue && !clues.has(nd.requires_clue));

          const g = document.createElementNS(svgNS, "g");
          g.setAttribute("class", isCurrent ? "map-node-current" : (isPast ? "map-node-past" : "map-node-locked"));

          const titleEl = document.createElementNS(svgNS, "title");
          const rawTitle = nd.ending_title || nd.title || (manifest.segments[nd.segment] && manifest.segments[nd.segment].title) || nid;
          titleEl.textContent = isCurrent
            ? `当前所在：${rawTitle}`
            : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : `未解锁节点：${rawTitle}`);
          g.appendChild(titleEl);

          if (isCurrent) {
            const halo = document.createElementNS(svgNS, "circle");
            halo.setAttribute("cx", p.x.toFixed(1));
            halo.setAttribute("cy", p.y.toFixed(1));
            halo.setAttribute("r", "13");
            halo.setAttribute("fill", "rgba(253, 230, 138, 0.25)");
            halo.setAttribute("class", "map-node-halo");
            g.appendChild(halo);
            activeEl = g;
          }

          const circle = document.createElementNS(svgNS, "circle");
          circle.setAttribute("cx", p.x.toFixed(1));
          circle.setAttribute("cy", p.y.toFixed(1));
          circle.setAttribute("r", isCurrent ? "7.8" : (isPast ? "6.2" : (isChoice || isEnd ? "5.8" : "4.8")));
          circle.setAttribute("class", "map-node-core");
          circle.setAttribute(
            "fill",
            isCurrent ? "#fde68a" : (isPast ? (isEnd ? "#34d399" : "#38bdf8") : "#1e293b")
          );
          circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isPast ? "#bae6fd" : "#475569"));
          circle.setAttribute("stroke-width", isCurrent ? "2.2" : "1.4");
          g.appendChild(circle);

          const lbl = document.createElementNS(svgNS, "text");
          const concise = shortNodeLabel(rawTitle, nd.segment || 0, p.single ? 15 : 8);
          const prefix = isEnd ? "🏁 " : (clueLocked ? "🔒 " : (nd.grants_clue ? "🔑 " : ""));
          lbl.textContent = `${prefix}${concise}`;
          if (p.single) {
            lbl.setAttribute("x", (p.x + 14).toFixed(1));
            lbl.setAttribute("y", (p.y + 4).toFixed(1));
            lbl.setAttribute("text-anchor", "start");
          } else {
            lbl.setAttribute("x", p.x.toFixed(1));
            lbl.setAttribute("y", (p.y + 17).toFixed(1));
            lbl.setAttribute("text-anchor", "middle");
          }
          lbl.setAttribute("font-size", isCurrent ? "11" : "10");
          lbl.setAttribute("font-weight", isCurrent ? "700" : "500");
          lbl.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#e2e8f0" : "#64748b"));
          g.appendChild(lbl);

          if (isPast) {
            g.addEventListener("click", () => this.onJumpNode({ type: "dag", nodeId: nid }));
          }
          svg.appendChild(g);
        }
      } else {
        // Linear story vertical constellation
        const segs = manifest.segments;
        const currentSeg = navState ? Math.max(0, Math.min(segs.length - 1, navState.currentSeg || 0)) : 0;
        const W = 330;
        const rowStep = 46;
        const H = Math.max(200, segs.length * rowStep + 40);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        const cx = 42;

        for (let i = 0; i < segs.length - 1; i++) {
          const y1 = 26 + i * rowStep;
          const y2 = 26 + (i + 1) * rowStep;
          const isPastEdge = i < currentSeg;
          const line = document.createElementNS(svgNS, "line");
          line.setAttribute("x1", String(cx));
          line.setAttribute("y1", String(y1));
          line.setAttribute("x2", String(cx));
          line.setAttribute("y2", String(y2));
          line.setAttribute("stroke", isPastEdge ? "#7dd3fc" : "rgba(148,163,184,0.24)");
          line.setAttribute("stroke-width", isPastEdge ? "2.4" : "1.3");
          if (!isPastEdge) line.setAttribute("stroke-dasharray", "3 3");
          svg.appendChild(line);
        }

        segs.forEach((seg, i) => {
          const cy = 26 + i * rowStep;
          const isCurrent = i === currentSeg;
          const isPast = i < currentSeg;
          const g = document.createElementNS(svgNS, "g");
          g.setAttribute("class", isCurrent ? "map-node-current" : (isPast ? "map-node-past" : "map-node-locked"));

          const titleEl = document.createElementNS(svgNS, "title");
          const rawTitle = seg.action_beat || seg.title || `第 ${i + 1} 幕`;
          titleEl.textContent = isCurrent
            ? `当前所在：${rawTitle}`
            : (isPast ? `点击倒序逆变换回溯至：${rawTitle}` : `未解锁幕：${rawTitle}`);
          g.appendChild(titleEl);

          if (isCurrent) {
            const halo = document.createElementNS(svgNS, "circle");
            halo.setAttribute("cx", String(cx));
            halo.setAttribute("cy", String(cy));
            halo.setAttribute("r", "12");
            halo.setAttribute("fill", "rgba(253, 230, 138, 0.25)");
            halo.setAttribute("class", "map-node-halo");
            g.appendChild(halo);
            activeEl = g;
          }

          const circle = document.createElementNS(svgNS, "circle");
          circle.setAttribute("cx", String(cx));
          circle.setAttribute("cy", String(cy));
          circle.setAttribute("r", isCurrent ? "7.5" : (isPast ? "5.8" : "4.8"));
          circle.setAttribute("class", "map-node-core");
          circle.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#38bdf8" : "#1e293b"));
          circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isPast ? "#bae6fd" : "#475569"));
          circle.setAttribute("stroke-width", isCurrent ? "2.2" : "1.4");
          g.appendChild(circle);

          const lbl = document.createElementNS(svgNS, "text");
          lbl.setAttribute("x", String(cx + 16));
          lbl.setAttribute("y", String(cy + 4));
          lbl.setAttribute("text-anchor", "start");
          lbl.setAttribute("font-size", isCurrent ? "11.5" : "10.5");
          lbl.setAttribute("font-weight", isCurrent ? "700" : "500");
          lbl.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#e2e8f0" : "#64748b"));
          const prefix = (!isCurrent && !isPast) ? "🔒 " : "";
          lbl.textContent = `${prefix}${i + 1}. ${shortNodeLabel(rawTitle, i, 15)}`;
          g.appendChild(lbl);

          if (isPast) {
            g.addEventListener("click", () => this.onJumpNode({ type: "linear", segIdx: i }));
          }
          svg.appendChild(g);
        });
      }

      containerEl.appendChild(svg);
      if (activeEl && typeof activeEl.scrollIntoView === "function") {
        activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }

    render(manifest, navState) {
      if (!this.modalEl) return;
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

      const { nodes, layers } = this._buildDagTopology(manifest.dag);
      const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
      const historyIdxMap = new Map();
      history.forEach((nid, i) => historyIdxMap.set(nid, i));
      const curIdx = history.length - 1;
      const clues = dagState.discoveredClues || new Map();

      const W = Math.max(760, layers.length * 76 + 80);
      const H = 310;
      const pos = new Map();
      layers.forEach((arr, d) => {
        const x = 48 + (layers.length > 1 ? (d / (layers.length - 1)) * (W - 96) : (W - 96) * 0.5);
        arr.forEach((nid, rowIdx) => {
          const y = ((rowIdx + 1) / (arr.length + 1)) * (H - 52) + 26;
          pos.set(nid, { x, y });
        });
      });

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.setAttribute("class", "story-map-svg");

      for (const [nid, nd] of Object.entries(nodes)) {
        const p1 = pos.get(nid);
        if (!p1) continue;
        const outs = [];
        if (nd.next) outs.push({ next: nd.next, req: null });
        if (Array.isArray(nd.choices)) {
          nd.choices.forEach((c) => c.next && outs.push({ next: c.next, req: c.requires_clue || null }));
        }
        for (const o of outs) {
          const p2 = pos.get(o.next);
          if (!p2) continue;
          const line = document.createElementNS(svgNS, "line");
          line.setAttribute("x1", p1.x.toFixed(1));
          line.setAttribute("y1", p1.y.toFixed(1));
          line.setAttribute("x2", p2.x.toFixed(1));
          line.setAttribute("y2", p2.y.toFixed(1));
          const i1 = historyIdxMap.get(nid);
          const i2 = historyIdxMap.get(o.next);
          const activeEdge = i1 !== undefined && i2 !== undefined && Math.abs(i2 - i1) === 1;
          line.setAttribute("stroke", activeEdge ? "#38bdf8" : "rgba(148,163,184,0.28)");
          line.setAttribute("stroke-width", activeEdge ? "2.6" : "1.5");
          if (o.req && !clues.has(o.req)) {
            line.setAttribute("stroke-dasharray", "5 4");
          }
          svg.appendChild(line);
        }
      }

      for (const [nid, nd] of Object.entries(nodes)) {
        const p = pos.get(nid);
        if (!p) continue;
        const hIdx = historyIdxMap.get(nid);
        const isCurrent = dagState.currentNodeId === nid;
        const isPast = hIdx !== undefined && hIdx < curIdx;
        const isChoice = Array.isArray(nd.choices) && nd.choices.length > 0;
        const isEnd = Boolean(nd.ending);
        const clueLocked = Boolean(nd.requires_clue && !clues.has(nd.requires_clue));

        const g = document.createElementNS(svgNS, "g");
        g.setAttribute("class", isCurrent ? "map-node-current" : (isPast ? "map-node-past" : "map-node-locked"));

        const circle = document.createElementNS(svgNS, "circle");
        circle.setAttribute("cx", p.x.toFixed(1));
        circle.setAttribute("cy", p.y.toFixed(1));
        circle.setAttribute("r", isCurrent ? "11" : (isChoice || isEnd ? "8.5" : "6.5"));
        circle.setAttribute("class", "map-node-core");
        circle.setAttribute(
          "fill",
          isCurrent ? "#fde68a" : (isPast ? (isEnd ? "#34d399" : "#38bdf8") : "#1e293b")
        );
        circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isPast ? "#e0f2fe" : "#475569"));
        circle.setAttribute("stroke-width", isCurrent ? "2.5" : "1.5");
        g.appendChild(circle);

        const rawTitle = nd.ending_title || nd.title || nid;
        const txt = document.createElementNS(svgNS, "text");
        txt.setAttribute("x", p.x.toFixed(1));
        txt.setAttribute("y", (p.y - 14).toFixed(1));
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("fill", isCurrent ? "#fef3c7" : (isPast ? "#cbd5e1" : "#64748b"));
        txt.setAttribute("font-size", "10");
        const prefix = isEnd ? "🏁 " : (clueLocked ? "🔒 " : (nd.grants_clue ? "🔑 " : ""));
        txt.textContent = `${prefix}${shortNodeLabel(rawTitle, nd.segment || 0, 10)}`;
        g.appendChild(txt);

        if (isPast) {
          g.addEventListener("click", () => {
            this.close();
            this.onJumpNode({ type: "dag", nodeId: nid });
          });
        }
        svg.appendChild(g);
      }

      const scrollWrap = document.createElement("div");
      scrollWrap.className = "story-map-scroll";
      scrollWrap.appendChild(svg);
      card.appendChild(scrollWrap);

      const codex = document.createElement("div");
      codex.className = "story-map-codex";
      const clueItems = Array.from(clues.values());
      codex.textContent = clueItems.length > 0
        ? `已收集线索 (${clueItems.length})：${clueItems.map((c) => `🔑 ${c}`).join(" · ")}  |  点击蓝色已探索节点可倒序逆变换回溯`
        : "点击蓝色已探索节点可倒序逆变换回溯到分叉口 · 未触发或需线索解锁的节点不可直接跳转";
      card.appendChild(codex);

      this.modalEl.appendChild(card);
    }
  }

  window.DreamStoryMap = DreamStoryMap;
})();
