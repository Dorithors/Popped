/* Shelf: a look inspired by the Steam library (2019+).
 * Top bar with big uppercase tabs, grouped game list on the left, shelves of tall covers,
 * and game pages with a hero banner, logo and achievement list. */
"use strict";
(function () {
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* ------------------------------------------------------------------ *
 *  Glyphs (flat line icons in the Steam client's spirit; no emoji)
 * ------------------------------------------------------------------ */
const sv = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const I = {
  home: sv('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'),
  search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  filter: sv('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'),
  star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/></svg>`,
  starO: sv('<path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/>'),
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.6v14.8a1 1 0 0 0 1.5.85l12-7.4a1 1 0 0 0 0-1.7l-12-7.4A1 1 0 0 0 7 4.6z"/></svg>`,
  refresh: sv('<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/>'),
  gear: sv('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  down: sv('<path d="m6 9 6 6 6-6"/>'),
  right: sv('<path d="m9 6 6 6-6 6"/>'),
  left: sv('<path d="m15 6-6 6 6 6"/>'),
  ext: sv('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  x: sv('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  more: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`,
  trophy: sv('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  stack: sv('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  lock: sv('<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  streak: sv('<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.2 1.6.9 2.6 1.8 3.1C11 9 11 6 12 3z"/>'),
  missable: sv('<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>'),
  online: sv('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  grind: sv('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  difficulty: sv('<path d="M4 20 10 8l4 6 2-3 4 9z"/>'),
  eyeOff: sv('<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12 12 0 0 1-3 4.2M6.2 6.2A12.4 12.4 0 0 0 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 4.3-1"/>'),
  look: sv('<rect x="3" y="4" width="18" height="14"/><path d="M3 9h18M9 9v9"/>'),
  download: sv('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  clock: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  flag: sv('<path d="M5 21V4h11l-1.5 4L16 12H5"/>'),
  grip: sv('<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/>'),
  pin: sv('<path d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/>'),
  note: sv('<path d="M5 3h10l4 4v14H5z"/><path d="M9 11h6M9 15h6"/>'),
  check: sv('<path d="m5 12 5 5 9-10"/>'),
  seasonal: sv('<path d="M12 2v20M4.9 6l14.2 12M4.9 18 19.1 6M9 3l3 2 3-2M9 21l3-2 3 2"/>'),
  cal: sv('<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  event: sv('<path d="M4 4h16v6H4zM6 10v10M18 10v10M4 14h16"/>'),
  friends: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>'),
};

/* ------------------------------------------------------------------ *
 *  Small builders
 * ------------------------------------------------------------------ */
const pctBar = (pct, cls = "") => `<div class="sh-pbar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
const diffTag = g => `<span class="sh-diff d-${g.diff}" title="${esc(P.diffHint(g.diff))}">${P.DIFF[g.diff] || "Unknown"}</span>`;
const flagTags = g => Object.entries(g.flags_left || {}).map(([k, n]) =>
  `<span class="sh-flag" title="${esc(P.FLAG_HINT[k] || "")}">${I[k] || ""}${P.FLAGS[k] || k} <b>${n}</b></span>`).join("");
const timeLeft = g => g.done ? "Complete" : g.est_left_h == null ? "No estimate" : `${P.fmtH(g.est_left_h)} left`;
/* tall cover: art only; progress, time left and difficulty appear on hover (3D tilt via tilt()) */
function cover(g) {
  return `<a class="sh-cov ${g.done ? "is-done" : ""} ${g.installed === false ? "not-inst" : ""}" href="#/${g.no_ach ? "app" : "game"}/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
    <div class="sh-cov-art">${P.img(g, "cover", { fallback: "built", alt: g.name })}
      ${g.tracked ? `<span class="sh-cov-pin" title="Tracking">${I.star}</span>` : ""}
      ${g.done ? `<span class="sh-cov-done" title="Perfect">${I.trophy}</span>` : ""}
      <i class="sh-cov-sheen"></i>
      <div class="sh-cov-hover"><b>${esc(g.name)}</b>${g.total_ach ? `${pctBar(g.pct, g.done ? "gold" : "")}
        <span>${g.unlocked}/${g.total_ach} · ${Math.floor(g.pct)}%</span>${g.done || g.est_left_h != null ? `<span>${timeLeft(g)}</span>` : ""}${g.done ? "" : diffTag(g)}` : `<span>No achievements · ${P.hrs(g.playtime_h)} played</span>`}
        ${g.installed ? `<span class="sh-cov-inst">${I.download}Installed${g.size ? " · " + P.bytes(g.size) : ""}</span>` : ""}</div></div></a>`;
}
/* popover menu anchored to a button. items: [{label, on, checked, sep, header}] or html */
let openMenu = null;
function menu(btn, items, { cls = "", align = "left" } = {}) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "sh-menu " + cls;
  m.innerHTML = typeof items === "string" ? items : items.map((it, i) => it.sep ? `<hr>` : it.header ? `<div class="sh-menu-h">${esc(it.header)}</div>`
    : `<button data-i="${i}" class="${it.checked != null ? "ck" : ""} ${it.checked ? "on" : ""}">${it.checked != null ? `<i>${it.checked ? I.check : ""}</i>` : ""}${esc(it.label)}${it.hint ? `<span>${esc(it.hint)}</span>` : ""}</button>`).join("");
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect();
  m.style.top = Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 4) + "px";
  m.style.left = (align === "right" ? Math.max(8, r.right - m.offsetWidth) : Math.min(innerWidth - m.offsetWidth - 8, r.left)) + "px";
  if (typeof items !== "string") $$("button[data-i]", m).forEach(b => b.onclick = e => {
    e.stopPropagation(); const it = items[+b.dataset.i]; it.on?.();
    if (it.checked != null && it.keepOpen) { it.checked = !it.checked; b.classList.toggle("on", it.checked); b.firstChild.innerHTML = it.checked ? I.check : ""; }
    else closeMenu();
  });
  openMenu = { m, btn };
  setTimeout(() => document.addEventListener("mousedown", outside), 0);
  return m;
}
function outside(e) { if (openMenu && !openMenu.m.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenu(); }
function closeMenu() { if (openMenu) { if (openMenu.btn.closest?.(".sh-tmenu")) openMenu.btn.classList.remove("on"); openMenu.m.remove(); openMenu = null; document.removeEventListener("mousedown", outside); } }
document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });

/* ------------------------------------------------------------------ *
 *  Frame: top bar + left list + main
 * ------------------------------------------------------------------ */
const TABS = [["home", "Home"], ["store", "Store"], ["library", "Library"], ["wishlist", "Wishlist"], ["stats", "Stats"], ["friends", "Friends"]];
let side = { q: "", installed: localStorage.getItem("shelf.installedOnly") === "1", collapsed: new Set(JSON.parse(localStorage.getItem("shelf.collapsed") || "[]")),
  show: localStorage.getItem("shelf.show") || "ach", recent: localStorage.getItem("shelf.recent") === "1" };
/* Steam's library dropdown: which games the left list and Library show (the installed toggle narrows both too) */
const SHOW = [["ach", "Games with achievements"], ["all", "All games"], ["tracking", "Tracking"], ["progress", "In progress"], ["new", "Not started"], ["perfect", "Perfect"]];
if (!SHOW.some(([k]) => k === side.show)) side.show = "ach";
const statusOf = g => g.no_ach ? "noach" : P.status(g);
const STATUS_GROUPS = () => [...P.GROUPS, ["noach", "No achievements"]];
function shownGames(L) {
  const base = side.show === "all" ? [...L.games, ...(L.noach || [])] : L.games;
  return base.filter(g => (side.show === "ach" || side.show === "all" || statusOf(g) === side.show) && (!side.installed || g.installed));
}
/* "Today", "Yesterday", "This week", "This month", then the month, then the year (like Steam's recent groups) */
function recentLabel(t) {
  if (!t) return "Never played";
  const now = new Date(), day = 86400e3, start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), ms = t * 1000, d = new Date(ms);
  return ms >= start ? "Today" : ms >= start - day ? "Yesterday" : ms >= start - 6 * day ? "This week" : ms >= start - 29 * day ? "This month"
    : d.getFullYear() === now.getFullYear() ? d.toLocaleDateString(undefined, { month: "long" }) : String(d.getFullYear());
}
let libDraw = null;   // redraws Library's grid when the left list's dropdown or toggles change

/* Title row like the Steam client: menus at the left, window buttons at the right. The empty part
   (and the empty part of the tab row) drags the window: CSS app-region, handled by Windows itself,
   so snap, double-click to maximize and the right-click window menu work. */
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
  View: [
    { label: "Home", hint: "1", on: () => P.go("home") },
    { label: "Store", hint: "2", on: () => P.go("store") },
    { label: "Library", hint: "3", on: () => P.go("library") },
    { label: "Wishlist", hint: "4", on: () => P.go("wishlist") },
    { label: "Stats", hint: "5", on: () => P.go("stats") },
    { label: "Friends", hint: "6", on: () => P.go("friends") },
    { sep: true },
    { label: "Profile", on: () => P.go("me") },
    { label: "Achievement history", on: () => P.go("me/history") },
    { label: "Year in review", on: () => P.go("me/year") },
    { label: "Screenshots", on: () => P.go("me/screenshots") },
    { label: "Play sessions", on: () => P.go("me/sessions") },
    { label: "Calendar & deadlines", on: () => P.go("calendar") },
    { sep: true },
    { label: "Search everything", hint: "Ctrl+K", on: () => P.openSearch() },
  ],
  Friends: [
    { label: "Friends list", on: () => P.go("friends") },
    { label: "Friend challenges", on: () => P.go("challenges") },
    { sep: true },
    { label: "Friends settings", on: () => P.go("settings/friends") },
  ],
  Games: [
    { label: "Game library", on: () => P.go("library") },
    { label: "What should I hunt next?", on: () => P.go("next") },
    { label: "In-game companion", on: async () => { const r = await P.api.companion("toggle"); if (r && !r.ok) P.toast(r.message); } },
    { sep: true },
    { label: "Steam downloads", on: () => P.actions.openUrl("steam://open/downloads") },
  ],
  Help: [
    { label: "Keyboard shortcuts", hint: "?", on: () => P.showShortcuts() },
    { label: "Test an achievement popup", on: () => P.go("settings/popups") },
    { sep: true },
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
    b.onmouseenter = () => { if (openMenu && openMenu.btn !== b && openMenu.btn.closest(".sh-tmenu")) openTm(b); };   // like a menu bar
  });
  P.wireWin($(".sh-wctl"));
  $$(".sh-tedge").forEach(el => el.onmousedown = e => { if (e.button === 0) { e.preventDefault(); P.win(el.dataset.edge); } });
}

async function mount(root) {
  root.innerHTML = `<div class="sh">
    ${titleRow()}
    <header class="sh-top">
      <div class="sh-navbtns"><button class="sh-ico" id="shBack" title="Back (Alt+←)" disabled>${I.left}</button><button class="sh-ico" id="shFwd" title="Forward (Alt+→)" disabled>${I.right}</button></div>
      <nav class="sh-tabs">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${l}</a>`).join("")}<button class="sh-me" id="shMe"></button></nav>
      <div class="sh-top-r">
        <button class="sh-ico" id="shFind" title="Search everything (Ctrl+K)">${I.search}</button>
        <button class="sh-dl" id="shDl" hidden></button>
        <button class="sh-session" id="shSession" hidden></button>
        <button class="sh-streak" id="shStreak" hidden></button>
        <div class="sh-sync" id="shSync"></div>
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
    </div></div>`;
  wireTitle();
  $("#shQ").oninput = P.debounce(e => { side.q = e.target.value.trim().toLowerCase(); drawSide(); }, 100);
  wireSideTools();
  $("#shMe").onclick = e => menu(e.currentTarget, [
    { label: "Profile", on: () => P.go("me") },
    { label: "Achievement history", on: () => P.go("me/history") },
    { label: "Year in review", on: () => P.go("me/year") },
    { label: "Calendar & deadlines", on: () => P.go("calendar") },
    { label: "Friend challenges", on: () => P.go("challenges") },
    { sep: true },
    { label: "Switch account…", on: () => P.go("settings/accounts") },
    { label: "Settings", on: () => P.go("settings") },
    { label: "Change look…", on: () => P.showPicker() },
    { sep: true },
    { label: "Refresh from Steam", on: () => P.actions.refresh(false) },
    { label: "Full refresh", hint: "downloads everything again", on: () => P.actions.refresh(true) },
  ], { align: "right" });
  $("#shStreak").onclick = () => P.go("stats");
  $("#shBack").onclick = () => P.back();
  $("#shFwd").onclick = () => P.forward();
  $("#shFind").onclick = () => P.openSearch();
  P.on("nav", n => { $("#shBack").disabled = !n.back; $("#shFwd").disabled = !n.forward; });
  P.on("status", drawSync);
  P.on("status", st => drawDownloads(st.downloads || []));
  P.on("session", drawSession);
  P.on("changed", () => { sideChanged(); P.rerender(); });
  P.on("settings", () => { drawMe(); sideChanged(); });
  drawMe();
}
function drawMe() {
  const p = S.player;
  $("#shMe").innerHTML = `<span class="sh-me-n">${esc(p?.name || "Not connected")}</span>`;
  $("#shMe").classList.toggle("on", P.route.name === "settings");
}
async function drawStreak() {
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
/* Steam downloads and updates (read from Steam's files; managing them stays in Steam) */
let dls = [];
function drawDownloads(list) {
  dls = list;
  const b = $("#shDl"); if (!b) return;
  const act = list.find(d => d.state === "downloading") || list.find(d => d.state === "uninstalling");
  const waiting = list.filter(d => d.state !== "downloading" && d.state !== "uninstalling").length;
  if (!act && !waiting) { b.hidden = true; return; }
  b.hidden = false;
  b.classList.toggle("active", !!act);
  b.innerHTML = act ? `${I.download}<span><b>${esc(act.name)}</b>${act.state === "uninstalling" ? "Uninstalling…" : act.pct != null ? `${act.pct}%` : "Downloading…"}</span>${act.pct != null ? pctBar(act.pct, "mini") : ""}`
    : `${I.download}<span>${P.plural(waiting, "update")} waiting</span>`;
  b.title = "Downloads (managed in Steam)";
  b.onclick = e => menu(e.currentTarget, [{ header: "Downloads" },
    ...dls.map(d => ({ label: `${d.name} · ${{ downloading: d.pct != null ? d.pct + "%" : "downloading", paused: "paused", queued: "queued", update: "update waiting", uninstalling: "uninstalling" }[d.state] || d.state}${d.total ? ` · ${P.bytes(d.total)}` : ""}`,
      on: () => P.go(`app/${d.appid}`) })),
    { sep: true }, { label: "Open Steam downloads", on: () => P.actions.openUrl("steam://open/downloads") }], { align: "right" });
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

/* small progress ring for the game list (gold and full when perfect) */
function ring(g) {
  const r = 6, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, g.pct || 0));
  return `<svg class="sh-ring ${g.done ? "done" : ""}" viewBox="0 0 16 16" title="${g.unlocked}/${g.total_ach} · ${Math.floor(p)}%"><title>${g.unlocked}/${g.total_ach} · ${Math.floor(p)}%</title>
    <circle cx="8" cy="8" r="${r}" class="tr"/><circle cx="8" cy="8" r="${r}" class="fg" stroke-dasharray="${(c * p / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 8 8)"/></svg>`;
}

/* left game list, grouped by status */
async function drawSide() {
  const el = $("#shList");
  if (!S.has_data) { el.innerHTML = `<div class="sh-side-empty">Your games appear here after the first refresh.</div>`; return; }
  const L = await P.data.lib();
  sideDirty = false;
  sideToolsState();
  const games = shownGames(L).filter(g => !side.q || g.name.toLowerCase().includes(side.q));
  let groups;
  if (side.recent) {   // newest first, under Today / Yesterday / ... headers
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
  }).join("") || `<div class="sh-side-empty">${side.installed || side.show !== "ach" ? "No games match. Try the dropdown or the installed toggle above." : "No games match."}</div>`;
  el.scrollTop = top;
  $$(".sh-grp-h", el).forEach(b => b.onclick = () => {
    const k = b.dataset.grp; side.collapsed.has(k) ? side.collapsed.delete(k) : side.collapsed.add(k);
    localStorage.setItem("shelf.collapsed", JSON.stringify([...side.collapsed])); drawSide();
  });
}
/* the dropdown and the two toggles above the left list (like Steam's: which games, recent activity, installed only) */
function sideToolsState() {
  const l = $("#shShowL"); if (!l) return;
  l.textContent = side.show === "ach" ? "With achievements" : SHOW.find(([k]) => k === side.show)[1];
  $("#shShow").classList.toggle("on", side.show !== "ach");
  $("#shRecent").classList.toggle("on", side.recent);
  $("#shRecent").title = side.recent ? "Sorted by recent activity (click for status groups)" : "Sort by recent activity";
  $("#shInstOnly").classList.toggle("on", side.installed);
  $("#shInstOnly").title = side.installed ? "Showing installed games only (click to show all)" : "Show installed games only";
}
function sideChange(patch) {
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
function markSide() {
  const cur = P.route.name === "game" || P.route.name === "app" ? +P.route.arg : 0;
  $$(".sh-row").forEach(r => r.classList.toggle("on", +r.dataset.appid === cur));
  const on = $(".sh-row.on"); if (on) on.scrollIntoView({ block: "nearest" });
}

/* ------------------------------------------------------------------ *
 *  Router
 * ------------------------------------------------------------------ */
const PAGES = { challenges: pChallenges, calendar: pCalendar, player: pPlayer, next: pNext, me: pMe, friend: pFriend, read: pRead, store: pStore, app: pApp, home: pHome, library: pLibrary, wishlist: pWishlist, stats: pStats, friends: pFriends, settings: pSettings, game: pGame, connect: pConnect };
let mediaStop = null;   // stops a playing store trailer when leaving the page
async function render(route, kept) {
  closeMenu();
  mediaStop?.(); mediaStop = null;
  chrome(route);
  const main = $("#shMain");
  drawMe();
  if (route.name === "library" || route.name === "game") {
    if (sideDirty || !$("#shList").childElementCount) await drawSide(); else markSide();
  }
  if (kept) {                       // Back/Forward: put the page back as it was
    main.replaceChildren(...kept.nodes);
    main.scrollTop = kept.scroll;
    // a video taken out of the page pauses; looping backgrounds (profiles) start again
    $$("video[autoplay][loop]", main).forEach(v => v.play().catch(() => {}));
  } else {
    main.scrollTop = 0;
    await (PAGES[route.name] || pHome)(main, route.arg);
    if (route.name === "home") P.emit("homeDrawn");
  }
  drawStreak();
  // Home's to-do list asks for an achievement panel on the game page (also when the page was restored)
  const want = sessionStorage.getItem("popped.openAch");
  if (want && route.name === "game" && want.startsWith(route.arg + ":")) {
    sessionStorage.removeItem("popped.openAch");
    const g = await P.data.game(+route.arg);
    if (g && P.route.name === "game") openAch(g, want.slice(route.arg.length + 1));
  }
}
/* tabs and sidebar for a route (also used by the startup snapshot) */
function chrome(route) {
  // the game list belongs to the library: shown on Library and game pages only
  const inLib = route.name === "library" || route.name === "game";
  $(".sh").classList.toggle("noside", !inLib);
  $$(".sh-tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === (route.name === "game" ? "library" : route.name === "app" ? "store" : ["friend", "player"].includes(route.name) ? "friends" : route.name)));
  $(".sh-homebtn").classList.toggle("on", route.name === "library");
  $("#shMe")?.classList.toggle("on", route.name === "me");
}
/* page cache hooks (core.js: instant Back/Forward, startup snapshot) */
const savePage = () => { const main = $("#shMain"); return { nodes: [...main.childNodes], scroll: main.scrollTop }; };
const restorePage = (route, kept) => render(route, kept);
const snapshot = () => $("#shMain")?.innerHTML || "";
/* "/" key: this page's own search box (Library, Store, or the sidebar) */
const pageSearch = () => $("#shLQ") || $("#shSQ") || (!$(".sh").classList.contains("noside") ? $("#shQ") : null);
const showSnapshot = html => { chrome({ name: "home" }); $("#shMain").innerHTML = html; drawMe(); };
/* the sidebar's game list (over 1,000 rows for big libraries) is only built on Library and game
   pages; changes elsewhere just mark it for a redraw */
let sideDirty = true;
const sideChanged = () => { sideDirty = true; if (!$(".sh").classList.contains("noside")) drawSide(); };
P.on("refreshed", () => { drawMe(); sideChanged(); });

/* ------------------------------------------------------------------ *
 *  HOME: the hunting hub. Continue banner, wide tiles, news or patch
 *  notes, new PC releases, then the user's own shelves.
 *  (Library is the tall-cover grid; Home deliberately looks different.)
 * ------------------------------------------------------------------ */
const ADDABLE = ["closest", "quick", "suggested", "tracking", "easiest", "unplayed", "perfect", "deck"];
const DECK_PLAY = `<svg class="sh-deck" viewBox="0 0 24 24" aria-label="Steam Deck Playable"><circle cx="12" cy="12" r="10" fill="#d8b14a"/><path d="M12 10.5v6M12 7.2v.1" fill="none" stroke="#1b2129" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const DECK_ICON = `<svg class="sh-deck" viewBox="0 0 24 24" aria-label="Steam Deck Verified"><circle cx="12" cy="12" r="10" fill="#59bf40"/><path d="m7.5 12.3 3 3 6-6.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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
  const add = g => { if (g && g.total_ach && !g.done && !seen.has(g.appid)) { seen.add(g.appid); out.push(g); } };
  L.games.filter(g => g.tracked && g.unlocked).sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).forEach(add);
  // "Continue": games you've started first (recent, then closest to 100%), then recent games not started yet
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
let feedFilter = "all", feedShown = 12;
async function drawFeed(el, force) {
  const mode = S.settings.home_feed === "changelogs" ? "changelogs" : "news";
  el.innerHTML = `<header><h3>${mode === "news" ? "News" : "Patch notes"}</h3><span class="sh-dim small">${mode === "news" ? "" : "Games you played in the last 30 days and games you track"}</span>
    <button class="sh-ico" id="shFeedRef" title="Reload">${I.refresh}</button></header><div class="sh-feed-b sh-dim small">Loading…</div>`;
  $("#shFeedRef", el).onclick = () => drawFeed(el, true);
  if (P.IS_WEB) { $(".sh-feed-b", el).innerHTML = P.webNote(mode === "news" ? "News" : "Patch notes"); $("#shFeedRef", el).hidden = true; return; }
  const f = await P.data.homeFeed(force);
  const body = $(".sh-feed-b", el); if (!body) return;
  if (!f.items?.length) { body.innerHTML = `<div class="sh-dim small">${f.error ? esc(f.error) : mode === "news" ? "No news right now." : "No recent patch notes for your recent and tracked games."}</div>`; return; }
  const groups = f.groups || [];
  const draw = () => {
    const list = mode === "news" && feedFilter !== "all" ? f.items.filter(i => i.group === feedFilter) : f.items;
    body.className = "sh-feed-b";
    body.innerHTML = `${mode === "news" && groups.length > 1 ? `<div class="sh-chips">${[["all", "All"], ...groups.map(([k, l]) => [k, k === "steam" ? "Your games" : l])].map(([k, l]) =>
        `<button data-ff="${k}" class="${feedFilter === k ? "on" : ""}">${esc(l)}</button>`).join("")}</div>` : ""}
      ${list.slice(0, feedShown).map(mode === "news" ? newsItem : noteItem).join("")}
      ${list.length > feedShown ? `<button class="sh-btn ghost sh-more" id="shFeedMore">Show more</button>` : ""}`;
    $$("[data-ff]", body).forEach(b => b.onclick = () => { feedFilter = b.dataset.ff; feedShown = 12; draw(); });
    const m = $("#shFeedMore", body); if (m) m.onclick = () => { feedShown += 12; draw(); };
  };
  draw();
  // the right column (Coming up, New on PC, Friends) is often much taller: show more news so no big empty gap is left
  const right = el.parentElement?.querySelector(".sh-home2-r");
  if (right && mode === "news") {
    const fill = () => {
      if (!el.isConnected) return ro.disconnect();
      const list = feedFilter !== "all" ? f.items.filter(i => i.group === feedFilter) : f.items;
      const gap = right.offsetHeight - el.offsetHeight, per = $(".sh-news", el)?.offsetHeight || 120;
      if (gap > per && feedShown < list.length) { feedShown = Math.min(list.length, feedShown + Math.floor(gap / per)); draw(); }
    };
    el._ro?.disconnect();   // the feed's reload button draws it again: one watcher at a time
    const ro = el._ro = new ResizeObserver(P.debounce(fill, 120));
    ro.observe(right);
    setTimeout(fill, 150);   // also once now: a background window doesn't report sizes until it's shown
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

/* New on PC: Out now (last 2 weeks) / Coming soon (next 4 weeks), grouped by day.
   Filter chips are remembered in settings.release_filters. Clicking opens the Steam app. */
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
const revClass = r => !r ? "" : r.score >= 7 ? "pos" : r.score === 6 ? "mpos" : r.score === 5 ? "mixed" : r.score >= 1 ? "neg" : "";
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
      : `<div class="sh-dim small">${r.error ? esc(r.error) : "No releases match these filters."}</div>`;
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

async function pHome(main) {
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
      <div class="sh-home2-r"><section class="sh-panel sh-upc" id="shUpc" hidden></section><section class="sh-panel sh-pins" id="shPins" hidden></section><section class="sh-panel sh-rels" id="shRels"></section><section class="sh-panel sh-fact" id="shFAct" hidden></section></div></div>
    ${shelves.map(sect).join("")}
    <div class="sh-addshelf"><button class="sh-btn ghost" id="shAdd">${I.plus}Add shelf</button></div></div>`;
  drawCont($("#shCont"), contCandidates(L, H));
  drawFeed($("#shFeed"));
  drawReleases($("#shRels"));
  if (S.settings.friends?.enabled !== false) drawFriendActivity($("#shFAct"));
  drawPins($("#shPins"), H.pins || []);
  drawUpcoming($("#shUpc"));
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

/* ------------------------------------------------------------------ *
 *  LIBRARY: all games as tall covers, with a filter bar
 * ------------------------------------------------------------------ */
