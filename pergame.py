"""Your own choices for one game: its name, its difficulty and its popups."""

from __future__ import annotations

import re
from pathlib import Path

import backend
import desktop

LEVELS = ("easy", "moderate", "hard", "brutal")
SOUND_KINDS = ("unlock", "complete")


def clean_name(name) -> str:
    return " ".join(str(name or "").split())[:120].strip()


def clean(user: dict) -> None:
    """Drops broken entries from your data."""
    names = {k: clean_name(v) for k, v in user["names"].items() if isinstance(v, str)}
    user["names"] = {k: v for k, v in names.items() if str(k).isdigit() and v}
    own = re.compile(r"own-[0-9a-f]{8}$")
    for key, allowed in (("diffs", LEVELS), ("popup_styles", desktop.SOUND_STYLES)):
        user[key] = {
            k: v
            for k, v in user[key].items()
            if str(k).isdigit()
            and isinstance(v, str)
            and (v in allowed or (key == "popup_styles" and own.fullmatch(v)))
        }


def sound_folder(appid: int) -> Path:
    return backend.DATA / "sounds" / "games" / str(int(appid))


def game_sound(appid: int, completion: bool) -> Path | None:
    return desktop._sound_file(sound_folder(appid), SOUND_KINDS[completion]) if appid else None


class PerGamePart(backend.BackendPart):
    def apply_names(self, rows: list[dict]) -> None:
        """Puts your own names on games. Steam's name stays in steam_name."""
        mine = self.user["names"]
        for row in rows:
            real = row.get("name", "")
            if row.get("steam_name") and real == row.get("own_name"):
                real = row["steam_name"]
            row.pop("steam_name", None)
            row.pop("own_name", None)
            own = mine.get(str(row.get("appid")))
            if own and own != real:
                row.update(name=own, own_name=own, steam_name=real)
            else:
                row["name"] = real

    def real_name(self, appid: int) -> str:
        """Steam's own name, for searches on other sites."""
        game = self._games_by_id.get(int(appid)) or {}
        store = self.store.get(str(int(appid))) or {}
        if not game:  # Games without achievements are only in owned.
            game = next((g for g in self.lib.get("owned", []) if g.get("appid") == int(appid)), {})
        return game.get("steam_name") or game.get("name") or store.get("name") or ""

    def with_own_names(self, rows: list[dict]) -> list[dict]:
        mine = self.user["names"]
        return [{**r, "name": mine.get(str(r["appid"])) or r["name"]} for r in rows]

    def own_difficulty(self, appid: int, pct):
        """Your own difficulty and a % that fits it, so sorting follows it."""
        own = self.user["diffs"].get(str(appid))
        if not own:
            return None, pct
        d = self.settings["diff"]
        low, high = {
            "easy": (d["easy"], 100.0),
            "moderate": (d["moderate"], d["easy"]),
            "hard": (d["hard"], d["moderate"]),
            "brutal": (0.0, d["hard"]),
        }[own]
        inside = pct is not None and low <= pct and (pct < high or own == "easy")
        return own, pct if inside else round((low + high) / 2, 2)


class PerGameApi:
    """What the UI calls: your own name, difficulty and popups for one game."""

    _b: backend.Backend

    def _put(self, key: str, appid, value) -> None:
        choices = self._b.user[key]
        if value:
            choices[str(int(appid))] = value
        else:
            choices.pop(str(int(appid)), None)
        self._b.save_user()

    def set_name(self, appid, name=""):
        """Your own name for a game. An empty one brings Steam's back."""
        b = self._b
        own = clean_name(name)
        self._put("names", appid, "" if own == b.real_name(int(appid)) else own)
        b.apply_names(b.lib.get("games", []))
        b.apply_names(b.lib.get("owned", []))
        shown = next((o["name"] for o in b.lib.get("owned", []) if o["appid"] == int(appid)), own)
        return {"name": shown}

    def set_difficulty(self, appid, level=None):
        self._put("diffs", appid, level if level in LEVELS else None)
        return True

    def game_popup(self, appid):
        """How popups look and sound for one game."""
        user = self._b.user
        files = {kind: desktop._sound_file(sound_folder(appid), kind) for kind in SOUND_KINDS}
        return {
            "on": int(appid) not in user["no_popups"],
            "style": user["popup_styles"].get(str(int(appid)), ""),
            "sounds": {kind: f.name if f else "" for kind, f in files.items()},
        }

    def set_popup_style(self, appid, style=""):
        import ownpopup

        self._put(
            "popup_styles", appid, style if ownpopup.is_style(self._b.settings, style) else None
        )
        return True

    def set_game_sound(self, appid, kind, filename="", b64=""):
        """Your own sound for one game. Without a file it goes back to the normal one."""
        if kind not in SOUND_KINDS:
            return {"ok": False, "message": "Unknown sound."}
        folder = sound_folder(appid)
        if not b64:
            desktop._clear_sound(folder, kind)
            return {"ok": True}
        return desktop.save_sound(folder, kind, filename, b64)

    def preview_game_popup(self, appid, kind="unlock"):
        n = self._b.notifier
        return n.preview_game(int(appid), kind == "complete") if n else None
