/* Shelf: Settings. */
import { av, I } from "../shared.js";
import { sortable } from "../layout.js";
import { STYLE_ROWS } from "./style.js";
import { PRESET_ROWS } from "./presets.js";
import { drawDesigner, newDesign } from "./popupdesign.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

export async function pSettings(main, arg) {
  const model = P.settingsModel();
  const [first, sub, pid] = String(arg || "").split("/");
  const id = P.SETTINGS_ALIAS[first] || first;
  const sec = model.find(m => m.id === id) || model[0];
  // Sections under group headings.
  const nav = model.map((m, i) => `${m.group !== model[i - 1]?.group ? `<h4>${esc(m.group)}</h4>` : ""}<a href="#/settings/${m.id}" class="${m.id === sec.id ? "on" : ""}">${esc(m.title)}</a>`).join("");
  main.innerHTML = `<div class="sh-settings"><nav>${nav}</nav>
    <div class="sh-set"><h2>${esc(sec.title)}</h2>${sec.lead ? `<p class="sh-lead-in">${sec.lead}</p>` : ""}
      ${sec.rows.map((r, i) => r.type === "head" ? `<h3 class="sh-shead">${esc(r.label)}</h3>`
        : `<div class="sh-srow ${r.type === "custom" ? "c-" + r.id : ""}"><div class="sh-sl"><b>${esc(r.label)}</b>${r.sub ? `<span>${r.sub}</span>` : ""}</div><div class="sh-sc" data-row="${i}">${control(r)}</div></div>`).join("")}</div></div>`;
  if (sec.id === "popups" && sub === "own") return drawDesigner($(".sh-set", main), pid);   // Your own popup.
  sec.rows.forEach((r, i) => r.type !== "head" && wire(r, $(`[data-row="${i}"]`, main)));
  checkGlobal();
}
function control(r) {
  switch (r.type) {
    case "toggle": return `<label class="sh-tog"><input type="checkbox" ${r.value ? "checked" : ""}><span></span></label>`;
    case "text": return `<input class="sh-input" value="${esc(r.value ?? "")}" placeholder="${esc(r.placeholder || "")}">`;
    case "secret": return `<input class="sh-input" type="password" placeholder="${r.set ? "Saved. Paste a new one to replace it." : "Paste your key"}"><button class="sh-btn">Save</button>`;
    case "select": return `<select class="sh-select">${r.options.map(([k, l]) => `<option value="${esc(k)}" ${String(r.value) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    case "number": return `<input class="sh-input num" type="number" value="${r.value}" min="${r.min}" max="${r.max}" step="${r.step}">`;
    case "range": return `<input type="range" class="sh-range" value="${r.value}" min="${r.min}" max="${r.max}" step="${r.step}"><output>${r.fmt(r.value)}</output>`;
    case "buttons": return r.buttons.map(([l, , kind], i) => `<button class="sh-btn ${kind === "primary" ? "" : "ghost"}" data-b="${i}">${esc(l)}</button>`).join("");
    case "custom": case "key": return "";
  }
  return "";
}
function wire(r, el) {
  const inp = el.querySelector("input, select");
  if (r.type === "toggle") inp.onchange = () => P.setSetting(r.path, inp.checked);
  else if (r.type === "text" || r.type === "select") inp.onchange = () => { P.setSetting(r.path, inp.value); if (r.changed) r.changed(inp.value); };
  else if (r.type === "number") inp.onchange = () => {   // Keeps typed values within min and max.
    let v = inp.value.trim() === "" ? NaN : +inp.value;
    if (!isFinite(v)) { inp.value = r.value; return P.toast("Enter a number"); }
    if (Number.isInteger(+r.step) && +r.step >= 1) v = Math.round(v);   // A screen or a count: no fractions.
    if (r.min != null && r.min !== "") v = Math.max(+r.min, v);
    if (r.max != null && r.max !== "") v = Math.min(+r.max, v);
    inp.value = r.value = v; P.setSetting(r.path, v);
  };
  else if (r.type === "range") inp.oninput = () => { el.querySelector("output").textContent = r.fmt(+inp.value); P.setSetting(r.path, +inp.value); drawPlace(); };
  else if (r.type === "secret") el.querySelector("button").onclick = async () => { await P.settingsApi.saveSecret(r.path, inp.value); inp.value = ""; inp.placeholder = "Saved. Paste a new one to replace it."; };
  else if (r.type === "buttons") $$("[data-b]", el).forEach(b => b.onclick = () => r.buttons[+b.dataset.b][1]());
  else if (r.type === "custom") CUSTOM[r.id]?.(el);
  else if (r.type === "key") keyRow(r.id, el);
  if (r.rules) rulesButton(r, el);
}
/* A shortcut: click the key to record a new one. */
function keyRow(id, el) {
  el.classList.add("sh-keyrow"); el.dataset.key = id;
  el.innerHTML = `<span class="sh-keymsg" hidden></span><button class="sh-key ${P.keyOf(id) ? "" : "none"}" title="Change this shortcut">${P.keyCaps(P.keyOf(id)) || "Not set"}</button>
    <button class="sh-ico sh-keyx" data-k="reset" title="Back to the normal key" ${P.keyChanged(id) ? "" : "disabled"}>${I.refresh}</button>
    <button class="sh-ico sh-keyx" data-k="clear" title="Remove this shortcut" ${P.keyOf(id) ? "" : "disabled"}>${I.x}</button>`;
  const b = $(".sh-key", el), msg = $(".sh-keymsg", el);
  b.onclick = () => {
    b.classList.add("rec"); b.textContent = "Press a key…"; b.blur();
    P.recordKey(id, text => { msg.hidden = false; msg.textContent = text; }, changed => changed ? P.emit("keys") : keyRow(id, el));
  };
  $('[data-k="reset"]', el).onclick = async () => { if (await P.resetKey(id)) P.emit("keys"); };
  $('[data-k="clear"]', el).onclick = () => { P.setKey(id, ""); P.emit("keys"); };
}
/* Global keys can be in use by another program: Windows tells us once Popped tries them. */
async function checkGlobal() {
  if (!P.IS_APP || !$(".sh-keyrow")) return;
  const st = await P.api.hotkeys();
  for (const [id, h] of Object.entries(st || {})) {
    const el = $(`.sh-keyrow[data-key="${id}"]`); if (!el || $(".rec", el)) continue;
    const msg = $(".sh-keymsg", el), bad = h.key && h.key === P.keyOf(id) && !h.ok;
    if (bad) { msg.hidden = false; msg.textContent = "Another program already uses this key"; }
  }
}
/* The web demo can't save, so its keys snap back after a try. */
P.on("settings", () => $$(".sh-keyrow").forEach(el => {
  if (!$(".rec", el) && $(".sh-keymsg", el)?.hidden) keyRow(el.dataset.key, el);
}));
P.on("keys", () => { $$(".sh-keyrow").forEach(el => keyRow(el.dataset.key, el)); setTimeout(checkGlobal, 1200); });
/* Alerts: which games and friends count, and the rest of its rules. */
const RULES = { sales: ["pick", "sale"], friends: ["tracked", "pick", "friends"], unobtainable: ["tracked", "pick"], added: ["pick"], patches: ["pick"], events: ["tracked", "pick"], challenges: [], deadlines: [], streak: [] };
const ruleOf = kind => S.settings.alert_rules?.kinds?.[kind] || {};
function ruleText(kind) {
  const r = ruleOf(kind), out = [];
  if (r.friends?.length) out.push(P.plural(r.friends.length, "friend"));
  if (r.games === "tracked") out.push("games you track");
  if (r.games === "pick") out.push(P.plural((r.appids || []).length, "game"));
  if (r.sale) out.push(`${r.sale}% off or more`);
  if (r.always) out.push("also in quiet hours");
  return out.join(" · ");
}
function rulesButton(r, el) {
  const row = el.closest(".sh-srow"), draw = () => {
    $(".sh-rule-t", row)?.remove();
    const text = ruleText(r.rules);
    if (text) $(".sh-sl", row).insertAdjacentHTML("beforeend", `<em class="sh-rule-t">Only: ${esc(text)}</em>`.replace("Only: also", "Also"));
  };
  el.insertAdjacentHTML("beforeend", `<button class="sh-btn ghost" title="Rules for this alert">Rules…</button>`);
  el.lastChild.onclick = () => editRules(r, draw);
  draw();
}
async function editRules(r, done) {
  const kind = r.rules, can = RULES[kind], rule = ruleOf(kind), wish = kind === "sales";
  const ids = new Set(rule.appids || []), who = new Set(rule.friends || []);
  const normal = { sales: "Every game on your wishlist", patches: "Games you track", added: "Every finished game", friends: "Every game you both own" }[kind] || "Every game you're hunting";
  const ov = P.overlay(`<div class="sh-goalpick sh-rules"><h3>${esc(r.label)}</h3>
    ${can.includes("sale") ? `<label class="sh-rule-r"><span>At least</span><select class="sh-select" id="ruSale">${[0, 10, 20, 25, 33, 50, 60, 75, 80, 90].concat(rule.sale || []).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map(v => `<option value="${v}" ${(rule.sale || 0) === v ? "selected" : ""}>${v ? v + "% off" : "Any discount"}</option>`).join("")}</select></label>` : ""}
    ${can.includes("pick") ? `<label class="sh-rule-r"><span>Games</span><select class="sh-select" id="ruGames"><option value="">${normal}</option>${can.includes("tracked") ? `<option value="tracked" ${rule.games === "tracked" ? "selected" : ""}>Only games you track</option>` : ""}<option value="pick" ${rule.games === "pick" ? "selected" : ""}>Only games you pick</option></select></label><div id="ruGl" hidden></div>` : ""}
    ${can.includes("friends") ? `<label class="sh-rule-r"><span>Friends</span><select class="sh-select" id="ruWho"><option value="">Every friend</option><option value="pick" ${who.size ? "selected" : ""}>Only friends you pick</option></select></label><div id="ruFl" hidden></div>` : ""}
    <label class="sh-rule-c"><input type="checkbox" id="ruAlways" ${rule.always ? "checked" : ""}>Also during quiet hours and while you play</label>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn ghost" id="ruNo">Cancel</button><button class="sh-btn primary" id="ruOk">Save</button></div></div>`, "sh-goal-ov");
  /* A list to tick, with a search box. The ones you picked come first. */
  const list = (box, items, set) => {
    items.sort((a, b) => set.has(b[0]) - set.has(a[0]) || a[1].localeCompare(b[1]));
    box.innerHTML = items.length ? `<input class="sh-input" placeholder="Search" aria-label="Search"><div class="sh-goal-list">${items.map(([id, name], i) => `<label data-n="${esc(name.toLowerCase())}"><input type="checkbox" data-i="${i}" ${set.has(id) ? "checked" : ""}><div><b>${esc(name)}</b></div></label>`).join("")}</div>` : `<div class="sh-dim small">Nothing to pick from yet.</div>`;
    $$("[data-i]", box).forEach(c => c.onchange = () => { const id = items[+c.dataset.i][0]; c.checked ? set.add(id) : set.delete(id); });
    const q = $(".sh-input", box); if (q) q.oninput = () => $$("label", box).forEach(l => l.hidden = !l.dataset.n.includes(q.value.trim().toLowerCase()));
  };
  const games = $("#ruGames", ov), friends = $("#ruWho", ov);
  const showGames = async () => {
    const box = $("#ruGl", ov); box.hidden = games.value !== "pick"; if (box.hidden || box.innerHTML) return;
    let items = wish ? (await P.data.wishlist()).items : (await P.data.lib()).games;
    if (kind === "added") items = items.filter(g => g.done);
    else if (kind === "events" || kind === "unobtainable") items = items.filter(g => !g.done);
    if (box.isConnected) list(box, items.map(g => [g.appid, g.name]), ids);
  };
  const showFriends = async () => {
    const box = $("#ruFl", ov); box.hidden = friends.value !== "pick"; if (box.hidden || box.innerHTML) return;
    const r = await P.data.friendsList();
    if (box.isConnected) list(box, r.friends.map(f => [f.steamid, f.name || "?"]), who);
  };
  if (games) { games.onchange = showGames; showGames(); }
  if (friends) { friends.onchange = showFriends; showFriends(); }
  $("#ruNo", ov).onclick = () => P.closeOverlay();
  $("#ruOk", ov).onclick = () => {
    if (games?.value === "pick" && !ids.size) return P.toast("Pick at least one game.");
    if (friends?.value === "pick" && !who.size) return P.toast("Pick at least one friend.");
    P.setSetting(`alert_rules.kinds.${kind}`, { games: games?.value || "", appids: [...ids], friends: friends?.value === "pick" ? [...who] : [], sale: +($("#ruSale", ov)?.value || 0), always: $("#ruAlways", ov).checked });
    P.closeOverlay(); done();
  };
}
/* The companion: a small screen that shows where the side panel goes. */
function drawPlace() {
  const c = S.settings.companion, b = $(".sh-scr i"); if (!b) return;
  const top = { top: 0, middle: (100 - c.height) / 2, bottom: 100 - c.height }[c.align];
  b.style.cssText = `width:${c.width}%;height:${c.height}%;top:${top}%;${c.side}:0;opacity:${c.opacity / 100}`;
}
let retroDraw = null;
P.on("retro", () => { if (P.route?.name === "settings") retroDraw?.(); });
const CUSTOM = {
  /* Runs with splits, every game's, with LiveSplit import. */
  async cpRuns(el) {
    const runs = await P.api.counter_runs().catch(() => null);
    if (!el.isConnected) return;
    const T = window.PoppedSplits?.time || (ms => `${Math.round(ms / 1000)} s`);
    const byGame = {};
    for (const r of runs || []) (byGame[r.appid] ||= []).push(r);
    el.innerHTML = `<div class="sh-runs">${Object.values(byGame).map(list => `<div class="sh-runs-g"><b>${esc(list[0].game || `App ${list[0].appid}`)}</b>
        ${list.map(r => `<div class="sh-runs-r" data-app="${r.appid}" data-id="${esc(r.id)}"><span>${esc(r.name || "Run")}</span>
          <em>${[r.segs ? `${r.segs} splits` : "", r.pb ? `PB ${T(r.pb)}` : "", r.attempts ? `${r.attempts.toLocaleString()} attempts` : ""].filter(Boolean).join(" · ")}</em>
          <button class="sh-btn ghost small" data-rm ${r.running ? "disabled title=\"It's running in the companion\"" : ""}>Remove</button></div>`).join("")}</div>`).join("")
        || `<p class="sh-dim">No runs yet. Add one in the companion's Counters tab, or import LiveSplit splits.</p>`}
      <div class="sh-runs-b"><label class="sh-btn">Import splits…<input type="file" accept=".lss" hidden></label><span class="sh-dim small">A LiveSplit .lss file. You can also drop it on the window.</span></div></div>`;
    $("input", el).onchange = async e => { const f = e.target.files[0]; if (f && await P.importSplits(f)) CUSTOM.cpRuns(el); };
    $$("[data-rm]", el).forEach(b => b.onclick = async () => {
      const r = b.closest("[data-id]");
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Sure?"; return; }
      await P.api.counter_act(+r.dataset.app, r.dataset.id, "remove").catch(() => null);
      CUSTOM.cpRuns(el);
    });
    if (!el.dataset.wired) { el.dataset.wired = "1"; P.on("runs", () => el.isConnected && CUSTOM.cpRuns(el)); }
  },
  cpTabs(el) {
    const names = { map: "Map", check: "Checklist", guides: "Guides", mine: "Your guide", notes: "Notes", counters: "Counters" }, c = S.settings.companion, off = new Set(c.tabs_off);
    el.innerHTML = `<div><div class="sh-lay-l sh-cptabs">${c.tabs.map(k => { const on = !off.has(k), last = on && off.size === c.tabs.length - 1;
      return `<div class="sh-lay-r ${on ? "" : "off"}" data-id="${k}"><button class="sh-lay-g" title="Drag, or use ↑ and ↓" aria-label="Move ${names[k]}">${I.grip}</button><span>${names[k]}</span>
        <button class="sh-ico" data-eye title="${last ? "At least one stays" : on ? "Hide" : "Show"}" aria-label="${on ? "Hide" : "Show"} ${names[k]}" ${last ? "disabled" : ""}>${on ? I.eye : I.eyeOff}</button></div>`; }).join("")}</div></div>`;
    $$("[data-eye]", el).forEach(b => b.onclick = () => {
      const k = b.closest("[data-id]").dataset.id; off.has(k) ? off.delete(k) : off.add(k);
      P.setSetting("companion.tabs_off", [...off]); CUSTOM.cpTabs(el); $(`[data-id="${k}"] [data-eye]`, el).focus();
    });
    sortable(el.firstElementChild, { item: ".sh-lay-r", grip: ".sh-lay-g", list: ".sh-cptabs", done: () => P.setSetting("companion.tabs", $$(".sh-lay-r", el).map(r => r.dataset.id)) });
  },
  cpPlace(el) {
    const c = S.settings.companion, pick = (key, label, list) => `<select class="sh-select" data-k="${key}" aria-label="${label}">${list.map(([v, l]) => `<option value="${v}" ${c[key] === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    el.innerHTML = `${pick("side", "Side", [["left", "Left"], ["right", "Right"]])}${pick("align", "Height on the screen", [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]])}<div class="sh-scr" aria-hidden="true"><i></i></div>`;
    $$("select", el).forEach(s => s.onchange = () => { P.setSetting(`companion.${s.dataset.k}`, s.value); drawPlace(); });
    drawPlace();
  },
  quietHours(el) {
    const r = S.settings.alert_rules || {};
    el.innerHTML = `<div class="sh-quiet" ${r.hours ? "" : "hidden"}><input class="sh-input" type="time" data-q="from" value="${esc(r.from || "22:00")}" aria-label="From"><span>to</span><input class="sh-input" type="time" data-q="to" value="${esc(r.to || "08:00")}" aria-label="To">
      <select class="sh-select" data-q="days" aria-label="Days">${[["all", "Every day"], ["weekdays", "Monday to Friday"], ["weekend", "Weekend"]].map(([v, l]) => `<option value="${v}" ${r.days === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <label class="sh-tog"><input type="checkbox" ${r.hours ? "checked" : ""}><span></span></label>`;
    $(".sh-tog input", el).onchange = e => { $(".sh-quiet", el).hidden = !e.target.checked; P.setSetting("alert_rules.hours", e.target.checked); };
    $$("[data-q]", el).forEach(i => i.onchange = () => { if (!i.value) return void (i.value = S.settings.alert_rules[i.dataset.q]); P.setSetting(`alert_rules.${i.dataset.q}`, i.value); });
  },
  ...STYLE_ROWS,
  ...PRESET_ROWS,
  lookPicker(el) {
    const cur = P.lookById(S.settings.look);
    el.innerHTML = `<span class="sh-dim">${esc(cur?.name || "")} (inspired by ${esc(cur?.inspired || "")})</span><button class="sh-btn">${I.look}Change look…</button>`;
    el.querySelector("button").onclick = () => P.showPicker();
  },
  popupStyle(el) {
    const draw = () => {
      el.innerHTML = `<div class="sh-styles">${P.allPopups().map(([k, l, d]) => `<button class="${S.settings.notify.style === k ? "on" : ""}" data-st="${k}"><b>${esc(l)}</b><span>${esc(d)}</span>
        ${k.startsWith("own-") ? `<span class="sh-st-edit" data-edit="${k.slice(4)}">Change</span>` : ""}</button>`).join("")}
        <button class="sh-st-new" data-new><b>Make your own</b><span>From one of these, or from nothing</span></button>
        <button class="sh-st-new" data-file><b>Add from a file…</b><span>A design someone sent you (.poppedpopup)</span></button></div>`;
      $$("[data-st]", el).forEach(b => b.onclick = e => { const ed = e.target.closest("[data-edit]"); if (ed) { location.hash = "#/settings/popups/own/" + ed.dataset.edit; return; } P.settingsApi.setPopupStyle(b.dataset.st); draw(); CUSTOM.sounds($(".c-sounds .sh-sc")); });
      $("[data-new]", el).onclick = () => newDesign();
      $("[data-file]", el).onclick = () => {
        const f = Object.assign(document.createElement("input"), { type: "file", accept: ".poppedpopup" });
        f.onchange = async () => { const file = f.files[0]; if (file) P.addPopupFile(await file.text()); };
        f.click();
      };
    };
    draw();
  },
  popupTest(el) {
    el.innerHTML = P.popupTiers(S.settings.notify.style).map(([t, l]) => `<button class="sh-btn ghost" data-t="${t}">${I.play}${l}</button>`).join("");
    $$("[data-t]", el).forEach(b => b.onclick = () => P.settingsApi.testPopup(b.dataset.t));
  },
  /* Rarity tiers: a colour, a name and a limit each. The first one is everything else. */
  rarity(el) {
    const tiers = P.rarityTiers().map(t => ({ ...t })), own = P.ownRarity();
    el.innerHTML = `<div class="sh-rar">${tiers.map((t, i) => `<div data-i="${i}"><input type="color" value="${esc(t.color)}" title="Colour" aria-label="Colour">
        <input class="sh-input" type="text" maxlength="24" value="${esc(t.name)}" aria-label="Name" spellcheck="false">
        ${t.below ? `<label>under <input class="sh-input num" type="number" min="0.1" max="100" step="0.1" value="${t.below}" aria-label="Limit"> %</label>` : `<label class="sh-dim">everything else</label>`}
        <button class="sh-ico" data-rm title="Remove this tier" ${t.below && tiers.length > 2 ? "" : "disabled"}>${I.x}</button></div>`).join("")}
      <div class="sh-props-acts"><button class="sh-btn ghost small" data-add ${tiers.length >= 8 ? "disabled" : ""}>Add a tier</button>
        ${own ? `<button class="sh-btn ghost small" data-std>Use Popped's own</button>` : ""}</div></div>`;
    const save = list => {
      P.setSetting("rarity", [list[0], ...list.slice(1).sort((a, b) => b.below - a.below)]);
      P.invalidate(); CUSTOM.rarity(el);
    };
    $$("[data-i]", el).forEach(row => {
      const t = tiers[+row.dataset.i], [col, name, lim] = $$("input", row), rest = tiers.filter(x => x !== t);
      col.onchange = () => { t.color = col.value; save(tiers); };
      name.onchange = () => {
        const v = name.value.trim().replace(/\s+/g, " ");
        if (!v || rest.some(x => x.name.toLowerCase() === v.toLowerCase())) { name.value = t.name; return P.toast(v ? "You already have a tier with that name." : "A tier needs a name."); }
        t.name = v; save(tiers);
      };
      if (lim) lim.onchange = () => {
        const v = Math.round(+lim.value * 100) / 100;
        if (!(v > 0 && v <= 100) || rest.some(x => x.below === v)) { lim.value = t.below; return P.toast(v > 0 && v <= 100 ? "Another tier already has that limit." : "Use a number from 0.1 to 100."); }
        t.below = v; save(tiers);
      };
      $("[data-rm]", row).onclick = () => save(rest);
    });
    $("[data-add]", el).onclick = () => {
      let below = Math.round(tiers[tiers.length - 1].below * 50) / 100;
      if (below < .1) below = [50, 25, 5, 2, .5, .2, .1].find(v => !tiers.some(t => t.below === v)) || 75;
      let name = "New tier"; for (let n = 2; tiers.some(t => t.name === name); n++) name = `New tier ${n}`;
      save([...tiers, { name, below, color: "#c07cf0" }]);
      const row = $$("[data-i]", el).find(r => $$("input", r)[1].value === name); $$("input", row)[1].select();
    };
    const std = $("[data-std]", el); if (std) std.onclick = () => { P.setSetting("rarity", []); P.invalidate(); CUSTOM.rarity(el); };
  },
  xboxColor(el) {
    const cur = S.settings.notify.xbox_color || "#107c10";
    el.innerHTML = `<div class="sh-sw">${["#107c10", "#2d7d9a", "#0063b1", "#744da9", "#e81123", "#ca5010", "#486860", "#525e54"].map(c => `<button data-c="${c}" class="${cur === c ? "on" : ""}" style="background:${c}" title="${c}"></button>`).join("")}<input type="color" value="${esc(cur)}"></div>`;
    $$("[data-c]", el).forEach(b => b.onclick = () => { P.setSetting("notify.xbox_color", b.dataset.c); CUSTOM.xboxColor(el); });
    el.querySelector("input").onchange = e => { P.setSetting("notify.xbox_color", e.target.value); CUSTOM.xboxColor(el); };
  },
  /* RetroAchievements: who you are there, loading, errors. */
  async retroState(el) {
    const draw = async () => {
      const r = await P.data.retro(true).catch(() => null);
      if (!el.isConnected || !r) return;
      const p = r.progress, w = r.who || {};
      const say = !r.on ? "Add your username and key to see your games." : p.error ? p.error : p.running ? (p.total ? `Loading achievements, ${p.done} of ${P.plural(p.total, "game")}` : "Loading your games…")
        : r.at ? `${P.plural(r.games.length, "game")} from ${w.name || r.user}, refreshed ${P.ago(r.at)}` : "Not loaded yet.";
      el.innerHTML = `<span class="sh-dim rt-say">${esc(say)}</span>${r.on ? `<button class="sh-btn" data-ref ${p.running ? "disabled" : ""}>Refresh</button><button class="sh-btn ghost" data-off>Disconnect</button>` : ""}`;
      if (!r.on) return;
      $("[data-ref]", el).onclick = async () => { await P.api.retro_refresh(); draw(); };
      $("[data-off]", el).onclick = async () => {
        if (!await P.confirmAsk("Disconnect RetroAchievements?", `<p>Popped forgets your key and removes these games from this PC. Your statuses come back when you connect again.</p>`, "Disconnect")) return;
        await P.api.retro_disconnect(); await P.saveNow({}); P.rerender();
      };
      if (p.running) setTimeout(() => { if (el.isConnected) draw(); }, 1500);
    };
    retroDraw = draw;
    await draw();
  },
  async accountList(el) {
    const r = await P.data.accounts();
    el.classList.add("sh-accts");
    el.innerHTML = r.demo ? `<span class="sh-dim">Accounts aren't available in demo mode.</span>` : r.accounts.map(a => `<div class="sh-acct ${a.current ? "on" : ""}">
        ${av({ avatar: a.avatar, name: a.name })}<div><b>${esc(a.name)}</b><span>${a.current ? "In use" : a.games ? `${P.nf.format(a.games)} games · last refreshed ${P.ago(a.refreshed_at)}` : "Loads when you switch to it"}${a.id === "main" ? " · main account (starts with Windows)" : ""}</span></div>
        ${a.current ? "" : `<button class="sh-btn small" data-sw="${esc(a.id)}">Switch</button>`}${a.id !== "main" && !a.current ? `<button class="sh-btn ghost small" data-rm="${esc(a.id)}">Remove</button>` : ""}</div>`).join("");
    $$("[data-sw]", el).forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = "Restarting…"; const x = await P.settingsApi.switchAccount(b.dataset.sw); if (!x.ok) { P.toast(x.message); b.disabled = false; b.textContent = "Switch"; } });
    $$("[data-rm]", el).forEach(b => b.onclick = async () => {
      if (!confirm("Do you want to remove this account from Popped? Its library, notes, plans and settings are deleted from this PC. This can not be undone.")) return;
      const x = await P.settingsApi.removeAccount(b.dataset.rm); P.toast(x.ok ? "Account removed" : x.message); CUSTOM.accountList(el);
    });
  },
  accountAdd(el) {
    el.innerHTML = `<form class="sh-lookup"><label class="sh-fsearch">${I.search}<input name="q" placeholder="steamcommunity.com/id/name or SteamID64"></label><button class="sh-btn small">Add account</button></form>`;
    $("form", el).onsubmit = async e => {
      e.preventDefault(); const v = e.target.q.value.trim(); if (!v) return;
      const r = await P.settingsApi.addAccount(v);
      P.toast(r.ok ? "Account added! Switch to it to load its library." : r.message);
      if (r.ok) { e.target.q.value = ""; const list = $$(".sh-accts")[0]; if (list) CUSTOM.accountList(list); }
    };
  },
  /* Your own Discord lines, with a preview while you type. */
  discordText(el) {
    const dc = S.settings.discord || {}, rows = [["line1", "First line"], ["line2", "Second line"], ["picture", "With the mouse on the picture"]];
    const fields = { game: "The game's name", unlocked: "Achievements you have", total: "Achievements in the game", left: "Achievements left", percent: "Your progress in %",
      goal: "Your session goal", session: "Unlocks this session", last: "Your last unlock this session", hours: "Your playtime" };
    el.innerHTML = `<div class="sh-dcf">${rows.map(([k, l]) => `<label><span>${l}</span><input class="sh-input" data-l="${k}" value="${esc(dc[k] || "")}" maxlength="200" spellcheck="false"></label>`).join("")}
        <div class="sh-chips">${Object.entries(fields).map(([k, l]) => `<button data-f="${k}" title="${esc(l)}">{${k}}</button>`).join("")}</div><p class="sh-dim small" data-note></p></div>
      <div class="sh-dc"><img alt=""><div><b>Popped</b><span data-p="line1"></span><span data-p="line2"></span><em></em></div></div>`;
    const ins = $$("input", el), own = () => Object.fromEntries(ins.map(i => [i.dataset.l, i.value]));
    let last = ins[0], n = 0, timer;
    const show = async () => {
      const turn = ++n, r = await P.api.discord_preview(own()).catch(() => null);
      if (!r?.normal || turn !== n || !el.isConnected) return;
      ins.forEach(i => { i.placeholder = r.normal[i.dataset.l]; });
      $$("[data-p]", el).forEach(s => { s.textContent = r[s.dataset.p] || ""; });
      const img = $(".sh-dc img", el); img.src = P.cached(r.icon); img.title = r.picture;
      $(".sh-dc em", el).textContent = r.live ? "Your game now" : "An example";
      $("[data-note]", el).textContent = r.unknown.length ? `Popped doesn't know ${r.unknown.map(u => `{${u}}`).join(", ")}, so it shows as you typed it.` : "";
    };
    ins.forEach(i => {
      i.onfocus = () => { last = i; };
      i.oninput = () => { last = i; P.setSetting(`discord.${i.dataset.l}`, i.value.trim()); clearTimeout(timer); timer = setTimeout(show, 200); };
    });
    $$("[data-f]", el).forEach(b => b.onclick = () => {
      last.setRangeText(`{${b.dataset.f}}`, last.selectionStart, last.selectionEnd, "end");
      last.focus(); last.dispatchEvent(new Event("input"));
    });
    el.closest(".sh-set").addEventListener("change", e => { if (!el.contains(e.target)) setTimeout(show, 700); });   // The switches below.
    show();
  },
  async discordStatus(el) {
    const r = await P.api.discord_status().catch(() => ({ status: "error" }));
    const T = { off: "Off", no_id: "Paste your application ID above", no_discord: "Discord isn't running on this PC", connected: "Showing your status on Discord",
      idle: "Ready: shows up when you start a game" };
    el.innerHTML = `<span class="${r.status === "connected" ? "sh-lead" : "sh-dim"}">${esc(T[r.status] || String(r.status || "").replace(/^error: /, "Discord says: "))}</span>
      ${r.preview ? `<span class="sh-dim small"> · ${esc(r.preview.details || "")}${r.preview.state ? " · " + esc(r.preview.state) : ""}</span>` : ""}`;
  },
  async alertHistory(el) {
    const r = await P.settingsApi.alerts();
    el.classList.add("sh-alerts");
    el.innerHTML = r.history.length ? r.history.slice(0, 15).map(a => `<a class="sh-alert-r" ${a.route ? `href="${esc(a.route)}"` : ""}><b>${esc(a.title)}</b><span>${esc(a.text)}</span><em>${P.ago(a.t)}</em></a>`).join("")
      : `<span class="sh-dim">${r.running ? "No alerts yet." : "Alerts only work in the app."}</span>`;
  },
  appIcon(el) {
    const draw = () => {
      const ic = S.icon || {}, u = P.appIconUrl();
      el.innerHTML = `${u ? `<img class="sh-appicon" src="${esc(u)}" alt="">` : `<span class="sh-dim">${ic.custom ? "Your .ico file" : ""}</span>`}
        <span class="sh-dim">${ic.custom ? "Your own" : "Popped's own"}</span>
        <button class="sh-btn ghost" data-a="pick">Choose file…</button>${ic.custom ? `<button class="sh-btn ghost" data-a="reset">Use Popped's icon</button>` : ""}
        <input type="file" accept=".ico,.png,image/png,image/x-icon" hidden>`;
      const inp = el.querySelector("input[type=file]");
      el.querySelector("[data-a=pick]").onclick = () => inp.click();
      inp.onchange = async () => { if (inp.files[0]) { await P.settingsApi.setAppIcon(inp.files[0]); draw(); } };
      const rs = el.querySelector("[data-a=reset]"); if (rs) rs.onclick = async () => { await P.settingsApi.clearAppIcon(); draw(); };
    };
    draw();
  },
  async updateStatus(el) {
    const draw = st => {
      const lt = st.latest, when = st.checked_at ? new Date(st.checked_at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
      if (!el.isConnected) return;
      el.innerHTML = `<span class="sh-dim">Popped ${esc(st.current || S.version)}${st.preview ? " (preview)" : ""}${st.available ? ` · <b class="sh-upd-new">${esc(lt.version)}${lt.prerelease ? " (preview)" : ""} is available</b>`
          : st.enabled && lt ? " · up to date" : ""}${st.error ? ` · ${esc(st.error)}` : when ? ` · checked ${esc(when)}` : ""}</span>
        ${st.available ? `<button class="sh-btn" data-a="show">What's new…</button>` : ""}
        ${st.previous ? `<button class="sh-btn ghost" data-a="back">Go back to ${esc(st.previous)}…</button>` : ""}
        <button class="sh-btn ghost" data-a="check">Check now</button>`;
      el.querySelector("[data-a=check]").onclick = async () => draw(await P.checkForUpdates());
      const sh = el.querySelector("[data-a=show]"); if (sh) sh.onclick = () => P.showUpdate(st);
      const bk = el.querySelector("[data-a=back]"); if (bk) bk.onclick = () => P.rollback(st);
    };
    P._updDraw = draw;   // Redrawn after the channel check.
    draw(await P.settingsApi.updateStatus());
  },
  async restorePoints(el) {
    const draw = list => {
      el.innerHTML = `${list.length ? `<div class="sh-rps">${list.map((p, i) => `<div class="sh-rp">
          <span><b>${esc(new Date(p.made * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }))}</b>
            <em class="sh-dim">${esc(p.label)} · Popped ${esc(p.version)} · ${esc(P.bytes(p.size))}</em></span>
          ${p.newer ? `<em class="sh-dim">From a newer version</em>` : `<button class="sh-btn ghost" data-i="${i}">Restore…</button>`}</div>`).join("")}</div>`
        : `<div class="sh-dim">None yet. Popped makes one before every update.</div>`}
        <div class="sh-rp-b"><button class="sh-btn ghost" data-a="make">Make one now</button></div>`;
      el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => P.restorePoint(list[+b.dataset.i]));
      el.querySelector("[data-a=make]").onclick = async e => {
        e.target.disabled = true; e.target.textContent = "Saving…";
        const r = await P.settingsApi.makeRestorePoint();
        P.toast(r.ok ? "Restore point saved" : `Something went wrong when saving a restore point. ${r.message || ""}`);
        draw(await P.settingsApi.restorePoints());
      };
    };
    draw(await P.settingsApi.restorePoints());
  },
  shortcuts(el) {
    const sc = S.icon?.shortcuts || {}, have = Object.values(sc).filter(Boolean).length;
    el.innerHTML = `<span class="sh-dim">${have === 2 ? "On your desktop and in the Start menu" : have ? "Some are missing" : "None yet"}</span>
      <button class="sh-btn ghost">${have === 2 ? "Make again" : "Make shortcuts"}</button>`;
    el.querySelector("button").onclick = async () => { await P.settingsApi.makeShortcuts(); CUSTOM.shortcuts(el); };
  },
  tour(el) {
    el.innerHTML = `<button class="sh-btn ghost">Take the tour</button>`;
    el.querySelector("button").onclick = () => P.tour.start();
  },
  async startup(el) {
    const ns = await P.settingsApi.notifierStatus();
    el.innerHTML = `<label class="sh-tog"><input type="checkbox" ${ns.startup ? "checked" : ""} ${ns.windows ? "" : "disabled"}><span></span></label>`;
    el.querySelector("input").onchange = e => P.settingsApi.setStartup(e.target.checked);
  },
  /* The address for OBS, whether OBS is listening, and the steps. */
  async stream(el) {
    el.innerHTML = `<div class="sh-strm"><input class="sh-input" readonly aria-label="Address for OBS"><button class="sh-btn" data-a="copy">Copy address</button><button class="sh-btn ghost" data-a="test">Show a test popup</button></div>
      <p class="sh-dim" data-st></p>
      <ol><li>In OBS, add a <b>Browser</b> source and paste the address as its URL.</li><li>Make it as big as your canvas, like 1920 × 1080. Popped takes care of the rest!</li></ol>
      <p class="sh-dim small">Was OBS open before Popped? Click the source and choose <b>Refresh</b>. With Display Capture the popups on your screen are already in the picture, so you don't need this.</p>
      <h4 class="sh-strm-h">Run timer</h4>
      <div class="sh-strm"><input class="sh-input" readonly aria-label="Address of the run timer for OBS" data-timer><button class="sh-btn" data-a="copyt">Copy address</button></div>
      <p class="sh-dim small">Another Browser source, about 360 × 700: the splits of the top run of the game you play, from the companion's Counters tab.</p>`;
    const [copy, test] = $$("button", el), inp = $("input", el), tinp = $("[data-timer]", el), tcopy = $('[data-a="copyt"]', el);
    const show = async () => {
      const r = await P.api.stream_status().catch(() => null), on = S.settings.stream?.enabled;
      if (!el.isConnected) return;
      inp.value = r?.url || ""; copy.disabled = !r?.on; test.disabled = !r?.pages;
      tinp.value = r?.timer_url || ""; tcopy.disabled = !r?.on;
      $("[data-st]", el).textContent = !on ? "Off" : r?.taken ? "Another program, or another copy of Popped, uses this address. Popped keeps trying."
        : r?.pages ? "OBS is connected" : r?.on ? "Waiting for OBS" : "Starting…";
    };
    inp.onfocus = () => inp.select(); tinp.onfocus = () => tinp.select();
    tcopy.onclick = async () => { try { await navigator.clipboard.writeText(tinp.value); P.toast("Address copied"); } catch { tinp.focus(); } };
    copy.onclick = async () => { try { await navigator.clipboard.writeText(inp.value); P.toast("Address copied"); } catch { inp.focus(); } };
    test.onclick = async () => { if (!await P.api.stream_test()) P.toast("OBS isn't connected"); };
    el.closest(".sh-set").addEventListener("change", () => setTimeout(show, 700));
    const timer = setInterval(() => el.isConnected ? show() : clearInterval(timer), 3000);
    await show();
  },
  async notifierStatus(el) {
    const ns = await P.settingsApi.notifierStatus();
    const said = String(ns.status || ""), cap = said.charAt(0).toUpperCase() + said.slice(1);
    el.innerHTML = `<div class="sh-dim">${esc(cap)}${ns.windows ? (ns.steam_found ? ". Steam found." : ". Steam folder not found.") : ". Popups for real games only work on Windows."}${ns.overlay ? "" : " Browser mode: test popups appear inside this page."}</div>
      ${ns.history.length ? `<div class="sh-hist">${ns.history.slice(0, 8).map(h => `<div class="sh-wk-row"><i style="${h.icon ? `background-image:url('${esc(P.cached(h.icon))}')` : ""}"></i><span>${esc(h.name)} <em class="sh-dim">${esc(h.game)}</em></span><em>${P.ago(h.t)}</em></div>`).join("")}</div>` : ""}`;
  },
  async sounds(el) {
    const style = S.settings.notify.style;
    if (style.startsWith("own-")) { el.innerHTML = `<div class="sh-dim">Your own design has its sounds in the designer. <a href="#/settings/popups/own/${esc(style.slice(4))}">Change them</a></div>`; return; }
    const st = await P.settingsApi.soundStatus();
    const name = (P.POPUPS.find(x => x[0] === style) || [style, style])[1];
    const steamStyle = style === "steam";
    const src = s => s.from === "steam" ? `<span class="sh-snd-src steam">Steam's own sound</span>` : s.from === "yours" ? `<span class="sh-snd-src yours">Your file · ${esc(s.file)}</span>` : `<span class="sh-snd-src">Built-in chime</span>`;
    el.innerHTML = `<div class="sh-snd">
      ${steamStyle && st.steam ? `<div class="sh-snd-official"><div><b>Use Steam's own achievement sound</b><span>Copied from your Steam install.</span></div><button class="sh-btn" id="shSteamSnd">Use it for every tier</button></div>` : ""}
      ${!steamStyle ? `<div class="sh-snd-note">${esc(name)} sounds aren't offered for download by ${style.startsWith("ps") ? "Sony" : "Microsoft"}${style.startsWith("x") ? ", and the Xbox app on Windows keeps its sounds packed inside the app" : ""}, so there's no official source to fetch them from. Pick your own file, for example a recording of your own console, for personal use.</div>` : ""}
      ${P.popupTiers(style).map(([tier, label]) => { const s = st.sounds[`${style}/${tier}`] || {}; return `<div class="sh-snd-r">
        <b>${label}</b>${src(s)}
        <button class="sh-btn ghost small" data-test="${tier}">${I.play}Test</button>
        <label class="sh-btn ghost small sh-snd-pick">Choose file…<input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*" data-pick="${tier}" hidden></label>
        <button class="sh-btn ghost small" data-reset="${tier}" ${s.from && s.from !== "builtin" ? "" : "disabled"}>Reset</button></div>`; }).join("")}
      <div class="sh-dim small">Files are kept in ${esc(st.folder)}&#92;${esc(style)}. Popups show over borderless and windowed games, not exclusive fullscreen.</div></div>`;
    $$("[data-test]", el).forEach(b => b.onclick = () => P.settingsApi.testPopup(b.dataset.test));
    $$("[data-pick]", el).forEach(i => i.onchange = async () => { if (i.files[0]) { await P.settingsApi.setSound(style, i.dataset.pick, i.files[0]); CUSTOM.sounds(el); } });
    $$("[data-reset]", el).forEach(b => b.onclick = async () => { await P.settingsApi.clearSound(style, b.dataset.reset); CUSTOM.sounds(el); });
    const ss = $("#shSteamSnd", el); if (ss) ss.onclick = async () => { await P.settingsApi.useSteamSound(style); CUSTOM.sounds(el); };
  },
  /* Menu sounds: where each one comes from. */
  async menuSounds(el, kinds = P.SOUNDS) {
    const st = await P.api.menu_sounds(), from = k => S.settings.menu_sounds?.from?.[k] || "popped", alert = kinds[0][0] === "alert";
    const choose = (k, v) => { P.setSetting(`menu_sounds.from.${k}`, v); P.loadSounds(k); };
    const all = kinds.every(([k]) => st.steam.includes(k)) && !alert;
    el.innerHTML = `<div class="sh-snd">${kinds.map(([k, label]) => `<div class="sh-snd-r" data-k="${k}"><b>${label}</b>
        <select class="sh-select small" aria-label="${label}">${[["popped", alert ? "Windows' own" : "Popped's own"], ...(st.steam.includes(k) || from(k) === "steam" ? [["steam", "Steam's own"]] : []),
          ...(st.files.includes(k) ? [["file", "Your file"]] : []), ["none", "No sound"]].map(([v, l]) => `<option value="${v}" ${from(k) === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        ${alert ? "" : `<button class="sh-btn ghost small" data-try>${I.play}Test</button>`}
        <label class="sh-btn ghost small sh-snd-pick">Choose file…<input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*" hidden></label></div>`).join("")}
      ${alert ? "" : `<div class="sh-props-acts"><button class="sh-btn ghost small" data-all="popped">Use Popped's for all</button>${all ? `<button class="sh-btn ghost small" data-all="steam">Use Steam's for all</button>` : ""}</div>`}</div>`;
    $$("[data-k]", el).forEach(row => {
      const k = row.dataset.k;
      $("select", row).onchange = e => { choose(k, e.target.value); if (!alert) P.playSound(k); };
      if (!alert) $("[data-try]", row).onclick = () => P.playSound(k);
      $("input", row).onchange = async e => {
        const f = e.target.files[0]; if (!f || !(await P.settingsApi.setMenuSound(k, f)).ok) return;
        choose(k, "file"); if (!alert) P.playSound(k);
        CUSTOM.menuSounds(el, kinds);
      };
    });
    $$("[data-all]", el).forEach(b => b.onclick = () => { for (const [k] of kinds) choose(k, b.dataset.all); CUSTOM.menuSounds(el, kinds); });
  },
  alertSound(el) { return CUSTOM.menuSounds(el, [["alert", "Notifications"]]); },
  async newsSources(el) {
    const groups = await P.data.newsGroups(), on = new Set(S.settings.news_sources || groups.map(g => g[0]));
    el.innerHTML = `<div class="sh-checks">${groups.map(([k, l, sites]) => `<label><input type="checkbox" value="${k}" ${on.has(k) ? "checked" : ""}><span><b>${esc(l)}</b><em>${esc(sites.length ? sites.join(", ") : "News about games you own, from Steam")}</em></span></label>`).join("")}</div>`;
    $$("input", el).forEach(c => c.onchange = () => P.setSetting("news_sources", $$("input:checked", el).map(x => x.value)));
  },
  soundsHelp(el) { el.innerHTML = `<div class="sh-dim small">${P.settingsApi.soundsHelp}</div>`; },
  async hiddenGames(el) {
    const h = await P.settingsApi.hiddenGames();
    el.innerHTML = h.length ? `<div class="sh-hidden">${h.map(g => `<div><span>${esc(g.name)}</span><button class="sh-btn ghost small" data-un="${g.appid}">Unhide</button></div>`).join("")}</div>` : `<span class="sh-dim">No hidden games.</span>`;
    $$("[data-un]", el).forEach(b => b.onclick = async () => { await P.settingsApi.unhide(+b.dataset.un); CUSTOM.hiddenGames(el); });
  },
  export(el) { return P.exportForm(el); },
  backup(el) {
    el.innerHTML = `<button class="sh-btn">Save a backup…</button>`;
    const b = $("button", el);
    b.onclick = async () => {
      b.disabled = true; b.textContent = "Saving…";
      try { await P.saveBackup(); } finally { b.disabled = false; b.textContent = "Save a backup…"; }
    };
  },
  async backupAuto(el) {
    const when = t => new Date(t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    const draw = st => {
      el.innerHTML = `<div class="sh-bk"><label class="sh-tog"><input type="checkbox" ${st.auto ? "checked" : ""}><span></span></label>
        ${st.auto && st.folder ? `<div class="sh-bk-f" title="${esc(st.folder)}">${esc(st.folder)}</div>
        <div class="sh-dim">${st.last ? `Last backup: ${esc(when(st.last))}` : "No backup yet"}</div>
        ${st.error ? `<div class="sh-bk-e">${esc(st.error)}</div>` : ""}
        <div class="sh-bk-b"><button class="sh-btn ghost" data-a="folder">Change folder…</button><button class="sh-btn ghost" data-a="now">Back up now</button></div>` : ""}</div>`;
      const run = async fn => {
        $$("input, button", el).forEach(x => x.disabled = true);
        const r = await fn().catch(() => null);
        if (r && !r.cancelled && !r.ok) P.toast(r.message || "Something went wrong when saving the backup.");
        else if (r?.ok && r.path) P.toast("Backup saved!");
        draw(await P.api.backup_status());
      };
      $("input", el).onchange = e => { const on = e.target.checked; run(() => P.api.backup_auto(on)); };
      const go = { folder: () => P.api.backup_folder(), now: () => P.api.backup_now() };
      $$("[data-a]", el).forEach(b => b.onclick = () => run(go[b.dataset.a]));
    };
    draw(await P.api.backup_status());
  },
};

/* Controllers (core/pad.js). */
function drawPadStatus() {
  const el = $(".sh-padstatus"); if (el) el.textContent = P.padName() || "No controller yet. Press a button on it.";
}
P.on("padkind", () => { drawPadStatus(); const el = $(".sh-padcombo"); if (el && !$(".rec", el)) comboRow(el.parentElement); });
P.on("paduse", drawPadStatus);
CUSTOM.padStatus = el => { el.innerHTML = `<span class="sh-padstatus"></span>`; drawPadStatus(); };
function comboRow(el) {
  const combo = S.settings.pad?.combo || [];
  el.innerHTML = `<span class="sh-padcombo">${combo.map(b => P.padGlyph(b)).join(" + ")}</span><button class="sh-btn ghost">${combo.length ? "Change…" : "Choose buttons…"}</button>
    ${combo.length ? `<button class="sh-ico" title="Remove" aria-label="Remove these buttons">${I.x}</button>` : ""}`;
  const say = $(".sh-padcombo", el), save = list => { P.setSetting("pad.combo", list); comboRow(el); };
  $(".sh-ico", el)?.addEventListener("click", () => save([]));
  $(".sh-btn", el).onclick = async () => {
    if (say.classList.contains("rec")) return;
    say.classList.add("rec"); say.textContent = "Press home, or hold 2 to 4 buttons, then let go…";
    let most = [], ready = false;
    const end = () => { stop(); clearTimeout(late); P.padHeard = null; if (P.IS_APP) P.api.pad_pause(false); };
    const hear = now => {
      if (!el.isConnected) { end(); return false; }
      if (!ready) { ready = !now.length; return true; }   // The press that started this.
      if (now.length > most.length) { most = now; say.innerHTML = most.map(b => P.padGlyph(b)).join(" + "); }
      if (now.length || !most.length) return true;
      if (most.join() !== "home" && (most.length < 2 || most.length > 4)) { most = []; say.textContent = "Use home, or 2 to 4 buttons together…"; return true; }
      end(); save(most);
      return true;
    };
    // In the app Python listens (controller.py), because the page often doesn't get the home button.
    const stop = P.padWatch(P.IS_APP ? () => true : hear);
    if (P.IS_APP) { P.padHeard = hear; P.api.pad_pause(true); }
    const late = setTimeout(() => { end(); if (el.isConnected) comboRow(el); }, 20000);
  };
}
CUSTOM.padCombo = comboRow;
CUSTOM.padHome = el => {
  el.innerHTML = `<button class="sh-btn ghost">What to turn off…</button>`;
  $("button", el).onclick = () => {
    const ov = P.overlay(`<div class="pc-ask"><h3>Only Popped on the home button</h3>
      <p><b>Steam:</b> Settings › Controller, turn off "Guide button focuses Steam" and "Enable guide button chords".</p>
      <p><b>Windows:</b> Settings › Gaming › Game Bar, turn off opening Game Bar with your controller.</p>
      <p class="pc-ask-dim">Popped can't change these for you. Want to keep them? Choose other buttons for the companion instead.</p>
      <div class="pc-ask-b"><button class="pc-ask-t">Got it</button></div></div>`);
    $(".pc-ask-t", ov).onclick = P.closeOverlay;
  };
};
CUSTOM.padSteam = async el => {
  if (!P.IS_APP) { el.innerHTML = `<span class="sh-dim">Works in the app</span>`; return; }
  const info = await P.api.pad_info();
  if (info.steam) { el.innerHTML = `<span>On: Popped was started through Steam</span>`; return; }
  el.innerHTML = `<button class="sh-btn ghost">How to add it…</button>`;
  $("button", el).onclick = () => {
    const ov = P.overlay(`<div class="pc-ask"><h3>Add Popped to Steam</h3>
      <p>1. Click Add to Steam. In Steam's window, choose Browse and pick Popped.exe (Show Popped.exe opens its folder).</p>
      <p>2. Start Popped from your Steam library. If it's already open, that one closes and the new one takes over.</p>
      <p>3. In Steam, right-click Popped › Properties › Controller to change what the buttons do.</p>
      <p class="pc-ask-dim">Steam then shows Popped as the game you're playing. Popped itself ignores that.</p>
      <div class="pc-ask-b">${info.exe ? `<button class="pc-ask-q">Show Popped.exe</button>` : ""}<button class="pc-ask-t">Add to Steam</button></div></div>`);
    const exe = $(".pc-ask-q", ov); if (exe) exe.onclick = () => P.api.show_exe();
    $(".pc-ask-t", ov).onclick = () => P.actions.openUrl("steam://AddNonSteamGame");
  };
};
