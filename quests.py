"""Your own daily and weekly challenges (the friend ones are challenges.py).

Each day and each week Popped offers 8 challenges, picked from your library so they can be done. You take
the ones you want: only unlocks after you took one count. Taking more makes each one worth more, and
finishing everything you took (3 or more) gives a bonus. 3 swaps a week, shared by daily and weekly.
Progress comes from the unlock times Steam gives, so a challenge done while Popped was closed still counts.
State in quests.json.
"""

from __future__ import annotations

import random
import threading
import time
from datetime import datetime, timedelta

import backend

F_QUESTS = "quests.json"
OFFERS = 8
SWAPS = 3
LOG_KEEP = 10000  # Years of challenges: dropping one takes its XP away.
CLOSED_KEEP = 5000
_lock = threading.RLock()  # Two clicks at once would lose one.
BASE = {"daily": (20, 30, 50), "weekly": (80, 120, 200)}  # XP for easy, normal, hard.
MORE = 0.15  # Each extra challenge you took adds this much to every one you finish.
CLEAR = 0.5  # Finishing all you took (3 or more): this share of their XP on top.

# Templates: id -> (kinds, how it's counted, {kind: [(difficulty 0-2, target, extra)]}).
# Titles are made in _title.
TPL = {
    "ach": {"daily": [(0, 3), (1, 5), (2, 10)], "weekly": [(0, 15), (1, 30), (2, 60)]},
    "rare20": {"daily": [(1, 1), (2, 3)], "weekly": [(0, 3), (1, 8)]},
    "rare5": {"daily": [(2, 1)], "weekly": [(1, 1), (2, 3)]},
    "games": {"daily": [(0, 2), (1, 3)], "weekly": [(0, 4), (1, 7), (2, 12)]},
    "game": {"daily": [(0, 2), (1, 4)], "weekly": [(0, 5), (1, 10)]},
    "backlog": {"daily": [(1, 1)], "weekly": [(0, 1), (1, 3)]},
    "old": {"daily": [(2, 1)], "weekly": [(1, 1), (2, 3)]},
    "newgame": {"daily": [(1, 1)], "weekly": [(0, 1), (1, 3)]},
    "close": {"daily": [(0, 1), (1, 3)], "weekly": [(0, 3)]},
    "hard": {"daily": [(1, 1), (2, 3)], "weekly": [(0, 3), (1, 8)]},
    "genre": {"daily": [(1, 1)], "weekly": [(0, 2), (1, 5)]},
    "past50": {"weekly": [(1, 1), (2, 3)]},
    "set": {"weekly": [(1, 1), (2, 2)]},
    "perfect": {"weekly": [(1, 1), (2, 2)]},
}
PERIOD = {"offers": list, "taken": list, "done": dict, "taken_at": dict}
GROUP = {"ach": "unlock", "rare20": "unlock", "rare5": "unlock", "games": "variety", "game": "game",
         "backlog": "game", "old": "game", "newgame": "game", "close": "progress", "hard": "variety",
         "genre": "variety", "past50": "progress", "set": "progress", "perfect": "progress"}  # fmt: skip
YEAR = 365 * 86400
# Genres a challenge may name: Steam's top tags include odd ones ("Villain Protagonist").
GENRES = {"Action", "Adventure", "Platformer", "Roguelike", "Roguelite", "Puzzle", "RPG", "Racing", "Shooter",
          "FPS", "Horror", "Strategy", "Simulation", "Metroidvania", "Souls-like", "Open World", "Survival",
          "Story Rich", "Sports", "Indie", "Casual", "Arcade", "Sandbox", "Stealth", "Fighting", "Rhythm",
          "Card Game", "Point & Click", "Visual Novel", "Building", "Management", "Exploration", "Co-op"}  # fmt: skip


def _s(n: int, word: str, many: str | None = None) -> str:
    if n == 1:
        return ("an " if word[0] in "aeiou" else "a ") + word
    return f"{n} {many or word + 's'}"


