#!/usr/bin/env python3
"""
Popped: an alternative Steam client for achievement hunting.

    python popped.py              open the app window
    python popped.py --browser    open in your web browser instead
    python popped.py --notifier   only the achievement popups
    python popped.py --demo       try it with preset games
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import queue
import re
import shutil
import socket
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, cast

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
if "--demo" in sys.argv:  # Keep demo data away from your real data.
    if (HERE / "installed.txt").exists():
        demo_base = Path(os.environ.get("APPDATA") or Path.home()) / "Popped"
    else:
        demo_base = HERE
    os.environ.setdefault("POPPED_DATA", str(demo_base / "data-demo"))

import alertrules  # noqa: E402
import backend  # noqa: E402
import backup  # noqa: E402
import api  # noqa: E402
import controller  # noqa: E402
import desktop  # noqa: E402
import retro  # noqa: E402
from notifier import OVERLAY_H, OVERLAY_W, Notifier, inline_sound, playing, running_appid  # noqa: E402

try:
    import win32util as win32  # Windows only.
except Exception:
    win32 = None

UI = HERE / "ui"
OVERLAY_TITLE = "Popped notifications"
UI_PORT = 42001  # pywebview's default port. The page's localStorage is tied to it.
UI_QUEUE = 256  # Connections that may wait for pywebview's file server.
DROPPED = (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)
# The look's scripts are modules, which need a JavaScript type. Windows' registry can say
# text/plain for .js.
mimetypes.add_type("text/javascript", ".js")
mutex = None


def parse_args():
    parser = argparse.ArgumentParser(description="Popped: Steam 100% companion")
    parser.add_argument(
        "--browser", action="store_true", help="use your web browser instead of an app window"
    )
    parser.add_argument("--notifier", action="store_true", help="run only the achievement popups")
    parser.add_argument(
        "--tray",
        action="store_true",
        help="start hidden in the notification area (used by Start with Windows)",
    )
    parser.add_argument("--demo", action="store_true", help="use fake demo data")
    parser.add_argument(
        "--port", type=int, default=0, help="port for --browser mode (default: random)"
    )
    parser.add_argument(
        "--no-open", action="store_true", help="--browser mode: don't open a browser tab"
    )
    parser.add_argument(
        "--open", default="", help="open this page, e.g. library (the taskbar's list)"
    )
    parser.add_argument(
        "file",
        nargs="?",
        default="",
        help="a .popped backup, .poppedpopup design, .poppedguide guide or .poppedplan hunt plan to open",
    )
    return parser.parse_args()


def remember_backup(file: str) -> None:
    """A .popped backup or .poppedpopup design was double-clicked: the window asks about it
    (backup.backup_waiting)."""
    kind = file.lower().removesuffix("test")  # Test builds use .poppedtest and so on.
    if kind.endswith((".popped", ".poppedpopup", ".poppedguide", ".poppedplan")):
        path = str(Path(file).resolve())
        backend.save_json(backend.ROOT / backup.OPEN, {"path": path})


def page_route(page: str) -> str:
    """A page name from the command line as a route, or "" if it isn't one."""
    return "#/" + page if re.fullmatch(r"[a-z0-9/_-]{1,60}", page or "") else ""


