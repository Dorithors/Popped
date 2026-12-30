/* Shelf: the title row, top bar and left game list. */
import { updateDownloadsPage } from "./pages/downloads.js";
import { wireEggs } from "./eggs.js";
import { wireMenus } from "./menus.js";
import { libDraw } from "./pages/library.js";
import { inOrder, isOn, openPanel, readLayout, saveLayout, sortable } from "./layout.js";
import { dropAt, KINDS } from "./backlog.js";
import { views, viewGames } from "./views.js";
import { closeMenu, I, menu, openMenu, pctBar } from "./shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* Top tabs. off: hidden until you turn it on. */
const TABS = [{ id: "home", label: "Home" }, { id: "store", label: "Store" }, { id: "library", label: "Library" }, { id: "retro", label: "Retro", when: () => P.retroOn() }, { id: "wishlist", label: "Wishlist" },
  { id: "friends", label: "Friends" }, { id: "backlog", label: "Backlog", off: true }, { id: "recommended", label: "Recommended", off: true }, { id: "calendar", label: "Calendar", off: true }, { id: "challenges", label: "Challenges", off: true },
  { id: "next", label: "What next", off: true }, { id: "downloads", label: "Downloads", off: true }];
const tabsNow = () => TABS.filter(t => !t.when || t.when());
const TABS_KEY = "shelf.tabs", SIDE_KEY = "shelf.side";
let shownTabs = [];
function drawTabs() {
  const L = readLayout(TABS_KEY), tabs = inOrder(tabsNow(), L.order).filter(t => isOn(t, L));
  $$(".sh-tabs a").forEach(a => a.remove());
  $("#shMe").insertAdjacentHTML("beforebegin", tabs.map(t => `<a href="#/${t.id}" data-tab="${t.id}">${esc(L.names[t.id] || t.label)}</a>`).join(""));
  shownTabs = tabs.map(t => t.id);
  markTabs(P.route.name);
}
export function markTabs(page) {
  const has = t => shownTabs.includes(t);
  const tab = has(page) ? page : page === "game" ? "library" : page === "app" ? "store" : ["friend", "player", "challenges", "coop"].includes(page) ? "friends" : page;
  $$(".sh-tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === tab));
  $(".sh-tabs a.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
export function customizeTabs(id) {
  const p = openPanel($(".sh-tabs"), { key: TABS_KEY, title: "Tabs", hint: "Drag to reorder, type to rename.", names: true, atLeast: 1, items: tabsNow, changed: drawTabs });
  if (id) $(`[data-id="${id}"] input`, p)?.focus();
}
function wireTabs() {
  P.on("settings", () => { if (shownTabs.includes("retro") !== P.retroOn()) drawTabs(); });   // RetroAchievements was connected or not any more.
  new ResizeObserver(() => $("#shMe").classList.toggle("over", $(".sh-tabs").scrollWidth > $(".sh-tabs").clientWidth)).observe($(".sh-tabs"));
  $(".sh-tabs").onwheel = e => { $(".sh-tabs").scrollLeft += e.deltaY; };   // More tabs than fit.
  $(".sh-tabs").oncontextmenu = e => {
    e.preventDefault();
    const id = e.target.closest("a")?.dataset.tab, t = TABS.find(x => x.id === id);
    menu($(".sh-tabs"), [
      ...(t ? [{ label: "Rename…", on: () => setTimeout(() => customizeTabs(id), 0) },
        ...(shownTabs.length > 1 ? [{ label: "Hide", on: () => { const L = readLayout(TABS_KEY); if (t.off) delete L.on[id]; else L.on[id] = false; saveLayout(TABS_KEY, L); drawTabs(); } }] : []), { sep: true }] : []),
      { label: "Customize tabs…", on: () => setTimeout(() => customizeTabs(), 0) },
      ...(id === "home" ? [{ label: "Customize Home…", on: () => P.go("home/customize") }] : []),
    ], { at: { x: e.clientX, y: e.clientY } });
  };
}
export const side = { q: "", installed: localStorage.getItem("shelf.installedOnly") === "1", collapsed: new Set(JSON.parse(localStorage.getItem("shelf.collapsed") || "[]")),
  show: localStorage.getItem("shelf.show") || "ach", recent: localStorage.getItem("shelf.recent") === "1" };
/* Which games the left list and Library show. */
export const SHOW = [["ach", "Games with achievements"], ["all", "All games"], ["tracking", "Playing"], ["next", "Next"], ["hold", "On hold"], ["progress", "In progress"], ["new", "Not started"], ["dropped", "Dropped"], ["perfect", "Perfect"]];
if (!SHOW.some(([k]) => k === side.show)) side.show = "ach";
export const statusOf = g => g.no_ach ? "noach" : P.status(g);
export const STATUS_GROUPS = () => [...P.GROUPS, ["noach", "No achievements"]];
export function shownGames(L, { show, installed } = side) {
  const base = show === "all" ? [...L.games, ...(L.noach || [])] : L.games;
  return base.filter(g => (!show || show === "ach" || show === "all" || statusOf(g) === show) && (!installed || g.installed));
}
/* Today, Yesterday, This week, This month, then the month, then the year. */
export function recentLabel(t) {
  if (!t) return "Never played";
  const now = new Date(), day = 86400e3, start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), ms = t * 1000, d = new Date(ms);
  return ms >= start ? "Today" : ms >= start - day ? "Yesterday" : ms >= start - 6 * day ? "This week" : ms >= start - 29 * day ? "This month"
    : d.getFullYear() === now.getFullYear() ? d.toLocaleDateString(undefined, { month: "long" }) : String(d.getFullYear());
}

/* Title row: menus at the left, window buttons at the right. The empty part drags the window. */
const TITLE_MENUS = () => ({
  Popped: [
    { label: "Change look…", on: () => P.showPicker() },
    { label: "Switch account…", on: () => P.go("settings/accounts") },
    { label: "Settings", on: () => P.go("settings") },
    { sep: true },
    { label: "Refresh from Steam", hint: "F5", on: () => P.actions.refresh(false) },
    { label: "Full refresh", hint: "downloads everything again", on: () => P.actions.refresh(true) },
    ...(P.IS_APP ? [{ sep: true }, { label: S.full ? "Leave full screen" : "Full screen", hint: P.keyText("fullscreen"), on: () => P.fullScreen() }] : []),
    ...(S.frame === "custom" ? [{ sep: true },
      { label: "Hide to tray", on: () => P.api.close_choice("tray", false) },
      { label: "Exit", on: () => P.api.close_choice("quit", false) }] : []),
  ],
  Friends: [
    { label: "Co-op finder", on: () => P.go("coop") },
    { label: "Friend challenges", on: () => P.go("challenges") },
    { sep: true },
    { label: "Friends settings", on: () => P.go("settings/friends") },
  ],
  Games: [
    { label: "Your backlog", on: () => P.go("backlog") },
    { label: "Backlog roulette", on: () => P.go("backlog/spin") },
    { label: "Recommended for you", on: () => P.go("recommended") },
    { label: "What should I hunt next?", on: () => P.go("next") },
    { label: "Your guides", on: () => P.go("guides") },
    { label: "Calendar & deadlines", on: () => P.go("calendar") },
    { label: "In-game companion", on: async () => { const r = await P.api.companion("toggle"); if (r && !r.ok) P.toast(r.message); } },
    { sep: true },
    { label: "Open Steam downloads", on: () => P.actions.openUrl("steam://open/downloads") },
  ],
  Help: [
    { label: "Take the tour", on: () => P.tour?.start() },
    { label: "Keyboard shortcuts", hint: P.keyText("shortcuts"), on: () => P.showShortcuts() },
    { label: "Test an achievement popup", on: () => P.go("settings/popups") },
    { sep: true },
    { label: "What's new…", on: () => P.IS_WEB ? P.actions.openUrl("https://github.com/Dorithors/Popped/releases") : P.showWhatsNew() },
    { label: "Check for updates…", on: () => P.checkForUpdates() },
    { label: "Update settings", on: () => P.go("settings/updates") },
    { sep: true },
    { label: "Report a problem…", on: () => P.reportProblem() },
    { label: "About Popped", on: () => P.showAbout() },
  ],
});
function titleRow() {
  return `<div class="sh-title">
    <div class="sh-tedge" data-edge="top"></div><div class="sh-tedge l" data-edge="topleft"></div><div class="sh-tedge r" data-edge="topright"></div>
    <nav class="sh-tmenu">${Object.keys(TITLE_MENUS()).map(k => `<button data-tm="${k}">${k}</button>`).join("")}</nav>
    <div class="sh-wctl">${P.winButtons()}</div>
  </div>`;
}
function wireTitle() {
  const openTm = b => {
    menu(b, TITLE_MENUS()[b.dataset.tm], { cls: "sh-tm-menu" });
    b.classList.add("on");
  };
  $$(".sh-tmenu button").forEach(b => {
    b.onclick = () => { if (openMenu?.btn === b) closeMenu(); else openTm(b); };
    b.onmouseenter = () => { if (openMenu && openMenu.btn !== b && openMenu.btn.closest(".sh-tmenu")) openTm(b); };   // Like a menu bar.
  });
  P.wireWin($(".sh-wctl"));
  $$(".sh-tedge").forEach(el => el.onmousedown = e => { if (e.button === 0) { e.preventDefault(); P.win(el.dataset.edge); } });
}

export async function mount(root) {
  wireMenus(); wireEggs();
  root.innerHTML = `<div class="sh">
    ${titleRow()}
    <header class="sh-top">
      <div class="sh-navbtns"><button class="sh-ico" id="shBack" title="Back" disabled>${I.left}</button><button class="sh-ico" id="shFwd" title="Forward" disabled>${I.right}</button></div>
      <nav class="sh-tabs"><button class="sh-me" id="shMe"></button></nav>
      <div class="sh-top-r">
        <button class="sh-ico" id="shFind" title="Search everything">${I.search}</button>
        <button class="sh-session" id="shSession" hidden></button>
        <button class="sh-ico sh-lowres" id="shLowRes" hidden>${I.leaf}</button>
        <button class="sh-streak" id="shStreak" hidden></button>
        <div class="sh-sync" id="shSync"></div>
        <button class="sh-ico sh-bell" id="shBell" hidden>${I.bell}<b></b></button>
        <button class="sh-upd" id="shUpd" hidden>${I.download}<span>Update</span></button>
      </div>
    </header>
    <div class="sh-body">
      <aside class="sh-side">
        <a class="sh-homebtn" href="#/library">${I.home}<span>All games</span></a>
        <div class="sh-sidetools"><button class="sh-showbtn" id="shShow" title="Which games to show"><span id="shShowL"></span>${I.down}</button>
          <button class="sh-ico sh-sidetgl" id="shRecent" title="Sort by recent activity">${I.clock}</button>
          <button class="sh-ico sh-sidetgl sh-instbtn" id="shInstOnly" title="Show installed games only">${I.download}</button>
          <button class="sh-ico sh-sidetgl" id="shSideEd" title="Customize this list">${I.edit}</button></div>
        <div class="sh-search">${I.search}<input id="shQ" placeholder="Search" spellcheck="false"></div>
        <div class="sh-list" id="shList"></div>
      </aside>
      <main class="sh-main" id="shMain"></main>
    </div>
    <footer class="sh-foot"><a class="sh-foot-dl" id="shFootDl" href="#/downloads"></a></footer></div>`;
  wireTitle();
  drawTabs(); wireTabs();
  $("#shQ").oninput = P.debounce(e => { side.q = e.target.value.trim().toLowerCase(); drawSide(); }, 100);
  wireSideTools();
  $("#shMe").onclick = () => P.go("me");
  wireMeMenu();
  $("#shStreak").onclick = () => P.go("popped/stats");
  $("#shLowRes").onclick = () => P.go("settings/look");
  P.on("lowres", reason => {
    const b = $("#shLowRes"); b.hidden = !reason;
    b.title = (reason === "game" ? "Low-resource mode is on while your game runs" : "Low-resource mode is on")
      + ": background downloads wait, and animations and videos are off. Change it in Settings.";
  });
  $("#shBack").onclick = () => P.back();
  $("#shFwd").onclick = () => P.forward();
  $("#shFind").onclick = () => P.openSearch();
  const titles = () => { $("#shBack").title = "Back" + P.keyHint("back"); $("#shFwd").title = "Forward" + P.keyHint("forward"); $("#shFind").title = "Search everything" + P.keyHint("search"); };
  titles(); P.on("keys", titles);
  P.on("nav", n => { $("#shBack").disabled = !n.back; $("#shFwd").disabled = !n.forward; });
  const drawUpdate = v => { const b = $("#shUpd"); b.hidden = !v; b.title = `Popped ${v} is available. See what's new and update.`; };
  $("#shUpd").onclick = () => P.openUpdate();
  // Alerts you haven't seen yet. Gone once you've opened it.
  const bell = $("#shBell");
  P.on("status", st => { const n = st.alerts || 0; bell.hidden = !n; bell.title = P.plural(n, "new alert"); $("b", bell).textContent = n > 9 ? "9+" : n; });
  bell.onclick = async () => {
    const list = (await P.api.alerts()).history.filter(a => a.new).slice(0, 8);
    const m = menu(bell, `<div class="sh-alerts">${list.map(a => `<a class="sh-alert-r" href="${esc(a.route || "#/settings/alerts")}"><b>${esc(a.title)}</b><span>${esc(a.text)}</span><em>${P.ago(a.t)}</em></a>`).join("")}<a class="sh-alert-all" href="#/settings/alerts">All alerts</a></div>`, { cls: "sh-bellm", align: "right" });
    m.addEventListener("click", e => { if (e.target.closest("a")) closeMenu(); });
    await P.api.alerts_seen(); bell.hidden = true;
  };
  P.on("update", drawUpdate); drawUpdate(P.update);
  P.on("status", drawSync);
  P.on("status", st => drawDownloads(st.downloads || []));
  P.on("session", drawSession);
  P.on("play", sidePlay);
  P.on("changed", () => { sideChanged(); P.rerender(); });
  P.on("settings", () => { drawMe(); sideChanged(); });
  drawMe();
}
export function drawMe() {
  const p = S.player;
  $("#shMe").innerHTML = `<span class="sh-me-n">${esc(p?.name || "Connect")}</span>`;
  $("#shMe").classList.toggle("on", ["me", "popped"].includes(P.route.name));
}
/* Hover your name: your Steam profile or your Popped profile. A click opens the Steam one. */
function wireMeMenu() {
  const me = $("#shMe");
  let timer = 0;
  const open = () => {
    if (!S.has_data || document.querySelector(".sh-menu.sh-memenu")) return;
    const m = menu(me, [{ label: "Steam profile", on: () => P.go("me") }, { label: "Popped profile", on: () => P.go("popped") }, { label: "Challenges", on: () => P.go("popped/challenges") }, { label: "Timeline", on: () => P.go("popped/timeline") }, { label: "Records", on: () => P.go("popped/records") }]);
    m?.classList.add("sh-memenu");
    m?.addEventListener("mouseleave", () => { timer = setTimeout(closeMenu, 250); });
    m?.addEventListener("mouseenter", () => clearTimeout(timer));
  };
  me.addEventListener("mouseenter", () => { clearTimeout(timer); timer = setTimeout(open, 180); });
  me.addEventListener("mouseleave", () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.querySelector(".sh-memenu:hover")) closeMenu(); }, 250); });
}
export async function drawStreak() {
  if (!S.has_data) return;
  const h = await P.data.home();
  const s = h.streak, b = $("#shStreak");
  b.hidden = false;
  b.classList.toggle("off", !s.current);
  b.innerHTML = `${I.streak}<b>${s.current}</b>`;
  b.title = s.current ? `${P.plural(s.current, "day")} in a row with an unlock. Best: ${s.best}.` : `No unlock today yet. Best streak: ${s.best} days.`;
}
function drawSync(st) {
  const r = st.refresh, el = $("#shSync");
  if (r.running) {
    const pct = r.total ? Math.round(r.done / r.total * 100) : 4;
    el.innerHTML = `<div class="sh-sync-run" title="${esc(r.message || "")}"><span>${esc(r.stage)}${r.total ? ` ${r.done}/${r.total}` : "…"}</span>${pctBar(pct)}</div>`;
  } else {
    el.innerHTML = `${r.error ? `<span class="sh-sync-err" title="${esc(r.error)}">Refresh failed</span>` : ""}<button class="sh-ico" id="shRef" title="${S.refreshed_at ? "Synced " + P.ago(S.refreshed_at) + ". Refresh from Steam." : "Refresh from Steam"}">${I.refresh}</button>`;
    $("#shRef").onclick = () => P.actions.refresh(false);
  }
}
/* Steam downloads: the bar at the bottom and the speed of what's downloading. */
export let downloads = [];
const speeds = {};   // appid: [bytes done, seen at, bytes per second]
export const dlSpeed = appid => speeds[appid]?.[2] || 0;
function trackSpeed(list) {
  const now = Date.now() / 1000;
  for (const id of Object.keys(speeds)) if (!list.some(d => d.appid === +id && d.state === "downloading")) delete speeds[id];
  for (const d of list.filter(d => d.state === "downloading")) {
    const s = speeds[d.appid];
    if (!s || d.done < s[0]) speeds[d.appid] = [d.done, now, 0];
    else if (d.done > s[0]) {
      const v = (d.done - s[0]) / Math.max(1, now - s[1]);
      speeds[d.appid] = [d.done, now, s[2] ? s[2] * 0.6 + v * 0.4 : v];
    } else if (now - s[1] > 30) s[2] = 0;   // Steam stopped writing progress.
  }
}
/* What Steam downloads now, and how fast. */
export function takeDownloads(list) {
  downloads = list;
  trackSpeed(list);
  if (P.route.name === "downloads") updateDownloadsPage(list);
}
function drawDownloads(list) {
  takeDownloads(list);
  const b = $("#shFootDl"); if (!b) return;
  const act = list.find(d => d.state === "downloading") || list.find(d => d.state === "uninstalling");
  const more = list.filter(d => d !== act).length;
  const speed = act ? dlSpeed(act.appid) : 0;
  b.classList.toggle("active", !!act);
  b.innerHTML = act
    ? `${I.download}<span class="sh-foot-t"><b>${esc(act.name)}</b>${act.state === "uninstalling" ? "Uninstalling" : act.pct != null ? `${Math.floor(act.pct)}%` : "Downloading"}${speed ? ` · ${P.bytes(speed)}/s` : ""}</span>${act.pct != null ? pctBar(act.pct, "mini") : ""}${more ? `<span class="sh-foot-n">${more} more</span>` : ""}`
    : `${I.download}<span class="sh-foot-t">${list.length ? `${P.plural(list.length, "download")} waiting` : "Downloads"}</span>`;
  b.title = "Open Downloads";
}
let sessTick = null, sess = null;
let goalCelebrated = "";
/* The game that starts or runs, in the list on the left. */
function sidePlay() {
  $$(".sh-row-run").forEach(e => { e.closest(".sh-row").classList.remove("runs"); e.remove(); });
  for (const row of $$(".sh-row[data-appid]")) {
    const state = P.playState(row.dataset.appid); if (!state) continue;
    row.classList.add("runs");
    $(".sh-row-n", row).insertAdjacentHTML("afterend", `<span class="sh-row-run">${state === "launching" || state === "stopping" ? P.playText(row.dataset.appid) : "Running"}</span>`);
  }
}
function drawSession(s) {
  sess = s;
  const goal = s?.goal || [];
  const key = s ? `${s.appid}:${s.start}:${goal.map(x => x.api).join(",")}` : "";
  if (goal.length && goal.every(x => x.done) && goalCelebrated !== key) {
    goalCelebrated = key;
    P.toast(`Session goal complete: ${P.plural(goal.length, "achievement")} in ${s.name}`);
  }
  const b = $("#shSession");
  clearInterval(sessTick); sessTick = null;
  if (!s) { b.hidden = true; return; }
  b.hidden = false;
  const draw = () => {
    const sec = (s.ended || Date.now() / 1000) - s.start;
    b.className = "sh-session " + (s.active ? "live" : "ended");
    const goal = s.goal || [], gd = goal.filter(x => x.done).length;
    b.innerHTML = `<i></i><span class="n">${esc(s.name)}</span><span>${P.clock(sec)}</span><span>${goal.length ? `${I.flag}${gd}/${goal.length}` : P.plural(s.events.length, "unlock")}</span>`;
    b.classList.toggle("goal-done", !!goal.length && gd === goal.length);
  };
  draw(); if (s.active) sessTick = setInterval(draw, 1000);
  b.onclick = () => {
    const m = menu(b, `<div class="sh-sess-pop"><div class="sh-menu-h">${s.active ? "Playing now" : "Session ended"}</div>
      <b>${esc(s.name)}</b><div class="sh-dim">${P.clock((s.ended || Date.now() / 1000) - s.start)} · ${P.plural(s.events.length, "achievement")} this session</div>
      ${(s.goal || []).length ? `<div class="sh-menu-h">Session goal</div><div class="sh-sess-goal">${s.goal.map(x => `<div class="${x.done ? "done" : ""}"><span class="sh-plan-c">${x.done ? I.check : ""}</span>${esc(x.name)}<em>${x.pct ?? "–"}%</em></div>`).join("")}</div><div class="sh-menu-h">Unlocked this session</div>` : ""}
      <div class="sh-sess-evs">${s.events.map(e => `<div><i style="${e.icon ? `background-image:url('${esc(P.cached(e.icon))}')` : ""}"></i>${esc(e.name)}<span>${e.pct ?? "–"}%</span></div>`).join("") || `<div class="sh-dim">No unlocks yet.</div>`}</div>
      <button class="sh-btn" id="shSessBtn">${s.active ? "End session" : "Close"}</button></div>`, { align: "right" });
    $("#shSessBtn", m).onclick = () => { closeMenu(); s.active ? P.actions.endSession() : P.actions.clearSession(); };
  };
}