def _title(c: dict) -> str:
    n, t = c["target"], c["tpl"]
    return {
        "ach": f"Unlock {_s(n, 'achievement')}",
        "rare20": f"Unlock {_s(n, 'achievement')} under 20%",
        "rare5": f"Unlock {_s(n, 'achievement')} under 5%",
        "games": f"Unlock something in {n} different games",
        "game": f"Unlock {_s(n, 'achievement')} in {c.get('game', 'a game')}",
        "backlog": f"Unlock something in {_s(n, 'game')} from your Next list, On hold or not started yet",
        "old": f"Unlock something in {_s(n, 'game')} you haven't had an unlock in for a year",
        "newgame": f"Get your first unlock in {_s(n, 'game')}",
        "close": f"Unlock {_s(n, 'achievement')} in games that are 80% done or more",
        "hard": f"Unlock {_s(n, 'achievement')} in Hard or Brutal games",
        "genre": f"Unlock {_s(n, 'achievement')} in {c.get('genre', '')} games",
        "past50": f"Push {_s(n, 'game')} past 50%",
        "set": f"Finish {_s(n, 'achievement set')}",
        "perfect": f"Get 100% in {_s(n, 'game')}",
    }[t]


def bounds(kind: str, now: datetime) -> tuple[float, float, str]:
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if kind == "daily":
        return (
            day.timestamp(),
            (day + timedelta(days=1)).timestamp(),
            f"day:{day.date().isoformat()}",
        )
    start = day - timedelta(days=day.weekday())
    return (
        start.timestamp(),
        (start + timedelta(days=7)).timestamp(),
        f"week:{start.date().isoformat()}",
    )


def _load() -> dict:
    q = backend.load_json(backend.DATA / F_QUESTS, {})
    q = q if isinstance(q, dict) else {}
    for k, v in (("periods", {}), ("log", []), ("closed", {}), ("swaps", {})):
        if not isinstance(q.get(k), type(v)):
            q[k] = v
    try:
        _clean(q)
    except (TypeError, ValueError, KeyError, AttributeError):  # Too damaged to use.
        q["periods"] = {}
    return q


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _clean(q: dict) -> None:
    """Leaves out damaged parts, so they can't take your profile down."""

    def is_key(k) -> bool:
        try:
            datetime.fromisoformat(k.split(":", 1)[1])
        except (ValueError, IndexError):
            return False
        return k.startswith(("day:", "week:"))

    q["log"] = [
        x
        for x in q["log"]
        if isinstance(x, dict)
        and isinstance(x.get("id"), str)
        and isinstance(x.get("title"), str)
        and _num(x.get("t"))
        and _num(x.get("xp"))
    ]
    q["closed"] = {
        k: r
        for k, r in q["closed"].items()
        if is_key(k) and isinstance(r, dict) and _num(r.get("taken")) and _num(r.get("done"))
    }
    if not _num(q["swaps"].get("used", 0)):
        q["swaps"] = {}
    for k, p in list(q["periods"].items()):
        kind = "daily" if k.startswith("day:") else "weekly"
        ok = (
            is_key(k)
            and isinstance(p, dict)
            and all(isinstance(p.get(x), y) for x, y in PERIOD.items())
            and all(
                isinstance(c, dict)
                and c.get("tpl") in TPL
                and isinstance(c.get("id"), str)
                and isinstance(c.get("title"), str)
                and _num(c.get("target"))
                and c.get("xp") in BASE[kind]
                for c in p["offers"]
            )
        )
        if not ok:
            del q["periods"][k]
            continue
        ids = {c["id"] for c in p["offers"]}
        p["taken"] = [i for i in p["taken"] if isinstance(i, str) and i in ids]
        for x in ("done", "taken_at"):
            p[x] = {i: t for i, t in p[x].items() if i in ids and _num(t)}


def _save(q: dict) -> None:
    backend.save_json(backend.DATA / F_QUESTS, q)


