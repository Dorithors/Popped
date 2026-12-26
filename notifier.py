r"""Achievement notifier: finds unlocks while you play and shows a popup.

  1. Every 0.5 s, read in the registry which games are running.
  2. Watch each game's stats file in Steam\appcache\stats. Steam writes it the moment you unlock something.
  3. When it changes, show a popup for anything new. The Steam Web API is the backup.
Popups show over borderless and windowed games, not exclusive fullscreen.
"""

from __future__ import annotations

import base64
import mimetypes
import sys
import threading
import time
from pathlib import Path

import backend
import controller
import ownpopup
import pergame
import sessions
import steamlocal

STEAM64_BASE = 76561197960265728
STEAM_APPS = r"Software\Valve\Steam\Apps"
HELPERS = {1182480}  # EALink, runs next to every EA game.
TOOLS = {250820, 431960, 1325860}  # SteamVR, Wallpaper Engine, VTube Studio: a game goes first.
# When Popped started, in the registry's own time (100 ns steps since 1601).
STARTED = int((time.time() + 11644473600) * 10_000_000)
SCAN_SECONDS = 3  # Looking through every app takes about 8 ms, so not on every check.

DEFAULT_NOTIFY = {
    "enabled": True,
    "celebrate": True,  # The 100% celebration.
    "missed": True,  # Show what you unlocked while Popped was closed.
    "style": "ps5",  # ps3, ps4, ps5, x360, xone, xseries or steam.
    "position": "default",  # default, top-left, top-center, top-right, bottom-left, bottom-center or bottom-right.
    "scale": 1.0,
    "volume": 0.8,
    "duration": 6,
    "monitor": 0,
    "gold_below": 5.0,  # PlayStation: under 5% is Gold,
    "silver_below": 20.0,  # under 20% Silver, else Bronze.
    "rare_below": 10.0,  # Xbox: under 10% is a rare achievement.
    "show_rarity": False,  # The rarity's name in the popup.
    "gamerscore": True,  # Xbox styles: a made-up G score based on rarity.
    "xbox_color": "#107c10",  # Xbox One and Series accent colour.
    "poll_seconds": 20,
    "startup": False,
}

STYLE_DEFAULT_POS = {
    "ps3": "top-right",
    "ps4": "top-left",
    "ps5": "top-right",
    "x360": "bottom-center",
    "xone": "bottom-center",
    "xseries": "bottom-center",
    "steam": "bottom-right",
}
OVERLAY_W, OVERLAY_H = 560, 200


OWN_PCT = {
    "common": 60.0,
    "uncommon": 15.0,
    "rare": 2.0,
}  # Test popups for one tier of your own design.


def tier_for(pct, completed: bool, settings: dict, style: str) -> str:
    playstation = style.startswith("ps")
    if completed:
        return "platinum" if playstation else "complete"
    if pct is None:
        return "bronze" if playstation else "normal"
    if playstation:
        return (
            "gold"
            if pct < settings["gold_below"]
            else "silver"
            if pct < settings["silver_below"]
            else "bronze"
        )
    return "rare" if pct < settings["rare_below"] else "normal"


def gamerscore(pct) -> int:
    if pct is None:
        return 10
    for limit, score in ((50, 5), (20, 10), (10, 20), (5, 30), (1, 50)):
        if pct >= limit:
            return score
    return 100


def read_registry(name: str):
    if sys.platform != "win32":
        return None
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
            return winreg.QueryValueEx(key, name)[0]
    except OSError:
        return None


def steam_app(appid: int) -> dict:
    """Steam's own notes on an app: installed, running, and when they last changed."""
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, rf"{STEAM_APPS}\{appid}") as key:
            out = {"changed": winreg.QueryInfoKey(key)[2]}
            for name in ("Installed", "Running"):
                try:
                    out[name] = winreg.QueryValueEx(key, name)[0]
                except OSError:
                    out[name] = 0
            return out
    except (ImportError, OSError):
        return {}


def steam_app_ids() -> list[int]:
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STEAM_APPS) as key:
            names = [winreg.EnumKey(key, i) for i in range(winreg.QueryInfoKey(key)[0])]
        return [int(name) for name in names if name.isdigit()]
    except (ImportError, OSError):
        return []


