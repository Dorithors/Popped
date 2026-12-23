/* Shelf: your profile. */
import { pConnect } from "./connect.js";
import { openShots, sessRow, shotUrl } from "./game.js";
import { drawShUser, spFill, spRecent, spShell } from "./profile.js";
import { I, ME_TABS, pctBar } from "../shared.js";
import { drawBadgeExtras } from "../cards.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

export async function pMe(main, arg) {
  if (!S.has_data) return pConnect(main);
  const [tab, ...rest] = (arg || "").split("/");
  main.innerHTML = `<div class="sh-mepage"><div class="sh-page sh-dim">Loading your profile…</div></div>`;
  const o = await P.data.meOverview();
  if (P.route.name !== "me") return;
  const el = $(".sh-mepage", main);
  const lvlPct = o.xp != null && o.xp_to_next != null ? Math.round(100 * (o.xp - o.xp_level_start) / Math.max(1, o.xp - o.xp_level_start + o.xp_to_next)) : null;
  el.innerHTML = spShell({
    name: o.name || "You", avatar: o.avatar, level: o.level, full: !!tab, switch: "steam",
    xpBar: lvlPct != null ? `<div class="sp-xp" title="${P.nf.format(o.xp)} XP · ${P.nf.format(o.xp_to_next)} to level ${o.level + 1}">${pctBar(lvlPct)}<span>${P.nf.format(o.xp_to_next)} XP to level ${o.level + 1}</span></div>` : "",
    actions: `${o.url ? `<a class="sh-btn ghost small" href="steam://openurl/${esc(o.url)}edit/info">${I.ext}Edit profile in Steam</a>` : ""}${tab ? "" : `<button class="sh-btn ghost small" id="spCustom">Customize</button><button class="sh-btn ghost small" id="spShare">Share card</button>`}`,
    tabs: `<nav class="sh-tabs2 sh-me-tabs sp-tabs">${ME_TABS.map(([k, l]) => `<a href="#/me${k ? "/" + k : ""}" class="${(tab || "") === k ? "on" : ""}">${l}</a>`).join("")}</nav>`,
    main: tab ? `<div id="shMeBody"></div>` : `<div id="spShow"></div><section class="sp-sec" id="spRecent"><h3>Recent activity</h3><div class="sh-dim small">Loading…</div></section><section class="sp-sec" id="spComments"></section>`,
    side: `<div class="sp-box sp-status"><span><b>${o.unlocked ? P.nf.format(o.unlocked) : 0}</b> achievements · <b>${o.perfect}</b> perfect · <b>${o.avg}%</b> average</span></div>
      <div class="sp-box"><div class="sp-count"><span>Member for</span><b>${o.years != null ? P.plural(o.years, "year") : "–"}</b></div><div class="sp-count"><span>Hours played</span><b>${P.nf.format(o.hours)}</b></div>
        <div class="sp-count"><span>Games played</span><b>${P.nf.format(o.games_played)}</b></div></div>
      <div class="sp-box sp-shu" id="spShu" hidden></div>`,
  });
  spFill(el, o.steamid, { comments: !tab, side: !tab });
  drawShUser($("#spShu", el), null, "Your profile");
  $("#spShare", el)?.addEventListener("click", () => P.shareCard("profile", o, `${o.name || "My"} profile`));
  if (!tab) {
    drawShowcases($("#spShow", el), o);
    spRecent($("#spRecent", el), null);
    $("#spCustom", el).onclick = () => customizeShowcases(o);
    return;
  }
  const body = $("#shMeBody");
  if (tab === "badges") return meBadges(body);
  if (tab === "history") return meHistory(body);
  if (tab === "year") return meYear(body, rest[0]);
  if (tab === "sessions") return meSessions(body);
  if (tab === "screenshots") return meShots(body);
}
/* Your showcases. */
async function drawShowcases(el, o) {
  const L = await P.data.lib();
  if (!el.isConnected) return;
  const games = L.games;
  const fav = games.find(g => g.appid === o.favorite_game) || [...games].sort((a, b) => b.playtime_h - a.playtime_h)[0];
  const cover = g => `<a href="#/game/${g.appid}" title="${esc(g.name)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`;
  const make = {
    achievements: () => `<section class="sp-sec sp-show"><h3>Achievement showcase</h3><div class="sp-show-nums"><div><b>${P.nf.format(o.unlocked)}</b><span>achievements</span></div><div><b>${o.perfect}</b><span>perfect games</span></div><div><b>${o.avg}%</b><span>average completion</span></div></div>
      <div class="sh-fp-rare">${o.rarest.slice(0, 10).map(r => `<a href="#/game/${r.appid}" title="${esc(r.name)} · ${esc(r.game)} · ${r.pct}%"><i class="sh-ficon lg" style="${r.icon ? `background-image:url('${esc(P.cached(r.icon))}')` : ""}"></i><em>${r.pct}%</em></a>`).join("")}</div></section>`,
    favorite: () => fav ? `<section class="sp-sec sp-show"><h3>Favourite game</h3><a class="sp-fav" href="#/game/${fav.appid}">${P.img(fav, "header", { alt: fav.name, fallback: "built" })}
      <div><b>${esc(fav.name)}</b><span>${P.hrs(fav.playtime_h)} on record</span>${fav.total_ach ? `<span>${fav.unlocked} of ${fav.total_ach} achievements</span>${pctBar(fav.pct, fav.done ? "gold" : "")}` : ""}</div></a></section>` : "",
    collector: () => `<section class="sp-sec sp-show"><h3>Game collector</h3><div class="sp-show-nums"><div><b>${P.nf.format(o.games_owned)}</b><span>games owned</span></div><div><b>${P.nf.format(o.games_played)}</b><span>played</span></div><div><b>${P.nf.format(o.games_ach)}</b><span>with achievements</span></div></div>
      <div class="sh-fp-perf">${[...games].sort((a, b) => b.playtime_h - a.playtime_h).slice(0, 6).map(cover).join("")}</div></section>`,
    perfect: () => o.perfect_recent.length ? `<section class="sp-sec sp-show"><h3>Perfect games <span class="sh-count">(${o.perfect})</span></h3><div class="sh-fp-perf">${o.perfect_recent.slice(0, 12).map(cover).join("")}</div></section>` : "",
    completionist: () => `<section class="sp-sec sp-show"><h3>Completionist</h3><div class="sp-show-nums"><div><b>${o.perfect}</b><span>perfect games</span></div><div><b>${o.started}</b><span>games started</span></div><div><b>${P.nf.format(o.unlocked)}</b><span>of ${P.nf.format(o.total)} achievements</span></div></div>${pctBar(100 * o.unlocked / Math.max(1, o.total))}</section>`,
  };
  el.innerHTML = (o.showcases || []).map(k => make[k]?.() || "").join("");
}
function customizeShowcases(o) {
  const names = o.showcase_names || {};
  let order = [...(o.showcases || [])], fav = o.favorite_game;
  const ov = P.overlay(`<div class="sh-goalpick sp-cust"><h3>Customize your profile</h3><p class="sh-dim small">Pick the showcases to show and their order.</p><div id="spcList"></div>
    <label class="sp-cust-fav">Favourite game <select class="sh-select" id="spcFav"></select></label>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="spcCancel">Cancel</button><button class="sh-btn primary" id="spcSave">Save</button></div></div>`, "sh-goal-ov");
  const draw = () => {
    const all = [...order, ...Object.keys(names).filter(k => !order.includes(k))];
    $("#spcList", ov).innerHTML = all.map(k => `<div class="sp-cust-r"><label><input type="checkbox" data-k="${k}" ${order.includes(k) ? "checked" : ""}><span>${esc(names[k] || k)}</span></label>
      <button class="sh-ico" data-up="${k}" title="Move up" ${order.indexOf(k) <= 0 ? "disabled" : ""}>${I.left}</button></div>`).join("");
    $$("[data-k]", ov).forEach(b => b.onchange = () => { order = b.checked ? [...order, b.dataset.k] : order.filter(x => x !== b.dataset.k); draw(); });
    $$("[data-up]", ov).forEach(b => b.onclick = () => { const i = order.indexOf(b.dataset.up); if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); } });
  };
  P.data.lib().then(L => {
    const sel = $("#spcFav", ov); if (!sel) return;
    sel.innerHTML = `<option value="">Most played</option>` + [...L.games].sort((a, b) => a.name.localeCompare(b.name)).map(g => `<option value="${g.appid}" ${g.appid === fav ? "selected" : ""}>${esc(g.name)}</option>`).join("");
    sel.onchange = () => { fav = sel.value ? +sel.value : null; };
  });
  $("#spcCancel", ov).onclick = () => P.closeOverlay();
  $("#spcSave", ov).onclick = async () => { await P.settingsApi.saveShowcases(order, fav ?? ""); P.closeOverlay(); P.invalidate(); P.rerender(); };
  draw();
}
const achLine = u => `<a class="sh-fp-un" href="#/game/${u.appid}" title="${esc(u.desc || "")}"><i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i>
  <div><b>${esc(u.name)}</b><span>${esc(u.game)}${u.pct != null ? ` · ${u.pct}% · ${esc(P.rarity(u.pct))}` : ""}</span></div><em>${P.ago(u.t)}</em></a>`;
