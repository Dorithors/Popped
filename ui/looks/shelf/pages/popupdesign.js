/* Shelf: your own popup. Click a part of the popup to change it. */
import { I } from "../shared.js";

const P = window.Popped, S = P.state, esc = P.esc, $ = P.$, $$ = P.$$, api = P.api;
const PILLS = ["x360", "xseries", "xone"];
const ICONS = [["", "The style's own"], ["square", "Square"], ["soft", "Rounded"], ["round", "Round"], ["framed", "With a frame"], ["none", "No icon"]];
const ANIMS = [["", "The style's own"], ["slide", "Slides in"], ["fade", "Fades in"], ["pop", "Pops in"], ["none", "Just appears"]];
const WORDS = [["{name}", "Name"], ["{desc}", "Description"], ["{game}", "Game"], ["{head}", "Achievement unlocked"], ["{pct}", "% of players"],
  ["{rarity}", "Rarity"], ["{progress}", "12/40"], ["{cup}", "Cup"], ["{bar}", "Progress bar"]];
const PART_NAMES = { box: "Popup", icon: "Icon", tiers: "Colours per tier", sound: "Motion and sound" };

/* "Make your own": pick what to start from. */
export async function newDesign() {
  const ov = P.overlay(`<div class="pc-ask sh-pdnew"><h3>Make your own popup</h3><p>Start from one of Popped's styles and change it, or start from nothing.</p>
    <div class="sh-styles">${P.POPUPS.map(([k, l, d]) => `<button data-b="${k}"><b>${esc(l)}</b><span>${esc(d)}</span></button>`).join("")}
      <button data-b="blank"><b>Nothing</b><span>An empty popup to build yourself</span></button></div>
    <div class="pc-ask-b"><button class="pc-ask-q" data-x>Cancel</button></div></div>`, "pc-ask-ov");
  $("[data-x]", ov).onclick = P.closeOverlay;
  $$("[data-b]", ov).forEach(b => b.onclick = async () => {
    const r = await api.own_popup_new(b.dataset.b);
    if (!r?.id) return P.toast(r?.error || "Something went wrong when making the design.");
    S.settings.own_popups = { ...(S.settings.own_popups || {}), [r.id]: r.design };
    P.closeOverlay(); location.hash = "#/settings/popups/own/" + r.id;
  });
}

