/* Shelf: store lists (with filters), Steam Charts and the discovery queue. */
import { I } from "../shared.js";
import { storeRow, priceBox, ownTags, revSpan, deckBadge, tagLinks, storeSearchBar, wireStoreSearch, STEAM_STORE } from "./store.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

/* Only games with achievements: on by default, shared by the store front and its lists. */
export const achOnly = () => localStorage.getItem("shelf.storeAch") !== "0";
export const setAchOnly = on => localStorage.setItem("shelf.storeAch", on ? "1" : "0");

/* The currency's sign, worked out from a price Steam gave ("17,99€" or "$17.99"). */
let cur = { sign: "", before: false };
export function learnCurrency(items) {
  const p = (items || []).map(x => x.price || "").find(t => /\d/.test(t) && /[^\d.,\s-]/.test(t));
  if (p) cur = { sign: p.replace(/[\d.,\s-]/g, ""), before: !/^\d/.test(p.trim()) };
}
export const money = n => !cur.sign ? String(n) : cur.before ? `${cur.sign}${n}` : `${n} ${cur.sign}`;

const KINDS = {
  all: "All games", specials: "Special offers", top: "Top sellers", new: "New & trending", upcoming: "Popular upcoming",
  free: "Free to play", under5: () => `Under ${money(5)}`, under10: () => `Under ${money(10)}`,
  earlyaccess: "Early Access", demos: "Demos", deck: "Steam Deck verified",
};
export const kindName = k => { const v = KINDS[k] || KINDS.all; return typeof v === "function" ? v() : v; };
const SORTS = [["", "Relevance"], ["released", "Release date"], ["name", "Name"], ["price", "Lowest price"], ["price_high", "Highest price"], ["reviews", "Best reviews"]];
const PRICES = [["", "Any price"], ["free", "Free"], ["5", () => `Under ${money(5)}`], ["10", () => `Under ${money(10)}`], ["20", () => `Under ${money(20)}`]];
const FLAGS = [["sale", "On sale"], ["ach", "Has achievements"], ["hide_owned", "Hide games you own"], ["hide_wished", "Hide wishlisted"]];

/* Filters live in the address, so Back and links keep them. */
export function parseQ(s) {
  const u = new URLSearchParams(s || ""), q = {};
  for (const k of ["term", "sort", "price", "deck", "dev", "pub"]) if (u.get(k)) q[k] = u.get(k);
  for (const [k] of FLAGS) if (u.has(k)) q[k] = u.get(k) === "1";
  const tags = u.getAll("tag").filter(Boolean); if (tags.length) q.tags = tags;
  return q;
}
function toQs(q) {
  const u = new URLSearchParams();
  for (const k of ["term", "sort", "price", "deck", "dev", "pub"]) if (q[k]) u.set(k, q[k]);
  for (const [k] of FLAGS) if (q[k] != null) u.set(k, q[k] ? "1" : "0");
  (q.tags || []).forEach(t => u.append("tag", t));
  return u.toString();
}
export function listHref(kind, q = {}) {
  const qs = toQs({ ach: achOnly(), ...q });
  return `#/store/list/${kind}${qs ? "/" + encodeURIComponent(qs) : ""}`;
}

function listTitle(kind, q) {
  if (q.term) return `Results for “${esc(q.term)}”`;
  if (q.dev) return `Games by ${esc(q.dev)}`;
  if (q.pub) return `Published by ${esc(q.pub)}`;
  if (kind === "all" && q.tags?.length) return `Tagged ${esc(q.tags.join(" + "))}`;
  return esc(kindName(kind));
}

