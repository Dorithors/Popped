"""Builds the web demo: the UI plus a recording of demo mode.

    python web/build.py <out folder>

Runs demo mode, saves the answers to demo-data.json and copies the UI next to it.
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

# A new demo data folder every time.
DATA = Path(tempfile.mkdtemp(prefix="popped-webdemo-"))
os.environ["POPPED_DATA"] = str(DATA)
sys.path.insert(0, str(ROOT))

import demo  # noqa: E402

demo.install()
demo.RETRO_ART = False
import backend  # noqa: E402
import api  # noqa: E402
import coop  # noqa: E402
from notifier import Notifier  # noqa: E402

STYLES = {
    "steam": ["normal", "rare", "complete"],
    "ps3": ["bronze", "silver", "gold", "platinum"],
    "ps4": ["bronze", "silver", "gold", "platinum"],
    "ps5": ["bronze", "silver", "gold", "platinum"],
    "x360": ["normal", "rare", "complete"],
    "xone": ["normal", "rare", "complete"],
    "xseries": ["normal", "rare", "complete"],
}


PAGES = """bootstrap status home library stats friends_list friends wishlist hidden_games forecast
calendar calendar_events me_overview me_badges me_year play_sessions screenshots challenges
last_week race_candidates alerts accounts news_groups sound_status notifier_status update_status
update_restore_points backup_status menu_sounds discord_status discord_preview stream_status app_icon friends_activity recent_activity downloads_page
goal_history recommend_play counter_runs tag_defs popped_profile quests retro timeline on_this_day records""".split()


def key(name: str, args: list) -> str:
    """Empty arguments at the end don't count, same as demo-api.js."""
    args = list(args)
    while args and args[-1] in (None, False, "", 0, [], {}):
        args.pop()
    return name + ":" + json.dumps(args, separators=(",", ":"))


def as_json(value):
    return json.loads(json.dumps(value, default=str))


def record(api) -> tuple[dict, list[str]]:
    """Every answer the pages ask for, by key."""
    answers: dict[str, object] = {}
    misses: list[str] = []

    def call(name, *args):
        try:
            answers[key(name, list(args))] = as_json(getattr(api, name)(*args))
        except Exception as e:  # noqa: BLE001
            misses.append(f"{name}{args}: {e!r}")

    for name in PAGES:
        call(name)
    for game in api._b.lib.get("games") or []:
        for name in (
            "game",
            "friends_for_game",
            "play_sessions",
            "screenshots",
            "game_files",
            "game_popup",
        ):
            call(name, game["appid"])
    for game in api.retro()["games"]:
        call("retro_game", -game["appid"])
    line = api.timeline()
    call("timeline", "perfect")
    for genre in line["genres"]:
        call("timeline", "genre", genre)
    for tag in line["tags"]:
        call("timeline", "tag", tag["id"])
    no_ach = set(api._b.lib.get("no_achievements") or [])
    for game in api._b.lib.get("owned") or []:
        if game["appid"] in no_ach:  # Games without achievements have a page too.
            for name in ("game", "play_sessions", "screenshots", "game_files"):
                call(name, game["appid"])
    for year in api.me_year().get("years") or []:
        call("me_year", year)
    for friend in api.friends_list().get("friends", []):
        call("friend_profile", friend["steamid"])
        call("recent_activity", friend["steamid"])
    coop.load(api._b)
    call("coop")
    call("coop", True)
    for game in api.coop()["games"]:
        call("coop_game", game["appid"])
        for friend in game["friends"]:
            call("coop_game", game["appid"], friend["sid"])
    for friend in api.friends_list().get("friends", []):
        call("coop_friend", friend["steamid"])
    for style, tiers in STYLES.items():
        for tier in tiers:
            call("preview_notification", style, tier)
        call("preview_notification", style)
    return answers, misses


def main():
    import userprofile

    b = backend.Backend()
    demo.prepare(b)
    b.settings.update({"look": "shelf", "auto_refresh": False})  # No look picker and no refresh.
    b.settings.setdefault("notify", {})["style"] = "steam"
    b.notifier = Notifier(b, lambda payload: None)
    answers, misses = record(api.Api(b))
    answers["_history_all"] = as_json(userprofile.history(b, limit=10**9))

    # No art server, so pages use Steam's own art.
    boot = answers[key("bootstrap", [])]
    if isinstance(boot, dict):
        boot.update({"art_base": "", "demo": True, "frame": "browser"})

    OUT.mkdir(parents=True, exist_ok=True)
    for item in OUT.iterdir():
        shutil.rmtree(item) if item.is_dir() else item.unlink()
    shutil.copytree(ROOT / "ui", OUT, dirs_exist_ok=True)
    data = {"recorded_at": time.time(), "version": backend.VERSION, "calls": answers}
    (OUT / "demo-data.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    shutil.copy2(HERE / "demo-api.js", OUT / "demo-api.js")
    # Load the web backend before the UI's scripts.
    index = OUT / "index.html"
    tag = '<script src="demo-api.js"></script>\n'
    html, found = re.subn(r"(<script\b)", tag + r"\1", index.read_text("utf-8"), count=1)
    assert found == 1, "index.html has no <script> tag"
    html = html.replace("<title>Popped</title>", "<title>Popped: web demo</title>")
    index.write_text(html, encoding="utf-8")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")  # Serve files as they are.
    size = (OUT / "demo-data.json").stat().st_size
    print(f"web demo: {len(answers)} recorded answers, {size / 1e6:.1f} MB, in {OUT}")
    if misses:
        print("not recorded:\n  " + "\n  ".join(misses))
    shutil.rmtree(DATA, ignore_errors=True)


if __name__ == "__main__":
    main()