class Facts:
    """What the counting needs from your library, worked out once."""

    def __init__(self, b, ev: list):
        import xp

        self.ach = [e for e in ev if e["kind"] == "ach" and e["t"]]
        self.sets = [e for e in ev if e["kind"] == "set" and e["t"]]
        self.perfect = [e for e in ev if e["kind"] == "perfect" and e["t"]]
        games = (b.lib or {}).get("games") or []
        self.names = {g["appid"]: g["name"] for g in games}
        self.total = {
            g["appid"]: g.get("total_ach") or len(g.get("achievements") or []) for g in games
        }
        self.got = {
            g["appid"]: sum(1 for a in g.get("achievements") or [] if a.get("achieved"))
            for g in games
        }
        self.band = {g["appid"]: xp.game_band(b, g) for g in games if g.get("achievements")}
        store = b.store or {}
        self.genres = {
            g["appid"]: set((store.get(str(g["appid"])) or {}).get("genres") or []) for g in games
        }
        st = (b.user or {}).get("status") or {}
        self.listed = {
            int(a) for k in ("next", "hold") for a in st.get(k) or [] if str(a).isdigit()
        }
        self.hidden = {int(a) for a in (b.user or {}).get("hidden") or [] if str(a).isdigit()}
        # Unlocks per game, oldest first, for "before this one" questions.
        self.by_game: dict[int, list[int]] = {}
        for e in self.ach:
            self.by_game.setdefault(e["appid"], []).append(e["t"])
        self.sets_left = 0  # Sets not finished yet, in games with 2 or more.
        for g in games:
            c = (b.sets or {}).get(str(g["appid"])) or {}
            if len(c.get("groups") or []) > 1:
                got = {a["api"] for a in g.get("achievements") or [] if a.get("achieved")}
                of = c.get("of") or {}
                for gr in c["groups"]:
                    apis = [a for a, gid in of.items() if gid == gr["id"]]
                    self.sets_left += bool(apis) and not all(a in got for a in apis)

    def before(self, appid: int, t: int) -> int:
        """Unlocks in a game before time t (unlocks without a date count as before)."""
        ts = self.by_game.get(appid, [])
        return sum(1 for x in ts if x < t) + max(0, self.got.get(appid, 0) - len(ts))

    def last_before(self, appid: int, t: int) -> int | None:
        prev = None
        for x in self.by_game.get(appid, []):
            if x >= t:
                break
            prev = x
        if prev is None and self.got.get(appid, 0) > len(self.by_game.get(appid, [])):
            return 0  # Unlocks from before Steam kept dates: long ago.
        return prev

    def open_games(self) -> list[int]:
        """Started, not finished, not hidden: games a 'this game' challenge can name."""
        return [
            a
            for a, n in self.got.items()
            if 0 < n < (self.total.get(a) or 0) and a not in self.hidden
        ]


def measure(c: dict, f: Facts, start: float, end: float) -> tuple[int, int]:
    """(have, time the target was reached or 0) from c's taken time to the period's end."""
    lo = max(start, c.get("taken_at") or start)
    evs = [e for e in f.ach if lo <= e["t"] < end]
    t, n, hit = c["tpl"], 0, 0
    seen: set = set()

    def step(e, counts=True):
        nonlocal n, hit
        if counts:
            n += 1
            if n == c["target"] and not hit:
                hit = e["t"]

    for e in evs:
        a = e["appid"]
        if t == "ach":
            step(e)
        elif t == "rare20":
            step(e, e["pct"] is not None and e["pct"] < 20)
        elif t == "rare5":
            step(e, e["pct"] is not None and e["pct"] < 5)
        elif t in ("games", "backlog", "old", "newgame"):
            if a in seen:
                continue
            ok = True
            if t == "backlog":
                ok = a in f.listed or f.before(a, e["t"]) == 0
            elif t == "old":
                last = f.last_before(a, e["t"])
                ok = last is not None and e["t"] - last >= YEAR
            elif t == "newgame":
                ok = f.before(a, e["t"]) == 0
            if ok:
                seen.add(a)
                step(e)
        elif t == "game":
            step(e, a == c.get("appid"))
        elif t == "close":
            tot = f.total.get(a) or 0
            step(e, bool(tot) and f.before(a, e["t"]) * 10 >= tot * 8)
        elif t == "hard":
            step(e, f.band.get(a) in ("hard", "brutal"))
        elif t == "genre":
            step(e, c.get("genre") in f.genres.get(a, ()))
        elif t == "past50":
            tot = f.total.get(a) or 0
            if (
                tot
                and a not in seen
                and f.before(a, e["t"]) * 2 < tot <= (f.before(a, e["t"]) + 1) * 2
            ):
                seen.add(a)
                step(e)
    if t in ("set", "perfect"):
        for e in f.sets if t == "set" else f.perfect:
            if lo <= e["t"] < end:
                n += 1
                if n == c["target"] and not hit:
                    hit = e["t"]
    return n, hit


