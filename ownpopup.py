"""Your own popup designs: stored in settings, drawn by overlay.html on top of a real style or from nothing."""

import base64
import binascii
import json
import re
import secrets
from pathlib import Path

import backend
import desktop

BASES = (*desktop.SOUND_STYLES, "blank")
KEYS = ("common", "uncommon", "rare", "done")  # Accent and sound per tier.
ICONS = ("square", "soft", "round", "framed", "none")
ANIMS = ("slide", "fade", "pop", "none")
CHIMES = (*desktop.SOUND_STYLES, "file", "none")
FONTS_MAX = 60
MOST = 30  # Designs.
LINES_MAX = 4
ID = re.compile(r"[0-9a-f]{8}$")
HEX = re.compile(r"#[0-9a-fA-F]{6}$")
SOUND_EXTS = ("mp3", "wav", "ogg", "m4a")


def style_id(pid: str) -> str:
    return "own-" + pid


def design_of(settings: dict, style) -> dict | None:
    """The design behind "own-<id>", if it's one of yours."""
    if not isinstance(style, str) or not style.startswith("own-"):
        return None
    return (settings.get("own_popups") or {}).get(style[4:])


def is_style(settings: dict, style) -> bool:
    return style in desktop.SOUND_STYLES or design_of(settings, style) is not None


def text(value, most: int) -> str:
    return " ".join(re.sub(r'[<>"]', "", str(value or "")).split())[:most]


def number(value, low, high, default):
    try:
        n = float(value)
    except (TypeError, ValueError):
        return default
    return default if n != n else round(min(high, max(low, n)))


def colour(value) -> str:
    return value if isinstance(value, str) and HEX.fullmatch(value) else ""


def clean(d) -> dict | None:
    """A design with only known keys and safe values. Empty values mean "the base style's own"."""
    if not isinstance(d, dict) or d.get("base") not in BASES:
        return None
    out = {
        "name": text(d.get("name"), 40) or "My popup",
        "base": d["base"],
        "bg": colour(d.get("bg")),
        "bg2": colour(d.get("bg2")),
        "border_color": colour(d.get("border_color")),
        "font": text(d.get("font"), FONTS_MAX),
        "radius": number(d.get("radius"), 0, 40, -1),
        "width": number(d.get("width"), 220, 560, 0),
        "border": number(d.get("border"), 0, 6, 0),
        "icon": d.get("icon") if d.get("icon") in ICONS else "",
        "icon_size": number(d.get("icon_size"), 24, 96, 0),
        "anim": d.get("anim") if d.get("anim") in ANIMS else "",
        "theirs": d.get("theirs") is True,  # Came from someone's file.
    }
    lines = []
    for line in d.get("lines") if isinstance(d.get("lines"), list) else []:
        if not isinstance(line, dict) or len(lines) >= LINES_MAX:
            continue
        lines.append(
            {
                "text": text(line.get("text"), 120),
                "size": number(line.get("size"), 9, 32, 0),
                "bold": bool(line.get("bold")),
                "color": colour(line.get("color")),
            }
        )
    out["lines"] = lines
    for key, allowed in (("accent", None), ("sound", CHIMES)):
        given = d.get(key) if isinstance(d.get(key), dict) else {}
        out[key] = {
            k: (
                colour(given.get(k))
                if allowed is None
                else given.get(k)
                if given.get(k) in allowed
                else ""
            )
            for k in KEYS
        }
    return out


def clean_all(settings: dict) -> None:
    given = settings.get("own_popups")
    good = {}
    for pid, d in (given if isinstance(given, dict) else {}).items():
        if len(good) < MOST and isinstance(pid, str) and ID.fullmatch(pid) and (c := clean(d)):
            good[pid] = c
    settings["own_popups"] = good


def new_id(settings: dict) -> str:
    while (pid := secrets.token_hex(4)) in (settings.get("own_popups") or {}):
        pass
    return pid


# ---------------- sharing ----------------
EXT = ".poppedpopup"
SOUND_MAX = 8 * 1024 * 1024
FILE_MAX = 48 * 1024 * 1024  # Four sounds of 8 MB as text, and the design.


class BadPopup(Exception):
    pass


def pack(pid: str, d: dict) -> tuple[dict, list]:
    """A design as a file, with your own sounds. Also the tiers whose sound was too big."""
    out = {"popped_popup": 1, "design": {k: v for k, v in d.items() if k != "theirs"}, "sounds": {}}
    big = []
    for key in KEYS:
        file = sound_file(pid, key)
        if not file or d["sound"].get(key) != "file":
            continue
        if file.stat().st_size > SOUND_MAX:
            big.append(key)
            out["design"]["sound"] = {**out["design"]["sound"], key: ""}
            continue
        out["sounds"][key] = {
            "name": file.name,
            "data": base64.b64encode(file.read_bytes()).decode(),
        }
    return out, big


