/* Game controllers: moving around, choosing, and the button hints. Works in every look and in the companion.
   In the app, Python reads the controller and calls P.padNative (controller.py). In a browser, or with a controller
   Python doesn't know, the page reads it itself.
   The selected element has the class pad-sel, and <html> has pad-on while you use the controller.
   A look can help with registerLook({ pad: { extra, first(), play(el), status(el), menu(el), tabs() } }).
   go(dir, el) can answer with where a direction goes, instead of the nearest thing.
   And with its own menus: view(), home() (the home button alone), homeA() (together with A), and bar(hints) to order the hints. */
"use strict";
(() => {
const P = window.Popped, root = document.documentElement;
const BTN = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs", "up", "down", "left", "right", "home"];
P.PAD_BTN = BTN;
const DIRS = ["up", "down", "left", "right"];
const look = () => P.currentLook?.()?.pad || P.padHelp || {};
const settings = () => P.state.settings?.pad || {};

/* ---------------- the names and symbols of buttons ---------------- */
let seen = "xbox", device = "";   // The kind of controller you used last, and its name.
P.padKind = () => { const s = settings().symbols; return s && s !== "auto" ? s : seen; };
P.padName = () => device;
const NAMES = {
  xbox: { home: "Xbox", a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", lt: "LT", rt: "RT", view: "View", menu: "Menu", ls: "Left stick", rs: "Right stick" },
  ps: { home: "PS", a: "Cross", b: "Circle", x: "Square", y: "Triangle", lb: "L1", rb: "R1", lt: "L2", rt: "R2", view: "Create", menu: "Options", ls: "L3", rs: "R3" },
  nintendo: { home: "Home", a: "B", b: "A", x: "Y", y: "X", lb: "L", rb: "R", lt: "ZL", rt: "ZR", view: "Minus", menu: "Plus", ls: "Left stick", rs: "Right stick" },
};
const ARROWS = { up: "Up", down: "Down", left: "Left", right: "Right" };
P.padLabel = (b, kind = P.padKind()) => NAMES[kind][b] || ARROWS[b] || b;
const SHAPE = {   // PlayStation's four shapes, drawn by Popped.
  a: '<path d="m7.5 7.5 9 9m0-9-9 9"/>', b: '<circle cx="12" cy="12" r="5.2"/>', x: '<path d="M7.2 7.2h9.6v9.6H7.2z"/>', y: '<path d="m12 6.4 5.6 9.8H6.4z"/>',
};
const SMALL = { view: '<path d="M7 8h7v6H7zM10 11h7v5h-7z"/>', menu: '<path d="M7 8.5h10M7 12h10M7 15.5h10"/>' };
P.padGlyph = (b, kind = P.padKind()) => {
  const label = P.esc(P.padLabel(b, kind)), svg = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
  const face = "abxy".includes(b);
  const inside = kind === "ps" && face ? svg(SHAPE[b]) : kind === "nintendo" && b === "view" ? "−" : kind === "nintendo" && b === "menu" ? "+" : SMALL[b] ? svg(SMALL[b]) : label;
  return `<i class="pad-g ${face ? "face" : SMALL[b] ? "small" : "wide"} k-${kind} b-${b}" role="img" aria-label="${label}">${inside}</i>`;
};

/* ---------------- what can be selected ---------------- */
const CAN = "a[href], button, input:not([type=hidden]):not([type=file]), select, textarea, summary, [role=button], [tabindex='0'], [data-pad]";
const LAYERS = ".cx-launch, .pc-vid, .pc-tour, .pk, .pc-overlay, .cx-side, .cx-quick, .sh-menu, .sh-lay, .sh-colp, .pop-fail";
const shown = el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
/* The top panel, or null when only the page is there. Later in the document is on top. */
const layer = () => [...document.querySelectorAll(LAYERS)].filter(shown).pop() || null;
const scope = () => layer() || document.body;
function items(within = scope()) {
  const sel = look().extra ? `${CAN}, ${look().extra}` : CAN;
  return [...within.querySelectorAll(sel)].filter(el => {
    if (el.disabled || el.closest("[inert], [hidden], .pad-skip")) return false;
    const see = face(el);   // A label around a checkbox is one thing.
    if (!shown(see) || (within === document.body && el.closest(LAYERS))) return false;
    return see.checkVisibility({ visibilityProperty: true });
  });
}
/* What is drawn as selected: a checkbox shows its whole label. */
const face = el => el.matches("input[type=checkbox], input[type=radio]") && el.closest("label") || el;
const box = el => face(el).getBoundingClientRect();
const scrolls = el => { const s = getComputedStyle(el); return /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2 || /auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2; };
function scrollers(el, within) {
  const out = [];
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { if (scrolls(e)) out.push(e); if (e === within) break; }
  return out;
}
/* Inside the window and not scrolled out of its list. */
function inView(el, within = scope()) {
  let { left, top, right, bottom } = box(el);
  for (const s of scrollers(el, within)) {
    const r = s.getBoundingClientRect();
    left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
  }
  return Math.min(right, innerWidth) - Math.max(left, 0) > 3 && Math.min(bottom, innerHeight) - Math.max(top, 0) > 3;
}

/* ---------------- the selection ---------------- */
let cur = null, curKey = "", last = null, anchor = null, carry = null, scopeAt = null, strayed = false;
const before = [];               // [layer, what was selected under it]
const places = new Map();        // page: what was selected there
/* Finds the same thing again after a page draws itself anew. */
function keyOf(el) {
  if (el.id) return "#" + el.id;
  const data = [...el.attributes].filter(a => /^data-/.test(a.name)).map(a => a.name + "=" + a.value).join();
  return [el.tagName, el.getAttribute("href") || "", data, el.classList[0] || "", data || el.getAttribute("href") ? "" : (el.textContent || el.title).trim().slice(0, 50)].join("|");
}
function mark(el) {
  if (cur && cur !== el) { face(cur).classList.remove("pad-sel"); send(cur, "mouseout", { relatedTarget: el }); }
  cur = el;
  if (!el) { curKey = ""; return; }
  face(el).classList.add("pad-sel");
  curKey = keyOf(el); last = box(el);
}
const send = (el, type, more = {}) => {
  const r = el.getBoundingClientRect();
  return el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...more }));
};
function select(el, { quiet = false, fast = false } = {}) {
  if (!el) return;
  if (document.activeElement && document.activeElement !== document.body && !panel) document.activeElement.blur();
  mark(el); strayed = false;
  face(el).scrollIntoView({ block: "nearest", inline: "nearest", behavior: fast || P.lowRes ? "auto" : "smooth" });
  send(el, "mouseover", { relatedTarget: null });   // Loads the page ahead, like hovering does.
  P.emit("padsel", el);   // After the scrolling above, so a page can scroll its own way.
  if (!quiet) hints();
}
/* The selection after a page or panel changed. */
function settle() {
  if (panel) return;   // The keyboard or a list has its own selection.
  const top = layer();
  if (top !== scopeAt) {
    const closed = before.findIndex(([l]) => l === top);
    if (top && !before.some(([l]) => l === scopeAt) && (closed < 0)) before.push([scopeAt, curKey, last]);
    const back = closed >= 0 ? before.splice(closed)[0] : !top && before.length ? before.splice(0)[0] : null;
    scopeAt = top; carry = null;
    mark(null);
    if (back) { curKey = back[1]; last = back[2]; } else { last = null; }
  }
  if (cur && cur.isConnected && shown(face(cur)) && !cur.disabled && (top || document.body).contains(cur)) { last = box(cur); return; }
  const list = items();
  if (!list.length) { mark(null); return hints(); }
  const same = curKey ? list.filter(e => keyOf(e) === curKey) : [];
  const near = r => { const x = r.left + r.width / 2, y = r.top + r.height / 2; return el => { const b = box(el); return Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y); }; };
  const closest = (l, r) => { const d = near(r); return l.reduce((a, b) => d(b) < d(a) ? b : a); };
  if (same.length) return select(last ? closest(same, last) : same[0], { fast: true });
  if (last && scopeAt === top && cur) return select(closest(list, last), { fast: true });
  select(first(list), { fast: true });
}
function first(list) {
  const within = layer();
  // A form starts at its first field, a question at the safe answer.
  if (within) return list.find(e => e.matches(".pc-tour-btn:not(.ghost)")) || (within.matches(".pc-overlay") && list.find(e => e.matches(`select, ${TEXT}`)))
    || list.find(e => e.matches(".on, .primary, .pc-ask-t")) || list.find(e => !e.matches("[data-x], .sh-ico")) || list[0];
  const wish = look().first?.();
  return wish && list.includes(wish) ? wish : list.find(e => e.closest("main") && inView(e)) || list.find(inView) || list[0];
}

