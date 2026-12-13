/* The 100% celebration: shows once for every game you finish, after you stop playing.
 * A finished game's page can play it again. */
"use strict";
(function () {
const P = window.Popped, esc = P.esc;
const CUP = `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="pcCup" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3bf"/><stop offset=".45" stop-color="#e5c14a"/><stop offset="1" stop-color="#a37a12"/></linearGradient></defs>
  <g fill="none" stroke="url(#pcCup)" stroke-width="4"><path d="M17 13H7v5c0 8 5 13 12 14"/><path d="M47 13h10v5c0 8-5 13-12 14"/></g>
  <path fill="url(#pcCup)" d="M16 7h32v17c0 10-7 17-16 17s-16-7-16-17z"/><path fill="url(#pcCup)" d="M29 40h6v9h-6z"/><path fill="url(#pcCup)" d="M20 49h24v7H20z"/>
  <path fill="#fff" opacity=".45" d="M21 11h4v14c0 4 1 7 3 10-5-2-7-6-7-11z"/></svg>`;
P.CUP = CUP;

P.nth = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
P.daysText = n => n <= 1 ? "in one day" : n < 60 ? `after ${n} days` : n < 730 ? `after ${Math.round(n / 30.4)} months` : `after ${(n / 365.25).toFixed(1).replace(".0", "")} years`;
const still = () => P.lowRes || matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Gold confetti for a few seconds. */
function confetti(cv) {
  const g = cv.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr; g.scale(dpr, dpr);
  const cols = ["#e5c14a", "#fff0b0", "#c99a1e", "#f7dc7a", "#ffffff"], R = Math.random;
  const bits = Array.from({ length: Math.min(220, Math.round(W / 6)) }, (_, i) => {
    const left = i % 2;   // Two bursts, from the bottom corners.
    return { x: left ? -10 : W + 10, y: H * .9, vx: (left ? 1 : -1) * (W * .25 + R() * W * .6), vy: -(H * .8 + R() * H * .8), w: 5 + R() * 6, h: 8 + R() * 8, a: R() * 6, s: 3 + R() * 7, c: cols[i % cols.length], at: R() * .5 };
  });
  const t0 = performance.now(); let last = t0;
  const step = now => {
    if (!cv.isConnected) return;
    const t = (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
    g.clearRect(0, 0, W, H);
    if (t > 6) return;
    g.globalAlpha = t > 4.5 ? Math.max(0, (6 - t) / 1.5) : 1;
    for (const b of bits) {
      if (t < b.at) continue;
      b.vx *= 1 - 1.1 * dt; b.vy = Math.min(H * .32, b.vy + H * 1.1 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.s * dt;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a * .4); g.scale(1, Math.cos(b.a)); g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* Popped's own fanfare. Returns a function that stops it. */
function fanfare(volume) {
  const ac = new AudioContext(), out = ac.createGain(), low = ac.createBiquadFilter();
  low.type = "lowpass"; low.frequency.value = 2600;
  out.gain.value = Math.max(0, Math.min(1, volume)) * .5; low.connect(out); out.connect(ac.destination);
  const t0 = ac.currentTime + .05, hz = m => 440 * 2 ** ((m - 69) / 12);
  const note = (m, at, dur, gain, type, to = low) => {
    const o = ac.createOscillator(), v = ac.createGain(), t = t0 + at;
    o.type = type; o.frequency.value = hz(m); o.connect(v); v.connect(to);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain, t + .03); v.gain.setTargetAtTime(gain * .6, t + .05, .15); v.gain.setTargetAtTime(0, t + dur, .12);
    o.start(t); o.stop(t + dur + .9);
  };
  const brass = (m, at, dur, gain = .13) => { note(m, at, dur, gain, "sawtooth"); note(m - 12, at, dur, gain * .5, "triangle"); };
  brass(62, 0, .12); brass(62, .17, .12); brass(67, .34, .3); brass(71, .7, .2); brass(69, .95, .2);
  [62, 67, 71, 74].forEach(m => brass(m, 1.25, 1.7, .08));
  [86, 91, 95, 98, 103].forEach((m, i) => note(m, 1.35 + i * .11, .25, .07, "sine", out));
  const end = setTimeout(() => ac.close(), 5000);
  return () => { clearTimeout(end); if (ac.state === "closed") return; out.gain.setTargetAtTime(0, ac.currentTime, .08); setTimeout(() => ac.close(), 500); };
}
async function play(appid) {
  const r = await P.api.perfect_sound(appid).catch(() => null);
  const volume = r ? r.volume : P.state.settings?.notify?.volume ?? .8;
  if (!volume) return () => { };
  if (!r?.sound) return fanfare(volume);
  const a = new Audio(r.sound); a.volume = Math.max(0, Math.min(1, volume));
  try { await a.play(); } catch (e) { return fanfare(volume); }
  return () => a.pause();
}

function countUp(el) {
  const to = +el.dataset.n, t0 = performance.now(), ms = 1100;
  const step = now => {
    const k = Math.min(1, Math.max(0, (now - t0) / ms)), v = to * (1 - (1 - k) ** 3);
    el.textContent = Math.round(v).toLocaleString();
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

P.celebrate = x => {
  const hours = Math.round(x.playtime_h), r = x.rarest;
  const num = (n, label) => `<div><b data-n="${n}">${n.toLocaleString()}</b><span>${label}</span></div>`;
  const ov = P.overlay(`<div class="pc-cel">
    <div class="pc-cel-bg">${P.img(x, "hero", { fallback: "header" })}</div><canvas></canvas>
    <div class="pc-cel-in"><div class="pc-cel-cup">${CUP}</div>
      <h2>100%</h2><h3>${esc(x.name)}</h3>
      <p>Your <b>${P.nth(x.nth)}</b> perfect game!</p>
      <div class="pc-cel-nums">${num(x.count, x.count === 1 ? "achievement" : "achievements")}${hours ? num(hours, hours === 1 ? "hour played" : "hours played") : ""}${x.days ? num(x.days, x.days === 1 ? "day" : "days") : ""}</div>
      ${x.first ? `<div class="pc-cel-dates">First achievement ${P.fmtDate(x.first)}, last one ${P.fmtDate(x.last)}</div>` : ""}
      ${r ? `<div class="pc-cel-rare">${r.icon ? `<img src="${esc(P.cached(r.icon))}" alt="">` : ""}<div><span>Your rarest one</span><b>${esc(r.name)}</b><small>${r.pct}% of players have it</small></div></div>` : ""}
      <div class="pc-cel-b"><button data-x="share">Share card</button><button data-x="page">Open game page</button><button data-x="rate">Rate it on Steam</button><button class="pc-cel-ok" data-x="close">Close</button></div>
    </div></div>`, "pc-cel-ov");
  const on = (k, fn) => ov.querySelector(`[data-x="${k}"]`).onclick = fn;
  on("close", P.closeOverlay);
  on("page", () => { P.closeOverlay(); P.go(`game/${x.appid}`); });
  on("rate", () => P.actions.openUrl(`${P.IS_WEB ? "" : "steam://openurl/"}https://store.steampowered.com/recommended/recommendgame/${x.appid}`));
  on("share", async () => { const g = await P.data.game(x.appid); if (g) P.shareCard("game", g, `${g.name} 100%`); });
  ov.querySelectorAll("img").forEach(i => i.addEventListener("error", () => i.closest(".pc-cel-rare") && i.remove()));
  ov.querySelector(".pc-cel-ok").focus({ preventScroll: true });
  if (!still()) { confetti(ov.querySelector("canvas")); ov.querySelectorAll("[data-n]").forEach(countUp); }
  // Closing the screen stops the sound.
  play(x.appid).then(stop => {
    if (!ov.isConnected) return stop();
    new MutationObserver((_, m) => { if (!ov.isConnected) { m.disconnect(); stop(); } }).observe(document.body, { childList: true });
  });
  return ov;
};

/* New ones show by themselves, but never over something you're doing. */
let busy = false;
P.on("status", async st => {
  if (P.IS_WEB || busy || !st.perfect?.length || !P.state.has_data || document.hidden) return;
  if (document.querySelector(".pc-overlay, .pk, .pc-vid, .pc-tour-hole") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
  busy = true;
  try {
    const x = await P.api.perfect_info(st.perfect[0]);
    await P.api.perfect_seen(st.perfect[0]);
    if (x) P.celebrate(x);
  } finally { busy = false; }
});
})();
