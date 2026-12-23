/* Co-op finder: friends who still need the same co-op and multiplayer achievements. Its own page,
   a panel on a game's page and a section on a friend's profile. */
import { pConnect } from "./connect.js";
import { av, I, stateCls } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

let view = P.kept("shelf.coopView", "game"), sort = P.kept("shelf.coopSort", "best"), online = P.kept("shelf.coopOnline", "") === "1", q = "";
let L = null, open = "", shown = 40;
const isOn = p => p && p.state !== "offline";
const chat = p => `<button class="sh-btn ghost small co-msg" data-msg="${esc(p.steamid)}" title="Opens your chat with ${esc(p.name)} in Steam">Message in Steam</button>`;
const pic = (p, extra = "") => `<a class="co-av ${stateCls(p)}" href="#/friend/${p.steamid}" title="${esc(p.name)}: ${esc(P.presence(p))}${extra}">${av(p, "sm")}</a>`;
/* "Needs 12 too · can help with 3". */
const does = (f, name) => [f.need ? `Needs ${f.need} too` : "", f.have ? `Can help with ${f.have}` : "", f.played === false ? "Never played it" : ""].filter(Boolean).join(" · ") || `${esc(name)} needs none of these`;
/* Online friends first, then who needs the most. */
const order = (rows, people) => [...rows].sort((a, b) => isOn(people[b.sid]) - isOn(people[a.sid]) || (a.played === false) - (b.played === false) || b.need - a.need);

function wire(root) {
  $$("[data-allfr]", root).forEach(b => b.onclick = () => {
    $$("li[hidden]", b.closest("ul")).forEach(li => { li.hidden = false; });
    b.parentNode.hidden = true;
  });
  $$("[data-msg]", root).forEach(b => b.onclick = e => { e.stopPropagation(); P.actions.openUrl(`steam://friends/message/${b.dataset.msg}`); });
  $$("[data-coach]", root).forEach(b => b.onclick = () => {
    const [appid] = b.dataset.coach.split(":");
    P.closeOverlay();
    sessionStorage.setItem("popped.openAch", b.dataset.coach);
    P.go(`game/${appid}`);
  });
}

/* One game's achievements, with who needs and who has each one. */
function achList(d) {
  const faces = (ids, label) => ids.length ? `<span class="co-who"><em>${label}</em>${ids.slice(0, 6).map(s => pic(d.people[s])).join("")}${ids.length > 6 ? `<i>+${ids.length - 6}</i>` : ""}</span>` : "";
  return `<ul class="co-achs">${d.achs.map(a => `<li><button data-coach="${esc(`${d.appid}:${a.api}`)}" title="Open this achievement">
      <i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}">${a.icon ? "" : I.trophy}</i>
      <span class="co-t"><b>${esc(a.name)}</b><em>${esc(a.desc || "No description.")}</em></span><span class="co-pct">${a.pct == null ? "" : a.pct + "%"}</span></button>
      <div>${faces(a.need, "Need it too")}${faces(a.have, "Can help")}${a.need.length || a.have.length ? "" : `<span class="co-who"><em>No friends for this one</em></span>`}</div></li>`).join("")}</ul>`;
}
const friendRows = d => { const rows = order(d.friends, d.people).filter(f => f.need || f.have); return `<ul class="co-fr">${rows.map((f, i) => { const p = d.people[f.sid]; return `<li ${i > 4 ? "hidden" : ""}>${pic(p)}<span class="co-t"><b><a href="#/friend/${p.steamid}">${esc(p.name)}</a></b><em><span class="sh-pres ${stateCls(p)}">${esc(P.presence(p))}</span> · ${does(f, p.name)}</em></span>${chat(p)}</li>`; }).join("")}${rows.length > 5 ? `<li><button class="sh-link" data-allfr>Show all ${rows.length} friends</button></li>` : ""}</ul>`; };

