/* Shelf: a look inspired by the Steam library. Registers the look and routes pages. */
import { newMain, openWanted, PAGES, sounds } from "./routes.js";
import { editing } from "./pages/home.js";
import { stopMedia } from "./pages/store.js";
import { customizeSide, customizeTabs, drawMe, drawSide, drawStreak, markSide, markTabs, mount, sideChanged, sideDirty } from "./frame.js";
import { closeMenu } from "./shared.js";
import { PAD } from "./pad.js";
import { TOUR } from "./tour.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

async function render(route, kept) {
  closeMenu();
  stopMedia();
  chrome(route);
  const main = newMain(kept);
  drawMe();
  if (route.name === "library" || route.name === "game") {
    if (sideDirty || !$("#shList").childElementCount) await drawSide(); else markSide();
  }
  if (kept) {                       // Back or Forward: restore the page.
    main.replaceChildren(...kept.nodes);
    main.scrollTop = kept.scroll;
    // Restart looping backgrounds.
    $$("video[autoplay][loop]", main).forEach(v => v.play().catch(() => {}));
  } else {
    main.scrollTop = 0;
    await (PAGES[route.name] || PAGES.home)(main, route.arg);
    if (route.name === "home") P.emit("homeDrawn");
  }
  drawStreak();
  await openWanted(route);
}
/* Tabs and sidebar for a page. */
function chrome(route) {
  // The game list shows on Library and game pages only.
  const inLib = route.name === "library" || route.name === "game";
  $(".sh").classList.toggle("noside", !inLib);
  markTabs(route.name);
  $(".sh-homebtn").classList.toggle("on", route.name === "library");
  $("#shMe")?.classList.toggle("on", route.name === "me");
}
/* Page cache for Back and Forward. */
const savePage = () => { if (editing) return null; const main = $("#shMain"); return { main, nodes: [...main.childNodes], scroll: main.scrollTop }; };
const restorePage = (route, kept) => render(route, kept);
const snapshot = () => editing ? "" : $("#shMain")?.innerHTML || "";
/* The "/" key: this page's own search box. */
const pageSearch = () => $("#shLQ") || $("#shSQ") || (!$(".sh").classList.contains("noside") ? $("#shQ") : null);
const showSnapshot = html => { chrome({ name: "home" }); $("#shMain").innerHTML = html; drawMe(); };
P.on("refreshed", () => { drawMe(); sideChanged(); });

/* Keys for the game you're looking at. */
const gameKey = what => {
  const { name, arg } = P.route;
  if (name !== "game" && name !== "app") return;
  if (what === "play") ($("#shPlay") || $('.sh-buy-b .sh-play[href^="steam://rungameid"], .sh-buy-b .sh-play[href^="steam://install"]'))?.click();
  else if (what === "track") {   // Playing, or no status.
    const b = $("#shTrack"); if (b) P.actions.track(+b.dataset.appid, !b.classList.contains("st-tracking"), b.dataset.name);
  }
  else if (what === "store") P.go("app/" + parseInt(arg));
};
P.registerLook({ id: "shelf", mount, render, sounds, save: savePage, restore: restorePage, snapshot, showSnapshot, pageSearch, gameKey, tour: TOUR, pad: PAD,
  customize: what => setTimeout(async () => { if (what === "tabs") return customizeTabs(); P.go("library"); for (let i = 0; i < 40 && !$("#shGrid"); i++) await new Promise(r => setTimeout(r, 50)); customizeSide(); }, 0) });
