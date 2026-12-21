"""Export DreamWarp showcase and all indexed demos into a single standalone HTML file."""

from __future__ import annotations

import argparse
import base64
import io
import json
import re
from pathlib import Path
from typing import Dict, Tuple

from PIL import Image

TEXTURE_KEYS = (
    "texture",
    "target_texture",
    "outer_texture",
    "inner_texture",
    "left_texture",
    "right_texture",
    "depth_texture",
    "target_depth_texture",
    "outer_depth_texture",
    "inner_depth_texture",
    "left_depth_texture",
    "right_depth_texture",
)


def encode_asset_webp(
    file_path: Path,
    is_depth: bool,
    rgb_quality: int,
    depth_quality: int,
    depth_max_size: int,
    rgb_max_size: int = 768,
) -> str:
    """Encode an image or depth map to a base64 WebP data URI."""
    with Image.open(file_path) as im:
        if is_depth:
            processed = im.convert("L")
            if max(processed.size) > depth_max_size:
                processed = processed.resize((depth_max_size, depth_max_size), Image.LANCZOS)
            quality = depth_quality
        else:
            processed = im.convert("RGB")
            if rgb_max_size > 0 and max(processed.size) > rgb_max_size:
                processed = processed.resize((rgb_max_size, rgb_max_size), Image.LANCZOS)
            quality = rgb_quality

        buf = io.BytesIO()
        processed.save(buf, format="WEBP", quality=quality, method=4)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{b64}"


def build_standalone_html(
    outputs_dir: Path,
    web_dir: Path,
    out_path: Path,
    rgb_quality: int = 88,
    depth_quality: int = 85,
    depth_max_size: int = 512,
    rgb_max_size: int = 768,
) -> Tuple[int, int, float]:
    """Bundle web UI, manifests, and WebP-compressed textures into one HTML file."""
    index_path = outputs_dir / "index.json"
    if not index_path.exists():
        raise FileNotFoundError(f"Missing index.json: {index_path}")

    idx = json.loads(index_path.read_text(encoding="utf-8"))
    manifests: Dict[str, dict] = {}
    asset_flags: Dict[str, bool] = {}

    for demo in idx.get("demos", []):
        m_rel = demo["manifest"]
        m_path = outputs_dir / m_rel
        if not m_path.exists():
            raise FileNotFoundError(f"Missing manifest '{m_rel}': {m_path}")
        manifest = json.loads(m_path.read_text(encoding="utf-8"))
        manifests[m_rel] = manifest

        for seg in manifest.get("segments", []):
            for key in TEXTURE_KEYS:
                tex_rel = seg.get(key)
                if tex_rel:
                    is_depth = "depth" in key
                    asset_flags[tex_rel] = asset_flags.get(tex_rel, False) or is_depth

    assets: Dict[str, str] = {}
    for rel_path in sorted(asset_flags):
        full_path = outputs_dir / rel_path
        if not full_path.exists():
            raise FileNotFoundError(f"Missing texture asset '{rel_path}': {full_path}")
        assets[rel_path] = encode_asset_webp(
            full_path,
            is_depth=asset_flags[rel_path],
            rgb_quality=rgb_quality,
            depth_quality=depth_quality,
            depth_max_size=depth_max_size,
            rgb_max_size=rgb_max_size,
        )

    bundle = {
        "standalone": True,
        "index": idx,
        "manifests": manifests,
        "assets": assets,
    }
    bundle_json = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    html_src = (web_dir / "index.html").read_text(encoding="utf-8")
    css_src = (web_dir / "style.css").read_text(encoding="utf-8")
    shader_js = (web_dir / "shader.js").read_text(encoding="utf-8").replace("</", "<\\/")
    app_js = (web_dir / "app.js").read_text(encoding="utf-8").replace("</", "<\\/")

    style_tag = f"<style>\n{css_src}\n</style>"
    html_out, n_css = re.subn(
        r'<link\s+rel="stylesheet"\s+href="style\.css"\s*/?>',
        lambda _: style_tag,
        html_src,
        count=1,
    )
    if n_css != 1:
        raise RuntimeError("Expected exact 1 <link rel=\"stylesheet\" href=\"style.css\" /> in index.html")

    bundle_tag = f"<script>window.DREAMWARP_BUNDLE = {bundle_json};</script>"
    shader_tag = f"<script>\n{shader_js}\n</script>"
    app_tag = f"<script>\n{app_js}\n</script>"

    html_out, n_shader = re.subn(
        r'<script\s+src="shader\.js[^"]*"\s*>\s*</script>',
        lambda _: f"{bundle_tag}\n  {shader_tag}",
        html_out,
        count=1,
    )
    if n_shader != 1:
        raise RuntimeError("Expected exact 1 <script src=\"shader.js...\"> in index.html")

    html_out, n_app = re.subn(
        r'<script\s+src="app\.js[^"]*"\s*>\s*</script>',
        lambda _: app_tag,
        html_out,
        count=1,
    )
    if n_app != 1:
        raise RuntimeError("Expected exact 1 <script src=\"app.js...\"> in index.html")

    assert 'href="style.css"' not in html_out
    assert 'src="shader.js' not in html_out
    assert 'src="app.js' not in html_out

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html_out, encoding="utf-8")
    size_mb = out_path.stat().st_size / (1024 * 1024)
    return len(manifests), len(assets), size_mb


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Export DreamWarp into a single standalone HTML file.")
    parser.add_argument("--outputs-dir", type=Path, default=repo_root / "outputs")
    parser.add_argument("--web-dir", type=Path, default=repo_root / "web")
    parser.add_argument("--out", type=Path, default=repo_root / "outputs" / "DreamWarp_Standalone_Demo.html")
    parser.add_argument("--rgb-quality", type=int, default=88)
    parser.add_argument("--depth-quality", type=int, default=85)
    parser.add_argument("--depth-max-size", type=int, default=512)
    parser.add_argument("--rgb-max-size", type=int, default=768)
    args = parser.parse_args()

    n_demos, n_textures, size_mb = build_standalone_html(
        outputs_dir=args.outputs_dir,
        web_dir=args.web_dir,
        out_path=args.out,
        rgb_quality=args.rgb_quality,
        depth_quality=args.depth_quality,
        depth_max_size=args.depth_max_size,
        rgb_max_size=args.rgb_max_size,
    )
    print(f"Exported {n_demos} demos, {n_textures} embedded WebP textures -> {args.out.resolve()} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
