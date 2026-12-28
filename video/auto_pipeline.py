"""Unattended end-to-end builder for the DreamWarp demo video.

Waits for all submitted Slurm jobs (video/cluster_jobs.json), pulls completed stories,
records the player clips, rebuilds Remotion data and renders out/dreamwarp_demo.mp4.

Usage:
  python video/auto_pipeline.py [--interval 60] [--timeout-hours 24] [--skip-wait]
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VIDEO = ROOT / "video"
STATE = VIDEO / "cluster_jobs.json"
FAIL_STATES = {"FAILED", "CANCELLED", "TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL", "PREEMPTED"}


def run(cmd: list[str], cwd: Path) -> None:
    print(f"[run] {' '.join(cmd)} (cwd={cwd})", flush=True)
    exe = shutil.which(cmd[0])
    if exe and exe != cmd[0]:
        cmd = [exe, *cmd[1:]]
    subprocess.run(cmd, cwd=str(cwd), check=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--interval", type=int, default=60)
    parser.add_argument("--timeout-hours", type=float, default=24.0)
    parser.add_argument("--skip-wait", action="store_true")
    parser.add_argument("--home-story", default="")
    args = parser.parse_args()

    if not args.skip_wait:
        deadline = time.time() + args.timeout_hours * 3600
        while True:
            run([sys.executable, str(VIDEO / "cluster_jobs.py"), "--poll"], cwd=ROOT)
            state = json.loads(STATE.read_text(encoding="utf-8"))
            pending = [sid for sid, e in state.items() if not e.get("pulled")]
            if not pending:
                print("[auto] all cluster jobs pulled", flush=True)
                break
            failed = [sid for sid in pending if state[sid].get("state") in FAIL_STATES]
            if failed:
                print(f"[auto] cluster jobs failed: {failed}; resubmit them with cluster_jobs.py --submit --ids ...", flush=True)
                sys.exit(2)
            if time.time() > deadline:
                print(f"[auto] timeout waiting for {pending}", flush=True)
                break
            time.sleep(max(15, args.interval))

    # Featured long story detail clips (60fps): 2.5D hold, magic lens, story-map modal
    rec_dir = VIDEO / "public" / "recordings"
    if (ROOT / "outputs" / "stories" / "chronos_clocktower_mystery_22" / "manifest.json").exists():
        for rec_mode, out_name in (("hold", "feature_hold"), ("lens", "feature_lens"), ("map", "feature_map")):
            if not (rec_dir / f"{out_name}.mp4").exists():
                run(["node", "recorder.mjs", rec_mode], cwd=VIDEO)

    # Record player clips for every story that now has a manifest
    run(["node", "recorder.mjs", "stories"], cwd=VIDEO)

    # Build Remotion data
    build_cmd = ["node", "build_video_data.mjs"]
    if args.home_story:
        build_cmd += ["--home-story", args.home_story]
    run(build_cmd, cwd=VIDEO)

    # Render final video
    out_dir = VIDEO / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    run(
        [
            "npx",
            "remotion",
            "render",
            "remotion/src/index.ts",
            "DreamWarpDemo",
            "out/dreamwarp_demo.mp4",
            "--codec",
            "h264",
            "--crf",
            "16",
        ],
        cwd=VIDEO,
    )
    print(f"[done] {out_dir / 'dreamwarp_demo.mp4'}", flush=True)


if __name__ == "__main__":
    main()
