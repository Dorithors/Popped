/* Couch: Home. The selected game's art fills the screen, your recent games are below it, and tabs under that. */
import { pConnect } from "../shelf/pages/connect.js";
import { relFilter } from "../shelf/pages/home.js";
import { questsTab } from "../shelf/quests.js";
import { av, pctBar, revClass, spoiler } from "../shelf/shared.js";
import { I, setArt, slide } from "./frame.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const ROW = 14;          // Games in the row; Library is the last tile.
const TABS = [["almost", "Almost there"], ["quests", "Today's challenges"], ["news", "News"], ["friends", "Friends"], ["rels", "New on PC"]];
let sel = 0;             // The selected game, also after a visit to another page.
let tabAt = P.kept("couch.homeTab", "almost"), pressed = false;
if (!TABS.some(([id]) => id === tabAt)) tabAt = "almost";

/* LB and RB: the first thing in the new tab gets selected (pad.js). */
export const firstOfTab = () => { if (!pressed || P.route.name !== "home") return null; pressed = false; return $("#cxTab :is(a, button)"); };
/* B on Home goes back up to your games. True = handled: Home is the start of Couch. */
export function homeBack() {
  const main = $("#shMain"), tile = $(".cx-tile.sel", main);
  if (tile && main.scrollTop > 40) { P.padSelect(tile); main.scrollTo({ top: 0, behavior: P.lowRes ? "auto" : "smooth" }); }
  return true;
}

/* "played today" / "played 3 days ago". */
function lastPlayed(t) {
  if (!t) return "not played yet";
  const day = new Date(t * 1000), now = new Date(), n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(day.getFullYear(), day.getMonth(), day.getDate())) / 864e5);
  return n <= 0 ? "played today" : n === 1 ? "played yesterday" : n < 7 ? `played ${n} days ago` : `last played ${P.fmtDate(t)}`;
}

