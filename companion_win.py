"""The in-game companion's window and its hotkey.

  "window"   a window on another monitor than the game
  "overlay"  like Steam's overlay: the game goes dark, with a bar and loose windows over it
  "panel"    a panel over a part of the game's monitor, the right third normally
  "auto"     window with two or more monitors, overlay otherwise
Only shows over games in borderless or windowed mode.
"""

from __future__ import annotations

import ctypes
import sys
import threading
import time
from ctypes import wintypes
from pathlib import Path

import backend
import notifier
import steamlocal

try:
    import win32util as win32
    import winframe
except ImportError:  # Not Windows.
    win32 = winframe = None

TITLE = "Popped companion"
PLACE_FILE = backend.DATA / "companion-window.json"  # Where you put the window.
DEFAULTS = backend.DEFAULT_SETTINGS["companion"]
MIN_SIZE = 420
OVER = ("overlay", "panel")  # Over the game, so they take focus and give it back.
SHADE = 62  # How dark the game gets behind the overlay (%).
MODIFIERS = {"ctrl": 0x2, "control": 0x2, "shift": 0x4, "alt": 0x1, "win": 0x8}
KEYS = {
    "tab": 0x09,
    "space": 0x20,
    "home": 0x24,
    "end": 0x23,
    "insert": 0x2D,
    "pageup": 0x21,
    "pagedown": 0x22,
    "left": 0x25,
    "up": 0x26,
    "right": 0x27,
    "down": 0x28,
    "pause": 0x13,
    "`": 0xC0,
    "backquote": 0xC0,
}
KEYS.update({f"f{i}": 0x6F + i for i in range(1, 13)})


def parse_hotkey(text: str):
    """ "Ctrl+Shift+Tab" -> (modifiers, key), or None."""
    modifiers, key = 0, 0
    for part in (text or "").replace(" ", "").lower().split("+"):
        if part in MODIFIERS:
            modifiers |= MODIFIERS[part]
        elif part in KEYS:
            key = KEYS[part]
        elif len(part) == 1 and part.isalnum():
            key = ord(part.upper())
    return (modifiers, key) if key and modifiers else None


