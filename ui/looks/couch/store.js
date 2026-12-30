/* Couch: the store. A big banner with rows of games under it, lists with tabs, and a game's store page.
   What's in them comes from Shelf's store pages. Buying and wishlisting still open in Steam. */
import { CATS, deckBadge, ownTags, pApp, priceBox, pStore, revSpan, shAsk, shKnown, shText, storeSearchBar, wireStoreSearch } from "../shelf/pages/store.js";
import { ACH_FLAGS, ACH_KEYS, COUNTS, DIFFS, FLAGS, HOURS, PRICES, SORTS, achOn, achOnly, kindName, learnCurrency, listHref, listTitle, parseQ, setAchOnly, shOff, storeLoader, viewed } from "../shelf/pages/storelists.js";
import { diffTag, I as SI } from "../shelf/shared.js";
import { bumpers } from "./home.js";
import { I, slide } from "./frame.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const TABS = [["", "Featured"], ["list/specials", "Special offers"], ["list/top", "Top sellers"], ["list/new", "New"], ["list/upcoming", "Coming soon"], ["categories", "Categories"], ["charts", "Most played"]];
const calm = () => P.lowRes ? "auto" : "smooth";
let filters = null;      // The open list, for Y.
let banner = null;       // The banner on screen, for left and right.

/* What you came for has loaded: a controller goes from the search field or the top bar to it. */
const land = el => { const at = document.querySelector(".pad-sel"); if (el && P.padOn() && !document.querySelector(".pc-overlay, .sh-menu, .pad-panel") && (!at || at.closest(".cx-snav, .cx-top, .cx-list > header"))) P.padSelect(el); };
/* A game in a row or a list: its picture, name, price and what's useful for hunting. */
export const cap = (x, line = "") => {
  if (!line) shAsk(x.appid);
  return `<a class="cx-cap" href="#/app/${x.appid}" title="${esc(x.name)}"><span class="p">${P.img(x, "header", { alt: "", fallback: "built" })}${ownTags(x)}</span>
    <b>${esc(x.name)}</b><span class="l">${line || `${x.diff ? diffTag(x) : ""}<span class="sh-rowsh" data-shrow="${x.appid}">${shText(shKnown.get(x.appid))}</span>`}${priceBox(x)}</span></a>`;
};

export async function cStore(main, arg) {
  arg = arg || ""; filters = banner = null;
  if (P.IS_WEB || arg === "queue") {
    await pStore(main, arg);
    return;
  }
  main.innerHTML = `<div class="cx-store"><header class="cx-snav"><nav class="cx-tabs pad-skip"><i class="lb"></i>${TABS.map(([id, l]) => `<button data-t="${id}">${l}</button>`).join("")}<i class="rb"></i></nav>${storeSearchBar(arg.startsWith("search/") ? arg.slice(7) : "")}</header>
    <div class="cx-sbody" id="cxS"></div></div>`;
  wireStoreSearch(main);
  const nav = $(".cx-tabs", main), box = $("#cxS", main);
  bumpers(nav);
  // Tabs change the address without a step in the history, so B leaves the store.
  const draw = path => {
    filters = banner = box._banner = box._filters = null;
    const at = path === "" || TABS.some(([id]) => id && path.split("/").slice(0, 2).join("/") === id) ? path.split("/").slice(0, 2).join("/") : null;
    $$("[data-t]", nav).forEach(b => b.classList.toggle("on", b.dataset.t === at));
    $("[data-t].on", nav)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const body = document.createElement("div"); box.replaceChildren(body);   // A tab that's still loading draws in its own, old one.
    if (path === "categories") return categories(body);
    if (path === "charts") return charts(body);
    if (path.startsWith("search/")) return list(body, "all", { term: path.slice(7) }, main);
    if (path.startsWith("browse/")) {
      const [, kind, ...v] = path.split("/"), val = v.join("/");
      return list(body, "all", kind === "dev" ? { dev: val } : kind === "pub" ? { pub: val } : { tags: [val] }, main);
    }
    if (path.startsWith("list/")) { const [, kind, ...rest] = path.split("/"); return list(body, kind, parseQ(rest.join("/")), main); }
    front(body, main);
  };
  $$("[data-t]", nav).forEach(b => b.onclick = () => {
    const i = x => TABS.findIndex(([id]) => id === x), on = $("[data-t].on", nav);
    slide(box, on ? i(b.dataset.t) - i(on.dataset.t) : 1);
    P.moveRoute("store" + (b.dataset.t && "/" + b.dataset.t)); main.scrollTop = 0;
    draw(b.dataset.t);
  });
  main._back = () => { banner = box._banner || null; filters = box._filters || null; banner?.play(); };
  draw(arg);
}

