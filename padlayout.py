"""Which controller layout Steam uses for a game, for Couch's launch screen.

Read from Steam's own files and never changed: what you picked yourself
(Steam Controller Configs) and what the game's maker picked (appcache/appinfo).
Neither format is documented, so anything unexpected means "unknown", and nothing is shown.
"""

from __future__ import annotations

import re
import struct
from pathlib import Path

import steamlocal

# Steam's numbers for its ready-made layouts. 1 is the maker's own one, 13 comes with the game.
TEMPLATES = {
    2: "Gamepad With Camera Controls",
    3: "Gamepad with High Precision Camera/Aim",
    4: "Gamepad",
    6: "Keyboard (WASD) and Mouse",
}
OWN = (1, 13)
HEAD = struct.Struct("<9I")
ENTRY = struct.Struct("<4I")
# The controller's name in Steam's files. An Xbox one can be any of these.
FILES = {
    "ps5": ["ps5"],
    "ps4": ["ps4"],
    "ps": ["ps5", "ps4"],
    "nintendo": ["switch_pro"],
    "xbox": ["xboxone", "xbox360", "xboxelite"],
}
SUPPORT = {"ps": "PSSupport", "nintendo": "SwitchSupport", "xbox": "XBoxSupport"}

# Steam's own pictures and videos, shown from your Steam folder. They're Valve's: never copy or
# bundle them. "move" and "mouse" are what Big Picture plays while a game starts.
IMAGE = "images/controller/controller_config_controller_{}.png"
MOVIE = "movies/controller_generic_{}.webm"
PICTURES = {
    "ps": IMAGE.format("ps5"),
    "ps5": IMAGE.format("ps5"),
    "ps4": IMAGE.format("ps4"),
    "xbox": IMAGE.format("x360"),
    "nintendo": IMAGE.format("switch_pro"),
    "move": MOVIE.format("thumbstick_move"),
    "mouse": MOVIE.format("mouse_move_trigger_click"),
}


def picture(name: str) -> Path | None:
    root = steamlocal.steam_root()
    if not root or name not in PICTURES:
        return None
    path = root / "steamui" / PICTURES[name]
    return path if path.is_file() else None


def _keys(b: bytes, i: int, names: list[str], depth: int = 0) -> tuple[dict, int]:
    """Binary KeyValues whose names are numbers in a list."""
    if depth > 40:
        raise ValueError("too deep")
    out: dict = {}
    while True:
        kind = b[i]
        i += 1
        if kind == 8:
            return out, i
        name = names[struct.unpack_from("<I", b, i)[0]]
        i += 4
        if kind == 0:
            out[name], i = _keys(b, i, names, depth + 1)
        elif kind == 1:
            end = b.index(0, i)
            out[name] = b[i:end].decode("utf-8", "replace")
            i = end + 1
        elif kind == 2:
            out[name] = struct.unpack_from("<i", b, i)[0]
            i += 4
        elif kind == 7:
            out[name] = struct.unpack_from("<Q", b, i)[0]
            i += 8
        else:
            raise ValueError(f"kind {kind}")


def app_config(b: bytes, appid: int) -> dict | None:
    """The game's "config" from one appinfo file, or None when it isn't in this one."""
    head = HEAD.unpack_from(b)
    index_end = 44 + head[5]
    start = index_end + head[7]
    at, begins = 44, b""
    # An entry is (game, where, size, ...), and its data starts with a 20 byte checksum.
    wanted = struct.pack("<I", appid)
    while (at := b.find(wanted, at, index_end)) >= 0:
        if (at - 44) % 4 == 0 and at + 16 <= index_end:
            _, where, size, _ = ENTRY.unpack_from(b, at)
            if start + where + size <= len(b):
                if not begins:
                    begins = b[index_end:start]
                    names = [n.decode("utf-8", "replace") for n in begins.split(b"\0")]
                try:
                    info = _keys(b, start + where + 20, names)[0].get("appinfo") or {}
                    if info.get("appid") == appid:
                        config = info.get("config")
                        return config if isinstance(config, dict) else {}
                except (ValueError, IndexError, struct.error, AttributeError):
                    pass
        at += 1
    return None


def official(root: Path, appid: int) -> dict | None:
    wanted = struct.pack("<I", appid)
    for path in (root / "appcache" / "appinfo").glob("appinfo_*.vdf"):
        try:
            b = path.read_bytes()
            config = app_config(b, appid) if wanted in b else None
        except (OSError, struct.error):
            continue
        if config is not None:
            number = config.get("steamcontrollertemplateindex")
            if number in TEMPLATES:
                return {"who": "official", "name": TEMPLATES[number]}
            return {"who": "official", "name": ""} if number in OWN else None
    return None


def _title(path: Path) -> str:
    """A layout's own name. "#Title" points at the names per language."""
    text = path.read_text(encoding="utf-8", errors="replace")
    found = re.search(r'"title"\s*"([^"]*)"', text)
    title = found[1] if found else ""
    if title.startswith("#"):
        english = re.search(r'"english"\s*\{([^{}]*)\}', text)
        words = dict(re.findall(r'"([^"]+)"\s*"([^"]*)"', english[1])) if english else {}
        title = next((v for k, v in words.items() if k.lower() == title[1:].lower()), "")
    return title[:80]


def chosen(root: Path, steamid, appid: int, model: str) -> tuple[bool, dict | None]:
    """(you picked one, that one)."""
    if not str(steamid or "").isdigit():
        return False, None
    account = str(int(steamid) - steamlocal.STEAM64)
    folder = root / "steamapps" / "common" / "Steam Controller Configs" / account / "config"
    picks = []
    for name in FILES[model]:
        path = folder / f"configset_controller_{name}.vdf"
        try:
            sets = steamlocal.parse_vdf(path.read_text(encoding="utf-8", errors="replace"))
        except (OSError, ValueError):
            continue
        for value in sets.values():
            pick = value.get(str(appid)) if isinstance(value, dict) else None
            if isinstance(pick, dict):
                picks.append(pick)
    if not picks:
        return False, None
    if len(FILES[model]) > 1:
        return True, None  # Can be the one of another controller.
    pick, path = picks[0], None
    template, workshop = str(pick.get("template") or ""), str(pick.get("workshop") or "")
    if re.fullmatch(r"[\w+.-]+\.vdf", template):
        who, path = "template", root / "controller_base" / "templates" / template
    elif workshop.isdigit():
        who = "community"
        files = root / "steamapps" / "workshop" / "content" / "241100" / workshop
        path = next(iter(sorted(files.glob("*"))), None) if files.is_dir() else None
    else:
        return True, None
    try:
        return True, {"who": who, "name": _title(path) if path else ""}
    except OSError:
        return True, {"who": who, "name": ""}


def layout(steamid, appid: int, kind: str, model: str = "") -> dict | None:
    """{who: official | template | community, name}, or None when Popped can't tell."""
    root = steamlocal.steam_root()
    if not root or kind not in SUPPORT:
        return None
    if model not in FILES or (model[:2] == "ps") != (kind == "ps"):
        model = kind
    data = steamlocal.userdata(steamid)
    try:
        text = (data / "config" / "localconfig.vdf").read_text("utf-8", "replace") if data else ""
    except OSError:
        text = ""
    if re.search(rf'"SteamController_{SUPPORT[kind]}"\s+"0"', text):
        return None  # Steam Input is off for this controller: the game reads it itself.
    picked, mine = chosen(root, steamid, appid, model)
    return mine if picked else official(root, appid)
