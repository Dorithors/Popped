/* Trading cards: the game page section and the extras on your profile's Badges tab. */
import { I, inSteam } from "./shared.js";
const P = window.Popped;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = P.esc;

const ago = t => {
  const m = Math.round((Date.now() / 1000 - t) / 60);
  return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} hrs ago` : `${Math.round(m / 1440)} days ago`;
};
const PRIVACY = "https://steamcommunity.com/my/edit/settings";

/* Money in the style of a sample price from Steam, like "0,05€" or "$0.05". */
function money(cents, sample) {
  if (!sample) return "";
  const comma = /\d,\d{2}(?!\d)/.test(sample);
  const n = (cents / 100).toFixed(2);
  return sample.replace(/\d[\d.,\s]*\d|\d/, comma ? n.replace(".", ",") : n);
}

function invNote(r) {
  if (r.inv === "private") return `<p class="sh-crd-note">Your Steam inventory is private, so Popped can't see which cards you have. <a class="sh-link" href="${esc(inSteam(PRIVACY))}">Privacy settings in Steam ${I.ext}</a></p>`;
  if (r.inv === "error") return `<p class="sh-crd-note">${esc(r.inv_error || "Steam didn't answer.")}</p>`;
  return "";
}

/* The game page's Trading cards panel. el is hidden until there are cards. */
export async function drawGameCards(el, g) {
  if (!el || !g.cards) return;
  const here = () => el.isConnected && +P.route.arg === g.appid;
  const r = await P.api.game_cards(g.appid).catch(() => null);
  if (!r || !here() || !r.cards.length) return;
  el.hidden = false;
  const lvl = r.level, next = Math.min(r.max, lvl + 1);
  let line;
  if (r.inv !== "ok") line = lvl ? `Badge level ${lvl} of ${r.max}` : `${r.n} cards in the set`;
  else if (lvl >= r.max) line = `Badge at its highest level${r.foil_level ? ", and the foil badge" : ""}`;
  else if (r.sets > 0) line = `You have a full set: enough for the level ${next} badge`;
  else line = `${r.have} of ${r.n} cards${lvl ? ` · badge level ${lvl}` : ""} · ${P.plural(r.missing, "more card")} for level ${next}`;
  el.innerHTML = `<header><h3>Trading cards</h3><span class="sh-count">(${r.n})</span><a class="sh-link" href="${esc(inSteam(r.url))}" title="Craft the badge in Steam">Badge ${I.ext}</a></header>
    <p class="sh-crd-line ${r.sets > 0 && lvl < r.max ? "full" : ""}">${esc(line)}</p>
    <div class="sh-crd-grid">${r.cards.map(c => `<div class="sh-crd ${r.inv === "ok" && !c.have ? "miss" : ""}" title="${esc(c.name)}">
        ${c.image ? `<img src="${esc(P.cached(c.image))}" alt="" loading="lazy">` : `<i>${I.trophy}</i>`}
        ${c.have > 1 ? `<b>×${c.have}</b>` : ""}${c.foil ? `<em title="Foil">Foil</em>` : ""}
        <span>${esc(c.name)}</span><small data-price="${esc(c.name)}"></small></div>`).join("")}</div>
    ${invNote(r)}
    <div class="sh-crd-foot"><span id="shCrdTot"></span>${r.inv === "ok" && r.inv_at ? `<span title="Steam limits how often Popped can look">Cards checked ${ago(r.inv_at)}</span>` : ""}</div>`;
  // Prices from the Steam Market, once a day per game.
  const pr = await P.api.card_prices(g.appid).catch(() => null);
  if (!here()) return;
  const prices = pr?.prices || {};
  const sample = Object.values(prices).find(x => x.text)?.text;
  let missing = 0, known = 0;
  $$("[data-price]", el).forEach(s => {
    const p = prices[s.dataset.price];
    if (p?.text) { s.textContent = p.text; known++; }
    const c = r.cards.find(x => x.name === s.dataset.price);
    if (p && c && r.inv === "ok" && !c.have) missing += p.cents || 0;
  });
  const tot = $("#shCrdTot", el);
  if (pr?.error && !known) tot.textContent = "No prices: the Steam Market is busy. Try again later.";
  else if (known && r.inv === "ok" && r.missing && lvl < r.max) tot.textContent = `About ${money(missing, sample)} for the missing cards on the Steam Market`;
  else if (known) tot.textContent = "Prices from the Steam Market";
}

/* The extras on top of your profile's Badges tab: level, closest to a badge, games with cards but no badge. */
export async function drawBadgeExtras(el, badges, onChange) {
  if (!el) return;
  const xpToNext = badges.xp_to_next;
  const lvlUp = xpToNext != null ? Math.max(1, Math.ceil(xpToNext / 100)) : null;
  const head = badges.level != null ? `<div class="sh-bx-lvl"><b>Level ${badges.level}</b>
    ${xpToNext != null ? `<span>${P.nf.format(xpToNext)} XP to level ${badges.level + 1}. Every badge level adds 100 XP, so that's about ${P.plural(lvlUp, "badge level")}.</span>` : ""}</div>` : "";
  el.innerHTML = head + `<div class="sh-dim small">Looking at your cards…</div>`;
  const r = await P.api.cards_overview().catch(() => null);
  if (!el.isConnected) return;
  if (!r || r.error) { el.innerHTML = head + `<div class="sh-dim small">${esc(r?.error || "Something went wrong when reading your cards.")}</div>`; return; }
  const row = x => `<a class="sh-bx-r" href="#/game/${x.appid}">${P.img({ appid: x.appid, name: x.name }, "icon", { cls: "sh-bx-i", fallback: "letter" })}
    <span><b>${esc(x.name)}</b><small>${x.kinds ? `${x.kinds}${x.n ? ` of ${x.n}` : ""} cards` : ""}${x.level ? `${x.kinds ? " · " : ""}badge level ${x.level}` : ""}</small></span>
    ${x.missing != null ? `<em class="${x.missing === 0 ? "full" : ""}">${x.missing === 0 ? "Full set" : `${x.missing} to go`}</em>` : ""}</a>`;
  const close = r.close || [], none = r.nobadge || [];
  el.innerHTML = head + `
    ${r.inv === "private" ? `<p class="sh-crd-note">Your Steam inventory is private, so Popped can't see your cards. <a class="sh-link" href="${esc(inSteam(PRIVACY))}">Privacy settings in Steam ${I.ext}</a></p>` : ""}
    ${r.inv === "error" ? `<p class="sh-crd-note">${esc(r.inv_error)}</p>` : ""}
    <div class="sh-bx-cols">
      ${close.length ? `<section><h4>Closest to a badge</h4>${close.slice(0, 10).map(row).join("")}${r.filling ? `<p class="sh-dim small">Popped is still looking up some card sets.</p>` : ""}</section>` : ""}
      ${none.length ? `<section><h4>Cards but no badge yet <span class="sh-count">(${none.length})</span></h4>${none.slice(0, 10).map(row).join("")}</section>` : ""}
    </div>
    <div class="sh-crd-foot">${r.inv === "ok" ? `<span>${P.plural(r.total, "card")} in your inventory · checked ${ago(r.inv_at)}</span>` : ""}
      <span class="sh-dim">Card drops left need a Steam sign-in, so they're only in Steam.</span></div>`;
  onChange?.();
}
