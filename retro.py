"""RetroAchievements: your progress in old games, from retroachievements.org's own API.

It needs your own name and web API key, and only reads. Everything is kept in DATA/retro.json:
the games with your progress, and each game's achievements, which are asked for again only when
your progress in it changed. Requests go one at a time, a second apart.

In Popped a retro game has a negative number: -11332 is RetroAchievements' game 11332, so it never
clashes with a Steam app. They have their own page, and count for nothing on Steam's side: not for
XP, goals, records or statistics.
"""

from __future__ import annotations

import re
import sys
import threading
import time
from datetime import UTC, datetime

import backend

SITE = "https://retroachievements.org"
MEDIA = "https://media.retroachievements.org"
PAGE = 500
GAP = 1.0  # Seconds between two requests.
EVERY = 4 * 3600  # A refresh by itself, while Popped is open.
FRESH = 24 * 3600  # A game page asks for the achievements again after this.
BUSY_WAIT = 600
WATCH_EVERY = 30  # Looks for new unlocks while an emulator runs.
PROCESS_EVERY = 10
NO_KEY = "RetroAchievements doesn't accept this key. Copy it again from your settings there."
NO_USER = "RetroAchievements doesn't know this name. Check your username."
NO_GAME = "RetroAchievements doesn't know this game."
NO_ANSWER = "RetroAchievements didn't answer. Try again in a bit."
BUSY = "RetroAchievements asks Popped to slow down. It tries again in 10 minutes."
KINDS = {"progression": "progression", "win_condition": "win", "missable": "missable"}
# Emulators with RetroAchievements support, by the start of their program's name.
EMULATORS = (
    *("retroarch", "ralibretro", "emuhawk", "bizhawk", "firelight", "dolphin", "duckstation"),
    *("pcsx2", "ppsspp", "flycast", "skyemu", "raproject64", "project64", "luna-project64"),
    *("rasnes9x", "ranes", "ravba", "rameka", "ragens", "raquasi88", "rapcengine", "rapplewin"),
    *("winarcadia", "linkboy", "playback"),
)


class RetroError(Exception):
    """kind: "key", "user", "busy", "offline" or "none" (no such game)."""

    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind


# ---------------- asking ----------------
_ask_lock = threading.Lock()
_last_ask = 0.0


def ask(name: str, key: str, **params):
    """One answer from the API. The key is part of the address, so an address never goes in a message."""
    global _last_ask
    with _ask_lock:
        wait = _last_ask + GAP - time.time()
        if 0 < wait <= GAP:
            time.sleep(wait)
        try:
            r = backend.session.get(
                f"{SITE}/API/API_{name}.php",
                params={**params, "y": key},
                timeout=25,
                allow_redirects=False,
            )
            status = r.status_code
            data = r.json() if status == 200 else None
        except Exception:  # noqa: BLE001
            raise RetroError("offline", NO_ANSWER) from None
        finally:
            _last_ask = time.time()
    if status in (401, 403, 419):
        raise RetroError("key", NO_KEY)
    if status == 404:
        raise RetroError("user", NO_USER)
    if status == 429:
        raise RetroError("busy", BUSY)
    if status != 200:
        raise RetroError("offline", NO_ANSWER)
    return data


# ---------------- reading their answers ----------------
def when(text) -> int:
    """Their times ("2023-12-27 16:04:50", UTC) as a number, 0 for none."""
    try:
        d = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
        return int((d if d.tzinfo else d.replace(tzinfo=UTC)).timestamp())
    except (ValueError, OverflowError, OSError):
        return 0


def num(value) -> int:
    try:
        return max(0, int(value))
    except (TypeError, ValueError, OverflowError):
        return 0


def text(value, most=300) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:most]


def picture(path) -> str:
    """The number of a picture ("/Images/046257.png"), "" for none or their placeholder."""
    m = re.fullmatch(r"/?Images/(\d{1,9})\.png", str(path or "").strip())
    return m[1] if m and int(m[1]) > 2 else ""


