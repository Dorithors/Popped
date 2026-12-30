"""While you play: the Play button, the live session and its goal, popups and the companion."""

from __future__ import annotations


import sys
import threading
import time
import webbrowser

import backend
import desktop
import notifier
import ownart


QUIET_EVERY = 4 * 3600  # While Popped stays open.


class LivePart(backend.BackendPart):
    """The Backend's part for the live session and the companion."""

    def game_started(self, appid: int):
        """A game with achievements started: open the companion."""
        cfg = self.settings.get("companion") or {}
        fn = self.ui_hooks.get("companion_auto")
        if not fn or not cfg.get("auto_open") or int(appid) not in self._games_by_id:
            return
        if self.settings.get("quiet"):
            return
        try:
            fn(int(appid))
        except Exception:  # noqa: BLE001
            pass

    def companion_done(self):
        """A game closed: the companion closes too, unless another game runs."""
        fn = self.ui_hooks.get("companion_done")
        if fn and (self.settings.get("companion") or {}).get("auto_close", True):
            fn()

    # ---------------- Low-resource mode ----------------
    def low_res(self) -> str:
        """Why low-resource mode is on ("always" or "game"), or "" when it's off."""
        mode = self.settings.get("low_res", "game")
        if mode == "always":
            return "always"
        if mode == "game" and notifier.running_appid():
            return "game"
        return ""

    def defer(self, name: str, fn) -> None:
        """Background downloads wait while low-resource mode is on, and run once it's off."""
        if self.low_res():
            self._deferred[name] = fn
        else:
            fn()

    def low_res_tick(self) -> str:
        """Checked every few seconds: catches up on waiting work once the mode is off."""
        reason = self.low_res()
        if not reason and self._deferred:
            waiting, self._deferred = self._deferred, {}
            if "refresh" in waiting:
                waiting.pop("art", None)  # A refresh fetches art after itself.
                if self._after_game:
                    waiting.pop("refresh")  # game_ended does it in a moment.
            for fn in waiting.values():
                threading.Thread(target=fn, daemon=True).start()
        return reason

    # ---------------- Automatic refreshes ----------------
    def wants_refresh(self) -> bool:
        s = self.settings
        return bool(s.get("auto_refresh") and s.get("key") and s.get("user"))

    def auto_tick(self):
        """Checked every few seconds: starts the refreshes that are due."""
        if not self.auto_after_play or not self.wants_refresh() or self.progress["running"]:
            return
        now = time.time()
        if self.offline:  # The last refresh couldn't reach Steam.
            if now >= self._next_try:
                self._next_try = now + 60
                if backend.steam_online():
                    self.offline = False
                    self.defer("refresh", self.start_refresh)
            return
        due = [x for x in self._refresh_at if x[0] <= now]
        if due:
            self._refresh_at = [x for x in self._refresh_at if x[0] > now]
            self._after_game = False
            quiet = all(x[1] for x in due)
            self.defer("refresh", lambda: self.start_refresh(quiet=quiet))
            return
        # Popped can stay in the tray for days.
        last = max(self.lib.get("refreshed_at") or 0, self._last_auto)
        if now - last > QUIET_EVERY:
            self._last_auto = now
            self.defer("refresh", lambda: self.start_refresh(quiet=True))

    def game_ended(self, appid: int):
        """A game closed: refresh shortly after, so new achievements and playtime show."""
        if not (
            self.auto_after_play and self.settings.get("auto_refresh") and self.settings.get("key")
        ):
            return
        now = time.time()
        self._after_game = True
        self._recheck[int(appid)] = now + 900
        # Steam takes a moment to catch up, sometimes minutes: so look again later, quietly.
        # Another game closing in between moves both, so one refresh covers them all.
        self._refresh_at = [(now + 20, False), (now + 300, True)]

    # ---------------- Live session ----------------
    def launch(self, appid: int):
        steam_first = False
        try:
            steam_first = desktop.start_game(appid)
        except OSError:
            webbrowser.open(f"steam://rungameid/{appid}")
        self.run.launched(int(appid), steam_first)
        self.begin_session(appid)
        return {"ok": True, "steam_first": steam_first}

    def begin_session(self, appid: int, from_steam: bool = False):
        """Starts the live session timer."""
        g = self._games_by_id.get(appid)
        if not g:
            return
        s = self.session
        if s and s.get("active") and s["appid"] == appid:
            s["seen_running"] = True
            s["from_steam"] = s.get("from_steam") or from_steam
            return
        self.session = {
            "appid": appid,
            "name": g["name"],
            "start": time.time(),
            "events": [],
            "active": True,
            "seen_running": from_steam,
            "from_steam": from_steam,
            "missed": 0,
            "baseline": [a["api"] for a in g["achievements"] if a["achieved"]],
            "last_check": 0,
        }
        threading.Thread(target=self._session_loop, daemon=True).start()

    def session_unlocked(self, appid: int, items: list[dict]):
        """New unlocks from the popup watcher: add them to the live session."""
        s = self.session
        if not s or not s.get("active") or s["appid"] != appid:
            return
        have = {e["api"] for e in s["events"]}
        for it in items:
            if it["api"] not in have:
                s["events"].append(it)

    def _session_loop(self):
        s = self.session
        if s is None:
            return
        key = self.settings["key"]
        steamid = (self.lib.get("player") or {}).get("steamid")
        while s is self.session and s["active"]:
            time.sleep(min(30, int(self.settings.get("session_poll_seconds", 90))))
            if time.time() - s["last_check"] < int(self.settings.get("session_poll_seconds", 90)):
                continue
            s["last_check"] = time.time()
            if not key or not steamid:
                continue
            pa = backend.steam_get(
                "ISteamUserStats/GetPlayerAchievements/v1/",
                {"key": key, "steamid": steamid, "appid": s["appid"], "l": "english"},
            )
            achs = (((pa or {}).get("playerstats") or {}).get("achievements")) or []
            have = set(s["baseline"]) | {e["api"] for e in s["events"]}
            g = self._games_by_id.get(s["appid"])
            meta = {a["api"]: a for a in (g or {}).get("achievements", [])}
            for a in achs:
                if a.get("achieved") and a["apiname"] not in have:
                    m = meta.get(a["apiname"], {})
                    s["events"].append(
                        {
                            "api": a["apiname"],
                            "name": m.get("name", a["apiname"]),
                            "icon": m.get("icon", ""),
                            "pct": m.get("pct"),
                            "t": a.get("unlocktime") or int(time.time()),
                        }
                    )
                    if m:
                        m["achieved"], m["t"] = True, a.get("unlocktime") or int(time.time())
            if s.get("from_steam") and sys.platform == "win32":
                continue  # Steam's RunningAppID ends this session. Profiles that hide game details
                # would end it after 2 minutes otherwise.
            ps = backend.steam_get(
                "ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": steamid}
            )
            p = (((ps or {}).get("response") or {}).get("players") or [{}])[0]
            if str(p.get("gameid", "")) == str(s["appid"]):
                s["seen_running"], s["missed"] = True, 0
            elif s["seen_running"]:
                s["missed"] += 1
                if s["missed"] >= 2:
                    self.end_session()
        if s["events"]:
            backend.save_json(backend.F_LIBRARY, self.lib)

    def ach_progress(self, appid: int, with_mtime: bool = False):
        """Achievement progress from Steam's stats file, only locked ones with a real counter."""
        import steamlocal

        try:
            prog, mt = steamlocal.ach_progress(
                (self.lib.get("player") or {}).get("steamid"), int(appid)
            )
        except Exception:  # noqa: BLE001  odd file: no bars
            prog, mt = {}, 0.0
        g = self._games_by_id.get(int(appid)) or {}
        locked = {a["api"] for a in g.get("achievements", []) if not a.get("achieved")}
        prog = {k: v for k, v in prog.items() if k in locked and v["max"] > 1}
        return (prog, mt) if with_mtime else prog

    def end_session(self):
        if self.session:
            was_active = self.session.get("active")
            self.session["active"] = False
            self.session["ended"] = time.time()
            if was_active:
                self.game_ended(self.session["appid"])
        return self.session_status()

    def session_status(self):
        s = self.session
        if not s:
            return None
        out = {k: s[k] for k in ("appid", "name", "start", "events", "active")} | {
            "ended": s.get("ended"),
            "now": time.time(),
        }
        goal = self.user.get("session_goal")
        if goal and goal.get("appid") == s["appid"]:
            g = self._games_by_id.get(s["appid"]) or {}
            meta = {a["api"]: a for a in g.get("achievements", [])}
            got = {e["api"] for e in s["events"]} | {
                a for a, m in meta.items() if m.get("achieved")
            }
            out["goal"] = [
                {
                    "api": a,
                    "name": meta.get(a, {}).get("name", a),
                    "icon": meta.get(a, {}).get("icon", ""),
                    "pct": meta.get(a, {}).get("pct"),
                    "done": a in got,
                }
                for a in goal.get("apis", [])
            ]
        return out


