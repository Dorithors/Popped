"""Game controllers, read here and sent to the page in front (ui/core/pad.js).

The page only reads one itself when it's a kind this module doesn't know.

  Started through Steam   Steam Input gives this process an Xbox controller, whatever you
                          hold. The page can't see that one.
  Started normally        The real controller, straight from Windows.
  While a game runs       The buttons for the companion: the home button (Xbox, PS), or your
                          own combo. Popped only looks, so the game gets the same presses.

Buttons are a bit mask in the browser's "standard" order, so both sides agree on the names.
"""

from __future__ import annotations

import ctypes
import json
import os
import subprocess
import sys
import threading
import time
from ctypes import wintypes

import backend

BUTTONS = (
    *("a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs"),
    *("up", "down", "left", "right", "home"),
)
BIT = {name: 1 << i for i, name in enumerate(BUTTONS)}
HOLD = 0.35  # Seconds you hold the combo.
TAP = 0.9  # The home button alone: a longer press turns most controllers off.
Pad = tuple[str, int, tuple[float, float, float, float]]  # (kind, buttons, sticks)


def clean(pad: dict) -> None:
    """settings.pad: only values that work."""
    if pad["symbols"] not in ("auto", "xbox", "ps", "nintendo"):
        pad["symbols"] = "auto"
    combo = [b for b in BUTTONS if b in pad["combo"]]
    pad["combo"] = combo if combo == ["home"] or 2 <= len(combo) <= 4 else []


def steam_game_id() -> int:
    """The ID Steam started Popped with, or 0."""
    try:
        return int(os.environ.get("SteamGameId") or os.environ.get("SteamOverlayGameId") or 0)
    except ValueError:
        return 0


def big_picture() -> bool:
    """Steam's Big Picture (or a Steam Deck) started Popped. Steam says so with this variable."""
    return any(os.environ.get(k, "0") not in ("", "0") for k in ("SteamTenfoot", "SteamGamepadUI"))


def from_steam() -> bool:
    """Popped was added to Steam and started there, so Steam Input is active."""
    return sys.platform == "win32" and steam_game_id() > 0


def own_appid() -> int:
    """Popped's own number in Steam. Non-Steam games have it in the upper half of the ID."""
    game = steam_game_id()
    return game >> 32 if game >> 32 else game


# ---------------- Xbox controllers, and everything Steam Input or Moonlight makes ----------------
class XGamepad(ctypes.Structure):
    _fields_ = [
        ("buttons", wintypes.WORD),
        ("lt", ctypes.c_ubyte),
        ("rt", ctypes.c_ubyte),
        ("lx", ctypes.c_short),
        ("ly", ctypes.c_short),
        ("rx", ctypes.c_short),
        ("ry", ctypes.c_short),
    ]


class XState(ctypes.Structure):
    _fields_ = [("packet", wintypes.DWORD), ("pad", XGamepad), ("reserved", wintypes.DWORD)]


XBITS = {
    0x1000: "a",
    0x2000: "b",
    0x4000: "x",
    0x8000: "y",
    0x0100: "lb",
    0x0200: "rb",
    0x0020: "view",
    0x0010: "menu",
    0x0040: "ls",
    0x0080: "rs",
    0x0001: "up",
    0x0002: "down",
    0x0004: "left",
    0x0008: "right",
    0x0400: "home",
}


class XInput:
    def __init__(self):
        self.dll = None
        for name in ("xinput1_4", "xinput1_3", "xinput9_1_0"):
            try:
                self.dll = ctypes.WinDLL(name)
                break
            except OSError:
                continue
        # Number 100 is the same call plus the home button. It has no name, and Chromium uses
        # it too. The oldest DLL doesn't have it.
        self.ask = None
        if self.dll:
            try:
                self.ask = self.dll[100]
            except AttributeError:
                self.ask = self.dll.XInputGetState
        self.slots: list[int] = []
        self.next_scan = 0.0

    def read(self) -> list[Pad]:
        if not self.ask:
            return []
        now = time.monotonic()
        scan = now >= self.next_scan  # Asking for an empty slot is slow, so not every time.
        if scan:
            self.next_scan = now + 2
        found, pads = [], []
        for slot in range(4) if scan else self.slots:
            state = XState()
            if self.ask(slot, ctypes.byref(state)) == 0:
                found.append(slot)
                pads.append(self.pad(state.pad))
        self.slots = found
        return pads

    @staticmethod
    def pad(p: XGamepad) -> Pad:
        buttons = sum(BIT[name] for bit, name in XBITS.items() if p.buttons & bit)
        buttons |= (BIT["lt"] if p.lt > 60 else 0) | (BIT["rt"] if p.rt > 60 else 0)
        sticks = (p.lx / 32768, -p.ly / 32768, p.rx / 32768, -p.ry / 32768)  # Down is positive.
        return "xbox", buttons, sticks


