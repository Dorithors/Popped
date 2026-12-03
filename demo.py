"""Demo mode: fake Steam / store / Steam Hunters responses so you can try the app without an API key.
Run:  python popped.py --demo    (data goes to ./data-demo, your real data is untouched)

Your library, achievements, friends and times are made up. Art is real: the demo games use real
appids, so covers, heroes, logos and game icons come from Steam (no key needed), and each demo
achievement borrows a real icon from that game's highlighted achievements on the Steam store.
"""
from __future__ import annotations

import random
import time as _time

import backend

R = random.Random(42)
NOW = int(_time.time())

# (appid, name, genres, developer, deck, controller)
GAMES = [
    (620, "Portal 2", ["Action", "Adventure"], "Valve", "verified", "full"),
    (504230, "Celeste", ["Action", "Adventure", "Indie"], "Maddy Makes Games", "verified", "full"),
    (367520, "Hollow Knight", ["Action", "Adventure", "Indie"], "Team Cherry", "verified", "full"),
    (413150, "Stardew Valley", ["Indie", "RPG", "Simulation"], "ConcernedApe", "verified", "full"),
    (1145360, "Hades", ["Action", "Indie", "RPG"], "Supergiant Games", "verified", "full"),
    (304430, "INSIDE", ["Adventure", "Indie"], "Playdead", "verified", "full"),
    (48000, "LIMBO", ["Adventure", "Indie"], "Playdead", "verified", "full"),
    (837470, "Untitled Goose Game", ["Casual", "Indie", "Puzzle"], "House House", "verified", "full"),
    (1055540, "A Short Hike", ["Adventure", "Indie"], "adamgryu", "verified", "full"),
    (1049410, "Superliminal", ["Adventure", "Indie", "Puzzle"], "Pillow Castle", "playable", "partial"),
    (35140, "Batman: Arkham Asylum Game of the Year Edition", ["Action", "Adventure"], "Rocksteady Studios", "playable", "full"),
    (205100, "Dishonored", ["Action", "Adventure"], "Arkane Studios", "verified", "full"),
    (387290, "Ori and the Blind Forest: Definitive Edition", ["Action", "Adventure", "Indie"], "Moon Studios", "verified", "full"),
    (268910, "Cuphead", ["Action", "Indie"], "Studio MDHR", "verified", "full"),
    (646570, "Slay the Spire", ["Indie", "Strategy"], "Mega Crit", "verified", "partial"),
    (105600, "Terraria", ["Action", "Adventure", "Indie", "RPG"], "Re-Logic", "verified", "full"),
    (379720, "DOOM", ["Action"], "id Software", "verified", "full"),
    (383870, "Firewatch", ["Adventure", "Indie"], "Campo Santo", "verified", "full"),
    (501300, "What Remains of Edith Finch", ["Adventure", "Indie"], "Giant Sparrow", "verified", "full"),
    (683320, "GRIS", ["Adventure", "Indie"], "Nomada Studio", "verified", "full"),
    (460950, "Katana ZERO", ["Action", "Indie"], "Askiisoft", "verified", "full"),
    (588650, "Dead Cells", ["Action", "Indie"], "Motion Twin", "verified", "full"),
    (391540, "Undertale", ["Indie", "RPG"], "tobyfox", "verified", "partial"),
    (972660, "Spiritfarer", ["Adventure", "Indie", "Simulation"], "Thunder Lotus Games", "verified", "full"),
    (1135690, "Unpacking", ["Casual", "Indie", "Puzzle"], "Witch Beam", "verified", "full"),
    (219150, "Hotline Miami", ["Action", "Indie"], "Dennaton Games", "verified", "full"),
    (40800, "Super Meat Boy", ["Action", "Indie"], "Team Meat", "playable", "full"),
    (653530, "Return of the Obra Dinn", ["Adventure", "Indie", "Puzzle"], "Lucas Pope", "verified", "none"),
    (753640, "Outer Wilds", ["Adventure", "Indie"], "Mobius Digital", "verified", "full"),
    (264710, "Subnautica", ["Adventure", "Indie", "Simulation"], "Unknown Worlds", "playable", "partial"),
    (1703340, "The Stanley Parable: Ultra Deluxe", ["Adventure", "Indie"], "Crows Crows Crows", "verified", "full"),
    (239030, "Papers, Please", ["Indie", "Simulation"], "Lucas Pope", "playable", "none"),
    (553420, "TUNIC", ["Action", "Adventure", "Indie"], "Andrew Shouldice", "verified", "full"),
    (1092790, "Inscryption", ["Adventure", "Indie", "Strategy"], "Daniel Mullins Games", "verified", "partial"),
    (1533420, "Neon White", ["Action", "Indie"], "Angel Matrix", "verified", "full"),
    (1313140, "Cult of the Lamb", ["Action", "Adventure", "Indie"], "Massive Monster", "verified", "full"),
    (1794680, "Vampire Survivors", ["Action", "Casual", "Indie", "RPG"], "poncle", "verified", "full"),
    (287980, "Mini Metro", ["Indie", "Simulation", "Strategy"], "Dinosaur Polo Club", "verified", "none"),
    (736260, "Baba Is You", ["Indie", "Puzzle"], "Hempuli Oy", "verified", "full"),
    (1942280, "Brotato", ["Action", "Indie", "RPG"], "Blobfish", "verified", "full"),
    (550, "Left 4 Dead 2", ["Action"], "Valve", "verified", "full"),
    (252950, "Rocket League", ["Action", "Racing", "Sports"], "Psyonix", "unsupported", "full"),
]
NO_ACH = [(4000, "Garry's Mod"), (730, "Counter-Strike 2 (no achievements in demo)")]
WISH = [(1245620, "ELDEN RING", ["Action", "RPG"], 59.99, 40), (2379780, "Balatro", ["Indie", "Strategy"], 14.99, 0),
        (1966720, "Lethal Company", ["Action", "Indie"], 9.75, 0), (1145350, "Hades II", ["Action", "Indie", "RPG"], 29.50, 15),
        (1426210, "It Takes Two", ["Action", "Adventure"], 39.99, 75), (1086940, "Baldur's Gate 3", ["Adventure", "RPG", "Strategy"], 59.99, 0)]

