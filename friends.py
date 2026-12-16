"""Friends: their games and unlocks, online status, profiles and profile lookups."""

from __future__ import annotations


import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import backend


class NoAnswer(Exception):
    """Steam didn't answer a lookup (no connection or a refused key)."""


class FriendsPart(backend.BackendPart):
    """The Backend's part for friends and profiles."""

    # ---------------- Friends ----------------
    def start_friends_refresh(self):
        if self.friend_progress["running"]:
            return {"ok": False}
        threading.Thread(target=self._refresh_friends, daemon=True).start()
        return {"ok": True}

    def _refresh_friends(self):
        fp = self.friend_progress = {
            "running": True,
            "done": 0,
            "total": 0,
            "message": "Loading friend list",
            "error": "",
        }
        try:
            key = self.settings["key"]
            steamid = (self.lib.get("player") or {}).get("steamid") or self.resolve_steamid()
            fl = backend.steam_get(
                "ISteamUser/GetFriendList/v1/",
                {"key": key, "steamid": steamid, "relationship": "friend"},
            )
            ids = [f["steamid"] for f in ((fl or {}).get("friendslist") or {}).get("friends", [])]
            if not ids:
                fp["error"] = "No friends found. Your friends list may be private."
                return
            summaries = {}
            for i in range(0, len(ids), 100):
                ps = backend.steam_get(
                    "ISteamUser/GetPlayerSummaries/v2/",
                    {"key": key, "steamids": ",".join(ids[i : i + 100])},
                )
                for p in ((ps or {}).get("response") or {}).get("players", []):
                    summaries[p["steamid"]] = p
            mine = {g["appid"]: g for g in self.lib.get("games", [])}
            max_f = int(self.settings["friends"]["max_friends"])
            # Every friend, with details for the most recently online.
            everyone = [self._friend_basic(summaries.get(fid, {"steamid": fid})) for fid in ids]
            ids.sort(key=lambda s: -(summaries.get(s, {}).get("lastlogoff") or 0))
            ids = ids[:max_f]
            fp["total"] = len(ids)
            friends = []
            for i, fid in enumerate(ids, 1):
                s = summaries.get(fid, {})
                fp.update(done=i, message=s.get("personaname", ""))
                friends.append(self._friend_details(fid, s, mine))
            self.friends = {"friends": friends, "all": everyone, "refreshed_at": time.time()}
            backend.save_json(backend.F_FRIENDS, self.friends)
        except Exception as e:
            fp["error"] = str(e)
        finally:
            fp["running"] = False

    def friend_game(self, appid: int) -> list[dict]:
        """Friends who own this game, with their progress."""
        g = self._games_by_id.get(appid)
        if not g:
            return []
        key = self.settings["key"]
        mine = {a["api"] for a in g["achievements"] if a["achieved"]}
        names = {a["api"]: a for a in g["achievements"]}
        out, changed = [], False
        for f in self.friends.get("friends", []):
            if appid not in f.get("owned", []):
                continue
            got = f["games"].get(str(appid))
            if got is None and key:
                pa = backend.steam_get(
                    "ISteamUserStats/GetPlayerAchievements/v1/",
                    {"key": key, "steamid": f["steamid"], "appid": appid},
                )
                achs = (((pa or {}).get("playerstats") or {}).get("achievements")) or []
                got = [a["apiname"] for a in achs if a.get("achieved")]
                f["games"][str(appid)] = got
                changed = True
            got = set(got or [])
            theirs_only = [
                {"name": names[a]["name"], "icon": names[a]["icon"], "pct": names[a]["pct"]}
                for a in got - mine
                if a in names
            ]
            out.append(
                {
                    "steamid": f["steamid"],
                    "name": f["name"],
                    "avatar": f["avatar"],
                    "url": f["url"],
                    "got": sorted(got),
                    "unlocked": len(got),
                    "total": g["total_ach"],
                    "pct": round(100 * len(got) / g["total_ach"], 1) if g["total_ach"] else 0,
                    "they_have": sorted(theirs_only, key=lambda x: -(x["pct"] or 0)),
                }
            )
        if changed:
            backend.save_json(backend.F_FRIENDS, self.friends)
        return sorted(out, key=lambda x: -x["pct"])

    def leaderboard(self) -> dict:
        mine = self._games_by_id
        rows = []
        me = self.lib.get("player") or {}

        def stats_for(game_map: dict[str, list]) -> dict:
            pcts, perfect, ach = [], 0, 0
            for appid, got in game_map.items():
                g = mine.get(int(appid))
                if not g or not g["total_ach"]:
                    continue
                n = len(got)
                pcts.append(n / g["total_ach"] * 100)
                perfect += n >= g["total_ach"]
                ach += n
            return {
                "games": len(pcts),
                "avg": round(sum(pcts) / len(pcts), 1) if pcts else 0,
                "perfect": perfect,
                "achievements": ach,
            }

        for f in self.friends.get("friends", []):
            if f.get("private") or not f["games"]:
                continue
            mine_same = {
                a: [x["api"] for x in mine[int(a)]["achievements"] if x["achieved"]]
                for a in f["games"]
                if int(a) in mine
            }
            rows.append(
                {
                    "steamid": f["steamid"],
                    "name": f["name"],
                    "avatar": f["avatar"],
                    "url": f["url"],
                    "them": stats_for(f["games"]),
                    "you": stats_for(mine_same),
                }
            )
        private = sum(1 for f in self.friends.get("friends", []) if f.get("private"))
        return {
            "me": {"name": me.get("name"), "avatar": me.get("avatar")},
            "rows": rows,
            "private": private,
            "refreshed_at": self.friends.get("refreshed_at"),
        }

    # ---------------- Friends: details, live status, profiles, activity ----------------
    PERSONA = {0: "offline", 1: "online", 2: "busy", 3: "away", 4: "away", 5: "online", 6: "online"}

    @staticmethod
    def _friend_basic(p: dict) -> dict:
        return {
            "steamid": p.get("steamid"),
            "name": p.get("personaname", "Friend"),
            "avatar": p.get("avatarmedium", ""),
            "avatar_full": p.get("avatarfull", ""),
            "url": p.get("profileurl", ""),
            "lastlogoff": p.get("lastlogoff", 0),
        }

    def _friend_achs(self, fid: str, appid: int, english: bool = False) -> list[dict] | None:
        params = {"key": self.settings["key"], "steamid": fid, "appid": appid}
        if english:
            params["l"] = "english"
        pa = backend.steam_get("ISteamUserStats/GetPlayerAchievements/v1/", params)
        achs = ((pa or {}).get("playerstats") or {}).get("achievements")
        return achs if isinstance(achs, list) else None

    def _friend_details(self, fid: str, summary: dict, mine: dict) -> dict:
        """Shared games and unlocked achievements of one friend."""
        key = self.settings["key"]
        max_g = int(self.settings["friends"]["max_shared_games"])
        og = backend.steam_get(
            "IPlayerService/GetOwnedGames/v1/",
            {"key": key, "steamid": fid, "include_played_free_games": 1},
        )
        owned = (
            [g["appid"] for g in ((og or {}).get("response") or {}).get("games", [])] if og else []
        )
        shared = sorted((a for a in owned if a in mine), key=lambda a: -mine[a]["playtime_h"])
        games, unlocks = {}, []
        with ThreadPoolExecutor(max_workers=8) as pool:
            for appid, achs in zip(
                shared[:max_g], pool.map(lambda a: self._friend_achs(fid, a), shared[:max_g])
            ):
                if achs:
                    got = [a for a in achs if a.get("achieved")]
                    games[str(appid)] = [a["apiname"] for a in got]
                    unlocks += [
                        [appid, a["apiname"], a.get("unlocktime") or 0]
                        for a in got
                        if a.get("unlocktime")
                    ]
        unlocks.sort(key=lambda u: -u[2])
        return {
            **self._friend_basic({**summary, "steamid": fid}),
            "private": not owned,
            "owned": shared,
            "owned_all": owned,  # Every appid they own.
            "owned_count": len(owned),
            "games": games,
            "unlocks": unlocks[:200],
            "at": time.time(),
        }

    def friend_status(self, force: bool = False) -> dict[str, dict]:
        """Online status of every friend, cached for 2 minutes."""
        c = getattr(self, "_fstatus", None)
        if c and not force and time.time() - c["at"] < 120:
            return c["data"]
        ids = [f["steamid"] for f in (self.friends.get("all") or self.friends.get("friends") or [])]
        key = self.settings.get("key")
        if not ids or not key:
            return {}
        data = {}
        for i in range(0, len(ids), 100):
            ps = backend.steam_get(
                "ISteamUser/GetPlayerSummaries/v2/",
                {"key": key, "steamids": ",".join(ids[i : i + 100])},
            )
            for p in ((ps or {}).get("response") or {}).get("players", []):
                data[p["steamid"]] = self._presence(p)
        self._fstatus = {"at": time.time(), "data": data}
        return data

    def _presence(self, p: dict) -> dict:
        game = (
            {"appid": int(p["gameid"]), "name": p.get("gameextrainfo") or ""}
            if str(p.get("gameid", "")).isdigit()
            else None
        )
        g = self._games_by_id.get(game["appid"]) if game else None
        if game and g:
            game["name"] = g["name"]  # Your own name for it, if you gave it one.
        return {
            **self._friend_basic(p),
            "state": "ingame" if game else self.PERSONA.get(p.get("personastate", 0), "offline"),
            "game": game,
            "created": p.get("timecreated"),
            "country": p.get("loccountrycode", ""),
            "public": p.get("communityvisibilitystate") == 3,
        }

    def _board_stats(self, game_map: dict) -> dict:
        pcts, perfect, ach = [], 0, 0
        for appid, got in game_map.items():
            g = self._games_by_id.get(int(appid))
            if not g or not g["total_ach"]:
                continue
            n = len(got)
            pcts.append(n / g["total_ach"] * 100)
            perfect += n >= g["total_ach"]
            ach += n
        return {
            "games": len(pcts),
            "avg": round(sum(pcts) / len(pcts), 1) if pcts else 0,
            "perfect": perfect,
            "achievements": ach,
        }

    def friends_list(self, force_status: bool = False) -> dict:
        """Every friend with their status, plus head-to-head numbers."""
        st = self.friend_status(force_status)
        stored = {f["steamid"]: f for f in self.friends.get("friends", [])}
        everyone = self.friends.get("all") or list(stored.values())
        out = []
        for a in everyone:
            sid = a["steamid"]
            s, f = st.get(sid) or {}, stored.get(sid)
            them = you = None
            if f and not f.get("private") and f.get("games"):
                mine_same = {
                    k: [
                        x["api"] for x in self._games_by_id[int(k)]["achievements"] if x["achieved"]
                    ]
                    for k in f["games"]
                    if int(k) in self._games_by_id
                }
                them, you = self._board_stats(f["games"]), self._board_stats(mine_same)
            out.append(
                {
                    "steamid": sid,
                    "name": s.get("name") or a.get("name"),
                    "avatar": s.get("avatar") or a.get("avatar"),
                    "state": s.get("state", "offline"),
                    "game": s.get("game"),
                    "lastlogoff": s.get("lastlogoff") or a.get("lastlogoff") or 0,
                    "shared": len(f["owned"]) if f else None,
                    "private": f.get("private") if f else None,
                    "them": them,
                    "you": you,
                }
            )
        me = self.lib.get("player") or {}
        return {
            "me": {"name": me.get("name"), "avatar": me.get("avatar")},
            "friends": out,
            "refreshed_at": self.friends.get("refreshed_at"),
            "status_at": (getattr(self, "_fstatus", None) or {}).get("at"),
        }

    def friend_profile(self, sid: str) -> dict | None:
        """One friend's page: status, head-to-head, showcase and recent unlocks."""
        sid = str(sid)
        key = self.settings.get("key")
        stored = next((f for f in self.friends.get("friends", []) if f["steamid"] == sid), None)
        known = next((f for f in (self.friends.get("all") or []) if f["steamid"] == sid), None)
        if not (stored or known) or not key:
            return None
        pres = self.friend_status().get(sid)
        if not pres:
            ps = backend.steam_get(
                "ISteamUser/GetPlayerSummaries/v2/", {"key": key, "steamids": sid}
            )
            pl = ((ps or {}).get("response") or {}).get("players") or []
            pres = (
                self._presence(pl[0])
                if pl
                else {**(known or stored or {}), "state": "offline", "game": None}
            )
        if not stored or time.time() - stored.get("at", 0) > 3 * 86400 or "unlocks" not in stored:
            # Not loaded by the last refresh: load this one now.
            fresh = self._friend_details(
                sid,
                {
                    "personaname": pres.get("name"),
                    "avatarmedium": pres.get("avatar"),
                    "avatarfull": pres.get("avatar_full"),
                    "profileurl": pres.get("url"),
                    "lastlogoff": pres.get("lastlogoff"),
                },
                self._games_by_id,
            )
            lst = [f for f in self.friends.get("friends", []) if f["steamid"] != sid] + [fresh]
            self.friends["friends"] = lst
            backend.save_json(backend.F_FRIENDS, self.friends)
            stored = fresh
        out = self._profile_view(sid, pres, stored)
        out["level"] = self._steam_level(sid)
        return out

    def _steam_level(self, sid: str):
        """A player's Steam level, cached for 6 hours. None for private profiles."""
        cache = self.__dict__.setdefault("_levels", {})
        hit = cache.get(sid)
        if hit and time.time() - hit[0] < 6 * 3600:
            return hit[1]
        lv = backend.steam_get(
            "IPlayerService/GetSteamLevel/v1/", {"key": self.settings["key"], "steamid": sid}
        )
        level = ((lv or {}).get("response") or {}).get("player_level")
        if lv is not None:
            cache[sid] = (time.time(), level)
        return level

    def _profile_view(self, sid: str, pres: dict, stored: dict) -> dict:
        mine = self._games_by_id
        shared = []
        for appid in stored.get("owned", []):
            g = mine.get(appid)
            if not g:
                continue
            got = stored["games"].get(str(appid))
            you_n = sum(a["achieved"] for a in g["achievements"])
            shared.append(
                {
                    "appid": appid,
                    "name": g["name"],
                    "total": g["total_ach"],
                    "you": you_n,
                    "them": len(got) if got is not None else None,
                    "icon": g.get("icon", ""),
                }
            )
        shared.sort(key=lambda x: (-(max(x["you"], x["them"] or 0) / (x["total"] or 1)), x["name"]))
        perfect = [x for x in shared if x["them"] is not None and x["them"] >= x["total"]]
        rare = []
        for appid, apis in stored.get("games", {}).items():
            g = mine.get(int(appid))
            if not g:
                continue
            meta = {a["api"]: a for a in g["achievements"]}
            rare += [
                {
                    "appid": g["appid"],
                    "game": g["name"],
                    "name": meta[a]["name"],
                    "icon": meta[a]["icon"],
                    "pct": meta[a]["pct"],
                }
                for a in apis
                if a in meta and meta[a]["pct"] is not None
            ]
        rare.sort(key=lambda x: x["pct"])
        recent, feed = self._friend_recent(sid), []
        for appid, api, t in stored.get("unlocks", [])[:60]:
            g = mine.get(appid)
            m = next((a for a in g["achievements"] if a["api"] == api), None) if g else None
            if m and g:
                feed.append(
                    {
                        "appid": appid,
                        "game": g["name"],
                        "name": m["name"],
                        "desc": m["desc"],
                        "icon": m["icon"],
                        "pct": m["pct"],
                        "t": t,
                        "owned": True,
                    }
                )
        for r in recent:
            feed += r.pop("unlocks", [])
        seen, uniq = set(), []
        for u in sorted(feed, key=lambda u: -u["t"]):
            k = (u["appid"], u["name"])
            if k not in seen:
                seen.add(k)
                uniq.append(u)
        mine_same = {
            k: [x["api"] for x in mine[int(k)]["achievements"] if x["achieved"]]
            for k in stored.get("games", {})
            if int(k) in mine
        }
        return {
            "steamid": sid,
            "presence": pres,
            "private": stored.get("private"),
            "owned_count": stored.get("owned_count"),
            "them": self._board_stats(stored.get("games", {})),
            "you": self._board_stats(mine_same),
            "me": {
                "name": (self.lib.get("player") or {}).get("name"),
                "avatar": (self.lib.get("player") or {}).get("avatar"),
            },
            "shared": shared,
            "perfect": perfect,
            "rarest": rare[:12],
            "recent": recent,
            "unlocks": uniq[:40],
            "loaded_at": stored.get("at"),
        }

    # ---------------- any public Steam profile ----------------
    def resolve_profile(self, query: str) -> str | None:
        """A SteamID64 from a profile link, custom URL name or SteamID64."""
        q = (query or "").strip().rstrip("/")
        m = re.search(r"steamcommunity\.com/(id|profiles)/([^/?#]+)", q)
        if m:
            kind, q = m.groups()
            if kind == "profiles" and re.fullmatch(r"7656\d{13}", q):
                return q
        if re.fullmatch(r"7656\d{13}", q):
            return q
        if not re.fullmatch(r"[\w.-]{2,64}", q):
            return None
        data = backend.steam_get(
            "ISteamUser/ResolveVanityURL/v1/", {"key": self.settings["key"], "vanityurl": q}
        )
        if data is None:
            raise NoAnswer
        r = data.get("response") or {}
        return r.get("steamid") if r.get("success") == 1 else None

    def player_profile(self, query: str) -> dict:
        """Looks up any public Steam profile to compare with yours."""
        if not self.settings.get("key"):
            return {"error": "Add your Steam Web API key first."}
        try:
            sid = self.resolve_profile(query)
        except NoAnswer:
            return {"error": "Steam didn't answer. Check your API key, or try again in a bit."}
        if not sid:
            return {
                "error": "This Steam profile wasn't found. Paste a profile link, custom URL name or SteamID64."
            }
        if sid == (self.lib.get("player") or {}).get("steamid"):
            return {"redirect": "#/me"}
        if any(
            f["steamid"] == sid
            for f in (self.friends.get("all") or self.friends.get("friends") or [])
        ):
            return {"redirect": f"#/friend/{sid}"}
        cache = self.__dict__.setdefault("_players", {})
        hit = cache.get(sid)
        ps = backend.steam_get(
            "ISteamUser/GetPlayerSummaries/v2/", {"key": self.settings["key"], "steamids": sid}
        )
        pl = ((ps or {}).get("response") or {}).get("players") or []
        if not pl:
            return {"error": "Something went wrong when loading this profile."}
        pres = self._presence(pl[0])
        if pl[0].get("communityvisibilitystate") != 3:
            return {
                "steamid": sid,
                "presence": pres,
                "private": True,
                "stranger": True,
                "shared": [],
                "perfect": [],
                "rarest": [],
                "recent": [],
                "unlocks": [],
                "them": self._board_stats({}),
                "you": self._board_stats({}),
                "me": {},
            }
        if not hit or time.time() - hit["at"] > 1800:
            hit = cache[sid] = {
                "at": time.time(),
                "details": self._friend_details(sid, pl[0], self._games_by_id),
            }
        out = self._profile_view(sid, pres, hit["details"])
        out.update(stranger=True, level=self._steam_level(sid))
        return out

    def _friend_recent(self, sid: str) -> list[dict]:
        """Their games from the last 2 weeks with progress, cached for 10 minutes."""
        cache = self.__dict__.setdefault("_frecent", {})
        hit = cache.get(sid)
        if hit and time.time() - hit["at"] < 600:
            return json.loads(json.dumps(hit["data"]))
        key = self.settings["key"]
        rp = backend.steam_get(
            "IPlayerService/GetRecentlyPlayedGames/v1/", {"key": key, "steamid": sid, "count": 6}
        )
        games = ((rp or {}).get("response") or {}).get("games") or []

        def one(g):
            appid = g["appid"]
            achs = self._friend_achs(sid, appid, english=True) or []
            mine = self._games_by_id.get(appid)
            meta = {a["api"]: a for a in (mine or {}).get("achievements", [])}
            got = [a for a in achs if a.get("achieved")]
            icon = (
                f"https://media.steampowered.com/steamcommunity/public/images/apps/{appid}/{g['img_icon_url']}.jpg"
                if g.get("img_icon_url")
                else ""
            )
            unl = [
                {
                    "appid": appid,
                    "game": (mine or g).get("name", ""),
                    "name": meta.get(a["apiname"], {}).get("name") or a.get("name") or a["apiname"],
                    "desc": meta.get(a["apiname"], {}).get("desc") or a.get("description", ""),
                    "icon": meta.get(a["apiname"], {}).get("icon", ""),
                    "game_icon": icon,
                    "pct": meta.get(a["apiname"], {}).get("pct"),
                    "t": a.get("unlocktime") or 0,
                    "owned": bool(mine),
                }
                for a in got
                if a.get("unlocktime")
            ]
            return {
                "appid": appid,
                "name": g.get("name", ""),
                "icon": icon,
                "hours_2w": round(g.get("playtime_2weeks", 0) / 60, 1),
                "hours": round(g.get("playtime_forever", 0) / 60, 1),
                "unlocked": len(got),
                "total": len(achs),
                "owned": bool(mine),
                "unlocks": sorted(unl, key=lambda u: -u["t"])[:15],
            }

        with ThreadPoolExecutor(max_workers=6) as pool:
            data = list(pool.map(one, games))
        cache[sid] = {"at": time.time(), "data": data}
        return json.loads(json.dumps(data))

    def friends_owning(self, appid: int) -> dict:
        """Store page: friends who own a game and how far they got."""
        appid = int(appid)
        cache = self.__dict__.setdefault("_fown", {})
        hit = cache.get(appid)
        if hit and time.time() - hit["at"] < 600:
            return hit["data"]
        fr = self.friends.get("friends", [])
        known = [f for f in fr if "owned_all" in f]
        owners = [f for f in known if appid in f["owned_all"]]
        mine = self._games_by_id.get(appid)

        def one(f):
            got = f["games"].get(str(appid))
            total = mine["total_ach"] if mine else None
            if got is None:
                achs = self._friend_achs(f["steamid"], appid) or []
                got, total = [a["apiname"] for a in achs if a.get("achieved")], len(achs) or total
            return {
                "steamid": f["steamid"],
                "name": f["name"],
                "avatar": f["avatar"],
                "unlocked": len(got),
                "total": total,
                "pct": round(100 * len(got) / total, 1) if total else None,
            }

        with ThreadPoolExecutor(max_workers=8) as pool:
            rows = list(pool.map(one, owners[:16]))
        rows.sort(key=lambda r: -(r["pct"] or 0))
        data = {
            "friends": rows,
            "more": max(0, len(owners) - 16),
            "checked": len(known),
            "total": len(fr),
            "needs_refresh": bool(fr) and not known,
        }
        cache[appid] = {"at": time.time(), "data": data}
        return data

    def friends_activity(self) -> dict:
        """Home: friends playing right now and their recent unlocks in your games."""
        st = self.friend_status()
        ingame = sorted(
            (s for s in st.values() if s.get("state") == "ingame"), key=lambda s: s["name"].lower()
        )
        mine, feed = self._games_by_id, []
        cutoff = time.time() - 14 * 86400
        for f in self.friends.get("friends", []):
            for appid, api, t in f.get("unlocks", [])[:40]:
                if t < cutoff:
                    break
                g = mine.get(appid)
                m = next((a for a in g["achievements"] if a["api"] == api), None) if g else None
                if m and g:
                    feed.append(
                        {
                            "steamid": f["steamid"],
                            "friend": f["name"],
                            "avatar": f["avatar"],
                            "appid": appid,
                            "game": g["name"],
                            "name": m["name"],
                            "icon": m["icon"],
                            "pct": m["pct"],
                            "t": t,
                            "you_have": m["achieved"],
                        }
                    )
        feed.sort(key=lambda u: -u["t"])
        return {
            "ingame": [
                {
                    "steamid": s["steamid"],
                    "name": s["name"],
                    "avatar": s["avatar"],
                    "game": s["game"],
                    "owned": bool(s["game"] and s["game"]["appid"] in mine),
                }
                for s in ingame
            ],
            "unlocks": feed[:12],
            "has_friends": bool(self.friends.get("friends") or self.friends.get("all")),
        }


