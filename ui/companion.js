/* In-game companion: Map, Checklist, Guides and Notes for the game you're playing.
 * Runs in its own window, as a panel over the game or as an overlay (companion-overlay.js). */
"use strict";
(function () {
const P = window.Popped, api = P.api, $ = P.$, $$ = P.$$, esc = P.esc;
const I = {
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg>',
};
const st = { appid: 0, game: null, g: null, tab: localStorage.getItem("cp.tab") || "map", mapUrl: "", reader: null, session: null };

/* ---------------- shell ---------------- */
/* The overlay's layout, or null: one page at a time, with tabs. */
let lay = null;
const bodyOf = page => lay ? lay.body(page) : $("#cpBody");
const showing = page => lay ? lay.has(page) : st.tab === page;
function openPage(page) {
  if (lay) { const was = lay.has(page); lay.open(page); if (was) drawPage(page); return; }
  st.tab = page; P.keep("cp.tab", page); draw();
}
function shell(shape) {
  if (shape === "overlay") {
    lay = P.companionLayout({ names: TABS, draw: page => drawPage(page), hide: () => api.companion("hide") });
    document.documentElement.classList.add("ov");
    lay.mount();
    $("#cpClose").onclick = lay.hide;
    return wirePick();
  }
  $("#cp").innerHTML = `<header class="cp-head"><div class="cp-game" id="cpGame"><b>Popped companion</b><span>Start a game, or pick one</span></div>
      <select class="cp-pick" id="cpPick" title="Show another game"></select>
      <button class="cp-ico" id="cpClose" title="Hide">${I.x}</button></header>
    <div class="cp-sess" id="cpSess" hidden></div>
    <nav class="cp-tabs"></nav>
    <main class="cp-body" id="cpBody"></main>`;
  tabs();
  /* See-through: solid while your mouse is on it. */
  document.documentElement.onmouseenter = () => { if (st.settings?.opacity < 100) api.companion("over"); };
  document.documentElement.onmouseleave = () => { if (st.settings?.opacity < 100) api.companion("out"); };
  $("#cpClose").onclick = () => api.companion("hide");
  wirePick();
}
function wirePick() {
  $("#cpPick").onchange = async e => {
    const v = e.target.value;
    if (v === "run") { const s = await api.companion_state(null); await load(s.appid || 0, false); fillPicker(); }
    else if (+v) { await load(+v, true); fillPicker(); }
  };
}
/* Your tabs, in your order. True: the open tab changed. */
const TABS = { over: "Overview", map: "Map", check: "Checklist", guides: "Guides", mine: "Your guide", notes: "Notes", counters: "Counters" };
function tabs() {
  const s = st.settings || {}, list = (s.tabs || Object.keys(TABS)).filter(k => TABS[k] && k !== "over" && !(s.tabs_off || []).includes(k));
  if (lay) { lay.tabs(list); return false; }
  const nav = $(".cp-tabs"), now = list.join();
  if (nav.dataset.now !== now) {
    nav.dataset.now = now; nav.hidden = list.length < 2;
    nav.innerHTML = list.map(k => `<button data-tab="${k}">${TABS[k]}</button>`).join("");
    $$("[data-tab]").forEach(b => b.onclick = () => { st.tab = b.dataset.tab; P.keep("cp.tab", st.tab); st.reader = null; draw(); });
  }
  if (list.includes(st.tab)) return false;
  st.tab = list[0]; st.reader = null;
  return true;
}
async function fillPicker() {
  const L = await P.data.lib().catch(() => null);
  if (!L) return;
  const recent = [...L.games].filter(g => g.last_played).sort((a, b) => b.last_played - a.last_played).slice(0, 25);
  const ids = new Set(recent.map(g => g.appid));
  const rest = L.games.filter(g => !ids.has(g.appid)).sort((a, b) => a.name.localeCompare(b.name));
  const opt = g => `<option value="${g.appid}" ${g.appid === st.appid ? "selected" : ""}>${esc(g.name)}</option>`;
  $("#cpPick").innerHTML = `<option value="">Other game…</option>${st.pinned ? `<option value="run">Follow the running game</option>` : ""}
    <optgroup label="Recently played">${recent.map(opt).join("")}</optgroup><optgroup label="All games">${rest.map(opt).join("")}</optgroup>`;
}

/* With a controller (core/pad.js): B hides the companion, LB and RB change tabs. */
P.padHelp = {
  extra: ".cp-item",   // Rows to go through, there's nothing to choose on them.
  wake: () => lay?.wake(),
  first: () => lay ? lay.first() : $("#cpBody button, #cpBody a, #cpBody input"),
  tabs: () => lay ? lay.buttons() : $$(".cp-tabs button"),
  back: () => { const b = !lay || lay.front() === "guides" ? $("#cpBack") : null; if (b) b.click(); else api.companion("hide"); return true; },
  hints: () => [["lb", ["rb"], lay ? "Pages" : "Tabs"]],
};

/* ---------------- state ---------------- */
async function load(appid, pinned) {
  st.appid = appid; st.pinned = !!pinned; st.reader = null; st.mapUrl = "";
  const s = await api.companion_state(appid);
  if (st.appid !== appid) return;   // You picked another game meanwhile.
  st.game = s.game; st.settings = s.settings; tabs(); closeTitle(); P.artBase = s.art_base || P.artBase; P.ownArt = s.own_art || {};
  const g = s.known ? await api.game(appid) : null;
  if (st.appid !== appid) return;
  st.g = g;
  head(s); draw();
}
function head(s) {
  const g = st.game;
  $("#cpGame").innerHTML = g ? `<b>${esc(g.name)}</b><span>${g.total_ach ? `${g.unlocked} / ${g.total_ach} achievements · ${Math.floor(g.pct)}%` : "No achievements"}${g.est_left_h != null && !g.done ? ` · ≈ ${P.hrs(g.est_left_h)} left` : ""}</span>
      ${g.total_ach ? `<div class="cp-bar"><i style="width:${g.pct}%"></i></div>` : ""}` : `<b>${lay ? "No game" : "Popped companion"}</b><span>Start a game, or pick one</span>`;
  const sess = s.session && s.session.appid === st.appid && s.session.active ? s.session : null;
  st.session = sess;
  const el = $("#cpSess");
  el.hidden = !sess;
  if (sess) {
    const goal = sess.goal || [], done = goal.filter(x => x.done).length;
    el.innerHTML = `<span class="cp-live"></span><b data-clock="${sess.start}">${P.clock(Date.now() / 1000 - sess.start)}</b><span>${P.plural(sess.events.length, "unlock")} this session</span>${goal.length ? `<span class="cp-goal ${done === goal.length ? "done" : ""}">${I.flag}Goal ${done}/${goal.length}</span>` : ""}`;
  }
  mark();
}
const mark = () => lay ? lay.mark() : $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
setInterval(() => { const c = $("[data-clock]"); if (c) c.textContent = P.clock(Date.now() / 1000 - +c.dataset.clock); }, 1000);
let lastUnlocks = -1, lastProg = null, lastReq = null, lastRun = null;
async function poll() {
  try {
    const was = st.appid, s = await api.companion_state(st.pinned ? was : null);
    if (st.appid !== was) throw 0;   // You picked another game meanwhile: ask again.
    const req = s.req || [0, 0], newReq = lastReq != null && req[0] !== lastReq;
    const newGame = lastRun != null && s.running && s.running !== lastRun;   // A game just started, follow it.
    lastReq = req[0]; lastRun = s.running || 0;
    if (newReq && req[1]) { await load(req[1], true); fillPicker(); }
    else if (newGame && s.running !== st.appid) { await load(s.running, false); fillPicker(); }
    else if (!st.pinned && s.appid && s.appid !== st.appid) { await load(s.appid, false); fillPicker(); }
    else {
      st.game = s.game || st.game;
      const n = s.session?.events?.length ?? -1;
      let redraw = false;
      const pv = s.prog_v || 0;   // Your stats changed, refresh the checklist.
      if (st.appid && ((n !== lastUnlocks && n > 0) || (lastProg != null && pv !== lastProg))) {
        const g = await api.game(was).catch(() => st.g);
        if (st.appid !== was) throw 0;
        st.g = g;
        redraw = true;
      }
      lastUnlocks = n; lastProg = pv;
      st.settings = s.settings; closeTitle();
      if (tabs()) draw();
      head(s);   // Also reads the session.
      if (redraw) ["over", "check"].filter(showing).forEach(drawPage);
    }
  } catch { /* Popped is restarting. */ }
  setTimeout(poll, 3000);
}

/* ---------------- tabs ---------------- */
function draw() {
  mark();
  if (lay) lay.pages().forEach(drawPage); else drawPage(st.tab);
}
function drawPage(page) {
  const body = bodyOf(page);
  if (!body) return;
  if (!st.appid) { body.innerHTML = `<div class="cp-empty">No game is running. Start one in Steam or pick a game ${lay ? "in the bar" : "above"}.</div>`; return; }
  ({ over: drawOver, map: drawMap, check: drawCheck, guides: drawGuides, mine: drawMine, notes: drawNotes, counters: drawCounters })[page](body);
}

/* Overview (overlay only): your progress, this session and what's next. */
function drawOver(body) {
  const s = st.session, g = st.game, hero = P.artSrc({ appid: st.appid, name: g?.name || "" }, "header")[0];
  const top = `<div class="ov-game">${hero ? `<img src="${esc(hero)}" alt="" onerror="this.remove()">` : ""}<b>${esc(g?.name || "")}</b>
      ${g?.total_ach ? `<span>${g.unlocked} of ${g.total_ach} achievements · ${Math.floor(g.pct)}%</span><div class="cp-bar"><i style="width:${g.pct}%"></i></div>` : `<span>This game has no achievements.</span>`}</div>`;
  if (!st.g) { body.innerHTML = top; return; }
  const c = checks(), got = (s?.events || []).map(e => e.api).reverse();
  body.innerHTML = `${top}
    ${s ? `<section class="cp-sec"><h3>This session <span>${P.plural(got.length, "unlock")}</span></h3>${got.map(a => c.row(a, null, false)).join("") || `<div class="cp-dim">Nothing unlocked yet.</div>`}</section>` : ""}
    ${c.goal.length ? `<section class="cp-sec"><h3>${I.flag}Session goal</h3>${c.goal.map(a => c.row(a)).join("")}</section>` : ""}
    <section class="cp-sec"><h3>Up next</h3>${c.left.slice(0, 5).map(a => c.row(a)).join("") || `<div class="cp-empty">Everything's unlocked.</div>`}</section>`;
}

/* Map Genie maps are shown with their own embed. Every other map site opens in your browser. */
function embedUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return "";
    /* Only /<game>/maps/<map> pages, and rdr2map.com (Map Genie's RDR2 site). */
    const mg = /^(www\.)?mapgenie\.io$/.test(u.hostname) && /\/maps\/[^/]+/.test(u.pathname);
    if (!mg && !/^(www\.)?rdr2map\.com$/.test(u.hostname)) return "";
    u.searchParams.set("embed", "light");
    return u.href;
  } catch { return ""; }
}

