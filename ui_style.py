"""Your own style: the background picture, the fonts on this PC and theme files.

The colours, font and spacing themselves are kept by the page (ui/core/style.js).
"""

from __future__ import annotations

import base64
import binascii
import ctypes
import json
import mimetypes
import re
import sys
from ctypes import wintypes
from functools import lru_cache
from pathlib import Path

import backend
import ownart

MAX_SIZE = 20 * 1024 * 1024
MAX_STYLE = 100_000


def background() -> Path | None:
    files = (backend.DATA / f"background{ext}" for ext in ownart.EXTS)
    return next((f for f in files if f.exists()), None)


def version() -> int:
    """Changes with the picture. 0: there is none."""
    path = background()
    return path.stat().st_mtime_ns // 1_000_000 if path else 0


def save_background(raw: bytes) -> None:
    ext = ownart.extension(raw)
    if not ext:
        raise ownart.BadArt("Pick a PNG, JPG, WebP or GIF picture.")
    if len(raw) > MAX_SIZE:
        raise ownart.BadArt("That picture is over 20 MB.")
    target = backend.DATA / f"background{ext}"
    fresh = target.with_suffix(".tmp")
    try:
        fresh.write_bytes(raw)
        fresh.replace(target)
        for other in ownart.EXTS:
            if other != ext:
                target.with_suffix(other).unlink(missing_ok=True)
    except OSError:
        raise ownart.BadArt("Something went wrong when saving the picture.") from None


class LogFont(ctypes.Structure):
    _fields_ = [
        ("numbers", wintypes.LONG * 5),
        ("flags", wintypes.BYTE * 8),  # The 4th is the character set.
        ("name", wintypes.WCHAR * 32),
    ]


@lru_cache(maxsize=1)
def fonts() -> list[str]:
    """Names of the fonts on this PC, without symbol fonts."""
    if sys.platform != "win32":
        return []
    found: set[str] = set()
    callback = ctypes.WINFUNCTYPE(
        ctypes.c_int, ctypes.POINTER(LogFont), ctypes.c_void_p, wintypes.DWORD, wintypes.LPARAM
    )

    def add(font, _metrics, _kind, _param):
        info = font.contents
        if info.flags[3] != 2 and not info.name.startswith("@"):  # 2: symbols. @: vertical text.
            found.add(info.name)
        return 1

    user32, gdi32 = ctypes.WinDLL("user32"), ctypes.WinDLL("gdi32")
    user32.GetDC.argtypes, user32.GetDC.restype = (wintypes.HWND,), wintypes.HDC
    user32.ReleaseDC.argtypes = (wintypes.HWND, wintypes.HDC)
    gdi32.EnumFontFamiliesExW.argtypes = (
        wintypes.HDC,
        ctypes.POINTER(LogFont),
        callback,
        wintypes.LPARAM,
        wintypes.DWORD,
    )
    wanted = LogFont()
    wanted.flags[3] = 1  # Every character set.
    screen = user32.GetDC(None)
    try:
        gdi32.EnumFontFamiliesExW(screen, ctypes.byref(wanted), callback(add), 0, 0)
    finally:
        user32.ReleaseDC(None, screen)
    return sorted(found, key=str.lower)


class StyleApi:
    """What the UI calls: your own style."""

    def list_fonts(self):
        return fonts()

    def set_background(self, b64):
        """Your own picture. Also takes a data: address (from a theme file)."""
        text = str(b64 or "").rpartition(",")[2]
        try:
            if len(text) > MAX_SIZE * 1.4:
                raise ownart.BadArt("That picture is over 20 MB.")
            try:
                raw = base64.b64decode(text, validate=True)
            except (ValueError, binascii.Error):
                raise ownart.BadArt("Something went wrong when reading this file.") from None
            save_background(raw)
        except ownart.BadArt as error:
            return {"ok": False, "message": str(error)}
        return {"ok": True, "version": version()}

    def clear_background(self):
        for ext in ownart.EXTS:
            (backend.DATA / f"background{ext}").unlink(missing_ok=True)
        return True

    def save_theme(self, theme):
        """A theme file in Downloads, with your background picture inside."""
        theme = dict(theme or {})
        if len(json.dumps(theme)) > MAX_STYLE:
            return {"ok": False, "message": "This theme is too big to save."}
        name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", str(theme.get("name") or "")).strip(" .")[:60]
        theme.pop("image", None)
        picture = background()
        try:
            if (theme.get("bg") or {}).get("from") == "file" and picture:
                kind = mimetypes.guess_type(picture.name)[0] or "image/webp"
                data = base64.b64encode(picture.read_bytes()).decode()
                theme["image"] = f"data:{kind};base64,{data}"
            folder = backend.downloads_dir() / "Popped"
            folder.mkdir(parents=True, exist_ok=True)
            stem = name or "My theme"
            path, n = folder / f"{stem}.poppedtheme", 2
            while path.exists():
                path, n = folder / f"{stem} ({n}).poppedtheme", n + 1
            path.write_text(json.dumps(theme, ensure_ascii=False), encoding="utf-8")
        except OSError as error:
            why = error.strerror or error
            return {"ok": False, "message": f"Something went wrong when saving the theme ({why})."}
        return {"ok": True, "path": str(path)}
