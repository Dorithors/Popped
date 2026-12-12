"""Reads the local Steam install: installed games, size on disk and downloads.
Nothing here writes to Steam's files.
"""

from __future__ import annotations

import base64
import json
import os
import re
import struct
import threading
import time
from pathlib import Path

# StateFlags bits.
FULLY_INSTALLED, UPDATE_REQUIRED = 4, 2
UPDATE_RUNNING, UPDATE_PAUSED, UPDATE_STARTED = 256, 512, 1024
UNINSTALLING, VALIDATING, ADDING_FILES, PREALLOCATING = 2048, 131072, 262144, 524288
DOWNLOADING, STAGING, COMMITTING = 1048576, 2097152, 4194304
BUSY = UPDATE_RUNNING | UPDATE_STARTED | VALIDATING | ADDING_FILES | PREALLOCATING | DOWNLOADING
BUSY |= STAGING | COMMITTING
STEAM64 = 76561197960265728

lock = threading.Lock()
manifests: dict = {"at": 0.0, "libs": [], "libs_at": 0.0, "mtimes": {}, "apps": {}}


def parse_vdf(text: str) -> dict:
    """Parser for Valve's text KeyValues format."""
    tokens = re.findall(r'"((?:[^"\\]|\\.)*)"|([{}])', text)
    root: dict = {}
    stack, key = [root], None
    for value, brace in tokens:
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
            key = value
        else:
            stack[-1][key] = value.replace("\\\\", "\\")
            key = None
    return root


def steam_root() -> Path | None:
    try:
        import notifier

        return notifier.steam_path()
    except Exception:  # noqa: BLE001
        return None


def accounts() -> list[dict]:
    """Steam accounts that signed in on this PC, the last one first."""
    root = steam_root()
    if not root:
        return []
    try:
        text = (root / "config" / "loginusers.vdf").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    found = []
    for steamid, user in (parse_vdf(text).get("users") or {}).items():
        if not re.fullmatch(r"7656119\d{10}", steamid) or not isinstance(user, dict):
            continue
        user = {key.lower(): value for key, value in user.items()}
        when = str(user.get("timestamp", ""))
        order = (user.get("mostrecent") == "1", int(when) if when.isdigit() else 0)
        name = user.get("personaname") or steamid  # Never the account name: that's for signing in.
        try:
            png = (root / "config" / "avatarcache" / f"{steamid}.png").read_bytes()
        except OSError:
            png = b""
        avatar = ""
        if png and len(png) < 1_000_000:
            avatar = "data:image/png;base64," + base64.b64encode(png).decode()
        found.append((order, {"steamid": steamid, "name": name, "avatar": avatar}))
    return [account for _, account in sorted(found, key=lambda f: f[0], reverse=True)]


def libraries() -> list[Path]:
    root = steam_root()
    if not root:
        return []
    found = [root]
    try:
        text = (root / "steamapps" / "libraryfolders.vdf").read_text(
            encoding="utf-8", errors="replace"
        )
        for folder in (parse_vdf(text).get("libraryfolders") or {}).values():
            if isinstance(folder, dict) and folder.get("path"):
                found.append(Path(folder["path"]))
    except OSError:
        pass
    seen, out = set(), []
    for path in found:
        key = str(path).lower().rstrip("\\/")
        if key not in seen and (path / "steamapps").is_dir():
            seen.add(key)
            out.append(path)
    return out


def state(flags: int) -> str:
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


