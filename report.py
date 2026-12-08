"""Help > Report a problem: one text file with what's needed to fix a bug, made on your PC.

Nothing is sent anywhere. The file goes to Downloads\\Popped, and Popped can open GitHub's bug form
with the version and Windows fields already filled in, so you attach the file yourself.

Left out on purpose: API keys and every other secret setting, your Steam ID, profile and account
names, and your Windows user name (paths show %USERPROFILE% instead). The text is shown in full
before it's saved, so you can see exactly what's in it.
"""
from __future__ import annotations

import json
import os
import platform
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode

import backend

ISSUE_URL = "https://github.com/Dorithors/Popped/issues/new"
LOG_LINES = 150               # newest lines of error.log in the report
PRIVATE_KEYS = {"user", "steamid", "accounts"}   # settings that identify you
WV2_KEY = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"


# ------------------------------------------------------------------ scrubbing
def scrub(text: str) -> str:
    """Remove what identifies you or could be misused: Steam IDs, keys, your Windows user name."""
    t = str(text or "")
    home = str(Path.home())
    if home and len(home) > 3:
        t = re.sub(re.escape(home), "%USERPROFILE%", t, flags=re.I)
        t = re.sub(re.escape(home.replace("\\", "/")), "%USERPROFILE%", t, flags=re.I)
    for user in {os.environ.get("USERNAME") or "", Path.home().name}:
        if len(user) >= 3:
            t = re.sub(rf"(?<![\w]){re.escape(user)}(?![\w])", "<user>", t, flags=re.I)
    t = re.sub(r"\b7656119\d{10}\b", "<steamid>", t)                 # SteamID64
    t = re.sub(r"(?i)\b[0-9a-f]{32}\b", "<key>", t)                   # Steam Web API keys and the like
    t = re.sub(r"\bAIza[0-9A-Za-z_\-]{30,}\b", "<key>", t)            # Google API keys
    t = re.sub(r"(?i)([?&](?:key|token|access_token)=)[^&\s\"']+", r"\1<key>", t)
    return t


def clean_settings(s: dict) -> dict:
    """Settings without secrets or anything that identifies you."""
    out = {}
    for k, v in (s or {}).items():
        if k in backend.SECRETS or k in PRIVATE_KEYS or k.startswith("_") or re.search(r"(key|token|secret|app_?id|client_?id)$", k, re.I):
            continue
        out[k] = clean_settings(v) if isinstance(v, dict) else v
    return out


# ------------------------------------------------------------------ system details
def _reg(root, path, name):
    try:
        import winreg
        with winreg.OpenKey(root, path) as k:
            return winreg.QueryValueEx(k, name)[0]
    except OSError:
        return None


def windows_version() -> str:
    if not sys.platform.startswith("win"):
        return platform.platform()
    import winreg
    cv = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"
    build = str(_reg(winreg.HKEY_LOCAL_MACHINE, cv, "CurrentBuild") or platform.version().split(".")[-1])
    ubr = _reg(winreg.HKEY_LOCAL_MACHINE, cv, "UBR")
    name = "Windows 11" if build.isdigit() and int(build) >= 22000 else "Windows 10"   # ProductName says 10 on 11
    edition = _reg(winreg.HKEY_LOCAL_MACHINE, cv, "EditionID") or ""
    disp = _reg(winreg.HKEY_LOCAL_MACHINE, cv, "DisplayVersion") or ""
    return " ".join(x for x in [name, edition, disp, f"(build {build}{'.' + str(ubr) if ubr is not None else ''})",
                                "64-bit" if platform.machine().endswith("64") else platform.machine()] if x)


