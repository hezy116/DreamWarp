"""Local WebGL2 + Story Director API server (drop-in replacement for python -m http.server 8000)."""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import urllib.parse
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Set

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector  # noqa: E402
from scripts.text_to_dream import check_slurm_state, pull_story, submit_storyboard_to_slurm  # noqa: E402

_PULLED_JOBS: Set[str] = set()
_PULL_LOCK = threading.Lock()


class DreamWarpHandler(SimpleHTTPRequestHandler):
    """Serves static DreamWarp files plus /api/* Story Director & Slurm endpoints."""

    def log_message(self, format: str, *args: Any) -> None:
        if args and str(args[0]).startswith(("GET /api", "POST /api")):
            super().log_message(format, *args)

    def _send_json(self, code: int, data: Dict[str, Any]) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(body.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/config":
            cfg = StoryDirector.resolve_llm_config(use_local_key=True)
            self._send_json(
                200,
                {
                    "ok": True,
                    "has_local_key": bool(cfg["api_key"]),
                    "source": cfg["source"],
                    "default_base_url": "https://api.deepseek.com/v1",
                    "default_model": "deepseek-chat",
                },
            )
            return

        if parsed.path.startswith("/api/job/"):
            job_id = parsed.path[len("/api/job/") :].strip("/")
            qs = urllib.parse.parse_qs(parsed.query)
            story_id = (qs.get("story_id") or [""])[0]
            try:
                state = check_slurm_state(job_id)
                pulled = False
                if state == "COMPLETED" and story_id:
                    with _PULL_LOCK:
                        if job_id not in _PULLED_JOBS:
                            pull_story(story_id)
                            _PULLED_JOBS.add(job_id)
                        pulled = True
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "job_id": job_id,
                        "state": state,
                        "pulled": pulled,
                        "manifest": f"stories/{story_id}/manifest.json" if story_id else None,
                    },
                )
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        super().do_GET()

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": f"Invalid JSON: {exc}"})
            return

        if parsed.path == "/api/test_key":
            t0 = time.time()
            try:
                cfg = StoryDirector.resolve_llm_config(
                    api_key=body.get("api_key"),
                    base_url=body.get("base_url"),
                    model=body.get("model"),
                    use_local_key=bool(body.get("use_local_key", True)),
                    style_preset=body.get("style_preset") or "oil_painting",
                )
                if not cfg["api_key"]:
                    self._send_json(400, {"ok": False, "error": "未提供 API Key 且本机未检测到可用密钥"})
                    return
                res = StoryDirector._call_llm_json(
                    "Return JSON only: {\"status\": \"ok\"}",
                    "ping",
                    cfg,
                    timeout=15,
                    temperature=0.0,
                )
                ms = int((time.time() - t0) * 1000)
                self._send_json(200, {"ok": True, "model": cfg["model"], "latency_ms": ms, "reply": res})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/choreograph":
            try:
                sb = StoryDirector.choreograph(
                    story_text=body.get("story", ""),
                    story_id=body.get("story_id") or None,
                    preferred_op=body.get("preferred_op") or "auto",
                    api_key=body.get("api_key") or None,
                    base_url=body.get("base_url") or None,
                    model=body.get("model") or None,
                    use_local_key=bool(body.get("use_local_key", True)),
                    style_preset=body.get("style_preset") or "oil_painting",
                )
                self._send_json(200, {"ok": True, "storyboard": sb})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/compile":
            try:
                sb = body.get("storyboard")
                seeds = int(body.get("seeds", 4))
                StoryDirector.validate_storyboard(sb)
                job_id = submit_storyboard_to_slurm(sb, seeds=seeds)
                self._send_json(200, {"ok": True, "job_id": job_id, "story_id": sb["id"]})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"ok": False, "error": f"Unknown API endpoint: {parsed.path}"})


def main() -> None:
    parser = argparse.ArgumentParser(description="DreamWarp local WebGL2 + Story Director API server.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    handler = partial(DreamWarpHandler, directory=str(ROOT))
    srv = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"DreamWarp Server running at http://{args.host}:{args.port}/web/ (Ctrl+C to stop)", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.shutdown()


if __name__ == "__main__":
    main()
