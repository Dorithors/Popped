"""Backups: everything in one .popped file, to keep or to move to another PC.

- A .popped file is a zip of the data folder without caches, art and API keys.
- Restoring checks the file, makes a restore point and unpacks it to restore-pending/. The data
  is swapped at the next start (apply_pending), before Popped reads anything.
- Automatic backups (off at first) save one a week to a folder you pick.
"""

from __future__ import annotations

import base64
import json
import os
import re
import shutil
import threading
import time
import zipfile
from datetime import datetime
from pathlib import Path, PurePosixPath

import alertrules
import backend

META = "popped-backup.json"
PENDING = "restore-pending"
STATE = "backup.json"  # The automatic backup's folder and last run. Belongs to this PC.
OPEN = "open-backup.json"  # A .popped file you double-clicked.
KEEP = 5  # Automatic backups kept per PC.
WEEK = 7 * 86400
MAX_SIZE = 2 * 1024**3  # Unpacked.

# Caches and files of this PC. Never in a restore point or a backup, and never replaced.
SKIP = {"art", "webview", "EBWebView", "updates", "restore-points", "backups"}
SKIP |= {"instance.json", "error.log", "Cache", "Code Cache", "GPUCache", PENDING, STATE, OPEN}
SKIP |= {"window.json", "companion-window.json"}  # Where the windows were on this PC's screens.
SKIP |= {"GrShaderCache", "ShaderCache", "DawnGraphiteCache", "DawnWebGPUCache"}
# Also left out of backups: Popped makes these again by itself.
SKIP_BACKUP = SKIP | {"feeds.json", "coop.json", "update.json", "jump-list.txt", "popped.ico"}
ICONS = re.compile(r"popped-icon-v\d+\.(ico|png)$")
# What a backup from someone's disk may contain.
PART = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,120}$")
TYPES = {".json", ".mp3", ".wav", ".ogg", ".m4a", ".from"}
TYPES |= {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".ico"}

NOT_A_BACKUP = "That doesn't look like a Popped backup."
DAMAGED = "This backup is damaged, so nothing was changed."
NOT_SAVED = "Something went wrong when saving your current data, so nothing was changed."


class BadBackup(Exception):
    """The message is shown to the user."""


# ---------------- making one ----------------
_packing = threading.Lock()


def pack(dest: Path, meta_name: str, meta: dict, skip: set, keys=True) -> None:
    """Zips the data folder. keys=False leaves out the API keys."""
    with _packing:  # One at a time: two could be writing the same file.
        _pack(dest, meta_name, meta, skip, keys)


def _pack(dest: Path, meta_name: str, meta: dict, skip: set, keys: bool) -> None:
    root = backend.ROOT
    part = dest.with_name(dest.name + ".part")
    try:
        with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            for folder, dirs, files in os.walk(root):
                dirs[:] = [d for d in dirs if d not in skip]
                for name in files:
                    if name in skip or name.endswith((".part", ".tmp")):
                        continue
                    path = Path(folder) / name
                    inside = path.relative_to(root).as_posix()
                    if not keys:
                        if ICONS.match(name) or not allowed(inside, skip):
                            continue
                        if name == "settings.json":
                            settings = backend.load_json(path, {})
                            settings = {
                                k: v for k, v in settings.items() if k not in backend.SECRETS
                            }
                            archive.writestr(inside, json.dumps(settings, ensure_ascii=False))
                            continue
                    try:
                        archive.writestr(inside, backend._read(path))  # Waits for a save.
                    except FileNotFoundError:
                        continue  # Removed in the meantime.
                    except OSError:
                        if not keys or name.endswith(".json"):  # Has to be complete.
                            raise
            archive.writestr(meta_name, json.dumps({**meta, "made": time.time()}))
        os.replace(part, dest)
    except BaseException:
        part.unlink(missing_ok=True)
        raise


