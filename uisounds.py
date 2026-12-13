"""Menu sounds and the notification sound: Popped's own, Steam's from your Steam install, your own file, or none.

Popped's own sounds are made by the page (the look's palette). Steam's files are only read, never copied.
"""

from __future__ import annotations

import base64
import mimetypes
from pathlib import Path

import backend
import desktop

# Every sound, with Steam's file for it.
STEAM = {
    "select": "deck_ui_default_activation.wav",
    "page": "deck_ui_tab_transition_01.wav",
    "back": "deck_ui_navigation.wav",
    "open": "deck_ui_show_modal.wav",
    "close": "deck_ui_hide_modal.wav",
    "on": "deck_ui_switch_toggle_on.wav",
    "off": "deck_ui_switch_toggle_off.wav",
    "alert": "desktop_toast_default.wav",
}
SOURCES = ("popped", "steam", "file", "none")  # "popped" means Windows' own sound for "alert".


def clean(value) -> dict:
    """The menu_sounds setting, without anything that isn't a sound."""
    value = value if isinstance(value, dict) else {}
    volume, chosen = value.get("volume"), value.get("from")
    number = isinstance(volume, (int, float)) and not isinstance(volume, bool) and 0 <= volume <= 1
    chosen = chosen if isinstance(chosen, dict) else {}
    return {
        "volume": volume if number else 0.5,
        "from": {k: v for k, v in chosen.items() if k in STEAM and v in SOURCES},
    }


def folder() -> Path:
    return backend.DATA / "sounds" / "menu"


def steam_file(kind: str) -> Path | None:
    found = desktop._steam_sounds_dir()
    path = found / STEAM[kind] if found else None
    return path if path and path.exists() else None


def source(settings: dict, kind: str) -> str:
    return (settings.get("menu_sounds") or {}).get("from", {}).get(kind, "popped")


def data_url(kind: str, chosen: str) -> str:
    """The chosen file as a data: address. "" when Popped's (or Windows') own sound plays."""
    path = None
    if chosen == "steam":
        path = steam_file(kind)
    elif chosen == "file":
        path = desktop._sound_file(folder(), kind)
    if not path:
        return ""
    try:
        encoded = base64.b64encode(path.read_bytes()).decode()
    except OSError:
        return ""
    return f"data:{mimetypes.guess_type(path.name)[0] or 'audio/mpeg'};base64,{encoded}"


class SoundsApi:
    """What the UI calls: menu sounds."""

    def menu_sounds(self):
        """Which sounds have Steam's version and which have your own file."""
        return {
            "steam": [k for k in STEAM if steam_file(k)],
            "files": [k for k in STEAM if desktop._sound_file(folder(), k)],
        }

    def menu_sound(self, kind, chosen):
        return data_url(kind, chosen) if kind in STEAM else ""

    def set_menu_sound(self, kind, filename, b64):
        if kind not in STEAM:
            return {"ok": False, "message": "Unknown sound."}
        return desktop.save_sound(folder(), kind, filename, b64)
