"""Refreshing from Steam: owned games, achievements, store details, achievement sets
and art. Also the wishlist.
"""

from __future__ import annotations


import json
import math
import re
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

import requests

import alertrules
import backend
import celebrate


# --------------------------------------------------------------------------- #
# Achievement flag guesses (keywords)
# --------------------------------------------------------------------------- #
FLAG_RULES = {
    "online": re.compile(
        r"\b(online|multi-?player|co-?op|cooperative|pvp|ranked|matchmaking|versus mode|vs\.? mode|"
        r"with (a )?friends?|another player|other players?|lobby|leaderboards?|server)\b",
        re.I,
    ),
    "difficulty": re.compile(
        r"\b(on|in) (the )?(hard|harder|hardest|nightmare|insane|expert|legendary|veteran|brutal|"
        r"hardcore|ironman|highest|maximum)\b|"
        r"\b(hard|hardcore|nightmare|insane|expert|legendary|ironman|permadeath|realistic)\s+(mode|difficulty)\b|"
        r"\bhighest difficulty\b",
        re.I,
    ),
    "missable": re.compile(
        r"\b(without (dying|taking (any )?damage|being (seen|detected|spotted|hit)|getting hit|using|killing|saving)|"
        r"no (deaths?|damage)|deathless|flawless|in (one|a single) (run|sitting|playthrough|life|go|session)|"
        r"under \d+\s*(seconds|minutes|hours|mins?|secs?)|within \d+\s*(seconds|minutes|hours)|speed-?run|"
        r"missable|before (leaving|finishing|completing|the end)|point of no return|"
        r"all (endings|collectibles|secrets)|every (ending|collectible|secret))\b",
        re.I,
    ),
    "seasonal": re.compile(
        r"\b(halloween|christmas|xmas|holiday (event|season)|winter (event|holiday)|summer event|spring event|"
        r"lunar new year|easter|thanksgiving|valentine'?s|anniversary event|limited[- ]time|seasonal|"
        r"during (the|an?) [\w' -]{0,30}event|event[- ](only|exclusive))\b",
        re.I,
    ),
    "grind": re.compile(
        r"\b\d{1,3}(,\d{3})+|\b\d{3,}\s+(times|kills|enemies|games|matches|wins|rounds|levels|days|hours|coins|gold)\b|"
        r"\b(reach|get to|attain) (level|rank) \d{2,}\b|\bmax(imum)? level\b",
        re.I,
    ),
}


def flag_achievement(name: str, desc: str) -> list[str]:
    text = f"{name or ''} — {desc or ''}"
    return [k for k, rx in FLAG_RULES.items() if rx.search(text)]


# --------------------------------------------------------------------------- #
# Game name cleaning
# --------------------------------------------------------------------------- #
def clean_name(name: str) -> str:
    name = re.sub(r"[™®©]", "", name or "").replace("’", "'")
    return re.sub(r"\s+", " ", name).strip()


# --------------------------------------------------------------------------- #
# Store details
# --------------------------------------------------------------------------- #
DECK = {0: "unknown", 1: "unsupported", 2: "playable", 3: "verified"}


PERFECT_PER_REFRESH = 25  # Finished games asked for new achievements per refresh.
FETCH_STALL = 90  # Seconds without any result before a refresh gives up on the rest.


STORE_V = 5  # Bump to re-fetch store details.


GENRE_TAGS = 8  # Top Steam tags per game, used as its genres.


# Tags that say nothing about what kind of game it is.
NOT_GENRES = {
    "Singleplayer",
    "Multiplayer",
    "Great Soundtrack",
    "Atmospheric",
    "Beautiful",
    "Classic",
    "Cult Classic",
    "Masterpiece",
    "Addictive",
    "Funny",
    "Cute",
    "Colorful",
    "Family Friendly",
    "Relaxing",
    "Difficult",
    "Replay Value",
    "Short",
    "Controller",
    "Moddable",
    "Remake",
    "Remaster",
    "Early Access",
    "Free to Play",
    "Mature",
    "Nudity",
    "Sexual Content",
    "Violent",
    "Gore",
    "Blood",
    "Female Protagonist",
    "Male Protagonist",
    "Multiple Endings",
    "Choices Matter",
    "Character Customization",
    "Hand-drawn",
    "Stylized",
    "2D",
    "3D",
    "2.5D",
    "Pixel Graphics",
    "Cartoony",
    "Cartoon",
    "Realistic",
    "Cinematic",
    "Soundtrack",
    "Epic",
    "Minimalist",
    "Dark",
    "Dark Humor",
    "Emotional",
    "Lore-Rich",
    "Immersive",
    "Great Story",
    "Physics",
    "Fast-Paced",
    "Old School",
    "Retro",
    "Nostalgia",
    "Inventory Management",
    "Procedural Generation",
    "Split Screen",
    "Local Multiplayer",
    "Steam Machine",
    "Benchmark",
    "Feature Film",
    "Documentary",
}