export async function cHome(main) {
  if (!S.has_data) return pConnect(main);
  const L = await P.data.lib();
  const games = [...L.games, ...(L.noach || [])].filter(g => g.last_played && !g.hidden).sort((a, b) => b.last_played - a.last_played).slice(0, ROW);
  if (!games.length) games.push(...L.games.slice(0, ROW));
  if (!games.some(g => g.appid === sel)) sel = games[0]?.appid || 0;
  main.innerHTML = `<div class="cx-home">
    <section class="cx-now" id="cxNow"></section>
    <div class="cx-row" id="cxRow">${games.map(g => `<a class="cx-tile" href="#/game/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
        <span class="c">${P.img(g, "cover", { fallback: "built", alt: g.name })}</span><span class="w">${P.img(g, "header", { fallback: "built", alt: "" })}</span></a>`).join("")}
      <a class="cx-tile all" href="#/library"><span class="c">${I.library}<b>All games</b></span></a></div>
    <nav class="cx-tabs pad-skip"><i class="lb"></i>${TABS.map(([id, l]) => `<button data-t="${id}">${l}</button>`).join("")}<i class="rb"></i></nav>
    <div class="cx-tab" id="cxTab"></div></div>`;
  const row = $("#cxRow", main), now = $("#cxNow", main), tabs = $(".cx-tabs", main), box = $("#cxTab", main);
  bumpers(tabs);
  let wait = 0;
  const pick = (tile, quick) => {
    if (tile.classList.contains("all") || !tile.dataset.appid) return;
    sel = +tile.dataset.appid;
    $$(".cx-tile.sel", row).forEach(t => t.classList.toggle("sel", t === tile)); tile.classList.add("sel");
    const at = [...row.children].indexOf(tile), step = row.children.length > 1 ? tile.offsetHeight * 2 / 3 + 18 : 0;
    row.scrollTo({ left: Math.max(0, (at - 1) * step), behavior: quick || P.lowRes ? "auto" : "smooth" });   // One game stays visible at the left.
    clearTimeout(wait);
    const show = () => { const g = games.find(x => x.appid === sel); if (g && main.isConnected) { setArt(g); drawNow(now, g); } };
    quick ? show() : wait = setTimeout(show, 140);   // Not for every game you pass.
  };
  // The first click selects a game, the next one opens it.
  row.addEventListener("click", e => {
    const t = e.target.closest(".cx-tile[data-appid]");
    if (t && !t.classList.contains("sel")) { e.preventDefault(); e.stopPropagation(); pick(t); }
  });
  row.addEventListener("wheel", e => { if (!e.ctrlKey && !e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) && main.scrollTop < 2 && e.deltaY < 0) row.scrollLeft += e.deltaY; }, { passive: true });
  main._pad = el => {
    const calm = P.lowRes ? "auto" : "smooth";
    if (row.contains(el)) { if (el.dataset.appid && !el.classList.contains("sel")) pick(el); main.scrollTo({ top: 0, behavior: calm }); }
    else if (box.contains(el)) {
      const top = tabs.offsetTop - 76, r = el.getBoundingClientRect(), y = r.top + main.scrollTop - main.getBoundingClientRect().top;
      if (main.scrollTop < top) main.scrollTo({ top: Math.max(top, y + r.height + 30 - main.clientHeight), behavior: calm });
    }
  };
  const down = () => { if (main.isConnected) $(".cx").classList.toggle("down", main.scrollTop > 110); };
  main.addEventListener("scroll", down, { passive: true });
  main._back = () => { down(); const g = games.find(x => x.appid === sel); if (g) { setArt(g); const t = $(`.cx-tile[data-appid="${sel}"]`, row); if (t) pick(t, true); } };
  const openTab = id => {
    const at = x => TABS.findIndex(t => t[0] === x);
    slide(box, at(id) - at(tabAt)); tabAt = id; P.keep("couch.homeTab", id);
    $$("[data-t]", tabs).forEach(b => b.classList.toggle("on", b.dataset.t === id));
    box.innerHTML = `<p class="cx-dimt">Loading…</p>`;
    BODY[id](box, L, () => tabAt === id && box.isConnected).catch(e => { console.error(e); if (box.isConnected && tabAt === id) box.innerHTML = `<p class="cx-dimt">Something went wrong when loading this.</p>`; });
  };
  $$("[data-t]", tabs).forEach(b => b.onclick = () => { pressed = P.padOn(); openTab(b.dataset.t); });
  openTab(tabAt);
  const first = $(`.cx-tile[data-appid="${sel}"]`, row); if (first) pick(first, true);
}
P.on("padsel", el => { if (P.route.name === "home") $("#shMain")?._pad?.(el); });

/* LB and RB next to tabs, while you use a controller. */
export function bumpers(tabs) {
  const draw = () => { $(".lb", tabs).innerHTML = P.padGlyph("lb"); $(".rb", tabs).innerHTML = P.padGlyph("rb"); };
  tabs._glyphs = draw; draw();
}
P.on("padkind", () => $$(".cx-tabs").forEach(t => t._glyphs?.()));

/* The selected game: logo, progress and what's next. */
let turn = 0;
async function drawNow(el, g) {
  const mine = ++turn;
  el.innerHTML = `<div class="cx-logo">${P.img(g, "logo", { fallback: "text", alt: g.name })}</div>
    <div class="cx-prog">${g.total_ach ? `<span class="cx-bar">${pctBar(g.pct, g.done ? "gold" : "")}</span><b>${g.unlocked} of ${g.total_ach}</b>${g.done ? `<span class="gold">Perfect</span>` : `<span>${P.DIFF[g.diff] || ""}</span>`}<i>·</i>` : ""}<span>${lastPlayed(g.last_played)}</span>${g.total_ach ? "" : `<i>·</i><span>${P.hrs(g.playtime_h)} played</span>`}</div>
    <div class="cx-next"></div>`;
  if (!g.total_ach || g.done) return;
  const full = await P.data.game(g.appid).catch(() => null);
  if (mine !== turn || !full?.achievements) return;
  const by = Object.fromEntries(full.achievements.map(a => [a.api, a]));
  $(".cx-next", el).innerHTML = P.planOrder(full).map(a => by[a]).filter(a => a && !a.achieved && !spoiler(a)).slice(0, 2).map(a => `<div>
    <img src="${esc(P.cached(a.icongray || a.icon))}" alt="" style="${P.greyIcon(a).replace(/^;/, "")}"><span><b>${esc(a.name)}</b><small>${esc(a.desc || "Hidden achievement")}</small></span></div>`).join("");
}