/* ---------- featured ---------- */
function front(box, main) {
  const ach = achOnly(), seen = viewed(), list = (kind, q = {}) => () => P.api.store_list({ kind, ach, ...q }, 0);
  const hunt = key => async () => { const h = await P.data.storeHunt(); return { items: h[key] || [], error: h.error }; };
  const hunted = x => `<span>${P.nf.format(x.sh.hunters)} hunters${x.sh.perfect_rate != null ? ` · ${x.sh.perfect_rate}% perfect it` : ""}${x.sh.median_h != null ? ` · ~${P.fmtH(x.sh.median_h)}` : ""}</span>`;
  const sh = S.settings.steamhunters !== false;
  // [title, what it loads, link to all of them, line under a game, name of the last tile]
  const rows = [
    ["Recommended for you", () => P.api.store_for_you(ach), "#/store/queue", x => x.why?.length ? `<span>${esc(x.why.join(" · "))}</span>` : "", "Discovery queue"],
    ["Special offers", list("specials"), listHref("specials")],
    ...(sh ? [["Easiest to 100%", hunt("easy"), "", hunted], ["Fastest to 100%", hunt("fast"), "", hunted], ["Popular with achievement hunters", hunt("most"), "", hunted]] : []),
    ["Top sellers", list("top"), listHref("top")], ["New & trending", list("new"), listHref("new")],
    ["Browse by category", null, "#/store/categories"],
    ["Popular upcoming", list("upcoming"), listHref("upcoming")], ["Free to play", list("free"), listHref("free")], [() => kindName("under5"), list("under5"), listHref("under5")], [() => kindName("under10"), list("under10"), listHref("under10")],
    ...(seen.length ? [["Recently viewed", async () => ({ items: seen }), "", () => " "]] : []),
  ];
  box.innerHTML = `<section class="cx-banner" id="cxBanner"><p class="cx-dimt">Loading the store…</p></section>
    ${rows.map(([t], i) => `<section class="cx-shelf" data-r="${i}"><h2>${esc(typeof t === "function" ? t() : t)}</h2><div class="cx-line wait"><button class="cx-cap" data-ph="${i}" aria-label="Loading"><span class="p"></span></button></div></section>`).join("")}
    <div class="cx-snote"><label class="cx-opt"><input type="checkbox" id="cxAch" ${ach ? "checked" : ""}>Only games with achievements</label>
      <span>Buying and wishlisting opens in Steam. Popped never handles payments or passwords.${sh ? ` Hunting numbers: <a class="sh-link" href="https://steamhunters.com/">Steam Hunters</a>.` : ""}</span></div>`;
  $("#cxAch", box).onchange = e => { setAchOnly(e.target.checked); const y = main.scrollTop; front(box, main); main.scrollTop = y; };
  P.data.storeFront().then(f => { if (box.isConnected) drawBanner($("#cxBanner", box), f.featured || [], f.error, box); }).catch(e => { if (box.isConnected) drawBanner($("#cxBanner", box), [], String(e), box); });
  // A row loads when you're close to it.
  const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { near.unobserve(e.target); fill(e.target); } }), { root: main, rootMargin: "1200px 0px" });
  $$(".cx-shelf", box).forEach(s => near.observe(s));
  async function fill(sec) {
    const [title, get, href, line, last] = rows[+sec.dataset.r], el = $(".cx-line", sec);
    let html = "";
    const on = () => sec.querySelector(".pad-sel"), stay = to => P.padSelect((to || sec).querySelector(".cx-line :is(a, button)"));   // You were on it while it loaded.
    if (!get) html = CATS.map(catTile).join("");
    else {
      const r = await get().catch(e => ({ items: [], error: String(e) }));
      if (!sec.isConnected) return;
      const items = (r.items || []).slice(0, 15);
      if (!items.length) {
        const was = on();
        if (title === "Recommended for you" || !r.error) { if (was) stay(sec.nextElementSibling); }
        if (title === "Recommended for you") return sec.remove();   // Nothing played yet.
        el.classList.remove("wait");
        el.innerHTML = `<p class="cx-dimt">${esc(r.error || "Nothing here right now.")}</p>${r.error ? `<button class="sh-btn">Try again</button>` : ""}`;
        const again = $("button", el); if (again) again.onclick = () => { again.onclick = null; again.textContent = "Loading…"; fill(sec); };
        if (was && again) stay();
        return;
      }
      learnCurrency(items);
      if (typeof title === "function") $("h2", sec).textContent = title();
      if (title === "Recommended for you" && r.tags?.length) $("h2", sec).insertAdjacentHTML("beforeend", ` <em>Because you play ${esc(r.tags.slice(0, 3).join(", "))}</em>`);
      html = items.map(x => cap(x, line?.(x))).join("");
    }
    if (href) html += `<a class="cx-cap all" href="${href}"><span class="p">${last ? I.library : SI.right}<b>${last || "See all"}</b></span></a>`;
    const was = on();
    el.classList.remove("wait"); el.innerHTML = html;
    if (was) stay();
    if (!get) catArt(el);
    arrows(sec, el);
  }
}
/* Left and right buttons for the mouse. */
function arrows(sec, el) {
  sec.insertAdjacentHTML("beforeend", `<button class="cx-arr l pad-skip" aria-label="Scroll left">‹</button><button class="cx-arr r pad-skip" aria-label="Scroll right">›</button>`);
  const [l, r] = $$(".cx-arr", sec), by = d => el.scrollBy({ left: d * el.clientWidth * .8, behavior: calm() });
  const see = () => { l.hidden = el.scrollLeft < 8; r.hidden = el.scrollLeft + el.clientWidth > el.scrollWidth - 8; };
  l.onclick = () => by(-1); r.onclick = () => by(1);
  el.addEventListener("scroll", see, { passive: true }); see();
}

