/* Your records (a tab on the Popped profile): a board with one line per record, and a top 10 behind each. */
import { I } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const nf = n => P.nf.format(n);
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h < 100 ? nf(Math.round(h * 10) / 10) : nf(Math.round(h))} h`;
const span = n => n < 60 ? P.plural(n, "day") : n < 700 ? P.plural(Math.round(n / 30.4), "month") : `${(n / 365).toFixed(1).replace(/\.0$/, "")} years`;
const days = n => !n ? "" : n === 1 ? "all in one day" : `${span(n)} from first to last unlock`;
const date = (t, o) => new Date(t * 1000).toLocaleDateString(undefined, o);
const BANDS = { easy: "Easy", moderate: "Moderate", hard: "Hard", brutal: "Brutal" };

/* What a line shows: [big value, title, small text] for one entry. */
function entry(l, x) {
  const on = x.t ? P.fmtDate(x.t) : "", join = (...a) => a.filter(Boolean).join(" · ");
  const most = x.src === "max" ? "at most " : "";
  switch (l.unit) {
    case "h": return [`${most ? `<small>at most</small>` : ""}${hrs(x.h)}`, x.name, join(on, days(x.days))];
    case "diff": return [`${most && x.diff < 0 ? `<small>at least</small>` : ""}${hrs(Math.abs(x.diff))}<small class="r">${x.diff < 0 ? "faster" : "slower"}</small>`, x.name, `You: ${most}${hrs(x.h)} · half of the players who got 100% needed ${hrs(x.median)} or less`];
    case "n": return [nf(x.v), l.id === "day" ? on : l.id === "week" ? `Week of ${on}` : date(x.t, { month: "long", year: "numeric" }), x.games > 1 ? `Mostly ${x.name}, ${P.plural(x.games, "game")} in all` : x.name];
    case "streak": return [P.plural(x.v, "day"), `${P.fmtDate(x.t)} to ${P.fmtDate(x.end)}`, "Every day at least one unlock"];
    case "pct": return [`${x.pct}%`, x.name, join(x.game, on)];
    case "ach": return [`${nf(x.n)}<small class="r">achievements</small>`, x.name, join(on, days(x.days))];
    case "days": return [span(x.days), x.name, on ? `Finished ${on}` : ""];
    case "gap": return [span(x.gap), x.name, join(x.last, on)];
  }
  return ["", "", ""];
}
const pic = (l, x) => l.unit === "pct" ? `<i class="rc-ic" style="background-image:url('${esc(P.cached(x.icon))}')"></i>`
  : x.appid ? P.img({ appid: x.appid, name: x.name }, "header", { cls: "rc-pic", fallback: "text" }) : `<i class="rc-ic gl">${I.streak}</i>`;

const EMPTY = {
  slow: "Fill in a time you remember, or finish a game: Popped saves your hours from now on.",
  behind: "None that Popped knows for sure.", ahead: "None yet.",
};
function line(l) {
  const x = l.top[0];
  if (!x) return `<li class="rc-row none"><span class="rc-name">${esc(l.name)}</span><span class="rc-none">${esc(EMPTY[l.id] || (l.id.startsWith("fast_") ? "No 100% here yet." : "Nothing yet."))}</span></li>`;
  const [v, title, sub] = entry(l, x);
  return `<li><button class="rc-row" data-line="${esc(l.id)}" title="See your top ${Math.min(10, l.top.length)}"><span class="rc-name">${esc(l.name)}</span>${pic(l, x)}
    <span class="rc-what"><b>${esc(title)}</b><em>${esc(sub)}</em></span><span class="rc-v">${v}</span></button></li>`;
}

export async function recordsTab(root) {
  root.innerHTML = `<p class="sh-dim">Loading your records…</p>`;
  const r = await P.api.records().catch(() => null);
  if (!root.isConnected) return;
  if (!r) { root.innerHTML = `<p class="sh-dim">Something went wrong when loading your records.</p>`; return; }
  const groups = r.groups.filter(g => r.done || g.id === "unlocks");
  root.innerHTML = `<div class="rc-top"><p>${r.done ? "Popped saves your hours when you get a 100%. For older games it only knows the most it can have been, so those say \"at most\"." : "Your 100% times show up here after your first perfect game."}</p>
      ${r.unsure.length ? `<button class="sh-btn small" id="rcFill">${I.clock}Fill in your times</button>` : ""}</div>
    ${groups.map(g => `<section class="sh-sec rc-g"><header><h2>${esc(g.name)}</h2>${g.sh ? `<a class="sh-link" href="https://steamhunters.com/">Data: Steam Hunters ${I.ext}</a>` : ""}</header><ol class="rc-list">${g.lines.map(line).join("")}</ol></section>`).join("")}`;
  const lines = new Map(r.groups.flatMap(g => g.lines).map(l => [l.id, l]));
  $$("[data-line]", root).forEach(b => b.onclick = () => top10(lines.get(b.dataset.line)));
  $("#rcFill", root)?.addEventListener("click", () => fill(r.unsure, () => recordsTab(root)));
}

function top10(l) {
  const ov = P.overlay(`<div class="sh-dlg rc-dlg"><header><h3>${esc(l.name)}</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <ol class="rc-ten">${l.top.map((x, i) => {
      const [v, title, sub] = entry(l, x), inner = `<span class="rc-n">${i + 1}</span>${pic(l, x)}<span class="rc-what"><b>${esc(title)}</b><em>${esc(sub)}</em></span><span class="rc-v">${v}</span>`;
      return `<li>${x.appid ? `<a href="#/game/${x.appid}" ${x.api ? `data-ach="${esc(`${x.appid}:${x.api}`)}"` : ""}>${inner}</a>` : `<div>${inner}</div>`}</li>`;
    }).join("")}</ol>
    <footer><span class="sh-dim">${l.all > l.top.length ? `Your top ${l.top.length} of ${nf(l.all)}` : ""}</span><button class="sh-btn" data-x>Done</button></footer></div>`);
  $$("[data-x]", ov).forEach(b => b.onclick = () => P.closeOverlay());
  $$("[data-ach]", ov).forEach(a => a.onclick = e => { if (e.ctrlKey || e.shiftKey) return; e.preventDefault(); sessionStorage.setItem("popped.openAch", a.dataset.ach); P.closeOverlay(); P.go(`game/${a.dataset.ach.split(":")[0]}`); });
}

/* Your own times for games you finished before Popped saved them. */
function fill(games, done) {
  const ov = P.overlay(`<div class="sh-dlg rc-dlg"><header><h3>Fill in your times</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <p class="sh-dim">How many hours did you need for the 100%? Leave a game empty if you don't remember.</p>
    <ol class="rc-ten">${games.map(g => `<li><label class="rc-f">${P.img(g, "header", { cls: "rc-pic", fallback: "text" })}<span class="rc-what"><b>${esc(g.name)}</b><em>${g.t ? `${P.fmtDate(g.t)} · ` : ""}at most ${hrs(g.h)}</em></span>
      <input class="sh-input" type="number" min="0.1" max="10000" step="any" data-h="${g.appid}" aria-label="Hours for ${esc(g.name)}"> h</label></li>`).join("")}</ol>
    <footer><span></span><button class="sh-btn primary" id="rcSave">Save</button></footer></div>`);
  $("[data-x]", ov).onclick = () => P.closeOverlay();
  $("#rcSave", ov).onclick = async () => {
    const set = $$("[data-h]", ov).map(i => [+i.dataset.h, parseFloat(i.value)]).filter(x => x[1] > 0);
    try { for (const [appid, h] of set) await P.api.set_time(appid, Math.min(10000, h)); }
    catch (e) { return P.toast(e.message || String(e)); }
    P.closeOverlay();
    if (set.length) { P.invalidate(); done(); }
  };
  $("[data-h]", ov)?.focus();
}

/* A broken record on the timeline: [title, small text]. */
export function recordText(m) {
  const [kind, band] = m.what.split("_"), game = `<a href="#/game/${m.appid}">${esc(m.name)}</a>`;
  const hard = band ? `${BANDS[band] || ""} ` : "";
  switch (kind) {
    case "day": case "week": case "month": return [`New record: ${nf(m.v)} unlocks in a ${kind}`, "The most until then"];
    case "rare": return [`New record: your rarest unlock, ${m.v}%`, esc(m.name)];
    case "big": return [`New record: your biggest 100%`, `${game} · ${P.plural(m.v, "achievement")}`];
    case "wait": return [`New record: your longest road to 100%`, `${game} · ${span(m.v)}`];
    case "fast": return [`New record: your fastest ${hard}100%`, `${game} · ${hrs(m.v)}`];
    case "slow": return [`New record: your longest ${hard}100%`, `${game} · ${hrs(m.v)}`];
  }
  return ["New record", ""];
}