# Popup overlay window.
class Overlay:
    """A window that shows popups, then hides itself."""

    KEY = "#010101"  # The colour that becomes see-through.

    def __init__(self, webview, b: backend.Backend):
        self.webview = webview
        self.b = b
        self.win: Any = None
        self.ready = threading.Event()
        self.finished = threading.Event()
        self.queue: "queue.Queue[dict]" = queue.Queue()
        self.busy = False

    def create(self):
        # Not transparent=True: on Windows that shows the overlay at startup and steals focus.
        transparent = sys.platform != "win32"
        self.win = self.webview.create_window(
            OVERLAY_TITLE,
            str(UI / "overlay.html"),
            js_api=OverlayApi(self),
            width=OVERLAY_W,
            height=OVERLAY_H,
            frameless=True,
            transparent=transparent,
            on_top=True,
            focus=False,
            hidden=True,
            easy_drag=False,
            background_color="#000000" if transparent else self.KEY,
        )
        self.win.events.loaded += self.on_loaded

    def on_loaded(self):
        self.make_transparent()
        self.ready.set()

    def make_transparent(self):
        """Makes the overlay see-through and click-through."""
        if sys.platform != "win32":
            return
        try:
            import winframe

            winframe.see_through(self.win)
        except Exception as error:  # noqa: BLE001  Popups still work, with a dark box behind them.
            print("overlay transparency unavailable:", error, file=sys.stderr)

    def show(self, payload: dict):
        self.queue.put(payload)
        threading.Thread(target=self.pump, daemon=True).start()

    def pump(self):
        if self.busy:
            return
        self.ready.wait(10)
        self.busy = True
        try:
            while not self.queue.empty():
                payload = inline_sound(self.queue.get())
                self.finished = threading.Event()
                # Set the see-through colour again every time (issue #4).
                self.make_transparent()
                # Show the window first, or the first popup never paints.
                self.show_at(payload)
                self.win.evaluate_js(f"window.showNotification({json.dumps(payload)})")
                # Wait until the page says it's finished.
                self.finished.wait(float(payload.get("duration", 6)) + 4)
            self.hide()
        finally:
            self.busy = False

    def alert_sound(self) -> bool:
        """Plays your own sound for a notification. False: Windows plays its own."""
        import uisounds

        chosen = uisounds.source(self.b.settings, "alert")
        if chosen == "none":
            return True
        sound = uisounds.data_url("alert", chosen)
        if not sound or not self.ready.is_set():
            return False
        if win32 and not win32.takes_notifications():
            return True  # Windows shows nothing now, so no sound either.
        volume = float(self.b.settings["notify"].get("volume", 0.8))
        call = f"window.playFile({json.dumps(sound)}, {volume})"
        threading.Thread(target=lambda: self.win.evaluate_js(call), daemon=True).start()
        return True

    def chime(self) -> None:
        """A countdown reached zero."""
        if not self.ready.is_set():
            return
        volume = float(self.b.settings["notify"].get("volume", 0.8))
        threading.Thread(
            target=lambda: self.win.evaluate_js(f"synth('ps5', 'gold', {volume})"), daemon=True
        ).start()

    def rect(self, payload) -> tuple[int, int, int, int]:
        """(x, y, w, h) in screen pixels for this popup."""
        scale = float(payload.get("scale", 1))
        monitor = int(self.b.settings["notify"].get("monitor", 0))
        area, dpi = None, 96
        if win32:
            area, dpi = win32.monitor_area(monitor)
        if not area:
            try:
                screens = self.webview.screens
                screen = screens[min(monitor, len(screens) - 1)]
                area = (
                    getattr(screen, "x", 0),
                    getattr(screen, "y", 0),
                    screen.width,
                    screen.height,
                )
            except Exception:
                area = (0, 0, 1920, 1080)
        factor = dpi / 96
        left, top, width, height = area
        w, h = int(OVERLAY_W * scale * factor), int(OVERLAY_H * scale * factor)
        margin = int(12 * factor)
        vertical, horizontal = payload["position"].split("-")
        x = {
            "left": left + margin,
            "center": left + (width - w) // 2,
            "right": left + width - w - margin,
        }[horizontal]
        if vertical == "top":
            y = top + margin
        else:
            y = top + height - h - max(margin, int(height * 0.06))  # A bit above the bottom edge.
        return x, y, w, h

    def hwnd(self):
        if not win32:
            return None
        import winframe

        return winframe.handle_of(self.win) or None

    def show_at(self, payload):
        x, y, w, h = self.rect(payload)
        hwnd = self.hwnd()
        if hwnd and win32:
            win32.show_no_activate(hwnd, x, y, w, h)  # Never steals focus from your game.
            self.set_rendering(True)
        else:
            self.win.resize(w, h)
            self.win.move(x, y)
            self.win.show()

    def hide(self):
        hwnd = self.hwnd()
        if hwnd and win32:
            win32.hide(hwnd)
            self.set_rendering(False)
        else:
            self.win.hide()

    def set_rendering(self, on: bool):
        try:
            import winframe

            winframe.set_rendering(self.win, on)
        except Exception as error:  # noqa: BLE001
            print("overlay: couldn't toggle WebView2 rendering:", error, file=sys.stderr)


class OverlayApi:
    def __init__(self, overlay: Overlay):
        self._overlay = overlay

    def done(self):
        self._overlay.finished.set()
        return True


# Startup helpers.
def warm_feeds(b: backend.Backend, delay: float = 2.0):
    """Loads Home's feeds, the store front and its hunters section shortly after startup, so they open instantly."""

    def run():
        time.sleep(delay)
        calls = api.Api(b)
        for name in ("home_feed", "releases", "store_front", "store_hunt"):
            try:
                getattr(calls, name)()
            except Exception:  # noqa: BLE001  Just a warm-up.
                pass

    threading.Thread(target=run, daemon=True).start()


def start_art(b: backend.Backend):
    """The art cache, plus a background download of the library's art."""
    import artcache

    b.art_port = artcache.serve(b)
    b.after_refresh = lambda: b.defer("art", lambda: artcache.prefetch(b))
    if b.lib.get("games") and not (b.settings.get("auto_refresh") and b.settings.get("key")):
        b.defer(
            "art", lambda: artcache.prefetch(b)
        )  # No refresh coming: download anything missing now.


def start_stream(b: backend.Backend):
    """The popups page for OBS, when it's switched on."""
    import stream

    b.stream = stream.Stream(b)
    b.stream.start()


