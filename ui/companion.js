/* Popped in-game companion: Map / Checklist / Guides / Notes for the game you're playing.
 * Runs in its own window (second monitor) or as the overlay panel over the game; same page both ways.
 * Uses the shared core (window.Popped) for data, art and the guide reader; no look is loaded. */
"use strict";
(function () {
const P = window.Popped, api = P.api, $ = P.$, $$ = P.$$, esc = P.esc;
const I = {
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg>',
};
const st = { appid: 0, game: null, g: null, tab: localStorage.getItem("cp.tab") || "map", mapUrl: "", reader: null, session: null };

/* ---------------- shell ---------------- */
function shell() {
  $("#cp").innerHTML = `<header class="cp-head"><div class="cp-game" id="cpGame"><b>Popped companion</b><span>Start a game, or pick one</span></div>
      <select class="cp-pick" id="cpPick" title="Show another game"></select>
      <button class="cp-ico" id="cpClose" title="Hide (${esc((st.settings || {}).hotkey || "Ctrl+Shift+Tab")})">${I.x}</button></header>
    <div class="cp-sess" id="cpSess" hidden></div>
    <nav class="cp-tabs">${[["map", "Map"], ["check", "Checklist"], ["guides", "Guides"], ["notes", "Notes"]].map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join("")}</nav>
    <main class="cp-body" id="cpBody"></main>`;
  $$("[data-tab]").forEach(b => b.onclick = () => { st.tab = b.dataset.tab; localStorage.setItem("cp.tab", st.tab); st.reader = null; draw(); });
  $("#cpClose").onclick = () => api.companion("hide");
  $("#cpPick").onchange = async e => {
    const v = e.target.value;
    if (v === "run") { const s = await api.companion_state(null); await load(s.appid || 0, false); fillPicker(); }
    else if (+v) { await load(+v, true); fillPicker(); }
  };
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

/* ---------------- state ---------------- */
async function load(appid, pinned) {
  st.appid = appid; st.pinned = !!pinned; st.reader = null; st.mapUrl = "";
  const s = await api.companion_state(appid);
  st.game = s.game; st.settings = s.settings; P.artBase = s.art_base || P.artBase;
  st.g = s.known ? await api.game(appid) : null;
  head(s); draw();
}
function head(s) {
  const g = st.game;
  $("#cpGame").innerHTML = g ? `<b>${esc(g.name)}</b><span>${g.total_ach ? `${g.unlocked} / ${g.total_ach} achievements · ${Math.floor(g.pct)}%` : "No achievements"}${g.est_left_h != null && !g.done ? ` · ≈ ${P.hrs(g.est_left_h)} left` : ""}</span>
      ${g.total_ach ? `<div class="cp-bar"><i style="width:${g.pct}%"></i></div>` : ""}` : `<b>Popped companion</b><span>Start a game, or pick one</span>`;
  const sess = s.session && s.session.appid === st.appid && s.session.active ? s.session : null;
  st.session = sess;
  const el = $("#cpSess");
  el.hidden = !sess;
  if (sess) {
    const goal = sess.goal || [], done = goal.filter(x => x.done).length;
    el.innerHTML = `<span class="cp-live"></span><b data-clock="${sess.start}">${P.clock(Date.now() / 1000 - sess.start)}</b><span>${P.plural(sess.events.length, "unlock")} this session</span>${goal.length ? `<span class="cp-goal ${done === goal.length ? "done" : ""}">${I.flag}Goal ${done}/${goal.length}</span>` : ""}`;
  }
  $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
}
setInterval(() => { const c = $("[data-clock]"); if (c) c.textContent = P.clock(Date.now() / 1000 - +c.dataset.clock); }, 1000);
let lastUnlocks = -1, lastProg = null, lastReq = null, lastRun = null;
async function poll() {
  try {
    const s = await api.companion_state(st.pinned ? st.appid : null);
    const req = s.req || [0, 0], newReq = lastReq != null && req[0] !== lastReq;
    const newGame = lastRun != null && s.running && s.running !== lastRun;   // a game just started: follow it again
    lastReq = req[0]; lastRun = s.running || 0;
    if (newReq && req[1]) { await load(req[1], true); fillPicker(); }
    else if (newGame && s.running !== st.appid) { await load(s.running, false); fillPicker(); }
    else if (!st.pinned && s.appid && s.appid !== st.appid) { await load(s.appid, false); fillPicker(); }
    else {
      st.game = s.game || st.game;
      const n = s.session?.events?.length ?? -1;
      const pv = s.prog_v || 0;   // Steam rewrote your stats (a counter moved) or something popped: refresh the checklist
      if (st.appid && ((n !== lastUnlocks && n > 0) || (lastProg != null && pv !== lastProg))) {
        st.g = await api.game(st.appid).catch(() => st.g);
        if (st.tab === "check") draw();
      }
      lastUnlocks = n; lastProg = pv;
      head(s);
    }
  } catch (e) { /* app restarting */ }
  setTimeout(poll, 3000);
}

/* ---------------- tabs ---------------- */
function draw() {
  $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
  const body = $("#cpBody");
  if (!st.appid) { body.innerHTML = `<div class="cp-empty">No game is running. Start one in Steam, or pick a game above.</div>`; return; }
  ({ map: drawMap, check: drawCheck, guides: drawGuides, notes: drawNotes })[st.tab](body);
}

/* Map Genie's own "Embed Map" button gives every map page an embed address (?embed=light) for use on
   other sites, so a saved Map Genie map is shown here through that, unchanged (ads and all). Every other
   map site (IGN included) opens in your browser. */
function embedUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return "";
    /* mapgenie.io: only /<game>/maps/<map> pages (the older root pages like /gta5 refuse framing);
       rdr2map.com is Map Genie's own RDR2 site with the same "Embed Map" button */
    const mg = /^(www\.)?mapgenie\.io$/.test(u.hostname) && /\/maps\/[^/]+/.test(u.pathname);
    if (!mg && !/^(www\.)?rdr2map\.com$/.test(u.hostname)) return "";
    u.searchParams.set("embed", "light");
    return u.href;
  } catch { return ""; }
}

/* Map: a saved Map Genie map inside the companion, your own pin map, and links to map sites */
async function drawMap(body) {
  body.innerHTML = `<div class="cp-dim">Loading…</div>`;
  const r = await api.find_maps(st.appid).catch(() => ({ links: [], name: "" }));
  if (!body.isConnected || st.tab !== "map") return;
  const saved = r.chosen?.url ? r.chosen : null;   // older copies saved Map Genie / IGN picks the same way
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
    const mk = $("#cpMakeMap"); if (mk) mk.onclick = () => pickImage(() => { localStorage.setItem("cp.mapview." + st.appid, "pins"); drawMap(body); });
  } else if (r.pinmap) {
    body.innerHTML = `${links}<div class="cp-pinmap" id="cpPinmap"></div>`;
    drawPinMap($("#cpPinmap"), r.pinmap);
  } else {
    body.innerHTML = `${links}<div class="cp-empty">${saved ? `Your map for ${esc(r.name || "this game")} opens in your browser.<br>${notEmbedWhy(saved.url)}` : `Save a Map Genie map and it shows right here. Maps from other sites open in your browser.`}<br><br>
      <button class="cp-btn" id="cpMakeMap">${I.pin}Make your own map</button><p class="cp-dim">Or pick a map image (a screenshot or a map you saved), place pins and link them to achievements.</p></div>`;
    $("#cpMakeMap").onclick = () => pickImage(() => drawMap(body));
  }
  body.querySelectorAll("[data-mv]").forEach(btn => btn.onclick = () => { localStorage.setItem("cp.mapview." + st.appid, btn.dataset.mv); drawMap(body); });
  $("#cpMapEdit").onclick = () => editMapLink(saved, () => drawMap(body));
}

