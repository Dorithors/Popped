/* Shelf: your own guide for a game. Read it with tick boxes, or write it with a toolbar and a preview. */
import { I, menu } from "./shared.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const got = new Map();   // appid -> {text, at, from}
export async function loadGuide(appid, force) {
  if (!force && got.has(appid)) return got.get(appid);
  const g = await P.api.guide(appid).catch(() => ({ text: "", at: 0 }));
  got.set(appid, g);
  return g;
}
const saveLater = P.debounce((appid, text, done) => P.api.guide_save(appid, text).then(done).catch(() => P.toast("Something went wrong when saving your guide.")), 600);
function store(appid, text, done) {
  const g = got.get(appid) || {};
  got.set(appid, { ...g, text });
  saveLater(appid, text, done);
}
export const forgetGuide = appid => got.delete(appid);

const ctxOf = g => ({ appid: g.appid, by: Object.fromEntries((g.achievements || []).map(a => [a.api, a])) });

/* The guide as you read it. Ticking a step saves it. */
function paint(el, g, text, { onAch } = {}) {
  el.innerHTML = P.guide.html(text, ctxOf(g));
  $$("input[data-line]", el).forEach(c => c.onchange = () => {
    const now = P.guide.toggle(got.get(g.appid)?.text ?? text, +c.dataset.line);
    c.closest(".pg-chk").classList.toggle("done", c.checked);
    store(g.appid, now);
    el.dispatchEvent(new CustomEvent("ticked"));
  });
  $$("[data-ach]", el).forEach(b => b.onclick = () => onAch?.(b.dataset.ach));
}
const stepsLine = text => { const s = P.guide.steps(text); return s.n ? `${s.done} of ${P.plural(s.n, "step")} done` : ""; };

/* The Guide view on the game page (and on the guide's own page). */
export async function drawGuide(el, g, { full = false, onAch } = {}) {
  if (P.IS_WEB) { el.innerHTML = P.webNote("Your own guides"); return; }
  const mine = await loadGuide(g.appid);
  if (!el.isConnected) return;
  if (!mine.text) return empty(el, g, { full, onAch });
  el.innerHTML = `<div class="sh-gd-bar"><span class="sh-dim" id="shGdSteps">${stepsLine(mine.text)}</span>${mine.from ? `<em class="sh-gd-from">From a file</em>` : ""}<span class="sh-sp"></span>
      <button class="sh-btn small" id="shGdEdit">${I.edit}Edit</button>
      ${full ? "" : `<a class="sh-btn ghost small" href="#/guide/${g.appid}">Full page</a>`}
      <button class="sh-ico" id="shGdMore" title="More">${I.more}</button></div>
    <div class="pg sh-gd-body" id="shGdBody"></div>`;
  const body = $("#shGdBody", el);
  paint(body, g, mine.text, { onAch });
  body.addEventListener("ticked", () => { const s = $("#shGdSteps", el); if (s) s.textContent = stepsLine(got.get(g.appid).text); });
  $("#shGdEdit", el).onclick = () => editGuide(el, g, { full, onAch });
  $("#shGdMore", el).onclick = e => menu(e.currentTarget, moreItems(g, () => drawGuide(el, g, { full, onAch })), { align: "right" });
}
function empty(el, g, opts) {
  el.innerHTML = `<div class="sh-gd-empty"><b>Write your own guide for ${esc(g.name)}</b>
    <p class="sh-dim">Steps to tick off, pictures and links to achievements. A heading with an achievement in it shows in that achievement's panel too, and the in-game companion has it while you play.</p>
    <div class="sh-gd-acts"><button class="sh-btn primary" id="shGdNew">${I.plus}Start a guide</button>
      <button class="sh-btn ghost" id="shGdOpen">Open a guide file…</button></div></div>`;
  $("#shGdNew", el).onclick = () => editGuide(el, g, { ...opts, start: `# ${g.name}\n\n- [ ] \n` });
  $("#shGdOpen", el).onclick = () => openFile();
}
function moreItems(g, redraw) {
  return [
    { label: "Save as a file to share…", on: () => shareGuide(g) },
    { label: "Open a guide file…", on: () => openFile() },
    { label: "Untick every step", on: async () => { const t = got.get(g.appid).text.replace(/^(\s*[-*]\s+)\[[xX]\]/gm, "$1[ ]"); store(g.appid, t); redraw(); } },
    { sep: true },
    { label: "Delete this guide…", on: async () => {
      if (!await P.confirmAsk("Delete your guide?", `<p>Your guide for ${esc(g.name)} and its pictures are removed. Your restore points and backups still have it.</p>`, "Delete it")) return;
      await P.api.guide_delete(g.appid); got.set(g.appid, { text: "", at: 0 }); redraw(); P.emit("guides");
    } }];
}
async function shareGuide(g) {
  const r = await P.api.guide_share(g.appid).catch(() => null);
  if (!r?.ok) return P.toast(r?.message || "Something went wrong when saving the file.");
  P.toast(`Saved to ${r.path}`);
}
function openFile() {
  const inp = Object.assign(document.createElement("input"), { type: "file", accept: ".poppedguide" });
  inp.onchange = async () => { const f = inp.files[0]; if (f) P.addGuideFile(await f.text(), f.size); };
  inp.click();
}

