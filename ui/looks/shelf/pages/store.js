/* Shelf: the store. Buying and wishlisting open in Steam. */
import { achOnly, setAchOnly, learnCurrency, kindName, listHref, parseQ, pList, pCharts, chartRows, pQueue, rememberViewed, viewed, clearViewed } from "./storelists.js";
import { av, dangerTag, DECK_ICON, DECK_PLAY, diffTag, I, pctBar, playData, rarBar, revClass } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

let mediaStop = null;
/* Stops a trailer when leaving the page. */
export function stopMedia() { mediaStop?.(); mediaStop = null; }

export const STEAM_STORE = id => `steam://store/${id}`;
export const browseHref = (kind, v) => listHref("all", kind === "tag" ? { tags: [v] } : { [kind]: v });
export const tagLinks = (tags, n) => (tags || []).slice(0, n).map(t => `<a class="sh-tag" href="${browseHref("tag", t)}">${esc(t)}</a>`).join("");
export const ownTags = x => `${x.owned ? `<span class="sh-own">In library</span>` : ""}${x.wished ? `<span class="sh-wish-b">On wishlist</span>` : ""}`;
export const priceBox = (x, cls = "sm") => `<div class="sh-price ${cls}">${x.discount && (x.price_orig || x.price_initial) ? `<span class="sh-disc">-${x.discount}%</span><div><s>${esc(x.price_orig || x.price_initial)}</s><b>${esc(x.price)}</b></div>`
  : x.price ? `<div><b>${esc(x.price)}</b></div>` : ""}</div>`;
export const deckBadge = x => x.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
  : x.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : "";
