/* Shelf: your games on RetroAchievements. A grid like Library, a page per game, and the panel on Home. */
import { ICON as ST_ICON, statusItems } from "../backlog.js";
import { I, menu, tilt } from "../shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const STEP = 40;
const SORTS = [["last", "Last played"], ["close", "Closest to done"], ["name", "Name"], ["console", "Console"], ["most", "Most achievements"]];
const SHOW = [["all", "All"], ["progress", "In progress"], ["new", "Not started"], ["done", "Finished"], ["mastered", "Mastered"]];
const GROUPS = [["none", "Nothing"], ["console", "Console"], ["status", "Status"]];
const F = { sort: "last", show: "all", console: "", group: "none", q: "" };
let read = false, obs = null;
function choices() {
  if (read) return;
  read = true;
  try {
    const old = JSON.parse(P.kept("shelf.retro", "{}"));
    for (const [k, list] of [["sort", SORTS], ["show", SHOW], ["group", GROUPS]]) if (list.some(([v]) => v === old[k])) F[k] = old[k];
    if (typeof old.console === "string") F.console = old.console;
  } catch { /* Damaged: the normal choices. */ }
}
const keep = () => { const { q, ...rest } = F; P.keep("shelf.retro", JSON.stringify(rest)); };

/* Softcore in blue, hardcore in gold on top of it. */
export const retroBar = (g, cls = "") => `<div class="rt-bar ${cls}" role="img" aria-label="${g.unlocked} of ${g.total_ach}, ${g.hard} in hardcore"><i style="width:${g.pct}%"></i><b style="width:${g.hard_pct}%"></b></div>`;
const soft = g => g.unlocked - g.hard;
const counts = g => g.hard && soft(g) ? `${g.hard} hardcore, ${soft(g)} softcore` : g.hard ? "All in hardcore" : g.unlocked ? "All in softcore" : "";
const word = g => g.mastered ? "Mastered" : g.done ? "Finished" : g.beaten ? "Beaten" : "";
const isNew = g => !g.unlocked;
const shows = { all: () => true, progress: g => g.unlocked && !g.done, new: isNew, done: g => g.done, mastered: g => g.mastered };
const by = {
  last: (a, b) => b.last_played - a.last_played || a.name.localeCompare(b.name),
  close: (a, b) => (a.done - b.done) || b.pct - a.pct || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
  console: (a, b) => a.console.localeCompare(b.console) || a.name.localeCompare(b.name),
  most: (a, b) => b.total_ach - a.total_ach || a.name.localeCompare(b.name),
};

/* Box art comes in every shape, so it's shown whole. The name shows when there is none. */
const box = g => `<span class="rt-none"><b>${esc(g.name)}</b><em>${esc(g.console)}</em></span>${g.has_box ? P.img(g, "cover", { cls: "rt-blur" }) + P.img(g, "cover", { cls: "rt-box", alt: g.name }) : P.img(g, "icon", { cls: "rt-icon" })}`;
const card = g => `<a class="sh-cov rt-cov ${g.done ? "is-done" : ""}" href="#/retro/${-g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
    <div class="sh-cov-art">${box(g)}
      ${g.status ? `<span class="sh-cov-pin" title="${P.STATUS[g.status]}">${ST_ICON[g.status]}</span>` : ""}
      ${g.done ? `<span class="sh-cov-done ${g.mastered ? "" : "soft"}" title="${word(g)}">${I.trophy}</span>` : ""}
      <i class="sh-cov-sheen"></i>
      <div class="sh-cov-hover"><b>${esc(g.name)}</b><span>${esc(g.console)}${g.tag ? ` · ${esc(g.tag)}` : ""}</span>${retroBar(g)}
        <span>${g.unlocked}/${g.total_ach}${word(g) ? ` · ${word(g)}` : ""}</span></div></div></a>`;

function connect(main) {
  main.innerHTML = `<div class="sh-page"><div class="sh-empty rt-empty"><h2>RetroAchievements</h2>
    <p>See your achievements in old games here. Add your RetroAchievements name and web API key first.</p>
    <a class="sh-btn primary" href="#/settings/retro">Set it up</a></div></div>`;
}
const doing = p => p.running ? (p.total ? `Loading achievements, ${p.done} of ${P.plural(p.total, "game")}` : "Loading your games…") : "";

