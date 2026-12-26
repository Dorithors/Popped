"""Windows notifications: wishlist sales, friends, the streak reminder, patch notes, deadlines, events and challenges.
The first check of each kind only saves what it sees, so you don't get old news.
"""

from __future__ import annotations

import threading
import time
from datetime import date, datetime

import alertrules
import backend
import challenges
import forecast
import salecal

ALERTS_FILE = backend.DATA / "alerts.json"
DEFAULTS = backend.DEFAULT_SETTINGS["alerts"]
HOUR, DAY = 3600, 86400
# An alert's kind in the history → its setting.
SETTING = {
    "sale": "sales",
    "friend": "friends",
    "patch": "patches",
    "deadline": "deadlines",
    "event": "events",
    "bell": "bells",
    "challenge": "challenges",
}


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def past(hour: int, minute: int = 0) -> bool:
    """Is it later than this time today?"""
    now = datetime.now()
    return now >= now.replace(hour=hour, minute=minute, second=0, microsecond=0)


class Alerts:
    def __init__(self, app, notify):
        self.app = app
        self.notify = notify
        self.data = backend.load_json(ALERTS_FILE, {})
        self.data.setdefault("history", [])
        self.state = self.data.setdefault("state", {})
        self.last_run: dict[str, float] = {}
        self.lock = threading.Lock()
        # Each check and how often it runs.
        self.checks = {
            "streak": (self.check_streak, 60),
            "deadlines": (self.check_deadlines, 5 * 60),
            "events": (self.check_events, 6 * HOUR),
            "bells": (self.check_bells, 10 * 60),
            "challenges": (self.check_challenges, 30 * 60),
            "patches": (self.check_patches, 3 * HOUR),
            "sales": (self.check_sales, 6 * HOUR),
            "friends": (self.check_friends, 6 * HOUR),
            "unobtainable": (self.check_unobtainable, 6 * HOUR),
            "added": (self.check_added, 60),
        }

    @property
    def settings(self) -> dict:
        return {**DEFAULTS, **(self.app.settings.get("alerts") or {})}

    def save(self):
        with self.lock:
            backend.save_json(ALERTS_FILE, self.data)

    def push(self, kind: str, title: str, text: str, route: str = "", quiet: bool = False):
        """Saves the alert and shows it in Windows, if your rules say so.

        `quiet`: Popped shows its own message for it. `new` in the history: you haven't seen it
        yet, so the bell in Popped shows it. `held`: the notification waits for a better moment.
        """
        entry = {"t": time.time(), "kind": kind, "title": title, "text": text, "route": route}
        self.data["history"].insert(0, entry)
        del self.data["history"][100:]
        setting = SETTING.get(kind, kind)
        if kind != "test" and not quiet:
            entry["new"] = True
            if self.settings.get(setting) == "windows" and not self.app.settings.get("quiet"):
                always = alertrules.rule(self.app, setting).get("always")
                if not always and alertrules.waiting(self.app):
                    entry["held"] = True
                elif self.tell(title, text, route):
                    entry.pop("new")
        elif kind == "test":
            self.tell(title, text, route)
        self.save()

    def tell(self, title: str, text: str, route: str) -> bool:
        try:
            return self.notify(title, text, route) is not False
        except Exception:  # noqa: BLE001
            return False

    def fresh(self) -> int:
        """Alerts you haven't seen yet, for the bell. Quiet mode: none."""
        if self.app.settings.get("quiet"):
            return 0
        return sum(1 for x in self.data["history"] if x.get("new"))

    def seen(self):
        for x in self.data["history"]:
            x.pop("new", None)
            x.pop("held", None)
        self.save()

    def tell_held(self):
        """Quiet hours are over: one notification for everything that waited."""
        held = [x for x in self.data["history"] if x.get("held")]
        if not held or alertrules.waiting(self.app):
            return
        for x in held:
            x.pop("held")
        quiet = self.app.settings.get("quiet")
        if self.app.settings["alert_rules"]["later"] and not quiet:
            if len(held) == 1:
                x = held[0]
                if self.tell(x["title"], x["text"], x["route"]):
                    x.pop("new", None)
            else:
                names = ", ".join(x["title"] for x in held[:3])
                more = f" and {len(held) - 3} more" if len(held) > 3 else ""
                self.tell(f"You missed {len(held)} alerts", names + more, "#/settings/alerts")
        self.save()

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name="alerts").start()
        return self

    def loop(self):
        time.sleep(45)  # Let startup settle first.
        while True:
            try:
                self.tell_held()
            except Exception:  # noqa: BLE001
                pass
            for kind, (check, every) in self.checks.items():
                if (
                    self.settings.get(kind) in (None, False, "off")
                    or time.time() - self.last_run.get(kind, 0) < every
                ):
                    continue
                self.last_run[kind] = time.time()
                try:
                    check()
                except Exception:  # noqa: BLE001  One failing check never stops the others.
                    pass
            time.sleep(60)

    def check_streak(self):
        today = date.today().isoformat()
        if self.state.get("streak_day") == today:
            return
        hour, minute = (self.settings.get("streak_time") or "20:00").split(":")
        if not past(int(hour), int(minute)):
            return
        self.state["streak_day"] = today
        streak = self.app.streaks()
        if streak["current"] and streak.get("last") != today:
            self.push(
                "streak",
                f"Keep your {streak['current']}-day streak going",
                "You haven't unlocked an achievement today. Unlock one before midnight to keep your streak.",
                "#/next",
            )
        else:
            self.save()

    def check_sales(self):
        app = self.app
        wishlist = app.wishlist
        if (
            time.time() - (wishlist.get("refreshed_at") or 0) > 20 * HOUR
            and not wishlist.get("running")
            and self.app.settings.get("key")
        ):
            self.app._refresh_wishlist()
            wishlist = self.app.wishlist
        items = wishlist.get("items") or []
        if not items or wishlist.get("error"):
            return  # A failed or empty refresh doesn't mean nothing is on sale.
        discounts = {str(i["appid"]): int(i.get("discount") or 0) for i in items}
        before = self.state.get("sale")
        self.state["sale"] = discounts
        self.save()
        if before is None:
            return
        least = alertrules.rule(app, "sales").get("sale", 0)
        new = [
            i
            for i in items
            if discounts[str(i["appid"])] > before.get(str(i["appid"]), 0)
            and discounts[str(i["appid"])] >= least
            and alertrules.wants(app, "sales", i["appid"])
        ]
        if not new:
            return
        hours = {i["appid"]: self.app.time_100(i["appid"])[0] for i in new}
        new.sort(key=lambda i: hours[i["appid"]] or 999)
        if len(new) == 1:
            game, h = new[0], hours[new[0]["appid"]]
            self.push(
                "sale",
                f"{game['name']} is {game['discount']}% off",
                f"On your wishlist · {game.get('price', '')}{f' · about {round(h)} h to 100%' if h else ''}",
                f"#/app/{game['appid']}",
            )
        else:
            names = ", ".join(f"{i['name']} -{i['discount']}%" for i in new[:4])
            self.push(
                "sale",
                f"{len(new)} wishlist games on sale",
                names + (" and more" if len(new) > 4 else ""),
                "#/wishlist",
            )

    def check_friends(self):
        app = self.app
        if not app.settings.get("friends", {}).get("enabled") or not app.settings.get("key"):
            return
        if time.time() - (
            app.friends.get("refreshed_at") or 0
        ) > 20 * HOUR and not app.friend_progress.get("running"):
            app._refresh_friends()
        friends = app.friends.get("friends", [])
        counts = {
            f["steamid"]: {appid: len(got) for appid, got in (f.get("games") or {}).items()}
            for f in friends
        }
        before = self.state.get("friends")
        self.state["friends"] = counts
        self.save()
        if before is None:
            return
        games = {str(g["appid"]): g for g in app.lib.get("games", [])}
        mine = {appid: sum(a["achieved"] for a in g["achievements"]) for appid, g in games.items()}
        names = {f["steamid"]: f["name"] for f in friends}
        sent = 0
        for steamid, theirs in counts.items():
            for appid, n in theirs.items():
                game, old = games.get(appid), (before.get(steamid) or {}).get(appid)
                if not game or old is None or n <= old or sent >= 4:
                    continue
                if not alertrules.wants(app, "friends", appid, steamid):
                    continue
                who, have, total = (
                    names.get(steamid, "A friend"),
                    mine.get(appid, 0),
                    game["total_ach"],
                )
                if n >= total > old:
                    self.push(
                        "friend",
                        f"{who} perfected {game['name']}",
                        f"All {total} achievements. You have {have}.",
                        f"#/friend/{steamid}",
                    )
                elif n > have >= old:
                    self.push(
                        "friend",
                        f"{who} overtook you in {game['name']}",
                        f"{n} vs your {have} of {total} achievements.",
                        f"#/game/{appid}",
                    )
                else:
                    continue
                sent += 1

    def check_patches(self):
        seen = self.state.setdefault("patch", {})
        first = not seen
        rule = alertrules.rule(self.app, "patches")
        games = self.app.user.get("tracked", [])
        if rule.get("games") == "pick":
            games = rule.get("appids") or []
        for appid in list(games)[:30]:
            news = backend.steam_get(
                "ISteamNews/GetNewsForApp/v2/",
                {
                    "appid": appid,
                    "count": 8,
                    "maxlength": 1,
                    "feeds": "steam_community_announcements",
                },
            )
            patches = [
                n
                for n in ((news or {}).get("appnews") or {}).get("newsitems", [])
                if "patchnotes" in (n.get("tags") or [])
            ]
            if not patches:
                continue
            latest = max(patches, key=lambda n: n.get("date", 0))
            if seen.get(str(appid)) == latest["gid"]:
                continue
            known = str(appid) in seen
            seen[str(appid)] = latest["gid"]
            if known and not first and time.time() - latest.get("date", 0) < 7 * DAY:
                name = (self.app._games_by_id.get(appid) or {}).get("name", "One of your games")
                self.push(
                    "patch",
                    f"{name} got an update",
                    latest.get("title", "New patch notes"),
                    f"#/game/{appid}",
                )
        self.save()

    def check_unobtainable(self):
        """An achievement you still need in a game you're hunting can't be unlocked any more
        (Steam Hunters, saved by the refresh)."""
        app = self.app
        if not app.settings.get("steamhunters", True):
            return
        seen = self.state.get("unob")
        first = seen is None
        seen = self.state.setdefault("unob", {})
        recent = time.time() - 60 * DAY
        for g in app.lib.get("games", []):
            appid = g["appid"]
            got = sum(a["achieved"] for a in g["achievements"])
            hunting = appid in (alertrules.rule(app, "unobtainable").get("appids") or [])
            hunting = (
                hunting
                or appid in app.user.get("tracked", [])
                or (got and got < g["total_ach"] and g.get("last_played", 0) > recent)
            )
            unob = set(app.unobtainable(appid))
            known = set(seen.get(str(appid)) or [])
            if unob:
                seen[str(appid)] = sorted(unob)
            else:
                seen.pop(str(appid), None)
            new = [a for a in g["achievements"] if a["api"] in unob - known and not a["achieved"]]
            if first or not hunting or not new:
                continue
            if not alertrules.wants(app, "unobtainable", appid):
                continue
            names = ", ".join(a["name"] for a in new[:2]) + (
                f" and {len(new) - 2} more" if len(new) > 2 else ""
            )
            self.push(
                "unobtainable",
                f"{g['name']}: {plural(len(new), 'achievement')} can't be unlocked any more",
                f"{names}. Steam Hunters lists {'it' if len(new) == 1 else 'them'} as unobtainable.",
                f"#/game/{appid}",
            )
        self.save()

    def check_deadlines(self):
        """N days before a deadline and on the day itself, from 9:00."""
        if not past(9):
            return
        sent_for = self.state.setdefault("deadlines", {})
        for d in forecast.deadlines(self.app):
            if d.get("done") or d.get("met"):
                continue
            days_left = (date.fromisoformat(d["date"]) - date.today()).days
            what = d["title"] or (
                f"{d['ach']} ({d['game']})" if d.get("ach") else d.get("game") or "Your deadline"
            )
            route = f"#/game/{d['appid']}" if d.get("appid") else "#/calendar"
            sent = sent_for.setdefault(d["id"], [])
            if days_left == 0 and "day" not in sent:
                sent.append("day")
                self.push(
                    "deadline",
                    f"Deadline today: {what}",
                    d.get("note") or "Today is the day you set for this.",
                    route,
                )
            elif 0 < days_left <= (d.get("remind") or 0) and "early" not in sent:
                sent.append("early")
                due = forecast.fmt_day(datetime.fromisoformat(d["date"]).timestamp())
                self.push(
                    "deadline",
                    f"{what}: {plural(days_left, 'day')} left",
                    d.get("note") or f"Your deadline is {due}.",
                    route,
                )
        live = {d["id"] for d in self.app.user.get("deadlines", [])}
        gone = [k for k in sent_for if k not in live]
        for k in gone:
            sent_for.pop(k)
        if gone:
            self.save()

    def check_events(self):
        """An event starts in a game you're hunting, or ends within 2 days while you have seasonal achievements left."""
        first = "events" not in self.state
        seen = self.state.setdefault("events", {})
        now = time.time()
        for e in forecast.events(self.app):
            if not e["start"] <= now < e["end"]:
                continue
            sent = seen.setdefault(f"{e['appid']}:{e['start']}:{e['title'][:40]}", [])
            route = f"#/game/{e['appid']}"
            mute = first or not alertrules.wants(self.app, "events", e["appid"])
            left = (
                f" You have {plural(e['seasonal'], 'seasonal achievement')} left there."
                if e.get("seasonal")
                else ""
            )
            ends = forecast.fmt_day(e["end"])
            if "start" not in sent:
                sent.append("start")
                if not mute:
                    self.push(
                        "event",
                        f"Event on now in {e['game']}",
                        f"{e['title']}, until {ends}.{left}",
                        route,
                    )
            if e.get("seasonal") and e["end"] - now < 2 * DAY and "ending" not in sent:
                sent.append("ending")
                if not mute:
                    self.push(
                        "event",
                        f"{e['game']}: event ends {ends}",
                        f"{e['title']} is almost over.{left}",
                        route,
                    )
        for old in [k for k in seen if float(k.split(":")[1]) < now - 90 * DAY]:
            seen.pop(old)
        self.save()

    def check_bells(self):
        """A Steam sale or fest you rang the bell for starts, or is almost over."""
        for e in salecal.due(self.app):
            wishlist = self.app.wishlist
            season = e["kind"] == "season"
            # Prices from before the sale say nothing.
            if (
                season
                and (wishlist.get("refreshed_at") or 0) < e["start"] + HOUR
                and not wishlist.get("running")
                and self.app.settings.get("key")
            ):
                self.app._refresh_wishlist()
            n = salecal.on_sale(self.app) if season else 0
            ends = forecast.fmt_day(e["end"])
            text = (
                f"{plural(n, 'game')} on your wishlist {'is' if n == 1 else 'are'} on sale. "
                if n
                else ""
            )
            text += f"It runs until {ends}." if e["when"] == "start" else "Last chance!"
            self.push(
                "bell",
                f"{e['name']} is on!" if e["when"] == "start" else f"{e['name']} ends {ends}",
                text,
                "#/wishlist" if n else "#/store/list/demos" if e["kind"] == "next" else "#/store",
            )

    def check_added(self):
        """A game you finished got new achievements (found by the refresh)."""
        app = self.app
        new = [x for x in app.user.get("added") or [] if not x.get("told")]
        if not new:
            return
        for x in new:
            x["told"] = True
        app.save_user()
        # Popped shows its own message, so only with the window hidden, and only if you want it.
        quiet = self.settings["added"] != "windows" or bool(
            app.ui_hooks.get("visible", lambda: False)()
        )
        for x in new:
            self.push(
                "added",
                f"{x['game']} got {plural(x['n'], 'new achievement')}!",
                "It's not at 100% any more. Time to get it back!",
                f"#/game/{x['appid']}",
                quiet=quiet,
            )

    def check_challenges(self):
        """Monday from 9:00: last week's results. Anytime: a race was won."""
        app = self.app
        if not app.settings.get("key") or not (
            app.friends.get("all") or app.friends.get("friends")
        ):
            return
        this_week = challenges.week_bounds()[2]
        if (
            date.today().weekday() == 0
            and past(9)
            and self.state.get("challenge_week") != this_week
        ):
            self.state["challenge_week"] = this_week
            self.week_results(challenges.week(app, -1))
        won = self.state.setdefault("races_won", [])
        for race in challenges.races(app):
            winner = race.get("winner")
            if winner and race["id"] not in won:
                won.append(race["id"])
                who = "You" if winner.get("me") else winner["name"]
                self.push(
                    "challenge",
                    f"{who} won the race to 100%",
                    f"{race['name']}: first to unlock every achievement.",
                    "#/challenges",
                )
        del won[:-50]
        self.save()

    def week_results(self, week: dict):
        board = [r for r in week["most"] if r["count"]]
        if not board:
            return
        top = board[0]
        place = next((i for i, r in enumerate(board) if r.get("me")), None)
        text = f"{top['count']} achievements"
        if place:
            text += f"; you were #{place + 1} with {board[place]['count']}"
        if week["rarest"]:
            rarest = week["rarest"][0]
            text += f". Rarest: {rarest['best']['name']} ({rarest['best']['pct']}%) by {'you' if rarest.get('me') else rarest['name']}"
        who = "You" if top.get("me") else top["name"]
        self.push("challenge", f"{who} won last week's challenge", text + ".", "#/challenges")

    def test(self):
        self.push(
            "test",
            "Notifications are working!",
            "This is how alerts look. You can change them in Settings › Alerts.",
            "#/settings/alerts",
        )


# What the UI calls.
class AlertsApi:
    """What the UI calls: alerts."""

    _b: backend.Backend

    # Alerts and the tray.
    def alerts(self):
        a = self._b.ui_hooks.get("alerts")
        return {"history": (a.data["history"] if a else [])[:50], "running": bool(a)}

    def alerts_seen(self):
        a = self._b.ui_hooks.get("alerts")
        if a:
            a.seen()
        return True

    def test_alert(self):
        a = self._b.ui_hooks.get("alerts")
        if not a:
            return {"ok": False, "message": "Notifications only work in the app."}
        a.test()
        return {"ok": True}
