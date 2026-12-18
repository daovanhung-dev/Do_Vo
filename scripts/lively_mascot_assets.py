from __future__ import annotations

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MASCOT_DIST = ROOT / "node_modules" / "lively-mascot" / "dist"
# Keep the pointer gaze capability check, but let the face follow during active emotions too.
UPSTREAM_GAZE_GUARD = 'function F(){if(d.gaze===!1)return!1;var n=f(D);return n&&n.gaze===!1||D!=="02"?!1:X}'
CURSOR_GAZE_GUARD = 'function F(){return d.gaze===!1?!1:X}'


def patched_lively_mascot_bundle() -> str:
    bundle_path = MASCOT_DIST / "lively-mascot.min.js"
    try:
        bundle = bundle_path.read_text(encoding="utf-8")
    except FileNotFoundError as exc:
        raise RuntimeError("Run `npm ci` to install lively-mascot before previewing or building Pages.") from exc

    occurrences = bundle.count(UPSTREAM_GAZE_GUARD)
    if occurrences != 1:
        raise RuntimeError(
            "The lively-mascot 0.3.1 gaze guard changed; review the local cursor-follow patch before upgrading."
        )
    return bundle.replace(UPSTREAM_GAZE_GUARD, CURSOR_GAZE_GUARD, 1)
