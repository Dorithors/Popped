/* Shelf: the easter eggs, one per theme. They only start when you find them, and nothing about your games changes. */
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const skin = () => document.documentElement.dataset.skin || "";
function find(id) {
  const f = P.eggsFound(); if (!f.includes(id)) P.keep("shelf.eggs", [...f, id].join(","));
  if (P.secretFound() && !P.kept("shelf.secret") && !waiting) { waiting = true; reveal(); }
}

const pick = list => list[Math.floor(Math.random() * list.length)];
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const wait = ms => new Promise(r => setTimeout(r, ms));
const busy = () => !!document.querySelector(".pc-overlay, .pc-vid, .pk, .pc-cel, .pc-tour-hole");
const games = async () => S.has_data ? (await P.data.lib()).games : [];
const myName = () => S.player?.name || "Player 1";

/* The eggs' own stylesheet loads with the first egg. */
let css = null, waiting = false;
const style = () => css ||= new Promise(done => {
  const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./eggs.css", import.meta.url).href });
  l.onload = l.onerror = done; document.head.appendChild(l);
});
/* A panel that gives its keys back when it closes. */
async function panel(id, html, keys) {
  await style();
  if (skin() !== id || busy()) return null;
  find(id);
  const ov = P.overlay(html, `egg egg-${id}`);
  const onKey = e => {
    if (!ov.isConnected) return document.removeEventListener("keydown", onKey, true);
    if (e.key !== "Escape") keys?.(e);
  };
  if (keys) document.addEventListener("keydown", onKey, true);
  return ov;
}

/* The empty background: nothing with a colour or picture between it and the click. */
function onBackdrop(e) {
  if (document.documentElement.hasAttribute("data-pic")) return false;
  for (let p = e.target; p && p !== document.body; p = p.parentElement) {
    if (p.matches("a, button, input, select, textarea, label, img, h1, h2, h3, [data-appid], .sh-top, .sh-title, .sh-foot, .sh-side")) return false;
    const s = getComputedStyle(p);
    if (s.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor)) return false;
  }
  return true;
}

/* ---------------- Glass: shake the page ---------------- */
const EDGE = 14;
let jelly = null;
function grab(e) {
  if (e.button || jelly || busy()) return;
  const el = e.target.closest(".sh-page, .sh-game, .sh-set") || $("#shMain > :is(.sh-page, .sh-game, .sh-set)") || $("#shMain :is(.sh-set)");
  if (!el || !$("#shMain").contains(e.target)) return;
  const r = el.getBoundingClientRect(), x = e.clientX, y = e.clientY;
  const near = (x > r.left - EDGE && x < r.left + EDGE) || (x > r.right - EDGE && x < r.right + EDGE) || (y > r.top - EDGE && y < r.top + EDGE) || (y > r.bottom - EDGE && y < r.bottom + EDGE);
  if (!near || x < r.left - EDGE || x > r.right + EDGE || y < r.top - EDGE || y > r.bottom + EDGE || e.target.closest("a, button, input, select, textarea")) return;
  e.preventDefault();
  const j = jelly = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, held: true, turns: 0, dir: 0 };
  let last = x, t0 = performance.now();
  // The wobble turns around what you see, also on a long page.
  const main = $("#shMain").getBoundingClientRect();
  el.style.transformOrigin = `50% ${Math.round((Math.max(r.top, main.top) + Math.min(r.bottom, main.bottom)) / 2 - r.top)}px`;
  el.style.willChange = "transform"; document.documentElement.style.cursor = "grabbing";
  const move = m => {
    j.tx = Math.max(-90, Math.min(90, (m.clientX - x) * .5)); j.ty = Math.max(-40, Math.min(40, (m.clientY - y) * .3));
    const d = Math.sign(m.clientX - last);
    if (Math.abs(m.clientX - last) > 12) { if (d && d !== j.dir) { j.dir = d; if (++j.turns === 4) find("glass"); } last = m.clientX; }
  };
  const up = () => { j.held = false; j.tx = j.ty = 0; removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("blur", up); document.documentElement.style.cursor = ""; };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("blur", up);
  const step = now => {
    let dt = Math.min(.05, (now - t0) / 1000); t0 = now;
    const stiff = j.held ? 260 : 170, damp = j.held ? 13 : 5.5;    // Let go and it keeps wobbling.
    for (; dt > 0; dt -= .008) { const h = Math.min(dt, .008); j.vx += ((j.tx - j.x) * stiff - j.vx * damp) * h; j.vy += ((j.ty - j.y) * stiff - j.vy * damp) * h; j.x += j.vx * h; j.y += j.vy * h; }
    const k = Math.min(1, j.turns / 4), lim = (v, n) => Math.max(-n, Math.min(n, v));
    const skx = lim(j.vx * -.006, 9) * (.35 + .65 * k), sky = lim(j.vy * .006, 5) * (.35 + .65 * k), sq = lim(Math.abs(j.vx) * .00005, .06) * k;
    el.style.transform = `translate(${j.x.toFixed(2)}px, ${j.y.toFixed(2)}px) skew(${skx.toFixed(3)}deg, ${sky.toFixed(3)}deg) scale(${(1 + sq).toFixed(4)}, ${(1 - sq).toFixed(4)})`;
    if (el.isConnected && (j.held || Math.abs(j.x) + Math.abs(j.y) > .3 || Math.abs(j.vx) + Math.abs(j.vy) > 4)) return requestAnimationFrame(step);
    up(); el.style.transform = el.style.transformOrigin = el.style.willChange = ""; jelly = null;
  };
  requestAnimationFrame(step);
}

