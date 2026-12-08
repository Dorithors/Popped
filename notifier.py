"""
Achievement notifier: detects unlocks while you play and shows a console-style popup.

How detection works (Windows):
  1. Every 0.5 s, read HKCU\\Software\\Valve\\Steam\\RunningAppID to see which game is running.
  2. Watch Steam\\appcache\\stats\\UserGameStats_<accountid>_<appid>.bin. Steam rewrites it
     the moment an achievement unlocks.
  3. When it changes (or every `poll_seconds` as a backup), ask the Steam Web API which
     achievements are unlocked and show a popup for anything new.
No Steamworks SDK needed. Popups appear over borderless/windowed games, not exclusive fullscreen.
"""
from __future__ import annotations

import sys
import threading
import time
from pathlib import Path

STEAM64_BASE = 76561197960265728

DEFAULT_NOTIFY = {
    "enabled": True,
    "style": "ps5",            # ps3 | ps4 | ps5 | x360 | xone | xseries | steam
    "position": "default",     # default | top-left | top-center | top-right | bottom-left | bottom-center | bottom-right
    "scale": 1.0,
    "volume": 0.8,
    "duration": 6,
    "monitor": 0,
    "gold_below": 5.0,         # PlayStation: < 5% = Gold
    "silver_below": 20.0,      #              < 20% = Silver, else Bronze
    "rare_below": 10.0,        # Xbox: < 10% = Rare achievement
    "gamerscore": True,        # Xbox styles: show a made-up G score based on rarity
    "xbox_color": "#107c10",   # Xbox One / Series accent colour
    "poll_seconds": 20,
    "startup": False,
}

STYLE_DEFAULT_POS = {"ps3": "top-right", "ps4": "top-left", "ps5": "top-right",
                     "x360": "bottom-center", "xone": "bottom-center", "xseries": "bottom-center",
                     "steam": "bottom-right"}
OVERLAY_W, OVERLAY_H = 560, 200


def tier_for(pct, completed: bool, cfg: dict, style: str) -> str:
    if completed:
        return "platinum" if style.startswith("ps") else "complete"
    if style.startswith("ps"):
        if pct is not None and pct < cfg["gold_below"]:
            return "gold"
        if pct is not None and pct < cfg["silver_below"]:
            return "silver"
        return "bronze"
    return "rare" if pct is not None and pct < cfg["rare_below"] else "normal"


def gamerscore(pct) -> int:
    if pct is None:
        return 10
    for limit, g in ((50, 5), (20, 10), (10, 20), (5, 30), (1, 50)):
        if pct >= limit:
            return g
    return 100


def read_registry(name: str):
    if not sys.platform.startswith("win"):
        return None
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
            return winreg.QueryValueEx(k, name)[0]
    except OSError:
        return None


def running_appid() -> int:
    v = read_registry("RunningAppID")
    try:
        return int(v or 0)
    except (TypeError, ValueError):
        return 0


def steam_path() -> Path | None:
    p = read_registry("SteamPath")
    if p and Path(p).exists():
        return Path(p)
    for guess in (r"C:\Program Files (x86)\Steam", r"C:\Program Files\Steam"):
        if Path(guess).exists():
            return Path(guess)
    return None


