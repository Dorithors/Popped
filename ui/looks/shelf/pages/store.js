/* Shelf: the store. Buying and wishlisting open in Steam. */
import { av, DECK_ICON, DECK_PLAY, diffTag, I, pctBar, revClass } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

let mediaStop = null;
/* Stops a trailer when leaving the page. */
export function stopMedia() { mediaStop?.(); mediaStop = null; }

const STEAM_STORE = id => `steam://store/${id}`;
const browseHref = (kind, v) => `#/store/browse/${kind}/${encodeURIComponent(v)}`;
const tagLinks = (tags, n) => (tags || []).slice(0, n).map(t => `<a class="sh-tag" href="${browseHref("tag", t)}">${esc(t)}</a>`).join("");
const ownTags = x => `${x.owned ? `<span class="sh-own">In library</span>` : ""}${x.wished ? `<span class="sh-wish-b">On wishlist</span>` : ""}`;
const priceBox = (x, cls = "sm") => `<div class="sh-price ${cls}">${x.discount && (x.price_orig || x.price_initial) ? `<span class="sh-disc">-${x.discount}%</span><div><s>${esc(x.price_orig || x.price_initial)}</s><b>${esc(x.price)}</b></div>`
  : x.price ? `<div><b>${esc(x.price)}</b></div>` : ""}</div>`;
const deckBadge = x => x.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
  : x.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : "";
