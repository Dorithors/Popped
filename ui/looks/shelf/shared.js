/* Shelf: glyphs and small builders every page uses. */
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const sv = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const I = {
  bell: sv('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
  edit: sv('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>'),
  eye: sv('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  home: sv('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'),
  search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  filter: sv('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'),
  star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/></svg>`,
  starO: sv('<path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/>'),
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.6v14.8a1 1 0 0 0 1.5.85l12-7.4a1 1 0 0 0 0-1.7l-12-7.4A1 1 0 0 0 7 4.6z"/></svg>`,
  refresh: sv('<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/>'),
  gear: sv('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  down: sv('<path d="m6 9 6 6 6-6"/>'),
  right: sv('<path d="m9 6 6 6-6 6"/>'),
  left: sv('<path d="m15 6-6 6 6 6"/>'),
  ext: sv('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  x: sv('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  dice: sv('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/>'),
  more: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`,
  trophy: sv('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  stack: sv('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  lock: sv('<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  leaf: sv('<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19 13 11"/>'),
  streak: sv('<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.2 1.6.9 2.6 1.8 3.1C11 9 11 6 12 3z"/>'),
  missable: sv('<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>'),
  online: sv('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  grind: sv('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  difficulty: sv('<path d="M4 20 10 8l4 6 2-3 4 9z"/>'),
  eyeOff: sv('<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12 12 0 0 1-3 4.2M6.2 6.2A12.4 12.4 0 0 0 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 4.3-1"/>'),
  look: sv('<rect x="3" y="4" width="18" height="14"/><path d="M3 9h18M9 9v9"/>'),
  download: sv('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  clock: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  flag: sv('<path d="M5 21V4h11l-1.5 4L16 12H5"/>'),
  danger: sv('<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>'),
  grip: sv('<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/>'),
  pin: sv('<path d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/>'),
  note: sv('<path d="M5 3h10l4 4v14H5z"/><path d="M9 11h6M9 15h6"/>'),
  check: sv('<path d="m5 12 5 5 9-10"/>'),
  seasonal: sv('<path d="M12 2v20M4.9 6l14.2 12M4.9 18 19.1 6M9 3l3 2 3-2M9 21l3-2 3 2"/>'),
  cal: sv('<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  event: sv('<path d="M4 4h16v6H4zM6 10v10M18 10v10M4 14h16"/>'),
  friends: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>'),
};

/* A Play button that follows its game: Launching, Stop. Call P.paintPlay after drawing it. */
export const playData = g => `data-playapp="${g.appid}" data-playname="${esc(g.name)}"`;
export const pctBar = (pct, cls = "") => `<div class="sh-pbar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
/* Rarity: r1 (common) to r4 (rarest), and a bar in the tier's colour. */
export const rarCls = pct => {
  const t = P.rarityTier(pct), all = P.rarityTiers(), n = all.findIndex(x => x.name === t?.name);
  return n < 0 ? "" : n === 0 ? "r1" : "r" + Math.max(2, 5 - all.length + n);
};
export const rarBar = pct => P.ownRarity() && pct != null ? pctBar(pct).replace('style="', `style="background:${P.rarityTier(pct).color};`) : pctBar(pct, rarCls(pct));
export const diffTag = g => `<span class="sh-diff d-${g.diff}" title="${esc(g.own_diff === g.diff ? "Your own difficulty" : P.diffHint(g.diff))}">${P.DIFF[g.diff] || "Unknown"}</span>`
  + (g.ultra_left && !g.own_diff && !["brutal", "done", "maxed"].includes(g.diff) ? `<span class="sh-ultra" title="Achievements left that fewer than ${P.state.settings.diff?.hard ?? 1}% of the players who started have unlocked">+${g.ultra_left} ultra rare</span>` : "")
  + dangerTag(g);
/* Achievements that can't be unlocked any more (Steam Hunters): a 100% isn't possible. */
export const unobLeft = g => g.done ? 0 : g.unobtainable_left ?? g.sh?.unobtainable ?? 0;
export const dangerTag = g => {
  const n = unobLeft(g);
  return n ? `<span class="sh-danger" title="${n === 1 ? "1 achievement can't" : `${n} achievements can't`} be unlocked any more, so a 100% isn't possible (Steam Hunters)">${I.danger}</span>` : "";
};
export const flagTags = g => Object.entries(g.flags_left || {}).map(([k, n]) =>
  `<span class="sh-flag" title="${esc(P.FLAG_HINT[k] || "")}">${I[k] || ""}${P.FLAGS[k] || k} <b>${n}</b></span>`).join("");
export const timeLeft = g => g.done ? "Complete" : g.maxed ? "Maxed out" : g.est_left_h == null ? "No estimate" : `${P.fmtH(g.est_left_h)} left`;
/* Tall cover. Progress, time left and difficulty show on hover. */
export function cover(g) {
  return `<a class="sh-cov ${g.done ? "is-done" : ""} ${g.installed === false ? "not-inst" : ""}" href="#/game/${g.appid}" data-appid="${g.appid}" title="${esc(g.name)}">
    <div class="sh-cov-art">${P.img(g, "cover", { fallback: "built", alt: g.name })}
      ${g.tracked ? `<span class="sh-cov-pin" title="Tracking">${I.star}</span>` : ""}
      ${g.done ? `<span class="sh-cov-done" title="Perfect">${I.trophy}</span>` : ""}
      ${g.score ? `<span class="sh-cov-score" title="Your score: ${g.score}/10">${g.score}</span>` : ""}
      <i class="sh-cov-sheen"></i>
      <div class="sh-cov-hover"><b>${esc(g.name)}</b>${g.total_ach ? `${pctBar(g.pct, g.done ? "gold" : "")}
        <span>${g.unlocked}/${g.total_ach} · ${Math.floor(g.pct)}%</span>${g.done || g.est_left_h != null ? `<span>${timeLeft(g)}</span>` : ""}${g.done ? "" : diffTag(g)}` : `<span>No achievements · ${P.hrs(g.playtime_h)} played</span>`}
        ${g.installed ? `<span class="sh-cov-inst">${I.download}Installed${g.size ? " · " + P.bytes(g.size) : ""}</span>` : ""}
        ${(g.tags || []).length ? `<span class="sh-cov-tags">${P.gameTags(g).slice(0, 3).map(t => `<span class="sh-utag c-${esc(t.color)}">${esc(t.name)}</span>`).join("")}</span>` : ""}</div></div></a>`;
}
/* Popover menu under a button. */
export let openMenu = null;
export function menu(btn, items, { cls = "", align = "left", at = null, onClose = null } = {}) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "sh-menu " + cls;
  m.innerHTML = typeof items === "string" ? items : items.map((it, i) => it.sep ? `<hr>` : it.header ? `<div class="sh-menu-h">${esc(it.header)}</div>`
    : `<button data-i="${i}" class="${it.checked != null ? "ck" : ""} ${it.checked ? "on" : ""}">${it.checked != null ? `<i>${it.checked ? I.check : ""}</i>` : ""}${esc(it.label)}${it.hint ? `<span>${esc(it.hint)}</span>` : ""}</button>`).join("");
  document.body.appendChild(m);
  const r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y - 4 } : btn.getBoundingClientRect();   // at: where you right-clicked.
  m.style.top = Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 4) + "px";
  m.style.left = (align === "right" ? Math.max(8, r.right - m.offsetWidth) : Math.min(innerWidth - m.offsetWidth - 8, r.left)) + "px";
  if (typeof items !== "string") $$("button[data-i]", m).forEach(b => b.onclick = e => {
    e.stopPropagation(); const it = items[+b.dataset.i]; it.on?.();
    if (it.checked != null && it.keepOpen) { it.checked = !it.checked; b.classList.toggle("on", it.checked); b.firstChild.innerHTML = it.checked ? I.check : ""; }
    else closeMenu();
  });
  openMenu = { m, btn, onClose };
  setTimeout(() => document.addEventListener("mousedown", outside), 0);
  return m;
}
function outside(e) { if (openMenu && !openMenu.m.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenu(); }
export function closeMenu() {
  if (!openMenu) return;
  const was = openMenu;
  if (was.btn.closest?.(".sh-tmenu")) was.btn.classList.remove("on");
  was.m.remove(); openMenu = null; document.removeEventListener("mousedown", outside);
  was.onClose?.();
}
document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
export const DECK_PLAY = `<svg class="sh-deck" viewBox="0 0 24 24" aria-label="Steam Deck Playable"><circle cx="12" cy="12" r="10" fill="#d8b14a"/><path d="M12 10.5v6M12 7.2v.1" fill="none" stroke="#1b2129" stroke-width="2.6" stroke-linecap="round"/></svg>`;
export const DECK_ICON = `<svg class="sh-deck" viewBox="0 0 24 24" aria-label="Steam Deck Verified"><circle cx="12" cy="12" r="10" fill="#59bf40"/><path d="m7.5 12.3 3 3 6-6.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const revClass = r => !r ? "" : r.score >= 7 ? "pos" : r.score === 6 ? "mpos" : r.score === 5 ? "mixed" : r.score >= 1 ? "neg" : "";
/* 3D tilt for covers. */
export function tilt(root) {
  root.addEventListener("mousemove", e => {
    const art = e.target.closest(".sh-cov-art"); if (!art || P.lowRes) return;
    const r = art.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    art.style.transform = `perspective(700px) rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 16).toFixed(2)}deg) scale(1.06)`;
    art.style.setProperty("--gx", `${(x + .5) * 100}%`); art.style.setProperty("--gy", `${(y + .5) * 100}%`);
  });
  root.addEventListener("mouseout", e => {
    const art = e.target.closest(".sh-cov-art"); if (art && !art.contains(e.relatedTarget)) art.style.transform = "";
  });
}
export const inSteam = url => "steam://openurl/" + url;
export const spoiler = a => a.hidden && !a.achieved && S.settings.hide_spoilers !== false;

export const av = (f, size = "") => `<span class="sh-av ${size}" style="${f.avatar ? `background-image:url('${esc(P.cached(f.avatar))}')` : ""}">${f.avatar ? "" : esc((f.name || "?")[0])}</span>`;
export const stateCls = f => f.state === "ingame" ? "ingame" : f.state === "offline" ? "off" : "on";
export const vsBar = (lab, a, b, fmt = v => v, max) => {
  const m = max || Math.max(a, b, 1);
  return `<div class="sh-vs"><label>${lab}</label><div class="sh-vs-r"><span>${fmt(a)}</span><div class="sh-vs-b them"><i style="width:${a / m * 100}%"></i></div></div>
    <div class="sh-vs-r you"><span>${fmt(b)}</span><div class="sh-vs-b"><i style="width:${b / m * 100}%"></i></div></div></div>`;
};

/* The level ring colour changes every 10 levels. */
const LVL_COLORS = ["#9b9b9b", "#c02942", "#d95b43", "#fecc23", "#467a3c", "#4e8ddb", "#7652c9", "#c252c9", "#542437", "#997c52"];
export const lvlColor = l => LVL_COLORS[Math.floor((l % 100) / 10)];
export const ME_TABS = [["", "Overview"], ["badges", "Badges"], ["history", "Achievement history"], ["year", "Year in review"], ["sessions", "Play sessions"], ["screenshots", "Screenshots"]];
