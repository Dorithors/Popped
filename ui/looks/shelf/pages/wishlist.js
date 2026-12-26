/* Shelf: Wishlist. */
import { pConnect } from "./connect.js";
import { drawWishSale } from "../sales.js";
import { DECK_ICON, DECK_PLAY, diffTag, I, revClass } from "../shared.js";
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;

let WF = { sale: P.kept("shelf.wishSale") === "1", sort: P.kept("shelf.wishSort", "diff") };
function wishRow(i) {
  const r = i.reviews;
  return `<a class="sh-rel sh-wrow2" href="#/app/${i.appid}" title="${esc(i.name)}">
    <div class="sh-rel-img">${P.img(i, "header", { alt: i.name, fallback: "built" })}</div>
    <div class="sh-rel-t"><b>${esc(i.name)}</b>
      <span class="sh-rel-tags">${(i.tags && i.tags.length ? i.tags : i.genres).slice(0, 3).map(esc).join(" · ")}</span>
      <span class="sh-rel-rev ${revClass(r)}">${r ? `${esc(r.label)}${r.score ? ` <em>(${P.nf.format(r.count)})</em>` : ""}` : ""}</span></div>
    <div class="sh-wfacts"><span title="Achievements">${I.trophy}${i.total_ach}</span>${i.c100_h != null ? `<span title="Time to 100% (your own)">${I.grind}${P.fmtH(i.c100_h)}</span>` : ""}${diffTag(i)}</div>
    <div class="sh-rel-deck">${i.deck === "verified" ? `<span class="sh-deckb v" title="Steam Deck Verified">${DECK_ICON}Verified</span>`
      : i.deck === "playable" ? `<span class="sh-deckb p" title="Steam Deck Playable">${DECK_PLAY}Playable</span>` : ""}</div>
    <div class="sh-price sm">${i.discount ? `<span class="sh-disc">-${i.discount}%</span><div><s>${esc(i.price_initial)}</s><b>${esc(i.price)}</b></div>`
      : i.price ? `<div><b>${esc(i.price)}</b></div>` : ""}</div></a>`;
}
export async function pWishlist(main) {
  if (!S.has_data) return pConnect(main);
  let w = await P.data.wishlist();
  const draw = () => {
    // Only when a game has a time to 100%.
    const timed = w.items.some(i => i.c100_h != null);
    if (WF.sort === "c100" && !timed) WF.sort = "diff";
    const srt = { c100: (a, b) => (a.c100_h ?? 1e9) - (b.c100_h ?? 1e9), discount: (a, b) => b.discount - a.discount,
      diff: (a, b) => (b.diff_pct ?? b.rarest_pct ?? -1) - (a.diff_pct ?? a.rarest_pct ?? -1), name: (a, b) => a.name.localeCompare(b.name),
      reviews: (a, b) => ((b.reviews || {}).pct ?? -1) - ((a.reviews || {}).pct ?? -1) }[WF.sort];
    const items = w.items.filter(i => !WF.sale || i.discount > 0).sort(srt);
    const sale = items.filter(i => i.discount > 0), full = items.filter(i => !i.discount);
    const group = (label, list) => list.length ? `<div class="sh-rel-day">${label} <em>(${list.length})</em></div>${list.map(wishRow).join("")}` : "";
    main.innerHTML = `<div class="sh-page sh-wishpage">
      <div class="sh-lib-head"><h2>Wishlist <span class="sh-count">(${items.length})</span></h2>
        <div class="sh-chips"><button id="shWSale" class="${WF.sale ? "on" : ""}">${WF.sale ? I.check : ""}On sale only</button></div>
        <button class="sh-ico" id="shWRef" title="${w.running ? "Checking wishlist…" : "Refresh wishlist and prices"}" ${w.running ? "disabled" : ""}>${I.refresh}</button>
        <span class="sh-dim small">${w.running ? "Checking wishlist…" : w.refreshed_at ? "Checked " + P.ago(w.refreshed_at) : ""}</span>${w.error ? `<span class="sh-sync-err">${esc(w.error)}</span>` : ""}
        <label class="sh-sortby">Sort by <select class="sh-select" id="shWSort">${[...(timed ? [["c100", "Quickest to 100%"]] : []), ["diff", "Easiest achievements"], ["discount", "Biggest discount"], ["reviews", "Best reviewed"], ["name", "Name"]].map(([v, l]) => `<option value="${v}" ${WF.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="sh-wsale" id="shWSaleL" hidden></div>
      <div class="sh-wish2">${items.length ? group("On sale", sale) + group("Full price", full)
        : `<div class="sh-empty">${w.refreshed_at ? "No wishlisted games found." : "Load your wishlist to see which games have easy achievements and which are on sale."}</div>`}</div></div>`;
    drawWishSale($("#shWSaleL"), w.items.filter(i => i.discount > 0).length);
    $("#shWSale").onclick = () => { WF.sale = !WF.sale; P.keep("shelf.wishSale", WF.sale ? "1" : "0"); draw(); };
    $("#shWSort").onchange = e => { WF.sort = e.target.value; P.keep("shelf.wishSort", WF.sort); draw(); };
    $("#shWRef").onclick = async () => { await P.api.refresh_wishlist(); w.running = true; draw(); wait(); };
  };
  const wait = async () => {
    const st = await P.api.status(); if (st.wishlist.running) return setTimeout(wait, 1200);
    w = await P.data.wishlist(); if (P.route.name === "wishlist") draw();
  };
  draw(); if (w.running) wait();
}