def _offer(b, f: Facts, kind: str, key: str, avoid: set, salt: str, count: int) -> list[dict]:
    """count new challenges for a period, ones that can be done with your library."""
    rnd = random.Random(f"{(b.settings or {}).get('steamid', '')}:{key}:{salt}")
    open_games = f.open_games()
    recent = {}
    for e in f.ach[-3000:]:
        for gname in f.genres.get(e["appid"], ()):
            recent[gname] = recent.get(gname, 0) + 1
    left_genres = {}
    for a in open_games:
        for gname in f.genres.get(a, ()):
            left_genres[gname] = left_genres.get(gname, 0) + 1
    genres = sorted(
        (g for g, n in left_genres.items() if n >= 2 and g in GENRES),
        key=lambda g: recent.get(g, 0),
    )[:12]
    can = {
        "game": bool(open_games),
        "backlog": bool(f.listed) or any(f.got.get(a, 0) == 0 for a in f.total if f.total[a]),
        "old": any(ts and time.time() - ts[-1] >= YEAR for ts in f.by_game.values()),
        "newgame": any(f.got.get(a, 0) == 0 for a in f.total if f.total[a]),
        "close": any((f.total.get(a) or 0) and f.got[a] * 10 >= f.total[a] * 8 for a in open_games),
        "hard": any(f.band.get(a) in ("hard", "brutal") for a in open_games),
        "genre": bool(genres),
        "set": f.sets_left,
        "past50": any(f.got[a] * 2 < (f.total.get(a) or 0) for a in open_games),
        "perfect": bool(open_games),
    }
    pool = []
    for tpl, kinds in TPL.items():
        if not can.get(tpl, True):
            continue
        for diff, target in kinds.get(kind, []):
            pool.append((tpl, diff, target))
    rnd.shuffle(pool)
    out, used_tpl = [], {x.split(":")[0] for x in avoid}
    for tpl, diff, target in pool:
        if len(out) >= count:
            break
        if tpl in used_tpl and tpl not in ("game", "genre"):
            continue
        c = {"tpl": tpl, "kind": kind, "diff": diff, "target": target}
        if tpl == "game":
            close = sorted(open_games, key=lambda a: -(f.got[a] / max(1, f.total[a])))[:15]
            a = rnd.choice(close)
            c |= {"appid": a, "game": f.names.get(a, "")}
            c["target"] = min(target, f.total[a] - f.got[a])
        if tpl == "set":
            c["target"] = min(target, f.sets_left)
        if tpl == "genre":
            c["genre"] = rnd.choice(genres)
        c["id"] = f"{tpl}:{c.get('appid') or c.get('genre') or ''}:{c['target']}"
        if c["id"] in avoid:
            continue
        avoid.add(c["id"])
        used_tpl.add(tpl)
        c["title"] = _title(c)
        c["group"] = GROUP[tpl]
        c["xp"] = BASE[kind][diff]
        out.append(c)
    return out


def _value(p: dict, c: dict) -> int:
    """XP for a finished challenge: more taken = more each."""
    return round(c["xp"] * (1 + MORE * (len(p["taken"]) - 1)))


def _close(q: dict, key: str, p: dict) -> None:
    """A period ended: keep what was done for the streaks and the log."""
    done = [c for c in p["offers"] if c["id"] in p["done"]]
    for c in done:
        q["log"].append(
            {
                "key": key,
                "id": c["id"],
                "title": c["title"],
                "t": p["done"][c["id"]],
                "xp": _value(p, c),
            }
        )
    taken = len(p["taken"])
    if taken >= 3 and len(done) == taken:
        bonus = round(sum(_value(p, c) for c in done) * CLEAR)
        q["log"].append(
            {
                "key": key,
                "id": "clear",
                "title": "Every challenge you took",
                "t": max(p["done"].values()),
                "xp": bonus,
            }
        )
    q["closed"][key] = {"taken": taken, "done": len(done)}
    q["log"] = q["log"][-LOG_KEEP:]
    if len(q["closed"]) > CLOSED_KEEP:
        for k in sorted(q["closed"])[: len(q["closed"]) - CLOSED_KEEP]:
            del q["closed"][k]


def _period(b, q: dict, f: Facts, kind: str, now: datetime) -> tuple[str, dict, float, float]:
    start, end, key = bounds(kind, now)
    for k in [k for k in q["periods"] if k.startswith(key.split(":")[0] + ":") and k != key]:
        old = q["periods"].pop(k)
        ks, ke, _ = bounds(kind, datetime.fromisoformat(k.split(":", 1)[1]))
        _count(old, f, ks, ke)
        _close(q, k, old)
    if key not in q["periods"]:
        q["periods"][key] = {
            "offers": _offer(b, f, kind, key, set(), "0", OFFERS),
            "taken": [],
            "done": {},
            "taken_at": {},
        }
    return key, q["periods"][key], start, end


