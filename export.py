"""Exports: your library, achievements, notes and play sessions as CSV or JSON.

- CSV follows Windows' region (";" and 12,5 on a Dutch PC), so Excel opens it right. The standard
  style uses commas and 12.5. JSON is always one file.
- Several CSV tables go in one folder, a single one is just a file.
- Steam Hunters' numbers are left out: they aren't yours to pass on.
"""

from __future__ import annotations

import csv
import io
import json
import os
import sys
from datetime import datetime
from pathlib import Path

import backend
import backlog
import backup
import sessions
import userprofile

# table: (file name, [(column, JSON name)])
TABLES = {
    "library": (
        "Library",
        [
            ("App ID", "appid"),
            ("Game", "game"),
            ("Status", "status"),
            ("Unlocked", "unlocked"),
            ("Achievements", "achievements"),
            ("Progress %", "progress_pct"),
            ("Hours played", "hours_played"),
            ("Last played", "last_played"),
            ("Completed on", "completed_on"),
            ("Difficulty", "difficulty"),
            ("Rarest left %", "rarest_left_pct"),
            ("My hours to 100%", "my_hours_to_100"),
            ("Genres", "genres"),
            ("Developers", "developers"),
            ("Publishers", "publishers"),
            ("Steam Deck", "steam_deck"),
            ("Controller", "controller"),
            ("Tracked", "tracked"),
            ("My status", "my_status"),
            ("My tags", "my_tags"),
            ("My score", "my_score"),
            ("Hidden", "hidden"),
            ("Installed", "installed"),
        ],
    ),
    "history": (
        "Achievement history",
        [
            ("Unlocked on", "unlocked_on"),
            ("Game", "game"),
            ("Achievement", "achievement"),
            ("Description", "description"),
            ("Global %", "global_pct"),
            ("App ID", "appid"),
            ("Achievement ID", "achievement_id"),
        ],
    ),
    "achievements": (
        "All achievements",
        [
            ("Game", "game"),
            ("Achievement", "achievement"),
            ("Description", "description"),
            ("Unlocked", "unlocked"),
            ("Unlocked on", "unlocked_on"),
            ("Global %", "global_pct"),
            ("Hidden", "hidden"),
            ("Place in hunt plan", "plan_place"),
            ("Note", "note"),
            ("App ID", "appid"),
            ("Achievement ID", "achievement_id"),
        ],
    ),
    "notes": (
        "Notes",
        [
            ("Game", "game"),
            ("Achievement", "achievement"),
            ("Note", "note"),
            ("App ID", "appid"),
            ("Achievement ID", "achievement_id"),
        ],
    ),
    "plans": (
        "Hunt plans",
        [
            ("Game", "game"),
            ("Place", "place"),
            ("Achievement", "achievement"),
            ("Unlocked", "unlocked"),
            ("App ID", "appid"),
            ("Achievement ID", "achievement_id"),
        ],
    ),
    "deadlines": (
        "Deadlines",
        [
            ("Date", "date"),
            ("Title", "title"),
            ("Game", "game"),
            ("Achievement", "achievement"),
            ("Note", "note"),
            ("Done", "done"),
            ("App ID", "appid"),
            ("Achievement ID", "achievement_id"),
        ],
    ),
    "wishlist": (
        "Wishlist",
        [
            ("App ID", "appid"),
            ("Game", "game"),
            ("Price", "price"),
            ("Discount %", "discount_pct"),
            ("Achievements", "achievements"),
            ("Rarest %", "rarest_pct"),
            ("Genres", "genres"),
            ("Steam Deck", "steam_deck"),
            ("Controller", "controller"),
        ],
    ),
    "sessions": (
        "Play sessions",
        [
            ("Started", "started"),
            ("Ended", "ended"),
            ("Minutes", "minutes"),
            ("Game", "game"),
            ("App ID", "appid"),
        ],
    ),
}
# What you can tick, and the tables behind it.
CHOICES = {
    "library": ["library"],
    "history": ["history"],
    "achievements": ["achievements"],
    "extras": ["notes", "plans", "deadlines", "wishlist", "sessions"],
}
STATUS = {"tracking": "Playing", "next": "Next", "hold": "On hold", "dropped": "Dropped"}
DIFFICULTY = {"easy": "Easy", "moderate": "Moderate", "hard": "Hard", "brutal": "Brutal"}


