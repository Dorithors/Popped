#!/usr/bin/env python3
"""
Popped: find the Steam games you can 100% fastest, with console-style unlock popups.

    python popped.py              open the app window (needs pywebview)
    python popped.py --browser    open in your web browser instead (no pywebview needed)
    python popped.py --notifier   run only the achievement popups in the background
    python popped.py --demo       try it with fake data (nothing is fetched)
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import queue
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
if "--demo" in sys.argv:  # keep demo data away from your real data
    _base = Path(os.environ.get("APPDATA") or Path.home()) / "Popped" if (HERE / "installed.txt").exists() else HERE
    os.environ.setdefault("POPPED_DATA", str(_base / "data-demo"))

import backend  # noqa: E402
from notifier import Notifier, OVERLAY_W, OVERLAY_H, running_appid  # noqa: E402

try:
    import win32util as win32  # Windows-only helpers
except Exception:
    win32 = None

UI = HERE / "ui"
OVERLAY_TITLE = "Popped notifications"


def parse_args():
    ap = argparse.ArgumentParser(description="Popped: Steam 100% companion")
    ap.add_argument("--browser", action="store_true", help="use your web browser instead of an app window")
    ap.add_argument("--notifier", action="store_true", help="run only the achievement popups")
    ap.add_argument("--tray", action="store_true", help="start hidden in the notification area (used by Start with Windows)")
    ap.add_argument("--demo", action="store_true", help="use fake demo data")
    ap.add_argument("--port", type=int, default=0, help="port for --browser mode (default: random)")
    ap.add_argument("--no-open", action="store_true", help="--browser mode: don't open a browser tab")
    return ap.parse_args()


# --------------------------------------------------------------------------- #
# Overlay window (pywebview)
# --------------------------------------------------------------------------- #
class Overlay:
    """A frameless, transparent, always-on-top window that shows popups, then hides itself."""

    def __init__(self, webview_mod, b: backend.Backend):
        self.webview = webview_mod
        self.b = b
        self.win = None
        self.ready = threading.Event()
        self.q: "queue.Queue[dict]" = queue.Queue()
        self.busy = False

    # Colour that becomes see-through on Windows (a WinForms TransparencyKey). Near-black, so the
    # anti-aliased edges of popups blend into a dark fringe instead of a coloured one.
    KEY = "#010101"

    def create(self):
        # Not transparent=True: on Windows pywebview implements that by calling Show() + Activate()
        # when the page starts loading, which un-hides the overlay at startup and steals focus.
        # The window is made see-through in _make_transparent() instead.
        trans = not sys.platform.startswith("win")
        self.win = self.webview.create_window(
            OVERLAY_TITLE, str(UI / "overlay.html"), js_api=OverlayApi(self),
            width=OVERLAY_W, height=OVERLAY_H, frameless=True, transparent=trans, on_top=True,
            focus=False, hidden=True, easy_drag=False, background_color=self.KEY if not trans else "#000000")
        self.win.events.loaded += self._on_loaded

    def _on_loaded(self):
        self._make_transparent()
        self.ready.set()

    def _make_transparent(self):
        """Windows/WinForms: clear WebView2's background and colour-key the form's background away.
        Semi-transparent pixels can't show the desktop through (WebView2 isn't layered-aware), so they
        blend with near-black instead; fully transparent areas are truly see-through and click-through."""
        if not sys.platform.startswith("win"):
            return
        try:
            from System.Drawing import Color, ColorTranslator  # pythonnet (WinForms backend only)

            def apply(form):
                key = ColorTranslator.FromHtml(self.KEY)
                if form.BackColor != key:
                    form.BackColor = key
                if form.TransparencyKey != key:
                    form.TransparencyKey = key
                wv = form.browser.webview
                if wv.DefaultBackgroundColor != Color.Transparent:
                    wv.DefaultBackgroundColor = Color.Transparent
                if win32:
                    win32.dwm_plain(form.Handle.ToInt64())

            self._on_gui(apply)
        except Exception as e:  # noqa: BLE001 - popups still work, just with a dark box behind them
            print("overlay transparency unavailable:", e, file=sys.stderr)

    def show(self, payload: dict):
        self.q.put(payload)
        threading.Thread(target=self._pump, daemon=True).start()

    def _pump(self):
        if self.busy:
            return
        self.ready.wait(10)
        self.busy = True
        try:
            while not self.q.empty():
                p = _inline_sound(self.q.get())
                self._done = threading.Event()
                # Set the see-through colour again every time: something reset it during a long run once,
                # and popups got a grey box around them (issue #4). Cheap, and harmless when nothing changed.
                self._make_transparent()
                # Show (empty = fully see-through) first, then start the popup: if the page starts
                # animating while WebView2 isn't rendering yet, the first popup never paints.
                self._show_at(p)
                self.win.evaluate_js(f"window.showNotification({json.dumps(p)})")
                # wait until the page says it's finished (or a safety timeout)
                self._done.wait(float(p.get("duration", 6)) + 4)
            self._hide()
        finally:
            self.busy = False

    # -- placement -------------------------------------------------------
    def _rect(self, p):
        """Return (x, y, w, h) in screen pixels for this popup."""
        scale = float(p.get("scale", 1))
        mon = int(self.b.settings["notify"].get("monitor", 0))
        area, dpi = None, 96
        if win32:
            area, dpi = win32.monitor_work_area(mon)
        if not area:
            try:
                screens = self.webview.screens
                scr = screens[min(mon, len(screens) - 1)]
                area = (getattr(scr, "x", 0), getattr(scr, "y", 0), scr.width, scr.height)
            except Exception:
                area = (0, 0, 1920, 1080)
        f = dpi / 96
        sx, sy, sw, sh = area
        w, h = int(OVERLAY_W * scale * f), int(OVERLAY_H * scale * f)
        m = int(12 * f)
        vert, horiz = p["position"].split("-")
        x = {"left": sx + m, "center": sx + (sw - w) // 2, "right": sx + sw - w - m}[horiz]
        y = sy + m if vert == "top" else sy + sh - h - max(m, int(sh * 0.06))  # sit a bit above the bottom edge
        return x, y, w, h

    def _show_at(self, p):
        x, y, w, h = self._rect(p)
        hwnd = win32.find_window(OVERLAY_TITLE) if win32 else None
        if hwnd:
            win32.show_no_activate(hwnd, x, y, w, h)   # never steals focus from your game
            self._set_rendering(True)
        else:
            self.win.resize(w, h)
            self.win.move(x, y)
            self.win.show()

    def _hide(self):
        hwnd = win32.find_window(OVERLAY_TITLE) if win32 else None
        if hwnd:
            win32.hide(hwnd)
            self._set_rendering(False)
        else:
            self.win.hide()

    def _set_rendering(self, on: bool):
        """WebView2 only paints while its controller is visible, and it follows the WinForms Visible
        flag, which a Win32 show doesn't touch. Setting Visible through WinForms would activate the
        window (steal focus from the game), so flip the controller directly instead."""
        def apply(form):
            from System.Reflection import BindingFlags
            ctrl = form.browser.webview
            fld = ctrl.GetType().GetField("_coreWebView2Controller", BindingFlags.NonPublic | BindingFlags.Instance)
            c = fld.GetValue(ctrl) if fld else None
            if c is not None:
                c.IsVisible = on
        try:
            self._on_gui(apply)
        except Exception as e:  # noqa: BLE001
            print("overlay: couldn't toggle WebView2 rendering:", e, file=sys.stderr)

    def _on_gui(self, fn) -> bool:
        """Run fn(form) on the WinForms GUI thread. False if that backend isn't in use."""
        try:
            from webview.platforms.winforms import BrowserView
            from System import Action  # pythonnet
        except Exception:
            return False
        form = BrowserView.instances.get(self.win.uid)
        if form is None:
            return False
        form.Invoke(Action(lambda: fn(form)))
        return True


