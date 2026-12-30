/* Popped's core, shared by every look.
 *
 * A look is a full layout with its own navigation, pages and styling. Looks are in
 * ui/looks/<id>/look.js + look.css and register with Popped.registerLook({...}).
 * Everything that isn't the layout is here.
 */
"use strict";
(function () {
const P = window.Popped = {};

/* =================================================================== *
 *  Bridge to Python
 * =================================================================== */
// Browser mode serves the UI under /ui/. The app window uses pywebview.
// The web demo has no Python: web/demo-api.js uses the recording.
P.IS_WEB = !!window.POPPED_WEB;
P.IS_APP = !P.IS_WEB && !(location.protocol.startsWith("http") && location.pathname.startsWith("/ui/"));
P.GET_URL = "https://github.com/Dorithors/Popped/releases/latest";
/* Web demo: shown instead of pages that need live Steam data. */
P.webNote = what => `<div class="pc-webnote"><b>${what} ${/s$/.test(what) ? "are" : "is"} only available in the Windows app.</b>
  <span>This is a demo with some preset games, so you can't change anything here. The Windows app uses the live Steam store, news and guides.</span>
  <a class="pc-webnote-get" href="${P.GET_URL}" target="_blank" rel="noopener">Get Popped for Windows</a></div>`;
// pywebview creates window.pywebview.api before the Python methods are attached.
const bridgeUp = () => typeof window.pywebview?.api?.bootstrap === "function";
const ready = new Promise(res => {
  if (!P.IS_APP || bridgeUp()) return res();
  window.addEventListener("pywebviewready", () => res(), { once: true });
  const t = setInterval(() => { if (bridgeUp()) { clearInterval(t); res(); } }, 50);
});
P.api = new Proxy({}, {
  get: (_, name) => async (...args) => {
    await ready;
    if (P.IS_WEB) return window.POPPED_WEB.call(name, args);
    if (P.IS_APP) return window.pywebview.api[name](...args);
    // Other websites can't send this header, so they can't call Popped.
    const r = await fetch("/api/" + name, { method: "POST", body: JSON.stringify(args), headers: { "Content-Type": "application/json", "X-Popped": "1" } });
    const body = await r.json();
    if (!r.ok) throw new Error(`api.${name}: ${body?.error || r.status}`);   // Same as the app window.
    return body;
  }
});
const api = P.api;

/* =================================================================== *
 *  Helpers
 * =================================================================== */
P.$ = (s, el = document) => el.querySelector(s);
P.$$ = (s, el = document) => [...el.querySelectorAll(s)];
P.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
P.nf = new Intl.NumberFormat();
P.fmtH = h => h == null ? "–" : h === 0 ? "0h" : h < 1 ? Math.max(1, Math.round(h * 60)) + "m" : (h < 10 ? h.toFixed(1) : Math.round(h)) + "h";
P.hrs = h => h == null ? "–" : `${h < 10 ? (+h).toFixed(1) : P.nf.format(Math.round(h))} hrs`;
P.ago = t => {
  if (!t) return "never"; const s = Date.now() / 1000 - t;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + "m ago"; if (s < 86400) return Math.round(s / 3600) + "h ago";
  if (s < 86400 * 30) return Math.round(s / 86400) + "d ago";
  return P.fmtDate(t);
};
/* Calendar days and the 100% forecast. */
P.dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
P.keyDate = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
P.daysUntil = k => Math.round((P.keyDate(k) - P.keyDate(P.dayKey(new Date()))) / 86400000);
P.fcWhen = t => {
  if (!t) return "";
  if (t - Date.now() / 1000 > 10 * 365 * 86400) return "in more than 10 years";
  const d = new Date(t * 1000), same = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, same ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};
P.fcRate = f => f.how === "unlocks" ? `${f.unlocks_w} unlock${f.unlocks_w === 1 ? "" : "s"} a week` : `${f.rate_h < 1 ? Math.round(f.rate_h * 60) + " min" : (+f.rate_h).toFixed(1) + " h"} a week`;
P.fcText = f => {
  if (!f) return "";
  if (f.date) return `around ${P.fcWhen(f.date)}, at ${P.fcRate(f)} (from ${f.how === "unlocks" ? "your unlocks in the last 4 weeks" : f.basis})`;
  if (f.est_left_h == null) return "not enough data yet: no 100% time and no recent unlocks";
  return `not played lately${f.focus_date ? `; if it were your only game, around ${P.fcWhen(f.focus_date)}` : ""}`;
};
/* Hours a week needed to finish by the date. */
P.needPerWeek = (hours, k) => { const d = Math.max(1, P.daysUntil(k)); return hours / (d / 7); };
P.fmtDate = t => t ? new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
P.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
P.clock = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return `${h ? h + ":" : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`; };
P.plural = (n, w, ws = w + "s") => `${P.nf.format(n)} ${n === 1 ? w : ws}`;

/* A friend's status. */
P.presence = f => !f ? "" : f.state === "ingame" ? `In-game${f.game?.name ? ": " + f.game.name : ""}` : f.state === "offline"
  ? (f.lastlogoff ? `Last online ${P.ago(f.lastlogoff)}` : "Offline") : f.state === "busy" ? "Busy" : f.state === "away" ? "Away" : "Online";

/* Labels. */
P.DIFF = { easy: "Easy", moderate: "Moderate", hard: "Hard", brutal: "Brutal", unknown: "Unknown", done: "Perfect", maxed: "Maxed out" };
/* Difficulty: nearly all achievements left (the rarest 5% aside), counted among players who started the game. */
P.diffHint = d => {
  const t = P.state.settings.diff || { easy: 10, moderate: 3, hard: 1 }, of = "of the players who started";
  return { easy: `Nearly everything left is unlocked by ${t.easy}%+ ${of}`, moderate: `Nearly everything left is unlocked by ${t.moderate}–${t.easy}% ${of}`,
    hard: `Nearly everything left is unlocked by ${t.hard}–${t.moderate}% ${of}`, brutal: `Some of what's left is unlocked by under ${t.hard}% ${of}`,
    unknown: "No unlock data from Steam", done: "All achievements unlocked", maxed: "Everything that can still be unlocked is unlocked. The rest can't be any more." }[d] || "";
};
P.realName = g => g.steam_name || g.name;   // Steam's own name, for searches elsewhere and set names.
/* Does a game's name have this text in it? Finds it by Steam's name too. */
/* "gta" finds Grand Theft Auto: the first letters of the words. */
P.initials = name => String(name || "").toLowerCase().replace(/[®™:'’]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map(w => w[0]).join("");
P.byInitials = (name, q) => q.length > 1 && !/\s/.test(q) && P.initials(name).startsWith(q);
P.nameHas = (g, q) => g.name.toLowerCase().includes(q) || !!g.steam_name && g.steam_name.toLowerCase().includes(q) || P.byInitials(g.steam_name || g.name, q);
P.autoPlan = g => {
  const rank = a => (a.flags || []).includes("missable") ? 0 : (a.flags || []).includes("grind") ? 3 : (a.flags || []).includes("online") ? 2 : 1;
  return g.achievements.filter(a => !a.skip).sort((a, b) => rank(a) - rank(b) || (b.pct ?? -1) - (a.pct ?? -1)).map(a => a.api);
};   // a.skip: online, set, archived or unobtainable.
/* A set's name without the game's name. */
P.setName = (name, game) => {
  const clean = x => String(x || "").replace(/[®™]/g, "").trim();
  let n = clean(name), gn = clean(game);
  if (gn && n.toLowerCase().startsWith(gn.toLowerCase()) && n.length > gn.length + 2) n = n.slice(gn.length).replace(/^[\s:–-]+/, "");
  return n || "Base game";
};
P.SKIP_WHY = { online: "Online, skipped", set: "In a set you skipped", archived: "Removed by the developer", unobtainable: "Can't be unlocked any more" };
/* The game's plan order: the saved one plus any new achievements. */
P.planOrder = g => {
  const auto = P.autoPlan(g), saved = (g.plan || []).filter(a => auto.includes(a));
  return saved.length ? [...saved, ...auto.filter(a => !saved.includes(a))] : auto;
};

/* Rarity tiers for a global unlock %, most common first: yours, or Popped's own with the difficulty limits.
   The same in Python: backend.rarity_tier. */
P.ownRarity = () => (S.settings?.rarity || []).length > 1;
P.rarityTiers = () => {
  if (P.ownRarity()) return S.settings.rarity;
  const t = S.settings?.diff || { easy: 10, moderate: 3, hard: 1 };
  return [{ name: "Common", below: 0, color: "#74b72e" }, { name: "Uncommon", below: t.easy, color: "#d8b14a" },
    { name: "Rare", below: t.moderate, color: "#e08042" }, { name: "Ultra rare", below: t.hard, color: "#e2503f" }];
};
P.rarityTier = pct => pct == null ? null : P.rarityTiers().filter(t => !t.below || pct < t.below).pop();
P.rarity = pct => P.rarityTier(pct)?.name || "Unknown rarity";
P.FLAGS = { missable: "Missable", online: "Online", grind: "Grind", difficulty: "Skill", seasonal: "Seasonal" };
P.FLAG_HINT = { missable: "Has missable or challenge achievements left based on the description", online: "Has online or multiplayer achievements left. This is guessed on set parameters.",
  grind: "Has grindy achievements left. Guessed based on what is inside the description.", difficulty: "Has difficulty achievements left. Guessed based on the description",
  seasonal: "Might only unlock during an event. Guessed based on the description." };
P.CTRL = { full: "Full controller support", partial: "Partial controller support", none: "No controller support", unknown: "Controller support unknown" };
P.DECK = { verified: "Deck Verified", playable: "Deck Playable", unsupported: "Deck Unsupported", unknown: "Deck unknown" };

/* =================================================================== *
 *  Art
 * =================================================================== */
const CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/";
const AKA = "https://cdn.akamai.steamstatic.com/steam/apps/";
const uniq = a => a.filter(Boolean).filter((v, i, x) => x.indexOf(v) === i);
/* Steam first, then SteamGridDB (only with a key), then the look's fallback. */
P.art = {
  cover: g => uniq([g.assets?.cover, `${CDN}${g.appid}/library_600x900_2x.jpg`, `${CDN}${g.appid}/library_600x900.jpg`, `${AKA}${g.appid}/library_600x900.jpg`, g.assets?.sg_cover]),
  hero: g => uniq([g.assets?.hero, `${CDN}${g.appid}/library_hero.jpg`, `${AKA}${g.appid}/library_hero.jpg`, g.assets?.sg_hero]),
  logo: g => uniq([g.assets?.logo, `${CDN}${g.appid}/logo.png`, `${AKA}${g.appid}/logo.png`, g.assets?.sg_logo]),
  header: g => uniq([g.assets?.header, g.header, `${CDN}${g.appid}/header.jpg`, `${AKA}${g.appid}/header.jpg`]),
  icon: g => uniq([P.iconUrl(g.icon), P.iconUrl(g.assets?.icon), g.assets?.sg_icon]),
};
/* Local art cache: images come from data/art through localhost. A 404 means there's no art. */
P.artBase = "";
P.ownArt = {};   // Art you picked yourself: {appid: {kind: version}}.
P.artSrc = (g, kind) => {
  if (g.appid < 0) return P.artBase ? [`${P.artBase}/art/r${-g.appid}/${kind}`] : [];   // A retro game (retro.py).
  if (!P.artBase) return P.art[kind](g);
  const mine = P.ownArt[g.appid]?.[kind];
  if (mine) return [`${P.artBase}/art/${g.appid}/${kind}?own=${mine}`];
  // An exact URL from the item goes first, then the game's art.
  const own = kind === "header" ? (g.assets?.header || g.header) : kind === "icon" ? (g.icon || g.assets?.icon) : g.assets?.[kind];
  return uniq([own && P.cached(own), `${P.artBase}/art/${g.appid}/${kind}?v=${S.settings.art_v || 0}`]);
};
/* Any other Steam image (achievement icons, avatars) through the cache. */
/* Old icon addresses are moved to Steam's current host. The old ones don't have newer games. */
P.iconUrl = url => typeof url === "string"
  ? url.replace(/^https:\/\/[\w.-]+\/steamcommunity\/public\/images\/apps\//, "https://shared.fastly.steamstatic.com/community_assets/images/apps/") : url;
P.cached = url => (url = P.iconUrl(url), P.artBase && /^https:\/\/([^/]+\.)?(steamstatic\.com|steampowered\.com|steamgriddb\.com|steamusercontent\.com|steam(cdn|store|userimages|usercontent)-a\.akamaihd\.net|media\.retroachievements\.org)\//.test(url || ""))
  ? `${P.artBase}/img?u=${encodeURIComponent(url)}` : (url || "");
/* A game's icon as a background image address. `icon` when the item has no appid art of its own. */
P.gameIcon = g => P.ownArt[g.appid]?.icon && P.artBase ? P.artSrc(g, "icon")[0] : P.cached(g.icon);
/* <img> that tries a list of URLs. When all fail it uses the fallback:
 *   "built"  -> cover built from the header
 *   "header" -> the wide header image
 *   "text"   -> the game's name as text
 *   "hide"   -> remove the image */
P.img = (g, kind, { cls = "", fallback = "hide", alt = "" } = {}) => {
  const src = P.artSrc(g, kind);
  return `<img class="${cls}" alt="${P.esc(alt)}" loading="lazy" decoding="async" src="${P.esc(src[0])}"
    data-fb="${P.esc(JSON.stringify(src.slice(1)))}" data-final="${fallback}" data-appid="${g.appid}"
    data-name="${P.esc(g.name)}" data-hdr="${P.esc(JSON.stringify(P.artSrc(g, "header")))}" onerror="Popped._imgFail(this)">`;
};
P.builtCover = (g, hdr) => {
  const src = hdr || P.artSrc(g, "header");
  return `<div class="pc-built"><div class="pc-built-bg" style="background-image:url('${P.esc(src[0] || "")}')"></div>
    <img class="pc-built-hdr" alt="" src="${P.esc(src[0] || "")}" data-fb="${P.esc(JSON.stringify(src.slice(1)))}" data-final="hide" onerror="Popped._imgFail(this)">
    <div class="pc-built-name">${P.esc(g.name)}</div></div>`;
};
/* Something stands in for a picture that didn't load. Try a few more times, it may have been a hiccup. */
const ART_RETRY = [10, 60, 300];
function retryArt(el, urls, put, n = 0) {
  if (n >= ART_RETRY.length || P.IS_WEB) return;
  const next = k => {
    if (!el.parentNode) return;
    if (k >= urls.length) return retryArt(el, urls, put, n + 1);
    const i = new Image();
    i.onload = () => { i.onload = i.onerror = null; put(i); };
    i.onerror = () => next(k + 1);
    i.src = urls[k];
  };
  setTimeout(() => next(0), ART_RETRY[n] * 1000);
}
/* Some games have no locked icon: grey out the normal one. */
P.greyIcon = a => !a.achieved && a.icon && !a.icongray ? ";filter:grayscale(1) brightness(.75)" : "";
P._imgFail = img => {
  const tried = img._tried ||= [];
  if (!img._waits) tried.push(img.src);
  const fb = JSON.parse(img.dataset.fb || "[]");
  if (fb.length) { img.dataset.fb = JSON.stringify(fb.slice(1)); img.src = fb[0]; return; }
  const g = { appid: +img.dataset.appid, name: img.dataset.name || "" };
  const fin = img.dataset.final, hdr = JSON.parse(img.dataset.hdr || "[]");
  const standIn = html => {
    const t = document.createElement("template"); t.innerHTML = html;
    const el = t.content.firstElementChild;
    img.replaceWith(el);
    retryArt(el, tried, i => { i.className = img.className; i.alt = img.alt; el.replaceWith(i); });
  };
  if (fin === "built") standIn(P.builtCover(g, hdr));
  else if (fin === "header" && hdr.length) {
    img._waits = true;   // The blurred header stays until the real picture loads.
    retryArt(img, tried, i => { img.onerror = null; img.src = i.src; img.classList.remove("is-header"); img.style.display = ""; });
    img.dataset.final = "hide"; img.dataset.fb = JSON.stringify(hdr.slice(1)); img.src = hdr[0]; img.classList.add("is-header"); }
  else if (fin === "text") standIn(`<div class="pc-logo-text">${P.esc(g.name)}</div>`);
  else if (fin === "letter") standIn(`<span class="pc-letter ${img.className}">${P.esc((g.name || "?").trim()[0] || "?")}</span>`);
  else if (img._waits) img.style.display = "none";
  else img.remove();
};

/* =================================================================== *
 *  State and data
 * =================================================================== */
P.state = { settings: {}, player: null, refreshed_at: null, has_data: false, pace: { factor: 1 }, lib: null, home: null };
const S = P.state;
/* The app window has no Windows title bar. each look draws its own.
   Saved so the startup snapshot shows the right frame. */
try { document.documentElement.dataset.frame = P.IS_APP ? localStorage.getItem("popped.frame") || "custom" : "browser"; } catch (e) { /* ignore */ }
/* Theme: dark, light or system (Windows' app mode). Read before drawing, so the startup snapshot matches. */
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(pref) {
  const t = pref === "light" || (pref === "system" && !darkQuery.matches) ? "light" : "dark";
  document.documentElement.dataset.theme = P.skinMode || t;   // Some themes are only dark or only light.
  try { localStorage.setItem("popped.theme", pref || "dark"); } catch (e) { /* ignore */ }
}
try { applyTheme(localStorage.getItem("popped.theme") || "dark"); } catch (e) { applyTheme("dark"); }
const savedTheme = () => { try { return localStorage.getItem("popped.theme"); } catch (e) { return null; } };
darkQuery.addEventListener("change", () => applyTheme(S.settings?.theme || savedTheme() || "dark"));
// Other windows (the companion) follow a change made in the main window.
addEventListener("storage", e => { if (e.key === "popped.theme" && e.newValue) applyTheme(e.newValue); });
P.setTheme = pref => { applyTheme(pref); P.emit("theme", document.documentElement.dataset.theme); };
P.win = what => api.win(what);
/* The app icon as the browser tab's icon. */
P.appIconUrl = () => P.artBase && S.icon?.preview ? `${P.artBase}/appicon.png?v=${S.icon.v}` : "";
P.setFavicon = () => {
  const u = P.appIconUrl(); if (!u) return;
  let l = document.querySelector("link[rel=icon]");
  if (!l) { l = document.createElement("link"); l.rel = "icon"; document.head.appendChild(l); }
  l.href = u;
};
/* Window buttons any page can use. */
P.WIN_ICONS = {
  min: `<svg viewBox="0 0 10 10"><path d="M1 5.5h8" stroke="currentColor" stroke-width="1"/></svg>`,
  max: `<svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1"/></svg>`,
  restore: `<svg viewBox="0 0 10 10"><path d="M3.5 1.5h5v5M1.5 3.5h5v5h-5z" fill="none" stroke="currentColor" stroke-width="1"/></svg>`,
  close: `<svg viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.1"/></svg>`,
};
P.winButtons = () => `<button data-w="min" title="Minimize">${P.WIN_ICONS.min}</button><button data-w="max" title="Maximize">${P.WIN_ICONS.max}</button><button data-w="close" title="Close">${P.WIN_ICONS.close}</button>`;
P.winBar = () => `<div class="pc-winbar"><div class="pc-winbtns">${P.winButtons()}</div></div>`;
/* Wire up [data-w] buttons. The maximize button follows the window's state. */
P.wireWin = root => {
  const setMax = m => P.$$("[data-w=max]", root).forEach(b => { b.innerHTML = m ? P.WIN_ICONS.restore : P.WIN_ICONS.max; b.title = m ? "Restore" : "Maximize"; });
  P.$$("[data-w]", root).forEach(b => b.onclick = async () => {
    if (S.full && b.dataset.w === "max") return P.fullScreen(false);
    const m = await P.win(b.dataset.w); if (b.dataset.w === "max") setMax(!m);
  });
  if (S.full) setFull({ on: true });
  else if (P.IS_APP && S.frame !== "native") P.win("state").then(setMax).catch(() => {});
  return setMax;
};
/* Full screen (F11). S.full and html.win-full say whether it's on. */
const setFull = r => {
  const was = S.full;
  S.full = !!r?.on;
  if (r?.text) S.text_used = r.text;
  document.documentElement.classList.toggle("win-full", S.full);
  if (S.full) document.documentElement.classList.remove("win-max");
  P.$$("[data-w=max]").forEach(b => { if (S.full) { b.innerHTML = P.WIN_ICONS.restore; b.title = "Leave full screen" + (P.keyHint?.("fullscreen") || ""); } });
  if (was !== undefined && was !== S.full) P.emit("fullscreen", S.full);
};
P.fullScreen = async (on = "toggle") => {
  if (!P.IS_APP) return;
  setFull(await api.full_screen(on));
  if (S.full && P.keyText("fullscreen")) P.toast(`${P.keyText("fullscreen")} leaves full screen`);
};
/* Marks every maximize button and html.win-max when maximized. */
if (P.IS_APP) {
  let t = 0;
  const syncMax = async () => {
    if (!window.POPPED_NO_BOOT) setFull(await api.full_screen().catch(() => null));
    if (S.full || document.documentElement.dataset.frame !== "custom") return;
    const m = !!(await P.win("state").catch(() => false));
    document.documentElement.classList.toggle("win-max", m);
    P.$$("[data-w=max]").forEach(b => { b.innerHTML = m ? P.WIN_ICONS.restore : P.WIN_ICONS.max; b.title = m ? "Restore" : "Maximize"; });
  };
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(syncMax, 150); });
}
/* How you left the pages (sorts, filters, cover size): in the page's own storage for a fast start,
   and in Popped's data, because that storage is tied to an address and can be gone after a restart. */
const KEPT = /^(shelf\.|couch\.|cp\.|popped\.(export|lastPage|style|css|share)$)/;
let keepNew = {}, keepTimer = 0, viewRead = false;
P.kept = (key, dflt = "") => { try { return localStorage.getItem(key) ?? dflt; } catch (e) { return dflt; } };
P.keep = (key, value) => {   // null removes it.
  const v = value == null ? null : String(value);
  if (P.kept(key, null) === v) return;
  try { v == null ? localStorage.removeItem(key) : localStorage.setItem(key, v); } catch (e) { /* ignore */ }
  if (P.IS_WEB) return;
  keepNew[key] = v; clearTimeout(keepTimer); keepTimer = setTimeout(sendKept, 400);
};
function sendKept() { const send = keepNew; keepNew = {}; api.save_view(send).catch(() => {}); }
addEventListener("pagehide", () => { if (Object.keys(keepNew).length) sendKept(); });
/* Once per start. True when the page's own copy was missing something. */
function readView(view) {
  if (viewRead || P.IS_WEB || !view) return false;
  viewRead = true;
  let changed = false;
  try {
    for (const [k, v] of Object.entries(view)) if (KEPT.test(k) && localStorage.getItem(k) !== v) { localStorage.setItem(k, v); changed = true; }
    for (const k of Object.keys(localStorage)) if (KEPT.test(k) && view[k] == null) keepNew[k] = localStorage.getItem(k);   // From before 0.3.3.
    if (Object.keys(keepNew).length) sendKept();
  } catch (e) { /* ignore */ }
  return changed;
}
async function loadBootstrap() {
  const b = await api.bootstrap();
  if (readView(b.view)) S.viewChanged = true;
  S.frame = P.IS_APP ? b.frame || "native" : "browser";
  S.icon = b.icon || null;
  S.version = b.version || ""; S.installed = !!b.installed;
  document.documentElement.dataset.frame = S.frame;
  try { if (P.IS_APP) localStorage.setItem("popped.frame", S.frame); } catch (e) { /* ignore */ }
  Object.assign(S, { settings: b.settings, player: b.player, refreshed_at: b.refreshed_at, has_data: b.has_data, pace: b.pace });
  S.text_used = b.text_used ?? S.settings.text_size ?? 100;
  if (P.IS_APP) setFull(b.full);
  applyTheme(S.settings.theme || "dark");
  if (!P.IS_APP) browserZoom(S.settings.text_size || 100);
  P.artBase = b.art_base || ""; P.ownArt = b.own_art || {}; P.background = b.background || 0;
  P.setFavicon();
  try { localStorage.setItem("popped.startPage", S.settings.start_page || "home"); } catch (e) { /* ignore */ }
  return b;
}
/* Short-lived memo for page data, so hovering a link or going back is instant.
   Cleared by P.invalidate. */
const memo = new Map();
const remember = (key, ttl, fn) => {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fn().catch(e => { memo.delete(key); throw e; });
  memo.set(key, { t: Date.now(), p });
  return p;
};
const MIN = 60000;
P.data = {
  lib: async (force) => {
    if (!force && S.lib) return S.lib;
    S.lib = await api.library();
    // Steam collections for filters and shelves.
    P.collSets = Object.fromEntries((S.lib.collections || []).filter(c => !c.dynamic).map(c => [c.id, new Set(c.appids)]));
    P.tagDefs = S.lib.tags || [];
    return S.lib;
  },
  retro: force => { if (force) memo.delete("retro"); return remember("retro", 5 * MIN, async () => { const r = await api.retro(); P.retroGames = r.games; return r; }); },
  retroGame: (id, force) => { if (force) memo.delete(`retro:${id}`); return remember(`retro:${id}`, 2 * MIN, () => api.retro_game(id, !!force)); },
  screenshots: appid => remember(`shots:${appid || ""}`, MIN, () => api.screenshots(appid || null)),
  sessions: appid => remember(`sess:${appid || ""}`, MIN / 2, () => api.play_sessions(appid || null)),
  home: async (force) => (!force && S.home) || (S.home = await api.home()),
  game: appid => remember(`game:${appid}`, 2 * MIN, () => api.game(appid)),
  gameExtras: (appid, force) => {
    if (force) memo.delete(`gx:${appid}`);
    return remember(`gx:${appid}`, 10 * MIN, () => api.game_extras(appid, !!force));
  },
  stats: () => api.stats(),
  friends: () => api.friends(),
  friendsFor: appid => remember(`fr:${appid}`, 5 * MIN, () => api.friends_for_game(appid)),
  friendsList: force => { if (force) memo.delete("flist"); return remember("flist", MIN, () => api.friends_list(!!force)); },
  friendProfile: (sid, force) => { if (force) memo.delete(`fp:${sid}`); return remember(`fp:${sid}`, 3 * MIN, () => api.friend_profile(sid)); },
  friendsActivity: () => remember("fact", MIN, () => api.friends_activity()),
  playerProfile: (q, force) => { if (force) memo.delete(`pp:${q}`); return remember(`pp:${q}`, 10 * MIN, () => api.player_profile(q)); },
  community: (sid, force) => { if (force) memo.delete(`cp:${sid}`); return remember(`cp:${sid}`, 10 * MIN, () => api.community_profile(sid, !!force)); },
  recentActivity: sid => remember(`ra:${sid || "me"}`, 5 * MIN, () => api.recent_activity(sid || null)),
  accounts: () => api.accounts(),
  meOverview: () => remember("me", 5 * MIN, () => api.me_overview()),
  meBadges: force => { if (force) memo.delete("mebd"); return remember("mebd", 10 * MIN, () => api.me_badges(!!force)); },
  meHistory: (q, appid, month, offset) => api.me_history(q || "", appid || null, month || "", offset || 0),
  meYear: year => remember(`my:${year || ""}`, 5 * MIN, () => api.me_year(year || null)),
  achSearch: (appid, name) => remember(`as:${appid}:${name}`, 10 * MIN, () => api.ach_search(appid, name, false)),
  challenges: force => { if (force) memo.delete("chal"); return remember("chal", 5 * MIN, () => api.challenges(!!force)); },
  calendar: force => { if (force) memo.delete("cal"); return remember("cal", MIN, () => api.calendar()); },
  steamSales: force => { if (force) memo.delete("sales"); return remember("sales", 30 * MIN, () => api.steam_sales()); },
  calendarEvents: () => remember("calev", 30 * MIN, () => api.calendar_events()),
  videos: (appid, ach) => remember(`yt:${appid}:${ach || ""}`, 30 * MIN, () => api.videos(appid, ach || "", false)),
  wishlist: () => api.wishlist(),
  releases: force => api.releases(!!force),
  homeFeed: force => api.home_feed(!!force),
  newsGroups: () => api.news_groups(),
  storeFront: force => api.store_front(!!force),
  storeHunt: force => remember("shunt", 30 * MIN, () => api.store_hunt(!!force)),
  shUser: sid => remember(`shu:${sid || "me"}`, 30 * MIN, () => api.steamhunters_user(sid || null)),
  storeSearch: q => api.store_search(q),
  storeApp: (appid, force) => {
    if (force) memo.delete(`app:${appid}`);
    return remember(`app:${appid}`, 10 * MIN, () => api.store_app(appid, !!force));
  },
  storeReviews: appid => remember(`rev:${appid}`, 10 * MIN, () => api.store_reviews(appid)),
  storeExtras: appid => remember(`ax:${appid}`, 10 * MIN, () => api.store_app_extras(appid, false)),
  storeFriends: appid => remember(`af:${appid}`, 5 * MIN, () => api.store_app_friends(appid)),
  read: (url, page = 1, force) => {
    const k = `read:${page}:${url}`;
    if (force) memo.delete(k);
    return remember(k, 10 * MIN, () => api.read_community(url, page, !!force));
  },
};

/* Preload on hover: resting on a game or store link starts loading its page. */
P.preload = hash => {
  const r = /^#\/read\/(\d+)\/(.+)$/.exec(hash || "");
  if (r) { P.data.read(P.decode(r[2]), +r[1]).catch(() => {}); return; }
  const f = /^#\/friend\/(\d+)/.exec(hash || "");
  if (f) { P.data.friendProfile(f[1]).catch(() => {}); return; }
  const m = /^#\/(game|app)\/(\d+)/.exec(hash || "");
  if (!m) return;
  const id = +m[2];
  if (m[1] === "game") {
    P.data.game(id).then(g => { if (g) { new Image().src = P.artSrc(g, "hero")[0]; P.data.gameExtras(id); } }).catch(() => {});
  } else {
    P.data.storeApp(id).then(a => { if (a?.header) new Image().src = P.cached(a.header); P.data.storeExtras(id).catch(() => {}); }).catch(() => {});
  }
};
let hoverT = null, hoverHref = "";
document.addEventListener("mouseover", e => {
  const a = e.target.closest?.('a[href^="#/game/"], a[href^="#/app/"], a[href^="#/read/"], a[href^="#/friend/"]');
  const href = a?.getAttribute("href") || "";
  if (href === hoverHref) return;
  hoverHref = href; clearTimeout(hoverT);
  if (href) hoverT = setTimeout(() => P.preload(href), 90);
});

/* Game status groups. */
P.finished = g => !!(g.done || g.maxed);
/* Just a few achievements to go, fewest left first. */
P.almostThere = games => games.filter(g => !P.finished(g) && !g.unobtainable_left && g.left <= 5 && g.pct >= 80)
  .sort((a, b) => a.left - b.left || (b.rarest_pct ?? 0) - (a.rarest_pct ?? 0));
/* RetroAchievements: its games have a negative number and their own page. */
P.retroGames = [];
P.retroOn = () => !!(S.settings?.ra_set && S.settings.retro?.user);
P.gameHref = appid => appid < 0 ? `#/retro/${-appid}` : `#/game/${appid}`;
/* Your backlog: "tracking" is Playing (the old name stays, so saved choices keep working). */
P.STATUS = { tracking: "Playing", next: "Next", hold: "On hold", dropped: "Dropped" };
P.status = g => g.done ? "perfect" : g.status || (g.tracked ? "tracking" : g.unlocked ? "progress" : "new");
P.GROUPS = [["tracking", "Playing"], ["next", "Next"], ["hold", "On hold"], ["progress", "In progress"], ["new", "Not started"], ["dropped", "Dropped"], ["perfect", "Perfect"]];

/* =================================================================== *
 *  Library filtering and sorting
 * =================================================================== */
P.hltbUrl = name => `https://howlongtobeat.com/?q=${encodeURIComponent(name || "")}`;
P.SORTS = {
  left: ["Hours left to 100%", (a, b) => (P.finished(a) - P.finished(b)) || ((a.est_left_h ?? 1e9) - (b.est_left_h ?? 1e9)) || (a.left - b.left)],
  easiest: ["Easiest remaining", (a, b) => (P.finished(a) - P.finished(b)) || ((b.diff_pct ?? -1) - (a.diff_pct ?? -1))],
  pct: ["% complete", (a, b) => b.pct - a.pct || a.left - b.left],
  remaining: ["Achievements left", (a, b) => (P.finished(a) - P.finished(b)) || a.left - b.left],
  c100: ["Time to 100%", (a, b) => (P.finished(a) - P.finished(b)) || (a.c100_h ?? 1e9) - (b.c100_h ?? 1e9)],
  played: ["Hours played", (a, b) => b.playtime_h - a.playtime_h],
  recent: ["Last played", (a, b) => (b.last_played || 0) - (a.last_played || 0)],
  name: ["Alphabetical", (a, b) => a.name.localeCompare(b.name)],
  size: ["Size on disk", (a, b) => (b.size || 0) - (a.size || 0)],
  score: ["Your score", (a, b) => (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name)],
};
/* Your own tags. A colour is a name; looks give each one a shade. */
P.TAG_COLORS = ["grey", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];
P.tagDefs = [];
P.tagById = id => P.tagDefs.find(t => t.id === id);
P.gameTags = g => (g.tags || []).map(P.tagById).filter(Boolean);
P.TIME_BUCKETS = [["t2", "Under 2 hours", h => h != null && h < 2], ["t5", "2–5 hours", h => h != null && h >= 2 && h < 5],
  ["t10", "5–10 hours", h => h != null && h >= 5 && h < 10], ["t25", "10–25 hours", h => h != null && h >= 10 && h < 25],
  ["t25p", "25+ hours", h => h != null && h >= 25], ["tnone", "No estimate", h => h == null]];
P.PLAY_BUCKETS = [["unplayed", "Never played", g => g.playtime_h === 0], ["lt2", "Under 2 hours", g => g.playtime_h > 0 && g.playtime_h < 2],
  ["2to10", "2–10 hours", g => g.playtime_h >= 2 && g.playtime_h < 10], ["10to50", "10–50 hours", g => g.playtime_h >= 10 && g.playtime_h < 50],
  ["50p", "50+ hours", g => g.playtime_h >= 50]];
P.freshFilters = () => ({ q: "", status: new Set(), diff: new Set(), time: new Set(), genres: new Set(), play: new Set(), ctrl: new Set(),
  deck: new Set(), inst: new Set(), coll: new Set(), can: new Set(), cards: new Set(), tags: new Set(), score: new Set(), noOnline: false, sort: S.settings.default_sort || "left" });
P.SCORE_BUCKETS = [["9", "9–10", s => s >= 9], ["7", "7–8", s => s >= 7 && s < 9], ["5", "5–6", s => s >= 5 && s < 7], ["1", "1–4", s => s >= 1 && s < 5], ["none", "No score", s => !s]];
P.filterGames = (games, F) => {
  const q = (F.q || "").trim().toLowerCase();
  const tb = Object.fromEntries(P.TIME_BUCKETS.map(([k, , fn]) => [k, fn]));
  const pb = Object.fromEntries(P.PLAY_BUCKETS.map(([k, , fn]) => [k, fn]));
  return games.filter(g =>
    (!F.status.size || F.status.has(P.status(g)) || (F.status.has("tracking") && g.tracked)) &&
    (!F.diff.size || F.diff.has(g.diff)) &&
    (!F.time.size || [...F.time].some(k => tb[k](g.done ? 0 : g.est_left_h))) &&
    (!F.genres.size || g.genres.some(x => F.genres.has(x))) &&
    (!F.play.size || [...F.play].some(k => pb[k](g))) &&
    (!F.ctrl.size || F.ctrl.has(g.controller)) &&
    (!F.deck.size || F.deck.has(g.deck)) &&
    (!F.inst?.size || F.inst.has(g.installed ? "yes" : "no")) &&
    (!F.coll?.size || [...F.coll].some(id => P.collSets?.[id]?.has(g.appid))) &&
    (!F.can?.size || F.can.has(g.unobtainable_left ? "no" : "yes")) &&
    (!F.cards?.size || F.cards.has(g.cards ? "yes" : "no")) &&
    (!F.tags?.size || [...F.tags].some(t => t === "_none" ? !(g.tags || []).length : (g.tags || []).includes(t))) &&
    (!F.score?.size || P.SCORE_BUCKETS.some(([k, , fn]) => F.score.has(k) && fn(g.score))) &&
    (!F.noOnline || !(g.flags_left || {}).online) &&
    (!q || P.nameHas(g, q))
  ).sort((P.SORTS[F.sort] || P.SORTS.left)[1]);
};
P.filterCount = F => F.status.size + F.diff.size + F.time.size + F.genres.size + F.play.size + F.ctrl.size + F.deck.size + (F.inst?.size || 0) + (F.coll?.size || 0) + (F.can?.size || 0) + (F.cards?.size || 0) + (F.tags?.size || 0) + (F.score?.size || 0) + (F.noOnline ? 1 : 0);
P.mins = m => m == null ? "–" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
/* "12.4 GB" */
P.bytes = n => !n ? "" : n >= 1e12 ? (n / 1e12).toFixed(2) + " TB" : n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? Math.round(n / 1e6) + " MB" : Math.round(n / 1e3) + " KB";

/* =================================================================== *
 *  Shelves: rows of games on Home.
 * =================================================================== */
const quickH = () => +S.settings.quick_hours || 5;
P.SHELVES = {
  recent: { title: "Recent games", games: (L, H) => H.recent || [] },
  closest: { title: "Closest to 100%", games: L => L.games.filter(g => !P.finished(g) && g.unlocked).sort((a, b) => (b.tracked - a.tracked) || b.pct - a.pct || a.left - b.left) },
  quick: { title: "Quick wins", games: L => L.games.filter(g => !P.finished(g) && g.est_left_h != null && g.est_left_h <= quickH() && ["easy", "moderate"].includes(g.diff)).sort(P.SORTS.left[1]) },
  suggested: { title: "Suggested for you", games: (L, H) => H.suggestions || [] },
  tracking: { title: "Playing", games: L => L.games.filter(g => g.tracked).sort((a, b) => a.rank - b.rank) },
  easiest: { title: "Easiest remaining", games: L => L.games.filter(g => !P.finished(g) && g.diff_pct != null).sort(P.SORTS.easiest[1]) },
  unplayed: { title: "Never played", games: L => L.games.filter(g => g.playtime_h === 0).sort(P.SORTS.c100[1]) },
  perfect: { title: "Perfect games", games: L => L.games.filter(g => g.done).sort((a, b) => b.completed_at - a.completed_at) },
  deck: { title: "Deck Verified", games: L => L.games.filter(g => g.deck === "verified" && !P.finished(g)).sort(P.SORTS.left[1]) },
  collection: { title: s => s.name, games: (L, H, s) => [...L.games, ...(L.noach || [])].filter(g => P.collSets?.[s.id]?.has(g.appid))
    .sort((a, b) => (b.last_played || 0) - (a.last_played || 0)) },
  tag: { title: s => P.tagById(s.id)?.name || "Tag", games: (L, H, s) => [...L.games, ...(L.noach || [])].filter(g => (g.tags || []).includes(s.id))
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (b.last_played || 0) - (a.last_played || 0)) },
  genre: { title: s => s.genre, games: (L, H, s) => L.games.filter(g => g.genres.includes(s.genre) && !P.finished(g)).sort(P.SORTS.left[1]) },
};
P.shelfTitle = s => { const d = P.SHELVES[s.type]; return !d ? s.type : typeof d.title === "function" ? d.title(s) : d.title; };
P.shelfGames = (s, L, H) => (P.SHELVES[s.type]?.games(L, H, s) || []);

/* =================================================================== *
 *  Actions
 * =================================================================== */
P.on = (ev, fn) => (P._ev[ev] = P._ev[ev] || []).push(fn);
P._ev = {};
P.emit = (ev, ...a) => (P._ev[ev] || []).forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } });

