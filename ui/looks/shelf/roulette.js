/* Shelf: backlog roulette. Popped picks a game for you, from the games you choose. */
import { playItem } from "./menus.js";
import { I } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const KEY = "shelf.roulette";
const POOLS = [["next", "Next"], ["tracking", "Playing"], ["hold", "On hold"], ["progress", "In progress"], ["new", "Not started"], ["all", "Every unfinished game"]];
const DIFFS = [["", "Any"], ["chill", "Easy or moderate"], ["hard", "A challenge"]];
const LOOKS = [["roll", "Covers"], ["wheel", "Wheel"]];
const skipped = new Set();   // "Not this one", until Popped restarts.

function choices() {
  let c = {}; try { c = JSON.parse(P.kept(KEY, "{}")) || {}; } catch { /* A damaged choice falls back to the normal one. */ }
  const pool = (Array.isArray(c.pool) ? c.pool : []).filter(p => POOLS.some(([k]) => k === p));
  return { picked: pool.length > 0, pool: pool.length ? pool : ["next"], tag: typeof c.tag === "string" ? c.tag : "", diff: DIFFS.some(([k]) => k === c.diff) ? c.diff : "",
    inst: !!c.inst, look: c.look === "wheel" ? "wheel" : "roll" };
}

/* Every game the roulette could pick with these choices. */
function poolOf(L, C, given) {
  const base = given || [...L.games, ...(L.noach || [])].filter(g => !g.hidden && !P.finished(g) && g.status !== "dropped" && (!g.no_ach || g.status)
    && (C.pool.includes("all") || C.pool.includes(P.status(g))));
  if (given) return base;   // What next already filtered them.
  return base.filter(g => (!C.inst || g.installed) && (!C.tag || (g.tags || []).includes(C.tag))
    && (!C.diff || (C.diff === "chill" ? ["easy", "moderate"] : ["hard", "brutal"]).includes(g.diff)));
}