def fetch_ach_sets(appid: int) -> dict | None:
    """Steam's achievement sets for a game. None when Steam didn't answer."""
    try:
        r = backend.session.get(
            "https://api.steampowered.com/IPlayerService/GetGameAchievements/v1/",
            params={"appid": int(appid), "language": "english"},
            timeout=20,
        )
        if r.status_code != 200:
            return None
        d = (r.json() or {}).get("response") or {}
    except Exception:  # noqa: BLE001
        return None
    achs = d.get("achievements") or []
    groups = {
        gr.get("groupid"): gr
        for gr in d.get("groups") or []
        if gr.get("ispublic", True) and not gr.get("developeronly")
    }
    used = {a.get("groupid", 0) for a in achs}
    keep = [
        {
            "id": gid,
            "name": gr.get("localized_name") or "",
            "dlc": int(gr.get("dlcappid") or 0),
            "order": int(gr.get("order") or 0),
            "archived": bool(gr.get("archived")),
        }
        for gid, gr in groups.items()
        if gid in used
    ]
    arch = [
        a["internal_name"]
        for a in achs
        if a.get("archived") or (groups.get(a.get("groupid")) or {}).get("archived")
    ]
    out: dict = {"arch": arch} if arch else {}
    if len(keep) > 1:
        out["groups"] = keep
        out["of"] = {a["internal_name"]: a.get("groupid", 0) for a in achs}
    return out


def fetch_store_batch(appids: list[int], cc: str) -> dict[int, dict]:
    """Store details and art paths, 50 games per request. 'genres' holds the top Steam tags."""
    from feeds import tag_names  # feeds imports this module, so import it later.

    names = tag_names()
    out: dict[int, dict] = {}
    for i in range(0, len(appids), 50):
        chunk = appids[i : i + 50]
        req = {
            "ids": [{"appid": a} for a in chunk],
            "context": {"language": "english", "country_code": cc.upper()},
            "data_request": {
                "include_assets": True,
                "include_basic_info": True,
                "include_tag_count": 20,
                "include_platforms": True,
                "include_release": True,
                "include_all_purchase_options": True,
            },
        }
        data = backend.steam_get(
            "IStoreBrowseService/GetItems/v1/", {"input_json": json.dumps(req)}
        )
        items = (
            ((data or {}).get("response") or {}).get("store_items", [])
            if isinstance(data, dict)
            else []
        )
        for it in items:
            appid = int(it.get("appid") or 0)
            if not appid or it.get("success") != 1:
                continue
            a = it.get("assets") or {}
            fmt = a.get("asset_url_format")
            url = lambda k: (
                backend.CDN + fmt.replace("${FILENAME}", a[k]) if fmt and a.get(k) else ""
            )
            ico = a.get("community_icon")
            cats = it.get("categories") or {}
            ctrl_ids = set(cats.get("controller_categoryids") or [])
            players = set(cats.get("supported_player_categoryids") or [])
            info = it.get("basic_info") or {}
            bp = it.get("best_purchase_option") or {}
            rel = (it.get("release") or {}).get("steam_release_date") or (
                it.get("release") or {}
            ).get("original_release_date")
            tags = [
                names[t["tagid"]]
                for t in sorted(it.get("tags") or [], key=lambda t: -t.get("weight", 0))
                if t.get("tagid") in names and names[t["tagid"]] not in NOT_GENRES
            ][:GENRE_TAGS]
            free = bool(it.get("is_free"))
            out[appid] = {
                "ok": True,
                "v": STORE_V,
                "at": time.time(),
                "name": it.get("name", ""),
                "genres": tags,
                "multiplayer": bool(players & {1, 9, 36, 38, 49}),
                "singleplayer": 2 in players,
                "controller": "full" if 28 in ctrl_ids else "partial" if 18 in ctrl_ids else "none",
                "developers": [d["name"] for d in info.get("developers") or [] if d.get("name")],
                "publishers": [d["name"] for d in info.get("publishers") or [] if d.get("name")],
                "header": url("header"),
                "short": info.get("short_description") or "",
                "release": time.strftime("%d %b, %Y", time.localtime(rel)) if rel else "",
                "has_ach": 22 in (cats.get("feature_categoryids") or []),
                "cards": 29 in (cats.get("feature_categoryids") or []),
                "is_free": free,
                "price": bp.get("formatted_final_price") or ("Free" if free else ""),
                "price_initial": bp.get("formatted_original_price") or "",
                "discount": bp.get("discount_pct") or 0,
                "deck": DECK.get(
                    (it.get("platforms") or {}).get("steam_deck_compat_category") or 0, "unknown"
                ),
                "assets": {
                    "cover": url("library_capsule_2x") or url("library_capsule"),
                    "hero": url("library_hero"),
                    "header": url("header"),
                    "capsule": url("main_capsule"),
                    "icon": f"{backend.COMMUNITY_ICONS}{appid}/{ico}.jpg" if ico else "",
                    "v": ASSETS_V,
                    "at": time.time(),
                },
            }
    return out


