"""
Popped's backend: loads and caches everything, and has the `Api` the UI calls.

Nothing is sent anywhere except requests to Steam.
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

import requests

import alertrules


try:  # Optional: faster reading and writing of big JSON files.
    import orjson
except ImportError:
    orjson = None

HERE = Path(__file__).resolve().parent
VERSION = "2.0"  # Shown by the installer.
# Installed copies keep data in %APPDATA%\Popped, so updating or uninstalling never touches it.
# A copy run from its own folder keeps data\ next to it.
INSTALLED = (HERE / "installed.txt").exists()
DEFAULT_DATA = (
    (Path(os.environ.get("APPDATA") or Path.home()) / "Popped") if INSTALLED else HERE / "data"
)
REG_KEY = r"Software\Popped"


def reg_value(name, value=None):
    """Reads (value None) or writes a string under HKCU Software/Popped. None if unavailable."""
    try:
        import winreg
    except ImportError:
        return None
    try:
        if value is None:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_KEY) as k:
                return winreg.QueryValueEx(k, name)[0]
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REG_KEY) as k:
            winreg.SetValueEx(k, name, 0, winreg.REG_SZ, str(value))
        return value
    except OSError:
        return None


def copy_old_data(src: Path, dst: Path) -> bool:
    """Copies a data folder, without caches and per-run files."""
    import shutil

    skip = {
        "art",
        "Cache",
        "Code Cache",
        "GPUCache",
        "GrShaderCache",
        "ShaderCache",
        "DawnGraphiteCache",
        "DawnWebGPUCache",
        "instance.json",
        "error.log",
    }
    try:
        shutil.copytree(
            src, dst, ignore=lambda d, names: [n for n in names if n in skip], dirs_exist_ok=True
        )
        return True
    except (OSError, shutil.Error):
        return False


def _data_home(data: Path) -> None:
    """The first start of an installed copy takes over the data of a copy run from its own folder."""
    if data.resolve() != DEFAULT_DATA.resolve():
        return  # Demo, an extra account, or POPPED_DATA.
    if not INSTALLED:
        reg_value("DataDir", str(data.resolve()))
        return
    if (data / "settings.json").exists():
        return
    old = reg_value("DataDir")
    if old and (Path(old) / "settings.json").exists() and Path(old).resolve() != data.resolve():
        copy_old_data(Path(old), data)


DATA = Path(os.environ.get("POPPED_DATA") or os.environ.get("EASY100_DATA") or DEFAULT_DATA)
_data_home(DATA)
DATA.mkdir(parents=True, exist_ok=True)

# Extra accounts have their own folder: data/accounts/<steamid>/
ROOT = DATA.parent.parent if DATA.parent.name == "accounts" else DATA

# Data format version. Only bump DATA_V when an older Popped can't read the data anymore,
# and add the migration to MIGRATIONS[new number].
DATA_V = 1
MIGRATIONS: dict = {}  # {n: fn(root: Path)}: upgrades data from format n-1 to n.
F_DATA_V = ROOT / "data-version.json"


def check_data_version() -> dict:
    """Runs once at start. Upgrades older data. Data from a newer Popped is left alone and reported."""
    st = load_json(F_DATA_V, None) if F_DATA_V.exists() else None
    have = int((st or {}).get("data_v") or DATA_V)
    if have > DATA_V:
        return {"newer": True, "data_v": have, "by": (st or {}).get("version"), "ours": DATA_V}
    for n in range(have + 1, DATA_V + 1):
        if n in MIGRATIONS:
            MIGRATIONS[n](ROOT)
    if not st or have != DATA_V or st.get("version") != VERSION:
        save_json(F_DATA_V, {"data_v": DATA_V, "version": VERSION})
    return {"newer": False, "data_v": DATA_V, "upgraded_from": have if have < DATA_V else None}


F_SETTINGS = DATA / "settings.json"
F_USER = DATA / "user.json"
F_VIEW = DATA / "view.json"  # How you left the pages: sorts, filters, cover size.
F_LIBRARY = DATA / "library.json"
F_HLTB_OLD = DATA / "hltb_cache.json"  # Left by Popped 0.1.
F_STORE = DATA / "store_cache.json"
F_SETS = DATA / "ach_sets.json"  # Achievement sets per game.
F_FRIENDS = DATA / "friends.json"
F_WISHLIST = DATA / "wishlist.json"
F_OVERRIDES = DATA / "overrides.json"

STEAM_API = "https://api.steampowered.com"
STORE = "https://store.steampowered.com"

SECRETS = ("key", "sgdb_key", "yt_key", "ra_key")  # Never sent to the UI, exported or imported.
DEFAULT_SETTINGS = {
    "key": "",
    "user": "",
    "sgdb_key": "",  # Optional SteamGridDB key.
    "yt_key": "",  # Optional YouTube Data API key.
    "auto_refresh": True,
    "steamhunters": True,  # Numbers from steamhunters.com (Settings › Refresh & art).
    "tour_seen": 0,  # The newest tour you finished or skipped (ui/core/tour.js TOUR_V).
    "text_size": 100,  # Percent; the whole window scales (Settings › Look & window).
    "full_text": 150,  # The same in full screen, for a TV or from the couch.
    "full_big_picture": True,  # Full screen when Steam's Big Picture starts Popped.
    "theme": "dark",  # Shelf: dark, light or system (follows Windows).
    "keys": {},  # Your own keyboard shortcuts, see ui/core/keys.js.
    "low_res": "game",  # Low-resource mode: "game" (while a game runs), "always" or "off".
    "store_region": "nl",
    "diff": {"easy": 10.0, "moderate": 3.0, "hard": 1.0},  # See hunt_pct.
    "own_popups": {},  # Your own popup designs: {"<id>": design}, see ownpopup.py.
    "rarity": [],  # Your own rarity tiers, most common first: [{"name", "below", "color"}].
    "quick_hours": 5.0,
    "hide_min_ach": 0,
    "hide_online_heavy": False,
    "skip_online": False,  # Skip online achievements in games that also have single-player.
    "look": "",  # "" = not picked yet: the look picker shows first.
    "full_look": "",  # Another look for full screen, like Couch on a TV. "" = the same one.
    "shelves": [],  # Your own shelves on Home.
    "nav_sounds": False,  # Menu sounds.
    "menu_sounds": {"volume": 0.5, "from": {}},  # Which sound each action gets (uisounds.py).
    "companion": {
        "mode": "auto",
        "hotkey": "Ctrl+Shift+Tab",
        "auto_open": False,
        "auto_close": True,  # Closes with the game it opened for.
        "tabs": ["map", "check", "guides", "mine", "notes", "counters"],  # The order.
        "tabs_off": [],
        # The side panel: its side, size (% of the screen) and how solid it is (%).
        "side": "right",
        "align": "top",  # "top", "middle" or "bottom", when it's not the full height.
        "width": 33,
        "height": 100,
        "opacity": 100,
        "solid": True,  # Fully visible while your mouse is on it.
    },  # In-game companion.
    # Controllers (controller.py, ui/core/pad.js). combo: the buttons that open the companion,
    # the home button (Xbox, PS) unless you pick others.
    "pad": {"enabled": True, "symbols": "auto", "combo": ["home"]},
    # Popups for OBS (stream.py): their own place, size and sound.
    "stream": {"enabled": False, "position": "default", "scale": 1.0, "sound": False},
    # RetroAchievements (retro.py): your name there (the key is a secret), popups while an emulator
    # runs, and your unlocks in the timeline and history.
    "ra_key": "",
    "retro": {"user": "", "popups": False, "timeline": False},
    "native_titlebar": False,  # True: Windows' own title bar (on the next start).
    "update_channel": "stable",  # Installed copies: "stable" or "beta".
    "update_mode": "ask",  # Installed copies: "ask" or "auto".
    "close_action": "ask",  # Closing the window: "ask", "tray" or "quit".
    "quiet": False,  # Quiet mode: only achievement popups, nothing else shows by itself.
    # Only alerts for things you set up yourself are on from the start.
    # Each alert: "off", "app" (only in Popped) or "windows" (a notification too).
    "alerts": {
        "sales": "off",
        "friends": "off",
        "streak": "off",
        "patches": "windows",
        "deadlines": "windows",
        "events": "off",
        "bells": "windows",  # Only for the Steam sales you pick yourself.
        "challenges": "off",
        "unobtainable": "off",
        "added": "app",
        "streak_time": "20:00",
    },
    "alert_rules": alertrules.DEFAULTS,  # Quiet hours, games and friends.
    "hide_spoilers": True,  # Blur hidden achievements you haven't unlocked yet.
    "start_page": "home",  # "home" or "last": the page Popped opens on.
    "home_almost": True,  # Home: games with only a few achievements left.
    "home_feed": "news",  # Home: "news" or "changelogs".
    "news_sources": ["steam", "pc", "deck"],  # See feeds.NEWS_GROUPS.
    "release_filters": ["reviewed"],  # Home's New on PC filters.
    "default_sort": "recent",  # Library opens with the most recently played games first.
    "art_v": 0,  # Bumped by "Update art now".
    "weights": {"genre": 1.0, "quick": 1.0, "backlog": 0.6, "dev": 0.6},
    "rotate_seconds": 8,
    "pace": {"mode": "manual", "factor": 1.0},
    "friends": {"enabled": True, "max_friends": 30, "max_shared_games": 40},
    "session_poll_seconds": 90,
    "notify": {},
}
# Up to 0.3.2 these were all on. Copies from before that keep them.
OLD_ALERTS = ("sales", "friends", "streak", "events", "challenges", "unobtainable")


def keep_old_defaults(saved) -> dict:
    """Settings saved by 0.3.2 or older: what was on without being saved stays on."""
    if not isinstance(saved, dict) or not saved:
        return saved
    if saved.get("_calm_v"):
        saved["alerts"] = alertrules.modes(saved.get("alerts"))
        return saved
    for name, keys in (("alerts", OLD_ALERTS), ("companion", ("auto_open",))):
        old = saved.get(name) if isinstance(saved.get(name), dict) else {}
        saved[name] = {**dict.fromkeys(keys, True), **old}
    saved["alerts"] = alertrules.modes(saved["alerts"])
    return saved


DEFAULT_USER = {
    "tracked": [],  # Playing, in your order.
    "status": {},  # Next, On hold and Dropped: {"next": [appid, ...], ...}.
    "hidden": [],
    "no_popups": [],
    "added": [],  # [{"appid", "game", "n", "told"}]: finished games that got new achievements.
    "store_skip": [],  # Store: games you aren't interested in.
    "store_seen": [],  # Store: discovery queue games already shown, newest last.
    "notes": {},
    "goals": [],
    "deadlines": [],
    "challenges": {"circle": [], "races": []},
    "pins": [],  # [{"appid", "api", "t"}]: achievements pinned to Home.
    "ach_notes": {},  # {"<appid>": {"<api>": "note"}}
    "sets": {},  # {"<appid>": {"<groupid>": "skip" | "count"}}: achievement sets you count or skip.
    "online": {},  # {"<appid>": "skip" | "count"}: your choice per game.
    "plans": {},  # {"<appid>": ["api", ...]}: your hunt plan.
    "session_goal": None,  # {"appid", "apis": [...], "t"}: your session goal.
    "maps": {},  # {"<appid>": {"source": "pins" or "link", "url", "title"}}: the companion's map.
    "pinmaps": {},  # {"<appid>": {"image", "markers": [...]}}: your own map.
    "times": {},  # {"<appid>": hours}: your own time to 100%.
    "names": {},  # {"<appid>": "name"}: your own names for games.
    "tag_defs": [],  # Your own tags: [{"id", "name", "color"}], in your order.
    "tags": {},  # {"<appid>": [tag id, ...]}
    "scores": {},  # {"<appid>": 1..10}: your own score.
    "finish_h": {},  # {"<appid>": {t, h}}: your hours when you got the 100% (records.py).
    "retro_status": {},  # The same for retro games: {"next": [[game, place], ...]} (backlog.py).
    "timeline_notes": [],  # [{id, date, text}]: your own notes on the timeline (timeline.py).
    "sale_bells": {},  # {event id: "start" or "end"}: Steam sales to remind you of (salecal.py).
    "plan_undo": {},  # {"<appid>": what you had before using someone's plan (plans.py)}
    "moments": {},  # {"<appid>": [...]}: moments in YouTube guides (moments.py).
    "diffs": {},  # {"<appid>": "easy" | "moderate" | "hard" | "brutal"}: your own difficulty.
    "popup_styles": {},  # {"<appid>": "ps5"}: another popup style for one game.
    "counters": {},  # {"<appid>": [...]}: the companion's counters and timers (counters.py).
}


class BackendPart:
    """Base of the Backend's parts in refresh.py, library.py, friends.py and live.py.
    They're put together at the end of this file.
    """

    if TYPE_CHECKING:  # The other parts' methods and attributes.

        def __getattr__(self, name: str) -> Any: ...


session = requests.Session()
session.headers["User-Agent"] = "Popped/4.0 (local app)"
_io_lock = threading.RLock()


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #
def _read(path: Path) -> bytes:
    """read_bytes, retried: Windows says "Access is denied" while save_json replaces the file."""
    for i in range(39):
        try:
            with _io_lock:  # Never while this process replaces a file.
                return path.read_bytes()
        except PermissionError:
            time.sleep(0.025 * (1 + i // 10))
    with _io_lock:
        return path.read_bytes()


TEXT_SIZES = (90, 100, 110, 125, 150)  # Percent, see winframe.TEXT_SIZES.
FULL_TEXT_SIZES = (*TEXT_SIZES, 175, 200)


def load_json(path: Path, default):
    try:
        raw = _read(path)
        if raw.startswith(b"\xef\xbb\xbf"):  # A BOM from a file edited in Notepad.
            raw = raw[3:]
        return orjson.loads(raw) if orjson else json.loads(raw.decode("utf-8"))
    except (FileNotFoundError, ValueError):  # Both JSONDecodeErrors are ValueErrors.
        return json.loads(json.dumps(default))


def _replace(tmp: Path, path: Path) -> None:
    """os.replace, retried: Windows says "Access is denied" while something else has the file open."""
    for i in range(40):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if i == 39:
                raise
            time.sleep(0.025 * (1 + i // 10))


def save_json(path: Path, data) -> None:
    with _io_lock:
        tmp = path.with_suffix(path.suffix + ".tmp")
        if orjson:
            try:
                tmp.write_bytes(orjson.dumps(data, option=orjson.OPT_NON_STR_KEYS))
                _replace(tmp, path)
                return
            except TypeError:  # Something orjson can't encode: use the standard library.
                pass
        tmp.write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        _replace(tmp, path)


def deep_merge(base: dict, over: dict) -> dict:
    out = json.loads(json.dumps(base))
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


OLD_ICON_HOST = re.compile(r"https://[\w.-]+/steamcommunity/public/images/apps/")
NEW_ICON_HOST = "https://shared.fastly.steamstatic.com/community_assets/images/apps/"


def hunt_pct(left: list, all_pcts: list) -> float | None:
    """How hard the achievements left are, 0-100. The hardest 5% left are left out (95th
    percentile), and it's counted among players who started: Steam's % counts every owner,
    so the game's most common achievement stands in for the players who played at all."""
    left = sorted(p for p in left if p is not None)
    if not left:
        return None
    k = (len(left) - 1) * 0.05
    f = int(k)
    c = min(f + 1, len(left) - 1)
    p5 = left[f] + (left[c] - left[f]) * (k - f)
    top = max([p for p in all_pcts if p is not None] or [0.0])
    return round(min(100.0, 100 * p5 / top), 1) if top > 0 else round(p5, 1)