def _count(p: dict, f: Facts, start: float, end: float) -> None:
    for c in p["offers"]:
        if c["id"] in p["taken"] and c["id"] not in p["done"]:
            have, hit = measure(c | {"taken_at": p["taken_at"].get(c["id"])}, f, start, end)
            c["have"] = have
            if hit:
                p["done"][c["id"]] = hit


def _streak(q: dict, prefix: str, live: dict, start: float) -> int:
    """Periods in a row (ending now) where you took at least one and finished all you took."""
    keys = sorted(k for k in q["closed"] if k.startswith(prefix))
    n = 1 if live["taken"] and len(live["done"]) == len(live["taken"]) else 0
    step = timedelta(days=1 if prefix == "day:" else 7)
    want = datetime.fromtimestamp(start) - step  # Yesterday or last week, else it has ended.
    for k in reversed(keys):
        day = datetime.fromisoformat(k.split(":", 1)[1])
        if day != want:
            break
        r = q["closed"][k]
        if not (r["taken"] and r["done"] == r["taken"]):
            break
        n += 1
        want = day - step
    return n


def _swaps(q: dict, now: datetime) -> dict:
    week = bounds("weekly", now)[2]
    if q["swaps"].get("week") != week:
        q["swaps"] = {"week": week, "used": 0}
    return q["swaps"]


def state(b, ev: list | None = None, act=None) -> dict:
    """Today's and this week's challenges with progress. act(q, periods, facts) changes them first."""
    import xp

    ev = ev if ev is not None else xp.events(b)
    with _lock:
        return _state(b, Facts(b, ev), act)


def _state(b, f: Facts, act) -> dict:
    q = _load()
    before = repr(q)
    now = datetime.now()
    periods = {k: _period(b, q, f, k, now) for k in ("daily", "weekly")}
    sw = _swaps(q, now)
    if act:
        act(q, periods, f)
    for _kind, (_key, p, start, end) in periods.items():
        _count(p, f, start, end)
    if repr(q) != before:
        _save(q)
    out = {}
    for kind, (key, p, start, end) in periods.items():
        items = []
        for c in p["offers"]:
            taken = c["id"] in p["taken"]
            done = p["done"].get(c["id"], 0)
            items.append(
                c
                | {
                    "taken": taken,
                    "done": done,
                    "have": c["target"] if done else (c.get("have", 0) if taken else 0),
                    "worth": _value(p, c)
                    if taken
                    else round(c["xp"] * (1 + MORE * len(p["taken"]))),
                }
            )
        taken = [i for i in items if i["taken"]]
        out[kind] = {
            "key": key,
            "ends": int(end),
            "items": items,
            "taken": len(taken),
            "done": sum(1 for i in taken if i["done"]),
            "bonus": round(sum(i["worth"] for i in taken) * CLEAR) if len(taken) >= 3 else 0,
            "streak": _streak(q, "day:" if kind == "daily" else "week:", p, start),
        }
    return {
        **out,
        "swaps": SWAPS - sw["used"],
        "rules": {"more": MORE, "clear": CLEAR, "swaps": SWAPS},
        "log": q["log"][-30:][::-1],
        "total": len([x for x in q["log"] if x["id"] != "clear"])
        + sum(len(p["done"]) for _, p, _, _ in periods.values()),
    }


def xp_events(b, ev: list) -> list[dict]:
    """Challenge XP for the level: finished periods from the log, the open ones as they stand."""
    s = state(b, ev)
    q = _load()
    out = [
        {"t": x["t"], "xp": x["xp"], "kind": "quest", "appid": 0, "name": x["title"]}
        for x in q["log"]
    ]
    for kind in ("daily", "weekly"):
        for i in s[kind]["items"]:
            if i["taken"] and i["done"]:
                out.append(
                    {
                        "t": i["done"],
                        "xp": i["worth"],
                        "kind": "quest",
                        "appid": 0,
                        "name": i["title"],
                    }
                )
    return out


def badge_times(b) -> dict[str, list[int]]:
    """Times for the challenge badges: challenges finished, clean periods, the daily streak."""
    q = _load()
    done = sorted(x["t"] for x in q["log"] if x["id"] != "clear")
    for p in q["periods"].values():
        done += sorted(p.get("done", {}).values())
    clean = sorted(x["t"] for x in q["log"] if x["id"] == "clear")
    run, best, prev, streak = 0, 0, None, []
    for k in sorted(k for k in q["closed"] if k.startswith("day:")):
        r = q["closed"][k]
        day = datetime.fromisoformat(k[4:])
        ok = r["taken"] and r["done"] == r["taken"]
        run = run + 1 if ok and prev and (day - prev).days == 1 else (1 if ok else 0)
        prev = day
        while best < run:
            best += 1
            streak.append(int((day + timedelta(hours=23)).timestamp()))
    return {"q_done": sorted(done), "q_clean": clean, "q_streak": streak}


