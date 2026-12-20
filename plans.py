"""Sharing hunt plans: a .poppedplan file with the order, and if you like notes, video moments and a session goal.

Opening one shows it next to yours first. Using it replaces your order; `user.plan_undo` keeps
what you had, so it can be put back.
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

import backend
import moments

EXT = ".poppedplan"
FILE_MAX = 8 * 1024 * 1024
ORDER_MOST = 500
GOAL_MOST = 12


class BadPlan(ValueError):
    pass


def _api(x) -> str:
    return str(x or "")[:200] if isinstance(x, str) else ""


def _apis(xs, most) -> list:
    out = []
    for x in xs if isinstance(xs, list) else []:
        a = _api(x)
        if a and a not in out:
            out.append(a)
        if len(out) >= most:
            break
    return out


def _notes(d) -> dict:
    out = {}
    for k, v in d.items() if isinstance(d, dict) else []:
        k = _api(k)
        if k and isinstance(v, str) and v.strip() and len(out) < ORDER_MOST:
            out[k] = v.strip()[: backend.NOTE_MAX]
    return out


def clean(u: dict) -> None:
    raw = u.get("plan_undo")
    out = {}
    for appid, x in raw.items() if isinstance(raw, dict) else []:
        if str(appid).isdigit() and isinstance(x, dict):
            out[str(int(appid))] = {
                "plan": _apis(x.get("plan"), ORDER_MOST),
                "notes": _notes(x.get("notes")),
                "goal": x.get("goal") if isinstance(x.get("goal"), dict) else None,
                "goal_set": x.get("goal_set") is True,
                "moments": [
                    m
                    for m in (
                        moments.one(y)
                        for y in x.get("moments") or []
                        if isinstance(x.get("moments"), list)
                    )
                    if m
                ]
                if isinstance(x.get("moments"), list)
                else [],
                "from": str(x.get("from") or "")[:120],
                "at": int(x.get("at") or 0) if str(x.get("at") or "0").isdigit() else 0,
            }
    u["plan_undo"] = out


def unpack(text: str) -> dict:
    try:
        data = json.loads(text)
    except ValueError as error:
        raise BadPlan("That doesn't look like a Popped hunt plan.") from error
    if not isinstance(data, dict) or data.get("popped_plan") != 1:
        raise BadPlan("That doesn't look like a Popped hunt plan.")
    try:
        appid = int(data.get("appid"))
    except (TypeError, ValueError) as error:
        raise BadPlan("This plan doesn't say which game it's for.") from error
    order = _apis(data.get("order"), ORDER_MOST)
    if not order or appid <= 0:
        raise BadPlan("This plan is empty.")
    raw = data.get("moments") if isinstance(data.get("moments"), list) else []
    return {
        "appid": appid,
        "game": re.sub(r"[<>\"]", "", str(data.get("game") or ""))[:120],
        "by": re.sub(r"[<>\"]", "", str(data.get("by") or ""))[:64],
        "order": order,
        "notes": _notes(data.get("notes")),
        "moments": [m for m in (moments.one(x) for x in raw[: moments.MOST]) if m],
        "goal": _apis(data.get("goal"), GOAL_MOST),
    }


def file_name(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip(" .")[:80] or "Popped"


class PlansApi:
    _b: backend.Backend

    def _plan_game(self, appid: int):
        return next((g for g in self._b.lib.get("games", []) if g.get("appid") == appid), None)

    def plan_share(self, appid, order, parts):
        """Saves the plan as a file in Downloads\\Popped. `order` is the one on screen (yours or auto)."""
        appid, u = int(appid), self._b.user
        g = self._plan_game(appid)
        apis = {a.get("api") for a in (g or {}).get("achievements", [])}
        order = [a for a in _apis(order, ORDER_MOST) if a in apis]
        if not order:
            return {"ok": False, "message": "This plan is empty."}
        parts = set(parts) if isinstance(parts, list) else set()
        goal = u.get("session_goal") or {}
        data = {
            "popped_plan": 1,
            "appid": appid,
            "game": self._b.real_name(appid) or "",
            "by": str((self._b.lib.get("player") or {}).get("name") or "")[:64],
            "order": order,
            "notes": {
                k: v for k, v in (u.get("ach_notes", {}).get(str(appid)) or {}).items() if k in apis
            }
            if "notes" in parts
            else {},
            "moments": [
                {k: m[k] for k in ("api", "vid", "t", "title", "channel")}
                for m in moments.of_game(self._b, appid)
            ]
            if "moments" in parts
            else [],
            "goal": [a for a in goal.get("apis", []) if a in apis]
            if "goal" in parts and goal.get("appid") == appid
            else [],
            "made": int(time.time()),
        }
        try:
            out = backend.downloads_dir() / "Popped"
            out.mkdir(parents=True, exist_ok=True)
            stem = file_name(f"{data['game'] or 'Game'} hunt plan")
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

    def plan_read(self, text):
        """Someone's plan, checked, for the preview. Nothing changes yet."""
        try:
            p = unpack(text)
        except BadPlan as error:
            return {"ok": False, "message": str(error)}
        g = self._plan_game(p["appid"])
        if not g:
            return {
                "ok": False,
                "message": f"This plan is for {p['game'] or 'a game'} you don't have in Popped.",
            }
        apis = {a.get("api") for a in g.get("achievements", [])}
        p["order"] = [a for a in p["order"] if a in apis]
        if not p["order"]:
            return {
                "ok": False,
                "message": "None of the achievements in this plan are in your copy of the game.",
            }
        p["notes"] = {k: v for k, v in p["notes"].items() if k in apis}
        p["moments"] = [m for m in p["moments"] if m["api"] in apis]
        locked = {a.get("api") for a in g.get("achievements", []) if not a.get("achieved")}
        p["goal"] = [a for a in p["goal"] if a in locked]  # Only what you still need.
        mine = self._b.user.get("ach_notes", {}).get(str(p["appid"])) or {}
        have = {(m["api"], m["vid"], m["t"]) for m in moments.of_game(self._b, p["appid"])}
        p["new_notes"] = len([k for k in p["notes"] if k not in mine])
        p["new_moments"] = len(
            [m for m in p["moments"] if (m["api"], m["vid"], m["t"]) not in have]
        )
        p["game"] = self._b.real_name(p["appid"]) or p["game"]
        p["ok"] = True
        return p

    def plan_use(self, text, goal=True):
        """Uses someone's plan: their order, their notes where you have none, their moments, their goal."""
        p = self.plan_read(text)
        if not p.get("ok"):
            return p
        u, key = self._b.user, str(p["appid"])
        notes = u.setdefault("ach_notes", {}).setdefault(key, {})
        before = {
            "plan": list(u.get("plans", {}).get(key) or []),
            "notes": dict(notes),
            "goal": u.get("session_goal") if p["goal"] and goal else None,
            "goal_set": bool(p["goal"] and goal),
            "moments": moments.of_game(self._b, p["appid"]),
            "from": p["by"] or p["game"],
            "at": int(time.time()),
        }
        u.setdefault("plans", {})[key] = p["order"]
        for k, v in p["notes"].items():
            notes.setdefault(k, v)
        if not notes:
            u["ach_notes"].pop(key, None)
        moments.merge(self._b, p["appid"], p["moments"])
        if p["goal"] and goal:
            u["session_goal"] = {"appid": p["appid"], "apis": p["goal"], "t": time.time()}
        u.setdefault("plan_undo", {})[key] = before
        self._b.save_user()
        return {"ok": True, "appid": p["appid"], "game": p["game"]}

    def plan_undo(self, appid):
        """Puts back what you had before using someone's plan."""
        u, key = self._b.user, str(int(appid))
        x = (u.get("plan_undo") or {}).pop(key, None)
        if not x:
            return {"ok": False, "message": "There's nothing to put back."}
        if x["plan"]:
            u.setdefault("plans", {})[key] = x["plan"]
        else:
            u.setdefault("plans", {}).pop(key, None)
        if x["notes"]:
            u.setdefault("ach_notes", {})[key] = x["notes"]
        else:
            u.setdefault("ach_notes", {}).pop(key, None)
        if x["moments"]:
            u.setdefault("moments", {})[key] = x["moments"]
        else:
            u.setdefault("moments", {}).pop(key, None)
        if x["goal_set"] and (u.get("session_goal") or {}).get("appid") == int(appid):
            u["session_goal"] = x["goal"]
        self._b.save_user()
        return {"ok": True}

    def plan_undo_info(self, appid):
        x = (self._b.user.get("plan_undo") or {}).get(str(int(appid)))
        return {"from": x["from"], "at": x["at"]} if x else None

    def plan_peek(self, path: Path) -> dict:
        """A .poppedplan file you double-clicked: its text, for the preview."""
        try:
            if path.stat().st_size > FILE_MAX:
                return {"error": "This file is too big."}
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            return {"error": "Something went wrong when reading this file."}
        p = self.plan_read(text)
        return {**p, "text": text} if p.get("ok") else {"error": p["message"]}
