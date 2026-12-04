"""The main window without Windows' own title bar, so a look can draw its own (Shelf: Steam style).

The window keeps its normal frame styles, so Windows still gives it resizing on every edge,
Aero snap, Win+arrow keys, the shadow and rounded corners. Only the caption is taken away:
WM_NCCALCSIZE hands the caption's space to the page. The page marks its title bar with the CSS
`app-region: drag` (WebView2's non-client region support), which Windows treats as a real
caption: drag, snap, double-click to maximize and the right-click window menu.
"""
import ctypes
import sys
from ctypes import wintypes

if not sys.platform.startswith("win"):
    raise ImportError("Windows only")

user32 = ctypes.WinDLL("user32", use_last_error=True)
_LRESULT = ctypes.c_ssize_t
_WNDPROC = ctypes.WINFUNCTYPE(_LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.CallWindowProcW.argtypes = (ctypes.c_void_p, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.CallWindowProcW.restype = _LRESULT
user32.SetWindowLongPtrW.argtypes = (wintypes.HWND, ctypes.c_int, ctypes.c_void_p)
user32.SetWindowLongPtrW.restype = ctypes.c_void_p
user32.SetWindowPos.argtypes = (wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT)
user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.IsZoomed.argtypes = user32.IsIconic.argtypes = (wintypes.HWND,)
user32.GetWindow.argtypes = (wintypes.HWND, wintypes.UINT)
user32.GetWindow.restype = wintypes.HWND
user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.c_void_p)
user32.ScreenToClient.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.POINT))
user32.ReleaseCapture.argtypes = ()

GWLP_WNDPROC = -4
WM_NCCALCSIZE, WM_SYSCOMMAND, WM_CLOSE, WM_NCLBUTTONDOWN = 0x0083, 0x0112, 0x0010, 0x00A1
SC_MINIMIZE, SC_MAXIMIZE, SC_RESTORE = 0xF020, 0xF030, 0xF120
HTTOP, HTTOPLEFT, HTTOPRIGHT = 12, 13, 14
WM_SIZE, GW_CHILD, GW_HWNDNEXT, WM_APP_FIXSIZE = 0x0005, 5, 2, 0x8000 + 0x50
SWP_NOSIZE, SWP_NOMOVE, SWP_NOZORDER, SWP_NOACTIVATE = 0x0001, 0x0002, 0x0004, 0x0010
SWP_FRAMECHANGED = 0x0020 | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE


class _RECT(ctypes.Structure):
    _fields_ = [("left", wintypes.LONG), ("top", wintypes.LONG), ("right", wintypes.LONG), ("bottom", wintypes.LONG)]


_hooks: dict[int, tuple] = {}   # hwnd -> (new proc, old proc): kept alive, or Windows calls freed memory
_uids: set[str] = set()         # pywebview windows that get WebView2's drag regions


def _page_home(h) -> None:
    """pywebview/WebView2 bug (also in a bare pywebview window): after minimize and restore the page's
    child window stays where Windows parked the minimized window (about +32000, +32000), so the
    window shows black. Put any child that far away back at the top left."""
    c = user32.GetWindow(h, GW_CHILD)
    while c:
        r = _RECT()
        user32.GetWindowRect(c, ctypes.addressof(r))
        p = wintypes.POINT(r.left, r.top)
        user32.ScreenToClient(h, ctypes.byref(p))
        if abs(p.x) > 10000 or abs(p.y) > 10000:
            user32.SetWindowPos(c, None, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)
        c = user32.GetWindow(c, GW_HWNDNEXT)


