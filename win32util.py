"""Small Win32 helpers for the popup and companion windows, so they never steal focus."""

import ctypes
import sys
from ctypes import wintypes

if sys.platform != "win32":
    raise ImportError("Windows only")

user32 = ctypes.WinDLL("user32", use_last_error=True)
# Explicit signatures, or ctypes cuts 64-bit window handles to 32 bits.
user32.FindWindowW.argtypes = (wintypes.LPCWSTR, wintypes.LPCWSTR)
user32.FindWindowW.restype = wintypes.HWND
user32.SetWindowPos.argtypes = (
    wintypes.HWND,
    wintypes.HWND,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    wintypes.UINT,
)
user32.SetWindowPos.restype = wintypes.BOOL
user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)
user32.ShowWindow.restype = wintypes.BOOL
get_long = getattr(user32, "GetWindowLongPtrW", user32.GetWindowLongW)  # 32-bit has no Ptr.
set_long = getattr(user32, "SetWindowLongPtrW", user32.SetWindowLongW)
get_long.argtypes = (wintypes.HWND, ctypes.c_int)
get_long.restype = ctypes.c_ssize_t
set_long.argtypes = (wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t)
set_long.restype = ctypes.c_ssize_t
user32.GetMonitorInfoW.argtypes = (wintypes.HMONITOR, ctypes.c_void_p)
user32.EnumDisplayMonitors.argtypes = (
    wintypes.HDC,
    ctypes.c_void_p,
    ctypes.c_void_p,
    wintypes.LPARAM,
)
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
user32.MonitorFromWindow.argtypes = (wintypes.HWND, wintypes.DWORD)
user32.MonitorFromWindow.restype = wintypes.HMONITOR
user32.GetAncestor.argtypes = (wintypes.HWND, wintypes.UINT)
user32.GetAncestor.restype = wintypes.HWND
user32.IsWindowVisible.argtypes = (wintypes.HWND,)
user32.SetLayeredWindowAttributes.argtypes = (
    wintypes.HWND,
    wintypes.DWORD,
    wintypes.BYTE,
    wintypes.DWORD,
)
user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
user32.AttachThreadInput.argtypes = (wintypes.DWORD, wintypes.DWORD, wintypes.BOOL)
try:
    shcore = ctypes.windll.shcore
    shcore.SetProcessDpiAwareness(2)  # Per-monitor DPI aware: coordinates are real pixels.
    shcore.GetDpiForMonitor.argtypes = (
        wintypes.HMONITOR,
        ctypes.c_int,
        ctypes.POINTER(wintypes.UINT),
        ctypes.POINTER(wintypes.UINT),
    )
except Exception:  # noqa: BLE001
    shcore = None

HWND_TOPMOST, HWND_NOTOPMOST = wintypes.HWND(-1), wintypes.HWND(-2)
SWP_NOACTIVATE, SWP_SHOWWINDOW = 0x0010, 0x0040
SW_HIDE, SW_SHOW = 0, 5
GWL_EXSTYLE = -20
WS_EX_TRANSPARENT, WS_EX_TOOLWINDOW, WS_EX_APPWINDOW = 0x20, 0x80, 0x40000
WS_EX_NOACTIVATE, WS_EX_LAYERED = 0x08000000, 0x80000


class RECT(ctypes.Structure):
    _fields_ = [
        ("left", wintypes.LONG),
        ("top", wintypes.LONG),
        ("right", wintypes.LONG),
        ("bottom", wintypes.LONG),
    ]

    def box(self) -> tuple[int, int, int, int]:
        return (self.left, self.top, self.right - self.left, self.bottom - self.top)


class MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", RECT),
        ("rcWork", RECT),
        ("dwFlags", wintypes.DWORD),
    ]


MONITORENUMPROC = ctypes.WINFUNCTYPE(
    wintypes.BOOL, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(RECT), wintypes.LPARAM
)


def find_window(title: str):
    return user32.FindWindowW(None, title) or None


def monitor_dpi(hmon) -> int:
    x, y = wintypes.UINT(), wintypes.UINT()
    if shcore and shcore.GetDpiForMonitor(hmon, 0, ctypes.byref(x), ctypes.byref(y)) == 0:
        return x.value
    return 96


