"""Your library: game summaries, difficulty, time to 100%, suggestions, goals and streaks.
Also what the UI calls for Home, Library, game pages, Stats and the calendar.
"""

from __future__ import annotations


import math
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

import backend
import refresh
import steamlocal


def art_urls(appid: int, st: dict) -> dict:
    """The best known art for a game. The UI tries these first."""
    a, sg = st.get("assets") or {}, st.get("sgdb") or {}
    return {
        "cover": a.get("cover", ""),
        "hero": a.get("hero", ""),
        "header": a.get("header") or st.get("header", ""),
        "logo": f"{backend.CDN}steam/apps/{appid}/logo.png",
        "icon": a.get("icon", ""),
        "sg_icon": sg.get("icon", ""),
        "sg_cover": sg.get("cover", ""),
        "sg_hero": sg.get("hero", ""),
        "sg_logo": sg.get("logo", ""),
    }


def series_key(name: str) -> str:
    n = refresh.clean_name(name).lower()
    n = re.split(r"[:\-–]", n)[0]
    n = re.sub(r"\b(\d+|ii|iii|iv|v|vi)\b", "", n)
    return re.sub(r"[^a-z ]", "", n).strip()


def fmt_h(h):
    if h is None:
        return "?"
    if h < 1:
        return f"{max(1, round(h * 60))}m"
    return f"{h:.1f}h" if h < 10 else f"{round(h)}h"


def real_case(folder: Path) -> Path:
    """Steam keeps its own path in lower case. Windows knows the real one."""
    try:
        return folder.resolve(strict=True)
    except OSError:
        return folder


