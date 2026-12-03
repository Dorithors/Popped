"""Store: browse the Steam store inside Popped, with achievement-hunter extras.

Nothing here buys, signs in or touches an account. Every purchase / wishlist / account
action in the UI hands off to the Steam app (steam://store/<appid>) or the browser.

Public sources, no key:
  * Steam store: api/featured, api/featuredcategories, api/storesearch, api/appdetails,
    search/results (charts), IStoreBrowseService/GetItems (reviews, tags, Deck, art),
    ISteamUserStats/GetGlobalAchievementPercentagesForApp (rarest achievement).
  * Steam Hunters (steamhunters.com/api/apps?appIds=...): how many hunters start and perfect
    a game, median time to 100%, points. Shown with a link back ("Data: Steam Hunters").
  * HowLongToBeat via backend.hltb_lookup (cached in the HLTB cache).
"""
from __future__ import annotations

import html
import re
import time
from html.parser import HTMLParser

import backend
import feeds

TTL = {"front": 3600, "hunt": 12 * 3600, "app": 6 * 3600, "search": 600}
SH_API = "https://steamhunters.com/api/apps"


def _cached(key, kind, build, force=False):
    feeds.TTL.setdefault(f"store_{kind}", TTL[kind])
    return feeds.cached(key, f"store_{kind}", build, force)


def _flags(b: "backend.Backend") -> tuple[set, set]:
    owned = {g["appid"] for g in b.lib.get("owned", [])} | set(b._games_by_id)
    wish = {w["appid"] for w in b.wishlist.get("items", [])}
    return owned, wish


def _mark(items: list[dict], b) -> list[dict]:
    owned, wish = _flags(b)
    for x in items:
        x["owned"], x["wished"] = x["appid"] in owned, x["appid"] in wish
    return items


def _enrich(appids: list[int], cc: str) -> dict[int, dict]:
    """Reviews, tags, Deck, price, art, has-achievements for many apps (one cached call per list)."""
    return feeds._details(list(dict.fromkeys(appids)), cc) if appids else {}


def _item(appid: int, name: str, det: dict) -> dict:
    d = det.get(appid) or {}
    return {"appid": appid, "name": name, **d}


# --------------------------------------------------------------------------- #
# front page
# --------------------------------------------------------------------------- #
def front(b, cc: str, force=False) -> dict:
    def build():
        fc = feeds.get_json(f"{backend.STORE}/api/featuredcategories", {"cc": cc, "l": "english"}) or {}
        ft = feeds.get_json(f"{backend.STORE}/api/featured", {"cc": cc, "l": "english"}) or {}
        pick = lambda key: [(int(x["id"]), x.get("name", "")) for x in (fc.get(key) or {}).get("items", []) if x.get("id")]
        featured = [(int(x["id"]), x.get("name", "")) for x in (ft.get("featured_win") or []) if x.get("id")]
        # Steam's public "featured" list is generic (the curated one needs a signed-in client), so the
        # carousel leads with current top sellers and fills up with featured games
        top = [(x["appid"], x["name"]) for x in feeds._search("topsellers", cc)][:30]   # games-only chart
        carousel = list(dict.fromkeys(top[:6] + featured))[:10]
        lists = {"featured": carousel, "specials": pick("specials")[:24], "top": top[:24],
                 "new": pick("new_releases")[:24]}
        ids = [a for lst in lists.values() for a, _ in lst]
        if not ids:
            raise RuntimeError("Couldn't reach the Steam store.")
        det = _enrich(ids, cc)
        out = {}
        for k, lst in lists.items():
            seen, rows = set(), []
            for a, n in lst:
                d = det.get(a) or {}
                # games only: skip bundles without data, hardware (Steam Machine), DLC, soundtracks
                if a not in seen and d.get("name") and d.get("type", 0) == 0 and (d.get("assets") or {}).get("header"):
                    seen.add(a)
                    rows.append(_item(a, n, det))
            out[k] = rows
        return out
    r = _cached(f"store:front:{cc}", "front", build, force)
    for k in ("featured", "specials", "top", "new"):
        _mark(r.get(k) or [], b)
    return r


