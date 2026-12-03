"""Your profile: Steam level and badges, the full achievement history, and a Year in review.

Level/XP and badge numbers come from the Steam Web API (your key). Badge names and pictures come
from your public Steam Community badges page (the API doesn't include them). Everything else is
computed from the library Popped already has.
"""
from __future__ import annotations

import html
import re
import time
from collections import Counter, defaultdict
from datetime import datetime

import backend
import feeds

COMMUNITY = "https://steamcommunity.com"


def _player(b) -> dict:
    """Fresh-ish summary of you (name, avatar, member since, country), cached for an hour."""
    sid = (b.lib.get("player") or {}).get("steamid")
    key = b.settings.get("key")
    if not sid or not key:
        return {}

    def build():
        ps = backend.steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": sid})
        p = (((ps or {}).get("response") or {}).get("players") or [{}])[0]
        bd = backend.steam_get("IPlayerService/GetBadges/v1/", {"key": key, "steamid": sid})
        r = (bd or {}).get("response") or {}
        return {"name": p.get("personaname", ""), "avatar": p.get("avatarfull", ""), "url": p.get("profileurl", ""),
                "created": p.get("timecreated"), "country": p.get("loccountrycode", ""),
                "level": r.get("player_level"), "xp": r.get("player_xp"),
                "xp_level_start": r.get("player_xp_needed_current_level"), "xp_to_next": r.get("player_xp_needed_to_level_up"),
                "badges_api": r.get("badges") or []}
    return feeds.cached(f"me:{sid}", "game", build)


def steamhunters_user(sid: str) -> dict:
    """Public Steam Hunters numbers for a Steam profile (read-only; cached 6 hours)."""
    def build():
        d = feeds.get_json(f"https://steamhunters.com/api/steam-users/{sid}")
        if not isinstance(d, dict) or not d.get("steamId"):
            return {"found": False}
        return {"found": True, "updated": bool(d.get("isProfileUpdated")), "points": d.get("points"), "perfect": d.get("perfectGameCount"),
                "completed": d.get("completedGameCount"), "started": d.get("startedGameCount"), "agc": d.get("agc"),
                "achievements": d.get("achievementUnlockCount"), "legendary": d.get("legendaryAchievementUnlockCount"),
                "url": f"https://steamhunters.com/profiles/{sid}"}
    return feeds.cached(f"shuser:{sid}", "game", build)


def _unlocks(b) -> list[dict]:
    """Every unlocked achievement with a time, newest first."""
    out = []
    for g in b.lib.get("games", []):
        for a in g["achievements"]:
            if a["achieved"] and a["t"]:
                out.append({"t": a["t"], "appid": g["appid"], "game": g["name"], "api": a["api"], "name": a["name"],
                            "desc": a["desc"], "icon": a["icon"], "pct": a["pct"], "hidden": a["hidden"]})
    out.sort(key=lambda u: -u["t"])
    return out


