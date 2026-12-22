/* Interactive Story Constellation Map & Clue Codex (SVG DAG Navigator). */
(() => {
  class DreamStoryMap {
    constructor(modalEl, onJumpNode) {
      this.modalEl = modalEl;
      this.onJumpNode = onJumpNode || (() => {});
      this.isOpen = false;
    }

    open(manifest, dagState) {
      this.isOpen = true;
      this.render(manifest, dagState);
      this.modalEl.classList.remove("hidden");
    }

    close() {
      this.isOpen = false;
      this.modalEl.classList.add("hidden");
    }

    toggle(manifest, dagState) {
      if (this.isOpen) this.close();
      else this.open(manifest, dagState);
    }

    render(manifest, dagState) {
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

      if (!manifest || !manifest.dag || !manifest.dag.nodes || !dagState) {
        const empty = document.createElement("div");
        empty.className = "story-map-empty";
        empty.textContent = "当前作品为线性故事，无分支星图（请切换到带 DAG 分支的作品体验多结局探索）。";
        card.appendChild(empty);
        this.modalEl.appendChild(card);
        return;
      }

      const nodes = manifest.dag.nodes;
      const startId = manifest.dag.start;
      const visited = new Set(dagState.history || [startId]);
      const clues = dagState.discoveredClues || new Map();

      // BFS topological layer assignment
      const depthMap = new Map();
      const layers = [];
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

      const W = Math.max(760, layers.length * 64 + 80);
      const H = 300;
      const pos = new Map();
      layers.forEach((arr, d) => {
        const x = 44 + (layers.length > 1 ? (d / (layers.length - 1)) * (W - 88) : (W - 88) * 0.5);
        arr.forEach((nid, rowIdx) => {
          const y = ((rowIdx + 1) / (arr.length + 1)) * (H - 44) + 22;
          pos.set(nid, { x, y });
        });
      });

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.setAttribute("class", "story-map-svg");

      // Draw edges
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
          const activeEdge = visited.has(nid) && visited.has(o.next);
          line.setAttribute("stroke", activeEdge ? "#38bdf8" : "rgba(148,163,184,0.28)");
          line.setAttribute("stroke-width", activeEdge ? "2.6" : "1.5");
          if (o.req && !clues.has(o.req)) {
            line.setAttribute("stroke-dasharray", "5 4");
          }
          svg.appendChild(line);
        }
      }

      // Draw nodes
      for (const [nid, nd] of Object.entries(nodes)) {
        const p = pos.get(nid);
        if (!p) continue;
        const isCurrent = dagState.currentNodeId === nid;
        const isVisited = visited.has(nid);
        const isChoice = Array.isArray(nd.choices) && nd.choices.length > 0;
        const isEnd = Boolean(nd.ending);

        const g = document.createElementNS(svgNS, "g");
        g.style.cursor = isVisited ? "pointer" : "default";

        const circle = document.createElementNS(svgNS, "circle");
        circle.setAttribute("cx", p.x.toFixed(1));
        circle.setAttribute("cy", p.y.toFixed(1));
        circle.setAttribute("r", isCurrent ? "11" : (isChoice || isEnd ? "9" : "6.5"));
        circle.setAttribute(
          "fill",
          isCurrent ? "#fde68a" : (isVisited ? (isEnd ? "#34d399" : "#38bdf8") : "#1e293b")
        );
        circle.setAttribute("stroke", isCurrent ? "#fffbeb" : (isVisited ? "#e0f2fe" : "#475569"));
        circle.setAttribute("stroke-width", isCurrent ? "2.5" : "1.5");
        g.appendChild(circle);

        if (isChoice || isEnd || isCurrent || nd.grants_clue) {
          const txt = document.createElementNS(svgNS, "text");
          txt.setAttribute("x", p.x.toFixed(1));
          txt.setAttribute("y", (p.y - 14).toFixed(1));
          txt.setAttribute("text-anchor", "middle");
          txt.setAttribute("fill", isCurrent ? "#fef3c7" : "#cbd5e1");
          txt.setAttribute("font-size", "10");
          const label = isEnd
            ? (isVisited ? `🏁 ${nd.ending_title || "结局"}` : "🏁 ?")
            : (nd.grants_clue ? `🔑 ${nd.grants_clue.label}` : (nd.title || nid));
          txt.textContent = label.length > 14 ? `${label.slice(0, 13)}…` : label;
          g.appendChild(txt);
        }

        if (isVisited) {
          g.addEventListener("click", () => {
            this.close();
            this.onJumpNode(nid);
          });
        }
        svg.appendChild(g);
      }

      const scrollWrap = document.createElement("div");
      scrollWrap.className = "story-map-scroll";
      scrollWrap.appendChild(svg);
      card.appendChild(scrollWrap);

      // Clue Codex footer
      const codex = document.createElement("div");
      codex.className = "story-map-codex";
      const clueItems = Array.from(clues.values());
      codex.textContent = clueItems.length > 0
        ? `已收集线索 (${clueItems.length})：${clueItems.map((c) => `🔑 ${c}`).join(" · ")}  |  提示：点击蓝色已探索节点可直接回溯重选分支`
        : "暂未收集到跨支线线索 · 点击蓝色已探索节点可快速回溯到分叉口尝试另一条路线";
      card.appendChild(codex);

      this.modalEl.appendChild(card);
    }
  }

  window.DreamStoryMap = DreamStoryMap;
})();