# ---------------- the rows ----------------
def when(seconds) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(seconds)) if seconds else None
    except (OSError, OverflowError, ValueError, TypeError):
        return None


class Rows:
    """Builds each table as a list of rows, in the order of its columns."""

    def __init__(self, b, ids=None, search=None):
        self.b, self.ids, self.search = b, ids, search or {}
        self.games = {g["appid"]: g for g in b.lib.get("games", [])}
        self.names = {o["appid"]: o.get("name") or "" for o in b.lib.get("owned", [])}
        self.names.update({appid: g["name"] for appid, g in self.games.items()})

    def name(self, appid) -> str:
        return self.names.get(appid) or (f"App {appid}" if appid else "")

    def achievement(self, appid, api) -> dict:
        game = self.games.get(appid) or {"achievements": []}
        return next((a for a in game["achievements"] if a["api"] == api), {})

    def per_game(self, saved: dict):
        """(appid, value) of data saved per game, by game name."""
        found = [(int(k), v) for k, v in (saved or {}).items() if str(k).isdigit()]
        return sorted(found, key=lambda item: self.name(item[0]).lower())

    def library(self) -> list[list]:
        b, rows = self.b, {}
        for s in b.all_summaries():
            if s["done"]:
                status = "Perfect"
            elif s["maxed"]:
                status = "Maxed out"
            else:
                status = "In progress" if s["unlocked"] else "Not started"
            rows[s["appid"]] = [
                s["appid"],
                s["name"],
                status,
                s["unlocked"],
                s["total_ach"],
                s["pct"],
                s["playtime_h"],
                when(s["last_played"]),
                when(s["completed_at"]),
                DIFFICULTY.get(s["diff"], ""),
                s["rarest_pct"],
                s["c100_h"] if s["time_src"] == "own" else None,
                s["genres"],
                s["developers"],
                s["publishers"],
                self.known(s["deck"]),
                self.known(s["controller"]),
                s["tracked"],
                STATUS.get(s.get("status"), ""),
                self.tag_names(s.get("tags")),
                s.get("score"),
                s["hidden"],
                bool(s.get("installed")),
            ]
        none = set(b.lib.get("no_achievements", []))
        for o in b.lib.get("owned", []):
            appid = o["appid"]
            if appid not in none or appid in rows:
                continue
            store = b.store.get(str(appid), {})
            rows[appid] = [
                appid,
                self.name(appid),
                "No achievements",
                0,
                0,
                None,
                o.get("playtime_h", 0),
                when(o.get("last_played")),
                None,
                "",
                None,
                None,
                store.get("genres", []),
                store.get("developers", []),
                store.get("publishers", []),
                self.known(store.get("deck")),
                self.known(store.get("controller")),
                appid in b.user["tracked"],
                STATUS.get(backlog.status_of(b.user, appid)[0], ""),
                self.tag_names(b.user["tags"].get(str(appid))),
                b.user["scores"].get(str(appid)),
                appid in b.user["hidden"],
                bool(b.local_state(appid).get("installed")),
            ]
        if self.ids is not None:  # The Library page: only what you see, in that order.
            return [rows[appid] for appid in self.ids if appid in rows]
        return sorted(rows.values(), key=lambda row: str(row[1]).lower())

    def tag_names(self, ids) -> list[str]:
        by = {d["id"]: d["name"] for d in self.b.user["tag_defs"]}
        return [by[t] for t in ids or [] if t in by]

    @staticmethod
    def known(value) -> str:
        return "" if value in (None, "unknown") else str(value).capitalize()

    def history(self) -> list[list]:
        s = self.search
        found = userprofile.history(
            self.b, s.get("q") or "", s.get("appid") or None, s.get("month") or "", 0, 10**9
        )
        return [
            [
                when(u["t"]),
                u["game"],
                u["name"],
                u["desc"],
                u["pct"],
                max(u["appid"], 0) or None,
                u["api"],
            ]
            for u in found["items"]
        ]

    def achievements(self) -> list[list]:
        user, rows = self.b.user, []
        for game in sorted(self.games.values(), key=lambda g: g["name"].lower()):
            key = str(game["appid"])
            place = {api: i for i, api in enumerate(user["plans"].get(key) or [], 1)}
            notes = user["ach_notes"].get(key) or {}
            for a in game["achievements"]:
                rows.append(
                    [
                        game["name"],
                        a["name"],
                        a["desc"],
                        bool(a["achieved"]),
                        when(a["t"]) if a["achieved"] else None,
                        a["pct"],
                        bool(a["hidden"]),
                        place.get(a["api"]),
                        notes.get(a["api"], ""),
                        game["appid"],
                        a["api"],
                    ]
                )
        return rows

    def notes(self) -> list[list]:
        rows = []
        for appid, note in self.per_game(self.b.user["notes"]):
            text = note.get("text") if isinstance(note, dict) else note
            if str(text or "").strip():
                rows.append([self.name(appid), "", text, appid, ""])
        for appid, notes in self.per_game(self.b.user["ach_notes"]):
            for api, text in notes.items():
                name = self.achievement(appid, api).get("name", api)
                rows.append([self.name(appid), name, text, appid, api])
        return rows

    def plans(self) -> list[list]:
        rows = []
        for appid, plan in self.per_game(self.b.user["plans"]):
            for place, api in enumerate(plan or [], 1):
                a = self.achievement(appid, api)
                name, done = a.get("name", api), bool(a.get("achieved"))
                rows.append([self.name(appid), place, name, done, appid, api])
        return rows

    def deadlines(self) -> list[list]:
        rows = []
        for d in sorted(self.b.user["deadlines"], key=lambda d: str(d.get("date"))):
            appid, api = d.get("appid"), d.get("api") or ""
            name = self.achievement(appid, api).get("name", api) if api else ""
            row = [d.get("date"), d.get("title") or "", self.name(appid), name]
            rows.append([*row, d.get("note") or "", bool(d.get("done")), appid, api])
        return rows

    def wishlist(self) -> list[list]:
        return [
            [
                w["appid"],
                w.get("name") or f"App {w['appid']}",
                w.get("price") or "",
                w.get("discount") or 0,
                w.get("total_ach"),
                w.get("rarest_pct"),
                w.get("genres") or [],
                self.known(w.get("deck")),
                self.known(w.get("controller")),
            ]
            for w in self.b.wishlist.get("items") or []
        ]

    def sessions(self) -> list[list]:
        rows = []
        for s in sorted(sessions.load(), key=lambda s: -s["start"]):
            end = s.get("end") or s.get("last") or s["start"]
            minutes = round((end - s["start"]) / 60)
            rows.append([when(s["start"]), when(end), minutes, self.name(s["appid"]), s["appid"]])
        return rows


