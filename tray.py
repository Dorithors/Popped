"""Popped's tray icon and Windows notifications.

The icon's menu has your recent games, Open, Refresh from Steam and Quit. Clicking a notification calls `on_click(tag)`.
"""

from __future__ import annotations

import ctypes
import sys
import threading
from ctypes import wintypes
from pathlib import Path

if sys.platform == "win32":
    user32, shell32, kernel32 = ctypes.windll.user32, ctypes.windll.shell32, ctypes.windll.kernel32
else:  # pragma: no cover
    user32 = shell32 = kernel32 = None

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(
    LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
)
WM_DESTROY, WM_CLOSE, WM_COMMAND, WM_USER = 0x0002, 0x0010, 0x0111, 0x0400
WM_LBUTTONUP, WM_RBUTTONUP, WM_LBUTTONDBLCLK, WM_CONTEXTMENU = 0x0202, 0x0205, 0x0203, 0x007B
WM_TRAY = WM_USER + 20
NIN_BALLOONUSERCLICK = WM_USER + 5
NIM_ADD, NIM_MODIFY, NIM_DELETE = 0, 1, 2
NIF_MESSAGE, NIF_ICON, NIF_TIP, NIF_INFO = 0x1, 0x2, 0x4, 0x10
NIIF_USER, NIIF_LARGE_ICON, NIIF_NOSOUND = 0x4, 0x20, 0x10
MF_CHECKED = 0x8
MF_STRING, MF_GRAYED, MF_SEPARATOR, TPM_RETURNCMD, TPM_RIGHTBUTTON = 0x0, 0x1, 0x800, 0x100, 0x2
CMD_GAME = 2000  # Recent games are CMD_GAME + their place in the list.
IMAGE_ICON, LR_LOADFROMFILE = 1, 0x10
CMD_OPEN, CMD_REFRESH, CMD_QUIT, CMD_QUIET = 1001, 1002, 1003, 1004


class GUID(ctypes.Structure):
    _fields_ = [
        ("a", wintypes.DWORD),
        ("b", wintypes.WORD),
        ("c", wintypes.WORD),
        ("d", ctypes.c_ubyte * 8),
    ]


class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("hWnd", wintypes.HWND),
        ("uID", wintypes.UINT),
        ("uFlags", wintypes.UINT),
        ("uCallbackMessage", wintypes.UINT),
        ("hIcon", wintypes.HICON),
        ("szTip", wintypes.WCHAR * 128),
        ("dwState", wintypes.DWORD),
        ("dwStateMask", wintypes.DWORD),
        ("szInfo", wintypes.WCHAR * 256),
        ("uVersion", wintypes.UINT),
        ("szInfoTitle", wintypes.WCHAR * 64),
        ("dwInfoFlags", wintypes.DWORD),
        ("guidItem", GUID),
        ("hBalloonIcon", wintypes.HICON),
    ]


class WNDCLASSW(ctypes.Structure):
    _fields_ = [
        ("style", wintypes.UINT),
        ("lpfnWndProc", WNDPROC),
        ("cbClsExtra", ctypes.c_int),
        ("cbWndExtra", ctypes.c_int),
        ("hInstance", wintypes.HINSTANCE),
        ("hIcon", wintypes.HICON),
        ("hCursor", wintypes.HANDLE),
        ("hbrBackground", wintypes.HBRUSH),
        ("lpszMenuName", wintypes.LPCWSTR),
        ("lpszClassName", wintypes.LPCWSTR),
    ]


