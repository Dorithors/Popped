"""In-app reader for Steam Community guides and discussion threads (read-only).

Only two kinds of public pages are fetched, both on steamcommunity.com:
  guides   https://steamcommunity.com/sharedfiles/filedetails/?id=<id>
  threads  https://steamcommunity.com/app/<appid>/discussions/<forum>/<topic>/  (page = ?ctp=<n>)
Their HTML goes through an allowlist sanitiser: text, headings, lists, quotes and code, Steam-hosted
images, and links (which the UI opens outside the app, or in this reader for other guides/threads).
Scripts, styles, forms and event attributes never get through. Rating, commenting and anything else
needing a Steam account stays in Steam ("Open in Steam").
"""
from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlparse

import feeds

COMMUNITY = "https://steamcommunity.com"
IMG_OK = re.compile(r"^https://([a-z0-9-]+\.)*(steamstatic\.com|steamusercontent\.com)/", re.I)


def parse_url(url: str) -> dict | None:
    """{"kind": "guide", "id": ...} or {"kind": "thread", "appid", "forum", "topic"} for a supported URL."""
    try:
        u = urlparse(url or "")
    except ValueError:
        return None
    if u.scheme not in ("https", "http") or (u.hostname or "").lower() != "steamcommunity.com":
        return None
    if u.path.rstrip("/") == "/sharedfiles/filedetails":
        gid = (parse_qs(u.query).get("id") or [""])[0]
        return {"kind": "guide", "id": gid} if gid.isdigit() else None
    m = re.match(r"^/app/(\d+)/discussions/(\d+)/(\d+)/?$", u.path)
    if m:
        return {"kind": "thread", "appid": int(m[1]), "forum": m[2], "topic": m[3]}
    return None


# --------------------------------------------------------------------------- #
# HTML helpers
# --------------------------------------------------------------------------- #
class _Capture(HTMLParser):
    """Collect the inner HTML of every element whose class list contains `cls` (outermost matches only)."""
    def __init__(self, cls: str):
        super().__init__(convert_charrefs=True)
        self.cls, self.found, self.depth, self.buf, self.attrs = cls, [], 0, [], {}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        void = tag in ("br", "img", "hr", "input", "meta", "link", "source", "wbr")
        if self.depth:
            self.buf.append(self.get_starttag_text() or "")
            if not void:
                self.depth += 1
        elif self.cls in (a.get("class") or "").split() and not void:
            self.depth, self.buf, self.attrs = 1, [], a

    def handle_startendtag(self, tag, attrs):
        if self.depth:
            self.buf.append(self.get_starttag_text() or "")

    def handle_endtag(self, tag):
        if not self.depth:
            return
        self.depth -= 1
        if self.depth:
            self.buf.append(f"</{tag}>")
        else:
            self.found.append((self.attrs, "".join(self.buf)))

    def handle_data(self, data):
        if self.depth:
            self.buf.append(html.escape(data, quote=False))


def capture(src: str, cls: str) -> list[tuple[dict, str]]:
    p = _Capture(cls)
    try:
        p.feed(src)
        p.close()
    except Exception:  # noqa: BLE001
        pass
    return p.found


def text(src: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", src or ""))).strip()


class _Clean(HTMLParser):
    """Allowlist sanitiser for guide sections and posts."""
    BLOCK = {"p", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "pre", "code", "table", "tr", "td", "th", "tbody"}
    INLINE = {"b", "strong", "i", "em", "u", "s", "strike", "span", "sub", "sup"}
    DROP = {"script", "style", "iframe", "object", "form", "textarea", "select", "button", "svg", "noscript"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip, self.stack = [], 0, []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag in self.DROP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "br":
            self.out.append("<br>")
            return
        if tag == "img":
            src = a.get("src") or ""
            if IMG_OK.match(src) and "emoticon" not in src:
                self.out.append(f'<img src="{html.escape(src)}" loading="lazy" alt="">')
            elif "emoticon" in src:
                self.out.append(f'<img class="rd-emo" src="{html.escape(src)}" alt="">')
            return
        if tag == "a":
            href = a.get("href") or ""
            m = re.match(r"^https://steamcommunity\.com/linkfilter/\?(?:u|url)=(.+)$", href)
            if m:
                from urllib.parse import unquote
                href = unquote(m[1])
            ok = re.match(r"^https?://", href)
            self.stack.append("a" if ok else "")
            if ok:
                self.out.append(f'<a href="{html.escape(href)}">')
            return
        if tag == "div":
            # Steam's bbcode output: bb_h1/h2/h3 headings, quotes, code; other divs become paragraphs
            t = "h3" if "bb_h1" in cls else "h4" if ("bb_h2" in cls or "bb_h3" in cls) else \
                "blockquote" if ("bb_blockquote" in cls or "quote" in cls) else \
                "pre" if "bb_code" in cls else "p"
            if "sharedFilePreviewYouTubeVideo" in cls and a.get("id"):
                vid = html.escape(a["id"])
                self.out.append(f'<p><a class="rd-yt" href="https://www.youtube.com/watch?v={vid}">Watch the video on YouTube</a></p>')
                self.skip += 1
                self.stack.append("skipdiv")
                return
            self.stack.append(t)
            self.out.append(f"<{t}>")
            return
        if tag in self.BLOCK or tag in self.INLINE:
            self.stack.append(tag)
            self.out.append(f"<{tag}>")
            return
        self.stack.append("")

    def handle_endtag(self, tag):
        if tag in self.DROP:
            self.skip = max(0, self.skip - 1)
            return
        if tag in ("br", "img"):
            return
        if not self.stack:
            return
        t = self.stack.pop()
        if t == "skipdiv":
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or not t:
            return
        self.out.append(f"</{t}>")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False))


