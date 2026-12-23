/* Shelf: your Popped profile. A hunter's card (level, title, numbers over a game's art), your shelves and milestones, and your stats. */
import { pConnect } from "./connect.js";
import { pStats } from "./stats.js";
import { profSwitch } from "./profile.js";
import { I, pctBar } from "../shared.js";
import { hexBadge, BADGE_STEPS } from "../badgeart.js";
import { questsTab } from "../quests.js";
import { timelineTab } from "../timeline.js";
import { recordsTab } from "../records.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const TABS = [["", "Overview"], ["challenges", "Challenges"], ["badges", "Badges"], ["timeline", "Timeline"], ["records", "Records"], ["stats", "Stats"]];
const KEY = "shelf.pprof";
const NUMBERS = { badges: "badges", ach: "achievements", perfect: "100% games", ultra: "ultra rares", rare: "rare unlocks", sets: "finished sets", games: "games with an unlock", titles: "titles", xp: "Popped XP" };
const PARTS = [["art", "A game's art behind the card"], ["numbers", "Three numbers"], ["rarest", "Your rarest unlock"], ["badges", "Your badges"], ["rarity", "Your XP by rarity"]];
const RARE_MAX = 12, PERFECT_MAX = 10, MILES_STEP = 30, BADGE_MAX = 6;
/* The looks challenges unlock: [kind, label in Edit card]. */
const LOOKS = [["pattern", "Pattern"], ["style", "Frame style"], ["ring", "Level ring"], ["backdrop", "Page backdrop"]];
const TIER_NAMES = ["common", "uncommon", "rare", "very rare", "ultra rare"];

/* Your card choices, checked: title, frame ("auto", "theme" or a frame you have), parts, numbers, the game's art, your shelves. */
export function pprof(x) {
  let v = {};
  try { v = JSON.parse(P.kept(KEY, "{}")) || {}; } catch { /* Damaged: start over. */ }
  const parts = v.parts && typeof v.parts === "object" ? v.parts : {};
  const nums = (Array.isArray(v.nums) ? v.nums : []).filter(k => k in NUMBERS);
  const got = id => x?.titles.some(t => t.id === id && t.got);
  return {
    title: typeof v.title === "string" && (!x || v.title === "" || got(v.title)) ? v.title : null,
    frame: v.frame === "theme" || (typeof v.frame === "string" && x?.frames.some(f => f.id === v.frame && f.got)) ? v.frame : "auto",
    parts: Object.fromEntries(PARTS.map(([k]) => [k, parts[k] !== false])),
    nums: [...new Set([...nums, "ach", "perfect", "ultra", "rare"])].slice(0, 3),
    appid: Number.isInteger(v.appid) ? v.appid : 0,
    rare: (Array.isArray(v.rare) ? v.rare : []).filter(k => typeof k === "string").slice(0, RARE_MAX),
    perfect: (Array.isArray(v.perfect) ? v.perfect : []).filter(Number.isInteger).slice(0, PERFECT_MAX),
    ...Object.fromEntries(LOOKS.map(([k]) => [k, typeof v[k] === "string" && (!x || x.cosmetics.some(c => c.id === v[k] && c.kind === k && c.got)) ? v[k] : ""])),
    badges: (Array.isArray(v.badges) ? v.badges : []).filter(id => typeof id === "string" && (!x || x.badges.some(b => b.id === id && b.step))).slice(0, BADGE_MAX),
  };
}
const save = patch => P.keep(KEY, JSON.stringify({ ...JSON.parse(P.kept(KEY, "{}") || "{}"), ...patch }));
/* The title shown when you haven't picked one: the newest you got. */
const autoTitle = x => x.titles.filter(t => t.got).sort((a, b) => (b.t || 0) - (a.t || 0) || b.id.localeCompare(a.id))[0];

