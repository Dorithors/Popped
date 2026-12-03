"""Popped's notification-area (tray) icon and Windows notifications, with plain Win32 through ctypes
(no extra packages). The icon has Open / Refresh from Steam / Quit, a click opens the window, and
`notify()` shows a Windows notification (a tray balloon, which Windows 10/11 shows as a toast and
keeps in the notification centre). Clicking a notification calls `on_click(tag)`.
"""
from __future__ import annotations

import ctypes
import struct
import sys
import threading
from ctypes import wintypes
from pathlib import Path

if sys.platform.startswith("win"):
    user32, shell32, kernel32 = ctypes.windll.user32, ctypes.windll.shell32, ctypes.windll.kernel32
else:  # pragma: no cover
    user32 = shell32 = kernel32 = None

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
WM_DESTROY, WM_CLOSE, WM_COMMAND, WM_USER = 0x0002, 0x0010, 0x0111, 0x0400
WM_LBUTTONUP, WM_RBUTTONUP, WM_LBUTTONDBLCLK, WM_CONTEXTMENU = 0x0202, 0x0205, 0x0203, 0x007B
WM_TRAY = WM_USER + 20
NIN_BALLOONUSERCLICK = WM_USER + 5
NIM_ADD, NIM_MODIFY, NIM_DELETE = 0, 1, 2
NIF_MESSAGE, NIF_ICON, NIF_TIP, NIF_INFO = 0x1, 0x2, 0x4, 0x10
NIIF_USER, NIIF_LARGE_ICON = 0x4, 0x20
MF_STRING, MF_SEPARATOR, TPM_RETURNCMD, TPM_RIGHTBUTTON = 0x0, 0x800, 0x100, 0x2
IMAGE_ICON, LR_LOADFROMFILE = 1, 0x10
CMD_OPEN, CMD_REFRESH, CMD_QUIT = 1001, 1002, 1003


class GUID(ctypes.Structure):
    _fields_ = [("a", wintypes.DWORD), ("b", wintypes.WORD), ("c", wintypes.WORD), ("d", ctypes.c_ubyte * 8)]


class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("hWnd", wintypes.HWND), ("uID", wintypes.UINT), ("uFlags", wintypes.UINT),
                ("uCallbackMessage", wintypes.UINT), ("hIcon", wintypes.HICON), ("szTip", wintypes.WCHAR * 128),
                ("dwState", wintypes.DWORD), ("dwStateMask", wintypes.DWORD), ("szInfo", wintypes.WCHAR * 256),
                ("uVersion", wintypes.UINT), ("szInfoTitle", wintypes.WCHAR * 64), ("dwInfoFlags", wintypes.DWORD),
                ("guidItem", GUID), ("hBalloonIcon", wintypes.HICON)]


class WNDCLASSW(ctypes.Structure):
    _fields_ = [("style", wintypes.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                ("hInstance", wintypes.HINSTANCE), ("hIcon", wintypes.HICON), ("hCursor", wintypes.HANDLE),
                ("hbrBackground", wintypes.HBRUSH), ("lpszMenuName", wintypes.LPCWSTR), ("lpszClassName", wintypes.LPCWSTR)]


def _setup_argtypes():
    user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.DefWindowProcW.restype = LRESULT
    user32.RegisterClassW.argtypes = [ctypes.POINTER(WNDCLASSW)]
    user32.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, ctypes.c_int, ctypes.c_int,
                                       ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID]
    user32.CreateWindowExW.restype = wintypes.HWND
    user32.LoadImageW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT]
    user32.LoadImageW.restype = wintypes.HANDLE
    user32.DestroyIcon.argtypes = [wintypes.HICON]
    user32.CreatePopupMenu.restype = wintypes.HMENU
    user32.AppendMenuW.argtypes = [wintypes.HMENU, wintypes.UINT, ctypes.c_size_t, wintypes.LPCWSTR]
    user32.TrackPopupMenu.argtypes = [wintypes.HMENU, wintypes.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.LPVOID]
    user32.DestroyMenu.argtypes = [wintypes.HMENU]
    user32.SetForegroundWindow.argtypes = [wintypes.HWND]
    user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
    user32.RegisterWindowMessageW.argtypes = [wintypes.LPCWSTR]
    user32.RegisterWindowMessageW.restype = wintypes.UINT
    shell32.Shell_NotifyIconW.argtypes = [wintypes.DWORD, ctypes.POINTER(NOTIFYICONDATAW)]
    kernel32.GetModuleHandleW.restype = wintypes.HMODULE