export async function pRetro(main, arg) {
  if (arg) return pRetroGame(main, parseInt(arg));
  choices();
  const r = await P.data.retro();
  if (P.route.name !== "retro" || P.route.arg) return;
  if (!r.on) return connect(main);
  const consoles = [...r.games.reduce((m, g) => m.set(g.console, (m.get(g.console) || 0) + 1), new Map())].sort((a, b) => a[0].localeCompare(b[0]));
  if (!consoles.some(([c]) => c === F.console)) F.console = "";
  const sel = (id, label, list, v) => `<label class="sh-sortby">${label} <select class="sh-select" id="${id}">${list.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  const w = r.who || {};
  main.innerHTML = `<div class="sh-page sh-libpage rt-page">
    <div class="sh-lib-head"><h2>Retro <span class="sh-count" id="rtCnt"></span></h2>
      <label class="sh-fsearch">${I.search}<input id="rtQ" placeholder="Search by name" value="${esc(F.q)}"></label>
      ${sel("rtCon", "Console", [["", "All consoles"], ...consoles.map(([c, n]) => [c, `${c} (${n})`])], F.console)}
      ${sel("rtSort", "Sort by", SORTS, F.sort)}${sel("rtGroup", "Group by", GROUPS, F.group)}
      <button class="sh-ico" id="rtRef" title="Refresh from RetroAchievements">${I.refresh}</button></div>
    <div class="rt-top"><div class="sh-chips" id="rtShow">${SHOW.map(([k, l]) => `<button data-show="${k}" class="${k === F.show ? "on" : ""}">${l}</button>`).join("")}</div>
      <span class="rt-key"><i class="h"></i>Hardcore<i class="s"></i>Softcore</span>
      <span class="sh-dim small" id="rtNow"></span><span class="sh-sp"></span>
      ${w.points || w.soft ? `<span class="sh-dim small">${[w.points && `${P.nf.format(w.points)} points`, w.soft && `${P.nf.format(w.soft)} softcore points`].filter(Boolean).join(" · ")}</span>` : ""}</div>
    <div id="rtGrid" class="sh-libgrid" style="--cov-w:${Math.max(110, Math.min(240, +P.kept("shelf.coverW") || 150))}px"></div>
    <p class="sh-dim small rt-src">From <a href="https://retroachievements.org/">RetroAchievements</a>${r.at ? `, refreshed ${P.ago(r.at)}` : ""}. These don't count for your XP, goals and statistics.</p></div>`;
  let games = r.games;
  const now = p => { const el = $("#rtNow"); if (el) { el.textContent = p.error || doing(p); el.classList.toggle("bad", !!p.error); } };
  now(r.progress);

  const draw = () => {
    const root = $("#rtGrid"); if (!root) return;
    keep();
    const q = F.q.trim().toLowerCase();
    const list = games.filter(g => shows[F.show](g) && (!F.console || g.console === F.console) && (!q || g.name.toLowerCase().includes(q) || P.byInitials(g.name, q))).sort(by[F.sort]);
    $("#rtCnt").textContent = `(${list.length})`;
    obs?.disconnect();
    if (!list.length) {
      root.innerHTML = `<div class="sh-empty">${games.length ? "No games match these filters." : r.progress.running ? "Loading your games…" : r.progress.error ? esc(r.progress.error) : "Your games show here once you've played one on RetroAchievements."}</div>`;
      return;
    }
    const key = { none: () => "", console: g => g.console, status: g => P.status(g) }[F.group];
    const names = F.group === "status" ? P.GROUPS.map(([k, l]) => [k, k === "perfect" ? "Finished" : l]) : [...new Set(list.map(key))].sort((a, b) => a.localeCompare(b)).map(k => [k, k]);
    const secs = names.map(([k, l]) => [l, list.filter(g => key(g) === k)]).filter(s => s[1].length);
    root.innerHTML = secs.map(([l, gs], i) => `<section class="sh-lgrp">${l ? `<h3 class="rt-gh">${esc(l)} <em>(${gs.length})</em></h3>` : ""}<div class="sh-grid" data-s="${i}"></div></section>`).join("");
    let s = 0, at = 0;
    const more = () => {
      let left = STEP;
      while (left > 0 && s < secs.length) {
        const part = secs[s][1].slice(at, at + left);
        $(`[data-s="${s}"]`, root).insertAdjacentHTML("beforeend", part.map(card).join(""));
        at += part.length; left -= part.length;
        if (at >= secs[s][1].length) { s++; at = 0; }
      }
      if (s >= secs.length) obs.disconnect();
    };
    root.insertAdjacentHTML("beforeend", `<div class="sh-grid-more"></div>`);
    obs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { more(); if (s < secs.length) { obs.unobserve(root.lastElementChild); obs.observe(root.lastElementChild); } } }, { rootMargin: "600px 0px" });
    more();
    if (s < secs.length) obs.observe(root.lastElementChild);
  };
  $("#rtQ").oninput = P.debounce(e => { F.q = e.target.value; draw(); }, 120);
  $("#rtCon").onchange = e => { F.console = e.target.value; draw(); };
  $("#rtSort").onchange = e => { F.sort = e.target.value; draw(); };
  $("#rtGroup").onchange = e => { F.group = e.target.value; draw(); };
  $("#rtRef").onclick = async () => { const x = await P.api.retro_refresh(); if (x?.ok) now({ running: true }); };
  $$("[data-show]", main).forEach(b => b.onclick = () => { F.show = b.dataset.show; $$("[data-show]", main).forEach(x => x.classList.toggle("on", x === b)); draw(); });
  tilt($("#rtGrid"));
  draw();
  // While it loads: the text follows, the grid is drawn again only when something else shows.
  const page = main.firstElementChild, same = gs => JSON.stringify(gs);
  let before = same(games), timer = 0;
  const follow = async () => {
    clearTimeout(timer);
    if (!page.isConnected) return;
    const n = await P.data.retro(true).catch(() => null);
    if (!n || !page.isConnected) return;
    if (n.at && !r.at) return P.rerender();   // The first time: the consoles are known now.
    r.progress = n.progress; now(n.progress);
    if (same(n.games) !== before) { before = same(n.games); games = n.games; draw(); }
    if (n.progress.running) timer = setTimeout(follow, 2500);
  };
  onRetro = follow;
  if (r.progress.running) timer = setTimeout(follow, 1500);
}
/* The page that's open hears about new data here. */
let onRetro = null;
P.on("retro", () => { if (P.route?.name === "retro") onRetro?.(); });
P.on("nav", () => { onRetro = null; });

