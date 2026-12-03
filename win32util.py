"""Small Win32 helpers (ctypes, no extra packages) so the popup window never steals focus."""
import ctypes
import sys
from ctypes import wintypes

if not sys.platform.startswith("win"):
    raise ImportError("Windows only")

user32 = ctypes.WinDLL("user32", use_last_error=True)
# Explicit signatures: without them ctypes passes plain 32-bit ints, which on 64-bit Python
# truncates window handles and turns HWND_TOPMOST (-1) into 0xFFFFFFFF ("invalid window handle").
user32.FindWindowW.argtypes = (wintypes.LPCWSTR, wintypes.LPCWSTR)
user32.FindWindowW.restype = wintypes.HWND
user32.SetWindowPos.argtypes = (wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT)
user32.SetWindowPos.restype = wintypes.BOOL
user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)
user32.ShowWindow.restype = wintypes.BOOL
_LONG_PTR = ctypes.c_ssize_t
_get_ex = getattr(user32, "GetWindowLongPtrW", user32.GetWindowLongW)
_set_ex = getattr(user32, "SetWindowLongPtrW", user32.SetWindowLongW)
_get_ex.argtypes = (wintypes.HWND, ctypes.c_int)
_get_ex.restype = _LONG_PTR
_set_ex.argtypes = (wintypes.HWND, ctypes.c_int, _LONG_PTR)
_set_ex.restype = _LONG_PTR
user32.GetMonitorInfoW.argtypes = (wintypes.HMONITOR, ctypes.c_void_p)
user32.EnumDisplayMonitors.argtypes = (wintypes.HDC, ctypes.c_void_p, ctypes.c_void_p, wintypes.LPARAM)
try:
    shcore = ctypes.windll.shcore
    shcore.SetProcessDpiAwareness(2)  # per-monitor DPI aware: coordinates are real pixels
    shcore.GetDpiForMonitor.argtypes = (wintypes.HMONITOR, ctypes.c_int, ctypes.POINTER(wintypes.UINT), ctypes.POINTER(wintypes.UINT))
except Exception:
    shcore = None

HWND_TOPMOST = wintypes.HWND(-1)
SWP_NOACTIVATE, SWP_SHOWWINDOW = 0x0010, 0x0040
SW_HIDE, SW_SHOWNOACTIVATE = 0, 4


class RECT(ctypes.Structure):
    _fields_ = [("left", wintypes.LONG), ("top", wintypes.LONG), ("right", wintypes.LONG), ("bottom", wintypes.LONG)]


class MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", RECT), ("rcWork", RECT), ("dwFlags", wintypes.DWORD)]


def find_window(title: str):
    return user32.FindWindowW(None, title) or None


def monitor_work_area(index: int):
    """(x, y, w, h) of a monitor's full area in pixels, plus its DPI. Primary monitor first."""
    mons = []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(RECT), wintypes.LPARAM)

    def cb(hmon, hdc, rect, data):
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        user32.GetMonitorInfoW(hmon, ctypes.byref(mi))
        r = mi.rcMonitor
        dpi = 96
        if shcore:
            dx, dy = wintypes.UINT(), wintypes.UINT()
            if shcore.GetDpiForMonitor(hmon, 0, ctypes.byref(dx), ctypes.byref(dy)) == 0:
                dpi = dx.value
        mons.append(((r.left, r.top, r.right - r.left, r.bottom - r.top), dpi, bool(mi.dwFlags & 1)))
        return True

    user32.EnumDisplayMonitors(None, None, proc(cb), 0)
    if not mons:
        return None, 96
    mons.sort(key=lambda m: not m[2])  # primary first
    area, dpi, _ = mons[min(index, len(mons) - 1)]
    return area, dpi


GWL_EXSTYLE = -20
WS_EX_TRANSPARENT, WS_EX_TOOLWINDOW, WS_EX_NOACTIVATE, WS_EX_APPWINDOW = 0x20, 0x80, 0x08000000, 0x40000


def style_overlay(hwnd):
    """Click-through, no taskbar button, never takes focus."""
    ex = _get_ex(hwnd, GWL_EXSTYLE)
    _set_ex(hwnd, GWL_EXSTYLE, (ex | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) & ~WS_EX_APPWINDOW)