ACH_NAMES = [
    ("Getting Started", "Complete the tutorial."), ("First Blood", "Defeat your first enemy."),
    ("Explorer", "Discover 10 hidden areas."), ("Collector", "Find every collectible in Chapter 2."),
    ("Untouchable", "Beat a boss without taking damage."), ("Speed Demon", "Finish the game in under 2 hours."),
    ("Veteran", "Complete the game on Hard difficulty."), ("Better Together", "Win 10 online matches with a friend."),
    ("Dedicated", "Defeat 1,000 enemies."), ("Night Owl", "Play for an hour after midnight."),
    ("Master of Arms", "Upgrade every weapon."), ("Pacifist", "Finish a level without killing anyone."),
    ("Completionist", "Unlock all endings."), ("Curious", "Read every note."), ("Lucky", "Win a coin toss 5 times in a row."),
    ("Sharpshooter", "Land 50 headshots."), ("Survivor", "Survive 20 waves."), ("Fashionable", "Unlock every outfit."),
    ("Legend", "Reach level 50."), ("Friendly", "Help another player in co-op."), ("The End", "Finish the story."),
    ("Chapter One", "Finish chapter 1."), ("Chapter Two", "Finish chapter 2."), ("Chapter Three", "Finish chapter 3."),
]

ACCOUNTS = {}


