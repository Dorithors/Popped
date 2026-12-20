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
import lss

KINDS = ("count", "watch", "down", "run")
TIMERS = ("watch", "down", "run")
MOST = 20  # Per game.
SPLITS = 200  # Segments in a run.
CMPS = ("pb", "best", "avg")
ICON = re.compile(r"data:image/(png|jpeg|gif);base64,[A-Za-z0-9+/=]+$")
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
        clean_run(x, out)
    return out


def clean_seg(s) -> dict:
    s = s if isinstance(s, dict) else {}
    pic = str(s.get("icon") or "")
    return {
        "name": re.sub(r'[<>"\x00-\x1f]', "", str(s.get("name") or ""))[:60],
        "icon": pic if len(pic) <= 16000 and ICON.match(pic) else "",
        "pb": _num(s.get("pb"), 0, 100 * DAY),  # Split time in your personal best, 0 = none.
        "gold": _num(s.get("gold"), 0, 100 * DAY),  # Your fastest time for this segment.
        "sum": _num(s.get("sum"), 0, 10**15),  # All times for this segment, for the average.
        "n": _num(s.get("n"), 0, 10**6),
    }


def clean_run(x: dict, out: dict) -> None:
    """A run: segments with your best times, the attempt now (split times) and what it compares with."""
    segs = x.get("segs")
    if not isinstance(segs, list):  # Runs from 0.5: only splits and a best run.
        best = [_num(s, 0, 100 * DAY) for s in (x.get("best") if isinstance(x.get("best"), list) else [])[:SPLITS]]
        segs = [{"name": f"Split {i + 1}", "pb": t, "gold": t - (best[i - 1] if i else 0)} for i, t in enumerate(best)]
    out["segs"] = [clean_seg(s) for s in segs[:SPLITS]]
    if out["segs"] and not all(s["pb"] for s in out["segs"]):
        for s in out["segs"]:
            s["pb"] = 0
    splits = x.get("splits") if isinstance(x.get("splits"), list) else []
    most = len(out["segs"]) or SPLITS
    out["splits"] = [_num(s, 0, 100 * DAY) for s in splits[:most]]
    out["attempts"] = _num(x.get("attempts"), 0, 10**6)
    out["finished"] = _num(x.get("finished"), 0, 10**6)
    out["cmp"] = x.get("cmp") if x.get("cmp") in CMPS else "pb"
    out["game"] = re.sub(r'[<>"\x00-\x1f]', "", str(x.get("game") or ""))[:80]
    out["timing"] = "game" if x.get("timing") == "game" else "real"
    # Your times before the run you just finished, so it still compares with the old ones until you reset.
    was = x.get("was") if isinstance(x.get("was"), list) and out["splits"] else []
    out["was"] = [clean_seg(s) for s in was[: len(out["segs"])]] if len(was) == len(out["segs"]) else []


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


def record(x: dict, complete: bool) -> None:
    """After a run ends: best segments and averages, and a new personal best when it's faster."""
    segs, splits = x["segs"], x["splits"]
    x["was"] = [dict(s) for s in segs] if complete and segs else []
    if not segs and complete:  # A run without segments gets them from its first finish.
        segs[:] = [clean_seg({"name": f"Split {i + 1}"}) for i in range(len(splits))]
    prev = 0
    for s, t in zip(segs, splits):
        seg = t - prev
        prev = t
        if seg <= 0:
            continue
        s["gold"] = min(s["gold"] or seg, seg)
        s["sum"] += seg
        s["n"] += 1
    if complete and segs and len(splits) == len(segs):
        x["finished"] += 1
        if not segs[-1]["pb"] or splits[-1] < segs[-1]["pb"]:
            for s, t in zip(segs, splits):
                s["pb"] = t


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
        if k == "run" and x["since"] and x["splits"]:
            record(x, False)  # Segments you finished still count for golds and averages.
        x["since"] = 0
        if k == "watch":
            x["ms"] = 0
        elif k == "down":
            x["left"] = x["len"]
        else:
            x["splits"], x["was"] = [], []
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
    else:  # run: start, then each press is a split; the last split ends it.
        running = bool(x["since"])
        last = len(x["segs"]) or SPLITS
        if what.startswith("cmp-") and what[4:] in CMPS:
            x["cmp"] = what[4:]
        elif what in ("start", "toggle") and not running:
            x["splits"], x["since"], x["was"] = [], at, []
            x["attempts"] += 1
        elif what in ("split", "toggle") and running:
            x["splits"].append(at - x["since"])
            if len(x["splits"]) >= last:
                x["since"] = 0
                record(x, True)
        elif what == "finish" and running and not x["segs"]:  # A run without segments ends when you say.
            x["splits"].append(at - x["since"])
            x["since"] = 0
            record(x, True)
        elif what == "undo" and x["splits"] and (running or x["was"]):
            if not running:  # Takes back the last split of a finished run: it goes on, times as before.
                x["segs"], x["was"] = x["was"], []
                x["finished"] = max(0, x["finished"] - 1)
                x["since"] = at - x["splits"][-1]
            x["splits"].pop()