# --------------------------------------------------------------------------- #
# popular with achievement hunters (Steam charts ranked by Steam Hunters stats)
# --------------------------------------------------------------------------- #
def _steamhunters(appids: list[int]) -> dict[int, dict]:
    out = {}
    for i in range(0, len(appids), 40):
        params = [("appIds", a) for a in appids[i:i + 40]]
        try:
            r = backend.session.get(SH_API, params=params, headers=feeds.UA, timeout=20)
            data = r.json() if r.status_code == 200 else []
        except Exception:  # noqa: BLE001
            data = []
        for x in data if isinstance(data, list) else []:
            started = x.get("playersStartedCount") or 0
            perfected = x.get("playersPerfectedCount") or 0
            if not x.get("appId") or not x.get("achievementCount"):
                continue
            out[int(x["appId"])] = {
                "hunters": started, "perfected": perfected,
                "perfect_rate": round(100 * perfected / started, 1) if started else None,
                "median_h": round(x["medianCompletionTime"] / 60, 1) if x.get("medianCompletionTime") else None,
                "points": x.get("points"), "ach_count": x.get("achievementCount"),
                "unobtainable": x.get("unobtainableAchievementCount") or 0,
            }
        time.sleep(0.3)
    return out


def hunt(b, cc: str, force=False) -> dict:
    def build():
        names = {}
        for filt in ("topsellers", "popularnew", "specials"):
            for x in feeds._search(filt, cc, "", 2 if filt == "topsellers" else 1):
                names.setdefault(x["appid"], x["name"])
        pool = list(names)
        sh = _steamhunters(pool)
        if not sh:
            raise RuntimeError("Couldn't reach Steam Hunters.")
        # skip games with unobtainable achievements, and token sets (CS2 has 1) that skew "easiest"
        rows = [{"appid": a, **v} for a, v in sh.items() if not v["unobtainable"] and (v["ach_count"] or 0) >= 5]
        most = sorted(rows, key=lambda x: -x["hunters"])[:20]
        easy = sorted((x for x in rows if x["hunters"] >= 300 and x["perfect_rate"] is not None),
                      key=lambda x: -x["perfect_rate"])[:20]
        fast = sorted((x for x in rows if x["median_h"] and x["perfected"] >= 50), key=lambda x: x["median_h"])[:20]
        ids = list(dict.fromkeys(x["appid"] for x in most + easy + fast))
        det = _enrich(ids, cc)
        fill = lambda lst: [{**x, **(det.get(x["appid"]) or {}), "name": (det.get(x["appid"]) or {}).get("name") or x.get("name", "")}
                            for x in lst if x["appid"] in det]
        out = {"most": fill(most), "easy": fill(easy), "fast": fill(fast)}
        for lst in out.values():
            for x in lst:
                x["name"] = x.get("name") or names.get(x["appid"], f"App {x['appid']}")
        return out
    r = _cached(f"store:hunt:{cc}", "hunt", build, force)
    for k in ("most", "easy", "fast"):
        _mark(r.get(k) or [], b)
    return r


# --------------------------------------------------------------------------- #
# search
# --------------------------------------------------------------------------- #
def search(b, q: str, cc: str) -> dict:
    q = (q or "").strip()[:80]
    if len(q) < 2:
        return {"items": []}

    def build():
        d = feeds.get_json(f"{backend.STORE}/api/storesearch/", {"term": q, "cc": cc, "l": "english"}) or {}
        items = []
        for x in d.get("items", []):
            if x.get("type") != "app" or not x.get("id"):
                continue
            pr = x.get("price") or {}
            fmt = lambda c: f"{c / 100:.2f}".replace(".", ",") + " " + (pr.get("currency") or "") if c is not None else ""
            items.append({"appid": int(x["id"]), "name": x.get("name", ""), "tiny": feeds.safe_url(x.get("tiny_image", "")),
                          "price": fmt(pr.get("final")) if pr else "Free", "discount": round(100 - pr["final"] * 100 / pr["initial"]) if pr.get("initial") else 0})
        return {"items": items}
    r = _cached(f"store:search:{cc}:{q.lower()}", "search", build)
    _mark(r.get("items") or [], b)
    return r