# ---------------- the files ----------------
def region_style() -> tuple[str, str]:
    """(between columns, decimal mark) from Windows' region settings."""
    if sys.platform != "win32":
        return ",", "."
    import ctypes

    def ask(what: int, default: str) -> str:
        text = ctypes.create_unicode_buffer(8)
        ctypes.windll.kernel32.GetLocaleInfoEx(None, what, text, 8)
        return text.value if len(text.value) == 1 else default

    separator, decimal = ask(0x0C, ","), ask(0x0E, ".")
    return (";" if separator == decimal else separator), decimal


def cell(value, decimal: str) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, datetime):
        return f"{value:%Y-%m-%d %H:%M:%S}"
    if isinstance(value, float):
        return str(value).replace(".", decimal)
    if isinstance(value, int):
        return str(value)
    text = ", ".join(str(v).strip() for v in value) if isinstance(value, list) else str(value)
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\0", "")
    # A name like "=1+1" would run as a formula in Excel.
    return "'" + text if text.lstrip()[:1] in ("=", "+", "-", "@") and text.strip() else text


def to_csv(table: str, rows: list[list], style: tuple[str, str], excel: bool) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out, delimiter=style[0], lineterminator="\r\n")
    writer.writerow([title for title, _ in TABLES[table][1]])
    writer.writerows([cell(v, style[1]) for v in row] for row in rows)
    return out.getvalue().encode("utf-8-sig" if excel else "utf-8")  # Excel needs the BOM.