function revSpan(r) { return r ? `<span class="sh-rel-rev ${revClass(r)}">${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}</span>` : ""; }
function storeRow(x, extra = "") {
  return `<a class="sh-rel sh-srow2" href="#/app/${x.appid}" title="${esc(x.name)}">
    <div class="sh-rel-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b>${esc(x.name)}${x.has_ach ? `<i class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}${ownTags(x)}</b>
      <span class="sh-rel-tags">${(x.tags || []).slice(0, 3).map(esc).join(" · ")}</span>${extra || revSpan(x.reviews)}</div>
    <div class="sh-rel-deck">${deckBadge(x)}</div>${priceBox(x)}</a>`;
}
let storeTab = "top", featI = 0, featTimer = null;
/* Special offers only fill whole rows. */
function fullRows() {
  const el = $("#shSpec"); if (!el) return;
  const items = [...el.children]; items.forEach(x => x.hidden = false);
  const cols = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
  const keep = Math.max(cols, items.length - items.length % cols);
  items.forEach((x, i) => x.hidden = i >= keep);
}
addEventListener("resize", P.debounce(fullRows, 150));
export async function pStore(main, arg) {
  clearInterval(featTimer);
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page sh-store">${P.webNote("The Steam store")}</div>`; return; }
  if ((arg || "").startsWith("search/")) return pStoreSearch(main, arg.slice(7));
  if ((arg || "").startsWith("browse/")) { const [, kind, ...v] = arg.split("/"); return pStoreBrowse(main, kind, v.join("/")); }
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}
    <section class="sh-feat" id="shFeat"><div class="sh-dim small">Loading the store…</div></section>
    <section class="sh-sec"><header><h2>Special offers</h2></header><div class="sh-specials" id="shSpec"></div></section>
    <section class="sh-sec"><header><div class="sh-tabs2">${[["top", "Top sellers"], ["new", "New & trending"]].map(([k, l]) => `<button data-st2="${k}" class="${storeTab === k ? "on" : ""}">${l}</button>`).join("")}</div></header>
      <div id="shStoreList"></div></section>
    <div class="sh-dim small sh-store-note">Buying and wishlisting opens in Steam. Popped never handles payments or passwords.</div></div>`;
  wireStoreSearch(main);
  const f = await P.data.storeFront();
  if (P.route.name !== "store") return;
  if (f.error && !f.featured) { $("#shFeat").innerHTML = `<div class="sh-empty">${esc(f.error)}</div>`; return; }
  drawFeat(f.featured || []);
  $("#shSpec").innerHTML = (f.specials || []).slice(0, 12).map(x => `<a class="sh-spec" href="#/app/${x.appid}" title="${esc(x.name)}">
      <div class="sh-spec-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
      <div class="sh-spec-t"><b>${esc(x.name)}</b>${ownTags(x)}</div>${priceBox(x)}</a>`).join("") || `<div class="sh-dim small">No special offers right now.</div>`;
  fullRows();
  const drawList = () => {
    $$("[data-st2]").forEach(b => b.classList.toggle("on", b.dataset.st2 === storeTab));
    $("#shStoreList").innerHTML = (f[storeTab] || []).map(x => storeRow(x)).join("") || `<div class="sh-dim small">Nothing here.</div>`;
  };
  $$("[data-st2]").forEach(b => b.onclick = () => { storeTab = b.dataset.st2; drawList(); });
  drawList();
}
function drawFeat(list) {
  const el = $("#shFeat");
  if (!list.length) { el.innerHTML = ""; return; }
  featI = Math.min(featI, list.length - 1);
  const x = list[featI];
  el.innerHTML = `<header class="sh-feat-h"><h2>Featured &amp; recommended</h2></header>
    <div class="sh-feat-b"><a class="sh-feat-img" href="#/app/${x.appid}">${P.img({ ...x, assets: { header: x.assets?.capsule || x.assets?.header } }, "header", { alt: x.name, fallback: "built" })}</a>
      <div class="sh-feat-t"><a href="#/app/${x.appid}"><h3>${esc(x.name)}</h3></a>${ownTags(x)}
        ${x.short ? `<p>${esc(x.short)}</p>` : ""}
        <div class="sh-feat-tags">${tagLinks(x.tags, 4)}</div>
        <div class="sh-feat-m">${revSpan(x.reviews)}${deckBadge(x)}${x.has_ach ? `<span class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</span>` : ""}</div>
        ${priceBox(x, "lg")}</div>
      <button class="sh-feat-arrow l" id="shFPrev" title="Previous" aria-label="Previous">${I.left}</button><button class="sh-feat-arrow r" id="shFNext" title="Next" aria-label="Next">${I.right}</button></div>
    <div class="sh-feat-dots">${list.map((_, i) => `<button data-fi="${i}" class="${i === featI ? "on" : ""}" aria-label="Featured ${i + 1} of ${list.length}"></button>`).join("")}</div>`;
  const go = i => { featI = (i + list.length) % list.length; drawFeat(list); };
  $("#shFPrev").onclick = () => go(featI - 1); $("#shFNext").onclick = () => go(featI + 1);
  $$("[data-fi]", el).forEach(b => b.onclick = () => go(+b.dataset.fi));
  clearInterval(featTimer);
  featTimer = setInterval(() => { if (P.route.name === "store" && !el.matches(":hover")) go(featI + 1); else if (P.route.name !== "store") clearInterval(featTimer); }, 8000);
}
function storeSearchBar(q = "") {
  return `<div class="sh-ssearch"><label>${I.search}<input id="shSQ" placeholder="Search the Steam store" value="${esc(q)}" autocomplete="off" spellcheck="false"></label>
    <div class="sh-ssug" id="shSSug" hidden></div></div>`;
}
function wireStoreSearch(main) {
  const inp = $("#shSQ", main), sug = $("#shSSug", main);
  const run = P.debounce(async () => {
    const q = inp.value.trim();
    if (q.length < 2) { sug.hidden = true; return; }
    const r = await P.data.storeSearch(q);
    if (inp.value.trim() !== q) return;
    sug.innerHTML = r.items.slice(0, 8).map(x => `<a href="#/app/${x.appid}"><img src="${esc(x.tiny)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(x.name)}</b>${ownTags(x)}<span>${esc(x.price || "")}</span></a>`).join("")
      + (r.items.length ? `<a class="all" href="#/store/search/${encodeURIComponent(q)}">See all results for “${esc(q)}”</a>` : `<div class="sh-dim small">No results.</div>`);
    sug.hidden = false;
  }, 220);
  inp.oninput = run;
  inp.onkeydown = e => { if (e.key === "Enter" && inp.value.trim()) P.go("store/search/" + encodeURIComponent(inp.value.trim())); if (e.key === "Escape") sug.hidden = true; };
  inp.onfocus = () => { if (sug.innerHTML) sug.hidden = false; };
  storeSug = sug;   // One listener for all store pages.
  if (!storeSugWired) { storeSugWired = true; document.addEventListener("mousedown", e => { if (storeSug && !e.target.closest(".sh-ssearch")) storeSug.hidden = true; }); }
}
let storeSug = null, storeSugWired = false;
async function pStoreSearch(main, q) {
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar(q)}<section class="sh-sec"><header><h2>Results for “${esc(q)}”</h2>
    <a class="sh-link" href="#/store">Back to the store</a></header><div id="shSRes" class="sh-dim small">Searching…</div></section></div>`;
  wireStoreSearch(main);
  const r = await P.data.storeSearch(q).catch(e => ({ items: [], error: String(e) }));
  if (P.route.name !== "store" || !$("#shSRes")) return;   // Left the page.
  $("#shSRes").className = "";
  $("#shSRes").innerHTML = (r.items || []).map(x => `<a class="sh-rel sh-srow2" href="#/app/${x.appid}"><div class="sh-rel-img sm"><img src="${esc(x.tiny)}" alt=""></div>
      <div class="sh-rel-t"><b>${esc(x.name)}${ownTags(x)}</b></div>${priceBox(x)}</a>`).join("") || `<div class="sh-empty">No games found.</div>`;
}

/* Games by a developer, publisher or tag. */
async function pStoreBrowse(main, kind, value) {
  const title = { dev: `Games by ${esc(value)}`, pub: `Published by ${esc(value)}`, tag: `Top games tagged ${esc(value)}` }[kind] || esc(value);
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}<section class="sh-sec"><header><h2>${title} <span class="sh-count" id="shBCnt"></span></h2>
    <a class="sh-link" href="#/store">Back to the store</a></header><div id="shBRes" class="sh-dim small">Loading…</div></section></div>`;
  wireStoreSearch(main);
  const r = await P.api.store_browse(kind, value);
  if (P.route.name !== "store") return;
  $("#shBCnt").textContent = r.total ? `(${P.nf.format(r.total)})` : "";
  $("#shBRes").className = "";
  $("#shBRes").innerHTML = (r.items || []).map(x => storeRow(x)).join("") || `<div class="sh-empty">${esc(r.error || "No games found.")}</div>`;
}

