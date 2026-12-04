"""Read-only access to the local Steam install: which games are installed, their size on disk, and
what Steam is downloading or updating. Nothing here writes to Steam's files or sends them anywhere.

  <Steam>/steamapps/libraryfolders.vdf          every Steam library folder
  <library>/steamapps/appmanifest_<appid>.acf   one installed (or installing) game each
Install, uninstall and download actions themselves stay in Steam (steam://install, steam://uninstall,
steam://open/downloads).
"""
from __future__ import annotations

import os
import re
import threading
import time
from pathlib import Path

# EAppState bits Steam writes into StateFlags
FULLY_INSTALLED, UPDATE_REQUIRED = 4, 2
UPDATE_RUNNING, UPDATE_PAUSED, UPDATE_STARTED = 256, 512, 1024
UNINSTALLING, VALIDATING, ADDING_FILES, PREALLOCATING = 2048, 131072, 262144, 524288
DOWNLOADING, STAGING, COMMITTING = 1048576, 2097152, 4194304
BUSY = UPDATE_RUNNING | UPDATE_STARTED | VALIDATING | ADDING_FILES | PREALLOCATING | DOWNLOADING | STAGING | COMMITTING

_lock = threading.Lock()
_cache: dict = {"at": 0.0, "libs": [], "mtimes": {}, "apps": {}}


def parse_vdf(text: str) -> dict:
    """Minimal parser for Valve's text KeyValues format ("key" "value" / "key" { ... })."""
    tokens = re.findall(r'"((?:[^"\\]|\\.)*)"|([{}])', text)
    root: dict = {}
    stack, key = [root], None
    for s, brace in tokens:
        if brace == "{":
            new: dict = {}
            stack[-1][key if key is not None else ""] = new
            stack.append(new)
            key = None
        elif brace == "}":
            if len(stack) > 1:
                stack.pop()
            key = None
        elif key is None:
            key = s
        else:
            stack[-1][key] = s.replace("\\\\", "\\")
            key = None
    return root


def steam_root() -> Path | None:
    try:
        from notifier import steam_path
        return steam_path()
    except Exception:  # noqa: BLE001
        return None


def libraries() -> list[Path]:
    root = steam_root()
    if not root:
        return []
    out = [root]
    try:
        vdf = parse_vdf((root / "steamapps" / "libraryfolders.vdf").read_text(encoding="utf-8", errors="replace"))
        for v in (vdf.get("libraryfolders") or {}).values():
            if isinstance(v, dict) and v.get("path"):
                out.append(Path(v["path"]))
    except OSError:
        pass
    seen, uniq = set(), []
    for p in out:
        k = str(p).lower().rstrip("\\/")
        if k not in seen and (p / "steamapps").is_dir():
            seen.add(k)
            uniq.append(p)
    return uniq


def _state(flags: int, a: dict) -> str:
    if flags & UNINSTALLING:
        return "uninstalling"
    if flags & UPDATE_PAUSED:
        return "paused"
    if flags & BUSY:
        return "downloading"
    if flags & UPDATE_REQUIRED:
        return "update" if flags & FULLY_INSTALLED else "queued"
    if flags & FULLY_INSTALLED:
        return "installed"
    return "unknown"


def _read(path: Path, lib: Path) -> dict | None:
    try:
        a = parse_vdf(path.read_text(encoding="utf-8", errors="replace")).get("AppState") or {}
    except OSError:
        return None
    if not str(a.get("appid", "")).isdigit():
        return None
    num = lambda k: int(a[k]) if str(a.get(k, "")).isdigit() else 0
    flags = num("StateFlags")
    # DLC you own for this game: installed DLC depots, plus DLC switched off in its properties
    # (Steam only lists owned DLC there) and optional DLC
    dlc = {int(d["dlcappid"]) for d in (a.get("InstalledDepots") or {}).values() if isinstance(d, dict) and str(d.get("dlcappid", "")).isdigit()}
    for cfg in (a.get("UserConfig") or {}, a.get("MountedConfig") or {}):
        for k in ("DisabledDLC", "optionaldlc"):
            dlc |= {int(x) for x in re.findall(r"\d+", str(cfg.get(k) or ""))}
    return {"appid": int(a["appid"]), "name": a.get("name", ""), "flags": flags, "state": _state(flags, a),
            "size": num("SizeOnDisk"), "to_download": num("BytesToDownload"), "downloaded": num("BytesDownloaded"),
            "to_stage": num("BytesToStage"), "staged": num("BytesStaged"), "updated": num("LastUpdated"),
            "library": str(lib), "installdir": a.get("installdir", ""), "dlc": sorted(dlc)}


