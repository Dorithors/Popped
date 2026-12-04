"""Local art cache: game art and achievement icons are downloaded once into data/art and then served
from a tiny HTTP server on 127.0.0.1, so covers and icons show instantly (and offline).

  GET /art/<appid>/<kind>   kind = cover | hero | logo | header | icon. The server walks the same
                            URL chain the UI used to walk (Steam's exact asset paths, the usual CDN
                            paths, then SteamGridDB) and caches the first hit. A game without that
                            art gets a ".none" marker so it isn't asked again for a while; the UI then
                            shows its own fallback (a cover built from the header, the name as text...).
  GET /img?u=<url>          any other Steam / SteamGridDB image (achievement icons, avatars), cached
                            by URL. Only those hosts are fetched.

After each refresh, prefetch() quietly downloads icons, covers, headers and logos for the whole
library (most recently played first), plus headers, heroes and logos for games you've started.
Anything else is cached the first time it's shown.
"""
from __future__ import annotations

import hashlib
import os
import sys
import mimetypes
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import requests

import backend

ART = backend.ROOT / "art"   # shared by every account (data/accounts/<steamid>/ use the main folder's cache)
KINDS = ("cover", "hero", "logo", "header", "icon")
MISS_DAYS = 14          # retry art that didn't exist after this long
ALLOWED_HOSTS = ("steamstatic.com", "steampowered.com", "steamgriddb.com", "steamusercontent.com", "akamaihd.net")
CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/"
AKA = "https://cdn.akamai.steamstatic.com/steam/apps/"
EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}

_http = requests.Session()   # own pool, sized for many images at once (prefetch + page views)
_http.headers["User-Agent"] = backend.session.headers["User-Agent"]
_http.mount("https://", requests.adapters.HTTPAdapter(pool_connections=8, pool_maxsize=32))
CACHE_V = 2   # bump to drop the ".none" markers (v1 also wrote them for temporary failures)

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()
state = {"port": 0, "running": False, "done": 0, "total": 0}