/* Map: a saved Map Genie map, your own pin map and links to map sites. */
async function drawMap(body) {
  body.innerHTML = `<div class="cp-dim">Loading…</div>`;
  const appid = st.appid, r = await api.find_maps(appid).catch(() => ({ links: [], name: "" }));
  if (!body.isConnected || !showing("map") || st.appid !== appid) return;
  const saved = r.chosen?.url ? r.chosen : null;
  const emb = saved ? embedUrl(saved.url) : "";
  const view = emb && r.pinmap ? (localStorage.getItem("cp.mapview." + st.appid) || "embed") : emb ? "embed" : "pins";
  const links = `<div class="cp-maplinks">
      ${emb && r.pinmap ? `<span class="cp-seg"><button data-mv="embed" class="${view === "embed" ? "on" : ""}">${esc(saved.title || "Map")}</button><button data-mv="pins" class="${view === "pins" ? "on" : ""}">Your pins</button></span>` : ""}
      ${saved ? `<a class="${emb ? "cp-link" : "cp-btn"}" href="${esc(saved.url)}" title="${esc(saved.url)}">${emb ? "Open in your browser" : esc(saved.title || "Your map")} ${I.ext}</a><button class="cp-link" id="cpMapEdit">Change link</button>`
        : `<button class="cp-link" id="cpMapEdit">Save a map link</button>`}
      <span class="cp-dim">Find one:</span>${(r.links || []).map(l => `<a class="cp-link" href="${esc(l.url)}">${esc(l.label)} ${I.ext}</a>`).join("")}</div>`;
  if (emb && view === "embed") {
    body.innerHTML = `${links}<iframe class="cp-embed" src="${esc(emb)}" title="${esc(saved.title || "Map")}" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen"></iframe>
      <div class="cp-dim small">Map by Map Genie, shown with their embed.${r.pinmap ? "" : ` <button class="cp-link" id="cpMakeMap">Make your own pin map instead</button>`}</div>`;
    const mk = $("#cpMakeMap"); if (mk) mk.onclick = () => pickImage(() => { P.keep("cp.mapview." + st.appid, "pins"); drawMap(body); });
  } else if (r.pinmap) {
    body.innerHTML = `${links}<div class="cp-pinmap" id="cpPinmap"></div>`;
    drawPinMap($("#cpPinmap"), r.pinmap);
  } else {
    body.innerHTML = `${links}<div class="cp-empty">${saved ? `Your map for ${esc(r.name || "this game")} opens in your browser.<br>${notEmbedWhy(saved.url)}` : `Save a Map Genie map to show it here. Maps from other sites open in your browser.`}<br><br>
      <button class="cp-btn" id="cpMakeMap">${I.pin}Make your own map</button><p class="cp-dim">Pick a map image, place pins and link them to achievements.</p></div>`;
    $("#cpMakeMap").onclick = () => pickImage(() => drawMap(body));
  }
  body.querySelectorAll("[data-mv]").forEach(btn => btn.onclick = () => { P.keep("cp.mapview." + st.appid, btn.dataset.mv); drawMap(body); });
  $("#cpMapEdit").onclick = () => editMapLink(saved, () => drawMap(body));
}