/* The banner: one game at a time, its art over the whole width. */
function drawBanner(el, list, error, box) {
  list = list.filter(x => !(x.tags || []).some(t => ["Hentai", "NSFW"].includes(t)));   // Not that big on a TV.
  if (!list.length) { el.classList.add("empty"); el.innerHTML = `<p class="cx-dimt">${esc(error || "Steam has nothing featured right now.")}</p>`; return; }
  el.innerHTML = `<a class="cx-ban"></a><button class="cx-arr l pad-skip" aria-label="Previous">‹</button><button class="cx-arr r pad-skip" aria-label="Next">›</button><div class="cx-dots pad-skip">${list.map((_, i) => `<button data-fi="${i}" aria-label="Featured ${i + 1} of ${list.length}"></button>`).join("")}</div>`;
  const a = $("a", el); let at = 0, timer = 0;
  const show = async i => {
    const mine = at = (i + list.length) % list.length, x = list[mine];
    a.href = `#/app/${x.appid}`; a.dataset.appid = x.appid; a.title = x.name;
    $$("[data-fi]", el).forEach(b => b.classList.toggle("on", +b.dataset.fi === mine));
    clearTimeout(timer); timer = setTimeout(next, 9000);
    // The art and the text change together, once the art is there.
    const art = document.createElement("div"); art.className = "art"; art.innerHTML = P.img(x, "hero", { fallback: "header", alt: "" }).replace('loading="lazy"', "");
    const end = Date.now() + 2500;
    while (Date.now() < end && !(art.querySelector("img")?.naturalWidth)) { await new Promise(r => setTimeout(r, 40)); if (at !== mine) return; }
    const old = $$(".art, .t", a);
    a.append(art);
    a.insertAdjacentHTML("beforeend", `<div class="t"><div class="cx-logo">${P.img(x, "logo", { fallback: "text", alt: x.name })}</div>${x.short ? `<p>${esc(x.short)}</p>` : ""}
      <div class="g">${(x.tags || []).slice(0, 4).map(t => `<span>${esc(t)}</span>`).join("")}</div>
      <div class="m">${priceBox(x, "lg")}${revSpan(x.reviews)}${deckBadge(x)}${ownTags(x)}</div></div>`);
    old.forEach(o => o.classList.contains("t") ? o.remove() : setTimeout(() => o.remove(), 450));
  };
  // It moves on by itself, but not while you're on it.
  const next = () => {
    if (!el.isConnected) return;   // Goes on when you come back (play).
    if (P.lowRes || el.matches(":hover") || el.contains(document.querySelector(".pad-sel"))) { timer = setTimeout(next, 9000); return; }
    show(at + 1);
  };
  const [l, r] = $$(".cx-arr", el); l.onclick = () => show(at - 1); r.onclick = () => show(at + 1);
  $$("[data-fi]", el).forEach(b => b.onclick = () => show(+b.dataset.fi));
  box.parentElement._banner = banner = { el: a, go: d => show(at + d), play: () => { clearTimeout(timer); timer = setTimeout(next, 9000); } };
  show(0); land(a);
}
/* Left and right on the banner change the game (pad.js). */
export function storeGo(dir, el) {
  if (!banner || el !== banner.el || !["left", "right"].includes(dir)) return null;
  banner.go(dir === "right" ? 1 : -1);
  return el;
}