def started_pct(pct, all_pcts: list) -> float | None:
    """One achievement's % among players who started (see hunt_pct)."""
    top = max([p for p in all_pcts if p is not None] or [0.0])
    return None if pct is None else min(100.0, 100 * pct / top) if top > 0 else pct


def icon_url(url: str) -> str:
    """Moves old game and achievement icon addresses to Steam's current host.
    The old hosts don't have the icons of newer games.
    """
    old = OLD_ICON_HOST.match(url) if isinstance(url, str) else None
    return NEW_ICON_HOST + url[old.end() :] if old else url


def _same_kind(base, v) -> bool:
    if base is None:
        return True
    if isinstance(base, bool):
        return isinstance(v, bool)
    if isinstance(base, (int, float)):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return isinstance(v, type(base))


def clean_companion(cp: dict) -> None:
    """The companion's layout: every tab once, at least one shown, and sizes that fit."""
    normal = DEFAULT_SETTINGS["companion"]
    tabs = normal["tabs"]
    cp["tabs"] = list(dict.fromkeys([t for t in cp["tabs"] if t in tabs] + tabs))
    cp["tabs_off"] = [t for t in tabs if t in cp["tabs_off"]]
    if len(cp["tabs_off"]) == len(tabs):
        cp["tabs_off"] = []
    if cp["side"] not in ("left", "right"):
        cp["side"] = "right"
    if cp["align"] not in ("top", "middle", "bottom"):
        cp["align"] = "top"
    for key, least, most in (("width", 20, 70), ("height", 40, 100), ("opacity", 40, 100)):
        cp[key] = int(min(most, max(least, cp[key])))


