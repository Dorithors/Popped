"""The main window without Windows' title bar, so each look draws its own.

The frame stays, so resizing, snap, the shadow and rounded corners still work.
The page marks its title bar with the CSS `app-region: drag`.
"""

import ctypes
import sys
import threading
import time
from ctypes import wintypes

if sys.platform != "win32":
    raise ImportError("Windows only")

user32 = ctypes.WinDLL("user32", use_last_error=True)
LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(
    LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
)
user32.CallWindowProcW.argtypes = (
    ctypes.c_void_p,
    wintypes.HWND,
    wintypes.UINT,
    wintypes.WPARAM,
    wintypes.LPARAM,
)
user32.CallWindowProcW.restype = LRESULT
user32.SetWindowLongPtrW.argtypes = (wintypes.HWND, ctypes.c_int, ctypes.c_void_p)
user32.SetWindowLongPtrW.restype = ctypes.c_void_p
user32.SetWindowPos.argtypes = (
    wintypes.HWND,
    wintypes.HWND,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    wintypes.UINT,
)
user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.IsZoomed.argtypes = user32.IsIconic.argtypes = (wintypes.HWND,)
user32.GetWindow.argtypes = (wintypes.HWND, wintypes.UINT)
user32.GetWindow.restype = wintypes.HWND
user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.c_void_p)
user32.ScreenToClient.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.POINT))
user32.GetAsyncKeyState.restype = ctypes.c_short
user32.GetWindowLongPtrW.argtypes = (wintypes.HWND, ctypes.c_int)
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.IsWindowVisible.argtypes = (wintypes.HWND,)

GWLP_WNDPROC = -4
WM_NCCALCSIZE, WM_SYSCOMMAND, WM_CLOSE = 0x0083, 0x0112, 0x0010
SC_MINIMIZE, SC_MAXIMIZE, SC_RESTORE = 0xF020, 0xF030, 0xF120
WM_SIZE, GW_CHILD, GW_HWNDNEXT, WM_APP_FIXSIZE = 0x0005, 5, 2, 0x8000 + 0x50
WM_DISPLAYCHANGE, WM_DPICHANGED, WM_APP_REFIT = 0x007E, 0x02E0, 0x8000 + 0x51
SIZE_RESTORED, SIZE_MAXIMIZED = 0, 2
SWP_NOSIZE, SWP_NOMOVE, SWP_NOZORDER, SWP_NOACTIVATE = 0x0001, 0x0002, 0x0004, 0x0010
SWP_FRAMECHANGED = 0x0020 | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
MIN_SIZE = (1040, 700)  # The main window's minimum size.


class RECT(ctypes.Structure):
    _fields_ = [
        ("left", wintypes.LONG),
        ("top", wintypes.LONG),
        ("right", wintypes.LONG),
        ("bottom", wintypes.LONG),
    ]


def window_rect(hwnd) -> RECT:
    rect = RECT()
    user32.GetWindowRect(hwnd, ctypes.addressof(rect))
    return rect


hooks: dict[int, tuple] = {}  # hwnd -> (new proc, old proc). Kept alive.
WM_QUERYENDSESSION, WM_ENDSESSION = 0x0011, 0x0016
on_end_session = None  # fn("query" | "end" | "cancelled"): Windows shuts down or signs out.
drag_windows: set[str] = set()  # Windows that get WebView2's drag regions.
zoom_windows: dict[str, float] = {}  # Window uid -> text size (WebView2 zoom) to use.
ZOOM = 1.0  # The main window's text size: its minimum size grows with it.
TEXT_SIZES = (0.9, 1.0, 1.1, 1.25, 1.5)
FULL_TEXT_SIZES = (*TEXT_SIZES, 1.75, 2.0)  # In full screen, also for a TV.
full: dict = {}  # hwnd -> its placement from before full screen.
on_refit = None  # fn(): the screen changed while a window is full screen.


