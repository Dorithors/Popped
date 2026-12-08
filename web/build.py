"""Builds Popped's web demo (GitHub Pages): the real UI plus a recording of the demo backend.

    python web/build.py <out folder>

There is no Python in the browser. This script runs Popped's demo mode here (made-up games, real
Steam art), calls every read-only Api method the pages use, and saves the answers to
demo-data.json. web/demo-api.js answers the UI from that file. The demo is read-only: changes show
a message instead of saving. Live Steam features (store, news, guides, profile lookups) are not
recorded; those pages say they're in the Windows app, so nothing from Steam's store is republished.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "_site").resolve()

# a fresh demo data folder every time (never data/ or data-demo/)
_tmp = Path(tempfile.mkdtemp(prefix="popped-webdemo-"))
os.environ["POPPED_DATA"] = str(_tmp)
sys.path.insert(0, str(ROOT))

import demo  # noqa: E402

demo.install()
import backend  # noqa: E402
from notifier import Notifier  # noqa: E402

STYLES = {"steam": ["normal", "rare", "complete"], "ps3": ["bronze", "silver", "gold", "platinum"],
          "ps4": ["bronze", "silver", "gold", "platinum"], "ps5": ["bronze", "silver", "gold", "platinum"],
          "x360": ["normal", "rare", "complete"], "xone": ["normal", "rare", "complete"],
          "xseries": ["normal", "rare", "complete"]}


def key(name: str, args: list) -> str:
    """Same as demo-api.js: trailing empty arguments don't count (game(5) == game(5, false))."""
    a = list(args)
    while a and a[-1] in (None, False, "", 0, [], {}):
        a.pop()
    return name + ":" + json.dumps(a, separators=(",", ":"))


def main():
    b = backend.Backend()
    demo.prepare(b)
    b.settings.update({"look": "shelf", "auto_refresh": False})   # no look picker, no refresh in the demo
    b.settings.setdefault("notify", {})["style"] = "steam"
    n = Notifier(b, lambda p: None)
    b.notifier = n
    api = backend.Api(b)
    rec: dict[str, object] = {}
    misses: list[str] = []

    def r(name, *args):
        try:
            rec[key(name, list(args))] = json.loads(json.dumps(getattr(api, name)(*args), default=str))
        except Exception as e:  # noqa: BLE001  record what works, report the rest
            misses.append(f"{name}{args}: {e!r}")

    for m in ("bootstrap", "status", "home", "library", "stats", "friends_list", "friends", "wishlist", "hidden_games",
              "forecast", "calendar", "calendar_events", "me_overview", "me_badges", "me_year", "play_sessions",
              "screenshots", "challenges", "last_week", "race_candidates", "alerts", "accounts", "news_groups",
              "sound_status", "notifier_status", "update_status", "update_restore_points", "discord_status", "app_icon",
              "friends_activity", "recent_activity"):
        r(m)
    lib = b.lib.get("games") or []
    for g in lib:
        a = g["appid"]
        r("game", a)
        r("friends_for_game", a)
        r("play_sessions", a)
        r("screenshots", a)
    for y in (api.me_year() or {}).get("years") or []:
        r("me_year", y)
    for f in (api.friends_list() or {}).get("friends", []) if isinstance(api.friends_list(), dict) else (api.friends_list() or []):
        sid = f.get("steamid") if isinstance(f, dict) else None
        if sid:
            r("friend_profile", sid)
            r("recent_activity", sid)
    for style, tiers in STYLES.items():
        for t in tiers:
            r("preview_notification", style, t)
        r("preview_notification", style)
    import userprofile
    rec["_history_all"] = json.loads(json.dumps(userprofile.history(b, limit=10**9), default=str))

    # the UI's bootstrap: browser-style (no art server, so pages use Steam's own art addresses)
    boot = rec.get(key("bootstrap", []))
    if isinstance(boot, dict):
        boot["art_base"] = ""
        boot["demo"] = True
        boot["frame"] = "browser"   # page menus only, no window buttons

    data = {"recorded_at": time.time(), "version": backend.VERSION, "calls": rec}
    OUT.mkdir(parents=True, exist_ok=True)
    for item in OUT.iterdir():
        shutil.rmtree(item) if item.is_dir() else item.unlink()
    shutil.copytree(ROOT / "ui", OUT, dirs_exist_ok=True)
    (OUT / "demo-data.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    shutil.copy2(HERE / "demo-api.js", OUT / "demo-api.js")
    # load the web backend before the UI's own scripts
    idx = OUT / "index.html"
    html = idx.read_text(encoding="utf-8")
    html, k = re.subn(r"(<script\b)", '<script src="demo-api.js"></script>\n\\1', html, count=1)
    assert k == 1, "index.html has no <script> tag"
    html = html.replace("<title>Popped</title>", "<title>Popped: web demo</title>")
    idx.write_text(html, encoding="utf-8")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")   # serve files as they are
    size = (OUT / "demo-data.json").stat().st_size
    print(f"web demo: {len(rec)} recorded answers, {size / 1e6:.1f} MB, in {OUT}")
    if misses:
        print("not recorded:\n  " + "\n  ".join(misses))
    shutil.rmtree(_tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
