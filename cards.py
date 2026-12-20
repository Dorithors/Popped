"""Trading cards: each game's card set, the cards you own and their Steam Market prices.

All public pages, no sign-in: the card set from your profile's gamecards page, your cards from your
Steam inventory (only when it's public) and prices from the Steam Market's search. Steam limits the
inventory and the market hard, so the inventory is read at most once a day and prices once a day per
game. Card drops left need a Steam sign-in, so Popped doesn't show them. Nothing here buys or sells.
"""

from __future__ import annotations

import html
import re
import threading
import time

import backend
import feeds
import userprofile

COMMUNITY = "https://steamcommunity.com"
ECON = re.compile(r"^https://community\.(?:akamai|fastly|cloudflare)\.steamstatic\.com/economy/image/[\w-]+")
LEVELS = 5  # A normal badge goes up to level 5, a foil badge has one level.
INV_PAGE = 2000
INV_MAX = 15  # Pages: 30,000 items at most.
lock = threading.Lock()

# Steam Market currency codes by store region; anything else shows US dollars.
EURO = "at be cy de ee es fi fr gr ie it lt lu lv mt nl pt si sk hr".split()
CURRENCY = {**{c: 3 for c in EURO}, "us": 1, "gb": 2, "ch": 4, "ru": 5, "pl": 6, "br": 7, "jp": 8, "no": 9,
            "id": 10, "my": 11, "ph": 12, "sg": 13, "th": 14, "vn": 15, "kr": 16, "ua": 18, "mx": 19,
            "ca": 20, "au": 21, "nz": 22, "cn": 23, "in": 24, "cl": 25, "pe": 26, "co": 27, "za": 28,
            "hk": 29, "tw": 30, "sa": 31, "ae": 32, "ar": 34, "il": 35, "kz": 37, "kw": 38, "qa": 39,
            "cr": 40, "uy": 41}

CARD = re.compile(r'<div class="badge_card_set_card[^"]*">(.*?)<div class="badge_card_set_text badge_card_set_title[^>]*>\s*(?:<div[^>]*>\(\d+\)</div>)?\s*([^<]*?)\s*<', re.S)
IMG = re.compile(r'<img class="gamecard" src="([^"]+)"')
SUFFIX = re.compile(r"\s*\((?:Foil )?(?:Trading Card|Foil)\)$")
NO_CARDS = re.compile(r"no trading cards|doesn't have trading cards", re.I)


def _cards_page(owner: str, appid: int) -> dict:
    page = feeds.get_page(f"{COMMUNITY}/profiles/{owner}/gamecards/{appid}/", {"l": "english"})
    if not page:
        raise RuntimeError("Steam didn't answer.")
    cards = []
    for block, name in CARD.findall(page):
        img = IMG.search(block)
        m = ECON.match(html.unescape(img.group(1))) if img else None
        cards.append({"name": html.unescape(name).strip()[:120], "image": m.group(0) if m else ""})
    return {"cards": cards[:30], "none": not cards and bool(NO_CARDS.search(page))}


def card_set(b, appid: int, force: bool = False) -> dict:
    owner = userprofile.steamid(b)
    if not owner:
        return {"cards": []}
    return feeds.cached(f"cardset:{appid}", "week", lambda: _cards_page(owner, appid), force)