async function dialog(appid, sid) {
  const ov = P.overlay(`<div class="sh-dlg co-dlg"><header><h3>Hunt together</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header><div class="co-body sh-dim">Asking Steam what your friends have…</div></div>`);
  $("[data-x]", ov).onclick = () => P.closeOverlay();
  const d = await P.api.coop_game(appid, sid || null).catch(() => null), box = $(".co-body", ov);
  if (!box?.isConnected) return;
  box.classList.remove("sh-dim");
  if (!d) { box.innerHTML = `<p class="sh-dim">Popped couldn't find anything to hunt together here.</p>`; return; }
  $("h3", ov).textContent = d.name;
  box.innerHTML = friendRows(d) + achList(d);
  wire(box);
}

/* ---------------- The page ---------------- */
const games = () => {
  const text = q.toLowerCase();
  const hit = g => !text || P.nameHas(g, text) || g.friends.some(f => L.people[f.sid].name.toLowerCase().includes(text));
  const list = L.games.map(g => ({ ...g, friends: g.friends.filter(f => (f.need || f.have) && (!online || isOn(L.people[f.sid]))) })).filter(g => g.friends.length && hit(g));
  const need = g => g.friends.filter(f => f.need).length;
  return list.sort({ best: () => 0, n: (a, b) => b.n - a.n, friends: (a, b) => need(b) - need(a), name: (a, b) => a.name.localeCompare(b.name) }[sort]);
};
function gameRow(g) {
  const fr = order(g.friends, L.people), need = fr.filter(f => f.need), on = open === `g${g.appid}`;
  return `<li class="co-row ${on ? "open" : ""}"><button class="co-head" data-open="g${g.appid}" aria-expanded="${on}">
      ${P.img(g, "header", { cls: "co-pic", fallback: "text" })}<span class="co-t"><b>${esc(g.name)}</b><em>${P.plural(g.n, "achievement")} left that need${g.n === 1 ? "s" : ""} other players${g.coop && g.coop < g.n ? `, ${g.coop} co-op` : ""}</em></span>
      <span class="co-faces">${(need.length ? need : fr).slice(0, 7).map(f => `<span class="co-av ${stateCls(L.people[f.sid])}">${av(L.people[f.sid], "sm")}</span>`).join("")}</span>
      <span class="co-n"><b>${need.length || fr.length}</b><em>${need.length ? `friend${need.length === 1 ? "" : "s"} need${need.length === 1 ? "s" : ""} them too` : "can help"}</em></span></button>
    <div class="co-more"></div></li>`;
}
function people() {
  const by = new Map();
  for (const g of L.games) for (const f of g.friends) {
    if (!f.need && !f.have) continue;
    if (!by.has(f.sid)) by.set(f.sid, { p: L.people[f.sid], games: [], need: 0, have: 0, played: 0 });
    const x = by.get(f.sid); x.games.push({ ...g, f }); x.have += f.have;
    // Games they never played don't count in the total: they'd "need" everything there.
    if (f.played !== false) { x.need += f.need; x.played++; }
  }
  const text = q.toLowerCase();
  return [...by.values()].filter(x => (!online || isOn(x.p)) && (!text || x.p.name.toLowerCase().includes(text) || x.games.some(g => P.nameHas(g, text))))
    .sort(sort === "name" ? (a, b) => a.p.name.localeCompare(b.p.name) : (a, b) => b.need - a.need);
}
const pairRows = list => `<ul class="co-pairs">${list.map(g => `<li><button data-pair="${g.appid}">${P.img(g, "header", { cls: "co-pic", fallback: "text" })}<span class="co-t"><b>${esc(g.name)}</b><em>${does(g.f, "")}</em></span></button></li>`).join("")}</ul>`;
const best = list => [...list].sort((a, b) => (a.f.played === false) - (b.f.played === false) || b.f.need - a.f.need || b.f.have - a.f.have);
function personRow(x) {
  const on = open === `p${x.p.steamid}`;
  return `<li class="co-row ${on ? "open" : ""}"><div class="co-head"><button class="co-hit" data-open="p${x.p.steamid}" aria-expanded="${on}"><span class="co-av ${stateCls(x.p)}">${av(x.p, "lg")}</span>
      <span class="co-t"><b>${esc(x.p.name)}</b><em class="sh-pres ${stateCls(x.p)}">${esc(P.presence(x.p))}</em></span>
      <span class="co-n"><b>${P.nf.format(x.need)}</b><em>together in ${P.plural(x.played, "game")}${x.have ? ` · can help with ${x.have}` : ""}</em></span></button>${chat(x.p)}</div>
    <div class="co-more">${on ? pairRows(best(x.games).slice(0, 30)) : ""}</div></li>`;
}

