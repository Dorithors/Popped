"""100% forecast, deadlines and in-game events.

Forecast: when you'll finish each game at the pace you play, from daily playtime snapshots.
Deadlines: your own dates for a game or achievement.
Events: in-game events from Steam's event calendar.
"""

from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

import backend
import feeds
import sessions

PLAYLOG_FILE = backend.DATA / "playtime_log.json"
KEEP_DAYS = 120
WINDOW_DAYS = 28
WINDOW_WEEKS = WINDOW_DAYS / 7
DAY, WEEK = 86400, 7 * 86400
EVENT_TYPE_INGAME = 35  # Steam's "In-game event" type.


def playlog() -> dict[str, dict]:
    """{day: {appid: hours}} from the file, without damaged parts."""
    log = backend.load_json(PLAYLOG_FILE, {})
    days = log.get("days") if isinstance(log, dict) else None
    return {
        day: {a: h for a, h in hours.items() if isinstance(h, (int, float))}
        for day, hours in (days.items() if isinstance(days, dict) else [])
        if re.fullmatch(r"\d{4}-[01]\d-[0-3]\d", day) and isinstance(hours, dict)
    }


def record(b) -> None:
    """Today's playtime per recently played game."""
    days = playlog()
    cutoff = time.time() - 90 * DAY
    snapshot = {
        str(g["appid"]): g["playtime_h"]
        for g in b.lib.get("owned", [])
        if (g.get("last_played") or 0) >= cutoff
    }
    if not snapshot:
        return
    days[date.today().isoformat()] = snapshot
    oldest = (date.today() - timedelta(days=KEEP_DAYS)).isoformat()
    kept = {day: hours for day, hours in sorted(days.items()) if day >= oldest}
    backend.save_json(PLAYLOG_FILE, {"days": kept})


def rates(b) -> tuple[dict, str]:
    """{appid: hours per week} and what it's based on."""
    log = playlog()
    today = date.today()
    owned = b.lib.get("owned", [])

    def age(day: str) -> int:
        return (today - date.fromisoformat(day)).days

    old_days = [day for day in sorted(log) if age(day) >= 10]
    if old_days:
        # The snapshot closest to WINDOW_DAYS ago, at least 10 days back.
        base_day = min(old_days, key=lambda day: abs(age(day) - WINDOW_DAYS))
        weeks = age(base_day) / 7
        later = [log[day] for day in sorted(log) if day > base_day]
        out = {}
        for game in owned:
            appid, hours = game["appid"], game["playtime_h"]
            before = log[base_day].get(str(appid))
            if before is None:  # Not in the old snapshot: count from its first later one.
                before = next((snap[str(appid)] for snap in later if str(appid) in snap), hours)
            if hours > before:
                out[appid] = round((hours - before) / weeks, 2)
        return out, f"the last {round(weeks * 7)} days"

    out = {g["appid"]: round(g["pt2w"] / 2, 2) for g in owned if g.get("pt2w")}
    if out or any("pt2w" in g for g in owned):
        return out, "Steam's last 2 weeks"

    # No Steam 2-week numbers: use Popped's own play sessions.
    since = time.time() - WINDOW_DAYS * DAY
    minutes: dict[int, float] = {}
    for session in sessions.finished():
        if session["end"] > since:
            played = (session["end"] - max(session["start"], since)) / 60
            minutes[session["appid"]] = minutes.get(session["appid"], 0) + played
    out = {appid: round(m / 60 / WINDOW_WEEKS, 2) for appid, m in minutes.items() if m >= 1}
    return out, "Popped's play sessions"


def unlock_rate(game: dict) -> float:
    """Achievements per week in this game over the last 4 weeks."""
    since = time.time() - WINDOW_DAYS * DAY
    recent = [
        a for a in game.get("achievements", []) if a.get("achieved") and (a.get("t") or 0) >= since
    ]
    return len(recent) / WINDOW_WEEKS


