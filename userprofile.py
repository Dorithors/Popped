"""Your profile: Steam level and badges, your achievement history and Year in review."""

from __future__ import annotations

import html
import re
import time
from collections import Counter, defaultdict
from datetime import datetime

import backend
import community as reader
import feeds

COMMUNITY = "https://steamcommunity.com"


def steamid(b):
    return (b.lib.get("player") or {}).get("steamid")


def player_info(b) -> dict:
    """Your name, avatar, member since, country, level and badges."""
    me, key = steamid(b), b.settings.get("key")
    if not me or not key:
        return {}

    def build():
        found = backend.steam_get("ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": me})
        player = (((found or {}).get("response") or {}).get("players") or [{}])[0]
        found = backend.steam_get("IPlayerService/GetBadges/v1/", {"key": key, "steamid": me})
        level = (found or {}).get("response") or {}
        return {
            "name": player.get("personaname", ""),
            "avatar": player.get("avatarfull", ""),
            "url": player.get("profileurl", ""),
            "created": player.get("timecreated"),
            "country": player.get("loccountrycode", ""),
            "level": level.get("player_level"),
            "xp": level.get("player_xp"),
            "xp_level_start": level.get("player_xp_needed_current_level"),
            "xp_to_next": level.get("player_xp_needed_to_level_up"),
            "badges_api": level.get("badges") or [],
        }

    return feeds.cached(f"me:{me}", "game", build)


def all_unlocks(b) -> list[dict]:
    """Every unlocked achievement with a time, newest first."""
    out = []
    for game in b.lib.get("games", []):
        for a in game["achievements"]:
            if a["achieved"] and a["t"]:
                out.append(
                    {
                        "t": a["t"],
                        "appid": game["appid"],
                        "game": game["name"],
                        "api": a["api"],
                        "name": a["name"],
                        "desc": a["desc"],
                        "icon": a["icon"],
                        "pct": a["pct"],
                        "hidden": a["hidden"],
                    }
                )
    out.sort(key=lambda u: -u["t"])
    return out