def install(hwnd: int, caption: bool = False) -> bool:
    """Hook a pywebview window: always fix the page after minimize/restore; with caption=False also
    hide the caption and keep the frame (resize borders, snap, shadow)."""
    if not hwnd or hwnd in _hooks:
        return False
    old = None
    st = {"prev": 0, "size": None, "fixing": False}

    def proc(h, msg, wp, lp):
        if msg == WM_SIZE:   # 0 restored, 1 minimized, 2 maximized
            res = user32.CallWindowProcW(old, h, msg, wp, lp)
            if wp in (0, 2):
                _page_home(h)
            if not caption and wp == 0:
                if st["prev"] == 2:
                    # WinForms still thinks there's a caption and makes the window that much taller
                    # on every restore from maximized: put back the size it had before
                    if st["size"] and not st["fixing"]:
                        st["fixing"] = True
                        user32.PostMessageW(h, WM_APP_FIXSIZE, 0, 0)
                elif not st["fixing"]:
                    r = _RECT()
                    user32.GetWindowRect(h, ctypes.addressof(r))
                    st["size"] = (r.right - r.left, r.bottom - r.top)
            if wp in (0, 2):
                st["prev"] = wp
            return res
        if msg == WM_APP_FIXSIZE:
            st["fixing"] = False
            if st["size"] and not user32.IsZoomed(h) and not user32.IsIconic(h):
                user32.SetWindowPos(h, None, 0, 0, *st["size"], SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE)
            return 0
        # minimized: leave it to Windows (changing the parked rect gives WinForms a negative client size)
        if not caption and msg == WM_NCCALCSIZE and wp and not user32.IsIconic(h):
            r = _RECT.from_address(lp)   # first rect of NCCALCSIZE_PARAMS: the new window rect
            top, left = r.top, r.left
            res = user32.CallWindowProcW(old, h, msg, wp, lp)   # Windows works out the borders...
            # ...then the top goes back where the window starts (no caption). Maximized windows hang
            # their frame off the screen, so the top keeps the same inset the sides got.
            r.top = top + (r.left - left if user32.IsZoomed(h) else 0)
            return res
        return user32.CallWindowProcW(old, h, msg, wp, lp)

    cb = _WNDPROC(proc)
    old = user32.SetWindowLongPtrW(hwnd, GWLP_WNDPROC, ctypes.cast(cb, ctypes.c_void_p))
    if not old:
        return False
    _hooks[hwnd] = (cb, old)
    if not caption:
        user32.SetWindowPos(hwnd, None, 0, 0, 0, 0, SWP_FRAMECHANGED)   # make Windows ask WM_NCCALCSIZE again
    return True


# YouTube's embedded player in a WebView needs an HTTP Referer that names the app (YouTube's Required
# Minimum Functionality: an https URL whose host is the app ID registered with the OS; Popped's is its
# AppUserModelID "Popped"). The page's iframe can't choose its own Referer, so WebView2 sets it.
YT_REFERER = "https://popped/"
YT_EMBEDS = ("https://www.youtube-nocookie.com/embed/*", "https://www.youtube.com/embed/*")
_handlers: list = []   # keeps the .NET event handlers alive


def _youtube_referer(core) -> None:
    from Microsoft.Web.WebView2.Core import CoreWebView2WebResourceContext as Ctx
    from Microsoft.Web.WebView2.Core import CoreWebView2WebResourceRequestSourceKinds as Kinds
    for url in YT_EMBEDS:   # Document requests from any frame, including the cross-site player iframe
        core.AddWebResourceRequestedFilter(url, Ctx.Document, Kinds.Document)

    prefixes = tuple(u.rstrip("*") for u in YT_EMBEDS)

    def on_request(sender, e):   # other filters (pywebview's own) raise this event too: only the player
        try:
            if str(e.Request.Uri).startswith(prefixes):
                e.Request.Headers.SetHeader("Referer", YT_REFERER)
        except Exception:  # noqa: BLE001
            pass
    core.WebResourceRequested += on_request
    _handlers.append(on_request)


