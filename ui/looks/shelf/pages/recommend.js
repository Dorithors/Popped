/* Shelf: Recommended. Rows per game you played lately or loved: games you own to play next, and store games to buy. */
import { pConnect } from "./connect.js";
import { diffTag, I } from "../shared.js";
import { priceBox } from "./store.js";
import { achOnly } from "./storelists.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const TABS = [["play", "Play next"], ["buy", "Buy next"]];
const got = {};   // Answers for this visit of Popped, per tab.
P.on("changed", () => { delete got.play; });   // A game's status or progress changed.

const heading = r => r.kind === "loved"
  ? `From one of your favourites, <a href="#/game/${r.appid}">${esc(r.name)}</a> <em>${P.hrs(r.hours)} played</em>`
  : `Because you played <a href="#/game/${r.appid}">${esc(r.name)}</a> ${esc(r.when)}`;
const why = x => (x.why || []).length ? `<span class="sh-rc-why">${x.why.map(esc).join(" · ")}</span>` : "";
const skipBtn = x => `<button class="sh-rc-x pad-skip" data-skip="${x.appid}" title="Not interested" aria-label="Not interested in ${esc(x.name)}">${I.x}</button>`;

function playTile(x) {
  const time = x.est_left_h != null ? `≈ ${P.hrs(x.est_left_h)} to 100%` : x.playtime_h ? `${Math.floor(x.pct)}% done` : "Not started";
  return `<div class="sh-rc"><a class="sh-tile" href="#/game/${x.appid}" data-appid="${x.appid}" title="${esc(x.name)}">
      <div class="sh-tile-art">${P.img(x, "header", { fallback: "built", alt: x.name })}</div>
      <div class="sh-tile-t"><b>${esc(x.name)}</b><span class="sh-rc-ease">${diffTag(x)}<em>${time}</em></span>${why(x)}</div></a>${skipBtn(x)}</div>`;
}
function buyTile(x) {
  const sh = x.sh || {}, rate = sh.unobtainable ? null : sh.perfect_rate;
  const ease = sh.unobtainable ? `<span class="sh-rc-bad">Can't be 100%'d any more</span>`
    : rate != null ? `<span class="${rate >= 25 ? "sh-rc-easy" : ""}" title="${Math.round(rate)}% of hunters on Steam Hunters got 100%">${rate >= 25 ? `Easy 100% (${Math.round(rate)}%)` : `${Math.round(rate)}% got 100%`}</span>${sh.median_h ? `<em>≈ ${P.hrs(sh.median_h)}</em>` : ""}` : "";
  return `<div class="sh-rc"><a class="sh-tile" href="#/app/${x.appid}" title="${esc(x.name)}">
      <div class="sh-tile-art">${P.img(x, "header", { fallback: "built", alt: x.name })}${x.has_ach ? `<i class="sh-rc-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}</div>
      <div class="sh-tile-t"><b>${esc(x.name)}</b><span class="sh-rc-ease">${ease}</span><span class="sh-rc-buy">${why(x)}${priceBox(x)}</span></div></a>${skipBtn(x)}</div>`;
}

export async function pRecommend(main, arg) {
  if (!S.has_data) return pConnect(main);
  let tab = arg === "buy" ? "buy" : "play";
  const easy = () => P.kept("shelf.recEasy", false);
  main.innerHTML = `<div class="sh-page sh-recpage"><div class="sh-rec-head"><h1>Recommended</h1>
      <div class="sh-tabs2">${TABS.map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join("")}</div>
      <label class="sh-rec-sw"><span>Easy 100% first</span><label class="sh-tog"><input type="checkbox" id="shRecEasy" ${easy() ? "checked" : ""}><span></span></label></label></div>
    <p class="sh-dim sh-rec-lead"></p><div id="shRecRows"></div></div>`;
  const rowsEl = $("#shRecRows", main), lead = $(".sh-rec-lead", main);
  const here = () => P.route.name === "recommended" && rowsEl.isConnected;

  const draw = () => {
    const r = got[tab];
    $$("[data-tab]", main).forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    lead.textContent = tab === "play" ? "Games you own that are like what you've been playing. Click × on one you don't want to see here."
      : `Games on the Steam store like the ones you play, without games you own or wish for.${r?.sh ? " The 100% numbers come from Steam Hunters." : ""}`;
    if (!r) { rowsEl.innerHTML = `<div class="sh-dim">Loading…</div>`; return; }
    if (tab === "buy" && P.IS_WEB) { rowsEl.innerHTML = P.webNote("Store recommendations"); return; }
    if (r.error) { rowsEl.innerHTML = `<div class="sh-dim">${esc(r.error)}</div>`; return; }
    if (!r.rows.length) { rowsEl.innerHTML = `<div class="sh-empty-big">Play a few games for a while and recommendations show up here.</div>`; return; }
    const order = list => easy() ? [...list].sort((a, b) => a.ease - b.ease) : list;
    rowsEl.innerHTML = r.rows.map(row => `<section class="sh-shelf sh-rec-sec"><header><h2 class="sh-rec-h">${heading(row)}</h2>
        <div class="sh-shelf-tools"><button class="sh-ico" data-scroll="-1" title="Scroll left">${I.left}</button><button class="sh-ico" data-scroll="1" title="Scroll right">${I.right}</button></div></header>
        <div class="sh-shelf-row">${order(row.picks).map(tab === "play" ? playTile : buyTile).join("")}</div></section>`).join("")
      + (r.sh ? `<p class="sh-dim small">100% numbers: <a href="https://steamhunters.com" title="Opens in your browser">Steam Hunters</a></p>` : "");
    $$("[data-scroll]", rowsEl).forEach(b => b.onclick = () => {
      const row = b.closest(".sh-shelf").querySelector(".sh-shelf-row"); row.scrollBy({ left: +b.dataset.scroll * row.clientWidth * .8, behavior: "smooth" });
    });
    $$("[data-skip]", rowsEl).forEach(b => b.onclick = async e => {
      e.preventDefault();
      const id = +b.dataset.skip;
      await P.api.store_not_interested(id, true).catch(() => null);
      for (const t of Object.values(got)) for (const row of t?.rows || []) row.picks = row.picks.filter(x => x.appid !== id);
      for (const t of Object.values(got)) if (t?.rows) t.rows = t.rows.filter(row => row.picks.length);
      draw();
      P.toast("Got it, you won't see that one here.");
    });
  };
  const load = async () => {
    const t = tab;
    if (!got[t]) {
      draw();
      got[t] = await (t === "play" ? P.api.recommend_play() : P.api.recommend_buy(achOnly())).catch(() => ({ rows: [], error: "Something went wrong when loading recommendations." }));
    }
    if (here() && tab === t) draw();
  };
  $$("[data-tab]", main).forEach(b => b.onclick = () => { tab = b.dataset.tab; history.replaceState(null, "", `#/recommended${tab === "buy" ? "/buy" : ""}`); load(); });
  $("#shRecEasy", main).onchange = e => { P.keep("shelf.recEasy", e.target.checked); draw(); };
  await load();
}