/* Why a saved link can't show here. */
function notEmbedWhy(url) {
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* Not a URL. */ }
  if (host === "mapgenie.io") return `<span class="cp-dim">To show it here, open one of the game's maps on Map Genie and save that link (it has /maps/ in it).</span>`;
  return `<span class="cp-dim">Only Map Genie maps can show in the companion. Use Change link to save a Map Genie map instead.</span>`;
}

/* The windows below save for the game they were opened for, also when another one starts meanwhile. */
function editMapLink(saved, done) {
  const appid = st.appid;
  const ov = P.overlay(`<div class="cp-pinedit"><h3>Map link</h3><p class="cp-dim">Paste the link of the map you use. Map Genie maps show in the companion, other sites open in your browser.</p>
    <label>Address<input class="cp-input" id="mlU" placeholder="https://…" value="${esc(saved?.url || "")}" spellcheck="false"></label>
    <label>Name<input class="cp-input" id="mlN" placeholder="Map" value="${esc(saved?.title || "")}"></label>
    <div class="cp-acts">${saved ? `<button class="cp-link" id="mlDel">Remove link</button>` : ""}<span></span><button class="cp-btn" id="mlOk">Save</button></div></div>`, "cp-ov");
  if (saved) $("#mlDel", ov).onclick = async () => { await api.set_map(appid, null); P.closeOverlay(); done(); };
  $("#mlOk", ov).onclick = async () => {
    const url = $("#mlU", ov).value.trim();
    if (!/^https:\/\/[^\s/]+\.\S+$/.test(url)) { P.toast("Paste a link that starts with https://"); return; }
    let title = $("#mlN", ov).value.trim();
    if (!title) try { title = new URL(url).hostname.replace(/^www\./, ""); } catch { title = "Map"; }
    await api.set_map(appid, { source: "link", url, title });
    P.closeOverlay(); done();
  };
  $("#mlU", ov).onkeydown = e => { if (e.key === "Enter") $("#mlOk", ov).click(); };
  $("#mlU", ov).focus();
}
function pickImage(done) {
  const appid = st.appid, inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/png,image/jpeg,image/webp,image/gif";
  inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => { const r = await api.save_map_image(appid, rd.result); if (!r.ok) P.toast(r.message); else done(); };
    rd.readAsDataURL(f);
  };
  inp.click();
}
/* Your own map: wheel to zoom, drag to move, click a pin to tick it, right-click to edit. */
async function drawPinMap(el, pm) {
  if (!pm) {
    el.innerHTML = `<div class="cp-empty">No map image yet.<br><br><button class="cp-btn" id="cpImg">${I.pin}Pick a map image</button></div>`;
    $("#cpImg").onclick = () => pickImage(() => drawMap(bodyOf("map")));
    return;
  }
  const appid = st.appid;
  let markers = pm.markers || [], scale = 1, tx = 0, ty = 0, adding = false;
  const locked = (st.g?.achievements || []).filter(a => !a.achieved);
  el.innerHTML = `<div class="cp-pintools"><button class="cp-btn" id="cpAdd">${I.pin}Add pin</button><span class="cp-dim" id="cpPinInfo">${markers.filter(m => m.done).length} of ${markers.length} pins done</span>
      <button class="cp-link" id="cpNewImg">Change image</button></div>
    <div class="cp-pinview" id="cpView"><div class="cp-pinstage" id="cpStage"><img src="${esc(P.artBase + pm.image_url)}" alt="" draggable="false"><div id="cpPins"></div></div></div>`;
  const view = $("#cpView"), stage = $("#cpStage");
  const apply = () => { stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; };
  const save = () => { api.save_pins(appid, markers); const n = $("#cpPinInfo", el); if (n) n.textContent = `${markers.filter(m => m.done).length} of ${markers.length} pins done`; };
  const pins = () => {
    $("#cpPins", el).innerHTML = markers.map((m, i) => `<button class="cp-pin ${m.done ? "done" : ""}" data-i="${i}" style="left:${m.x * 100}%;top:${m.y * 100}%" title="${esc(m.label || "")}${m.api ? " · " + esc((locked.find(a => a.api === m.api) || st.g?.achievements?.find(a => a.api === m.api) || {}).name || "") : ""}">${I.pin}</button>`).join("");
    $$(".cp-pin", el).forEach(b => {
      b.onclick = e => { e.stopPropagation(); const m = markers[+b.dataset.i]; m.done = !m.done; pins(); save(); };
      b.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); editPin(+b.dataset.i); };
    });
  };
  const editPin = (i, isNew) => {
    const m = markers[i];
    const ov = P.overlay(`<div class="cp-pinedit"><h3>${isNew ? "New pin" : "Pin"}</h3>
      <label>Label<input class="cp-input" id="peL" value="${esc(m.label || "")}" placeholder="[PIN NAME]"></label>
      <label>Achievement<select class="cp-input" id="peA"><option value="">None</option>${(st.g?.achievements || []).map(a => `<option value="${esc(a.api)}" ${a.api === m.api ? "selected" : ""}>${esc(a.name)}${a.achieved ? " (unlocked)" : ""}</option>`).join("")}</select></label>
      <div class="cp-acts"><button class="cp-link" id="peDel">Delete pin</button><span></span><button class="cp-btn" id="peOk">Save</button></div></div>`, "cp-ov");
    $("#peOk", ov).onclick = () => { m.label = $("#peL", ov).value.trim(); m.api = $("#peA", ov).value; P.closeOverlay(); pins(); save(); };
    $("#peDel", ov).onclick = () => { markers.splice(i, 1); P.closeOverlay(); pins(); save(); };
  };
  view.onwheel = e => {
    e.preventDefault();
    const r = view.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = e.deltaY < 0 ? 1.15 : 1 / 1.15, ns = Math.min(8, Math.max(.2, scale * k));
    tx = mx - (mx - tx) * (ns / scale); ty = my - (my - ty) * (ns / scale); scale = ns; apply();
  };
  let drag = null;
  view.onmousedown = e => { if (e.button !== 0 || e.target.closest(".cp-pin")) return; drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; };
  window.onmousemove = e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; tx = drag.tx + dx; ty = drag.ty + dy; apply(); };
  window.onmouseup = e => {
    if (drag && !drag.moved && adding) {
      const img = $("img", stage).getBoundingClientRect();
      const x = (e.clientX - img.left) / img.width, y = (e.clientY - img.top) / img.height;
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) { markers.push({ x, y, label: "", api: "", done: false }); adding = false; $("#cpAdd").classList.remove("on"); pins(); save(); editPin(markers.length - 1, true); }
    }
    drag = null;
  };
  $("#cpAdd").onclick = () => { adding = !adding; $("#cpAdd").classList.toggle("on", adding); view.classList.toggle("adding", adding); };
  $("#cpNewImg").onclick = () => pickImage(() => drawMap(bodyOf("map")));
  $("img", stage).onload = () => { const r = view.getBoundingClientRect(), w = $("img", stage).naturalWidth; scale = Math.min(1, r.width / w); apply(); };
  pins(); apply();
}