class LiveApi:
    """What the UI calls: playing, the live session, popups and the companion."""

    _b: backend.Backend

    def set_session_goal(self, appid, apis):
        """Your session goal. An empty list clears it."""
        self._b.user["session_goal"] = (
            {"appid": int(appid), "apis": [str(a) for a in apis][:12], "t": time.time()}
            if apis
            else None
        )
        self._b.save_user()
        return self._b.session_status()

    # Session and misc.
    def launch(self, appid):
        return self._b.launch(int(appid))

    def launch_layout(self, appid, kind):
        """Couch's launch screen: which controller it is (Steam's name for the picture) and the
        layout Steam uses for this game, when that's known."""
        import padlayout

        hook = self._b.ui_hooks.get("pad_model")
        model = hook() if hook else ""
        # Steam Input shows the page an Xbox controller, also when you hold a PlayStation one.
        kind = "ps" if model and kind == "xbox" else str(kind)
        sid = self._b.settings.get("steamid")
        return {
            "pad": model if kind == "ps" and model else kind,
            **(padlayout.layout(sid, int(appid), kind, model) or {}),
        }

    def end_session(self):
        return self._b.end_session()

    def clear_session(self):
        self._b.session = None
        return True

    # Notifier.
    def notifier_status(self):
        from notifier import steam_path

        n = self._b.notifier
        return {
            "status": n.status if n else "not running",
            "history": (n.history[:20] if n else []),
            "windows": sys.platform == "win32",
            "steam_found": bool(steam_path()),
            "overlay": bool(self._b.window is not None),
            "startup": bool((sf := desktop.startup_file()) and sf.exists()),
        }

    def preview_notification(self, style=None, tier=None):
        n = self._b.notifier
        return n.preview(style or None, tier or None) if n else None

    # ---------------- in-game companion ----------------
    def companion_state(self, appid=None):
        """What the companion shows: the game, progress, session and goal."""
        b = self._b
        n = getattr(b, "notifier", None)
        running = int(getattr(n, "current", 0) or 0)
        aid = int(
            appid
            or running
            or ((b.session or {}).get("appid") or 0)
            or (b.ui_hooks.get("companion_last") or 0)
        )
        g = b._games_by_id.get(aid)
        out = {
            "appid": aid,
            "running": running,
            "known": bool(g),
            "session": b.session_status(),
            **(b.ui_hooks["companion_shape"]() if "companion_shape" in b.ui_hooks else {}),
            "settings": {
                **{"mode": "auto", "hotkey": "Ctrl+Shift+Tab", "auto_open": False},
                **(b.settings.get("companion") or {}),
            },
            "art_base": f"http://127.0.0.1:{b.art_port}" if b.art_port else "",
            "own_art": ownart.every() if b.art_port else {},
            "req": b.ui_hooks.get("companion_req") or [0, 0],
        }  # [n, appid]: "Open in-game companion" for this game.
        if g:
            s = b.summary(g, b.pace_factor()["factor"])
            out["game"] = {
                k: s[k]
                for k in (
                    "appid",
                    "name",
                    "unlocked",
                    "total_ach",
                    "pct",
                    "done",
                    "est_left_h",
                    "diff",
                )
            }
            out["prog_v"] = b.ach_progress(aid, with_mtime=True)[1]  # Changes while you play.
        elif aid:
            st = b.store.get(str(aid)) or {}
            out["game"] = {
                "appid": aid,
                "name": st.get("name") or f"App {aid}",
                "unlocked": 0,
                "total_ach": 0,
                "pct": 0,
                "done": False,
            }
        return out

    def find_maps(self, appid):
        """Map links for a game, your saved link and your own pin map."""
        import maps

        b = self._b
        aid = int(appid)
        name = b.real_name(aid)
        pm = b.user.get("pinmaps", {}).get(str(aid))
        chosen = b.user.get("maps", {}).get(str(aid))
        return {
            "name": name,
            "links": maps.links(name or "game"),
            "chosen": chosen,
            "pinmap": {**pm, "image_url": f"/mapimg/{aid}?v={int(pm.get('v', 0))}"}
            if pm and pm.get("image")
            else None,
        }

    def set_map(self, appid, choice):
        """Saves the map for a game: your own pins or a link. None forgets it."""
        import maps

        m = self._b.user.setdefault("maps", {})
        choice = choice or {}
        url = maps.clean_url(choice.get("url", ""))
        if choice.get("source") == "pins":
            m[str(int(appid))] = {"source": "pins", "url": "", "title": "Your pins"}
        elif url:
            m[str(int(appid))] = {
                "source": "link",
                "url": url,
                "title": str(choice.get("title", "") or "")[:120],
            }
        else:
            m.pop(str(int(appid)), None)
        self._b.save_user()
        return True

    def save_map_image(self, appid, data_url):
        """Your own map: saves the picked image."""
        import maps

        try:
            name = maps.save_image(int(appid), data_url)
        except ValueError as e:
            return {"ok": False, "message": str(e)}
        pm = self._b.user.setdefault("pinmaps", {}).setdefault(str(int(appid)), {"markers": []})
        pm.update(image=name, v=int(time.time()))
        self._b.save_user()
        return {"ok": True}

    def save_pins(self, appid, markers):
        pm = self._b.user.setdefault("pinmaps", {}).setdefault(str(int(appid)), {"markers": []})
        clean = []
        for mk in (markers or [])[:1000]:
            try:
                clean.append(
                    {
                        "x": round(float(mk["x"]), 5),
                        "y": round(float(mk["y"]), 5),
                        "label": str(mk.get("label", ""))[:120],
                        "api": str(mk.get("api") or "")[:200],
                        "done": bool(mk.get("done")),
                    }
                )
            except (KeyError, TypeError, ValueError):
                continue
        pm["markers"] = clean
        self._b.save_user()
        return {"ok": True, "count": len(clean)}

    def companion(self, action="toggle", appid=None):
        """Shows, hides or toggles the companion."""
        fn = self._b.ui_hooks.get("companion")
        if not fn:
            return {"ok": False, "message": "The companion only works in the app."}
        if appid:
            self._b.ui_hooks["companion_last"] = int(appid)
            n = (self._b.ui_hooks.get("companion_req") or [0, 0])[0] + 1
            self._b.ui_hooks["companion_req"] = [
                n,
                int(appid),
                time.time(),
            ]  # Switch the open page to it.
        threading.Thread(target=fn, args=(action,), daemon=True).start()
        return {"ok": True}
