"""Store: browse the Steam store inside Popped.

Nothing here buys, signs in or touches an account. Buying and wishlisting open in Steam.
"""

from __future__ import annotations

import html
import json
import math
import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

import backend
import feeds
import refresh

TTL = {"front": 3600, "hunt": 12 * 3600, "app": 6 * 3600, "search": 600}
GLOBAL_PCT = f"{backend.STEAM_API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/"
APP_ID = re.compile(r'data-ds-appid="(\d+)"')


def cached(key, kind, build, force=False):
    feeds.TTL.setdefault(f"store_{kind}", TTL[kind])
    return feeds.cached(key, f"store_{kind}", build, force)


def owned_and_wished(b: "backend.Backend") -> tuple[set, set]:
    owned = {g["appid"] for g in b.lib.get("owned", [])} | set(b._games_by_id)
    wished = {w["appid"] for w in b.wishlist.get("items", [])}
    return owned, wished


def mark(items: list[dict], b) -> list[dict]:
    owned, wished = owned_and_wished(b)
    for item in items:
        item["owned"], item["wished"] = item["appid"] in owned, item["appid"] in wished
    return items


def details(appids: list[int], cc: str) -> dict[int, dict]:
    """Reviews, tags, Deck, price and art for many apps."""
    return feeds.details(list(dict.fromkeys(appids)), cc) if appids else {}


def row(appid: int, name: str, info: dict) -> dict:
    return {"appid": appid, "name": name, **(info.get(appid) or {})}


def is_game(info: dict | None) -> bool:
    """A real game: no bundles, hardware, DLC or soundtracks."""
    return bool(info and info.get("name") and info.get("type", 0) == 0)


def appdetails(appid: int, cc: str) -> dict:
    answer = feeds.get_json(
        f"{backend.STORE}/api/appdetails", {"appids": appid, "cc": cc, "l": "english"}
    )
    return (answer or {}).get(str(appid)) or {}


def global_percents(answer) -> list[dict]:
    return ((answer or {}).get("achievementpercentages") or {}).get("achievements") or []


# Front page.
def front(b, cc: str, force=False) -> dict:
    def build():
        params = {"cc": cc, "l": "english"}
        featured = feeds.get_json(f"{backend.STORE}/api/featured", params) or {}

        def pick(items):
            return [(int(x["id"]), x.get("name", "")) for x in items if x.get("id")]

        # The carousel starts with top sellers, then featured games.
        top = [(x["appid"], x["name"]) for x in feeds.search_list("topsellers", cc)][:30]
        carousel = list(dict.fromkeys(top[:6] + pick(featured.get("featured_win") or [])))[:10]
        lists = {"featured": carousel}  # The other sections are store lists (listing).
        ids = [appid for items in lists.values() for appid, _ in items]
        if not ids:
            raise RuntimeError("Couldn't reach the Steam store.")
        info = details(ids, cc)
        out = {}
        for kind, items in lists.items():
            seen, rows = set(), []
            for appid, name in items:
                game = info.get(appid) or {}
                if appid not in seen and is_game(game) and (game.get("assets") or {}).get("header"):
                    seen.add(appid)
                    rows.append(row(appid, name, info))
            out[kind] = rows
        return out

    result = cached(f"store:front2:{cc}", "front", build, force)
    for kind in ("featured",):
        mark(result.get(kind) or [], b)
    return result


# Search.
def price_text(cents, currency: str) -> str:
    return f"{cents / 100:.2f}".replace(".", ",") + " " + currency if cents is not None else ""


def search(b, query: str, cc: str) -> dict:
    query = (query or "").strip()[:80]
    if len(query) < 2:
        return {"items": []}

    def build():
        params = {"term": query, "cc": cc, "l": "english"}
        answer = feeds.get_json(f"{backend.STORE}/api/storesearch/", params) or {}
        items = []
        for x in answer.get("items", []):
            if x.get("type") != "app" or not x.get("id"):
                continue
            price = x.get("price") or {}
            initial = price.get("initial")
            items.append(
                {
                    "appid": int(x["id"]),
                    "name": x.get("name", ""),
                    "tiny": feeds.safe_url(x.get("tiny_image", "")),
                    "price": price_text(price.get("final"), price.get("currency") or "")
                    if price
                    else "Free",
                    "discount": round(100 - price["final"] * 100 / initial) if initial else 0,
                }
            )
        return {"items": items}

    result = cached(f"store:search:{cc}:{query.lower()}", "search", build)
    mark(result.get("items") or [], b)
    return result


# One game's store page.
class Clean(HTMLParser):
    """Keeps only safe HTML from Steam's descriptions."""

    ALLOWED = {"p", "br", "ul", "ol", "li", "b", "strong", "i", "em", "u"}
    ALLOWED |= {"h1", "h2", "h3", "h4", "img", "span", "div"}
    VOID = {"br", "img"}
    DROP = {"script", "style", "iframe", "video", "object"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in self.DROP:
            self.skip += 1
            return
        if self.skip or tag not in self.ALLOWED:
            return
        if tag == "img":
            src = dict(attrs).get("src") or ""
            if re.match(r"^https://[a-z0-9.-]*steamstatic\.com/", src):
                self.out.append(f'<img src="{html.escape(src)}" loading="lazy" alt="">')
            return
        self.out.append("<p>" if tag == "div" else f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in self.DROP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in self.ALLOWED or tag in self.VOID:
            return
        self.out.append(f"</{'p' if tag == 'div' else tag}>")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data))


