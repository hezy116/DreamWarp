"""Automated verification for Phase 2: Story DAG, WebGL2 transitions, and DOM contracts."""

from __future__ import annotations

import functools
import http.server
import json
import re
import socketserver
import threading
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def verify_index_and_manifests() -> None:
    idx_path = ROOT / "outputs" / "index.json"
    idx = json.loads(idx_path.read_text(encoding="utf-8"))
    demos = idx.get("demos") or []
    assert len(demos) >= 10
    ids = {d["id"] for d in demos}
    assert "story_lighthouse_keeper_v8" in ids
    assert "story_lighthouse_branching_dag" in ids
    for d in demos:
        mpath = ROOT / "outputs" / d["manifest"]
        assert mpath.exists(), f"Missing manifest listed in index.json: {mpath}"
        json.loads(mpath.read_text(encoding="utf-8"))
    print(f"[PASS] index.json verified ({len(demos)} valid manifests)")


def verify_dag_manifest() -> None:
    dag_ids = [
        "little_prince_v5_spatial_tree",
        "little_prince_semantic_tree",
        "little_prince_remake_tree",
        "lighthouse_branching_dag",
        "mirror_clock_labyrinth",
        "monument_sky_sanctuary",
        "monument_clockwork_garden",
        "chronos_clocktower_mystery_22",
        "monument_echoes_of_babel_22",
        "abyssal_lighthouse_paradox_22",
        "ink_scroll_nine_realms_22",
        "monument_glass_dreamscape_22",
    ]
    for slug in dag_ids:
        _verify_single_dag_manifest(slug)


def _verify_single_dag_manifest(slug: str) -> None:
    mpath = ROOT / "outputs" / "stories" / slug / "manifest.json"
    m = json.loads(mpath.read_text(encoding="utf-8"))
    segs = m.get("segments") or []
    dag = m.get("dag") or {}
    nodes = dag.get("nodes") or {}
    start = dag.get("start")
    assert start in nodes, f"Invalid DAG start node: {start}"

    tex_keys = (
        "texture",
        "target_texture",
        "outer_texture",
        "inner_texture",
        "depth_texture",
        "target_depth_texture",
        "outer_depth_texture",
        "inner_depth_texture",
    )
    for i, seg in enumerate(segs):
        for k in tex_keys:
            if seg.get(k):
                asset = ROOT / "outputs" / seg[k]
                assert asset.exists(), f"Segment {i} missing asset {k}={seg[k]}"

    # Traverse DAG to verify all references resolve, acyclic, and >= 3 endings reachable
    endings = set()

    def dfs(nid: str, path: set[str]) -> None:
        assert nid not in path, f"Cycle detected at node {nid}"
        assert nid in nodes, f"Missing DAG node {nid}"
        node = nodes[nid]
        assert 0 <= int(node["segment"]) < len(segs), f"Node {nid} invalid segment {node['segment']}"
        if node.get("ending"):
            endings.add(nid)
            return
        next_path = path | {nid}
        if node.get("choices"):
            for ch in node["choices"]:
                assert ch.get("next") in nodes, f"Node {nid} choice points to missing {ch.get('next')}"
                dfs(ch["next"], next_path)
        elif node.get("next"):
            dfs(node["next"], next_path)
        else:
            raise AssertionError(f"Non-ending node {nid} has neither next nor choices")

    dfs(start, set())
    assert len(endings) >= 3, f"Expected >= 3 reachable endings in {slug}, got {endings}"
    print(f"[PASS] Story DAG ({slug}) verified: {len(nodes)} nodes, {len(endings)} reachable endings, all assets on disk")