/* Small progress ring for the game list. */
function ring(g) {
  if (g.done) return `<i class="sh-row-cup" title="100% (${g.total_ach}/${g.total_ach})">${P.CUP}</i>`;
  const r = 6, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, g.pct || 0));
  return `<svg class="sh-ring" viewBox="0 0 16 16" title="${g.unlocked}/${g.total_ach} · ${Math.floor(p)}%"><title>${g.unlocked}/${g.total_ach} · ${Math.floor(p)}%</title>
    <circle cx="8" cy="8" r="${r}" class="tr"/>${g.unlocked ? `<circle cx="8" cy="8" r="${r}" class="fg" stroke-dasharray="${(c * p / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 8 8)"/>` : ""}</svg>`;
}

/* Your tags as dots and your score, only when there are any. */
const rowMine = g => {
  const ts = P.gameTags(g);
  return (ts.length ? `<i class="sh-row-tags" title="${esc(ts.map(t => t.name).join(", "))}">${ts.slice(0, 4).map(t => `<b class="c-${esc(t.color)}"></b>`).join("")}</i>` : "")
    + (g.score ? `<span class="sh-row-sc" title="Your score: ${g.score}/10">${g.score}</span>` : "");
};
/* The right side of a row in the game list. */
const ROW_INFO = { ring, pct: g => g.done ? ring(g) : `${Math.floor(g.pct)}%`, count: g => `${g.unlocked}/${g.total_ach}`, left: g => g.done ? ring(g) : String(g.left ?? ""),
  diff: g => g.done ? ring(g) : `<i class="sh-row-d d-${g.diff}" title="${esc(P.DIFF[g.diff] || "")}"></i>`, none: () => "" };
