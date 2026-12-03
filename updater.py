"""Updates for copies installed with the Popped installer, from the GitHub Releases of the repo.

- Checks when Popped starts and once a day after that (GET releases/latest; no account, no token).
- A release counts when it isn't a draft or prerelease, its tag (v1.2.0) is newer than
  backend.VERSION, and it has a Popped-Setup-<version>.exe asset with a sha256 digest (GitHub
  publishes one for every uploaded asset). The download is checked against that digest; anything
  else is refused, and the release page is offered instead.
- update_mode "auto": download in the background, install when Popped quits or on the next start.
  "ask": show the changelog and install when you press Update now. Either way, the release notes
  are shown once after the update.
- Installing: a hidden PowerShell waits for this process to end, then runs the installer with
  /SILENT /RELAUNCH=1 (Inno shows only a progress window, keeps the install folder, then starts
  Popped again). Copies run from source don't update themselves.
"""
from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import requests

import backend

REPO = "Dorithors/Popped"
RELEASES = f"https://github.com/{REPO}/releases"
API = os.environ.get("POPPED_UPDATE_URL") or f"https://api.github.com/repos/{REPO}/releases/latest"
ASSET = re.compile(r"^Popped-Setup-(\d+(?:\.\d+){0,3})\.exe$", re.I)
CHECK_EVERY = 24 * 3600
MAX_SIZE = 200 * 1024 * 1024