/* ---------- the tabs ---------- */
const wide = (g, label, href = `#/game/${g.appid}`) => `<a class="cx-wide" href="${href}" data-appid="${g.appid}"><span class="p">${P.img(g, "header", { fallback: "built", alt: "" })}</span><b>${esc(g.name)}</b>${label}</a>`;
const webNote = (box, what) => { box.innerHTML = P.webNote(what); };
const BODY = {
  async almost(box, L) {
    const close = P.almostThere(L.games), more = P.shelfGames({ type: "closest" }, L, await P.data.home()).filter(g => !close.includes(g) && !P.finished(g) && (g.left <= 10 || g.pct >= 60));
    const list = [...close, ...more].slice(0, 12);
    box.innerHTML = list.length ? `<div class="cx-grid">${list.map(g => wide(g, `<span class="gold">${P.plural(g.left, "achievement")} left</span>`)).join("")}</div>`
      : `<p class="cx-dimt">Nothing is almost done yet. Unlock a few achievements first!</p>`;
  },
  async quests(box, L, ok) { const el = document.createElement("div"); box.replaceChildren(el); await questsTab(el, null); if (!ok()) el.remove(); },
  async news(box, L, ok) {
    if (P.IS_WEB) return webNote(box, "News");
    const f = await P.data.homeFeed(); if (!ok()) return;
    box.innerHTML = f.items?.length ? `<div class="cx-grid">${f.items.slice(0, 24).map(i => `<a class="cx-wide news" href="${esc(i.url)}"><span class="p">${i.image ? `<img alt="" loading="lazy" src="${esc(i.image)}" onerror="this.remove()">`
        : i.appid ? P.img({ appid: i.appid, name: i.game || "" }, "header", { fallback: "built", alt: "" }) : `<em>${esc(i.source || "News")}</em>`}</span>
        <b>${esc(i.title)}</b><span>${esc(i.source)}${i.author ? ` · by ${esc(i.author)}` : ""}${i.t ? ` · ${P.ago(i.t)}` : ""}</span></a>`).join("")}</div>`
      : `<p class="cx-dimt">${esc(f.error || "No news right now.")}</p>`;
  },
  async friends(box, L, ok) {
    const A = S.settings.friends?.enabled === false ? null : await P.data.friendsActivity(); if (!ok()) return;
    if (!A || !(A.ingame.length || A.unlocks.length)) { box.innerHTML = `<p class="cx-dimt">None of your friends are playing right now.</p>`; return; }
    box.innerHTML = (A.ingame.length ? `<h2>Playing now</h2><div class="cx-people">${A.ingame.slice(0, 12).map(f => `<a class="cx-fr ingame" href="#/friend/${f.steamid}">${av(f)}<div><b>${esc(f.name)}</b><span class="sh-pres ingame">${esc(f.game?.name || "In-game")}</span></div></a>`).join("")}</div>` : "")
      + (A.unlocks.length ? `<h2>Recent unlocks in your games</h2><div class="cx-people">${A.unlocks.slice(0, 12).map(u => `<a class="cx-fr" href="#/game/${u.appid}"><span class="cx-ai" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></span><div><b>${esc(u.name)}</b><span>${esc(u.friend)} · ${esc(u.game)} · ${P.ago(u.t)}</span></div></a>`).join("")}</div>` : "");
  },
  async rels(box, L, ok) {
    if (P.IS_WEB) return webNote(box, "New releases");
    const r = await P.data.releases(); if (!ok()) return;
    const list = relFilter(r.released, "released").slice(0, 24);
    box.innerHTML = list.length ? `<div class="cx-grid">${list.map(x => wide(x, `<span class="sh-rel-rev ${revClass(x.reviews)}">${esc(x.reviews?.label || "No reviews yet")}</span>${x.price ? `<span class="cx-price">${x.discount ? `-${x.discount}% · ` : ""}${esc(x.price)}</span>` : ""}`, `#/app/${x.appid}`)).join("")}</div>`
      : `<p class="cx-dimt">${esc(r.error || "No new releases match your filters.")}</p>`;
  },
};
