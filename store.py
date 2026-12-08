"""Store: browse the Steam store inside Popped.

Nothing here buys, signs in or touches an account. Buying and wishlisting open in Steam.
"""

from __future__ import annotations

import html
import re
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

import backend
import feeds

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
        categories = feeds.get_json(f"{backend.STORE}/api/featuredcategories", params) or {}
        featured = feeds.get_json(f"{backend.STORE}/api/featured", params) or {}

        def pick(items):
            return [(int(x["id"]), x.get("name", "")) for x in items if x.get("id")]

        def category(key):
            return pick((categories.get(key) or {}).get("items", []))

        # The carousel starts with top sellers, then featured games.
        top = [(x["appid"], x["name"]) for x in feeds.search_list("topsellers", cc)][:30]
        carousel = list(dict.fromkeys(top[:6] + pick(featured.get("featured_win") or [])))[:10]
        lists = {
            "featured": carousel,
            "specials": category("specials")[:24],
            "top": top[:24],
            "new": category("new_releases")[:24],
        }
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

    result = cached(f"store:front:{cc}", "front", build, force)
    for kind in ("featured", "specials", "top", "new"):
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
            "median_pct": round(pcts[len(pcts) // 2], 1) if pcts else None,
            "reviews": info.get("reviews"),
            "tags": info.get("tags") or [],
            "deck": info.get("deck", "unknown"),
            "assets": info.get("assets") or {},
        }

    page = cached(f"store:app4:{cc}:{appid}", "app", build, force)
    if page.get("appid"):
        page["diff"] = (
            b.difficulty(page.get("rarest_pct"), False) if page.get("ach_total") else "unknown"
        )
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


def rarest(appid: int) -> float | None:
    pcts = [
        float(a["percent"]) for a in global_percents(feeds.get_json(GLOBAL_PCT, {"gameid": appid}))
    ]
    return round(min(pcts), 1) if pcts else None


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
            {**row(i, info[i]["name"], info), "rarest_pct": rarest_by_id.get(i)} for i in ids
        ]
        return {
            "achievements": achievements,
            "editions": editions(x),
            "dlc": dlc,
            "similar": similar,
        }

    extras = cached(f"store:extras3:{cc}:{appid}", "app", build, force)
    for game in extras.get("similar") or []:
        pct = game.get("rarest_pct")
        game["diff"] = b.difficulty(pct, False) if pct is not None else "unknown"
    mark(extras.get("similar") or [], b)
    mark(extras.get("dlc") or [], b)
    return extras


# Browse: games by a developer, publisher or tag.
BROWSE_KINDS = {"dev": "developer", "pub": "publisher", "tag": "tags"}


def browse(b, kind: str, value: str, cc: str, force=False) -> dict:
    if kind not in BROWSE_KINDS or not (value or "").strip():
        return {"items": [], "error": "Unknown list."}
    value = value.strip()[:100]

    def build():
        wanted = value
        if kind == "tag":
            tag_ids = {name.lower(): i for i, name in feeds.tag_names().items()}
            if value.lower() not in tag_ids:
                raise RuntimeError(f'Steam has no tag called "{value}".')
            wanted = tag_ids[value.lower()]
        params = {
            BROWSE_KINDS[kind]: wanted,
            "category1": 998,
            "count": 50,
            "infinite": 1,
            "cc": cc,
            "l": "english",
            "os": "win",
        }
        if kind == "tag":
            params["filter"] = "topsellers"  # Most popular games first.
        answer = feeds.get_json(f"{backend.STORE}/search/results/", params) or {}
        page = answer.get("results_html", "")
        ids = [int(i) for i in APP_ID.findall(page)]
        names = {
            int(appid): html.unescape(name).strip()
            for appid, name in re.findall(
                r'data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]+)', page
            )
        }
        info = details(ids, cc)
        items = [
            row(appid, names.get(appid, ""), info)
            for appid in dict.fromkeys(ids)
            if is_game(info.get(appid))
        ]
        return {"items": items, "total": answer.get("total_count") or len(items)}

    result = cached(f"store:browse:{cc}:{kind}:{value.lower()}", "front", build, force)
    mark(result.get("items") or [], b)
    return {"items": [], **result, "kind": kind, "value": value}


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

    def store_browse(self, kind, value, force=False):

        return browse(
            self._b,
            str(kind or ""),
            str(value or ""),
            self._b.settings.get("store_region", "nl"),
            bool(force),
        )

    def store_reviews(self, appid, force=False):

        return reviews(int(appid), bool(force))

    def store_app_extras(self, appid, force=False):

        return app_extras(
            self._b, int(appid), self._b.settings.get("store_region", "nl"), bool(force)
        )

    def store_app_friends(self, appid):
        return self._b.friends_owning(int(appid))