def _inline_sound(p: dict) -> dict:
    """pywebview serves only ui/, so a custom sound in data/sounds can't be loaded by path.
    Hand it to the page as a data: URL instead (overlay.html plays it as-is)."""
    rel = p.get("sound")
    if not rel or rel.startswith("data:"):
        return p
    import base64
    f = (backend.DATA.parent / rel).resolve()
    try:
        mime = mimetypes.guess_type(f.name)[0] or "audio/mpeg"
        return {**p, "sound": f"data:{mime};base64,{base64.b64encode(f.read_bytes()).decode()}"}
    except OSError:
        return {**p, "sound": ""}


class OverlayApi:
    def __init__(self, ov: Overlay):
        self._ov = ov

    def done(self):
        ev = getattr(self._ov, "_done", None)
        if ev:
            ev.set()
        return True


def warm_feeds(b: backend.Backend, delay: float = 2.0):
    """Shortly after startup, quietly fetch Home's feeds and the store front, so they open instantly
    (expired copies are shown at once and rebuilt in the background; see feeds.cached)."""
    def run():
        time.sleep(delay)
        api = backend.Api(b)
        for name in ("home_feed", "releases", "store_front"):
            try:
                getattr(api, name)()
            except Exception:  # noqa: BLE001  just a warm-up
                pass
    threading.Thread(target=run, daemon=True).start()


