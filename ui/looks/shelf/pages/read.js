/* Shelf: the reader for Steam guides and threads. */
import { I } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

export async function pRead(main, arg) {
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page">${P.webNote("Steam guides and discussions")}</div>`; return; }
  const m = /^(\d+)\/(.+)$/.exec(arg || "");
  const page = m ? +m[1] : 1, url = m ? m[2] : arg;
  main.innerHTML = `<div class="sh-page sh-read"><div class="sh-dim small">Loading…</div></div>`;
  const x = await P.data.read(url, page);
  if (P.route.name !== "read" || P.route.arg !== arg) return;
  const el = $(".sh-read", main);
  if (x.error && !x.title) { el.innerHTML = `<div class="sh-empty">${esc(x.error)}${/^https:\/\/steamcommunity\.com\//.test(url) ? `<br><br><a class="sh-link" href="steam://openurl/${esc(url)}">Open in Steam ${I.ext}</a>` : ""}</div>`; return; }
  const owned = x.appid && S.lib?.games?.some(g => g.appid === x.appid);
  const game = x.appid ? `<a class="sh-link" href="#/${owned ? "game" : "app"}/${x.appid}">${esc(S.lib?.games?.find(g => g.appid === x.appid)?.name || "Game page")}</a><span>›</span>` : "";
  const openSteam = `<a class="sh-btn ghost" href="steam://openurl/${esc(x.url)}" title="Rate, comment or favourite in Steam">${I.ext}Open in Steam</a>`;
  const back = history.length > 1 ? `<button class="sh-btn ghost" id="rdBack">${I.left}Back</button>` : "";
  if (x.kind === "guide") {
    const stars = x.stars ? `<span class="sh-stars" title="${x.stars} of 5 stars">${"★".repeat(x.stars)}<s>${"★".repeat(5 - x.stars)}</s></span>` : "";
    el.innerHTML = `<div class="rd-crumb">${back}${game}<span>Guide</span><span class="rd-sp"></span>${openSteam}</div>
      <div class="rd-cols"><article class="rd-body">
        <header class="rd-head">${x.image ? `<img class="rd-cover" src="${esc(P.cached(x.image))}" alt="">` : ""}<div>
          <h1>${esc(x.title)}</h1>
          <div class="rd-meta">${x.author ? `By <b>${esc(x.author)}</b>` : ""}${stars}${x.ratings ? `<span>${esc(x.ratings)}</span>` : ""}
            ${x.updated ? `<span>Updated ${esc(x.updated)}</span>` : x.posted ? `<span>Posted ${esc(x.posted)}</span>` : ""}</div>
          ${x.desc ? `<div class="rd-desc">${x.desc}</div>` : ""}</div></header>
        ${(x.sections || []).map((sc, i) => `<section class="rd-sec" id="rdS${i}"><h2>${esc(sc.title)}</h2><div class="rd-html">${sc.html}</div></section>`).join("")}
      </article>
      ${(x.sections || []).length > 1 ? `<nav class="rd-toc"><h4>Contents</h4>${x.sections.map((sc, i) => `<button data-sec="${i}">${esc(sc.title)}</button>`).join("")}</nav>` : ""}</div>`;
    $$("[data-sec]", el).forEach(b => b.onclick = () => $(`#rdS${b.dataset.sec}`, el).scrollIntoView({ behavior: "smooth", block: "start" }));
  } else {
    const post = (p, op) => `<div class="rd-post ${op ? "op" : ""}"><div class="rd-post-h"><b>${esc(p.author || "Someone")}</b>${p.t ? `<span>${P.fmtDate(p.t)}</span>` : ""}</div>
      <div class="rd-html">${p.html || `<span class="sh-dim">(empty)</span>`}</div></div>`;
    const pager = x.pages > 1 ? `<div class="rd-pager">
      ${page > 1 ? `<a class="sh-btn ghost" href="#/read/${page - 1}/${encodeURIComponent(url)}">${I.left}Previous page</a>` : ""}
      <span>Page ${page} of ${x.pages}</span>
      ${page < x.pages ? `<a class="sh-btn ghost" href="#/read/${page + 1}/${encodeURIComponent(url)}">Next page${I.right}</a>` : ""}</div>` : "";
    el.innerHTML = `<div class="rd-crumb">${back}${game}<span>${esc(x.forum || "Discussions")}</span><span class="rd-sp"></span>${openSteam}</div>
      <article class="rd-body rd-thread"><h1>${esc(x.title)}</h1>
        ${page === 1 ? post(x.op, true) : ""}
        <div class="rd-replies-h">${P.plural(x.total || 0, "reply", "replies")}</div>
        ${(x.replies || []).map(r => post(r)).join("") || `<div class="sh-dim small">No replies on this page.</div>`}
        ${pager}</article>`;
  }
  $("#rdBack", el)?.addEventListener("click", () => history.back());
  // Images go through the art cache, Steam links open in Popped.
  $$(".rd-html img, .rd-desc img", el).forEach(i => { i.src = P.cached(i.getAttribute("src")); });
  $$(".rd-html a[href], .rd-desc a[href]", el).forEach(a => { const h = P.inAppHref(a.getAttribute("href")); if (h) a.setAttribute("href", h); });
}