P.toast = (msg, { web } = {}) => {
  // Web demo: hide the page's "Saved" message after a read-only notice.
  if (P.IS_WEB && !web && Date.now() < (P._webMute || 0)) return;
  let box = P.$("#toasts"); if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
  box.appendChild(el); setTimeout(() => el.remove(), 3400);
};
P.actions = {
  install(appid, name) { api.open_url(`steam://install/${appid}`); P.toast(`Steam will ask where to install ${name || "the game"}`); },
  uninstall(appid) { api.open_url(`steam://uninstall/${appid}`); },
  verify(appid, name) { api.open_url(`steam://validate/${appid}`); P.toast(`Steam will check the files of ${name || "the game"}`); },
  async browseFiles(appid) { const r = await api.browse_local_files(appid); if (!r.ok) P.toast(r.message); },
  async setPopups(appid, on, name) { await api.set_popups(appid, on); P.toast(on ? `Popups are on for ${name || "this game"}` : `No popups for ${name || "this game"}`); },
  async play(appid, name) { const r = await api.launch(appid); if (!P.launchScreen) P.toast(r?.steam_first ? `Starting Steam in the background, then ${name || "the game"}…` : `Starting ${name || "the game"}…`); const st = await api.status(); setPlay(st.play); P.emit("session", st.session); },
  /* Stop: the game is asked to close first. Forcing it is only offered when that didn't work. */
  async stopGame(appid, name) {
    const force = P.playState(appid) === "force", what = name || "this game";
    if (!await (force ? P.confirmAsk(`Force ${what} to stop?`, "<p>It didn't close when Popped asked. This ends it right away, and everything you didn't save is lost.</p>", "Force stop")
      : P.confirmAsk(`Stop ${what}?`, "<p>Popped asks the game to close. Save first, or you can lose progress.</p>", "Stop"))) return;
    const r = await api.stop_game(appid, force);
    if (!r?.ok && r?.message) P.toast(r.message);
    setPlay((await api.status()).play);
  },
  /* Your own art: a file, a SteamGridDB address, or null for Steam's own. */
  async setArt(appid, kind, from) {
    let r;
    if (from instanceof File) {
      if (from.size > 20 * 1024 * 1024) return P.toast("That picture is over 20 MB."), false;
      const data = await new Promise(res => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = () => res(""); f.readAsDataURL(from); });
      r = await api.set_art(appid, kind, data.split(",")[1] || "");
    } else r = from ? await api.choose_art(appid, kind, from) : await api.clear_art(appid, kind);
    if (!r?.ok) return P.toast(r?.message || "Something went wrong when saving the picture."), false;
    P.ownArt = r.own_art; P.invalidate();
    return true;
  },
  async track(appid, on, name) { await P.actions.setStatus(appid, on ? "tracking" : "", name); },
  async setStatus(appid, kind, name, index = null, quiet = false) {
    await api.set_status(appid, kind, index); P.invalidate();
    if (!quiet) P.toast(kind ? `${name || "This game"} is in ${P.STATUS[kind]} now` : `${name || "This game"} has no status now`);
    P.emit("changed");
  },
  async setGameTags(appid, ids, quiet = false) { await api.set_game_tags(appid, ids); P.invalidate(); if (!quiet) P.emit("changed"); },
  async setScore(appid, score) { await api.set_score(appid, score); P.invalidate(); P.emit("changed"); },
  /* Tag lists: each returns the new list of tags, or null after a message. */
  async newTag(name, color) { const r = await api.new_tag(name, color); if (!r?.ok) { P.toast(r?.message || "Something went wrong when adding the tag."); return null; } P.invalidate(); await P.data.lib(true); return r.id; },
  async editTag(id, patch) { const r = await api.edit_tag(id, patch.name ?? null, patch.color ?? null); if (!r?.ok) { P.toast(r?.message || "Something went wrong when saving the tag."); return false; } P.invalidate(); P.emit("changed"); return true; },
  async removeTag(id) { await api.remove_tag(id); P.invalidate(); P.emit("changed"); },
  async tagOrder(ids) { await api.tag_order(ids); P.invalidate(); P.emit("changed"); },
  async statusOrder(kind, ids) { await api.set_status_order(kind, ids); P.invalidate(); P.emit("changed"); },
  async hide(appid, on) { await api.set_hidden(appid, on); P.invalidate(); if (on) P.toast("Game hidden. You can unhide it in Settings › Library."); P.emit("changed"); },
  saveNote: P.debounce((appid, text, working) => api.save_note(appid, text, working), 400),
  saveAchNote: P.debounce((appid, ach, text) => api.save_ach_note(appid, ach, text), 400),
  async saveDeadline(d) {
    const r = await api.save_deadline(d);
    if (!r.ok) { P.toast(r.message || "Something went wrong when saving the deadline."); return null; }
    memo.delete("cal"); for (const k of [...memo.keys()]) if (k.startsWith("game:")) memo.delete(k);
    P.toast("Deadline saved"); return r.deadline;
  },
  async removeDeadline(id) {
    await api.remove_deadline(id);
    memo.delete("cal"); for (const k of [...memo.keys()]) if (k.startsWith("game:")) memo.delete(k);
  },
  async setSet(appid, gid, mode) { await api.set_set(appid, gid, mode); P.invalidate(); P.emit("changed"); },
  async setTime(appid, hours) { await api.set_time(appid, hours); P.invalidate(); P.emit("changed"); },
  /* Your own name, difficulty and popups for one game. */
  async setName(appid, name) { const r = await api.set_name(appid, name); P.invalidate(); P.emit("changed"); return r; },
  async setDifficulty(appid, level) { await api.set_difficulty(appid, level); P.invalidate(); P.emit("changed"); },
  async setGameSound(appid, kind, file) {
    let b64 = "";
    if (file) {
      if (file.size > 8 * 1024 * 1024) return P.toast("Sound files must be smaller than 8 MB."), false;
      const data = await new Promise(res => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = () => res(""); f.readAsDataURL(file); });
      b64 = data.split(",")[1] || "";
      if (!b64) return P.toast("Something went wrong when reading this file."), false;
    }
    const r = await api.set_game_sound(appid, kind, file?.name || "", b64);
    P.toast(!r?.ok ? r?.message || "Something went wrong when saving the sound." : file ? "Sound saved" : "Using the normal sound again");
    return !!r?.ok;
  },
  async setOnline(appid, mode) { await api.set_online(appid, mode); P.invalidate(); P.emit("changed"); },
  savePlan: P.debounce((appid, order) => api.save_plan(appid, order), 300),
  async setGoal(appid, apis) { const st = await api.set_session_goal(appid, apis); P.emit("session", st); P.toast(apis.length ? `Session goal: ${P.plural(apis.length, "achievement")}` : "Session goal cleared"); },
  async pin(appid, ach, on) { await api.set_pin(appid, ach, on); S.home = null; P.toast(on ? "Pinned to Home" : "Unpinned"); },
  async clearDonePins() { const r = await api.clear_done_pins(); S.home = null; return r; },
  async addGoal(goal) { await api.add_goal(goal); S.home = null; P.toast("Goal added"); },
  async removeGoal(id) { await api.remove_goal(id); S.home = null; },
  async refresh(full = false) {
    const r = await api.refresh(full);
    if (!r.ok) P.toast(r.message || "Something went wrong when refreshing."); else { wasRunning = true; P.toast("Refreshing from Steam…"); }
  },
  async refreshArt() {
    const r = await api.refresh_art();
    if (!r.ok) P.toast(r.message || "Something went wrong when updating the art"); else { wasRunning = true; P.toast("Updating art…"); }
  },
  async endSession() { P.emit("session", await api.end_session()); },
  async clearSession() { await api.clear_session(); P.emit("session", null); },
  openUrl: url => api.open_url(url),
};
/* Settings: changes apply right away and are saved shortly after. */
const pending = {};
const deepSet = (obj, path, v) => { const ks = path.split("."); let o = obj; ks.slice(0, -1).forEach(k => o = o[k] = o[k] || {}); o[ks.at(-1)] = v; };
const flush = P.debounce(async () => {
  const patch = JSON.parse(JSON.stringify(pending)); Object.keys(pending).forEach(k => delete pending[k]);
  const res = await api.save_settings(patch);
  await loadBootstrap(); P.invalidate();
  P.toast(res.identity_changed ? "Saved! Refresh to load this profile." : "Saved");
  P.emit("settings");
}, 450);
P.setSetting = (path, v) => { deepSet(pending, path, v); deepSet(S.settings, path, v); flush(); };
P.saveNow = async patch => { await api.save_settings(patch); await loadBootstrap(); P.invalidate(); P.emit("settings"); };