def _hook() -> None:
    """Wrap pywebview's WebView2 setup once: drag regions for the windows that asked for them, and
    YouTube's Referer for every window (main, companion)."""
    try:
        from webview.platforms import edgechromium
    except Exception:  # noqa: BLE001
        return
    E = edgechromium.EdgeChrome
    if getattr(E, "_popped_hook", False):
        return
    orig = E.on_webview_ready

    def on_ready(self, sender, args):
        if args.IsSuccess:
            if self.pywebview_window.uid in _uids:
                try:
                    sender.CoreWebView2.Settings.IsNonClientRegionSupportEnabled = True
                except Exception as e:  # noqa: BLE001  an older WebView2 runtime: the page falls back to its own drag
                    print("winframe: no WebView2 drag regions:", e, file=sys.stderr)
            try:
                _youtube_referer(sender.CoreWebView2)
            except Exception as e:  # noqa: BLE001  an older WebView2 runtime: videos may refuse to play
                print("winframe: no YouTube referer:", e, file=sys.stderr)
        return orig(self, sender, args)
    E.on_webview_ready = on_ready
    E._popped_hook = True


def enable_drag_regions(window) -> None:
    """Turn on WebView2's non-client regions (CSS app-region: drag) for a pywebview window.
    It has to be set before the page loads, so it hooks pywebview's WebView2 setup."""
    _uids.add(window.uid)
    _hook()


def command(hwnd: int, what: str) -> None:
    """Window buttons from the page: min, max (toggles restore), close (same as Alt+F4), and
    resize from the top edge (the one edge the page covers)."""
    if what == "min":
        user32.PostMessageW(hwnd, WM_SYSCOMMAND, SC_MINIMIZE, 0)
    elif what == "max":
        user32.PostMessageW(hwnd, WM_SYSCOMMAND, SC_RESTORE if user32.IsZoomed(hwnd) else SC_MAXIMIZE, 0)
    elif what == "close":
        user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
    elif what in ("top", "topleft", "topright"):
        import threading
        threading.Thread(target=_drag_top, args=(hwnd, what), daemon=True).start()


MIN_SIZE = (1040, 700)   # the main window's minimum, in 96-dpi pixels (same as popped.py's min_size)


def _drag_top(hwnd: int, what: str) -> None:
    """Resize from the top edge, following the mouse until the button comes up. Posting
    WM_NCLBUTTONDOWN / SC_SIZE doesn't work here (checked with real mouse input): the press went to
    WebView2's own process, so this window's thread never sees the button down and Windows drops
    the resize at once. GetAsyncKeyState sees the real button, whoever got the click."""
    import time
    if not hwnd or user32.IsZoomed(hwnd) or user32.IsIconic(hwnd):
        return
    vk = 0x02 if user32.GetSystemMetrics(23) else 0x01   # SM_SWAPBUTTON: the primary button is the right one
    user32.GetAsyncKeyState.restype = ctypes.c_short
    try:
        scale = user32.GetDpiForWindow(wintypes.HWND(hwnd)) / 96 or 1
    except Exception:  # noqa: BLE001 - very old Windows 10
        scale = 1
    min_w, min_h = int(MIN_SIZE[0] * scale), int(MIN_SIZE[1] * scale)
    r = _RECT(); user32.GetWindowRect(hwnd, ctypes.addressof(r))
    l0, t0, r0, b0 = r.left, r.top, r.right, r.bottom
    p0 = wintypes.POINT(); user32.GetCursorPos(ctypes.byref(p0))
    last = None
    deadline = time.time() + 120   # never loop forever
    while user32.GetAsyncKeyState(vk) & 0x8000 and time.time() < deadline:
        p = wintypes.POINT(); user32.GetCursorPos(ctypes.byref(p))
        top = min(t0 + p.y - p0.y, b0 - min_h)
        left, right = l0, r0
        if what == "topleft":
            left = min(l0 + p.x - p0.x, r0 - min_w)
        elif what == "topright":
            right = max(r0 + p.x - p0.x, l0 + min_w)
        box = (left, top, right - left, b0 - top)
        if box != last:
            user32.SetWindowPos(hwnd, None, *box, SWP_NOZORDER | SWP_NOACTIVATE)
            last = box
        time.sleep(0.01)


def is_max(hwnd: int) -> bool:
    return bool(hwnd and user32.IsZoomed(hwnd))