def renamed(old: list, names: list) -> list:
    """Segments with new names. Same number of segments: your times stay. Another number: only
    segments with the same name and place keep their best and average, and the personal best goes."""
    names = [re.sub(r'[<>"\x00-\x1f]', "", str(n or "")).strip()[:60] for n in names][:SPLITS]
    names = [n for n in names if n]
    same = len(names) == len(old)
    out = []
    for i, n in enumerate(names):
        o = old[i] if i < len(old) and (same or old[i]["name"] == n) else {}
        out.append(clean_seg({**o, "name": n, **({} if same else {"pb": 0})}))
    return out


def _plain(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (name or "").lower())


def guess_game(b, name: str) -> int:
    """The game you own with this name, else 0."""
    want = _plain(name)
    if not want:
        return 0
    for g in (b.lib or {}).get("owned") or []:
        if want in (_plain(g.get("name", "")), _plain(g.get("steam_name", ""))):
            return int(g["appid"])
    return 0


def run_state(x: dict | None, at: int) -> dict | None:
    """What the stream page needs to draw a run."""
    if not x:
        return None
    keys = ("id", "name", "game", "since", "splits", "segs", "was", "attempts", "cmp", "timing")
    return {k: x[k] for k in keys} | {"now": at}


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

    def stream_run(self) -> dict | None:
        """The run on your stream: the top run of the game you play, else of the game the companion showed."""
        b = self
        playing = int(getattr(getattr(b, "notifier", None), "current", 0) or 0)
        x, appid = None, 0
        for appid in (playing, int(b.ui_hooks.get("counters_last") or 0)):
            x = appid and next((x for x in self.counter_list(appid) if x["kind"] == "run"), None)
            if x:
                break
        if not x:
            return None
        name = b.real_name(appid) if hasattr(b, "real_name") else ""
        return run_state({**x, "game": x.get("game") or name}, now())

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

    def counter_import(self, appid, text, name=""):
        """Adds a run from a LiveSplit splits file (.lss)."""
        b = self._b
        appid = int(appid or 0)
        try:
            run = lss.parse(text)
        except lss.NotSplits as e:
            return {"error": str(e)}
        except Exception:
            return {"error": "Something went wrong when reading the splits file."}
        if not appid:  # Dropped on the main window: the game from the file's name.
            appid = guess_game(b, run["game"])
            if not appid:
                return {"need_game": True, "game": run["game"]}
        with _lock:
            items = b.user.setdefault("counters", {}).setdefault(str(appid), [])
            if len(items) >= MOST:
                return {"error": f"A game can have {MOST} counters and timers at most."}
            new = clean_item({"kind": "run", "name": run["cat"] or str(name or "")[:40] or "Run", **run})
            if not new:
                return {"error": "Something went wrong when reading the splits file."}
            items.insert(next((i for i, x in enumerate(items) if x["kind"] != "count"), len(items)), new)
        b.counters_changed(appid)
        return {**self.counters(appid), "added": new["id"], "segs": len(new["segs"])}

    def counter_runs(self):
        """Every game's runs, for Settings."""
        b = self._b
        out = []
        for appid, items in (b.user.get("counters") or {}).items():
            for x in items:
                if x["kind"] == "run":
                    pb = x["segs"][-1]["pb"] if x["segs"] else 0
                    out.append({"appid": int(appid), "game": b.real_name(int(appid)), "id": x["id"],
                                "name": x["name"], "segs": len(x["segs"]),
                                "pb": pb, "attempts": x["attempts"], "running": bool(x["since"])})
        return out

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
                if new and new["kind"] == "run" and isinstance(item.get("segnames"), list):
                    if old["since"]:
                        return {"error": "Stop the run first to change its splits."}
                    new["segs"] = renamed(old["segs"], item["segnames"])
                    new["splits"], new["was"] = [], []
                if new:
                    items[items.index(old)] = new
            else:
                if len(items) >= MOST:
                    return {"error": f"A game can have {MOST} counters and timers at most."}
                given = item if isinstance(item, dict) else {}
                new = clean_item({**given, "id": "", "segs": None})
                if not new:
                    return {"error": "Something went wrong when adding it."}
                if new["kind"] == "run" and isinstance(given.get("segnames"), list):
                    new["segs"] = renamed([], given["segnames"])
                items.append(new)
        b.counters_changed(appid)
        return self.counters(appid)