def low_res_loop(b: backend.Backend, on_check=None):
    """Low-resource mode: catches up on waiting downloads once it ends, and lets the
    main window free memory (on_check) while it's on."""

    def run():
        while True:
            try:
                b.auto_tick()
                reason = b.low_res_tick()
                if on_check:
                    on_check(reason)
            except Exception as e:  # noqa: BLE001
                backend.log_error("low-resource mode", repr(e))
            time.sleep(3)

    threading.Thread(target=run, daemon=True, name="low-res").start()


def longer_queue():
    """pywebview's file server lets only 5 connections wait, and Windows refuses the rest.
    Then a script can be missing at startup and the window stays empty.
    """
    from wsgiref.simple_server import WSGIServer

    WSGIServer.request_queue_size = UI_QUEUE


def ui_port() -> int:
    """The port for pywebview's file server. pywebview doesn't notice when 42001 is taken,
    so use the next free port when it is.
    """
    for port in range(UI_PORT, UI_PORT + 50):
        probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            probe.bind(("127.0.0.1", port))
            return port
        except OSError:
            continue
        finally:
            probe.close()
    return 0  # Let pywebview pick one.


def fresh_ui_cache():
    """Clears the window's cache after Popped's UI files changed, so it never runs old scripts."""
    files = [p for p in UI.rglob("*") if p.is_file()]
    stamp = str(max((p.stat().st_mtime_ns for p in files), default=0)) + f":{len(files)}"
    webview_dir = backend.DATA / "webview"
    marker = webview_dir / ".ui-stamp"
    try:
        if marker.exists() and marker.read_text() == stamp:
            return
        for sub in ("Cache", "Code Cache"):
            shutil.rmtree(webview_dir / "EBWebView" / "Default" / sub, ignore_errors=True)
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(stamp)
    except OSError:
        pass


def webview2_missing() -> bool:
    """Without WebView2 the window stays blank. pywebview checks the same registry key."""
    if sys.platform != "win32":
        return False
    import report

    return report.webview2_version() == "not found"


def ask_for_webview2() -> bool:
    """Asks to open Microsoft's download page. Returns whether Popped should stop."""
    import ctypes

    text = (
        "Popped needs Microsoft Edge WebView2 to show its window, and it isn't on this PC.\n\n"
        "Do you want to open Microsoft's download page? Start Popped again after installing it.\n\n"
        "Choose No to start Popped anyway."
    )
    yes = (
        ctypes.windll.user32.MessageBoxW(None, text, "Popped", 0x4 | 0x30) == 6
    )  # Yes/No, warning.
    if yes:
        webbrowser.open("https://developer.microsoft.com/microsoft-edge/webview2/")
    return yes


def already_running(route: str = "") -> bool:
    """Popped is already open: ask it to show its window (on route), then stop."""
    import artcache

    info = backend.load_json(backend.DATA / "instance.json", {})
    port = info.get("port")
    if not port or info.get("id") != artcache.instance_id():
        return False
    try:  # Check that something listens there first.
        with socket.create_connection(("127.0.0.1", int(port)), timeout=0.3):
            pass
    except OSError:
        return False
    try:
        url = f"http://127.0.0.1:{port}/show?data={artcache.instance_id()}"
        if route:
            url += "&route=" + urllib.parse.quote(route)
        # Started through Steam while a normal copy runs: only this one gets Steam Input.
        take_over = controller.from_steam() and not info.get("steam")
        if take_over:
            url += "&leave=1"
        answer = urllib.request.urlopen(url, timeout=2)
        ours = answer.status == 204 and answer.headers.get("X-Popped") == "1"
    except Exception:  # noqa: BLE001
        return False
    if not (ours and take_over):
        return ours
    for _ in range(60):  # Up to 15 seconds, then start anyway.
        time.sleep(0.25)
        try:
            with socket.create_connection(("127.0.0.1", int(port)), timeout=0.2):
                pass
        except OSError:
            break
    time.sleep(1)  # Its window lets go of the page's files last.
    return False


WINDOW_FILE = backend.DATA / "window.json"


