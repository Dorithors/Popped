"""100% forecast, deadlines and the calendar's game events.

Forecast: when you'll finish each game (and your whole started backlog) at the pace you actually play.
  Pace per game = hours per week over the last ~4 weeks, from daily playtime snapshots
  (data/playtime_log.json, written after each refresh). Until there are 10+ days of snapshots, Steam's own
  "played in the last 2 weeks" is used. Time left = Popped's usual estimate (your own 100% time, else Steam
  Hunters' median, x your personal pace, minus progress). Games without a time use your recent unlocks instead.
Deadlines: user.deadlines, your own dates for a game or one achievement, with a reminder (alerts.py).
Events: Steam's public event calendar for your games (store.steampowered.com/events, no key); only
  "in-game event" entries with an end date (Warframe operations, seasonal events, ...).
"""
from __future__ import annotations

import time
from datetime import date, datetime, timedelta

import backend

F_PLAYLOG = backend.DATA / "playtime_log.json"
KEEP_DAYS = 120
WINDOW_DAYS = 28
EVENT_TYPE_INGAME = 35   # Steam event type "In-game event"


# --------------------------------------------------------------------------- #
# playtime snapshots
# --------------------------------------------------------------------------- #
def record(b) -> None:
    """Today's playtime per recently played game (one snapshot per day, newest wins)."""
    log = backend.load_json(F_PLAYLOG, {"days": {}})
    days = log.setdefault("days", {})
    cutoff = time.time() - 90 * 86400
    snap = {str(g["appid"]): g["playtime_h"] for g in b.lib.get("owned", []) if (g.get("last_played") or 0) >= cutoff}
    if not snap:
        return
    days[date.today().isoformat()] = snap
    oldest = (date.today() - timedelta(days=KEEP_DAYS)).isoformat()
    log["days"] = {d: v for d, v in sorted(days.items()) if d >= oldest}
    backend.save_json(F_PLAYLOG, log)


def _rates(b) -> tuple[dict, str]:
    """{appid: hours per week} and what they're based on."""
    log = backend.load_json(F_PLAYLOG, {"days": {}}).get("days", {})
    today = date.today()
    now = {g["appid"]: g["playtime_h"] for g in b.lib.get("owned", [])}
    old_days = [d for d in sorted(log) if (today - date.fromisoformat(d)).days >= 10]
    if old_days:
        # the snapshot closest to WINDOW_DAYS ago (but at least 10 days back)
        base_day = min(old_days, key=lambda d: abs((today - date.fromisoformat(d)).days - WINDOW_DAYS))
        span_w = (today - date.fromisoformat(base_day)).days / 7
        base = log[base_day]
        rates = {}
        later = [log[d] for d in sorted(log) if d > base_day]
        for appid, h in now.items():
            old = base.get(str(appid))
            if old is None:
                # not in the old snapshot (unplayed for 90 days before it): count from its first later snapshot
                old = next((snap[str(appid)] for snap in later if str(appid) in snap), h)
            if h > old:
                rates[appid] = round((h - old) / span_w, 2)
        return rates, f"the last {round(span_w * 7)} days"
    rates = {g["appid"]: round(g.get("pt2w", 0) / 2, 2) for g in b.lib.get("owned", []) if g.get("pt2w")}
    if rates or any("pt2w" in g for g in b.lib.get("owned", [])):
        return rates, "Steam's last 2 weeks"
    # library from before Popped kept Steam's 2-week numbers: Popped's own play session log
    import sessions
    since = time.time() - WINDOW_DAYS * 86400
    mins: dict[int, float] = {}
    for s in sessions._finished():
        if s["end"] > since:
            mins[s["appid"]] = mins.get(s["appid"], 0) + (s["end"] - max(s["start"], since)) / 60
    return {a: round(m / 60 / (WINDOW_DAYS / 7), 2) for a, m in mins.items() if m >= 1}, "Popped's play sessions"