function meOverview(body, o) {
  const max = Math.max(1, ...o.by_year.map(([, n]) => n));
  body.innerHTML = `<div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Latest unlocks <a class="sh-link" href="#/me/history">Full history</a></h3><div class="sh-fp-feed">${o.latest.map(achLine).join("") || `<div class="sh-dim small">No unlocks yet.</div>`}</div></section>
      <section class="sh-fp-sec"><h3>Achievements per year <a class="sh-link" href="#/me/year">Year in review</a></h3>
        <div class="sh-bars sh-me-years">${o.by_year.map(([y, n]) => `<a class="sh-bc" href="#/me/year/${y}" title="${y}: ${n}"><em>${n}</em><i style="height:${n / max * 100}%"></i><span>${y}</span></a>`).join("")}</div></section>
    </div><div>
      ${o.rarest.length ? `<section class="sh-fp-sec"><h3>Rarest achievements</h3><div class="sh-fp-rare">${o.rarest.map(r => `<a href="#/game/${r.appid}" title="${esc(r.name)} · ${esc(r.game)} · ${r.pct}%"><i class="sh-ficon lg" style="${r.icon ? `background-image:url('${esc(P.cached(r.icon))}')` : ""}"></i><em>${r.pct}%</em></a>`).join("")}</div></section>` : ""}
      ${o.perfect_recent.length ? `<section class="sh-fp-sec"><h3>Perfect games <span class="sh-count">(${o.perfect})</span></h3><div class="sh-fp-perf">${o.perfect_recent.map(g => `<a href="#/game/${g.appid}" title="${esc(g.name)} · ${P.fmtDate(g.t)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`).join("")}</div></section>` : ""}
      <section class="sh-fp-sec"><h3>Most played</h3>${o.most_played.map(g => `<a class="sh-me-mp" href="#/game/${g.appid}">${P.img(g, "icon", { cls: "sh-row-ico", fallback: "letter" })}<b>${esc(g.name)}</b><span>${P.hrs(g.hours)}</span></a>`).join("")}</section>
      ${o.first_unlock ? `<section class="sh-fp-sec"><h3>Your first achievement</h3>${achLine(o.first_unlock)}<div class="sh-dim small">${P.fmtDate(o.first_unlock.t)}</div></section>` : ""}
    </div></div>`;
}
let meBadgeKind = "all", meBadgeSort = P.kept("shelf.badgeSort", "date");
async function meBadges(body) {
  body.innerHTML = `<div class="sh-dim">Loading badges…</div>`;
  const r = await P.data.meBadges();
  if (P.route.name !== "me") return;
  let extras = null;   // Drawn once, kept when the list is redrawn.
  const draw = () => {
    let list = r.badges.filter(x => meBadgeKind === "all" || (meBadgeKind === "game" ? x.appid : !x.appid));
    list = [...list].sort({ date: (a, b) => (b.t || 0) - (a.t || 0), xp: (a, b) => (b.xp || 0) - (a.xp || 0), rare: (a, b) => (a.scarcity ?? 1e12) - (b.scarcity ?? 1e12) }[meBadgeSort]);
    body.innerHTML = `<div class="sh-me-bh"><div class="sh-tabs2">${[["all", "All"], ["game", "Game badges"], ["steam", "Steam badges"]].map(([k, l]) => `<button data-bk="${k}" class="${meBadgeKind === k ? "on" : ""}">${l}</button>`).join("")}</div>
        <label class="sh-sortby">Sort by <select class="sh-select" id="shBdSort">${[["date", "Newest"], ["xp", "Most XP"], ["rare", "Rarest"]].map(([k, l]) => `<option value="${k}" ${meBadgeSort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <a class="sh-link" href="steam://openurl/${esc((S.player || {}).url || "https://steamcommunity.com/my/")}badges/">Craft and manage in Steam ${I.ext}</a></div>
      <div class="sh-bx" id="shBx"></div>
      ${r.private ? `<div class="sh-empty">Your badges page is private, so only numbers are shown.</div>` : ""}
      <div class="sh-badges">${list.map(x => `<a class="sh-badge" ${x.appid ? `href="#/app/${x.appid}"` : ""} title="${esc(x.name)}">
          <div class="sh-badge-img">${x.image ? `<img src="${esc(P.cached(x.image))}" alt="" loading="lazy">` : I.trophy}</div>
          <div><b>${esc(x.name)}</b>${x.game && !x.name.includes(x.game) ? `<span>${esc(x.game)}${x.foil ? " · Foil" : ""}</span>` : x.foil ? `<span>Foil</span>` : ""}
            <span>${x.level != null && x.appid ? `Level ${x.level} · ` : ""}${x.xp != null ? `${P.nf.format(x.xp)} XP` : ""}</span>
            <em>${x.t ? `Unlocked ${P.fmtDate(x.t)}` : esc(x.unlocked)}${x.scarcity ? ` · ${P.nf.format(x.scarcity)} people have it` : ""}</em></div></a>`).join("") || `<div class="sh-dim small">No badges here.</div>`}</div>`;
    const bx = $("#shBx", body);
    if (meBadgeKind === "steam") bx.hidden = true;
    else if (extras) bx.replaceWith(extras);
    else { extras = bx; drawBadgeExtras(extras, r); }
    $$("[data-bk]", body).forEach(b => b.onclick = () => { meBadgeKind = b.dataset.bk; draw(); });
    $("#shBdSort", body).onchange = e => { meBadgeSort = e.target.value; P.keep("shelf.badgeSort", meBadgeSort); draw(); };
  };
  draw();
}
const meH = { q: "", appid: "", month: "" };
async function meHistory(body) {
  body.innerHTML = `<div class="sh-me-hh"><label class="sh-fsearch">${I.search}<input id="shHQ" placeholder="Search achievements or games" value="${esc(meH.q)}"></label>
      <select class="sh-select" id="shHGame"><option value="">All games</option></select><select class="sh-select" id="shHMonth"><option value="">All months</option></select>
      <span class="sh-dim small" id="shHCnt"></span><button class="sh-ico" id="shHExp" title="Export these achievements">${I.download}</button></div><div id="shHList" class="sh-dim">Loading…</div>`;
  let offset = 0, facets = false, total = 0;
  const load = async (append = false) => {
    const r = await P.data.meHistory(meH.q, meH.appid, meH.month, append ? offset : 0);
    if (P.route.name !== "me") return;
    if (!facets) {
      facets = true;
      $("#shHGame").innerHTML += r.games.map(g => `<option value="${g.appid}" ${String(g.appid) === meH.appid ? "selected" : ""}>${esc(g.name)} (${g.n})</option>`).join("");
      $("#shHMonth").innerHTML += r.months.map(([m, n]) => `<option value="${m}" ${m === meH.month ? "selected" : ""}>${new Date(m + "-01T00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })} (${n})</option>`).join("");
    }
    total = r.total;
    offset = (append ? offset : 0) + r.items.length;
    $("#shHCnt").textContent = r.total === r.all ? `${P.nf.format(r.all)} achievements` : `${P.nf.format(r.total)} of ${P.nf.format(r.all)}`;
    const list = $("#shHList"); list.className = "";
    let lastDay = append ? list.dataset.lastDay : "";
    const html = r.items.map(u => {
      const day = new Date(u.t * 1000).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const h = day !== lastDay ? `<div class="sh-me-day">${day}</div>` : "";
      lastDay = day;
      return h + `<a class="sh-me-hrow" href="#/game/${u.appid}"><i class="sh-ficon" style="${u.icon ? `background-image:url('${esc(P.cached(u.icon))}')` : ""}"></i>
        <div><b>${esc(u.name)}</b><span>${esc(u.desc || "")}</span></div><div class="sh-me-hg"><b>${esc(u.game)}</b><span>${u.pct != null ? `${u.pct}% · ${esc(P.rarity(u.pct))}` : ""}</span></div>
        <em>${new Date(u.t * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</em></a>`;
    }).join("");
    list.dataset.lastDay = lastDay;
    $("#shHMore", list)?.remove();
    if (append) list.insertAdjacentHTML("beforeend", html); else list.innerHTML = html || `<div class="sh-dim small">No achievements match.</div>`;
    if (offset < r.total) {
      list.insertAdjacentHTML("beforeend", `<button class="sh-readmore" id="shHMore">Show more (${P.nf.format(r.total - offset)} left)</button>`);
      $("#shHMore").onclick = () => load(true);
    }
  };
  $("#shHQ").oninput = P.debounce(e => { meH.q = e.target.value.trim(); load(); }, 180);
  $("#shHExp").onclick = () => total ? P.exportAsk({ what: "history", search: { ...meH }, label: `Export ${P.nf.format(total)} achievement${total === 1 ? "" : "s"}` }) : P.toast("There are no achievements to export.");
  $("#shHGame").onchange = e => { meH.appid = e.target.value; load(); };
  $("#shHMonth").onchange = e => { meH.month = e.target.value; load(); };
  load();
}
async function meSessions(body) {
  body.innerHTML = `<div class="sh-dim">Loading sessions…</div>`;
  const r = await P.data.sessions(null);
  if (P.route.name !== "me") return;
  if (!r.count) { body.innerHTML = `<div class="sh-empty">No play sessions yet. Popped logs them while it's running.</div>`; return; }
  // Calendar of the last 26 weeks.
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 7 * 26 + 1 - ((start.getDay() + 6) % 7));
  const cells = [];
  for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, m = r.by_day[k] || 0;
    cells.push(`<i class="${m ? m < 30 ? "l1" : m < 90 ? "l2" : m < 180 ? "l3" : "l4" : ""}" title="${d.toLocaleDateString(undefined, { dateStyle: "medium" })}: ${m ? P.mins(m) : "no play"}"></i>`);
  }
  const hmax = Math.max(1, ...r.hours), gmax = Math.max(1, ...r.games.map(g => g.minutes));
  body.innerHTML = `<div class="sh-prof-n sh-me-ybig"><div><b>${P.mins(r.minutes)}</b><span>played${r.since ? ` since ${P.fmtDate(r.since)}` : ""}</span></div>
      <div><b>${P.nf.format(r.count)}</b><span>sessions</span></div><div><b>${P.mins(Math.round(r.minutes / Math.max(1, r.count)))}</b><span>average session</span></div>
      <div><b>${Object.keys(r.by_day).length}</b><span>days played</span></div></div>
    <section class="sh-fp-sec"><h3>Play calendar <span class="sh-count">(last 26 weeks)</span></h3><div class="sh-heat">${cells.join("")}</div></section>
    <div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Recent sessions</h3><div class="sh-sess-list">${r.sessions.slice(0, 30).map(x => `<a href="#/game/${x.appid}" class="sh-sess-g">${P.img({ appid: x.appid, name: x.name }, "icon", { cls: "sh-row-ico", fallback: "letter" })}<b>${esc(x.name)}</b></a>${sessRow(x)}`).join("")}</div></section>
    </div><div>
      <section class="sh-fp-sec"><h3>Most played</h3>${r.games.slice(0, 10).map(g => `<a class="sh-hb sh-me-tg" href="#/game/${g.appid}"><span>${esc(g.name)}</span>${pctBar(100 * g.minutes / gmax)}<b>${P.mins(g.minutes)}</b></a>`).join("")}</section>
      <section class="sh-fp-sec"><h3>When you start playing</h3><div class="sh-bars sh-hours">${r.hours.map((n, h) => `<div class="sh-bc" title="${h}:00: ${P.plural(n, "session")}"><i style="height:${n / hmax * 100}%"></i><span>${h % 6 === 0 ? h + ":00" : ""}</span></div>`).join("")}</div></section>
    </div></div>`;
}
async function meShots(body) {
  body.innerHTML = `<div class="sh-dim">Looking for screenshots…</div>`;
  const r = await P.data.screenshots(null);
  if (P.route.name !== "me") return;
  if (!r.games.length) { body.innerHTML = `<div class="sh-empty">No screenshots found. Press F12 in a game to take one.</div>`; return; }
  body.innerHTML = r.games.map(g => `<section class="sh-fp-sec sh-me-shots" data-app="${g.appid}"><h3><a href="#/${S.lib?.games?.some(x => x.appid === g.appid) ? "game" : "app"}/${g.appid}">${esc(g.name)}</a> <span class="sh-count">(${g.n})</span>
      <button class="sh-link" data-dir="${g.appid}">Show folder</button></h3><div class="sh-shots wide"><div class="sh-dim small">Loading…</div></div></section>`).join("");
  $$("[data-dir]", body).forEach(b => b.onclick = () => P.api.open_screenshot_folder(+b.dataset.dir));
  for (const g of r.games) {
    const x = await P.data.screenshots(g.appid);
    const box = $(`[data-app="${g.appid}"] .sh-shots`, body); if (!box) return;
    box.innerHTML = x.shots.slice(0, 12).map((s, i) => `<button data-i="${i}"><img src="${shotUrl(g.appid, s, true)}" alt="" loading="lazy"></button>`).join("");
    $$("[data-i]", box).forEach(b => b.onclick = () => openShots(g.appid, x.shots, +b.dataset.i, g.name));
  }
}
async function meYear(body, year) {
  body.innerHTML = `<div class="sh-dim">Adding up your year…</div>`;
  const y = await P.data.meYear(year ? +year : null);
  if (P.route.name !== "me") return;
  if (!y.year) { body.innerHTML = `<div class="sh-empty">No unlocks with dates yet.</div>`; return; }
  const diff = y.prev_unlocks ? Math.round(100 * (y.unlocks - y.prev_unlocks) / y.prev_unlocks) : null;
  const max = Math.max(1, ...y.months);
  const mname = i => new Date(2000, i, 1).toLocaleDateString(undefined, { month: "short" });
  body.innerHTML = `<div class="sh-me-years-pick">${y.years.map(v => `<a href="#/me/year/${v}" class="${v === y.year ? "on" : ""}">${v}</a>`).join("")}</div>
    <h2 class="sh-me-yh">${y.year} in achievements <button class="sh-btn ghost small" id="shYrShare">Share card</button></h2>
    <div class="sh-prof-n sh-me-ybig">
      <div><b>${P.nf.format(y.unlocks)}</b><span>achievements${diff != null ? ` · <em class="${diff >= 0 ? "sh-lead" : "sh-trail"}">${diff >= 0 ? "+" : ""}${diff}% vs ${y.year - 1}</em>` : ""}</span></div>
      <div><b>${y.games}</b><span>games hunted</span></div>
      <div><b>${y.perfect.length}</b><span>perfect games</span></div>
      <div><b>${y.active_days}</b><span>days with an unlock</span></div>
      <div><b>${y.ultra_rare}</b><span>ultra rare (under 1%)</span></div></div>
    <div class="sh-fp-cols"><div>
      <section class="sh-fp-sec"><h3>Month by month</h3><div class="sh-bars">${y.months.map((n, i) => `<div class="sh-bc" title="${mname(i)}: ${n}"><em>${n || ""}</em><i style="height:${n / max * 100}%"></i><span>${mname(i)}</span></div>`).join("")}</div>
        ${y.best_day ? `<div class="sh-dim small sh-me-best">Best day: ${new Date(y.best_day.date + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, with ${P.plural(y.best_day.n, "achievement")}.</div>` : ""}</section>
      <section class="sh-fp-sec"><h3>Games you hunted most</h3>${y.top_games.map(g => `<a class="sh-hb sh-me-tg" href="#/game/${g.appid}"><span>${esc(g.name)}</span>${pctBar(100 * g.n / Math.max(1, y.top_games[0].n))}<b>${g.n}</b></a>`).join("")}</section>
    </div><div>
      ${y.rarest.length ? `<section class="sh-fp-sec"><h3>Rarest of the year</h3><div class="sh-fp-feed">${y.rarest.map(achLine).join("")}</div></section>` : ""}
      ${y.perfect.length ? `<section class="sh-fp-sec"><h3>Perfected in ${y.year}</h3><div class="sh-fp-perf">${y.perfect.map(g => `<a href="#/game/${g.appid}" title="${esc(g.name)} · ${P.fmtDate(g.t)}">${P.img(g, "cover", { fallback: "built", alt: g.name })}</a>`).join("")}</div></section>` : ""}
      <section class="sh-fp-sec"><h3>First and last</h3>${y.first ? achLine(y.first) : ""}${y.last && y.last !== y.first ? achLine(y.last) : ""}</section>
    </div></div>`;
  $("#shYrShare", body)?.addEventListener("click", () => P.shareCard("year", y, `${y.year} in achievements`));
}