function draw() {
  const el = $("#coList"); if (!el || !L) return;
  const list = view === "game" ? games() : people(), pr = L.progress;
  $("#coCnt").textContent = list.length ? `(${list.length})` : "";
  $("#coNote").innerHTML = pr.running ? `Asking Steam what your friends have${pr.total ? `: ${pr.done} of ${pr.total}` : ""}…`
    : `Popped finds these by the achievement's text, so it can miss some.${L.private ? ` ${P.plural(L.private, "friend")} ${L.private === 1 ? "hides" : "hide"} their games.` : ""}`;
  el.innerHTML = list.slice(0, shown).map(view === "game" ? gameRow : personRow).join("")
    || `<li class="sh-empty">${L.off ? `Friends is turned off in <a class="sh-link" href="#/settings/friends">Settings</a>, so Popped doesn't look at what your friends have.` : !L.friends ? `No friends loaded yet. Open <a class="sh-link" href="#/friends">Friends</a> and press Refresh friends.` : pr.running ? "Looking for matches…" : online ? "None of your friends who are online now can join you." : q ? "Nothing matches." : "No co-op or multiplayer achievements that you and your friends both still need."}</li>`;
  $("#coAll").hidden = list.length <= shown;
  $$("[data-open]", el).forEach(b => b.onclick = () => { open = open === b.dataset.open ? "" : b.dataset.open; draw(); $(`[data-open="${b.dataset.open}"]`)?.focus({ preventScroll: true }); });
  const x = list.find(r => open === (view === "game" ? `g${r.appid}` : `p${r.p.steamid}`));
  if (x && view === "game") fillGame(x.appid);
  if (x && view !== "game") $$("[data-pair]", el).forEach(b => b.onclick = () => dialog(+b.dataset.pair, x.p.steamid));
  wire(el);
}
const details = new Map();
async function fillGame(appid) {
  const spot = () => $(".co-row.open .co-more");
  const put = d => { const m = spot(); if (!m || open !== `g${appid}`) return; m.innerHTML = d ? friendRows(d) + achList(d) + `<a class="sh-btn ghost small" href="#/game/${appid}">Game page</a>` : `<p class="sh-dim">Something went wrong when loading this game.</p>`; wire(m); };
  if (details.has(appid)) return put(details.get(appid));
  spot().innerHTML = `<p class="sh-dim">Loading…</p>`;
  const d = await P.api.coop_game(appid).catch(() => null);
  if (d) details.set(appid, d);
  put(d);
}