def read_manifest(path: Path, library: Path) -> dict | None:
    try:
        app = parse_vdf(path.read_text(encoding="utf-8", errors="replace")).get("AppState") or {}
    except OSError:
        return None
    if not str(app.get("appid", "")).isdigit():
        return None

    def num(key):
        return int(app[key]) if str(app.get(key, "")).isdigit() else 0

    flags = num("StateFlags")
    # DLC you own for this game.
    dlc = {
        int(depot["dlcappid"])
        for depot in (app.get("InstalledDepots") or {}).values()
        if isinstance(depot, dict) and str(depot.get("dlcappid", "")).isdigit()
    }
    for config in (app.get("UserConfig") or {}, app.get("MountedConfig") or {}):
        for key in ("DisabledDLC", "optionaldlc"):
            dlc |= {int(x) for x in re.findall(r"\d+", str(config.get(key) or ""))}
    return {
        "appid": int(app["appid"]),
        "name": app.get("name", ""),
        "flags": flags,
        "state": state(flags),
        "size": num("SizeOnDisk"),
        "to_download": num("BytesToDownload"),
        "downloaded": num("BytesDownloaded"),
        "to_stage": num("BytesToStage"),
        "staged": num("BytesStaged"),
        "updated": num("LastUpdated"),
        "library": str(library),
        "installdir": app.get("installdir", ""),
        "dlc": sorted(dlc),
    }


def install_folder(app: dict, must_exist: bool = True) -> Path | None:
    """A game's folder under steamapps/common (only if it's there, unless must_exist is False)."""
    if not app.get("installdir"):
        return None
    folder = Path(app["library"]) / "steamapps" / "common" / app["installdir"]
    return folder if not must_exist or folder.is_dir() else None


def installed(max_age: float = 4.0) -> dict[int, dict]:
    """Every game with an app manifest, by appid. Only reads manifests that changed."""
    with lock:
        if time.time() - manifests["at"] < max_age:
            return manifests["apps"]
        if not manifests["libs"] or time.time() - manifests["libs_at"] > 300:
            manifests["libs"], manifests["libs_at"] = libraries(), time.time()
        seen, apps = set(), {}
        for library in manifests["libs"]:
            try:
                entries = list(os.scandir(library / "steamapps"))
            except OSError:
                continue
            for entry in entries:
                if not (entry.name.startswith("appmanifest_") and entry.name.endswith(".acf")):
                    continue
                seen.add(entry.path)
                try:
                    mtime = entry.stat().st_mtime
                except OSError:
                    continue
                known = manifests["mtimes"].get(entry.path)
                if known and known[0] == mtime:
                    app = known[1]
                else:
                    app = read_manifest(Path(entry.path), library)
                    manifests["mtimes"][entry.path] = (mtime, app)
                if app:
                    apps[app["appid"]] = app
        for gone in set(manifests["mtimes"]) - seen:
            manifests["mtimes"].pop(gone, None)
        manifests["apps"], manifests["at"] = apps, time.time()
        return apps


def downloads() -> list[dict]:
    """What Steam is downloading or updating, most active first."""
    out = []
    for app in installed().values():
        if app["state"] in ("downloading", "paused", "queued", "update", "uninstalling"):
            total, done = app["to_download"], app["downloaded"]
            if app["state"] == "downloading" and not total and app["to_stage"]:
                total, done = app["to_stage"], app["staged"]
            out.append(
                {
                    "appid": app["appid"],
                    "name": app["name"],
                    "state": app["state"],
                    "pct": round(100 * done / total, 1) if total else None,
                    "total": total,
                    "done": done,
                    "size": app["size"],
                }
            )
    order = {"downloading": 0, "uninstalling": 1, "paused": 2, "queued": 3, "update": 4}
    out.sort(key=lambda d: (order.get(d["state"], 9), d["name"].lower()))
    return out


parsed_files: dict = {}


def userdata(steamid) -> Path | None:
    root = steam_root()
    if not root or not str(steamid or "").isdigit():
        return None
    folder = root / "userdata" / str(int(steamid) - STEAM64)
    return folder if folder.is_dir() else None


def cached_file(path: Path, parse, kind: str = ""):
    """Parses a file once per change. `kind` tells different parsers of the same file apart."""
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return None
    key = f"{kind}|{path}"
    hit = parsed_files.get(key)
    if hit and hit[0] == mtime:
        return hit[1]
    try:
        value = parse(path)
    except Exception:  # noqa: BLE001  An odd file counts as missing.
        value = None
    parsed_files[key] = (mtime, value)
    return value