export function revSpan(r) { return r ? `<span class="sh-rel-rev ${revClass(r)}">${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}</span>` : ""; }
/* Steam Hunters numbers on store rows: rows draw at once, the numbers follow in one batch. */
export const shKnown = new Map(); const shWant = new Set();
let shTimer = 0;
export const shText = v => v ? `${v.n ? `<span title="Achievements">${I.trophy}${v.n}</span>` : ""}${v.median_h != null ? `<span title="Median time to 100% (Steam Hunters)">~${P.fmtH(v.median_h)} to 100%</span>` : ""}${v.unob ? `<span class="sh-danger" title="${P.plural(v.unob, "achievement")} can't be unlocked any more (Steam Hunters)">${I.danger}</span>` : ""}` : "";
function shPaint(id) {
  document.querySelectorAll(`[data-shrow="${id}"]`).forEach(el => { el.innerHTML = shText(shKnown.get(id)); });
}
export function shAsk(id) {
  if (S.settings.steamhunters === false || P.IS_WEB) return;
  if (shKnown.has(id)) { setTimeout(() => shPaint(id)); return; }
  shWant.add(id);
  clearTimeout(shTimer);
  shTimer = setTimeout(async () => {
    const ids = [...shWant]; shWant.clear();
    const got = await P.api.store_sh(ids).catch(() => ({}));
    ids.forEach(id => { shKnown.set(id, got[id] || null); shPaint(id); });
  }, 60);
}
export function storeRow(x, extra = "", sh = !extra) {
  if (sh) shAsk(x.appid);
  return `<a class="sh-rel sh-srow2" href="#/app/${x.appid}" title="${esc(x.name)}">
    <div class="sh-rel-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b><span class="sh-rel-n">${esc(x.name)}</span>${x.has_ach ? `<i class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}${ownTags(x)}</b>
      <span class="sh-rel-tags">${(x.tags || []).slice(0, 3).map(esc).join(" · ")}</span>${sh ? `<span class="sh-rowl">${x.diff ? diffTag(x) : ""}<span class="sh-rowsh" data-shrow="${x.appid}">${shText(shKnown.get(x.appid))}</span></span>` : ""}${extra || revSpan(x.reviews)}</div>
    <div class="sh-rel-deck">${deckBadge(x)}</div>${priceBox(x)}</a>`;
}
let storeTab = "top", huntTab = "most", featI = 0, featTimer = null;
/* Tile grids only fill whole rows. */
function fullRows() {
  $$(".sh-specials").forEach(el => {
    const items = [...el.children]; items.forEach(x => x.hidden = false);
    const cols = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
    const keep = Math.min(Math.max(cols, items.length - items.length % cols), cols * (+el.dataset.rows || 99));
    items.forEach((x, i) => x.hidden = i >= keep);
  });
}
addEventListener("resize", P.debounce(fullRows, 150));
const TABS = [["top", "Top sellers"], ["new", "New & trending"], ["upcoming", "Popular upcoming"], ["free", "Free to play"], ["under5", ""], ["under10", ""]];
export const CATS = [["free", "Free to play"], ["earlyaccess", "Early Access"], ["demos", "Demos"], ["deck", "Steam Deck verified"],
  ...["Action", "Adventure", "RPG", "Strategy", "Simulation", "Puzzle", "Roguelike", "Horror", "Survival", "Open World", "Platformer", "Racing", "Sports", "Co-op"].map(t => ["all", t, t])];
const tile = (x, extra = "") => `<a class="sh-spec" href="#/app/${x.appid}" title="${esc(x.name)}">
      <div class="sh-spec-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
      <div class="sh-spec-t"><b>${esc(x.name)}</b>${ownTags(x)}</div>${extra}${priceBox(x)}</a>`;
export async function pStore(main, arg) {
  clearInterval(featTimer);
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page sh-store">${P.webNote("The Steam store")}</div>`; return; }
  arg = arg || "";
  if (arg.startsWith("search/")) return pList(main, "all", { term: arg.slice(7) });
  if (arg.startsWith("browse/")) {   // Older links: games by a developer, publisher or tag.
    const [, kind, ...v] = arg.split("/"), val = v.join("/");
    return pList(main, "all", kind === "dev" ? { dev: val } : kind === "pub" ? { pub: val } : { tags: [val] });
  }
  if (arg.startsWith("list/")) { const [, kind, ...rest] = arg.split("/"); return pList(main, kind, parseQ(rest.join("/"))); }
  if (arg === "charts") return pCharts(main);
  if (arg === "queue") return pQueue(main);
  const ach = achOnly(), seen = viewed();
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}
    <div class="sh-chips sh-store-opts"><button id="shAchOnly" class="${ach ? "on" : ""}" title="Store lists show only games with Steam achievements">${I.trophy}Only games with achievements</button></div>
    <section class="sh-feat" id="shFeat"><div class="sh-dim small">Loading the store…</div></section>
    <section class="sh-sec" id="shForYou" hidden><header><h2>Recommended for you</h2><a class="sh-link" href="#/store/queue">Discovery queue ${I.right}</a></header>
      <div class="sh-dim small sh-fy-why" id="shFyWhy"></div><div class="sh-specials" id="shFy" data-rows="2"></div></section>
    <section class="sh-sec"><header><h2>Special offers</h2><a class="sh-link" href="${listHref("specials")}">See more</a></header><div class="sh-specials" id="shSpec"><div class="sh-dim small">Loading…</div></div></section>
    ${S.settings.steamhunters !== false ? `<section class="sh-sec" id="shHuntSec"><header><h2>Popular with achievement hunters</h2>
      <div class="sh-tabs2">${[["most", "Most hunted"], ["easy", "Easiest 100%"], ["fast", "Fastest 100%"]].map(([k, l]) => `<button data-ht="${k}" class="${huntTab === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <a class="sh-link" href="https://steamhunters.com/">Data: Steam Hunters ${I.ext}</a></header>
      <div id="shHunt" class="sh-dim small">Ranking today's Steam charts by achievement hunters…</div></section>` : ""}
    <section class="sh-sec"><header><h2>Browse by category</h2></header><div class="sh-cats">${CATS.map(([k, l, tag]) => `<a class="sh-cat" href="${listHref(k, tag ? { tags: [tag] } : {})}">${esc(l)}</a>`).join("")}</div></section>
    <section class="sh-sec"><header><div class="sh-tabs2" id="shSTabs"></div><a class="sh-link" id="shTabMore" href="#">See more</a></header>
      <div id="shStoreList"><div class="sh-dim small">Loading…</div></div></section>
    <section class="sh-sec"><header><h2>Most played right now</h2><a class="sh-link" href="#/store/charts">See the top 100</a></header><div id="shChartTop" class="sh-dim small">Loading…</div></section>
    ${seen.length ? `<section class="sh-sec" id="shSeen"><header><h2>Recently viewed</h2><button class="sh-link" id="shSeenClear">Clear</button></header>
      <div class="sh-specials sm">${seen.map(x => `<a class="sh-spec" href="#/app/${x.appid}" title="${esc(x.name)}"><div class="sh-spec-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
        <div class="sh-spec-t"><b>${esc(x.name)}</b></div></a>`).join("")}</div></section>` : ""}
    <div class="sh-dim small sh-store-note">Buying and wishlisting opens in Steam. Popped never handles payments or passwords.</div></div>`;
  wireStoreSearch(main);
  $("#shAchOnly").onclick = () => { setAchOnly(!ach); pStore(main, ""); };
  if ($("#shSeenClear")) $("#shSeenClear").onclick = () => { clearViewed(); $("#shSeen").remove(); };
  const here = () => P.route.name === "store" && !P.route.arg && document.contains(main.querySelector(".sh-store"));
  // Everything loads at the same time; each part draws when it's ready.
  P.data.storeFront().then(f => {
    if (!here()) return;
    if (f.error && !f.featured) { $("#shFeat").innerHTML = `<div class="sh-empty">${esc(f.error)}</div>`; return; }
    drawFeat(f.featured || []);
  });
  const specials = P.api.store_list({ kind: "specials", ach }, 0).catch(e => ({ items: [], error: String(e) }));
  specials.then(r => {
    if (!here()) return;
    learnCurrency(r.items); drawTabs();
    $("#shSpec").innerHTML = r.items.slice(0, 12).map(x => tile(x)).join("") || `<div class="sh-dim small">${esc(r.error || "No special offers right now.")}</div>`;
    fullRows();
  });
  P.api.store_for_you(ach).then(r => {
    if (!here() || !r.items?.length) return;
    $("#shForYou").hidden = false;
    $("#shFyWhy").textContent = `Popular games in what you play most: ${r.tags.join(", ")}.`;
    $("#shFy").innerHTML = r.items.map(x => tile(x, x.why?.length ? `<div class="sh-spec-why">${esc(x.why.join(" · "))}</div>` : "")).join("");
    fullRows();
  }).catch(() => {});
  P.api.store_charts().then(r => {
    if (!here()) return;
    $("#shChartTop").className = "";
    $("#shChartTop").innerHTML = chartRows((r.played || []).slice(0, 10)) || `<div class="sh-dim small">${esc(r.error || "Steam Charts didn't answer.")}</div>`;
  }).catch(() => {});
  if ($("#shHuntSec")) P.data.storeHunt().then(h => {
    if (!here()) return;
    const draw = () => {
      $$("[data-ht]").forEach(b => b.classList.toggle("on", b.dataset.ht === huntTab));
      $("#shHunt").className = "";
      $("#shHunt").innerHTML = (h[huntTab] || []).slice(0, 10).map((x, i) => storeRow(x, `<span class="sh-hunt-n"><em>${i + 1}</em>
          ${P.nf.format(x.sh.hunters)} hunters · ${x.sh.perfect_rate ?? "–"}% perfect it · ${x.sh.median_h != null ? `~${P.fmtH(x.sh.median_h)} to 100%` : "no median yet"} · ${x.sh.ach_count} achievements</span>`)).join("")
        || `<div class="sh-dim small">${esc(h.error || "Nothing to show.")}</div>`;
    };
    $$("[data-ht]").forEach(b => b.onclick = () => { huntTab = b.dataset.ht; draw(); });
    draw();
  }).catch(() => { if (here()) $("#shHunt").textContent = "Steam Hunters didn't answer."; });
  let tabTok = 0;
  function drawTabs() {
    $("#shSTabs").innerHTML = TABS.map(([k, l]) => `<button data-st2="${k}" class="${storeTab === k ? "on" : ""}">${esc(l || kindName(k))}</button>`).join("");
    $$("[data-st2]").forEach(b => b.onclick = () => { storeTab = b.dataset.st2; drawTabs(); });
    $("#shTabMore").href = listHref(storeTab);
    const tok = ++tabTok, el = $("#shStoreList");
    el.style.minHeight = el.offsetHeight + "px";   // No jump while the next tab loads.
    P.api.store_list({ kind: storeTab, ach }, 0).catch(e => ({ items: [], error: String(e) })).then(r => {
      if (tok !== tabTok || !here()) return;
      el.innerHTML = r.items.slice(0, 10).map(x => storeRow(x)).join("") || `<div class="sh-dim small">${esc(r.error || "Nothing here.")}</div>`;
      el.style.minHeight = "";
    });
  }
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
  featTimer = setInterval(() => { if (P.route.name === "store" && !el.matches(":hover")) { if (!P.lowRes) go(featI + 1); } else if (P.route.name !== "store") clearInterval(featTimer); }, 8000);
}
export function storeSearchBar(q = "") {
  return `<div class="sh-ssearch"><label>${I.search}<input id="shSQ" placeholder="Search the Steam store" value="${esc(q)}" autocomplete="off" spellcheck="false"></label>
    <div class="sh-ssug" id="shSSug" hidden></div></div>`;
}
export function wireStoreSearch(main) {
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
  rememberViewed(a);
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
        <div class="sh-buy-b">${a.owned ? (a.installed ? `<a class="sh-play" ${playData(a)} href="steam://rungameid/${a.appid}">${I.play}Play</a>` : `<a class="sh-play install" href="steam://install/${a.appid}" title="Steam asks where to install it">${I.download}Install</a>`)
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
          <div class="sh-dim small">The rarest achievement is unlocked by ${a.rarest_pct ?? "–"}% of players. Difficulty leaves out the rarest 5% and counts only players who started the game. Half of the achievements are unlocked by at least ${a.median_pct ?? "–"}% of players.</div>
          ${a.ach_highlight.length ? `<div class="sh-ach-strip">${a.ach_highlight.map(h => `<i title="${esc(h.name)}" style="background-image:url('${esc(P.cached(h.icon))}')"></i>`).join("")}</div>` : ""}`
          : `<div class="sh-dim small">This game has no Steam achievements.</div>`}
        <div id="shAppSh"></div>
        <h4>Time to 100%</h4><div class="sh-dim small">${a.own_h != null ? `Your own time: <b>${P.fmtH(a.own_h)}</b>. ` : ""}<span id="shAppMed"></span><a class="sh-link" href="${esc(P.hltbUrl(a.name))}">HowLongToBeat ${I.ext}</a></div>
        <h4>Steam Deck</h4><div>${deckBadge(a) || `<span class="sh-dim small">${a.deck === "unsupported" ? "Unsupported" : "Not tested yet"}</span>`}</div>
      </section>
      ${S.settings.friends?.enabled !== false ? `<section class="sh-panel sh-appfr" id="shAppFr" hidden></section>` : ""}</div></div>
    <section class="sh-sec sh-similar" id="shSimSec" hidden></section></div></div>`;
  P.paintPlay();
  const showMedia = (i, auto = false) => {
    stopMedia();
    mediaI = i; const m = media[i];
    const box = $("#shMediaMain");
    if (!m) box.innerHTML = "";
    else if (m.kind === "movie" && auto && P.lowRes) {  // Low-resource mode: no autoplay, a click plays it.
      box.innerHTML = `<a class="sh-media-movie" role="button" tabindex="0"><img src="${esc(m.full)}" alt=""><i>${I.play}</i><span>${esc(m.name || "Trailer")}</span></a>`;
      box.firstChild.onclick = () => showMedia(i);
    } else if (m.kind === "movie" && m.dash && window.MediaSource) {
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
  drawAppSh(a, x.sh);
  // Editions and DLC.
  const ed = $("#shEdSec");
  const note = { paid: `<div class="sh-dlcnote paid">${I.trophy}<div><b>The 100% needs paid DLC.</b><span>${x.sh_base_completed != null ? `${P.nf.format(x.sh_base_completed)} hunters finished the base game, ${P.nf.format(x.sh_completed)} finished everything (Steam Hunters). ` : ""}Steam doesn't say which DLC adds which achievements.</span></div></div>`,
    free: `<div class="sh-dlcnote">${I.trophy}<div><b>Some achievements come from free updates or DLC.</b><span>You don't need to buy anything for the 100% (Steam Hunters).</span></div></div>` }[x.dlc_note] || "";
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
      <div class="sh-ach-t">${h.hidden && hideSp ? `<em class="sh-spoil-l">Hidden achievement · hover to reveal</em>` : ""}<b>${esc(h.name)}</b><span>${esc(h.desc || (h.hidden ? "Hidden achievement" : ""))}</span>
        ${h.unobtainable ? `<div class="sh-ach-f"><span class="sh-flag warn" title="Steam Hunters lists it as unobtainable">${I.danger}Can't be unlocked any more</span></div>` : ""}</div>
      <div class="sh-ach-p"><b>${h.pct == null ? "–" : h.pct + "%"}</b><span>${esc(P.rarity(h.pct))}</span>${rarBar(h.pct)}</div></div>`;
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
      <div class="sh-simgrid">${x.similar.map(g => storeRow(g, `<span class="sh-sim-h">${g.rarest_pct != null ? `${diffTag(g)}<em>rarest ${g.rarest_pct}%</em>` : `<em>No achievements</em>`}${g.sh?.median_h != null ? `<em>~${P.fmtH(g.sh.median_h)} to 100%</em>` : ""}</span>`)).join("")}</div>`;
  }
}
/* Store page: Steam Hunters numbers, drawn once the extras arrive. */
function drawAppSh(a, sh) {
  const box = $("#shAppSh"); if (!box || !sh) return;
  box.innerHTML = `${sh.unobtainable ? `<div class="sh-unob">${I.danger}<div><b>${P.plural(sh.unobtainable, "achievement")} can't be unlocked any more</b><span>So a real 100% isn't possible. They're marked in the list below.</span></div></div>` : ""}
    <h4>Steam Hunters</h4><div class="sh-hunt-big"><div><label>Hunters</label><b>${P.nf.format(sh.hunters)}</b></div>
      <div><label>Perfected</label><b>${sh.perfect_rate ?? "–"}%</b></div><div><label>Median 100%</label><b>${sh.median_h != null ? P.fmtH(sh.median_h) : "–"}</b></div></div>
    <a class="sh-link" href="https://steamhunters.com/apps/${a.appid}">Data: Steam Hunters ${I.ext}</a>`;
  if (sh.median_h != null) $("#shAppMed").textContent = `Median of the players who perfected it: ${P.fmtH(sh.median_h)} (Steam Hunters). `;
  const diff = $(".sh-hunt .sh-diff");
  if (diff && sh.unobtainable && !diff.nextElementSibling?.classList.contains("sh-danger")) diff.insertAdjacentHTML("afterend", dangerTag({ sh }));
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