def title(raw) -> tuple[str, str]:
    """("~Hack~ Legend, The") -> ("The Legend", "Hack")"""
    name = text(raw, 200)
    tags = re.match(r"^((?:~[^~]{1,30}~\s*)+)", name)
    if tags:
        name = name[tags.end() :] or name
    name = re.sub(r"^([^:~\[|]+), (The|A|An)(?=$|:| \[| \|)", r"\2 \1", name)
    return name, ", ".join(re.findall(r"~([^~]+)~", tags[1])) if tags else ""


def read_game(x: dict) -> dict | None:
    """One game from any of their lists."""
    gid = num(x.get("GameID") or x.get("ID"))
    if not gid:
        return None
    name, tag = title(x.get("Title"))
    out = {
        "id": gid,
        "name": name or f"Game {gid}",
        "tag": tag,
        "console": text(x.get("ConsoleName"), 60) or "Other",
        "cid": num(x.get("ConsoleID")),
    }
    for key, theirs in (
        *(("icon", "ImageIcon"), ("box", "ImageBoxArt")),
        *(("shot", "ImageIngame"), ("title", "ImageTitle")),
    ):
        if picture(x.get(theirs)):
            out[key] = picture(x[theirs])
    return out


def read_achievements(answer: dict) -> list[dict]:
    raw = answer.get("Achievements")
    players = num(answer.get("NumDistinctPlayers")) or num(answer.get("NumDistinctPlayersCasual"))
    out = []
    for a in raw.values() if isinstance(raw, dict) else raw if isinstance(raw, list) else []:
        if not isinstance(a, dict) or not num(a.get("ID")):
            continue
        soft, hard = when(a.get("DateEarned")), when(a.get("DateEarnedHardcore"))
        pct = round(min(100.0, 100 * num(a.get("NumAwarded")) / players), 1) if players else None
        out.append(
            {
                "id": num(a.get("ID")),
                "name": text(a.get("Title"), 200),
                "desc": text(a.get("Description"), 500),
                "points": num(a.get("Points")),
                "badge": re.sub(r"\D", "", str(a.get("BadgeName") or ""))[:9],
                "type": KINDS.get(str(a.get("type") or a.get("Type") or ""), ""),
                "pct": pct,
                "order": num(a.get("DisplayOrder")),
                "t": min(x for x in (soft, hard) if x) if soft or hard else 0,
                "th": hard,
            }
        )
    out.sort(key=lambda a: (a["order"], a["id"]))
    return out


# ---------------- what's saved ----------------
_lock = threading.RLock()
_state: dict = {}
_loaded = None
progress = {"running": False, "done": 0, "total": 0, "error": "", "v": 0}
_next = {"at": 0.0}  # When the next refresh by itself may start.


def path():
    return backend.DATA / "retro.json"


GAME = {
    **{k: str for k in ("name", "tag", "console", "icon", "box", "shot", "title", "kind")},
    **{k: str for k in ("genre", "dev", "pub", "released")},
    **{k: int for k in ("id", "cid", "total", "got", "hard", "last", "at", "players")},
}
ACH = {
    **{k: str for k in ("name", "desc", "badge", "type")},
    **{k: int for k in ("id", "points", "order", "t", "th")},
}


def _fits(x, shape: dict) -> bool:
    def right(v, kind):  # Numbers: a count or a time, so never below zero or beyond any date.
        return isinstance(v, kind) and (kind is str or (type(v) is int and 0 <= v < 2**32))

    return isinstance(x, dict) and all(right(v, shape[k]) for k, v in x.items() if k in shape)


