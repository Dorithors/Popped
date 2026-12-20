/* Shelf: the achievement panel and the deadline editor. */
import { drawAchs, progBar, setOf } from "./pages/game.js";
import { av, I, pctBar, rarBar, spoiler } from "./shared.js";
import { drawAchGuide } from "./guide.js";
const P = window.Popped, $ = P.$, esc = P.esc;

/* Achievement panel. */
export async function openAch(g, api) {
  const a = g.achievements.find(x => x.api === api);
  if (!a) return;
  openG = g; openApi = api;
  const pinned = () => (g.pins || []).includes(api);
  const working = () => (g.note.working || []).includes(api);
  const ico = a.achieved ? a.icon : (a.icongray || a.icon);
  const q = encodeURIComponent(`${P.realName(g)} ${a.name}`);
  const ov = P.overlay(`<div class="sh-achp ${spoiler(a) ? "spoiler" : ""}">
    <button class="sh-ico sh-achp-x" title="Close (Esc)">${I.x}</button>
    <div class="sh-achp-top"><div class="sh-achp-ico ${a.achieved ? "" : "gray"}" style="${ico ? `background-image:url('${esc(P.cached(ico))}')${P.greyIcon(a)}` : ""}">${ico ? "" : I.trophy}</div>
      <div><div class="sh-achp-game"><a href="#/game/${g.appid}">${esc(g.name)}</a></div>
        <h2 class="sh-spoil">${esc(a.name)}</h2><p class="sh-spoil">${esc(a.desc || "No description.")}</p>
        ${spoiler(a) ? `<button class="sh-btn ghost small" id="achReveal">Reveal hidden achievement</button>` : ""}</div></div>
    <div class="sh-achp-stats">
      <div><label>Status</label><b class="${a.achieved ? "ok" : ""}">${a.achieved ? `Unlocked ${a.t ? P.fmtDate(a.t) : ""}` : "Locked"}</b></div>
      <div><label>Players who have it</label><b>${a.pct == null ? "Unknown" : a.pct + "%"}</b></div>
      <div><label>Rarity</label><b ${P.ownRarity() && a.pct != null ? `style="color:${P.textColour(P.rarityTier(a.pct).color)}"` : `class="rar-${P.rarity(a.pct).replace(/\s/g, "").toLowerCase()}"`}>${esc(P.rarity(a.pct))}</b></div>
      ${setOf(a, g) ? `<div><label>Achievement set</label><b>${esc(P.setName(setOf(a, g).name, P.realName(g)))}${setOf(a, g).skip ? " (skipped)" : ""}</b></div>` : ""}
      ${a.archived ? `<div><label>Archived</label><b>Retired by the developer</b></div>` : ""}
      ${a.unobtainable && !a.achieved ? `<div><label>Can it be unlocked?</label><b class="sh-unob-t">${I.danger}Not any more (Steam Hunters)</b></div>` : ""}</div>
    ${rarBar(a.pct)}
    ${a.prog && !a.achieved ? `<section><h4>Your progress</h4>${progBar(a, "big")}</section>` : ""}
    ${(a.flags || []).length ? `<div class="sh-ach-f">${a.flags.map(f => `<span class="sh-flag" title="${esc(P.FLAG_HINT[f] || "")}">${I[f] || ""}${P.FLAGS[f] || f}</span>`).join("")}</div>` : ""}
    <div class="sh-achp-acts">
      <button class="sh-btn ${pinned() ? "" : "primary"}" id="achPin">${I.pin}${pinned() ? "Unpin from Home" : "Pin to Home"}</button>
      ${a.achieved ? "" : `<button class="sh-btn ghost" id="achWork">${working() ? I.star : I.starO}${working() ? "Working on it" : "Mark as working on it"}</button>
        <button class="sh-btn ghost" id="achDl">${I.cal}${(g.deadlines || []).some(d => d.api === api && !d.done) ? "Deadline set" : "Set a deadline"}</button>`}</div>
    <section><h4>Your note</h4><textarea class="sh-input sh-achp-note" id="achNote" maxlength="100000" placeholder="Write a note…">${esc(g.ach_notes?.[api] || "")}</textarea></section>
    <section id="achMine"></section>
    <section id="achFr"></section>
    <section id="achMoments" hidden></section>
    <section><h4>Video guides from YouTube</h4><div id="achVids" class="sh-dim small">Searching YouTube…</div></section>
    <section><h4>Steam guides and threads for “${esc(a.name)}”</h4><div class="sh-dim small sh-achp-hint">Search results from Steam.</div><div id="achGuides" class="sh-dim small">Searching Steam…</div>
      <div class="sh-tiplinks"><a href="https://www.youtube.com/results?search_query=${q}+achievement">More on YouTube ${I.ext}</a>
        <a href="https://truesteamachievements.com/searchresults.aspx?search=${encodeURIComponent(a.name)}">TrueSteamAchievements ${I.ext}</a>
        <a href="https://www.reddit.com/search/?q=${q}">Reddit ${I.ext}</a></div></section></div>`, "sh-achp-ov");
  const box = $(".sh-achp", ov);
  $(".sh-achp-x", ov).onclick = () => P.closeOverlay();
  ov.addEventListener("click", e => { if (e.target.closest("a[href^='#/']")) P.closeOverlay(); });
  $("#achReveal", ov)?.addEventListener("click", e => { box.classList.remove("spoiler"); e.target.remove(); });
  $("#achPin", ov).onclick = async e => {
    const on = !pinned();
    g.pins = on ? [...(g.pins || []), api] : (g.pins || []).filter(x => x !== api);
    e.currentTarget.className = `sh-btn ${on ? "" : "primary"}`; e.currentTarget.innerHTML = `${I.pin}${on ? "Unpin from Home" : "Pin to Home"}`;
    await P.actions.pin(g.appid, api, on); drawAchs(g);
  };
  $("#achWork", ov)?.addEventListener("click", e => {
    const w = new Set(g.note.working || []); w.has(api) ? w.delete(api) : w.add(api);
    g.note.working = [...w]; P.actions.saveNote(g.appid, g.note.text, g.note.working);
    e.currentTarget.innerHTML = `${working() ? I.star : I.starO}${working() ? "Working on it" : "Mark as working on it"}`; drawAchs(g);
  });
  $("#achDl", ov)?.addEventListener("click", () => editDeadline((g.deadlines || []).find(d => d.api === api && !d.done) || { appid: g.appid, api }, g));
  $("#achNote", ov).oninput = e => { g.ach_notes = { ...(g.ach_notes || {}), [api]: e.target.value }; P.actions.saveAchNote(g.appid, api, e.target.value); };
  $("#achNote", ov).onblur = () => drawAchs(g);
  if (!P.IS_WEB) drawAchGuide($("#achMine", ov), g, a, x => openAch(g, x));
  if (!P.IS_WEB) drawMoments($("#achMoments", ov), g, a);
  if (g.has_friends) P.data.friendsFor(g.appid).then(fr => {
    const el = $("#achFr", ov); if (!el) return;
    const have = fr.filter(f => (f.got || []).includes(api));
    el.innerHTML = `<h4>Friends who have it <span class="sh-count">(${have.length} of ${fr.length})</span></h4>${have.length
      ? `<div class="sh-achp-fr">${have.map(f => `<a href="#/friend/${f.steamid}" title="${esc(f.name)}">${av(f)}<span>${esc(f.name)}</span></a>`).join("")}</div>`
      : `<div class="sh-dim small">${fr.length ? "None of your friends have this achievement yet." : "None of your friends own this game."}</div>`}`;
  }).catch(() => {});
  if (P.IS_WEB) { ["#achVids", "#achGuides"].forEach(k => { const el = $(k, ov); if (el) { el.className = "sh-dim small"; el.textContent = "Video and Steam guides are only available in the Windows app."; } }); }
  else P.data.videos(g.appid, a.name).then(r => {
    const el = $("#achVids", ov); if (!el) return;
    const items = (r.items || []).slice(0, 4);
    el.className = "sh-vlist";
    el.innerHTML = items.length ? P.videoRows(items, "pc-vrow sh-vrow") : P.videoEmpty(r, "pc-vempty sh-dim small");
    P.wireVideoRows(el, r.items || [], { mark: { appid: g.appid, api, name: a.name } });
  }).catch(() => { const el = $("#achVids", ov); if (el) el.textContent = "Something went wrong when searching YouTube."; });
  if (!P.IS_WEB) P.data.achSearch(g.appid, a.name).then(r => {
    const el = $("#achGuides", ov); if (!el) return;
    const items = [...(r.guides || []).map(x => ({ ...x, kind: "Guide" })), ...(r.threads || []).map(x => ({ ...x, kind: "Thread" }))];
    el.className = "";
    el.innerHTML = items.length ? items.map(x => `<a class="sh-tip" href="${esc(P.readHref(x.url) || x.url)}"><b>${esc(x.title)}</b><span><em class="sh-tag">${x.kind}</em>${x.replies != null ? ` ${P.plural(x.replies, "reply", "replies")}` : ""}</span></a>`).join("")
      : `<div class="sh-dim small">No guides or threads found.</div>`;
  }).catch(() => { const el = $("#achGuides", ov); if (el) el.textContent = "Something went wrong when searching Steam."; });
}

