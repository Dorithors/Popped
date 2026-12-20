"""Home feeds: new PC releases, game news and patch notes.

All public sources, no key needed. Only the title, a short excerpt and a link are kept.
Cached in data/feeds.json so Home opens instantly.
"""

from __future__ import annotations

import html
import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote, urlparse

import backend

FEEDS_FILE = backend.DATA / "feeds.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Popped/4.0"}
MAX_BYTES = 3_000_000
DAY = 86400
NEWS_API = f"{backend.STEAM_API}/ISteamNews/GetNewsForApp/v2/"
COMMUNITY = "https://steamcommunity.com"

# Only sources whose terms allow showing their feed: Steam's own news and PCGamesN.
# Check the terms before adding a source.
NEWS_GROUPS = {
    "steam": ("Steam news for your games", []),
    "pc": ("PCGamesN", [("PCGamesN", "https://www.pcgamesn.com/mainrss.xml")]),
    "deck": ("Steam & Steam Deck news", [("Steam", "https://store.steampowered.com/feeds/news/")]),
}
TTL = {
    "releases": 3 * 3600,
    "news": 30 * 60,
    "changelogs": 60 * 60,
    "game": 6 * 3600,
    "week": 7 * DAY,
    "day": DAY,
    "events": 12 * 3600,
}


# The saved copies.
# Old cache keys from sources or formats Popped no longer uses.
OLD_KEYS = (
    "news:",
    "news2:",
    "game:",
    "maps:",
    "yt:",
    "shach:",
    "shuser:",
    "store:hunt:",
    "store:foryou:",
)
OLD_KEYS += (
    "store:app3:",
    "store:extras:",
    "store:extras2:",
    "store:front:",
    "store:browse:",
    "store:app4:",
    "store:extras3:",
)
lock = threading.Lock()
entries: dict = {}
building: set[str] = set()
building_lock = threading.Lock()


def load() -> dict:
    global entries
    if not entries:
        entries = backend.load_json(FEEDS_FILE, {})
        if any(key.startswith(OLD_KEYS) for key in entries):
            entries = {k: v for k, v in entries.items() if not k.startswith(OLD_KEYS)}
    return entries


def rebuild_later(key: str, kind: str, build):
    with building_lock:
        if key in building:
            return
        building.add(key)

    def run():
        try:
            cached(key, kind, build, force=True)
        finally:
            with building_lock:
                building.discard(key)

    threading.Thread(target=run, daemon=True).start()


def cached(key: str, kind: str, build, force: bool = False):
    """Returns the saved copy right away and refreshes it in the background when it's expired.
    Only a key that was never fetched, or force=True, waits for the network.
    """
    saved = load()
    hit = saved.get(key)
    if hit and not force:
        if time.time() - hit.get("at", 0) >= TTL[kind] or hit.get("error"):
            rebuild_later(key, kind, build)
            return {**hit, "stale": True}
        return hit
    try:
        hit = {**build(), "at": time.time(), "error": ""}
    except Exception as error:  # noqa: BLE001  Keep showing the last good copy.
        hit = {**(hit or {}), "error": str(error)}
    with lock:
        saved[key] = hit
        backend.save_json(FEEDS_FILE, saved)
    return hit


# Fetching and cleaning up.
def get_bytes(url: str, params: dict | None = None) -> bytes | None:
    try:
        answer = backend.session.get(url, params=params, headers=HEADERS, timeout=15, stream=True)
        if answer.status_code != 200:
            return None
        body = answer.raw.read(MAX_BYTES + 1, decode_content=True)
        return None if len(body) > MAX_BYTES else body
    except Exception:  # noqa: BLE001
        return None


def get_json(url: str, params: dict | None = None):
    body = get_bytes(url, params)
    try:
        return json.loads(body) if body else None
    except ValueError:
        return None


def get_page(url: str, params: dict | None = None) -> str:
    return (get_bytes(url, params) or b"").decode("utf-8", "replace")