/* ---------- categories and charts ---------- */
const catTile = ([k, l, tag]) => `<a class="cx-cat" href="${listHref(k, tag ? { tags: [tag] } : {})}" data-cat="${esc(tag || l)}"><b>${esc(l)}</b></a>`;
/* Every category gets art from a game of yours in it. */
async function catArt(box) {
  const L = await P.data.lib().catch(() => null), used = new Set();
  if (!L) return;
  $$("[data-cat]", box).forEach(el => {
    const name = el.dataset.cat, has = g => name === "Steam Deck verified" ? g.deck === "verified" : (g.genres || []).includes(name);
    const g = [...L.games].sort((a, b) => b.playtime_h - a.playtime_h).find(g => !g.hidden && !used.has(g.appid) && has(g));
    if (g) { used.add(g.appid); el.insertAdjacentHTML("afterbegin", P.img({ appid: g.appid, name: g.name }, "hero", { alt: "" })); }
  });
}
function categories(box) {
  box.innerHTML = `<div class="cx-list"><h1>Browse by category</h1><div class="cx-cats">${CATS.map(catTile).join("")}</div></div>`;
  catArt(box); land($(".cx-cat", box));
}
async function charts(box) {
  box.innerHTML = `<div class="cx-list"><h1>Most played right now <em>Steam's top 100, with today's peak</em></h1><p class="cx-dimt">Loading…</p></div>`;
  const r = await P.api.store_charts().catch(e => ({ error: String(e) }));
  if (!box.isConnected) return;
  $(".cx-dimt", box).outerHTML = r.played?.length ? `<div class="cx-bigs">${r.played.map(x => {
    const by = x.last_week ? x.last_week - x.rank : 0;
    return bigRow(x, `<span class="cx-peak"><b>${P.nf.format(x.peak)}</b><small>${!x.last_week ? "New this week" : by > 0 ? `▲ ${by} since last week` : by < 0 ? `▼ ${-by} since last week` : "players at once"}</small></span>`, x.rank);
  }).join("")}</div>` : `<p class="cx-dimt">${esc(r.error || "Steam Charts didn't answer. Try again later.")}</p>`;
  land($(".cx-big", box));
}
/* A big row: picture, name, reviews and tags, then whatever goes at the right. */
export const bigRow = (x, right, n = "") => `<a class="cx-big" href="#/app/${x.appid}" title="${esc(x.name)}">${n ? `<i>${n}</i>` : ""}
  <span class="p">${P.img(x, "header", { alt: "", fallback: "built" })}</span>
  <span class="t"><b>${esc(x.name)}${ownTags({ owned: x.owned })}</b>${revSpan(x.reviews) || `<span class="sh-rel-rev">No reviews yet</span>`}<small>${((x.tags?.length ? x.tags : x.genres) || []).slice(0, 4).map(esc).join(" · ")}</small></span>
  ${right}</a>`;

