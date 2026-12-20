"""LiveSplit splits files (.lss): segments, personal best, best segments and the attempt count.

Only reads. Icons come along when they're small PNG, JPEG or GIF pictures: LiveSplit keeps them as
a .NET serialised bitmap in base64, with the picture's own bytes inside, which is all Popped takes.
"""

from __future__ import annotations

import base64
import re
import xml.etree.ElementTree as ET

MOST_BYTES = 12 * 1024 * 1024
ICON_MOST = 12 * 1024  # One icon, as base64.
ICONS_MOST = 200 * 1024  # All icons of a run together.
DAY = 24 * 3600 * 1000
TIME = re.compile(r"^(?:(\d+)\.)?(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?$")
PICS = ((b"\x89PNG\r\n\x1a\n", b"IEND\xaeB`\x82", "png"), (b"\xff\xd8\xff", b"\xff\xd9", "jpeg"), (b"GIF8", b"\x00;", "gif"))


class NotSplits(ValueError):
    pass


def ms(text) -> int:
    """LiveSplit's time text ("1.02:03:04.5670000", days optional) in milliseconds; 0 when there's none."""
    m = TIME.match((text or "").strip())
    if not m:
        return 0
    d, h, mi, s, frac = m.groups()
    total = ((int(d or 0) * 24 + int(h)) * 60 + int(mi)) * 60 + int(s)
    return min(100 * DAY, total * 1000 + int((frac or "0").ljust(3, "0")[:3]))


def icon(text) -> str:
    """The picture inside a LiveSplit icon, as a data: address, or "" when there's none or it's big."""
    text = re.sub(r"\s+", "", text or "")
    if not text or len(text) > 400_000:
        return ""
    try:
        raw = base64.b64decode(text, validate=True)
    except ValueError:
        return ""
    for start, end, kind in PICS:
        at = raw.find(start)
        if at < 0:
            continue
        stop = raw.find(end, at)
        if stop < 0:
            continue
        pic = raw[at : stop + len(end)]
        out = base64.b64encode(pic).decode()
        return f"data:image/{kind};base64,{out}" if len(out) <= ICON_MOST else ""
    return ""


def _time(el, timing: str) -> int:
    if el is None:
        return 0
    return ms(el.findtext("GameTime" if timing == "game" else "RealTime"))


def seg_name(raw) -> str:
    """A segment's name without LiveSplit's subsplit marks: "-Area 1" and "{Act 1}Hornet"."""
    name = (raw or "").strip()
    name = re.sub(r"^\{[^}]*\}\s*", "", name) if not re.fullmatch(r"\{[^}]*\}", name) else name[1:-1]
    return name.lstrip("-").strip()[:60]


def parse(text: str) -> dict:
    """A run from a .lss file: {name, game, cat, timing, attempts, segs [{name, icon, pb, gold, sum, n}]}."""
    if not isinstance(text, str) or not text.strip():
        raise NotSplits("This file is empty.")
    if len(text.encode("utf-8", "ignore")) > MOST_BYTES:
        raise NotSplits("This file is too big for a splits file.")
    if "<!ENTITY" in text or "<!DOCTYPE" in text:
        raise NotSplits("This doesn't look like a LiveSplit splits file.")
    try:
        root = ET.fromstring(text.lstrip("\ufeff"))
    except ET.ParseError:
        raise NotSplits("This doesn't look like a LiveSplit splits file.") from None
    if root.tag != "Run" or root.find("Segments") is None:
        raise NotSplits("This doesn't look like a LiveSplit splits file.")
    segs_el = root.find("Segments").findall("Segment")
    if not segs_el:
        raise NotSplits("This splits file has no segments.")
    # Real time, unless the file only has game time.
    pb_of = lambda s, t: _time(next((x for x in s.iter("SplitTime") if x.get("name") == "Personal Best"), None), t)  # noqa: E731
    timing = "real" if any(pb_of(s, "real") for s in segs_el) or not any(pb_of(s, "game") for s in segs_el) else "game"
    segs, icons = [], 0
    for s in segs_el[:200]:
        pb = pb_of(s, timing)
        gold = _time(s.find("BestSegmentTime"), timing)
        times = [_time(t, timing) for t in (s.find("SegmentHistory") or [])]
        times = [t for t in times if t > 0]
        pic = icon(s.findtext("Icon"))
        if icons + len(pic) > ICONS_MOST:
            pic = ""
        icons += len(pic)
        segs.append({"name": seg_name(s.findtext("Name")), "icon": pic, "pb": pb, "gold": gold,
                     "sum": sum(times), "n": len(times)})
    # A personal best only counts when every split has a time.
    if not all(x["pb"] for x in segs):
        for x in segs:
            x["pb"] = 0
    try:
        attempts = int(root.findtext("AttemptCount") or 0)
    except ValueError:
        attempts = 0
    return {
        "game": (root.findtext("GameName") or "").strip()[:80],
        "cat": (root.findtext("CategoryName") or "").strip()[:60],
        "timing": timing,
        "attempts": max(0, min(10**6, attempts)),
        "segs": segs,
    }
