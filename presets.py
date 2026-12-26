"""Presets: a whole setup (style, popups and layout) to save, switch to or share.

A preset is DATA/presets/<id>.json, with the background picture next to it. Only what PARTS names
goes in, so never a key, a profile or anything about your games. Files from someone else are
cleaned the same way when they come in.
"""

from __future__ import annotations

import base64
import binascii
import json
import math
import mimetypes
import re
import secrets
import threading
import time
from pathlib import Path

import backend
import ownart
import ownpopup
import ui_style

# What each part holds: choices the page keeps (view.json) and settings.
PARTS = {
    "style": {
        "view": ("popped.style", "popped.css"),
        "settings": ("theme", "text_size", "full_text", "nav_sounds", "menu_sounds"),
    },
    "popups": {
        "view": (),
        "settings": (
            *("notify.style", "notify.position", "notify.scale", "notify.volume"),
            *("notify.duration", "notify.gold_below", "notify.silver_below", "notify.rare_below"),
            *("notify.show_rarity", "notify.gamerscore", "notify.xbox_color", "rarity"),
            "own_popups",
        ),
    },
    "layout": {
        "view": (
            *("shelf.home", "shelf.tabs", "shelf.side", "shelf.views", "shelf.ach"),
            *("shelf.achView", "shelf.coverW", "shelf.libGroup", "shelf.show"),
        ),
        "settings": (
            *("shelves", "home_feed", "home_almost", "start_page", "companion.mode"),
            *("companion.tabs", "companion.tabs_off", "companion.side", "companion.align"),
            *("companion.width", "companion.height", "companion.opacity", "companion.solid"),
        ),
    },
}
NOT_SHARED = {"text_size", "full_text", "notify.volume"}  # These fit your screen and your ears.
STYLES = ("steam", "ps3", "ps4", "ps5", "x360", "xone", "xseries")
CORNERS = [f"{a}-{b}" for a in ("top", "bottom") for b in ("left", "center", "right")]
CHOICES = {
    "theme": ("dark", "light", "system"),
    "text_size": backend.TEXT_SIZES,
    "full_text": backend.FULL_TEXT_SIZES,
    "notify.style": STYLES,
    "notify.position": ("default", *CORNERS),
    "home_feed": ("news", "changelogs"),
    "companion.mode": ("auto", "window", "overlay", "panel"),
}
LIMITS = {
    "notify.scale": (0.6, 1.6),
    "notify.volume": (0, 1),
    "notify.duration": (2, 20),
    "notify.gold_below": (0, 100),
    "notify.silver_below": (0, 100),
    "notify.rare_below": (0, 100),
}
BEFORE = "_before"  # What you had before the last switch.
MOST = 50
MAX_TEXT = 30 * 1024 * 1024  # A file with its picture.
ID = re.compile(r"[0-9a-f]{12}$")
LOCK = threading.RLock()


class BadPreset(Exception):
    """The message is shown to the user."""


# ---------------- reading and checking ----------------
def _get(settings: dict, path: str):
    for key in path.split("."):
        settings = settings.get(key) if isinstance(settings, dict) else None
    return settings


def _plain(value, depth=0):
    """Data from a file without the characters HTML is made of."""
    if isinstance(value, str):
        return re.sub(r'[<>"`\x00-\x1f]', "", value)[:200]
    if isinstance(value, list) and depth < 8:
        return [_plain(x, depth + 1) for x in value[:500]]
    if isinstance(value, dict) and depth < 8:
        return {_plain(str(k)): _plain(v, depth + 1) for k, v in list(value.items())[:500]}
    return value if isinstance(value, (bool, int, float)) or value is None else None


def _view_value(key: str, value) -> str | None:
    """One kept choice. None: the normal one."""
    if not isinstance(value, str) or len(value) >= 50_000:
        return None
    if key == "popped.css":
        return value  # The page cleans it every time it's used (P.cleanCss).
    if key in ("shelf.achView", "shelf.coverW", "shelf.libGroup", "shelf.show"):
        return value if re.fullmatch(r"[\w.-]{1,40}", value) else None
    try:
        data = _plain(json.loads(value))
    except (ValueError, RecursionError):
        return None
    if key == "shelf.views":
        data = [
            x
            for x in (data if isinstance(data, list) else [])
            if isinstance(x, dict)
            and re.fullmatch(r"[\w-]{1,40}", str(x.get("id") or ""))
            and isinstance(x.get("name"), str)
            and isinstance(x.get("f"), dict)
        ]
        return json.dumps(data, ensure_ascii=False) if data else None
    if not isinstance(data, dict):
        return None
    if isinstance(data.get("names"), dict):
        data["names"] = {k: str(v)[:40] for k, v in data["names"].items() if v}
    return json.dumps(data, ensure_ascii=False)


