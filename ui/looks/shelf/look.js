/* Shelf: a look inspired by the Steam library. Registers the look and routes pages. */
import { openAch } from "./dialogs.js";
import { pCoop } from "./pages/coop.js";
import { customizeSide, customizeTabs, drawMe, drawSide, drawStreak, markSide, markTabs, mount, sideChanged, sideDirty } from "./frame.js";
import { pCalendar } from "./pages/calendar.js";
import { pBacklog } from "./pages/backlog.js";
import { pRecommend } from "./pages/recommend.js";
import { pGuide } from "./pages/guide.js";
import { pChallenges } from "./pages/challenges.js";
import { pConnect } from "./pages/connect.js";
import { pDownloads } from "./pages/downloads.js";
import { pFriend, pFriends, pPlayer } from "./pages/friends.js";
import { pGame } from "./pages/game.js";
import { editing, pHome } from "./pages/home.js";
import { pLibrary } from "./pages/library.js";
import { pMe } from "./pages/me.js";
import { pNext } from "./pages/next.js";
import { pRetro } from "./pages/retro.js";
import { pRead } from "./pages/read.js";
import { pSettings } from "./pages/settings.js";
import { pPopped } from "./pages/popped.js";
import { pApp, pStore, stopMedia } from "./pages/store.js";
import { pWishlist } from "./pages/wishlist.js";
import { closeMenu } from "./shared.js";
import { PAD } from "./pad.js";
import { TOUR } from "./tour.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

const PAGES = { retro: pRetro, coop: pCoop, guide: pGuide, guides: pGuide, recommended: pRecommend, backlog: pBacklog, challenges: pChallenges, calendar: pCalendar, player: pPlayer, next: pNext, me: pMe, friend: pFriend, read: pRead, store: pStore, app: pApp, home: pHome, library: pLibrary, wishlist: pWishlist, popped: pPopped, stats: main => { location.replace("#/popped/stats"); main.innerHTML = ""; }, friends: pFriends, settings: pSettings, game: pGame, connect: pConnect, downloads: pDownloads };
/* Every visit gets its own <main>. A page that finishes loading after you left still has the old one,
   so it can't draw over the page you're on: its first try stops it. */
function leave(old) {
  const stop = () => { throw Object.assign(new Error("You left this page before it was loaded."), { name: "PageLeft" }); };
  Object.defineProperty(old, "innerHTML", { configurable: true, set: stop });
  old.insertAdjacentHTML = old.replaceChildren = old.append = stop;
}
function newMain(kept) {
  const old = $("#shMain"), main = kept?.main || old.cloneNode(false);
  if (main === old) return main;
  if (kept) for (const k of ["innerHTML", "insertAdjacentHTML", "replaceChildren", "append"]) delete main[k];
  else main.append(...old.childNodes);   // What you see until the new page is there.
  old.replaceWith(main);
  leave(old);
  return main;
}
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
    await (PAGES[route.name] || pHome)(main, route.arg);
    if (route.name === "home") P.emit("homeDrawn");
  }
  drawStreak();
  // Opens an achievement panel asked for by Home.
  const want = sessionStorage.getItem("popped.openAch");
  if (want && route.name === "game" && want.startsWith(route.arg + ":")) {
    sessionStorage.removeItem("popped.openAch");
    const g = await P.data.game(+route.arg);
    if (g && P.route.name === "game") openAch(g, want.slice(route.arg.length + 1));
  }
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

/* Menu sounds. */
const sounds = {
  select: [[1400, 0, .03, "triangle", .035]],
  page: [[620, 0, .07, "sine", .035], [930, .035, .1, "sine", .03]],
  back: [[930, 0, .06, "sine", .03], [620, .035, .09, "sine", .035]],
  open: [[520, 0, .09, "triangle", .03], [780, .045, .13, "sine", .03]],
  close: [[780, 0, .06, "triangle", .025], [520, .04, .1, "sine", .03]],
  on: [[880, 0, .04, "triangle", .035], [1320, .04, .07, "triangle", .03]],
  off: [[1320, 0, .04, "triangle", .03], [880, .04, .07, "triangle", .035]],
};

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
