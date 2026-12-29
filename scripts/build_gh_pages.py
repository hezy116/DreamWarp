"""Build a lightweight, self-contained static GitHub Pages bundle (Plan A: 17 curated stories + WebP)."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import stat
from pathlib import Path
from typing import Any, Dict, List, Set

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

CURATED_STORY_IDS: List[str] = [
    "story_little_prince_grand_odyssey_56",
    "story_monument_cloud_archipelago_16x9",
    "story_artnouveau_celestial_tower_3x4",
    "story_cyber_kyoto_rain_4x3",
    "story_watercolor_floating_garden_16x9",
    "story_shadow_bookstore_monument",
    "story_shadow_bookstore_oil",
    "story_shadow_bookstore_ukiyoe",
    "story_shadow_bookstore_ink",
    "story_little_prince_v5_spatial_tree",
    "story_tri_view_chronos_observatory_v5",
    "story_chronos_clocktower_mystery_22",
    "story_ink_scroll_nine_realms_22",
    "story_spirited_away_monument",
    "story_monument_sky_sanctuary",
    "story_mirror_clock_labyrinth",
    "stage1_v3_village_oldman",
]

TEXTURE_KEYS: Set[str] = {
    "texture",
    "target_texture",
    "outer_texture",
    "inner_texture",
    "depth_texture",
    "target_depth_texture",
    "outer_depth_texture",
    "inner_depth_texture",
    "image",
    "preview",
}

WEB_FILES = [
    p.name
    for p in sorted((ROOT / "web").iterdir())
    if p.is_file() and p.suffix in (".html", ".js", ".css")
]


def _convert_to_webp(src: Path, dst: Path, is_depth: bool, cache: Dict[Path, Path]) -> None:
    if dst in cache and dst.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        if is_depth:
            w, h = im.size
            longest = max(w, h)
            if longest > 512:
                scale = 512.0 / longest
                im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.BILINEAR)
            if im.mode not in ("RGB", "L"):
                im = im.convert("RGB")
            im.save(dst, format="WEBP", quality=78, method=4)
        else:
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            im.save(dst, format="WEBP", quality=84, method=4)
    cache[dst] = src


def _rewrite_manifest_textures(
    obj: Any,
    outputs_src: Path,
    outputs_dst: Path,
    cache: Dict[Path, Path],
) -> None:
    if isinstance(obj, dict):
        for k, v in list(obj.items()):
            if k in TEXTURE_KEYS and isinstance(v, str) and v.strip():
                rel = v.strip().lstrip("/")
                if rel.startswith("outputs/"):
                    rel = rel[len("outputs/") :]
                src = outputs_src / rel
                if not src.exists():
                    raise FileNotFoundError(f"Missing texture referenced in manifest: {src}")
                if src.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
                    new_rel = str(Path(rel).with_suffix(".webp")).replace("\\", "/")
                    is_depth = "depth" in k or "_depth" in src.stem.lower()
                    _convert_to_webp(src, outputs_dst / new_rel, is_depth=is_depth, cache=cache)
                    obj[k] = new_rel
            else:
                _rewrite_manifest_textures(v, outputs_src, outputs_dst, cache)
    elif isinstance(obj, list):
        for item in obj:
            _rewrite_manifest_textures(item, outputs_src, outputs_dst, cache)


def _write_root_redirect(out_dir: Path) -> None:
    (out_dir / ".nojekyll").write_text("", encoding="utf-8")
    html = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="refresh" content="0; url=web/home.html" />
  <title>幻梦空间 DreamWarp — AI 造梦工坊</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #0a090d;
      color: #f3ead8;
      font-family: "Noto Serif SC", Georgia, serif;
    }
    a {
      color: #e6c67e;
      text-decoration: none;
      border-bottom: 1px solid rgba(230, 198, 126, 0.45);
      padding-bottom: 2px;
    }
  </style>
  <script>window.location.replace("web/home.html");</script>
</head>
<body>
  <p>正在步入造梦工坊… <a href="web/home.html">若未自动跳转，请点击此处 →</a></p>
</body>
</html>
"""
    (out_dir / "index.html").write_text(html, encoding="utf-8")


