"""Steam sales, Next Fest and themed fests for the calendar.

The dates come from Steam's public page for developers (no sign-in), read once a day.
`user.sale_bells` {event id: "start" or "end"}: the ones you want to hear about.
"""

from __future__ import annotations

import html
import re
import time
from datetime import datetime, timedelta, timezone

import backend
import feeds

DAY = 86400
PAGE = "https://partner.steamgames.com/doc/marketing/upcoming_events"
KEY = "salecal:"
MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
OFF = re.compile(r"cancel+ed|postponed", re.I)
END_SOON = 2 * DAY  # The reminder before a sale ends.


def text(markup: str) -> str:
    words = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", markup))).strip()
    return re.sub(r" ([.,!?])", r"\1", words)


def pacific(year: int, month: int, day: int) -> int:
    """10 AM in Seattle that day, when Steam's sales start and end."""

    def sunday(m: int, n: int) -> int:
        first = datetime(year, m, 1).weekday()
        return 1 + (6 - first) % 7 + 7 * (n - 1)

    summer = (3, sunday(3, 2)) <= (month, day) < (11, sunday(11, 1))
    at = datetime(year, month, day, 10, tzinfo=timezone(timedelta(hours=-7 if summer else -8)))
    return int(at.timestamp())


def one_date(words: str) -> tuple[int | None, int | None, int | None]:
    """(year, month, day) of "17 December, 2026", "Feb 22" or "21, 2027"; None when it's missing."""
    year = re.search(r"\b(20\d\d)\b", words)
    month = re.search(r"\b(" + "|".join(MONTHS) + r")[a-z]*\b", words, re.I)
    day = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\b", words)
    return (
        int(year[1]) if year else None,
        MONTHS.index(month[1].lower()) + 1 if month else None,
        int(day[1]) if day else None,
    )


def dates(first: str, last: str, year: int | None = None) -> tuple[int, int] | None:
    """Start and end. The end's year and the start's month fill in for each other."""
    y1, m1, d1 = one_date(first)
    y2, m2, d2 = one_date(last)
    m1, m2 = m1 or m2, m2 or m1
    if not (m1 and m2 and d1 and d2):
        return None
    if y1 is None and y2 is None:
        y1 = year
    if y2 is None and y1 is not None:
        y2 = y1 + (m2 < m1)
    if y1 is None and y2 is not None:
        y1 = y2 - (m2 < m1)
    if y1 is None or y2 is None:
        return None
    try:
        start, end = pacific(y1, m1, d1), pacific(y2, m2, d2)
    except ValueError:
        return None
    return (start, end) if 0 < end - start < 60 * DAY else None


def event(kind: str, name: str, span: tuple[int, int], about: str = "", off=False) -> dict:
    day = datetime.fromtimestamp(span[0], timezone.utc)
    when = day.strftime("%Y-%m") if kind == "next" else str(day.year)
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60]
    return {
        "id": f"{kind}:{slug}:{when}",
        "kind": kind,  # "season", "next" or "fest".
        "name": name[:80],
        "start": span[0],
        "end": span[1],
        "about": about[:300],
        "off": bool(off),
    }


def parse(page: str) -> list[dict]:
    """Every sale and fest with a date on Steam's page."""
    found = {}
    for heading in re.findall(r"<h\d[^>]*>([\s\S]*?)</h\d>", page):
        parts = [p.strip() for p in text(heading).split("|")]
        if len(parts) < 2:
            continue
        name = parts[0]
        kind = "next" if "next fest" in name.lower() else "season" if "sale" in name.lower() else ""
        ends = re.split(r"\s*[-\u2013\u2014]\s*", parts[1])
        span = dates(ends[0], ends[1]) if kind and len(ends) == 2 else None
        if span:
            off = OFF.search(" ".join(parts[2:])) or re.search(r"<(s|strike|del)\b", heading)
            e = event(kind, name, span, off=off)
            found[e["id"]] = e
    for year, table in re.findall(
        r"<h\d[^>]*>(?:<[^>]+>|\s)*(20\d\d)\s+Fests[\s\S]*?</h\d>\s*<table[^>]*>([\s\S]*?)</table>",
        page,
    ):
        for line in re.findall(r"<tr[^>]*>([\s\S]*?)</tr>", table):
            cells = re.findall(r"<td[^>]*>([\s\S]*?)</td>", line)
            ends = re.split(r"<br\s*/?>|\s[-\u2013\u2014]\s", cells[0]) if len(cells) > 1 else []
            span = dates(text(ends[0]), text(ends[1]), int(year)) if len(ends) == 2 else None
            if not span or not text(cells[1]):
                continue
            about = re.sub(r"\s*More info\s*\.?\s*$", "", text(cells[-1])) if len(cells) > 2 else ""
            off = OFF.search(text(line)) or re.search(r"<(s|strike|del)\b", cells[1])
            name = re.sub(r"\s*\(?cancel+ed\)?\s*", "", text(cells[1]), flags=re.I)
            e = event("fest", name, span, about, off)
            found[e["id"]] = e
    return sorted(found.values(), key=lambda e: e["start"])


