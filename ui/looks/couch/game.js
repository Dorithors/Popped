/* Couch: a game's page. Its art on top, then Play with your numbers, and tabs. */
import { drawGameCards } from "../shelf/cards.js";
import { openAch } from "../shelf/dialogs.js";
import { drawGuide } from "../shelf/guide.js";
import { playItem } from "../shelf/menus.js";
import { drawFriends, drawGameForecast, drawGameSessions, drawGameShots, drawGameTime, drawGoalChip, drawGx, drawPlan, moreItems, myTags, playBtn, progBar, statusBtn, wireMine, wirePlay } from "../shelf/pages/game.js";
import { statusItems } from "../shelf/backlog.js";
import { diffTag, I, menu, pctBar, spoiler } from "../shelf/shared.js";
import { tagMenuItems } from "../shelf/tags.js";
import { bumpers } from "./home.js";
import { slide } from "./frame.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

let tab = "ach", sort = P.kept("couch.achSort", "easy"), now = null, setId = null;
const SORTS = { easy: ["Easiest first", (a, b) => (b.pct ?? -1) - (a.pct ?? -1)], rare: ["Rarest first", (a, b) => (a.pct ?? 101) - (b.pct ?? 101)], recent: ["Newest unlock", (a, b) => (b.t || 0) - (a.t || 0)], name: ["Name", (a, b) => a.name.localeCompare(b.name)] };
if (!Object.hasOwn(SORTS, sort)) sort = "easy";

export async function cGame(main, arg) {
  const [g] = await Promise.all([P.data.game(+arg), P.data.lib().catch(() => null)]);
  if (!g) { history.replaceState(null, "", `#/app/${+arg}`); return P.rerender(); }   // Not yours: the store page.
  if (!main.isConnected) return;   // You left while it loaded: the menu belongs to the page you're on.
  if (now?.appid !== g.appid) setId = null;
  now = g;
  const tabs = [...(g.no_ach ? [] : [["ach", "Achievements"], ["plan", "Hunt plan"]]), ["guides", "Guides"], ["news", "News"], ["mine", "Your stuff"]];
  if (P.pendingPlan?.plan.appid === g.appid) tab = "plan";
  if (!tabs.some(([id]) => id === tab)) tab = tabs[0][0];
  const stat = (label, html) => `<div class="cx-stat"><label>${label}</label>${html}</div>`;
  main.innerHTML = `<div class="cx-game ${g.done ? "won" : ""}">
    <div class="cx-hero">${P.img(g, "hero", { fallback: "header", alt: "" })}<div class="cx-logo">${P.img(g, "logo", { fallback: "text", alt: g.name })}</div></div>
    <div class="cx-play">${playBtn(g)}
      ${g.no_ach ? "" : stat("Achievements", `<b>${g.unlocked} of ${g.total_ach}</b>${pctBar(g.pct, g.done ? "gold" : "")}`)}
      ${g.no_ach ? "" : g.done ? stat("Finished", `<b class="gold">100%</b>`) : stat("Difficulty", `<b>${diffTag(g)}</b>`)}
      ${!g.no_ach && !g.done && g.est_left_h != null ? stat("Time left", `<b>${P.fmtH(g.est_left_h)}</b>`) : ""}
      ${stat("Play time", `<b>${P.hrs(g.playtime_h)}</b>`)}${stat("Last played", `<b>${g.last_played ? P.fmtDate(g.last_played) : "Never"}</b>`)}
      <span class="cx-sp"></span>${statusBtn(g)}<button class="sh-ico big" id="cxMore" title="Options">${I.gear}</button></div>
    <nav class="cx-tabs pad-skip"><i class="lb"></i>${tabs.map(([id, l]) => `<button data-t="${id}">${l}</button>`).join("")}<i class="rb"></i></nav>
    <div class="cx-gbody" id="cxG"></div></div>`;
  const nav = $(".cx-tabs", main), box = $("#cxG", main);
  bumpers(nav); wirePlay(g);
  $("#cxMore", main).onclick = e => gameMenu(e.currentTarget);
  $("#shTrack", main).onclick = e => menu(e.currentTarget, statusItems(g), { align: "right" });
  const draw = () => {
    $$("[data-t]", nav).forEach(b => b.classList.toggle("on", b.dataset.t === tab));
    BODY[tab](box, g);
  };
  $$("[data-t]", nav).forEach(b => b.onclick = () => {
    const at = x => tabs.findIndex(([id]) => id === x);
    slide(box, at(b.dataset.t) - at(tab)); tab = b.dataset.t; draw();
  });
  const down = () => { if (main.isConnected) $(".cx").classList.toggle("down", main.scrollTop > 60); };
  main.addEventListener("scroll", down, { passive: true });
  main._back = () => { now = g; down(); };
  draw();
}
/* The Menu button, or the gear. */
export function gameMenu(el) {
  const g = now; if (!g) return;
  menu(el, [playItem(g), { label: "Store page", on: () => P.go(`app/${g.appid}`) }, { sep: true }, ...statusItems(g), { sep: true }, ...tagMenuItems(g, { x: innerWidth / 2 - 130, y: 120 }), { sep: true }, ...moreItems(g)]);
}

