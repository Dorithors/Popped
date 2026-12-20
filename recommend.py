"""Recommendations: games to play or buy next, in rows per game you played recently or loved.

Play next = games you own that are like that game (tags, developer, series). Buy next = Steam's own
"more like this" list for that game, without games you own, wish for or said no to. Each pick
carries how hard and how long its 100% is, so the page can put the easy ones first.
"""

from __future__ import annotations

import math
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import backend
import feeds
import library
import store

RECENT_DAYS = 14
RECENT, LOVED = 4, 3  # Rows of each kind.
ROW = 12  # Picks a row.
DIFF_ORDER = {"easy": 0, "moderate": 1, "hard": 2, "brutal": 3}


def _tags(b, appid: int, s: dict | None) -> list[str]:
    if s and s.get("genres"):
        return s["genres"]
    return (b.store.get(str(appid)) or {}).get("genres") or []


def _makers(b, appid: int, s: dict | None) -> set[str]:
    st = s or b.store.get(str(appid)) or {}
    return set((st.get("developers") or []) + (st.get("publishers") or []))


def seeds(b, by_id: dict[int, dict]) -> list[dict]:
    """The games the rows are about: what you played lately, then your all-time favourites."""
    now = time.time()
    hidden = set(b.user.get("hidden") or [])
    owned = [o for o in b.lib.get("owned") or [] if o["appid"] not in hidden]
    lately = [
        o for o in owned
        if o.get("last_played", 0) > now - RECENT_DAYS * 86400 and (o.get("playtime_h") or 0) > 0
    ]
    lately.sort(key=lambda o: (-(o.get("pt2w") or 0), -o.get("last_played", 0)))
    out, used = [], set()
    for o in lately:
        if len(out) >= RECENT:
            break
        if len(_tags(b, o["appid"], by_id.get(o["appid"]))) >= 3:
            days = (now - o["last_played"]) / 86400
            when = "today" if days < 1 else "this week" if days < 7 else "lately"
            out.append({"appid": o["appid"], "name": o.get("name", ""), "kind": "recent", "when": when})
            used.add(o["appid"])
    loved = sorted(owned, key=lambda o: -(o.get("playtime_h") or 0))
    n = 0
    for o in loved:
        if n >= LOVED or (o.get("playtime_h") or 0) < 5:
            break
        if o["appid"] in used or len(_tags(b, o["appid"], by_id.get(o["appid"]))) < 3:
            continue
        hours = round(o.get("playtime_h") or 0)
        out.append({"appid": o["appid"], "name": o.get("name", ""), "kind": "loved", "hours": hours})
        used.add(o["appid"])
        n += 1
    for x in out:
        s = by_id.get(x["appid"])
        if s:
            x["name"] = s["name"]
    return out


def _idf(summaries: list[dict]):
    df = Counter(t for s in summaries for t in set(s["genres"]))
    n = max(1, len(summaries))
    return lambda t: math.log(1 + n / (df.get(t, 0) + 1))


def _like(seed_tags: list[str], tags: list[str], idf) -> tuple[float, list[str]]:
    """How alike two games are by their tags (rarer tags count more), and the tags they share."""
    if not seed_tags or not tags:
        return 0.0, []
    a = {t: idf(t) / (1 + i * 0.12) for i, t in enumerate(seed_tags)}  # Steam's top tags first.
    shared = [t for t in tags if t in a]
    if not shared:
        return 0.0, []
    top = sum(a.values()) or 1
    return sum(a[t] for t in shared) / top, sorted(shared, key=lambda t: -a[t])[:2]


def play(b) -> dict:
    """Rows of games you own, like each seed game."""
    summaries = [s for s in b.all_summaries() if b.visible(s)]
    by_id = {s["appid"]: s for s in summaries}
    skip = set(b.user.get("store_skip") or [])
    idf = _idf(summaries)
    rows = []
    for seed in seeds(b, by_id):
        st, sid = by_id.get(seed["appid"]), seed["appid"]
        tags, makers = _tags(b, sid, st), _makers(b, sid, st)
        series = library.series_key((st or {}).get("steam_name") or seed["name"])
        picks = []
        for s in summaries:
            if s["appid"] == sid or s["done"] or s["maxed"] or s["appid"] in skip:
                continue
            score, shared = _like(tags, s["genres"], idf)
            why = [*shared]
            same_series = series and library.series_key(s.get("steam_name") or s["name"]) == series
            if same_series:
                score += 0.5
                why = ["Same series", *shared[:1]]
            elif makers & set(s["developers"] + s["publishers"]):
                score += 0.25
                why = ["Same developer", *shared[:1]]
            if score < 0.3:
                continue
            if s["playtime_h"] == 0:
                score += 0.05  # Something new.
            if s.get("status") == "next":
                score += 0.1
            picks.append((score, s, why))
        picks.sort(key=lambda p: -p[0])
        rows.append({**seed, "picks": [_owned_row(s, why, sc) for sc, s, why in picks[:ROW]]})
    return {"rows": [r for r in rows if r["picks"]]}