/* Most helpful reviews. */
async function drawReviews(appid) {
  const r = await P.data.storeReviews(appid);
  const el = $("#shRevList"); if (!el || P.route.name !== "app" || +P.route.arg !== appid) return;
  el.className = "";
  el.innerHTML = (r.items || []).map(x => `<div class="sh-review">
      <div class="sh-review-h ${x.up ? "up" : "down"}"><i>${x.up ? THUMB_UP : THUMB_DOWN}</i><div><b>${x.up ? "Recommended" : "Not recommended"}</b><span>${esc(x.hours)}</span></div>
        <em>${esc(x.author)} · ${esc(x.date)}</em></div>
      <div class="sh-review-t">${esc(x.text)}</div>
      <div class="sh-review-f"><span>${x.helpful ? `${P.plural(x.helpful, "person", "people")} found this helpful` : ""}</span>${x.url ? `<a class="sh-link" href="steam://openurl/${esc(x.url)}">Open in Steam ${I.ext}</a>` : ""}</div></div>`).join("")
    || `<div class="sh-dim small">${esc(r.error || "No reviews to show.")}</div>`;
  $$(".sh-review-t", el).forEach(tx => { if (tx.scrollHeight > tx.clientHeight + 4) { tx.classList.add("more"); tx.onclick = () => tx.classList.toggle("open"); } });
}
const THUMB_UP = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 21h3V10H2zM22 11c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 2 7.6 7.6C7.2 8 7 8.5 7 9v10c0 1.1.9 2 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"/></svg>`;
const THUMB_DOWN = `<svg viewBox="0 0 24 24" fill="currentColor" style="transform:rotate(180deg)"><path d="M2 21h3V10H2zM22 11c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 2 7.6 7.6C7.2 8 7 8.5 7 9v10c0 1.1.9 2 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"/></svg>`;

