"""Friend challenges: weekly leaderboards for you and a circle of friends, and "first to 100%" races.

Everything is computed here from public Steam data (your API key); friends don't need Popped, and
nothing is sent to them. Challenges are your own scoreboard.

  Weekly (Monday 00:00 to Sunday 24:00, local time), for you plus your circle:
    most     most achievements unlocked this week
    rarest   rarest achievement unlocked this week (lowest global %)
    Friends' unlocks come from their games played in the last 2 weeks (GetRecentlyPlayedGames +
    GetPlayerAchievements), so a week is always covered. Cached 20 minutes.
  Races (user.challenges.races): a shared game, the friends in it and a start time. The first to reach
    100% after the start wins; someone already at 100% when it starts can't join that race.
History: data/challenges.json keeps each finished week's top three and race results.
"""
from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import backend

F_HISTORY = backend.DATA / "challenges.json"
CIRCLE_MAX = 12
_cache: dict = {}


def week_bounds(ts: float | None = None) -> tuple[float, float, str]:
    d = datetime.fromtimestamp(ts or time.time())
    start = (d - timedelta(days=d.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    end = start + timedelta(days=7)
    y, w, _ = start.isocalendar()
    return start.timestamp(), end.timestamp(), f"{y}-W{w:02d}"


def _cfg(b) -> dict:
    c = b.user.setdefault("challenges", {})
    c.setdefault("circle", [])
    c.setdefault("races", [])
    return c


def everyone(b) -> dict[str, dict]:
    """All your friends Popped knows, by steamid (name, avatar)."""
    out = {}
    for f in (b.friends.get("all") or []) + (b.friends.get("friends") or []):
        if f.get("steamid"):
            out.setdefault(str(f["steamid"]), {"steamid": str(f["steamid"]), "name": f.get("name", "Friend"), "avatar": f.get("avatar", "")})
    return out


def circle(b) -> list[str]:
    """Your challenge circle: the friends you picked, or by default the ones you share the most games with."""
    c = _cfg(b)["circle"]
    if c:
        return [str(x) for x in c][:CIRCLE_MAX]
    det = sorted(b.friends.get("friends") or [], key=lambda f: -len(f.get("games") or f.get("owned") or []))
    return [str(f["steamid"]) for f in det[:8] if f.get("steamid")]


def me(b) -> dict:
    p = b.lib.get("player") or {}
    return {"steamid": str(p.get("steamid", "")), "name": p.get("name", "You"), "avatar": p.get("avatar", ""), "me": True}


# --------------------------------------------------------------------------- #
# global unlock rates (for "rarest")
# --------------------------------------------------------------------------- #
def _global_pct(b, appid: int) -> dict:
    g = b._games_by_id.get(appid)
    if g:
        return {a["api"]: a["pct"] for a in g["achievements"] if a.get("pct") is not None}
    import feeds

    def build():
        d = backend.steam_get("ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}) or {}
        return {"p": {a["name"]: round(float(a["percent"]), 1) for a in ((d.get("achievementpercentages") or {}).get("achievements") or [])}}
    return feeds.cached(f"gpct:{appid}", "week", build).get("p") or {}


# --------------------------------------------------------------------------- #
# unlocks in a time window
# --------------------------------------------------------------------------- #
def _my_unlocks(b, since: float, until: float) -> list[dict]:
    out = []
    for g in b.lib.get("games", []):
        for a in g["achievements"]:
            if a.get("achieved") and since <= (a.get("t") or 0) < until:
                out.append({"appid": g["appid"], "game": g["name"], "api": a["api"], "name": a["name"], "icon": a.get("icon", ""), "pct": a.get("pct"), "t": a["t"]})
    s = b.session_status() or {}
    seen = {(u["appid"], u["api"]) for u in out}
    for e in s.get("events") or []:   # unlocks of the game running now, before the next refresh
        if (s["appid"], e.get("api")) not in seen and since <= (e.get("t") or time.time()) < until:
            out.append({"appid": s["appid"], "game": s.get("name", ""), "api": e.get("api"), "name": e.get("name", ""), "icon": e.get("icon", ""), "pct": e.get("pct"), "t": e.get("t") or time.time()})
    return out


def _friend_unlocks(b, sid: str, since: float, until: float) -> list[dict] | None:
    """None = private profile or Steam refused."""
    key = b.settings["key"]
    rp = backend.steam_get("IPlayerService/GetRecentlyPlayedGames/v1/", {"key": key, "steamid": sid, "count": 0})
    if not rp or "_error" in rp:
        return None
    games = ((rp or {}).get("response") or {}).get("games") or []

    def one(g):
        achs = b._friend_achs(sid, g["appid"], english=True) or []
        got = [a for a in achs if a.get("achieved") and since <= (a.get("unlocktime") or 0) < until]
        if not got:
            return []
        pct = _global_pct(b, g["appid"])
        mine = {a["api"]: a for a in (b._games_by_id.get(g["appid"]) or {}).get("achievements", [])}
        return [{"appid": g["appid"], "game": g.get("name", ""), "api": a["apiname"], "name": a.get("name") or mine.get(a["apiname"], {}).get("name") or a["apiname"],
                 "icon": mine.get(a["apiname"], {}).get("icon", ""), "pct": pct.get(a["apiname"]), "t": a["unlocktime"]} for a in got]
    with ThreadPoolExecutor(max_workers=6) as pool:
        return [u for lst in pool.map(one, games[:12]) for u in lst]


def _icons(b, rows: list[dict]):
    """Fill in achievement icons for games you don't own (schema, cached a week)."""
    need = {r["best"]["appid"] for r in rows if r.get("best") and not r["best"].get("icon")}
    if not need:
        return
    import feeds
    for appid in need:
        def build(appid=appid):
            d = backend.steam_get("ISteamUserStats/GetSchemaForGame/v2/", {"key": b.settings["key"], "appid": appid, "l": "english"}) or {}
            achs = (((d.get("game") or {}).get("availableGameStats") or {}).get("achievements")) or []
            return {"i": {a["name"]: a.get("icon", "") for a in achs}, "n": {a["name"]: a.get("displayName", "") for a in achs}}
        sch = feeds.cached(f"schema:{appid}", "week", build)
        for r in rows:
            bst = r.get("best")
            if bst and bst["appid"] == appid:
                bst["icon"] = bst.get("icon") or (sch.get("i") or {}).get(bst["api"], "")
                if bst["name"] == bst["api"]:
                    bst["name"] = (sch.get("n") or {}).get(bst["api"]) or bst["name"]


# --------------------------------------------------------------------------- #
# weekly boards
# --------------------------------------------------------------------------- #
def week(b, offset: int = 0, force: bool = False) -> dict:
    """This week's (offset 0) or last week's (offset -1) boards."""
    start, end, wk = week_bounds(time.time() + offset * 7 * 86400)
    sids = circle(b)
    ck = (wk, tuple(sids))
    hit = _cache.get(ck)
    if hit and not force and time.time() - hit["at"] < 1200 and offset == 0:
        return hit["data"]
    if hit and offset < 0 and not force:
        return hit["data"]
    who = everyone(b)
    with ThreadPoolExecutor(max_workers=4) as pool:
        theirs = dict(zip(sids, pool.map(lambda s: _friend_unlocks(b, s, start, end), sids)))
    rows = []
    mine = _my_unlocks(b, start, end)
    for person, unl in [(me(b), mine)] + [(who.get(s, {"steamid": s, "name": "Friend", "avatar": ""}), theirs[s]) for s in sids]:
        if unl is None:
            rows.append({**person, "private": True, "count": 0, "best": None, "games": 0})
            continue
        rated = [u for u in unl if u.get("pct") is not None]
        best = min(rated, key=lambda u: (u["pct"], u["t"])) if rated else None
        rows.append({**person, "count": len(unl), "best": best, "games": len({u["appid"] for u in unl}),
                     "last": max((u["t"] for u in unl), default=0)})
    _icons(b, rows)
    most = sorted([r for r in rows if not r.get("private")], key=lambda r: (-r["count"], r.get("last") or 0))
    rare = sorted([r for r in rows if r.get("best")], key=lambda r: (r["best"]["pct"], r["best"]["t"]))
    data = {"week": wk, "start": start, "end": end, "most": most, "rarest": rare,
            "private": [r for r in rows if r.get("private")], "circle": sids, "at": time.time()}
    _cache[ck] = {"at": time.time(), "data": data}
    if offset < 0:
        _remember_week(data)
    return data


def _place(board: list[dict], key) -> list[dict]:
    return [{"steamid": r["steamid"], "name": r["name"], "avatar": r.get("avatar", ""), "me": r.get("me", False), "value": key(r)} for r in board[:3]]


def _remember_week(data: dict):
    h = backend.load_json(F_HISTORY, {"weeks": {}, "races": []})
    h.setdefault("weeks", {})[data["week"]] = {
        "start": data["start"], "most": _place([r for r in data["most"] if r["count"]], lambda r: r["count"]),
        "rarest": _place(data["rarest"], lambda r: r["best"]["pct"]),
        "rarest_ach": [{"name": r["best"]["name"], "game": r["best"]["game"], "icon": r["best"].get("icon", "")} for r in data["rarest"][:3]]}
    h["weeks"] = dict(sorted(h["weeks"].items())[-26:])
    backend.save_json(F_HISTORY, h)


def history(b) -> dict:
    return backend.load_json(F_HISTORY, {"weeks": {}, "races": []})


# --------------------------------------------------------------------------- #
# races: first to 100%
# --------------------------------------------------------------------------- #
def _progress(b, sid: str, appid: int, is_me: bool) -> dict | None:
    if is_me:
        g = b._games_by_id.get(appid)
        if not g:
            return None
        achs = [{"achieved": a["achieved"], "unlocktime": a.get("t") or 0} for a in g["achievements"]]
    else:
        ck = ("prog", sid, appid)
        hit = _cache.get(ck)
        if hit and time.time() - hit["at"] < 600:
            achs = hit["data"]
        else:
            achs = b._friend_achs(sid, appid)
            _cache[ck] = {"at": time.time(), "data": achs}
        if achs is None:
            return None
    tot = len(achs)
    got = [a for a in achs if a.get("achieved")]
    done_at = max((a.get("unlocktime") or 0 for a in got), default=0) if tot and len(got) == tot else 0
    return {"unlocked": len(got), "total": tot, "pct": round(100 * len(got) / tot, 1) if tot else 0, "done_at": done_at}


def races(b) -> list[dict]:
    who = everyone(b)
    m = me(b)
    out = []
    for r in _cfg(b)["races"]:
        appid = int(r["appid"])
        g = b._games_by_id.get(appid) or {}
        people = [m] + [who.get(s, {"steamid": s, "name": "Friend", "avatar": ""}) for s in r["steamids"]]
        with ThreadPoolExecutor(max_workers=6) as pool:
            progs = list(pool.map(lambda p: _progress(b, p["steamid"], appid, p.get("me", False)), people))
        rows = []
        for p, pr in zip(people, progs):
            row = {**p, **(pr or {"unlocked": 0, "total": 0, "pct": 0, "done_at": 0}), "private": pr is None}
            row["finished"] = bool(row["done_at"] and row["done_at"] >= r["start"])
            row["out"] = bool(row["done_at"] and row["done_at"] < r["start"])   # already perfect before the start
            rows.append(row)
        finishers = sorted([x for x in rows if x["finished"]], key=lambda x: x["done_at"])
        rows.sort(key=lambda x: (not x["finished"], x["done_at"] if x["finished"] else 0, -x["pct"]))
        out.append({**r, "name": g.get("name") or (b.store.get(str(appid)) or {}).get("name") or f"App {appid}",
                    "rows": rows, "winner": finishers[0] if finishers else None})
    return out


def is_sid(s) -> bool:
    """A SteamID64 (17 digits starting 7656119)."""
    return isinstance(s, (str, int)) and not isinstance(s, bool) and re.fullmatch(r"7656119\d{10}", str(s)) is not None


def new_race(b, appid: int, steamids: list[str]) -> dict:
    sids = [str(s) for s in steamids if is_sid(s)][:CIRCLE_MAX]
    if not sids:
        raise ValueError("Pick at least one friend.")
    if int(appid) not in b._games_by_id:
        raise ValueError("Pick one of your games.")
    r = {"id": f"r{int(time.time() * 1000)}", "appid": int(appid), "steamids": sids, "start": int(time.time())}
    _cfg(b)["races"].append(r)
    b.save_user()
    return r


def end_race(b, rid: str):
    c = _cfg(b)
    keep = []
    for r in c["races"]:
        if r["id"] != rid:
            keep.append(r)
            continue
        done = next((x for x in races(b) if x["id"] == rid), None)
        if done and done.get("winner"):   # keep finished races in the history
            h = history(b)
            h.setdefault("races", []).insert(0, {"appid": r["appid"], "name": done["name"], "start": r["start"],
                                                 "winner": {k: done["winner"].get(k) for k in ("steamid", "name", "avatar", "me", "done_at")}})
            h["races"] = h["races"][:30]
            backend.save_json(F_HISTORY, h)
    c["races"] = keep
    b.save_user()


def candidates(b, steamids: list[str] | None = None) -> list[dict]:
    """Games to race in: your unfinished games that friends in your circle also own."""
    det = {str(f["steamid"]): f for f in (b.friends.get("friends") or []) if f.get("steamid")}
    sids = [s for s in (steamids or circle(b)) if s in det]
    pace = b.pace_factor()["factor"]
    out = []
    for g in b.lib.get("games", []):
        s = b.summary(g, pace)
        if s["done"] or not b.visible(s):
            continue
        owners = [sid for sid in sids if g["appid"] in (det[sid].get("owned_all") or det[sid].get("owned") or [])]
        if owners:
            out.append({"appid": g["appid"], "name": g["name"], "icon": s["icon"], "pct": s["pct"], "owners": owners,
                        "est_left_h": s["est_left_h"], "last_played": s["last_played"]})
    out.sort(key=lambda x: (-len(x["owners"]), -(x["last_played"] or 0)))
    return out[:150]