# App window mode.
class MainWindow:
    """The app window with its tray icon, alerts, companion and Discord status."""

    def __init__(
        self, webview, b: backend.Backend, icon_file: Path, start_hidden: bool, sound=None
    ):
        import tray

        self.alert_sound = sound
        self.webview, self.b, self.icon_file = webview, b, icon_file
        self.quitting = False
        self.auto_full = False  # Full screen because of Big Picture, not your own choice.
        self.start_hidden = start_hidden
        place = backend.load_json(WINDOW_FILE, {}) if win32 else {}
        self.place: dict = place if isinstance(place, dict) else {}
        corner = {}
        if win32:
            import winframe

            if winframe.good_box(self.place.get("box")):
                # Any x and y: otherwise pywebview centers the window when it shows.
                corner = {"x": 0, "y": 0}
        self.frame_hwnd = 0
        self.tray: Any = None
        self.api = api.Api(b)
        self.main_data = backend.DATA.resolve() == backend.DEFAULT_DATA.resolve()
        tray.register_app_id(icon_file)
        self.window = webview.create_window(
            "Popped",
            str(UI / "index.html"),
            js_api=self.api,
            hidden=start_hidden,
            width=1440,
            height=920,
            min_size=(1040, 700),
            background_color="#0c0f14",
            **corner,
        )
        assert self.window is not None
        b.window = self.window

    def setup(self):
        import alerts
        import companion_win
        import discord_rpc
        import tray

        b = self.b
        self.hook_frame()
        start_art(b)
        b.defer("feeds", lambda: warm_feeds(b))
        b.auto_after_play = True
        self.tray = tray.Tray(
            "Popped",
            self.icon_file,
            on_open=self.show,
            on_refresh=lambda: b.start_refresh(),
            on_quit=self.quit,
            on_click=lambda route: self.show(route or ""),
            recent=b.recent_games,
            on_play=b.launch,
            quiet=lambda: b.settings["quiet"],
            on_quiet=self.toggle_quiet,
            sound=self.alert_sound,
        ).start()
        alert_loop = alerts.Alerts(b, self.tray.notify).start()
        b.ui_hooks["visible"] = self.visible
        b.ui_hooks.update(show=self.show, hide=self.hide, quit=self.quit, alerts=alert_loop)
        b.ui_hooks["leave"] = self.leave
        backup.AutoBackup(b, self.tray.notify).start()
        if b.updater:
            b.updater.on_offer = self.update_offer
        self.companion = companion_win.Companion(self.webview, self.api, b, UI)
        self.companion.on_window_key = self.toggle_window
        self.companion.start_hotkey()
        b.ui_hooks["companion_visible"] = self.companion.visible
        b.ui_hooks["companion_shape"] = self.companion.shape
        self.controllers = controller.Controllers(
            b, self.pad_windows, self.companion.pad_toggle
        ).start()
        b.ui_hooks["pad_pause"] = self.controllers.pause
        b.ui_hooks["pad_model"] = self.controllers.model
        b.ui_hooks["hotkeys"] = self.companion.hotkeys
        b.ui_hooks.update(companion=self.companion.act, companion_auto=self.companion_auto)
        b.ui_hooks["companion_layout"] = self.companion.refit
        b.ui_hooks["companion_done"] = self.companion_done
        b.ui_hooks["counters_changed"] = self.companion.counters_changed
        b.arm_all()  # Countdowns that were running when Popped closed.
        running = running_appid()
        if running:  # Popped started while a game was running.
            b.begin_session(running, from_steam=True)
            b.game_started(running)
        b.ui_hooks["icon_changed"] = self.icon_changed
        threading.Thread(target=self.launcher_and_shortcuts, daemon=True).start()
        threading.Thread(target=self.jump_list_loop, daemon=True, name="jump-list").start()
        b.ui_hooks["discord"] = discord_rpc.Discord(b).start()  # Discord status while you play.
        self.window.events.closing += self.on_closing
        self.window.events.closed += lambda: self.quitting or self.quit()

        def check(reason):
            self.low_res_memory(reason)
            self.tell_perfect()

        low_res_loop(b, check)
        self.window.events.restored += self.wake
        self.window.events.maximized += self.wake
        self.window.events.minimized += lambda: self.low_res_memory(b.low_res())
        if b.wants_refresh():
            b.defer("refresh", b.start_refresh)

    def low_res_memory(self, reason: str):
        """While low-resource mode is on and the window is hidden or minimised, WebView2
        drops memory it can rebuild."""
        if not win32:
            return
        import winframe

        hwnd = self.hwnd()
        low = bool(
            reason
            and hwnd
            and (not win32.user32.IsWindowVisible(hwnd) or winframe.user32.IsIconic(hwnd))
        )
        if low != getattr(self, "_mem_low", False):
            self._mem_low = low
            winframe.set_memory_low(self.window, low)

    def wake(self):
        """The window is back: the page must be awake before it shows."""
        if getattr(self, "_mem_low", False):
            self._mem_low = False
            import winframe

            winframe.set_memory_low(self.window, False)

    def hook_frame(self):
        """No Windows title bar: the look draws its own.
        The hook also fixes pywebview's black page after minimize and restore.
        """
        if not win32:
            return
        try:
            import winframe

            winframe.hook_webview()  # YouTube's Referer for embedded videos.
            custom = not self.b.settings.get("native_titlebar")
            if custom:
                winframe.enable_drag_regions(self.window)
            self.b.ui_hooks["win"] = self.window_command
            self.b.ui_hooks["own_frame"] = custom
            winframe.on_end_session = self.end_session
            self.window.events.before_show += lambda: winframe.install(
                self.hwnd(), caption=not custom
            )
            self.window.events.before_show += lambda: winframe.put_back(
                self.hwnd(), self.place.get("box")
            )
            self.b.ui_hooks["full"] = self.full_screen
            winframe.on_refit = self.apply_text_size
            if self.start_hidden:
                pass  # show() does it when you open the window.
            elif self.start_full():
                self.window.events.before_show += self.first_full
            elif self.place.get("max"):
                self.window.events.shown += lambda: winframe.command(self.hwnd(), "max")
            threading.Thread(target=self.place_loop, daemon=True, name="window-place").start()
            winframe.zoom_windows[self.window.uid] = self.b.settings["text_size"] / 100
            self.window.events.shown += self.apply_text_size
            self.b.ui_hooks["text_size"] = self.apply_text_size
        except Exception as error:  # noqa: BLE001
            print("window hook unavailable:", error, file=sys.stderr)

    def save_place(self):
        """Saves the window's size and place when they changed."""
        import winframe

        hwnd = self.hwnd()
        # Started in the tray and not opened yet: nothing to save.
        if not hwnd or (self.start_hidden and not win32.user32.IsWindowVisible(hwnd)):
            return
        place = winframe.place(hwnd)
        if hwnd in winframe.full:  # Where it goes back to is what was saved before.
            place = {**self.place, "full": True} if not self.auto_full else None
        if place and place != self.place:
            backend.save_json(WINDOW_FILE, place)
            self.place = place

    def save_companion(self):
        companion = getattr(self, "companion", None)
        if companion:
            companion.save_place()

    def place_loop(self):
        """Every 20 s, so it's also saved when Windows shuts down."""
        while not self.quitting:
            time.sleep(20)
            try:
                if not self.quitting:
                    self.save_place()
                    self.save_companion()
            except Exception as error:  # noqa: BLE001
                backend.log_error("window place", repr(error))

    def hwnd(self) -> int:
        if not self.frame_hwnd:
            try:
                self.frame_hwnd = int(getattr(self.window, "native").Handle.ToInt64())
            except Exception:  # noqa: BLE001
                self.frame_hwnd = 0
        return self.frame_hwnd

    def window_command(self, what):
        import winframe

        hwnd = self.hwnd()
        if what == "max" and hwnd in winframe.full:
            self.full_screen(False)
            return True  # Like maximized: the button made the window smaller.
        if what != "state":
            winframe.command(hwnd, what)
        return winframe.is_max(hwnd)

    def start_full(self) -> bool:
        """Open full screen? When it was at the last quit, or when Big Picture starts Popped."""
        self.auto_full = controller.big_picture() and bool(self.b.settings["full_big_picture"])
        return self.auto_full or bool(self.place.get("full"))

    def first_full(self):
        """Full screen from the start. Not saved when it was Big Picture's idea."""
        import winframe

        winframe.set_full(self.window, self.hwnd(), True, bool(self.place.get("max")))

    def full_screen(self, on=None) -> bool:
        """Turns full screen on or off ("toggle" = the other one). Returns whether it's on."""
        import winframe

        hwnd = self.hwnd()
        now = hwnd in winframe.full
        want = not now if on == "toggle" else now if on is None else bool(on)
        if want != now:
            if want:
                self.save_place()
            else:  # First the normal text size: a bigger one needs a bigger window.
                winframe.set_zoom(self.window, hwnd, self.b.settings["text_size"] / 100)
            self.auto_full = False
            winframe.set_full(self.window, hwnd, want)
            if not want:  # Turned on, on_refit does it once the window has its size.
                self.apply_text_size()
        return hwnd in winframe.full

    def visible(self) -> bool:
        """Open and not minimised."""
        if not win32:
            return True
        hwnd = self.hwnd()
        return bool(hwnd and win32.user32.IsWindowVisible(hwnd) and not win32.user32.IsIconic(hwnd))

    def tell_perfect(self):
        """Finished a game while the window is hidden? One notification, then it waits."""
        import celebrate

        state = self.b.user.get("perfect") or {}
        told = state.get("told") or []
        new = [] if self.visible() else [a for a in celebrate.waiting(self.b) if a not in told]
        if not new or alertrules.waiting(self.b):
            return
        name = self.b._games_by_id[new[-1]]["name"]
        self.tray.notify(f"You got 100% in {name}!"[:63], "Click to celebrate!", "")
        state["told"] = (told + new)[-50:]
        self.b.save_user()

    def toggle_quiet(self):
        self.b.settings["quiet"] = not self.b.settings["quiet"]
        self.b.save_settings()

    def update_offer(self, version: str) -> bool:
        """Only while the window is hidden: otherwise the top bar shows it."""
        if self.visible() or self.b.settings.get("quiet") or alertrules.waiting(self.b):
            return False
        text = "Click to see what's new and update."
        return self.tray.notify(f"Popped {version} is available", text, "#/settings/updates")

    def show(self, route: str = ""):
        try:
            self.wake()
            self.window.show()
            hwnd = self.hwnd() if win32 else None
            if hwnd and self.start_hidden:  # Started in the tray: opens for the first time.
                self.start_hidden = False
                if self.start_full():
                    self.first_full()
                    self.apply_text_size()
                elif self.place.get("max"):
                    import winframe

                    winframe.command(hwnd, "max")
            if hwnd:
                import winframe

                # pywebview's restore() would also undo maximise.
                if winframe.user32.IsIconic(hwnd):
                    win32.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
            else:
                self.window.restore()
            self.wake()  # The 3-second check may have run in between.
            if hwnd:
                win32.focus(hwnd)
            if route:
                self.window.evaluate_js(f"location.hash = {json.dumps(route)}")
            if (backend.ROOT / backup.OPEN).exists():
                self.window.evaluate_js("window.Popped?.checkBackups?.()")
        except Exception:  # noqa: BLE001
            pass

    def toggle_window(self):
        """The Show or hide Popped key: in front, it goes away; otherwise it comes to the front."""
        if not win32:
            return
        hwnd, u = self.hwnd(), win32.user32
        if not u.IsWindowVisible(hwnd) or u.GetForegroundWindow() != hwnd:
            self.show()
        elif self.b.settings.get("close_action") == "tray":
            self.hide()
        else:
            u.ShowWindow(hwnd, 6)  # SW_MINIMIZE

    def hide(self):
        try:
            self.window.hide()
        except Exception:  # noqa: BLE001
            pass

    def quit(self):
        try:
            self.save_place()
            self.save_companion()
        except Exception as error:  # noqa: BLE001
            backend.log_error("window place", repr(error))
        self.quitting = True
        try:  # Automatic updates: install a downloaded update now that Popped quits.
            if self.b.updater:
                self.b.updater.on_quit()
        except Exception as error:  # noqa: BLE001
            print("update on quit:", error, file=sys.stderr)
        try:
            self.tray.stop()
        except Exception:  # noqa: BLE001
            pass
        for window in list(self.webview.windows):
            try:
                window.destroy()
            except Exception:  # noqa: BLE001
                pass

    def end_session(self, stage: str):
        """Windows shuts down, restarts or signs out: never stand in the way."""
        if stage == "query":
            self.ending = self.quitting = True  # The window may close now.
        elif stage == "cancelled":  # Something else stopped the shutdown: back to normal.
            if getattr(self, "ending", False):
                self.ending = self.quitting = False
        elif stage == "end":
            try:  # Windows ends the process soon after this, so only the quick things.
                self.save_place()
                self.save_companion()
            except Exception as error:  # noqa: BLE001
                backend.log_error("window place", repr(error))
            try:
                self.tray.stop()
            except Exception:  # noqa: BLE001
                pass

    def on_closing(self):
        """Closing the window: keep running in the tray, quit, or ask."""
        if self.quitting:
            return True
        action = self.b.settings.get("close_action", "ask")
        if action == "quit":
            self.quitting = True
            threading.Thread(target=self.quit, daemon=True).start()
            return True
        if action == "tray":
            threading.Thread(target=self.hide, daemon=True).start()
            return False

        def ask():
            if getattr(self, "_mem_low", False):  # Closed from the taskbar while minimised.
                self.show()
            self.window.evaluate_js("window.Popped && Popped.askClose && Popped.askClose()")

        threading.Thread(target=ask, daemon=True).start()
        return False

    def pad_windows(self) -> list:
        """The windows a controller can use, with their handles."""
        return [(self.hwnd(), self.window), (self.companion.hwnd(), self.companion.win)]

    def leave(self):
        """Popped was started again through Steam: make room for that one."""
        if self.b.updater:
            self.b.updater.on_quit = lambda: None  # No update now, the new copy is waiting.
        self.quit()

    def companion_done(self):
        """Closes the companion a moment after the game, in case the game just restarts."""

        def run():
            time.sleep(5)
            if not playing():
                self.companion.game_over()

        threading.Thread(target=run, daemon=True).start()

    def companion_auto(self, appid):
        def later():
            # Wait for the game's window, so the companion goes to the other monitor.
            time.sleep(8)
            if running_appid() != appid:
                return  # Already closed.
            if not self.companion.auto_open():  # One monitor: don't cover the game.
                key = self.companion.settings.get("hotkey")
                name = (self.b._games_by_id.get(appid) or {}).get("name", "your game")
                how = f"Press {key}" if key else "Use the Games menu"
                text = f"{how} to open the companion for {name}."
                self.tray.notify("Companion ready", text, "")

        threading.Thread(target=later, daemon=True).start()

    def apply_text_size(self) -> int:
        """Text size from the settings; returns the percent used (smaller on a small screen)."""
        import winframe

        size = self.b.settings["full_text" if self.hwnd() in winframe.full else "text_size"]
        used = winframe.set_zoom(self.window, self.hwnd(), size / 100)
        self.b.text_used = round(used * 100)
        return self.b.text_used

    def icon_changed(self):
        """You picked your own app icon or went back to Popped's: show it everywhere."""
        import appicon
        import tray

        icon = appicon.current(backend.DATA)[0]
        steps = [
            lambda: self.tray.set_icon(icon),
            lambda: tray.register_app_id(icon),
            lambda: appicon.set_window_icons(icon),
        ]
        if self.main_data:
            steps += [
                lambda: appicon.ensure_launcher(icon, force=True),  # Popped.exe's own icon.
                lambda: appicon.make_shortcuts(HERE / "popped.py", icon, only_existing=True),
            ]
        for step in steps:
            try:
                step()
            except Exception as error:  # noqa: BLE001
                print("icon update:", error, file=sys.stderr)

    def open_on_load(self, route: str):
        def go():
            self.window.events.loaded -= go
            self.window.evaluate_js(f"location.hash = {json.dumps(route)}")

        self.window.events.loaded += go

    def jump_list_loop(self):
        """Keeps the taskbar's right-click list on your recent games. Main account only."""
        import appicon

        time.sleep(15)  # After Popped.exe is (re)built.
        last = None
        while self.main_data and win32 and not self.quitting:
            try:
                games = self.b.recent_games(5)
                key = [(g["appid"], g["name"]) for g in games]
                if key != last and appicon.LAUNCHER.exists():
                    if appicon.jump_list(self.b, games):
                        last = key
            except Exception as e:  # noqa: BLE001
                backend.log_error("jump list", repr(e))
            time.sleep(60)

    def launcher_and_shortcuts(self):
        """Popped.exe and the desktop and Start menu shortcuts, made once for the main account.
        shortcuts_made 2 = they point at Popped.exe.
        """
        import appicon

        settings = self.b.settings
        error = appicon.ensure_launcher(appicon.current(backend.ROOT)[0])
        if error:
            print("Popped.exe:", error, file=sys.stderr)
        # Not demo or test copies. The installer makes its own.
        if not self.main_data or backend.INSTALLED or settings.get("shortcuts_made") == 2:
            return
        made = appicon.make_shortcuts(
            HERE / "popped.py", self.icon_file, only_existing=bool(settings.get("shortcuts_made"))
        )
        if any(made.values()) or settings.get("shortcuts_made"):
            settings["shortcuts_made"] = 2
            self.b.save_settings()


