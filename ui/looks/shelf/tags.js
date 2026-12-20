/* Shelf: your own tags and scores. */
import { closeMenu, I, menu } from "./shared.js";
import { sortable } from "./layout.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

export const tagChip = t => `<span class="sh-utag c-${esc(t.color)}">${esc(t.name)}</span>`;
export const tagChips = (g, max = 99) => { const ts = P.gameTags(g); return ts.slice(0, max).map(tagChip).join("") + (ts.length > max ? `<span class="sh-utag more">+${ts.length - max}</span>` : ""); };
/* Only when you gave one. */
export const scoreBadge = (g, cls = "") => g.score ? `<span class="sh-score ${cls}" title="Your score: ${g.score}/10">${g.score}</span>` : "";

export const scoreItems = g => [{ header: "Your score" }, ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ label: String(n), checked: g.score === n, on: () => P.actions.setScore(g.appid, n) })),
  ...(g.score ? [{ sep: true }, { label: "Remove the score", on: () => P.actions.setScore(g.appid, null) }] : [])];
/* Short menu rows that open the pickers, for right-click menus. */
export const tagMenuItems = (g, at) => [{ label: "Tags…", hint: P.gameTags(g).length ? String(P.gameTags(g).length) : "", on: () => setTimeout(() => openTagPicker(null, g, at), 0) },
  { label: "Score…", hint: g.score ? `${g.score}/10` : "", on: () => setTimeout(() => menu(document.createElement("i"), scoreItems(g), { at }), 0) }];

/* Tick tags for one game, or type a new one. */
export async function openTagPicker(btn, g, at = null, after = null) {
  await P.data.lib();
  let mine = new Set(g.tags || []), dirty = false, saving = Promise.resolve();
  const m = menu(btn || document.createElement("i"), `<div class="sh-tagpick"><input class="sh-input" type="search" placeholder="Find or add a tag" maxlength="40" spellcheck="false"><div class="sh-tagpick-l"></div>
    <button class="sh-link sh-tagpick-m">${I.edit}Edit your tags</button></div>`, { cls: "sh-tagmenu", at, onClose: () => { if (dirty) saving.then(() => { after?.(); P.emit("changed"); }); } });
  const inp = $("input", m), list = $(".sh-tagpick-l", m);
  const save = () => { g.tags = [...mine]; dirty = true; saving = saving.then(() => P.actions.setGameTags(g.appid, g.tags, true)); };   // The page redraws once, when the picker closes.
  const draw = () => {
    const q = inp.value.trim(), ql = q.toLowerCase(), hits = P.tagDefs.filter(t => !q || t.name.toLowerCase().includes(ql));
    list.innerHTML = hits.map(t => `<label><input type="checkbox" data-t="${esc(t.id)}" ${mine.has(t.id) ? "checked" : ""}>${tagChip(t)}</label>`).join("")
      + (q && !P.tagDefs.some(t => t.name.toLowerCase() === ql) ? `<button class="sh-tagpick-new">${I.plus}Add “${esc(q)}”</button>` : "")
      + (!P.tagDefs.length && !q ? `<div class="sh-dim small">Type a name to make your first tag, like “Comfort game”.</div>` : "");
    $$("input[data-t]", list).forEach(c => c.onchange = () => { c.checked ? mine.add(c.dataset.t) : mine.delete(c.dataset.t); save(); });
    const nb = $(".sh-tagpick-new", list); if (nb) nb.onclick = add;
    // Above the button when it doesn't fit below.
    const b = btn?.getBoundingClientRect(), y0 = b ? b.bottom + 4 : at?.y ?? 8;
    m.style.top = (y0 + m.offsetHeight > innerHeight - 8 ? Math.max(8, (b ? b.top - 4 : innerHeight - 8) - m.offsetHeight) : y0) + "px";
  };
  const add = async () => {
    const q = inp.value.trim(); if (!q) return;
    inp.value = "";
    const id = await P.actions.newTag(q, "grey"); if (!id) { inp.value = q; return; }
    mine.add(id); save(); if (m.isConnected) { draw(); inp.focus(); }
  };
  inp.oninput = draw;
  inp.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); const exact = P.tagDefs.find(t => t.name.toLowerCase() === inp.value.trim().toLowerCase()); if (exact) { mine.has(exact.id) ? mine.delete(exact.id) : mine.add(exact.id); save(); inp.value = ""; draw(); } else add(); }
    if (e.key === "Escape") closeMenu();
  };
  $(".sh-tagpick-m", m).onclick = () => { closeMenu(); manageTags(); };
  draw(); inp.focus();
}