def panel_box(screen: tuple, dpi: int, settings: dict) -> tuple[int, int, int, int]:
    """(x, y, w, h) of the side panel on this screen, with your side and size."""
    x, y, w, h = screen
    least = round(MIN_SIZE * dpi / 96)
    percent = settings["width"]
    width = w // 3 if percent == 33 else w * percent // 100
    width = min(w, max(least, width))
    height = min(h, max(least, h * settings["height"] // 100))
    left = x if settings["side"] == "left" else x + w - width
    down = {"top": 0, "middle": (h - height) // 2, "bottom": h - height}[settings["align"]]
    return (left, y + down, width, height)


class Companion:
    def __init__(self, webview, api, app, ui_dir: Path):
        self.webview, self.api, self.app = webview, api, app
        self.url = str(ui_dir / "companion.html")
        self.win, self.mode, self.game_window = None, None, None
        self.lock = threading.RLock()
        self.registered: dict = {}  # {id: {"key", "ok"}}; not ok: another program has it.
        self.paused_until = 0.0
        self.on_window_key = None  # Shows or hides the main window.
        self.for_game = False  # Opened for a game, so it closes with it.
        self.by_pad = False  # Opened with a controller.
        self.shade: tuple | None = None  # The dark window under the overlay: (form, handle).
        self.focused = False  # The overlay had focus since it opened.
        self.put = None  # Where Popped put the window; anywhere else is your choice.

    @property
    def settings(self) -> dict:
        return {**DEFAULTS, **(self.app.settings.get("companion") or {})}

    def resolve_mode(self) -> str:
        mode = self.settings.get("mode", "auto")
        if mode in ("window", *OVER):
            return mode
        return "window" if win32 and len(win32.monitors()) > 1 else "overlay"

    def hwnd(self):
        return winframe.handle_of(self.win) or None if win32 and winframe else None

    def make_window(self, mode: str):
        if self.win is not None and self.mode == mode and self.hwnd():
            return
        if self.win is not None:
            old, self.win = self.win, None  # First, so closed() ignores the old one.
            try:
                old.destroy()
            except Exception:  # noqa: BLE001
                pass
        options = dict(
            js_api=self.api,
            hidden=True,
            background_color=winframe.KEY if mode == "overlay" and winframe else "#1b2129",
            width=640,
            height=900,
            min_size=(MIN_SIZE, MIN_SIZE),
        )
        if mode in OVER:
            options.update(frameless=True, on_top=True, easy_drag=False)
        self.mode = mode  # Before the page asks for it.
        self.win = self.webview.create_window(TITLE, self.url, **options)
        win = self.win
        self.win.events.closing += self.save_place
        self.win.events.loaded += self.draw
        self.win.events.closed += lambda: self.closed(win)
        for _ in range(100):  # Wait for the window.
            if self.hwnd():
                break
            time.sleep(0.05)
        if mode in OVER and win32 and self.hwnd():
            win32.toolwindow(self.hwnd())

    def closed(self, win):
        if win is not self.win:
            return  # The old window, replaced after a change of mode.
        self.for_game = False
        self.darken(None)
        self.win = None  # You closed the window, the next show makes a new one.

    def place(self):
        """The window's (x, y, w, h) and whether it's maximized, or None."""
        hwnd = self.hwnd()
        if not hwnd or not winframe or winframe.user32.IsIconic(hwnd):
            return None
        box = winframe.window_rect(hwnd)
        at = [box.left, box.top, box.right - box.left, box.bottom - box.top]
        return {"at": at, "max": winframe.is_max(hwnd)}

    def save_place(self):
        """Saves the window's size and place once you changed them. No lock: the window's
        own thread calls this too."""
        if self.mode != "window" or not self.put or not self.visible():
            return
        place = self.place()
        if place and place != self.put:
            backend.save_json(PLACE_FILE, place)
            self.put = place

    def saved_place(self, monitors: list, game_monitor: int):
        """Where you left the window, if that's still on a screen and not over the game."""
        saved = backend.load_json(PLACE_FILE, {})
        try:
            x, y, w, h = (int(n) for n in saved["at"])
        except (KeyError, TypeError, ValueError):
            return None

        def shared(monitor):
            left, top, width, height = monitor["rect"]
            across = min(x + w, left + width) - max(x, left)
            return max(0, across) * max(0, min(y + h, top + height) - max(y, top))

        on = max(monitors, key=shared)
        if w < 300 or h < 300 or shared(on) < w * h / 4:
            return None
        if self.for_game and on["hmon"] == game_monitor and len(monitors) > 1:
            return None
        return on["work"] if saved.get("max") else (x, y, w, h)

    def target(self, mode: str):
        """Where the window goes: (x, y, w, h)."""
        assert win32 is not None
        monitors = win32.monitors()
        game_monitor = win32.monitor_of(self.game_window) if self.game_window else 0
        if mode == "window":
            saved = self.saved_place(monitors, game_monitor)
            if saved:
                return saved
            others = [m for m in monitors if m["hmon"] != game_monitor] or monitors
            return next((m for m in others if not m["primary"]), others[0])["work"]
        monitor = next((m for m in monitors if m["hmon"] == game_monitor), monitors[0])
        # The whole monitor: borderless games usually hide the taskbar.
        if mode == "overlay":
            return monitor["rect"]
        return panel_box(monitor["rect"], monitor["dpi"], self.settings)

    def visible(self) -> bool:
        hwnd = self.hwnd()
        return bool(hwnd and win32 and win32.user32.IsWindowVisible(hwnd))

    def shape(self) -> dict:
        """For the page: which layout to draw, and whether a controller opened it."""
        return {"shape": self.mode, "pad": self.by_pad}

    def darken(self, screen: tuple | None):
        """The dark, see-through window between the game and the overlay. None hides it."""
        if not win32 or not winframe:
            return
        if screen is None:
            if self.shade:
                win32.hide(self.shade[1])
            return
        if not self.shade:

            def make(_):
                from System.Drawing import Color  # pyright: ignore[reportMissingImports]
                from System.Windows.Forms import (  # pyright: ignore[reportMissingImports]
                    Form,
                    FormBorderStyle,
                )

                form = Form()
                form.FormBorderStyle = getattr(FormBorderStyle, "None")
                form.BackColor = Color.Black
                form.ShowInTaskbar = False
                hwnd = form.Handle.ToInt64()
                win32.no_focus(hwnd)  # Clicks on it stop there, and it stays below the overlay.
                win32.dwm_plain(hwnd)
                win32.set_opacity(hwnd, SHADE)
                self.shade = (form, hwnd)

            winframe.on_gui(self.win, make)
        if self.shade:
            win32.place(self.shade[1], *screen, topmost=True, activate=False)

    def find_game(self) -> int:
        """The running game's own window, or 0."""
        try:
            app = steamlocal.installed().get(notifier.running_appid() or 0)
            folder = steamlocal.install_folder(app) if app else None
            return win32.window_in(folder) if win32 and folder else 0
        except Exception:  # noqa: BLE001
            return 0  # Then it's the window in front.

    def show(self, activate: bool = True, for_game: bool = False, by_pad: bool = False):
        if not win32 or not winframe:
            return
        with self.lock:
            self.by_pad = by_pad
            self.save_place()
            if not self.visible():  # Already open without a game: it stays open.
                self.for_game = for_game or notifier.playing()
            front = win32.foreground()
            if front and front != self.hwnd():
                # Its place and focus afterwards. Another program can be in front of the game.
                self.game_window = self.find_game() or front
            mode = self.resolve_mode()
            self.make_window(mode)
            hwnd = self.hwnd()
            if not hwnd:
                return
            overlay = mode in OVER
            if winframe.is_max(hwnd):  # A maximized window ignores its new place.
                win32.user32.ShowWindow(hwnd, 4)  # SW_SHOWNOACTIVATE
            target = self.target(mode)
            self.focused = False
            if mode == "overlay":
                winframe.see_through(self.win)
                self.darken(target)
            win32.place(hwnd, *target, topmost=overlay, activate=activate or overlay)
            if not overlay:  # Again: a screen with another scale resizes it on arrival.
                win32.place(hwnd, *target, activate=False)
            self.put = self.place()
            self.see_through()
            self.draw()
            if activate or overlay:  # The page needs the keys, and reads the controller itself.
                winframe.on_gui(self.win, lambda form: form.browser.webview.Focus())
            if by_pad:
                self.tell("window.Popped?.padWake?.()")

    def tell(self, script: str):
        win = self.win
        if win:
            try:
                win.evaluate_js(script)
            except Exception:  # noqa: BLE001
                pass  # Closing or not loaded yet.

    def draw(self):
        """Lets the page paint. Also once it's loaded: the first time, show() is too early."""
        if not winframe or not self.visible():
            return
        try:
            winframe.set_rendering(self.win, True)
        except Exception:  # noqa: BLE001
            pass

    def see_through(self, solid: bool = False):
        """The side panel's opacity. `solid`: your mouse is on it."""
        hwnd = self.hwnd()
        if not win32 or self.mode != "panel" or not hwnd:
            return
        settings = self.settings
        win32.set_opacity(hwnd, 100 if solid and settings["solid"] else settings["opacity"])

    def refit(self):
        """The layout changed in Settings: an open side panel follows right away."""
        if not win32:
            return
        with self.lock:
            hwnd = self.hwnd()
            if self.mode == "panel" and hwnd and self.visible():
                win32.place(hwnd, *self.target("panel"), topmost=True, activate=False)
                self.see_through()

    def hide(self, refocus: bool = True):
        if not win32:
            return
        with self.lock:
            self.save_place()
            self.for_game = False
            hwnd = self.hwnd()
            if not hwnd:
                return
            win32.hide(hwnd)
            self.darken(None)
            if refocus and self.mode in OVER and self.game_window:
                win32.focus(self.game_window)  # Back into the game.

    def game_over(self):
        """No game runs any more: hides the companion if it was opened for one."""
        with self.lock:
            if self.for_game and self.visible():
                self.hide(refocus=False)

    def toggle(self):
        self.hide() if self.visible() else self.show()

    def pad_toggle(self):
        """The controller's buttons for the companion."""
        self.hide() if self.visible() else self.show(by_pad=True)

    def left(self) -> bool:
        """You went to another program while the overlay covers the screen. Its own dialogs
        (choosing a file) don't count."""
        if self.mode != "overlay" or not win32 or not self.visible():
            return False
        front = win32.foreground()
        mine = bool(front) and win32.owner(front) == self.hwnd()
        self.focused = self.focused or mine
        return bool(front) and self.focused and not mine

    def act(self, action: str = "toggle"):
        actions = {
            "show": self.show,
            "hide": self.hide,
            "over": lambda: self.see_through(solid=True),
            "out": self.see_through,
        }
        actions.get(action, self.toggle)()

    def auto_open(self) -> bool:
        """A game started: open on the second monitor without taking focus.
        False with one monitor, so the caller can show the hotkey instead.
        """
        if self.resolve_mode() == "window":
            self.show(activate=False, for_game=True)
            return True
        return False

    def start_hotkey(self):
        if sys.platform == "win32":
            threading.Thread(target=self.hotkey_loop, daemon=True, name="companion-hotkey").start()

    def hotkey_loop(self):
        user32 = ctypes.windll.user32
        user32.RegisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT)
        user32.PeekMessageW.argtypes = (
            ctypes.POINTER(wintypes.MSG),
            wintypes.HWND,
            wintypes.UINT,
            wintypes.UINT,
            wintypes.UINT,
        )
        WM_HOTKEY, MOD_NOREPEAT, PM_REMOVE = 0x0312, 0x4000, 1
        ids = {"companion": 0x5070, "window": 0x5071, "count": 0x5072, "timer": 0x5073}
        current: dict = {}
        msg = wintypes.MSG()
        away = 0  # How many looks in a row another program was in front.
        while True:
            away = away + 1 if self.left() else 0
            if away == 12:
                threading.Thread(target=self.hide, args=(False,), daemon=True).start()
            wanted = self.wanted_hotkeys()
            if wanted != current:  # Register again when a setting changes.
                for name, state in self.registered.items():
                    if state["ok"]:
                        user32.UnregisterHotKey(None, ids[name])
                registered = {}
                for name, text in wanted.items():
                    parsed = parse_hotkey(text)
                    ok = bool(
                        parsed
                        and user32.RegisterHotKey(
                            None, ids[name], parsed[0] | MOD_NOREPEAT, parsed[1]
                        )
                    )
                    registered[name] = {"key": text, "ok": ok}
                self.registered, current = registered, wanted
            while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                if msg.message != WM_HOTKEY:
                    continue
                name = next((n for n, i in ids.items() if i == msg.wParam), "")
                action = {"companion": self.toggle, "window": self.on_window_key}.get(name)
                if name in ("count", "timer"):
                    action = lambda which=name: self.app.counter_key(which)  # noqa: E731
                if name and action:
                    threading.Thread(target=action, daemon=True).start()
            time.sleep(0.03)

    def wanted_hotkeys(self) -> dict:
        """The keys to register now; none while the settings page records one."""
        if time.time() < self.paused_until:
            return {}
        own = self.app.settings.get("keys") or {}
        keys = {
            "companion": self.settings.get("hotkey"),
            **{name: own.get(name) for name in ("window", "count", "timer")},
        }
        return {name: key for name, key in keys.items() if key}

    def counters_changed(self, appid: int) -> None:
        """A key changed a counter: the open companion shows it at once."""
        self.tell(f"window.cpCounters && window.cpCounters({int(appid)})")

    def hotkeys(self, pause=None) -> dict:
        if pause is not None:  # Never longer than 30 seconds, in case the page goes away.
            self.paused_until = time.time() + 30 if pause else 0.0
        return self.registered
