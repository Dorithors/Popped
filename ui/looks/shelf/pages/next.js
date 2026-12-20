/* Shelf: What should I hunt next? */
import { pConnect } from "./connect.js";
import { diffTag, I, pctBar } from "../shared.js";
import { openRoulette } from "../roulette.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const NX = { time: "", genre: "", ctrl: false, inst: false, diff: "", prog: "" };
export async function pNext(main) {
  if (!S.has_data) return pConnect(main);
  const L = await P.data.lib();
  const genres = L.genres.slice(0, 12).map(([g]) => g);
  const chips = (k, opts) => `<div class="sh-nx-chips">${opts.map(([v, l]) => `<button data-nx="${k}" data-v="${esc(v)}" class="${String(NX[k]) === String(v) ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`;
  // Without any times to 100%, the time question is hidden.
  const timed = L.games.filter(g => !P.finished(g) && !g.hidden && g.est_left_h != null).length;
  if (!timed) NX.time = "";
  main.innerHTML = `<div class="sh-page sh-nextpage"><h1 class="sh-nx-h">What should I hunt next?</h1>
    <div class="sh-nx-q"><label>How much time do you have?</label>${timed
      ? chips("time", [["", "Doesn't matter"], ["1", "Under an hour"], ["3", "1–3 hours"], ["10", "An evening or two"], ["long", "A long project"]])
      : `<div class="sh-dim small">Set your own time to 100% on a few game pages to pick by time.</div>`}</div>
    <div class="sh-nx-q"><label>What are you in the mood for?</label>${chips("genre", [["", "Anything"], ...genres.map(g => [g, g])])}</div>
    <div class="sh-nx-q"><label>Difficulty</label>${chips("diff", [["", "Any"], ["chill", "Easy or moderate"], ["hard", "A challenge"]])}</div>
    <div class="sh-nx-q"><label>Progress</label>${chips("prog", [["", "Any"], ["started", "Something I started"], ["new", "Something new"]])}</div>
    <div class="sh-nx-q"><label>Also</label><div class="sh-nx-chips"><button data-nx="ctrl" data-v="1" class="${NX.ctrl ? "on" : ""}">Playable with a controller</button>${L.local ? `<button data-nx="inst" data-v="1" class="${NX.inst ? "on" : ""}">Installed only</button>` : ""}</div></div>
    <div class="sh-nx-rhb"><h2 class="sh-nx-rh">Your best picks</h2><button class="sh-btn ghost small" id="shNxSpin">${I.dice}Surprise me</button></div><div id="shNxList"></div></div>`;
  let fits = [];
  const draw = () => {
    const left = g => g.est_left_h;
    const scored = [];
    for (const g of L.games) {
      if (P.finished(g) || g.hidden) continue;
      const h = left(g), why = [];
      if (NX.inst && !g.installed) continue;
      if (NX.ctrl && !["full", "partial"].includes(g.controller)) continue;
      if (NX.genre && !g.genres.includes(NX.genre)) continue;
      if (NX.prog === "started" && !g.unlocked) continue;
      if (NX.prog === "new" && g.unlocked) continue;
      if (NX.diff === "chill" && !["easy", "moderate"].includes(g.diff)) continue;
      if (NX.diff === "hard" && !["hard", "brutal"].includes(g.diff)) continue;
      let sc = 0;
      if (NX.time === "long") { if (h == null || h < 10) continue; sc += 2; }
      else if (NX.time) { const cap = +NX.time; if (h == null || h > cap * 1.25) continue; sc += 3 - Math.min(2, Math.abs(cap - h) / cap); }
      sc += { easy: 2, moderate: 1.2, hard: .4, brutal: 0, unknown: .3 }[g.diff] ?? 0;
      sc += g.pct / 40 + (g.tracked ? 1.5 : 0) + (h != null && h < 15 ? 1 : 0);
      if (g.last_played) sc += Math.max(0, 1 - (Date.now() / 1000 - g.last_played) / (86400 * 120));
      if (h != null) why.push(`≈ ${P.hrs(h)} left`);
      why.push(P.DIFF[g.diff] || "");
      if (g.unlocked) why.push(`${Math.floor(g.pct)}% done`); else why.push("not started");
      if (g.tracked) why.push("tracked");
      if (g.installed) why.push("installed");
      scored.push({ g, sc, why: why.filter(Boolean) });
    }
    scored.sort((a, b) => b.sc - a.sc);
    fits = scored.map(x => x.g);
    $("#shNxSpin").disabled = !fits.length;
    $("#shNxList").innerHTML = scored.slice(0, 8).map(({ g, why }, i) => `<a class="sh-nx-r" href="#/game/${g.appid}">
        <em class="sh-nx-n">${i + 1}</em><div class="sh-nx-img">${P.img(g, "header", { alt: g.name, fallback: "built" })}</div>
        <div class="sh-nx-t"><b>${esc(g.name)}</b><span>${why.map(esc).join(" · ")}</span>${pctBar(g.pct)}</div>${diffTag(g)}</a>`).join("")
      || `<div class="sh-empty">No games fit all of that. Try loosening a choice.${NX.time ? ` Only ${P.plural(timed, "unfinished game")} ${timed === 1 ? "has" : "have"} a time to 100%: set yours on game pages.` : ""}</div>`;
  };
  $$("[data-nx]", main).forEach(b => b.onclick = () => {
    const k = b.dataset.nx;
    NX[k] = typeof NX[k] === "boolean" ? !NX[k] : b.dataset.v;
    $$(`[data-nx="${k}"]`, main).forEach(x => x.classList.toggle("on", typeof NX[k] === "boolean" ? NX[k] : x.dataset.v === NX[k]));
    draw();
  });
  $("#shNxSpin").onclick = () => openRoulette({ games: fits });
  draw();
}