POSITIONS = [f"{y}-{x}" for y in ("top", "bottom") for x in ("left", "center", "right")]


def clean_stream(st: dict) -> None:
    """The popups on your stream: a place and a size that work."""
    if st["position"] not in POSITIONS:
        st["position"] = "default"
    st["scale"] = min(3.0, max(0.5, st["scale"])) if math.isfinite(st["scale"]) else 1.0


def clean_rarity(tiers) -> list[dict]:
    """Your own rarity tiers, most common first. The first one has no limit."""
    out = []
    for tier in tiers if isinstance(tiers, list) else []:
        if not isinstance(tier, dict):
            continue
        name = " ".join(re.sub(r'[<>"]', "", str(tier.get("name") or "")).split())[:24]
        color = str(tier.get("color") or "").lower()
        try:
            below = float(tier.get("below") or 0)
        except (TypeError, ValueError):
            below = 0.0
        if name and 0 <= below <= 100:
            fine = re.fullmatch(r"#[0-9a-f]{6}", color)
            out.append({"name": name, "below": below, "color": color if fine else "#9aa3ad"})
    first = next((t for t in out if not t["below"]), None)
    limits = {t["below"]: t for t in out if t["below"]}
    if not first or not limits:
        return []  # One tier says nothing: Popped's own.
    return [first, *(limits[b] for b in sorted(limits, reverse=True))][:8]