# ---------------- PlayStation and Switch controllers, read from Windows directly ----------------
HAT = (("up",), ("up", "right"), ("right",), ("right", "down"), ("down",), ("down", "left"))
HAT += (("left",), ("left", "up"))
PS_1 = ("x", "a", "b", "y")  # Square, cross, circle, triangle: the upper half of the byte.
PS_2 = ("lb", "rb", "lt", "rt", "view", "menu", "ls", "rs")


def _mask(names) -> int:
    return sum(BIT[name] for name in names)


def _ps(sticks: bytes, keys: bytes) -> Pad:
    hat = keys[0] & 0xF
    names = list(HAT[hat]) if hat < 8 else []
    names += [name for i, name in enumerate(PS_1) if keys[0] & (0x10 << i)]
    names += [name for i, name in enumerate(PS_2) if keys[1] & (1 << i)]
    names += ["home"] if any(key & 1 for key in keys[2:3]) else []
    return "ps", _mask(names), tuple((v - 127.5) / 127.5 for v in sticks[:4])  # type: ignore[return-value]


def parse(vendor: int, product: int, data: bytes) -> Pad | None:
    """One report from a controller. None: not a report with buttons."""
    if len(data) < 10:
        return None
    report = data[0]
    if vendor == 0x054C:
        dualsense = product in (0x0CE6, 0x0DF2)
        if report == 0x31 and dualsense:  # Bluetooth, full report.
            return _ps(data[2:6], data[9:12])
        if report == 0x11 and not dualsense:
            return _ps(data[3:7], data[7:10])
        if report == 0x01:
            usb = dualsense and len(data) >= 60 and any(data[10:60])
            return _ps(data[1:5], data[8:11] if usb else data[5:8])
    if vendor == 0x057E:
        # Nintendo's A is on the right. "a" here is the bottom button, like everywhere.
        if report == 0x30:
            right, both, left = data[3], data[4], data[5]
            groups = (
                (right, {1: "x", 2: "y", 4: "a", 8: "b", 0x40: "rb", 0x80: "rt"}),
                (both, {1: "view", 2: "menu", 4: "rs", 8: "ls", 0x10: "home"}),
                (left, {1: "down", 2: "up", 4: "right", 8: "left", 0x40: "lb", 0x80: "lt"}),
            )
            names = [name for byte, bits in groups for bit, name in bits.items() if byte & bit]
            return "nintendo", _mask(names), (0.0, 0.0, 0.0, 0.0)
        if report == 0x3F:
            one = ("a", "b", "x", "y", "lb", "rb", "lt", "rt")
            two = ("view", "menu", "ls", "rs", "home")
            names = [name for i, name in enumerate(one) if data[1] & (1 << i)]
            names += [name for i, name in enumerate(two) if data[2] & (1 << i)]
            names += HAT[data[3]] if data[3] < 8 else ()
            return "nintendo", _mask(names), (0.0, 0.0, 0.0, 0.0)
    return None


KNOWN = {
    0x054C: (0x05C4, 0x09CC, 0x0CE6, 0x0DF2),  # DualShock 4, DualSense, DualSense Edge.
    0x057E: (0x2009,),  # Switch Pro Controller.
}


class Guid(ctypes.Structure):
    _fields_ = [("a", wintypes.DWORD), ("b", wintypes.WORD), ("c", wintypes.WORD)]
    _fields_ += [("d", ctypes.c_ubyte * 8)]


class InterfaceData(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("guid", Guid), ("flags", wintypes.DWORD)]
    _fields_ += [("reserved", ctypes.c_void_p)]


