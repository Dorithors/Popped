"""
Popped backend: fetches and caches everything, and exposes an `Api` object
that the UI calls (through pywebview, or the local HTTP fallback in popped.py).

All data lives in ./data next to this file. Nothing is sent anywhere except
requests to Steam.
"""
from __future__ import annotations

import json
import math
import os
import random
import re
import sys
import threading
import time
import webbrowser
from collections import Counter, defaultdict
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime, date, timedelta
from pathlib import Path

import requests

import steamlocal

try:   # optional (in requirements.txt): about 2x faster reading and 6x faster writing of big JSON files
    import orjson
except ImportError:
    orjson = None

HERE = Path(__file__).resolve().parent
VERSION = "0.2"   # shown by the installer (installer/build.ps1 reads it from here)
# Installed with the Popped installer (it puts installed.txt next to popped.py): data lives in
# %APPDATA%\Popped, so updating or uninstalling never touches it. A copy run from its own folder
# keeps data\ next to it.
INSTALLED = (HERE / "installed.txt").exists()
DEFAULT_DATA = (Path(os.environ.get("APPDATA") or Path.home()) / "Popped") if INSTALLED else HERE / "data"
REG_KEY = r"Software\Popped"


def reg_value(name, value=None):
    """Read (value None) or write a string under HKCU Software/Popped. None if unavailable."""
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
    """Copy a data folder into the new one, leaving out what refills by itself (art cache, the
    window's caches) and per-run files."""
    import shutil
    skip = {"art", "Cache", "Code Cache", "GPUCache", "GrShaderCache", "ShaderCache", "DawnGraphiteCache",
            "DawnWebGPUCache", "instance.json", "error.log"}
    try:
        shutil.copytree(src, dst, ignore=lambda d, names: [n for n in names if n in skip], dirs_exist_ok=True)
        return True
    except (OSError, shutil.Error):
        return False


def _data_home(data: Path) -> None:
    """A copy run from its own folder records where its data is; the first start of an installed
    copy takes that data over (copied once; the old folder is left as it was)."""
    if data.resolve() != DEFAULT_DATA.resolve():
        return   # demo, an extra account, or POPPED_DATA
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

# Extra Steam accounts each have their own folder under the main data folder: data/accounts/<steamid>/
ROOT = DATA.parent.parent if DATA.parent.name == "accounts" else DATA

# Data format version of everything in ROOT. Bump DATA_V only when saved data changes shape in a way
# an older Popped can't read, and add the step that converts it to MIGRATIONS[new number].
# updater.py makes a restore point before every update, so going back to an older version can put
# the matching data back.
DATA_V = 1
MIGRATIONS: dict = {}   # {n: fn(root: Path)}: upgrades data from format n-1 to n
F_DATA_V = ROOT / "data-version.json"


def check_data_version() -> dict:
    """Run once at start. Upgrades older data step by step; leaves data from a newer Popped alone
    and reports it, so the UI can offer the restore point from before that update."""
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
F_LIBRARY = DATA / "library.json"
F_HLTB_OLD = DATA / "hltb_cache.json"   # left by Popped 0.1; removed (HowLongToBeat's terms don't allow reading it)
F_STORE = DATA / "store_cache.json"
F_SETS = DATA / "ach_sets.json"   # Steam achievement sets per game (IPlayerService/GetGameAchievements)
F_FRIENDS = DATA / "friends.json"
F_WISHLIST = DATA / "wishlist.json"
F_OVERRIDES = DATA / "overrides.json"

STEAM_API = "https://api.steampowered.com"
STORE = "https://store.steampowered.com"

SECRETS = ("key", "sgdb_key", "yt_key")   # never sent to the UI, exported or imported
DEFAULT_SETTINGS = {
    "key": "", "user": "",
    "sgdb_key": "",             # optional SteamGridDB key: fills in art Steam doesn't have
    "yt_key": "",               # optional YouTube Data API key: video guides inside Popped
    "auto_refresh": True,
    "store_region": "nl",
    "diff": {"easy": 20.0, "moderate": 5.0, "hard": 1.0},
    "quick_hours": 5.0,
    "hide_min_ach": 0,
    "hide_online_heavy": False,
    "skip_online": False,       # default for games that also have single-player: leave online achievements out of the hunt
    "look": "",                 # "" = not chosen yet: the UI shows the look picker first
    "shelves": [],              # Shelf home: user-added shelves after "Recent games", e.g. {"type": "quick"}
    "nav_sounds": False,        # menu navigation sounds (each look has its own set)
    "companion": {"mode": "auto", "hotkey": "Ctrl+Shift+Tab", "auto_open": True},   # in-game companion (Map/Checklist/Guides/Notes)
    "native_titlebar": False,   # True: Windows' own title bar instead of the look's (takes effect on the next start)
    "update_channel": "stable",  # installed copies: "stable" or "beta" (GitHub pre-releases too)
    "update_mode": "ask",       # installed copies: "ask" (show what's new, you press Update) or "auto"; chosen on first launch
    "close_action": "ask",      # closing the window: "ask" (once), "tray" (keep running) or "quit"
    "alerts": {"sales": True, "friends": True, "streak": True, "patches": True, "streak_time": "20:00"},
    "hide_spoilers": True,      # blur hidden achievements you haven't unlocked yet
    "start_page": "home",       # "home" or "last": reopen on the page you closed Popped on
    "home_feed": "news",        # Home: "news" or "changelogs" (patch notes of recent + tracked games)
    "news_sources": ["steam", "pc", "deck"],   # see feeds.NEWS_GROUPS
    "release_filters": ["reviewed"],  # Home "New on PC" chips: reviewed, genres, big, ach
    "default_sort": "recent",   # Library opens with the most recently played games first
    "art_v": 0,                 # bumped by "Update art now" so the UI skips its cached copies
    "weights": {"genre": 1.0, "quick": 1.0, "backlog": 0.6, "dev": 0.6},
    "rotate_seconds": 8,
    "pace": {"mode": "manual", "factor": 1.0},
    "friends": {"enabled": True, "max_friends": 30, "max_shared_games": 40},
    "session_poll_seconds": 90,
    "notify": {},
}
DEFAULT_USER = {"tracked": [], "hidden": [], "notes": {}, "goals": [], "deadlines": [], "challenges": {"circle": [], "races": []},
                "pins": [],        # [{"appid", "api", "t"}]: achievements pinned to Home
                "ach_notes": {},   # {"<appid>": {"<api>": "note"}}
                "sets": {},        # {"<appid>": {"<groupid>": "skip" | "count"}}: achievement sets you count or skip
                "online": {},      # {"<appid>": "skip" | "count"}: your choice per game (else settings.skip_online)
                "plans": {},       # {"<appid>": ["api", ...]}: your hunt order for a game
                "session_goal": None,   # {"appid", "apis": [...], "t"}: achievements to go for this session
                "maps": {},        # {"<appid>": {"source": "pins" or "link", "url", "title"}}: the companion's map
                "pinmaps": {},     # {"<appid>": {"image", "markers": [{"x", "y", "label", "api", "done"}]}}: your own map
                "times": {}}       # {"<appid>": hours}: your own time to 100%