def events() -> dict:
    """{items, error}. A sale that's on stays, also when Steam already took it off the page."""

    def build():
        items = parse(feeds.get_page(PAGE, {"l": "english"}))
        if not items:
            raise RuntimeError("Something went wrong when loading Steam's sale dates.")
        now, names = time.time(), {e["id"] for e in items}
        old = (feeds.load().get(KEY) or {}).get("items") or []
        items += [
            e
            for e in old
            if e["id"] not in names and e["start"] < now and e["end"] > now - 60 * DAY
        ]
        return {"items": sorted(items, key=lambda e: e["start"])}

    return feeds.cached(KEY, "day", build)


def on_sale(b) -> int:
    """How many games on your wishlist have a discount."""
    return sum(1 for i in b.wishlist.get("items") or [] if i.get("discount"))


def view(b) -> dict:
    saved = events()
    bells = b.user.get("sale_bells") or {}
    items = [{**e, "bell": e["id"] in bells} for e in saved.get("items") or [] if not e["off"]]
    return {"items": items, "wished": on_sale(b), "error": saved.get("error") or ""}


def clean(u: dict) -> None:
    raw = u.get("sale_bells")
    raw = raw if isinstance(raw, dict) else {}
    u["sale_bells"] = {
        k: v
        for k, v in list(raw.items())[:100]
        if v in ("start", "end")
        and re.fullmatch(r"(season|next|fest):[a-z0-9-]{1,60}:[\d-]{4,7}", k)
    }


def ring(b, eid: str, on: bool) -> dict:
    """Turns an event's bell on or off. For one that's already on, it rings before the end."""
    now = time.time()
    e = next((x for x in events().get("items") or [] if x["id"] == eid and not x["off"]), None)
    bells = b.user.setdefault("sale_bells", {})
    if not on:
        bells.pop(str(eid), None)
    elif not e or e["end"] - END_SOON <= now:
        return {
            "ok": False,
            "message": "This one is almost over, so there's nothing to remind you of.",
        }
    else:
        bells[e["id"]] = "end" if e["start"] <= now else "start"
    b.save_user()
    return {"ok": True}


def due(b) -> list[dict]:
    """Bells that ring now: {title, text, route}. Each one rings once."""
    bells = b.user.get("sale_bells") or {}
    if not bells:
        return []
    now, out, gone = time.time(), [], []
    known = {e["id"]: e for e in events().get("items") or []}
    for eid, when in list(bells.items()):
        e = known.get(eid)
        if not e:
            continue  # Steam's page may be back tomorrow.
        if e["end"] <= now or e["off"]:
            gone.append(eid)
            continue
        if now < (e["start"] if when == "start" else e["end"] - END_SOON):
            continue
        gone.append(eid)
        out.append({**e, "when": when})
    if gone:
        for eid in gone:
            bells.pop(eid, None)
        b.save_user()
    return out


class SalesApi:
    _b: "backend.Backend"

    def steam_sales(self):
        """Steam's sales and fests, and how many wishlist games are on sale."""
        return view(self._b)

    def sale_bell(self, eid, on=True):
        return ring(self._b, str(eid), bool(on))