class HidAttributes(ctypes.Structure):
    _fields_ = [("size", wintypes.ULONG), ("vendor", wintypes.USHORT)]
    _fields_ += [("product", wintypes.USHORT), ("version", wintypes.USHORT)]


class Overlapped(ctypes.Structure):
    _fields_ = [("internal", ctypes.c_void_p), ("high", ctypes.c_void_p)]
    _fields_ += [("offset", wintypes.DWORD), ("offset_high", wintypes.DWORD)]
    _fields_ += [("event", wintypes.HANDLE)]


class Hid:
    """Reads the newest report now and then, instead of every one of the ~250 a second."""

    def __init__(self):
        self.open: list[tuple[int, int, int]] = []  # (handle, vendor, product)
        self.next_scan = 0.0
        k = self.k = ctypes.WinDLL("kernel32", use_last_error=True)
        self.hid, self.setup = ctypes.WinDLL("hid"), ctypes.WinDLL("setupapi")
        k.CreateFileW.restype = wintypes.HANDLE
        k.CreateFileW.argtypes = (
            *(wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p),
            *(wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE),
        )
        k.CloseHandle.argtypes = (wintypes.HANDLE,)
        k.CreateEventW.restype = wintypes.HANDLE
        k.CreateEventW.argtypes = (ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR)
        k.ReadFile.argtypes = (
            *(wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p),
            ctypes.POINTER(Overlapped),
        )
        k.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
        k.CancelIoEx.argtypes = (wintypes.HANDLE, ctypes.POINTER(Overlapped))
        k.GetOverlappedResult.argtypes = (
            *(wintypes.HANDLE, ctypes.POINTER(Overlapped)),
            *(ctypes.POINTER(wintypes.DWORD), wintypes.BOOL),
        )
        self.hid.HidD_GetAttributes.argtypes = (wintypes.HANDLE, ctypes.POINTER(HidAttributes))
        self.hid.HidD_FlushQueue.argtypes = (wintypes.HANDLE,)
        s = self.setup
        s.SetupDiGetClassDevsW.restype = wintypes.HANDLE
        s.SetupDiGetClassDevsW.argtypes = (
            *(ctypes.POINTER(Guid), wintypes.LPCWSTR, wintypes.HWND, wintypes.DWORD),
        )
        s.SetupDiEnumDeviceInterfaces.argtypes = (
            *(wintypes.HANDLE, ctypes.c_void_p, ctypes.POINTER(Guid), wintypes.DWORD),
            ctypes.POINTER(InterfaceData),
        )
        s.SetupDiGetDeviceInterfaceDetailW.argtypes = (
            *(wintypes.HANDLE, ctypes.POINTER(InterfaceData), ctypes.c_void_p, wintypes.DWORD),
            *(ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p),
        )
        s.SetupDiDestroyDeviceInfoList.argtypes = (wintypes.HANDLE,)
        self.event = k.CreateEventW(None, True, False, None)

    def paths(self) -> list[str]:
        guid = Guid()
        self.hid.HidD_GetHidGuid(ctypes.byref(guid))
        devices = self.setup.SetupDiGetClassDevsW(ctypes.byref(guid), None, None, 0x12)
        out, index = [], 0
        item = InterfaceData(size=ctypes.sizeof(InterfaceData))
        while self.setup.SetupDiEnumDeviceInterfaces(
            devices, None, ctypes.byref(guid), index, ctypes.byref(item)
        ):
            index += 1
            buffer = ctypes.create_string_buffer(2048)
            # The size of the fixed part: 8 on 64-bit Windows.
            ctypes.cast(buffer, ctypes.POINTER(wintypes.DWORD))[0] = 8
            if self.setup.SetupDiGetDeviceInterfaceDetailW(
                devices, ctypes.byref(item), buffer, len(buffer), None, None
            ):
                out.append(ctypes.wstring_at(ctypes.addressof(buffer) + 4))
        self.setup.SetupDiDestroyDeviceInfoList(devices)
        return out

    def scan(self) -> None:
        self.close()
        bad = ctypes.c_void_p(-1).value
        # The IDs are in the path: USB and Bluetooth write them differently, both in hex.
        vendors = [f"{vendor:04x}" for vendor in KNOWN]
        for path in self.paths():
            if not any(vendor in path.lower() for vendor in vendors):
                continue
            # Read only, shared with Steam and the game.
            handle = self.k.CreateFileW(path, 0x80000000, 3, None, 3, 0x40000000, None)
            if handle in (None, bad):
                continue
            about = HidAttributes(size=ctypes.sizeof(HidAttributes))
            self.hid.HidD_GetAttributes(handle, ctypes.byref(about))
            if about.product in KNOWN.get(about.vendor, ()):
                self.open.append((handle, about.vendor, about.product))
            else:
                self.k.CloseHandle(handle)

    def close(self) -> None:
        for handle, _, _ in self.open:
            self.k.CloseHandle(handle)
        self.open = []

    def report(self, handle: int) -> bytes | None:
        """The next report. b"": nothing came. None: the controller is gone."""
        buffer, got = ctypes.create_string_buffer(256), wintypes.DWORD()
        waiting = Overlapped(event=self.event)
        self.hid.HidD_FlushQueue(handle)
        if not self.k.ReadFile(handle, buffer, 256, None, ctypes.byref(waiting)):
            if ctypes.get_last_error() != 997:  # ERROR_IO_PENDING
                return None
            if self.k.WaitForSingleObject(self.event, 30) != 0:
                self.k.CancelIoEx(handle, ctypes.byref(waiting))
                # Windows must be done with the buffer before it's freed.
                self.k.GetOverlappedResult(handle, ctypes.byref(waiting), ctypes.byref(got), True)
                return b""
        done = self.k.GetOverlappedResult(handle, ctypes.byref(waiting), ctypes.byref(got), False)
        return buffer.raw[: got.value] if done else None

    def read(self) -> list[Pad]:
        now = time.monotonic()
        if not self.open and now >= self.next_scan:
            self.next_scan = now + 8
            self.scan()
        pads = []
        for handle, vendor, product in list(self.open):
            data = self.report(handle)
            if data is None:
                self.close()  # Looks for controllers again in a moment.
                break
            pad = parse(vendor, product, data)
            if pad:
                pads.append(pad)
        return pads