def rarity_tier(pct, settings: dict) -> dict | None:
    """The rarity tier of an achievement, yours or Popped's own (P.rarityTier in core.js)."""
    if pct is None:
        return None
    d = settings["diff"]
    tiers = settings.get("rarity") or [
        {"name": "Common", "below": 0, "color": "#74b72e"},
        {"name": "Uncommon", "below": d["easy"], "color": "#d8b14a"},
        {"name": "Rare", "below": d["moderate"], "color": "#e08042"},
        {"name": "Ultra rare", "below": d["hard"], "color": "#e2503f"},
    ]
    return [t for t in tiers if not t["below"] or pct < t["below"]][-1]


def typed_merge(base: dict, over) -> dict:
    """deep_merge for data from disk or a backup: a value of the wrong kind keeps the default,
    so a damaged file can't break pages.
    """
    out = json.loads(json.dumps(base))
    if not isinstance(over, dict):
        return out
    for k, v in over.items():
        if k not in out:
            out[k] = v
        elif isinstance(out[k], dict) and isinstance(v, dict):
            out[k] = typed_merge(out[k], v)
        elif _same_kind(out[k], v):
            out[k] = v
    return out


def http_get_json(url: str, params: dict | None = None, retries: int = 3, timeout: int = 20):
    """GET returning JSON. 4xx gives {'_error': code}, a network failure None."""
    for attempt in range(retries):
        try:
            r = session.get(url, params=params, timeout=timeout)
        except requests.RequestException:
            time.sleep(1.5 * (attempt + 1))
            continue
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(3.0 * (attempt + 1))
            continue
        if 400 <= r.status_code < 500:
            try:
                body = r.json()
            except ValueError:
                body = {}
            return {"_error": r.status_code, **(body if isinstance(body, dict) else {})}
        try:
            return r.json()
        except ValueError:
            return None
    return None


