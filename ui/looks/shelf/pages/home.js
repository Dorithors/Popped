/* Shelf: Home. */
import { saleRow, wireSales } from "../sales.js";
import { dlWhat, dlWhen, editDeadline, evWhen } from "../dialogs.js";
import { inOrder, readLayout, saveLayout, sortable } from "../layout.js";
import { views } from "../views.js";
import { pConnect } from "./connect.js";
import { openRoulette } from "../roulette.js";
import { goalRows } from "../goals.js";
import { drawQuestPanel } from "../quests.js";
import { drawRetroPanel } from "./retro.js";
import { drawToday } from "../timeline.js";
import { av, DECK_ICON, DECK_PLAY, diffTag, I, inSteam, menu, pctBar, playData, revClass, timeLeft } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const ADDABLE = ["closest", "quick", "suggested", "tracking", "easiest", "unplayed", "perfect", "deck"];
function tile(g) {
  return `<a class="sh-tile ${g.done ? "is-done" : ""}" href="#/game/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
    <div class="sh-tile-art">${P.img(g, "header", { fallback: "built", alt: g.name })}
      ${g.tracked ? `<span class="sh-cov-pin" title="Tracking">${I.star}</span>` : ""}
      ${g.deck === "verified" ? `<span class="sh-tile-deck" title="Steam Deck Verified">${DECK_ICON}</span>` : ""}
      ${g.score ? `<span class="sh-cov-score" title="Your score: ${g.score}/10">${g.score}</span>` : ""}</div>
    ${g.total_ach ? pctBar(g.pct, g.done ? "gold" : "") : ""}
    <div class="sh-tile-t"><b>${esc(g.name)}</b>${g.total_ach ? `<span>${g.unlocked}/${g.total_ach}${g.done || g.est_left_h != null ? ` · ${timeLeft(g)}` : ` · ${Math.floor(g.pct)}%`}</span>` : ""}</div></a>`;
}
function tileRow(games, grouped) {
  if (!games.length) return `<div class="sh-shelf-empty">Nothing here yet.</div>`;
  if (!grouped) return `<div class="sh-rg"><div class="sh-rg-c">${games.map(tile).join("")}</div></div>`;
  const now = new Date(), day = 86400e3, start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const label = t => { const ms = t * 1000; return ms >= start ? "Today" : ms >= start - day ? "Yesterday" : ms >= start - 6 * day ? "This week"
    : ms >= start - 29 * day ? "This month" : new Date(ms).toLocaleDateString(undefined, { month: "long", year: "numeric" }); };
  const groups = [];
  games.forEach(g => { const l = label(g.last_played); if (!groups.length || groups.at(-1).l !== l) groups.push({ l, gs: [] }); groups.at(-1).gs.push(g); });
  return groups.map(gr => `<div class="sh-rg"><div class="sh-rg-l">${esc(gr.l)}</div><div class="sh-rg-c">${gr.gs.map(tile).join("")}</div></div>`).join("");
}

let contPick = null;
function contCandidates(L, H) {
  const seen = new Set(), out = [];
  const add = g => { if (g && g.total_ach && !P.finished(g) && !seen.has(g.appid)) { seen.add(g.appid); out.push(g); } };
  L.games.filter(g => g.tracked && g.unlocked).sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).forEach(add);
  // Started games first, then recent games.
  (H.recent || []).filter(g => g.unlocked).forEach(add);
  P.shelfGames({ type: "closest" }, L, H).slice(0, 6).forEach(add);
  (H.recent || []).forEach(add);
  return out.slice(0, 6);
}
async function drawCont(el, cands) {
  if (!cands.length) { el.hidden = true; return; }
  const g0 = cands.find(c => c.appid === contPick) || cands[0];
  contPick = g0.appid;
  el.innerHTML = `<div class="sh-cont-bg">${P.img(g0, "hero", { fallback: "header", cls: "sh-cont-img" })}</div><div class="sh-cont-shade"></div>
    <div class="sh-cont-l"><div class="sh-cont-k">Continue hunting</div>
      <div class="sh-cont-logo">${P.img(g0, "logo", { fallback: "text", alt: g0.name })}</div>
      <div class="sh-cont-stats"><b>${g0.unlocked}/${g0.total_ach}</b> achievements<span>·</span>${Math.floor(g0.pct)}%<span>·</span>${g0.est_left_h == null ? "" : "≈ " + P.hrs(g0.est_left_h) + " left<span>·</span>"}${diffTag(g0)}</div>
      ${pctBar(g0.pct, "wide")}
      <div class="sh-cont-act"><button class="sh-play" id="shContPlay" ${playData(g0)}>${I.play}Play</button><a class="sh-btn ghost" href="#/game/${g0.appid}">Game page</a><a class="sh-link" href="#/next">What should I hunt next?</a></div></div>
    <div class="sh-cont-next"><div class="sh-cont-k">Next up <em>easiest first</em></div><div id="shNext" class="sh-dim small">Loading…</div></div>
    ${cands.length > 1 ? `<div class="sh-cont-pick">${cands.map(c => `<button data-pick="${c.appid}" class="${c.appid === g0.appid ? "on" : ""}" title="${esc(c.name)}">${P.img(c, "header", { fallback: "built", alt: c.name })}</button>`).join("")}</div>` : ""}`;
  P.paintPlay(el);
  $("#shContPlay", el).onclick = () => P.actions.play(g0.appid, g0.name);
  $$("[data-pick]", el).forEach(b => b.onclick = () => { contPick = +b.dataset.pick; drawCont(el, cands); });
  const g = await P.data.game(g0.appid);
  if (!g || contPick !== g0.appid || !$("#shNext", el)) return;
  const next = g.achievements.filter(a => !a.achieved && !a.skip).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1)).slice(0, 3);
  $("#shNext", el).outerHTML = `<div class="sh-next">${next.map(a => `<div class="sh-next-r">
      <i class="sh-ach-ico gray" ${a.icon ? `style="background-image:url('${esc(P.cached(a.icongray || a.icon))}')"` : ""}>${a.icon ? "" : I.lock}</i>
      <div><b>${esc(a.name)}</b><span>${esc(a.desc || (a.hidden ? "Hidden achievement" : ""))}</span></div><em>${a.pct == null ? "–" : a.pct + "%"}</em></div>`).join("")}</div>`;
}