/* =================================================================== *
 *  Looks
 * =================================================================== */
P.LOOKS = [
  { id: "shelf", name: "Shelf", inspired: "Steam library", popup: "steam", ready: true,
    blurb: "Your games are on the left, shelves of covers and big game pages." },
  { id: "couch", name: "Couch", inspired: "Steam Big Picture / Deck", popup: "steam", ready: true, base: "shelf", blurb: "Big tiles made for the couch and a controller." },
  { id: "spotlight", name: "Spotlight", inspired: "PS5 home", popup: "ps5", ready: false, blurb: "A row of square tiles. The selected game fills the screen." },
  { id: "dashboard", name: "Dashboard", inspired: "Xbox Series home", popup: "xseries", ready: false, blurb: "Big game art on top, rows of tiles below." },
  { id: "crossbar", name: "Crossbar", inspired: "PS3 XMB", popup: "ps3", ready: false, blurb: "Categories across, items down and a wave that changes every month." },
  { id: "tiles", name: "Tiles", inspired: "Xbox One (2015)", popup: "xone", ready: false, blurb: "A guide column on the left, big game art and recent tiles." },
  { id: "channels", name: "Channels", inspired: "Xbox 360 NXE", popup: "x360", ready: false, blurb: "Stacked channels of tilted tiles." },
  { id: "blades", name: "Blades", inspired: "Xbox 360 Blades", popup: "x360", ready: false, blurb: "Coloured blades you slide between." },
];
P.POPUPS = [
  ["steam", "Steam", "Dark toast, bottom right"], ["ps5", "PS5", "Rounded bar, top right"], ["ps4", "PS4", "Black box, top left"],
  ["ps3", "PS3", "Glass box, top right"], ["xseries", "Xbox Series", "Pill with spinning disc, bottom"],
  ["xone", "Xbox One", "Circle that opens into a bar, bottom"], ["x360", "Xbox 360", "Grey pill with ring, bottom"]];
/* Popped's styles and your own designs. */
P.allPopups = () => [...P.POPUPS, ...Object.entries(S.settings.own_popups || {}).map(([id, d]) => ["own-" + id, d.name, d.theirs ? "From a file" : "Your own design"])];
/* Someone's popup design (a .poppedpopup file): added to your list, nothing changes until you pick it. */
P.addPopupFile = async text => {
  const r = await api.own_popup_import(text).catch(() => null);
  P.popupAdded(r);
};
P.popupAdded = r => {
  if (!r?.ok) return P.toast(r?.message || "Something went wrong when adding the design.");
  S.settings.own_popups = { ...(S.settings.own_popups || {}), [r.id]: r.design };
  P.toast(`${r.name} is in your popup styles now!`);
  if (P.route?.name === "settings") P.go("settings/popups");
};
/* Someone's guide (a .poppedguide file). It takes the place of yours for that game, so it asks first. */
P.addGuideFile = async (text, size = 0) => {
  if (size > 120 * 1024 * 1024) return P.toast("This file is too big.");
  let r = await api.guide_import(text, false).catch(() => null);
  if (r?.exists) {
    if (!await P.confirmAsk(`Replace your guide for ${esc(r.game)}?`, `<p>You already have a guide for this game. The one in the file takes its place. Your restore points and backups still have yours.</p>`, "Replace it")) return;
    r = await api.guide_import(text, true).catch(() => null);
  }
  P.guideAdded(r);
};
P.guideAdded = r => {
  if (!r?.ok) return P.toast(r?.message || "Something went wrong when adding the guide.");
  P.toast(`Your guide for ${r.game} is here!`);
  P.emit("guides"); P.go(`guide/${r.appid}`);
};
/* Someone's hunt plan (.poppedplan): opens the game's Hunt plan with a preview. */
P.openPlanFile = async (text, size = 0) => {
  if (size > 8 * 1024 * 1024) return P.toast("This file is too big.");
  const r = await api.plan_read(text).catch(() => null);
  P.showPlan(r, text);
};
P.showPlan = (r, text) => {
  if (!r?.ok) return P.toast(r?.message || "Something went wrong when opening the plan.");
  P.keep("shelf.achView", "plan");
  P.pendingPlan = { text, plan: r };
  if (P.route?.name === "game" && +P.route.arg === r.appid) P.rerender(); else P.go(`game/${r.appid}`);
};
// A page kept for Back / Forward isn't drawn again, so it wouldn't show the preview.
P.on("routed", () => { if (P.pendingPlan && P.route?.name === "game" && +P.route.arg === P.pendingPlan.plan.appid && !P.pendingPlan.again) { P.pendingPlan.again = true; P.rerender(); } });
/* Drop a .poppedpopup file anywhere on the window. */
document.addEventListener("dragover", e => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === "file")) e.preventDefault(); });
document.addEventListener("drop", async e => {
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length) return;
  e.preventDefault();   // Never open a dropped file as a page.
  const lss = files.find(f => /\.lss$/i.test(f.name));
  if (lss) return P.onSplitsFile ? P.onSplitsFile(lss) : P.importSplits(lss);
  const pl = files.find(f => /\.poppedplan$/i.test(f.name));
  if (pl) return P.openPlanFile(await pl.text(), pl.size);
  const gd = files.find(f => /\.poppedguide$/i.test(f.name));
  if (gd) return P.addGuideFile(await gd.text(), gd.size);
  const f = files.find(f => /\.poppedpopup$/i.test(f.name));
  if (!f) return P.toast("Drop a .poppedpopup popup design, a .poppedguide guide, a .poppedplan hunt plan or a .lss file with splits here.");
  if (f.size > 48 * 1024 * 1024) return P.toast("This file is too big.");
  P.addPopupFile(await f.text());
});
P.OWN_TIERS = [["common", "Common"], ["uncommon", "Uncommon"], ["rare", "Rare"], ["done", "100%"]];
P.popupTiers = style => style.startsWith("own-") ? P.OWN_TIERS : style.startsWith("ps") ? [["bronze", "Bronze"], ["silver", "Silver"], ["gold", "Gold"], ["platinum", "Platinum"]]
  : [["normal", "Normal"], ["rare", "Rare"], ["complete", "Completed"]];
P.lookById = id => P.LOOKS.find(l => l.id === id);
/* The look for now: full screen can have its own (Settings › Look & window). */
P.lookNow = () => {
  const full = S.full && P.lookById(S.settings.full_look);
  return full?.ready ? full : P.lookById(S.settings.look);
};
const LOOK_NOW = "popped.lookNow";   // The look of the last start, for the startup snapshot.
let switching = false;
function followLook() {
  const L = P.lookNow();
  if (!LOOK || switching || !L?.ready || L.id === LOOK.id) return;
  switching = true;
  localStorage.setItem(LOOK_NOW, L.id);
  document.documentElement.classList.add("look-switch");
  setTimeout(() => location.reload(), 60);   // The page keeps its address, so you stay where you are.
}
P.on("fullscreen", followLook); P.on("settings", followLook);
/* Loads the page again for another look. The saved Home belongs to the old look, and may not be saved again
   on the way out: the next start would see the old look and reload, over and over. */
function reloadForLook() {
  switching = true;
  try { localStorage.removeItem(SNAP_KEY); localStorage.removeItem(LOOK_NOW); } catch (e) { /* ignore */ }
  location.reload();
}
/* Choosing a look also picks its popup style, unless you picked another one yourself. */
P.setLook = async id => {
  const L = P.lookById(id); if (!L || !L.ready) return;
  const old = P.lookById(S.settings.look), yours = old && S.settings.notify?.style !== old.popup;
  await api.save_settings({ look: id, ...(yours ? {} : { notify: { style: L.popup } }) });
  switching = true;   // Home of the old look may not be drawn or saved any more.
  history.replaceState(null, "", location.pathname + location.search);
  reloadForLook();
};
let LOOK = null;
P.registerLook = look => { LOOK = look; };
P.currentLook = () => LOOK;
async function loadLook(id) {
  const base = P.lookById(id).base;   // A look can build on another one's pages: its styles go first.
  document.documentElement.dataset.look = base ? `${base} ${id}` : id;
  if (base) await new Promise(res => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `looks/${base}/look.css`; l.onload = res; l.onerror = () => { window.popRetry?.(); res(); }; document.head.appendChild(l); });
  await new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = `looks/${id}/look.css`; css.onerror = () => window.popRetry?.();
    const styled = new Promise(r => { css.onload = r; }); document.head.appendChild(css);
    const js = document.createElement("script"); js.type = "module"; js.src = `looks/${id}/look.js`; js.onload = () => styled.then(res); js.onerror = () => { window.popRetry?.(); rej(new Error("The look didn't load")); }; document.body.appendChild(js);
  });
  try { localStorage.setItem(LOOK_NOW, id); } catch (e) { /* ignore */ }
}

/* =================================================================== *
 *  Router
 * =================================================================== */