def collections(steamid) -> list[dict]:
    """Your Steam collections. Dynamic ones are marked, without games."""
    folder = userdata(steamid)
    if not folder:
        return []

    def parse(path: Path):
        out = []
        for key, entry in json.loads(path.read_text(encoding="utf-8")):
            if (
                not key.startswith("user-collections.")
                or entry.get("is_deleted")
                or not entry.get("value")
            ):
                continue
            collection = json.loads(entry["value"])
            collection_id = collection.get("id") or key.split(".", 1)[1]
            if collection_id.startswith("partner-"):
                continue
            removed = set(collection.get("removed") or [])
            apps = [int(a) for a in (collection.get("added") or []) if a not in removed]
            dynamic = bool(collection.get("filterSpec")) and not apps  # Steam decides what's in it.
            if apps or dynamic:
                name = collection.get("name") or collection_id
                out.append({"id": collection_id, "name": name, "appids": apps, "dynamic": dynamic})
        out.sort(key=lambda c: (c["dynamic"], c["name"].lower()))
        return out

    return (
        cached_file(folder / "config" / "cloudstorage" / "cloud-storage-namespace-1.json", parse)
        or []
    )


SHOT_NAME = re.compile(r"^[\w.-]+\.(jpe?g|png)$", re.I)


def screenshots(steamid) -> dict[int, list[dict]]:
    """Your Steam screenshots per game, newest first."""
    folder = userdata(steamid)
    if not folder:
        return {}

    def parse(path: Path):
        out: dict[int, list[dict]] = {}
        listed = (
            parse_vdf(path.read_text(encoding="utf-8", errors="replace")).get("screenshots") or {}
        )
        for appid, shots in listed.items():
            if not str(appid).isdigit() or not isinstance(shots, dict):
                continue
            for shot in shots.values():
                if not isinstance(shot, dict) or not shot.get("filename"):
                    continue
                out.setdefault(int(appid), []).append(
                    {
                        "name": os.path.basename(shot["filename"]),
                        "t": int(shot.get("creation") or 0),
                        "w": int(shot.get("width") or 0),
                        "h": int(shot.get("height") or 0),
                    }
                )
        return out

    listed = cached_file(folder / "760" / "screenshots.vdf", parse) or {}
    result: dict[int, list[dict]] = {}
    try:
        games = [
            d for d in os.scandir(folder / "760" / "remote") if d.is_dir() and d.name.isdigit()
        ]
    except OSError:
        games = []
    for game in games:
        shots = Path(game.path) / "screenshots"
        try:
            files = {
                f.name: f for f in os.scandir(shots) if f.is_file() and SHOT_NAME.match(f.name)
            }
        except OSError:
            continue
        if not files:
            continue
        known = {shot["name"]: shot for shot in listed.get(int(game.name), [])}
        rows = []
        for name, file in files.items():
            info = known.get(name) or {}
            rows.append(
                {
                    "name": name,
                    "t": info.get("t") or int(file.stat().st_mtime),
                    "w": info.get("w", 0),
                    "h": info.get("h", 0),
                    "thumb": (shots / "thumbnails" / name).exists(),
                    "size": file.stat().st_size,
                }
            )
        rows.sort(key=lambda r: -r["t"])
        result[int(game.name)] = rows
    return result


def shot_path(steamid, appid: int, name: str, thumb: bool = False) -> Path | None:
    """Path of one screenshot, only inside your own screenshot folder."""
    folder = userdata(steamid)
    if not folder or not SHOT_NAME.match(name or "") or not str(appid).isdigit():
        return None
    base = (folder / "760" / "remote" / str(int(appid)) / "screenshots").resolve()
    path = (base / "thumbnails" / name) if thumb else (base / name)
    try:
        path = path.resolve()
    except OSError:
        return None
    if base not in path.parents or not path.is_file():
        return (base / name) if thumb and (base / name).is_file() else None
    return path


# Achievement progress from Steam's stats files. Steam only has these for games opened on this PC.