def make(dest: Path, auto=False) -> None:
    """Saves a backup of every account to dest."""
    root = backend.ROOT
    library = backend.load_json(root / "library.json", {})
    settings = backend.load_json(root / "settings.json", {})
    accounts = root / "accounts"
    extra = [p for p in accounts.glob("*/settings.json")] if accounts.is_dir() else []
    meta = {
        "app": "popped",
        "version": backend.VERSION,
        "data_v": backend.DATA_V,
        "auto": auto,
        "name": (library.get("player") or {}).get("name") or settings.get("user") or "",
        "games": len(library.get("games") or []),
        "accounts": 1 + len(extra),
    }
    pack(dest, META, meta, SKIP_BACKUP, keys=False)


# ---------------- checking one ----------------
def allowed(name: str, skip: set) -> bool:
    """Only the kinds of files Popped saves, and nothing outside the data folder."""
    parts = name.split("/")
    if len(parts) > 6 or not all(PART.match(p) and p not in skip for p in parts):
        return False
    return PurePosixPath(name).suffix.lower() in TYPES


def check_names(archive: zipfile.ZipFile, skip: set) -> None:
    total = 0
    for item in archive.infolist():
        if not allowed(item.filename, skip):
            raise BadBackup(NOT_A_BACKUP)
        total += item.file_size
    if total > MAX_SIZE:
        raise BadBackup("This backup is too big to restore.")