def setup_argtypes():
    user32.DefWindowProcW.argtypes = [
        wintypes.HWND,
        wintypes.UINT,
        wintypes.WPARAM,
        wintypes.LPARAM,
    ]
    user32.DefWindowProcW.restype = LRESULT
    user32.RegisterClassW.argtypes = [ctypes.POINTER(WNDCLASSW)]
    user32.CreateWindowExW.argtypes = [
        wintypes.DWORD,
        wintypes.LPCWSTR,
        wintypes.LPCWSTR,
        wintypes.DWORD,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.HWND,
        wintypes.HMENU,
        wintypes.HINSTANCE,
        wintypes.LPVOID,
    ]
    user32.CreateWindowExW.restype = wintypes.HWND
    user32.LoadImageW.argtypes = [
        wintypes.HINSTANCE,
        wintypes.LPCWSTR,
        wintypes.UINT,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.UINT,
    ]
    user32.LoadImageW.restype = wintypes.HANDLE
    user32.DestroyIcon.argtypes = [wintypes.HICON]
    user32.CreatePopupMenu.restype = wintypes.HMENU
    user32.AppendMenuW.argtypes = [wintypes.HMENU, wintypes.UINT, ctypes.c_size_t, wintypes.LPCWSTR]
    user32.TrackPopupMenu.argtypes = [
        wintypes.HMENU,
        wintypes.UINT,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.HWND,
        wintypes.LPVOID,
    ]
    user32.DestroyMenu.argtypes = [wintypes.HMENU]
    user32.SetForegroundWindow.argtypes = [wintypes.HWND]
    user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.GetMessageW.argtypes = [
        ctypes.POINTER(wintypes.MSG),
        wintypes.HWND,
        wintypes.UINT,
        wintypes.UINT,
    ]
    user32.RegisterWindowMessageW.argtypes = [wintypes.LPCWSTR]
    user32.RegisterWindowMessageW.restype = wintypes.UINT
    shell32.Shell_NotifyIconW.argtypes = [wintypes.DWORD, ctypes.POINTER(NOTIFYICONDATAW)]
    kernel32.GetModuleHandleW.restype = wintypes.HMODULE


def safe(fn, *args):
    """Runs a menu or click action. One failing never stops the tray thread."""
    if fn:
        try:
            fn(*args)
        except Exception:  # noqa: BLE001
            pass


def load_icons(path: Path):
    """The small tray icon and the large notification icon.
    A large notification icon must be loaded at the large icon size, or error 1462.
    """
    small, big = user32.GetSystemMetrics(49), user32.GetSystemMetrics(11)  # SM_CXSMICON, SM_CXICON.

    def load(size):
        return user32.LoadImageW(None, str(path), IMAGE_ICON, size, size, LR_LOADFROMFILE)

    return load(small), load(big)


AUMID = "Popped"


def register_app_id(icon: Path, name: str = "Popped") -> None:
    """Makes notifications say "Popped" instead of "Python"."""
    if not shell32:
        return
    try:
        import winreg

        path = rf"Software\Classes\AppUserModelId\{AUMID}"
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, path) as key:
            winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, name)
            winreg.SetValueEx(key, "IconUri", 0, winreg.REG_SZ, str(icon))
        shell32.SetCurrentProcessExplicitAppUserModelID(ctypes.c_wchar_p(AUMID))
    except Exception:  # noqa: BLE001  Only the name and icon in notifications.
        pass