session = requests.Session()
session.headers["User-Agent"] = "Popped/4.0 (local app)"
_io_lock = threading.RLock()


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #
def _read(path: Path) -> bytes:
    """read_bytes, retried: on Windows opening a file at the moment save_json replaces it says "Access is denied"."""
    for i in range(40):
        try:
            with _io_lock:   # never while this process replaces a file (reads at runtime are rare and small)
                return path.read_bytes()
        except PermissionError:
            if i == 39:
                raise
            time.sleep(0.025 * (1 + i // 10))


def load_json(path: Path, default):
    try:
        raw = _read(path)
        if raw.startswith(b"\xef\xbb\xbf"):   # a BOM from a file edited by hand in Notepad / PowerShell
            raw = raw[3:]
        return orjson.loads(raw) if orjson else json.loads(raw.decode("utf-8"))
    except (FileNotFoundError, ValueError):   # orjson.JSONDecodeError and json.JSONDecodeError are ValueErrors
        return json.loads(json.dumps(default))


def _replace(tmp: Path, path: Path) -> None:
    """os.replace, retried: on Windows it fails with "Access is denied" while another thread (load_json),
    the search indexer or an antivirus scan has the target open for a moment."""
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
            except TypeError:   # something orjson can't encode: fall back to the standard library
                pass
        tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        _replace(tmp, path)


def deep_merge(base: dict, over: dict) -> dict:
    out = json.loads(json.dumps(base))
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


OLD_ICON_HOST = "https://steamcdn-a.akamaihd.net/steamcommunity/public/images/apps/"
NEW_ICON_HOST = "https://shared.fastly.steamstatic.com/community_assets/images/apps/"


def icon_url(url: str) -> str:
    """Steam's schema still hands out achievement icons on its old image host, which no longer has newer
    games' icons (404). Steam's current host serves old and new ones alike."""
    return NEW_ICON_HOST + url[len(OLD_ICON_HOST):] if isinstance(url, str) and url.startswith(OLD_ICON_HOST) else url


def _same_kind(base, v) -> bool:
    if base is None:
        return True
    if isinstance(base, bool):
        return isinstance(v, bool)
    if isinstance(base, (int, float)):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return isinstance(v, type(base))


def typed_merge(base: dict, over) -> dict:
    """deep_merge for data read from disk or a backup file: a value of the wrong kind (a list where the default
    is a dict, text where it's a number...) keeps the default, so a damaged or hand-edited file can't break pages.
    Keys the defaults don't know are kept as they are."""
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
    """GET returning parsed JSON. 4xx -> {'_error': code}. Network failure -> None."""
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


def store_get(path: str, params: dict):
    return http_get_json(f"{STORE}/{path}", params)


# --------------------------------------------------------------------------- #
# Achievement flag guesses (keywords)
# --------------------------------------------------------------------------- #
FLAG_RULES = {
    "online": re.compile(
        r"\b(online|multi-?player|co-?op|cooperative|pvp|ranked|matchmaking|versus mode|vs\.? mode|"
        r"with (a )?friends?|another player|other players?|lobby|leaderboards?|server)\b", re.I),
    "difficulty": re.compile(
        r"\b(on|in) (the )?(hard|harder|hardest|nightmare|insane|expert|legendary|veteran|brutal|"
        r"hardcore|ironman|highest|maximum)\b|"
        r"\b(hard|hardcore|nightmare|insane|expert|legendary|ironman|permadeath|realistic)\s+(mode|difficulty)\b|"
        r"\bhighest difficulty\b", re.I),
    "missable": re.compile(
        r"\b(without (dying|taking (any )?damage|being (seen|detected|spotted|hit)|getting hit|using|killing|saving)|"
        r"no (deaths?|damage)|deathless|flawless|in (one|a single) (run|sitting|playthrough|life|go|session)|"
        r"under \d+\s*(seconds|minutes|hours|mins?|secs?)|within \d+\s*(seconds|minutes|hours)|speed-?run|"
        r"missable|before (leaving|finishing|completing|the end)|point of no return|"
        r"all (endings|collectibles|secrets)|every (ending|collectible|secret))\b", re.I),
    "seasonal": re.compile(
        r"\b(halloween|christmas|xmas|holiday (event|season)|winter (event|holiday)|summer event|spring event|"
        r"lunar new year|easter|thanksgiving|valentine'?s|anniversary event|limited[- ]time|seasonal|"
        r"during (the|an?) [\w' -]{0,30}event|event[- ](only|exclusive))\b", re.I),
    "grind": re.compile(
        r"\b\d{1,3}(,\d{3})+|\b\d{3,}\s+(times|kills|enemies|games|matches|wins|rounds|levels|days|hours|coins|gold)\b|"
        r"\b(reach|get to|attain) (level|rank) \d{2,}\b|\bmax(imum)? level\b", re.I),
}


def flag_achievement(name: str, desc: str) -> list[str]:
    text = f"{name or ''} — {desc or ''}"
    return [k for k, rx in FLAG_RULES.items() if rx.search(text)]


# --------------------------------------------------------------------------- #
# Game name cleaning
# --------------------------------------------------------------------------- #
def clean_name(name: str) -> str:
    name = re.sub(r"[™®©]", "", name or "").replace("’", "'")
    return re.sub(r"\s+", " ", name).strip()


# --------------------------------------------------------------------------- #
# Store details
# --------------------------------------------------------------------------- #
DECK = {0: "unknown", 1: "unsupported", 2: "playable", 3: "verified"}


FETCH_STALL = 90   # seconds without any finished game before a refresh gives up on the rest (they keep old data)
STORE_V = 4  # bump to re-fetch cached store details when their shape changes
GENRE_TAGS = 8  # top Steam tags kept per game; they act as its genres (filter + suggestions)
# Descriptive or meta tags that say nothing about what kind of game it is: skipped as genres
NOT_GENRES = {
    "Singleplayer", "Multiplayer", "Great Soundtrack", "Atmospheric", "Beautiful", "Classic", "Cult Classic",
    "Masterpiece", "Addictive", "Funny", "Cute", "Colorful", "Family Friendly", "Relaxing", "Difficult",
    "Replay Value", "Short", "Controller", "Moddable", "Remake", "Remaster", "Early Access", "Free to Play",
    "Mature", "Nudity", "Sexual Content", "Violent", "Gore", "Blood", "Female Protagonist", "Male Protagonist",
    "Multiple Endings", "Choices Matter", "Character Customization", "Hand-drawn", "Stylized", "2D", "3D",
    "2.5D", "Pixel Graphics", "Cartoony", "Cartoon", "Realistic", "Cinematic", "Soundtrack", "Epic",
    "Minimalist", "Dark", "Dark Humor", "Emotional", "Lore-Rich", "Immersive", "Great Story", "Physics",
    "Fast-Paced", "Old School", "Retro", "Nostalgia", "Inventory Management", "Procedural Generation",
    "Split Screen", "Local Multiplayer", "Steam Machine", "Benchmark", "Feature Film", "Documentary",
}


def fetch_ach_sets(appid: int) -> dict | None:
    """Steam's achievement sets for a game (no key): IPlayerService/GetGameAchievements gives "groups"
    (name, DLC appid, order, archived) and each achievement's groupid and archived flag. Only games with
    two or more sets keep the set map; archived achievements are kept either way. None = Steam didn't answer."""
    try:
        r = session.get("https://api.steampowered.com/IPlayerService/GetGameAchievements/v1/",
                        params={"appid": int(appid), "language": "english"}, timeout=20)
        if r.status_code != 200:
            return None
        d = (r.json() or {}).get("response") or {}
    except Exception:  # noqa: BLE001
        return None
    achs = d.get("achievements") or []
    groups = {gr.get("groupid"): gr for gr in d.get("groups") or [] if gr.get("ispublic", True) and not gr.get("developeronly")}
    used = {a.get("groupid", 0) for a in achs}
    keep = [{"id": gid, "name": gr.get("localized_name") or "", "dlc": int(gr.get("dlcappid") or 0),
             "order": int(gr.get("order") or 0), "archived": bool(gr.get("archived"))}
            for gid, gr in groups.items() if gid in used]
    arch = [a["internal_name"] for a in achs if a.get("archived") or (groups.get(a.get("groupid")) or {}).get("archived")]
    out = {"arch": arch} if arch else {}
    if len(keep) > 1:
        out["groups"] = keep
        out["of"] = {a["internal_name"]: a.get("groupid", 0) for a in achs}
    return out


def fetch_store_batch(appids: list[int], cc: str) -> dict[int, dict]:
    """Store details plus art paths for many games, 50 per request (IStoreBrowseService/GetItems,
    no key). Replaces the old per-game appdetails + Deck report calls (2 requests and a 1.4 s pause
    per game). 'genres' holds the game's top Steam tags. Games Steam no longer lists get ok=False."""
    from feeds import tag_names  # feeds imports this module, so import lazily
    names = tag_names()
    out: dict[int, dict] = {}
    for i in range(0, len(appids), 50):
        chunk = appids[i:i + 50]
        req = {"ids": [{"appid": a} for a in chunk], "context": {"language": "english", "country_code": cc.upper()},
               "data_request": {"include_assets": True, "include_basic_info": True, "include_tag_count": 20,
                                "include_platforms": True, "include_release": True, "include_all_purchase_options": True}}
        data = steam_get("IStoreBrowseService/GetItems/v1/", {"input_json": json.dumps(req)})
        items = ((data or {}).get("response") or {}).get("store_items", []) if isinstance(data, dict) else []
        for it in items:
            appid = int(it.get("appid") or 0)
            if not appid or it.get("success") != 1:
                continue
            a = it.get("assets") or {}
            fmt = a.get("asset_url_format")
            url = (lambda k: CDN + fmt.replace("${FILENAME}", a[k]) if fmt and a.get(k) else "")
            ico = a.get("community_icon")
            cats = it.get("categories") or {}
            ctrl_ids = set(cats.get("controller_categoryids") or [])
            players = set(cats.get("supported_player_categoryids") or [])
            info = it.get("basic_info") or {}
            bp = it.get("best_purchase_option") or {}
            rel = (it.get("release") or {}).get("steam_release_date") or (it.get("release") or {}).get("original_release_date")
            tags = [names[t["tagid"]] for t in sorted(it.get("tags") or [], key=lambda t: -t.get("weight", 0))
                    if t.get("tagid") in names and names[t["tagid"]] not in NOT_GENRES][:GENRE_TAGS]
            free = bool(it.get("is_free"))
            out[appid] = {
                "ok": True, "v": STORE_V, "at": time.time(), "name": it.get("name", ""),
                "genres": tags,
                "multiplayer": bool(players & {1, 9, 36, 38, 49}),
                "singleplayer": 2 in players,
                "controller": "full" if 28 in ctrl_ids else "partial" if 18 in ctrl_ids else "none",
                "developers": [d["name"] for d in info.get("developers") or [] if d.get("name")],
                "publishers": [d["name"] for d in info.get("publishers") or [] if d.get("name")],
                "header": url("header"),
                "short": info.get("short_description") or "",
                "release": time.strftime("%d %b, %Y", time.localtime(rel)) if rel else "",
                "has_ach": 22 in (cats.get("feature_categoryids") or []),
                "is_free": free,
                "price": bp.get("formatted_final_price") or ("Free" if free else ""),
                "price_initial": bp.get("formatted_original_price") or "",
                "discount": bp.get("discount_pct") or 0,
                "deck": DECK.get((it.get("platforms") or {}).get("steam_deck_compat_category"), "unknown"),
                "assets": {"cover": url("library_capsule_2x") or url("library_capsule"),
                           "hero": url("library_hero"), "header": url("header"), "capsule": url("main_capsule"),
                           "icon": f"{COMMUNITY_ICONS}{appid}/{ico}.jpg" if ico else "",
                           "v": ASSETS_V, "at": time.time()},
            }
    return out


CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/"


COMMUNITY_ICONS = "https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/"
ASSETS_V = 2  # bump to re-fetch cached asset lookups when their shape changes
SGDB = "https://www.steamgriddb.com/api/v2"
SGDB_KINDS = {"icon": ("icons", {"mimes": "image/png"}), "cover": ("grids", {"dimensions": "600x900,342x482,660x930"}),
              "hero": ("heroes", {}), "logo": ("logos", {"mimes": "image/png"})}


def sgdb_art(appid: int, key: str, kinds: list[str]) -> dict:
    """Best-rated SteamGridDB image of each kind for a Steam game (safe-for-work, non-humour, static).
    Raises PermissionError if the key is rejected, so the caller can stop and say so."""
    out = {"at": time.time()}
    for kind in kinds:
        ep, extra = SGDB_KINDS[kind]
        try:
            r = session.get(f"{SGDB}/{ep}/steam/{appid}", timeout=20, headers={"Authorization": f"Bearer {key}"},
                            params={**extra, "nsfw": "false", "humor": "false", "types": "static"})
        except requests.RequestException:
            continue
        if r.status_code == 401:
            raise PermissionError("SteamGridDB didn't accept the API key.")
        if r.status_code == 429:
            time.sleep(5)
        if r.status_code != 200:
            continue
        try:
            items = r.json().get("data") or []
        except ValueError:
            items = []
        if items and items[0].get("url"):
            out[kind] = items[0]["url"]
        time.sleep(0.15)
    return out


# --------------------------------------------------------------------------- #
# Backend
# --------------------------------------------------------------------------- #
class Backend:
    def __init__(self):
        from notifier import DEFAULT_NOTIFY
        self.data_info = check_data_version()   # before anything is read
        self.settings = typed_merge(DEFAULT_SETTINGS, load_json(F_SETTINGS, {}))
        self.clean_settings()
        self.settings["notify"] = deep_merge(DEFAULT_NOTIFY, self.settings.get("notify") or {})
        if not self.settings.get("_sort_v2"):   # Library now opens on the most recently played games
            if self.settings.get("default_sort") == "left":
                self.settings["default_sort"] = "recent"
            self.settings["_sort_v2"] = True
        self.notifier = None
        self.user = typed_merge(DEFAULT_USER, load_json(F_USER, {}))
        self.clean_user()
        self.lib = load_json(F_LIBRARY, {})
        F_HLTB_OLD.unlink(missing_ok=True)
        self.store = load_json(F_STORE, {})
        if any("sh" in v for v in self.store.values() if isinstance(v, dict)):   # Steam Hunters data from 0.1
            for v in self.store.values():
                if isinstance(v, dict):
                    v.pop("sh", None)
            save_json(F_STORE, self.store)
        self.sets = load_json(F_SETS, {})
        self.friends = load_json(F_FRIENDS, {})
        self.wishlist = load_json(F_WISHLIST, {})
        self.progress = {"running": False, "stage": "", "done": 0, "total": 0, "message": "", "error": ""}
        self.friend_progress = {"running": False, "done": 0, "total": 0, "message": ""}
        self.session = None
        self.window = None
        self.art_port = 0               # local art cache server (artcache.serve), 0 = not running
        self.after_refresh = None       # callback when a refresh ends (popped.py: prefetch art)
        self.auto_after_play = False    # main app only: quick refresh when a game closes
        self.ui_hooks: dict = {}        # popped.py: "hide", "quit" (window/tray actions) and "alerts" (alerts.Alerts)
        self._last_auto = 0.0
        self._games_by_id = {}
        self._index()
        if self.settings.get("_flags_v", 1) < 2 and self.lib.get("games"):   # new "seasonal" flag: re-read old descriptions once
            for g in self.lib["games"]:
                for a in g.get("achievements", []):
                    a["flags"] = flag_achievement(a.get("name", ""), a.get("desc", ""))
            save_json(F_LIBRARY, self.lib)
            self.settings["_flags_v"] = 2
            self.save_settings()

    # ---------------- persistence ----------------
    def _index(self):
        self._games_by_id = {g["appid"]: g for g in self.lib.get("games", [])}

    def save_user(self):
        save_json(F_USER, self.user)

    def clean_user(self):
        """Entries of the wrong kind inside your data (a damaged file or hand-edited backup) are dropped."""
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
        u["times"] = {k: v for k, v in u["times"].items()
                      if str(k).isdigit() and isinstance(v, (int, float)) and not isinstance(v, bool) and 0 < v <= 10000}
        u["plans"] = {k: [a for a in v if isinstance(a, str)] for k, v in u["plans"].items() if str(k).isdigit() and isinstance(v, list)}
        u["pins"] = [p for p in u["pins"] if isinstance(p, dict) and p.get("api") and str(p.get("appid", "")).isdigit()]
        for key in ("notes", "ach_notes", "sets", "online", "maps", "pinmaps"):
            u[key] = {k: v for k, v in u[key].items() if str(k).isdigit()}
        for key in ("ach_notes", "sets", "maps", "pinmaps"):
            u[key] = {k: v for k, v in u[key].items() if isinstance(v, dict)}
        u["online"] = {k: v for k, v in u["online"].items() if v in ("skip", "count")}
        u["deadlines"] = [d for d in u["deadlines"] if isinstance(d, dict) and isinstance(d.get("date"), str)]
        if "showcases" in u and not (isinstance(u["showcases"], list) and all(isinstance(x, str) for x in u["showcases"])):
            u.pop("showcases")
        if "favorite_game" in u and (isinstance(u["favorite_game"], bool) or not isinstance(u["favorite_game"], (int, type(None)))):
            u.pop("favorite_game")
        u["goals"] = [g for g in u["goals"] if isinstance(g, dict)]
        if not isinstance(u.get("session_goal"), (dict, type(None))):
            u["session_goal"] = None
        ch = u["challenges"]
        ch["circle"] = [x for x in ch["circle"] if isinstance(x, str)] if isinstance(ch.get("circle"), list) else []
        ch["races"] = [r for r in ch["races"] if isinstance(r, dict)] if isinstance(ch.get("races"), list) else []

    def clean_settings(self):
        """Difficulty thresholds: numbers from 0 to 100, Easy >= Moderate >= Hard (otherwise the labels break)."""
        d = self.settings.get("diff") if isinstance(self.settings.get("diff"), dict) else {}
        vals = []
        for k, dflt in (("easy", 20.0), ("moderate", 5.0), ("hard", 1.0)):
            try:
                v = float(d.get(k, dflt))
            except (TypeError, ValueError):
                v = dflt
            vals.append(min(100.0, max(0.0, v)) if math.isfinite(v) else dflt)
        e, m, h = vals
        self.settings["diff"] = {**d, "easy": e, "moderate": min(m, e), "hard": min(h, m, e)}
        self.settings["shelves"] = [x for x in self.settings["shelves"] if isinstance(x, dict) and isinstance(x.get("type"), str)]
        self.settings["news_sources"] = [x for x in self.settings["news_sources"] if isinstance(x, str)]
        self.settings["release_filters"] = [x for x in self.settings["release_filters"] if isinstance(x, str)]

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
        resp = (data or {}).get("response", {})
        if resp.get("success") == 1:
            return resp["steamid"]
        if data and data.get("_error") in (401, 403):
            raise RuntimeError("Steam rejected the API key. Check it in Settings.")
        raise RuntimeError(f"Couldn't find the Steam profile '{user}'. Use your profile URL or SteamID64.")

    # ---------------- Refresh pipeline ----------------
    def start_refresh(self, full: bool = False):
        if self.progress["running"]:
            return {"ok": False, "message": "Already refreshing"}
        if not self.settings["key"] or not self.settings["user"]:
            return {"ok": False, "message": "Add your Steam API key and profile in Settings first."}
        self.progress = {"running": True, "stage": "Starting", "done": 0, "total": 0, "message": "", "error": ""}
        threading.Thread(target=self._refresh, args=(full,), daemon=True).start()
        return {"ok": True}

    def _p(self, stage=None, done=None, total=None, message=None):
        if stage is not None:
            self.progress["stage"] = stage
        if done is not None:
            self.progress["done"] = done
        if total is not None:
            self.progress["total"] = total
        if message is not None:
            self.progress["message"] = message

    def _refresh(self, full: bool):
        try:
            key = self.settings["key"].strip()
            self._p("Finding your profile")
            steamid = self.resolve_steamid()
            ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": steamid})
            p = (((ps or {}).get("response") or {}).get("players") or [{}])[0]
            player = {"steamid": steamid, "name": p.get("personaname", "Steam player"),
                      "avatar": p.get("avatarfull", ""), "url": p.get("profileurl", "")}

            self._p("Loading your library")
            owned = steam_get("IPlayerService/GetOwnedGames/v1/", {
                "key": key, "steamid": steamid, "include_appinfo": 1, "include_played_free_games": 1})
            if not owned or "_error" in owned:
                raise RuntimeError("Steam refused the library request. Check your API key.")
            games_raw = (owned.get("response") or {}).get("games")
            if games_raw is None:
                raise RuntimeError("Your library came back empty. On Steam, set Privacy → Game details to Public.")

            rec = steam_get("IPlayerService/GetRecentlyPlayedGames/v1/", {"key": key, "steamid": steamid, "count": 3})
            recent = [g["appid"] for g in ((rec or {}).get("response") or {}).get("games", [])][:3]

            prev = {} if full else {g["appid"]: g for g in self.lib.get("games", [])}
            prev_nostats = set() if full else set(self.lib.get("no_achievements", []))
            prev_owned = {} if full else {g["appid"]: g for g in self.lib.get("owned", []) if isinstance(g, dict) and "appid" in g}
            noach_at = {} if full else {k: v for k, v in (self.lib.get("no_ach_at") or {}).items() if isinstance(v, (int, float))}
            basics = []
            for g in games_raw:
                icon = (f"https://media.steampowered.com/steamcommunity/public/images/apps/"
                        f"{g['appid']}/{g['img_icon_url']}.jpg") if g.get("img_icon_url") else ""
                basics.append({"appid": g["appid"], "name": g.get("name", f"App {g['appid']}"),
                               "playtime_h": round(g.get("playtime_forever", 0) / 60, 1),
                               "last_played": g.get("rtime_last_played", 0), "icon": icon,
                               "pt2w": round(g.get("playtime_2weeks", 0) / 60, 1)})

            # Quick refresh: re-fetch achievements only for games whose playtime/last-played changed.
            # Global unlock rates of untouched games are refreshed in daily slices: each game is due
            # 7-13 days after its last fetch (spread by appid), and at most 1/7 of the library per
            # refresh, so there's never one big weekly batch.
            day = 86400
            todo, keep, due = [], [], []
            for b in basics:
                old = prev.get(b["appid"])
                if old and old.get("playtime_h") == b["playtime_h"] and old.get("last_played") == b["last_played"]:
                    if time.time() - old.get("fetched_at", 0) > (7 + b["appid"] % 7) * day:
                        due.append((old.get("fetched_at", 0), b, old))
                    else:
                        keep.append({**old, **b})
                elif not old and b["appid"] in prev_nostats:
                    # known to have no achievements: ask Steam again only after you played it, or about once
                    # a month (a developer can add achievements). It used to ask about every played one on
                    # every refresh: 83 extra Steam calls, ~20 s, at each start and after each game.
                    po = prev_owned.get(b["appid"]) or {}
                    unchanged = b["playtime_h"] == 0 or po.get("last_played") == b["last_played"]
                    if unchanged and time.time() - noach_at.get(str(b["appid"]), 0) < (30 + b["appid"] % 7) * day:
                        continue
                    todo.append(b)
                else:
                    todo.append(b)
            due.sort(key=lambda x: x[0])
            cap = math.ceil(len(prev) / 7) if prev else len(due)
            todo += [b for _, b, _ in due[:cap]]
            keep += [{**old, **b} for _, b, old in due[cap:]]

            self._p("Checking achievements", 0, len(todo))
            results, no_ach = [], set(a for a in prev_nostats if a in {b["appid"] for b in basics})
            done = 0
            # Results come in as they finish (one slow game doesn't hold up the progress), and a game
            # whose requests hang is given up on after STALL seconds without any result: it keeps its
            # old data and is tried again next time. (A hung Steam request once froze a refresh at
            # 30/83 for over 5 minutes.)
            pool = ThreadPoolExecutor(max_workers=12)
            futs = {pool.submit(self._fetch_game, key, steamid, b, prev.get(b["appid"])): b for b in todo}
            left = set(futs)
            try:
                while left:
                    finished, left = wait(left, timeout=FETCH_STALL, return_when=FIRST_COMPLETED)
                    if not finished:   # nothing came back for FETCH_STALL seconds: give up on the rest
                        for fut in left:
                            if futs[fut]["appid"] in prev:
                                results.append(prev[futs[fut]["appid"]])
                        break
                    for fut in finished:
                        done += 1
                        try:
                            res = fut.result()
                        except Exception:  # noqa: BLE001  one game failing must not end the refresh
                            res = {"_failed": True}
                        b = futs[fut]
                        self._p(done=done, message=b.get("name", ""))
                        if res.get("_failed"):
                            if b["appid"] in prev:   # Steam didn't answer: keep what we had, retry next refresh
                                results.append(prev[b["appid"]])
                            elif b["appid"] in no_ach:
                                # A known game without achievements that Steam errors on: some always
                                # answer "Internal server error" (~20 s of retries each), so it's
                                # checked again only once played or after the usual month
                                noach_at[str(b["appid"])] = time.time()
                        elif res.get("total_ach"):
                            results.append(res)
                            no_ach.discard(res["appid"])
                            noach_at.pop(str(res["appid"]), None)
                        else:
                            no_ach.add(res["appid"])
                            noach_at[str(res["appid"])] = time.time()
            finally:
                pool.shutdown(wait=False, cancel_futures=True)
            games = keep + results

            # Save the library now, so games and achievements show while the slower parts below
            # (store details and art) are still filling in.
            # The UI notices progress["lib_at"] change and reloads.
            self.lib = {"player": player, "games": games, "owned": basics, "recent": recent,
                        "no_achievements": sorted(no_ach), "refreshed_at": time.time(),
                        "no_ach_at": {k: v for k, v in noach_at.items() if str(k).isdigit() and int(k) in no_ach}}
            save_json(F_LIBRARY, self.lib)
            self._index()
            self.progress["lib_at"] = time.time()

            # Store details (tags, controller, Deck, price) and art paths: 50 games per request,
            # so even a big library takes seconds. Refreshed monthly.
            self._store_update([g["appid"] for g in games])
            try:
                self._sets_update(games)
            except Exception:  # noqa: BLE001  achievement sets are optional
                pass
            try:
                self._fetch_sgdb([g["appid"] for g in games])
            except Exception:  # noqa: BLE001  art is optional; the UI falls back to plain CDN paths
                pass
            self.progress["lib_at"] = time.time()   # new genres/art: let the UI reload
            if self.after_refresh:
                self.after_refresh()   # art paths are known now: start caching art

            self.lib = {"player": player, "games": games, "owned": basics, "recent": recent,
                        "no_achievements": sorted(no_ach), "refreshed_at": time.time(),
                        "no_ach_at": {k: v for k, v in noach_at.items() if str(k).isdigit() and int(k) in no_ach}}
            save_json(F_LIBRARY, self.lib)
            self._index()
            try:
                import forecast
                forecast.record(self)   # daily playtime snapshot: the 100% forecast's pace
            except Exception:  # noqa: BLE001
                pass

            if self.settings["friends"]["enabled"] and not self.friends.get("refreshed_at"):
                self._p("Loading friends")
                self._refresh_friends()
            self._p("Done", message="")
        except Exception as e:
            self.progress["error"] = str(e)
        finally:
            self.progress["running"] = False
            if self.after_refresh:
                try:
                    self.after_refresh()
                except Exception:  # noqa: BLE001
                    pass

    def game_started(self, appid: int):
        """A game with achievements started: open the companion by itself (Settings › In-game companion)."""
        cfg = self.settings.get("companion") or {}
        fn = self.ui_hooks.get("companion_auto")
        if not fn or not cfg.get("auto_open", True) or int(appid) not in self._games_by_id:
            return
        try:
            fn(int(appid))
        except Exception:  # noqa: BLE001
            pass

    def game_ended(self, appid: int):
        """A game closed (seen by the popup watcher or the session timer): quick refresh shortly
        after, so new achievements and playtime show without pressing Refresh."""
        if not (self.auto_after_play and self.settings.get("auto_refresh") and self.settings.get("key")):
            return
        if time.time() - self._last_auto < 120:
            return
        self._last_auto = time.time()

        def later():
            time.sleep(20)  # Steam's API takes a moment to catch up on playtime
            self.start_refresh()
        threading.Thread(target=later, daemon=True).start()

    def _fetch_game(self, key, steamid, basic, old) -> dict | None:
        data = steam_get("ISteamUserStats/GetPlayerAchievements/v1/",
                         {"key": key, "steamid": steamid, "appid": basic["appid"], "l": "english"})
        ps = (data or {}).get("playerstats") or {}
        achs = ps.get("achievements") or []
        if not achs:
            # "Requested app has no stats" (or a game with stats but no achievements) means there's
            # nothing to hunt; no answer, or any other error (429, 5xx, private), isn't that
            if data is None or (not ps.get("success") and "no stats" not in str(ps.get("error", "")).lower()):
                return {"_failed": True}
            return {**basic, "total_ach": 0}
        # Schema (names/icons) rarely changes: reuse the old one if the count matches
        old_meta = {a["api"]: a for a in (old or {}).get("achievements", [])}
        if old_meta and len(old_meta) == len(achs) and any(v.get("icon") for v in old_meta.values()):
            meta = {k: {"displayName": v["name"], "description": v["desc"], "icon": v["icon"],
                        "icongray": v["icongray"], "hidden": v.get("hidden")} for k, v in old_meta.items()}
        else:
            schema = steam_get("ISteamUserStats/GetSchemaForGame/v2/",
                               {"key": key, "appid": basic["appid"], "l": "english"})
            meta = {a["name"]: a for a in
                    (((schema or {}).get("game") or {}).get("availableGameStats") or {}).get("achievements", [])}
        gl = steam_get("ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": basic["appid"]})
        pcts = {a["name"]: float(a["percent"])
                for a in ((gl or {}).get("achievementpercentages") or {}).get("achievements", [])}
        out = []
        for a in achs:
            api = a["apiname"]
            m = meta.get(api, {})
            name = m.get("displayName") or a.get("name") or api
            desc = m.get("description") or a.get("description") or ""
            out.append({
                "api": api, "name": name, "desc": desc, "hidden": bool(m.get("hidden")),
                "icon": m.get("icon", ""), "icongray": m.get("icongray", ""),
                "pct": round(pcts[api], 1) if api in pcts else None,
                "achieved": bool(a.get("achieved")), "t": a.get("unlocktime") or 0,
                "flags": flag_achievement(name, desc),
            })
        return {**basic, "total_ach": len(out), "achievements": out, "fetched_at": time.time()}

    # ---------------- Friends ----------------
    def start_friends_refresh(self):
        if self.friend_progress["running"]:
            return {"ok": False}
        threading.Thread(target=self._refresh_friends, daemon=True).start()
        return {"ok": True}

    def _refresh_friends(self):
        fp = self.friend_progress = {"running": True, "done": 0, "total": 0, "message": "Loading friend list", "error": ""}
        try:
            key = self.settings["key"]
            steamid = (self.lib.get("player") or {}).get("steamid") or self.resolve_steamid()
            fl = steam_get("ISteamUser/GetFriendList/v1/", {"key": key, "steamid": steamid, "relationship": "friend"})
            ids = [f["steamid"] for f in ((fl or {}).get("friendslist") or {}).get("friends", [])]
            if not ids:
                fp["error"] = "No friends found. Your friends list may be private."
                return
            summaries = {}
            for i in range(0, len(ids), 100):
                ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": ",".join(ids[i:i + 100])})
                for p in ((ps or {}).get("response") or {}).get("players", []):
                    summaries[p["steamid"]] = p
            mine = {g["appid"]: g for g in self.lib.get("games", [])}
            max_f = int(self.settings["friends"]["max_friends"])
            # every friend (for the Friends list, status and search); details for the most recently online
            everyone = [self._friend_basic(summaries.get(fid, {"steamid": fid})) for fid in ids]
            ids.sort(key=lambda s: -(summaries.get(s, {}).get("lastlogoff") or 0))
            ids = ids[:max_f]
            fp["total"] = len(ids)
            friends = []
            for i, fid in enumerate(ids, 1):
                s = summaries.get(fid, {})
                fp.update(done=i, message=s.get("personaname", ""))
                friends.append(self._friend_details(fid, s, mine))
            self.friends = {"friends": friends, "all": everyone, "refreshed_at": time.time()}
            save_json(F_FRIENDS, self.friends)
        except Exception as e:
            fp["error"] = str(e)
        finally:
            fp["running"] = False

    def friend_game(self, appid: int) -> list[dict]:
        """Friends who own this game, with their progress. Fetches live for friends not cached."""
        g = self._games_by_id.get(appid)
        if not g:
            return []
        key = self.settings["key"]
        mine = {a["api"] for a in g["achievements"] if a["achieved"]}
        names = {a["api"]: a for a in g["achievements"]}
        out, changed = [], False
        for f in self.friends.get("friends", []):
            if appid not in f.get("owned", []):
                continue
            got = f["games"].get(str(appid))
            if got is None and key:
                pa = steam_get("ISteamUserStats/GetPlayerAchievements/v1/",
                               {"key": key, "steamid": f["steamid"], "appid": appid})
                achs = (((pa or {}).get("playerstats") or {}).get("achievements")) or []
                got = [a["apiname"] for a in achs if a.get("achieved")]
                f["games"][str(appid)] = got
                changed = True
            got = set(got or [])
            theirs_only = [{"name": names[a]["name"], "icon": names[a]["icon"], "pct": names[a]["pct"]}
                           for a in got - mine if a in names]
            out.append({"steamid": f["steamid"], "name": f["name"], "avatar": f["avatar"], "url": f["url"],
                        "got": sorted(got), "unlocked": len(got), "total": g["total_ach"],
                        "pct": round(100 * len(got) / g["total_ach"], 1) if g["total_ach"] else 0,
                        "they_have": sorted(theirs_only, key=lambda x: -(x["pct"] or 0))})
        if changed:
            save_json(F_FRIENDS, self.friends)
        return sorted(out, key=lambda x: -x["pct"])

    def leaderboard(self) -> dict:
        mine = self._games_by_id
        rows = []
        me = self.lib.get("player") or {}

        def stats_for(game_map: dict[str, list]) -> dict:
            pcts, perfect, ach = [], 0, 0
            for appid, got in game_map.items():
                g = mine.get(int(appid))
                if not g or not g["total_ach"]:
                    continue
                n = len(got)
                pcts.append(n / g["total_ach"] * 100)
                perfect += n >= g["total_ach"]
                ach += n
            return {"games": len(pcts), "avg": round(sum(pcts) / len(pcts), 1) if pcts else 0,
                    "perfect": perfect, "achievements": ach}

        for f in self.friends.get("friends", []):
            if f.get("private") or not f["games"]:
                continue
            mine_same = {a: [x["api"] for x in mine[int(a)]["achievements"] if x["achieved"]]
                         for a in f["games"] if int(a) in mine}
            rows.append({"steamid": f["steamid"], "name": f["name"], "avatar": f["avatar"], "url": f["url"],
                         "them": stats_for(f["games"]), "you": stats_for(mine_same)})
        private = sum(1 for f in self.friends.get("friends", []) if f.get("private"))
        return {"me": {"name": me.get("name"), "avatar": me.get("avatar")}, "rows": rows,
                "private": private, "refreshed_at": self.friends.get("refreshed_at")}

    # ---------------- Pinned achievements (Home to-do list) ----------------
    def pinned(self) -> list[dict]:
        out = []
        for p in self.user.get("pins", []):
            g = self._games_by_id.get(p["appid"])
            a = next((x for x in (g or {}).get("achievements", []) if x["api"] == p["api"]), None)
            if a:
                out.append({"appid": g["appid"], "game": g["name"], "api": a["api"], "name": a["name"], "desc": a["desc"],
                            "icon": a["icon"], "icongray": a["icongray"], "pct": a["pct"], "hidden": a["hidden"],
                            "achieved": a["achieved"], "t": a["t"], "pinned_at": p.get("t", 0)})
        return out

    # ---------------- Friends: details, live status, profiles, activity ----------------
    PERSONA = {0: "offline", 1: "online", 2: "busy", 3: "away", 4: "away", 5: "online", 6: "online"}

    @staticmethod
    def _friend_basic(p: dict) -> dict:
        return {"steamid": p.get("steamid"), "name": p.get("personaname", "Friend"), "avatar": p.get("avatarmedium", ""),
                "avatar_full": p.get("avatarfull", ""), "url": p.get("profileurl", ""), "lastlogoff": p.get("lastlogoff", 0)}

    def _friend_achs(self, fid: str, appid: int, english: bool = False) -> list[dict] | None:
        params = {"key": self.settings["key"], "steamid": fid, "appid": appid}
        if english:
            params["l"] = "english"
        pa = steam_get("ISteamUserStats/GetPlayerAchievements/v1/", params)
        achs = ((pa or {}).get("playerstats") or {}).get("achievements")
        return achs if isinstance(achs, list) else None

    def _friend_details(self, fid: str, summary: dict, mine: dict) -> dict:
        """Shared games and unlocked achievements (with unlock times) of one friend; 8 games at a time."""
        key = self.settings["key"]
        max_g = int(self.settings["friends"]["max_shared_games"])
        og = steam_get("IPlayerService/GetOwnedGames/v1/", {"key": key, "steamid": fid, "include_played_free_games": 1})
        owned = [g["appid"] for g in ((og or {}).get("response") or {}).get("games", [])] if og else []
        shared = sorted((a for a in owned if a in mine), key=lambda a: -mine[a]["playtime_h"])
        games, unlocks = {}, []
        with ThreadPoolExecutor(max_workers=8) as pool:
            for appid, achs in zip(shared[:max_g], pool.map(lambda a: self._friend_achs(fid, a), shared[:max_g])):
                if achs:
                    got = [a for a in achs if a.get("achieved")]
                    games[str(appid)] = [a["apiname"] for a in got]
                    unlocks += [[appid, a["apiname"], a.get("unlocktime") or 0] for a in got if a.get("unlocktime")]
        unlocks.sort(key=lambda u: -u[2])
        return {**self._friend_basic({**summary, "steamid": fid}), "private": not owned, "owned": shared,
                "owned_all": owned,   # every appid they own: "friends who own it" on store pages
                "owned_count": len(owned), "games": games, "unlocks": unlocks[:200], "at": time.time()}

    def friend_status(self, force: bool = False) -> dict[str, dict]:
        """Live online / in-game status of every friend (100 per request), cached for 2 minutes."""
        c = getattr(self, "_fstatus", None)
        if c and not force and time.time() - c["at"] < 120:
            return c["data"]
        ids = [f["steamid"] for f in (self.friends.get("all") or self.friends.get("friends") or [])]
        key = self.settings.get("key")
        if not ids or not key:
            return {}
        data = {}
        for i in range(0, len(ids), 100):
            ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": ",".join(ids[i:i + 100])})
            for p in ((ps or {}).get("response") or {}).get("players", []):
                data[p["steamid"]] = self._presence(p)
        self._fstatus = {"at": time.time(), "data": data}
        return data

    def _presence(self, p: dict) -> dict:
        game = {"appid": int(p["gameid"]), "name": p.get("gameextrainfo") or ""} if str(p.get("gameid", "")).isdigit() else None
        if game and not game["name"]:
            g = self._games_by_id.get(game["appid"])
            game["name"] = g["name"] if g else ""
        return {**self._friend_basic(p), "state": "ingame" if game else self.PERSONA.get(p.get("personastate", 0), "offline"),
                "game": game, "created": p.get("timecreated"), "country": p.get("loccountrycode", ""),
                "public": p.get("communityvisibilitystate") == 3}

    def _board_stats(self, game_map: dict) -> dict:
        pcts, perfect, ach = [], 0, 0
        for appid, got in game_map.items():
            g = self._games_by_id.get(int(appid))
            if not g or not g["total_ach"]:
                continue
            n = len(got)
            pcts.append(n / g["total_ach"] * 100)
            perfect += n >= g["total_ach"]
            ach += n
        return {"games": len(pcts), "avg": round(sum(pcts) / len(pcts), 1) if pcts else 0, "perfect": perfect, "achievements": ach}

    def friends_list(self, force_status: bool = False) -> dict:
        """Every friend with live status, plus head-to-head numbers for those with details."""
        st = self.friend_status(force_status)
        stored = {f["steamid"]: f for f in self.friends.get("friends", [])}
        everyone = self.friends.get("all") or list(stored.values())
        out = []
        for a in everyone:
            sid = a["steamid"]
            s, f = st.get(sid) or {}, stored.get(sid)
            them = you = None
            if f and not f.get("private") and f.get("games"):
                mine_same = {k: [x["api"] for x in self._games_by_id[int(k)]["achievements"] if x["achieved"]]
                             for k in f["games"] if int(k) in self._games_by_id}
                them, you = self._board_stats(f["games"]), self._board_stats(mine_same)
            out.append({"steamid": sid, "name": s.get("name") or a.get("name"), "avatar": s.get("avatar") or a.get("avatar"),
                        "state": s.get("state", "offline"), "game": s.get("game"), "lastlogoff": s.get("lastlogoff") or a.get("lastlogoff") or 0,
                        "shared": len(f["owned"]) if f else None, "private": f.get("private") if f else None, "them": them, "you": you})
        me = self.lib.get("player") or {}
        return {"me": {"name": me.get("name"), "avatar": me.get("avatar")}, "friends": out,
                "refreshed_at": self.friends.get("refreshed_at"), "status_at": (getattr(self, "_fstatus", None) or {}).get("at")}

    def friend_profile(self, sid: str) -> dict | None:
        """One friend's page: status, head-to-head on shared games, their showcase and recent unlocks."""
        sid = str(sid)
        key = self.settings.get("key")
        stored = next((f for f in self.friends.get("friends", []) if f["steamid"] == sid), None)
        known = next((f for f in (self.friends.get("all") or []) if f["steamid"] == sid), None)
        if not (stored or known) or not key:
            return None
        pres = self.friend_status().get(sid)
        if not pres:
            ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": sid})
            pl = ((ps or {}).get("response") or {}).get("players") or []
            pres = self._presence(pl[0]) if pl else {**(known or stored), "state": "offline", "game": None}
        if not stored or time.time() - stored.get("at", 0) > 3 * 86400 or "unlocks" not in stored:
            # not among the friends loaded by the last refresh (or old): load this one now
            fresh = self._friend_details(sid, {"personaname": pres.get("name"), "avatarmedium": pres.get("avatar"),
                                               "avatarfull": pres.get("avatar_full"), "profileurl": pres.get("url"),
                                               "lastlogoff": pres.get("lastlogoff")}, self._games_by_id)
            lst = [f for f in self.friends.get("friends", []) if f["steamid"] != sid] + [fresh]
            self.friends["friends"] = lst
            save_json(F_FRIENDS, self.friends)
            stored = fresh
        out = self._profile_view(sid, pres, stored)
        out["level"] = self._steam_level(sid)
        return out

    def _steam_level(self, sid: str):
        """A player's Steam level (GetSteamLevel; None for private profiles), cached 6 hours."""
        cache = self.__dict__.setdefault("_levels", {})
        hit = cache.get(sid)
        if hit and time.time() - hit[0] < 6 * 3600:
            return hit[1]
        lv = steam_get("IPlayerService/GetSteamLevel/v1/", {"key": self.settings["key"], "steamid": sid})
        level = ((lv or {}).get("response") or {}).get("player_level")
        if lv is not None:
            cache[sid] = (time.time(), level)
        return level

    def _profile_view(self, sid: str, pres: dict, stored: dict) -> dict:
        mine = self._games_by_id
        shared = []
        for appid in stored.get("owned", []):
            g = mine.get(appid)
            if not g:
                continue
            got = stored["games"].get(str(appid))
            you_n = sum(a["achieved"] for a in g["achievements"])
            shared.append({"appid": appid, "name": g["name"], "total": g["total_ach"], "you": you_n,
                           "them": len(got) if got is not None else None, "icon": g.get("icon", "")})
        shared.sort(key=lambda x: (-(max(x["you"], x["them"] or 0) / (x["total"] or 1)), x["name"]))
        perfect = [x for x in shared if x["them"] is not None and x["them"] >= x["total"]]
        rare = []
        for appid, apis in stored.get("games", {}).items():
            g = mine.get(int(appid))
            if not g:
                continue
            meta = {a["api"]: a for a in g["achievements"]}
            rare += [{"appid": g["appid"], "game": g["name"], "name": meta[a]["name"], "icon": meta[a]["icon"], "pct": meta[a]["pct"]}
                     for a in apis if a in meta and meta[a]["pct"] is not None]
        rare.sort(key=lambda x: x["pct"])
        recent, feed = self._friend_recent(sid), []
        for appid, api, t in stored.get("unlocks", [])[:60]:
            g = mine.get(appid)
            m = next((a for a in g["achievements"] if a["api"] == api), None) if g else None
            if m:
                feed.append({"appid": appid, "game": g["name"], "name": m["name"], "desc": m["desc"], "icon": m["icon"], "pct": m["pct"], "t": t, "owned": True})
        for r in recent:
            feed += r.pop("unlocks", [])
        seen, uniq = set(), []
        for u in sorted(feed, key=lambda u: -u["t"]):
            k = (u["appid"], u["name"])
            if k not in seen:
                seen.add(k)
                uniq.append(u)
        mine_same = {k: [x["api"] for x in mine[int(k)]["achievements"] if x["achieved"]] for k in stored.get("games", {}) if int(k) in mine}
        return {"steamid": sid, "presence": pres, "private": stored.get("private"), "owned_count": stored.get("owned_count"),
                "them": self._board_stats(stored.get("games", {})), "you": self._board_stats(mine_same),
                "me": {"name": (self.lib.get("player") or {}).get("name"), "avatar": (self.lib.get("player") or {}).get("avatar")},
                "shared": shared, "perfect": perfect, "rarest": rare[:12], "recent": recent, "unlocks": uniq[:40],
                "loaded_at": stored.get("at")}

    # ---------------- any public Steam profile ----------------
    def resolve_profile(self, query: str) -> str | None:
        """A SteamID64 from a profile link, a custom URL name or a SteamID64."""
        q = (query or "").strip().rstrip("/")
        m = re.search(r"steamcommunity\.com/(id|profiles)/([^/?#]+)", q)
        if m:
            kind, q = m.groups()
            if kind == "profiles" and re.fullmatch(r"7656\d{13}", q):
                return q
        if re.fullmatch(r"7656\d{13}", q):
            return q
        if not re.fullmatch(r"[\w.-]{2,64}", q):
            return None
        data = steam_get("ISteamUser/ResolveVanityURL/v1/", {"key": self.settings["key"], "vanityurl": q})
        r = (data or {}).get("response") or {}
        return r.get("steamid") if r.get("success") == 1 else None

    def player_profile(self, query: str) -> dict:
        """Look up any public Steam profile and compare it with yours (like a friend's page)."""
        if not self.settings.get("key"):
            return {"error": "Add your Steam Web API key first."}
        sid = self.resolve_profile(query)
        if not sid:
            return {"error": "Couldn't find that Steam profile. Paste a profile link, custom URL name or SteamID64."}
        if sid == (self.lib.get("player") or {}).get("steamid"):
            return {"redirect": "#/me"}
        if any(f["steamid"] == sid for f in (self.friends.get("all") or self.friends.get("friends") or [])):
            return {"redirect": f"#/friend/{sid}"}
        cache = self.__dict__.setdefault("_players", {})
        hit = cache.get(sid)
        ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": self.settings["key"], "steamids": sid})
        pl = ((ps or {}).get("response") or {}).get("players") or []
        if not pl:
            return {"error": "Steam didn't return that profile."}
        pres = self._presence(pl[0])
        if pl[0].get("communityvisibilitystate") != 3:
            return {"steamid": sid, "presence": pres, "private": True, "stranger": True, "shared": [], "perfect": [], "rarest": [],
                    "recent": [], "unlocks": [], "them": self._board_stats({}), "you": self._board_stats({}), "me": {}}
        if not hit or time.time() - hit["at"] > 1800:
            hit = cache[sid] = {"at": time.time(), "details": self._friend_details(sid, pl[0], self._games_by_id)}
        out = self._profile_view(sid, pres, hit["details"])
        out.update(stranger=True, level=self._steam_level(sid))
        return out

    def _friend_recent(self, sid: str) -> list[dict]:
        """Their recently played games (last 2 weeks) with progress and recent unlocks; cached 10 minutes."""
        cache = self.__dict__.setdefault("_frecent", {})
        hit = cache.get(sid)
        if hit and time.time() - hit["at"] < 600:
            return json.loads(json.dumps(hit["data"]))
        key = self.settings["key"]
        rp = steam_get("IPlayerService/GetRecentlyPlayedGames/v1/", {"key": key, "steamid": sid, "count": 6})
        games = ((rp or {}).get("response") or {}).get("games") or []

        def one(g):
            appid = g["appid"]
            achs = self._friend_achs(sid, appid, english=True) or []
            mine = self._games_by_id.get(appid)
            meta = {a["api"]: a for a in (mine or {}).get("achievements", [])}
            got = [a for a in achs if a.get("achieved")]
            icon = f"https://media.steampowered.com/steamcommunity/public/images/apps/{appid}/{g['img_icon_url']}.jpg" if g.get("img_icon_url") else ""
            unl = [{"appid": appid, "game": g.get("name", ""), "name": meta.get(a["apiname"], {}).get("name") or a.get("name") or a["apiname"],
                    "desc": meta.get(a["apiname"], {}).get("desc") or a.get("description", ""), "icon": meta.get(a["apiname"], {}).get("icon", ""),
                    "game_icon": icon, "pct": meta.get(a["apiname"], {}).get("pct"), "t": a.get("unlocktime") or 0, "owned": bool(mine)}
                   for a in got if a.get("unlocktime")]
            return {"appid": appid, "name": g.get("name", ""), "icon": icon, "hours_2w": round(g.get("playtime_2weeks", 0) / 60, 1),
                    "hours": round(g.get("playtime_forever", 0) / 60, 1), "unlocked": len(got), "total": len(achs),
                    "owned": bool(mine), "unlocks": sorted(unl, key=lambda u: -u["t"])[:15]}
        with ThreadPoolExecutor(max_workers=6) as pool:
            data = list(pool.map(one, games))
        cache[sid] = {"at": time.time(), "data": data}
        return json.loads(json.dumps(data))

    def friends_owning(self, appid: int) -> dict:
        """Store page: friends who own a game (any game, owned by you or not) and how far they got."""
        appid = int(appid)
        cache = self.__dict__.setdefault("_fown", {})
        hit = cache.get(appid)
        if hit and time.time() - hit["at"] < 600:
            return hit["data"]
        fr = self.friends.get("friends", [])
        known = [f for f in fr if "owned_all" in f]
        owners = [f for f in known if appid in f["owned_all"]]
        mine = self._games_by_id.get(appid)

        def one(f):
            got = f["games"].get(str(appid))
            total = mine["total_ach"] if mine else None
            if got is None:
                achs = self._friend_achs(f["steamid"], appid) or []
                got, total = [a["apiname"] for a in achs if a.get("achieved")], len(achs) or total
            return {"steamid": f["steamid"], "name": f["name"], "avatar": f["avatar"], "unlocked": len(got), "total": total,
                    "pct": round(100 * len(got) / total, 1) if total else None}
        with ThreadPoolExecutor(max_workers=8) as pool:
            rows = list(pool.map(one, owners[:16]))
        rows.sort(key=lambda r: -(r["pct"] or 0))
        data = {"friends": rows, "more": max(0, len(owners) - 16), "checked": len(known), "total": len(fr),
                "needs_refresh": bool(fr) and not known}
        cache[appid] = {"at": time.time(), "data": data}
        return data

    def friends_activity(self) -> dict:
        """Home panel: friends in-game right now, and recent friend unlocks in games you own."""
        st = self.friend_status()
        ingame = sorted((s for s in st.values() if s.get("state") == "ingame"), key=lambda s: s["name"].lower())
        mine, feed = self._games_by_id, []
        cutoff = time.time() - 14 * 86400
        for f in self.friends.get("friends", []):
            for appid, api, t in f.get("unlocks", [])[:40]:
                if t < cutoff:
                    break
                g = mine.get(appid)
                m = next((a for a in g["achievements"] if a["api"] == api), None) if g else None
                if m:
                    feed.append({"steamid": f["steamid"], "friend": f["name"], "avatar": f["avatar"], "appid": appid, "game": g["name"],
                                 "name": m["name"], "icon": m["icon"], "pct": m["pct"], "t": t, "you_have": m["achieved"]})
        feed.sort(key=lambda u: -u["t"])
        return {"ingame": [{"steamid": s["steamid"], "name": s["name"], "avatar": s["avatar"], "game": s["game"],
                            "owned": bool(s["game"] and s["game"]["appid"] in mine)} for s in ingame],
                "unlocks": feed[:12], "has_friends": bool(self.friends.get("friends") or self.friends.get("all"))}

    # ---------------- Wishlist ----------------
    def start_wishlist_refresh(self):
        threading.Thread(target=self._refresh_wishlist, daemon=True).start()
        return {"ok": True}

    def _refresh_wishlist(self):
        self.wishlist["running"] = True
        self.wishlist["error"] = ""
        try:
            steamid = (self.lib.get("player") or {}).get("steamid") or self.resolve_steamid()
            wl = steam_get("IWishlistService/GetWishlist/v1/", {"steamid": steamid, "key": self.settings["key"]})
            items = ((wl or {}).get("response") or {}).get("items", [])
            out = []
            self.wishlist["total"] = len(items)
            # prices change: refresh wishlist store details daily (batched, 50 per request)
            self._store_update([it["appid"] for it in items], max_age=86400)
            for i, it in enumerate(items, 1):
                appid = it["appid"]
                self.wishlist["done"] = i
                st = self.store.get(str(appid)) or {}
                if not st.get("ok") or not st.get("has_ach"):
                    continue
                gl = steam_get("ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid})
                pcts = [float(a["percent"]) for a in ((gl or {}).get("achievementpercentages") or {}).get("achievements", [])]
                if not pcts:
                    continue
                out.append({"appid": appid, "name": st.get("name", ""), "header": st.get("header", ""),
                            "price": st.get("price", ""), "price_initial": st.get("price_initial", ""),
                            "discount": st.get("discount", 0), "total_ach": len(pcts),
                            "rarest_pct": round(min(pcts), 1),
                            "genres": st.get("genres", []), "deck": st.get("deck", "unknown"),
                            "controller": st.get("controller", "none")})
            self._fetch_sgdb([o["appid"] for o in out])
            self.wishlist = {"items": out, "refreshed_at": time.time()}
            save_json(F_WISHLIST, self.wishlist)
        except Exception as e:
            self.wishlist["error"] = str(e)
        finally:
            self.wishlist["running"] = False

    def _sets_update(self, games: list[dict], max_age: float = 14 * 86400):
        """Steam's achievement sets (base game, DLC, modes) and archived achievements for every game.
        Asked again after 14 days, or right away when a game's achievement count changes."""
        def due(g):
            c = self.sets.get(str(g["appid"]))
            # spread by appid (14 to 20 days), so the whole library isn't due on the same day
            return not c or c.get("n") != g["total_ach"] or time.time() - c.get("at", 0) > max_age * (1 + (g["appid"] % 7) / 14)
        need = [g for g in games if g.get("total_ach") and due(g)]
        if not need:
            return
        self._p("Checking achievement sets", 0, len(need))
        done = 0

        def one(g):
            return g, fetch_ach_sets(g["appid"])
        with ThreadPoolExecutor(max_workers=12) as pool:
            for g, got in pool.map(one, need):
                done += 1
                if got is not None:
                    self.sets[str(g["appid"])] = {**got, "n": g["total_ach"], "at": time.time()}
                if done % 50 == 0:
                    self._p(done=done)
        self._p(done=len(need))
        save_json(F_SETS, self.sets)

    def hunt_info(self, g: dict, st: dict | None = None) -> dict:
        """What you hunt in a game: online achievements (counted or skipped), Steam's achievement sets
        (each counted or skipped), and archived achievements (retired by the developer). Returns
        {"online", "sets", "excl": {api: "online" | "set" | "archived"}}."""
        appid = g["appid"]
        online = self.online_mode(g, st)
        c = self.sets.get(str(appid)) or {}
        excl = {a: "archived" for a in c.get("arch") or []}
        sets = []
        groups = c.get("groups") or []
        if len(groups) > 1:
            of = c.get("of") or {}
            got = {a["api"] for a in g["achievements"] if a["achieved"]}
            local = self.local_dlc(appid)
            mine = (self.user.get("sets") or {}).get(str(appid)) or {}
            for gr in sorted(groups, key=lambda x: x.get("order", 0)):
                apis = [a for a, gid in of.items() if gid == gr["id"] and a not in excl]
                if not apis:
                    continue
                n_got = sum(1 for a in apis if a in got)
                owned = None if local is None or not gr.get("dlc") else gr["dlc"] in local
                # default: the base game counts; a DLC set counts once you own it or have started it
                default_skip = bool(gr.get("dlc")) and not n_got and owned is not True
                own = mine.get(str(gr["id"]), "")
                skip = (own == "skip") if own else default_skip
                sets.append({"id": gr["id"], "name": gr.get("name") or "Base game", "dlc": gr.get("dlc", 0),
                             "total": len(apis), "unlocked": n_got, "done": n_got == len(apis), "skip": skip, "own": own, "def": default_skip,
                             "why": "" if own or not default_skip else ("not_owned" if owned is False else "not_started"),
                             "archived": bool(gr.get("archived"))})
                if skip:
                    for a in apis:
                        excl.setdefault(a, "set")
        if online["skip"]:
            for a in g["achievements"]:
                if "online" in a["flags"]:
                    excl.setdefault(a["api"], "online")
        return {"online": online, "sets": sets, "excl": excl}

    def local_dlc(self, appid: int):
        """DLC you own for a game, from its Steam manifest (None when the game isn't installed)."""
        a = steamlocal.installed().get(int(appid))
        return set(a.get("dlc") or []) if a else None

    def _store_update(self, appids: list[int], force: bool = False, max_age: float = 30 * 86400):
        """Batched store details + art paths for games whose cached entry is missing, old or outdated."""
        def stale(a):
            x = self.store.get(str(a)) or {}
            return force or x.get("v") != STORE_V or time.time() - x.get("at", 0) > max_age
        need = [a for a in dict.fromkeys(appids) if stale(a)]
        if not need:
            return
        self._p("Fetching store details & art", 0, len(need))
        got = fetch_store_batch(need, self.settings.get("store_region", "nl"))
        for a in need:
            old = self.store.get(str(a)) or {}
            # remember misses too (delisted games), so we don't ask again every refresh
            self.store[str(a)] = {**({k: old[k] for k in ("sgdb",) if k in old}),
                                  **(got.get(a) or {"ok": False, "v": STORE_V, "at": time.time(), "assets": {}})}
        self._p(done=len(need))
        save_json(F_STORE, self.store)

    def _fetch_sgdb(self, appids: list[int], force: bool = False):
        """With a SteamGridDB key: fill in whatever Steam doesn't have (icon, tall cover, hero), plus a
        logo for every game (Steam's logo.png can't be checked ahead of time; the UI tries it first)."""
        key = (self.settings.get("sgdb_key") or "").strip()
        if not key:
            return
        icons = {g["appid"]: g.get("icon") for g in self.lib.get("games", [])}
        todo = []
        for a in appids:
            st = self.store.setdefault(str(a), {"at": 0})
            old = st.get("sgdb") or {}
            if not force and old and time.time() - old.get("at", 0) < 30 * 86400:
                continue
            have = st.get("assets") or {}
            kinds = [k for k, ok in (("icon", icons.get(a) or have.get("icon")), ("cover", have.get("cover")),
                                     ("hero", have.get("hero"))) if not ok] + ["logo"]
            todo.append((a, kinds))
        if not todo:
            return
        self._p("Getting art from SteamGridDB", 0, len(todo))
        for i, (a, kinds) in enumerate(todo, 1):
            try:
                self.store[str(a)]["sgdb"] = sgdb_art(a, key, kinds)
            except PermissionError as e:
                self.progress["error"] = str(e)
                break
            self._p(done=i)
            if i % 20 == 0:
                save_json(F_STORE, self.store)
        save_json(F_STORE, self.store)

    def start_art_refresh(self):
        """Settings > 'Update art now': look up Steam art (and SteamGridDB, with a key) for every game."""
        if self.progress.get("running"):
            return {"ok": False, "message": "A refresh is already running."}
        self.progress = {"running": True, "stage": "Fetching art", "done": 0, "total": 0, "message": "", "error": ""}

        def run():
            try:
                ids = [g["appid"] for g in self.lib.get("games", [])] + [w["appid"] for w in self.wishlist.get("items", [])]
                self._store_update(ids, force=True)
                self._fetch_sgdb(ids, force=True)
                import artcache
                artcache.forget(ids)
                self.settings["art_v"] = int(self.settings.get("art_v") or 0) + 1
                self.save_settings()
            except Exception as e:  # noqa: BLE001
                self.progress["error"] = str(e)
            finally:
                self.progress["running"] = False
                if self.after_refresh:
                    self.after_refresh()
        threading.Thread(target=run, daemon=True).start()
        return {"ok": True}

    # ---------------- Derived data ----------------
    def pace_factor(self) -> dict:
        """No outside completion times any more (Steam Hunters was left out 2026-12-03), so there's nothing
        to learn a pace from: your own time to 100% is already your own estimate."""
        return {"factor": 1.0, "learned": None, "samples": 0}

    def difficulty(self, pct, done) -> str:
        if done:
            return "done"
        if pct is None:
            return "unknown"
        d = self.settings["diff"]
        return "easy" if pct >= d["easy"] else "moderate" if pct >= d["moderate"] else "hard" if pct >= d["hard"] else "brutal"

    def local_state(self, appid: int) -> dict:
        """Installed? size on disk, download/update state (read from Steam's own files, see steamlocal)."""
        a = steamlocal.installed().get(int(appid))
        if not a or a["state"] in ("uninstalling", "unknown"):
            return {"installed": False, "size": 0, "inst_state": a["state"] if a else ""}
        return {"installed": a["state"] != "queued", "size": a["size"], "inst_state": a["state"],
                "dl_pct": round(100 * a["downloaded"] / a["to_download"], 1) if a["to_download"] else None}

    def online_mode(self, g: dict, st: dict | None = None) -> dict:
        """Online achievements in a game: how many, whether the game is online only (no single-player on
        its store page, or 90%+ of its achievements look online), and whether you skip them. Online-only
        games never skip: there would be nothing left to hunt."""
        st = st if st is not None else self.store.get(str(g["appid"]), {})
        n = sum(1 for a in g["achievements"] if "online" in a["flags"])
        only = bool((st.get("ok") and st.get("singleplayer") is False) or (n and n >= 0.9 * len(g["achievements"])))
        mine = (self.user.get("online") or {}).get(str(g["appid"]))
        skip = bool(n and not only and (mine == "skip" if mine else self.settings.get("skip_online")))
        return {"n": n, "only": only, "skip": skip, "own": mine or ""}

    def time_100(self, appid: int, st: dict | None = None) -> tuple:
        """Hours to 100%: your own time for the game ("own"; also the old overrides.json "hours").
        No outside source: HowLongToBeat's terms don't allow apps to read it, and Steam Hunters is left out
        until its owner says apps may use its data."""
        own = (self.user.get("times") or {}).get(str(int(appid)))
        if own is None and F_OVERRIDES.exists():
            own = (load_json(F_OVERRIDES, {}).get(str(int(appid))) or {}).get("hours")
        if own is not None:
            try:
                return float(own), "own"
            except (TypeError, ValueError):
                pass
        return None, ""

    def summary(self, g: dict, pace: float) -> dict:
        st = self.store.get(str(g["appid"]), {})
        achs = g["achievements"]
        unlocked = sum(a["achieved"] for a in achs)
        hi = self.hunt_info(g, st)
        onl, excl = hi["online"], hi["excl"]
        locked = [a for a in achs if not a["achieved"]]
        why = Counter(excl[a["api"]] for a in locked if a["api"] in excl)
        if why:   # what's left to hunt: difficulty and warnings leave skipped and archived ones out
            locked = [a for a in locked if a["api"] not in excl]
        known = [a["pct"] for a in locked if a["pct"] is not None]
        rarest = min(known) if known else None
        done = unlocked == g["total_ach"]
        c100, src = self.time_100(g["appid"], st)
        est = None
        if c100:
            c = c100 * pace
            if done:
                est = 0.0
            elif unlocked:
                est = round(max(c * (1 - unlocked / g["total_ach"]), c - g["playtime_h"]), 1)
            else:
                est = round(c, 1)
        flags = Counter(f for a in locked for f in a["flags"])
        all_online = sum(1 for a in achs if "online" in a["flags"])
        completed_at = max((a["t"] for a in achs), default=0) if done else 0
        return {
            "appid": g["appid"], "name": g["name"],
            "icon": g.get("icon") or (st.get("assets") or {}).get("icon") or (st.get("sgdb") or {}).get("icon", ""),
            "playtime_h": g["playtime_h"], "last_played": g.get("last_played", 0),
            "total_ach": g["total_ach"], "unlocked": unlocked, "left": g["total_ach"] - unlocked,
            "pct": round(100 * unlocked / g["total_ach"], 1), "done": done, "completed_at": completed_at,
            "rarest_pct": rarest, "diff": self.difficulty(rarest, done),
            "c100_h": c100, "time_src": src, "est_left_h": est,
            "header": st.get("header", ""), "assets": art_urls(g["appid"], st), "genres": st.get("genres", []),
            "controller": st.get("controller", "unknown") if st.get("ok") else "unknown",
            "deck": st.get("deck", "unknown"), "developers": st.get("developers", []),
            "publishers": st.get("publishers", []), "short": st.get("short", ""),
            "flags_left": dict(flags), "online_heavy": all_online >= max(2, 0.3 * g["total_ach"]),
            "online": onl, "skipped_left": why["online"], "set_skipped_left": why["set"], "archived_left": why["archived"],
            "hunt_left": len(locked),
            "sets": {"n": len(hi["sets"]), "done": sum(1 for x in hi["sets"] if x["done"])} if hi["sets"] else None,
            "tracked": g["appid"] in self.user["tracked"], "hidden": g["appid"] in self.user["hidden"],
            **self.local_state(g["appid"]),
        }

    def visible(self, s: dict) -> bool:
        if s["hidden"]:
            return False
        if s["total_ach"] < int(self.settings.get("hide_min_ach") or 0):
            return False
        if self.settings.get("hide_online_heavy") and s["online_heavy"]:
            return False
        return True

    def all_summaries(self) -> list[dict]:
        pace = self.pace_factor()["factor"]
        return [self.summary(g, pace) for g in self.lib.get("games", [])]

    # ---------------- Suggestions ----------------
    def suggestions(self, summaries: list[dict], n: int = 8) -> list[dict]:
        w = self.settings["weights"]
        played = sorted((s for s in summaries if s["playtime_h"] >= 1), key=lambda s: -s["playtime_h"])[:40]
        genre_w, dev_w = Counter(), Counter()
        series_w = Counter()
        dev_games, series_games = defaultdict(set), defaultdict(set)
        for s in played:
            wt = math.log1p(s["playtime_h"])
            for gname in s["genres"]:
                genre_w[gname] += wt
            for d in set(s["developers"] + s["publishers"]):
                dev_w[d] += wt
                dev_games[d].add(s["appid"])
            series_w[series_key(s["name"])] += wt
            series_games[series_key(s["name"])].add(s["appid"])
        # Down-weight genres that almost everything has (e.g. "Indie")
        df = Counter(gn for s in summaries for gn in set(s["genres"]))
        n_all = max(1, len(summaries))
        for gn in list(genre_w):
            genre_w[gn] *= math.log(1 + n_all / df[gn])
        gnorm = math.sqrt(sum(v * v for v in genre_w.values())) or 1
        top_by_genre = defaultdict(list)
        for s in played:
            for gname in s["genres"]:
                if len(top_by_genre[gname]) < 4:
                    top_by_genre[gname].append(s["name"])
        qh = float(self.settings["quick_hours"])
        recent = set(self.lib.get("recent", []))
        scored = []
        for s in summaries:
            if s["done"] or not self.visible(s) or s["appid"] in recent:
                continue
            g_sim = sum(genre_w[x] for x in s["genres"]) / (gnorm * math.sqrt(len(s["genres"]) or 1)) if s["genres"] else 0
            quick = 0.0
            if s["est_left_h"] is not None:
                quick = 1 / (1 + s["est_left_h"] / max(qh, 0.5))
                quick *= {"easy": 1, "moderate": .8, "hard": .5, "brutal": .25, "unknown": .6}.get(s["diff"], .6)
            backlog = 1.0 if s["playtime_h"] == 0 else 0.0
            devs = [d for d in dict.fromkeys(s["developers"] + s["publishers"]) if dev_games[d] - {s["appid"]}]
            ser = series_w.get(series_key(s["name"]), 0) if series_games[series_key(s["name"])] - {s["appid"]} else 0
            dev = 1.0 if (devs or ser) else 0.0
            parts = {"genre": w["genre"] * g_sim, "quick": w["quick"] * quick,
                     "backlog": w["backlog"] * backlog, "dev": w["dev"] * dev}
            score = sum(parts.values())
            if score <= 0:
                continue
            why = max(parts, key=parts.get)
            if why == "genre":
                gname = max(s["genres"], key=lambda x: genre_w[x])
                sg = set(s["genres"])
                like = sorted((p for p in played if p["appid"] != s["appid"] and sg & set(p["genres"])),
                              key=lambda p: (-len(sg & set(p["genres"])), -p["playtime_h"]))[:3]
                reason = (f"Because you played {random.choice(like)['name']}" if like else f"Because you like {gname} games")
            elif why == "quick":
                reason = f"Quick 100% · about {fmt_h(s['est_left_h'])} left"
            elif why == "backlog":
                reason = "From your backlog · never played"
            else:
                reason = (f"More from {devs[0]}" if devs else "From a series you've played")
            scored.append((score, reason, why, s))
        scored.sort(key=lambda x: -x[0])
        pool = scored[:24]
        picks = []
        # Weighted random sample so the carousel changes each time you open it
        while pool and len(picks) < n:
            total = sum(x[0] for x in pool)
            r, acc = random.uniform(0, total), 0
            for i, x in enumerate(pool):
                acc += x[0]
                if acc >= r:
                    picks.append(pool.pop(i))
                    break
        return [{**s, "reason": reason, "why": why} for _, reason, why, s in picks]

    # ---------------- Goals & streaks ----------------
    def unlock_days(self) -> list[int]:
        return [a["t"] for g in self.lib.get("games", []) for a in g["achievements"] if a["achieved"] and a["t"]]

    def streaks(self) -> dict:
        days = sorted({date.fromtimestamp(t) for t in self.unlock_days()})
        if not days:
            return {"current": 0, "best": 0, "last": None}
        best = cur = 1
        for a, b in zip(days, days[1:]):
            cur = cur + 1 if (b - a).days == 1 else 1
            best = max(best, cur)
        today = date.today()
        current = 0
        if (today - days[-1]).days <= 1:
            current, d = 1, days[-1]
            s = set(days)
            while d - timedelta(days=1) in s:
                current += 1
                d -= timedelta(days=1)
        return {"current": current, "best": best, "last": days[-1].isoformat()}

    def goals_progress(self, summaries) -> list[dict]:
        now = datetime.now()
        times = self.unlock_days()
        by_id = {s["appid"]: s for s in summaries}
        out = []
        for gl in self.user["goals"]:
            try:
                out.append(self._goal_item(gl, now, times, summaries, by_id))
            except (KeyError, TypeError, ValueError, AttributeError):   # a damaged goal: skip it, don't break Home and Stats
                continue
        return out

    @staticmethod
    def _goal_item(gl, now, times, summaries, by_id) -> dict:
        per = gl.get("period", "month")
        if per == "week":
            start = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        elif per == "year":
            start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        else:
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        ts = start.timestamp()
        item = {**gl}
        if gl["type"] == "achievements":
            item["current"] = sum(1 for t in times if t >= ts)
            item["label"] = f"Unlock {gl['target']} achievements this {per}"
        elif gl["type"] == "perfect":
            item["current"] = sum(1 for s in summaries if s["done"] and s["completed_at"] >= ts)
            item["label"] = f"Finish {gl['target']} game{'s' if int(gl['target']) != 1 else ''} to 100% this {per}"
        elif gl["type"] == "game":
            s = by_id.get(int(gl["appid"]))
            item["current"] = s["unlocked"] if s else 0
            item["target"] = s["total_ach"] if s else 1
            item["label"] = f"100% {s['name'] if s else 'game'}" + (f" by {gl['deadline']}" if gl.get("deadline") else "")
            item["appid"] = int(gl["appid"])
        item["pct"] = min(100, round(100 * item["current"] / max(1, int(item["target"]))))
        return item

    # ---------------- Live session ----------------
    def launch(self, appid: int):
        url = f"steam://rungameid/{appid}"
        try:
            if sys.platform.startswith("win"):
                os.startfile(url)  # type: ignore[attr-defined]
            else:
                webbrowser.open(url)
        except Exception:
            webbrowser.open(url)
        self.begin_session(appid)
        return {"ok": True}

    def begin_session(self, appid: int, from_steam: bool = False):
        """Start the live session timer (Play in Popped, or any game Steam starts while Popped runs)."""
        g = self._games_by_id.get(appid)
        if not g:
            return
        s = self.session
        if s and s.get("active") and s["appid"] == appid:
            s["seen_running"] = True
            s["from_steam"] = s.get("from_steam") or from_steam
            return
        self.session = {"appid": appid, "name": g["name"], "start": time.time(), "events": [],
                        "active": True, "seen_running": from_steam, "from_steam": from_steam, "missed": 0,
                        "baseline": [a["api"] for a in g["achievements"] if a["achieved"]], "last_check": 0}
        threading.Thread(target=self._session_loop, daemon=True).start()

    def session_unlocked(self, appid: int, items: list[dict]):
        """The popup watcher saw new unlocks: add them to the live session right away."""
        s = self.session
        if not s or not s.get("active") or s["appid"] != appid:
            return
        have = {e["api"] for e in s["events"]}
        for it in items:
            if it["api"] not in have:
                s["events"].append(it)

    def _session_loop(self):
        s = self.session
        key = self.settings["key"]
        steamid = (self.lib.get("player") or {}).get("steamid")
        while s is self.session and s["active"]:
            time.sleep(min(30, int(self.settings.get("session_poll_seconds", 90))))
            if time.time() - s["last_check"] < int(self.settings.get("session_poll_seconds", 90)):
                continue
            s["last_check"] = time.time()
            if not key or not steamid:
                continue
            pa = steam_get("ISteamUserStats/GetPlayerAchievements/v1/",
                           {"key": key, "steamid": steamid, "appid": s["appid"], "l": "english"})
            achs = (((pa or {}).get("playerstats") or {}).get("achievements")) or []
            have = set(s["baseline"]) | {e["api"] for e in s["events"]}
            g = self._games_by_id.get(s["appid"])
            meta = {a["api"]: a for a in (g or {}).get("achievements", [])}
            for a in achs:
                if a.get("achieved") and a["apiname"] not in have:
                    m = meta.get(a["apiname"], {})
                    s["events"].append({"api": a["apiname"], "name": m.get("name", a["apiname"]),
                                        "icon": m.get("icon", ""), "pct": m.get("pct"),
                                        "t": a.get("unlocktime") or int(time.time())})
                    if m:
                        m["achieved"], m["t"] = True, a.get("unlocktime") or int(time.time())
            if s.get("from_steam") and sys.platform.startswith("win"):
                continue   # Steam's own RunningAppID ends this session (notifier._track_session); a profile
                           # that hides game details made the check below end it after ~2 minutes
            ps = steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": steamid})
            p = (((ps or {}).get("response") or {}).get("players") or [{}])[0]
            if str(p.get("gameid", "")) == str(s["appid"]):
                s["seen_running"], s["missed"] = True, 0
            elif s["seen_running"]:
                s["missed"] += 1
                if s["missed"] >= 2:
                    self.end_session()
        if s["events"]:
            save_json(F_LIBRARY, self.lib)

    def ach_progress(self, appid: int, with_mtime: bool = False):
        """Counter achievements (e.g. 342/500) from Steam's local stats cache, only locked ones with a
        real counter (targets of 1 are plain unlocks). See steamlocal.ach_progress."""
        import steamlocal
        try:
            prog, mt = steamlocal.ach_progress((self.lib.get("player") or {}).get("steamid"), int(appid))
        except Exception:  # noqa: BLE001  odd file: no bars
            prog, mt = {}, 0.0
        g = self._games_by_id.get(int(appid)) or {}
        locked = {a["api"] for a in g.get("achievements", []) if not a.get("achieved")}
        prog = {k: v for k, v in prog.items() if k in locked and v["max"] > 1}
        return (prog, mt) if with_mtime else prog

    def end_session(self):
        if self.session:
            was_active = self.session.get("active")
            self.session["active"] = False
            self.session["ended"] = time.time()
            if was_active:
                self.game_ended(self.session["appid"])
        return self.session_status()

    def session_status(self):
        s = self.session
        if not s:
            return None
        out = {k: s[k] for k in ("appid", "name", "start", "events", "active")} | {"ended": s.get("ended"), "now": time.time()}
        goal = self.user.get("session_goal")
        if goal and goal.get("appid") == s["appid"]:
            g = self._games_by_id.get(s["appid"]) or {}
            meta = {a["api"]: a for a in g.get("achievements", [])}
            got = {e["api"] for e in s["events"]} | {a for a, m in meta.items() if m.get("achieved")}
            out["goal"] = [{"api": a, "name": meta.get(a, {}).get("name", a), "icon": meta.get(a, {}).get("icon", ""),
                            "pct": meta.get(a, {}).get("pct"), "done": a in got} for a in goal.get("apis", [])]
        return out


def _pictures_dir() -> Path:
    """Your Pictures folder (also when Windows moved it, e.g. into OneDrive)."""
    return _known_dir("33E28130-4E1E-4676-835A-98395C3BC3BB", "Pictures")   # FOLDERID_Pictures


def downloads_dir() -> Path:
    """Your Downloads folder (also when Windows moved it)."""
    return _known_dir("374DE290-123F-4565-9164-39C4925E467B", "Downloads")   # FOLDERID_Downloads


def _known_dir(folder_id: str, fallback: str) -> Path:
    if sys.platform.startswith("win"):
        try:
            import ctypes
            from ctypes import wintypes
            import uuid
            guid = (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(folder_id).bytes_le)
            out = ctypes.c_wchar_p()
            sh = ctypes.windll.shell32
            sh.SHGetKnownFolderPath.argtypes = (ctypes.c_void_p, wintypes.DWORD, wintypes.HANDLE, ctypes.POINTER(ctypes.c_wchar_p))
            if sh.SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(out)) == 0 and out.value:
                p = Path(out.value)
                ctypes.windll.ole32.CoTaskMemFree(out)
                return p
        except Exception:  # noqa: BLE001
            pass
    return Path.home() / fallback


NOTE_MAX = 100_000   # characters in one note (about 50 pages); user.json is rewritten on every change


# ------------------------------------------------------------------ error log (Help > Report a problem)
LOG_MAX = 256 * 1024
_log_lock = threading.Lock()
_log_seen: dict = {}


def log_error(where: str, detail: str):
    """Append an error to <data>/error.log (kept under 256 KB). The same error is written at most
    once a minute, so a loop that keeps failing can't fill the file."""
    import traceback
    detail = str(detail or "").strip() or traceback.format_exc().strip()
    sig = (where, detail[-300:])
    now = time.time()
    if now - _log_seen.get(sig, 0) < 60:
        return
    if len(_log_seen) > 500:   # Popped runs for days: forget errors older than a minute
        for k in [k for k, t in _log_seen.items() if now - t >= 60]:
            _log_seen.pop(k, None)
        if len(_log_seen) > 2000:   # a storm of different errors: start over rather than grow
            _log_seen.clear()
    _log_seen[sig] = now
    f = DATA / "error.log"
    try:
        with _log_lock:
            if f.exists() and f.stat().st_size > LOG_MAX:
                keep = f.read_bytes()[-LOG_MAX // 2:]
                cut = keep.find(b"\n[")   # start at a whole entry, never inside one (or inside a character)
                f.write_bytes(keep[cut + 1:] if cut >= 0 else keep)
            with open(f, "a", encoding="utf-8") as out:
                out.write(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] Popped {VERSION} · {where}\n{detail}\n\n")
    except OSError:
        pass


def _clipboard_png(data: bytes) -> bool:
    import ctypes
    from ctypes import wintypes
    u, k = ctypes.windll.user32, ctypes.windll.kernel32
    u.OpenClipboard.argtypes = (wintypes.HWND,)
    u.SetClipboardData.argtypes = (wintypes.UINT, wintypes.HANDLE)
    u.SetClipboardData.restype = wintypes.HANDLE
    u.RegisterClipboardFormatW.argtypes = (wintypes.LPCWSTR,)
    k.GlobalAlloc.argtypes = (wintypes.UINT, ctypes.c_size_t)
    k.GlobalAlloc.restype = wintypes.HGLOBAL
    k.GlobalLock.argtypes = (wintypes.HGLOBAL,)
    k.GlobalLock.restype = ctypes.c_void_p
    k.GlobalUnlock.argtypes = (wintypes.HGLOBAL,)
    fmt = u.RegisterClipboardFormatW("PNG")
    h = k.GlobalAlloc(0x0002, len(data))   # GMEM_MOVEABLE
    if not h:
        return False
    ptr = k.GlobalLock(h)
    ctypes.memmove(ptr, data, len(data))
    k.GlobalUnlock(h)
    if not u.OpenClipboard(None):
        return False
    try:
        u.EmptyClipboard()
        return bool(u.SetClipboardData(fmt, h))
    finally:
        u.CloseClipboard()


def art_urls(appid: int, st: dict) -> dict:
    """Best-known art for a game. The UI tries these first and falls back from there
    (plain CDN paths, then a cover built from the header image)."""
    a, sg = st.get("assets") or {}, st.get("sgdb") or {}
    return {"cover": a.get("cover", ""), "hero": a.get("hero", ""), "header": a.get("header") or st.get("header", ""),
            "logo": f"{CDN}steam/apps/{appid}/logo.png", "icon": a.get("icon", ""),
            "sg_icon": sg.get("icon", ""), "sg_cover": sg.get("cover", ""), "sg_hero": sg.get("hero", ""),
            "sg_logo": sg.get("logo", "")}


def series_key(name: str) -> str:
    n = clean_name(name).lower()
    n = re.split(r"[:\-–]", n)[0]
    n = re.sub(r"\b(\d+|ii|iii|iv|v|vi)\b", "", n)
    return re.sub(r"[^a-z ]", "", n).strip()


def fmt_h(h):
    if h is None:
        return "?"
    if h < 1:
        return f"{max(1, round(h * 60))}m"
    return f"{h:.1f}h" if h < 10 else f"{round(h)}h"


# --------------------------------------------------------------------------- #
# The API the UI talks to. Every public method takes/returns JSON-able values.
# --------------------------------------------------------------------------- #
class Api:
    # Help > Report a problem (report.py): nothing is sent anywhere
    def report_preview(self, note=""):
        import report
        return {"text": report.build(self._b, str(note or "")[:4000])}

    def report_save(self, note=""):
        import report
        try:
            path = report.save(report.build(self._b, str(note or "")[:4000]))
        except OSError as e:
            return {"ok": False, "message": f"Couldn't save the report ({e.strerror or e})."}
        return {"ok": True, "path": str(path)}

    def report_issue(self):
        import report
        return self.open_url(report.issue_url(self._b))

    def log_client_error(self, message="", where="page"):
        """Errors in Popped's own page (window.onerror / unhandled promise rejections)."""
        log_error(f"page: {str(where)[:80]}", str(message)[:4000])
        return True

    def __init__(self, backend: Backend):
        self._b = backend

    # boot / status
    def bootstrap(self):
        b = self._b
        return {"settings": {**{k: v for k, v in b.settings.items() if k not in SECRETS},
                             "key_set": bool(b.settings["key"]), "sgdb_set": bool(b.settings.get("sgdb_key")),
                             "yt_set": bool(b.settings.get("yt_key"))},
                "player": b.lib.get("player"), "refreshed_at": b.lib.get("refreshed_at"),
                "has_data": bool(b.lib.get("games")), "pace": b.pace_factor(),
                "art_base": f"http://127.0.0.1:{b.art_port}" if b.art_port else "",
                "frame": "custom" if b.ui_hooks.get("win") else "native", "icon": self.app_icon(),
                "version": VERSION, "installed": INSTALLED}

    # ---------------- updates (updater.py; Settings › Updates) ----------------
    def _upd(self):
        return getattr(self._b, "updater", None)

    def update_status(self):
        u = self._upd()
        return u.status() if u else {"enabled": False, "installed": INSTALLED, "current": VERSION}

    def update_check(self):
        u = self._upd()
        return u.check(force=True) if u else self.update_status()

    def update_install(self):
        u = self._upd()
        return u.install() if u else {"ok": False, "message": "Updates aren't available here."}

    def update_skip(self, version):
        u = self._upd()
        return u.skip(version) if u else self.update_status()

    def update_notes_seen(self):
        u = self._upd()
        return u.notes_seen() if u else self.update_status()

    # restore points and going back a version (Settings › Updates)
    def update_restore_points(self):
        u = self._upd()
        return u.restore_points() if u else []

    def update_snapshot(self):
        u = self._upd()
        return u.snapshot("manual") if u else {"ok": False, "message": "Not available here."}

    def update_restore(self, name):
        u = self._upd()
        return u.restore(name) if u else {"ok": False, "message": "Not available here."}

    def update_rollback(self):
        u = self._upd()
        return u.rollback() if u else {"ok": False, "message": "Not available here."}

    # ---------------- app icon (Settings › Look & window) ----------------
    def app_icon(self):
        import appicon
        cus = appicon.custom_files(DATA)
        ico, png = appicon.current(DATA)
        v = int(max(ico.stat().st_mtime, png.stat().st_mtime if png else 0))
        return {"custom": bool(cus), "preview": bool(png), "v": v, "name": ico.name,
                "shortcuts": {k: p.exists() for k, p in appicon.shortcut_paths().items()} if sys.platform.startswith("win") else {}}

    def set_app_icon(self, filename, b64):
        """Your own .ico or .png as Popped's icon (window, taskbar, tray, notifications, shortcuts)."""
        import appicon
        import base64
        try:
            raw = base64.b64decode(b64 or "", validate=True)
        except ValueError:
            return {"ok": False, "message": "That file couldn't be read."}
        err = appicon.save_custom(DATA, str(filename or ""), raw)
        if err:
            return {"ok": False, "message": err}
        self._icon_changed()
        return {"ok": True, **self.app_icon()}

    def clear_app_icon(self):
        import appicon
        appicon.clear_custom(DATA)
        self._icon_changed()
        return {"ok": True, **self.app_icon()}

    def _icon_changed(self):
        fn = self._b.ui_hooks.get("icon_changed")
        if fn:
            threading.Thread(target=fn, daemon=True).start()

    def make_shortcuts(self):
        """Create (or repair) the Popped shortcuts on the desktop and in the Start menu."""
        import appicon
        if not sys.platform.startswith("win"):
            return {"ok": False, "message": "Shortcuts are a Windows feature."}
        made = appicon.make_shortcuts(HERE / "popped.py", appicon.current(DATA)[0])
        if made and all(made.values()):
            self._b.settings["shortcuts_made"] = 2   # 2: they start Popped.exe
            self._b.save_settings()
            return {"ok": True, "message": "Shortcuts made on your desktop and in the Start menu."}
        return {"ok": False, "message": "Windows didn't let Popped make the shortcuts."}

    def win(self, what):
        """The look's own title bar buttons: min, max (toggles), close, or top / topleft / topright
        (resize from the top edge). Returns whether the window is maximized."""
        fn = self._b.ui_hooks.get("win")
        return fn(str(what)) if fn else False

    def status(self):
        b = self._b
        try:
            downloads = steamlocal.downloads()
        except Exception:  # noqa: BLE001  Steam files are optional
            downloads = []
        return {"refresh": b.progress, "friends": b.friend_progress, "downloads": downloads,
                "wishlist": {k: b.wishlist.get(k) for k in ("running", "done", "total", "error")},
                "session": b.session_status()}

    def refresh(self, full=False):
        return self._b.start_refresh(bool(full))

    # pages
    def home(self):
        b = self._b
        sums = b.all_summaries()
        by_id = {s["appid"]: s for s in sums}
        owned = {o["appid"]: o for o in b.lib.get("owned", [])}
        recent_ids = list(b.lib.get("recent", []))
        if len(recent_ids) < 3:
            for o in sorted(owned.values(), key=lambda o: -(o.get("last_played") or 0)):
                if o["appid"] not in recent_ids and o.get("last_played"):
                    recent_ids.append(o["appid"])
                if len(recent_ids) >= 3:
                    break
        playing = []
        for a in recent_ids[:3]:
            if a in by_id:
                playing.append(by_id[a])
            elif a in owned:
                playing.append({**owned[a], "total_ach": 0, "no_ach": True, "header": "", "pct": 0})
        pinned = [by_id[a] for a in b.user["tracked"] if a in by_id]
        auto = sorted((s for s in sums if not s["done"] and s["unlocked"] and b.visible(s)
                       and s["appid"] not in b.user["tracked"]),
                      key=lambda s: (-(s["pct"]), s["left"]))
        tracking = pinned + auto[:max(0, 6 - len(pinned))]
        vis = [s for s in sums if b.visible(s)]
        recent = sorted((s for s in vis if s["last_played"]), key=lambda s: -s["last_played"])[:18]
        return {
            "recent": recent, "pins": b.pinned(),
            "suggestions": b.suggestions(sums),
            "playing": playing, "tracking": tracking,
            "streak": b.streaks(), "goals": b.goals_progress(sums),
            "totals": {"games": len(vis), "perfect": sum(s["done"] for s in vis),
                       "unlocked": sum(s["unlocked"] for s in vis), "total": sum(s["total_ach"] for s in vis)},
        }

    def library(self):
        b = self._b
        sums = [s for s in b.all_summaries() if b.visible(s)]
        genres = Counter(gn for s in sums for gn in s["genres"])
        if b.art_port:
            # art comes from the local cache by appid, so the URLs (and the unused description)
            # don't need to cross the window bridge: this halves the payload for big libraries
            drop = ("assets", "header", "icon", "short")
            sums = [{k: v for k, v in s.items() if k not in drop} for s in sums]
        # owned games without achievements (Library's "Show games without achievements" toggle)
        no_ach = set(b.lib.get("no_achievements", []))
        hidden = set(b.user["hidden"])
        noach = []
        for o in b.lib.get("owned", []):
            if o["appid"] not in no_ach or o["appid"] in hidden:
                continue
            st = b.store.get(str(o["appid"]), {})
            noach.append({"appid": o["appid"], "name": o["name"], "no_ach": True, "playtime_h": o["playtime_h"],
                          "last_played": o.get("last_played", 0), "total_ach": 0, "unlocked": 0, "left": 0, "pct": 0,
                          "done": False, "completed_at": 0, "rarest_pct": None, "diff": "none", "est_left_h": None,
                          "c100_h": None, "main_h": None, "extra_h": None, "genres": st.get("genres", []),
                          "controller": st.get("controller", "unknown") if st.get("ok") else "unknown",
                          "deck": st.get("deck", "unknown"), "flags_left": {}, "tracked": False, "hidden": False,
                          **b.local_state(o["appid"])})
        sid = (b.lib.get("player") or {}).get("steamid")
        try:
            colls = steamlocal.collections(sid)
        except Exception:  # noqa: BLE001  Steam files are optional
            colls = []
        return {"games": sums, "genres": genres.most_common(), "noach": noach, "local": bool(steamlocal.libraries()),
                "collections": colls}

    def game(self, appid):
        b = self._b
        try:
            appid = int(appid)
        except (TypeError, ValueError):   # a hand-typed address like #/game/abc
            return None
        g = b._games_by_id.get(appid)
        if not g:
            return None
        s = b.summary(g, b.pace_factor()["factor"])
        note = b.user["notes"].get(str(appid), {"text": "", "working": []})
        achs = sorted(g["achievements"], key=lambda a: (a["achieved"], -(a["pct"] if a["pct"] is not None else -1)))
        pins = [p["api"] for p in b.user.get("pins", []) if p["appid"] == appid]
        prog = b.ach_progress(appid)
        hi = b.hunt_info(g)
        of = (b.sets.get(str(appid)) or {}).get("of") or {} if hi["sets"] else {}
        arch = set((b.sets.get(str(appid)) or {}).get("arch") or [])
        achs = [{**a, **({"prog": prog[a["api"]]} if a["api"] in prog else {}),
                 **({"skip": hi["excl"][a["api"]]} if a["api"] in hi["excl"] else {}),
                 **({"set": of[a["api"]]} if a["api"] in of else {}), **({"archived": True} if a["api"] in arch else {})} for a in achs]
        goal = b.user.get("session_goal") or {}
        import forecast
        fc = forecast.game(b, s)
        dls = [d for d in forecast.deadlines(b) if d.get("appid") == appid]
        return {**s, "forecast": fc, "deadlines": dls, "achievements": achs, "note": note, "set_list": hi["sets"], "plan": b.user.get("plans", {}).get(str(appid), []),
                "session_goal": goal.get("apis", []) if goal.get("appid") == appid else [], "ach_notes": b.user.get("ach_notes", {}).get(str(appid), {}), "pins": pins,
                "has_friends": bool(b.friends.get("friends")), "steamid": (b.lib.get("player") or {}).get("steamid")}

    def friends_list(self, force_status=False):
        return self._b.friends_list(bool(force_status))

    def friend_profile(self, steamid):
        return self._b.friend_profile(str(steamid))

    def community_profile(self, steamid, force=False):
        """The public Steam profile page's background, frame, summary, counts, friends and comments."""
        import userprofile
        sid = str(steamid or (self._b.lib.get("player") or {}).get("steamid") or "")
        return userprofile.community(sid, bool(force)) if sid.isdigit() else {"error": "No profile."}

    def recent_activity(self, steamid=None):
        import userprofile
        sid = str(steamid or (self._b.lib.get("player") or {}).get("steamid") or "")
        if not sid.isdigit() or not self._b.settings.get("key"):
            return {"games": [], "hours_2w": 0}
        return userprofile.recent_activity(self._b, sid)

    def save_showcases(self, order, favorite=None):
        """Which showcases your profile shows, in which order, and your favourite game."""
        import userprofile
        self._b.user["showcases"] = [x for x in (order or []) if x in userprofile.SHOWCASES]
        if favorite is not None:
            self._b.user["favorite_game"] = int(favorite) if str(favorite).isdigit() else None
        self._b.save_user()
        return {"ok": True}

    def friends_activity(self):
        return self._b.friends_activity()

    def friends_for_game(self, appid):
        return self._b.friend_game(int(appid))

    def stats(self):
        b = self._b
        sums = [s for s in b.all_summaries() if b.visible(s)]
        times = b.unlock_days()
        owned_rare = sorted(({"name": a["name"], "icon": a["icon"], "pct": a["pct"], "game": g["name"],
                              "appid": g["appid"], "t": a["t"]}
                             for g in b.lib.get("games", []) for a in g["achievements"]
                             if a["achieved"] and a["pct"] is not None), key=lambda x: x["pct"])[:12]
        by_genre = defaultdict(list)
        for s in sums:
            for gn in s["genres"]:
                by_genre[gn].append(s["pct"])
        genres = sorted(({"genre": k, "avg": round(sum(v) / len(v), 1), "games": len(v)}
                         for k, v in by_genre.items() if len(v) >= 2), key=lambda x: -x["games"])[:12]
        perfect = sorted(({"appid": s["appid"], "name": s["name"], "header": s["header"],
                           "t": s["completed_at"], "total": s["total_ach"]} for s in sums if s["done"]),
                         key=lambda x: -x["t"])
        return {"unlock_times": times, "rarest": owned_rare, "genres": genres, "perfect": perfect,
                "streak": b.streaks(),
                "totals": {"games": len(sums), "perfect": len(perfect),
                           "unlocked": sum(s["unlocked"] for s in sums), "total": sum(s["total_ach"] for s in sums),
                           "avg": round(sum(s["pct"] for s in sums if s["unlocked"]) / max(1, sum(1 for s in sums if s["unlocked"])), 1),
                           "hours": round(sum(s["playtime_h"] for s in sums))}}

    # local Steam data: screenshots and play sessions
    def screenshots(self, appid=None):
        """Your Steam screenshots (one game, or a count per game). Images are served by the art server."""
        sid = (self._b.lib.get("player") or {}).get("steamid")
        try:
            shots = steamlocal.screenshots(sid)
        except Exception:  # noqa: BLE001
            shots = {}
        if appid:
            return {"appid": int(appid), "shots": shots.get(int(appid), [])}
        names = {o["appid"]: o["name"] for o in self._b.lib.get("owned", [])}
        names.update({int(k): v["name"] for k, v in self._b.store.items() if v.get("name") and int(k) not in names})
        unknown = sorted(a for a in shots if a not in names)[:50]
        if unknown:   # games you no longer own (playtests, demos, refunds): ask the store, no key needed
            cc = self._b.settings.get("store_region", "nl")
            try:
                import feeds
                det = feeds.cached(f"shotnames:{','.join(map(str, unknown))}", "game",
                                   lambda: {"d": {str(k): v.get("name", "") for k, v in feeds._details(unknown, cc).items()}}).get("d") or {}
                names.update({int(k): v for k, v in det.items() if v})
            except Exception:  # noqa: BLE001
                pass
        return {"games": sorted(({"appid": a, "name": names.get(a, f"App {a}"), "n": len(v), "latest": v[0]["t"]} for a, v in shots.items()),
                                key=lambda g: -g["latest"])}

    def open_screenshot_folder(self, appid):
        """Open the game's screenshot folder in Explorer (your own Steam userdata folder only)."""
        sid = (self._b.lib.get("player") or {}).get("steamid")
        ud = steamlocal.userdata(sid)
        folder = ud / "760" / "remote" / str(int(appid)) / "screenshots" if ud else None
        if folder and folder.is_dir() and sys.platform.startswith("win"):
            os.startfile(str(folder))  # type: ignore[attr-defined]
            return True
        return False

    def play_sessions(self, appid=None):
        import sessions
        return sessions.summary(self._b, int(appid) if appid else None)

    # your profile (profile.py)
    def me_overview(self):
        import userprofile as prof
        return prof.overview(self._b)

    def me_badges(self, force=False):
        import userprofile as prof
        return prof.badges(self._b, bool(force))

    def me_history(self, q="", appid=None, month="", offset=0):
        import userprofile as prof
        return prof.history(self._b, q or "", int(appid) if appid else None, month or "", int(offset or 0))

    def me_year(self, year=None):
        import userprofile as prof
        return prof.year_review(self._b, year)

    def friends(self):
        return self._b.leaderboard()

    def refresh_friends(self):
        return self._b.start_friends_refresh()

    def wishlist(self):
        w = self._b.wishlist
        b = self._b
        items = []
        pace = b.pace_factor()["factor"]
        for it in w.get("items", []):
            c100, src = b.time_100(it["appid"])
            items.append({**it, "assets": art_urls(it["appid"], b.store.get(str(it["appid"]), {})),
                          "diff": b.difficulty(it.get("rarest_pct"), False),
                          "c100_h": round(c100 * pace, 1) if c100 else None, "time_src": src})
        if items:  # reviews + tags from the store (cached; same lookup as Home's "New on PC")
            try:
                import feeds
                cc = b.settings.get("store_region", "nl")
                ids = sorted(i["appid"] for i in items)
                det = feeds.cached(f"wishdetails:{cc}:{','.join(map(str, ids))}", "game",
                                   lambda: {"d": {str(k): v for k, v in feeds._details(ids, cc).items()}}).get("d") or {}
                for i in items:
                    d = det.get(str(i["appid"])) or {}
                    i["reviews"], i["tags"] = d.get("reviews"), d.get("tags") or []
            except Exception:  # noqa: BLE001  the page still works without them
                pass
        return {"items": items, "refreshed_at": w.get("refreshed_at"), "running": w.get("running", False),
                "error": w.get("error", "")}

    def refresh_wishlist(self):
        return self._b.start_wishlist_refresh()

    # user data
    def set_tracked(self, appid, on):
        u = self._b.user
        appid = int(appid)
        if on and appid not in u["tracked"]:
            u["tracked"].append(appid)
        if not on and appid in u["tracked"]:
            u["tracked"].remove(appid)
        self._b.save_user()
        return True

    def set_hidden(self, appid, on):
        u = self._b.user
        appid = int(appid)
        if on and appid not in u["hidden"]:
            u["hidden"].append(appid)
            if appid in u["tracked"]:
                u["tracked"].remove(appid)
        if not on and appid in u["hidden"]:
            u["hidden"].remove(appid)
        self._b.save_user()
        return True

    def hidden_games(self):
        b = self._b
        return [{"appid": a, "name": b._games_by_id[a]["name"]} for a in b.user["hidden"] if a in b._games_by_id]

    def save_plan(self, appid, order):
        """Your hunt order for a game (a list of achievement api names); an empty list resets it."""
        plans = self._b.user.setdefault("plans", {})
        if order:
            plans[str(int(appid))] = [str(a) for a in order][:500]
        else:
            plans.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def set_session_goal(self, appid, apis):
        """Achievements to go for this session (shown by the live session timer); empty clears it."""
        self._b.user["session_goal"] = {"appid": int(appid), "apis": [str(a) for a in apis][:12], "t": time.time()} if apis else None
        self._b.save_user()
        return self._b.session_status()

    def set_pin(self, appid, api, on):
        """Pin an achievement to Home's to-do list (or unpin it)."""
        appid, api = int(appid), str(api)
        pins = [p for p in self._b.user.get("pins", []) if not (p["appid"] == appid and p["api"] == api)]
        if on:
            pins.append({"appid": appid, "api": api, "t": time.time()})
        self._b.user["pins"] = pins
        self._b.save_user()
        return {"ok": True, "pins": len(pins)}

    def clear_done_pins(self):
        b = self._b
        done = {(p["appid"], p["api"]) for p in b.pinned() if p["achieved"]}
        b.user["pins"] = [p for p in b.user.get("pins", []) if (p["appid"], p["api"]) not in done]
        b.save_user()
        return {"ok": True, "removed": len(done)}

    def save_ach_note(self, appid, api, text):
        notes = self._b.user.setdefault("ach_notes", {}).setdefault(str(int(appid)), {})
        if str(text or "").strip():
            notes[str(api)] = str(text).strip()[:NOTE_MAX]
        else:
            notes.pop(str(api), None)
        self._b.save_user()
        return True

    def ach_search(self, appid, name, force=False):
        """Steam guides and threads mentioning one achievement (they open in the in-app reader)."""
        import feeds
        return feeds.ach_search(int(appid), str(name), bool(force))

    # 100% forecast, deadlines and the calendar (forecast.py)
    def forecast(self):
        import forecast
        return forecast.overview(self._b)

    def calendar(self):
        """Fast part of the calendar: deadlines, forecasts, play and unlock days (events: calendar_events)."""
        import forecast
        import sessions
        b = self._b
        return {"deadlines": forecast.deadlines(b), "forecast": forecast.overview(b),
                "play_days": sessions.summary(b, None, 26)["by_day"], "unlock_days": self._unlock_days()}

    def _unlock_days(self):
        since = time.time() - 400 * 86400
        c = Counter(time.strftime("%Y-%m-%d", time.localtime(a["t"])) for g in self._b.lib.get("games", [])
                    for a in g.get("achievements", []) if a.get("achieved") and (a.get("t") or 0) >= since)
        return dict(c)

    def calendar_events(self):
        import forecast
        try:
            return {"items": forecast.events(self._b)}
        except Exception as e:  # noqa: BLE001
            return {"items": [], "error": str(e)}

    def save_deadline(self, d):
        import forecast
        try:
            d = forecast.clean_deadline(d)
        except (ValueError, TypeError) as e:
            return {"ok": False, "message": str(e)}
        lst = [x for x in self._b.user.setdefault("deadlines", []) if x.get("id") != d["id"]]
        lst.append(d)
        self._b.user["deadlines"] = lst
        self._b.save_user()
        return {"ok": True, "deadline": d}

    def remove_deadline(self, did):
        self._b.user["deadlines"] = [x for x in self._b.user.get("deadlines", []) if x.get("id") != str(did)]
        self._b.save_user()
        return True

    def videos(self, appid, ach="", force=False):
        """YouTube guide videos for the game, or one achievement, through the YouTube Data API with the
        user's own key (played in YouTube's embedded player). Without a key: a link to YouTube's search."""
        import feeds
        b = self._b
        name = (b._games_by_id.get(int(appid)) or {}).get("name") or (b.store.get(str(int(appid))) or {}).get("name") or ""
        if not name:
            return {"items": [], "query": ""}
        try:
            return feeds.videos(name, str(ach or ""), bool(force), (b.settings.get("yt_key") or "").strip())
        except RuntimeError as e:
            return {"items": [], "query": name, "error": str(e),
                    "url": "https://www.youtube.com/results?search_query=" + requests.utils.quote(f"{name} {ach or '100% achievement guide'}")}

    def save_note(self, appid, text, working):
        self._b.user["notes"][str(int(appid))] = {"text": str(text or "")[:NOTE_MAX], "working": [str(x) for x in list(working or [])[:500]]}
        self._b.save_user()
        return True

    def add_goal(self, goal):
        if not isinstance(goal, dict) or goal.get("type") not in ("achievements", "perfect", "game"):
            return False
        goal = {k: goal[k] for k in ("type", "target", "period", "appid", "deadline") if k in goal}
        try:
            goal["target"] = max(1, int(goal.get("target") or 1))
            if goal["type"] == "game":
                goal["appid"] = int(goal["appid"])
        except (KeyError, TypeError, ValueError):
            return False
        if goal.get("period") not in (None, "week", "month", "year"):
            goal["period"] = "month"
        goal["id"] = f"g{int(time.time() * 1000)}"
        self._b.user["goals"].append(goal)
        self._b.save_user()
        return True

    def remove_goal(self, gid):
        self._b.user["goals"] = [g for g in self._b.user["goals"] if g["id"] != gid]
        self._b.save_user()
        return True

    # settings
    def save_settings(self, new):
        b = self._b
        new = dict(new or {})
        new.pop("key_set", None)
        new.pop("sgdb_set", None)
        new.pop("yt_set", None)
        for secret in SECRETS:
            if new.get(secret) in (None, "", "__keep__"):
                new.pop(secret, None)
        old_identity = (b.settings["key"], b.settings["user"])
        b.settings = typed_merge(b.settings, new)
        b.clean_settings()
        b.save_settings()
        changed = old_identity != (b.settings["key"], b.settings["user"])
        return {"ok": True, "identity_changed": changed, "pace": b.pace_factor()}

    # home feeds (feeds.py): public sources, cached
    def releases(self, force=False):
        import feeds
        return feeds.releases(self._b.settings.get("store_region", "nl"), bool(force))

    def home_feed(self, force=False):
        import feeds
        b = self._b
        if b.settings.get("home_feed") == "changelogs":
            return {"mode": "changelogs", **feeds.changelogs(b, bool(force))}
        return {"mode": "news", **feeds.news(b, b.settings.get("news_sources") or [], bool(force))}

    def game_extras(self, appid, force=False):
        import feeds
        g = self._b._games_by_id.get(int(appid)) or {}
        return feeds.game_extras(int(appid), g.get("name", ""), bool(force))

    # popup sounds: your own files in data/sounds/<style>/<tier>.<ext>, or Steam's own sound
    def sound_status(self):
        base = DATA / "sounds"
        out = {}
        for style in SOUND_STYLES:
            for tier in sound_tiers(style):
                f = _sound_file(base / style, tier)
                out[f"{style}/{tier}"] = {"file": f.name if f else "", "from": _sound_origin(f)}
        steam_dir = _steam_sounds_dir()
        return {"sounds": out, "steam": bool(steam_dir and (steam_dir / STEAM_ACH_SOUND).exists()),
                "folder": str(base)}

    def set_sound(self, style, tier, filename, b64):
        import base64
        if style not in SOUND_STYLES or tier not in sound_tiers(style):
            return {"ok": False, "message": "Unknown popup style or tier."}
        ext = Path(str(filename)).suffix.lower().lstrip(".")
        if ext not in SOUND_EXTS:
            return {"ok": False, "message": "Use an .mp3, .wav, .ogg or .m4a file."}
        try:
            data = base64.b64decode(b64 or "", validate=True)
        except ValueError:
            return {"ok": False, "message": "That file couldn't be read."}
        if not data or len(data) > 8 * 1024 * 1024:
            return {"ok": False, "message": "Sound files must be smaller than 8 MB."}
        folder = DATA / "sounds" / style
        folder.mkdir(parents=True, exist_ok=True)
        _clear_sound(folder, tier)
        (folder / f"{tier}.{ext}").write_bytes(data)
        return {"ok": True}

    def clear_sound(self, style, tier):
        if style in SOUND_STYLES and tier in sound_tiers(style):
            _clear_sound(DATA / "sounds" / style, tier)
        return {"ok": True}

    def use_steam_sound(self, style, tiers=None):
        """Copy Steam's own achievement sound from the user's Steam install (personal use, nothing
        is downloaded or redistributed) into data/sounds/<style>/<tier>.wav."""
        src = _steam_sounds_dir()
        src = src / STEAM_ACH_SOUND if src else None
        if not src or not src.exists():
            return {"ok": False, "message": "Steam's achievement sound wasn't found in your Steam folder."}
        if style not in SOUND_STYLES:
            return {"ok": False, "message": "Unknown popup style."}
        folder = DATA / "sounds" / style
        folder.mkdir(parents=True, exist_ok=True)
        for tier in (tiers or sound_tiers(style)):
            if tier in sound_tiers(style):
                _clear_sound(folder, tier)
                (folder / f"{tier}.wav").write_bytes(src.read_bytes())
                (folder / f"{tier}.wav.from").write_text("steam", encoding="utf-8")
        return {"ok": True}

    # store (store.py): browsing only. Buying, wishlisting and sign-in always hand off to Steam.
    def store_front(self, force=False):
        import store
        return store.front(self._b, self._b.settings.get("store_region", "nl"), bool(force))

    def store_search(self, q):
        import store
        return store.search(self._b, str(q or ""), self._b.settings.get("store_region", "nl"))

    def store_app(self, appid, force=False):
        import store
        try:
            appid = int(appid)
        except (TypeError, ValueError):   # a hand-typed address like #/app/abc (or #/game/abc, which lands here)
            return {"error": "There's no game at this address."}
        return store.app(self._b, appid, self._b.settings.get("store_region", "nl"), bool(force))

    def store_browse(self, kind, value, force=False):
        import store
        return store.browse(self._b, str(kind or ""), str(value or ""), self._b.settings.get("store_region", "nl"), bool(force))

    def store_reviews(self, appid, force=False):
        import store
        return store.reviews(int(appid), bool(force))

    def store_app_extras(self, appid, force=False):
        import store
        return store.app_extras(self._b, int(appid), self._b.settings.get("store_region", "nl"), bool(force))

    def store_app_friends(self, appid):
        return self._b.friends_owning(int(appid))

    def read_community(self, url, page=1, force=False):
        """In-app reader: a Steam guide or discussion thread, sanitised (community.py)."""
        import community
        return community.read(str(url), int(page or 1), bool(force))

    def news_groups(self):
        import feeds
        return [[k, v[0], [n for n, _ in v[1]]] for k, v in feeds.NEWS_GROUPS.items()]

    def refresh_art(self):
        return self._b.start_art_refresh()

    def set_time(self, appid, hours):
        """Your own hours to 100% for a game; None clears it."""
        t = self._b.user.setdefault("times", {})
        try:
            h = float(hours) if hours not in (None, "") else None
        except (TypeError, ValueError):
            h = None
        if h is not None and 0 < h <= 10000:
            t[str(int(appid))] = round(h, 1)
        else:
            t.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def export_backup(self):
        b = self._b
        data = {"app": "popped", "version": 4, "exported_at": datetime.now().isoformat(timespec="seconds"),
                "settings": {k: v for k, v in b.settings.items() if k not in SECRETS},
                "user": b.user, "overrides": load_json(F_OVERRIDES, {})}
        name = f"popped-backup-{datetime.now():%Y%m%d-%H%M}.json"
        path = None
        if b.window is not None:
            try:
                import webview
                kind = getattr(getattr(webview, "FileDialog", None), "SAVE", None) or webview.SAVE_DIALOG
                res = b.window.create_file_dialog(kind, save_filename=name, file_types=("JSON (*.json)",))
                path = res if isinstance(res, str) else (res[0] if res else None)
                if not path:
                    return {"ok": False, "message": "Cancelled"}
            except Exception:
                path = None
        if not path:
            (DATA / "backups").mkdir(exist_ok=True)
            path = str(DATA / "backups" / name)
        Path(path).write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        return {"ok": True, "path": path}

    def import_backup(self, text):
        b = self._b
        try:
            data = json.loads(text)
            assert isinstance(data, dict) and data.get("app") in ("popped", "easy100")  # easy100 = old name
        except Exception:
            return {"ok": False, "message": "That doesn't look like a Popped backup file."}
        b.user = typed_merge(DEFAULT_USER, data.get("user"))
        b.clean_user()
        b.save_user()
        keep = {k: b.settings.get(k, "") for k in SECRETS}
        sets = data.get("settings") if isinstance(data.get("settings"), dict) else {}
        b.settings = typed_merge(DEFAULT_SETTINGS, {k: v for k, v in sets.items() if k not in SECRETS})
        b.settings.update(keep)
        b.clean_settings()
        b.save_settings()
        if isinstance(data.get("overrides"), dict):
            save_json(F_OVERRIDES, data["overrides"])
        return {"ok": True}

    # session / misc
    def launch(self, appid):
        return self._b.launch(int(appid))

    def end_session(self):
        return self._b.end_session()

    def clear_session(self):
        self._b.session = None
        return True

    # notifier
    def notifier_status(self):
        from notifier import steam_path
        n = self._b.notifier
        return {"status": n.status if n else "not running", "history": (n.history[:20] if n else []),
                "windows": sys.platform.startswith("win"), "steam_found": bool(steam_path()),
                "overlay": bool(self._b.window is not None), "startup": startup_file().exists() if startup_file() else False}

    def preview_notification(self, style=None, tier=None):
        n = self._b.notifier
        return n.preview(style or None, tier or None) if n else None

    # ---------------- accounts (each in its own data folder) ----------------
    def accounts(self):
        """Every Steam account set up in Popped: the main one (data/) and extras (data/accounts/<steamid>/)."""
        def info(folder: Path, main: bool):
            st = load_json(folder / "settings.json", {})
            lf = folder / "library.json"
            lib = load_json(lf, {}) if lf.exists() and lf.stat().st_size < 80_000_000 else {}
            p = lib.get("player") or {}
            return {"id": "main" if main else folder.name, "name": p.get("name") or st.get("user") or folder.name,
                    "avatar": p.get("avatar", ""), "games": len(lib.get("games") or []), "current": folder.resolve() == DATA.resolve(),
                    "refreshed_at": lib.get("refreshed_at")}
        out = []
        if (ROOT / "settings.json").exists():
            out.append(info(ROOT, True))
        acc = ROOT / "accounts"
        if acc.is_dir():
            out += [info(f, False) for f in sorted(acc.iterdir()) if f.is_dir() and (f / "settings.json").exists()]
        return {"accounts": out, "demo": DATA.name == "data-demo"}

    def add_account(self, profile):
        """Set up another Steam account (its own folder; the API key and your look/popup settings are copied)."""
        b = self._b
        if DATA.name == "data-demo":
            return {"ok": False, "message": "Accounts can't be added in demo mode."}
        sid = b.resolve_profile(profile)
        if not sid:
            return {"ok": False, "message": "Couldn't find that Steam profile."}
        if sid == (b.lib.get("player") or {}).get("steamid") or any(a["id"] == sid for a in self.accounts()["accounts"]):
            return {"ok": False, "message": "That account is already set up."}
        folder = ROOT / "accounts" / sid
        folder.mkdir(parents=True, exist_ok=True)
        keep = {k: v for k, v in b.settings.items() if k not in ("user", "shelves", "_sort_v2")}
        save_json(folder / "settings.json", {**keep, "user": sid})
        return {"ok": True, "id": sid}

    def switch_account(self, acc_id):
        """Restart Popped on another account's data folder."""
        if acc_id == "main":
            folder = ROOT
        else:
            folder = ROOT / "accounts" / re.sub(r"\D", "", str(acc_id))
        if not (folder / "settings.json").exists():
            return {"ok": False, "message": "That account doesn't exist."}
        quit_fn = self._b.ui_hooks.get("quit")
        if not quit_fn:
            return {"ok": False, "message": "Switching accounts works in the app window, not in browser mode."}
        import subprocess
        env = {**os.environ}
        env.pop("EASY100_DATA", None)
        if folder.resolve() == DEFAULT_DATA.resolve():
            env.pop("POPPED_DATA", None)        # the normal main account: no override needed
        else:
            env["POPPED_DATA"] = str(folder)   # an extra account, or a main folder set with POPPED_DATA
        exe = Path(sys.executable)
        pyw = exe.with_name("pythonw.exe") if exe.name.lower() == "python.exe" and exe.with_name("pythonw.exe").exists() else exe
        def go():
            time.sleep(0.3)
            subprocess.Popen([str(pyw), str(HERE / "popped.py")], env=env, cwd=str(HERE),
                             creationflags=0x00000008 | 0x00000200 if sys.platform.startswith("win") else 0)  # detached, new group
            quit_fn()
        threading.Thread(target=go, daemon=True).start()
        return {"ok": True}

    def remove_account(self, acc_id):
        """Delete an extra account's local Popped data (never the main account, never the one in use)."""
        sid = re.sub(r"\D", "", str(acc_id))
        folder = ROOT / "accounts" / sid
        if not sid or not folder.is_dir():
            return {"ok": False, "message": "That account doesn't exist."}
        if folder.resolve() == DATA.resolve():
            return {"ok": False, "message": "Switch to another account first."}
        import shutil
        shutil.rmtree(folder, ignore_errors=True)
        return {"ok": True}

    def player_profile(self, query):
        return self._b.player_profile(str(query))

    def resolve_profile(self, query):
        sid = self._b.resolve_profile(str(query)) if self._b.settings.get("key") else None
        return {"steamid": sid}

    # ---------------- in-game companion ----------------
    def companion_state(self, appid=None):
        """What the companion shows: the running game (or the one asked for), progress, session and goal."""
        b = self._b
        n = getattr(b, "notifier", None)
        running = int(getattr(n, "sess_app", 0) or getattr(n, "current", 0) or 0)
        aid = int(appid or running or ((b.session or {}).get("appid") or 0) or (b.ui_hooks.get("companion_last") or 0))
        g = b._games_by_id.get(aid)
        out = {"appid": aid, "running": running, "known": bool(g), "session": b.session_status(),
               "settings": {**{"mode": "auto", "hotkey": "Ctrl+Shift+Tab", "auto_open": True}, **(b.settings.get("companion") or {})},
               "art_base": f"http://127.0.0.1:{b.art_port}" if b.art_port else "",
               "req": b.ui_hooks.get("companion_req") or [0, 0]}   # [n, appid]: "Open in-game companion" for this game
        if g:
            s = b.summary(g, b.pace_factor()["factor"])
            out["game"] = {k: s[k] for k in ("appid", "name", "unlocked", "total_ach", "pct", "done", "est_left_h", "diff")}
            out["prog_v"] = b.ach_progress(aid, with_mtime=True)[1]   # changes while you play: the companion reloads the list
        elif aid:
            st = b.store.get(str(aid)) or {}
            out["game"] = {"appid": aid, "name": st.get("name") or f"App {aid}", "unlocked": 0, "total_ach": 0, "pct": 0, "done": False}
        return out

    def set_set(self, appid, groupid, mode=None):
        """Count or skip one achievement set of a game ("skip" / "count"), or go back to the default (None)."""
        m = self._b.user.setdefault("sets", {}).setdefault(str(int(appid)), {})
        if mode in ("skip", "count"):
            m[str(int(groupid))] = mode
        else:
            m.pop(str(int(groupid)), None)
        if not m:
            self._b.user["sets"].pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def set_online(self, appid, mode=None):
        """Count or skip a game's online achievements ("skip" / "count"), or follow the default (None)."""
        m = self._b.user.setdefault("online", {})
        if mode in ("skip", "count"):
            m[str(int(appid))] = mode
        else:
            m.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def find_maps(self, appid):
        """Map links for a game (opened in the browser), your saved map link and your own pin map."""
        import maps
        b = self._b
        aid = int(appid)
        g = b._games_by_id.get(aid) or {}
        name = g.get("name") or (b.store.get(str(aid)) or {}).get("name") or ""
        pm = b.user.get("pinmaps", {}).get(str(aid))
        chosen = b.user.get("maps", {}).get(str(aid))
        return {"name": name, "links": maps.links(name or "game"), "chosen": chosen,
                "pinmap": {**pm, "image_url": f"/mapimg/{aid}?v={int(pm.get('v', 0))}"} if pm and pm.get("image") else None}

    def set_map(self, appid, choice):
        """Remember the map for a game: your own pins, or a link you saved ({"source": "link", "url", "title"}),
        or forget it (None). Links only ever open in the browser."""
        import maps
        m = self._b.user.setdefault("maps", {})
        choice = choice or {}
        url = maps.clean_url(choice.get("url", ""))
        if choice.get("source") == "pins":
            m[str(int(appid))] = {"source": "pins", "url": "", "title": "Your pins"}
        elif url:
            m[str(int(appid))] = {"source": "link", "url": url, "title": str(choice.get("title", "") or "")[:120]}
        else:
            m.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def save_map_image(self, appid, data_url):
        """Your own map: store the picked image (data URL) for this game."""
        import maps
        try:
            name = maps.save_image(int(appid), data_url)
        except ValueError as e:
            return {"ok": False, "message": str(e)}
        pm = self._b.user.setdefault("pinmaps", {}).setdefault(str(int(appid)), {"markers": []})
        pm.update(image=name, v=int(time.time()))
        self._b.save_user()
        return {"ok": True}

    def save_pins(self, appid, markers):
        pm = self._b.user.setdefault("pinmaps", {}).setdefault(str(int(appid)), {"markers": []})
        clean = []
        for mk in (markers or [])[:1000]:
            try:
                clean.append({"x": round(float(mk["x"]), 5), "y": round(float(mk["y"]), 5), "label": str(mk.get("label", ""))[:120],
                              "api": str(mk.get("api") or "")[:200], "done": bool(mk.get("done"))})
            except (KeyError, TypeError, ValueError):
                continue
        pm["markers"] = clean
        self._b.save_user()
        return {"ok": True, "count": len(clean)}

    def companion(self, action="toggle", appid=None):
        """Show, hide or toggle the companion (window on a second monitor, or the overlay over the game)."""
        fn = self._b.ui_hooks.get("companion")
        if not fn:
            return {"ok": False, "message": "The companion works in the app window, not in browser mode."}
        if appid:
            self._b.ui_hooks["companion_last"] = int(appid)
            n = (self._b.ui_hooks.get("companion_req") or [0, 0])[0] + 1
            self._b.ui_hooks["companion_req"] = [n, int(appid), time.time()]   # the open page switches to it, even over a running game
        threading.Thread(target=fn, args=(action,), daemon=True).start()
        return {"ok": True}

    # alerts and the tray (alerts.py, tray.py)
    def alerts(self):
        a = self._b.ui_hooks.get("alerts")
        return {"history": (a.data["history"] if a else [])[:50], "running": bool(a)}

    # friend challenges (challenges.py)
    def challenges(self, force=False):
        import challenges
        b = self._b
        if not b.settings.get("key"):
            return {"error": "Connect Steam first."}
        if not (b.friends.get("all") or b.friends.get("friends")):
            return {"error": "no_friends"}
        try:
            wk = challenges.week(b, 0, bool(force))
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"week": wk, "races": challenges.races(b), "history": challenges.history(b),
                "circle": challenges.circle(b), "custom_circle": bool(b.user.get("challenges", {}).get("circle")),
                "friends": sorted(challenges.everyone(b).values(), key=lambda f: f["name"].lower())}

    def last_week(self):
        import challenges
        return challenges.week(self._b, -1)

    def set_circle(self, steamids):
        import challenges
        self._b.user.setdefault("challenges", {})["circle"] = [str(s) for s in (steamids or []) if challenges.is_sid(s)][:challenges.CIRCLE_MAX]
        self._b.save_user()
        return True

    def race_candidates(self, steamids=None):
        import challenges
        return challenges.candidates(self._b, [str(s) for s in steamids] if steamids else None)

    def new_race(self, appid, steamids):
        import challenges
        try:
            return {"ok": True, "race": challenges.new_race(self._b, int(appid), list(steamids or []))}
        except ValueError as e:
            return {"ok": False, "message": str(e)}

    def end_race(self, rid):
        import challenges
        challenges.end_race(self._b, str(rid))
        return True

    # Discord status (discord_rpc.py)
    def _discord(self):
        import discord_rpc
        d = self._b.ui_hooks.get("discord")
        if not d:   # browser mode: no background loop, but Test still works
            d = self._b.ui_hooks["discord"] = discord_rpc.Discord(self._b)
        return d

    def discord_status(self):
        d = self._discord()
        d.update()
        return {"status": d.status, "preview": d.activity()}

    def discord_test(self):
        return self._discord().test()

    # share cards (PNG made in the page): save to Pictures\Popped, copy, show in Explorer
    def save_share(self, name, data_url):
        import base64
        import re as _re
        m = _re.match(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$", str(data_url or ""))
        if not m:
            return {"ok": False, "message": "That image couldn't be read."}
        data = base64.b64decode(m.group(1))
        if len(data) > 20_000_000:
            return {"ok": False, "message": "That image is too large."}
        folder = _pictures_dir() / "Popped"
        folder.mkdir(parents=True, exist_ok=True)
        stem = _re.sub(r"[^\w\- ]+", "", str(name or "Popped card")).strip()[:80] or "Popped card"
        path = folder / f"{stem}.png"
        i = 2
        while path.exists():
            path = folder / f"{stem} ({i}).png"
            i += 1
        path.write_bytes(data)
        return {"ok": True, "path": str(path)}

    def show_file(self, path):
        p = Path(str(path))
        import subprocess
        if p.exists() and p.parent.name == "Popped" and sys.platform.startswith("win"):
            subprocess.Popen(["explorer", "/select,", str(p)])
            return True
        return False

    def open_notices(self):
        """Help › About: the third-party notices file the installer ships (GitHub's licence page otherwise)."""
        f = HERE / "THIRD-PARTY-NOTICES.txt"
        if f.exists() and sys.platform.startswith("win"):
            os.startfile(str(f))   # noqa: S606 (a text file Popped ships itself)
            return {"ok": True}
        return self.open_url("https://github.com/Dorithors/Popped/blob/main/LICENSE")

    def copy_png(self, data_url):
        """Fallback when the page can't write the clipboard itself: PNG bytes as the "PNG" clipboard format."""
        import base64
        m = re.match(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$", str(data_url or ""))
        if not m or not sys.platform.startswith("win"):
            return {"ok": False}
        return {"ok": _clipboard_png(base64.b64decode(m.group(1)))}

    def test_alert(self):
        a = self._b.ui_hooks.get("alerts")
        if not a:
            return {"ok": False, "message": "Notifications work in the app window, not in browser mode."}
        a.test()
        return {"ok": True}

    def close_choice(self, choice, remember=True):
        """The answer to "keep running in the tray or quit?" when the window closes."""
        if choice not in ("tray", "quit"):
            return False
        if remember:
            self._b.settings["close_action"] = choice
            self._b.save_settings()
        fn = self._b.ui_hooks.get("hide" if choice == "tray" else "quit")
        if fn:
            threading.Thread(target=fn, daemon=True).start()
        return True

    def set_startup(self, on):
        f = startup_file()
        if not f:
            return {"ok": False, "message": "Starting with Windows only works on Windows."}
        if on:
            write_startup_script(f)
        elif f.exists():
            f.unlink()
        return {"ok": True}

    def open_url(self, url):
        if isinstance(url, str) and re.match(r"^(https?|steam)://", url):
            if url.startswith("steam://"):
                try:
                    if not sys.platform.startswith("win"):
                        raise OSError
                    os.startfile(url)  # type: ignore[attr-defined]
                except OSError:  # no Steam installed: open the store page in the browser instead
                    m = re.match(r"^steam://(?:store|install|run)/(\d+)", url)
                    if m:
                        webbrowser.open(f"https://store.steampowered.com/app/{m.group(1)}")
                    elif url.startswith("steam://openurl/https://"):
                        webbrowser.open(url[len("steam://openurl/"):])
            else:
                webbrowser.open(url)
        return True


SOUND_STYLES = ("steam", "ps5", "ps4", "ps3", "xseries", "xone", "x360")
SOUND_EXTS = ("mp3", "wav", "ogg", "m4a")
STEAM_ACH_SOUND = "deck_ui_achievement_toast.wav"   # Steam's own achievement toast, shipped with the Steam client


def sound_tiers(style: str) -> tuple:
    return ("bronze", "silver", "gold", "platinum") if style.startswith("ps") else ("normal", "rare", "complete")


def _sound_file(folder: Path, tier: str):
    for ext in SOUND_EXTS:
        f = folder / f"{tier}.{ext}"
        if f.exists():
            return f
    return None


def _sound_origin(f) -> str:
    if not f:
        return "builtin"
    marker = f.with_name(f.name + ".from")
    return "steam" if marker.exists() else "yours"


def _clear_sound(folder: Path, tier: str):
    for ext in SOUND_EXTS:
        for f in (folder / f"{tier}.{ext}", folder / f"{tier}.{ext}.from"):
            if f.exists():
                f.unlink()


def _steam_sounds_dir():
    try:
        from notifier import steam_path
        p = steam_path()
    except Exception:  # noqa: BLE001
        p = None
    d = Path(p) / "steamui" / "sounds" if p else None
    return d if d and d.is_dir() else None


def write_startup_script(f: Path) -> None:
    exe = Path(sys.executable)
    pyw = exe.with_name("pythonw.exe") if exe.name.lower() == "python.exe" else exe
    script = HERE / "popped.py"
    # starts the whole app hidden in the tray: popups, alerts, play tracking, and Open from the tray icon
    f.write_text('CreateObject("WScript.Shell").Run """' + str(pyw) + '"" ""' + str(script)
                 + '"" --tray", 0, False\r\n', encoding="utf-8")


def migrate_startup() -> None:
    """The app used to be called easy100. Swap its old startup entry (which runs the now-missing
    easy100.py) for the new one."""
    new = startup_file()
    if not new:
        return
    old = new.with_name("easy100-notifier.vbs")
    try:
        if old.exists():
            write_startup_script(new)
            old.unlink()
        elif new.exists() and "--notifier" in new.read_text(encoding="utf-8", errors="replace"):
            write_startup_script(new)   # popups-only entry from before the tray: start the app in the tray instead
        elif new.exists() and INSTALLED and str(HERE / "popped.py") not in new.read_text(encoding="utf-8", errors="replace"):
            write_startup_script(new)   # set up by a copy run from another folder: start the installed one
    except OSError:
        pass


def startup_file() -> Path | None:
    if not sys.platform.startswith("win"):
        return None
    appdata = os.environ.get("APPDATA")
    if not appdata:
        return None
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "Popped-popups.vbs"