def old_backup(path: Path) -> dict:
    """A .json backup from 0.2 or older: settings, notes, plans and goals."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise BadBackup(NOT_A_BACKUP) from None
    if not isinstance(data, dict) or data.get("app") not in ("popped", "easy100"):
        raise BadBackup(NOT_A_BACKUP)
    return data


def describe(path: Path) -> dict:
    """What's in a backup file. Raises BadBackup when it can't be restored."""
    if not path.is_file():
        raise BadBackup("That file is gone.")
    out = {"ok": True, "file": path.name, "size": path.stat().st_size}
    if path.suffix.lower() == ".json":
        data = old_backup(path)
        try:
            made = datetime.fromisoformat(str(data.get("exported_at"))).timestamp()
        except ValueError:
            made = path.stat().st_mtime
        settings = data.get("settings") if isinstance(data.get("settings"), dict) else {}
        return {**out, "old": True, "made": made, "name": str((settings or {}).get("user") or "")}
    try:
        with zipfile.ZipFile(path) as archive:
            meta = json.loads(archive.read(META))
            if not isinstance(meta, dict) or meta.get("app") != "popped":
                raise BadBackup(NOT_A_BACKUP)
            check_names(archive, SKIP)
    except (OSError, KeyError, ValueError, zipfile.BadZipFile):
        raise BadBackup(NOT_A_BACKUP) from None
    version, data_v = str(meta.get("version") or "?")[:20], meta.get("data_v")
    if not isinstance(data_v, int) or data_v > backend.DATA_V:
        raise BadBackup(
            f"This backup was made by Popped {version}, which saves data this version can't read. "
            "Update Popped first."
        )
    numbers = {k: v if isinstance(v := meta.get(k), int) else 0 for k in ("games", "accounts")}
    made = meta.get("made")
    made = made if isinstance(made, (int, float)) else path.stat().st_mtime
    return {
        **out,
        **numbers,
        "version": version,
        "made": made,
        "name": str(meta.get("name") or "")[:80],
    }


# ---------------- restoring ----------------
def units(root: Path):
    """What gets swapped as a whole: files and folders, per account for extra accounts."""
    if not root.is_dir():
        return
    for path in root.iterdir():
        if path.name != "accounts" or not path.is_dir():
            yield path.name
            continue
        for account in path.iterdir():
            if account.is_dir():
                yield from (f"accounts/{account.name}/{p.name}" for p in account.iterdir())


def stage(archive_path: Path, meta_name: str, skip: set, backup=True) -> None:
    """Unpacks a backup or restore point to restore-pending/, for the next start."""
    root, pending = backend.ROOT, backend.ROOT / PENDING
    shutil.rmtree(pending, ignore_errors=True)
    files = pending / "files"
    files.mkdir(parents=True)
    try:
        with zipfile.ZipFile(archive_path) as archive:
            if backup:
                check_names(archive, SKIP)
            meta = json.loads(archive.read(meta_name))
            for item in archive.infolist():
                if item.is_dir() or item.filename == meta_name:
                    continue
                if PurePosixPath(item.filename).name in skip:
                    continue
                dest = (files / item.filename).resolve()
                if not dest.is_relative_to(files.resolve()):
                    raise BadBackup(NOT_A_BACKUP)
                dest.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as src, open(dest, "wb") as out:
                    shutil.copyfileobj(src, out)
                if backup and dest.suffix == ".json":
                    if not isinstance(json.loads(dest.read_bytes()), (dict, list)):
                        raise ValueError(item.filename)
        if backup:
            keep_keys(files)
        new = set(units(files))
        gone = [
            unit
            for unit in units(root)
            if unit not in new and not any(part in skip for part in unit.split("/"))
        ]
        marker = {"remove": gone, "made": meta.get("made"), "backup": backup}
        (pending / "ready.json").write_text(json.dumps(marker), encoding="utf-8")
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
        shutil.rmtree(pending, ignore_errors=True)
        if isinstance(error, OSError) and not isinstance(error, zipfile.BadZipFile):
            message = f"Something went wrong when reading the backup ({error.strerror or error})."
            raise BadBackup(message) from None
        raise BadBackup(DAMAGED) from None
    except BadBackup:
        shutil.rmtree(pending, ignore_errors=True)
        raise


def keep_keys(files: Path) -> None:
    """Backups have no API keys, so the ones on this PC stay."""
    ours = backend.load_json(backend.ROOT / "settings.json", {})
    for path in [files / "settings.json", *files.glob("accounts/*/settings.json")]:
        if path.exists():
            own = backend.load_json(backend.ROOT / path.relative_to(files), {})
            settings = backend.load_json(path, {})
            for key in backend.SECRETS:
                settings[key] = own.get(key) or ours.get(key) or ""
            backend.save_json(path, settings)


def _remove(path: Path) -> None:
    if path.is_dir():
        shutil.rmtree(path)
    else:
        path.unlink(missing_ok=True)


def apply_pending() -> None:
    """At start: puts a staged backup or restore point in place. Safe to run again after a crash."""
    root, pending = backend.ROOT, backend.ROOT / PENDING
    ready = pending / "ready.json"
    if not ready.exists():
        if pending.exists():
            shutil.rmtree(pending, ignore_errors=True)  # Stopped while unpacking.
        return
    files = pending / "files"
    done = {"ok": True}
    try:
        marker = json.loads(ready.read_text(encoding="utf-8"))
        done.update(made=marker.get("made"), backup=marker.get("backup"))
        for unit in marker["remove"]:
            _remove(root / unit)
        for unit in list(units(files)):
            dest = root / unit
            dest.parent.mkdir(parents=True, exist_ok=True)
            if dest.is_dir():
                shutil.rmtree(dest)
            backend._replace(files / unit, dest)
        for account in (root / "accounts").glob("*"):  # Accounts that aren't in the backup.
            if account.is_dir() and not (account / "settings.json").exists():
                shutil.rmtree(account, ignore_errors=True)
        ready.unlink()
        shutil.rmtree(pending, ignore_errors=True)
    except (OSError, ValueError, KeyError) as error:  # Tried again at the next start.
        backend.log_error("restoring a backup", repr(error))
        done["ok"] = False
    save_state(restored=done)


# ---------------- automatic backups ----------------
def state() -> dict:
    data = backend.load_json(backend.ROOT / STATE, {})
    return data if isinstance(data, dict) else {}


def save_state(**changes) -> dict:
    data = {k: v for k, v in {**state(), **changes}.items() if v is not None}
    backend.save_json(backend.ROOT / STATE, data)
    return data


class AutoBackup:
    """One backup a week to the folder you picked."""

    def __init__(self, b, notify=None):
        self.b, self.notify = b, notify
        self.lock = threading.Lock()

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name="backup").start()
        return self

    def loop(self):
        time.sleep(120)  # Let startup and the first refresh go first.
        while True:
            try:
                self.tick()
            except Exception as error:  # noqa: BLE001
                backend.log_error("automatic backup", repr(error))
            time.sleep(1800)

    def tick(self) -> bool:
        now, info = time.time(), state()
        if not info.get("auto") or self.b.low_res() == "game" or self.b.progress.get("running"):
            return False
        if 0 <= now - (info.get("last") or 0) < WEEK:
            return False
        result = self.run()
        late = now - (info.get("last") or info.get("since") or now)
        tell = self.notify and not self.b.settings.get("quiet") and not alertrules.waiting(self.b)
        if not result["ok"] and late > 2 * WEEK and not info.get("warned") and tell:
            text = f"No backup for two weeks. {result['message']}"
            self.notify("Automatic backup", text, "#/settings/backup")
            save_state(warned=True)
        return result["ok"]

    def run(self) -> dict:
        with self.lock:
            folder = Path(state().get("folder") or "")
            # Not made again when it's gone: it can be a USB drive that isn't plugged in.
            if not folder.is_absolute() or not folder.is_dir():
                message = "The folder for backups can't be found."
            else:
                pc = re.sub(r"[^A-Za-z0-9]+", "-", os.environ.get("COMPUTERNAME") or "PC")
                dest = folder / f"Popped-auto-{pc}-{datetime.now():%Y-%m-%d}.popped"
                try:
                    make(dest, auto=True)
                    self.prune(folder, pc)
                    save_state(last=time.time(), file=str(dest), error=None, warned=None)
                    return {"ok": True, "path": str(dest)}
                except OSError as error:
                    why = error.strerror or error
                    message = f"Something went wrong when saving the backup ({why})."
            save_state(error=message)
            return {"ok": False, "message": message}

    @staticmethod
    def prune(folder: Path, pc: str) -> None:
        """Keeps this PC's newest automatic backups. Never touches other files."""
        mine = re.compile(rf"Popped-auto-{re.escape(pc)}-\d{{4}}-\d\d-\d\d\.popped")
        files = sorted(p for p in folder.iterdir() if mine.fullmatch(p.name))
        for old in files[:-KEEP]:
            old.unlink(missing_ok=True)