P.route = { name: "home", arg: "" };
P.go = path => { const h = "#/" + path; if (location.hash === h) onRoute(); else location.hash = h; };
/* decodeURIComponent that never throws. */
P.decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
function parse() {
  const [name, ...rest] = (location.hash.replace(/^#\/?/, "") || "home").split("/");
  return { name: name || "home", arg: P.decode(rest.join("/")) };
}
/* Instant Back/Forward: pages you leave are kept for a few minutes and Back/Forward shows them again.
   A look opts in with save() / restore(). */
const pageCache = new Map();   // hash -> { saved, t }
const PAGE_TTL = 10 * MIN, PAGE_MAX = 8;
const trail = []; let trailAt = -1;
function navKind(hash) {
  if (trailAt > 0 && trail[trailAt - 1] === hash) { trailAt--; return "back"; }
  if (trailAt < trail.length - 1 && trail[trailAt + 1] === hash) { trailAt++; return "forward"; }
  if (trail[trailAt] === hash) return "same";
  trail.splice(trailAt + 1); trail.push(hash); trailAt = trail.length - 1;
  return "new";
}
let shownHash = null, routeTurn = 0, pageDone = false;
const NO_ACCOUNT = ["settings", "connect", "store", "app", "read", "downloads"];
async function onRoute() {
  const hash = location.hash || "#/home";
  const kind = navKind(hash), turn = ++routeTurn;
  if (shownHash && shownHash !== hash && P.route.name === "home") P.saveSnapshot();
  if (shownHash && shownHash !== hash && pageDone && LOOK?.save) {   // Not a page that was still loading.
    try { const saved = LOOK.save(); if (saved) pageCache.set(shownHash, { saved, t: Date.now() }); } catch (e) { console.error(e); }
    while (pageCache.size > PAGE_MAX) pageCache.delete(pageCache.keys().next().value);
  }
  if (shownHash && shownHash !== hash) P.sound(kind === "back" || kind === "forward" ? "back" : "page");
  shownHash = hash; pageDone = false;
  P.route = parse();
  // Not connected yet: everything needs your Steam account except Settings and the store.
  if (!S.settings.key_set && !S.has_data && !NO_ACCOUNT.includes(P.route.name)) P.route = { name: "connect", arg: "" };
  const kept = pageCache.get(hash);
  pageCache.delete(hash);
  P.nav = { back: trailAt > 0, forward: trailAt < trail.length - 1, kind };
  P.emit("nav", P.nav);
  if (!["connect"].includes(P.route.name)) P.keep("popped.lastPage", hash);
  if (!LOOK) return;   // The look picker is still open: the chosen look draws this page once it's there.
  try {
    if (kept && (kind === "back" || kind === "forward") && Date.now() - kept.t < PAGE_TTL && LOOK.restore) await LOOK.restore(P.route, kept.saved);
    else await LOOK.render(P.route);
  } catch (e) { if (turn !== routeTurn) return; console.error(e); P.toast("Something went wrong when loading this page."); }
  if (turn !== routeTurn) return;   // You're on another page already.
  pageDone = true;
  P.emit("routed", hash);   // The page is drawn (the tour waits for this).
}
P.nav = { back: false, forward: false };
P.back = () => { if (P.nav.back) history.back(); };
P.forward = () => { if (P.nav.forward) history.forward(); };
// A dialog belongs to the page it was opened on. This goes before onRoute, because the new page can open its own.
window.addEventListener("hashchange", () => closeOverlay());
window.addEventListener("hashchange", onRoute);
/* Another address for the page you're on, without drawing it again and without a step back to the old one. */
P.moveRoute = path => {
  const hash = "#/" + path;
  history.replaceState(null, "", hash);
  trail[trailAt] = shownHash = hash; P.route = parse(); P.keep("popped.lastPage", hash);
  P.emit("moved", hash);
};
P.rerender = () => { shownHash = null; return onRoute(); };   // Redraw the current page.

P.invalidate = () => { S.lib = null; S.home = null; memo.clear(); pageCache.clear(); };

/* Links Popped can show itself: Steam guides, discussions and store pages.
   steam:// links always go to the Steam app. */
P.readHref = (url, page = 1) => {
  const u = String(url || "");
  return /^https?:\/\/steamcommunity\.com\/(sharedfiles\/filedetails\/?\?(.*&)?id=\d+|app\/\d+\/discussions\/\d+\/\d+)/.test(u)
    ? `#/read/${page}/${encodeURIComponent(u.replace(/^http:/, "https:"))}` : null;
};
P.inAppHref = url => {
  const u = String(url || "");
  const store = /^https?:\/\/store\.steampowered\.com\/app\/(\d+)/.exec(u);
  return store ? `#/app/${store[1]}` : P.readHref(u);
};
/* Links open an in-app page when possible, otherwise the browser or Steam. */
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]");
  const href = a?.getAttribute("href") || "";
  if (!a || !/^(https?|steam):/.test(href)) return;
  e.preventDefault();
  const inApp = !e.ctrlKey && !e.shiftKey && P.inAppHref(href);
  if (inApp) location.hash = inApp; else api.open_url(a.href);
});

/* =================================================================== *
 *  Navigation: mouse side buttons, Alt+arrows and keyboard shortcuts
 * =================================================================== */
document.addEventListener("mouseup", e => {
  if (window.POPPED_NO_BOOT) return;
  if (e.button === 3) { e.preventDefault(); P.back(); }
  if (e.button === 4) { e.preventDefault(); P.forward(); }
});
/* Text size: WebView2's own zoom in the app (Python keeps the window big enough), CSS zoom in a browser. */
P.TEXT_SIZES = [90, 100, 110, 125, 150];
P.FULL_TEXT_SIZES = [...P.TEXT_SIZES, 175, 200];   // Full screen has its own size.
function browserZoom(pct) { document.documentElement.style.zoom = pct === 100 ? "" : String(pct / 100); }
P.setTextSize = async (pct, full = !!S.full) => {
  const key = full ? "full_text" : "text_size";
  pct = (full ? P.FULL_TEXT_SIZES : P.TEXT_SIZES).includes(+pct) ? +pct : full ? 150 : 100;
  const r = P.IS_WEB ? null : await api.set_text_size(pct, full);   // The web demo only changes the page.
  S.settings[key] = r?.size ?? pct;
  if (full !== !!S.full) return;   // The other size: nothing changes now.
  S.text_used = r?.used ?? pct;
  if (!P.IS_APP) browserZoom(S.settings.text_size);
  P.toast(S.text_used < S.settings[key] ? `Text size ${S.text_used}% (the most this screen fits)` : `Text size ${S.text_used}%`);
  P.emit("textsize", S.text_used);
};
P.stepTextSize = dir => {
  const L = S.full ? P.FULL_TEXT_SIZES : P.TEXT_SIZES;
  if (!dir) return P.setTextSize(S.full ? 150 : 100);
  // On a small screen the size in use counts, or the first presses do nothing.
  const cur = Math.min((S.full ? S.settings?.full_text : S.settings?.text_size) || 100, dir < 0 ? S.text_used || 200 : 200);
  const i = L.indexOf(cur), next = L[Math.max(0, Math.min(L.length - 1, (i < 0 ? 1 : i) + dir))];
  if (next !== cur) P.setTextSize(next);
};
document.addEventListener("wheel", e => {
  if (!(e.ctrlKey || e.metaKey) || window.POPPED_NO_BOOT || P.IS_WEB) return;   // Web demo: the browser's own zoom.
  e.preventDefault();
  P.stepTextSize(e.deltaY < 0 ? 1 : -1);
}, { passive: false });
/* Every other key is in keys.js. */
document.addEventListener("keydown", e => {
  if (window.POPPED_NO_BOOT) return;   // The companion has its own keys.
  if (e.key === "Escape" && document.querySelector(".pc-vid")) { e.preventDefault(); P.closeVideo(); return; }
  if (e.key === "Escape" && document.querySelector(".pc-overlay")) { e.preventDefault(); closeOverlay(); return; }
});

/* Overlays (search, shortcuts). Each look styles .pc-overlay / .pc-search. */
function closeOverlay() {
  const el = document.querySelector(".pc-overlay");
  if (el) { el.remove(); P.sound("close"); }
}
function overlay(inner, cls = "") {
  closeOverlay();
  const el = document.createElement("div");
  el.className = `pc-overlay ${cls}`;
  P.sound("open");
  el.innerHTML = `<div class="pc-ov-box" role="dialog">${inner}</div>`;
  el.addEventListener("mousedown", e => { if (e.target === el) closeOverlay(); });
  document.body.appendChild(el);
  return el;
}
P.closeOverlay = closeOverlay;
P.askClose = () => {
  const ov = overlay(`<div class="pc-ask"><h3>Keep Popped running in the background?</h3>
    <p>Popped can stay in the tray next to the clock, so popups, alerts and play tracking keep working when the window is closed. Click the icon to open it again.</p>
    <p class="pc-ask-dim">Popped remembers your choice. You can change it in Settings › Look &amp; window.</p>
    <div class="pc-ask-b"><button class="pc-ask-q">Quit Popped</button><button class="pc-ask-t">Keep running</button></div></div>`, "pc-ask-ov");
  ov.querySelector(".pc-ask-t").onclick = () => { closeOverlay(); S.settings.close_action = "tray"; api.close_choice("tray", true); };
  ov.querySelector(".pc-ask-q").onclick = () => { closeOverlay(); S.settings.close_action = "quit"; api.close_choice("quit", true); };
};
P.overlay = overlay;

/* ---------------- updates ----------------
   "ask": an "Update available" button opens the changelog with Update now / Later / Skip this version.
   "auto": it downloads by itself and installs when Popped closes. After an update, its notes show once. */