class FriendsApi:
    """What the UI calls: friends and profiles."""

    _b: backend.Backend

    def friends_list(self, force_status=False):
        return self._b.friends_list(bool(force_status))

    def friend_profile(self, steamid):
        return self._b.friend_profile(str(steamid))

    def community_profile(self, steamid, force=False):
        """The public profile page's background, frame, summary, counts, friends and comments."""
        import userprofile

        sid = str(steamid or (self._b.lib.get("player") or {}).get("steamid") or "")
        return (
            userprofile.community(sid, bool(force)) if sid.isdigit() else {"error": "No profile."}
        )

    def steamhunters_user(self, steamid=None):
        """Steam Hunters numbers for a profile, or None when that's switched off."""
        import userprofile

        sid = str(steamid or (self._b.lib.get("player") or {}).get("steamid") or "")
        if not sid.isdigit() or not self._b.settings.get("steamhunters", True):
            return None
        return userprofile.steamhunters_user(sid)

    def recent_activity(self, steamid=None):
        import userprofile

        sid = str(steamid or (self._b.lib.get("player") or {}).get("steamid") or "")
        if not sid.isdigit() or not self._b.settings.get("key"):
            return {"games": [], "hours_2w": 0}
        return userprofile.recent_activity(self._b, sid)

    def save_showcases(self, order, favorite=None):
        """Which showcases your profile shows, their order and your favourite game."""
        import userprofile

        self._b.user["showcases"] = [x for x in (order or []) if x in userprofile.SHOWCASES]
        if favorite is not None:
            self._b.user["favorite_game"] = int(favorite) if str(favorite).isdigit() else None
        self._b.save_user()
        return {"ok": True}

    def friends_activity(self):
        return self._b.friends_activity()

    def friends_for_game(self, appid):
        return self._b.friend_game(int(appid))

    # Your profile.
    def me_overview(self):
        import userprofile as prof

        return prof.overview(self._b)

    def me_badges(self, force=False):
        import userprofile as prof

        return prof.badges(self._b, bool(force))

    def me_history(self, q="", appid=None, month="", offset=0):
        import userprofile as prof

        return prof.history(
            self._b, q or "", int(appid) if appid else None, month or "", int(offset or 0)
        )

    def me_year(self, year=None):
        import userprofile as prof

        return prof.year_review(self._b, year)

    def friends(self):
        return self._b.leaderboard()

    def refresh_friends(self):
        return self._b.start_friends_refresh()

    def player_profile(self, query):
        return self._b.player_profile(str(query))

    def resolve_profile(self, query):
        try:
            sid = self._b.resolve_profile(str(query)) if self._b.settings.get("key") else None
        except NoAnswer:
            sid = None
        return {"steamid": sid}
