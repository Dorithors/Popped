"""Co-op finder: friends who still need the same co-op and multiplayer achievements as you.

Steam doesn't mark which achievements need other players, so `together` goes by their text.
What friends have comes from Steam with your own key: a game is only asked again after they played
it. `coop.json`: {steamid: {at, pt: {appid: minutes} | None, games: {appid: {at, pt, got}}}},
where `got` is None when Steam didn't answer.
"""

from __future__ import annotations

import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import backend

FILE = backend.DATA / "coop.json"
DAY = 86400
WORKERS = 8
# A friend who never played a game "needs" everything in it, but isn't a likely partner.
NEVER_PLAYED = 0.2
_lock = threading.Lock()  # One lookup at a time.
_io = threading.Lock()

# Words that need other players wherever they are, also in the achievement's name.
STRONG = re.compile(
    r"\b(co-?op(erative(ly)?)?|multi-?player|pvp|matchmaking|online|deathmatch|coop)\b", re.I
)
# Words that only say so in the description.
WEAK = re.compile(
    r"\b(versus|lobby|ranked|team-?mates?|"
    r"(an)?other (human )?players?|(with|against|beat|help|revive|join|invite|kill|heal|give) "
    r"(\w+ ){0,3}(friends?|players?)|(on|join|in) (a|an|the same|your|any) (\w+ )?server|[1-4]v[1-4])\b",
    re.I,
)
COOP = re.compile(
    r"\b(co-?op(erative(ly)?)?|coop|team-?mates?|with (\w+ ){0,3}(friends?|players?)|"
    r"(help|revive|heal) (\w+ ){0,3}(friends?|players?))\b",
    re.I,
)
# In a game Steam doesn't list as multiplayer, only these are clear enough.
CLEAR = re.compile(r"\b(co-?op(erative(ly)?)?|multi-?player)\b", re.I)
# A friend doesn't help you up a leaderboard, and a character called your best friend isn't one.
ALONE = re.compile(r"\b(leader-?boards?|(global|world) rank(ing)?s?)\b", re.I)
STORY = re.compile(r"\bbest friends?\b", re.I)


def together(name: str, desc: str, multiplayer: bool = True) -> str:
    """ "coop", "multi" (needs other players) or "" for an achievement."""
    desc = STORY.sub("", desc or "")
    text = f"{name or ''} | {desc}"
    if not multiplayer:
        return ("coop" if COOP.search(desc) else "multi") if CLEAR.search(desc) else ""
    if not (STRONG.search(text) or WEAK.search(desc)):
        return ""
    if ALONE.search(text) and not COOP.search(text):
        return ""
    return "coop" if COOP.search(text) else "multi"


def wanted(b, only=None) -> dict[int, list[dict]]:
    """{appid: your locked achievements that need other players}."""
    hidden = set(b.user.get("hidden") or [])
    dropped = set((b.user.get("status") or {}).get("dropped") or [])
    out = {}
    for g in b.lib.get("games") or []:
        a = g["appid"]
        if (only is not None and a not in only) or a in hidden or a in dropped:
            continue
        st = b.store.get(str(a), {})
        # Skipping online achievements in general still leaves the ones you'd do with friends.
        excl = {x for x, why in b.hunt_info(g, st)["excl"].items() if why != "online"}
        if (b.user.get("online") or {}).get(str(a)) == "skip":
            continue
        rows = [
            x | {"kind": kind}
            for x in g["achievements"]
            if not x["achieved"]
            and x["api"] not in excl
            and (kind := together(x["name"], x.get("desc") or "", st.get("multiplayer", True)))
        ]
        if rows:
            out[a] = rows
    return out


# ---------------- What friends have ----------------
def _entry(e: dict) -> dict:
    """One friend from the file, without damaged parts."""
    at, pt, games = e.get("at"), e.get("pt"), e.get("games")
    return {
        "at": at if isinstance(at, (int, float)) else 0,
        "pt": {a: m for a, m in pt.items() if isinstance(m, (int, float))}
        if isinstance(pt, dict)
        else None,
        "games": {
            a: {"at": g["at"], "pt": g.get("pt"), "got": g.get("got")}
            for a, g in (games.items() if isinstance(games, dict) else [])
            if isinstance(g, dict)
            and isinstance(g.get("at"), (int, float))
            and isinstance(g.get("got"), (list, type(None)))
        },
    }