/* Release notes are Markdown: a small, safe subset. */
const esc = P.esc;
P.md = text => {
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, t, u) => `<a href="${u}">${t}</a>`);
  let out = "", list = false;
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd(), li = line.match(/^\s*[-*]\s+(.*)/), h = line.match(/^#{1,6}\s+(.*)/);
    if (!li && list) { out += "</ul>"; list = false; }
    if (li) { if (!list) { out += "<ul>"; list = true; } out += `<li>${inline(li[1])}</li>`; }
    else if (h) out += `<h4>${inline(h[1])}</h4>`;
    else if (line.trim()) out += `<p>${inline(line)}</p>`;
  }
  return out + (list ? "</ul>" : "");
};
/* The look draws its own update button. `P.update` is the version that's waiting, or "". */
P.update = "";
function setUpdate(version) {
  if (version === P.update) return;
  P.update = version;
  P.emit("update", version);
}
P.openUpdate = async () => {
  const st = await api.update_status();
  if (st.available && !document.querySelector(".pc-updd")) P.showUpdate(st);
};
P.showUpdate = st => {
  const lt = st.latest || {};
  const when = lt.published ? new Date(lt.published).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";
  const ov = overlay(`<div class="pc-ask pc-updd"><h3>${esc(lt.name || `Popped ${lt.version}`)}</h3>
    <p class="pc-ask-dim">You have ${esc(st.current)}.${when ? ` Released ${esc(when)}.` : ""} <a href="${esc(lt.url || st.releases)}">Release page</a></p>
    ${lt.prerelease ? `<p class="pc-ask-dim">This is a beta version, so it can have bugs. If you find one, use Help › Report a problem.</p>` : ""}
    <div class="pc-notes" tabindex="0">${P.md(lt.notes) || "<p>There are no release notes for this version.</p>"}</div>
    <p class="pc-ask-dim pc-upd-msg">${st.installed ? "Popped will close, install the update and open again. Your data stays the same." : "You're running Popped from source. Get the update from the release page."}</p>
    <div class="pc-ask-b">${st.mode === "ask" ? `<button class="pc-upd-skip">Skip this version</button>` : ""}<button class="pc-upd-later">Later</button>
      ${st.installed ? `<button class="pc-ask-t pc-upd-go">Update now</button>` : ""}</div></div>`, "pc-ask-ov");
  // Skipped a few versions? Then show what they brought too.
  api.update_changes(true).then(r => { if (ov.isConnected && r.items.length > 1) ov.querySelector(".pc-notes").innerHTML = changesHtml(r); }).catch(() => { });
  const msg = ov.querySelector(".pc-upd-msg");
  ov.querySelector(".pc-upd-later").onclick = () => closeOverlay();
  const skip = ov.querySelector(".pc-upd-skip");
  if (skip) skip.onclick = async () => { closeOverlay(); await api.update_skip(lt.version); setUpdate(""); P.toast(`Skipped ${lt.version}. Popped will tell you when the next version is out.`); };
  const go = ov.querySelector(".pc-upd-go");
  if (go) go.onclick = async () => {
    go.disabled = true; ov.querySelectorAll(".pc-ask-b button").forEach(x => x.disabled = true);
    const tick = setInterval(async () => {
      const s = await api.update_status();
      if (s.busy === "downloading") msg.textContent = `Downloading the update… ${s.progress ?? 0}%`;
      else if (s.busy === "installing") msg.textContent = "Installing the update. Popped will open again in a moment.";
    }, 400);
    msg.textContent = "Downloading the update…";
    const r = await api.update_install();
    if (!r.ok) { clearInterval(tick); msg.textContent = r.message; ov.querySelectorAll(".pc-ask-b button").forEach(x => x.disabled = false); }
  };
};
/* Every changelog after `since`, newest first. One version needs no version heading. */
function changesHtml(r) {
  const none = "<p>There are no release notes for this version.</p>";
  const md = x => P.md(String(x.notes || "").replace(/\r/g, "").replace(/^#+ Note\s*\n[^#]*/m, "")) || none;   // The note is about running setup.
  if (r.items.length === 1) return md(r.items[0]);
  return r.items.map(x => `<section><h3>Popped ${esc(x.version)}<small>${x.published ? esc(new Date(x.published).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })) : ""}</small></h3>${md(x)}</section>`).join("");
}
/* Once after an update, and Help › What's new. */
P.showWhatsNew = async () => {
  api.update_notes_seen();
  const ov = overlay(`<div class="pc-ask pc-updd"><h3>What's new in Popped ${esc(S.version || "")}</h3>
    <p class="pc-ask-dim pc-notes-s" hidden></p>
    <div class="pc-notes" tabindex="0"><p>Loading…</p></div>
    <div class="pc-ask-b"><button class="pc-upd-page">Release page</button><button class="pc-ask-t pc-upd-ok">OK</button></div></div>`, "pc-ask-ov");
  ov.querySelector(".pc-upd-ok").onclick = () => closeOverlay();
  ov.querySelector(".pc-upd-page").onclick = () => P.actions.openUrl("https://github.com/Dorithors/Popped/releases");
  const r = await api.update_changes().catch(() => null);
  if (!ov.isConnected) return;
  const sub = ov.querySelector(".pc-notes-s");
  if (r?.since && r.items.length) { sub.hidden = false; sub.textContent = `Everything since Popped ${r.since}, the version you had before.`; }
  ov.querySelector(".pc-notes").innerHTML = r?.items.length ? changesHtml(r) : `<p>${esc(r?.error || "There are no release notes for this version.")}</p>`;
};
/* Help › About Popped. */
P.showAbout = () => {
  const gh = "https://github.com/Dorithors/Popped";
  const ov = overlay(`<div class="pc-ask pc-about"><h3>Popped ${esc(S.version || "")}</h3>
    <p>An alternative Steam client for achievement hunting. Free software under the <a href="${gh}/blob/main/LICENSE">GNU General Public License v3.0</a>.</p>
    <p class="pc-ask-dim">Popped isn't affiliated with or endorsed by Valve. Steam is a trademark of Valve Corporation. Other names are used only to say where data comes from or which style something is inspired by.</p>
    <p class="pc-ask-dim">Everything Popped stores stays on this PC. Nothing is sent to Popped's developer. <a href="${gh}/blob/main/PRIVACY.md">Privacy</a> shows what goes where.</p>
    <p class="pc-ask-dim">Video guides use YouTube API Services. By using them you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>; see also the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>
    <p class="pc-ask-dim">Found a bug? <a href="#" class="pc-about-r">Report a problem</a>.</p>
    <div class="pc-ask-b"><button class="pc-about-n">Third-party notices</button><button class="pc-about-g">GitHub</button><button class="pc-ask-t pc-about-ok">OK</button></div></div>`, "pc-ask-ov");
  ov.querySelector(".pc-about-ok").onclick = () => closeOverlay();
  ov.querySelector(".pc-about-g").onclick = () => P.actions.openUrl(gh);
  ov.querySelector(".pc-about-n").onclick = () => api.open_notices();
  ov.querySelector(".pc-about-r").onclick = e => { e.preventDefault(); closeOverlay(); P.reportProblem(); };
};
/* Help › Report a problem: one text file to add to a GitHub issue. Nothing is sent. */
P.reportProblem = () => {
  const ov = overlay(`<div class="pc-ask pc-report"><h3>Report a problem</h3>
    <p>Popped puts everything needed to fix it into one text file: your Popped and Windows versions, screens, settings and recent errors.</p>
    <p class="pc-ask-dim">Your API keys, Steam ID, profile names and Windows user name are left out. Nothing is sent: you add the file to a GitHub issue yourself.</p>
    <label class="pc-rep-l" for="pc-rep-note">What happened? <span>Optional, you can also write it in the issue</span></label>
    <textarea id="pc-rep-note" class="pc-rep-note" rows="3" maxlength="4000" placeholder="The popup didn't show when I unlocked [ACHIEVEMENT NAME] in [GAME]"></textarea>
    <details class="pc-rep-d"><summary>See everything in the report</summary><pre class="pc-rep-pre">Loading…</pre></details>
    <p class="pc-ask-dim pc-rep-msg" aria-live="polite"></p>
    <div class="pc-ask-b"><button class="pc-rep-close">Close</button><button class="pc-rep-gh">Open a GitHub issue</button><button class="pc-ask-t pc-rep-save">Save report</button></div></div>`, "pc-ask-ov");
  const $ = s => ov.querySelector(s), note = $(".pc-rep-note"), pre = $(".pc-rep-pre"), msg = $(".pc-rep-msg");
  let t = 0, saved = null;
  const preview = async () => { if ($(".pc-rep-d").open) pre.textContent = (await api.report_preview(note.value)).text; };
  $(".pc-rep-d").ontoggle = preview;
  note.oninput = () => { clearTimeout(t); t = setTimeout(preview, 400); };
  $(".pc-rep-close").onclick = () => closeOverlay();
  const save = async () => {
    const btns = ov.querySelectorAll(".pc-rep-save, .pc-rep-gh");
    btns.forEach(b => b.disabled = true);
    try {
      const r = await api.report_save(note.value);
      if (!r.ok) { msg.textContent = r.message; return false; }
      saved = r.path;
      msg.innerHTML = `Saved to <b>${esc(r.path)}</b> <button class="pc-rep-show">Show</button>`;
      msg.querySelector(".pc-rep-show").onclick = () => api.show_file(r.path);
      return true;
    } finally { btns.forEach(b => b.disabled = false); }
  };
  $(".pc-rep-save").onclick = save;
  $(".pc-rep-gh").onclick = async () => {
    if (!saved && !await save()) return;   // The issue needs the file, so save it first.
    await api.report_issue();
    if (!msg.querySelector(".pc-rep-ghmsg")) msg.insertAdjacentHTML("beforeend", `<span class="pc-rep-ghmsg"><br>GitHub's bug form is open in your browser. Drag the report file into it and fill in the rest.</span>`);
  };
  note.focus();
};
/* Errors on this page go to error.log too, so a problem report includes them. */
{
  let sent = 0;
  const log = (m, where) => { if (sent++ < 20 && P.api) P.api.log_client_error(String(m).slice(0, 4000), where).catch(() => {}); };
  window.addEventListener("error", e => log(`${e.message}\n  at ${e.filename}:${e.lineno}:${e.colno}${e.error?.stack ? "\n" + e.error.stack : ""}`, location.hash || "page"));
  window.addEventListener("unhandledrejection", e => {
    if (e.reason?.name === "PageLeft") return e.preventDefault();   // A page you left while it was loading: nothing is wrong.
    log(e.reason?.stack || e.reason?.message || e.reason, `${location.hash || "page"} (promise)`);
  });
}
/* A yes/no question in the app's own dialog. True on the main button. */
P.confirmAsk = (title, html, yes, no = "Cancel") => new Promise(res => {
  const ov = overlay(`<div class="pc-ask"><h3>${esc(title)}</h3>${html}
    <div class="pc-ask-b"><button class="pc-ask-q">${esc(no)}</button><button class="pc-ask-t">${esc(yes)}</button></div></div>`, "pc-ask-ov");
  ov.querySelector(".pc-ask-t").onclick = () => { closeOverlay(); res(true); };
  ov.querySelector(".pc-ask-q").onclick = () => { closeOverlay(); res(false); };
});
/* Pick one of your games. Resolves to its appid, or 0. */
P.pickGame = async (title, html = "", yes = "Import") => {
  const L = await P.data.lib().catch(() => null);
  const games = [...(L?.games || []), ...(L?.noach || [])].sort((a, b) => a.name.localeCompare(b.name));
  return new Promise(res => {
    const ov = overlay(`<div class="pc-ask"><h3>${esc(title)}</h3>${html}
      <select class="pc-pickg">${games.map(g => `<option value="${g.appid}">${esc(g.name)}</option>`).join("")}</select>
      <div class="pc-ask-b"><button class="pc-ask-q">Cancel</button><button class="pc-ask-t">${esc(yes)}</button></div></div>`, "pc-ask-ov");
    ov.querySelector(".pc-ask-t").onclick = () => { const v = +ov.querySelector("select").value; closeOverlay(); res(v || 0); };
    ov.querySelector(".pc-ask-q").onclick = () => { closeOverlay(); res(0); };
  });
};
/* A LiveSplit splits file (.lss) dropped on the window or chosen in Settings: becomes a run in the companion. */
P.importSplits = async (f, appid = 0) => {
  if (f.size > 12 * 1024 * 1024) return P.toast("This file is too big for a splits file.");
  const text = await f.text();
  let r = await api.counter_import(appid, text, f.name.replace(/\.lss$/i, "")).catch(() => null);
  if (r?.need_game) {
    const pick = await P.pickGame("Which game are these splits for?", r.game ? `<p>The file says <b>${esc(r.game)}</b>, and i couldn't find it in your library.</p>` : "");
    if (!pick) return;
    r = await api.counter_import(pick, text, f.name.replace(/\.lss$/i, "")).catch(() => null);
  }
  if (!r || r.error) return P.toast(r?.error || "Something went wrong when importing the splits.");
  P.toast(`Imported ${r.segs} splits! They're in the in-game companion's Counters tab.`);
  P.emit("runs");
  return r;
};
/* Backups (Settings › Backup, the Connect page, or a .popped file you double-clicked). */
P.saveBackup = async () => {
  const r = await api.backup_save();
  if (!r.cancelled) P.toast(r.ok ? `Backup saved to ${r.path}` : r.message || "Something went wrong when saving the backup.");
  return r;
};
P.chooseBackup = async () => {
  if (P.IS_APP || P.IS_WEB) return P.askBackup(await api.backup_choose());
  const f = Object.assign(document.createElement("input"), { type: "file", accept: ".popped,.json" });
  f.onchange = () => {
    const r = new FileReader();
    r.onload = async () => P.askBackup(await api.backup_load(f.files[0].name, r.result.split(",")[1]));
    r.readAsDataURL(f.files[0]);
  };
  f.click();
};
P.askBackup = async b => {
  if (!b || b.cancelled) return;
  if (!b.ok) return P.toast(b.message || "Something went wrong when opening the backup.");
  const when = new Date(b.made * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const many = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
  const has = [b.name, b.games && many(b.games, "game"), b.accounts > 1 && many(b.accounts, "account")].filter(Boolean).join(" · ");
  const ok = await P.confirmAsk("Restore this backup?", `<p><b>${esc(when)}</b>${has ? `<br>${esc(has)}` : ""}<br><span class="pc-ask-dim">${esc(b.file)} · ${esc(P.bytes(b.size))}${b.version ? ` · Popped ${esc(b.version)}` : ""}</span></p>
      ${b.old ? `<p>This is an older kind of backup. It replaces your settings, notes, plans and goals.</p>` : `<p>This replaces everything in Popped on this PC, and then Popped restarts.</p>`}
      <p class="pc-ask-dim">Your current data is saved as a restore point first, so you can undo this. Your API keys stay.</p>`, b.old ? "Restore" : "Restore and restart");
  if (!ok) return;
  P.toast("Restoring…");
  const r = await api.backup_restore();
  if (!r.ok) return P.toast(r.message || "Something went wrong when restoring.");
  if (r.restart) return P.toast("Popped will open again in a moment.");
  await loadBootstrap(); P.invalidate(); P.emit("settings"); onRoute(); P.toast("Backup restored!");
};
/* Exports: the same form in Settings and in the dialog on Library and your history.
   only = { what, ids, search, label } exports just that. Your choices are remembered. */
P.EXPORTS = [["library", "Library", "One row per game"], ["history", "Achievement history", "One row per unlock"],
  ["achievements", "Every achievement", "Also the locked ones, with your notes and hunt plans"], ["extras", "Notes, plans and play sessions", "With your deadlines and wishlist, each in its own file"]];
P.exportForm = async (el, only, done) => {
  let c = {};
  try { c = JSON.parse(localStorage.getItem("popped.export")) || {}; } catch (e) { /* ignore */ }
  c = { what: Array.isArray(c.what) ? c.what : ["library"], kind: c.kind === "json" ? "json" : "csv", standard: !!c.standard };
  const win = P.IS_WEB ? { separator: ",", decimal: "." } : await api.export_info().catch(() => null) || {};
  const same = win.separator === "," && win.decimal === ".";   // Windows already uses the standard style.
  el.innerHTML = `<div class="pc-exp">
    ${only ? "" : P.EXPORTS.map(([k, l, d]) => `<label><input type="checkbox" data-x="${k}" ${c.what.includes(k) ? "checked" : ""}><span><b>${l}</b><em>${d}</em></span></label>`).join("")}
    <div class="pc-exp-k"><label><input type="radio" name="pcExpK" value="csv" ${c.kind === "csv" ? "checked" : ""}><span>CSV</span></label><label><input type="radio" name="pcExpK" value="json" ${c.kind === "json" ? "checked" : ""}><span>JSON</span></label></div>
    ${same ? "" : `<label class="pc-exp-s"><input type="checkbox" data-std ${c.standard ? "checked" : ""}><span><b>Standard CSV</b><em>Commas and 12.5, for scripts and other tools. Off: the way Excel on this PC expects it.</em></span></label>`}
    <div class="pc-exp-b"><button data-go>Export…</button></div></div>`;
  const box = el.querySelector(".pc-exp"), go = box.querySelector("[data-go]"), std = box.querySelector("[data-std]");
  const read = () => {
    if (!only) c.what = [...box.querySelectorAll("[data-x]:checked")].map(i => i.dataset.x);
    c.kind = box.querySelector("[name=pcExpK]:checked").value;
    if (std) { c.standard = std.checked; std.closest("label").hidden = c.kind !== "csv"; }
    go.disabled = !only && !c.what.length;
    P.keep("popped.export", JSON.stringify(c));
  };
  box.onchange = read; read();
  go.onclick = async () => {
    go.disabled = true; go.textContent = "Exporting…";
    const r = await api.export_save(only ? [only.what] : c.what, c.kind, c.standard, only?.ids ?? null, only?.search ?? null).catch(() => null);
    go.disabled = false; go.textContent = "Export…";
    if (r?.cancelled) return;
    P.toast(r?.ok ? `Exported to ${r.path}` : r?.message || "Something went wrong when exporting.");
    if (r?.ok) done?.();
  };
};
P.exportAsk = only => {
  const ov = overlay(`<div class="pc-ask"><h3>${esc(only.label)}</h3><div data-form></div></div>`, "pc-ask-ov");
  P.exportForm(ov.querySelector("[data-form]"), only, closeOverlay);
};
/* After a start: a finished restore, or a backup you opened from Windows. */
P.checkBackups = async () => {
  if (P.IS_WEB || !LOOK) return;
  const w = await api.backup_waiting().catch(() => null);
  if (!w) return;
  const r = w.restored;
  if (r && !r.ok) P.toast("Something went wrong when restoring. Restart Popped to try again.");
  else if (r && r.need_key) {
    if (await P.confirmAsk("Your backup is back!", `<p>Backups never include API keys. Add your Steam Web API key so Popped can keep your games up to date.</p>`, "Add my key", "Later")) P.go("connect");
  } else if (r) P.toast(r.backup ? "Your backup is restored!" : "Your restore point is back!");
  if (w.opened) P.askBackup(w.opened);
  const pop = w.popup;   // A .poppedpopup file you double-clicked.
  if (w.plan?.error) P.toast(w.plan.error);   // A .poppedplan file you double-clicked.
  else if (w.plan) P.showPlan(w.plan, w.plan.text);
  const gd = w.guide;   // A .poppedguide file you double-clicked.
  if (gd?.error) P.toast(gd.error);
  else if (gd && await P.confirmAsk(gd.exists ? `Replace your guide for ${esc(gd.game || "this game")}?` : `Add this guide for ${esc(gd.game || "a game")}?`,
    `<p>${gd.exists ? "You already have a guide for this game. The one in the file takes its place. Your restore points and backups still have yours." : `It goes with the game${gd.pictures ? `, with ${P.plural(gd.pictures, "picture")}` : ""}.`}</p>`, gd.exists ? "Replace it" : "Add it")) P.guideAdded(await api.guide_add_opened());
  if (pop?.error) P.toast(pop.error);
  else if (pop && await P.confirmAsk(`Add ${pop.name}?`, `<p>This popup design goes in your popup styles${pop.sounds ? `, with ${P.plural(pop.sounds, "sound")}` : ""}. Nothing changes until you pick it.</p>`, "Add it")) P.popupAdded(await api.own_popup_add_opened());
};
/* Restore points: made before every update. Put one back, or go back a version. */
P.restorePoint = async p => {
  const when = p.made ? new Date(p.made * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
  if (!await P.confirmAsk("Restore this point?", `<p>Popped will close, put back your data from ${esc(when)} (Popped ${esc(p.version)}) and open again.</p>
      <p class="pc-ask-dim">Changes since then (notes, plans, settings) will be replaced. Your current data is saved as a restore point first, so you can undo this.</p>`, "Restore and restart")) return;
  const r = await api.update_restore(p.file);
  P.toast(r.ok ? "Restoring. Popped will open again in a moment." : r.message || "Something went wrong when restoring.");
};
P.rollback = async st => {
  if (!await P.confirmAsk(`Go back to Popped ${st.previous}?`, `<p>Popped will download version ${esc(st.previous)} from GitHub, check it, install it and open again.</p>
      <p class="pc-ask-dim">Your data stays the same, unless this update changed how data is saved. Then the restore point from before the update goes back too. Your current data is saved as a restore point first. Popped won't offer ${esc(st.current)} again until a newer version is out.</p>`, "Go back")) return;
  P.toast(`Downloading Popped ${st.previous}…`);
  const r = await api.update_rollback();
  if (!r.ok) P.toast(r.message || "Something went wrong when going back.");
};
function dataNewer(st) {
  const d = st.data;
  if (!d?.newer || sessionStorage.getItem("popped.dataNewer")) return;
  sessionStorage.setItem("popped.dataNewer", "1");
  P.confirmAsk("Your data is from a newer Popped", `<p>Your data was last saved by Popped ${esc(d.by || "")}, which saves it in a format this version (${esc(st.current)}) doesn't understand. Some things may be missing or not work.</p>
    <p class="pc-ask-dim">Settings › Updates has restore points from before each update. Restoring one made by this version fixes it, or you can install the newer version again.</p>`, "Open restore points", "Continue anyway")
    .then(go => { if (go) P.go("settings/updates"); });
}
/* Help › Check for updates and Settings › Updates. */
P.checkForUpdates = async () => {
  P.toast("Checking for updates…");
  const st = await api.update_check();
  if (!st.enabled) { P.toast(st.installed ? "Updates are off in demo mode." : "You're running Popped from source. Updates are on GitHub."); return st; }
  if (st.error) P.toast(st.error);
  else if (st.available) P.showUpdate(st);
  else P.toast(`You're up to date! (Popped ${st.current})`);
  return st;
};
async function updWatch() {
  if (!P.IS_APP) return;
  const look = async () => {
    const st = await api.update_status().catch(() => null);
    if (st) dataNewer(st);
    if (!st?.enabled) return;
    if (st.show_notes && !S.settings.quiet && !document.querySelector(".pc-overlay")) P.showWhatsNew();
  };
  await look();
  setInterval(look, 10 * 60 * 1000);   // Only reads the state of the daily check.
  setTimeout(look, 45 * 1000);         // After the check at startup.
}
P.updWatch = updWatch;
/* Achievements you unlocked while Popped was closed: one small message until you close it. */
P.checkMissed = async () => {
  if (P.IS_WEB || S.settings.quiet || document.querySelector(".pc-missed")) return;
  const list = await api.missed_unlocks().catch(() => []);
  if (!list?.length || document.querySelector(".pc-missed")) return;
  const games = [...new Map(list.map(a => [a.appid, a.game])).values()], one = games.length === 1;
  const full = [...new Map(list.filter(a => a.done).map(a => [a.appid, a.game]))];
  const title = full.length === 1 ? `You got 100% in ${esc(full[0][1])}!` : full.length ? `You got 100% in ${full.length} games!`
    : `${list.length} new achievement${list.length === 1 ? "" : "s"} since last time`;
  const names = one ? list.map(a => a.name) : games;
  const more = names.length > 3 ? ` and ${names.length - 3} more` : "";
  smallNote({ cls: full.length ? "full" : "", title, href: one || full.length === 1 ? `#/game/${full[0]?.[0] || list[0].appid}` : "#/me/history",
    img: list[0].icon ? `<img src="${esc(P.cached(list[0].icon))}" alt="">` : "",
    text: `${one ? `${esc(games[0])}: ` : ""}${names.slice(0, 3).map(esc).join(", ")}${more}`,
    done: () => { api.missed_seen(); P.checkAdded(); } });
};
/* A finished game got new achievements. */
P.checkAdded = async () => {
  if (P.IS_WEB || S.settings.quiet || document.querySelector(".pc-missed")) return;
  const list = await api.added_games().catch(() => []);
  if (!list?.length || document.querySelector(".pc-missed")) return;
  const one = list.length === 1, names = list.map(x => x.game);
  smallNote({ title: one ? `${esc(names[0])} got ${P.plural(list[0].n, "new achievement")}!` : `${list.length} games you finished got new achievements!`,
    href: one ? `#/game/${list[0].appid}` : "#/library", img: one ? P.img(list[0], "icon", {}) : "",
    text: one ? "It's not at 100% any more. Time to get it back!" : `${names.slice(0, 3).map(esc).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`,
    done: () => api.added_seen() });
};
/* One small message, bottom left. Stays until you close it. */
function smallNote({ cls, title, text, href, img, done: seen }) {
  const el = document.createElement("div"); el.className = `pc-missed ${cls || ""}`;
  el.innerHTML = `<a href="${href}">${img}<span><b>${title}</b><small>${text}</small></span></a>
    <button aria-label="Close" title="Close">×</button>`;
  const done = () => { el.remove(); seen(); };
  el.querySelector("a").onclick = done; el.querySelector("button").onclick = done;
  const pic = el.querySelector("img"); if (pic && !pic.dataset.final) pic.onerror = () => pic.remove();
  document.body.appendChild(el);
}
let missedChecked = false;
P.on("routed", () => { if (!missedChecked) { missedChecked = true; P.checkMissed().then(P.checkAdded); } });
P.on("refreshed", () => P.checkMissed().then(P.checkAdded));
/* Once, after the first page is drawn (also after the first-run look picker). */
let backupsChecked = false;
P.on("routed", () => { if (!backupsChecked) { backupsChecked = true; P.checkBackups(); } });

/* Achievement progress from Steam's stats. */
const progNum = n => Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 1 });
P.progText = p => p ? `${progNum(p.cur)} / ${progNum(p.max)}` : "";
P.progPct = p => p && p.max ? Math.max(0, Math.min(100, p.cur / p.max * 100)) : 0;

/* Video guides: YouTube's own embedded player on a layer above everything.
   Esc or the backdrop closes it. */
const YT_OK = /^[A-Za-z0-9_-]{11}$/;
P.ytEmbed = (id, start = 0) => YT_OK.test(id || "") ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${start > 0 ? `&start=${Math.floor(start)}` : ""}" title="YouTube video player"
  allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : "";
P.ytWatch = id => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
P.closeVideo = () => document.querySelector(".pc-vid")?.remove();
/* Where the open video is, from YouTube's own player messages (enablejsapi). */
let ytTime = null;
window.addEventListener("message", e => {
  if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
  try { const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; const t = d?.info?.currentTime; if (typeof t === "number") ytTime = t; } catch { /* Not ours. */ }
});
P.timeText = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60; return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(r).padStart(2, "0")}`; };
window.addEventListener("hashchange", () => P.closeVideo());   // Back / Forward while a video plays.
/* opts.start: the second to start at. opts.mark {appid, api, name, pick}: a "Mark this moment" button that saves where
   the video is for that achievement (pick() asks which one when there's no api). */
P.playVideo = (v, list = [], opts = {}) => {
  if (!v || !YT_OK.test(v.id || "")) return;
  P.closeVideo();
  ytTime = null;
  const mark = opts.mark && !P.IS_WEB ? opts.mark : null;
  const others = list.filter(x => x.id !== v.id).slice(0, 8);
  const el = document.createElement("div");
  el.className = "pc-vid";
  el.innerHTML = `<div class="pc-vid-box" role="dialog">
    <div class="pc-vid-main"><div class="pc-vid-frame">${P.ytEmbed(v.id, opts.start)}</div>
      <div class="pc-vid-bar"><div><b>${P.esc(v.title || "")}</b><span>${P.esc([v.channel, v.views && v.views + (/view/i.test(v.views) ? "" : " views"), v.age].filter(Boolean).join(" · "))}</span></div>
        ${mark ? `<button class="pc-vid-mark" title="Save where the video is now${mark.name ? `, for ${P.esc(mark.name)}` : ""}">Mark this moment</button>` : ""}
        <a class="pc-vid-yt" href="${P.esc(P.ytWatch(v.id) + (opts.start > 0 ? `&t=${Math.floor(opts.start)}s` : ""))}">Open on YouTube</a><button class="pc-vid-x" title="Close (Esc)">✕</button></div></div>
    ${others.length ? `<div class="pc-vid-list">${others.map(x => `<button data-v="${P.esc(x.id)}"><img src="${P.esc(x.thumb)}" alt="" loading="lazy"><em>${P.esc(x.length || "")}</em>
      <div><b>${P.esc(x.title)}</b><span>${P.esc(x.channel || "")}</span></div></button>`).join("")}</div>` : ""}</div>`;
  el.addEventListener("mousedown", e => { if (e.target === el) P.closeVideo(); });
  el.querySelector(".pc-vid-x").onclick = P.closeVideo;
  el.querySelectorAll("[data-v]").forEach(b => b.onclick = () => P.playVideo(list.find(x => x.id === b.dataset.v), list, { mark: opts.mark }));
  document.body.appendChild(el);
  // Ask YouTube's player to tell where it is.
  const frame = el.querySelector("iframe");
  const listen = () => { try { frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch { /* Gone. */ } };
  frame?.addEventListener("load", () => { listen(); setTimeout(listen, 1500); });
  el.querySelector(".pc-vid-mark")?.addEventListener("click", async e => {
    const btn = e.currentTarget;
    if (ytTime == null) { listen(); return P.toast("Play the video for a moment first."); }
    const t = ytTime, api = mark.api || await mark.pick?.();
    if (!api) return;
    const r = await P.api.moment_add(mark.appid, api, { id: v.id, title: v.title, channel: v.channel }, Math.floor(t)).catch(() => null);
    if (!r?.ok) return P.toast(r?.message || "Something went wrong when saving the moment.");
    btn.textContent = `Saved ${P.timeText(t)}`;
    setTimeout(() => { if (btn.isConnected) btn.textContent = "Mark this moment"; }, 2500);
    P.emit("moments", { appid: mark.appid, api });
  });
};
/* A list of video rows. Clicking one plays it. */
P.videoRows = (items, cls = "pc-vrow") => items.map(x => `<button class="${cls}" data-play="${P.esc(x.id)}"><span class="pc-vthumb"><img src="${P.esc(x.thumb)}" alt="" loading="lazy"><em>${P.esc(x.length || "")}</em></span>
  <span class="pc-vtxt"><b>${P.esc(x.title)}</b><span>${P.esc([x.channel, x.views && x.views + (/view/i.test(x.views) ? "" : " views"), x.age].filter(Boolean).join(" · "))}</span></span></button>`).join("");
/* No video rows: without a YouTube API key Popped offers YouTube's search in the browser. */
P.videoEmpty = (r, cls = "pc-vempty", settingsLink = true) => {
  r = r || {};
  const yt = r.url ? `<a class="pc-vyt" href="${P.esc(r.url)}">Search on YouTube ↗</a>` : "";
  const msg = r.need_key ? `To watch guides inside Popped, add your own YouTube API key in ${settingsLink ? `<a href="#/settings/data">Settings › Refresh & art</a>` : "Settings › Refresh & art"}.`
    : r.error ? P.esc(typeof r.error === "string" ? r.error : "Something went wrong when reaching YouTube.") : "YouTube didn't find any videos for this.";
  return `<div class="${cls}">${yt}<span>${msg}</span></div>`;
};
P.wireVideoRows = (root, items, opts = {}) => root.querySelectorAll("[data-play]").forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); P.playVideo(items.find(x => x.id === b.dataset.play), items, opts); });

/* Search everything (Ctrl+K): your games, friends, pages, settings and the store. */
const PAGE_LINKS = [["backlog", "Your backlog"], ["backlog/spin", "Backlog roulette"], ["recommended", "Recommended for you"], ["guides", "Your guides"], ["recommended/buy", "Games to buy next"], ["coop", "Co-op finder"], ["challenges", "Friend challenges"], ["calendar", "Calendar and deadlines"], ["settings/companion", "In-game companion"], ["next", "What should I hunt next?"], ["me", "Your Steam profile"], ["popped", "Your Popped profile: level and XP"], ["popped/stats", "Stats"], ["popped/challenges", "Your daily and weekly challenges"], ["me/sessions", "Play sessions"], ["me/screenshots", "Screenshots"], ["me/history", "Achievement history"], ["me/year", "Year in review"], ["popped/timeline", "Your hunting timeline"], ["popped/records", "Your records"], ["popped/badges", "Popped badges"], ["me/badges", "Steam badges"], ["downloads", "Downloads"], ["home", "Home"], ["store", "Store"], ["library", "Library"], ["wishlist", "Wishlist"], ["stats", "Stats"], ["friends", "Friends"], ["settings", "Settings"]];
const SEARCH_GLYPH = {
  find: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>`,
  set: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 4h12M2 8h12M2 12h12"/><circle cx="5" cy="4" r="1.4" fill="currentColor"/><circle cx="11" cy="8" r="1.4" fill="currentColor"/><circle cx="7" cy="12" r="1.4" fill="currentColor"/></svg>`,
  page: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3l5 5-5 5"/></svg>`,
};
P.openSearch = async () => {
  const el = overlay(`<div class="pc-search"><input class="pc-search-q" placeholder="Search your games, friends, the store and settings" spellcheck="false" autocomplete="off">
    <div class="pc-search-r"></div><div class="pc-search-f"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div>`, "pc-search-ov");
  const q = el.querySelector(".pc-search-q"), box = el.querySelector(".pc-search-r");
  q.focus();
  if (P.retroOn()) P.data.retro().catch(() => {});
  const [lib, fr] = await Promise.all([S.has_data ? P.data.lib().catch(() => null) : null, P.data.friendsList().catch(() => null)]);
  const settings = P.settingsModel().flatMap(sec => [{ t: sec.title, h: `#/settings/${sec.id}`, sub: "Settings" },
    ...sec.rows.filter(r => r.label && r.type !== "head").map(r => ({ t: r.label, h: `#/settings/${sec.id}`, sub: `Settings › ${sec.title}` }))]);
  let items = [], sel = 0, storeItems = [], storeQ = "";
  const norm = x => (x || "").toLowerCase();
  const score = (name, term) => { const n = norm(name); const i = n.indexOf(term); return i < 0 ? (P.byInitials(name, term) ? 1.5 : -1) : (i === 0 ? 3 : n[i - 1] === " " ? 2 : 1); };
  const pick = (list, term, n) => list.map(x => [Math.max(score(x.t, term), x.g?.steam_name ? score(x.g.steam_name, term) : -1), x]).filter(([sc]) => sc >= 0).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, x]) => x);
  const draw = () => {
    const term = norm(q.value.trim());
    const groups = [];
    if (!term) {
      const recent = (lib?.games || []).filter(g => g.last_played).sort((a, b) => b.last_played - a.last_played).slice(0, 6);
      groups.push(["Recently played", recent.map(g => ({ t: g.name, h: `#/game/${g.appid}`, sub: `${g.unlocked}/${g.total_ach} achievements`, g }))]);
      groups.push(["Go to", PAGE_LINKS.map(([k, l]) => ({ t: l, h: `#/${k}`, sub: "Page" }))]);
    } else {
      groups.push(["Your games", pick((lib?.games || []).concat(lib?.noach || []).map(g => ({ t: g.name, h: `#/game/${g.appid}`, sub: g.no_ach ? "No Steam achievements" : `${g.unlocked}/${g.total_ach} achievements · ${P.DIFF[g.diff] || ""}`, g })), term, 7)]);
      groups.push(["Retro games", pick((P.retroOn() ? P.retroGames : []).map(g => ({ t: g.name, h: P.gameHref(g.appid), sub: `${g.console} · ${g.unlocked}/${g.total_ach}`, g })), term, 4)]);
      groups.push(["Friends", pick((fr?.friends || []).map(f => ({ t: f.name, h: `#/friend/${f.steamid}`, sub: P.presence(f), img: f.avatar })), term, 4)]);
      groups.push(["Pages", pick(PAGE_LINKS.map(([k, l]) => ({ t: l, h: `#/${k}`, sub: "Page" })), term, 3)]);
      groups.push(["Settings", pick(settings, term, 4)]);
      groups.push([storeQ === term ? "Store" : "Store (searching…)", storeItems.map(x => ({ t: x.name, h: `#/app/${x.appid}`, sub: x.price || "Store", img: x.tiny }))]);
      const raw = q.value.trim();
      groups.push(["", [{ t: `Search the store for “${raw}”`, h: `#/store/search/${encodeURIComponent(raw)}`, sub: "Store search" },
        ...(/steamcommunity\.com\/(id|profiles)\/|^7656\d{13}$/.test(raw)
          ? [{ t: `Look up Steam profile “${raw}”`, h: `#/player/${encodeURIComponent(raw)}`, sub: "Any public profile" }] : [])]]);
    }
    items = groups.flatMap(([, l]) => l);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    let i = 0;
    box.innerHTML = groups.filter(([, l]) => l.length).map(([title, l]) => `${title ? `<div class="pc-search-h">${P.esc(title)}</div>` : ""}${l.map(x => {
      const k = i++;
      const ico = x.g ? P.img(x.g, "icon", { cls: "pc-search-ico", fallback: "letter" }) : x.img ? `<img class="pc-search-ico" src="${P.esc(P.cached(x.img))}" alt="">` : `<span class="pc-search-ico">${SEARCH_GLYPH[/search|profile/i.test(x.sub || "") ? "find" : /^Settings/.test(x.sub || "") ? "set" : "page"]}</span>`;
      return `<a class="pc-search-i ${k === sel ? "on" : ""}" data-k="${k}" href="${P.esc(x.h)}">${ico}<b>${P.esc(x.t)}</b><span>${P.esc(x.sub || "")}</span></a>`;
    }).join("")}`).join("") || `<div class="pc-search-none">Nothing found for this search.</div>`;
    box.querySelectorAll("[data-k]").forEach(a => {
      a.onmousemove = () => { if (sel !== +a.dataset.k) { sel = +a.dataset.k; mark(); } };
      a.onclick = () => closeOverlay();
    });
  };
  const mark = () => box.querySelectorAll("[data-k]").forEach(a => a.classList.toggle("on", +a.dataset.k === sel));
  const askStore = P.debounce(async term => {
    if (!term || term.length < 2) return;
    const r = await P.data.storeSearch(term).catch(() => null);
    if (norm(q.value.trim()) !== term) return;
    storeItems = (r?.items || []).slice(0, 5); storeQ = term; draw();
  }, 220);
  q.oninput = () => { sel = 0; storeItems = []; storeQ = ""; draw(); askStore(norm(q.value.trim())); };
  q.onkeydown = e => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); box.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); box.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); const it = items[sel]; if (it) { closeOverlay(); location.hash = it.h; } }
  };
  // Text typed while still loading: search for it now.
  if (q.value.trim()) q.oninput(); else draw();
};

