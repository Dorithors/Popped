/* Shelf: statuses (Playing, Next, On hold, Dropped), shared by the game page, menus, game list and Backlog page. */
import { I } from "./shared.js";
const P = window.Popped;

export const KINDS = ["tracking", "next", "hold", "dropped"];
export const ICON = {
  tracking: I.star,
  next: I.clock,
  hold: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6v12M15 6v12"/></svg>`,
  dropped: I.x,
};
export const HINT = { tracking: "You're playing it now", next: "Up next, in your order", hold: "Paused for now", dropped: "You stopped playing it" };

/* The menu rows for one game: tick a status, click it again to clear it. */
export const statusItems = g => [{ header: "Status" }, ...KINDS.map(k => ({ label: P.STATUS[k], checked: g.status === k,
  on: () => P.actions.setStatus(g.appid, g.status === k ? "" : k, g.name) }))];

/* Every game in one status, in your order. */
export const statusGames = (L, kind) => [...L.games, ...(L.noach || [])].filter(g => g.status === kind && !g.hidden).sort((a, b) => a.rank - b.rank);

/* After a drag: put the game between its new neighbours in the full list (filters can hide some games). */
export async function dropAt(L, appid, kind, prevId, nextId) {
  const g = [...L.games, ...(L.noach || [])].find(x => x.appid === appid);
  const ids = statusGames(L, kind).map(x => x.appid).filter(a => a !== appid);
  let at = prevId != null && ids.includes(prevId) ? ids.indexOf(prevId) + 1 : nextId != null && ids.includes(nextId) ? ids.indexOf(nextId) : prevId != null ? ids.length : 0;
  if (g?.status !== kind) return P.actions.setStatus(appid, kind, g?.name, at, true);
  ids.splice(at, 0, appid);
  return P.actions.statusOrder(kind, ids);
}
