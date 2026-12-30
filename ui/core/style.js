/* Popped core: your own style. An accent colour, ready-made themes, a background, font, spacing and CSS.
 *
 * Everything is kept as "popped.style" (and "popped.css") and turned into one <style>. The colours come
 * from the stylesheets themselves: greys get the theme's tint, blues get the accent, the rest stays. */
(() => {
"use strict";
const P = window.Popped, api = window.Popped.api, S = P.state, root = document.documentElement;

P.DENSITY = [["compact", "Compact"], ["", "Normal"], ["roomy", "Roomy"]];
const CSS_MAX = 40000;
P.MIX_MAX = 5;

/* ---------- colours ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function parse(text) {   // "#rgb", "#rrggbb" or "rgb(a)" to [r, g, b, a].
  const t = String(text).trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join("") : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1); }
  m = /^rgba?\(([^)]+)\)$/.exec(t);
  if (!m) return null;
  const n = m[1].split(/[\s,/]+/).map(Number);
  return n.length >= 3 && n.every(isFinite) ? [n[0], n[1], n[2], n[3] ?? 1] : null;
}
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  if (!d) return [0, 0, l];
  const h = hi === r ? (g - b) / d + (g < b ? 6 : 0) : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h, s, l) {
  s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4), 1];
}
const css = c => c[3] < 1 ? `rgba(${c.slice(0, 3).join(", ")}, ${c[3]})` : "#" + c.slice(0, 3).map(v => v.toString(16).padStart(2, "0")).join("");
const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const mix = (a, b, n) => [0, 1, 2].map(i => Math.round(a[i] * n + b[i] * (1 - n))).concat(1);
/* Lighter or darker until it's readable on bg. */
function readable(c, bg, least) {
  let [h, s, l] = toHsl(c);
  const step = lum(bg) < .4 ? .02 : -.02;
  for (let i = 0; i < 50 && contrast(c, bg) < least; i++) { l = clamp(l + step, 0, 1); c = fromHsl(h, s, l); }
  return c;
}
/* Your colour, readable as text on the page. */
P.textColour = hex => css(readable(parse(hex) || [154, 163, 173, 1], parse(getComputedStyle(root).getPropertyValue("--main").trim()) || [27, 40, 56, 1], 4));

/* Every colour of the look, dark and light, as the stylesheets have it. "--t66c0f4" is #66c0f4 in dark. */
function palette() {
  const dark = {}, light = {}, islands = [];
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
    if (sheet.ownerNode?.id?.startsWith("pcStyle")) continue;
    for (const r of rules) {
      const sel = r.selectorText || "";
      if (sel.startsWith(":where(") && r.style?.getPropertyValue("--t1")) { islands.push(sel); continue; }   // Drawn over game art: always dark.
      if (!/^:root(\[data-look~?="\w+"\])?(\[data-theme="light"\])?$/.test(sel)) continue;
      const to = sel.includes("light") ? light : dark;
      for (const k of r.style) if (k.startsWith("--")) to[k] = r.style.getPropertyValue(k).trim();
    }
  }
  for (const k of Object.keys(light)) {
    const m = /^--[kc]?[bt]([0-9a-f]{6})(?:a(\d+))?$/.exec(k);
    if (m && !dark[k]) { const c = parse("#" + m[1]); if (m[2]) c[3] = +m[2] / 100; dark[k] = css(c); }
  }
  return { dark, light, islands };
}
/* The companion's names for the same colours. */
const COMPANION = { "--c-bg": "--main", "--c-top": "--side", "--c-line": "--line", "--c-t1": "--t1", "--c-t2": "--t2", "--c-t3": "--t3", "--c-t4": "--t4", "--c-green": "--easy", "--c-gold": "--gold" };
function recolour(from, st, isLight) {
  const th = st.mix ? mixTint(st.mix) : P.THEMES.find(t => t.id === st.theme) || P.THEMES[0];
  const acc = !th.fixed && st.accent || (th.id ? th.accent : ""), out = {};
  const isText = k => /^--(c-)?t\d$|^--[kc]?t[0-9a-f]{6}|^--unknown$/.test(k);
  const tint = (c, k) => {
    const [h, s, l] = toHsl(c);
    if (!(s < .1 || (h > 185 && h < 235 && s < .45))) return null;                // Not a grey.
    const d = fromHsl(th.hue, s * th.sat, isLight || l > .5 || isText(k) ? l : l * th.light); d[3] = c[3]; return d;
  };
  const own = isLight ? th.vars : th.dark;
  if (th.id) for (const [k, v] of Object.entries(from)) { const c = parse(v), d = c && tint(c, k); if (d) out[k] = css(d); }
  Object.assign(out, own);
  for (const [k, v] of Object.entries(COMPANION)) if (own?.[v]) out[k] = own[v];
  if (acc) {
    let main = parse(out["--main"] || from["--main"] || from["--c-bg"]) || [27, 33, 41, 1];
    const text = parse(out["--t3"] || from["--t3"]);
    if (st.mix && text) {
      const stops = mixStops(st.mix, main, text, isLight);
      out["--mix"] = `linear-gradient(${st.mix.angle}deg, ${[...stops, stops.at(-1)].map(css).join(", ")})`;
      main = stops.sort((a, b) => isLight ? lum(a) - lum(b) : lum(b) - lum(a))[0];   // The hardest one to read on.
    } else if (th.art && text) {
      const used = [main], bg = main, t1 = parse(out["--t1"] || from["--t1"]), edge = isLight ? 3.9 : 3.6;
      const tone = (n, colour = acc) => {   // Text colours may be handed over too.
        let c = mix(parse(colour), bg, n); while (n > 0 && contrast(c, text) < edge) { n -= .02; c = mix(parse(colour), bg, Math.max(0, n)); }
        used.push(c); return css(c);
      };
      const deep = n => { const c = mix(isLight ? parse(acc) : [0, 0, 0], bg, isLight ? n * .4 : n); return isLight ? tone(n * .4) : css(c); };
      const layers = th.art({ tone, deep, spark: (n, x = acc) => css(mix(parse(x), bg, n)), main: css(bg), text: css(t1), accent: acc, second: th.second, light: isLight, alpha: (x, n) => css([...parse(x).slice(0, 3), n]) });
      out["--mix"] = `${layers.join(", ")}, linear-gradient(${css(bg)}, ${css(bg)})`;
      main = used.sort((a, b) => isLight ? lum(a) - lum(b) : lum(b) - lum(a))[0];
    }
    const top = parse(out["--top"] || from["--top"] || from["--c-top"]) || main;    // In light, the tabs are the darkest place for a blue text.
    const base = parse(acc), [ah, as] = toHsl(base), mark = css(readable(base, isLight && !th.fixed && lum(top) < lum(main) ? top : main, 3));
    for (const [k, v] of Object.entries(from)) {
      if (/^--trev/.test(k)) continue;
      const c = parse(v), [h, s, l] = c ? toHsl(c) : [];
      if (!c || !(h > 193 && h < 225 && s >= .45)) continue;                       // Not one of the blues.
      out[k] = css(readable(fromHsl(ah, Math.min(s, as), l), main, 4));
    }
    const fill = readable(base, main, 2.4), link = readable(base, main, 4.5), [h, s, l] = toHsl(fill);
    const white = contrast(fill, [255, 255, 255]) >= 2.4;
    Object.assign(out, {
      "--blue": mark, "--c-blue": mark, "--blue-2": css(link), "--c-blue2": css(link),
      "--acc": css(fill), "--acc-bar": css(fill), "--acc2": css(link), "--accrgb": fill.slice(0, 3).join(", "), "--acc2rgb": link.slice(0, 3).join(", "),
      "--acc-hi": css(fromHsl(h, s, l + (white ? .06 : .08))), "--acc-lo": css(fromHsl(h, s, l - (white ? .16 : .08))), "--acc-t": white ? "#fff" : "#14181d", "--pure": acc, "--sec": css(readable(parse(th.second || acc), main, 2.4)),
      "--heat1": css(mix(fill, main, .3)), "--heat2": css(mix(fill, main, .6)), "--heat3": css(fill), "--heat4": css(isLight ? fromHsl(h, s, l * .55) : fromHsl(h, s, l + (1 - l) * .6)),
    });
  }
  return out;
}
/* Your own mix: the greys get the average of your colours, the first one is the accent. */
function mixTint(m) {
  const all = m.colors.map(parse), n = m.strength / 100;
  const [h, s] = toHsl([0, 1, 2].map(i => all.reduce((t, c) => t + c[i], 0) / all.length));
  return { id: "mix", hue: h, sat: 1.6 * s * n, light: .9, accent: m.colors[0] };
}
/* The gradient behind everything. Every colour stays dark (or light) enough to read text on. */
function mixStops(m, main, text, isLight) {
  return m.colors.map(x => {
    const full = parse(x); let n = m.strength / 100 * (isLight ? .55 : .6), c = mix(full, main, n);
    while (n > 0 && contrast(c, text) < (isLight ? 3.6 : 3)) { n -= .02; c = mix(full, main, Math.max(0, n)); }
    return c;
  });
}
const block = (sel, vars) => `${sel} { ${Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(" ")} }\n`;
function coloursCss(st) {
  if (!st.theme && !st.accent && !st.mix) return "";
  const p = palette(), dark = recolour(p.dark, st, false), light = recolour(p.light, st, true);
  return block(`:root:root:root[data-theme="dark"]`, dark) + block(`:root:root:root[data-theme="light"]`, light)
    + p.islands.map(sel => block(sel.replace(/^:where\((.*)\)$/s, "$1"), dark)).join("");
}

/* For the colour picker: hue 0-360, saturation and brightness 0-1. */
P.hexToHsv = hex => {
  const [r, g, b] = parse(hex), hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  return [toHsl([r, g, b])[0], hi ? (hi - lo) / hi : 0, hi / 255];
};
P.hsvToHex = (h, s, v) => { const l = v * (1 - s / 2), m = Math.min(l, 1 - l); return css(fromHsl(h % 360, m ? (v - l) / m : 0, l)); };
/* Colours that go together: two or three hues next to or across from each other. */
P.surpriseMix = () => {
  const h = Math.random() * 360, step = [30, 45, 60, 120, 150][Math.floor(Math.random() * 5)], n = 2 + Math.floor(Math.random() * 2);
  return { colors: Array.from({ length: n }, (_, i) => P.hsvToHex(h + i * step, .55 + Math.random() * .4, .55 + Math.random() * .4)), angle: Math.floor(Math.random() * 24) * 15, strength: 60 + Math.floor(Math.random() * 9) * 5 };
};

/* A theme's main colours as a style attribute, for the previews in Settings. */
P.themeVars = (id, isLight) => {
  const th = P.THEMES.find(t => t.id === id), p = palette(), from = isLight ? p.light : p.dark;
  const v = { "--acc": th.accent, "--mix": "var(--main)", ...from, ...recolour(from, { theme: id }, isLight) };
  return ["--main", "--top", "--side", "--panel", "--line", "--t1", "--t3", "--acc", "--accrgb", "--sec", "--mix"].filter(k => v[k]).map(k => `${k}: ${v[k]};`).join(" ");
};

/* ---------- font ---------- */
const fontName = v => String(v || "").replace(/[^\p{L}\p{N} .&()+_-]/gu, "").slice(0, 80);
const themeOf = st => st.mix ? null : P.THEMES.find(t => t.id === st.theme);
const fontCss = st => {
  const th = themeOf(st), own = st.font && `"${st.font}", "Segoe UI", system-ui, sans-serif`, f = own || th?.font, h = own || th?.head || th?.font;
  return f || h ? `:root { ${f ? `--font: ${f}; ` : ""}${h ? `--font-h: ${h};` : ""} }\n` : "";
};

/* ---------- background ---------- */
/* bg = { from: "file" | "latest" | appid, where: "home" | "app", blur, dim }, or null. */
let shown = null, testImage = "";
async function bgPictures(bg) {
  if (bg.from === "file") return testImage ? [testImage] : P.artBase && P.background ? [`${P.artBase}/background?v=${P.background}`] : [];
  if (!S.has_data) return [];
  const games = (await P.data.lib()).games;
  const g = bg.from === "latest" ? games.filter(x => x.last_played).sort((a, b) => b.last_played - a.last_played)[0] : games.find(x => x.appid === +bg.from);
  return g ? P.artSrc(g, "hero").slice(0, P.artBase ? 1 : 3) : [];
}
function bgCss(bg, pictures) {
  if (!pictures.length) return "";
  return `html[data-bg][data-pic] body::before { background-image: ${pictures.map(u => `url("${u.replace(/["\\\n]/g, encodeURIComponent)}")`).join(", ")}; filter: blur(${bg.blur}px); inset: ${-2 * bg.blur}px; }
