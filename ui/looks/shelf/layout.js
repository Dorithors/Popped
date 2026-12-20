/* Shelf: your own layout. Order, names and what's hidden, plus the small panel and the dragging. */
import { I } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

/* A saved layout is { order: [id], on: { id: true | false }, names: { id: "..." }, ...options }. */
export function readLayout(key) {
  let v = null;
  try { v = JSON.parse(P.kept(key, "null")); } catch { /* damaged: start over */ }
  v = v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
  return { ...v, order: Array.isArray(v.order) ? v.order.map(String) : [], on: obj(v.on), names: obj(v.names) };
}
export const saveLayout = (key, v) => P.keep(key, v && JSON.stringify(v));
/* Your order first. Items you never placed come after the one they normally follow. */
export function inOrder(items, order) {
  const out = order.map(id => items.find(x => x.id === id)).filter(Boolean);
  items.forEach((x, i) => {
    if (out.includes(x)) return;
    const prev = items.slice(0, i).reverse().find(y => out.includes(y));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, x);
  });
  return out;
}
export const isOn = (x, L) => L.on[x.id] ?? !x.off;   // off: hidden until you turn it on.

/* Drag items by their grip, or use the arrow keys on it. `list` can match more than one list:
   side by side, or one under the other with `stack`. done(el) gets the item that moved. */
export function sortable(root, { item, grip, list, done, scroller, stack = false }) {
  const listsOf = () => $$(list, root);
  const place = (el, to, y) => {
    const next = [...to.children].find(k => k !== el && k.matches(item) && y < k.getBoundingClientRect().top + k.offsetHeight / 2) || null;
    if (el.parentNode !== to || el.nextElementSibling !== next) to.insertBefore(el, next);
  };
  root.addEventListener("pointerdown", e => {
    const g = e.target.closest(grip), el = g?.closest(item);
    if (!el || e.button) return;
    e.preventDefault(); g.focus({ preventScroll: true });
    let x = e.clientX, y = e.clientY, moved = false, raf = 0;
    const box = scroller?.();
    const step = () => {
      raf = requestAnimationFrame(step);
      if (!moved) return;
      if (box) {
        const r = box.getBoundingClientRect(), up = r.top + 70 - y, down = y - (r.bottom - 70);
        if (up > 0) box.scrollTop -= Math.min(22, up / 3); else if (down > 0) box.scrollTop += Math.min(22, down / 3);
      }
      const lists = listsOf();
      place(el, lists.find(l => { const r = l.getBoundingClientRect(); return stack ? y >= r.top - 6 && y <= r.bottom + 6 : x >= r.left && x <= r.right; }) || el.parentNode, y);
    };
    const move = ev => { x = ev.clientX; y = ev.clientY; if (!moved && Math.abs(y - e.clientY) + Math.abs(x - e.clientX) > 4) { moved = true; el.classList.add("dragging"); document.body.classList.add("sh-dragging"); } };
    const end = () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
      el.classList.remove("dragging"); document.body.classList.remove("sh-dragging");
      if (moved) {   // The click that ends a drag doesn't open the item.
        const eat = ev => { ev.preventDefault(); ev.stopPropagation(); };
        addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => { removeEventListener("click", eat, { capture: true }); done(el); }, 0);
      }
    };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
    step();
  });
  root.addEventListener("keydown", e => {
    const g = e.target.closest?.(grip), el = g?.closest(item);
    if (!el || !e.key.startsWith("Arrow")) return;
    e.preventDefault(); e.stopPropagation();
    const kin = [...el.parentNode.children].filter(k => k.matches(item)), i = kin.indexOf(el), lists = listsOf();
    if (e.key === "ArrowUp" && i > 0) kin[i - 1].before(el);
    else if (e.key === "ArrowDown" && i < kin.length - 1) kin[i + 1].after(el);
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && lists.length > 1) {
      const to = lists[lists.indexOf(el.parentNode) + (e.key === "ArrowLeft" ? -1 : 1)];
      if (!to) return;
      to.append(el);
    } else return;
    g.focus(); el.scrollIntoView({ block: "nearest" });
    done(el);
  });
}

