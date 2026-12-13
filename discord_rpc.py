"""Your Discord status through the Discord app on this PC.

Needs an application ID from https://discord.com/developers/applications (Settings › Discord).
Discord shows the application's name, so call it Popped.

Frames: [opcode int32][length int32][JSON]. op 0 = handshake, op 1 = command, op 2 = close.
"""

from __future__ import annotations

import json
import os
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
}
CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps"
ICONS_FILE = (
    backend.DATA / "discord_icons.json"
)  # {appid: {"url", "at"}}: SteamGridDB icon per game.
HANDSHAKE, COMMAND = 0, 1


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

    def activity(self) -> dict | None:
        """What to show for the live session. None when nothing runs."""
        settings = self.settings
        session = self.app.session_status()
        if not session or not session.get("active"):
            return None
        appid = session["appid"]
        game = self.app._games_by_id.get(appid)
        name = self.app.real_name(appid) or session.get("name") or "A game"  # Others see this.
        activity = {
            "timestamps": {"start": int(session["start"])},
            "assets": {"large_image": self.icon(appid), "large_text": name},
        }
        if game:
            unlocked = {a["api"] for a in game["achievements"] if a["achieved"]}
            new = {e["api"] for e in session.get("events", [])} - unlocked
            got, total = len(unlocked) + len(new), game["total_ach"]
            activity["details"] = name[:128]  # Under the app name: the game and progress.
            parts = []
            if settings["show_progress"] and total:
                parts.append(
                    f"{got}/{total} ({round(100 * got / total)}%)"
                    if got < total
                    else f"Perfect: {total}/{total}"
                )
            goal = session.get("goal") or []
            if settings["show_goal"] and goal:
                parts.append(f"goal {sum(item['done'] for item in goal)}/{len(goal)}")
            if session.get("events"):
                parts.append(f"{len(session['events'])} this session")
            if parts:
                activity["state"] = " · ".join(parts)[:128]
        else:
            activity["details"] = name[:128]
        if settings["show_button"]:
            url = f"https://store.steampowered.com/app/{appid}"
            activity["buttons"] = [{"label": "View on Steam", "url": url}]
        return activity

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
                self.set_activity(
                    {
                        "details": "Hades (test)",
                        "state": "41/63 (65%) · goal 2/3",
                        "timestamps": {"start": int(time.time())},
                        "assets": {"large_image": self.icon(1145360), "large_text": "Hades"},
                    }
                )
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
    """What the UI calls: discord status."""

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

    def discord_test(self):
        return self._discord().test()
