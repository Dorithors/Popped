r"""Help > Report a problem: a text file with what's needed to fix a bug.

Nothing is sent anywhere. The file goes to Downloads\Popped.
Left out: API keys and other secrets, your Steam ID, account names and your Windows user name.
"""

from __future__ import annotations

import json
import locale
import os
import platform
import re
import sys
from datetime import datetime
from collections.abc import Callable
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlencode

import backend
import notifier
import steamlocal

ISSUE_URL = "https://github.com/Dorithors/Popped/issues/new"
LOG_LINES = 150  # Newest lines of error.log.
PRIVATE_KEYS = {"user", "steamid", "accounts"}  # Settings that identify you.
WEBVIEW2_KEY = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
WINDOWS_KEY = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"


def scrub(text: str) -> str:
    """Removes Steam IDs, keys and your Windows user name."""
    text = str(text or "")
    home = str(Path.home())
    if len(home) > 3:
        for path in (home, home.replace("\\", "/")):
            text = re.sub(re.escape(path), "%USERPROFILE%", text, flags=re.I)
    for user in {os.environ.get("USERNAME") or "", Path.home().name}:
        if len(user) >= 3:
            text = re.sub(rf"(?<!\w){re.escape(user)}(?!\w)", "<user>", text, flags=re.I)
    text = re.sub(r"\b7656119\d{10}\b", "<steamid>", text)  # SteamID64.
    text = re.sub(r"(?i)\b[0-9a-f]{32}\b", "<key>", text)  # Steam Web API keys.
    text = re.sub(r"\bAIza[0-9A-Za-z_\-]{30,}\b", "<key>", text)  # Google API keys.
    text = re.sub(r"(?i)([?&](?:key|token|access_token|y)=)[^&\s\"']+", r"\1<key>", text)
    return text


def clean_settings(settings: dict) -> dict:
    """Settings without secrets."""
    out = {}
    for key, value in (settings or {}).items():
        secret = re.search(r"(key|token|secret|app_?id|client_?id)$", key, re.I)
        if key in backend.SECRETS or key in PRIVATE_KEYS or key.startswith("_") or secret:
            continue
        out[key] = clean_settings(value) if isinstance(value, dict) else value
    return out


def registry(root, path, name):
    try:
        import winreg

        with winreg.OpenKey(root, path) as key:
            return winreg.QueryValueEx(key, name)[0]
    except OSError:
        return None


def windows_version() -> str:
    if sys.platform != "win32":
        return platform.platform()
    import winreg

    def value(name):
        return registry(winreg.HKEY_LOCAL_MACHINE, WINDOWS_KEY, name)

    build = str(value("CurrentBuild") or platform.version().split(".")[-1])
    update = value("UBR")
    # ProductName says 10 on Windows 11.
    name = "Windows 11" if build.isdigit() and int(build) >= 22000 else "Windows 10"
    parts = [
        name,
        value("EditionID") or "",
        value("DisplayVersion") or "",
        f"(build {build}{'' if update is None else f'.{update}'})",
        "64-bit" if platform.machine().endswith("64") else platform.machine(),
    ]
    return " ".join(part for part in parts if part)