# ---------------- what the UI calls ----------------
class BackupApi:
    """Settings › Backup."""

    _b: backend.Backend
    _backup_file: Path | None = None  # The file you chose, waiting for your yes.

    def _ask_path(self, kind: str, **options):
        """Windows' own file dialog. Returns the path, or "" when cancelled."""
        import webview

        dialog = getattr(getattr(webview, "FileDialog", None), kind, None)
        if dialog is None:
            dialog = getattr(webview, f"{kind}_DIALOG")
        result = self._b.window.create_file_dialog(dialog, **options)
        return result if isinstance(result, str) else (result[0] if result else "")

    def backup_status(self):
        info = state()
        keys = ("auto", "folder", "last", "error")
        return {**{k: info.get(k) for k in keys}, "keep": KEEP}

    def backup_save(self):
        name = f"Popped-backup-{datetime.now():%Y-%m-%d}.popped"
        if self._b.window is not None:
            path = self._ask_path(
                "SAVE", save_filename=name, file_types=("Popped backup (*.popped)",)
            )
            if not path:
                return {"ok": False, "cancelled": True}
            dest = Path(path)
            if dest.suffix.lower() != ".popped":
                dest = dest.with_name(dest.name + ".popped")
        else:
            (backend.ROOT / "backups").mkdir(exist_ok=True)
            dest = backend.ROOT / "backups" / name
        try:
            make(dest)
        except OSError as error:
            why = error.strerror or error
            return {
                "ok": False,
                "message": f"Something went wrong when saving the backup ({why}).",
            }
        return {"ok": True, "path": str(dest), "size": dest.stat().st_size}

    def _look_at(self, path: Path) -> dict:
        self._backup_file = None
        try:
            info = describe(path)
        except BadBackup as error:
            return {"ok": False, "message": str(error)}
        self._backup_file = path
        return info

    def backup_choose(self):
        """Pick a backup file. Nothing changes until backup_restore."""
        if self._b.window is None:
            return {"ok": False, "message": "This only works in the app."}
        path = self._ask_path("OPEN", file_types=("Popped backup (*.popped;*.json)",))
        return self._look_at(Path(path)) if path else {"ok": False, "cancelled": True}

    def backup_load(self, name, b64):
        """Browser mode: the page sends the file itself."""
        if self._b.window is not None:
            return {"ok": False, "message": NOT_A_BACKUP}
        folder = backend.ROOT / "backups"
        folder.mkdir(exist_ok=True)
        path = folder / ("uploaded" + (".json" if str(name).endswith(".json") else ".popped"))
        path.write_bytes(base64.b64decode(b64))
        return self._look_at(path)

    def backup_waiting(self):
        """Once after a start: a finished restore, or a .popped file you double-clicked."""
        out, info = {}, state()
        if info.get("restored"):
            out["restored"] = {
                **info["restored"],
                "need_key": not self._b.settings.get("key"),
            }
            save_state(restored=None)
        opened = backend.ROOT / OPEN
        if opened.exists():
            path = backend.load_json(opened, {}).get("path")
            opened.unlink(missing_ok=True)
            kind = (path or "").lower().removesuffix("test")  # Test builds add "test".
            if kind.endswith(".poppedpopup"):
                out["popup"] = self.own_popup_peek(Path(path))
            elif kind.endswith(".poppedplan"):
                out["plan"] = self.plan_peek(Path(path))
            elif kind.endswith(".poppedguide"):
                out["guide"] = self.guide_peek(Path(path))
            elif path:
                out["opened"] = self._look_at(Path(path))
        return out

    def backup_restore(self):
        """Puts back the file you chose. Your current data becomes a restore point first."""
        path, updater = self._backup_file, self._b.updater
        if not path or not updater:
            return {"ok": False, "message": "Choose a backup file first."}
        try:
            info = describe(path)  # It may have changed since.
            if info.get("old"):
                data = old_backup(path)
                if not updater.snapshot("restore").get("ok"):
                    return {"ok": False, "message": NOT_SAVED}
                self._restore_old(data)
                self._backup_file = None
                return {"ok": True, "restart": False}
            stage(path, META, SKIP_BACKUP)
        except BadBackup as error:
            return {"ok": False, "message": str(error)}
        return updater.restart_to_restore()

    def _restore_old(self, data: dict) -> None:
        b = self._b
        b.user = backend.typed_merge(backend.DEFAULT_USER, data.get("user"))
        b.clean_user()
        b.save_user()
        b._index()  # Your own game names.
        keep = {k: b.settings.get(k, "") for k in backend.SECRETS}
        saved = data.get("settings")
        saved = saved if isinstance(saved, dict) else {}
        saved = {k: v for k, v in saved.items() if k not in backend.SECRETS}
        saved["alerts"] = alertrules.modes(saved.get("alerts"))
        b.settings = {**backend.typed_merge(backend.DEFAULT_SETTINGS, saved), **keep}
        b.clean_settings()
        b.save_settings()
        if isinstance(data.get("overrides"), dict):
            backend.save_json(backend.F_OVERRIDES, data["overrides"])

    def backup_auto(self, on):
        """Turns automatic backups on or off. The first time it asks for a folder."""
        if on and not state().get("folder"):
            return self.backup_folder()
        save_state(auto=bool(on), since=time.time(), error=None)
        return {"ok": True, **self.backup_status()}

    def backup_folder(self):
        """Pick the folder for automatic backups. Saves the first one right away."""
        if self._b.window is None:
            return {"ok": False, "message": "This only works in the app."}
        path = self._ask_path("FOLDER")
        if not path:
            return {"ok": False, "cancelled": True}
        if Path(path).resolve().is_relative_to(backend.ROOT.resolve()):
            return {"ok": False, "message": "Pick a folder outside Popped's own data folder."}
        save_state(auto=True, folder=str(path), since=time.time(), error=None, warned=None)
        return self.backup_now()

    def backup_now(self):
        result = AutoBackup(self._b).run()
        return {**self.backup_status(), **result}