/* A game's store page. */
let mediaI = 0;
export async function pApp(main, arg) {
  clearInterval(featTimer);
  const appid = +arg;
  if (P.IS_WEB) {
    const own = Number.isInteger(appid) && (await P.data.lib()).games.some(g => g.appid === appid);
    main.innerHTML = `<div class="sh-page">${P.webNote("Store pages")}${own ? `<a class="sh-link" href="#/game/${appid}">Your achievements for this game</a>` : ""}</div>`;
    return;
  }
  if (!Number.isInteger(appid) || appid <= 0) {   // A wrong address like #/app/abc.
    main.innerHTML = `<div class="sh-page"><div class="sh-empty">There's no game at this address.</div><a class="sh-link" href="#/store">Back to the store</a></div>`;
    return;
  }
  main.innerHTML = `<div class="sh-page sh-dim small">Loading…</div>`;
  const a = await P.data.storeApp(appid);
  if (P.route.name !== "app" || +P.route.arg !== appid) return;
  if (!a.appid) { main.innerHTML = `<div class="sh-page"><div class="sh-empty">${esc(a.error || "Something went wrong when loading this game.")}</div><a class="sh-link" href="#/store">Back to the store</a></div>`; return; }
  mediaI = 0;
  const media = [...a.movies.map(m => ({ kind: "movie", thumb: m.thumb, full: m.thumb, name: m.name, dash: m.dash })), ...a.screenshots.map(s => ({ kind: "shot", thumb: s.thumb, full: s.full }))];
  main.innerHTML = `<div class="sh-app">${a.background ? `<div class="sh-app-bg" style="background-image:url('${esc(a.background)}')"></div>` : ""}
   <div class="sh-page">
    <div class="sh-crumbs"><a href="#/store">Store</a> › ${esc(a.name)}</div>
    <h1 class="sh-app-title">${esc(a.name)}</h1>
    <div class="sh-app-top">
      <div class="sh-media"><div class="sh-media-main" id="shMediaMain"></div>
        <div class="sh-media-strip">${media.map((m, i) => `<button data-mi="${i}" class="${m.kind}"><img src="${esc(m.thumb)}" alt="" loading="lazy">${m.kind === "movie" ? `<i>${I.play}</i>` : ""}</button>`).join("")}</div></div>
      <div class="sh-app-side">${a.header ? `<img class="sh-app-hdr" src="${esc(a.header)}" alt="">` : ""}
        <p>${esc(a.short)}</p>
        ${reviewBlock(a)}
        <dl class="sh-app-dl">
          <dt>Release date</dt><dd>${esc(a.release || "–")}</dd>
          ${a.developers.length ? `<dt>Developer</dt><dd>${a.developers.map(d => `<a href="${browseHref("dev", d)}">${esc(d)}</a>`).join(", ")}</dd>` : ""}
          ${a.publishers.length ? `<dt>Publisher</dt><dd>${a.publishers.map(d => `<a href="${browseHref("pub", d)}">${esc(d)}</a>`).join(", ")}</dd>` : ""}
          ${a.genres.length ? `<dt>Genre</dt><dd>${a.genres.map(g => `<a href="${browseHref("tag", g)}">${esc(g)}</a>`).join(", ")}</dd>` : ""}</dl>
        <div class="sh-feat-tags">${tagLinks(a.tags, 10)}</div></div></div>
    <div class="sh-app-cols"><div>
      <div class="sh-buy"><div class="sh-buy-t"><h3>${a.owned ? "In your library" : a.coming_soon ? `Coming soon` : a.is_free ? `Play ${esc(a.name)}` : `Buy ${esc(a.name)}`}</h3>
          <span>${a.owned ? "You already own this game." : a.is_free ? "Free to play. Installs through Steam." : "Buying and wishlisting opens in Steam."}</span></div>
        ${a.owned ? "" : priceBox(a, "lg")}
        <div class="sh-buy-b">${a.owned ? (a.installed ? `<a class="sh-play" href="steam://rungameid/${a.appid}">${I.play}Play</a>` : `<a class="sh-play install" href="steam://install/${a.appid}" title="Steam asks where to install it">${I.download}Install</a>`)
            + (a.in_popped ? `<a class="sh-btn ghost" href="#/game/${a.appid}">${I.trophy}Your achievements</a>` : "") + `<a class="sh-btn ghost" href="${STEAM_STORE(a.appid)}">View in Steam</a>`
          : a.is_free && !a.coming_soon ? `<a class="sh-play" href="steam://install/${a.appid}" title="Steam asks where to install it">Install in Steam</a>`
          : `<a class="sh-play" href="${STEAM_STORE(a.appid)}">${a.coming_soon ? "Open in Steam" : "Buy in Steam"}</a>
             ${a.wished ? `<span class="sh-wish-b">On wishlist</span>` : `<a class="sh-btn ghost" href="${STEAM_STORE(a.appid)}">Add to wishlist in Steam</a>`}`}</div></div>
      <section class="sh-sec" id="shEdSec" hidden></section>
      ${a.about ? `<section class="sh-sec"><header><h2>About this game</h2></header>
        <div class="sh-about-wrap collapsed" id="shAbout"><div class="sh-about">${a.about}</div><div class="sh-about-fade"></div></div>
        <button class="sh-readmore" id="shReadMore" hidden>Read more</button></section>` : ""}
      ${a.ach_total ? `<section class="sh-sec" id="shAchSec"><header><h2>Achievements <span class="sh-count">(${a.ach_total})</span></h2></header><div class="sh-dim small">Loading achievements…</div></section>` : ""}
      <section class="sh-sec" id="shRevSec"><header><h2>Most helpful reviews</h2>
        <a class="sh-link" href="steam://openurl/https://steamcommunity.com/app/${a.appid}/reviews/">All reviews in Steam ${I.ext}</a></header>
        <div id="shRevList" class="sh-dim small">Loading reviews…</div></section>
      ${a.req_min || a.req_rec ? `<section class="sh-sec"><header><h2>System requirements</h2></header><div class="sh-reqs"><div class="sh-about">${a.req_min}</div><div class="sh-about">${a.req_rec}</div></div></section>` : ""}
    </div><div>
      <section class="sh-panel sh-hunt"><header><h3>Achievement hunting</h3></header>
        ${a.ach_total ? `<div class="sh-hunt-big"><div><label>Achievements</label><b>${a.ach_total}</b></div>
            <div><label>Difficulty</label>${diffTag(a)}</div><div><label>Rarest</label><b>${a.rarest_pct ?? "–"}%</b></div></div>
          <div class="sh-dim small">Difficulty from the rarest achievement: ${a.rarest_pct ?? "–"}% of players have it. Half of the achievements are owned by at least ${a.median_pct ?? "–"}% of players.</div>
          ${a.ach_highlight.length ? `<div class="sh-ach-strip">${a.ach_highlight.map(h => `<i title="${esc(h.name)}" style="background-image:url('${esc(P.cached(h.icon))}')"></i>`).join("")}</div>` : ""}`
          : `<div class="sh-dim small">This game has no Steam achievements.</div>`}
        <h4>Time to 100%</h4><div class="sh-dim small">${a.own_h != null ? `Your own time: <b>${P.fmtH(a.own_h)}</b>. ` : ""}<a class="sh-link" href="${esc(P.hltbUrl(a.name))}">Look it up on HowLongToBeat ${I.ext}</a></div>
        <h4>Steam Deck</h4><div>${deckBadge(a) || `<span class="sh-dim small">${a.deck === "unsupported" ? "Unsupported" : "Not tested yet"}</span>`}</div>
      </section>
      ${S.settings.friends?.enabled !== false ? `<section class="sh-panel sh-appfr" id="shAppFr" hidden></section>` : ""}</div></div>
    <section class="sh-sec sh-similar" id="shSimSec" hidden></section></div></div>`;
  const showMedia = (i, auto = false) => {
    stopMedia();
    mediaI = i; const m = media[i];
    const box = $("#shMediaMain");
    if (!m) box.innerHTML = "";
    else if (m.kind === "movie" && m.dash && window.MediaSource) {
      // Muted autoplay, with sound when you pick one.
      box.innerHTML = `<video class="sh-video" controls playsinline autoplay ${auto ? "muted" : ""} poster="${esc(m.full)}"></video>`;
      mediaStop = P.playDash(box.querySelector("video"), m.dash);
    } else if (m.kind === "movie") {
      box.innerHTML = `<a class="sh-media-movie" href="${STEAM_STORE(a.appid)}" title="Watch in Steam"><img src="${esc(m.full)}" alt=""><i>${I.play}</i><span>${esc(m.name || "Trailer")} · plays in Steam</span></a>`;
    } else box.innerHTML = `<img src="${esc(m.full)}" alt="">`;
    $$("[data-mi]").forEach(b => b.classList.toggle("on", +b.dataset.mi === i));
  };
  $$("[data-mi]").forEach(b => b.onclick = () => showMedia(+b.dataset.mi));
  showMedia(0, true);
  const jump = $("#shRevJump"); if (jump) jump.onclick = () => $("#shRevSec").scrollIntoView({ behavior: "smooth", block: "start" });
  drawReviews(a.appid);
  drawAppExtras(a);
  if ($("#shAppFr")) drawAppFriends(a);
  // About this game starts collapsed when it's long.
  const about = $("#shAbout"), more = $("#shReadMore");
  if (about && more) {
    const fit = () => { if (about.classList.contains("collapsed")) more.hidden = about.scrollHeight <= about.clientHeight + 40; };
    fit(); $$("img", about).forEach(img => img.addEventListener("load", fit, { once: true }));
    if (more.hidden) about.classList.remove("collapsed");
    more.onclick = () => {
      const open = about.classList.toggle("collapsed") === false;
      more.textContent = open ? "Show less" : "Read more";
      if (!open) about.closest(".sh-sec").scrollIntoView({ block: "start", behavior: "smooth" });
    };
  }
}
/* Steam reviews and the Metacritic score. */
function reviewBlock(a) {
  const r = a.reviews, mc = a.metacritic;
  if (!r && !mc) return "";
  const pct = r && r.pct != null ? r.pct : null;
  const mcCls = mc >= 75 ? "good" : mc >= 50 ? "mixed" : "bad";
  return `<div class="sh-revs">
    ${r ? `<button class="sh-rev-steam" id="shRevJump" title="Show the most helpful reviews"><label>Steam reviews</label>
      ${pct != null && r.score ? `<div class="sh-rev-top"><b class="sh-rev-pct ${revClass(r)}">${pct}%</b><span>positive</span></div>` : ""}
      ${pct != null && r.score ? `<div class="sh-rev-bar" title="${pct}% positive, ${100 - pct}% negative"><i style="width:${pct}%"></i></div>` : ""}
      <div class="sh-rev-l"><span class="sh-rel-rev ${revClass(r)}">${esc(r.label)}</span><em>${P.plural(r.count, "review")}</em></div></button>` : ""}
    ${mc ? `<a class="sh-mc" href="${esc(a.metacritic_url || `https://www.metacritic.com/search/${encodeURIComponent(a.name)}/`)}" title="Metacritic score">
      <b class="${mcCls}">${mc}</b><span><label>Metacritic</label><em>${mc >= 75 ? "Generally favorable" : mc >= 50 ? "Mixed or average" : "Generally unfavorable"}</em></span></a>` : ""}</div>`;
}

