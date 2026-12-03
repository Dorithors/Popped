"""Maps for the in-game companion.

Map Genie and IGN (both Ziff Davis) don't allow programs to read their sites or show their pages inside
another app, so Popped only links to them: they open in your browser. You can save a link to the map you
use for each game, and open it from the companion.

Your own map: pick a map image, place pins, link them to achievements, tick them off (stored in
data/maps/<appid>.<ext> and user.json "pinmaps").
"""
from __future__ import annotations

import base64
import re
from urllib.parse import quote

import backend

MAPS_DIR = backend.DATA / "maps"


def links(name: str) -> list[dict]:
    """Places to look for a map, opened in the browser (nothing is fetched from them)."""
    q = quote(f"{name} interactive map")
    return [{"label": "Map Genie", "url": "https://mapgenie.io/"},
            {"label": "IGN maps", "url": "https://www.ign.com/maps"},
            {"label": "Search the web", "url": f"https://duckduckgo.com/?q={q}"}]


def clean_url(url: str) -> str:
    """A map link you saved: any https address (it only ever opens in your browser)."""
    url = str(url or "").strip()
    return url[:500] if re.match(r"^https://[^\s/]+\.[^\s]+$", url) else ""


# --------------------------------------------------------------------------- #
# your own map: an image plus pins
# --------------------------------------------------------------------------- #
IMG_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}


def save_image(appid: int, data_url: str) -> str:
    m = re.match(r"^data:(image/(?:png|jpeg|webp|gif));base64,(.+)$", data_url or "", re.S)
    if not m:
        raise ValueError("Pick a PNG, JPG, WebP or GIF image.")
    raw = base64.b64decode(m.group(2))
    if len(raw) > 25 * 1024 * 1024:
        raise ValueError("That image is over 25 MB.")
    MAPS_DIR.mkdir(parents=True, exist_ok=True)
    for old in MAPS_DIR.glob(f"{int(appid)}.*"):
        old.unlink(missing_ok=True)
    name = f"{int(appid)}.{IMG_EXT[m.group(1)]}"
    (MAPS_DIR / name).write_bytes(raw)
    return name


def image_path(appid: int):
    for p in MAPS_DIR.glob(f"{int(appid)}.*"):
        if p.suffix.lower() in (".png", ".jpg", ".webp", ".gif"):
            return p
    return None
