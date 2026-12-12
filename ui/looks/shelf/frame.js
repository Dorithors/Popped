/* Shelf: the title row, top bar and left game list. */
import { updateDownloadsPage } from "./pages/downloads.js";
import { wireMenus } from "./menus.js";
import { libDraw } from "./pages/library.js";
import { closeMenu, I, menu, openMenu, pctBar } from "./shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const TABS = [["home", "Home"], ["store", "Store"], ["library", "Library"], ["wishlist", "Wishlist"], ["stats", "Stats"], ["friends", "Friends"]];
export const side = { q: "", installed: localStorage.getItem("shelf.installedOnly") === "1", collapsed: new Set(JSON.parse(localStorage.getItem("shelf.collapsed") || "[]")),
  show: localStorage.getItem("shelf.show") || "ach", recent: localStorage.getItem("shelf.recent") === "1" };
/* Which games the left list and Library show. */
export const SHOW = [["ach", "Games with achievements"], ["all", "All games"], ["tracking", "Tracking"], ["progress", "In progress"], ["new", "Not started"], ["perfect", "Perfect"]];
if (!SHOW.some(([k]) => k === side.show)) side.show = "ach";
export const statusOf = g => g.no_ach ? "noach" : P.status(g);
export const STATUS_GROUPS = () => [...P.GROUPS, ["noach", "No achievements"]];
export function shownGames(L) {
  const base = side.show === "all" ? [...L.games, ...(L.noach || [])] : L.games;
  return base.filter(g => (side.show === "ach" || side.show === "all" || statusOf(g) === side.show) && (!side.installed || g.installed));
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
    ...(S.frame === "custom" ? [{ sep: true },
      { label: "Hide to tray", on: () => P.api.close_choice("tray", false) },
      { label: "Exit", on: () => P.api.close_choice("quit", false) }] : []),
  ],
  Friends: [
    { label: "Friend challenges", on: () => P.go("challenges") },
    { sep: true },
    { label: "Friends settings", on: () => P.go("settings/friends") },
  ],
  Games: [
    { label: "What should I hunt next?", on: () => P.go("next") },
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
  wireMenus();
  root.innerHTML = `<div class="sh">
    ${titleRow()}
    <header class="sh-top">
      <div class="sh-navbtns"><button class="sh-ico" id="shBack" title="Back" disabled>${I.left}</button><button class="sh-ico" id="shFwd" title="Forward" disabled>${I.right}</button></div>
      <nav class="sh-tabs">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${l}</a>`).join("")}<button class="sh-me" id="shMe"></button></nav>
      <div class="sh-top-r">
        <button class="sh-ico" id="shFind" title="Search everything">${I.search}</button>
        <button class="sh-session" id="shSession" hidden></button>
        <button class="sh-ico sh-lowres" id="shLowRes" hidden>${I.leaf}</button>
        <button class="sh-streak" id="shStreak" hidden></button>
        <div class="sh-sync" id="shSync"></div>
        <button class="sh-upd" id="shUpd" hidden>${I.download}<span>Update</span></button>
      </div>
    </header>
    <div class="sh-body">
      <aside class="sh-side">
        <a class="sh-homebtn" href="#/library">${I.home}<span>All games</span></a>
        <div class="sh-sidetools"><button class="sh-showbtn" id="shShow" title="Which games to show"><span id="shShowL"></span>${I.down}</button>
          <button class="sh-ico sh-sidetgl" id="shRecent" title="Sort by recent activity">${I.clock}</button>
          <button class="sh-ico sh-sidetgl sh-instbtn" id="shInstOnly" title="Show installed games only">${I.download}</button></div>
        <div class="sh-search">${I.search}<input id="shQ" placeholder="Search" spellcheck="false"></div>
        <div class="sh-list" id="shList"></div>
      </aside>
      <main class="sh-main" id="shMain"></main>
    </div>
    <footer class="sh-foot"><a class="sh-foot-dl" id="shFootDl" href="#/downloads"></a></footer></div>`;
  wireTitle();
  $("#shQ").oninput = P.debounce(e => { side.q = e.target.value.trim().toLowerCase(); drawSide(); }, 100);
  wireSideTools();
  $("#shMe").onclick = () => P.go("me");
  $("#shStreak").onclick = () => P.go("stats");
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
  P.on("update", drawUpdate); drawUpdate(P.update);
  P.on("status", drawSync);
  P.on("status", st => drawDownloads(st.downloads || []));
  P.on("session", drawSession);
  P.on("changed", () => { sideChanged(); P.rerender(); });
  P.on("settings", () => { drawMe(); sideChanged(); });
  drawMe();
}
export function drawMe() {
  const p = S.player;
  $("#shMe").innerHTML = `<span class="sh-me-n">${esc(p?.name || "Not connected")}</span>`;
  $("#shMe").classList.toggle("on", P.route.name === "me");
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
function drawDownloads(list) {
  downloads = list;
  trackSpeed(list);
  const b = $("#shFootDl"); if (!b) return;
  const act = list.find(d => d.state === "downloading") || list.find(d => d.state === "uninstalling");
  const more = list.filter(d => d !== act).length;
  const speed = act ? dlSpeed(act.appid) : 0;
  b.classList.toggle("active", !!act);
  b.innerHTML = act
    ? `${I.download}<span class="sh-foot-t"><b>${esc(act.name)}</b>${act.state === "uninstalling" ? "Uninstalling" : act.pct != null ? `${Math.floor(act.pct)}%` : "Downloading"}${speed ? ` · ${P.bytes(speed)}/s` : ""}</span>${act.pct != null ? pctBar(act.pct, "mini") : ""}${more ? `<span class="sh-foot-n">${more} more</span>` : ""}`
    : `${I.download}<span class="sh-foot-t">${list.length ? `${P.plural(list.length, "download")} waiting` : "Downloads"}</span>`;
  b.title = "Open Downloads";
  if (P.route.name === "downloads") updateDownloadsPage(list);
}
let sessTick = null, sess = null;
let goalCelebrated = "";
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
    <circle cx="8" cy="8" r="${r}" class="tr"/><circle cx="8" cy="8" r="${r}" class="fg" stroke-dasharray="${(c * p / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 8 8)"/></svg>`;
}