/* opts.games: pick from these instead (What next). opts.from: where they came from. */
export async function openRoulette(opts = {}) {
  const L = await P.data.lib();
  const C = choices(), given = opts.games || null;
  // Until you pick, start on the first group that has games in it.
  if (!C.picked && !given) C.pool = [["next", "tracking", "progress", "new"].find(k => poolOf(L, { ...C, pool: [k] }).length) || "next"];
  const ov = P.overlay(`<div class="sh-dlg sh-rl"><div class="sh-rl-top"><h3>Backlog roulette</h3><span class="sh-sp"></span>
      <div class="sh-rl-look" role="group" aria-label="How it spins">${LOOKS.map(([k, l]) => `<button data-look="${k}" class="${C.look === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <button class="sh-ico" data-close title="Close" aria-label="Close">${I.x}</button></div>
    <div class="sh-rl-opts"></div>
    <div class="sh-rl-stage"></div>
    <div class="sh-rl-pick" hidden></div>
    <div class="sh-goal-acts"><span class="sh-dim small sh-rl-n"></span><span class="sh-sp"></span><button class="sh-btn primary sh-rl-go">${I.dice}Spin</button></div></div>`, "sh-goal-ov sh-rl-ov");
  const box = $(".sh-rl", ov), stage = $(".sh-rl-stage", ov), pickEl = $(".sh-rl-pick", ov), go = $(".sh-rl-go", ov);
  $("[data-close]", ov).onclick = () => P.closeOverlay();
  const save = () => P.keep(KEY, JSON.stringify({ ...C, pool: C.picked ? C.pool : undefined, picked: undefined }));
  let games = [], spinning = false, won = null;

  const chip = (k, v, l, on) => `<button data-k="${k}" data-v="${esc(v)}" class="${on ? "on" : ""}">${esc(l)}</button>`;
  const drawOpts = () => {
    const tags = (P.tagDefs || []).filter(t => L.games.concat(L.noach || []).some(g => (g.tags || []).includes(t.id)));
    $(".sh-rl-opts", ov).innerHTML = `
      ${given ? `<p class="sh-dim small">Picking from your choices on What next.</p>` : `<div class="sh-nx-q"><label>Pick from</label><div class="sh-nx-chips">${POOLS.map(([k, l]) => chip("pool", k, l, C.pool.includes(k))).join("")}</div></div>`}
      ${given ? "" : `${tags.length ? `<div class="sh-nx-q"><label>With your tag</label><div class="sh-nx-chips">${chip("tag", "", "Any", !C.tag)}${tags.map(t => chip("tag", t.id, t.name, C.tag === t.id)).join("")}</div></div>` : ""}
      <div class="sh-nx-q"><label>Difficulty</label><div class="sh-nx-chips">${DIFFS.map(([k, l]) => chip("diff", k, l, C.diff === k)).join("")}${L.local ? chip("inst", "1", "Installed only", C.inst) : ""}</div></div>`}`;
    games = poolOf(L, C, given);
    const left = games.filter(g => !skipped.has(g.appid)).length;
    $(".sh-rl-n", ov).innerHTML = !games.length ? "No games fit these choices."
      : `${P.plural(left, "game")} in the draw${left < games.length ? ` · <button class="sh-link" data-unskip>Put back the ${games.length - left} you skipped</button>` : ""}`;
    go.disabled = !left || spinning;
    if (!won) idle();
  };
  // Before the first spin: a few covers from the draw, or a note.
  const idle = () => {
    stage.className = "sh-rl-stage";
    stage.innerHTML = games.length ? `<div class="sh-rl-peek">${shuffle(games).slice(0, 7).map(g => P.img(g, "cover", { fallback: "built" })).join("")}</div>`
      : `<div class="sh-rl-empty">Pick some games above. Statuses come from the Backlog page, a game's page or its right-click menu.</div>`;
  };

  $(".sh-rl-opts", ov).onclick = e => {
    const b = e.target.closest("[data-k]"); if (!b || spinning) return;
    const k = b.dataset.k, v = b.dataset.v;
    if (k === "pool") {
      C.picked = true;
      if (v === "all") C.pool = ["all"];
      else { const p = C.pool.filter(x => x !== "all"); C.pool = p.includes(v) ? p.filter(x => x !== v) : [...p, v]; if (!C.pool.length) C.pool = [v]; }
    } else if (k === "inst") C.inst = !C.inst;
    else C[k] = v;
    save(); won = null; pickEl.hidden = true; drawOpts();
  };
  $(".sh-goal-acts", ov).onclick = e => { if (e.target.closest("[data-unskip]")) { games.forEach(g => skipped.delete(g.appid)); drawOpts(); } };
  $$("[data-look]", ov).forEach(b => b.onclick = () => {
    if (spinning) return;
    C.look = b.dataset.look; save();
    $$("[data-look]", ov).forEach(x => x.classList.toggle("on", x === b));
    if (won) show(won, true);
  });

  const spin = async () => {
    const draw = games.filter(g => !skipped.has(g.appid));
    if (!draw.length || spinning) return;
    spinning = true; go.disabled = true; pickEl.hidden = true;
    won = draw[Math.floor(Math.random() * draw.length)];
    await (C.look === "wheel" ? wheel(stage, draw, won) : roll(stage, draw, won));
    spinning = false;
    if (!ov.isConnected) return;
    P.sound("open");
    show(won); drawOpts();
  };
  go.onclick = spin;

  // The pick, and what you can do with it.
  const show = (g, redraw = false) => {
    if (redraw) (C.look === "wheel" ? wheel : roll)(stage, games.filter(x => x === g || !skipped.has(x.appid)), g, true);
    const play = g.installed == null && !L.local ? { label: "Play", on: () => P.actions.play(g.appid, g.name) } : playItem(g);
    const st = P.status(g);
    pickEl.hidden = false;
    pickEl.innerHTML = `<div class="sh-rl-pt"><b>${esc(g.name)}</b><span class="sh-dim">${esc(meta(g))}</span></div>
      <div class="sh-rl-acts"><button class="sh-btn sh-rl-play">${I.play}${esc(play.label)}</button>
        <button class="sh-btn ghost" data-st="tracking" ${st === "tracking" ? "disabled" : ""}>${st === "tracking" ? "In Playing" : "Put in Playing"}</button>
        <button class="sh-btn ghost" data-st="next" ${st === "next" ? "disabled" : ""}>${st === "next" ? "In Next" : "Put in Next"}</button>
        <a class="sh-btn ghost" href="#/game/${g.appid}" data-page>Game page</a>
        <span class="sh-sp"></span><button class="sh-btn ghost" data-skip>Not this one</button></div>`;
    $(".sh-rl-play", pickEl).onclick = () => { play.on(); P.closeOverlay(); };
    $$("[data-st]", pickEl).forEach(b => b.onclick = async () => {
      await P.actions.setStatus(g.appid, b.dataset.st, g.name);
      g.status = b.dataset.st; show(g);
    });
    $("[data-page]", pickEl).onclick = () => P.closeOverlay();
    $("[data-skip]", pickEl).onclick = () => { skipped.add(g.appid); won = null; drawOpts(); spin(); };
    go.innerHTML = `${I.dice}Spin again`;
  };

  drawOpts();
  go.focus();
  box.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === box) spin(); });
  if (opts.spin) spin();
}

