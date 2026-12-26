"""Demo mode: preset games, so you can try Popped without an API key.
Run:  python popped.py --demo    (data goes to ./data-demo)

The demo games use real appids, so the art comes from Steam.
Store details (tags, Deck, prices) come from Steam too; everything else is made up here.
"""

from __future__ import annotations

import random
import time

import backend

R = random.Random(42)
NOW = int(time.time())
ME = "76561190000000001"
DAY = 86400

GAMES = [
    (620, "Portal 2"),
    (504230, "Celeste"),
    (367520, "Hollow Knight"),
    (413150, "Stardew Valley"),
    (1145360, "Hades"),
    (304430, "INSIDE"),
    (48000, "LIMBO"),
    (837470, "Untitled Goose Game"),
    (1055540, "A Short Hike"),
    (1049410, "Superliminal"),
    (35140, "Batman: Arkham Asylum Game of the Year Edition"),
    (205100, "Dishonored"),
    (387290, "Ori and the Blind Forest: Definitive Edition"),
    (268910, "Cuphead"),
    (646570, "Slay the Spire"),
    (105600, "Terraria"),
    (379720, "DOOM"),
    (383870, "Firewatch"),
    (501300, "What Remains of Edith Finch"),
    (683320, "GRIS"),
    (460950, "Katana ZERO"),
    (588650, "Dead Cells"),
    (391540, "Undertale"),
    (972660, "Spiritfarer"),
    (1135690, "Unpacking"),
    (219150, "Hotline Miami"),
    (40800, "Super Meat Boy"),
    (653530, "Return of the Obra Dinn"),
    (753640, "Outer Wilds"),
    (264710, "Subnautica"),
    (1703340, "The Stanley Parable: Ultra Deluxe"),
    (239030, "Papers, Please"),
    (553420, "TUNIC"),
    (1092790, "Inscryption"),
    (1533420, "Neon White"),
    (1313140, "Cult of the Lamb"),
    (1794680, "Vampire Survivors"),
    (287980, "Mini Metro"),
    (736260, "Baba Is You"),
    (1942280, "Brotato"),
    (550, "Left 4 Dead 2"),
    (252950, "Rocket League"),
]
NO_ACHIEVEMENTS = [(4000, "Garry's Mod"), (730, "Counter-Strike 2 (no achievements in demo)")]
# ELDEN RING, Balatro, Lethal Company, Hades II, It Takes Two, Baldur's Gate 3.
WISHLIST = [1245620, 2379780, 1966720, 1145350, 1426210, 1086940]
FRIEND_NAMES = ["Mila", "Daan", "Sanne", "Lars", "Noor", "Private Pim", "Jesse", "Femke"]
FRIEND_NAMES += ["Bram", "Eva"]

ACH_NAMES = [
    ("Getting Started", "Complete the tutorial."),
    ("First Blood", "Defeat your first enemy."),
    ("Explorer", "Discover 10 hidden areas."),
    ("Collector", "Find every collectible in Chapter 2."),
    ("Untouchable", "Beat a boss without taking damage."),
    ("Speed Demon", "Finish the game in under 2 hours."),
    ("Veteran", "Complete the game on Hard difficulty."),
    ("Better Together", "Win 10 online matches with a friend."),
    ("Dedicated", "Defeat 1,000 enemies."),
    ("Night Owl", "Play for an hour after midnight."),
    ("Master of Arms", "Upgrade every weapon."),
    ("Pacifist", "Finish a level without killing anyone."),
    ("Completionist", "Unlock all endings."),
    ("Curious", "Read every note."),
    ("Lucky", "Win a coin toss 5 times in a row."),
    ("Sharpshooter", "Land 50 headshots."),
    ("Survivor", "Survive 20 waves."),
    ("Fashionable", "Unlock every outfit."),
    ("Legend", "Reach level 50."),
    ("Friendly", "Help another player in co-op."),
    ("The End", "Finish the story."),
    ("Chapter One", "Finish chapter 1."),
    ("Chapter Two", "Finish chapter 2."),
    ("Chapter Three", "Finish chapter 3."),
]