/* Left game list, grouped by status. */
export async function drawSide() {
  const el = $("#shList");
  if (!S.has_data) { el.innerHTML = `<div class="sh-side-empty">Your games appear here after the first refresh.</div>`; return; }
  const L = await P.data.lib();
  sideDirty = false;
  sideToolsState();
  const games = shownGames(L).filter(g => !side.q || g.name.toLowerCase().includes(side.q));
  let groups;
  if (side.recent) {   // Newest first.
    groups = [];
    [...games].sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).forEach(g => {
      const l = recentLabel(g.last_played); if (!groups.length || groups.at(-1)[1] !== l) groups.push(["r:" + l, l, []]); groups.at(-1)[2].push(g);
    });
  } else {
    const by = Object.fromEntries(STATUS_GROUPS().map(([k]) => [k, []]));
    games.forEach(g => by[statusOf(g)].push(g));
    by.progress.sort((a, b) => b.pct - a.pct); by.tracking.sort((a, b) => b.pct - a.pct);
    ["new", "perfect", "noach"].forEach(k => by[k].sort((a, b) => a.name.localeCompare(b.name)));
    groups = STATUS_GROUPS().map(([k, l]) => [k, l, by[k]]);
  }
  const cur = P.route.name === "game" || P.route.name === "app" ? +P.route.arg : 0, top = el.scrollTop;
  el.innerHTML = groups.map(([k, label, list]) => {
    if (!list.length) return "";
    const shut = side.collapsed.has(k) && !side.q;
    return `<div class="sh-grp ${shut ? "shut" : ""}"><button class="sh-grp-h" data-grp="${esc(k)}">${I.down}<span>${esc(label)}</span><em>(${list.length})</em></button>
      ${shut ? "" : `<div class="sh-grp-b">${list.map(g => `<a class="sh-row ${g.appid === cur ? "on" : ""} ${g.no_ach ? "noach" : ""}" href="#/${g.no_ach ? "app" : "game"}/${g.appid}" data-appid="${g.appid}">
        ${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}
        <span class="sh-row-n">${esc(g.name)}</span>${g.inst_state === "downloading" ? `<i class="sh-row-dl" title="Downloading">${I.download}</i>` : ""}
        ${g.total_ach ? ring(g) : ""}</a>`).join("")}</div>`}</div>`;
  }).join("") || `<div class="sh-side-empty">${side.installed || side.show !== "ach" ? "No games found. Try changing the filters above." : "No games match."}</div>`;
  el.scrollTop = top;
  $$(".sh-grp-h", el).forEach(b => b.onclick = () => {
    const k = b.dataset.grp; side.collapsed.has(k) ? side.collapsed.delete(k) : side.collapsed.add(k);
    localStorage.setItem("shelf.collapsed", JSON.stringify([...side.collapsed])); drawSide();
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
  localStorage.setItem("shelf.show", side.show);
  localStorage.setItem("shelf.recent", side.recent ? "1" : "0");
  localStorage.setItem("shelf.installedOnly", side.installed ? "1" : "0");
  sideToolsState(); drawSide(); libDraw?.();
}
function wireSideTools() {
  sideToolsState();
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
