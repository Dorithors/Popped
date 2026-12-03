"""Windows notifications for things that happen while you're not looking: wishlist sales, a friend
perfecting or overtaking you on a shared game, an evening streak reminder, and patch notes for tracked
games. Each check runs on its own schedule in one background thread of the main app. The first check
of each kind only records what it sees, so you aren't flooded with old news.

data/alerts.json: {"history": [newest first], "state": {...what was already seen...}}
"""
from __future__ import annotations

import threading
import time
from datetime import date, datetime

import backend

F_ALERTS = backend.DATA / "alerts.json"
DEFAULTS = {"sales": True, "friends": True, "streak": True, "patches": True, "deadlines": True, "events": True, "challenges": True, "streak_time": "20:00"}
EVERY = {"sales": 6 * 3600, "friends": 6 * 3600, "patches": 3 * 3600, "streak": 60, "deadlines": 300, "events": 6 * 3600, "challenges": 1800}


class Alerts:
    def __init__(self, b, notify):
        self.b, self.notify = b, notify          # notify(title, text, route) shows a Windows notification
        self.data = backend.load_json(F_ALERTS, {"history": [], "state": {}})
        self.data.setdefault("history", [])
        self.data.setdefault("state", {})
        self.last_run: dict[str, float] = {}
        self._lock = threading.Lock()

    @property
    def cfg(self) -> dict:
        return {**DEFAULTS, **(self.b.settings.get("alerts") or {})}

    def save(self):
        with self._lock:
            backend.save_json(F_ALERTS, self.data)

    def push(self, kind: str, title: str, text: str, route: str = ""):
        self.data["history"].insert(0, {"t": time.time(), "kind": kind, "title": title, "text": text, "route": route})
        del self.data["history"][100:]
        self.save()
        try:
            self.notify(title, text, route)
        except Exception:  # noqa: BLE001
            pass

    # ---------------- loop ----------------
    def start(self):
        threading.Thread(target=self._loop, daemon=True, name="alerts").start()
        return self

    def _loop(self):
        time.sleep(45)   # let startup (and its auto refresh) settle first
        while True:
            for kind, fn in (("streak", self.check_streak), ("deadlines", self.check_deadlines), ("events", self.check_events), ("challenges", self.check_challenges),
                             ("patches", self.check_patches),
                             ("sales", self.check_sales), ("friends", self.check_friends)):
                if not self.cfg.get(kind) or time.time() - self.last_run.get(kind, 0) < EVERY[kind]:
                    continue
                self.last_run[kind] = time.time()
                try:
                    fn()
                except Exception:  # noqa: BLE001  one failing check never stops the others
                    pass
            time.sleep(60)

    # ---------------- streak ----------------
    def check_streak(self):
        st = self.data["state"]
        today = date.today().isoformat()
        if st.get("streak_day") == today:
            return
        hh, mm = (self.cfg.get("streak_time") or "20:00").split(":")
        if datetime.now() < datetime.now().replace(hour=int(hh), minute=int(mm), second=0, microsecond=0):
            return
        s = self.b.streaks()
        if s["current"] >= 1 and s.get("last") != today:   # a streak that only survives if you unlock something today
            st["streak_day"] = today
            self.push("streak", f"Keep your {s['current']}-day streak going",
                      "You haven't unlocked an achievement today. One more before midnight keeps the streak alive.", "#/next")
        else:
            st["streak_day"] = today
            self.save()

    # ---------------- wishlist sales ----------------
    def check_sales(self):
        b, st = self.b, self.data["state"]
        if time.time() - (b.wishlist.get("refreshed_at") or 0) > 20 * 3600 and not b.wishlist.get("running") and b.settings.get("key"):
            b._refresh_wishlist()
        items = b.wishlist.get("items") or []
        if not items or b.wishlist.get("error"):
            return   # a failed or empty refresh must not count as "nothing on sale" (the next check would announce every sale)
        now = {str(i["appid"]): int(i.get("discount") or 0) for i in items}
        if "sale" not in st:   # first look: just remember
            st["sale"] = now
            self.save()
            return
        new = [i for i in items if (i.get("discount") or 0) > 0 and (i.get("discount") or 0) > st["sale"].get(str(i["appid"]), 0)]
        st["sale"] = now
        self.save()
        if not new:
            return
        hours = lambda i: self.b.time_100(i["appid"])[0]   # noqa: E731  your own time, else Steam Hunters' median
        new.sort(key=lambda i: hours(i) or 999)
        if len(new) == 1:
            i = new[0]
            h = hours(i)
            self.push("sale", f"{i['name']} is {i['discount']}% off",
                      f"On your wishlist · {i.get('price', '')}{f' · about {round(h)} h to 100%' if h else ''}", f"#/app/{i['appid']}")
        else:
            self.push("sale", f"{len(new)} wishlist games on sale",
                      ", ".join(f"{i['name']} -{i['discount']}%" for i in new[:4]) + (" and more" if len(new) > 4 else ""), "#/wishlist")

    # ---------------- friends ----------------
    def _friend_counts(self) -> dict:
        out = {}
        for f in self.b.friends.get("friends", []):
            out[f["steamid"]] = {k: len(v) for k, v in (f.get("games") or {}).items()}
        return out

    def check_friends(self):
        b, st = self.b, self.data["state"]
        if not b.settings.get("friends", {}).get("enabled") or not b.settings.get("key"):
            return
        if time.time() - (b.friends.get("refreshed_at") or 0) > 20 * 3600 and not b.friend_progress.get("running"):
            b._refresh_friends()
        now = self._friend_counts()
        mine = {str(g["appid"]): sum(a["achieved"] for a in g["achievements"]) for g in b.lib.get("games", [])}
        prev = st.get("friends")
        st["friends"] = now
        if prev is None:
            self.save()
            return
        names = {f["steamid"]: f["name"] for f in b.friends.get("friends", [])}
        games = {str(g["appid"]): g for g in b.lib.get("games", [])}
        events = []
        for sid, counts in now.items():
            before = prev.get(sid) or {}
            for appid, n in counts.items():
                g, old = games.get(appid), before.get(appid)
                if not g or old is None or n <= old:
                    continue
                if n >= g["total_ach"] > old:
                    events.append(("perfect", sid, g, n))
                elif n > mine.get(appid, 0) >= old:
                    events.append(("overtake", sid, g, n))
        self.save()
        for kind, sid, g, n in events[:4]:
            who = names.get(sid, "A friend")
            if kind == "perfect":
                self.push("friend", f"{who} perfected {g['name']}", f"All {g['total_ach']} achievements. You have {mine.get(str(g['appid']), 0)}.", f"#/friend/{sid}")
            else:
                self.push("friend", f"{who} overtook you in {g['name']}", f"{n} vs your {mine.get(str(g['appid']), 0)} of {g['total_ach']} achievements.", f"#/game/{g['appid']}")

    # ---------------- patch notes for tracked games ----------------
    def check_patches(self):
        b, st = self.b, self.data["state"]
        seen = st.setdefault("patch", {})
        first = not seen
        for appid in list(b.user.get("tracked", []))[:30]:
            d = backend.steam_get("ISteamNews/GetNewsForApp/v2/", {"appid": appid, "count": 8, "maxlength": 1, "feeds": "steam_community_announcements"})
            items = [n for n in ((d or {}).get("appnews") or {}).get("newsitems", []) if "patchnotes" in (n.get("tags") or [])]
            if not items:
                continue
            top = max(items, key=lambda n: n.get("date", 0))
            if seen.get(str(appid)) != top["gid"]:
                had = str(appid) in seen
                seen[str(appid)] = top["gid"]
                if had and not first and time.time() - top.get("date", 0) < 7 * 86400:
                    g = b._games_by_id.get(appid) or {}
                    self.push("patch", f"{g.get('name', 'A tracked game')} got an update", top.get("title", "New patch notes"), f"#/game/{appid}")
        self.save()

    # ---------------- your deadlines ----------------
    def check_deadlines(self):
        """N days before a deadline (its reminder setting) and on the day itself, from 9:00."""
        import forecast
        if datetime.now().hour < 9:
            return
        st = self.data["state"].setdefault("deadlines", {})
        today = date.today()
        changed = False
        for d in forecast.deadlines(self.b):
            if d.get("done") or d.get("met"):
                continue
            left = (date.fromisoformat(d["date"]) - today).days
            what = d["title"] or (f"{d['ach']} ({d['game']})" if d.get("ach") else d.get("game") or "Your deadline")
            route = f"#/game/{d['appid']}" if d.get("appid") else "#/calendar"
            sent = st.setdefault(d["id"], [])
            if left == 0 and "day" not in sent:
                sent.append("day"); changed = True
                self.push("deadline", f"Deadline today: {what}", d.get("note") or "Today's the day you set for this.", route)
            elif 0 < left <= (d.get("remind") or 0) and "early" not in sent:
                sent.append("early"); changed = True
                self.push("deadline", f"{what}: {left} day{'s' if left != 1 else ''} left", d.get("note") or f"Your deadline is {forecast.fmt_day(datetime.fromisoformat(d['date']).timestamp())}.", route)
        live = {d["id"] for d in self.b.user.get("deadlines", [])}
        for k in [k for k in st if k not in live]:
            st.pop(k); changed = True
        if changed:
            self.save()

    # ---------------- in-game events for your games ----------------
    def check_events(self):
        """An event starts in a game you're hunting, or one ends within 2 days while you still have
        seasonal achievements left in that game."""
        import forecast
        st = self.data["state"]
        first = "events" not in st
        seen = st.setdefault("events", {})
        now = time.time()
        for e in forecast.events(self.b):
            key = f"{e['appid']}:{e['start']}:{e['title'][:40]}"
            sent = seen.setdefault(key, [])
            route = f"#/game/{e['appid']}"
            extra = f" You have {e['seasonal']} seasonal achievement{'s' if e['seasonal'] != 1 else ''} left there." if e.get("seasonal") else ""
            if e["start"] <= now < e["end"]:
                if "start" not in sent:
                    sent.append("start")
                    if not first:
                        self.push("event", f"Event on now in {e['game']}", f"{e['title']}, until {forecast.fmt_day(e['end'])}.{extra}", route)
                if e.get("seasonal") and e["end"] - now < 2 * 86400 and "ending" not in sent:
                    sent.append("ending")
                    if not first:
                        self.push("event", f"{e['game']}: event ends {forecast.fmt_day(e['end'])}", f"{e['title']} is almost over.{extra}", route)
        for k in [k for k in seen if float(k.split(":")[1]) < now - 90 * 86400]:
            seen.pop(k)
        self.save()

    # ---------------- friend challenges ----------------
    def check_challenges(self):
        """Monday from 9:00: last week's results (once). Any time: a race to 100% was won."""
        import challenges
        b, st = self.b, self.data["state"]
        if not b.settings.get("key") or not (b.friends.get("all") or b.friends.get("friends")):
            return
        now = datetime.now()
        _, _, this_wk = challenges.week_bounds()
        if now.weekday() == 0 and now.hour >= 9 and st.get("challenge_week") != this_wk:
            st["challenge_week"] = this_wk
            w = challenges.week(b, -1)
            most = [r for r in w["most"] if r["count"]]
            if most:
                mine = next((i for i, r in enumerate(most) if r.get("me")), None)
                top = most[0]
                head = ("You won last week's challenge" if top.get("me") else f"{top['name']} won last week's challenge")
                text = f"{top['count']} achievements" + (f"; you were #{mine + 1} with {most[mine]['count']}" if mine not in (None, 0) else "")
                if w["rarest"]:
                    r0 = w["rarest"][0]
                    text += f". Rarest: {r0['best']['name']} ({r0['best']['pct']}%) by {'you' if r0.get('me') else r0['name']}"
                self.push("challenge", head, text + ".", "#/challenges")
            else:
                self.save()
        seen = st.setdefault("races_won", [])
        for r in challenges.races(b):
            if r.get("winner") and r["id"] not in seen:
                seen.append(r["id"])
                wnr = r["winner"]
                self.push("challenge", "You won the race to 100%" if wnr.get("me") else f"{wnr['name']} won the race to 100%",
                          f"{r['name']}: first to unlock every achievement.", "#/challenges")
        del seen[:-50]
        self.save()

    # ---------------- for the UI ----------------
    def test(self):
        self.push("test", "Popped notifications work", "This is how alerts will look. You can change them in Settings › Alerts.", "#/settings/alerts")
