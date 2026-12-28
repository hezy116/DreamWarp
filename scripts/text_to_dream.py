"""End-to-end Text-to-Dream orchestrator: Chinese/English story -> storyboard -> Slurm GPU -> WebGL index."""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dreamwarp.director import StoryDirector  # noqa: E402

SSH_HOST = os.environ.get("DREAMWARP_SSH_HOST", "user@cluster.example.edu")
SSH_PORT = os.environ.get("DREAMWARP_SSH_PORT", "22")
REMOTE_ROOT = os.environ.get("DREAMWARP_REMOTE_ROOT", "~/DreamWarp")
SLURM_PARTITION = os.environ.get("DREAMWARP_SLURM_PARTITION", "gpu")
SLURM_EXCLUDE = os.environ.get("DREAMWARP_SLURM_EXCLUDE", "")
REMOTE_PYTHON = os.environ.get("DREAMWARP_REMOTE_PYTHON", "python3")
DEFAULT_SEEDS = [101, 202, 303, 404, 505, 606]


def _run(cmd: List[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, text=True, capture_output=True, check=check)


def _ssh(remote_cmd: str) -> str:
    res = _run(["ssh", "-o", "BatchMode=yes", "-p", SSH_PORT, SSH_HOST, remote_cmd])
    return res.stdout.strip()


def _scp_to_remote(local_files: List[Path], remote_dir: str) -> None:
    cmd = ["scp", "-o", "BatchMode=yes", "-P", SSH_PORT] + [str(p) for p in local_files] + [f"{SSH_HOST}:{remote_dir}"]
    _run(cmd)


def register_story_in_index(story_id: str) -> None:
    """Register pulled story manifest at the top of outputs/index.json (deduplicated)."""
    outputs_dir = ROOT / "outputs"
    story_dir = outputs_dir / "stories" / story_id
    manifest_path = story_dir / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Missing pulled manifest: {manifest_path}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for seg in manifest.get("segments", []):
        for key in ("texture", "outer_texture", "inner_texture", "left_texture", "right_texture"):
            if key in seg:
                img_path = outputs_dir / seg[key]
                if not img_path.exists():
                    raise FileNotFoundError(f"Manifest references missing image: {img_path}")

    index_path = outputs_dir / "index.json"
    idx_data = json.loads(index_path.read_text(encoding="utf-8"))
    rel_manifest = f"stories/{story_id}/manifest.json"
    entry = {
        "id": manifest["id"],
        "label": f"Text-to-Dream: {manifest['title']}",
        "manifest": rel_manifest,
    }
    demos = [d for d in idx_data.get("demos", []) if d.get("id") != entry["id"] and d.get("manifest") != rel_manifest]
    idx_data["demos"] = [entry] + demos
    index_path.write_text(json.dumps(idx_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[Index] Registered '{entry['label']}' at top of {index_path}")


def pull_story(story_id: str) -> None:
    """Pull compiled story directory from cluster and register it in outputs/index.json."""
    import shutil
    import tempfile

    local_stories = ROOT / "outputs" / "stories"
    local_stories.mkdir(parents=True, exist_ok=True)
    dst_dir = local_stories / story_id
    # scp -r into an existing target dir can nest/duplicate files; pull into a clean temp
    # directory first and then merge into outputs/stories/<story_id> (preserving local
    # storyboard.json / dream_story metadata).
    with tempfile.TemporaryDirectory(prefix="dw_pull_") as tmp:
        cmd = [
            "scp",
            "-o",
            "BatchMode=yes",
            "-P",
            SSH_PORT,
            "-r",
            f"{SSH_HOST}:{REMOTE_ROOT}/outputs/stories/{story_id}",
            tmp,
        ]
        _run(cmd)
        src_dir = Path(tmp) / story_id
        if not src_dir.exists():
            raise FileNotFoundError(f"Pulled directory missing on cluster: {story_id}")
        dst_dir.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src_dir, dst_dir, dirs_exist_ok=True)
    print(f"[Pull] Downloaded {story_id} to {dst_dir}")
    register_story_in_index(story_id)


def check_slurm_state(job_id: str) -> str:
    """Query Slurm job state cleanly."""
    out = _ssh(f"sacct -j {job_id} --format=State -n | head -n 1")
    return out.strip().split()[0] if out.strip() else "UNKNOWN"


def _slurm_time_for_stages(n_stages: int) -> str:
    """Wall-clock limit sized by storyboard length.

    Measured on the CS172 TITAN X Pascal nodes (4 seeds, 2 candidate ops per core):
    4 stages ~36 min, each extra core ~22 min, each SDXL outpaint stage ~3 min,
    each depth stage ~1 min. Budget generously so jobs are not killed mid-way.
    """
    override = (os.environ.get("DREAMWARP_SLURM_TIME") or "").strip()
    if override:
        return override
    if n_stages >= 19:
        return "05:00:00"
    if n_stages >= 12:
        return "03:30:00"
    if n_stages >= 9:
        return "02:30:00"
    return "02:00:00"


def submit_storyboard_to_slurm(sb: Dict[str, Any], seeds: int = 6) -> str:
    """Save storyboard locally, sync code & storyboard to cluster, and submit Slurm job."""
    StoryDirector.validate_storyboard(sb)
    sid = sb["id"]
    story_dir = ROOT / "outputs" / "stories" / sid
    story_dir.mkdir(parents=True, exist_ok=True)
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    n_seeds = max(1, min(len(DEFAULT_SEEDS), int(seeds)))
    seeds_str = " ".join(str(s) for s in DEFAULT_SEEDS[:n_seeds])

    n_stages = len(sb.get("stages") or [])
    time_limit = _slurm_time_for_stages(n_stages)
    exclude_line = f"#SBATCH --exclude={SLURM_EXCLUDE}\n" if SLURM_EXCLUDE else ""
    slurm_script = ROOT / "scripts" / f"_slurm_story_{sid}.sh"
    slurm_body = (
        "#!/bin/bash\n"
        f"#SBATCH --job-name=dw-{sid[:14]}\n"
        f"#SBATCH --partition={SLURM_PARTITION}\n"
        f"{exclude_line}"
        "#SBATCH --cpus-per-task=6\n"
        "#SBATCH --mem=36G\n"
        "#SBATCH --gres=gpu:1\n"
        f"#SBATCH --time={time_limit}\n"
        f"#SBATCH --output=logs/slurm-{sid}-%j.out\n"
        f"#SBATCH --error=logs/slurm-{sid}-%j.err\n\n"
        "set -euo pipefail\n"
        "export HF_HUB_OFFLINE=1\n"
        "export TRANSFORMERS_OFFLINE=1\n"
        "export OMP_NUM_THREADS=4\n"
        "export PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True\n\n"
        f'cd "{REMOTE_ROOT}"\n'
        "mkdir -p logs\n"
        f'"{REMOTE_PYTHON}" scripts/compile_storyboard.py '
        f'--storyboard "outputs/stories/{sid}/storyboard.json" '
        f"--if-seeds {seeds_str}\n"
    )
    with slurm_script.open("w", encoding="utf-8", newline="\n") as f:
        f.write(slurm_body)

    _ssh(f"mkdir -p {REMOTE_ROOT}/outputs/stories/{sid} {REMOTE_ROOT}/logs {REMOTE_ROOT}/scripts {REMOTE_ROOT}/dreamwarp")
    _scp_to_remote(
        [
            ROOT / "dreamwarp" / "director.py",
            ROOT / "dreamwarp" / "compiler.py",
            ROOT / "dreamwarp" / "scorer.py",
            ROOT / "dreamwarp" / "if_anagrams.py",
            ROOT / "dreamwarp" / "depth.py",
            ROOT / "dreamwarp" / "color_transfer.py",
            ROOT / "dreamwarp" / "pixel_sr.py",
            ROOT / "dreamwarp" / "sdxl_zoom.py",
        ],
        f"{REMOTE_ROOT}/dreamwarp/",
    )
    _scp_to_remote([ROOT / "scripts" / "compile_storyboard.py", slurm_script], f"{REMOTE_ROOT}/scripts/")
    _scp_to_remote([sb_path], f"{REMOTE_ROOT}/outputs/stories/{sid}/")

    sbatch_out = _ssh(f"sbatch {REMOTE_ROOT}/scripts/_slurm_story_{sid}.sh")
    m = re.search(r"(\d+)", sbatch_out)
    if not m:
        raise RuntimeError(f"Unexpected sbatch output: {sbatch_out}")
    return m.group(1)


def _print_storyboard_table(sb: Dict[str, Any]) -> None:
    print(f"\n=== Storyboard: {sb['id']} | {sb['title']} ===")
    stages = sb["stages"]
    transitions = sb["transitions"]
    for i, st in enumerate(stages):
        print(f"  [S{i}] {st['label']}: {st['subtitle']}")
        print(f"       prompt: {st['prompt']}")
        if i < len(transitions):
            print(f"       ---({transitions[i]['type']})--->")
    if sb.get("design_notes"):
        print("  Design Notes:")
        for note in sb["design_notes"]:
            print(f"    - {note}")
    print()


def main() -> None:
    parser = argparse.ArgumentParser(description="Text-to-Dream end-to-end story generator.")
    parser.add_argument("story", nargs="?", default="", help="Chinese or English story description")
    parser.add_argument("--id", dest="story_id", default=None, help="Optional story ID slug")
    parser.add_argument(
        "--op",
        default="auto",
        choices=["auto", "hybrid", "concentric_rings", "inner_circle", "rotate180", "rotate90", "flip_v", "color_invert", "jigsaw"],
        help="Preferred optical illusion operator",
    )
    parser.add_argument("--api-key", default=None, help="Optional LLM API key")
    parser.add_argument("--base-url", default=None, help="Optional OpenAI/Anthropic compatible base URL")
    parser.add_argument("--model", default=None, help="Optional model name")
    parser.add_argument("--no-local-key", action="store_true", help="Do not read ~/.claude/settings.json")
    parser.add_argument("--storyboard", default=None, help="Path to an existing storyboard.json")
    parser.add_argument("--seeds", type=int, default=4, help="Number of IF seeds (1..6)")
    parser.add_argument("--dry-run", action="store_true", help="Only generate & inspect storyboard.json locally")
    parser.add_argument("--no-wait", action="store_true", help="Submit Slurm job and exit immediately")
    parser.add_argument("--pull", default=None, help="Pull an already-compiled story ID and register it")
    args = parser.parse_args()

    if args.pull:
        pull_story(args.pull)
        return

    if args.storyboard:
        sb = json.loads(Path(args.storyboard).read_text(encoding="utf-8"))
        StoryDirector.validate_storyboard(sb)
    else:
        if not args.story.strip():
            parser.error("Provide a story description, --storyboard, or --pull <id>.")
        sb = StoryDirector.choreograph(
            args.story,
            story_id=args.story_id,
            preferred_op=args.op,
            api_key=args.api_key,
            base_url=args.base_url,
            model=args.model,
            use_local_key=not args.no_local_key,
        )

    sid = sb["id"]
    story_dir = ROOT / "outputs" / "stories" / sid
    story_dir.mkdir(parents=True, exist_ok=True)
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    _print_storyboard_table(sb)
    print(f"[Storyboard] Saved to {sb_path}")

    if args.dry_run:
        return

    job_id = submit_storyboard_to_slurm(sb, seeds=args.seeds)
    print(f"[Slurm] Submitted Job {job_id} for story '{sid}'")

    if args.no_wait:
        print(f"[Next] Once job {job_id} completes, run:\n  python DreamWarp/scripts/text_to_dream.py --pull {sid}")
        return

    while True:
        time.sleep(30)
        state = check_slurm_state(job_id)
        print(f"[Slurm] Job {job_id} state={state}", flush=True)
        if state == "COMPLETED":
            break
        if state in {"FAILED", "CANCELLED", "TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL"}:
            raise RuntimeError(f"Slurm job {job_id} ended with state={state}")

    pull_story(sid)


if __name__ == "__main__":
    main()