# --------------------------------------------------------------------------- #
# forecast
# --------------------------------------------------------------------------- #
def _unlock_rate(g: dict) -> float:
    """Achievements per week in this game over the last 4 weeks."""
    since = time.time() - WINDOW_DAYS * 86400
    return sum(1 for a in g.get("achievements", []) if a.get("achieved") and (a.get("t") or 0) >= since) / (WINDOW_DAYS / 7)


def game(b, s: dict, rates: dict | None = None, basis: str = "", overall: float | None = None) -> dict | None:
    """Forecast for one game summary. None when it's done."""
    if s.get("done"):
        return None
    if rates is None:
        rates, basis = _rates(b)
    if overall is None:
        overall = sum(rates.values())
    rate = rates.get(s["appid"], 0.0)
    est = s.get("est_left_h")
    out = {"appid": s["appid"], "rate_h": rate, "basis": basis, "est_left_h": est, "date": None, "weeks": None,
           "how": "", "focus_date": None}
    now = time.time()
    if est is not None:
        if rate >= 0.1:
            w = est / rate
            out.update(weeks=round(w, 1), date=now + w * 7 * 86400, how="hours")
        if overall >= 0.1:   # if this were the only game you played
            out["focus_date"] = now + est / overall * 7 * 86400
        return out
    g = b._games_by_id.get(s["appid"]) or {}
    ur = _unlock_rate(g)
    if ur > 0:
        w = s["left"] / ur
        out.update(weeks=round(w, 1), date=now + w * 7 * 86400, how="unlocks", unlocks_w=round(ur, 1))
    return out


def overview(b) -> dict:
    """Every started, unfinished, visible game with a forecast, plus the whole backlog."""
    rates, basis = _rates(b)
    overall = round(sum(rates.values()), 1)
    pace = b.pace_factor()["factor"]
    games, total_h, unknown = [], 0.0, 0
    for g in b.lib.get("games", []):
        s = b.summary(g, pace)
        if s["done"] or not s["unlocked"] or not b.visible(s):
            continue
        f = game(b, s, rates, basis, overall)
        if s["est_left_h"] is None:
            unknown += 1
        else:
            total_h += s["est_left_h"]
        games.append({**f, "name": s["name"], "icon": s["icon"], "pct": s["pct"], "unlocked": s["unlocked"],
                      "total_ach": s["total_ach"], "tracked": s["tracked"], "last_played": s["last_played"]})
    games.sort(key=lambda x: (x["date"] is None, x["date"] or 0, -(x["last_played"] or 0)))
    backlog_date = time.time() + total_h / overall * 7 * 86400 if overall >= 0.1 and total_h else None
    return {"games": games, "weekly_h": overall, "basis": basis, "backlog": {"hours": round(total_h, 1), "games": len(games),
            "unknown": unknown, "date": backlog_date}, "rates": {str(k): v for k, v in rates.items() if v}}


# --------------------------------------------------------------------------- #
# deadlines
# --------------------------------------------------------------------------- #
def clean_deadline(d: dict) -> dict:
    d = dict(d or {})
    try:
        day = date.fromisoformat(str(d.get("date", ""))[:10]).isoformat()
    except ValueError:
        raise ValueError("Pick a date.")
    out = {"id": str(d.get("id") or f"d{int(time.time() * 1000)}"), "date": day,
           "appid": int(d["appid"]) if str(d.get("appid") or "").isdigit() else None,
           "api": str(d.get("api") or "")[:200] or None, "title": str(d.get("title") or "").strip()[:120],
           "note": str(d.get("note") or "").strip()[:500], "remind": max(0, min(30, int(d.get("remind") if d.get("remind") is not None else 1))),
           "done": bool(d.get("done"))}
    if not out["title"] and not out["appid"]:
        raise ValueError("Give it a name or pick a game.")
    return out


