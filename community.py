"""Reader for Steam guides and discussion threads.

Only two kinds of public pages are read:
  guides   https://steamcommunity.com/sharedfiles/filedetails/?id=<id>
  threads  https://steamcommunity.com/app/<appid>/discussions/<forum>/<topic>/
Their HTML is cleaned: scripts, styles and forms never get through.
"""

from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urlparse

import feeds
import backend

COMMUNITY = "https://steamcommunity.com"
IMG_OK = re.compile(r"^https://([a-z0-9-]+\.)*(steamstatic\.com|steamusercontent\.com)/", re.I)
REPLIES_PER_PAGE = 15


def parse_url(url: str) -> dict | None:
    """What a supported URL points to, or None."""
    try:
        parts = urlparse(url or "")
    except ValueError:
        return None
    if (
        parts.scheme not in ("https", "http")
        or (parts.hostname or "").lower() != "steamcommunity.com"
    ):
        return None
    if parts.path.rstrip("/") == "/sharedfiles/filedetails":
        guide = (parse_qs(parts.query).get("id") or [""])[0]
        return {"kind": "guide", "id": guide} if guide.isdigit() else None
    match = re.match(r"^/app/(\d+)/discussions/(\d+)/(\d+)/?$", parts.path)
    if match:
        return {"kind": "thread", "appid": int(match[1]), "forum": match[2], "topic": match[3]}
    return None


VOID = {"br", "img", "hr", "input", "meta", "link", "source", "wbr"}


class Capture(HTMLParser):
    """The inner HTML of every element with class `cls`."""

    def __init__(self, cls: str):
        super().__init__(convert_charrefs=True)
        self.cls, self.found, self.depth, self.buffer, self.attrs = cls, [], 0, [], {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.depth:
            self.buffer.append(self.get_starttag_text() or "")
            if tag not in VOID:
                self.depth += 1
        elif self.cls in (attrs.get("class") or "").split() and tag not in VOID:
            self.depth, self.buffer, self.attrs = 1, [], attrs

    def handle_startendtag(self, tag, attrs):
        if self.depth:
            self.buffer.append(self.get_starttag_text() or "")

    def handle_endtag(self, tag):
        if not self.depth:
            return
        self.depth -= 1
        if self.depth:
            self.buffer.append(f"</{tag}>")
        else:
            self.found.append((self.attrs, "".join(self.buffer)))

    def handle_data(self, data):
        if self.depth:
            self.buffer.append(html.escape(data, quote=False))


def capture(page: str, cls: str) -> list[tuple[dict, str]]:
    parser = Capture(cls)
    try:
        parser.feed(page)
        parser.close()
    except Exception:  # noqa: BLE001
        pass
    return parser.found


def first(page: str, cls: str) -> str:
    """The inner HTML of the first element with this class."""
    found = capture(page, cls)
    return found[0][1] if found else ""


def text(page: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page or ""))).strip()


# Steam's headings, quotes and code. Other divs become paragraphs.
DIV_TAGS = {
    "bb_h1": "h3",
    "bb_h2": "h4",
    "bb_h3": "h4",
    "bb_blockquote": "blockquote",
    "quote": "blockquote",
    "bb_code": "pre",
}


class Clean(HTMLParser):
    """Keeps only safe HTML."""

    KEEP = set("p ul ol li h1 h2 h3 h4 blockquote pre code table tr td th tbody".split())
    KEEP |= set("b strong i em u s strike span sub sup".split())
    DROP = set("script style iframe object form textarea select button svg noscript".split())

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip, self.stack = [], 0, []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if tag in self.DROP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "br":
            self.out.append("<br>")
        elif tag == "img":
            src = attrs.get("src") or ""
            if "emoticon" in src:
                self.out.append(f'<img class="rd-emo" src="{html.escape(src)}" alt="">')
            elif IMG_OK.match(src):
                self.out.append(f'<img src="{html.escape(src)}" loading="lazy" alt="">')
        elif tag == "a":
            href = attrs.get("href") or ""
            outside = re.match(r"^https://steamcommunity\.com/linkfilter/\?(?:u|url)=(.+)$", href)
            if outside:
                href = unquote(outside[1])
            ok = re.match(r"^https?://", href)
            self.stack.append("a" if ok else "")
            if ok:
                self.out.append(f'<a href="{html.escape(href)}">')
        elif tag == "div":
            if "sharedFilePreviewYouTubeVideo" in classes and attrs.get("id"):
                video = html.escape(attrs["id"] or "")
                url = f"https://www.youtube.com/watch?v={video}"
                self.out.append(
                    f'<p><a class="rd-yt" href="{url}">Watch the video on YouTube</a></p>'
                )
                self.skip += 1
                self.stack.append("skipdiv")
                return
            block = next((DIV_TAGS[c] for c in DIV_TAGS if c in classes), "p")
            self.stack.append(block)
            self.out.append(f"<{block}>")
        elif tag in self.KEEP:
            self.stack.append(tag)
            self.out.append(f"<{tag}>")
        else:
            self.stack.append("")

    def handle_endtag(self, tag):
        if tag in self.DROP:
            self.skip = max(0, self.skip - 1)
            return
        if tag in ("br", "img") or not self.stack:
            return
        open_tag = self.stack.pop()
        if open_tag == "skipdiv":
            self.skip = max(0, self.skip - 1)
        elif open_tag and not self.skip:
            self.out.append(f"</{open_tag}>")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False))


