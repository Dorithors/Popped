/* Couch: Wishlist. Big rows, the ones on sale first when you sort that way. */
import { pConnect } from "../shelf/pages/connect.js";
import { priceBox, deckBadge } from "../shelf/pages/store.js";
import { drawWishSale } from "../shelf/sales.js";
import { diffTag, I, menu } from "../shelf/shared.js";
import { bigRow } from "./store.js";
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;

const SORTS = { diff: ["Easiest achievements", (a, b) => (b.diff_pct ?? b.rarest_pct ?? -1) - (a.diff_pct ?? a.rarest_pct ?? -1)], discount: ["Biggest discount", (a, b) => b.discount - a.discount],
  reviews: ["Best reviewed", (a, b) => ((b.reviews || {}).pct ?? -1) - ((a.reviews || {}).pct ?? -1)], c100: ["Quickest to 100%", (a, b) => (a.c100_h ?? 1e9) - (b.c100_h ?? 1e9)], name: ["Name", (a, b) => a.name.localeCompare(b.name)] };
let open = null;

export async function cWishlist(main) {
  if (!S.has_data) return pConnect(main);
  let w = await P.data.wishlist(), sale = P.kept("shelf.wishSale") === "1", sort = P.kept("shelf.wishSort", "diff");
  if (!Object.hasOwn(SORTS, sort)) sort = "diff";
  const draw = () => {
    const timed = w.items.some(i => i.c100_h != null), by = sort === "c100" && !timed ? "diff" : sort;
    const items = w.items.filter(i => !sale || i.discount > 0).sort(SORTS[by][1]);
    main.innerHTML = `<div class="cx-list cx-wish"><header><h1>${P.plural(items.length, "game")}</h1><div class="cx-ftags">${sale ? "<span>On sale only</span>" : ""}</div>
        <span class="cx-dimt sm">${w.error ? esc(w.error) : w.running ? "Checking prices…" : w.refreshed_at ? "Checked " + P.ago(w.refreshed_at) : ""}</span>
        <button class="cx-filt" title="Sort, on sale only and refresh">${P.padOn() ? P.padGlyph("y") : ""}${SORTS[by][0]}</button></header>
      <div class="sh-wsale" id="cxWSale" hidden></div>
      <div class="cx-bigs">${items.map(i => bigRow(i, `<span class="f">${i.total_ach ? `<span>${I.trophy}${P.plural(i.total_ach, "achievement")}</span>${diffTag(i)}` : ""}${i.c100_h != null ? `<span>${P.fmtH(i.c100_h)} to 100%</span>` : ""}</span><span class="d">${deckBadge(i)}</span>${priceBox(i, "lg")}`)).join("")}</div>
      ${items.length ? "" : `<p class="cx-dimt">${sale && w.items.length ? "Nothing on your wishlist is on sale right now." : w.refreshed_at ? "No wishlisted games found." : "Load your wishlist to see which games have easy achievements and which are on sale."}</p>
        <button class="sh-btn" id="cxWGo">${sale && w.items.length ? "Show all games" : "Load wishlist"}</button>`}</div>`;
    drawWishSale($("#cxWSale", main), w.items.filter(i => i.discount > 0).length);
    $(".cx-filt", main).onclick = e => open(e.currentTarget);
    const go = $("#cxWGo", main); if (go) go.onclick = sale && w.items.length ? onlySale : refresh;
  };
  const top = () => { main.scrollTop = 0; draw(); };
  const onlySale = () => { sale = !sale; P.keep("shelf.wishSale", sale ? "1" : "0"); top(); };
  const refresh = async () => { await P.api.refresh_wishlist(); w.running = true; draw(); wait(); };
  const wait = async () => {
    const st = await P.api.status(); if (st.wishlist.running) return setTimeout(wait, 1200);
    w = await P.data.wishlist(); if (main.isConnected && P.route.name === "wishlist") draw();
  };
  const mine = btn => menu(btn, [{ header: "Sort by" }, ...Object.entries(SORTS).filter(([k]) => k !== "c100" || w.items.some(i => i.c100_h != null)).map(([k, [l]]) => ({ label: l, checked: sort === k, on: () => { sort = k; P.keep("shelf.wishSort", k); top(); } })),
    { sep: true }, { label: "On sale only", checked: sale, on: onlySale }, { sep: true }, { label: "Refresh prices", on: refresh }], { align: "right" });
  open = mine; main._back = () => { open = mine; };
  draw(); if (w.running) wait();
}
/* Y on the Wishlist. */
export const wishFilter = () => { const b = $("main .cx-wish .cx-filt"); if (b) open?.(b); };