const ago2 = t => t ? P.ago(t) : "";
let feedFilter = P.kept("shelf.feedFilter", "all"), feedShown = 12;
export async function drawFeed(el, force) {
  const mode = S.settings.home_feed === "changelogs" ? "changelogs" : "news";
  el.innerHTML = `<header><h3>${mode === "news" ? "News" : "Patch notes"}</h3><span class="sh-dim small">${mode === "news" ? "" : "Games you played in the last 30 days and games you track"}</span>
    <button class="sh-ico" id="shFeedRef" title="Reload">${I.refresh}</button></header><div class="sh-feed-b sh-dim small">Loading…</div>`;
  $("#shFeedRef", el).onclick = () => drawFeed(el, true);
  if (P.IS_WEB) { $(".sh-feed-b", el).innerHTML = P.webNote(mode === "news" ? "News" : "Patch notes"); $("#shFeedRef", el).hidden = true; return; }
  const f = await P.data.homeFeed(force);
  const body = $(".sh-feed-b", el); if (!body) return;
  if (!f.items?.length) { body.innerHTML = `<div class="sh-dim small">${f.error ? esc(f.error) : mode === "news" ? "No news right now." : "No recent patch notes."}</div>`; return; }
  const groups = f.groups || [];
  if (!groups.some(([k]) => k === feedFilter)) feedFilter = "all";   // That source is off now.
  const draw = () => {
    const list = mode === "news" && feedFilter !== "all" ? f.items.filter(i => i.group === feedFilter) : f.items;
    body.className = "sh-feed-b";
    body.innerHTML = `${mode === "news" && groups.length > 1 ? `<div class="sh-chips">${[["all", "All"], ...groups.map(([k, l]) => [k, k === "steam" ? "Your games" : l])].map(([k, l]) =>
        `<button data-ff="${k}" class="${feedFilter === k ? "on" : ""}">${esc(l)}</button>`).join("")}</div>` : ""}
      ${list.slice(0, feedShown).map(mode === "news" ? newsItem : noteItem).join("")}
      ${list.length > feedShown ? `<button class="sh-btn ghost sh-more" id="shFeedMore">Show more</button>` : ""}`;
    $$("[data-ff]", body).forEach(b => b.onclick = () => { feedFilter = b.dataset.ff; P.keep("shelf.feedFilter", feedFilter); feedShown = 12; draw(); });
    const m = $("#shFeedMore", body); if (m) m.onclick = () => { feedShown += 12; draw(); };
  };
  draw();
  // Show more news when the other column is taller.
  const mine = el.closest(".sh-home2-c"), other = [...(mine?.parentElement.children || [])].find(c => c !== mine);
  if (other && mode === "news" && !editing) {
    const fill = () => {
      if (!el.isConnected) return ro.disconnect();
      const list = feedFilter !== "all" ? f.items.filter(i => i.group === feedFilter) : f.items;
      const gap = other.offsetHeight - mine.offsetHeight, per = $(".sh-news", el)?.offsetHeight || 120;
      if (gap > per && feedShown < list.length) { feedShown = Math.min(list.length, feedShown + Math.floor(gap / per)); draw(); }
    };
    el._ro?.disconnect();   // One watcher at a time.
    const ro = el._ro = new ResizeObserver(P.debounce(fill, 120));
    ro.observe(other);
    setTimeout(fill, 150);   // Also once now.
  }
}
function newsImg(i) {
  if (i.image) return `<img alt="" loading="lazy" src="${esc(i.image)}" onerror="this.remove()">`;
  if (i.appid) return P.img({ appid: i.appid, name: i.game || "" }, "header", { alt: "" });
  return `<span class="sh-news-src">${esc((i.source || "?").slice(0, 2))}</span>`;
}
export function newsItem(i) {
  return `<a class="sh-news" href="${esc(i.url)}"><div class="sh-news-img">${newsImg(i)}</div>
    <div class="sh-news-t"><div class="sh-news-m">${esc(i.source)}${i.author ? ` · by ${esc(i.author)}` : ""}${i.game && i.game !== i.source ? ` · ${esc(i.game)}` : ""}<span>${ago2(i.t)}</span></div>
      <b>${esc(i.title)}</b>${i.excerpt ? `<p>${esc(i.excerpt)}</p>` : ""}</div></a>`;
}
function noteItem(i) {
  const g = (S.lib?.games || []).find(x => x.appid === i.appid) || { appid: i.appid, name: i.game };
  return `<div class="sh-note"><div class="sh-note-h">${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}<a href="#/game/${i.appid}">${esc(i.game)}</a><span>${ago2(i.t)}</span></div>
    <b>${esc(i.title)}</b>
    <details><summary>${esc(i.excerpt || "Show notes")}</summary><div class="sh-note-body">${esc(i.notes || "")}</div></details>
    <a class="sh-link" href="${esc(i.url)}">Read on Steam ${I.ext}</a></div>`;
}