def vt(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", str(v or ""))[:4]) or (0,)


class Updater:
    def __init__(self, b):
        self.b = b
        self.f = backend.DATA / "update.json"
        self.dir = backend.DATA / "updates"
        self.st = backend.load_json(self.f, {})
        self.lock = threading.Lock()
        self.busy = None          # "checking" | "downloading" | "installing"
        self.got = 0              # bytes downloaded so far
        self._arrived()

    # ---------------------------------------------------------------- state
    @property
    def enabled(self) -> bool:
        """Only installed copies update themselves (POPPED_UPDATE_URL: tests against a local server)."""
        if os.environ.get("POPPED_UPDATE_URL"):
            return True
        return backend.INSTALLED and backend.DATA.name != "data-demo"

    def mode(self) -> str:
        return "auto" if self.b.settings.get("update_mode") == "auto" else "ask"

    def _save(self):
        backend.save_json(self.f, self.st)

    def _arrived(self):
        """First start after an update: remember to show its notes, tidy up the installer."""
        inst = self.st.get("installing")
        if inst and vt(backend.VERSION) >= vt(inst):
            self.st["show_notes"] = backend.VERSION
            self.st.pop("installing", None)
        elif inst and time.time() - self.st.get("installing_at", 0) > 600:
            self.st.pop("installing", None)   # that update didn't happen; offer it again
        dl = self.st.get("downloaded") or {}
        if dl and vt(dl.get("version")) <= vt(backend.VERSION):
            Path(dl.get("path", "")).unlink(missing_ok=True)
            self.st.pop("downloaded", None)
        self._save()

    def latest(self) -> dict | None:
        return self.st.get("latest")

    def available(self) -> bool:
        lt = self.latest()
        return bool(lt and vt(lt["version"]) > vt(backend.VERSION))

    def ready(self) -> bool:
        """The newest installer is downloaded and verified."""
        dl, lt = self.st.get("downloaded") or {}, self.latest() or {}
        return bool(dl and lt and dl.get("version") == lt.get("version") and Path(dl.get("path", "")).exists())

    def status(self) -> dict:
        lt = self.latest()
        size = ((lt or {}).get("asset") or {}).get("size") or 0
        return {"enabled": self.enabled, "installed": backend.INSTALLED, "mode": self.mode(),
                "current": backend.VERSION, "checked_at": self.st.get("checked_at"), "error": self.st.get("error"),
                "latest": lt, "available": self.available(), "ready": self.ready(),
                "skipped": self.st.get("skipped"), "busy": self.busy,
                "progress": round(self.got / size * 100) if self.busy == "downloading" and size else None,
                "show_notes": self.st.get("show_notes") if self.st.get("show_notes") == backend.VERSION else None,
                "releases": RELEASES}

    # ---------------------------------------------------------------- check
    def check(self, force=False) -> dict:
        if not self.enabled:
            return self.status()
        if not force and time.time() - self.st.get("checked_at", 0) < CHECK_EVERY - 600:
            return self.status()
        with self.lock:
            self.busy = "checking"
            try:
                r = requests.get(API, timeout=15, headers={"Accept": "application/vnd.github+json",
                                                           "User-Agent": "Popped-updater"})
                if r.status_code == 404:
                    raise RuntimeError("No releases are published yet.")
                r.raise_for_status()
                rel = r.json()
                if rel.get("draft") or rel.get("prerelease"):
                    raise RuntimeError("The newest release is a preview.")
                ver = str(rel.get("tag_name") or "").lstrip("vV")
                asset = next((a for a in rel.get("assets") or [] if ASSET.match(a.get("name") or "")), None)
                digest = str((asset or {}).get("digest") or "")
                self.st["latest"] = {
                    "version": ver, "name": rel.get("name") or f"Popped {ver}", "notes": rel.get("body") or "",
                    "url": rel.get("html_url") or RELEASES, "published": rel.get("published_at"),
                    "asset": {"name": asset["name"], "url": asset["browser_download_url"], "size": asset.get("size") or 0,
                              "sha256": digest[7:].lower() if digest.lower().startswith("sha256:") else ""} if asset else None}
                self.st["error"] = None
            except Exception as e:  # noqa: BLE001
                self.st["error"] = str(e) if isinstance(e, RuntimeError) else "Couldn't reach GitHub."
            finally:
                self.st["checked_at"] = time.time()
                self.busy = None
                self._save()
        if self.available() and self.mode() == "auto" and not self.ready():
            threading.Thread(target=self.download, daemon=True).start()
        return self.status()

    # ---------------------------------------------------------------- download
    def download(self) -> dict:
        lt = self.latest() or {}
        a = lt.get("asset")
        if not self.available() or not a:
            return {"ok": False, "message": "There's no update to download."}
        if self.ready():
            return {"ok": True}
        if not a.get("sha256"):
            return {"ok": False, "message": "This update can't be verified, so Popped won't install it. Download it from the release page instead."}
        if not a["url"].startswith(("https://github.com/", "https://objects.githubusercontent.com/")) and not os.environ.get("POPPED_UPDATE_URL"):
            return {"ok": False, "message": "That download isn't on GitHub."}
        with self.lock:
            self.busy, self.got = "downloading", 0
            self.dir.mkdir(parents=True, exist_ok=True)
            dest = self.dir / a["name"]
            part = dest.with_suffix(".part")
            try:
                h = hashlib.sha256()
                with requests.get(a["url"], stream=True, timeout=30, headers={"User-Agent": "Popped-updater"}) as r:
                    r.raise_for_status()
                    with open(part, "wb") as out:
                        for chunk in r.iter_content(256 * 1024):
                            self.got += len(chunk)
                            if self.got > MAX_SIZE:
                                raise RuntimeError("The download is far bigger than expected.")
                            h.update(chunk)
                            out.write(chunk)
                if h.hexdigest() != a["sha256"]:
                    raise RuntimeError("The download doesn't match GitHub's checksum, so it was thrown away.")
                os.replace(part, dest)
                for old in self.dir.glob("Popped-Setup-*.exe"):
                    if old != dest:
                        old.unlink(missing_ok=True)
                self.st["downloaded"] = {"version": lt["version"], "path": str(dest)}
                self._save()
                return {"ok": True}
            except Exception as e:  # noqa: BLE001
                part.unlink(missing_ok=True)
                return {"ok": False, "message": str(e) if isinstance(e, RuntimeError) else "The download didn't finish. Try again later."}
            finally:
                self.busy = None

    # ---------------------------------------------------------------- install
    def install(self, relaunch=True, quit_after=True) -> dict:
        """Hand over to the installer (it starts once this process has ended) and quit Popped."""
        if not backend.INSTALLED:
            return {"ok": False, "message": "This copy runs from source; get the update from the release page."}
        if not self.ready():
            res = self.download()
            if not res.get("ok"):
                return res
        setup = Path(self.st["downloaded"]["path"])
        self.busy = "installing"
        self.st.update(installing=self.st["downloaded"]["version"], installing_at=time.time())
        self._save()
        args = f'/SILENT /SUPPRESSMSGBOXES /NORESTART /DIR="{backend.HERE}"' + (" /RELAUNCH=1" if relaunch else "")
        env = {**os.environ, "P_SETUP": str(setup), "P_ARGS": args, "P_PID": str(os.getpid())}
        ps = ("Wait-Process -Id ([int]$env:P_PID) -Timeout 90 -ErrorAction SilentlyContinue; "
              "Start-Process -FilePath $env:P_SETUP -ArgumentList $env:P_ARGS")
        flags = 0x00000008 | 0x00000200 | 0x08000000   # detached, own group, no window
        subprocess.Popen(["powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
                         env=env, creationflags=flags if sys.platform.startswith("win") else 0, close_fds=True)
        quit_fn = self.b.ui_hooks.get("quit") if quit_after else None
        if quit_fn:
            threading.Thread(target=lambda: (time.sleep(0.4), quit_fn()), daemon=True).start()
        return {"ok": True}

    def on_quit(self) -> bool:
        """Automatic updates: a downloaded update is installed when you quit (Popped isn't restarted)."""
        if self.enabled and backend.INSTALLED and self.mode() == "auto" and self.ready() and self.busy != "installing":
            self.install(relaunch=False, quit_after=False)   # Popped is already quitting
            return True
        return False

    def on_start(self) -> bool:
        """Automatic updates: one downloaded earlier (Popped wasn't quit, e.g. the PC shut down) is
        installed right away, and Popped restarts. True: the caller should exit now."""
        if self.enabled and backend.INSTALLED and self.mode() == "auto" and self.ready() and not self.st.get("installing"):
            self.install(relaunch=True, quit_after=False)
            return True
        return False

    def skip(self, version) -> dict:
        self.st["skipped"] = str(version or "")
        self._save()
        return self.status()

    def notes_seen(self) -> dict:
        self.st.pop("show_notes", None)
        self._save()
        return self.status()

    # ---------------------------------------------------------------- loop
    def start(self):
        def loop():
            time.sleep(20)   # let startup and the first refresh go first
            while True:
                try:
                    self.check()
                except Exception:  # noqa: BLE001
                    pass
                time.sleep(3600)   # check() itself only asks GitHub once a day
        if self.enabled:
            threading.Thread(target=loop, daemon=True, name="updater").start()
        return self
