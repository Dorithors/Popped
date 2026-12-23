"""Popped XP and levels, from your whole achievement history.

An unlock is worth more the rarer it is among players who started the game (backend.started_pct),
times the game's difficulty. Finishing a set or a whole game adds a bonus. Each level needs a bit
more XP than the one before. Nothing is stored: it's worked out from the library when asked.
"""

from __future__ import annotations

import math
import time
from datetime import datetime

import backend
import badges
import quests

MULT = {"easy": 1.0, "moderate": 1.2, "hard": 1.5, "brutal": 2.0, "unknown": 1.0}
NO_PCT = 10  # An achievement Steam has no % for.
SET_BONUS = 60
LEVEL_FIRST, LEVEL_STEP = 100, 40  # Level 1 to 2 costs 100 XP, each next level 40 more.
TIERS = (
    (50, "Common (50%+)"),
    (20, "Uncommon (20-50%)"),
    (5, "Rare (5-20%)"),
    (1, "Very rare (1-5%)"),
    (0, "Ultra rare (under 1%)"),
)
# Titles you can show on your card: one every 10 levels, and some for feats.
LEVEL_TITLES = (
    (1, "Newcomer"),
    (10, "Hunter"),
    (20, "Tracker"),
    (30, "Collector"),
    (40, "Veteran"),
    (50, "Expert"),
    (60, "Master"),
    (70, "Elite"),
    (80, "Legend"),
    (100, "Mythic"),
)
# (id, title, how, kind, count): kind is what's counted, oldest first, until count is reached.
FEATS = (
    ("achiever", "Achiever", "Unlock 1,000 achievements", "ach", 1000),
    ("relentless", "Relentless", "Unlock 5,000 achievements", "ach", 5000),
    ("rare", "Rare hunter", "Unlock 50 achievements under 5%", "rare", 50),
    ("ultra", "Ultra hunter", "Unlock 10 achievements under 1%", "ultra", 10),
    ("perfectionist", "Perfectionist", "Get 100% in 10 games", "perfect", 10),
    ("completionist", "Completionist", "Get 100% in 50 games", "perfect", 50),
    ("brave", "Brave", "Get 100% in a Brutal game", "brutal", 1),
    ("patient", "Patient hunter", "Get 100% in 3 Brutal games", "brutal", 3),
    ("sets", "Set collector", "Finish 10 achievement sets", "set", 10),
    ("explorer", "Explorer", "Unlock something in 100 games", "game", 100),
    ("owl", "Night owl", "Unlock 50 achievements between midnight and 5 am", "night", 50),
    (
        "sprinter",
        "Sprinter",
        "Get 100% in a game with 10+ achievements within a day of your first unlock",
        "sprint",
        1,
    ),
)
FRAMES = (
    (1, "bronze", "Bronze"),
    (20, "silver", "Silver"),
    (40, "gold", "Gold"),
    (60, "platinum", "Platinum"),
    (80, "amethyst", "Amethyst"),
    (100, "ruby", "Ruby"),
    (120, "diamond", "Diamond"),
)
RARE_KEEP = 400  # Rarest unlocks you can pick for your shelf.
_memo: dict = {}


def base_xp(started) -> int:
    """5 XP for one everyone who played has, up to about 200 for 0.1%."""
    if started is None:
        return NO_PCT
    return round(5 + 20 * math.log2(100 / max(0.1, min(100.0, started))))


def game_band(b, g: dict) -> str:
    """The whole game's difficulty (not what's left), so a finished game keeps its worth."""
    every = [a["pct"] for a in g["achievements"]]
    return b.difficulty(backend.hunt_pct(every, every), False)


def perfect_bonus(total: int, mult: float) -> int:
    return round(min(1000, 100 + 10 * total) * mult)


def need(level: int) -> int:
    """XP from this level to the next."""
    return LEVEL_FIRST + LEVEL_STEP * (level - 1)