let LF = null, filtersOpen = false;
const LIB_GROUPS = L => [
  ["status", "Status", P.GROUPS.map(([k, l]) => [k, l])],
  ["diff", "Difficulty", ["easy", "moderate", "hard", "brutal", "unknown"].map(d => [d, P.DIFF[d]])],
  // only when a game has a time to 100% (your own times; there's no outside source any more)
  ...(L.games.some(g => g.est_left_h != null) || (LF && LF.time.size) ? [["time", "Time left", P.TIME_BUCKETS.map(([k, l]) => [k, l])]] : []),
  ["play", "Play time", P.PLAY_BUCKETS.map(([k, l]) => [k, l])],
  ["ctrl", "Controller", [["full", "Full support"], ["partial", "Partial"], ["none", "None"], ["unknown", "Unknown"]]],
  ["deck", "Steam Deck", [["verified", "Verified"], ["playable", "Playable"], ["unsupported", "Unsupported"], ["unknown", "Unknown"]]],
  ...(L.local ? [["inst", "Installed", [["yes", "Installed"], ["no", "Not installed"]]]] : []),
  ...((L.collections || []).some(c => !c.dynamic) ? [["coll", "Steam collections", L.collections.filter(c => !c.dynamic).map(c => [c.id, c.name, c.appids.length])]] : []),
  ["genres", "Genre", L.genres.slice(0, 40).map(([g, n]) => [g, g, n])],   // the 40 most common tags
];
/* 3D tilt for covers: follows the mouse, with a soft light sheen */
function tilt(root) {
  root.addEventListener("mousemove", e => {
    const art = e.target.closest(".sh-cov-art"); if (!art) return;
    const r = art.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    art.style.transform = `perspective(700px) rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 16).toFixed(2)}deg) scale(1.06)`;
    art.style.setProperty("--gx", `${(x + .5) * 100}%`); art.style.setProperty("--gy", `${(y + .5) * 100}%`);
  });
  root.addEventListener("mouseout", e => {
    const art = e.target.closest(".sh-cov-art"); if (art && !art.contains(e.relatedTarget)) art.style.transform = "";
  });
}
const LIB_STEP = 20;
let gridObs = null;
/* Library's "Group by" (like Steam's collapsible sections in All games) */
const LIB_GROUPBY = [["none", "Nothing"], ["status", "Status"], ["recent", "Recent activity"], ["diff", "Difficulty"], ["coll", "Steam collections"]];
let libGroup = localStorage.getItem("shelf.libGroup") || "none";
const libShut = new Set(JSON.parse(localStorage.getItem("shelf.libShut") || "[]"));
const COV_MIN = 110, COV_MAX = 240;
let covW = Math.max(COV_MIN, Math.min(COV_MAX, +localStorage.getItem("shelf.coverW") || 150));
/* [key, label, games] sections of an already filtered and sorted list; a game can be in several collections */
function libSections(list, L, by) {
  if (by === "status") return STATUS_GROUPS().map(([k, l]) => [k, l, list.filter(g => statusOf(g) === k)]).filter(x => x[2].length);
  if (by === "diff") {
    const order = ["easy", "moderate", "hard", "brutal", "unknown", "done", "none"];
    const key = g => g.no_ach ? "none" : g.done ? "done" : order.includes(g.diff) ? g.diff : "unknown";
    return order.map(k => [k, k === "none" ? "No achievements" : P.DIFF[k], list.filter(g => key(g) === k)]).filter(x => x[2].length);
  }
  if (by === "recent") {
    const order = [], seen = new Set();
    [...list].sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).forEach(g => { const l = recentLabel(g.last_played); if (!seen.has(l)) { seen.add(l); order.push(l); } });
    return order.map(l => [l, l, list.filter(g => recentLabel(g.last_played) === l)]);
  }
  if (by === "coll") {
    const colls = (L.collections || []).filter(c => !c.dynamic).sort((a, b) => a.name.localeCompare(b.name));
    const inAny = new Set(colls.flatMap(c => c.appids));
    return [...colls.map(c => { const ids = new Set(c.appids); return [c.id, c.name, list.filter(g => ids.has(g.appid))]; }),
      ["_none", "Not in a collection", list.filter(g => !inAny.has(g.appid))]].filter(x => x[2].length);
  }
  return [["all", "", list]];
}
async function pLibrary(main) {
  if (!S.has_data) return pConnect(main);
  const L = await P.data.lib();
  LF = LF || P.freshFilters();
  const F = LF, groups = LIB_GROUPS(L);
  // the time sorts only mean something once a game has a time to 100% (your own)
  const timed = L.games.some(g => g.est_left_h != null || g.c100_h != null);
  const sorts = Object.entries(P.SORTS).filter(([k]) => timed || !["left", "c100"].includes(k));
  if (!sorts.some(([k]) => k === F.sort)) F.sort = "recent";
  const hasColl = (L.collections || []).some(c => !c.dynamic);
  const groupBys = LIB_GROUPBY.filter(([k]) => k !== "coll" || hasColl);
  if (!groupBys.some(([k]) => k === libGroup)) libGroup = "none";
  main.innerHTML = `<div class="sh-page sh-libpage">
    <div class="sh-lib-head"><h2><span id="shLibT"></span> <span class="sh-count" id="shCnt"></span></h2>
      <a class="sh-btn ghost small" href="#/next" title="A few quick choices, then a ranked pick">${I.flag}What next?</a>
      <button class="sh-fbtn sh-ftoggle ${filtersOpen ? "open" : ""}" id="shFOpen">${I.filter}Filters<b id="shFN" hidden></b>${I.down}</button>
      <label class="sh-fsearch">${I.search}<input id="shLQ" placeholder="Search by name" value="${esc(F.q)}"></label>
      <label class="sh-sortby">Sort by <select class="sh-select" id="shSort">${sorts.map(([k, [l]]) => `<option value="${k}" ${F.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="sh-sortby">Group by <select class="sh-select" id="shGroup">${groupBys.map(([k, l]) => `<option value="${k}" ${libGroup === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <button class="sh-link sh-lgrp-all" id="shShutAll" hidden></button>
      <label class="sh-covsize" title="Cover size">${I.stack}<input type="range" id="shCovW" min="${COV_MIN}" max="${COV_MAX}" step="10" value="${covW}" aria-label="Cover size"></label></div>
    <div class="sh-fpanel" id="shFPanel" ${filtersOpen ? "" : "hidden"}>
      ${groups.map(([k, l, opts]) => `<div class="sh-fgrp ${k === "genres" ? "wide" : ""}"><h4>${l}</h4><div class="sh-fopts">${opts.map(([v, lab, n]) =>
        `<label><input type="checkbox" data-k="${k}" value="${esc(v)}" ${F[k].has(v) ? "checked" : ""}><span>${esc(lab)}</span>${n != null ? `<em>${n}</em>` : ""}</label>`).join("")}</div></div>`).join("")}
      <div class="sh-fgrp"><h4>Achievements</h4><div class="sh-fopts"><label><input type="checkbox" id="shNoOnline" ${F.noOnline ? "checked" : ""}><span>Hide games with online achievements left</span></label></div>
        <p class="sh-dim small">Games without achievements: pick <b>All games</b> in the list's dropdown at the top left.</p></div>
    </div>
    <div class="sh-fchips" id="shFChips"></div>
    <div class="sh-libgrid" id="shGrid" style="--cov-w:${covW}px"></div></div>`;
  const label = (k, v) => ((groups.find(g => g[0] === k) || [, , []])[2].find(o => o[0] === v) || [v, v])[1];
  const draw = () => {
    if (P.route.name !== "library" || !$("#shGrid")) return;   // left the page (Back/Forward can bring it back)
    const list = P.filterGames(shownGames(L), F), n = P.filterCount(F);
    $("#shLibT").textContent = side.show === "ach" ? "All games" : SHOW.find(([k]) => k === side.show)[1];
    $("#shCnt").textContent = `(${list.length})`;
    $("#shFN").hidden = !n; $("#shFN").textContent = n;
    // the left list's dropdown and installed toggle narrow this page too: shown as chips you can remove
    const chips = [...(side.show !== "ach" ? [["show", "", `Showing: ${SHOW.find(([k]) => k === side.show)[1]}`]] : []),
      ...(side.installed ? [["installed", "", "Installed only"]] : []),
      ...groups.flatMap(([k]) => [...F[k]].map(v => [k, v, label(k, v)])), ...(F.noOnline ? [["noOnline", "", "No online achievements"]] : [])];
    $("#shFChips").innerHTML = chips.length ? chips.map(([k, v, l]) => `<button data-ck="${k}" data-cv="${esc(v)}">${esc(l)}${I.x}</button>`).join("") + `<button class="sh-link" id="shClear">Clear all</button>` : "";
    $$("[data-ck]", main).forEach(b => b.onclick = () => {
      const k = b.dataset.ck;
      if (k === "show") return sideChange({ show: "ach" });
      if (k === "installed") return sideChange({ installed: false });
      if (k === "noOnline") F.noOnline = false; else F[k].delete(b.dataset.cv);
      const box = k === "noOnline" ? $("#shNoOnline") : $$(`#shFPanel input[data-k="${k}"]`).find(i => i.value === b.dataset.cv);
      if (box) box.checked = false; draw();
    });
    const clr = $("#shClear"); if (clr) clr.onclick = () => { LF = P.freshFilters(); LF.q = F.q; LF.sort = F.sort; side.show = "ach"; side.installed = false; sideChange({}); pLibrary(main); };
    const secs = libSections(list, L, libGroup), grouped = libGroup !== "none";
    const sa = $("#shShutAll"); sa.hidden = !grouped || !list.length;
    const allShut = secs.every(([k]) => libShut.has(libGroup + ":" + k));
    sa.textContent = allShut ? "Expand all" : "Collapse all";
    sa.onclick = () => { secs.forEach(([k]) => allShut ? libShut.delete(libGroup + ":" + k) : libShut.add(libGroup + ":" + k)); saveShut(); draw(); };
    // 20 covers at a time across the sections: more are added when you scroll near the end
    const root = $("#shGrid");
    if (gridObs) gridObs.disconnect();
    root.innerHTML = list.length ? "" : `<div class="sh-empty">No games match${side.installed || side.show !== "ach" ? " (the list's dropdown or installed toggle at the top left also narrows this)" : " these filters"}.</div>`;
    if (!list.length) return;
    let si = 0, gi = 0, grid = null;
    const more = () => {
      $(".sh-grid-more", root)?.remove();
      let budget = LIB_STEP;
      while (budget > 0 && si < secs.length) {
        const [k, l, gs] = secs[si], shut = grouped && libShut.has(libGroup + ":" + k);
        if (!grid) {
          if (grouped) root.insertAdjacentHTML("beforeend", `<section class="sh-lgrp ${shut ? "shut" : ""}"><button class="sh-lgrp-h" data-lg="${esc(k)}">${I.down}<span>${esc(l)}</span><em>(${gs.length})</em></button><div class="sh-grid"></div></section>`);
          else root.insertAdjacentHTML("beforeend", `<div class="sh-grid"></div>`);
          grid = root.lastElementChild.matches(".sh-grid") ? root.lastElementChild : $(".sh-grid", root.lastElementChild);
        }
        if (shut) { si++; gi = 0; grid = null; continue; }
        const next = gs.slice(gi, gi + budget);
        grid.insertAdjacentHTML("beforeend", next.map(g => cover(g)).join(""));
        gi += next.length; budget -= next.length;
        if (gi >= gs.length) { si++; gi = 0; grid = null; }
      }
      $$(".sh-lgrp-h", root).forEach(h => h.onclick = () => {
        const id = libGroup + ":" + h.dataset.lg; libShut.has(id) ? libShut.delete(id) : libShut.add(id); saveShut(); draw();
      });
      if (si < secs.length) { root.insertAdjacentHTML("beforeend", `<div class="sh-grid-more"></div>`); gridObs.observe($(".sh-grid-more", root)); }
    };
    gridObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { rootMargin: "600px 0px" });
    more();
  };
  const saveShut = () => localStorage.setItem("shelf.libShut", JSON.stringify([...libShut].slice(-300)));
  libDraw = draw;
  $("#shFOpen").onclick = () => { filtersOpen = !filtersOpen; $("#shFPanel").hidden = !filtersOpen; $("#shFOpen").classList.toggle("open", filtersOpen); };
  $$("#shFPanel input[data-k]").forEach(i => i.onchange = () => { const s = F[i.dataset.k]; i.checked ? s.add(i.value) : s.delete(i.value); draw(); });
  $("#shNoOnline").onchange = e => { F.noOnline = e.target.checked; draw(); };
  $("#shSort").onchange = e => { F.sort = e.target.value; draw(); };
  $("#shGroup").onchange = e => { libGroup = e.target.value; localStorage.setItem("shelf.libGroup", libGroup); draw(); };
  $("#shCovW").oninput = e => { covW = +e.target.value; $("#shGrid").style.setProperty("--cov-w", covW + "px"); localStorage.setItem("shelf.coverW", covW); };
  $("#shLQ").oninput = P.debounce(e => { F.q = e.target.value; draw(); }, 120);
  tilt($("#shGrid"));
  draw();
}

/* ------------------------------------------------------------------ *
 *  GAME PAGE
 * ------------------------------------------------------------------ */
let achSort = "easy", achSet = { appid: 0, id: null };   // achSet: the set the list is filtered to
async function pGame(main, arg) {
  const g = await P.data.game(+arg);
  // games without achievements (or not owned) have no game page here: show their store page instead
  if (!g) { history.replaceState(null, "", `#/app/${+arg}`); return P.rerender(); }
  const sid = g.steamid;
  main.innerHTML = `<div class="sh-game">
    <div class="sh-hero">${P.img(g, "hero", { fallback: "header", cls: "sh-hero-img" })}<div class="sh-hero-shade"></div>
      <div class="sh-logo">${P.img(g, "logo", { fallback: "text", cls: "sh-logo-img", alt: g.name })}</div></div>
    <div class="sh-bar">
      ${playBtn(g)}
      <div class="sh-bstat"><i>${I.trophy}</i><div><label>Achievements</label><b>${g.unlocked}/${g.total_ach}</b>${pctBar(g.pct, "mini " + (g.done ? "gold" : ""))}</div></div>
      <div class="sh-bstat"><i>${I.grind}</i><div><label>Time to 100%</label><b>${g.done ? "Done" : g.est_left_h == null ? "No estimate" : "≈ " + P.hrs(g.est_left_h)}</b></div></div>
      <div class="sh-bstat"><i>${I.difficulty}</i><div><label>Difficulty</label>${diffTag(g)}</div></div>
      <div class="sh-bstat"><i>${I.play}</i><div><label>Play time</label><b>${P.hrs(g.playtime_h)}</b></div></div>
      <div class="sh-bstat lp"><i>${I.refresh}</i><div><label>Last played</label><b>${g.last_played ? P.fmtDate(g.last_played) : "Never"}</b></div></div>
      ${g.installed && g.size ? `<div class="sh-bstat sz"><i>${I.download}</i><div><label>Size on disk</label><b>${P.bytes(g.size)}</b></div></div>` : ""}
      <div class="sh-bar-r">
        <button class="sh-ico big ${g.tracked ? "on" : ""}" id="shTrack" title="${g.tracked ? "Stop tracking" : "Track this game"}">${g.tracked ? I.star : I.starO}</button>
        <a class="sh-ico big" href="#/app/${g.appid}" title="Store page">${I.ext}</a>
        <button class="sh-ico big" id="shMore" title="More">${I.gear}</button></div>
    </div>
    <div class="sh-sub">${flagTags(g)}<div class="sh-goalchip" id="shGoalChip"></div><span class="sh-sub-sp"></span><div class="sh-friends-mini" id="shFrMini"></div></div>
    <div class="sh-cols"><div class="sh-colmain">
      <section class="sh-panel sh-achs"><header><div class="sh-tabs2 sh-achview"><button data-av="list">Achievements</button><button data-av="plan">Hunt plan</button></div>
        <span class="sh-dim">You've unlocked ${g.unlocked}/${g.total_ach} (${g.pct.toFixed(0)}%)</span>
        <select class="sh-select small" id="shAchSort"><option value="easy">Easiest first</option><option value="rare">Rarest first</option><option value="name">Name</option></select></header>
        ${pctBar(g.pct, "wide " + (g.done ? "gold" : ""))}${g.online?.n && !g.online.only ? `<div class="sh-onlrow"><button class="sh-onl ${g.online.skip ? "" : "on"}" id="shOnline" title="${g.online.skip ? "Online achievements are left out of your hunt plan, checklist and difficulty. Click to count them" : "Click to skip online achievements in this game (they leave your hunt plan, checklist and difficulty)"}">${I.online}Online achievements <b>${g.online.skip ? `Skipped (${g.skipped_left} left)` : "Counted"}</b></button></div>` : ""}${(g.set_list || []).length ? `<div class="sh-sets" id="shSets"></div>` : ""}<div id="shAchList"></div></section>
      <section class="sh-panel sh-gx"><header><div class="sh-tabs2"><button data-gx="news">News</button><button data-gx="tips">Tips &amp; tricks</button><button data-gx="videos">Videos</button></div>
        <button class="sh-ico" id="shGxRef" title="Reload">${I.refresh}</button></header><div id="shGx" class="sh-dim small">Loading…</div></section>
      </div>
      <div class="sh-colside">
        <section class="sh-panel"><header><h3>Notes</h3></header>
          <textarea class="sh-input sh-notes" id="shNote" rows="5" maxlength="100000" placeholder="Routes, reminders, which save to use…">${esc(g.note.text || "")}</textarea>
          <div id="shWorking"></div></section>
        <section class="sh-panel sh-time" id="shTimeP"></section>
        <section class="sh-panel sh-fc-p" id="shFcP"></section>
        <section class="sh-panel sh-sess-p" id="shSessP" hidden></section>
        <section class="sh-panel sh-shots-p" id="shShotsP" hidden></section>
        <section class="sh-panel" id="shFrPanel" ${g.has_friends ? "" : "hidden"}><header><h3>Friends</h3></header><div id="shFrList" class="sh-dim">Loading…</div></section>
        <section class="sh-panel"><header><h3>Info</h3></header><dl class="sh-info">
          ${g.genres.length ? `<dt>Genre</dt><dd>${g.genres.map(esc).join(", ")}</dd>` : ""}
          ${g.developers.length ? `<dt>Developer</dt><dd>${g.developers.map(esc).join(", ")}</dd>` : ""}
          <dt>Controller</dt><dd>${P.CTRL[g.controller] || "Unknown"}</dd><dt>Steam Deck</dt><dd>${P.DECK[g.deck] || "Unknown"}</dd></dl>
          <div class="sh-links"><a href="https://steamcommunity.com/app/${g.appid}/guides/">Guides ${I.ext}</a>
          ${sid ? `<a href="https://steamcommunity.com/profiles/${sid}/stats/${g.appid}/achievements">Your achievements on Steam ${I.ext}</a>` : ""}</div></section>
      </div></div></div>`;
  wirePlay(g);
  drawGameForecast(g);
  $("#shTrack").onclick = () => P.actions.track(g.appid, !g.tracked);
  $("#shMore").onclick = e => menu(e.currentTarget, [
    { label: g.tracked ? "Stop tracking" : "Track this game", on: () => P.actions.track(g.appid, !g.tracked) },
    { label: "Set a deadline…", on: () => editDeadline({ appid: g.appid }, g) },
    { label: "Share card…", hint: g.done ? "Perfect game" : `${g.unlocked}/${g.total_ach}`, on: () => P.shareCard("game", g, `${g.name} ${g.done ? "100%" : "progress"}`) },
    { label: "Open in-game companion", hint: (S.settings.companion || {}).hotkey || "Ctrl+Shift+Tab", on: () => P.settingsApi.openCompanion(g.appid) },
    { label: "Hide from library", on: () => P.actions.hide(g.appid, true).then(() => P.go("library")) },
    ...(g.installed ? [{ label: `Uninstall…${g.size ? ` (${P.bytes(g.size)})` : ""}`, hint: "Steam asks first", on: () => P.actions.uninstall(g.appid) }]
      : [{ label: "Install…", on: () => P.actions.install(g.appid, g.name) }]),
    { sep: true },
    { label: "Store page", on: () => P.actions.openUrl(`https://store.steampowered.com/app/${g.appid}`) },
    { label: "Guides", on: () => P.actions.openUrl(`https://steamcommunity.com/app/${g.appid}/guides/`) },
  ], { align: "right" });
  $("#shAchSort").value = achSort;
  $("#shAchSort").onchange = e => { achSort = e.target.value; drawAchs(g); };
  $("#shNote").oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working); };
  drawAchs(g);
  if (g.has_friends) drawFriends(g);
  drawGx(g);
  drawGameTime(g);
  drawGameShots(g);
  drawGameSessions(g);
  drawGoalChip(g);
}
/* your Steam screenshots of this game, with a full-size viewer */
async function drawGameShots(g) {
  const r = await P.data.screenshots(g.appid).catch(() => null);
  const el = $("#shShotsP");
  if (!el || !r || !r.shots.length || P.route.name !== "game" || +P.route.arg !== g.appid) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Your screenshots</h3><span class="sh-count">(${r.shots.length})</span><button class="sh-link" id="shShotDir">Show folder</button></header>
    <div class="sh-shots">${r.shots.slice(0, 9).map((x, i) => `<button data-shot="${i}" title="${P.fmtDate(x.t)}"><img src="${shotUrl(g.appid, x, true)}" alt="" loading="lazy"></button>`).join("")}</div>
    ${r.shots.length > 9 ? `<button class="sh-link" data-shot="0">See all ${r.shots.length}</button>` : ""}`;
  $$("[data-shot]", el).forEach(b => b.onclick = () => openShots(g.appid, r.shots, +b.dataset.shot, g.name));
  $("#shShotDir", el).onclick = () => P.api.open_screenshot_folder(g.appid);
}
const shotUrl = (appid, x, thumb) => `${P.artBase}/shot/${appid}/${encodeURIComponent(x.name)}${thumb && x.thumb ? "?thumb=1" : ""}`;
function openShots(appid, shots, i, name) {
  const ov = P.overlay(`<div class="sh-lb"><button class="sh-ico sh-lb-x" title="Close (Esc)">${I.x}</button>
    <button class="sh-lb-nav prev" title="Previous (←)">${I.left}</button><figure><img alt=""><figcaption></figcaption></figure>
    <button class="sh-lb-nav next" title="Next (→)">${I.right}</button>
    <div class="sh-lb-strip">${shots.map((x, k) => `<button data-k="${k}"><img src="${shotUrl(appid, x, true)}" alt="" loading="lazy"></button>`).join("")}</div></div>`, "sh-lb-ov");
  const show = k => {
    i = (k + shots.length) % shots.length; const x = shots[i];
    $("figure img", ov).src = shotUrl(appid, x, false);
    $("figcaption", ov).textContent = `${name ? name + " · " : ""}${new Date(x.t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}${x.w ? ` · ${x.w}×${x.h}` : ""} · ${i + 1} of ${shots.length}`;
    $$("[data-k]", ov).forEach(b => b.classList.toggle("on", +b.dataset.k === i));
    $(`[data-k="${i}"]`, ov)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  $(".sh-lb-x", ov).onclick = () => P.closeOverlay();
  $(".prev", ov).onclick = () => show(i - 1); $(".next", ov).onclick = () => show(i + 1);
  $$("[data-k]", ov).forEach(b => b.onclick = () => show(+b.dataset.k));
  const key = e => { if (!ov.isConnected) return document.removeEventListener("keydown", key); if (e.key === "ArrowLeft") show(i - 1); if (e.key === "ArrowRight") show(i + 1); };
  document.addEventListener("keydown", key);
  show(i);
}
/* play sessions Popped logged for this game */
async function drawGameSessions(g) {
  const r = await P.data.sessions(g.appid).catch(() => null);
  const el = $("#shSessP");
  if (!el || !r || P.route.name !== "game" || +P.route.arg !== g.appid) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Play sessions</h3>${r.count ? `<span class="sh-count">(${r.count})</span><a class="sh-link" href="#/me/sessions">All sessions</a>` : ""}</header>
    ${r.count ? `<div class="sh-dim small">${P.mins(r.minutes)} logged by Popped${r.since ? ` since ${P.fmtDate(r.since)}` : ""}</div>
      <div class="sh-sess-list">${r.sessions.slice(0, 6).map(sessRow).join("")}</div>`
      : `<div class="sh-dim small">Popped logs each session while it runs (in the window or in the background for popups). None for this game yet.</div>`}`;
}
const sessRow = x => `<div class="sh-sess-r ${x.live ? "live" : ""}"><b>${new Date(x.start * 1000).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</b>
  <span>${new Date(x.start * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}–${x.live ? "now" : new Date(x.end * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span><em>${P.mins(x.minutes)}</em></div>`;

/* Play / Install / Update / Downloading button, from Steam's own install state */
function playBtn(g) {
  const st = g.inst_state;
  if (g.installed === false && st !== "downloading" && st !== "paused")
    return `<button class="sh-play install" id="shPlay" data-act="install">${I.download}Install</button>`;
  if (st === "downloading" || st === "paused")
    return `<button class="sh-play busy" id="shPlay" data-act="downloads">${I.download}${st === "paused" ? "Paused" : "Downloading"}${g.dl_pct != null ? ` ${g.dl_pct}%` : ""}</button>`;
  return `<button class="sh-play" id="shPlay" data-act="play" ${st === "update" ? `title="Steam updates the game first"` : ""}>${I.play}${st === "update" ? "Update & play" : "Play"}</button>`;
}
function wirePlay(g) {
  const b = $("#shPlay"); if (!b) return;
  b.onclick = () => b.dataset.act === "install" ? P.actions.install(g.appid, g.name)
    : b.dataset.act === "downloads" ? P.actions.openUrl("steam://open/downloads") : P.actions.play(g.appid, g.name);
}

/* Hunt plan: your order for the game (drag rows), auto order = missables first, grind last, else easiest */
function drawPlan(g) {
  const el = $("#shAchList");
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const order = P.planOrder(g), doneN = order.filter(a => by[a].achieved).length;
  const next = order.filter(a => !by[a].achieved);
  el.innerHTML = `<div class="sh-plan-h"><span><b>${doneN}</b> of ${order.length} done${g.est_left_h ? ` · ≈ ${P.hrs(g.est_left_h)} left` : ""}${(g.plan || []).length ? "" : " · auto order"}</span>
      <button class="sh-btn ghost small" id="shPlanAuto" title="Missables first, grind last, otherwise easiest first">Auto order</button>
      ${next.length ? `<button class="sh-btn small" id="shPlanGoal">${I.flag}Next 3 as session goal</button>` : ""}</div>
    <div class="sh-plan">${order.map((api, i) => { const a = by[api]; return `<div class="sh-plan-r ${a.achieved ? "done" : ""} ${spoiler(a) ? "spoiler" : ""}" draggable="true" data-api="${esc(api)}">
      <i class="sh-plan-grip" title="Drag to reorder">${I.grip}</i><em class="sh-plan-n">${i + 1}</em>
      <span class="sh-plan-c">${a.achieved ? I.check : ""}</span>
      <div class="sh-ach-ico sm ${a.achieved ? "" : "gray"}" style="${a.icon ? `background-image:url('${esc(P.cached(a.achieved ? a.icon : a.icongray || a.icon))}')` : ""}"></div>
      <div class="sh-ach-t"><b>${esc(a.name)}</b><span>${esc(a.desc || "")}</span>${progBar(a, "sm")}</div>
      ${(a.flags || []).filter(f => f === "missable" || f === "grind").map(f => `<span class="sh-flag">${P.FLAGS[f]}</span>`).join("")}
      <b class="sh-plan-p">${a.pct == null ? "–" : a.pct + "%"}</b></div>`; }).join("")}</div>`;
  const save = () => { g.plan = $$(".sh-plan-r", el).map(r => r.dataset.api); P.actions.savePlan(g.appid, g.plan); drawPlan(g); };
  let drag = null;
  $$(".sh-plan-r", el).forEach(r => {
    r.ondragstart = e => { drag = r; r.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; };
    r.ondragend = () => { r.classList.remove("dragging"); drag = null; };
    r.ondragover = e => { e.preventDefault(); if (!drag || drag === r) return; const box = r.getBoundingClientRect(); r.parentNode.insertBefore(drag, e.clientY < box.top + box.height / 2 ? r : r.nextSibling); };
    r.ondrop = e => { e.preventDefault(); save(); };
    r.onclick = e => { if (!e.target.closest(".sh-plan-grip")) openAch(g, r.dataset.api); };
  });
  $("#shPlanAuto", el).onclick = () => { g.plan = []; P.actions.savePlan(g.appid, []); drawPlan(g); };
  $("#shPlanGoal", el)?.addEventListener("click", async () => { g.session_goal = next.slice(0, 3); await P.actions.setGoal(g.appid, g.session_goal); drawGoalChip(g); });
}

/* Session goal: achievements to go for this session; the live session timer ticks them off */
function drawGoalChip(g) {
  const el = $("#shGoalChip"); if (!el) return;
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const goal = (g.session_goal || []).filter(a => by[a]);
  el.innerHTML = goal.length ? `${I.flag}<span>Session goal: ${goal.map(a => `<b class="${by[a].achieved ? "done" : ""}">${esc(by[a].name)}</b>`).join(", ")}</span><button class="sh-link" id="shGoalEdit">Change</button>`
    : `<button class="sh-link" id="shGoalEdit">${I.flag}Set a session goal</button>`;
  $("#shGoalEdit", el).onclick = () => pickGoal(g);
}
function pickGoal(g) {
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const cand = P.planOrder(g).filter(a => !by[a].achieved);
  const sel = new Set(g.session_goal || []);
  const ov = P.overlay(`<div class="sh-goalpick"><h3>Session goal</h3><p class="sh-dim small">Pick what you want to unlock this session (up to 12). The session timer at the top ticks them off as they pop.</p>
    <div class="sh-goal-list">${cand.map(a => `<label class="${spoiler(by[a]) ? "spoiler" : ""}"><input type="checkbox" value="${esc(a)}" ${sel.has(a) ? "checked" : ""}>
      <i class="sh-ficon" style="${by[a].icon ? `background-image:url('${esc(P.cached(by[a].icongray || by[a].icon))}')` : ""}"></i><div><b>${esc(by[a].name)}</b><span>${esc(by[a].desc || "")}</span></div><em>${by[a].pct ?? "–"}%</em></label>`).join("")
      || `<div class="sh-dim">Nothing left to unlock.</div>`}</div>
    <div class="sh-goal-acts"><button class="sh-btn ghost" id="gpClear">Clear goal</button><span class="sh-sp"></span><button class="sh-btn ghost" id="gpCancel">Cancel</button><button class="sh-btn primary" id="gpSave">Save goal</button></div></div>`, "sh-goal-ov");
  const boxes = $$("input[type=checkbox]", ov);
  boxes.forEach(b => b.onchange = () => { if (boxes.filter(x => x.checked).length > 12) b.checked = false; });
  $("#gpCancel", ov).onclick = () => P.closeOverlay();
  $("#gpClear", ov).onclick = async () => { g.session_goal = []; P.closeOverlay(); await P.actions.setGoal(g.appid, []); drawGoalChip(g); };
  $("#gpSave", ov).onclick = async () => { g.session_goal = boxes.filter(b => b.checked).map(b => b.value); P.closeOverlay(); await P.actions.setGoal(g.appid, g.session_goal); drawGoalChip(g); };
}

/* Achievement detail panel (slides in from the right) */
async function openAch(g, api) {
  const a = g.achievements.find(x => x.api === api);
  if (!a) return;
  const pinned = () => (g.pins || []).includes(api);
  const working = () => (g.note.working || []).includes(api);
  const ico = a.achieved ? a.icon : (a.icongray || a.icon);
  const q = encodeURIComponent(`${g.name} ${a.name}`);
  const ov = P.overlay(`<div class="sh-achp ${spoiler(a) ? "spoiler" : ""}">
    <button class="sh-ico sh-achp-x" title="Close (Esc)">${I.x}</button>
    <div class="sh-achp-top"><div class="sh-achp-ico ${a.achieved ? "" : "gray"}" style="${ico ? `background-image:url('${esc(P.cached(ico))}')` : ""}">${ico ? "" : I.trophy}</div>
      <div><div class="sh-achp-game"><a href="#/game/${g.appid}">${esc(g.name)}</a></div>
        <h2 class="sh-spoil">${esc(a.name)}</h2><p class="sh-spoil">${esc(a.desc || "No description.")}</p>
        ${spoiler(a) ? `<button class="sh-btn ghost small" id="achReveal">Reveal hidden achievement</button>` : ""}</div></div>
    <div class="sh-achp-stats">
      <div><label>Status</label><b class="${a.achieved ? "ok" : ""}">${a.achieved ? `Unlocked ${a.t ? P.fmtDate(a.t) : ""}` : "Locked"}</b></div>
      <div><label>Players who have it</label><b>${a.pct == null ? "Unknown" : a.pct + "%"}</b></div>
      <div><label>Rarity</label><b class="rar-${(P.rarity(a.pct)).replace(/\s/g, "").toLowerCase()}">${P.rarity(a.pct)}</b></div>
      ${setOf(a, g) ? `<div><label>Achievement set</label><b>${esc(P.setName(setOf(a, g).name, g.name))}${setOf(a, g).skip ? " (skipped)" : ""}</b></div>` : ""}
      ${a.archived ? `<div><label>Archived</label><b>Retired by the developer</b></div>` : ""}</div>
    ${pctBar(a.pct, a.pct == null ? "" : a.pct < 1 ? "r4" : a.pct < 5 ? "r3" : a.pct < 20 ? "r2" : "r1")}
    ${a.prog && !a.achieved ? `<section><h4>Your progress</h4>${progBar(a, "big")}</section>` : ""}
    ${(a.flags || []).length ? `<div class="sh-ach-f">${a.flags.map(f => `<span class="sh-flag" title="${esc(P.FLAG_HINT[f] || "")}">${I[f] || ""}${P.FLAGS[f] || f}</span>`).join("")}</div>` : ""}
    <div class="sh-achp-acts">
      <button class="sh-btn ${pinned() ? "" : "primary"}" id="achPin">${I.pin}${pinned() ? "Unpin from Home" : "Pin to Home"}</button>
      ${a.achieved ? "" : `<button class="sh-btn ghost" id="achWork">${working() ? I.star : I.starO}${working() ? "Working on it" : "Mark as working on it"}</button>
        <button class="sh-btn ghost" id="achDl">${I.cal}${(g.deadlines || []).some(d => d.api === api && !d.done) ? "Deadline set" : "Set a deadline"}</button>`}</div>
    <section><h4>Your note</h4><textarea class="sh-input sh-achp-note" id="achNote" maxlength="100000" placeholder="Tips, where you left off, what's left…">${esc(g.ach_notes?.[api] || "")}</textarea></section>
    <section id="achFr"></section>
    <section><h4>Video guides from YouTube</h4><div id="achVids" class="sh-dim small">Searching YouTube…</div></section>
    <section><h4>Steam guides and threads for “${esc(a.name)}”</h4><div class="sh-dim small sh-achp-hint">Steam's own search results; guides may cover more than this achievement.</div><div id="achGuides" class="sh-dim small">Searching Steam…</div>
      <div class="sh-tiplinks"><a href="https://www.youtube.com/results?search_query=${q}+achievement">More on YouTube ${I.ext}</a>
        <a href="https://truesteamachievements.com/searchresults.aspx?search=${encodeURIComponent(a.name)}">TrueSteamAchievements ${I.ext}</a>
        <a href="https://www.reddit.com/search/?q=${q}">Reddit ${I.ext}</a></div></section></div>`, "sh-achp-ov");
  const box = $(".sh-achp", ov);
  $(".sh-achp-x", ov).onclick = () => P.closeOverlay();
  ov.addEventListener("click", e => { if (e.target.closest("a[href^='#/']")) P.closeOverlay(); });
  $("#achReveal", ov)?.addEventListener("click", e => { box.classList.remove("spoiler"); e.target.remove(); });
  $("#achPin", ov).onclick = async e => {
    const on = !pinned();
    g.pins = on ? [...(g.pins || []), api] : (g.pins || []).filter(x => x !== api);
    e.currentTarget.className = `sh-btn ${on ? "" : "primary"}`; e.currentTarget.innerHTML = `${I.pin}${on ? "Unpin from Home" : "Pin to Home"}`;
    await P.actions.pin(g.appid, api, on); drawAchs(g);
  };
  $("#achWork", ov)?.addEventListener("click", e => {
    const w = new Set(g.note.working || []); w.has(api) ? w.delete(api) : w.add(api);
    g.note.working = [...w]; P.actions.saveNote(g.appid, g.note.text, g.note.working);
    e.currentTarget.innerHTML = `${working() ? I.star : I.starO}${working() ? "Working on it" : "Mark as working on it"}`; drawAchs(g);
  });
  $("#achDl", ov)?.addEventListener("click", () => editDeadline((g.deadlines || []).find(d => d.api === api && !d.done) || { appid: g.appid, api }, g));
  $("#achNote", ov).oninput = e => { g.ach_notes = { ...(g.ach_notes || {}), [api]: e.target.value }; P.actions.saveAchNote(g.appid, api, e.target.value); };
  $("#achNote", ov).onblur = () => drawAchs(g);
  if (g.has_friends) P.data.friendsFor(g.appid).then(fr => {
    const el = $("#achFr", ov); if (!el) return;
    const have = fr.filter(f => (f.got || []).includes(api));
    el.innerHTML = `<h4>Friends who have it <span class="sh-count">(${have.length} of ${fr.length})</span></h4>${have.length
      ? `<div class="sh-achp-fr">${have.map(f => `<a href="#/friend/${f.steamid}" title="${esc(f.name)}">${av(f)}<span>${esc(f.name)}</span></a>`).join("")}</div>`
      : `<div class="sh-dim small">${fr.length ? "None of your friends who own this game have it yet." : "None of your loaded friends own this game."}</div>`}`;
  }).catch(() => {});
  if (P.IS_WEB) { ["#achVids", "#achGuides"].forEach(k => { const el = $(k, ov); if (el) { el.className = "sh-dim small"; el.textContent = "Video guides and Steam guide search are in the Windows app."; } }); }
  else P.data.videos(g.appid, a.name).then(r => {
    const el = $("#achVids", ov); if (!el) return;
    const items = (r.items || []).slice(0, 4);
    el.className = "sh-vlist";
    el.innerHTML = items.length ? P.videoRows(items, "pc-vrow sh-vrow") : P.videoEmpty(r, "pc-vempty sh-dim small");
    P.wireVideoRows(el, r.items || []);
  }).catch(() => { const el = $("#achVids", ov); if (el) el.textContent = "Couldn't reach YouTube right now."; });
  if (!P.IS_WEB) P.data.achSearch(g.appid, a.name).then(r => {
    const el = $("#achGuides", ov); if (!el) return;
    const items = [...(r.guides || []).map(x => ({ ...x, kind: "Guide" })), ...(r.threads || []).map(x => ({ ...x, kind: "Thread" }))];
    el.className = "";
    el.innerHTML = items.length ? items.map(x => `<a class="sh-tip" href="${esc(P.readHref(x.url) || x.url)}"><b>${esc(x.title)}</b><span><em class="sh-tag">${x.kind}</em>${x.replies != null ? ` ${P.plural(x.replies, "reply", "replies")}` : ""}</span></a>`).join("")
      : `<div class="sh-dim small">Steam found no guides or threads for it.</div>`;
  }).catch(() => { const el = $("#achGuides", ov); if (el) el.textContent = "Couldn't search Steam right now."; });
}

/* News + Tips & tricks for one game (under the achievements) */
let gxTab = "news";
const inSteam = url => "steam://openurl/" + url;
const inReader = url => P.readHref(url) || inSteam(url);   // guides and threads open in the in-app reader
async function drawGx(g, force) {
  const el = $("#shGx");
  $$("[data-gx]").forEach(b => { b.classList.toggle("on", b.dataset.gx === gxTab); b.onclick = () => { gxTab = b.dataset.gx; drawGx(g); }; });
  $("#shGxRef").onclick = () => { el.innerHTML = "Loading…"; drawGx(g, true); };
  if (P.IS_WEB) { el.className = ""; el.innerHTML = P.webNote({ news: "News for this game", tips: "Guides and tips", videos: "Video guides" }[gxTab]); $("#shGxRef").hidden = true; return; }
  if (gxTab === "videos") {
    const tab = gxTab;
    const r = await P.data.videos(g.appid, "").catch(() => ({ error: true }));
    if (P.route.name !== "game" || +P.route.arg !== g.appid || !$("#shGx") || gxTab !== tab) return;
    el.className = "";
    const items = r.items || [];
    el.innerHTML = items.length ? `<div class="sh-vgrid">${P.videoRows(items, "pc-vrow sh-vrow")}</div>
      <div class="sh-vfoot"><span class="sh-dim small">YouTube results for “${esc(r.query)}”, played in YouTube's own player.</span>
      <a class="sh-link" href="${esc(r.url || "")}">More on YouTube ${I.ext}</a></div>`
      : P.videoEmpty(r, "pc-vempty sh-dim small");
    P.wireVideoRows(el, items);
    return;
  }
  const x = await P.data.gameExtras(g.appid, !!force);
  if (P.route.name !== "game" || +P.route.arg !== g.appid || !$("#shGx") || gxTab === "videos") return;
  el.className = "";
  if (gxTab === "news") {
    el.innerHTML = (x.news || []).map(n => `<a class="sh-gnews" href="${esc(n.url)}">
        <div class="sh-news-m">${esc(n.source)}${n.patch ? `<em class="sh-tag">Patch notes</em>` : ""}<span>${P.fmtDate(n.t)}</span></div>
        <b>${esc(n.title)}</b>${n.excerpt ? `<p>${esc(n.excerpt)}</p>` : ""}</a>`).join("")
      || `<div class="sh-dim small">${x.error ? esc(x.error) : "No news for this game."}</div>`;
    return;
  }
  const q = encodeURIComponent(g.name);
  const stars = n => n == null ? "" : `<span class="sh-stars" title="${n} of 5 stars">${"★".repeat(n)}<s>${"★".repeat(5 - n)}</s></span>`;
  el.innerHTML = `<div class="sh-tips">
    <div class="sh-tipcol"><h4>Steam guides</h4>${(x.guides || []).map(gd => `<a class="sh-tip" href="${esc(inReader(gd.url))}">
        <b>${esc(gd.title)}</b><span>${stars(gd.stars)}${gd.achievement ? `<em class="sh-tag">Achievements</em>` : ""}</span></a>`).join("")
      || `<div class="sh-dim small">No guides found.</div>`}
      <a class="sh-link" href="${esc(inSteam(`https://steamcommunity.com/app/${g.appid}/guides/`))}">All guides ${I.ext}</a></div>
    <div class="sh-tipcol"><h4>Achievement discussions</h4>${(x.threads || []).map(d => `<a class="sh-tip" href="${esc(inReader(d.url))}">
        <b>${esc(d.title)}</b><span>${P.plural(d.replies, "reply", "replies")}${d.t ? ` · ${P.ago(d.t)}` : ""}</span></a>`).join("")
      || `<div class="sh-dim small">No achievement threads found.</div>`}
      <h4 class="sh-tip-h2">Search elsewhere</h4>
      <div class="sh-tiplinks">
        <a href="https://truesteamachievements.com/searchresults.aspx?search=${q}">TrueSteamAchievements ${I.ext}</a>
        <a href="https://www.reddit.com/search/?q=${q}+achievements">Reddit ${I.ext}</a></div></div></div>`;
}
const spoiler = a => a.hidden && !a.achieved && S.settings.hide_spoilers !== false;
/* Counter achievements (342 / 500) from Steam's stats */
const progBar = (a, cls = "") => a.prog && !a.achieved ? `<div class="sh-ach-prog ${cls}" title="Progress Steam has recorded"><i><b style="width:${P.progPct(a.prog).toFixed(1)}%"></b></i><span>${P.progText(a.prog)}</span></div>` : "";
function achRow(a, working, g) {
  const ico = a.achieved ? a.icon : (a.icongray || a.icon);
  const pinned = g?.pins?.includes(a.api), noted = !!g?.ach_notes?.[a.api];
  return `<div class="sh-ach ${a.achieved ? "got" : ""} ${spoiler(a) ? "spoiler" : ""}" data-ach="${esc(a.api)}" title="Details">
    ${pinned || noted ? `<div class="sh-ach-marks">${pinned ? `<i title="Pinned to Home">${I.pin}</i>` : ""}${noted ? `<i title="Has a note">${I.note}</i>` : ""}</div>` : ""}
    <div class="sh-ach-ico ${a.achieved ? "" : "gray"}" ${ico ? `style="background-image:url('${esc(P.cached(ico))}')"` : ""}>${ico ? "" : a.achieved ? I.trophy : I.lock}</div>
    <div class="sh-ach-t">${spoiler(a) ? `<em class="sh-spoil-l">Hidden achievement · hover to reveal</em>` : ""}<b>${esc(a.name)}</b><span>${esc(a.desc || (a.hidden ? "Hidden achievement" : ""))}</span>${progBar(a)}
      ${(a.flags || []).length || setOf(a, g) || (a.skip && a.skip !== "online") ? `<div class="sh-ach-f">${setOf(a, g) ? `<span class="sh-flag set" title="Achievement set">${I.stack}${esc(P.setName(setOf(a, g).name, g.name))}</span>` : ""}${a.skip && a.skip !== "online" && !a.achieved ? `<span class="sh-flag warn">${P.SKIP_WHY[a.skip]}</span>` : ""}${(a.flags || []).map(f => `<span class="sh-flag" title="${esc(P.FLAG_HINT[f] || "")}">${I[f] || ""}${P.FLAGS[f] || f}</span>`).join("")}</div>` : ""}</div>
    ${a.achieved && a.t ? `<div class="sh-ach-when">Unlocked ${P.fmtDate(a.t)}</div>` : ""}
    <div class="sh-ach-p"><b>${a.pct == null ? "–" : a.pct + "%"}</b><span>of players</span>${pctBar(a.pct, a.pct == null ? "" : a.pct < 1 ? "r4" : a.pct < 5 ? "r3" : a.pct < 20 ? "r2" : "r1")}</div>
    ${a.achieved ? "" : `<button class="sh-wk ${working.has(a.api) ? "on" : ""}" data-api="${esc(a.api)}" title="${working.has(a.api) ? "Working on it" : "Mark as working on it"}">${working.has(a.api) ? I.star : I.starO}</button>`}</div>`;
}
let achView = "list";
const setOf = (a, g) => a.set != null && (g?.set_list || []).length ? g.set_list.find(x => x.id === a.set) : null;
/* Steam's achievement sets (base game, DLC, modes): progress per set, Set complete, count or skip, filter the list */
function drawSets(g) {
  const el = $("#shSets");
  if (!el) return;
  const sets = g.set_list, done = sets.filter(x => x.done).length, many = sets.length > 6;
  const shown = many && !el.dataset.all ? sets.slice(0, 5) : sets;
  el.innerHTML = `<div class="sh-sets-h"><b>Achievement sets</b><span>${done} of ${sets.length} complete</span>
      ${achSet.id != null ? `<button class="sh-link small" data-setf="">Show all sets</button>` : ""}</div>
    ${shown.map(x => `<div class="sh-aset ${x.done ? "done" : ""} ${x.skip ? "skip" : ""} ${achSet.id === x.id ? "on" : ""}">
      <button class="sh-aset-n" data-setf="${x.id}" title="Show only this set">${x.done ? I.trophy : ""}<span>${esc(P.setName(x.name, g.name))}</span>${x.dlc ? `<em>DLC</em>` : ""}</button>
      <div class="sh-aset-p">${pctBar(x.total ? 100 * x.unlocked / x.total : 0, x.done ? "gold" : "")}<span>${x.unlocked}/${x.total}${x.done ? " · Set complete" : ""}</span></div>
      <button class="sh-aset-t" data-sett="${x.id}" title="${x.skip ? "Left out of your hunt plan, checklist and difficulty. Click to count it" : "Click to skip this set (it leaves your hunt plan, checklist and difficulty)"}">${x.skip ? `Skipped${x.why === "not_owned" ? " · not owned" : x.why === "not_started" ? " · not started" : ""}` : "Counted"}</button></div>`).join("")}
    ${many ? `<button class="sh-link small" id="shSetsAll">${el.dataset.all ? "Show fewer" : `Show all ${sets.length} sets`}</button>` : ""}`;
  $$("[data-setf]", el).forEach(b => b.onclick = () => { const v = b.dataset.setf; achSet.id = v === "" || achSet.id === +v ? null : +v; drawAchs(g); });
  $$("[data-sett]", el).forEach(b => b.onclick = async () => {
    const x = sets.find(s => s.id === +b.dataset.sett); b.disabled = true;
    const defSkip = !!x.def;   // what the default would be
    const want = x.skip ? "count" : "skip";
    await P.actions.setSet(g.appid, x.id, (want === "skip") === defSkip ? null : want);
    P.toast(want === "skip" ? `Skipping ${P.setName(x.name, g.name)}` : `Counting ${P.setName(x.name, g.name)}`);
  });
  const all = $("#shSetsAll", el); if (all) all.onclick = () => { el.dataset.all = el.dataset.all ? "" : "1"; drawSets(g); };
}
function drawAchs(g) {
  $$("[data-av]").forEach(b => { b.classList.toggle("on", b.dataset.av === achView); b.onclick = () => { achView = b.dataset.av; drawAchs(g); }; });
  const sortSel = $("#shAchSort"); if (sortSel) sortSel.hidden = achView === "plan";
  if (achView === "plan") return drawPlan(g);
  const working = new Set(g.note.working || []);
  const cmp = { easy: (a, b) => (b.pct ?? -1) - (a.pct ?? -1), rare: (a, b) => (a.pct ?? 101) - (b.pct ?? 101), name: (a, b) => a.name.localeCompare(b.name) }[achSort];
  if (achSet.appid !== g.appid) achSet = { appid: g.appid, id: null };
  drawSets(g);
  const pool = achSet.id == null ? g.achievements : g.achievements.filter(a => a.set === achSet.id);
  const locked = pool.filter(a => !a.achieved && !a.skip).sort(cmp), got = pool.filter(a => a.achieved).sort(cmp);
  const skipped = pool.filter(a => !a.achieved && a.skip).sort(cmp);
  const el = $("#shAchList");
  const open = el.querySelector("details.got")?.open, openSk = el.querySelector("details.skip")?.open;
  el.innerHTML = `${locked.length ? `<div class="sh-ach-h">Locked <em>(${locked.length})</em></div>${locked.map(a => achRow(a, working, g)).join("")}`
      : `<div class="sh-ach-h done">${I.trophy}${skipped.length ? "Everything you're hunting is unlocked" : "Every achievement unlocked"}</div>`}
    ${skipped.length ? `<details class="skip" ${openSk ? "open" : ""}><summary class="sh-ach-h">${I.down}${skipped.every(a => a.skip === "online") ? "Skipped online" : skipped.every(a => a.skip === "archived") ? "Archived by the developer" : "Not hunting"} <em>(${skipped.length})</em></summary>${skipped.map(a => achRow(a, working, g)).join("")}</details>` : ""}
    ${got.length ? `<details class="got" ${open ? "open" : ""}><summary class="sh-ach-h">${I.down}Unlocked <em>(${got.length})</em></summary>${got.map(a => achRow(a, working, g)).join("")}</details>` : ""}`;
  const onl = $("#shOnline");
  if (onl) onl.onclick = async () => {
    const want = g.online.skip ? "count" : "skip";
    onl.disabled = true;
    await P.actions.setOnline(g.appid, (want === "skip") === !!S.settings.skip_online ? null : want);   // same as the default: follow it
    P.toast(want === "skip" ? "Online achievements skipped in this game" : "Online achievements counted again");
  };
  $$(".sh-ach[data-ach]", el).forEach(r => r.onclick = e => { if (!e.target.closest(".sh-wk")) openAch(g, r.dataset.ach); });
  $$(".sh-wk", el).forEach(b => b.onclick = () => {
    const w = new Set(g.note.working || []); w.has(b.dataset.api) ? w.delete(b.dataset.api) : w.add(b.dataset.api);
    g.note.working = [...w]; P.actions.saveNote(g.appid, g.note.text, g.note.working); drawAchs(g);
  });
  const wk = g.achievements.filter(a => working.has(a.api) && !a.achieved);
  $("#shWorking").innerHTML = wk.length ? `<div class="sh-menu-h">Working on</div>${wk.map(a => `<div class="sh-wk-row"><i style="${a.icon ? `background-image:url('${esc(P.cached(a.icongray || a.icon))}')` : ""}"></i><span>${esc(a.name)}</span><em>${a.pct ?? "–"}%</em></div>`).join("")}`
    : `<div class="sh-dim small">Star an achievement to keep it listed here.</div>`;
}
async function drawFriends(g) {
  const fr = await P.data.friendsFor(g.appid);
  if (P.route.name !== "game" || +P.route.arg !== g.appid) return;
  $("#shFrMini").innerHTML = fr.length ? `<span class="sh-dim">${P.plural(fr.length, "friend")} own this</span>${fr.slice(0, 8).map(f => `<a class="sh-av sm" href="#/friend/${f.steamid}" title="${esc(f.name)}: ${f.pct}%" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc(f.name[0])}</a>`).join("")}` : "";
  $("#shFrList").innerHTML = fr.length ? fr.map(f => `<div class="sh-fr">
      <a class="sh-av" href="#/friend/${f.steamid}" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc(f.name[0])}</a>
      <div class="sh-fr-t"><div><a href="#/friend/${f.steamid}"><b>${esc(f.name)}</b></a><span>${f.unlocked}/${f.total}</span></div>${pctBar(f.pct, f.pct >= 100 ? "gold" : "")}
        <em>${f.pct > g.pct ? `Ahead of you by ${Math.round(f.pct - g.pct)}%` : f.pct < g.pct ? `You're ahead by ${Math.round(g.pct - f.pct)}%` : "Tied"}</em>
        ${f.they_have.length ? `<details><summary>${P.plural(f.they_have.length, "achievement")} they have that you don't</summary>${f.they_have.map(a => `<div class="sh-wk-row"><i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}"></i><span>${esc(a.name)}</span><em>${a.pct ?? "–"}%</em></div>`).join("")}</details>` : ""}</div></div>`).join("")
    : `<div class="sh-dim small">None of your loaded friends own this game.</div>`;
}

