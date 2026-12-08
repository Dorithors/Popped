"""Popped's app icon: drawn here, or your own file.

The default is a gold trophy on a navy badge. Your own .ico or .png is kept in the data folder
and used for the window, taskbar, tray, notifications and shortcuts.
"""

import ctypes
import math
import os
import struct
import subprocess
import sys
import uuid
import zlib
from pathlib import Path

ICON_V = 1  # Bump when the drawing changes.
SIZES = (16, 20, 24, 32, 40, 48, 64, 256)
CUSTOM_MAX = 2 * 1024 * 1024

RIM = (0x2A, 0x47, 0x5E)
NAVY_OUT = (0x17, 0x1A, 0x21)
NAVY_IN = (0x1B, 0x28, 0x38)
GOLD = (0xE5, 0xC1, 0x4A)


# --------------------------------------------------------------------------- drawing (64-unit space)
def in_disc(x, y, r):
    return (x - 32) ** 2 + (y - 32) ** 2 <= r * r


def in_rounded_rect(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    cx, cy = min(max(x, x0 + r), x1 - r), min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_cup(x, y, bold):
    w = 1.0 if bold else 0.0  # Thicker lines at small sizes.
    # Bowl.
    if 21 - w <= x <= 43 + w and 16 - w <= y <= 25:
        return True
    if y > 25 and ((x - 32) / (11 + w)) ** 2 + ((y - 25) / (12 + w * 0.5)) ** 2 <= 1:
        return True
    # Handles.
    t = 1.7 + w * 0.7
    for cx in (21.5, 42.5):
        d = math.hypot((x - cx) / 5.2, (y - 23.5) / 5.6)
        if abs(d - 1) * 5.4 <= t and ((x < cx) if cx < 32 else (x > cx)):
            return True
    if 28.5 - w * 0.5 <= x <= 35.5 + w * 0.5 and 36 <= y <= 43:  # Stem.
        return True
    return in_rounded_rect(x, y, 22 - w, 42, 42 + w, 48 + w * 0.5, 1.8)  # Base.


def shade(x, y, bold):
    if not in_disc(x, y, 30):
        return None
    if in_cup(x, y, bold):
        return GOLD
    if in_disc(x, y, 26):
        return NAVY_IN
    # Blue rim, so the badge stays visible on a dark taskbar.
    return NAVY_OUT if in_disc(x, y, 30 - (2.2 if bold else 1.4)) else RIM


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
                    c = shade((px + (sx + 0.5) / ss) * step, (py + (sy + 0.5) / ss) * step, bold)
                    if c:
                        r += c[0]
                        g += c[1]
                        b += c[2]
                        a += 1
            if a:
                out += bytes((r // a, g // a, b // a, 255 * a // (ss * ss)))
            else:
                out += b"\0\0\0\0"
    return bytes(out)


# --------------------------------------------------------------------------- file formats
def png(n: int, rgba: bytes) -> bytes:
    raw = b"".join(b"\0" + rgba[y * n * 4 : (y + 1) * n * 4] for y in range(n))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def bmp_entry(n: int, rgba: bytes) -> bytes:
    rows = []
    for y in range(n - 1, -1, -1):  # Bottom-up, BGRA.
        row = rgba[y * n * 4 : (y + 1) * n * 4]
        rows.append(
            b"".join(
                bytes((row[i + 2], row[i + 1], row[i], row[i + 3])) for i in range(0, len(row), 4)
            )
        )
    xor = b"".join(rows)
    and_mask = b"\0" * (((n + 31) // 32) * 4 * n)
    return (
        struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(xor) + len(and_mask), 0, 0, 0, 0)
        + xor
        + and_mask
    )


def ico(frames: list[tuple[int, bytes]]) -> bytes:
    """frames: (size, a BMP entry or a whole PNG file)."""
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
    """Popped's own icon, drawn once per ICON_V."""
    ico_p, png_p = data / f"popped-icon-v{ICON_V}.ico", data / f"popped-icon-v{ICON_V}.png"
    if not (ico_p.exists() and png_p.exists()):
        frames = []
        for n in SIZES:
            px = render(n)
            frames.append((n, png(n, px) if n >= 256 else bmp_entry(n, px)))
            if n == 256:
                png_p.write_bytes(png(n, px))
        data.mkdir(parents=True, exist_ok=True)
        ico_p.write_bytes(ico(frames))
    return ico_p, png_p


# --------------------------------------------------------------------------- your own icon
# Saved with a new name every time, because Windows caches icons by path.
def custom_files(data: Path):
    icos = sorted(data.glob("custom-icon-*.ico"), key=lambda p: p.stat().st_mtime)
    if not icos:
        return None
    p = icos[-1]
    q = p.with_suffix(".png")
    return p, (q if q.exists() else None)


def current(data: Path) -> tuple[Path, Path | None]:
    """The .ico and .png of the icon in use, or None."""
    return custom_files(data) or default_files(data)


def png_size(b: bytes):
    if b[:8] != b"\x89PNG\r\n\x1a\n" or b[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", b[16:24])


def ico_pngs(raw: bytes) -> list[bytes]:
    out = []
    count = struct.unpack("<H", raw[4:6])[0]
    for i in range(min(count, 64)):
        e = raw[6 + 16 * i : 22 + 16 * i]
        if len(e) < 16:
            break
        size, off = struct.unpack("<II", e[8:16])
        img = raw[off : off + size]
        if png_size(img):
            out.append(img)
    return out


def save_custom(data: Path, name: str, raw: bytes) -> str:
    """Saves your own .ico or .png as Popped's icon. Returns an error message, or ""."""
    if not raw or len(raw) > CUSTOM_MAX:
        return "Icon files must be smaller than 2 MB."
    ext = Path(name or "").suffix.lower()
    if ext == ".png":
        size = png_size(raw)
        if not size:
            return "This file isn't a PNG image."
        w, h = size
        if w != h:
            return f"The image must be square (this one is {w}×{h})."
        if w > 1024:
            return "The image can be at most 1024×1024."
        ico_b, png_b = ico([(min(w, 256), raw)]), raw  # An .ico can hold a whole PNG.
    elif ext == ".ico":
        if raw[:4] != b"\0\0\1\0" or struct.unpack("<H", raw[4:6])[0] < 1:
            return "This file isn't an .ico file."
        pngs = ico_pngs(raw)
        ico_b, png_b = raw, (max(pngs, key=lambda x: (png_size(x) or (0, 0))[0]) if pngs else None)
    else:
        return "Use an .ico or .png file."
    clear_custom(data)
    base = data / f"custom-icon-{zlib.crc32(raw) & 0xFFFFFFFF:08x}"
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


def set_window_icons(ico_path: Path, skip_titles=("Popped notifications",)) -> int:
    """Gives every window of this process the icon."""
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    user32.LoadImageW.restype = wintypes.HANDLE
    user32.LoadImageW.argtypes = (
        wintypes.HINSTANCE,
        wintypes.LPCWSTR,
        wintypes.UINT,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.UINT,
    )
    user32.SendMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    small, big = user32.GetSystemMetrics(49), user32.GetSystemMetrics(11)
    small_icon = user32.LoadImageW(None, str(ico_path), 1, small, small, 0x10)
    big_icon = user32.LoadImageW(None, str(ico_path), 1, big, big, 0x10)
    if not small_icon:
        return 0
    pid, done = os.getpid(), []

    def visit(hwnd, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid:
            window_class, title = (
                ctypes.create_unicode_buffer(64),
                ctypes.create_unicode_buffer(128),
            )
            user32.GetClassNameW(hwnd, window_class, 64)
            user32.GetWindowTextW(hwnd, title, 128)
            if window_class.value.startswith("WindowsForms") and title.value not in skip_titles:
                user32.SendMessageW(hwnd, WM_SETICON, 0, small_icon)
                user32.SendMessageW(hwnd, WM_SETICON, 1, big_icon or small_icon)
                done.append(hwnd)
        return True

    user32.EnumWindows(ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)(visit), 0)
    return len(done)


def known_folder(guid: str) -> Path | None:
    """A Windows folder like Desktop or Downloads, also when it was moved (OneDrive)."""
    from ctypes import wintypes

    try:
        folder_id = (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(guid).bytes_le)
        out = ctypes.c_wchar_p()
        shell32 = ctypes.windll.shell32
        shell32.SHGetKnownFolderPath.argtypes = (
            ctypes.c_void_p,
            wintypes.DWORD,
            wintypes.HANDLE,
            ctypes.POINTER(ctypes.c_wchar_p),
        )
        if (
            shell32.SHGetKnownFolderPath(ctypes.byref(folder_id), 0, None, ctypes.byref(out)) == 0
            and out.value
        ):
            path = Path(out.value)
            ctypes.windll.ole32.CoTaskMemFree(out)
            return path
    except Exception:  # noqa: BLE001
        pass
    return None


def shortcut_paths() -> dict:
    desktop = known_folder("B4BFCC3A-DB2C-424C-B029-7FE99A87C641")
    start_menu = known_folder("A77F5D77-2E2B-44C3-A6A2-ABA601054A51")
    return {
        kind: folder / "Popped.lnk"
        for kind, folder in (("desktop", desktop), ("start", start_menu))
        if folder
    }


HERE = Path(__file__).resolve().parent
LAUNCHER = HERE / "Popped.exe"
LAUNCHER_SRC = HERE / "launcher" / "Popped.cs"
CREATE_NO_WINDOW = 0x08000000
WM_SETICON = 0x0080


def run_hidden(command: list[str], **options):
    return subprocess.run(
        command, capture_output=True, timeout=20, creationflags=CREATE_NO_WINDOW, **options
    )


def powershell(script: str, **env) -> subprocess.CompletedProcess:
    """Runs a PowerShell script with values passed in environment variables."""
    command = ["powershell", "-NoProfile", "-NonInteractive", "-Command", script]
    return run_hidden(command, env={**os.environ, **env}, text=True)


def csc() -> Path | None:
    """The C# compiler that comes with Windows."""
    windows = Path(os.environ.get("WINDIR") or r"C:\Windows")
    for framework in ("Framework64", "Framework"):
        compiler = windows / "Microsoft.NET" / framework / "v4.0.30319" / "csc.exe"
        if compiler.exists():
            return compiler
    return None


def build_launcher(ico_path: Path, out: Path | None = None) -> str:
    """Compiles launcher/Popped.cs into Popped.exe with ico_path as its icon. Returns "" or an error."""
    if not LAUNCHER_SRC.exists():
        return "The launcher source (launcher/Popped.cs) isn't here."
    compiler = csc()
    if not compiler:
        return "Windows' C# compiler (.NET Framework 4) wasn't found."
    out = Path(out or LAUNCHER)
    temp = out.with_name(out.name + ".new")
    command = [
        str(compiler),
        "/nologo",
        "/target:winexe",
        "/optimize+",
        "/platform:anycpu",
        f"/out:{temp}",
        "/r:System.Windows.Forms.dll",
        "/r:System.Drawing.dll",
        "/r:System.Xaml.dll",
        # WPF, only for the taskbar's jump list.
        *(
            f"/r:{compiler.parent / 'WPF' / dll}"
            for dll in ("PresentationFramework.dll", "PresentationCore.dll", "WindowsBase.dll")
        ),
        str(LAUNCHER_SRC),
    ]
    if ico_path and Path(ico_path).exists():
        command.insert(-1, f"/win32icon:{ico_path}")
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=60, creationflags=CREATE_NO_WINDOW
        )
    except Exception as e:  # noqa: BLE001
        return f"Something went wrong when building Popped.exe: {e}"
    if result.returncode != 0 or not temp.exists():
        temp.unlink(missing_ok=True)
        return (result.stdout or result.stderr or "compile failed").strip()[-400:]
    try:
        os.replace(temp, out)
    except OSError as e:  # Popped.exe is busy: keep the old one.
        temp.unlink(missing_ok=True)
        return f"Popped.exe is in use: {e}"
    return ""


def ensure_launcher(ico_path: Path, force=False) -> str:
    """Builds Popped.exe when it's missing, outdated, or the icon changed."""
    if not LAUNCHER_SRC.exists():
        return ""  # A copy without the launcher source runs popped.py directly.
    try:
        if (
            not force
            and LAUNCHER.exists()
            and LAUNCHER.stat().st_mtime >= LAUNCHER_SRC.stat().st_mtime
        ):
            return ""
    except OSError:
        pass
    return build_launcher(ico_path)


def points_here(lnk: Path, script: Path) -> bool:
    """Does this shortcut start this copy of Popped? Other copies' shortcuts are left alone."""
    script_text = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:P_LNK); $s.TargetPath; $s.Arguments"
    try:
        target, _, args = powershell(script_text, P_LNK=str(lnk)).stdout.strip().partition("\n")
        target = Path(target.strip()).resolve()
    except Exception:  # noqa: BLE001
        return False
    if target == LAUNCHER.resolve():
        return True
    return (
        target.name.lower().startswith("python") and str(script.resolve()).lower() in args.lower()
    )


def make_shortcuts(
    script: Path, ico_path: Path, which=("desktop", "start"), only_existing=False
) -> dict:
    """Makes or updates the shortcuts on the desktop and in the Start menu.
    only_existing: only update the ones that are there.
    """
    python = Path(sys.executable)
    pythonw = (
        python.with_name("pythonw.exe") if python.with_name("pythonw.exe").exists() else python
    )
    use_exe = LAUNCHER.exists() and script.parent.resolve() == HERE
    done = {}
    for kind, lnk in shortcut_paths().items():
        if kind not in which or (only_existing and not (lnk.exists() and points_here(lnk, script))):
            continue
        try:
            if use_exe:
                result = run_hidden([str(LAUNCHER), "--make-shortcut", str(lnk), str(ico_path)])
                done[kind] = result.returncode == 0 and lnk.exists()
                if done[kind]:
                    continue
            script_text = (
                "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:P_LNK);$s.TargetPath=$env:P_TGT;"
                "$s.Arguments=$env:P_ARGS;$s.WorkingDirectory=$env:P_WD;$s.IconLocation=$env:P_ICO;"
                "$s.Description='Popped: An alternative Steam client for achievement hunting.';$s.Save()"
            )
            result = powershell(
                script_text,
                P_LNK=str(lnk),
                P_TGT=str(pythonw),
                P_ARGS=f'"{script}"',
                P_WD=str(script.parent),
                P_ICO=f"{ico_path},0",
            )
            done[kind] = result.returncode == 0 and lnk.exists()
        except Exception:  # noqa: BLE001
            done[kind] = False
    return done


JUMP_PAGES = (("library", "Library"), ("downloads", "Downloads"), ("settings", "Settings"))


def jump_list(b, games: list[dict]) -> bool:
    """Sets the taskbar's right-click list (recent games and a few pages) through Popped.exe."""
    import artcache
    import backend

    lines = []
    for g in games:
        try:
            icon = artcache.get_art(b, g["appid"], "icon")
        except Exception:  # noqa: BLE001  No icon is fine.
            icon = None
        name = " ".join(g["name"].split())
        lines.append(f"game\t{g['appid']}\t{name}\t{icon or ''}")
    lines += [f"page\t{route}\t{title}" for route, title in JUMP_PAGES]
    file = backend.DATA / "jump-list.txt"
    file.write_text("\n".join(lines), encoding="utf-8")
    try:
        result = subprocess.run(
            [str(LAUNCHER), "--jump-list", str(file)], timeout=30, creationflags=CREATE_NO_WINDOW
        )
    except Exception:  # noqa: BLE001
        return False
    return result.returncode == 0