/* New on PC: Out now and Coming soon, grouped by day. */
const REL_CHIPS = [["reviewed", "Well reviewed", "Released games rated Mostly Positive or better"],
  ["genres", "My genres", "Tagged with a genre you play the most"], ["big", "Bigger releases", "Top sellers, most wishlisted, or 500+ reviews"],
  ["ach", "Has achievements", "Has Steam achievements"]];
let relTab = "released", relShown = 20;
export const myGenres = () => {
  const w = {};
  (S.lib?.games || []).forEach(g => g.genres.forEach(x => w[x] = (w[x] || 0) + Math.log1p(g.playtime_h)));
  return new Set(Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k.toLowerCase()));
};
function relDay(ts) {
  const d = new Date(ts * 1000), day = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const diff = Math.round((day - t0) / 86400e3);
  const name = day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return diff === 0 ? `Today · ${name}` : diff === -1 ? `Yesterday · ${name}` : diff === 1 ? `Tomorrow · ${name}` : name;
}
/* The releases that pass your chips. */
export const relFilter = (list, tab, on = new Set(S.settings.release_filters || ["reviewed"]), mine = myGenres()) => (list || []).filter(x =>
  (!on.has("reviewed") || tab !== "released" || (x.reviews && x.reviews.score >= 6)) &&
  (!on.has("genres") || x.tags.some(t => mine.has(t.toLowerCase()))) &&
  (!on.has("big") || x.big) && (!on.has("ach") || x.has_ach));