def move_page_back(hwnd) -> None:
    """After minimize and restore the page stays at the minimized position (+32000) and the window
    shows black. This moves it back.
    """
    child = user32.GetWindow(hwnd, GW_CHILD)
    while child:
        rect = window_rect(child)
        corner = wintypes.POINT(rect.left, rect.top)
        user32.ScreenToClient(hwnd, ctypes.byref(corner))
        if abs(corner.x) > 10000 or abs(corner.y) > 10000:
            user32.SetWindowPos(child, None, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)
        child = user32.GetWindow(child, GW_HWNDNEXT)


def install(hwnd: int, caption: bool = False) -> bool:
    """Hooks a pywebview window. With caption=False it also hides the title bar."""
    if not hwnd or hwnd in hooks:
        return False
    old_proc = None
    state = {"last": 0, "size": None, "fixing": False}

    def proc(h, msg, wp, lp):
        if msg in (WM_QUERYENDSESSION, WM_ENDSESSION) and on_end_session:
            try:  # Before WinForms asks the window to close, so Popped lets it.
                on_end_session("query" if msg == WM_QUERYENDSESSION else "end" if wp else "cancelled")
            except Exception:  # noqa: BLE001
                pass
            return user32.CallWindowProcW(old_proc, h, msg, wp, lp)
        if h in full:
            if msg == WM_NCCALCSIZE and wp and not user32.IsIconic(h):
                return 0  # The page gets the whole window.
            if msg == WM_APP_REFIT:
                cover(h)
                if on_refit:
                    threading.Thread(target=on_refit, daemon=True).start()
                return 0
            result = user32.CallWindowProcW(old_proc, h, msg, wp, lp)
            if msg == WM_SIZE and wp in (SIZE_RESTORED, SIZE_MAXIMIZED):
                move_page_back(h)
                if not covers(h):  # WinForms adds its old frame after a restore.
                    user32.PostMessageW(h, WM_APP_REFIT, 0, 0)
            elif msg in (WM_DISPLAYCHANGE, WM_DPICHANGED):
                user32.PostMessageW(h, WM_APP_REFIT, 0, 0)
            return result
        if msg == WM_SIZE:
            result = user32.CallWindowProcW(old_proc, h, msg, wp, lp)
            if wp in (SIZE_RESTORED, SIZE_MAXIMIZED):
                move_page_back(h)
            if not caption and wp == SIZE_RESTORED:
                if state["last"] == SIZE_MAXIMIZED:
                    # WinForms makes the window taller on every restore from maximized:
                    # put back the size it had before.
                    if state["size"] and not state["fixing"]:
                        state["fixing"] = True
                        user32.PostMessageW(h, WM_APP_FIXSIZE, 0, 0)
                elif not state["fixing"]:
                    rect = window_rect(h)
                    state["size"] = (rect.right - rect.left, rect.bottom - rect.top)
            if wp in (SIZE_RESTORED, SIZE_MAXIMIZED):
                state["last"] = wp
            return result
        if msg == WM_APP_FIXSIZE:
            state["fixing"] = False
            if state["size"] and not user32.IsZoomed(h) and not user32.IsIconic(h):
                flags = SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
                user32.SetWindowPos(h, None, 0, 0, *state["size"], flags)
            return 0
        # Minimized: leave it to Windows.
        if not caption and msg == WM_NCCALCSIZE and wp and not user32.IsIconic(h):
            rect = RECT.from_address(lp)  # The new window rect.
            top, left = rect.top, rect.left
            # Windows works out the borders, then the top goes back to where the window starts.
            result = user32.CallWindowProcW(old_proc, h, msg, wp, lp)
            rect.top = top + (rect.left - left if user32.IsZoomed(h) else 0)
            return result
        return user32.CallWindowProcW(old_proc, h, msg, wp, lp)

    callback = WNDPROC(proc)
    old_proc = user32.SetWindowLongPtrW(hwnd, GWLP_WNDPROC, ctypes.cast(callback, ctypes.c_void_p))
    if not old_proc:
        return False
    hooks[hwnd] = (callback, old_proc)
    if not caption:  # Makes Windows ask WM_NCCALCSIZE again.
        user32.SetWindowPos(hwnd, None, 0, 0, 0, 0, SWP_FRAMECHANGED)
    return True