function achCard(a) {
  const ico = a.achieved ? a.icon : a.icongray || a.icon, hide = spoiler(a);
  return `<button class="cx-ach ${a.achieved ? "got" : ""}" data-ach="${esc(a.api)}"><i style="${ico ? `background-image:url('${esc(P.cached(ico))}')${P.greyIcon(a)}` : ""}">${ico ? "" : a.achieved ? I.trophy : I.lock}</i>
    <span><b>${hide ? "Hidden achievement" : esc(a.name)}</b><small>${hide ? "Open it to see what it is" : esc(a.desc || (a.hidden ? "Hidden achievement" : ""))}</small>${progBar(a, "sm")}</span>
    <em>${a.pct == null ? "–" : a.pct + "%"}${a.achieved && a.t ? `<small>${P.fmtDate(a.t)}</small>` : ""}</em></button>`;
}
const BODY = {
  ach(box, g) {
    const pool = setId == null ? g.achievements : g.achievements.filter(a => a.set === setId), by = [...pool].sort(SORTS[sort][1]);
    const secs = [["Still to get", by.filter(a => !a.achieved && !a.skip)], ["Unlocked", by.filter(a => a.achieved)], ["Not hunting", by.filter(a => !a.achieved && a.skip)]].filter(x => x[1].length);
    const pick = (id, label, opts, val) => `<label class="cx-pick">${label}<select class="sh-select" id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    box.innerHTML = `<div class="cx-gtools"><div class="sh-goalchip" id="shGoalChip"></div><span class="cx-sp"></span>
        ${(g.set_list || []).length ? pick("cxSet", "Set", [["", "All of them"], ...g.set_list.map(s => [s.id, `${P.setName(s.name, P.realName(g))} (${s.unlocked}/${s.total})`])], setId ?? "") : ""}${pick("cxAchSort", "Sort by", Object.entries(SORTS).map(([k, [l]]) => [k, l]), sort)}</div>
      ${g.unobtainable_left ? `<div class="sh-unob">${I.danger}<div><b>${P.plural(g.unobtainable_left, "achievement")} can't be unlocked any more</b><span>Steam Hunters lists ${g.unobtainable_left === 1 ? "it" : "them"} as unobtainable, so a real 100% isn't possible.</span></div></div>` : ""}
      ${secs.map(([t, l]) => `<h2>${t} <em>· ${l.length}</em></h2><div class="cx-achs">${l.map(achCard).join("")}</div>`).join("")}`;
    $$("[data-ach]", box).forEach(b => b.onclick = () => openAch(g, b.dataset.ach));
    $("#cxAchSort", box).onchange = e => { sort = e.target.value; P.keep("couch.achSort", sort); BODY.ach(box, g); };
    const s = $("#cxSet", box); if (s) s.onchange = () => { setId = s.value === "" ? null : +s.value; BODY.ach(box, g); };
    drawGoalChip(g);
  },
  plan(box, g) { box.innerHTML = `<div class="cx-goalrow"><div class="sh-goalchip" id="shGoalChip"></div></div><div id="shAchList"></div>`; drawPlan(g); drawGoalChip(g); },
  guides(box, g) {
    box.innerHTML = `<div class="cx-two"><section class="sh-panel"><header><h3>Tips and videos</h3><div class="sh-tabs2"><button data-gx="tips">Guides</button><button data-gx="videos">Videos</button></div><button class="sh-ico" id="shGxRef" title="Reload">${I.refresh}</button></header><div id="shGx" class="sh-dim small">Loading…</div></section>
      ${g.no_ach ? "" : `<section class="sh-panel"><header><h3>Your guide</h3></header><div id="cxGuide"></div></section>`}</div>`;
    drawGx(g, false, "tips");
    if (!g.no_ach) drawGuide($("#cxGuide", box), g, { onAch: api => openAch(g, api) });
  },
  news(box, g) { box.innerHTML = `<section class="sh-panel cx-news"><header><h3>News</h3><button class="sh-ico" id="shGxRef" title="Reload">${I.refresh}</button></header><div id="shGx" class="sh-dim small">Loading…</div></section>`; drawGx(g, false, "news"); },
  mine(box, g) {
    box.innerHTML = `<div class="cx-mine">
      <section class="sh-panel sh-last" id="shLastS" hidden></section>
      <section class="sh-panel"><header><h3>Tags and score</h3></header>${myTags(g)}</section>
      <section class="sh-panel"><header><h3>Notes</h3></header><textarea class="sh-input sh-notes" id="shNote" rows="5" maxlength="100000" placeholder="Write a note…">${esc(g.note.text || "")}</textarea></section>
      ${g.no_ach ? "" : `<section class="sh-panel sh-time" id="shTimeP"></section><section class="sh-panel sh-fc-p" id="shFcP"></section>`}
      <section class="sh-panel sh-sess-p" id="shSessP" hidden></section><section class="sh-panel sh-shots-p" id="shShotsP" hidden></section><section class="sh-panel sh-crd-p" id="shCardsP" hidden></section>
      ${g.no_ach || !g.has_friends ? "" : `<section class="sh-panel" id="shFrPanel"><header><h3>Friends</h3></header><div id="shFrMini"></div><div id="shFrList" class="sh-dim">Loading…</div></section><section class="sh-panel" id="shCoop" hidden></section>`}</div>`;
    wireMine(g);
    $("#shTrack").onclick = e => menu(e.currentTarget, statusItems(g), { align: "right" });
    $("#shNote", box).oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working || []); };
    if (!g.no_ach) { drawGameTime(g); drawGameForecast(g); if (g.has_friends) drawFriends(g); }
    drawGameSessions(g); drawGameShots(g); drawGameCards($("#shCardsP", box), g);
  },
};