def _setting(path: str, value):
    """A setting that fits, or None."""
    normal = _get(_normal(), path)
    if (
        path == "notify.style"
        and isinstance(value, str)
        and re.fullmatch(r"own-[0-9a-f]{8}", value)
    ):
        return value
    if path == "own_popups":
        held = {"own_popups": value}
        ownpopup.clean_all(held)
        return held["own_popups"]
    if path in CHOICES:
        fits = isinstance(value, (str, int)) and not isinstance(value, bool)
        return value if fits and value in CHOICES[path] else None
    if isinstance(normal, bool):
        return value if isinstance(value, bool) else None
    if isinstance(normal, (int, float)):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return None
        if not math.isfinite(value):
            return None
        low, high = LIMITS.get(path, (-1e6, 1e6))
        return min(high, max(low, value))
    if path == "notify.xbox_color":
        return value if re.fullmatch(r"#[0-9a-fA-F]{6}", str(value)) else None
    if path == "start_page":
        return value if re.fullmatch(r"[\w/-]{1,60}", str(value)) else None
    return _plain(value) if isinstance(value, type(normal)) else None


def _normal() -> dict:
    import notifier

    return {**backend.DEFAULT_SETTINGS, "notify": notifier.DEFAULT_NOTIFY}


def clean(data) -> dict:
    """A preset with only what belongs in one."""
    data = data if isinstance(data, dict) else {}
    out: dict = {"name": " ".join(str(_plain(data.get("name") or "")).split())[:40] or "My setup"}
    for part, has in PARTS.items():
        raw = data.get(part)
        if not isinstance(raw, dict):
            continue
        view = raw.get("view") if isinstance(raw.get("view"), dict) else {}
        settings = raw.get("settings") if isinstance(raw.get("settings"), dict) else {}
        found = {k: _setting(k, settings[k]) for k in has["settings"] if k in settings}
        out[part] = {
            "view": {k: _view_value(k, view.get(k)) for k in has["view"]},
            "settings": {k: v for k, v in found.items() if v is not None},
        }
    return out


def capture(b, name: str, parts, view) -> dict:
    """Your setup as it is now."""
    view = view if isinstance(view, dict) else {}
    out = {"name": name}
    for part in PARTS:
        if part in parts:
            out[part] = {
                "view": {k: view.get(k) for k in PARTS[part]["view"]},
                "settings": {k: _get(b.settings, k) for k in PARTS[part]["settings"]},
            }
    return clean(out)


# ---------------- files ----------------
def folder() -> Path:
    return backend.DATA / "presets"


def _file(pid) -> Path:
    if pid != BEFORE and not ID.match(str(pid)):
        raise BadPreset("This preset isn't there any more.")
    return folder() / f"{pid}.json"


def picture(pid) -> Path | None:
    path = _file(pid)
    return next((f for f in map(path.with_suffix, ownart.EXTS) if f.exists()), None)


def load(pid) -> dict:
    data = backend.load_json(_file(pid), None)
    if not isinstance(data, dict):
        raise BadPreset("This preset isn't there any more.")
    info = {k: data.get(k) for k in ("at", "theirs")}
    return {**clean(data), "at": info["at"] or 0, "theirs": info["theirs"] is True}


def every() -> list[tuple[str, dict]]:
    """Every preset, in the order you made them."""
    out = []
    for path in folder().glob("*.json") if folder().is_dir() else []:
        if ID.match(path.stem):
            try:
                out.append((path.stem, load(path.stem)))
            except BadPreset:
                continue
    return sorted(out, key=lambda x: x[1]["at"] if isinstance(x[1]["at"], (int, float)) else 0)


def _background_from(preset: dict) -> str:
    try:
        return str((json.loads(preset["style"]["view"]["popped.style"])["bg"] or {})["from"])
    except (KeyError, TypeError, ValueError):
        return ""


def store(pid: str, preset: dict, raw: bytes | None) -> None:
    """Saves a preset and its picture (raw)."""
    try:
        folder().mkdir(parents=True, exist_ok=True)
        for ext in ownart.EXTS:
            _file(pid).with_suffix(ext).unlink(missing_ok=True)
        if raw:
            _file(pid).with_suffix(ownart.extension(raw) or ".png").write_bytes(raw)
        backend.save_json(_file(pid), preset)
    except OSError as error:
        why = error.strerror or error
        raise BadPreset(f"Something went wrong when saving the preset ({why}).") from None