def level_of(xp: int) -> tuple[int, int, int]:
    """(level, XP into it, XP it needs)."""
    level = 1
    while xp >= need(level):
        xp -= need(level)
        level += 1
    return level, xp, need(level)


def events(b) -> list[dict]:
    """Every XP you earned: unlocks, finished sets and 100%s, oldest first (unknown dates first)."""
    out = []
    for g in (b.lib or {}).get("games") or []:
        achs = g.get("achievements") or []
        if not achs:
            continue
        band = game_band(b, g)
        mult = MULT.get(band, 1.0)
        every = [a["pct"] for a in achs]
        got = [a for a in achs if a.get("achieved")]
        for a in got:
            xp = round(base_xp(backend.started_pct(a["pct"], every)) * mult)
            out.append(
                {
                    "t": a.get("t") or 0,
                    "xp": xp,
                    "kind": "ach",
                    "appid": g["appid"],
                    "api": a["api"],
                    "name": a.get("name") or a["api"],
                    "pct": a["pct"],
                    "icon": a.get("icon", ""),
                }
            )
        times = {a["api"]: a.get("t") or 0 for a in got}
        c = (b.sets or {}).get(str(g["appid"])) or {}
        groups, of = c.get("groups") or [], c.get("of") or {}
        if len(groups) > 1:
            for gr in groups:
                apis = [a for a, gid in of.items() if gid == gr["id"]]
                if apis and all(a in times for a in apis):
                    out.append(
                        {
                            "t": max(times[a] for a in apis),
                            "xp": round(SET_BONUS * mult),
                            "kind": "set",
                            "appid": g["appid"],
                            "name": gr.get("name") or "Base game",
                        }
                    )
        if got and len(got) == g.get("total_ach", len(achs)):
            dated = [t for t in times.values() if t]
            out.append(
                {
                    "t": max(times.values()),
                    "xp": perfect_bonus(len(achs), mult),
                    "kind": "perfect",
                    "appid": g["appid"],
                    "name": g["name"],
                    "band": band,
                    "n": len(achs),
                    "first": min(dated) if dated else 0,
                }
            )
    out.sort(key=lambda e: e["t"])
    return out


def _key(b):
    lib = b.lib or {}
    return (
        id(lib),
        lib.get("fetched_at"),
        len(lib.get("games") or []),
        # Unlocks are marked right away, before the next refresh.
        sum(
            1
            for g in lib.get("games") or []
            for a in g.get("achievements") or []
            if a.get("achieved")
        ),
        str(b.settings.get("diff")),
        len(b.sets or {}),
        badges.key(b),
        quests.key(),
    )


def _counts(e: dict, firsts: set) -> list[str]:
    """What one XP event adds to the feat counters."""
    k = e["kind"]
    if k in ("badge", "quest"):
        return []
    if k == "set":
        return ["set"]
    if k == "perfect":
        out = ["perfect"] + (["brutal"] if e.get("band") == "brutal" else [])
        if e.get("n", 0) >= 10 and e.get("first") and e["t"] - e["first"] <= 86400:
            out.append("sprint")
        return out
    out = ["ach"]
    pct = e.get("pct")
    if pct is not None and pct < 5:
        out.append("rare")
    if pct is not None and pct < 1:
        out.append("ultra")
    if e["t"] and datetime.fromtimestamp(e["t"]).hour < 5:
        out.append("night")
    if e["appid"] not in firsts:
        firsts.add(e["appid"])
        out.append("game")
    return out


def _hide(x: dict) -> dict:
    """A secret badge you don't have yet shows nothing about itself."""
    if not x["secret"] or x["step"]:
        return x
    return x | {
        "name": "Secret badge",
        "how": "Keep hunting to find it.",
        "icon": "lock",
        "title": "",
        "steps": [0, 0, 0],
        "have": 0,
    }