export async function pPopped(main, arg) {
  if (!S.has_data) return pConnect(main);
  const tab = (arg || "").split("/")[0];
  main.innerHTML = `<div class="sh-page pp-page"><p class="sh-dim">Loading your profile…</p></div>`;
  const [o, x] = await Promise.all([P.data.meOverview(), P.api.popped_profile(), P.data.lib().catch(() => null)]);
  if (P.route.name !== "popped") return;
  const el = $(".pp-page", main);
  OV = o;
  backdrop(el, x);
  el.innerHTML = `${card(o, x)}
    <div class="pp-bar"><nav class="sh-tabs2 pp-tabs">${TABS.map(([k, l]) => `<a href="#/popped${k ? "/" + k : ""}" class="${tab === k ? "on" : ""}">${l}</a>`).join("")}</nav>
      <span class="pp-grow"></span>${profSwitch("popped")}<button class="sh-btn ghost small" id="ppEdit">${I.edit || ""}Edit card</button></div>
    <div id="ppBody"></div>`;
  $("#ppEdit", el).onclick = () => editCard(o, x);
  const body = $("#ppBody", el);
  if (tab === "badges") return badgesTab(body, x);
  if (tab === "challenges") return questsTab(body, x);
  if (tab === "records") return recordsTab(body);
  if (tab === "timeline") return timelineTab(body, x);
  if (tab === "stats") {
    body.innerHTML = `<div id="ppXp"></div><div id="ppStats"></div>`;
    xpSections($("#ppXp", body), x);
    return pStats($("#ppStats", body), true);
  }
  overview(body, x);
}

function card(o, x) {
  const C = pprof(x);
  const title = C.title === "" ? null : C.title ? x.titles.find(t => t.id === C.title) : autoTitle(x);
  const frame = C.frame === "auto" ? x.frame : C.frame;
  const appid = C.appid || x.top[0]?.appid;
  const art = C.parts.art && appid ? P.artSrc({ appid }, "hero")[0] : "";
  const pct = Math.round(100 * x.into / Math.max(1, x.need));
  const rarest = x.rare[0];
  const sum = Math.max(1, x.tiers.reduce((n, t) => n + t.xp, 0));
  const most = x.tiers.reduce((a, t, i) => t.xp > x.tiers[a].xp ? i : a, 0);
  const looks = [C.pattern && `pat-${C.pattern}`, C.style && `fs-${C.style}`].filter(Boolean).join(" ");
  return `<section class="pp-card fr-${esc(frame)}${art ? " has-art" : ""} ${looks}" style="--p:${pct};${art ? `--art:url('${esc(art)}')` : ""}">${C.pattern ? `<i class="pp-pat"></i>` : ""}
    <div class="pp-head">
      ${o.avatar ? `<img class="pp-av" src="${esc(P.cached(o.avatar))}" alt="">` : `<span class="pp-av">${esc((o.name || "?")[0])}</span>`}
      <div class="pp-who"><h1>${esc(o.name || "You")}</h1>${title ? `<span class="pp-title">${esc(title.name)}</span>` : ""}
        <div class="pp-xpl"><span>${P.nf.format(x.xp)} XP</span><span>${P.nf.format(x.need - x.into)} to level ${x.level + 1}</span></div>
        <div class="pp-xpb"><i style="width:${pct}%"></i></div></div>
      <div class="pp-lv"><span class="pp-ring${C.ring ? ` rs-${C.ring}` : ""}">${C.ring === "r_hex" ? `<svg viewBox="0 0 100 104" aria-hidden="true"><polygon points="50,3 93,27.5 93,76.5 50,101 7,76.5 7,27.5"/></svg>` : ""}<b>${x.level}</b></span><em>Popped level</em></div>
    </div>
    ${C.parts.numbers || (C.parts.rarest && rarest) ? `<div class="pp-mid">
      ${C.parts.numbers ? C.nums.map(k => `<div class="pp-num"><b>${P.nf.format(x.numbers[k] || 0)}</b><span>${NUMBERS[k]}</span></div>`).join("") : ""}
      <span class="pp-grow"></span>
      ${C.parts.rarest && rarest ? `<a class="pp-rarest" href="#/game/${rarest.appid}" title="${esc(rarest.game)}"><i style="background-image:url('${esc(P.cached(rarest.icon))}')"></i>
        <span><b>${esc(rarest.name)}</b><em>your rarest · ${rarest.pct}%</em></span></a>` : ""}</div>` : ""}
    ${C.parts.badges && C.badges.length ? `<div class="pp-cbadges">${C.badges.map(id => x.badges.find(b => b.id === id)).filter(Boolean)
      .map(b => `<a href="#/popped/badges" title="${esc(b.name)} · ${BADGE_STEPS[b.step - 1]}">${hexBadge(b.icon, b.step, 40)}</a>`).join("")}</div>` : ""}
    ${C.parts.rarity ? `<div class="pp-rb"><div>${x.tiers.map((t, i) => t.xp ? `<i class="r${i}" style="flex:${t.xp / sum}" title="${esc(t.label)}: ${P.nf.format(t.xp)} XP"></i>` : "").join("")}</div>
      <span>XP by rarity · mostly ${TIER_NAMES[most]}</span></div>` : ""}
  </section>`;
}

