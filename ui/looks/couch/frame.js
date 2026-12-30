/* Couch: the bar at the top, the button bar, the side menu, the quick panel and the art behind the page. */
import { takeDownloads } from "../shelf/frame.js";
import { wireMenus } from "../shelf/menus.js";
import { drawQuestPanel } from "../shelf/quests.js";
import { av, closeMenu, I as SI, stateCls } from "../shelf/shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const sv = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = {
  menu: sv('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  home: sv('<path d="m3 11 9-8 9 8M5 10v10h5v-6h4v6h5V10"/>'),
  library: sv('<path d="M3 4h5v16H3zM10 4h5v16h-5zM17.5 5 21 19"/>'),
  store: sv('<path d="M4 9h16l-1 11H5zM8 9V7a4 4 0 0 1 8 0v2"/>'),
  heart: sv('<path d="M12 21C2 14 3 5 8 5c2 0 4 2 4 3 0-1 2-3 4-3 5 0 6 9-4 16z"/>'),
  friends: sv('<circle cx="9" cy="8" r="4"/><path d="M2 20c0-5 14-5 14 0M16 4a4 4 0 0 1 0 8M18 14c3 1 4 3 4 6"/>'),
  me: sv('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-7 16-7 16 0"/>'),
  list: sv('<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>'),
  cal: SI.cal, down: SI.download, find: SI.search, bell: SI.bell,
  retro: sv('<rect x="2" y="7" width="20" height="11" rx="4"/><path d="M7 10v5M5 12h5M16 12h1M18 14h1"/>'),
  set: sv('<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>'),
  out: sv('<path d="M10 4H4v16h6M9 12h12M17 8l4 4-4 4"/>'),
  clock: sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>'),
};

/* ---------- the frame ---------- */
export function mount(root) {
  wireMenus();
  root.innerHTML = `<div class="sh noside cx">
    <div class="cx-bg" aria-hidden="true"></div>
    <header class="cx-top">
      <div class="sh-tedge" data-edge="top"></div><div class="sh-tedge l" data-edge="topleft"></div><div class="sh-tedge r" data-edge="topright"></div>
      <h1 id="cxTitle"></h1>
      <div class="cx-top-r">
        <button class="cx-ti" id="cxDl" title="Downloads" hidden>${I.down}<span></span></button>
        <button class="cx-ti" id="cxFind" title="Search">${I.find}</button>
        <button class="cx-ti" id="cxBell" title="Quick panel">${I.bell}<b hidden></b></button>
        <time id="cxClock"></time>
      </div>
      <div class="cx-win">${P.winButtons()}</div>
    </header>
    <main class="sh-main" id="shMain"></main>
    <footer class="cx-foot pad-skip"><button id="cxMenu">${I.menu}Menu</button><span></span><button id="cxQuick">${I.bell}Quick panel</button></footer></div>`;
  P.wireWin($(".cx-win"));
  $$(".cx .sh-tedge").forEach(el => el.onmousedown = e => { if (e.button === 0) { e.preventDefault(); P.win(el.dataset.edge); } });
  $("#cxMenu").onclick = sideMenu; $("#cxQuick").onclick = () => quickPanel();
  $("#cxFind").onclick = () => P.openSearch(); $("#cxBell").onclick = () => quickPanel("news");
  $("#cxDl").onclick = () => P.go("downloads");
  const clock = () => { $("#cxClock").textContent = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); };
  clock(); setInterval(clock, 5000);
  P.on("status", onStatus); P.on("update", () => badge());
  P.on("session", s => {
    const was = JSON.stringify(session); session = s;
    if (quickTab !== "session") return;
    if (JSON.stringify(s) !== was) return quickBody();
    const c = document.querySelector(".cx-quick [data-clock]"); if (c) c.textContent = playedFor(s);
  });
  P.on("changed", () => P.rerender());
  P.on("nav", closePanels);
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || document.querySelector(".pc-overlay, .pc-vid, .sh-menu") || !panel()) return;
    e.preventDefault(); closePanels();
  });
}
let status = {}, session = null;
function onStatus(st) {
  status = st;
  takeDownloads(st.downloads || []);
  const d = (st.downloads || []).find(x => x.state === "downloading"), b = $("#cxDl");
  b.hidden = !d;
  if (d) { $("span", b).textContent = d.pct != null ? `${Math.floor(d.pct)}%` : ""; b.title = `Downloading ${d.name}`; }
  badge();
}
function badge() {
  const n = (status.alerts || 0) + (P.update ? 1 : 0), b = $("#cxBell b");
  b.hidden = !n; b.textContent = n > 9 ? "9+" : n;
}
/* The page's name in the top bar. over: the bar lies on the page's own art. */
export function setPage(title, over) {
  $("#cxTitle").textContent = title;
  $(".cx").classList.toggle("over", over);
  $(".cx").classList.remove("down");
}

