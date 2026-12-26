/* Keyboard shortcuts: every action with a key, the key handler, and recording a new key (Settings › Keyboard shortcuts).
   A key is text like "Ctrl+K", "F5" or "/". "" means no key. Your own keys are in settings.keys {id: key};
   the companion's is settings.companion.hotkey. Global ones work in every app and are registered by Python. */
"use strict";
(() => {
const P = window.Popped, S = P.state;

/* ---------------- actions ---------------- */
const page = (id, label, def, route = id) => ({ id, group: "Pages", label, def, run: () => P.go(route) });
const onGame = (id, label) => ({ id: "game_" + id, group: "Game page", label, def: "", run: () => P.currentLook()?.gameKey?.(id) });
P.KEYS = [
  { id: "search", group: "General", label: "Search everything", def: "Ctrl+K", run: () => P.openSearch() },
  { id: "page_search", group: "General", label: "Search this page, or everything", def: "/", run: () => {
    const own = P.currentLook()?.pageSearch?.();   // The look's search box for this page.
    if (own) { own.focus(); own.select?.(); } else P.openSearch();
  } },
  { id: "refresh", group: "General", label: "Refresh from Steam", def: "F5", run: () => { if (S.has_data) P.actions.refresh(false); } },
  { id: "shortcuts", group: "General", label: "Show the list of shortcuts", def: "?", run: () => P.showShortcuts() },
  { id: "back", group: "Pages", label: "Back", def: "Alt+Left", repeat: true, run: () => P.back() },
  { id: "forward", group: "Pages", label: "Forward", def: "Alt+Right", repeat: true, run: () => P.forward() },
  page("home", "Home", "1"), page("store", "Store", "2"), page("library", "Library", "3"),
  page("wishlist", "Wishlist", "4"), page("stats", "Popped profile", "5", "popped"), page("friends", "Friends", "6"),
  page("me", "Your profile", ""), page("next", "What should I hunt next?", ""), page("calendar", "Calendar", ""),
  page("downloads", "Downloads", ""), page("challenges", "Friend challenges", ""), page("settings", "Settings", ""),
  onGame("play", "Play or install"), onGame("track", "Playing or no status"), onGame("store", "Store page"),
  { id: "bigger", group: "Window", label: "Bigger text", def: "Ctrl+Plus", also: ["Ctrl+="], repeat: true, run: () => P.stepTextSize(1) },
  { id: "smaller", group: "Window", label: "Smaller text", def: "Ctrl+-", also: ["Ctrl+_"], repeat: true, run: () => P.stepTextSize(-1) },
  { id: "normal", group: "Window", label: "Normal text size", def: "Ctrl+0", run: () => P.stepTextSize(0) },
  ...(P.IS_APP ? [{ id: "fullscreen", group: "Window", label: "Full screen on or off", def: "F11", run: () => P.fullScreen() }] : []),
  { id: "theme", group: "Window", label: "Switch between light and dark", def: "", run: () => {
    const t = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    P.setSetting("theme", t); P.setTheme(t);
  } },
  { id: "low_res", group: "Window", label: "Low-resource mode on or off", def: "", run: () => {
    const on = P.lowRes || S.settings.low_res === "always";
    P.setSetting("low_res", on ? "off" : "always");
    P.toast(on ? "Low-resource mode is off" : "Low-resource mode is on");
  } },
  { id: "companion", group: "Anywhere, also in a game", label: "Open or close the in-game companion", def: "Ctrl+Shift+Tab", global: true, path: "companion.hotkey" },
  { id: "window", group: "Anywhere, also in a game", label: "Show or hide Popped", def: "", global: true },
  { id: "count", group: "Anywhere, also in a game", label: "Add 1 to the top counter in the companion", def: "", global: true },
  { id: "timer", group: "Anywhere, also in a game", label: "Start or pause the top timer in the companion (a run gets a split)", def: "", global: true },
];
const byId = id => P.KEYS.find(a => a.id === id);
const pathOf = a => a.path || "keys." + a.id;
P.keyOf = id => {
  const a = byId(id), v = a.path ? S.settings.companion?.hotkey : S.settings.keys?.[id];
  return typeof v === "string" ? v : a.def;
};
P.setKey = (id, key) => P.setSetting(pathOf(byId(id)), key);

/* ---------------- showing keys ---------------- */
const SHOWN = { Plus: "+", "-": "−", Left: "←", Right: "→", Up: "↑", Down: "↓" };
const parts = key => key ? key.split("+").filter(Boolean).map(p => SHOWN[p] || p) : [];
P.keyText = id => parts(P.keyOf(id)).join("+");
/* For button titles: " (Ctrl+K)", or nothing without a key. */
P.keyHint = id => P.keyText(id) ? ` (${P.keyText(id)})` : "";
P.keyCaps = key => parts(key).map(p => `<kbd>${P.esc(p)}</kbd>`).join("");
P.showShortcuts = () => {
  let group = "";
  const rows = P.KEYS.filter(a => P.keyOf(a.id)).map(a => {
    const h = a.group !== group ? `<h4>${P.esc(group = a.group)}</h4>` : "";
    return `${h}<dt>${P.keyCaps(P.keyOf(a.id))}</dt><dd>${P.esc(a.label)}</dd>`;
  }).join("");
  const ov = P.overlay(`<h3>Keyboard shortcuts</h3><dl class="pc-keys">${rows}<h4>Always</h4>
    <dt><kbd>Esc</kbd></dt><dd>Close a menu or panel</dd><dt>Mouse side buttons</dt><dd>Back and forward</dd></dl>
    <p class="pc-keys-more"><a href="#/settings/keys">Change shortcuts</a></p>`, "pc-keys-ov");
  ov.querySelector(".pc-keys-more a").onclick = () => P.closeOverlay();
};

/* ---------------- reading keys ---------------- */
const NAMES = { " ": "Space", ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", "+": "Plus" };
const NAMED = /^(F([1-9]|1\d|2[0-4])|Space|Left|Right|Up|Down|Home|End|PageUp|PageDown|Insert|Delete|Backspace|Pause|Tab|Enter|Escape)$/;
/* The key you pressed as text, or "" for only Ctrl, Shift or Alt and keys that can't be used. */
function comboOf(e) {
  let k = NAMES[e.key] || e.key || "";
  const letter = /^\p{L}$/u.test(k), named = NAMED.test(k);
  if (!named && k !== "Plus" && [...k].length !== 1) return "";
  if (letter) k = k.toUpperCase();
  // AltGr types symbols on many keyboards, so it isn't Ctrl+Alt there.
  const altGr = e.getModifierState?.("AltGraph") && !letter && !named && !/^\d$/.test(k);
  let shift = e.shiftKey && (letter || named);   // "?" already includes Shift.
  if (e.shiftKey && (e.ctrlKey || e.altKey) && !altGr && e.keyCode >= 48 && e.keyCode <= 57 && !/^(\d|Plus|[-=_])$/.test(k)) {
    k = String.fromCharCode(e.keyCode); shift = true;   // Ctrl+Shift+1 gives "!".
  }
  return [(e.ctrlKey || e.metaKey) && !altGr && "Ctrl", e.altKey && !altGr && "Alt", shift && "Shift", k].filter(Boolean).join("+");
}
/* Global keys go by their place on the keyboard (virtual key codes), like Windows does. */
const VK = { 9: "Tab", 19: "Pause", 32: "Space", 33: "PageUp", 34: "PageDown", 35: "End", 36: "Home", 37: "Left", 38: "Up", 39: "Right", 40: "Down", 45: "Insert", 192: "`" };
function globalCombo(e) {
  const c = e.keyCode;
  const k = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) ? String.fromCharCode(c) : c >= 112 && c <= 123 ? "F" + (c - 111) : VK[c];
  return k ? [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", k].filter(Boolean).join("+") : "";
}
const isModifier = e => ["Control", "Shift", "Alt", "AltGraph", "Meta"].includes(e.key);

const TAKEN = {   // Keys that typing, moving around and Windows need.
  "Ctrl+A": "selecting everything", "Ctrl+C": "copying", "Ctrl+V": "pasting", "Ctrl+X": "cutting", "Ctrl+Z": "undo", "Ctrl+Y": "redo",
  "Alt+F4": "closing the window", "Alt+Tab": "switching windows", "Ctrl+Alt+Delete": "Windows",
};
const PLAIN = /^(Shift\+)?(Space|Tab|Enter|Escape|Left|Right|Up|Down|Home|End|PageUp|PageDown|Backspace|Delete)$/;
/* Why this key can't be used, or "". */
function problem(a, key) {
  if (TAKEN[key]) return `${parts(key).join("+")} is for ${TAKEN[key]}`;
  if (!a.global) return PLAIN.test(key) ? `Add Ctrl or Alt to ${parts(key).pop()}` : "";
  const mods = key.split("+").slice(0, -1), k = key.split("+").pop();
  const single = /^(F\d+|Insert|Pause|`)$/.test(k);
  if (single) return mods.length ? "" : "This works in every app, so add Ctrl, Alt or Shift";
  return mods.length > 1 ? "" : "This works in every app, so use two of Ctrl, Alt and Shift";
}

/* Records a key for an action. show(text, isError) updates the button, done(changed) ends it. Returns a stop function. */
P.recordKey = (id, show, done) => {
  const a = byId(id);
  let over = false;
  // Python lets go of the global keys meanwhile, so you can press them here.
  if (P.IS_APP) P.api.hotkeys(true);
  const end = changed => {
    if (over) return;
    over = true;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousedown", onDown, true);
    window.removeEventListener("hashchange", stop);
    window.removeEventListener("blur", stop);
    if (P.IS_APP) P.api.hotkeys(false);
    done(changed);
  };
  const stop = () => end(false);
  const onDown = () => stop();
  const onKey = async e => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || isModifier(e)) return;
    if (e.key === "Escape") return stop();
    const key = a.global ? globalCombo(e) : comboOf(e);
    if (!key) return show("That key can't be used", true);
    const why = problem(a, key);
    if (why) return show(why, true);
    if (key === P.keyOf(id)) return stop();
    const other = P.KEYS.find(x => x !== a && P.keyOf(x.id) === key);
    if (!other) { P.setKey(id, key); return end(true); }
    stop();
    if (await P.confirmAsk("This key is already used", `<p>${P.keyCaps(key)} is the shortcut for <b>${P.esc(other.label)}</b>. Use it for <b>${P.esc(a.label)}</b> instead?</p>
        <p class="pc-ask-dim">The other shortcut is left without a key.</p>`, "Use it here")) {
      P.setKey(other.id, ""); P.setKey(id, key); done(true);
    }
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mousedown", onDown, true);
  window.addEventListener("hashchange", stop);
  window.addEventListener("blur", stop);
  return stop;
};
/* Back to the normal key, also asking when another shortcut has it now. */
P.resetKey = async id => {
  const a = byId(id), other = a.def && P.KEYS.find(x => x !== a && P.keyOf(x.id) === a.def);
  if (other) {
    if (!await P.confirmAsk("This key is already used", `<p>${P.keyCaps(a.def)} is now the shortcut for <b>${P.esc(other.label)}</b>. Give it back to <b>${P.esc(a.label)}</b>?</p>
        <p class="pc-ask-dim">The other shortcut is left without a key.</p>`, "Give it back")) return false;
    P.setKey(other.id, "");
  }
  P.setKey(id, a.def);
  return true;
};
P.resetKeys = () => P.KEYS.forEach(a => { if (P.keyOf(a.id) !== a.def) P.setKey(a.id, a.def); });
P.keyChanged = id => P.keyOf(id) !== byId(id).def;

/* ---------------- the handler ---------------- */
const typing = e => e.target.closest?.("input, textarea, select, [contenteditable]");
document.addEventListener("keydown", e => {
  if (window.POPPED_NO_BOOT || e.defaultPrevented || isModifier(e)) return;
  const key = comboOf(e);
  if (P.IS_APP && (key === "F5" || key === "Ctrl+R")) e.preventDefault();   // Never reloads the page itself.
  if (!key || !S.settings) return;
  const local = P.KEYS.filter(a => !a.global);
  const a = local.find(x => P.keyOf(x.id) === key) || local.find(x => x.also?.includes(key) && P.keyOf(x.id) === x.def);
  if (!a || (P.IS_WEB && ["bigger", "smaller", "normal"].includes(a.id))) return;   // Web demo: the browser's own zoom.
  // Keys with Ctrl or Alt and F keys always work; others not while you type or a panel is open.
  if (!/^(Ctrl|Alt)\+|^(Shift\+)?F\d+$/.test(key) && (typing(e) || document.querySelector(".pc-overlay"))) return;
  e.preventDefault();
  if (!e.repeat || a.repeat) a.run();
});
})();
