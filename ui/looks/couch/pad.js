/* Couch with a controller. The buttons do what they do in Steam's Big Picture (core/pad.js does the moving). */
import { gameOf } from "../shelf/pad.js";
import { playItem } from "../shelf/menus.js";
import { statusItems } from "../shelf/backlog.js";
import { menu } from "../shelf/shared.js";
import { quickPanel, sideMenu } from "./frame.js";
import { firstOfTab, homeBack } from "./home.js";
import { libFilter } from "./library.js";
import { gameMenu } from "./game.js";
import { settingsBack, settingsGo } from "./settings.js";
import { storeFilter, storeGo, storeHasFilter } from "./store.js";
import { wishFilter } from "./wishlist.js";
import { friendsBack, friendsFilter, friendsGo } from "./friends.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

const has = (el, sel) => !!el?.closest(sel);
export const PAD = {
  extra: ".sh-ach[data-ach], .rt-ach, .sh-review-t.more",
  moves: ".sh-bl-card, .sh-plan-r",
  first: () => firstOfTab() || $("#shMain .cx-tile.sel") || $("#shPlay") || $("#shDqNext") || $("#shMain :is(.cx-cov, .cx-ban, .cx-app .sh-buy-b a, .cx-caps > a, .cx-cats > a, .cx-bigs > a, .cx-frow.on)") || $("#shMain .cx-pnav ~ * :is(a, button, .sh-ach[data-ach]):not([hidden] *)") || $("#shMain .sh-settings nav a.on") || $("#shMain .cx-fit :is(.sh-bl-card, .sh-dlr-b a, #coList :is(a, button), .sh-tile, .sh-cov, .sh-gdl-row, .sh-nx-chips button, .sh-ch-row, #rtSt, .rd-toc button)"),
  tabs: () => $$("main .cx-tabs [data-t]").length ? $$("main .cx-tabs [data-t]") : [...(document.querySelector("main .sh-tabs2, main .sp-tabs")?.querySelectorAll("button, a") || [])].filter(b => b.offsetWidth),
  play: el => { const g = gameOf(el); if (g && !g.retro) playItem(g).on(); },
  status: el => { if (P.route.name === "library") return libFilter(); if (storeHasFilter()) return storeFilter(); if (P.route.name === "wishlist") return wishFilter(); if (P.route.name === "friends") return friendsFilter(); const g = gameOf(el); if (g) menu(el, statusItems(g)); },
  menu: el => { if (P.route.name === "game") gameMenu(el); },
  view: sideMenu, home: sideMenu, homeA: () => quickPanel(),
  go: (dir, el) => P.route.name === "settings" ? settingsGo(dir, el) : P.route.name === "store" ? storeGo(dir, el) : P.route.name === "friends" ? friendsGo(dir, el) : null,
  back: () => P.route.name === "home" ? homeBack() : P.route.name === "friends" ? friendsBack() : P.route.name === "settings" && settingsBack(),
  hints: el => {
    const g = gameOf(el);
    const hasMenu = P.route.name === "game" || has(el, "[data-appid], a[href^='#/game/'], a[href^='#/app/'], a[href^='#/friend/']");
    return [g && !g.retro && ["x", playItem(g).label.replace("…", "")], P.route.name === "library" || P.route.name === "wishlist" || storeHasFilter() ? ["y", "Filter and sort"] : P.route.name === "friends" ? ["y", "Sort and more"] : g && ["y", "Status"], hasMenu && ["menu", "Options"], el.matches(PAD.moves) && ["ls", "Move"]].filter(Boolean);
  },
  /* The menu at the left, then the buttons in Steam's order with A at the end. */
  bar: (list, open) => {
    const order = ["ls", "menu", "y", "x", "b", "a"], at = h => { const i = order.indexOf(h[0]); return i < 0 ? 0 : i + 1; };
    return [...(open ? [] : [["home", "Menu"]]), ...[...list].sort((a, b) => at(a) - at(b))];
  },
};