def scan_running(since: int = 0) -> list[int]:
    """Apps Steam marks as running, the last one started first."""
    running = []
    for appid in steam_app_ids():
        app = steam_app(appid)
        if app.get("Installed") and app.get("Running") and app["changed"] >= since:
            running.append((app["changed"], appid))
    return [appid for _, appid in sorted(running, reverse=True)]


last_scan: tuple[int, float, list[int]] = (0, 0.0, [])  # (RunningAppID, when, apps)


def running_apps() -> list[int]:
    """Every running game, the main one first.

    Steam names only one app in RunningAppID, and that can be a helper or a tool.
    """
    global last_scan
    try:
        named = int(read_registry("RunningAppID") or 0)
    except (TypeError, ValueError):
        named = 0
    if not named:
        return []  # Marks left behind by a crash don't count.
    scan = last_scan
    if scan[0] != named or time.monotonic() - scan[1] >= SCAN_SECONDS:
        # Popped itself, started through Steam, isn't a game. Then only marks made since it
        # started count, because an older one can be left behind by a crash.
        since = STARTED if named == controller.own_appid() else 0
        scan = last_scan = (named, time.monotonic(), scan_running(since))
    apps = [named] + [appid for appid in scan[2] if appid != named]
    if named == controller.own_appid():
        apps.remove(named)
    # sorted() keeps the order, so this only moves the tools to the back.
    return sorted((a for a in apps if a not in HELPERS), key=lambda a: a in TOOLS)


def running_appid() -> int:
    """The main running game, or 0."""
    return next(iter(running_apps()), 0)


def playing() -> bool:
    """A real game runs, not just a tool like Wallpaper Engine."""
    return any(appid not in TOOLS for appid in running_apps())


def steam_path() -> Path | None:
    path = read_registry("SteamPath")
    if path and Path(path).exists():
        return Path(path)
    for guess in (r"C:\Program Files (x86)\Steam", r"C:\Program Files\Steam"):
        if Path(guess).exists():
            return Path(guess)
    return None


class Watch:
    """One running game: what was unlocked already, and its stats file."""

    def __init__(self, appid: int, stats_file: Path | None):
        self.appid = appid
        self.stats_file = stats_file
        self.mtime = self.stats_mtime()
        self.last_poll = time.time()
        self.baseline: set[str] | None = None  # None: no answer yet.
        self.api_answer: dict[str, dict] = {}  # The last GetPlayerAchievements, by apiname.

    def stats_mtime(self) -> float:
        try:
            return self.stats_file.stat().st_mtime if self.stats_file else 0.0
        except OSError:
            return 0.0


def inline_sound(payload: dict) -> dict:
    """Your own sound as a data: URL, because the page can't load files from data/."""
    sound = payload.get("sound")
    if not sound or sound.startswith("data:"):
        return payload
    path = (backend.DATA.parent / sound).resolve()
    try:
        mime = mimetypes.guess_type(path.name)[0] or "audio/mpeg"
        encoded = base64.b64encode(path.read_bytes()).decode()
        return {**payload, "sound": f"data:{mime};base64,{encoded}"}
    except OSError:
        return {**payload, "sound": ""}


