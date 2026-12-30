/* Shelf with a controller: which game a button is about, and what the buttons do here (core/pad.js does the rest). */
import { playItem } from "./menus.js";
import { statusItems } from "./backlog.js";
import { menu } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

let lib = null;
const load = async () => { try { const L = await P.data.lib(); if (L !== lib) { lib = L; P.padHints?.(); } } catch { /* Not connected yet. */ } };
/* The game the selection is about, else the one on the page. Only games you own. */
export function gameOf(el) {
  load();
  const re = P.route.name === "retro" ? -parseInt(P.route.arg) || 0 : 0, near = +el?.closest("[data-appid]")?.dataset.appid || re;
  if (near < 0) return P.retroGames.find(g => g.appid === near) || null;
  if (!lib) return null;
  const at = el?.closest("[data-appid], a[href^='#/game/'], a[href^='#/app/']");
  const page = ["game", "app"].includes(P.route.name) ? parseInt(P.route.arg) : 0;
  const id = at ? +at.dataset.appid || parseInt(at.getAttribute("href")?.split("/")[2]) : el?.closest(".sh-top, .sh-title") ? 0 : page;
  return id ? [...lib.games, ...(lib.noach || [])].find(g => g.appid === id) || null : null;
}
export const PAD = {
  extra: ".sh-ach[data-ach], .rt-ach, .sh-review-t.more",
  /* Things you can put in your own order. The left stick button picks them up. */
  moves: ".sh-bl-card, .sh-grp-b.mine > .sh-row, .sh-plan-r",
  /* The page's content first, not the tabs above it. */
  first: () => $("#shPlay") || $(".sh:not(.noside) .sh-row.on")
    || $("#shGrid .sh-cov") || $("#rtGrid .sh-cov") || $("#shMain .sh-srow :is(input, select, button, textarea)"),
  tabs: () => $$(".sh-tabs a[data-tab], #shMe").filter(a => a.offsetWidth),
  play: el => { const g = gameOf(el); if (g && !g.retro) playItem(g).on(); },
  status: el => { const g = gameOf(el); if (g) menu(el, statusItems(g)); },
  hints: el => {
    const g = gameOf(el), hasMenu = el.closest("[data-appid], a[href^='#/game/'], a[href^='#/app/'], a[href^='#/friend/']");
    return [g && !g.retro && ["x", playItem(g).label.replace("…", "")], g && ["y", "Status"], hasMenu && ["menu", "Menu"], el.matches(PAD.moves) && ["ls", "Move"], ["view", "Search"], ["lb", ["rb"], "Tabs"]];
  },
};
