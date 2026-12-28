"""Assemble CDP screencast JPEG frames into a constant-frame-rate 60fps MP4 clip.

The recorder (video/recorder.mjs) writes:
  raw/<name>.pack         concatenated JPEG frames (only unique frames are stored)
  raw/<name>.frames.json  { name, width, height, fps, t0, frames: [{t, off, len}, ...] }
where `t` is the capture timestamp in seconds relative to the first frame.

This script resamples the variable-rate capture to CFR 60fps (each output frame shows
the latest captured frame at that instant) and encodes MPEG-4 Part 2 (mp4v) via OpenCV,
which Remotion's OffthreadVideo decodes reliably. Optional --until trims the tail.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("frames_json")
    ap.add_argument("out_mp4")
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--until", type=float, default=0.0, help="stop at this time (s); 0 = until last frame")
    ap.add_argument("--keep-pack", action="store_true")
    args = ap.parse_args()

    meta_path = Path(args.frames_json)
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    frames = meta["frames"]
    if not frames:
        print(f"[assemble] no frames in {meta_path}", file=sys.stderr)
        sys.exit(1)
    pack_path = Path(meta["pack"])
    w, h = int(meta["width"]), int(meta["height"])
    fps = int(args.fps)
    times = [f["t"] for f in frames]
    last_t = max(times[-1], float(meta.get("endedT") or 0.0))
    end_t = last_t if not args.until or args.until <= 0 else min(last_t, args.until)
    n_frames = int(round(end_t * fps)) + 1
    # extra 0.3s tail so the final state is visible
    n_frames += int(0.3 * fps)

    out_path = Path(args.out_mp4)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    writer = cv2.VideoWriter(str(out_path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    if not writer.isOpened():
        print(f"[assemble] cannot open writer for {out_path}", file=sys.stderr)
        sys.exit(1)

    pack = open(pack_path, "rb")
    idx = -1
    last_img = None
    written = 0
    for k in range(n_frames):
        t = k / fps + 0.5 / fps
        while idx + 1 < len(frames) and times[idx + 1] <= t:
            idx += 1
        if idx < 0:
            idx = 0
        f = frames[idx]
        pack.seek(f["off"])
        buf = pack.read(f["len"])
        img = cv2.imdecode(np.frombuffer(buf, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            img = last_img
        else:
            if img.shape[0] != h or img.shape[1] != w:
                img = cv2.resize(img, (w, h))
            last_img = img
        writer.write(img)
        written += 1
    writer.release()
    pack.close()
    if not args.keep_pack:
        try:
            pack_path.unlink()
            meta_path.unlink()
        except OSError:
            pass
    print(
        f"[assemble] {meta['name']}: {len(frames)} captured frames -> {written} CFR {fps}fps frames "
        f"= {written / fps:.2f}s, {out_path.stat().st_size / 1048576:.1f} MB -> {out_path}"
    )


if __name__ == "__main__":
    main()
