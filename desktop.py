"""Popped on your PC: sounds, the app icon, shortcuts, Start with Windows, files,
and accounts.
"""

from __future__ import annotations


import os
import re
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

import backend
import steamlocal


def start_game(appid: int) -> bool:
    """Starts a game through Steam. When Steam is closed it starts in the tray, without its window.
    True: Steam had to start first. Popped.exe --play does the same (launcher/Popped.cs)."""
    url = f"steam://rungameid/{appid}"
    if sys.platform != "win32":
        webbrowser.open(url)
        return False
    import retro

    # Not from the registry: Steam's note there can stay behind after it closed.
    running = any(program.lower() == "steam.exe" for program in retro.running_programs())
    root = steamlocal.steam_root()
    if not running and root and (root / "steam.exe").exists():
        try:
            subprocess.Popen(
                [str(root / "steam.exe"), "-silent", "-applaunch", str(appid)], cwd=str(root)
            )
            return True
        except OSError:
            pass  # Then the normal way.
    os.startfile(url)  # type: ignore[attr-defined]
    return False


def _clipboard_png(data: bytes) -> bool:
    import ctypes
    from ctypes import wintypes

    u, k = ctypes.windll.user32, ctypes.windll.kernel32
    u.OpenClipboard.argtypes = (wintypes.HWND,)
    u.SetClipboardData.argtypes = (wintypes.UINT, wintypes.HANDLE)
    u.SetClipboardData.restype = wintypes.HANDLE
    u.RegisterClipboardFormatW.argtypes = (wintypes.LPCWSTR,)
    k.GlobalAlloc.argtypes = (wintypes.UINT, ctypes.c_size_t)
    k.GlobalAlloc.restype = wintypes.HGLOBAL
    k.GlobalLock.argtypes = (wintypes.HGLOBAL,)
    k.GlobalLock.restype = ctypes.c_void_p
    k.GlobalUnlock.argtypes = (wintypes.HGLOBAL,)
    fmt = u.RegisterClipboardFormatW("PNG")
    h = k.GlobalAlloc(0x0002, len(data))  # GMEM_MOVEABLE.
    if not h:
        return False
    ptr = k.GlobalLock(h)
    ctypes.memmove(ptr, data, len(data))
    k.GlobalUnlock(h)
    if not u.OpenClipboard(None):
        return False
    try:
        u.EmptyClipboard()
        return bool(u.SetClipboardData(fmt, h))
    finally:
        u.CloseClipboard()


SOUND_STYLES = ("steam", "ps5", "ps4", "ps3", "xseries", "xone", "x360")


SOUND_EXTS = ("mp3", "wav", "ogg", "m4a")


STEAM_ACH_SOUND = "deck_ui_achievement_toast.wav"  # Steam's own achievement sound.


def sound_tiers(style: str) -> tuple:
    return (
        ("bronze", "silver", "gold", "platinum")
        if style.startswith("ps")
        else ("normal", "rare", "complete")
    )


def _sound_file(folder: Path, tier: str):
    for ext in SOUND_EXTS:
        f = folder / f"{tier}.{ext}"
        if f.exists():
            return f
    return None


def _sound_origin(f) -> str:
    if not f:
        return "builtin"
    marker = f.with_name(f.name + ".from")
    return "steam" if marker.exists() else "yours"


def save_sound(folder: Path, name: str, filename, b64) -> dict:
    """Saves a sound file you picked as folder/name."""
    import base64

    ext = Path(str(filename)).suffix.lower().lstrip(".")
    if ext not in SOUND_EXTS:
        return {"ok": False, "message": "Use an .mp3, .wav, .ogg or .m4a file."}
    try:
        data = base64.b64decode(b64 or "", validate=True)
    except ValueError:
        return {"ok": False, "message": "Something went wrong when reading this file."}
    if not data or len(data) > 8 * 1024 * 1024:
        return {"ok": False, "message": "Sound files must be smaller than 8 MB."}
    folder.mkdir(parents=True, exist_ok=True)
    _clear_sound(folder, name)
    (folder / f"{name}.{ext}").write_bytes(data)
    return {"ok": True}


def _clear_sound(folder: Path, tier: str):
    for ext in SOUND_EXTS:
        for f in (folder / f"{tier}.{ext}", folder / f"{tier}.{ext}.from"):
            if f.exists():
                f.unlink()


def _steam_sounds_dir():
    try:
        from notifier import steam_path

        p = steam_path()
    except Exception:  # noqa: BLE001
        p = None
    d = Path(p) / "steamui" / "sounds" if p else None
    return d if d and d.is_dir() else None


