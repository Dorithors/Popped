"""Goals: unlocks, 100%s, rare unlocks, hours played, new games started, your Next list, or one game by a date.

Goals with a period (week, month, year) start over each period. For hours and new games Popped keeps
a snapshot of every game's playtime at the start of a period in goals.json, and when a period ends it
keeps the result of each goal there too, for the history on Stats.
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta

import backend
import forecast

F_GOALS = "goals.json"
KINDS = ("achievements", "perfect", "rare", "hours", "new", "next", "game")
PERIODS = ("week", "month", "year")
RESULTS = 200  # Results kept.


def bounds(per: str, now: datetime) -> tuple[datetime, datetime, str]:
    """Start, end and name of the period `now` is in."""
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if per == "week":
        start = day - timedelta(days=day.weekday())
        return start, start + timedelta(days=7), f"week:{start.date().isoformat()}"
    if per == "year":
        start = day.replace(month=1, day=1)
        return start, start.replace(year=start.year + 1), f"year:{start.year}"
    start = day.replace(day=1)
    end = (
        start.replace(year=start.year + 1, month=1)
        if start.month == 12
        else start.replace(month=start.month + 1)
    )
    return start, end, f"month:{start.strftime('%Y-%m')}"


def period_name(key: str) -> str:
    kind, when = key.split(":", 1)
    if kind == "week":
        return "Week of " + datetime.fromisoformat(when).strftime("%b %d").replace(" 0", " ")
    if kind == "month":
        return datetime.strptime(when, "%Y-%m").strftime("%B %Y")
    return when


def _load() -> dict:
    log = backend.load_json(backend.DATA / F_GOALS, {})
    log = log if isinstance(log, dict) else {}
    log["base"] = log.get("base") if isinstance(log.get("base"), dict) else {}
    log["results"] = log.get("results") if isinstance(log.get("results"), list) else []
    return log


def _playtimes(b) -> dict[str, float]:
    return {str(o["appid"]): float(o.get("playtime_h") or 0) for o in b.lib.get("owned") or []}


def _base_for(b, start: datetime) -> dict:
    """Playtime at the start of a period: today's, but from the daily playtime log where it has the day
    before the start (games played in the period so far don't count otherwise)."""
    now = _playtimes(b)
    log = forecast.playlog()
    before = [d for d in sorted(log) if d < start.date().isoformat()]
    exact = bool(before) and (start.date() - datetime.fromisoformat(before[-1]).date()).days <= 3
    if exact:
        then = log[before[-1]]
        cutoff = start.timestamp()
        unlocked_before = {
            g["appid"]
            for g in b.lib.get("games") or []
            if any(a["achieved"] and 0 < (a.get("t") or 0) < cutoff for a in g["achievements"])
        }
        for o in b.lib.get("owned") or []:
            a = str(o["appid"])
            if (o.get("last_played") or 0) < cutoff:
                continue  # Not played this period: today's playtime is the same.
            if a in then:
                now[a] = float(then[a])
            elif o["appid"] not in unlocked_before:
                now[a] = (
                    0.0  # Not in the log (not played in 90 days) and no unlocks before: a new game.
                )
    return {
        "at": int(time.time()),
        "exact": exact or start.timestamp() > time.time() - 6 * 3600,
        "pt": now,
    }


def tick(b) -> dict:
    """Makes the snapshot for each period that started, and keeps last period's results. Returns the log."""
    log = _load()
    now = datetime.now()
    changed = False
    goals = [g for g in b.user.get("goals") or [] if g.get("type") != "game"]
    for per in PERIODS:
        start, _, key = bounds(per, now)
        if key in log["base"]:
            continue
        old = sorted(k for k in log["base"] if k.startswith(per + ":"))
        if old:  # The period before this one ended: keep how each goal went.
            prev = old[-1]
            p_start = (
                datetime.fromisoformat(prev.split(":", 1)[1])
                if per == "week"
                else (
                    datetime.strptime(prev.split(":", 1)[1], "%Y-%m")
                    if per == "month"
                    else datetime(int(prev.split(":", 1)[1]), 1, 1)
                )
            )
            for g in goals:
                if g.get("period", "month") != per or (g.get("made") or 0) > start.timestamp():
                    continue
                item = measure(b, g, p_start, start, log["base"][prev], _playtimes(b))
                done = (
                    item["current"] <= item["target"]
                    if g.get("most")
                    else item["current"] >= item["target"]
                )
                log["results"].append(
                    {
                        "gid": g["id"],
                        "key": prev,
                        "label": item["label"],
                        "current": item["current"],
                        "target": item["target"],
                        "met": done,
                    }
                )
        log["base"][key] = _base_for(b, start)
        for k in old[:-1]:  # Keep the one before, in case of a late look.
            del log["base"][k]
        changed = True
    if changed:
        log["results"] = log["results"][-RESULTS:]
        backend.save_json(backend.DATA / F_GOALS, log)
    return log


def _s(n, word: str) -> str:
    return f"{n:g} {word}{'' if n == 1 else 's'}"


def measure(
    b, g: dict, start: datetime, end: datetime, base: dict | None, pt_now: dict, sums=None
) -> dict:
    """{label, current, target} for a goal over a period."""
    ts, te = start.timestamp(), end.timestamp()
    per = g.get("period", "month")
    target = int(g.get("target") or 1)
    kind = g["type"]
    games = b.lib.get("games") or []
    if kind in ("achievements", "rare"):
        below = float(g.get("below") or 10)
        cur = sum(
            1
            for x in games
            for a in x["achievements"]
            if a["achieved"]
            and ts <= (a.get("t") or 0) < te
            and (kind == "achievements" or (a.get("pct") is not None and a["pct"] < below))
        )
        label = (
            f"Unlock {_s(target, 'achievement')} this {per}"
            if kind == "achievements"
            else f"Unlock {_s(target, 'achievement')} rarer than {below:g}% this {per}"
        )
    elif kind in ("perfect", "next"):
        sums = sums if sums is not None else b.all_summaries()
        ok = (
            (lambda s: True)
            if kind == "perfect"
            else (lambda s: s.get("status") in ("next", "tracking"))
        )
        cur = sum(
            1 for s in sums if s["done"] and ts <= (s.get("completed_at") or 0) < te and ok(s)
        )
        label = (
            f"Finish {_s(target, 'game')} to 100% this {per}"
            if kind == "perfect"
            else f"Finish {_s(target, 'game')} from your Next list this {per}"
        )
    elif kind == "hours":
        then = (base or {}).get("pt") or {}
        if g.get("appid"):
            a = str(int(g["appid"]))
            cur = max(0.0, pt_now.get(a, 0) - then.get(a, pt_now.get(a, 0)))
            name = b.real_name(int(g["appid"])) or "a game"
            what = f"{name} "
        else:
            cur = sum(max(0.0, h - then.get(a, h)) for a, h in pt_now.items())
            what = ""
        cur = round(cur, 1)
        label = (
            f"Play {what}at most {_s(target, 'hour')} this {per}"
            if g.get("most")
            else f"Play {what}{_s(target, 'hour')} this {per}"
        )
    elif kind == "new":
        then = (base or {}).get("pt") or {}
        cur = sum(1 for a, h in pt_now.items() if h > 0 and then.get(a, 0) == 0)
        label = f"Start {_s(target, 'game')} you've never played this {per}"
    else:
        raise ValueError(kind)
    return {"label": label, "current": cur, "target": target}


def item(b, g: dict, log: dict, now: datetime, by_id: dict, pt: dict) -> dict:
    """A goal with its progress, days left and whether you're on pace."""
    out = {**g}
    if g["type"] == "game":
        s = by_id.get(int(g["appid"]))
        out.update(
            current=s["unlocked"] if s else 0,
            target=s["total_ach"] if s else 1,
            appid=int(g["appid"]),
            label=f"100% {s['name'] if s else 'a game'}"
            + (f" by {g['deadline']}" if g.get("deadline") else ""),
        )
        if g.get("deadline"):
            try:
                end = datetime.fromisoformat(g["deadline"]) + timedelta(days=1)
                out["days_left"] = max(0, (end - now).days)
            except ValueError:
                pass
    else:
        per = g.get("period", "month")
        start, end, key = bounds(per, now)
        base = log["base"].get(key)
        out.update(measure(b, g, start, end, base, pt, list(by_id.values())))
        out["days_left"] = max(0, (end - now).days)
        if g["type"] in ("hours", "new") and base and not base.get("exact"):
            out["since"] = base["at"]  # Counted from when Popped first looked this period.
        # Pace from when counting began: the period's start, or when Popped first looked.
        begun = datetime.fromtimestamp(out["since"]) if out.get("since") else start
        share = max(0.0, min(1.0, (now - begun) / max(end - begun, timedelta(seconds=1))))
        expect = out["target"] * share
        if g.get("most"):
            out["pace"] = "over" if out["current"] > out["target"] else "ok"
        else:
            out["pace"] = (
                "done"
                if out["current"] >= out["target"]
                else ""
                if now - begun < timedelta(days=1)  # Too soon to say.
                else "ahead"
                if out["current"] >= expect
                else "behind"
            )
        # How many periods in a row you met it, from the history.
        streak = 0
        for r in reversed(log["results"]):
            if r["gid"] != g["id"]:
                continue
            if not r["met"]:
                break
            streak += 1
        out["streak"] = streak
    out["pct"] = min(100, round(100 * out["current"] / max(1, out["target"])))
    if g["type"] == "game" and out["current"] >= out["target"]:
        out["pace"] = "done"
    return out


def progress(b, summaries: list[dict]) -> list[dict]:
    log = tick(b)
    now = datetime.now()
    by_id = {s["appid"]: s for s in summaries}
    pt = _playtimes(b)
    out = []
    for g in b.user.get("goals") or []:
        try:
            out.append(item(b, g, log, now, by_id, pt))
        except (KeyError, TypeError, ValueError, AttributeError):  # A damaged goal: skip it.
            continue
    return out


def history(b) -> list[dict]:
    """Past results, newest first, with the period's name."""
    live = {g["id"] for g in b.user.get("goals") or []}
    out = []
    for r in reversed(_load()["results"]):
        try:
            out.append({**r, "period": period_name(r["key"]), "gone": r["gid"] not in live})
        except (KeyError, ValueError, AttributeError):
            continue
    return out[:60]


def clean_goal(goal) -> dict | None:
    """A goal from the page, checked."""
    if not isinstance(goal, dict) or goal.get("type") not in KINDS:
        return None
    out = {"type": goal["type"]}
    try:
        if goal["type"] == "game":
            out["appid"] = int(goal["appid"])
            d = str(goal.get("deadline") or "")
            if d:
                datetime.fromisoformat(d)
                out["deadline"] = d[:10]
            return out
        out["target"] = max(1, min(100000, int(goal.get("target") or 1)))
        out["period"] = goal.get("period") if goal.get("period") in PERIODS else "month"
        if goal["type"] == "rare":
            out["below"] = max(0.1, min(100.0, float(goal.get("below") or 10)))
        if goal["type"] == "hours":
            if goal.get("appid"):
                out["appid"] = int(goal["appid"])
            if goal.get("most"):
                out["most"] = True
    except (KeyError, TypeError, ValueError):
        return None
    return out