/* Your moments in guide videos for this achievement: each plays from that second. */
async function drawMoments(el, g, a) {
  const all = await P.api.moments(g.appid).catch(() => []);
  if (!el.isConnected) return;
  const mine = all.filter(m => m.api === a.api).sort((x, y) => x.t - y.t);
  el.hidden = !mine.length;
  el.innerHTML = `<h4>Your moments</h4><div class="sh-mom">${mine.map(m => `<div class="sh-mom-r"><button class="sh-mom-p" data-m="${m.id}" title="Play from ${P.timeText(m.t)}">
      <img src="https://i.ytimg.com/vi/${esc(m.vid)}/mqdefault.jpg" alt="" loading="lazy"><em>${P.timeText(m.t)}</em></button>
    <div><b>${esc(m.title || "YouTube video")}</b><span>${esc(m.channel || "")}</span></div>
    <button class="sh-ico" data-rm="${m.id}" title="Remove this moment">${I.x}</button></div>`).join("")}</div>`;
  const video = m => ({ id: m.vid, title: m.title, channel: m.channel });
  el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { const m = mine.find(x => x.id === b.dataset.m); P.playVideo(video(m), [], { start: m.t, mark: { appid: g.appid, api: a.api, name: a.name } }); });
  el.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => { await P.api.moment_remove(g.appid, b.dataset.rm); drawMoments(el, g, a); });
}
P.on("moments", x => { const el = document.getElementById("achMoments"), g = openG; if (el && g && x?.appid === g.appid) drawMoments(el, g, g.achievements.find(a => a.api === openApi) || {}); });
let openG = null, openApi = "";

