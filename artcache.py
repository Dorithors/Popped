"""Local art cache: art is downloaded once into data/art and served on localhost.

  GET /art/<appid>/<kind>   kind = cover, hero, logo, header or icon.
  GET /img?u=<url>          any other Steam or SteamGridDB image.

After each refresh prefetch() downloads art for the whole library in the background.
"""

from __future__ import annotations

import hashlib
import mimetypes
import os
import re
import shutil
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from requests.adapters import HTTPAdapter

import appicon
import backend
import controller
import guides
import maps
import ownart
import padlayout
import retro
import steamlocal
import ui_style

ART = backend.ROOT / "art"  # Shared by every account.
KINDS = ("cover", "hero", "logo", "header", "icon")
MISS_DAYS = 14  # Retry missing art after this long.
ALLOWED_HOSTS = (
    "steamstatic.com",
    "steampowered.com",
    "steamgriddb.com",
    "steamusercontent.com",
    # Only Steam's, not every Akamai customer.
    "steamcdn-a.akamaihd.net",
    "steamstore-a.akamaihd.net",
    "steamuserimages-a.akamaihd.net",
    "steamusercontent-a.akamaihd.net",
    "media.retroachievements.org",
)
CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/"
AKA = "https://cdn.akamai.steamstatic.com/steam/apps/"
EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}

http = requests.Session()  # Own pool for many images at once.
http.headers["User-Agent"] = backend.session.headers["User-Agent"]
http.mount("https://", HTTPAdapter(pool_connections=8, pool_maxsize=32))
CACHE_V = 3  # Bump to drop the ".none" markers.

locks: dict[str, threading.Lock] = {}
locks_guard = threading.Lock()
state = {"port": 0, "running": False, "done": 0, "total": 0}


def lock(key: str) -> threading.Lock:
    with locks_guard:
        return locks.setdefault(key, threading.Lock())


def allowed(url: str) -> bool:
    try:
        parts = urlparse(url)
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and any(
        host == h or host.endswith("." + h) for h in ALLOWED_HOSTS
    )


def art_urls(b, appid: int, kind: str) -> list[str]:
    """Art URLs for one game, best first."""
    store = b.store.get(str(appid)) or {}
    a, sg = store.get("assets") or {}, store.get("sgdb") or {}
    game = b._games_by_id.get(appid) or next(
        (g for g in b.lib.get("owned", []) if g.get("appid") == appid), {}
    )  # Games without achievements are only in owned.
    urls = {
        "cover": [
            a.get("cover"),
            f"{CDN}{appid}/library_600x900_2x.jpg",
            f"{CDN}{appid}/library_600x900.jpg",
            f"{AKA}{appid}/library_600x900.jpg",
            sg.get("cover"),
        ],
        "hero": [
            a.get("hero"),
            f"{CDN}{appid}/library_hero.jpg",
            f"{AKA}{appid}/library_hero.jpg",
            sg.get("hero"),
        ],
        "logo": [f"{CDN}{appid}/logo.png", f"{AKA}{appid}/logo.png", sg.get("logo")],
        "header": [
            a.get("header"),
            store.get("header"),
            f"{CDN}{appid}/header.jpg",
            f"{AKA}{appid}/header.jpg",
        ],
        "icon": [
            backend.icon_url(game.get("icon")),
            backend.icon_url(a.get("icon")),
            game.get("icon"),
            sg.get("icon"),
        ],
    }[kind]
    return [url for url in dict.fromkeys(urls) if url and allowed(url)]


class Transient(Exception):
    """A network error, timeout or server error: try again later."""


def get_here(url: str):
    """Follows redirects only to Steam's and SteamGridDB's hosts."""
    for _ in range(4):
        response = http.get(url, timeout=15, allow_redirects=False)
        if not response.is_redirect:
            return response
        url = urljoin(url, response.headers.get("Location", ""))
        if not allowed(url):
            return None
    return None


def download(url: str, tries: int = 3) -> tuple[bytes, str] | None:
    """The image, None if it doesn't exist, or Transient if it might later."""
    response = None
    for attempt in range(tries):
        try:
            response = get_here(url)
        except Exception as e:  # noqa: BLE001
            error = f"{type(e).__name__}: {e}"
        else:
            if response is None or response.status_code != 429 and response.status_code < 500:
                break
            error = f"HTTP {response.status_code}"
        if attempt == tries - 1:
            raise Transient(error)
        time.sleep(0.4 * (attempt + 1))
    if response is None:
        return None
    content_type = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    if (
        response.status_code != 200
        or not content_type.startswith("image/")
        or len(response.content) < 64
    ):
        return None
    return response.content, content_type