def write_startup_script(f: Path) -> None:
    exe = Path(sys.executable)
    pyw = exe.with_name("pythonw.exe") if exe.name.lower() == "python.exe" else exe
    script = backend.HERE / "popped.py"
    # Starts Popped hidden in the tray.
    f.write_text(
        'CreateObject("WScript.Shell").Run """'
        + str(pyw)
        + '"" ""'
        + str(script)
        + '"" --tray", 0, False\r\n',
        encoding="utf-8",
    )


def migrate_startup() -> None:
    """Popped used to be called easy100: replace its old startup entry."""
    new = startup_file()
    if not new:
        return
    old = new.with_name("easy100-notifier.vbs")
    try:
        if old.exists():
            write_startup_script(new)
            old.unlink()
        elif new.exists() and "--notifier" in new.read_text(encoding="utf-8", errors="replace"):
            write_startup_script(
                new
            )  # Popups-only entry from before the tray: start Popped in the tray instead.
        elif (
            new.exists()
            and backend.INSTALLED
            and str(backend.HERE / "popped.py")
            not in new.read_text(encoding="utf-8", errors="replace")
        ):
            write_startup_script(
                new
            )  # Made by a copy run from another folder: start the installed one.
    except OSError:
        pass


def startup_file() -> Path | None:
    if sys.platform != "win32":
        return None
    appdata = os.environ.get("APPDATA")
    if not appdata:
        return None
    return (
        Path(appdata)
        / "Microsoft"
        / "Windows"
        / "Start Menu"
        / "Programs"
        / "Startup"
        / "Popped-popups.vbs"
    )