# Your inventory.
def _inventory(owner: str) -> dict:
    counts: dict[str, dict] = {}
    start, total = None, 0
    for _ in range(INV_MAX):
        params = {"l": "english", "count": INV_PAGE}
        if start:
            params["start_assetid"] = start
        try:
            answer = backend.session.get(f"{COMMUNITY}/inventory/{owner}/753/6", params=params,
                                         headers=feeds.HEADERS, timeout=20)
        except Exception as error:  # noqa: BLE001
            raise RuntimeError("Steam didn't answer.") from error
        if answer.status_code == 403:
            return {"private": True, "cards": {}}
        if answer.status_code == 429:
            raise RuntimeError("Steam asked Popped to slow down. It tries again later.")
        if answer.status_code != 200:
            raise RuntimeError(f"Steam answered {answer.status_code}.")
        data = answer.json() if answer.content else None
        if not isinstance(data, dict):
            return {"private": True, "cards": {}}
        kinds = {}
        for d in data.get("descriptions") or []:
            tags = {t.get("category"): t.get("internal_name") for t in d.get("tags") or []}
            if tags.get("item_class") != "item_class_2":
                continue  # Only trading cards.
            kinds[(d.get("classid"), d.get("instanceid"))] = (
                str(d.get("market_fee_app") or ""), SUFFIX.sub("", d.get("name") or ""), tags.get("cardborder") == "cardborder_1",
                d.get("market_hash_name") or "")
        for a in data.get("assets") or []:
            k = kinds.get((a.get("classid"), a.get("instanceid")))
            if not k or not k[0].isdigit():
                continue
            app, name, foil, mh = k
            g = counts.setdefault(app, {"normal": {}, "foil": {}})
            side = g["foil" if foil else "normal"]
            side[name] = side.get(name, 0) + int(a.get("amount") or 1)
            g.setdefault("hash", {})[name] = mh
            total += int(a.get("amount") or 1)
        if not data.get("more_items"):
            break
        start = data.get("last_assetid")
        time.sleep(1.5)  # Gently, Steam limits this.
    return {"private": False, "cards": counts, "total": total}


def inventory(b, force: bool = False) -> dict:
    owner = userprofile.steamid(b)
    if not owner:
        return {"cards": {}}
    return feeds.cached(f"inventory:{owner}", "day", lambda: _inventory(owner), force)


# Prices.
def _prices(appid: int, cur: int) -> dict:
    data = feeds.get_json(f"{COMMUNITY}/market/search/render/", {
        "query": "", "appid": 753, "category_753_Game[]": f"tag_app_{appid}", "category_753_item_class[]": "tag_item_class_2",
        "norender": 1, "count": 60, "currency": cur, "l": "english"})
    if not isinstance(data, dict) or not data.get("success"):
        raise RuntimeError("The Steam Market didn't answer. It might be busy, try again later.")
    out = {}
    for r in data.get("results") or []:
        d = r.get("asset_description") or {}
        foil = "(Foil)" in (r.get("hash_name") or "") or "Foil" in (d.get("type") or "")
        name = SUFFIX.sub("", d.get("name") or r.get("name") or "")
        out[("foil:" if foil else "") + name] = {"text": r.get("sell_price_text") or "", "cents": r.get("sell_price") or 0}
    return {"prices": out, "currency": cur}


def prices(b, appid: int, force: bool = False) -> dict:
    cur = CURRENCY.get(str(b.settings.get("store_region") or "us").lower(), 1)
    return feeds.cached(f"cardprice:{cur}:{appid}", "day", lambda: _prices(appid, cur), force)


# Putting it together.
def badge_levels(b) -> dict[int, dict]:
    """{appid: {level, foil}} from your badges page (cached)."""
    out: dict[int, dict] = {}
    for row in (userprofile.badges(b).get("badges") or []):
        a = row.get("appid")
        if not a:
            continue
        g = out.setdefault(int(a), {"level": 0, "foil": 0})
        lvl = int(row.get("level") or 0) or int((re.search(r"Level (\d+)", row.get("info") or "") or [0, 0])[1] or 0)
        g["foil" if row.get("foil") else "level"] = max(g["foil" if row.get("foil") else "level"], lvl)
    return out


def game(b, appid: int, force: bool = False) -> dict:
    """The game page's Trading cards section."""
    appid = int(appid)
    s = card_set(b, appid, force)
    inv = inventory(b)
    mine = (inv.get("cards") or {}).get(str(appid)) or {}
    lv = badge_levels(b).get(appid, {"level": 0, "foil": 0})
    cards = [{**c, "have": (mine.get("normal") or {}).get(c["name"], 0), "foil": (mine.get("foil") or {}).get(c["name"], 0)}
             for c in s.get("cards") or []]
    n = len(cards)
    have = sum(1 for c in cards if c["have"])
    sets = min((c["have"] for c in cards), default=0)
    return {
        "appid": appid, "cards": cards, "none": s.get("none", False), "error": s.get("error", ""),
        "level": lv["level"], "foil_level": lv["foil"], "max": LEVELS,
        "have": have, "n": n, "sets": sets, "missing": n - have if n else 0,
        "inv": "private" if inv.get("private") else "ok" if inv.get("cards") is not None and not inv.get("error") else "error",
        "inv_error": inv.get("error", ""), "inv_at": inv.get("at", 0),
        "url": f"{COMMUNITY}/my/gamecards/{appid}/",
    }