def _game_data():
    out = {}
    for i, (appid, name, genres, dev, deck, ctrl) in enumerate(GAMES):
        tot = R.choice([12, 15, 20, 24, 30, 35, 40, 50, 64])
        r = R.random()
        got = tot if r < 0.18 else 0 if r < 0.30 else int(tot * R.uniform(.15, .97))
        achs = []
        for j in range(tot):
            n, d = ACH_NAMES[j % len(ACH_NAMES)]
            if j >= len(ACH_NAMES):
                n = f"{n} II"
            pct = round(max(0.1, 88 * (0.9 ** j) * R.uniform(.5, 1.2)), 1)
            achs.append({"api": f"ACH_{j}", "name": n, "desc": d, "pct": pct, "got": j < got,
                         "t": NOW - R.randint(0, 420 * 86400) if j < got else 0})
        out[appid] = {"name": name, "genres": genres, "dev": dev, "deck": deck, "ctrl": ctrl, "achs": achs,
                      "play": R.randint(60, 6000) if got else R.randint(0, 40),
                      "last": NOW - R.randint(0, 300 * 86400) if got else 0,
                      "h100": round(R.choice([3, 5, 8, 12, 18, 25, 40, 70, 120]) * R.uniform(.8, 1.2), 1) if i % 9 else None}
    # make the 3 most recent clearly recent
    for appid in (1145360, 553420, 646570):
        out[appid]["last"] = NOW - R.randint(3600, 4 * 86400)
    return out


DB = _game_data()


def fake_steam_get(path, params):
    a = params.get("appid") or params.get("gameid")
    if "ResolveVanity" in path:
        return {"response": {"success": 1, "steamid": "76561190000000001"}}
    if "GetPlayerSummaries" in path:
        ids = str(params.get("steamids", "")).split(",")
        players = []
        for sid in ids:
            if sid == "76561190000000001":
                players.append({"steamid": sid, "personaname": "You (demo)", "avatarfull": "", "profileurl": ""})
            else:
                k = int(sid[-2:])
                pl = {"steamid": sid, "personaname": FRIEND_NAMES[k % len(FRIEND_NAMES)], "avatarmedium": "", "avatarfull": "",
                      "lastlogoff": NOW - k * 3600, "personastate": [1, 0, 3, 1, 0, 0, 1, 0, 2, 0][k % 10],
                      "timecreated": NOW - (4 + k) * 365 * 86400, "communityvisibilitystate": 3}
                if k in (2, 6):   # two friends are in a game right now
                    gid = list(DB)[k * 3 % len(DB)]
                    pl.update(gameid=str(gid), gameextrainfo=DB[gid]["name"])
                players.append(pl)
        return {"response": {"players": players}}
    if "GetOwnedGames" in path:
        sid = params.get("steamid")
        if sid != "76561190000000001":
            k = int(sid[-2:])
            if k == 5:
                return {"response": {}}  # private friend
            rr = random.Random(k)
            return {"response": {"games": [{"appid": x} for x in rr.sample(list(DB), 18)]}}
        games = [{"appid": k, "name": v["name"], "playtime_forever": v["play"], "rtime_last_played": v["last"]}
                 for k, v in DB.items()]
        games += [{"appid": k, "name": n, "playtime_forever": 300, "rtime_last_played": NOW - 9 * 86400} for k, n in NO_ACH]
        return {"response": {"games": games}}
    if "GetRecentlyPlayed" in path and params.get("steamid") != "76561190000000001":
        rr = random.Random(int(str(params.get("steamid"))[-2:]))
        return {"response": {"games": [{"appid": k, "name": DB[k]["name"], "playtime_2weeks": rr.randint(30, 900),
                                        "playtime_forever": rr.randint(600, 9000), "img_icon_url": ""} for k in rr.sample(list(DB), 3)]}}
    if "GetRecentlyPlayed" in path:
        rec = sorted(DB.items(), key=lambda kv: -kv[1]["last"])[:3]
        return {"response": {"games": [{"appid": k, "name": v["name"]} for k, v in rec]}}
    if "GetPlayerAchievements" in path:
        if a not in DB:
            return {"_error": 400, "playerstats": {"error": "Requested app has no stats"}}
        sid = params.get("steamid")
        g = DB[a]
        if sid and sid != "76561190000000001":
            rr = random.Random(int(sid[-2:]) * 7 + a)
            cut = rr.randint(0, len(g["achs"]))
            return {"playerstats": {"achievements": [{"apiname": x["api"], "achieved": int(i < cut), "name": x["name"], "description": x["desc"],
                                                      "unlocktime": NOW - rr.randint(0, 60 * 86400) if i < cut else 0} for i, x in enumerate(g["achs"])]}}
        return {"playerstats": {"achievements": [{"apiname": x["api"], "achieved": int(x["got"]), "unlocktime": x["t"]} for x in g["achs"]]}}
    if "GetSchemaForGame" in path:
        g = DB.get(a)
        if not g:
            return {}
        icons = real_achievement_icons(a)
        return {"game": {"availableGameStats": {"achievements": [
            {"name": x["api"], "displayName": x["name"], "description": x["desc"], "hidden": int(i % 7 == 5),
             "icon": icons[i % len(icons)] if icons else "", "icongray": ""} for i, x in enumerate(g["achs"])]}}}
    if "IStoreBrowseService/GetItems" in path:
        return _real["steam_get"](path, params)  # real art paths (cover, hero, icon)
    if "GlobalAchievement" in path:
        g = DB.get(a)
        if g:
            return {"achievementpercentages": {"achievements": [{"name": x["api"], "percent": x["pct"]} for x in g["achs"]]}}
        return {"achievementpercentages": {"achievements": [{"name": f"W{i}", "percent": round(80 * 0.8 ** i, 1)} for i in range(30)]}}
    if "GetFriendList" in path:
        return {"friendslist": {"friends": [{"steamid": f"765611900000000{i:02d}"} for i in range(2, 9)]}}
    if "GetWishlist" in path:
        return {"response": {"items": [{"appid": w[0]} for w in WISH]}}
    return None