/* ---------- a list, with one panel for sorting and filters ---------- */
function list(box, kind, q, main) {
  if (kindName(kind) === kindName("all")) kind = "all";
  if (q.ach == null) q.ach = achOnly();
  box.innerHTML = `<div class="cx-list"><header><h1><span></span> <em></em></h1><div class="cx-ftags"></div><button class="cx-filt" title="Sorting and filters"></button></header><div class="cx-caps"></div><div class="cx-more"></div></div>`;
  const title = $("h1 span", box), tags = $(".cx-ftags", box), open = $(".cx-filt", box);
  const head = () => {
    title.innerHTML = listTitle(kind, q);
    const n = names(kind, q);
    open.innerHTML = `${P.padOn() ? P.padGlyph("y") : ""}${esc(SORTS.find(s => s[0] === (q.sort || ""))[1])}${n.length ? ` · ${P.plural(n.length, "filter")}` : ""}`;
    tags.innerHTML = n.map(x => `<span>${esc(x)}</span>`).join("");
  };
  const { start } = storeLoader({ kind, q, res: $(".cx-caps", box), more: $(".cx-more", box), row: x => cap(x), root: main, first: () => { head(); land($(".cx-cap", box)); }, count: t => { $("h1 em", box).textContent = t.replace(/[()]/g, ""); } });
  head();
  const apply = () => {
    if (achOn(q)) q.ach = true;
    P.moveRoute(listHref(kind, q).slice(2));
    main.scrollTop = 0; head(); start(true);
  };
  box.parentElement._filters = filters = { kind, q, apply };
  open.onclick = storeFilter;
  start(false);
}
const val = ([, l]) => typeof l === "function" ? l() : l;
const DECKS = [["", "Any Steam Deck"], ["verified", "Deck verified"], ["playable", "Deck verified or playable"]];
const picks = kind => [["price", "Price", PRICES, ["free", "under5", "under10"].includes(kind)], ["deck", "Steam Deck", DECKS, kind === "deck"], ["diff", "Difficulty", DIFFS], ["hours", "Time to 100%", HOURS, shOff()], ["count", "Number of achievements", COUNTS]]
  .filter(p => !p[3] && !(["upcoming", "demos"].includes(kind) && ACH_KEYS.includes(p[0])));