ASSETS_V = 2  # Bump to re-fetch asset lookups.


SGDB = "https://www.steamgriddb.com/api/v2"


SGDB_KINDS = {
    "icon": ("icons", {"mimes": "image/png"}),
    "cover": ("grids", {"dimensions": "600x900,342x482,660x930"}),
    "hero": ("heroes", {}),
    "logo": ("logos", {"mimes": "image/png"}),
}


def sgdb_art(appid: int, key: str, kinds: list[str]) -> dict:
    """The best SteamGridDB image of each kind. Raises PermissionError when the key is refused."""
    out = {"at": time.time()}
    for kind in kinds:
        ep, extra = SGDB_KINDS[kind]
        try:
            r = backend.session.get(
                f"{SGDB}/{ep}/steam/{appid}",
                timeout=20,
                headers={"Authorization": f"Bearer {key}"},
                params={**extra, "nsfw": "false", "humor": "false", "types": "static"},
            )
        except requests.RequestException:
            continue
        if r.status_code == 401:
            raise PermissionError("SteamGridDB didn't accept the API key.")
        if r.status_code == 429:
            time.sleep(5)
        if r.status_code != 200:
            continue
        try:
            items = r.json().get("data") or []
        except ValueError:
            items = []
        if items and items[0].get("url"):
            out[kind] = items[0]["url"]
        time.sleep(0.15)
    return out


