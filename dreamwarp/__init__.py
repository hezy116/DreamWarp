"""DreamWarp (幻梦空间): Pixel-Space Multi-View Visual Anagrams, Story Director & 2.5D Parallax.

Also loads a local, gitignored `.env` (LLM_API_KEY / LLM_BASE_URL / LLM_MODEL / Slurm settings)
into os.environ so scripts/serve_web.py and text_to_dream.py pick it up with zero dependencies.
Existing environment variables always take precedence.
"""

from __future__ import annotations

import os
from pathlib import Path


def load_dotenv(env_path: str | Path | None = None) -> None:
    path = Path(env_path) if env_path else Path(__file__).resolve().parent.parent / ".env"
    if not path.is_file():
        return
    try:
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if key.startswith("export "):
                key = key[len("export "):].strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except Exception:
        pass


load_dotenv()