def clean(raw) -> dict:
    """The file, without entries that are damaged."""
    raw = raw if isinstance(raw, dict) else {}
    games = {}
    for gid, g in (raw.get("games") if isinstance(raw.get("games"), dict) else {}).items():
        if not str(gid).isdigit() or not _fits(g, GAME) or not g.get("name"):
            continue
        g = {"console": "Other", "tag": "", "total": 0, "got": 0, "hard": 0, "last": 0} | g
        g["id"] = int(gid)
        achs = g.get("ach")
        if achs is not None:
            ok = isinstance(achs, list) and all(
                _fits(a, ACH) and ACH.keys() <= a.keys() for a in achs
            )
            for a in achs if ok else []:
                if isinstance(a.get("pct"), bool) or not isinstance(a.get("pct"), (int, float)):
                    a["pct"] = None
            if not ok:  # Asked for again.
                g.pop("ach")
                g.pop("sig", None)
        games[gid] = g
    who = raw.get("who") if isinstance(raw.get("who"), dict) else {}
    who = {k: v for k, v in who.items() if isinstance(v, (str, int)) and not isinstance(v, bool)}
    return {
        "user": str(raw.get("user") or ""),
        "who": who,
        "at": num(raw.get("at")),
        "games": games,
    }


def state() -> dict:
    """What's saved. Loaded again when the data folder changed."""
    global _state, _loaded
    with _lock:
        if _loaded != path():
            _state = clean(backend.load_json(path(), {}))
            _loaded = path()
        return _state


def save():
    with _lock:
        backend.save_json(path(), state())
        progress["v"] += 1


def me(b) -> tuple[str, str]:
    """Your name and key, empty when it isn't set up."""
    name = str((b.settings.get("retro") or {}).get("user") or "").strip()
    key = str(b.settings.get("ra_key") or "").strip()
    return (name, key) if name and key else ("", "")


def _who(b) -> str:
    """Who to ask about: the number that never changes when it's known, else your name."""
    name, _ = me(b)
    st = state()
    return str(st["user"].lower() == name.lower() and st["who"].get("ulid") or name)


def saved(b) -> dict:
    """Your saved games by id, {} when it isn't set up or they're someone else's."""
    name, _ = me(b)
    st = state()
    return st["games"] if name and st["user"].lower() == name.lower() else {}


# ---------------- refreshing ----------------
def _pages(name, key, **params) -> list[dict]:
    out: list[dict] = []
    while True:
        got = ask(name, key, c=PAGE, o=len(out), **params)
        rows = got.get("Results") if isinstance(got, dict) else None
        if not isinstance(rows, list):
            raise RetroError("offline", NO_ANSWER)
        out += rows
        if not rows or len(out) >= num(got.get("Total")):
            return [x for x in out if isinstance(x, dict)]


class Changed(Exception):
    """Your name or key changed, or was removed, while waiting for an answer."""


def _details(b, who: str, gid: int) -> dict:
    """A game's achievements with your unlocks, saved with the game."""
    name, key = me(b)
    try:
        answer = ask("GetGameInfoAndUserProgress", key, g=gid, u=who, a=1)
    except RetroError as error:
        if error.kind == "user":  # Here it's the game they don't know.
            raise RetroError("none", NO_GAME) from None
        raise
    if not isinstance(answer, dict) or not num(answer.get("ID")):
        raise RetroError("none", NO_GAME)
    achs = read_achievements(answer)
    with _lock:
        if not key or me(b) != (name, key):
            raise RetroError("none", NO_GAME)
        games = state()["games"]
        g = games.setdefault(str(gid), {"last": 0, "got": 0, "hard": 0, "total": 0})
        g.update(read_game(answer) or {})
        g.update(
            ach=achs,
            at=int(time.time()),
            total=len(achs),
            got=sum(1 for a in achs if a["t"]),
            hard=sum(1 for a in achs if a["th"]),
            kind=str(answer.get("HighestAwardKind") or ""),
            players=num(answer.get("NumDistinctPlayers")),
            genre=text(answer.get("Genre"), 80),
            dev=text(answer.get("Developer"), 80),
            pub=text(answer.get("Publisher"), 80),
            released=str(answer.get("Released") or "")[:10],
        )
        g["last"] = max(g.get("last", 0), *(a["t"] for a in achs), *(a["th"] for a in achs), 0)
        g["sig"] = signature(g)
        return g


def signature(g: dict) -> int:
    """Changes when your progress in a game does."""
    return g.get("total", 0) * 10**8 + g.get("got", 0) * 10**4 + g.get("hard", 0)


