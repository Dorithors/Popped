"""Popped's app icon: drawn here (no image files bundled), or the user's own file.

Default: a gold trophy on a round navy badge in Steam-client colours (our own artwork; never Steam's
logo, a trademark). Rendered with 4x4 supersampling into an .ico with 16-256 px frames and a PNG for
the browser tab. The user can pick their own .ico or .png (Settings › Look & window › App icon); it is
kept in the data folder and used for the window, taskbar, tray, notifications and shortcuts, on this
PC only. Nothing is downloaded.
"""
import math
import struct
import zlib
from pathlib import Path

ICON_V = 1                                   # bump when the drawing changes (a new file is made)
SIZES = (16, 20, 24, 32, 40, 48, 64, 256)
CUSTOM_MAX = 2 * 1024 * 1024

RIM, NAVY_OUT, NAVY_IN, GOLD = (0x2a, 0x47, 0x5e), (0x17, 0x1a, 0x21), (0x1b, 0x28, 0x38), (0xe5, 0xc1, 0x4a)


# --------------------------------------------------------------------------- drawing (64-unit space)
def _in_disc(x, y, r):
    return (x - 32) ** 2 + (y - 32) ** 2 <= r * r


def _in_rrect(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    cx, cy = min(max(x, x0 + r), x1 - r), min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def _in_cup(x, y, bold):
    w = 1.0 if bold else 0.0                   # small sizes: thicker strokes so the cup survives at 16 px
    # bowl: flat top, rounded bottom
    if 21 - w <= x <= 43 + w and 16 - w <= y <= 25:
        return True
    if y > 25 and ((x - 32) / (11 + w)) ** 2 + ((y - 25) / (12 + w * .5)) ** 2 <= 1:
        return True
    # handles: a ring on each side of the bowl
    t = 1.7 + w * .7
    for cx in (21.5, 42.5):
        d = math.hypot((x - cx) / 5.2, (y - 23.5) / 5.6)
        if abs(d - 1) * 5.4 <= t and ((x < cx) if cx < 32 else (x > cx)):
            return True
    if 28.5 - w * .5 <= x <= 35.5 + w * .5 and 36 <= y <= 43:       # stem
        return True
    return _in_rrect(x, y, 22 - w, 42, 42 + w, 48 + w * .5, 1.8)      # base


def _shade(x, y, bold):
    if not _in_disc(x, y, 30):
        return None
    if _in_cup(x, y, bold):
        return GOLD
    if _in_disc(x, y, 26):
        return NAVY_IN
    # thin Steam-blue rim, so the badge doesn't melt into a dark taskbar
    return NAVY_OUT if _in_disc(x, y, 30 - (2.2 if bold else 1.4)) else RIM


def render(n: int) -> bytes:
    """RGBA rows, top to bottom, for an n x n icon."""
    ss = 4 if n <= 64 else 3
    bold = n <= 24
    out = bytearray()
    step = 64 / n
    for py in range(n):
        for px in range(n):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    c = _shade((px + (sx + .5) / ss) * step, (py + (sy + .5) / ss) * step, bold)
                    if c:
                        r += c[0]; g += c[1]; b += c[2]; a += 1
            if a:
                out += bytes((r // a, g // a, b // a, 255 * a // (ss * ss)))
            else:
                out += b"\0\0\0\0"
    return bytes(out)


# --------------------------------------------------------------------------- file formats
def png(n: int, rgba: bytes) -> bytes:
    raw = b"".join(b"\0" + rgba[y * n * 4:(y + 1) * n * 4] for y in range(n))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def _bmp_entry(n: int, rgba: bytes) -> bytes:
    rows = []
    for y in range(n - 1, -1, -1):           # bottom-up, BGRA
        row = rgba[y * n * 4:(y + 1) * n * 4]
        rows.append(b"".join(bytes((row[i + 2], row[i + 1], row[i], row[i + 3])) for i in range(0, len(row), 4)))
    xor = b"".join(rows)
    and_mask = b"\0" * (((n + 31) // 32) * 4 * n)
    return struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(xor) + len(and_mask), 0, 0, 0, 0) + xor + and_mask


def ico(frames: list[tuple[int, bytes]]) -> bytes:
    """frames: (size, image bytes: a BMP entry or a whole PNG file)."""
    head = struct.pack("<HHH", 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    body = b""
    for n, img in frames:
        head += struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(img), offset)
        offset += len(img)
        body += img
    return head + body


# --------------------------------------------------------------------------- the files Popped uses
def default_files(data: Path) -> tuple[Path, Path]:
    """Popped's own icon (.ico and a 256 px .png), drawn once per ICON_V."""
    ico_p, png_p = data / f"popped-icon-v{ICON_V}.ico", data / f"popped-icon-v{ICON_V}.png"
    if not (ico_p.exists() and png_p.exists()):
        frames = []
        for n in SIZES:
            px = render(n)
            frames.append((n, png(n, px) if n >= 256 else _bmp_entry(n, px)))
            if n == 256:
                png_p.write_bytes(png(n, px))
        data.mkdir(parents=True, exist_ok=True)
        ico_p.write_bytes(ico(frames))
    return ico_p, png_p


# --------------------------------------------------------------------------- your own icon
# Saved as custom-icon-<crc>.ico (+ .png for previews and the browser tab): a new name for every file,
# because Windows caches shortcut and taskbar icons by path.
def custom_files(data: Path):
    icos = sorted(data.glob("custom-icon-*.ico"), key=lambda p: p.stat().st_mtime)
    if not icos:
        return None
    p = icos[-1]
    q = p.with_suffix(".png")
    return p, (q if q.exists() else None)


def current(data: Path) -> tuple[Path, Path | None]:
    """(.ico, .png or None) of the icon in use: yours if you picked one, else Popped's."""
    return custom_files(data) or default_files(data)


def _png_size(b: bytes):
    if b[:8] != b"\x89PNG\r\n\x1a\n" or b[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", b[16:24])


def _ico_pngs(raw: bytes) -> list[bytes]:
    out = []
    count = struct.unpack("<H", raw[4:6])[0]
    for i in range(min(count, 64)):
        e = raw[6 + 16 * i: 22 + 16 * i]
        if len(e) < 16:
            break
        size, off = struct.unpack("<II", e[8:16])
        img = raw[off:off + size]
        if _png_size(img):
            out.append(img)
    return out


def save_custom(data: Path, name: str, raw: bytes) -> str:
    """Keep the user's own .ico or .png as Popped's icon. Returns an error message, or ""."""
    if not raw or len(raw) > CUSTOM_MAX:
        return "Icon files must be smaller than 2 MB."
    ext = Path(name or "").suffix.lower()
    if ext == ".png":
        size = _png_size(raw)
        if not size:
            return "That isn't a PNG image."
        w, h = size
        if w != h:
            return f"The image must be square (this one is {w}×{h})."
        if w > 1024:
            return "Use an image of at most 1024×1024."
        ico_b, png_b = ico([(min(w, 256), raw)]), raw   # an .ico can hold a whole PNG (256+ is stored as 0)
    elif ext == ".ico":
        if raw[:4] != b"\0\0\1\0" or struct.unpack("<H", raw[4:6])[0] < 1:
            return "That isn't an .ico file."
        pngs = _ico_pngs(raw)
        ico_b, png_b = raw, (max(pngs, key=lambda x: _png_size(x)[0]) if pngs else None)
    else:
        return "Use an .ico or .png file."
    clear_custom(data)
    base = data / f"custom-icon-{zlib.crc32(raw) & 0xffffffff:08x}"
    base.with_suffix(".ico").write_bytes(ico_b)
    if png_b:
        base.with_suffix(".png").write_bytes(png_b)
    return ""


def clear_custom(data: Path) -> None:
    for p in list(data.glob("custom-icon-*.ico")) + list(data.glob("custom-icon-*.png")):
        try:
            p.unlink()
        except OSError:
            pass


# --------------------------------------------------------------------------- Windows: windows and shortcuts
def set_window_icons(ico_path: Path, skip_titles=("Popped notifications",)) -> int:
    """Give every top-level window of this process the icon (title bar, taskbar, Alt+Tab), live."""
    import ctypes
    import os
    from ctypes import wintypes
    u = ctypes.windll.user32
    u.LoadImageW.restype = wintypes.HANDLE
    u.LoadImageW.argtypes = (wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT)
    u.SendMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    u.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    small, big = u.GetSystemMetrics(49), u.GetSystemMetrics(11)
    h_small = u.LoadImageW(None, str(ico_path), 1, small, small, 0x10)
    h_big = u.LoadImageW(None, str(ico_path), 1, big, big, 0x10)
    if not h_small:
        return 0
    pid, done = os.getpid(), []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def cb(h, _):
        p = wintypes.DWORD()
        u.GetWindowThreadProcessId(h, ctypes.byref(p))
        if p.value == pid:
            cls, title = ctypes.create_unicode_buffer(64), ctypes.create_unicode_buffer(128)
            u.GetClassNameW(h, cls, 64)
            u.GetWindowTextW(h, title, 128)
            if cls.value.startswith("WindowsForms") and title.value not in skip_titles:
                u.SendMessageW(h, 0x0080, 0, h_small)          # WM_SETICON, ICON_SMALL
                u.SendMessageW(h, 0x0080, 1, h_big or h_small)  # ICON_BIG
                done.append(h)
        return True
    u.EnumWindows(proc(cb), 0)
    return len(done)


def _known_folder(guid: str) -> Path | None:
    import ctypes
    import uuid
    from ctypes import wintypes
    try:
        g = (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(guid).bytes_le)
        out = ctypes.c_wchar_p()
        sh = ctypes.windll.shell32
        sh.SHGetKnownFolderPath.argtypes = (ctypes.c_void_p, wintypes.DWORD, wintypes.HANDLE, ctypes.POINTER(ctypes.c_wchar_p))
        if sh.SHGetKnownFolderPath(ctypes.byref(g), 0, None, ctypes.byref(out)) == 0 and out.value:
            p = Path(out.value)
            ctypes.windll.ole32.CoTaskMemFree(out)
            return p
    except Exception:  # noqa: BLE001
        pass
    return None


def shortcut_paths() -> dict:
    desk = _known_folder("B4BFCC3A-DB2C-424C-B029-7FE99A87C641")      # FOLDERID_Desktop (also when in OneDrive)
    progs = _known_folder("A77F5D77-2E2B-44C3-A6A2-ABA601054A51")     # FOLDERID_Programs (Start menu)
    return {k: v / "Popped.lnk" for k, v in (("desktop", desk), ("start", progs)) if v}


HERE = Path(__file__).resolve().parent
LAUNCHER = HERE / "Popped.exe"
LAUNCHER_SRC = HERE / "launcher" / "Popped.cs"


def _csc() -> Path | None:
    """The C# compiler that comes with Windows (.NET Framework 4)."""
    import os
    win = Path(os.environ.get("WINDIR") or r"C:\Windows")
    for fw in ("Framework64", "Framework"):
        c = win / "Microsoft.NET" / fw / "v4.0.30319" / "csc.exe"
        if c.exists():
            return c
    return None


def build_launcher(ico_path: Path, out: Path | None = None) -> str:
    """Compile launcher/Popped.cs into Popped.exe (next to popped.py) with ico_path as its icon.
    Returns "" or an error. Uses only Windows' own compiler; nothing is downloaded."""
    import os
    import subprocess
    csc = _csc()
    if not csc or not LAUNCHER_SRC.exists():
        return "The launcher source (launcher/Popped.cs) isn't here." if not LAUNCHER_SRC.exists() else "Windows' C# compiler (.NET Framework 4) wasn't found."
    out = Path(out or LAUNCHER)
    tmp = out.with_name(out.name + ".new")
    cmd = [str(csc), "/nologo", "/target:winexe", "/optimize+", "/platform:anycpu", f"/out:{tmp}",
           "/r:System.Windows.Forms.dll", str(LAUNCHER_SRC)]
    if ico_path and Path(ico_path).exists():
        cmd.insert(-1, f"/win32icon:{ico_path}")
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=60, creationflags=0x08000000)
    except Exception as e:  # noqa: BLE001
        return f"The compiler didn't run: {e}"
    if r.returncode != 0 or not tmp.exists():
        tmp.unlink(missing_ok=True)
        return (r.stdout or r.stderr or "compile failed").strip()[-400:]
    try:
        os.replace(tmp, out)
    except OSError as e:   # Popped.exe busy (it only runs for a moment): keep the old one
        tmp.unlink(missing_ok=True)
        return f"Popped.exe is in use: {e}"
    return ""


def ensure_launcher(ico_path: Path, force=False) -> str:
    """Build Popped.exe when it's missing, older than its source, or force (the icon changed)."""
    if not LAUNCHER_SRC.exists():
        return ""   # a copy without the launcher source (e.g. from GitHub): run popped.py directly
    try:
        if not force and LAUNCHER.exists() and LAUNCHER.stat().st_mtime >= LAUNCHER_SRC.stat().st_mtime:
            return ""
    except OSError:
        pass
    return build_launcher(ico_path)


def _lnk_points_here(lnk: Path, script: Path) -> bool:
    """Does this existing shortcut start this copy of Popped (its Popped.exe, or pythonw with its
    popped.py)? Another copy's shortcut (the installed one, while a copy from source or a demo runs)
    must be left alone."""
    import os
    import subprocess
    ps = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:P_LNK); $s.TargetPath; $s.Arguments"
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
                           env={**os.environ, "P_LNK": str(lnk)}, capture_output=True, text=True,
                           timeout=20, creationflags=0x08000000)
        target, _, args = r.stdout.strip().partition("\n")
        t = Path(target.strip()).resolve()
    except Exception:  # noqa: BLE001
        return False
    if t == LAUNCHER.resolve():
        return True
    return t.name.lower().startswith("python") and str(script.resolve()).lower() in args.lower()


def make_shortcuts(script: Path, ico_path: Path, which=("desktop", "start"), only_existing=False) -> dict:
    """Create (or update) Popped shortcuts on the desktop and in the Start menu. They point at
    Popped.exe, which also stamps them with the app ID "Popped" (one taskbar button when pinned);
    without the exe they start popped.py with pythonw. only_existing: just refresh the ones there."""
    import os
    import subprocess
    import sys
    exe = Path(sys.executable)
    pyw = exe.with_name("pythonw.exe") if exe.with_name("pythonw.exe").exists() else exe
    use_exe = LAUNCHER.exists() and script.parent.resolve() == HERE
    done = {}
    for kind, lnk in shortcut_paths().items():
        if kind not in which or (only_existing and not (lnk.exists() and _lnk_points_here(lnk, script))):
            continue
        try:
            if use_exe:
                r = subprocess.run([str(LAUNCHER), "--make-shortcut", str(lnk), str(ico_path)],
                                   capture_output=True, timeout=20, creationflags=0x08000000)
                done[kind] = r.returncode == 0 and lnk.exists()
                if done[kind]:
                    continue
            env = {**os.environ, "P_LNK": str(lnk), "P_TGT": str(pyw), "P_ARGS": f'"{script}"',
                   "P_WD": str(script.parent), "P_ICO": f"{ico_path},0"}
            ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:P_LNK);$s.TargetPath=$env:P_TGT;"
                  "$s.Arguments=$env:P_ARGS;$s.WorkingDirectory=$env:P_WD;$s.IconLocation=$env:P_ICO;"
                  "$s.Description='Popped: Steam achievement hunting';$s.Save()")
            r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], env=env,
                               capture_output=True, timeout=20, creationflags=0x08000000)   # CREATE_NO_WINDOW
            done[kind] = r.returncode == 0 and lnk.exists()
        except Exception:  # noqa: BLE001
            done[kind] = False
    return done