# --------------------------------------------------------------------------- #
# one game's store page
# --------------------------------------------------------------------------- #
class _Clean(HTMLParser):
    """Allowlist HTML from Steam's descriptions: basic text tags, lists, headings and https images."""
    OK = {"p", "br", "ul", "ol", "li", "b", "strong", "i", "em", "u", "h1", "h2", "h3", "h4", "img", "span", "div"}
    VOID = {"br", "img"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "iframe", "video", "object"):
            self.skip += 1
            return
        if self.skip or tag not in self.OK:
            return
        if tag == "img":
            src = dict(attrs).get("src", "")
            if re.match(r"^https://[a-z0-9.-]*steamstatic\.com/", src or ""):
                self.out.append(f'<img src="{html.escape(src)}" loading="lazy" alt="">')
            return
        if tag in ("span", "div"):
            tag = "p" if tag == "div" else "span"
        self.out.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "iframe", "video", "object"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in self.OK or tag in self.VOID:
            return
        self.out.append(f"</{'p' if tag == 'div' else tag}>")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data))


def clean_html(s: str, limit: int = 60000) -> str:
    c = _Clean()
    try:
        c.feed((s or "")[:limit])
        c.close()
    except Exception:  # noqa: BLE001
        return html.escape(feeds.plain(s or "", 2000))
    return "".join(c.out)