def parse_kv_binary(b: bytes, i: int = 0) -> tuple[dict, int]:
    """Valve's binary KeyValues format."""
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
        elif t == 5:  # UTF-16 string.
            j = i
            while j + 1 < n and b[j : j + 2] != b"\0\0":
                j += 2
            v = b[i:j].decode("utf-16-le", "replace")
            i = j + 2
        else:
            raise ValueError(f"unknown KeyValues type {t}")
        out[k] = v
    return out, i


def kv_file(path: Path) -> dict:
    return parse_kv_binary(path.read_bytes())[0]


def schema_stats(schema: dict) -> dict:
    root = next((v for v in schema.values() if isinstance(v, dict) and "stats" in v), schema)
    return root.get("stats") or {}


def progress_rules(schema: dict) -> dict:
    """{apiname: (stat id, min, max, float?)} from a schema file."""
    stats = schema_stats(schema)
    by_name = {}
    for sid, st in stats.items():
        if isinstance(st, dict) and st.get("name") and not st.get("bits"):
            by_name[str(st["name"])] = (
                sid,
                str(st.get("type", "")).upper() in ("FLOAT", "2", "AVGRATE", "3"),
            )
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


def stats_files(steamid, appid: int) -> tuple[Path, Path] | None:
    """The game's stats schema and your stats file."""
    root = steam_root()
    if not root or not str(steamid or "").isdigit():
        return None
    folder = root / "appcache" / "stats"
    schema = folder / f"UserGameStatsSchema_{int(appid)}.bin"
    return schema, folder / f"UserGameStats_{int(steamid) - STEAM64}_{int(appid)}.bin"


def stat_values(path: Path) -> dict:
    values = cached_file(path, kv_file) or {}
    cache = values.get("cache")
    return cache if isinstance(cache, dict) else values


def ach_progress(steamid, appid: int) -> tuple[dict, float]:
    """{apiname: {"cur", "max"}} for achievements with a counter, plus the stats file's mtime."""
    files = stats_files(steamid, appid)
    if not files:
        return {}, 0.0
    schema, stats = files
    rules = cached_file(schema, lambda path: progress_rules(kv_file(path)), "progress")
    if not rules:
        return {}, 0.0
    cache = stat_values(stats)
    out = {}
    for api, (stat, lo, hi, is_float) in rules.items():
        entry = cache.get(stat)
        raw = entry.get("data") if isinstance(entry, dict) else None
        if raw is None:
            cur = lo
        elif is_float and isinstance(raw, int):  # Floats are sometimes stored as int bits.
            cur = struct.unpack("<f", struct.pack("<i", raw))[0]
        else:
            cur = float(raw)
        span = hi - lo
        out[api] = {"cur": round(max(0.0, min(cur - lo, span)), 2), "max": round(span, 2)}
    try:
        mtime = stats.stat().st_mtime
    except OSError:
        mtime = 0.0
    return out, mtime


def ach_bits(schema: dict) -> dict:
    """{stat id: {bit: apiname}} from a schema file."""
    out = {}
    for sid, st in schema_stats(schema).items():
        if isinstance(st, dict) and isinstance(st.get("bits"), dict):
            out[str(sid)] = {
                str(bit): str(a.get("name"))
                for bit, a in st["bits"].items()
                if isinstance(a, dict) and a.get("name")
            }
    return out


def unlocked(steamid, appid: int) -> dict[str, int] | None:
    """{apiname: unlock time} from Steam's stats file, written the moment you unlock something.
    None when this PC has no stats for the game.
    """
    files = stats_files(steamid, appid)
    if not files:
        return None
    schema, stats = files
    bits = cached_file(schema, lambda path: ach_bits(kv_file(path)), "bits")
    if not bits or not stats.exists():
        return None
    cache = stat_values(stats)
    out = {}
    for stat, names in bits.items():
        entry = cache.get(stat)
        if not isinstance(entry, dict):
            continue
        data = int(entry.get("data") or 0) & 0xFFFFFFFF
        times = entry.get("AchievementTimes")
        times = times if isinstance(times, dict) else {}
        for bit, api in names.items():
            if data >> int(bit) & 1:
                out[api] = int(times.get(bit) or 0)
    return out