def refresh(b) -> None:
    """Your games, then the achievements of the ones that changed, the latest first."""
    name, key = me(b)
    if not name:
        return
    who = ask("GetUserProfile", key, u=name)
    if not isinstance(who, dict) or not who.get("User"):
        raise RetroError("user", NO_USER)
    sid = str(who.get("ULID") or name)  # Names can change, this can't.
    rows = _pages("GetUserCompletionProgress", key, u=sid)
    recent = ask("GetUserRecentlyPlayedGames", key, u=sid, c=50)
    try:
        want = _pages("GetUserWantToPlayList", key, u=sid)
    except RetroError as error:
        if error.kind in ("key", "busy"):
            raise
        want = []
    with _lock:
        if me(b) != (name, key):  # Nothing of the old one is saved.
            raise Changed
        st = state()
        if st["user"].lower() != name.lower():
            st["games"] = {}
        old, games = st["games"], {}

        def add(x, **more):
            g = read_game(x)
            if g:
                gid = str(g["id"])
                kept = games.get(gid) or {k: v for k, v in old.get(gid, {}).items() if k != "want"}
                games[gid] = {"total": 0, "got": 0, "hard": 0, "last": 0} | kept | g | more

        for x in rows:
            add(
                x,
                total=num(x.get("MaxPossible")),
                got=num(x.get("NumAwarded")),
                hard=num(x.get("NumAwardedHardcore")),
                last=when(x.get("MostRecentAwardedDate")),
                kind=str(x.get("HighestAwardKind") or ""),
            )
        for x in recent if isinstance(recent, list) else []:
            if isinstance(x, dict) and num(x.get("NumPossibleAchievements")):
                known = games.get(str(num(x.get("GameID"))))
                last = max(when(x.get("LastPlayed")), (known or {}).get("last", 0))
                add(x, last=last, **({} if known else {"total": num(x["NumPossibleAchievements"])}))
        for x in want:
            if num(x.get("AchievementsPublished")):
                known = games.get(str(num(x.get("ID"))))
                add(x, want=True, **({} if known else {"total": num(x["AchievementsPublished"])}))
        keep = {i for ids in lists(b.user).values() for i, _ in ids}
        for gid, g in old.items():  # In your backlog, but not in their lists any more.
            if gid not in games and int(gid) in keep:
                games[gid] = g
        st.update(user=name, games=games, at=int(time.time()))
        st["who"] = {
            "name": str(who["User"]),
            "ulid": sid,
            "points": num(who.get("TotalPoints")),
            "soft": num(who.get("TotalSoftcorePoints")),
        }
        save()
        due = [g["id"] for g in games.values() if g["got"] and g.get("sig") != signature(g)]
        due.sort(key=lambda i: -games[str(i)]["last"])
    progress["total"] = len(due)
    for n, gid in enumerate(due, 1):
        try:
            g = _details(b, sid, gid)
        except RetroError as error:
            if error.kind != "none":
                raise
            if me(b) != (name, key):
                raise Changed from None
            g = state()["games"][str(gid)]  # Taken off the site: not again.
        # Their list can count differently (retired ones). Not again until it changes.
        g["sig"] = signature({**g, **_listed(rows, gid)})
        progress["done"] = n
        if n % 10 == 0 or n == len(due):
            save()


def _listed(rows, gid) -> dict:
    x = next((x for x in rows if num(x.get("GameID")) == gid), {})
    return {
        "total": num(x.get("MaxPossible")),
        "got": num(x.get("NumAwarded")),
        "hard": num(x.get("NumAwardedHardcore")),
    }


def start(b) -> bool:
    """Refreshes in the background."""
    with _lock:
        if progress["running"] or not me(b)[0]:
            return False
        progress.update(running=True, done=0, total=0, error="", kind="")
    _next["at"] = time.time() + EVERY

    def run():
        try:
            while True:
                try:
                    refresh(b)
                    break
                except Changed:  # Once more for the new name, unless you disconnected.
                    progress.update(done=0, total=0)
        except RetroError as error:
            progress.update(error=str(error), kind=error.kind)
            if error.kind in ("busy", "offline"):
                _next["at"] = time.time() + BUSY_WAIT
        except Exception as error:  # noqa: BLE001
            backend.log_error("RetroAchievements", type(error).__name__)
            progress.update(error=NO_ANSWER, kind="offline")
        finally:
            progress["running"] = False
            progress["v"] += 1

    threading.Thread(target=run, daemon=True, name="retro").start()
    return True