let listTok = 0, tagList = null;
export async function pList(main, kind, q) {
  if (!KINDS[kind]) kind = "all";
  if (q.ach == null) q.ach = achOnly();
  const fixedPrice = ["free", "under5", "under10"].includes(kind);
  const opts = (list, val) => list.map(([v, l]) => `<option value="${v}" ${String(val || "") === v ? "selected" : ""}>${typeof l === "function" ? l() : l}</option>`).join("");
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar(q.term || "")}
    <section class="sh-sec sh-slist"><header><h2><span id="shLTitle">${listTitle(kind, q)}</span> <span class="sh-count" id="shLCnt"></span></h2><a class="sh-link" href="#/store">Back to the store</a></header>
      <div class="sh-sfilt">
        <label>Sort by <select class="sh-select small" id="shLSort">${opts(SORTS, q.sort)}</select></label>
        ${fixedPrice ? "" : `<select class="sh-select small" id="shLPrice" aria-label="Price">${opts(PRICES, q.price)}</select>`}
        ${kind === "deck" ? "" : `<select class="sh-select small" id="shLDeck" aria-label="Steam Deck">${opts([["", "Any Steam Deck"], ["verified", "Deck verified"], ["playable", "Deck verified or playable"]], q.deck)}</select>`}
        <div class="sh-chips">${FLAGS.filter(([k]) => !(k === "sale" && kind === "specials")).map(([k, l]) => `<button data-lf="${k}" class="${q[k] ? "on" : ""}">${k === "ach" ? I.trophy : ""}${l}</button>`).join("")}</div>
        <div class="sh-stags" id="shLTags"></div>
      </div>
      <div id="shLRes"></div><div id="shLMore" class="sh-dim small sh-lmore"></div>
    </section></div>`;
  wireStoreSearch(main);
  const tok = ++listTok;
  const apply = () => {   // New filters: new address (no extra Back step) and a fresh list.
    history.replaceState(null, "", listHref(kind, q));
    start(true);
  };
  $("#shLSort").onchange = e => { q.sort = e.target.value; apply(); };
  if ($("#shLPrice")) $("#shLPrice").onchange = e => { q.price = e.target.value; apply(); };
  if ($("#shLDeck")) $("#shLDeck").onchange = e => { q.deck = e.target.value; apply(); };
  $$("[data-lf]").forEach(b => b.onclick = () => {
    const k = b.dataset.lf; q[k] = !q[k]; b.classList.toggle("on", q[k]);
    if (k === "ach") setAchOnly(q.ach);
    apply();
  });
  const drawTags = () => {
    $("#shLTags").innerHTML = (q.tags || []).map((t, i) => `<button class="sh-stag" data-rt="${i}" title="Remove">${esc(t)} ${I.x}</button>`).join("")
      + ((q.tags || []).length < 5 ? `<input class="sh-input small" id="shLTagIn" list="shLTagList" placeholder="Add a tag" spellcheck="false"><datalist id="shLTagList"></datalist>` : "");
    $$("[data-rt]").forEach(b => b.onclick = () => { q.tags.splice(+b.dataset.rt, 1); drawTags(); apply(); });
    const inp = $("#shLTagIn"); if (!inp) return;
    inp.onfocus = async () => {
      tagList = tagList || await P.api.store_tags().catch(() => []);
      if ($("#shLTagList")) $("#shLTagList").innerHTML = tagList.map(t => `<option value="${esc(t)}">`).join("");
    };
    const add = () => {
      const v = inp.value.trim(), hit = (tagList || []).find(t => t.toLowerCase() === v.toLowerCase());
      if (!hit || (q.tags || []).includes(hit)) return;
      q.tags = [...(q.tags || []), hit]; drawTags(); apply();
    };
    inp.onchange = add; inp.onkeydown = e => { if (e.key === "Enter") add(); };
  };
  drawTags();

  let next = 0, busy = false, shown = 0, listGen = 0;
  const res = $("#shLRes"), more = $("#shLMore");
  const obs = new IntersectionObserver(es => { if (!document.contains(more)) obs.disconnect(); else if (es.some(e => e.isIntersecting)) load(); }, { rootMargin: "700px" });
  async function load() {
    if (busy || next == null || tok !== listTok) return;
    busy = true; more.textContent = "Loading…";
    const my = listGen, r = await P.api.store_list({ ...q, kind }, next).catch(e => ({ items: [], error: String(e), next: null }));
    busy = false;
    if (my !== listGen || tok !== listTok || !document.contains(res)) return;   // Filters changed, or you left.
    res.insertAdjacentHTML("beforeend", r.items.map(x => storeRow(x)).join(""));
    if (!shown && r.items.length) { learnCurrency(r.items); $("#shLTitle").innerHTML = listTitle(kind, q); }   // "Under 5 €" once a price shows the currency.
    shown += r.items.length; next = r.next;
    $("#shLCnt").textContent = r.total ? `(${P.nf.format(r.total)})` : "";
    more.textContent = r.error ? r.error : next == null ? (shown ? "That's everything." : "") : "";
    if (!shown && next == null) res.innerHTML = `<div class="sh-empty">${esc(r.error || "No games match these filters.")}</div>`;
    else if (next != null && more.getBoundingClientRect().top < innerHeight + 700) load();   // Still room on screen.
  }
  function start(reset) {
    if (reset) { listGen++; next = 0; shown = 0; busy = false; res.innerHTML = ""; $("#shLCnt").textContent = ""; }
    load();
  }
  obs.observe(more);
  start(false);
}

/* Steam Charts: the games most played right now. */
export async function pCharts(main) {
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}
    <section class="sh-sec"><header><h2>Most played right now</h2><a class="sh-link" href="#/store">Back to the store</a></header>
      <div class="sh-dim small sh-chart-note">Steam's top 100 most played games right now, with how many people played at once at today's peak.</div>
      <div id="shChart" class="sh-dim small">Loading…</div></section></div>`;
  wireStoreSearch(main);
  const r = await P.api.store_charts().catch(e => ({ error: String(e) }));
  if (P.route.name !== "store" || !$("#shChart")) return;
  $("#shChart").className = "";
  $("#shChart").innerHTML = chartRows(r.played || []) || `<div class="sh-empty">${esc(r.error || "Steam Charts didn't answer. Try again later.")}</div>`;
}
export function chartRows(list) {
  return list.map(x => {
    const move = !x.last_week ? `<em class="up">New</em>` : x.last_week > x.rank ? `<em class="up">▲ ${x.last_week - x.rank}</em>` : x.last_week < x.rank ? `<em class="down">▼ ${x.rank - x.last_week}</em>` : "";
    return `<div class="sh-chart-row"><span class="sh-chart-n">${x.rank}</span>${storeRow(x, `<span class="sh-rel-rev"><span class="sh-chart-peak">${P.nf.format(x.peak)}</span> at today's peak ${move}</span>`, true)}</div>`;
  }).join("");
}

