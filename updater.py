"""Updates for copies installed with the Popped installer, from the GitHub Releases of the repo.

- Checks when Popped starts and once a day after that (GET releases/latest; no account, no token).
- Beta channel (update_channel "beta"): the newest of every release, GitHub pre-releases included
  (tags like 0.3-beta.1, asset Popped-Setup-0.3-beta.1.exe). A pre-release sorts below its final
  version (0.3-beta.2 < 0.3), so beta users move on to the stable 0.3 when it's out. Copies on the
  stable channel only ever see releases/latest, which GitHub never fills with a pre-release.
- A release counts when it isn't a draft (or a prerelease, on stable), its tag (v1.2.0) is newer than
  backend.VERSION, and it has a Popped-Setup-<version>.exe asset with a sha256 digest (GitHub
  publishes one for every uploaded asset). The download is checked against that digest; anything
  else is refused, and the release page is offered instead.
- update_mode "auto": download in the background, install when Popped quits or on the next start.
  "ask": show the changelog and install when you press Update now. Either way, the release notes
  are shown once after the update.
- Installing: a hidden PowerShell waits for this process to end, then runs the installer with
  /SILENT /RELAUNCH=1 (Inno shows only a progress window, keeps the install folder, then starts
  Popped again). Copies run from source don't update themselves.
- Safe updates: before every update Popped makes a restore point (a zip of the data folder without
  the caches that refill by themselves) and keeps the newest few. "Go back to <previous version>"
  downloads that release's installer (checked the same way) and installs it; if the update changed
  the data format (backend.DATA_V), the restore point from before the update is put back too.
  Restore points can also be restored by hand (Settings > Updates). Restoring happens after Popped
  has quit (tar.exe unpacks the zip over the data folder), then Popped starts again.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
import zipfile
from datetime import datetime
from pathlib import Path

import requests

import backend

REPO = "Dorithors/Popped"
RELEASES = f"https://github.com/{REPO}/releases"
API = os.environ.get("POPPED_UPDATE_URL") or f"https://api.github.com/repos/{REPO}/releases/latest"
ASSET = re.compile(r"^Popped-Setup-(\d+(?:\.\d+){0,3}(?:-(?:alpha|beta|rc)\.?\d*)?)\.exe$", re.I)
RELEASES_API = os.environ.get("POPPED_RELEASES_URL") or f"https://api.github.com/repos/{REPO}/releases?per_page=50"
CHECK_EVERY = 24 * 3600
MAX_SIZE = 200 * 1024 * 1024
RP_KEEP = 5                    # restore points kept (oldest are deleted)
RP_META = "popped-restore-point.json"
# left out of restore points: caches that refill by themselves, per-run files, and the backups themselves
RP_SKIP = {"art", "webview", "EBWebView", "updates", "restore-points", "instance.json", "error.log",
           "Cache", "Code Cache", "GPUCache", "GrShaderCache", "ShaderCache", "DawnGraphiteCache", "DawnWebGPUCache"}
RP_REASONS = {"update": "Before updating", "rollback": "Before going back a version",
              "restore": "Before restoring", "manual": "Made by you"}


PRE_RANK = {"alpha": 0, "beta": 1, "rc": 2}


def vt(v: str) -> tuple:
    """A sortable key for a version: "0.2" > "0.2-rc.1" > "0.2-beta.2" > "0.2-beta.1" > "0.1.3"."""
    main, _, pre = str(v or "").strip().lstrip("vV").partition("-")
    nums = [int(x) for x in re.findall(r"\d+", main)[:4]] or [0]
    nums += [0] * (4 - len(nums))
    if not pre:
        return (*nums, 1, 0, 0)
    m = re.match(r"([a-z]+)\.?(\d*)", pre.lower())
    return (*nums, 0, PRE_RANK.get(m.group(1), 0) if m else 0, int(m.group(2) or 0) if m else 0)


def is_pre(v: str) -> bool:
    return "-" in str(v or "")


class Updater:
    def __init__(self, b):
        self.b = b
        self.f = backend.DATA / "update.json"
        self.dir = backend.DATA / "updates"
        self.rp_dir = backend.ROOT / "restore-points"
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

    def channel(self) -> str:
        return "beta" if self.b.settings.get("update_channel") == "beta" else "stable"

    def _save(self):
        backend.save_json(self.f, self.st)

    def _arrived(self):
        """First start after an update: remember to show its notes, tidy up the installer."""
        inst = self.st.get("installing")
        if inst and vt(backend.VERSION) >= vt(inst):
            self.st["show_notes"] = backend.VERSION
            self.st.pop("installing", None)
            if self.st.get("from") and vt(self.st["from"]) < vt(backend.VERSION):
                self.st["previous"] = self.st["from"]   # "Go back to <previous>"
            self.st.pop("from", None)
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
                "channel": self.channel(), "preview": is_pre(backend.VERSION),
                "current": backend.VERSION, "checked_at": self.st.get("checked_at"), "error": self.st.get("error"),
                "latest": lt, "available": self.enabled and self.available(), "ready": self.ready(),
                "skipped": self.st.get("skipped"), "busy": self.busy,
                "progress": round(self.got / size * 100) if self.busy == "downloading" and size else None,
                "show_notes": self.st.get("show_notes") if self.st.get("show_notes") == backend.VERSION else None,
                "releases": RELEASES, "previous": self.previous(), "data": getattr(self.b, "data_info", None),
                "restore_points": self.restore_points()}

    def previous(self) -> str | None:
        """The version before the last update, when going back to it is possible."""
        p = self.st.get("previous")
        return p if p and backend.INSTALLED and vt(p) < vt(backend.VERSION) else None

    # ---------------------------------------------------------------- check
    def check(self, force=False) -> dict:
        if not self.enabled:
            return self.status()
        if not force and time.time() - self.st.get("checked_at", 0) < CHECK_EVERY - 600:
            return self.status()
        with self.lock:
            self.busy = "checking"
            try:
                rel = self._newest_beta() if self.channel() == "beta" else self._newest_stable()
                ver = str(rel.get("tag_name") or "").lstrip("vV")
                asset = next((a for a in rel.get("assets") or [] if ASSET.match(a.get("name") or "")), None)
                digest = str((asset or {}).get("digest") or "")
                self.st["latest"] = {
                    "version": ver, "name": rel.get("name") or f"Popped {ver}", "notes": rel.get("body") or "",
                    "url": rel.get("html_url") or RELEASES, "published": rel.get("published_at"),
                    "prerelease": bool(rel.get("prerelease")) or is_pre(ver),
                    "asset": {"name": asset["name"], "url": asset["browser_download_url"], "size": asset.get("size") or 0,
                              "sha256": digest[7:].lower() if digest.lower().startswith("sha256:") else ""} if asset else None}
                self.st["error"] = None
            except Exception as e:  # noqa: BLE001
                self.st["error"] = str(e) if isinstance(e, RuntimeError) else "Couldn't reach GitHub."
            finally:
                self.st["checked_at"] = time.time()
                self.busy = None
                self._save()
        if self.available() and self.mode() == "auto" and not self.ready() and self.st.get("skipped") != self.latest()["version"]:
            threading.Thread(target=self.download, daemon=True).start()
        return self.status()

    @staticmethod
    def _get(url):
        r = requests.get(url, timeout=15, headers={"Accept": "application/vnd.github+json", "User-Agent": "Popped-updater"})
        if r.status_code == 404:
            raise RuntimeError("No releases are published yet.")
        r.raise_for_status()
        return r.json()

    def _newest_stable(self) -> dict:
        rel = self._get(API)
        if rel.get("draft") or rel.get("prerelease"):
            raise RuntimeError("The newest release is a preview.")
        return rel

    def _newest_beta(self) -> dict:
        """Every published release, pre-releases too: the one with the highest version that has an installer."""
        rels = [x for x in self._get(RELEASES_API) if isinstance(x, dict) and not x.get("draft")
                and any(ASSET.match(a.get("name") or "") for a in x.get("assets") or [])]
        if not rels:
            raise RuntimeError("No releases are published yet.")
        return max(rels, key=lambda x: vt(str(x.get("tag_name") or "")))

    # ---------------------------------------------------------------- download
    def download(self) -> dict:
        lt = self.latest() or {}
        a = lt.get("asset")
        if not self.available() or not a:
            return {"ok": False, "message": "There's no update to download."}
        if self.ready():
            return {"ok": True}
        res = self._fetch(a)
        if res.get("ok"):
            for old in self.dir.glob("Popped-Setup-*.exe"):
                if old != Path(res["path"]):
                    old.unlink(missing_ok=True)
            self.st["downloaded"] = {"version": lt["version"], "path": res["path"]}
            self._save()
        return res

    def _fetch(self, a: dict) -> dict:
        """Download a release asset into updates/ and check it against GitHub's SHA-256."""
        if not a.get("sha256"):
            return {"ok": False, "message": "This update can't be verified, so Popped won't install it. Download it from the release page instead."}
        if not a["url"].startswith(("https://github.com/", "https://objects.githubusercontent.com/")) and not os.environ.get("POPPED_UPDATE_URL"):
            return {"ok": False, "message": "That download isn't on GitHub."}
        with self.lock:
            self.busy, self.got = "downloading", 0
            self.dir.mkdir(parents=True, exist_ok=True)
            dest = self.dir / Path(a["name"]).name
            part = dest.with_suffix(".part")
            try:
                if dest.exists() and hashlib.sha256(dest.read_bytes()).hexdigest() == a["sha256"]:
                    return {"ok": True, "path": str(dest)}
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
                return {"ok": True, "path": str(dest)}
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
        self.busy = "installing"
        rp = self.snapshot("update")
        if not rp.get("ok"):
            self.busy = None
            return {"ok": False, "message": f"Popped couldn't make a restore point first, so it didn't update. {rp.get('message', '')}".strip()}
        self.st.update(installing=self.st["downloaded"]["version"], installing_at=time.time(), **{"from": backend.VERSION})
        self._save()
        self._handoff(setup=Path(self.st["downloaded"]["path"]), relaunch=relaunch)
        self._quit_soon(quit_after)
        return {"ok": True}

    # ---------------------------------------------------------------- hand-off after quitting
    def _relaunch_cmd(self) -> tuple[str, str]:
        exe = backend.HERE / "Popped.exe"
        if exe.exists():
            return str(exe), ""
        py = Path(sys.executable)
        pyw = py.with_name("pythonw.exe")
        return str(pyw if pyw.exists() else py), f'"{backend.HERE / "popped.py"}"'

    def _handoff(self, setup: Path | None = None, relaunch=True, restore: Path | None = None):
        """A hidden PowerShell waits for this process to end, then (optionally) unpacks a restore
        point over the data folder, then runs the installer or starts Popped again."""
        env = {**os.environ, "P_PID": str(os.getpid()), "P_ROOT": str(backend.ROOT),
               "P_RESTORE": str(restore or ""), "P_META": RP_META, "P_SETUP": str(setup or ""),
               "P_ARGS": f'/SILENT /SUPPRESSMSGBOXES /NORESTART /DIR="{backend.HERE}"' + (" /RELAUNCH=1" if relaunch else "")}
        run, run_args = self._relaunch_cmd()
        env.update(P_RUN=run if relaunch and not setup else "", P_RUNARGS=run_args)
        ps = ("Wait-Process -Id ([int]$env:P_PID) -Timeout 90 -ErrorAction SilentlyContinue; "
              "if ($env:P_RESTORE) { & \"$env:SystemRoot\\System32\\tar.exe\" -xf $env:P_RESTORE -C $env:P_ROOT; "
              "Remove-Item -LiteralPath (Join-Path $env:P_ROOT $env:P_META) -ErrorAction SilentlyContinue }; "
              "if ($env:P_SETUP) { Start-Process -FilePath $env:P_SETUP -ArgumentList $env:P_ARGS } "
              "elseif ($env:P_RUN) { if ($env:P_RUNARGS) { Start-Process -FilePath $env:P_RUN -ArgumentList $env:P_RUNARGS } "
              "else { Start-Process -FilePath $env:P_RUN } }")
        # own process group with a hidden console. Not DETACHED_PROCESS: PowerShell without any console
        # doesn't start at all (that's how 0.1 shipped, so its "Update now" never ran the installer)
        flags = 0x00000200 | 0x08000000
        subprocess.Popen(["powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
                         env=env, creationflags=flags if sys.platform.startswith("win") else 0, close_fds=True)

    def _quit_soon(self, really=True):
        quit_fn = self.b.ui_hooks.get("quit") if really else None
        if quit_fn:
            threading.Thread(target=lambda: (time.sleep(0.4), quit_fn()), daemon=True).start()

    # ---------------------------------------------------------------- restore points
    def snapshot(self, reason="manual") -> dict:
        """Zip the data folder (every account, without caches) into restore-points/."""
        root = backend.ROOT
        self.rp_dir.mkdir(parents=True, exist_ok=True)
        dest = self.rp_dir / f"popped-{backend.VERSION}-{datetime.now():%Y%m%d-%H%M%S}-{reason}.zip"
        part = dest.with_suffix(".part")
        try:
            with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
                for d, dirs, files in os.walk(root):
                    dirs[:] = [x for x in dirs if x not in RP_SKIP]
                    for f in files:
                        if f in RP_SKIP or f.endswith((".part", ".tmp")):
                            continue
                        full = Path(d) / f
                        try:
                            z.write(full, full.relative_to(root).as_posix())
                        except OSError:
                            pass   # a file in use (rare): leave it out rather than fail
                z.writestr(RP_META, json.dumps({"version": backend.VERSION, "data_v": backend.DATA_V,
                                                "made": time.time(), "reason": reason}))
            os.replace(part, dest)
        except OSError as e:
            part.unlink(missing_ok=True)
            return {"ok": False, "message": f"({e.strerror or e})"}
        for old in sorted(self.rp_dir.glob("popped-*.zip"), key=lambda p: p.stat().st_mtime)[:-RP_KEEP]:
            old.unlink(missing_ok=True)
        return {"ok": True, "file": dest.name}

    def restore_points(self) -> list:
        out = []
        for f in sorted(self.rp_dir.glob("popped-*.zip"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                with zipfile.ZipFile(f) as z:
                    m = json.loads(z.read(RP_META))
            except (OSError, KeyError, ValueError, zipfile.BadZipFile):
                continue
            out.append({"file": f.name, "version": m.get("version"), "data_v": m.get("data_v"), "made": m.get("made"),
                        "reason": m.get("reason"), "label": RP_REASONS.get(m.get("reason"), "Restore point"),
                        "size": f.stat().st_size, "newer": (m.get("data_v") or 0) > backend.DATA_V})
        return out

    def _point(self, name: str) -> Path | None:
        f = self.rp_dir / Path(str(name or "")).name   # a bare file name inside restore-points/ only
        return f if f.suffix == ".zip" and f.exists() else None

    def restore(self, name: str) -> dict:
        """Put a restore point back: Popped quits, the data is replaced, Popped starts again."""
        f = self._point(name)
        info = next((p for p in self.restore_points() if p["file"] == (f.name if f else None)), None)
        if not f or not info:
            return {"ok": False, "message": "That restore point is gone."}
        if info["newer"]:
            return {"ok": False, "message": f"That restore point was made by Popped {info['version']}, which saves data this version can't read."}
        rp = self.snapshot("restore")   # so this can be undone too
        if not rp.get("ok"):
            return {"ok": False, "message": "Popped couldn't save your current data first, so nothing was changed."}
        self._handoff(restore=f, relaunch=True)
        self._quit_soon()
        return {"ok": True}

    # ---------------------------------------------------------------- going back a version
    def rollback(self) -> dict:
        """Install the version before the last update again (and its data, if the format changed)."""
        prev = self.previous()
        if not prev:
            return {"ok": False, "message": "There's no earlier version to go back to."}
        try:
            r = requests.get(RELEASES_API, timeout=15, headers={"Accept": "application/vnd.github+json", "User-Agent": "Popped-updater"})
            r.raise_for_status()
            rel = next((x for x in r.json() if str(x.get("tag_name") or "").lstrip("vV") == prev and not x.get("draft")), None)
        except Exception:  # noqa: BLE001
            return {"ok": False, "message": "Couldn't reach GitHub."}
        asset = next((a for a in (rel or {}).get("assets") or [] if ASSET.match(a.get("name") or "")), None)
        if not asset:
            return {"ok": False, "message": f"Popped {prev} isn't on GitHub any more."}
        digest = str(asset.get("digest") or "")
        a = {"name": asset["name"], "url": asset["browser_download_url"], "size": asset.get("size") or 0,
             "sha256": digest[7:].lower() if digest.lower().startswith("sha256:") else ""}
        res = self._fetch(a)
        if not res.get("ok"):
            return res
        # the data: kept as it is when the format didn't change since that version; otherwise the
        # restore point made just before updating from it goes back too (later changes are lost)
        point = next((p for p in self.restore_points() if p["reason"] == "update" and p["version"] == prev), None)
        restore = None
        if point and (point.get("data_v") or 0) < backend.DATA_V:
            restore = self._point(point["file"])
        elif not point and backend.DATA_V > 1:
            return {"ok": False, "message": f"Popped {prev} can't read your current data, and there's no restore point from before the update."}
        if not self.snapshot("rollback").get("ok"):
            return {"ok": False, "message": "Popped couldn't save your current data first, so nothing was changed."}
        self.st.update(skipped=backend.VERSION, previous=None)   # don't offer this version again straight away
        self._save()
        self.busy = "installing"
        self._handoff(setup=Path(res["path"]), relaunch=True, restore=restore)
        self._quit_soon()
        return {"ok": True, "restores_data": bool(restore)}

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