def start_art(b: backend.Backend):
    """Local art cache (data/art, served on 127.0.0.1) plus a background download of the library's art."""
    import artcache
    b.art_port = artcache.serve(b)
    b.after_refresh = lambda: artcache.prefetch(b)
    if b.lib.get("games") and not (b.settings.get("auto_refresh") and b.settings.get("key")):
        artcache.prefetch(b)   # no refresh coming: fill in anything missing now


UI_PORT = 42001   # pywebview's own default; the page's localStorage is tied to it, so keep it when it's free


def ui_port() -> int:
    """The port for pywebview's file server. pywebview always uses 42001 and doesn't notice when that's
    taken: its server dies quietly and the windows load whatever already answers there (another
    Popped, e.g. a copy from source next to the installed one, or any other pywebview app). So check
    first, and move to the next free port only when 42001 is busy. A bind test is instant."""
    import socket
    for port in range(UI_PORT, UI_PORT + 50):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            s.bind(("127.0.0.1", port))
            return port
        except OSError:
            continue
        finally:
            s.close()
    return 0   # let pywebview pick a random one


def fresh_ui_cache():
    """The window keeps an HTTP cache in data/webview. After Popped's UI files change (an update),
    clear it, so the window can't keep running old scripts it still thinks are fresh."""
    import shutil
    files = [p for p in UI.rglob("*") if p.is_file()]
    stamp = str(max((p.stat().st_mtime_ns for p in files), default=0)) + f":{len(files)}"
    marker = backend.DATA / "webview" / ".ui-stamp"
    try:
        if marker.exists() and marker.read_text() == stamp:
            return
        for sub in ("Cache", "Code Cache"):
            shutil.rmtree(backend.DATA / "webview" / "EBWebView" / "Default" / sub, ignore_errors=True)
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(stamp)
    except OSError:
        pass


def already_running() -> bool:
    """Popped is already open (maybe hidden in the tray): ask it to show its window, then stop.
    Only the port the running copy wrote to data/instance.json is tried: on Windows, every knock on a
    closed local port takes over a second to fail, so trying a range of ports made startup ~13 s slower."""
    import socket
    import urllib.request
    import artcache
    info = backend.load_json(backend.DATA / "instance.json", {})
    port = info.get("port")
    if not port or info.get("id") != artcache.instance_id():
        return False
    try:   # quick check that something listens there before asking it anything
        with socket.create_connection(("127.0.0.1", int(port)), timeout=0.3):
            pass
    except OSError:
        return False
    try:
        r = urllib.request.urlopen(f"http://127.0.0.1:{port}/show?data={artcache.instance_id()}", timeout=2)
        return r.status == 204 and r.headers.get("X-Popped") == "1"
    except Exception:  # noqa: BLE001
        return False


