"""Interactive maps for the in-game companion.

Map Genie and IGN publish lists of their maps (Map Genie's sitemap, IGN's /maps index). Popped reads those
two lists once a week, matches your game's name against them, and shows the chosen map page inside the
companion as it is, the same as visiting it in a browser. Nothing from those sites is copied or re-hosted.

When neither site has a map, you can make your own: pick a map image, place pins, link them to achievements,
tick them off (stored in data/maps/<appid>.<ext> and user.json "pinmaps").
"""
from __future__ import annotations

import base64
import re
import unicodedata
from difflib import SequenceMatcher

import backend
import feeds

MAPS_DIR = backend.DATA / "maps"


def _index() -> dict:
    """{"mapgenie": {game_slug: [map_slug, ...]}, "ign": {game_slug: [map_slug or "", ...]}}, refreshed weekly."""
    def build():
        mg: dict[str, list[str]] = {}
        body = feeds.get_bytes("https://mapgenie.io/sitemap.xml")
        for game, m in re.findall(r"<loc>https://mapgenie\.io/([a-z0-9-]+)/maps/([a-z0-9-]+)</loc>", (body or b"").decode("utf-8", "replace")):
            mg.setdefault(game, [])
            if m not in mg[game]:
                mg[game].append(m)
        ign: dict[str, list[str]] = {}
        body = feeds.get_bytes("https://www.ign.com/maps")
        for game, m in re.findall(r'href="(?:https://www\.ign\.com)?/maps/([a-z0-9-]+)(?:/([a-z0-9-]+))?"', (body or b"").decode("utf-8", "replace")):
            ign.setdefault(game, [])
            if m not in ign[game]:
                ign[game].append(m)
        if not mg and not ign:
            raise RuntimeError("Couldn't load the map lists.")
        return {"mapgenie": mg, "ign": ign}
    return feeds.cached("maps:index", "sh", build)


def _slug(name: str) -> str:
    n = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"[™®©']", "", n)
    n = re.sub(r"\b(the|game of the year|goty|definitive|remastered|enhanced|complete|edition|deluxe)\b", " ", n)
    n = re.sub(r"[^a-z0-9]+", "-", n).strip("-")
    roman = {"ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8"}
    return "-".join(roman.get(t, t) for t in n.split("-") if t)


def _acronym(slug: str) -> str:
    """"grand-theft-auto-5" -> "gta-5" (sites often use the short name: IGN's gta-5, Map Genie's gta5)."""
    words = [t for t in slug.split("-") if not t.isdigit()]
    nums = [t for t in slug.split("-") if t.isdigit()]
    if len(words) < 3 or (not nums and len(words) < 4):   # "gta" alone would match too much
        return ""
    return "-".join(["".join(w[0] for w in words)] + nums)


def _variants(name: str) -> list[str]:
    """The game's name as slugs, most specific first: full name, the part before a colon or dash when it
    has a number ("The Witcher 3: Wild Hunt" -> "witcher-3"), "Legacy" dropped after a number ("Grand Theft Auto V
    Legacy" -> "grand-theft-auto-5"), and the acronym of each."""
    out = [_slug(name)]
    if re.search(r"[:–-]\s", name):
        base = _slug(re.split(r"[:–-]\s", name)[0])
        if re.search(r"\d", base):   # "witcher-3" is specific; "hollow-knight" (Silksong) or "fallout" (New Vegas) isn't
            out.append(base)
    for v in list(out):
        out.append(re.sub(r"(\d)-legacy$", r"\1", v))
    for v in list(out):
        out.append(_acronym(v))
    return [v for i, v in enumerate(out) if v and v not in out[:i]]


def _score(site_slug: str, want: str) -> float:
    g = _slug(site_slug.replace("-", " "))          # the site's slug, normalised the same way ("grand-theft-auto-ii")
    if g == want or g.replace("-", "") == want.replace("-", ""):   # "gta5" == "gta-5"
        return 1.0
    nums = lambda x: {t for t in x.split("-") if t.isdigit()}
    if nums(g) != nums(want):   # "red-dead-redemption" is not "red-dead-redemption-2"
        return 0.0
    a, b = set(g.split("-")), set(want.split("-"))
    if a and a <= b:   # "hollow-knight" inside "hollow-knight-silksong" is NOT a match unless the name is just that
        return 0.92 - 0.12 * len(b - a)
    return SequenceMatcher(None, g, want).ratio() * 0.85


def _framable(url: str) -> bool:
    """Can the page be shown inside the companion? Some (older Map Genie maps) forbid framing."""
    def build():
        try:
            r = backend.session.get(url, headers=feeds.UA, timeout=12, stream=True)
            xfo = (r.headers.get("x-frame-options") or "").lower()
            csp = (r.headers.get("content-security-policy") or "").lower()
            r.close()
        except Exception:  # noqa: BLE001  unknown: try the frame
            return {"ok": True}
        fa = re.search(r"frame-ancestors([^;]*)", csp)
        return {"ok": not (xfo in ("deny", "sameorigin") or (fa and "*" not in fa.group(1)))}
    return bool(feeds.cached(f"maps:frame:{url}", "sh", build).get("ok", True))