export const dlWhat = d => d.title || (d.ach ? `${d.ach}` : d.game || "Deadline");
export const dlWhen = k => { const n = P.daysUntil(k); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n < 0 ? `${-n} days ago` : n < 14 ? `In ${n} days` : P.keyDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short", year: P.keyDate(k).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
export const evWhen = e => { const now = Date.now() / 1000; return e.start > now ? `Starts ${P.fcWhen(e.start)}` : e.end > now ? `Until ${P.fcWhen(e.end)}` : `Ended ${P.fcWhen(e.end)}`; };

/* Add or edit a deadline. */
export async function editDeadline(pre = {}, gctx = null) {
  const L = await P.data.lib().catch(() => ({ games: [] }));
  let g = gctx || (pre.appid ? await P.data.game(pre.appid).catch(() => null) : null);
  const games = L.games.filter(x => !x.done && !x.hidden).sort((a, b) => (b.last_played || 0) - (a.last_played || 0));
  const def = pre.date || P.dayKey(new Date(Date.now() + 14 * 86400000));
  const ov = P.overlay(`<div class="sh-dlg"><h3>${pre.id ? "Edit deadline" : "New deadline"}</h3>
    <label>Game<select class="sh-select" id="dlGame"><option value="">No game (your own event)</option>
      ${games.map(x => `<option value="${x.appid}" ${x.appid === pre.appid ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
      ${pre.appid && !games.some(x => x.appid === pre.appid) ? `<option value="${pre.appid}" selected>${esc(g?.name || pre.game || "This game")}</option>` : ""}</select></label>
    <label id="dlAchL">Goal<select class="sh-select" id="dlAch"></select></label>
    <label>Name <span class="sh-dim">(optional when you picked a game)</span><input class="sh-input" id="dlTitle" maxlength="120" value="${esc(pre.title || "")}" placeholder="e.g. Finish before the sequel, Winter event ends"></label>
    <div class="sh-dl-row"><label>Date<input class="sh-input" type="date" id="dlDate" value="${esc(def)}" min="${P.dayKey(new Date())}"></label>
      <label>Remind me<select class="sh-select" id="dlRem">${[[0, "Only on the day"], [1, "1 day before"], [2, "2 days before"], [3, "3 days before"], [7, "A week before"], [14, "Two weeks before"]]
        .map(([v, l]) => `<option value="${v}" ${(pre.remind ?? 1) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <label>Note<textarea class="sh-input" id="dlNote" rows="2" maxlength="500" placeholder="Why this date, what to do first…">${esc(pre.note || "")}</textarea></label>
    <div class="sh-dl-help" id="dlHelp"></div>
    <div class="sh-goal-acts">${pre.id ? `<button class="sh-btn ghost" id="dlDel">Delete</button><button class="sh-btn ghost" id="dlDone">${pre.done ? "Not done" : "Mark done"}</button>` : ""}
      <span class="sh-sp"></span><button class="sh-btn ghost" id="dlCancel">Cancel</button><button class="sh-btn primary" id="dlSave">Save</button></div></div>`, "sh-goal-ov");
  const sel = $("#dlGame", ov), achSel = $("#dlAch", ov), date = $("#dlDate", ov);
  const fillAch = () => {
    $("#dlAchL", ov).hidden = !g;
    if (!g) return;
    const locked = g.achievements.filter(a => !a.achieved);
    achSel.innerHTML = `<option value="">100% the game (${locked.length} left)</option>` + locked.map(a =>
      `<option value="${esc(a.api)}" ${a.api === pre.api ? "selected" : ""}>${esc(spoiler(a) ? "Hidden achievement" : a.name)}${(a.flags || []).includes("seasonal") ? " (seasonal)" : ""}</option>`).join("");
  };
  const help = () => {
    const el = $("#dlHelp", ov), k = date.value;
    if (!g || !k || achSel.value) { el.innerHTML = ""; return; }
    const f = g.forecast, n = P.daysUntil(k);
    const need = g.est_left_h != null && n > 0 ? P.needPerWeek(g.est_left_h, k) : null;
    el.innerHTML = [f ? `Forecast: ${esc(P.fcText(f))}.` : "",
      need != null ? `To make it you'd play about <b>${need < 1 ? Math.round(need * 60) + " min" : need.toFixed(1) + " h"} a week</b> (${P.fmtH(g.est_left_h)} left).` : ""].filter(Boolean).join(" ");
  };
  sel.onchange = async () => { g = +sel.value ? await P.data.game(+sel.value).catch(() => null) : null; pre.api = ""; fillAch(); help(); };
  achSel.onchange = help; date.oninput = help;
  fillAch(); help();
  $("#dlCancel", ov).onclick = () => P.closeOverlay();
  const after = () => { P.closeOverlay(); P.rerender(); };
  $("#dlDel", ov)?.addEventListener("click", async () => { await P.actions.removeDeadline(pre.id); P.toast("Deadline deleted"); after(); });
  $("#dlDone", ov)?.addEventListener("click", async () => { if (await P.actions.saveDeadline({ ...pre, done: !pre.done })) after(); });
  $("#dlSave", ov).onclick = async () => {
    const d = { id: pre.id, appid: +sel.value || null, api: g ? achSel.value || null : null, title: $("#dlTitle", ov).value, date: date.value,
      remind: +$("#dlRem", ov).value, note: $("#dlNote", ov).value, done: !!pre.done };
    if (await P.actions.saveDeadline(d)) after();
  };
}
