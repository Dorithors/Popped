/* The tour: short steps over the real window, each pointing at one part of it.
 * A look gives its steps as `tour` in registerLook (Shelf: looks/shelf/tour.js).
 * Everyone sees it once (TOUR_V); Settings › Look & window and Help start it again. */
"use strict";
(function () {
const P = window.Popped, S = P.state, esc = P.esc;
const TOUR_V = 1, SEEN_KEY = "popped.tourSeen";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let run = null;   // the tour that's open: { steps, i, ov, hole, card, target, timer, ctx }
let pageDrawn = null;
P.on("routed", () => { const f = pageDrawn; pageDrawn = null; f?.(); });

function seen() {
  let v = 0;
  try { v = +localStorage.getItem(SEEN_KEY) || 0; } catch (e) { /* ignore */ }
  return Math.max(v, +S.settings.tour_seen || 0);
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, String(TOUR_V)); } catch (e) { /* ignore */ }
  // The web demo can't save settings, so it only remembers in this browser.
  if (!P.IS_WEB && (+S.settings.tour_seen || 0) < TOUR_V) P.setSetting("tour_seen", TOUR_V);
}

/* An element that's on screen and has a size. A step can list several: the first one found wins. */
function find(sel) {
  for (const s of [].concat(sel || [])) {
    for (const el of document.querySelectorAll(s)) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && !el.closest("[hidden]")) return el;
    }
  }
  return null;
}

async function show(i) {
  const st = run.steps[i];
  run.i = i;
  run.target = null;
  draw(st);
  place();
  const want = typeof st.route === "function" ? await st.route(run.ctx) : st.route;
  if (!run || run.i !== i) return;
  if (want && location.hash !== "#/" + want) {
    // Wait until the new page is drawn, so the old page's elements aren't picked.
    const drawn = new Promise(res => { pageDrawn = res; setTimeout(res, 8000); });
    P.go(want);
    await drawn;
    if (!run || run.i !== i) return;
  }
  // Parts of a page fill in later, so look for a few seconds. A step's backup elements
  // (the later ones in its list) only count once the first one had time to show up.
  const sels = [].concat(st.el || []), start = Date.now(), wait = st.wait || 6000;
  let el = null;
  while (sels.length && run && run.i === i && Date.now() - start < wait) {
    if ((el = find(sels[0]) || (Date.now() - start > wait / 2 ? find(sels.slice(1)) : null))) break;
    await sleep(100);
  }
  if (!run || run.i !== i) return;
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.top < 40 || r.bottom > innerHeight - 20) el.scrollIntoView({ block: r.height > innerHeight * .6 ? "start" : "center" });
    await sleep(60);
    if (!run || run.i !== i) return;
  }
  run.target = el;
  place();
}

function draw(st) {
  const { i, steps } = run, last = i === steps.length - 1;
  run.card.innerHTML = `${st.part ? `<div class="pc-tour-part">${esc(st.part)}</div>` : ""}
    <h3>${esc(st.title)}</h3><div class="pc-tour-text">${st.text}</div>
    ${st.extra ? `<button class="pc-tour-extra" data-t="extra">${esc(st.extra.label)}</button>` : ""}
    <div class="pc-tour-foot"><span class="pc-tour-n">${i + 1} / ${steps.length}</span>
      ${last ? "" : `<button class="pc-tour-skip" data-t="end">Skip tour</button>`}
      ${i ? `<button class="pc-tour-btn ghost" data-t="back">Back</button>` : ""}
      <button class="pc-tour-btn" data-t="next">${last ? "Done" : i ? "Next" : "Let's go"}</button></div>`;
  run.card.querySelector("[data-t=next]").focus({ preventScroll: true });
}

