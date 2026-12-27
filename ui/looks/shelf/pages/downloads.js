/* Shelf: downloads and updates. Steam does the downloading. */
import { dlSpeed, downloads } from "../frame.js";
import { I, pctBar, playData } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const STATE = { downloading: "Downloading", paused: "Paused", queued: "Queued", update: "Update waiting", uninstalling: "Uninstalling" };
let recent = [], found = true, shownKey = "";

const gameOf = d => (S.lib?.games || []).find(g => g.appid === d.appid) || { appid: d.appid, name: d.name };
const href = id => `#/${(S.lib?.games || []).some(g => g.appid === id) ? "game" : "app"}/${id}`;
function dur(s) {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const showsBar = d => d.pct != null && d.state !== "update";
function info(d) {
  const speed = d.state === "downloading" ? dlSpeed(d.appid) : 0;
  return [STATE[d.state] || d.state, showsBar(d) ? `${Math.floor(d.pct)}%` : "",
    !d.total ? "" : d.done ? `${P.bytes(d.done)} of ${P.bytes(d.total)}` : `${P.bytes(d.total)} to download`,
    speed ? `${P.bytes(speed)}/s` : "", speed && d.total > d.done ? `${dur((d.total - d.done) / speed)} left` : ""].filter(Boolean).join(" · ");
}
function row(d, big) {
  return `<div class="sh-dlr ${big ? "big" : ""}" data-dlr="${d.appid}"><a class="sh-dlr-art" href="${href(d.appid)}">${P.img(gameOf(d), "header", { alt: d.name })}</a>
    <div class="sh-dlr-b"><a href="${href(d.appid)}"><b>${esc(d.name)}</b></a><span class="sh-dlr-i">${esc(info(d))}</span>${showsBar(d) ? pctBar(d.pct) : ""}</div>
    ${d.state === "update" ? `<button class="sh-btn" ${playData(d)} data-run="${d.appid}" title="Steam updates the game, then starts it">${I.play}Update and play</button>` : ""}</div>`;
}
const doneRow = a => `<div class="sh-dlr"><a class="sh-dlr-art" href="${href(a.appid)}">${P.img(gameOf(a), "header", { alt: a.name })}</a>
  <div class="sh-dlr-b"><a href="${href(a.appid)}"><b>${esc(a.name)}</b></a><span>Updated ${esc(P.ago(a.updated))}${a.size ? ` · ${P.bytes(a.size)}` : ""}</span></div>
  <button class="sh-btn ghost" ${playData(a)} data-run="${a.appid}">${I.play}Play</button></div>`;
const sec = (title, body) => `<section class="sh-sec"><header><h2>${title}</h2></header>${body}</section>`;

export async function pDownloads(main) {
  main.innerHTML = `<div class="sh-dlpage"><header class="sh-dlpage-h"><h1>Downloads</h1>
    <button class="sh-btn ghost" id="dlSteam">${I.ext}Open Steam downloads</button></header><div id="dlBody"></div></div>`;
  $("#dlSteam", main).onclick = () => P.actions.openUrl("steam://open/downloads");
  shownKey = "";
  await loadRecent();
  if (P.route.name === "downloads") updateDownloadsPage(downloads);
}
async function loadRecent() {
  const r = await P.api.downloads_page().catch(() => null);
  recent = r?.recent || [];
  found = r ? r.found : true;
}

/* Called on every status poll. Only the numbers change unless the list itself changed. */
export async function updateDownloadsPage(list) {
  const el = $("#dlBody"); if (!el) return;
  const key = list.map(d => `${d.appid}:${d.state}`).join(",");
  if (key === shownKey) {
    for (const d of list) {
      const r = $(`[data-dlr="${d.appid}"]`, el); if (!r) continue;
      $(".sh-dlr-i", r).textContent = info(d);
      const bar = $(".sh-pbar i", r); if (bar) bar.style.width = `${Math.max(0, Math.min(100, d.pct || 0))}%`;
    }
    return;
  }
  if (shownKey) await loadRecent();   // Something finished or started: the recent list may have changed.
  if (!$("#dlBody")) return;
  shownKey = key;
  if (!found) { el.innerHTML = `<div class="sh-dlidle">Steam wasn't found on this PC.</div>`; return; }
  const act = list.filter(d => d.state === "downloading" || d.state === "uninstalling");
  const next = list.filter(d => !act.includes(d));
  const rec = recent.filter(a => !list.some(d => d.appid === a.appid));
  el.innerHTML = (act.length ? sec("Downloading", act.map(d => row(d, true)).join("")) : `<div class="sh-dlidle">Nothing is downloading right now.</div>`)
    + (next.length ? sec(`Up next <span class="sh-count">(${next.length})</span>`, next.map(d => row(d)).join("")) : "")
    + (rec.length ? sec("Recently updated", rec.map(doneRow).join("")) : "")
    + `<p class="sh-dim small sh-dlnote">Steam does the downloading. Pause, reorder or install new games in Steam.</p>`;
  P.paintPlay(el);
  $$("[data-run]", el).forEach(b => b.onclick = () => P.actions.openUrl(`steam://run/${b.dataset.run}`));
}