class DesktopApi:
    """What the UI calls: sounds, icon, shortcuts, files, and accounts."""

    _b: backend.Backend

    # ---------------- app icon (Settings › Look & window) ----------------
    def app_icon(self):
        import appicon

        cus = appicon.custom_files(backend.DATA)
        ico, png = appicon.current(backend.DATA)
        v = int(max(ico.stat().st_mtime, png.stat().st_mtime if png else 0))
        return {
            "custom": bool(cus),
            "preview": bool(png),
            "v": v,
            "name": ico.name,
            "shortcuts": {k: p.exists() for k, p in appicon.shortcut_paths().items()}
            if sys.platform == "win32"
            else {},
        }

    def set_text_size(self, size, full=False):
        """Settings › Style › Text size, and Ctrl +/-/0. full = the one for full screen.
        Returns the size used."""
        b = self._b
        try:
            size = int(size)
        except (TypeError, ValueError):
            size = 100
        if full:
            b.settings["full_text"] = size if size in backend.FULL_TEXT_SIZES else 150
        else:
            b.settings["text_size"] = size if size in backend.TEXT_SIZES else 100
        b.save_settings()
        fn = b.ui_hooks.get("text_size")
        size = b.settings["full_text" if full else "text_size"]
        return {"size": size, "used": fn() if fn else size}

    def hotkeys(self, pause=None):
        """The keys that work in every app: {id: {"key", "ok"}}. pause=True lets go of them for
        a moment, so the settings page can record one; False takes them back."""
        fn = self._b.ui_hooks.get("hotkeys")
        return fn(pause) if fn else {}

    def set_app_icon(self, filename, b64):
        """Your own .ico or .png as Popped's icon."""
        import appicon
        import base64

        try:
            raw = base64.b64decode(b64 or "", validate=True)
        except ValueError:
            return {"ok": False, "message": "Something went wrong when reading this file."}
        err = appicon.save_custom(backend.DATA, str(filename or ""), raw)
        if err:
            return {"ok": False, "message": err}
        self._icon_changed()
        return {"ok": True, **self.app_icon()}

    def clear_app_icon(self):
        import appicon

        appicon.clear_custom(backend.DATA)
        self._icon_changed()
        return {"ok": True, **self.app_icon()}

    def _icon_changed(self):
        fn = self._b.ui_hooks.get("icon_changed")
        if fn:
            threading.Thread(target=fn, daemon=True).start()

    def make_shortcuts(self):
        """Makes or repairs the shortcuts on the desktop and in the Start menu."""
        import appicon

        if sys.platform != "win32":
            return {"ok": False, "message": "Shortcuts are a Windows feature."}
        made = appicon.make_shortcuts(backend.HERE / "popped.py", appicon.current(backend.DATA)[0])
        if made and all(made.values()):
            self._b.settings["shortcuts_made"] = 2  # 2: they start Popped.exe.
            self._b.save_settings()
            return {"ok": True, "message": "Shortcuts added to your desktop and Start menu!"}
        return {"ok": False, "message": "Something went wrong when making the shortcuts."}

    # Popup sounds: your own files, or Steam's own sound.
    def sound_status(self):
        base = backend.DATA / "sounds"
        out = {}
        for style in SOUND_STYLES:
            for tier in sound_tiers(style):
                f = _sound_file(base / style, tier)
                out[f"{style}/{tier}"] = {"file": f.name if f else "", "from": _sound_origin(f)}
        steam_dir = _steam_sounds_dir()
        return {
            "sounds": out,
            "steam": bool(steam_dir and (steam_dir / STEAM_ACH_SOUND).exists()),
            "folder": str(base),
        }

    def set_sound(self, style, tier, filename, b64):
        if style not in SOUND_STYLES or tier not in sound_tiers(style):
            return {"ok": False, "message": "Unknown popup style or tier."}
        return save_sound(backend.DATA / "sounds" / style, tier, filename, b64)

    def clear_sound(self, style, tier):
        if style in SOUND_STYLES and tier in sound_tiers(style):
            _clear_sound(backend.DATA / "sounds" / style, tier)
        return {"ok": True}

    def use_steam_sound(self, style, tiers=None):
        """Copies Steam's achievement sound from your Steam install into data/sounds."""
        src = _steam_sounds_dir()
        src = src / STEAM_ACH_SOUND if src else None
        if not src or not src.exists():
            return {
                "ok": False,
                "message": "Steam's achievement sound wasn't found in your Steam folder.",
            }
        if style not in SOUND_STYLES:
            return {"ok": False, "message": "Unknown popup style."}
        folder = backend.DATA / "sounds" / style
        folder.mkdir(parents=True, exist_ok=True)
        for tier in tiers or sound_tiers(style):
            if tier in sound_tiers(style):
                _clear_sound(folder, tier)
                (folder / f"{tier}.wav").write_bytes(src.read_bytes())
                (folder / f"{tier}.wav.from").write_text("steam", encoding="utf-8")
        return {"ok": True}

    # ---------------- accounts ----------------
    def steam_accounts(self):
        """Steam accounts on this PC, for the connect page."""
        return steamlocal.accounts()

    def accounts(self):
        """Every Steam account in Popped: the main one and extras."""

        def info(folder: Path, main: bool):
            st = backend.load_json(folder / "settings.json", {})
            lf = folder / "library.json"
            lib = (
                backend.load_json(lf, {}) if lf.exists() and lf.stat().st_size < 80_000_000 else {}
            )
            p = lib.get("player") or {}
            return {
                "id": "main" if main else folder.name,
                "name": p.get("name") or st.get("user") or folder.name,
                "avatar": p.get("avatar", ""),
                "games": len(lib.get("games") or []),
                "current": folder.resolve() == backend.DATA.resolve(),
                "refreshed_at": lib.get("refreshed_at"),
            }

        out = []
        if (backend.ROOT / "settings.json").exists():
            out.append(info(backend.ROOT, True))
        acc = backend.ROOT / "accounts"
        if acc.is_dir():
            out += [
                info(f, False)
                for f in sorted(acc.iterdir())
                if f.is_dir() and (f / "settings.json").exists()
            ]
        return {"accounts": out, "demo": backend.DATA.name == "data-demo"}

    def add_account(self, profile):
        """Adds another Steam account. The API key and your look and popup settings are copied."""
        b = self._b
        if backend.DATA.name == "data-demo":
            return {"ok": False, "message": "Accounts can't be added in demo mode."}
        import friends

        try:
            sid = b.resolve_profile(profile)
        except friends.NoAnswer:
            return {"ok": False, "message": "Steam didn't answer. Try again in a bit."}
        if not sid:
            return {"ok": False, "message": "This Steam profile wasn't found."}
        if sid == (b.lib.get("player") or {}).get("steamid") or any(
            a["id"] == sid for a in self.accounts()["accounts"]
        ):
            return {"ok": False, "message": "This account is already added."}
        folder = backend.ROOT / "accounts" / sid
        folder.mkdir(parents=True, exist_ok=True)
        # RetroAchievements belongs to a person, so it isn't copied.
        own = ("user", "shelves", "_sort_v2", "ra_key", "retro")
        keep = {k: v for k, v in b.settings.items() if k not in own}
        backend.save_json(folder / "settings.json", {**keep, "user": sid})
        return {"ok": True, "id": sid}

    def switch_account(self, acc_id):
        """Restarts Popped on another account."""
        if acc_id == "main":
            folder = backend.ROOT
        else:
            folder = backend.ROOT / "accounts" / re.sub(r"\D", "", str(acc_id))
        if not (folder / "settings.json").exists():
            return {"ok": False, "message": "This account doesn't exist."}
        quit_fn = self._b.ui_hooks.get("quit")
        if not quit_fn:
            return {"ok": False, "message": "Switching accounts only works in the app."}
        import subprocess

        env = {**os.environ}
        env.pop("EASY100_DATA", None)
        if folder.resolve() == backend.DEFAULT_DATA.resolve():
            env.pop("POPPED_DATA", None)  # The main account: no override needed.
        else:
            env["POPPED_DATA"] = str(folder)  # An extra account, or a main folder from POPPED_DATA.
        exe = Path(sys.executable)
        pyw = (
            exe.with_name("pythonw.exe")
            if exe.name.lower() == "python.exe" and exe.with_name("pythonw.exe").exists()
            else exe
        )

        def go():
            time.sleep(0.3)
            subprocess.Popen(
                [str(pyw), str(backend.HERE / "popped.py")],
                env=env,
                cwd=str(backend.HERE),
                creationflags=0x00000008 | 0x00000200 if sys.platform == "win32" else 0,
            )  # Detached, new group.
            quit_fn()

        threading.Thread(target=go, daemon=True).start()
        return {"ok": True}

    def remove_account(self, acc_id):
        """Deletes an extra account's data. Never the main account or the one in use."""
        sid = re.sub(r"\D", "", str(acc_id))
        folder = backend.ROOT / "accounts" / sid
        if not sid or not folder.is_dir():
            return {"ok": False, "message": "This account doesn't exist."}
        if folder.resolve() == backend.DATA.resolve():
            return {"ok": False, "message": "Switch to another account first."}
        import shutil

        shutil.rmtree(folder, ignore_errors=True)
        return {"ok": True}

    # Share cards: save to Pictures\Popped, copy or show in Explorer.
    def save_share(self, name, data_url):
        import base64
        import re as _re

        m = _re.match(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$", str(data_url or ""))
        if not m:
            return {"ok": False, "message": "Something went wrong when reading this image."}
        data = base64.b64decode(m.group(1))
        if len(data) > 20_000_000:
            return {"ok": False, "message": "This image is too large."}
        folder = backend._pictures_dir() / "Popped"
        folder.mkdir(parents=True, exist_ok=True)
        stem = _re.sub(r"[^\w\- ]+", "", str(name or "Popped card")).strip()[:80] or "Popped card"
        path = folder / f"{stem}.png"
        i = 2
        while path.exists():
            path = folder / f"{stem} ({i}).png"
            i += 1
        path.write_bytes(data)
        return {"ok": True, "path": str(path)}

    def show_file(self, path):
        p = Path(str(path))
        import subprocess

        if p.exists() and p.parent.name == "Popped" and sys.platform == "win32":
            subprocess.Popen(["explorer", "/select,", str(p)])
            return True
        return False

    def open_notices(self):
        """Help › About: the third-party notices file."""
        f = backend.HERE / "THIRD-PARTY-NOTICES.txt"
        if f.exists() and sys.platform == "win32":
            os.startfile(str(f))  # noqa: S606 (a text file Popped ships itself)
            return {"ok": True}
        return self.open_url("https://github.com/Dorithors/Popped/blob/main/LICENSE")

    def open_url(self, url):
        if isinstance(url, str) and re.match(r"^(https?|steam)://", url):
            if url.startswith("steam://"):
                try:
                    if sys.platform != "win32":
                        raise OSError
                    game = re.match(r"^steam://(?:rungameid|run)/(\d+)/?$", url)
                    if game:
                        appid = int(game.group(1))
                        self._b.run.launched(appid, start_game(appid))
                    else:
                        os.startfile(url)  # type: ignore[attr-defined]
                except OSError:  # No Steam installed: open the store page in the browser.
                    m = re.match(r"^steam://(?:store|install|run)/(\d+)", url)
                    if m:
                        webbrowser.open(f"https://store.steampowered.com/app/{m.group(1)}")
                    elif url.startswith("steam://openurl/https://"):
                        webbrowser.open(url[len("steam://openurl/") :])
            else:
                webbrowser.open(url)
        return True

    def copy_png(self, data_url):
        """Copies a PNG when the page can't write the clipboard itself."""
        import base64

        m = re.match(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$", str(data_url or ""))
        if not m or sys.platform != "win32":
            return {"ok": False}
        return {"ok": _clipboard_png(base64.b64decode(m.group(1)))}

    def set_startup(self, on):
        f = startup_file()
        if not f:
            return {"ok": False, "message": "Starting with Windows only works on Windows."}
        if on:
            write_startup_script(f)
        elif f.exists():
            f.unlink()
        return {"ok": True}