const rowInfo = (g, kind) => {
  if (kind === "play") return g.playtime_h ? `<span class="sh-row-p">${P.hrs(g.playtime_h)}</span>` : "";
  const s = g.total_ach ? (ROW_INFO[kind] || ring)(g) : "";
  return s && !s.startsWith("<") ? `<span class="sh-row-p">${s}</span>` : s;
};
const SIDE_SORT = { name: (a, b) => a.name.localeCompare(b.name), recent: (a, b) => (b.last_played || 0) - (a.last_played || 0), pct: (a, b) => (b.pct || 0) - (a.pct || 0), left: (a, b) => (a.left ?? 1e6) - (b.left ?? 1e6) };
/* Every group the list can have: status, your saved views and your Steam collections. */
const sideItems = L => [...STATUS_GROUPS().map(([id, label]) => ({ id, label })),
  ...views().map(v => ({ id: "v:" + v.id, label: v.name, hint: "View", off: true })),
  ...(L?.tags || []).map(t => ({ id: "t:" + t.id, label: t.name, hint: "Tag", off: true })),
  ...(L?.collections || []).filter(c => !c.dynamic).map(c => ({ id: "c:" + c.id, label: c.name, hint: "Collection", off: true }))];
export async function customizeSide() {
  const L = S.has_data ? await P.data.lib() : null;
  openPanel($("#shSideEd"), { key: SIDE_KEY, title: "Game list", hint: side.recent ? "Your list is sorted by recent activity. Click the clock above it to choose the groups." : "Drag to reorder the groups.", items: () => side.recent ? [] : sideItems(L), changed: drawSide, options: [
    { id: "info", label: "Show on the right", dflt: "ring", options: [["ring", "Progress ring"], ["pct", "Percent"], ["count", "Unlocked"], ["left", "Achievements left"], ["diff", "Difficulty"], ["play", "Play time"], ["none", "Nothing"]] },
    ...(side.recent ? [] : [{ id: "sort", label: "Sort each group by", dflt: "auto", options: [["auto", "Automatic"], ["name", "Name"], ["recent", "Last played"], ["pct", "Percent done"], ["left", "Achievements left"]] }]),
    { id: "icons", label: "Game icons", dflt: true }] });
}

