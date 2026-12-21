"""Fast multi-chunk resumable HTTP downloader (ModelScope China CDN + hf-mirror direct, zero hf-xet)."""

from __future__ import annotations

import json
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Tuple

import requests

MODELS_DIR = Path.home() / "models"
HEADERS = {"User-Agent": "Mozilla/5.0"}


def list_modelscope_files(repo: str) -> List[Tuple[str, int]]:
    url = f"https://www.modelscope.cn/api/v1/models/{repo}/repo/files?Recursive=True"
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.loads(r.read())
            files = []
            for f in data.get("Data", {}).get("Files", []):
                if f.get("Type") == "blob":
                    files.append((f["Path"], int(f.get("Size", 0) or 0)))
            return files
        except Exception as e:
            if attempt == 5:
                raise
            time.sleep(2.0 * (attempt + 1))
    return []


def download_chunk(url: str, start: int, end: int, part_path: Path) -> None:
    for attempt in range(6):
        try:
            hdrs = {**HEADERS, "Range": f"bytes={start}-{end}"}
            with requests.get(url, headers=hdrs, stream=True, timeout=30) as r:
                r.raise_for_status()
                with open(part_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1024 * 256):
                        if chunk:
                            f.write(chunk)
            expected = end - start + 1
            if part_path.stat().st_size == expected:
                return
        except Exception as e:
            if attempt == 5:
                raise RuntimeError(f"Chunk {start}-{end} failed for {url}: {e}") from e
            time.sleep(1.5 * (attempt + 1))


def download_file(url: str, dst: Path, expected_size: int = 0) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if expected_size == 0:
        try:
            hr = requests.head(url, headers=HEADERS, allow_redirects=True, timeout=15)
            cl = int(hr.headers.get("Content-Length", 0) or 0)
            # Ignore tiny/redirect HEAD Content-Length on small JSONs
            expected_size = cl if cl > 10000 else 0
        except Exception:
            expected_size = 0

    if dst.exists() and expected_size > 0 and dst.stat().st_size == expected_size:
        print(f"  [SKIP] {dst.name} ({expected_size / 1e6:.1f} MB)", flush=True)
        return

    t0 = time.time()
    if expected_size > 80 * 1024 * 1024:
        # 8 parallel range chunks
        n_chunks = 8
        chunk_sz = (expected_size + n_chunks - 1) // n_chunks
        ranges = []
        for idx in range(n_chunks):
            s = idx * chunk_sz
            e = min(expected_size - 1, (idx + 1) * chunk_sz - 1)
            if s <= e:
                ranges.append((idx, s, e, dst.with_suffix(dst.suffix + f".part{idx}")))

        with ThreadPoolExecutor(max_workers=n_chunks) as ex:
            futs = []
            for idx, s, e, p in ranges:
                if p.exists() and p.stat().st_size == (e - s + 1):
                    continue
                futs.append(ex.submit(download_chunk, url, s, e, p))
            for fut in as_completed(futs):
                fut.result()

        tmp = dst.with_suffix(dst.suffix + ".tmp")
        with open(tmp, "wb") as out_f:
            for _, _, _, p in ranges:
                out_f.write(p.read_bytes())
                p.unlink(missing_ok=True)
        tmp.replace(dst)
    else:
        for attempt in range(5):
            try:
                with requests.get(url, headers=HEADERS, stream=True, timeout=30) as r:
                    r.raise_for_status()
                    tmp = dst.with_suffix(dst.suffix + ".tmp")
                    with open(tmp, "wb") as f:
                        for chunk in r.iter_content(chunk_size=1024 * 128):
                            if chunk:
                                f.write(chunk)
                    tmp.replace(dst)
                break
            except Exception as e:
                if attempt == 4:
                    raise RuntimeError(f"Failed {url}: {e}") from e
                time.sleep(1.5 * (attempt + 1))

    actual = dst.stat().st_size
    if expected_size > 0 and actual != expected_size:
        raise RuntimeError(f"Size mismatch for {dst}: got {actual}, expected {expected_size}")
    dt = max(time.time() - t0, 1e-3)
    print(f"  [OK] {dst.relative_to(MODELS_DIR)} | {actual / 1e6:.1f} MB in {dt:.1f}s ({actual / 1e6 / dt:.1f} MB/s)", flush=True)


def main() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. SDXL Inpainting (ModelScope)
    print("=== [1/4] Downloading SDXL 1.0 Inpainting (ModelScope) ===", flush=True)
    sdxl_repo = "AI-ModelScope/stable-diffusion-xl-1.0-inpainting-0.1"
    for rel, sz in list_modelscope_files(sdxl_repo):
        if rel == "model_index.json" or rel.endswith((".json", ".txt", "merges.txt", ".fp16.safetensors")):
            url = f"https://www.modelscope.cn/models/{sdxl_repo}/resolve/master/{rel}"
            download_file(url, MODELS_DIR / "sdxl-inpaint" / rel, expected_size=sz)

    # 2. T5-XXL Encoder (ModelScope)
    print("=== [2/4] Downloading T5-XXL bf16 Encoder (ModelScope) ===", flush=True)
    t5_repo = "city96/t5-v1_1-xxl-encoder-bf16"
    t5_keep = {"config.json", "spiece.model", "tokenizer_config.json", "special_tokens_map.json", "model.safetensors"}
    for rel, sz in list_modelscope_files(t5_repo):
        if rel in t5_keep:
            url = f"https://www.modelscope.cn/models/{t5_repo}/resolve/master/{rel}"
            download_file(url, MODELS_DIR / "t5-xxl" / rel, expected_size=sz)

    # 3. DeepFloyd IF-I-XL fp16 (ModelScope)
    print("=== [3/4] Downloading DeepFloyd IF-I-XL fp16 (ModelScope) ===", flush=True)
    if1_repo = "ckpt/IF-I-XL-v1.0-16bit"
    for rel, sz in list_modelscope_files(if1_repo):
        if rel == "model_index.json" or rel.startswith("scheduler/") or rel in {
            "unet/config.json",
            "unet/diffusion_pytorch_model.fp16.safetensors",
        }:
            url = f"https://www.modelscope.cn/models/{if1_repo}/resolve/master/{rel}"
            download_file(url, MODELS_DIR / "if-i-xl" / rel, expected_size=sz)

    # 4. DeepFloyd IF-II-M fp16 UNet + Schedulers (hf-mirror direct HTTP)
    print("=== [4/4] Downloading DeepFloyd IF-II-M fp16 UNet (hf-mirror direct) ===", flush=True)
    if2_files = [
        "model_index.json",
        "scheduler/scheduler_config.json",
        "image_noising_scheduler/scheduler_config.json",
        "unet/config.json",
        "unet/diffusion_pytorch_model.fp16.safetensors",
    ]
    for rel in if2_files:
        url = f"https://hf-mirror.com/camenduru/IF-II-M-v1.0/resolve/main/{rel}"
        download_file(url, MODELS_DIR / "if-ii-m" / rel, expected_size=0)

    print("=== ALL 4 MODEL DIRECTORIES DOWNLOADED & VERIFIED ===", flush=True)


if __name__ == "__main__":
    main()