function relRow(x) {
  const r = x.reviews;
  return `<a class="sh-rel" href="#/app/${x.appid}" title="${esc(x.short || x.name)}">
    <div class="sh-rel-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b><span class="sh-rel-n">${esc(x.name)}</span>${x.has_ach ? `<i class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}</b>
      <span class="sh-rel-tags">${x.tags.slice(0, 3).map(esc).join(" · ")}</span>
      <span class="sh-rel-rev ${revClass(r)}">${r ? `${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}` : (relTab === "released" ? "No reviews yet" : "")}</span></div>
    <div class="sh-rel-deck">${x.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
      : x.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : ""}</div>
    <div class="sh-price sm">${x.discount && x.price_orig ? `<span class="sh-disc">-${x.discount}%</span><div><s>${esc(x.price_orig)}</s><b>${esc(x.price)}</b></div>`
      : x.price ? `<div><b>${esc(x.price)}</b></div>` : ""}</div></a>`;
}
async function drawReleases(el, force) {
  const on = new Set(S.settings.release_filters || ["reviewed"]);
  el.innerHTML = `<header><h3>New on PC</h3><button class="sh-ico" id="shRelRef" title="Reload">${I.refresh}</button></header>
    <div class="sh-tabs2"><button data-rt="released">Out now</button><button data-rt="upcoming">Coming soon</button></div>
    <div class="sh-chips">${REL_CHIPS.map(([k, l, t]) => `<button data-rc="${k}" class="${on.has(k) ? "on" : ""}" title="${esc(t)}">${on.has(k) ? I.check : ""}${l}</button>`).join("")}</div>
    <div class="sh-rel-b sh-dim small">Loading…</div>`;
  $("#shRelRef", el).onclick = () => drawReleases(el, true);
  if (P.IS_WEB) { $(".sh-rel-b", el).innerHTML = P.webNote("New releases"); $("#shRelRef", el).hidden = true; $$(".sh-tabs2, .sh-chips", el).forEach(x => x.hidden = true); return; }
  const r = await P.data.releases(force);
  const body = $(".sh-rel-b", el); if (!body) return;
  const draw = () => {
    $$("[data-rt]", el).forEach(b => b.classList.toggle("on", b.dataset.rt === relTab));
    const mine = myGenres();
    const list = relFilter(r[relTab], relTab, on, mine);
    let html = "", last = "";
    list.slice(0, relShown).forEach(x => {
      const d = relDay(x.day_ts);
      if (d !== last) { html += `<div class="sh-rel-day">${esc(d)}</div>`; last = d; }
      html += relRow(x);
    });
    body.className = "sh-rel-b";
    body.innerHTML = list.length ? html + (list.length > relShown ? `<button class="sh-btn ghost sh-more" id="shRelMore">Show more (${list.length - relShown})</button>` : "")
      : `<div class="sh-dim small">${r.error ? esc(r.error) : "No releases found with these filters."}</div>`;
    const m = $("#shRelMore", body); if (m) m.onclick = () => { relShown += 20; draw(); };
  };
  $$("[data-rt]", el).forEach(b => b.onclick = () => { relTab = b.dataset.rt; relShown = 20; draw(); });
  $$("[data-rc]", el).forEach(b => b.onclick = () => {
    const k = b.dataset.rc; on.has(k) ? on.delete(k) : on.add(k);
    b.classList.toggle("on", on.has(k)); b.innerHTML = `${on.has(k) ? I.check : ""}${REL_CHIPS.find(c => c[0] === k)[1]}`;
    P.setSetting("release_filters", [...on]); relShown = 20; draw();
  });
  draw();
}

/* Home is a list of sections. "cols" holds the panels, in a left and a right column. */
const HOME_KEY = "shelf.home";
const SECTS = [["cont", "Continue hunting"], ["recent", "Recent games"], ["cols", "Panels"]];
const OFF = ["spin", "today"];   // Panels you turn on yourself.
const PANELS = [["feed", "News", "left"], ["upc", "Coming up", "right"], ["goals", "Goals", "right"], ["quests", "Challenges", "right"], ["pins", "To-do", "right"], ["almost", "Almost there", "right"], ["retro", "Retro games", "right"], ["today", "On this day", "right"], ["spin", "Backlog roulette", "right"], ["rels", "New on PC", "right"], ["fact", "Friends", "right"]];
const PANEL_HTML = { feed: `<section class="sh-panel sh-feed" id="shFeed"></section>`, upc: `<section class="sh-panel sh-upc" id="shUpc" hidden></section>`,
  pins: `<section class="sh-panel sh-pins" id="shPins" hidden></section>`, almost: `<section class="sh-panel" id="shAlmost" hidden></section>`, goals: `<section class="sh-panel sh-goalsp" id="shGoalsP" hidden></section>`, quests: `<section class="sh-panel qs-panel" id="shQuestsP" hidden></section>`, retro: `<section class="sh-panel" id="shRetroP" hidden></section>`, today: `<section class="sh-panel" id="shTodayP" hidden></section>`, spin: `<section class="sh-panel sh-spinp" id="shSpinP"></section>`,
  rels: `<section class="sh-panel sh-rels" id="shRels"></section>`, fact: `<section class="sh-panel sh-fact" id="shFAct" hidden></section>` };
const PANEL_WHEN = { retro: "Shows when you're working on a game on RetroAchievements.", goals: "Shows when you have a goal. Add one on Stats.", upc: "Shows when you have a deadline, an event or a Steam sale coming up.", pins: "Shows when you pinned an achievement.", almost: "Shows when a game has 5 or fewer achievements left.", fact: "Shows when you have friends on Steam." };
const shelfId = s => "shelf:" + s.type + (s.type === "genre" ? ":" + s.genre : s.id ? ":" + s.id : "");

/* The layout that's drawn: yours, or the draft while you customize. */
export let editing = null;
function homeLayout() {
  const L = readLayout(HOME_KEY), known = PANELS.map(([k]) => k), list = x => (Array.isArray(x) ? x : []).filter(k => known.includes(k));
  const left = [...new Set(list(L.left))], right = [...new Set(list(L.right))].filter(k => !left.includes(k));
  PANELS.forEach(([k, , side]) => { if (!left.includes(k) && !right.includes(k)) (side === "left" ? left : right).push(k); });
  const shelves = [...(S.settings.shelves || [])];
  const on = { ...L.on }; OFF.forEach(k => { if (on[k] == null) on[k] = false; });   // Off until you turn it on.
  if (S.settings.home_almost === false) on.almost = false; else delete on.almost;   // Also a switch in Settings.
  return { order: L.order, left, right, on, shelves };
}
const sectionsOf = D => inOrder([...SECTS.map(([id, label]) => ({ id, label })), ...D.shelves.map(s => ({ id: shelfId(s), label: P.shelfTitle(s), shelf: s }))], D.order);
P.on("nav", () => { if (editing && P.route.name !== "home") editing = null; });

async function saveHome(D) {
  editing = null;
  const { almost, ...on } = D.on;
  saveLayout(HOME_KEY, { order: D.order, left: D.left, right: D.right, on });
  if ((almost !== false) !== (S.settings.home_almost !== false)) P.setSetting("home_almost", almost !== false);
  if (JSON.stringify(D.shelves) !== JSON.stringify(S.settings.shelves || [])) { S.settings.shelves = D.shelves; P.setSetting("shelves", D.shelves); }
}
/* "Add shelf" menu. */
function shelfMenu(btn, L, shelves, add) {
  const have = new Set(shelves.map(shelfId)), can = s => !have.has(shelfId(s));
  const items = [{ header: "Add a shelf" }, ...ADDABLE.filter(t => can({ type: t })).map(t => ({ label: P.SHELVES[t].title, on: () => add({ type: t }) }))];
  const group = (title, list) => { if (list.length) items.push({ sep: true }, { header: title }, ...list); };
  group("Your tags", (L.tags || []).filter(t => can({ type: "tag", id: t.id }))
    .map(t => ({ label: t.name, hint: P.plural([...L.games, ...(L.noach || [])].filter(g => (g.tags || []).includes(t.id)).length, "game"), on: () => add({ type: "tag", id: t.id }) })));
  group("Your Library views", views().filter(v => can({ type: "view", id: v.id })).map(v => ({ label: v.name, on: () => add({ type: "view", id: v.id }) })));
  group("Genre", L.genres.map(([g]) => g).filter(g => can({ type: "genre", genre: g })).slice(0, 14).map(g => ({ label: g, on: () => add({ type: "genre", genre: g }) })));
  group("Your Steam collections", (L.collections || []).filter(c => !c.dynamic && can({ type: "collection", id: c.id }))
    .map(c => ({ label: c.name, hint: P.plural(c.appids.length, "game"), on: () => add({ type: "collection", id: c.id, name: c.name }) })));
  menu(btn, items, { cls: "tall" });
}

export async function pHome(main, arg) {
  if (!S.has_data) return pConnect(main);
  if (arg === "customize") { editing ||= homeLayout(); history.replaceState(null, "", "#/home"); P.route.arg = ""; }
  const [L, H] = await Promise.all([P.data.lib(), P.data.home()]);
  const D = editing || homeLayout(), edit = !!editing, scroll = main.scrollTop;
  const shown = k => D.on[k] !== false;
  const shelf = s => {
    const games = P.shelfGames(s, L, H).slice(0, 30);
    return `<section class="sh-shelf"><header><h2>${esc(P.shelfTitle(s))}</h2><span class="sh-count">(${games.length})</span>
      <div class="sh-shelf-tools"><button class="sh-ico" data-scroll="-1" title="Scroll left">${I.left}</button><button class="sh-ico" data-scroll="1" title="Scroll right">${I.right}</button></div></header>
      <div class="sh-shelf-row">${tileRow(games, s.type === "recent")}</div></section>`;
  };
  // While you customize, every part gets a bar with its name. Hidden parts keep only that bar.
  const strip = (cls, id, label, body, { rm, bare } = {}) => !edit ? body : `<div class="${cls} ${shown(id) ? "" : "off"}" data-id="${esc(id)}">
    <div class="sh-hed"><button class="sh-hed-g" title="Drag, or use the arrow keys" aria-label="Move ${esc(label)}">${I.grip}<b>${esc(label)}</b></button>
      ${bare ? "" : rm ? `<button class="sh-ico" data-rm="${esc(id)}" title="Remove shelf" aria-label="Remove ${esc(label)}">${I.x}</button>`
        : `<button class="sh-ico" data-eye="${esc(id)}" title="${shown(id) ? "Hide" : "Show"}" aria-label="${shown(id) ? "Hide" : "Show"} ${esc(label)}">${shown(id) ? I.eye : I.eyeOff}</button>`}</div>
    ${bare ? body : shown(id) ? `<div class="sh-hed-b" inert>${body}${PANEL_WHEN[id] ? `<p class="sh-hed-w">${PANEL_WHEN[id]}</p>` : ""}</div>` : ""}</div>`;
  const col = (side, ids) => ids.length || edit ? `<div class="sh-home2-c ${side}">${ids.map(k => strip("sh-hpan", k, PANELS.find(p => p[0] === k)[1], PANEL_HTML[k])).join("")}</div>` : "";
  const cols = () => {
    const l = edit ? D.left : D.left.filter(shown), r = edit ? D.right : D.right.filter(shown);
    return edit || l.length || r.length ? `<div class="sh-home2 ${edit || (l.length && r.length) ? "" : "one"}">${col("l", l)}${col("r", r)}</div>` : "";
  };
  const body = { cont: () => `<section class="sh-cont" id="shCont"></section>`, recent: () => shelf({ type: "recent" }), cols };
  main.innerHTML = `<div class="sh-page sh-homepage ${edit ? "sh-homeed" : ""}">
    ${edit ? `<div class="sh-hedbar"><b>Customize Home</b><span>Drag parts by their name. The eye hides them.</span>
      <button class="sh-btn ghost" id="shAdd">${I.plus}Add shelf</button><button class="sh-btn ghost" id="heReset">Back to normal</button><button class="sh-btn ghost" id="heNo">Cancel</button><button class="sh-btn primary" id="heOk">Done</button></div>` : ""}
    <div class="sh-hsecs">${sectionsOf(D).filter(x => edit || x.shelf || shown(x.id)).map(x => strip("sh-hsec", x.id, x.label, x.shelf ? shelf(x.shelf) : body[x.id](), { rm: !!x.shelf, bare: x.id === "cols" })).join("")}</div>
    ${edit ? "" : `<div class="sh-addshelf"><button class="sh-btn ghost" id="shAdd">${I.plus}Add shelf</button><button class="sh-btn ghost" id="shEdit">${I.edit}Customize Home</button></div>`}</div>`;
  const el = { cont: $("#shCont"), feed: $("#shFeed"), rels: $("#shRels"), fact: $("#shFAct"), pins: $("#shPins"), upc: $("#shUpc"), almost: $("#shAlmost"), spin: $("#shSpinP"), goals: $("#shGoalsP"), quests: $("#shQuestsP"), today: $("#shTodayP"), retro: $("#shRetroP") };
  if (el.cont) drawCont(el.cont, contCandidates(L, H));
  if (el.feed) drawFeed(el.feed);
  if (el.rels) drawReleases(el.rels);
  if (el.fact && S.settings.friends?.enabled !== false) drawFriendActivity(el.fact);
  drawPins(el.pins, H.pins || []);
  drawUpcoming(el.upc);
  if (el.almost) drawAlmost(el.almost, P.almostThere(L.games));
  if (el.goals) drawGoalsPanel(el.goals, H.goals || []);
  if (el.spin) drawSpin(el.spin, L);
  if (el.quests) drawQuestPanel(el.quests);
  if (el.today) drawToday(el.today);
  if (el.retro) drawRetroPanel(el.retro);
  $$("[data-scroll]", main).forEach(b => b.onclick = () => {
    const row = b.closest(".sh-shelf").querySelector(".sh-shelf-row"); row.scrollBy({ left: +b.dataset.scroll * row.clientWidth * .8, behavior: "smooth" });
  });
  if (!edit) {
    $("#shEdit").onclick = () => { editing = homeLayout(); pHome(main).then(() => { main.scrollTop = 0; }); };
    $("#shAdd").onclick = e => shelfMenu(e.currentTarget, L, D.shelves, async s => { await saveHome({ ...D, shelves: [...D.shelves, s] }); pHome(main); });
    return;
  }
  main.scrollTop = scroll;
  const read = () => {
    D.order = $$(".sh-hsec", main).map(x => x.dataset.id);
    D.left = $$(".sh-home2-c.l > .sh-hpan", main).map(x => x.dataset.id); D.right = $$(".sh-home2-c.r > .sh-hpan", main).map(x => x.dataset.id);
  };
  const page = $(".sh-homepage", main);   // New on every draw, so no double listeners.
  sortable(page, { item: ".sh-hpan", grip: ".sh-hpan > .sh-hed .sh-hed-g", list: ".sh-home2-c", scroller: () => main, done: read });
  sortable(page, { item: ".sh-hsec", grip: ".sh-hsec > .sh-hed .sh-hed-g", list: ".sh-hsecs", scroller: () => main, done: read });
  const redraw = () => pHome(main);
  $$("[data-eye]", main).forEach(b => b.onclick = async () => {
    const k = b.dataset.eye; if (shown(k)) D.on[k] = false; else if (OFF.includes(k)) D.on[k] = true; else delete D.on[k];
    await redraw(); $(`[data-eye="${k}"]`, main)?.focus({ preventScroll: true });
  });
  $$("[data-rm]", main).forEach(b => b.onclick = () => { D.shelves = D.shelves.filter(s => shelfId(s) !== b.dataset.rm); redraw(); });
  $("#shAdd").onclick = e => shelfMenu(e.currentTarget, L, D.shelves, async s => { D.shelves = [...D.shelves, s]; await redraw(); $(`[data-id="${CSS.escape(shelfId(s))}"]`, main)?.scrollIntoView({ block: "center" }); });
  $("#heReset").onclick = () => { Object.assign(D, { order: [], on: {}, left: PANELS.filter(p => p[2] === "left").map(p => p[0]), right: PANELS.filter(p => p[2] === "right").map(p => p[0]) }); redraw(); };   // Shelves stay: you made those.
  $("#heNo").onclick = () => { editing = null; redraw(); };
  $("#heOk").onclick = async () => { await saveHome(D); await redraw(); main.scrollTop = 0; };
}

/* Home: your goals. Hidden until you have one. */
function drawGoalsPanel(el, goals) {
  el.hidden = !goals.length;
  if (el.hidden) return;
  el.innerHTML = `<header><h3>Goals</h3><a class="sh-link" href="#/popped/stats">All goals</a></header>${goalRows(goals, { small: true })}`;
}

/* Home: games with only a few achievements left. */
function drawAlmost(el, games) {
  el.hidden = !games.length || S.settings.home_almost === false;
  if (el.hidden) return;
  el.innerHTML = `<header><h3>Almost there</h3></header>
    ${games.slice(0, 5).map(g => `<a class="sh-upc-r sh-alm" href="#/game/${g.appid}">${P.img(g, "icon", { cls: "sh-alm-i", fallback: "letter" })}
      <div><b>${esc(g.name)}</b><span>${g.left} of ${g.total_ach} left${g.rarest_pct != null ? ` · rarest ${g.rarest_pct}%` : ""}</span></div>${diffTag(g)}</a>`).join("")}`;
}

/* Home: backlog roulette. */
function drawSpin(el, L) {
  const next = L.games.concat(L.noach || []).filter(g => g.status === "next" && !g.hidden).sort((a, b) => a.rank - b.rank);
  el.innerHTML = `<header><h3>Backlog roulette</h3></header>
    <div class="sh-spinp-b">${next.length ? `<div class="sh-spinp-c">${next.slice(0, 4).map(g => P.img(g, "cover", { fallback: "built" })).join("")}</div>` : ""}
      <p class="sh-dim small">Can't choose? Popped picks a game for you${next.length ? `, from your ${P.plural(next.length, "game")} in Next or the games you choose` : ""}.</p>
      <button class="sh-btn">${I.dice}Spin</button></div>`;
  $("button", el).onclick = () => openRoulette({ spin: true });
}

/* Home: pinned achievements. */
function drawPins(el, pins) {
  if (!el) return;
  el.hidden = !pins.length;
  if (!pins.length) return;
  const done = pins.filter(p => p.achieved).length;
  el.innerHTML = `<header><h3>To-do</h3><span class="sh-count">(${pins.length - done} left)</span>${done ? `<button class="sh-link" id="shPinClr">Clear ${done} unlocked</button>` : ""}</header>
    ${pins.map(p => `<div class="sh-pin ${p.achieved ? "done" : ""}" data-open="${p.appid}:${esc(p.api)}">
      <i class="sh-ficon" style="${(p.achieved ? p.icon : p.icongray || p.icon) ? `background-image:url('${esc(P.cached(p.achieved ? p.icon : p.icongray || p.icon))}')${P.greyIcon(p)}` : ""}"></i>
      <div><b>${p.hidden && !p.achieved && S.settings.hide_spoilers !== false ? "Hidden achievement" : esc(p.name)}</b><span>${esc(p.game)} · ${p.achieved ? `Unlocked ${P.ago(p.t)}` : `${p.pct ?? "–"}% of players`}</span></div>
      ${p.achieved ? `<em class="sh-pin-ok">${I.check}</em>` : ""}<button class="sh-ico" data-unpin="${p.appid}:${esc(p.api)}" title="Unpin">${I.x}</button></div>`).join("")}`;
  $$("[data-open]", el).forEach(r => r.onclick = e => {
    if (e.target.closest("[data-unpin]")) return;
    sessionStorage.setItem("popped.openAch", r.dataset.open); P.go(`game/${r.dataset.open.split(":")[0]}`);
  });
  $$("[data-unpin]", el).forEach(b => b.onclick = async () => {
    const [appid, ...rest] = b.dataset.unpin.split(":"); await P.actions.pin(+appid, rest.join(":"), false);
    const H = await P.data.home(true); drawPins(el, H.pins || []);
  });
  const clr = $("#shPinClr", el); if (clr) clr.onclick = async () => { await P.actions.clearDonePins(); const H = await P.data.home(true); drawPins(el, H.pins || []); };
}

/* Home: friends in-game and their recent unlocks. */
async function drawFriendActivity(el) {
  const A = await P.data.friendsActivity().catch(() => null);
  if (!A || !A.has_friends || !el.isConnected) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Friends</h3><a class="sh-link" href="#/friends">All friends</a></header>
    ${A.ingame.length ? `<div class="sh-fa-h">In-game now</div>${A.ingame.slice(0, 6).map(f => `<a class="sh-fa-row" href="#/friend/${f.steamid}">${av(f, "sm")}<b>${esc(f.name)}</b><span class="sh-pres ingame">${esc(f.game?.name || "In-game")}</span></a>`).join("")}` : ""}
    ${A.unlocks.length ? `<div class="sh-fa-h">Recent unlocks in your games</div>${A.unlocks.slice(0, 8).map(u => `<a class="sh-fa-un" href="#/game/${u.appid}" title="${esc(u.name)}${u.pct != null ? ` · ${u.pct}% of players` : ""}">
        <i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i><div><b>${esc(u.friend)}</b> unlocked <b>${esc(u.name)}</b><span>${esc(u.game)} · ${P.ago(u.t)}${u.you_have ? " · you have it" : ""}</span></div></a>`).join("")}` : ""}
    ${!A.ingame.length && !A.unlocks.length ? `<div class="sh-dim small">No friends are playing right now.</div>` : ""}`;
}