def game(
    b, summary: dict, game_rates: dict | None = None, basis: str = "", overall: float | None = None
) -> dict | None:
    """Forecast for one game. None when it's done."""
    if summary.get("done"):
        return None
    if game_rates is None:
        game_rates, basis = rates(b)
    if overall is None:
        overall = sum(game_rates.values())
    rate = game_rates.get(summary["appid"], 0.0)
    hours_left = summary.get("est_left_h")
    out = {
        "appid": summary["appid"],
        "rate_h": rate,
        "basis": basis,
        "est_left_h": hours_left,
        "date": None,
        "weeks": None,
        "how": "",
        "focus_date": None,
    }
    now = time.time()
    if hours_left is not None:
        if rate >= 0.1:
            weeks = hours_left / rate
            out.update(weeks=round(weeks, 1), date=now + weeks * WEEK, how="hours")
        if overall >= 0.1:  # If this were the only game you played.
            out["focus_date"] = now + hours_left / overall * WEEK
        return out
    per_week = unlock_rate(b._games_by_id.get(summary["appid"]) or {})
    if per_week > 0:
        weeks = summary["left"] / per_week
        out.update(
            weeks=round(weeks, 1),
            date=now + weeks * WEEK,
            how="unlocks",
            unlocks_w=round(per_week, 1),
        )
    return out


def overview(b) -> dict:
    """Every started game with a forecast, plus the whole backlog."""
    game_rates, basis = rates(b)
    overall = round(sum(game_rates.values()), 1)
    pace = b.pace_factor()["factor"]
    games, hours_left, unknown = [], 0.0, 0
    for g in b.lib.get("games", []):
        summary = b.summary(g, pace)
        if summary["done"] or summary["maxed"] or not summary["unlocked"] or not b.visible(summary):
            continue
        if summary["est_left_h"] is None:
            unknown += 1
        else:
            hours_left += summary["est_left_h"]
        keep = ("name", "icon", "pct", "unlocked", "total_ach", "tracked", "last_played")
        games.append(
            {
                **(game(b, summary, game_rates, basis, overall) or {}),
                **{k: summary[k] for k in keep},
            }
        )
    games.sort(key=lambda g: (g["date"] is None, g["date"] or 0, -(g["last_played"] or 0)))
    backlog_date = (
        time.time() + hours_left / overall * WEEK if overall >= 0.1 and hours_left else None
    )
    return {
        "games": games,
        "weekly_h": overall,
        "basis": basis,
        "backlog": {
            "hours": round(hours_left, 1),
            "games": len(games),
            "unknown": unknown,
            "date": backlog_date,
        },
        "rates": {str(appid): rate for appid, rate in game_rates.items() if rate},
    }


def clean_deadline(deadline: dict) -> dict:
    deadline = dict(deadline or {})
    try:
        day = date.fromisoformat(str(deadline.get("date", ""))[:10]).isoformat()
    except ValueError:
        raise ValueError("Pick a date.")
    remind = int(deadline["remind"]) if deadline.get("remind") is not None else 1
    out = {
        "id": str(deadline.get("id") or f"d{int(time.time() * 1000)}"),
        "date": day,
        "appid": int(deadline["appid"]) if str(deadline.get("appid") or "").isdigit() else None,
        "api": str(deadline.get("api") or "")[:200] or None,
        "title": str(deadline.get("title") or "").strip()[:120],
        "note": str(deadline.get("note") or "").strip()[:500],
        "remind": max(0, min(30, remind)),
        "done": bool(deadline.get("done")),
    }
    if not out["title"] and not out["appid"]:
        raise ValueError("Give it a name or pick a game.")
    return out