# YouTube's player needs a Referer that names the app. WebView2 sets it for the iframe.
YT_REFERER = "https://popped/"
YT_EMBEDS = ("https://www.youtube-nocookie.com/embed/*", "https://www.youtube.com/embed/*")
handlers: list = []  # Keeps the .NET event handlers alive.


def youtube_referer(core) -> None:
    from Microsoft.Web.WebView2.Core import CoreWebView2WebResourceContext as Context  # pyright: ignore[reportMissingImports]
    from Microsoft.Web.WebView2.Core import CoreWebView2WebResourceRequestSourceKinds as Kinds  # pyright: ignore[reportMissingImports]

    for url in YT_EMBEDS:  # Document requests from any frame.
        core.AddWebResourceRequestedFilter(url, Context.Document, Kinds.Document)
    prefixes = tuple(url.rstrip("*") for url in YT_EMBEDS)

    def on_request(sender, event):  # Only the YouTube player.
        try:
            if str(event.Request.Uri).startswith(prefixes):
                event.Request.Headers.SetHeader("Referer", YT_REFERER)
        except Exception:  # noqa: BLE001
            pass

    core.WebResourceRequested += on_request
    handlers.append(on_request)


def hook_webview() -> None:
    """Wraps pywebview's WebView2 setup once: drag regions and YouTube's Referer."""
    try:
        from webview.platforms.edgechromium import EdgeChrome
    except Exception:  # noqa: BLE001
        return
    if getattr(EdgeChrome, "_popped_hook", False):
        return
    original = EdgeChrome.on_webview_ready

    def on_ready(self, sender, args):
        if args.IsSuccess:
            if self.pywebview_window.uid in drag_windows:
                try:
                    sender.CoreWebView2.Settings.IsNonClientRegionSupportEnabled = True
                except Exception as e:  # noqa: BLE001  An older WebView2: the page drags itself.
                    print("winframe: no WebView2 drag regions:", e, file=sys.stderr)
            try:
                youtube_referer(sender.CoreWebView2)
            except Exception as e:  # noqa: BLE001  An older WebView2: videos may not play.
                print("winframe: no YouTube referer:", e, file=sys.stderr)
        result = original(self, sender, args)
        zoom = zoom_windows.get(self.pywebview_window.uid)
        if args.IsSuccess and zoom is not None:
            try:
                sender.CoreWebView2.Settings.IsZoomControlEnabled = (
                    False  # The page saves Ctrl +/- itself.
                )
                sender.ZoomFactor = zoom
            except Exception as e:  # noqa: BLE001
                print("winframe: no zoom:", e, file=sys.stderr)
        return result

    EdgeChrome.on_webview_ready = on_ready
    setattr(EdgeChrome, "_popped_hook", True)


def enable_drag_regions(window) -> None:
    """Turns on WebView2's drag regions for a window. Has to be set before the page loads."""
    drag_windows.add(window.uid)
    hook_webview()


def zoom_limit(hwnd) -> float:
    """The biggest text size that still fits MIN_SIZE on the window's screen."""
    import win32util

    hmon = user32.MonitorFromWindow(wintypes.HWND(hwnd), 2) if hwnd else 0
    for m in win32util.monitors():
        if m["hmon"] == int(hmon or 0) or (not hmon and m["primary"]):
            scale = m["dpi"] / 96 or 1
            w, h = (m["rect"] if hwnd in full else m["work"])[2:4]
            return min(w / (MIN_SIZE[0] * scale), h / (MIN_SIZE[1] * scale))
    return max(TEXT_SIZES)