def find(base: Path) -> Path | None:
    return next((p for ext in EXT.values() if (p := base.with_suffix(ext)).exists()), None)


def tried(marker: Path) -> set[str]:
    """The addresses a ".none" marker stands for, without their "?t=..." part."""
    return {line.split("?")[0] for line in marker.read_text("utf-8").splitlines()}


def fetch_cached(base: Path, key: str, urls: list[str]) -> Path | None:
    """The cached image at base, else the first of urls that works, saved there.
    When none exists, a ".none" marker skips them for MISS_DAYS, or until there's a new address.
    """
    with lock(key):
        found = find(base)
        if found:
            return found
        miss = base.with_suffix(".none")
        if (
            miss.exists()
            and time.time() - miss.stat().st_mtime < MISS_DAYS * 86400
            and {url.split("?")[0] for url in urls} <= tried(miss)
        ):
            return None
        transient = False
        for url in urls:
            try:
                image = download(url)
            except Transient:
                transient = True
                continue
            if image:
                data, content_type = image
                base.parent.mkdir(parents=True, exist_ok=True)
                out = base.with_suffix(EXT.get(content_type, ".jpg"))
                out.write_bytes(data)
                miss.unlink(missing_ok=True)
                return out
        if not transient:  # Nothing found: remember it.
            base.parent.mkdir(parents=True, exist_ok=True)
            miss.write_text("\n".join(urls), "utf-8")
        return None


def get_art(b, appid: int, kind: str) -> Path | None:
    """Your own picture, else the cached image (downloaded first if needed). None: no such art."""
    own = ownart.find(appid, kind)
    if own:
        return own
    return fetch_cached(ART / str(appid) / kind, f"{appid}/{kind}", art_urls(b, appid, kind))


def get_retro_art(gid: int, kind: str) -> Path | None:
    """Box art and screenshots of a retro game (retro.py)."""
    return next((found for url in retro.art(gid, kind) if (found := get_url(url))), None)


def get_url(url: str) -> Path | None:
    url = backend.icon_url(url)
    if not allowed(url):
        return None
    digest = hashlib.sha1(url.encode()).hexdigest()
    return fetch_cached(ART / "_url" / digest[:2] / digest, digest, [url])


def forget(appids: list[int] | None = None):
    """Removes cached art, for all games or some."""
    if appids is None:
        targets = [p for p in ART.glob("*") if p.name != "_url"]
    else:
        targets = [ART / str(appid) for appid in appids]
    for folder in targets:
        shutil.rmtree(folder, ignore_errors=True)


def prefetch(b, workers: int = 6):
    """Downloads art for the whole library in the background."""
    if state["running"]:
        return
    state["running"] = True

    def run():
        try:
            games = sorted(b.lib.get("games", []), key=lambda g: -(g.get("last_played") or 0))
            started = [g for g in games if any(a["achieved"] for a in g.get("achievements", []))]
            # Library list and grid, then game pages and Home tiles.
            jobs = [(g["appid"], kind) for kind in ("icon", "cover") for g in games]
            jobs += [(g["appid"], kind) for kind in ("header", "hero", "logo") for g in started]
            state.update(done=0, total=len(jobs))

            def one(job):
                try:
                    get_art(b, *job)
                except Exception:  # noqa: BLE001  One bad image never stops the rest.
                    pass
                state["done"] += 1

            with ThreadPoolExecutor(max_workers=workers) as pool:
                list(pool.map(one, jobs))
        finally:
            state["running"] = False

    threading.Thread(target=run, daemon=True).start()


def instance_id() -> str:
    """Identifies this data folder."""
    return hashlib.sha1(str(backend.DATA.resolve()).lower().encode()).hexdigest()[:16]