def _picture_now(preset: dict) -> bytes | None:
    path = ui_style.background() if _background_from(preset) == "file" else None
    return path.read_bytes() if path else None


def remove(pid) -> None:
    for path in (_file(pid), picture(pid)):
        if path:
            path.unlink(missing_ok=True)


# ---------------- switching ----------------
def _views(now, new) -> str | None:
    """Saved views of both: switching never loses one you made later."""

    def read(value):
        try:
            data = json.loads(value or "[]")
        except ValueError:
            data = []
        return [x for x in data if isinstance(x, dict)] if isinstance(data, list) else []

    mine, theirs = read(now), read(new)
    ids = {x.get("id") for x in theirs}
    both = [x for x in mine if x.get("id") not in ids] + theirs
    return json.dumps(both, ensure_ascii=False) if both else None


def use(b, pid, preset: dict, view: dict) -> dict:
    """Applies a preset. Returns the kept choices that change, for the page."""
    saved = picture(pid)
    if saved and _background_from(preset) == "file":
        try:
            ui_style.save_background(saved.read_bytes())
        except ownart.BadArt as error:
            raise BadPreset(str(error)) from None
    changes: dict = {}
    for part in PARTS:
        has = preset.get(part)
        if not has:
            continue
        changes.update(has["view"])
        for path, value in has["settings"].items():
            if path == "own_popups" and pid != BEFORE:  # Added to yours, never in place of them.
                value = {**(b.settings.get("own_popups") or {}), **value}
            *above, last = path.split(".")
            target = b.settings
            for key in above:
                target = target.setdefault(key, {})
            target[last] = value
    if "shelf.views" in changes and pid != BEFORE:
        changes["shelf.views"] = _views(view.get("shelf.views"), changes["shelf.views"])
    b.clean_settings()
    b.save_settings()
    if "companion_layout" in b.ui_hooks:
        threading.Thread(target=b.ui_hooks["companion_layout"], daemon=True).start()
    if "style" in preset and b.ui_hooks.get("text_size"):
        b.ui_hooks["text_size"]()
    return changes


def _same(preset: dict, now: dict) -> bool:
    """Whether this preset is what's on now."""

    def plain(value):
        try:
            return json.loads(value) if isinstance(value, str) else value
        except ValueError:
            return value

    def parts(data, part):
        view = {k: plain(v) for k, v in data[part]["view"].items() if k != "shelf.views"}
        return view, data[part]["settings"]

    names = [p for p in PARTS if p in preset]
    for part in names:
        (view, settings), (view2, settings2) = parts(preset, part), parts(now, part)
        if view != view2 or any(settings2.get(k) != v for k, v in settings.items()):
            return False
    return bool(names)


# ---------------- sharing ----------------
def for_others(preset: dict) -> dict:
    """Without what only fits this PC or names your Steam collections."""
    out = json.loads(json.dumps(clean(preset)))
    for part in PARTS:
        for path in NOT_SHARED:
            out.get(part, {}).get("settings", {}).pop(path, None)
    for design in (out.get("popups", {}).get("settings", {}).get("own_popups") or {}).values():
        design["sound"] = {
            k: "" if v == "file" else v for k, v in design["sound"].items()
        }  # Sound files stay here.
    sounds = out.get("style", {}).get("settings", {}).get("menu_sounds")
    if sounds:  # The sound files themselves stay here.
        sounds["from"] = {k: v for k, v in (sounds.get("from") or {}).items() if v != "file"}
    layout = out.get("layout")
    if layout:
        shelves = layout["settings"].get("shelves") or []
        layout["settings"]["shelves"] = [
            x for x in shelves if isinstance(x, dict) and x.get("type") != "collection"
        ]

        def without(value):
            def yours(x):
                return isinstance(x, str) and x.startswith(("c:", "shelf:collection"))

            if isinstance(value, dict):
                return {k: without(v) for k, v in value.items() if not yours(k) and k != "coll"}
            return [without(x) for x in value if not yours(x)] if isinstance(value, list) else value

        for key, value in layout["view"].items():
            if value and value[0] in "[{":
                layout["view"][key] = json.dumps(without(json.loads(value)), ensure_ascii=False)
    return out