def _owned_row(s: dict, why: list[str], score: float) -> dict:
    keys = ("appid", "name", "diff", "diff_pct", "est_left_h", "c100_h", "time_src", "unlocked", "total_ach",
            "pct", "playtime_h", "installed", "status", "header", "sh_median_h", "sh_perfect_rate")
    return {**{k: s.get(k) for k in keys}, "why": why, "score": round(score, 3), "ease": _ease_owned(s)}


def _ease_owned(s: dict) -> float:
    """Lower = easier 100%: difficulty first, then the time left."""
    left = s.get("est_left_h")
    return DIFF_ORDER.get(s.get("diff"), 2.5) * 1000 + (left if left is not None else 500)


def _more_like(appid: int, cc: str) -> list[int]:
    """Steam's "more like this" for a game, kept a week."""

    def build():
        page = feeds.get_bytes(f"{backend.STORE}/recommended/morelike/app/{appid}/", {"l": "english", "cc": cc})
        if page is None:
            raise RuntimeError("Couldn't reach the Steam store.")
        ids = dict.fromkeys(int(m) for m in store.APP_ID.findall(page.decode("utf-8", "replace")))
        return {"ids": [i for i in ids if i != appid][:40]}

    got = feeds.cached(f"rec:like:{cc}:{appid}", "week", build)
    return [int(i) for i in got.get("ids") or []]


def buy(b, cc: str, ach: bool) -> dict:
    """Rows of store games like each seed game, without ones you own, wish for or said no to."""
    summaries = [s for s in b.all_summaries() if b.visible(s)]
    by_id = {s["appid"]: s for s in summaries}
    the_seeds = seeds(b, by_id)
    with ThreadPoolExecutor(6) as pool:
        likes = list(pool.map(lambda x: _more_like(x["appid"], cc), the_seeds))
    skip = store.not_wanted(b)
    want = list(dict.fromkeys(i for ids in likes for i in ids if i not in skip))
    info = store.details(want, cc)
    rates = store.sh_rows(b, want)
    idf = _idf(summaries)
    rows, shown = [], set()
    for seed, ids in zip(the_seeds, likes):
        tags = _tags(b, seed["appid"], by_id.get(seed["appid"]))
        picks = []
        for rank, i in enumerate(ids):
            game = info.get(i)
            if i in skip or not store.is_game(game) or game.get("coming_soon") or (ach and not game.get("has_ach")):
                continue
            _, shared = _like(tags, game.get("tags") or [], idf)
            sh = rates.get(i) or {}
            rate = None if sh.get("unobtainable") or (sh.get("ach_count") or 0) < 5 else sh.get("perfect_rate")
            x = {**store.row(i, "", info), "why": shared, "rank": rank, "sh": sh or None,
                 "ease": -(rate if rate is not None else -1)}
            # A game shown in an earlier row goes to the back of this one.
            picks.append((rank + (40 if i in shown else 0), x))
        picks.sort(key=lambda p: p[0])
        row_items = [x for _, x in picks[:ROW]]
        shown.update(x["appid"] for x in row_items)
        if row_items:
            rows.append({**seed, "picks": store.mark(row_items, b)})
    return {"rows": rows, "sh": store.sh_on(b)}


class RecommendApi:
    _b: backend.Backend

    def recommend_play(self):
        return play(self._b)

    def recommend_buy(self, ach=False):
        try:
            return buy(self._b, self._cc(), bool(ach))  # pyright: ignore[reportAttributeAccessIssue]
        except Exception as error:  # noqa: BLE001
            backend.log_error("recommend_buy", repr(error))
            return {"rows": [], "error": "Something went wrong when asking the Steam store."}