def show_no_activate(hwnd, x, y, w, h):
    style_overlay(hwnd)
    user32.SetWindowPos(hwnd, HWND_TOPMOST, int(x), int(y), int(w), int(h), SWP_NOACTIVATE | SWP_SHOWWINDOW)


def hide(hwnd):
    user32.ShowWindow(hwnd, SW_HIDE)


def dwm_plain(hwnd):
    """Stop DWM drawing a frame, shadow, rounded corners, border or backdrop around the overlay.
    Without this, Windows 11 paints a dark rounded box behind the colour-keyed (see-through) area."""
    try:
        dwm = ctypes.WinDLL("dwmapi")
    except OSError:
        return
    dwm.DwmSetWindowAttribute.argtypes = (wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD)
    for attr, val in ((2, 1),             # DWMWA_NCRENDERING_POLICY = DWMNCRP_DISABLED
                      (33, 1),            # DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_DONOTROUND (Win11)
                      (34, 0xFFFFFFFE),   # DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE (Win11)
                      (38, 1)):           # DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_NONE (Win11 22H2+)
        v = wintypes.DWORD(val)
        dwm.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(v), ctypes.sizeof(v))  # older Windows: ignored


# --------------------------------------------------------------------------- #
# Companion window placement: monitors, the game's monitor, focus hand-back
# --------------------------------------------------------------------------- #
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
user32.MonitorFromWindow.argtypes = (wintypes.HWND, wintypes.DWORD)
user32.MonitorFromWindow.restype = wintypes.HMONITOR
user32.IsWindowVisible.argtypes = (wintypes.HWND,)
user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
user32.AttachThreadInput.argtypes = (wintypes.DWORD, wintypes.DWORD, wintypes.BOOL)
HWND_NOTOPMOST = wintypes.HWND(-2)
SW_SHOW, SW_MAXIMIZE, SW_RESTORE = 5, 3, 9


def monitors():
    """[{"rect": (x, y, w, h), "work": (x, y, w, h), "primary": bool, "hmon": int}], primary first. Real pixels."""
    out = []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(RECT), wintypes.LPARAM)

    def cb(hmon, hdc, rect, data):
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        user32.GetMonitorInfoW(hmon, ctypes.byref(mi))
        r, w = mi.rcMonitor, mi.rcWork
        out.append({"rect": (r.left, r.top, r.right - r.left, r.bottom - r.top), "work": (w.left, w.top, w.right - w.left, w.bottom - w.top),
                    "primary": bool(mi.dwFlags & 1), "hmon": int(hmon or 0)})
        return True
    cb_ref = proc(cb)
    user32.EnumDisplayMonitors(None, None, cb_ref, 0)
    out.sort(key=lambda m: not m["primary"])
    return out


def foreground():
    return user32.GetForegroundWindow() or None


def monitor_of(hwnd) -> int:
    return int(user32.MonitorFromWindow(hwnd, 2) or 0) if hwnd else 0   # MONITOR_DEFAULTTONEAREST


def place(hwnd, x, y, w, h, topmost=False, activate=True):
    flags = SWP_SHOWWINDOW | (0 if activate else SWP_NOACTIVATE)
    user32.SetWindowPos(hwnd, HWND_TOPMOST if topmost else HWND_NOTOPMOST, int(x), int(y), int(w), int(h), flags)
    if activate:
        focus(hwnd)


def focus(hwnd):
    """Bring a window to the front even when another app (the game) has focus."""
    if not hwnd:
        return
    fg = user32.GetForegroundWindow()
    a = user32.GetWindowThreadProcessId(fg, None) if fg else 0
    b = ctypes.windll.kernel32.GetCurrentThreadId()
    if a and a != b:
        user32.AttachThreadInput(a, b, True)
    user32.ShowWindow(hwnd, SW_SHOW)
    user32.SetForegroundWindow(hwnd)
    if a and a != b:
        user32.AttachThreadInput(a, b, False)


def toolwindow(hwnd):
    """No taskbar button (the overlay panel)."""
    ex = _get_ex(hwnd, GWL_EXSTYLE)
    _set_ex(hwnd, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW)
