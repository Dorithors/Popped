/* Couch: Settings. The sections at the left, their rows at the right, each with its own scrolling.
   With a controller a section opens as soon as you're on it, right goes into it and B comes back out. */
import { pSettings } from "../shelf/pages/settings.js";
const P = window.Popped, $ = P.$, $$ = P.$$;

const sel = () => document.querySelector(".pad-sel");
const inSet = el => el?.closest(".sh-set");
/* The first thing you can change in this section. */
const firstRow = () => [...document.querySelectorAll(".sh-set :is(input, select, button, textarea, a[href])")].find(e => !e.disabled && (e.closest("label") || e).getBoundingClientRect().width > 1);

let wait = 0, at = "", tops = {};
export async function cSettings(main, arg) {
  const old = $(".sh-settings nav", main), navTop = old?.scrollTop, id = String(arg || "");
  await pSettings(main, arg);
  const nav = $(".sh-settings nav", main), set = $(".sh-set", main), on = $("a.on", nav);
  if (navTop != null) nav.scrollTop = navTop; else on?.scrollIntoView({ block: "center" });
  if (at === id && old) set.scrollTop = tops[id] || 0;   // The same section, drawn again.
  at = id;
  set.addEventListener("scroll", () => { tops[id] = set.scrollTop; }, { passive: true });
  // The address changes without a step in the history: B leaves Settings, however many sections you saw.
  $$("a", nav).forEach(a => a.onclick = e => { e.preventDefault(); if (a.classList.contains("on")) { if (P.padOn()) P.padSelect(firstRow()); } else open(a); });
  main._back = () => { $("a.on", nav)?.scrollIntoView({ block: "center" }); set.scrollTop = tops[id] || 0; };
}
async function open(a) {
  const main = $("#shMain"), path = a.getAttribute("href").replace("#/", "");
  if (!main.contains(a)) return;
  P.moveRoute(path); tops = {};
  await cSettings(main, path.replace("settings/", ""));
  if (P.padOn()) P.padSelect($(".sh-settings nav a.on", main));
}
P.on("padsel", el => {
  clearTimeout(wait);
  if (P.route.name === "settings" && el.matches(".sh-settings nav a:not(.on)")) wait = setTimeout(() => open(el), 160);
});
export function settingsGo(dir, el) {
  if (dir === "right" && el.closest(".sh-settings nav")) return firstRow();
  if (dir === "left" && inSet(el)) {   // The most left thing in a row goes back to the sections.
    const row = el.closest(".sh-srow"), x = (el.closest("label") || el).getBoundingClientRect().left;
    const before = row && [...row.querySelectorAll("input, select, button, textarea, a[href]")].some(e => e !== el && !e.disabled && (e.closest("label") || e).getBoundingClientRect().right <= x + 2 && (e.closest("label") || e).getBoundingClientRect().width > 1);
    if (!before && el.type !== "range") return $(".sh-settings nav a.on");
  }
  return null;
}
export function settingsBack() {
  const on = $(".sh-settings nav a.on");
  if (!on || !inSet(sel())) return false;
  P.padSelect(on); return true;
}
