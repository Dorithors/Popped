/* Couch: Friends. The list at the left, the friend you're on at the right. A opens their whole profile. */
import { pConnect } from "../shelf/pages/connect.js";
import { av, I, menu, stateCls, vsBar } from "../shelf/shared.js";
import { cap } from "./store.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const SORTS = { status: "Status", rank: "Average completion", lead: "Your lead", shared: "Shared games", name: "Name" };
const avg = f => f.them?.avg ?? -1, lead = f => f.them ? f.you.avg - f.them.avg : -999;
const BY = { rank: (a, b) => avg(b) - avg(a), lead: (a, b) => lead(b) - lead(a), shared: (a, b) => (b.shared ?? -1) - (a.shared ?? -1),
  name: (a, b) => a.name.localeCompare(b.name), status: (a, b) => (b.lastlogoff || 0) - (a.lastlogoff || 0) };
const sel = () => document.querySelector(".pad-sel");
let at = "", q = "", wait = 0, page = null;

export async function cFriends(main) {
  page = null;
  if (!S.has_data) return pConnect(main);
  let sort = P.kept("shelf.friendSort", "status"), L = null, turn = 0, tops = [0, 0];
  if (!Object.hasOwn(SORTS, sort)) sort = "status";
  main.innerHTML = `<div class="cx-friends"><div class="cx-fl"><div class="cx-flh"><label class="sh-fsearch">${I.search}<input id="cxFrQ" placeholder="Search friends" value="${esc(q)}"></label>
      <button class="cx-filt" title="Sort, look up a profile and refresh">${P.padOn() ? P.padGlyph("y") : ""}<span></span></button></div>
      <div class="cx-flinks"><a href="#/coop">Co-op finder</a><a href="#/challenges">Challenges</a></div><div class="cx-flist"><p class="cx-dimt">Loading your friends…</p></div></div>
    <div class="cx-fd"></div></div>`;
  const left = $(".cx-fl", main), list = $(".cx-flist", main), pane = $(".cx-fd", main), filt = $(".cx-filt", main);
  left.addEventListener("scroll", () => { tops[0] = left.scrollTop; }, { passive: true });
  pane.addEventListener("scroll", () => { tops[1] = pane.scrollTop; }, { passive: true });

  const shown = () => {
    const l = L.friends.filter(f => !q || f.name.toLowerCase().includes(q.toLowerCase())).sort(BY[sort]);
    return sort !== "status" ? [["", l]] : [["Playing now", l.filter(f => f.state === "ingame")], ["Online", l.filter(f => !["ingame", "offline"].includes(f.state))], ["Offline", l.filter(f => f.state === "offline")]].filter(g => g[1].length);
  };
  const draw = () => {
    $("span", filt).textContent = SORTS[sort];
    if (!L) return;
    const groups = shown(), all = groups.flatMap(g => g[1]);
    if (!all.some(f => f.steamid === at)) at = all[0]?.steamid || "";
    list.innerHTML = groups.map(([h, l]) => `${h ? `<h3>${h} <em>${l.length}</em></h3>` : ""}${l.map(f => `<a class="cx-frow ${stateCls(f)}" href="#/friend/${f.steamid}" data-sid="${f.steamid}">${av(f)}<div><b>${esc(f.name)}</b><span class="sh-pres ${stateCls(f)}">${esc(P.presence(f))}</span></div></a>`).join("")}`).join("")
      || `<p class="cx-dimt">${q ? "No friends match." : esc(L.error || "No friends loaded yet.")}</p>`;
    $$("[data-sid]", list).forEach(a => a.onclick = e => {   // The first click only shows them, like in Steam. With a controller A opens the profile.
      if (P.padOn() || a.classList.contains("on") || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); show(a.dataset.sid);
    });
    show(at, true);
  };
  const show = (sid, again) => {
    const f = L?.friends.find(x => x.steamid === sid);
    $$("[data-sid]", list).forEach(a => a.classList.toggle("on", a.dataset.sid === sid));
    if (!f) { pane.innerHTML = L && !q ? `<p class="cx-dimt">Popped can only show friends with a public friends list.</p>` : ""; pane.dataset.key = ""; return; }
    const key = JSON.stringify(f);
    if (again && pane.dataset.key === key) return;   // Nothing changed.
    at = sid; pane.dataset.key = key;
    const mine = ++turn, d = lead(f), first = f.name.split(" ")[0];
    const game = f.state === "ingame" && f.game?.appid ? f.game : null, mineToo = game && S.lib?.games?.some(g => g.appid === game.appid);
    pane.innerHTML = `<div class="cx-fhero">${game ? P.img(game, "hero", { fallback: "header", alt: "" }) : ""}<div>${av(f, "lg")}<span><h1>${esc(f.name)}</h1><span class="sh-pres ${stateCls(f)}">${esc(P.presence(f))}</span></span></div></div>
      <div class="cx-fbtns"><a class="sh-btn" href="#/friend/${f.steamid}">View profile</a>${P.IS_WEB ? "" : `<button class="sh-btn" data-msg>Message in Steam</button>`}${game ? `<a class="sh-btn" href="#/${mineToo ? "game" : "app"}/${game.appid}">${mineToo ? "Game page" : "Store page"}</a>` : ""}</div>
      ${f.them ? `<h2>You and ${esc(first)} <em>${P.plural(f.them.games, "shared game")}</em>${Math.abs(d) > .5 ? `<em class="${d > 0 ? "sh-lead" : "sh-trail"}">${d > 0 ? "You lead by" : "You're behind by"} ${Math.round(Math.abs(d))}%</em>` : ""}</h2>
        <div class="sh-vs-key"><span class="them">${esc(f.name)}</span><span class="you">You</span></div>
        <div class="cx-fvs">${vsBar("Average completion", f.them.avg, f.you.avg, v => v + "%", 100)}${vsBar("Perfect games", f.them.perfect, f.you.perfect)}${vsBar("Achievements", f.them.achievements, f.you.achievements, v => P.nf.format(v))}</div><div class="cx-fmore"></div>`
      : `<p class="cx-dimt">${f.private ? "Their game details are private, so there's nothing to compare." : "Open their profile to compare your games."}</p>`}`;
    pane.scrollTop = 0;
    const msg = $("[data-msg]", pane); if (msg) msg.onclick = () => P.actions.openUrl(`steam://friends/message/${f.steamid}`);
    if (f.them) setTimeout(() => { if (mine === turn && pane.isConnected) more(f, mine); }, 250);
  };
  const more = async (f, mine) => {
    const x = await P.data.friendProfile(f.steamid).catch(() => null), box = $(".cx-fmore", pane);
    if (mine !== turn || !x || !box?.isConnected) return;
    const link = g => `#/${g.owned ? "game" : "app"}/${g.appid}`;
    const recent = (x.recent || []).slice(0, 6), un = (x.unlocks || []).slice(0, 6);
    box.innerHTML = `${recent.length ? `<h2>Recently played</h2><div class="cx-fcaps">${recent.map(g => cap(g, `<span>${P.hrs(g.hours_2w)} past 2 weeks${g.total ? ` · ${g.unlocked} of ${g.total}` : ""}</span>`)).join("")}</div>` : ""}
      ${un.length ? `<h2>Latest unlocks</h2><div class="cx-achs">${un.map(u => `<a class="cx-ach" href="${link(u)}"><i style="${u.icon || u.game_icon ? `background-image:url('${esc(P.cached(u.icon || u.game_icon))}')` : ""}"></i><span><b>${esc(u.name)}</b><small>${esc(u.game)}</small></span><em>${u.pct != null ? u.pct + "%" : ""}<small>${P.ago(u.t)}</small></em></a>`).join("")}</div>` : ""}`;
    $$(".cx-fcaps a", box).forEach((a, i) => { a.href = link(recent[i]); });
  };
  const load = async force => {
    const st = (await P.api.status()).friends || {};
    const [l] = await Promise.all([P.data.friendsList(force).catch(() => null), P.data.lib().catch(() => null)]);   // The library says which games are yours.
    if (!main.isConnected || P.route.name !== "friends") return;
    L = l || { friends: [], error: "Something went wrong when loading your friends." };
    if (!L.friends.length) L.error = st.error || (st.running ? "Loading your friends…" : S.settings.friends?.enabled === false ? "Friends are off. You can turn them on in Settings." : L.error);
    draw();
    if (P.padOn() && !document.querySelector(".pc-overlay, .sh-menu, .pad-panel") && (!sel() || sel().closest(".cx-flh, .cx-top")) && !q) P.padSelect($(".cx-frow.on", list));
    if (st.running) setTimeout(() => main.isConnected && load(true), 1500);
  };
  const open = btn => menu(btn, [{ header: "Sort by" }, ...Object.entries(SORTS).map(([k, label]) => ({ label, checked: sort === k, on: () => { sort = k; P.keep("shelf.friendSort", k); draw(); left.scrollTop = 0; } })),
    { sep: true }, { label: "Look up a Steam profile…", on: lookUp }, { label: "Refresh friends", on: async () => { await P.api.refresh_friends(); P.invalidate(); P.toast("Refreshing your friends."); setTimeout(() => main.isConnected && load(true), 300); } }], { align: "right" });
  filt.onclick = () => open(filt);
  $("#cxFrQ", main).oninput = P.debounce(e => { q = e.target.value.trim(); draw(); }, 80);
  const mine = { show, open: () => open(filt) };
  page = mine;
  main._back = () => { page = mine; [left.scrollTop, pane.scrollTop] = tops; load(false); };
  draw();
  await load(false);
}
/* Look up someone who isn't on your list. */
function lookUp() {
  const ov = P.overlay(`<h2>Look up a Steam profile</h2><p class="cx-dimt">A link to their profile, their custom name or their SteamID64.</p>
    <form class="cx-look"><input class="sh-input" name="q" aria-label="Steam profile"><div class="cx-fend"><button type="button" class="sh-btn ghost" data-x>Cancel</button><button class="sh-btn primary">Look up</button></div></form>`, "cx-filter");
  const f = $("form", ov);
  $("[data-x]", ov).onclick = () => P.closeOverlay();
  f.onsubmit = e => { e.preventDefault(); const v = f.q.value.trim(); if (v) { P.closeOverlay(); P.go(`player/${encodeURIComponent(v)}`); } };
  if (!P.padOn()) f.q.focus();
}
/* Y on Friends. */
export const friendsFilter = () => page?.open();

P.on("padsel", el => {
  clearTimeout(wait);
  if (P.route.name === "friends" && el.matches(".cx-frow:not(.on)")) wait = setTimeout(() => el.isConnected && page?.show(el.dataset.sid), 140);
});
/* Right goes into the friend you're on, left from the most left button goes back to the list. */
export function friendsGo(dir, el) {
  if (dir === "right" && el.closest(".cx-flist")) { page?.show(el.dataset.sid, true); return $(".cx-fbtns a"); }
  const pane = el.closest(".cx-fd");
  if (dir === "left" && pane && el.getBoundingClientRect().left - pane.getBoundingClientRect().left < 60) return $(".cx-frow.on");
  return null;
}
export function friendsBack() {
  const on = $(".cx-frow.on");
  if (!on || !sel()?.closest(".cx-fd")) return false;
  P.padSelect(on); return true;
}