def installed(max_age: float = 4.0) -> dict[int, dict]:
    """Every game with an app manifest, keyed by appid. Re-reads only manifests that changed."""
    with _lock:
        if time.time() - _cache["at"] < max_age:
            return _cache["apps"]
        if not _cache["libs"] or time.time() - _cache.get("libs_at", 0) > 300:
            _cache["libs"], _cache["libs_at"] = libraries(), time.time()
        seen, apps = set(), {}
        for lib in _cache["libs"]:
            try:
                entries = list(os.scandir(lib / "steamapps"))
            except OSError:
                continue
            for e in entries:
                if not (e.name.startswith("appmanifest_") and e.name.endswith(".acf")):
                    continue
                seen.add(e.path)
                try:
                    mt = e.stat().st_mtime
                except OSError:
                    continue
                old = _cache["mtimes"].get(e.path)
                if old and old[0] == mt:
                    rec = old[1]
                else:
                    rec = _read(Path(e.path), lib)
                    _cache["mtimes"][e.path] = (mt, rec)
                if rec:
                    apps[rec["appid"]] = rec
        for gone in set(_cache["mtimes"]) - seen:
            _cache["mtimes"].pop(gone, None)
        _cache["apps"], _cache["at"] = apps, time.time()
        return apps


def downloads() -> list[dict]:
    """What Steam is downloading, updating or has paused/queued, most active first."""
    out = []
    for a in installed().values():
        if a["state"] in ("downloading", "paused", "queued", "update", "uninstalling"):
            total, done = a["to_download"], a["downloaded"]
            if a["state"] == "downloading" and not total and a["to_stage"]:
                total, done = a["to_stage"], a["staged"]
            out.append({"appid": a["appid"], "name": a["name"], "state": a["state"],
                        "pct": round(100 * done / total, 1) if total else None, "total": total, "done": done})
    order = {"downloading": 0, "uninstalling": 1, "paused": 2, "queued": 3, "update": 4}
    out.sort(key=lambda d: (order.get(d["state"], 9), d["name"].lower()))
    return out


# --------------------------------------------------------------------------- #
# Your userdata folder: library collections and screenshots (read-only)
# --------------------------------------------------------------------------- #
STEAM64 = 76561197960265728
_ud_cache: dict = {}


def userdata(steamid) -> Path | None:
    root = steam_root()
    if not root or not str(steamid or "").isdigit():
        return None
    p = root / "userdata" / str(int(steamid) - STEAM64)
    return p if p.is_dir() else None


def _cached_file(path: Path, parse, kind: str = ""):
    """Parse a file once per change (mtime). `kind` tells apart different parsers of the same file
    (the stats schema is read for progress rules and for achievement bits): without it, whichever
    read the file first won, and popups lost track of unlocks."""
    try:
        mt = path.stat().st_mtime
    except OSError:
        return None
    key = f"{kind}|{path}"
    hit = _ud_cache.get(key)
    if hit and hit[0] == mt:
        return hit[1]
    try:
        val = parse(path)
    except Exception:  # noqa: BLE001  odd file: treat as missing
        val = None
    _ud_cache[key] = (mt, val)
    return val


def collections(steamid) -> list[dict]:
    """Your Steam library collections (from Steam's own cloud-storage file). Manual collections list
    their games; dynamic ones (Steam evaluates their filters itself) are marked dynamic, with no games."""
    ud = userdata(steamid)
    if not ud:
        return []
    import json

    def parse(p: Path):
        out = []
        for key, v in json.loads(p.read_text(encoding="utf-8")):
            if not key.startswith("user-collections.") or v.get("is_deleted") or not v.get("value"):
                continue
            val = json.loads(v["value"])
            cid = val.get("id") or key.split(".", 1)[1]
            if cid.startswith("partner-"):
                continue
            removed = set(val.get("removed") or [])
            apps = [int(a) for a in (val.get("added") or []) if a not in removed]
            dynamic = bool(val.get("filterSpec")) and not apps   # filter-only: Steam decides what's in it
            if not apps and not dynamic:
                continue
            out.append({"id": cid, "name": val.get("name") or cid, "appids": apps, "dynamic": dynamic})
        out.sort(key=lambda c: (c["dynamic"], c["name"].lower()))
        return out
    return _cached_file(ud / "config" / "cloudstorage" / "cloud-storage-namespace-1.json", parse) or []


