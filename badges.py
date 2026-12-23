"""Popped badges: 60 badges with bronze, silver and gold steps, worked out from your history.

Hunting, genres and habits are counted from the unlock times, so every step has the date you reached it.
What you did in Popped itself (plans, guides, goals...) has no dates, so a step there is dated when
Popped first saw it (badges.json). Each step gives a bit of XP, and gold gives the badge's title.
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta

import backend

F_SEEN = "badges.json"
STEP_XP = (50, 100, 200)
STEPS = ("bronze", "silver", "gold")

# (id, group, name, icon, how ("{n}" = the step's number), (bronze, silver, gold), title, secret)
BADGES = (
    (
        "ach",
        "hunt",
        "Unlocker",
        "check",
        "Unlock {n} achievements",
        (100, 1000, 5000),
        "Unlocker",
        False,
    ),
    (
        "rare",
        "hunt",
        "Rare find",
        "gem",
        "Unlock {n} achievements under 5%",
        (25, 100, 500),
        "Rare finder",
        False,
    ),
    (
        "ultra",
        "hunt",
        "One in a hundred",
        "star",
        "Unlock {n} achievements under 1%",
        (1, 10, 50),
        "One in a hundred",
        False,
    ),
    (
        "perfect",
        "hunt",
        "Perfect",
        "trophy",
        "Get 100% in {n} games",
        (1, 10, 50),
        "Perfectionist",
        False,
    ),
    (
        "hard",
        "hunt",
        "Uphill",
        "mountain",
        "Get 100% in {n} Hard or Brutal games",
        (1, 5, 20),
        "Climber",
        False,
    ),
    (
        "brutal",
        "hunt",
        "Brutal",
        "skull",
        "Get 100% in {n} Brutal games",
        (1, 3, 10),
        "Unbreakable",
        False,
    ),
    (
        "big",
        "hunt",
        "Big list",
        "list",
        "Get 100% in {n} games with 50+ achievements",
        (1, 5, 15),
        "List crusher",
        False,
    ),
    (
        "huge",
        "hunt",
        "Marathon",
        "road",
        "Get 100% in {n} games with 100+ achievements",
        (1, 3, 10),
        "Marathoner",
        False,
    ),
    (
        "ultra100",
        "hunt",
        "Rare 100%",
        "crown",
        "Get 100% in {n} games with an achievement under 1%",
        (1, 3, 10),
        "Royalty",
        False,
    ),
    (
        "sets",
        "hunt",
        "Set piece",
        "stack",
        "Finish {n} achievement sets",
        (1, 10, 30),
        "Set collector",
        False,
    ),
    (
        "sprint",
        "hunt",
        "Sprint",
        "bolt",
        "Get 100% within a day of your first unlock, {n} times (10+ achievements)",
        (1, 5, 15),
        "Sprinter",
        False,
    ),
    (
        "longhaul",
        "hunt",
        "Long haul",
        "hourglass",
        "Get 100% in {n} games a year or more after your first unlock",
        (1, 5, 20),
        "Stubborn",
        False,
    ),
    (
        "games",
        "hunt",
        "Sampler",
        "controller",
        "Unlock something in {n} games",
        (25, 100, 300),
        "Sampler",
        False,
    ),
    (
        "half",
        "hunt",
        "Halfway there",
        "half",
        "Reach 50% in {n} games",
        (10, 50, 150),
        "Halfway hero",
        False,
    ),
    (
        "ninety",
        "hunt",
        "So close",
        "target",
        "Reach 90% in {n} games",
        (5, 25, 75),
        "Closer",
        False,
    ),
    (
        "comeback",
        "hunt",
        "Comeback",
        "back",
        "Unlock something in a game after a year away, {n} times",
        (1, 5, 20),
        "Returner",
        False,
    ),
    (
        "lucky",
        "hunt",
        "Lucky",
        "clover",
        "Unlock {n} achievements under 0.1%",
        (1, 3, 10),
        "Lucky",
        True,
    ),
    (
        "midnight",
        "hunt",
        "On the stroke",
        "clock",
        "Unlock {n} achievements at exactly midnight",
        (1, 3, 10),
        "Midnight",
        True,
    ),
    (
        "hattrick",
        "hunt",
        "Hat trick",
        "triple",
        "Unlock 3 in one game within a minute, {n} times",
        (1, 10, 50),
        "Hat trick",
        True,
    ),
    (
        "patience",
        "hunt",
        "Patience",
        "leaf",
        "Get 100% in {n} games five years or more after your first unlock",
        (1, 3, 10),
        "Patient one",
        True,
    ),
    (
        "g_platformer",
        "genre",
        "Jumper",
        "jump",
        "Get 100% in {n} platformers",
        (1, 5, 15),
        "Jumper",
        False,
    ),
    (
        "g_rogue",
        "genre",
        "One more run",
        "dice",
        "Get 100% in {n} roguelikes or roguelites",
        (1, 5, 15),
        "Run lover",
        False,
    ),
    (
        "g_puzzle",
        "genre",
        "Puzzler",
        "puzzle",
        "Get 100% in {n} puzzle games",
        (1, 5, 15),
        "Puzzler",
        False,
    ),
    (
        "g_rpg",
        "genre",
        "Adventurer",
        "sword",
        "Get 100% in {n} RPGs",
        (1, 5, 15),
        "Adventurer",
        False,
    ),
    (
        "g_racing",
        "genre",
        "Pole position",
        "flag",
        "Get 100% in {n} racing games",
        (1, 5, 15),
        "Racer",
        False,
    ),
    (
        "g_shooter",
        "genre",
        "Sharpshooter",
        "crosshair",
        "Get 100% in {n} shooters",
        (1, 5, 15),
        "Sharpshooter",
        False,
    ),
    (
        "g_horror",
        "genre",
        "Brave heart",
        "ghost",
        "Get 100% in {n} horror games",
        (1, 5, 15),
        "Fearless",
        False,
    ),
    (
        "g_strategy",
        "genre",
        "Tactician",
        "chess",
        "Get 100% in {n} strategy games",
        (1, 5, 15),
        "Tactician",
        False,
    ),
    (
        "g_sim",
        "genre",
        "Simulated",
        "gear",
        "Get 100% in {n} simulation games",
        (1, 5, 15),
        "Tinkerer",
        False,
    ),
    (
        "g_metroid",
        "genre",
        "Mapmaker",
        "map",
        "Get 100% in {n} metroidvanias",
        (1, 3, 10),
        "Mapmaker",
        False,
    ),
    (
        "g_souls",
        "genre",
        "Bonfire",
        "fire",
        "Get 100% in {n} souls-likes",
        (1, 3, 10),
        "Ashen",
        False,
    ),
    (
        "g_open",
        "genre",
        "Wanderer",
        "compass",
        "Get 100% in {n} open world games",
        (1, 5, 15),
        "Wanderer",
        False,
    ),
    (
        "g_survival",
        "genre",
        "Survivor",
        "tent",
        "Get 100% in {n} survival games",
        (1, 5, 15),
        "Survivor",
        False,
    ),
    (
        "g_story",
        "genre",
        "Storyteller",
        "book",
        "Get 100% in {n} story-rich games",
        (1, 5, 15),
        "Reader",
        False,
    ),
    (
        "g_sports",
        "genre",
        "Good sport",
        "ball",
        "Get 100% in {n} sports games",
        (1, 3, 10),
        "Good sport",
        False,
    ),
    (
        "g_indie",
        "genre",
        "Small studio",
        "heart",
        "Get 100% in {n} indie games",
        (3, 15, 40),
        "Indie fan",
        False,
    ),
    (
        "fan",
        "genre",
        "Big fan",
        "people",
        "Get 100% in {n} games by one developer",
        (2, 4, 8),
        "Superfan",
        False,
    ),
    (
        "allround",
        "genre",
        "All-rounder",
        "grid",
        "Get 100% in {n} of the genres above",
        (3, 7, 12),
        "All-rounder",
        False,
    ),
    (
        "streak",
        "habit",
        "On a roll",
        "flame",
        "Unlock something {n} days in a row",
        (3, 7, 30),
        "Unstoppable",
        False,
    ),
    (
        "bigday",
        "habit",
        "Big day",
        "sun",
        "Unlock {n} achievements in one day",
        (25, 50, 100),
        "Big day",
        False,
    ),
    (
        "bigweek",
        "habit",
        "Big week",
        "calendar",
        "Unlock {n} achievements in one week",
        (50, 150, 300),
        "Busy bee",
        False,
    ),
    (
        "weeks",
        "habit",
        "Steady",
        "pulse",
        "Unlock something {n} weeks in a row",
        (4, 12, 52),
        "Steady",
        False,
    ),
    (
        "months",
        "habit",
        "Every month",
        "moon",
        "Unlock something {n} months in a row",
        (3, 12, 36),
        "Regular",
        False,
    ),
    (
        "years",
        "habit",
        "Years of it",
        "cake",
        "Unlock something in {n} different years",
        (2, 5, 10),
        "Old hand",
        False,
    ),
    (
        "days",
        "habit",
        "Day by day",
        "dots",
        "Unlock something on {n} different days",
        (30, 365, 1000),
        "Daily hunter",
        False,
    ),
    (
        "variety",
        "habit",
        "Mix it up",
        "shuffle",
        "Unlock something in {n} games on one day",
        (3, 5, 10),
        "Mixer",
        False,
    ),
    (
        "early",
        "habit",
        "Early bird",
        "sunrise",
        "Unlock {n} achievements between 5 and 9 am",
        (25, 100, 500),
        "Early bird",
        False,
    ),
    (
        "late",
        "habit",
        "After hours",
        "owl",
        "Unlock {n} achievements between midnight and 5 am",
        (25, 100, 500),
        "Night shift",
        False,
    ),
    (
        "weekend",
        "habit",
        "Weekender",
        "couch",
        "Unlock {n} achievements on weekends",
        (100, 500, 2000),
        "Weekender",
        False,
    ),
    (
        "p_plans",
        "popped",
        "Planner",
        "route",
        "Make a hunt plan for {n} games",
        (1, 5, 20),
        "Planner",
        False,
    ),
    (
        "p_guides",
        "popped",
        "Guide writer",
        "pen",
        "Write your own guide for {n} games",
        (1, 3, 10),
        "Guide writer",
        False,
    ),
    (
        "p_goals",
        "popped",
        "Goal getter",
        "goal",
        "Meet {n} goals",
        (1, 10, 50),
        "Goal getter",
        False,
    ),
    (
        "p_counters",
        "popped",
        "Keeping count",
        "tally",
        "Make {n} counters or timers in the companion",
        (1, 5, 20),
        "Counter",
        False,
    ),
    (
        "p_status",
        "popped",
        "Organised",
        "kanban",
        "Give {n} games a status",
        (5, 25, 100),
        "Organised",
        False,
    ),
    ("p_tags", "popped", "Labeller", "tag", "Tag {n} games", (5, 25, 100), "Labeller", False),
    ("p_scores", "popped", "Critic", "score", "Score {n} games", (5, 25, 100), "Critic", False),
    (
        "p_moments",
        "popped",
        "Moment keeper",
        "play",
        "Mark {n} moments in videos",
        (1, 10, 50),
        "Archivist",
        False,
    ),
    (
        "p_deadlines",
        "popped",
        "On time",
        "alarm",
        "Meet {n} deadlines",
        (1, 5, 20),
        "Punctual",
        False,
    ),
    (
        "p_sessions",
        "popped",
        "Logged",
        "log",
        "Play {n} sessions with Popped open",
        (10, 100, 500),
        "Regular player",
        False,
    ),
    (
        "p_popups",
        "popped",
        "Designer",
        "brush",
        "Design {n} popups of your own",
        (1, 3, 10),
        "Designer",
        False,
    ),
    (
        "q_done",
        "habit",
        "Challenger",
        "flag2",
        "Finish {n} daily or weekly challenges",
        (10, 50, 250),
        "Challenger",
        False,
    ),
    (
        "q_clean",
        "habit",
        "Clean sweep",
        "broom",
        "Finish every challenge you took (3 or more) {n} times",
        (3, 15, 60),
        "Sweeper",
        False,
    ),
    (
        "q_streak",
        "habit",
        "Every day",
        "chain",
        "Finish all your daily challenges {n} days in a row",
        (3, 7, 30),
        "Dedicated",
        False,
    ),
)
GROUPS = (("hunt", "Hunting"), ("genre", "Genres"), ("habit", "Habits"), ("popped", "In Popped"))
# Steam tags that count for a genre badge.
GENRE_TAGS = {
    "g_platformer": {
        "Platformer",
        "2D Platformer",
        "3D Platformer",
        "Precision Platformer",
        "Puzzle Platformer",
    },
    "g_rogue": {
        "Roguelike",
        "Roguelite",
        "Action Roguelike",
        "Roguelike Deckbuilder",
        "Traditional Roguelike",
    },
    "g_puzzle": {"Puzzle", "Logic"},
    "g_rpg": {"RPG", "JRPG", "Action RPG", "CRPG", "Party-Based RPG", "Turn-Based RPG"},
    "g_racing": {"Racing", "Driving", "Arcade Racing", "Automobile Sim"},
    "g_shooter": {
        "FPS",
        "Shooter",
        "Third-Person Shooter",
        "Shoot 'Em Up",
        "Bullet Hell",
        "Looter Shooter",
    },
    "g_horror": {"Horror", "Psychological Horror", "Survival Horror"},
    "g_strategy": {
        "Strategy",
        "RTS",
        "Turn-Based Strategy",
        "Grand Strategy",
        "Tower Defense",
        "4X",
    },
    "g_sim": {"Simulation", "Management", "Building", "City Builder", "Farming Sim", "Life Sim"},
    "g_metroid": {"Metroidvania"},
    "g_souls": {"Souls-like"},
    "g_open": {"Open World"},
    "g_survival": {"Survival", "Open World Survival Craft"},
    "g_story": {"Story Rich"},
    "g_sports": {"Sports", "Football (Soccer)", "Basketball", "Golf", "Skateboarding"},
    "g_indie": {"Indie"},
}
DAY = 86400


def _runs(days: list, step: int) -> list[int]:
    """Times the longest run of days (step 1) or weeks (step 7) grew: [t when it reached 1, 2, ...]."""
    out, run, best, prev = [], 0, 0, None
    for d, t in days:
        run = run + 1 if prev is not None and (d - prev).days == step else 1
        prev = d
        while best < run:
            best += 1
            out.append(t)
    return out


def _peaks(values: dict) -> list[int]:
    """values {bucket: [times]}: times the biggest bucket grew, in order."""
    out, best = [], 0
    for _k, ts in sorted(values.items(), key=lambda kv: kv[1][-1]):
        if len(ts) > best:
            out.extend(sorted(ts)[best:])
            best = len(ts)
    return sorted(out)


def history(b, ev: list) -> dict[str, list[int]]:
    """For each badge counted from your history: the times its count went up, oldest first."""
    c: dict[str, list[int]] = {k: [] for k, *_ in BADGES}
    store = b.store or {}
    first_t: dict[int, int] = {}
    last_t: dict[int, int] = {}
    got: dict[int, int] = {}
    totals = {
        g["appid"]: g.get("total_ach") or len(g.get("achievements") or [])
        for g in (b.lib or {}).get("games") or []
    }
    minute: dict[tuple, int] = {}
    seen_games: set = set()
    dev_perfect: dict[str, list[int]] = {}
    genre_hit: set = set()
    days_list: list = []
    weeks_list: list = []
    months_list: list = []
    years: set = set()
    per_day: dict = {}
    per_week: dict = {}
    games_day: dict = {}
    for e in ev:
        t, a = e["t"], e["appid"]
        if e["kind"] == "ach":
            c["ach"].append(t)
            pct = e.get("pct")
            if pct is not None and pct < 5:
                c["rare"].append(t)
            if pct is not None and pct < 1:
                c["ultra"].append(t)
            if pct is not None and pct < 0.1:
                c["lucky"].append(t)
            if a not in seen_games:
                seen_games.add(a)
                c["games"].append(t)
            got[a] = got.get(a, 0) + 1
            tot = totals.get(a) or 0
            if tot and got[a] * 2 >= tot and (got[a] - 1) * 2 < tot:
                c["half"].append(t)
            if tot and got[a] * 10 >= tot * 9 and (got[a] - 1) * 10 < tot * 9:
                c["ninety"].append(t)
            if not t:
                continue
            if last_t.get(a) and t - last_t[a] >= 365 * DAY:
                c["comeback"].append(t)
            last_t[a] = t
            first_t.setdefault(a, t)
            when = datetime.fromtimestamp(t)
            if when.hour == 0 and when.minute == 0:
                c["midnight"].append(t)
            if 5 <= when.hour < 9:
                c["early"].append(t)
            if when.hour < 5:
                c["late"].append(t)
            if when.weekday() >= 5:
                c["weekend"].append(t)
            k = (a, t // 60)
            minute[k] = minute.get(k, 0) + 1
            if minute[k] == 3:
                c["hattrick"].append(t)
            d = when.date()
            if not days_list or days_list[-1][0] != d:
                days_list.append((d, t))
                c["days"].append(t)
            wk = d - timedelta(days=d.weekday())
            if not weeks_list or weeks_list[-1][0] != wk:
                weeks_list.append((wk, t))
            mo = (d.year, d.month)
            if not months_list or months_list[-1][0] != mo:
                months_list.append((mo, t))
            if d.year not in years:
                years.add(d.year)
                c["years"].append(t)
            per_day.setdefault(d, []).append(t)
            per_week.setdefault(wk, []).append(t)
            gd = games_day.setdefault(d, {})
            gd.setdefault(a, t)
        elif e["kind"] == "set":
            c["sets"].append(t)
        elif e["kind"] == "perfect":
            c["perfect"].append(t)
            band, n = e.get("band"), e.get("n", 0)
            if band in ("hard", "brutal"):
                c["hard"].append(t)
            if band == "brutal":
                c["brutal"].append(t)
            if n >= 50:
                c["big"].append(t)
            if n >= 100:
                c["huge"].append(t)
            g = next((g for g in (b.lib or {}).get("games") or [] if g["appid"] == a), None)
            if g and any(
                x.get("pct") is not None and x["pct"] < 1 for x in g.get("achievements") or []
            ):
                c["ultra100"].append(t)
            first = e.get("first") or 0
            if first and n >= 10 and t - first <= DAY:
                c["sprint"].append(t)
            if first and t - first >= 365 * DAY:
                c["longhaul"].append(t)
            if first and t - first >= 5 * 365 * DAY:
                c["patience"].append(t)
            st = store.get(str(a)) or {}
            tags = set(st.get("genres") or [])
            for bid, names in GENRE_TAGS.items():
                if tags & names:
                    c[bid].append(t)
                    if bid not in genre_hit:
                        genre_hit.add(bid)
                        c["allround"].append(t)
            for dev in st.get("developers") or []:
                dev_perfect.setdefault(dev, []).append(t)
    c["streak"] = _runs(days_list, 1)
    c["weeks"] = _runs(weeks_list, 7)
    out, run, best, prev = [], 0, 0, None
    for (y, m), t in months_list:  # Months in a row.
        run = run + 1 if prev and (y * 12 + m) - prev == 1 else 1
        prev = y * 12 + m
        while best < run:
            best += 1
            out.append(t)
    c["months"] = out
    c["bigday"] = _peaks(per_day)
    c["bigweek"] = _peaks(per_week)
    c["variety"] = _peaks({d: sorted(v.values()) for d, v in games_day.items()})
    c["fan"] = _peaks(dev_perfect) if dev_perfect else []
    for k in c:
        c[k] = sorted(c[k]) if k not in ("streak", "weeks", "months") else c[k]
    return c


def popped_counts(b) -> dict[str, int]:
    """What you did in Popped itself. No dates: Popped notes when it first saw each step."""
    u = b.user or {}
    import guides
    import goals

    try:
        n_guides = sum(1 for p in guides.folder().glob("*.json"))
    except OSError:
        n_guides = 0
    try:
        met = sum(1 for r in goals._load()["results"] if r.get("met"))
    except Exception:  # A damaged goals file counts as none.
        met = 0
    status = u.get("status") or {}
    n_status = len(u.get("tracked") or []) + sum(
        len(v) for v in status.values() if isinstance(v, list)
    )
    log = backend.load_json(backend.DATA / "sessions.json", [])
    sessions = len(log) if isinstance(log, list) else 0
    return {
        "p_plans": sum(1 for v in (u.get("plans") or {}).values() if v),
        "p_guides": n_guides,
        "p_goals": met,
        "p_counters": sum(
            len(v) for v in (u.get("counters") or {}).values() if isinstance(v, list)
        ),
        "p_status": n_status,
        "p_tags": sum(1 for v in (u.get("tags") or {}).values() if v),
        "p_scores": len(u.get("scores") or {}),
        "p_moments": sum(len(v) for v in (u.get("moments") or {}).values() if isinstance(v, list)),
        "p_deadlines": sum(
            1 for d in u.get("deadlines") or [] if isinstance(d, dict) and d.get("done")
        ),
        "p_sessions": sessions,
        "p_popups": len((b.settings or {}).get("own_popups") or {}),
    }


def work_out(b, ev: list) -> list[dict]:
    """Every badge with its count, step, the time each step was reached and what's next."""
    import quests

    hist = history(b, ev) | quests.badge_times(b)
    counts = popped_counts(b)
    seen = backend.load_json(backend.DATA / F_SEEN, {})
    seen = {k: t for k, t in seen.items() if isinstance(t, int)} if isinstance(seen, dict) else {}
    now, changed = int(time.time()), False
    out = []
    for bid, group, name, icon, how, steps, title, secret in BADGES:
        times = hist.get(bid) or []
        have = counts.get(bid, len(times))
        reached = []
        for i, n in enumerate(steps):
            # Popped's own badges stay yours when you remove tags, guides or counters later.
            if have < n and not (bid in counts and f"{bid}:{i}" in seen):
                break
            t = times[n - 1] if len(times) >= n else 0
            if not t:
                key = f"{bid}:{i}"
                if key not in seen:
                    seen[key], changed = now, True
                t = seen[key]
            reached.append(t)
        step = len(reached)
        nxt = steps[step] if step < 3 else steps[2]
        out.append(
            {
                "id": bid,
                "group": group,
                "name": name,
                "icon": icon,
                "how": how.replace("{n}", f"{nxt:,}"),
                "steps": list(steps),
                "have": have,
                "step": step,
                "times": reached,
                "title": title,
                "secret": secret,
            }
        )
    if changed:
        backend.save_json(backend.DATA / F_SEEN, seen)
    return out


def key(b) -> tuple:
    """Changes when something counted outside the library changes."""
    return tuple(sorted(popped_counts(b).items()))