def run_window(
    b: backend.Backend, notifier_only: bool, start_hidden: bool = False, route: str = ""
):
    try:
        import webview
    except ImportError:
        print(
            "pywebview isn't installed — opening in your browser instead.\n"
            "(Install it with:  pip install pywebview)"
        )
        return run_browser(b, port=0, open_tab=True)

    import appicon

    # Let the popup window play sounds without a click first.
    os.environ.setdefault(
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--autoplay-policy=no-user-gesture-required"
    )
    fresh_ui_cache()
    icon_file = appicon.current(backend.DATA)[0]  # Your own icon or Popped's.
    overlay = Overlay(webview, b)
    overlay.create()
    b.notifier = Notifier(b, overlay.show)
    retro.watch(b)
    b.ui_hooks["chime"] = overlay.chime
    start_stream(b)
    b.notifier.start()
    if not notifier_only:
        main_window = MainWindow(webview, b, icon_file, start_hidden, overlay.alert_sound)
        main_window.setup()
        if route:  # Started from the taskbar's list: open that page.
            main_window.open_on_load(route)
    longer_queue()
    webview.start(
        private_mode=False,
        storage_path=str(backend.DATA / "webview"),
        icon=str(icon_file),
        http_port=ui_port() or None,
    )


# Browser mode: a small server on localhost.
class Handler(BaseHTTPRequestHandler):
    @property
    def app(self) -> "BrowserServer":
        return cast("BrowserServer", self.server)

    def log_message(self, format, *args):
        pass

    def send(self, code, body: bytes, content_type="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def own_names(self, scheme="") -> tuple[str, str]:
        port = self.app.server_port
        return f"{scheme}127.0.0.1:{port}", f"{scheme}localhost:{port}"

    def is_local(self) -> bool:
        """Only requests addressed to this server by its own name (against DNS rebinding)."""
        return (self.headers.get("Host") or "").lower() in self.own_names()

    def do_GET(self):
        if not self.is_local():
            return self.send(403, b"forbidden", "text/plain")
        path = self.path.split("?")[0]
        if path in ("/", "", "/ui", "/ui/"):
            self.send_response(302)
            self.send_header("Location", "/ui/index.html")
            self.end_headers()
            return
        target = (HERE / path.lstrip("/")).resolve()
        # Only ui/ and your sounds, not a "ui-old" folder next to it.
        allowed = (UI.resolve(), (backend.DATA / "sounds").resolve())
        if not any(target.is_relative_to(folder) for folder in allowed) or not target.is_file():
            return self.send(404, b"not found", "text/plain")
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send(200, target.read_bytes(), content_type)

    def do_POST(self):
        # Popped's own page sends X-Popped. Other websites can't.
        origin = self.headers.get("Origin")
        if (
            not self.is_local()
            or self.headers.get("X-Popped") != "1"
            or (origin and origin.lower() not in self.own_names("http://"))
        ):
            return self.send(403, b'{"error":"forbidden"}')
        if not self.path.startswith("/api/"):
            return self.send(404, b"{}")
        name = self.path[5:]
        length = int(self.headers.get("Content-Length") or 0)
        args = json.loads(self.rfile.read(length) or b"[]") if length else []
        if name == "_notifications":
            waiting = self.app.pending[:]
            self.app.pending.clear()
            return self.send(200, json.dumps(waiting).encode())
        method = getattr(self.app.api, name, None)
        if name.startswith("_") or not callable(method):
            return self.send(404, b'{"error":"unknown"}')
        try:
            self.send(200, json.dumps(method(*args), default=str).encode())
        except Exception as error:
            traceback.print_exc()  # Browser mode: show API errors in the console.
            backend.log_error(f"api.{name}", traceback.format_exc())
            message = f"{type(error).__name__}: {error}"
            self.send(500, json.dumps({"error": message}).encode())


class BrowserServer(ThreadingHTTPServer):
    request_queue_size = 256  # Many requests at once per page.

    def __init__(self, port: int, api, pending: list):
        self.api, self.pending = api, pending
        super().__init__(("127.0.0.1", port), Handler)

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], DROPPED):
            return  # The page dropped a request it no longer needs.
        super().handle_error(request, client_address)


