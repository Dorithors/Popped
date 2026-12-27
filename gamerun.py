"""A game while it starts, runs and stops: what the Play buttons show, and Stop.

Steam has no public way to stop a game, so Popped does it: first it asks the game to close,
like clicking its ✕. Only when that doesn't work can you force it, after a second question.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

import notifier
import steamlocal

LAUNCH = 60  # Seconds before "Launching…" gives up, e.g. when you closed Steam's own question.
STEAM_FIRST = 150  # Steam itself had to start too.
PATIENCE = 10  # After this many seconds Stop becomes Force stop.


class GameRun:
    def __init__(self):
        self.launching: dict[int, float] = {}  # {appid: until when}
        self.stopping: dict[int, float] = {}  # {appid: when you asked}

    def launched(self, appid: int, steam_first: bool) -> None:
        if appid not in notifier.running_apps():
            self.launching[appid] = time.time() + (STEAM_FIRST if steam_first else LAUNCH)

    def state(self) -> dict:
        """For status(): the games that start, run and stop. `force`: didn't stop when asked."""
        running, now = notifier.running_apps(), time.time()
        for appid, until in list(self.launching.items()):
            if appid in running or now > until:
                self.launching.pop(appid, None)
        for appid in [a for a in self.stopping if a not in running]:
            self.stopping.pop(appid, None)
        asked = dict(self.stopping)
        return {
            "launching": list(self.launching),
            "running": running,
            "stopping": [a for a, at in asked.items() if now - at < PATIENCE],
            "force": [a for a, at in asked.items() if now - at >= PATIENCE],
        }

    def stop(self, appid: int, force: bool = False) -> dict:
        if sys.platform != "win32" or appid not in notifier.running_apps():
            return {"ok": False, "message": "This game isn't running any more."}
        import win32util as win32

        folder = game_folder(appid)
        programs = win32.programs_in(folder) if folder else {}
        if not programs:
            return {
                "ok": False,
                "message": "Popped can't find this game's program. Close it in the game itself.",
            }
        if force:
            if not all([win32.end_program(pid, path) for pid, path in programs.items()]):
                return {
                    "ok": False,
                    "message": "Windows doesn't let Popped stop this game. Close it in the game itself.",
                }
            return {"ok": True}
        asked = win32.close_windows(set(programs))
        # Without a window there's nothing to ask: Force stop shows right away.
        self.stopping[appid] = time.time() - (0 if asked else PATIENCE)
        return {"ok": True}


def game_folder(appid: int) -> Path | None:
    """The game's own folder, and never a bigger one: everything that runs in it gets stopped."""
    app = steamlocal.installed().get(appid)
    folder = steamlocal.install_folder(app) if app else None
    if not app or not folder:
        return None
    common = (Path(app["library"]) / "steamapps" / "common").resolve()
    folder = folder.resolve()
    return folder if common in folder.parents else None


class GameRunApi:
    """What the UI calls."""

    _b: object

    def stop_game(self, appid, force=False):
        return self._b.run.stop(int(appid), force is True)  # type: ignore[attr-defined]