def to_json(tables: dict[str, list[list]]) -> bytes:
    def plain(value):
        return value.astimezone().isoformat() if isinstance(value, datetime) else value

    data: dict = {
        "app": "popped-export",  # Not "popped": this isn't a backup.
        "version": backend.VERSION,
        "exported_at": datetime.now().astimezone().isoformat(timespec="seconds"),
    }
    for table, rows in tables.items():
        keys = [key for _, key in TABLES[table][1]]
        data[table] = [dict(zip(keys, map(plain, row))) for row in rows]
    return json.dumps(data, indent=1, ensure_ascii=False).encode("utf-8")


def write(dest: Path, data: bytes) -> None:
    part = dest.with_name(dest.name + ".part")
    try:
        part.write_bytes(data)
        os.replace(part, dest)
    except OSError:
        part.unlink(missing_ok=True)
        raise


def new_folder(parent: Path, name: str) -> Path:
    """A folder that doesn't exist yet, so nothing gets mixed up or replaced."""
    for n in range(1, 1000):
        folder = parent / (name if n == 1 else f"{name} ({n})")
        try:
            folder.mkdir()
            return folder
        except FileExistsError:
            continue
    raise FileExistsError(17, "Too many exports in this folder")


class ExportApi(backup.BackupApi):
    """Settings › Backup › Export, and the export buttons on Library and your history."""

    def export_save(self, what, kind="csv", standard=False, ids=None, search=None):
        """what: names from CHOICES. ids: only these games (Library page). search: {q, appid, month}."""
        what = [w for w in CHOICES if w in (what or [])]
        names = [table for w in what for table in CHOICES[w]]
        if not names:
            return {"ok": False, "message": "Pick something to export first."}
        kind = "json" if kind == "json" else "csv"
        title = TABLES[names[0]][0] if len(names) == 1 else "export"
        name = f"Popped {title.lower()} {datetime.now():%Y-%m-%d}"
        folder = kind == "csv" and len(names) > 1
        if self._b.window is None:  # Browser mode.
            place = backend.ROOT / "backups"
            place.mkdir(exist_ok=True)
            place = place if folder else place / f"{name}.{kind}"
        else:
            if folder:
                path = self._ask_path("FOLDER")
            else:
                types = (f"{kind.upper()} file (*.{kind})",)
                path = self._ask_path("SAVE", save_filename=f"{name}.{kind}", file_types=types)
            if not path:
                return {"ok": False, "cancelled": True}
            place = Path(path)
            if not folder and place.suffix.lower() != f".{kind}":
                place = place.with_name(f"{place.name}.{kind}")
        if ids is not None:
            ids = [int(i) for i in ids if str(i).isdigit()]
        rows = Rows(self._b, ids, search if isinstance(search, dict) else None)
        tables = {table: getattr(rows, table)() for table in names}
        style = (",", ".") if standard else region_style()
        try:
            if kind == "json":
                write(place, to_json(tables))
            elif folder:
                place = new_folder(place, name)
                for table, data in tables.items():
                    file = place / f"{TABLES[table][0]}.csv"
                    write(file, to_csv(table, data, style, not standard))
            else:
                write(place, to_csv(names[0], tables[names[0]], style, not standard))
        except OSError as error:
            why = error.strerror or error
            if isinstance(error, PermissionError):
                why = "is the file still open in another program?"
            return {"ok": False, "message": f"Something went wrong when exporting ({why})."}
        return {"ok": True, "path": str(place), "rows": {t: len(r) for t, r in tables.items()}}

    def export_info(self):
        """What the CSV style looks like on this PC."""
        separator, decimal = region_style()
        return {"separator": separator, "decimal": decimal}
