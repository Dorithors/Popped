"""Your own guides: one per game, written in a small Markdown, with pictures and achievement links.

A guide is `guides/<appid>.json` {text, at}; its pictures are `guides/<appid>/<12 hex>.<ext>`.
In the text: `# Heading`, `- [ ] step` / `- [x] done`, `![caption](pic:<name>)` and `{{ach:<apiname>}}`.
A heading with an achievement in it is that achievement's section, shown in its panel too.
Shared as a .poppedguide file: JSON with the text and the pictures it uses.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
import secrets
import shutil
import time
from pathlib import Path

import backend
import moments
import ownart
import steamlocal

TEXT_MAX = 200_000
PIC_MAX = 15 * 1024 * 1024
PICS_MOST = 200
FILE_MAX = 120 * 1024 * 1024
EXT = ".poppedguide"
PIC_NAME = re.compile(r"^[0-9a-f]{12}\.(?:png|jpg|webp|gif)$")
PIC_REF = re.compile(r"\(pic:([0-9a-f]{12}\.(?:png|jpg|webp|gif))\)")


class BadGuide(ValueError):
    pass


def folder() -> Path:
    return backend.DATA / "guides"


def text_file(appid: int) -> Path:
    return folder() / f"{int(appid)}.json"


def pic_dir(appid: int) -> Path:
    return folder() / str(int(appid))


def pic_path(appid: int, name: str) -> Path | None:
    if not PIC_NAME.match(name or ""):
        return None
    p = pic_dir(appid) / name
    return p if p.is_file() else None


def load(appid: int) -> dict:
    g = backend.load_json(text_file(appid), {})
    if not isinstance(g, dict) or not isinstance(g.get("text"), str):
        return {"text": "", "at": 0}
    return {
        "text": g["text"][:TEXT_MAX],
        "at": int(g.get("at") or 0),
        "from": str(g.get("from") or "")[:80],
    }


def save(appid: int, text: str, theirs: str = "") -> dict:
    text = str(text or "").replace("\r\n", "\n")[:TEXT_MAX]
    if not text.strip():
        text_file(appid).unlink(missing_ok=True)
        return {"text": "", "at": 0}
    old = load(appid)
    g = {"text": text, "at": int(time.time()), "from": theirs or old.get("from", "")}
    folder().mkdir(parents=True, exist_ok=True)
    backend.save_json(text_file(appid), g)
    return g


def add_picture(appid: int, raw: bytes) -> str:
    if len(raw) > PIC_MAX:
        raise BadGuide("That picture is over 15 MB.")
    ext = ownart.extension(raw)
    if not ext:
        raise BadGuide("Pick a PNG, JPG, WebP or GIF picture.")
    d = pic_dir(appid)
    if d.is_dir() and sum(1 for _ in d.iterdir()) >= PICS_MOST:
        raise BadGuide(f"A guide can have {PICS_MOST} pictures.")
    d.mkdir(parents=True, exist_ok=True)
    name = secrets.token_hex(6) + ext
    (d / name).write_bytes(raw)
    return name


def used_pictures(text: str) -> list[str]:
    return list(dict.fromkeys(PIC_REF.findall(text or "")))


def pack(b, appid: int) -> dict:
    g = load(appid)
    pics = {}
    for name in used_pictures(g["text"]):
        p = pic_path(appid, name)
        if p:
            pics[name] = base64.b64encode(p.read_bytes()).decode("ascii")
    return {
        "popped_guide": 1,
        "appid": int(appid),
        "game": b.real_name(int(appid)) or "",
        "text": g["text"],
        "pictures": pics,
        "moments": [
            {k: m[k] for k in ("api", "vid", "t", "title", "channel")}
            for m in moments.of_game(b, appid)
        ],
        "made": int(time.time()),
    }


def unpack(text: str) -> dict:
    try:
        data = json.loads(text)
    except ValueError as error:
        raise BadGuide("That doesn't look like a Popped guide.") from error
    if not isinstance(data, dict) or data.get("popped_guide") != 1:
        raise BadGuide("That doesn't look like a Popped guide.")
    try:
        appid = int(data.get("appid"))
    except (TypeError, ValueError) as error:
        raise BadGuide("This guide doesn't say which game it's for.") from error
    body = data.get("text")
    if not isinstance(body, str) or not body.strip():
        raise BadGuide("This guide is empty.")
    pics = {}
    for name, b64 in (
        (data.get("pictures") or {}).items() if isinstance(data.get("pictures"), dict) else []
    ):
        if not PIC_NAME.match(str(name)) or not isinstance(b64, str) or len(pics) >= PICS_MOST:
            continue
        try:
            raw = base64.b64decode(b64, validate=True)
        except (binascii.Error, ValueError):
            continue
        if len(raw) <= PIC_MAX and ownart.extension(raw) == "." + name.rsplit(".", 1)[1]:
            pics[name] = raw
    raw = data.get("moments") if isinstance(data.get("moments"), list) else []
    shared = [m for m in (moments.one(x) for x in raw[: moments.MOST]) if m]
    return {
        "appid": appid,
        "game": re.sub(r"[<>\"]", "", str(data.get("game") or ""))[:120],
        "text": body.replace("\r\n", "\n")[:TEXT_MAX],
        "pictures": pics,
        "moments": shared,
    }


def put(appid: int, g: dict) -> None:
    """A guide from a file takes the place of yours, pictures and all."""
    shutil.rmtree(pic_dir(appid), ignore_errors=True)
    d = pic_dir(appid)
    if g["pictures"]:
        d.mkdir(parents=True, exist_ok=True)
    for name, raw in g["pictures"].items():
        (d / name).write_bytes(raw)
    save(appid, g["text"], theirs=g["game"] or "a file")


def file_name(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip(" .")[:80] or "Popped"


class GuidesApi:
    _b: backend.Backend

    def guide(self, appid):
        appid = int(appid)
        return {**load(appid), "appid": appid, "game": self._b.real_name(appid) or ""}

    def guide_save(self, appid, text):
        g = save(int(appid), text)
        return {"ok": True, "at": g["at"]}

    def guide_list(self):
        out = []
        for p in folder().glob("*.json") if folder().is_dir() else []:
            if not p.stem.isdigit() or not self._b.real_name(int(p.stem)):
                continue  # Not a guide, or for a game that isn't in your library (any more).
            g = load(int(p.stem))
            if g["text"]:
                steps = re.findall(r"^\s*[-*]\s+\[([ xX])\]", g["text"], re.M)
                first = next(
                    (ln.lstrip("# ").strip() for ln in g["text"].split("\n") if ln.strip()), ""
                )
                out.append(
                    {
                        "appid": int(p.stem),
                        "name": self._b.real_name(int(p.stem)) or "",
                        "at": g["at"],
                        "title": first[:120],
                        "size": len(g["text"]),
                        "from": g.get("from", ""),
                        "steps": len(steps),
                        "done": sum(s != " " for s in steps),
                    }
                )
        return sorted(out, key=lambda x: -x["at"])

    def guide_delete(self, appid):
        appid = int(appid)
        text_file(appid).unlink(missing_ok=True)
        shutil.rmtree(pic_dir(appid), ignore_errors=True)
        return {"ok": True}

    def guide_picture(self, appid, b64):
        """A picture from a file (base64 from the page)."""
        try:
            raw = base64.b64decode(str(b64 or "").split(",")[-1], validate=True)
            return {"ok": True, "name": add_picture(int(appid), raw)}
        except (binascii.Error, ValueError) as error:
            return {
                "ok": False,
                "message": str(error)
                if isinstance(error, BadGuide)
                else "Pick a PNG, JPG, WebP or GIF picture.",
            }

    def guide_shot(self, appid, shot):
        """One of your Steam screenshots of this game, copied into the guide."""
        steamid = (self._b.lib.get("player") or {}).get("steamid")
        p = steamlocal.shot_path(steamid, int(appid), str(shot or ""), False)
        if not p:
            return {"ok": False, "message": "That screenshot isn't there any more."}
        try:
            return {"ok": True, "name": add_picture(int(appid), Path(p).read_bytes())}
        except (OSError, BadGuide) as error:
            return {"ok": False, "message": str(error)}

    def _guide_put(self, appid: int, g: dict) -> int:
        put(appid, g)
        n = moments.merge(self._b, appid, g["moments"])
        if n:
            self._b.save_user()
        return n

    def guide_share(self, appid):
        """Saves the guide as a file in Downloads\\Popped, to send to someone."""
        appid = int(appid)
        if not load(appid)["text"]:
            return {"ok": False, "message": "This guide is empty."}
        try:
            data = pack(self._b, appid)
            out = backend.downloads_dir() / "Popped"
            out.mkdir(parents=True, exist_ok=True)
            stem = file_name(f"{data['game'] or 'Game'} guide")
            path, n = out / f"{stem}{EXT}", 2
            while path.exists():
                path, n = out / f"{stem} ({n}){EXT}", n + 1
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        except OSError as error:
            return {
                "ok": False,
                "message": f"Something went wrong when saving the file ({error.strerror or error}).",
            }
        return {"ok": True, "path": str(path)}

    def guide_import(self, text, replace=False):
        """A guide from someone's file. Asks first when you have a guide for that game."""
        try:
            g = unpack(text)
        except BadGuide as error:
            return {"ok": False, "message": str(error)}
        game = self._b.real_name(g["appid"])
        if not game:
            return {
                "ok": False,
                "message": f"This guide is for {g['game'] or 'a game'} you don't have in Popped.",
            }
        if load(g["appid"])["text"] and not replace:
            return {"ok": False, "exists": True, "appid": g["appid"], "game": game}
        n = self._guide_put(g["appid"], g)
        return {
            "ok": True,
            "appid": g["appid"],
            "game": game,
            "pictures": len(g["pictures"]),
            "moments": n,
        }

    def guide_peek(self, path: Path) -> dict:
        """A .poppedguide file you double-clicked: what's in it."""
        self._guide_file = None
        try:
            if path.stat().st_size > FILE_MAX:
                raise BadGuide("This file is too big.")
            g = unpack(path.read_text(encoding="utf-8"))
        except BadGuide as error:
            return {"error": str(error)}
        except (OSError, UnicodeDecodeError):
            return {"error": "Something went wrong when reading this file."}
        if not self._b.real_name(g["appid"]):
            return {"error": f"This guide is for {g['game'] or 'a game'} you don't have in Popped."}
        self._guide_file = path
        return {
            "appid": g["appid"],
            "game": self._b.real_name(g["appid"]) or g["game"],
            "pictures": len(g["pictures"]),
            "exists": bool(load(g["appid"])["text"]),
        }

    def guide_add_opened(self):
        path = getattr(self, "_guide_file", None)
        if not path:
            return {"ok": False, "message": "Open the file again."}
        self._guide_file = None
        try:
            return self.guide_import(path.read_text(encoding="utf-8"), True)
        except (OSError, UnicodeDecodeError):
            return {"ok": False, "message": "Something went wrong when reading this file."}
