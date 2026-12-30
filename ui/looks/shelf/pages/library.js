/* Shelf: Library. */
import { recentLabel, SHOW, shownGames, side, sideChange, STATUS_GROUPS, statusOf } from "../frame.js";
import { pConnect } from "./connect.js";
import { editView, pack, unpack, viewById, views } from "../views.js";
import { cover, I, tilt } from "../shared.js";
import { manageTags } from "../tags.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

export let libDraw = null;   // Redraws Library when the left list changes.

let LF = null, filtersOpen = false;
/* Your filters and sort stay after a restart. A new default sort in Settings wins over the old choice. */
function savedFilters(L) {
  const F = LF = P.freshFilters();
  try {
    const old = JSON.parse(P.kept("shelf.libFilters", "{}"));
    if (old.sort && P.SORTS[old.sort] && old.def === S.settings.default_sort) F.sort = old.sort;
    F.noOnline = !!old.noOnline;
    for (const k of Object.keys(F)) if (F[k] instanceof Set && Array.isArray(old[k])) F[k] = new Set(old[k]);
    const offered = Object.fromEntries(LIB_GROUPS(L).map(([k, , opts]) => [k, new Set(opts.map(o => o[0]))]));
    for (const k of Object.keys(F)) if (F[k] instanceof Set) F[k] = new Set([...F[k]].filter(v => offered[k]?.has(v)));   // Gone since then, like a collection.
  } catch { /* ignore */ }
  return F;
}
const saveFilters = F => P.keep("shelf.libFilters", JSON.stringify({ def: S.settings.default_sort, sort: F.sort, noOnline: F.noOnline,
  ...Object.fromEntries(Object.entries(F).filter(([, v]) => v instanceof Set && v.size).map(([k, v]) => [k, [...v]])) }));