class LibraryPart(backend.BackendPart):
    """The Backend's part for summaries, difficulty, suggestions, goals and streaks."""

    # ---------------- Pinned achievements (Home to-do list) ----------------
    def pinned(self) -> list[dict]:
        out = []
        for p in self.user.get("pins", []):
            g = self._games_by_id.get(p["appid"])
            a = next((x for x in (g or {}).get("achievements", []) if x["api"] == p["api"]), None)
            if a and g:
                out.append(
                    {
                        "appid": g["appid"],
                        "game": g["name"],
                        "api": a["api"],
                        "name": a["name"],
                        "desc": a["desc"],
                        "icon": a["icon"],
                        "icongray": a["icongray"],
                        "pct": a["pct"],
                        "hidden": a["hidden"],
                        "achieved": a["achieved"],
                        "t": a["t"],
                        "pinned_at": p.get("t", 0),
                    }
                )
        return out

    def hunt_info(self, g: dict, st: dict | None = None) -> dict:
        """What you hunt in a game: online achievements, achievement sets and archived achievements.
        Returns {"online", "sets", "excl": {api: "online" | "set" | "archived" | "unobtainable"}}.
        """
        appid = g["appid"]
        online = self.online_mode(g, st)
        c = self.sets.get(str(appid)) or {}
        excl = {a: "archived" for a in c.get("arch") or []}
        for a in self.unobtainable(appid, st):  # Steam Hunters: can't be unlocked any more.
            excl.setdefault(a, "unobtainable")
        sets = []
        groups = c.get("groups") or []
        if len(groups) > 1:
            of = c.get("of") or {}
            got = {a["api"] for a in g["achievements"] if a["achieved"]}
            local = self.local_dlc(appid)
            mine = (self.user.get("sets") or {}).get(str(appid)) or {}
            for gr in sorted(groups, key=lambda x: x.get("order", 0)):
                apis = [a for a, gid in of.items() if gid == gr["id"] and a not in excl]
                if not apis:
                    continue
                n_got = sum(1 for a in apis if a in got)
                owned = None if local is None or not gr.get("dlc") else gr["dlc"] in local
                # The base game counts. A DLC set counts once you own it or started it.
                default_skip = bool(gr.get("dlc")) and not n_got and owned is not True
                own = mine.get(str(gr["id"]), "")
                skip = (own == "skip") if own else default_skip
                sets.append(
                    {
                        "id": gr["id"],
                        "name": gr.get("name") or "Base game",
                        "dlc": gr.get("dlc", 0),
                        "total": len(apis),
                        "unlocked": n_got,
                        "done": n_got == len(apis),
                        "skip": skip,
                        "own": own,
                        "def": default_skip,
                        "why": ""
                        if own or not default_skip
                        else ("not_owned" if owned is False else "not_started"),
                        "archived": bool(gr.get("archived")),
                    }
                )
                if skip:
                    for a in apis:
                        excl.setdefault(a, "set")
        if online["skip"]:
            for a in g["achievements"]:
                if "online" in a["flags"]:
                    excl.setdefault(a["api"], "online")
        return {"online": online, "sets": sets, "excl": excl}

    def sh(self, appid: int, st: dict | None = None) -> dict:
        """Saved Steam Hunters numbers for a game ({} when off or unknown)."""
        if not self.settings.get("steamhunters", True):
            return {}
        found = st if st is not None else self.store.get(str(int(appid)))
        return (found or {}).get("sh") or {}

    def unobtainable(self, appid: int, st: dict | None = None) -> list[str]:
        return self.sh(appid, st).get("unob") or []

    def local_dlc(self, appid: int):
        """DLC you own for a game. None when the game isn't installed."""
        a = steamlocal.installed().get(int(appid))
        return set(a.get("dlc") or []) if a else None

    # ---------------- Derived data ----------------
    def pace_factor(self) -> dict:
        """How much longer or shorter you take than Steam Hunters' median: your own factor,
        or learned from your perfect games (needs 3)."""
        import statistics

        pace = self.settings["pace"]
        samples = []
        for g in self.lib.get("games", []):
            med = self.sh(g["appid"]).get("median_h")
            done = sum(a["achieved"] for a in g["achievements"]) == g["total_ach"]
            if done and med and g["playtime_h"] > 0.5:
                samples.append(g["playtime_h"] / med)
        learned = (
            round(min(3.0, max(0.3, statistics.median(samples))), 2) if len(samples) >= 3 else None
        )
        factor = learned if pace["mode"] == "auto" and learned else float(pace.get("factor") or 1.0)
        return {"factor": factor, "learned": learned, "samples": len(samples)}

    def difficulty(self, pct, done) -> str:
        if done:
            return "done"
        if pct is None:
            return "unknown"
        d = self.settings["diff"]
        return (
            "easy"
            if pct >= d["easy"]
            else "moderate"
            if pct >= d["moderate"]
            else "hard"
            if pct >= d["hard"]
            else "brutal"
        )

    def local_state(self, appid: int) -> dict:
        """Installed, size on disk and download state."""
        a = steamlocal.installed().get(int(appid))
        if not a or a["state"] in ("uninstalling", "unknown"):
            return {"installed": False, "size": 0, "inst_state": a["state"] if a else ""}
        return {
            "installed": a["state"] != "queued",
            "size": a["size"],
            "inst_state": a["state"],
            "dl_pct": round(100 * a["downloaded"] / a["to_download"], 1)
            if a["to_download"]
            else None,
        }

    def online_mode(self, g: dict, st: dict | None = None) -> dict:
        """Online achievements in a game: how many, whether the game is online only, and whether you skip them.
        Online only games never skip.
        """
        info = st if st is not None else (self.store.get(str(g["appid"])) or {})
        n = sum(1 for a in g["achievements"] if "online" in a["flags"])
        only = bool(
            (info.get("ok") and info.get("singleplayer") is False)
            or (n and n >= 0.9 * len(g["achievements"]))
        )
        mine = (self.user.get("online") or {}).get(str(g["appid"]))
        skip = bool(
            n and not only and (mine == "skip" if mine else self.settings.get("skip_online"))
        )
        return {"n": n, "only": only, "skip": skip, "own": mine or ""}

    def time_100(self, appid: int, st: dict | None = None) -> tuple:
        """Hours to 100% and where they come from: your own time ("own"), else the median of
        the players who perfected it on Steam Hunters ("sh")."""
        own = (self.user.get("times") or {}).get(str(int(appid)))
        if own is None and backend.F_OVERRIDES.exists():
            own = (backend.load_json(backend.F_OVERRIDES, {}).get(str(int(appid))) or {}).get(
                "hours"
            )
        if own is not None:
            try:
                return float(own), "own"
            except (TypeError, ValueError):
                pass
        med = self.sh(appid, st).get("median_h")
        return (float(med), "sh") if med else (None, "")

    def summary(self, g: dict, pace: float) -> dict:
        st = self.store.get(str(g["appid"]), {})
        achs = g["achievements"]
        unlocked = sum(a["achieved"] for a in achs)
        hi = self.hunt_info(g, st)
        onl, excl = hi["online"], hi["excl"]
        locked = [a for a in achs if not a["achieved"]]
        why = Counter(excl[a["api"]] for a in locked if a["api"] in excl)
        if why:  # What's left to hunt, without skipped and archived ones.
            locked = [a for a in locked if a["api"] not in excl]
        known = [a["pct"] for a in locked if a["pct"] is not None]
        rarest = min(known) if known else None
        every = [a["pct"] for a in achs]
        hunt = backend.hunt_pct(known, every)
        hard = self.settings["diff"]["hard"]
        ultra = sum(1 for p in known if (backend.started_pct(p, every) or 0) < hard)
        done = unlocked == g["total_ach"]
        # Everything that can still be unlocked is unlocked: the rest is gone for good.
        maxed = (
            not done
            and not locked
            and (why["unobtainable"] + why["archived"]) > 0
            and (why["unobtainable"] + why["archived"] == g["total_ach"] - unlocked)
        )
        auto = self.difficulty(hunt, done)
        own_diff, hunt = self.own_difficulty(g["appid"], hunt)
        c100, src = self.time_100(g["appid"], st)
        est = None
        if c100:
            c = c100 * (pace if src == "sh" else 1.0)
            if done or maxed:
                est = 0.0
            elif unlocked:
                est = round(max(c * (1 - unlocked / g["total_ach"]), c - g["playtime_h"]), 1)
            else:
                est = round(c, 1)
        flags = Counter(f for a in locked for f in a["flags"])
        all_online = sum(1 for a in achs if "online" in a["flags"])
        completed_at = max((a["t"] for a in achs), default=0) if done else 0
        return {
            "appid": g["appid"],
            "name": g["name"],
            "icon": g.get("icon")
            or (st.get("assets") or {}).get("icon")
            or (st.get("sgdb") or {}).get("icon", ""),
            "playtime_h": g["playtime_h"],
            "last_played": g.get("last_played", 0),
            "total_ach": g["total_ach"],
            "unlocked": unlocked,
            "left": g["total_ach"] - unlocked,
            "pct": round(100 * unlocked / g["total_ach"], 1),
            "done": done,
            "completed_at": completed_at,
            "rarest_pct": rarest,
            "diff_pct": hunt,  # What difficulty is based on (backend.hunt_pct).
            "ultra_left": ultra,  # Achievements left rarer than Hard, among players who started.
            "diff": "maxed" if maxed else "done" if done else own_diff or auto,
            **({"own_diff": own_diff, "auto_diff": auto} if own_diff else {}),
            **({"steam_name": g["steam_name"]} if g.get("steam_name") else {}),
            "maxed": maxed,  # Not 100%, but nothing left that can be unlocked.
            "c100_h": c100,
            "time_src": src,
            "est_left_h": est,
            "header": st.get("header", ""),
            "assets": art_urls(g["appid"], st),
            "genres": st.get("genres", []),
            "controller": st.get("controller", "unknown") if st.get("ok") else "unknown",
            "deck": st.get("deck", "unknown"),
            "developers": st.get("developers", []),
            "publishers": st.get("publishers", []),
            "short": st.get("short", ""),
            "flags_left": dict(flags),
            "online_heavy": all_online >= max(2, 0.3 * g["total_ach"]),
            "online": onl,
            "skipped_left": why["online"],
            "set_skipped_left": why["set"],
            "archived_left": why["archived"],
            "unobtainable": len(self.unobtainable(g["appid"], st)),
            "unobtainable_left": why["unobtainable"],
            "sh_median_h": self.sh(g["appid"], st).get("median_h"),
            "sh_perfect_rate": self.sh(g["appid"], st).get("perfect_rate"),
            "hunt_left": len(locked),
            "sets": {"n": len(hi["sets"]), "done": sum(1 for x in hi["sets"] if x["done"])}
            if hi["sets"]
            else None,
            "tracked": g["appid"] in self.user["tracked"],
            "hidden": g["appid"] in self.user["hidden"],
            **self.local_state(g["appid"]),
        }

    def recent_games(self, n: int = 5) -> list[dict]:
        """Your most recently played games, for the tray and the taskbar."""
        hidden = set(self.user["hidden"])
        owned = [
            o
            for o in self.lib.get("owned", [])
            if o.get("last_played") and o["appid"] not in hidden
        ]
        owned.sort(key=lambda o: -o["last_played"])
        return [
            {"appid": o["appid"], "name": o.get("name") or f"App {o['appid']}"} for o in owned[:n]
        ]

    def visible(self, s: dict) -> bool:
        if s["hidden"]:
            return False
        if s["total_ach"] < int(self.settings.get("hide_min_ach") or 0):
            return False
        if self.settings.get("hide_online_heavy") and s["online_heavy"]:
            return False
        return True

    def all_summaries(self) -> list[dict]:
        pace = self.pace_factor()["factor"]
        return [self.summary(g, pace) for g in self.lib.get("games", [])]

    # ---------------- Suggestions ----------------
    def suggestions(self, summaries: list[dict], n: int = 8) -> list[dict]:
        w = self.settings["weights"]
        played = sorted(
            (s for s in summaries if s["playtime_h"] >= 1), key=lambda s: -s["playtime_h"]
        )[:40]
        genre_w, dev_w = defaultdict(float), defaultdict(float)
        series_w = defaultdict(float)
        dev_games, series_games = defaultdict(set), defaultdict(set)
        for s in played:
            wt = math.log1p(s["playtime_h"])
            for gname in s["genres"]:
                genre_w[gname] += wt
            for d in set(s["developers"] + s["publishers"]):
                dev_w[d] += wt
                dev_games[d].add(s["appid"])
            series = series_key(s.get("steam_name") or s["name"])
            series_w[series] += wt
            series_games[series].add(s["appid"])
        # Genres that almost every game has count for less.
        df = Counter(gn for s in summaries for gn in set(s["genres"]))
        n_all = max(1, len(summaries))
        for gn in list(genre_w):
            genre_w[gn] *= math.log(1 + n_all / df[gn])
        gnorm = math.sqrt(sum(v * v for v in genre_w.values())) or 1
        top_by_genre = defaultdict(list)
        for s in played:
            for gname in s["genres"]:
                if len(top_by_genre[gname]) < 4:
                    top_by_genre[gname].append(s["name"])
        qh = float(self.settings["quick_hours"])
        recent = set(self.lib.get("recent", []))
        scored = []
        for s in summaries:
            if s["done"] or s["maxed"] or not self.visible(s) or s["appid"] in recent:
                continue
            g_sim = (
                sum(genre_w[x] for x in s["genres"]) / (gnorm * math.sqrt(len(s["genres"]) or 1))
                if s["genres"]
                else 0
            )
            quick = 0.0
            if s["est_left_h"] is not None:
                quick = 1 / (1 + s["est_left_h"] / max(qh, 0.5))
                quick *= {
                    "easy": 1,
                    "moderate": 0.8,
                    "hard": 0.5,
                    "brutal": 0.25,
                    "unknown": 0.6,
                }.get(s["diff"], 0.6)
            backlog = 1.0 if s["playtime_h"] == 0 else 0.0
            devs = [
                d
                for d in dict.fromkeys(s["developers"] + s["publishers"])
                if dev_games[d] - {s["appid"]}
            ]
            ser = (
                series_w.get(series_key(s.get("steam_name") or s["name"]), 0)
                if series_games[series_key(s.get("steam_name") or s["name"])] - {s["appid"]}
                else 0
            )
            dev = 1.0 if (devs or ser) else 0.0
            parts = {
                "genre": w["genre"] * g_sim,
                "quick": w["quick"] * quick,
                "backlog": w["backlog"] * backlog,
                "dev": w["dev"] * dev,
            }
            score = sum(parts.values())
            if score <= 0:
                continue
            why = max(parts, key=lambda k: parts[k])
            if why == "genre":
                gname = max(s["genres"], key=lambda x: genre_w[x])
                sg = set(s["genres"])
                like = sorted(
                    (p for p in played if p["appid"] != s["appid"] and sg & set(p["genres"])),
                    key=lambda p: (-len(sg & set(p["genres"])), -p["playtime_h"]),
                )[:3]
                reason = (
                    f"Because you played {random.choice(like)['name']}"
                    if like
                    else f"Because you like {gname} games"
                )
            elif why == "quick":
                reason = f"Quick 100% · about {fmt_h(s['est_left_h'])} left"
            elif why == "backlog":
                reason = "From your backlog · never played"
            else:
                reason = f"More from {devs[0]}" if devs else "From a series you've played"
            scored.append((score, reason, why, s))
        scored.sort(key=lambda x: -x[0])
        pool = scored[:24]
        picks = []
        # Weighted random pick, so the carousel changes each time.
        while pool and len(picks) < n:
            total = sum(x[0] for x in pool)
            r, acc = random.uniform(0, total), 0
            for i, x in enumerate(pool):
                acc += x[0]
                if acc >= r:
                    picks.append(pool.pop(i))
                    break
        return [{**s, "reason": reason, "why": why} for _, reason, why, s in picks]

    # ---------------- Goals & streaks ----------------
    def unlock_days(self) -> list[int]:
        return [
            a["t"]
            for g in self.lib.get("games", [])
            for a in g["achievements"]
            if a["achieved"] and a["t"]
        ]

    def streaks(self) -> dict:
        days = sorted({date.fromtimestamp(t) for t in self.unlock_days()})
        if not days:
            return {"current": 0, "best": 0, "last": None}
        best = cur = 1
        for a, b in zip(days, days[1:]):
            cur = cur + 1 if (b - a).days == 1 else 1
            best = max(best, cur)
        today = date.today()
        current = 0
        if (today - days[-1]).days <= 1:
            current, d = 1, days[-1]
            s = set(days)
            while d - timedelta(days=1) in s:
                current += 1
                d -= timedelta(days=1)
        return {"current": current, "best": best, "last": days[-1].isoformat()}

    def goals_progress(self, summaries) -> list[dict]:
        now = datetime.now()
        times = self.unlock_days()
        by_id = {s["appid"]: s for s in summaries}
        out = []
        for gl in self.user["goals"]:
            try:
                out.append(self._goal_item(gl, now, times, summaries, by_id))
            except (KeyError, TypeError, ValueError, AttributeError):  # A damaged goal: skip it.
                continue
        return out

    @staticmethod
    def _goal_item(gl, now, times, summaries, by_id) -> dict:
        per = gl.get("period", "month")
        if per == "week":
            start = (now - timedelta(days=now.weekday())).replace(
                hour=0, minute=0, second=0, microsecond=0
            )
        elif per == "year":
            start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        else:
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        ts = start.timestamp()
        item = {**gl}
        if gl["type"] == "achievements":
            item["current"] = sum(1 for t in times if t >= ts)
            item["label"] = f"Unlock {gl['target']} achievements this {per}"
        elif gl["type"] == "perfect":
            item["current"] = sum(1 for s in summaries if s["done"] and s["completed_at"] >= ts)
            item["label"] = (
                f"Finish {gl['target']} game{'s' if int(gl['target']) != 1 else ''} to 100% this {per}"
            )
        elif gl["type"] == "game":
            s = by_id.get(int(gl["appid"]))
            item["current"] = s["unlocked"] if s else 0
            item["target"] = s["total_ach"] if s else 1
            item["label"] = f"100% {s['name'] if s else 'game'}" + (
                f" by {gl['deadline']}" if gl.get("deadline") else ""
            )
            item["appid"] = int(gl["appid"])
        item["pct"] = min(100, round(100 * item["current"] / max(1, int(item["target"]))))
        return item


