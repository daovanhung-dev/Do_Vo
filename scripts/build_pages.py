from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from lively_mascot_assets import MASCOT_DIST, patched_lively_mascot_bundle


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

    mascot = OUTPUT / "vendor" / "lively-mascot"
    mascot.mkdir(parents=True)
    (mascot / "lively-mascot.min.js").write_text(patched_lively_mascot_bundle(), encoding="utf-8")
    shutil.copy2(MASCOT_DIST / "lively-mascot.min.css", mascot / "lively-mascot.min.css")
    licenses = OUTPUT / "licenses"
    licenses.mkdir()
    shutil.copy2(MASCOT_DIST.parent / "LICENSE", licenses / "lively-mascot-LICENSE.txt")
    (OUTPUT / ".nojekyll").touch()


if __name__ == "__main__":
    main()
