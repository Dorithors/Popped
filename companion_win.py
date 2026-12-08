"""The in-game companion's window and its hotkey.

  "window"   a window on another monitor than the game
  "overlay"  a panel over the right third of the game's monitor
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

try:
    import win32util as win32
    import winframe
except ImportError:  # Not Windows.
    win32 = winframe = None

TITLE = "Popped companion"
DEFAULTS = {"mode": "auto", "hotkey": "Ctrl+Shift+Tab", "auto_open": True}
MODIFIERS = {"ctrl": 0x2, "control": 0x2, "shift": 0x4, "alt": 0x1, "win": 0x8}
KEYS = {
    "tab": 0x09,
    "space": 0x20,
    "home": 0x24,
    "end": 0x23,
    "insert": 0x2D,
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


class Companion:
    def __init__(self, webview, api, app, ui_dir: Path):
        self.webview, self.api, self.app = webview, api, app
        self.url = str(ui_dir / "companion.html")
        self.win, self.mode, self.game_window = None, None, None
        self.lock = threading.RLock()

    @property
    def settings(self) -> dict:
        return {**DEFAULTS, **(self.app.settings.get("companion") or {})}

    def resolve_mode(self) -> str:
        mode = self.settings.get("mode", "auto")
        if mode in ("window", "overlay"):
            return mode
        return "window" if win32 and len(win32.monitors()) > 1 else "overlay"

    def hwnd(self):
        return win32.find_window(TITLE) if win32 else None

    def make_window(self, mode: str):
        if self.win is not None and self.mode == mode and self.hwnd():
            return
        if self.win is not None:
            try:
                self.win.destroy()
            except Exception:  # noqa: BLE001
                pass
            self.win = None
        options = dict(
            js_api=self.api,
            hidden=True,
            background_color="#1b2129",
            width=640,
            height=900,
            min_size=(420, 420),
        )
        if mode == "overlay":
            options.update(frameless=True, on_top=True, easy_drag=False)
        self.win = self.webview.create_window(TITLE, self.url, **options)
        self.mode = mode
        self.win.events.closed += self.closed
        for _ in range(100):  # Wait for the window.
            if self.hwnd():
                break
            time.sleep(0.05)
        if mode == "overlay" and win32 and self.hwnd():
            win32.toolwindow(self.hwnd())

    def closed(self):
        self.win = None  # You closed the window, the next show makes a new one.

    def target(self, mode: str):
        """Where the window goes: (x, y, w, h)."""
        assert win32 is not None
        monitors = win32.monitors()
        game_monitor = win32.monitor_of(self.game_window) if self.game_window else 0
        if mode == "window":
            others = [m for m in monitors if m["hmon"] != game_monitor] or monitors
            return next((m for m in others if not m["primary"]), others[0])["work"]
        monitor = next((m for m in monitors if m["hmon"] == game_monitor), monitors[0])
        x, y, w, h = monitor[
            "rect"
        ]  # The whole monitor: borderless games usually hide the taskbar.
        width = max(520, w // 3)
        return (x + w - width, y, width, h)

    def visible(self) -> bool:
        hwnd = self.hwnd()
        return bool(hwnd and win32 and win32.user32.IsWindowVisible(hwnd))

    def show(self, activate: bool = True):
        if not win32 or not winframe:
            return
        with self.lock:
            front = win32.foreground()
            if front and front != self.hwnd():
                self.game_window = front  # Give focus back to the game when the overlay hides.
            mode = self.resolve_mode()
            self.make_window(mode)
            hwnd = self.hwnd()
            if not hwnd:
                return
            overlay = mode == "overlay"
            win32.place(hwnd, *self.target(mode), topmost=overlay, activate=activate or overlay)
            try:
                winframe.set_rendering(self.win, True)
            except Exception:  # noqa: BLE001
                pass

    def hide(self):
        if not win32:
            return
        with self.lock:
            hwnd = self.hwnd()
            if not hwnd:
                return
            win32.hide(hwnd)
            if self.mode == "overlay" and self.game_window:
                win32.focus(self.game_window)  # Back into the game.

    def toggle(self):
        self.hide() if self.visible() else self.show()

    def act(self, action: str = "toggle"):
        {"show": self.show, "hide": self.hide}.get(action, self.toggle)()

    def auto_open(self) -> bool:
        """A game started: open on the second monitor without taking focus.
        False with one monitor, so the caller can show the hotkey instead.
        """
        if self.resolve_mode() == "window":
            self.show(activate=False)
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
        HOTKEY_ID, WM_HOTKEY, MOD_NOREPEAT, PM_REMOVE = 0x5070, 0x0312, 0x4000, 1
        current, registered = None, False
        msg = wintypes.MSG()
        while True:
            wanted = self.settings.get("hotkey") or DEFAULTS["hotkey"]
            if wanted != current:  # Register again when the setting changes.
                if registered:
                    user32.UnregisterHotKey(None, HOTKEY_ID)
                parsed = parse_hotkey(wanted)
                registered = bool(
                    parsed
                    and user32.RegisterHotKey(None, HOTKEY_ID, parsed[0] | MOD_NOREPEAT, parsed[1])
                )
                current = wanted
            while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                if msg.message == WM_HOTKEY and msg.wParam == HOTKEY_ID:
                    threading.Thread(target=self.toggle, daemon=True).start()
            time.sleep(0.03)
