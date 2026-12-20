"""Your own tags and scores for games.

user.tag_defs = [{"id": "t1a2b3c4", "name": "Comfort game", "color": "grey"}], in your order.
user.tags = {"<appid>": ["t1a2b3c4", ...]}, user.scores = {"<appid>": 1..10}.
"""

from __future__ import annotations

import re
import secrets

COLORS = ("grey", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink")
MOST_TAGS = 100
MOST_PER_GAME = 20
ID = re.compile(r"t[0-9a-f]{8}$")


def clean_tag_name(name) -> str:
    if not isinstance(name, str):
        return ""
    return re.sub(r"[<>\"]", "", " ".join(name.split()))[:40].strip()


def clean(user: dict) -> None:
    defs, seen, names = [], set(), set()
    for d in user.get("tag_defs") if isinstance(user.get("tag_defs"), list) else []:
        if not isinstance(d, dict) or not ID.fullmatch(str(d.get("id", ""))):
            continue
        name = clean_tag_name(d.get("name"))
        if not name or d["id"] in seen or name.lower() in names:
            continue
        seen.add(d["id"])
        names.add(name.lower())
        defs.append(
            {
                "id": d["id"],
                "name": name,
                "color": d.get("color") if d.get("color") in COLORS else "grey",
            }
        )
    user["tag_defs"] = defs[:MOST_TAGS]
    seen = {d["id"] for d in user["tag_defs"]}
    tags = user.get("tags") if isinstance(user.get("tags"), dict) else {}
    user["tags"] = {}
    for k, v in tags.items():
        if str(k).isdigit() and isinstance(v, list):
            ids = [t for t in dict.fromkeys(v) if isinstance(t, str) and t in seen][:MOST_PER_GAME]
            if ids:
                user["tags"][str(k)] = ids
    scores = user.get("scores") if isinstance(user.get("scores"), dict) else {}
    user["scores"] = {
        str(k): int(v)
        for k, v in scores.items()
        if str(k).isdigit()
        and isinstance(v, (int, float))
        and not isinstance(v, bool)
        and 1 <= v <= 10
    }


def fields(user: dict, appid: int) -> dict:
    return {"tags": user["tags"].get(str(appid), []), "score": user["scores"].get(str(appid))}


class OwnTagsApi:
    def _tags_saved(self):
        self._b.save_user()
        return {"ok": True, "defs": self._b.user["tag_defs"]}

    def tag_defs(self):
        return self._b.user["tag_defs"]

    def new_tag(self, name, color="grey"):
        u = self._b.user
        name = clean_tag_name(name)
        if not name:
            return {"ok": False, "message": "Give the tag a name."}
        old = next((d for d in u["tag_defs"] if d["name"].lower() == name.lower()), None)
        if old:
            return {"ok": True, "id": old["id"], "defs": u["tag_defs"]}
        if len(u["tag_defs"]) >= MOST_TAGS:
            return {"ok": False, "message": f"{MOST_TAGS} tags is the most."}
        tid = "t" + secrets.token_hex(4)
        u["tag_defs"].append(
            {"id": tid, "name": name, "color": color if color in COLORS else "grey"}
        )
        return {**self._tags_saved(), "id": tid}

    def edit_tag(self, tid, name=None, color=None):
        u = self._b.user
        d = next((d for d in u["tag_defs"] if d["id"] == tid), None)
        if not d:
            return {"ok": False, "message": "That tag isn't there any more."}
        if name is not None:
            name = clean_tag_name(name)
            if not name:
                return {"ok": False, "message": "Give the tag a name."}
            if any(x is not d and x["name"].lower() == name.lower() for x in u["tag_defs"]):
                return {"ok": False, "message": "You already have a tag with that name."}
            d["name"] = name
        if color in COLORS:
            d["color"] = color
        return self._tags_saved()

    def remove_tag(self, tid):
        u = self._b.user
        u["tag_defs"] = [d for d in u["tag_defs"] if d["id"] != tid]
        for k in list(u["tags"]):
            u["tags"][k] = [t for t in u["tags"][k] if t != tid]
            if not u["tags"][k]:
                del u["tags"][k]
        return self._tags_saved()

    def tag_order(self, ids):
        u = self._b.user
        if not isinstance(ids, list):
            return {"ok": False}
        by = {d["id"]: d for d in u["tag_defs"]}
        named = [by[t] for t in dict.fromkeys(ids) if t in by]
        u["tag_defs"] = named + [d for d in u["tag_defs"] if d not in named]
        return self._tags_saved()

    def set_game_tags(self, appid, ids):
        u = self._b.user
        appid = int(appid)
        known = {d["id"] for d in u["tag_defs"]}
        ids = [t for t in dict.fromkeys(ids or []) if t in known][:MOST_PER_GAME]
        if ids:
            u["tags"][str(appid)] = ids
        else:
            u["tags"].pop(str(appid), None)
        self._b.save_user()
        return {"ok": True}

    def set_score(self, appid, score):
        u = self._b.user
        appid = int(appid)
        if score in (None, "", 0):
            u["scores"].pop(str(appid), None)
        else:
            score = int(score)
            if not 1 <= score <= 10:
                return {"ok": False}
            u["scores"][str(appid)] = score
        self._b.save_user()
        return {"ok": True}
