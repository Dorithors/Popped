"""Your backlog: Playing, Next, On hold and Dropped, each in your own order.

Playing is user.tracked, so older versions of Popped still see those games as tracked.
The others live in user.status {"next": [...], "hold": [...], "dropped": [...]}.
"""

from __future__ import annotations

KINDS = ("tracking", "next", "hold", "dropped")  # "tracking" = Playing.
OTHERS = KINDS[1:]
MOST = 2000  # Per list.


def lists(user: dict) -> dict[str, list[int]]:
    st = user.setdefault("status", {})
    return {"tracking": user["tracked"], **{k: st.setdefault(k, []) for k in OTHERS}}


def status_of(user: dict, appid: int) -> tuple[str, int]:
    """The game's status and its place in that list, or ("", -1)."""
    for kind, ids in lists(user).items():
        if appid in ids:
            return kind, ids.index(appid)
    return "", -1


def set_status(user: dict, appid: int, kind: str, index: int | None = None) -> None:
    """Moves a game to a list (at index, else the end), or out of every list with ""."""
    all_lists = lists(user)
    for ids in all_lists.values():
        while appid in ids:
            ids.remove(appid)
    if kind in all_lists:
        ids = all_lists[kind]
        at = len(ids) if index is None else max(0, min(len(ids), index))
        ids.insert(at, appid)
        del ids[MOST:]


def reorder(user: dict, kind: str, order: list[int]) -> None:
    """Your order for one list. Games not named keep their place after the named ones."""
    ids = lists(user)[kind]
    named = [a for a in dict.fromkeys(order) if a in ids]
    ids[:] = named + [a for a in ids if a not in named]


def clean(user: dict, ids) -> None:
    """Whole positive numbers only, each game in one list at most."""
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


class BacklogApi:
    def set_status(self, appid, kind, index=None):
        """kind: tracking (Playing), next, hold, dropped, or "" for none."""
        b = self._b
        appid, kind = int(appid), str(kind or "")
        if kind and kind not in KINDS:
            return {"ok": False}
        if kind and appid in b.user["hidden"]:
            b.user["hidden"].remove(appid)
        set_status(b.user, appid, kind, None if index is None else int(index))
        b.save_user()
        return {"ok": True}

    def set_status_order(self, kind, order):
        if kind not in KINDS or not isinstance(order, list):
            return {"ok": False}
        reorder(self._b.user, kind, [int(a) for a in order if str(a).isdigit()])
        self._b.save_user()
        return {"ok": True}