/* ---------------- Old web: your page in 2001 ---------------- */
const SMILE = { done: ["thx 4 finishing me!!! u r the best", "100% baby!!! ur name is on my wall 4ever", "never 4get the last achievement... it took u ages lol"],
  close: ["only N left... what r u waiting 4???", "N more & we r done. plz come back", "so close!!! N to go :)"],
  some: ["we had fun, rite? call me", "nice site!! u still have N things 2 do here tho", "greetz from ur library"],
  none: ["u bought me in a sale and never said hi :(", "hello??? is this thing on", "still in my shrink wrap lol", "first!!! oh wait u never started me"] };
async function homepage() {
  const L = await games(), by = f => L.filter(f), said = new Set();
  const line = (g, kind, n) => { const left = SMILE[kind].filter(x => !said.has(x)), m = pick(left.length ? left : SMILE[kind]); said.add(m); return { g, m: m.replace("N", n) }; };
  const take = (list, n) => [...list].sort(() => Math.random() - .5).slice(0, n);
  const book = [...take(by(g => g.done), 2).map(g => line(g, "done")), ...take(by(g => !g.done && g.unlocked && g.left <= 8), 2).map(g => line(g, "close", g.left)),
    ...take(by(g => !g.done && g.unlocked && g.left > 8), 1).map(g => line(g, "some", g.left)), ...take(by(g => !g.unlocked), 2).map(g => line(g, "none"))].sort(() => Math.random() - .5);
  const total = L.reduce((n, g) => n + g.unlocked, 0), top = [...L].sort((a, b) => b.playtime_h - a.playtime_h).slice(0, 5), name = myName();
  const ov = await panel("web", `<div class="egw">
    <div class="egw-bar"><b>${esc(name)}'s Home Page - Popped Navigator</b><button data-x aria-label="Close">×</button></div>
    <div class="egw-url">Address <span>http://www.popped-fans.example/~${esc(name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "player1")}/index2_new_FINAL.html</span></div>
    <div class="egw-page">
      <h1>${[..."~*~ Welcome to " + name + "'s page ~*~"].map((c, i) => `<span style="color:hsl(${i * 14 % 360} 100% 60%)">${esc(c)}</span>`).join("")}</h1>
      <div class="egw-mq"><span>*** NEW!!! Now with ${P.plural(L.length, "game")} *** Best viewed with your eyes *** Do not turn off your modem ***</span></div>
      <div class="egw-con"><i></i><b>THIS PAGE IS UNDER CONSTRUCTION</b><i></i></div>
      <div class="egw-cols"><div>
        <h2>My top 5 games of all time</h2>
        <ol>${top.map(g => `<li><a href="#/game/${g.appid}">${esc(g.name)}</a> <small>(${Math.round(g.playtime_h)} hrs, mom doesn't know)</small></li>`).join("") || "<li>none yet, my PC is at the repair shop</li>"}</ol>
        <h2>About me</h2><p>Hi!!! I'm ${esc(name)} and I collect achievements. ${P.plural(L.filter(g => g.done).length, "perfect game")} so far. Email me if you have cheat codes (no viruses plz).</p>
        <div class="egw-cnt"><span>You are visitor</span><b>${[...String(Math.max(1, total)).padStart(7, "0")].map(d => `<i>${d}</i>`).join("")}</b><small>since 2001 (and every one of them is an achievement of yours)</small></div></div>
      <div><h2>Guestbook</h2><div class="egw-book">${book.map(x => `<div><a href="#/game/${x.g.appid}">${esc(x.g.name)}</a> wrote:<p>${esc(x.m)}</p></div>`).join("") || "<div><p>Nobody signed yet. Refresh from Steam first!</p></div>"}</div>
        <button class="egw-btn" data-sign>Sign my guestbook!</button></div></div>
      <div class="egw-ring">[ <a data-ring>&lt;&lt; Prev</a> | <b>The Achievement WebRing</b> | <a data-ring>Random</a> | <a data-ring>Next &gt;&gt;</a> ]</div>
    </div></div>`);
  if (!ov) return;
  ov.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-x]") || t.closest('a[href^="#/"]')) P.closeOverlay();
    else if (t.matches("[data-ring]") && L.length) { P.closeOverlay(); P.go("game/" + pick(L).appid); }
    else if (t.matches("[data-sign]")) { t.textContent = pick(["Error 404: pen not found", "The guestbook is full", "Please enable cookies (chocolate chip)"]); }
  });
}

/* ---------------- Desktop 95: the pile of errors ---------------- */
const ERRORS = [["Popped", "Popped has performed an achievement and will be rewarded."], ["Backlog.exe", "Not enough free time to complete this operation."], ["Keyboard", "Keyboard not found. Press F1 to unlock it."],
  ["Sale", "A sale has started. Your wallet has encountered a problem."], ["Popped", "Are you sure you want to be this good?"], ["Printer", "PC LOAD TROPHY"], ["Memory", "Out of memory. You already forgot that one achievement."],
  ["Backlog.exe", "The backlog is not responding. It never was."], ["Error", "An error has occurred while showing the previous error."], ["Popped", "This window was left here on purpose."], ["Clock", "It is now 3:00 AM. Just one more achievement?"],
  ["Popped", "Task failed successfully."], ["Recycle Bin", "Your free time is in the Recycle Bin. Restore?"], ["Error", "Everything is fine. Please panic."]];
let clicks = [], boxes = null;
function teal(e) {
  if (boxes || busy() || !onBackdrop(e)) return;
  clicks = [...clicks.filter(t => e.timeStamp - t < 3000), e.timeStamp];
  if (clicks.length >= 4) { clicks = []; errors(); }
}
async function errors() {
  await style();
  if (skin() !== "desktop" || boxes) return;
  find("desktop");
  const layer = boxes = document.createElement("div"); layer.className = "egd"; document.body.appendChild(layer);
  let n = 0, x = innerWidth / 2 - 160, y = Math.max(40, innerHeight / 2 - 190), ending = false;
  const add = () => {
    const [title, text] = ERRORS[n % ERRORS.length], w = document.createElement("div"); n++;
    w.className = "egd-w"; w.setAttribute("role", "alertdialog"); w.style.cssText = `left:${Math.round(x)}px;top:${Math.round(y)}px;z-index:${n}`;
    w.innerHTML = `<header><b>${esc(title)}</b><button aria-label="Close">×</button></header><div><i></i><p>${esc(text)}</p></div><footer><button data-ok>OK</button></footer>`;
    x += 26; y += 24; if (y > innerHeight - 190) { y = 50; x -= 180; } if (x > innerWidth - 340) x = 30;
    w.querySelectorAll("button").forEach(b => b.onclick = next); layer.appendChild(w); w.querySelector("[data-ok]").focus({ preventScroll: true });
  };
  const close = async () => {
    if (ending) return; ending = true;
    for (const w of [...layer.children].reverse()) { w.remove(); await wait(70); }
    layer.remove(); boxes = null; removeEventListener("keydown", esc95, true); removeEventListener("hashchange", close);
  };
  const next = async () => { if (ending) return; if (n >= ERRORS.length) return close(); for (let i = Math.min(ERRORS.length - n, n < 3 ? 1 : 2); i > 0; i--) { add(); await wait(90); } };
  const esc95 = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  addEventListener("keydown", esc95, true); addEventListener("hashchange", close);
  add();
}

/* ---------------- Handheld: snake ---------------- */
const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
let at = 0;
function code(e) {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.("input, textarea, select") || busy()) { at = 0; return; }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  at = k === CODE[at] ? at + 1 : k === CODE[0] ? (at === 2 ? 2 : 1) : 0;
  if (at > 8) { e.preventDefault(); e.stopPropagation(); }
  if (at === CODE.length) { at = 0; snake(); }
}
async function snake() {
  const W = 20, H = 15, C = 24, DIR = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  const st = S.has_data ? await P.data.stats().catch(() => null) : null;
  const icons = (st?.rarest || []).slice(0, 24).filter(a => a.icon).map(a => Object.assign(new Image(), { src: P.cached ? P.cached(a.icon) : a.icon, title: a.name }));
  let body, dir, turns, food, icon, score, over, timer, best = +P.kept("shelf.snake", 0) || 0;
  const ov = await panel("handheld", `<div class="egs"><header><b>SNAKE</b><span data-s></span><span data-b></span></header><canvas width="${W * C}" height="${H * C}"></canvas><footer data-m></footer></div>`, e => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (DIR[k]) { turns.push(DIR[k]); if (turns.length > 3) turns.shift(); }
    else if ((k === "Enter" || k === " ") && over) start(); else return;
    e.preventDefault(); e.stopPropagation();
  });
  if (!ov) return;
  const g = ov.querySelector("canvas").getContext("2d"), say = (k, t) => ov.querySelector(`[data-${k}]`).textContent = t;
  const place = () => { do food = [rnd(0, W - 1), rnd(0, H - 1)]; while (body.some(b => b[0] === food[0] && b[1] === food[1])); icon = icons.length ? pick(icons) : null; };
  const draw = () => {
    g.fillStyle = "#b7d44c"; g.fillRect(0, 0, W * C, H * C);
    g.fillStyle = "#a9c842"; for (let y = 0; y < H; y++) for (let x = y % 2; x < W; x += 2) g.fillRect(x * C, y * C, C, C);
    if (icon?.complete && icon.naturalWidth) g.drawImage(icon, food[0] * C, food[1] * C, C, C); else { g.fillStyle = "#12330f"; g.fillRect(food[0] * C + 6, food[1] * C + 6, C - 12, C - 12); }
    g.strokeStyle = "#12330f"; g.lineWidth = 2; g.strokeRect(food[0] * C + 1, food[1] * C + 1, C - 2, C - 2);
    body.forEach(([x, y], i) => { g.fillStyle = i ? "#3c6b2f" : "#12330f"; g.fillRect(x * C + 1, y * C + 1, C - 2, C - 2); });
    g.fillStyle = "#b7d44c"; const [hx, hy] = body[0], [dx, dy] = dir, s = dx ? [0, 6] : [6, 0];
    for (const m of [-1, 1]) g.fillRect(hx * C + 10 + dx * 5 + s[0] * m, hy * C + 10 + dy * 5 + s[1] * m, 4, 4);
  };
  const tick = () => {
    if (!ov.isConnected || skin() !== "handheld") return;
    const t = turns.shift(); if (t && (t[0] + dir[0] || t[1] + dir[1])) dir = t;
    const head = [body[0][0] + dir[0], body[0][1] + dir[1]], eats = head[0] === food[0] && head[1] === food[1];
    if (head[0] < 0 || head[1] < 0 || head[0] >= W || head[1] >= H || body.slice(0, eats ? undefined : -1).some(b => b[0] === head[0] && b[1] === head[1])) {
      over = true; const record = score > best; if (record) { best = score; P.keep("shelf.snake", best); }
      say("b", `BEST ${best}`); return say("m", record ? `NEW RECORD! ENTER = AGAIN` : `GAME OVER. ENTER = AGAIN`);
    }
    body.unshift(head);
    if (eats) { score++; say("s", `UNLOCKED ${score}`); say("m", icon?.title || "ACHIEVEMENT EATEN"); if (body.length < W * H) place(); } else body.pop();
    draw(); timer = setTimeout(tick, Math.max(65, 150 - score * 3));
  };
  const start = () => { clearTimeout(timer); body = [[8, 7], [7, 7], [6, 7]]; dir = [1, 0]; turns = []; score = 0; over = false; place(); say("s", "UNLOCKED 0"); say("b", `BEST ${best}`); say("m", "EAT THE ACHIEVEMENTS"); draw(); timer = setTimeout(tick, 600); };
  start();
}

/* ---------------- RPG menu: a wild Backlog ---------------- */
async function battle() {
  const L = await games(), left = L.filter(g => !g.done), perfect = L.filter(g => g.done), pile = [...left].sort((a, b) => a.unlocked - b.unlocked).slice(0, 5);
  let hp = 100, foe = 100, turn = false;
  const ov = await panel("rpg", `<div class="egr"><div class="egr-top"><div class="egr-st"><b>BACKLOG</b><small>Lv. ${Math.max(1, left.length)}</small><u><i data-f></i></u></div>
      <div class="egr-foe">${pile.map((g, i) => `<span style="--i:${i}">${P.img(g, "cover", { fallback: "built", alt: "" })}</span>`).join("") || `<span></span>`}<em></em></div></div>
    <div class="egr-st me"><b>${esc(myName())}</b><small>Lv. ${Math.max(1, perfect.length)}</small><u><i data-h></i></u></div>
    <div class="egr-box"><p data-t aria-live="polite"></p><div class="egr-m"><button data-a="fight">Fight</button><button data-a="item">Use Item</button><button data-a="run">Run</button></div></div></div>`, e => {
    if (!/^Arrow/.test(e.key)) return;
    const b = [...ov.querySelectorAll(".egr-m button")], i = b.indexOf(document.activeElement);
    b[(i + (/Down|Right/.test(e.key) ? 1 : b.length - 1)) % b.length]?.focus(); e.preventDefault(); e.stopPropagation();
  });
  if (!ov) return;
  const q = s => ov.querySelector(s), alive = () => ov.isConnected, foeEl = q(".egr-foe");
  const bars = () => { q("[data-f]").style.width = Math.max(0, foe) + "%"; q("[data-h]").style.width = Math.max(0, hp) + "%"; };
  const say = async (t, ms = 1300) => { q("[data-t]").textContent = t; await wait(ms); };
  const hit = el => { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); };
  const menu = on => { turn = on; q(".egr-m").classList.toggle("off", !on); if (on) q(".egr-m button").focus({ preventScroll: true }); };
  const end = async text => { await say(text, 2600); if (alive()) P.closeOverlay(); };
  const foeTurn = async () => {
    const [t, d] = pick([["Backlog used Winter Sale! It's super effective!", rnd(14, 22)], [`Backlog used Free Weekend! You lost ${rnd(2, 9)} hours!`, rnd(9, 16)], ["Backlog used One More Game! You feel tired.", rnd(8, 14)], ["Backlog just sits there. It has all the time in the world.", 0],
      [`Backlog shows you ${left.length ? pick(left).name : "an empty shelf"}. You feel guilty.`, rnd(6, 12)]]);
    hp -= d; bars(); if (d) hit(q(".egr-st.me")); await say(t, 1700);
    if (!alive()) return;
    if (hp <= 0) return end("You fell asleep at your desk. The Backlog wins... this time.");
    q("[data-t]").textContent = "What will you do?"; menu(true);
  };
  ov.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (!a || !turn) return;
    menu(false);
    if (a === "fight") {
      const d = rnd(12, 26), g = perfect.length ? pick(perfect).name : "Good Intentions";
      foe -= d; bars(); hit(foeEl); await say(`You used ${g}! ${pick(["A solid hit!", "Critical hit!", "The pile wobbles!", "One less excuse!"])}`, 1500);
      if (!alive()) return;
      if (foe <= 0) { foeEl.classList.add("gone"); await say("The Backlog fainted!", 1500); if (alive()) end(`You gained 0 XP. ${P.plural(left.length, "game")} still waiting in your library.`); return; }
    } else if (a === "item") {
      const [t, d] = pick([["You drank a Coffee. It's 3 AM now. +25 HP", 25], ["You ate a Cold Pizza Slice. +15 HP", 15], ["You used Wishlist. The Backlog grew!", 0], ["You used a Guide. Nobody has to know. +20 HP", 20]]);
      hp = Math.min(100, hp + d); if (!d) foe = Math.min(100, foe + 20); bars(); await say(t, 1500);
    } else await say(pick(["Can't escape!", "You tried to run. Your library is in every room.", "You closed Popped in your mind. It didn't help.", "The Backlog blocks the door!"]), 1500);
    if (alive()) foeTurn();
  });
  bars(); menu(false); await say("A wild BACKLOG appears!", 1500);
  if (alive()) { q("[data-t]").textContent = "What will you do?"; menu(true); }
}

/* ---------------- Media player: the equalizer ---------------- */
let dancing = null;
async function dance() {
  if (dancing) return dancing();
  if (!$(".sh-statspage2")) P.go("popped/stats");
  for (let i = 0; i < 40 && !$(".sh-bc i"); i++) await wait(50);
  const bars = $$(".sh-bc i"); if (!bars.length || skin() !== "player" || dancing) return;
  find("player");
  const full = bars[0].closest(".sh-bars").clientHeight - 44, hz = m => 440 * 2 ** ((m - 69) / 12), BEAT = 60 / 132 / 2, STEPS = 128;
  const volume = Math.max(0, Math.min(1, S.settings?.notify?.volume ?? .8)) * .3;
  const ac = new AudioContext(), out = ac.createGain(), an = ac.createAnalyser();
  an.fftSize = 256; an.smoothingTimeConstant = .55; out.gain.value = volume; an.connect(out); out.connect(ac.destination);
  const note = (m, t, dur, gain, type) => { const o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.value = hz(m); v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(v); v.connect(an); o.start(t); o.stop(t + dur); };
  const noise = ac.createBuffer(1, ac.sampleRate * .2, ac.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const drum = (t, gain, dur, cut) => { const b = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); b.buffer = noise; f.type = "highpass"; f.frequency.value = cut; v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(.001, t + dur); b.connect(f); f.connect(v); v.connect(an); b.start(t); b.stop(t + dur); };
  const kick = t => { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .12); v.gain.setValueAtTime(.9, t); v.gain.exponentialRampToValueAtTime(.001, t + .16); o.connect(v); v.connect(an); o.start(t); o.stop(t + .17); };
  // Am F C G, with a small melody on top.
  const ROOT = [45, 41, 48, 43], CHORD = [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]], TUNE = "e.ega.g.e.d.c.d.e.ega.b.c.b.a.g.", KEYS = { c: 84, d: 86, e: 88, g: 91, a: 93, b: 95 };
  const t0 = ac.currentTime + .06;
  for (let i = 0; i < STEPS; i++) {
    const t = t0 + i * BEAT, bar = Math.floor(i / 8) % 4, last = i >= STEPS - 4;
    if (last) { if (i === STEPS - 4) [57, 69, 72, 76, 81].forEach(m => note(m, t, 1.2, .16, "triangle")); continue; }
    if (i % 4 === 0) kick(t); if (i % 4 === 2 && i >= 8) drum(t, .34, .12, 1800); drum(t, .12, .035, 7000);
    note(ROOT[bar] + (i % 2 ? 12 : 0), t, BEAT * .9, .26, "sawtooth");
    note(CHORD[bar][i % 3], t, BEAT * 1.3, .09, "square");
    const k = i >= 32 && KEYS[TUNE[i % 32]]; if (k) note(k - 12, t, BEAT * 1.8, .13, "square");
  }
  const end = t0 + STEPS * BEAT + .9, data = new Uint8Array(an.frequencyBinCount), was = bars.map(b => b.style.height);
  bars.forEach(b => b.style.transition = "none");
  const lo = bars.map(() => 255), hi = bars.map(() => 0);   // Every bar dances between its own lowest and highest.
  const stop = dancing = () => { if (!dancing) return; dancing = null; out.gain.setTargetAtTime(0, ac.currentTime, .05); setTimeout(() => ac.close(), 300); bars.forEach((b, i) => { b.style.transition = "height .4s"; b.style.height = was[i]; setTimeout(() => b.style.transition = "", 500); }); };
  (function frame() {
    if (dancing !== stop) return;
    if (ac.currentTime > end || !bars[0].isConnected || skin() !== "player") return stop();
    an.getByteFrequencyData(data);
    bars.forEach((b, i) => { const n = Math.floor(1 + (i / bars.length) ** 1.7 * 62); const x = data[n]; lo[i] = Math.min(x, lo[i] + .2); hi[i] = Math.max(x, hi[i] - .2, lo[i] + 30); b.style.height = Math.max(3, (.06 + .94 * (x - lo[i]) / (hi[i] - lo[i])) * full) + "px"; });
    requestAnimationFrame(frame);
  })();
}

/* ---------------- Terminal: a real command line ---------------- */
const past = [];
function typed(e) {
  if (e.key.length !== 1 || !/[a-z]/i.test(e.key) || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.closest?.("input, textarea, select, [contenteditable]") || busy()) return;
  if (P.KEYS.some(k => !k.global && P.keyOf(k.id).toLowerCase() === e.key.toLowerCase())) return;   // Your own shortcut goes first.
  e.preventDefault(); e.stopPropagation(); shell(e.key);
}
async function shell(first) {
  const L = await games(), user = myName().toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, "") || "player";
  let at = past.length;
  const ov = await panel("terminal", `<div class="egt"><div class="egt-o" aria-live="polite"><p>Popped ${esc(S.version || "")} shell. Type <b>help</b> if you're lost.</p></div><form><label>${esc(user)}@popped:~$</label><input spellcheck="false" autocomplete="off" aria-label="Command"></form></div>`);
  if (!ov) return;
  const inp = ov.querySelector("input"), box = ov.querySelector(".egt-o"), bar = p => "[" + "#".repeat(Math.round(p / 10)).padEnd(10, ".") + "]";
  inp.value = first; inp.focus();
  const print = (text, cls = "") => { const p = document.createElement("p"); p.className = cls; p.textContent = text; box.appendChild(p); while (box.children.length > 300) box.firstChild.remove(); box.scrollTop = box.scrollHeight; };
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const search = q => { const n = norm(q); return n ? L.filter(g => norm(g.name).includes(n)).sort((a, b) => (norm(b.name).startsWith(n) - norm(a.name).startsWith(n)) || a.name.length - b.name.length) : []; };
  const table = list => print(list.map(g => `${bar(g.pct)} ${String(Math.floor(g.pct)).padStart(3)}%  ${g.name}`).join("\n"));
  const CMD = {
    help: () => print("help            this list\nls games        your games (also: ls perfect, ls started, ls friends)\nopen <game>     opens a game (Tab finishes the name)\ngo <page>       home, store, library, wishlist, stats, friends...\nfind <text>     searches your games\nstats           your numbers\nnext            what to hunt next\nwhoami, date, history, clear, exit"),
    ls: async a => {
      if (a === "friends") { const F = (await P.data.friendsList()).friends || []; return print(F.map(f => `${(f.state || "offline").padEnd(8)} ${f.name}${f.game ? `  (${f.game.name})` : ""}`).join("\n") || "No friends here yet."); }
      if (a && !["games", "perfect", "started"].includes(a)) return print(`ls: ${a}: no such folder. There's games, perfect, started and friends.`, "bad");
      const all = L.filter(g => a === "perfect" ? g.done : a === "started" ? g.unlocked && !g.done : true).sort((x, y) => y.last_played - x.last_played);
      if (!all.length) return print("Nothing here.");
      table(all.slice(0, 25)); if (all.length > 25) print(`...and ${all.length - 25} more. "find <text>" looks through all of them.`, "dim");
    },
    open: a => { if (!a) return print("open what? Try: open hades", "bad"); const g = search(a)[0]; if (!g) return print(`open: ${a}: not in your library. Maybe in a sale.`, "bad"); P.closeOverlay(); P.go("game/" + g.appid); },
    go: a => { if (!["home", "store", "library", "wishlist", "stats", "friends", "calendar", "challenges", "next", "downloads", "me", "settings"].includes(a)) return print(`go: ${a || "where"}?`, "bad"); P.closeOverlay(); P.go(a); },
    find: a => { const r = search(a); r.length ? table(r.slice(0, 25)) : print("Nothing found.", "bad"); },
    stats: () => { const u = L.reduce((n, g) => n + g.unlocked, 0), t = L.reduce((n, g) => n + g.total_ach, 0); print(`games         ${L.length}\nperfect       ${L.filter(g => g.done).length}\nachievements  ${u} of ${t}  ${bar(t ? u / t * 100 : 0)}\nhours         ${Math.round(L.reduce((n, g) => n + g.playtime_h, 0))}\nuptime        too long, drink some water`); },
    next: () => { const g = L.filter(g => !P.finished(g) && g.unlocked).sort((a, b) => a.left - b.left)[0]; print(g ? `${g.name}: ${g.left} left. Type "open ${g.name.toLowerCase()}".` : "Start something first!"); },
    whoami: () => print(`${myName()}, achievement hunter, level ${L.filter(g => g.done).length}`),
    date: () => print(`${new Date().toString()}\n(time to hunt)`),
    history: () => print(past.map((c, i) => `${String(i + 1).padStart(4)}  ${c}`).join("\n")),
    clear: () => box.replaceChildren(), exit: () => P.closeOverlay(),
    sudo: a => print(/100/.test(a) ? "Nice try. This incident will be reported to your friends list." : a ? `${user} is not in the sudoers file. Go get some achievements first.` : "sudo what?", "bad"),
    rm: () => print("rm: cannot remove 'backlog': you bought it, you play it.", "bad"), vim: () => print("You'd never get out again. No.", "bad"), make: a => print(a ? `make: *** No rule to make ${a}. Go to the kitchen.` : "make: *** No targets. Pick an achievement.", "bad"),
    popped: () => print("    ###########\n  #  #########  #\n  #  #########  #\n   ## ####### ##\n       #####\n        ###\n         #\n       #####\nThat's me!"), hello: () => print("Hi!"), cd: () => print("You're fine where you are. Try: go library"), ping: () => print("pong"), cat: () => print("Meow."),
  };
  Object.assign(CMD, { dir: CMD.ls, quit: CMD.exit, cls: CMD.clear, hi: CMD.hello, emacs: CMD.vim, nano: CMD.vim, search: CMD.find });
  const run = async line => {
    print(`${user}@popped:~$ ${line}`, "dim"); if (!line) return;
    past.push(line); if (past.length > 50) past.shift(); at = past.length;
    const [c, ...rest] = line.split(/\s+/), f = Object.hasOwn(CMD, c.toLowerCase()) && CMD[c.toLowerCase()];
    if (f) await f(rest.join(" ").toLowerCase()); else print(`${c}: command not found. Try help.`, "bad");
  };
  ov.querySelector("form").onsubmit = e => { e.preventDefault(); const l = inp.value.trim(); inp.value = ""; run(l); };
  ov.querySelector(".egt").addEventListener("click", () => { if (!String(getSelection())) inp.focus(); });
  inp.addEventListener("keydown", e => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { at = Math.max(0, Math.min(past.length, at + (e.key === "ArrowUp" ? -1 : 1))); inp.value = past[at] || ""; e.preventDefault(); }
    else if (e.key === "Tab") { e.preventDefault(); const m = inp.value.match(/^(open|find)\s+(.+)$/i), g = m && search(m[2])[0]; if (g) inp.value = `${m[1]} ${g.name.toLowerCase()}`; else { const c = Object.keys(CMD).find(k => inp.value && k.startsWith(inp.value.toLowerCase())); if (c) inp.value = c + " "; } }
  });
}

/* ---------------- Arcade: insert coin ---------------- */
/* Where the two trophies of the background are: see "arcade" in core/themes.js. */
function onCup(e) {
  const k = Math.max(innerWidth / 1600, innerHeight / 900), x = (e.clientX - innerWidth / 2) / k + 800, y = 900 - (innerHeight - e.clientY) / k;
  return y > 415 && y < 533 && ((x > 115 && x < 242) || (x > 1360 && x < 1487));
}
const three = name => (name.normalize("NFD").toUpperCase().replace(/[^A-Z0-9]/g, "") + "AAA").slice(0, 3);
async function coin() {
  const L = await games(), F = S.has_data ? (await P.data.friendsList().catch(() => ({}))).friends || [] : [];
  const mine = L.reduce((n, g) => n + g.unlocked, 0) * 10;
  const pals = F.filter(f => f.them?.achievements).map(f => ({ n: f.name, s: f.them.achievements * 10 })).sort((a, b) => b.s - a.s).slice(0, 4);
  const rows = [...pals, ...L.filter(g => g.total_ach).map(g => ({ n: g.name, s: g.total_ach * 10 + Math.round(g.playtime_h) * 100 })).sort((a, b) => b.s - a.s).slice(0, 8 - pals.length)].sort((a, b) => a.n.length - b.n.length);
  // The top is always someone else's. That's how arcades work.
  const top = rows.map((r, i) => ({ ...r, s: mine + (rows.length - i) * 250 + r.n.length * 10 }));
  let name = three(P.kept("shelf.initials") || myName()), pos = 0;
  const ov = await panel("arcade", `<div class="ega"><p class="ega-c">CREDIT 01</p><h2>HIGH SCORES</h2><ol>${top.map((r, i) => `<li><i>${i + 1}</i><b>${esc(three(r.n))}</b><span>${String(r.s).padStart(7, "0")}</span><small>${esc(r.n)}</small></li>`).join("")}
      <li class="me"><i>${top.length + 1}</i><b>${[0, 1, 2].map(i => `<button data-l="${i}"></button>`).join("")}</b><span>${String(mine).padStart(7, "0")}</span><small>You</small></li></ol>
    <p class="ega-h">Type your letters, or click them. Enter to save.</p></div>`, e => {
    if (/^[a-z0-9]$/i.test(e.key) && !e.ctrlKey && !e.altKey) { name = name.slice(0, pos) + e.key.toUpperCase() + name.slice(pos + 1); pos = Math.min(2, pos + 1); }
    else if (e.key === "ArrowUp") spin(1); else if (e.key === "ArrowDown") spin(-1);
    else if (e.key === "ArrowLeft" || e.key === "Backspace") pos = Math.max(0, pos - 1); else if (e.key === "ArrowRight") pos = Math.min(2, pos + 1);
    else if (e.key === "Enter") save(); else return;
    e.preventDefault(); e.stopPropagation(); draw();
  });
  if (!ov) return;
  const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", spin = d => { name = name.slice(0, pos) + AZ[(AZ.indexOf(name[pos]) + d + AZ.length) % AZ.length] + name.slice(pos + 1); };
  const draw = () => ov.querySelectorAll("[data-l]").forEach((b, i) => { b.textContent = name[i]; b.classList.toggle("on", i === pos); });
  const save = () => { P.keep("shelf.initials", name); ov.querySelector(".ega-h").textContent = "SAVED. GAME OVER. Go unlock something!"; ov.querySelector(".me").classList.add("saved"); pos = -1; };
  ov.querySelectorAll("[data-l]").forEach(b => b.onclick = () => { if (pos === +b.dataset.l) spin(1); pos = +b.dataset.l; draw(); });
  draw();
}

/* ---------------- how each one starts ---------------- */
let wired = false;
export function wireEggs() {
  if (wired) return; wired = true;
  document.addEventListener("pointerdown", e => { if (skin() === "glass") grab(e); });
  document.addEventListener("click", e => {
    const id = skin(), on = (id === "rpg" || id === "player") && e.target.closest?.(".sh-tabs a.on");
    if (id === "desktop") return teal(e);
    if (id === "arcade") { if (!busy() && onCup(e) && onBackdrop(e)) coin(); return; }
    if (id === "web") { const f = e.target; if (f.matches?.(".sh-foot") && e.clientX > f.getBoundingClientRect().right - 110 && !busy()) homepage(); return; }
    if (on && e.clientX - on.getBoundingClientRect().left < 25 && !busy()) { e.preventDefault(); e.stopPropagation(); id === "rpg" ? battle() : dance(); }
  }, true);
  document.addEventListener("keydown", e => { if (e.defaultPrevented) return; if (skin() === "handheld") code(e); else if (skin() === "terminal") typed(e); }, true);
}

/* ---------------- All eight found: the trophy room opens ---------------- */
const CUP = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="egPt" x1="0" x2="1"><stop offset="0" stop-color="#7f8c9b"/><stop offset=".3" stop-color="#f7fbff"/><stop offset=".52" stop-color="#aab8c7"/><stop offset=".75" stop-color="#eef4fa"/><stop offset="1" stop-color="#74818f"/></linearGradient></defs><path fill="url(#egPt)" d="M28 12H72V20H88C88 40 80 50 68 52C64 62 58 66 54 67V78H66V88H34V78H46V67C42 66 36 62 32 52C20 50 12 40 12 20H28ZM20 27C21 37 25 42 29 44C28 39 28 33 28 27ZM80 27H72C72 33 72 39 71 44C75 42 79 37 80 27Z"/></svg>`;
async function reveal() {
  await wait(1200);
  while (busy() || jelly || dancing || document.hidden || $(".egd")) await wait(500);   // The egg itself goes first.
  await style(); waiting = false;
  if (busy() || P.kept("shelf.secret")) return;
  P.keep("shelf.secret", "1");
  const ov = P.overlay(`<div class="egp"><i class="egp-beam"></i><div class="egp-cup">${CUP}</div><button class="egp-cloth" aria-label="Pull the cloth"><span>Pull the cloth</span></button><div class="egp-stand"><b>PLATINUM</b></div>
    <div class="egp-t" aria-live="polite"><h3>You found all eight!</h3><p>There's something under here for you.</p></div><div class="egp-b" hidden><button class="sh-btn" data-open>Open the trophy room</button><button class="sh-link" data-later>Later</button></div></div>`, "egg egg-secret");
  const box = $(".egp", ov), cloth = $(".egp-cloth", ov);
  cloth.focus({ preventScroll: true });
  cloth.onclick = () => {
    if (box.classList.contains("open")) return;
    box.classList.add("open"); cloth.tabIndex = -1;
    $(".egp-t", ov).innerHTML = `<h3>The secret theme is yours</h3><p>A trophy room, with your perfect games behind glass. You can always find it in Settings › Style.</p>`;
    $(".egp-b", ov).hidden = false; $("[data-open]", ov).focus({ preventScroll: true });
  };
  $("[data-later]", ov).onclick = () => P.closeOverlay();
  $("[data-open]", ov).onclick = () => { P.closeOverlay(); P.setStyle({ theme: "platinum", mix: null }); P.go("library"); };
}