/* =================================================================== *
 *  Polling: refresh progress, live session and browser-mode popups
 * =================================================================== */
let wasRunning = false, lastLibAt = null, lastUnlocks = null, lastRetro = null, lastDownloading = new Set(), prevDl = [];
async function poll() {
  try {
    const st = await api.status();
    if ((st.low_res || "") !== P.lowRes) setLowRes(st.low_res || "");
    if (st.quiet != null && S.settings.quiet !== st.quiet && !("quiet" in pending)) {   // Switched in the tray.
      S.settings.quiet = st.quiet;
      if (P.route?.name === "settings") P.rerender();
    }
    P.emit("status", st);
    setUpdate(st.update || "");
    const active = new Set((st.downloads || []).filter(d => d.state === "downloading").map(d => d.appid));
    for (const id of lastDownloading) if (!active.has(id) && !(st.downloads || []).some(d => d.appid === id && d.state !== "update") && !S.settings.quiet)
      P.toast(`${(prevDl.find(d => d.appid === id) || {}).name || "Your game"} is ready to play!`);
    lastDownloading = active; prevDl = st.downloads || [];
    if (wasRunning && !st.refresh.running) {
      await loadBootstrap(); P.invalidate();
      if (!st.refresh.error && !st.refresh.quiet) { P.toast("Your library is up to date"); onRoute(); }
      P.emit("refreshed", st.refresh);
    }
    wasRunning = st.refresh.running;
    // The library is saved early in a refresh: show it right away.
    const libAt = st.refresh.lib_at || 0;
    if (lastLibAt === null) lastLibAt = libAt;          // First poll: remember where we are.
    else if (libAt && libAt !== lastLibAt) {
      // Only the first save matters (an empty app gets its library). Later saves show when the refresh ends.
      lastLibAt = libAt;
      if (!S.has_data) { await loadBootstrap(); P.invalidate(); P.emit("refreshed", st.refresh); onRoute(); }
    }
    // An unlock while you play: pages kept for Back / Forward are out of date now.
    const unlocks = st.unlocks || 0;
    if (lastUnlocks !== null && unlocks !== lastUnlocks) { P.invalidate(); P.emit("unlocked"); }
    lastUnlocks = unlocks;
    if (lastRetro !== null && st.retro !== lastRetro) { for (const k of [...memo.keys()]) if (k.startsWith("retro")) memo.delete(k); pageCache.clear(); P.emit("retro"); }
    lastRetro = st.retro ?? null;
    setPlay(st.play);
    P.emit("session", st.session);
    if (!P.IS_APP) (await api._notifications()).forEach(showOverlayInPage);
  } catch (e) { /* Backend restarting. */ }
  setTimeout(poll, wasRunning || playing.launching?.length || playing.stopping?.length ? 900 : 2500);
}
/* Games that start, run or stop. Every Play button has data-playapp and follows its game; call P.paintPlay
   after drawing one. The button's own click only works while the game does nothing. */
let playing = {};
const PLAY_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const PLAY_TEXT = { launching: "Launching…", running: "Stop", stopping: "Stopping…", force: "Force stop" };
P.playState = appid => ["force", "stopping", "running", "launching"].find(k => playing[k]?.includes(+appid)) || "";
P.launching = () => playing.launching || [];
P.launchScreen = false;   // A look with its own launch screen: no message then.
P.gameRuns = () => !!playing.running?.length;
P.playText = appid => PLAY_TEXT[P.playState(appid)] || "";
P.paintPlay = (root = document) => root.querySelectorAll("[data-playapp]").forEach(b => {
  const state = P.playState(b.dataset.playapp);
  if ((b.dataset.play || "") === state) return;
  b._own ||= { html: b.innerHTML, cls: b.className, title: b.title };
  const stops = state === "running" || state === "force";
  b.dataset.play = state;
  b.className = b._own.cls; b.title = state ? "" : b._own.title;
  if (state && b.classList.contains("sh-play")) b.classList.add(stops ? "install" : "busy");
  b.innerHTML = state ? `${stops ? PLAY_X : ""}${PLAY_TEXT[state]}` : b._own.html;
});
function setPlay(next) {
  if (JSON.stringify(next || {}) === JSON.stringify(playing)) return;
  playing = next || {};
  P.paintPlay(); P.emit("play");
}
P.on("routed", () => P.paintPlay());
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-playapp]"), state = b && P.playState(b.dataset.playapp);
  if (!state) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (state === "running" || state === "force") P.actions.stopGame(+b.dataset.playapp, b.dataset.playname);
}, true);
/* Low-resource mode ("game", "always" or ""): no animations, no autoplaying videos. */
P.lowRes = "";
function setLowRes(reason) {
  P.lowRes = reason;
  document.documentElement.classList.toggle("low-res", !!reason);
  if (reason) document.querySelectorAll("video[loop]").forEach(v => v.pause());
  P.emit("lowres", reason);
}
/* Browser mode: show popups in an iframe over the page. */
let frameQ = [], frameBusy = false;
function showOverlayInPage(p) { frameQ.push(p); pumpFrame(); }
P.showPopupInPage = showOverlayInPage;   // The web demo's popup previews.
function pumpFrame() {
  if (frameBusy || !frameQ.length) return;
  let f = P.$("#overlayFrame");
  if (!f) { f = document.createElement("iframe"); f.id = "overlayFrame"; f.src = "overlay.html"; f.setAttribute("allowtransparency", "true"); document.body.appendChild(f); f.onload = () => { f.dataset.ready = 1; pumpFrame(); }; return; }
  if (!f.dataset.ready) return;
  frameBusy = true; f.contentWindow.postMessage({ type: "popped-show", payload: frameQ.shift() }, "*");
}
window.addEventListener("message", e => { if (e.data?.type === "popped-done") { frameBusy = false; pumpFrame(); } });

/* =================================================================== *
 *  Trailer player: Steam trailers are MPEG-DASH, played with the browser's own Media Source Extensions.
 *  P.playDash(videoEl, mpdUrl) -> stop()
 * =================================================================== */
