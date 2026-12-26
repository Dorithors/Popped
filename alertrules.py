"""Your rules for alerts: Windows or only in Popped, quiet hours, and which games and friends count."""

from __future__ import annotations

import re
from datetime import datetime

MODES = ("off", "app", "windows")
KINDS = {
    "sales": ("pick", "sale"),
    "friends": ("tracked", "pick", "friends"),
    "unobtainable": ("tracked", "pick"),
    "added": ("pick",),
    "patches": ("pick",),  # Without a rule: the games you track.
    "events": ("tracked", "pick"),
    "challenges": (),
    "deadlines": (),
    "bells": (),  # Steam sales you rang the bell for.
    "streak": (),
}
DEFAULTS = {
    "hours": False,
    "from": "22:00",
    "to": "08:00",
    "days": "all",  # "all", "weekdays" or "weekend".
    "playing": False,  # Also wait while a game runs.
    "later": True,  # Tell you afterwards what you missed.
    "kinds": {},  # {kind: {"games", "appids", "friends", "sale", "always"}}
}


def modes(alerts) -> dict:
    """Up to 0.3.4 an alert was on or off. Now it also says where it shows."""
    alerts = alerts if isinstance(alerts, dict) else {}
    words = {True: "windows", False: "off"}
    return {k: words[v] if isinstance(v, bool) else v for k, v in alerts.items()}


def clean_mode(value, normal: str) -> str:
    return value if value in MODES else normal


def ids(value, most: int) -> list[int]:
    value = value if isinstance(value, list) else []
    return list(dict.fromkeys(v for v in value if type(v) is int and v > 0))[:most]


def clean(value) -> dict:
    value = value if isinstance(value, dict) else {}
    out = {**DEFAULTS, "kinds": {}}
    for key in ("hours", "playing", "later"):
        if isinstance(value.get(key), bool):
            out[key] = value[key]
    for key in ("from", "to"):
        if re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(value.get(key))):
            out[key] = value[key]
    if value.get("days") in ("all", "weekdays", "weekend"):
        out["days"] = value["days"]
    kinds = value.get("kinds")
    for kind, rule in (kinds if isinstance(kinds, dict) else {}).items():
        can = KINDS.get(kind)
        if can is None or not isinstance(rule, dict):
            continue
        tidy: dict = {}
        if rule.get("games") in ("tracked", "pick") and rule["games"] in can:
            tidy["games"] = rule["games"]
        if "pick" in can and ids(rule.get("appids"), 500):
            tidy["appids"] = ids(rule["appids"], 500)
        friends = rule.get("friends") if isinstance(rule.get("friends"), list) else []
        friends = [f for f in friends if re.fullmatch(r"\d{17}", str(f))]
        if "friends" in can and friends:
            tidy["friends"] = list(dict.fromkeys(map(str, friends)))[:300]
        if "sale" in can and type(rule.get("sale")) is int and 0 < rule["sale"] <= 100:
            tidy["sale"] = rule["sale"]
        if rule.get("always") is True:
            tidy["always"] = True
        if tidy:
            out["kinds"][kind] = tidy
    return out


def rule(b, kind: str) -> dict:
    return b.settings["alert_rules"]["kinds"].get(kind) or {}


def wants(b, kind: str, appid=None, friend=None) -> bool:
    """Does this game and this friend count for this alert?"""
    mine = rule(b, kind)
    if friend is not None and mine.get("friends") and str(friend) not in mine["friends"]:
        return False
    if appid is None or not mine.get("games"):
        return True
    chosen = mine.get("appids") or []
    if mine["games"] == "tracked":
        chosen = b.user.get("tracked") or []
    return int(appid) in chosen


def quiet_hours(rules: dict, now: datetime | None = None) -> bool:
    """Is it quiet now? A night belongs to the day it starts on."""
    if not rules["hours"]:
        return False
    now = now or datetime.now()
    time, start, end = f"{now:%H:%M}", rules["from"], rules["to"]
    day = now.weekday()
    if start == end:
        inside = True  # The whole day.
    elif start < end:
        inside = start <= time < end
    else:  # Past midnight.
        inside = time >= start or time < end
        if time < end:
            day = (day - 1) % 7
    weekend = day >= 5
    return inside and rules["days"] in ("all", "weekend" if weekend else "weekdays")


def waiting(b) -> bool:
    """Notifications wait now: quiet hours, or a game runs and you don't want them then."""
    rules = b.settings["alert_rules"]
    if quiet_hours(rules):
        return True
    if not rules["playing"]:
        return False
    import notifier

    return notifier.playing()