/* The editor: toolbar, text and a preview. Saves as you type. */
export function editGuide(el, g, { full = false, onAch, start = "" } = {}) {
  const now = got.get(g.appid)?.text || start;
  el.innerHTML = `<div class="sh-gd-tools">
      <button data-ins="h" title="Heading">H</button><button data-ins="step" title="Step to tick off">${I.check}Step</button>
      <button data-ins="li" title="List">• List</button><button data-ins="b" title="Bold"><b>B</b></button><button data-ins="tip" title="Tip">Tip</button>
      <span class="sh-gd-sep"></span>
      <button data-ins="ach" title="Link an achievement">${I.trophy}Achievement</button>
      <button data-ins="shot" title="One of your Steam screenshots">Screenshot</button>
      <button data-ins="pic" title="A picture from your PC">Picture</button>
      <span class="sh-sp"></span><span class="sh-dim small" id="shGdSaved"></span>
      <button class="sh-btn primary small" id="shGdDone">Done</button></div>
    <div class="sh-gd-ed ${full ? "side" : ""}"><textarea class="sh-input sh-gd-text" id="shGdText" maxlength="200000" spellcheck="true"
      placeholder="# Heading&#10;- [ ] A step to tick off&#10;Text, **bold**, links and {{ach:…}} achievements"></textarea>
      <div class="pg sh-gd-prev" id="shGdPrev"></div></div>
    <p class="sh-dim small sh-gd-help"># heading · - [ ] step · - list · 1. list · > tip · **bold** · *italic* · [text](https://…). A heading with an achievement in it is that achievement's section.</p>`;
  const ta = $("#shGdText", el), prev = $("#shGdPrev", el), saved = $("#shGdSaved", el);
  ta.value = now;
  const draw = () => paint(prev, g, ta.value, { onAch });
  const changed = () => { draw(); saved.textContent = "Saving…"; store(g.appid, ta.value, () => { saved.textContent = "Saved"; P.emit("guides"); }); };
  ta.oninput = changed;
  // Ticked somewhere else meanwhile (the achievement panel): start from that.
  ta.onfocus = () => { const cur = got.get(g.appid)?.text; if (cur != null && cur !== ta.value) { ta.value = cur; draw(); } };
  prev.addEventListener("ticked", () => { ta.value = got.get(g.appid).text; });
  draw();
  if (start) changed();
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  $("#shGdDone", el).onclick = () => drawGuide(el, g, { full, onAch });
  $$("[data-ins]", el).forEach(b => b.onclick = e => insert(b.dataset.ins, ta, g, e.currentTarget, changed));
}
/* Puts text at the cursor. Line kinds start a new line. */
function put(ta, text, { line = false, select = "" } = {}) {
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  const pre = line && s > 0 && v[s - 1] !== "\n" ? "\n" : "";
  ta.setRangeText(pre + text, s, e, "end");
  if (select) { const at = ta.value.lastIndexOf(select, ta.selectionEnd); if (at >= 0) ta.setSelectionRange(at, at + select.length); }
  ta.focus();
}
const lineEmpty = ta => { const v = ta.value, s = ta.selectionStart; const a = v.lastIndexOf("\n", s - 1) + 1, b = v.indexOf("\n", s); return !v.slice(a, b < 0 ? v.length : b).trim(); };
async function insert(kind, ta, g, btn, changed) {
  const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
  if (kind === "h") put(ta, `## ${sel || "Heading"}\n`, { line: true, select: sel ? "" : "Heading" });
  else if (kind === "step") put(ta, `- [ ] ${sel}`, { line: true });
  else if (kind === "li") put(ta, `- ${sel}`, { line: true });
  else if (kind === "tip") put(ta, `> ${sel || "Tip"}`, { line: true, select: sel ? "" : "Tip" });
  else if (kind === "b") put(ta, `**${sel || "bold"}**`, { select: sel ? "" : "bold" });
  else if (kind === "ach") {
    const empty = lineEmpty(ta), api = await pickAch(g, empty);
    if (!api) return;
    put(ta, empty ? `## {{ach:${api}}}\n` : `{{ach:${api}}}`, { line: empty });
  } else if (kind === "shot") {
    const name = await pickShot(g);
    if (!name) return;
    const r = await P.api.guide_shot(g.appid, name);
    if (!r.ok) return P.toast(r.message);
    put(ta, `![](pic:${r.name})\n`, { line: true });
  } else if (kind === "pic") {
    const name = await pickFile(g);
    if (!name) return;
    put(ta, `![](pic:${name})\n`, { line: true });
  }
  changed();
}
const pickAch = (g, section) => pickAchievement(g, "Link an achievement",
  section ? "On an empty line it starts a section for that achievement, shown in its panel too." : "It shows with its icon and whether you have it.");
