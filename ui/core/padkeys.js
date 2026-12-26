/* With a controller: Popped's own keyboard, choosing from a dropdown, and setting a date or time.
   Each one is a .pad-panel that gets every button until it closes (P.padPanel in pad.js). */
"use strict";
(() => {
const P = window.Popped, esc = P.esc;
const change = el => { el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };

/* A grid of buttons you move through with the D-pad. */
function grid(el, start) {
  let at = start;
  const all = () => [...el.querySelectorAll("button")];
  const show = () => { all().forEach(b => b.classList.toggle("at", b === at)); at?.scrollIntoView({ block: "nearest" }); };
  show();
  return {
    get at() { return at; },
    set(b) { at = b; show(); },
    move(dir) {
      const r = at.getBoundingClientRect(), flat = dir === "left" || dir === "right", sign = dir === "right" || dir === "down" ? 1 : -1;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      let win = null, low = Infinity, wrap = null, far = -Infinity;
      for (const b of all()) {
        if (b === at) continue;
        const q = b.getBoundingClientRect(), bx = q.left + q.width / 2, by = q.top + q.height / 2;
        const along = (flat ? bx - x : by - y) * sign, off = flat ? Math.abs(by - y) : Math.max(0, q.left - x, x - q.right);
        if (flat && off > 4) continue;
        if (along > 2 && along + off * 3 < low) { low = along + off * 3; win = b; }
        if (along < -2 && -along - off * 3 > far) { far = -along - off * 3; wrap = b; }
      }
      if (win || wrap) { at = win || wrap; show(); }
    },
  };
}
function panel(cls, html) {
  const el = document.createElement("div");
  el.className = "pad-panel " + cls;
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

/* ---------------- a dropdown ---------------- */
P.padPick = sel => {
  const groups = [...sel.children].map(c => c.matches("optgroup") ? [c.label, [...c.children]] : ["", [c]]);
  const opts = [...sel.options];
  const el = panel("pad-pick", `<div class="pad-box" role="listbox">${groups.map(([l, os]) => (l ? `<h4>${esc(l)}</h4>` : "")
    + os.filter(o => !o.hidden && !o.disabled).map(o => `<button data-i="${opts.indexOf(o)}" class="${o.selected ? "on" : ""}">${esc(o.textContent)}</button>`).join("")).join("")}</div>`);
  if (!el.querySelector("button")) { el.remove(); return; }
  const g = grid(el, el.querySelector(".on") || el.querySelector("button"));
  const close = () => { el.remove(); P.padPanel(null); };
  const take = b => { const i = +b.dataset.i, was = sel.selectedIndex; close(); if (i !== was) { sel.selectedIndex = i; change(sel); } };
  el.onclick = e => { const b = e.target.closest("button"); b ? take(b) : close(); };
  P.padPanel({
    close, hints: () => [["a", "Choose"], ["b", "Close"]],
    press(b) {
      if (b === "up" || b === "down") g.move(b);
      else if (b === "lt" || b === "rt") for (let i = 0; i < 8; i++) { const was = g.at; g.move(b === "rt" ? "down" : "up"); if ((g.at.getBoundingClientRect().top > was.getBoundingClientRect().top) !== (b === "rt")) { g.set(was); break; } }
      else if (b === "a" && g.at) take(g.at);
      else if (b === "b") close();
    },
  });
};

/* ---------------- a date or a time ---------------- */
P.padSpin = input => {
  const time = input.type === "time", now = new Date(), two = n => String(n).padStart(2, "0");
  const v = input.value ? input.value.split(/[-:]/).map(Number) : time ? [12, 0] : [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const days = () => new Date(v[0], v[1], 0).getDate();
  const parts = time ? [{ i: 0, lo: 0, hi: () => 23 }, { i: 1, lo: 0, hi: () => 59, by: 5 }]
    : [{ i: 2, lo: 1, hi: days }, { i: 1, lo: 1, hi: () => 12, text: n => new Date(2000, n - 1).toLocaleDateString(undefined, { month: "long" }) }, { i: 0, lo: 1970, hi: () => 2100 }];
  let at = 0;
  const el = panel("pad-spin", `<div class="pad-box"></div>`), box = el.firstChild;
  const draw = () => {
    if (!time) v[2] = Math.min(v[2], days());
    box.innerHTML = parts.map((p, k) => `<button class="${k === at ? "at" : ""}" data-k="${k}"><s></s><b>${p.text ? esc(p.text(v[p.i])) : time ? two(v[p.i]) : v[p.i]}</b><u></u></button>`).join("");
  };
  draw();
  const close = () => { el.remove(); P.padPanel(null); };
  const save = value => { close(); if (value !== input.value) { input.value = value; change(input); } };
  P.padPanel({
    close, hints: () => [["up", "Change"], ["a", "Save"], ...(input.required ? [] : [["x", "Clear"]]), ["b", "Cancel"]],
    press(b, repeat) {
      const p = parts[at];
      if (b === "left" || b === "right") at = (at + (b === "right" ? 1 : parts.length - 1)) % parts.length;
      else if (b === "up" || b === "down") {
        const by = p.by || 1, n = v[p.i] + (b === "up" ? by : -by);
        v[p.i] = n > p.hi() ? p.lo : n < p.lo ? p.hi() - (p.hi() % by) * (by > 1) : n;
      } else if (b === "a" && !repeat) return save(time ? v.map(two).join(":") : `${v[0]}-${two(v[1])}-${two(v[2])}`);
      else if (b === "x" && !repeat && !input.required) return save("");
      else if (b === "b") return close();
      draw();
    },
  });
};

/* ---------------- the keyboard ---------------- */
const ROWS = {
  abc: ["1234567890", "qwertyuiop", "asdfghjkl'", "zxcvbnm,.-"],
  sym: ["!?@#&%*+=/", "()[]{}<>|\\", "\"':;_-~^`$", "€£¥©®°•…–—"],
  acc: ["áàâäãåæçčß", "éèêëęíìîïł", "ñńóòôöõøœš", "úùûüýÿžźżğ"],
  num: ["123", "456", "789", ".0-"],
};
P.padType = field => {
  const many = field.matches("textarea"), rich = field.isContentEditable, number = field.type === "number", color = field.type === "color";
  const get = () => rich ? field.textContent : field.value;
  const start = get();
  // A number or a colour is only valid when it's whole, so those are typed here first.
  let own = number || color ? start : null, page = number ? "num" : "abc", up = false;
  field.focus({ preventScroll: true });
  if (own == null && !rich) { try { field.setSelectionRange(start.length, start.length); } catch { own = start; } }
  const el = panel("pad-keys", "");
  const letter = c => up ? c.toUpperCase() : c;
  let g = null;
  const draw = pick => {
    el.innerHTML = `<div class="pad-box ${number ? "num" : ""}">${own != null ? `<div class="pad-typed"><span></span><i></i></div>` : ""}
      ${ROWS[page].map(r => `<div>${[...r].map(c => `<button data-c="${esc(c)}">${esc(letter(c))}</button>`).join("")}</div>`).join("")}
      <div>${number ? "" : `<button class="w2 ${up ? "on" : ""}" data-do="up" aria-label="Capitals">⇧</button><button class="w2" data-do="sym">${page === "sym" ? "abc" : "?!&"}</button><button class="w2" data-do="acc">${page === "acc" ? "abc" : "áéñ"}</button><button class="w6" data-do="space" aria-label="Space"></button>`}
        ${many ? `<button class="w2" data-do="enter" aria-label="New line">↵</button>` : ""}<button class="w2" data-do="del" aria-label="Delete">⌫</button><button class="w3 go" data-do="done">Done</button></div></div>`;
    g = grid(el, pick && el.querySelector(pick) || el.querySelector(number ? '[data-c="5"]' : '[data-c="g"]') || el.querySelector("[data-c]"));
    typed();
    place();
  };
  const typed = () => { const t = el.querySelector(".pad-typed span"); if (t) t.textContent = own; };
  /* At the bottom, unless the field is there. */
  const place = () => {
    const r = field.getBoundingClientRect(), h = el.firstElementChild.offsetHeight + 60;
    el.classList.toggle("top", r.top > innerHeight - h && r.bottom > h);
  };
  const put = text => {
    if (own != null) { own += text; typed(); return; }
    if (rich) { document.execCommand("insertText", false, text); return; }
    if (field.maxLength > 0 && field.value.length + text.length > field.maxLength) return;
    field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const del = () => {
    if (own != null) { own = own.slice(0, -1); typed(); return; }
    if (rich) { document.execCommand("delete"); return; }
    let a = field.selectionStart; const b = field.selectionEnd;
    if (a === b) { if (!a) return; a -= [...field.value.slice(0, a)].at(-1).length; }
    field.setRangeText("", a, b, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const step = by => { if (own == null && !rich) { const n = Math.max(0, Math.min(field.value.length, field.selectionStart + by)); field.setSelectionRange(n, n); } };
  let over = false;
  const close = (enter = false) => {
    if (over) return;
    over = true;
    el.remove(); P.padPanel(null);
    if (own != null && own !== start) {
      field.value = color && /^#?[0-9a-f]{6}$/i.test(own) ? "#" + own.replace("#", "").toLowerCase() : color ? start : own;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (!field.isConnected) return;
    if (get() !== start) field.dispatchEvent(new Event("change", { bubbles: true }));
    if (enter && !many && !rich && !field.matches(".pc-search-q")) field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    if (field.isConnected) field.blur();
  };
  const DO = {
    up: () => { up = !up; draw('[data-do="up"]'); }, space: () => put(" "), del, enter: () => put("\n"), done: () => close(true),
    sym: () => { page = page === "sym" ? "abc" : "sym"; draw('[data-do="sym"]'); }, acc: () => { page = page === "acc" ? "abc" : "acc"; draw('[data-do="acc"]'); },
  };
  const hit = b => {
    if (b.dataset.do) return DO[b.dataset.do]();
    put(letter(b.dataset.c));
    if (up) { up = false; draw(`[data-c="${CSS.escape(b.dataset.c)}"]`); }
  };
  el.onmousedown = e => e.preventDefault();   // The field keeps the cursor.
  el.onclick = e => { const b = e.target.closest("button"); if (b) hit(b); };
  draw();
  P.padPanel({
    close: () => close(),
    hints: () => [["a", "Type"], ["x", "Delete"], ...(number ? [] : [["y", "Space"], ["lt", "Capitals"], ["lb", ["rb"], "Move the cursor"]]), ["menu", "Done"], ["b", "Close"]],
    press(b, repeat) {
      if (["up", "down", "left", "right"].includes(b)) return g.move(b);
      if (b === "x") return del();
      if (repeat) return;
      if (b === "a") hit(g.at);
      else if (b === "y" && !number) put(" ");
      else if (b === "lb") step(-1);
      else if (b === "rb") step(1);
      else if (b === "lt" && !number) DO.up();
      else if (b === "menu") close(true);
      else if (b === "b") close();
    },
  });
};
})();