/* ------------------------------------------------------------------ *
 *  WISHLIST
 * ------------------------------------------------------------------ */
let WF = { sale: false, sort: "diff" };
function wishRow(i) {
  const r = i.reviews;
  return `<a class="sh-rel sh-wrow2" href="#/app/${i.appid}" title="${esc(i.name)}">
    <div class="sh-rel-img">${P.img(i, "header", { alt: i.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b>${esc(i.name)}</b>
      <span class="sh-rel-tags">${(i.tags && i.tags.length ? i.tags : i.genres).slice(0, 3).map(esc).join(" · ")}</span>
      <span class="sh-rel-rev ${revClass(r)}">${r ? `${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}` : ""}</span></div>
    <div class="sh-wfacts"><span title="Achievements">${I.trophy}${i.total_ach}</span>${i.c100_h != null ? `<span title="Time to 100% (your own)">${I.grind}${P.fmtH(i.c100_h)}</span>` : ""}${diffTag(i)}</div>
    <div class="sh-rel-deck">${i.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
      : i.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : ""}</div>
    <div class="sh-price sm">${i.discount ? `<span class="sh-disc">-${i.discount}%</span><div><s>${esc(i.price_initial)}</s><b>${esc(i.price)}</b></div>`
      : i.price ? `<div><b>${esc(i.price)}</b></div>` : ""}</div></a>`;
}
async function pWishlist(main) {
  if (!S.has_data) return pConnect(main);
  let w = await P.data.wishlist();
  const draw = () => {
    // wishlist games only have a time when you set one yourself, so "Quickest to 100%" only shows when one does
    const timed = w.items.some(i => i.c100_h != null);
    if (WF.sort === "c100" && !timed) WF.sort = "diff";
    const srt = { c100: (a, b) => (a.c100_h ?? 1e9) - (b.c100_h ?? 1e9), discount: (a, b) => b.discount - a.discount,
      diff: (a, b) => (b.rarest_pct ?? -1) - (a.rarest_pct ?? -1), name: (a, b) => a.name.localeCompare(b.name),
      reviews: (a, b) => ((b.reviews || {}).pct ?? -1) - ((a.reviews || {}).pct ?? -1) }[WF.sort];
    const items = w.items.filter(i => !WF.sale || i.discount > 0).sort(srt);
    const sale = items.filter(i => i.discount > 0), full = items.filter(i => !i.discount);
    const group = (label, list) => list.length ? `<div class="sh-rel-day">${label} <em>(${list.length})</em></div>${list.map(wishRow).join("")}` : "";
    main.innerHTML = `<div class="sh-page sh-wishpage">
      <div class="sh-lib-head"><h2>Wishlist <span class="sh-count">(${items.length})</span></h2>
        <div class="sh-chips"><button id="shWSale" class="${WF.sale ? "on" : ""}">${WF.sale ? I.check : ""}On sale only</button></div>
        <button class="sh-ico" id="shWRef" title="${w.running ? "Checking wishlist…" : "Check wishlist and prices again"}" ${w.running ? "disabled" : ""}>${I.refresh}</button>
        <span class="sh-dim small">${w.running ? "Checking wishlist…" : w.refreshed_at ? "Checked " + P.ago(w.refreshed_at) : ""}</span>${w.error ? `<span class="sh-sync-err">${esc(w.error)}</span>` : ""}
        <label class="sh-sortby">Sort by <select class="sh-select" id="shWSort">${[...(timed ? [["c100", "Quickest to 100%"]] : []), ["diff", "Easiest achievements"], ["discount", "Biggest discount"], ["reviews", "Best reviewed"], ["name", "Name"]].map(([v, l]) => `<option value="${v}" ${WF.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="sh-wish2">${items.length ? group("On sale", sale) + group("Full price", full)
        : `<div class="sh-empty">${w.refreshed_at ? "No wishlisted games with achievements match." : "Check your wishlist to see which games have easy achievements and which are on sale."}</div>`}</div></div>`;
    $("#shWSale").onclick = () => { WF.sale = !WF.sale; draw(); };
    $("#shWSort").onchange = e => { WF.sort = e.target.value; draw(); };
    $("#shWRef").onclick = async () => { await P.api.refresh_wishlist(); w.running = true; draw(); wait(); };
  };
  const wait = async () => {
    const st = await P.api.status(); if (st.wishlist.running) return setTimeout(wait, 1200);
    w = await P.data.wishlist(); if (P.route.name === "wishlist") draw();
  };
  draw(); if (w.running) wait();
}

/* ------------------------------------------------------------------ *
 *  STATS
 * ------------------------------------------------------------------ */
async function pStats(main) {
  if (!S.has_data) return pConnect(main);
  const [s, H] = await Promise.all([P.data.stats(), P.data.home()]);
  const T = s.totals, p = S.player || {};
  const pctAll = Math.round(T.unlocked / Math.max(1, T.total) * 100);
  const sec = (title, body, extra = "") => `<section class="sh-sec"><header><h2>${title}</h2>${extra}</header>${body}</section>`;
  main.innerHTML = `<div class="sh-page sh-statspage2">
    <div class="sh-prof">
      <span class="sh-av xl" style="${p.avatar ? `background-image:url('${esc(P.cached(p.avatar))}')` : ""}">${p.avatar ? "" : esc((p.name || "?")[0])}</span>
      <div class="sh-prof-t"><h1>${esc(p.name || "You")}</h1>
        <div class="sh-prof-n">
          <div><b>${P.nf.format(T.unlocked)}</b><span>achievements · ${pctAll}% of ${P.nf.format(T.total)}</span></div>
          <div><b>${T.perfect}</b><span>perfect games of ${T.games}</span></div>
          <div><b>${T.avg}%</b><span>average completion</span></div>
          <div><b class="${s.streak.current ? "hot" : ""}">${I.streak}${s.streak.current}</b><span>day streak · best ${s.streak.best}</span></div>
          <div><b>${P.nf.format(T.hours)}</b><span>hours in games with achievements</span></div></div></div></div>
    <div class="sh-scols"><div>
      ${sec("Unlocks per month", `<div id="shAct" class="sh-chart"></div>`, `<select class="sh-select small" id="shRange"><option value="12">12 months</option><option value="24">24 months</option></select>`)}
      ${sec("Unlock calendar", `<div id="shHeat"></div>`, `<span class="sh-dim small">Last 26 weeks</span>`)}
      ${sec("Completion by genre", `<div id="shGenres"></div>`)}
    </div><div>
      ${sec("100% forecast", `<div id="shFc"></div>`, `<a class="sh-link" href="#/calendar">${I.cal}Calendar</a>`)}
      ${sec("Goals", `<div id="shGoals"></div>`, `<button class="sh-btn small ghost" id="shAddGoal">${I.plus}Add goal</button>`)}
      ${sec("Rarest achievements", `<div class="sh-showcase" id="shRare"></div>`)}
    </div></div>
    ${sec(`Perfect games <span class="sh-count">(${s.perfect.length})</span>`, `<div class="sh-grid sh-perfect" id="shPerfect"></div>`)}</div>`;
  const act = n => {
    const now = new Date(), months = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ y: d.getFullYear(), m: d.getMonth(), v: 0 }); }
    s.unlock_times.forEach(t => { const d = new Date(t * 1000); const b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth()); if (b) b.v++; });
    const max = Math.max(1, ...months.map(m => m.v));
    $("#shAct").innerHTML = `<div class="sh-bars">${months.map(m => `<div class="sh-bc" title="${new Date(m.y, m.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}: ${m.v}">
      <em>${m.v || ""}</em><i style="height:${m.v / max * 100}%"></i><span>${new Date(m.y, m.m, 1).toLocaleDateString(undefined, { month: "short" })}</span></div>`).join("")}</div>`;
  };
  act(12); $("#shRange").onchange = e => act(+e.target.value);
  const counts = {}; s.unlock_times.forEach(t => { const k = new Date(t * 1000).toDateString(); counts[k] = (counts[k] || 0) + 1; });
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 7 * 26 + 1 - ((start.getDay() + 6) % 7));
  let cells = "";
  for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) {
    const c = counts[d.toDateString()] || 0;
    cells += `<i class="${c === 0 ? "" : c < 2 ? "l1" : c < 4 ? "l2" : c < 8 ? "l3" : "l4"}" title="${d.toLocaleDateString()}: ${P.plural(c, "unlock")}"></i>`;
  }
  $("#shHeat").innerHTML = `<div class="sh-heat">${cells}</div>`;
  $("#shGenres").innerHTML = s.genres.map(x => `<div class="sh-hb"><span>${esc(x.genre)} <em>(${x.games})</em></span>${pctBar(x.avg)}<b>${x.avg}%</b></div>`).join("") || `<div class="sh-dim small">Needs store data.</div>`;
  $("#shRare").innerHTML = s.rarest.slice(0, 12).map(a => `<a href="#/game/${a.appid}" title="${esc(a.name)} · ${esc(a.game)} · ${P.fmtDate(a.t)}">
    <i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}">${a.icon ? "" : I.trophy}</i><em>${a.pct}%</em></a>`).join("") || `<div class="sh-dim small">No data yet.</div>`;
  const lib = S.lib?.games || [];
  $("#shPerfect").innerHTML = s.perfect.map(x => cover({ ...(lib.find(g => g.appid === x.appid) || {}), ...x, done: true })).join("") || `<div class="sh-dim small">No perfect games yet.</div>`;
  tilt($("#shPerfect"));
  drawGoals(H.goals);
  drawStatsForecast($("#shFc"));
  $("#shAddGoal").onclick = () => goalForm();
}
function drawGoals(goals) {
  $("#shGoals").innerHTML = (goals.length ? goals.map(g => `<div class="sh-goal"><div><span>${esc(g.label)}</span><b>${g.current}/${g.target}</b>
      <button class="sh-ico" data-gid="${g.id}" title="Remove goal">${I.x}</button></div>${pctBar(g.pct, g.pct >= 100 ? "gold" : "")}</div>`).join("")
    : `<div class="sh-dim small">No goals yet. For example: finish 2 games to 100% this month.</div>`) + `<div id="shGoalForm"></div>`;
  $$("[data-gid]").forEach(b => b.onclick = async () => { await P.actions.removeGoal(b.dataset.gid); drawGoals((await P.data.home(true)).goals); });
}
async function goalForm() {
  const L = await P.data.lib();
  const games = L.games.filter(g => !g.done).sort((a, b) => a.name.localeCompare(b.name));
  const f = $("#shGoalForm");
  f.innerHTML = `<div class="sh-gform">
    <select class="sh-select" id="gType"><option value="perfect">Finish games to 100%</option><option value="achievements">Unlock achievements</option><option value="game">100% a specific game</option></select>
    <div id="gA" class="sh-gr"><input class="sh-input" id="gTarget" type="number" min="1" value="2"><select class="sh-select" id="gPeriod"><option value="week">this week</option><option value="month" selected>this month</option><option value="year">this year</option></select></div>
    <div id="gB" class="sh-gr" hidden><select class="sh-select" id="gGame">${games.map(g => `<option value="${g.appid}">${esc(g.name)}</option>`).join("")}</select><input class="sh-input" id="gDeadline" type="date"></div>
    <div class="sh-gr"><button class="sh-btn" id="gSave">Add goal</button><button class="sh-btn ghost" id="gCancel">Cancel</button></div></div>`;
  $("#gType").onchange = e => { $("#gA").hidden = e.target.value === "game"; $("#gB").hidden = e.target.value !== "game"; };
  $("#gCancel").onclick = () => f.innerHTML = "";
  $("#gSave").onclick = async () => {
    const type = $("#gType").value;
    await P.actions.addGoal(type === "game" ? { type, appid: +$("#gGame").value, deadline: $("#gDeadline").value || "" }
      : { type, target: Math.max(1, +$("#gTarget").value || 1), period: $("#gPeriod").value });
    drawGoals((await P.data.home(true)).goals);
  };
}

/* ------------------------------------------------------------------ *
 *  FRIENDS
 * ------------------------------------------------------------------ */
const av = (f, size = "") => `<span class="sh-av ${size}" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc((f.name || "?")[0])}</span>`;
const stateCls = f => f.state === "ingame" ? "ingame" : f.state === "offline" ? "off" : "on";
const vsBar = (lab, a, b, fmt = v => v, max) => {
  const m = max || Math.max(a, b, 1);
  return `<div class="sh-vs"><label>${lab}</label><div class="sh-vs-r"><span>${fmt(a)}</span><div class="sh-vs-b them"><i style="width:${a / m * 100}%"></i></div></div>
    <div class="sh-vs-r you"><span>${fmt(b)}</span><div class="sh-vs-b"><i style="width:${b / m * 100}%"></i></div></div></div>`;
};

/* ------------------------------------------------------------------ *
 *  FRIENDS: everyone, grouped like Steam's friends list (in-game,
 *  online, offline), each with a head-to-head card; search and sort
 * ------------------------------------------------------------------ */
let frQ = "", frSort = "status";
async function pFriends(main) {
  if (!S.has_data) return pConnect(main);
  main.innerHTML = `<div class="sh-page"><div class="sh-lib-head"><h2>Friends <span class="sh-count" id="shFCnt"></span></h2>
      <label class="sh-fsearch">${I.search}<input id="shFrQ" placeholder="Search friends" value="${esc(frQ)}"></label>
      <label class="sh-sortby">Sort by <select class="sh-select" id="shFrSort">${[["status", "Status"], ["rank", "Average completion"], ["lead", "Your lead"], ["shared", "Shared games"], ["name", "Name"]]
        .map(([k, l]) => `<option value="${k}" ${frSort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <a class="sh-btn ghost" href="#/challenges">${I.trophy}Challenges</a><button class="sh-btn ghost" id="shFRef">${I.refresh}Refresh friends</button></div>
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
      : `<div class="sh-fcard-none">${f.private ? "Their game details are private." : "No comparison yet. Open their profile to load it."}</div>`}</a>`;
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
    if (!L.friends.length) { $("#shFBody").innerHTML = `<div class="sh-empty">${st.error ? esc(st.error) : st.running ? "Loading your friends…" : "No friends loaded yet. Press Refresh friends. Only friends with public game details can be compared."}</div>`; }
    else draw();
    if (st.running) setTimeout(() => P.route.name === "friends" && load(true), 1500);
  };
  $("#shFrQ").oninput = P.debounce(e => { frQ = e.target.value.trim(); draw(); }, 80);
  $("#shFrSort").onchange = e => { frSort = e.target.value; draw(); };
  $("#shFRef").onclick = async () => { await P.api.refresh_friends(); P.invalidate(); setTimeout(() => load(true), 300); };
  load(false);
}

/* ------------------------------------------------------------------ *
 *  FRIEND PROFILE: status, you vs them, their showcase, recent unlocks,
 *  and every shared game side by side
 * ------------------------------------------------------------------ */
let frGames = "all";
async function pPlayer(main, q) {
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page">${P.webNote("Looking up Steam profiles")}</div>`; return; }
  main.innerHTML = `<div class="sh-page sh-friend"><div class="sh-dim">Looking up this Steam profile…</div></div>`;
  const x = await P.data.playerProfile(q);
  if (P.route.name !== "player" || P.route.arg !== q) return;
  if (x.redirect) { history.replaceState(null, "", x.redirect); return P.rerender(); }
  if (x.error) { $(".sh-friend", main).innerHTML = `<div class="sh-empty">${esc(x.error)}</div>${lookupBox(q)}`; wireLookup(main); return; }
  return pFriend(main, x.steamid, x, q);
}
const lookupBox = (v = "") => `<form class="sh-lookup" id="shLookup"><label class="sh-fsearch">${I.search}<input name="q" placeholder="Look up a Steam profile: link, name or SteamID64" value="${esc(v)}"></label><button class="sh-btn ghost small">Look up</button></form>`;
function wireLookup(root) {
  const f = $("#shLookup", root); if (!f) return;
  f.onsubmit = e => { e.preventDefault(); const v = f.q.value.trim(); if (v) P.go(`player/${encodeURIComponent(v)}`); };
}
async function pFriend(main, sid, preloaded, query) {
  if (!preloaded) main.innerHTML = `<div class="sh-friend"><div class="sh-page sh-dim">Loading this friend…</div></div>`;
  const x = preloaded || await P.data.friendProfile(sid);
  if (preloaded ? P.route.name !== "player" : (P.route.name !== "friend" || P.route.arg !== sid)) return;
  const el = $(".sh-friend", main);
  if (!x) { el.innerHTML = `<div class="sh-empty">This friend isn't in your loaded friends list. Refresh friends and try again.</div>`; return; }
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
        <span class="sh-dim small">${x.stranger ? "Not on your friends list · " : ""}${p.created ? `Member since ${new Date(p.created * 1000).getFullYear()}` : ""}${x.owned_count ? ` · ${P.plural(x.owned_count, "game")}` : ""}</span></div>`,
  });
  // their recent activity in Steam's style (from the data already loaded)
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

/* Home: pinned achievements, a personal to-do list */
function drawPins(el, pins) {
  if (!el) return;
  el.hidden = !pins.length;
  if (!pins.length) return;
  const done = pins.filter(p => p.achieved).length;
  el.innerHTML = `<header><h3>To-do</h3><span class="sh-count">(${pins.length - done} left)</span>${done ? `<button class="sh-link" id="shPinClr">Clear ${done} unlocked</button>` : ""}</header>
    ${pins.map(p => `<div class="sh-pin ${p.achieved ? "done" : ""}" data-open="${p.appid}:${esc(p.api)}">
      <i class="sh-ficon" style="${(p.achieved ? p.icon : p.icongray || p.icon) ? `background-image:url('${esc(P.cached(p.achieved ? p.icon : p.icongray || p.icon))}')` : ""}"></i>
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

/* Home: who's in-game right now and recent friend unlocks in your games */
async function drawFriendActivity(el) {
  const A = await P.data.friendsActivity().catch(() => null);
  if (!A || !A.has_friends || !el.isConnected) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Friends</h3><a class="sh-link" href="#/friends">All friends</a></header>
    ${A.ingame.length ? `<div class="sh-fa-h">In-game now</div>${A.ingame.slice(0, 6).map(f => `<a class="sh-fa-row" href="#/friend/${f.steamid}">${av(f, "sm")}<b>${esc(f.name)}</b><span class="sh-pres ingame">${esc(f.game?.name || "In-game")}</span></a>`).join("")}` : ""}
    ${A.unlocks.length ? `<div class="sh-fa-h">Recent unlocks in your games</div>${A.unlocks.slice(0, 8).map(u => `<a class="sh-fa-un" href="#/game/${u.appid}" title="${esc(u.name)}${u.pct != null ? ` · ${u.pct}% of players` : ""}">
        <i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i><div><b>${esc(u.friend)}</b> unlocked <b>${esc(u.name)}</b><span>${esc(u.game)} · ${P.ago(u.t)}${u.you_have ? " · you have it" : ""}</span></div></a>`).join("")}` : ""}
    ${!A.ingame.length && !A.unlocks.length ? `<div class="sh-dim small">No friends in a game right now, and no recent unlocks in your games.</div>` : ""}`;
}

/* ------------------------------------------------------------------ *
 *  STORE: browse only. Buying, wishlisting and sign-in hand off to the
 *  Steam app (steam://store/<appid>, browser fallback). No payment or
 *  credentials ever pass through Popped.
 * ------------------------------------------------------------------ */
const STEAM_STORE = id => `steam://store/${id}`;
const browseHref = (kind, v) => `#/store/browse/${kind}/${encodeURIComponent(v)}`;
const tagLinks = (tags, n) => (tags || []).slice(0, n).map(t => `<a class="sh-tag" href="${browseHref("tag", t)}">${esc(t)}</a>`).join("");
const ownTags = x => `${x.owned ? `<span class="sh-own">In library</span>` : ""}${x.wished ? `<span class="sh-wish-b">On wishlist</span>` : ""}`;
const priceBox = (x, cls = "sm") => `<div class="sh-price ${cls}">${x.discount && (x.price_orig || x.price_initial) ? `<span class="sh-disc">-${x.discount}%</span><div><s>${esc(x.price_orig || x.price_initial)}</s><b>${esc(x.price)}</b></div>`
  : x.price ? `<div><b>${esc(x.price)}</b></div>` : ""}</div>`;
const deckBadge = x => x.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
  : x.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : "";
function revSpan(r) { return r ? `<span class="sh-rel-rev ${revClass(r)}">${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}</span>` : ""; }
function storeRow(x, extra = "") {
  return `<a class="sh-rel sh-srow2" href="#/app/${x.appid}" title="${esc(x.name)}">
    <div class="sh-rel-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b>${esc(x.name)}${x.has_ach ? `<i class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</i>` : ""}${ownTags(x)}</b>
      <span class="sh-rel-tags">${(x.tags || []).slice(0, 3).map(esc).join(" · ")}</span>${extra || revSpan(x.reviews)}</div>
    <div class="sh-rel-deck">${deckBadge(x)}</div>${priceBox(x)}</a>`;
}
let storeTab = "top", featI = 0, featTimer = null;
/* Special offers fill whole rows only (no single leftover card on a row of its own) */
function fullRows() {
  const el = $("#shSpec"); if (!el) return;
  const items = [...el.children]; items.forEach(x => x.hidden = false);
  const cols = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
  const keep = Math.max(cols, items.length - items.length % cols);
  items.forEach((x, i) => x.hidden = i >= keep);
}
addEventListener("resize", P.debounce(fullRows, 150));
async function pStore(main, arg) {
  clearInterval(featTimer);
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page sh-store">${P.webNote("The Steam store")}</div>`; return; }
  if ((arg || "").startsWith("search/")) return pStoreSearch(main, arg.slice(7));
  if ((arg || "").startsWith("browse/")) { const [, kind, ...v] = arg.split("/"); return pStoreBrowse(main, kind, v.join("/")); }
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}
    <section class="sh-feat" id="shFeat"><div class="sh-dim small">Loading the store…</div></section>
    <section class="sh-sec"><header><h2>Special offers</h2></header><div class="sh-specials" id="shSpec"></div></section>
    <section class="sh-sec"><header><div class="sh-tabs2">${[["top", "Top sellers"], ["new", "New & trending"]].map(([k, l]) => `<button data-st2="${k}" class="${storeTab === k ? "on" : ""}">${l}</button>`).join("")}</div></header>
      <div id="shStoreList"></div></section>
    <div class="sh-dim small sh-store-note">Buying, wishlisting and anything with your account opens in the Steam app. Popped never handles payments or passwords.</div></div>`;
  wireStoreSearch(main);
  const f = await P.data.storeFront();
  if (P.route.name !== "store") return;
  if (f.error && !f.featured) { $("#shFeat").innerHTML = `<div class="sh-empty">${esc(f.error)}</div>`; return; }
  drawFeat(f.featured || []);
  $("#shSpec").innerHTML = (f.specials || []).slice(0, 12).map(x => `<a class="sh-spec" href="#/app/${x.appid}" title="${esc(x.name)}">
      <div class="sh-spec-img">${P.img(x, "header", { alt: x.name, fallback: "built" })}</div>
      <div class="sh-spec-t"><b>${esc(x.name)}</b>${ownTags(x)}</div>${priceBox(x)}</a>`).join("") || `<div class="sh-dim small">No special offers right now.</div>`;
  fullRows();
  const drawList = () => {
    $$("[data-st2]").forEach(b => b.classList.toggle("on", b.dataset.st2 === storeTab));
    $("#shStoreList").innerHTML = (f[storeTab] || []).map(x => storeRow(x)).join("") || `<div class="sh-dim small">Nothing here.</div>`;
  };
  $$("[data-st2]").forEach(b => b.onclick = () => { storeTab = b.dataset.st2; drawList(); });
  drawList();
}
function drawFeat(list) {
  const el = $("#shFeat");
  if (!list.length) { el.innerHTML = ""; return; }
  featI = Math.min(featI, list.length - 1);
  const x = list[featI];
  el.innerHTML = `<header class="sh-feat-h"><h2>Featured &amp; recommended</h2></header>
    <div class="sh-feat-b"><a class="sh-feat-img" href="#/app/${x.appid}">${P.img({ ...x, assets: { header: x.assets?.capsule || x.assets?.header } }, "header", { alt: x.name, fallback: "built" })}</a>
      <div class="sh-feat-t"><a href="#/app/${x.appid}"><h3>${esc(x.name)}</h3></a>${ownTags(x)}
        ${x.short ? `<p>${esc(x.short)}</p>` : ""}
        <div class="sh-feat-tags">${tagLinks(x.tags, 4)}</div>
        <div class="sh-feat-m">${revSpan(x.reviews)}${deckBadge(x)}${x.has_ach ? `<span class="sh-rel-ach" title="Has Steam achievements">${I.trophy}</span>` : ""}</div>
        ${priceBox(x, "lg")}</div>
      <button class="sh-feat-arrow l" id="shFPrev" title="Previous" aria-label="Previous">${I.left}</button><button class="sh-feat-arrow r" id="shFNext" title="Next" aria-label="Next">${I.right}</button></div>
    <div class="sh-feat-dots">${list.map((_, i) => `<button data-fi="${i}" class="${i === featI ? "on" : ""}" aria-label="Featured ${i + 1} of ${list.length}"></button>`).join("")}</div>`;
  const go = i => { featI = (i + list.length) % list.length; drawFeat(list); };
  $("#shFPrev").onclick = () => go(featI - 1); $("#shFNext").onclick = () => go(featI + 1);
  $$("[data-fi]", el).forEach(b => b.onclick = () => go(+b.dataset.fi));
  clearInterval(featTimer);
  featTimer = setInterval(() => { if (P.route.name === "store" && !el.matches(":hover")) go(featI + 1); else if (P.route.name !== "store") clearInterval(featTimer); }, 8000);
}
function storeSearchBar(q = "") {
  return `<div class="sh-ssearch"><label>${I.search}<input id="shSQ" placeholder="Search the Steam store" value="${esc(q)}" autocomplete="off" spellcheck="false"></label>
    <div class="sh-ssug" id="shSSug" hidden></div></div>`;
}
function wireStoreSearch(main) {
  const inp = $("#shSQ", main), sug = $("#shSSug", main);
  const run = P.debounce(async () => {
    const q = inp.value.trim();
    if (q.length < 2) { sug.hidden = true; return; }
    const r = await P.data.storeSearch(q);
    if (inp.value.trim() !== q) return;
    sug.innerHTML = r.items.slice(0, 8).map(x => `<a href="#/app/${x.appid}"><img src="${esc(x.tiny)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(x.name)}</b>${ownTags(x)}<span>${esc(x.price || "")}</span></a>`).join("")
      + (r.items.length ? `<a class="all" href="#/store/search/${encodeURIComponent(q)}">See all results for “${esc(q)}”</a>` : `<div class="sh-dim small">No results.</div>`);
    sug.hidden = false;
  }, 220);
  inp.oninput = run;
  inp.onkeydown = e => { if (e.key === "Enter" && inp.value.trim()) P.go("store/search/" + encodeURIComponent(inp.value.trim())); if (e.key === "Escape") sug.hidden = true; };
  inp.onfocus = () => { if (sug.innerHTML) sug.hidden = false; };
  storeSug = sug;   // one document listener for all store pages (it used to add a new one on every visit)
  if (!storeSugWired) { storeSugWired = true; document.addEventListener("mousedown", e => { if (storeSug && !e.target.closest(".sh-ssearch")) storeSug.hidden = true; }); }
}
let storeSug = null, storeSugWired = false;
async function pStoreSearch(main, q) {
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar(q)}<section class="sh-sec"><header><h2>Results for “${esc(q)}”</h2>
    <a class="sh-link" href="#/store">Back to the store</a></header><div id="shSRes" class="sh-dim small">Searching…</div></section></div>`;
  wireStoreSearch(main);
  const r = await P.data.storeSearch(q).catch(e => ({ items: [], error: String(e) }));
  if (P.route.name !== "store" || !$("#shSRes")) return;   // you left the page while it searched
  $("#shSRes").className = "";
  $("#shSRes").innerHTML = (r.items || []).map(x => `<a class="sh-rel sh-srow2" href="#/app/${x.appid}"><div class="sh-rel-img sm"><img src="${esc(x.tiny)}" alt=""></div>
      <div class="sh-rel-t"><b>${esc(x.name)}${ownTags(x)}</b></div>${priceBox(x)}</a>`).join("") || `<div class="sh-empty">No games found.</div>`;
}

/* a developer's / publisher's games, or games with a tag */
async function pStoreBrowse(main, kind, value) {
  const title = { dev: `Games by ${esc(value)}`, pub: `Published by ${esc(value)}`, tag: `Top games tagged ${esc(value)}` }[kind] || esc(value);
  main.innerHTML = `<div class="sh-page sh-store">${storeSearchBar()}<section class="sh-sec"><header><h2>${title} <span class="sh-count" id="shBCnt"></span></h2>
    <a class="sh-link" href="#/store">Back to the store</a></header><div id="shBRes" class="sh-dim small">Loading…</div></section></div>`;
  wireStoreSearch(main);
  const r = await P.api.store_browse(kind, value);
  if (P.route.name !== "store") return;
  $("#shBCnt").textContent = r.total ? `(${P.nf.format(r.total)})` : "";
  $("#shBRes").className = "";
  $("#shBRes").innerHTML = (r.items || []).map(x => storeRow(x)).join("") || `<div class="sh-empty">${esc(r.error || "No games found.")}</div>`;
}

/* most helpful reviews (Steam Community, English) */
async function drawReviews(appid) {
  const r = await P.data.storeReviews(appid);
  const el = $("#shRevList"); if (!el || P.route.name !== "app" || +P.route.arg !== appid) return;
  el.className = "";
  el.innerHTML = (r.items || []).map(x => `<div class="sh-review">
      <div class="sh-review-h ${x.up ? "up" : "down"}"><i>${x.up ? THUMB_UP : THUMB_DOWN}</i><div><b>${x.up ? "Recommended" : "Not recommended"}</b><span>${esc(x.hours)}</span></div>
        <em>${esc(x.author)} · ${esc(x.date)}</em></div>
      <div class="sh-review-t">${esc(x.text)}</div>
      <div class="sh-review-f"><span>${x.helpful ? `${P.plural(x.helpful, "person", "people")} found this helpful` : ""}</span>${x.url ? `<a class="sh-link" href="steam://openurl/${esc(x.url)}">Open in Steam ${I.ext}</a>` : ""}</div></div>`).join("")
    || `<div class="sh-dim small">${esc(r.error || "No reviews to show.")}</div>`;
  $$(".sh-review-t", el).forEach(tx => { if (tx.scrollHeight > tx.clientHeight + 4) { tx.classList.add("more"); tx.onclick = () => tx.classList.toggle("open"); } });
}
const THUMB_UP = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 21h3V10H2zM22 11c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 2 7.6 7.6C7.2 8 7 8.5 7 9v10c0 1.1.9 2 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"/></svg>`;
const THUMB_DOWN = `<svg viewBox="0 0 24 24" fill="currentColor" style="transform:rotate(180deg)"><path d="M2 21h3V10H2zM22 11c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 2 7.6 7.6C7.2 8 7 8.5 7 9v10c0 1.1.9 2 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"/></svg>`;