/* Pick one of the game's achievements. */
export function pickAchievement(g, title, hint) {
  return new Promise(res => {
    const ov = P.overlay(`<div class="pc-ask sh-gd-pick"><h3>${esc(title)}</h3>
      <p class="pc-ask-dim">${esc(hint)}</p>
      <input class="sh-input" id="shGdQ" placeholder="Search achievements">
      <div class="sh-gd-list" id="shGdL"></div><div class="pc-ask-b"><button data-x>Cancel</button></div></div>`);
    let done = false;
    const end = v => { if (done) return; done = true; P.closeOverlay(); res(v); };
    const list = $("#shGdL", ov), q = $("#shGdQ", ov);
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const rows = g.achievements.filter(a => !s || a.name.toLowerCase().includes(s) || (a.desc || "").toLowerCase().includes(s)).slice(0, 200);
      list.innerHTML = rows.map(a => `<button data-api="${esc(a.api)}"><i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}"></i><span><b>${esc(a.name)}</b><em>${esc(a.desc || "")}</em></span></button>`).join("") || `<div class="sh-dim small">No achievements match.</div>`;
      $$("[data-api]", list).forEach(b => b.onclick = () => end(b.dataset.api));
    };
    q.oninput = draw; draw(); q.focus();
    $("[data-x]", ov).onclick = () => end(null);
  });
}
async function pickShot(g) {
  const r = await P.data.screenshots(g.appid).catch(() => null);
  const shots = r?.shots || [];
  if (!shots.length) { P.toast(`You have no Steam screenshots of ${g.name} yet.`); return null; }
  return new Promise(res => {
    const ov = P.overlay(`<div class="pc-ask sh-gd-pick wide"><h3>Pick a screenshot</h3>
      <p class="pc-ask-dim">A copy goes into your guide, so it stays when you delete the screenshot.</p>
      <div class="sh-gd-shots">${shots.slice(0, 120).map(x => `<button data-n="${esc(x.name)}" title="${P.fmtDate(x.t)}"><img src="${P.artBase}/shot/${g.appid}/${encodeURIComponent(x.name)}${x.thumb ? "?thumb=1" : ""}" alt="" loading="lazy"></button>`).join("")}</div>
      <div class="pc-ask-b"><button data-x>Cancel</button></div></div>`);
    let done = false;
    const end = v => { if (done) return; done = true; P.closeOverlay(); res(v); };
    $$("[data-n]", ov).forEach(b => b.onclick = () => end(b.dataset.n));
    $("[data-x]", ov).onclick = () => end(null);
  });
}
function pickFile(g) {
  return new Promise(res => {
    const inp = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif" });
    inp.onchange = () => {
      const f = inp.files[0];
      if (!f) return res(null);
      if (f.size > 15 * 1024 * 1024) { P.toast("That picture is over 15 MB."); return res(null); }
      const rd = new FileReader();
      rd.onload = async () => { const r = await P.api.guide_picture(g.appid, rd.result).catch(() => null); if (!r?.ok) P.toast(r?.message || "Something went wrong when adding the picture."); res(r?.ok ? r.name : null); };
      rd.readAsDataURL(f);
    };
    inp.click();
  });
}

/* In the achievement panel: its section of your guide, or a button to start one. */
export async function drawAchGuide(el, g, a, onAch) {
  const mine = await loadGuide(g.appid);
  if (!el.isConnected) return;
  const part = P.guide.section(mine.text, a.api);
  el.innerHTML = part ? `<h4>From your guide</h4><div class="pg small" id="achGd"></div><a class="sh-link small" href="#/guide/${g.appid}">Open your guide</a>`
    : `<h4>Your guide</h4><button class="sh-link small" id="achGdNew">Add a section for this achievement</button>`;
  if (part) {
    paint($("#achGd", el), g, part, { onAch });
    // Ticking here changes the whole guide: find the same line there.
    $$("input[data-line]", el).forEach(c => c.onchange = () => {
      const all = got.get(g.appid).text.split("\n"), first = all.findIndex(l => l.includes(`{{ach:${a.api}}}`) && /^#{1,3}\s/.test(l));
      store(g.appid, P.guide.toggle(all.join("\n"), first + +c.dataset.line));
      c.closest(".pg-chk").classList.toggle("done", c.checked);
    });
  } else $("#achGdNew", el).onclick = async () => {
    const t = (mine.text ? mine.text.replace(/\s*$/, "\n\n") : `# ${g.name}\n\n`) + `## {{ach:${a.api}}}\n- [ ] `;
    const r = await P.api.guide_save(g.appid, t).catch(() => null);
    if (!r?.ok) return P.toast("Something went wrong when saving your guide.");
    got.set(g.appid, { text: t, at: r.at });
    P.closeOverlay(); P.keep("shelf.guideEdit", g.appid); P.go(`guide/${g.appid}`);
  };
}
