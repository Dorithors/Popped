/* Couch: Library. Big covers under tabs, and one panel with sorting and filters. */
import { pConnect } from "../shelf/pages/connect.js";
import { LIB_GROUPS } from "../shelf/pages/library.js";
import { viewGames, views } from "../shelf/views.js";
import { diffTag, pctBar, timeLeft } from "../shelf/shared.js";
import { bumpers } from "./home.js";
import { slide } from "./frame.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const STEP = 48;
const all = L => [...L.games, ...(L.noach || [])].filter(g => !g.hidden);
const TABS = [["all", "All games", all], ["playing", "Playing", L => all(L).filter(g => P.status(g) === "tracking")], ["progress", "In progress", L => L.games.filter(g => g.unlocked && !P.finished(g))],
  ["installed", "Installed", L => all(L).filter(g => g.installed)], ["perfect", "Perfect", L => L.games.filter(g => g.done)]];
let F = null, tab = P.kept("couch.libTab", "all"), redraw = null, Lib = null;

/* Your sort and filters, also after a restart. */
function load(L) {
  F = P.freshFilters();
  try {
    const old = JSON.parse(P.kept("couch.lib", "{}"));
    if (Object.hasOwn(P.SORTS, old.sort)) F.sort = old.sort;
    F.noOnline = !!old.noOnline;
    for (const k of Object.keys(F)) if (F[k] instanceof Set && Array.isArray(old[k])) F[k] = new Set(old[k]);
    const offered = Object.fromEntries(LIB_GROUPS(L).map(([k, , opts]) => [k, opts.map(o => o[0])]));
    for (const k of Object.keys(F)) if (F[k] instanceof Set) F[k] = new Set([...F[k]].filter(v => offered[k]?.includes(v)));   // Gone since then, like a tag.
  } catch { /* ignore */ }
}
const save = () => P.keep("couch.lib", JSON.stringify({ sort: F.sort, noOnline: F.noOnline, ...Object.fromEntries(Object.entries(F).filter(([, v]) => v instanceof Set && v.size).map(([k, v]) => [k, [...v]])) }));

const cover = g => `<a class="cx-cov ${g.done ? "is-done" : ""} ${g.installed === false ? "not-inst" : ""}" href="#/game/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
  <span class="p">${P.img(g, "cover", { fallback: "built", alt: g.name })}</span>${g.total_ach ? pctBar(g.pct, g.done ? "gold" : "") : ""}</a>`;

