"""Moments in YouTube guide videos: a video and a second, saved for an achievement.

`user.moments` {"<appid>": [{id, api, vid, t, title, channel, at}]}. They travel in shared guides.
"""

from __future__ import annotations

import re
import secrets
import time

import backend

MOST = 300  # A game.
VID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def _text(v, n) -> str:
    return re.sub(r"[\x00-\x1f]", " ", str(v or "")).strip()[:n]


def one(m) -> dict | None:
    """A moment with only what Popped saves, or None."""
    if not isinstance(m, dict) or not VID.match(str(m.get("vid") or "")):
        return None
    api = str(m.get("api") or "")[:200]
    try:
        t = int(float(m.get("t") or 0))
    except (TypeError, ValueError):
        return None
    if not api or not 0 <= t <= 24 * 3600:
        return None
    mid = str(m.get("id") or "")
    return {
        "id": mid if re.fullmatch(r"[0-9a-f]{8}", mid) else secrets.token_hex(4),
        "api": api,
        "vid": m["vid"],
        "t": t,
        "title": _text(m.get("title"), 200),
        "channel": _text(m.get("channel"), 100),
        "at": int(m.get("at") or 0) if str(m.get("at") or "0").isdigit() else 0,
    }


def clean(u: dict) -> None:
    raw = u.get("moments")
    out = {}
    for appid, items in raw.items() if isinstance(raw, dict) else []:
        if not str(appid).isdigit() or not isinstance(items, list):
            continue
        ok = [m for m in (one(x) for x in items[:MOST]) if m]
        if ok:
            out[str(int(appid))] = ok
    u["moments"] = out


def of_game(b, appid: int) -> list:
    return list((b.user.get("moments") or {}).get(str(int(appid)), []))


def merge(b, appid: int, items) -> int:
    """Moments from a shared guide: the ones you don't have yet are added."""
    have = (b.user.setdefault("moments", {})).setdefault(str(int(appid)), [])
    seen = {(m["api"], m["vid"], m["t"]) for m in have}
    n = 0
    for x in items if isinstance(items, list) else []:
        m = one(x)
        if m and (m["api"], m["vid"], m["t"]) not in seen and len(have) < MOST:
            m["id"] = secrets.token_hex(4)
            have.append(m)
            seen.add((m["api"], m["vid"], m["t"]))
            n += 1
    if not have:
        b.user["moments"].pop(str(int(appid)), None)
    return n


class MomentsApi:
    _b: backend.Backend

    def moments(self, appid):
        return of_game(self._b, int(appid))

    def moment_add(self, appid, api, video, t):
        video = video if isinstance(video, dict) else {}
        m = one(
            {
                "api": api,
                "vid": video.get("id"),
                "t": t,
                "title": video.get("title"),
                "channel": video.get("channel"),
                "at": int(time.time()),
            }
        )
        if not m:
            return {
                "ok": False,
                "message": "Popped couldn't tell where the video is. Play it for a moment first.",
            }
        items = self._b.user.setdefault("moments", {}).setdefault(str(int(appid)), [])
        if any(
            x["api"] == m["api"] and x["vid"] == m["vid"] and abs(x["t"] - m["t"]) < 3
            for x in items
        ):
            return {"ok": True, "same": True, "moment": m}
        if len(items) >= MOST:
            return {"ok": False, "message": f"A game can have {MOST} moments. Remove one first."}
        items.append(m)
        self._b.save_user()
        return {"ok": True, "moment": m}

    def moment_remove(self, appid, mid):
        items = (self._b.user.get("moments") or {}).get(str(int(appid)), [])
        left = [m for m in items if m["id"] != mid]
        if len(left) != len(items):
            if left:
                self._b.user["moments"][str(int(appid))] = left
            else:
                self._b.user["moments"].pop(str(int(appid)), None)
            self._b.save_user()
        return {"ok": True}