def webview2_version() -> str:
    if not sys.platform.startswith("win"):
        return "n/a"
    import winreg
    for root, path in ((winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node" + "\\" + WV2_KEY),
                       (winreg.HKEY_CURRENT_USER, r"Software" + "\\" + WV2_KEY)):
        v = _reg(root, path, "pv")
        if v and v != "0.0.0.0":
            return str(v)
    return "not found"


def screens() -> list[str]:
    if not sys.platform.startswith("win"):
        return []
    try:
        import ctypes
        import win32util
        out = []
        for i, m in enumerate(win32util.monitors(), 1):
            dpi = ctypes.c_uint(96)
            try:
                ctypes.windll.shcore.GetDpiForMonitor(ctypes.c_void_p(m["hmon"]), 0, ctypes.byref(dpi), ctypes.byref(ctypes.c_uint()))
            except Exception:  # noqa: BLE001
                pass
            x, y, w, h = m["rect"]
            out.append(f"{i}: {w}x{h} at {round(dpi.value / 96 * 100)}%{' (main)' if m['primary'] else ''}, position {x},{y}")
        return out
    except Exception as e:  # noqa: BLE001
        return [f"couldn't read ({type(e).__name__})"]


def _pkg(name):
    try:
        from importlib.metadata import version
        return version(name)
    except Exception:  # noqa: BLE001
        return "?"


def how_run(b) -> str:
    if backend.DATA.name == "data-demo":
        return "demo mode"
    how = "installed with Popped-Setup" if backend.INSTALLED else "from source"
    if getattr(b, "browser_mode", False):
        how += ", in a browser (--browser)"
    return how


def recent_log() -> str:
    f = backend.DATA / "error.log"
    try:
        lines = f.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return "(no error.log: no errors were recorded)"
    return "\n".join(lines[-LOG_LINES:]) or "(error.log is empty)"


def build(b, note: str = "") -> str:
    s = b.settings or {}
    up = getattr(b, "updater", None)
    lib = getattr(b, "lib", None) or {}
    games = lib.get("games") or []
    games = list(games.values()) if isinstance(games, dict) else games
    perfect = sum(1 for g in games if isinstance(g, dict) and g.get("total_ach")
                  and all(a.get("achieved") for a in g.get("achievements") or []))
    prog = getattr(b, "progress", None) or {}
    try:
        import notifier
        notify = {**notifier.DEFAULT_NOTIFY, **(s.get("notify") or {})}
    except Exception:  # noqa: BLE001
        notify = s.get("notify") or {}
    try:
        import notifier
        running = notifier.running_appid()
    except Exception:  # noqa: BLE001
        running = None
    steam = None
    try:
        import steamlocal
        steam = steamlocal.steam_root()
    except Exception:  # noqa: BLE001
        pass
    sounds = sorted(str(p.relative_to(backend.DATA / "sounds")).replace("\\", "/")
                    for p in (backend.DATA / "sounds").rglob("*.*") if p.suffix.lower() in (".mp3", ".wav", ".ogg", ".m4a")) \
        if (backend.DATA / "sounds").exists() else []
    lines = [
        "Popped problem report",
        f"Made {datetime.now():%Y-%m-%d %H:%M} on this PC. Nothing was sent anywhere.",
        "Left out: API keys, your Steam ID, profile and account names, and your Windows user name.",
        "",
        "== What happened (your words) ==",
        note.strip() or "(nothing written; describe it in the GitHub issue)",
        "",
        "== Popped ==",
        f"Version: {backend.VERSION}",
        f"Runs: {how_run(b)}",
        f"Data format: {backend.DATA_V}",
        f"Updates: {up.mode() if up else '?'}, {up.channel() if up else '?'} channel" + (f", last check error: {up.st.get('error')}" if up and up.st.get('error') else ""),
        f"Look: {s.get('look') or 'not picked yet'}, {'Windows title bar' if s.get('native_titlebar') else 'Popped title bar'}",
        f"Popups: {notify.get('style', '?')} style, position {notify.get('position', '?')}, {'on' if notify.get('enabled', True) else 'off'}"
        + (f"; own sounds: {', '.join(sounds)}" if sounds else ""),
        f"Companion: {(s.get('companion') or {}).get('mode', '?')}",
        f"Library: {len(games)} games with achievements, {perfect} perfect",
        f"Last refresh: {datetime.fromtimestamp(lib['refreshed_at']).strftime('%Y-%m-%d %H:%M') if isinstance(lib.get('refreshed_at'), (int, float)) else 'never'}"
        + (" (running now)" if prog.get("running") else "") + (f", error: {prog.get('error')}" if prog.get("error") else ""),
        f"Steam: {'found' if steam else 'not found'}" + (f", a game is running (app {running})" if running else ", no game running"),
        "",
        "== PC ==",
        f"Windows: {windows_version()}",
        f"WebView2: {webview2_version()}",
        "Screens: " + ("; ".join(screens()) or "?"),
        f"Python {platform.python_version()}, pywebview {_pkg('pywebview')}, requests {_pkg('requests')}",
        f"Language: {os.environ.get('LANG') or _locale()}",
        "",
        "== Settings (secrets and personal details left out) ==",
        json.dumps(clean_settings(s), indent=1, sort_keys=True, default=str),
        "",
        f"== error.log (newest {LOG_LINES} lines) ==",
        recent_log(),
    ]
    return scrub("\n".join(lines)) + "\n"


def _locale() -> str:
    try:
        import locale
        return locale.getlocale()[0] or "?"
    except Exception:  # noqa: BLE001
        return "?"


def save(text: str) -> Path:
    folder = backend.downloads_dir() / "Popped"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"Popped-report-{datetime.now():%Y%m%d-%H%M%S}.txt"
    path.write_text(text, encoding="utf-8")
    return path


def issue_url(b) -> str:
    """GitHub's bug form with the fields Popped knows already filled in (field ids from bug_report.yml)."""
    how = how_run(b)
    run = ("Demo mode (--demo)" if how == "demo mode" else "In a browser (--browser)" if "browser" in how
           else "Installed with Popped-Setup" if backend.INSTALLED else "From source (python popped.py)")
    q = {"template": "bug_report.yml", "version": backend.VERSION, "windows": windows_version(), "install": run,
         "screens": "; ".join(screens())}
    return ISSUE_URL + "?" + urlencode(q)


if __name__ == "__main__":
    print(scrub(f"{Path.home()}\\x 76561197960287930 0123456789abcdef0123456789ABCDEF ?key=abc&x=1"))
    print(windows_version(), webview2_version(), screens(), time.time() > 0)