/* All your tags: rename, colour, order, remove. */
export async function manageTags() {
  await P.data.lib();
  const ov = P.overlay(`<div class="sh-dlg sh-tagmgr"><h3>Your tags</h3><p class="sh-dim small">Drag to change the order. Removing a tag takes it off every game.</p>
    <div class="sh-tagmgr-l"></div><div class="sh-tagmgr-add"><input class="sh-input" type="text" placeholder="New tag" maxlength="40" spellcheck="false"><button class="sh-btn small">${I.plus}Add</button></div>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn primary" data-close>Done</button></div></div>`, "sh-goal-ov");
  $("[data-close]", ov).onclick = () => { P.closeOverlay(); P.rerender(); };
  const list = $(".sh-tagmgr-l", ov);
  const LIB_LOAD = () => P.data.lib(true);
  const draw = () => {
    list.innerHTML = P.tagDefs.map(t => {
      const n = (P.state.lib?.games || []).concat(P.state.lib?.noach || []).filter(g => (g.tags || []).includes(t.id)).length;
      return `<div class="sh-tagmgr-r" data-id="${esc(t.id)}"><button class="sh-lay-g" title="Drag to move" aria-label="Move ${esc(t.name)}">${I.grip}</button>
        <input class="sh-input" type="text" value="${esc(t.name)}" maxlength="40" spellcheck="false" aria-label="Name">
        <div class="sh-tagcols">${P.TAG_COLORS.map(c => `<button class="sh-tagcol c-${c} ${t.color === c ? "on" : ""}" data-c="${c}" title="${c[0].toUpperCase() + c.slice(1)}"></button>`).join("")}</div>
        <em>${P.plural(n, "game")}</em><button class="sh-ico" data-rm title="Remove ${esc(t.name)}">${I.x}</button></div>`;
    }).join("") || `<div class="sh-dim small">No tags yet.</div>`;
    $$(".sh-tagmgr-r", list).forEach(r => {
      const id = r.dataset.id, name = $("input", r);
      name.onchange = async () => { if (!await P.actions.editTag(id, { name: name.value })) name.value = P.tagById(id)?.name || ""; else await LIB_LOAD(); };
      $$("[data-c]", r).forEach(b => b.onclick = async () => { if (await P.actions.editTag(id, { color: b.dataset.c })) { await LIB_LOAD(); draw(); } });
      let sure = false;
      $("[data-rm]", r).onclick = async e => {
        if (!sure && $("em", r).textContent[0] !== "0") { sure = true; e.currentTarget.classList.add("sure"); e.currentTarget.title = "Click again to remove it"; return; }
        await P.actions.removeTag(id); await LIB_LOAD(); draw();
      };
    });
  };
  sortable(list, { item: ".sh-tagmgr-r", grip: ".sh-lay-g", list: ".sh-tagmgr-l", stack: true, done: async () => { await P.actions.tagOrder($$(".sh-tagmgr-r", list).map(r => r.dataset.id)); await LIB_LOAD(); } });
  const inp = $(".sh-tagmgr-add input", ov), add = async () => { if (inp.value.trim() && await P.actions.newTag(inp.value.trim(), "grey")) { inp.value = ""; draw(); } };
  $(".sh-tagmgr-add button", ov).onclick = add;
  inp.onkeydown = e => { if (e.key === "Enter") add(); };
  draw();
}