def _data(b) -> dict:
    with _io:
        if not hasattr(b, "_coop"):
            raw = backend.load_json(FILE, {})
            b._coop = {
                sid: _entry(e)
                for sid, e in (raw.items() if isinstance(raw, dict) else [])
                if isinstance(e, dict)
            }
        return b._coop


def _friends(b, sid=None) -> list[dict]:
    if not b.settings["friends"]["enabled"]:
        return []
    return [
        f
        for f in b.friends.get("friends") or []
        if not f.get("private") and (sid is None or f["steamid"] == sid)
    ]


def _owned(f: dict) -> set[int]:
    return set(f.get("owned_all") or []) | set(f.get("owned") or [])


def _playtimes(b, f: dict, e: dict) -> None:
    """When a friend played what. Everything 0 means they hide it."""
    og = backend.steam_get(
        "IPlayerService/GetOwnedGames/v1/",
        {"key": b.settings["key"], "steamid": f["steamid"], "include_played_free_games": 1},
    )
    games = ((og or {}).get("response") or {}).get("games") or []
    if games:
        pt = {str(g["appid"]): g.get("playtime_forever") or 0 for g in games}
        e["pt"] = pt if any(pt.values()) else None
        e["at"] = time.time()


def _due(e: dict, appid: int) -> bool:
    """Does Steam have to be asked for this game?"""
    pt = None if e["pt"] is None else e["pt"].get(str(appid))
    if pt == 0:
        return False
    had = e["games"].get(str(appid))
    if not had:
        return True
    age = time.time() - had["at"]
    if had["got"] is None:
        return age > DAY
    return had["pt"] != pt if pt is not None else age > 3 * DAY


def load(b, sid=None, only=None, progress=None) -> None:
    """Asks Steam for what's missing or changed: everyone and everything, or one friend or game."""
    if not b.settings.get("key"):
        return
    with _lock:
        data, want = _data(b), wanted(b, only)
        friends = _friends(b, sid)
        entries = {
            f["steamid"]: data.setdefault(f["steamid"], {"at": 0, "pt": None, "games": {}})
            for f in friends
        }
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            if only is None:
                old = [f for f in friends if time.time() - entries[f["steamid"]]["at"] > DAY / 2]
                list(pool.map(lambda f: _playtimes(b, f, entries[f["steamid"]]), old))
            jobs = [
                (f["steamid"], a)
                for f in friends
                for a in want
                if a in _owned(f) and _due(entries[f["steamid"]], a)
            ]
            if progress is not None:
                progress.update(total=len(jobs), done=0)

            silent = []

            def one(job):
                fid, a = job
                achs = b._friend_achs(fid, a)
                e = entries[fid]
                if achs is None:
                    silent.append(job)
                e["games"][str(a)] = {
                    "at": time.time(),
                    "pt": None if e["pt"] is None else e["pt"].get(str(a)),
                    "got": None
                    if achs is None
                    else [
                        x["apiname"]
                        for x in achs
                        if x.get("achieved") and x["apiname"] in {y["api"] for y in want[a]}
                    ],
                }
                if progress is not None:
                    progress["done"] += 1

            list(pool.map(one, jobs))
        if silent and not backend.steam_online():  # No internet says nothing about a friend.
            for fid, a in silent:
                entries[fid]["games"].pop(str(a), None)
        if jobs or only is None:
            if sid is None and only is None:  # Friends you no longer have.
                known = {f["steamid"] for f in b.friends.get("friends") or []}
                for gone in set(data) - known:
                    data.pop(gone)
            with _io:
                backend.save_json(FILE, data)


def _got(f: dict, e: dict | None, appid: int) -> tuple[set | None, bool | None]:
    """(what they have, did they ever play it). None: unknown."""
    pt = e["pt"].get(str(appid)) if e and e["pt"] is not None else None
    seen = (f.get("games") or {}).get(str(appid)) or []
    if pt == 0:
        return set(seen), False
    had = (e["games"].get(str(appid)) or {}).get("got") if e else None
    if had is None and not seen:
        return None, None
    return set(seen) | set(had or []), bool(pt or seen or had) or None


# ---------------- Matches ----------------
def _match(b, only=None, sid=None) -> tuple[list[dict], dict[str, dict]]:
    """Games with, per friend, which of your missing achievements they need or already have."""
    data, people, games = _data(b), {}, []
    friends = _friends(b, sid)
    for a, achs in wanted(b, only).items():
        rows = []
        for f in friends:
            if a not in _owned(f):
                continue
            got, played = _got(f, data.get(f["steamid"]), a)
            if got is None:
                continue
            need = [x["api"] for x in achs if x["api"] not in got]
            rows.append(
                {
                    "sid": f["steamid"],
                    "need": need,
                    "have": [x["api"] for x in achs if x["api"] in got],
                    "played": played,
                }
            )
            people[f["steamid"]] = f
        if rows:
            games.append({"appid": a, "achs": achs, "friends": rows})
    return games, people


