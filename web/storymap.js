/* Interactive Story Constellation Map & Clue Codex (Collapsible Straight Chains + Ambient Fireflies). */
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
      this.expandedChains = new Set();
      this._lastManifestId = null;
      this._lastContainer = null;
      this._lastManifest = null;
      this._lastNavState = null;
    }

    static initFireflies(canvasEl) {
      if (!canvasEl || canvasEl.dataset.fireflyInit === "1") return;
      canvasEl.dataset.fireflyInit = "1";
      const ctx = canvasEl.getContext("2d");
      if (!ctx) return;

      const N = 24;
      const flies = Array.from({ length: N }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.018,
        vy: -0.008 - Math.random() * 0.014,
        r: 1.3 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
        speed: 1.1 + Math.random() * 1.4,
        warm: i % 3 !== 0,
      }));

      let w = 340;
      let h = 640;
      function syncSize() {
        const rect = canvasEl.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
          const nw = Math.round(rect.width);
          const nh = Math.round(rect.height);
          if (canvasEl.width !== nw || canvasEl.height !== nh) {
            canvasEl.width = nw;
            canvasEl.height = nh;
          }
          w = nw;
          h = nh;
        }
      }

      let lastTs = performance.now();
      let rafId = null;
      let inView = false;
      let tabVisible = document.visibilityState !== "hidden";
      function tick(ts) {
        const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        ctx.clearRect(0, 0, w, h);

        const t = ts * 0.001;
        const theme = document.body.getAttribute("data-theme") || "";
        const isLight = theme === "ivory-atelier" || theme === "song-scroll" || theme === "moma-whitecube";

        for (const f of flies) {
          f.x += (f.vx + Math.sin(t * 0.7 + f.phase) * 0.008) * dt;
          f.y += f.vy * dt;
          if (f.y < -0.05) { f.y = 1.05; f.x = Math.random(); }
          if (f.x < -0.05) f.x = 1.05;
          if (f.x > 1.05) f.x = -0.05;

          const px = f.x * w;
          const py = f.y * h;
          const alpha = (0.28 + 0.52 * (0.5 + 0.5 * Math.sin(t * f.speed + f.phase))) * (isLight ? 0.55 : 0.9);
          const rad = f.r * 4.2;
          const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
          if (f.warm) {
            g.addColorStop(0, `rgba(253, 230, 138, ${alpha.toFixed(3)})`);
            g.addColorStop(0.4, `rgba(217, 181, 120, ${(alpha * 0.45).toFixed(3)})`);
            g.addColorStop(1, "rgba(217, 181, 120, 0)");
          } else {
            g.addColorStop(0, `rgba(125, 211, 252, ${alpha.toFixed(3)})`);
            g.addColorStop(0.4, `rgba(56, 189, 248, ${(alpha * 0.42).toFixed(3)})`);
            g.addColorStop(1, "rgba(56, 189, 248, 0)");
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(tick);
      }
      // Only animate while the (initially hidden) map canvas is actually on screen.
      function syncLoop() {
        const should = inView && tabVisible;
        if (should && rafId === null) {
          syncSize();
          lastTs = performance.now();
          rafId = requestAnimationFrame(tick);
        } else if (!should && rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }
      if (typeof IntersectionObserver === "function") {
        const io = new IntersectionObserver((entries) => {
          inView = entries[entries.length - 1].isIntersecting;
          syncLoop();
        }, { threshold: 0.01 });
        io.observe(canvasEl);
      } else {
        inView = true;
      }
      document.addEventListener("visibilitychange", () => {
        tabVisible = document.visibilityState !== "hidden";
        syncLoop();
      });
      window.addEventListener("resize", () => { if (inView) syncSize(); });
      syncLoop();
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

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      let activeEl = null;

      if (manifest.dag && manifest.dag.nodes && navState && navState.dagState) {
        const dagState = navState.dagState;
        const { nodes, displayLayers, chainMetaByHead, hiddenMemberToHead } = this._buildCollapsedDagView(manifest.dag);
        const history = Array.isArray(dagState.history) ? dagState.history : [manifest.dag.start];
        const historyIdxMap = new Map();
        history.forEach((nid, i) => historyIdxMap.set(nid, i));
        const curIdx = history.length - 1;
        const clues = dagState.discoveredClues || new Map();

        const W = 390;
        const rowStep = 58;
        const H = Math.max(240, displayLayers.length * rowStep + 48);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

        const pos = new Map();
        displayLayers.forEach((arr, d) => {
          const y = 30 + d * rowStep;
          if (arr.length === 1) {
            pos.set(arr[0].id, { x: 54, y, single: true });
          } else {
            const usableW = W - 96;
            arr.forEach((item, colIdx) => {
              const x = 48 + (colIdx / Math.max(1, arr.length - 1)) * usableW;
              pos.set(item.id, { x, y, single: false });
            });
          }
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

        // Edges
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
            const i1 = historyIdxMap.get(nid);
            const i2 = historyIdxMap.get(o.next);
            const isPastEdge = i1 !== undefined && i2 !== undefined && Math.abs(i2 - i1) === 1;
            const path = document.createElementNS(svgNS, "path");
            const midY = (p1.y + p2.y) * 0.5;
            path.setAttribute("d", `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${p1.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${midY.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`);
            path.setAttribute("fill", "none");
            path.setAttribute("stroke", isPastEdge ? "#7dd3fc" : "rgba(148,163,184,0.22)");
            path.setAttribute("stroke-width", isPastEdge ? "2.3" : "1.2");
            if (o.req && !clues.has(o.req)) {
              path.setAttribute("stroke-dasharray", "4 4");
            }
            svg.appendChild(path);
          }
        }

        // Nodes & Collapsed Straight-Chain Capsules
        displayLayers.forEach((arr) => {
          arr.forEach((item) => {
            const p = pos.get(item.id);
            if (!p) return;

            if (item.type === "chain") {
              const meta = item.meta;
              const containsCurrent = meta.members.includes(dagState.currentNodeId);
              const allPast = meta.members.every((m) => {
                const hi = historyIdxMap.get(m);
                return hi !== undefined && hi < curIdx;
              });
              const anyVisited = meta.members.some((m) => historyIdxMap.has(m));

              const g = document.createElementNS(svgNS, "g");
              g.setAttribute("class", "map-chain-pill" + (containsCurrent ? " map-node-current" : ""));

              if (containsCurrent) {
                const halo = document.createElementNS(svgNS, "circle");
                halo.setAttribute("cx", p.x.toFixed(1));
                halo.setAttribute("cy", p.y.toFixed(1));
                halo.setAttribute("r", "14");
                halo.setAttribute("fill", "rgba(253, 230, 138, 0.25)");
                halo.setAttribute("class", "map-node-halo");
                g.appendChild(halo);
                activeEl = g;
              }

              const dot = document.createElementNS(svgNS, "circle");
              dot.setAttribute("cx", p.x.toFixed(1));
              dot.setAttribute("cy", p.y.toFixed(1));
              dot.setAttribute("r", containsCurrent ? "8.2" : "5.8");
              dot.setAttribute("class", "map-node-core");
              dot.setAttribute(
                "fill",
                containsCurrent ? "#fde68a" : (allPast || anyVisited ? "#38bdf8" : "#1e293b")
              );
              dot.setAttribute(
                "stroke",
                containsCurrent ? "#fffbeb" : (allPast || anyVisited ? "#bae6fd" : "#64748b")
              );
              dot.setAttribute("stroke-width", containsCurrent ? "2.1" : "1.4");
              if (!containsCurrent && !allPast) dot.setAttribute("stroke-dasharray", "2.5 2");
              g.appendChild(dot);

              const lbl = document.createElementNS(svgNS, "text");
              if (p.single) {
                lbl.setAttribute("x", (p.x + 16).toFixed(1));
                lbl.setAttribute("y", (p.y + 4.5).toFixed(1));
                lbl.setAttribute("text-anchor", "start");
              } else {
                lbl.setAttribute("x", p.x.toFixed(1));
                lbl.setAttribute("y", (p.y + 18).toFixed(1));
                lbl.setAttribute("text-anchor", "middle");
              }
              lbl.setAttribute("font-size", containsCurrent ? "13.5" : (p.single ? "12" : "11"));
              lbl.setAttribute("font-weight", containsCurrent ? "700" : "500");
              lbl.setAttribute("fill", containsCurrent ? "#fde68a" : (allPast || anyVisited ? "#bae6fd" : "#94a3b8"));
              if (containsCurrent) {
                const curNd = nodes[dagState.currentNodeId];
                const curTitle = shortNodeLabel((curNd && curNd.title) || dagState.currentNodeId, (curNd && curNd.segment) || 0, 9);
                lbl.textContent = p.single ? `✦ ${curTitle} (+${meta.members.length})` : `✦ ${curTitle} (+${meta.members.length})`;
              } else {
                lbl.textContent = `⋯ 展开 ${meta.members.length} 幕`;
              }
              g.appendChild(lbl);

              g.addEventListener("click", () => {
                this.expandedChains.add(meta.chainId);
                this._rerenderInline();
              });
              svg.appendChild(g);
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
              halo.setAttribute("r", "12");
              halo.setAttribute("fill", "rgba(253, 230, 138, 0.25)");
              halo.setAttribute("class", "map-node-halo");
              g.appendChild(halo);
              activeEl = g;
            }

            const circle = document.createElementNS(svgNS, "circle");
            circle.setAttribute("cx", p.x.toFixed(1));
            circle.setAttribute("cy", p.y.toFixed(1));
            circle.setAttribute("r", isCurrent ? "8.5" : (isPast ? "6.8" : (isChoice || isEnd ? "6.2" : "5.5")));
            circle.setAttribute("class", "map-node-core");
            circle.setAttribute(
              "fill",
              isCurrent ? "#fde68a" : (isPast ? (isEnd ? "#34d399" : "#38bdf8") : "#1e293b")
            );
            circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isPast ? "#bae6fd" : "#475569"));
            circle.setAttribute("stroke-width", isCurrent ? "2.2" : "1.4");
            g.appendChild(circle);

            const lbl = document.createElementNS(svgNS, "text");
            const concise = shortNodeLabel(rawTitle, nd.segment || 0, p.single ? 16 : 9);
            const prefix = isEnd ? "🏁 " : (clueLocked ? "🔒 " : (nd.grants_clue ? "🔑 " : ""));
            lbl.textContent = `${prefix}${concise}`;
            if (p.single) {
              lbl.setAttribute("x", (p.x + 16).toFixed(1));
              lbl.setAttribute("y", (p.y + 4.5).toFixed(1));
              lbl.setAttribute("text-anchor", "start");
            } else {
              lbl.setAttribute("x", p.x.toFixed(1));
              lbl.setAttribute("y", (p.y + 18).toFixed(1));
              lbl.setAttribute("text-anchor", "middle");
            }
            lbl.setAttribute("font-size", isCurrent ? "13.5" : (p.single ? "12.5" : "11.5"));
            lbl.setAttribute("font-weight", isCurrent ? "700" : "500");
            lbl.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#e2e8f0" : "#64748b"));
            g.appendChild(lbl);

            if (isPast) {
              g.addEventListener("click", () => this.onJumpNode({ type: "dag", nodeId: nid }));
            }
            svg.appendChild(g);

            if (item.collapseChainId) {
              const colBtn = document.createElementNS(svgNS, "text");
              colBtn.setAttribute("x", String(W - 14));
              colBtn.setAttribute("y", (p.y + 4).toFixed(1));
              colBtn.setAttribute("text-anchor", "end");
              colBtn.setAttribute("font-size", "11");
              colBtn.setAttribute("fill", "#7dd3fc");
              colBtn.setAttribute("class", "map-chain-collapse-btn");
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
        // Linear story vertical constellation with default-collapsed straight segments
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

        const W = 390;
        const rowStep = 52;
        const H = Math.max(200, rows.length * rowStep + 40);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        const cx = 44;

        for (let r = 0; r < rows.length - 1; r++) {
          const y1 = 28 + r * rowStep;
          const y2 = 28 + (r + 1) * rowStep;
          const curItem = rows[r];
          const isPastEdge = curItem.type === "chain" ? curItem.isPastGroup : (curItem.idx < currentSeg);
          const line = document.createElementNS(svgNS, "line");
          line.setAttribute("x1", String(cx));
          line.setAttribute("y1", String(y1));
          line.setAttribute("x2", String(cx));
          line.setAttribute("y2", String(y2));
          line.setAttribute("stroke", isPastEdge ? "#7dd3fc" : "rgba(148,163,184,0.22)");
          line.setAttribute("stroke-width", isPastEdge ? "2.3" : "1.2");
          if (!isPastEdge) line.setAttribute("stroke-dasharray", "3 3");
          svg.appendChild(line);
        }

        rows.forEach((row, r) => {
          const cy = 28 + r * rowStep;
          if (row.type === "chain") {
            const g = document.createElementNS(svgNS, "g");
            g.setAttribute("class", "map-chain-pill");
            const dot = document.createElementNS(svgNS, "circle");
            dot.setAttribute("cx", String(cx));
            dot.setAttribute("cy", String(cy));
            dot.setAttribute("r", "5.6");
            dot.setAttribute("class", "map-node-core");
            dot.setAttribute("fill", row.isPastGroup ? "#38bdf8" : "#1e293b");
            dot.setAttribute("stroke", row.isPastGroup ? "#bae6fd" : "#64748b");
            dot.setAttribute("stroke-width", "1.4");
            if (!row.isPastGroup) dot.setAttribute("stroke-dasharray", "2.5 2");
            g.appendChild(dot);

            const lbl = document.createElementNS(svgNS, "text");
            lbl.setAttribute("x", String(cx + 16));
            lbl.setAttribute("y", String(cy + 4.5));
            lbl.setAttribute("text-anchor", "start");
            lbl.setAttribute("font-size", "12");
            lbl.setAttribute("fill", row.isPastGroup ? "#bae6fd" : "#94a3b8");
            lbl.textContent = row.isPastGroup
              ? `⋯ 展开已走 ${row.count} 幕`
              : `🔒 ⋯ 展开后续 ${row.count} 幕`;
            g.appendChild(lbl);

            g.addEventListener("click", () => {
              this.expandedChains.add(row.chainId);
              this._rerenderInline();
            });
            svg.appendChild(g);
            return;
          }

          const i = row.idx;
          const seg = segs[i];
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
          circle.setAttribute("r", isCurrent ? "8.5" : (isPast ? "6.8" : "5.5"));
          circle.setAttribute("class", "map-node-core");
          circle.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#38bdf8" : "#1e293b"));
          circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isPast ? "#bae6fd" : "#475569"));
          circle.setAttribute("stroke-width", isCurrent ? "2.2" : "1.4");
          g.appendChild(circle);

          const lbl = document.createElementNS(svgNS, "text");
          lbl.setAttribute("x", String(cx + 16));
          lbl.setAttribute("y", String(cy + 4.5));
          lbl.setAttribute("text-anchor", "start");
          lbl.setAttribute("font-size", isCurrent ? "13.5" : "12.5");
          lbl.setAttribute("font-weight", isCurrent ? "700" : "500");
          lbl.setAttribute("fill", isCurrent ? "#fde68a" : (isPast ? "#e2e8f0" : "#64748b"));
          const prefix = (!isCurrent && !isPast) ? "🔒 " : "";
          lbl.textContent = `${prefix}${i + 1}. ${shortNodeLabel(rawTitle, i, 15)}`;
          g.appendChild(lbl);

          if (isPast) {
            g.addEventListener("click", () => this.onJumpNode({ type: "linear", segIdx: i }));
          }
          svg.appendChild(g);

          if (row.collapseChainId) {
            const colBtn = document.createElementNS(svgNS, "text");
            colBtn.setAttribute("x", String(W - 14));
            colBtn.setAttribute("y", String(cy + 3.5));
            colBtn.setAttribute("text-anchor", "end");
            colBtn.setAttribute("font-size", "9.5");
            colBtn.setAttribute("fill", "#7dd3fc");
            colBtn.setAttribute("class", "map-chain-collapse-btn");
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