/* Your goal and hunt plan, and a row for an achievement in them. */
function checks() {
  const g = st.g;
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const got = new Set([...(st.session?.events || []).map(e => e.api), ...g.achievements.filter(a => a.achieved).map(a => a.api)]);
  const goal = (st.session?.goal || []).map(x => x.api).length ? st.session.goal.map(x => x.api) : (g.session_goal || []);
  const order = P.planOrder(g), left = order.filter(a => !got.has(a));
  const hide = a => a.hidden && !got.has(a.api) && P.state.settings?.hide_spoilers !== false;
  const row = (api, i, strike = true) => { const a = by[api]; if (!a) return ""; const done = got.has(api);
    return `<div class="cp-item ${done && strike ? "done" : ""} ${hide(a) ? "spoiler" : ""}">
      <span class="cp-chk">${done ? I.check : ""}</span><i class="cp-ico2" style="${(done ? a.icon : a.icongray || a.icon) ? `background-image:url('${esc(P.cached(done ? a.icon : a.icongray || a.icon))}')${done ? "" : P.greyIcon(a)}` : ""}"></i>
      <div><b>${i != null ? `<em>${i + 1}.</em> ` : ""}${esc(a.name)}</b><span>${esc(a.desc || "")}</span>${a.prog && !done ? `<span class="cp-prog"><i><b style="width:${P.progPct(a.prog).toFixed(1)}%"></b></i>${P.progText(a.prog)}</span>` : ""}${g.ach_notes?.[api] ? `<span class="cp-note">${esc(g.ach_notes[api])}</span>` : ""}</div><em class="cp-pct">${a.pct ?? "–"}%</em></div>`; };
  return { goal, order, left, row };
}
/* Checklist: the session goal, then your hunt plan. */
function drawCheck(body) {
  const g = st.g;
  if (!g) { body.innerHTML = `<div class="cp-empty">This game has no achievements.</div>`; return; }
  const { goal, order, left, row } = checks();
  body.innerHTML = `${goal.length ? `<section class="cp-sec"><h3>${I.flag}Session goal</h3>${goal.map(a => row(a)).join("")}</section>` : ""}
    <section class="cp-sec"><h3>${(g.plan || []).length ? "Your hunt plan" : "Hunt plan (auto order)"} <span>${order.length - left.length} of ${order.length} done</span></h3>
      ${left.slice(0, 40).map((a, i) => row(a, i)).join("") || `<div class="cp-empty">Everything's unlocked.</div>`}
      ${left.length > 40 ? `<div class="cp-dim">and ${left.length - 40} more</div>` : ""}
      ${(g.skipped_left || 0) + (g.set_skipped_left || 0) ? `<div class="cp-dim">Not hunting ${[g.skipped_left ? P.plural(g.skipped_left, "online achievement") : "", g.set_skipped_left ? `${g.set_skipped_left} in sets you skip` : ""].filter(Boolean).join(" and ")}. You can change this on the game's page.</div>` : ""}</section>`;
}

/* Guides: Steam guides and threads. */
async function drawGuides(body) {
  if (st.reader) return drawReader(body, st.reader);
  body.innerHTML = `<div class="cp-dim">Loading guides…</div>`;
  const appid = st.appid, x = await P.data.gameExtras(appid).catch(() => ({}));
  if (!body.isConnected || !showing("guides") || st.appid !== appid || st.reader) return;
  const next = st.g ? P.planOrder(st.g).map(a => st.g.achievements.find(b => b.api === a)).find(a => a && !a.achieved) : null;
  body.innerHTML = `${next ? `<section class="cp-sec" id="cpNextG"><h3>For your next achievement: ${esc(next.name)}</h3><div id="cpNextR"><div class="cp-dim">Searching Steam…</div></div><div id="cpNextV"></div></section>` : ""}
    <section class="cp-sec"><h3>Steam guides</h3>${(x.guides || []).map(gd => `<button class="cp-row" data-read="${esc(gd.url)}"><b>${esc(gd.title)}</b><span>${gd.achievement ? "Achievement guide" : "Guide"}${gd.stars ? ` · ${"★".repeat(gd.stars)}` : ""}</span></button>`).join("") || `<div class="cp-dim">No guides found.</div>`}</section>
    <section class="cp-sec"><h3>Achievement threads</h3>${(x.threads || []).map(d => `<button class="cp-row" data-read="${esc(d.url)}"><b>${esc(d.title)}</b><span>${P.plural(d.replies, "reply", "replies")}</span></button>`).join("") || `<div class="cp-dim">No threads found.</div>`}</section>
    <section class="cp-sec" id="cpVids"><h3>Video guides from YouTube</h3><div class="cp-dim">Searching YouTube…</div></section>`;
  wireReads(body);
  const vids = (el, title, r, n) => {
    const items = r.items || [];
    el.innerHTML = `<h3>${title}</h3>` + (items.length ? P.videoRows(items.slice(0, n)) : P.videoEmpty(r, "pc-vempty cp-dim", false));
    P.wireVideoRows(el, items);
  };
  P.data.videos(st.appid, "").then(r => { const el = $("#cpVids"); if (el) vids(el, "Video guides from YouTube", r, 6); }).catch(() => {});
  if (next) P.data.videos(st.appid, next.name).then(r => {
    const el = $("#cpNextV"); if (!el || !(r.items || []).length) return;
    vids(el, "Videos from YouTube", r, 3);
  }).catch(() => {});
  if (next) P.data.achSearch(st.appid, next.name).then(r => {
    const el = $("#cpNextR"); if (!el) return;
    const items = [...(r.guides || []), ...(r.threads || [])].slice(0, 5);
    el.innerHTML = (items.map(i => `<button class="cp-row" data-read="${esc(i.url)}"><b>${esc(i.title)}</b><span>${i.replies != null ? "Thread" : "Guide"}</span></button>`).join("") || `<div class="cp-dim">Nothing found.</div>`);
    wireReads(el);
  }).catch(() => {});
}
function wireReads(root) { $$("[data-read]", root).forEach(b => b.onclick = () => { st.reader = { url: b.dataset.read, page: 1 }; drawGuides(bodyOf("guides")); }); }
async function drawReader(body, rd) {
  body.innerHTML = `<div class="cp-dim">Loading…</div>`;
  const x = await P.data.read(rd.url, rd.page).catch(e => ({ error: String(e) }));
  if (!body.isConnected || !showing("guides") || st.reader !== rd) return;
  const back = `<div class="cp-readbar"><button class="cp-link" id="cpBack">${I.back}All guides</button><a class="cp-link" href="steam://openurl/${esc(x.url || rd.url)}">Open in Steam ${I.ext}</a></div>`;
  if (x.error && !x.title) { body.innerHTML = back + `<div class="cp-empty">${esc(x.error)}</div>`; }
  else if (x.kind === "guide") body.innerHTML = back + `<article class="cp-read"><h2>${esc(x.title)}</h2>${x.desc ? `<div class="rd-html">${x.desc}</div>` : ""}
      ${(x.sections || []).map(sc => `<h3>${esc(sc.title)}</h3><div class="rd-html">${sc.html}</div>`).join("")}</article>`;
  else body.innerHTML = back + `<article class="cp-read"><h2>${esc(x.title)}</h2>${rd.page === 1 ? `<div class="cp-post op"><b>${esc(x.op.author)}</b><div class="rd-html">${x.op.html}</div></div>` : ""}
      ${(x.replies || []).map(r => `<div class="cp-post"><b>${esc(r.author)}</b><span>${P.ago(r.t)}</span><div class="rd-html">${r.html}</div></div>`).join("")}
      ${x.pages > 1 ? `<div class="cp-readbar">${rd.page > 1 ? `<button class="cp-link" data-pg="${rd.page - 1}">Previous page</button>` : "<span></span>"}<span>Page ${rd.page} of ${x.pages}</span>${rd.page < x.pages ? `<button class="cp-link" data-pg="${rd.page + 1}">Next page</button>` : "<span></span>"}</div>` : ""}</article>`;
  $$(".rd-html img", body).forEach(i => { i.src = P.cached(i.getAttribute("src")); });
  $$(".rd-html a[href]", body).forEach(a => { const u = a.getAttribute("href"); if (P.readHref(u)) { a.removeAttribute("href"); a.dataset.read = u; a.classList.add("cp-inlink"); } });
  wireReads(body);
  $("#cpBack")?.addEventListener("click", () => { st.reader = null; drawGuides(body); });
  $$("[data-pg]", body).forEach(b => b.onclick = () => { st.reader = { ...rd, page: +b.dataset.pg }; drawGuides(body); });
}

/* Notes: the game note and notes for your next achievements. */
/* Your own guide, with its steps to tick off while you play. Written on the game's page in Popped. */
async function drawMine(body) {
  const appid = st.appid;
  const mine = await P.api.guide(appid).catch(() => null);
  if (!body.isConnected || !showing("mine") || st.appid !== appid) return;
  if (!mine?.text) { body.innerHTML = `<div class="cp-empty">You have no guide for this game yet. Write one in Popped, on the game's page under Your guide.</div>`; return; }
  let text = mine.text;
  const ctx = { appid, by: Object.fromEntries((st.g?.achievements || []).map(a => [a.api, a])) };
  const s = P.guide.steps(text);
  body.innerHTML = `${s.n ? `<div class="cp-dim cp-gd-n">${s.done} of ${P.plural(s.n, "step")} done</div>` : ""}<div class="pg cp-gd">${P.guide.html(text, ctx)}</div>`;
  $$("input[data-line]", body).forEach(c => c.onchange = () => {
    text = P.guide.toggle(text, +c.dataset.line);
    c.closest(".pg-chk").classList.toggle("done", c.checked);
    const n = P.guide.steps(text), el = $(".cp-gd-n", body);
    if (el) el.textContent = `${n.done} of ${P.plural(n.n, "step")} done`;
    P.api.guide_save(appid, text).catch(() => P.toast("Something went wrong when saving your guide."));
  });
  $$("[data-ach]", body).forEach(b => b.onclick = () => { const a = ctx.by[b.dataset.ach]; if (a) P.toast(`${a.name}: ${a.desc || ""}`); });
}

