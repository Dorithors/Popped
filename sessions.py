"""Play sessions. Steam doesn't keep a history of when you played, so Popped saves one.

data/sessions.json: [{"appid", "start", "end", "last"}]. "last" is updated every minute,
so a session ends there when Popped closes.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta

import backend

SESSIONS_FILE = backend.DATA / "sessions.json"
MIN_SECONDS = 60  # Shorter runs aren't kept.
HEARTBEAT = 60
lock = threading.Lock()


def load() -> list[dict]:
    return backend.load_json(SESSIONS_FILE, [])


def last_seen(session: dict) -> float:
    return session.get("last", session["start"])


def open_session(log: list[dict], appid: int) -> dict | None:
    return next((s for s in reversed(log) if s["appid"] == appid and s.get("end") is None), None)


def start(appid: int) -> None:
    now = time.time()
    with lock:
        log = load()
        for session in log:
            if session.get("end") is None and now - last_seen(session) > 3 * HEARTBEAT:
                session["end"] = last_seen(session)
        running = open_session(log, appid)
        if running and now - running["start"] < 3600:
            return  # The other Popped process already started it.
        log.append({"appid": int(appid), "start": now, "end": None, "last": now})
        backend.save_json(SESSIONS_FILE, log[-5000:])


def beat(appid: int) -> None:
    now = time.time()
    with lock:
        log = load()
        session = open_session(log, appid)
        if session and now - session.get("last", 0) >= HEARTBEAT:
            session["last"] = now
            backend.save_json(SESSIONS_FILE, log)


def stop(appid: int) -> None:
    now = time.time()
    with lock:
        log = load()
        session = open_session(log, appid)
        if session:
            session["end"] = session["last"] = now
        log = [s for s in log if s.get("end") is None or s["end"] - s["start"] >= MIN_SECONDS]
        backend.save_json(SESSIONS_FILE, log)


def repair(lib: dict) -> int:
    """Moves sessions saved under a helper (EALink) to the game you played."""
    from notifier import HELPERS, TOOLS

    skip = HELPERS | TOOLS
    owned = [g for g in lib.get("owned") or [] if g["appid"] not in skip]
    games = [g for g in lib.get("games") or [] if g["appid"] not in skip]
    moved = 0
    with lock:
        log = load()
        for session in log:
            start, end = session["start"], session.get("end")
            if session["appid"] not in HELPERS or not end:
                continue
            # The game with unlocks during the session, or the one that closed with it.
            found = {
                g["appid"]
                for g in games
                if any(start <= (a.get("t") or 0) <= end for a in g.get("achievements", []))
            } or {g["appid"] for g in owned if abs((g.get("last_played") or 0) - end) <= 60}
            if len(found) == 1:
                session["appid"] = found.pop()
                moved += 1
        if moved:
            backend.save_json(SESSIONS_FILE, log)
    return moved


def finished() -> list[dict]:
    """Every session long enough to keep. One that runs now ends now."""
    now = time.time()
    out = []
    for session in load():
        end = session.get("end")
        live = end is None and now - last_seen(session) <= 3 * HEARTBEAT
        if end is None:
            end = now if live else last_seen(session)
        if end - session["start"] >= MIN_SECONDS:
            out.append(
                {"appid": session["appid"], "start": session["start"], "end": end, "live": live}
            )
    return out


def summary(b, appid: int | None = None, weeks: int = 26) -> dict:
    """Sessions, minutes per day, totals per game and start hours."""
    names = {game["appid"]: game["name"] for game in b.lib.get("owned", [])}
    played = finished()
    if appid:
        played = [s for s in played if s["appid"] == int(appid)]
    for session in played:
        session["name"] = (
            names.get(session["appid"])
            or (b.store.get(str(session["appid"])) or {}).get("name")
            or f"App {session['appid']}"
        )
        session["minutes"] = round((session["end"] - session["start"]) / 60)
    played.sort(key=lambda s: -s["start"])

    since = (datetime.now() - timedelta(weeks=weeks)).timestamp()
    by_day: dict[str, int] = defaultdict(int)
    per_game: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    hours = [0] * 24
    for session in played:
        # Split sessions at midnight.
        t = session["start"]
        while t < session["end"]:
            day = datetime.fromtimestamp(t).replace(hour=0, minute=0, second=0, microsecond=0)
            next_t = min(session["end"], (day + timedelta(days=1)).timestamp())
            if t >= since:
                by_day[day.strftime("%Y-%m-%d")] += round((next_t - t) / 60)
            t = next_t
        per_game[session["appid"]][0] += session["minutes"]
        per_game[session["appid"]][1] += 1
        hours[datetime.fromtimestamp(session["start"]).hour] += 1

    games = [
        {"appid": a, "name": names.get(a) or f"App {a}", "minutes": minutes, "sessions": count}
        for a, (minutes, count) in per_game.items()
    ]
    return {
        "sessions": played[:300],
        "count": len(played),
        "minutes": sum(s["minutes"] for s in played),
        "by_day": dict(by_day),
        "hours": hours,
        "games": sorted(games, key=lambda g: -g["minutes"])[:20],
        "since": min((s["start"] for s in load()), default=None),
    }
