"""Discord status ("Hunting achievements in X · 41/63") through the Discord app's local RPC pipe.

Discord needs an application ID for this: you create a free application at
https://discord.com/developers/applications and paste its ID in Settings › Discord. Its name is what
Discord shows ("Playing <name>"), so call it e.g. "Popped". Nothing is sent anywhere else: Popped
talks only to the Discord app on this PC (\\\\.\\pipe\\discord-ipc-N), and only while you play.

Protocol: frames of [opcode int32 LE][length int32 LE][JSON]; op 0 = handshake {"v": 1, "client_id"},
op 1 = command (SET_ACTIVITY), op 2 = close.
"""
from __future__ import annotations

import json
import os
import struct
import threading
import time
import uuid

import backend

DEFAULTS = {"enabled": False, "client_id": "", "show_progress": True, "show_goal": True, "show_button": True}
CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps"
F_ICONS = backend.DATA / "discord_icons.json"   # {appid: {"url", "at"}}: SteamGridDB icon per game ("" = none)


class Discord:
    def __init__(self, b):
        self.b = b
        self.pipe = None
        self.connected_id = ""
        self.last = None          # last activity sent (only send changes)
        self.status = "off"       # off / no_id / no_discord / connected / error: ...
        self.test_until = 0.0     # a test status is showing: the loop leaves it alone until then
        self._lock = threading.Lock()

    @property
    def cfg(self) -> dict:
        return {**DEFAULTS, **(self.b.settings.get("discord") or {})}

    # ---------------- pipe ----------------
    def _send(self, op: int, payload: dict, timeout: float = 6.0) -> dict | None:
        """Write one frame and read Discord's answer. A pipe read can't time out on its own, so it
        runs in a helper thread; when Discord doesn't answer in time the pipe is dropped."""
        pipe = self.pipe
        data = json.dumps(payload).encode("utf-8")
        box: dict = {}

        def io():
            try:
                pipe.write(struct.pack("<ii", op, len(data)) + data)
                pipe.flush()
                head = pipe.read(8)
                if len(head) < 8:
                    raise OSError("Discord closed the connection")
                _op, n = struct.unpack("<ii", head)
                box["body"] = pipe.read(n)
            except Exception as e:  # noqa: BLE001
                box["err"] = e
        t = threading.Thread(target=io, daemon=True)
        t.start()
        t.join(timeout)
        if t.is_alive():
            self.pipe = None          # abandon it (closing a pipe that's mid-read can block too)
            raise OSError("Discord didn't answer")
        if "err" in box:
            raise OSError(str(box["err"]))
        try:
            r = json.loads(box["body"].decode("utf-8", "replace"))
        except ValueError:
            return None
        if op == 1 and isinstance(r, dict) and r.get("evt") == "ERROR":
            raise ValueError(((r.get("data") or {}).get("message")) or "Discord refused the status")
        return r

    def _connect(self, client_id: str) -> bool:
        self._close()
        for i in range(10):
            try:
                self.pipe = open(rf"\\.\pipe\discord-ipc-{i}", "r+b", buffering=0)
            except OSError:
                continue
            try:
                r = self._send(0, {"v": 1, "client_id": client_id})
                if r and r.get("evt") == "READY":
                    self.connected_id = client_id
                    return True
                msg = (r or {}).get("message") or ((r or {}).get("data") or {}).get("message") or "Discord refused the application ID"
                self.status = f"error: {msg}"
            except OSError:
                pass
            self._close()
            return False
        self.status = "no_discord"
        return False

    def _close(self):
        if self.pipe:
            try:
                self.pipe.close()
            except OSError:
                pass
        self.pipe, self.connected_id, self.last = None, "", None

    # ---------------- activity ----------------
    def icon(self, appid: int) -> str:
        """A square picture of the game. Discord crops to a square and Steam's own icon is only 32x32, so
        with your SteamGridDB key Popped asks SteamGridDB for the game's best-rated PNG icon (once per game,
        remembered; a game without one is asked again after 14 days). Otherwise Steam's icon, then the header."""
        key = str(self.b.settings.get("sgdb_key") or "").strip()
        if key and time.time() - self.__dict__.get("_icon_fail", 0) > 600:   # after a failure, wait 10 min
            icons = self.__dict__.get("_icons")
            if icons is None:
                icons = self._icons = backend.load_json(F_ICONS, {})
            hit = icons.get(str(appid))
            if not hit or (not hit.get("url") and time.time() - hit.get("at", 0) > 14 * 86400):
                try:
                    url = backend.sgdb_art(int(appid), key, ["icon"]).get("icon", "")
                    hit = icons[str(appid)] = {"url": url, "at": time.time()}
                    backend.save_json(F_ICONS, icons)
                except Exception:  # noqa: BLE001  key refused or offline: use Steam's icon for now
                    self._icon_fail = time.time()
                    hit = None
            if hit and hit.get("url"):
                return hit["url"]
        st = self.b.store.get(str(appid)) or {}
        g = self.b._games_by_id.get(appid) or {}
        return ((st.get("sgdb") or {}).get("icon") or (st.get("assets") or {}).get("icon") or g.get("icon")
                or f"{CDN}/{appid}/header.jpg")

    def activity(self) -> dict | None:
        """What to show for the current live session (None = nothing running)."""
        b, cfg = self.b, self.cfg
        s = b.session_status()
        if not s or not s.get("active"):
            return None
        appid = s["appid"]
        g = b._games_by_id.get(appid)
        act = {"timestamps": {"start": int(s["start"])},
               "assets": {"large_image": self.icon(appid), "large_text": s.get("name") or ""}}
        if g:
            got = sum(a["achieved"] for a in g["achievements"]) + len({e["api"] for e in s.get("events", [])} - {a["api"] for a in g["achievements"] if a["achieved"]})
            tot = g["total_ach"]
            act["details"] = g["name"][:128]   # under the app name: "Popped" / "<game>" / progress
            parts = []
            if cfg["show_progress"] and tot:
                parts.append(f"{got}/{tot} ({round(100 * got / tot)}%)" if got < tot else f"Perfect: {tot}/{tot}")
            goal = s.get("goal") or []
            if cfg["show_goal"] and goal:
                parts.append(f"goal {sum(x['done'] for x in goal)}/{len(goal)}")
            if s.get("events"):
                parts.append(f"{len(s['events'])} this session")
            if parts:
                act["state"] = " · ".join(parts)[:128]
        else:
            act["details"] = (s.get("name") or "A game")[:128]
        if cfg["show_button"]:
            act["buttons"] = [{"label": "View on Steam", "url": f"https://store.steampowered.com/app/{appid}"}]
        return act

    def update(self, force: bool = False):
        """Send the current activity if it changed (or clear it). Safe to call often."""
        with self._lock:
            cfg = self.cfg
            cid = str(cfg.get("client_id") or "").strip()
            if not cfg["enabled"]:
                if self.pipe:
                    self._clear()
                    self._close()
                self.status = "off"
                return
            if not cid.isdigit():
                self.status = "no_id"
                return
            if not force and time.time() < self.test_until:
                return
            act = self.activity()
            if not force and act == self.last and self.pipe:
                return
            try:
                if not self.pipe or self.connected_id != cid:
                    if not act and not force:
                        self.status = "idle" if self.status in ("connected", "idle") else self.status
                        return
                    if not self._connect(cid):
                        return
                self._send(1, {"cmd": "SET_ACTIVITY", "args": {"pid": os.getpid(), "activity": act}, "nonce": str(uuid.uuid4())})
                self.last = act
                self.status = "connected"
                if not act:            # nothing running: let go of the pipe until the next game
                    self._close()
                    self.status = "idle"
            except ValueError as e:      # Discord refused this activity
                self.status = f"error: {e}"
                self.last = act
            except OSError:
                self._close()
                self.status = "no_discord"

    def _clear(self):
        try:
            self._send(1, {"cmd": "SET_ACTIVITY", "args": {"pid": os.getpid()}, "nonce": str(uuid.uuid4())})
        except (OSError, ValueError):
            pass

    def test(self) -> dict:
        """Settings › Discord › Test: show a sample status for 20 seconds."""
        cfg = self.cfg
        cid = str(cfg.get("client_id") or "").strip()
        if not cid.isdigit():
            return {"ok": False, "message": "Paste your Discord application ID first (numbers only)."}
        with self._lock:
            if not self._connect(cid):
                return {"ok": False, "message": "Discord isn't running on this PC." if self.status == "no_discord" else self.status.replace("error: ", "")}
            try:
                self._send(1, {"cmd": "SET_ACTIVITY", "args": {"pid": os.getpid(), "activity": {
                    "details": "Hades (test)", "state": "41/63 (65%) · goal 2/3",
                    "timestamps": {"start": int(time.time())}, "assets": {"large_image": self.icon(1145360), "large_text": "Hades"}}},
                    "nonce": str(uuid.uuid4())})
            except ValueError as e:
                return {"ok": False, "message": f"Discord refused the status: {e}"}
            except OSError as e:
                self._close()
                return {"ok": False, "message": f"{e}."}
            self.last = {"test": True}
            self.status = "connected"
            self.test_until = time.time() + 20
        threading.Timer(20.5, lambda: self.update(force=True)).start()
        return {"ok": True, "message": "Discord accepted it: the test status shows on your profile for 20 seconds. Nothing there? Check Discord's Settings › Activity Privacy › Share your activity status."}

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