/* ---------------- moving ---------------- */
const gap = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2);   // Between two stretches, 0 when they overlap.
function best(list, from, dir) {
  const flat = dir === "left" || dir === "right", sign = dir === "right" || dir === "down" ? 1 : -1;
  const [lo, hi, slo, shi] = flat ? ["left", "right", "top", "bottom"] : ["top", "bottom", "left", "right"];
  const near = sign > 0 ? from[hi] : from[lo], mid = (from[lo] + from[hi]) / 2;
  const line = !flat && anchor != null ? anchor : from.width > 460 && !flat ? from.left + 90 : (from[slo] + from[shi]) / 2;
  let win = null, low = Infinity;
  for (const el of list) {
    const r = box(el), m = (r[lo] + r[hi]) / 2;
    if ((m - mid) * sign <= 1) continue;
    const away = ((sign > 0 ? r[lo] : r[hi]) - near) * sign;
    if (away < -Math.min(12, (from[hi] - from[lo]) / 2)) continue;   // Mostly next to it, not past it.
    const side = gap(from[slo], from[shi], r[slo], r[shi]);
    if (flat && side > 26) continue;
    const off = gap(line, line, r[slo], r[shi]);
    const cost = Math.max(0, away) + (flat ? side * 4 + Math.abs(line - (r[slo] + r[shi]) / 2) * .4 : off * (side ? 2.2 : .6));
    if (cost < low) { low = cost; win = el; }
  }
  if (win || !flat) return win;
  // Nothing next to it: a small link at that end of the heading above or below.
  for (const el of list) {
    const r = box(el), m = (r.left + r.right) / 2, side = gap(from.top, from.bottom, r.top, r.bottom);
    if ((m - mid) * sign < 60 || side > 200 || r.width > Math.max(from.width, 160)) continue;
    const cost = side * 3 + Math.abs(m - near);
    if (cost < low) { low = cost; win = el; }
  }
  return win;
}
function move(dir, repeat) {
  settle();
  if (carry) {
    if (!carry.isConnected) carry = cur;   // The list drew itself again.
    key(carry, "Arrow" + ARROWS[dir]);
    settle(); if (cur) select(cur, { fast: true });
    return;
  }
  const within = scope();
  if (!cur) { const s = scrollable(); s?.scrollBy({ top: dir === "down" ? 200 : dir === "up" ? -200 : 0 }); return; }
  if (cur.type === "range" && (dir === "left" || dir === "right")) return nudge(cur, dir === "right" ? 1 : -1);
  const up = dir === "up" || dir === "down", from = box(cur);
  const own = !layer() && look().go?.(dir, cur);
  if (own) { anchor = null; return select(own, { fast: repeat }); }
  if (!up) anchor = null;
  const all = items(within).filter(e => e !== cur);
  // Scrolled away with the right stick: start from what you see.
  if (up && strayed && !inView(cur, within)) {
    const s = scrollers(cur, within)[0], see = all.filter(e => (!s || s.contains(e)) && inView(e, within));
    if (see.length) return select(dir === "down" ? see[0] : see.at(-1), { fast: repeat });
  }
  const inside = all.filter(e => face(cur).contains(e)), parents = all.filter(e => e.contains(cur));
  if (dir === "right" && inside.length) return select(inside.reduce((a, b) => box(b).left < box(a).left ? b : a), { fast: repeat });
  const rest = all.filter(e => !inside.includes(e) && !parents.includes(e));
  if (parents.length && !up) {   // Buttons inside a row: along the row first, then the row itself.
    const next = best(rest.filter(e => parents[0].contains(e)), from, dir);
    if (next) return select(next, { fast: repeat });
    if (dir === "left") return select(parents[0], { fast: repeat });
  }
  for (const s of scrollers(cur, within)) {
    const to = best(rest.filter(e => s.contains(e)), from, dir);
    const more = up && getComputedStyle(s).overflowY !== "hidden" && (dir === "down" ? s.scrollTop + s.clientHeight < s.scrollHeight - 4 : s.scrollTop > 4);
    const view = s.getBoundingClientRect(), far = to && up && (dir === "down" ? box(to).top > view.bottom + view.height * .5 : box(to).bottom < view.top - view.height * .5);
    if (to && !far) return choose(to, up, from, repeat);
    if (more) return s.scrollBy({ top: (dir === "down" ? 1 : -1) * s.clientHeight * .6, behavior: repeat || P.lowRes ? "auto" : "smooth" });   // Text without anything to select.
  }
  const to = best(rest.filter(e => inView(e, within)), from, dir);
  if (to) choose(to, up, from, repeat);
}
function choose(to, up, from, repeat) {
  if (up && anchor == null) anchor = from.width > 460 ? from.left + 90 : from.left + from.width / 2;
  select(to, { fast: repeat });
}
const scrollable = () => {
  const within = scope(), own = cur && scrollers(cur, within).find(s => s.scrollHeight > s.clientHeight + 4);
  return own || [...within.querySelectorAll("main, .cp-body, .pc-ov-box, .pc-notes, div")].find(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
};
/* LT and RT: a screen up or down. */
function page(sign) {
  settle();
  const s = scrollable(); if (!s) return;
  s.scrollBy({ top: sign * s.clientHeight * .85 });
  const see = items().filter(e => s.contains(e) && inView(e));
  if (see.length) select(sign > 0 ? see[0] : see.at(-1), { fast: true });
}

/* ---------------- doing things ---------------- */
const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const changed = el => { el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
function nudge(el, sign) {
  const span = (+el.max || 100) - (+el.min || 0), step = +el.step || 1;
  const by = Math.max(step, Math.round(span / 20 / step) * step);
  el.value = String(+el.value + sign * by);
  changed(el);
}
const TEXT = "textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=date]):not([type=time])";
function activate() {
  settle();
  const el = cur; if (!el) return;
  if (carry) { carry = null; root.classList.remove("pad-carry"); return hints(); }
  if (el.matches("[data-pad-grip], .sh-lay-g, .sh-hed-g")) return lift(el);
  if (el.matches("select")) return P.padPick(el);
  if (el.matches("input[type=date], input[type=time]")) return P.padSpin(el);
  if (el.matches("input[type=range]")) return;
  if (el.matches(TEXT)) return P.padType(el);
  el.click();
  soon();
}
function lift(el) { carry = el; root.classList.add("pad-carry"); hints(); }
/* A panel that opens after a click gets the selection right away. */
const soon = () => [30, 160, 400].forEach(ms => setTimeout(() => {
  if (!on()) return;
  settle();
  const q = document.querySelector(".pc-search-q");   // Search is for typing.
  if (q && !q.dataset.pad) { q.dataset.pad = "1"; P.padType(q); }
}, ms));
function back() {
  if (carry) return activate();
  const top = layer();
  if (!top) {
    if (look().back?.()) return;
    if (P.nav?.back) P.back(); else if (P.route?.name !== "home" && !window.POPPED_NO_BOOT) P.go("home");
    return;
  }
  key(document.activeElement || document.body, "Escape");
  setTimeout(() => { if (top.isConnected && layer() === top) top.querySelector("[data-x], .pc-vid-x, .pc-tour-skip, .pc-upd-later")?.click(); }, 60);
  soon();
}
const RUN = {
  a: activate, b: back,
  x: () => { settle(); if (!layer()) look().play?.(cur); },
  y: () => { settle(); if (!layer()) { look().status?.(cur); soon(); } },
  menu: () => { settle(); if (layer()) return; if (!cur || send(cur, "contextmenu")) look().menu?.(cur); soon(); },
  view: () => { if (look().view) { look().view(); return soon(); } if (!window.POPPED_NO_BOOT && !document.querySelector(".pc-search")) { P.openSearch(); soon(); } },
  ls: () => { settle(); if (carry) activate(); else if (cur && !layer() && look().moves && cur.matches(look().moves)) lift(cur); },
  lb: () => tab(-1), rb: () => tab(1), lt: () => page(-1), rt: () => page(1),
};
function tab(by) {
  const top = layer(), all = top ? [...top.querySelectorAll("nav button, nav a")].filter(shown) : look().tabs?.() || [];
  if (all.length < 2) return;
  const at = all.findIndex(e => e.classList.contains("on"));
  const to = all[at < 0 ? 0 : (at + by + all.length) % all.length];
  if (!top) { curKey = ""; mark(null); last = null; }
  const follow = top && all.includes(cur);
  to.click();
  if (follow && to.isConnected) select(to);
  soon();
}
/* An open keyboard or list takes every button: { press(button), hints() }. */
let panel = null;
P.padPanel = p => { panel = p; if (on()) { settle(); hints(); } };
/* The hidden games use the arrow keys, Enter and Esc. */
const plainKeys = () => document.querySelector(".egd") && !layer();
function press(b, repeat = false) {
  if (panel) return panel.press(b, repeat);
  if (plainKeys()) { const k = ARROWS[b] ? "Arrow" + ARROWS[b] : { a: "Enter", b: "Escape", x: " ", menu: "Enter" }[b]; if (k) key(document.activeElement || document.body, k); return; }
  if (DIRS.includes(b)) return move(b, repeat);
  if (!repeat) RUN[b]?.();
}

/* ---------------- hints ---------------- */
function hints() {
  let list = [];
  if (panel) list = panel.hints?.() || [];
  else if (carry) list = [["up", "Move"], ["a", "Put down"]];
  else if (cur) {
    const verb = cur.dataset.padDo || (cur.matches("select, input[type=date], input[type=time]") ? "Choose" : cur.matches("input[type=range], .cp-item") ? "" : cur.matches(TEXT) ? "Type"
      : cur.matches("[data-pad-grip], .sh-lay-g, .sh-hed-g") ? "Pick up" : cur.matches("input[type=checkbox], input[type=radio]") ? "Switch" : cur.matches("a[href^='#']") ? "Open" : "Select");
    list = [verb && ["a", verb], cur.matches("input[type=range]") && ["left", "Change"], ["b", layer() ? "Close" : "Back"], ...(layer() ? [] : look().hints?.(cur) || [])].filter(Boolean);
  } else if (layer()) list = [["b", "Close"]];
  P.emit("pad", !panel && look().bar ? look().bar(list, !!layer()) : list);
}
P.padHints = hints;

/* ---------------- reading the controller ---------------- */
let usedAt = -1e4;   // When you last pressed or moved something on the controller.
let native = false, held = 0, hot = true, dir = "", since = 0, nextAt = 0, axes = [0, 0, 0, 0];
const on = () => root.classList.contains("pad-on");
P.padOn = on;
P.padSoon = () => soon();   // A panel opened or closed by itself: look again what can be selected.
P.padWake = () => { wake(); P.padHelp?.wake?.(); };   // The companion was opened with the controller.
P.padSelect = el => { if (on()) select(el, { fast: true }); };
function wake() {
  if (on()) return;
  root.classList.add("pad-on");
  if (!cur) { const h = document.querySelector("main :hover"); const e = h && items().filter(i => i.contains(h)).pop(); if (e) mark(e); }
  settle(); hints();
}
function sleep() {
  if (!on()) return;
  root.classList.remove("pad-on", "pad-carry");
  carry = null; panel?.close?.(); mark(null); P.emit("pad", null);
}
const watchers = new Set();   // Settings listens in: fn(pressed names) returning true keeps the press.
P.padWatch = fn => { watchers.add(fn); return () => watchers.delete(fn); };
/* state: { kind, b: bit mask, ax: [left x, left y, right x, right y] }, or null without a controller. */
function feed(state, now) {
  if (!state) { held = 0; dir = ""; return; }
  axes = state.ax;
  if (state.b || axes.some(v => Math.abs(v) > .25)) usedAt = performance.now();
  const down = state.b & ~held, dead = .55;
  held = state.b;
  if (hot) { if (state.b) return; hot = false; }   // Held while the window came to the front: not for Popped.
  const using = down || Math.abs(axes[0]) > dead || Math.abs(axes[1]) > dead || Math.abs(axes[2]) > .3 || Math.abs(axes[3]) > .3;
  if (using && seen !== state.kind) { seen = state.kind; P.emit("padkind", seen); }
  if (settings().enabled === false && !watchers.size) return;
  if (watchers.size) {
    const names = BTN.filter((b, i) => state.b >> i & 1);
    if ([...watchers].map(fn => fn(names)).some(Boolean)) return;
  }
  if (settings().enabled === false) return;
  const was = on();
  if (using) { wake(); P.emit("paduse"); }
  if (homeKey(state.b, down)) return;
  // The first press only shows where you are, like on a console.
  for (let i = 0; i < 12; i++) if (down >> i & 1 && (was || i > 0)) press(BTN[i]);
  const stick = Math.abs(axes[0]) > Math.abs(axes[1]) ? (axes[0] > dead ? "right" : axes[0] < -dead ? "left" : "") : axes[1] > dead ? "down" : axes[1] < -dead ? "up" : "";
  const want = DIRS.find((d, i) => state.b >> (12 + i) & 1) || stick;
  if (want !== dir) { dir = want; since = now; nextAt = now + 380; if (want && was) press(want); }
  else if (want && now >= nextAt) { nextAt = now + (now - since > 1400 ? 55 : 105); press(want, true); }
}
/* The home button opens the look's own menu when you let go, or its quick panel together with A.
   While a game runs it belongs to the companion (controller.py). */
const HOME = 1 << BTN.indexOf("home");
let homeAt = "";   // "alone" or "mixed" while it's held.
function homeKey(b, down) {
  if (!look().home || (P.gameRuns?.() && String(settings().combo) === "home")) { homeAt = ""; return false; }
  if (b & HOME) {
    if (down & HOME) homeAt = "alone";
    if (b & ~HOME) { if (homeAt === "alone" && b & 1) { look().homeA?.(); soon(); } homeAt = "mixed"; }
    return true;
  }
  const was = homeAt; homeAt = "";
  if (was === "alone") { look().home(); soon(); }
  return !!was;
}
/* The right stick scrolls. */
function scroll(ms) {
  const [, , x, y] = axes;
  if (!on() || panel || Math.hypot(x, y) < .2) return;
  const s = scrollable(); if (!s) return;
  const speed = v => Math.abs(v) < .2 ? 0 : v * Math.abs(v) * 2.2 * ms;
  s.scrollBy(speed(x), speed(y)); strayed = true;
}
function own() {
  let pick = null;
  for (const g of navigator.getGamepads?.() || []) {
    if (!g || !g.connected || g.mapping !== "standard") continue;
    let b = 0;
    g.buttons.forEach((x, i) => { if (i < BTN.length && (x.pressed || x.value > .35)) b |= 1 << i; });
    const s = { b, ax: [0, 1, 2, 3].map(i => g.axes[i] || 0), id: g.id };
    if (!pick || b || s.ax.some(v => Math.abs(v) > .4)) pick = s;
  }
  if (pick) { device = pick.id.replace(/\s*\(.*$/, ""); pick.kind = /054c/i.test(pick.id) ? "ps" : /057e/i.test(pick.id) ? "nintendo" : "xbox"; }
  return pick;
}
let nativeState = null, running = false, then = 0;
const DEVICE = { xbox: "Xbox controller", ps: "PlayStation controller", nintendo: "Switch controller" };
P.padNative = (s, steam) => {   // [kind, buttons, four axes], or null: no controller that Python knows.
  native = !!s;
  nativeState = s && { kind: s[0], b: s[1], ax: s.slice(2) };
  if (s) device = steam ? "Controller through Steam" : DEVICE[s[0]];
  start();
};
/* In the background Python stops telling: nothing is held any more. */
addEventListener("blur", () => { if (nativeState) nativeState = { ...nativeState, b: 0, ax: [0, 0, 0, 0] }; });
function frame(now) {
  const ms = Math.min(50, now - then); then = now;
  const s = document.hasFocus() || native ? (native ? nativeState : own()) : null;
  if (!s) hot = true;   // In the background: the presses are for something else.
  feed(s, now); scroll(ms);
  if (on() && !(Math.floor(now / 250) === Math.floor((now - ms) / 250))) { settle(); }   // The page can change under you.
  running = native ? !!nativeState || on() : [...navigator.getGamepads?.() || []].some(Boolean);
  if (running) requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; then = performance.now(); requestAnimationFrame(frame); } }
addEventListener("gamepadconnected", start);
addEventListener("gamepaddisconnected", () => { held = 0; dir = ""; });
if ([...navigator.getGamepads?.() || []].some(Boolean)) start();

/* The mouse or keyboard takes over again. But outside a game Steam can turn the controller into a mouse and keyboard
   too (its desktop layout), a little before or after the press itself. Those are dropped, else every press counts double. */
const usedNow = () => performance.now() - usedAt < 250;
let handing = 0;
function handOver() { if (!usedNow() && !handing) handing = setTimeout(() => { handing = 0; if (!usedNow()) sleep(); }, 120); }
const STEAM_KEYS = /^(Arrow.*|Enter|Escape|Tab|Backspace| |Page.*|Home|End)$/;
const drop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
addEventListener("mousemove", e => { if (on() && e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) handOver(); }, true);
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu", "wheel"])
  addEventListener(type, e => { if (on() && e.isTrusted) { drop(e); handOver(); } }, { capture: true, passive: false });
addEventListener("keydown", e => {
  if (!on() || !e.isTrusted) return;
  if (usedNow() || STEAM_KEYS.test(e.key)) drop(e);
  if (!["Control", "Shift", "Alt", "Meta"].includes(e.key)) handOver();
}, true);

/* Back on a page: what you had selected there. */
let pageAt = location.hash;
P.on("nav", () => {   // Before the new page is drawn.
  if (pageAt === location.hash) return;
  if (cur && !layer()) places.set(pageAt, [curKey, last]);
  pageAt = location.hash;
  if (!on()) return;
  mark(null); last = null; curKey = "";
  before.length = 0; scopeAt = null;
});
let drawn = "";
P.on("moved", hash => { pageAt = drawn = hash; });   // The same page got another address.
P.on("routed", (hash = location.hash) => {
  const again = hash === drawn;
  drawn = hash;
  if (!on()) return;
  if (again) return setTimeout(() => { if (on()) { settle(); hints(); } }, 30);   // The same page, refreshed.
  const was = places.get(hash);
  mark(null); last = null; curKey = "";
  if (was && P.nav.forward) { [curKey, last] = was; }
  anchor = null;
  setTimeout(() => { if (on()) { settle(); hints(); } }, 30);
});

/* The bar with hints, at the bottom of the window and above every panel. */
P.on("pad", list => {
  let bar = document.querySelector(".pad-hints");
  if (!list) { bar?.remove(); return; }
  if (!bar) { bar = document.createElement("div"); bar.className = "pad-hints"; document.body.append(bar); }
  const html = list.map(h => `<span>${h.slice(0, -1).flat().map(b => P.padGlyph(b)).join("")}${P.esc(h.at(-1))}</span>`).join("");
  if (bar.dataset.now !== html) { bar.dataset.now = html; bar.innerHTML = html; }
  const foot = document.querySelector(".sh-foot, .cp-foot, .cx-foot");   // Drawn like the bar it covers.
  if (!foot) return;
  const s = getComputedStyle(foot);
  Object.assign(bar.style, { height: foot.offsetHeight + "px", background: s.background, boxShadow: s.boxShadow, borderTop: s.borderTop, color: getComputedStyle(foot.querySelector("b") || foot).color });
});
P.on("padkind", hints);

/* For tests: P.padTest.press("a"), .sel(). */
P.padTest = { set: el => { anchor = null; carry = null; select(el, { fast: true, quiet: true }); }, move: d => move(d, true), press: (b, repeat) => { wake(); press(b, repeat); }, sel: () => cur, wake, sleep, items, feed: (s, now = performance.now()) => feed(s, now) };
})();