def _audit_site(out_dir: Path) -> None:
    # 1. Hygiene check on root index.html and outputs/index.json
    for check_path in (out_dir / "index.html", out_dir / "outputs" / "index.json"):
        if "\u65c5" in check_path.read_text(encoding="utf-8"):
            raise AssertionError(f"Disallowed character U+65C5 found in {check_path}")

    # 2. Verify every curated manifest and its textures
    idx_data = json.loads((out_dir / "outputs" / "index.json").read_text(encoding="utf-8"))
    demos = idx_data.get("demos") or []
    if len(demos) != len(CURATED_STORY_IDS):
        raise AssertionError(f"Expected {len(CURATED_STORY_IDS)} demos, got {len(demos)}")

    def _check_textures(obj: Any, manifest_path: Path) -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in TEXTURE_KEYS and isinstance(v, str) and v.strip():
                    target = out_dir / "outputs" / v.strip().lstrip("/")
                    if not target.exists():
                        raise FileNotFoundError(f"Audit 404 in {manifest_path}: {target}")
                else:
                    _check_textures(v, manifest_path)
        elif isinstance(obj, list):
            for item in obj:
                _check_textures(item, manifest_path)

    for d in demos:
        m_path = out_dir / "outputs" / d["manifest"]
        if not m_path.exists():
            raise FileNotFoundError(f"Missing manifest: {m_path}")
        _check_textures(json.loads(m_path.read_text(encoding="utf-8")), m_path)

    # 3. Verify literal ../outputs/ and assets/ references in staged web/*.html and web/*.js
    for fn in WEB_FILES:
        if not (fn.endswith(".html") or fn.endswith(".js")):
            continue
        p = out_dir / "web" / fn
        txt = p.read_text(encoding="utf-8")
        for m in re.findall(r"\.\./outputs/([a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp|json))", txt):
            target = out_dir / "outputs" / m
            if not target.exists():
                raise FileNotFoundError(f"Audit 404 in {fn}: ../outputs/{m}")
        for m in re.findall(r"assets/([a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp|svg))", txt):
            target = out_dir / "web" / "assets" / m
            if not target.exists():
                raise FileNotFoundError(f"Audit 404 in {fn}: assets/{m}")
        if fn.endswith(".html"):
            for m in re.findall(r'(?:src|href)=["\']([a-zA-Z0-9_./-]+\.(?:js|css))(?:\?[^"\']*)?["\']', txt):
                target = out_dir / "web" / m
                if not target.exists():
                    raise FileNotFoundError(f"Audit 404 in {fn}: {m}")

    # 4. Complete Zero-404 check for every relative href/src/data-frames & story= ID in ALL staged HTML files
    valid_ids = {d["id"] for d in demos}
    # The player accepts `story=<id>` with or without the "story_" prefix (app.js strips it).
    valid_ids |= {v[len("story_"):] for v in list(valid_ids) if v.startswith("story_")}
    html_files = [out_dir / "index.html", *sorted((out_dir / "web").glob("*.html")), *sorted((out_dir / "docs").glob("*.html"))]
    for hp in html_files:
        txt = hp.read_text(encoding="utf-8", errors="ignore")
        urls = set(re.findall(r'(?:href|src)=["\']([^"\']+)["\']', txt))
        for df in re.findall(r'data-frames=["\']([^"\']+)["\']', txt):
            for item in df.split(","):
                if item.strip():
                    urls.add(item.strip())
        for raw in urls:
            if raw.startswith(("#", "http://", "https://", "mailto:", "javascript:", "data:")) or "${" in raw:
                continue
            clean = raw.split("?")[0].split("#")[0]
            if clean:
                target = (hp.parent / clean).resolve()
                if not target.exists():
                    raise FileNotFoundError(f"Audit 404 in {hp.relative_to(out_dir)}: {raw} -> {target}")
            m = re.search(r"story=([a-zA-Z0-9_]+)", raw)
            if m and m.group(1) not in valid_ids:
                raise AssertionError(f"Audit unknown story ID in {hp.relative_to(out_dir)}: {m.group(1)}")


def _on_rm_error(func, path, _exc_info) -> None:
    os.chmod(path, stat.S_IWRITE)
    func(path)


