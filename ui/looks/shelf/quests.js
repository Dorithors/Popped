/* Shelf: your daily and weekly challenges (the Challenges tab of the Popped profile, and the Home panel). */
import { I } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const SWAP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';
const LEFT = { daily: "Today", weekly: "This week" };
const KINDS = { pattern: "Card pattern", style: "Frame style", ring: "Level ring", backdrop: "Page backdrop" };

let redraw = null;   // The challenges on screen: they move along while you play.
P.on("unlocked", () => redraw?.());

/* "ends in 5 h" / "ends in 3 days". */
function endsIn(t) {
  const s = t - Date.now() / 1000;
  if (s < 3600) return `ends in ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `ends in ${Math.round(s / 3600)} h`;
  return `ends in ${P.plural(Math.round(s / 86400), "day")}`;
}

function row(i, kind, small) {
  const pct = Math.min(100, i.have / Math.max(1, i.target) * 100);
  const state = i.done ? "done" : i.taken ? "on" : "offer";
  return `<li class="qs-row ${state}" data-id="${esc(i.id)}" data-kind="${kind}">
    <span class="qs-tick">${i.done ? I.check : ""}</span>
    <span class="qs-main"><b>${esc(i.title)}</b>
      ${i.taken ? `<span class="qs-bar"><i style="width:${pct}%"></i></span><em>${P.nf.format(Math.min(i.have, i.target))} / ${P.nf.format(i.target)}${i.done ? ` · done ${P.fmtDate(i.done)}` : ""}</em>` : ""}</span>
    <span class="qs-xp">${i.worth} XP</span>
    ${small ? "" : i.done ? "" : `<span class="qs-acts">${i.taken ? `<button class="sh-link" data-drop>Drop</button>` : `<button class="sh-btn small" data-take>Take</button>`}
      <button class="sh-ico" data-swap title="Swap it for another">${SWAP}</button></span>`}</li>`;
}

function head(kind, d, small) {
  const bits = [LEFT[kind], endsIn(d.ends)];
  if (d.taken) bits.push(`${d.done} of ${d.taken} done`);
  if (d.streak > 1) bits.push(`${d.streak} ${kind === "daily" ? "days" : "weeks"} in a row`);
  return `<header><h${small ? 3 : 2}>${small ? LEFT[kind] : kind === "daily" ? "Daily" : "Weekly"}</h${small ? 3 : 2}><span class="sh-dim">${bits.slice(small ? 2 : 0).join(" · ")}</span></header>`;
}

export async function questsTab(root, x, onChange) {
  root.innerHTML = `<p class="sh-dim">Loading your challenges…</p>`;
  let s = await P.api.quests().catch(() => null);
  if (!root.isConnected) return;
  if (!s) { root.innerHTML = `<p class="sh-dim">Something went wrong when loading your challenges.</p>`; return; }
  let queue = Promise.resolve();
  const draw = () => {
    root.innerHTML = `<div class="qs-top"><span>Take the ones you want: only unlocks after you take one count. Taking more makes each one worth more, and finishing all you took (3 or more) gives a bonus.</span>
        <span class="qs-swaps">${P.plural(s.swaps, "swap")} left this week</span></div>
      <div class="qs-cols">${["daily", "weekly"].map(kind => {
        const d = s[kind];
        const items = [...d.items].sort((a, b) => (b.taken - a.taken) || (!!a.done - !!b.done));
        return `<section class="sh-sec qs-col">${head(kind, d)}<ol class="qs-list">${items.map(i => row(i, kind)).join("")}</ol>
          ${d.bonus ? `<p class="qs-bonus">${d.done === d.taken ? "You finished them all:" : "Finish all you took for"} +${d.bonus} XP</p>` : ""}</section>`;
      }).join("")}</div>
      ${s.log.length ? `<section class="sh-sec"><header><h2>Recently finished</h2><span class="sh-count">${P.nf.format(s.total)} in all</span></header>
        <ol class="qs-log">${s.log.slice(0, 12).map(l => `<li><b>${esc(l.title)}</b><span>+${l.xp} XP</span><time>${P.fmtDate(l.t)}</time></li>`).join("")}</ol></section>` : ""}
      ${x?.cosmetics ? `<section class="sh-sec"><header><h2>Card looks</h2><span class="sh-count">${x.cosmetics.filter(c => c.got).length} / ${x.cosmetics.length}</span></header>
        <p class="sh-dim">Challenges unlock new looks for your card and profile. Pick them in Edit card.</p>
        <div class="qs-looks">${x.cosmetics.map(c => `<div class="qs-look ${c.got ? "got" : ""}"><b>${esc(c.name)}</b><span>${esc(KINDS[c.kind])}</span>
          ${c.got ? `<em>Unlocked ${c.t ? P.fmtDate(c.t) : ""}</em>` : `<em>${esc(c.how)}</em><span class="qs-bar"><i style="width:${c.have / c.of * 100}%"></i></span>`}</div>`).join("")}</div></section>` : ""}`;
    $$(".qs-row", root).forEach(r => {
      const kind = r.dataset.kind, id = r.dataset.id;
      const run = (fn, ...a) => {   // One at a time, so quick clicks can't draw an older answer last.
        queue = queue.then(async () => {
          try { const r = await fn(kind, id, ...a); if (r?.daily) { s = r; onChange?.(); } }   // The web demo only says it can't.
          catch (e) { P.toast(e.message || String(e)); s = await P.api.quests().catch(() => s); }
          if (root.isConnected) draw();
        });
      };
      $("[data-take]", r)?.addEventListener("click", () => run(P.api.quest_take, true));
      $("[data-drop]", r)?.addEventListener("click", () => run(P.api.quest_take, false));
      $("[data-swap]", r)?.addEventListener("click", () => run(P.api.quest_swap));
    });
  };
  draw();
  redraw = () => {
    if (!root.isConnected) return;
    queue = queue.then(async () => { s = await P.api.quests().catch(() => s); if (root.isConnected) draw(); });
  };
}

/* Home: what you took, nothing when you took none (it never asks by itself). */
export async function drawQuestPanel(el) {
  const s = await P.api.quests().catch(() => null);
  if (!s || !el.isConnected) return;
  redraw = () => el.isConnected && drawQuestPanel(el);
  const parts = ["daily", "weekly"].filter(k => s[k].taken);
  el.hidden = !parts.length;
  if (!parts.length) return;
  el.innerHTML = `<header><h3>Challenges</h3><a class="sh-link" href="#/popped/challenges">All challenges</a></header>
    ${parts.map(k => `<div class="qs-p">${head(k, s[k], true)}<ol class="qs-list small">${s[k].items.filter(i => i.taken).map(i => row(i, k, true)).join("")}</ol></div>`).join("")}`;
}
