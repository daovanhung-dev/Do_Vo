from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"
OUTPUT = ROOT / "_site"


def main() -> None:
    api_url = os.environ.get("DO_VO_API_URL", "").strip().rstrip("/")
    parsed = urlsplit(api_url)
    if parsed.scheme != "https" or not parsed.netloc or parsed.path not in {"", "/"}:
        raise SystemExit("Set DO_VO_API_URL to the HTTPS Neon Function root URL before building Pages.")

    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    OUTPUT.mkdir(parents=True)
    for name in ("index.html", "admin.html", "styles.css", "config.js", "invite.js", "admin.js"):
        shutil.copy2(STATIC / name, OUTPUT / name)

    (OUTPUT / "config.js").write_text(
        "window.DO_VO_CONFIG = Object.freeze({ apiBaseUrl: "
        + json.dumps(api_url)
        + " });\n",
        encoding="utf-8",
    )
    media = OUTPUT / "media"
    media.mkdir()
    shutil.copy2(ROOT / "romantic-background.png", media / "hero.png")
    shutil.copy2(ROOT / "nhạc nền.m4a", media / "music.m4a")
    shutil.copy2(STATIC / "cat-mascot.png", media / "cat-mascot.png")
    (OUTPUT / ".nojekyll").touch()


if __name__ == "__main__":
    main()
