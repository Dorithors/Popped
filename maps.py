"""Maps for the in-game companion.

Popped doesn't read map sites. You can save a link to the map you use: Map Genie maps show
in the companion with their own embed, every other site opens in your browser.

Your own map: a map image with pins (data/maps/<appid>.<ext> and "pinmaps" in user.json).
"""

from __future__ import annotations

import base64
import re
from urllib.parse import quote

import backend

MAPS_DIR = backend.DATA / "maps"


def links(name: str) -> list[dict]:
    """Places to look for a map, opened in the browser."""
    query = quote(f"{name} interactive map")
    return [
        {"label": "Map Genie", "url": "https://mapgenie.io/"},
        {"label": "IGN maps", "url": "https://www.ign.com/maps"},
        {"label": "Search the web", "url": f"https://duckduckgo.com/?q={query}"},
    ]


def clean_url(url: str) -> str:
    """A map link you saved."""
    url = str(url or "").strip()
    return url[:500] if re.match(r"^https://[^\s/]+\.[^\s]+$", url) else ""


# --------------------------------------------------------------------------- #
# Your own map: an image with pins.
# --------------------------------------------------------------------------- #
IMAGE_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}


def save_image(appid: int, data_url: str) -> str:
    match = re.match(r"^data:(image/\w+);base64,(.+)$", data_url or "", re.S)
    if not match or match.group(1) not in IMAGE_TYPES:
        raise ValueError("Pick a PNG, JPG, WebP or GIF image.")
    raw = base64.b64decode(match.group(2))
    if len(raw) > 25 * 1024 * 1024:
        raise ValueError("That image is over 25 MB.")
    MAPS_DIR.mkdir(parents=True, exist_ok=True)
    for old in MAPS_DIR.glob(f"{int(appid)}.*"):
        old.unlink(missing_ok=True)
    name = f"{int(appid)}.{IMAGE_TYPES[match.group(1)]}"
    (MAPS_DIR / name).write_bytes(raw)
    return name


def image_path(appid: int):
    files = MAPS_DIR.glob(f"{int(appid)}.*")
    return next((p for p in files if p.suffix.lower()[1:] in IMAGE_TYPES.values()), None)