def run_window(b: backend.Backend, notifier_only: bool, start_hidden: bool = False):
    try:
        import webview
    except ImportError:
        print("pywebview isn't installed — opening in your browser instead.\n"
              "(Install it with:  pip install pywebview)")
        return run_browser(b, port=0, open_tab=True)

    # Let the popup window play sounds without a click first (WebView2 / Chromium autoplay rule)
    import os
    os.environ.setdefault("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--autoplay-policy=no-user-gesture-required")
    fresh_ui_cache()
    import appicon
    icon_file = appicon.current(backend.DATA)[0]   # yours (Settings › Look & window) or Popped's own
    overlay = Overlay(webview, b)
    overlay.create()
    n = Notifier(b, overlay.show)
    b.notifier = n
    n.start()
    if not notifier_only:
        api = backend.Api(b)
        import tray as traymod
        traymod.register_app_id(icon_file)
        main = webview.create_window("Popped", str(UI / "index.html"), js_api=api, hidden=start_hidden,
                                     width=1440, height=920, min_size=(1040, 700), background_color="#0c0f14")
        b.window = main
        # no Windows title bar: the look draws its own (Settings › Look can bring Windows' back).
        # The window hook also fixes pywebview's black page after minimize/restore, so it's always on.
        if win32:
            try:
                import winframe
                winframe._hook()   # YouTube's Referer for embedded videos, in every window
                custom = not b.settings.get("native_titlebar")
                if custom:
                    winframe.enable_drag_regions(main)
                frame = {"hwnd": 0}

                def frame_hwnd():
                    if not frame["hwnd"]:
                        try:
                            frame["hwnd"] = int(main.native.Handle.ToInt64())
                        except Exception:  # noqa: BLE001
                            frame["hwnd"] = 0
                    return frame["hwnd"]

                def win_cmd(what):
                    h = frame_hwnd()
                    if what != "state":
                        winframe.command(h, what)
                    return winframe.is_max(h)
                main.events.before_show += lambda: winframe.install(frame_hwnd(), caption=not custom)
                if custom:
                    b.ui_hooks["win"] = win_cmd
            except Exception as e:  # noqa: BLE001
                print("window hook unavailable:", e, file=sys.stderr)
        start_art(b)
        warm_feeds(b)
        b.auto_after_play = True
        state = {"quitting": False}

        def show_main(route: str = ""):
            try:
                main.show()
                main.restore()
                import ctypes
                h = ctypes.windll.user32.FindWindowW(None, "Popped")
                if h:
                    ctypes.windll.user32.SetForegroundWindow(h)
                if route:
                    main.evaluate_js(f"location.hash = {json.dumps(route)}")
            except Exception:  # noqa: BLE001
                pass

        def hide_main():
            try:
                main.hide()
            except Exception:  # noqa: BLE001
                pass

        def quit_all():
            state["quitting"] = True
            try:   # automatic updates: a downloaded update installs now that Popped quits
                b.updater and b.updater.on_quit()
            except Exception as e:  # noqa: BLE001
                print("update on quit:", e, file=sys.stderr)
            try:
                tr.stop()
            except Exception:  # noqa: BLE001
                pass
            for w in list(webview.windows):
                try:
                    w.destroy()
                except Exception:  # noqa: BLE001
                    pass

        tr = traymod.Tray("Popped", icon_file, on_open=show_main,
                          on_refresh=lambda: b.start_refresh(), on_quit=quit_all,
                          on_click=lambda route: show_main(route or "")).start()
        import alerts as alertsmod
        al = alertsmod.Alerts(b, lambda title, text, route: tr.notify(title, text, route)).start()
        b.ui_hooks.update(show=show_main, hide=hide_main, quit=quit_all, alerts=al)
        # in-game companion (Map / Checklist / Guides / Notes): second-monitor window or overlay, global hotkey
        import companion_win
        comp = companion_win.Companion(webview, api, b, UI)
        comp.start_hotkey()

        def companion_auto(appid):
            def later():
                # Steam reports the game before its window is up: wait, so the companion goes to the
                # monitor the game is NOT on
                time.sleep(8)
                if running_appid() != appid:
                    return   # closed again already
                if not comp.auto_open(appid):   # one monitor: don't cover the game, say how to open it
                    key = (b.settings.get("companion") or {}).get("hotkey") or "Ctrl+Shift+Tab"
                    g = b._games_by_id.get(appid) or {}
                    tr.notify("Companion ready", f"{g.get('name', 'Your game')}: press {key} for your map, checklist and guides.", "")
            threading.Thread(target=later, daemon=True).start()
        b.ui_hooks.update(companion=comp.act, companion_auto=companion_auto)
        ra = running_appid()
        if ra:   # Popped started while a game runs: the notifier saw it before any of this was ready
            b.begin_session(ra, from_steam=True)
            b.game_started(ra)
        main_data = backend.DATA.resolve() == backend.DEFAULT_DATA.resolve()
        def icon_changed():
            """You picked your own app icon (or went back to Popped's): show it everywhere right away."""
            ico = appicon.current(backend.DATA)[0]
            for fn in (lambda: tr.set_icon(ico), lambda: traymod.register_app_id(ico),
                       lambda: appicon.set_window_icons(ico),
                       lambda: main_data and appicon.ensure_launcher(ico, force=True),   # Popped.exe's own icon
                       lambda: main_data and appicon.make_shortcuts(HERE / "popped.py", ico, only_existing=True)):
                try:
                    fn()
                except Exception as e:  # noqa: BLE001
                    print("icon update:", e, file=sys.stderr)
        b.ui_hooks["icon_changed"] = icon_changed
        # Popped.exe (double-click launcher, built here with Windows' own C# compiler) and the desktop and
        # Start menu shortcuts to it, made once for the main account (Settings can make them again).
        # shortcuts_made 2 = they point at Popped.exe; older ones (pythonw) are updated once.
        def launcher_and_shortcuts():
            err = appicon.ensure_launcher(appicon.current(backend.ROOT)[0])
            if err:
                print("Popped.exe:", err, file=sys.stderr)
            if not main_data or backend.INSTALLED or b.settings.get("shortcuts_made") == 2:   # not demo/test; the installer makes its own
                return
            made = appicon.make_shortcuts(HERE / "popped.py", icon_file, only_existing=bool(b.settings.get("shortcuts_made")))
            if any(made.values()) or b.settings.get("shortcuts_made"):
                b.settings["shortcuts_made"] = 2
                b.save_settings()
        threading.Thread(target=launcher_and_shortcuts, daemon=True).start()
        # Discord status while you play (Settings › Discord; needs your own Discord application ID)
        import discord_rpc
        b.ui_hooks["discord"] = discord_rpc.Discord(b).start()

        def on_closing():
            # closing the window: keep running in the tray, quit, or ask once (Settings › Look & window)
            if state["quitting"]:
                return True
            act = b.settings.get("close_action", "ask")
            if act == "quit":
                state["quitting"] = True
                threading.Thread(target=quit_all, daemon=True).start()
                return True
            if act == "tray":
                threading.Thread(target=hide_main, daemon=True).start()
                return False
            threading.Thread(target=lambda: main.evaluate_js("window.Popped && Popped.askClose && Popped.askClose()"), daemon=True).start()
            return False
        main.events.closing += on_closing
        main.events.closed += lambda: (state["quitting"] or quit_all())
        if b.settings.get("auto_refresh") and b.settings.get("key") and b.settings.get("user"):
            b.start_refresh()
    webview.start(private_mode=False, storage_path=str(backend.DATA / "webview"), icon=str(icon_file),
                  http_port=ui_port() or None)