def set_zoom(window, hwnd: int, zoom: float) -> float:
    """Sets the window's text size. Pages always get MIN_SIZE CSS pixels, so the minimum
    window size grows with it; on a screen too small for that, a smaller step is used.
    Returns the size used."""
    global ZOOM
    limit = zoom_limit(hwnd)
    used = max([z for z in FULL_TEXT_SIZES if z <= min(zoom, limit) + 1e-6] or [min(TEXT_SIZES)])
    ZOOM = used
    zoom_windows[window.uid] = used

    def apply(form):
        from System.Drawing import Size  # pyright: ignore[reportMissingImports]

        scale = (user32.GetDpiForWindow(wintypes.HWND(hwnd)) / 96 if hwnd else 1) or 1
        form.MinimumSize = Size(int(MIN_SIZE[0] * scale * used), int(MIN_SIZE[1] * scale * used))
        try:
            form.browser.webview.ZoomFactor = used
        except Exception as e:  # noqa: BLE001  WebView2 not ready yet: on_ready sets it.
            print("winframe: zoom later:", e, file=sys.stderr)

    on_gui(window, apply)
    return used


def set_memory_low(window, low: bool) -> None:
    """Hidden window: WebView2 keeps its memory low and suspends the page (its scripts
    pause; a call from Python wakes it). Shown again: back to normal."""

    def apply(form):
        from Microsoft.Web.WebView2.Core import CoreWebView2MemoryUsageTargetLevel as Level  # pyright: ignore[reportMissingImports]

        core = form.browser.webview.CoreWebView2
        if core is None:
            return
        core.MemoryUsageTargetLevel = Level.Low if low else Level.Normal
        if low:
            controller(form).IsVisible = False  # Suspending needs an invisible page.
            core.TrySuspendAsync()
        else:
            core.Resume()
            controller(form).IsVisible = True

    on_gui(window, apply)


def controller(form):
    from System.Reflection import BindingFlags  # pyright: ignore[reportMissingImports]

    control = form.browser.webview
    field = control.GetType().GetField(
        "_coreWebView2Controller", BindingFlags.NonPublic | BindingFlags.Instance
    )
    return field.GetValue(control)


def on_gui(window, fn) -> bool:
    """Runs fn(form) on the WinForms thread. False if that backend isn't in use."""
    try:
        from System import Action  # pyright: ignore[reportMissingImports]
        from webview.platforms.winforms import BrowserView
    except Exception:  # noqa: BLE001
        return False
    form = BrowserView.instances.get(window.uid) if window else None
    if form is None:
        return False
    form.Invoke(Action(lambda: fn(form)))
    return True


def handle_of(window) -> int:
    """This window's own handle, or 0. Never look a window up by its title: another program's
    window can have the same one, and then Popped shows and moves that."""
    try:
        form = window.native
        return 0 if form is None or form.IsDisposed else int(form.Handle.ToInt64())
    except Exception:  # noqa: BLE001
        return 0  # Not made yet, or already closed.


KEY = "#010101"  # This colour becomes a hole in a see-through window.


def see_through(window) -> None:
    """Shows what's behind the window wherever its page is empty or has the KEY colour. Clicks
    there go through too. Half see-through colours don't work, so no soft shadows."""
    from System.Drawing import Color, ColorTranslator  # pyright: ignore[reportMissingImports]

    import win32util

    def apply(form):
        key = ColorTranslator.FromHtml(KEY)
        if form.BackColor != key:
            form.BackColor = key
        if form.TransparencyKey != key:
            form.TransparencyKey = key
        page = form.browser.webview
        if page.DefaultBackgroundColor != Color.Transparent:
            page.DefaultBackgroundColor = Color.Transparent
        win32util.dwm_plain(form.Handle.ToInt64())

    on_gui(window, apply)


def set_rendering(window, on: bool) -> None:
    """WebView2 only paints while its controller is visible. Setting it directly doesn't steal focus."""

    def apply(form):
        from System.Reflection import BindingFlags  # pyright: ignore[reportMissingImports]

        control = form.browser.webview
        flags = BindingFlags.NonPublic | BindingFlags.Instance
        field = control.GetType().GetField("_coreWebView2Controller", flags)
        controller = field.GetValue(control) if field else None
        if controller is not None:
            controller.IsVisible = on

    on_gui(window, apply)


class PLACEMENT(ctypes.Structure):
    _fields_ = [
        ("length", wintypes.UINT),
        ("flags", wintypes.UINT),
        ("showCmd", wintypes.UINT),
        ("ptMinPosition", wintypes.POINT),
        ("ptMaxPosition", wintypes.POINT),
        ("rcNormalPosition", RECT),
    ]