def run_browser(b: backend.Backend, port: int = 0, open_tab: bool = True):
    pending: list[dict] = []
    b.notifier = Notifier(b, pending.append)
    retro.watch(b)
    start_stream(b)
    b.notifier.start()
    server = BrowserServer(port, api.Api(b), pending)
    start_art(b)
    low_res_loop(b)
    b.auto_after_play = True
    url = f"http://127.0.0.1:{server.server_address[1]}/ui/index.html"
    print(f"Popped is running at {url}  (Ctrl+C to stop)")
    if b.wants_refresh():
        b.defer("refresh", b.start_refresh)
    if open_tab:
        webbrowser.open(url)
    # Updates and restores quit Popped so the installer can run.
    b.ui_hooks.setdefault("quit", lambda: (b.updater and b.updater.on_quit(), os._exit(0)))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


# Starting and crashing.
def log_errors():
    """Errors while Popped runs also go to <data>/error.log."""
    import logging

    class ToLog(logging.Handler):
        def emit(self, record):
            try:
                backend.log_error(record.name, self.format(record))
            except Exception:  # noqa: BLE001
                pass

    logging.getLogger("pywebview").addHandler(ToLog(logging.ERROR))

    def thread_hook(hook):
        if hook.exc_type is not SystemExit:
            backend.log_error(
                f"thread {getattr(hook.thread, 'name', '?')}",
                "".join(
                    traceback.format_exception(hook.exc_type, hook.exc_value, hook.exc_traceback)
                ),
            )
        threading.__excepthook__(hook)

    threading.excepthook = thread_hook


