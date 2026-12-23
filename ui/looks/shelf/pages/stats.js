/* Shelf: Stats. */
import { pConnect } from "./connect.js";
import { cover, I, pctBar, tilt } from "../shared.js";
import { goalRows, openGoalForm, wireGoals } from "../goals.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* embedded: inside the Popped profile's Stats tab, which has the header already. */
export async function pStats(main, embedded = false) {
  if (!S.has_data) return pConnect(main);
  const [s, H] = await Promise.all([P.data.stats(), P.data.home()]);
  const T = s.totals, p = S.player || {};
  const pctAll = Math.round(T.unlocked / Math.max(1, T.total) * 100);
  const sec = (title, body, extra = "") => `<section class="sh-sec"><header><h2>${title}</h2>${extra}</header>${body}</section>`;
  main.innerHTML = `<div class="${embedded ? "" : "sh-page "}sh-statspage2">
    ${embedded ? "" : `<div class="sh-prof">
      <span class="sh-av xl" style="${p.avatar ? `background-image:url('${esc(P.cached(p.avatar))}')` : ""}">${p.avatar ? "" : esc((p.name || "?")[0])}</span>
      <div class="sh-prof-t"><h1>${esc(p.name || "You")}</h1>
        <div class="sh-prof-n">
          <div><b>${P.nf.format(T.unlocked)}</b><span>achievements · ${pctAll}% of ${P.nf.format(T.total)}</span></div>
          <div><b>${T.perfect}</b><span>perfect games of ${T.games}</span></div>
          <div><b>${T.avg}%</b><span>average completion</span></div>
          <div><b class="${s.streak.current ? "hot" : ""}">${I.streak}${s.streak.current}</b><span>day streak · best ${s.streak.best}</span></div>
          <div><b>${P.nf.format(T.hours)}</b><span>hours in games with achievements</span></div></div></div></div>`}
    <div class="sh-scols"><div>
      ${sec("Unlocks per month", `<div id="shAct" class="sh-chart"></div>`, `<select class="sh-select small" id="shRange"><option value="12">12 months</option><option value="24">24 months</option></select>`)}
      ${sec("Unlock calendar", `<div id="shHeat"></div>`, `<span class="sh-dim small">Last 26 weeks</span>`)}
      ${sec("Completion by genre", `<div id="shGenres"></div>`)}
    </div><div>
      ${sec("100% forecast", `<div id="shFc"></div>`, `<a class="sh-link" href="#/calendar">${I.cal}Calendar</a>`)}
      ${sec("Goals", `<div id="shGoals"></div>`, `<button class="sh-btn small ghost" id="shAddGoal">${I.plus}Add goal</button>`)}
      ${sec("Rarest achievements", `<div class="sh-showcase" id="shRare"></div>`)}
    </div></div>
    ${sec(`Perfect games <span class="sh-count">(${s.perfect.length})</span>`, `<div class="sh-grid sh-perfect" id="shPerfect"></div>`)}</div>`;
  const act = n => {
    const now = new Date(), months = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ y: d.getFullYear(), m: d.getMonth(), v: 0 }); }
    s.unlock_times.forEach(t => { const d = new Date(t * 1000); const b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth()); if (b) b.v++; });
    const max = Math.max(1, ...months.map(m => m.v));
    $("#shAct").innerHTML = `<div class="sh-bars">${months.map(m => `<div class="sh-bc" title="${new Date(m.y, m.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}: ${m.v}">
      <em>${m.v || ""}</em><i style="height:${m.v / max * 100}%"></i><span>${new Date(m.y, m.m, 1).toLocaleDateString(undefined, { month: "short" })}</span></div>`).join("")}</div>`;
  };
  act(12); $("#shRange").onchange = e => act(+e.target.value);
  const counts = {}; s.unlock_times.forEach(t => { const k = new Date(t * 1000).toDateString(); counts[k] = (counts[k] || 0) + 1; });
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 7 * 26 + 1 - ((start.getDay() + 6) % 7));
  let cells = "";
  for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) {
    const c = counts[d.toDateString()] || 0;
    cells += `<i class="${c === 0 ? "" : c < 2 ? "l1" : c < 4 ? "l2" : c < 8 ? "l3" : "l4"}" title="${d.toLocaleDateString()}: ${P.plural(c, "unlock")}"></i>`;
  }
  $("#shHeat").innerHTML = `<div class="sh-heat">${cells}</div>`;
  $("#shGenres").innerHTML = s.genres.map(x => `<div class="sh-hb"><span>${esc(x.genre)} <em>(${x.games})</em></span>${pctBar(x.avg)}<b>${x.avg}%</b></div>`).join("") || `<div class="sh-dim small">Needs store data.</div>`;
  $("#shRare").innerHTML = s.rarest.slice(0, 12).map(a => `<a href="#/game/${a.appid}" title="${esc(a.name)} · ${esc(a.game)} · ${P.fmtDate(a.t)}">
    <i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}">${a.icon ? "" : I.trophy}</i><em>${a.pct}%</em></a>`).join("") || `<div class="sh-dim small">No data yet.</div>`;
  const lib = S.lib?.games || [];
  $("#shPerfect").innerHTML = s.perfect.map(x => cover({ ...(lib.find(g => g.appid === x.appid) || {}), ...x, done: true })).join("") || `<div class="sh-dim small">No perfect games yet.</div>`;
  tilt($("#shPerfect"));
  drawGoals(H.goals);
  drawStatsForecast($("#shFc"));
  $("#shAddGoal").onclick = () => openGoalForm(async () => drawGoals((await P.data.home(true)).goals));
}
async function drawGoals(goals) {
  const el = $("#shGoals");
  if (!el) return;
  el.innerHTML = goals.length ? goalRows(goals) : `<div class="sh-dim small">No goals yet. Add one to see it here and on Home.</div>`;
  wireGoals(el, async () => drawGoals((await P.data.home(true)).goals));
  const past = await P.api.goal_history().catch(() => []);
  if (!past.length || !el.isConnected) return;
  const met = past.filter(r => r.met).length;
  el.insertAdjacentHTML("beforeend", `<div class="sh-ghist"><h4>Earlier · met ${met} of ${past.length}</h4>
    ${past.slice(0, 12).map(r => `<div class="sh-ghist-r ${r.met ? "met" : ""} ${r.gone ? "gone" : ""}"><i>${r.met ? I.trophy : "–"}</i>
      <span title="${esc(r.label)}">${esc(r.label.replace(/ this (week|month|year)$/, ""))}</span><em>${esc(r.period)} · ${(+r.current).toLocaleString()}/${(+r.target).toLocaleString()}</em></div>`).join("")}</div>`);
}

