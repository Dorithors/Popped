"""The in-game companion's window (ui/companion.html) and its global hotkey.

Display (Settings › Companion, `companion.mode`):
  "window"   a normal window on another monitor than the game (filling that monitor's work area)
  "overlay"  a frameless always-on-top panel over the right third of the game's monitor; hiding it
             gives focus back to the game
  "auto"     window when you have two or more monitors, overlay otherwise (the default)
The hotkey (default Ctrl+Shift+Tab) toggles it from anywhere, also while a game has focus.
Like the popups, the overlay only shows over games in borderless or windowed mode.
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
except ImportError:  # not Windows
    win32 = None

TITLE = "Popped companion"
DEFAULTS = {"mode": "auto", "hotkey": "Ctrl+Shift+Tab", "auto_open": True}
MODS = {"ctrl": 0x2, "control": 0x2, "shift": 0x4, "alt": 0x1, "win": 0x8}
KEYS = {"tab": 0x09, "space": 0x20, "home": 0x24, "end": 0x23, "insert": 0x2D, "pause": 0x13, "`": 0xC0, "backquote": 0xC0}
KEYS.update({f"f{i}": 0x6F + i for i in range(1, 13)})


def parse_hotkey(s: str):
    """"Ctrl+Shift+Tab" -> (modifiers, virtual key), or None."""
    mods, vk = 0, 0
    for part in (s or "").replace(" ", "").split("+"):
        p = part.lower()
        if p in MODS:
            mods |= MODS[p]
        elif p in KEYS:
            vk = KEYS[p]
        elif len(p) == 1 and p.isalnum():
            vk = ord(p.upper())
    return (mods, vk) if vk and mods else None


class Companion:
    def __init__(self, webview, api, backend_, ui_dir: Path):
        self.webview, self.api, self.b = webview, api, backend_
        self.url = str(ui_dir / "companion.html")
        self.win, self.mode, self.prev_fg = None, None, None
        self._lock = threading.RLock()

    # ---------------- settings ----------------
    @property
    def cfg(self) -> dict:
        return {**DEFAULTS, **(self.b.settings.get("companion") or {})}

    def resolve_mode(self) -> str:
        m = self.cfg.get("mode", "auto")
        if m in ("window", "overlay"):
            return m
        return "window" if win32 and len(win32.monitors()) > 1 else "overlay"

    # ---------------- window ----------------
    def _hwnd(self):
        return win32.find_window(TITLE) if win32 else None

    def _ensure(self, mode: str):
        if self.win is not None and self.mode == mode and self._hwnd():
            return
        if self.win is not None:
            try:
                self.win.destroy()
            except Exception:  # noqa: BLE001
                pass
            self.win = None
        kw = dict(js_api=self.api, hidden=True, background_color="#1b2129", width=640, height=900, min_size=(420, 420))
        if mode == "overlay":
            kw.update(frameless=True, on_top=True, easy_drag=False)
        self.win = self.webview.create_window(TITLE, self.url, **kw)
        self.mode = mode
        self.win.events.closed += self._closed
        for _ in range(100):   # wait for the native window
            if self._hwnd():
                break
            time.sleep(0.05)
        if mode == "overlay" and self._hwnd():
            win32.toolwindow(self._hwnd())

    def _closed(self):
        self.win = None   # you closed the companion window yourself; the next show makes a new one

    def _target(self, mode: str):
        mons = win32.monitors()
        game_mon = win32.monitor_of(self.prev_fg) if self.prev_fg else 0
        if mode == "window":
            others = [m for m in mons if m["hmon"] != game_mon] or mons
            m = next((x for x in others if not x["primary"]), others[0])
            return m["work"]
        m = next((x for x in mons if x["hmon"] == game_mon), mons[0])
        x, y, w, h = m["rect"]                       # full monitor: borderless games usually hide the taskbar
        pw = max(520, w // 3)
        return (x + w - pw, y, pw, h)

    def _render(self, on: bool):
        """WebView2 only paints while its controller is visible; a Win32 show doesn't tell it (see popped.Overlay)."""
        try:
            from webview.platforms.winforms import BrowserView
            from System import Action  # pythonnet
            from System.Reflection import BindingFlags
        except Exception:  # noqa: BLE001
            return
        form = BrowserView.instances.get(self.win.uid) if self.win else None
        if form is None:
            return

        def apply():
            ctrl = form.browser.webview
            fld = ctrl.GetType().GetField("_coreWebView2Controller", BindingFlags.NonPublic | BindingFlags.Instance)
            c = fld.GetValue(ctrl) if fld else None
            if c is not None:
                c.IsVisible = on
        try:
            form.Invoke(Action(apply))
        except Exception:  # noqa: BLE001
            pass

    def visible(self) -> bool:
        h = self._hwnd()
        return bool(h and win32 and win32.user32.IsWindowVisible(h))

    def show(self, activate: bool = True):
        if not win32:
            return
        with self._lock:
            fg = win32.foreground()
            if fg and fg != self._hwnd():
                self.prev_fg = fg          # the game (or whatever had focus) gets it back when the overlay hides
            mode = self.resolve_mode()
            self._ensure(mode)
            h = self._hwnd()
            if not h:
                return
            x, y, w, hh = self._target(mode)
            win32.place(h, x, y, w, hh, topmost=(mode == "overlay"), activate=activate or mode == "overlay")
            self._render(True)

    def hide(self):
        if not win32:
            return
        with self._lock:
            h = self._hwnd()
            if not h:
                return
            win32.hide(h)
            if self.mode == "overlay" and self.prev_fg:
                win32.focus(self.prev_fg)   # straight back into the game

    def toggle(self):
        self.hide() if self.visible() else self.show()

    def act(self, action: str = "toggle"):
        {"show": self.show, "hide": self.hide}.get(action, self.toggle)()

    def auto_open(self, appid: int):
        """A prepared game started: on a second monitor, open there without taking focus;
        with one monitor, don't cover the game (say the hotkey instead)."""
        if self.resolve_mode() == "window":
            self.show(activate=False)
            return True
        return False

    # ---------------- global hotkey ----------------
    def start_hotkey(self):
        if not sys.platform.startswith("win"):
            return
        threading.Thread(target=self._hotkey_loop, daemon=True, name="companion-hotkey").start()

    def _hotkey_loop(self):
        user32 = ctypes.windll.user32
        user32.RegisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT)
        user32.PeekMessageW.argtypes = (ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT, wintypes.UINT)
        HK, WM_HOTKEY, MOD_NOREPEAT = 0x5070, 0x0312, 0x4000
        current, registered = None, False
        msg = wintypes.MSG()
        while True:
            want = self.cfg.get("hotkey") or DEFAULTS["hotkey"]
            if want != current:   # (re)register when the setting changes
                if registered:
                    user32.UnregisterHotKey(None, HK)
                parsed = parse_hotkey(want)
                registered = bool(parsed and user32.RegisterHotKey(None, HK, parsed[0] | MOD_NOREPEAT, parsed[1]))
                self.hotkey_ok = registered
                current = want
            while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):   # PM_REMOVE
                if msg.message == WM_HOTKEY and msg.wParam == HK:
                    threading.Thread(target=self.toggle, daemon=True).start()
            time.sleep(0.03)