const switches = kind => [...FLAGS.filter(f => !(f[0] === "sale" && kind === "specials")), ...(["upcoming", "demos"].includes(kind) ? [] : ACH_FLAGS.filter(f => !(f[3] && shOff())))];
/* The filters that are on, in words. */
const names = (kind, q) => [...(q.term || q.dev || q.pub || kind !== "all" ? q.tags || [] : (q.tags || []).slice(1)), ...picks(kind).filter(p => q[p[0]]).map(p => val(p[2].find(o => o[0] === q[p[0]]) || ["", q[p[0]]])), ...switches(kind).filter(f => q[f[0]]).map(f => f[1])];
let allTags = null;
/* Y in a list. */
export function storeFilter() {
  if (!filters) return;
  const { kind, q, apply } = filters;
  const ov = P.overlay(`<h2>Filter and sort</h2><div class="cx-fcols"><section><h3>Sort by</h3>${SORTS.map(([v, l]) => `<label class="cx-opt"><input type="radio" name="cxSo" value="${v}" ${(q.sort || "") === v ? "checked" : ""}>${l}</label>`).join("")}</section>
    <section><h3>Filters</h3><div class="cx-sw2">${switches(kind).map(([k, l, hint]) => `<label class="cx-opt" title="${esc(hint || "")}"><input type="checkbox" data-sw="${k}" ${q[k] ? "checked" : ""}>${l}</label>`).join("")}</div>
      ${picks(kind).map(([k, l, opts]) => `<label class="cx-pick2"><span>${l}</span><select class="sh-select" data-p="${k}">${opts.map(o => `<option value="${o[0]}" ${(q[k] || "") === o[0] ? "selected" : ""}>${esc(val(o))}</option>`).join("")}</select></label>`).join("")}
      <label class="cx-pick2"><span>Add a tag</span><select class="sh-select" data-tag><option value="">Loading…</option></select></label><div class="cx-tagl"></div></section></div>
    <div class="cx-fend"><button class="sh-btn ghost" data-clear>Clear filters</button><button class="sh-btn primary" data-x>Done</button></div>`, "cx-filter");
  $$("[name=cxSo]", ov).forEach(r => r.onchange = () => { q.sort = r.value; apply(); });
  $$("[data-sw]", ov).forEach(b => b.onchange = () => {
    const k = b.dataset.sw; q[k] = b.checked;
    if (k === "ach") { setAchOnly(q.ach); if (!q.ach) { ACH_KEYS.forEach(x => delete q[x]); $$("[data-sw], [data-p]", ov).forEach(e => { const x = e.dataset.sw || e.dataset.p; if (ACH_KEYS.includes(x)) e.type === "checkbox" ? e.checked = false : e.value = ""; }); } }
    apply(); $("[data-sw=ach]", ov).checked = !!q.ach;
  });
  $$("[data-p]", ov).forEach(s => s.onchange = () => { q[s.dataset.p] = s.value; apply(); $("[data-sw=ach]", ov).checked = !!q.ach; });
  const tagSel = $("[data-tag]", ov), tagBox = $(".cx-tagl", ov);
  const drawTags = () => {
    tagBox.innerHTML = (q.tags || []).map((t, i) => `<button class="sh-btn ghost small" data-rt="${i}" title="Remove">${esc(t)} ×</button>`).join("");
    $$("[data-rt]", tagBox).forEach(b => b.onclick = () => { q.tags.splice(+b.dataset.rt, 1); drawTags(); apply(); });
    if (allTags) tagSel.innerHTML = `<option value="">${(q.tags || []).length < 5 ? "Choose…" : "Five at most"}</option>${(q.tags || []).length < 5 ? allTags.filter(t => !(q.tags || []).includes(t)).map(t => `<option>${esc(t)}</option>`).join("") : ""}`;
  };
  tagSel.onchange = () => { if (tagSel.value) { q.tags = [...(q.tags || []), tagSel.value]; drawTags(); apply(); } };
  drawTags();
  if (!allTags) P.api.store_tags().catch(() => []).then(all => {   // The common ones first.
    const top = CATS.filter(c => c[2]).map(c => c[2]); allTags = [...top, ...all.filter(t => !top.includes(t))]; if (ov.isConnected) drawTags();
  });
  $("[data-clear]", ov).onclick = () => { const keep = kind === "all" && !q.term && !q.dev && !q.pub ? (q.tags || []).slice(0, 1) : [];
    for (const k of Object.keys(q)) if (!["term", "dev", "pub", "sort", "ach"].includes(k)) delete q[k]; if (keep.length) q.tags = keep; apply(); storeFilter(); };
  $("[data-x]", ov).onclick = () => P.closeOverlay();
}
export const storeHasFilter = () => P.route.name === "store" && !!filters;
P.on("padkind", () => { if (storeHasFilter()) { const b = $("main .cx-filt"); if (b) { b.querySelector(".pad-g")?.remove(); b.insertAdjacentHTML("afterbegin", P.padGlyph("y")); } } });