html[data-bg][data-pic] body::after { opacity: ${bg.dim / 100}; }\n`;
}
function markBg() {
  const bg = shown?.bg, home = P.route ? P.route.name === "home" : /^#\/home|^$/.test(location.hash);
  const pic = !!(bg && shown.hasBg && (bg.where === "app" || home)) && !window.POPPED_NO_BOOT;
  const skin = shown && themeOf(shown);
  skin?.art ? root.dataset.skin = skin.id : delete root.dataset.skin;
  root.toggleAttribute("data-pic", pic);
  root.toggleAttribute("data-bg", pic || (!!shown?.mix || !!(shown && themeOf(shown)?.art)) && !window.POPPED_NO_BOOT);   // See-through bars and panels.
}

/* ---------- your own CSS ---------- */
/* Nothing in it may load from the internet, so only pictures inside the CSS itself (data:) stay. */
P.cleanCss = text => {
  const sheet = new CSSStyleSheet(); let dropped = 0;
  try { sheet.replaceSync(String(text || "").slice(0, CSS_MAX)); } catch (e) { return { css: "", dropped: 0 }; }
  const plain = v => v.replace(/\\([0-9a-f]{1,6})\s?/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ""; } }).replace(/\\/g, "").replace(/\/\*.*?\*\//gs, "");
  const loads = v => (plain(v).match(/(?:url|src|image|image-set)\(\s*["']?[^)]{0,12}/gi) || []).some(u => !/^url\(\s*["']?(data:image\/|#)/i.test(u));
  const walk = list => {
    for (let i = list.cssRules.length - 1; i >= 0; i--) {
      const r = list.cssRules[i];
      if (r instanceof CSSImportRule || r instanceof CSSFontFaceRule || r instanceof CSSNamespaceRule) { list.deleteRule(i); dropped++; continue; }
      if (r.style) for (const k of [...r.style]) if (loads(r.style.getPropertyValue(k))) { r.style.removeProperty(k); dropped++; }
      if (r.cssRules) walk(r);
    }
  };
  walk(sheet);
  const left = [...sheet.cssRules].map(r => r.cssText).join("\n");
  return loads(left) ? { css: "", dropped: dropped + 1 } : { css: left, dropped };   // Anything missed: use none of it.
};

/* ---------- kept style ---------- */
/* Only known, valid values, whatever is in the file. */
/* The secret theme comes with all eight easter eggs (looks/shelf/eggs.js). */
P.EGGS = ["glass", "web", "desktop", "handheld", "rpg", "player", "terminal", "arcade"];
P.eggsFound = () => { const f = P.kept("shelf.eggs").split(","); return P.EGGS.filter(x => f.includes(x)); };
P.secretFound = () => P.eggsFound().length === P.EGGS.length;
P.cleanStyle = raw => {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}, b = s.bg && typeof s.bg === "object" ? s.bg : null;
  const num = (v, a, z, d) => Number.isFinite(+v) && v !== null ? clamp(Math.round(+v), a, z) : d;
  const m = s.mix && typeof s.mix === "object" ? s.mix : null;
  const colors = (Array.isArray(m?.colors) ? m.colors : []).filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, P.MIX_MAX).map(c => c.toLowerCase());
  const from = b && (b.from === "file" || b.from === "latest" ? b.from : num(b.from, 1, 2 ** 31, 0));
  return {
    theme: P.THEMES.some(t => t.id === s.theme && (!t.secret || P.secretFound())) ? s.theme : "",
    accent: /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent.toLowerCase() : "",
    mix: colors.length ? { colors, angle: num(m.angle, 0, 360, 135), strength: num(m.strength, 0, 100, 80) } : null,
    font: fontName(s.font), density: ["compact", "roomy"].includes(s.density) ? s.density : "",
    bg: from ? { from, where: b.where === "home" ? "home" : "app", blur: num(b.blur, 0, 40, 8), dim: num(b.dim, 30, 95, 75) } : null,
  };
};
P.style = () => { try { return P.cleanStyle(JSON.parse(P.kept("popped.style", "{}"))); } catch (e) { return P.cleanStyle(null); } };

function put(id, text) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement("style"); el.id = id; document.head.append(el); }
  if (el.textContent !== text) el.textContent = text;
  if (el !== document.head.lastElementChild && id === "pcStyleOwn") document.head.append(el);   // Yours goes last.
}
/* A theme can be only dark or only light. Your own choice comes back with another theme. */
/* The drawn themes and light are made for Shelf. Couch takes your colours, font and background. */
const couch = () => (root.dataset.look || "").includes("couch");
function useMode(st) {
  const mode = couch() ? "dark" : !st.mix && P.THEMES.find(t => t.id === st.theme)?.mode || "";
  if ((P.skinMode || "") === mode) return;
  P.skinMode = mode; P.setTheme(localStorage.getItem("popped.theme") || "dark");
}
let turn = 0;
async function draw(st, own, save) {
  if (couch()) st = { ...st, theme: "" };
  const mine = ++turn;
  shown = { ...st, hasBg: false };
  useMode(st);
  st.density ? root.dataset.density = st.density : delete root.dataset.density;
  const base = coloursCss(st) + fontCss(st);
  put("pcStyle", base + (document.getElementById("pcStyle")?._bg || ""));
  put("pcStyleOwn", window.POPPED_NO_BOOT ? "" : P.cleanCss(own).css);
  let bg = "";
  if (st.bg && !window.POPPED_NO_BOOT) { try { bg = bgCss(st.bg, await bgPictures(st.bg)); } catch (e) { /* no library yet */ } }
  if (mine !== turn) return;
  shown.hasBg = !!bg;
  put("pcStyle", base + bg); document.getElementById("pcStyle")._bg = bg;
  markBg();
  if (save) try { localStorage.setItem("popped.styleNow", JSON.stringify({ css: base + (bg.length < 5000 ? bg : ""), bg: bg ? st.bg.where : "" })); } catch (e) { /* ignore */ }
}
const drawKept = () => draw(P.style(), P.kept("popped.css"), true);
P.drawStyle = drawKept;
P.setStyle = patch => { P.keep("popped.style", JSON.stringify(P.cleanStyle({ ...P.style(), ...patch }))); return drawKept(); };

/* Shows a style first and asks if you want it. Goes back by itself, so CSS can never lock you out. */
P.tryStyle = async (st, own, image = "") => {
  testImage = image;
  draw(P.cleanStyle(st), own, false);
  const keep = await askKeep("Keep this style?");
  testImage = ""; if (!keep) drawKept();
  return keep;
};
const askKeep = text => new Promise(res => {
  document.getElementById("pcTry")?.remove();
  const host = document.createElement("div"); host.id = "pcTry";
  host.style.cssText = "all:initial!important;position:fixed!important;left:0!important;right:0!important;bottom:56px!important;z-index:2147483647!important;display:flex!important;justify-content:center!important;pointer-events:none!important";
  const box = host.attachShadow({ mode: "closed" });   // Page CSS can't reach in here.
  box.innerHTML = `<div style="pointer-events:auto;display:flex;align-items:center;gap:12px;padding:12px 16px;background:#23272f;color:#fff;font:14px 'Segoe UI',sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.6)">
    <span></span><button data-y style="border:0;padding:8px 16px;background:#1a6fb0;color:#fff;font:600 13px 'Segoe UI',sans-serif;cursor:pointer">Keep it</button>
    <button data-n style="border:0;padding:8px 16px;background:#3d4450;color:#fff;font:13px 'Segoe UI',sans-serif;cursor:pointer">Go back</button></div>`;
  let left = 20;
  const say = () => { box.querySelector("span").textContent = `${text} Goes back in ${left} s.`; };
  const end = keep => { clearInterval(timer); host.remove(); res(keep); };
  const timer = setInterval(() => { left--; left > 0 ? say() : end(false); }, 1000);
  box.querySelector("[data-y]").onclick = () => end(true); box.querySelector("[data-n]").onclick = () => end(false);
  say(); root.append(host);
});

/* ---------- theme files ---------- */
P.styleToFile = (name, st, own) => ({ popped_theme: 1, name, ...st, css: own || "" });
P.readThemeFile = text => {
  let d; try { d = JSON.parse(text); } catch (e) { d = null; }
  if (!d || typeof d !== "object" || d.popped_theme !== 1) return null;
  const image = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(d.image || "") ? d.image : "", style = P.cleanStyle(d);
  if (style.bg?.from === "file" && !image) style.bg = null;
  const own = P.cleanCss(typeof d.css === "string" ? d.css : "");
  return { name: String(d.name || "").slice(0, 60), style, css: own.css, dropped: own.dropped, image };
};

/* ---------- presets (presets.py) ---------- */
/* What the page keeps, for saving a preset. */
P.keptAll = () => Object.fromEntries(Object.keys(localStorage).filter(k => /^(shelf\.|popped\.(style|css)$)/.test(k)).map(k => [k, localStorage.getItem(k)]));
async function switched(r) {
  if (!r.ok) { P.toast(r.message); return false; }
  await api.save_view(r.view);   // Before the reload reads it.
  for (const [k, v] of Object.entries(r.view)) v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
  localStorage.removeItem("popped.styleNow");
  location.reload();
  return true;
}
P.usePreset = async p => {
  const r = await api.preset_use(p.id, P.keptAll());
  if (r.ok) localStorage.setItem("popped.newPreset", JSON.stringify({ id: p.id, name: p.name, ask: r.theirs }));
  return switched(r);
};
P.undoPreset = async () => { localStorage.removeItem("popped.newPreset"); return switched(await api.preset_undo()); };
/* After the reload. Someone else's preset asks first, and goes back by itself. */
P.on("booted", async () => {
  let p = null; try { p = JSON.parse(localStorage.getItem("popped.newPreset")); } catch (e) { /* ignore */ }
  if (!p || window.POPPED_NO_BOOT) return;
  if (!p.ask) { localStorage.removeItem("popped.newPreset"); return P.toast(`${p.name} is on!`); }
  if (!await askKeep(`Keep “${p.name}”?`)) return P.undoPreset();
  localStorage.removeItem("popped.newPreset");
  api.preset_change(p.id, "keep");
});

/* ---------- start ---------- */
/* Last time's result first, so the window opens in your colours. */
try {
  const now = JSON.parse(localStorage.getItem("popped.styleNow") || "{}"), st = P.style();
  if (now.css) put("pcStyle", now.css);
  if (st.density) root.dataset.density = st.density;
  useMode(st);
  shown = { ...st, hasBg: !!now.bg }; markBg();
} catch (e) { /* ignore */ }
P.on("booted", drawKept);
P.on("nav", markBg); P.on("routed", markBg);
P.on("refreshed", () => { if (shown?.bg?.from === "latest") drawKept(); });
addEventListener("storage", e => { if (e.key === "popped.style") drawKept(); });   // The companion follows along.
})();