class ControllerApi:
    """What the UI calls: Settings › Controller."""

    _b: backend.Backend

    def pad_info(self):
        return {"steam": from_steam(), "exe": (backend.HERE / "Popped.exe").exists()}

    def pad_pause(self, on):
        """Settings records a combo: it hears every button, and the old combo does nothing."""
        hook = self._b.ui_hooks.get("pad_pause")
        if hook:
            hook(bool(on))
        return True

    def show_exe(self):
        """Opens Popped's folder with Popped.exe selected, to add it to Steam."""
        exe = backend.HERE / "Popped.exe"
        if sys.platform != "win32" or not exe.exists():
            return False
        subprocess.Popen(["explorer", "/select,", str(exe)])
        return True


def busy(pad: Pad) -> bool:
    """Something is pressed or moved."""
    return bool(pad[1]) or any(abs(v) > 0.3 for v in pad[2])


class Controllers:
    """The loop: feeds the page in front, and watches for the companion's buttons."""

    def __init__(self, b, windows, on_combo):
        # windows() -> [(hwnd, pywebview window)] that can be driven.
        self.b, self.windows, self.on_combo = b, windows, on_combo
        self.steam = from_steam()
        self.stopped = False
        self.sent: tuple = ()
        self.virtual = 0  # The window where Steam's virtual controller showed a press.
        self.held_since = 0.0
        self.fired = False
        self.mixed = False  # The home button was used together with another one.
        self.paused_until = 0.0  # Settings records a combo until then.
        self.heard: int | None = None  # The buttons it was told last.

    def start(self) -> "Controllers":
        if sys.platform == "win32":
            threading.Thread(target=self.run, daemon=True, name="controllers").start()
        return self

    def model(self) -> str:
        """"ps5" or "ps4" when exactly one PlayStation controller is there, else ""."""
        known = getattr(self, "hid", None)  # Not there yet right after starting.
        found = [p for _, vendor, p in list(known.open if known else []) if vendor == 0x054C]
        return ("ps4" if found[0] in (0x05C4, 0x09CC) else "ps5") if len(set(found)) == 1 else ""

    def pause(self, on: bool) -> None:
        """While Settings records a combo, holding the old one does nothing."""
        self.heard = None
        self.paused_until = time.time() + 30 if on else 0.0

    def run(self) -> None:
        import win32util as win32

        self.xinput, self.hid = XInput(), Hid()
        while not self.stopped:
            try:
                time.sleep(self.step(win32))
            except Exception as error:  # noqa: BLE001
                backend.log_error("controller", repr(error))
                time.sleep(5)

    def choose(self, hwnd: int, virtual: list[Pad], real: list[Pad]) -> list[Pad]:
        """The controllers for the page. Steam Input and Moonlight make an Xbox controller out of
        the real one, so never both. But Steam can leave its own one idle: then it's the real one."""
        if any(map(busy, virtual)):
            self.virtual = hwnd
        elif not virtual or self.virtual != hwnd:
            self.virtual = 0
        return virtual if self.virtual or not any(map(busy, real)) and virtual else real

    def step(self, win32) -> float:
        """One look at the controllers. Returns how long to wait for the next."""
        settings = self.b.settings["pad"]
        front, now = None, 0
        if settings["enabled"]:
            now = win32.foreground()
            front = next((window for hwnd, window in self.windows() if hwnd and hwnd == now), None)
        combo = _mask(settings["combo"]) if settings["enabled"] else 0
        record = time.time() < self.paused_until
        watch = combo and not record and self.wanted()
        if not front:
            self.sent = ()  # The page forgets its presses in the background: tell it again.
        if not front and not watch and not record:
            self.held_since = 0.0
            self.hid.close()
            self.hid.next_scan = 0.0  # Looks right away when it's needed again.
            return 0.5
        virtual, real = self.xinput.read(), self.hid.read()
        pads = virtual + real
        if watch:
            # Always both: while the game is in front, Steam keeps Popped's virtual one idle.
            self.check_combo(combo, [buttons for _, buttons, _ in pads])
        if record:
            self.tell(pads)
        if front:
            self.send(front, self.choose(now, virtual, real))
            return 0.016 if pads else 0.4
        return 0.025 if pads or record else 1.0

    def tell(self, pads: list[Pad]) -> None:
        """The buttons for Settings. The page itself often doesn't get the home button."""
        # One controller, never two added up: Steam Input can give the same press another name.
        buttons = max((buttons for _, buttons, _ in pads), key=int.bit_count, default=0)
        if buttons == self.heard:
            return
        self.heard = buttons
        names = [name for name in BUTTONS if buttons & BIT[name]]
        window = self.windows()[0][1]  # Settings is always in the main window.
        try:
            window.evaluate_js(f"window.Popped?.padHeard?.({json.dumps(names)})")
        except Exception:  # noqa: BLE001
            pass  # Closing or still loading.

    def wanted(self) -> bool:
        import notifier

        return notifier.playing() or bool(self.b.ui_hooks["companion_visible"]())

    def check_combo(self, combo: int, pads: list[int]) -> None:
        """Fires once per press: a combo after a moment, the home button alone on release."""
        held = next((buttons for buttons in pads if buttons & combo == combo), None)
        now = time.monotonic()
        tap = combo == BIT["home"]
        if held is None:
            quick = self.held_since and now - self.held_since < TAP
            fire = tap and quick and not self.mixed
            self.held_since, self.fired, self.mixed = 0.0, False, False
        else:
            self.held_since = self.held_since or now
            self.mixed = self.mixed or held != combo  # Steam has its own home + button combos.
            fire = not tap and not self.fired and now - self.held_since >= HOLD
            self.fired = self.fired or fire
        if fire:
            threading.Thread(target=self.on_combo, daemon=True).start()

    def send(self, window, pads: list[Pad]) -> None:
        # The one you're using: the first with something pressed or moved.
        pad = next((p for p in pads if busy(p)), pads[0] if pads else None)
        state = (id(window), pad and (pad[0], pad[1], *(round(v, 1) for v in pad[2])))
        if state == self.sent:
            return
        self.sent = state
        try:
            window.evaluate_js(f"window.Popped?.padNative?.({json.dumps(state[1])}, {int(self.steam)})")
        except Exception:  # noqa: BLE001
            pass  # Closing or still loading.
