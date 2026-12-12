/* Shelf: Home. */
import { dlWhat, dlWhen, editDeadline, evWhen } from "../dialogs.js";
import { pConnect } from "./connect.js";
import { av, DECK_ICON, DECK_PLAY, diffTag, I, inSteam, menu, pctBar, revClass, timeLeft } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const ADDABLE = ["closest", "quick", "suggested", "tracking", "easiest", "unplayed", "perfect", "deck"];
function tile(g) {
  return `<a class="sh-tile ${g.done ? "is-done" : ""}" href="#/${g.no_ach ? "app" : "game"}/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
    <div class="sh-tile-art">${P.img(g, "header", { fallback: "built", alt: g.name })}
      ${g.tracked ? `<span class="sh-cov-pin" title="Tracking">${I.star}</span>` : ""}
      ${g.deck === "verified" ? `<span class="sh-tile-deck" title="Steam Deck Verified">${DECK_ICON}</span>` : ""}</div>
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
      <div class="sh-cont-act"><button class="sh-play" id="shContPlay">${I.play}Play</button><a class="sh-btn ghost" href="#/game/${g0.appid}">Game page</a><a class="sh-link" href="#/next">What should I hunt next?</a></div></div>
    <div class="sh-cont-next"><div class="sh-cont-k">Next up <em>easiest first</em></div><div id="shNext" class="sh-dim small">Loading…</div></div>
    ${cands.length > 1 ? `<div class="sh-cont-pick">${cands.map(c => `<button data-pick="${c.appid}" class="${c.appid === g0.appid ? "on" : ""}" title="${esc(c.name)}">${P.img(c, "header", { fallback: "built", alt: c.name })}</button>`).join("")}</div>` : ""}`;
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
async function drawFeed(el, force) {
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
  // Show more news when the right column is taller.
  const right = el.parentElement?.querySelector(".sh-home2-r");
  if (right && mode === "news") {
    const fill = () => {
      if (!el.isConnected) return ro.disconnect();
      const list = feedFilter !== "all" ? f.items.filter(i => i.group === feedFilter) : f.items;
      const gap = right.offsetHeight - el.offsetHeight, per = $(".sh-news", el)?.offsetHeight || 120;
      if (gap > per && feedShown < list.length) { feedShown = Math.min(list.length, feedShown + Math.floor(gap / per)); draw(); }
    };
    el._ro?.disconnect();   // One watcher at a time.
    const ro = el._ro = new ResizeObserver(P.debounce(fill, 120));
    ro.observe(right);
    setTimeout(fill, 150);   // Also once now.
  }
}
function newsImg(i) {
  if (i.image) return `<img alt="" loading="lazy" src="${esc(i.image)}" onerror="this.remove()">`;
  if (i.appid) return P.img({ appid: i.appid, name: i.game || "" }, "header", { alt: "" });
  return `<span class="sh-news-src">${esc((i.source || "?").slice(0, 2))}</span>`;
}
function newsItem(i) {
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
const myGenres = () => {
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
function relRow(x) {
  const r = x.reviews;
  return `<a class="sh-rel" href="#/app/${x.appid}" title="${esc(x.short || x.name)}">
    <div class="sh-rel-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b>${esc(x.name)}${x.has_ach ? `<i class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}</b>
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
    const list = (r[relTab] || []).filter(x =>
      (!on.has("reviewed") || relTab !== "released" || (x.reviews && x.reviews.score >= 6)) &&
      (!on.has("genres") || x.tags.some(t => mine.has(t.toLowerCase()))) &&
      (!on.has("big") || x.big) && (!on.has("ach") || x.has_ach));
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

export async function pHome(main) {
  if (!S.has_data) return pConnect(main);
  const [L, H] = await Promise.all([P.data.lib(), P.data.home()]);
  const shelves = S.settings.shelves || [];
  const sect = (s, i) => {
    const games = P.shelfGames(s, L, H).slice(0, 30);
    return `<section class="sh-shelf" data-i="${i}"><header><h2>${esc(P.shelfTitle(s))}</h2><span class="sh-count">(${games.length})</span>
      <div class="sh-shelf-tools">${i >= 0 ? `<button class="sh-ico" data-up="${i}" title="Move up" ${i === 0 ? "disabled" : ""}>${I.left}</button><button class="sh-ico" data-rm="${i}" title="Remove shelf">${I.x}</button><span class="sh-sep"></span>` : ""}
      <button class="sh-ico" data-scroll="-1" title="Scroll left">${I.left}</button><button class="sh-ico" data-scroll="1" title="Scroll right">${I.right}</button></div></header>
      <div class="sh-shelf-row">${tileRow(games, s.type === "recent")}</div></section>`;
  };
  main.innerHTML = `<div class="sh-page sh-homepage">
    <section class="sh-cont" id="shCont"></section>
    ${sect({ type: "recent" }, -1)}
    <div class="sh-home2"><section class="sh-panel sh-feed" id="shFeed"></section>
      <div class="sh-home2-r"><section class="sh-panel sh-upc" id="shUpc" hidden></section><section class="sh-panel sh-pins" id="shPins" hidden></section><section class="sh-panel" id="shAlmost" hidden></section><section class="sh-panel sh-rels" id="shRels"></section><section class="sh-panel sh-fact" id="shFAct" hidden></section></div></div>
    ${shelves.map(sect).join("")}
    <div class="sh-addshelf"><button class="sh-btn ghost" id="shAdd">${I.plus}Add shelf</button></div></div>`;
  drawCont($("#shCont"), contCandidates(L, H));
  drawFeed($("#shFeed"));
  drawReleases($("#shRels"));
  if (S.settings.friends?.enabled !== false) drawFriendActivity($("#shFAct"));
  drawPins($("#shPins"), H.pins || []);
  drawUpcoming($("#shUpc"));
  drawAlmost($("#shAlmost"), P.almostThere(L.games));
  $$("[data-scroll]", main).forEach(b => b.onclick = () => {
    const row = b.closest(".sh-shelf").querySelector(".sh-shelf-row"); row.scrollBy({ left: +b.dataset.scroll * row.clientWidth * .8, behavior: "smooth" });
  });
  const save = list => { P.setSetting("shelves", list); S.settings.shelves = list; pHome(main); };
  $$("[data-rm]", main).forEach(b => b.onclick = () => save(shelves.filter((_, i) => i !== +b.dataset.rm)));
  $$("[data-up]", main).forEach(b => b.onclick = () => { const i = +b.dataset.up, l = [...shelves]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; save(l); });
  $("#shAdd").onclick = e => {
    const have = new Set(shelves.map(s => s.type === "genre" ? "genre:" + s.genre : s.type === "collection" ? "collection:" + s.id : s.type));
    const items = [{ header: "Add a shelf" }, ...ADDABLE.filter(t => !have.has(t)).map(t => ({ label: P.SHELVES[t].title, on: () => save([...shelves, { type: t }]) }))];
    const genres = L.genres.map(([g]) => g).filter(g => !have.has("genre:" + g)).slice(0, 14);
    if (genres.length) items.push({ sep: true }, { header: "Genre" }, ...genres.map(g => ({ label: g, on: () => save([...shelves, { type: "genre", genre: g }]) })));
    const colls = (L.collections || []).filter(c => !c.dynamic && !have.has("collection:" + c.id));
    if (colls.length) items.push({ sep: true }, { header: "Your Steam collections" }, ...colls.map(c => ({ label: c.name, hint: P.plural(c.appids.length, "game"), on: () => save([...shelves, { type: "collection", id: c.id, name: c.name }]) })));
    menu(e.currentTarget, items, { cls: "tall" });
  };
}

/* Home: games with only a few achievements left. */
function drawAlmost(el, games) {
  el.hidden = !games.length || S.settings.home_almost === false;
  if (el.hidden) return;
  el.innerHTML = `<header><h3>Almost there</h3></header>
    ${games.slice(0, 5).map(g => `<a class="sh-upc-r sh-alm" href="#/game/${g.appid}">${P.img(g, "icon", { cls: "sh-alm-i", fallback: "letter" })}
      <div><b>${esc(g.name)}</b><span>${g.left} of ${g.total_ach} left${g.rarest_pct != null ? ` · rarest ${g.rarest_pct}%` : ""}</span></div>${diffTag(g)}</a>`).join("")}`;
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
  const draw = (events = []) => {
    const now = Date.now() / 1000;
    const dls = C.deadlines.filter(d => !d.done && !d.met && P.daysUntil(d.date) >= 0 && P.daysUntil(d.date) <= 21);
    const evs = events.filter(e => e.end > now && e.start < now + 7 * 86400).slice(0, 4);
    const next = C.forecast.games.find(x => x.date);
    el.hidden = !dls.length && !evs.length;
    if (el.hidden) return;
    el.innerHTML = `<header><h3>Coming up</h3><a class="sh-link" href="#/calendar">Calendar</a></header>
      ${dls.map(d => `<button class="sh-upc-r" data-dl="${esc(d.id)}"><i class="sh-upc-i dl">${I.flag}</i><div><b>${esc(dlWhat(d))}</b><span>${d.ach ? esc(d.game) + " · " : ""}${esc(dlWhen(d.date))}</span></div></button>`).join("")}
      ${evs.map(e => `<a class="sh-upc-r" href="${esc(inSteam(e.url))}"><i class="sh-upc-i ev">${I.event}</i><div><b>${esc(e.title)}</b><span>${esc(e.game)} · ${esc(evWhen(e))}${e.seasonal ? ` · ${P.plural(e.seasonal, "seasonal achievement")} left` : ""}</span></div></a>`).join("")}
      ${next ? `<a class="sh-upc-r" href="#/game/${next.appid}"><i class="sh-upc-i fc">${I.trophy}</i><div><b>${esc(next.name)}</b><span>Your next 100%, ${esc(P.fcWhen(next.date))}</span></div></a>` : ""}`;
    $$("[data-dl]", el).forEach(b => b.onclick = () => editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)));
  };
  draw();
  P.data.calendarEvents().then(r => { if (el.isConnected) draw(r.items || []); }).catch(() => {});
}