/* Puts the gold frame around the element and the card next to it, inside the window. */
function place() {
  if (!run) return;
  // The page drew itself again (live data after the saved copy): find the element again.
  if (run.target && !run.target.isConnected) run.target = find(run.steps[run.i].el);
  const { ov, hole, card, target } = run;
  const o = ov.getBoundingClientRect(), W = o.width, H = o.height, M = 12;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  const r = target && target.isConnected ? target.getBoundingClientRect() : null;
  if (!r || !r.width) {
    hole.hidden = true;
    ov.classList.add("dim");
    card.style.left = Math.round((W - cw) / 2) + "px";
    card.style.top = Math.round(Math.max(M, (H - ch) / 2.4)) + "px";
    return;
  }
  ov.classList.remove("dim");
  const pad = run.steps[run.i].pad ?? 6;
  const box = { x: Math.max(2, r.left - o.left - pad), y: Math.max(2, r.top - o.top - pad) };
  box.w = Math.min(W - 4, r.right - o.left + pad) - box.x;
  box.h = Math.min(H - 4, r.bottom - o.top + pad) - box.y;
  Object.assign(hole.style, { left: box.x + "px", top: box.y + "px", width: box.w + "px", height: box.h + "px" });
  hole.hidden = false;
  const clampX = x => Math.min(Math.max(M, x), W - cw - M), clampY = y => Math.min(Math.max(M, y), H - ch - M);
  const spots = {
    bottom: box.y + box.h + M + ch <= H - M && [clampX(box.x + box.w / 2 - cw / 2), box.y + box.h + M],
    top: box.y - M - ch >= M && [clampX(box.x + box.w / 2 - cw / 2), box.y - M - ch],
    right: box.x + box.w + M + cw <= W - M && [box.x + box.w + M, clampY(box.y + box.h / 2 - ch / 2)],
    left: box.x - M - cw >= M && [box.x - M - cw, clampY(box.y + box.h / 2 - ch / 2)],
  };
  const pref = run.steps[run.i].side;
  const at = (pref && spots[pref]) || spots.bottom || spots.right || spots.left || spots.top
    || [W - cw - M * 2, H - ch - M * 2];   // A big element: the card goes in the corner, over it.
  card.style.left = Math.round(at[0]) + "px";
  card.style.top = Math.round(at[1]) + "px";
}

function key(e) {
  if (!run) return;
  // The tour takes the keyboard while it's open, so app shortcuts don't fire under it.
  // Tab and Space still work on the card's own buttons.
  if (e.key === "Tab" || e.key === " ") return;
  const act = { Escape: end, ArrowRight: next, Enter: next, ArrowLeft: back }[e.key];
  if (act) act();
  e.preventDefault();
  e.stopImmediatePropagation();
}
const next = () => run && (run.i >= run.steps.length - 1 ? end() : show(run.i + 1));
const back = () => run && run.i > 0 && show(run.i - 1);
function end() {
  if (!run) return;
  clearInterval(run.timer);
  run.ov.remove();
  window.removeEventListener("keydown", key, true);
  window.removeEventListener("resize", place);
  run = null;
  markSeen();
}

/* Starts the tour from the first step. */
P.tour = {
  get open() { return !!run; },
  start(steps) {
    steps = steps || P.currentLook()?.tour;
    if (!steps?.length) { P.toast("This look has no tour yet."); return; }
    if (!S.has_data) { P.toast("Connect your Steam account first, then the tour can show your own games."); return; }
    if (run) end();
    P.closeOverlay();
    document.activeElement?.blur?.();
    const ov = document.createElement("div");
    ov.className = "pc-tour dim";
    ov.innerHTML = `<div class="pc-tour-hole" hidden></div><div class="pc-tour-card" role="dialog" aria-live="polite"></div>`;
    document.body.appendChild(ov);
    run = { steps, i: 0, ov, hole: ov.firstChild, card: ov.lastChild, target: null, ctx: {} };
    run.card.addEventListener("click", e => {
      const t = e.target.closest("[data-t]")?.dataset.t;
      if (t === "next") next();
      else if (t === "back") back();
      else if (t === "end") end();
      else if (t === "extra") run.steps[run.i].extra.on(run.ctx);
    });
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", place);
    run.timer = setInterval(place, 300);   // Pages keep loading under the tour.
    show(0);
  },
  end,
  version: TOUR_V,
};

/* Everyone sees it once: on Home, after connecting Steam or after the update that added it,
   when no other dialog (What's new, updates) is open. */
let waiting = false;
async function maybeStart() {
  if (waiting || run || seen() >= TOUR_V || !P.currentLook()?.tour) return;
  waiting = true;
  try {
    await sleep(1200);
    for (let t = 0; t < 120; t++) {
      if (run || seen() >= TOUR_V || P.route.name !== "home" || !S.has_data) return;
      if (!document.querySelector(".pc-overlay, .pk, .pc-vid")) { P.tour.start(); return; }
      await sleep(2000);
    }
  } finally { waiting = false; }
}
P.on("routed", () => { if (P.route.name === "home") maybeStart(); });
})();