/* one game's store page */
let mediaI = 0;
async function pApp(main, arg) {
  clearInterval(featTimer);
  const appid = +arg;
  if (P.IS_WEB) {
    const own = Number.isInteger(appid) && (await P.data.lib()).games.some(g => g.appid === appid);
    main.innerHTML = `<div class="sh-page">${P.webNote("Store pages")}${own ? `<a class="sh-link" href="#/game/${appid}">Your achievements for this game</a>` : ""}</div>`;
    return;
  }
  if (!Number.isInteger(appid) || appid <= 0) {   // a hand-typed address like #/app/abc (NaN never equals itself, so the check below would hang)
    main.innerHTML = `<div class="sh-page"><div class="sh-empty">There's no game at this address.</div><a class="sh-link" href="#/store">Back to the store</a></div>`;
    return;
  }
  main.innerHTML = `<div class="sh-page sh-dim small">Loading…</div>`;
  const a = await P.data.storeApp(appid);
  if (P.route.name !== "app" || +P.route.arg !== appid) return;
  if (!a.appid) { main.innerHTML = `<div class="sh-page"><div class="sh-empty">${esc(a.error || "Couldn't load this game.")}</div><a class="sh-link" href="#/store">Back to the store</a></div>`; return; }
  mediaI = 0;
  const media = [...a.movies.map(m => ({ kind: "movie", thumb: m.thumb, full: m.thumb, name: m.name, dash: m.dash })), ...a.screenshots.map(s => ({ kind: "shot", thumb: s.thumb, full: s.full }))];
  main.innerHTML = `<div class="sh-app">${a.background ? `<div class="sh-app-bg" style="background-image:url('${esc(a.background)}')"></div>` : ""}
   <div class="sh-page">
    <div class="sh-crumbs"><a href="#/store">Store</a> › ${esc(a.name)}</div>
    <h1 class="sh-app-title">${esc(a.name)}</h1>
    <div class="sh-app-top">
      <div class="sh-media"><div class="sh-media-main" id="shMediaMain"></div>
        <div class="sh-media-strip">${media.map((m, i) => `<button data-mi="${i}" class="${m.kind}"><img src="${esc(m.thumb)}" alt="" loading="lazy">${m.kind === "movie" ? `<i>${I.play}</i>` : ""}</button>`).join("")}</div></div>
      <div class="sh-app-side">${a.header ? `<img class="sh-app-hdr" src="${esc(a.header)}" alt="">` : ""}
        <p>${esc(a.short)}</p>
        ${reviewBlock(a)}
        <dl class="sh-app-dl">
          <dt>Release date</dt><dd>${esc(a.release || "–")}</dd>
          ${a.developers.length ? `<dt>Developer</dt><dd>${a.developers.map(d => `<a href="${browseHref("dev", d)}">${esc(d)}</a>`).join(", ")}</dd>` : ""}
          ${a.publishers.length ? `<dt>Publisher</dt><dd>${a.publishers.map(d => `<a href="${browseHref("pub", d)}">${esc(d)}</a>`).join(", ")}</dd>` : ""}
          ${a.genres.length ? `<dt>Genre</dt><dd>${a.genres.map(g => `<a href="${browseHref("tag", g)}">${esc(g)}</a>`).join(", ")}</dd>` : ""}</dl>
        <div class="sh-feat-tags">${tagLinks(a.tags, 10)}</div></div></div>
    <div class="sh-app-cols"><div>
      <div class="sh-buy"><div class="sh-buy-t"><h3>${a.owned ? "In your library" : a.coming_soon ? `Coming soon` : a.is_free ? `Play ${esc(a.name)}` : `Buy ${esc(a.name)}`}</h3>
          <span>${a.owned ? "You already own this game." : a.is_free ? "Free to play. Steam handles the download and install." : "Purchases, gifts and your wishlist are handled in the Steam app."}</span></div>
        ${a.owned ? "" : priceBox(a, "lg")}
        <div class="sh-buy-b">${a.owned ? (a.installed ? `<a class="sh-play" href="steam://rungameid/${a.appid}">${I.play}Play</a>` : `<a class="sh-play install" href="steam://install/${a.appid}" title="Steam asks where to install it">${I.download}Install</a>`)
            + (a.in_popped ? `<a class="sh-btn ghost" href="#/game/${a.appid}">${I.trophy}Your achievements</a>` : "") + `<a class="sh-btn ghost" href="${STEAM_STORE(a.appid)}">View in Steam</a>`
          : a.is_free && !a.coming_soon ? `<a class="sh-play" href="steam://install/${a.appid}" title="Steam asks where to install it">Install in Steam</a>`
          : `<a class="sh-play" href="${STEAM_STORE(a.appid)}">${a.coming_soon ? "Open in Steam" : "Buy in Steam"}</a>
             ${a.wished ? `<span class="sh-wish-b">On wishlist</span>` : `<a class="sh-btn ghost" href="${STEAM_STORE(a.appid)}">Add to wishlist in Steam</a>`}`}</div></div>
      <section class="sh-sec" id="shEdSec" hidden></section>
      ${a.about ? `<section class="sh-sec"><header><h2>About this game</h2></header>
        <div class="sh-about-wrap collapsed" id="shAbout"><div class="sh-about">${a.about}</div><div class="sh-about-fade"></div></div>
        <button class="sh-readmore" id="shReadMore" hidden>Read more</button></section>` : ""}
      ${a.ach_total ? `<section class="sh-sec" id="shAchSec"><header><h2>Achievements <span class="sh-count">(${a.ach_total})</span></h2></header><div class="sh-dim small">Loading achievements…</div></section>` : ""}
      <section class="sh-sec" id="shRevSec"><header><h2>Most helpful reviews</h2>
        <a class="sh-link" href="steam://openurl/https://steamcommunity.com/app/${a.appid}/reviews/">All reviews in Steam ${I.ext}</a></header>
        <div id="shRevList" class="sh-dim small">Loading reviews…</div></section>
      ${a.req_min || a.req_rec ? `<section class="sh-sec"><header><h2>System requirements</h2></header><div class="sh-reqs"><div class="sh-about">${a.req_min}</div><div class="sh-about">${a.req_rec}</div></div></section>` : ""}
    </div><div>
      <section class="sh-panel sh-hunt"><header><h3>Achievement hunting</h3></header>
        ${a.ach_total ? `<div class="sh-hunt-big"><div><label>Achievements</label><b>${a.ach_total}</b></div>
            <div><label>Difficulty</label>${diffTag(a)}</div><div><label>Rarest</label><b>${a.rarest_pct ?? "–"}%</b></div></div>
          <div class="sh-dim small">Difficulty from the rarest achievement: ${a.rarest_pct ?? "–"}% of players have it. Half of the achievements are owned by at least ${a.median_pct ?? "–"}% of players.</div>
          ${a.ach_highlight.length ? `<div class="sh-ach-strip">${a.ach_highlight.map(h => `<i title="${esc(h.name)}" style="background-image:url('${esc(P.cached(h.icon))}')"></i>`).join("")}</div>` : ""}`
          : `<div class="sh-dim small">This game has no Steam achievements.</div>`}
        <h4>Time to 100%</h4><div class="sh-dim small">${a.own_h != null ? `Your own time: <b>${P.fmtH(a.own_h)}</b>. ` : ""}<a class="sh-link" href="${esc(P.hltbUrl(a.name))}">Look it up on HowLongToBeat ${I.ext}</a></div>
        <h4>Steam Deck</h4><div>${deckBadge(a) || `<span class="sh-dim small">${a.deck === "unsupported" ? "Unsupported" : "Not tested yet"}</span>`}</div>
      </section>
      ${S.settings.friends?.enabled !== false ? `<section class="sh-panel sh-appfr" id="shAppFr" hidden></section>` : ""}</div></div>
    <section class="sh-sec sh-similar" id="shSimSec" hidden></section></div></div>`;
  const showMedia = (i, auto = false) => {
    mediaStop?.(); mediaStop = null;
    mediaI = i; const m = media[i];
    const box = $("#shMediaMain");
    if (!m) box.innerHTML = "";
    else if (m.kind === "movie" && m.dash && window.MediaSource) {
      // streamed in the app (muted autoplay like Steam when the page opens; with sound when you pick it)
      box.innerHTML = `<video class="sh-video" controls playsinline autoplay ${auto ? "muted" : ""} poster="${esc(m.full)}"></video>`;
      mediaStop = P.playDash(box.querySelector("video"), m.dash);
    } else if (m.kind === "movie") {
      box.innerHTML = `<a class="sh-media-movie" href="${STEAM_STORE(a.appid)}" title="Watch in Steam"><img src="${esc(m.full)}" alt=""><i>${I.play}</i><span>${esc(m.name || "Trailer")} · plays in Steam</span></a>`;
    } else box.innerHTML = `<img src="${esc(m.full)}" alt="">`;
    $$("[data-mi]").forEach(b => b.classList.toggle("on", +b.dataset.mi === i));
  };
  $$("[data-mi]").forEach(b => b.onclick = () => showMedia(+b.dataset.mi));
  showMedia(0, true);
  const jump = $("#shRevJump"); if (jump) jump.onclick = () => $("#shRevSec").scrollIntoView({ behavior: "smooth", block: "start" });
  drawReviews(a.appid);
  drawAppExtras(a);
  if ($("#shAppFr")) drawAppFriends(a);
  // "About this game" starts collapsed like Steam; Read more / Show less only when it's long
  const about = $("#shAbout"), more = $("#shReadMore");
  if (about && more) {
    const fit = () => { if (about.classList.contains("collapsed")) more.hidden = about.scrollHeight <= about.clientHeight + 40; };
    fit(); $$("img", about).forEach(img => img.addEventListener("load", fit, { once: true }));
    if (more.hidden) about.classList.remove("collapsed");
    more.onclick = () => {
      const open = about.classList.toggle("collapsed") === false;
      more.textContent = open ? "Show less" : "Read more";
      if (!open) about.closest(".sh-sec").scrollIntoView({ block: "start", behavior: "smooth" });
    };
  }
}
/* Steam user reviews as a percentage with a positive/negative bar, plus the Metacritic score */
function reviewBlock(a) {
  const r = a.reviews, mc = a.metacritic;
  if (!r && !mc) return "";
  const pct = r && r.pct != null ? r.pct : null;
  const mcCls = mc >= 75 ? "good" : mc >= 50 ? "mixed" : "bad";
  return `<div class="sh-revs">
    ${r ? `<button class="sh-rev-steam" id="shRevJump" title="Show the most helpful reviews"><label>Steam reviews</label>
      ${pct != null && r.score ? `<div class="sh-rev-top"><b class="sh-rev-pct ${revClass(r)}">${pct}%</b><span>positive</span></div>` : ""}
      ${pct != null && r.score ? `<div class="sh-rev-bar" title="${pct}% positive, ${100 - pct}% negative"><i style="width:${pct}%"></i></div>` : ""}
      <div class="sh-rev-l"><span class="sh-rel-rev ${revClass(r)}">${esc(r.label)}</span><em>${P.plural(r.count, "review")}</em></div></button>` : ""}
    ${mc ? `<a class="sh-mc" href="${esc(a.metacritic_url || `https://www.metacritic.com/search/${encodeURIComponent(a.name)}/`)}" title="Metacritic score">
      <b class="${mcCls}">${mc}</b><span><label>Metacritic</label><em>${mc >= 75 ? "Generally favorable" : mc >= 50 ? "Mixed or average" : "Generally unfavorable"}</em></span></a>` : ""}</div>`;
}