def make_games() -> dict:
    # The order of the random draws decides the demo data: keep it.
    out = {}
    for i, (appid, name) in enumerate(GAMES):
        total = R.choice([12, 15, 20, 24, 30, 35, 40, 50, 64])
        roll = R.random()
        got = total if roll < 0.18 else 0 if roll < 0.30 else int(total * R.uniform(0.15, 0.97))
        achievements = []
        for j in range(total):
            title, desc = ACH_NAMES[j % len(ACH_NAMES)]
            if j >= len(ACH_NAMES):
                title = f"{title} II"
            pct = round(max(0.1, 88 * (0.9**j) * R.uniform(0.5, 1.2)), 1)
            achievements.append(
                {
                    "api": f"ACH_{j}",
                    "name": title,
                    "desc": desc,
                    "pct": pct,
                    "got": j < got,
                    "t": NOW - R.randint(0, 420 * DAY) if j < got else 0,
                }
            )
        hours = None
        play = R.randint(60, 6000) if got else R.randint(0, 40)
        last = NOW - R.randint(0, 300 * DAY) if got else 0
        if i % 9:
            hours = round(R.choice([3, 5, 8, 12, 18, 25, 40, 70, 120]) * R.uniform(0.8, 1.2), 1)
        out[appid] = {"name": name, "achs": achievements, "play": play, "last": last, "h100": hours}
    # Make the 3 most recent clearly recent.
    for appid in (1145360, 553420, 646570):
        out[appid]["last"] = NOW - R.randint(3600, 4 * DAY)
    return out


DB = make_games()


# Fake Steam Web API answers, one function per endpoint.
def appid_of(params):
    return params.get("appid") or params.get("gameid")


def friend_number(steamid) -> int:
    return int(str(steamid)[-2:])


def player_summaries(params):
    players = []
    for steamid in str(params.get("steamids", "")).split(","):
        if steamid == ME:
            players.append(
                {
                    "steamid": steamid,
                    "personaname": "You (demo)",
                    "avatarfull": "",
                    "profileurl": "",
                }
            )
            continue
        k = friend_number(steamid)
        player = {
            "steamid": steamid,
            "personaname": FRIEND_NAMES[k % len(FRIEND_NAMES)],
            "avatarmedium": "",
            "avatarfull": "",
            "lastlogoff": NOW - k * 3600,
            "personastate": [1, 0, 3, 1, 0, 0, 1, 0, 2, 0][k % 10],
            "timecreated": NOW - (4 + k) * 365 * DAY,
            "communityvisibilitystate": 3,
        }
        if k in (2, 6):  # Two friends are playing right now.
            appid = list(DB)[k * 3 % len(DB)]
            player.update(gameid=str(appid), gameextrainfo=DB[appid]["name"])
        players.append(player)
    return {"response": {"players": players}}


def owned_games(params):
    steamid = params.get("steamid")
    if steamid != ME:
        k = friend_number(steamid)
        if k == 5:
            return {"response": {}}  # Private friend.
        return {
            "response": {"games": [{"appid": a} for a in random.Random(k).sample(list(DB), 18)]}
        }
    games = [
        {
            "appid": appid,
            "name": game["name"],
            "playtime_forever": game["play"],
            "rtime_last_played": game["last"],
        }
        for appid, game in DB.items()
    ]
    games += [
        {"appid": appid, "name": name, "playtime_forever": 300, "rtime_last_played": NOW - 9 * DAY}
        for appid, name in NO_ACHIEVEMENTS
    ]
    return {"response": {"games": games}}


def recently_played(params):
    steamid = params.get("steamid")
    if steamid == ME:
        recent = sorted(DB.items(), key=lambda item: -item[1]["last"])[:3]
        return {"response": {"games": [{"appid": a, "name": g["name"]} for a, g in recent]}}
    rng = random.Random(friend_number(steamid))
    games = [
        {
            "appid": appid,
            "name": DB[appid]["name"],
            "playtime_2weeks": rng.randint(30, 900),
            "playtime_forever": rng.randint(600, 9000),
            "img_icon_url": "",
        }
        for appid in rng.sample(list(DB), 3)
    ]
    return {"response": {"games": games}}