# ---------------- your backlog ----------------
def lists(user: dict) -> dict[str, list]:
    """Statuses: {"next": [[game, place in the column], ...]}"""
    return user.setdefault("retro_status", {})


# ---------------- for the pages ----------------
def badge(name: str, locked=False) -> str:
    return f"{MEDIA}/Badge/{name}{'_lock' if locked else ''}.png" if name else ""


def summary(b, g: dict) -> dict:
    import backlog

    kind, rank = backlog.status_of(b.user, -g["id"])
    total, got, hard = g["total"], g["got"], min(g["hard"], g["got"])
    return {
        "appid": -g["id"],
        "retro": True,
        "name": g["name"],
        "tag": g["tag"],
        "console": g["console"],
        "total_ach": total,
        "unlocked": got,
        "hard": hard,
        "pct": round(100 * got / total, 1) if total else 0,
        "hard_pct": round(100 * hard / total, 1) if total else 0,
        "done": bool(total and got >= total),
        "mastered": bool(total and hard >= total),
        "beaten": {"beaten-hardcore": "hard", "beaten-softcore": "soft"}.get(g.get("kind", ""), ""),
        "last_played": g["last"],
        "want": bool(g.get("want")),
        "status": kind,
        "rank": rank,
        "has_box": bool(g.get("box")),
    }


def listing(b) -> dict:
    name, _ = me(b)
    st = state()
    games = [summary(b, g) for g in list(saved(b).values()) if g["total"]]
    # Not the ones you only looked at.
    games = [g for g in games if g["unlocked"] or g["last_played"] or g["want"] or g["status"]]
    return {
        "on": bool(name),
        "user": name,
        "who": st["who"] if saved(b) else {},
        "at": st["at"] if saved(b) else 0,
        "games": games,
        "progress": dict(progress),
        "watching": watcher.emulator if watcher else "",
    }


def page(b, gid: int, force=False) -> dict | None:
    """One game with its achievements."""
    name, _ = me(b)
    g = saved(b).get(str(gid))
    if not name:
        return None
    old = not g or "ach" not in g or time.time() - g.get("at", 0) > FRESH
    error = ""
    if old or force:
        try:
            g = _details(b, _who(b), gid)
            save()
        except RetroError as problem:
            error = str(problem)
    if not g:
        return {"error": error}
    return {
        **summary(b, g),
        "error": error,
        "at": g.get("at", 0),
        "url": f"{SITE}/game/{gid}",
        "genre": g.get("genre", ""),
        "dev": g.get("dev", ""),
        "pub": g.get("pub", ""),
        "released": g.get("released", ""),
        "players": g.get("players", 0),
        "achievements": [
            {
                **{k: a[k] for k in ("id", "name", "desc", "points", "type", "pct", "t", "th")},
                "icon": badge(a["badge"]),
                "gray": badge(a["badge"], True),
            }
            for a in g.get("ach") or []
        ],
    }


def art(gid: int, kind: str) -> list[str]:
    """Picture addresses for the art server. kind: icon, cover, header, hero."""
    g = state()["games"].get(str(gid)) or {}
    order = {
        "icon": ("icon",),
        "cover": ("box",),
        "header": ("shot", "title", "icon"),
        "hero": ("shot", "title"),
    }.get(kind, ())
    return [f"{MEDIA}/Images/{g[k]}.png" for k in order if g.get(k)]


# ---------------- timeline and history ----------------
def mixed_in(b) -> bool:
    return bool((b.settings.get("retro") or {}).get("timeline"))