function drawNotes(body) {
  const g = st.g;
  if (!g) { body.innerHTML = `<div class="cp-empty">This game has no achievements.</div>`; return; }
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const goal = st.session?.goal?.map(x => x.api) || g.session_goal || [];
  const next = P.planOrder(g).filter(a => !by[a]?.achieved).slice(0, 5);
  const list = [...new Set([...goal, ...next])].filter(a => by[a]);
  body.innerHTML = `<section class="cp-sec"><h3>Game notes</h3><textarea class="cp-input cp-notes" id="cpNote" maxlength="100000" placeholder="Write a note…">${esc(g.note?.text || "")}</textarea></section>
    <section class="cp-sec"><h3>Achievement notes</h3>${list.map(a => `<div class="cp-anote"><b>${esc(by[a].name)}</b><textarea class="cp-input" data-an="${esc(a)}" maxlength="100000" rows="2" placeholder="Write a note…">${esc(g.ach_notes?.[a] || "")}</textarea></div>`).join("")}</section>`;
  g.note = g.note || { text: "", working: [] };
  $("#cpNote").oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working || []); };
  $$("[data-an]", body).forEach(t => t.oninput = () => { g.ach_notes = { ...(g.ach_notes || {}), [t.dataset.an]: t.value }; P.actions.saveAchNote(g.appid, t.dataset.an, t.value); });
}