SHOT_NAME = re.compile(r"^[\w.-]+\.(jpe?g|png)$", re.I)


def screenshots(steamid) -> dict[int, list[dict]]:
    """Screenshots you took with Steam (F12), per game, newest first. Only files that exist."""
    ud = userdata(steamid)
    if not ud:
        return {}
    remote = ud / "760" / "remote"

    def parse(p: Path):
        out: dict[int, list[dict]] = {}
        for appid, shots in (parse_vdf(p.read_text(encoding="utf-8", errors="replace")).get("screenshots") or {}).items():
            if not str(appid).isdigit() or not isinstance(shots, dict):
                continue
            for s in shots.values():
                if not isinstance(s, dict) or not s.get("filename"):
                    continue
                name = os.path.basename(s["filename"])
                out.setdefault(int(appid), []).append({"name": name, "t": int(s.get("creation") or 0),
                                                       "w": int(s.get("width") or 0), "h": int(s.get("height") or 0)})
        return out
    listed = _cached_file(ud / "760" / "screenshots.vdf", parse) or {}
    result: dict[int, list[dict]] = {}
    try:
        dirs = [d for d in os.scandir(remote) if d.is_dir() and d.name.isdigit()]
    except OSError:
        dirs = []
    for d in dirs:
        sd = Path(d.path) / "screenshots"
        try:
            files = {f.name: f for f in os.scandir(sd) if f.is_file() and SHOT_NAME.match(f.name)}
        except OSError:
            continue
        if not files:
            continue
        meta = {s["name"]: s for s in listed.get(int(d.name), [])}
        rows = []
        for name, f in files.items():
            m = meta.get(name) or {}
            rows.append({"name": name, "t": m.get("t") or int(f.stat().st_mtime), "w": m.get("w", 0), "h": m.get("h", 0),
                         "thumb": (sd / "thumbnails" / name).exists(), "size": f.stat().st_size})
        rows.sort(key=lambda r: -r["t"])
        result[int(d.name)] = rows
    return result


def shot_path(steamid, appid: int, name: str, thumb: bool = False) -> Path | None:
    """Path of one screenshot file, only inside your own screenshot folder for that game."""
    ud = userdata(steamid)
    if not ud or not SHOT_NAME.match(name or "") or not str(appid).isdigit():
        return None
    base = (ud / "760" / "remote" / str(int(appid)) / "screenshots").resolve()
    p = (base / "thumbnails" / name) if thumb else (base / name)
    try:
        p = p.resolve()
    except OSError:
        return None
    if base not in p.parents or not p.is_file():
        return (base / name) if thumb and (base / name).is_file() else None
    return p


# --------------------------------------------------------------------------- #
# Achievement progress (e.g. 342/500), read-only from Steam's own stats cache:
#   appcache/stats/UserGameStatsSchema_<appid>.bin       which stat each achievement counts, and its target
#   appcache/stats/UserGameStats_<accountid>_<appid>.bin  your current stat values (Steam keeps it up to date)
# Both are binary KeyValues. Steam only has these for games opened on this PC.
# --------------------------------------------------------------------------- #
import struct  # noqa: E402


def parse_kv_binary(b: bytes, i: int = 0) -> tuple[dict, int]:
    """Valve's binary KeyValues: type byte, NUL-terminated key, value; 0x08 ends a section."""
    out: dict = {}
    n = len(b)
    while i < n:
        t = b[i]
        i += 1
        if t in (8, 11):
            return out, i
        j = b.index(0, i)
        k = b[i:j].decode("utf-8", "replace")
        i = j + 1
        if t == 0:
            v, i = parse_kv_binary(b, i)
        elif t == 1:
            j = b.index(0, i)
            v = b[i:j].decode("utf-8", "replace")
            i = j + 1
        elif t in (2, 4, 6):
            v = struct.unpack_from("<i", b, i)[0]
            i += 4
        elif t == 3:
            v = struct.unpack_from("<f", b, i)[0]
            i += 4
        elif t in (7, 10):
            v = struct.unpack_from("<q", b, i)[0]
            i += 8
        elif t == 5:   # UTF-16 string
            j = i
            while j + 1 < n and b[j:j + 2] != b"\0\0":
                j += 2
            v = b[i:j].decode("utf-16-le", "replace")
            i = j + 2
        else:
            raise ValueError(f"unknown KeyValues type {t}")
        out[k] = v
    return out, i


def _kv_file(path: Path) -> dict:
    return parse_kv_binary(path.read_bytes())[0]