/* ------------------------------------------------------------------ *
 *  CONNECT (first run: after picking the look)
 * ------------------------------------------------------------------ */
async function pConnect(main) {
  main.innerHTML = `<div class="sh-page sh-connect"><div class="sh-panel">
    <h2>Connect your Steam account</h2>
    <ol><li>Get a free Steam Web API key at <a href="https://steamcommunity.com/dev/apikey">steamcommunity.com/dev/apikey</a>.</li>
      <li>On Steam, set <b>Profile › Edit Profile › Privacy Settings › Game details</b> to <b>Public</b>.</li>
      <li>Fill in both fields below and press Connect.</li></ol>
    <label>Steam profile<input class="sh-input" id="cUser" value="${esc(S.settings.user || "")}" placeholder="steamcommunity.com/id/yourname or SteamID64"></label>
    <label>Steam Web API key<input class="sh-input" id="cKey" type="password" placeholder="${S.settings.key_set ? "Saved. Paste a new one to replace it." : "32 characters"}"></label>
    ${S.installed ? `<label>Updates<select class="sh-select" id="cUpd">
      <option value="ask" ${S.settings.update_mode !== "auto" ? "selected" : ""}>Show what's new and ask me first</option>
      <option value="auto" ${S.settings.update_mode === "auto" ? "selected" : ""}>Update automatically when I quit Popped</option></select></label>` : ""}
    <div class="sh-gr"><button class="sh-play" id="cGo">Connect</button><span class="sh-dim small">The key is stored only on this PC. The first refresh can take a while for big libraries.</span></div>
    <div class="sh-cmsg" id="cMsg" hidden></div>
    <p class="sh-dim small sh-connect-store">Just looking around? <a href="#/store">Browse the store</a>: it works without an account.</p></div></div>`;
  const msg = (text, err) => { const m = $("#cMsg", main); if (m) { m.hidden = !text; m.className = "sh-cmsg" + (err ? " err" : ""); m.textContent = text; } };
  if (S.settings.user && !S.has_data) {   // a refresh that already failed: say why here, not only in the top bar
    const st = await P.api.status().catch(() => null);
    if (st?.refresh?.error && !st.refresh.running) msg(st.refresh.error, true);
  }
  $("#cGo").onclick = async () => {
    const user = $("#cUser").value.trim(), key = $("#cKey").value.trim();
    if (!user || (!key && !S.settings.key_set)) { msg("Fill in your Steam profile and your API key.", true); return; }
    if (key && !/^[0-9A-Fa-f]{32}$/.test(key)) { msg("That doesn't look like a Steam Web API key: it's 32 letters and numbers (0–9, A–F).", true); return; }
    const btn = $("#cGo"); btn.disabled = true;
    const upd = $("#cUpd")?.value;
    await P.saveNow({ user, ...(key ? { key } : {}), ...(upd ? { update_mode: upd } : {}) });
    await P.actions.refresh(true);
    // stay here until the first stage is past, so a wrong profile or key is explained on this page
    for (let i = 0; i < 120 && main.isConnected; i++) {
      const st = (await P.api.status().catch(() => null))?.refresh;
      if (!st) break;
      if (st.error && !st.running) { msg(st.error, true); btn.disabled = false; return; }
      if (st.running && st.stage !== "Starting" && st.stage !== "Finding your profile") break;
      msg(st.running ? `${st.stage}…` : ""); 
      if (!st.running) break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (main.isConnected) P.go("home");
  };
}

/* ------------------------------------------------------------------ *
 *  SETTINGS (Steam-style: categories on the left)
 * ------------------------------------------------------------------ */
async function pSettings(main, arg) {
  const model = P.settingsModel();
  const id = P.SETTINGS_ALIAS[arg] || arg;
  const sec = model.find(m => m.id === id) || model[0];
  // the nav: sections under small group headings, like Steam's settings
  const nav = model.map((m, i) => `${m.group !== model[i - 1]?.group ? `<h4>${esc(m.group)}</h4>` : ""}<a href="#/settings/${m.id}" class="${m.id === sec.id ? "on" : ""}">${esc(m.title)}</a>`).join("");
  main.innerHTML = `<div class="sh-settings"><nav>${nav}</nav>
    <div class="sh-set"><h2>${esc(sec.title)}</h2>${sec.lead ? `<p class="sh-lead-in">${sec.lead}</p>` : ""}
      ${sec.rows.map((r, i) => r.type === "head" ? `<h3 class="sh-shead">${esc(r.label)}</h3>`
        : `<div class="sh-srow ${r.type === "custom" ? "c-" + r.id : ""}"><div class="sh-sl"><b>${esc(r.label)}</b>${r.sub ? `<span>${r.sub}</span>` : ""}</div><div class="sh-sc" data-row="${i}">${control(r)}</div></div>`).join("")}</div></div>`;
  sec.rows.forEach((r, i) => r.type !== "head" && wire(r, $(`[data-row="${i}"]`, main)));
}
function control(r) {
  switch (r.type) {
    case "toggle": return `<label class="sh-tog"><input type="checkbox" ${r.value ? "checked" : ""}><span></span></label>`;
    case "text": return `<input class="sh-input" value="${esc(r.value ?? "")}" placeholder="${esc(r.placeholder || "")}">`;
    case "secret": return `<input class="sh-input" type="password" placeholder="${r.set ? "Saved. Paste a new one to replace it." : "Paste your key"}"><button class="sh-btn">Save</button>`;
    case "select": return `<select class="sh-select">${r.options.map(([k, l]) => `<option value="${esc(k)}" ${String(r.value) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    case "number": return `<input class="sh-input num" type="number" value="${r.value}" min="${r.min}" max="${r.max}" step="${r.step}">`;
    case "range": return `<input type="range" class="sh-range" value="${r.value}" min="${r.min}" max="${r.max}" step="${r.step}"><output>${r.fmt(r.value)}</output>`;
    case "buttons": return r.buttons.map(([l, , kind], i) => `<button class="sh-btn ${kind === "primary" ? "" : "ghost"}" data-b="${i}">${esc(l)}</button>`).join("");
    case "custom": return "";
  }
  return "";
}
function wire(r, el) {
  const inp = el.querySelector("input, select");
  if (r.type === "toggle") inp.onchange = () => P.setSetting(r.path, inp.checked);
  else if (r.type === "text" || r.type === "select") inp.onchange = () => { P.setSetting(r.path, inp.value); if (r.changed) r.changed(inp.value); };
  else if (r.type === "number") inp.onchange = () => {   // typed values skip min/max: empty or out of range goes back / is clamped
    let v = inp.value.trim() === "" ? NaN : +inp.value;
    if (!isFinite(v)) { inp.value = r.value; return P.toast("Enter a number"); }
    if (r.min != null && r.min !== "") v = Math.max(+r.min, v);
    if (r.max != null && r.max !== "") v = Math.min(+r.max, v);
    inp.value = r.value = v; P.setSetting(r.path, v);
  };
  else if (r.type === "range") inp.oninput = () => { el.querySelector("output").textContent = r.fmt(+inp.value); P.setSetting(r.path, +inp.value); };
  else if (r.type === "secret") el.querySelector("button").onclick = async () => { await P.settingsApi.saveSecret(r.path, inp.value); inp.value = ""; inp.placeholder = "Saved. Paste a new one to replace it."; };
  else if (r.type === "buttons") $$("[data-b]", el).forEach(b => b.onclick = () => r.buttons[+b.dataset.b][1]());
  else if (r.type === "custom") CUSTOM[r.id]?.(el);
}
const CUSTOM = {
  lookPicker(el) {
    const cur = P.lookById(S.settings.look);
    el.innerHTML = `<span class="sh-dim">${esc(cur?.name || "")} (inspired by ${esc(cur?.inspired || "")})</span><button class="sh-btn">${I.look}Change look…</button>`;
    el.querySelector("button").onclick = () => P.showPicker();
  },
  popupStyle(el) {
    const draw = () => {
      el.innerHTML = `<div class="sh-styles">${P.POPUPS.map(([k, l, d]) => `<button class="${S.settings.notify.style === k ? "on" : ""}" data-st="${k}"><b>${l}</b><span>${d}</span></button>`).join("")}</div>`;
      $$("[data-st]", el).forEach(b => b.onclick = () => { P.settingsApi.setPopupStyle(b.dataset.st); draw(); CUSTOM.sounds($(".c-sounds .sh-sc")); });
    };
    draw();
  },
  popupTest(el) {
    el.innerHTML = P.popupTiers(S.settings.notify.style).map(([t, l]) => `<button class="sh-btn ghost" data-t="${t}">${I.play}${l}</button>`).join("");
    $$("[data-t]", el).forEach(b => b.onclick = () => P.settingsApi.testPopup(b.dataset.t));
  },
  xboxColor(el) {
    const cur = S.settings.notify.xbox_color || "#107c10";
    el.innerHTML = `<div class="sh-sw">${["#107c10", "#2d7d9a", "#0063b1", "#744da9", "#e81123", "#ca5010", "#486860", "#525e54"].map(c => `<button data-c="${c}" class="${cur === c ? "on" : ""}" style="background:${c}" title="${c}"></button>`).join("")}<input type="color" value="${esc(cur)}"></div>`;
    $$("[data-c]", el).forEach(b => b.onclick = () => { P.setSetting("notify.xbox_color", b.dataset.c); CUSTOM.xboxColor(el); });
    el.querySelector("input").onchange = e => { P.setSetting("notify.xbox_color", e.target.value); CUSTOM.xboxColor(el); };
  },
  async accountList(el) {
    const r = await P.data.accounts();
    el.classList.add("sh-accts");
    el.innerHTML = r.demo ? `<span class="sh-dim">Accounts aren't available in demo mode.</span>` : r.accounts.map(a => `<div class="sh-acct ${a.current ? "on" : ""}">
        ${av({ avatar: a.avatar, name: a.name })}<div><b>${esc(a.name)}</b><span>${a.current ? "In use" : a.games ? `${P.nf.format(a.games)} games · last refreshed ${P.ago(a.refreshed_at)}` : "Not loaded yet: it refreshes when you switch to it"}${a.id === "main" ? " · main account (starts with Windows)" : ""}</span></div>
        ${a.current ? "" : `<button class="sh-btn small" data-sw="${esc(a.id)}">Switch</button>`}${a.id !== "main" && !a.current ? `<button class="sh-btn ghost small" data-rm="${esc(a.id)}">Remove</button>` : ""}</div>`).join("");
    $$("[data-sw]", el).forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = "Restarting…"; const x = await P.settingsApi.switchAccount(b.dataset.sw); if (!x.ok) { P.toast(x.message); b.disabled = false; b.textContent = "Switch"; } });
    $$("[data-rm]", el).forEach(b => b.onclick = async () => {
      if (!confirm("Remove this account from Popped? Its library, notes, plans and settings in Popped are deleted from this PC. Nothing changes on Steam.")) return;
      const x = await P.settingsApi.removeAccount(b.dataset.rm); P.toast(x.ok ? "Account removed" : x.message); CUSTOM.accountList(el);
    });
  },
  accountAdd(el) {
    el.innerHTML = `<form class="sh-lookup"><label class="sh-fsearch">${I.search}<input name="q" placeholder="steamcommunity.com/id/name or SteamID64"></label><button class="sh-btn small">Add account</button></form>`;
    $("form", el).onsubmit = async e => {
      e.preventDefault(); const v = e.target.q.value.trim(); if (!v) return;
      const r = await P.settingsApi.addAccount(v);
      P.toast(r.ok ? "Account added. Switch to it to load its library." : r.message);
      if (r.ok) { e.target.q.value = ""; const list = $$(".sh-accts")[0]; if (list) CUSTOM.accountList(list); }
    };
  },
  async discordStatus(el) {
    const r = await P.api.discord_status().catch(() => ({ status: "error" }));
    const T = { off: "Off", no_id: "Paste your application ID above", no_discord: "Discord isn't running on this PC", connected: "Showing your status on Discord",
      idle: "Ready: shows up when you start a game" };
    el.innerHTML = `<span class="${r.status === "connected" ? "sh-lead" : "sh-dim"}">${esc(T[r.status] || String(r.status || "").replace(/^error: /, "Discord says: "))}</span>
      ${r.preview ? `<span class="sh-dim small"> · ${esc(r.preview.details || "")}${r.preview.state ? " · " + esc(r.preview.state) : ""}</span>` : ""}`;
  },
  async alertHistory(el) {
    const r = await P.settingsApi.alerts();
    el.classList.add("sh-alerts");
    el.innerHTML = r.history.length ? r.history.slice(0, 15).map(a => `<a class="sh-alert-r" ${a.route ? `href="${esc(a.route)}"` : ""}><b>${esc(a.title)}</b><span>${esc(a.text)}</span><em>${P.ago(a.t)}</em></a>`).join("")
      : `<span class="sh-dim">${r.running ? "No alerts yet." : "Alerts run in the app window (not in browser mode)."}</span>`;
  },
  appIcon(el) {
    const draw = () => {
      const ic = S.icon || {}, u = P.appIconUrl();
      el.innerHTML = `${u ? `<img class="sh-appicon" src="${esc(u)}" alt="">` : `<span class="sh-dim">${ic.custom ? "Your .ico file" : ""}</span>`}
        <span class="sh-dim">${ic.custom ? "Your own" : "Popped's own"}</span>
        <button class="sh-btn ghost" data-a="pick">Choose file…</button>${ic.custom ? `<button class="sh-btn ghost" data-a="reset">Use Popped's icon</button>` : ""}
        <input type="file" accept=".ico,.png,image/png,image/x-icon" hidden>`;
      const inp = el.querySelector("input[type=file]");
      el.querySelector("[data-a=pick]").onclick = () => inp.click();
      inp.onchange = async () => { if (inp.files[0]) { await P.settingsApi.setAppIcon(inp.files[0]); draw(); } };
      const rs = el.querySelector("[data-a=reset]"); if (rs) rs.onclick = async () => { await P.settingsApi.clearAppIcon(); draw(); };
    };
    draw();
  },
  async updateStatus(el) {
    const draw = st => {
      const lt = st.latest, when = st.checked_at ? new Date(st.checked_at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
      if (!el.isConnected) return;
      el.innerHTML = `<span class="sh-dim">Popped ${esc(st.current || S.version)}${st.preview ? " (preview)" : ""}${st.available ? ` · <b class="sh-upd-new">${esc(lt.version)}${lt.prerelease ? " (preview)" : ""} is available</b>`
          : st.enabled && lt ? " · up to date" : ""}${st.error ? ` · ${esc(st.error)}` : when ? ` · checked ${esc(when)}` : ""}</span>
        ${st.available ? `<button class="sh-btn" data-a="show">What's new…</button>` : ""}
        ${st.previous ? `<button class="sh-btn ghost" data-a="back">Go back to ${esc(st.previous)}…</button>` : ""}
        <button class="sh-btn ghost" data-a="check">Check now</button>`;
      el.querySelector("[data-a=check]").onclick = async () => draw(await P.checkForUpdates());
      const sh = el.querySelector("[data-a=show]"); if (sh) sh.onclick = () => P.showUpdate(st);
      const bk = el.querySelector("[data-a=back]"); if (bk) bk.onclick = () => P.rollback(st);
    };
    P._updDraw = draw;   // the Release channel row redraws this after its check
    draw(await P.settingsApi.updateStatus());
  },
  async restorePoints(el) {
    const draw = list => {
      el.innerHTML = `${list.length ? `<div class="sh-rps">${list.map((p, i) => `<div class="sh-rp">
          <span><b>${esc(new Date(p.made * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }))}</b>
            <em class="sh-dim">${esc(p.label)} · Popped ${esc(p.version)} · ${esc(P.bytes(p.size))}</em></span>
          ${p.newer ? `<em class="sh-dim">From a newer version</em>` : `<button class="sh-btn ghost" data-i="${i}">Restore…</button>`}</div>`).join("")}</div>`
        : `<div class="sh-dim">None yet. Popped makes one before every update.</div>`}
        <div class="sh-rp-b"><button class="sh-btn ghost" data-a="make">Make one now</button></div>`;
      el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => P.restorePoint(list[+b.dataset.i]));
      el.querySelector("[data-a=make]").onclick = async e => {
        e.target.disabled = true; e.target.textContent = "Saving…";
        const r = await P.settingsApi.makeRestorePoint();
        P.toast(r.ok ? "Restore point saved" : `Couldn't save a restore point ${r.message || ""}`);
        draw(await P.settingsApi.restorePoints());
      };
    };
    draw(await P.settingsApi.restorePoints());
  },
  shortcuts(el) {
    const sc = S.icon?.shortcuts || {}, have = Object.values(sc).filter(Boolean).length;
    el.innerHTML = `<span class="sh-dim">${have === 2 ? "On your desktop and in the Start menu" : have ? "Some are missing" : "None yet"}</span>
      <button class="sh-btn ghost">${have === 2 ? "Make again" : "Make shortcuts"}</button>`;
    el.querySelector("button").onclick = async () => { await P.settingsApi.makeShortcuts(); CUSTOM.shortcuts(el); };
  },
  async startup(el) {
    const ns = await P.settingsApi.notifierStatus();
    el.innerHTML = `<label class="sh-tog"><input type="checkbox" ${ns.startup ? "checked" : ""} ${ns.windows ? "" : "disabled"}><span></span></label>`;
    el.querySelector("input").onchange = e => P.settingsApi.setStartup(e.target.checked);
  },
  async notifierStatus(el) {
    const ns = await P.settingsApi.notifierStatus();
    el.innerHTML = `<div class="sh-dim">${esc(ns.status)}${ns.windows ? (ns.steam_found ? ". Steam found." : ". Steam folder not found.") : ". Popups for real games only work on Windows."}${ns.overlay ? "" : " Browser mode: test popups appear inside this page."}</div>
      ${ns.history.length ? `<div class="sh-hist">${ns.history.slice(0, 8).map(h => `<div class="sh-wk-row"><i style="${h.icon ? `background-image:url('${esc(P.cached(h.icon))}')` : ""}"></i><span>${esc(h.name)} <em class="sh-dim">${esc(h.game)}</em></span><em>${P.ago(h.t)}</em></div>`).join("")}</div>` : ""}`;
  },
  async sounds(el) {
    const style = S.settings.notify.style, st = await P.settingsApi.soundStatus();
    const name = (P.POPUPS.find(x => x[0] === style) || [style, style])[1];
    const steamStyle = style === "steam";
    const src = s => s.from === "steam" ? `<span class="sh-snd-src steam">Steam's own sound</span>` : s.from === "yours" ? `<span class="sh-snd-src yours">Your file · ${esc(s.file)}</span>` : `<span class="sh-snd-src">Built-in chime</span>`;
    el.innerHTML = `<div class="sh-snd">
      ${steamStyle && st.steam ? `<div class="sh-snd-official"><div><b>Use Steam's own achievement sound</b><span>Copied from your Steam install on this PC (steamui&#92;sounds). Nothing is downloaded.</span></div><button class="sh-btn" id="shSteamSnd">Use it for every tier</button></div>` : ""}
      ${!steamStyle ? `<div class="sh-snd-note">${esc(name)} sounds aren't offered for download by ${style.startsWith("ps") ? "Sony" : "Microsoft"}${style.startsWith("x") ? ", and the Xbox app on Windows keeps its sounds packed inside the app" : ""}, so there's no official source to fetch them from. Pick your own file, for example a recording of your own console, for personal use.</div>` : ""}
      ${P.popupTiers(style).map(([tier, label]) => { const s = st.sounds[`${style}/${tier}`] || {}; return `<div class="sh-snd-r">
        <b>${label}</b>${src(s)}
        <button class="sh-btn ghost small" data-test="${tier}">${I.play}Test</button>
        <label class="sh-btn ghost small sh-snd-pick">Choose file…<input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*" data-pick="${tier}" hidden></label>
        <button class="sh-btn ghost small" data-reset="${tier}" ${s.from && s.from !== "builtin" ? "" : "disabled"}>Reset</button></div>`; }).join("")}
      <div class="sh-dim small">Files are kept in ${esc(st.folder)}&#92;${esc(style)}. Popups show over borderless and windowed games, not exclusive fullscreen.</div></div>`;
    $$("[data-test]", el).forEach(b => b.onclick = () => P.settingsApi.testPopup(b.dataset.test));
    $$("[data-pick]", el).forEach(i => i.onchange = async () => { if (i.files[0]) { await P.settingsApi.setSound(style, i.dataset.pick, i.files[0]); CUSTOM.sounds(el); } });
    $$("[data-reset]", el).forEach(b => b.onclick = async () => { await P.settingsApi.clearSound(style, b.dataset.reset); CUSTOM.sounds(el); });
    const ss = $("#shSteamSnd", el); if (ss) ss.onclick = async () => { await P.settingsApi.useSteamSound(style); CUSTOM.sounds(el); };
  },
  async newsSources(el) {
    const groups = await P.data.newsGroups(), on = new Set(S.settings.news_sources || groups.map(g => g[0]));
    el.innerHTML = `<div class="sh-checks">${groups.map(([k, l, sites]) => `<label><input type="checkbox" value="${k}" ${on.has(k) ? "checked" : ""}><span><b>${esc(l)}</b><em>${esc(sites.length ? sites.join(", ") : "Developer posts and press articles about games you own, from Steam")}</em></span></label>`).join("")}</div>`;
    $$("input", el).forEach(c => c.onchange = () => P.setSetting("news_sources", $$("input:checked", el).map(x => x.value)));
  },
  soundsHelp(el) { el.innerHTML = `<div class="sh-dim small">${P.settingsApi.soundsHelp}</div>`; },
  async hiddenGames(el) {
    const h = await P.settingsApi.hiddenGames();
    el.innerHTML = h.length ? `<div class="sh-hidden">${h.map(g => `<div><span>${esc(g.name)}</span><button class="sh-btn ghost small" data-un="${g.appid}">Unhide</button></div>`).join("")}</div>` : `<span class="sh-dim">No hidden games.</span>`;
    $$("[data-un]", el).forEach(b => b.onclick = async () => { await P.settingsApi.unhide(+b.dataset.un); CUSTOM.hiddenGames(el); });
  },
  import(el) {
    el.innerHTML = `<input type="file" accept=".json,application/json" hidden><button class="sh-btn ghost">Import…</button>`;
    const f = el.querySelector("input");
    el.querySelector("button").onclick = () => f.click();
    f.onchange = async () => { if (f.files[0]) P.settingsApi.importBackup(await f.files[0].text()); };
  },
};