export async function cLibrary(main, arg) {
  if (!S.has_data) return pConnect(main);
  const L = Lib = await P.data.lib();
  if (!F) load(L);
  const tabs = [...TABS, ...views().map(v => ["v:" + v.id, v.name, () => viewGames(v, L)])];
  if (arg) { tab = "v:" + arg; history.replaceState(null, "", "#/library"); P.route.arg = ""; }
  if (!tabs.some(([id]) => id === tab)) tab = "all";
  main.innerHTML = `<div class="cx-lib"><nav class="cx-tabs pad-skip"><i class="lb"></i>${tabs.map(([id, l, fn]) => `<button data-t="${esc(id)}">${esc(l)} <em>${P.nf.format(fn(L).length)}</em></button>`).join("")}<i class="rb"></i>
      <button class="cx-sort" id="cxSort"></button></nav>
    <div class="cx-covers" id="cxCovers"></div><div class="cx-info" id="cxInfo"></div></div>`;
  const nav = $(".cx-tabs", main), grid = $("#cxCovers", main), info = $("#cxInfo", main);
  bumpers(nav);
  let list = [], at = 0, seen = null;
  const more = () => {
    grid.insertAdjacentHTML("beforeend", list.slice(at, at + STEP).map(cover).join("")); at += STEP;
    seen?.disconnect();
    if (at < list.length && grid.lastElementChild) { seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { root: main, rootMargin: "900px 0px" }); seen.observe(grid.lastElementChild); }
  };
  redraw = () => {
    if (!grid.isConnected) return;
    $$("[data-t]", nav).forEach(b => b.classList.toggle("on", b.dataset.t === tab));
    $("[data-t].on", nav)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const n = P.filterCount(F);
    $("#cxSort", nav).innerHTML = `${esc(P.SORTS[F.sort]?.[0] || "Sort")}${n ? ` · ${P.plural(n, "filter")}` : ""}`;
    list = P.filterGames(tabs.find(([id]) => id === tab)[2](L), F); at = 0; grid.innerHTML = "";
    info.innerHTML = "";
    if (list.length) more(); else grid.innerHTML = `<div class="cx-none"><p class="cx-dimt">No games here${n ? " with these filters" : ""}.</p>${n ? `<button class="sh-btn" id="cxNoF">Clear the filters</button>` : ""}</div>`;
    const c = $("#cxNoF", grid); if (c) c.onclick = clear;
  };
  $$("[data-t]", nav).forEach(b => b.onclick = () => {
    const at = x => tabs.findIndex(([id]) => id === x);
    slide(grid, at(b.dataset.t) - at(tab)); tab = b.dataset.t; P.keep("couch.libTab", tab); main.scrollTop = 0; redraw(); });
  $("#cxSort", nav).onclick = libFilter;
  const about = el => {
    const g = el && list.find(x => x.appid === +el.dataset.appid);
    if (g) info.innerHTML = `<b>${esc(g.name)}</b>${g.total_ach ? `<span>${g.unlocked}/${g.total_ach} · ${Math.floor(g.pct)}%</span>${g.done ? `<span class="gold">Perfect</span>` : diffTag(g)}${!g.done && g.est_left_h != null ? `<span>${timeLeft(g)}</span>` : ""}` : "<span>No achievements</span>"}<span>${P.hrs(g.playtime_h)} played</span>${g.installed ? "<span>Installed</span>" : ""}`;
  };
  grid.addEventListener("mouseover", e => about(e.target.closest(".cx-cov")));   // A controller's selection counts as hovering.
  const mine = redraw; main._back = () => { redraw = mine; };
  redraw();
}
function clear() { const sort = F.sort; F = P.freshFilters(); F.sort = sort; save(); redraw?.(); }

/* Y: sorting and filters in one panel. */
export function libFilter() {
  const L = Lib; if (!L || !F) return;
  const timed = L.games.some(g => g.est_left_h != null || g.c100_h != null), scored = all(L).some(g => g.score);
  const sorts = Object.entries(P.SORTS).filter(([k]) => (timed || !["left", "c100"].includes(k)) && (scored || k !== "score"));
  const groups = LIB_GROUPS(L).filter(([k]) => F[k] instanceof Set);
  const ov = P.overlay(`<h2>Filter and sort</h2><div class="cx-fcols"><section><h3>Sort by</h3>${sorts.map(([k, [l]]) => `<label class="cx-opt"><input type="radio" name="cxSort" value="${k}" ${F.sort === k ? "checked" : ""}>${esc(l)}</label>`).join("")}</section>
    <section><h3>Filters</h3><label class="cx-opt"><input type="checkbox" data-online ${F.noOnline ? "checked" : ""}>Hide games with online achievements left</label>
      ${groups.map(([k, l, opts]) => `<details ${F[k].size ? "open" : ""}><summary>${esc(l)}<em>${F[k].size || ""}</em></summary>${opts.map(([v, lab, n]) => `<label class="cx-opt"><input type="checkbox" data-k="${k}" value="${esc(v)}" ${F[k].has(v) ? "checked" : ""}>${esc(lab)}${n != null ? `<em>${n}</em>` : ""}</label>`).join("")}</details>`).join("")}</section></div>
    <div class="cx-fend"><button class="sh-btn ghost" data-clear>Clear filters</button><button class="sh-btn primary" data-x>Done</button></div>`, "cx-filter");
  const apply = () => { save(); redraw?.(); };
  $$("[name=cxSort]", ov).forEach(r => r.onchange = () => { F.sort = r.value; apply(); });
  $("[data-online]", ov).onchange = e => { F.noOnline = e.target.checked; apply(); };
  $$("[data-k]", ov).forEach(b => b.onchange = () => {
    const s = F[b.dataset.k]; b.checked ? s.add(b.value) : s.delete(b.value);
    $("summary em", b.closest("details")).textContent = s.size || ""; apply();
  });
  $("[data-clear]", ov).onclick = () => { clear(); libFilter(); };
  $("[data-x]", ov).onclick = () => P.closeOverlay();
}
