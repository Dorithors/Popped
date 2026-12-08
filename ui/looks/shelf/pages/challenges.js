/* Shelf: friend challenges. */
import { pConnect } from "./connect.js";
import { I, pctBar } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const personHref = p => p.me ? "#/me" : `#/friend/${p.steamid}`;
const chAv = p => `<span class="sh-av sm" style="${p.avatar ? `background-image:url('${esc(P.cached(p.avatar))}')` : ""}">${p.avatar ? "" : esc((p.name || "?")[0])}</span>`;
const rarCls = pct => pct == null ? "" : pct < 1 ? "r4" : pct < 5 ? "r3" : pct < 20 ? "r2" : "r1";
export async function pChallenges(main, arg, force) {
  if (!S.has_data) return pConnect(main);
  main.innerHTML = `<div class="sh-page sh-chpage"><div class="sh-dim">Checking this week's unlocks…</div></div>`;
  const r = await P.data.challenges(!!force).catch(e => ({ error: String(e) }));
  if (P.route.name !== "challenges") return;
  const page = $(".sh-chpage", main);
  if (r.error) {
    page.innerHTML = r.error === "no_friends" ? `<div class="sh-empty">Challenges need your friends list. Open <a class="sh-link" href="#/friends">Friends</a> and press Refresh friends first.</div>`
      : `<div class="sh-empty">${esc(r.error)}</div>`;
    return;
  }
  const W = r.week, now = Date.now() / 1000;
  const fmt = t => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const left = Math.max(0, Math.ceil((W.end - now) / 86400));
  const maxN = Math.max(1, ...W.most.map(x => x.count));
  page.innerHTML = `<header class="sh-ch-h"><h1>Challenges</h1><span class="sh-dim">${fmt(W.start)} – ${fmt(W.end - 1)} · ${left <= 1 ? "ends tonight" : `ends in ${left} days`}</span><span class="sh-sp"></span>
      <button class="sh-btn ghost" id="chCircle">${I.friends || ""}Choose friends <span class="sh-count">(${r.circle.length})</span></button>
      <button class="sh-btn primary" id="chRace">${I.plus}New race</button><button class="sh-ico" id="chRef" title="Check again">${I.refresh}</button></header>
    <p class="sh-dim small sh-ch-lead">You and ${P.plural(r.circle.length, "friend")}, Monday to Sunday. Friends don't need Popped: it reads everyone's public Steam achievements. ${r.custom_circle ? "" : "Popped picked the friends you share the most games with. You can choose your own anytime."}</p>
    <div class="sh-ch-cols">
      <section class="sh-sec"><header><h2>Most achievements</h2></header>
        ${W.most.map((p, i) => `<a class="sh-ch-row ${p.me ? "me" : ""}" href="${personHref(p)}"><em class="sh-ch-n ${i === 0 && p.count ? "gold" : ""}">${i + 1}</em>${chAv(p)}
          <div class="sh-ch-t"><b>${esc(p.name)}${p.me ? " (you)" : ""}</b>${pctBar(100 * p.count / maxN, i === 0 && p.count ? "gold" : "")}</div>
          <span class="sh-ch-v"><b>${p.count}</b>${p.games ? `<span>in ${P.plural(p.games, "game")}</span>` : ""}</span></a>`).join("")}
        ${W.private.length ? `<div class="sh-dim small sh-ch-priv">Not counted (private game details): ${W.private.map(p => esc(p.name)).join(", ")}</div>` : ""}</section>
      <section class="sh-sec"><header><h2>Rarest unlock</h2></header>
        ${W.rarest.map((p, i) => `<div class="sh-ch-row ${p.me ? "me" : ""}"><em class="sh-ch-n ${i === 0 ? "gold" : ""}">${i + 1}</em><a href="${personHref(p)}">${chAv(p)}</a>
          <i class="sh-ch-ach" style="${p.best.icon ? `background-image:url('${esc(P.cached(p.best.icon))}')` : ""}"></i>
          <div class="sh-ch-t"><b>${esc(p.best.name)}</b><span>${esc(p.name)}${p.me ? " (you)" : ""} · <a href="#/app/${p.best.appid}">${esc(p.best.game)}</a></span></div>
          <span class="sh-ch-v ${rarCls(p.best.pct)}"><b>${p.best.pct}%</b><span>of players</span></span></div>`).join("")
          || `<div class="sh-dim small">No unlocks with a known rarity yet this week.</div>`}</section>
    </div>
    <section class="sh-sec sh-ch-races"><header><h2>Races to 100%</h2><span class="sh-count">(${r.races.length})</span></header>
      ${r.races.map(race => `<div class="sh-race ${race.winner ? "won" : ""}" data-race="${esc(race.id)}">
        <a class="sh-race-art" href="#/game/${race.appid}">${P.img({ appid: race.appid, name: race.name }, "header", { fallback: "text", alt: race.name })}</a>
        <div class="sh-race-b"><div class="sh-race-h"><b>${esc(race.name)}</b><span class="sh-dim small">Started ${fmt(race.start)}${race.winner ? ` · ${race.winner.me ? "you won" : esc(race.winner.name) + " won"} on ${fmt(race.winner.done_at)}` : ""}</span>
          <span class="sh-sp"></span><button class="sh-link" data-end="${esc(race.id)}">${race.winner ? "Archive" : "End race"}</button></div>
          ${race.rows.map(p => `<div class="sh-race-r ${p.me ? "me" : ""}">${chAv(p)}<span class="sh-race-name">${esc(p.name)}${p.me ? " (you)" : ""}</span>
            ${p.private ? `<span class="sh-dim small">Private game details</span>` : p.out ? `<span class="sh-dim small">Already had 100% before the start</span>`
              : `${pctBar(p.pct, p.finished ? "gold" : "")}<span class="sh-race-v">${p.finished ? `${I.trophy}${fmt(p.done_at)}` : `${p.unlocked}/${p.total}`}</span>`}</div>`).join("")}</div></div>`).join("")
        || `<div class="sh-dim small">Pick a game you and your friends own and see who gets 100% first.</div>`}</section>
    ${chHistory(r.history)}`;
  $("#chRef").onclick = () => pChallenges(main, arg, true);
  $("#chCircle").onclick = () => chooseCircle(r);
  $("#chRace").onclick = () => newRace(r);
  $$("[data-end]", page).forEach(b => b.onclick = async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Click again to confirm"; return; }
    await P.api.end_race(b.dataset.end); pChallenges(main, arg, true);
  });
}
function chHistory(h) {
  const weeks = Object.entries(h.weeks || {}).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8);
  const races = (h.races || []).slice(0, 8);
  if (!weeks.length && !races.length) return "";
  const wl = ([wk, w]) => { const m = w.most?.[0], r0 = w.rarest?.[0], ach = w.rarest_ach?.[0];
    return `<div class="sh-ch-hist"><span class="sh-ch-wk">${new Date(w.start * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
      ${m ? `<span>${I.trophy}<b>${esc(m.me ? "You" : m.name)}</b> ${m.value} achievements</span>` : "<span class='sh-dim'>No unlocks</span>"}
      ${r0 && ach ? `<span class="sh-dim">Rarest: <b>${esc(r0.me ? "you" : r0.name)}</b>, ${esc(ach.name)} (${r0.value}%)</span>` : ""}</div>`; };
  return `<section class="sh-sec"><header><h2>Earlier</h2></header>
    ${weeks.map(wl).join("")}
    ${races.map(x => `<div class="sh-ch-hist"><span class="sh-ch-wk">Race</span><span>${I.trophy}<b>${esc(x.winner.me ? "You" : x.winner.name)}</b> won ${esc(x.name)}</span></div>`).join("")}</section>`;
}
function chooseCircle(r) {
  const sel = new Set(r.circle);
  const ov = P.overlay(`<div class="sh-goalpick"><h3>Your challenge circle</h3><p class="sh-dim small">Pick up to 12 friends to compare with.</p>
    <input class="sh-input" id="ccQ" placeholder="Search friends">
    <div class="sh-goal-list" id="ccList">${r.friends.map(f => `<label data-n="${esc(f.name.toLowerCase())}"><input type="checkbox" value="${esc(f.steamid)}" ${sel.has(f.steamid) ? "checked" : ""}>${chAv(f)}<div><b>${esc(f.name)}</b></div></label>`).join("")}</div>
    <div class="sh-goal-acts"><button class="sh-btn ghost" id="ccAuto">Let Popped pick</button><span class="sh-sp"></span><button class="sh-btn ghost" id="ccCancel">Cancel</button><button class="sh-btn primary" id="ccSave">Save</button></div></div>`, "sh-goal-ov");
  const boxes = $$("input[type=checkbox]", ov);
  boxes.forEach(b => b.onchange = () => { if (boxes.filter(x => x.checked).length > 12) { b.checked = false; P.toast("Up to 12 friends"); } });
  $("#ccQ", ov).oninput = e => { const q = e.target.value.toLowerCase(); $$("#ccList label", ov).forEach(l => l.hidden = !l.dataset.n.includes(q)); };
  $("#ccCancel", ov).onclick = () => P.closeOverlay();
  const done = async list => { await P.api.set_circle(list); P.closeOverlay(); P.data.challenges(true).catch(() => {}); P.rerender(); };
  $("#ccAuto", ov).onclick = () => done([]);
  $("#ccSave", ov).onclick = () => done(boxes.filter(b => b.checked).map(b => b.value));
}
async function newRace(r) {
  const who = Object.fromEntries(r.friends.map(f => [f.steamid, f]));
  const ov = P.overlay(`<div class="sh-goalpick sh-racepick"><h3>New race to 100%</h3><p class="sh-dim small">The first to unlock every achievement wins. Pick a game you haven't finished yet.</p>
    <input class="sh-input" id="rpQ" placeholder="Search your games"><div class="sh-goal-list" id="rpList"><div class="sh-dim small">Finding games you share…</div></div>
    <div id="rpWho" class="sh-race-who"></div>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="rpCancel">Cancel</button><button class="sh-btn primary" id="rpGo" disabled>Start race</button></div></div>`, "sh-goal-ov");
  $("#rpCancel", ov).onclick = () => P.closeOverlay();
  const games = await P.api.race_candidates(null).catch(() => []);
  if (!ov.isConnected) return;
  let pick = null;
  const drawList = q => {
    $("#rpList", ov).innerHTML = games.filter(g => !q || g.name.toLowerCase().includes(q)).slice(0, 60).map(g => `<label class="${pick?.appid === g.appid ? "on" : ""}"><input type="radio" name="rp" value="${g.appid}" ${pick?.appid === g.appid ? "checked" : ""}>
      <i class="sh-ficon" style="${g.icon ? `background-image:url('${esc(P.cached(g.icon))}')` : ""}"></i><div><b>${esc(g.name)}</b><span>You: ${Math.floor(g.pct)}%${g.est_left_h != null ? ` · ≈ ${P.fmtH(g.est_left_h)} left` : ""}</span></div>
      <em class="sh-race-owners">${g.owners.slice(0, 5).map(s => who[s] ? chAv(who[s]) : "").join("")}${g.owners.length > 5 ? `+${g.owners.length - 5}` : ""}</em></label>`).join("")
      || `<div class="sh-dim small">${games.length ? "No match." : "None of your friends own one of your unfinished games. Try refreshing friends."}</div>`;
    $$("#rpList input", ov).forEach(i => i.onchange = () => { pick = games.find(g => g.appid === +i.value); drawWho(); });
  };
  const drawWho = () => {
    $("#rpWho", ov).innerHTML = pick ? `<div class="sh-dim small">Racing in <b>${esc(pick.name)}</b> against:</div>${pick.owners.map(s => `<label><input type="checkbox" value="${esc(s)}" checked>${who[s] ? chAv(who[s]) : ""}<span>${esc(who[s]?.name || "Friend")}</span></label>`).join("")}` : "";
    $("#rpGo", ov).disabled = !pick;
  };
  $("#rpQ", ov).oninput = e => drawList(e.target.value.trim().toLowerCase());
  drawList("");
  $("#rpGo", ov).onclick = async () => {
    const sids = $$("#rpWho input:checked", ov).map(i => i.value);
    const res = await P.api.new_race(pick.appid, sids);
    if (!res.ok) { P.toast(res.message); return; }
    P.closeOverlay(); P.toast("Race started"); P.data.challenges(true).catch(() => {}); P.rerender();
  };
}