export async function drawDesigner(set, pid) {
  let d = S.settings.own_popups?.[pid];
  if (!d) {   // Made somewhere else since the page loaded?
    const all = await api.own_popups().catch(() => null);
    if (all?.designs) { S.settings.own_popups = all.designs; d = all.designs[pid]; }
  }
  if (!d) { set.innerHTML = `<h2>Your own popup</h2><p class="sh-lead-in">This design isn't there any more. <a href="#/settings/popups">Back to Achievement popups</a></p>`; return; }
  d = structuredClone(d);
  let tier = "common", part = "box", sample = null, lineCount = 0, fonts = null;
  const route = location.hash;
  set.innerHTML = `<a class="sh-pd-back" href="#/settings/popups">‹ Achievement popups</a>
    <h2 id="pdName"></h2><p class="sh-lead-in">Click a part of the popup to change it. Changes are saved right away.</p>
    <div class="sh-pd-stage" id="pdStage"><iframe id="pdFrame" src="overlay.html" title="Your popup" allowtransparency="true"></iframe></div>
    <div class="sh-pd-bar"><div class="sh-tabs2" id="pdTiers">${P.OWN_TIERS.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join("")}</div>
      <button class="sh-btn ghost" id="pdAgain">${I.play}Play again</button><span class="sh-pd-grow"></span>${P.IS_APP ? `<button class="sh-btn ghost" id="pdReal">${I.play}Show it for real</button>` : ""}<button class="sh-btn" id="pdUse"></button></div>
    <div class="sh-pd-parts" id="pdParts"></div>
    <div id="pdRows"></div>
    <div class="sh-pd-foot"><button class="sh-btn ghost small" id="pdShare">Share as a file</button><button class="sh-btn ghost small" id="pdCopy">Make a copy</button><button class="sh-btn ghost small" id="pdDel">Delete this design</button></div>`;
  const frame = $("#pdFrame", set), alive = () => location.hash === route && document.body.contains(frame);

  /* Saving: right away on screen, a moment later on disk. */
  let saveT = 0;
  const changed = (rows = false) => {
    S.settings.own_popups[pid] = d;
    draw(); if (rows) drawRows();
    clearTimeout(saveT);
    saveT = setTimeout(async () => { const back = await api.own_popup_save(pid, d); if (back) S.settings.own_popups[pid] = back; }, 300);
  };
  async function loadSample() {
    sample = await api.own_popup_sample(pid, tier).catch(() => null);
    if (!alive()) return;
    if (sample) $("#pdStage", set).style.backgroundImage = `url('${(P.artSrc({ appid: sample.appid }, "hero") || [])[0] || ""}')`;
    draw(false);
  }
  function draw(still = true) {
    $("#pdName", set).textContent = d.name;
    $$("#pdTiers button", set).forEach(b => b.classList.toggle("on", b.dataset.t === tier));
    const inUse = S.settings.notify.style === "own-" + pid;
    const use = $("#pdUse", set); use.textContent = inUse ? "In use" : "Use this popup"; use.disabled = inUse;
    const w = frame.contentWindow;
    if (!sample || !w?.showNotification) return;
    w.showNotification({ ...sample, design: d, edit: true, still, selected: part, volume: 0, scale: 1 });
    const pop = w.document.querySelector(".pop");
    lineCount = pop ? pop.querySelectorAll(d.base === "blank" ? ".ln" : ".l0,.l1,.l2").length : 0;
    drawParts();
  }
  function drawParts() {
    const lines = Array.from({ length: Math.max(lineCount, d.base === "blank" ? d.lines.length : 0) }, (_, i) => ["line" + i, `Line ${i + 1}`]);
    const list = [["box", "Popup"], ["icon", "Icon"], ...lines, ["tiers", "Colours per tier"], ["sound", "Motion and sound"]];
    $("#pdParts", set).innerHTML = list.map(([k, l]) => `<button data-p="${k}" class="${k === part ? "on" : ""}">${l}</button>`).join("")
      + (d.base === "blank" && d.lines.length < 4 ? `<button data-add>+ Add a line</button>` : "");
  }
  const row = (label, sub, ctl, cls = "") => `<div class="sh-srow ${cls}"><div class="sh-sl"><b>${label}</b>${sub ? `<span>${sub}</span>` : ""}</div><div class="sh-sc">${ctl}</div></div>`;
  const colour = (key, value, empty = "The style's own") => `<input type="color" data-c="${key}" value="${value || "#888888"}" aria-label="Colour">
    ${value ? `<button class="sh-btn ghost small" data-clear="${key}">Reset</button>` : `<span class="sh-dim small">${empty}</span>`}`;
  const range = (key, value, min, max, off) => `<input type="range" class="sh-range" data-r="${key}" min="${min}" max="${max}" value="${value || min}"><output>${off && !value ? off : value + " px"}</output>
    ${off && value ? `<button class="sh-btn ghost small" data-zero="${key}">Reset</button>` : ""}`;
  const select = (key, value, opts) => `<select class="sh-select" data-s="${key}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${k === value ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  async function drawRows() {
    const el = $("#pdRows", set), blank = d.base === "blank";
    let html = `<h3 class="sh-shead">${esc(PART_NAMES[part] || `Line ${+part.slice(4) + 1}`)}</h3>`;
    if (part === "box") {
      if (!fonts) { fonts = [["", "The style's own"]]; try { (await api.list_fonts()).forEach(f => fonts.push([f, f])); } catch (e) { /* only the normal one */ } if (!alive()) return; }
      html += row("Name", "", `<input class="sh-input" data-text="name" maxlength="40" value="${esc(d.name)}">`)
        + row("Background", "", colour("bg", d.bg, blank ? "Popped's dark grey" : "The style's own"))
        + row("Fade from", "A second colour at the left side", colour("bg2", d.bg2, "No fade"))
        + row("Corners", "", range("radius", d.radius < 0 ? 0 : d.radius, 0, 40, d.radius < 0 ? "The style's own" : ""))
        + (PILLS.includes(d.base) ? "" : row("Width", "", range("width", d.width, 220, 560, "The style's own")))
        + row("Edge", "A line around it", range("border", d.border, 0, 6, "None") + colour("border_color", d.border_color, "Grey"))
        + row("Font", "", select("font", d.font, fonts.some(f => f[0] === d.font) ? fonts : [...fonts, [d.font, d.font]]));
    } else if (part === "icon") {
      html += row("Shape", "", select("icon", d.icon, ICONS)) + row("Size", "", range("icon_size", d.icon_size, 24, 96, "The style's own"));
    } else if (part === "tiers") {
      html += `<p class="sh-lead-in">The cup, the heading and the progress bar take this colour.</p>`
        + P.OWN_TIERS.map(([k, l]) => row(l, k === "done" ? "When you finish a game" : "", colour("accent." + k, d.accent[k], blank ? "Popped's own" : "The style's own"))).join("");
    } else if (part === "sound") {
      const files = await api.own_popup_sounds(pid).catch(() => ({})); if (!alive()) return;
      const chimes = [["", blank ? "Popped's chime" : "The style's own"], ...P.POPUPS.map(([k, l]) => [k, `${l} chime`]), ["file", "Your own file"], ["none", "No sound"]];
      html += row("Comes in", "", select("anim", d.anim, ANIMS))
        + P.OWN_TIERS.map(([k, l]) => row(`Sound: ${l}`, d.sound[k] === "file" ? (files[k] ? esc(files[k]) : "Pick a file") : "",
          select("sound." + k, d.sound[k], chimes) + (d.sound[k] === "file" ? `<label class="sh-btn ghost small sh-snd-pick">Choose file…<input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*" data-file="${k}" hidden></label>` : "")
          + (P.IS_APP ? `<button class="sh-btn ghost small" data-try="${k}">${I.play}Test</button>` : ""))).join("");
    } else {
      const i = +part.slice(4), l = d.lines[i] || { text: "", size: 0, bold: false, color: "" };
      html += row("Text", blank ? "" : "Leave it empty to keep the style's own text",
          `<input class="sh-input sh-pd-text" data-line="${i}" maxlength="120" value="${esc(l.text)}" placeholder="${blank ? "" : "The style's own"}" spellcheck="false">`, "sh-pd-textrow")
        + `<div class="sh-pd-words">${WORDS.map(([w, t]) => `<button data-word="${w}" title="Adds ${w}">${esc(t)}</button>`).join("")}</div>`
        + row("Size", "", range("line.size", l.size, 9, 32, "The style's own"))
        + row("Bold", "", `<label class="sh-tog"><input type="checkbox" data-bold ${l.bold ? "checked" : ""}><span></span></label>`)
        + row("Colour", "", colour("line.color", l.color))
        + (blank ? row("Order", "", `<button class="sh-btn ghost small" data-move="-1" ${i ? "" : "disabled"}>Up</button><button class="sh-btn ghost small" data-move="1" ${i < d.lines.length - 1 ? "" : "disabled"}>Down</button>
            <button class="sh-btn ghost small" data-rm>Remove</button>`) : "");
    }
    el.innerHTML = html;
    wireRows(el);
  }
  /* Where a control's value goes. */
  const line = () => { const i = +part.slice(4); while (d.lines.length <= i) d.lines.push({ text: "", size: 0, bold: false, color: "" }); return d.lines[i]; };
  function put(key, value) {
    if (key.startsWith("accent.") || key.startsWith("sound.")) { const [a, b] = key.split("."); d[a][b] = value; }
    else if (key.startsWith("line.")) line()[key.slice(5)] = value;
    else d[key] = value;
  }
  function wireRows(el) {
    $$("[data-c]", el).forEach(i => i.oninput = () => { put(i.dataset.c, i.value); changed(); });
    $$("[data-c]", el).forEach(i => i.onchange = () => drawRows());
    $$("[data-clear]", el).forEach(b => b.onclick = () => { put(b.dataset.clear, ""); changed(true); });
    $$("[data-r]", el).forEach(i => i.oninput = () => { put(i.dataset.r, +i.value); i.nextElementSibling.textContent = i.value + " px"; changed(); });
    $$("[data-r]", el).forEach(i => i.onchange = () => drawRows());
    $$("[data-zero]", el).forEach(b => b.onclick = () => { put(b.dataset.zero, b.dataset.zero === "radius" ? -1 : 0); changed(true); });
    $$("[data-s]", el).forEach(s => s.onchange = () => { put(s.dataset.s, s.value); changed(true); });
    $$("[data-text]", el).forEach(i => i.oninput = () => { d.name = i.value.replace(/[<>"]/g, "").slice(0, 40) || "My popup"; changed(); });
    const text = $("[data-line]", el);
    if (text) {
      text.oninput = () => { line().text = text.value.replace(/[<>"]/g, ""); changed(); };
      $$("[data-word]", el).forEach(b => b.onclick = () => {
        const at = text.selectionStart ?? text.value.length;
        text.value = (text.value.slice(0, at) + b.dataset.word + text.value.slice(text.selectionEnd ?? at)).slice(0, 120);
        text.focus(); text.selectionStart = text.selectionEnd = at + b.dataset.word.length; text.oninput();
      });
    }
    const bold = $("[data-bold]", el); if (bold) bold.onchange = () => { line().bold = bold.checked; changed(); };
    $$("[data-move]", el).forEach(b => b.onclick = () => {
      const i = +part.slice(4), j = i + +b.dataset.move; [d.lines[i], d.lines[j]] = [d.lines[j], d.lines[i]]; part = "line" + j; changed(true);
    });
    const rm = $("[data-rm]", el); if (rm) rm.onclick = () => { d.lines.splice(+part.slice(4), 1); part = "box"; changed(true); };
    $$("[data-file]", el).forEach(i => i.onchange = async () => {
      const f = i.files[0]; if (!f) return;
      const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(f); });
      const r = await api.own_popup_sound(pid, i.dataset.file, f.name, b64);
      if (!r?.ok) P.toast(r?.message || "Something went wrong when saving the sound.");
      drawRows();
    });
    $$("[data-try]", el).forEach(b => b.onclick = async () => { clearTimeout(saveT); await api.own_popup_save(pid, d); api.own_popup_show(pid, b.dataset.try); });
  }
  const pick = p => { part = p; draw(); drawRows(); };
  window.addEventListener("message", function onPart(e) {
    if (!alive()) return window.removeEventListener("message", onPart);
    if (e.source === frame.contentWindow && e.data?.type === "popped-part") pick(e.data.part);
  });
  $("#pdParts", set).onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.add != null) { d.lines.push({ text: "{desc}", size: 0, bold: false, color: "" }); part = "line" + (d.lines.length - 1); changed(true); return; }
    pick(b.dataset.p);
  };
  $("#pdAgain", set).onclick = () => draw(false);
  $("#pdTiers", set).onclick = e => { const b = e.target.closest("[data-t]"); if (b) { tier = b.dataset.t; loadSample(); } };
  $("#pdUse", set).onclick = () => { P.setSetting("notify.style", "own-" + pid); S.settings.notify.style = "own-" + pid; draw(); P.toast(`Your popups now use ${d.name}!`); };
  const real = $("#pdReal", set); if (real) real.onclick = async () => { clearTimeout(saveT); await api.own_popup_save(pid, d); api.own_popup_show(pid, tier); };
  $("#pdShare", set).onclick = async () => {
    clearTimeout(saveT); await api.own_popup_save(pid, d);
    const r = await api.own_popup_share(pid);
    if (!r?.ok) return P.toast(r?.message || "Something went wrong when saving the file.");
    const big = (r.left_out || []).map(k => P.OWN_TIERS.find(t => t[0] === k)?.[1]).filter(Boolean);
    P.toast(`Saved to ${r.path}${big.length ? `. Left out the ${big.join(" and ")} sound: it's over 8 MB.` : ""}`);
  };
  $("#pdCopy", set).onclick = async () => {
    clearTimeout(saveT); await api.own_popup_save(pid, d);
    const r = await api.own_popup_new("", pid); if (!r?.id) return P.toast(r?.error || "Something went wrong when making the design.");
    S.settings.own_popups[r.id] = r.design; location.hash = "#/settings/popups/own/" + r.id;
  };
  $("#pdDel", set).onclick = async () => {
    if (!await P.confirmAsk(`Delete ${d.name}?`, `<p>Games and settings that use it go back to ${d.base === "blank" ? "the Steam style" : "the style it started from"}. Its sound files are removed too.</p>`, "Delete")) return;
    clearTimeout(saveT); await api.own_popup_delete(pid);
    delete S.settings.own_popups[pid];
    if (S.settings.notify.style === "own-" + pid) S.settings.notify.style = d.base === "blank" ? "steam" : d.base;
    location.hash = "#/settings/popups";
  };
  frame.onload = loadSample;
  drawParts(); drawRows();
}