_real: dict = {}
_icon_cache: dict[int, list[str]] = {}


def real_achievement_icons(appid: int) -> list[str]:
    """Icons of the game's real highlighted achievements (Steam store, no key)."""
    if appid not in _icon_cache:
        data = backend.http_get_json(f"{backend.STORE}/api/appdetails", {"appids": appid, "filters": "achievements"}, retries=1)
        node = (data or {}).get(str(appid)) or {} if isinstance(data, dict) else {}
        hl = (((node.get("data") or {}).get("achievements") or {}).get("highlighted")) or []
        _icon_cache[appid] = [h["path"] for h in hl if h.get("path")]
    return _icon_cache[appid]


FRIEND_NAMES = ["Mila", "Daan", "Sanne", "Lars", "Noor", "Private Pim", "Jesse", "Femke", "Bram", "Eva"]


def fake_store_get(path, params):
    if "appdetails" in path:
        appid = int(params["appids"])
        if appid in DB:
            g = DB[appid]
            cats = [{"id": 2, "description": "Single-player"}]
            if g["ctrl"] == "full":
                cats.append({"id": 28, "description": "Full controller support"})
            elif g["ctrl"] == "partial":
                cats.append({"id": 18, "description": "Partial Controller Support"})
            return {str(appid): {"success": True, "data": {
                "name": g["name"], "genres": [{"description": x} for x in g["genres"]], "categories": cats,
                "developers": [g["dev"]], "publishers": [g["dev"]],
                "header_image": f"https://cdn.akamai.steamstatic.com/steam/apps/{appid}/header.jpg",
                "short_description": f"{g['name']} — a demo description.",
                "achievements": {"total": len(g["achs"])}}}}
        for w in WISH:
            if w[0] == appid:
                return {str(appid): {"success": True, "data": {
                    "name": w[1], "genres": [{"description": x} for x in w[2]], "categories": [{"id": 28, "description": "Full controller support"}],
                    "header_image": f"https://cdn.akamai.steamstatic.com/steam/apps/{appid}/header.jpg",
                    "achievements": {"total": 30 + appid % 40},
                    "price_overview": {"final_formatted": f"€{w[3] * (100 - w[4]) / 100:.2f}".replace(".", ","),
                                       "initial_formatted": f"€{w[3]:.2f}".replace(".", ",") if w[4] else "",
                                       "discount_percent": w[4]}}}}
        return {str(appid): {"success": False}}
    if "deckappcompat" in path:
        appid = int(params["nAppID"])
        deck = DB.get(appid, {}).get("deck", "verified")
        return {"success": 1, "results": {"resolved_category": {"unknown": 0, "unsupported": 1, "playable": 2, "verified": 3}[deck]}}
    return None


