"""Build brisk 1.6x retimed story clips for the style kaleidoscope (v3).

For every kaleidoscope story with a recorded 2.5D hold clip (`public/recordings/story_<id>.mp4`
+ `.timeline.json`), take the 3.6s of source starting at `hold_hint + 0.13s` and resample it
at 1.6x into a 132-frame (2.2s @ 60fps) MPEG-4 Part 2 clip `story_<id>_fast.mp4`.

Why a pre-retimed clip instead of Remotion's OffthreadVideo playbackRate: in Remotion 4.0.551
`<OffthreadVideo trimBefore durationInFrames playbackRate={1.6}>` went black after ~83 local
frames (durationInFrames / rate), so the speed-up is baked into the clip instead.
`build_video_data.mjs` picks up `*_fast.mp4` automatically (sets `fast: true`, clipDuration 2.2).

Usage:
  python video/make_fast_stories.py
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2

HERE = Path(__file__).resolve().parent
REC_DIR = HERE / "public" / "recordings"
RATE = 1.6
NOUT = 132
FPS = 60
KALEIDO_ORDER = [
    "dream_whale_library",
    "dream_inverted_sundial",
    "dream_dunhuang_deer",
    "dream_lantern_bridge",
    "dream_bronze_furnace",
]


def make_one(story_id: str) -> bool:
    src = REC_DIR / f"story_{story_id}.mp4"
    tl_path = REC_DIR / f"story_{story_id}.timeline.json"
    if not src.exists() or not tl_path.exists():
        print(f"[skip] {story_id}: missing clip or timeline")
        return False
    tl = json.loads(tl_path.read_text(encoding="utf-8"))
    hold = next((e["t"] for e in tl.get("events", []) if e.get("name") == "hold_hint"), None)
    if hold is None:
        print(f"[skip] {story_id}: no hold_hint event")
        return False
    start = round((hold + 0.13) * FPS)
    targets = {start + round(k * RATE) for k in range(NOUT)}
    last = max(targets)
    cap = cv2.VideoCapture(str(src))
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    out_path = REC_DIR / f"story_{story_id}_fast.mp4"
    writer = cv2.VideoWriter(str(out_path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (w, h))
    if not writer.isOpened():
        raise RuntimeError(f"cannot open writer for {out_path}")
    idx = 0
    written = 0
    ok = True
    while idx <= last:
        ok, frame = cap.read()
        if not ok:
            break
        if idx in targets:
            writer.write(frame)
            written += 1
        idx += 1
    writer.release()
    cap.release()
    print(f"[fast] {story_id}: start={start} -> {out_path.name} ({written} frames, {out_path.stat().st_size // 1024} KB)")
    return written == NOUT


def main() -> None:
    ok = True
    for sid in KALEIDO_ORDER:
        ok = make_one(sid) and ok
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