def unpack(text) -> tuple[dict, dict]:
    """Someone's file: the design (cleaned) and its sounds {key: (file name, base64)}."""
    if len(str(text)) > FILE_MAX:
        raise BadPopup("This file is too big.")
    try:
        data = json.loads(str(text))
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict) or data.get("popped_popup") != 1:
        raise BadPopup("That doesn't look like a Popped popup design.")
    d = clean(data.get("design"))
    if not d:
        raise BadPopup("There's no popup design Popped can use in this file.")
    d["theirs"] = True
    sounds, given = {}, data.get("sounds") if isinstance(data.get("sounds"), dict) else {}
    for key in KEYS:
        s = given.get(key)
        ext = Path(str(s.get("name") if isinstance(s, dict) else "")).suffix.lower().lstrip(".")
        ok = d["sound"][key] == "file" and isinstance(s, dict) and ext in SOUND_EXTS
        if ok:
            try:
                ok = 0 < len(base64.b64decode(str(s.get("data")), validate=True)) <= SOUND_MAX
            except (ValueError, binascii.Error):
                ok = False
        if ok:
            sounds[key] = (f"{key}.{ext}", str(s["data"]))
        elif d["sound"][key] == "file":
            d["sound"][key] = ""  # Missing or broken: the style's own chime.
    return d, sounds


