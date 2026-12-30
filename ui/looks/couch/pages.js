/* Couch: the pages that Shelf builds (backlog, calendar, challenges...), in Couch's own frame:
   the title is at the top of the screen, tabs under it, and everything bigger. The sizes are in look.css (.cx-fit). */
import { PAGES } from "../shelf/routes.js";
import { bumpers } from "./home.js";
import { setPage } from "./frame.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

/* tabs: the buttons that become Couch's tabs. extra: what else changes once the page is there. */
const frame = (name, { tabs, extra } = {}) => async (main, arg) => {
  // Some pages draw themselves again (their refresh button), so this happens for every new one.
  let ready = false, last = null;
  const dress = () => {
    const page = $(".sh-page, .sh-dlpage", main); if (!page) return;
    page.classList.add("cx-fit");
    if (!ready || page === last) return;
    last = page; finish(page, main);
  };
  new MutationObserver(dress).observe(main, { childList: true });
  await PAGES[name](main, arg);
  if (!main.isConnected) return;
  ready = true; dress();

  function finish(page, main) {
    const list = tabs ? $$(tabs, page) : [];
    if (list.length) {
      const old = list[0].parentNode, bar = document.createElement("header");
      bar.className = "cx-snav"; bar.innerHTML = `<nav class="cx-tabs pad-skip"><i class="lb"></i><i class="rb"></i></nav>`;
      list.forEach((b, i) => { b.dataset.t = i; $(".rb", bar).before(b); b.addEventListener("click", () => { main.scrollTop = 0; }); });
      old.hidden = true; main.prepend(bar); bumpers($(".cx-tabs", bar));
    }
    extra?.(page, main);
  }
};
/* The game's name at the top, also when you come back to the page. */
const named = sel => (page, main) => {
  const h = $(sel, page); if (!h) return;
  const title = () => setPage(h.textContent, false);
  title(); main._back = title;
};
const LINKS = [["next", "What should I hunt next?"], ["recommended", "Recommended"], ["guides", "Your guides"]];

export const FRAMED = {
  downloads: frame("downloads"), calendar: frame("calendar"), challenges: frame("challenges"), connect: frame("connect"), read: frame("read"), guides: frame("guides"), next: frame("next"),
  backlog: frame("backlog", { extra: page => $("#shSpin", page)?.insertAdjacentHTML("beforebegin", LINKS.map(([to, l]) => `<a class="sh-btn ghost" href="#/${to}">${l}</a>`).join("")) }),
  coop: frame("coop", { tabs: "[data-view]" }),
  recommended: frame("recommended", { tabs: "[data-tab]" }),
  retro: frame("retro", { tabs: "[data-show]", extra: named(".rt-info h1") }),
  guide: frame("guide", { extra: named(".sh-gdp-head a:last-child") }),
};