/* Left game list, grouped by status. */
export async function drawSide() {
  const el = $("#shList");
  if (!el) return;   // Couch has no list.
  if (!S.has_data) { el.innerHTML = `<div class="sh-side-empty">Your games appear here after the first refresh.</div>`; return; }
  const L = await P.data.lib();
  sideDirty = false;
  sideToolsState();
  const found = g => !side.q || P.nameHas(g, side.q);
  const games = shownGames(L).filter(found), lay = readLayout(SIDE_KEY);
  let groups;
  if (side.recent) {   // Newest first.
    groups = [];
    [...games].sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).forEach(g => {
      const l = recentLabel(g.last_played); if (!groups.length || groups.at(-1)[1] !== l) groups.push(["r:" + l, l, []]); groups.at(-1)[2].push(g);
    });
  } else {
    const by = Object.fromEntries(STATUS_GROUPS().map(([k]) => [k, []]));
    games.forEach(g => by[statusOf(g)].push(g));
    by.progress.sort((a, b) => b.pct - a.pct); KINDS.forEach(k => by[k].sort((a, b) => a.rank - b.rank));
    ["new", "perfect", "noach"].forEach(k => by[k].sort((a, b) => a.name.localeCompare(b.name)));
    const ids = {};
    (L.collections || []).forEach(c => { ids["c:" + c.id] = new Set(c.appids); });
    (L.tags || []).forEach(t => { ids["t:" + t.id] = new Set(games.filter(g => (g.tags || []).includes(t.id)).map(g => g.appid)); });
    views().forEach(v => { if (lay.on["v:" + v.id]) by["v:" + v.id] = viewGames(v, L).filter(found); });
    groups = inOrder(sideItems(L), lay.order).filter(x => isOn(x, lay) || x.id === side.show)   // Picked in the dropdown: never hidden.
      .map(x => [x.id, x.label, by[x.id] || games.filter(g => ids[x.id]?.has(g.appid)).sort(SIDE_SORT.name)]);
    if (SIDE_SORT[lay.sort]) groups.forEach(x => x[2].sort(SIDE_SORT[lay.sort]));
  }
  const cur = P.route.name === "game" || P.route.name === "app" ? +P.route.arg : 0, top = el.scrollTop;
  const drag = !side.recent && !side.q && !SIDE_SORT[lay.sort];   // Your order only shows when nothing else sorts the list.
  el.innerHTML = groups.map(([k, label, list]) => {
    if (!list.length) return "";
    const shut = side.collapsed.has(k) && !side.q, mine = drag && KINDS.includes(k);
    return `<div class="sh-grp ${shut ? "shut" : ""}"><button class="sh-grp-h" data-grp="${esc(k)}">${I.down}<span>${esc(label)}</span><em>(${list.length})</em></button>
      ${shut ? "" : `<div class="sh-grp-b ${mine ? "mine" : ""}" data-st="${esc(k)}">${list.map(g => `<a class="sh-row ${g.appid === cur ? "on" : ""} ${g.no_ach ? "noach" : ""}" href="#/game/${g.appid}" data-appid="${g.appid}" ${mine ? `draggable="false" title="Drag to change the order"` : ""}>
        ${lay.icons === false ? "" : P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}
        <span class="sh-row-n">${esc(g.name)}</span>${rowMine(g)}${g.inst_state === "downloading" ? `<i class="sh-row-dl" title="Downloading">${I.download}</i>` : ""}
        ${rowInfo(g, lay.info)}</a>`).join("")}</div>`}</div>`;
  }).join("") || `<div class="sh-side-empty">${games.length && !side.q ? "Every group is hidden. Use the pencil above to show them again." : side.installed || side.show !== "ach" ? "No games found. Try changing the filters above." : "No games match."}</div>`;
  el.scrollTop = top;
  sidePlay();
  if (drag && !el.dataset.sortable) {   // Once: the list element stays, only its contents change.
    el.dataset.sortable = "1";
    sortable(el, { item: ".sh-grp-b.mine > .sh-row", grip: ".sh-grp-b.mine > .sh-row", list: ".sh-grp-b.mine", stack: true, scroller: () => el, done: async row => {
      const kind = row.parentNode.dataset.st, prev = row.previousElementSibling, next = row.nextElementSibling;
      await dropAt(await P.data.lib(), +row.dataset.appid, kind, prev ? +prev.dataset.appid : null, next ? +next.dataset.appid : null);
    } });
  }
  $$(".sh-grp-h", el).forEach(b => b.onclick = () => {
    const k = b.dataset.grp; side.collapsed.has(k) ? side.collapsed.delete(k) : side.collapsed.add(k);
    P.keep("shelf.collapsed", JSON.stringify([...side.collapsed])); drawSide();
  });
}
/* The dropdown and toggles above the left list. */
function sideToolsState() {
  const l = $("#shShowL"); if (!l) return;
  l.textContent = side.show === "ach" ? "With achievements" : SHOW.find(([k]) => k === side.show)[1];
  $("#shShow").classList.toggle("on", side.show !== "ach");
  $("#shRecent").classList.toggle("on", side.recent);
  $("#shRecent").title = side.recent ? "Sorted by recent activity" : "Sort by recent activity";
  $("#shInstOnly").classList.toggle("on", side.installed);
  $("#shInstOnly").title = side.installed ? "Showing installed games only" : "Show installed games only";
}
export function sideChange(patch) {
  Object.assign(side, patch);
  P.keep("shelf.show", side.show);
  P.keep("shelf.recent", side.recent ? "1" : "0");
  P.keep("shelf.installedOnly", side.installed ? "1" : "0");
  sideToolsState(); drawSide(); libDraw?.();
}
function wireSideTools() {
  sideToolsState();
  $("#shSideEd").onclick = () => customizeSide();
  $("#shRecent").onclick = () => sideChange({ recent: !side.recent });
  $("#shInstOnly").onclick = () => sideChange({ installed: !side.installed });
  $("#shShow").onclick = async e => {
    const btn = e.currentTarget, L = S.has_data ? await P.data.lib() : { games: [], noach: [] };
    const n = k => { const keep = side.show; side.show = k; const c = shownGames(L).length; side.show = keep; return c; };
    menu(btn, SHOW.map(([k, l]) => ({ label: l, hint: String(n(k)), checked: side.show === k, on: () => sideChange({ show: k }) })), { cls: "sh-showmenu" });
  };
}
export function markSide() {
  const cur = P.route.name === "game" || P.route.name === "app" ? +P.route.arg : 0;
  $$(".sh-row").forEach(r => r.classList.toggle("on", +r.dataset.appid === cur));
  const on = $(".sh-row.on"); if (on) on.scrollIntoView({ block: "nearest" });
}
/* The sidebar is only built on Library and game pages. */
export let sideDirty = true;
export const sideChanged = () => { sideDirty = true; if (!$(".sh").classList.contains("noside")) drawSide(); };
