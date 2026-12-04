"""Home page feeds: new PC releases, game news and patch notes.

All public sources, no key needed:
  * New releases: Steam store search ("popular new" / "popular upcoming", newest first), then
    IStoreBrowseService/GetItems for release date, Steam Deck status, price, art and achievements.
  * News: Steam's news API for the games you play (developer posts plus press articles about those
    games), and RSS feeds from PC and general gaming sites.
  * Patch notes: Steam community announcements tagged as patch notes, for recent and tracked games.

Only titles, a short excerpt and a link are kept; the UI links to the full article.
Everything is cached in data/feeds.json so Home opens instantly.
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

F_FEEDS = backend.DATA / "feeds.json"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Popped/4.0"}
MAX_BYTES = 3_000_000

# Only sources whose terms allow an app to show their feed: Steam's own news, and PCGamesN, whose
# terms allow using its RSS feeds with a link to the original article (networknmedia.com/terms).
# Left out on purpose (checked 2026-12-03): Future plc (PC Gamer, GamesRadar+) forbids bots that
# monitor its content; Ziff Davis (IGN, Eurogamer, Rock Paper Shotgun, VG247) forbids retrieval
# programs; GamingOnLinux's feed says "do not reproduce without consent". Ask before adding a source.
NEWS_GROUPS = {
    "steam": ("Steam news for your games", []),
    "pc": ("PCGamesN", [("PCGamesN", "https://www.pcgamesn.com/mainrss.xml")]),
    "deck": ("Steam & Steam Deck news", [("Steam", "https://store.steampowered.com/feeds/news/")]),
}
TTL = {"releases": 3 * 3600, "news": 30 * 60, "changelogs": 60 * 60, "game": 6 * 3600, "week": 7 * 86400, "events": 12 * 3600}
_lock = threading.Lock()
_cache: dict = {}


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
# cache keys from Popped 0.1 holding data from sources Popped no longer reads (old news sources, Map Genie /
# IGN lookups, YouTube's search page, Steam Hunters): dropped when the cache loads
OLD_KEYS = ("news:", "news2:", "game:", "maps:", "yt:", "shach:", "shuser:", "store:hunt", "store:app3:", "store:extras")


def _load():
    global _cache
    if not _cache:
        _cache = backend.load_json(F_FEEDS, {})
        if any(k.startswith(OLD_KEYS) for k in _cache):
            _cache = {k: v for k, v in _cache.items() if not k.startswith(OLD_KEYS)}
    return _cache


_building: set[str] = set()
_building_lock = threading.Lock()


def _rebuild_later(key: str, kind: str, build):
    with _building_lock:
        if key in _building:
            return
        _building.add(key)

    def run():
        try:
            cached(key, kind, build, force=True)
        finally:
            with _building_lock:
                _building.discard(key)
    threading.Thread(target=run, daemon=True).start()


def cached(key: str, kind: str, build, force: bool = False):
    """Saved copy first: a fresh copy is returned as is; an expired one is returned right away too
    (marked "stale") while a background rebuild fetches the new one for next time. Only a key that
    was never fetched (or force=True, the refresh buttons) waits for the network."""
    c = _load()
    hit = c.get(key)
    if hit and not force:
        if time.time() - hit.get("at", 0) >= TTL[kind] or hit.get("error"):
            _rebuild_later(key, kind, build)
            return {**hit, "stale": True}
        return hit
    try:
        data = build()
        hit = {**data, "at": time.time(), "error": ""}
    except Exception as e:  # noqa: BLE001  keep showing the last good copy
        hit = {**(hit or {}), "error": str(e)}
    with _lock:
        c[key] = hit
        backend.save_json(F_FEEDS, c)
    return hit


def get_bytes(url: str, params: dict | None = None) -> bytes | None:
    try:
        r = backend.session.get(url, params=params, headers=UA, timeout=15, stream=True)
        if r.status_code != 200:
            return None
        body = r.raw.read(MAX_BYTES + 1, decode_content=True)
        return None if len(body) > MAX_BYTES else body
    except Exception:  # noqa: BLE001
        return None


def get_json(url: str, params: dict | None = None):
    body = get_bytes(url, params)
    try:
        return json.loads(body) if body else None
    except ValueError:
        return None


def plain(text: str, limit: int = 240) -> str:
    """HTML / Steam BBCode -> short plain text."""
    t = re.sub(r"\[/?(?:\*|list|olist)\]", " ", text or "")
    t = re.sub(r"\[img\].*?\[/img\]|\{STEAM_CLAN_IMAGE\}\S*", " ", t, flags=re.S | re.I)
    t = re.sub(r"\[/?[a-z0-9]+(?:[= ][^\]]*)?\]", " ", t, flags=re.I)
    t = re.sub(r"<(script|style)\b.*?</\1>", " ", t, flags=re.S | re.I)
    t = re.sub(r"<[^>]+>", " ", t)
    t = re.sub(r"\s+", " ", html.unescape(t)).strip()
    if limit and len(t) > limit:
        t = t[:limit].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    return t


def notes_text(text: str, limit: int = 4000) -> str:
    """Patch notes keep their line structure: list items become bullets."""
    t = text or ""
    t = re.sub(r"\[/\*\]", "", t)
    t = re.sub(r"\[\*\]", "\n• ", t)
    t = re.sub(r"\[/?(?:list|olist|p|h1|h2|h3|hr)(?:[= ][^\]]*)?\]|<br\s*/?>|</?p\b[^>]*>|</?li>|</?h\d>", "\n", t, flags=re.I)
    t = re.sub(r"\[img\].*?\[/img\]|\{STEAM_CLAN_IMAGE\}\S*", "", t, flags=re.S | re.I)
    t = re.sub(r"\[/?[a-z0-9]+(?:[= ][^\]]*)?\]", "", t, flags=re.I)
    t = re.sub(r"<[^>]+>", "", t)
    t = html.unescape(t)
    t = "\n".join(line.strip() for line in t.splitlines())
    t = re.sub(r"•\s*\n+\s*", "• ", t)
    t = re.sub(r"\n{3,}", "\n\n", t).strip()
    return t[:limit] + ("…" if len(t) > limit else "")


def safe_url(u: str) -> str:
    u = (u or "").strip()
    return u if re.match(r"^https?://", u) else ""


def ts(s: str) -> int:
    if not s:
        return 0
    try:
        return int(parsedate_to_datetime(s).timestamp())
    except (TypeError, ValueError):
        pass
    try:
        return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


# --------------------------------------------------------------------------- #
# new releases
# --------------------------------------------------------------------------- #
DECK = {3: "verified", 2: "playable", 1: "unsupported"}
FOREIGN = re.compile(r"[Ѐ-ӿ؀-ۿ฀-๿぀-ヿ㐀-鿿가-힯]")


OUT_DAYS, SOON_DAYS = 14, 28   # "Out now": released in the last 2 weeks; "Coming soon": the next 4 weeks
BIG_REVIEWS = 500              # a released game with this many reviews counts as a bigger release


def _search(filt: str, cc: str, sort: str = "", pages: int = 1, stop_before: float = 0) -> list[dict]:
    """One Steam store search list: appid, name, the listed release date (parsed when it's a real day)
    and its position in the list. Stops paging once dates (when sorted by date) pass stop_before."""
    out = []
    for page in range(pages):
        params = {"filter": filt, "category1": 998, "start": page * 100, "count": 100, "infinite": 1, "cc": cc, "l": "english", "os": "win"}
        if sort:
            params["sort_by"] = sort
        d = get_json(f"{backend.STORE}/search/results/", params) or {}
        h = d.get("results_html", "")
        got = 0
        for block in re.split(r"(?=<a [^>]*data-ds-appid=)", h)[1:]:
            m = re.search(r'data-ds-appid="(\d+)"', block)
            n = re.search(r'<span class="title">([^<]+)', block)
            dt = re.search(r'search_released[^>]*>\s*([^<]*)', block)
            if not (m and n):
                continue
            text = (dt.group(1) if dt else "").strip()
            out.append({"appid": int(m.group(1)), "name": html.unescape(n.group(1)).strip(), "date_text": text,
                        "day": _day(text), "rank": len(out)})
            got += 1
        if got < 100:
            break
        if stop_before and sort.endswith("DESC") and out[-1]["day"] and out[-1]["day"] < stop_before:
            break
        if stop_before and sort.endswith("ASC") and out[-1]["day"] and out[-1]["day"] > stop_before:
            break
    return out


def _day(text: str) -> float:
    """'1 Dec, 2026' / 'Dec 1, 2026' -> timestamp of that day; vague dates ('2027', 'Coming soon') -> 0."""
    for fmt in ("%d %b, %Y", "%b %d, %Y", "%d %B, %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            pass
    return 0


_tagnames: dict[int, str] = {}


def tag_names() -> dict[int, str]:
    if not _tagnames:
        c = _load().get("tagnames") or {}
        if c and time.time() - c.get("at", 0) < 30 * 86400:
            _tagnames.update({int(k): v for k, v in c["names"].items()})
        else:
            d = get_json(f"{backend.STORE}/tagdata/populartags/english") or []
            _tagnames.update({int(t["tagid"]): t["name"] for t in d if t.get("tagid") and t.get("name")})
            if _tagnames:
                with _lock:
                    _load()["tagnames"] = {"at": time.time(), "names": {str(k): v for k, v in _tagnames.items()}}
    return _tagnames


def _clip(text: str, n: int) -> str:
    """Cut at a word boundary with an ellipsis (not mid-word)."""
    text = text.strip()
    if len(text) <= n:
        return text
    cut = text[:n].rsplit(" ", 1)[0].rstrip(" ,.;:-")
    return cut + "…"


def _details(appids: list[int], cc: str) -> dict[int, dict]:
    out, names = {}, tag_names()
    for i in range(0, len(appids), 50):
        req = {"ids": [{"appid": a} for a in appids[i:i + 50]], "context": {"language": "english", "country_code": cc.upper()},
               "data_request": {"include_release": True, "include_platforms": True, "include_assets": True, "include_basic_info": True,
                                "include_reviews": True, "include_tag_count": 10}}
        d = get_json(f"{backend.STEAM_API}/IStoreBrowseService/GetItems/v1/", {"input_json": json.dumps(req)}) or {}
        for it in (d.get("response") or {}).get("store_items", []):
            a = it.get("assets") or {}
            fmt = a.get("asset_url_format", "")
            url = (lambda k: backend.CDN + fmt.replace("${FILENAME}", a[k]) if fmt and a.get(k) else "")
            rel = it.get("release") or {}
            bp = it.get("best_purchase_option") or {}
            rv = (it.get("reviews") or {}).get("summary_filtered") or {}
            tags = [names[t["tagid"]] for t in sorted(it.get("tags") or [], key=lambda t: -t.get("weight", 0)) if t.get("tagid") in names]
            final, orig = bp.get("final_price_in_cents"), bp.get("original_price_in_cents")
            out[int(it.get("appid") or it.get("id") or 0)] = {
                "name": it.get("name", ""), "type": it.get("type", 0),   # 0 = game (not DLC, hardware, music...)
                "release_ts": rel.get("steam_release_date") or rel.get("original_release_date") or 0,
                "coming_soon": bool(rel.get("is_coming_soon")),
                "deck": DECK.get((it.get("platforms") or {}).get("steam_deck_compat_category"), "unknown"),
                "has_ach": 22 in ((it.get("categories") or {}).get("feature_categoryids") or []),
                "price": bp.get("formatted_final_price") or ("Free" if it.get("is_free") else ""),
                "price_orig": bp.get("formatted_original_price") or "",
                "discount": bp.get("discount_pct") or (round(100 - int(final) * 100 / int(orig)) if final and orig and int(orig) else 0),
                "reviews": {"label": rv.get("review_score_label", ""), "score": rv.get("review_score", 0),
                            "count": rv.get("review_count", 0), "pct": rv.get("percent_positive")} if rv.get("review_count") else None,
                "tags": tags,
                "assets": {"header": url("header"), "capsule": url("main_capsule"), "cover": url("library_capsule")},
                "short": _clip(html.unescape((it.get("basic_info") or {}).get("short_description") or ""), 220),
            }
    return out


def releases(cc: str, force: bool = False) -> dict:
    """Out now (last 2 weeks) and Coming soon (next 4 weeks), each with reviews, top tags, Deck status,
    price and whether it's a 'bigger' release (top sellers, most wishlisted, or many reviews).
    Filtering (well reviewed, my genres, bigger, has achievements) happens in the UI."""
    def build():
        now = time.time()
        today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        lo, hi = today - OUT_DAYS * 86400, today + (SOON_DAYS + 1) * 86400
        lists = {
            "new": _search("popularnew", cc, "Released_DESC", 2, lo),
            "top": _search("topsellers", cc, "", 2),
            "soon": _search("popularcomingsoon", cc, "Released_ASC", 3, hi),
            "wish": _search("popularwishlist", cc, "", 2),
        }
        big = {x["appid"] for k in ("top", "wish") for x in lists[k]}
        pool: dict[int, dict] = {}
        for x in [y for k in ("new", "top", "soon", "wish") for y in lists[k]]:
            if x["day"] and lo <= x["day"] < hi and x["appid"] not in pool:
                pool[x["appid"]] = x
        if not pool:
            raise RuntimeError("Couldn't reach the Steam store.")
        det = _details(list(pool), cc)
        rel, up = [], []
        for a, x in pool.items():
            d = det.get(a)
            if not d:
                continue
            item = {**x, **d, "big": a in big or ((d.get("reviews") or {}).get("count") or 0) >= BIG_REVIEWS}
            item["day_ts"] = x["day"]
            (up if x["day"] >= today + 86400 or (d["coming_soon"] and x["day"] >= today) else rel).append(item)
        rel.sort(key=lambda x: (-x["day_ts"], x["rank"]))
        up.sort(key=lambda x: (x["day_ts"], x["rank"]))
        return {"released": rel, "upcoming": up, "now": now}
    return cached(f"releases2:{cc}", "releases", build, force)


# --------------------------------------------------------------------------- #
# news + patch notes
# --------------------------------------------------------------------------- #
NS = {"media": "http://search.yahoo.com/mrss/", "atom": "http://www.w3.org/2005/Atom",
      "content": "http://purl.org/rss/1.0/modules/content/", "dc": "http://purl.org/dc/elements/1.1/"}


def parse_feed(source: str, body: bytes) -> list[dict]:
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return []
    out = []
    items = root.findall("./channel/item") or root.findall("atom:entry", NS)
    for it in items[:25]:
        g = lambda path: (it.findtext(path, default="", namespaces=NS) or "").strip()
        link = g("link")
        if not link:
            el = it.find("atom:link", NS)
            link = el.get("href", "") if el is not None else ""
        desc = g("description") or g("atom:summary") or g("content:encoded") or g("atom:content")
        img = ""
        for path, attr in (("media:content", "url"), ("media:thumbnail", "url"), ("enclosure", "url")):
            el = it.find(path, NS)
            if el is not None and el.get(attr) and (path != "enclosure" or "image" in (el.get("type") or "image")):
                img = el.get(attr)
                break
        if not img:
            m = re.search(r'<img[^>]+src="([^"]+)"', desc or "")
            img = html.unescape(m.group(1)) if m else ""
        title = plain(g("title"), 0)
        if title and safe_url(link):
            out.append({"source": source, "title": title, "url": safe_url(link), "excerpt": plain(desc),
                        "author": plain(g("dc:creator") or g("atom:author/atom:name") or g("author"), 0)[:80],
                        "image": safe_url(img), "t": ts(g("pubDate") or g("atom:published") or g("atom:updated"))})
    return out


# Steam's news API also passes on press articles (PC Gamer, Rock Paper Shotgun, ...). Only those from
# sources whose own terms allow showing their feeds are kept (see NEWS_GROUPS); the rest are left out.
PRESS_OK = {"pcgamesn"}


def press_ok(n: dict) -> bool:
    label = re.sub(r"[^a-z0-9]", "", (n.get("feedlabel") or "").lower())
    return label in PRESS_OK and not FOREIGN.search(n.get("title", ""))


STEAM_HOSTS = ("steamstatic.com", "steampowered.com", "steamusercontent.com", "steamcommunity.com", "akamaihd.net")


def steam_own(it: dict) -> bool:
    """Steam's news feed also carries press articles reposted by press groups (Game Rant, PC Gamer...):
    keep developer posts (news/app/...) and groups whose art Steam hosts, leave the press reposts out."""
    if "/news/app/" in it.get("url", ""):
        return True
    host = urlparse(it.get("image") or "").hostname or ""
    return bool(host) and host.endswith(STEAM_HOSTS)


def steam_news(appids: list[int], names: dict[int, str], patch_only: bool) -> list[dict]:
    def one(appid):
        params = {"appid": appid, "count": 10 if patch_only else 5, "maxlength": 0 if patch_only else 400}
        if patch_only:
            params["feeds"] = "steam_community_announcements"
        d = get_json(f"{backend.STEAM_API}/ISteamNews/GetNewsForApp/v2/", params) or {}
        out = []
        for n in (d.get("appnews") or {}).get("newsitems", []):
            is_patch = "patchnotes" in (n.get("tags") or []) or bool(re.search(r"\b(patch|hotfix|update|changelog|version)\b", n.get("title", ""), re.I))
            if patch_only and not is_patch:
                continue
            if not patch_only and "patchnotes" in (n.get("tags") or []):
                continue  # patch notes have their own mode
            official = n.get("feedname") == "steam_community_announcements"
            if not official and not press_ok(n):
                continue
            item = {"source": names.get(appid, "") if official else (n.get("feedlabel") or n.get("author") or "News"),
                    "game": names.get(appid, ""), "appid": appid, "official": official,
                    "title": plain(n.get("title", ""), 0), "url": safe_url(n.get("url", "")),
                    "excerpt": plain(n.get("contents", "")), "image": "", "t": int(n.get("date") or 0)}
            if patch_only:
                item["notes"] = notes_text(n.get("contents", ""))
            if item["title"] and item["url"]:
                out.append(item)
        return out
    with ThreadPoolExecutor(max_workers=6) as pool:
        return [x for chunk in pool.map(one, appids) for x in chunk]


def your_games(b: "backend.Backend", recent_days: int, top_played: int) -> tuple[list[int], dict[int, str]]:
    games = b.lib.get("games", [])
    names = {g["appid"]: g["name"] for g in games}
    cutoff = time.time() - recent_days * 86400
    recent = [g["appid"] for g in sorted(games, key=lambda g: -(g.get("last_played") or 0)) if (g.get("last_played") or 0) >= cutoff][:12]
    ids = list(dict.fromkeys(recent + list(b.user.get("tracked", []))))
    if top_played:
        ids += [g["appid"] for g in sorted(games, key=lambda g: -g["playtime_h"])[:top_played] if g["appid"] not in ids]
    return ids[:20], names


def news(b: "backend.Backend", groups: list[str], force: bool = False) -> dict:
    groups = [g for g in groups if g in NEWS_GROUPS] or list(NEWS_GROUPS)

    def build():
        items = []
        feeds = [(gname, name, url) for gname in groups for name, url in NEWS_GROUPS[gname][1]]
        with ThreadPoolExecutor(max_workers=6) as pool:
            for gname, chunk in pool.map(lambda f: (f[0], parse_feed(f[1], get_bytes(f[2]) or b"")), feeds):
                items += [{**x, "group": gname} for x in chunk[:12] if gname != "deck" or steam_own(x)]
        if "steam" in groups:
            ids, names = your_games(b, 30, 6)
            items += [{**x, "group": "steam"} for x in steam_news(ids, names, patch_only=False)]
        seen, per, out = set(), {}, []
        for it in sorted(items, key=lambda x: -x["t"]):
            k = it["title"].lower()
            if k in seen or per.get(it["group"], 0) >= 25:
                continue
            seen.add(k)
            per[it["group"]] = per.get(it["group"], 0) + 1
            out.append(it)
        if not out:
            raise RuntimeError("No news could be loaded.")
        return {"items": out, "groups": [[g, NEWS_GROUPS[g][0]] for g in groups]}
    return cached("news3:" + ",".join(sorted(groups)), "news", build, force)   # news3: Steam's feed without press reposts


def changelogs(b: "backend.Backend", force: bool = False) -> dict:
    def build():
        ids, names = your_games(b, 30, 0)
        items = sorted(steam_news(ids, names, patch_only=True), key=lambda x: -x["t"])
        return {"items": items[:40], "games": len(ids)}
    return cached("changelogs:" + ",".join(map(str, sorted(your_games(b, 30, 0)[0]))), "changelogs", build, force)


# --------------------------------------------------------------------------- #
# per game: news + tips & tricks (game page)
# --------------------------------------------------------------------------- #
COMMUNITY = "https://steamcommunity.com"


def _guides(appid: int, search: str = "") -> list[dict]:
    """Top-rated Steam Community guides for the game, achievement guides first (or guides matching `search`)."""
    out, seen = [], set()
    for tag in (("",) if search else ("Achievements", "")):
        # Steam tags guides by language; "English" keeps out the Spanish/Russian/... ones
        params = {"browsefilter": "toprated", "l": "english", "requiredtags[]": ["English", tag] if tag else ["English"]}
        if search:
            params["searchText"] = search
        body = get_bytes(f"{COMMUNITY}/app/{appid}/guides/", params)
        h = (body or b"").decode("utf-8", "replace")
        for m in re.finditer(r'href="(https://steamcommunity\.com/sharedfiles/filedetails/\?id=(\d+))[^"]*"([\s\S]{0,2500}?)workshopItemTitle[^>]*>([^<]+)<', h):
            gid, title = m.group(2), html.unescape(m.group(4)).strip()
            if gid in seen or FOREIGN.search(title):
                continue
            stars = re.search(r"/(\d)-star", m.group(3))
            seen.add(gid)
            out.append({"title": title, "url": m.group(1), "stars": int(stars.group(1)) if stars else None,
                        "achievement": bool(tag)})
        if len(out) >= 8:
            break
    return out[:12]


def _discussions(appid: int, q: str = "achievement") -> list[dict]:
    """Recent achievement-related threads from the game's Steam forum (or threads matching `q`)."""
    body = get_bytes(f"{COMMUNITY}/app/{appid}/discussions/search/", {"q": q, "gidforum": 0, "l": "english"})
    h = (body or b"").decode("utf-8", "replace")
    out = []
    for block in re.split(r'(?=class="forum_topic_overlay")', h)[1:]:
        u = re.search(r'class="forum_topic_overlay" href="([^"]+)"', block)
        n = re.search(r'<div class="forum_topic_name[^"]*">\s*([\s\S]*?)\s*</div>', block)
        if not (u and n):
            continue
        name = plain(n.group(1), 0)
        if not name or FOREIGN.search(name):
            continue
        r = re.search(r'forum_topic_reply_count">[\s\S]*?</?img[^>]*>\s*(\d[\d,]*)', block)
        t = re.search(r'data-timestamp="(\d+)"', block)
        out.append({"title": name, "url": safe_url(u.group(1)), "replies": int(r.group(1).replace(",", "")) if r else 0,
                    "t": int(t.group(1)) if t else 0})
    return out[:10]


def ach_search(appid: int, name: str, force: bool = False) -> dict:
    """Steam guides and forum threads that mention one achievement (cached 6 hours)."""
    def build():
        with ThreadPoolExecutor(max_workers=2) as pool:
            g, d = pool.submit(_guides, appid, name), pool.submit(_discussions, appid, f'"{name}"')
            return {"guides": g.result()[:6], "threads": d.result()[:6]}
    return cached(f"achsearch:{appid}:{name.lower()}", "game", build, force)


YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def _yt_text(o) -> str:
    if not isinstance(o, dict):
        return ""
    return o.get("simpleText") or "".join(r.get("text", "") for r in o.get("runs", []) if isinstance(r, dict))


YT_API = "https://www.googleapis.com/youtube/v3"


def _yt_duration(iso: str) -> str:
    m = re.match(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso or "")
    if not m:
        return ""
    d, h, mi, se = (int(x or 0) for x in m.groups())
    h += d * 24
    return f"{h}:{mi:02d}:{se:02d}" if h else f"{mi}:{se:02d}"


def _yt_count(n) -> str:
    n = int(n or 0)
    return f"{n / 1e6:.1f}M views" if n >= 1e6 else f"{n / 1e3:.0f}K views" if n >= 1e3 else f"{n} views"


def _yt_age(iso: str) -> str:
    try:
        days = (time.time() - datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()) / 86400
    except (ValueError, AttributeError):
        return ""
    for n, unit in ((365, "year"), (30, "month"), (7, "week"), (1, "day")):
        if days >= n:
            k = int(days // n)
            return f"{k} {unit}{'s' if k > 1 else ''} ago"
    return "today"


def youtube_search(query: str, key: str, limit: int = 12) -> list[dict]:
    """Videos through the YouTube Data API with the user's own key (YouTube's terms don't allow
    reading its search pages). Results are shown as YouTube returns them (its terms don't allow
    changing search results); `videoEmbeddable` only asks for videos the embedded player can play.
    Uses about 101 of the key's 10,000 daily quota units per search."""
    try:
        r = backend.session.get(f"{YT_API}/search", params={"part": "snippet", "type": "video", "q": query, "maxResults": limit,
                                                              "videoEmbeddable": "true", "relevanceLanguage": "en", "key": key}, timeout=15)
        if r.status_code in (400, 403):
            reason = ((r.json().get("error") or {}).get("errors") or [{}])[0].get("reason", "")
            raise RuntimeError("YouTube's daily limit for your key is used up; try again tomorrow." if "quota" in reason.lower()
                               else "YouTube didn't accept the API key. Check it in Settings › Refresh & art.")
        r.raise_for_status()
        ids = [i["id"]["videoId"] for i in r.json().get("items", []) if YT_ID.match(str((i.get("id") or {}).get("videoId", "")))]
        if not ids:
            return []
        v = backend.session.get(f"{YT_API}/videos", params={"part": "snippet,contentDetails,statistics,status", "id": ",".join(ids), "key": key}, timeout=15)
        v.raise_for_status()
    except RuntimeError:
        raise
    except Exception:  # noqa: BLE001
        raise RuntimeError("Couldn't reach YouTube right now.")
    by = {x["id"]: x for x in v.json().get("items", [])}
    out = []
    for vid in ids:
        x = by.get(vid)
        if not x:
            continue
        sn, cd = x.get("snippet") or {}, x.get("contentDetails") or {}
        length = _yt_duration(cd.get("duration", ""))
        if not length or length == "0:00":   # live streams and premieres: shown, labelled
            length = "Live" if sn.get("liveBroadcastContent") in ("live", "upcoming") else ""
        out.append({"id": vid, "title": str(sn.get("title", ""))[:200], "channel": str(sn.get("channelTitle", ""))[:80], "length": length,
                    "views": _yt_count((x.get("statistics") or {}).get("viewCount")), "age": _yt_age(sn.get("publishedAt", "")),
                    "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg"})
    return out


def videos(name: str, ach: str = "", force: bool = False, key: str = "") -> dict:
    """YouTube guide videos for a game or one of its achievements (cached 6 hours). Without the user's
    own YouTube API key there's only a link that opens YouTube's search in the browser."""
    q = f'{name} "{ach}" achievement' if ach else f"{name} 100% achievement guide"
    url = "https://www.youtube.com/results?search_query=" + quote(q)
    if not key:
        return {"query": q, "items": [], "need_key": True, "url": url}
    res = cached(f"yt2:{q.lower()}", "game", lambda: {"query": q, "items": youtube_search(q, key)}, force)
    return {**res, "url": url}


def game_extras(appid: int, name: str, force: bool = False) -> dict:
    """News (developer posts, patch notes, and press from allowed sources) plus tips: guides and forum threads."""
    def build():
        d = get_json(f"{backend.STEAM_API}/ISteamNews/GetNewsForApp/v2/", {"appid": appid, "count": 12, "maxlength": 400}) or {}
        news = []
        for n in (d.get("appnews") or {}).get("newsitems", []):
            official = n.get("feedname") == "steam_community_announcements"
            if not official and not press_ok(n):
                continue
            item = {"source": "Developer" if official else (n.get("feedlabel") or n.get("author") or "News"),
                    "patch": "patchnotes" in (n.get("tags") or []), "title": plain(n.get("title", ""), 0),
                    "url": safe_url(n.get("url", "")), "excerpt": plain(n.get("contents", "")), "t": int(n.get("date") or 0)}
            if item["title"] and item["url"]:
                news.append(item)
        with ThreadPoolExecutor(max_workers=2) as pool:
            g, dsc = pool.submit(_guides, appid), pool.submit(_discussions, appid)
            guides, threads = g.result(), dsc.result()
        return {"news": news, "guides": guides, "threads": threads}
    return cached(f"game2:{appid}", "game", build, force)   # game2: after press sources changed
