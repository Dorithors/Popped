"""Your hunting timeline: your unlocks split into chapters by the game you hunted most.

A long stretch without unlocks (BREAK_DAYS) always ends a chapter. Inside one, months with the
same main game belong together, and quiet months join a neighbour. It's worked out from the library
when asked; only your own notes are saved: `user.timeline_notes` [{id, date, text}].
"""

from __future__ import annotations

import re
import secrets
from collections import Counter
from datetime import date, datetime, timedelta

import backend
import retro
import xp

BREAK_DAYS = 45
SMALL = 12  # A chapter with fewer unlocks joins the months next to it...
SPAN = 4  # ...as long as it stays within this many months.
GAMES = 10  # Games shown in a chapter.
RARES = 6
RECORDS = 4  # Broken records shown in a chapter.
NOTES = 1000
NOTE_LEN = 300
ROUND = {1, 100, 500}  # And every 1,000.
STREAK_MIN = 5
DAY = 86400


def _day(t: int) -> date:
    return datetime.fromtimestamp(t).date()


def _month(t: int) -> int:
    d = datetime.fromtimestamp(t)
    return d.year * 12 + d.month - 1


def _start(d: date) -> int:
    return int(datetime(d.year, d.month, d.day).timestamp())


def _month_bounds(m: int) -> tuple[int, int]:
    return _start(date(m // 12, m % 12 + 1, 1)), _start(date((m + 1) // 12, (m + 1) % 12 + 1, 1))


def filter_games(b, kind: str, value) -> set | None:
    """The games a filter leaves over, None for everything."""
    if kind == "perfect":
        done = {
            g["appid"]
            for g in b.lib.get("games") or []
            if g["achievements"] and all(a["achieved"] for a in g["achievements"])
        }
        return done | {e["appid"] for e in retro.events(b)[0] if e["kind"] == "perfect"}
    if kind == "genre":
        return {s["appid"] for s in b.all_summaries() if value in (s.get("genres") or [])}
    if kind == "tag":
        return {int(a) for a, tags in (b.user.get("tags") or {}).items() if value in tags}
    return None


def story(b) -> tuple[list, list, list, dict]:
    """xp.story with your retro unlocks between them, when you turned that on."""
    ev, miles, reached, names = xp.story(b)
    old, old_names = retro.events(b)
    if old:
        ev = sorted(ev + old, key=lambda e: e["t"])
        names = names | old_names
    return ev, miles, reached, names


def split(unlocks: list[dict]) -> list[list[dict]]:
    """Dated unlocks, oldest first, as chapters."""
    parts: list[list[dict]] = []  # Each part is one month, or a piece of it around a break.
    cut = set()  # Parts that start after a break.
    for e in unlocks:
        last = parts[-1][-1] if parts else None
        gap = last and e["t"] - last["t"] >= BREAK_DAYS * DAY
        if not last or gap or _month(last["t"]) != _month(e["t"]):
            if gap:
                cut.add(len(parts))
            parts.append([])
        parts[-1].append(e)

    def lead(es):
        return Counter(e["appid"] for e in es).most_common(1)[0][0]

    out: list[list[dict]] = []
    for i, p in enumerate(parts):
        if out and i not in cut:
            cur = out[-1]
            short = _month(p[-1]["t"]) - _month(cur[0]["t"]) < SPAN
            if lead(cur) == lead(p) or (short and (len(cur) < SMALL or len(p) < SMALL)):
                cur.extend(p)
                continue
        out.append(list(p))
    return out


def streaks(unlocks: list[dict]) -> list[dict]:
    """Runs of days with an unlock that were your longest so far."""
    days = sorted({_day(e["t"]) for e in unlocks})
    runs: list[list[date]] = []
    for d in days:
        if runs and d - runs[-1][-1] == timedelta(days=1):
            runs[-1].append(d)
        else:
            runs.append([d])
    out, best = [], STREAK_MIN - 1
    for r in runs:
        if len(r) > best:
            best = len(r)
            out.append({"n": best, "start": _start(r[0]), "t": _start(r[-1])})
    if out:
        out[-1]["best"] = True
    return out


def _pic(e: dict, names: dict) -> dict:
    keep = ("t", "appid", "api", "name", "pct", "icon")
    return {k: e[k] for k in keep} | {"game": names.get(e["appid"], "")}


def _chapter(es: list[dict], names: dict, done: set) -> dict:
    count = Counter(e["appid"] for e in es)
    months = Counter(_month(e["t"]) for e in es)
    first, last = _month(es[0]["t"]), _month(es[-1]["t"])
    rare = sorted((e for e in es if e["pct"] is not None and e["pct"] < 5), key=lambda e: e["pct"])
    return {
        "kind": "chapter",
        "start": es[0]["t"],
        "end": es[-1]["t"],
        "n": len(es),
        "days": len({_day(e["t"]) for e in es}),
        "appid": count.most_common(1)[0][0],
        "name": names.get(count.most_common(1)[0][0], ""),
        "games": [
            {"appid": a, "name": names.get(a, ""), "n": n, "done": a in done}
            for a, n in count.most_common(GAMES)
        ],
        "all_games": len(count),
        "months": [
            dict(zip(("s", "e"), _month_bounds(m), strict=True), n=months.get(m, 0))
            for m in range(first, last + 1)
        ],
        "rare": [_pic(e, names) for e in rare[:RARES]],
        "ultra": sum(1 for e in rare if e["pct"] < 1),
        "marks": [],
        "notes": [],
    }


def _records(b, at) -> list[tuple[dict, dict]]:
    """Broken records with their chapter: only the last of each kind, a few per chapter."""
    import records

    last: dict = {}
    for m in records.marks(b):
        c = at(m["t"])
        if c:
            last[(c["start"], m["what"])] = (c, m)
    # A new fastest Hard one that's your fastest of all is one record, not two.
    same = {(c["start"], m["what"], m["t"]) for c, m in last.values()}
    kept: dict[int, list] = {}
    for c, m in last.values():
        if (c["start"], m["what"].split("_")[0], m["t"]) in same and "_" in m["what"]:
            continue
        kept.setdefault(c["start"], []).append((c, m))
    for xs in kept.values():  # Records with a 100% go first when there are too many.
        xs.sort(key=lambda x: (x[1]["what"] in ("day", "week", "month", "rare"), -x[1]["t"]))
    return [x for xs in kept.values() for x in xs[:RECORDS]]


def build(b, kind: str = "", value="") -> dict:
    """Chapters and breaks, oldest first."""
    ev, miles, reached, names = story(b)
    only = filter_games(b, kind, value)
    achs = [e for e in ev if e["kind"] == "ach" and (only is None or e["appid"] in only)]
    dated = [e for e in achs if e["t"]]
    undated = len(achs) - len(dated)
    out: dict = {"items": [], "n": len(achs), "undated": undated, "filter": [kind, value]}
    perfect = [e for e in ev if e["kind"] == "perfect" and (only is None or e["appid"] in only)]
    done = {e["appid"] for e in perfect}
    chapters = [_chapter(es, names, done) for es in split(dated)]

    def at(t):
        """The chapter a moment belongs to: the last one that had started by then."""
        found = None
        for c in chapters:
            if c["start"] > t:
                break
            found = c
        return found

    def mark(t, m):
        c = at(t) if t else None
        if c:
            c["marks"].append(m | {"t": t})

    nth = {m["appid"]: m["nth"] for m in miles if m["kind"] == "perfect"}
    for e in perfect:
        first = e.get("first") or 0
        days = (_day(e["t"]) - _day(first)).days + 1 if first and e["t"] else 0
        mark(
            e["t"],
            {"kind": "perfect", "appid": e["appid"], "name": e["name"], "n": e["n"], "days": days}
            | {"nth": nth.get(e["appid"], 0), "mastered": e.get("mastered", False)},
        )
    if only is None:
        # These count on Steam only, like everywhere else in Popped.
        steam = [e for e in achs if e["appid"] > 0]
        for i, e in enumerate(steam, 1):
            if e["t"] and (i in ROUND or i % 1000 == 0):
                mark(e["t"], {"kind": "round", "n": i, "a": _pic(e, names)})
        for s in streaks([e for e in steam if e["t"]]):
            mark(s["t"], {"kind": "streak"} | s)
        for m in miles:
            if m["kind"] in ("title", "badge", "look"):
                mark(m["t"], {k: v for k, v in m.items() if k != "t"})
        for c, m in _records(b, at):
            c["marks"].append(m)
        for i, c in enumerate(chapters):
            following = chapters[i + 1] if i + 1 < len(chapters) else None
            up = [
                r["level"]
                for r in reached
                if r["t"] >= c["start"] and (not following or r["t"] < following["start"])
            ]
            c["levels"] = [min(up) - 1, max(up)] if up else None
    for c in chapters:
        c["marks"].sort(key=lambda m: m["t"])

    loose = []
    for n in _notes(b) if only is None else []:
        t = _start(date.fromisoformat(n["date"]))
        c = at(t + DAY - 1)  # The whole day counts.
        if c and t <= c["end"] + BREAK_DAYS * DAY:
            c["notes"].append(n)
        else:
            loose.append({"kind": "note", "start": t} | n)
    for i, c in enumerate(chapters):
        gap = (_day(c["start"]) - _day(chapters[i - 1]["end"])).days if i else 0
        if gap >= BREAK_DAYS and only is None:
            out["items"].append({"kind": "break", "start": chapters[i - 1]["end"] + 1, "days": gap})
        out["items"].append(c)
    out["items"] = sorted(out["items"] + loose, key=lambda x: x["start"])
    genres = Counter()
    for s in b.all_summaries():
        if s["unlocked"]:
            genres.update(s.get("genres") or [])
    out["genres"] = sorted(g for g, _ in genres.most_common(30))
    out["tags"] = [
        {"id": t["id"], "name": t["name"]}
        for t in b.user.get("tag_defs") or []
        if any(t["id"] in v for v in (b.user.get("tags") or {}).values())
    ]
    return out


def unlocks(b, start: int, end: int, appid=0, kind="", value="", offset=0, limit=60) -> dict:
    """The unlocks in a stretch of the timeline, newest first."""
    ev, _, _, names = story(b)
    only = filter_games(b, kind, value)
    found = [
        e
        for e in reversed(ev)
        if e["kind"] == "ach"
        and start <= e["t"] <= end
        and (not appid or e["appid"] == appid)
        and (only is None or e["appid"] in only)
    ]
    return {"items": [_pic(e, names) for e in found[offset : offset + limit]], "total": len(found)}


def on_this_day(b, now: date | None = None) -> list[dict]:
    """What you did on this date in earlier years, newest year first."""
    now = now or date.today()
    ev, _, _, names = story(b)
    years: dict[int, dict] = {}

    def of(y):
        return years.setdefault(
            y, {"year": y, "ago": now.year - y, "ach": [], "done": [], "notes": []}
        )

    for e in ev:
        if not e["t"] or e["kind"] not in ("ach", "perfect"):
            continue
        d = _day(e["t"])
        if (d.month, d.day) != (now.month, now.day) or d.year >= now.year:
            continue
        if e["kind"] == "ach":
            of(d.year)["ach"].append(e)
        else:
            of(d.year)["done"].append(
                {"appid": e["appid"], "name": e["name"], "mastered": e.get("mastered", False)}
            )
    for n in _notes(b):
        d = date.fromisoformat(n["date"])
        if (d.month, d.day) == (now.month, now.day) and d.year < now.year:
            of(d.year)["notes"].append(n["text"])
    out = []
    for y in sorted(years, reverse=True):
        r = years[y]
        best = sorted(r["ach"], key=lambda e: e["pct"] if e["pct"] is not None else 101)
        r["n"], r["ach"] = len(best), [_pic(e, names) for e in best[:3]]
        out.append(r)
    return out


# ---------------- Your own notes ----------------
def _note(n) -> dict | None:
    if not isinstance(n, dict) or not isinstance(n.get("text"), str):
        return None
    text = re.sub(r"\s+", " ", n["text"]).strip()[:NOTE_LEN]
    day = str(n.get("date") or "")
    try:
        d = date.fromisoformat(day) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) else None
    except ValueError:
        d = None
    if not text or not d or not 1980 <= d.year <= date.today().year + 1:
        return None
    nid = str(n.get("id") or "")
    ok = re.fullmatch(r"[0-9a-f]{8}", nid)
    return {"id": nid if ok else secrets.token_hex(4), "date": day, "text": text}


def clean(u: dict) -> None:
    raw = u.get("timeline_notes")
    notes = (_note(n) for n in (raw if isinstance(raw, list) else [])[:NOTES])
    u["timeline_notes"] = [n for n in notes if n]


def _notes(b) -> list[dict]:
    return sorted(b.user.get("timeline_notes") or [], key=lambda n: n["date"])


class TimelineApi:
    _b: backend.Backend

    def timeline(self, kind="", value=""):
        return build(self._b, str(kind or ""), value)

    def timeline_unlocks(self, start, end, appid=0, kind="", value="", offset=0):
        return unlocks(
            self._b, int(start), int(end), int(appid or 0), str(kind or ""), value, int(offset or 0)
        )

    def on_this_day(self):
        return on_this_day(self._b)

    def timeline_note_save(self, nid, day, text):
        """Adds a note, or changes the one with this id."""
        n = _note({"id": nid, "date": day, "text": text})
        if not n:
            return {"ok": False, "message": "Pick a date and write something first."}
        if n["date"] > date.today().isoformat():
            return {"ok": False, "message": "That date is still to come. Pick today or earlier."}
        notes = self._b.user.setdefault("timeline_notes", [])
        old = next((i for i, x in enumerate(notes) if x["id"] == n["id"]), None)
        if old is not None:
            notes[old] = n
        elif len(notes) >= NOTES:
            return {"ok": False, "message": f"You can have {NOTES} notes. Remove one first."}
        else:
            notes.append(n)
        self._b.save_user()
        return {"ok": True, "note": n}

    def timeline_note_remove(self, nid):
        u = self._b.user
        u["timeline_notes"] = [n for n in u.get("timeline_notes") or [] if n["id"] != nid]
        self._b.save_user()
        return {"ok": True}