const TYPES = { progression: ["Progression", "Part of finishing the game"], win: ["Win condition", "Counts as beating the game"], missable: ["Missable", "You can miss this one"] };
function row(a) {
  const got = a.t, hard = a.th;
  return `<div class="sh-ach rt-ach ${got ? "got" : ""}" data-rach="${a.id}">
    <div class="sh-ach-ico rt-badge ${hard ? "hard" : ""}" ${a.icon ? `style="background-image:url('${esc(P.cached(got ? a.icon : a.gray))}')"` : ""}>${a.icon ? "" : got ? I.trophy : I.lock}</div>
    <div class="sh-ach-t"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${TYPES[a.type] ? `<div class="sh-ach-f"><span class="sh-flag" title="${TYPES[a.type][1]}">${TYPES[a.type][0]}</span></div>` : ""}</div>
    ${got ? `<div class="sh-ach-when">${hard ? `<b class="rt-h">Hardcore</b> ${P.fmtDate(hard)}` : `Softcore ${P.fmtDate(got)}`}</div>` : ""}
    <div class="sh-ach-p"><b>${a.pct == null ? "–" : a.pct + "%"}</b><span>${P.plural(a.points, "point")}</span></div></div>`;
}
const ASORT = [["easy", "Easiest first"], ["rare", "Rarest first"], ["game", "Game order"], ["points", "Most points"]];
let asort = P.kept("shelf.retroSort", "game");
const order = { easy: (a, b) => (b.pct ?? -1) - (a.pct ?? -1), rare: (a, b) => (a.pct ?? 101) - (b.pct ?? 101), points: (a, b) => b.points - a.points };