def _mapgenie_probe(variants: list[str]) -> list[dict]:
    """Map Genie's sitemap leaves out some older maps that live at the site's root (mapgenie.io/gta5,
    mapgenie.io/fallout-4). Ask for the game's page directly under each name variant."""
    def build():
        failed = False
        for v in variants:
            for cand in dict.fromkeys((v, v.replace("-", ""))):
                try:
                    r = backend.session.get(f"https://mapgenie.io/{cand}", headers=feeds.UA, timeout=12, allow_redirects=False)
                except Exception:  # noqa: BLE001
                    failed = True
                    continue
                if r.status_code != 200 or "404" in (re.search(r"<title>(.*?)</title>", r.text, re.S) or [None, ""])[1]:
                    continue
                maps = list(dict.fromkeys(re.findall(rf'href="(?:https://mapgenie\.io)?/{re.escape(cand)}/maps/([a-z0-9-]+)"', r.text)))
                rows = [{"title": m.replace("-", " ").title(), "url": f"https://mapgenie.io/{cand}/maps/{m}", "game": cand} for m in maps]
                title = (re.search(r"<title>(.*?)(?:\||</title>)", r.text, re.S) or [None, ""])[1].strip()
                return {"rows": rows or [{"title": re.sub(r"\s*(Interactive )?Map.*$", "", title) or "Map", "url": f"https://mapgenie.io/{cand}", "game": cand}]}
        if failed:
            raise RuntimeError("Couldn't reach Map Genie.")   # not cached as "none": asked again next time
        return {"rows": []}
    return feeds.cached("maps:probe:" + "|".join(variants), "sh", build).get("rows") or []


def find(name: str) -> dict:
    """Map pages for a game, best matches first, from both sites. Each row says whether it can be
    shown inside the companion ("embed"); the rest open in the browser."""
    idx = _index()
    variants = _variants(name)
    out = {}
    for site, games in (("mapgenie", idx.get("mapgenie") or {}), ("ign", idx.get("ign") or {})):
        # the full name counts most; shortened names and acronyms only win when nothing closer exists
        best = sorted(((max(_score(g, v) * (1 if i == 0 else 0.97) for i, v in enumerate(variants)), g) for g in games), reverse=True)[:1]
        rows = []
        for sc, g in best:
            if sc < 0.78:
                continue
            for m in games[g]:
                if site == "mapgenie":
                    url = f"https://mapgenie.io/{g}/maps/{m}"
                else:
                    url = f"https://www.ign.com/maps/{g}/{m}" if m else f"https://www.ign.com/maps/{g}"
                rows.append({"title": (m or g).replace("-", " ").title(), "url": url, "game": g, "score": round(sc, 2)})
        if site == "mapgenie" and not rows:
            rows = _mapgenie_probe(variants)
        out[site] = rows[:12]
    from concurrent.futures import ThreadPoolExecutor
    first = {}   # one check per site and game: their maps share the same rules
    for site in ("mapgenie", "ign"):
        for r in out[site]:
            first.setdefault((site, r["game"]), r["url"])
    with ThreadPoolExecutor(4) as ex:
        ok = dict(zip(first, ex.map(_framable, first.values())))
    for site in ("mapgenie", "ign"):
        for r in out[site]:
            r["embed"] = ok[(site, r["game"])]
    return {**out, "error": idx.get("error", "")}


# --------------------------------------------------------------------------- #
# your own map: an image plus pins
# --------------------------------------------------------------------------- #
IMG_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}


def save_image(appid: int, data_url: str) -> str:
    m = re.match(r"^data:(image/(?:png|jpeg|webp|gif));base64,(.+)$", data_url or "", re.S)
    if not m:
        raise ValueError("Pick a PNG, JPG, WebP or GIF image.")
    raw = base64.b64decode(m.group(2))
    if len(raw) > 25 * 1024 * 1024:
        raise ValueError("That image is over 25 MB.")
    MAPS_DIR.mkdir(parents=True, exist_ok=True)
    for old in MAPS_DIR.glob(f"{int(appid)}.*"):
        old.unlink(missing_ok=True)
    name = f"{int(appid)}.{IMG_EXT[m.group(1)]}"
    (MAPS_DIR / name).write_bytes(raw)
    return name


def image_path(appid: int):
    for p in MAPS_DIR.glob(f"{int(appid)}.*"):
        if p.suffix.lower() in (".png", ".jpg", ".webp", ".gif"):
            return p
    return None