def app(b, appid: int, cc: str, force=False) -> dict:
    appid = int(appid)

    def build():
        d = (feeds.get_json(f"{backend.STORE}/api/appdetails", {"appids": appid, "cc": cc, "l": "english"}) or {}).get(str(appid)) or {}
        if not d.get("success"):
            raise RuntimeError("This game isn't available in the Steam store.")
        x = d.get("data") or {}
        det = _enrich([appid], cc).get(appid) or {}
        gl = feeds.get_json(f"{backend.STEAM_API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}) or {}
        pcts = sorted(float(a["percent"]) for a in ((gl.get("achievementpercentages") or {}).get("achievements") or []))
        sh = _steamhunters([appid]).get(appid)
        ach = x.get("achievements") or {}
        po = x.get("price_overview") or {}
        # trailers are segmented DASH (separate video + audio); the UI streams them with its own
        # small Media Source player (ui/core/core.js P.playDash). Steam's video CDN allows CORS.
        movies = [{"name": m.get("name", ""), "thumb": feeds.safe_url(m.get("thumbnail", "")), "dash": feeds.safe_url(m.get("dash_h264", ""))}
                  for m in (x.get("movies") or [])[:6]]
        return {
            "appid": appid, "name": x.get("name", ""), "short": feeds.plain(x.get("short_description", ""), 0),
            "about": clean_html(x.get("detailed_description") or x.get("about_the_game") or ""),
            "req_min": clean_html((x.get("pc_requirements") or {}).get("minimum", "") if isinstance(x.get("pc_requirements"), dict) else ""),
            "req_rec": clean_html((x.get("pc_requirements") or {}).get("recommended", "") if isinstance(x.get("pc_requirements"), dict) else ""),
            "header": feeds.safe_url(x.get("header_image", "")), "background": feeds.safe_url(x.get("background_raw") or x.get("background") or ""),
            "screenshots": [{"thumb": feeds.safe_url(s.get("path_thumbnail", "")), "full": feeds.safe_url(s.get("path_full", ""))} for s in (x.get("screenshots") or [])[:14]],
            "movies": movies,
            "developers": x.get("developers") or [], "publishers": x.get("publishers") or [],
            "release": (x.get("release_date") or {}).get("date", ""), "coming_soon": (x.get("release_date") or {}).get("coming_soon", False),
            "genres": [g.get("description") for g in x.get("genres") or [] if g.get("description")],
            "is_free": x.get("is_free", False),
            "price": po.get("final_formatted") or ("Free to play" if x.get("is_free") else ""), "price_orig": po.get("initial_formatted") if po.get("discount_percent") else "",
            "discount": po.get("discount_percent") or 0, "metacritic": (x.get("metacritic") or {}).get("score"),
            "metacritic_url": feeds.safe_url((x.get("metacritic") or {}).get("url", "")),
            "controller": x.get("controller_support") or "", "dlc_count": len(x.get("dlc") or []),
            "ach_total": ach.get("total") or 0,
            "ach_highlight": [{"name": h.get("name", ""), "icon": feeds.safe_url(h.get("path", ""))} for h in (ach.get("highlighted") or [])[:12]],
            "rarest_pct": round(pcts[0], 1) if pcts else None, "median_pct": round(pcts[len(pcts) // 2], 1) if pcts else None,
            "hunters": sh,
            "reviews": det.get("reviews"), "tags": det.get("tags") or [], "deck": det.get("deck", "unknown"),
            "assets": det.get("assets") or {},
        }
    r = _cached(f"store:app3:{cc}:{appid}", "app", build, force)
    if r.get("appid"):
        r["diff"] = b.difficulty(r.get("rarest_pct"), False) if r.get("ach_total") else "unknown"
        owned, wish = _flags(b)
        r["owned"], r["wished"] = appid in owned, appid in wish
        r["in_popped"] = appid in b._games_by_id
        r.update(b.local_state(appid))
        h = b.hltb.get(str(appid))
        if h and h.get("found"):
            r["hltb"] = {"main": h.get("main"), "extra": h.get("extra"), "c100": h.get("completionist"), "id": h.get("id")}
    return r


def _sh_app(appid: int) -> dict:
    d = feeds.get_json(f"{SH_API}/{appid}")
    return d if isinstance(d, dict) else {}


def _sh_achs(appid: int) -> dict[str, dict]:
    """apiName -> Steam Hunters entry (name, description, obtainability: 0 = obtainable)."""
    d = feeds.get_json(f"{SH_API}/{appid}/achievements")
    return {a.get("apiName"): a for a in d if isinstance(a, dict)} if isinstance(d, list) else {}


def _rarest(appid: int) -> float | None:
    gl = feeds.get_json(f"{backend.STEAM_API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}) or {}
    p = [float(a["percent"]) for a in ((gl.get("achievementpercentages") or {}).get("achievements") or [])]
    return round(min(p), 1) if p else None


def app_extras(b, appid: int, cc: str, force=False) -> dict:
    """The parts of a store page that need extra lookups: every achievement (easiest first), editions,
    DLC (and whether the 100% needs DLC), and similar games with their difficulty. Cached like the page."""
    appid = int(appid)
    key = b.settings.get("key", "")

    def build():
        from concurrent.futures import ThreadPoolExecutor
        d = (feeds.get_json(f"{backend.STORE}/api/appdetails", {"appids": appid, "cc": cc, "l": "english"}) or {}).get(str(appid)) or {}
        x = d.get("data") or {}
        with ThreadPoolExecutor(max_workers=5) as pool:
            f_schema = pool.submit(lambda: feeds.get_json(f"{backend.STEAM_API}/ISteamUserStats/GetSchemaForGame/v2/",
                                                          {"key": key, "appid": appid, "l": "english"}) if key else None)
            f_gl = pool.submit(lambda: feeds.get_json(f"{backend.STEAM_API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}))
            f_sh, f_sha = pool.submit(_sh_app, appid), pool.submit(_sh_achs, appid)
            f_like = pool.submit(feeds.get_bytes, f"{backend.STORE}/recommended/morelike/app/{appid}/", {"l": "english", "cc": cc})
            schema, gl, sh, sh_achs, like = f_schema.result(), f_gl.result(), f_sh.result(), f_sha.result(), f_like.result()
        pcts = {a["name"]: round(float(a["percent"]), 1) for a in (((gl or {}).get("achievementpercentages") or {}).get("achievements") or [])}
        meta = ((((schema or {}).get("game") or {}).get("availableGameStats") or {}).get("achievements")) or []
        achs = [{"api": m["name"], "name": m.get("displayName") or m["name"], "desc": m.get("description", ""),
                 "icon": feeds.safe_url(m.get("icon", "")), "hidden": bool(m.get("hidden")), "pct": pcts.get(m["name"]),
                 "unobtainable": bool((sh_achs.get(m["name"]) or {}).get("obtainability"))} for m in meta]
        if not achs and pcts:   # no (working) key: names and descriptions from Steam Hunters, no icons
            achs = [{"api": k, "name": (sh_achs.get(k) or {}).get("name") or k, "desc": (sh_achs.get(k) or {}).get("description", ""),
                     "icon": "", "hidden": False, "pct": v, "unobtainable": bool((sh_achs.get(k) or {}).get("obtainability"))} for k, v in pcts.items()]
        achs.sort(key=lambda a: -(a["pct"] if a["pct"] is not None else -1))
        # editions: the purchase options Steam lists on the page ("Hades - 24,50€")
        editions = []
        for pg in x.get("package_groups") or []:
            for sub in pg.get("subs") or []:
                txt = re.sub(r"<[^>]+>", "", sub.get("option_text") or "")
                name, _, price = txt.rpartition(" - ")
                editions.append({"name": html.unescape(name or txt).strip(), "price": html.unescape(price).strip() if name else "",
                                 "savings": sub.get("percent_savings_text", "").strip(), "packageid": sub.get("packageid")})
        dlc_ids = [int(i) for i in (x.get("dlc") or [])][:40]
        det = feeds._details(dlc_ids, cc) if dlc_ids else {}
        dlc = [{"appid": i, "name": det[i]["name"], "price": det[i]["price"], "price_orig": det[i]["price_orig"], "discount": det[i]["discount"],
                "reviews": det[i]["reviews"], "assets": det[i]["assets"], "release_ts": det[i]["release_ts"]} for i in dlc_ids if i in det]
        # does the 100% need DLC? Steam Hunters counts players who finished the base game separately
        base, full = sh.get("playersBaseGameCompletedCount"), sh.get("playersCompletedCount")
        dlc_note = ("paid" if sh.get("hasPaidDlc") else "free") if (base is not None and full is not None and base != full) else ("none" if sh else "unknown")
        # similar games (Steam's "More like this"), with difficulty from each game's rarest achievement
        ids = []
        for m in re.finditer(rb'data-ds-appid="(\d+)"', like or b""):
            i = int(m.group(1))
            if i != appid and i not in ids:
                ids.append(i)
        ids = ids[:12]
        sdet = feeds._details(ids, cc) if ids else {}
        ids = [i for i in ids if i in sdet and sdet[i].get("type", 0) == 0]
        with ThreadPoolExecutor(max_workers=6) as pool:
            rare = dict(zip(ids, pool.map(_rarest, ids)))
        shs = _steamhunters(ids) if ids else {}
        similar = [{**_item(i, sdet[i]["name"], sdet[i]), "rarest_pct": rare.get(i), "hunters": shs.get(i)} for i in ids]
        return {"achievements": achs, "editions": editions, "dlc": dlc, "dlc_note": dlc_note,
                "sh_base_completed": base, "sh_completed": full, "similar": similar}
    r = _cached(f"store:extras:{cc}:{appid}", "app", build, force)
    for g in r.get("similar") or []:
        g["diff"] = b.difficulty(g.get("rarest_pct"), False) if g.get("rarest_pct") is not None else "unknown"
    _mark(r.get("similar") or [], b)
    _mark(r.get("dlc") or [], b)
    return r


def app_hltb(b, appid: int, name: str) -> dict:
    """HowLongToBeat times for a store game (slow the first time; cached in the HLTB cache)."""
    appid = int(appid)
    h = b.hltb.get(str(appid))
    if not h or "error" in h or (not h.get("found") and time.time() - h.get("at", 0) > 7 * 86400):
        h = b.hltb[str(appid)] = backend.hltb_lookup(appid, name)
        backend.save_json(backend.F_HLTB, b.hltb)
    return {"main": h.get("main"), "extra": h.get("extra"), "c100": h.get("completionist"), "id": h.get("id")} if h.get("found") else {}


# --------------------------------------------------------------------------- #
# browse: a developer's / publisher's games, or games with a tag
# --------------------------------------------------------------------------- #
BROWSE_KINDS = {"dev": "developer", "pub": "publisher", "tag": "tags"}


def browse(b, kind: str, value: str, cc: str, force=False) -> dict:
    if kind not in BROWSE_KINDS or not (value or "").strip():
        return {"items": [], "error": "Unknown list."}
    value = value.strip()[:100]

    def build():
        v = value
        if kind == "tag":
            ids = {n.lower(): i for i, n in feeds.tag_names().items()}
            if value.lower() not in ids:
                raise RuntimeError(f"Steam has no tag called \"{value}\".")
            v = ids[value.lower()]
        params = {BROWSE_KINDS[kind]: v, "category1": 998, "count": 50, "infinite": 1, "cc": cc, "l": "english", "os": "win"}
        if kind == "tag":
            params["filter"] = "topsellers"   # most popular games with the tag first
        d = feeds.get_json(f"{backend.STORE}/search/results/", params) or {}
        h = d.get("results_html", "")
        ids = [int(x) for x in re.findall(r'data-ds-appid="(\d+)"', h)]
        names = {int(a): html.unescape(n).strip() for a, n in re.findall(r'data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]+)', h)}
        det = _enrich(ids, cc)
        items = [_item(a, names.get(a, ""), det) for a in dict.fromkeys(ids)
                 if (det.get(a) or {}).get("name") and (det.get(a) or {}).get("type", 0) == 0]
        return {"items": items, "total": d.get("total_count") or len(items)}
    r = _cached(f"store:browse:{cc}:{kind}:{value.lower()}", "front", build, force)
    _mark(r.get("items") or [], b)
    return {"items": [], **r, "kind": kind, "value": value}


# --------------------------------------------------------------------------- #
# top reviews (public Steam Community reviews page; Steam's JSON review feed now redirects)
# --------------------------------------------------------------------------- #
def reviews(appid: int, force=False) -> dict:
    appid = int(appid)

    def build():
        body = feeds.get_bytes(f"https://steamcommunity.com/app/{appid}/reviews/", {"browsefilter": "toprated", "filterLanguage": "english", "p": 1})
        h = (body or b"").decode("utf-8", "replace")
        out = []
        for c in re.split(r'class="apphub_Card ', h)[1:]:
            title = re.search(r'class="title">([^<]+)', c)
            text = re.search(r'class="apphub_CardTextContent">([\s\S]*?)</div>\s*</div>', c) or re.search(r'class="apphub_CardTextContent">([\s\S]*?)</div>', c)
            if not (title and text):
                continue
            raw = re.sub(r'<div class="date_posted">[\s\S]*?</div>', " ", text.group(1))
            raw = re.sub(r"<br\s*/?>", "\n", raw)
            txt = html.unescape(re.sub(r"<[^>]+>", " ", raw))
            txt = "\n".join(" ".join(line.split()) for line in txt.splitlines()).strip()
            txt = re.sub(r"\n{3,}", "\n\n", txt)
            hours = re.search(r'class="hours">([^<]+)', c)
            name = re.search(r'apphub_CardContentAuthorName[^>]*>\s*<a[^>]*>([^<]+)', c)
            date = re.search(r'class="date_posted">\s*([^<]+)', c)
            helpful = re.search(r'class="found_helpful">\s*([\d,]+) (?:people|person)', c)
            link = re.search(r'data-modal-content-url="(https://steamcommunity\.com/[^"]+)"', c)
            out.append({"up": title.group(1).strip().lower() == "recommended", "hours": (hours.group(1).strip() if hours else ""),
                        "author": html.unescape(name.group(1).strip()) if name else "", "date": (date.group(1).replace("Posted:", "").strip() if date else ""),
                        "helpful": int(helpful.group(1).replace(",", "")) if helpful else 0,
                        "text": txt[:1500] + ("…" if len(txt) > 1500 else ""), "url": feeds.safe_url(link.group(1)) if link else ""})
        return {"items": out[:10]}
    return _cached(f"store:reviews:{appid}", "app", build, force)