def make_icon(path: Path) -> Path:
    """Popped's tray icon: a gold cup on dark slate (drawn here, so no image files are bundled)."""
    if path.exists():
        return path
    images = []
    for n in (16, 32, 48):
        px = []
        for y in range(n - 1, -1, -1):          # BMP rows bottom-up
            for x in range(n):
                u, v = (x + .5) / n, (y + .5) / n
                bg = (0x2a, 0x21, 0x17, 255)    # BGRA slate
                inside_rr = 0.06 < u < 0.94 and 0.06 < v < 0.94
                col = bg if inside_rr else (0, 0, 0, 0)
                cx = u - .5
                bowl = v > .2 and v < .55 and abs(cx) < .3 * (1 - max(0, (v - .2)) * 0.9) + .02
                stem = .55 <= v < .72 and abs(cx) < .05
                base = .72 <= v < .8 and abs(cx) < .2
                handles = .24 < v < .42 and .3 < abs(cx) < .38 and (abs(cx) - .3) < .08
                if inside_rr and (bowl or stem or base or handles):
                    col = (0x4a, 0xc1, 0xe5, 255)   # gold
                px.append(bytes(col))
        xor = b"".join(px)
        and_mask = b"\x00" * (((n + 31) // 32) * 4 * n)
        header = struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(xor) + len(and_mask), 0, 0, 0, 0)
        images.append((n, header + xor + and_mask))
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    data = b""
    for n, img in images:
        out += struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(img), offset)
        offset += len(img)
        data += img
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out + data)
    return path


AUMID = "Popped"


def register_app_id(icon: Path, name: str = "Popped") -> None:
    """Make Windows show "Popped" (and its icon) as the sender of notifications instead of "Python":
    give this process an AppUserModelID and register a display name for it under HKCU (current user only)."""
    if not shell32:
        return
    try:
        import winreg
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"Software\Classes\AppUserModelId\{AUMID}") as k:
            winreg.SetValueEx(k, "DisplayName", 0, winreg.REG_SZ, name)
            winreg.SetValueEx(k, "IconUri", 0, winreg.REG_SZ, str(make_icon(icon)))
        shell32.SetCurrentProcessExplicitAppUserModelID(ctypes.c_wchar_p(AUMID))
    except Exception:  # noqa: BLE001  cosmetic only
        pass