def _people(b, people: dict) -> dict:
    status = b.friend_status()
    out = {}
    for sid, f in people.items():
        s = status.get(sid) or {}
        out[sid] = {
            "steamid": sid,
            "name": s.get("name") or f["name"],
            "avatar": s.get("avatar") or f["avatar"],
            "state": s.get("state") or "offline",
            "game": s.get("game"),
            "lastlogoff": s.get("lastlogoff") or f.get("lastlogoff") or 0,
        }
    return out


def _score(g: dict, mine: dict) -> float:
    n = len(g["achs"])
    who = sum(
        len(f["need"]) / n * (NEVER_PLAYED if f["played"] is False else 1) for f in g["friends"]
    )
    started = 1.5 if mine.get("playtime_h") else 1
    return round(who * math.log2(1 + n) * started, 3)


def overview(b, sid=None) -> dict:
    games, people = _match(b, sid=sid)
    out = []
    for g in games:
        mine = b._games_by_id[g["appid"]]
        rows = [
            {
                "sid": f["sid"],
                "need": len(f["need"]),
                "have": len(f["have"]),
                "played": f["played"],
            }
            for f in g["friends"]
        ]
        out.append(
            {
                "appid": g["appid"],
                "name": mine["name"],
                "n": len(g["achs"]),
                "coop": sum(1 for x in g["achs"] if x["kind"] == "coop"),
                "friends": rows,
                "score": _score(g, mine),
            }
        )
    out.sort(key=lambda g: -g["score"])
    everyone = b.friends.get("friends") or []
    return {
        "games": out,
        "people": _people(b, people),
        "friends": len(everyone),
        "off": not b.settings["friends"]["enabled"],
        "private": sum(1 for f in everyone if f.get("private")),
        "progress": dict(getattr(b, "_coop_progress", None) or {"running": False}),
    }


def detail(b, appid: int, sid=None) -> dict | None:
    """One game: your missing achievements, with who needs and who has each one."""
    games, people = _match(b, only={appid}, sid=sid)
    if not games:
        return None
    g = games[0]
    achs = []
    for x in g["achs"]:
        achs.append(
            {k: x.get(k) for k in ("api", "name", "desc", "pct", "kind")}
            | {"icon": x.get("icongray") or x.get("icon") or "", "hidden": bool(x.get("hidden"))}
            | {
                "need": [f["sid"] for f in g["friends"] if x["api"] in f["need"]],
                "have": [f["sid"] for f in g["friends"] if x["api"] in f["have"]],
            }
        )
    achs.sort(key=lambda x: (-len(x["need"]), -(x["pct"] or 0)))
    return {
        "appid": appid,
        "name": b._games_by_id[appid]["name"],
        "achs": achs,
        "friends": [
            {
                "sid": f["sid"],
                "need": len(f["need"]),
                "have": len(f["have"]),
                "played": f["played"],
            }
            for f in g["friends"]
        ],
        "people": _people(b, people),
    }


def start(b) -> None:
    """Looks up what's missing in the background, for the finder's page."""
    p = getattr(b, "_coop_progress", None)
    if p and p["running"]:
        return
    b._coop_progress = p = {"running": True, "done": 0, "total": 0}

    def run():
        try:
            load(b, progress=p)
        except Exception as e:  # noqa: BLE001  The page still shows what's known.
            backend.log_error("coop.load", repr(e))
        finally:
            p["running"] = False

    threading.Thread(target=run, daemon=True).start()


class CoopApi:
    _b: backend.Backend

    def coop(self, look_up=False):
        """The finder. With look_up it first starts asking Steam for what's missing."""
        if look_up:
            start(self._b)
        return overview(self._b)

    def coop_game(self, appid, steamid=None):
        """One game, for its page or with one friend."""
        appid = int(appid)
        sid = str(steamid) if steamid else None
        if not wanted(self._b, {appid}):
            return None
        load(self._b, sid=sid, only={appid})
        return detail(self._b, appid, sid)

    def coop_friend(self, steamid):
        """What you and one friend can still hunt together."""
        sid = str(steamid)
        if not _friends(self._b, sid):
            return None
        load(self._b, sid=sid)
        return overview(self._b, sid)