def monitors() -> list[dict]:
    """Every monitor's area, work area and DPI in real pixels, primary first."""
    out = []

    def add(hmon, hdc, rect, data):
        info = MONITORINFO()
        info.cbSize = ctypes.sizeof(MONITORINFO)
        user32.GetMonitorInfoW(hmon, ctypes.byref(info))
        out.append(
            {
                "rect": info.rcMonitor.box(),
                "work": info.rcWork.box(),
                "primary": bool(info.dwFlags & 1),
                "hmon": int(hmon or 0),
                "dpi": monitor_dpi(hmon),
            }
        )
        return True

    user32.EnumDisplayMonitors(None, None, MONITORENUMPROC(add), 0)
    out.sort(key=lambda m: not m["primary"])
    return out


def monitor_area(index: int):
    """(x, y, w, h) and DPI of the monitor with this number, primary first."""
    found = monitors()
    if not found:
        return None, 96
    monitor = found[min(index, len(found) - 1)]
    return monitor["rect"], monitor["dpi"]


def set_ex_style(hwnd, add: int, remove: int = 0):
    style = get_long(hwnd, GWL_EXSTYLE)
    set_long(hwnd, GWL_EXSTYLE, (style | add) & ~remove)


def show_no_activate(hwnd, x, y, w, h):
    """Shows the popup window click-through, with no taskbar button and without taking focus."""
    set_ex_style(hwnd, WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, WS_EX_APPWINDOW)
    flags = SWP_NOACTIVATE | SWP_SHOWWINDOW
    user32.SetWindowPos(hwnd, HWND_TOPMOST, int(x), int(y), int(w), int(h), flags)


def toolwindow(hwnd):
    """No taskbar button."""
    set_ex_style(hwnd, WS_EX_TOOLWINDOW, WS_EX_APPWINDOW)


def no_focus(hwnd):
    """Never comes to the front, also not when you click it."""
    set_ex_style(hwnd, WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, WS_EX_APPWINDOW)


def owner(hwnd) -> int:
    """The window that a dialog belongs to in the end, or the window itself."""
    return int(user32.GetAncestor(hwnd, 3) or 0)  # GA_ROOTOWNER


def set_opacity(hwnd, percent: int):
    """Not the form's own Opacity: that hides a window that Win32 showed."""
    if percent >= 100:
        return set_ex_style(hwnd, 0, WS_EX_LAYERED)
    set_ex_style(hwnd, WS_EX_LAYERED, 0)
    user32.SetLayeredWindowAttributes(hwnd, 0, round(percent * 2.55), 0x2)  # LWA_ALPHA


def hide(hwnd):
    user32.ShowWindow(hwnd, SW_HIDE)


def dwm_plain(hwnd):
    """Stops Windows from drawing a frame, shadow or rounded corners around the overlay."""
    try:
        dwm = ctypes.WinDLL("dwmapi")
    except OSError:
        return
    dwm.DwmSetWindowAttribute.argtypes = (
        wintypes.HWND,
        wintypes.DWORD,
        ctypes.c_void_p,
        wintypes.DWORD,
    )
    # Older Windows ignores the ones it doesn't know.
    for attribute, value in (
        (2, 1),  # No non-client rendering.
        (33, 1),  # No rounded corners.
        (34, 0xFFFFFFFE),  # No border colour.
        (38, 1),  # No backdrop.
    ):
        setting = wintypes.DWORD(value)
        dwm.DwmSetWindowAttribute(hwnd, attribute, ctypes.byref(setting), ctypes.sizeof(setting))


def foreground():
    return user32.GetForegroundWindow() or None


def monitor_of(hwnd) -> int:
    return int(user32.MonitorFromWindow(hwnd, 2) or 0) if hwnd else 0  # The nearest monitor.


def program_of(hwnd) -> str:
    """The full path of the program a window belongs to, or ""."""
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return program_path(pid.value)


def program_path(pid: int, end: bool = False, only: str = "") -> str:
    """A running program's full path, or "". `end`: stops it too, when it's still `only`."""
    k = ctypes.WinDLL("kernel32")
    k.TerminateProcess.argtypes = (wintypes.HANDLE, wintypes.UINT)
    k.OpenProcess.restype = wintypes.HANDLE
    k.CloseHandle.argtypes = (wintypes.HANDLE,)
    k.QueryFullProcessImageNameW.argtypes = (
        *(wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR),
        ctypes.POINTER(wintypes.DWORD),
    )
    # Only its name, nothing else. 1: stopping it.
    process = k.OpenProcess(0x1001 if end else 0x1000, False, pid)
    if not process:
        return ""
    name, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
    ok = k.QueryFullProcessImageNameW(process, 0, name, ctypes.byref(size))
    if end:  # Windows gives numbers out again: only the program that was meant.
        ok = ok and name.value == only and k.TerminateProcess(process, 1)
    k.CloseHandle(process)
    return name.value if ok else ""


