/* Shelf: the profile frame for you, friends and looked-up profiles. */
import { I, lvlColor, pctBar } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;

/* Steam · Popped, under the level box of your own profile. */
export const profSwitch = on => `<nav class="sp-switch" aria-label="Which profile">${[["steam", "#/me", "Steam"], ["popped", "#/popped", "Popped"]]
  .map(([k, h, l]) => `<a href="${h}" class="${k === on ? "on" : ""}" ${k === on ? 'aria-current="page"' : ""}>${l}</a>`).join("")}</nav>`;
export function spShell(o) {
  return `<div class="sp ${o.state ? "st-" + o.state : ""}"><div class="sp-bg" id="spBg"></div>
    <div class="sp-wrap">
      <header class="sp-head">
        <div class="sp-ava"><span class="sh-av sp-av" style="${o.avatar ? `background-image:url('${esc(P.cached(o.avatar))}')` : ""}">${o.avatar ? "" : esc((o.name || "?")[0])}</span><img class="sp-frame" id="spFrame" alt="" hidden></div>
        <div class="sp-id"><h1>${esc(o.name || "")}</h1><div class="sp-real" id="spReal"></div><div class="sp-summary" id="spSummary"></div></div>
        <div class="sp-lv">
          <div class="sp-lv-row" ${o.level != null ? "" : "hidden"}>Level ${o.level != null ? `<span class="sh-lvl" style="border-color:${lvlColor(o.level)}">${o.level}</span>` : `<span class="sh-lvl">?</span>`}</div>
          ${o.xpBar || ""}${o.switch ? profSwitch(o.switch) : ""}<div id="spBadge"></div>
          <div class="sp-acts">${o.actions || ""}</div></div>
      </header>
      ${o.tabs || ""}
      <div class="sp-cols ${o.full ? "full" : ""}"><div class="sp-main" id="spMain">${o.main || ""}</div>
        ${o.full ? "" : `<aside class="sp-side" id="spSide">${o.side || ""}<div id="spSideX"></div></aside>`}</div>
    </div></div>`;
}
/* Extras from the public profile page. */
export async function spFill(root, sid, { comments = true, side = true, bg: useBg = true, summary = true } = {}) {
  const c = await P.data.community(sid).catch(() => null);
  if (!c || !root.isConnected) return;
  const lvEl = $(".sp-lv-row .sh-lvl", root);   // Private profile: level from the page.
  if (lvEl && lvEl.textContent === "?" && c.level != null) { lvEl.textContent = c.level; lvEl.style.borderColor = lvlColor(c.level); lvEl.parentElement.hidden = false; }
  const bg = $("#spBg", root);
  if (!useBg) { /* Your Popped profile has its own background. */ } else if (c.bg_video && (c.bg_video.webm || c.bg_video.mp4)) {
    bg.innerHTML = `<video ${P.lowRes ? "" : "autoplay"} muted loop playsinline poster="${esc(P.cached(c.bg_video.poster))}">${c.bg_video.webm ? `<source src="${esc(c.bg_video.webm)}" type="video/webm">` : ""}${c.bg_video.mp4 ? `<source src="${esc(c.bg_video.mp4)}" type="video/mp4">` : ""}</video>`;
  } else if (c.bg_image) bg.style.backgroundImage = `url('${P.cached(c.bg_image)}')`;
  if (c.frame) { const f = $("#spFrame", root); f.src = P.cached(c.frame); f.hidden = false; }
  $("#spReal", root).innerHTML = [c.real_name ? `<bdi>${esc(c.real_name)}</bdi>` : "", c.location ? `${c.flag ? `<img src="${esc(P.cached(c.flag))}" alt="">` : ""}${esc(c.location)}` : ""].filter(Boolean).join(" · ");
  if (summary) $("#spSummary", root).innerHTML = c.summary || "";
  if (c.fav_badge) $("#spBadge", root).innerHTML = `<div class="sp-fb"><img src="${esc(P.cached(c.fav_badge.icon))}" alt=""><div><b>${esc(c.fav_badge.name)}</b><span>${esc(c.fav_badge.xp)}</span></div></div>`;
  const x = $("#spSideX", root);
  if (side && x) {
    const n = c.counts || {};
    const link = (label, href) => n[label] ? `<a class="sp-count" href="${href}"><span>${label}</span><b>${esc(n[label])}</b></a>` : "";
    const steam = path => `steam://openurl/${c.url}${path}`;
    x.innerHTML = `<div class="sp-box">${link("Badges", steam("badges/"))}${link("Games", steam("games/"))}${link("Screenshots", steam("screenshots/"))}${link("Reviews", steam("recommended/"))}${link("Workshop Items", steam("myworkshopfiles/"))}${link("Groups", steam("groups/"))}</div>
      ${(c.friends || []).length ? `<div class="sp-box"><a class="sp-count" href="${steam("friends/")}"><span>Friends</span><b>${esc(n.Friends || "")}</b></a>
        ${c.friends.map(f => `<a class="sp-friend ${f.state}" href="${f.steamid ? `#/player/${f.steamid}` : steam("friends/")}"><span class="sh-av sm" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}"></span><b>${esc(f.name)}</b><em class="sh-lvl sm" style="border-color:${lvlColor(f.level)}">${f.level}</em></a>`).join("")}</div>` : ""}`;
  }
  const cm = $("#spComments", root);
  if (comments && cm) cm.innerHTML = `<h3>Comments <a class="sh-link" href="steam://openurl/${esc(c.url)}allcomments">View all in Steam</a></h3>${(c.comments || []).length
    ? c.comments.map(k => `<div class="sp-cmt"><span class="sh-av" style="${k.avatar ? `background-image:url('${esc(P.cached(k.avatar))}')` : ""}"></span>
        <div><div class="sp-cmt-h"><b>${esc(k.name)}</b><span>${k.t ? P.ago(k.t) : ""}</span></div><div class="rd-html">${k.html}</div></div></div>`).join("")
    : `<div class="sh-dim small">No comments.</div>`}`;
}
/* Recent Activity. */
export async function spRecent(el, sid) {
  if (!el) return;
  const r = await P.data.recentActivity(sid).catch(() => null);
  if (!r || !el.isConnected) return;
  const owned = id => S.lib?.games?.some(g => g.appid === id);
  el.innerHTML = `<h3>Recent activity <span class="sh-count">${P.hrs(r.hours_2w)} past 2 weeks</span></h3>${r.games.length ? r.games.map(g => `<div class="sp-ra">
      <a class="sp-ra-img" href="#/${owned(g.appid) ? "game" : "app"}/${g.appid}">${P.img({ appid: g.appid, name: g.name }, "header", { alt: g.name, fallback: "built" })}</a>
      <div class="sp-ra-t"><div class="sp-ra-top"><a href="#/${owned(g.appid) ? "game" : "app"}/${g.appid}"><b>${esc(g.name)}</b></a><span>${P.hrs(g.hours)} on record · ${P.hrs(g.hours_2w)} past 2 weeks</span></div>
        ${g.total ? `<div class="sp-ra-ach"><span>Achievement progress <b>${g.unlocked}</b> of ${g.total}</span>${pctBar(100 * g.unlocked / g.total, g.unlocked >= g.total ? "gold" : "")}
          <div class="sp-ra-icons">${(g.unlocks || []).slice(0, 7).map(u => `<i title="${esc(u.name)}${u.t ? " · " + P.fmtDate(u.t) : ""}" style="${(u.icon || u.game_icon) ? `background-image:url('${esc(P.cached(u.icon || u.game_icon))}')` : ""}"></i>`).join("")}${g.unlocked > 7 ? `<em>+${g.unlocked - 7}</em>` : ""}</div></div>` : ""}</div></div>`).join("")
    : `<div class="sh-dim small">Nothing played in the past two weeks.</div>`}`;
}

/* Steam Hunters numbers for a profile (read-only, credited). sid null = you. */
export async function drawShUser(el, sid, name) {
  if (!el || P.state.settings.steamhunters === false) return;
  const r = await P.data.shUser(sid).catch(() => null);
  if (!r || !document.contains(el)) return;
  const link = `<a class="sh-link" href="${esc(r.url)}">${r.found && r.updated ? "Data: Steam Hunters" : "Add it on steamhunters.com"} ${I.ext}</a>`;
  el.hidden = false;
  el.innerHTML = r.found && r.updated
    ? `<div class="sp-shu-h">Steam Hunters</div><div class="sp-count"><span>Points</span><b>${P.nf.format(r.points || 0)}</b></div>
       <div class="sp-count"><span>Perfect games</span><b>${P.nf.format(r.perfect || 0)}</b></div>
       <div class="sp-count"><span>Average completion</span><b>${(r.agc || 0).toFixed(1)}%</b></div>
       ${r.legendary ? `<div class="sp-count"><span>Legendary</span><b>${P.nf.format(r.legendary)}</b></div>` : ""}${link}`
    : `<div class="sp-shu-h">Steam Hunters</div><div class="sh-dim small">${esc(name || "This profile")} isn't on Steam Hunters yet.</div>${link}`;
}