def events(b) -> tuple[list[dict], dict]:
    """Your retro unlocks and finished games like xp.story's events, and the game names."""
    out: list[dict] = []
    names: dict[int, str] = {}
    if not mixed_in(b):
        return out, names
    for g in list(saved(b).values()):
        appid, achs = -g["id"], g.get("ach") or []
        names[appid] = g["name"]
        got = [a for a in achs if a["t"]]
        for a in got:
            out.append(
                {
                    "kind": "ach",
                    "t": a["t"],
                    "appid": appid,
                    "api": str(a["id"]),
                    "name": a["name"],
                    "desc": a["desc"],
                    "pct": a["pct"],
                    "icon": badge(a["badge"]),
                }
            )
        if achs and len(got) == len(achs):
            hard = all(a["th"] for a in achs)
            out.append(
                {
                    "kind": "perfect",
                    "t": max(a["th"] if hard else a["t"] for a in achs),
                    "appid": appid,
                    "name": g["name"],
                    "n": len(achs),
                    "first": min(a["t"] for a in achs),
                    "mastered": hard,
                }
            )
    return out, names


def unlocks(b) -> list[dict]:
    """The same for the achievement history."""
    ev, names = events(b)
    return [
        {
            **{k: e[k] for k in ("t", "appid", "api", "name", "desc", "icon", "pct")},
            "game": names[e["appid"]],
            "hidden": False,
        }
        for e in ev
        if e["kind"] == "ach"
    ]


# ---------------- popups while you play ----------------
def running_programs() -> list[str]:
    """The names of the programs that are running."""
    if sys.platform != "win32":
        return []
    import ctypes
    from ctypes import wintypes as w

    class Entry(ctypes.Structure):
        _fields_ = [
            ("dwSize", w.DWORD),
            ("cntUsage", w.DWORD),
            ("th32ProcessID", w.DWORD),
            ("th32DefaultHeapID", ctypes.c_size_t),
            ("th32ModuleID", w.DWORD),
            ("cntThreads", w.DWORD),
            ("th32ParentProcessID", w.DWORD),
            ("pcPriClassBase", w.LONG),
            ("dwFlags", w.DWORD),
            ("szExeFile", w.WCHAR * 260),
        ]

    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]
    k.CreateToolhelp32Snapshot.restype = w.HANDLE
    for f in (k.Process32FirstW, k.Process32NextW):
        f.argtypes, f.restype = [w.HANDLE, ctypes.POINTER(Entry)], w.BOOL
    k.CloseHandle.argtypes = [w.HANDLE]
    snap = k.CreateToolhelp32Snapshot(2, 0)  # TH32CS_SNAPPROCESS
    if not snap or snap == w.HANDLE(-1).value:
        return []
    out, entry = [], Entry()
    entry.dwSize = ctypes.sizeof(Entry)
    try:
        more = k.Process32FirstW(snap, ctypes.byref(entry))
        while more:
            out.append(entry.szExeFile)
            more = k.Process32NextW(snap, ctypes.byref(entry))
    finally:
        k.CloseHandle(snap)
    return out


def emulator() -> str:
    """The emulator that's running, "" for none."""
    for program in running_programs():
        if program.lower().startswith(EMULATORS):
            return re.sub(r"\.exe$", "", program, flags=re.I)
    return ""