class Tray:
    def __init__(self, title: str, icon: Path, on_open, on_refresh, on_quit, on_click=None):
        self.title, self.icon_path = title, icon
        self.on_open, self.on_refresh, self.on_quit, self.on_click = on_open, on_refresh, on_quit, on_click
        self.hwnd = None
        self.hicon = self.hicon_big = None
        self._tag = None
        self._ready = threading.Event()

    # ---------------- lifecycle ----------------
    def start(self):
        if not user32:
            return self
        threading.Thread(target=self._run, daemon=True, name="tray").start()
        self._ready.wait(5)
        return self

    def stop(self):
        if self.hwnd:
            user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)

    def _nid(self, flags: int) -> NOTIFYICONDATAW:
        nid = NOTIFYICONDATAW()
        nid.cbSize, nid.hWnd, nid.uID, nid.uFlags = ctypes.sizeof(NOTIFYICONDATAW), self.hwnd, 1, flags
        nid.uCallbackMessage, nid.hIcon = WM_TRAY, self.hicon
        nid.szTip = self.title[:127]
        return nid

    def _add(self):
        nid = self._nid(NIF_MESSAGE | NIF_ICON | NIF_TIP)
        shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid))

    def _run(self):
        _setup_argtypes()
        hinst = kernel32.GetModuleHandleW(None)
        self._proc = WNDPROC(self._wndproc)         # keep a reference, or it gets collected
        wc = WNDCLASSW()
        wc.lpfnWndProc, wc.hInstance, wc.lpszClassName = self._proc, hinst, "PoppedTray"
        user32.RegisterClassW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(0, "PoppedTray", "Popped tray", 0, 0, 0, 0, 0, None, None, hinst, None)
        ico = str(make_icon(self.icon_path))
        small, big = user32.GetSystemMetrics(49), user32.GetSystemMetrics(11)   # SM_CXSMICON, SM_CXICON
        self.hicon = user32.LoadImageW(None, ico, IMAGE_ICON, small, small, LR_LOADFROMFILE)
        # a large notification icon must be loaded at the system's large icon size (else error 1462)
        self.hicon_big = user32.LoadImageW(None, ico, IMAGE_ICON, big, big, LR_LOADFROMFILE)
        self._taskbar_created = user32.RegisterWindowMessageW("TaskbarCreated")
        self._add()
        self._ready.set()
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

    def _menu(self):
        m = user32.CreatePopupMenu()
        user32.AppendMenuW(m, MF_STRING, CMD_OPEN, "Open Popped")
        user32.AppendMenuW(m, MF_STRING, CMD_REFRESH, "Refresh from Steam")
        user32.AppendMenuW(m, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(m, MF_STRING, CMD_QUIT, "Quit Popped")
        pt = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        user32.SetForegroundWindow(self.hwnd)   # so the menu closes when you click elsewhere
        cmd = user32.TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.x, pt.y, 0, self.hwnd, None)
        user32.DestroyMenu(m)
        self._safe({CMD_OPEN: self.on_open, CMD_REFRESH: self.on_refresh, CMD_QUIT: self.on_quit}.get(cmd))

    @staticmethod
    def _safe(fn, *a):
        if fn:
            try:
                fn(*a)
            except Exception:  # noqa: BLE001  never let a click kill the tray thread
                pass

    def _wndproc(self, hwnd, msg, wparam, lparam):
        if msg == WM_TRAY:
            ev = lparam & 0xFFFF
            if ev in (WM_LBUTTONUP, WM_LBUTTONDBLCLK):
                self._safe(self.on_open)
            elif ev in (WM_RBUTTONUP, WM_CONTEXTMENU):
                self._menu()
            elif ev == NIN_BALLOONUSERCLICK:
                self._safe(self.on_click, self._tag)
            return 0
        if msg == getattr(self, "_taskbar_created", -1):   # Explorer restarted: put the icon back
            self._add()
            return 0
        if msg == WM_CLOSE:
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(self._nid(0)))
            user32.DestroyWindow(hwnd)
            return 0
        if msg == WM_DESTROY:
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def set_icon(self, icon: Path):
        """Swap the tray (and notification) icon, e.g. after you pick your own app icon."""
        if not self.hwnd:
            return
        small, big = user32.GetSystemMetrics(49), user32.GetSystemMetrics(11)
        h = user32.LoadImageW(None, str(icon), IMAGE_ICON, small, small, LR_LOADFROMFILE)
        if not h:
            return
        old = (self.hicon, self.hicon_big)
        self.icon_path, self.hicon = icon, h
        self.hicon_big = user32.LoadImageW(None, str(icon), IMAGE_ICON, big, big, LR_LOADFROMFILE) or h
        shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(self._nid(NIF_ICON | NIF_TIP)))
        for o in old:
            if o and o not in (self.hicon, self.hicon_big):
                user32.DestroyIcon(o)

    # ---------------- notifications ----------------
    def notify(self, title: str, text: str, tag=None):
        """A Windows notification from Popped's tray icon. `tag` comes back to on_click if it's clicked."""
        if not self.hwnd:
            return False
        self._tag = tag
        nid = self._nid(NIF_INFO | NIF_ICON | NIF_TIP)
        nid.szInfoTitle = (title or "Popped")[:63]
        nid.szInfo = (text or " ")[:255]
        nid.dwInfoFlags = NIIF_USER | NIIF_LARGE_ICON
        nid.hBalloonIcon = self.hicon_big or self.hicon
        if shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)):
            return True
        nid.dwInfoFlags, nid.hBalloonIcon = NIIF_USER, self.hicon   # fall back to the small icon
        return bool(shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)))