def webview2_version() -> str:
    if sys.platform != "win32":
        return "n/a"
    import winreg

    for root, path in (
        (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\" + WEBVIEW2_KEY),
        (winreg.HKEY_CURRENT_USER, "Software\\" + WEBVIEW2_KEY),
    ):
        found = registry(root, path, "pv")
        if found and found != "0.0.0.0":
            return str(found)
    return "not found"


def screens() -> list[str]:
    if sys.platform != "win32":
        return []
    try:
        import win32util

        out = []
        for number, monitor in enumerate(win32util.monitors(), 1):
            x, y, w, h = monitor["rect"]
            scale = round(monitor["dpi"] / 96 * 100)
            main = " (main)" if monitor["primary"] else ""
            out.append(f"{number}: {w}x{h} at {scale}%{main}, position {x},{y}")
        return out
    except Exception as e:  # noqa: BLE001
        return [f"couldn't read ({type(e).__name__})"]


def package_version(name: str) -> str:
    try:
        return version(name)
    except Exception:  # noqa: BLE001
        return "?"


def language() -> str:
    try:
        return os.environ.get("LANG") or locale.getlocale()[0] or "?"
    except Exception:  # noqa: BLE001
        return "?"


def how_run(b) -> str:
    if backend.DATA.name == "data-demo":
        return "demo mode"
    how = "installed with Popped-Setup" if backend.INSTALLED else "from source"
    if b.browser_mode:
        how += ", in a browser (--browser)"
    return how


def recent_log() -> str:
    try:
        lines = (backend.DATA / "error.log").read_text("utf-8", errors="replace").splitlines()
    except OSError:
        return "(no error.log: no errors were recorded)"
    return "\n".join(lines[-LOG_LINES:]) or "(error.log is empty)"


def own_sounds() -> list[str]:
    folder = backend.DATA / "sounds"
    if not folder.exists():
        return []
    files = (p for p in folder.rglob("*.*") if p.suffix.lower() in (".mp3", ".wav", ".ogg", ".m4a"))
    return sorted(str(p.relative_to(folder)).replace("\\", "/") for p in files)


def popped_lines(b) -> list[str]:
    settings, updater, lib, progress = b.settings, b.updater, b.lib, b.progress
    games = lib.get("games") or []
    perfect = sum(
        1 for g in games if g.get("total_ach") and all(a.get("achieved") for a in g["achievements"])
    )
    notify = {**notifier.DEFAULT_NOTIFY, **(settings.get("notify") or {})}
    sounds = own_sounds()
    running = notifier.running_appid()

    updates = (
        f"Updates: {updater.mode()}, {updater.channel()} channel"
        if updater
        else "Updates: ?, ? channel"
    )
    if updater and updater.state.get("error"):
        updates += f", last check error: {updater.state['error']}"
    title_bar = "Windows title bar" if settings.get("native_titlebar") else "Popped title bar"
    popups = (
        f"Popups: {notify.get('style', '?')} style, position {notify.get('position', '?')}, "
        f"{'on' if notify.get('enabled', True) else 'off'}"
    )
    if sounds:
        popups += f"; own sounds: {', '.join(sounds)}"
    refreshed = lib.get("refreshed_at")
    refresh = (
        f"Last refresh: {datetime.fromtimestamp(refreshed):%Y-%m-%d %H:%M}"
        if isinstance(refreshed, (int, float))
        else "Last refresh: never"
    )
    if progress.get("running"):
        refresh += " (running now)"
    if progress.get("error"):
        refresh += f", error: {progress['error']}"
    steam = f"Steam: {'found' if steamlocal.steam_root() else 'not found'}"
    steam += f", a game is running (app {running})" if running else ", no game running"
    steam += f"; RunningAppID {notifier.read_registry('RunningAppID') or 0}"
    steam += f", marked as running: {notifier.scan_running() or 'none'}"
    return [
        f"Version: {backend.VERSION}",
        f"Runs: {how_run(b)}",
        f"Data format: {backend.DATA_V}",
        updates,
        f"Look: {settings.get('look') or 'not picked yet'}, {title_bar}",
        popups,
        f"Companion: {(settings.get('companion') or {}).get('mode', '?')}",
        f"Library: {len(games)} games with achievements, {perfect} perfect",
        refresh,
        steam,
    ]


def build(b, note: str = "") -> str:
    lines = [
        "Popped problem report",
        f"Made {datetime.now():%Y-%m-%d %H:%M} on this PC. Nothing was sent anywhere.",
        "Left out: API keys, your Steam ID, profile and account names, and your Windows user name.",
        "",
        "== What happened (your words) ==",
        note.strip() or "(nothing written; describe it in the GitHub issue)",
        "",
        "== Popped ==",
        *popped_lines(b),
        "",
        "== PC ==",
        f"Windows: {windows_version()}",
        f"WebView2: {webview2_version()}",
        "Screens: " + ("; ".join(screens()) or "?"),
        f"Python {platform.python_version()}, pywebview {package_version('pywebview')}, "
        f"requests {package_version('requests')}",
        f"Language: {language()}",
        "",
        "== Settings (secrets and personal details left out) ==",
        json.dumps(clean_settings(b.settings), indent=1, sort_keys=True, default=str),
        "",
        f"== error.log (newest {LOG_LINES} lines) ==",
        recent_log(),
    ]
    return scrub("\n".join(lines)) + "\n"


def save(text: str) -> Path:
    folder = backend.downloads_dir() / "Popped"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"Popped-report-{datetime.now():%Y%m%d-%H%M%S}.txt"
    path.write_text(text, encoding="utf-8")
    return path


def issue_url(b) -> str:
    """GitHub's bug form with the known fields filled in."""
    fields = {
        "template": "bug_report.yml",
        "version": backend.VERSION,
        "windows": windows_version(),
        "install": "Installed with Popped-Setup via releases"
        if backend.INSTALLED
        else "Manual installation with source files",
        "screens": "; ".join(screens()),
    }
    return ISSUE_URL + "?" + urlencode(fields)


# What the UI calls.
class ReportApi:
    """What the UI calls: report a problem."""

    _b: backend.Backend
    open_url: Callable[[str], bool]  # From desktop.DesktopApi.

    # Help > Report a problem. Nothing is sent anywhere.
    def report_preview(self, note=""):

        return {"text": build(self._b, str(note or "")[:4000])}

    def report_save(self, note=""):

        try:
            path = save(build(self._b, str(note or "")[:4000]))
        except OSError as e:
            return {
                "ok": False,
                "message": f"Something went wrong when saving the report ({e.strerror or e}).",
            }
        return {"ok": True, "path": str(path)}

    def report_issue(self):

        return self.open_url(issue_url(self._b))
