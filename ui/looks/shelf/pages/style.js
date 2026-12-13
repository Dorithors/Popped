/* Shelf: Settings › Style (the rows with their own controls). */
import { openColours } from "../colours.js";
const P = window.Popped, S = P.state, esc = P.esc, api = P.api;

const SWATCHES = ["#1a9fff", "#22b8cf", "#2fb58a", "#58b368", "#9bc53d", "#d9a441", "#f0793a", "#e5484d", "#e5486d", "#d05fc4", "#a173ee", "#8b98a5"];
const draft = { css: null };   // CSS you typed but didn't use yet.
const base64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
const onlyApp = () => P.IS_WEB && (P.toast("This one needs Popped for Windows.", { web: true }), true);

function pick(accept, then) {
  const f = Object.assign(document.createElement("input"), { type: "file", accept });
  f.onchange = () => f.files[0] && then(f.files[0]);
  f.click();
}

export const STYLE_ROWS = {
  themes(el) {
    const st = P.style(), light = S.settings.theme === "light" || S.settings.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches;
    const look = t => `data-p="${t.id}" style="${esc(P.themeVars(t.id, t.mode ? t.mode === "light" : light))}"`;
    el.innerHTML = `<div class="sh-th">${P.THEMES.filter(t => !t.secret || P.secretFound()).map(t => `<button title="${esc(t.about)}" data-t="${t.id}" class="${!st.mix && t.id === st.theme ? "on" : ""}" aria-pressed="${!st.mix && t.id === st.theme}">
      <i ${look(t)}><s><b></b><b></b><b></b></s><u><b></b><b></b><em></em></u></i>${esc(t.name)}</button>`).join("")}
      <button data-mix class="${st.mix ? "on" : ""}" aria-pressed="${!!st.mix}"><i class="mix" ${st.mix ? `style="background:linear-gradient(${st.mix.angle}deg, ${[...st.mix.colors, st.mix.colors.at(-1)].join(", ")})"` : ""}></i>Your own…</button></div>`;
    el.querySelector("[data-mix]").onclick = () => openColours(() => redraw("themes", "accent"));
    el.querySelectorAll("[data-t]").forEach(b => b.onclick = async () => { await P.setStyle({ theme: b.dataset.t, accent: "", mix: null }); redraw("themes", "accent"); });
  },
  accent(el) {
    const st = P.style();
    if (!st.mix && P.THEMES.find(t => t.id === st.theme).fixed) { el.innerHTML = `<span class="sh-dim">This theme has its own colours.</span>`; return; }
    const own = st.mix ? st.mix.colors[0] : P.THEMES.find(t => t.id === st.theme).accent, now = st.accent || own;
    el.innerHTML = `<div class="sh-swatches">${SWATCHES.map(c => `<button class="sw ${c === now ? "on" : ""}" data-c="${c}" style="background:${c}" title="${c}" aria-label="Accent colour ${c}"></button>`).join("")}
      <input type="color" value="${now}" title="Pick any colour" aria-label="Pick any colour">${st.accent ? `<button class="sh-btn ghost small" data-reset>Theme's own</button>` : ""}</div>`;
    const set = async c => { await P.setStyle({ accent: c === own ? "" : c }); redraw("accent", "themes"); };
    el.querySelectorAll("[data-c]").forEach(b => b.onclick = () => set(b.dataset.c));
    const any = el.querySelector("input"); let wait = 0;
    any.oninput = () => { clearTimeout(wait); wait = setTimeout(() => P.setStyle({ accent: any.value }), 60); };
    any.onchange = () => { clearTimeout(wait); set(any.value); };
    const r = el.querySelector("[data-reset]"); if (r) r.onclick = () => set(own);
  },
  async background(el) {
    const bg = P.style().bg, game = bg && bg.from !== "file" && bg.from !== "latest";
    const games = S.has_data ? (await P.data.lib()).games : [];
    if (!el.isConnected) return;
    const kind = !bg ? "" : game ? "game" : bg.from, name = game ? games.find(g => g.appid === bg.from)?.name || "" : "";
    el.innerHTML = `<div class="sh-bgrow"><select class="sh-select" data-kind aria-label="Background">
        ${[["", "None"], ["file", "Your own picture"], ["latest", "The game you played last"], ["game", "A game you pick"]].map(([k, l]) => `<option value="${k}" ${k === kind ? "selected" : ""}>${l}</option>`).join("")}</select>
      <input class="sh-input" data-game list="shBgGames" placeholder="Type a game's name" value="${esc(name)}" ${kind === "game" ? "" : "hidden"}><datalist id="shBgGames">${games.map(g => `<option value="${esc(g.name)}">`).join("")}</datalist>
      <button class="sh-btn ghost" data-file ${kind === "file" ? "" : "hidden"}>Choose another picture…</button></div>
      ${bg ? `<div class="sh-bgrow"><label>Show it <select class="sh-select" data-k="where"><option value="app">everywhere</option><option value="home" ${bg.where === "home" ? "selected" : ""}>on Home only</option></select></label>
        <label>Blur <input type="range" class="sh-range" data-k="blur" min="0" max="40" value="${bg.blur}"></label>
        <label>Dim <input type="range" class="sh-range" data-k="dim" min="30" max="95" value="${bg.dim}"></label></div>` : ""}`;
    const set = async patch => { const old = P.style().bg; await P.setStyle({ bg: patch && { where: "app", blur: 8, dim: 75, ...old, ...patch } }); };
    const file = () => onlyApp() || pick("image/png,image/jpeg,image/webp,image/gif", async f => {
      if (f.size > 20 * 1024 * 1024) return P.toast("That picture is over 20 MB.");
      const r = await api.set_background(await base64(f));
      if (!r.ok) return P.toast(r.message);
      P.background = r.version; await set({ from: "file" }); redraw("background");
    });
    el.querySelector("[data-kind]").onchange = async e => {
      const v = e.target.value;
      if (v === "file") { if (P.background) { await set({ from: "file" }); redraw("background"); } else { e.target.value = kind; file(); } }
      else if (v === "game") { const i = el.querySelector("[data-game]"); i.hidden = false; i.focus(); }
      else { await set(v ? { from: v } : null); redraw("background"); }
    };
    el.querySelector("[data-file]").onclick = file;
    el.querySelector("[data-game]").onchange = async e => {
      const g = games.find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
      if (!g) return e.target.value.trim() && P.toast("Pick a game from the list.");
      await set({ from: g.appid }); redraw("background");
    };
    let wait = 0;
    el.querySelectorAll("[data-k]").forEach(i => i.oninput = () => { clearTimeout(wait); wait = setTimeout(() => set({ [i.dataset.k]: i.dataset.k === "where" ? i.value : +i.value }), 40); });
  },
  async font(el) {
    const now = P.style().font; let list = [];
    if (!P.IS_WEB) try { list = await api.list_fonts(); } catch (e) { /* only the normal one */ }
    if (!el.isConnected) return;
    if (now && !list.includes(now)) list.unshift(now);
    el.innerHTML = `<select class="sh-select"><option value="">Popped's own</option>${list.map(f => `<option ${f === now ? "selected" : ""} style="font-family:'${esc(f.replace(/'/g, ""))}'">${esc(f)}</option>`).join("")}</select>`;
    el.firstChild.onchange = e => P.setStyle({ font: e.target.value });
  },
  density(el) {
    const now = P.style().density;
    el.innerHTML = `<select class="sh-select">${P.DENSITY.map(([k, l]) => `<option value="${k}" ${k === now ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    el.firstChild.onchange = e => P.setStyle({ density: e.target.value });
  },
  ownCss(el) {
    const kept = P.kept("popped.css");
    el.innerHTML = `<textarea class="sh-input sh-css" maxlength="40000" spellcheck="false" aria-label="Your own CSS" placeholder=".sh-cov-art { border-radius: 8px; }">${esc(draft.css ?? kept)}</textarea>
      <button class="sh-btn" data-use>Try it</button>${kept ? `<button class="sh-btn ghost" data-off>Remove it</button>` : ""}`;
    const box = el.querySelector("textarea");
    box.oninput = () => { draft.css = box.value; };
    box.onkeydown = e => { if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); box.setRangeText("  ", box.selectionStart, box.selectionEnd, "end"); draft.css = box.value; } };
    el.querySelector("[data-use]").onclick = async () => {
      const text = box.value, r = P.cleanCss(text);
      if (text.trim() && !r.css) return P.toast("There's no CSS in here that Popped can use.");
      if (r.dropped) P.toast("Parts that load files from the internet are left out.");
      if (await P.tryStyle(P.style(), text)) { P.keep("popped.css", text || null); draft.css = null; P.drawStyle(); redraw("ownCss"); }
    };
    const off = el.querySelector("[data-off]"); if (off) off.onclick = () => { P.keep("popped.css", null); draft.css = null; P.drawStyle(); redraw("ownCss"); };
  },
  themeFile(el) {
    el.innerHTML = `<button class="sh-btn ghost" data-in>Open a theme…</button><button class="sh-btn ghost" data-out>Save as a theme…</button><button class="sh-btn ghost" data-normal>Back to normal</button>`;
    el.querySelector("[data-in]").onclick = () => pick(".poppedtheme,.json", openTheme);
    el.querySelector("[data-out]").onclick = () => onlyApp() || saveTheme();
    el.querySelector("[data-normal]").onclick = async () => {
      if (!await P.confirmAsk("Back to the normal style?", `<p>Your colours, background, font, spacing and CSS go back to how Popped normally looks.</p>`, "Back to normal")) return;
      P.keep("popped.css", null); P.keep("popped.style", null); draft.css = null;
      if (P.background) { await api.clear_background(); P.background = 0; }
      await P.drawStyle(); redraw();
    };
  },
};

