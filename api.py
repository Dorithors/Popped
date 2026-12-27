"""The API the UI calls. Every method takes and returns JSON values.

Each topic's calls live next to its code; this file puts them together.
"""

from __future__ import annotations


import threading

import alerts
import backlog
import owntags
import backend
import celebrate
import challenges
import coop
import community
import controller
import gamerun
import counters
import desktop
import discord_rpc
import export
import feeds
import friends
import library
import live
import ownart
import ownpopup
import pergame
import presets
import recommend
import retro
import cards
import guides
import moments
import plans
import refresh
import report
import steamlocal
import store
import stream
import ui_style
import uisounds
import updater
import quests
import records
import salecal
import timeline
import xp


VIEW_LOCK = threading.Lock()


class Api(
    updater.UpdatesApi,
    report.ReportApi,
    export.ExportApi,  # With the backups.
    desktop.DesktopApi,
    refresh.RefreshApi,
    library.LibraryApi,
    friends.FriendsApi,
    live.LiveApi,
    stream.StreamApi,
    ownart.OwnArtApi,
    ownpopup.OwnPopupApi,
    counters.CountersApi,
    recommend.RecommendApi,
    cards.CardsApi,
    guides.GuidesApi,
    moments.MomentsApi,
    plans.PlansApi,
    xp.XpApi,
    timeline.TimelineApi,
    salecal.SalesApi,
    records.RecordsApi,
    quests.QuestsApi,
    retro.RetroApi,
    backlog.BacklogApi,
    owntags.OwnTagsApi,
    pergame.PerGameApi,
    ui_style.StyleApi,
    presets.PresetsApi,
    uisounds.SoundsApi,
    celebrate.CelebrateApi,
    store.StoreApi,
    feeds.FeedsApi,
    community.ReaderApi,
    alerts.AlertsApi,
    challenges.ChallengesApi,
    coop.CoopApi,
    discord_rpc.DiscordApi,
    controller.ControllerApi,
    gamerun.GameRunApi,
):
    """Everything the UI calls."""

    def log_client_error(self, message="", where="page"):
        """Errors in Popped's own page."""
        backend.log_error(f"page: {str(where)[:80]}", str(message)[:4000])
        return True

    def __init__(self, backend: backend.Backend):
        self._b = backend

    # Boot and status.
    def bootstrap(self):
        b = self._b
        return {
            "settings": {
                **{k: v for k, v in b.settings.items() if k not in backend.SECRETS},
                "key_set": bool(b.settings["key"]),
                "sgdb_set": bool(b.settings.get("sgdb_key")),
                "yt_set": bool(b.settings.get("yt_key")),
                "ra_set": bool(b.settings.get("ra_key")),
            },
            "player": b.lib.get("player"),
            "refreshed_at": b.lib.get("refreshed_at"),
            "has_data": bool(b.lib.get("games")),
            "pace": b.pace_factor(),
            "art_base": f"http://127.0.0.1:{b.art_port}" if b.art_port else "",
            "view": self._view(),
            "own_art": ownart.every() if b.art_port else {},
            "background": ui_style.version() if b.art_port else 0,
            "frame": "custom" if b.ui_hooks.get("own_frame") else "native",
            "text_used": getattr(b, "text_used", None),
            "full": self.full_screen(),
            "icon": self.app_icon(),
            "version": backend.VERSION,
            "installed": backend.INSTALLED,
        }

    def win(self, what):
        """Window buttons: min, max, close, or top / topleft / topright to resize.
        Returns whether the window is maximized.
        """
        fn = self._b.ui_hooks.get("win")
        return fn(str(what)) if fn else False

    def full_screen(self, on=None):
        """Full screen on (True), off (False) or the other one ("toggle"). None only asks."""
        fn = self._b.ui_hooks.get("full")
        return {"on": bool(fn and fn(on)), "text": getattr(self._b, "text_used", None)}

    # How you left the pages (sorts, filters, cover size). The page keeps a copy, but that one
    # is tied to its address, so this file is the one that counts.
    def _view(self):
        data = backend.load_json(backend.F_VIEW, {})
        data = data if isinstance(data, dict) else {}
        return {k: v for k, v in data.items() if isinstance(v, str)}

    def save_view(self, changes):
        with VIEW_LOCK:
            view = self._view()
            for key, value in dict(changes or {}).items():
                view.pop(key, None)
                if isinstance(value, str) and len(key) < 80 and len(value) < 50_000:
                    view[key] = value
            while len(view) > 1000:
                view.pop(next(iter(view)))
            backend.save_json(backend.F_VIEW, view)
        return True

    def status(self):
        b = self._b
        try:
            downloads = b.with_own_names(steamlocal.downloads())
        except Exception:  # noqa: BLE001  Steam files are optional
            downloads = []
        return {
            "refresh": b.progress,
            "friends": b.friend_progress,
            "downloads": downloads,
            "wishlist": {k: b.wishlist.get(k) for k in ("running", "done", "total", "error")},
            "session": b.session_status(),
            "play": b.run.state(),
            "unlocks": b.unlocks_seen,
            "retro": retro.progress["v"],
            "low_res": b.low_res(),
            "quiet": bool(b.settings["quiet"]),
            "alerts": b.ui_hooks["alerts"].fresh() if "alerts" in b.ui_hooks else 0,
            "perfect": celebrate.waiting(b) if b.ui_hooks.get("visible", lambda: True)() else [],
            "update": b.updater.offer() if getattr(b, "updater", None) else "",
        }

    # Settings.
    def save_settings(self, new):
        b = self._b
        new = dict(new or {})
        new.pop("key_set", None)
        new.pop("sgdb_set", None)
        new.pop("yt_set", None)
        new.pop("ra_set", None)
        for secret in backend.SECRETS:
            if new.get(secret) in (None, "", "__keep__"):
                new.pop(secret, None)
        old_identity = (b.settings["key"], b.settings["user"])
        b.settings = backend.typed_merge(b.settings, new)
        b.clean_settings()
        b.save_settings()
        if "companion" in new and "companion_layout" in b.ui_hooks:
            threading.Thread(target=b.ui_hooks["companion_layout"], daemon=True).start()
        if "stream" in new and b.stream:
            b.stream.changed.set()
        changed = old_identity != (b.settings["key"], b.settings["user"])
        return {"ok": True, "identity_changed": changed, "pace": b.pace_factor()}

    def close_choice(self, choice, remember=True):
        """What to do when the window closes: tray or quit."""
        if choice not in ("tray", "quit"):
            return False
        if remember:
            self._b.settings["close_action"] = choice
            self._b.save_settings()
        fn = self._b.ui_hooks.get("hide" if choice == "tray" else "quit")
        if fn:
            threading.Thread(target=fn, daemon=True).start()
        return True