def player_achievements(params):
    appid = appid_of(params)
    if appid not in DB:
        return {"_error": 400, "playerstats": {"error": "Requested app has no stats"}}
    steamid = params.get("steamid")
    achievements = DB[appid]["achs"]
    if steamid and steamid != ME:
        rng = random.Random(friend_number(steamid) * 7 + appid)
        cut = rng.randint(0, len(achievements))
        rows = [
            {
                "apiname": a["api"],
                "achieved": int(i < cut),
                "name": a["name"],
                "description": a["desc"],
                "unlocktime": NOW - rng.randint(0, 60 * DAY) if i < cut else 0,
            }
            for i, a in enumerate(achievements)
        ]
    else:
        rows = [
            {"apiname": a["api"], "achieved": int(a["got"]), "unlocktime": a["t"]}
            for a in achievements
        ]
    return {"playerstats": {"achievements": rows}}


def schema(params):
    appid = appid_of(params)
    if appid not in DB:
        return {}
    icons = real_achievement_icons(appid)
    rows = [
        {
            "name": a["api"],
            "displayName": a["name"],
            "description": a["desc"],
            "hidden": int(i % 7 == 5),
            "icon": icons[i % len(icons)] if icons else "",
            "icongray": "",
        }
        for i, a in enumerate(DB[appid]["achs"])
    ]
    return {"game": {"availableGameStats": {"achievements": rows}}}


def global_percents(params):
    game = DB.get(appid_of(params))
    if game:
        rows = [{"name": a["api"], "percent": a["pct"]} for a in game["achs"]]
    else:
        rows = [{"name": f"W{i}", "percent": round(80 * 0.8**i, 1)} for i in range(30)]
    return {"achievementpercentages": {"achievements": rows}}


ENDPOINTS = {
    "ResolveVanity": lambda params: {"response": {"success": 1, "steamid": ME}},
    "GetPlayerSummaries": player_summaries,
    "GetOwnedGames": owned_games,
    "GetRecentlyPlayed": recently_played,
    "GetPlayerAchievements": player_achievements,
    "GetSchemaForGame": schema,
    "GlobalAchievement": global_percents,
    "GetFriendList": lambda params: {
        "friendslist": {"friends": [{"steamid": f"765611900000000{i:02d}"} for i in range(2, 9)]}
    },
    "GetWishlist": lambda params: {"response": {"items": [{"appid": a} for a in WISHLIST]}},
}
real_steam_get = backend.steam_get


def fake_steam_get(path, params):
    if "IStoreBrowseService/GetItems" in path:
        return real_steam_get(path, params)  # Real art paths and store details.
    for name, answer in ENDPOINTS.items():
        if name in path:
            return answer(params)
    return None


icon_cache: dict[int, list[str]] = {}


def real_achievement_icons(appid: int) -> list[str]:
    """Icons of the game's highlighted achievements on the Steam store."""
    if appid not in icon_cache:
        data = backend.http_get_json(
            f"{backend.STORE}/api/appdetails",
            {"appids": appid, "filters": "achievements"},
            retries=1,
        )
        app = data.get(str(appid)) or {} if isinstance(data, dict) else {}
        highlighted = ((app.get("data") or {}).get("achievements") or {}).get("highlighted") or []
        icon_cache[appid] = [h["path"] for h in highlighted if h.get("path")]
    return icon_cache[appid]


class FastTime:
    """No sleeping in demo mode."""

    def __getattr__(self, name):
        return getattr(time, name)

    @staticmethod
    def sleep(_):
        return None