let X = null, OV = null;  // The profile and Steam overview the page was drawn from.
function overview(root, x) {
  X = x;
  const C = pprof(x);
  const L = S.lib || {};
  const games = new Map((L.games || []).map(g => [g.appid, g]));
  const rareBy = new Map(x.rare.map(a => [`${a.appid}:${a.api}`, a]));
  const rare = C.rare.map(k => rareBy.get(k)).filter(Boolean);
  const perfect = C.perfect.map(id => games.get(id)).filter(g => g && P.finished(g));
  let shown = MILES_STEP;
  root.innerHTML = `<section class="sh-sec pp-shelf"><header><h2>Rarest unlocks</h2><button class="sh-link" data-pick="rare">${rare.length ? "Change" : "Pick"}</button></header>
      <div class="pp-icons">${rare.map(a => `<a href="#/game/${a.appid}" class="pp-ic" title="${esc(a.name)} · ${esc(a.game)} · ${a.pct}%"><i style="background-image:url('${esc(P.cached(a.icon))}')"></i><span>${a.pct}%</span></a>`).join("")}
        ${rare.length < RARE_MAX ? `<button class="pp-ic pp-add" data-pick="rare" aria-label="Add unlocks">+</button>` : ""}</div>
      ${rare.length ? "" : `<p class="sh-dim">Show off the unlocks you're proudest of.</p>`}</section>
    <section class="sh-sec pp-shelf"><header><h2>100% games</h2><button class="sh-link" data-pick="perfect">${perfect.length ? "Change" : "Pick"}</button></header>
      <div class="pp-covers">${perfect.map(g => `<a href="#/game/${g.appid}" class="pp-cv" title="${esc(g.name)}">${P.img(g, "cover", { alt: g.name, fallback: "built" })}</a>`).join("")}
        ${perfect.length < PERFECT_MAX ? `<button class="pp-cv pp-add" data-pick="perfect" aria-label="Add games">+</button>` : ""}</div>
      ${perfect.length ? "" : `<p class="sh-dim">Put the games you finished here.</p>`}</section>
    <section class="sh-sec pp-miles"><header><h2>Milestones</h2></header><ol class="pp-tl"></ol><button class="sh-btn ghost small" id="ppMore" hidden>Show more</button></section>`;
  const tl = $(".pp-tl", root), more = $("#ppMore", root);
  const draw = () => {
    tl.innerHTML = x.milestones.slice(0, shown).map(mile).join("") || `<li class="sh-dim">Your milestones show up here as you play.</li>`;
    more.hidden = shown >= x.milestones.length;
  };
  more.onclick = () => { shown += MILES_STEP; draw(); };
  draw();
  $$("[data-pick]", root).forEach(b => b.onclick = () => (b.dataset.pick === "rare" ? pickRare : pickPerfect)(x));
}

function mile(m) {
  const when = `<time>${P.fmtDate(m.t)}</time>`;
  if (m.kind === "level") return `<li class="pp-m lv"><span class="pp-mi pp-mring">${m.level}</span><span><b>Reached level ${m.level}</b>${m.frame ? `<em>New card frame: ${esc(m.frame)}</em>` : ""}</span>${when}</li>`;
  if (m.kind === "title") return `<li class="pp-m ti"><span class="pp-mi">${I.star || "★"}</span><span><b>New title: ${esc(m.title)}</b><em>Pick it in Edit card</em></span>${when}</li>`;
  if (m.kind === "look") return `<li class="pp-m lk"><span class="pp-mi">${I.star || "★"}</span><span><b>New card look: ${esc(m.name)}</b><em>Use it in Edit card</em></span>${when}</li>`;
  if (m.kind === "badge") {
    const b = X?.badges.find(b => b.id === m.id);
    return `<li class="pp-m bd"><a href="#/popped/badges" class="pp-mi pp-mhex">${hexBadge(b?.icon || "star", m.step + 1, 38)}</a>
      <span><b>${BADGE_STEPS[m.step]} badge: ${esc(m.name)}</b><em>${m.step === 2 && b?.title ? `New title: ${esc(b.title)}` : `+${X?.step_xp[m.step] || 0} XP`}</em></span>${when}</li>`;
  }
  if (m.kind === "perfect") return `<li class="pp-m pf"><a href="#/game/${m.appid}" class="pp-mi pp-mcv">${P.img({ appid: m.appid, name: m.name }, "header", { alt: "", fallback: "text" })}</a>
    <span><b>100% in ${esc(m.name)}</b><em>Your ${P.nth(m.nth)} perfect game</em></span>${when}</li>`;
  return `<li class="pp-m ul"><a href="#/game/${m.appid}" class="pp-mi" style="background-image:url('${esc(P.cached(m.icon))}')"></a>
    <span><b>Ultra rare: ${esc(m.name)}</b><em>${esc(m.game)} · ${m.pct}% of players</em></span>${when}</li>`;
}

/* The XP numbers, at the top of the Stats tab. */
function xpSections(root, x) {
  const maxTier = Math.max(1, ...x.tiers.map(t => t.xp));
  const maxMonth = Math.max(1, ...x.months.map(m => m.xp));
  const marks = x.reached.filter((r, i) => i < 3 || r.level % 10 === 0 || r.level === 2);
  const sec = (title, body) => `<section class="sh-sec"><header><h2>${title}</h2></header>${body}</section>`;
  root.innerHTML = `<div class="pp-xpgrid">${sec("Where your XP came from", `<div class="pp-tiers">${x.tiers.map(t => `<div class="pp-tier"><span>${esc(t.label)}</span>${pctBar(t.xp / maxTier * 100, "gold")}
        <b>${P.nf.format(t.xp)}</b><em>${P.plural(t.n, "unlock")}</em></div>`).join("")}</div>
      <div class="pp-kinds"><div><b>${P.nf.format(x.by_kind.ach)}</b><span>from achievements</span></div><div><b>${P.nf.format(x.by_kind.perfect)}</b><span>from 100%s</span></div><div><b>${P.nf.format(x.by_kind.set)}</b><span>from finished sets</span></div><div><b>${P.nf.format(x.by_kind.badge || 0)}</b><span>from badges</span></div></div>
      <p class="sh-dim pp-how">Every achievement gives XP: the rarer it is among players who started the game, the more. Hard games give ${x.rules.mult.hard}×, Brutal ones ${x.rules.mult.brutal}×.
        Finishing a set gives ${x.rules.set} XP, and a 100% gives a bonus for the size of the game. Badges give ${x.step_xp.join(" / ")} XP for bronze, silver and gold. Each level needs ${x.rules.step} XP more than the one before.</p>`)}
    ${sec("XP per month", `<div class="sh-bars pp-months">${x.months.map(m => { const d = new Date(m.y, m.m - 1, 1);
      return `<div class="sh-bc" title="${d.toLocaleDateString(undefined, { month: "long", year: "numeric" })}: ${P.nf.format(m.xp)} XP"><em>${m.xp ? P.nf.format(m.xp) : ""}</em><i style="height:${m.xp / maxMonth * 100}%"></i><span>${d.toLocaleDateString(undefined, { month: "short" })}</span></div>`; }).join("")}</div>`)}</div>
    ${sec("Most XP", `<div class="pp-top">${x.top.slice(0, 8).map((g, i) => `<a href="#/game/${g.appid}" class="pp-topg">${P.img({ appid: g.appid, name: g.name }, "header", { alt: g.name, fallback: "text" })}
      <span><em>${i + 1}</em>${esc(g.name)}</span><b>${P.nf.format(g.xp)} XP</b></a>`).join("")}</div>`)}
    ${sec("Your levels", marks.length ? `<ol class="pp-levels">${marks.map(r => `<li><span class="pp-lvl">${r.level}</span><span>Level ${r.level}</span><em>${r.t ? P.fmtDate(r.t) : "Before Steam kept dates"}</em></li>`).join("")}</ol>` : `<p class="sh-dim">Your first level is coming.</p>`)}`;
}

/* Edit card: title, frame, what's on it, the numbers and the game's art. */
function editCard(o, x) {
  const C = pprof(x);
  const got = x.titles.filter(t => t.got), locked = x.titles.filter(t => !t.got);
  const auto = autoTitle(x);
  const ov = P.overlay(`<div class="sh-dlg pp-edit"><header><h3>Edit your card</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <label class="pp-row"><span>Title</span><select class="sh-select" id="peTitle">
      <option value="auto" ${C.title === null ? "selected" : ""}>Newest${auto ? ` (${esc(auto.name)})` : ""}</option>
      ${got.map(t => `<option value="${esc(t.id)}" ${C.title === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
      <option value="" ${C.title === "" ? "selected" : ""}>No title</option></select></label>
    <details class="pp-locked"><summary>${P.plural(locked.length, "title")} still to unlock</summary><ul>${locked.map(t => `<li><b>${esc(t.name)}</b><span>${esc(t.how)}</span>${t.of ? `<em>${P.nf.format(t.have)} / ${P.nf.format(t.of)}</em>` : ""}</li>`).join("")}</ul></details>
    <div class="pp-row col"><span>Frame</span><div class="pp-frames">
      <button class="pp-fr ${C.frame === "auto" ? "on" : ""}" data-fr="auto"><i class="fr-${esc(x.frame)}"></i>Your level's</button>
      ${x.frames.map(f => `<button class="pp-fr ${C.frame === f.id ? "on" : ""}" data-fr="${f.id}" ${f.got ? "" : `disabled title="At level ${f.level}"`}><i class="fr-${f.id}"></i>${esc(f.name)}${f.got ? "" : `<em>${f.level}</em>`}</button>`).join("")}
      <button class="pp-fr ${C.frame === "theme" ? "on" : ""}" data-fr="theme"><i class="fr-theme"></i>Theme</button></div></div>
    ${LOOKS.map(([k, label]) => {
      const all = x.cosmetics.filter(c => c.kind === k);
      return `<div class="pp-row col"><span>${label}</span><div class="pp-frames">
        <button class="pp-fr ${!C[k] ? "on" : ""}" data-look="${k}" data-v="">${k === "style" ? "Plain" : k === "ring" ? "Round" : "None"}</button>
        ${all.map(c => `<button class="pp-fr ${C[k] === c.id ? "on" : ""}" data-look="${k}" data-v="${c.id}" ${c.got ? "" : `disabled title="${esc(c.how)} (${c.have} / ${c.of})"`}>${esc(c.name)}${c.got ? "" : `<em>${c.have}/${c.of}</em>`}</button>`).join("")}</div></div>`;
    }).join("")}
    <div class="pp-row col"><span>On the card</span>${PARTS.map(([k, l]) => `<label class="pp-chk"><input type="checkbox" data-part="${k}" ${C.parts[k] ? "checked" : ""}> ${l}</label>`).join("")}</div>
    <div class="pp-row"><span>Badges</span><b id="peBadges">${C.badges.length ? P.plural(C.badges.length, "badge") : "None picked"}</b><button class="sh-btn small ghost" id="peBadgePick">Pick badges</button></div>
    <div class="pp-row"><span>Numbers</span>${[0, 1, 2].map(i => `<select class="sh-select" data-num="${i}">${Object.entries(NUMBERS).map(([k, l]) => `<option value="${k}" ${C.nums[i] === k ? "selected" : ""}>${l}</option>`).join("")}</select>`).join("")}</div>
    <div class="pp-row"><span>Art from</span><b id="peGame">${esc(C.appid ? S.lib?.games?.find(g => g.appid === C.appid)?.name || "a game" : `Your most XP game${x.top[0] ? ` (${x.top[0].name})` : ""}`)}</b>
      <button class="sh-btn small ghost" id="pePick">Pick a game</button>${C.appid ? `<button class="sh-link" id="peAutoArt">Use most XP</button>` : ""}</div>
    <footer><button class="sh-link" id="peReset">Back to normal</button><button class="sh-btn" data-x>Done</button></footer></div>`);
  const redraw = () => { const c = $(".pp-card"); if (c) c.outerHTML = card(o, x); backdrop($(".pp-page"), x); };
  const apply = patch => { save(patch); redraw(); };
  $$("[data-x]", ov).forEach(b => b.onclick = () => P.closeOverlay());
  $("#peTitle", ov).onchange = e => apply({ title: e.target.value === "auto" ? null : e.target.value });
  $$(".pp-fr", ov).forEach(b => b.onclick = () => { $$(".pp-fr", ov).forEach(f => f.classList.toggle("on", f === b)); apply({ frame: b.dataset.fr }); });
  $$("[data-look]", ov).forEach(b => b.onclick = () => {
    const k = b.dataset.look;
    $$(`[data-look="${k}"]`, ov).forEach(f => f.classList.toggle("on", f === b));
    apply({ [k]: b.dataset.v });
    if (k === "backdrop" || k === "pattern") backdrop($(".pp-page"), x);
  });
  $$("[data-part]", ov).forEach(c => c.onchange = () => apply({ parts: Object.fromEntries($$("[data-part]", ov).map(i => [i.dataset.part, i.checked])) }));
  $$("[data-num]", ov).forEach(s => s.onchange = () => apply({ nums: $$("[data-num]", ov).map(i => i.value) }));
  $("#peBadgePick", ov).onclick = () => pickBadges(x, redraw);
  $("#pePick", ov).onclick = async () => {
    const appid = await P.pickGame("Whose art goes behind your card?", "", "Use it");
    if (appid) { save({ appid }); P.rerender(); }
  };
  $("#peAutoArt", ov)?.addEventListener("click", () => { save({ appid: 0 }); P.closeOverlay(); P.rerender(); });
  $("#peReset", ov).onclick = () => {
    const { rare, perfect, badges } = pprof(x);
    P.keep(KEY, JSON.stringify({ rare, perfect, badges })); P.closeOverlay(); P.rerender();
  };
}

/* Shelf pickers: tick what goes on the shelf. */
function picker(title, items, chosen, max, done) {
  const on = new Set(chosen);
  const ov = P.overlay(`<div class="sh-dlg pp-pick"><header><h3>${esc(title)}</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <input class="sh-input" id="ppQ" placeholder="Search" autocomplete="off">
    <div class="pp-pickl">${items.map(it => `<button class="pp-pi ${on.has(it.key) ? "on" : ""}" data-k="${esc(it.key)}" data-s="${esc((it.name + " " + it.sub).toLowerCase())}">${it.pic}<span><b>${esc(it.name)}</b><em>${esc(it.sub)}</em></span></button>`).join("") || `<p class="sh-dim">Nothing to pick yet.</p>`}</div>
    <footer><span class="sh-dim" id="ppN"></span><button class="sh-btn" data-x>Done</button></footer></div>`);
  const count = () => { $("#ppN", ov).textContent = `${on.size} of ${max} picked`; };
  count();
  $$(".pp-pi", ov).forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (on.has(k)) on.delete(k);
    else if (on.size >= max) return P.toast(`There's room for ${max}. Take one off first.`);
    else on.add(k);
    b.classList.toggle("on", on.has(k));
    count();
  });
  $("#ppQ", ov).oninput = e => { const q = e.target.value.trim().toLowerCase(); $$(".pp-pi", ov).forEach(b => b.hidden = !!q && !b.dataset.s.includes(q)); };
  $$("[data-x]", ov).forEach(b => b.onclick = () => { P.closeOverlay(); done([...on].filter(k => chosen.includes(k)).concat([...on].filter(k => !chosen.includes(k)))); });
  $("#ppQ", ov).focus();
}
function pickRare(x) {
  const items = x.rare.map(a => ({ key: `${a.appid}:${a.api}`, name: a.name, sub: `${a.game} · ${a.pct}%`, pic: `<i class="pp-pic" style="background-image:url('${esc(P.cached(a.icon))}')"></i>` }));
  picker("Your rarest unlocks", items, pprof(x).rare, RARE_MAX, rare => { save({ rare }); P.rerender(); });
}
async function pickPerfect(x) {
  const L = await P.data.lib().catch(() => null);
  const games = (L?.games || []).filter(g => g.done).sort((a, b) => (b.completed_at || 0) - (a.completed_at || 0) || a.name.localeCompare(b.name));
  const items = games.map(g => ({ key: String(g.appid), name: g.name, sub: `${g.total_ach} achievements`, pic: `<span class="pp-pic cv">${P.img(g, "cover", { alt: "", fallback: "built" })}</span>` }));
  picker("Your 100% games", items, pprof(x).perfect.map(String), PERFECT_MAX, ids => { save({ perfect: ids.map(Number) }); P.rerender(); });
}