def read_file(text) -> tuple[dict, bytes | None]:
    """Someone's .poppedpreset file."""
    if len(str(text)) > MAX_TEXT:
        raise BadPreset("This file is too big.")
    try:
        data = json.loads(str(text))
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict) or data.get("popped_preset") != 1:
        raise BadPreset("That doesn't look like a Popped preset.")
    preset = for_others(data)
    if not any(p in preset for p in PARTS):
        raise BadPreset("There's nothing in this preset that Popped can use.")
    raw = None
    if data.get("image") and "style" in preset:
        try:
            raw = base64.b64decode(str(data["image"]).rpartition(",")[2], validate=True)
        except (ValueError, binascii.Error):
            raw = None
        if raw and (not ownart.extension(raw) or len(raw) > ui_style.MAX_SIZE):
            raw = None
    if not raw and _background_from(preset) == "file":
        style = json.loads(preset["style"]["view"]["popped.style"])
        preset["style"]["view"]["popped.style"] = json.dumps({**style, "bg": None})
    return preset, raw


def save_file(preset: dict, image: Path | None) -> Path:
    data = {"popped_preset": 1, **for_others(preset)}
    if image:
        kind = mimetypes.guess_type(image.name)[0] or "image/webp"
        data["image"] = f"data:{kind};base64,{base64.b64encode(image.read_bytes()).decode()}"
    target = backend.downloads_dir() / "Popped"
    target.mkdir(parents=True, exist_ok=True)
    stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", data["name"]).strip(" .") or "My setup"
    path, n = target / f"{stem}.poppedpreset", 2
    while path.exists():
        path, n = target / f"{stem} ({n}).poppedpreset", n + 1
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return path


def answers(fn):
    """BadPreset and disk errors become a message. Keeps the argument names for pywebview."""

    def run(*args):
        try:
            with LOCK:
                return {"ok": True, **(fn(*args) or {})}
        except BadPreset as error:
            return {"ok": False, "message": str(error)}
        except OSError as error:
            why = error.strerror or error
            return {"ok": False, "message": f"Something went wrong with this preset ({why})."}

    return run


class PresetsApi:
    """What the UI calls: presets. `view` is what the page keeps."""

    _b: backend.Backend

    def presets(self, view=None):
        now = capture(self._b, "", PARTS, view)
        items = [
            {
                "id": pid,
                "name": preset["name"],
                "parts": [p for p in PARTS if p in preset],
                "style": (preset.get("style") or {}).get("view", {}).get("popped.style"),
                "mode": (preset.get("style") or {}).get("settings", {}).get("theme"),
                "popup": (preset.get("popups") or {}).get("settings", {}).get("notify.style"),
                "theirs": preset["theirs"],
                "on": _same(preset, now),
            }
            for pid, preset in every()
        ]
        return {"items": items, "before": _file(BEFORE).exists()}

    def preset_save(self, name, parts, view, pid=None):
        """A new preset, or what's on now into one you have."""
        b = self._b

        def save():
            old = load(pid) if pid else None
            if not old and len(every()) >= MOST:
                raise BadPreset(f"You have {MOST} presets. Delete one first.")
            wanted = [p for p in PARTS if p in (old or parts or [])]
            if not wanted:
                raise BadPreset("Pick at least one part.")
            preset = capture(b, old["name"] if old else name, wanted, view)
            new = pid or secrets.token_hex(6)
            at = old["at"] if old else time.time()
            store(new, {**preset, "at": at}, _picture_now(preset))
            return {"id": new}

        return answers(save)()

    def preset_use(self, pid, view):
        """Switches. What you had is kept for preset_undo."""
        b = self._b

        def switch():
            preset = load(pid)
            before = capture(b, "Before", PARTS, view)
            store(BEFORE, before, _picture_now(before))
            return {"view": use(b, pid, preset, view or {}), "theirs": preset["theirs"]}

        return answers(switch)()

    def preset_undo(self):
        """Back to what you had before the last switch."""
        b = self._b

        def back():
            changes = use(b, BEFORE, load(BEFORE), {})
            remove(BEFORE)
            return {"view": changes}

        return answers(back)()

    def preset_change(self, pid, what, value=None):
        """rename, keep (a preset from someone else that you like) or delete."""

        def change():
            preset = load(pid)
            if what == "delete":
                return remove(pid)
            if what == "rename":
                preset["name"] = clean({"name": value})["name"]
            elif what == "keep":
                preset["theirs"] = False
            return backend.save_json(_file(pid), preset)

        return answers(change)()

    def preset_share(self, pid):
        return answers(lambda: {"path": str(save_file(load(pid), picture(pid)))})()

    def preset_open(self, text):
        """Adds someone's file to your presets. Nothing changes until you use it."""

        def add():
            preset, raw = read_file(text)
            if len(every()) >= MOST:
                raise BadPreset(f"You have {MOST} presets. Delete one first.")
            pid = secrets.token_hex(6)
            store(pid, {**preset, "at": time.time(), "theirs": True}, raw)
            return {"id": pid, "name": preset["name"]}

        return answers(add)()