const allGames = L => [...L.games, ...(L.noach || [])];
export const LIB_GROUPS = L => [
  ["status", "Status", P.GROUPS.map(([k, l]) => [k, l])],
  // Your own tags and scores, once you have some.
  ...((L.tags || []).length ? [["tags", "Your tags", [...L.tags.map(t => [t.id, t.name, allGames(L).filter(g => (g.tags || []).includes(t.id)).length]), ["_none", "No tags"]]]] : []),
  ...(allGames(L).some(g => g.score) || (LF && LF.score?.size) ? [["score", "Your score", P.SCORE_BUCKETS.map(([k, l]) => [k, l])]] : []),
  ["diff", "Difficulty", ["easy", "moderate", "hard", "brutal", "maxed", "unknown"].map(d => [d, P.DIFF[d]])],
  // Steam Hunters: achievements that can't be unlocked any more.
  ...(L.games.some(g => g.unobtainable_left) || (LF && LF.can?.size) ? [["can", "Can it be 100%'d?", [["yes", "Yes"], ["no", "No, some can't be unlocked"]]]] : []),
  // Only when a game has a time to 100%.
  ...(L.games.some(g => g.est_left_h != null) || (LF && LF.time.size) ? [["time", "Time left", P.TIME_BUCKETS.map(([k, l]) => [k, l])]] : []),
  ["play", "Play time", P.PLAY_BUCKETS.map(([k, l]) => [k, l])],
  ["ctrl", "Controller", [["full", "Full support"], ["partial", "Partial"], ["none", "None"], ["unknown", "Unknown"]]],
  ["deck", "Steam Deck", [["verified", "Verified"], ["playable", "Playable"], ["unsupported", "Unsupported"], ["unknown", "Unknown"]]],
  ...(allGames(L).some(g => g.cards) || (LF && LF.cards?.size) ? [["cards", "Trading cards", [["yes", "Has trading cards"], ["no", "No trading cards"]]]] : []),
  ...(L.local ? [["inst", "Installed", [["yes", "Installed"], ["no", "Not installed"]]]] : []),
  ...((L.collections || []).some(c => !c.dynamic) ? [["coll", "Steam collections", L.collections.filter(c => !c.dynamic).map(c => [c.id, c.name, c.appids.length])]] : []),
  ["genres", "Genre", L.genres.slice(0, 40).map(([g, n]) => [g, g, n])],   // the 40 most common tags
];
const LIB_STEP = 20;
let gridObs = null;
/* Library's Group by. */
const LIB_GROUPBY = [["none", "Nothing"], ["status", "Status"], ["tags", "Your tags"], ["score", "Your score"], ["recent", "Recent activity"], ["diff", "Difficulty"], ["coll", "Steam collections"]];
let libGroup = localStorage.getItem("shelf.libGroup") || "none";
const libShut = new Set(JSON.parse(localStorage.getItem("shelf.libShut") || "[]"));
const COV_MIN = 110, COV_MAX = 240;
let covW = Math.max(COV_MIN, Math.min(COV_MAX, +localStorage.getItem("shelf.coverW") || 150));
/* Sections of a filtered list. A game can be in several collections. */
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
  if (by === "tags") {   // A game can have several tags.
    return [...(L.tags || []).map(t => [t.id, t.name, list.filter(g => (g.tags || []).includes(t.id))]),
      ["_none", "No tags", list.filter(g => !(g.tags || []).length)]].filter(x => x[2].length);
  }
  if (by === "score") return [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => [String(n), `${n} out of 10`, list.filter(g => g.score === n)])
    .concat([["_none", "No score", list.filter(g => !g.score)]]).filter(x => x[2].length);
  if (by === "coll") {
    const colls = (L.collections || []).filter(c => !c.dynamic).sort((a, b) => a.name.localeCompare(b.name));
    const inAny = new Set(colls.flatMap(c => c.appids));
    return [...colls.map(c => { const ids = new Set(c.appids); return [c.id, c.name, list.filter(g => ids.has(g.appid))]; }),
      ["_none", "Not in a collection", list.filter(g => !inAny.has(g.appid))]].filter(x => x[2].length);
  }
  return [["all", "", list]];
}
/* A saved view: its filters, sort, grouping and which games show. */
const viewNow = () => ({ f: pack(LF), group: libGroup, show: side.show, installed: side.installed });
const sameView = v => { const n = viewNow(); return JSON.stringify(pack(unpack(v.f))) === JSON.stringify(n.f) && (v.group || "none") === n.group && (v.show || "ach") === n.show && !!v.installed === n.installed; };
function applyView(v) {
  LF = unpack(v.f); libGroup = v.group || "none"; P.keep("shelf.libGroup", libGroup);
  sideChange({ show: SHOW.some(([k]) => k === v.show) ? v.show : "ach", installed: !!v.installed });
}
export async function pLibrary(main, arg) {
  if (!S.has_data) return pConnect(main);
  const L = await P.data.lib();
  if (arg) {   // #/library/<view>: use it once, then it's the normal Library.
    const v = viewById(arg);
    libDraw = null;
    if (v) applyView(v);
    history.replaceState(null, "", "#/library"); P.route.arg = "";
  }
  LF = LF || savedFilters(L);
  const F = LF, groups = LIB_GROUPS(L);
  // Time sorts only when a game has a time to 100%.
  const timed = L.games.some(g => g.est_left_h != null || g.c100_h != null);
  const scored = allGames(L).some(g => g.score);
  const sorts = Object.entries(P.SORTS).filter(([k]) => (timed || !["left", "c100"].includes(k)) && (scored || k !== "score"));
  if (!sorts.some(([k]) => k === F.sort)) F.sort = "recent";
  const hasColl = (L.collections || []).some(c => !c.dynamic);
  const groupBys = LIB_GROUPBY.filter(([k]) => (k !== "coll" || hasColl) && (k !== "tags" || (L.tags || []).length) && (k !== "score" || scored));
  if (!groupBys.some(([k]) => k === libGroup)) libGroup = "none";
  main.innerHTML = `<div class="sh-page sh-libpage">
    <div class="sh-lib-head"><h2><span id="shLibT"></span> <span class="sh-count" id="shCnt"></span></h2>
      <a class="sh-btn ghost small" href="#/next" title="Answer a few questions and Popped picks a game">${I.flag}What next?</a>
      <button class="sh-fbtn sh-ftoggle ${filtersOpen ? "open" : ""}" id="shFOpen">${I.filter}Filters<b id="shFN" hidden></b>${I.down}</button>
      <label class="sh-fsearch">${I.search}<input id="shLQ" placeholder="Search by name" value="${esc(F.q)}"></label>
      <label class="sh-sortby">Sort by <select class="sh-select" id="shSort">${sorts.map(([k, [l]]) => `<option value="${k}" ${F.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="sh-sortby">Group by <select class="sh-select" id="shGroup">${groupBys.map(([k, l]) => `<option value="${k}" ${libGroup === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <button class="sh-link sh-lgrp-all" id="shShutAll" hidden></button>
      <label class="sh-covsize" title="Cover size">${I.stack}<input type="range" id="shCovW" min="${COV_MIN}" max="${COV_MAX}" step="10" value="${covW}" aria-label="Cover size"></label>
      <button class="sh-ico" id="shExp" title="Export this list">${I.download}</button></div>
    <div class="sh-views" id="shViews" hidden></div>
    <div class="sh-fpanel" id="shFPanel" ${filtersOpen ? "" : "hidden"}>
      ${groups.map(([k, l, opts]) => `<div class="sh-fgrp ${k === "genres" ? "wide" : ""}"><h4>${l}${k === "tags" ? ` <button class="sh-link" id="shTagMgr">Edit</button>` : ""}</h4><div class="sh-fopts">${opts.map(([v, lab, n]) =>
        `<label><input type="checkbox" data-k="${k}" value="${esc(v)}" ${F[k].has(v) ? "checked" : ""}><span>${esc(lab)}</span>${n != null ? `<em>${n}</em>` : ""}</label>`).join("")}</div></div>`).join("")}
      <div class="sh-fgrp"><h4>Achievements</h4><div class="sh-fopts"><label><input type="checkbox" id="shNoOnline" ${F.noOnline ? "checked" : ""}><span>Hide games with online achievements left</span></label></div>
        <p class="sh-dim small">Games without achievements: pick <b>All games</b> in the list's dropdown at the top left.</p></div>
    </div>
    <div class="sh-fchips" id="shFChips"></div>
    <div class="sh-libgrid" id="shGrid" style="--cov-w:${covW}px"></div></div>`;
  const label = (k, v) => ((groups.find(g => g[0] === k) || [, , []])[2].find(o => o[0] === v) || [v, v])[1];
  let shown = [];   // For the export button.
  const drawViews = () => {
    const el = $("#shViews"), all = views(), now = all.find(sameView);
    const changed = P.filterCount(F) || side.show !== "ach" || side.installed || libGroup !== "none" || F.sort !== (S.settings.default_sort || "left");
    el.hidden = !all.length && !changed;
    el.innerHTML = `${all.map(v => `<span class="sh-view ${v === now ? "on" : ""}" data-v="${esc(v.id)}"><button data-go title="Show this view">${esc(v.name)}</button><button class="ed" data-ed title="Change ${esc(v.name)}" aria-label="Change ${esc(v.name)}">${I.edit}</button></span>`).join("")}
      ${changed && !now ? `<button class="sh-link" id="shViewNew">${I.plus}Save this view</button>` : ""}`;
    const again = () => { if (P.route.name === "library" && $("#shViews")) { drawViews(); sideChange({}); } };
    $$("[data-v]", el).forEach(x => {
      const v = viewById(x.dataset.v), change = () => editView(v, viewNow(), again);
      $("[data-go]", x).onclick = () => { libDraw = null; applyView(v); pLibrary(main); };
      $("[data-ed]", x).onclick = change;
      x.oncontextmenu = e => { e.preventDefault(); change(); };
    });
    const add = $("#shViewNew", el); if (add) add.onclick = () => editView(null, viewNow(), again);
  };
  const draw = () => {
    if (P.route.name !== "library" || !$("#shGrid")) return;   // Left the page.
    saveFilters(F);
    drawViews();
    const list = shown = P.filterGames(shownGames(L), F), n = P.filterCount(F);
    $("#shLibT").textContent = side.show === "ach" ? "All games" : SHOW.find(([k]) => k === side.show)[1];
    $("#shCnt").textContent = `(${list.length})`;
    $("#shFN").hidden = !n; $("#shFN").textContent = n;
    // The left list's choices, as chips.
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
    const clr = $("#shClear"); if (clr) clr.onclick = () => { LF = P.freshFilters(); LF.q = F.q; LF.sort = F.sort; libDraw = null; side.show = "ach"; side.installed = false; sideChange({}); pLibrary(main); };
    const secs = libSections(list, L, libGroup), grouped = libGroup !== "none";
    const sa = $("#shShutAll"); sa.hidden = !grouped || !list.length;
    const allShut = secs.every(([k]) => libShut.has(libGroup + ":" + k));
    sa.textContent = allShut ? "Expand all" : "Collapse all";
    sa.onclick = () => { secs.forEach(([k]) => allShut ? libShut.delete(libGroup + ":" + k) : libShut.add(libGroup + ":" + k)); saveShut(); draw(); };
    // 20 covers at a time, more when you scroll.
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
  const saveShut = () => P.keep("shelf.libShut", JSON.stringify([...libShut].slice(-300)));
  libDraw = draw;
  $("#shFOpen").onclick = () => { filtersOpen = !filtersOpen; $("#shFPanel").hidden = !filtersOpen; $("#shFOpen").classList.toggle("open", filtersOpen); };
  $$("#shFPanel input[data-k]").forEach(i => i.onchange = () => { const s = F[i.dataset.k]; i.checked ? s.add(i.value) : s.delete(i.value); draw(); });
  $("#shExp").onclick = () => shown.length ? P.exportAsk({ what: "library", ids: shown.map(g => g.appid), label: `Export ${P.nf.format(shown.length)} game${shown.length === 1 ? "" : "s"}` }) : P.toast("There are no games to export.");
  $("#shNoOnline").onchange = e => { F.noOnline = e.target.checked; draw(); };
  $("#shTagMgr")?.addEventListener("click", e => { e.preventDefault(); manageTags(); });
  $("#shSort").onchange = e => { F.sort = e.target.value; draw(); };
  $("#shGroup").onchange = e => { libGroup = e.target.value; P.keep("shelf.libGroup", libGroup); draw(); };
  $("#shCovW").oninput = e => { covW = +e.target.value; $("#shGrid").style.setProperty("--cov-w", covW + "px"); P.keep("shelf.coverW", covW); };
  $("#shLQ").oninput = P.debounce(e => { F.q = e.target.value; draw(); }, 120);
  tilt($("#shGrid"));
  draw();
}