export async function pCoop(main) {
  if (!S.has_data) return pConnect(main);
  shown = 40; details.clear();
  main.innerHTML = `<div class="sh-page co-page"><div class="sh-lib-head"><h2>Co-op finder <span class="sh-count" id="coCnt"></span></h2>
      <label class="sh-fsearch">${I.search}<input id="coQ" placeholder="Search games and friends" value="${esc(q)}"></label>
      <label class="sh-sortby">Sort by <select class="sh-select" id="coSort">${[["best", "Best match"], ["n", "Most achievements"], ["friends", "Most friends"], ["name", "Name"]].map(([k, l]) => `<option value="${k}" ${sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div class="co-bar"><div class="sh-tabs2">${[["game", "Per game"], ["friend", "Per friend"]].map(([k, l]) => `<button data-view="${k}" class="${view === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <label class="co-on"><input type="checkbox" id="coOn" ${online ? "checked" : ""}> Online now</label><span class="sh-dim small" id="coNote">Loading…</span></div>
    <ul class="co-list" id="coList"></ul><button class="sh-btn ghost" id="coAll" hidden>Show all</button></div>`;
  $("#coQ").oninput = P.debounce(e => { q = e.target.value.trim(); draw(); }, 80);
  $("#coSort").onchange = e => { sort = e.target.value; P.keep("shelf.coopSort", sort); draw(); };
  $("#coOn").onchange = e => { online = e.target.checked; P.keep("shelf.coopOnline", online ? "1" : ""); draw(); };
  $("#coAll").onclick = () => { shown = Infinity; draw(); };
  $$("[data-view]", main).forEach(b => b.onclick = () => { view = b.dataset.view; open = ""; shown = 40; P.keep("shelf.coopView", view); $$("[data-view]", main).forEach(x => x.classList.toggle("on", x === b)); draw(); });
  const page = $(".co-page", main);
  const load = async look => {
    const r = await P.api.coop(look).catch(() => null);
    if (!page.isConnected) return;
    if (!r) { $("#coNote").textContent = "Something went wrong when looking for matches."; return; }
    const ended = L?.progress.running && !r.progress.running;
    L = r; if (ended) details.clear();
    draw();
    // While Steam is asked, then now and then for who's online.
    setTimeout(() => page.isConnected && load(false), r.progress.running ? 1500 : 120000);
  };
  load(true);
}

/* ---------------- On other pages ---------------- */
/* A game's page: friends who still need the same ones. Hidden without any. */
export async function drawCoopPanel(g) {
  const el = $("#shCoop"); if (!el || !g.has_friends) return;
  const d = await P.api.coop_game(g.appid).catch(() => null);
  if (!el.isConnected || P.route.name !== "game" || +P.route.arg !== g.appid) return;
  const rows = d ? order(d.friends, d.people).filter(f => f.need || f.have) : [];
  el.hidden = !rows.length;
  if (!rows.length) return;
  el.innerHTML = `<header><h3>Hunt together</h3><button class="sh-link" id="coMore">See all ${d.achs.length}</button></header>
    <p class="sh-dim small">${P.plural(d.achs.length, "achievement")} you still need with other players.</p>
    <ul class="co-fr">${rows.slice(0, 5).map(f => { const p = d.people[f.sid]; return `<li>${pic(p)}<span class="co-t"><b><a href="#/friend/${p.steamid}">${esc(p.name)}</a></b><em>${does(f, p.name)}</em></span></li>`; }).join("")}</ul>${rows.length > 5 ? `<span class="sh-dim small">and ${rows.length - 5} more</span>` : ""}`;
  $("#coMore", el).onclick = () => dialog(g.appid);
}
/* A friend's profile: what you two can still hunt. */
export async function drawCoopFriend(el, sid) {
  const d = el && await P.api.coop_friend(sid).catch(() => null);
  if (!d || !el.isConnected) return;
  const list = best(d.games.map(g => ({ ...g, f: g.friends[0] })).filter(g => g.f.need || g.f.have));
  if (!list.length) return;
  el.hidden = false;
  const paint = n => {
    el.innerHTML = `<h3>Hunt together <span class="sh-count">co-op and multiplayer achievements you still need</span></h3>${pairRows(list.slice(0, n))}${list.length > n ? `<button class="sh-btn ghost small" id="coAllF">Show all ${list.length}</button>` : ""}`;
    $$("[data-pair]", el).forEach(b => b.onclick = () => dialog(+b.dataset.pair, sid));
    $("#coAllF", el)?.addEventListener("click", () => paint(Infinity));
  };
  paint(6);
}
