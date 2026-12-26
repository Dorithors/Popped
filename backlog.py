"""Your backlog: Playing, Next, On hold and Dropped, each in your own order.

Playing is user.tracked, so older versions of Popped still see those games as tracked.
The others live in user.status {"next": [...], "hold": [...], "dropped": [...]}.

Games from RetroAchievements have a negative number here. They live in user.retro_status
{kind: [[game, place in the column], ...]}, so the lists above only ever hold Steam games.
"""

from __future__ import annotations

KINDS = ("tracking", "next", "hold", "dropped")  # "tracking" = Playing.
OTHERS = KINDS[1:]
MOST = 2000  # Per list.


def lists(user: dict) -> dict[str, list[int]]:
    """Your Steam games per status."""
    st = user.setdefault("status", {})
    return {"tracking": user["tracked"], **{k: st.setdefault(k, []) for k in OTHERS}}


def column(user: dict, kind: str) -> list[int]:
    """Steam and retro games of one status together, in your order."""
    steam = lists(user)[kind]
    retro = (user.get("retro_status") or {}).get(kind)
    if not retro:
        return steam
    out = list(steam)
    for gid, place in sorted(retro, key=lambda x: x[1]):
        out.insert(min(place, len(out)), -gid)
    return out


def _save(user: dict, kind: str, ids: list[int]) -> None:
    lists(user)[kind][:] = [a for a in ids if a > 0][:MOST]
    retro = [[-a, i] for i, a in enumerate(ids) if a < 0][:MOST]
    if retro or (user.get("retro_status") or {}).get(kind):
        user.setdefault("retro_status", {})[kind] = retro


def status_of(user: dict, appid: int) -> tuple[str, int]:
    """The game's status and its place in that column, or ("", -1)."""
    for kind in KINDS:
        ids = column(user, kind)
        if appid in ids:
            return kind, ids.index(appid)
    return "", -1


def set_status(user: dict, appid: int, kind: str, index: int | None = None) -> None:
    """Moves a game to a list (at index, else the end), or out of every list with ""."""
    for k in KINDS:
        ids = column(user, k)
        if appid in ids:
            _save(user, k, [a for a in ids if a != appid])
    if kind in KINDS:
        ids = list(column(user, kind))
        ids.insert(len(ids) if index is None else max(0, min(len(ids), index)), appid)
        _save(user, kind, ids)


def reorder(user: dict, kind: str, order: list[int]) -> None:
    """Your order for one list. Games that aren't named stay where they are."""
    ids = column(user, kind)
    here = set(ids)
    named = [a for a in dict.fromkeys(order) if a in here]
    moved, turn = set(named), iter(named)
    _save(user, kind, [next(turn) if a in moved else a for a in ids])


def clean(user: dict, ids) -> None:
    """Whole numbers only, each game in one list at most."""
    st = user.get("status")
    user["status"] = st = st if isinstance(st, dict) else {}
    seen = set(user["tracked"])
    user["tracked"] = list(dict.fromkeys(user["tracked"]))
    for k in list(st):
        if k not in OTHERS:
            del st[k]
    for k in OTHERS:
        out = []
        for a in ids(st.get(k) if isinstance(st.get(k), list) else []):
            if a not in seen:
                seen.add(a)
                out.append(a)
        st[k] = out[:MOST]
    raw, user["retro_status"], had = user.get("retro_status"), {}, set()
    for k in KINDS if isinstance(raw, dict) else ():
        pairs = []
        for x in raw.get(k) if isinstance(raw.get(k), list) else []:
            whole = isinstance(x, list) and len(x) == 2 and all(type(n) is int for n in x)
            if whole and x[0] > 0 and x[1] >= 0 and x[0] not in had:
                had.add(x[0])
                pairs.append(x)
        if pairs:
            user["retro_status"][k] = pairs[:MOST]


def _whole(value) -> int | None:
    """An app ID, or a retro game's negative number."""
    try:
        return None if isinstance(value, (bool, float)) else int(value)
    except (TypeError, ValueError):
        return None


class BacklogApi:
    def set_status(self, appid, kind, index=None):
        """kind: tracking (Playing), next, hold, dropped, or "" for none."""
        b = self._b
        appid, kind = int(appid), str(kind or "")
        if not appid or (kind and kind not in KINDS):
            return {"ok": False}
        if kind and appid in b.user["hidden"]:
            b.user["hidden"].remove(appid)
        set_status(b.user, appid, kind, None if index is None else int(index))
        b.save_user()
        return {"ok": True}

    def set_status_order(self, kind, order):
        if kind not in KINDS or not isinstance(order, list):
            return {"ok": False}
        reorder(self._b.user, kind, [n for a in order if (n := _whole(a))])
        self._b.save_user()
        return {"ok": True}
