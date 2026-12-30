/* Couch: a look for the TV and a controller, inspired by Steam's Big Picture.
   Home, Library, the game page, the store, the wishlist, friends and profiles are its own. The other pages are Shelf's in Couch's frame (pages.js). */
import { PAGES as SHELF, newMain, openWanted, sounds } from "../shelf/routes.js";
import { stopMedia } from "../shelf/pages/store.js";
import { closeMenu } from "../shelf/shared.js";
import { mount, setArt, setPage } from "./frame.js";
import { cHome } from "./home.js";
import { cLibrary } from "./library.js";
import { cGame } from "./game.js";
import { cSettings } from "./settings.js";
import { cApp, cStore } from "./store.js";
import { cWishlist } from "./wishlist.js";
import { cFriends } from "./friends.js";
import { cFriend, cMe, cPlayer, cPopped } from "./profile.js";
import { FRAMED } from "./pages.js";
import { PAD } from "./pad.js";
import "./launch.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

const PAGES = { ...SHELF, ...FRAMED, home: cHome, library: cLibrary, game: cGame, settings: cSettings, store: cStore, app: cApp, wishlist: cWishlist, friends: cFriends, friend: cFriend, player: cPlayer, me: cMe, popped: cPopped };
const TITLES = { library: "Library", store: "Store", app: "Store", wishlist: "Wishlist", friends: "Friends", friend: "Friends", player: "Friends", me: "Profile", popped: "Profile", backlog: "Backlog",
  calendar: "Calendar", retro: "Retro", downloads: "Downloads", settings: "Settings", challenges: "Challenges", coop: "Co-op finder", next: "What should I hunt next?", recommended: "Recommended", guide: "Guide", guides: "Your guides", read: "Guide", connect: "Connect" };

/* How pages change: opening something zooms into it, going back zooms out, and a page from the menu
   comes up from below. The old page stays until the new one is there, then moves away over it. */
const DEEP = ["game", "app", "friend", "player", "read", "guide"];
const still = matchMedia("(prefers-reduced-motion: reduce)");
let ghost = null;
function arrive(main, route, was) {
  const kind = P.nav.kind;
  ghost?.remove(); ghost = null;
  main.classList.remove("cx-go", "cx-into", "cx-back", "cx-up");   // Left from a page you went through quickly.
  if (P.lowRes || still.matches || !kind || kind === "same") { main.scrollTop = 0; return () => {}; }
  const how = kind === "back" ? "cx-back" : DEEP.includes(route.name) ? "cx-into" : "cx-up";
  const old = was.nodes;
  old.forEach(x => x.classList?.add("cx-old"));
  main.scrollTop = was.scroll;
  main.style.setProperty("--mid", innerHeight * .4 + "px");
  main.classList.add("cx-go", how);
  const gone = () => {
    if (!old.length || main.contains(old[0])) return;
    seen.disconnect();
    const el = ghost = document.createElement("div"), r = was.box;
    el.className = "sh-main cx-ghost " + how; el.inert = true;
    el.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--mid:${was.scroll + innerHeight * .4}px`;
    // A copy without ids: pages look whether they're still in the document to know you left.
    el.append(...old.filter(x => !x.isConnected).map(x => x.cloneNode(true)));
    $$("iframe, video, audio", el).forEach(x => x.remove());
    $$("[id]", el).forEach(x => x.removeAttribute("id"));
    main.after(el);
    el.scrollTop = was.scroll;
    setTimeout(() => { el.remove(); if (ghost === el) ghost = null; }, 320);
  };
  const seen = new MutationObserver(gone);
  seen.observe(main, { childList: true });
  return () => setTimeout(() => { seen.disconnect(); main.classList.remove("cx-go", how); old.forEach(x => x.classList?.remove("cx-old")); }, 500);
}

async function render(route, kept) {
  closeMenu(); stopMedia();
  const name = PAGES[route.name] ? route.name : "home";
  const old = $("#shMain"), was = { nodes: [...old.childNodes], scroll: old.scrollTop, box: old.getBoundingClientRect() };
  const main = newMain(kept), arrived = arrive(main, route, was);
  setPage(TITLES[name] || "", ["home", "game"].includes(name) && P.state.has_data);
  $(".cx").dataset.page = name;
  if (name !== "home") setArt(null);
  if (kept) {
    kept.nodes.forEach(n => n.classList?.remove("cx-old"));
    main.replaceChildren(...kept.nodes);
    main.scrollTop = kept.scroll;
    main.style.setProperty("--mid", kept.scroll + innerHeight * .4 + "px");
    $$("video[autoplay][loop]", main).forEach(v => v.play().catch(() => {}));
    main._back?.();
  } else {
    main._back = main._leave = null;
    const top = new MutationObserver(() => { top.disconnect(); main.scrollTop = 0; });   // Up only once the new page is there.
    top.observe(main, { childList: true });
    try { await PAGES[name](main, route.arg); } catch (e) { arrived(); throw e; } finally { top.disconnect(); }
  }
  arrived();
  await openWanted(route);
}
const save = () => { const main = $("#shMain"); return { main, nodes: [...main.childNodes], scroll: main.scrollTop }; };
const pageSearch = () => $("#shSQ") || $("#cxFrQ");
const gameKey = what => {
  const { name, arg } = P.route;
  if (name !== "game" && name !== "app") return;
  if (what === "play") ($("#shPlay") || $('.sh-buy-b .sh-play[href^="steam://rungameid"], .sh-buy-b .sh-play[href^="steam://install"]'))?.click();
  else if (what === "track") { const b = $("#shTrack"); if (b) P.actions.track(+b.dataset.appid, !b.classList.contains("st-tracking"), b.dataset.name); }
  else if (what === "store") P.go("app/" + parseInt(arg));
};
P.registerLook({ id: "couch", mount, render, sounds, save, restore: render, pageSearch, gameKey, pad: PAD });
