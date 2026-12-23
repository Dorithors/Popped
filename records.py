"""Your records: 100% times, unlocks and games, each with a top 10.

Steam only gives your total hours in a game. So Popped saves your hours when you get a 100%:
`user.finish_h` {"<appid>": {t: when, h: hours}}. For games finished before that it uses the time
you filled in yourself, else the most it can have been ("max"): your total hours, or the hours in
Popped's daily playtime log right after you finished.
"""

from __future__ import annotations

import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

import backend
import celebrate
import forecast
import notifier
import sessions
import xp

TOP = 10
WAIT = 3 * 86400  # Hours are only saved this soon after the 100%, later they'd be wrong.
BANDS = (("easy", "Easy"), ("moderate", "Moderate"), ("hard", "Hard"), ("brutal", "Brutal"))
# A day, week or month needs this many unlocks before it's a record on the timeline.
MARK_FROM = {"day": 10, "week": 15, "month": 25}


def _day(t: float) -> date:
    return datetime.fromtimestamp(t).date()


# ---------------- Hours at the 100% ----------------
def capture(b) -> None:
    """Saves your hours for games you just finished, once Steam has counted that session."""
    now = time.time()
    saved = b.user.setdefault("finish_h", {})
    busy, changed = None, False
    for g in b.lib.get("games") or []:
        if not celebrate.is_perfect(g):
            continue
        t = celebrate.done_at(g)
        if not t or now - t > WAIT or (saved.get(str(g["appid"])) or {}).get("t") == t:
            continue
        if (g.get("last_played") or 0) < t or not g.get("playtime_h"):
            continue  # Steam still has your hours from before this session.
        if busy is None:
            busy = set(notifier.running_apps())
        if g["appid"] in busy:
            continue
        after = sum(
            max(0, (s.get("end") or sessions.last_seen(s)) - max(s["start"], t))
            for s in sessions.load()
            if s["appid"] == g["appid"]
        )
        hours = round(g["playtime_h"] - after / 3600, 1)
        if hours > 0:
            saved[str(g["appid"])] = {"t": t, "h": hours}
            changed = True
    if changed:
        b.save_user()


def clean(u: dict) -> None:
    raw = u.get("finish_h")

    def num(v):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and 0 < v < 1e11

    u["finish_h"] = {
        str(int(a)): {"t": int(x["t"]), "h": round(float(x["h"]), 1)}
        for a, x in (raw.items() if isinstance(raw, dict) else [])
        if str(a).isdigit() and isinstance(x, dict) and num(x.get("t")) and num(x.get("h"))
    }


def _hours(b, g: dict, t: int, log: dict) -> tuple[float | None, str]:
    """(hours, where from): "saved", "own" or "max"."""
    key = str(g["appid"])
    own, src = b.time_100(g["appid"])
    if own and src == "own":
        return own, "own"
    got = (b.user.get("finish_h") or {}).get(key)
    if got and got["t"] == t:
        return got["h"], "saved"
    most = g.get("playtime_h") or 0
    if t:  # The first snapshot of a later day has everything you played until then.
        day = _day(t).isoformat()
        later = next((log[d][key] for d in sorted(log) if d > day and key in log[d]), None)
        most = min(most, later) if later else most
    return (round(most, 1), "max") if most else (None, "")