class LibraryApi:
    """What the UI calls: home, Library, game pages, Stats, the calendar and your notes and plans."""

    _b: backend.Backend

    # Pages.
    def downloads_page(self):
        """Steam's download queue and the games it finished in the last 3 days."""
        apps = steamlocal.installed()
        since = time.time() - 3 * 86400
        done = sorted(
            (a for a in apps.values() if a["state"] == "installed" and (a["updated"] or 0) > since),
            key=lambda a: -a["updated"],
        )
        return {
            "found": bool(apps or steamlocal.libraries()),
            "items": self._b.with_own_names(steamlocal.downloads()),
            "recent": self._b.with_own_names(
                [{k: a[k] for k in ("appid", "name", "updated", "size")} for a in done[:12]]
            ),
        }

    def home(self):
        b = self._b
        sums = b.all_summaries()
        by_id = {s["appid"]: s for s in sums}
        owned = {o["appid"]: o for o in b.lib.get("owned", [])}
        recent_ids = list(b.lib.get("recent", []))
        if len(recent_ids) < 3:
            for o in sorted(owned.values(), key=lambda o: -(o.get("last_played") or 0)):
                if o["appid"] not in recent_ids and o.get("last_played"):
                    recent_ids.append(o["appid"])
                if len(recent_ids) >= 3:
                    break
        playing = []
        for a in recent_ids[:3]:
            if a in by_id:
                playing.append(by_id[a])
            elif a in owned:
                playing.append({**owned[a], "total_ach": 0, "no_ach": True, "header": "", "pct": 0})
        pinned = [by_id[a] for a in b.user["tracked"] if a in by_id]
        auto = sorted(
            (
                s
                for s in sums
                if not s["done"]
                and not s["maxed"]
                and s["unlocked"]
                and b.visible(s)
                and s["appid"] not in b.user["tracked"]
            ),
            key=lambda s: (-(s["pct"]), s["left"]),
        )
        tracking = pinned + auto[: max(0, 6 - len(pinned))]
        vis = [s for s in sums if b.visible(s)]
        recent = sorted((s for s in vis if s["last_played"]), key=lambda s: -s["last_played"])[:18]
        return {
            "recent": recent,
            "pins": b.pinned(),
            "suggestions": b.suggestions(sums),
            "playing": playing,
            "tracking": tracking,
            "streak": b.streaks(),
            "goals": b.goals_progress(sums),
            "totals": {
                "games": len(vis),
                "perfect": sum(s["done"] for s in vis),
                "unlocked": sum(s["unlocked"] for s in vis),
                "total": sum(s["total_ach"] for s in vis),
            },
        }

    def _plain_summary(self, o: dict) -> dict:
        """An owned game without achievements, shaped like a summary."""
        b = self._b
        st = b.store.get(str(o["appid"]), {})
        return {
            "appid": o["appid"],
            "name": o["name"],
            **({"steam_name": o["steam_name"]} if o.get("steam_name") else {}),
            "no_ach": True,
            "playtime_h": o["playtime_h"],
            "last_played": o.get("last_played", 0),
            "total_ach": 0,
            "unlocked": 0,
            "left": 0,
            "pct": 0,
            "done": False,
            "completed_at": 0,
            "rarest_pct": None,
            "diff": "none",
            "est_left_h": None,
            "c100_h": None,
            "main_h": None,
            "extra_h": None,
            "genres": st.get("genres", []),
            "controller": st.get("controller", "unknown") if st.get("ok") else "unknown",
            "deck": st.get("deck", "unknown"),
            "flags_left": {},
            "tracked": False,
            "hidden": False,
            **b.local_state(o["appid"]),
        }

    def library(self):
        b = self._b
        sums = [s for s in b.all_summaries() if b.visible(s)]
        genres = Counter(gn for s in sums for gn in s["genres"])
        if b.art_port:
            # Art comes from the local cache, so the URLs don't need to be sent.
            # This halves the size for big libraries.
            drop = ("assets", "header", "icon", "short")
            sums = [{k: v for k, v in s.items() if k not in drop} for s in sums]
        # Owned games without achievements.
        no_ach = set(b.lib.get("no_achievements", []))
        hidden = set(b.user["hidden"])
        noach = []
        for o in b.lib.get("owned", []):
            if o["appid"] not in no_ach or o["appid"] in hidden:
                continue
            noach.append(self._plain_summary(o))
        sid = (b.lib.get("player") or {}).get("steamid")
        try:
            colls = steamlocal.collections(sid)
        except Exception:  # noqa: BLE001  Steam files are optional
            colls = []
        return {
            "games": sums,
            "genres": genres.most_common(),
            "noach": noach,
            "local": bool(steamlocal.libraries()),
            "collections": colls,
        }

    def game(self, appid):
        b = self._b
        try:
            appid = int(appid)
        except (TypeError, ValueError):  # A wrong address like #/game/abc.
            return None
        g = b._games_by_id.get(appid)
        if not g:
            return self._plain_game(appid)
        s = b.summary(g, b.pace_factor()["factor"])
        note = b.user["notes"].get(str(appid), {"text": "", "working": []})
        achs = sorted(
            g["achievements"],
            key=lambda a: (a["achieved"], -(a["pct"] if a["pct"] is not None else -1)),
        )
        pins = [p["api"] for p in b.user.get("pins", []) if p["appid"] == appid]
        prog = b.ach_progress(appid)
        hi = b.hunt_info(g)
        of = (b.sets.get(str(appid)) or {}).get("of") or {} if hi["sets"] else {}
        arch = set((b.sets.get(str(appid)) or {}).get("arch") or [])
        unob = set(b.unobtainable(appid))
        achs = [
            {
                **a,
                **({"prog": prog[a["api"]]} if a["api"] in prog else {}),
                **({"skip": hi["excl"][a["api"]]} if a["api"] in hi["excl"] else {}),
                **({"set": of[a["api"]]} if a["api"] in of else {}),
                **({"archived": True} if a["api"] in arch else {}),
                **({"unobtainable": True} if a["api"] in unob else {}),
            }
            for a in achs
        ]
        goal = b.user.get("session_goal") or {}
        import celebrate
        import forecast

        fc = forecast.game(b, s)
        dls = [d for d in forecast.deadlines(b) if d.get("appid") == appid]
        return {
            **s,
            "perfect": celebrate.info(b, appid),
            "forecast": fc,
            "deadlines": dls,
            "achievements": achs,
            "note": note,
            "set_list": hi["sets"],
            "plan": b.user.get("plans", {}).get(str(appid), []),
            "session_goal": goal.get("apis", []) if goal.get("appid") == appid else [],
            "ach_notes": b.user.get("ach_notes", {}).get(str(appid), {}),
            "pins": pins,
            "has_friends": bool(b.friends.get("friends")),
            "steamid": (b.lib.get("player") or {}).get("steamid"),
        }

    def _plain_game(self, appid: int):
        """The page of a game you own that has no Steam achievements."""
        b = self._b
        o = next((x for x in b.lib.get("owned", []) if x["appid"] == appid), None)
        if not o or appid not in set(b.lib.get("no_achievements", [])):
            return None
        st = b.store.get(str(appid), {})
        return {
            **self._plain_summary(o),
            "hidden": appid in set(b.user["hidden"]),
            "developers": st.get("developers", []),
            "note": b.user["notes"].get(str(appid), {"text": "", "working": []}),
            "achievements": [],
            "steamid": (b.lib.get("player") or {}).get("steamid"),
        }

    def stats(self):
        b = self._b
        sums = [s for s in b.all_summaries() if b.visible(s)]
        times = b.unlock_days()
        owned_rare = sorted(
            (
                {
                    "name": a["name"],
                    "icon": a["icon"],
                    "pct": a["pct"],
                    "game": g["name"],
                    "appid": g["appid"],
                    "t": a["t"],
                }
                for g in b.lib.get("games", [])
                for a in g["achievements"]
                if a["achieved"] and a["pct"] is not None
            ),
            key=lambda x: x["pct"],
        )[:12]
        by_genre = defaultdict(list)
        for s in sums:
            for gn in s["genres"]:
                by_genre[gn].append(s["pct"])
        genres = sorted(
            (
                {"genre": k, "avg": round(sum(v) / len(v), 1), "games": len(v)}
                for k, v in by_genre.items()
                if len(v) >= 2
            ),
            key=lambda x: -x["games"],
        )[:12]
        perfect = sorted(
            (
                {
                    "appid": s["appid"],
                    "name": s["name"],
                    "header": s["header"],
                    "t": s["completed_at"],
                    "total": s["total_ach"],
                }
                for s in sums
                if s["done"]
            ),
            key=lambda x: -x["t"],
        )
        return {
            "unlock_times": times,
            "rarest": owned_rare,
            "genres": genres,
            "perfect": perfect,
            "streak": b.streaks(),
            "totals": {
                "games": len(sums),
                "perfect": len(perfect),
                "unlocked": sum(s["unlocked"] for s in sums),
                "total": sum(s["total_ach"] for s in sums),
                "avg": round(
                    sum(s["pct"] for s in sums if s["unlocked"])
                    / max(1, sum(1 for s in sums if s["unlocked"])),
                    1,
                ),
                "hours": round(sum(s["playtime_h"] for s in sums)),
            },
        }

    # Screenshots and play sessions.
    def screenshots(self, appid=None):
        """Your screenshots for one game, or a count per game."""
        sid = (self._b.lib.get("player") or {}).get("steamid")
        try:
            shots = steamlocal.screenshots(sid)
        except Exception:  # noqa: BLE001
            shots = {}
        if appid:
            return {"appid": int(appid), "shots": shots.get(int(appid), [])}
        names = {o["appid"]: o["name"] for o in self._b.lib.get("owned", [])}
        names.update(
            {
                int(k): v["name"]
                for k, v in self._b.store.items()
                if v.get("name") and int(k) not in names
            }
        )
        unknown = sorted(a for a in shots if a not in names)[:50]
        if unknown:  # Games you don't own anymore: ask the store.
            cc = self._b.settings.get("store_region", "nl")
            try:
                import feeds

                det = (
                    feeds.cached(
                        f"shotnames:{','.join(map(str, unknown))}",
                        "game",
                        lambda: {
                            "d": {
                                str(k): v.get("name", "")
                                for k, v in feeds.details(unknown, cc).items()
                            }
                        },
                    ).get("d")
                    or {}
                )
                names.update({int(k): v for k, v in det.items() if v})
            except Exception:  # noqa: BLE001
                pass
        return {
            "games": sorted(
                (
                    {"appid": a, "name": names.get(a, f"App {a}"), "n": len(v), "latest": v[0]["t"]}
                    for a, v in shots.items()
                ),
                key=lambda g: -g["latest"],
            )
        }

    def open_screenshot_folder(self, appid):
        """Opens the game's screenshot folder."""
        sid = (self._b.lib.get("player") or {}).get("steamid")
        ud = steamlocal.userdata(sid)
        folder = ud / "760" / "remote" / str(int(appid)) / "screenshots" if ud else None
        if folder and folder.is_dir() and sys.platform == "win32":
            os.startfile(str(folder))  # type: ignore[attr-defined]
            return True
        return False

    def play_sessions(self, appid=None):
        import sessions

        return sessions.summary(self._b, int(appid) if appid else None)

    def wishlist(self):
        w = self._b.wishlist
        b = self._b
        items = []
        pace = b.pace_factor()["factor"]
        for it in w.get("items", []):
            c100, src = b.time_100(it["appid"])
            items.append(
                {
                    **it,
                    "assets": art_urls(it["appid"], b.store.get(str(it["appid"]), {})),
                    "diff": b.difficulty(
                        it.get("diff_pct", it.get("rarest_pct")), False
                    ),  # Older wishlist data: until the next refresh.
                    "c100_h": round(c100 * (pace if src == "sh" else 1), 1) if c100 else None,
                    "time_src": src,
                }
            )
        if items:  # Reviews and tags from the store.
            try:
                import feeds

                cc = b.settings.get("store_region", "nl")
                ids = sorted(i["appid"] for i in items)
                det = (
                    feeds.cached(
                        f"wishdetails:{cc}:{','.join(map(str, ids))}",
                        "game",
                        lambda: {"d": {str(k): v for k, v in feeds.details(ids, cc).items()}},
                    ).get("d")
                    or {}
                )
                for i in items:
                    d = det.get(str(i["appid"])) or {}
                    i["reviews"], i["tags"] = d.get("reviews"), d.get("tags") or []
            except Exception:  # noqa: BLE001  the page still works without them
                pass
        return {
            "items": items,
            "refreshed_at": w.get("refreshed_at"),
            "running": w.get("running", False),
            "error": w.get("error", ""),
        }

    # User data.
    def set_tracked(self, appid, on):
        u = self._b.user
        appid = int(appid)
        if on and appid not in u["tracked"]:
            u["tracked"].append(appid)
        if not on and appid in u["tracked"]:
            u["tracked"].remove(appid)
        self._b.save_user()
        return True

    def set_hidden(self, appid, on):
        u = self._b.user
        appid = int(appid)
        if on and appid not in u["hidden"]:
            u["hidden"].append(appid)
            if appid in u["tracked"]:
                u["tracked"].remove(appid)
        if not on and appid in u["hidden"]:
            u["hidden"].remove(appid)
        self._b.save_user()
        return True

    def set_popups(self, appid, on):
        """Popups for one game on or off."""
        quiet, appid = self._b.user["no_popups"], int(appid)
        if on and appid in quiet:
            quiet.remove(appid)
        if not on and appid not in quiet:
            quiet.append(appid)
        self._b.save_user()
        return True

    def game_files(self, appid):
        """Where Steam installed a game, for its properties."""
        app = steamlocal.installed().get(int(appid))
        if not app:
            return {"installed": False}
        folder = steamlocal.install_folder(app, must_exist=False)
        return {
            "installed": app["state"] != "uninstalling",
            "state": app["state"],
            "path": str(real_case(folder)) if folder else "",
            "size": app["size"],
            "updated": app["updated"],
            "dlc": len(app.get("dlc", [])),
        }

    def browse_local_files(self, appid):
        """Opens a game's install folder in Explorer."""
        app = steamlocal.installed().get(int(appid))
        folder = steamlocal.install_folder(app) if app else None
        if not folder:
            return {"ok": False, "message": "Steam doesn't have this game installed on this PC."}
        try:
            os.startfile(folder)  # type: ignore[attr-defined]
        except OSError as e:
            return {"ok": False, "message": f"Windows couldn't open the folder: {e}"}
        return {"ok": True}

    def hidden_games(self):
        b = self._b
        return [
            {"appid": a, "name": b._games_by_id[a]["name"]}
            for a in b.user["hidden"]
            if a in b._games_by_id
        ]

    def save_plan(self, appid, order):
        """Your hunt plan for a game. An empty list resets it."""
        plans = self._b.user.setdefault("plans", {})
        if order:
            plans[str(int(appid))] = [str(a) for a in order][:500]
        else:
            plans.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def set_pin(self, appid, api, on):
        """Pins an achievement to Home, or unpins it."""
        appid, api = int(appid), str(api)
        pins = [
            p for p in self._b.user.get("pins", []) if not (p["appid"] == appid and p["api"] == api)
        ]
        if on:
            pins.append({"appid": appid, "api": api, "t": time.time()})
        self._b.user["pins"] = pins
        self._b.save_user()
        return {"ok": True, "pins": len(pins)}

    def clear_done_pins(self):
        b = self._b
        done = {(p["appid"], p["api"]) for p in b.pinned() if p["achieved"]}
        b.user["pins"] = [p for p in b.user.get("pins", []) if (p["appid"], p["api"]) not in done]
        b.save_user()
        return {"ok": True, "removed": len(done)}

    def save_ach_note(self, appid, api, text):
        notes = self._b.user.setdefault("ach_notes", {}).setdefault(str(int(appid)), {})
        if str(text or "").strip():
            notes[str(api)] = str(text).strip()[: backend.NOTE_MAX]
        else:
            notes.pop(str(api), None)
        self._b.save_user()
        return True

    # Forecast, deadlines and the calendar.
    def forecast(self):
        import forecast

        return forecast.overview(self._b)

    def calendar(self):
        """The fast part of the calendar. Events come from calendar_events."""
        import forecast
        import sessions

        b = self._b
        return {
            "deadlines": forecast.deadlines(b),
            "forecast": forecast.overview(b),
            "play_days": sessions.summary(b, None, 26)["by_day"],
            "unlock_days": self._unlock_days(),
        }

    def _unlock_days(self):
        since = time.time() - 400 * 86400
        c = Counter(
            time.strftime("%Y-%m-%d", time.localtime(a["t"]))
            for g in self._b.lib.get("games", [])
            for a in g.get("achievements", [])
            if a.get("achieved") and (a.get("t") or 0) >= since
        )
        return dict(c)

    def calendar_events(self):
        import forecast

        try:
            return {"items": forecast.events(self._b)}
        except Exception as e:  # noqa: BLE001
            return {"items": [], "error": str(e)}

    def save_deadline(self, d):
        import forecast

        try:
            d = forecast.clean_deadline(d)
        except (ValueError, TypeError) as e:
            return {"ok": False, "message": str(e)}
        lst = [x for x in self._b.user.setdefault("deadlines", []) if x.get("id") != d["id"]]
        lst.append(d)
        self._b.user["deadlines"] = lst
        self._b.save_user()
        return {"ok": True, "deadline": d}

    def remove_deadline(self, did):
        self._b.user["deadlines"] = [
            x for x in self._b.user.get("deadlines", []) if x.get("id") != str(did)
        ]
        self._b.save_user()
        return True

    def save_note(self, appid, text, working):
        self._b.user["notes"][str(int(appid))] = {
            "text": str(text or "")[: backend.NOTE_MAX],
            "working": [str(x) for x in list(working or [])[:500]],
        }
        self._b.save_user()
        return True

    def add_goal(self, goal):
        if not isinstance(goal, dict) or goal.get("type") not in (
            "achievements",
            "perfect",
            "game",
        ):
            return False
        goal = {k: goal[k] for k in ("type", "target", "period", "appid", "deadline") if k in goal}
        try:
            goal["target"] = max(1, int(goal.get("target") or 1))
            if goal["type"] == "game":
                goal["appid"] = int(goal["appid"])
        except (KeyError, TypeError, ValueError):
            return False
        if goal.get("period") not in (None, "week", "month", "year"):
            goal["period"] = "month"
        goal["id"] = f"g{int(time.time() * 1000)}"
        self._b.user["goals"].append(goal)
        self._b.save_user()
        return True

    def remove_goal(self, gid):
        self._b.user["goals"] = [g for g in self._b.user["goals"] if g["id"] != gid]
        self._b.save_user()
        return True

    def set_time(self, appid, hours):
        """Your own hours to 100% for a game. None clears it."""
        t = self._b.user.setdefault("times", {})
        try:
            h = float(hours) if hours not in (None, "") else None
        except (TypeError, ValueError):
            h = None
        if h is not None and 0 < h <= 10000:
            t[str(int(appid))] = round(h, 1)
        else:
            t.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def set_set(self, appid, groupid, mode=None):
        """Counts or skips an achievement set ("skip" / "count"), or None for the default."""
        m = self._b.user.setdefault("sets", {}).setdefault(str(int(appid)), {})
        if mode in ("skip", "count"):
            m[str(int(groupid))] = mode
        else:
            m.pop(str(int(groupid)), None)
        if not m:
            self._b.user["sets"].pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def set_online(self, appid, mode=None):
        """Counts or skips a game's online achievements ("skip" / "count"), or None for the default."""
        m = self._b.user.setdefault("online", {})
        if mode in ("skip", "count"):
            m[str(int(appid))] = mode
        else:
            m.pop(str(int(appid)), None)
        self._b.save_user()
        return True