/* The Badges tab: every badge by group, with your step and how far the next one is. */
function badgesTab(root, x) {
  let show = P.kept("shelf.badgeShow", "all");
  const earned = x.badges.filter(b => b.step).length, steps = x.badges.reduce((n, b) => n + b.step, 0);
  const draw = () => {
    const keep = b => show === "all" || (show === "got" ? b.step : b.step < 3);
    root.innerHTML = `<div class="pp-bhead"><span><b>${earned}</b> of ${x.badges.length} badges · ${steps} of ${x.badges.length * 3} steps · ${P.nf.format(x.by_kind.badge || 0)} XP</span><span class="pp-grow"></span>
      <div class="pp-chips">${[["all", "All"], ["got", "Earned"], ["next", "Still to get"]].map(([k, l]) => `<button class="${show === k ? "on" : ""}" data-show="${k}">${l}</button>`).join("")}</div>
      <button class="sh-btn ghost small" id="ppBPick">Pick for your card</button></div>
      ${x.badge_groups.map(g => {
        const all = x.badges.filter(b => b.group === g.id), list = all.filter(keep);
        return list.length ? `<section class="sh-sec"><header><h2>${esc(g.name)}</h2><span class="sh-count">${all.filter(b => b.step).length} / ${all.length}</span></header>
          <div class="pp-badges">${list.map(tile).join("")}</div></section>` : "";
      }).join("") || `<p class="sh-dim">Nothing here yet.</p>`}`;
    $$("[data-show]", root).forEach(c => c.onclick = () => { show = c.dataset.show; P.keep("shelf.badgeShow", show); draw(); });
    $$("[data-badge]", root).forEach(t => t.onclick = () => badgeInfo(x, x.badges.find(b => b.id === t.dataset.badge)));
    $("#ppBPick", root).onclick = () => pickBadges(x, () => { const c = $(".pp-card"); if (c && OV) c.outerHTML = card(OV, x); });
  };
  draw();
}