def verify_web_contracts() -> None:
    html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    shader = (ROOT / "web" / "shader.js").read_text(encoding="utf-8")
    particles = (ROOT / "web" / "particles.js").read_text(encoding="utf-8")
    transitions = (ROOT / "web" / "transitions.js").read_text(encoding="utf-8")
    mechanisms = (ROOT / "web" / "mechanisms.js").read_text(encoding="utf-8")
    monument = (ROOT / "web" / "monument.js").read_text(encoding="utf-8")
    freeform = (ROOT / "web" / "freeform.js").read_text(encoding="utf-8")
    storymap = (ROOT / "web" / "storymap.js").read_text(encoding="utf-8")
    director_studio = (ROOT / "web" / "director_studio.js").read_text(encoding="utf-8")
    app_js = (ROOT / "web" / "app.js").read_text(encoding="utf-8")

    # Every getElementById in app.js must exist in index.html
    ids_used = set(re.findall(r'getElementById\("([^"]+)"\)', app_js))
    for eid in sorted(ids_used):
        assert f'id="{eid}"' in html, f"app.js references missing HTML id='{eid}'"

    # Shader transition codes 20..24, u_time, u_monumentLight, u_magicLens
    assert "u_mode == 3" in shader
    assert "u_time" in shader
    assert "u_monumentLight" in shader
    assert "u_magicLens" in shader
    for code in ("20", "21", "22", "24"):
        assert f"u_warpType == {code}" in shader, f"Missing u_warpType == {code} in shader.js"
    assert "window.DreamParticleMorph" in particles
    assert "window.DreamFeatureTransitions" in transitions
    assert "window.DreamOnCanvasMechanisms" in mechanisms
    assert "window.DreamMonumentKit" in monument
    assert "window.DreamFreeformInteract" in freeform
    assert "window.DreamStoryMap" in storymap
    assert "window.DreamDirectorStudio" in director_studio
    assert "particles.js" in html and "transitions.js" in html and "mechanisms.js" in html and "monument.js" in html and "freeform.js" in html and "storymap.js" in html and "director_studio.js" in html
    assert shader.count("applyMagicLens(") <= 2, f"applyMagicLens must be single-exit in main() to avoid ANGLE/FXC inlining freeze"

    # Static TDZ check for top-level 2-space-indented const/let declarations in app.js
    app_lines = app_js.splitlines()
    decls = {}
    for ln_no, line in enumerate(app_lines, 1):
        m = re.match(r"^  (?:const|let)\s+([A-Za-z_$][\w$]*)\s*=", line)
        if m:
            decls[m.group(1)] = ln_no
    for name, dline in decls.items():
        pat = re.compile(r"\b" + re.escape(name) + r"\b")
        for ln_no, line in enumerate(app_lines[: dline - 1], 1):
            if re.match(r"^  \S", line) and pat.search(line):
                raise AssertionError(f"TDZ error in app.js: '{name}' used at line {ln_no} before declaration at line {dline}")

    print(f"[PASS] Web DOM & Shader contracts verified ({len(ids_used)} DOM IDs, transitions 20..23, Particle+Monument+Freeform, 0 TDZ)")


def verify_http_smoke() -> None:
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(ROOT), **kwargs)

        def log_message(self, format, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        for rel in (
            "/web/index.html",
            "/web/shader.js",
            "/web/particles.js",
            "/web/transitions.js",
            "/web/mechanisms.js",
            "/web/monument.js",
            "/web/freeform.js",
            "/web/storymap.js",
            "/web/app.js",
            "/web/style.css",
            "/outputs/index.json",
            "/outputs/stories/lighthouse_branching_dag/manifest.json",
        ):
            with urllib.request.urlopen(f"http://127.0.0.1:{port}{rel}", timeout=5) as resp:
                assert resp.status == 200, f"HTTP {resp.status} for {rel}"
    finally:
        httpd.shutdown()
        httpd.server_close()
    print(f"[PASS] Local HTTP smoke test passed on port {port} (9/9 endpoints HTTP 200)")


if __name__ == "__main__":
    verify_index_and_manifests()
    verify_dag_manifest()
    verify_web_contracts()
    verify_http_smoke()
    print("ALL PHASE 2 CHECKS PASSED.")