def _progress_rules(schema: dict) -> dict:
    """{apiname: (stat id, min, max, float?)} from a parsed schema file."""
    root = next((v for v in schema.values() if isinstance(v, dict) and "stats" in v), schema)
    stats = root.get("stats") or {}
    by_name = {}
    for sid, st in stats.items():
        if isinstance(st, dict) and st.get("name") and not st.get("bits"):
            by_name[str(st["name"])] = (sid, str(st.get("type", "")).upper() in ("FLOAT", "2", "AVGRATE", "3"))
    rules = {}
    for st in stats.values():
        for a in ((st.get("bits") or {}) if isinstance(st, dict) else {}).values():
            p = a.get("progress") if isinstance(a, dict) else None
            val = (p or {}).get("value") or {}
            if not p or val.get("operation") != "statvalue" or val.get("operand1") not in by_name:
                continue
            try:
                lo, hi = float(p.get("min_val") or 0), float(p.get("max_val") or 0)
            except (TypeError, ValueError):
                continue
            if hi > lo:
                sid, is_float = by_name[val["operand1"]]
                rules[str(a.get("name"))] = (sid, lo, hi, is_float)
    return rules


def ach_progress(steamid, appid: int) -> tuple[dict, float]:
    """{apiname: {"cur", "max"}} for achievements Steam tracks with a counter, plus the stats file's
    mtime (changes while you play). Empty when Steam has no schema or no stats for the game here."""
    root = steam_root()
    if not root or not str(steamid or "").isdigit():
        return {}, 0.0
    d = root / "appcache" / "stats"
    rules = _cached_file(d / f"UserGameStatsSchema_{int(appid)}.bin", lambda p: _progress_rules(_kv_file(p)), "progress")
    if not rules:
        return {}, 0.0
    sp = d / f"UserGameStats_{int(steamid) - STEAM64}_{int(appid)}.bin"
    vals = _cached_file(sp, _kv_file) or {}
    cache = vals.get("cache") if isinstance(vals.get("cache"), dict) else vals
    out = {}
    for api, (sid, lo, hi, is_float) in rules.items():
        raw = (cache.get(sid) or {}).get("data") if isinstance(cache.get(sid), dict) else None
        if raw is None:
            cur = lo
        elif is_float and isinstance(raw, int):   # floats are sometimes stored as raw int bits
            cur = struct.unpack("<f", struct.pack("<i", raw))[0]
        else:
            cur = float(raw)
        span = hi - lo
        out[api] = {"cur": round(max(0.0, min(cur - lo, span)), 2), "max": round(span, 2)}
    try:
        mt = sp.stat().st_mtime
    except OSError:
        mt = 0.0
    return out, mt


def _ach_bits(schema: dict) -> dict:
    """{stat id: {bit: apiname}} for the achievement bitfields in a parsed schema file."""
    root = next((v for v in schema.values() if isinstance(v, dict) and "stats" in v), schema)
    out = {}
    for sid, st in (root.get("stats") or {}).items():
        if isinstance(st, dict) and isinstance(st.get("bits"), dict):
            out[str(sid)] = {str(bit): str(a.get("name")) for bit, a in st["bits"].items() if isinstance(a, dict) and a.get("name")}
    return out


def unlocked(steamid, appid: int) -> dict[str, int] | None:
    """{apiname: unlock time} from Steam's own stats cache, which Steam writes the moment an
    achievement unlocks (the Web API can lag minutes behind). None when this PC has no stats for
    the game. Read-only, like everything here."""
    root = steam_root()
    if not root or not str(steamid or "").isdigit():
        return None
    d = root / "appcache" / "stats"
    bits = _cached_file(d / f"UserGameStatsSchema_{int(appid)}.bin", lambda p: _ach_bits(_kv_file(p)), "bits")
    sp = d / f"UserGameStats_{int(steamid) - STEAM64}_{int(appid)}.bin"
    if not bits or not sp.exists():
        return None
    vals = _cached_file(sp, _kv_file) or {}
    cache = vals.get("cache") if isinstance(vals.get("cache"), dict) else vals
    out = {}
    for sid, names in bits.items():
        c = cache.get(sid)
        if not isinstance(c, dict):
            continue
        data = int(c.get("data") or 0) & 0xFFFFFFFF
        times = c.get("AchievementTimes") if isinstance(c.get("AchievementTimes"), dict) else {}
        for bit, api in names.items():
            if data >> int(bit) & 1:
                out[api] = int(times.get(bit) or 0)
    return out