/* ---------- a game's store page ---------- */
/* Shelf builds the page. Here its parts go into Couch's layout: pictures and the price on top, the rest in tabs. */
export async function cApp(main, arg) {
  await pApp(main, arg);
  const app = $(".sh-app", main); if (!app) return;   // You left, or there's no such game.
  let appTab = "about";
  const a = await P.data.storeApp(+arg), get = s => $(s, app), wrap = document.createElement("div");
  if (!app.isConnected) return;
  const side = get(".sh-app-side"), buy = get(".sh-buy"), about = $("#shAbout", app), [dl, tags] = [$(".sh-app-dl", side), $(".sh-feat-tags", side)];
  about?.classList.remove("collapsed");
  wrap.className = "cx-app";
  wrap.innerHTML = `${a.background ? `<div class="cx-appbg" style="background-image:url('${esc(P.cached(a.background))}')"></div>` : ""}
    <div class="cx-apptop"><div class="m"></div><div class="s"><div class="cx-logo">${P.img({ appid: a.appid, name: a.name }, "logo", { fallback: "text", alt: a.name })}</div></div></div>
    <nav class="cx-tabs pad-skip"><i class="lb"></i><i class="rb"></i></nav><div class="cx-panes"></div>`;
  $(".m", wrap).append(get(".sh-media"));
  $(".s", wrap).append(...[$("p", side), $(".sh-revs", side), buy].filter(Boolean));
  const pane = (id, label, main, more = []) => {
    const has = [...main, ...more].filter(Boolean); if (!has.length) return null;
    const el = document.createElement("div"); el.className = "cx-pane" + (more.filter(Boolean).length ? " two" : ""); el.dataset.p = id; el.dataset.l = label;
    const col = xs => { const d = document.createElement("div"); d.append(...xs.filter(Boolean)); return d; };
    el.append(col(main)); if (more.filter(Boolean).length) el.append(col(more));
    return el;
  };
  const facts = document.createElement("section"); facts.className = "sh-panel"; facts.innerHTML = `<header><h3>Details</h3></header>`; facts.append(...[dl, tags].filter(Boolean));
  const secOf = el => el?.closest(".sh-sec"), req = secOf(get(".sh-reqs"));
  const panes = [pane("about", "About", [secOf(about) || Object.assign(document.createElement("p"), { className: "cx-dimt", textContent: "The developer didn't write a longer description." }), req], [facts, get("#shAppFr")]),
    pane("ach", "Achievements", [get("#shAchSec")], [get(".sh-hunt")]) , pane("rev", "Reviews", [get("#shRevSec")]), pane("dlc", "Editions and DLC", [get("#shEdSec")]), pane("sim", "More like this", [get("#shSimSec")])].filter(Boolean);
  const nav = $(".cx-tabs", wrap), box = $(".cx-panes", wrap);
  box.append(...panes);
  main.replaceChildren(wrap);
  bumpers(nav);
  const video = () => $("video", wrap);
  const draw = () => {
    // Editions and similar games get their tab once Steam says there are any.
    const live = panes.filter(p => !(["dlc", "sim"].includes(p.dataset.p) && p.querySelector(".sh-sec").hidden));
    if (!live.some(p => p.dataset.p === appTab)) appTab = "about";
    $$("[data-t]", nav).forEach(b => b.remove());
    $(".rb", nav).insertAdjacentHTML("beforebegin", live.map(p => `<button data-t="${p.dataset.p}" class="${p.dataset.p === appTab ? "on" : ""}">${p.dataset.l}</button>`).join(""));
    panes.forEach(p => p.hidden = p.dataset.p !== appTab);
    $$("[data-t]", nav).forEach(b => b.onclick = () => open(b.dataset.t));
  };
  const open = id => {
    const ids = $$("[data-t]", nav).map(b => b.dataset.t);
    slide(box, ids.indexOf(id) - ids.indexOf(appTab)); appTab = id; draw();
    const top = nav.offsetTop; if (main.scrollTop > top) main.scrollTop = top;
  };
  const late = new MutationObserver(draw); $$("#shEdSec, #shSimSec", box).forEach(s => late.observe(s, { attributes: true, attributeFilter: ["hidden"] }));
  const jump = $("#shRevJump", wrap); if (jump) jump.onclick = () => { open("rev"); nav.scrollIntoView({ block: "start", behavior: calm() }); };
  // A trailer stops when you scroll it away.
  new IntersectionObserver(([e]) => { const v = video(); if (v) e.isIntersecting ? v._cx && v.play().catch(() => {}) : (v._cx = !v.paused, v.pause()); }).observe($(".m", wrap));
  draw();
}
