/* Shelf: the friends list and friend profiles. */
import { pConnect } from "./connect.js";
import { drawCoopFriend } from "./coop.js";
import { drawShUser, spFill, spShell } from "./profile.js";
import { av, I, pctBar, stateCls, vsBar } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

let frQ = "", frSort = P.kept("shelf.friendSort", "status");
export async function pFriends(main) {
  if (!S.has_data) return pConnect(main);
  main.innerHTML = `<div class="sh-page"><div class="sh-lib-head"><h2>Friends <span class="sh-count" id="shFCnt"></span></h2>
      <label class="sh-fsearch">${I.search}<input id="shFrQ" placeholder="Search friends" value="${esc(frQ)}"></label>
      <label class="sh-sortby">Sort by <select class="sh-select" id="shFrSort">${[["status", "Status"], ["rank", "Average completion"], ["lead", "Your lead"], ["shared", "Shared games"], ["name", "Name"]]
        .map(([k, l]) => `<option value="${k}" ${frSort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <a class="sh-btn ghost" href="#/coop">Co-op finder</a><a class="sh-btn ghost" href="#/challenges">${I.trophy}Challenges</a><button class="sh-btn ghost" id="shFRef">${I.refresh}Refresh friends</button></div>
    <div class="sh-fmeta-row"><div class="sh-dim small sh-fmeta" id="shFMeta"></div>${lookupBox()}</div><div id="shFBody" class="sh-dim">Loading…</div></div>`;
  wireLookup(main);
  let L = null;
  const draw = () => {
    const body = $("#shFBody"); if (!body || !L) return;
    const q = frQ.toLowerCase();
    let list = L.friends.filter(f => !q || f.name.toLowerCase().includes(q));
    const avg = f => f.them?.avg ?? -1, lead = f => f.them ? f.you.avg - f.them.avg : -999;
    const by = { rank: (a, b) => avg(b) - avg(a), lead: (a, b) => lead(b) - lead(a), shared: (a, b) => (b.shared ?? -1) - (a.shared ?? -1),
      name: (a, b) => a.name.localeCompare(b.name), status: (a, b) => (b.lastlogoff || 0) - (a.lastlogoff || 0) }[frSort];
    list = [...list].sort(by);
    $("#shFCnt").textContent = `(${L.friends.length})`;
    const card = f => `<a class="sh-fcard ${stateCls(f)}" href="#/friend/${f.steamid}">
      <div class="sh-fcard-h">${av(f, "lg")}<div><b>${esc(f.name)}</b><span class="sh-pres ${stateCls(f)}">${esc(P.presence(f))}</span></div>
        ${f.them ? (lead(f) > .5 ? `<em class="sh-lead">You lead +${Math.round(lead(f))}%</em>` : lead(f) < -.5 ? `<em class="sh-trail">Behind ${Math.round(lead(f))}%</em>` : `<em class="sh-dim">Tied</em>`) : ""}</div>
      ${f.them ? `<div class="sh-vs-key"><span class="them">${esc(f.name)}</span><span class="you">You</span></div>
        ${vsBar("Average completion", f.them.avg, f.you.avg, v => v + "%", 100)}
        ${vsBar("Perfect games", f.them.perfect, f.you.perfect)}
        ${vsBar("Achievements", f.them.achievements, f.you.achievements, v => P.nf.format(v))}
        <div class="sh-fcard-f">${P.plural(f.them.games, "shared game")} compared</div>`
      : `<div class="sh-fcard-none">${f.private ? "Their game details are private." : "Open their profile to compare."}</div>`}</a>`;
    const groups = frSort === "status"
      ? [["In-game", list.filter(f => f.state === "ingame")], ["Online", list.filter(f => f.state !== "ingame" && f.state !== "offline")], ["Offline", list.filter(f => f.state === "offline")]]
      : [["", list]];
    body.className = "";
    body.innerHTML = groups.filter(([, l]) => l.length).map(([h, l]) => `${h ? `<h3 class="sh-fgrp-h">${h} <span class="sh-count">(${l.length})</span></h3>` : ""}<div class="sh-fcards">${l.map(card).join("")}</div>`).join("")
      || `<div class="sh-empty">${q ? "No friends match." : "No friends loaded yet."}</div>`;
  };
  const load = async force => {
    const st = (await P.api.status()).friends;
    const btn = $("#shFRef"); if (!btn) return;
    btn.disabled = st.running; btn.innerHTML = `${I.refresh}${st.running ? `Loading ${st.done}/${st.total}…` : "Refresh friends"}`;
    L = await P.data.friendsList(force);
    if (P.route.name !== "friends") return;
    $("#shFMeta").textContent = L.friends.length ? `Status updates every few minutes. Comparisons use up to ${S.settings.friends?.max_shared_games ?? 40} shared games and were loaded ${P.ago(L.refreshed_at)}.` : "";
    if (!L.friends.length) { $("#shFBody").innerHTML = `<div class="sh-empty">${st.error ? esc(st.error) : st.running ? "Loading your friends…" : "No friends loaded yet. Press Refresh friends. You can only compare friends with public game details."}</div>`; }
    else draw();
    if (st.running) setTimeout(() => P.route.name === "friends" && load(true), 1500);
  };
  $("#shFrQ").oninput = P.debounce(e => { frQ = e.target.value.trim(); draw(); }, 80);
  $("#shFrSort").onchange = e => { frSort = e.target.value; P.keep("shelf.friendSort", frSort); draw(); };
  $("#shFRef").onclick = async () => { await P.api.refresh_friends(); P.invalidate(); setTimeout(() => load(true), 300); };
  load(false);
}

let frGames = "all";
export async function pPlayer(main, q) {
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page">${P.webNote("Looking up Steam profiles")}</div>`; return; }
  main.innerHTML = `<div class="sh-page sh-friend"><div class="sh-dim">Looking up this Steam profile…</div></div>`;
  const x = await P.data.playerProfile(q);
  if (P.route.name !== "player" || P.route.arg !== q) return;
  if (x.redirect) { history.replaceState(null, "", x.redirect); return P.rerender(); }
  if (x.error) { $(".sh-friend", main).innerHTML = `<div class="sh-empty">${esc(x.error)}</div>${lookupBox(q)}`; wireLookup(main); return; }
  return pFriend(main, x.steamid, x, q);
}
const lookupBox = (v = "") => `<form class="sh-lookup" id="shLookup"><label class="sh-fsearch">${I.search}<input name="q" placeholder="Look up a Steam profile by link, name or SteamID64" value="${esc(v)}"></label><button class="sh-btn ghost small">Look up</button></form>`;
function wireLookup(root) {
  const f = $("#shLookup", root); if (!f) return;
  f.onsubmit = e => { e.preventDefault(); const v = f.q.value.trim(); if (v) P.go(`player/${encodeURIComponent(v)}`); };
}
export async function pFriend(main, sid, preloaded, query) {
  if (!preloaded) main.innerHTML = `<div class="sh-friend"><div class="sh-page sh-dim">Loading this friend…</div></div>`;
  const x = preloaded || await P.data.friendProfile(sid);
  if (preloaded ? P.route.name !== "player" : (P.route.name !== "friend" || P.route.arg !== sid)) return;
  const el = $(".sh-friend", main);
  if (!x) { el.innerHTML = `<div class="sh-empty">This friend isn't in your friends list. Refresh friends and try again.</div>`; return; }
  const p = x.presence, me = x.me || {};
  const gameLink = (appid, owned) => `#/${owned ? "game" : "app"}/${appid}`;
  const ico = (u, cls = "") => `<i class="sh-ficon ${cls}" style="${u ? `background-image:url('${esc(P.cached(u))}')` : ""}">${u ? "" : I.trophy}</i>`;
  const inLib = id => S.lib?.games?.some(g => g.appid === id);
  el.innerHTML = spShell({
    name: p.name, avatar: p.avatar_full || p.avatar, level: x.level, state: stateCls(p),
    actions: `${p.url ? `<a class="sh-btn ghost small" href="steam://openurl/${esc(p.url)}">${I.ext}Steam profile</a>` : ""}<button class="sh-ico" id="shFpRef" title="Reload">${I.refresh}</button>`,
    main: `${x.private ? `<div class="sh-empty">${esc(p.name)}'s game details are private, so there's nothing to compare.</div>` : `
      <section class="sp-sec"><h3>You and ${esc(p.name)} <span class="sh-count">${x.shared.length} games in common</span></h3>
        <div class="sh-vs-key"><span class="them">${esc(p.name)}</span><span class="you">${esc(me.name || "You")}</span></div>
        ${vsBar("Average completion (shared games)", x.them.avg, x.you.avg, v => v + "%", 100)}
        ${vsBar("Perfect games", x.them.perfect, x.you.perfect)}
        ${vsBar("Achievements", x.them.achievements, x.you.achievements, v => P.nf.format(v))}</section>
      ${x.stranger ? "" : `<section class="sp-sec" id="spCoop" hidden></section>`}
      ${x.rarest.length ? `<section class="sp-sec sp-show"><h3>Achievement showcase <span class="sh-count">rarest in games you share</span></h3><div class="sh-fp-rare">${x.rarest.map(r => `<a href="#/game/${r.appid}" title="${esc(r.name)} · ${esc(r.game)} · ${r.pct}%">${ico(r.icon, "lg")}<em>${r.pct}%</em></a>`).join("")}</div></section>` : ""}
      ${x.perfect.length ? `<section class="sp-sec sp-show"><h3>Perfect games <span class="sh-count">(${x.perfect.length}, shared)</span></h3><div class="sh-fp-perf">${x.perfect.slice(0, 12).map(g => `<a href="#/game/${g.appid}" title="${esc(g.name)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`).join("")}</div></section>` : ""}
      <section class="sp-sec" id="spRecentF"><h3>Recent activity</h3>${x.recent.length ? "" : `<div class="sh-dim small">Nothing played in the past two weeks.</div>`}</section>
      ${x.unlocks.length ? `<section class="sp-sec"><h3>Latest unlocks</h3><div class="sh-fp-feed">${x.unlocks.slice(0, 12).map(u => `<a class="sh-fp-un" href="${gameLink(u.appid, u.owned)}">
          ${ico(u.icon || u.game_icon)}<div><b>${esc(u.name)}</b><span>${esc(u.game)}${u.pct != null ? ` · ${u.pct}% of players` : ""}</span></div><em>${P.ago(u.t)}</em></a>`).join("")}</div></section>` : ""}
      <section class="sp-sec"><header class="sh-fp-gh"><h3>Shared games <span class="sh-count">(${x.shared.length})</span></h3>
        <div class="sh-tabs2">${[["all", "All"], ["ahead", "They're ahead"], ["behind", "You're ahead"], ["both", "Both started"]].map(([k, l]) => `<button data-fg="${k}" class="${frGames === k ? "on" : ""}">${l}</button>`).join("")}</div></header>
        <div class="sh-vs-key"><span class="them">${esc(p.name)}</span><span class="you">${esc(me.name || "You")}</span></div>
        <div id="shFpGames"></div></section>`}
      <section class="sp-sec" id="spComments"></section>`,
    side: `<div class="sp-box sp-status ${stateCls(p)}"><b class="sh-pres ${stateCls(p)}">${esc(P.presence(p))}</b>${p.state === "ingame" && p.game ? `<a class="sh-link" href="${gameLink(p.game.appid, inLib(p.game.appid))}">${esc(p.game.name || "View game")}</a>` : ""}
        <span class="sh-dim small">${x.stranger ? "Not on your friends list · " : ""}${p.created ? `Member since ${new Date(p.created * 1000).getFullYear()}` : ""}${x.owned_count ? ` · ${P.plural(x.owned_count, "game")}` : ""}</span></div>
      <div class="sp-box sp-shu" id="spShu" hidden></div>`,
  });
  drawShUser($("#spShu", el), sid, p.name);
  if (!x.private) drawCoopFriend($("#spCoop", el), sid);
  // Their recent activity.
  const ra = $("#spRecentF", el);
  if (ra && x.recent.length) ra.innerHTML = `<h3>Recent activity <span class="sh-count">${P.hrs(x.recent.reduce((t, r) => t + (r.hours_2w || 0), 0))} past 2 weeks</span></h3>` + x.recent.map(g => `<div class="sp-ra">
      <a class="sp-ra-img" href="${gameLink(g.appid, g.owned)}">${P.img({ appid: g.appid, name: g.name }, "header", { alt: g.name, fallback: "built" })}</a>
      <div class="sp-ra-t"><div class="sp-ra-top"><a href="${gameLink(g.appid, g.owned)}"><b>${esc(g.name)}</b></a><span>${P.hrs(g.hours)} on record · ${P.hrs(g.hours_2w)} past 2 weeks</span></div>
        ${g.total ? `<div class="sp-ra-ach"><span>Achievement progress <b>${g.unlocked}</b> of ${g.total}</span>${pctBar(100 * g.unlocked / g.total, g.unlocked >= g.total ? "gold" : "")}</div>` : ""}</div></div>`).join("");
  spFill(el, sid);
  const drawGames = () => {
    const box = $("#shFpGames"); if (!box) return;
    $$("[data-fg]").forEach(b => b.classList.toggle("on", b.dataset.fg === frGames));
    const pc = (n, t) => t ? 100 * n / t : 0;
    const list = x.shared.filter(g => frGames === "all" || (frGames === "ahead" ? (g.them ?? 0) > g.you : frGames === "behind" ? g.you > (g.them ?? 0) : g.you && g.them));
    box.innerHTML = list.map(g => `<a class="sh-fp-row" href="#/game/${g.appid}">${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}<b>${esc(g.name)}</b>
        <div class="sh-fp-bars"><div class="them">${pctBar(pc(g.them ?? 0, g.total), (g.them ?? 0) >= g.total ? "gold" : "")}<em>${g.them == null ? "?" : g.them}/${g.total}</em></div>
        <div class="you">${pctBar(pc(g.you, g.total), g.you >= g.total ? "gold" : "")}<em>${g.you}/${g.total}</em></div></div></a>`).join("")
      || `<div class="sh-dim small">No games here.</div>`;
  };
  $$("[data-fg]").forEach(b => b.onclick = () => { frGames = b.dataset.fg; drawGames(); });
  $("#shFpRef").onclick = async () => { el.innerHTML = `<div class="sh-dim">Reloading…</div>`; await (preloaded ? P.data.playerProfile(query, true) : P.data.friendProfile(sid, true)); P.rerender(); };
  drawGames();
}
