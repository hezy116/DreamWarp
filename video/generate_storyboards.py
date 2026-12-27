"""Generate the demo-video storyboards through the REAL local /api/dream endpoint (DeepSeek).

Each spec is posted to the running `scripts/serve_web.py` server exactly like the home page's
「✨ 自动补全并生成梦境动画」 button does. Results are saved to outputs/stories/<id>/storyboard.json
so the same storyboards can be submitted to the school Slurm cluster and later played in the player.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPECS_PATH = Path(__file__).resolve().parent / "story_specs.json"


def post_json(url: str, payload: dict, timeout: int = 200) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--server", default="http://127.0.0.1:8000")
    parser.add_argument("--only", default="", help="Comma-separated story ids to regenerate")
    parser.add_argument("--force", action="store_true", help="Regenerate even if storyboard.json exists")
    args = parser.parse_args()

    specs = json.loads(SPECS_PATH.read_text(encoding="utf-8"))
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    for spec in specs:
        sid = spec["id"]
        if only and sid not in only:
            continue
        out_dir = ROOT / "outputs" / "stories" / sid
        sb_path = out_dir / "storyboard.json"
        if sb_path.exists() and not args.force:
            print(f"[skip] {sid} already has {sb_path}", flush=True)
            continue
        payload = {
            "seed_text": spec["seed_text"],
            "style_preset": spec["style_preset"],
            "custom_style": spec.get("custom_style", ""),
            "target_stages": spec["target_stages"],
            "aspect_ratio": spec["aspect_ratio"],
            "tone": spec["tone"],
            "preferred_op": spec.get("preferred_op", "auto"),
            "core_mode": spec.get("core_mode", "k2"),
            "outpaint_scale": spec.get("outpaint_scale", 2.8),
            "story_id": sid,
            "use_local_key": True,
        }
        t0 = time.time()
        print(f"[live] {sid}: calling {args.server}/api/dream ...", flush=True)
        try:
            data = post_json(f"{args.server}/api/dream", payload)
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            print(f"[fail] {sid}: HTTP {exc.code} {body[:400]}", flush=True)
            continue
        except Exception as exc:
            print(f"[fail] {sid}: {exc}", flush=True)
            continue
        if not data.get("ok"):
            print(f"[fail] {sid}: {data.get('error')}", flush=True)
            continue
        sb = data["storyboard"]
        sb["dream_story"] = data.get("story") or {}
        sb["video_spec"] = spec
        sb["generation_meta"] = {
            "source": "live /api/dream",
            "llm_model": (data.get("trace") or {}).get("model") or (data.get("trace") or {}).get("pass2", {}).get("model"),
            "estimated_minutes": data.get("estimated_minutes"),
            "audit_valid": (data.get("audit") or {}).get("valid"),
        }
        out_dir.mkdir(parents=True, exist_ok=True)
        sb_path.write_text(json.dumps(sb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        stages = sb.get("stages") or []
        trs = [t.get("type") for t in (sb.get("transitions") or [])]
        print(
            f"[ok] {sid} in {time.time() - t0:.1f}s | title={sb.get('title')} | stages={len(stages)} | "
            f"style={sb.get('style')} | aspect={sb.get('aspect_ratio')} | transitions={trs} | audit={sb['generation_meta']['audit_valid']}",
            flush=True,
        )


if __name__ == "__main__":
    main()
