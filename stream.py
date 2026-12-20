"""Achievement popups for your stream: a page you add to OBS as a browser source.

Its own small server on this PC, only while the setting is on:

  GET /                the page: ui/overlay.html plus ui/stream.js, see-through.
  GET /popups          new popups as server-sent events.
  GET /timer           the run you play as a splits table (ui/timer.html), see-through.
  GET /timer/state     that run as server-sent events, when it changes.

The port never changes, because the address is saved in OBS.
"""

from __future__ import annotations

import json
import queue
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import backend
import notifier

PORT = 47850
RETRY = 10  # Seconds until the next try when the port is taken.
BEAT = 15  # Seconds between signs of life, so a closed OBS is noticed.
MOST = 8  # Open pages. The oldest one goes first.
TICK = 0.4  # Seconds between looks at the run for the timer page.
UI = backend.HERE / "ui"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def send(self, code: int, body: bytes = b"", kind: str = "text/plain"):
        self.send_response(code)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        server: Server = self.server  # pyright: ignore[reportAssignmentType]
        port = server.server_port
        if (self.headers.get("Host") or "").lower() not in (
            f"127.0.0.1:{port}",
            f"localhost:{port}",
        ):
            return self.send(403)  # Against DNS rebinding.
        path = urlparse(self.path).path
        if path == "/":
            page = (UI / "overlay.html").read_text("utf-8")
            page = page.replace("</body>", '<script src="stream.js"></script></body>')
            return self.send(200, page.encode(), "text/html")
        if path == "/stream.js":
            return self.send(200, (UI / "stream.js").read_bytes(), "text/javascript")
        if path == "/sample-icon.svg":
            return self.send(200, (UI / "sample-icon.svg").read_bytes(), "image/svg+xml")
        if path == "/popups":
            return self.popups(server.stream)
        if path == "/timer":
            return self.send(200, (UI / "timer.html").read_bytes(), "text/html")
        if path == "/splits.js":
            return self.send(200, (UI / "core" / "splits.js").read_bytes(), "text/javascript")
        if path == "/timer/state":
            return self.timer(server.stream)
        self.send(404)

    def popups(self, stream: Stream):
        """Stays open and sends every new popup. No CORS header: other websites can't read it."""
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        line = stream.join()
        try:
            self.event("hello", backend.VERSION)  # A newer Popped makes the page reload.
            while True:
                try:
                    popup = line.get(timeout=BEAT)
                except queue.Empty:
                    self.wfile.write(b": still here\n\n")
                    continue
                if popup is None:
                    return
                self.event("popup", popup)
        except OSError:
            pass  # OBS closed the page.
        finally:
            stream.leave(line)

    def timer(self, stream: Stream):
        """Sends the run on your stream whenever it changes. The page ticks the clock itself."""
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        line = stream.join()
        last, quiet = "", 0.0
        try:
            self.event("hello", backend.VERSION)
            while True:
                try:
                    if line.get(timeout=TICK) is None:
                        return
                except queue.Empty:
                    pass
                run = stream.b.stream_run()
                same = json.dumps({k: v for k, v in run.items() if k != "now"} if run else None)
                if same != last:
                    last, quiet = same, 0.0
                    self.event("run", run)
                else:
                    quiet += TICK
                    if quiet >= BEAT:
                        quiet = 0.0
                        self.wfile.write(b": still here\n\n")
        except OSError:
            pass
        finally:
            stream.leave(line)

    def event(self, name: str, data):
        self.wfile.write(f"event: {name}\ndata: {json.dumps(data)}\n\n".encode())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # A second copy gets an error instead of the same port.

    def __init__(self, stream: Stream):
        self.stream = stream
        super().__init__(("127.0.0.1", PORT), Handler)

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], OSError):  # Not when OBS just closed the page.
            super().handle_error(request, client_address)


class Stream:
    def __init__(self, b: backend.Backend):
        self.b = b
        self.server: Server | None = None
        self.taken = False  # Another program uses the port.
        self.lines: list[queue.Queue] = []  # One per open page.
        self.lock = threading.Lock()
        self.changed = threading.Event()

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name="stream").start()

    def loop(self):
        """Opens or closes the server when the setting changes."""
        while True:
            self.changed.clear()
            self.update()
            self.changed.wait(RETRY if self.taken else None)

    def update(self):
        on = self.b.settings["stream"]["enabled"]
        if on and not self.server:
            try:
                self.server = Server(self)
            except OSError:
                self.taken = True
                return
            threading.Thread(target=self.server.serve_forever, daemon=True).start()
        elif not on and self.server:
            server, self.server = self.server, None
            server.shutdown()
            server.server_close()
            with self.lock:
                for line in self.lines:
                    line.put(None)
        self.taken = False

    def join(self) -> queue.Queue:
        line: queue.Queue = queue.Queue()
        with self.lock:
            self.lines.append(line)
            if len(self.lines) > MOST:
                self.lines.pop(0).put(None)
        return line

    def leave(self, line: queue.Queue):
        with self.lock:
            if line in self.lines:
                self.lines.remove(line)

    def show(self, payload: dict):
        """Sends a popup to the open pages, with the stream's own place, size and sound."""
        chosen = self.b.settings["stream"]
        if not chosen["enabled"] or not self.lines:
            return
        popup = {**payload, "scale": chosen["scale"]}
        if chosen["position"] != "default":
            popup["position"] = chosen["position"]
        if chosen["sound"]:
            popup = notifier.inline_sound(popup)
        else:
            popup.update(volume=0, sound="")
        with self.lock:
            for line in self.lines:
                line.put(popup)  # A timer page ignores these: it only looks for None.

    def status(self) -> dict:
        return {
            "url": f"http://127.0.0.1:{PORT}/",
            "timer_url": f"http://127.0.0.1:{PORT}/timer",
            "on": bool(self.server),
            "taken": self.taken,
            "pages": len(self.lines),
        }


class StreamApi:
    """What the UI calls: the popups on your stream."""

    _b: backend.Backend

    def stream_status(self):
        stream = self._b.stream
        if stream and self._b.settings["stream"]["enabled"] and not stream.server:
            time.sleep(0.2)  # Just switched on.
        return stream.status() if stream else None

    def stream_test(self):
        """A test popup on the stream only."""
        stream, n = self._b.stream, self._b.notifier
        if not stream or not n or not stream.lines:
            return False
        n.preview(show=stream.show)
        return True