class Watcher:
    """Notices emulators: popups while one runs (when they're on), a refresh once it closes."""

    def __init__(self, b):
        self.b = b
        self.emulator = ""
        self.seen: dict[int, bool] | None = None  # {achievement: hardcore}, None: not asked yet.
        self.next_ask = 0.0
        self.closed_at = 0.0

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name="retro-watch").start()
        return self

    def loop(self):
        while True:
            try:
                self.tick()
            except Exception as error:  # noqa: BLE001
                backend.log_error("RetroAchievements popups", type(error).__name__)
            time.sleep(PROCESS_EVERY if me(self.b)[0] else 30)

    def tick(self):
        b, now = self.b, time.time()
        if not me(b)[0]:
            self.emulator, self.seen = "", None
            return
        was, self.emulator = self.emulator, emulator()
        if was and not self.emulator:
            self.closed_at = now
            self.seen = None
        if self.emulator:
            if self.wants_popups() and now >= self.next_ask:
                self.next_ask = now + WATCH_EVERY - 1
                self.check()
            elif not self.wants_popups():
                self.seen = None
            return
        if not b.auto_after_play or not b.settings.get("auto_refresh") or b.low_res():
            return
        if progress.get("kind") in ("key", "user"):  # Waits until you change it.
            return
        after_playing = self.closed_at and now - self.closed_at > 20
        first = max(state()["at"] + EVERY / 4, _next["at"])  # Not at every start.
        if after_playing or now > first:
            self.closed_at = 0.0
            start(b)

    def wants_popups(self) -> bool:
        s = self.b.settings
        return bool((s.get("retro") or {}).get("popups") and s["notify"].get("enabled"))

    def check(self):
        _, key = me(self.b)
        try:
            rows = ask("GetUserRecentAchievements", key, m=60, u=_who(self.b))
        except RetroError as error:
            if error.kind != "offline":
                self.next_ask = time.time() + BUSY_WAIT
            return
        found = {}
        for x in rows if isinstance(rows, list) else []:
            if isinstance(x, dict) and num(x.get("AchievementID")):
                aid, hard = num(x["AchievementID"]), bool(num(x.get("HardcoreMode")))
                if aid not in found or hard:
                    found[aid] = (hard, x)
        if self.seen is None:  # What you had when the emulator started.
            self.seen = {aid: hard for aid, (hard, _) in found.items()}
            return
        new = [
            x
            for aid, (hard, x) in found.items()
            if aid not in self.seen or (hard and not self.seen[aid])
        ]
        for aid, (hard, _) in found.items():
            self.seen[aid] = hard or self.seen.get(aid, False)
        if new:
            self.announce(sorted(new, key=lambda x: when(x.get("Date"))))

    def announce(self, rows: list[dict]):
        """A popup for each, and one more when that finished the game."""
        n = self.b.notifier
        by_game: dict[int, list[dict]] = {}
        for x in rows:
            by_game.setdefault(num(x.get("GameID")), []).append(x)
        for gid, new in by_game.items():
            before = saved(self.b).get(str(gid)) or {}
            was = (before.get("got", 0), before.get("hard", 0), before.get("total", 0))
            try:
                g, known = _details(self.b, _who(self.b), gid), True
                save()
            except RetroError:
                g, known = before, False
            achs = {a["id"]: a for a in g.get("ach") or []}
            game = g.get("name") or title(new[0].get("GameTitle"))[0]
            payload = None
            for x in new:
                a = achs.get(num(x.get("AchievementID"))) or {}
                payload = n.build_payload(
                    game=game,
                    name=text(x.get("Title"), 200),
                    desc=text(x.get("Description"), 500),
                    icon=badge(re.sub(r"\D", "", str(x.get("BadgeName") or ""))[:9]),
                    pct=a.get("pct"),
                )
                n.tell(payload)
            total = g.get("total", 0)
            if payload and total and known:
                hard, full = g["hard"] >= total, g["got"] >= total
                if (hard and was[1] < total) or (full and was[0] < total):
                    line = "Mastered in hardcore" if hard else "All achievements unlocked"
                    done = {"unlocked": total, "total": total}
                    n.tell(n.completion_payload(payload, game, line, done))


watcher: Watcher | None = None


def watch(b):
    global watcher
    watcher = Watcher(b).start()


class RetroApi:
    _b: backend.Backend

    def retro(self):
        return listing(self._b)

    def retro_game(self, gid, force=False):
        gid = num(gid)
        return page(self._b, gid, bool(force)) if gid else None

    def retro_refresh(self):
        return {"ok": start(self._b)}

    def retro_disconnect(self):
        """Forgets the key, your name and the saved games. Your backlog choices stay."""
        b = self._b
        b.settings["ra_key"] = ""
        b.settings["retro"]["user"] = ""
        b.save_settings()
        with _lock:
            state().update(user="", who={}, at=0, games={})
            save()
        progress.update(error="", kind="")
        return {"ok": True}