class Tray:
    def __init__(
        self,
        title: str,
        icon: Path,
        on_open,
        on_refresh,
        on_quit,
        on_click=None,
        recent=None,
        on_play=None,
        quiet=None,
        on_quiet=None,
        sound=None,
    ):
        self.sound = sound  # Plays your own sound. False: Windows plays its own.
        self.title, self.icon_path = title, icon
        self.on_open, self.on_refresh = on_open, on_refresh
        self.on_quit, self.on_click = on_quit, on_click
        self.recent, self.on_play = recent, on_play  # recent() gives [{appid, name}].
        self.quiet, self.on_quiet = quiet, on_quiet  # quiet() tells if Quiet mode is on.
        self.hwnd = None
        self.hicon = self.hicon_big = None
        self.click_tag = None
        self.ready = threading.Event()
        self.taskbar_created = -1

    def start(self):
        if not user32:
            return self
        threading.Thread(target=self.run, daemon=True, name="tray").start()
        self.ready.wait(5)
        return self

    def stop(self):
        if self.hwnd:
            user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)

    def icon_data(self, flags: int) -> NOTIFYICONDATAW:
        nid = NOTIFYICONDATAW()
        nid.cbSize, nid.uID = ctypes.sizeof(NOTIFYICONDATAW), 1
        nid.hWnd, nid.uFlags = self.hwnd, flags
        nid.uCallbackMessage, nid.hIcon = WM_TRAY, self.hicon
        nid.szTip = self.title[:127]
        return nid

    def add(self):
        nid = self.icon_data(NIF_MESSAGE | NIF_ICON | NIF_TIP)
        shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid))

    def run(self):
        setup_argtypes()
        module = kernel32.GetModuleHandleW(None)
        self.proc = WNDPROC(self.wndproc)  # Keep a reference, or it gets collected.
        window_class = WNDCLASSW()
        window_class.lpfnWndProc, window_class.hInstance = self.proc, module
        window_class.lpszClassName = "PoppedTray"
        user32.RegisterClassW(ctypes.byref(window_class))
        self.hwnd = user32.CreateWindowExW(
            0, "PoppedTray", "Popped tray", 0, 0, 0, 0, 0, None, None, module, None
        )
        self.hicon, self.hicon_big = load_icons(self.icon_path)
        self.taskbar_created = user32.RegisterWindowMessageW("TaskbarCreated")
        self.add()
        self.ready.set()
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

    def menu(self):
        menu = user32.CreatePopupMenu()
        try:
            games = (self.recent() if self.recent else [])[:5]
        except Exception:  # noqa: BLE001
            games = []
        if games:  # Like Steam's tray: recent games first.
            user32.AppendMenuW(menu, MF_STRING | MF_GRAYED, 0, "Recent games")
            for i, g in enumerate(games):
                name = g["name"] if len(g["name"]) <= 40 else g["name"][:39] + "…"
                user32.AppendMenuW(menu, MF_STRING, CMD_GAME + i, name.replace("&", "&&"))
            user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(menu, MF_STRING, CMD_OPEN, "Open Popped")
        user32.AppendMenuW(menu, MF_STRING, CMD_REFRESH, "Refresh from Steam")
        if self.quiet:
            tick = MF_CHECKED if self.quiet() else 0
            user32.AppendMenuW(menu, MF_STRING | tick, CMD_QUIET, "Quiet mode")
        user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(menu, MF_STRING, CMD_QUIT, "Quit Popped")
        point = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(point))
        user32.SetForegroundWindow(self.hwnd)  # So the menu closes when you click elsewhere.
        flags = TPM_RETURNCMD | TPM_RIGHTBUTTON
        command = user32.TrackPopupMenu(menu, flags, point.x, point.y, 0, self.hwnd, None)
        user32.DestroyMenu(menu)
        actions = {CMD_OPEN: self.on_open, CMD_REFRESH: self.on_refresh, CMD_QUIT: self.on_quit}
        actions[CMD_QUIET] = self.on_quiet
        if CMD_GAME <= command < CMD_GAME + len(games):
            safe(self.on_play, games[command - CMD_GAME]["appid"])
        else:
            safe(actions.get(command))

    def wndproc(self, hwnd, msg, wparam, lparam):
        if msg == WM_TRAY:
            event = lparam & 0xFFFF
            if event in (WM_LBUTTONUP, WM_LBUTTONDBLCLK):
                safe(self.on_open)
            elif event in (WM_RBUTTONUP, WM_CONTEXTMENU):
                self.menu()
            elif event == NIN_BALLOONUSERCLICK:
                safe(self.on_click, self.click_tag)
            return 0
        if msg == self.taskbar_created:  # Explorer restarted: add the icon again.
            self.add()
            return 0
        if msg == WM_CLOSE:
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(self.icon_data(0)))
            user32.DestroyWindow(hwnd)
            return 0
        if msg == WM_DESTROY:
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def set_icon(self, icon: Path):
        """Changes the tray and notification icon."""
        if not self.hwnd:
            return
        small, big = load_icons(icon)
        if not small:
            return
        old = (self.hicon, self.hicon_big)
        self.icon_path, self.hicon, self.hicon_big = icon, small, big or small
        shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(self.icon_data(NIF_ICON | NIF_TIP)))
        for handle in old:
            if handle and handle not in (self.hicon, self.hicon_big):
                user32.DestroyIcon(handle)

    def notify(self, title: str, text: str, tag=None):
        """A Windows notification. `tag` goes to on_click when it's clicked."""
        if not self.hwnd:
            return False
        self.click_tag = tag
        nid = self.icon_data(NIF_INFO | NIF_ICON | NIF_TIP)
        nid.szInfoTitle = (title or "Popped")[:63]
        nid.szInfo = (text or " ")[:255]
        own = NIIF_NOSOUND if self.sound and self.sound() else 0
        nid.dwInfoFlags = NIIF_USER | NIIF_LARGE_ICON | own
        nid.hBalloonIcon = self.hicon_big or self.hicon
        if shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)):
            return True
        nid.dwInfoFlags, nid.hBalloonIcon = NIIF_USER | own, self.hicon  # Use the small icon.
        return bool(shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)))