def deadlines(b) -> list[dict]:
    """Your deadlines, with names and whether they're met."""
    out = []
    for deadline in b.user.get("deadlines", []):
        appid, api = deadline.get("appid"), deadline.get("api")
        game = b._games_by_id.get(appid or 0) or {}
        achievements = game.get("achievements", [])
        ach = next((a for a in achievements if a["api"] == api), None) if api else None
        if ach:
            met = bool(ach["achieved"])
            icon = (
                ach.get("icon") if ach["achieved"] else ach.get("icongray") or ach.get("icon", "")
            )
        else:
            met = bool(game) and not api and all(a["achieved"] for a in achievements)
            icon = ""
        name = (
            (game.get("name") or (b.store.get(str(appid)) or {}).get("name", "")) if appid else ""
        )
        out.append(
            {
                **deadline,
                "game": name,
                "ach": ach["name"] if ach else "",
                "ach_icon": icon,
                "met": met,
                "icon": game.get("icon", ""),
            }
        )
    return sorted(out, key=lambda d: d["date"])


def game_events(appid: int, name: str) -> list[dict]:
    """In-game events from Steam's event calendar, cached."""

    def build():
        found = (
            feeds.get_json(
                "https://store.steampowered.com/events/ajaxgetpartnereventspageable/",
                {"clan_accountid": 0, "appid": appid, "offset": 0, "count": 40, "l": "english"},
            )
            or {}
        )
        items = []
        for event in found.get("events") or []:
            start = int(event.get("rtime32_start_time") or 0)
            end = int(event.get("rtime32_end_time") or 0)
            if event.get("event_type") != EVENT_TYPE_INGAME or end - start < 3600:
                continue
            post = str((event.get("announcement_body") or {}).get("gid") or event.get("gid") or "")
            url = f"https://store.steampowered.com/news/app/{appid}"
            items.append(
                {
                    "appid": appid,
                    "game": name,
                    "title": feeds.plain(event.get("event_name", ""), 120),
                    "start": start,
                    "end": end,
                    "url": f"{url}/view/{post}" if post.isdigit() else url,
                }
            )
        return {"items": items}

    return feeds.cached(f"events:{appid}", "events", build).get("items") or []


def event_games(b, limit: int = 40) -> list[tuple[int, str]]:
    """Tracked games, games with a deadline, then started games played in the last 60 days."""
    pace = b.pace_factor()["factor"]
    picked: dict[int, str] = {}
    for appid in b.user.get("tracked", []):
        if appid in b._games_by_id:
            picked[appid] = b._games_by_id[appid]["name"]
    for deadline in b.user.get("deadlines", []):
        appid = deadline.get("appid")
        if appid and not deadline.get("done"):
            picked.setdefault(appid, (b._games_by_id.get(appid) or {}).get("name", ""))
    cutoff = time.time() - 60 * DAY
    recent = sorted(
        (g for g in b.lib.get("games", []) if (g.get("last_played") or 0) >= cutoff),
        key=lambda g: -(g.get("last_played") or 0),
    )
    for game in recent:
        if len(picked) >= limit:
            break
        summary = b.summary(game, pace)
        if not summary["done"] and not summary["maxed"] and b.visible(summary):
            picked.setdefault(game["appid"], game["name"])
    return list(picked.items())[:limit]


def events(b) -> list[dict]:
    """In-game events for your games."""
    with ThreadPoolExecutor(max_workers=8) as pool:
        lists = list(pool.map(lambda picked: game_events(*picked), event_games(b)))
    since = time.time() - 45 * DAY
    seasonal = seasonal_left(b)
    found = [
        {**e, "seasonal": seasonal.get(e["appid"], 0)}
        for items in lists
        for e in items
        if e["end"] >= since
    ]
    return sorted(found, key=lambda e: e["start"])


def seasonal_left(b) -> dict[int, int]:
    """Locked seasonal achievements per game."""
    out = {}
    for game in b.lib.get("games", []):
        locked = [
            a
            for a in game.get("achievements", [])
            if not a.get("achieved") and "seasonal" in (a.get("flags") or [])
        ]
        if locked:
            out[game["appid"]] = len(locked)
    return out


def fmt_day(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime("%d %b").lstrip("0")
