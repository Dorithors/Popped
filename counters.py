"""Companion counters and timers, per game: tap counters, stopwatches, countdowns and runs with splits.

Kept in user.counters {"<appid>": [item, ...]}. Times are Unix milliseconds, so a timer keeps going
while the companion is closed or Popped restarts. The in-game keys work on the top counter and the
top timer of the game you're playing.
"""

from __future__ import annotations

import re
import secrets
import threading
import time

import backend

KINDS = ("count", "watch", "down", "run")
TIMERS = ("watch", "down", "run")
MOST = 20  # Per game.
SPLITS = 50
DAY = 24 * 3600 * 1000
ID = re.compile(r"[0-9a-f]{6}$")
_lock = threading.RLock()
_armed: dict = {}  # {(appid, id): threading.Timer} for running countdowns.


def now() -> int:
    return int(time.time() * 1000)


def _num(v, low, high, normal=0):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        return normal
    return int(min(high, max(low, v)))


def clean_item(x) -> dict | None:
    """One counter or timer with only known keys and sane values."""
    if not isinstance(x, dict) or x.get("kind") not in KINDS:
        return None
    pid = str(x.get("id") or "")
    out = {
        "id": pid if ID.fullmatch(pid) else secrets.token_hex(3),
        "kind": x["kind"],
        "name": re.sub(r'[<>"\x00-\x1f]', "", str(x.get("name") or ""))[:40],
        "api": re.sub(r"[^\w.\-:]", "", str(x.get("api") or ""))[:120],
    }
    if x["kind"] == "count":
        out["n"] = _num(x.get("n"), -999999, 999999)
        out["goal"] = _num(x.get("goal"), 0, 999999)
        return out
    out["since"] = _num(x.get("since"), 0, 10**14)  # Running since then; 0 = stopped.
    if x["kind"] == "watch":
        out["ms"] = _num(x.get("ms"), 0, 100 * DAY)
    elif x["kind"] == "down":
        out["len"] = _num(x.get("len"), 1000, DAY, 5 * 60 * 1000)
        out["left"] = _num(x.get("left"), 0, out["len"], out["len"])
    else:
        splits = x.get("splits") if isinstance(x.get("splits"), list) else []
        out["splits"] = [_num(s, 0, 100 * DAY) for s in splits[:SPLITS]]
        best = x.get("best") if isinstance(x.get("best"), list) else []
        out["best"] = [_num(s, 0, 100 * DAY) for s in best[:SPLITS]]
    return out


def clean_all(user: dict) -> None:
    given = user.get("counters")
    good = {}
    for appid, items in (given if isinstance(given, dict) else {}).items():
        if not str(appid).isdigit() or not isinstance(items, list):
            continue
        kept, seen = [], set()
        for x in items[:MOST]:
            c = clean_item(x)
            if c and c["id"] not in seen:
                seen.add(c["id"])
                kept.append(c)
        if kept:
            good[str(appid)] = kept
    user["counters"] = good


def elapsed(x: dict, at: int) -> int:
    """A stopwatch's or a run's time so far."""
    if x["kind"] == "watch":
        return x["ms"] + (at - x["since"] if x["since"] else 0)
    return at - x["since"] if x["since"] else (x["splits"][-1] if x["splits"] else 0)


def remaining(x: dict, at: int) -> int:
    return max(0, x["left"] - (at - x["since"] if x["since"] else 0))


def act(x: dict, what: str, at: int) -> None:
    """One button press on an item."""
    k = x["kind"]
    if k == "count":
        if what in ("plus", "minus"):
            x["n"] = max(-999999, min(999999, x["n"] + (1 if what == "plus" else -1)))
        elif what == "reset":
            x["n"] = 0
        return
    if what == "reset":
        x["since"] = 0
        if k == "watch":
            x["ms"] = 0
        elif k == "down":
            x["left"] = x["len"]
        else:
            x["splits"] = []
        return
    if k == "watch":
        if what in ("start", "toggle") and not x["since"]:
            x["since"] = at
        elif what in ("pause", "toggle") and x["since"]:
            x["ms"], x["since"] = elapsed(x, at), 0
    elif k == "down":
        if what in ("start", "toggle") and not x["since"]:
            if not x["left"]:
                x["left"] = x["len"]  # Done: start again from the top.
            x["since"] = at
        elif what in ("pause", "toggle") and x["since"]:
            x["left"], x["since"] = remaining(x, at), 0
    else:  # run: start, then each press is a split; finish stops it.
        running = bool(x["since"])
        if what in ("start", "toggle") and not running:
            x["splits"], x["since"] = [], at
        elif what in ("split", "toggle") and running and len(x["splits"]) < SPLITS - 1:
            x["splits"].append(at - x["since"])
        elif what == "finish" and running:
            x["splits"].append(at - x["since"])
            x["since"] = 0
            if not x["best"] or x["splits"][-1] < x["best"][-1]:
                x["best"] = list(x["splits"])