user32.GetWindowPlacement.argtypes = user32.SetWindowPlacement.argtypes = (
    wintypes.HWND,
    ctypes.POINTER(PLACEMENT),
)


def place(hwnd: int) -> dict | None:
    """Where the window is: its normal place, and whether it's maximized."""
    at = PLACEMENT(length=ctypes.sizeof(PLACEMENT))
    if not hwnd or user32.IsIconic(hwnd) or hwnd in full:
        return None  # Minimized or full screen: the last saved place still counts.
    if not user32.GetWindowPlacement(hwnd, ctypes.byref(at)):
        return None
    box, maximized = at.rcNormalPosition, bool(user32.IsZoomed(hwnd))
    if not maximized:
        # Snapped to half the screen, the normal position is still the one from before.
        box = window_rect(hwnd)
        dx, dy = work_offset(hwnd)
        box = RECT(box.left - dx, box.top - dy, box.right - dx, box.bottom - dy)
    return {"box": [box.left, box.top, box.right, box.bottom], "max": maximized}


def work_offset(hwnd: int) -> tuple[int, int]:
    """Placements don't count a taskbar at the top or left, window rects do."""
    import win32util

    monitor = win32util.monitor_of(hwnd)
    for m in win32util.monitors():
        if m["hmon"] == monitor:
            return m["work"][0] - m["rect"][0], m["work"][1] - m["rect"][1]
    return 0, 0


def good_box(box) -> bool:
    try:
        left, top, right, bottom = (int(n) for n in box)
    except (TypeError, ValueError):
        return False
    return right - left >= 400 and bottom - top >= 300 and max(abs(left), abs(top)) < 30000


def put_back(hwnd: int, box) -> bool:
    """Puts a window that isn't shown yet back in its old place. Windows moves it when that
    place isn't on a screen any more."""
    if not good_box(box):
        return False
    left, top, right, bottom = (int(n) for n in box)
    at = PLACEMENT(length=ctypes.sizeof(PLACEMENT))
    at.showCmd = 0  # SW_HIDE
    at.ptMinPosition = at.ptMaxPosition = wintypes.POINT(-1, -1)
    at.rcNormalPosition = RECT(left, top, right, bottom)
    return bool(user32.SetWindowPlacement(hwnd, ctypes.byref(at)))


GWL_STYLE, FRAME_STYLES = -16, 0x00C00000 | 0x00040000 | 0x00010000  # Caption, edges, maximize.
WS_MAXIMIZE = 0x01000000


def screen_of(hwnd: int) -> tuple | None:
    import win32util

    monitor = win32util.monitor_of(hwnd)
    return next((tuple(m["rect"]) for m in win32util.monitors() if m["hmon"] == monitor), None)


def covers(hwnd: int) -> bool:
    r = window_rect(hwnd)
    return (r.left, r.top, r.right - r.left, r.bottom - r.top) == screen_of(hwnd)


def cover(hwnd: int) -> None:
    """Makes the window as big as its screen. Windows puts it over the taskbar then."""
    screen = screen_of(hwnd)
    if screen:
        flags = 0x0020 | SWP_NOZORDER | SWP_NOACTIVATE  # SWP_FRAMECHANGED
        user32.SetWindowPos(hwnd, None, *screen, flags)


def edge(hwnd: int, on: bool) -> None:
    """Windows 11's border and round corners. Off in full screen."""
    for what, value in ((33, 0 if on else 1), (34, 0xFFFFFFFF if on else 0xFFFFFFFE)):
        try:
            data = wintypes.DWORD(value)
            ctypes.windll.dwmapi.DwmSetWindowAttribute(
                wintypes.HWND(hwnd), what, ctypes.byref(data), 4
            )
        except (AttributeError, OSError):
            pass