def end_program(pid: int, path: str) -> bool:
    """Stops a program right away. True when it's gone, also when it already was."""
    return bool(program_path(pid, end=True, only=path)) or program_path(pid) != path


def programs_in(folder) -> dict[int, str]:
    """The running programs in this folder: {pid: path}."""
    start = str(folder).lower().rstrip("\\") + "\\"
    pids, got = (wintypes.DWORD * 8192)(), wintypes.DWORD()
    ctypes.WinDLL("kernel32").K32EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(got))
    paths = {pid: program_path(pid) for pid in pids[: got.value // 4] if pid}
    return {pid: path for pid, path in paths.items() if path.lower().startswith(start)}


def close_windows(pids: set[int]) -> int:
    """Asks these programs to close, like clicking the ✕ of their windows. Returns how many got it."""
    asked = 0

    def visit(hwnd, _):
        nonlocal asked
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids and user32.IsWindowVisible(hwnd):
            asked += bool(user32.PostMessageW(wintypes.HWND(hwnd), 0x0010, 0, 0))  # WM_CLOSE
        return True

    kind = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows(kind(visit), 0)
    return asked


def window_in(folder) -> int:
    """The biggest window of a program in this folder: a game's own window. 0: none on a screen."""
    start = str(folder).lower().rstrip("\\") + "\\"
    best = (0, 0)

    def visit(hwnd, _):
        nonlocal best
        if user32.IsWindowVisible(hwnd) and not user32.IsIconic(hwnd):
            box = wintypes.RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(box))
            size = (box.right - box.left) * (box.bottom - box.top)
            if size > best[0] and program_of(hwnd).lower().startswith(start):
                best = (size, int(hwnd))
        return True

    kind = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows(kind(visit), 0)
    return best[1]


def place(hwnd, x, y, w, h, topmost=False, activate=True):
    flags = SWP_SHOWWINDOW | (0 if activate else SWP_NOACTIVATE)
    after = HWND_TOPMOST if topmost else HWND_NOTOPMOST
    user32.SetWindowPos(hwnd, after, int(x), int(y), int(w), int(h), flags)
    if activate:
        focus(hwnd)


class _MouseInput(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("data", wintypes.DWORD)]
    _fields_ += [("flags", wintypes.DWORD), ("time", wintypes.DWORD), ("extra", ctypes.c_size_t)]


class _Input(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("mouse", _MouseInput)]


def focus(hwnd) -> bool:
    """Brings a window to the front, even when a game has focus. Returns whether it worked."""
    if not hwnd:
        return False
    _to_front(hwnd)
    if user32.GetForegroundWindow() != hwnd:
        # Windows only lets the program with the last input do this, and a controller doesn't
        # count as input. This one is empty: nothing moves and nothing gets pressed.
        empty = _Input()
        user32.SendInput(1, ctypes.byref(empty), ctypes.sizeof(_Input))
        _to_front(hwnd)
    return user32.GetForegroundWindow() == hwnd


def _to_front(hwnd):
    front = user32.GetForegroundWindow()
    their_thread = user32.GetWindowThreadProcessId(front, None) if front else 0
    our_thread = ctypes.windll.kernel32.GetCurrentThreadId()
    attach = their_thread and their_thread != our_thread
    if attach:
        user32.AttachThreadInput(their_thread, our_thread, True)
    user32.ShowWindow(hwnd, SW_SHOW)
    user32.SetForegroundWindow(hwnd)
    if attach:
        user32.AttachThreadInput(their_thread, our_thread, False)


def takes_notifications() -> bool:
    """Does Windows show notifications now? Not over a full-screen game or a presentation."""
    state = ctypes.c_int(5)
    ctypes.windll.shell32.SHQueryUserNotificationState(ctypes.byref(state))
    return state.value in (5, 7)