class Notifier:
    def __init__(self, backend, show_callback):
        self.b = backend
        self.show = show_callback          # show(payload) -> displays the popup
        self.current = 0
        self.baseline: set[str] = set()
        self.stats_file: Path | None = None
        self.mtime = 0.0
        self.last_poll = 0.0
        self.history: list[dict] = []
        self.status = "idle"
        self._stop = False

    @property
    def cfg(self) -> dict:
        return self.b.settings["notify"]

    def start(self):
        threading.Thread(target=self._loop, daemon=True).start()

    def stop(self):
        self._stop = True

    # ------------------------------------------------------------------ #
    def _api_unlocked(self, appid: int) -> set[str] | None:
        from backend import steam_get
        key = self.b.settings.get("key")
        steamid = (self.b.lib.get("player") or {}).get("steamid")
        if not key or not steamid:
            return None
        pa = steam_get("ISteamUserStats/GetPlayerAchievements/v1/",
                       {"key": key, "steamid": steamid, "appid": appid, "l": "english"})
        achs = (((pa or {}).get("playerstats") or {}).get("achievements"))
        if achs is None:
            return None
        self._last_raw = {a["apiname"]: a for a in achs}
        return {a["apiname"] for a in achs if a.get("achieved")}

    def _local_unlocked(self, appid: int) -> dict[str, int] | None:
        """Unlocks from Steam's own stats cache: written the moment you unlock something."""
        try:
            import steamlocal
            return steamlocal.unlocked((self.b.lib.get("player") or {}).get("steamid"), appid)
        except Exception:  # noqa: BLE001  odd file: fall back to the Web API
            return None

    def _stats_path(self, appid: int) -> Path | None:
        sp = steam_path()
        steamid = (self.b.lib.get("player") or {}).get("steamid")
        if not sp or not steamid:
            return None
        return sp / "appcache" / "stats" / f"UserGameStats_{int(steamid) - STEAM64_BASE}_{appid}.bin"

    def _loop(self):
        while not self._stop:
            try:
                self._tick()
            except Exception as e:  # never let the watcher die
                self.status = f"error: {e}"
            time.sleep(0.5)   # only a timestamp and a registry value are read: cheap enough to check twice a second

    def _track_session(self, appid: int):
        """Play session log (sessions.py) and the after-playing refresh: runs even when popups are off."""
        import sessions
        prev = getattr(self, "sess_app", 0)
        if appid != prev:
            try:
                if prev:
                    sessions.stop(prev)
                    live = self.b.session
                    if live and live.get("active") and live.get("appid") == prev:
                        self.b.end_session()          # the top-bar timer stops with the game (it calls game_ended)
                    else:
                        self.b.game_ended(prev)
                if appid:
                    sessions.start(appid)
                    if getattr(self.b, "auto_after_play", False):   # main app: live session timer for any game
                        self.b.begin_session(appid, from_steam=True)
                        self.b.game_started(appid)                     # companion opens by itself if prepared
            except Exception:  # noqa: BLE001  logging must never break popups
                pass
            self.sess_app, self.sess_beat = appid, time.time()
        elif appid and time.time() - getattr(self, "sess_beat", 0) >= 60:
            self.sess_beat = time.time()
            try:
                sessions.beat(appid)
            except Exception:  # noqa: BLE001
                pass

    def _tick(self):
        appid = running_appid()
        self._track_session(appid)
        if not self.cfg.get("enabled"):
            self.status = "off"
            return
        if appid != self.current:
            self.current = appid
            self.baseline, self.stats_file, self.mtime = None, None, 0.0
            if appid:
                local = self._local_unlocked(appid)
                api = self._api_unlocked(appid)
                # None = no answer from either yet: the first one becomes the baseline later (an empty
                # baseline would announce every achievement you already have)
                have = [x for x in (local, api) if x is not None]
                self.baseline = set().union(*have) if have else None
                self.stats_file = self._stats_path(appid)
                self.mtime = self._mtime()
                self.last_poll = time.time()
                g = self.b._games_by_id.get(appid)
                self.status = f"watching {g['name'] if g else appid}"
            else:
                self.status = "waiting for a game"
            return
        if not appid:
            self.status = "waiting for a game" if sys.platform.startswith("win") else "only works on Windows"
            return
        changed = self._mtime() != self.mtime
        due = time.time() - self.last_poll >= float(self.cfg.get("poll_seconds", 20))
        if not (changed or due):
            return
        self.mtime = self._mtime()
        self.last_poll = time.time()
        if changed and self.baseline is not None:
            # Steam's local stats cache knows at once; the Web API can lag minutes behind (issue #3)
            local = self._local_unlocked(appid)
            new = set(local or {}) - self.baseline
            if new:
                self.baseline |= new
                self._announce(appid, new, times=local)
                return
            if local is not None:
                changed = False   # the file changed for a stat, not an unlock: no need to hurry the Web API
                if not due:
                    return
        # the Web API as a backup (games this PC has no stats file for); it can lag the local file
        for wait in ((0, 2, 4, 8) if changed else (0,)):
            time.sleep(wait)
            got = self._api_unlocked(appid)
            if got is None:
                continue
            if self.baseline is None:   # first answer for this game: that's what you had, nothing new
                self.baseline = got
                break
            new = got - self.baseline
            if new:
                self.baseline |= got
                self._announce(appid, new)
                break

    def _mtime(self) -> float:
        try:
            return self.stats_file.stat().st_mtime if self.stats_file else 0.0
        except OSError:
            return 0.0

    def _announce(self, appid: int, new_apis: set[str], times: dict | None = None):
        g = self.b._games_by_id.get(appid)
        meta = {a["api"]: a for a in (g or {}).get("achievements", [])}
        raw = dict(getattr(self, "_last_raw", {}))
        total = len(raw) or (g or {}).get("total_ach", 0)
        for a, t in (times or {}).items():   # unlock times from the local stats cache
            if a in new_apis:
                raw[a] = {**raw.get(a, {}), "unlocktime": t}
        unlocked_now = len(self.baseline)
        items = sorted(new_apis, key=lambda a: raw.get(a, {}).get("unlocktime", 0))
        try:   # feed the live session (and its goal) right away
            self.b.session_unlocked(appid, [{"api": a, "name": meta.get(a, {}).get("name", a), "icon": meta.get(a, {}).get("icon", ""),
                                             "pct": meta.get(a, {}).get("pct"), "t": raw.get(a, {}).get("unlocktime") or int(time.time())} for a in items])
        except Exception:  # noqa: BLE001
            pass
        for i, api in enumerate(items):
            m = meta.get(api, {})
            if m:
                m["achieved"], m["t"] = True, raw.get(api, {}).get("unlocktime") or int(time.time())
            completed = (i == len(items) - 1) and total and unlocked_now >= total
            payload = self.build_payload(
                game=(g or {}).get("name", raw.get(api, {}).get("name", "")),
                name=m.get("name") or raw.get(api, {}).get("name") or api,
                desc=m.get("desc") or raw.get(api, {}).get("description", ""),
                icon=m.get("icon", ""), pct=m.get("pct"), completed=bool(completed), appid=appid)
            self.history.insert(0, {**payload, "t": int(time.time())})
            del self.history[50:]
            self.show(payload)
            done_set = None if completed else self._set_completed(appid, api, meta)
            if done_set:   # Steam's achievement sets: this unlock finished one ("Set complete")
                self.show(self.build_payload(game=payload["game"], name=done_set["name"], desc="Set complete",
                                             icon=payload["icon"], pct=None, completed=True, appid=appid, is_completion=True,
                                             progress={"unlocked": done_set["total"], "total": done_set["total"]}))
            if completed:  # a 100% popup follows the last achievement
                self.show(self.build_payload(game=payload["game"], name=payload["game"],
                                             desc="All achievements unlocked", icon=payload["icon"],
                                             pct=None, completed=True, appid=appid, is_completion=True))
        from backend import save_json, F_LIBRARY
        save_json(F_LIBRARY, self.b.lib)

    def _set_completed(self, appid: int, api: str, meta: dict):
        """The achievement set (Steam's base game / DLC / mode groups) this unlock just completed, if any."""
        c = self.b.sets.get(str(appid)) or {}
        of, groups = c.get("of") or {}, {gr["id"]: gr for gr in c.get("groups") or []}
        gid = of.get(api)
        if gid is None or len(groups) < 2 or gid not in groups:
            return None
        arch = set(c.get("arch") or [])
        apis = [a for a, g in of.items() if g == gid and a not in arch]
        if not apis or not all((meta.get(a) or {}).get("achieved") for a in apis):
            return None
        return {"name": groups[gid].get("name") or "Base game", "total": len(apis)}

    def build_payload(self, game, name, desc, icon, pct, completed, appid=0, is_completion=False,
                      style=None, tier=None, progress=None) -> dict:
        cfg = self.cfg
        style = style or cfg["style"]
        tier = tier or tier_for(pct, is_completion, cfg, style)
        pos = cfg.get("position", "default")
        if pos == "default":
            pos = STYLE_DEFAULT_POS.get(style, "top-right")
        g = self.b._games_by_id.get(appid) if appid else None
        progress = progress or ({"unlocked": sum(1 for x in g["achievements"] if x["achieved"]), "total": g["total_ach"]} if g else None)
        from backend import icon_url
        icon = icon_url(icon)
        return {"style": style, "tier": tier, "game": game, "name": name, "desc": desc, "icon": icon,
                "progress": progress,
                "pct": pct, "appid": appid, "position": pos, "scale": float(cfg.get("scale", 1)),
                "volume": float(cfg.get("volume", .8)), "duration": float(cfg.get("duration", 6)),
                "gamerscore": gamerscore(pct) if cfg.get("gamerscore") else None,
                "sound": self.custom_sound(style, tier), "completion": is_completion,
                "xbox_color": cfg.get("xbox_color", "#107c10")}

    def custom_sound(self, style: str, tier: str) -> str:
        """Return a relative path to a user-supplied sound file, if one exists."""
        from backend import DATA
        base = DATA / "sounds"
        for folder in (base / style, base):
            for ext in ("mp3", "wav", "ogg", "m4a"):
                f = folder / f"{tier}.{ext}"
                if f.exists():
                    return f.relative_to(DATA.parent).as_posix()
        return ""

    def preview(self, style: str | None = None, tier: str | None = None):
        """Show a sample popup using a real achievement from your library if possible."""
        sample = None
        for g in self.b.lib.get("games", []):
            for a in g.get("achievements", []):
                if a.get("icon") and a["achieved"]:
                    sample = (g, a)
                    break
            if sample:
                break
        style = style or self.cfg["style"]
        if sample:
            g, a = sample
            game, name, desc, icon, pct = g["name"], a["name"], a["desc"], a["icon"], a["pct"]
        else:
            game, name, desc, icon, pct = "Sample Game", "Speed Demon", "Finish a level in under 60 seconds", "sample-icon.svg", 4.2
        if not tier:
            tier = tier_for(pct, False, self.cfg, style)
        completion = tier in ("platinum", "complete")
        p = self.build_payload(game=game, name=game if completion else name,
                               desc="All achievements unlocked" if completion else desc, icon=icon, pct=pct,
                               completed=completion, is_completion=completion, style=style, tier=tier,
                               appid=sample[0]["appid"] if sample else 0)
        if completion:   # the sample game isn't really finished: show the full bar a real completion has
            total = (p.get("progress") or {}).get("total") or 40
            p["progress"] = {"unlocked": total, "total": total}
        elif not p.get("progress"):
            p["progress"] = {"unlocked": 12, "total": 40}
        self.show(p)
        return p