def set_full(window, hwnd: int, on: bool, maximized: bool = False) -> bool:
    """Full screen on or off. maximized: it was going to be maximized (not shown yet)."""
    if not hwnd or on == (hwnd in full):
        return on

    def apply(_form):
        style = user32.GetWindowLongPtrW(hwnd, GWL_STYLE)
        if on:
            at = PLACEMENT(length=ctypes.sizeof(PLACEMENT))
            user32.GetWindowPlacement(hwnd, ctypes.byref(at))
            at.showCmd = 3 if maximized or user32.IsZoomed(hwnd) else 1
            if not user32.IsZoomed(hwnd) and user32.IsWindowVisible(hwnd):
                rect, (dx, dy) = window_rect(hwnd), work_offset(hwnd)  # Also right when snapped.
                box = (rect.left - dx, rect.top - dy, rect.right - dx, rect.bottom - dy)
                at.rcNormalPosition = RECT(*box)
            full[hwnd] = at
            user32.SetWindowLongPtrW(hwnd, GWL_STYLE, style & ~(FRAME_STYLES | WS_MAXIMIZE))
            edge(hwnd, False)
            cover(hwnd)
            # From maximized, WinForms puts its old size back first: fit it once more.
            user32.PostMessageW(hwnd, WM_APP_REFIT, 0, 0)
            return
        at = full.pop(hwnd)
        edge(hwnd, True)
        user32.SetWindowLongPtrW(hwnd, GWL_STYLE, style | FRAME_STYLES)
        user32.SetWindowPos(hwnd, None, 0, 0, 0, 0, SWP_FRAMECHANGED)
        user32.SetWindowPlacement(hwnd, ctypes.byref(at))

    return on if on_gui(window, apply) else not on


def command(hwnd: int, what: str) -> None:
    """Window buttons from the page: min, max, close and resizing from the top edge."""
    if what == "min":
        user32.PostMessageW(hwnd, WM_SYSCOMMAND, SC_MINIMIZE, 0)
    elif what == "max":
        maximize = SC_RESTORE if user32.IsZoomed(hwnd) else SC_MAXIMIZE
        user32.PostMessageW(hwnd, WM_SYSCOMMAND, maximize, 0)
    elif what == "close":
        user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
    elif what in ("top", "topleft", "topright"):
        threading.Thread(target=drag_top, args=(hwnd, what), daemon=True).start()


def cursor() -> wintypes.POINT:
    point = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(point))
    return point


def drag_top(hwnd: int, what: str) -> None:
    """Resizes from the top edge, following the mouse until the button is released.
    Posting WM_NCLBUTTONDOWN doesn't work, because WebView2 gets the click.
    """
    if not hwnd or user32.IsZoomed(hwnd) or user32.IsIconic(hwnd) or hwnd in full:
        return
    # SM_SWAPBUTTON: the main button is the right one.
    button = 0x02 if user32.GetSystemMetrics(23) else 0x01
    try:
        scale = user32.GetDpiForWindow(wintypes.HWND(hwnd)) / 96 or 1
    except Exception:  # noqa: BLE001  Very old Windows 10.
        scale = 1
    min_w, min_h = int(MIN_SIZE[0] * scale * ZOOM), int(MIN_SIZE[1] * scale * ZOOM)
    start = window_rect(hwnd)
    left0, top0, right0, bottom0 = start.left, start.top, start.right, start.bottom
    mouse0 = cursor()
    last = None
    deadline = time.time() + 120  # Never loop forever.
    while user32.GetAsyncKeyState(button) & 0x8000 and time.time() < deadline:
        mouse = cursor()
        top = min(top0 + mouse.y - mouse0.y, bottom0 - min_h)
        left, right = left0, right0
        if what == "topleft":
            left = min(left0 + mouse.x - mouse0.x, right0 - min_w)
        elif what == "topright":
            right = max(right0 + mouse.x - mouse0.x, left0 + min_w)
        box = (left, top, right - left, bottom0 - top)
        if box != last:
            user32.SetWindowPos(hwnd, None, *box, SWP_NOZORDER | SWP_NOACTIVATE)
            last = box
        time.sleep(0.01)


def is_max(hwnd: int) -> bool:
    return bool(hwnd and user32.IsZoomed(hwnd))