def key() -> tuple:
    """Changes when challenges change, for xp's memo."""
    try:
        return ((backend.DATA / F_QUESTS).stat().st_mtime,)
    except OSError:
        return (0,)


class QuestsApi:
    def quests(self):
        return state(self._b)

    def quest_take(self, kind: str, cid: str, on: bool = True):
        def act(q, periods, f):
            if kind not in periods:
                raise ValueError("That isn't a challenge list.")
            p = periods[kind][1]
            if not any(c["id"] == cid for c in p["offers"]):
                raise ValueError("That challenge isn't on offer any more.")
            if on and cid not in p["taken"]:
                p["taken"].append(cid)
                p["taken_at"][cid] = int(time.time())
            elif not on and cid in p["taken"] and cid not in p["done"]:
                p["taken"].remove(cid)
                p["taken_at"].pop(cid, None)

        return state(self._b, act=act)

    def quest_swap(self, kind: str, cid: str):
        def act(q, periods, f):
            if kind not in periods:
                raise ValueError("That isn't a challenge list.")
            key, p = periods[kind][0], periods[kind][1]
            sw = q["swaps"]
            if sw["used"] >= SWAPS:
                raise ValueError("You've used this week's swaps. New ones come on Monday.")
            i = next((i for i, c in enumerate(p["offers"]) if c["id"] == cid), None)
            if i is None or cid in p["done"]:
                raise ValueError("That one can't be swapped.")
            new = _offer(
                self._b, f, kind, key, {c["id"] for c in p["offers"]}, f"s{sw['used'] + 1}:{cid}", 1
            )
            if not new:
                raise ValueError("There's nothing new to swap it for right now.")
            p["offers"][i] = new[0]
            if cid in p["taken"]:
                p["taken"][p["taken"].index(cid)] = new[0]["id"]
                p["taken_at"].pop(cid, None)
                p["taken_at"][new[0]["id"]] = int(time.time())
            sw["used"] += 1

        return state(self._b, act=act)


# Card looks that challenges unlock: (id, kind, name, what counts, how many).
# kind: pattern, style (a frame style on top of its colour), ring, backdrop.
# what: "done" = challenges finished, "clean" = every challenge you took (3+), "streak" = days in a row.
COSMETICS = (
    ("r_seg", "ring", "Segmented", "done", 1),
    ("b_spot", "backdrop", "Spotlight", "done", 3),
    ("p_hex", "pattern", "Hex mesh", "done", 5),
    ("f_double", "style", "Double line", "done", 10),
    ("p_stripes", "pattern", "Diagonal stripes", "done", 15),
    ("r_double", "ring", "Double ring", "done", 20),
    ("f_split", "style", "Two-tone split", "done", 25),
    ("b_grad", "backdrop", "Soft gradient", "done", 30),
    ("p_stars", "pattern", "Star field", "done", 40),
    ("b_pattern", "backdrop", "Pattern", "done", 60),
    ("p_topo", "pattern", "Topo lines", "done", 100),
    ("f_holo", "style", "Holo edge", "done", 150),
    ("f_notch", "style", "Notched corners", "clean", 5),
    ("r_hex", "ring", "Hexagon", "clean", 15),
    ("r_dots", "ring", "Dotted", "streak", 7),
    ("b_art", "backdrop", "Card art, blurred", "streak", 14),
)
HOW = {
    "done": "Finish {n} challenges",
    "clean": "Finish every challenge you took (3 or more) {n} times",
    "streak": "Finish all your daily challenges {n} days in a row",
}


def cosmetics(b) -> list[dict]:
    """Every card look with whether you have it, when you got it and how far you are."""
    t = badge_times(b)
    times = {"done": t["q_done"], "clean": t["q_clean"], "streak": t["q_streak"]}
    out = []
    for cid, kind, name, what, n in COSMETICS:
        ts = times[what]
        out.append(
            {
                "id": cid,
                "kind": kind,
                "name": name,
                "how": HOW[what].replace("{n}", str(n)) if n > 1 else "Finish your first challenge",
                "got": len(ts) >= n,
                "t": ts[n - 1] if len(ts) >= n else 0,
                "have": min(len(ts), n),
                "of": n,
            }
        )
    return out