def deadlines(b) -> list[dict]:
    """Your deadlines with game/achievement names and whether the goal is already met."""
    out = []
    for d in b.user.get("deadlines", []):
        g = b._games_by_id.get(d.get("appid") or 0) or {}
        a = next((x for x in g.get("achievements", []) if x["api"] == d.get("api")), None) if d.get("api") else None
        met = bool(a["achieved"]) if a else (bool(g) and not d.get("api") and all(x["achieved"] for x in g.get("achievements", [])))
        out.append({**d, "game": g.get("name") or (b.store.get(str(d.get("appid"))) or {}).get("name", "") if d.get("appid") else "",
                    "ach": a["name"] if a else "", "ach_icon": (a.get("icon") if a and a["achieved"] else (a or {}).get("icongray") or (a or {}).get("icon", "")) if a else "",
                    "met": met, "icon": g.get("icon", "")})
    return sorted(out, key=lambda d: d["date"])


# --------------------------------------------------------------------------- #
# game events (Steam's event calendar)
# --------------------------------------------------------------------------- #
def _events_for(appid: int, name: str) -> list[dict]:
    import feeds

    def build():
        d = feeds.get_json("https://store.steampowered.com/events/ajaxgetpartnereventspageable/",
                           {"clan_accountid": 0, "appid": appid, "offset": 0, "count": 40, "l": "english"}) or {}
        out = []
        for e in d.get("events") or []:
            st, en = int(e.get("rtime32_start_time") or 0), int(e.get("rtime32_end_time") or 0)
            if e.get("event_type") != EVENT_TYPE_INGAME or en - st < 3600:
                continue
            gid = str((e.get("announcement_body") or {}).get("gid") or e.get("gid") or "")
            out.append({"appid": appid, "game": name, "title": feeds.plain(e.get("event_name", ""), 120), "start": st, "end": en,
                        "url": f"https://store.steampowered.com/news/app/{appid}/view/{gid}" if gid.isdigit() else f"https://store.steampowered.com/news/app/{appid}"})
        return {"items": out}
    return feeds.cached(f"events:{appid}", "events", build).get("items") or []


def event_games(b, limit: int = 40) -> list[tuple[int, str]]:
    """Whose events to show: tracked games, games with a deadline, then started games played in the last 60 days."""
    pace = b.pace_factor()["factor"]
    picked: dict[int, str] = {}
    for a in b.user.get("tracked", []):
        if a in b._games_by_id:
            picked[a] = b._games_by_id[a]["name"]
    for d in b.user.get("deadlines", []):
        if d.get("appid") and not d.get("done"):
            picked.setdefault(d["appid"], (b._games_by_id.get(d["appid"]) or {}).get("name", ""))
    cutoff = time.time() - 60 * 86400
    recent = sorted((g for g in b.lib.get("games", []) if (g.get("last_played") or 0) >= cutoff), key=lambda g: -(g.get("last_played") or 0))
    for g in recent:
        if len(picked) >= limit:
            break
        s = b.summary(g, pace)
        if not s["done"] and b.visible(s):
            picked.setdefault(g["appid"], g["name"])
    return list(picked.items())[:limit]


def events(b) -> list[dict]:
    """In-game events (running or upcoming, or ended in the last 45 days) for your games."""
    from concurrent.futures import ThreadPoolExecutor
    games = event_games(b)
    with ThreadPoolExecutor(max_workers=8) as pool:
        lists = list(pool.map(lambda x: _events_for(*x), games))
    since = time.time() - 45 * 86400
    seasonal = seasonal_left(b)
    out = [{**e, "seasonal": seasonal.get(e["appid"], 0)} for lst in lists for e in lst if e["end"] >= since]
    return sorted(out, key=lambda e: e["start"])


def seasonal_left(b) -> dict[int, int]:
    """Locked achievements flagged as seasonal / event-only, per game."""
    out = {}
    for g in b.lib.get("games", []):
        n = sum(1 for a in g.get("achievements", []) if not a.get("achieved") and "seasonal" in (a.get("flags") or []))
        if n:
            out[g["appid"]] = n
    return out


def fmt_day(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime("%d %b").lstrip("0")
