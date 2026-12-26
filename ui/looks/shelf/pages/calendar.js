/* Shelf: the calendar. */
import { dlWhat, dlWhen, editDeadline, evWhen } from "../dialogs.js";
import { pConnect } from "./connect.js";
import { saleOver, saleRow, wireSales } from "../sales.js";
import { I, inSteam } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* Calendar page. */
let calMonth = null;
export async function pCalendar(main) {
  if (!S.has_data) return pConnect(main);
  if (!calMonth) { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
  const C = await P.data.calendar();
  if (P.route.name !== "calendar") return;
  let events = [], sales = [], wished = 0, allSales = false, salesError = false;
  let fests = P.kept("shelf.calFests", "1") !== "0";
  const shown = () => sales.filter(e => fests || e.kind !== "fest" || e.bell);
  main.innerHTML = `<div class="sh-page sh-calpage"><div class="sh-cal-main">
      <header class="sh-cal-h"><h1 id="shCalT"></h1><button class="sh-ico" id="shCalPrev" title="Previous month">${I.left}</button><button class="sh-ico" id="shCalNext" title="Next month">${I.right}</button>
        <button class="sh-btn ghost small" id="shCalToday">Today</button><span class="sh-sp"></span>
        <div class="sh-chips"><button id="shCalFest" class="${fests ? "on" : ""}" title="Steam's smaller sales around one kind of game. Ones with your bell always show.">Themed fests</button></div>
        <span class="sh-cal-key">${P.IS_WEB ? "" : `<i class="k-sale"></i>Steam sale`}<i class="k-dl"></i>Deadline<i class="k-ev"></i>Event<i class="k-fc"></i>Forecast 100%<i class="k-pl"></i>Played</span>
        <button class="sh-btn primary small" id="shCalAdd">${I.plus}Add deadline</button></header>
      <div class="sh-cal-grid" id="shCalGrid"></div></div>
    <aside class="sh-cal-side"><section class="sh-panel" id="shCalUp"></section><section class="sh-panel" id="shCalSale"><header><h3>Steam sales</h3></header><div class="sh-dim small">Loading Steam's sale dates…</div></section><section class="sh-panel" id="shCalEv"><header><h3>Events in your games</h3></header><div class="sh-dim small">Checking Steam's event calendar…</div></section></aside></div>`;
  const grid = $("#shCalGrid");
  const saleBar = (e, t0, t1, d) => `<button class="sh-cal-it ev ${e.kind === "fest" ? "fest" : "sale"} ${e.start >= t0 ? "first" : ""} ${e.end < t1 ? "last" : ""}" data-sale="${esc(e.id)}" title="${esc(e.name)}" ${e.start >= t0 || d.getDay() === 1 ? "" : `tabindex="-1" aria-label="${esc(e.name)}"`}>${e.start >= t0 || d.getDay() === 1 ? `<span>${esc(e.name)}</span>` : ""}</button>`;
  const gameBar = (e, t0, t1, d) => `<a class="sh-cal-it ev ${e.start >= t0 ? "first" : ""} ${e.end < t1 ? "last" : ""}" href="${esc(inSteam(e.url))}" title="${esc(e.game)}: ${esc(e.title)}">${e.start >= t0 || d.getDay() === 1 ? `<span>${esc(e.game)}</span>` : "&nbsp;"}</a>`;
  /* A sale or event keeps its row for as long as it lasts, with gaps where another one ended. */
  let lanes = [];
  const bars = (t0, t1) => {
    const on = [...shown(), ...events].filter(e => e.start < t1 && e.end > t0);
    lanes = lanes.map(e => on.includes(e) ? e : null);
    for (const e of on) if (!lanes.includes(e)) { const free = lanes.indexOf(null); if (free < 0) lanes.push(e); else lanes[free] = e; }
    while (lanes.length && !lanes.at(-1)) lanes.pop();
    return lanes;
  };
  const draw = () => {
    $("#shCalT").textContent = calMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const first = new Date(calMonth), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));   // Weeks start on Monday.
    const today = P.dayKey(new Date());
    const fcBy = {}; for (const x of C.forecast.games) if (x.date) (fcBy[P.dayKey(new Date(x.date * 1000))] ||= []).push(x);
    const dlBy = {}; for (const d of C.deadlines) (dlBy[d.date] ||= []).push(d);
    const days = []; lanes = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    grid.innerHTML = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(w => `<div class="sh-cal-wd">${w}</div>`).join("") + days.map(d => {
      const k = P.dayKey(d), t0 = d.getTime() / 1000, t1 = t0 + 86400;
      const mins = C.play_days[k] || 0, unl = C.unlock_days[k] || 0;
      const items = [
        ...bars(t0, t1).map(e => !e ? `<i class="sh-cal-gap"></i>` : e.kind ? saleBar(e, t0, t1, d) : gameBar(e, t0, t1, d)),
        ...(dlBy[k] || []).map(d2 => `<button class="sh-cal-it dl ${d2.done || d2.met ? "ok" : ""}" data-dl="${esc(d2.id)}" title="${esc(dlWhat(d2))}${d2.game && d2.ach ? " · " + esc(d2.game) : ""}">${I.flag}<span>${esc(dlWhat(d2))}</span></button>`),
        ...(fcBy[k] || []).map(x => `<a class="sh-cal-it fc" href="#/game/${x.appid}" title="Forecast: ${esc(x.name)} at 100%">${I.trophy}<span>${esc(x.name)}</span></a>`)];
      const rest = items.slice(4).filter(x => !x.includes("sh-cal-gap")).length;
      return `<div class="sh-cal-d ${d.getMonth() !== calMonth.getMonth() ? "out" : ""} ${k === today ? "today" : ""}" data-day="${k}">
        <div class="sh-cal-n"><b>${d.getDate()}</b>${mins || unl ? `<span class="sh-cal-pl" title="${mins ? `Played ${P.mins ? P.mins(mins) : mins + " min"}` : ""}${mins && unl ? " · " : ""}${unl ? P.plural(unl, "unlock") : ""}">${unl ? `${I.trophy}${unl}` : ""}${mins ? "<i></i>" : ""}</span>` : ""}</div>
        <div class="sh-cal-its">${items.slice(0, 4).join("")}${rest ? `<em class="sh-cal-more">+${rest} more</em>` : ""}</div></div>`;
    }).join("");
    wireSales(grid, sales, wished, redraw);
    $$("[data-dl]", grid).forEach(b => b.onclick = e => { e.stopPropagation(); editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)); });
    $$(".sh-cal-d:not(.out)", grid).forEach(c => c.ondblclick = () => { if (P.daysUntil(c.dataset.day) >= 0) editDeadline({ date: c.dataset.day }); });
  };
  const drawSales = () => {
    const el = $("#shCalSale"); if (!el) return;
    const list = shown().filter(e => !saleOver(e)), top = allSales ? list : list.slice(0, 5);
    el.innerHTML = `<header><h3>Steam sales</h3><span class="sh-count">(${list.length})</span></header>
      ${top.map(saleRow).join("") || `<div class="sh-dim small">${salesError ? "Something went wrong when loading Steam's sale dates." : "Steam hasn't announced any dates yet."}</div>`}
      ${list.length > top.length ? `<button class="sh-btn ghost small" id="shSaleAll">Show all ${list.length}</button>` : ""}
      <div class="sh-dim small sh-cal-note">Dates from Steam. The bell reminds you when one starts.</div>`;
    wireSales(el, sales, wished, redraw);
    if ($("#shSaleAll")) $("#shSaleAll").onclick = () => { allSales = true; drawSales(); };
  };
  const redraw = () => { draw(); drawSales(); };
  const drawSide = () => {
    const up = $("#shCalUp"); if (!up) return;
    const open = C.deadlines.filter(d => !d.done && !d.met), past = open.filter(d => P.daysUntil(d.date) < 0), soon = open.filter(d => P.daysUntil(d.date) >= 0);
    const B = C.forecast.backlog;
    up.innerHTML = `<header><h3>Your deadlines</h3><span class="sh-count">(${soon.length})</span></header>
      ${[...past, ...soon].map(d => `<button class="sh-upc-r ${P.daysUntil(d.date) < 0 ? "late" : ""}" data-dl="${esc(d.id)}"><i class="sh-upc-i dl">${I.flag}</i><div><b>${esc(dlWhat(d))}</b>
        <span>${d.ach ? esc(d.game) + " · " : ""}${esc(dlWhen(d.date))}${P.daysUntil(d.date) < 0 ? " · missed" : ""}</span></div></button>`).join("")
        || `<div class="sh-dim small">No deadlines yet. Add one here, from a game page (More › Set a deadline) or from an achievement. Double-click a day to add one for that date.</div>`}
      ${C.deadlines.some(d => d.done || d.met) ? `<div class="sh-dim small sh-cal-done">${P.plural(C.deadlines.filter(d => d.done || d.met).length, "deadline")} done</div>` : ""}
      <h4 class="sh-fc-h4">Forecast</h4><div class="sh-dim small">${B.hours ? `${P.nf.format(Math.round(B.hours))} h left in ${P.plural(B.games, "started game")}; at ${(C.forecast.weekly_h || 0).toFixed(1)} h a week that's ${B.date ? "done " + esc(P.fcWhen(B.date)) : "not done any time soon"}. <a class="sh-link" href="#/stats">Details</a>` : B.games ? `${P.plural(B.games, "started game")}, none with a time to 100% yet: set your own on a game page.` : "Nothing started and unfinished."}</div>`;
    $$("[data-dl]", up).forEach(b => b.onclick = () => editDeadline(C.deadlines.find(d => d.id === b.dataset.dl)));
    const ev = $("#shCalEv"); if (!ev || !events.loaded) return;
    const now = Date.now() / 1000, live = events.filter(e => e.end > now);
    ev.innerHTML = `<header><h3>Events in your games</h3><span class="sh-count">(${live.length})</span></header>
      ${live.map(e => `<a class="sh-upc-r" href="${esc(inSteam(e.url))}"><i class="sh-upc-i ev">${I.event}</i><div><b>${esc(e.title)}</b><span>${esc(e.game)} · ${esc(evWhen(e))}${e.seasonal ? ` · ${P.plural(e.seasonal, "seasonal achievement")} left` : ""}</span></div></a>`).join("")
        || `<div class="sh-dim small">${events.error ? "Something went wrong when loading Steam's event calendar." : "No in-game events coming up."}</div>`}
      <div class="sh-dim small sh-cal-note">From Steam's event calendar, for games you track, have a deadline for or played in the last 60 days.</div>`;
  };
  $("#shCalPrev").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); draw(); };
  $("#shCalNext").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); draw(); };
  $("#shCalToday").onclick = () => { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); draw(); };
  $("#shCalFest").onclick = e => { fests = !fests; P.keep("shelf.calFests", fests ? "1" : "0"); e.currentTarget.classList.toggle("on", fests); redraw(); };
  $("#shCalAdd").onclick = () => editDeadline({});
  draw(); drawSide();
  if (P.IS_WEB) $("#shCalSale").hidden = $("#shCalFest").hidden = true;  // No live Steam data in the web demo.
  else P.data.steamSales().catch(() => ({ items: [], error: true })).then(r => {
    if (!grid.isConnected) return;
    sales = r.items || []; wished = r.wished || 0; salesError = !!r.error; redraw();
  });
  const r = await P.data.calendarEvents().catch(() => ({ items: [], error: true }));
  if (P.route.name !== "calendar" || !grid.isConnected) return;
  events = r.items || []; events.loaded = true; events.error = r.error;
  draw(); drawSide();
}