def file_name(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip(" .") or "My popup"


def key_for(tier: str) -> str:
    """Bronze, silver, gold, platinum (or normal, rare, complete) as common, uncommon, rare, done."""
    return {
        "silver": "uncommon",
        "gold": "rare",
        "rare": "rare",
        "platinum": "done",
        "complete": "done",
    }.get(tier, "common")


def sound_file(pid: str, key: str):
    folder = backend.DATA / "sounds" / style_id(pid)
    for ext in SOUND_EXTS:
        if (file := folder / f"{key}.{ext}").exists():
            return file
    return None


def dress(payload: dict, pid: str, d: dict, key: str) -> None:
    """Puts a design into a popup: the base style draws, the design changes it."""
    payload["design"] = d
    payload["acc"] = key
    chime = d["sound"].get(key) or ""
    if chime == "none":
        payload["sound"], payload["silent"] = "", True
    elif chime == "file":
        file = sound_file(pid, key)
        payload["sound"] = file.relative_to(backend.DATA.parent).as_posix() if file else ""
    elif chime:
        payload["sound"], payload["synth"] = "", chime


NAMES = [
    ("steam", "Steam"),
    ("ps5", "PS5"),
    ("ps4", "PS4"),
    ("ps3", "PS3"),
    ("xseries", "Xbox Series"),
    ("xone", "Xbox One"),
    ("x360", "Xbox 360"),
]
BLANK_LINES = [
    {"text": "{cup} {head}", "size": 12, "bold": True, "color": ""},
    {"text": "{name}", "size": 16, "bold": True, "color": ""},
    {"text": "{desc}", "size": 13, "bold": False, "color": ""},
]


def starting(base: str) -> dict:
    name = dict((k, v) for k, v in NAMES).get(base)
    d = clean({"base": base, "name": f"My {name} popup" if name else "My popup"}) or {}
    if base == "blank":
        d.update(bg="#24282f", lines=[dict(x) for x in BLANK_LINES])
    return d


class OwnPopupApi:
    """The popup designer: one design is saved as you change it."""

    def _designs(self) -> dict:
        return self._b.settings.setdefault("own_popups", {})

    def own_popups(self):
        return {"designs": self._designs(), "most": MOST, "bases": list(BASES)}

    def own_popup_new(self, base="blank", copy_of=""):
        designs = self._designs()
        if len(designs) >= MOST:
            return {"error": f"You can have {MOST} designs. Delete one first."}
        if copy_of in designs:
            d = {**designs[copy_of], "name": text(designs[copy_of]["name"] + " (copy)", 40)}
        elif base in BASES:
            d = starting(base)
        else:
            return {"error": "Unknown popup style."}
        pid = new_id(self._b.settings)
        designs[pid] = clean(d)
        self._b.save_settings()
        return {"id": pid, "design": designs[pid]}

    def own_popup_save(self, pid, design):
        designs = self._designs()
        if pid not in designs or not (d := clean(design)):
            return None
        designs[pid] = d
        self._b.save_settings()
        return d

    def own_popup_delete(self, pid):
        designs = self._designs()
        d = designs.pop(pid, None)
        if not d:
            return False
        sid, base = style_id(pid), d["base"] if d["base"] != "blank" else "steam"
        notify = self._b.settings["notify"]
        if notify.get("style") == sid:
            notify["style"] = base
        self._b.save_settings()
        user = self._b.user
        if any(v == sid for v in user["popup_styles"].values()):
            user["popup_styles"] = {k: v for k, v in user["popup_styles"].items() if v != sid}
            self._b.save_user()
        folder = backend.DATA / "sounds" / sid
        for ext in SOUND_EXTS:
            for key in KEYS:
                (folder / f"{key}.{ext}").unlink(missing_ok=True)
        try:
            folder.rmdir()
        except OSError:
            pass
        return True

    def own_popup_sample(self, pid, key="common"):
        """The popup for one tier, to draw in the designer. Nothing is shown."""
        n = self._b.notifier
        if not n or pid not in self._designs():
            return None
        return n.preview(style_id(pid), key if key in KEYS else "common", show=lambda p: None)

    def own_popup_show(self, pid, key="common"):
        """Shows it in the real popup window, over your game."""
        n = self._b.notifier
        if not n or pid not in self._designs():
            return None
        return n.preview(style_id(pid), key if key in KEYS else "common")

    def own_popup_sound(self, pid, key, filename="", b64=""):
        """Your own sound file for one tier. Without a file it's removed again."""
        if pid not in self._designs() or key not in KEYS:
            return {"ok": False, "message": "Unknown design or tier."}
        folder = backend.DATA / "sounds" / style_id(pid)
        if not b64:
            desktop._clear_sound(folder, key)
            return {"ok": True}
        return desktop.save_sound(folder, key, filename, b64)

    def own_popup_share(self, pid):
        """Saves a design as a file in Downloads\\Popped, to send to someone."""
        d = self._designs().get(pid)
        if not d:
            return {"ok": False, "message": "This design isn't there any more."}
        try:
            data, big = pack(pid, d)
            folder = backend.downloads_dir() / "Popped"
            folder.mkdir(parents=True, exist_ok=True)
            stem = file_name(d["name"])
            path, n = folder / f"{stem}{EXT}", 2
            while path.exists():
                path, n = folder / f"{stem} ({n}){EXT}", n + 1
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        except OSError as error:
            return {
                "ok": False,
                "message": f"Something went wrong when saving the file ({error.strerror or error}).",
            }
        return {"ok": True, "path": str(path), "left_out": big}

    def own_popup_import(self, text):
        """Adds a design from someone's file to your list. Nothing changes until you pick it."""
        designs = self._designs()
        try:
            d, sounds = unpack(text)
        except BadPopup as error:
            return {"ok": False, "message": str(error)}
        if len(designs) >= MOST:
            return {"ok": False, "message": f"You can have {MOST} designs. Delete one first."}
        pid = new_id(self._b.settings)
        folder = backend.DATA / "sounds" / style_id(pid)
        for key, (name, b64) in sounds.items():
            if not desktop.save_sound(folder, key, name, b64).get("ok"):
                d["sound"][key] = ""
        designs[pid] = d
        self._b.save_settings()
        return {"ok": True, "id": pid, "name": d["name"], "design": d}

    def own_popup_peek(self, path: Path) -> dict:
        """A .poppedpopup file you double-clicked: what's in it, before you add it."""
        self._popup_file = None
        try:
            if path.stat().st_size > FILE_MAX:
                raise BadPopup("This file is too big.")
            d, sounds = unpack(path.read_text(encoding="utf-8"))
        except BadPopup as error:
            return {"error": str(error)}
        except (OSError, UnicodeDecodeError):
            return {"error": "Something went wrong when reading this file."}
        self._popup_file = path
        return {"name": d["name"], "base": d["base"], "sounds": len(sounds)}

    def own_popup_add_opened(self):
        path = getattr(self, "_popup_file", None)
        if not path:
            return {"ok": False, "message": "Open the file again."}
        self._popup_file = None
        try:
            return self.own_popup_import(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError):
            return {"ok": False, "message": "Something went wrong when reading this file."}

    def own_popup_sounds(self, pid):
        return (
            {key: (f.name if (f := sound_file(pid, key)) else "") for key in KEYS}
            if pid in self._designs()
            else {}
        )