def overview(b) -> dict:
    """Profile header and showcase numbers."""
    me = _player(b)
    sums = [s for s in b.all_summaries() if b.visible(s)]
    owned = b.lib.get("owned", [])
    unlocks = _unlocks(b)
    perfect = sorted((s for s in sums if s["done"]), key=lambda s: -s["completed_at"])
    started = [s for s in sums if s["unlocked"]]
    years = Counter(datetime.fromtimestamp(u["t"]).year for u in unlocks)
    rare = sorted((u for u in unlocks if u["pct"] is not None), key=lambda u: u["pct"])[:10]
    created = me.get("created")
    return {
        "name": me.get("name") or (b.lib.get("player") or {}).get("name"), "avatar": me.get("avatar") or (b.lib.get("player") or {}).get("avatar"),
        "url": me.get("url") or (b.lib.get("player") or {}).get("url"), "country": me.get("country", ""),
        "created": created, "years": int((time.time() - created) // (365.25 * 86400)) if created else None,
        "level": me.get("level"), "xp": me.get("xp"), "xp_level_start": me.get("xp_level_start"), "xp_to_next": me.get("xp_to_next"),
        "badges": len(me.get("badges_api") or []),
        "games_owned": len(owned), "games_played": sum(1 for o in owned if o["playtime_h"] > 0),
        "games_ach": len(sums), "hours": round(sum(o["playtime_h"] for o in owned)),
        "unlocked": sum(s["unlocked"] for s in sums), "total": sum(s["total_ach"] for s in sums),
        "perfect": len(perfect), "started": len(started),
        "avg": round(sum(s["pct"] for s in started) / len(started), 1) if started else 0,
        "first_unlock": unlocks[-1] if unlocks else None, "latest": unlocks[:8], "rarest": rare,
        "perfect_recent": [{"appid": s["appid"], "name": s["name"], "t": s["completed_at"], "total": s["total_ach"]} for s in perfect[:10]],
        "by_year": sorted(years.items()), "most_played": [{"appid": o["appid"], "name": o["name"], "hours": o["playtime_h"]}
                                                           for o in sorted(owned, key=lambda o: -o["playtime_h"])[:6]],
        "error": me.get("error", ""),
        "showcases": b.user.get("showcases") or DEFAULT_SHOWCASES, "showcase_names": SHOWCASES,
        "favorite_game": b.user.get("favorite_game"),
        "steamid": (b.lib.get("player") or {}).get("steamid"),
        "steamhunters": steamhunters_user((b.lib.get("player") or {}).get("steamid")) if (b.lib.get("player") or {}).get("steamid") else None,
    }


class _Badges:
    """Badge names and images from the public badges page, matched to the API numbers."""
    ROW = re.compile(r'class="badge_row is_link">([\s\S]*?)(?=class="badge_row is_link"|<div class="profile_paging|$)')

    @staticmethod
    def parse(src: str) -> list[dict]:
        out = []
        for m in _Badges.ROW.finditer(src):
            row = m.group(1)
            link = re.search(r'class="badge_row_overlay" href="([^"]+)"', row)
            title = re.search(r'class="badge_info_title">([^<]*)<', row) or re.search(r'class="badge_title">\s*([^<&]+)', row)
            img = re.search(r'data-delayed-image="([^"]+)"', row) or re.search(r'class="badge_info_image">\s*<img src="([^"]+)"', row)
            info = re.search(r'class="badge_info_title">[^<]*</div>\s*<div>([\s\S]*?)</div>', row)
            unl = re.search(r'class="badge_info_unlocked">\s*([^<]+?)\s*<', row)
            href = link.group(1) if link else ""
            gm = re.search(r"/gamecards/(\d+)(/\?border=1)?", href)
            bm = re.search(r"/badges/(\d+)", href)
            out.append({"name": html.unescape((title.group(1) if title else "").strip()),
                        "image": feeds.safe_url(img.group(1)) if img else "",
                        "info": re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", info.group(1) if info else ""))).strip(),
                        "unlocked": html.unescape(unl.group(1)).strip() if unl else "",
                        "appid": int(gm.group(1)) if gm else None, "foil": bool(gm and gm.group(2)),
                        "badgeid": int(bm.group(1)) if bm else None, "url": feeds.safe_url(href)})
        return out


def badges(b, force: bool = False) -> dict:
    me = _player(b)
    sid = (b.lib.get("player") or {}).get("steamid")
    if not sid:
        return {"badges": [], "error": "Refresh first."}

    def build():
        page = 1
        rows = []
        while page <= 6:   # 150 badges per page at most; big collections have several pages
            body = feeds.get_bytes(f"{COMMUNITY}/profiles/{sid}/badges/", {"l": "english", "p": page})
            src = (body or b"").decode("utf-8", "replace")
            got = _Badges.parse(src)
            rows += got
            if not got or "pagebtn" not in src or f"?p={page + 1}" not in src:
                break
            page += 1
        return {"rows": rows, "private": not rows and "profile_private_info" in src}
    scraped = feeds.cached(f"badges:{sid}", "game", build, force)
    api = me.get("badges_api") or []
    by_game = {(x.get("appid"), bool(x.get("border_color"))): x for x in api if x.get("appid")}
    by_id = {x["badgeid"]: x for x in api if not x.get("appid")}
    names = {g["appid"]: g["name"] for g in b.lib.get("owned", [])}
    out = []
    for r in scraped.get("rows") or []:
        a = by_game.get((r["appid"], r["foil"])) if r["appid"] else by_id.get(r["badgeid"])
        out.append({**r, "level": (a or {}).get("level"), "xp": (a or {}).get("xp"), "t": (a or {}).get("completion_time"),
                    "scarcity": (a or {}).get("scarcity"), "game": names.get(r["appid"], "") if r["appid"] else ""})
    if not out:   # page unavailable: numbers only
        out = [{"name": f"Badge {x['badgeid']}" if not x.get("appid") else names.get(x["appid"], f"App {x['appid']}"),
                "image": "", "info": "", "unlocked": "", "appid": x.get("appid"), "foil": bool(x.get("border_color")),
                "badgeid": x.get("badgeid"), "url": "", "level": x.get("level"), "xp": x.get("xp"), "t": x.get("completion_time"),
                "scarcity": x.get("scarcity"), "game": names.get(x.get("appid"), "")} for x in api]
    out.sort(key=lambda x: -(x["t"] or 0))
    return {"badges": out, "level": me.get("level"), "xp": me.get("xp"), "xp_level_start": me.get("xp_level_start"),
            "xp_to_next": me.get("xp_to_next"), "private": scraped.get("private", False), "error": scraped.get("error", "")}


def history(b, q: str = "", appid: int | None = None, month: str = "", offset: int = 0, limit: int = 60) -> dict:
    """Your achievement history, newest first; search by name or game, filter by game or month (YYYY-MM)."""
    all_u = _unlocks(b)
    months = Counter(datetime.fromtimestamp(u["t"]).strftime("%Y-%m") for u in all_u)
    q = (q or "").strip().lower()
    sel = [u for u in all_u
           if (not appid or u["appid"] == int(appid))
           and (not month or datetime.fromtimestamp(u["t"]).strftime("%Y-%m") == month)
           and (not q or q in u["name"].lower() or q in u["game"].lower() or q in (u["desc"] or "").lower())]
    games = Counter((u["appid"], u["game"]) for u in all_u)
    return {"items": sel[offset:offset + limit], "total": len(sel), "all": len(all_u), "offset": offset,
            "months": sorted(months.items(), reverse=True),
            "games": [{"appid": a, "name": n, "n": c} for (a, n), c in games.most_common(400)]}


def year_review(b, year: int | None = None) -> dict:
    """A recap of one year: unlocks, perfect games, the games you hunted most, the rarest unlock, best day."""
    all_u = _unlocks(b)
    years = sorted({datetime.fromtimestamp(u["t"]).year for u in all_u}, reverse=True)
    if not years:
        return {"years": [], "year": None}
    year = int(year) if year and int(year) in years else years[0]
    us = [u for u in all_u if datetime.fromtimestamp(u["t"]).year == year]
    per_game = defaultdict(list)
    for u in us:
        per_game[(u["appid"], u["game"])].append(u)
    months = Counter(datetime.fromtimestamp(u["t"]).month for u in us)
    days = Counter(datetime.fromtimestamp(u["t"]).strftime("%Y-%m-%d") for u in us)
    best_day = days.most_common(1)[0] if days else None
    sums = {s["appid"]: s for s in b.all_summaries()}
    perfect = sorted((s for s in sums.values() if s["done"] and s["completed_at"] and datetime.fromtimestamp(s["completed_at"]).year == year),
                     key=lambda s: s["completed_at"])
    rare = sorted((u for u in us if u["pct"] is not None), key=lambda u: u["pct"])
    prev = [u for u in all_u if datetime.fromtimestamp(u["t"]).year == year - 1]
    top = sorted(per_game.items(), key=lambda kv: -len(kv[1]))[:8]
    return {
        "years": years, "year": year, "unlocks": len(us), "prev_unlocks": len(prev), "games": len(per_game),
        "perfect": [{"appid": s["appid"], "name": s["name"], "t": s["completed_at"], "total": s["total_ach"]} for s in perfect],
        "months": [months.get(m, 0) for m in range(1, 13)],
        "best_day": {"date": best_day[0], "n": best_day[1]} if best_day else None,
        "active_days": len(days),
        "top_games": [{"appid": a, "name": n, "n": len(l), "total": (sums.get(a) or {}).get("total_ach")} for (a, n), l in top],
        "rarest": rare[:6], "first": us[-1] if us else None, "last": us[0] if us else None,
        "ultra_rare": sum(1 for u in us if u["pct"] is not None and u["pct"] < 1),
    }


# --------------------------------------------------------------------------- #
# Steam-style profile: what the public Steam Community profile page shows
# --------------------------------------------------------------------------- #
def community(sid: str, force: bool = False) -> dict:
    """Background (image or animated video), avatar frame, summary, real name, country, favourite badge,
    the right-column counts, friends block and the latest comments of a public Steam profile (read-only,
    cached 6 hours). Everything is sanitised; nothing is posted or changed on Steam."""
    import re
    import community as cm

    def build():
        body = feeds.get_bytes(f"{COMMUNITY}/profiles/{sid}/", {"l": "english"})
        if not body:
            raise RuntimeError("Steam didn't return this profile.")
        h = body.decode("utf-8", "replace")
        if "profile_private_info" in h and "profile_summary" not in h:
            return {"private": True}
        safe = feeds.safe_url
        out: dict = {"private": "profile_private_info" in h}
        vid = re.search(r'<div class="profile_animated_background">\s*<video[^>]*poster="([^"]+)"[^>]*>([\s\S]*?)</video>', h)
        if vid:
            srcs = dict((t, u) for u, t in re.findall(r'<source src="([^"]+)" type="video/(webm|mp4)"', vid.group(2)))
            out["bg_video"] = {"poster": safe(vid.group(1)), "webm": safe(srcs.get("webm", "")), "mp4": safe(srcs.get("mp4", ""))}
        bg = re.search(r'profile_page[^"]*has_profile_background[^"]*"\s*style="background-image:\s*url\(\s*\'([^\']+)\'', h) \
            or re.search(r'profile_background_image_content[^>]*style="background-image:\s*url\(\s*\'([^\']+)\'', h)
        out["bg_image"] = safe(bg.group(1)) if bg else ""
        frame = re.search(r'<div class="playerAvatar profile_header_size[^"]*"[\s\S]{0,600}?<div class="profile_avatar_frame">[\s\S]*?<img src="([^"]+)"', h)
        out["frame"] = safe(frame.group(1)) if frame else ""
        summ = cm.capture(h, "profile_summary")
        out["summary"] = cm.clean(summ[0][1]).strip() if summ else ""
        rn = re.search(r'class="header_real_name ellipsis">\s*<bdi>([^<]*)</bdi>', h)
        loc = re.search(r'class="header_location">\s*(?:<img class="profile_flag" src="([^"]+)">)?\s*([^<]+?)\s*</div>', h)
        out["real_name"] = html.unescape(rn.group(1)).strip() if rn else ""
        out["location"] = html.unescape(loc.group(2)).strip() if loc else ""
        out["flag"] = safe(loc.group(1)) if loc and loc.group(1) else ""
        fb = re.search(r'class="favorite_badge">[\s\S]*?<img src="([^"]+)"[\s\S]*?class="name ellipsis">([^<]*)<[\s\S]*?class="xp">([^<]*)<', h)
        out["fav_badge"] = {"icon": safe(fb.group(1)), "name": html.unescape(fb.group(2)).strip(), "xp": fb.group(3).strip()} if fb else None
        counts = {}
        for label, n in re.findall(r'count_link_label">([^<]+)</span>\s*(?:&nbsp;)?\s*<span class="profile_count_link_total">\s*([^<]+?)\s*</span>', h):
            counts[html.unescape(label).strip()] = n.strip()
        out["counts"] = counts
        friends = []
        for m in re.finditer(r'class="friendBlock persona (\w+)"[\s\S]*?href="([^"]+)"[\s\S]*?friendPlayerLevelNum">(\d+)<[\s\S]*?<img src="([^"]+)"[\s\S]*?friendBlockContent">\s*([^<]+?)<br>', h):
            prof = re.search(r"/profiles/(\d{17})", m.group(2))
            friends.append({"state": m.group(1), "url": safe(m.group(2)), "steamid": prof.group(1) if prof else "",
                            "level": int(m.group(3)), "avatar": safe(m.group(4)), "name": html.unescape(m.group(5)).strip()})
        out["friends"] = friends[:8]
        comments = []
        for _, c in cm.capture(h, "commentthread_comment"):
            who = re.search(r'commentthread_author_link"\s+href="([^"]+)"[^>]*>\s*<bdi>([^<]*)</bdi>', c)
            av = re.search(r'<a href="[^"]+" data-miniprofile="\d+">\s*<img src="([^"]+)"', c)
            t = re.search(r'data-timestamp="(\d+)"', c)
            text = cm.clean((cm.capture(c, "commentthread_comment_text") or [({}, "")])[0][1]).strip()
            if who and text:
                comments.append({"name": html.unescape(who.group(2)), "url": safe(who.group(1)),
                                 "avatar": safe(av.group(1)) if av else "", "t": int(t.group(1)) if t else 0, "html": text})
        out["comments"] = comments
        st = re.search(r'class="profile_in_game_header">([^<]+)<', h)
        game = re.search(r'class="profile_in_game_name">([^<]+)<', h)
        out["status"] = html.unescape(st.group(1)).strip() if st else ""
        out["status_game"] = html.unescape(game.group(1)).strip() if game else ""
        out["url"] = f"{COMMUNITY}/profiles/{sid}/"
        return out
    return feeds.cached(f"community:{sid}", "game", build, force)


SHOWCASES = {"achievements": "Achievement showcase", "favorite": "Favourite game", "collector": "Game collector",
             "perfect": "Perfect games", "completionist": "Completionist"}
DEFAULT_SHOWCASES = ["achievements", "favorite", "perfect", "collector"]


def recent_activity(b, sid: str) -> dict:
    """Steam's Recent Activity: games played in the last two weeks, hours, achievement progress, latest icons."""
    rows = b._friend_recent(sid)
    total = round(sum(r.get("hours_2w") or 0 for r in rows), 1)
    return {"games": rows, "hours_2w": total}