def overview(b) -> dict:
    """The profile Badges tab: games closest to their next badge, and games with cards but no badge."""
    inv = inventory(b)
    mine = inv.get("cards") or {}
    lv = badge_levels(b)
    sums = {s["appid"]: s for s in b.all_summaries()}
    owned = {o["appid"]: o for o in b.lib.get("owned") or []}
    with_cards = {int(a) for a, st in b.store.items() if isinstance(st, dict) and st.get("cards") and int(a) in owned}
    with_cards |= {int(a) for a in mine if a.isdigit() and int(a) in owned}
    with_cards |= {a for a in lv if a in owned}
    close, nobadge = [], []
    for a in with_cards:
        level = lv.get(a, {}).get("level", 0)
        m = mine.get(str(a)) or {}
        kinds = len([k for k, v in (m.get("normal") or {}).items() if v])
        row = {"appid": a, "name": (sums.get(a) or owned.get(a) or {}).get("name", ""), "level": level,
               "kinds": kinds, "count": sum((m.get("normal") or {}).values())}
        if kinds and level < LEVELS:
            close.append(row)
        elif not level and not lv.get(a, {}).get("foil"):
            nobadge.append(row)
    # Set sizes only for the games you have cards of (one page each, a week in feeds.json).
    for r in close:
        hit = feeds.load().get(f"cardset:{r['appid']}") or {}
        r["n"] = len(hit.get("cards") or []) or None
        r["missing"] = (r["n"] - r["kinds"]) if r["n"] else None
    close.sort(key=lambda r: (r["missing"] is None, r["missing"] or 0, -r["count"]))
    nobadge.sort(key=lambda r: -(owned.get(r["appid"], {}).get("playtime_h") or 0))
    return {
        "inv": "private" if inv.get("private") else "error" if inv.get("error") and not mine else "ok",
        "inv_error": inv.get("error", ""), "inv_at": inv.get("at", 0), "total": inv.get("total", 0),
        "close": close[:40], "nobadge": nobadge[:60], "with_cards": len(with_cards),
    }


def warm_sets(b, appids: list[int]) -> None:
    """Card sets for the games you have cards of, slowly, so 'closest to a badge' knows set sizes."""
    def run():
        if not lock.acquire(blocking=False):
            return  # Already running.
        try:
            for a in appids[:20]:
                if not (feeds.load().get(f"cardset:{a}") or {}).get("cards"):
                    if card_set(b, a, True).get("error"):
                        return  # Steam said no: try again another time.
                    time.sleep(5)
        finally:
            lock.release()
    threading.Thread(target=run, daemon=True).start()


class CardsApi:
    _b: backend.Backend

    def game_cards(self, appid, force=False):
        try:
            return game(self._b, int(appid), bool(force))
        except Exception as error:  # noqa: BLE001
            backend.log_error("game_cards", repr(error))
            return {"cards": [], "error": "Something went wrong when reading the cards."}

    def card_prices(self, appid, force=False):
        try:
            return prices(self._b, int(appid), bool(force))
        except Exception as error:  # noqa: BLE001
            return {"prices": {}, "error": str(error)}

    def cards_overview(self, force=False):
        try:
            if force:
                inventory(self._b, True)
            out = overview(self._b)
            todo = [r["appid"] for r in out["close"] if r.get("n") is None]
            if todo:
                warm_sets(self._b, todo)
            out["filling"] = len(todo)
            return out
        except Exception as error:  # noqa: BLE001
            backend.log_error("cards_overview", repr(error))
            return {"close": [], "nobadge": [], "error": "Something went wrong when reading your cards."}
