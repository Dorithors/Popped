/* Shelf: your backlog. A column per status; drag games between them and into order. */
import { pConnect } from "./connect.js";
import { dropAt, HINT, ICON, KINDS, statusGames } from "../backlog.js";
import { sortable } from "../layout.js";
import { openRoulette } from "../roulette.js";
import { diffTag, I } from "../shared.js";
import { retroBar } from "./retro.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const card = g => `<a class="sh-bl-card" href="${P.gameHref(g.appid)}" data-appid="${g.appid}" draggable="false">
  ${P.img(g, "header", { cls: "sh-bl-art", fallback: "letter" })}
  <div class="sh-bl-b"><b>${esc(g.name)}</b>
    ${g.retro ? `<div class="sh-bl-rt">${retroBar(g)}</div><em>${esc(g.console)} · ${g.unlocked}/${g.total_ach}</em>` : g.no_ach ? `<em>No achievements</em>` : `<div class="sh-bl-p"><i style="width:${Math.max(0, Math.min(100, g.pct || 0)).toFixed(1)}%"></i></div>
    <em>${g.done ? "100%" : `${g.unlocked}/${g.total_ach}`}${g.est_left_h != null && !g.done ? ` · ${P.hrs(g.est_left_h)} left` : ""}</em>${g.done ? "" : diffTag(g)}`}</div></a>`;

export async function pBacklog(main, arg) {
  if (!S.has_data) return pConnect(main);
  // Retro games are in the same columns.
  const [steam, retro] = await Promise.all([P.data.lib(), P.retroOn() ? P.data.retro().catch(() => null) : null]);
  const L = { ...steam, games: [...steam.games, ...(retro?.games || [])] };
  if (P.route.name !== "backlog") return;
  const cols = KINDS.map(k => [k, statusGames(L, k)]), n = cols.reduce((t, c) => t + c[1].length, 0);
  main.innerHTML = `<div class="sh-page sh-blpage"><div class="sh-bl-head"><h1>Your backlog</h1>
      <span class="sh-dim">${n ? "Drag games between the columns and into your order. Playing comes first on Home and in the game list." : "Give games a status with the + buttons, from a game's page or by right-clicking one."}</span>
      <span class="sh-sp"></span><button class="sh-btn ghost" id="shSpin">${I.dice}Backlog roulette</button></div>
    <div class="sh-bl-cols">${cols.map(([k, list]) => `<section class="sh-bl-col st-${k}">
      <header><i>${ICON[k]}</i><b>${P.STATUS[k]}</b><em>${list.length || ""}</em><button class="sh-ico" data-add="${k}" title="Add a game to ${P.STATUS[k]}">${I.plus}</button></header>
      <div class="sh-bl-find" hidden><input class="sh-input" type="search" placeholder="Find a game" spellcheck="false"><div class="sh-bl-hits"></div></div>
      <div class="sh-bl-list" data-st="${k}">${list.map(card).join("")}<div class="sh-bl-empty">${HINT[k]}</div></div></section>`).join("")}</div></div>`;

  $("#shSpin").onclick = () => openRoulette();
  if (arg === "spin") { history.replaceState(null, "", "#/backlog"); P.route.arg = ""; openRoulette(); }

  sortable(main.firstElementChild, { item: ".sh-bl-card", grip: ".sh-bl-card", list: ".sh-bl-list", scroller: () => $("#shMain"), done: async el => {
    const prev = el.previousElementSibling?.closest(".sh-bl-card"), next = el.nextElementSibling?.closest(".sh-bl-card");
    await dropAt(L, +el.dataset.appid, el.parentNode.dataset.st, prev ? +prev.dataset.appid : null, next ? +next.dataset.appid : null);
  } });

  // + : find a game and add it at the end of that column.
  const all = [...L.games, ...(L.noach || [])].filter(g => !g.hidden);
  $$("[data-add]", main).forEach(b => b.onclick = () => {
    const col = b.closest(".sh-bl-col"), box = $(".sh-bl-find", col), inp = $("input", box), hits = $(".sh-bl-hits", box), kind = b.dataset.add;
    box.hidden = !box.hidden; if (box.hidden) return;
    const draw = () => {
      const q = inp.value.trim(), list = (q ? all.filter(g => P.nameHas(g, q)) : all.filter(g => !g.status && !P.finished(g) && g.last_played).sort((a, b) => b.last_played - a.last_played))
        .filter(g => g.status !== kind).slice(0, 8);
      hits.innerHTML = list.map(g => `<button data-pick="${g.appid}">${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}<span>${esc(g.name)}</span>${g.status ? `<em>${P.STATUS[g.status]}</em>` : ""}</button>`).join("")
        || `<div class="sh-dim small">No games found.</div>`;
    };
    inp.oninput = draw;
    inp.onkeydown = e => { if (e.key === "Enter") $("[data-pick]", hits)?.click(); if (e.key === "Escape") { e.stopPropagation(); box.hidden = true; } };
    hits.onclick = e => { const p = e.target.closest("[data-pick]"); if (p) { const g = all.find(x => x.appid === +p.dataset.pick); P.actions.setStatus(g.appid, kind, g.name); } };
    draw(); inp.focus();
  });
}
