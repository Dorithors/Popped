/* Shelf: a game's page. */
import { dlWhen, editDeadline, openAch } from "../dialogs.js";
import { drawCoopPanel } from "./coop.js";
import { fileItems, openProps } from "../menus.js";
import { openPanel, readLayout } from "../layout.js";
import { ICON as ST_ICON, statusItems } from "../backlog.js";
import { openTagPicker, scoreItems, tagChips } from "../tags.js";
import { drawGameCards } from "../cards.js";
import { drawGuide, editGuide, pickAchievement } from "../guide.js";
import { diffTag, flagTags, I, inSteam, menu, pctBar, playData, rarBar, spoiler } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

let achSort = P.kept("shelf.achSort", "easy"), achSet = { appid: 0, id: null };   // The set the list is filtered to.
export async function pGame(main, arg) {
  const [g] = await Promise.all([P.data.game(+arg), P.data.lib().catch(() => null)]);   // The library has your tag names.
  // Games you don't own show their store page.
  if (!g) { history.replaceState(null, "", `#/app/${+arg}`); return P.rerender(); }
  if (g.no_ach) return pPlainGame(main, g);
  const sid = g.steamid;
  const won = g.perfect;
  main.innerHTML = `<div class="sh-game ${won ? "won" : ""}">
    <div class="sh-hero">${P.img(g, "hero", { fallback: "header", cls: "sh-hero-img" })}<div class="sh-hero-shade"></div>
      <div class="sh-logo">${P.img(g, "logo", { fallback: "text", cls: "sh-logo-img", alt: g.name })}</div></div>
    <div class="sh-bar">
      ${playBtn(g)}
      <div class="sh-bstat"><i>${I.trophy}</i><div><label>Achievements</label><b>${g.unlocked}/${g.total_ach}</b>${pctBar(g.pct, "mini " + (g.done ? "gold" : ""))}</div></div>
      <div class="sh-bstat"><i>${I.grind}</i><div><label>Time to 100%</label><b>${g.done ? "Done" : g.est_left_h == null ? "No estimate" : "≈ " + P.hrs(g.est_left_h)}</b></div></div>
      <div class="sh-bstat"><i>${I.difficulty}</i><div><label>Difficulty</label>${diffTag(g)}</div></div>
      <div class="sh-bstat"><i>${I.play}</i><div><label>Play time</label><b>${P.hrs(g.playtime_h)}</b></div></div>
      <div class="sh-bstat lp"><i>${I.refresh}</i><div><label>Last played</label><b>${g.last_played ? P.fmtDate(g.last_played) : "Never"}</b></div></div>
      ${g.installed && g.size ? `<div class="sh-bstat sz"><i>${I.download}</i><div><label>Size on disk</label><b>${P.bytes(g.size)}</b></div></div>` : ""}
      <div class="sh-bar-r">
        ${statusBtn(g)}
        <a class="sh-ico big" href="#/app/${g.appid}" title="Store page">${I.ext}</a>
        <button class="sh-ico big" id="shMore" title="More">${I.gear}</button></div>
    </div>
    ${won ? `<div class="sh-won"><i>${P.CUP}</i><div class="sh-won-t"><b>100% complete</b>
        <span>Your ${P.nth(won.nth)} perfect game${won.last ? ` · finished ${P.fmtDate(won.last)} ${P.daysText(won.days)}` : ""}</span></div>
      ${won.rarest ? `<button class="sh-won-r" id="shWonR" title="Your rarest achievement in this game">${won.rarest.icon ? `<img src="${esc(P.cached(won.rarest.icon))}" alt="">` : ""}<span><b>${esc(won.rarest.name)}</b><small>Your rarest: ${won.rarest.pct}%</small></span></button>` : ""}
      <button class="sh-btn" id="shWonGo">${I.play}Play the celebration</button></div>` : ""}
    <div class="sh-sub">${flagTags(g)}${myTags(g)}<div class="sh-goalchip" id="shGoalChip"></div><span class="sh-sub-sp"></span><div class="sh-friends-mini" id="shFrMini"></div></div>
    <div class="sh-cols"><div class="sh-colmain">
      <section class="sh-panel sh-last" id="shLastS" hidden></section>
      <section class="sh-panel sh-achs"><header><div class="sh-tabs2 sh-achview"><button data-av="list">Achievements</button><button data-av="plan">Hunt plan</button><button data-av="guide">Your guide</button></div>
        <span class="sh-dim">You've unlocked ${g.unlocked}/${g.total_ach} (${g.pct.toFixed(0)}%)</span>
        <select class="sh-select small" id="shAchSort"><option value="easy">Easiest first</option><option value="rare">Rarest first</option><option value="name">Name</option><option value="recent">Newest unlock</option><option value="steam">Steam's order</option></select>
        <button class="sh-ico" id="shAchEd" title="Customize this list">${I.edit}</button></header>
        ${pctBar(g.pct, "wide " + (g.done ? "gold" : ""))}${g.unobtainable_left ? `<div class="sh-unob">${I.danger}<div><b>${P.plural(g.unobtainable_left, "achievement")} can't be unlocked any more</b><span>Steam Hunters lists ${g.unobtainable_left === 1 ? "it" : "them"} as unobtainable, so a real 100% isn't possible. ${g.unobtainable_left === 1 ? "It's" : "They're"} left out of difficulty, your hunt plan and the checklist. <a class="sh-link" href="https://steamhunters.com/apps/${g.appid}/achievements">See why on Steam Hunters</a></span></div></div>` : ""}${g.online?.n && !g.online.only ? `<div class="sh-onlrow"><button class="sh-onl ${g.online.skip ? "" : "on"}" id="shOnline" title="${g.online.skip ? "Online achievements are skipped. Click to count them" : "Click to skip online achievements in this game"}">${I.online}Online achievements <b>${g.online.skip ? `Skipped (${g.skipped_left} left)` : "Counted"}</b></button></div>` : ""}${(g.set_list || []).length ? `<div class="sh-sets" id="shSets"></div>` : ""}<div id="shAchList"></div></section>
      <section class="sh-panel sh-gx"><header><div class="sh-tabs2"><button data-gx="news">News</button><button data-gx="tips">Tips &amp; tricks</button><button data-gx="videos">Videos</button></div>
        <button class="sh-ico" id="shGxRef" title="Reload">${I.refresh}</button></header><div id="shGx" class="sh-dim small">Loading…</div></section>
      </div>
      <div class="sh-colside">
        <section class="sh-panel"><header><h3>Notes</h3></header>
          <textarea class="sh-input sh-notes" id="shNote" rows="5" maxlength="100000" placeholder="Write a note…">${esc(g.note.text || "")}</textarea>
          <div id="shWorking"></div></section>
        <section class="sh-panel sh-time" id="shTimeP"></section>
        <section class="sh-panel sh-fc-p" id="shFcP"></section>
        <section class="sh-panel sh-sess-p" id="shSessP" hidden></section>
        <section class="sh-panel sh-shots-p" id="shShotsP" hidden></section>
        <section class="sh-panel sh-crd-p" id="shCardsP" hidden></section>
        <section class="sh-panel" id="shFrPanel" ${g.has_friends ? "" : "hidden"}><header><h3>Friends</h3></header><div id="shFrList" class="sh-dim">Loading…</div></section>
        <section class="sh-panel" id="shCoop" hidden></section>
        <section class="sh-panel"><header><h3>Info</h3></header><dl class="sh-info">
          ${g.genres.length ? `<dt>Genre</dt><dd>${g.genres.map(esc).join(", ")}</dd>` : ""}
          ${g.developers.length ? `<dt>Developer</dt><dd>${g.developers.map(esc).join(", ")}</dd>` : ""}
          <dt>Controller</dt><dd>${P.CTRL[g.controller] || "Unknown"}</dd><dt>Steam Deck</dt><dd>${P.DECK[g.deck] || "Unknown"}</dd></dl>
          <div class="sh-links"><a href="https://steamcommunity.com/app/${g.appid}/guides/">Guides ${I.ext}</a>
          ${sid ? `<a href="https://steamcommunity.com/profiles/${sid}/stats/${g.appid}/achievements">Your achievements on Steam ${I.ext}</a>` : ""}</div></section>
      </div></div></div>`;
  if (won) {
    $("#shWonGo").onclick = () => P.celebrate({ ...g, ...won });
    $("#shWonR")?.addEventListener("click", () => openAch(g, won.rarest.api));
  }
  wirePlay(g);
  drawGameForecast(g);
  wireMine(g);
  $("#shMore").onclick = e => menu(e.currentTarget, moreItems(g), { align: "right" });
  $("#shAchEd").onclick = e => openPanel(e.currentTarget, { key: ACH_KEY, title: "Achievement list", changed: () => drawAchs(g), options: [
    { id: "group", label: "Group by", dflt: "state", options: [["state", "Locked and unlocked"], ["rarity", "Rarity"], ["set", "Achievement set"], ["none", "Nothing"]] },
    { id: "icon", label: "Icon size", dflt: "l", options: [["s", "Small"], ["m", "Medium"], ["l", "Large"]] },
    { id: "open", label: "Start with unlocked ones open", dflt: false }, { id: "desc", label: "Description", dflt: true }, { id: "flags", label: "Tags, like Missable or Online", dflt: true },
    { id: "pct", label: "Percent of players", dflt: true }, { id: "rar", label: "Rarity name", dflt: P.ownRarity() }, { id: "when", label: "Unlock date", dflt: true }, { id: "star", label: "Working on star", dflt: true }] });
  $("#shAchSort").value = achSort;
  if ($("#shAchSort").selectedIndex < 0) $("#shAchSort").value = achSort = "easy";
  $("#shAchSort").onchange = e => { achSort = e.target.value; P.keep("shelf.achSort", achSort); drawAchs(g); };
  $("#shNote").oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working); };
  drawAchs(g);
  if (g.has_friends) drawFriends(g);
  drawGx(g);
  drawGameTime(g);
  drawGameShots(g);
  drawGameCards($("#shCardsP"), g);
  drawGameSessions(g);
  drawGoalChip(g);
}
/* The More menu. */
export const moreItems = g => [
  { label: "Set a deadline…", on: () => editDeadline({ appid: g.appid }, g) },
  { label: "Share card…", hint: g.done ? "Perfect game" : `${g.unlocked}/${g.total_ach}`, on: () => P.shareCard("game", g, `${g.name} ${g.done ? "100%" : "progress"}`) },
  { label: "Open in-game companion", hint: P.keyText("companion"), on: () => P.settingsApi.openCompanion(g.appid) },
  { label: "Hide from library", on: () => P.actions.hide(g.appid, true).then(() => P.go("library")) },
  { label: "Properties…", on: () => openProps(g.appid) },
  { sep: true },
  ...(g.installed ? fileItems(g) : [{ label: "Install…", on: () => P.actions.install(g.appid, g.name) }]),
];
/* Your status, tags and score. The score shows only once you gave one. */
export const statusBtn = g => `<button class="sh-stbtn ${g.status ? "on st-" + g.status : ""}" id="shTrack" data-appid="${g.appid}" data-name="${esc(g.name)}" title="Status">${g.status ? ST_ICON[g.status] : I.starO}<span>${g.status ? P.STATUS[g.status] : "No status"}</span>${I.down}</button>`;
export const myTags = g => `<div class="sh-mytags">${tagChips(g)}<button class="sh-mytag-add" id="shTagAdd" title="Your tags">${I.plus}${(g.tags || []).length ? "" : "Tag"}</button>
  <button class="sh-score sh-score-b ${g.score ? "" : "none"}" id="shScore" title="${g.score ? `Your score: ${g.score}/10` : "Give it a score"}">${g.score || "Score"}${g.score ? "<small>/10</small>" : ""}</button></div>`;
