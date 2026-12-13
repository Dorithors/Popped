/* Shelf: saved Library views. A view keeps the filters, sort, grouping and which games show. */
import { shownGames } from "./frame.js";
import { readLayout, saveLayout } from "./layout.js";
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;
const KEY = "shelf.views";

export function views() {
  try { const v = JSON.parse(P.kept(KEY, "[]")); return Array.isArray(v) ? v.filter(x => x?.id && typeof x.name === "string" && x.f && typeof x.f === "object") : []; } catch { return []; }
}
const save = list => P.keep(KEY, list.length ? JSON.stringify(list) : null);
export const viewById = id => views().find(v => v.id === id);
/* Filters as plain data, and back. */
export const pack = F => ({ sort: F.sort, noOnline: !!F.noOnline, ...Object.fromEntries(Object.entries(F).filter(([, v]) => v instanceof Set && v.size).map(([k, v]) => [k, [...v].sort()])) });
export function unpack(f) {
  const F = P.freshFilters();
  if (P.SORTS[f.sort]) F.sort = f.sort;
  F.noOnline = !!f.noOnline;
  for (const k of Object.keys(F)) if (F[k] instanceof Set && Array.isArray(f[k])) F[k] = new Set(f[k]);
  return F;
}
export const viewGames = (v, L) => P.filterGames(shownGames(L, { show: v.show, installed: v.installed }), unpack(v.f));
P.SHELVES.view = { title: s => viewById(s.id)?.name || "Saved view", games: (L, H, s) => { const v = viewById(s.id); return v ? viewGames(v, L) : []; } };
P.startViews = () => views().map(v => [`library/${v.id}`, v.name]);

const shelfOn = v => (S.settings.shelves || []).some(s => s.type === "view" && s.id === v.id);
const sideOn = v => !!readLayout("shelf.side").on["v:" + v.id];
async function place(v, { side, home }) {
  if (side !== sideOn(v)) {
    const L = readLayout("shelf.side");
    if (side) L.on["v:" + v.id] = true; else { delete L.on["v:" + v.id]; L.order = L.order.filter(x => x !== "v:" + v.id); }
    saveLayout("shelf.side", L);
  }
  if (home !== shelfOn(v)) {
    const rest = (S.settings.shelves || []).filter(s => !(s.type === "view" && s.id === v.id));
    const list = home ? [...rest, { type: "view", id: v.id }] : rest;
    await P.setSetting("shelves", list); S.settings.shelves = list;
  }
}
/* Name a new view, or change one. now: what Library shows. */
export function editView(v, now, done) {
  const isNew = !v;
  v ||= { id: "v" + Date.now().toString(36), name: "" };
  const ov = P.overlay(`<form class="sh-vw"><h3>${isNew ? "Save this view" : "Change view"}</h3>
    <label class="sh-vw-n">Name<input class="sh-input" id="vwName" maxlength="40" value="${esc(v.name)}" placeholder="Short and easy" autocomplete="off"></label>
    <label class="sh-vw-c"><input type="checkbox" id="vwSide" ${sideOn(v) ? "checked" : ""}>Show in the game list</label>
    <label class="sh-vw-c"><input type="checkbox" id="vwHome" ${shelfOn(v) ? "checked" : ""}>Show on Home</label>
    ${isNew ? "" : `<label class="sh-vw-c"><input type="checkbox" id="vwNow">Use the filters and sort that are on now</label>`}
    <div class="sh-goal-acts">${isNew ? "" : `<button type="button" class="sh-btn ghost" id="vwDel">Delete</button>`}<span class="sh-sp"></span>
      <button type="button" class="sh-btn ghost" id="vwNo">Cancel</button><button class="sh-btn primary">Save</button></div></form>`, "sh-goal-ov");
  $("#vwNo", ov).onclick = () => P.closeOverlay();
  $("#vwDel", ov)?.addEventListener("click", async () => {
    save(views().filter(x => x.id !== v.id)); P.closeOverlay();
    await place(v, { side: false, home: false });
    if (S.settings.start_page === `library/${v.id}`) P.setSetting("start_page", "library");
    P.toast(`Deleted “${v.name}”`); done();
  });
  $("form", ov).onsubmit = async e => {
    e.preventDefault();
    const name = $("#vwName", ov).value.trim();
    if (!name) return $("#vwName", ov).focus();
    const next = { ...v, name, ...(isNew || $("#vwNow", ov)?.checked ? now : {}) };
    const to = { side: $("#vwSide", ov).checked, home: $("#vwHome", ov).checked };
    const list = views();
    save(isNew ? [...list, next] : list.map(x => x.id === v.id ? next : x));
    P.closeOverlay();
    await place(next, to);
    done(next);
  };
  $("#vwName", ov).focus(); $("#vwName", ov).select();
}
