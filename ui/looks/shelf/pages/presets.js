/* Shelf: Settings › Presets. Switching happens in core/style.js, the files in presets.py. */
import { menu } from "../shared.js";
const P = window.Popped, esc = P.esc, api = P.api;

const PARTS = [["style", "Style", "Theme, colours, background, font, spacing, your CSS and menu sounds"], ["popups", "Popups", "Style, your own designs, place, size, tiers and rarity names"], ["layout", "Layout", "Home, tabs, the game list, saved views, start page and the companion"]];
const partNames = p => PARTS.filter(([id]) => p.parts.includes(id)).map(x => x[1]).join(" · ");
const popupName = id => (P.allPopups().find(x => x[0] === id) || [])[1];
const failed = r => { if (!r.ok) P.toast(r.message); return !r.ok; };

/* A small picture of the preset's colours. */
function tile(p) {
  if (!p.parts.includes("style")) return `<div class="sh-th"><i style="visibility:hidden"></i></div>`;
  let st = null; try { st = P.cleanStyle(JSON.parse(p.style)); } catch { st = P.cleanStyle(null); }
  const th = P.THEMES.find(t => t.id === st.theme), windows = matchMedia("(prefers-color-scheme: light)").matches;
  const light = th.mode ? th.mode === "light" : p.mode === "light" || p.mode === "system" && windows;
  const own = (st.accent ? `--acc: ${st.accent};` : "") + (st.mix ? `--mix: linear-gradient(${st.mix.angle}deg, ${[...st.mix.colors, st.mix.colors.at(-1)].join(", ")});` : "");
  return `<div class="sh-th"><i data-p="${th.id}" style="${esc(P.themeVars(th.id, light) + own)}"><s><b></b><b></b><b></b></s><u><b></b><b></b><em></em></u></i></div>`;
}

const redraw = () => { const el = document.querySelector(".sh-srow.c-presets .sh-sc"); if (el) PRESET_ROWS.presets(el); };

/* One small form with a name, for saving and renaming. */
function ask(title, name, parts, yes, done) {
  const ov = P.overlay(`<form class="sh-vw"><h3>${title}</h3>
    <label class="sh-vw-n">Name<input class="sh-input" maxlength="40" value="${esc(name)}" placeholder="Like Couch or Streaming" autocomplete="off"></label>
    ${parts ? PARTS.map(([id, l, sub]) => `<label class="sh-vw-c"><input type="checkbox" value="${id}" checked><span>${l}<br><span class="sh-dim small">${sub}</span></span></label>`).join("") : ""}
    <div class="sh-goal-acts"><span class="sh-sp"></span><button type="button" class="sh-btn ghost">Cancel</button><button class="sh-btn primary">${yes}</button></div></form>`, "sh-goal-ov");
  const i = ov.querySelector(".sh-input"); i.focus(); i.select();
  ov.querySelector(".ghost").onclick = () => P.closeOverlay();
  ov.querySelector("form").onsubmit = async e => {
    e.preventDefault();
    if (!i.value.trim()) return i.focus();
    const on = [...ov.querySelectorAll("input:checked")].map(x => x.value);
    if (parts && !on.length) return P.toast("Pick at least one part.");
    if (failed(await done(i.value.trim(), on))) return;
    P.closeOverlay(); redraw();
  };
}

export const PRESET_ROWS = {
  async presets(el) {
    const r = await api.presets(P.keptAll());
    if (!el.isConnected) return;
    el.innerHTML = `<div class="sh-pre">${r.items.map((p, i) => `<div class="sh-pre-r">${tile(p)}
        <div class="sh-pre-n"><b title="${esc(p.name)}">${esc(p.name)}</b><span>${[partNames(p), p.popup && `${popupName(p.popup) || p.popup} popups`].filter(Boolean).map(esc).join(" · ")}</span></div>
        ${p.on ? `<span class="sh-pre-on">On now</span>` : `<button class="sh-btn" data-use="${i}">Use</button>`}
        <button class="sh-btn ghost" data-more="${i}" aria-label="More for ${esc(p.name)}">More</button></div>`).join("") || `<div class="sh-dim">None yet. Save how Popped is set up now, change things, and switch back whenever you want.</div>`}
      <div class="sh-pre-b"><button class="sh-btn primary" data-new>Save this setup…</button>${r.before ? `<button class="sh-btn ghost" data-undo title="To how it was before you used a preset">Go back</button>` : ""}</div></div>`;
    el.querySelector("[data-new]").onclick = () => ask("Save this setup", "", true, "Save", (name, parts) => api.preset_save(name, parts, P.keptAll()));
    el.querySelector("[data-undo]")?.addEventListener("click", async () => {
      if (await P.confirmAsk("Go back?", `<p>Popped goes back to how it was before you used a preset. Anything you changed since then in its style, popups and layout is gone.</p>`, "Go back")) P.undoPreset();
    });
    el.querySelectorAll("[data-use]").forEach(b => b.onclick = async () => { b.disabled = true; if (!await P.usePreset(r.items[b.dataset.use])) b.disabled = false; });
    el.querySelectorAll("[data-more]").forEach(b => b.onclick = () => {
      const p = r.items[b.dataset.more];
      menu(b, [
        ...(p.on ? [] : [{ label: "Save what's on now in it", on: async () => {
          if (await P.confirmAsk(`Change “${p.name}”?`, `<p>It gets the ${esc(partNames(p).toLowerCase().replaceAll(" · ", ", ").replace(/, (\w+)$/, " and $1"))} you have on now.</p>`, "Change it") && !failed(await api.preset_save("", [], P.keptAll(), p.id))) { P.toast(`Saved in ${p.name}`); redraw(); }
        } }]),
        { label: "Rename…", on: () => setTimeout(() => ask("Rename preset", p.name, false, "Rename", name => api.preset_change(p.id, "rename", name)), 0) },
        { label: "Share as a file", on: async () => { const x = await api.preset_share(p.id); if (!failed(x)) P.toast(`Saved to ${x.path}`); } },
        { sep: true },
        { label: "Delete", on: async () => { if (await P.confirmAsk(`Delete “${p.name}”?`, `<p>How Popped looks now doesn't change.</p>`, "Delete") && !failed(await api.preset_change(p.id, "delete"))) redraw(); } },
      ], { align: "right" });
    });
  },
  presetFile(el) {
    el.innerHTML = `<button class="sh-btn ghost">Open a preset…</button>`;
    el.firstChild.onclick = () => {
      const f = Object.assign(document.createElement("input"), { type: "file", accept: ".poppedpreset,.json" });
      f.onchange = async () => {
        const file = f.files[0]; if (!file) return;
        if (file.size > 30 * 1024 * 1024) return P.toast("This file is too big.");
        const r = await api.preset_open(await file.text());
        if (failed(r)) return;
        P.toast(`Added ${r.name}. Click Use to try it.`); redraw();
      };
      f.click();
    };
  },
};

P.on("routed", redraw);   // Back shows the page as you left it, and things may have changed since.