/* Counters: tap counters, stopwatches, countdowns and runs with splits. Popped keeps them, so they
 * keep going while the companion is closed, and the in-game keys work on the top ones. */
const KINDS = [["count", "Tap counter", "+1 and −1, with a goal if you like"], ["watch", "Stopwatch", "Start, pause and reset"],
  ["down", "Countdown", "A sound when it reaches zero"], ["run", "Run timer", "Splits with your personal best, best segments and averages"]];
const SPL = window.PoppedSplits;
const cn = { items: [], skew: 0, rang: new Set() };
const tnow = () => Date.now() + cn.skew;
const span = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(r).padStart(2, "0")}`; };
const elapsedOf = x => x.kind === "watch" ? x.ms + (x.since ? tnow() - x.since : 0) : x.since ? tnow() - x.since : (x.splits.at(-1) || 0);
const leftOf = x => Math.max(0, x.left - (x.since ? tnow() - x.since : 0));
function took(r) {
  if (!r || r.error) { if (r?.error) P.toast(r.error); return false; }
  cn.items = r.items; cn.skew = r.now - Date.now(); cn.keys = r.keys || {};
  return true;
}
async function drawCounters(body) {
  const appid = st.appid, r = await api.counters(appid).catch(() => null);
  if (!body.isConnected || !showing("counters") || st.appid !== appid) return;
  if (!took(r)) { body.innerHTML = `<div class="cp-empty">Something went wrong when loading your counters.</div>`; return; }
  paintCounters(body);
}
const achOf = x => x.api && st.g?.achievements.find(a => a.api === x.api);
function paintCounters(body) {
  const items = cn.items, runs = items.filter(x => x.kind === "run"), rest = items.filter(x => x.kind !== "run");
  const topCount = items.find(x => x.kind === "count"), topTimer = items.find(x => x.kind !== "count");
  const keyMark = x => { const k = x === topCount ? cn.keys.count : x === topTimer ? cn.keys.timer : ""; return k ? `<span class="cp-key" title="Your key for this one">${esc(k)}</span>` : ""; };
  const iconOf = a => a ? `<i class="cp-ico2" style="background-image:url('${esc(P.cached(a.achieved ? a.icon : a.icongray || a.icon))}')${a.achieved ? "" : P.greyIcon(a)}"></i>` : "";
  const row = x => {
    const a = achOf(x), done = a?.achieved;
    const name = esc(x.name || a?.name || KINDS.find(k => k[0] === x.kind)[1]);
    let value = "", btns = "", sub = a && x.name ? esc(a.name) : "", bar = "";
    if (x.kind === "count") {
      const full = x.goal && x.n >= x.goal;
      value = `<b class="cp-cv ${full ? "full" : ""}">${x.n}${x.goal ? `<small>/${x.goal}</small>` : ""}</b>`;
      btns = `<button class="cp-cb" data-do="minus" title="Take 1 off">−</button><button class="cp-cb big" data-do="plus" title="Add 1">+</button>`;
      if (x.goal) bar = `<i class="cp-cbar"><b style="width:${Math.min(100, x.n / x.goal * 100).toFixed(1)}%"></b></i>`;
    } else if (x.kind === "watch") {
      value = `<b class="cp-cv ${x.since ? "on" : ""}" data-t="${x.id}">${span(elapsedOf(x))}</b>`;
      btns = `<button class="cp-cb wide ${x.since ? "" : "big"}" data-do="toggle">${x.since ? "Pause" : x.ms ? "Go on" : "Start"}</button>`;
    } else {
      const left = leftOf(x);
      value = `<b class="cp-cv ${left ? (x.since ? "on" : "") : "full"}" data-t="${x.id}">${left ? span(left) : "Done!"}</b>`;
      btns = `<button class="cp-cb wide ${x.since && left ? "" : "big"}" data-do="toggle">${x.since && left ? "Pause" : left && left < x.len ? "Go on" : left ? "Start" : "Again"}</button>`;
      sub = sub || `of ${span(x.len)}`;
      bar = `<i class="cp-cbar down"><b data-bar="${x.id}" style="width:${(left / x.len * 100).toFixed(1)}%"></b></i>`;
    }
    return `<div class="cp-ctr k-${x.kind} ${done ? "done" : ""}" data-id="${x.id}">${iconOf(a)}<div class="cp-cn"><b>${name}${done ? ` ${I.check}` : ""}${keyMark(x)}</b>${sub ? `<span>${sub}</span>` : ""}</div>
      ${value}<div class="cp-cbs">${btns}<button class="cp-ico cp-cedit" data-edit title="Change">${I.dots}</button></div>${bar}</div>`;
  };
  const run = x => {
    const v = SPL.view(x, tnow()), a = achOf(x), last = x.segs.length && x.splits.length === x.segs.length - 1;
    const btns = v.running
      ? `<button class="cp-cb wide big" data-do="split">${last ? "Finish" : "Split"}</button>${x.segs.length ? "" : `<button class="cp-cb wide" data-do="finish">Finish</button>`}`
        + `<button class="cp-cb wide" data-do="undo" ${x.splits.length ? "" : "disabled"}>Undo</button><button class="cp-cb wide" data-do="reset">Reset</button>`
      : `<button class="cp-cb wide big" data-do="start">${v.done ? "New attempt" : "Start"}</button>${v.done && x.was?.length ? `<button class="cp-cb wide" data-do="undo" title="Take back the last split">Undo</button>` : ""}`;
    const info = [x.game && x.game !== st.g?.name ? esc(x.game) : "", a ? esc(a.name) : "", x.segs.length ? `${x.segs.length} splits` : "Splits as you go"].filter(Boolean).join(" · ");
    return `<div class="cp-run ${v.running ? "on" : ""}" data-id="${x.id}">
      <div class="cp-runh">${iconOf(a)}<div class="cp-cn"><b>${esc(x.name || "Run")}${keyMark(x)}</b><span>${info}</span></div>
        <div class="cp-cmp" role="group" aria-label="Compare with">${SPL.CMPS.map(([k, l]) => `<button data-do="cmp-${k}" class="${x.cmp === k ? "on" : ""}" title="Compare with ${l.toLowerCase()}">${k === "pb" ? "PB" : k === "best" ? "Best" : "Avg"}</button>`).join("")}</div>
        <button class="cp-ico cp-cedit" data-edit title="Change">${I.dots}</button></div>
      ${v.rows.length ? "" : `<div class="cp-dim">Press Start, then Split at each point of your run. Your first finished run gives the splits their times.</div>`}
      <div class="cp-splitt" data-run="${x.id}">${SPL.html(v)}</div>
      <div class="cp-cbs cp-runb">${btns}</div></div>`;
  };
  const q = st.g ? encodeURIComponent(P.realName?.(st.g) || st.g.name) : "";
  const leaderboard = q ? `<a class="cp-src" href="https://www.speedrun.com/search?q=${q}" title="Opens in your browser">Leaderboards on speedrun.com</a>` : "";
  body.innerHTML = `${runs.length ? `<section class="cp-sec"><h3>Runs<span>${leaderboard}</span></h3>${runs.map(run).join("")}</section>` : ""}
    <section class="cp-sec">${runs.length && rest.length ? "<h3>Counters and timers</h3>" : ""}
    ${rest.map(row).join("") || (runs.length ? "" : `<div class="cp-empty">Count collectibles and grinds, or time runs and respawns. Popped keeps them per game.<br>Got LiveSplit splits? Import them, or drop the .lss file here.</div>`)}
    <div class="cp-cadds">${items.length < 20 ? `<button class="cp-btn" id="cpCAdd">+ Add</button><button class="cp-btn sec" id="cpCImp" title="A LiveSplit splits file (.lss)">Import splits</button>${runs.length ? "" : leaderboard}` : `<div class="cp-dim">20 counters and timers is the most for one game. Delete one to add another.</div>`}</div>
    ${items.length && !(cn.keys.count || cn.keys.timer) ? `<div class="cp-dim">Tip: set keys for the top counter and timer in Popped's Settings › Keyboard shortcuts, then you can count and split without leaving the game.</div>` : ""}</section>`;
  $$(".cp-ctr, .cp-run", body).forEach(r => {
    const id = r.dataset.id;
    $$("[data-do]", r).forEach(b => b.onclick = async () => { if (took(await api.counter_act(st.appid, id, b.dataset.do))) paintCounters(body); });
    $("[data-edit]", r).onclick = () => editCounter(cn.items.find(x => x.id === id));
  });
  $$(".cp-splitt .ps-r.cur", body).forEach(cur => cur.scrollIntoView({ block: "nearest" }));
  const add = $("#cpCAdd", body); if (add) add.onclick = () => addCounter();
  const imp = $("#cpCImp", body); if (imp) imp.onclick = pickSplits;
}
/* A LiveSplit splits file, from the button or dropped on the companion. */
function pickSplits() {
  const input = document.createElement("input");
  input.type = "file"; input.accept = ".lss";
  input.onchange = () => input.files[0] && importSplits(input.files[0]);
  input.click();
}
async function importSplits(f) {
  if (!st.appid) return P.toast("Pick a game first.");
  if (f.size > 12 * 1024 * 1024) return P.toast("This file is too big for a splits file.");
  const r = await api.counter_import(st.appid, await f.text(), f.name.replace(/\.lss$/i, "")).catch(() => null);
  if (!r) return P.toast("Something went wrong when importing the splits.");
  if (!took(r)) return;
  P.toast(`Imported ${r.segs} splits!`);
  if (!showing("counters")) openPage("counters"); else paintCounters(bodyOf("counters"));
}
P.onSplitsFile = importSplits;
function addCounter() {
  const ov = P.overlay(`<div class="cp-pinedit"><h3>Add</h3><div class="cp-kinds">${KINDS.map(([k, l, d]) => `<button class="cp-row" data-k="${k}"><b>${l}</b><span>${d}</span></button>`).join("")}</div>
    <div class="cp-acts"><span></span><button class="cp-link" id="ckX">Cancel</button></div></div>`, "cp-ov");
  $("#ckX", ov).onclick = P.closeOverlay;
  $$("[data-k]", ov).forEach(b => b.onclick = () => { P.closeOverlay(); editCounter({ kind: b.dataset.k, name: "", api: "", goal: 0, len: 5 * 60000 }); });
}
function editCounter(x) {
  const appid = st.appid, isNew = !x.id, ach = st.g?.achievements || [];
  const mins = x.kind === "down" ? Math.round(x.len / 1000) : 0;
  const ov = P.overlay(`<div class="cp-pinedit"><h3>${isNew ? "New" : "Change"} ${KINDS.find(k => k[0] === x.kind)[1].toLowerCase()}</h3>
      <label>Name<input class="cp-input" id="ceN" maxlength="40" value="${esc(x.name || "")}" placeholder="${x.kind === "count" ? "Feathers, kills, runs…" : "Respawn, boss, speedrun…"}"></label>
      ${ach.length ? `<label>Achievement<select class="cp-input" id="ceA"><option value="">None</option>${ach.map(a => `<option value="${esc(a.api)}" ${a.api === x.api ? "selected" : ""}>${esc(a.name)}${a.achieved ? " (unlocked)" : ""}</option>`).join("")}</select></label>` : ""}
      ${x.kind === "count" ? `<label>Goal<input class="cp-input" id="ceG" type="number" min="0" max="999999" value="${x.goal || ""}" placeholder="No goal"></label>` : ""}
      ${x.kind === "run" ? `<label>Splits, one a line<textarea class="cp-input cp-segs" id="ceSeg" rows="6" placeholder="Leave empty to make splits as you go">${esc((x.segs || []).map(s => s.name).join("\n"))}</textarea></label>
        ${x.segs?.length ? `<div class="cp-dim">Renaming keeps your times. Adding or taking away splits keeps the best and average of splits that stay in place, and starts your personal best over.</div>` : ""}` : ""}
      ${x.kind === "down" ? `<label>Time<span class="cp-time"><input class="cp-input" id="ceM" type="number" min="0" max="1440" value="${Math.floor(mins / 60)}"> min <input class="cp-input" id="ceS" type="number" min="0" max="59" value="${mins % 60}"> s</span></label>` : ""}
      <div class="cp-acts">${isNew ? "<span></span>" : `<span class="cp-ceacts"><button class="cp-link" id="ceUp">Move up</button><button class="cp-link" id="ceR">Reset</button><button class="cp-link" id="ceD">Delete</button></span>`}<button class="cp-btn" id="ceOk">${isNew ? "Add" : "Save"}</button></div></div>`, "cp-ov");
  const sel = $("#ceA", ov), goal = $("#ceG", ov);
  if (sel && goal) sel.onchange = () => { const a = ach.find(a => a.api === sel.value); if (a?.prog && !+goal.value) goal.value = a.prog.max; };   // Steam's target.
  $("#ceN", ov).focus();
  const done = r => { if (st.appid !== appid) P.closeOverlay(); else if (took(r)) { P.closeOverlay(); if (showing("counters")) paintCounters(bodyOf("counters")); } };
  $("#ceOk", ov).onclick = async () => {
    const item = { ...x, name: $("#ceN", ov).value.trim(), api: sel?.value || "" };
    if (goal) item.goal = Math.max(0, Math.min(999999, Math.floor(+goal.value || 0)));
    if (x.kind === "down") item.len = Math.max(1, (+$("#ceM", ov).value || 0) * 60 + (+$("#ceS", ov).value || 0)) * 1000;
    if (x.kind === "run") {
      const names = $("#ceSeg", ov).value.split("\n").map(n => n.trim()).filter(Boolean);
      if (isNew || names.join("\n") !== (x.segs || []).map(s => s.name).join("\n")) item.segnames = names;
      delete item.segs;
    }
    done(await api.counter_set(appid, item));
  };
  if (isNew) return;
  $("#ceUp", ov).onclick = async () => done(await api.counter_act(appid, x.id, "up"));
  $("#ceR", ov).onclick = async () => done(await api.counter_act(appid, x.id, "reset"));
  $("#ceD", ov).onclick = async () => done(await api.counter_act(appid, x.id, "remove"));
}
/* Running timers tick here; the sound at zero comes from Popped itself. */
setInterval(() => {
  if (!showing("counters")) return;
  for (const x of cn.items) {
    if (x.kind === "run" && x.since) { const t = $(`[data-run="${x.id}"]`); if (t) SPL.tick(t, x, tnow()); continue; }
    const el = x.since && $(`[data-t="${x.id}"]`);
    if (!el) continue;
    if (x.kind === "run") continue;
    if (x.kind === "down") {
      const left = leftOf(x);
      if (!left) { paintCounters(bodyOf("counters")); return; }
      el.textContent = span(left);
      const bar = $(`[data-bar="${x.id}"]`); if (bar) bar.style.width = `${(left / x.len * 100).toFixed(1)}%`;
    } else el.textContent = span(elapsedOf(x));
  }
}, 100);
/* Popped calls this when an in-game key changed a counter. */
window.cpCounters = async appid => {
  if (appid !== st.appid || !showing("counters")) return;
  if (took(await api.counters(st.appid).catch(() => null))) paintCounters(bodyOf("counters"));
};

/* Guides and threads open in the companion, everything else opens outside. */
window.addEventListener("hashchange", () => {
  const m = /^#\/read\/(\d+)\/(.+)$/.exec(location.hash);
  if (m) { st.reader = { url: P.decode(m[2]), page: +m[1] }; history.replaceState(null, "", "#"); openPage("guides"); return; }
  const app = /^#\/app\/(\d+)/.exec(location.hash);
  if (app) { history.replaceState(null, "", "#"); api.open_url(`https://store.steampowered.com/app/${app[1]}/`); }
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (document.querySelector(".pc-vid")) P.closeVideo();          // Close a video first,
  else if (document.querySelector(".pc-overlay")) P.closeOverlay();   // then a dialog.
  else api.companion("hide");
});

const closeTitle = () => { $("#cpClose").title = (lay ? "Back to game" : "Hide") + (st.settings?.hotkey ? ` (${st.settings.hotkey})` : ""); };

(async function boot() {
  const s = await api.companion_state(null);
  shell(s.shape || new URLSearchParams(location.search).get("shape"));   // The address: for tests in a browser.
  st.settings = s.settings; closeTitle(); P.artBase = s.art_base || ""; P.ownArt = s.own_art || {};
  lastReq = (s.req || [0])[0]; lastRun = s.running || 0;
  const b = await api.bootstrap(); P.state.settings = b.settings; P.drawStyle();
  tabs();
  if (s.pad) P.padWake();   // After the windows, so they aren't the controller's own.
  const asked = (s.req || [])[2] > Date.now() / 1000 - 30 ? s.req[1] : 0;   // Opened from a game page: show that game.
  if (asked && asked !== s.appid) await load(asked, true);
  else if (s.appid) await load(s.appid, false); else { head(s); draw(); }
  P.padSelect(P.padHelp.first());
  fillPicker();
  poll();
})();
})();
