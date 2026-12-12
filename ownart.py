"""Your own art for a game: a cover, background, logo, icon or wide picture, from a file or
SteamGridDB. Saved in data/own-art/<appid>/<kind>.<ext>, and the art server uses it first."""

from __future__ import annotations

import base64
import binascii
from pathlib import Path
from urllib.parse import urlparse

import requests

import backend

FOLDER = backend.DATA / "own-art"
KINDS = ("cover", "hero", "logo", "header", "icon")
EXTS = (".png", ".jpg", ".webp", ".gif")
MAX_SIZE = 20 * 1024 * 1024
SGDB = "https://www.steamgriddb.com/api/v2"
SOURCES = {
    "cover": ("grids", {"dimensions": "600x900,342x482,660x930"}),
    "header": ("grids", {"dimensions": "460x215,920x430"}),
    "hero": ("heroes", {}),
    "logo": ("logos", {}),
    "icon": ("icons", {"mimes": "image/png"}),
}


class BadArt(Exception):
    """The message is shown to the user."""


def check(appid, kind) -> tuple[int, str]:
    if kind not in KINDS or not str(appid).isdigit() or int(appid) <= 0:
        raise BadArt("Something went wrong when finding this game.")
    return int(appid), kind


def extension(raw: bytes) -> str:
    """What kind of picture it really is, whatever the file is called."""
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ".webp"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    return ""


def find(appid: int, kind: str) -> Path | None:
    base = FOLDER / str(appid) / kind
    return next((p for ext in EXTS if (p := base.with_suffix(ext)).exists()), None)


def every() -> dict:
    """{appid: {kind: version}}. The version changes with the picture."""
    out: dict[str, dict[str, int]] = {}
    for path in FOLDER.glob("*/*"):
        if path.stem in KINDS and path.suffix in EXTS and path.parent.name.isdigit():
            out.setdefault(path.parent.name, {})[path.stem] = path.stat().st_mtime_ns // 1_000_000
    return out


def save(appid: int, kind: str, raw: bytes) -> None:
    ext = extension(raw)
    if not ext:
        raise BadArt("Pick a PNG, JPG, WebP or GIF picture.")
    if len(raw) > MAX_SIZE:
        raise BadArt("That picture is over 20 MB.")
    target = (FOLDER / str(appid) / kind).with_suffix(ext)
    target.parent.mkdir(parents=True, exist_ok=True)
    fresh = target.with_suffix(".tmp")
    try:
        fresh.write_bytes(raw)
        fresh.replace(target)
        for other in EXTS:
            if other != ext:
                target.with_suffix(other).unlink(missing_ok=True)
    except OSError:
        raise BadArt("Something went wrong when saving the picture.") from None


def clear(appid: int, kind: str) -> None:
    for ext in EXTS:
        (FOLDER / str(appid) / kind).with_suffix(ext).unlink(missing_ok=True)


def from_sgdb(url) -> bool:
    try:
        parts = urlparse(str(url or ""))
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and (
        host == "steamgriddb.com" or host.endswith(".steamgriddb.com")
    )


def options(appid: int, kind: str, key: str, page: int) -> dict:
    """Pictures on SteamGridDB for one game, best first, 50 a page."""
    endpoint, extra = SOURCES[kind]
    try:
        r = backend.session.get(
            f"{SGDB}/{endpoint}/steam/{appid}",
            timeout=20,
            headers={"Authorization": f"Bearer {key}"},
            params={**extra, "nsfw": "false", "humor": "false", "types": "static", "page": page},
        )
        data = r.json() if r.status_code == 200 else {}
    except (requests.RequestException, ValueError):
        raise BadArt("SteamGridDB didn't answer. Try again in a moment.") from None
    if r.status_code == 401:
        raise BadArt("SteamGridDB didn't accept your API key.")
    if r.status_code not in (200, 404):  # 404: it doesn't know this game.
        raise BadArt("SteamGridDB didn't answer. Try again in a moment.")
    found = data.get("data") or []
    items = [
        {
            "url": x["url"],
            "thumb": x["thumb"] if from_sgdb(x.get("thumb")) else x["url"],
            "by": str((x.get("author") or {}).get("name") or ""),
            "size": f"{x.get('width')}x{x.get('height')}" if x.get("width") else "",
        }
        for x in found
        if isinstance(x, dict) and from_sgdb(x.get("url"))
    ]
    limit = data.get("limit") or 50
    return {"items": items, "more": (page + 1) * limit < (data.get("total") or 0)}


class OwnArtApi:
    """What the UI calls: your own art."""

    _b: backend.Backend

    def _art(self, change):
        try:
            change()
        except BadArt as error:
            return {"ok": False, "message": str(error)}
        return {"ok": True, "own_art": every()}

    def set_art(self, appid, kind, b64):
        """Your own picture from a file."""

        def change():
            game, what = check(appid, kind)
            if len(b64 or "") > MAX_SIZE * 1.4:
                raise BadArt("That picture is over 20 MB.")
            try:
                raw = base64.b64decode(b64 or "", validate=True)
            except (ValueError, TypeError, binascii.Error):
                raise BadArt("Something went wrong when reading this file.") from None
            save(game, what, raw)

        return self._art(change)

    def choose_art(self, appid, kind, url):
        """A picture from SteamGridDB."""

        def change():
            game, what = check(appid, kind)
            if not from_sgdb(url):
                raise BadArt("Something went wrong when finding this picture.")
            try:
                r = backend.session.get(url, timeout=60)
            except requests.RequestException:
                r = None
            if r is None or r.status_code != 200:
                raise BadArt("Something went wrong when downloading this picture.")
            save(game, what, r.content)

        return self._art(change)

    def clear_art(self, appid, kind):
        return self._art(lambda: clear(*check(appid, kind)))

    def art_options(self, appid, kind, page=0):
        key = (self._b.settings.get("sgdb_key") or "").strip()
        if not key:
            return {"need_key": True, "items": []}
        try:
            game, what = check(appid, kind)
            return options(game, what, key, max(0, int(page or 0)))
        except BadArt as error:
            return {"error": str(error), "items": []}