/* soft clicks (menu sounds are off unless turned on in Settings) */
const sounds = { select: [[1400, 0, .03, "triangle", .035]], move: [[900, 0, .02, "sine", .02]], back: [[700, 0, .04, "triangle", .03]] };

/* Store page extras: editions & DLC, the full achievement list, more like this */
let appAchAll = false;
async function drawAppExtras(a) {
  const x = await P.data.storeExtras(a.appid).catch(() => null);
  if (P.route.name !== "app" || +P.route.arg !== a.appid || !x) return;
  // editions and DLC
  const ed = $("#shEdSec");
  const note = "";
  if ((x.editions || []).length > 1 || (x.dlc || []).length || note) {
    ed.hidden = false;
    ed.innerHTML = `<header><h2>${(x.dlc || []).length ? "Editions & DLC" : "Editions"}</h2></header>${note}
      ${(x.editions || []).length > 1 ? `<div class="sh-eds">${x.editions.map(e => `<a class="sh-ed" href="${STEAM_STORE(a.appid)}" title="Buy in Steam"><b>${esc(e.name)}</b>${e.savings ? `<em>${esc(e.savings)}</em>` : ""}<span>${esc(e.price)}</span></a>`).join("")}</div>` : ""}
      ${(x.dlc || []).length ? `<div class="sh-dlcs">${x.dlc.map(d => `<a class="sh-rel sh-srow2 sh-dlc" href="#/app/${d.appid}">
          <div class="sh-rel-img">${P.img(d, "header", { alt: d.name, fallback: "built" })}</div>
          <div class="sh-rel-t"><b>${esc(d.name)}${ownTags(d)}</b>${revSpan(d.reviews)}</div><div></div>${priceBox(d)}</a>`).join("")}</div>` : ""}`;
  }
  // every achievement, easiest first
  const sec = $("#shAchSec");
  if (sec) {
    const list = x.achievements || [];
    const hideSp = S.settings.hide_spoilers !== false;
    const row = h => `<div class="sh-ach sh-sach ${h.hidden && hideSp ? "spoiler" : ""}">
      <div class="sh-ach-ico" ${h.icon ? `style="background-image:url('${esc(P.cached(h.icon))}')"` : ""}>${h.icon ? "" : I.trophy}</div>
      <div class="sh-ach-t">${h.hidden && hideSp ? `<em class="sh-spoil-l">Hidden achievement · hover to reveal</em>` : ""}<b>${esc(h.name)}</b><span>${esc(h.desc || (h.hidden ? "Hidden achievement" : ""))}</span></div>
      <div class="sh-ach-p"><b>${h.pct == null ? "–" : h.pct + "%"}</b><span>${P.rarity(h.pct)}</span>${pctBar(h.pct, h.pct == null ? "" : h.pct < 1 ? "r4" : h.pct < 5 ? "r3" : h.pct < 20 ? "r2" : "r1")}</div></div>`;
    const draw = () => {
      const shown = appAchAll ? list : list.slice(0, 12);
      sec.innerHTML = `<header><h2>Achievements <span class="sh-count">(${list.length || a.ach_total})</span></h2>
          ${a.in_popped ? `<a class="sh-link" href="#/game/${a.appid}">Your progress ${I.right}</a>` : ""}<span class="sh-dim small sh-sach-note">Easiest first</span></header>
        ${list.length ? shown.map(row).join("") : `<div class="sh-dim small">Steam didn't return the achievement list.</div>`}
        ${list.length > 12 ? `<button class="sh-readmore" id="shAchAll">${appAchAll ? "Show fewer" : `Show all ${list.length}`}</button>` : ""}`;
      $("#shAchAll", sec)?.addEventListener("click", () => { appAchAll = !appAchAll; draw(); });
    };
    appAchAll = false; draw();
  }
  // more like this
  const sim = $("#shSimSec");
  if ((x.similar || []).length) {
    sim.hidden = false;
    sim.innerHTML = `<header><h2>More like this</h2><span class="sh-dim small">From Steam's recommendations, with how hard each 100% is</span></header>
      <div class="sh-simgrid">${x.similar.map(g => storeRow(g, `<span class="sh-sim-h">${g.rarest_pct != null ? `${diffTag(g)}<em>rarest ${g.rarest_pct}%</em>` : `<em>No achievements</em>`}</span>`)).join("")}</div>`;
  }
}
/* friends who own the game, with their progress */
async function drawAppFriends(a) {
  const r = await P.data.storeFriends(a.appid).catch(() => null);
  const el = $("#shAppFr");
  if (P.route.name !== "app" || +P.route.arg !== a.appid || !el || !r || !r.total) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Friends who own it</h3>${r.friends.length ? `<span class="sh-count">(${r.friends.length + r.more})</span>` : ""}</header>
    ${r.needs_refresh ? `<div class="sh-dim small">Refresh friends once (Friends page) so Popped knows which games they own.</div>`
      : r.friends.length ? r.friends.map(f => `<a class="sh-fa-row sh-appfr-r" href="#/friend/${f.steamid}">${av(f, "sm")}<b>${esc(f.name)}</b>
          ${f.total ? `<span class="sh-appfr-p">${pctBar(f.pct, f.pct >= 100 ? "gold" : "")}<em>${f.unlocked}/${f.total}</em></span>` : ""}</a>`).join("")
        + (r.more ? `<div class="sh-dim small">and ${r.more} more</div>` : "")
      : `<div class="sh-dim small">None of the ${r.checked} friends Popped checked own it.</div>`}`;
}

/* ------------------------------------------------------------------ *
 *  WHAT SHOULD I HUNT NEXT? A few quick choices, a ranked pick with reasons
 * ------------------------------------------------------------------ */
const NX = { time: "", genre: "", ctrl: false, inst: false, diff: "", prog: "" };
async function pNext(main) {
  if (!S.has_data) return pConnect(main);
  const L = await P.data.lib();
  const genres = L.genres.slice(0, 12).map(([g]) => g);
  const chips = (k, opts) => `<div class="sh-nx-chips">${opts.map(([v, l]) => `<button data-nx="${k}" data-v="${esc(v)}" class="${String(NX[k]) === String(v) ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`;
  // times to 100% are your own (set on game pages): without any, the time question can't pick anything
  const timed = L.games.filter(g => !g.done && !g.hidden && g.est_left_h != null).length;
  if (!timed) NX.time = "";
  main.innerHTML = `<div class="sh-page sh-nextpage"><h1 class="sh-nx-h">What should I hunt next?</h1>
    <div class="sh-nx-q"><label>How much time do you have?</label>${timed
      ? chips("time", [["", "Doesn't matter"], ["1", "Under an hour"], ["3", "1–3 hours"], ["10", "An evening or two"], ["long", "A long project"]])
      : `<div class="sh-dim small">Set your own time to 100% on a few game pages and Popped can pick by the time you have.</div>`}</div>
    <div class="sh-nx-q"><label>What are you in the mood for?</label>${chips("genre", [["", "Anything"], ...genres.map(g => [g, g])])}</div>
    <div class="sh-nx-q"><label>Difficulty</label>${chips("diff", [["", "Any"], ["chill", "Easy or moderate"], ["hard", "A challenge"]])}</div>
    <div class="sh-nx-q"><label>Progress</label>${chips("prog", [["", "Any"], ["started", "Something I started"], ["new", "Something new"]])}</div>
    <div class="sh-nx-q"><label>Also</label><div class="sh-nx-chips"><button data-nx="ctrl" data-v="1" class="${NX.ctrl ? "on" : ""}">Playable with a controller</button>${L.local ? `<button data-nx="inst" data-v="1" class="${NX.inst ? "on" : ""}">Installed only</button>` : ""}</div></div>
    <h2 class="sh-nx-rh">Your best picks</h2><div id="shNxList"></div></div>`;
  const draw = () => {
    const left = g => g.est_left_h;
    const scored = [];
    for (const g of L.games) {
      if (g.done || g.hidden) continue;
      const h = left(g), why = [];
      if (NX.inst && !g.installed) continue;
      if (NX.ctrl && !["full", "partial"].includes(g.controller)) continue;
      if (NX.genre && !g.genres.includes(NX.genre)) continue;
      if (NX.prog === "started" && !g.unlocked) continue;
      if (NX.prog === "new" && g.unlocked) continue;
      if (NX.diff === "chill" && !["easy", "moderate"].includes(g.diff)) continue;
      if (NX.diff === "hard" && !["hard", "brutal"].includes(g.diff)) continue;
      let sc = 0;
      if (NX.time === "long") { if (h == null || h < 10) continue; sc += 2; }
      else if (NX.time) { const cap = +NX.time; if (h == null || h > cap * 1.25) continue; sc += 3 - Math.min(2, Math.abs(cap - h) / cap); }
      sc += { easy: 2, moderate: 1.2, hard: .4, brutal: 0, unknown: .3 }[g.diff] ?? 0;
      sc += g.pct / 40 + (g.tracked ? 1.5 : 0) + (h != null && h < 15 ? 1 : 0);
      if (g.last_played) sc += Math.max(0, 1 - (Date.now() / 1000 - g.last_played) / (86400 * 120));
      if (h != null) why.push(`≈ ${P.hrs(h)} left`);
      why.push(P.DIFF[g.diff] || "");
      if (g.unlocked) why.push(`${Math.floor(g.pct)}% done`); else why.push("not started");
      if (g.tracked) why.push("tracked");
      if (g.installed) why.push("installed");
      scored.push({ g, sc, why: why.filter(Boolean) });
    }
    scored.sort((a, b) => b.sc - a.sc);
    $("#shNxList").innerHTML = scored.slice(0, 8).map(({ g, why }, i) => `<a class="sh-nx-r" href="#/game/${g.appid}">
        <em class="sh-nx-n">${i + 1}</em><div class="sh-nx-img">${P.img(g, "header", { alt: g.name, fallback: "built" })}</div>
        <div class="sh-nx-t"><b>${esc(g.name)}</b><span>${why.map(esc).join(" · ")}</span>${pctBar(g.pct)}</div>${diffTag(g)}</a>`).join("")
      || `<div class="sh-empty">No games fit all of that. Try loosening a choice.${NX.time ? ` Only ${P.plural(timed, "unfinished game")} ${timed === 1 ? "has" : "have"} a time to 100%: set yours on game pages.` : ""}</div>`;
  };
  $$("[data-nx]", main).forEach(b => b.onclick = () => {
    const k = b.dataset.nx;
    NX[k] = typeof NX[k] === "boolean" ? !NX[k] : b.dataset.v;
    $$(`[data-nx="${k}"]`, main).forEach(x => x.classList.toggle("on", typeof NX[k] === "boolean" ? NX[k] : x.dataset.v === NX[k]));
    draw();
  });
  draw();
}

/* ------------------------------------------------------------------ *
 *  YOUR PROFILE (#/me, #/me/badges, #/me/history, #/me/year): level and
 *  badges, a searchable history of every unlock, and a Year in review
 * ------------------------------------------------------------------ */
/* Steam's level ring colour changes every 10 levels (and repeats every 100) */
const LVL_COLORS = ["#9b9b9b", "#c02942", "#d95b43", "#fecc23", "#467a3c", "#4e8ddb", "#7652c9", "#c252c9", "#542437", "#997c52"];
const lvlColor = l => LVL_COLORS[Math.floor((l % 100) / 10)];
const ME_TABS = [["", "Overview"], ["badges", "Badges"], ["history", "Achievement history"], ["year", "Year in review"], ["sessions", "Play sessions"], ["screenshots", "Screenshots"]];
/* ------------------------------------------------------------------ *
 *  STEAM-STYLE PROFILE FRAME (you, friends, looked-up profiles): the
 *  profile background behind a dark panel, avatar with frame, level box,
 *  sections on the left and a side column, like a Steam profile page.
 *  The public profile page's extras (background, frame, summary, counts,
 *  friends, comments) load after the page draws (P.data.community).
 * ------------------------------------------------------------------ */
function spShell(o) {
  return `<div class="sp ${o.state ? "st-" + o.state : ""}"><div class="sp-bg" id="spBg"></div>
    <div class="sp-wrap">
      <header class="sp-head">
        <div class="sp-ava"><span class="sh-av sp-av" style="${o.avatar ? `background-image:url('${esc(P.cached(o.avatar))}')` : ""}">${o.avatar ? "" : esc((o.name || "?")[0])}</span><img class="sp-frame" id="spFrame" alt="" hidden></div>
        <div class="sp-id"><h1>${esc(o.name || "")}</h1><div class="sp-real" id="spReal"></div><div class="sp-summary" id="spSummary"></div></div>
        <div class="sp-lv">
          <div class="sp-lv-row">Level ${o.level != null ? `<span class="sh-lvl" style="border-color:${lvlColor(o.level)}">${o.level}</span>` : `<span class="sh-lvl">?</span>`}</div>
          ${o.xpBar || ""}<div id="spBadge"></div>
          <div class="sp-acts">${o.actions || ""}</div></div>
      </header>
      ${o.tabs || ""}
      <div class="sp-cols ${o.full ? "full" : ""}"><div class="sp-main" id="spMain">${o.main || ""}</div>
        ${o.full ? "" : `<aside class="sp-side" id="spSide">${o.side || ""}<div id="spSideX"></div></aside>`}</div>
    </div></div>`;
}
/* background, frame, real name, summary, favourite badge, counts, friends and comments from the public profile page */
async function spFill(root, sid, { comments = true, side = true } = {}) {
  const c = await P.data.community(sid).catch(() => null);
  if (!c || !root.isConnected) return;
  const lvEl = $(".sp-lv-row .sh-lvl", root);   // no level from the Web API (private profile): the page shows it
  if (lvEl && lvEl.textContent === "?" && c.level != null) { lvEl.textContent = c.level; lvEl.style.borderColor = lvlColor(c.level); }
  const bg = $("#spBg", root);
  if (c.bg_video && (c.bg_video.webm || c.bg_video.mp4)) {
    bg.innerHTML = `<video autoplay muted loop playsinline poster="${esc(P.cached(c.bg_video.poster))}">${c.bg_video.webm ? `<source src="${esc(c.bg_video.webm)}" type="video/webm">` : ""}${c.bg_video.mp4 ? `<source src="${esc(c.bg_video.mp4)}" type="video/mp4">` : ""}</video>`;
  } else if (c.bg_image) bg.style.backgroundImage = `url('${P.cached(c.bg_image)}')`;
  if (c.frame) { const f = $("#spFrame", root); f.src = P.cached(c.frame); f.hidden = false; }
  $("#spReal", root).innerHTML = [c.real_name ? `<bdi>${esc(c.real_name)}</bdi>` : "", c.location ? `${c.flag ? `<img src="${esc(P.cached(c.flag))}" alt="">` : ""}${esc(c.location)}` : ""].filter(Boolean).join(" · ");
  $("#spSummary", root).innerHTML = c.summary || "";
  if (c.fav_badge) $("#spBadge", root).innerHTML = `<div class="sp-fb"><img src="${esc(P.cached(c.fav_badge.icon))}" alt=""><div><b>${esc(c.fav_badge.name)}</b><span>${esc(c.fav_badge.xp)}</span></div></div>`;
  const x = $("#spSideX", root);
  if (side && x) {
    const n = c.counts || {};
    const link = (label, href) => n[label] ? `<a class="sp-count" href="${href}"><span>${label}</span><b>${esc(n[label])}</b></a>` : "";
    const steam = path => `steam://openurl/${c.url}${path}`;
    x.innerHTML = `<div class="sp-box">${link("Badges", steam("badges/"))}${link("Games", steam("games/"))}${link("Screenshots", steam("screenshots/"))}${link("Reviews", steam("recommended/"))}${link("Workshop Items", steam("myworkshopfiles/"))}${link("Groups", steam("groups/"))}</div>
      ${(c.friends || []).length ? `<div class="sp-box"><a class="sp-count" href="${steam("friends/")}"><span>Friends</span><b>${esc(n.Friends || "")}</b></a>
        ${c.friends.map(f => `<a class="sp-friend ${f.state}" href="${f.steamid ? `#/player/${f.steamid}` : steam("friends/")}"><span class="sh-av sm" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}"></span><b>${esc(f.name)}</b><em class="sh-lvl sm" style="border-color:${lvlColor(f.level)}">${f.level}</em></a>`).join("")}</div>` : ""}`;
  }
  const cm = $("#spComments", root);
  if (comments && cm) cm.innerHTML = `<h3>Comments <a class="sh-link" href="steam://openurl/${esc(c.url)}allcomments">View all in Steam</a></h3>${(c.comments || []).length
    ? c.comments.map(k => `<div class="sp-cmt"><span class="sh-av" style="${k.avatar ? `background-image:url('${esc(P.cached(k.avatar))}')` : ""}"></span>
        <div><div class="sp-cmt-h"><b>${esc(k.name)}</b><span>${k.t ? P.ago(k.t) : ""}</span></div><div class="rd-html">${k.html}</div></div></div>`).join("")
    : `<div class="sh-dim small">No comments.</div>`}`;
}
/* Steam's "Recent Activity": games of the past two weeks with achievement progress */
async function spRecent(el, sid) {
  if (!el) return;
  const r = await P.data.recentActivity(sid).catch(() => null);
  if (!r || !el.isConnected) return;
  const owned = id => S.lib?.games?.some(g => g.appid === id);
  el.innerHTML = `<h3>Recent activity <span class="sh-count">${P.hrs(r.hours_2w)} past 2 weeks</span></h3>${r.games.length ? r.games.map(g => `<div class="sp-ra">
      <a class="sp-ra-img" href="#/${owned(g.appid) ? "game" : "app"}/${g.appid}">${P.img({ appid: g.appid, name: g.name }, "header", { alt: g.name, fallback: "built" })}</a>
      <div class="sp-ra-t"><div class="sp-ra-top"><a href="#/${owned(g.appid) ? "game" : "app"}/${g.appid}"><b>${esc(g.name)}</b></a><span>${P.hrs(g.hours)} on record · ${P.hrs(g.hours_2w)} past 2 weeks</span></div>
        ${g.total ? `<div class="sp-ra-ach"><span>Achievement progress <b>${g.unlocked}</b> of ${g.total}</span>${pctBar(100 * g.unlocked / g.total, g.unlocked >= g.total ? "gold" : "")}
          <div class="sp-ra-icons">${(g.unlocks || []).slice(0, 7).map(u => `<i title="${esc(u.name)}${u.t ? " · " + P.fmtDate(u.t) : ""}" style="${(u.icon || u.game_icon) ? `background-image:url('${esc(P.cached(u.icon || u.game_icon))}')` : ""}"></i>`).join("")}${g.unlocked > 7 ? `<em>+${g.unlocked - 7}</em>` : ""}</div></div>` : ""}</div></div>`).join("")
    : `<div class="sh-dim small">Nothing played in the past two weeks.</div>`}`;
}
async function pMe(main, arg) {
  if (!S.has_data) return pConnect(main);
  const [tab, ...rest] = (arg || "").split("/");
  main.innerHTML = `<div class="sh-mepage"><div class="sh-page sh-dim">Loading your profile…</div></div>`;
  const o = await P.data.meOverview();
  if (P.route.name !== "me") return;
  const el = $(".sh-mepage", main);
  const lvlPct = o.xp != null && o.xp_to_next != null ? Math.round(100 * (o.xp - o.xp_level_start) / Math.max(1, o.xp - o.xp_level_start + o.xp_to_next)) : null;
  el.innerHTML = spShell({
    name: o.name || "You", avatar: o.avatar, level: o.level, full: !!tab,
    xpBar: lvlPct != null ? `<div class="sp-xp" title="${P.nf.format(o.xp)} XP · ${P.nf.format(o.xp_to_next)} to level ${o.level + 1}">${pctBar(lvlPct)}<span>${P.nf.format(o.xp_to_next)} XP to level ${o.level + 1}</span></div>` : "",
    actions: `${o.url ? `<a class="sh-btn ghost small" href="steam://openurl/${esc(o.url)}edit/info">${I.ext}Edit profile in Steam</a>` : ""}${tab ? "" : `<button class="sh-btn ghost small" id="spCustom">Customize</button><button class="sh-btn ghost small" id="spShare">Share card</button>`}`,
    tabs: `<nav class="sh-tabs2 sh-me-tabs sp-tabs">${ME_TABS.map(([k, l]) => `<a href="#/me${k ? "/" + k : ""}" class="${(tab || "") === k ? "on" : ""}">${l}</a>`).join("")}</nav>`,
    main: tab ? `<div id="shMeBody"></div>` : `<div id="spShow"></div><section class="sp-sec" id="spRecent"><h3>Recent activity</h3><div class="sh-dim small">Loading…</div></section><section class="sp-sec" id="spComments"></section>`,
    side: `<div class="sp-box sp-status"><span><b>${o.unlocked ? P.nf.format(o.unlocked) : 0}</b> achievements · <b>${o.perfect}</b> perfect · <b>${o.avg}%</b> average</span></div>
      <div class="sp-box"><div class="sp-count"><span>Member for</span><b>${o.years != null ? P.plural(o.years, "year") : "–"}</b></div><div class="sp-count"><span>Hours played</span><b>${P.nf.format(o.hours)}</b></div>
        <div class="sp-count"><span>Games played</span><b>${P.nf.format(o.games_played)}</b></div></div>`,
  });
  spFill(el, o.steamid, { comments: !tab, side: !tab });
  $("#spShare", el)?.addEventListener("click", () => P.shareCard("profile", o, `${o.name || "My"} profile`));
  if (!tab) {
    drawShowcases($("#spShow", el), o);
    spRecent($("#spRecent", el), null);
    $("#spCustom", el).onclick = () => customizeShowcases(o);
    return;
  }
  const body = $("#shMeBody");
  if (tab === "badges") return meBadges(body);
  if (tab === "history") return meHistory(body);
  if (tab === "year") return meYear(body, rest[0]);
  if (tab === "sessions") return meSessions(body);
  if (tab === "screenshots") return meShots(body);
}
/* your showcases, in the order you chose (Customize) */
async function drawShowcases(el, o) {
  const L = await P.data.lib();
  if (!el.isConnected) return;
  const games = L.games;
  const fav = games.find(g => g.appid === o.favorite_game) || [...games].sort((a, b) => b.playtime_h - a.playtime_h)[0];
  const cover = g => `<a href="#/game/${g.appid}" title="${esc(g.name)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`;
  const make = {
    achievements: () => `<section class="sp-sec sp-show"><h3>Achievement showcase</h3><div class="sp-show-nums"><div><b>${P.nf.format(o.unlocked)}</b><span>achievements</span></div><div><b>${o.perfect}</b><span>perfect games</span></div><div><b>${o.avg}%</b><span>average completion</span></div></div>
      <div class="sh-fp-rare">${o.rarest.slice(0, 10).map(r => `<a href="#/game/${r.appid}" title="${esc(r.name)} · ${esc(r.game)} · ${r.pct}%"><i class="sh-ficon lg" style="${r.icon ? `background-image:url('${esc(P.cached(r.icon))}')` : ""}"></i><em>${r.pct}%</em></a>`).join("")}</div></section>`,
    favorite: () => fav ? `<section class="sp-sec sp-show"><h3>Favourite game</h3><a class="sp-fav" href="#/game/${fav.appid}">${P.img(fav, "header", { alt: fav.name, fallback: "built" })}
      <div><b>${esc(fav.name)}</b><span>${P.hrs(fav.playtime_h)} on record</span>${fav.total_ach ? `<span>${fav.unlocked} of ${fav.total_ach} achievements</span>${pctBar(fav.pct, fav.done ? "gold" : "")}` : ""}</div></a></section>` : "",
    collector: () => `<section class="sp-sec sp-show"><h3>Game collector</h3><div class="sp-show-nums"><div><b>${P.nf.format(o.games_owned)}</b><span>games owned</span></div><div><b>${P.nf.format(o.games_played)}</b><span>played</span></div><div><b>${P.nf.format(o.games_ach)}</b><span>with achievements</span></div></div>
      <div class="sh-fp-perf">${[...games].sort((a, b) => b.playtime_h - a.playtime_h).slice(0, 6).map(cover).join("")}</div></section>`,
    perfect: () => o.perfect_recent.length ? `<section class="sp-sec sp-show"><h3>Perfect games <span class="sh-count">(${o.perfect})</span></h3><div class="sh-fp-perf">${o.perfect_recent.slice(0, 12).map(cover).join("")}</div></section>` : "",
    completionist: () => `<section class="sp-sec sp-show"><h3>Completionist</h3><div class="sp-show-nums"><div><b>${o.perfect}</b><span>perfect games</span></div><div><b>${o.started}</b><span>games started</span></div><div><b>${P.nf.format(o.unlocked)}</b><span>of ${P.nf.format(o.total)} achievements</span></div></div>${pctBar(100 * o.unlocked / Math.max(1, o.total))}</section>`,
  };
  el.innerHTML = (o.showcases || []).map(k => make[k]?.() || "").join("");
}
function customizeShowcases(o) {
  const names = o.showcase_names || {};
  let order = [...(o.showcases || [])], fav = o.favorite_game;
  const ov = P.overlay(`<div class="sh-goalpick sp-cust"><h3>Customize your profile</h3><p class="sh-dim small">Pick the showcases to show and their order.</p><div id="spcList"></div>
    <label class="sp-cust-fav">Favourite game <select class="sh-select" id="spcFav"></select></label>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="spcCancel">Cancel</button><button class="sh-btn primary" id="spcSave">Save</button></div></div>`, "sh-goal-ov");
  const draw = () => {
    const all = [...order, ...Object.keys(names).filter(k => !order.includes(k))];
    $("#spcList", ov).innerHTML = all.map(k => `<div class="sp-cust-r"><label><input type="checkbox" data-k="${k}" ${order.includes(k) ? "checked" : ""}><span>${esc(names[k] || k)}</span></label>
      <button class="sh-ico" data-up="${k}" title="Move up" ${order.indexOf(k) <= 0 ? "disabled" : ""}>${I.left}</button></div>`).join("");
    $$("[data-k]", ov).forEach(b => b.onchange = () => { order = b.checked ? [...order, b.dataset.k] : order.filter(x => x !== b.dataset.k); draw(); });
    $$("[data-up]", ov).forEach(b => b.onclick = () => { const i = order.indexOf(b.dataset.up); if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); } });
  };
  P.data.lib().then(L => {
    const sel = $("#spcFav", ov); if (!sel) return;
    sel.innerHTML = `<option value="">Most played</option>` + [...L.games].sort((a, b) => a.name.localeCompare(b.name)).map(g => `<option value="${g.appid}" ${g.appid === fav ? "selected" : ""}>${esc(g.name)}</option>`).join("");
    sel.onchange = () => { fav = sel.value ? +sel.value : null; };
  });
  $("#spcCancel", ov).onclick = () => P.closeOverlay();
  $("#spcSave", ov).onclick = async () => { await P.settingsApi.saveShowcases(order, fav ?? ""); P.closeOverlay(); P.invalidate(); P.rerender(); };
  draw();
}
const achLine = u => `<a class="sh-fp-un" href="#/game/${u.appid}" title="${esc(u.desc || "")}"><i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i>
  <div><b>${esc(u.name)}</b><span>${esc(u.game)}${u.pct != null ? ` · ${u.pct}% · ${P.rarity(u.pct)}` : ""}</span></div><em>${P.ago(u.t)}</em></a>`;
function meOverview(body, o) {
  const max = Math.max(1, ...o.by_year.map(([, n]) => n));
  body.innerHTML = `<div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Latest unlocks <a class="sh-link" href="#/me/history">Full history</a></h3><div class="sh-fp-feed">${o.latest.map(achLine).join("") || `<div class="sh-dim small">No unlocks yet.</div>`}</div></section>
      <section class="sh-fp-sec"><h3>Achievements per year <a class="sh-link" href="#/me/year">Year in review</a></h3>
        <div class="sh-bars sh-me-years">${o.by_year.map(([y, n]) => `<a class="sh-bc" href="#/me/year/${y}" title="${y}: ${n}"><em>${n}</em><i style="height:${n / max * 100}%"></i><span>${y}</span></a>`).join("")}</div></section>
    </div><div>
      ${o.rarest.length ? `<section class="sh-fp-sec"><h3>Rarest achievements</h3><div class="sh-fp-rare">${o.rarest.map(r => `<a href="#/game/${r.appid}" title="${esc(r.name)} · ${esc(r.game)} · ${r.pct}%"><i class="sh-ficon lg" style="${r.icon ? `background-image:url('${esc(P.cached(r.icon))}')` : ""}"></i><em>${r.pct}%</em></a>`).join("")}</div></section>` : ""}
      ${o.perfect_recent.length ? `<section class="sh-fp-sec"><h3>Perfect games <span class="sh-count">(${o.perfect})</span></h3><div class="sh-fp-perf">${o.perfect_recent.map(g => `<a href="#/game/${g.appid}" title="${esc(g.name)} · ${P.fmtDate(g.t)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`).join("")}</div></section>` : ""}
      <section class="sh-fp-sec"><h3>Most played</h3>${o.most_played.map(g => `<a class="sh-me-mp" href="#/game/${g.appid}">${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}<b>${esc(g.name)}</b><span>${P.hrs(g.hours)}</span></a>`).join("")}</section>
      ${o.first_unlock ? `<section class="sh-fp-sec"><h3>Your first achievement</h3>${achLine(o.first_unlock)}<div class="sh-dim small">${P.fmtDate(o.first_unlock.t)}</div></section>` : ""}
    </div></div>`;
}
let meBadgeKind = "all", meBadgeSort = "date";
async function meBadges(body) {
  body.innerHTML = `<div class="sh-dim">Loading badges…</div>`;
  const r = await P.data.meBadges();
  if (P.route.name !== "me") return;
  const draw = () => {
    let list = r.badges.filter(x => meBadgeKind === "all" || (meBadgeKind === "game" ? x.appid : !x.appid));
    list = [...list].sort({ date: (a, b) => (b.t || 0) - (a.t || 0), xp: (a, b) => (b.xp || 0) - (a.xp || 0), rare: (a, b) => (a.scarcity ?? 1e12) - (b.scarcity ?? 1e12) }[meBadgeSort]);
    body.innerHTML = `<div class="sh-me-bh"><div class="sh-tabs2">${[["all", "All"], ["game", "Game badges"], ["steam", "Steam badges"]].map(([k, l]) => `<button data-bk="${k}" class="${meBadgeKind === k ? "on" : ""}">${l}</button>`).join("")}</div>
        <label class="sh-sortby">Sort by <select class="sh-select" id="shBdSort">${[["date", "Newest"], ["xp", "Most XP"], ["rare", "Rarest"]].map(([k, l]) => `<option value="${k}" ${meBadgeSort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <a class="sh-link" href="steam://openurl/${esc((S.player || {}).url || "https://steamcommunity.com/my/")}badges/">Craft and manage in Steam ${I.ext}</a></div>
      ${r.private ? `<div class="sh-empty">Your Steam profile's badges page is private, so only numbers are shown.</div>` : ""}
      <div class="sh-badges">${list.map(x => `<a class="sh-badge" ${x.appid ? `href="#/app/${x.appid}"` : ""} title="${esc(x.name)}">
          <div class="sh-badge-img">${x.image ? `<img src="${esc(P.cached(x.image))}" alt="" loading="lazy">` : I.trophy}</div>
          <div><b>${esc(x.name)}</b>${x.game && !x.name.includes(x.game) ? `<span>${esc(x.game)}${x.foil ? " · Foil" : ""}</span>` : x.foil ? `<span>Foil</span>` : ""}
            <span>${x.level != null && x.appid ? `Level ${x.level} · ` : ""}${x.xp != null ? `${P.nf.format(x.xp)} XP` : ""}</span>
            <em>${x.t ? `Unlocked ${P.fmtDate(x.t)}` : esc(x.unlocked)}${x.scarcity ? ` · ${P.nf.format(x.scarcity)} people have it` : ""}</em></div></a>`).join("") || `<div class="sh-dim small">No badges here.</div>`}</div>`;
    $$("[data-bk]", body).forEach(b => b.onclick = () => { meBadgeKind = b.dataset.bk; draw(); });
    $("#shBdSort", body).onchange = e => { meBadgeSort = e.target.value; draw(); };
  };
  draw();
}
const meH = { q: "", appid: "", month: "" };
async function meHistory(body) {
  body.innerHTML = `<div class="sh-me-hh"><label class="sh-fsearch">${I.search}<input id="shHQ" placeholder="Search achievements or games" value="${esc(meH.q)}"></label>
      <select class="sh-select" id="shHGame"><option value="">All games</option></select><select class="sh-select" id="shHMonth"><option value="">All months</option></select>
      <span class="sh-dim small" id="shHCnt"></span></div><div id="shHList" class="sh-dim">Loading…</div>`;
  let offset = 0, facets = false;
  const load = async (append = false) => {
    const r = await P.data.meHistory(meH.q, meH.appid, meH.month, append ? offset : 0);
    if (P.route.name !== "me") return;
    if (!facets) {
      facets = true;
      $("#shHGame").innerHTML += r.games.map(g => `<option value="${g.appid}" ${String(g.appid) === meH.appid ? "selected" : ""}>${esc(g.name)} (${g.n})</option>`).join("");
      $("#shHMonth").innerHTML += r.months.map(([m, n]) => `<option value="${m}" ${m === meH.month ? "selected" : ""}>${new Date(m + "-01T00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })} (${n})</option>`).join("");
    }
    offset = (append ? offset : 0) + r.items.length;
    $("#shHCnt").textContent = r.total === r.all ? `${P.nf.format(r.all)} achievements` : `${P.nf.format(r.total)} of ${P.nf.format(r.all)}`;
    const list = $("#shHList"); list.className = "";
    let lastDay = append ? list.dataset.lastDay : "";
    const html = r.items.map(u => {
      const day = new Date(u.t * 1000).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const h = day !== lastDay ? `<div class="sh-me-day">${day}</div>` : "";
      lastDay = day;
      return h + `<a class="sh-me-hrow" href="#/game/${u.appid}"><i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i>
        <div><b>${esc(u.name)}</b><span>${esc(u.desc || "")}</span></div><div class="sh-me-hg"><b>${esc(u.game)}</b><span>${u.pct != null ? `${u.pct}% · ${P.rarity(u.pct)}` : ""}</span></div>
        <em>${new Date(u.t * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</em></a>`;
    }).join("");
    list.dataset.lastDay = lastDay;
    $("#shHMore", list)?.remove();
    if (append) list.insertAdjacentHTML("beforeend", html); else list.innerHTML = html || `<div class="sh-dim small">No achievements match.</div>`;
    if (offset < r.total) {
      list.insertAdjacentHTML("beforeend", `<button class="sh-readmore" id="shHMore">Show more (${P.nf.format(r.total - offset)} left)</button>`);
      $("#shHMore").onclick = () => load(true);
    }
  };
  $("#shHQ").oninput = P.debounce(e => { meH.q = e.target.value.trim(); load(); }, 180);
  $("#shHGame").onchange = e => { meH.appid = e.target.value; load(); };
  $("#shHMonth").onchange = e => { meH.month = e.target.value; load(); };
  load();
}
async function meSessions(body) {
  body.innerHTML = `<div class="sh-dim">Loading sessions…</div>`;
  const r = await P.data.sessions(null);
  if (P.route.name !== "me") return;
  if (!r.count) { body.innerHTML = `<div class="sh-empty">No sessions yet. Steam doesn't keep a history of when you played, so Popped logs each session itself from now on, while it runs (the window, or the background popups).</div>`; return; }
  // calendar: last 26 weeks, Monday first, shaded by minutes played
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 7 * 26 + 1 - ((start.getDay() + 6) % 7));
  const cells = [];
  for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, m = r.by_day[k] || 0;
    cells.push(`<i class="${m ? m < 30 ? "l1" : m < 90 ? "l2" : m < 180 ? "l3" : "l4" : ""}" title="${d.toLocaleDateString(undefined, { dateStyle: "medium" })}: ${m ? P.mins(m) : "no play"}"></i>`);
  }
  const hmax = Math.max(1, ...r.hours), gmax = Math.max(1, ...r.games.map(g => g.minutes));
  body.innerHTML = `<div class="sh-prof-n sh-me-ybig"><div><b>${P.mins(r.minutes)}</b><span>played${r.since ? ` since ${P.fmtDate(r.since)}` : ""}</span></div>
      <div><b>${P.nf.format(r.count)}</b><span>sessions</span></div><div><b>${P.mins(Math.round(r.minutes / Math.max(1, r.count)))}</b><span>average session</span></div>
      <div><b>${Object.keys(r.by_day).length}</b><span>days played</span></div></div>
    <section class="sh-fp-sec"><h3>Play calendar <span class="sh-count">(last 26 weeks)</span></h3><div class="sh-heat">${cells.join("")}</div></section>
    <div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Recent sessions</h3><div class="sh-sess-list">${r.sessions.slice(0, 30).map(x => `<a href="#/game/${x.appid}" class="sh-sess-g">${P.img({ appid: x.appid, name: x.name }, "icon", { cls: "sh-row-ico", fallback: "letter" })}<b>${esc(x.name)}</b></a>${sessRow(x)}`).join("")}</div></section>
    </div><div>
      <section class="sh-fp-sec"><h3>Most played</h3>${r.games.slice(0, 10).map(g => `<a class="sh-hb sh-me-tg" href="#/game/${g.appid}"><span>${esc(g.name)}</span>${pctBar(100 * g.minutes / gmax)}<b>${P.mins(g.minutes)}</b></a>`).join("")}</section>
      <section class="sh-fp-sec"><h3>When you start playing</h3><div class="sh-bars sh-hours">${r.hours.map((n, h) => `<div class="sh-bc" title="${h}:00: ${P.plural(n, "session")}"><i style="height:${n / hmax * 100}%"></i><span>${h % 6 === 0 ? h + ":00" : ""}</span></div>`).join("")}</div></section>
    </div></div>`;
}
async function meShots(body) {
  body.innerHTML = `<div class="sh-dim">Looking for screenshots…</div>`;
  const r = await P.data.screenshots(null);
  if (P.route.name !== "me") return;
  if (!r.games.length) { body.innerHTML = `<div class="sh-empty">No Steam screenshots found. Take one in a game with F12.</div>`; return; }
  body.innerHTML = r.games.map(g => `<section class="sh-fp-sec sh-me-shots" data-app="${g.appid}"><h3><a href="#/${S.lib?.games?.some(x => x.appid === g.appid) ? "game" : "app"}/${g.appid}">${esc(g.name)}</a> <span class="sh-count">(${g.n})</span>
      <button class="sh-link" data-dir="${g.appid}">Show folder</button></h3><div class="sh-shots wide"><div class="sh-dim small">Loading…</div></div></section>`).join("");
  $$("[data-dir]", body).forEach(b => b.onclick = () => P.api.open_screenshot_folder(+b.dataset.dir));
  for (const g of r.games) {
    const x = await P.data.screenshots(g.appid);
    const box = $(`[data-app="${g.appid}"] .sh-shots`, body); if (!box) return;
    box.innerHTML = x.shots.slice(0, 12).map((s, i) => `<button data-i="${i}"><img src="${shotUrl(g.appid, s, true)}" alt="" loading="lazy"></button>`).join("");
    $$("[data-i]", box).forEach(b => b.onclick = () => openShots(g.appid, x.shots, +b.dataset.i, g.name));
  }
}
async function meYear(body, year) {
  body.innerHTML = `<div class="sh-dim">Adding up your year…</div>`;
  const y = await P.data.meYear(year ? +year : null);
  if (P.route.name !== "me") return;
  if (!y.year) { body.innerHTML = `<div class="sh-empty">No unlocks with dates yet.</div>`; return; }
  const diff = y.prev_unlocks ? Math.round(100 * (y.unlocks - y.prev_unlocks) / y.prev_unlocks) : null;
  const max = Math.max(1, ...y.months);
  const mname = i => new Date(2000, i, 1).toLocaleDateString(undefined, { month: "short" });
  body.innerHTML = `<div class="sh-me-years-pick">${y.years.map(v => `<a href="#/me/year/${v}" class="${v === y.year ? "on" : ""}">${v}</a>`).join("")}</div>
    <h2 class="sh-me-yh">${y.year} in achievements <button class="sh-btn ghost small" id="shYrShare">Share card</button></h2>
    <div class="sh-prof-n sh-me-ybig">
      <div><b>${P.nf.format(y.unlocks)}</b><span>achievements${diff != null ? ` · <em class="${diff >= 0 ? "sh-lead" : "sh-trail"}">${diff >= 0 ? "+" : ""}${diff}% vs ${y.year - 1}</em>` : ""}</span></div>
      <div><b>${y.games}</b><span>games hunted</span></div>
      <div><b>${y.perfect.length}</b><span>perfect games</span></div>
      <div><b>${y.active_days}</b><span>days with an unlock</span></div>
      <div><b>${y.ultra_rare}</b><span>ultra rare (under 1%)</span></div></div>
    <div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Month by month</h3><div class="sh-bars">${y.months.map((n, i) => `<div class="sh-bc" title="${mname(i)}: ${n}"><em>${n || ""}</em><i style="height:${n / max * 100}%"></i><span>${mname(i)}</span></div>`).join("")}</div>
        ${y.best_day ? `<div class="sh-dim small sh-me-best">Best day: ${new Date(y.best_day.date + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, with ${P.plural(y.best_day.n, "achievement")}.</div>` : ""}</section>
      <section class="sh-fp-sec"><h3>Games you hunted most</h3>${y.top_games.map(g => `<a class="sh-hb sh-me-tg" href="#/game/${g.appid}"><span>${esc(g.name)}</span>${pctBar(100 * g.n / Math.max(1, y.top_games[0].n))}<b>${g.n}</b></a>`).join("")}</section>
    </div><div>
      ${y.rarest.length ? `<section class="sh-fp-sec"><h3>Rarest of the year</h3><div class="sh-fp-feed">${y.rarest.map(achLine).join("")}</div></section>` : ""}
      ${y.perfect.length ? `<section class="sh-fp-sec"><h3>Perfected in ${y.year}</h3><div class="sh-fp-perf">${y.perfect.map(g => `<a href="#/game/${g.appid}" title="${esc(g.name)} · ${P.fmtDate(g.t)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`).join("")}</div></section>` : ""}
      <section class="sh-fp-sec"><h3>First and last</h3>${y.first ? achLine(y.first) : ""}${y.last && y.last !== y.first ? achLine(y.last) : ""}</section>
    </div></div>`;
  $("#shYrShare", body)?.addEventListener("click", () => P.shareCard("year", y, `${y.year} in achievements`));
}

/* ------------------------------------------------------------------ *
 *  READER: a Steam guide or discussion thread inside Popped (read-only;
 *  rating, commenting and favouriting stay in Steam)
 * ------------------------------------------------------------------ */
async function pRead(main, arg) {
  if (P.IS_WEB) { main.innerHTML = `<div class="sh-page">${P.webNote("Steam guides and discussions")}</div>`; return; }
  const m = /^(\d+)\/(.+)$/.exec(arg || "");
  const page = m ? +m[1] : 1, url = m ? m[2] : arg;
  main.innerHTML = `<div class="sh-page sh-read"><div class="sh-dim small">Loading…</div></div>`;
  const x = await P.data.read(url, page);
  if (P.route.name !== "read" || P.route.arg !== arg) return;
  const el = $(".sh-read", main);
  if (x.error && !x.title) { el.innerHTML = `<div class="sh-empty">${esc(x.error)}${/^https:\/\/steamcommunity\.com\//.test(url) ? `<br><br><a class="sh-link" href="steam://openurl/${esc(url)}">Open in Steam ${I.ext}</a>` : ""}</div>`; return; }
  const owned = x.appid && S.lib?.games?.some(g => g.appid === x.appid);
  const game = x.appid ? `<a class="sh-link" href="#/${owned ? "game" : "app"}/${x.appid}">${esc(S.lib?.games?.find(g => g.appid === x.appid)?.name || "Game page")}</a><span>›</span>` : "";
  const openSteam = `<a class="sh-btn ghost" href="steam://openurl/${esc(x.url)}" title="Rate, comment or favourite in Steam">${I.ext}Open in Steam</a>`;
  const back = history.length > 1 ? `<button class="sh-btn ghost" id="rdBack">${I.left}Back</button>` : "";
  if (x.kind === "guide") {
    const stars = x.stars ? `<span class="sh-stars" title="${x.stars} of 5 stars">${"★".repeat(x.stars)}<s>${"★".repeat(5 - x.stars)}</s></span>` : "";
    el.innerHTML = `<div class="rd-crumb">${back}${game}<span>Guide</span><span class="rd-sp"></span>${openSteam}</div>
      <div class="rd-cols"><article class="rd-body">
        <header class="rd-head">${x.image ? `<img class="rd-cover" src="${esc(P.cached(x.image))}" alt="">` : ""}<div>
          <h1>${esc(x.title)}</h1>
          <div class="rd-meta">${x.author ? `By <b>${esc(x.author)}</b>` : ""}${stars}${x.ratings ? `<span>${esc(x.ratings)}</span>` : ""}
            ${x.updated ? `<span>Updated ${esc(x.updated)}</span>` : x.posted ? `<span>Posted ${esc(x.posted)}</span>` : ""}</div>
          ${x.desc ? `<div class="rd-desc">${x.desc}</div>` : ""}</div></header>
        ${(x.sections || []).map((sc, i) => `<section class="rd-sec" id="rdS${i}"><h2>${esc(sc.title)}</h2><div class="rd-html">${sc.html}</div></section>`).join("")}
      </article>
      ${(x.sections || []).length > 1 ? `<nav class="rd-toc"><h4>Contents</h4>${x.sections.map((sc, i) => `<button data-sec="${i}">${esc(sc.title)}</button>`).join("")}</nav>` : ""}</div>`;
    $$("[data-sec]", el).forEach(b => b.onclick = () => $(`#rdS${b.dataset.sec}`, el).scrollIntoView({ behavior: "smooth", block: "start" }));
  } else {
    const post = (p, op) => `<div class="rd-post ${op ? "op" : ""}"><div class="rd-post-h"><b>${esc(p.author || "Someone")}</b>${p.t ? `<span>${P.fmtDate(p.t)}</span>` : ""}</div>
      <div class="rd-html">${p.html || `<span class="sh-dim">(empty)</span>`}</div></div>`;
    const pager = x.pages > 1 ? `<div class="rd-pager">
      ${page > 1 ? `<a class="sh-btn ghost" href="#/read/${page - 1}/${encodeURIComponent(url)}">${I.left}Previous page</a>` : ""}
      <span>Page ${page} of ${x.pages}</span>
      ${page < x.pages ? `<a class="sh-btn ghost" href="#/read/${page + 1}/${encodeURIComponent(url)}">Next page${I.right}</a>` : ""}</div>` : "";
    el.innerHTML = `<div class="rd-crumb">${back}${game}<span>${esc(x.forum || "Discussions")}</span><span class="rd-sp"></span>${openSteam}</div>
      <article class="rd-body rd-thread"><h1>${esc(x.title)}</h1>
        ${page === 1 ? post(x.op, true) : ""}
        <div class="rd-replies-h">${P.plural(x.total || 0, "reply", "replies")}</div>
        ${(x.replies || []).map(r => post(r)).join("") || `<div class="sh-dim small">No replies on this page.</div>`}
        ${pager}</article>`;
  }
  $("#rdBack", el)?.addEventListener("click", () => history.back());
  // images go through the art cache; Steam links inside the text open in Popped where it can show them
  $$(".rd-html img, .rd-desc img", el).forEach(i => { i.src = P.cached(i.getAttribute("src")); });
  $$(".rd-html a[href], .rd-desc a[href]", el).forEach(a => { const h = P.inAppHref(a.getAttribute("href")); if (h) a.setAttribute("href", h); });
}

/* ------------------------------------------------------------------ *
 *  Deadlines, the 100% forecast and the calendar
 * ------------------------------------------------------------------ */
const dlWhat = d => d.title || (d.ach ? `${d.ach}` : d.game || "Deadline");
const dlWhen = k => { const n = P.daysUntil(k); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n < 0 ? `${-n} days ago` : n < 14 ? `In ${n} days` : P.keyDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short", year: P.keyDate(k).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
const evWhen = e => { const now = Date.now() / 1000; return e.start > now ? `Starts ${P.fcWhen(e.start)}` : e.end > now ? `Until ${P.fcWhen(e.end)}` : `Ended ${P.fcWhen(e.end)}`; };

/* Add or edit a deadline: a whole game, one achievement, or anything you name yourself */
async function editDeadline(pre = {}, gctx = null) {
  const L = await P.data.lib().catch(() => ({ games: [] }));
  let g = gctx || (pre.appid ? await P.data.game(pre.appid).catch(() => null) : null);
  const games = L.games.filter(x => !x.done && !x.hidden).sort((a, b) => (b.last_played || 0) - (a.last_played || 0));
  const def = pre.date || P.dayKey(new Date(Date.now() + 14 * 86400000));
  const ov = P.overlay(`<div class="sh-dlg"><h3>${pre.id ? "Edit deadline" : "New deadline"}</h3>
    <label>Game<select class="sh-select" id="dlGame"><option value="">No game (your own event)</option>
      ${games.map(x => `<option value="${x.appid}" ${x.appid === pre.appid ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
      ${pre.appid && !games.some(x => x.appid === pre.appid) ? `<option value="${pre.appid}" selected>${esc(g?.name || pre.game || "This game")}</option>` : ""}</select></label>
    <label id="dlAchL">Goal<select class="sh-select" id="dlAch"></select></label>
    <label>Name <span class="sh-dim">(optional when you picked a game)</span><input class="sh-input" id="dlTitle" maxlength="120" value="${esc(pre.title || "")}" placeholder="e.g. Finish before the sequel, Winter event ends"></label>
    <div class="sh-dl-row"><label>Date<input class="sh-input" type="date" id="dlDate" value="${esc(def)}" min="${P.dayKey(new Date())}"></label>
      <label>Remind me<select class="sh-select" id="dlRem">${[[0, "Only on the day"], [1, "1 day before"], [2, "2 days before"], [3, "3 days before"], [7, "A week before"], [14, "Two weeks before"]]
        .map(([v, l]) => `<option value="${v}" ${(pre.remind ?? 1) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <label>Note<textarea class="sh-input" id="dlNote" rows="2" maxlength="500" placeholder="Why this date, what to do first…">${esc(pre.note || "")}</textarea></label>
    <div class="sh-dl-help" id="dlHelp"></div>
    <div class="sh-goal-acts">${pre.id ? `<button class="sh-btn ghost" id="dlDel">Delete</button><button class="sh-btn ghost" id="dlDone">${pre.done ? "Not done" : "Mark done"}</button>` : ""}
      <span class="sh-sp"></span><button class="sh-btn ghost" id="dlCancel">Cancel</button><button class="sh-btn primary" id="dlSave">Save</button></div></div>`, "sh-goal-ov");
  const sel = $("#dlGame", ov), achSel = $("#dlAch", ov), date = $("#dlDate", ov);
  const fillAch = () => {
    $("#dlAchL", ov).hidden = !g;
    if (!g) return;
    const locked = g.achievements.filter(a => !a.achieved);
    achSel.innerHTML = `<option value="">100% the game (${locked.length} left)</option>` + locked.map(a =>
      `<option value="${esc(a.api)}" ${a.api === pre.api ? "selected" : ""}>${esc(spoiler(a) ? "Hidden achievement" : a.name)}${(a.flags || []).includes("seasonal") ? " (seasonal)" : ""}</option>`).join("");
  };
  const help = () => {
    const el = $("#dlHelp", ov), k = date.value;
    if (!g || !k || achSel.value) { el.innerHTML = ""; return; }
    const f = g.forecast, n = P.daysUntil(k);
    const need = g.est_left_h != null && n > 0 ? P.needPerWeek(g.est_left_h, k) : null;
    el.innerHTML = [f ? `Forecast: ${esc(P.fcText(f))}.` : "",
      need != null ? `To make it you'd play about <b>${need < 1 ? Math.round(need * 60) + " min" : need.toFixed(1) + " h"} a week</b> (${P.fmtH(g.est_left_h)} left).` : ""].filter(Boolean).join(" ");
  };
  sel.onchange = async () => { g = +sel.value ? await P.data.game(+sel.value).catch(() => null) : null; pre.api = ""; fillAch(); help(); };
  achSel.onchange = help; date.oninput = help;
  fillAch(); help();
  $("#dlCancel", ov).onclick = () => P.closeOverlay();
  const after = () => { P.closeOverlay(); P.rerender(); };
  $("#dlDel", ov)?.addEventListener("click", async () => { await P.actions.removeDeadline(pre.id); P.toast("Deadline deleted"); after(); });
  $("#dlDone", ov)?.addEventListener("click", async () => { if (await P.actions.saveDeadline({ ...pre, done: !pre.done })) after(); });
  $("#dlSave", ov).onclick = async () => {
    const d = { id: pre.id, appid: +sel.value || null, api: g ? achSel.value || null : null, title: $("#dlTitle", ov).value, date: date.value,
      remind: +$("#dlRem", ov).value, note: $("#dlNote", ov).value, done: !!pre.done };
    if (await P.actions.saveDeadline(d)) after();
  };
}

/* Game page side panel: time to 100% (your own estimate); HowLongToBeat only as a link */
function drawGameTime(g) {
  const el = $("#shTimeP"); if (!el) return;
  const src = g.time_src === "own" ? "Your own time." : "No time yet: set your own below.";
  el.innerHTML = `<header><h3>Time to 100%</h3><a class="sh-link" href="${esc(P.hltbUrl(g.name))}" title="Look it up on HowLongToBeat">HowLongToBeat ${I.ext}</a></header>
    <div class="sh-time-big">${g.c100_h != null ? P.fmtH(g.c100_h) : "–"}</div>
    <div class="sh-dim small">${src}${!g.done && g.est_left_h != null ? ` About ${P.fmtH(g.est_left_h)} left.` : ""}</div>
    <div class="sh-time-own"><input class="sh-input small" id="shTimeIn" type="number" min="0.5" max="10000" step="0.5" placeholder="Hours" value="${g.time_src === "own" ? g.c100_h : ""}">
      <button class="sh-btn small" id="shTimeSave">${g.time_src === "own" ? "Change" : "Use my time"}</button>
      ${g.time_src === "own" ? `<button class="sh-link" id="shTimeClr">Clear my time</button>` : ""}</div>`;
  const save = v => P.actions.setTime(g.appid, v);   // "changed" redraws the page
  $("#shTimeSave", el).onclick = () => { const v = parseFloat($("#shTimeIn", el).value); if (v > 0 && v <= 10000) save(v); else P.toast("Enter your hours to 100% (up to 10,000)"); };
  $("#shTimeIn", el).onkeydown = e => { if (e.key === "Enter") $("#shTimeSave", el).click(); };
  const clr = $("#shTimeClr", el); if (clr) clr.onclick = () => save(null);
}

/* Game page side panel: when you'll finish, and this game's deadlines */
function drawGameForecast(g) {
  const el = $("#shFcP"); if (!el) return;
  const f = g.forecast, dls = (g.deadlines || []).filter(d => !d.done);
  el.innerHTML = `<header><h3>100% forecast</h3><button class="sh-link" id="shFcAdd">${I.cal}Set a deadline</button></header>
    ${g.done ? `<div class="sh-fc-big">Done${g.completed_at ? ` on ${P.fmtDate(g.completed_at)}` : ""}</div>`
      : f?.date ? `<div class="sh-fc-big">${esc(P.fcWhen(f.date))}</div><div class="sh-dim small">At ${esc(P.fcRate(f))}, from ${f.how === "unlocks" ? "your unlocks in the last 4 weeks" : esc(f.basis)}.${f.est_left_h != null ? ` ${P.fmtH(f.est_left_h)} left.` : ""}</div>`
      : `<div class="sh-dim small">${esc(P.fcText(f) || "No forecast").replace(/^./, c => c.toUpperCase())}.</div>`}
    ${dls.map(d => { const n = P.daysUntil(d.date), need = !d.api && g.est_left_h != null && n > 0 ? P.needPerWeek(g.est_left_h, d.date) : null;
      return `<button class="sh-dlrow ${d.met ? "met" : n < 0 ? "late" : ""}" data-dl="${esc(d.id)}">${I.flag}<div><b>${esc(d.ach || d.title || "100%")}</b>
        <span>${d.met ? "Made it" : esc(dlWhen(d.date))}${need != null && !d.met ? ` · needs ${need < 1 ? Math.round(need * 60) + " min" : need.toFixed(1) + " h"} a week` : ""}</span></div></button>`; }).join("")}`;
  $("#shFcAdd", el).onclick = () => editDeadline({ appid: g.appid }, g);
  $$("[data-dl]", el).forEach(b => b.onclick = () => editDeadline(dls.find(d => d.id === b.dataset.dl), g));
}

/* Home: what's coming up (deadlines, events in your games, the next forecast finish) */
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

/* Stats: the backlog forecast, with "what if I played N hours a week" */
async function drawStatsForecast(el) {
  if (!el) return;
  const F = (await P.data.calendar().catch(() => null))?.forecast;
  if (!F || !el.isConnected) return;
  const B = F.backlog;
  let wh = Math.max(0.5, F.weekly_h || 5);
  const draw = () => {
    const when = B.hours ? Date.now() / 1000 + B.hours / wh * 7 * 86400 : null;
    const soon = F.games.filter(x => x.date).slice(0, 8);
    const act = F.games.filter(x => x.est_left_h != null && x.last_played > Date.now() / 1000 - 90 * 86400);
    const actH = act.reduce((t, x) => t + x.est_left_h, 0), actWhen = actH ? Date.now() / 1000 + actH / wh * 7 * 86400 : null;
    // no game has a time to 100% (you set those yourself on game pages): don't claim "0 h left"
    const noTimes = !B.hours && B.unknown >= B.games;
    // the dates use the "what if" hours; say so when that isn't your real pace (e.g. no recent play gives 5 h)
    const atRate = Math.abs(wh - (F.weekly_h || 0)) > 0.05 ? ` at ${P.nf.format(wh)} h a week` : "";
    el.innerHTML = `<div class="sh-fc-sum">${noTimes
        ? `<div><b>–</b><span>${P.plural(B.games, "started game")}, none with a time to 100% yet</span></div>`
        : `<div><b>${P.nf.format(Math.round(B.hours))} h</b><span>left in ${P.plural(B.games, "started game")}${B.unknown ? ` (${B.unknown} without a time)` : ""}</span></div>`}
        <div><b>${(F.weekly_h || 0).toFixed(1)} h</b><span>a week lately, from ${esc(F.basis)}</span></div>
        <div><b>${when ? esc(P.fcWhen(when)) : "–"}</b><span>${noTimes ? "set your own times on game pages to see when they're all done" : `all of them done${atRate}`}</span></div></div>
      ${act.length ? `<div class="sh-fc-act">The ${P.plural(act.length, "game")} you played in the last 90 days (${P.nf.format(Math.round(actH))} h left): done <b>${esc(P.fcWhen(actWhen))}</b>${atRate}</div>` : ""}
      ${noTimes ? "" : `<div class="sh-fc-what"><label>What if I played <input class="sh-input" type="number" id="shFcH" min="0.5" max="100" step="0.5" value="${wh}"> hours a week</label></div>`}
      ${soon.length ? `<h4 class="sh-fc-h4">Next to finish</h4>${soon.map(x => `<a class="sh-fc-g" href="#/game/${x.appid}"><i class="sh-ficon" style="${x.icon ? `background-image:url('${esc(P.cached(x.icon))}')` : ""}"></i>
        <span>${esc(x.name)}</span><em>${x.unlocked}/${x.total_ach}</em><b>${esc(P.fcWhen(x.date))}</b></a>`).join("")}` : `<div class="sh-dim small">Play a bit and Popped learns your pace: forecasts use your playtime over the last few weeks.</div>`}`;
    if ($("#shFcH", el)) $("#shFcH", el).onchange = e => { wh = Math.max(0.5, +e.target.value || wh); draw(); };
  };
  draw();
}

/* Calendar page: a month of deadlines, events in your games, forecast finishes, and the days you played */
let calMonth = null;
async function pCalendar(main) {
  if (!S.has_data) return pConnect(main);
  if (!calMonth) { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
  const C = await P.data.calendar();
  if (P.route.name !== "calendar") return;
  let events = [];
  main.innerHTML = `<div class="sh-page sh-calpage"><div class="sh-cal-main">
      <header class="sh-cal-h"><h1 id="shCalT"></h1><button class="sh-ico" id="shCalPrev" title="Previous month">${I.left}</button><button class="sh-ico" id="shCalNext" title="Next month">${I.right}</button>
        <button class="sh-btn ghost small" id="shCalToday">Today</button><span class="sh-sp"></span>
        <span class="sh-cal-key"><i class="k-dl"></i>Deadline<i class="k-ev"></i>Event<i class="k-fc"></i>Forecast 100%<i class="k-pl"></i>Played</span>
        <button class="sh-btn primary small" id="shCalAdd">${I.plus}Add deadline</button></header>
      <div class="sh-cal-grid" id="shCalGrid"></div></div>
    <aside class="sh-cal-side"><section class="sh-panel" id="shCalUp"></section><section class="sh-panel" id="shCalEv"><header><h3>Events in your games</h3></header><div class="sh-dim small">Checking Steam's event calendar…</div></section></aside></div>`;
  const grid = $("#shCalGrid");
  const draw = () => {
    $("#shCalT").textContent = calMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const first = new Date(calMonth), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));   // weeks start on Monday
    const today = P.dayKey(new Date());
    const fcBy = {}; for (const x of C.forecast.games) if (x.date) (fcBy[P.dayKey(new Date(x.date * 1000))] ||= []).push(x);
    const dlBy = {}; for (const d of C.deadlines) (dlBy[d.date] ||= []).push(d);
    const days = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    grid.innerHTML = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(w => `<div class="sh-cal-wd">${w}</div>`).join("") + days.map(d => {
      const k = P.dayKey(d), t0 = d.getTime() / 1000, t1 = t0 + 86400;
      const evs = events.filter(e => e.start < t1 && e.end > t0);
      const mins = C.play_days[k] || 0, unl = C.unlock_days[k] || 0;
      const items = [
        ...evs.map(e => `<a class="sh-cal-it ev ${e.start >= t0 ? "first" : ""} ${e.end < t1 ? "last" : ""}" href="${esc(inSteam(e.url))}" title="${esc(e.game)}: ${esc(e.title)}">${e.start >= t0 || d.getDay() === 1 ? `<span>${esc(e.game)}</span>` : "&nbsp;"}</a>`),
        ...(dlBy[k] || []).map(d2 => `<button class="sh-cal-it dl ${d2.done || d2.met ? "ok" : ""}" data-dl="${esc(d2.id)}" title="${esc(dlWhat(d2))}${d2.game && d2.ach ? " · " + esc(d2.game) : ""}">${I.flag}<span>${esc(dlWhat(d2))}</span></button>`),
        ...(fcBy[k] || []).map(x => `<a class="sh-cal-it fc" href="#/game/${x.appid}" title="Forecast: ${esc(x.name)} at 100%">${I.trophy}<span>${esc(x.name)}</span></a>`)];
      return `<div class="sh-cal-d ${d.getMonth() !== calMonth.getMonth() ? "out" : ""} ${k === today ? "today" : ""}" data-day="${k}">
        <div class="sh-cal-n"><b>${d.getDate()}</b>${mins || unl ? `<span class="sh-cal-pl" title="${mins ? `Played ${P.mins ? P.mins(mins) : mins + " min"}` : ""}${mins && unl ? " · " : ""}${unl ? P.plural(unl, "unlock") : ""}">${unl ? `${I.trophy}${unl}` : ""}${mins ? "<i></i>" : ""}</span>` : ""}</div>
        <div class="sh-cal-its">${items.slice(0, 4).join("")}${items.length > 4 ? `<em class="sh-cal-more">+${items.length - 4} more</em>` : ""}</div></div>`;
    }).join("");
    $$("[data-dl]", grid).forEach(b => b.onclick = e => { e.stopPropagation(); editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)); });
    $$(".sh-cal-d:not(.out)", grid).forEach(c => c.ondblclick = () => { if (P.daysUntil(c.dataset.day) >= 0) editDeadline({ date: c.dataset.day }); });
  };
  const drawSide = () => {
    const up = $("#shCalUp"); if (!up) return;
    const open = C.deadlines.filter(d => !d.done && !d.met), past = open.filter(d => P.daysUntil(d.date) < 0), soon = open.filter(d => P.daysUntil(d.date) >= 0);
    const B = C.forecast.backlog;
    up.innerHTML = `<header><h3>Your deadlines</h3><span class="sh-count">(${soon.length})</span></header>
      ${[...past, ...soon].map(d => `<button class="sh-upc-r ${P.daysUntil(d.date) < 0 ? "late" : ""}" data-dl="${esc(d.id)}"><i class="sh-upc-i dl">${I.flag}</i><div><b>${esc(dlWhat(d))}</b>
        <span>${d.ach ? esc(d.game) + " · " : ""}${esc(dlWhen(d.date))}${P.daysUntil(d.date) < 0 ? " · missed" : ""}</span></div></button>`).join("")
        || `<div class="sh-dim small">No deadlines yet. Add one here, from a game page (More › Set a deadline) or from an achievement. Double-click a day to add one for that date.</div>`}
      ${C.deadlines.some(d => d.done || d.met) ? `<div class="sh-dim small sh-cal-done">${P.plural(C.deadlines.filter(d => d.done || d.met).length, "deadline")} done</div>` : ""}
      <h4 class="sh-fc-h4">Forecast</h4><div class="sh-dim small">${B.hours ? `${P.nf.format(Math.round(B.hours))} h left in ${P.plural(B.games, "started game")}; at ${(C.forecast.weekly_h || 0).toFixed(1)} h a week that's ${B.date ? "done " + esc(P.fcWhen(B.date)) : "not done any time soon"}. <a class="sh-link" href="#/stats">Details</a>` : B.games ? `${P.plural(B.games, "started game")}, none with a time to 100% yet: set your own on a game page.` : "Nothing started and unfinished."}</div>`;
    $$("[data-dl]", up).forEach(b => b.onclick = () => editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)));
    const ev = $("#shCalEv"); if (!ev || !events.loaded) return;
    const now = Date.now() / 1000, live = events.filter(e => e.end > now);
    ev.innerHTML = `<header><h3>Events in your games</h3><span class="sh-count">(${live.length})</span></header>
      ${live.map(e => `<a class="sh-upc-r" href="${esc(inSteam(e.url))}"><i class="sh-upc-i ev">${I.event}</i><div><b>${esc(e.title)}</b><span>${esc(e.game)} · ${esc(evWhen(e))}${e.seasonal ? ` · ${P.plural(e.seasonal, "seasonal achievement")} left` : ""}</span></div></a>`).join("")
        || `<div class="sh-dim small">${events.error ? "Couldn't reach Steam's event calendar." : "No running or upcoming in-game events in the games you track or played lately."}</div>`}
      <div class="sh-dim small sh-cal-note">From Steam's event calendar, for tracked games, games with a deadline and started games you played in the last 60 days.</div>`;
  };
  $("#shCalPrev").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); draw(); };
  $("#shCalNext").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); draw(); };
  $("#shCalToday").onclick = () => { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); draw(); };
  $("#shCalAdd").onclick = () => editDeadline({});
  draw(); drawSide();
  const r = await P.data.calendarEvents().catch(() => ({ items: [], error: true }));
  if (P.route.name !== "calendar" || !grid.isConnected) return;
  events = r.items || []; events.loaded = true; events.error = r.error;
  draw(); drawSide();
}