/* Draws these rows again (all of them without names), if Settings › Style is still open. */
function redraw(...ids) {
  for (const id of ids.length ? ids : Object.keys(STYLE_ROWS)) { const el = document.querySelector(`.sh-srow.c-${id} .sh-sc`); if (el) STYLE_ROWS[id](el); }
}

function saveTheme() {
  const ov = P.overlay(`<form class="pc-ask"><h3>Save as a theme</h3><p>Your colours, background, font, spacing and CSS in one file you can share.</p>
    <p><input class="sh-input" style="width:100%;box-sizing:border-box" maxlength="60" value="My theme" aria-label="Theme name"></p>
    <div class="pc-ask-b"><button type="button" class="pc-ask-q">Cancel</button><button class="pc-ask-t">Save</button></div></form>`, "pc-ask-ov");
  const name = ov.querySelector("input"); name.select();
  ov.querySelector(".pc-ask-q").onclick = () => P.closeOverlay();
  ov.querySelector("form").onsubmit = async e => {
    e.preventDefault(); P.closeOverlay();
    const r = await api.save_theme(P.styleToFile(name.value.trim() || "My theme", P.style(), P.kept("popped.css")));
    P.toast(r.ok ? `Theme saved to ${r.path}` : r.message);
  };
}

async function openTheme(file) {
  const t = file.size < 30 * 1024 * 1024 ? P.readThemeFile(await file.text()) : null;
  if (!t) return P.toast("That doesn't look like a Popped theme.");
  if (t.dropped) P.toast("Parts that load files from the internet are left out.");
  if (t.image && P.IS_WEB) { t.image = ""; t.style.bg = null; }
  if (!await P.tryStyle(t.style, t.css, t.image)) return;
  if (t.image) {
    const r = await api.set_background(t.image);
    if (r.ok) P.background = r.version; else { t.style.bg = null; P.toast(r.message); }
  }
  P.keep("popped.css", t.css || null); draft.css = null;
  await P.setStyle(t.style); redraw(); P.toast(`${t.name || "Theme"} is on!`);
}