class Notifier:
    def __init__(self, app, show_callback):
        self.app = app
        self.show = show_callback  # show(payload) shows the popup.
        self.current = 0  # The main running game.
        self.watches: dict[int, Watch] = {}  # Every running game.
        self.history: list[dict] = []
        self.status = "idle"
        self.stopped = False
        self.session_app = 0
        self.session_beat = 0.0

    @property
    def settings(self) -> dict:
        return self.app.settings["notify"]

    def start(self):
        threading.Thread(target=self.loop, daemon=True).start()

    def stop(self):
        self.stopped = True

    @property
    def steamid(self):
        return (self.app.lib.get("player") or {}).get("steamid")

    def api_unlocked(self, watch: Watch) -> set[str] | None:
        key = self.app.settings.get("key")
        if not key or not self.steamid:
            return None
        answer = backend.steam_get(
            "ISteamUserStats/GetPlayerAchievements/v1/",
            {"key": key, "steamid": self.steamid, "appid": watch.appid, "l": "english"},
        )
        achievements = ((answer or {}).get("playerstats") or {}).get("achievements")
        if achievements is None:
            return None
        watch.api_answer = {a["apiname"]: a for a in achievements}
        return {a["apiname"] for a in achievements if a.get("achieved")}

    def local_unlocked(self, appid: int) -> dict[str, int] | None:
        """Unlocks from Steam's own stats file."""
        try:
            return steamlocal.unlocked(self.steamid, appid)
        except Exception:  # noqa: BLE001  An odd file: the Web API is the backup.
            return None

    def stats_path(self, appid: int) -> Path | None:
        steam = steam_path()
        if not steam or not self.steamid:
            return None
        account = int(self.steamid) - STEAM64_BASE
        return steam / "appcache" / "stats" / f"UserGameStats_{account}_{appid}.bin"

    def loop(self):
        while not self.stopped:
            try:
                self.tick()
            except Exception as e:  # Never let the watcher stop.
                self.status = f"error: {e}"
            time.sleep(0.5)  # Cheap enough to check twice a second.

    def track_session(self, appid: int):
        """Play sessions and the refresh after playing. Runs even when popups are off."""
        previous = self.session_app
        if appid != previous:
            try:
                if previous:
                    sessions.stop(previous)
                    live = self.app.session
                    if live and live.get("active") and live.get("appid") == previous:
                        self.app.end_session()  # The top bar timer stops with the game.
                    else:
                        self.app.game_ended(previous)
                if appid:
                    sessions.start(appid)
                    if self.app.auto_after_play:  # Main app: session timer for any game.
                        self.app.begin_session(appid, from_steam=True)
                        self.app.game_started(appid)  # The companion opens by itself.
            except Exception:  # noqa: BLE001  The session log never stops popups.
                pass
            self.session_app, self.session_beat = appid, time.time()
            if previous:
                self.app.companion_done()
        elif appid and time.time() - self.session_beat >= 60:
            self.session_beat = time.time()
            try:
                sessions.beat(appid)
            except Exception:  # noqa: BLE001
                pass

    def tick(self):
        apps = running_apps()
        self.current = apps[0] if apps else 0
        self.track_session(self.current)
        if not self.settings.get("enabled"):
            self.watches.clear()
            self.status = "off"
            return
        for appid in [a for a in self.watches if a not in apps]:
            del self.watches[appid]
        for appid in apps:
            watch = self.watches.get(appid)
            if watch:
                self.check(watch)
            else:
                self.watches[appid] = self.start_watch(appid)
        if apps:
            self.status = "watching " + ", ".join(self.game_name(a) for a in apps)
        else:
            self.status = (
                "waiting for a game" if sys.platform == "win32" else "only works on Windows"
            )

    def game_name(self, appid: int) -> str:
        return (self.app._games_by_id.get(appid) or {}).get("name") or str(appid)

    def start_watch(self, appid: int) -> Watch:
        watch = Watch(appid, self.stats_path(appid))
        # None means no answer yet. The first answer becomes the baseline.
        answers = [self.local_unlocked(appid), self.api_unlocked(watch)]
        found = [answer for answer in answers if answer is not None]
        watch.baseline = set().union(*found) if found else None
        return watch

    def check(self, watch: Watch):
        """Shows popups for anything unlocked since the last check."""
        appid = watch.appid
        mtime = watch.stats_mtime()
        changed = mtime != watch.mtime
        due = time.time() - watch.last_poll >= float(self.settings.get("poll_seconds", 20))
        if not (changed or due):
            return
        watch.mtime = mtime
        watch.last_poll = time.time()
        if changed and watch.baseline is not None:
            # Steam's stats file knows right away, the Web API can be minutes behind.
            local = self.local_unlocked(appid)
            new = set(local or {}) - watch.baseline
            if new:
                watch.baseline |= new
                self.announce(watch, new, times=local)
                return
            if local is not None:
                changed = False  # A stat changed, not an achievement.
                if not due:
                    return
        # The Web API as a backup.
        for wait in (0, 2, 4, 8) if changed else (0,):
            time.sleep(wait)
            got = self.api_unlocked(watch)
            if got is None:
                continue
            if watch.baseline is None:  # First answer for this game: nothing new.
                watch.baseline = got
                break
            new = got - watch.baseline
            if new:
                watch.baseline |= got
                self.announce(watch, new)
                break

    def tell(self, payload: dict):
        """A real unlock: on your screen and on your stream."""
        self.show(payload)
        if self.app.stream:
            self.app.stream.show(payload)

    def announce(self, watch: Watch, new_apis: set[str], times: dict | None = None):
        appid = watch.appid
        game = self.app._games_by_id.get(appid) or {}
        known = {a["api"]: a for a in game.get("achievements", [])}
        answer = dict(watch.api_answer)
        total = len(answer) or game.get("total_ach", 0)  # Counted before local times are added.
        for api, unlocked_at in (times or {}).items():  # Unlock times from the stats file.
            if api in new_apis:
                answer[api] = {**answer.get(api, {}), "unlocktime": unlocked_at}
        unlocked_now = len(watch.baseline or ())
        new = sorted(new_apis, key=lambda api: answer.get(api, {}).get("unlocktime", 0))

        def unlock_time(api):
            return answer.get(api, {}).get("unlocktime") or int(time.time())

        try:  # Add them to the live session.
            self.app.session_unlocked(
                appid,
                [
                    {
                        "api": api,
                        "name": known.get(api, {}).get("name", api),
                        "icon": known.get(api, {}).get("icon", ""),
                        "pct": known.get(api, {}).get("pct"),
                        "t": unlock_time(api),
                    }
                    for api in new
                ],
            )
        except Exception:  # noqa: BLE001
            pass
        # Popups can be switched off per game (game properties).
        show = self.tell if appid not in self.app.user.get("no_popups", []) else (lambda p: None)
        for number, api in enumerate(new, 1):
            ach, from_api = known.get(api, {}), answer.get(api, {})
            if ach:
                ach["achieved"], ach["t"] = True, unlock_time(api)
            completed = bool(number == len(new) and total and unlocked_now >= total)
            payload = self.build_payload(
                game=game.get("name", from_api.get("name", "")),
                name=ach.get("name") or from_api.get("name") or api,
                desc=ach.get("desc") or from_api.get("description", ""),
                icon=ach.get("icon", ""),
                pct=ach.get("pct"),
                appid=appid,
            )
            self.history.insert(0, {**payload, "t": int(time.time())})
            del self.history[50:]
            show(payload)
            finished_set = None if completed else self.set_completed(appid, api, known)
            if finished_set:  # This unlock finished an achievement set.
                progress = {"unlocked": finished_set["total"], "total": finished_set["total"]}
                show(
                    self.completion_payload(payload, finished_set["name"], "Set complete", progress)
                )
            if completed:  # A 100% popup follows the last achievement.
                show(self.completion_payload(payload, payload["game"], "All achievements unlocked"))
        backend.save_json(backend.F_LIBRARY, self.app.lib)
        self.app.unlocks_seen += len(new)
        self.app.find_perfect()

    def completion_payload(self, payload: dict, name: str, desc: str, progress=None) -> dict:
        return self.build_payload(
            game=payload["game"],
            name=name,
            desc=desc,
            icon=payload["icon"],
            pct=None,
            appid=payload["appid"],
            is_completion=True,
            progress=progress,
        )

    def set_completed(self, appid: int, api: str, known: dict):
        """The achievement set this unlock just finished, if any."""
        sets = self.app.sets.get(str(appid)) or {}
        set_of = sets.get("of") or {}
        groups = {group["id"]: group for group in sets.get("groups") or []}
        group = set_of.get(api)
        if group is None or len(groups) < 2 or group not in groups:
            return None
        archived = set(sets.get("arch") or [])
        apis = [a for a, g in set_of.items() if g == group and a not in archived]
        if not apis or not all((known.get(a) or {}).get("achieved") for a in apis):
            return None
        return {"name": groups[group].get("name") or "Base game", "total": len(apis)}

    def build_payload(
        self,
        game,
        name,
        desc,
        icon,
        pct,
        appid=0,
        is_completion=False,
        style=None,
        tier=None,
        progress=None,
    ) -> dict:
        settings = self.settings
        own_sound = ""
        if not style:  # Your choices for this game (its properties).
            style = self.app.user["popup_styles"].get(str(appid))
            own_sound = self.game_sound(appid, is_completion)
        style = style or settings["style"]
        if not ownpopup.is_style(self.app.settings, style):  # A design you deleted.
            style = (
                settings["style"]
                if ownpopup.is_style(self.app.settings, settings["style"])
                else "steam"
            )
        design = ownpopup.design_of(self.app.settings, style)
        own_key = ""
        if design:  # Your own design: its base style draws it.
            asked = tier in ownpopup.KEYS
            own_key = (
                tier
                if asked
                else ownpopup.key_for(tier or tier_for(pct, is_completion, settings, "ps"))
            )
            is_completion = is_completion or own_key == "done"
            pid, style = style[4:], design["base"]
            base_pct = OWN_PCT.get(own_key, pct) if asked else pct
            tier = tier_for(base_pct, is_completion, settings, "ps" if style == "blank" else style)
        tier = tier or tier_for(pct, is_completion, settings, style)
        position = settings.get("position", "default")
        if position == "default":
            position = STYLE_DEFAULT_POS.get(style, "top-right")
        owned = self.app._games_by_id.get(appid) if appid else None
        if not progress and owned:
            unlocked = sum(1 for a in owned["achievements"] if a["achieved"])
            progress = {"unlocked": unlocked, "total": owned["total_ach"]}
        payload = {
            "style": style,
            "tier": tier,
            "game": game,
            "name": name,
            "desc": desc,
            "icon": backend.icon_url(icon),
            "progress": progress,
            "pct": pct,
            "rarity": None
            if is_completion or not settings.get("show_rarity")
            else backend.rarity_tier(pct, self.app.settings),
            "appid": appid,
            "position": position,
            "scale": float(settings.get("scale", 1)),
            "volume": float(settings.get("volume", 0.8)),
            "duration": float(settings.get("duration", 6)),
            "gamerscore": gamerscore(pct) if settings.get("gamerscore") else None,
            "sound": own_sound or self.custom_sound(style, tier),
            "completion": is_completion,
            "xbox_color": settings.get("xbox_color", "#107c10"),
        }
        if design:
            ownpopup.dress(payload, pid, design, own_key)
            if own_sound:
                payload["sound"] = own_sound
        return payload

    def custom_sound(self, style: str, tier: str) -> str:
        """Path to your own sound file, if there is one."""
        sounds = backend.DATA / "sounds"
        for folder in (sounds / style, sounds):
            for ext in ("mp3", "wav", "ogg", "m4a"):
                file = folder / f"{tier}.{ext}"
                if file.exists():
                    return file.relative_to(backend.DATA.parent).as_posix()
        return ""

    def game_sound(self, appid: int, completion: bool) -> str:
        """Path to your own sound for this game, if there is one."""
        file = pergame.game_sound(appid, completion)
        return file.relative_to(backend.DATA.parent).as_posix() if file else ""

    def preview_game(self, appid: int, completion: bool):
        """A test popup with the style and sound you picked for this game."""
        game = self.app._games_by_id.get(appid)
        if not game:
            return None
        achs = game["achievements"]
        ach = next((a for a in achs if a.get("icon") and not a.get("hidden")), None) or achs[0]
        payload = self.build_payload(
            game=game["name"],
            name=ach["name"],
            desc=ach["desc"],
            icon=ach["icon"],
            pct=ach["pct"],
            appid=appid,
        )
        if completion:
            total = {"unlocked": len(achs), "total": len(achs)}
            payload = self.completion_payload(
                payload, game["name"], "All achievements unlocked", total
            )
        self.show(payload)
        return payload

    def preview(self, style: str | None = None, tier: str | None = None, show=None):
        """Shows a test popup, with a real achievement from your library when possible."""
        sample = next(
            (
                (g, a)
                for g in self.app.lib.get("games", [])
                for a in g.get("achievements", [])
                if a.get("icon") and a["achieved"]
            ),
            None,
        )
        style = style or self.settings["style"]
        if sample:
            game, ach = sample
            game_name, name, desc, icon, pct = (
                game["name"],
                ach["name"],
                ach["desc"],
                ach["icon"],
                ach["pct"],
            )
        else:
            game_name, name, desc, icon, pct = (
                "Sample Game",
                "Speed Demon",
                "Finish a level in under 60 seconds",
                "sample-icon.svg",
                4.2,
            )
        tier = tier or tier_for(pct, False, self.settings, style)
        completion = tier in ("platinum", "complete", "done")
        payload = self.build_payload(
            game=game_name,
            name=game_name if completion else name,
            desc="All achievements unlocked" if completion else desc,
            icon=icon,
            pct=pct,
            is_completion=completion,
            style=style,
            tier=tier,
            appid=sample[0]["appid"] if sample else 0,
        )
        if completion:  # Show a full bar like a real completion.
            total = (payload.get("progress") or {}).get("total") or 40
            payload["progress"] = {"unlocked": total, "total": total}
        elif not payload.get("progress"):
            payload["progress"] = {"unlocked": 12, "total": 40}
        (show or self.show)(payload)
        return payload