/* Store page extras. */
let appAchAll = false;
async function drawAppExtras(a) {
  const x = await P.data.storeExtras(a.appid).catch(() => null);
  if (P.route.name !== "app" || +P.route.arg !== a.appid || !x) return;
  // Editions and DLC.
  const ed = $("#shEdSec");
  const note = "";
  if ((x.editions || []).length > 1 || (x.dlc || []).length || note) {
    ed.hidden = false;
    ed.innerHTML = `<header><h2>${(x.dlc || []).length ? "Editions & DLC" : "Editions"}</h2></header>${note}
      ${(x.editions || []).length > 1 ? `<div class="sh-eds">${x.editions.map(e => `<a class="sh-ed" href="${STEAM_STORE(a.appid)}" title="Buy in Steam"><b>${esc(e.name)}</b>${e.savings ? `<em>${esc(e.savings)}</em>` : ""}<span>${esc(e.price)}</span></a>`).join("")}</div>` : ""}
      ${(x.dlc || []).length ? `<div class="sh-dlcs">${x.dlc.map(d => `<a class="sh-rel sh-srow2 sh-dlc" href="#/app/${d.appid}">
          <div class="sh-rel-img">${P.img(d, "header", { alt: d.name, fallback: "built" })}</div>
          <div class="sh-rel-t"><b>${esc(d.name)}${ownTags(d)}</b>${revSpan(d.reviews)}</div><div></div>${priceBox(d)}</a>`).join("")}</div>` : ""}`;
  }
  // Every achievement, easiest first.
  const sec = $("#shAchSec");
  if (sec) {
    const list = x.achievements || [];
    const hideSp = S.settings.hide_spoilers !== false;
    const row = h => `<div class="sh-ach sh-sach ${h.hidden && hideSp ? "spoiler" : ""}">
      <div class="sh-ach-ico" ${h.icon ? `style="background-image:url('${esc(P.cached(h.icon))}')"` : ""}>${h.icon ? "" : I.trophy}</div>
      <div class="sh-ach-t">${h.hidden && hideSp ? `<em class="sh-spoil-l">Hidden achievement · hover to reveal</em>` : ""}<b>${esc(h.name)}</b><span>${esc(h.desc || (h.hidden ? "Hidden achievement" : ""))}</span></div>
      <div class="sh-ach-p"><b>${h.pct == null ? "–" : h.pct + "%"}</b><span>${P.rarity(h.pct)}</span>${pctBar(h.pct, h.pct == null ? "" : h.pct < 1 ? "r4" : h.pct < 5 ? "r3" : h.pct < 20 ? "r2" : "r1")}</div></div>`;
    const draw = () => {
      const shown = appAchAll ? list : list.slice(0, 12);
      sec.innerHTML = `<header><h2>Achievements <span class="sh-count">(${list.length || a.ach_total})</span></h2>
          ${a.in_popped ? `<a class="sh-link" href="#/game/${a.appid}">Your progress ${I.right}</a>` : ""}<span class="sh-dim small sh-sach-note">Easiest first</span></header>
        ${list.length ? shown.map(row).join("") : `<div class="sh-dim small">Something went wrong when loading the achievements.</div>`}
        ${list.length > 12 ? `<button class="sh-readmore" id="shAchAll">${appAchAll ? "Show fewer" : `Show all ${list.length}`}</button>` : ""}`;
      $("#shAchAll", sec)?.addEventListener("click", () => { appAchAll = !appAchAll; draw(); });
    };
    appAchAll = false; draw();
  }
  // More like this.
  const sim = $("#shSimSec");
  if ((x.similar || []).length) {
    sim.hidden = false;
    sim.innerHTML = `<header><h2>More like this</h2><span class="sh-dim small">Recommended by Steam</span></header>
      <div class="sh-simgrid">${x.similar.map(g => storeRow(g, `<span class="sh-sim-h">${g.rarest_pct != null ? `${diffTag(g)}<em>rarest ${g.rarest_pct}%</em>` : `<em>No achievements</em>`}</span>`)).join("")}</div>`;
  }
}
/* Friends who own the game. */
async function drawAppFriends(a) {
  const r = await P.data.storeFriends(a.appid).catch(() => null);
  const el = $("#shAppFr");
  if (P.route.name !== "app" || +P.route.arg !== a.appid || !el || !r || !r.total) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Friends who own it</h3>${r.friends.length ? `<span class="sh-count">(${r.friends.length + r.more})</span>` : ""}</header>
    ${r.needs_refresh ? `<div class="sh-dim small">Refresh friends on the Friends page to see which games they own.</div>`
      : r.friends.length ? r.friends.map(f => `<a class="sh-fa-row sh-appfr-r" href="#/friend/${f.steamid}">${av(f, "sm")}<b>${esc(f.name)}</b>
          ${f.total ? `<span class="sh-appfr-p">${pctBar(f.pct, f.pct >= 100 ? "gold" : "")}<em>${f.unlocked}/${f.total}</em></span>` : ""}</a>`).join("")
        + (r.more ? `<div class="sh-dim small">and ${r.more} more</div>` : "")
      : `<div class="sh-dim small">None of the ${r.checked} friends Popped checked own it.</div>`}`;
}