# ---------------- The boards ----------------
def finished(b) -> list[dict]:
    """Every game you have 100% in, oldest first, with its times."""
    ev, _, _, names = xp.story(b)
    log = forecast.playlog()
    times = defaultdict(list)
    for e in ev:
        if e["kind"] == "ach" and e["t"]:
            times[e["appid"]].append(e)
    out = []
    for e in ev:
        if e["kind"] != "perfect":
            continue
        a = e["appid"]
        g = b._games_by_id.get(a)
        if not g:
            continue
        h, src = _hours(b, g, e["t"], log)
        ts = times[a]
        full = len(ts) == e["n"]  # Unlocks without a date make days and waits unknown.
        out.append(
            {
                "appid": a,
                "name": names.get(a, ""),
                "t": e["t"],
                "h": h,
                "src": src,
                "tool": a in notifier.TOOLS,
                "band": (b.user.get("diffs") or {}).get(str(a)) or e["band"],
                "n": e["n"],
                "days": (_day(e["t"]) - _day(ts[0]["t"])).days + 1 if full else 0,
                "gap": (_day(ts[-1]["t"]) - _day(ts[-2]["t"])).days if full and len(ts) > 1 else 0,
                "last": ts[-1]["name"] if full else "",
                "median": b.sh(a).get("median_h") or None,
            }
        )
    return out


def _periods(dated: list[dict]) -> dict[str, dict]:
    """Unlocks per day, week (from Monday) and month: {kind: {first day: unlocks}}."""
    out: dict[str, dict] = {"day": defaultdict(list), "week": defaultdict(list)}
    out["month"] = defaultdict(list)
    for e in dated:
        d = _day(e["t"])
        out["day"][d].append(e)
        out["week"][d - timedelta(days=d.weekday())].append(e)
        out["month"][d.replace(day=1)].append(e)
    return out


def _streaks(dated: list[dict]) -> list[tuple[date, int]]:
    days, runs = sorted({_day(e["t"]) for e in dated}), []
    for d in days:
        if runs and d - runs[-1][-1] == timedelta(days=1):
            runs[-1].append(d)
        else:
            runs.append([d])
    return [(r[0], len(r)) for r in runs if len(r) > 1]


def _stamp(d: date) -> int:
    return int(datetime(d.year, d.month, d.day).timestamp())


def board(b) -> dict:
    ev, _, _, names = xp.story(b)
    done = finished(b)
    dated = [e for e in ev if e["kind"] == "ach" and e["t"]]
    timed = [g for g in done if g["h"] and not g["tool"]]
    # "At most 80 h" can still be your fastest, but it never shows that a game took long.
    sure = [g for g in timed if g["src"] != "max"]

    def line(lid, name, unit, rows, key=None, reverse=False):
        if key:
            rows = sorted(rows, key=key, reverse=reverse)
        return {"id": lid, "name": name, "unit": unit, "top": rows[:TOP], "all": len(rows)}

    def hours(lid, name, rows, reverse):
        return line(lid, name, "h", rows, lambda g: (g["h"], g["n"]), reverse)

    groups = [
        {
            "id": "time",
            "name": "100% times",
            "lines": [
                hours("fast", "Fastest 100%", timed, False),
                hours("slow", "Longest 100%", sure, True),
            ],
        }
    ]
    by_band = []
    for band, name in BANDS:
        rows = [g for g in timed if g["band"] == band]
        by_band.append(hours(f"fast_{band}", f"Fastest {name}", rows, False))
        known = [g for g in rows if g["src"] != "max"]
        if len(known) > 1:
            by_band.append(hours(f"slow_{band}", f"Longest {name}", known, True))
    groups.append({"id": "band", "name": "By difficulty", "lines": by_band})

    if any(g["median"] for g in done):
        both = [g | {"diff": round(g["h"] - g["median"], 1)} for g in timed if g["median"]]
        fast = [g for g in both if g["diff"] < 0]
        slow = [g for g in both if g["diff"] > 0 and g["src"] != "max"]
        groups.append(
            {
                "id": "others",
                "name": "Compared with others",
                "sh": True,
                "lines": [
                    line("ahead", "Faster than most", "diff", fast, lambda g: g["diff"]),
                    line("behind", "Slower than most", "diff", slow, lambda g: -g["diff"]),
                ],
            }
        )

    per = _periods(dated)
    unlocks = []
    for kind in ("day", "week", "month"):
        rows = []
        for d, es in sorted(per[kind].items(), key=lambda x: (-len(x[1]), x[0]))[:TOP]:
            main, _n = Counter(e["appid"] for e in es).most_common(1)[0]
            games = len({e["appid"] for e in es})
            rows.append({"appid": main, "name": names.get(main, ""), "t": _stamp(d)})
            rows[-1] |= {"v": len(es), "games": games}
        unlocks.append(line(kind, f"Most unlocks in a {kind}", "n", rows))
        unlocks[-1]["all"] = len(per[kind])
    runs = sorted(_streaks(dated), key=lambda r: (-r[1], r[0]))
    rows = [
        {"t": _stamp(d), "end": _stamp(d + timedelta(days=n - 1)), "v": n} for d, n in runs[:TOP]
    ]
    unlocks.append(line("streak", "Longest streak", "streak", rows))
    unlocks[-1]["all"] = len(runs)
    rare = sorted((e for e in dated if e["pct"] is not None), key=lambda e: (e["pct"], e["t"]))
    rows = [
        {k: e[k] for k in ("appid", "api", "name", "icon", "pct", "t")}
        | {"game": names.get(e["appid"], "")}
        for e in rare[:TOP]
    ]
    unlocks.append(line("rare", "Rarest unlock", "pct", rows))
    unlocks[-1]["all"] = len(rare)
    groups.append({"id": "unlocks", "name": "Unlocks", "lines": unlocks})

    waits = [g for g in done if g["days"] > 1]
    gaps = [g for g in done if g["gap"] > 0]
    games = [
        line("big", "Biggest 100%", "ach", done, lambda g: (-g["n"], g["t"])),
        line("wait", "Longest road to 100%", "days", waits, lambda g: -g["days"]),
        line("last", "Longest wait for the last one", "gap", gaps, lambda g: -g["gap"]),
    ]
    groups.append({"id": "games", "name": "Games", "lines": games})
    return {
        "groups": groups,
        "done": len(done),
        "unsure": [
            {k: g[k] for k in ("appid", "name", "h", "t")}
            for g in reversed(timed)
            if g["src"] == "max"
        ],
    }