export function wireMine(g) {
  $("#shTrack").onclick = e => menu(e.currentTarget, [...statusItems(g), { sep: true }, { label: "Open your backlog", on: () => P.go("backlog") }], { align: "right" });
  $("#shTagAdd").onclick = e => openTagPicker(e.currentTarget, g);
  $("#shScore").onclick = e => menu(e.currentTarget, scoreItems(g));
}
/* A game you own without Steam achievements: like Steam's library page. */
function pPlainGame(main, g) {
  if (gxTab === "videos") gxTab = "news";
  main.innerHTML = `<div class="sh-game sh-game-plain">
    <div class="sh-hero">${P.img(g, "hero", { fallback: "header", cls: "sh-hero-img" })}<div class="sh-hero-shade"></div>
      <div class="sh-logo">${P.img(g, "logo", { fallback: "text", cls: "sh-logo-img", alt: g.name })}</div></div>
    <div class="sh-bar">
      ${playBtn(g)}
      <div class="sh-bstat"><i>${I.play}</i><div><label>Play time</label><b>${P.hrs(g.playtime_h)}</b></div></div>
      <div class="sh-bstat"><i>${I.refresh}</i><div><label>Last played</label><b>${g.last_played ? P.fmtDate(g.last_played) : "Never"}</b></div></div>
      ${g.installed && g.size ? `<div class="sh-bstat"><i>${I.download}</i><div><label>Size on disk</label><b>${P.bytes(g.size)}</b></div></div>` : ""}
      <div class="sh-bar-r">
        ${statusBtn(g)}
        <a class="sh-ico big" href="#/app/${g.appid}" title="Store page">${I.ext}</a>
        <button class="sh-ico big" id="shMore" title="More">${I.gear}</button></div>
    </div>
    <div class="sh-sub"><span class="sh-dim small">This game has no Steam achievements.</span>${myTags(g)}</div>
    <div class="sh-cols"><div class="sh-colmain">
      <section class="sh-panel sh-gx"><header><div class="sh-tabs2"><button data-gx="news">News</button><button data-gx="tips">Guides</button></div>
        <button class="sh-ico" id="shGxRef" title="Reload">${I.refresh}</button></header><div id="shGx" class="sh-dim small">Loading…</div></section>
      </div>
      <div class="sh-colside">
        <section class="sh-panel"><header><h3>Notes</h3></header>
          <textarea class="sh-input sh-notes" id="shNote" rows="5" maxlength="100000" placeholder="Write a note…">${esc(g.note.text || "")}</textarea></section>
        <section class="sh-panel sh-sess-p" id="shSessP" hidden></section>
        <section class="sh-panel sh-shots-p" id="shShotsP" hidden></section>
        <section class="sh-panel sh-crd-p" id="shCardsP" hidden></section>
        <section class="sh-panel"><header><h3>Info</h3></header><dl class="sh-info">
          ${g.genres.length ? `<dt>Genre</dt><dd>${g.genres.map(esc).join(", ")}</dd>` : ""}
          ${(g.developers || []).length ? `<dt>Developer</dt><dd>${g.developers.map(esc).join(", ")}</dd>` : ""}
          <dt>Controller</dt><dd>${P.CTRL[g.controller] || "Unknown"}</dd><dt>Steam Deck</dt><dd>${P.DECK[g.deck] || "Unknown"}</dd></dl>
          <div class="sh-links"><a href="${esc(inSteam(`https://steamcommunity.com/app/${g.appid}/guides/`))}">Guides ${I.ext}</a>
          <a href="${esc(inSteam(`https://steamcommunity.com/app/${g.appid}/discussions/`))}">Discussions ${I.ext}</a></div></section>
      </div></div></div>`;
  wirePlay(g);
  wireMine(g);
  $("#shMore").onclick = e => menu(e.currentTarget, [
    { label: "Properties…", on: () => openProps(g.appid) },
    { sep: true },
    ...(g.installed ? fileItems(g) : [{ label: "Install…", on: () => P.actions.install(g.appid, g.name) }]),
  ], { align: "right" });
  $("#shNote").oninput = e => { g.note.text = e.target.value; P.actions.saveNote(g.appid, g.note.text, g.note.working || []); };
  drawGx(g);
  drawGameShots(g);
  drawGameCards($("#shCardsP"), g);
  drawGameSessions(g);
}
/* Your screenshots of this game. */
export async function drawGameShots(g) {
  const r = await P.data.screenshots(g.appid).catch(() => null);
  const el = $("#shShotsP");
  if (!el || !r || !r.shots.length || P.route.name !== "game" || +P.route.arg !== g.appid) return;
  el.hidden = false;
  el.innerHTML = `<header><h3>Your screenshots</h3><span class="sh-count">(${r.shots.length})</span><button class="sh-link" id="shShotDir">Show folder</button></header>
    <div class="sh-shots">${r.shots.slice(0, 9).map((x, i) => `<button data-shot="${i}" title="${P.fmtDate(x.t)}"><img src="${shotUrl(g.appid, x, true)}" alt="" loading="lazy"></button>`).join("")}</div>
    ${r.shots.length > 9 ? `<button class="sh-link" data-shot="0">See all ${r.shots.length}</button>` : ""}`;
  $$("[data-shot]", el).forEach(b => b.onclick = () => openShots(g.appid, r.shots, +b.dataset.shot, g.name));
  $("#shShotDir", el).onclick = () => P.api.open_screenshot_folder(g.appid);
}
export const shotUrl = (appid, x, thumb) => `${P.artBase}/shot/${appid}/${encodeURIComponent(x.name)}${thumb && x.thumb ? "?thumb=1" : ""}`;
export function openShots(appid, shots, i, name) {
  const ov = P.overlay(`<div class="sh-lb"><button class="sh-ico sh-lb-x" title="Close (Esc)">${I.x}</button>
    <button class="sh-lb-nav prev" title="Previous (←)">${I.left}</button><figure><img alt=""><figcaption></figcaption></figure>
    <button class="sh-lb-nav next" title="Next (→)">${I.right}</button>
    <div class="sh-lb-strip">${shots.map((x, k) => `<button data-k="${k}"><img src="${shotUrl(appid, x, true)}" alt="" loading="lazy"></button>`).join("")}</div></div>`, "sh-lb-ov");
  const show = k => {
    i = (k + shots.length) % shots.length; const x = shots[i];
    $("figure img", ov).src = shotUrl(appid, x, false);
    $("figcaption", ov).textContent = `${name ? name + " · " : ""}${new Date(x.t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}${x.w ? ` · ${x.w}×${x.h}` : ""} · ${i + 1} of ${shots.length}`;
    $$("[data-k]", ov).forEach(b => b.classList.toggle("on", +b.dataset.k === i));
    $(`[data-k="${i}"]`, ov)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  $(".sh-lb-x", ov).onclick = () => P.closeOverlay();
  $(".prev", ov).onclick = () => show(i - 1); $(".next", ov).onclick = () => show(i + 1);
  $$("[data-k]", ov).forEach(b => b.onclick = () => show(+b.dataset.k));
  const key = e => { if (!ov.isConnected) return document.removeEventListener("keydown", key); if (e.key === "ArrowLeft") show(i - 1); if (e.key === "ArrowRight") show(i + 1); };
  document.addEventListener("keydown", key);
  show(i);
}
/* Play sessions for this game. */
export async function drawGameSessions(g) {
  const r = await P.data.sessions(g.appid).catch(() => null);
  const el = $("#shSessP");
  if (!el || !r || P.route.name !== "game" || +P.route.arg !== g.appid) return;
  el.hidden = false;
  drawLastSession(g, r.sessions?.[0]);
  el.innerHTML = `<header><h3>Play sessions</h3>${r.count ? `<span class="sh-count">(${r.count})</span><a class="sh-link" href="#/me/sessions">All sessions</a>` : ""}</header>
    ${r.count ? `<div class="sh-dim small">${P.mins(r.minutes)} logged by Popped${r.since ? ` since ${P.fmtDate(r.since)}` : ""}</div>
      <div class="sh-sess-list">${r.sessions.slice(0, 6).map(sessRow).join("")}</div>`
      : `<div class="sh-dim small">No play sessions for this game yet. Popped logs them while it's running.</div>`}`;
}
/* Your last session: how long, what you unlocked and how far it got you. */
function drawLastSession(g, x) {
  const el = $("#shLastS");
  if (!el || !x || !g.total_ach) { if (el) el.hidden = true; return; }
  const end = x.live ? Date.now() / 1000 : x.end;
  const got = g.achievements.filter(a => a.achieved && a.t >= x.start - 30 && a.t <= end + 120)
    .sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
  const before = g.achievements.filter(a => a.achieved && (!a.t || a.t < x.start - 30)).length;
  const after = before + got.length, pct = n => Math.floor(n / g.total_ach * 100);
  const day = new Date(x.start * 1000).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  el.hidden = false;
  el.innerHTML = `<header><h3>${x.live ? "This session" : "Your last session"}</h3><span class="sh-count">${esc(day)} · ${P.mins(x.minutes)}${x.live ? " so far" : ""}</span></header>
    <div class="sh-last-p"><div><b>${got.length ? P.plural(got.length, "unlock") : "No unlocks"}</b><span>${got.length ? `${pct(before)}% → ${pct(after)}%` : `Still at ${pct(after)}%`} · ${after === g.total_ach ? "everything unlocked!" : `${g.total_ach - after} left`}</span></div>
      <i class="sh-last-bar"><b style="width:${before / g.total_ach * 100}%"></b><em style="left:${before / g.total_ach * 100}%;width:${got.length / g.total_ach * 100}%"></em></i></div>
    ${got.length ? `<div class="sh-last-u">${got.slice(0, 12).map(a => `<button class="sh-last-a" data-ach="${esc(a.api)}" title="${esc(a.name)}${a.pct != null ? ` · ${a.pct}% of players` : ""}">
      <img src="${esc(P.cached(a.icon))}" alt=""><span><b>${esc(a.name)}</b><small>${a.pct != null ? `${a.pct}%` : ""}</small></span></button>`).join("")}
      ${got.length > 12 ? `<span class="sh-dim small">and ${got.length - 12} more</span>` : ""}</div>` : ""}`;
  $$("[data-ach]", el).forEach(b => b.onclick = () => openAch(g, b.dataset.ach));
}
export const sessRow = x => `<div class="sh-sess-r ${x.live ? "live" : ""}"><b>${new Date(x.start * 1000).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</b>
  <span>${new Date(x.start * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}–${x.live ? "now" : new Date(x.end * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span><em>${P.mins(x.minutes)}</em></div>`;

/* Play, Install, Update or Downloading button. */
export function playBtn(g) {
  const st = g.inst_state;
  if (g.installed === false && st !== "downloading" && st !== "paused")
    return `<button class="sh-play install" id="shPlay" data-act="install">${I.download}Install</button>`;
  if (st === "downloading" || st === "paused")
    return `<button class="sh-play busy" id="shPlay" data-act="downloads">${I.download}${st === "paused" ? "Paused" : "Downloading"}${g.dl_pct != null ? ` ${g.dl_pct}%` : ""}</button>`;
  return `<button class="sh-play" id="shPlay" data-act="play" ${playData(g)} ${st === "update" ? `title="Steam updates the game first"` : ""}>${I.play}${st === "update" ? "Update & play" : "Play"}</button>`;
}
export function wirePlay(g) {
  const b = $("#shPlay"); if (!b) return;
  P.paintPlay();
  b.onclick = () => b.dataset.act === "install" ? P.actions.install(g.appid, g.name)
    : b.dataset.act === "downloads" ? P.actions.openUrl("steam://open/downloads") : P.actions.play(g.appid, g.name);
}

/* Hunt plan: your own order. Auto order puts missables first and grind last. */
export function drawPlan(g) {
  const el = $("#shAchList");
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const order = P.planOrder(g), doneN = order.filter(a => by[a].achieved).length;
  const next = order.filter(a => !by[a].achieved);
  el.innerHTML = `<div class="sh-plan-h"><span><b>${doneN}</b> of ${order.length} done${g.est_left_h ? ` · ≈ ${P.hrs(g.est_left_h)} left` : ""}${(g.plan || []).length ? "" : " · auto order"}</span>
      <button class="sh-btn ghost small" id="shPlanAuto" title="Missables first, grind last, otherwise easiest first">Auto order</button>
      ${next.length ? `<button class="sh-btn small" id="shPlanGoal">${I.flag}Next 3 as session goal</button>` : ""}
      ${P.IS_WEB ? "" : `<button class="sh-btn ghost small" id="shPlanMore" title="Share or open a hunt plan">${I.more}</button>`}</div>
    <div id="shPlanUndo" hidden></div>
    <div class="sh-plan">${order.map((api, i) => { const a = by[api]; return `<div class="sh-plan-r ${a.achieved ? "done" : ""} ${spoiler(a) ? "spoiler" : ""}" draggable="true" tabindex="0" data-api="${esc(api)}">
      <i class="sh-plan-grip" title="Drag to reorder">${I.grip}</i><em class="sh-plan-n">${i + 1}</em>
      <span class="sh-plan-c">${a.achieved ? I.check : ""}</span>
      <div class="sh-ach-ico sm ${a.achieved ? "" : "gray"}" style="${a.icon ? `background-image:url('${esc(P.cached(a.achieved ? a.icon : a.icongray || a.icon))}')` : ""}"></div>
      <div class="sh-ach-t"><b>${esc(a.name)}</b><span>${esc(a.desc || "")}</span>${progBar(a, "sm")}</div>
      ${(a.flags || []).filter(f => f === "missable" || f === "grind").map(f => `<span class="sh-flag">${P.FLAGS[f]}</span>`).join("")}
      <b class="sh-plan-p">${a.pct == null ? "–" : a.pct + "%"}</b></div>`; }).join("")}</div>`;
  const save = () => { g.plan = $$(".sh-plan-r", el).map(r => r.dataset.api); P.actions.savePlan(g.appid, g.plan); drawPlan(g); };
  let drag = null;
  $$(".sh-plan-r", el).forEach(r => {
    r.ondragstart = e => { drag = r; r.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; };
    r.ondragend = () => { r.classList.remove("dragging"); drag = null; };
    r.ondragover = e => { e.preventDefault(); if (!drag || drag === r) return; const box = r.getBoundingClientRect(); r.parentNode.insertBefore(drag, e.clientY < box.top + box.height / 2 ? r : r.nextSibling); };
    r.ondrop = e => { e.preventDefault(); save(); };
    r.onclick = e => { if (!e.target.closest(".sh-plan-grip")) openAch(g, r.dataset.api); };
    r.onkeydown = e => {   // Arrow keys move it, Enter opens it.
      if (e.target !== r) return;
      if (e.key === "Enter") return r.click();
      const up = e.key === "ArrowUp", to = up ? r.previousElementSibling : e.key === "ArrowDown" && r.nextElementSibling;
      if (!to) return;
      e.preventDefault();
      up ? to.before(r) : to.after(r);
      save(); $(`.sh-plan-r[data-api="${CSS.escape(r.dataset.api)}"]`, el)?.focus();
    };
  });
  $("#shPlanAuto", el).onclick = () => { g.plan = []; P.actions.savePlan(g.appid, []); drawPlan(g); };
  const more = $("#shPlanMore", el);
  if (more) more.onclick = () => menu(more, [
    { label: "Share this plan…", on: () => sharePlan(g, order) },
    { label: "Open a hunt plan file…", on: () => pickPlanFile() },
  ]);
  if (!P.IS_WEB) drawPlanUndo(g);
  const pend = P.pendingPlan;
  if (pend?.plan.appid === g.appid) { P.pendingPlan = null; previewPlan(g, pend); }
  $("#shPlanGoal", el)?.addEventListener("click", async () => { g.session_goal = next.slice(0, 3); await P.actions.setGoal(g.appid, g.session_goal); drawGoalChip(g); });
}

/* Sharing hunt plans (.poppedplan). */
function sharePlan(g, order) {
  const notes = Object.keys(g.ach_notes || {}).length, goal = (g.session_goal || []).length;
  const ov = P.overlay(`<div class="pc-ask sh-planshare"><h3>Share this hunt plan</h3>
    <p class="pc-ask-dim">Popped saves it as a file in Downloads\\Popped. Send it to someone, they open it in Popped.</p>
    <label><input type="checkbox" checked disabled> Your order (${P.plural(order.length, "achievement")})</label>
    <label><input type="checkbox" value="notes" ${notes ? "checked" : "disabled"}> Your achievement notes${notes ? ` (${notes})` : " (none)"}</label>
    <label><input type="checkbox" value="moments" id="psMom"> Your video moments</label>
    <label><input type="checkbox" value="goal" ${goal ? "checked" : "disabled"}> Your session goal${goal ? ` (${P.plural(goal, "achievement")})` : " (none)"}</label>
    <div class="pc-ask-b"><button class="pc-ask-no">Cancel</button><button class="pc-ask-yes">Save the file</button></div></div>`);
  P.api.moments(g.appid).then(m => { const b = $("#psMom", ov); if (!b) return; b.checked = !!m.length; b.disabled = !m.length; b.parentNode.lastChild.textContent = ` Your video moments (${m.length || "none"})`; }).catch(() => {});
  $(".pc-ask-no", ov).onclick = () => P.closeOverlay();
  $(".pc-ask-yes", ov).onclick = async () => {
    const parts = $$("input[value]:checked", ov).map(b => b.value);
    P.closeOverlay();
    const r = await P.api.plan_share(g.appid, order, parts).catch(() => null);
    P.toast(r?.ok ? `Saved to ${r.path}` : r?.message || "Something went wrong when saving the plan.");
  };
}
function pickPlanFile() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".poppedplan";
  inp.onchange = async () => { const f = inp.files[0]; if (f) P.openPlanFile(await f.text(), f.size); };
  inp.click();
}
/* Someone's plan next to yours. Use it replaces your order; your old one can be put back. */
function previewPlan(g, { text, plan: p }) {
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const mine = P.planOrder(g);
  const col = (list, title) => `<div class="sh-pp-col"><h4>${title}</h4><ol>${list.map(a => by[a] ? `<li class="${by[a].achieved ? "done" : ""}">${esc(by[a].name)}</li>` : "").join("")}</ol></div>`;
  const extra = [p.new_notes && P.plural(p.new_notes, "note"), p.new_moments && P.plural(p.new_moments, "video moment"), p.goal.length && `a session goal of ${P.plural(p.goal.length, "achievement")}`].filter(Boolean);
  const ov = P.overlay(`<div class="pc-ask sh-pp"><h3>${p.by ? `${esc(p.by)}'s hunt plan` : "A hunt plan"} for ${esc(p.game)}</h3>
    <div class="sh-pp-cols">${col(p.order, "Theirs")}${col(mine, (g.plan || []).length ? "Yours" : "Yours (auto order)")}</div>
    <p class="pc-ask-dim">Use it and their order takes the place of yours.${extra.length ? ` It also brings ${extra.length > 1 ? `${extra.slice(0, -1).join(", ")} and ${extra.at(-1)}` : extra[0]}. Notes only go where you don't have one.` : ""} You can put your old plan back.</p>
    <div class="pc-ask-b"><button class="pc-ask-no">Cancel</button><button class="pc-ask-yes">Use it</button></div></div>`);
  $(".pc-ask-no", ov).onclick = () => P.closeOverlay();
  $(".pc-ask-yes", ov).onclick = async () => {
    const r = await P.api.plan_use(text, true).catch(() => null);
    P.closeOverlay();
    if (!r?.ok) return P.toast(r?.message || "Something went wrong when using the plan.");
    P.toast(`Using ${p.by ? `${p.by}'s` : "their"} plan`);
    P.invalidate(); P.rerender();
  };
}
async function drawPlanUndo(g) {
  const x = await P.api.plan_undo_info(g.appid).catch(() => null), el = $("#shPlanUndo");
  if (!el || !x) return;
  el.hidden = false; el.className = "sh-plan-undo";
  el.innerHTML = `<span>You're using ${x.from ? `${esc(x.from)}'s plan` : "a shared plan"}.</span><button class="sh-link">Put my old plan back</button>`;
  $("button", el).onclick = async () => { await P.api.plan_undo(g.appid); P.toast("Your old plan is back"); P.invalidate(); P.rerender(); };
}

/* Session goal: achievements to go for this session. */
export function drawGoalChip(g) {
  const el = $("#shGoalChip"); if (!el) return;
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const goal = (g.session_goal || []).filter(a => by[a]);
  el.innerHTML = goal.length ? `${I.flag}<span>Session goal: ${goal.map(a => `<b class="${by[a].achieved ? "done" : ""}">${esc(by[a].name)}</b>`).join(", ")}</span><button class="sh-link" id="shGoalEdit">Change</button>`
    : `<button class="sh-link" id="shGoalEdit">${I.flag}Set a session goal</button>`;
  $("#shGoalEdit", el).onclick = () => pickGoal(g);
}
function pickGoal(g) {
  const by = Object.fromEntries(g.achievements.map(a => [a.api, a]));
  const cand = P.planOrder(g).filter(a => !by[a].achieved);
  const sel = new Set(g.session_goal || []);
  const ov = P.overlay(`<div class="sh-goalpick"><h3>Session goal</h3><p class="sh-dim small">Pick up to 12 achievements you want to unlock this session.</p>
    <div class="sh-goal-list">${cand.map(a => `<label class="${spoiler(by[a]) ? "spoiler" : ""}"><input type="checkbox" value="${esc(a)}" ${sel.has(a) ? "checked" : ""}>
      <i class="sh-ficon" style="${by[a].icon ? `background-image:url('${esc(P.cached(by[a].icongray || by[a].icon))}')${P.greyIcon(by[a])}` : ""}"></i><div><b>${esc(by[a].name)}</b><span>${esc(by[a].desc || "")}</span></div><em>${by[a].pct ?? "–"}%</em></label>`).join("")
      || `<div class="sh-dim">Nothing left to unlock.</div>`}</div>
    <div class="sh-goal-acts"><button class="sh-btn ghost" id="gpClear">Clear goal</button><span class="sh-sp"></span><button class="sh-btn ghost" id="gpCancel">Cancel</button><button class="sh-btn primary" id="gpSave">Save goal</button></div></div>`, "sh-goal-ov");
  const boxes = $$("input[type=checkbox]", ov);
  boxes.forEach(b => b.onchange = () => { if (boxes.filter(x => x.checked).length > 12) b.checked = false; });
  $("#gpCancel", ov).onclick = () => P.closeOverlay();
  $("#gpClear", ov).onclick = async () => { g.session_goal = []; P.closeOverlay(); await P.actions.setGoal(g.appid, []); drawGoalChip(g); };
  $("#gpSave", ov).onclick = async () => { g.session_goal = boxes.filter(b => b.checked).map(b => b.value); P.closeOverlay(); await P.actions.setGoal(g.appid, g.session_goal); drawGoalChip(g); };
}

/* News and tips for one game. */
let gxTab = "news";
const inReader = url => P.readHref(url) || inSteam(url);   // Guides and threads open in the reader.
export async function drawGx(g, force, tab) {
  if (tab) gxTab = tab;
  const el = $("#shGx");
  $$("[data-gx]").forEach(b => { b.classList.toggle("on", b.dataset.gx === gxTab); b.onclick = () => { gxTab = b.dataset.gx; drawGx(g); }; });
  $("#shGxRef").onclick = () => { el.innerHTML = "Loading…"; drawGx(g, true); };
  if (P.IS_WEB) { el.className = ""; el.innerHTML = P.webNote({ news: "News for this game", tips: "Guides and tips", videos: "Video guides" }[gxTab]); $("#shGxRef").hidden = true; return; }
  if (gxTab === "videos") {
    const tab = gxTab;
    const r = await P.data.videos(g.appid, "").catch(() => ({ error: true }));
    if (P.route.name !== "game" || +P.route.arg !== g.appid || !$("#shGx") || gxTab !== tab) return;
    el.className = "";
    const items = r.items || [];
    el.innerHTML = items.length ? `<div class="sh-vgrid">${P.videoRows(items, "pc-vrow sh-vrow")}</div>
      <div class="sh-vfoot"><span class="sh-dim small">YouTube results for “${esc(r.query)}”, played in YouTube's own player.</span>
      <a class="sh-link" href="${esc(r.url || "")}">More on YouTube ${I.ext}</a></div>`
      : P.videoEmpty(r, "pc-vempty sh-dim small");
    P.wireVideoRows(el, items, { mark: { appid: g.appid, pick: () => pickAchievement(g, "Which achievement is this moment for?", "It shows in that achievement's panel under Your moments.") } });
    return;
  }
  const x = await P.data.gameExtras(g.appid, !!force);
  if (P.route.name !== "game" || +P.route.arg !== g.appid || !$("#shGx") || gxTab === "videos") return;
  el.className = "";
  if (gxTab === "news") {
    el.innerHTML = (x.news || []).map(n => `<a class="sh-gnews" href="${esc(n.url)}">
        <div class="sh-news-m">${esc(n.source)}${n.patch ? `<em class="sh-tag">Patch notes</em>` : ""}<span>${P.fmtDate(n.t)}</span></div>
        <b>${esc(n.title)}</b>${n.excerpt ? `<p>${esc(n.excerpt)}</p>` : ""}</a>`).join("")
      || `<div class="sh-dim small">${x.error ? esc(x.error) : "No news for this game."}</div>`;
    return;
  }
  const q = encodeURIComponent(P.realName(g));
  const stars = n => n == null ? "" : `<span class="sh-stars" title="${n} of 5 stars">${"★".repeat(n)}<s>${"★".repeat(5 - n)}</s></span>`;
  el.innerHTML = `<div class="sh-tips ${g.no_ach ? "one" : ""}">
    <div class="sh-tipcol"><h4>Steam guides</h4>${(x.guides || []).map(gd => `<a class="sh-tip" href="${esc(inReader(gd.url))}">
        <b>${esc(gd.title)}</b><span>${stars(gd.stars)}${gd.achievement && !g.no_ach ? `<em class="sh-tag">Achievements</em>` : ""}</span></a>`).join("")
      || `<div class="sh-dim small">No guides found.</div>`}
      <a class="sh-link" href="${esc(inSteam(`https://steamcommunity.com/app/${g.appid}/guides/`))}">All guides ${I.ext}</a></div>
    ${g.no_ach ? "" : `<div class="sh-tipcol"><h4>Achievement discussions</h4>${(x.threads || []).map(d => `<a class="sh-tip" href="${esc(inReader(d.url))}">
        <b>${esc(d.title)}</b><span>${P.plural(d.replies, "reply", "replies")}${d.t ? ` · ${P.ago(d.t)}` : ""}</span></a>`).join("")
      || `<div class="sh-dim small">No achievement threads found.</div>`}
      <h4 class="sh-tip-h2">Search elsewhere</h4>
      <div class="sh-tiplinks">
        <a href="https://truesteamachievements.com/searchresults.aspx?search=${q}">TrueSteamAchievements ${I.ext}</a>
        <a href="https://www.reddit.com/search/?q=${q}+achievements">Reddit ${I.ext}</a></div></div>`}</div>`;
}
/* Achievement progress from Steam's stats. */
export const progBar = (a, cls = "") => a.prog && !a.achieved ? `<div class="sh-ach-prog ${cls}" title="Progress Steam has recorded"><i><b style="width:${P.progPct(a.prog).toFixed(1)}%"></b></i><span>${P.progText(a.prog)}</span></div>` : "";
const ACH_KEY = "shelf.ach";
/* What a row shows is done with classes on the list (look.css). */
const achCls = L => ["desc", "flags", "pct", "when", "star"].filter(k => L[k] === false).map(k => "no-" + k).concat("ico-" + (["s", "m"].includes(L.icon) ? L.icon : "l")).join(" ");
function achRow(a, working, g) {
  const ico = a.achieved ? a.icon : (a.icongray || a.icon);
  const pinned = g?.pins?.includes(a.api), noted = !!g?.ach_notes?.[a.api];
  return `<div class="sh-ach ${a.achieved ? "got" : ""} ${spoiler(a) ? "spoiler" : ""}" data-ach="${esc(a.api)}" title="Details">
    ${pinned || noted ? `<div class="sh-ach-marks">${pinned ? `<i title="Pinned to Home">${I.pin}</i>` : ""}${noted ? `<i title="Has a note">${I.note}</i>` : ""}</div>` : ""}
    <div class="sh-ach-ico ${a.achieved ? "" : "gray"}" ${ico ? `style="background-image:url('${esc(P.cached(ico))}')"` : ""}>${ico ? "" : a.achieved ? I.trophy : I.lock}</div>
    <div class="sh-ach-t">${spoiler(a) ? `<em class="sh-spoil-l">Hidden achievement · hover to reveal</em>` : ""}<b>${esc(a.name)}</b><span>${esc(a.desc || (a.hidden ? "Hidden achievement" : ""))}</span>${progBar(a)}
      ${(a.flags || []).length || setOf(a, g) || (a.skip && a.skip !== "online") ? `<div class="sh-ach-f">${setOf(a, g) ? `<span class="sh-flag set" title="Achievement set">${I.stack}${esc(P.setName(setOf(a, g).name, P.realName(g)))}</span>` : ""}${a.skip && a.skip !== "online" && !a.achieved ? `<span class="sh-flag warn">${a.skip === "unobtainable" ? I.danger : ""}${P.SKIP_WHY[a.skip]}</span>` : ""}${(a.flags || []).map(f => `<span class="sh-flag" title="${esc(P.FLAG_HINT[f] || "")}">${I[f] || ""}${P.FLAGS[f] || f}</span>`).join("")}</div>` : ""}</div>
    ${a.achieved && a.t ? `<div class="sh-ach-when">Unlocked ${P.fmtDate(a.t)}</div>` : ""}
    <div class="sh-ach-p"><b>${a.pct == null ? "–" : a.pct + "%"}</b><span>${a.pct != null && (readLayout(ACH_KEY).rar ?? P.ownRarity()) ? esc(P.rarity(a.pct)) : "of players"}</span>${rarBar(a.pct)}</div>
    ${a.achieved ? "" : `<button class="sh-wk ${working.has(a.api) ? "on" : ""}" data-api="${esc(a.api)}" title="${working.has(a.api) ? "Working on it" : "Mark as working on it"}">${working.has(a.api) ? I.star : I.starO}</button>`}</div>`;
}
let achView = P.kept("shelf.achView", "list");
export const setOf = (a, g) => a.set != null && (g?.set_list || []).length ? g.set_list.find(x => x.id === a.set) : null;
/* Achievement sets. */
function drawSets(g) {
  const el = $("#shSets");
  if (!el) return;
  const sets = g.set_list, done = sets.filter(x => x.done).length, many = sets.length > 6;
  const shown = many && !el.dataset.all ? sets.slice(0, 5) : sets;
  el.innerHTML = `<div class="sh-sets-h"><b>Achievement sets</b><span>${done} of ${sets.length} complete</span>
      ${achSet.id != null ? `<button class="sh-link small" data-setf="">Show all sets</button>` : ""}</div>
    ${shown.map(x => `<div class="sh-aset ${x.done ? "done" : ""} ${x.skip ? "skip" : ""} ${achSet.id === x.id ? "on" : ""}">
      <button class="sh-aset-n" data-setf="${x.id}" title="Show only this set">${x.done ? I.trophy : ""}<span>${esc(P.setName(x.name, P.realName(g)))}</span>${x.dlc ? `<em>DLC</em>` : ""}</button>
      <div class="sh-aset-p">${pctBar(x.total ? 100 * x.unlocked / x.total : 0, x.done ? "gold" : "")}<span>${x.unlocked}/${x.total}${x.done ? " · Set complete" : ""}</span></div>
      <button class="sh-aset-t" data-sett="${x.id}" title="${x.skip ? "This set is skipped. Click to count it" : "Click to skip this set"}">${x.skip ? `Skipped${x.why === "not_owned" ? " · not owned" : x.why === "not_started" ? " · not started" : ""}` : "Counted"}</button></div>`).join("")}
    ${many ? `<button class="sh-link small" id="shSetsAll">${el.dataset.all ? "Show fewer" : `Show all ${sets.length} sets`}</button>` : ""}`;
  $$("[data-setf]", el).forEach(b => b.onclick = () => { const v = b.dataset.setf; achSet.id = v === "" || achSet.id === +v ? null : +v; drawAchs(g); });
  $$("[data-sett]", el).forEach(b => b.onclick = async () => {
    const x = sets.find(s => s.id === +b.dataset.sett); b.disabled = true;
    const defSkip = !!x.def;   // The default.
    const want = x.skip ? "count" : "skip";
    await P.actions.setSet(g.appid, x.id, (want === "skip") === defSkip ? null : want);
    P.toast(want === "skip" ? `Skipping ${P.setName(x.name, P.realName(g))}` : `Counting ${P.setName(x.name, P.realName(g))}`);
  });
  const all = $("#shSetsAll", el); if (all) all.onclick = () => { el.dataset.all = el.dataset.all ? "" : "1"; drawSets(g); };
}
export function drawAchs(g) {
  if (P.pendingPlan?.plan.appid === g.appid) achView = "plan";
  $$("[data-av]").forEach(b => { b.classList.toggle("on", b.dataset.av === achView); b.onclick = () => { achView = b.dataset.av; P.keep("shelf.achView", achView); drawAchs(g); }; });
  const sortSel = $("#shAchSort"); if (sortSel) sortSel.hidden = achView !== "list";
  $("#shAchEd").hidden = achView !== "list";
  $("#shAchList").className = "";
  if (achView === "plan") return drawPlan(g);
  if (achView === "guide") {
    const sets = $("#shSets"); if (sets) sets.innerHTML = "";
    if (+P.kept("shelf.guideEdit", 0) === g.appid) { P.keep("shelf.guideEdit", 0); return editGuide($("#shAchList"), g, { onAch: api => openAch(g, api) }); }
    return drawGuide($("#shAchList"), g, { onAch: api => openAch(g, api) });
  }
  const lay = readLayout(ACH_KEY);
  $("#shAchList").className = achCls(lay);
  const working = new Set(g.note.working || []);
  const cmp = { easy: (a, b) => (b.pct ?? -1) - (a.pct ?? -1), rare: (a, b) => (a.pct ?? 101) - (b.pct ?? 101), name: (a, b) => a.name.localeCompare(b.name),
    recent: (a, b) => (b.t || 0) - (a.t || 0), steam: () => 0 }[achSort];
  if (achSet.appid !== g.appid) achSet = { appid: g.appid, id: null };
  drawSets(g);
  const pool = achSet.id == null ? g.achievements : g.achievements.filter(a => a.set === achSet.id);
  const locked = pool.filter(a => !a.achieved && !a.skip).sort(cmp), got = pool.filter(a => a.achieved).sort(cmp);
  const skipped = pool.filter(a => !a.achieved && a.skip).sort(cmp);
  const el = $("#shAchList");
  const open = el.querySelector("details.got")?.open, openSk = el.querySelector("details.skip")?.open;
  // Other groups: locked ones first in each.
  const mixed = [...locked, ...got], rar = [...P.rarityTiers(), null];
  const secs = lay.group === "none" ? [["All achievements", achSort === "recent" ? mixed.sort(cmp) : mixed]]
    : lay.group === "rarity" ? rar.map(r => [r?.name || "Unknown rarity", mixed.filter(a => (P.rarityTier(a.pct)?.name || null) === (r?.name || null))])
    : lay.group === "set" && (g.set_list || []).length ? [...g.set_list.map(s => [P.setName(s.name, P.realName(g)), mixed.filter(a => a.set === s.id)]), ["Other", mixed.filter(a => !setOf(a, g))]] : null;
  const shut = new Set($$("details[data-sec]:not([open])", el).map(d => d.dataset.sec));
  if (secs) el.innerHTML = secs.filter(x => x[1].length).map(([t, list]) => `<details data-sec="${esc(t)}" ${shut.has(t) ? "" : "open"}><summary class="sh-ach-h">${I.down}${esc(t)} <em>(${list.filter(a => a.achieved).length}/${list.length})</em></summary>${list.map(a => achRow(a, working, g)).join("")}</details>`).join("")
    + (skipped.length ? `<details class="skip" ${openSk ? "open" : ""}><summary class="sh-ach-h">${I.down}Not hunting <em>(${skipped.length})</em></summary>${skipped.map(a => achRow(a, working, g)).join("")}</details>` : "");
  else el.innerHTML = `${locked.length ? `<div class="sh-ach-h">Locked <em>(${locked.length})</em></div>${locked.map(a => achRow(a, working, g)).join("")}`
      : `<div class="sh-ach-h done">${I.trophy}${skipped.length ? "Everything you're hunting is unlocked" : "Every achievement unlocked"}</div>`}
    ${skipped.length ? `<details class="skip" ${openSk ? "open" : ""}><summary class="sh-ach-h">${I.down}${skipped.every(a => a.skip === "online") ? "Skipped online" : skipped.every(a => a.skip === "archived") ? "Archived by the developer" : skipped.every(a => a.skip === "unobtainable") ? "Can't be unlocked any more" : "Not hunting"} <em>(${skipped.length})</em></summary>${skipped.map(a => achRow(a, working, g)).join("")}</details>` : ""}
    ${got.length ? `<details class="got" ${open ?? lay.open ? "open" : ""}><summary class="sh-ach-h">${I.down}Unlocked <em>(${got.length})</em></summary>${got.map(a => achRow(a, working, g)).join("")}</details>` : ""}`;
  const onl = $("#shOnline");
  if (onl) onl.onclick = async () => {
    const want = g.online.skip ? "count" : "skip";
    onl.disabled = true;
    await P.actions.setOnline(g.appid, (want === "skip") === !!S.settings.skip_online ? null : want);   // Same as the default.
    P.toast(want === "skip" ? "Online achievements skipped in this game" : "Online achievements counted again");
  };
  $$(".sh-ach[data-ach]", el).forEach(r => r.onclick = e => { if (!e.target.closest(".sh-wk")) openAch(g, r.dataset.ach); });
  $$(".sh-wk", el).forEach(b => b.onclick = () => {
    const w = new Set(g.note.working || []); w.has(b.dataset.api) ? w.delete(b.dataset.api) : w.add(b.dataset.api);
    g.note.working = [...w]; P.actions.saveNote(g.appid, g.note.text, g.note.working); drawAchs(g);
  });
  const wk = g.achievements.filter(a => working.has(a.api) && !a.achieved);
  $("#shWorking").innerHTML = wk.length ? `<div class="sh-menu-h">Working on</div>${wk.map(a => `<div class="sh-wk-row"><i style="${a.icon ? `background-image:url('${esc(P.cached(a.icongray || a.icon))}')${P.greyIcon(a)}` : ""}"></i><span>${esc(a.name)}</span><em>${a.pct ?? "–"}%</em></div>`).join("")}`
    : `<div class="sh-dim small">Star an achievement to keep it listed here.</div>`;
}
export async function drawFriends(g) {
  drawCoopPanel(g);
  const fr = await P.data.friendsFor(g.appid);
  if (P.route.name !== "game" || +P.route.arg !== g.appid) return;
  $("#shFrMini").innerHTML = fr.length ? `<span class="sh-dim">${P.plural(fr.length, "friend")} own this</span>${fr.slice(0, 8).map(f => `<a class="sh-av sm" href="#/friend/${f.steamid}" title="${esc(f.name)}: ${f.pct}%" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc(f.name[0])}</a>`).join("")}` : "";
  $("#shFrList").innerHTML = fr.length ? fr.map(f => `<div class="sh-fr">
      <a class="sh-av" href="#/friend/${f.steamid}" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc(f.name[0])}</a>
      <div class="sh-fr-t"><div><a href="#/friend/${f.steamid}"><b>${esc(f.name)}</b></a><span>${f.unlocked}/${f.total}</span></div>${pctBar(f.pct, f.pct >= 100 ? "gold" : "")}
        <em>${f.pct > g.pct ? `Ahead of you by ${Math.round(f.pct - g.pct)}%` : f.pct < g.pct ? `You're ahead by ${Math.round(g.pct - f.pct)}%` : "Tied"}</em>
        ${f.they_have.length ? `<details><summary>${P.plural(f.they_have.length, "achievement")} they have that you don't</summary>${f.they_have.map(a => `<div class="sh-wk-row"><i style="${a.icon ? `background-image:url('${esc(P.cached(a.icon))}')` : ""}"></i><span>${esc(a.name)}</span><em>${a.pct ?? "–"}%</em></div>`).join("")}</details>` : ""}</div></div>`).join("")
    : `<div class="sh-dim small">None of your friends own this game.</div>`;
}

/* Game page: your time to 100%. */
export function drawGameTime(g) {
  const el = $("#shTimeP"); if (!el) return;
  const pace = S.pace && S.pace.factor !== 1 && g.time_src === "sh" ? ` (×${S.pace.factor} for your pace)` : "";
  const src = g.time_src === "own" ? "Your own time."
    : g.time_src === "sh" ? `Median of the players who perfected it on <a class="sh-link" href="https://steamhunters.com/apps/${g.appid}">Steam Hunters</a>.`
    : S.settings.steamhunters !== false ? "Steam Hunters has no median for this game yet. Set your own time below." : "No time yet. Set your own below.";
  el.innerHTML = `<header><h3>Time to 100%</h3><a class="sh-link" href="${esc(P.hltbUrl(P.realName(g)))}" title="Look it up on HowLongToBeat">HowLongToBeat ${I.ext}</a></header>
    <div class="sh-time-big">${g.c100_h != null ? P.fmtH(g.c100_h) : "–"}</div>
    <div class="sh-dim small">${src}${!g.done && g.est_left_h != null ? ` About ${P.fmtH(g.est_left_h)} left${pace}.` : ""}</div>
    <div class="sh-time-own"><input class="sh-input small" id="shTimeIn" type="number" min="0.5" max="10000" step="0.5" placeholder="Hours" value="${g.time_src === "own" ? g.c100_h : ""}">
      <button class="sh-btn small" id="shTimeSave">${g.time_src === "own" ? "Change" : "Use my time"}</button>
      ${g.time_src === "own" ? `<button class="sh-link" id="shTimeClr">${g.sh_median_h != null ? "Use Steam Hunters' time" : "Clear my time"}</button>` : ""}</div>`;
  const save = v => P.actions.setTime(g.appid, v);   // Redraws the page.
  $("#shTimeSave", el).onclick = () => { const v = parseFloat($("#shTimeIn", el).value); if (v > 0 && v <= 10000) save(v); else P.toast("Enter a number up to 10,000"); };
  $("#shTimeIn", el).onkeydown = e => { if (e.key === "Enter") $("#shTimeSave", el).click(); };
  const clr = $("#shTimeClr", el); if (clr) clr.onclick = () => save(null);
}

/* Game page: forecast and deadlines. */
export function drawGameForecast(g) {
  const el = $("#shFcP"); if (!el) return;
  const f = g.forecast, dls = (g.deadlines || []).filter(d => !d.done);
  el.innerHTML = `<header><h3>100% forecast</h3><button class="sh-link" id="shFcAdd">${I.cal}Set a deadline</button></header>
    ${g.done ? `<div class="sh-fc-big">Done${g.completed_at ? ` on ${P.fmtDate(g.completed_at)}` : ""}</div>`
      : f?.date ? `<div class="sh-fc-big">${esc(P.fcWhen(f.date))}</div><div class="sh-dim small">At ${esc(P.fcRate(f))}, from ${f.how === "unlocks" ? "your unlocks in the last 4 weeks" : esc(f.basis)}.${f.est_left_h != null ? ` ${P.fmtH(f.est_left_h)} left.` : ""}</div>`
      : `<div class="sh-dim small">${esc(P.fcText(f) || "No forecast").replace(/^./, c => c.toUpperCase())}.</div>`}
    ${dls.map(d => { const n = P.daysUntil(d.date), need = !d.api && g.est_left_h != null && n > 0 ? P.needPerWeek(g.est_left_h, d.date) : null;
      return `<button class="sh-dlrow ${d.met ? "met" : n < 0 ? "late" : ""}" data-dl="${esc(d.id)}">${I.flag}<div><b>${esc(d.ach || d.title || "100%")}</b>
        <span>${d.met ? "Made it" : esc(dlWhen(d.date))}${need != null && !d.met ? ` · needs ${need < 1 ? Math.round(need * 60) + " min" : need.toFixed(1) + " h"} a week` : ""}</span></div></button>`; }).join("")}`;
  $("#shFcAdd", el).onclick = () => editDeadline({ appid: g.appid }, g);
  $$("[data-dl]", el).forEach(b => b.onclick = () => editDeadline(dls.find(d => d.id === b.dataset.dl), g));
}
