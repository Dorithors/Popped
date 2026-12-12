"""Updates for installed copies, from the GitHub releases.

- Checks when Popped starts and once a day after that.
- Stable reads releases/latest. Beta takes the newest release, pre-releases included.
- A release needs a Popped-Setup-<version>.exe asset. The download is checked against GitHub's SHA-256.
- update_mode "auto" downloads in the background and installs when Popped quits.
  "ask" shows the changelog first.
- Before every update Popped makes a restore point of the data folder.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import zipfile
from datetime import datetime
from pathlib import Path

import requests

import backend
import backup

REPO = "Dorithors/Popped"
RELEASES = f"https://github.com/{REPO}/releases"
API = os.environ.get("POPPED_UPDATE_URL") or f"https://api.github.com/repos/{REPO}/releases/latest"
RELEASES_API = (
    os.environ.get("POPPED_RELEASES_URL")
    or f"https://api.github.com/repos/{REPO}/releases?per_page=50"
)
ASSET = re.compile(r"^Popped-Setup-(\d+(?:\.\d+){0,3}(?:-(?:alpha|beta|rc)\.?\d*)?)\.exe$", re.I)
HEADERS = {"Accept": "application/vnd.github+json", "User-Agent": "Popped-updater"}
DOWNLOAD_HOSTS = ("https://github.com/", "https://objects.githubusercontent.com/")
CHECK_EVERY = 24 * 3600
MAX_SIZE = 200 * 1024 * 1024
NO_GITHUB = "Something went wrong when connecting to GitHub."

RESTORE_KEEP = 5  # Restore points kept.
RESTORE_META = "popped-restore-point.json"
RESTORE_REASONS = {
    "update": "Before updating",
    "rollback": "Before going back a version",
    "restore": "Before restoring",
    "manual": "Made by you",
}

PRE_RANK = {"alpha": 0, "beta": 1, "rc": 2}


def version_key(version: str) -> tuple:
    """A key to sort versions: "0.2" > "0.2-rc.1" > "0.2-beta.2" > "0.1.3"."""
    main, _, pre = str(version or "").strip().lstrip("vV").partition("-")
    numbers = [int(x) for x in re.findall(r"\d+", main)[:4]] or [0]
    numbers += [0] * (4 - len(numbers))
    if not pre:
        return (*numbers, 1, 0, 0)
    found = re.match(r"([a-z]+)\.?(\d*)", pre.lower())
    if not found:
        return (*numbers, 0, 0, 0)
    return (*numbers, 0, PRE_RANK.get(found.group(1), 0), int(found.group(2) or 0))


def is_pre(version: str) -> bool:
    return "-" in str(version or "")


def tag_version(release: dict) -> str:
    return str(release.get("tag_name") or "").lstrip("vV")


def find_installer(release: dict | None) -> dict | None:
    assets = (release or {}).get("assets") or []
    return next((a for a in assets if ASSET.match(a.get("name") or "")), None)


def installer_asset(release: dict | None) -> dict | None:
    """The release's installer, with GitHub's SHA-256 when it has one."""
    asset = find_installer(release)
    if not asset:
        return None
    digest = str(asset.get("digest") or "")
    return {
        "name": asset["name"],
        "url": asset["browser_download_url"],
        "size": asset.get("size") or 0,
        "sha256": digest[7:].lower() if digest.lower().startswith("sha256:") else "",
    }


def github_json(url):
    answer = requests.get(url, timeout=15, headers=HEADERS)
    if answer.status_code == 404:
        raise RuntimeError("No releases are published yet.")
    answer.raise_for_status()
    return answer.json()


def error_text(error: Exception, fallback: str) -> str:
    """Our own errors are written for the user; anything else gets the fallback."""
    return str(error) if isinstance(error, RuntimeError) else fallback


class Updater:
    def __init__(self, b):
        self.b = b
        self.file = backend.DATA / "update.json"
        self.downloads = backend.DATA / "updates"
        self.points_dir = backend.ROOT / "restore-points"
        self.state = backend.load_json(self.file, {})
        self.lock = threading.Lock()
        self.busy = None  # checking, downloading or installing.
        self.downloaded_bytes = 0
        self.offline = False  # The last check couldn't reach GitHub.
        self.on_offer = None  # Called with the version when an update is waiting.
        self.arrived()

    # State.
    @property
    def enabled(self) -> bool:
        """Only installed copies update themselves."""
        if os.environ.get("POPPED_UPDATE_URL"):
            return True
        return backend.INSTALLED and backend.DATA.name != "data-demo"

    def mode(self) -> str:
        return "auto" if self.b.settings.get("update_mode") == "auto" else "ask"

    def channel(self) -> str:
        return "beta" if self.b.settings.get("update_channel") == "beta" else "stable"

    def save(self):
        backend.save_json(self.file, self.state)

    def arrived(self):
        """First start after an update: show its notes and remove the installer."""
        state = self.state
        # The version that ran last. Before 0.3.1 that wasn't saved, but the last check comes close.
        last = state.get("last_version") or state.get("from")
        last = last or (state.get("latest") or {}).get("version")
        if last and version_key(last) < version_key(backend.VERSION):
            state["show_notes"] = backend.VERSION  # Also after running the installer yourself.
            state["notes_since"] = last
        state["last_version"] = backend.VERSION
        installing = state.get("installing")
        if installing and version_key(backend.VERSION) >= version_key(installing):
            state.pop("installing", None)
            came_from = state.pop("from", None)
            if came_from and version_key(came_from) < version_key(backend.VERSION):
                state["previous"] = came_from  # Go back to the previous version.
        elif installing and time.time() - state.get("installing_at", 0) > 600:
            state.pop("installing", None)  # That update didn't happen, offer it again.
        downloaded = state.get("downloaded") or {}
        if downloaded and version_key(downloaded.get("version") or "") <= version_key(
            backend.VERSION
        ):
            Path(downloaded.get("path", "")).unlink(missing_ok=True)
            state.pop("downloaded", None)
        self.save()

    def latest(self) -> dict | None:
        return self.state.get("latest")

    def available(self) -> bool:
        latest = self.latest()
        return bool(latest and version_key(latest["version"]) > version_key(backend.VERSION))

    def offer(self) -> str:
        """The version to show as an update, or ""."""
        if not self.enabled or not self.available():
            return ""
        version = (self.latest() or {})["version"]
        if version == self.state.get("skipped") or (self.mode() == "auto" and not self.ready()):
            return ""
        return version

    def tell(self):
        """One Windows notification per version. on_offer says if it was shown."""
        version = self.offer()
        if (
            version
            and self.mode() == "ask"
            and self.on_offer
            and self.state.get("told") != version
            and self.on_offer(version)
        ):
            self.state["told"] = version
            self.save()

    def ready(self) -> bool:
        """The newest installer is downloaded and checked."""
        downloaded, latest = self.state.get("downloaded") or {}, self.latest() or {}
        return bool(
            downloaded
            and latest
            and downloaded.get("version") == latest.get("version")
            and Path(downloaded.get("path", "")).exists()
        )

    def status(self) -> dict:
        latest = self.latest()
        size = ((latest or {}).get("asset") or {}).get("size") or 0
        progress = None
        if self.busy == "downloading" and size:
            progress = round(self.downloaded_bytes / size * 100)
        notes = self.state.get("show_notes")
        return {
            "enabled": self.enabled,
            "installed": backend.INSTALLED,
            "mode": self.mode(),
            "channel": self.channel(),
            "preview": is_pre(backend.VERSION),
            "current": backend.VERSION,
            "checked_at": self.state.get("checked_at"),
            "error": self.state.get("error"),
            "latest": latest,
            "available": self.enabled and self.available(),
            "ready": self.ready(),
            "skipped": self.state.get("skipped"),
            "busy": self.busy,
            "progress": progress,
            "show_notes": notes if notes == backend.VERSION else None,
            "releases": RELEASES,
            "previous": self.previous(),
            "data": getattr(self.b, "data_info", None),
            "restore_points": self.restore_points(),
        }

    def previous(self) -> str | None:
        """The version before the last update, when going back is possible."""
        version = self.state.get("previous")
        if version and backend.INSTALLED and version_key(version) < version_key(backend.VERSION):
            return version
        return None

    # Checking.
    def check(self, force=False) -> dict:
        if not self.enabled:
            return self.status()
        if not force and time.time() - self.state.get("checked_at", 0) < CHECK_EVERY - 600:
            return self.status()
        with self.lock:
            self.busy = "checking"
            try:
                release = self.newest_beta() if self.channel() == "beta" else self.newest_stable()
                version = tag_version(release)
                self.state["latest"] = {
                    "version": version,
                    "name": release.get("name") or f"Popped {version}",
                    "notes": release.get("body") or "",
                    "url": release.get("html_url") or RELEASES,
                    "published": release.get("published_at"),
                    "prerelease": bool(release.get("prerelease")) or is_pre(version),
                    "asset": installer_asset(release),
                }
                self.state["error"] = None
                self.offline = False
            except Exception as error:  # noqa: BLE001
                self.state["error"] = error_text(error, NO_GITHUB)
                self.offline = isinstance(error, (requests.ConnectionError, requests.Timeout))
            finally:
                self.state["checked_at"] = time.time()
                self.busy = None
                self.save()
        if (
            self.available()
            and self.mode() == "auto"
            and not self.ready()
            and self.state.get("skipped") != (self.latest() or {}).get("version")
        ):
            threading.Thread(target=self.download, daemon=True).start()
        return self.status()

    def newest_stable(self) -> dict:
        release = github_json(API)
        if release.get("draft") or release.get("prerelease"):
            raise RuntimeError("The newest release is a preview.")
        return release

    def newest_beta(self) -> dict:
        """The highest release with an installer, pre-releases included."""
        releases = [
            release
            for release in github_json(RELEASES_API)
            if isinstance(release, dict) and not release.get("draft") and find_installer(release)
        ]
        if not releases:
            raise RuntimeError("No releases are published yet.")
        return max(releases, key=lambda release: version_key(tag_version(release)))

    def changes(self, new: bool = False) -> dict:
        """Release notes, newest first: everything since your last version,
        or with `new` everything the available update brings.
        """
        latest = self.latest() or {}
        if new:
            since, upto = backend.VERSION, latest.get("version") or backend.VERSION
        else:
            since, upto = self.state.get("notes_since"), backend.VERSION
            if since and version_key(since) >= version_key(upto):
                since = None  # You went back a version.
        releases, error = self.state.get("releases") or [], None
        if not any(version_key(r["version"]) == version_key(upto) for r in releases):
            try:
                releases = [
                    {
                        "version": tag_version(r),
                        "notes": r.get("body") or "",
                        "url": r.get("html_url") or RELEASES,
                        "published": r.get("published_at"),
                    }
                    for r in github_json(RELEASES_API)
                    if isinstance(r, dict) and not r.get("draft") and find_installer(r)
                ]
                self.state["releases"] = releases
                self.save()
            except Exception as e:  # noqa: BLE001
                error = error_text(e, NO_GITHUB)
                releases = releases + ([latest] if latest.get("version") == upto else [])

        def wanted(version: str) -> bool:
            key = version_key(version)
            if not since:
                return key == version_key(upto)
            return version_key(since) < key <= version_key(upto)

        stable = {version_key(r["version"])[:4] for r in releases if not is_pre(r["version"])}
        items = [
            {k: r.get(k) for k in ("version", "notes", "url", "published")}
            for r in releases
            if wanted(r["version"])
            # A beta's notes are also in its final version. Betas only show to beta users.
            and not (
                is_pre(r["version"])
                and (version_key(r["version"])[:4] in stable or self.channel() != "beta")
                and version_key(r["version"]) != version_key(upto)
            )
        ]
        items.sort(key=lambda r: version_key(r["version"]), reverse=True)
        return {"since": since, "upto": upto, "items": items, "error": error, "releases": RELEASES}

    # Downloading.
    def download(self) -> dict:
        latest = self.latest() or {}
        asset = latest.get("asset")
        if not self.available() or not asset:
            return {"ok": False, "message": "There's no update to download."}
        if self.ready():
            return {"ok": True}
        result = self.fetch(asset)
        if result.get("ok"):
            for old in self.downloads.glob("Popped-Setup-*.exe"):
                if old != Path(result["path"]):
                    old.unlink(missing_ok=True)
            self.state["downloaded"] = {"version": latest["version"], "path": result["path"]}
            self.save()
        return result

    def fetch(self, asset: dict) -> dict:
        """Downloads a release asset and checks it against GitHub's SHA-256."""
        if not asset.get("sha256"):
            return {
                "ok": False,
                "message": "This update can't be checked, so Popped won't install it. "
                "Download it from the release page instead.",
            }
        if not asset["url"].startswith(DOWNLOAD_HOSTS) and not os.environ.get("POPPED_UPDATE_URL"):
            return {"ok": False, "message": "That download isn't on GitHub."}
        with self.lock:
            self.busy, self.downloaded_bytes = "downloading", 0
            self.downloads.mkdir(parents=True, exist_ok=True)
            dest = self.downloads / Path(asset["name"]).name
            part = dest.with_suffix(".part")
            try:
                if (
                    dest.exists()
                    and hashlib.sha256(dest.read_bytes()).hexdigest() == asset["sha256"]
                ):
                    return {"ok": True, "path": str(dest)}
                checksum = hashlib.sha256()
                headers = {"User-Agent": HEADERS["User-Agent"]}
                with requests.get(asset["url"], stream=True, timeout=30, headers=headers) as answer:
                    answer.raise_for_status()
                    with open(part, "wb") as out:
                        for chunk in answer.iter_content(256 * 1024):
                            self.downloaded_bytes += len(chunk)
                            if self.downloaded_bytes > MAX_SIZE:
                                raise RuntimeError("The download is far bigger than expected.")
                            checksum.update(chunk)
                            out.write(chunk)
                if checksum.hexdigest() != asset["sha256"]:
                    raise RuntimeError(
                        "The download doesn't match GitHub's checksum, so it was thrown away."
                    )
                os.replace(part, dest)
                return {"ok": True, "path": str(dest)}
            except Exception as error:  # noqa: BLE001
                part.unlink(missing_ok=True)
                message = error_text(error, "The download didn't finish. Try again later.")
                return {"ok": False, "message": message}
            finally:
                self.busy = None

    # Installing.
    def install(self, relaunch=True, quit_after=True) -> dict:
        """Starts the installer once Popped has quit."""
        if not backend.INSTALLED:
            return {
                "ok": False,
                "message": "This copy runs from source. Get the update from the release page.",
            }
        if not self.ready():
            result = self.download()
            if not result.get("ok"):
                return result
        self.busy = "installing"
        point = self.snapshot("update")
        if not point.get("ok"):
            self.busy = None
            message = "Something went wrong when making a restore point, so Popped didn't update."
            return {"ok": False, "message": f"{message} {point.get('message', '')}".strip()}
        self.state.update(
            installing=self.state["downloaded"]["version"],
            installing_at=time.time(),
            **{"from": backend.VERSION},
        )
        self.save()
        self.hand_off(setup=Path(self.state["downloaded"]["path"]), relaunch=relaunch)
        self.quit_soon(quit_after)
        return {"ok": True}

    # Hand-off after quitting.
    def relaunch_command(self) -> tuple[str, str]:
        demo = " --demo" if "--demo" in sys.argv else ""
        exe = backend.HERE / "Popped.exe"
        if exe.exists():
            return str(exe), demo.strip()
        python = Path(sys.executable)
        pythonw = python.with_name("pythonw.exe")
        return str(
            pythonw if pythonw.exists() else python
        ), f'"{backend.HERE / "popped.py"}"' + demo

    def hand_off(self, setup: Path | None = None, relaunch=True, restore: Path | None = None):
        """A hidden PowerShell waits for Popped to quit, can restore a restore point,
        then runs the installer or starts Popped again.
        """
        run, run_args = self.relaunch_command()
        setup_args = f'/SILENT /SUPPRESSMSGBOXES /NORESTART /DIR="{backend.HERE}"'
        env = {
            **os.environ,
            "P_PID": str(os.getpid()),
            "P_ROOT": str(backend.ROOT),
            "P_RESTORE": str(restore or ""),
            "P_META": RESTORE_META,
            "P_SETUP": str(setup or ""),
            "P_ARGS": setup_args + (" /RELAUNCH=1" if relaunch else ""),
            "P_RUN": run if relaunch and not setup else "",
            "P_RUNARGS": run_args,
        }
        # Start again on the main account: this one may not be in the backup.
        if backend.ROOT.resolve() == backend.DEFAULT_DATA.resolve():
            env.pop("POPPED_DATA", None)
        elif not setup:
            env["POPPED_DATA"] = str(backend.ROOT)
        script = (
            "Wait-Process -Id ([int]$env:P_PID) -Timeout 90 -ErrorAction SilentlyContinue; "
            'if ($env:P_RESTORE) { & "$env:SystemRoot\\System32\\tar.exe" '
            "-xf $env:P_RESTORE -C $env:P_ROOT; "
            "Remove-Item -LiteralPath (Join-Path $env:P_ROOT $env:P_META) "
            "-ErrorAction SilentlyContinue }; "
            "if ($env:P_SETUP) { Start-Process -FilePath $env:P_SETUP -ArgumentList $env:P_ARGS } "
            "elseif ($env:P_RUN) { if ($env:P_RUNARGS) { "
            "Start-Process -FilePath $env:P_RUN -ArgumentList $env:P_RUNARGS } "
            "else { Start-Process -FilePath $env:P_RUN } }"
        )
        # Own process group with a hidden console.
        # Not DETACHED_PROCESS: PowerShell doesn't start without a console.
        flags = 0
        if sys.platform == "win32":
            flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        subprocess.Popen(
            ["powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden"]
            + ["-Command", script],
            env=env,
            creationflags=flags,
            close_fds=True,
        )

    def quit_soon(self, really=True):
        quit_app = self.b.ui_hooks.get("quit") if really else None
        if quit_app:
            threading.Thread(target=lambda: (time.sleep(0.4), quit_app()), daemon=True).start()

    # Restore points.
    def snapshot(self, reason="manual") -> dict:
        """Zips the data folder into restore-points/, without caches."""
        self.points_dir.mkdir(parents=True, exist_ok=True)
        stamp = f"{datetime.now():%Y%m%d-%H%M%S}"
        dest = self.points_dir / f"popped-{backend.VERSION}-{stamp}-{reason}.zip"
        meta = {"version": backend.VERSION, "data_v": backend.DATA_V, "reason": reason}
        try:
            backup.pack(dest, RESTORE_META, meta, backup.SKIP)
        except OSError as error:
            return {"ok": False, "message": f"({error.strerror or error})"}
        points = sorted(self.points_dir.glob("popped-*.zip"), key=lambda p: p.stat().st_mtime)
        for old in points[:-RESTORE_KEEP]:
            old.unlink(missing_ok=True)
        return {"ok": True, "file": dest.name}

    def restore_points(self) -> list:
        out = []
        files = self.points_dir.glob("popped-*.zip")
        for path in sorted(files, key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                with zipfile.ZipFile(path) as archive:
                    meta = json.loads(archive.read(RESTORE_META))
            except (OSError, KeyError, ValueError, zipfile.BadZipFile):
                continue
            out.append(
                {
                    "file": path.name,
                    "version": meta.get("version"),
                    "data_v": meta.get("data_v"),
                    "made": meta.get("made"),
                    "reason": meta.get("reason"),
                    "label": RESTORE_REASONS.get(meta.get("reason"), "Restore point"),
                    "size": path.stat().st_size,
                    "newer": (meta.get("data_v") or 0) > backend.DATA_V,
                }
            )
        return out

    def point_file(self, name: str) -> Path | None:
        # Only a file name inside restore-points/.
        path = self.points_dir / Path(str(name or "")).name
        return path if path.suffix == ".zip" and path.exists() else None

    def restore(self, name: str) -> dict:
        """Puts a restore point back. Popped quits, the data is replaced and Popped starts again."""
        path = self.point_file(name)
        wanted = path.name if path else None
        info = next((p for p in self.restore_points() if p["file"] == wanted), None)
        if not path or not info:
            return {"ok": False, "message": "That restore point is gone."}
        if info["newer"]:
            return {
                "ok": False,
                "message": f"That restore point was made by Popped {info['version']}, "
                "which saves data this version can't read.",
            }
        try:
            backup.stage(path, RESTORE_META, backup.SKIP, backup=False)
        except backup.BadBackup as error:
            return {"ok": False, "message": str(error)}
        return self.restart_to_restore()

    def restart_to_restore(self) -> dict:
        """Saves the current data as a restore point, then restarts. backup.apply_pending puts
        the staged data in place."""
        if not self.snapshot("restore").get("ok"):  # So this can be undone too.
            shutil.rmtree(backend.ROOT / backup.PENDING, ignore_errors=True)
            return {"ok": False, "message": backup.NOT_SAVED}
        self.busy = "installing"  # No automatic update on this quit.
        self.hand_off(relaunch=True)
        self.quit_soon()
        return {"ok": True, "restart": True}

    # Going back a version.
    def rollback(self) -> dict:
        """Installs the previous version again, and its data if the format changed."""
        previous = self.previous()
        if not previous:
            return {"ok": False, "message": "There's no earlier version to go back to."}
        try:
            release = next(
                (
                    release
                    for release in github_json(RELEASES_API)
                    if tag_version(release) == previous and not release.get("draft")
                ),
                None,
            )
        except Exception:  # noqa: BLE001
            return {"ok": False, "message": NO_GITHUB}
        asset = installer_asset(release)
        if not asset:
            return {"ok": False, "message": f"Popped {previous} isn't on GitHub anymore."}
        result = self.fetch(asset)
        if not result.get("ok"):
            return result
        # Keep the data unless the format changed since that version.
        point = next(
            (
                p
                for p in self.restore_points()
                if p["reason"] == "update" and p["version"] == previous
            ),
            None,
        )
        restore = None
        if point and (point.get("data_v") or 0) < backend.DATA_V:
            restore = self.point_file(point["file"])
        elif not point and backend.DATA_V > 1:
            return {
                "ok": False,
                "message": f"Popped {previous} can't read your current data, "
                "and there's no restore point from before the update.",
            }
        if not self.snapshot("rollback").get("ok"):
            return {"ok": False, "message": backup.NOT_SAVED}
        # Don't offer this version again right away.
        self.state.update(skipped=backend.VERSION, previous=None)
        self.save()
        self.busy = "installing"
        self.hand_off(setup=Path(result["path"]), relaunch=True, restore=restore)
        self.quit_soon()
        return {"ok": True, "restores_data": bool(restore)}

    def auto_ready(self) -> bool:
        return self.enabled and backend.INSTALLED and self.mode() == "auto" and self.ready()

    def on_quit(self) -> bool:
        """Automatic updates: install a downloaded update when you quit."""
        if self.auto_ready() and self.busy != "installing":
            self.install(relaunch=False, quit_after=False)  # Popped is already quitting.
            return True
        return False

    def on_start(self) -> bool:
        """Automatic updates: install an update downloaded earlier and restart.
        True means the caller should exit now.
        """
        if self.auto_ready() and not self.state.get("installing"):
            self.install(relaunch=True, quit_after=False)
            return True
        return False

    def skip(self, version) -> dict:
        self.state["skipped"] = str(version or "")
        self.save()
        return self.status()

    def notes_seen(self) -> dict:
        self.state.pop("show_notes", None)
        self.save()
        return self.status()

    # Daily check.
    def start(self):
        def loop():
            time.sleep(20)  # Let startup and the first refresh go first.
            # Always at startup, unless you just restarted Popped.
            force = time.time() - self.state.get("checked_at", 0) > 600
            while True:
                try:
                    self.check(force)
                    force = False
                    self.tell()
                except Exception:  # noqa: BLE001
                    pass
                if self.offline:  # Try again soon, not tomorrow.
                    force = True
                    time.sleep(120)
                else:
                    time.sleep(3600)  # check() only asks GitHub once a day.

        if self.enabled:
            threading.Thread(target=loop, daemon=True, name="updater").start()
        return self


# What the UI calls.
class UpdatesApi:
    """What the UI calls: updates and restore points."""

    _b: backend.Backend

    # ---------------- updates (updater.py; Settings › Updates) ----------------
    def _upd(self):
        return getattr(self._b, "updater", None)

    def update_status(self):
        u = self._upd()
        return (
            u.status()
            if u
            else {"enabled": False, "installed": backend.INSTALLED, "current": backend.VERSION}
        )

    def update_check(self):
        u = self._upd()
        return u.check(force=True) if u else self.update_status()

    def update_install(self):
        u = self._upd()
        return u.install() if u else {"ok": False, "message": "Updates aren't available here."}

    def update_skip(self, version):
        u = self._upd()
        return u.skip(version) if u else self.update_status()

    def update_changes(self, new=False):
        u = self._upd()
        return (
            u.changes(bool(new))
            if u
            else {
                "since": None,
                "upto": backend.VERSION,
                "items": [],
                "error": None,
                "releases": RELEASES,
            }
        )

    def update_notes_seen(self):
        u = self._upd()
        return u.notes_seen() if u else self.update_status()

    # restore points and going back a version (Settings › Updates)
    def update_restore_points(self):
        u = self._upd()
        return u.restore_points() if u else []

    def update_snapshot(self):
        u = self._upd()
        return (
            u.snapshot("manual")
            if u
            else {"ok": False, "message": "This is only available in installed copies."}
        )

    def update_restore(self, name):
        u = self._upd()
        return (
            u.restore(name)
            if u
            else {"ok": False, "message": "This is only available in installed copies."}
        )

    def update_rollback(self):
        u = self._upd()
        return (
            u.rollback()
            if u
            else {"ok": False, "message": "This is only available in installed copies."}
        )