class CountersPart(backend.BackendPart):
    def counter_list(self, appid) -> list:
        return (self.user.get("counters") or {}).get(str(int(appid)), [])

    def counters_changed(self, appid) -> None:
        b = self
        b.save_user()
        self.arm(appid)
        fn = b.ui_hooks.get("counters_changed")
        if fn:
            threading.Thread(target=fn, args=(int(appid),), daemon=True).start()

    def arm(self, appid) -> None:
        """A sound when a countdown reaches zero, also with the companion closed."""
        at = now()
        with _lock:
            for x in self.counter_list(appid):
                key = (int(appid), x["id"])
                old = _armed.pop(key, None)
                if old:
                    old.cancel()
                if x["kind"] == "down" and x["since"] and remaining(x, at):
                    t = threading.Timer(
                        remaining(x, at) / 1000, self.ring, (int(appid), x["id"], x["since"])
                    )
                    t.daemon = True
                    t.start()
                    _armed[key] = t

    def arm_all(self) -> None:
        for appid in list((self.user.get("counters") or {})):
            self.arm(appid)

    def ring(self, appid, cid, since) -> None:
        x = next((x for x in self.counter_list(appid) if x["id"] == cid), None)
        if not x or x["since"] != since:
            return  # Paused or changed meanwhile.
        fn = self.ui_hooks.get("chime")
        if fn:
            fn()

    def counter_key(self, which: str) -> None:
        """An in-game key: +1 on the top counter, or the top timer's start / pause / split."""
        b = self
        appid = int(getattr(getattr(b, "notifier", None), "current", 0) or 0) or int(
            b.ui_hooks.get("counters_last") or 0
        )
        if not appid:
            return
        kinds = ("count",) if which == "count" else TIMERS
        with _lock:
            x = next((x for x in self.counter_list(appid) if x["kind"] in kinds), None)
            if not x:
                return
            act(x, "plus" if which == "count" else "toggle", now())
        self.counters_changed(appid)


class CountersApi:
    def counters(self, appid):
        """A game's counters and timers, and the time now (the page's clock may differ)."""
        b = self._b
        appid = int(appid)
        b.ui_hooks["counters_last"] = appid
        keys = b.settings.get("keys") or {}
        return {
            "items": b.counter_list(appid),
            "now": now(),
            "keys": {k: keys.get(k, "") for k in ("count", "timer")},
        }

    def counter_act(self, appid, cid, what):
        b = self._b
        appid = int(appid)
        with _lock:
            items = b.counter_list(appid)
            x = next((x for x in items if x["id"] == cid), None)
            if not x:
                return {"error": "That counter isn't there any more."}
            if what == "remove":
                items.remove(x)
            elif what == "up":
                i = items.index(x)
                if i:
                    items[i - 1], items[i] = items[i], items[i - 1]
            else:
                act(x, str(what), now())
        b.counters_changed(appid)
        return self.counters(appid)

    def counter_set(self, appid, item):
        """Adds a counter or timer, or changes its name, achievement, goal or length."""
        b = self._b
        appid = int(appid)
        with _lock:
            all_ = b.user.setdefault("counters", {})
            items = all_.setdefault(str(appid), [])
            old = next(
                (x for x in items if isinstance(item, dict) and x["id"] == item.get("id")), None
            )
            if old:
                keep = {k: old[k] for k in old if k not in ("name", "api", "goal", "len")}
                new = clean_item(
                    {
                        **old,
                        **{k: item.get(k, old.get(k)) for k in ("name", "api", "goal", "len")},
                        **keep,
                    }
                )
                if new and new["kind"] == "down" and item.get("len") != old.get("len"):
                    new["left"], new["since"] = new["len"], 0  # A new length starts over.
                if new:
                    items[items.index(old)] = new
            else:
                if len(items) >= MOST:
                    return {"error": f"A game can have {MOST} counters and timers at most."}
                new = clean_item({**(item if isinstance(item, dict) else {}), "id": ""})
                if not new:
                    return {"error": "Something went wrong when adding it."}
                items.append(new)
        b.counters_changed(appid)
        return self.counters(appid)