def overview(b) -> dict:
    """Profile header and showcase numbers."""
    me = player_info(b)
    player = b.lib.get("player") or {}
    sums = [s for s in b.all_summaries() if b.visible(s)]
    owned = b.lib.get("owned", [])
    unlocks = all_unlocks(b)
    perfect = sorted((s for s in sums if s["done"]), key=lambda s: -s["completed_at"])
    started = [s for s in sums if s["unlocked"]]
    years = Counter(datetime.fromtimestamp(u["t"]).year for u in unlocks)
    rare = sorted((u for u in unlocks if u["pct"] is not None), key=lambda u: u["pct"])[:10]
    created = me.get("created")
    return {
        "name": me.get("name") or player.get("name"),
        "avatar": me.get("avatar") or player.get("avatar"),
        "url": me.get("url") or player.get("url"),
        "country": me.get("country", ""),
        "created": created,
        "years": int((time.time() - created) // (365.25 * 86400)) if created else None,
        "level": me.get("level"),
        "xp": me.get("xp"),
        "xp_level_start": me.get("xp_level_start"),
        "xp_to_next": me.get("xp_to_next"),
        "badges": len(me.get("badges_api") or []),
        "games_owned": len(owned),
        "games_played": sum(1 for o in owned if o["playtime_h"] > 0),
        "games_ach": len(sums),
        "hours": round(sum(o["playtime_h"] for o in owned)),
        "unlocked": sum(s["unlocked"] for s in sums),
        "total": sum(s["total_ach"] for s in sums),
        "perfect": len(perfect),
        "started": len(started),
        "avg": round(sum(s["pct"] for s in started) / len(started), 1) if started else 0,
        "first_unlock": unlocks[-1] if unlocks else None,
        "latest": unlocks[:8],
        "rarest": rare,
        "perfect_recent": [
            {
                "appid": s["appid"],
                "name": s["name"],
                "t": s["completed_at"],
                "total": s["total_ach"],
            }
            for s in perfect[:10]
        ],
        "by_year": sorted(years.items()),
        "most_played": [
            {"appid": o["appid"], "name": o["name"], "hours": o["playtime_h"]}
            for o in sorted(owned, key=lambda o: -o["playtime_h"])[:6]
        ],
        "error": me.get("error", ""),
        "showcases": b.user.get("showcases") or DEFAULT_SHOWCASES,
        "showcase_names": SHOWCASES,
        "favorite_game": b.user.get("favorite_game"),
        "steamid": player.get("steamid"),
    }


BADGE_ROW = re.compile(
    r'class="badge_row is_link">([\s\S]*?)(?=class="badge_row is_link"|<div class="profile_paging|$)'
)


def plain_text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def parse_badges(page: str) -> list[dict]:
    """Badge names and images from your public badges page."""
    out = []
    for match in BADGE_ROW.finditer(page):
        row = match.group(1)
        link = re.search(r'class="badge_row_overlay" href="([^"]+)"', row)
        title = re.search(r'class="badge_info_title">([^<]*)<', row) or re.search(
            r'class="badge_title">\s*([^<&]+)', row
        )
        image = re.search(r'data-delayed-image="([^"]+)"', row) or re.search(
            r'class="badge_info_image">\s*<img src="([^"]+)"', row
        )
        info = re.search(r'class="badge_info_title">[^<]*</div>\s*<div>([\s\S]*?)</div>', row)
        unlocked = re.search(r'class="badge_info_unlocked">\s*([^<]+?)\s*<', row)
        href = link.group(1) if link else ""
        game_badge = re.search(r"/gamecards/(\d+)(/\?border=1)?", href)
        badge = re.search(r"/badges/(\d+)", href)
        out.append(
            {
                "name": html.unescape((title.group(1) if title else "").strip()),
                "image": feeds.safe_url(image.group(1)) if image else "",
                "info": plain_text(info.group(1) if info else ""),
                "unlocked": html.unescape(unlocked.group(1)).strip() if unlocked else "",
                "appid": int(game_badge.group(1)) if game_badge else None,
                "foil": bool(game_badge and game_badge.group(2)),
                "badgeid": int(badge.group(1)) if badge else None,
                "url": feeds.safe_url(href),
            }
        )
    return out


def badges(b, force: bool = False) -> dict:
    me = player_info(b)
    owner = steamid(b)
    if not owner:
        return {"badges": [], "error": "Refresh first."}

    def build():
        rows, page = [], ""
        for number in range(1, 7):  # At most 150 badges per page.
            body = feeds.get_bytes(
                f"{COMMUNITY}/profiles/{owner}/badges/", {"l": "english", "p": number}
            )
            page = (body or b"").decode("utf-8", "replace")
            found = parse_badges(page)
            rows += found
            if not found or "pagebtn" not in page or f"?p={number + 1}" not in page:
                break
        return {"rows": rows, "private": not rows and "profile_private_info" in page}

    scraped = feeds.cached(f"badges:{owner}", "game", build, force)
    api = me.get("badges_api") or []
    by_game = {(x.get("appid"), bool(x.get("border_color"))): x for x in api if x.get("appid")}
    by_id = {x["badgeid"]: x for x in api if not x.get("appid")}
    names = {g["appid"]: g["name"] for g in b.lib.get("owned", [])}
    out = []
    for row in scraped.get("rows") or []:
        numbers = (
            by_game.get((row["appid"], row["foil"])) if row["appid"] else by_id.get(row["badgeid"])
        ) or {}
        out.append(
            {
                **row,
                "level": numbers.get("level"),
                "xp": numbers.get("xp"),
                "t": numbers.get("completion_time"),
                "scarcity": numbers.get("scarcity"),
                "game": names.get(row["appid"], "") if row["appid"] else "",
            }
        )
    if not out:  # Page unavailable: numbers only.
        out = [
            {
                "name": f"Badge {x['badgeid']}"
                if not x.get("appid")
                else names.get(x["appid"], f"App {x['appid']}"),
                "image": "",
                "info": "",
                "unlocked": "",
                "appid": x.get("appid"),
                "foil": bool(x.get("border_color")),
                "badgeid": x.get("badgeid"),
                "url": "",
                "level": x.get("level"),
                "xp": x.get("xp"),
                "t": x.get("completion_time"),
                "scarcity": x.get("scarcity"),
                "game": names.get(x.get("appid"), ""),
            }
            for x in api
        ]
    out.sort(key=lambda x: -(x["t"] or 0))
    return {
        "badges": out,
        "level": me.get("level"),
        "xp": me.get("xp"),
        "xp_level_start": me.get("xp_level_start"),
        "xp_to_next": me.get("xp_to_next"),
        "private": scraped.get("private", False),
        "error": scraped.get("error", ""),
    }


def history(
    b, q: str = "", appid: int | None = None, month: str = "", offset: int = 0, limit: int = 60
) -> dict:
    """Your achievement history, newest first. Search by name or game, filter by game or month."""
    import retro

    everything = all_unlocks(b)
    older = retro.unlocks(b)  # Only when you turned that on.
    if older:
        everything = sorted(everything + older, key=lambda u: -u["t"])

    def month_of(unlock):
        return datetime.fromtimestamp(unlock["t"]).strftime("%Y-%m")

    q = (q or "").strip().lower()
    found = [
        u
        for u in everything
        if (not appid or u["appid"] == int(appid))
        and (not month or month_of(u) == month)
        and (
            not q
            or q in u["name"].lower()
            or q in u["game"].lower()
            or q in (u["desc"] or "").lower()
        )
    ]
    months = Counter(month_of(u) for u in everything)
    games = Counter((u["appid"], u["game"]) for u in everything)
    return {
        "items": found[offset : offset + limit],
        "total": len(found),
        "all": len(everything),
        "offset": offset,
        "months": sorted(months.items(), reverse=True),
        "games": [
            {"appid": appid, "name": name, "n": n} for (appid, name), n in games.most_common(400)
        ],
    }


def year_review(b, year: int | None = None) -> dict:
    """A recap of one year."""
    everything = all_unlocks(b)

    def when(unlock):
        return datetime.fromtimestamp(unlock["t"])

    years = sorted({when(u).year for u in everything}, reverse=True)
    if not years:
        return {"years": [], "year": None}
    year = int(year) if year and int(year) in years else years[0]
    unlocks = [u for u in everything if when(u).year == year]
    per_game = defaultdict(list)
    for unlock in unlocks:
        per_game[(unlock["appid"], unlock["game"])].append(unlock)
    months = Counter(when(u).month for u in unlocks)
    days = Counter(when(u).strftime("%Y-%m-%d") for u in unlocks)
    best_day = days.most_common(1)[0] if days else None
    sums = {s["appid"]: s for s in b.all_summaries()}
    perfect = sorted(
        (
            s
            for s in sums.values()
            if s["done"]
            and s["completed_at"]
            and datetime.fromtimestamp(s["completed_at"]).year == year
        ),
        key=lambda s: s["completed_at"],
    )
    rare = sorted((u for u in unlocks if u["pct"] is not None), key=lambda u: u["pct"])
    last_year = [u for u in everything if when(u).year == year - 1]
    top = sorted(per_game.items(), key=lambda item: -len(item[1]))[:8]
    return {
        "years": years,
        "year": year,
        "unlocks": len(unlocks),
        "prev_unlocks": len(last_year),
        "games": len(per_game),
        "perfect": [
            {
                "appid": s["appid"],
                "name": s["name"],
                "t": s["completed_at"],
                "total": s["total_ach"],
            }
            for s in perfect
        ],
        "months": [months.get(m, 0) for m in range(1, 13)],
        "best_day": {"date": best_day[0], "n": best_day[1]} if best_day else None,
        "active_days": len(days),
        "top_games": [
            {
                "appid": appid,
                "name": name,
                "n": len(found),
                "total": (sums.get(appid) or {}).get("total_ach"),
            }
            for (appid, name), found in top
        ],
        "rarest": rare[:6],
        "first": unlocks[-1] if unlocks else None,
        "last": unlocks[0] if unlocks else None,
        "ultra_rare": sum(1 for u in unlocks if u["pct"] is not None and u["pct"] < 1),
    }


# --------------------------------------------------------------------------- #
# Steam profile page.
# --------------------------------------------------------------------------- #
def steamhunters_user(sid: str) -> dict:
    """Public Steam Hunters numbers for a Steam profile (read-only; cached 6 hours)."""

    def build():
        d = feeds.get_json(f"https://steamhunters.com/api/steam-users/{sid}")
        if not isinstance(d, dict) or not d.get("steamId"):
            return {"found": False, "url": f"https://steamhunters.com/profiles/{sid}"}
        return {
            "found": True,
            "updated": bool(d.get("isProfileUpdated")),
            "points": d.get("points"),
            "perfect": d.get("perfectGameCount"),
            "completed": d.get("completedGameCount"),
            "started": d.get("startedGameCount"),
            "agc": d.get("agc"),
            "achievements": d.get("achievementUnlockCount"),
            "legendary": d.get("legendaryAchievementUnlockCount"),
            "url": f"https://steamhunters.com/profiles/{sid}",
        }

    return feeds.cached(f"sh2user:{sid}", "game", build)


def community(sid: str, force: bool = False) -> dict:
    """The extras of a public Steam profile: background, avatar frame, summary, counts, friends
    and comments. Cached for 6 hours.
    """

    def build():
        body = feeds.get_bytes(f"{COMMUNITY}/profiles/{sid}/", {"l": "english"})
        if not body:
            raise RuntimeError("Steam didn't return this profile.")
        page = body.decode("utf-8", "replace")
        # Shown even on private profiles.
        lv = re.search(r'persona_level">[\s\S]{0,300}?friendPlayerLevelNum">(\d+)<', page)
        level = int(lv.group(1)) if lv else None
        if "profile_private_info" in page and "profile_summary" not in page:
            return {"private": True, "level": level}
        safe = feeds.safe_url
        out: dict = {"private": "profile_private_info" in page, "level": level}
        vid = re.search(
            r'<div class="profile_animated_background">\s*<video[^>]*poster="([^"]+)"[^>]*>([\s\S]*?)</video>',
            page,
        )
        if vid:
            srcs = dict(
                (t, u)
                for u, t in re.findall(
                    r'<source src="([^"]+)" type="video/(webm|mp4)"', vid.group(2)
                )
            )
            out["bg_video"] = {
                "poster": safe(vid.group(1)),
                "webm": safe(srcs.get("webm", "")),
                "mp4": safe(srcs.get("mp4", "")),
            }
        bg = re.search(
            r'profile_page[^"]*has_profile_background[^"]*"\s*style="background-image:\s*url\(\s*\'([^\']+)\'',
            page,
        ) or re.search(
            r'profile_background_image_content[^>]*style="background-image:\s*url\(\s*\'([^\']+)\'',
            page,
        )
        out["bg_image"] = safe(bg.group(1)) if bg else ""
        frame = re.search(
            r'<div class="playerAvatar profile_header_size[^"]*"[\s\S]{0,600}?<div class="profile_avatar_frame">[\s\S]*?<img src="([^"]+)"',
            page,
        )
        out["frame"] = safe(frame.group(1)) if frame else ""
        out["summary"] = reader.clean(reader.first(page, "profile_summary")).strip()
        rn = re.search(r'class="header_real_name ellipsis">\s*<bdi>([^<]*)</bdi>', page)
        loc = re.search(
            r'class="header_location">\s*(?:<img class="profile_flag" src="([^"]+)">)?\s*([^<]+?)\s*</div>',
            page,
        )
        out["real_name"] = html.unescape(rn.group(1)).strip() if rn else ""
        out["location"] = html.unescape(loc.group(2)).strip() if loc else ""
        out["flag"] = safe(loc.group(1)) if loc and loc.group(1) else ""
        fb = re.search(
            r'class="favorite_badge">[\s\S]*?<img src="([^"]+)"[\s\S]*?class="name ellipsis">([^<]*)<[\s\S]*?class="xp">([^<]*)<',
            page,
        )
        out["fav_badge"] = (
            {
                "icon": safe(fb.group(1)),
                "name": html.unescape(fb.group(2)).strip(),
                "xp": fb.group(3).strip(),
            }
            if fb
            else None
        )
        counts = {}
        for label, n in re.findall(
            r'count_link_label">([^<]+)</span>\s*(?:&nbsp;)?\s*<span class="profile_count_link_total">\s*([^<]+?)\s*</span>',
            page,
        ):
            counts[html.unescape(label).strip()] = n.strip()
        out["counts"] = counts
        friends = []
        for m in re.finditer(
            r'class="friendBlock persona (\w+)"[\s\S]*?href="([^"]+)"[\s\S]*?friendPlayerLevelNum">(\d+)<[\s\S]*?<img src="([^"]+)"[\s\S]*?friendBlockContent">\s*([^<]+?)<br>',
            page,
        ):
            prof = re.search(r"/profiles/(\d{17})", m.group(2))
            friends.append(
                {
                    "state": m.group(1),
                    "url": safe(m.group(2)),
                    "steamid": prof.group(1) if prof else "",
                    "level": int(m.group(3)),
                    "avatar": safe(m.group(4)),
                    "name": html.unescape(m.group(5)).strip(),
                }
            )
        out["friends"] = friends[:8]
        comments = []
        for _, c in reader.capture(page, "commentthread_comment"):
            who = re.search(
                r'commentthread_author_link"\s+href="([^"]+)"[^>]*>\s*<bdi>([^<]*)</bdi>', c
            )
            av = re.search(r'<a href="[^"]+" data-miniprofile="\d+">\s*<img src="([^"]+)"', c)
            t = re.search(r'data-timestamp="(\d+)"', c)
            text = reader.clean(reader.first(c, "commentthread_comment_text")).strip()
            if who and text:
                comments.append(
                    {
                        "name": html.unescape(who.group(2)),
                        "url": safe(who.group(1)),
                        "avatar": safe(av.group(1)) if av else "",
                        "t": int(t.group(1)) if t else 0,
                        "html": text,
                    }
                )
        out["comments"] = comments
        st = re.search(r'class="profile_in_game_header">([^<]+)<', page)
        game = re.search(r'class="profile_in_game_name">([^<]+)<', page)
        out["status"] = html.unescape(st.group(1)).strip() if st else ""
        out["status_game"] = html.unescape(game.group(1)).strip() if game else ""
        out["url"] = f"{COMMUNITY}/profiles/{sid}/"
        return out

    return reader.reclean(feeds.cached(f"community:{sid}", "game", build, force))


SHOWCASES = {
    "achievements": "Achievement showcase",
    "favorite": "Favourite game",
    "collector": "Game collector",
    "perfect": "Perfect games",
    "completionist": "Completionist",
}
DEFAULT_SHOWCASES = ["achievements", "favorite", "perfect", "collector"]


def recent_activity(b, sid: str) -> dict:
    """Recent Activity: games played in the last two weeks."""
    rows = b._friend_recent(sid)
    total = round(sum(r.get("hours_2w") or 0 for r in rows), 1)
    return {"games": rows, "hours_2w": total}