def _lock(key: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


def _allowed(url: str) -> bool:
    try:
        u = urlparse(url)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    return u.scheme == "https" and any(host == h or host.endswith("." + h) for h in ALLOWED_HOSTS)


def chain(b: "backend.Backend", appid: int, kind: str) -> list[str]:
    """Candidate URLs for one game's art, best first (mirrors what the UI used to try)."""
    st = b.store.get(str(appid)) or {}
    a, sg = st.get("assets") or {}, st.get("sgdb") or {}
    g = b._games_by_id.get(appid) or {}
    urls = {
        "cover": [a.get("cover"), f"{CDN}{appid}/library_600x900_2x.jpg", f"{CDN}{appid}/library_600x900.jpg",
                  f"{AKA}{appid}/library_600x900.jpg", sg.get("cover")],
        "hero": [a.get("hero"), f"{CDN}{appid}/library_hero.jpg", f"{AKA}{appid}/library_hero.jpg", sg.get("hero")],
        "logo": [f"{CDN}{appid}/logo.png", f"{AKA}{appid}/logo.png", sg.get("logo")],
        "header": [a.get("header"), st.get("header"), f"{CDN}{appid}/header.jpg", f"{AKA}{appid}/header.jpg"],
        "icon": [g.get("icon"), a.get("icon"), sg.get("icon")],
    }[kind]
    return [u for u in dict.fromkeys(urls) if u and _allowed(u)]


class Transient(Exception):
    """Network error, timeout, rate limit or server error: try again later, don't mark as missing."""


def _download(url: str, tries: int = 3) -> tuple[bytes, str] | None:
    """The image, None if it doesn't exist (404 and the like), or Transient if it might later.
    Busy moments (a page asking for dozens of new images at once) get a couple of quick retries."""
    for attempt in range(tries):
        try:
            r = _http.get(url, timeout=15)
        except Exception as e:  # noqa: BLE001
            err = f"{type(e).__name__}: {e}"
        else:
            if r.status_code != 429 and r.status_code < 500:
                break
            err = f"HTTP {r.status_code}"
        if os.environ.get("POPPED_ART_DEBUG"):
            print("art transient", attempt, err, url[:100], flush=True)
        if attempt == tries - 1:
            raise Transient(err)
        time.sleep(0.4 * (attempt + 1))
    ctype = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    if r.status_code != 200 or not ctype.startswith("image/") or len(r.content) < 64:
        return None
    return r.content, ctype


def _find(base: Path) -> Path | None:
    for ext in (".jpg", ".png", ".webp", ".gif"):
        p = base.with_suffix(ext)
        if p.exists():
            return p
    return None


def get_art(b, appid: int, kind: str) -> Path | None:
    """Path of the cached image, downloading it first if needed. None if the game has no such art."""
    base = ART / str(appid) / kind
    with _lock(f"{appid}/{kind}"):
        hit = _find(base)
        if hit:
            return hit
        miss = base.with_suffix(".none")
        if miss.exists() and time.time() - miss.stat().st_mtime < MISS_DAYS * 86400:
            return None
        transient = False
        for url in chain(b, appid, kind):
            try:
                got = _download(url)
            except Transient:
                transient = True
                continue
            if got:
                data, ctype = got
                base.parent.mkdir(parents=True, exist_ok=True)
                out = base.with_suffix(EXT.get(ctype, ".jpg"))
                out.write_bytes(data)
                miss.unlink(missing_ok=True)
                return out
        if not transient:   # every URL answered "not found": remember, so it isn't asked again soon
            base.parent.mkdir(parents=True, exist_ok=True)
            miss.write_bytes(b"")
        return None


def get_url(url: str) -> Path | None:
    url = backend.icon_url(url)
    if not _allowed(url):
        return None
    h = hashlib.sha1(url.encode()).hexdigest()
    base = ART / "_url" / h[:2] / h
    with _lock(h):
        hit = _find(base)
        if hit:
            return hit
        miss = base.with_suffix(".none")
        if miss.exists() and time.time() - miss.stat().st_mtime < MISS_DAYS * 86400:
            return None
        try:
            got = _download(url)
        except Transient:
            return None
        base.parent.mkdir(parents=True, exist_ok=True)
        if not got:
            miss.write_bytes(b"")
            return None
        out = base.with_suffix(EXT.get(got[1], ".jpg"))
        out.write_bytes(got[0])
        return out


def forget(appids: list[int] | None = None):
    """Drop cached art (all games, or some), e.g. after 'Update art now'."""
    import shutil
    targets = [ART / str(a) for a in appids] if appids is not None else [p for p in ART.glob("*") if p.name != "_url"]
    for p in targets:
        shutil.rmtree(p, ignore_errors=True)


def prefetch(b, workers: int = 6):
    """Download art for the whole library in the background (skips what's already cached)."""
    if state["running"]:
        return
    state["running"] = True

    def run():
        try:
            games = sorted(b.lib.get("games", []), key=lambda g: -(g.get("last_played") or 0))
            started = [g for g in games if any(a["achieved"] for a in g.get("achievements", []))]
            jobs = [(g["appid"], k) for k in ("icon", "cover") for g in games]       # library list + grid
            jobs += [(g["appid"], k) for k in ("header", "hero", "logo") for g in started]   # game pages, Home tiles
            state.update(done=0, total=len(jobs))

            def one(job):
                try:
                    get_art(b, *job)
                except Exception:  # noqa: BLE001  one bad image never stops the rest
                    pass
                state["done"] += 1
            with ThreadPoolExecutor(max_workers=workers) as pool:
                list(pool.map(one, jobs))
        finally:
            state["running"] = False
    threading.Thread(target=run, daemon=True).start()


def instance_id() -> str:
    """Identifies this data folder, so only a Popped using the same data answers "show yourself"."""
    return hashlib.sha1(str(backend.DATA.resolve()).lower().encode()).hexdigest()[:16]


def serve(b) -> int:
    """Start the art server on a free 127.0.0.1 port and return the port."""
    if state["port"]:
        return state["port"]

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _file(self, p: Path | None, cors: bool = False):
            if not p:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            body = p.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(p.name)[0] or "image/jpeg")
            self.send_header("Content-Length", str(len(body)))
            # already on disk and served in ~3 ms: don't store a second copy in the window's own cache
            self.send_header("Cache-Control", "no-store")
            if cors:   # public Steam art only (share cards draw it on a canvas); never your screenshots or maps
                self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            port = self.server.server_address[1]
            if (self.headers.get("Host") or "").lower() not in (f"127.0.0.1:{port}", f"localhost:{port}"):
                return self._file(None)   # DNS rebinding: a web page using its own domain for 127.0.0.1
            u = urlparse(self.path)
            parts = u.path.strip("/").split("/")
            try:
                if len(parts) == 3 and parts[0] == "art" and parts[1].isdigit() and parts[2] in KINDS:
                    return self._file(get_art(b, int(parts[1]), parts[2]), cors=True)
                if parts == ["show"] and callable(getattr(b, "ui_hooks", {}).get("show"))                         and (parse_qs(u.query).get("data") or [""])[0] == instance_id():
                    # a second copy of Popped (same data folder) was started: bring this one's window forward
                    b.ui_hooks["show"]()
                    self.send_response(204); self.send_header("X-Popped", "1"); self.send_header("Content-Length", "0"); self.end_headers()
                    return
                if parts == ["appicon.png"]:
                    import appicon   # the app icon in use (browser tab, Settings preview); no CORS
                    return self._file(appicon.current(backend.DATA)[1])
                if len(parts) == 2 and parts[0] == "mapimg" and parts[1].isdigit():
                    import maps   # your own map image for the companion's pin map
                    return self._file(maps.image_path(int(parts[1])))
                if parts == ["img"]:
                    return self._file(get_url((parse_qs(u.query).get("u") or [""])[0]), cors=True)
                if len(parts) == 3 and parts[0] == "shot" and parts[1].isdigit():
                    # your own Steam screenshots, only from your screenshot folder (steamlocal.shot_path)
                    import steamlocal
                    sid = (b.lib.get("player") or {}).get("steamid")
                    thumb = (parse_qs(u.query).get("thumb") or [""])[0] == "1"
                    return self._file(steamlocal.shot_path(sid, int(parts[1]), parts[2], thumb))
            except (BrokenPipeError, ConnectionResetError):
                return
            except Exception:  # noqa: BLE001
                pass
            self._file(None)

    class Server(ThreadingHTTPServer):
        # A page asks for dozens of images at once. Python's default backlog of 5 makes Windows
        # refuse the rest, and refused images fell back to blank boxes.
        request_queue_size = 256
        daemon_threads = True
        allow_reuse_address = False   # on Windows, reuse would let a second copy bind a port already in use

        def handle_error(self, request, client_address):
            # the page dropped an image it no longer needs (you left the page): not worth a traceback
            if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
                return
            super().handle_error(request, client_address)

    ART.mkdir(parents=True, exist_ok=True)
    ver = ART / f".v{CACHE_V}"
    if not ver.exists():
        for m in ART.rglob("*.none"):
            m.unlink(missing_ok=True)
        ver.write_bytes(b"")
    # a stable port (when free), so the Home snapshot the window shows at startup keeps working art links
    srv = None
    for port in (*range(47823, 47833), 0):
        try:
            srv = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    state["port"] = srv.server_address[1]
    # tell a second start of Popped where to find this one (popped.already_running reads it)
    try:
        backend.save_json(backend.DATA / "instance.json", {"port": state["port"], "pid": os.getpid(), "id": instance_id()})
    except OSError:
        pass
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return state["port"]