/* Home: coming up. */
async function drawUpcoming(el) {
  if (!el) return;
  const C = await P.data.calendar().catch(() => null);
  if (!C || !el.isConnected) return;
  let events = [], sales = [], wished = 0;
  const draw = () => {
    const now = Date.now() / 1000;
    const dls = C.deadlines.filter(d => !d.done && !d.met && P.daysUntil(d.date) >= 0 && P.daysUntil(d.date) <= 21);
    const evs = events.filter(e => e.end > now && e.start < now + 7 * 86400).slice(0, 4);
    const next = C.forecast.games.find(x => x.date);
    const sls = sales.filter(e => e.end > now && e.start < now + 7 * 86400 && (e.kind !== "fest" || e.bell));
    el.hidden = !dls.length && !evs.length && !sls.length;
    if (el.hidden) return;
    el.innerHTML = `<header><h3>Coming up</h3><a class="sh-link" href="#/calendar">Calendar</a></header>
      ${dls.map(d => `<button class="sh-upc-r" data-dl="${esc(d.id)}"><i class="sh-upc-i dl">${I.flag}</i><div><b>${esc(dlWhat(d))}</b><span>${d.ach ? esc(d.game) + " · " : ""}${esc(dlWhen(d.date))}</span></div></button>`).join("")}
      ${sls.map(saleRow).join("")}
      ${evs.map(e => `<a class="sh-upc-r" href="${esc(inSteam(e.url))}"><i class="sh-upc-i ev">${I.event}</i><div><b>${esc(e.title)}</b><span>${esc(e.game)} · ${esc(evWhen(e))}${e.seasonal ? ` · ${P.plural(e.seasonal, "seasonal achievement")} left` : ""}</span></div></a>`).join("")}
      ${next ? `<a class="sh-upc-r" href="#/game/${next.appid}"><i class="sh-upc-i fc">${I.trophy}</i><div><b>${esc(next.name)}</b><span>Your next 100%, ${esc(P.fcWhen(next.date))}</span></div></a>` : ""}`;
    wireSales(el, sales, wished, draw);
    $$("[data-dl]", el).forEach(b => b.onclick = () => editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)));
  };
  draw();
  P.data.steamSales().then(r => { sales = r.items || []; wished = r.wished || 0; if (el.isConnected) draw(); }).catch(() => {});
  P.data.calendarEvents().then(r => { events = r.items || []; if (el.isConnected) draw(); }).catch(() => {});
}
