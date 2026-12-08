/* Popped web demo (GitHub Pages): the "backend" for ui/ when there's no Python.
 *
 * web/build.py recorded the demo backend's answers into demo-data.json. This file answers the UI's
 * api calls from that recording. The demo is read-only: anything that would change data shows a
 * message instead. Live Steam features aren't recorded (the pages say they're in the Windows app).
 * Dates are moved forward by the days since the recording, so "today" stays today.
 */
(() => {
  "use strict";
  const GET = "https://github.com/Dorithors/Popped/releases/latest";
  const READONLY = "This web demo is read-only. Get Popped for Windows to change things.";
  const APP_ONLY = "That needs Popped for Windows (this is a web demo).";
  const DAY = 86400;

  // live Steam features: harmless empty answers (pages show a note in the web demo)
  const LIVE = {
    store_front: () => ({}), store_search: () => ({ items: [] }), store_app: () => null, store_browse: () => ({ items: [] }),
    store_reviews: () => ({ items: [] }), store_app_extras: () => ({}), store_app_friends: () => [], read_community: () => ({ error: APP_ONLY }),
    home_feed: () => ({ items: [], groups: [] }), releases: () => ({ released: [], upcoming: [] }), game_extras: () => ({ news: [], guides: [], threads: [] }),
    videos: () => ({ items: [], need_key: false }), ach_search: () => ({ guides: [], threads: [] }), community_profile: () => null,
    player_profile: () => ({ error: APP_ONLY }), resolve_profile: () => ({ error: APP_ONLY }), find_maps: () => ({ links: [], name: "" }),
    companion_state: () => ({}),
  };
  // quiet no-ops: background calls the page makes by itself
  const QUIET = new Set(["log_client_error", "_notifications", "update_check", "update_notes_seen"]);

  const norm = args => {
    const a = [...args];
    const empty = v => v == null || v === false || v === "" || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === "object" && v && !Array.isArray(v) && !Object.keys(v).length);
    while (a.length && empty(a[a.length - 1])) a.pop();
    return a;
  };
  const key = (name, args) => name + ":" + JSON.stringify(norm(args));
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));

  // move recorded times forward: unix seconds within 20 years before / 1 year after the recording,
  // and YYYY-MM-DD dates (deadlines, calendar days)
  function shiftAll(data) {
    const rec = data.recorded_at, days = Math.max(0, Math.floor((Date.now() / 1000 - rec) / DAY)), d = days * DAY;
    if (!days) return;
    const lo = rec - 20 * 365 * DAY, hi = rec + 365 * DAY;
    const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/;
    const shiftDate = s => { const m = isoDay.exec(s); if (!m) return s; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]) + days * DAY * 1000; return new Date(t).toISOString().slice(0, 10); };
    const walk = v => {
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = walk(v[i]); return v; }
      if (v && typeof v === "object") {
        for (const k of Object.keys(v)) {
          const nv = walk(v[k]), nk = isoDay.test(k) ? shiftDate(k) : k;
          if (nk !== k) delete v[k];
          v[nk] = nv;
        }
        return v;
      }
      if (typeof v === "number" && v > lo && v < hi) return v + d;
      if (typeof v === "string" && isoDay.test(v)) return shiftDate(v);
      return v;
    };
    walk(data.calls);
  }

  let calls = null;
  const loaded = fetch("demo-data.json").then(r => r.json()).then(d => { shiftAll(d); calls = d.calls; });

  const ym = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
  function history(q = "", appid = null, month = "", offset = 0) {
    const all = (calls._history_all || {}).items || [];
    q = String(q || "").trim().toLowerCase();
    const sel = all.filter(u => (!appid || u.appid === +appid) && (!month || ym(u.t) === month)
      && (!q || u.name.toLowerCase().includes(q) || u.game.toLowerCase().includes(q) || (u.desc || "").toLowerCase().includes(q)));
    const months = {}; all.forEach(u => { const m = ym(u.t); months[m] = (months[m] || 0) + 1; });
    return { ...(calls._history_all || {}), items: sel.slice(+offset || 0, (+offset || 0) + 60), total: sel.length, all: all.length, offset: +offset || 0,
      months: Object.entries(months).sort((a, b) => a[0] < b[0] ? 1 : -1) };
  }

  const toast = msg => {
    const P = window.Popped;
    if (!P?.toast) return console.info(msg);
    P.toast(msg, { web: true });
    P._webMute = Date.now() + 2500;   // the page's own success message for that action would be untrue
  };
  function popup(style, tier) {
    const p = calls[key("preview_notification", [style, tier])] || calls[key("preview_notification", [style])] || calls[key("preview_notification", ["steam"])];
    if (p) window.Popped?.showPopupInPage?.(clone(p));
    return clone(p);
  }

  async function call(name, args) {
    await loaded;
    if (name in LIVE) return LIVE[name](...args);
    if (QUIET.has(name)) return name === "_notifications" ? [] : null;
    if (name === "me_history") return history(...args);
    if (name === "preview_notification") return popup(...args);
    if (name === "open_url") {
      const url = String(args[0] || "");
      if (/^https:\/\//i.test(url)) window.open(url, "_blank", "noopener");
      else toast(APP_ONLY);
      return null;
    }
    const k = key(name, args);
    if (k in calls) return clone(calls[k]);
    if (key(name, []) in calls && ["status", "home", "library", "stats", "bootstrap"].includes(name)) return clone(calls[key(name, [])]);
    if (name === "game") return null;   // not in the demo: the page shows the store note
    // anything else would change something, or needs Windows
    toast(/^(launch|companion|win|open_|show_file|report_|update_|set_startup|make_shortcuts|copy_png|save_share|discord_test|test_alert|use_steam_sound|set_sound|set_app_icon|switch_account)/.test(name) ? APP_ONLY : READONLY);
    console.info(`[web demo] not recorded: ${k}`);
    return { ok: false, error: READONLY, message: READONLY };
  }
  window.POPPED_WEB = { call };

  /* a small bar: what this is, the download, and every popup style to try */
  const STYLES = [["steam", "Steam", ["normal", "rare", "complete"]], ["ps5", "PS5", ["bronze", "silver", "gold", "platinum"]],
    ["ps4", "PS4", ["bronze", "silver", "gold", "platinum"]], ["ps3", "PS3", ["bronze", "silver", "gold", "platinum"]],
    ["xseries", "Xbox Series", ["normal", "rare", "complete"]], ["xone", "Xbox One", ["normal", "rare", "complete"]], ["x360", "Xbox 360", ["normal", "rare", "complete"]]];
  const TIER = { normal: "Normal", rare: "Rare", complete: "Complete", bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };
  function bar() {
    if (sessionStorage.getItem("popped.webbar") === "0") return;
    const el = document.createElement("div");
    el.className = "pc-webbar";
    el.innerHTML = `<span><b>Popped web demo</b> · made-up games, read-only</span>
      <button class="pc-webbar-pop" title="Try the achievement popups">Try a popup ▾</button>
      <a href="${GET}" target="_blank" rel="noopener">Get Popped for Windows</a><button class="pc-webbar-x" title="Hide">×</button>`;
    document.body.appendChild(el);
    el.querySelector(".pc-webbar-x").onclick = () => { el.remove(); sessionStorage.setItem("popped.webbar", "0"); };
    el.querySelector(".pc-webbar-pop").onclick = e => {
      e.stopPropagation();
      let m = document.querySelector(".pc-webpop");
      if (m) { m.remove(); return; }
      m = document.createElement("div");
      m.className = "pc-webpop";
      m.innerHTML = STYLES.map(([s, l, ts]) => `<div><b>${l}</b>${ts.map(t => `<button data-s="${s}" data-t="${t}">${TIER[t]}</button>`).join("")}</div>`).join("");
      document.body.appendChild(m);
      m.onclick = ev => { const b = ev.target.closest("button[data-s]"); if (b) popup(b.dataset.s, b.dataset.t); ev.stopPropagation(); };
      setTimeout(() => document.addEventListener("click", () => m.remove(), { once: true }));
    };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bar); else bar();
})();
