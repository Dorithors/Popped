/* The companion as an overlay, like Steam's: the game goes dark behind it (companion_win.py), with a bar at the
   bottom and a window for every page you open.
   A layout only decides where the pages go, companion.js draws what's in them. A look can bring its own:
     P.companionLayout = kit => ({ mount, tabs(list), body(page), pages(), front(), open(page), mark(), first(), buttons() })
   The page's background is see-through and only solid colours work on it, so no soft shadows. */
"use strict";
(() => {
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  over: svg('<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M7 15v-3M12 15V9M17 15v-5"/>'),
  map: svg('<path d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13"/>'),
  check: svg('<path d="m4 7 1.6 1.6L8.5 5.5M4 16l1.6 1.6L8.5 14.5M12 7.5h8M12 16.5h8"/>'),
  guides: svg('<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>'),
  mine: svg('<path d="M5 4.5h10l4 4v11H5zM8.5 12h7M8.5 15.5h5"/>'),
  notes: svg('<path d="m5 19 1-4L16 5l3 3L9 18zM14 7l3 3"/>'),
  counters: svg('<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5M10 3.5h4"/>'),
};
const X = svg('<path d="M6 6l12 12M18 6 6 18"/>');
/* Where a window opens the first time: x, y, width and height as a part of the screen. */
const PLACES = {
  over: [.04, .07, .25, .72], check: [.31, .07, .3, .72], map: [.2, .05, .6, .8], guides: [.27, .06, .46, .78],
  mine: [.27, .06, .46, .78], notes: [.63, .07, .3, .5], counters: [.63, .07, .33, .6],
};
const LEAST = [300, 220];

P.companionLayout = ({ names, draw, hide }) => {
  const wins = new Map();   // page: its window
  let list = [], front = "", top = 1, saved = {};
  try { saved = JSON.parse(P.kept("cp.overlay", "{}")) || {}; } catch { /* Damaged: start over. */ }
  const places = saved.at && typeof saved.at === "object" ? saved.at : {};
  const save = () => P.keep("cp.overlay", JSON.stringify({ at: places, open: [...wins].filter(([, w]) => !w.dataset.pad).map(([k]) => k), front }));

  const room = () => [innerWidth, innerHeight - 74];   // Above the bar.
  function put(k) {
    const [W, H] = room(), own = places[k], ok = Array.isArray(own) && own.length === 4 && own.every(n => n >= 0 && n <= 1);
    let [x, y, w, h] = ok ? own : PLACES[k];
    w = Math.min(W, Math.max(LEAST[0], w * W)); h = Math.min(H, Math.max(LEAST[1], h * H));
    x = Math.min(W - w, x * W); y = Math.min(H - h, y * H);
    Object.assign(wins.get(k).style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
  }
  function keepPlace(k) {
    const [W, H] = room(), s = wins.get(k).style;
    places[k] = [parseFloat(s.left) / W, parseFloat(s.top) / H, parseFloat(s.width) / W, parseFloat(s.height) / H].map(n => Math.min(1, Math.max(0, +n.toFixed(4))));
    save();
  }
  function raise(k) {
    if (!wins.has(k)) return;
    if (front !== k) { front = k; wins.get(k).style.zIndex = ++top; }
    mark();
  }
  function mark() {
    $$(".ov-bar [data-tab]").forEach(b => { b.classList.toggle("open", wins.has(b.dataset.tab)); b.classList.toggle("on", b.dataset.tab === front); b.setAttribute("aria-pressed", wins.has(b.dataset.tab)); });
    for (const [k, w] of wins) w.classList.toggle("front", k === front);
  }
  function close(k) {
    wins.get(k)?.remove(); wins.delete(k);
    if (front === k) { front = ""; const last = [...wins].sort((a, b) => a[1].style.zIndex - b[1].style.zIndex).pop(); if (last) front = last[0]; }
    mark(); save();
  }
  function open(k) {
    if (!list.includes(k)) return;
    /* With a controller one window shows at a time, so going through them leaves nothing behind. */
    if (P.padOn?.()) for (const [other, w] of [...wins]) if (w.dataset.pad && other !== k) close(other);
    if (wins.has(k)) { raise(k); save(); return; }
    const w = document.createElement("section");
    w.className = "ov-win"; w.dataset.win = k; w.setAttribute("aria-label", names[k]);
    if (P.padOn?.()) w.dataset.pad = "1";
    w.innerHTML = `<header class="ov-wh">${ICONS[k]}<b>${esc(names[k])}</b><button class="cp-ico" data-x title="Close" aria-label="Close ${esc(names[k])}">${X}</button></header>
      <main class="cp-body"></main><i class="ov-size" aria-hidden="true"></i>`;
    $("#ovWins").append(w); wins.set(k, w); put(k); raise(k); save();
    $("[data-x]", w).onclick = () => close(k);
    w.addEventListener("pointerdown", () => raise(k), true);
    grab($(".ov-wh", w), k, false); grab($(".ov-size", w), k, true);
    draw(k);
  }
  /* Moving a window by its title, or sizing it by its corner. */
  function grab(grip, k, size) {
    grip.onpointerdown = e => {
      if (e.button || e.target.closest("button")) return;
      const s = wins.get(k).style, [W, H] = room(), at = [s.left, s.top, s.width, s.height].map(parseFloat), from = [e.clientX, e.clientY];
      grip.setPointerCapture(e.pointerId);
      document.documentElement.classList.add("ov-drag");   // An embedded map would take the mouse.
      grip.onpointermove = m => {
        const dx = m.clientX - from[0], dy = m.clientY - from[1];
        if (size) {
          s.width = Math.min(W - at[0], Math.max(LEAST[0], at[2] + dx)) + "px"; s.height = Math.min(H - at[1], Math.max(LEAST[1], at[3] + dy)) + "px";
        } else {
          s.left = Math.min(W - at[2], Math.max(0, at[0] + dx)) + "px"; s.top = Math.min(H - at[3], Math.max(0, at[1] + dy)) + "px";
        }
      };
      grip.onlostpointercapture = () => { grip.onpointermove = null; document.documentElement.classList.remove("ov-drag"); keepPlace(k); };
    };
  }
  const time = () => { const el = $("#ovClock"); if (el) el.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };

  return {
    mount() {
      $("#cp").innerHTML = `<div id="ovWins"></div>
        <footer class="ov-bar"><div class="cp-game" id="cpGame"></div>
          <select class="cp-pick" id="cpPick" title="Show another game"></select>
          <nav class="ov-tabs" aria-label="Pages"></nav>
          <div class="cp-sess" id="cpSess" hidden></div><b id="ovClock"></b>
          <button class="ov-back" id="cpClose">Back to game</button></footer>`;
      time(); setInterval(time, 5000);
      addEventListener("resize", () => wins.forEach((_, k) => put(k)));
    },
    /* Your pages in your order, after the overview. */
    tabs(own) {
      const now = ["over", ...own];
      if (now.join() === list.join()) return;
      const start = !list.length;
      list = now;
      $(".ov-tabs").innerHTML = list.map(k => `<button data-tab="${k}" title="${esc(names[k])}" aria-label="${esc(names[k])}">${ICONS[k]}<span>${esc(names[k])}</span></button>`).join("");
      $$(".ov-tabs button").forEach(b => b.onclick = () => {
        const k = b.dataset.tab;
        if (front === k && wins.has(k) && !P.padOn?.()) close(k); else open(k);   // Again: closes it, like Steam's.
      });
      for (const k of [...wins.keys()]) if (!list.includes(k)) close(k);
      if (start) {
        const was = Array.isArray(saved.open) ? saved.open.filter(k => list.includes(k)) : ["over", list.includes("check") ? "check" : ""];
        const last = saved.front || "over";
        was.filter(Boolean).forEach(open);
        if (wins.has(last)) raise(last);
      }
      mark();
    },
    body: k => $(".cp-body", wins.get(k)),
    has: k => wins.has(k),
    pages: () => [...wins.keys()],
    open, mark,
    front: () => front,
    /* Opened with a controller while you had closed every window: never just the bar. */
    wake: () => { if (list.length && !wins.has(front)) open(list.includes(front) ? front : "over"); },
    first: () => $("button:not([data-x]), a, input, select, textarea, .cp-item", wins.get(front)?.querySelector(".cp-body") || document.createElement("i")) || $(".ov-tabs .on") || $(".ov-tabs button"),
    buttons: () => $$(".ov-tabs button"),
    hide,
  };
};
})();