def fake_installed(max_age: float = 4.0) -> dict:
    """A third of the games installed, one downloading and one with an update."""
    out = {}
    for i, (appid, name) in enumerate(GAMES):
        if i % 3 == 0 or appid in (1145360, 367520):
            out[appid] = {
                "appid": appid,
                "name": name,
                "flags": 4,
                "state": "installed",
                "size": int((1 + i % 7) * 2.3e9),
                "to_download": 0,
                "downloaded": 0,
                "to_stage": 0,
                "staged": 0,
                "updated": NOW - i * DAY,
                "library": "C:/Demo Steam",
                "installdir": name,
            }
    out[1145360].update(
        state="downloading", flags=1048576 | 4, to_download=6_400_000_000, downloaded=2_350_000_000
    )
    out[367520].update(state="update", flags=6, to_download=480_000_000)
    return out


def fake_progress(steamid, appid: int) -> tuple[dict, float]:
    """Every fourth locked achievement has progress."""
    game = DB.get(int(appid))
    if not game:
        return {}, 0.0
    out = {}
    for j, a in enumerate(game["achs"]):
        if not a["got"] and j % 4 == 1:
            target = (10, 25, 50, 100, 500)[j % 5]
            out[a["api"]] = {
                "cur": float(int(target * ((j * 37) % 90) / 100)),
                "max": float(target),
            }
    return out, 1.0


UNOB_GAME = 205100  # One demo game with an achievement that can't be unlocked any more.


def fake_steamhunters(appids):
    """Steam Hunters numbers for the demo library and wishlist; store lists ask the real site."""
    out, rest = {}, []
    for a in appids:
        if a in DB or a in WISHLIST:
            n = 200 + a % 4000
            g = DB.get(a) or {}
            out[a] = {
                "hunters": n,
                "perfected": n // 7,
                "perfect_rate": round(100 / 7, 1),
                "median_h": g.get("h100") or 30 + a % 90,
                "points": 100 + a % 900,
                "ach_count": len(g.get("achs") or []) or 40,
                "unobtainable": 1 if a == UNOB_GAME else 0,
                "base_completed": n // 7,
                "completed": n // 7,
                "paid_dlc": False,
            }
        else:
            rest.append(a)
    if rest and _real_sh:
        out.update(_real_sh(rest))
    return out


def fake_unobtainable(appid):
    g = DB.get(int(appid))
    if not g or int(appid) != UNOB_GAME:
        return []
    return [a["api"] for a in g["achs"] if not a["got"]][-1:]


def fake_sh_user(sid):
    return {
        "found": True,
        "updated": True,
        "points": 48210,
        "perfect": 31,
        "completed": 38,
        "started": 140,
        "agc": 41.6,
        "achievements": 5210,
        "legendary": 12,
        "url": f"https://steamhunters.com/profiles/{sid}",
    }


_real_sh = None

# Trading cards: the sets are Steam's public pages, your cards and prices are made up.
DEMO_CARDS = {367520: 0.75, 1145360: 1.0, 504230: 0.4, 1092790: 0.2, 553420: 0.6}


def fake_inventory(b, force=False):
    import feeds

    saved, cards, total = feeds.load(), {}, 0
    for appid, share in DEMO_CARDS.items():
        names = [c["name"] for c in (saved.get(f"cardset:{appid}") or {}).get("cards") or []]
        keep = names[: round(len(names) * share)]
        if keep:
            cards[str(appid)] = {
                "normal": {n: 1 + (i % 3 == 0) for i, n in enumerate(keep)},
                "foil": {names[0]: 1} if appid == 1145360 else {},
            }
            total += sum(cards[str(appid)]["normal"].values())
    return {"private": False, "cards": cards, "total": total, "at": time.time() - 3 * 3600}


_real_cards_page = None


def fake_cards_page(owner, appid):
    """The demo profile isn't real, so the set comes from a public profile; made-up names when Steam doesn't answer."""
    try:
        got = _real_cards_page("76561197960287930", appid)
        if got.get("cards"):
            return got
    except Exception:  # noqa: BLE001
        pass
    if appid not in DEMO_CARDS:
        return {"cards": [], "none": True}
    return {"cards": [{"name": f"Card {i}", "image": ""} for i in range(1, 9)], "none": False}


