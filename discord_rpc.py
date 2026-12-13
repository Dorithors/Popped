"""Your Discord status through the Discord app on this PC.

Needs an application ID from https://discord.com/developers/applications (Settings › Discord).
Discord shows the application's name, so call it Popped.

Frames: [opcode int32][length int32][JSON]. op 0 = handshake, op 1 = command, op 2 = close.
"""

from __future__ import annotations

import json
import os
import re
import struct
import threading
import time
import uuid

import backend
import refresh

DEFAULTS = {
    "enabled": False,
    "client_id": "",
    "show_progress": True,
    "show_goal": True,
    "show_button": True,
    # Your own text with {placeholders}. Empty: Popped's own.
    "line1": "",
    "line2": "",
    "picture": "",  # With the mouse on the picture.
}
SAMPLE = {
    "game": "Hades",
    "unlocked": 41,
    "total": 63,
    "left": 22,
    "percent": "65%",
    "goal": "2/3",
    "session": 3,
    "last": "Is There No Escape?",
    "hours": "48h",
}
FIELD = re.compile(r"\{(\w+)\}")
BETWEEN = re.compile(r"(\s+[·|•–—-]\s+)")
CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps"
ICONS_FILE = (
    backend.DATA / "discord_icons.json"
)  # {appid: {"url", "at"}}: SteamGridDB icon per game.
HANDSHAKE, COMMAND = 0, 1


def fill(text: str, values: dict) -> str:
    """Your text with the placeholders filled in. A part with nothing to show is left out."""
    parts = BETWEEN.split(" ".join(str(text).split()))
    out = ""
    for i in range(0, len(parts), 2):
        names = [n.lower() for n in FIELD.findall(parts[i])]
        if not parts[i] or any(n in SAMPLE and values.get(n) in (None, "") for n in names):
            continue
        part = FIELD.sub(lambda m: str(values.get(m[1].lower(), m[0])), parts[i])
        out += (parts[i - 1] if out else "") + part
    return out


def fit(text: str) -> str:
    """Discord takes 2 to 128 characters."""
    text = text.encode("utf-16-le")[:256].decode("utf-16-le", "ignore").strip()
    return text if len(text) > 1 else ""