def marks(b) -> list[dict]:
    """When you broke a record, oldest first, for the timeline. The first of its kind isn't one."""
    ev, _, _, _ = xp.story(b)
    dated = [e for e in ev if e["kind"] == "ach" and e["t"]]
    out: list[dict] = []

    def add(t, what, **more):
        out.append({"kind": "record", "t": t, "what": what} | more)

    for kind, days in _periods(dated).items():
        best = 0
        for d in sorted(days):
            es = days[d]
            if len(es) > best:
                if best and len(es) >= MARK_FROM[kind]:
                    add(es[-1]["t"], kind, v=len(es))
                best = len(es)
    low = None
    for e in dated:
        if e["pct"] is not None and (low is None or e["pct"] < low):
            if low is not None and e["pct"] < 5:
                add(e["t"], "rare", v=e["pct"], appid=e["appid"], api=e["api"], name=e["name"])
            low = e["pct"]
    best_of: dict[str, float] = {}
    for g in finished(b):
        if not g["t"]:
            continue
        what = [("big", g["n"], 1), ("wait", g["days"], 1)]
        if g["h"] and not g["tool"]:
            what += [("fast", g["h"], -1), ("slow", g["h"], 1)]
            what += [("fast_" + g["band"], g["h"], -1), ("slow_" + g["band"], g["h"], 1)]
        for k, v, way in what:
            if not v:
                continue
            old = best_of.get(k)
            if old is None or v * way > old * way:
                # "At most 4 h" is the time to beat for later games, but no record itself.
                unsure = g["src"] == "max" and k.startswith(("fast", "slow"))
                if old is not None and not unsure:
                    add(g["t"], k, v=v, appid=g["appid"], name=g["name"])
                best_of[k] = v
    return sorted(out, key=lambda m: m["t"])


class RecordsApi:
    _b: backend.Backend

    def records(self):
        return board(self._b)