def build_site(out_dir: Path, demo_video: Path | None = None, demo_preview: bool = False) -> None:
    default_demo_video = ROOT / "web" / "assets" / "dreamwarp-demo.mp4"
    if demo_video is None and default_demo_video.is_file():
        demo_video = default_demo_video
    if demo_video is not None and (not demo_video.is_file() or demo_video.suffix.lower() != ".mp4"):
        raise ValueError(f"Expected an existing .mp4 demo video: {demo_video}")
    if demo_video is not None and demo_video.resolve().is_relative_to(out_dir.resolve()):
        raise ValueError(f"Demo video must be outside the output directory: {demo_video}")
    demo_poster = demo_video.with_suffix(".jpg") if demo_video is not None else None
    if out_dir.exists():
        # Preserve `.git` when rebuilding into an output dir that was initialized
        # as a gh-pages deploy repo, so repeated publishes keep their history
        # instead of creating a brand-new orphan commit every time.
        for child in out_dir.iterdir():
            if child.name == ".git":
                continue
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(child, onerror=_on_rm_error)
            else:
                os.chmod(child, stat.S_IWRITE)
                child.unlink()
    out_dir.mkdir(parents=True, exist_ok=True)

    outputs_src = ROOT / "outputs"
    outputs_dst = out_dir / "outputs"
    outputs_dst.mkdir(parents=True, exist_ok=True)

    _write_root_redirect(out_dir)

    # Copy web/ frontend files & assets
    web_src = ROOT / "web"
    web_dst = out_dir / "web"
    web_dst.mkdir(parents=True, exist_ok=True)
    for fn in WEB_FILES:
        shutil.copy2(web_src / fn, web_dst / fn)
    if (web_src / "assets").exists():
        shutil.copytree(web_src / "assets", web_dst / "assets")

    # Copy self-contained Architecture Guide HTML so "📖 阅读技术架构画册" works on GitHub Pages
    guide_src = ROOT / "docs" / "DreamWarp_Architecture_Guide.html"
    if not guide_src.exists():
        raise FileNotFoundError(f"Missing Architecture Guide: {guide_src}")
    docs_dst = out_dir / "docs"
    docs_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(guide_src, docs_dst / "DreamWarp_Architecture_Guide.html")

    # Filter index.json and convert all curated story manifests + assets
    src_index = json.loads((outputs_src / "index.json").read_text(encoding="utf-8"))
    by_id = {d["id"]: d for d in src_index.get("demos") or []}
    curated_demos = []
    cache: Dict[Path, Path] = {}

    for sid in CURATED_STORY_IDS:
        if sid not in by_id:
            raise KeyError(f"Curated story ID not found in outputs/index.json: {sid}")
        entry = dict(by_id[sid])
        curated_demos.append(entry)

        m_rel = entry["manifest"]
        m_src = outputs_src / m_rel
        m_dst = outputs_dst / m_rel
        m_dst.parent.mkdir(parents=True, exist_ok=True)
        manifest = json.loads(m_src.read_text(encoding="utf-8"))
        _rewrite_manifest_textures(manifest, outputs_src, outputs_dst, cache)
        m_dst.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    (outputs_dst / "index.json").write_text(
        json.dumps({"demos": curated_demos}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    # Copy curated dream-workshop presets (home page offline showcase / fallback cache)
    presets_src = outputs_src / "dream_presets.json"
    if not presets_src.exists():
        raise FileNotFoundError(f"Missing dream presets: {presets_src} (run scripts/build_dream_presets.py)")
    shutil.copy2(presets_src, outputs_dst / "dream_presets.json")

    # Convert literal ../outputs/*.png references in staged HTML files to .webp
    for html_name in ("cinema_gallery.html",):
        hp = web_dst / html_name
        txt = hp.read_text(encoding="utf-8")

        def _repl(match: re.Match[str]) -> str:
            rel = match.group(1)
            src = outputs_src / rel
            if not src.exists():
                raise FileNotFoundError(f"Missing gallery asset referenced in {html_name}: {src}")
            new_rel = str(Path(rel).with_suffix(".webp")).replace("\\", "/")
            is_depth = "_depth" in src.stem.lower()
            _convert_to_webp(src, outputs_dst / new_rel, is_depth=is_depth, cache=cache)
            return f"../outputs/{new_rel}"

        new_txt = re.sub(r"\.\./outputs/([a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg))", _repl, txt)
        if demo_video is not None:
            video_path = "assets/dreamwarp-demo.mp4"
            if demo_video.resolve() != default_demo_video.resolve():
                shutil.copy2(demo_video, web_dst / video_path)
            new_txt = new_txt.replace('id="project-demo" hidden', 'id="project-demo"', 1)
            if demo_preview:
                new_txt = new_txt.replace('id="projectDemoPreview" hidden', 'id="projectDemoPreview"', 1)
            video_attrs = f'id="projectDemoVideo" src="{video_path}"'
            if demo_poster is not None and demo_poster.is_file():
                poster_path = "assets/dreamwarp-demo.jpg"
                if demo_video.resolve() != default_demo_video.resolve():
                    shutil.copy2(demo_poster, web_dst / poster_path)
                video_attrs += f' poster="{poster_path}"'
            new_txt = new_txt.replace('id="projectDemoVideo"', video_attrs, 1)
        hp.write_text(new_txt, encoding="utf-8")

    _audit_site(out_dir)

    all_files = [p for p in out_dir.rglob("*") if p.is_file() and ".git" not in p.parts]
    total_mb = sum(p.stat().st_size for p in all_files) / (1024 * 1024)
    print(f"[PASS] Built GitHub Pages bundle at {out_dir}")
    print(f"[PASS] Stories: {len(curated_demos)} | Files: {len(all_files)} | Total Size: {total_mb:.2f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build curated Plan A GitHub Pages bundle.")
    parser.add_argument(
        "--out",
        type=Path,
        default=ROOT / "dist_gh_pages",
        help="Output directory for static GitHub Pages bundle",
    )
    parser.add_argument("--demo-video", type=Path, help="Include an approved MP4 at the top of the project overview")
    parser.add_argument("--demo-preview", action="store_true", help="Label an edit with earlier, already compiled playback footage")
    args = parser.parse_args()
    build_site(args.out.resolve(), args.demo_video, args.demo_preview)


if __name__ == "__main__":
    main()