async function pRetroGame(main, id, force = false) {
  if (!force) main.innerHTML = `<div class="sh-page"><p class="sh-dim">Loading…</p></div>`;
  const g = id > 0 ? await P.data.retroGame(id, force).catch(() => ({ error: "Something went wrong when loading this game." })) : null;
  if (P.route.name !== "retro" || parseInt(P.route.arg) !== id) return;
  if (!g && !P.retroOn()) return connect(main);
  if (!g?.appid) { main.innerHTML = `<div class="sh-page"><div class="sh-empty">${esc(g?.error || "There's no game at this address.")} <a class="sh-link" href="#/retro">Your retro games</a></div></div>`; return; }
  const facts = [["Genre", g.genre], ["Developer", g.dev], ["Publisher", g.pub !== g.dev && g.pub], ["Released", /^\d{4}-\d\d-\d\d$/.test(g.released) ? P.fmtDate(new Date(g.released + "T12:00") / 1000) : g.released], ["Players", g.players && P.nf.format(g.players)], ["Last played", g.last_played && P.fmtDate(g.last_played)]].filter(x => x[1]);
  main.innerHTML = `<div class="sh-page rt-game">
    <div class="rt-head"><div class="rt-art">${box(g)}</div>
      <div class="rt-info"><p class="rt-con">${esc(g.console)}${g.tag ? ` · ${esc(g.tag)}` : ""}</p><h1>${esc(g.name)}</h1>
        <div class="rt-prog"><b>${g.unlocked}/${g.total_ach}</b><span>${[`${Math.floor(g.pct)}%`, counts(g)].filter(Boolean).join(" · ")}</span>${word(g) ? `<em class="rt-word ${g.mastered ? "m" : ""}">${I.trophy}${word(g)}</em>` : ""}</div>
        ${retroBar(g, "big")}
        <dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(String(v))}</dd></div>`).join("")}</dl>
        <div class="rt-act"><button class="sh-stbtn ${g.status ? "on st-" + g.status : ""}" id="rtSt" data-appid="${g.appid}" title="Status">${g.status ? ST_ICON[g.status] : I.starO}<span>${g.status ? P.STATUS[g.status] : "No status"}</span>${I.down}</button>
          <a class="sh-btn ghost" href="${esc(g.url)}">On RetroAchievements ${I.ext}</a>
          <button class="sh-ico" id="rtRef" title="Refresh this game">${I.refresh}</button></div></div>
      <div class="rt-shot">${P.img(g, "header")}</div></div>
    ${g.error ? `<p class="sh-dim small">${esc(g.error)}${g.achievements.length ? " This is what Popped saved earlier." : ""}</p>` : ""}
    <div class="rt-ah"><h3>Achievements</h3><label class="sh-sortby">Sort by <select class="sh-select" id="rtASort">${ASORT.map(([k, l]) => `<option value="${k}" ${k === asort ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div id="rtAchs"></div></div>`;
  const draw = () => {
    const list = order[asort] ? [...g.achievements].sort(order[asort]) : g.achievements;
    const locked = list.filter(a => !a.t), got = list.filter(a => a.t);
    $("#rtAchs").innerHTML = (locked.length ? `<div class="sh-ach-h">Locked <em>(${locked.length})</em></div>${locked.map(row).join("")}` : "")
      + (got.length ? `<div class="sh-ach-h done">Unlocked <em>(${got.length})</em></div>${got.map(row).join("")}` : "") || `<p class="sh-dim">No achievements to show yet.</p>`;
  };
  draw();
  $("#rtASort").onchange = e => { asort = e.target.value; P.keep("shelf.retroSort", asort); draw(); };
  $("#rtSt").onclick = e => menu(e.currentTarget, [...statusItems(g), { sep: true }, { label: "Open your backlog", on: () => P.go("backlog") }]);
  $("#rtRef").onclick = e => { e.currentTarget.disabled = true; pRetroGame(main, id, true); };
  // Asked for by the timeline.
  const want = sessionStorage.getItem("popped.retroAch");
  if (want?.startsWith(id + ":")) {
    sessionStorage.removeItem("popped.retroAch");
    const el = $(`[data-rach="${CSS.escape(want.split(":")[1])}"]`, main);
    el?.scrollIntoView({ block: "center" }); el?.classList.add("rt-hit");
  }
}

/* Home: the retro games you're working on, Playing first. */
export async function drawRetroPanel(el) {
  if (!P.retroOn()) return;
  const r = await P.data.retro().catch(() => null);
  if (!r || !el.isConnected) return;
  const list = r.games.filter(g => !g.done && g.status !== "dropped" && g.status !== "hold" && (g.status || g.unlocked))
    .sort((a, b) => (b.status === "tracking") - (a.status === "tracking") || b.last_played - a.last_played).slice(0, 4);
  el.hidden = !list.length;
  if (!list.length) return;
  el.innerHTML = `<header><h3>Retro games</h3><a class="sh-link" href="#/retro">All retro games</a></header>
    ${list.map(g => `<a class="rt-row" href="#/retro/${-g.appid}" data-appid="${g.appid}">${P.img(g, "icon", { cls: "rt-ri", fallback: "letter" })}
      <span><b>${esc(g.name)}</b><em>${esc(g.console)} · ${g.unlocked}/${g.total_ach}</em>${retroBar(g)}</span></a>`).join("")}`;
}