def clean(src: str, limit: int = 400_000) -> str:
    c = _Clean()
    try:
        c.feed((src or "")[:limit])
        c.close()
    except Exception:  # noqa: BLE001
        return html.escape(text(src))
    out = "".join(c.out)
    return re.sub(r"(<p>\s*</p>)+", "", out)


# --------------------------------------------------------------------------- #
# pages
# --------------------------------------------------------------------------- #
def _guide(gid: str) -> dict:
    url = f"{COMMUNITY}/sharedfiles/filedetails/?id={gid}"
    body = feeds.get_bytes(url, {"l": "english"})
    if not body:
        raise RuntimeError("Steam didn't return this guide.")
    src = body.decode("utf-8", "replace")
    title = text((capture(src, "workshopItemTitle") or [({}, "")])[0][1])
    if not title:
        raise RuntimeError("This guide isn't public or doesn't exist.")
    author = text(((capture(src, "friendBlockContent") or [({}, "")])[0][1]).split("<br")[0])
    desc = clean((capture(src, "guideTopDescription") or [({}, "")])[0][1])
    prev = re.search(r'class="guidePreviewImage">\s*<img[^>]+src="([^"]+)"', src)
    dates = [text(x) for _, x in capture(src, "detailsStatRight")]
    ratings = text((capture(src, "numRatings") or [({}, "")])[0][1])
    stars = re.search(r"(\d)-star_large\.png", src)
    app = re.search(r'href="https://steamcommunity\.com/app/(\d+)', src)
    sections = []
    for _, sec in capture(src, "subSection"):
        t = text((capture(sec, "subSectionTitle") or [({}, "")])[0][1])
        d = (capture(sec, "subSectionDesc") or [({}, "")])[0][1]
        sections.append({"title": t, "html": clean(d)})
    return {"kind": "guide", "url": url, "title": title, "author": author, "desc": desc,
            "image": prev[1] if prev and IMG_OK.match(prev[1]) else "",
            "posted": dates[0] if dates else "", "updated": dates[1] if len(dates) > 1 else "",
            "ratings": ratings, "stars": int(stars[1]) if stars else None,
            "appid": int(app[1]) if app else None, "sections": sections}


def _thread(appid: int, forum: str, topic: str, page: int) -> dict:
    url = f"{COMMUNITY}/app/{appid}/discussions/{forum}/{topic}/"
    body = feeds.get_bytes(url, {"l": "english", **({"ctp": page} if page > 1 else {})})
    if not body:
        raise RuntimeError("Steam didn't return this thread.")
    src = body.decode("utf-8", "replace")
    title = text((capture(src, "topic") or [({}, "")])[0][1])
    if not title:
        raise RuntimeError("This thread isn't public or doesn't exist.")
    op_author = text((capture(src, "forum_op_author") or [({}, "")])[0][1])
    op_t = re.search(r'class="date commentthread_comment_timestamp"[^>]*data-timestamp="(\d+)"', src)
    op = clean(next((x for a, x in capture(src, "content") if (a.get("id") or "").startswith("forum_op_content")), ""))
    forum_name = re.search(r'"forum_display_name":"([^"]*)"', src)
    replies = []
    for _, c in capture(src, "commentthread_comment"):
        who = text((capture(c, "commentthread_author_link") or [({}, "")])[0][1])
        t = re.search(r'data-timestamp="(\d+)"', c)
        body_html = clean((capture(c, "commentthread_comment_text") or [({}, "")])[0][1])
        if body_html:
            replies.append({"author": who, "t": int(t[1]) if t else 0, "html": body_html})
    summary = text((capture(src, "forum_paging_summary") or [({}, "")])[0][1])
    total = re.search(r"of\s+([\d,]+)", summary)
    total_n = int(total[1].replace(",", "")) if total else len(replies)
    per = 15
    return {"kind": "thread", "url": url, "appid": appid, "title": title, "forum": forum_name[1] if forum_name else "",
            "op": {"author": op_author, "t": int(op_t[1]) if op_t else 0, "html": op},
            "replies": replies, "page": page, "pages": max(1, -(-total_n // per)), "total": total_n}


def read(url: str, page: int = 1, force: bool = False) -> dict:
    """Guide or thread at `url`, sanitised and cached for 6 hours (saved copy first)."""
    p = parse_url(url)
    if not p:
        return {"error": "Popped can only show Steam guides and discussion threads here."}
    if p["kind"] == "guide":
        return feeds.cached(f"read:guide:{p['id']}", "game", lambda: _guide(p["id"]), force)
    page = max(1, int(page or 1))
    return feeds.cached(f"read:thread:{p['topic']}:{page}", "game",
                        lambda: _thread(p["appid"], p["forum"], p["topic"], page), force)