function tile(b) {
  const secret = b.secret && !b.step;
  const next = b.steps[Math.min(b.step, 2)];
  const pct = b.step === 3 ? 100 : Math.min(100, b.have / Math.max(1, next) * 100);
  return `<button class="pp-bt ${b.step ? "got" : ""} ${secret ? "sec" : ""}" data-badge="${esc(b.id)}">${hexBadge(b.icon, b.step, 64)}
    <b>${esc(b.name)}</b>
    <em>${secret ? "Not found yet" : b.step === 3 ? "Gold" : `${P.nf.format(Math.min(b.have, next))} / ${P.nf.format(next)}`}</em>
    ${secret || b.step === 3 ? "" : `<i class="pp-btbar"><i style="width:${pct}%"></i></i>`}</button>`;
}

function badgeInfo(x, b) {
  if (!b) return;
  const secret = b.secret && !b.step;
  const ov = P.overlay(`<div class="sh-dlg pp-binfo"><header><h3>${esc(b.name)}</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <div class="pp-bitop">${hexBadge(b.icon, b.step, 96)}<div><p>${esc(b.how)}</p>${secret ? "" : `<p class="sh-dim">You have ${P.nf.format(b.have)}.${b.title ? ` Gold gives the title <b>${esc(b.title)}</b>.` : ""}</p>`}</div></div>
    ${secret ? "" : `<ol class="pp-bsteps">${BADGE_STEPS.map((n, i) => `<li class="${i < b.step ? "got" : ""}">${hexBadge(b.icon, i < b.step ? i + 1 : 0, 34)}<span><b>${n}</b><em>${P.nf.format(b.steps[i])} · ${x.step_xp[i]} XP</em></span>
      <time>${i < b.step ? (b.times[i] ? P.fmtDate(b.times[i]) : "") : ""}</time></li>`).join("")}</ol>`}
    <footer><span></span><button class="sh-btn" data-x>Done</button></footer></div>`);
  $$("[data-x]", ov).forEach(c => c.onclick = () => P.closeOverlay());
}

function pickBadges(x, done) {
  const items = x.badges.filter(b => b.step).sort((a, b) => b.step - a.step || a.name.localeCompare(b.name))
    .map(b => ({ key: b.id, name: b.name, sub: BADGE_STEPS[b.step - 1], pic: hexBadge(b.icon, b.step, 34) }));
  picker("Badges on your card", items, pprof(x).badges, BADGE_MAX, keys => { save({ badges: keys }); done(); });
}

/* The page backdrop you picked (Spotlight, Soft gradient, your pattern, or the card's art blurred). */
function backdrop(el, x) {
  if (!el) return;
  const C = pprof(x);
  el.classList.remove(...[...el.classList].filter(c => c.startsWith("bd-") || c.startsWith("pat-")));
  el.style.removeProperty("--art");
  if (!C.backdrop) return;
  el.classList.add(`bd-${C.backdrop}`);
  if (C.backdrop === "b_pattern") el.classList.add(`pat-${C.pattern || "p_hex"}`);
  if (C.backdrop === "b_art") {
    const appid = C.appid || x.top[0]?.appid;
    const art = appid ? P.artSrc({ appid }, "hero")[0] : "";
    if (art) el.style.setProperty("--art", `url('${art}')`);
  }
}
