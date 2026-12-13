/* Shelf: your own colours. One to five in a gradient, with a direction and how strong they are.
 * Everything shows right away, and the panel stays open while you look at other pages. */
import { I } from "./shared.js";
const P = window.Popped, S = P.state;

const START = { colors: ["#29c566", "#6929c5", "#c56929"], angle: 135, strength: 80 };
let panel = null, close = null;

export function openColours(changed = () => {}) {
  if (panel) return close();
  const before = P.style();
  let mix = before.mix || structuredClone(START), at = 0, hsv = P.hexToHsv(mix.colors[0]), wait = 0;
  const el = panel = document.createElement("section");
  el.className = "sh-colp"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Your own colours");
  el.innerHTML = `<header><h3>Your own colours</h3><button class="sh-ico" data-x aria-label="Close">${I.x}</button></header>
    <div class="sh-colp-m"><button data-m="dark">Dark</button><button data-m="light">Light</button></div>
    <div class="sh-colp-g"></div>
    <div class="sh-colp-sv" tabindex="0" role="slider" aria-label="Saturation and brightness. Use the arrow keys."><i></i></div>
    <input type="range" class="hue" min="0" max="359" aria-label="Hue">
    <div class="sh-colp-x"><i></i><input class="sh-input" maxlength="7" spellcheck="false" aria-label="Colour code">
      <button class="sh-btn ghost small" data-eye ${window.EyeDropper ? "" : "hidden"}>Pick from screen</button></div>
    <div class="sh-colp-b"><button class="sh-btn ghost" data-add>Add colour</button><button class="sh-btn ghost" data-less>Remove</button></div>
    <label>Gradient direction <output data-o="angle"></output><input type="range" data-k="angle" min="0" max="360" step="5"></label>
    <label>Colour intensity <output data-o="strength"></output><input type="range" data-k="strength" min="0" max="100" step="5"></label>
    <div class="sh-colp-b"><button class="sh-btn" data-luck>Surprise me!</button><button class="sh-btn ghost" data-reset>Reset</button></div>`;
  const $ = s => el.querySelector(s), bar = $(".sh-colp-g"), box = $(".sh-colp-sv"), hue = $(".hue"), code = $(".sh-colp-x input");

  const save = () => { clearTimeout(wait); wait = setTimeout(async () => { wait = 0; await P.setStyle({ mix, theme: "", accent: "" }); changed(); }, 50); };
  function draw() {
    const c = mix.colors;
    bar.style.background = c.length > 1 ? `linear-gradient(90deg, ${c.join(", ")})` : c[0];
    bar.classList.toggle("one", c.length < 2);
    if (bar.children.length !== c.length) bar.innerHTML = c.map((_, i) => `<button data-i="${i}" aria-label="Colour ${i + 1}"></button>`).join("");
    [...bar.children].forEach((b, i) => { b.style.background = c[i]; b.classList.toggle("on", i === at); b.setAttribute("aria-pressed", i === at); });
    box.style.setProperty("--h", hsv[0]);
    box.firstChild.style.cssText = `left:${hsv[1] * 100}%;top:${(1 - hsv[2]) * 100}%`;
    hue.value = hsv[0];
    $(".sh-colp-x i").style.background = c[at];
    if (document.activeElement !== code) code.value = c[at].toUpperCase();
    $("[data-add]").disabled = c.length >= P.MIX_MAX; $("[data-less]").disabled = c.length < 2;
    for (const k of ["angle", "strength"]) { $(`[data-k=${k}]`).value = mix[k]; $(`[data-o=${k}]`).textContent = mix[k] + (k === "angle" ? "°" : "%"); }
    const mode = document.documentElement.dataset.theme;
    el.querySelectorAll("[data-m]").forEach(b => b.classList.toggle("on", b.dataset.m === mode));
  }
  const choose = i => { at = i; hsv = P.hexToHsv(mix.colors[i]); draw(); };
  const paint = () => { mix.colors[at] = P.hsvToHex(...hsv); draw(); save(); };
  const use = hex => { mix.colors[at] = hex.toLowerCase(); hsv = P.hexToHsv(hex); draw(); save(); };

  // The colours: click to edit, drag to change the order, arrow keys too.
  const move = to => { if (to < 0 || to >= mix.colors.length || to === at) return; mix.colors.splice(to, 0, mix.colors.splice(at, 1)[0]); at = to; draw(); save(); };
  bar.onpointerdown = e => {
    const b = e.target.closest("[data-i]"); if (!b) return;
    choose(+b.dataset.i); bar.setPointerCapture(e.pointerId);
    bar.onpointermove = m => { const r = bar.getBoundingClientRect(); move(Math.max(0, Math.min(mix.colors.length - 1, Math.round((m.clientX - r.left - 22) / (r.width - 44) * (mix.colors.length - 1))))); };
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
  };
  bar.onclick = e => { const b = e.target.closest("[data-i]"); if (b && !e.detail) choose(+b.dataset.i); };   // Enter or Space.
  bar.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); choose(+e.target.dataset.i); move(at + d); bar.children[at].focus(); } };
  const unit = v => Math.max(0, Math.min(1, v));
  const aim = e => { const r = box.getBoundingClientRect(); hsv[1] = unit((e.clientX - r.left) / r.width); hsv[2] = 1 - unit((e.clientY - r.top) / r.height); paint(); };
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); aim(e); box.onpointermove = aim; };
  box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
  box.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); hsv[1] = unit(hsv[1] + d[0] * .02); hsv[2] = unit(hsv[2] + d[1] * .02); paint(); } };
  hue.oninput = () => { hsv[0] = +hue.value; paint(); };
  code.oninput = () => { const v = code.value.trim().replace(/^#?/, "#"); if (/^#[0-9a-f]{6}$/i.test(v)) use(v); };
  code.onblur = draw;
  $("[data-eye]").onclick = async () => { try { use((await new EyeDropper().open()).sRGBHex); } catch (e) { /* cancelled */ } };
  $("[data-add]").onclick = () => { const [h, s, v] = hsv; mix.colors.splice(at + 1, 0, P.hsvToHex(h + 60, Math.max(s, .4), Math.max(v, .5))); choose(at + 1); save(); };
  $("[data-less]").onclick = () => { mix.colors.splice(at, 1); choose(Math.max(0, at - 1)); save(); };
  el.querySelectorAll("[data-k]").forEach(i => i.oninput = () => { mix[i.dataset.k] = +i.value; draw(); save(); });
  el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
    P.setSetting("theme", b.dataset.m); P.setTheme(b.dataset.m); draw(); changed();
    const row = [...document.querySelectorAll(".sh-srow select")].find(s => s.querySelector('option[value="system"]')); if (row) row.value = b.dataset.m;
  });
  $("[data-luck]").onclick = () => { mix = P.surpriseMix(); choose(0); save(); };
  $("[data-reset]").onclick = async () => {   // The theme you had, or Popped's own.
    clearTimeout(wait); wait = 0;
    await P.setStyle({ mix: null, theme: before.mix ? "" : before.theme, accent: before.mix ? "" : before.accent });
    mix = structuredClone(START); choose(0); changed();
  };
  $("[data-x]").onclick = () => close();
  const key = e => { if (e.key === "Escape" && !document.querySelector(".pc-overlay")) { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", key, true);
  close = () => { document.removeEventListener("keydown", key, true); el.remove(); panel = null; };
  document.body.append(el); draw();
  if (!before.mix) save();
  $("[data-x]").focus({ preventScroll: true });
}
