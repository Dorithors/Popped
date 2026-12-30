/* Couch's launch screen: when you start a game its art fills the screen, with your controller,
   the layout Steam uses and what's happening. Esc or B closes only the screen, not the launch. */
const P = window.Popped, S = P.state, $ = P.$;

const NAMES = { xbox: "Xbox controller", ps: "PlayStation controller", nintendo: "Switch controller" };
const WHO = { official: "This game will use the <b>Official Layout</b>", template: "This game will use a <b>Template Layout</b>", community: "This game will use a <b>Community Layout</b>" };

P.launchScreen = true;
const seen = new Set();   // Every launch shows the screen once.
let el = null, now = 0, back = null, timer = 0;
const still = () => P.lowRes || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function closeLaunch() {
  if (!el) return;
  clearTimeout(timer);
  const old = el, root = $(".cx"); el = null; now = 0;
  root.classList.remove("launching");
  root.style.removeProperty("--fall");
  if (still()) old.remove(); else { old.classList.add("out"); setTimeout(() => old.remove(), 420); }
  if (back?.isConnected) back.focus({ preventScroll: true });
  back = null; P.padSoon();
}
function open(appid) {
  closeLaunch();
  const root = $(".cx"), g = S.lib?.games.find(x => x.appid === appid) || { appid, name: "" };
  const hero = P.route.name === "game" && parseInt(P.route.arg) === appid ? $("#shMain .cx-hero") : null;
  now = appid;
  back = document.activeElement; back?.blur?.();   // Enter must not reach the button behind the screen.
  el = document.createElement("div");
  el.className = "cx-launch"; el.setAttribute("role", "status");
  el.innerHTML = `<div class="cx-la">${P.img(g, "hero", { fallback: "header", alt: "" })}</div>
    <div class="cx-lc"><div class="cx-lt"><div class="cx-logo">${P.img(g, "logo", { fallback: "text", alt: g.name })}</div><hr></div>
      <div class="cx-lpad" hidden><div class="v"></div><p></p><p class="s"></p></div>
      <div class="cx-lb"><hr><div class="cx-ls"><i></i><span>Starting launch…</span></div></div></div>
    <div class="cx-lend" aria-hidden="true">${P.CUP}<i></i></div>`;
  // The game page's art grows down to fill the screen, and pushes the page out below it.
  const edge = hero && (hero.parentElement.querySelector(".cx-play") || hero).getBoundingClientRect(), full = innerHeight - 46;
  const from = edge ? Math.max(0, Math.min(full, edge.top + (edge.height > 200 ? edge.height : 0) - 12)) : 0;
  if (from > 80) { el.classList.add("grow"); el.style.setProperty("--from", from + "px"); root.style.setProperty("--fall", full - from + "px"); }
  root.append(el); root.classList.add("launching");
  P.padSoon();
  if (P.padOn()) showPad(el, appid, P.padKind());
}
/* The controller comes in once the logo has landed, and pushes the logo up and the status down.
   Its picture and video are Steam's own, read from your Steam folder (padlayout.py). */
async function showPad(mine, appid, kind) {
  const landed = new Promise(r => setTimeout(r, still() ? 0 : 800));
  const how = await P.api.launch_layout(appid, kind).catch(() => null);
  if (!how) return;
  const box = $(".cx-lpad", mine), [a, b] = box.querySelectorAll("p"), art = $(".v", box);
  if (WHO[how.who]) { a.innerHTML = WHO[how.who] + (how.name ? ":" : ""); b.textContent = how.name || ""; }
  else a.textContent = NAMES[how.pad.slice(0, 2)] || NAMES[how.pad] || NAMES.xbox;
  const url = name => `${P.artBase}/padart/${name}`;
  const picture = () => { const img = new Image(); img.alt = ""; img.onerror = () => art.remove(); img.src = url(how.pad); art.replaceChildren(img); };
  if (!P.artBase) art.remove();
  else if (still()) picture();
  else {
    const v = document.createElement("video");
    v.muted = v.loop = v.autoplay = v.playsInline = true; v.onerror = picture;
    v.src = url(/^keyboard/i.test(how.name || "") ? "mouse" : "move");
    art.append(v);
  }
  await landed;
  if (mine !== el) return;
  box.hidden = false;
  mine.style.setProperty("--ph", box.offsetHeight + "px");
  mine.classList.add("open");
}
P.on("play", () => {
  const all = P.launching();
  for (const id of seen) if (!all.includes(id) && id !== now) seen.delete(id);
  const next = all.find(id => !seen.has(id));
  if (next) { seen.add(next); if (!document.hidden) open(next); return; }
  if (!now || all.includes(now)) return;
  seen.delete(now);
  if (P.playState(now) !== "running") return closeLaunch();   // It didn't start.
  // The game runs, but its window can take a while. It covers Popped by itself.
  el.classList.add("on");
  $(".cx-ls span", el).textContent = "The game is running";
  clearTimeout(timer); timer = setTimeout(closeLaunch, S.full ? 12000 : 4000);
});
addEventListener("blur", () => { if (el?.classList.contains("on")) closeLaunch(); });
P.on("nav", closeLaunch);
document.addEventListener("keydown", e => {
  if (!el || document.querySelector(".pc-overlay, .pc-vid, .sh-menu, .cx-side, .cx-quick")) return;
  if (e.key === "Escape") closeLaunch(); else if (!["Enter", " "].includes(e.key)) return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);