const meta = g => [g.no_ach ? "No achievements" : g.done ? "100%" : g.unlocked ? `${g.unlocked}/${g.total_ach} achievements` : "Not started",
  g.est_left_h != null && !g.done ? `≈ ${P.hrs(g.est_left_h)} left` : "", P.DIFF[g.diff] || "", g.status ? P.STATUS[g.status] : ""].filter(Boolean).join(" · ");

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// A slice whose cover doesn't load tries the next picture, then shows its colour.
P._rlFail = el => { const l = JSON.parse(el.dataset.fb || "[]"); if (l.length) { el.setAttribute("href", l.shift()); el.dataset.fb = JSON.stringify(l); } else el.remove(); };
// Covers far off to the side must load before they roll past.
const eager = el => el.querySelectorAll("img[loading=lazy]").forEach(i => { i.loading = "eager"; });
const calm = () => !!P.lowRes || matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (el, ms) => new Promise(z => { let done = false; const end = () => { if (!done) { done = true; z(); } }; el.addEventListener("transitionend", end, { once: true }); setTimeout(end, ms + 150); });

/* Covers roll past and slow down on the pick. */
async function roll(stage, draw, won, still = false) {
  const W = 120, AT = still || calm() ? 3 : 32;
  const others = draw.length > 1 ? draw.filter(g => g !== won) : [won];
  const strip = Array.from({ length: AT + 4 }, (_, i) => i === AT ? won : others[Math.floor(Math.random() * others.length)]);
  stage.className = "sh-rl-stage roll";
  stage.innerHTML = `<div class="sh-rl-strip">${strip.map((g, i) => `<div class="sh-rl-c${i === AT ? " won" : ""}">${P.img(g, "cover", { fallback: "built" })}</div>`).join("")}</div><i class="sh-rl-mark"></i>`;
  eager(stage);
  const el = stage.firstElementChild, mid = stage.clientWidth / 2 - W / 2;
  const to = mid - AT * W + (still || calm() ? 0 : (Math.random() - .5) * (W - 30));
  if (still || calm()) { el.style.transform = `translateX(${mid - AT * W}px)`; stage.classList.add("done"); return; }
  el.style.transform = `translateX(${mid}px)`;
  el.getBoundingClientRect();
  el.style.transition = "transform 2.4s cubic-bezier(.12,.75,.15,1)";
  el.style.transform = `translateX(${to}px)`;
  await wait(el, 2400);
  el.style.transition = "transform .35s ease-out";
  el.style.transform = `translateX(${mid - AT * W}px)`;
  await wait(el, 350);
  stage.classList.add("done");
}

/* A wheel with up to 8 games; it spins and lands on the pick. */
async function wheel(stage, draw, won, still = false) {
  const others = shuffle(draw.filter(g => g !== won)).slice(0, 7);
  const list = shuffle([won, ...others]), n = list.length, at = list.indexOf(won), R = 150, step = 360 / n;
  const pt = (a, r = R) => [R + r * Math.sin(a * Math.PI / 180), R - r * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)).join(",");
  // Each slice shows the game's cover, upright along the slice and cut to its shape.
  const id = "rl" + Math.random().toString(36).slice(2, 8);
  const slice = (g, i) => {
    const a = i * step, mid = a + step / 2;
    const shape = n === 1 ? `<circle cx="${R}" cy="${R}" r="${R}"/>` : `<path d="M${R},${R} L${pt(a)} A${R},${R} 0 ${step > 180 ? 1 : 0} 1 ${pt(a + step)} Z"/>`;
    const w = n === 1 ? R * 2 : Math.min(R * 2, 2 * R * Math.sin(Math.min(step, 180) * Math.PI / 360) + 6), src = P.artSrc(g, "cover");
    return `<clipPath id="${id}${i}">${shape}</clipPath><g class="s${i % 2}${i === at ? " won" : ""}">${shape}
      <g clip-path="url(#${id}${i})"><image transform="rotate(${mid} ${R} ${R})" x="${R - w / 2}" y="0" width="${w}" height="${n === 1 ? R * 2 : R}" preserveAspectRatio="xMidYMid slice"
        href="${esc(src[0] || "")}" data-fb="${esc(JSON.stringify(src.slice(1)))}" onerror="Popped._rlFail(this)"><title>${esc(g.name)}</title></image></g>${shape.replace("/>", ' class="edge"/>')}</g>`;
  };
  stage.className = "sh-rl-stage wheel";
  stage.innerHTML = `<div class="sh-rl-wheel"><svg viewBox="0 0 ${R * 2} ${R * 2}">${list.map(slice).join("")}<circle class="hub" cx="${R}" cy="${R}" r="18"/></svg></div><i class="sh-rl-pin"></i>`;
  const svg = $("svg", stage), land = 360 - (at * step + step / 2);
  if (still || calm()) { svg.style.transform = `rotate(${land}deg)`; stage.classList.add("done"); return; }
  const turn = 360 * 5 + land + (Math.random() - .5) * step * .7;
  svg.getBoundingClientRect();
  svg.style.transition = "transform 3.2s cubic-bezier(.15,.8,.2,1)";
  svg.style.transform = `rotate(${turn}deg)`;
  await wait(svg, 3200);
  stage.classList.add("done");
}