/* ---------------- the panel for tabs, the game list and achievements ---------------- */
let panel = null;
export function closePanel() {
  if (!panel) return;
  panel.remove(); panel = null;
  document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", esc2, true);
}
const outside = e => { if (panel && !panel.contains(e.target)) closePanel(); };
const esc2 = e => { if (e.key === "Escape" && panel) { e.stopPropagation(); e.preventDefault(); closePanel(); } };
P.on("nav", closePanel);

/* Changes apply right away. spec: { key, title, hint, items() , options, names, atLeast, changed() } */
export function openPanel(anchor, spec) {
  closePanel();
  const el = panel = document.createElement("div");
  el.className = "sh-lay"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", spec.title);
  let L = readLayout(spec.key);
  const save = () => { saveLayout(spec.key, L); spec.changed(); };
  const draw = () => {
    const items = inOrder(spec.items?.() || [], L.order);
    const left = items.filter(x => isOn(x, L)).length;
    el.innerHTML = `<header><b>${esc(spec.title)}</b><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
      ${spec.hint ? `<p>${esc(spec.hint)}</p>` : ""}
      ${items.length ? `<div class="sh-lay-l">${items.map(x => { const on = isOn(x, L), last = on && spec.atLeast && left <= spec.atLeast;
        return `<div class="sh-lay-r ${on ? "" : "off"}" data-id="${esc(x.id)}"><button class="sh-lay-g" title="Drag, or use ↑ and ↓" aria-label="Move ${esc(x.label)}">${I.grip}</button>
          ${spec.names ? `<input value="${esc(L.names[x.id] || "")}" placeholder="${esc(x.label)}" maxlength="24" spellcheck="false" aria-label="Name for ${esc(x.label)}">` : `<span>${esc(x.label)}</span>`}
          ${x.hint ? `<em>${esc(x.hint)}</em>` : ""}
          <button class="sh-ico" data-eye title="${last ? "At least one stays" : on ? "Hide" : "Show"}" aria-label="${on ? "Hide" : "Show"} ${esc(x.label)}" ${last ? "disabled" : ""}>${on ? I.eye : I.eyeOff}</button></div>`; }).join("")}</div>` : ""}
      ${(spec.options || []).map(o => `<label class="sh-lay-o"><span>${esc(o.label)}</span>${o.options
        ? `<select class="sh-select small" data-o="${o.id}">${o.options.map(([v, l]) => `<option value="${v}" ${(L[o.id] ?? o.dflt) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`
        : `<input type="checkbox" data-o="${o.id}" ${(L[o.id] ?? o.dflt) ? "checked" : ""}>`}</label>`).join("")}
      <footer><button class="sh-link" data-reset>Back to normal</button></footer>`;
    $("[data-x]", el).onclick = closePanel;
    $("[data-reset]", el).onclick = () => { saveLayout(spec.key, null); L = readLayout(spec.key); spec.changed(); draw(); };
    $$("[data-eye]", el).forEach(b => b.onclick = () => {
      const x = items.find(i => i.id === b.closest("[data-id]").dataset.id), on = !isOn(x, L);
      if (on === !x.off) delete L.on[x.id]; else L.on[x.id] = on;
      save(); draw(); $(`[data-id="${CSS.escape(x.id)}"] [data-eye]`, el)?.focus();
    });
    $$(".sh-lay-r input", el).forEach(i => {
      i.oninput = () => { const id = i.closest("[data-id]").dataset.id, v = i.value.trim(); if (v) L.names[id] = v; else delete L.names[id]; save(); };
      i.onkeydown = e => { if (e.key === "Enter") closePanel(); };
    });
    $$("[data-o]", el).forEach(i => i.onchange = () => { L[i.dataset.o] = i.type === "checkbox" ? i.checked : i.value; save(); });
  };
  sortable(el, { item: ".sh-lay-r", grip: ".sh-lay-g", list: ".sh-lay-l", scroller: () => $(".sh-lay-l", el),
    done: () => { L.order = $$(".sh-lay-r", el).map(r => r.dataset.id); save(); } });
  draw();
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const left = anchor.closest(".sh-side")?.getBoundingClientRect().right + 8 || r.left;   // Next to the game list, so you see it change.
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left)) + "px";
  el.style.top = Math.max(38, Math.min(innerHeight - el.offsetHeight - 8, r.bottom + 6)) + "px";
  setTimeout(() => { if (panel === el) { document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", esc2, true); } }, 0);
  return el;
}