def clean(page: str, limit: int = 400_000) -> str:
    parser = Clean()
    try:
        parser.feed((page or "")[:limit])
        parser.close()
    except Exception:  # noqa: BLE001
        return html.escape(text(page))
    return re.sub(r"(<p>\s*</p>)+", "", "".join(parser.out))


def fetch(url: str, params: dict, what: str) -> str:
    body = feeds.get_bytes(url, params)
    if not body:
        raise RuntimeError(f"Steam didn't return this {what}.")
    return body.decode("utf-8", "replace")


def guide(guide_id: str) -> dict:
    url = f"{COMMUNITY}/sharedfiles/filedetails/?id={guide_id}"
    page = fetch(url, {"l": "english"}, "guide")
    title = text(first(page, "workshopItemTitle"))
    if not title:
        raise RuntimeError("This guide isn't public or doesn't exist.")
    preview = re.search(r'class="guidePreviewImage">\s*<img[^>]+src="([^"]+)"', page)
    dates = [text(found) for _, found in capture(page, "detailsStatRight")]
    stars = re.search(r"(\d)-star_large\.png", page)
    app = re.search(r'href="https://steamcommunity\.com/app/(\d+)', page)
    sections = [
        {
            "title": text(first(section, "subSectionTitle")),
            "html": clean(first(section, "subSectionDesc")),
        }
        for _, section in capture(page, "subSection")
    ]
    return {
        "kind": "guide",
        "url": url,
        "title": title,
        "author": text(first(page, "friendBlockContent").split("<br")[0]),
        "desc": clean(first(page, "guideTopDescription")),
        "image": preview[1] if preview and IMG_OK.match(preview[1]) else "",
        "posted": dates[0] if dates else "",
        "updated": dates[1] if len(dates) > 1 else "",
        "ratings": text(first(page, "numRatings")),
        "stars": int(stars[1]) if stars else None,
        "appid": int(app[1]) if app else None,
        "sections": sections,
    }


def thread(appid: int, forum: str, topic: str, page_number: int) -> dict:
    url = f"{COMMUNITY}/app/{appid}/discussions/{forum}/{topic}/"
    params = {"l": "english", **({"ctp": page_number} if page_number > 1 else {})}
    page = fetch(url, params, "thread")
    title = text(first(page, "topic"))
    if not title:
        raise RuntimeError("This thread isn't public or doesn't exist.")
    posted = re.search(
        r'class="date commentthread_comment_timestamp"[^>]*data-timestamp="(\d+)"', page
    )
    first_post = next(
        (
            found
            for attrs, found in capture(page, "content")
            if (attrs.get("id") or "").startswith("forum_op_content")
        ),
        "",
    )
    forum_name = re.search(r'"forum_display_name":"([^"]*)"', page)
    replies = []
    for _, comment in capture(page, "commentthread_comment"):
        reply = clean(first(comment, "commentthread_comment_text"))
        if reply:
            stamp = re.search(r'data-timestamp="(\d+)"', comment)
            author = text(first(comment, "commentthread_author_link"))
            replies.append({"author": author, "t": int(stamp[1]) if stamp else 0, "html": reply})
    total = re.search(r"of\s+([\d,]+)", text(first(page, "forum_paging_summary")))
    total_replies = int(total[1].replace(",", "")) if total else len(replies)
    return {
        "kind": "thread",
        "url": url,
        "appid": appid,
        "title": title,
        "forum": forum_name[1] if forum_name else "",
        "op": {
            "author": text(first(page, "forum_op_author")),
            "t": int(posted[1]) if posted else 0,
            "html": clean(first_post),
        },
        "replies": replies,
        "page": page_number,
        "pages": max(1, -(-total_replies // REPLIES_PER_PAGE)),
        "total": total_replies,
    }


HTML_KEYS = ("html", "desc", "summary")


def reclean(o):
    """Cleans saved HTML again when it's read, in case the saved copy was changed."""
    if isinstance(o, dict):
        return {
            k: clean(v) if k in HTML_KEYS and isinstance(v, str) else reclean(v)
            for k, v in o.items()
        }
    if isinstance(o, list):
        return [reclean(v) for v in o]
    return o


def read(url: str, page: int = 1, force: bool = False) -> dict:
    """The guide or thread at `url`, cached for 6 hours."""
    target = parse_url(url)
    if not target:
        return {"error": "Popped can only show Steam guides and discussion threads here."}
    if target["kind"] == "guide":
        return reclean(
            feeds.cached(f"read:guide:{target['id']}", "game", lambda: guide(target["id"]), force)
        )
    page = max(1, int(page or 1))
    return reclean(
        feeds.cached(
            f"read:thread:{target['topic']}:{page}",
            "game",
            lambda: thread(target["appid"], target["forum"], target["topic"], page),
            force,
        )
    )


# What the UI calls.
class ReaderApi:
    """What the UI calls: the guide and thread reader."""

    _b: backend.Backend

    def read_community(self, url, page=1, force=False):
        """Reader: a Steam guide or thread."""

        return read(str(url), int(page or 1), bool(force))
