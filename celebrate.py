"""100%: which perfect games still get their celebration, and the numbers it shows."""

from __future__ import annotations

import base64
import datetime
import mimetypes

import backend
import notifier
import ownpopup

AT_ONCE = 3  # Finished more at once (a first refresh, say)? Only the newest get a celebration.


def is_perfect(game: dict) -> bool:
    achs = game.get("achievements") or []
    return bool(achs) and len(achs) >= game.get("total_ach", 0) and all(a["achieved"] for a in achs)


def done_at(game: dict) -> int:
    return max((a.get("t") or 0 for a in game["achievements"]), default=0)


def wanted(b) -> bool:
    """Not in Quiet mode: then you can still play it from the game's page."""
    return b.settings["notify"].get("celebrate", True) and not b.settings.get("quiet")


def update(b) -> None:
    """Finds newly finished games. Call it whenever the library changed."""
    games = {g["appid"]: g for g in b.lib.get("games") or []}
    if not games:
        return
    steamid = (b.lib.get("player") or {}).get("steamid")
    done = {appid: done_at(g) for appid, g in games.items() if is_perfect(g)}
    state = b.user.get("perfect")
    if not isinstance(state, dict) or state.get("steamid") != steamid:
        # The first time, or another account: what's perfect already isn't news.
        b.user["perfect"] = {"steamid": steamid, "seen": sorted(done), "told": []}
        b.new_perfect = []
        b.save_user()
        return
    before = {a for a in state.get("seen") or [] if isinstance(a, int)}
    # A game that got new achievements can be finished again.
    seen = {a for a in before if a in done or a not in games}
    new = sorted((a for a in done if a not in seen), key=lambda a: done[a])
    if not wanted(b):
        new = []
    hidden = set(b.user.get("hidden") or [])
    new = [a for a in new if a not in hidden][-AT_ONCE:]
    seen |= set(done) - set(new)
    b.new_perfect = new
    if seen != before:
        state["seen"] = sorted(seen)
        b.save_user()


def waiting(b) -> list[int]:
    """Finished games to celebrate now. Waits until you're done playing."""
    if not b.new_perfect or not wanted(b):
        return []
    # Tools like Wallpaper Engine run all day, so those don't count as playing.
    if notifier.playing():
        return []
    return list(b.new_perfect)


def info(b, appid: int) -> dict | None:
    """The numbers for one perfect game."""
    game = b._games_by_id.get(int(appid))
    if not game or not is_perfect(game):
        return None
    perfect = sorted((done_at(g), g["appid"]) for g in b.lib["games"] if is_perfect(g))
    times = [a["t"] for a in game["achievements"] if a.get("t")]
    first, last = (min(times), max(times)) if times else (0, 0)
    day = datetime.date.fromtimestamp
    known = [a for a in game["achievements"] if a.get("pct") is not None]
    rarest = min(known, key=lambda a: a["pct"], default=None)
    return {
        "appid": game["appid"],
        "name": game["name"],
        "count": len(game["achievements"]),
        "playtime_h": game.get("playtime_h") or 0,
        "first": first,
        "last": last,
        "days": (day(last) - day(first)).days + 1 if times else 0,
        "rarest": rarest and {k: rarest.get(k) for k in ("api", "name", "desc", "icon", "pct")},
        "nth": perfect.index((done_at(game), game["appid"])) + 1,
        "perfect": len(perfect),
    }


class CelebrateApi:
    """What the UI calls: the 100% celebration."""

    _b: backend.Backend

    def perfect_info(self, appid):
        return info(self._b, appid)

    def perfect_seen(self, appid):
        b = self._b
        b.new_perfect = [a for a in b.new_perfect if a != int(appid)]
        state = b.user.get("perfect")
        if isinstance(state, dict) and int(appid) not in state["seen"]:
            state["seen"] = sorted([*state["seen"], int(appid)])
            b.save_user()
        return True

    def perfect_sound(self, appid=0):
        """Your own 100% popup sound as a data: URL, or "" for Popped's fanfare."""
        settings = self._b.settings["notify"]
        style = self._b.user["popup_styles"].get(str(appid)) or settings["style"]
        n = self._b.notifier
        design = ownpopup.design_of(self._b.settings, style)
        own = (
            design
            and design["sound"].get("done") == "file"
            and ownpopup.sound_file(style[4:], "done")
        )
        sound = n and (
            n.game_sound(int(appid or 0), True)
            or (own and own.relative_to(backend.DATA.parent).as_posix())
            or (
                not design and n.custom_sound(style, notifier.tier_for(None, True, settings, style))
            )
        )
        data = ""
        if sound:
            path = (backend.DATA.parent / sound).resolve()
            try:
                mime = mimetypes.guess_type(path.name)[0] or "audio/mpeg"
                data = f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"
            except OSError:
                pass
        return {"sound": data, "volume": float(settings.get("volume", 0.8))}