def steam_get(path: str, params: dict):
    return http_get_json(f"{STEAM_API}/{path}", params)


class NoSteam(RuntimeError):
    """Steam didn't answer at all: no internet, or Steam is down."""

    def __init__(self):
        super().__init__(
            "Popped can't reach Steam right now. Check your internet connection or try again later."
        )


def steam_online() -> bool:
    try:
        return session.get(f"{STEAM_API}/ISteamWebAPIUtil/GetServerInfo/v1/", timeout=5).ok
    except requests.RequestException:
        return False


CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/"


COMMUNITY_ICONS = "https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/"


def _pictures_dir() -> Path:
    """Your Pictures folder, also when it's in OneDrive."""
    return _known_dir("33E28130-4E1E-4676-835A-98395C3BC3BB", "Pictures")  # FOLDERID_Pictures.


def downloads_dir() -> Path:
    """Your Downloads folder."""
    return _known_dir("374DE290-123F-4565-9164-39C4925E467B", "Downloads")  # FOLDERID_Downloads.


def _known_dir(folder_id: str, fallback: str) -> Path:
    if sys.platform == "win32":
        import appicon

        return appicon.known_folder(folder_id) or Path.home() / fallback
    return Path.home() / fallback


NOTE_MAX = 100_000  # Characters in one note.


# ------------------------------------------------------------------ error log (Help > Report a problem)
LOG_MAX = 256 * 1024
_log_lock = threading.Lock()
_log_seen: dict = {}