def fake_steamhunters(appids):
    """Demo: Steam Hunters numbers (median 100% time) for the fake library and wishlist; other games
    (store charts) ask the real Steam Hunters."""
    out, rest = {}, []
    wish = {w[0]: w for w in WISH}
    for a in appids:
        h = DB[a]["h100"] if a in DB else (30 + a % 90) if a in wish else None
        if a in DB or a in wish:
            n = 200 + a % 4000
            out[a] = {"hunters": n, "perfected": n // 7, "perfect_rate": round(100 / 7, 1), "median_h": h,
                      "points": 100 + a % 900, "ach_count": len(DB[a]["achs"]) if a in DB else 40, "unobtainable": 0}
        else:
            rest.append(a)
    if rest:
        out.update(_real["steamhunters"](rest))
    return out


class _FastTime:
    """backend.time replacement: no sleeping in demo mode."""
    def __getattr__(self, n):
        return getattr(_time, n)

    @staticmethod
    def sleep(_):
        return None


def fake_installed(max_age: float = 4.0) -> dict:
    """Demo: a third of the games installed, one downloading, one with an update waiting (no real Steam files read)."""
    out = {}
    for i, (appid, name, *_rest) in enumerate(GAMES):
        if i % 3 == 0 or appid in (1145360, 367520):
            out[appid] = {"appid": appid, "name": name, "flags": 4, "state": "installed", "size": int((1 + i % 7) * 2.3e9),
                          "to_download": 0, "downloaded": 0, "to_stage": 0, "staged": 0, "updated": NOW - i * 86400,
                          "library": "C:/Demo Steam", "installdir": name}
    out[1145360].update(state="downloading", flags=1048576 | 4, to_download=6_400_000_000, downloaded=2_350_000_000)
    out[367520].update(state="update", flags=6, to_download=480_000_000)
    return out


def fake_progress(steamid, appid: int) -> tuple[dict, float]:
    """Demo: every fourth locked achievement counts something (e.g. 7/25)."""
    g = DB.get(int(appid))
    if not g:
        return {}, 0.0
    out = {}
    for j, a in enumerate(g["achs"]):
        if not a["got"] and j % 4 == 1:
            mx = (10, 25, 50, 100, 500)[j % 5]
            out[a["api"]] = {"cur": float(int(mx * ((j * 37) % 90) / 100)), "max": float(mx)}
    return out, 1.0


def install():
    import steamlocal
    steamlocal.ach_progress = fake_progress
    steamlocal.installed = fake_installed
    steamlocal.libraries = lambda: ["C:/Demo Steam"]
    _real["steam_get"] = backend.steam_get
    backend.steam_get = fake_steam_get
    backend.store_get = fake_store_get
    import store
    _real["steamhunters"] = store._steamhunters
    store._steamhunters = fake_steamhunters
    backend.time = _FastTime()


def prepare(b: "backend.Backend"):
    if not b.settings.get("key"):
        b.settings.update({"key": "DEMO", "user": "demo", "auto_refresh": False})
        b.save_settings()
    games = b.lib.get("games") or []
    if games and not any(a.get("icon") for g in games for a in g.get("achievements", [])):
        b._refresh(True)  # demo data from before icons existed: rebuild it with art
    if not b.lib.get("games"):
        b._refresh(False)
        b._refresh_friends()
        b._refresh_wishlist()
        b.user["tracked"] = [367520, 1092790]
        b.user["goals"] = [{"id": "g1", "type": "perfect", "target": 2, "period": "month"},
                           {"id": "g2", "type": "achievements", "target": 60, "period": "month"},
                           {"id": "g3", "type": "game", "appid": 367520, "deadline": "2026-12-31"}]
        b.user["notes"]["367520"] = {"text": "Path of Pain: practise the saw section first.", "working": ["ACH_4"]}
        b.save_user()
