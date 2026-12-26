/* Shelf: your guides. #/guides lists them, #/guide/<appid> is one guide on a page of its own. */
import { pConnect } from "./connect.js";
import { openAch } from "../dialogs.js";
import { drawGuide, editGuide, forgetGuide, loadGuide } from "../guide.js";
import { I } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* A heading's text without the chips' percentages. */
const label = h => { const c = h.cloneNode(true); c.querySelectorAll("em").forEach(e => e.replaceWith("")); return c.textContent.trim(); };

export async function pGuide(main, arg) {
  if (!S.has_data) return pConnect(main);
  return arg ? onePage(main, +arg) : listPage(main);
}

async function listPage(main) {
  main.innerHTML = `<div class="sh-page sh-gdlist"><div class="sh-gdl-head"><h1>Your guides</h1><span class="sh-sp"></span>
      <button class="sh-btn ghost" id="shGdlOpen">Open a guide file…</button><button class="sh-btn primary" id="shGdlNew">${I.plus}Write a guide</button></div>
    <div id="shGdlRows" class="sh-dim">Loading…</div></div>`;
  $("#shGdlNew", main).onclick = async () => { const g = await P.pickGame("Write a guide for…"); if (g) { P.keep("shelf.guideEdit", g.appid); P.go(`guide/${g.appid}`); } };
  $("#shGdlOpen", main).onclick = () => {
    const inp = Object.assign(document.createElement("input"), { type: "file", accept: ".poppedguide" });
    inp.onchange = async () => { const f = inp.files[0]; if (f) P.addGuideFile(await f.text(), f.size); };
    inp.click();
  };
  const rows = await P.api.guide_list().catch(() => []);
  const el = $("#shGdlRows", main);
  if (!el || !["guide", "guides"].includes(P.route.name)) return;
  const L = await P.data.lib().catch(() => null), by = Object.fromEntries([...(L?.games || []), ...(L?.noach || [])].map(g => [g.appid, g]));
  el.className = "";
  el.innerHTML = rows.length ? rows.map(r => {
    const g = by[r.appid] || { appid: r.appid, name: r.name || `App ${r.appid}` };
    return `<a class="sh-gdl-row" href="#/guide/${r.appid}"><div class="sh-gdl-art">${P.img(g, "header", { fallback: "built", alt: g.name })}</div>
      <div><b>${esc(g.name)}</b><span>${esc(r.title && r.title !== g.name ? r.title : "")}</span><em>${r.steps ? `${r.done} of ${P.plural(r.steps, "step")} done · ` : ""}${r.from ? "From a file · " : ""}Changed ${P.ago(r.at)}</em></div></a>`;
  }).join("") : `<div class="sh-gd-empty"><b>No guides yet</b><p class="sh-dim">Write one on any game's page under Your guide, or here. Guides can have steps to tick off, pictures from your screenshots and links to achievements.</p></div>`;
}

async function onePage(main, appid) {
  const g = await P.data.game(appid).catch(() => null);
  if (!g) { main.innerHTML = `<div class="sh-page"><p class="sh-dim">There's no game at this address.</p></div>`; return; }
  g.achievements = g.achievements || [];
  main.innerHTML = `<div class="sh-page sh-gdpage"><div class="sh-gdp-head"><a class="sh-link" href="#/guides">Your guides</a><span class="sh-dim">/</span><a class="sh-link" href="#/game/${g.appid}">${esc(g.name)}</a></div>
    <h1>Your guide for ${esc(g.name)}</h1>
    <div class="sh-gdp-cols"><section class="sh-panel" id="shGdpMain"></section><aside class="sh-gdp-toc" id="shGdpToc"></aside></div></div>`;
  const box = $("#shGdpMain", main), toc = $("#shGdpToc", main);
  const onAch = api => openAch(g, api);
  // The contents follow what's drawn: headings while reading, nothing while writing.
  const contents = () => {
    if (!box.isConnected) return;   // You left.
    const body = $(".sh-gd-body", box);
    $(".sh-gdp-cols", main).classList.toggle("editing", !!$(".sh-gd-ed", box));
    const hs = body ? $$(".pg-h", body) : [];
    toc.hidden = hs.length < 2;
    toc.innerHTML = hs.length < 2 ? "" : `<h4>Contents</h4>${hs.map((h, i) => `<button data-h="${i}" class="lv${h.tagName[1] - 2}">${esc(label(h))}</button>`).join("")}`;
    $$("[data-h]", toc).forEach(b => b.onclick = () => hs[+b.dataset.h].scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  new MutationObserver(P.debounce(contents, 50)).observe(box, { childList: true });
  forgetGuide(appid);   // Fresh from disk: the companion may have ticked steps.
  if (+P.kept("shelf.guideEdit", 0) === appid) {
    P.keep("shelf.guideEdit", 0);
    const mine = await loadGuide(appid);
    editGuide(box, g, { full: true, onAch, start: mine.text ? "" : `# ${g.name}\n\n- [ ] \n` });
  } else await drawGuide(box, g, { full: true, onAch });
  contents();
}