/* Discovery queue: 12 suggestions from your library's top tags, one at a time. */
export async function pQueue(main) {
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}
    <section class="sh-sec"><header><h2>Your discovery queue <span class="sh-count" id="shDqN"></span></h2><a class="sh-link" href="#/store">Back to the store</a></header>
      <div id="shDq" class="sh-dim small">Picking games for you…</div>
      <div class="sh-dim small sh-q-note" id="shDqNote"></div></section></div>`;
  wireStoreSearch(main);
  const r = await P.api.store_queue(achOnly()).catch(e => ({ items: [], error: String(e) }));
  if (P.route.name !== "store" || !$("#shDq")) return;
  $("#shDqNote").textContent = r.tags?.length ? `Picked from what you play most: ${r.tags.join(", ")}. "Not interested" and the games you've seen are only remembered on this PC.` : "";
  let i = 0;
  const draw = () => {
    const el = $("#shDq"); if (!el) return;
    el.className = "";
    const x = r.items[i];
    if (!x) {
      $("#shDqN").textContent = "";
      el.innerHTML = `<div class="sh-q-end"><b>${r.items.length ? "That's the end of your queue!" : esc(r.error || "There's nothing to suggest yet. Play a few games first, then come back.")}</b>
        ${r.items.length ? `<div><button class="sh-btn" id="shDqAgain">Start another queue</button> <a class="sh-btn ghost" href="#/store">Back to the store</a></div>` : ""}</div>`;
      if ($("#shDqAgain")) $("#shDqAgain").onclick = () => pQueue(main);
      return;
    }
    $("#shDqN").textContent = `(${i + 1} of ${r.items.length})`;
    P.api.store_queue_seen(x.appid).catch(() => {});
    el.innerHTML = `<div class="sh-q">
      <a class="sh-q-img" href="#/app/${x.appid}">${P.img({ ...x, assets: { header: x.assets?.capsule || x.assets?.header } }, "header", { alt: x.name, fallback: "built" })}</a>
      <div class="sh-q-t"><a href="#/app/${x.appid}"><h3>${esc(x.name)}</h3></a>${ownTags(x)}
        ${x.short ? `<p>${esc(x.short)}</p>` : ""}
        <div class="sh-feat-tags">${tagLinks(x.tags, 5)}</div>
        <div class="sh-feat-m">${revSpan(x.reviews)}${deckBadge(x)}${x.has_ach ? `<span class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</span>` : ""}</div>
        ${x.why?.length ? `<div class="sh-q-why">Because you play ${esc(x.why.join(" and "))} games</div>` : ""}
        ${priceBox(x, "lg")}</div></div>
      <div class="sh-q-acts">
        <a class="sh-btn ghost" href="#/app/${x.appid}">Store page</a>
        ${x.wished ? `<span class="sh-wish-b">On wishlist</span>` : `<a class="sh-btn ghost" href="${STEAM_STORE(x.appid)}">Add to wishlist in Steam</a>`}
        <button class="sh-btn ghost" id="shDqNo">Not interested</button>
        <button class="sh-btn" id="shDqNext">${i + 1 < r.items.length ? "Next" : "Finish"} ${I.right}</button></div>`;
    $("#shDqNext").onclick = () => { i++; draw(); };
    $("#shDqNo").onclick = async () => {
      await P.api.store_not_interested(x.appid, true).catch(() => {});
      P.toast(`You won't see ${x.name} in suggestions again`);
      i++; draw();
    };
  };
  draw();
}

/* Recently viewed store pages, kept in this window only. */
const RECENT = "shelf.storeRecent";
export function rememberViewed(a) {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) || "[]").filter(x => x.appid !== a.appid);
    list.unshift({ appid: a.appid, name: a.name, assets: { header: a.header || "" } });
    localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 12)));
  } catch { /* A full or broken store: skip it. */ }
}
export function viewed() { try { return JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { return []; } }
export function clearViewed() { localStorage.removeItem(RECENT); }
