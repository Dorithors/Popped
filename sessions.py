"""Play session log. Steam keeps no history of when you played, so Popped writes one itself from the
running-game signal it already watches for popups (HKCU\\Software\\Valve\\Steam\\RunningAppID).

data/sessions.json: [{"appid", "start", "end", "last"}], newest last. "last" is a heartbeat, so a session
that was still open when Popped (or Windows) closed ends at the last moment it was seen running.
The main app and the background popup process may both run: a session starting within a minute of an
open one for the same game is treated as the same session.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta

import backend

F_SESSIONS = backend.DATA / "sessions.json"
MIN_SECONDS = 60          # shorter runs (launchers, crashes on start) aren't kept
HEARTBEAT = 60
_lock = threading.Lock()


def _load() -> list[dict]:
    return backend.load_json(F_SESSIONS, [])


def _close_stale(log: list[dict], now: float) -> None:
    for s in log:
        if s.get("end") is None and now - s.get("last", s["start"]) > 3 * HEARTBEAT:
            s["end"] = s.get("last", s["start"])


def start(appid: int) -> None:
    now = time.time()
    with _lock:
        log = _load()
        _close_stale(log, now)
        if any(s["appid"] == appid and s.get("end") is None and now - s["start"] < 3600 for s in log):
            return   # the other Popped process already opened it
        log.append({"appid": int(appid), "start": now, "end": None, "last": now})
        backend.save_json(F_SESSIONS, log[-5000:])


def beat(appid: int) -> None:
    now = time.time()
    with _lock:
        log = _load()
        for s in reversed(log):
            if s["appid"] == appid and s.get("end") is None:
                if now - s.get("last", 0) >= HEARTBEAT:
                    s["last"] = now
                    backend.save_json(F_SESSIONS, log)
                return


def stop(appid: int) -> None:
    now = time.time()
    with _lock:
        log = _load()
        for s in reversed(log):
            if s["appid"] == appid and s.get("end") is None:
                s["end"], s["last"] = now, now
                break
        log = [s for s in log if s.get("end") is None or s["end"] - s["start"] >= MIN_SECONDS]
        backend.save_json(F_SESSIONS, log)


def _finished(now: float | None = None) -> list[dict]:
    now = now or time.time()
    out = []
    for s in _load():
        end = s.get("end")
        if end is None:   # running now (or not closed cleanly yet)
            end = now if now - s.get("last", s["start"]) <= 3 * HEARTBEAT else s.get("last", s["start"])
        if end - s["start"] >= MIN_SECONDS:
            out.append({"appid": s["appid"], "start": s["start"], "end": end, "live": s.get("end") is None and end == now})
    return out


def summary(b, appid: int | None = None, weeks: int = 26) -> dict:
    """Sessions (newest first), minutes per day for the calendar, per-game totals, and simple habits."""
    names = {o["appid"]: o["name"] for o in b.lib.get("owned", [])}
    ss = _finished()
    if appid:
        ss = [s for s in ss if s["appid"] == int(appid)]
    for s in ss:
        s["name"] = names.get(s["appid"]) or (b.store.get(str(s["appid"])) or {}).get("name") or f"App {s['appid']}"
        s["minutes"] = round((s["end"] - s["start"]) / 60)
    ss.sort(key=lambda s: -s["start"])
    since = (datetime.now() - timedelta(weeks=weeks)).timestamp()
    by_day, per_game, hours = defaultdict(int), defaultdict(lambda: [0, 0]), [0] * 24
    for s in ss:
        # split sessions over midnight so each day gets its own minutes
        t = s["start"]
        while t < s["end"]:
            d = datetime.fromtimestamp(t)
            nxt = min(s["end"], (d.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).timestamp())
            if t >= since:
                by_day[d.strftime("%Y-%m-%d")] += round((nxt - t) / 60)
            t = nxt
        g = per_game[s["appid"]]
        g[0] += s["minutes"]; g[1] += 1
        hours[datetime.fromtimestamp(s["start"]).hour] += 1
    log = _load()
    return {
        "sessions": ss[:300], "count": len(ss), "minutes": sum(s["minutes"] for s in ss),
        "by_day": dict(by_day), "hours": hours,
        "games": sorted(({"appid": a, "name": names.get(a) or f"App {a}", "minutes": m, "sessions": n} for a, (m, n) in per_game.items()),
                        key=lambda g: -g["minutes"])[:20],
        "since": min((s["start"] for s in log), default=None),
    }