# --------------------------------------------------------------------------- #
# Browser fallback: tiny local HTTP server (127.0.0.1 only)
# --------------------------------------------------------------------------- #
def run_browser(b: backend.Backend, port: int = 0, open_tab: bool = True):
    api = backend.Api(b)
    pending: list[dict] = []
    n = Notifier(b, lambda p: pending.append(p))
    b.notifier = n
    n.start()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, body: bytes, ctype="application/json"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _local(self) -> bool:
            """Only requests addressed to this server by its own name: a web page that points its own
            domain at 127.0.0.1 (DNS rebinding) sends its domain as Host and is refused."""
            port = self.server.server_address[1]
            return (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{port}", f"localhost:{port}")

        def do_GET(self):
            if not self._local():
                return self._send(403, b"forbidden", "text/plain")
            path = self.path.split("?")[0]
            if path in ("/", "", "/ui", "/ui/"):
                self.send_response(302)
                self.send_header("Location", "/ui/index.html")
                self.end_headers()
                return
            target = (HERE / path.lstrip("/")).resolve()
            allowed = (UI.resolve(), (backend.DATA / "sounds").resolve())
            if not any(target.is_relative_to(a) for a in allowed) or not target.is_file():   # not a "ui-old" sibling
                return self._send(404, b"not found", "text/plain")
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            self._send(200, target.read_bytes(), ctype)

        def do_POST(self):
            # Popped's own page sends X-Popped; another website can't add that header without a CORS
            # check this server never passes, so it can't call the API (change settings, launch games...)
            port = self.server.server_address[1]
            origin = self.headers.get("Origin")
            if (not self._local() or self.headers.get("X-Popped") != "1"
                    or (origin and origin.lower() not in (f"http://127.0.0.1:{port}", f"http://localhost:{port}"))):
                return self._send(403, b'{"error":"forbidden"}')
            if not self.path.startswith("/api/"):
                return self._send(404, b"{}")
            name = self.path[5:]
            length = int(self.headers.get("Content-Length") or 0)
            args = json.loads(self.rfile.read(length) or b"[]") if length else []
            if name == "_notifications":
                out = pending[:]
                pending.clear()
                return self._send(200, json.dumps(out).encode())
            fn = getattr(api, name, None)
            if name.startswith("_") or not callable(fn):
                return self._send(404, b'{"error":"unknown"}')
            try:
                res = fn(*args)
                self._send(200, json.dumps(res, default=str).encode())
            except Exception as e:
                import traceback
                traceback.print_exc()   # browser mode: show API errors in the console instead of hiding them
                backend.log_error(f"api.{name}", traceback.format_exc())
                self._send(500, json.dumps({"error": f"{type(e).__name__}: {e}"}).encode())

    start_art(b)
    b.auto_after_play = True
    class Server(ThreadingHTTPServer):
        request_queue_size = 256   # many parallel requests per page (default backlog: 5)

        def handle_error(self, request, client_address):
            # the page dropped a request it no longer needs (you left the page): not worth a traceback
            if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
                return
            super().handle_error(request, client_address)
    srv = Server(("127.0.0.1", port), Handler)
    url = f"http://127.0.0.1:{srv.server_address[1]}/ui/index.html"
    print(f"Popped is running at {url}  (Ctrl+C to stop)")
    if b.settings.get("auto_refresh") and b.settings.get("key") and b.settings.get("user"):
        b.start_refresh()
    if open_tab:
        webbrowser.open(url)
    # updates and restores quit Popped so the installer can run (updater.Updater._quit_soon)
    b.ui_hooks.setdefault("quit", lambda: (b.updater and b.updater.on_quit(), os._exit(0)))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


_MUTEX = None


def log_errors():
    """Errors while Popped runs go to <data>/error.log too (Help > Report a problem includes them):
    failed calls from the page (pywebview logs them), and uncaught errors in background threads."""
    import logging
    import traceback

    class ToLog(logging.Handler):
        def emit(self, rec):
            try:
                backend.log_error(f"{rec.name}", self.format(rec))
            except Exception:  # noqa: BLE001
                pass
    h = ToLog(logging.ERROR)
    logging.getLogger("pywebview").addHandler(h)

    def thread_hook(a):
        if a.exc_type is not SystemExit:
            backend.log_error(f"thread {getattr(a.thread, 'name', '?')}",
                              "".join(traceback.format_exception(a.exc_type, a.exc_value, a.exc_traceback)))
        threading.__excepthook__(a)
    threading.excepthook = thread_hook


def main():
    global _MUTEX
    args = parse_args()
    if sys.platform.startswith("win"):   # lets the installer see that Popped is running (Inno AppMutex)
        import ctypes
        _MUTEX = ctypes.windll.kernel32.CreateMutexW(None, False, "PoppedApp")
    if args.demo:
        import demo
        demo.install()
    if not args.demo:
        backend.migrate_startup()
        if not args.browser and not args.notifier and already_running():
            return   # the running copy brought its window forward
    b = backend.Backend()
    log_errors()
    b.browser_mode = bool(args.browser)
    import updater
    b.updater = updater.Updater(b)
    if not args.demo and not args.browser and b.updater.on_start():
        os._exit(0)   # an automatic update downloaded earlier is being installed; it restarts Popped
    if args.demo:
        import demo
        demo.prepare(b)
    else:
        b.updater.start()   # checks GitHub at start, then daily (installed copies only)
    if args.browser:
        run_browser(b, args.port, open_tab=not args.no_open)
    else:
        run_window(b, notifier_only=args.notifier, start_hidden=args.tray)


def report_crash(exc: BaseException):
    """pythonw has no console, so write the error to a file and show a message box."""
    import traceback
    log = backend.DATA / "error.log"
    try:
        backend.log_error("crash (Popped closed)", traceback.format_exc())
    except Exception:
        pass
    msg = f"Popped hit an error and had to close:\n\n{exc}\n\nDetails were saved to:\n{log}"
    if sys.platform.startswith("win"):
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, msg, "Popped", 0x10)
    else:
        print(msg, file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001
        report_crash(e)
        raise SystemExit(1)