def frame_of(level: int) -> str:
    return [f for lo, f, _ in FRAMES if level >= lo][-1]


def profile(b) -> dict:
    """Level, XP and where it came from."""
    key = _key(b)
    if _memo.get("key") == key:
        return _memo["out"]
    ev = events(b)
    ev += quests.xp_events(b, ev)
    ev.sort(key=lambda e: e["t"])
    bd = badges.work_out(b, ev)
    for x in bd:  # Each badge step gives a bit of XP too.
        for i, t in enumerate(x["times"]):
            ev.append(
                {
                    "t": t,
                    "xp": badges.STEP_XP[i],
                    "kind": "badge",
                    "appid": 0,
                    "name": x["name"],
                    "id": x["id"],
                    "step": i,
                }
            )
    ev.sort(key=lambda e: e["t"])
    names = {g["appid"]: g["name"] for g in (b.lib or {}).get("games") or []}
    total, level, reached, nxt = 0, 1, [], need(1)
    count: dict[str, int] = {}
    firsts: set = set()
    feats_at: dict[str, int] = {}
    miles = []
    for e in ev:
        total += e["xp"]
        while total >= nxt:  # Crossed into the next level.
            level += 1
            nxt += need(level)
            reached.append({"level": level, "t": e["t"]})
            if e["t"]:
                miles.append(
                    {
                        "kind": "level",
                        "t": e["t"],
                        "level": level,
                        "frame": next((f for lo, f, _ in FRAMES if lo == level), ""),
                    }
                )
        for c in _counts(e, firsts):
            count[c] = count.get(c, 0) + 1
            for fid, title, _how, kind, n in FEATS:
                if kind == c and count[c] == n and fid not in feats_at:
                    feats_at[fid] = e["t"]
                    if e["t"]:
                        miles.append({"kind": "title", "t": e["t"], "title": title})
        if e["t"] and e["kind"] == "badge":
            miles.append(
                {"kind": "badge", "t": e["t"], "id": e["id"], "name": e["name"], "step": e["step"]}
            )
        elif e["t"] and e["kind"] == "perfect":
            miles.append(
                {
                    "kind": "perfect",
                    "t": e["t"],
                    "appid": e["appid"],
                    "name": e["name"],
                    "nth": count["perfect"],
                }
            )
        elif e["t"] and e["kind"] == "ach" and e["pct"] is not None and e["pct"] < 1:
            miles.append(
                {
                    "kind": "ultra",
                    "t": e["t"],
                    "appid": e["appid"],
                    "api": e["api"],
                    "name": e["name"],
                    "pct": e["pct"],
                    "icon": e["icon"],
                }
            )
    lvl, into, needed = level_of(total)
    by_kind = {
        k: sum(e["xp"] for e in ev if e["kind"] == k)
        for k in ("ach", "set", "perfect", "badge", "quest")
    }
    tiers = [{"label": label, "lo": lo, "n": 0, "xp": 0} for lo, label in TIERS]
    for e in ev:
        if e["kind"] == "ach":
            t = next(t for t in tiers if (e["pct"] if e["pct"] is not None else 100) >= t["lo"])
            t["n"] += 1
            t["xp"] += e["xp"]
    per_game: dict[int, int] = {}
    for e in ev:
        if e["appid"]:
            per_game[e["appid"]] = per_game.get(e["appid"], 0) + e["xp"]
    top = sorted(per_game.items(), key=lambda x: -x[1])[:10]
    now = datetime.now()
    months = []
    for i in range(11, -1, -1):
        y, m = now.year, now.month - i
        while m <= 0:
            y, m = y - 1, m + 12
        start = datetime(y, m, 1).timestamp()
        end = datetime(y + (m == 12), m % 12 + 1, 1).timestamp()
        months.append({"y": y, "m": m, "xp": sum(e["xp"] for e in ev if start <= e["t"] < end)})
    for m in miles:
        if "appid" in m:
            m["game"] = names.get(m["appid"], "")
    lvl_titles = [
        {
            "id": f"l{lo}",
            "name": name,
            "how": f"Reach level {lo}",
            "got": lvl >= lo,
            "t": next((r["t"] for r in reached if r["level"] == lo), 0),
        }
        for lo, name in LEVEL_TITLES
    ]
    feat_titles = [
        {
            "id": fid,
            "name": title,
            "how": how,
            "got": fid in feats_at,
            "t": feats_at.get(fid, 0),
            "have": min(count.get(kind, 0), n),
            "of": n,
        }
        for fid, title, how, kind, n in FEATS
    ]
    looks = [
        {"kind": "look", "t": c["t"], "name": c["name"], "look": c["kind"]}
        for c in quests.cosmetics(b)
        if c["got"] and c["t"]
    ]
    badge_titles = [
        {
            "id": "b_" + x["id"],
            "name": x["title"],
            "how": f"Gold in the {x['name']} badge",
            "got": x["step"] == 3,
            "t": x["times"][2] if x["step"] == 3 else 0,
        }
        for x in bd
        if x["step"] or not x["secret"]
    ]
    achs = [e for e in ev if e["kind"] == "ach"]
    rare = sorted((e for e in achs if e["pct"] is not None), key=lambda e: e["pct"])[:RARE_KEEP]
    rare = [
        {k: e[k] for k in ("appid", "api", "name", "pct", "icon", "t")}
        | {"game": names.get(e["appid"], "")}
        for e in rare
    ]
    out = {
        "xp": total,
        "titles": lvl_titles + feat_titles + badge_titles,
        "badges": [_hide(x) for x in bd],
        "badge_groups": [{"id": g, "name": n} for g, n in badges.GROUPS],
        "step_xp": badges.STEP_XP,
        "cosmetics": quests.cosmetics(b),
        "frames": [{"id": f, "name": n, "level": lo, "got": lvl >= lo} for lo, f, n in FRAMES],
        "frame": frame_of(lvl),
        "numbers": {
            "ach": count.get("ach", 0),
            "perfect": count.get("perfect", 0),
            "ultra": count.get("ultra", 0),
            "rare": count.get("rare", 0),
            "sets": count.get("set", 0),
            "games": count.get("game", 0),
            "titles": sum(1 for t in lvl_titles + feat_titles + badge_titles if t["got"]),
            "badges": sum(1 for x in bd if x["step"]),
            "xp": total,
        },
        "rare": rare,
        "milestones": sorted(miles + looks, key=lambda m: -m["t"])[:400],
        "level": lvl,
        "into": into,
        "need": needed,
        "by_kind": by_kind,
        "tiers": tiers,
        "months": months,
        "top": [{"appid": a, "name": names.get(a, ""), "xp": x} for a, x in top],
        "recent": [
            {k: e.get(k) for k in ("t", "xp", "kind", "appid", "api", "name", "pct", "icon")}
            | {"game": names.get(e["appid"], "")}
            for e in ev[::-1]
            if e["t"]
        ][:20],
        "reached": reached[::-1][:200],
        "rules": {"first": LEVEL_FIRST, "step": LEVEL_STEP, "mult": MULT, "set": SET_BONUS},
        "at": int(time.time()),
    }
    _memo.update(key=key, out=out, story=(ev, miles + looks, reached, names))
    return out


def story(b) -> tuple[list, list, list, dict]:
    """Every event, every milestone and level (oldest first), and the game names, for the timeline."""
    profile(b)
    return _memo["story"]


def of_achievement(b, g: dict, a: dict) -> int:
    """What one achievement is worth (also before you have it)."""
    every = [x["pct"] for x in g["achievements"]]
    return round(base_xp(backend.started_pct(a["pct"], every)) * MULT.get(game_band(b, g), 1.0))


class XpApi:
    def popped_profile(self):
        return profile(self._b)