def plain(text: str, limit: int = 240) -> str:
    """HTML or Steam BBCode to short plain text."""
    text = re.sub(r"\[/?(?:\*|list|olist)\]", " ", text or "")
    text = re.sub(
        r"\[img\].*?\[/img\]|[{\[]STEAM_CLAN_(?:LOC_)?IMAGE[}\]]\S*", " ", text, flags=re.S | re.I
    )
    text = re.sub(r"\[/?[a-z0-9]+(?:[= ][^\]]*)?\]", " ", text, flags=re.I)
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", html.unescape(text)).strip()
    # Bare links read as junk in a short text.
    text = re.sub(r"\s*\bhttps?://\S+", "", text).strip()
    text = re.sub(r" ([,.;:!?])(?=\s|$)", r"\1", text)  # Where a closing tag stood.
    if limit and len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    return text


def notes_text(text: str, limit: int = 4000) -> str:
    """Patch notes keep their lines. List items become bullets."""
    text = re.sub(r"\[/\*\]", "", text or "")
    text = re.sub(r"\[\*\]", "\n• ", text)
    text = re.sub(
        r"\[/?(?:list|olist|p|h1|h2|h3|hr)(?:[= ][^\]]*)?\]|<br\s*/?>|</?p\b[^>]*>|</?li>|</?h\d>",
        "\n",
        text,
        flags=re.I,
    )
    text = re.sub(
        r"\[img\].*?\[/img\]|[{\[]STEAM_CLAN_(?:LOC_)?IMAGE[}\]]\S*", "", text, flags=re.S | re.I
    )
    text = re.sub(r"\[/?[a-z0-9]+(?:[= ][^\]]*)?\]", "", text, flags=re.I)
    text = html.unescape(re.sub(r"<[^>]+>", "", text))
    text = "\n".join(line.strip() for line in text.splitlines())
    text = re.sub(r"•\s*\n+\s*", "• ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text[:limit] + ("…" if len(text) > limit else "")


def safe_url(url: str) -> str:
    url = (url or "").strip()
    return url if re.match(r"^https?://", url) else ""


def timestamp(text: str) -> int:
    if not text:
        return 0
    try:
        return int(parsedate_to_datetime(text).timestamp())
    except (TypeError, ValueError):
        pass
    try:
        return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


def clip(text: str, limit: int) -> str:
    """Cuts at a word with an ellipsis."""
    text = text.strip()
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:-") + "…"


# New releases.
DECK = {3: "verified", 2: "playable", 1: "unsupported"}
FOREIGN = re.compile(r"[Ѐ-ӿ؀-ۿ฀-๿぀-ヿ㐀-鿿가-힯]")
OUT_DAYS, SOON_DAYS = 14, 28  # Out now: the last 2 weeks. Coming soon: the next 4 weeks.
BIG_REVIEWS = 500  # A released game with this many reviews counts as a bigger release.
DATE_FORMATS = ("%d %b, %Y", "%b %d, %Y", "%d %B, %Y", "%B %d, %Y")


def day_of(text: str) -> float:
    """'1 Dec, 2026' or 'Dec 1, 2026' to a timestamp. Vague dates give 0."""
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            pass
    return 0


def search_list(
    list_filter: str, cc: str, sort: str = "", pages: int = 1, stop_before: float = 0
) -> list[dict]:
    """One Steam store search list. Stops once the dates pass stop_before."""
    out = []
    for page in range(pages):
        params = {
            "filter": list_filter,
            "category1": 998,
            "start": page * 100,
            "count": 100,
            "infinite": 1,
            "cc": cc,
            "l": "english",
            "os": "win",
        }
        if sort:
            params["sort_by"] = sort
        results = (get_json(f"{backend.STORE}/search/results/", params) or {}).get(
            "results_html", ""
        )
        found = 0
        for block in re.split(r"(?=<a [^>]*data-ds-appid=)", results)[1:]:
            appid = re.search(r'data-ds-appid="(\d+)"', block)
            name = re.search(r'<span class="title">([^<]+)', block)
            date = re.search(r"search_released[^>]*>\s*([^<]*)", block)
            if not (appid and name):
                continue
            date_text = (date.group(1) if date else "").strip()
            out.append(
                {
                    "appid": int(appid.group(1)),
                    "name": html.unescape(name.group(1)).strip(),
                    "date_text": date_text,
                    "day": day_of(date_text),
                    "rank": len(out),
                }
            )
            found += 1
        if found < 100:
            break
        last_day = out[-1]["day"]
        if stop_before and last_day:
            if sort.endswith("DESC") and last_day < stop_before:
                break
            if sort.endswith("ASC") and last_day > stop_before:
                break
    return out


tag_cache: dict[int, str] = {}


def tag_names() -> dict[int, str]:
    if not tag_cache:
        saved = load().get("tagnames") or {}
        if saved and time.time() - saved.get("at", 0) < 30 * DAY:
            tag_cache.update({int(k): v for k, v in saved["names"].items()})
        else:
            tags = get_json(f"{backend.STORE}/tagdata/populartags/english") or []
            tag_cache.update(
                {int(t["tagid"]): t["name"] for t in tags if t.get("tagid") and t.get("name")}
            )
            if tag_cache:
                with lock:
                    load()["tagnames"] = {
                        "at": time.time(),
                        "names": {str(k): v for k, v in tag_cache.items()},
                    }
    return tag_cache


def store_item(item: dict, names: dict[int, str]) -> dict:
    """One IStoreBrowseService item, the way the UI wants it."""
    assets = item.get("assets") or {}
    url_format = assets.get("asset_url_format", "")

    def art(kind):
        if not (url_format and assets.get(kind)):
            return ""
        return backend.CDN + url_format.replace("${FILENAME}", assets[kind])

    release = item.get("release") or {}
    purchase = item.get("best_purchase_option") or {}
    summary = (item.get("reviews") or {}).get("summary_filtered") or {}
    tags = sorted(item.get("tags") or [], key=lambda t: -t.get("weight", 0))
    final = purchase.get("final_price_in_cents")
    original = purchase.get("original_price_in_cents")
    discount = purchase.get("discount_pct")
    if not discount and final and original and int(original):
        discount = round(100 - int(final) * 100 / int(original))
    deck = (item.get("platforms") or {}).get("steam_deck_compat_category") or 0
    categories = (item.get("categories") or {}).get("feature_categoryids") or []
    short = (item.get("basic_info") or {}).get("short_description") or ""
    return {
        "name": item.get("name", ""),
        "type": item.get("type", 0),  # 0 = game.
        "release_ts": release.get("steam_release_date")
        or release.get("original_release_date")
        or 0,
        "coming_soon": bool(release.get("is_coming_soon")),
        "deck": DECK.get(deck, "unknown"),
        "has_ach": 22 in categories,
        "price": purchase.get("formatted_final_price") or ("Free" if item.get("is_free") else ""),
        "price_orig": purchase.get("formatted_original_price") or "",
        "discount": discount or 0,
        "reviews": {
            "label": summary.get("review_score_label", ""),
            "score": summary.get("review_score", 0),
            "count": summary.get("review_count", 0),
            "pct": summary.get("percent_positive"),
        }
        if summary.get("review_count")
        else None,
        "tags": [names[t["tagid"]] for t in tags if t.get("tagid") in names],
        "assets": {
            "header": art("header"),
            "capsule": art("main_capsule"),
            "cover": art("library_capsule"),
        },
        "short": clip(html.unescape(short), 220),
    }


def details(appids: list[int], cc: str) -> dict[int, dict]:
    """Store details for many apps, 50 per request."""
    out, names = {}, tag_names()
    for start in range(0, len(appids), 50):
        request = {
            "ids": [{"appid": a} for a in appids[start : start + 50]],
            "context": {"language": "english", "country_code": cc.upper()},
            "data_request": {
                "include_release": True,
                "include_platforms": True,
                "include_assets": True,
                "include_basic_info": True,
                "include_reviews": True,
                "include_tag_count": 10,
            },
        }
        answer = get_json(
            f"{backend.STEAM_API}/IStoreBrowseService/GetItems/v1/",
            {"input_json": json.dumps(request)},
        )
        for item in ((answer or {}).get("response") or {}).get("store_items", []):
            out[int(item.get("appid") or item.get("id") or 0)] = store_item(item, names)
    return out


def releases(cc: str, force: bool = False) -> dict:
    """Out now and Coming soon, with reviews, tags, Deck status and price. The UI filters them."""

    def build():
        now = time.time()
        midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        today = midnight.timestamp()
        start, end = today - OUT_DAYS * DAY, today + (SOON_DAYS + 1) * DAY
        lists = {
            "new": search_list("popularnew", cc, "Released_DESC", 2, start),
            "top": search_list("topsellers", cc, "", 2),
            "soon": search_list("popularcomingsoon", cc, "Released_ASC", 3, end),
            "wish": search_list("popularwishlist", cc, "", 2),
        }
        popular = {x["appid"] for kind in ("top", "wish") for x in lists[kind]}
        candidates: dict[int, dict] = {}
        for kind in ("new", "top", "soon", "wish"):
            for x in lists[kind]:
                if x["day"] and start <= x["day"] < end and x["appid"] not in candidates:
                    candidates[x["appid"]] = x
        if not candidates:
            raise RuntimeError("Couldn't reach the Steam store.")
        info = details(list(candidates), cc)
        released, upcoming = [], []
        for appid, x in candidates.items():
            game = info.get(appid)
            if not game:
                continue
            reviews = (game.get("reviews") or {}).get("count") or 0
            item = {**x, **game, "big": appid in popular or reviews >= BIG_REVIEWS}
            item["day_ts"] = x["day"]
            later = x["day"] >= today + DAY or (game["coming_soon"] and x["day"] >= today)
            (upcoming if later else released).append(item)
        released.sort(key=lambda x: (-x["day_ts"], x["rank"]))
        upcoming.sort(key=lambda x: (x["day_ts"], x["rank"]))
        return {"released": released, "upcoming": upcoming, "now": now}

    return cached(f"releases2:{cc}", "releases", build, force)


# News and patch notes.
NS = {
    "media": "http://search.yahoo.com/mrss/",
    "atom": "http://www.w3.org/2005/Atom",
    "content": "http://purl.org/rss/1.0/modules/content/",
    "dc": "http://purl.org/dc/elements/1.1/",
}
IMAGE_TAGS = (("media:content", "url"), ("media:thumbnail", "url"), ("enclosure", "url"))


def feed_image(entry, description: str) -> str:
    for path, attr in IMAGE_TAGS:
        element = entry.find(path, NS)
        if element is None or not element.get(attr):
            continue
        if path != "enclosure" or "image" in (element.get("type") or "image"):
            return element.get(attr)
    found = re.search(r'<img[^>]+src="([^"]+)"', description or "")
    return html.unescape(found.group(1)) if found else ""


def parse_feed(source: str, body: bytes) -> list[dict]:
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return []
    out = []
    for entry in (root.findall("./channel/item") or root.findall("atom:entry", NS))[:25]:

        def text(path):
            return (entry.findtext(path, default="", namespaces=NS) or "").strip()

        link = text("link")
        if not link:
            element = entry.find("atom:link", NS)
            link = element.get("href", "") if element is not None else ""
        description = (
            text("description")
            or text("atom:summary")
            or text("content:encoded")
            or text("atom:content")
        )
        title = plain(text("title"), 0)
        if title and safe_url(link):
            author = text("dc:creator") or text("atom:author/atom:name") or text("author")
            published = text("pubDate") or text("atom:published") or text("atom:updated")
            out.append(
                {
                    "source": source,
                    "title": title,
                    "url": safe_url(link),
                    "excerpt": plain(description),
                    "author": plain(author, 0)[:80],
                    "image": safe_url(feed_image(entry, description)),
                    "t": timestamp(published),
                }
            )
    return out


# Steam's news API also has press articles. Only allowed sources are kept.
PRESS_OK = {"pcgamesn"}
STEAM_HOSTS = ("steamstatic.com", "steampowered.com", "steamusercontent.com")
STEAM_HOSTS += ("steamcommunity.com", "steamcdn-a.akamaihd.net", "steamstore-a.akamaihd.net")
STEAM_HOSTS += ("steamuserimages-a.akamaihd.net", "steamusercontent-a.akamaihd.net")
PATCH_WORDS = re.compile(r"\b(patch|hotfix|update|changelog|version)\b", re.I)


def press_ok(news_item: dict) -> bool:
    label = re.sub(r"[^a-z0-9]", "", (news_item.get("feedlabel") or "").lower())
    return label in PRESS_OK and not FOREIGN.search(news_item.get("title", ""))


def is_official(news_item: dict) -> bool:
    return news_item.get("feedname") == "steam_community_announcements"


def press_label(news_item: dict) -> str:
    return news_item.get("feedlabel") or news_item.get("author") or "News"


def steam_own(item: dict) -> bool:
    """Keeps developer posts and leaves out press reposts."""
    if "/news/app/" in item.get("url", ""):
        return True
    host = urlparse(item.get("image") or "").hostname or ""
    return any(host == h or host.endswith("." + h) for h in STEAM_HOSTS)


def steam_news(appids: list[int], names: dict[int, str], patch_only: bool) -> list[dict]:
    def one(appid):
        params = {
            "appid": appid,
            "count": 10 if patch_only else 5,
            "maxlength": 0,  # Steam's own short text glues words together.
        }
        if patch_only:
            params["feeds"] = "steam_community_announcements"
        answer = get_json(NEWS_API, params) or {}
        out = []
        for news_item in (answer.get("appnews") or {}).get("newsitems", []):
            tagged = "patchnotes" in (news_item.get("tags") or [])
            if patch_only and not (tagged or PATCH_WORDS.search(news_item.get("title", ""))):
                continue
            if not patch_only and tagged:
                continue  # Patch notes have their own mode.
            official = is_official(news_item)
            if not official and not press_ok(news_item):
                continue
            item = {
                "source": names.get(appid, "") if official else press_label(news_item),
                "game": names.get(appid, ""),
                "appid": appid,
                "official": official,
                "title": plain(news_item.get("title", ""), 0),
                "url": safe_url(news_item.get("url", "")),
                "excerpt": plain(news_item.get("contents", "")),
                "image": "",
                "t": int(news_item.get("date") or 0),
            }
            if patch_only:
                item["notes"] = notes_text(news_item.get("contents", ""))
            if item["title"] and item["url"]:
                out.append(item)
        return out

    with ThreadPoolExecutor(max_workers=6) as pool:
        return [item for chunk in pool.map(one, appids) for item in chunk]


def your_games(
    b: "backend.Backend", recent_days: int, top_played: int
) -> tuple[list[int], dict[int, str]]:
    games = b.lib.get("games", [])
    names = {g["appid"]: g["name"] for g in games}
    cutoff = time.time() - recent_days * DAY
    by_last_played = sorted(games, key=lambda g: -(g.get("last_played") or 0))
    recent = [g["appid"] for g in by_last_played if (g.get("last_played") or 0) >= cutoff][:12]
    ids = list(dict.fromkeys(recent + list(b.user.get("tracked", []))))
    if top_played:
        most_played = sorted(games, key=lambda g: -g["playtime_h"])[:top_played]
        ids += [g["appid"] for g in most_played if g["appid"] not in ids]
    return ids[:20], names


def news(b: "backend.Backend", groups: list[str], force: bool = False) -> dict:
    groups = [g for g in groups if g in NEWS_GROUPS] or list(NEWS_GROUPS)

    def read(source):
        group, name, url = source
        return group, parse_feed(name, get_bytes(url) or b"")

    def build():
        items = []
        sources = [(group, name, url) for group in groups for name, url in NEWS_GROUPS[group][1]]
        with ThreadPoolExecutor(max_workers=6) as pool:
            for group, chunk in pool.map(read, sources):
                items += [
                    {**x, "group": group} for x in chunk[:12] if group != "deck" or steam_own(x)
                ]
        if "steam" in groups:
            ids, names = your_games(b, 30, 6)
            items += [{**x, "group": "steam"} for x in steam_news(ids, names, patch_only=False)]
        seen, per_group, out = set(), {}, []
        for item in sorted(items, key=lambda x: -x["t"]):
            title = item["title"].lower()
            if title in seen or per_group.get(item["group"], 0) >= 25:
                continue
            seen.add(title)
            per_group[item["group"]] = per_group.get(item["group"], 0) + 1
            out.append(item)
        if not out:
            raise RuntimeError("No news could be loaded.")
        return {"items": out, "groups": [[g, NEWS_GROUPS[g][0]] for g in groups]}

    # news3: without press reposts.
    return cached("news3:" + ",".join(sorted(groups)), "news", build, force)


def changelogs(b: "backend.Backend", force: bool = False) -> dict:
    def build():
        ids, names = your_games(b, 30, 0)
        items = sorted(steam_news(ids, names, patch_only=True), key=lambda x: -x["t"])
        return {"items": items[:40], "games": len(ids)}

    key = "changelogs:" + ",".join(map(str, sorted(your_games(b, 30, 0)[0])))
    return cached(key, "changelogs", build, force)


# Per game: news and tips (game page).
GUIDE_LINK = re.compile(
    r'href="(https://steamcommunity\.com/sharedfiles/filedetails/\?id=(\d+))[^"]*"'
    r"([\s\S]{0,2500}?)workshopItemTitle[^>]*>([^<]+)<"
)


def guides(appid: int, search: str = "") -> list[dict]:
    """Top rated Steam guides for the game, achievement guides first."""
    out, seen = [], set()
    for tag in ("",) if search else ("Achievements", ""):
        # Only English guides.
        params = {
            "browsefilter": "toprated",
            "l": "english",
            "requiredtags[]": ["English", tag] if tag else ["English"],
        }
        if search:
            params["searchText"] = search
        for found in GUIDE_LINK.finditer(get_page(f"{COMMUNITY}/app/{appid}/guides/", params)):
            guide_id, title = found.group(2), html.unescape(found.group(4)).strip()
            if guide_id in seen or FOREIGN.search(title):
                continue
            stars = re.search(r"/(\d)-star", found.group(3))
            seen.add(guide_id)
            out.append(
                {
                    "title": title,
                    "url": found.group(1),
                    "stars": int(stars.group(1)) if stars else None,
                    "achievement": bool(tag),
                }
            )
        if len(out) >= 8:
            break
    return out[:12]


def discussions(appid: int, query: str = "achievement") -> list[dict]:
    """Recent achievement threads from the game's Steam forum."""
    page = get_page(
        f"{COMMUNITY}/app/{appid}/discussions/search/",
        {"q": query, "gidforum": 0, "l": "english"},
    )
    out = []
    for block in re.split(r'(?=class="forum_topic_overlay")', page)[1:]:
        link = re.search(r'class="forum_topic_overlay" href="([^"]+)"', block)
        name = re.search(r'<div class="forum_topic_name[^"]*">\s*([\s\S]*?)\s*</div>', block)
        if not (link and name):
            continue
        title = plain(name.group(1), 0)
        if not title or FOREIGN.search(title):
            continue
        replies = re.search(r'forum_topic_reply_count">[\s\S]*?</?img[^>]*>\s*(\d[\d,]*)', block)
        posted = re.search(r'data-timestamp="(\d+)"', block)
        out.append(
            {
                "title": title,
                "url": safe_url(link.group(1)),
                "replies": int(replies.group(1).replace(",", "")) if replies else 0,
                "t": int(posted.group(1)) if posted else 0,
            }
        )
    return out[:10]


def guides_and_threads(appid: int, search: str = "", query: str = "achievement"):
    with ThreadPoolExecutor(max_workers=2) as pool:
        guide_job = pool.submit(guides, appid, search)
        thread_job = pool.submit(discussions, appid, query)
        return guide_job.result(), thread_job.result()


def ach_search(appid: int, name: str, force: bool = False) -> dict:
    """Steam guides and threads about one achievement, cached for 6 hours."""

    def build():
        found_guides, threads = guides_and_threads(appid, name, f'"{name}"')
        return {"guides": found_guides[:6], "threads": threads[:6]}

    return cached(f"achsearch:{appid}:{name.lower()}", "game", build, force)


# YouTube, through the Data API with your own key.
YT_API = "https://www.googleapis.com/youtube/v3"
YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def video_length(iso: str) -> str:
    found = re.match(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso or "")
    if not found:
        return ""
    days, hours, minutes, seconds = (int(x or 0) for x in found.groups())
    hours += days * 24
    return f"{hours}:{minutes:02d}:{seconds:02d}" if hours else f"{minutes}:{seconds:02d}"


def view_count(views) -> str:
    views = int(views or 0)
    if views >= 1e6:
        return f"{views / 1e6:.1f}M views"
    if views >= 1e3:
        return f"{views / 1e3:.0f}K views"
    return f"{views} views"


def age_text(iso: str) -> str:
    try:
        posted = datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
    except (ValueError, AttributeError):
        return ""
    days = (time.time() - posted) / DAY
    for size, unit in ((365, "year"), (30, "month"), (7, "week"), (1, "day")):
        if days >= size:
            count = int(days // size)
            return f"{count} {unit}{'s' if count > 1 else ''} ago"
    return "today"


def youtube_search(query: str, key: str, limit: int = 12) -> list[dict]:
    """Videos through the YouTube Data API with your own key.
    Results are shown as YouTube returns them. Uses about 101 quota units per search.
    """
    try:
        found = backend.session.get(
            f"{YT_API}/search",
            params={
                "part": "snippet",
                "type": "video",
                "q": query,
                "maxResults": limit,
                "videoEmbeddable": "true",
                "relevanceLanguage": "en",
                "key": key,
            },
            timeout=15,
        )
        if found.status_code in (400, 403):
            errors = (found.json().get("error") or {}).get("errors") or [{}]
            if "quota" in errors[0].get("reason", "").lower():
                raise RuntimeError(
                    "YouTube's daily limit for your key is used up; try again tomorrow."
                )
            raise RuntimeError(
                "YouTube didn't accept the API key. Check it in Settings › Refresh & art."
            )
        found.raise_for_status()
        ids = [
            item["id"]["videoId"]
            for item in found.json().get("items", [])
            if YT_ID.match(str((item.get("id") or {}).get("videoId", "")))
        ]
        if not ids:
            return []
        videos_answer = backend.session.get(
            f"{YT_API}/videos",
            params={
                "part": "snippet,contentDetails,statistics,status",
                "id": ",".join(ids),
                "key": key,
            },
            timeout=15,
        )
        videos_answer.raise_for_status()
    except RuntimeError:
        raise
    except Exception:  # noqa: BLE001
        raise RuntimeError("Couldn't reach YouTube right now.")
    by_id = {video["id"]: video for video in videos_answer.json().get("items", [])}
    out = []
    for video_id in ids:
        video = by_id.get(video_id)
        if not video:
            continue
        snippet = video.get("snippet") or {}
        length = video_length((video.get("contentDetails") or {}).get("duration", ""))
        if not length or length == "0:00":  # Live streams and premieres are labelled.
            live = snippet.get("liveBroadcastContent") in ("live", "upcoming")
            length = "Live" if live else ""
        out.append(
            {
                "id": video_id,
                "title": str(snippet.get("title", ""))[:200],
                "channel": str(snippet.get("channelTitle", ""))[:80],
                "length": length,
                "views": view_count((video.get("statistics") or {}).get("viewCount")),
                "age": age_text(snippet.get("publishedAt", "")),
                "thumb": f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg",
            }
        )
    return out


def videos(name: str, ach: str = "", force: bool = False, key: str = "") -> dict:
    """YouTube guide videos for a game or achievement, cached for 6 hours.
    Without a key there's only a link to YouTube's search.
    """
    query = f'{name} "{ach}" achievement' if ach else f"{name} 100% achievement guide"
    url = "https://www.youtube.com/results?search_query=" + quote(query)
    if not key:
        return {"query": query, "items": [], "need_key": True, "url": url}
    found = cached(
        f"yt2:{query.lower()}",
        "game",
        lambda: {"query": query, "items": youtube_search(query, key)},
        force,
    )
    return {**found, "url": url}


def game_extras(appid: int, name: str, force: bool = False) -> dict:
    """News and tips for one game."""

    def build():
        answer = get_json(NEWS_API, {"appid": appid, "count": 12, "maxlength": 0}) or {}
        news_items = []
        for news_item in (answer.get("appnews") or {}).get("newsitems", []):
            official = is_official(news_item)
            if not official and not press_ok(news_item):
                continue
            item = {
                "source": "Developer" if official else press_label(news_item),
                "patch": "patchnotes" in (news_item.get("tags") or []),
                "title": plain(news_item.get("title", ""), 0),
                "url": safe_url(news_item.get("url", "")),
                "excerpt": plain(news_item.get("contents", "")),
                "t": int(news_item.get("date") or 0),
            }
            if item["title"] and item["url"]:
                news_items.append(item)
        found_guides, threads = guides_and_threads(appid)
        return {"news": news_items, "guides": found_guides, "threads": threads}

    # game2: after the press sources changed.
    return cached(f"game2:{appid}", "game", build, force)


# What the UI calls.
class FeedsApi:
    """What the UI calls: home's feeds, news, guides and videos."""

    _b: backend.Backend

    def ach_search(self, appid, name, force=False):
        """Steam guides and threads about one achievement."""

        return ach_search(int(appid), str(name), bool(force))

    def videos(self, appid, ach="", force=False):
        """YouTube guide videos for a game or achievement, with your own key.
        Without a key: a link to YouTube's search.
        """

        b = self._b
        name = b.real_name(appid)
        if not name:
            return {"items": [], "query": ""}
        try:
            return videos(
                name, str(ach or ""), bool(force), (b.settings.get("yt_key") or "").strip()
            )
        except RuntimeError as e:
            return {
                "items": [],
                "query": name,
                "error": str(e),
                "url": "https://www.youtube.com/results?search_query="
                + quote(f"{name} {ach or '100% achievement guide'}"),
            }

    # Home feeds.
    def releases(self, force=False):

        return releases(self._b.settings.get("store_region", "nl"), bool(force))

    def home_feed(self, force=False):

        b = self._b
        if b.settings.get("home_feed") == "changelogs":
            return {"mode": "changelogs", **changelogs(b, bool(force))}
        return {"mode": "news", **news(b, b.settings.get("news_sources") or [], bool(force))}

    def game_extras(self, appid, force=False):

        return game_extras(int(appid), self._b.real_name(appid), bool(force))

    def news_groups(self):

        return [[k, v[0], [n for n, _ in v[1]]] for k, v in NEWS_GROUPS.items()]