P.playDash = (video, mpdUrl, { maxHeight = 1080, ahead = 24 } = {}) => {
  let stopped = false, ms = null, url = null;
  const stop = () => {
    stopped = true;
    try { video.pause(); video.removeAttribute("src"); video.load(); } catch (e) { /* Gone. */ }
    if (url) URL.revokeObjectURL(url);
  };
  if (!window.MediaSource || !mpdUrl) return stop;
  const secs = iso => { const m = /PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?/.exec(iso || "") || [];
    return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
  (async () => {
    const xml = new DOMParser().parseFromString(await (await fetch(mpdUrl)).text(), "application/xml");
    const mpd = xml.querySelector("MPD"), duration = secs(mpd.getAttribute("mediaPresentationDuration"));
    const base = mpdUrl.split("?")[0].replace(/[^/]*$/, "");
    const pick = type => {
      const set = [...xml.querySelectorAll("AdaptationSet")].find(a => a.getAttribute("contentType") === type
        || (a.querySelector("Representation")?.getAttribute("mimeType") || "").startsWith(type));
      if (!set) return null;
      const reps = [...set.querySelectorAll("Representation")].filter(r => MediaSource.isTypeSupported(`${r.getAttribute("mimeType")}; codecs="${r.getAttribute("codecs")}"`));
      const ok = reps.filter(r => type !== "video" || +r.getAttribute("height") <= maxHeight);
      const rep = (ok.length ? ok : reps).sort((a, b) => +b.getAttribute("bandwidth") - +a.getAttribute("bandwidth"))[0];
      if (!rep) return null;
      const tpl = rep.querySelector("SegmentTemplate") || set.querySelector("SegmentTemplate");
      const fill = s => s.replace(/\$RepresentationID\$/g, rep.getAttribute("id"))
        .replace(/\$Number(?:%0(\d+)d)?\$/g, (_, w) => "{n" + (w || 0) + "}");
      const ts = +tpl.getAttribute("timescale") || 1, segDur = +tpl.getAttribute("duration") / ts;
      return { mime: `${rep.getAttribute("mimeType")}; codecs="${rep.getAttribute("codecs")}"`, init: base + fill(tpl.getAttribute("initialization")),
        media: base + fill(tpl.getAttribute("media")), start: +(tpl.getAttribute("startNumber") || 1), segDur, count: Math.ceil(duration / segDur - 1e-6) };
    };
    const tracks = [pick("video"), pick("audio")].filter(Boolean);
    if (!tracks.length || stopped) return;
    ms = new MediaSource();
    url = URL.createObjectURL(ms); video.src = url;
    await new Promise(r => ms.addEventListener("sourceopen", r, { once: true }));
    if (stopped) return;
    ms.duration = duration;
    const segUrl = (t, i) => t.media.replace(/\{n(\d+)\}/, (_, w) => String(t.start + i).padStart(+w, "0"));
    const append = (sb, buf) => new Promise((res, rej) => { sb.addEventListener("updateend", res, { once: true }); sb.addEventListener("error", rej, { once: true }); sb.appendBuffer(buf); });
    const runs = tracks.map(async t => {
      const sb = ms.addSourceBuffer(t.mime);
      await append(sb, await (await fetch(t.init)).arrayBuffer());
      t.next = 0;
      video.addEventListener("seeking", () => { t.next = Math.max(0, Math.min(t.count - 1, Math.floor(video.currentTime / t.segDur))); t.wake?.(); });
      while (!stopped) {
        if (t.next >= t.count) {
          if (tracks.every(x => x.next >= x.count) && ms.readyState === "open" && ![...ms.sourceBuffers].some(b => b.updating)) {
            try { ms.endOfStream(); } catch (e) { /* Already ended. */ }
          }
          await new Promise(r => { t.wake = r; }); continue;   // Done. Seeking back starts it again.
        }
        const have = [...Array(sb.buffered.length).keys()].some(k => sb.buffered.start(k) <= t.next * t.segDur + .1 && sb.buffered.end(k) >= (t.next + 1) * t.segDur - .1);
        if (have) { t.next++; continue; }
        if (t.next * t.segDur - video.currentTime > ahead) { await new Promise(r => { t.wake = r; setTimeout(r, 1000); }); continue; }
        const buf = await (await fetch(segUrl(t, t.next))).arrayBuffer();
        if (stopped) return;
        await append(sb, buf);
        t.next++;
      }
    });
    video.addEventListener("timeupdate", () => tracks.forEach(t => t.wake?.()));
    await Promise.all(runs.map(p => p.catch(() => {})));
  })().catch(e => console.warn("trailer:", e));
  return stop;
};

/* =================================================================== *
 *  Menu sounds (off by default). Each look has its own for every P.SOUNDS:
 *  { select: [[freqHz, startS, durS, type, gain], ...], page: [...], ... }
 *  You can also use Steam's or your own file (uisounds.py).
 * =================================================================== */
P.SOUNDS = [["select", "Buttons"], ["page", "Opening a page"], ["back", "Back and forward"], ["open", "Opening a panel"],
  ["close", "Closing a panel"], ["on", "Switching on"], ["off", "Switching off"]];
const soundBufs = new Map();   // kind: a decoded file, or null for the look's own.
let ac = null, soundNext = "", soundPlaying = null;
const audio = () => ac = ac || new (window.AudioContext || window.webkitAudioContext)();
async function soundFile(kind) {
  if (!soundBufs.has(kind)) soundBufs.set(kind, (async () => {
    const url = await api.menu_sound(kind, S.settings.menu_sounds.from[kind]);
    if (!url) return null;
    const raw = atob(url.slice(url.indexOf(",") + 1));
    return audio().decodeAudioData(Uint8Array.from(raw, c => c.charCodeAt(0)).buffer);
  })().catch(e => { console.warn("menu sound:", e); return null; }));
  return soundBufs.get(kind);
}
/* Plays a sound, also when menu sounds are off (the Test button). */
P.playSound = async kind => {
  const m = S.settings.menu_sounds || {}, from = m.from?.[kind] || "popped", vol = m.volume ?? .5;
  if (from === "none" || !vol) return;
  try {
    const buf = from === "popped" ? null : await soundFile(kind);
    audio();
    if (ac.state === "suspended") ac.resume();
    const out = ac.createGain(); out.connect(ac.destination);
    if (buf) {   // A new one stops the last one, so long files don't pile up.
      try { soundPlaying?.stop(); } catch { /* Already done. */ }
      const src = soundPlaying = ac.createBufferSource();
      out.gain.value = vol; src.buffer = buf; src.connect(out); src.start();
      return;
    }
    out.gain.value = vol * 2;
    const t0 = ac.currentTime + 0.005;
    (LOOK?.sounds?.[kind] || []).forEach(([f, at, dur, type = "sine", gain = 0.06]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(out);
      g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(gain, t0 + at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
    });
  } catch (e) { /* No audio. */ }
};
/* One click can do more: press a button, close a panel and open a page. Only the biggest one plays. */
const SOUND_RANK = ["select", "on", "off", "close", "open", "page", "back"];
P.sound = kind => {
  if (!S.settings?.nav_sounds || !LOOK?.sounds) return;
  if (!soundNext) setTimeout(() => { const k = soundNext; soundNext = ""; P.playSound(k); }, 25);
  if (SOUND_RANK.indexOf(kind) > SOUND_RANK.indexOf(soundNext)) soundNext = kind;
};
/* Files are read before you need them. */
P.loadSounds = kind => {
  if (kind) soundBufs.delete(kind);
  if (S.settings?.nav_sounds && LOOK?.sounds) for (const [k, v] of Object.entries(S.settings.menu_sounds?.from || {})) if (k !== "alert" && (v === "steam" || v === "file")) soundFile(k);
};
P.on("settings", () => P.loadSounds());
P.on("routed", () => P.loadSounds());
document.addEventListener("click", e => {
  const el = e.target.closest("button, a, [data-snd], [data-appid]");
  if (el && !el.disabled) P.sound("select");
}, true);
document.addEventListener("change", e => { if (e.target.type === "checkbox") P.sound(e.target.checked ? "on" : "off"); }, true);

/* =================================================================== *
 *  Settings model. Each look draws these its own way.
 *  Row types: text, secret, select, toggle, number, range, buttons, custom
 * =================================================================== */
/* Settings, grouped like Steam's: General, Hunting, While you play, Friends & alerts, Data.
   { type: "head" } rows are subheadings. Old section ids still open (P.SETTINGS_ALIAS). */
P.SETTINGS_ALIAS = { accounts: "account", hide: "library", pace: "difficulty", tray: "look" };
P.settingsModel = () => {
  const s = S.settings, n = s.notify || {}, pace = S.pace || {}, al = s.alerts || {}, dc = s.discord || {}, cp = s.companion || {}, st = s.stream || {};
  const pct = v => Math.round(v * 100) + "%", x = v => "×" + (+v).toFixed(2), raw = v => (+v).toFixed(1);
  const alert = (kind, label, sub) => ({ type: "select", path: `alerts.${kind}`, label, sub, value: al[kind], rules: kind, options: [["off", "Off"], ["app", "Only in Popped"], ["windows", "Windows notification"]] });
  const head = label => ({ type: "head", label });
  return [
    /* ---------------- General ---------------- */
    { id: "account", group: "General", title: "Steam account", rows: [
      { type: "text", path: "user", label: "Steam profile", sub: "Your profile link, custom URL or SteamID64", value: s.user, placeholder: "steamcommunity.com/id/yourname" },
      { type: "secret", path: "key", label: "Steam Web API key", sub: `Get one for free at <a href="https://steamcommunity.com/dev/apikey">steamcommunity.com/dev/apikey</a>. It's only saved on this PC.`, set: s.key_set },
      { type: "select", path: "store_region", label: "Store region", sub: "Prices in the store and on your wishlist", value: s.store_region,
        options: [["nl", "Netherlands (€)"], ["de", "Germany (€)"], ["be", "Belgium (€)"], ["fr", "France (€)"], ["gb", "United Kingdom (£)"], ["us", "United States ($)"], ["ca", "Canada ($)"], ["au", "Australia ($)"], ["pl", "Poland (zł)"], ["se", "Sweden (kr)"]] },
      head("Other accounts"),
      { type: "custom", id: "accountList", label: "Accounts on this PC", sub: "Each account has its own library, notes and settings. Switching restarts Popped." },
      { type: "custom", id: "accountAdd", label: "Add an account", sub: "Profile link, custom URL or SteamID64. Their game details need to be public. Your API key is used for it too." },
    ] },
    { id: "retro", group: "General", title: "RetroAchievements", lead: "Your achievements in old games, in their own Retro tab. Popped only reads them, and they don't count for your XP, goals and statistics.", rows: [
      { type: "text", path: "retro.user", label: "Username", sub: `Your name on <a href="https://retroachievements.org/">retroachievements.org</a>`, value: s.retro?.user || "", placeholder: "Your username",
        changed: async v => { await P.saveNow({ retro: { user: v.trim() } }); P.settingsApi.retroStart(); } },
      { type: "secret", path: "ra_key", label: "Web API key", sub: `Free, on RetroAchievements under <a href="https://retroachievements.org/settings">Settings › Keys</a>. It's only saved on this PC.`, set: s.ra_set },
      { type: "custom", id: "retroState", label: "Your games" },
      { type: "toggle", path: "retro.popups", label: "Popups while you play", sub: "A Popped popup when you unlock something in an emulator. Popped asks RetroAchievements every 30 seconds, only while an emulator is running. Turn off the emulator's own popups so you don't get two.", value: !!s.retro?.popups },
      { type: "toggle", path: "retro.timeline", label: "Show in your timeline and history", sub: "Between your Steam unlocks. Your streaks, records and XP stay Steam only.", value: !!s.retro?.timeline },
    ] },
    { id: "style", group: "General", title: "Style", rows: [
      ...(LOOK?.id === "couch" ? [] : [{ type: "custom", id: "themes", label: "Theme", sub: "Most of them are always dark or always light, and have their own colours." }]),   // Couch has its own shapes and is always dark.
      { type: "custom", id: "accent", label: "Accent colour", sub: "For buttons, progress bars and links" },
      ...(LOOK?.id === "couch" ? [] : [{ type: "select", path: "theme", label: "Dark or light", sub: "For the themes that can be both. Follow Windows uses the app mode from Windows' colour settings.", value: s.theme || "dark",
        options: [["dark", "Dark"], ["light", "Light"], ["system", "Follow Windows"]], changed: v => P.setTheme(v) }]),
      { type: "select", path: "text_size", label: "Text size", value: String(s.text_size || 100),
        sub: !S.full && S.text_used < (s.text_size || 100) ? `This screen fits up to ${S.text_used}%, so that's used. Ctrl + and Ctrl − change it too.` : "Makes everything bigger or smaller. Ctrl + and Ctrl − change it too.",
        options: P.TEXT_SIZES.map(n => [String(n), n === 100 ? "100% (normal)" : n + "%"]), changed: v => P.setTextSize(+v, false) },
      ...(P.IS_APP ? [{ type: "select", path: "full_text", label: "Text size in full screen", value: String(s.full_text || 150),
        sub: S.full && S.text_used < s.full_text ? `This screen fits up to ${S.text_used}%, so that's used.` : "Bigger, so you can read it from the couch",
        options: P.FULL_TEXT_SIZES.map(n => [String(n), n === 150 ? "150% (normal)" : n + "%"]), changed: v => P.setTextSize(+v, true) }] : []),
      { type: "custom", id: "background", label: "Background", sub: "A picture behind Popped. Dim keeps the text easy to read." },
      { type: "custom", id: "font", label: "Font", sub: "Any font on this PC" },
      { type: "custom", id: "density", label: "Spacing", sub: "How much room rows, panels and covers get" },
      { type: "custom", id: "themeFile", label: "Theme files", sub: "Share your style, or open one from someone else" },
      head("Advanced"),
      { type: "custom", id: "ownCss", label: "Your own CSS", sub: "Restyle anything. You see it first, and it goes back by itself if you don't keep it. Files from the internet don't load." } ] },
    { id: "presets", group: "General", title: "Presets", lead: "Save how Popped looks and works, and switch between setups. Your games, keys, shortcuts and alerts aren't part of a preset.", rows: [
      { type: "custom", id: "presets", label: "Your presets" },
      { type: "custom", id: "presetFile", label: "From someone else", sub: "Adds a .poppedpreset file to your presets. Popped only changes when you use it." },
    ] },
    { id: "look", group: "General", title: "Look & window", rows: [
      { type: "custom", id: "lookPicker", label: "Look", sub: "Each look is a full layout. Switching reloads the window." },
      ...(P.IS_APP ? [{ type: "select", path: "full_look", label: "Look in full screen", sub: "Couch is made for a TV and a controller. Leaving full screen brings your normal look back.", value: s.full_look || "",
        options: [["", "The same look"], ...P.LOOKS.filter(l => l.ready).map(l => [l.id, l.name])] }] : []),
      { type: "select", path: "low_res", label: "Low-resource mode", value: s.low_res || "game",
        sub: "Background downloads wait, animations and videos stop, and the hidden window uses less memory. Popups keep working.",
        options: [["game", "While a game runs"], ["always", "Always"], ["off", "Off"]] },
      ...(P.IS_APP ? [{ type: "buttons", label: "Full screen", sub: "Popped remembers it for the next start.", buttons: [["Switch full screen", () => P.fullScreen()]] },
        { type: "toggle", path: "full_big_picture", label: "Full screen from Big Picture", sub: "When you start Popped in Steam's Big Picture", value: s.full_big_picture !== false }] : []),
      ...(P.IS_APP ? [{ type: "toggle", path: "native_titlebar", label: "Use the Windows title bar", sub: "Instead of the look's own. Changes the next time Popped starts.", value: !!s.native_titlebar }] : []),
      { type: "custom", id: "appIcon", label: "App icon", sub: "Window, taskbar, tray, notifications and shortcuts. Use your own .ico or .png (square, up to 2 MB)." },
      ...(P.IS_APP ? [{ type: "custom", id: "shortcuts", label: "Shortcuts", sub: "Popped on your desktop and in the Start menu" }] : []),
      ...(P.currentLook()?.tour ? [{ type: "custom", id: "tour", label: "Tour", sub: "A short walk through Popped, pointing at each part" }] : []),
      ...(!P.currentLook()?.customize ? [] : [{ type: "buttons", label: "Layout", sub: "Choose what shows and where. Right-click a tab to change the tabs.", buttons: [["Home", () => P.go("home/customize")], ["Tabs", () => P.currentLook()?.customize?.("tabs")], ["Game list", () => P.currentLook()?.customize?.("side")]] }]),
      head("Menu sounds"),
      { type: "toggle", path: "nav_sounds", label: "Menu sounds", sub: "A short sound for clicks, pages, panels and switches", value: !!s.nav_sounds },
      { type: "range", path: "menu_sounds.volume", label: "Volume", value: s.menu_sounds?.volume ?? .5, min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + "%" },
      { type: "custom", id: "menuSounds", label: "Your own sounds", sub: "Choose one for each action, or use Steam's from your Steam install." },
      head("Starting and closing"),
      { type: "select", path: "start_page", label: "When Popped opens", value: s.start_page || "home",
        options: [["home", "Show Home"], ["last", "Show the page I was last on"], ["library", "Show Library"], ...(P.startViews?.() || []).map(([k, l]) => [k, `Show Library: ${l}`]), ["store", "Show Store"],
          ["wishlist", "Show Wishlist"], ["friends", "Show Friends"], ["me", "Show my Steam profile"], ["popped", "Show my Popped profile"], ["backlog", "Show Backlog"], ["recommended", "Show Recommended"], ["next", "Show What next"], ["calendar", "Show Calendar"], ["challenges", "Show Challenges"], ["downloads", "Show Downloads"]] },
      { type: "select", path: "close_action", label: "When you close the window", sub: "In the tray, popups, alerts and play tracking keep working",
        value: s.close_action || "ask", options: [["ask", "Ask me"], ["tray", "Keep running in the tray"], ["quit", "Quit Popped"]] },
      { type: "custom", id: "startup", label: "Start with Windows", sub: "Starts in the tray, so popups and alerts work right away" },
    ] },
    { id: "keys", group: "General", title: "Keyboard shortcuts", lead: "Click a key and press the new one.", rows: P.KEYS ? [
      ...P.KEYS.flatMap((a, i) => [...(a.group !== P.KEYS[i - 1]?.group ? [head(a.group)] : []), { type: "key", id: a.id, label: a.label }]),
      head("All shortcuts"),
      { type: "buttons", label: "Start over", sub: "Every shortcut gets its normal key back", buttons: [["Reset all shortcuts", () => P.settingsApi.resetKeys()]] },
    ] : [] },
    { id: "home", group: "General", title: "Home", rows: [
      { type: "select", path: "home_feed", label: "Feed", sub: "Game news, or patch notes for games you track and played in the last 30 days", value: s.home_feed || "news",
        options: [["news", "News"], ["changelogs", "Patch notes"]] },
      { type: "toggle", path: "home_almost", label: "Almost there", sub: "Games with 5 or fewer achievements left", value: s.home_almost !== false },
      { type: "custom", id: "newsSources", label: "News sources", sub: "Shows the headline, a short part and a link" },
    ] },

    /* ---------------- Hunting ---------------- */
    { id: "library", group: "Hunting", title: "Library", rows: [
      { type: "select", path: "default_sort", label: "Sort games by", value: s.default_sort, options: Object.entries(P.SORTS).map(([k, [l]]) => [k, l]) },
      { type: "toggle", path: "hide_spoilers", label: "Hide spoilers", sub: "Blurs hidden achievements until you hover over them or press Reveal", value: s.hide_spoilers !== false },
      head("Online achievements"),
      { type: "toggle", path: "skip_online", label: "Skip online achievements", sub: "Online and multiplayer achievements are left out of your hunt plan, checklist and difficulty. You can change this per game. Online-only games always count them.", value: !!s.skip_online },
      head("Hide games"),
      { type: "number", path: "hide_min_ach", label: "Fewer achievements than", sub: "0 shows every game", value: s.hide_min_ach, min: 0, max: 500, step: 1 },
      { type: "toggle", path: "hide_online_heavy", label: "Mostly online games", sub: "30% or more of the achievements are online or multiplayer. Guessed based on the description.", value: s.hide_online_heavy },
      { type: "custom", id: "hiddenGames", label: "Games you hid" },
    ] },
    { id: "difficulty", group: "Hunting", title: "Difficulty & time", lead: "Difficulty looks at the achievements you still need, leaving out the rarest 5%, and counts only players who started the game (Steam's numbers include everyone who owns it). The rarest ones show as \"ultra rare left\". Time to 100% is your own time if you set one on the game's page, else the median of the players who perfected it on Steam Hunters.", rows: [
      { type: "number", path: "diff.easy", label: "Easy", sub: "Unlocked by at least this % of players who started", value: s.diff.easy, min: 0, max: 100, step: .5 },
      { type: "number", path: "diff.moderate", label: "Moderate", sub: "% of players", value: s.diff.moderate, min: 0, max: 100, step: .5 },
      { type: "number", path: "diff.hard", label: "Hard", sub: "% of players who started. Anything rarer is Brutal, and counts as ultra rare.", value: s.diff.hard, min: 0, max: 100, step: .1 },
      head("Rarity tiers"),
      { type: "custom", id: "rarity", label: "Names and limits", sub: "How rare one achievement is, counted among everyone who owns the game. Change anything to make them yours." },
      head("Time"),
      { type: "number", path: "quick_hours", label: "Quick win", sub: "Hours left that count as a quick win", value: s.quick_hours, min: .5, max: 100, step: .5 },
      head("Your pace"),
      { type: "select", path: "pace.mode", label: "Steam Hunters times", value: s.pace.mode, options: [["manual", "Use my factor"], ["auto", "Learn from my games"]],
        sub: pace.learned ? `Learned from ${pace.samples} of your perfect games: ×${pace.learned}` : `Learning needs 3 perfect games with a Steam Hunters time (you have ${pace.samples || 0})` },
      { type: "range", path: "pace.factor", label: "My factor", sub: "×1.00 = the average hunter, ×1.25 = you take 25% longer. Your own times aren't changed.", value: s.pace.factor, min: .5, max: 2, step: .05, fmt: x },
    ] },
    { id: "suggestions", group: "Hunting", title: "Suggestions", lead: "What matters most when Popped suggests a game.", rows: [
      { type: "range", path: "weights.genre", label: "Similar genres", value: s.weights.genre, min: 0, max: 2, step: .1, fmt: raw },
      { type: "range", path: "weights.quick", label: "Quick to 100%", value: s.weights.quick, min: 0, max: 2, step: .1, fmt: raw },
      { type: "range", path: "weights.backlog", label: "Unplayed backlog", value: s.weights.backlog, min: 0, max: 2, step: .1, fmt: raw },
      { type: "range", path: "weights.dev", label: "Same developer or series", value: s.weights.dev, min: 0, max: 2, step: .1, fmt: raw },
    ] },

    /* ---------------- While you play ---------------- */
    { id: "popups", group: "While you play", title: "Achievement popups", lead: "Turn off Steam's own popup (Steam › Settings › Notifications) so you don't get two. Popups only show over borderless and windowed games.", rows: [
      { type: "toggle", path: "notify.enabled", label: "Show popups", value: n.enabled },
      { type: "toggle", path: "notify.celebrate", label: "Celebrate 100%", sub: "Finished a game? Popped shows a celebration after you close it. You can play it again on the game's page.", value: n.celebrate !== false },
      { type: "toggle", path: "notify.missed", label: "Show missed achievements", sub: "When Popped opens: achievements you unlocked while it was closed", value: n.missed !== false },
      head("Style"),
      { type: "custom", id: "popupStyle", label: "Popup style", sub: "Your look picks one by default" },
      { type: "custom", id: "xboxColor", label: "Xbox accent colour", sub: "Xbox One circle and Xbox Series disc" },
      { type: "toggle", path: "notify.gamerscore", label: "Show Gamerscore", sub: "Xbox styles. Based on rarity: 5G for common up to 100G for ultra rare.", value: n.gamerscore },
      { type: "toggle", path: "notify.show_rarity", label: "Show the rarity", sub: `Like "Ultra rare achievement unlocked". The names are in <a href="#/settings/difficulty">Difficulty & time</a>.`, value: !!n.show_rarity },
      head("Sounds"),
      { type: "custom", id: "sounds", label: "Sound per tier", sub: "The built-in chime, your own file or Steam's own sound" },
      { type: "range", path: "notify.volume", label: "Volume", value: n.volume, min: 0, max: 1, step: .05, fmt: pct },
      head("Placement"),
      { type: "select", path: "notify.position", label: "Position", value: n.position, options: [["default", "Style default"], ["top-left", "Top left"], ["top-center", "Top center"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-center", "Bottom center"], ["bottom-right", "Bottom right"]] },
      { type: "number", path: "notify.monitor", label: "Monitor", sub: "0 is your main screen", value: n.monitor, min: 0, max: 8, step: 1 },
      { type: "range", path: "notify.scale", label: "Size", value: n.scale, min: .6, max: 1.6, step: .05, fmt: x },
      { type: "number", path: "notify.duration", label: "Show for", sub: "Seconds", value: n.duration, min: 2, max: 20, step: 1 },
      head("On your stream"),
      { type: "toggle", path: "stream.enabled", label: "Popups in OBS", sub: "A see-through page with only your achievement popups, for a browser source", value: !!st.enabled },
      { type: "custom", id: "stream", label: "Browser source" },
      { type: "select", path: "stream.position", label: "Position on your stream", value: st.position || "default", options: [["default", "Same as on your screen"], ["top-left", "Top left"], ["top-center", "Top center"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-center", "Bottom center"], ["bottom-right", "Bottom right"]] },
      { type: "range", path: "stream.scale", label: "Size on your stream", value: st.scale || 1, min: .5, max: 3, step: .05, fmt: x },
      { type: "toggle", path: "stream.sound", label: "Sound from the browser source", sub: "Leave this off when OBS records your desktop sound, or your viewers hear it twice", value: !!st.sound },
      head("Popup tiers"),
      { type: "number", path: "notify.gold_below", label: "PlayStation Gold", sub: "Below this % of players. 100% of a game is Platinum.", value: n.gold_below, min: 0, max: 100, step: .5 },
      { type: "number", path: "notify.silver_below", label: "PlayStation Silver", sub: "Below this % of players. Everything else is Bronze.", value: n.silver_below, min: 0, max: 100, step: .5 },
      { type: "number", path: "notify.rare_below", label: "Rare (Xbox and Steam styles)", sub: "Below this % of players", value: n.rare_below, min: 0, max: 100, step: .5 },
      head("Advanced"),
      { type: "number", path: "notify.poll_seconds", label: "Backup check", sub: "Seconds between extra checks while you play", value: n.poll_seconds, min: 10, max: 300, step: 5 },
      { type: "custom", id: "notifierStatus", label: "Status" },
    ] },
    { id: "companion", group: "While you play", title: "In-game companion", lead: "Map, checklist, guides and notes for the game you're playing. Over the game it only shows for borderless and windowed games.", rows: [
      { type: "select", path: "companion.mode", label: "Where it opens", sub: "Auto: a window on your second monitor, or the overlay if you have one. The overlay is like Steam's: your game goes dark, with a bar and windows you can move.",
        value: cp.mode || "auto", options: [["auto", "Auto"], ["window", "Window on another monitor"], ["overlay", "Overlay over the game"], ["panel", "Panel at the side of the game"]] },
      { type: "key", id: "companion", label: "Hotkey", sub: "Opens and closes it from anywhere, also in a game. With a controller it's the home button (Settings › Controller)." },
      { type: "toggle", path: "companion.auto_open", label: "Open when a game starts", sub: "Opens on your other monitor without taking focus. With one monitor you get a notification with the hotkey instead.",
        value: !!cp.auto_open },
      { type: "toggle", path: "companion.auto_close", label: "Close when the game closes", sub: "Stays open if you opened it without a game running.", value: cp.auto_close !== false },
      head("Layout"),
      { type: "custom", id: "cpTabs", label: "Tabs", sub: "Drag them into your order, or hide the ones you don't use." },
      head("Side panel"),
      { type: "custom", id: "cpPlace", label: "Place", sub: "The overlay and the window on another monitor stay how you left them." },
      { type: "range", path: "companion.width", label: "Width", sub: "Part of the screen", value: cp.width ?? 33, min: 20, max: 70, step: 1, fmt: v => v + "%" },
      { type: "range", path: "companion.height", label: "Height", value: cp.height ?? 100, min: 40, max: 100, step: 5, fmt: v => v + "%" },
      { type: "range", path: "companion.opacity", label: "Opacity", sub: "Lower lets your game shine through the panel", value: cp.opacity ?? 100, min: 40, max: 100, step: 5, fmt: v => v + "%" },
      { type: "toggle", path: "companion.solid", label: "Solid under your mouse", sub: "Fully visible while you use it", value: cp.solid !== false },
      { type: "buttons", label: "Try the companion", buttons: [["Open the companion", () => P.settingsApi.openCompanion()]] },
      { type: "head", label: "Runs" },
      { type: "custom", id: "cpRuns", label: "Your runs", sub: "Run timers with splits, per game. They show in the Counters tab." },
    ] },
    { id: "controller", group: "While you play", title: "Controller", lead: "Use Popped with a controller: every page, menu and dialog. Xbox, PlayStation and Switch Pro controllers work right away.", rows: [
      { type: "toggle", path: "pad.enabled", label: "Use a controller in Popped", value: s.pad?.enabled !== false },
      { type: "custom", id: "padStatus", label: "Connected" },
      { type: "select", path: "pad.symbols", label: "Button symbols", sub: "Through Steam every controller looks like an Xbox one, so pick yours here", value: s.pad?.symbols || "auto",
        options: [["auto", "Match my controller"], ["xbox", "Xbox"], ["ps", "PlayStation"], ["nintendo", "Nintendo"]] },
      { type: "head", label: "While you play" },
      { type: "custom", id: "padCombo", label: "Open the companion", sub: "During a game, press the home button (Xbox or PS) to open or close it. Or choose 2 to 4 buttons to hold together, your game gets those presses too." },
      { type: "custom", id: "padHome", label: "Does something else open too?", sub: "Steam and Windows can use the home button for their own overlays." },
      { type: "head", label: "Any other controller" },
      { type: "custom", id: "padSteam", label: "Through Steam", sub: "Steam Input makes almost every controller work, with your own button layout. Add Popped to Steam once and start it from there." },
    ] },
    { id: "discord", group: "While you play", title: "Discord", lead: "Show the game you're hunting and your progress on your Discord profile. Popped only talks to the Discord app on this PC.", rows: [
      { type: "toggle", path: "discord.enabled", label: "Discord status", sub: "While you play and Popped and Discord are open", value: !!dc.enabled },
      { type: "text", path: "discord.client_id", label: "Discord application ID", sub: "Make a free application at discord.com/developers/applications, name it Popped and paste its Application ID here",
        value: dc.client_id || "", placeholder: "1234567890123456789" },
      head("What it shows"),
      { type: "custom", id: "discordText", label: "Text", sub: "Write your own lines, or leave them empty for Popped's own. A part between · with nothing to show is left out." },
      { type: "toggle", path: "discord.show_progress", label: "Your progress", sub: "41/63 (65%), in Popped's own second line", value: dc.show_progress !== false },
      { type: "toggle", path: "discord.show_goal", label: "Your session goal", sub: "goal 2/3, in Popped's own second line", value: dc.show_goal !== false },
      { type: "toggle", path: "discord.show_button", label: "\"View on Steam\" button", sub: "Friends can open the game's store page", value: dc.show_button !== false },
      { type: "buttons", label: "Sharp game icons", sub: s.sgdb_set ? "On: square icons from SteamGridDB" : "Steam's icons are small and look blurry on Discord. A free SteamGridDB key gives you sharp icons.",
        buttons: [[s.sgdb_set ? "Change key" : "Add a SteamGridDB key", () => P.go("settings/data")]] },
      head("Check it"),
      { type: "custom", id: "discordStatus", label: "Status" },
      { type: "buttons", label: "Try it", sub: "Shows a test status on your profile for 20 seconds", buttons: [["Send a test status", () => P.settingsApi.discordTest()]] },
    ] },

    /* ---------------- Friends & alerts ---------------- */
    { id: "friends", group: "Friends & alerts", title: "Friends", rows: [
      { type: "toggle", path: "friends.enabled", label: "Compare with friends", value: s.friends.enabled },
      { type: "number", path: "friends.max_friends", label: "Friends to compare", sub: "Most recently online first", value: s.friends.max_friends, min: 1, max: 300, step: 1 },
      { type: "number", path: "friends.max_shared_games", label: "Shared games per friend", sub: "More is more accurate, but slower", value: s.friends.max_shared_games, min: 5, max: 500, step: 5 },
    ] },
    { id: "alerts", group: "Friends & alerts", title: "Alerts", lead: "What you haven't seen yet also waits at the bell in the top bar.", rows: [
      { type: "toggle", path: "quiet", label: "Quiet mode", sub: "Only achievement popups. No notifications, messages or celebrations, and the companion doesn't open by itself. Also in the tray menu.", value: !!s.quiet },
      head("What you get"),
      alert("sales", "Wishlist sales", "A game on your wishlist goes on sale"),
      alert("friends", "Friends", "A friend 100%s a game you both own, or passes you in one"),
      alert("challenges", "Friend challenges", "Last week's results on Monday, and when someone wins a race to 100%"),
      alert("unobtainable", "Achievements that can't be unlocked any more", "Steam Hunters marks an achievement you still need in a game you're hunting"),
      alert("added", "New achievements in finished games", "A game you have at 100% gets new ones"),
      alert("patches", "Game updates", "Patch notes for the games you track, or the ones you pick"),
      alert("events", "In-game events", "An event starts in a game you're hunting, or ends while you still need its achievements"),
      alert("bells", "Steam sales", "The sales and fests you picked with the bell in the calendar"),
      alert("deadlines", "Deadline reminders", "Before and on the day of your deadline"),
      alert("streak", "Streak reminder", "In the evening, when your streak would end today"),
      { type: "select", path: "alerts.streak_time", label: "Remind me at", sub: "For the streak reminder", value: al.streak_time || "20:00",
        options: ["18:00", "19:00", "20:00", "21:00", "22:00", "23:00"].map(t => [t, t]) },
      head("Quiet hours"),
      { type: "custom", id: "quietHours", label: "Quiet hours", sub: "No Windows notifications between these times. Achievement popups still show." },
      { type: "toggle", path: "alert_rules.playing", label: "Wait while you play", sub: "Notifications wait until you close your game", value: !!s.alert_rules?.playing },
      { type: "toggle", path: "alert_rules.later", label: "Tell me afterwards", sub: "One notification with what you missed. Without it, you only see them at the bell in Popped.", value: s.alert_rules?.later !== false },
      head("Sound"),
      { type: "custom", id: "alertSound", label: "Notification sound", sub: "Your own sound is as loud as your achievement popups." },
      head("Check it"),
      { type: "buttons", label: "Try it", buttons: [["Send a test notification", () => P.settingsApi.testAlert()]] },
      { type: "custom", id: "alertHistory", label: "Recent alerts" },
    ] },

    /* ---------------- Data ---------------- */
    { id: "data", group: "Data", title: "Refresh & art", rows: [
      { type: "toggle", path: "auto_refresh", label: "Refresh automatically", sub: "When Popped opens and after you close a game", value: s.auto_refresh },
      { type: "buttons", label: "Refresh now", sub: `Last synced ${S.refreshed_at ? P.ago(S.refreshed_at) : "never"}. A full refresh downloads everything again.`,
        buttons: [["Refresh", () => P.actions.refresh(false), "primary"], ["Full refresh", () => P.actions.refresh(true)]] },
      head("Steam Hunters"),
      { type: "toggle", path: "steamhunters", label: "Use Steam Hunters", sub: `Times to 100%, achievements that can't be unlocked any more, hunter numbers in the store and on profiles. From <a href="https://steamhunters.com/">steamhunters.com</a>, which gets the IDs of the games it's asked about.`, value: s.steamhunters !== false },
      head("Art"),
      { type: "secret", path: "sgdb_key", label: "SteamGridDB API key", sub: `Optional: fills in art Steam doesn't have and gives sharp icons for Discord. Get one for free at <a href="https://www.steamgriddb.com/profile/preferences/api">steamgriddb.com › Preferences › API</a>. It's only saved on this PC.`, set: s.sgdb_set },
      { type: "buttons", label: "Update art", sub: "Gets the icons, covers, backgrounds and logos for every game again", buttons: [["Update art", () => P.actions.refreshArt()]] },
      head("Video guides"),
      { type: "secret", path: "yt_key", label: "YouTube API key", sub: `Optional: shows guide videos inside Popped and plays them in YouTube's own player. Without it, Popped opens YouTube's search in your browser. Get one for free at <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">Google Cloud › YouTube Data API v3</a> (enable it, then Credentials › Create API key). That's about 95 searches a day. It's only saved on this PC.<br>Video search uses YouTube API Services: by adding a key you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>, and the <a href="https://policies.google.com/privacy">Google Privacy Policy</a> applies.`, set: s.yt_set },
    ] },
    { id: "updates", group: "Data", title: "Updates", lead: S.installed ? "" : "You're running Popped from source. Updates only work for installed copies. New versions are on GitHub.", rows: [
      ...(S.installed ? [{ type: "select", label: "When there's a new version", sub: "Popped checks for updates when it starts and once a day", path: "update_mode", value: s.update_mode || "ask",
        options: [["ask", "Show what's new and ask me first"], ["auto", "Update automatically when I quit Popped"]] },
        { type: "select", label: "Release channel", sub: "Beta gets the next version early, so you can try new things and report problems. Betas can have bugs, but Popped always saves a restore point first. When you switch back to Stable, you keep the beta until the next stable version is out.", path: "update_channel", value: s.update_channel || "stable",
          options: [["stable", "Stable"], ["beta", "Beta"]],
          changed: async v => { await P.saveNow({ update_channel: v }); const st = await P.checkForUpdates(); if (P._updDraw) P._updDraw(st); } }] : []),
      { type: "custom", id: "updateStatus", label: "Version", sub: "Check now to see the newest version and what changed" },
      head("Restore points"),
      { type: "custom", id: "restorePoints", label: "Restore points", sub: `Popped saves your data before every update and keeps the last 5. Art and other caches aren't included.` },
    ] },
    { id: "backup", group: "Data", title: "Backup & export", lead: "Everything in one file: settings, notes, plans, goals, your own sounds and maps, play sessions, your library and every account. API keys are never included, and art is downloaded again.", rows: [
      { type: "custom", id: "backup", label: "Back up", sub: "Keep it somewhere safe, or take it to another PC" },
      { type: "buttons", label: "Restore", sub: "You see what's in the file first. Your current data is kept as a restore point (Settings › Updates).", buttons: [["Choose a backup…", () => P.chooseBackup()]] },
      head("Automatic"),
      { type: "custom", id: "backupAuto", label: "Back up every week", sub: "To a folder you pick, like your OneDrive or a USB drive. Keeps the last 5." },
      head("Export"),
      { type: "custom", id: "export", label: "Use your data somewhere else", sub: "CSV opens in Excel and Google Sheets, JSON is for scripts. Popped can't read these back: use a backup for that." },
    ] },
  ];
};
/* Helpers for the custom settings rows. */
P.settingsApi = {
  async resetKeys() {
    if (!await P.confirmAsk("Reset all shortcuts?", `<p>Every shortcut gets its normal key back, and the keys you set are gone.</p>`, "Reset all")) return;
    P.resetKeys(); P.emit("keys");
  },
  saveSecret: async (path, v) => {
    if (!v.trim()) return;
    await P.saveNow({ [path]: v.trim() }); P.toast("Key saved");
    if (path === "sgdb_key" && S.has_data) P.actions.refreshArt();
    if (path === "yt_key") P.invalidate();
    if (path === "ra_key") P.settingsApi.retroStart();
  },
  /* RetroAchievements: loads your games once both the name and the key are there. */
  retroStart: async () => { if (P.retroOn()) await api.retro_refresh(); P.emit("retro"); },
  setPopupStyle: async style => { P.setSetting("notify.style", style); },  // No preview on change: each tier has a Test button.
  testPopup: tier => api.preview_notification(S.settings.notify.style, tier),
  hiddenGames: () => api.hidden_games(),
  unhide: appid => P.actions.hide(appid, false),
  notifierStatus: () => api.notifier_status(),
  setStartup: async on => { const r = await api.set_startup(on); P.toast(r.ok ? (on ? "Popped will now start with Windows" : "Popped won't start with Windows anymore") : r.message); },
  discordTest: async () => { const r = await api.discord_test(); P.toast(r.message); },
  testAlert: async () => { const r = await api.test_alert(); if (!r.ok) P.toast(r.message); },
  alerts: () => api.alerts(),
  addAccount: profile => api.add_account(profile),
  openCompanion: async appid => { const r = await api.companion("show", appid || null); if (!r.ok) P.toast(r.message); },
  saveShowcases: (order, fav) => api.save_showcases(order, fav),
  switchAccount: id => api.switch_account(id),
  removeAccount: id => api.remove_account(id),
  soundStatus: () => api.sound_status(),
  /* Your own app icon: the file goes to Python as base64. */
  setAppIcon: file => new Promise(res => {
    const r = new FileReader();
    r.onload = async () => {
      const out = await api.set_app_icon(file.name, String(r.result).split(",")[1] || "");
      if (out.ok) { S.icon = out; P.setFavicon(); }
      P.toast(out.ok ? "Icon changed" : out.message); res(out);
    };
    r.readAsDataURL(file);
  }),
  clearAppIcon: async () => { const out = await api.clear_app_icon(); S.icon = out; P.setFavicon(); P.toast("Using Popped's own icon again"); return out; },
  updateStatus: () => api.update_status(),
  checkUpdates: () => P.checkForUpdates(),
  restorePoints: () => api.update_restore_points(),
  makeRestorePoint: () => api.update_snapshot(),
  makeShortcuts: async () => { const r = await api.make_shortcuts(); P.toast(r.message); if (r.ok) S.icon = await api.app_icon(); return r; },
  /* Read a picked file and send it to Python, which saves it in data/sounds. */
  setSound: (style, tier, file) => new Promise(res => {
    const r = new FileReader();
    r.onload = async () => {
      const b64 = String(r.result).split(",")[1] || "";
      const out = await api.set_sound(style, tier, file.name, b64);
      P.toast(out.ok ? "Sound saved" : out.message); res(out);
    };
    r.readAsDataURL(file);
  }),
  clearSound: async (style, tier) => { await api.clear_sound(style, tier); P.toast("Using the built-in sound again"); },
  useSteamSound: async style => { const r = await api.use_steam_sound(style, null); P.toast(r.ok ? "Using Steam's own achievement sound" : r.message); return r; },
  setMenuSound: (kind, file) => new Promise(res => {
    const r = new FileReader();
    r.onload = async () => {
      const out = await api.set_menu_sound(kind, file.name, String(r.result).split(",")[1] || "");
      if (!out.ok) P.toast(out.message);
      res(out);
    };
    r.readAsDataURL(file);
  }),
  soundsHelp: `Name your files bronze, silver, gold, platinum (PlayStation styles) or normal, rare, complete (Xbox and Steam styles) as .mp3, .wav or .ogg and put them in data\\sounds\\&lt;style&gt;\\ (like data\\sounds\\ps5\\gold.mp3), or in data\\sounds\\ for every style.`,
};

/* =================================================================== *
 *  Boot
 * =================================================================== */
/* Startup snapshot: Home as you last saw it is shown right away while Python is starting.
   The live Home replaces it a moment later. */
const SNAP_KEY = "popped.snapshot.v2";
P.saveSnapshot = () => {
  try {
    if (P.route.name !== "home" || !S.has_data || !S.settings.look || !LOOK?.snapshot || bootingFromSnap || switching) return;
    const html = LOOK.snapshot();
    if (html) localStorage.setItem(SNAP_KEY, JSON.stringify({ look: LOOK.id, settings: S.settings, player: S.player, html, at: Date.now() }));
  } catch (e) { /* Storage full or unavailable: skip the snapshot. */ }
};
function readSnapshot() {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP_KEY) || "null");
    return s && s.html && Date.now() - s.at < 30 * 86400 * 1000 ? s : null;
  } catch (e) { return null; }
}
let bootingFromSnap = false;
window.addEventListener("beforeunload", () => P.saveSnapshot());
P.on("homeDrawn", () => setTimeout(() => P.saveSnapshot(), 4000));
(async function boot() {
  if (window.POPPED_NO_BOOT) return;   // The in-game companion uses the core without a look.
  // The look needs the scripts after this one too (keys, tour, ...).
  if (document.readyState === "loading") await new Promise(r => document.addEventListener("DOMContentLoaded", r, { once: true }));
  if (window.popRetrying) return;      // A script is missing: the page loads again.

  // "When Popped opens" (Settings › Look & window).
  const startOn = () => {
    const start = P.kept("popped.startPage", "home"), page = start === "last" ? P.kept("popped.lastPage") : "#/" + start;
    if (!location.hash && page !== "#/home" && /^#\/[a-z]+(\/|$)/.test(page)) history.replaceState(null, "", page);
  };
  startOn();
  const snap = (location.hash || "#/home").startsWith("#/home") ? readSnapshot() : null;
  const look0 = snap && snap.look === (localStorage.getItem(LOOK_NOW) || snap.look) && P.lookById(snap.look);
  if (look0?.ready) {
    bootingFromSnap = true;
    Object.assign(S, { settings: snap.settings, player: snap.player, has_data: true });
    await loadLook(look0.id);
    await LOOK.mount(P.$("#app")); sessionStorage.removeItem("popped.retry");
    if (LOOK.showSnapshot) LOOK.showSnapshot(snap.html);   // Last session's Home, right away.
    await loadBootstrap();                                  // Then the live data.
    bootingFromSnap = false;
    if (P.lookNow()?.id !== look0.id) { reloadForLook(); return; }
    if (S.viewChanged) { location.reload(); return; }       // The look already read the old ones.
    P.emit("booted");
    await onRoute();
    poll();
    updWatch();
    return;
  }
  await loadBootstrap();
  startOn();   // Again: now the settings are here.
  const look = P.lookNow();
  if (!look || !look.ready) { P.showPicker({ firstRun: true }); return; }
  await loadLook(look.id);
  await LOOK.mount(P.$("#app")); sessionStorage.removeItem("popped.retry");
  P.emit("booted");
  await onRoute();
  poll();
  updWatch();
})().catch(e => {
  if (!LOOK && !window.popRetrying) window.popFail?.();   // Nothing on screen yet.
  throw e;
});
})();