def fake_prices(appid, cur):
    import feeds

    names = [c["name"] for c in (feeds.load().get(f"cardset:{appid}") or {}).get("cards") or []]
    out = {}
    for i, n in enumerate(names):
        cents = 3 + (appid // 7 + i * 5) % 19
        out[n] = {"text": f"{cents / 100:.2f}€".replace(".", ","), "cents": cents}
    return {"prices": out, "currency": cur}


# RetroAchievements: made-up progress in real games. (id, title, console, icon, box, screenshot,
# achievements, yours, of those in hardcore, days since the last one)
RETRO = [
    (1, "Sonic the Hedgehog", "Genesis/Mega Drive", 67895, 51872, 10, 36, 36, 36, 40),
    (14402, "Dragster", "Atari 2600", 26368, 26365, 26367, 12, 12, 7, 200),
    (11332, "Final Fantasy Origins", "PlayStation", 60249, 46257, 26708, 119, 38, 38, 1),
    (15758, "Crazy Kong", "Arcade", 68578, 68205, 68580, 43, 9, 4, 6),
    (20246, "~Hack~ Knuckles the Echidna in Sonic the Hedgehog", "Genesis/Mega Drive", 74560)
    + (0, 0, 50, 21, 0, 12),
    (355, "Legend of Zelda, The: A Link to the Past", "SNES/Super Famicom", 0, 0, 0, 74, 52, 45, 3),
    (228, "Super Mario World", "SNES/Super Famicom", 0, 0, 0, 98, 97, 97, 20),
    (504, "Castlevania: Symphony of the Night", "PlayStation", 0, 0, 0, 64, 0, 0, 0),
    (785, "Pokemon Emerald Version", "Game Boy Advance", 0, 0, 0, 86, 31, 0, 90),
]
RETRO_WANT = {504}
RETRO_ART = True  # Off in the web demo: it only shows names.
RETRO_NAMES = [
    *("First Steps", "Warming Up", "Treasure Hunter", "No Time to Waste", "Untouchable"),
    *("Secret Passage", "Big Spender", "Halfway There", "Perfect Round", "Speed Runner"),
    *("Old Habits", "Boss Rush", "Collector", "Against All Odds", "The End"),
]


def fake_retro(name, key, **params):
    def day(ago):
        return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() - ago * 86400))

    def pic(n):
        return f"/Images/{n:06}.png" if n and RETRO_ART else ""

    rows = [
        {
            **{"GameID": g[0], "ID": g[0], "Title": g[1], "ConsoleName": g[2], "ConsoleID": 1},
            **{"ImageIcon": pic(g[3]), "ImageBoxArt": pic(g[4]), "ImageIngame": pic(g[5])},
            **{"MaxPossible": g[6], "NumAwarded": g[7], "NumAwardedHardcore": g[8]},
            **{"MostRecentAwardedDate": day(g[9]), "NumPossibleAchievements": g[6]},
            **{"LastPlayed": day(g[9]), "AchievementsPublished": g[6]},
        }
        for g in RETRO
    ]
    if name == "GetUserProfile":
        return {
            "User": "DemoHunter",
            "ULID": "DEMO",
            "TotalPoints": 2140,
            "TotalSoftcorePoints": 385,
        }
    if name == "GetUserCompletionProgress":
        mine = [r for r in rows if r["NumAwarded"]]
        return {"Total": len(mine), "Results": mine[params["o"] :]}
    if name == "GetUserRecentlyPlayedGames":
        return [r for r in rows if r["NumAwarded"]]
    if name == "GetUserWantToPlayList":
        want = [r for r in rows if r["ID"] in RETRO_WANT]
        return {"Total": len(want), "Results": want[params["o"] :]}
    if name != "GetGameInfoAndUserProgress":
        return []
    i = next((i for i, g in enumerate(RETRO) if g[0] == params["g"]), None)
    if i is None:
        return []
    g, achs = RETRO[i], {}
    for n in range(g[6]):
        got, hard = n < g[7], n < g[8]
        # The last one is the date in the list, the ones before it are spread over the weeks before.
        t = day(g[9] + (g[7] - 1 - n) * 0.7) if got else None
        achs[str(1000 * g[0] + n)] = {
            **{"ID": 1000 * g[0] + n, "Points": (5, 5, 10, 25, 50)[n % 5], "DisplayOrder": n},
            "Title": RETRO_NAMES[n % 15] + (f" {n // 15 + 1}" if n >= 15 else ""),
            "Description": f"Finish challenge {n + 1} without help",
            "NumAwarded": round(5200 / (1 + n * 0.9)),
            "BadgeName": str(108302 + n) if RETRO_ART else "",
            "type": {2: "progression", 6: "missable", g[6] - 1: "win_condition"}.get(n),
            **({"DateEarned": t} if got else {}),
            **({"DateEarnedHardcore": t} if hard else {}),
        }
    return {
        **rows[i],
        "Genre": "Platforming",
        "Developer": "Demo Studio",
        "Publisher": "Demo Soft",
    } | {
        **{"Released": "1991-06-23", "NumDistinctPlayers": 5400, "Achievements": achs},
        "HighestAwardKind": "beaten-hardcore" if g[0] == 355 else None,
    }


