/* Couch: profiles, yours and your friends'. Shelf builds the pages, here their parts go under tabs at the top.
   Tabs change the address without a step in the history, so B leaves the profile. */
import { pFriend, pPlayer } from "../shelf/pages/friends.js";
import { pMe } from "../shelf/pages/me.js";
import { pPopped } from "../shelf/pages/popped.js";
import { ME_TABS } from "../shelf/shared.js";
import { bumpers } from "./home.js";
import { setPage, slide } from "./frame.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const POPPED_TABS = [["", "Overview"], ["challenges", "Challenges"], ["badges", "Badges"], ["timeline", "Timeline"], ["records", "Records"], ["stats", "Stats"]];
let turn = 0;

/* The tab bar. extra: what goes at the right of it. */
function tabBar(tabs, on, open, extra) {
  const bar = document.createElement("header");
  bar.className = "cx-snav cx-pnav";
  bar.innerHTML = `<nav class="cx-tabs pad-skip"><i class="lb"></i>${tabs.map(([id, l]) => `<button data-t="${id}" class="${id === on ? "on" : ""}">${esc(l)}</button>`).join("")}<i class="rb"></i></nav>`;
  if (extra) bar.append(extra);
  bumpers($(".cx-tabs", bar));
  $$("[data-t]", bar).forEach(b => b.onclick = () => { if (!b.classList.contains("on")) open(b.dataset.t); });
  return bar;
}
const step = (tabs, from, to) => tabs.findIndex(t => t[0] === to) - tabs.findIndex(t => t[0] === from);
/* Steam or Popped, at the right of the tabs. */
function wireSwitch(sw, main) {
  $$("a", sw).forEach(a => a.onclick = e => {
    e.preventDefault();
    if (a.classList.contains("on")) return;
    const path = a.getAttribute("href").replace("#/", "");
    P.moveRoute(path); main.scrollTop = 0;
    path === "popped" ? cPopped(main, "", 1) : cMe(main, "", -1);
  });
  return sw;
}

export async function cMe(main, arg, by = 0) {
  const mine = ++turn, tab = (arg || "").split("/")[0], bg = $("#spBg", main);
  await pMe(main, arg);
  const sp = $(".sh-mepage > .sp", main);
  if (mine !== turn || !sp) return;
  $(".sp-tabs", sp).remove();
  main.prepend(tabBar(ME_TABS, tab, to => { P.moveRoute("me" + (to && "/" + to)); main.scrollTop = 0; cMe(main, to, step(ME_TABS, tab, to)); }, wireSwitch($(".sp-switch", sp), main)));
  if (tab) $(".sp-head", sp).hidden = true;
  slide($(".sp-wrap", sp), by);
  if (bg?.firstChild || bg?.style.backgroundImage) setTimeout(() => {   // The same background goes on, instead of starting over.
    const now = $("#spBg", sp); if (!now) return;
    now.replaceWith(bg); $("video", bg)?.play().catch(() => {});
  });
}
export async function cPopped(main, arg, by = 0) {
  const mine = ++turn, tab = (arg || "").split("/")[0];
  await pPopped(main, arg);
  const bar = $(".pp-bar", main), page = $(".pp-page", main);
  if (mine !== turn || !bar) return;
  main.prepend(tabBar(POPPED_TABS, tab, to => { P.moveRoute("popped" + (to && "/" + to)); main.scrollTop = 0; cPopped(main, to, step(POPPED_TABS, tab, to)); }, wireSwitch($(".sp-switch", bar), main)));
  if (tab) { $(".pp-card", page).remove(); bar.remove(); }
  else { $(".pp-tabs", bar).remove(); $("#ppBody", page).before(bar); }
  slide(page, by);
}

/* Someone else's profile. */
export async function cFriend(main, sid) { await pFriend(main, sid); if (main.isConnected) friendTabs(main); }
export async function cPlayer(main, q) { await pPlayer(main, q); if (main.isConnected && P.route.name === "player") friendTabs(main); }
function friendTabs(main) {
  const sp = $(".sh-friend > .sp", main); if (!sp) return;   // You left, or there's no such profile.
  const box = $(".sp-main", sp), side = $(".sp-side", sp), cols = $(".sp-cols", sp), has = s => $(s, box)?.closest(".sp-sec, .sh-empty");
  const name = $(".sp-id h1", sp).textContent;
  const TABS = [["over", "Overview", [has(".sh-empty"), has(".sh-vs"), ...$$(".sp-show", box)]], ["act", "Activity", [has("#spRecentF"), has(".sh-fp-feed")]],
    ["games", "Shared games", [has("#spCoop"), has("#shFpGames")]], ["comments", "Comments", [has("#spComments")]]]
    .map(([id, l, parts]) => [id, l, [...new Set(parts.filter(Boolean))]]).filter(t => t[2].length);
  const panes = TABS.map(([id, , parts]) => { const d = document.createElement("div"); d.dataset.p = id; d.append(...parts); return d; });
  box.append(...panes);
  let on = "";
  const open = to => {
    slide($(".sp-wrap", sp), on ? step(TABS, on, to) : 0); on = to; main.scrollTop = 0;
    panes.forEach(p => { p.hidden = p.dataset.p !== to; });
    $(".sp-head", sp).hidden = side.hidden = to !== "over"; cols.classList.toggle("full", to !== "over");
    $$("[data-t]", bar).forEach(b => b.classList.toggle("on", b.dataset.t === to));
  };
  const bar = tabBar(TABS, "over", open);
  main.prepend(bar); open("over");
  const title = () => setPage(name, false);
  title(); main._back = title;
}