def log_error(where: str, detail: str):
    """Adds an error to <data>/error.log, kept under 256 KB. The same error at most once a minute."""
    import traceback

    detail = str(detail or "").strip() or traceback.format_exc().strip()
    sig = (where, detail[-300:])
    now = time.time()
    if now - _log_seen.get(sig, 0) < 60:
        return
    if len(_log_seen) > 500:  # Forget errors older than a minute.
        for k in [k for k, t in _log_seen.items() if now - t >= 60]:
            _log_seen.pop(k, None)
        if len(_log_seen) > 2000:  # Too many different errors: start over.
            _log_seen.clear()
    _log_seen[sig] = now
    f = DATA / "error.log"
    try:
        with _log_lock:
            if f.exists() and f.stat().st_size > LOG_MAX:
                keep = f.read_bytes()[-LOG_MAX // 2 :]
                cut = keep.find(b"\n[")  # Start at a whole entry.
                f.write_bytes(keep[cut + 1 :] if cut >= 0 else keep)
            with open(f, "a", encoding="utf-8") as out:
                out.write(
                    f"[{datetime.now():%Y-%m-%d %H:%M:%S}] Popped {VERSION} · {where}\n{detail}\n\n"
                )
    except OSError:
        pass


# The Backend, put together from one part per topic. These imports come last: the parts
# import this module.
import backlog  # noqa: E402
import controller  # noqa: E402
import gamerun  # noqa: E402
import counters  # noqa: E402
import owntags  # noqa: E402
import moments  # noqa: E402
import salecal  # noqa: E402
import timeline  # noqa: E402
import records  # noqa: E402
import plans  # noqa: E402
import goals  # noqa: E402
import friends  # noqa: E402
import library  # noqa: E402
import live  # noqa: E402
import pergame  # noqa: E402
import refresh  # noqa: E402
import uisounds  # noqa: E402


class Backend(
    refresh.RefreshPart,
    library.LibraryPart,
    friends.FriendsPart,
    live.LivePart,
    pergame.PerGamePart,
    counters.CountersPart,
):
    """Loads and caches everything. Shared by the UI, the notifier and the alerts."""

    def __init__(self):
        from notifier import DEFAULT_NOTIFY

        import backup

        backup.apply_pending()  # A restored backup goes in place before anything is read.
        self.data_info = check_data_version()
        self.settings = typed_merge(DEFAULT_SETTINGS, keep_old_defaults(load_json(F_SETTINGS, {})))
        self.settings["_calm_v"] = 1
        self.clean_settings()
        self.settings["notify"] = deep_merge(DEFAULT_NOTIFY, self.settings.get("notify") or {})
        if not self.settings.get("_sort_v2"):  # Library opens on the most recently played games.
            if self.settings.get("default_sort") == "left":
                self.settings["default_sort"] = "recent"
            self.settings["_sort_v2"] = True
        self.notifier: Any = None
        self.stream: Any = None
        self.updater: Any = None
        self.browser_mode = False
        self.user = typed_merge(DEFAULT_USER, load_json(F_USER, {}))
        self.clean_user()
        self.lib = load_json(F_LIBRARY, {})
        F_HLTB_OLD.unlink(missing_ok=True)
        self.store = load_json(F_STORE, {})
        self.sets = load_json(F_SETS, {})
        self.friends = load_json(F_FRIENDS, {})
        self.wishlist = load_json(F_WISHLIST, {})
        self.progress = {
            "running": False,
            "stage": "",
            "done": 0,
            "total": 0,
            "message": "",
            "error": "",
        }
        self.friend_progress = {"running": False, "done": 0, "total": 0, "message": ""}
        self.session = None
        self.run = gamerun.GameRun()
        self.window: Any = None
        self.art_port = 0  # Art server port, 0 = not running.
        self.missed: list[dict] = []  # Unlocks from while Popped was closed.
        self.missed_checked = False  # Only the first refresh looks for them.
        self.after_refresh: Any = None  # Called when a refresh ends.
        self.auto_after_play = False  # Main app only: refresh when a game closes.
        self.ui_hooks: dict = {}  # "hide", "quit" and "alerts" from popped.py.
        self._last_auto = 0.0
        self._refresh_at: list[tuple[float, bool]] = []  # (when, quiet)
        self._recheck: dict[int, float] = {}  # {appid: until}: just played, so always ask Steam.
        self.offline = False  # The last refresh couldn't reach Steam.
        self._next_try = 0.0
        self.unlocks_seen = 0  # Since Popped started: tells open pages there are new ones.
        self.new_perfect: list[int] = []  # Finished games that still get a celebration.
        self._after_game = False  # A refresh is coming 20 s after a game.
        self._deferred: dict = {}  # Background work waiting for low-resource mode to end.
        self._games_by_id = {}
        self._index()
        self.repair_sessions()
        if self.settings.get("_flags_v", 1) < 2 and self.lib.get(
            "games"
        ):  # New "seasonal" flag: read old descriptions again once.
            for g in self.lib["games"]:
                for a in g.get("achievements", []):
                    a["flags"] = refresh.flag_achievement(a.get("name", ""), a.get("desc", ""))
            save_json(F_LIBRARY, self.lib)
            self.settings["_flags_v"] = 2
            self.save_settings()
        if self.settings.get("_diff_v", 1) < 2:  # Difficulty now uses hunt_pct: new default bands.
            if self.settings.get("diff") == {"easy": 20.0, "moderate": 5.0, "hard": 1.0}:
                self.settings["diff"] = dict(DEFAULT_SETTINGS["diff"])
            self.settings["_diff_v"] = 2
            self.save_settings()

        self.find_perfect()

    def find_perfect(self):
        import celebrate

        try:
            celebrate.update(self)
        except Exception as e:  # noqa: BLE001  Never stops a refresh or a popup.
            log_error("celebrate.update", repr(e))
        try:
            records.capture(self)
        except Exception as e:  # noqa: BLE001
            log_error("records.capture", repr(e))

    def repair_sessions(self):
        import sessions

        try:
            sessions.repair(self.lib)
        except Exception as e:  # noqa: BLE001  An odd entry: the log stays as it is.
            log_error("sessions.repair", repr(e))

    # ---------------- persistence ----------------
    def _index(self):
        for g in self.lib.get("games", []):
            for a in g.get("achievements", []):
                for kind in (
                    "icon",
                    "icongray",
                ):  # Steam gives an address without a file for no icon.
                    if (a.get(kind) or "").endswith("/"):
                        a[kind] = ""
        self.apply_names(self.lib.get("games", []))
        self.apply_names(self.lib.get("owned", []))
        self._games_by_id = {g["appid"]: g for g in self.lib.get("games", [])}

    def save_user(self):
        save_json(F_USER, self.user)

    def clean_user(self):
        """Drops broken entries from your data."""
        u = self.user

        def ids(xs):
            out = []
            for x in xs:
                try:
                    if not isinstance(x, bool) and int(x) > 0:
                        out.append(int(x))
                except (TypeError, ValueError):
                    pass
            return out

        u["tracked"], u["hidden"] = ids(u["tracked"]), ids(u["hidden"])
        backlog.clean(u, ids)
        owntags.clean(u)
        moments.clean(u)
        timeline.clean(u)
        salecal.clean(u)
        records.clean(u)
        plans.clean(u)
        u["no_popups"] = ids(u["no_popups"])
        pergame.clean(u)
        u["added"] = [
            x
            for x in u["added"]
            if isinstance(x, dict)
            and isinstance(x.get("appid"), int)
            and isinstance(x.get("n"), int)
            and isinstance(x.get("game"), str)
        ]
        u["store_skip"], u["store_seen"] = ids(u["store_skip"]), ids(u["store_seen"])
        u["times"] = {
            k: v
            for k, v in u["times"].items()
            if str(k).isdigit()
            and isinstance(v, (int, float))
            and not isinstance(v, bool)
            and 0 < v <= 10000
        }
        u["plans"] = {
            k: [a for a in v if isinstance(a, str)]
            for k, v in u["plans"].items()
            if str(k).isdigit() and isinstance(v, list)
        }
        u["pins"] = [
            p
            for p in u["pins"]
            if isinstance(p, dict) and p.get("api") and str(p.get("appid", "")).isdigit()
        ]
        counters.clean_all(u)
        for key in ("notes", "ach_notes", "sets", "online", "maps", "pinmaps"):
            u[key] = {k: v for k, v in u[key].items() if str(k).isdigit()}
        for key in ("ach_notes", "sets", "maps", "pinmaps"):
            u[key] = {k: v for k, v in u[key].items() if isinstance(v, dict)}
        u["online"] = {k: v for k, v in u["online"].items() if v in ("skip", "count")}
        u["deadlines"] = [
            d for d in u["deadlines"] if isinstance(d, dict) and isinstance(d.get("date"), str)
        ]
        if "showcases" in u and not (
            isinstance(u["showcases"], list) and all(isinstance(x, str) for x in u["showcases"])
        ):
            u.pop("showcases")
        if "favorite_game" in u and (
            isinstance(u["favorite_game"], bool)
            or not isinstance(u["favorite_game"], (int, type(None)))
        ):
            u.pop("favorite_game")
        kept = []
        for i, g in enumerate(u["goals"]):
            c = goals.clean_goal(g)
            if c:  # Only goals Popped can read; one without an id gets one.
                gid = g.get("id")
                c["id"] = gid if isinstance(gid, str) and gid else f"g{i}{int(time.time() * 1000)}"
                c["made"] = g.get("made") if isinstance(g.get("made"), int) else 0
                kept.append(c)
        u["goals"] = kept
        if not isinstance(u.get("session_goal"), (dict, type(None))):
            u["session_goal"] = None
        ch = u["challenges"]
        ch["circle"] = (
            [x for x in ch["circle"] if isinstance(x, str)]
            if isinstance(ch.get("circle"), list)
            else []
        )
        ch["races"] = (
            [r for r in ch["races"] if isinstance(r, dict)]
            if isinstance(ch.get("races"), list)
            else []
        )

    def clean_settings(self):
        """Difficulty thresholds from 0 to 100, Easy >= Moderate >= Hard."""
        d = self.settings.get("diff")
        d = d if isinstance(d, dict) else {}
        vals = []
        for k, dflt in (("easy", 10.0), ("moderate", 3.0), ("hard", 1.0)):
            try:
                v = float(d.get(k, dflt))
            except (TypeError, ValueError):
                v = dflt
            vals.append(min(100.0, max(0.0, v)) if math.isfinite(v) else dflt)
        e, m, h = vals
        self.settings["diff"] = {**d, "easy": e, "moderate": min(m, e), "hard": min(h, m, e)}
        self.settings["menu_sounds"] = uisounds.clean(self.settings.get("menu_sounds"))
        self.settings["rarity"] = clean_rarity(self.settings.get("rarity"))
        self.settings["shelves"] = [
            x
            for x in self.settings["shelves"]
            if isinstance(x, dict) and isinstance(x.get("type"), str)
        ]
        self.settings["news_sources"] = [
            x for x in self.settings["news_sources"] if isinstance(x, str)
        ]
        self.settings["release_filters"] = [
            x for x in self.settings["release_filters"] if isinstance(x, str)
        ]
        try:
            size = int(self.settings.get("text_size") or 100)
        except (TypeError, ValueError):
            size = 100
        self.settings["text_size"] = size if size in TEXT_SIZES else 100
        size = self.settings.get("full_text")
        self.settings["full_text"] = size if size in FULL_TEXT_SIZES else 150
        keys = self.settings.get("keys")  # Your own shortcuts: {action: key}.
        self.settings["keys"] = {
            k: v
            for k, v in (keys if isinstance(keys, dict) else {}).items()
            if isinstance(v, str) and len(v) <= 40
        }
        if self.settings.get("theme") not in ("dark", "light", "system"):
            self.settings["theme"] = "dark"
        alerts = self.settings["alerts"]
        for kind in alertrules.KINDS:
            alerts[kind] = alertrules.clean_mode(alerts[kind], DEFAULT_SETTINGS["alerts"][kind])
        clean_companion(self.settings["companion"])
        clean_stream(self.settings["stream"])
        controller.clean(self.settings["pad"])
        self.settings["alert_rules"] = alertrules.clean(self.settings.get("alert_rules"))
        if self.settings.get("low_res") not in ("game", "always", "off"):
            self.settings["low_res"] = "game"
        import ownpopup
        import presets

        ownpopup.clean_all(self.settings)
        normal = presets._normal()
        for path, allowed in presets.CHOICES.items():  # Popup style, place, home feed...
            *above, last = path.split(".")
            box, base = self.settings, normal
            for key in above:
                box, base = box.get(key), base.get(key)
            if isinstance(box, dict) and box.get(last) not in allowed:
                if path == "notify.style" and ownpopup.is_style(self.settings, box.get(last)):
                    continue  # One of your own designs.
                box[last] = base[last]
        notify = self.settings["notify"]
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(notify.get("xbox_color"))):
            notify["xbox_color"] = normal["notify"]["xbox_color"]

    def save_settings(self):
        save_json(F_SETTINGS, self.settings)

    # ---------------- Steam identity ----------------
    def resolve_steamid(self) -> str:
        user, key = self.settings["user"].strip().rstrip("/"), self.settings["key"].strip()
        m = re.search(r"steamcommunity\.com/(id|profiles)/([^/?#]+)", user)
        if m:
            kind, user = m.groups()
            if kind == "profiles":
                return user
        if re.fullmatch(r"7656\d{13}", user):
            return user
        data = steam_get("ISteamUser/ResolveVanityURL/v1/", {"key": key, "vanityurl": user})
        if data is None:
            raise NoSteam
        resp = data.get("response", {})
        if resp.get("success") == 1:
            return resp["steamid"]
        if data and data.get("_error") in (401, 403):
            raise RuntimeError("Steam rejected the API key. Check it in Settings.")
        raise RuntimeError(
            f"Couldn't find the Steam profile '{user}'. Use your profile URL or SteamID64."
        )