class Discord:
    def __init__(self, app):
        self.app = app
        self.pipe = None
        self.connected_id = ""
        self.last = None  # Last activity sent.
        self.status = "off"  # off, no_id, no_discord, connected, idle or error.
        self.test_until = 0.0  # A test status is showing until then.
        self.icons: dict | None = None
        self.icon_failed_at = 0.0
        self.lock = threading.Lock()

    @property
    def settings(self) -> dict:
        return {**DEFAULTS, **(self.app.settings.get("discord") or {})}

    @property
    def client_id(self) -> str:
        return str(self.settings.get("client_id") or "").strip()

    def send(self, op: int, payload: dict, timeout: float = 6.0) -> dict | None:
        """Writes one frame and reads Discord's answer, with a timeout."""
        pipe = self.pipe
        data = json.dumps(payload).encode("utf-8")
        answer: dict = {}

        def talk():
            try:
                if pipe is None:
                    raise OSError("Not connected to Discord")
                pipe.write(struct.pack("<ii", op, len(data)) + data)
                pipe.flush()
                head = pipe.read(8)
                if len(head) < 8:
                    raise OSError("Discord closed the connection")
                length = struct.unpack("<ii", head)[1]
                answer["body"] = pipe.read(length)
            except Exception as e:  # noqa: BLE001
                answer["error"] = e

        thread = threading.Thread(target=talk, daemon=True)
        thread.start()
        thread.join(timeout)
        if thread.is_alive():
            self.pipe = None  # Leave it, closing a pipe mid-read can block too.
            raise OSError("Discord didn't answer")
        if "error" in answer:
            raise OSError(str(answer["error"]))
        try:
            reply = json.loads(answer["body"].decode("utf-8", "replace"))
        except ValueError:
            return None
        if op == COMMAND and isinstance(reply, dict) and reply.get("evt") == "ERROR":
            raise ValueError(
                (reply.get("data") or {}).get("message") or "Discord refused the status"
            )
        return reply

    def set_activity(self, activity: dict | None):
        args: dict = {"pid": os.getpid()}
        if activity is not None:
            args["activity"] = activity
        self.send(COMMAND, {"cmd": "SET_ACTIVITY", "args": args, "nonce": str(uuid.uuid4())})

    def connect(self, client_id: str) -> bool:
        self.close()
        for number in range(10):
            try:
                self.pipe = open(rf"\\.\pipe\discord-ipc-{number}", "r+b", buffering=0)
            except OSError:
                continue
            try:
                reply = self.send(HANDSHAKE, {"v": 1, "client_id": client_id}) or {}
                if reply.get("evt") == "READY":
                    self.connected_id = client_id
                    return True
                message = (
                    reply.get("message")
                    or (reply.get("data") or {}).get("message")
                    or "Discord refused the application ID"
                )
                self.status = f"error: {message}"
            except OSError:
                pass
            self.close()
            return False
        self.status = "no_discord"
        return False

    def close(self):
        if self.pipe:
            try:
                self.pipe.close()
            except OSError:
                pass
        self.pipe, self.connected_id, self.last = None, "", None

    def sgdb_icon(self, appid: int) -> str:
        """The game's best icon from SteamGridDB, with your key. Cached per game."""
        key = str(self.app.settings.get("sgdb_key") or "").strip()
        if not key or time.time() - self.icon_failed_at < 600:  # After a failure, wait 10 minutes.
            return ""
        icons = self.icons
        if icons is None:
            icons = self.icons = backend.load_json(ICONS_FILE, {}) or {}
        found = icons.get(str(appid))
        if not found or (not found.get("url") and time.time() - found.get("at", 0) > 14 * 86400):
            try:
                url = refresh.sgdb_art(int(appid), key, ["icon"]).get("icon", "")
            except Exception:  # noqa: BLE001  Key refused or offline: use Steam's icon for now.
                self.icon_failed_at = time.time()
                return ""
            found = icons[str(appid)] = {"url": url, "at": time.time()}
            backend.save_json(ICONS_FILE, icons)
        return found.get("url") or ""

    def icon(self, appid: int) -> str:
        """A square picture of the game. With your SteamGridDB key its best icon, otherwise Steam's icon."""
        store = self.app.store.get(str(appid)) or {}
        game = self.app._games_by_id.get(appid) or {}
        return (
            self.sgdb_icon(appid)
            or (store.get("sgdb") or {}).get("icon")
            or backend.icon_url((store.get("assets") or {}).get("icon"))
            or backend.icon_url(game.get("icon"))
            or f"{CDN}/{appid}/header.jpg"
        )

    def values(self, session: dict) -> dict:
        """What the placeholders stand for in this session. Empty ones are left out."""
        appid = session["appid"]
        events = session.get("events") or []
        goal = session.get("goal") or []
        values = {
            # Others see this, so it's Steam's name, not yours.
            "game": self.app.real_name(appid) or session.get("name") or "A game",
            "goal": f"{sum(item['done'] for item in goal)}/{len(goal)}" if goal else "",
            "session": len(events) or "",
            "last": events[-1].get("name", "") if events else "",
        }
        owned = self.app.lib.get("owned", [])
        hours = next((g.get("playtime_h") or 0 for g in owned if g["appid"] == appid), 0)
        if hours >= 1:
            values["hours"] = f"{int(hours)}h"
        game = self.app._games_by_id.get(appid)
        if game and game["total_ach"]:
            unlocked = {a["api"] for a in game["achievements"] if a["achieved"]}
            new = {e["api"] for e in events} - unlocked
            total = game["total_ach"]
            got = min(total, len(unlocked) + len(new))
            values |= {
                "unlocked": got,
                "total": total,
                "left": total - got,
                "percent": f"{100 * got // total}%",
            }
        return values

    def normal(self, values: dict) -> dict:
        """Popped's own text."""
        settings = self.settings
        parts = []
        if settings["show_progress"]:
            done = values.get("left") == 0
            parts.append(
                "Perfect: {unlocked}/{total}" if done else "{unlocked}/{total} ({percent})"
            )
        if settings["show_goal"]:
            parts.append("goal {goal}")
        parts.append("{session} this session")
        return {"line1": "{game}", "line2": " · ".join(parts), "picture": "{game}"}

    def texts(self, values: dict, own: dict | None = None) -> dict:
        """The three texts, yours or Popped's own."""
        own = self.settings if own is None else own
        normal = self.normal(values)
        out = {
            key: fit(fill(str(own.get(key) or "").strip() or text, values))
            for key, text in normal.items()
        }
        for key in ("line1", "picture"):  # Nothing left to show: the game's name.
            out[key] = out[key] or fit(values["game"]) or f"{values['game']} on Steam"
        return out

    def build(self, values: dict, appid: int, start: float) -> dict:
        texts = self.texts(values)
        activity = {
            "details": texts["line1"],
            "timestamps": {"start": int(start)},
            "assets": {"large_image": self.icon(appid), "large_text": texts["picture"]},
        }
        if texts["line2"]:
            activity["state"] = texts["line2"]
        if self.settings["show_button"]:
            url = f"https://store.steampowered.com/app/{appid}"
            activity["buttons"] = [{"label": "View on Steam", "url": url}]
        return activity

    def activity(self) -> dict | None:
        """What to show for the live session. None when nothing runs."""
        session = self.app.session_status()
        if not session or not session.get("active"):
            return None
        return self.build(self.values(session), session["appid"], session["start"])

    def preview(self, own: dict) -> dict:
        """How this text looks, with your running game or a sample."""
        session = self.app.session_status()
        live = bool(session and session.get("active"))
        values = self.values(session) if live and session else SAMPLE
        used = {
            n
            for key in ("line1", "line2", "picture")
            for n in FIELD.findall(str(own.get(key) or ""))
        }
        return {
            **self.texts(values, own),
            "normal": self.normal(values),
            "live": live,
            "icon": self.icon(session["appid"] if live and session else 1145360),
            "unknown": sorted(n for n in used if n.lower() not in SAMPLE),
        }

    def update(self, force: bool = False):
        """Sends the current activity when it changed."""
        with self.lock:
            client_id = self.client_id
            if not self.settings["enabled"]:
                if self.pipe:
                    try:
                        self.set_activity(None)
                    except (OSError, ValueError):
                        pass
                    self.close()
                self.status = "off"
                return
            if not client_id.isdigit():
                self.status = "no_id"
                return
            if not force and time.time() < self.test_until:
                return
            activity = self.activity()
            if not force and activity == self.last and self.pipe:
                return
            try:
                if not self.pipe or self.connected_id != client_id:
                    if not activity and not force:
                        if self.status == "connected":
                            self.status = "idle"
                        return
                    if not self.connect(client_id):
                        return
                self.set_activity(activity)
                self.last = activity
                self.status = "connected"
                if not activity:  # Nothing running: let go of the pipe.
                    self.close()
                    self.status = "idle"
            except ValueError as e:  # Discord refused this activity.
                self.status = f"error: {e}"
                self.last = activity
            except OSError:
                self.close()
                self.status = "no_discord"

    def test(self) -> dict:
        """Shows a test status for 20 seconds."""
        client_id = self.client_id
        if not client_id.isdigit():
            return {
                "ok": False,
                "message": "Paste your Discord application ID first (numbers only).",
            }
        with self.lock:
            if not self.connect(client_id):
                if self.status == "no_discord":
                    return {"ok": False, "message": "Discord isn't running on this PC."}
                return {"ok": False, "message": self.status.replace("error: ", "")}
            try:
                self.set_activity(self.build(SAMPLE, 1145360, time.time()))
            except ValueError as e:
                return {
                    "ok": False,
                    "message": f"Something went wrong when sending the status: {e}",
                }
            except OSError as e:
                self.close()
                return {"ok": False, "message": f"{e}."}
            self.last = {"test": True}
            self.status = "connected"
            self.test_until = time.time() + 20
        threading.Timer(20.5, lambda: self.update(force=True)).start()
        return {
            "ok": True,
            "message": "The test status shows on your profile for 20 seconds. Don't see it? "
            "Turn on Share your activity status in Discord's Settings › Activity Privacy.",
        }

    def start(self):
        def loop():
            while True:
                try:
                    self.update()
                except Exception:  # noqa: BLE001
                    pass
                time.sleep(15)

        threading.Thread(target=loop, daemon=True, name="discord").start()
        return self


# What the UI calls.
class DiscordApi:
    """What the UI calls: Discord status."""

    _b: backend.Backend

    # Discord status.
    def _discord(self):

        d = self._b.ui_hooks.get("discord")
        if not d:  # Browser mode: Test still works.
            d = self._b.ui_hooks["discord"] = Discord(self._b)
        return d

    def discord_status(self):
        d = self._discord()
        d.update()
        return {"status": d.status, "preview": d.activity()}

    def discord_preview(self, own=None):
        """How your text looks before you save it."""
        d = self._discord()
        return d.preview(own if isinstance(own, dict) else d.settings)

    def discord_test(self):
        return self._discord().test()
