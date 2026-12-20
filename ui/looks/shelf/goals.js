/* Goals: the rows on Home and Stats, and the dialog that makes one. */
import { I } from "./shared.js";
const P = window.Popped;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = P.esc;

const PER = { week: "week", month: "month", year: "year" };
const KINDS = [
  ["perfect", "Finish games to 100%"],
  ["achievements", "Unlock achievements"],
  ["rare", "Unlock rare achievements"],
  ["hours", "Play for a number of hours"],
  ["new", "Start games you've never played"],
  ["next", "Finish games from your Next list"],
  ["game", "100% one game"],
];

const short = t => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const num = n => (Math.round(n * 10) / 10).toLocaleString();

function paceText(g) {
  const left = g.days_left == null ? "" : g.days_left === 0 ? "last day" : `${P.plural(g.days_left, "day")} left`;
  const run = g.streak > 1 ? `${g.streak} ${PER[g.period] || "month"}s in a row` : "";
  const what = g.most ? (g.pace === "over" ? "Over the limit" : `${num(Math.max(0, g.target - g.current))} hrs left`)
    : g.pace === "done" ? "Done!" : g.pace === "ahead" ? "On pace" : g.pace === "behind" ? "Behind" : "";
  return [what, left, run].filter(Boolean).join(" · ");
}

/* One row per goal. small = the Home panel. */
export function goalRows(goals, { small = false } = {}) {
  return goals.map(g => {
    const cls = g.most ? (g.pace === "over" ? "over" : "") : g.pace === "done" || g.pct >= 100 ? "gold" : g.pace === "behind" ? "behind" : "";
    const pct = g.most ? Math.min(100, Math.round(100 * g.current / Math.max(1, g.target))) : g.pct;
    const label = g.appid && g.type === "game" ? `<a href="#/game/${g.appid}">${esc(g.label)}</a>` : esc(g.label);
    return `<div class="sh-goal ${cls}" data-goal="${esc(g.id)}"><div><span>${label}</span><b>${num(g.current)}/${num(g.target)}</b>
        ${small ? "" : `<button class="sh-ico" data-gid="${esc(g.id)}" title="Remove goal">${I.x}</button>`}</div>
      <div class="sh-pbar ${cls}"><i style="width:${pct}%"></i></div>
      <em class="sh-goal-p">${esc(paceText(g))}${g.since ? ` <span title="Popped started counting on ${esc(P.fmtDate(g.since))}, so what you played before that this ${g.period} doesn't count">· counted since ${esc(short(g.since))}</span>` : ""}</em></div>`;
  }).join("");
}

/* The new goal dialog. Calls done() after saving. */
export async function openGoalForm(done) {
  const L = await P.data.lib();
  const games = L.games.filter(g => !g.done && !g.hidden).sort((a, b) => a.name.localeCompare(b.name));
  const played = L.games.concat(L.noach || []).filter(g => !g.hidden).sort((a, b) => (b.last_played || 0) - (a.last_played || 0)).slice(0, 200);
  const ov = P.overlay(`<div class="sh-dlg sh-gdlg"><h3>New goal</h3>
    <label>Goal<select class="sh-select" id="gType">${KINDS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
    <div class="sh-dl-row" id="gA"><label><span id="gNumL">How many</span><input class="sh-input" id="gTarget" type="number" min="1" max="100000" value="2"></label>
      <label>Every<select class="sh-select" id="gPeriod"><option value="week">week</option><option value="month" selected>month</option><option value="year">year</option></select></label></div>
    <label id="gRareL" hidden>Rarer than<select class="sh-select" id="gBelow">${[1, 5, 10, 20].map(v => `<option value="${v}" ${v === 10 ? "selected" : ""}>${v}% of players</option>`).join("")}</select></label>
    <div class="sh-dl-row" id="gH" hidden><label>Game<select class="sh-select" id="gHGame"><option value="">Any game</option>${played.map(g => `<option value="${g.appid}">${esc(g.name)}</option>`).join("")}</select></label>
      <label>Kind<select class="sh-select" id="gMost"><option value="">At least</option><option value="1">At most (a limit)</option></select></label></div>
    <div class="sh-dl-row" id="gB" hidden><label>Game<select class="sh-select" id="gGame">${games.map(g => `<option value="${g.appid}">${esc(g.name)}</option>`).join("")}</select></label>
      <label>By <span class="sh-dim">(optional)</span><input class="sh-input" id="gDeadline" type="date" min="${P.dayKey(new Date())}"></label></div>
    <p class="sh-dim small" id="gHelp"></p>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="gCancel">Cancel</button><button class="sh-btn primary" id="gSave">Add goal</button></div></div>`, "sh-goal-ov");
  const HELP = {
    hours: "Counted from Steam's playtime, which Steam updates when you close a game.",
    new: "Games you own that had no playtime when the period started.",
    next: "Games in your Next or Playing list that you finish to 100%.",
    rare: "Steam's unlock rates: the share of all owners of the game.",
  };
  const type = $("#gType", ov);
  const show = () => {
    const t = type.value;
    $("#gA", ov).hidden = t === "game"; $("#gB", ov).hidden = t !== "game";
    $("#gH", ov).hidden = t !== "hours"; $("#gRareL", ov).hidden = t !== "rare";
    $("#gNumL", ov).textContent = t === "hours" ? "Hours" : t === "achievements" || t === "rare" ? "Achievements" : "Games";
    const tgt = $("#gTarget", ov);
    if (!tgt.dataset.typed) tgt.value = { hours: 10, achievements: 20, rare: 3 }[t] || 2;
    $("#gHelp", ov).textContent = HELP[t] || "";
  };
  $("#gTarget", ov).oninput = e => { e.target.dataset.typed = 1; };
  type.onchange = show; show();
  $("#gCancel", ov).onclick = () => P.closeOverlay();
  $("#gSave", ov).onclick = async () => {
    const t = type.value;
    const goal = t === "game" ? { type: t, appid: +$("#gGame", ov).value, deadline: $("#gDeadline", ov).value || "" }
      : { type: t, target: Math.max(1, Math.round(+$("#gTarget", ov).value || 1)), period: $("#gPeriod", ov).value };
    if (t === "rare") goal.below = +$("#gBelow", ov).value;
    if (t === "hours") { if ($("#gHGame", ov).value) goal.appid = +$("#gHGame", ov).value; if ($("#gMost", ov).value) goal.most = true; }
    if (t === "game" && !goal.appid) return;
    await P.actions.addGoal(goal);
    P.closeOverlay();
    done?.();
  };
}

/* Wires the remove buttons in a list drawn by goalRows. */
export function wireGoals(el, redraw) {
  $$("[data-gid]", el).forEach(b => b.onclick = async () => {
    if (!b.classList.contains("sure")) { b.classList.add("sure"); b.title = "Click again to remove"; return; }
    await P.actions.removeGoal(b.dataset.gid); redraw();
  });
}