/* Stats: the backlog forecast. */
async function drawStatsForecast(el) {
  if (!el) return;
  const F = (await P.data.calendar().catch(() => null))?.forecast;
  if (!F || !el.isConnected) return;
  const B = F.backlog;
  let wh = Math.max(0.5, F.weekly_h || 5);
  const draw = () => {
    const when = B.hours ? Date.now() / 1000 + B.hours / wh * 7 * 86400 : null;
    const soon = F.games.filter(x => x.date).slice(0, 8);
    const act = F.games.filter(x => x.est_left_h != null && x.last_played > Date.now() / 1000 - 90 * 86400);
    const actH = act.reduce((t, x) => t + x.est_left_h, 0), actWhen = actH ? Date.now() / 1000 + actH / wh * 7 * 86400 : null;
    // No game has a time to 100%.
    const noTimes = !B.hours && B.unknown >= B.games;
    // Say when the dates use the what if hours.
    const atRate = Math.abs(wh - (F.weekly_h || 0)) > 0.05 ? ` at ${P.nf.format(wh)} h a week` : "";
    el.innerHTML = `<div class="sh-fc-sum">${noTimes
        ? `<div><b>–</b><span>${P.plural(B.games, "started game")}, none with a time to 100% yet</span></div>`
        : `<div><b>${P.nf.format(Math.round(B.hours))} h</b><span>left in ${P.plural(B.games, "started game")}${B.unknown ? ` (${B.unknown} without a time)` : ""}</span></div>`}
        <div><b>${(F.weekly_h || 0).toFixed(1)} h</b><span>a week lately, from ${esc(F.basis)}</span></div>
        <div><b>${when ? esc(P.fcWhen(when)) : "–"}</b><span>${noTimes ? "set your own times on game pages to see when they're all done" : `all of them done${atRate}`}</span></div></div>
      ${act.length ? `<div class="sh-fc-act">The ${P.plural(act.length, "game")} you played in the last 90 days (${P.nf.format(Math.round(actH))} h left): done <b>${esc(P.fcWhen(actWhen))}</b>${atRate}</div>` : ""}
      ${noTimes ? "" : `<div class="sh-fc-what"><label>What if I played <input class="sh-input" type="number" id="shFcH" min="0.5" max="100" step="0.5" value="${wh}"> hours a week</label></div>`}
      ${soon.length ? `<h4 class="sh-fc-h4">Next to finish</h4>${soon.map(x => `<a class="sh-fc-g" href="#/game/${x.appid}"><i class="sh-ficon" style="${x.icon ? `background-image:url('${esc(P.gameIcon(x))}')` : ""}"></i>
        <span>${esc(x.name)}</span><em>${x.unlocked}/${x.total_ach}</em><b>${esc(P.fcWhen(x.date))}</b></a>`).join("")}` : `<div class="sh-dim small">Play a bit so Popped can learn your pace.</div>`}`;
    if ($("#shFcH", el)) $("#shFcH", el).onchange = e => { wh = Math.max(0.5, +e.target.value || wh); draw(); };
  };
  draw();
}