/* ------------------------------------------------------------------ *
 *  Friend challenges: weekly boards and races to 100%
 * ------------------------------------------------------------------ */
const personHref = p => p.me ? "#/me" : `#/friend/${p.steamid}`;
const chAv = p => `<span class="sh-av sm" style="${p.avatar ? `background-image:url('${esc(P.cached(p.avatar))}')` : ""}">${p.avatar ? "" : esc((p.name || "?")[0])}</span>`;
const rarCls = pct => pct == null ? "" : pct < 1 ? "r4" : pct < 5 ? "r3" : pct < 20 ? "r2" : "r1";
async function pChallenges(main, arg, force) {
  if (!S.has_data) return pConnect(main);
  main.innerHTML = `<div class="sh-page sh-chpage"><div class="sh-dim">Checking this week's unlocks…</div></div>`;
  const r = await P.data.challenges(!!force).catch(e => ({ error: String(e) }));
  if (P.route.name !== "challenges") return;
  const page = $(".sh-chpage", main);
  if (r.error) {
    page.innerHTML = r.error === "no_friends" ? `<div class="sh-empty">Challenges need your friends list. Open <a class="sh-link" href="#/friends">Friends</a> and press Refresh friends first.</div>`
      : `<div class="sh-empty">${esc(r.error)}</div>`;
    return;
  }
  const W = r.week, now = Date.now() / 1000;
  const fmt = t => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const left = Math.max(0, Math.ceil((W.end - now) / 86400));
  const maxN = Math.max(1, ...W.most.map(x => x.count));
  page.innerHTML = `<header class="sh-ch-h"><h1>Challenges</h1><span class="sh-dim">${fmt(W.start)} – ${fmt(W.end - 1)} · ${left <= 1 ? "ends tonight" : `ends in ${left} days`}</span><span class="sh-sp"></span>
      <button class="sh-btn ghost" id="chCircle">${I.friends || ""}Choose friends <span class="sh-count">(${r.circle.length})</span></button>
      <button class="sh-btn primary" id="chRace">${I.plus}New race</button><button class="sh-ico" id="chRef" title="Check again">${I.refresh}</button></header>
    <p class="sh-dim small sh-ch-lead">You and ${P.plural(r.circle.length, "friend")}, Monday to Sunday. Friends don't need Popped: it reads everyone's public Steam achievements. ${r.custom_circle ? "" : "Popped picked the friends you share the most games with; choose your own any time."}</p>
    <div class="sh-ch-cols">
      <section class="sh-sec"><header><h2>Most achievements</h2></header>
        ${W.most.map((p, i) => `<a class="sh-ch-row ${p.me ? "me" : ""}" href="${personHref(p)}"><em class="sh-ch-n ${i === 0 && p.count ? "gold" : ""}">${i + 1}</em>${chAv(p)}
          <div class="sh-ch-t"><b>${esc(p.name)}${p.me ? " (you)" : ""}</b>${pctBar(100 * p.count / maxN, i === 0 && p.count ? "gold" : "")}</div>
          <span class="sh-ch-v"><b>${p.count}</b>${p.games ? `<span>in ${P.plural(p.games, "game")}</span>` : ""}</span></a>`).join("")}
        ${W.private.length ? `<div class="sh-dim small sh-ch-priv">Not counted (private game details): ${W.private.map(p => esc(p.name)).join(", ")}</div>` : ""}</section>
      <section class="sh-sec"><header><h2>Rarest unlock</h2></header>
        ${W.rarest.map((p, i) => `<div class="sh-ch-row ${p.me ? "me" : ""}"><em class="sh-ch-n ${i === 0 ? "gold" : ""}">${i + 1}</em><a href="${personHref(p)}">${chAv(p)}</a>
          <i class="sh-ch-ach" style="${p.best.icon ? `background-image:url('${esc(P.cached(p.best.icon))}')` : ""}"></i>
          <div class="sh-ch-t"><b>${esc(p.best.name)}</b><span>${esc(p.name)}${p.me ? " (you)" : ""} · <a href="#/app/${p.best.appid}">${esc(p.best.game)}</a></span></div>
          <span class="sh-ch-v ${rarCls(p.best.pct)}"><b>${p.best.pct}%</b><span>of players</span></span></div>`).join("")
          || `<div class="sh-dim small">No unlocks with a known rarity yet this week.</div>`}</section>
    </div>
    <section class="sh-sec sh-ch-races"><header><h2>Races to 100%</h2><span class="sh-count">(${r.races.length})</span></header>
      ${r.races.map(race => `<div class="sh-race ${race.winner ? "won" : ""}" data-race="${esc(race.id)}">
        <a class="sh-race-art" href="#/game/${race.appid}">${P.img({ appid: race.appid, name: race.name }, "header", { fallback: "text", alt: race.name })}</a>
        <div class="sh-race-b"><div class="sh-race-h"><b>${esc(race.name)}</b><span class="sh-dim small">Started ${fmt(race.start)}${race.winner ? ` · ${race.winner.me ? "you won" : esc(race.winner.name) + " won"} on ${fmt(race.winner.done_at)}` : ""}</span>
          <span class="sh-sp"></span><button class="sh-link" data-end="${esc(race.id)}">${race.winner ? "Archive" : "End race"}</button></div>
          ${race.rows.map(p => `<div class="sh-race-r ${p.me ? "me" : ""}">${chAv(p)}<span class="sh-race-name">${esc(p.name)}${p.me ? " (you)" : ""}</span>
            ${p.private ? `<span class="sh-dim small">Private game details</span>` : p.out ? `<span class="sh-dim small">Already had 100% before the start</span>`
              : `${pctBar(p.pct, p.finished ? "gold" : "")}<span class="sh-race-v">${p.finished ? `${I.trophy}${fmt(p.done_at)}` : `${p.unlocked}/${p.total}`}</span>`}</div>`).join("")}</div></div>`).join("")
        || `<div class="sh-dim small">Pick a game you and friends own, and see who unlocks everything first. Progress before the start counts, so it's fair to race in a game you've all played.</div>`}</section>
    ${chHistory(r.history)}`;
  $("#chRef").onclick = () => pChallenges(main, arg, true);
  $("#chCircle").onclick = () => chooseCircle(r);
  $("#chRace").onclick = () => newRace(r);
  $$("[data-end]", page).forEach(b => b.onclick = async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Click again to confirm"; return; }
    await P.api.end_race(b.dataset.end); pChallenges(main, arg, true);
  });
}
function chHistory(h) {
  const weeks = Object.entries(h.weeks || {}).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8);
  const races = (h.races || []).slice(0, 8);
  if (!weeks.length && !races.length) return "";
  const wl = ([wk, w]) => { const m = w.most?.[0], r0 = w.rarest?.[0], ach = w.rarest_ach?.[0];
    return `<div class="sh-ch-hist"><span class="sh-ch-wk">${new Date(w.start * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
      ${m ? `<span>${I.trophy}<b>${esc(m.me ? "You" : m.name)}</b> ${m.value} achievements</span>` : "<span class='sh-dim'>No unlocks</span>"}
      ${r0 && ach ? `<span class="sh-dim">Rarest: <b>${esc(r0.me ? "you" : r0.name)}</b>, ${esc(ach.name)} (${r0.value}%)</span>` : ""}</div>`; };
  return `<section class="sh-sec"><header><h2>Earlier</h2></header>
    ${weeks.map(wl).join("")}
    ${races.map(x => `<div class="sh-ch-hist"><span class="sh-ch-wk">Race</span><span>${I.trophy}<b>${esc(x.winner.me ? "You" : x.winner.name)}</b> won ${esc(x.name)}</span></div>`).join("")}</section>`;
}
function chooseCircle(r) {
  const sel = new Set(r.circle);
  const ov = P.overlay(`<div class="sh-goalpick"><h3>Your challenge circle</h3><p class="sh-dim small">Up to 12 friends. The weekly boards compare you with them; races can include any of them.</p>
    <input class="sh-input" id="ccQ" placeholder="Search friends">
    <div class="sh-goal-list" id="ccList">${r.friends.map(f => `<label data-n="${esc(f.name.toLowerCase())}"><input type="checkbox" value="${esc(f.steamid)}" ${sel.has(f.steamid) ? "checked" : ""}>${chAv(f)}<div><b>${esc(f.name)}</b></div></label>`).join("")}</div>
    <div class="sh-goal-acts"><button class="sh-btn ghost" id="ccAuto">Let Popped pick</button><span class="sh-sp"></span><button class="sh-btn ghost" id="ccCancel">Cancel</button><button class="sh-btn primary" id="ccSave">Save</button></div></div>`, "sh-goal-ov");
  const boxes = $$("input[type=checkbox]", ov);
  boxes.forEach(b => b.onchange = () => { if (boxes.filter(x => x.checked).length > 12) { b.checked = false; P.toast("Up to 12 friends"); } });
  $("#ccQ", ov).oninput = e => { const q = e.target.value.toLowerCase(); $$("#ccList label", ov).forEach(l => l.hidden = !l.dataset.n.includes(q)); };
  $("#ccCancel", ov).onclick = () => P.closeOverlay();
  const done = async list => { await P.api.set_circle(list); P.closeOverlay(); P.data.challenges(true).catch(() => {}); P.rerender(); };
  $("#ccAuto", ov).onclick = () => done([]);
  $("#ccSave", ov).onclick = () => done(boxes.filter(b => b.checked).map(b => b.value));
}
async function newRace(r) {
  const who = Object.fromEntries(r.friends.map(f => [f.steamid, f]));
  const ov = P.overlay(`<div class="sh-goalpick sh-racepick"><h3>New race to 100%</h3><p class="sh-dim small">The first to unlock every achievement after today wins. Pick a game you haven't finished; friends from your circle who own it are listed.</p>
    <input class="sh-input" id="rpQ" placeholder="Search your games"><div class="sh-goal-list" id="rpList"><div class="sh-dim small">Finding games you share…</div></div>
    <div id="rpWho" class="sh-race-who"></div>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="rpCancel">Cancel</button><button class="sh-btn primary" id="rpGo" disabled>Start race</button></div></div>`, "sh-goal-ov");
  $("#rpCancel", ov).onclick = () => P.closeOverlay();
  const games = await P.api.race_candidates(null).catch(() => []);
  if (!ov.isConnected) return;
  let pick = null;
  const drawList = q => {
    $("#rpList", ov).innerHTML = games.filter(g => !q || g.name.toLowerCase().includes(q)).slice(0, 60).map(g => `<label class="${pick?.appid === g.appid ? "on" : ""}"><input type="radio" name="rp" value="${g.appid}" ${pick?.appid === g.appid ? "checked" : ""}>
      <i class="sh-ficon" style="${g.icon ? `background-image:url('${esc(P.cached(g.icon))}')` : ""}"></i><div><b>${esc(g.name)}</b><span>You: ${Math.floor(g.pct)}%${g.est_left_h != null ? ` · ≈ ${P.fmtH(g.est_left_h)} left` : ""}</span></div>
      <em class="sh-race-owners">${g.owners.slice(0, 5).map(s => who[s] ? chAv(who[s]) : "").join("")}${g.owners.length > 5 ? `+${g.owners.length - 5}` : ""}</em></label>`).join("")
      || `<div class="sh-dim small">${games.length ? "No match." : "None of your circle's friends own one of your unfinished games (or friends need a refresh)."}</div>`;
    $$("#rpList input", ov).forEach(i => i.onchange = () => { pick = games.find(g => g.appid === +i.value); drawWho(); });
  };
  const drawWho = () => {
    $("#rpWho", ov).innerHTML = pick ? `<div class="sh-dim small">Racing in <b>${esc(pick.name)}</b> against:</div>${pick.owners.map(s => `<label><input type="checkbox" value="${esc(s)}" checked>${who[s] ? chAv(who[s]) : ""}<span>${esc(who[s]?.name || "Friend")}</span></label>`).join("")}` : "";
    $("#rpGo", ov).disabled = !pick;
  };
  $("#rpQ", ov).oninput = e => drawList(e.target.value.trim().toLowerCase());
  drawList("");
  $("#rpGo", ov).onclick = async () => {
    const sids = $$("#rpWho input:checked", ov).map(i => i.value);
    const res = await P.api.new_race(pick.appid, sids);
    if (!res.ok) { P.toast(res.message); return; }
    P.closeOverlay(); P.toast("Race started"); P.data.challenges(true).catch(() => {}); P.rerender();
  };
}

P.registerLook({ id: "shelf", mount, render, sounds, save: savePage, restore: restorePage, snapshot, showSnapshot, pageSearch });
})();