/* why a saved link can't show here: only Map Genie offers an embed for its maps */
function notEmbedWhy(url) {
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* not a URL */ }
  if (host === "mapgenie.io") return `<span class="cp-dim">To show it here, open one of the game's maps on Map Genie and save that address (it has /maps/ in it).</span>`;
  return `<span class="cp-dim">Only Map Genie maps can show inside the companion: they offer an embed${host ? `, ${esc(host)} doesn't` : ""}. Use Change link to save a Map Genie map instead.</span>`;
}

function editMapLink(saved, done) {
  const ov = P.overlay(`<div class="cp-pinedit"><h3>Map link</h3><p class="cp-dim">Paste the address of the map you use. A Map Genie map shows right here in the companion; other sites open in your browser.</p>
    <label>Address<input class="cp-input" id="mlU" placeholder="https://…" value="${esc(saved?.url || "")}" spellcheck="false"></label>
    <label>Name<input class="cp-input" id="mlN" placeholder="Map" value="${esc(saved?.title || "")}"></label>
    <div class="cp-acts">${saved ? `<button class="cp-link" id="mlDel">Remove link</button>` : ""}<span></span><button class="cp-btn" id="mlOk">Save</button></div></div>`, "cp-ov");
  if (saved) $("#mlDel", ov).onclick = async () => { await api.set_map(st.appid, null); P.closeOverlay(); done(); };
  $("#mlOk", ov).onclick = async () => {
    const url = $("#mlU", ov).value.trim();
    if (!/^https:\/\/[^\s/]+\.\S+$/.test(url)) { P.toast("Paste an address that starts with https://"); return; }
    let title = $("#mlN", ov).value.trim();
    if (!title) try { title = new URL(url).hostname.replace(/^www\./, ""); } catch { title = "Map"; }
    await api.set_map(st.appid, { source: "link", url, title });
    P.closeOverlay(); done();
  };
  $("#mlU", ov).onkeydown = e => { if (e.key === "Enter") $("#mlOk", ov).click(); };
  $("#mlU", ov).focus();
}
function pickImage(done) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/png,image/jpeg,image/webp,image/gif";
  inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => { const r = await api.save_map_image(st.appid, rd.result); if (!r.ok) P.toast(r.message); else done(); };
    rd.readAsDataURL(f);
  };
  inp.click();
}
/* your own map: zoom (wheel), pan (drag), add pins (Add pin, then click), click a pin to tick it, right-click to edit */
async function drawPinMap(el, pm) {
  if (!pm) {
    el.innerHTML = `<div class="cp-empty">No map image yet.<br><br><button class="cp-btn" id="cpImg">${I.pin}Pick a map image</button></div>`;
    $("#cpImg").onclick = () => pickImage(() => drawMap($("#cpBody")));
    return;
  }
  let markers = pm.markers || [], scale = 1, tx = 0, ty = 0, adding = false;
  const locked = (st.g?.achievements || []).filter(a => !a.achieved);
  el.innerHTML = `<div class="cp-pintools"><button class="cp-btn" id="cpAdd">${I.pin}Add pin</button><span class="cp-dim" id="cpPinInfo">${markers.filter(m => m.done).length} of ${markers.length} pins done</span>
      <button class="cp-link" id="cpNewImg">Change image</button></div>
    <div class="cp-pinview" id="cpView"><div class="cp-pinstage" id="cpStage"><img src="${esc(P.artBase + pm.image_url)}" alt="" draggable="false"><div id="cpPins"></div></div></div>`;
  const view = $("#cpView"), stage = $("#cpStage");
  const apply = () => { stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; };
  const save = () => { api.save_pins(st.appid, markers); $("#cpPinInfo").textContent = `${markers.filter(m => m.done).length} of ${markers.length} pins done`; };
  const pins = () => {
    $("#cpPins").innerHTML = markers.map((m, i) => `<button class="cp-pin ${m.done ? "done" : ""}" data-i="${i}" style="left:${m.x * 100}%;top:${m.y * 100}%" title="${esc(m.label || "")}${m.api ? " · " + esc((locked.find(a => a.api === m.api) || st.g?.achievements?.find(a => a.api === m.api) || {}).name || "") : ""}">${I.pin}</button>`).join("");
    $$(".cp-pin", el).forEach(b => {
      b.onclick = e => { e.stopPropagation(); const m = markers[+b.dataset.i]; m.done = !m.done; pins(); save(); };
      b.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); editPin(+b.dataset.i); };
    });
  };
  const editPin = (i, isNew) => {
    const m = markers[i];
    const ov = P.overlay(`<div class="cp-pinedit"><h3>${isNew ? "New pin" : "Pin"}</h3>
      <label>Label<input class="cp-input" id="peL" value="${esc(m.label || "")}" placeholder="Grub behind the waterfall"></label>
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
  $("#cpNewImg").onclick = () => pickImage(() => drawMap($("#cpBody")));
  $("img", stage).onload = () => { const r = view.getBoundingClientRect(), w = $("img", stage).naturalWidth; scale = Math.min(1, r.width / w); apply(); };
  pins(); apply();
}

/* Checklist: your hunt plan, ticking off live; session goal first */
function drawCheck(body) {
  const g = st.g;
  if (!g) { body.innerHTML = `<div class="cp-empty">Popped has no achievement data for this game.</div>`; return; }
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const got = new Set([...(st.session?.events || []).map(e => e.api), ...g.achievements.filter(a => a.achieved).map(a => a.api)]);
  const goal = (st.session?.goal || []).map(x => x.api).length ? st.session.goal.map(x => x.api) : (g.session_goal || []);
  const order = P.planOrder(g), left = order.filter(a => !got.has(a));
  const hide = a => a.hidden && !got.has(a.api) && P.state.settings?.hide_spoilers !== false;
  const row = (api, i) => { const a = by[api]; if (!a) return ""; const done = got.has(api);
    return `<div class="cp-item ${done ? "done" : ""} ${hide(a) ? "spoiler" : ""}">
      <span class="cp-chk">${done ? I.check : ""}</span><i class="cp-ico2" style="${(done ? a.icon : a.icongray || a.icon) ? `background-image:url('${esc(P.cached(done ? a.icon : a.icongray || a.icon))}')` : ""}"></i>
      <div><b>${i != null ? `<em>${i + 1}.</em> ` : ""}${esc(a.name)}</b><span>${esc(a.desc || "")}</span>${a.prog && !done ? `<span class="cp-prog"><i><b style="width:${P.progPct(a.prog).toFixed(1)}%"></b></i>${P.progText(a.prog)}</span>` : ""}${g.ach_notes?.[api] ? `<span class="cp-note">${esc(g.ach_notes[api])}</span>` : ""}</div><em class="cp-pct">${a.pct ?? "–"}%</em></div>`; };
  body.innerHTML = `${goal.length ? `<section class="cp-sec"><h3>${I.flag}Session goal</h3>${goal.map(a => row(a)).join("")}</section>` : ""}
    <section class="cp-sec"><h3>${(g.plan || []).length ? "Your hunt plan" : "Hunt plan (auto order)"} <span>${order.length - left.length} of ${order.length} done</span></h3>
      ${left.slice(0, 40).map((a, i) => row(a, i)).join("") || `<div class="cp-empty">Everything's unlocked.</div>`}
      ${left.length > 40 ? `<div class="cp-dim">and ${left.length - 40} more</div>` : ""}
      ${(g.skipped_left || 0) + (g.set_skipped_left || 0) ? `<div class="cp-dim">Not hunting ${[g.skipped_left ? P.plural(g.skipped_left, "online achievement") : "", g.set_skipped_left ? `${g.set_skipped_left} in sets you skip` : ""].filter(Boolean).join(" and ")} (change it on the game's page in Popped)</div>` : ""}</section>`;
}

/* Guides: Steam guides and threads, read right here */
async function drawGuides(body) {
  if (st.reader) return drawReader(body, st.reader);
  body.innerHTML = `<div class="cp-dim">Loading guides…</div>`;
  const x = await P.data.gameExtras(st.appid).catch(() => ({}));
  if (!body.isConnected || st.tab !== "guides") return;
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
    el.innerHTML = (items.map(i => `<button class="cp-row" data-read="${esc(i.url)}"><b>${esc(i.title)}</b><span>${i.replies != null ? "Thread" : "Guide"}</span></button>`).join("") || `<div class="cp-dim">Steam found nothing for it by name.</div>`);
    wireReads(el);
  }).catch(() => {});
}
function wireReads(root) { $$("[data-read]", root).forEach(b => b.onclick = () => { st.reader = { url: b.dataset.read, page: 1 }; drawGuides($("#cpBody")); }); }
async function drawReader(body, rd) {
  body.innerHTML = `<div class="cp-dim">Loading…</div>`;
  const x = await P.data.read(rd.url, rd.page).catch(e => ({ error: String(e) }));
  if (!body.isConnected || st.tab !== "guides" || st.reader !== rd) return;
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

/* Notes: the game note, and notes for your goal / next achievements */
function drawNotes(body) {
  const g = st.g;
  if (!g) { body.innerHTML = `<div class="cp-empty">Notes need achievement data for this game.</div>`; return; }
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const goal = st.session?.goal?.map(x => x.api) || g.session_goal || [];
  const next = P.planOrder(g).filter(a => !by[a]?.achieved).slice(0, 5);
  const list = [...new Set([...goal, ...next])].filter(a => by[a]);
  body.innerHTML = `<section class="cp-sec"><h3>Game notes</h3><textarea class="cp-input cp-notes" id="cpNote" maxlength="100000" placeholder="Routes, reminders, which save to use…">${esc(g.note?.text || "")}</textarea></section>
    <section class="cp-sec"><h3>Achievement notes</h3>${list.map(a => `<div class="cp-anote"><b>${esc(by[a].name)}</b><textarea class="cp-input" data-an="${esc(a)}" maxlength="100000" rows="2" placeholder="Tips, where you left off…">${esc(g.ach_notes?.[a] || "")}</textarea></div>`).join("")}</section>`;
  g.note = g.note || { text: "", working: [] };
  $("#cpNote").oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working || []); };
  $$("[data-an]", body).forEach(t => t.oninput = () => { g.ach_notes = { ...(g.ach_notes || {}), [t.dataset.an]: t.value }; P.actions.saveAchNote(g.appid, t.dataset.an, t.value); });
}

/* links: guides/threads stay in the companion, everything else opens outside */
window.addEventListener("hashchange", () => {
  const m = /^#\/read\/(\d+)\/(.+)$/.exec(location.hash);
  if (m) { st.tab = "guides"; st.reader = { url: P.decode(m[2]), page: +m[1] }; history.replaceState(null, "", "#"); draw(); return; }
  const app = /^#\/app\/(\d+)/.exec(location.hash);
  if (app) { history.replaceState(null, "", "#"); api.open_url(`https://store.steampowered.com/app/${app[1]}/`); }
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (document.querySelector(".pc-vid")) P.closeVideo();          // a playing video closes first
  else if (document.querySelector(".pc-overlay")) P.closeOverlay();   // then a dialog (pin editor)
  else api.companion("hide");
});

(async function boot() {
  shell();
  const s = await api.companion_state(null);
  st.settings = s.settings; P.artBase = s.art_base || "";
  lastReq = (s.req || [0])[0]; lastRun = s.running || 0;
  const b = await api.bootstrap(); P.state.settings = b.settings;
  const asked = (s.req || [])[2] > Date.now() / 1000 - 30 ? s.req[1] : 0;   // just opened from a game page: that game, even while another one runs
  if (asked && asked !== s.appid) await load(asked, true);
  else if (s.appid) await load(s.appid, false); else { head(s); draw(); }
  fillPicker();
  poll();
})();
})();