def install():
    global _real_sh
    import retro

    retro.ask = fake_retro
    import steamlocal
    import store
    import stream
    import userprofile

    stream.PORT += 1  # Next to your real Popped.
    _real_sh = store.steamhunters
    store.steamhunters = fake_steamhunters
    store.sh_unobtainable = fake_unobtainable
    userprofile.steamhunters_user = fake_sh_user
    import cards

    global _real_cards_page
    _real_cards_page = cards._cards_page
    cards._cards_page = fake_cards_page
    cards.inventory = fake_inventory
    cards._prices = fake_prices

    steamlocal.ach_progress = fake_progress
    steamlocal.installed = fake_installed
    steamlocal.accounts = lambda: [
        {"steamid": "76561197960287930", "name": "DemoHunter", "avatar": ""},
        {"steamid": "76561197960287931", "name": "Second account", "avatar": ""},
    ]
    steamlocal.libraries = lambda: ["C:/Demo Steam"]
    backend.steam_get = fake_steam_get
    backend.time = FastTime()


def prepare(b: "backend.Backend"):
    if not b.settings.get("key"):
        b.settings.update({"key": "DEMO", "user": "demo", "auto_refresh": False})
        b.save_settings()
    import retro

    if not b.settings.get("ra_key"):
        b.settings.update(
            {"ra_key": "DEMO", "retro": {**b.settings["retro"], "user": "DemoHunter"}}
        )
        b.settings["retro"]["timeline"] = True
        b.save_settings()
    if not retro.saved(b):
        b.user["retro_status"] = {"tracking": [[11332, 1]], "next": [[504, 1]], "hold": [[785, 1]]}
        b.save_user()
        retro.refresh(b)
    games = b.lib.get("games") or []
    if games and not any(a.get("icon") for g in games for a in g.get("achievements", [])):
        b._refresh(True)  # Old demo data without icons: rebuild it.
    if not b.lib.get("games"):
        b._refresh(False)
        b._refresh_friends()
        b._refresh_wishlist()
        b.user["tracked"] = [367520, 1092790]
        b.user["status"] = {"next": [1145360, 553420, 504230], "hold": [264710], "dropped": [550]}
        b.user["goals"] = [
            {"id": "g1", "type": "perfect", "target": 2, "period": "month"},
            {"id": "g2", "type": "achievements", "target": 60, "period": "month"},
            {"id": "g3", "type": "game", "appid": 367520, "deadline": "2026-12-31"},
        ]
        b.user["notes"]["367520"] = {
            "text": "Path of Pain: practise the saw section first.",
            "working": ["ACH_4"],
        }
        b.save_user()
    if not b.user.get("times"):  # Your own times to 100% for most games.
        b.user["times"] = {str(a): g["h100"] for a, g in DB.items() if g.get("h100")}
        b.save_user()
