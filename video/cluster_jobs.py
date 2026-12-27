"""Submit / poll / pull the demo-video storyboards on the school Slurm cluster.

Usage:
  python video/cluster_jobs.py --submit [--seeds 4] [--ids id1,id2]
  python video/cluster_jobs.py --poll
  python video/cluster_jobs.py --watch [--interval 30]

State is tracked in video/cluster_jobs.json. Uses the same SSH/Slurm settings as
scripts/text_to_dream.py (loaded from the gitignored .env).
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.text_to_dream import check_slurm_state, pull_story, submit_storyboard_to_slurm  # noqa: E402

SPECS_PATH = ROOT / "video" / "story_specs.json"
STATE_PATH = ROOT / "video" / "cluster_jobs.json"
FAIL_STATES = {"FAILED", "CANCELLED", "TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL", "PREEMPTED"}


def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    return {}


def save_state(state: dict) -> None:
    STATE_PATH.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def submit(args: argparse.Namespace, state: dict) -> None:
    specs = json.loads(SPECS_PATH.read_text(encoding="utf-8"))
    only = {s.strip() for s in (args.ids or "").split(",") if s.strip()}
    for spec in specs:
        sid = spec["id"]
        if only and sid not in only:
            continue
        sb_path = ROOT / "outputs" / "stories" / sid / "storyboard.json"
        manifest = ROOT / "outputs" / "stories" / sid / "manifest.json"
        if not sb_path.exists():
            print(f"[skip] {sid}: no storyboard yet")
            continue
        if manifest.exists():
            print(f"[skip] {sid}: already compiled locally")
            continue
        entry = state.get(sid) or {}
        if entry.get("job_id") and entry.get("state") not in FAIL_STATES:
            print(f"[skip] {sid}: already submitted (job {entry['job_id']}, {entry.get('state')})")
            continue
        sb = json.loads(sb_path.read_text(encoding="utf-8"))
        try:
            job_id = submit_storyboard_to_slurm(sb, seeds=args.seeds)
        except Exception as exc:
            print(f"[fail] {sid}: {exc}")
            continue
        state[sid] = {"job_id": job_id, "state": "SUBMITTED", "pulled": False, "stages": len(sb.get("stages") or [])}
        save_state(state)
        print(f"[submit] {sid} -> job {job_id} ({len(sb.get('stages') or [])} stages)")


def poll(state: dict) -> bool:
    all_done = True
    for sid, entry in state.items():
        job_id = entry.get("job_id")
        if not job_id:
            continue
        if entry.get("pulled"):
            continue
        try:
            st = check_slurm_state(job_id)
        except Exception as exc:
            print(f"[poll] {sid} ({job_id}): error {exc}")
            all_done = False
            continue
        entry["state"] = st
        if st == "COMPLETED":
            try:
                pull_story(sid)
                entry["pulled"] = True
                entry["state"] = "PULLED"
                print(f"[pull] {sid} ({job_id}) pulled & registered")
            except Exception as exc:
                print(f"[pull-fail] {sid}: {exc}")
                all_done = False
        elif st in FAIL_STATES:
            print(f"[failed] {sid} ({job_id}) state={st}")
        else:
            print(f"[wait] {sid} ({job_id}) state={st}")
            all_done = False
    save_state(state)
    return all_done


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--submit", action="store_true")
    parser.add_argument("--poll", action="store_true")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interval", type=int, default=30)
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--ids", default="")
    args = parser.parse_args()
    state = load_state()
    if args.submit:
        submit(args, state)
    if args.poll or args.watch:
        if args.watch:
            while True:
                done = poll(state)
                if done:
                    print("[watch] all jobs finished")
                    break
                time.sleep(max(5, args.interval))
        else:
            poll(state)


if __name__ == "__main__":
    main()