def serve(b) -> int:
    """Starts the art server on a free port and returns the port."""
    if state["port"]:
        return state["port"]

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def page_origin(self) -> str:
            """Where the page is from, when it's one on this PC."""
            origin = self.headers.get("Origin") or ""
            local = urlparse(origin).hostname in ("127.0.0.1", "localhost")
            return origin if local else ""

        def send_file(self, path: Path | None, cors: bool = False):
            if not path:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            body = path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "image/jpeg")
            self.send_header("Content-Length", str(len(body)))
            # Already on disk, so no second copy in the window's cache.
            self.send_header("Cache-Control", "no-store")
            # Public Steam art for anyone, your own art only for pages on this PC (share cards).
            # Never your screenshots or maps.
            origin = self.page_origin() if ownart.FOLDER in path.parents else "*"
            if cors and origin:
                self.send_header("Access-Control-Allow-Origin", origin)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            port = getattr(self.server, "server_port", 0)
            if (self.headers.get("Host") or "").lower() not in (
                f"127.0.0.1:{port}",
                f"localhost:{port}",
            ):
                return self.send_file(None)  # Against DNS rebinding.
            url = urlparse(self.path)
            parts = url.path.strip("/").split("/")
            query = {key: values[0] for key, values in parse_qs(url.query).items()}
            numbered = len(parts) > 1 and parts[1].isdigit()
            try:
                if len(parts) == 3 and parts[0] == "art" and numbered and parts[2] in KINDS:
                    return self.send_file(get_art(b, int(parts[1]), parts[2]), cors=True)
                if len(parts) == 3 and parts[0] == "art" and re.fullmatch(r"r\d{1,9}", parts[1]):
                    return self.send_file(get_retro_art(int(parts[1][1:]), parts[2]), cors=True)
                if (
                    parts == ["show"]
                    and query.get("data") == instance_id()
                    and "show" in b.ui_hooks
                ):
                    # A second copy of Popped was started: show this one's window.
                    if query.get("leave") == "1" and "leave" in b.ui_hooks:
                        # Popped was started through Steam, and that copy takes over.
                        threading.Thread(target=b.ui_hooks["leave"], daemon=True).start()
                        self.send_response(204)
                        self.send_header("X-Popped", "1")
                        self.send_header("Content-Length", "0")
                        self.end_headers()
                        return
                    route = query.get("route", "")
                    b.ui_hooks["show"](route if re.fullmatch(r"#/[a-z0-9/_-]{1,60}", route) else "")
                    self.send_response(204)
                    self.send_header("X-Popped", "1")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if len(parts) == 2 and parts[0] == "padart":
                    return self.send_file(padlayout.picture(parts[1]))
                if parts == ["background"]:
                    return self.send_file(ui_style.background())
                if parts == ["appicon.png"]:
                    return self.send_file(appicon.current(backend.DATA)[1])
                if len(parts) == 3 and parts[0] == "guidepic" and numbered:
                    return self.send_file(guides.pic_path(int(parts[1]), parts[2]))
                if len(parts) == 2 and parts[0] == "mapimg" and numbered:
                    return self.send_file(maps.image_path(int(parts[1])))
                if parts == ["img"]:
                    return self.send_file(get_url(query.get("u", "")), cors=True)
                if len(parts) == 3 and parts[0] == "shot" and numbered:
                    steamid = (b.lib.get("player") or {}).get("steamid")
                    thumb = query.get("thumb") == "1"
                    return self.send_file(
                        steamlocal.shot_path(steamid, int(parts[1]), parts[2], thumb)
                    )
            except (BrokenPipeError, ConnectionResetError):
                return
            except Exception:  # noqa: BLE001
                pass
            self.send_file(None)

    class Server(ThreadingHTTPServer):
        # Pages ask for many images at once. Python's default backlog of 5 makes Windows refuse the rest.
        request_queue_size = 256
        daemon_threads = True
        allow_reuse_address = False  # Stops a second copy from using the same port.

        def handle_error(self, request, client_address):
            # The page dropped an image it no longer needs.
            if isinstance(
                sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)
            ):
                return
            super().handle_error(request, client_address)

    ART.mkdir(parents=True, exist_ok=True)
    version_file = ART / f".v{CACHE_V}"
    if not version_file.exists():
        for marker in ART.rglob("*.none"):
            marker.unlink(missing_ok=True)
        version_file.write_bytes(b"")
    # A stable port, so the startup snapshot keeps working.
    server = None
    for port in (*range(47823, 47833), 0):
        try:
            server = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    assert server is not None
    state["port"] = server.server_address[1]
    # Tells a second start of Popped where to find this one.
    try:
        backend.save_json(
            backend.DATA / "instance.json",
            {
                "port": state["port"],
                "pid": os.getpid(),
                "id": instance_id(),
                "steam": controller.from_steam(),
            },
        )
    except OSError:
        pass
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return state["port"]