class RefreshPart(backend.BackendPart):
    """The Backend's part for refreshing from Steam."""

    # ---------------- Refresh pipeline ----------------
    def start_refresh(self, full: bool = False, quiet: bool = False):
        """`quiet`: the page doesn't redraw or say it's done."""
        if self.progress["running"]:
            return {"ok": False, "message": "Already refreshing"}
        if not self.settings["key"] or not self.settings["user"]:
            return {"ok": False, "message": "Add your Steam profile and API key in Settings first."}
        self.progress = {
            "running": True,
            "stage": "Starting",
            "done": 0,
            "total": 0,
            "message": "",
            "error": "",
            "quiet": quiet,
        }
        threading.Thread(target=self._refresh, args=(full,), daemon=True).start()
        return {"ok": True}

    def _p(self, stage=None, done=None, total=None, message=None):
        if stage is not None:
            self.progress["stage"] = stage
        if done is not None:
            self.progress["done"] = done
        if total is not None:
            self.progress["total"] = total
        if message is not None:
            self.progress["message"] = message

    def _refresh(self, full: bool):
        try:
            key = self.settings["key"].strip()
            self._p("Finding your profile")
            steamid = self.resolve_steamid()
            ps = backend.steam_get(
                "ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": steamid}
            )
            if ps is None:
                raise backend.NoSteam
            p = ((ps.get("response") or {}).get("players") or [{}])[0]
            player = {
                "steamid": steamid,
                "name": p.get("personaname", "Steam player"),
                "avatar": p.get("avatarfull", ""),
                "url": p.get("profileurl", ""),
            }

            self._p("Loading your library")
            owned = backend.steam_get(
                "IPlayerService/GetOwnedGames/v1/",
                {
                    "key": key,
                    "steamid": steamid,
                    "include_appinfo": 1,
                    "include_played_free_games": 1,
                },
            )
            if owned is None:
                raise backend.NoSteam
            if not owned or "_error" in owned:
                raise RuntimeError("Steam refused the library request. Check your API key.")
            games_raw = (owned.get("response") or {}).get("games")
            if games_raw is None:
                raise RuntimeError(
                    "Your library came back empty. On Steam, set Privacy → Game details to Public."
                )

            rec = backend.steam_get(
                "IPlayerService/GetRecentlyPlayedGames/v1/",
                {"key": key, "steamid": steamid, "count": 3},
            )
            recent = [g["appid"] for g in ((rec or {}).get("response") or {}).get("games", [])][:3]

            prev = {} if full else {g["appid"]: g for g in self.lib.get("games", [])}
            prev_nostats = set() if full else set(self.lib.get("no_achievements", []))
            prev_owned = (
                {}
                if full
                else {
                    g["appid"]: g
                    for g in self.lib.get("owned", [])
                    if isinstance(g, dict) and "appid" in g
                }
            )
            noach_at = (
                {}
                if full
                else {
                    k: v
                    for k, v in (self.lib.get("no_ach_at") or {}).items()
                    if isinstance(v, (int, float))
                }
            )
            basics = []
            for g in games_raw:
                icon = (
                    (
                        f"https://media.steampowered.com/steamcommunity/public/images/apps/"
                        f"{g['appid']}/{g['img_icon_url']}.jpg"
                    )
                    if g.get("img_icon_url")
                    else ""
                )
                basics.append(
                    {
                        "appid": g["appid"],
                        "name": g.get("name", f"App {g['appid']}"),
                        "playtime_h": round(g.get("playtime_forever", 0) / 60, 1),
                        "last_played": g.get("rtime_last_played", 0),
                        "icon": icon,
                        "pt2w": round(g.get("playtime_2weeks", 0) / 60, 1),
                    }
                )

            # Quick refresh: only games whose playtime changed get new achievements.
            # Global unlock rates of other games refresh in daily slices, 7-13 days after their last fetch,
            # at most 1/7 of the library per refresh.
            day = 86400
            todo, keep, due, finished = [], [], [], []
            for b in basics:
                old = prev.get(b["appid"])
                if (
                    old
                    and old.get("playtime_h") == b["playtime_h"]
                    and old.get("last_played") == b["last_played"]
                    and self._recheck.get(b["appid"], 0) < time.time()
                ):
                    age = time.time() - old.get("fetched_at", 0)
                    if age > day and any(a["pct"] is None for a in old["achievements"]):
                        todo.append(b)  # New achievements get their global % later.
                    elif age > day and celebrate.is_perfect(old):
                        finished.append((old.get("fetched_at", 0), b, old))
                    elif age > (7 + b["appid"] % 7) * day:
                        due.append((old.get("fetched_at", 0), b, old))
                    else:
                        keep.append({**old, **b})
                elif not old and b["appid"] in prev_nostats:
                    # No achievements: ask Steam again after you played it, or about once a month.
                    po = prev_owned.get(b["appid"]) or {}
                    unchanged = b["playtime_h"] == 0 or po.get("last_played") == b["last_played"]
                    if (
                        unchanged
                        and time.time() - noach_at.get(str(b["appid"]), 0)
                        < (30 + b["appid"] % 7) * day
                    ):
                        continue
                    todo.append(b)
                else:
                    todo.append(b)
            # Finished games are asked daily: a game can get new achievements.
            finished.sort(key=lambda x: x[0])
            todo += [b for _, b, _ in finished[:PERFECT_PER_REFRESH]]
            keep += [{**old, **b} for _, b, old in finished[PERFECT_PER_REFRESH:]]
            due.sort(key=lambda x: x[0])
            cap = math.ceil(len(prev) / 7) if prev else len(due)
            todo += [b for _, b, _ in due[:cap]]
            keep += [{**old, **b} for _, b, old in due[cap:]]

            self._p("Checking achievements", 0, len(todo))
            results, no_ach = [], set(a for a in prev_nostats if a in {b["appid"] for b in basics})
            done = 0
            # Results come in as they finish. A game that hangs keeps its old data
            # and is tried again next time.
            pool = ThreadPoolExecutor(max_workers=12)
            futs = {
                pool.submit(self._fetch_game, key, steamid, b, prev.get(b["appid"])): b
                for b in todo
            }
            left = set(futs)
            try:
                while left:
                    finished, left = wait(left, timeout=FETCH_STALL, return_when=FIRST_COMPLETED)
                    if (
                        not finished
                    ):  # Nothing came back for FETCH_STALL seconds: give up on the rest.
                        for fut in left:
                            if futs[fut]["appid"] in prev:
                                results.append(prev[futs[fut]["appid"]])
                        break
                    for fut in finished:
                        done += 1
                        try:
                            res = fut.result()
                        except Exception:  # noqa: BLE001  one game failing must not end the refresh
                            res = {"_failed": True}
                        b = futs[fut]
                        self._p(done=done, message=b.get("name", ""))
                        if res.get("_failed"):
                            if b["appid"] in prev:  # Steam didn't answer: keep the old data.
                                results.append(prev[b["appid"]])
                            elif b["appid"] in no_ach:
                                # Some games without achievements always give "Internal server error",
                                # so they're only checked again after playing or after a month.
                                noach_at[str(b["appid"])] = time.time()
                        elif res.get("total_ach"):
                            results.append(res)
                            no_ach.discard(res["appid"])
                            noach_at.pop(str(res["appid"]), None)
                        else:
                            no_ach.add(res["appid"])
                            noach_at[str(res["appid"])] = time.time()
            finally:
                pool.shutdown(wait=False, cancel_futures=True)
            games = self.add_local_unlocks(keep + results, steamid)
            self.apply_names(games)
            self.find_missed(games, steamid)
            self.find_added(games, steamid)

            # Save the library now, so it shows while store details and art load.
            # The UI reloads when progress["lib_at"] changes.
            self.lib = {
                "player": player,
                "games": games,
                "owned": basics,
                "recent": recent,
                "no_achievements": sorted(no_ach),
                "refreshed_at": time.time(),
                "no_ach_at": {
                    k: v for k, v in noach_at.items() if str(k).isdigit() and int(k) in no_ach
                },
            }
            backend.save_json(backend.F_LIBRARY, self.lib)
            self._index()
            self.progress["lib_at"] = time.time()

            # Store details and art paths, 50 games per request. Refreshed monthly.
            self._store_update([g["appid"] for g in games])
            try:
                self._sets_update(games)
            except Exception:  # noqa: BLE001  achievement sets are optional
                pass
            try:
                self._sh_update(games)
            except Exception:  # noqa: BLE001  Steam Hunters is optional
                pass
            try:
                self._fetch_sgdb([g["appid"] for g in games])
            except Exception:  # noqa: BLE001  art is optional; the UI falls back to plain CDN paths
                pass
            self.progress["lib_at"] = time.time()  # New genres or art: let the UI reload.
            if self.after_refresh:
                self.after_refresh()  # Start caching art.

            self.lib = {
                "player": player,
                "games": games,
                "owned": basics,
                "recent": recent,
                "no_achievements": sorted(no_ach),
                "refreshed_at": time.time(),
                "no_ach_at": {
                    k: v for k, v in noach_at.items() if str(k).isdigit() and int(k) in no_ach
                },
            }
            backend.save_json(backend.F_LIBRARY, self.lib)
            self._index()
            try:
                import forecast
                import goals

                forecast.record(self)  # Daily playtime snapshot for the forecast.
                goals.tick(self)  # Playtime at the start of a new week, month or year.
            except Exception:  # noqa: BLE001
                pass
            self.repair_sessions()
            self.find_perfect()

            friends_at = self.friends.get("refreshed_at") or 0
            if self.settings["friends"]["enabled"] and time.time() - friends_at > 20 * 3600:
                self._p("Loading friends")
                self._refresh_friends()
            self._p("Done", message="")
            self.offline = False
        except Exception as e:
            self.offline = isinstance(e, backend.NoSteam)
            self._next_try = time.time() + 30
            self.progress["error"] = str(e)
        finally:
            self.progress["running"] = False
            if self.after_refresh:
                try:
                    self.after_refresh()
                except Exception:  # noqa: BLE001
                    pass

    def add_local_unlocks(self, games: list[dict], steamid: str) -> list[dict]:
        """Adds unlocks from Steam's files on this PC. Steam's Web API can be minutes behind,
        and a game isn't asked for again until you play it again.
        """
        import steamlocal

        out = []
        for g in games:
            try:
                files = steamlocal.stats_files(steamid, g["appid"])
                # Only files that changed around or after the last answer: reading them all takes seconds.
                new = files and files[1].stat().st_mtime > g.get("fetched_at", 0) - 86400
                got = (steamlocal.unlocked(steamid, g["appid"]) or {}) if new else {}
            except Exception:  # noqa: BLE001  no file or an odd one: keep Steam's answer
                got = {}
            if any(a["api"] in got and not a["achieved"] for a in g.get("achievements", [])):
                # Copies, because find_missed still needs the old library.
                achs = [
                    {**a, "achieved": True, "t": got[a["api"]]}
                    if a["api"] in got and not a["achieved"]
                    else a
                    for a in g["achievements"]
                ]
                g = {**g, "achievements": achs}
            out.append(g)
        return out

    def find_added(self, games: list[dict], steamid: str):
        """Games you finished that got new achievements, so they're not 100% any more."""
        if (self.lib.get("player") or {}).get("steamid") != steamid:
            return
        old = {g["appid"]: g for g in self.lib.get("games", []) if celebrate.is_perfect(g)}
        hidden = set(self.user.get("hidden", []))
        found = []
        for g in games:
            if g["appid"] not in old or g["appid"] in hidden or celebrate.is_perfect(g):
                continue
            if not alertrules.wants(self, "added", g["appid"]):
                continue
            had = {a["api"] for a in old[g["appid"]]["achievements"]}
            new = [a for a in g["achievements"] if a["api"] not in had]
            if new:
                found.append({"appid": g["appid"], "game": g["name"], "n": len(new), "told": False})
        if found:
            ids = {x["appid"] for x in found}
            rest = [x for x in self.user.get("added") or [] if x["appid"] not in ids]
            self.user["added"] = (found + rest)[:20]
            self.save_user()

    def find_missed(self, games: list[dict], steamid: str):
        """Unlocks from while Popped was closed. Only checked on the first refresh."""
        if self.missed_checked:
            return
        self.missed_checked = True
        last = self.lib.get("refreshed_at")
        if not last or (self.lib.get("player") or {}).get("steamid") != steamid:
            return  # A new library: everything would count as new.
        # Unlocks that got a popup are marked as achieved in the old library already.
        had = {
            (g["appid"], a["api"])
            for g in self.lib.get("games", [])
            for a in g.get("achievements", [])
            if a["achieved"]
        }
        quiet = set(self.user.get("no_popups", []))
        found = [
            {"appid": g["appid"], "game": g["name"], "t": a["t"], "done": celebrate.is_perfect(g)}
            | {k: a[k] for k in ("api", "name", "icon")}
            for g in games
            if g["appid"] not in quiet
            for a in g.get("achievements", [])
            # A day of room, because Steam's Web API can be behind.
            if a["achieved"] and a["t"] > last - 86400 and (g["appid"], a["api"]) not in had
        ]
        self.missed = sorted(found, key=lambda a: -a["t"])

    def _fetch_game(self, key, steamid, basic, old) -> dict:
        data = backend.steam_get(
            "ISteamUserStats/GetPlayerAchievements/v1/",
            {"key": key, "steamid": steamid, "appid": basic["appid"], "l": "english"},
        )
        ps = (data or {}).get("playerstats") or {}
        achs = ps.get("achievements") or []
        if not achs:
            # "Requested app has no stats" means nothing to hunt.
            # Any other error isn't that.
            if data is None or (
                not ps.get("success") and "no stats" not in str(ps.get("error", "")).lower()
            ):
                return {"_failed": True}
            return {**basic, "total_ach": 0}
        # The schema rarely changes: keep the old one when the count matches.
        old_meta = {a["api"]: a for a in (old or {}).get("achievements", [])}
        if (
            old_meta
            and len(old_meta) == len(achs)
            and any(v.get("icon") for v in old_meta.values())
        ):
            meta = {
                k: {
                    "displayName": v["name"],
                    "description": v["desc"],
                    "icon": v["icon"],
                    "icongray": v["icongray"],
                    "hidden": v.get("hidden"),
                }
                for k, v in old_meta.items()
            }
        else:
            schema = backend.steam_get(
                "ISteamUserStats/GetSchemaForGame/v2/",
                {"key": key, "appid": basic["appid"], "l": "english"},
            )
            meta = {
                a["name"]: a
                for a in (((schema or {}).get("game") or {}).get("availableGameStats") or {}).get(
                    "achievements", []
                )
            }
        gl = backend.steam_get(
            "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": basic["appid"]}
        )
        pcts = {
            a["name"]: float(a["percent"])
            for a in ((gl or {}).get("achievementpercentages") or {}).get("achievements", [])
        }
        if any(a["apiname"] not in pcts for a in achs):
            # Steam's other list sometimes has the rest. Otherwise keep what we had.
            more = backend.steam_get(
                "IPlayerService/GetGameAchievements/v1/",
                {"appid": basic["appid"], "language": "english"},
            )
            known = {k: v["pct"] for k, v in old_meta.items() if v.get("pct") is not None}
            for a in ((more or {}).get("response") or {}).get("achievements") or []:
                try:
                    known[a["internal_name"]] = float(a["player_percent_unlocked"])
                except (KeyError, TypeError, ValueError):
                    pass
            pcts = {**known, **pcts}
        out = []
        for a in achs:
            api = a["apiname"]
            m = meta.get(api, {})
            name = m.get("displayName") or a.get("name") or api
            desc = m.get("description") or a.get("description") or ""
            out.append(
                {
                    "api": api,
                    "name": name,
                    "desc": desc,
                    "hidden": bool(m.get("hidden")),
                    "icon": m.get("icon", ""),
                    "icongray": m.get("icongray", ""),
                    "pct": round(pcts[api], 1) if api in pcts else None,
                    "achieved": bool(a.get("achieved")),
                    "t": a.get("unlocktime") or 0,
                    "flags": flag_achievement(name, desc),
                }
            )
        return {**basic, "total_ach": len(out), "achievements": out, "fetched_at": time.time()}

    # ---------------- Wishlist ----------------
    def start_wishlist_refresh(self):
        threading.Thread(target=self._refresh_wishlist, daemon=True).start()
        return {"ok": True}

    def _refresh_wishlist(self):
        self.wishlist["running"] = True
        self.wishlist["error"] = ""
        try:
            steamid = (self.lib.get("player") or {}).get("steamid") or self.resolve_steamid()
            wl = backend.steam_get(
                "IWishlistService/GetWishlist/v1/",
                {"steamid": steamid, "key": self.settings["key"]},
            )
            items = ((wl or {}).get("response") or {}).get("items", [])
            out = []
            self.wishlist["total"] = len(items)
            # Prices change: refresh wishlist details daily.
            self._store_update([it["appid"] for it in items], max_age=86400)
            for i, it in enumerate(items, 1):
                appid = it["appid"]
                self.wishlist["done"] = i
                st = self.store.get(str(appid)) or {}
                if not st.get("ok") or not st.get("has_ach"):
                    continue
                gl = backend.steam_get(
                    "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", {"gameid": appid}
                )
                pcts = [
                    float(a["percent"])
                    for a in ((gl or {}).get("achievementpercentages") or {}).get(
                        "achievements", []
                    )
                ]
                if not pcts:
                    continue
                out.append(
                    {
                        "appid": appid,
                        "name": st.get("name", ""),
                        "header": st.get("header", ""),
                        "price": st.get("price", ""),
                        "price_initial": st.get("price_initial", ""),
                        "discount": st.get("discount", 0),
                        "total_ach": len(pcts),
                        "rarest_pct": round(min(pcts), 1),
                        "diff_pct": backend.hunt_pct(pcts, pcts),
                        "genres": st.get("genres", []),
                        "deck": st.get("deck", "unknown"),
                        "controller": st.get("controller", "none"),
                    }
                )
            self._fetch_sgdb([o["appid"] for o in out])
            self.wishlist = {"items": out, "refreshed_at": time.time()}
            backend.save_json(backend.F_WISHLIST, self.wishlist)
            try:
                self._sh_update(out)  # Median times for the wishlist.
            except Exception:  # noqa: BLE001  Steam Hunters is optional
                pass
        except Exception as e:
            self.wishlist["error"] = str(e)
        finally:
            self.wishlist["running"] = False

    def _sets_update(self, games: list[dict], max_age: float = 14 * 86400):
        """Achievement sets and archived achievements for every game.
        Asked again after 14 days, or when the achievement count changes.
        """

        def due(g):
            c = self.sets.get(str(g["appid"]))
            # Spread by appid, so not everything is due on the same day.
            return (
                not c
                or c.get("n") != g["total_ach"]
                or time.time() - c.get("at", 0) > max_age * (1 + (g["appid"] % 7) / 14)
            )

        need = [g for g in games if g.get("total_ach") and due(g)]
        if not need:
            return
        self._p("Checking achievement sets", 0, len(need))
        done = 0

        def one(g):
            return g, fetch_ach_sets(g["appid"])

        with ThreadPoolExecutor(max_workers=12) as pool:
            for g, got in pool.map(one, need):
                done += 1
                if got is not None:
                    self.sets[str(g["appid"])] = {**got, "n": g["total_ach"], "at": time.time()}
                if done % 50 == 0:
                    self._p(done=done)
        self._p(done=len(need))
        backend.save_json(backend.F_SETS, self.sets)

    def _sh_update(self, games: list[dict]):
        """Steam Hunters numbers per game (median 100% time, perfect rate, unobtainable
        achievements), every 7 to 13 days, spread by appid. Only when it's switched on."""
        import store

        if not store.sh_on(self):
            return
        now = time.time()

        def due(a: int) -> bool:
            at = ((self.store.get(str(a)) or {}).get("sh") or {}).get("at", 0)
            return now - at > (7 + a % 7) * 86400

        need = [g["appid"] for g in games if due(g["appid"])]
        if not need:
            return
        self._p("Checking Steam Hunters", 0, len(need))
        got = store.steamhunters(need)
        if not got:
            return  # Unreachable: keep the old numbers.
        for a in need:
            st = self.store.setdefault(str(a), {"at": 0})
            sh = got.get(a) or {}
            if sh.get("unobtainable"):
                old = st.get("sh") or {}
                same = old.get("unobtainable") == sh["unobtainable"] and old.get("unob")
                sh["unob"] = old["unob"] if same else store.sh_unobtainable(a)
            st["sh"] = {**sh, "at": now}
        self._p(done=len(need))
        backend.save_json(backend.F_STORE, self.store)

    def _store_update(self, appids: list[int], force: bool = False, max_age: float = 30 * 86400):
        """Store details and art paths for games that are missing or outdated."""

        def stale(a):
            x = self.store.get(str(a)) or {}
            return force or x.get("v") != STORE_V or time.time() - x.get("at", 0) > max_age

        need = [a for a in dict.fromkeys(appids) if stale(a)]
        if not need:
            return
        self._p("Fetching store details & art", 0, len(need))
        got = fetch_store_batch(need, self.settings.get("store_region", "nl"))
        for a in need:
            old = self.store.get(str(a)) or {}
            # Remember misses too, so they aren't asked every refresh.
            self.store[str(a)] = {
                **({k: old[k] for k in ("sgdb", "sh") if k in old}),
                **(got.get(a) or {"ok": False, "v": STORE_V, "at": time.time(), "assets": {}}),
            }
        self._p(done=len(need))
        backend.save_json(backend.F_STORE, self.store)

    def _fetch_sgdb(self, appids: list[int], force: bool = False):
        """With a SteamGridDB key: fill in art Steam doesn't have, plus a logo for every game."""
        key = (self.settings.get("sgdb_key") or "").strip()
        if not key:
            return
        icons = {g["appid"]: g.get("icon") for g in self.lib.get("games", [])}
        todo = []
        for a in appids:
            st = self.store.setdefault(str(a), {"at": 0})
            old = st.get("sgdb") or {}
            if not force and old and time.time() - old.get("at", 0) < 30 * 86400:
                continue
            have = st.get("assets") or {}
            kinds = [
                k
                for k, ok in (
                    ("icon", icons.get(a) or have.get("icon")),
                    ("cover", have.get("cover")),
                    ("hero", have.get("hero")),
                )
                if not ok
            ] + ["logo"]
            todo.append((a, kinds))
        if not todo:
            return
        self._p("Getting art from SteamGridDB", 0, len(todo))
        for i, (a, kinds) in enumerate(todo, 1):
            try:
                self.store[str(a)]["sgdb"] = sgdb_art(a, key, kinds)
            except PermissionError as e:
                self.progress["error"] = str(e)
                break
            self._p(done=i)
            if i % 20 == 0:
                backend.save_json(backend.F_STORE, self.store)
        backend.save_json(backend.F_STORE, self.store)

    def start_art_refresh(self):
        """Settings > Update art now: look up art for every game again."""
        if self.progress.get("running"):
            return {"ok": False, "message": "A refresh is already running."}
        self.progress = {
            "running": True,
            "stage": "Fetching art",
            "done": 0,
            "total": 0,
            "message": "",
            "error": "",
        }

        def run():
            try:
                ids = [g["appid"] for g in self.lib.get("games", [])] + [
                    w["appid"] for w in self.wishlist.get("items", [])
                ]
                self._store_update(ids, force=True)
                self._fetch_sgdb(ids, force=True)
                import artcache

                artcache.forget(ids)
                self.settings["art_v"] = int(self.settings.get("art_v") or 0) + 1
                self.save_settings()
            except Exception as e:  # noqa: BLE001
                self.progress["error"] = str(e)
            finally:
                self.progress["running"] = False
                if self.after_refresh:
                    self.after_refresh()

        threading.Thread(target=run, daemon=True).start()
        return {"ok": True}


class RefreshApi:
    """What the UI calls: refreshing."""

    _b: backend.Backend

    def refresh(self, full=False):
        return self._b.start_refresh(bool(full))

    def missed_unlocks(self):
        """What you unlocked while Popped was closed, newest first."""
        b = self._b
        return b.missed if b.settings["notify"].get("missed", True) else []

    def missed_seen(self):
        self._b.missed = []
        return True

    def added_games(self):
        """Finished games that got new achievements. Leaves out ones you finished again."""
        b = self._b
        if b.settings["alerts"]["added"] == "off" or b.settings["quiet"]:
            return []
        games = b._games_by_id
        return [
            x
            for x in b.user.get("added") or []
            if x["appid"] in games and not celebrate.is_perfect(games[x["appid"]])
        ]

    def added_seen(self):
        self._b.user["added"] = []
        self._b.save_user()
        return True

    def refresh_wishlist(self):
        return self._b.start_wishlist_refresh()

    def refresh_art(self):
        return self._b.start_art_refresh()