def main():
    global mutex
    args = parse_args()
    remember_backup(args.file)
    if sys.platform == "win32":  # Lets the installer see that Popped is running.
        import ctypes

        mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "PoppedApp")
    if args.demo:
        import demo

        demo.install()
    else:
        desktop.migrate_startup()
        if not args.browser and not args.notifier and already_running(page_route(args.open)):
            return  # The running copy showed its window.
    if not args.browser and webview2_missing() and ask_for_webview2():
        return
    b = backend.Backend()
    log_errors()
    b.browser_mode = bool(args.browser)
    import updater

    b.updater = updater.Updater(b)
    if not args.demo and not args.browser and b.updater.on_start():
        os._exit(0)  # An update downloaded earlier is being installed.
    if args.demo:
        import demo

        demo.prepare(b)
    else:
        b.updater.start()  # Checks GitHub at start, then daily.
    if args.browser:
        run_browser(b, args.port, open_tab=not args.no_open)
    else:
        run_window(
            b, notifier_only=args.notifier, start_hidden=args.tray, route=page_route(args.open)
        )


def report_crash(error: BaseException):
    """pythonw has no console, so write the error to a file and show a message."""
    log = backend.DATA / "error.log"
    try:
        backend.log_error("crash (Popped closed)", traceback.format_exc())
    except Exception:
        pass
    message = f"Popped hit an error and had to close:\n\n{error}\n\nDetails were saved to:\n{log}"
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, message, "Popped", 0x10)
    else:
        print(message, file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # noqa: BLE001
        report_crash(error)
        raise SystemExit(1)
