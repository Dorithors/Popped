/* Shelf: Steam sales, Next Fest and themed fests (the calendar, Home and Wishlist). */
import { evWhen } from "./dialogs.js";
import { I } from "./shared.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

const KIND = { season: "Steam sale", next: "Free demos of upcoming games", fest: "Themed fest" };
const live = e => e.start * 1000 <= Date.now() && e.end * 1000 > Date.now();
export const saleOver = e => e.end * 1000 <= Date.now();
/* A bell on a sale that's already on rings 2 days before the end. */
const canRing = e => e.bell || e.end - (live(e) ? 2 * 86400 : 0) > Date.now() / 1000;
const bellHint = e => e.bell ? "You get a reminder. Click to turn it off." : live(e) ? "Remind me 2 days before it ends" : "Remind me when it starts";

async function ring(e, done) {
  const on = !e.bell, r = await P.api.sale_bell(e.id, on).catch(() => null);
  if (!r?.ok) { P.toast(r?.message || "Something went wrong when saving the reminder."); return; }
  e.bell = on;
  const off = on && (S.settings.quiet || S.settings.alerts?.bells === "off");
  P.toast(!on ? "Reminder off" : off ? "Saved, but these notifications are off in Settings › Alerts" : live(e) ? "You get a reminder 2 days before it ends" : "You get a reminder when it starts");
  done?.();
}

/* One row with its bell. */
export const saleRow = e => `<div class="sh-sale-r"><button class="sh-upc-r" data-sale="${esc(e.id)}"><i class="sh-upc-i ${e.kind === "fest" ? "fest" : "sale"}">${I.event}</i><div><b>${esc(e.name)}</b><span>${esc(live(e) ? evWhen(e) : `${P.fcWhen(e.start)} to ${P.fcWhen(e.end)}`)}</span></div></button>
  ${canRing(e) ? `<button class="sh-ico ${e.bell ? "on" : ""}" data-bell="${esc(e.id)}" aria-pressed="${!!e.bell}" title="${bellHint(e)}">${I.bell}</button>` : ""}</div>`;
export function wireSales(root, items, wished, redraw) {
  const of = id => items.find(e => e.id === id);
  $$("[data-sale]", root).forEach(b => b.onclick = ev => { ev.stopPropagation(); openSale(of(b.dataset.sale), wished, redraw); });
  $$("[data-bell]", root).forEach(b => b.onclick = () => ring(of(b.dataset.bell), redraw));
}

function openSale(e, wished, redraw) {
  const at = t => new Date(t * 1000).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const on = live(e), season = e.kind === "season";
  const go = !on ? "" : season ? `<a class="sh-btn" href="#/store/list/specials">Special offers</a><a class="sh-btn ghost" href="#/wishlist">Your wishlist</a>`
    : e.kind === "next" ? `<a class="sh-btn" href="#/store/list/demos">Demos</a>` : `<a class="sh-btn ghost" href="steam://store">Open the store in Steam</a>`;
  const ov = P.overlay(`<div class="sh-dlg"><h3>${esc(e.name)}</h3>
    <div class="sh-dim">${KIND[e.kind]}${e.about ? `. ${esc(e.about)}` : ""}</div>
    <div class="sh-sale-d"><span>Starts</span><b>${esc(at(e.start))}</b><span>Ends</span><b>${esc(at(e.end))}</b></div>
    ${on && season && wished ? `<div>${P.plural(wished, "game")} on your wishlist ${wished === 1 ? "is" : "are"} on sale.</div>` : ""}
    <div class="sh-goal-acts">${go}<span class="sh-sp"></span>
      ${canRing(e) ? `<button class="sh-btn ghost" id="saBell">${I.bell}<span>${e.bell ? "Turn the reminder off" : on ? "Remind me before it ends" : "Remind me"}</span></button>` : ""}
      <button class="sh-btn ghost" id="saClose">Close</button></div></div>`, "sh-goal-ov");
  $("#saClose", ov).onclick = () => P.closeOverlay();
  if ($("#saBell", ov)) $("#saBell", ov).onclick = () => ring(e, () => { P.closeOverlay(); redraw?.(); });
}

/* The line at the top of the wishlist: the sale that's on, or one within a month. */
export async function drawWishSale(el, wished) {
  if (!el) return;
  const r = await P.data.steamSales().catch(() => null);
  const e = (r?.items || []).find(x => x.kind === "season" && !saleOver(x) && x.start - Date.now() / 1000 < 30 * 86400);
  if (!e || !el.isConnected) return;
  const days = (e.start - Date.now() / 1000) / 86400;
  el.innerHTML = `${I.event}<span>${live(e) ? `<b>${esc(e.name)}</b> until ${esc(P.fcWhen(e.end))}: ${wished ? `${P.plural(wished, "game")} on your wishlist ${wished === 1 ? "is" : "are"} on sale` : "nothing on your wishlist is on sale"}`
    : `<b>${esc(e.name)}</b> starts ${days <= 1 ? "within a day" : `in ${P.plural(Math.round(days), "day")}`}`}.</span> <a class="sh-link" href="#/calendar">Calendar</a>`;
  el.hidden = false;
}
