"""Friend challenges: weekly boards for you and your friends, and races to 100%.

Everything comes from public Steam data. Friends don't need Popped.

  Weekly (Monday to Sunday): most achievements and the rarest achievement.
  Races: the first to reach 100% after the start wins.

data/challenges.json keeps each week's top three and race results.
"""

from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import backend
import feeds

HISTORY_FILE = backend.DATA / "challenges.json"
CIRCLE_MAX = 12
cache: dict = {}


def week_bounds(ts: float | None = None) -> tuple[float, float, str]:
    day = datetime.fromtimestamp(ts or time.time())
    start = (day - timedelta(days=day.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    end = start + timedelta(days=7)
    year, week_number, _ = start.isocalendar()
    return start.timestamp(), end.timestamp(), f"{year}-W{week_number:02d}"


def saved(b) -> dict:
    """Your circle and races in user.json."""
    found = b.user.setdefault("challenges", {})
    found.setdefault("circle", [])
    found.setdefault("races", [])
    return found


def everyone(b) -> dict[str, dict]:
    """Every friend Popped knows, by steamid."""
    out = {}
    for friend in (b.friends.get("all") or []) + (b.friends.get("friends") or []):
        if friend.get("steamid"):
            steamid = str(friend["steamid"])
            out.setdefault(
                steamid,
                {
                    "steamid": steamid,
                    "name": friend.get("name", "Friend"),
                    "avatar": friend.get("avatar", ""),
                },
            )
    return out


def person(known: dict, steamid: str) -> dict:
    return known.get(steamid) or {"steamid": steamid, "name": "Friend", "avatar": ""}


def circle(b) -> list[str]:
    """Your challenge circle: the friends you picked, or the ones you share the most games with."""
    picked = saved(b)["circle"]
    if picked:
        return [str(steamid) for steamid in picked][:CIRCLE_MAX]
    detailed = sorted(
        b.friends.get("friends") or [], key=lambda f: -len(f.get("games") or f.get("owned") or [])
    )
    return [str(f["steamid"]) for f in detailed[:8] if f.get("steamid")]


def me(b) -> dict:
    player = b.lib.get("player") or {}
    return {
        "steamid": str(player.get("steamid", "")),
        "name": player.get("name", "You"),
        "avatar": player.get("avatar", ""),
        "me": True,
    }


def global_pct(b, appid: int) -> dict:
    """Global unlock rates by apiname."""
    game = b._games_by_id.get(appid)
    if game:
        return {a["api"]: a["pct"] for a in game["achievements"] if a.get("pct") is not None}

    def build():
        found = (
            backend.steam_get(
                "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}
            )
            or {}
        )
        rates = (found.get("achievementpercentages") or {}).get("achievements") or []
        return {"p": {a["name"]: round(float(a["percent"]), 1) for a in rates}}

    return feeds.cached(f"gpct:{appid}", "week", build).get("p") or {}


def my_unlocks(b, since: float, until: float) -> list[dict]:
    out = []
    for game in b.lib.get("games", []):
        for a in game["achievements"]:
            if a.get("achieved") and since <= (a.get("t") or 0) < until:
                out.append(
                    {
                        "appid": game["appid"],
                        "game": game["name"],
                        "api": a["api"],
                        "name": a["name"],
                        "icon": a.get("icon", ""),
                        "pct": a.get("pct"),
                        "t": a["t"],
                    }
                )
    session = b.session_status() or {}
    seen = {(u["appid"], u["api"]) for u in out}
    for event in session.get("events") or []:  # Unlocks in the running game.
        unlocked_at = event.get("t") or time.time()
        if (session["appid"], event.get("api")) not in seen and since <= unlocked_at < until:
            out.append(
                {
                    "appid": session["appid"],
                    "game": session.get("name", ""),
                    "api": event.get("api"),
                    "name": event.get("name", ""),
                    "icon": event.get("icon", ""),
                    "pct": event.get("pct"),
                    "t": unlocked_at,
                }
            )
    return out


def friend_unlocks(b, steamid: str, since: float, until: float) -> list[dict] | None:
    """None means a private profile."""
    recent = backend.steam_get(
        "IPlayerService/GetRecentlyPlayedGames/v1/",
        {"key": b.settings["key"], "steamid": steamid, "count": 0},
    )
    if not recent or "_error" in recent:
        return None
    games = (recent.get("response") or {}).get("games") or []

    def in_game(game):
        achievements = b._friend_achs(steamid, game["appid"], english=True) or []
        got = [
            a
            for a in achievements
            if a.get("achieved") and since <= (a.get("unlocktime") or 0) < until
        ]
        if not got:
            return []
        rates = global_pct(b, game["appid"])
        mine = {
            a["api"]: a for a in (b._games_by_id.get(game["appid"]) or {}).get("achievements", [])
        }
        return [
            {
                "appid": game["appid"],
                "game": game.get("name", ""),
                "api": a["apiname"],
                "name": a.get("name") or mine.get(a["apiname"], {}).get("name") or a["apiname"],
                "icon": mine.get(a["apiname"], {}).get("icon", ""),
                "pct": rates.get(a["apiname"]),
                "t": a["unlocktime"],
            }
            for a in got
        ]

    with ThreadPoolExecutor(max_workers=6) as pool:
        return [unlock for found in pool.map(in_game, games[:12]) for unlock in found]


def add_icons(b, rows: list[dict]):
    """Adds achievement icons for games you don't own."""
    missing = {
        row["best"]["appid"] for row in rows if row.get("best") and not row["best"].get("icon")
    }
    for appid in missing:

        def build(appid=appid):
            found = (
                backend.steam_get(
                    "ISteamUserStats/GetSchemaForGame/v2/",
                    {"key": b.settings["key"], "appid": appid, "l": "english"},
                )
                or {}
            )
            achievements = ((found.get("game") or {}).get("availableGameStats") or {}).get(
                "achievements"
            ) or []
            return {
                "i": {a["name"]: a.get("icon", "") for a in achievements},
                "n": {a["name"]: a.get("displayName", "") for a in achievements},
            }

        schema = feeds.cached(f"schema:{appid}", "week", build)
        for row in rows:
            best = row.get("best")
            if best and best["appid"] == appid:
                best["icon"] = best.get("icon") or (schema.get("i") or {}).get(best["api"], "")
                if best["name"] == best["api"]:
                    best["name"] = (schema.get("n") or {}).get(best["api"]) or best["name"]


def week(b, offset: int = 0, force: bool = False) -> dict:
    """This week's (offset 0) or last week's (offset -1) boards."""
    start, end, week_id = week_bounds(time.time() + offset * 7 * 86400)
    steamids = circle(b)
    cache_key = (week_id, tuple(steamids))
    hit = cache.get(cache_key)
    if hit and not force and (offset < 0 or time.time() - hit["at"] < 1200):
        return hit["data"]
    known = everyone(b)
    with ThreadPoolExecutor(max_workers=4) as pool:
        theirs = dict(
            zip(
                steamids, pool.map(lambda steamid: friend_unlocks(b, steamid, start, end), steamids)
            )
        )
    rows = []
    players = [(me(b), my_unlocks(b, start, end))] + [
        (person(known, s), theirs[s]) for s in steamids
    ]
    for player, unlocks in players:
        if unlocks is None:
            rows.append({**player, "private": True, "count": 0, "best": None, "games": 0})
            continue
        rated = [u for u in unlocks if u.get("pct") is not None]
        rows.append(
            {
                **player,
                "count": len(unlocks),
                "best": min(rated, key=lambda u: (u["pct"], u["t"])) if rated else None,
                "games": len({u["appid"] for u in unlocks}),
                "last": max((u["t"] for u in unlocks), default=0),
            }
        )
    add_icons(b, rows)
    most = sorted(
        (r for r in rows if not r.get("private")), key=lambda r: (-r["count"], r.get("last") or 0)
    )
    rarest = sorted(
        (r for r in rows if r.get("best")), key=lambda r: (r["best"]["pct"], r["best"]["t"])
    )
    data = {
        "week": week_id,
        "start": start,
        "end": end,
        "most": most,
        "rarest": rarest,
        "private": [r for r in rows if r.get("private")],
        "circle": steamids,
        "at": time.time(),
    }
    cache[cache_key] = {"at": time.time(), "data": data}
    if offset < 0:
        remember_week(data)
    return data


def top_three(board: list[dict], value) -> list[dict]:
    return [
        {
            "steamid": row["steamid"],
            "name": row["name"],
            "avatar": row.get("avatar", ""),
            "me": row.get("me", False),
            "value": value(row),
        }
        for row in board[:3]
    ]


def remember_week(data: dict):
    found = backend.load_json(HISTORY_FILE, {"weeks": {}, "races": []})
    found.setdefault("weeks", {})[data["week"]] = {
        "start": data["start"],
        "most": top_three([r for r in data["most"] if r["count"]], lambda r: r["count"]),
        "rarest": top_three(data["rarest"], lambda r: r["best"]["pct"]),
        "rarest_ach": [
            {
                "name": r["best"]["name"],
                "game": r["best"]["game"],
                "icon": r["best"].get("icon", ""),
            }
            for r in data["rarest"][:3]
        ],
    }
    found["weeks"] = dict(sorted(found["weeks"].items())[-26:])
    backend.save_json(HISTORY_FILE, found)


def history(b) -> dict:
    return backend.load_json(HISTORY_FILE, {"weeks": {}, "races": []})


def progress(b, steamid: str, appid: int, is_me: bool) -> dict | None:
    if is_me:
        game = b._games_by_id.get(appid)
        if not game:
            return None
        achievements = [
            {"achieved": a["achieved"], "unlocktime": a.get("t") or 0} for a in game["achievements"]
        ]
    else:
        cache_key = ("prog", steamid, appid)
        hit = cache.get(cache_key)
        if hit and time.time() - hit["at"] < 600:
            achievements = hit["data"]
        else:
            achievements = b._friend_achs(steamid, appid)
            cache[cache_key] = {"at": time.time(), "data": achievements}
        if achievements is None:
            return None
    total = len(achievements)
    got = [a for a in achievements if a.get("achieved")]
    perfect = total and len(got) == total
    return {
        "unlocked": len(got),
        "total": total,
        "pct": round(100 * len(got) / total, 1) if total else 0,
        "done_at": max((a.get("unlocktime") or 0 for a in got), default=0) if perfect else 0,
    }


def races(b) -> list[dict]:
    known = everyone(b)
    out = []
    for race in saved(b)["races"]:
        appid = int(race["appid"])
        game = b._games_by_id.get(appid) or {}
        people = [me(b)] + [person(known, steamid) for steamid in race["steamids"]]
        with ThreadPoolExecutor(max_workers=6) as pool:
            found = list(
                pool.map(lambda p: progress(b, p["steamid"], appid, p.get("me", False)), people)
            )
        rows = []
        for player, done in zip(people, found):
            row = {
                **player,
                **(done or {"unlocked": 0, "total": 0, "pct": 0, "done_at": 0}),
                "private": done is None,
            }
            row["finished"] = bool(row["done_at"] and row["done_at"] >= race["start"])
            row["out"] = bool(
                row["done_at"] and row["done_at"] < race["start"]
            )  # Perfect before the start.
            rows.append(row)
        finishers = sorted((r for r in rows if r["finished"]), key=lambda r: r["done_at"])
        rows.sort(
            key=lambda r: (not r["finished"], r["done_at"] if r["finished"] else 0, -r["pct"])
        )
        name = game.get("name") or (b.store.get(str(appid)) or {}).get("name") or f"App {appid}"
        out.append(
            {**race, "name": name, "rows": rows, "winner": finishers[0] if finishers else None}
        )
    return out


def is_sid(value) -> bool:
    """A SteamID64."""
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        return False
    return re.fullmatch(r"7656119\d{10}", str(value)) is not None


def new_race(b, appid: int, steamids: list[str]) -> dict:
    steamids = [str(s) for s in steamids if is_sid(s)][:CIRCLE_MAX]
    if not steamids:
        raise ValueError("Pick at least one friend.")
    if int(appid) not in b._games_by_id:
        raise ValueError("Pick one of your games.")
    race = {
        "id": f"r{int(time.time() * 1000)}",
        "appid": int(appid),
        "steamids": steamids,
        "start": int(time.time()),
    }
    saved(b)["races"].append(race)
    b.save_user()
    return race


def end_race(b, race_id: str):
    challenge = saved(b)
    ended = next((r for r in challenge["races"] if r["id"] == race_id), None)
    if ended:
        done = next((r for r in races(b) if r["id"] == race_id), None)
        if done and done.get("winner"):  # Keep finished races.
            found = history(b)
            winner = {
                key: done["winner"].get(key)
                for key in ("steamid", "name", "avatar", "me", "done_at")
            }
            found.setdefault("races", []).insert(
                0,
                {
                    "appid": ended["appid"],
                    "name": done["name"],
                    "start": ended["start"],
                    "winner": winner,
                },
            )
            found["races"] = found["races"][:30]
            backend.save_json(HISTORY_FILE, found)
    challenge["races"] = [r for r in challenge["races"] if r["id"] != race_id]
    b.save_user()


def candidates(b, steamids: list[str] | None = None) -> list[dict]:
    """Your unfinished games that friends also own."""
    detailed = {str(f["steamid"]): f for f in (b.friends.get("friends") or []) if f.get("steamid")}
    steamids = [s for s in (steamids or circle(b)) if s in detailed]
    pace = b.pace_factor()["factor"]
    out = []
    for game in b.lib.get("games", []):
        summary = b.summary(game, pace)
        if summary["done"] or summary["maxed"] or not b.visible(summary):
            continue
        owners = [
            s
            for s in steamids
            if game["appid"] in (detailed[s].get("owned_all") or detailed[s].get("owned") or [])
        ]
        if owners:
            out.append(
                {
                    "appid": game["appid"],
                    "name": game["name"],
                    "icon": summary["icon"],
                    "pct": summary["pct"],
                    "owners": owners,
                    "est_left_h": summary["est_left_h"],
                    "last_played": summary["last_played"],
                }
            )
    out.sort(key=lambda g: (-len(g["owners"]), -(g["last_played"] or 0)))
    return out[:150]


# What the UI calls.
class ChallengesApi:
    """What the UI calls: friend challenges."""

    _b: backend.Backend

    # Friend challenges.
    def challenges(self, force=False):

        b = self._b
        if not b.settings.get("key"):
            return {"error": "Connect Steam first."}
        if not (b.friends.get("all") or b.friends.get("friends")):
            return {"error": "no_friends"}
        try:
            wk = week(b, 0, bool(force))
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {
            "week": wk,
            "races": races(b),
            "history": history(b),
            "circle": circle(b),
            "custom_circle": bool(b.user.get("challenges", {}).get("circle")),
            "friends": sorted(everyone(b).values(), key=lambda f: f["name"].lower()),
        }

    def last_week(self):

        return week(self._b, -1)

    def set_circle(self, steamids):

        self._b.user.setdefault("challenges", {})["circle"] = [
            str(s) for s in (steamids or []) if is_sid(s)
        ][:CIRCLE_MAX]
        self._b.save_user()
        return True

    def race_candidates(self, steamids=None):

        return candidates(self._b, [str(s) for s in steamids] if steamids else None)

    def new_race(self, appid, steamids):

        try:
            return {
                "ok": True,
                "race": new_race(self._b, int(appid), list(steamids or [])),
            }
        except ValueError as e:
            return {"ok": False, "message": str(e)}

    def end_race(self, rid):

        end_race(self._b, str(rid))
        return True