/* ---------- the art behind the page ---------- */
let artNow = 0;
export function setArt(g) {
  const bg = $(".cx-bg"), id = g?.appid || 0;
  if (id === artNow) return;
  artNow = id;
  const old = [...bg.children];
  if (g) {
    const el = document.createElement("div");
    el.className = "cx-art"; el.innerHTML = P.img(g, "hero", { fallback: "header", alt: "" });
    bg.append(el);
  }
  if (!g) old.forEach(x => x.classList.add("out"));
  setTimeout(() => old.forEach(x => x.remove()), P.lowRes ? 0 : g ? 450 : 300);
}

/* A tab's content comes in from the side it's on. */
export function slide(el, by) {
  if (!by || P.lowRes || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ opacity: 0, transform: `translateX(${by > 0 ? 48 : -48}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.17, .45, .14, .83)" });
}

/* ---------- what's selected with a controller ---------- */
/* Like Steam: a row gets a grey fill, a button turns white, and a tile gets a ring. */
P.on("padsel", el => {
  const f = el.matches("input[type=checkbox], input[type=radio]") && el.closest("label") || el, r = f.getBoundingClientRect();
  $$(".cx-white, .cx-fill").forEach(x => x.classList.remove("cx-white", "cx-fill"));
  if (f.matches(".sh-tog, input[type=range], .sh-play, .cx-tile, .cx-cov, .sh-cov, .cx-cap, .cx-cat, .cx-ban, .cx-wide, .sh-tile")) return;
  const text = f.matches("input, textarea, select"), menu = f.closest(".sh-menu, .cx-side, .cx-quick nav");
  if (menu || text || (r.height <= 56 && r.width <= 330 && !f.querySelector("img"))) f.classList.add("cx-white");
  else if (r.height <= 130 && r.width >= 240) f.classList.add("cx-fill");
});

/* ---------- panels at the sides ---------- */
const panel = () => document.querySelector(".cx-side, .cx-quick");
export function closePanels() {
  if (!panel()) return;
  $$(".cx-side, .cx-quick, .cx-dim").forEach(x => x.remove()); quickTab = "";
  P.sound("close");
}
function openPanel(cls, html, label) {
  closeMenu(); P.closeOverlay(); $$(".cx-side, .cx-quick, .cx-dim").forEach(x => x.remove());
  P.sound("open");
  const dim = document.createElement("div"); dim.className = "cx-dim"; dim.onclick = closePanels;
  const el = document.createElement("div"); el.className = cls; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", label); el.innerHTML = html;
  document.body.append(dim, el);
  return el;
}

const inCouchByFull = () => S.full && S.settings.full_look === "couch" && S.settings.look !== "couch";
export function sideMenu() {
  if (document.querySelector(".cx-side")) return closePanels();
  const at = P.route.name, dl = (status.downloads || []).length;
  const on = { game: "library", app: "store", friend: "friends", player: "friends", coop: "friends", popped: "me" }[at] || at;
  const rows = [["home", "Home", I.home], ["library", "Library", I.library, S.lib ? P.nf.format(S.lib.games.length) : ""], ["store", "Store", I.store], ["wishlist", "Wishlist", I.heart],
    ["friends", "Friends", I.friends, "", "cxOnline"], ["me", "Profile", I.me], ["backlog", "Backlog", I.list], ["calendar", "Calendar", I.cal],
    ...(P.retroOn() ? [["retro", "Retro", I.retro]] : []), ["downloads", "Downloads", I.down, dl || ""], ["settings", "Settings", I.set]];
  const el = openPanel("cx-side", `<nav><button data-find>${I.find}Search</button><hr>${rows.map(([id, label, icon, n, nid]) =>
    `<button data-go="${id}" class="${id === on ? "on" : ""}">${icon}${label}<em ${nid ? `id="${nid}"` : ""}>${n || ""}</em></button>`).join("")}<hr>
    ${P.IS_APP && !inCouchByFull() ? `<button data-full>${I.out}${S.full ? "Leave full screen" : "Full screen"}</button>` : ""}<button data-out>${I.out}${inCouchByFull() ? "Leave Couch" : "Change look"}</button></nav>`, "Menu");
  $$("[data-go]", el).forEach(b => b.onclick = () => { const id = b.dataset.go; closePanels(); if (id !== P.route.name || P.route.arg) P.go(id); });
  $("[data-find]", el).onclick = () => { closePanels(); P.openSearch(); };
  $("[data-full]", el)?.addEventListener("click", () => { closePanels(); P.fullScreen(); });
  $("[data-out]", el).onclick = () => { closePanels(); inCouchByFull() ? P.fullScreen(false) : P.showPicker(); };
  if (S.has_data && S.settings.friends?.enabled !== false) P.data.friendsList().then(L => {
    const n = (L.friends || []).filter(f => f.state !== "offline").length, em = $("#cxOnline", el);
    if (em && n) em.textContent = `${n} online`;
  }).catch(() => {});
}

/* ---------- the quick panel ---------- */
const TABS = [["news", "Notifications", I.bell], ["friends", "Friends", I.friends], ["session", "Session", I.clock], ["set", "Quick settings", I.set]];
let quickTab = "", lastTab = "news", turn = 0;
export function quickPanel(tab = "") {
  if (document.querySelector(".cx-quick")) return closePanels();
  quickTab = tab || lastTab;
  const el = openPanel("cx-quick", `<nav>${TABS.map(([id, label, icon]) => `<button data-q="${id}" title="${label}" aria-label="${label}">${icon}</button>`).join("")}</nav><div class="cx-qb"></div>`, "Quick panel");
  $$("[data-q]", el).forEach(b => b.onclick = () => { quickTab = lastTab = b.dataset.q; quickBody(); });
  lastTab = quickTab;
  quickBody();
}
async function quickBody() {
  const root = document.querySelector(".cx-quick"); if (!root) return;
  $$("[data-q]", root).forEach(b => b.classList.toggle("on", b.dataset.q === quickTab));
  const mine = ++turn, draw = { news: qNews, friends: qFriends, session: qSession, set: qSettings }[quickTab];
  const box = $(".cx-qb", root), el = document.createElement("div");   // Drawn first, then shown in one go.
  await draw(el);
  if (mine !== turn || !root.isConnected) return;
  const top = box.dataset.tab === quickTab ? box.scrollTop : 0;
  box.dataset.tab = quickTab; box.replaceChildren(el); box.scrollTop = top;
}
const head = t => `<h2>${t}</h2>`;
async function qNews(el) {
  const list = await P.api.alerts().then(r => r.history, () => []) || [];
  el.innerHTML = `${head("Notifications")}
    ${P.update ? `<button class="cx-card new" data-upd><b>Popped ${esc(P.update)} is available</b><span>See what's new and update.</span></button>` : ""}
    ${list.slice(0, 25).map(a => `<a class="cx-card ${a.new ? "new" : ""}" href="${esc(a.route || "#/settings/alerts")}"><b>${esc(a.title)}</b><span>${esc(a.text)}</span><em>${P.ago(a.t)}</em></a>`).join("")
      || (P.update ? "" : `<p class="cx-dimt">Nothing yet. Sales, deadlines and other alerts show here.</p>`)}`;
  $$("a", el).forEach(a => a.onclick = () => setTimeout(closePanels, 0));
  $("[data-upd]", el)?.addEventListener("click", () => { closePanels(); P.openUpdate(); });
  if (list.some(a => a.new) && !P.IS_WEB) { P.api.alerts_seen().catch(() => {}); status.alerts = 0; badge(); }
}
async function qFriends(el) {
  const L = S.has_data && S.settings.friends?.enabled !== false ? await P.data.friendsList().catch(() => null) : null;
  const all = (L?.friends || []).filter(f => f.state !== "offline"), play = all.filter(f => f.state === "ingame"), on = all.filter(f => f.state !== "ingame");
  const row = f => `<a class="cx-fr ${stateCls(f)}" href="#/friend/${f.steamid}">${av(f)}<div><b>${esc(f.name)}</b><span class="sh-pres ${stateCls(f)}">${esc(P.presence(f))}</span></div></a>`;
  el.innerHTML = head("Friends") + (all.length ? [["Playing now", play], ["Online", on]].filter(x => x[1].length).map(([t, l]) => `<h3>${t} · ${l.length}</h3>${l.map(row).join("")}`).join("")
    : `<p class="cx-dimt">${L ? "None of your friends are online." : "Friends are off or not loaded yet."}</p>`) + `<button class="cx-qrow" data-all>All friends</button>`;
  $("[data-all]", el).onclick = () => { closePanels(); P.go("friends"); };
}
const playedFor = s => `${s.active ? "Playing for" : "You played"} ${P.clock((s.ended || Date.now() / 1000) - s.start)}`;
async function qSession(el) {
  const s = session;
  el.innerHTML = `${head("Session")}${s ? `<div class="cx-card flat"><b>${esc(s.name)}</b><span><span data-clock>${playedFor(s)}</span> · ${P.plural((s.events || []).length, "unlock")}</span>
      ${(s.goal || []).map(x => `<div class="cx-goal ${x.done ? "done" : ""}">${x.done ? SI.check : SI.flag}${esc(x.name)}</div>`).join("")}
      ${(s.events || []).slice(0, 8).map(e => `<div class="cx-goal done">${SI.trophy}${esc(e.name)}</div>`).join("")}</div>
      <button class="cx-qrow" data-end>${s.active ? "End session" : "Close"}</button>` : `<p class="cx-dimt">You're not playing right now. Start a game and your time and unlocks show here.</p>`}
    <div class="cx-qs"></div>`;
  $("[data-end]", el)?.addEventListener("click", async () => { await (s.active ? P.actions.endSession() : P.actions.clearSession()); quickBody(); });
  const q = $(".cx-qs", el);
  if (S.has_data) {
    document.body.append(el); el.hidden = true;   // The challenges only draw into the page.
    try { await drawQuestPanel(q); } catch (e) { q.innerHTML = ""; }   // The rest of the panel still works.
    el.remove(); el.hidden = false;
    if (q.hidden || !q.childElementCount) { q.hidden = false; q.innerHTML = `<h3>Challenges</h3><p class="cx-dimt">You didn't take any challenges.</p><a class="cx-qrow" href="#/popped/challenges">See today's challenges</a>`; }
  }
}
async function qSettings(el) {
  const s = S.settings, vol = s.notify?.volume ?? 1, size = (S.full ? s.full_text : s.text_size) || 100;
  const sw = (id, label, on, sub = "") => `<button class="cx-qrow" data-sw="${id}" role="switch" aria-checked="${!!on}"><span>${label}${sub ? `<small>${sub}</small>` : ""}</span><i class="cx-sw ${on ? "on" : ""}"></i></button>`;
  el.innerHTML = `${head("Quick settings")}
    <label class="cx-qrow"><span>Popup volume</span><input type="range" min="0" max="1" step="0.05" value="${vol}" data-vol></label>
    ${sw("quiet", "Quiet mode", s.quiet, "Only achievement popups")}
    ${sw("nav_sounds", "Menu sounds", s.nav_sounds)}
    ${sw("low", "Low-resource mode", s.low_res === "always", s.low_res === "off" ? "Off, also while you play" : s.low_res === "always" ? "Always on" : "On by itself while a game runs")}
    <div class="cx-qrow size"><span>Text size</span><button data-size="-1" aria-label="Smaller text">−</button><b>${size}%</b><button data-size="1" aria-label="Bigger text">+</button></div>
    ${P.IS_APP ? `<button class="cx-qrow" data-full>${S.full ? "Leave full screen" : "Full screen"}</button>` : ""}
    <button class="cx-qrow" data-all>All settings</button>`;
  $("[data-vol]", el).onchange = e => P.setSetting("notify.volume", +e.target.value);
  $$("[data-sw]", el).forEach(b => b.onclick = () => {
    const k = b.dataset.sw;
    if (k === "low") P.setSetting("low_res", s.low_res === "always" ? "game" : "always"); else P.setSetting(k, !s[k]);
    quickBody();
  });
  $$("[data-size]", el).forEach(b => b.onclick = () => { P.stepTextSize(+b.dataset.size); setTimeout(quickBody, 250); });
  $("[data-full]", el)?.addEventListener("click", () => { closePanels(); P.fullScreen(); });
  $("[data-all]", el).onclick = () => { closePanels(); P.go("settings"); };
}