def clean_html(text: str, limit: int = 60000) -> str:
    parser = Clean()
    try:
        parser.feed((text or "")[:limit])
        parser.close()
    except Exception:  # noqa: BLE001
        return html.escape(feeds.plain(text or "", 2000))
    return "".join(parser.out)


def app(b, appid: int, cc: str, force=False) -> dict:
    appid = int(appid)

    def build():
        found = appdetails(appid, cc)
        if not found.get("success"):
            raise RuntimeError("This game isn't available in the Steam store.")
        x = found.get("data") or {}
        info = details([appid], cc).get(appid) or {}
        pcts = sorted(
            float(a["percent"])
            for a in global_percents(feeds.get_json(GLOBAL_PCT, {"gameid": appid}))
        )
        achievements = x.get("achievements") or {}
        price = x.get("price_overview") or {}
        requirements = x.get("pc_requirements")
        if not isinstance(requirements, dict):
            requirements = {}
        release = x.get("release_date") or {}
        metacritic = x.get("metacritic") or {}
        return {
            "appid": appid,
            "name": x.get("name", ""),
            "short": feeds.plain(x.get("short_description", ""), 0),
            "about": clean_html(x.get("detailed_description") or x.get("about_the_game") or ""),
            "req_min": clean_html(requirements.get("minimum", "")),
            "req_rec": clean_html(requirements.get("recommended", "")),
            "header": feeds.safe_url(x.get("header_image", "")),
            "background": feeds.safe_url(x.get("background_raw") or x.get("background") or ""),
            "screenshots": [
                {
                    "thumb": feeds.safe_url(s.get("path_thumbnail", "")),
                    "full": feeds.safe_url(s.get("path_full", "")),
                }
                for s in (x.get("screenshots") or [])[:14]
            ],
            # Trailers are streamed by the UI (P.playDash).
            "movies": [
                {
                    "name": m.get("name", ""),
                    "thumb": feeds.safe_url(m.get("thumbnail", "")),
                    "dash": feeds.safe_url(m.get("dash_h264", "")),
                }
                for m in (x.get("movies") or [])[:6]
            ],
            "developers": x.get("developers") or [],
            "publishers": x.get("publishers") or [],
            "release": release.get("date", ""),
            "coming_soon": release.get("coming_soon", False),
            "genres": [g.get("description") for g in x.get("genres") or [] if g.get("description")],
            "is_free": x.get("is_free", False),
            "price": price.get("final_formatted") or ("Free to play" if x.get("is_free") else ""),
            "price_orig": price.get("initial_formatted") if price.get("discount_percent") else "",
            "discount": price.get("discount_percent") or 0,
            "metacritic": metacritic.get("score"),
            "metacritic_url": feeds.safe_url(metacritic.get("url", "")),
            "controller": x.get("controller_support") or "",
            "dlc_count": len(x.get("dlc") or []),
            "ach_total": achievements.get("total") or 0,
            "ach_highlight": [
                {"name": h.get("name", ""), "icon": feeds.safe_url(h.get("path", ""))}
                for h in (achievements.get("highlighted") or [])[:12]
            ],
            "rarest_pct": round(pcts[0], 1) if pcts else None,
            "diff_pct": backend.hunt_pct(pcts, pcts),
            "median_pct": round(pcts[len(pcts) // 2], 1) if pcts else None,
            "reviews": info.get("reviews"),
            "tags": info.get("tags") or [],
            "deck": info.get("deck", "unknown"),
            "assets": info.get("assets") or {},
        }

    page = dict(cached(f"store:app5:{cc}:{appid}", "app", build, force))  # A copy.
    for key in (
        "about",
        "req_min",
        "req_rec",
    ):  # Cleaned again, in case the saved copy was changed.
        if isinstance(page.get(key), str):
            page[key] = clean_html(page[key])
    if page.get("appid"):
        page["diff"] = (
            b.difficulty(page.get("diff_pct"), False) if page.get("ach_total") else "unknown"
        )
        own_diff, page["diff_pct"] = b.own_difficulty(appid, page.get("diff_pct"))
        if own_diff and page.get("ach_total"):
            page["diff"] = page["own_diff"] = own_diff
        owned, wished = owned_and_wished(b)
        page["owned"], page["wished"] = appid in owned, appid in wished
        page["in_popped"] = appid in b._games_by_id
        page.update(b.local_state(appid))
        own = (b.user.get("times") or {}).get(str(appid))
        if own is not None:
            page["own_h"] = own
    return page


def keyless_achievements(appid: int) -> list[dict]:
    """Every achievement with its global %, from Steam without a key."""
    answer = feeds.get_json(
        f"{backend.STEAM_API}/IPlayerService/GetGameAchievements/v1/",
        {"appid": appid, "language": "english"},
    )
    base = f"https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/{appid}/"
    out = []
    for a in ((answer or {}).get("response") or {}).get("achievements") or []:
        if a.get("archived"):
            continue
        try:
            pct = round(float(a.get("player_percent_unlocked")), 1)
        except (TypeError, ValueError):
            pct = None
        out.append(
            {
                "api": a.get("internal_name", ""),
                "name": a.get("localized_name") or a.get("internal_name", ""),
                "desc": a.get("localized_desc", ""),
                "icon": feeds.safe_url(base + a["icon"]) if a.get("icon") else "",
                "hidden": bool(a.get("hidden")),
                "pct": pct,
            }
        )
    return out


def rarest(appid: int) -> tuple[float | None, float | None]:
    """The rarest % and the difficulty % (backend.hunt_pct) of a whole game."""
    pcts = [
        float(a["percent"]) for a in global_percents(feeds.get_json(GLOBAL_PCT, {"gameid": appid}))
    ]
    return (round(min(pcts), 1), backend.hunt_pct(pcts, pcts)) if pcts else (None, None)


def editions(x: dict) -> list[dict]:
    out = []
    for group in x.get("package_groups") or []:
        for sub in group.get("subs") or []:
            text = re.sub(r"<[^>]+>", "", sub.get("option_text") or "")
            name, _, price = text.rpartition(" - ")
            out.append(
                {
                    "name": html.unescape(name or text).strip(),
                    "price": html.unescape(price).strip() if name else "",
                    "savings": sub.get("percent_savings_text", "").strip(),
                    "packageid": sub.get("packageid"),
                }
            )
    return out


DLC_FIELDS = ("name", "price", "price_orig", "discount", "reviews", "assets", "release_ts")


def app_extras(b, appid: int, cc: str, force=False) -> dict:
    """Store page parts that need extra lookups: achievements, editions, DLC and similar games."""
    appid = int(appid)
    key = b.settings.get("key", "")

    def schema():
        if not key:
            return None
        return feeds.get_json(
            f"{backend.STEAM_API}/ISteamUserStats/GetSchemaForGame/v2/",
            {"key": key, "appid": appid, "l": "english"},
        )

    def build():
        x = appdetails(appid, cc).get("data") or {}
        with ThreadPoolExecutor(max_workers=5) as pool:
            schema_job = pool.submit(schema)
            pct_job = pool.submit(feeds.get_json, GLOBAL_PCT, {"gameid": appid})
            like_job = pool.submit(
                feeds.get_bytes,
                f"{backend.STORE}/recommended/morelike/app/{appid}/",
                {"l": "english", "cc": cc},
            )
            game_schema, percents, like = schema_job.result(), pct_job.result(), like_job.result()
        pcts = {a["name"]: round(float(a["percent"]), 1) for a in global_percents(percents)}
        stats = ((game_schema or {}).get("game") or {}).get("availableGameStats") or {}
        achievements = [
            {
                "api": m["name"],
                "name": m.get("displayName") or m["name"],
                "desc": m.get("description", ""),
                "icon": feeds.safe_url(m.get("icon", "")),
                "hidden": bool(m.get("hidden")),
                "pct": pcts.get(m["name"]),
            }
            for m in stats.get("achievements") or []
        ]
        if not achievements and pcts:  # No working key: Steam's keyless list.
            achievements = keyless_achievements(appid)
        achievements.sort(key=lambda a: -(a["pct"] if a["pct"] is not None else -1))

        dlc_ids = [int(i) for i in (x.get("dlc") or [])][:40]
        dlc_info = feeds.details(dlc_ids, cc) if dlc_ids else {}
        dlc = [
            {"appid": i, **{field: dlc_info[i][field] for field in DLC_FIELDS}}
            for i in dlc_ids
            if i in dlc_info
        ]

        # Similar games, with difficulty.
        like_page = (like or b"").decode("utf-8", "replace")
        ids = list(dict.fromkeys(int(m) for m in APP_ID.findall(like_page)))
        ids = [i for i in ids if i != appid][:12]
        info = feeds.details(ids, cc) if ids else {}
        ids = [i for i in ids if i in info and info[i].get("type", 0) == 0]
        with ThreadPoolExecutor(max_workers=6) as pool:
            rarest_by_id = dict(zip(ids, pool.map(rarest, ids)))
        similar = [
            {
                **row(i, info[i]["name"], info),
                "rarest_pct": rarest_by_id[i][0],
                "diff_pct": rarest_by_id[i][1],
            }
            for i in ids
        ]
        return {
            "achievements": achievements,
            "editions": editions(x),
            "dlc": dlc,
            "similar": similar,
        }

    extras = cached(f"store:extras4:{cc}:{appid}", "app", build, force)
    sh = sh_game(b, appid)
    unob = set((sh or {}).get("unob") or [])
    for a in extras.get("achievements") or []:
        a["unobtainable"] = a["api"] in unob
    extras["sh"] = sh  # Drawn after the page, so the page doesn't wait for Steam Hunters.
    extras["dlc_note"] = dlc_note(sh)
    extras["sh_base_completed"] = (sh or {}).get("base_completed")
    extras["sh_completed"] = (sh or {}).get("completed")
    similar = extras.get("similar") or []
    medians = sh_many(b, [g["appid"] for g in similar])
    for game in similar:
        pct = game.get("diff_pct")
        game["diff"] = b.difficulty(pct, False) if pct is not None else "unknown"
        game["sh"] = medians.get(game["appid"])
    mark(extras.get("similar") or [], b)
    mark(extras.get("dlc") or [], b)
    return extras


# Steam Hunters (steamhunters.com): hunter counts, median time to 100% and unobtainable achievements.
# Read-only, credited and linked wherever it shows. Settings › Refresh & art can switch it off.
SH_API = "https://steamhunters.com/api/apps"
SH_UNOBTAINABLE = (
    3  # Achievement "obtainability": 3 = unobtainable, the only value Steam Hunters counts.
)


def sh_on(b) -> bool:
    return bool(b.settings.get("steamhunters", True))


def steamhunters(appids: list[int]) -> dict[int, dict]:
    """Steam Hunters numbers for many games, 40 per request."""
    out = {}
    for i in range(0, len(appids), 40):
        params = [("appIds", a) for a in appids[i : i + 40]]
        try:
            answer = backend.session.get(SH_API, params=params, headers=feeds.HEADERS, timeout=20)
            data = answer.json() if answer.status_code == 200 else []
        except Exception:  # noqa: BLE001  Steam Hunters is optional.
            data = []
        for x in data if isinstance(data, list) else []:
            if not isinstance(x, dict) or not x.get("appId") or not x.get("achievementCount"):
                continue
            started = x.get("playersStartedCount") or 0
            perfected = x.get("playersPerfectedCount") or 0
            median = x.get("medianCompletionTime")
            out[int(x["appId"])] = {
                "hunters": started,
                "perfected": perfected,
                "perfect_rate": round(100 * perfected / started, 1) if started else None,
                "median_h": round(median / 60, 1) if median else None,
                "points": x.get("points"),
                "ach_count": x.get("achievementCount"),
                "unobtainable": x.get("unobtainableAchievementCount") or 0,
                "base_completed": x.get("playersBaseGameCompletedCount"),
                "completed": x.get("playersCompletedCount"),
                "paid_dlc": bool(x.get("hasPaidDlc")),
            }
        if i + 40 < len(appids):
            time.sleep(0.3)  # Be gentle.
    return out


def sh_unobtainable(appid: int) -> list[str]:
    """API names of a game's achievements that can't be unlocked any more."""
    data = feeds.get_json(f"{SH_API}/{int(appid)}/achievements")
    return (
        [
            a["apiName"]
            for a in data
            if isinstance(a, dict)
            and a.get("apiName")
            and a.get("obtainability") == SH_UNOBTAINABLE
        ]
        if isinstance(data, list)
        else []
    )


def sh_game(b, appid: int) -> dict | None:
    """One game's Steam Hunters numbers (and unobtainable achievements), cached a week."""
    if not sh_on(b):
        return None

    def build():
        got = steamhunters([int(appid)]).get(int(appid))
        if not got:
            return {"found": False}
        unob = sh_unobtainable(appid) if got["unobtainable"] else []
        return {"found": True, **got, "unob": unob}

    hit = feeds.cached(f"sh2app:{int(appid)}", "week", build)
    return hit if hit.get("found") else None


SH_MEM: dict[
    int, tuple[float, dict | None]
] = {}  # Store rows: appid -> (fetched, numbers), in memory.
SH_MEM_TTL = 86400


def sh_rows(b, appids: list[int]) -> dict[int, dict]:
    """Steam Hunters numbers for store rows, kept in memory for a day (never in feeds.json)."""
    if not sh_on(b):
        return {}
    now = time.time()
    ids = list(dict.fromkeys(int(a) for a in appids))[:200]
    need = [a for a in ids if now - SH_MEM.get(a, (0, None))[0] > SH_MEM_TTL]
    if need:
        got = steamhunters(need)
        if got or len(need) < 5:  # Nothing at all for many games: Steam Hunters is down, ask later.
            for a in need:
                SH_MEM[a] = (now, got.get(a))
        if len(SH_MEM) > 5000:
            for a, _ in sorted(SH_MEM.items(), key=lambda kv: kv[1][0])[:1000]:
                SH_MEM.pop(a, None)
    return {a: SH_MEM[a][1] for a in ids if a in SH_MEM and SH_MEM[a][1]}  # type: ignore[misc]


def sh_many(b, appids: list[int]) -> dict[int, dict]:
    """Steam Hunters numbers for a few games (similar games), cached a week together."""
    if not sh_on(b) or not appids:
        return {}
    key = "sh2many:" + ",".join(str(a) for a in sorted(appids))
    got = feeds.cached(key, "week", lambda: {str(a): v for a, v in steamhunters(appids).items()})
    return {int(a): v for a, v in got.items() if a.isdigit()}  # The cache adds "at" and others.


def dlc_note(sh: dict | None) -> str:
    """Does the 100% need DLC? Steam Hunters counts players who finished the base game apart."""
    if not sh:
        return "unknown"
    base, full = sh.get("base_completed"), sh.get("completed")
    if base is not None and full is not None and base != full:
        return "paid" if sh.get("paid_dlc") else "free"
    return "none"


def hunt(b, cc: str, force=False) -> dict:
    """Popular with achievement hunters: today's Steam charts ranked by Steam Hunters."""
    if not sh_on(b):
        return {"off": True}

    def build():
        names: dict[int, str] = {}
        for kind, pages in (("topsellers", 2), ("popularnew", 1), ("specials", 1)):
            for x in feeds.search_list(kind, cc, "", pages):
                names.setdefault(x["appid"], x["name"])
        sh = steamhunters(list(names))
        if not sh:
            raise RuntimeError("Couldn't reach Steam Hunters.")
        # No games with unobtainable achievements, and no token sets (CS2 has 1) that skew "easiest".
        rows = [
            {"appid": a, **v}
            for a, v in sh.items()
            if not v["unobtainable"] and (v["ach_count"] or 0) >= 5
        ]
        lists = {
            "most": sorted(rows, key=lambda x: -x["hunters"])[:20],
            "easy": sorted(
                (x for x in rows if x["hunters"] >= 300 and x["perfect_rate"] is not None),
                key=lambda x: -x["perfect_rate"],
            )[:20],
            "fast": sorted(
                (x for x in rows if x["median_h"] and x["perfected"] >= 50),
                key=lambda x: x["median_h"],
            )[:20],
        }
        info = details(list(dict.fromkeys(x["appid"] for v in lists.values() for x in v)), cc)
        return {
            k: [
                {**row(x["appid"], names.get(x["appid"], ""), info), "sh": x}
                for x in v
                if is_game(info.get(x["appid"]))
            ]
            for k, v in lists.items()
        }

    result = cached(f"store:hunt2:{cc}", "hunt", build, force)
    for k in ("most", "easy", "fast"):
        mark(result.get(k) or [], b)
    return result


# Store lists: Steam's own search with filters, 50 games a page.
LIST_KINDS = {
    "all": {},
    "specials": {"specials": 1},
    "top": {"filter": "topsellers"},
    "new": {"filter": "popularnew"},
    "upcoming": {"filter": "popularcomingsoon"},
    "free": {"maxprice": "free"},
    "under5": {"maxprice": 5},
    "under10": {"maxprice": 10},
    "earlyaccess": {"tags": "493"},
    "demos": {"category1": 10},
    "deck": {"deck_compatibility": 3},
}
LIST_SORTS = {
    "released": "Released_DESC",
    "name": "Name_ASC",
    "price": "Price_ASC",
    "price_high": "Price_DESC",
    "reviews": "Reviews_DESC",
}
LIST_PRICES = {"free": "free", "5": 5, "10": 10, "20": 20}
PAGE = 50
LAST_START = 50000
LIST_CACHE: dict[str, tuple[float, dict]] = {}  # In memory only: pages change often.


def tag_ids(names: list) -> list[int]:
    known = {name.lower(): i for i, name in feeds.tag_names().items()}
    return [known[str(n).lower()] for n in names if str(n).lower() in known]


def list_params(q: dict, cc: str) -> dict:
    """Steam search parameters for a store list."""
    kind = str(q.get("kind") or "all")
    kind = kind if kind in LIST_KINDS else "all"
    params = {"category1": 998, "cc": cc, "l": "english", "os": "win", **LIST_KINDS[kind]}
    term = str(q.get("term") or "").strip()[:80]
    if term:
        params["term"] = term
    if q.get("sort") in LIST_SORTS:
        params["sort_by"] = LIST_SORTS[q["sort"]]
    if str(q.get("price") or "") in LIST_PRICES:
        params["maxprice"] = LIST_PRICES[str(q["price"])]
    if q.get("sale"):
        params["specials"] = 1
    if q.get("deck") in ("verified", "playable"):
        params["deck_compatibility"] = 3 if q["deck"] == "verified" else 2
    if q.get("ach"):
        params["category2"] = 22  # Steam achievements.
    tags = tag_ids(list(q.get("tags") or [])[:5])
    if tags:
        if params.get("tags"):
            tags.insert(0, int(params["tags"]))
        params["tags"] = ",".join(map(str, dict.fromkeys(tags)))
    elif q.get("tags"):
        raise RuntimeError("Steam doesn't know that tag.")
    for key, name in (("dev", "developer"), ("pub", "publisher")):
        if str(q.get(key) or "").strip():
            params[name] = str(q[key]).strip()[:100]
    return params


# Achievement filters. Steam can't search on these, so they're checked after each page.
MANY_FINISH = 25  # "Many players finish it": % of Steam Hunters' players with the 100%.
FEW_ACH, MANY_ACH = 20, 100
ACH_MEM: dict[int, tuple[float, dict]] = {}  # appid -> (fetched, facts), in memory.


def ach_filters(b, q: dict) -> dict:
    """The achievement filters that are on. Those from Steam Hunters only while it's on."""
    out: dict = {}
    if q.get("diff") in ("easy", "moderate", "hard", "brutal"):
        out["diff"] = q["diff"]
    if q.get("offline"):
        out["offline"] = True
    if q.get("count") in ("few", "normal", "many"):
        out["count"] = q["count"]
    if sh_on(b):
        if str(q.get("hours") or "") in ("5", "10", "20", "50"):
            out["hours"] = int(q["hours"])
        out.update({k: True for k in ("finish", "doable", "nodlc") if q.get(k)})
    return out


def ach_facts(appids: list[int]) -> dict[int, dict]:
    """Number of achievements, difficulty % and online ones per game, kept in memory for a day."""
    now = time.time()

    def one(appid):
        hit = ACH_MEM.get(appid)
        if hit and now - hit[0] < SH_MEM_TTL:
            return appid, hit[1]
        achs = keyless_achievements(appid)
        if not achs:  # No answer, or no achievements: not remembered.
            return appid, None
        pcts = [a["pct"] for a in achs if a["pct"] is not None]
        online = refresh.FLAG_RULES["online"]
        facts = {
            "n": len(achs),
            "pct": backend.hunt_pct(pcts, pcts),
            "online": sum(1 for a in achs if online.search(f"{a['name']} {a['desc']}")),
        }
        ACH_MEM[appid] = (now, facts)
        return appid, facts

    with ThreadPoolExecutor(12) as pool:
        out = {a: f for a, f in pool.map(one, appids) if f}
    if len(ACH_MEM) > 5000:
        for a, _ in sorted(list(ACH_MEM.items()), key=lambda kv: kv[1][0])[:1000]:
            ACH_MEM.pop(a, None)
    return out


def ach_match(b, items: list[dict], f: dict) -> list[dict]:
    """The games that pass every achievement filter. Unknown numbers don't pass."""
    if {"hours", "finish", "doable", "nodlc"} & set(f) and items:
        got = sh_rows(b, [x["appid"] for x in items])
        if not any(x["appid"] in SH_MEM for x in items):
            raise RuntimeError("Steam Hunters didn't answer. Try again in a moment.")

        def fits(sh):
            return bool(
                sh
                and ("hours" not in f or (sh["median_h"] and sh["median_h"] < f["hours"]))
                and ("finish" not in f or (sh["perfect_rate"] or 0) >= MANY_FINISH)
                and ("doable" not in f or not sh["unobtainable"])
                and ("nodlc" not in f or dlc_note(sh) != "paid")
            )

        items = [x for x in items if fits(got.get(x["appid"]))]
    if {"diff", "offline", "count"} & set(f) and items:
        facts = ach_facts([x["appid"] for x in items])
        if not facts and len(items) >= 5:
            raise RuntimeError("Steam didn't answer. Try again in a moment.")
        out = []
        for x in items:
            a = facts.get(x["appid"])
            if not a:
                continue
            diff = b.difficulty(a["pct"], False)
            size = "few" if a["n"] <= FEW_ACH else "many" if a["n"] > MANY_ACH else "normal"
            if (
                ("diff" not in f or diff == f["diff"])
                and ("offline" not in f or not a["online"])
                and ("count" not in f or size == f["count"])
            ):
                out.append({**x, "diff": diff})
        items = out
    return items


def listing(b, q: dict, start: int, cc: str, force=False) -> dict:
    """One page of a store list. Hiding owned or wishlisted games and the achievement filters
    happen here, after Steam."""
    q = q if isinstance(q, dict) else {}
    start = max(0, min(int(start or 0), LAST_START))
    wanted = ach_filters(b, q)
    if wanted:
        q = {**q, "ach": True}
    try:
        params = list_params(q, cc)
    except RuntimeError as e:
        return {"items": [], "total": 0, "next": None, "error": str(e)}
    demos = q.get("kind") == "demos"

    def build():
        answer = feeds.get_json(
            f"{backend.STORE}/search/results/",
            {**params, "start": start, "count": PAGE, "infinite": 1},
        )
        if answer is None:
            raise RuntimeError("Couldn't reach the Steam store.")
        page = answer.get("results_html", "")
        ids = list(dict.fromkeys(int(i) for i in APP_ID.findall(page)))
        names = {
            int(appid): html.unescape(name).strip()
            for appid, name in re.findall(
                r'data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]+)', page
            )
        }
        info = details(ids, cc)
        items = [
            row(appid, names.get(appid, ""), info)
            for appid in ids
            if is_game(info.get(appid)) or (demos and (info.get(appid) or {}).get("name"))
        ]
        total = int(answer.get("total_count") or 0)
        return {"items": items, "total": total, "seen": start + len(ids)}

    key = json.dumps({**params, "start": start}, sort_keys=True)
    hit = LIST_CACHE.get(key)
    if hit and not force and time.time() - hit[0] < TTL["search"]:
        result = hit[1]
    else:
        try:
            result = build()
        except Exception as e:  # noqa: BLE001  Say why instead of an empty list.
            return {"items": [], "total": 0, "next": None, "error": str(e)}
        LIST_CACHE[key] = (time.time(), result)
        while len(LIST_CACHE) > 200:  # Oldest first.
            LIST_CACHE.pop(next(iter(LIST_CACHE)))
    items = mark([dict(x) for x in result.get("items") or []], b)
    if q.get("hide_owned"):
        items = [x for x in items if not x["owned"]]
    if q.get("hide_wished"):
        items = [x for x in items if not x["wished"]]
    if wanted:
        try:
            items = ach_match(b, items, wanted)
        except RuntimeError as e:
            return {"items": [], "total": 0, "next": None, "error": str(e)}
    total = result.get("total") or 0
    more = start < result.get("seen", 0) < total and start + PAGE <= LAST_START
    out = {"items": items, "total": total, "next": start + PAGE if more else None}
    return out


# Steam Charts: the games most played right now. (Steam's monthly top releases stopped in 2025.)
def charts(b, cc: str, force=False) -> dict:
    def build():
        played = feeds.get_json(f"{backend.STEAM_API}/ISteamChartsService/GetMostPlayedGames/v1/")
        ranks = ((played or {}).get("response") or {}).get("ranks") or []
        ids = [int(r["appid"]) for r in ranks[:100]]
        if not ids:
            raise RuntimeError("Couldn't reach Steam Charts.")
        info = details(ids, cc)
        top = [
            {
                **row(int(r["appid"]), "", info),
                "rank": r.get("rank"),
                "last_week": r.get("last_week_rank"),
                "peak": r.get("peak_in_game") or 0,
            }
            for r in ranks[:100]
            if (info.get(int(r["appid"])) or {}).get("name")
        ]
        return {"played": top}

    result = cached(f"store:charts:{cc}", "front", build, force)
    mark(result.get("played") or [], b)
    return result


# Recommended for you: Steam's popular games in the tags you play most. Built from your library only.
def top_tags(b, n: int = 4) -> list[tuple[str, float]]:
    sums = [s for s in b.all_summaries() if s.get("playtime_h", 0) >= 1 and s.get("genres")]
    df = Counter(t for s in sums for t in set(s["genres"]))
    weight: dict[str, float] = {}
    for s in sums:
        for t in s["genres"]:
            weight[t] = weight.get(t, 0.0) + math.log1p(s["playtime_h"]) * math.log(
                (len(sums) + 1) / df[t]
            )
    return sorted(weight.items(), key=lambda x: -x[1])[:n]


def for_you_pool(b, cc: str, force=False) -> dict:
    tags = top_tags(b)
    if len(tags) < 2:
        return {"items": [], "tags": []}
    names = [t for t, _ in tags]

    def build():
        known = [n for n in names if tag_ids([n])]
        combos = [known[:2], known[:1] + known[2:3], known[1:3], known[:1], known[1:2], known[2:3]]
        found: dict[int, int] = {}

        def one(combo):
            if not combo:
                return []
            answer = feeds.get_json(
                f"{backend.STORE}/search/results/",
                {
                    "category1": 998,
                    "cc": cc,
                    "l": "english",
                    "os": "win",
                    "filter": "topsellers",
                    "tags": ",".join(str(i) for i in tag_ids(combo)),
                    "count": PAGE,
                    "infinite": 1,
                },
            )
            return [int(i) for i in APP_ID.findall((answer or {}).get("results_html", ""))]

        with ThreadPoolExecutor(6) as pool:
            for rank_list in pool.map(one, combos):
                for rank, appid in enumerate(rank_list):
                    found[appid] = min(found.get(appid, 999), rank)
        if not found:
            raise RuntimeError("Couldn't reach the Steam store.")
        info = details(list(found), cc)
        wt = dict(tags)
        items = []
        for appid, rank in found.items():
            game = info.get(appid) or {}
            if not is_game(game) or game.get("coming_soon"):
                continue
            match = [t for t in game.get("tags", [])[:10] if t in wt]
            if not match:
                continue
            pct = ((game.get("reviews") or {}).get("pct") or 50) / 100
            score = sum(wt[t] for t in match) * (0.5 + pct) - rank * 0.02
            items.append({**row(appid, "", info), "why": match[:2], "score": round(score, 3)})
        items.sort(key=lambda x: -x["score"])
        items = items[:150]
        rates = sh_rows(b, [x["appid"] for x in items])
        for x in items:
            sh = rates.get(x["appid"]) or {}
            rate = sh.get("perfect_rate")
            # Not for impossible 100%s or token sets (CS2 has 1 achievement).
            if rate is None or sh.get("unobtainable") or (sh.get("ach_count") or 0) < 5:
                continue
            x["score"] = round(x["score"] * (0.85 + min(rate, 50) / 100), 3)  # Up to 1.35x.
            if rate >= 25:
                x["why"] = [*x["why"][:1], "Easy 100%"]
        items.sort(key=lambda x: -x["score"])
        return {"items": items}

    on = "sh" if sh_on(b) else ""
    result = cached(f"store:foryou2:{cc}:{on}:{','.join(names)}", "hunt", build, force)
    return {"items": result.get("items") or [], "tags": names}


def not_wanted(b) -> set:
    owned, wished = owned_and_wished(b)
    return owned | wished | set(b.user.get("store_skip") or [])


def for_you(b, cc: str, ach: bool, n: int = 12) -> dict:
    pool = for_you_pool(b, cc)
    skip = not_wanted(b)
    items = [x for x in pool["items"] if x["appid"] not in skip and (x.get("has_ach") or not ach)]
    return {"items": mark([dict(x) for x in items[:n]], b), "tags": pool["tags"]}


def queue(b, cc: str, ach: bool) -> dict:
    """12 suggestions you haven't seen yet in the discovery queue."""
    pool = for_you_pool(b, cc)
    skip = not_wanted(b)
    fresh = [x for x in pool["items"] if x["appid"] not in skip and (x.get("has_ach") or not ach)]
    seen = set(b.user.get("store_seen") or [])
    items = [x for x in fresh if x["appid"] not in seen][:12]
    if len(items) < 12:  # Seen them all: start over with the ones seen longest ago.
        order = {a: i for i, a in enumerate(b.user.get("store_seen") or [])}
        rest = sorted(
            (x for x in fresh if x["appid"] in seen), key=lambda x: order.get(x["appid"], 0)
        )
        items += rest[: 12 - len(items)]
    return {"items": mark([dict(x) for x in items], b), "tags": pool["tags"]}


# Top reviews from the Steam Community reviews page.
def review_text(card: str) -> str | None:
    found = re.search(
        r'class="apphub_CardTextContent">([\s\S]*?)</div>\s*</div>', card
    ) or re.search(r'class="apphub_CardTextContent">([\s\S]*?)</div>', card)
    if not found:
        return None
    raw = re.sub(r'<div class="date_posted">[\s\S]*?</div>', " ", found.group(1))
    raw = re.sub(r"<br\s*/?>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    text = "\n".join(" ".join(line.split()) for line in text.splitlines()).strip()
    return re.sub(r"\n{3,}", "\n\n", text)


def reviews(appid: int, force=False) -> dict:
    appid = int(appid)

    def build():
        body = feeds.get_bytes(
            f"https://steamcommunity.com/app/{appid}/reviews/",
            {"browsefilter": "toprated", "filterLanguage": "english", "p": 1},
        )
        page = (body or b"").decode("utf-8", "replace")
        out = []
        for card in re.split(r'class="apphub_Card ', page)[1:]:
            title = re.search(r'class="title">([^<]+)', card)
            text = review_text(card)
            if not title or text is None:
                continue

            def find(pattern):
                found = re.search(pattern, card)
                return found.group(1).strip() if found else ""

            helpful = find(r'class="found_helpful">\s*([\d,]+) (?:people|person)')
            link = find(r'data-modal-content-url="(https://steamcommunity\.com/[^"]+)"')
            out.append(
                {
                    "up": title.group(1).strip().lower() == "recommended",
                    "hours": find(r'class="hours">([^<]+)'),
                    "author": html.unescape(
                        find(r"apphub_CardContentAuthorName[^>]*>\s*<a[^>]*>([^<]+)")
                    ),
                    "date": find(r'class="date_posted">\s*([^<]+)').replace("Posted:", "").strip(),
                    "helpful": int(helpful.replace(",", "")) if helpful else 0,
                    "text": text[:1500] + ("…" if len(text) > 1500 else ""),
                    "url": feeds.safe_url(link) if link else "",
                }
            )
        return {"items": out[:10]}

    return cached(f"store:reviews:{appid}", "app", build, force)


# What the UI calls.
class StoreApi:
    """What the UI calls: the store."""

    _b: backend.Backend

    # Store: browsing only. Buying and wishlisting open in Steam.
    def store_front(self, force=False):

        return front(self._b, self._b.settings.get("store_region", "nl"), bool(force))

    def store_search(self, q):

        return search(self._b, str(q or ""), self._b.settings.get("store_region", "nl"))

    def store_app(self, appid, force=False):

        try:
            appid = int(appid)
        except (TypeError, ValueError):  # A wrong address like #/app/abc.
            return {"error": "There's no game at this address."}
        return app(self._b, appid, self._b.settings.get("store_region", "nl"), bool(force))

    def store_list(self, q, start=0, force=False):
        return listing(self._b, q or {}, int(start or 0), self._cc(), bool(force))

    def store_charts(self, force=False):
        return charts(self._b, self._cc(), bool(force))

    def store_for_you(self, ach=False):
        return for_you(self._b, self._cc(), bool(ach))

    def store_queue(self, ach=False):
        return queue(self._b, self._cc(), bool(ach))

    def store_queue_seen(self, appid):
        """Remembers a discovery queue game as seen, newest last."""
        seen = [a for a in self._b.user.get("store_seen") or [] if a != int(appid)]
        self._b.user["store_seen"] = (seen + [int(appid)])[-500:]
        self._b.save_user()
        return True

    def store_not_interested(self, appid, on=True):
        skip = [a for a in self._b.user.get("store_skip") or [] if a != int(appid)]
        self._b.user["store_skip"] = (skip + [int(appid)] if on else skip)[-2000:]
        self._b.save_user()
        return True

    def store_sh(self, appids):
        """Achievements, median time and can't-be-100%'d for store rows (Steam Hunters)."""
        try:
            ids = [int(a) for a in (appids or [])][:200]
        except (TypeError, ValueError):
            return {}
        got = sh_rows(self._b, ids)
        return {
            str(a): {
                "n": v.get("ach_count"),
                "median_h": v.get("median_h"),
                "unob": v.get("unobtainable") or 0,
            }
            for a, v in got.items()
        }

    def store_hunt(self, force=False):
        return hunt(self._b, self._cc(), bool(force))

    def store_tags(self):
        return sorted(feeds.tag_names().values(), key=str.lower)

    def _cc(self):
        return self._b.settings.get("store_region", "nl")

    def store_reviews(self, appid, force=False):

        return reviews(int(appid), bool(force))

    def store_app_extras(self, appid, force=False):

        return app_extras(
            self._b, int(appid), self._b.settings.get("store_region", "nl"), bool(force)
        )

    def store_app_friends(self, appid):
        return self._b.friends_owning(int(appid))
