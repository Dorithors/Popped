/* Popped core: the ready-made themes. Each has its tint, accent, lettering and a scene drawn from its own colours
 * (so it follows dark, light and your own accent). Shapes are in looks/shelf/themes.css. */
(() => {
"use strict";
const P = window.Popped;

/* Same "random" every time, so stars don't jump around. */
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const n1 = v => Math.round(v * 10) / 10;
const svg = (w, h, body, fit = "xMidYMax slice") => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="${fit}">${body}</svg>`)}")`;
const scene = body => `${svg(1600, 900, body)} center bottom / cover no-repeat`;
const tile = (w, h, body) => `${svg(w, h, body)} 0 0 / ${w}px ${h}px`;

const CUP = "M28 12H72V20H88C88 40 80 50 68 52C64 62 58 66 54 67V78H66V88H34V78H46V67C42 66 36 62 32 52C20 50 12 40 12 20H28ZM20 27C21 37 25 42 29 44C28 39 28 33 28 27ZM80 27H72C72 33 72 39 71 44C75 42 79 37 80 27Z";
const PIXELS = ["..#########..", "###.#####.###", "#.#.#####.#.#", "#.#.#####.#.#", ".##.#####.##.", "...#######...", "....#####....", ".....###.....", "......#......", "......#......", "....#####....", "...#######..."];
const pixelCup = (x, y, s, fill) => PIXELS.map((row, j) => [...row].map((c, i) => c === "#" ? `<rect x="${x + i * s}" y="${y + j * s}" width="${s}" height="${s}"/>` : "").join("")).join("").replace(/^/, `<g fill="${fill}">`) + "</g>";

/* tone(n, colour) = a bit of a colour on the background, never too strong to read text on.
 * spark(n, colour) = the same without that limit, for thin lines and small dots.
 * mode = always dark or always light, fixed = its own colours, so no accent of yours. */
P.THEMES = [
  { id: "", name: "Popped", about: "The normal look", accent: "#1a9fff" },

  { id: "black", name: "Black", about: "As dark as it gets", hue: 0, sat: 0, light: .42, accent: "#1a9fff" },

  { id: "glass", name: "Glass", about: "See-through windows and glossy buttons", fixed: true, mode: "light", hue: 205, sat: .6, light: 1, accent: "#0a64ad", font: `"Segoe UI", system-ui, sans-serif`,
    vars: { "--top": "#dcebf4", "--side": "#e3f0f7", "--side-2": "#eef6fa", "--row-h": "#e4f4fd", "--row-on": "#bfe7fb", "--main": "#fbfdfe", "--panel": "#ffffff", "--panel-2": "#edf5fa", "--line": "#c5d6e2", "--input": "#ffffff",
      "--t1": "#10202c", "--t2": "#243a49", "--t3": "#48606f", "--t4": "#5d7483", "--easy": "#0d7a20", "--moderate": "#8a5a00", "--hard": "#b04400", "--brutal": "#b3131b", "--gold": "#8a6400" },
    art: () => {
      const g = (id, stops, turn) => `<linearGradient id="${id}" gradientTransform="rotate(${turn})">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`;
      const s = `<defs>${g("a", [[0, "#9dffb0", 0], [.5, "#b9ffd0", .75], [1, "#48e0c0", 0]], 12)}${g("b", [[0, "#5fe9ff", 0], [.55, "#c9fbff", .7], [1, "#2a9fe0", 0]], -8)}<filter id="f"><feGaussianBlur stdDeviation="16"/></filter></defs>
        <g filter="url(#f)"><path d="M-100 640C300 300 700 820 1700 180L1700 330C900 800 420 480-100 800Z" fill="url(#a)"/><path d="M-100 300C420 620 900 100 1700 520L1700 600C980 260 480 760-100 420Z" fill="url(#b)"/></g>
        <path d="M-100 700C300 380 760 800 1700 220" fill="none" stroke="#eaffff" stroke-opacity=".55" stroke-width="2"/><path d="M-100 350C420 640 940 160 1700 540" fill="none" stroke="#eaffff" stroke-opacity=".45" stroke-width="2"/>`;
      return [`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">${s}</svg>`)}") center / cover`, "linear-gradient(160deg, #0a5a8c, #12808f 45%, #1b9a78 70%, #0b4f7d)"];
    } },

  { id: "web", name: "Old web", about: "A gaming fan site from 2001", fixed: true, mode: "light", hue: 210, sat: .6, light: 1, accent: "#0000cc", font: `Verdana, Geneva, sans-serif`,
    vars: { "--top": "#336699", "--side": "#cfe0f1", "--side-2": "#e6eef7", "--row-h": "#ffffcc", "--row-on": "#ffcc66", "--main": "#ffffff", "--panel": "#f2f6fb", "--panel-2": "#e6eef7", "--line": "#b9cde0", "--input": "#ffffff",
      "--t1": "#000000", "--t2": "#222222", "--t3": "#444444", "--t4": "#5c5c5c", "--easy": "#006600", "--moderate": "#8a5a00", "--hard": "#b04400", "--brutal": "#bb0000", "--gold": "#8a6400" },
    art: () => {
      const r = dice(5); let s = `<rect width="128" height="128" fill="#00112b"/>`;
      for (let i = 0; i < 30; i++) s += `<rect x="${Math.floor(r() * 126)}" y="${Math.floor(r() * 126)}" width="${r() > .85 ? 2 : 1}" height="${r() > .85 ? 2 : 1}" fill="${["#ffffff", "#99ccff", "#6688aa", "#445577"][Math.floor(r() * 4)]}"/>`;
      return [tile(128, 128, s)];
    } },

  { id: "desktop", name: "Desktop 95", about: "Grey windows, bevels and a taskbar", fixed: true, mode: "light", hue: 0, sat: 0, light: 1, accent: "#000080", font: `Tahoma, "Microsoft Sans Serif", sans-serif`,
    vars: { "--top": "#c0c0c0", "--side": "#c0c0c0", "--side-2": "#c0c0c0", "--row-h": "#dcdcdc", "--row-on": "#000080", "--main": "#c0c0c0", "--panel": "#c0c0c0", "--panel-2": "#d4d0c8", "--line": "#808080", "--input": "#ffffff",
      "--t1": "#000000", "--t2": "#1c1c1c", "--t3": "#3f3f3f", "--t4": "#5a5a5a", "--easy": "#005f00", "--moderate": "#6b4e00", "--hard": "#9a3300", "--brutal": "#a00000", "--gold": "#7a5c00" },
    art: () => ["linear-gradient(#008080, #008080)"] },

  { id: "handheld", name: "Handheld", about: "Four shades of green", fixed: true, mode: "light", hue: 80, sat: 1, light: 1, accent: "#1d4a22", font: `"Lucida Console", Consolas, monospace`, head: `"Popped Pixel", "Lucida Console", monospace`,
    vars: { "--top": "#8fae2c", "--side": "#a3c03a", "--side-2": "#93b130", "--row-h": "#8aa829", "--row-on": "#12330f", "--main": "#aac83e", "--panel": "#aac83e", "--panel-2": "#93b130", "--line": "#3c6b2f", "--input": "#b7d44c",
      "--t1": "#12330f", "--t2": "#163a13", "--t3": "#22491c", "--t4": "#2f5a26", "--easy": "#12330f", "--moderate": "#12330f", "--hard": "#12330f", "--brutal": "#12330f", "--gold": "#12330f" },
    art: () => ["linear-gradient(#12330f12 1px, transparent 1px) 0 0 / 4px 4px", "linear-gradient(90deg, #12330f12 1px, transparent 1px) 0 0 / 4px 4px"] },

  { id: "rpg", name: "RPG menu", about: "Blue boxes, a pointer and HP bars", fixed: true, mode: "dark", hue: 232, sat: 3, light: .9, accent: "#ffe45c", second: "#6ee06e", font: `Verdana, "Segoe UI", sans-serif`, head: `"Popped Pixel", Verdana, sans-serif`,
    dark: { "--top": "#0a0c3a", "--side": "#12166b", "--side-2": "#1b2190", "--main": "#05061c", "--panel": "#181e86", "--panel-2": "#232aa5", "--row-h": "#262eb0", "--row-on": "#2f38c8", "--line": "#5a63d8", "--input": "#0b0e48",
      "--t1": "#ffffff", "--t2": "#dfe2ff", "--t3": "#b3b9f5", "--t4": "#8d95e6" },
    art: c => {
      const r = dice(11); let s = "";
      for (let i = 0; i < 46; i++) s += `<rect x="${Math.floor(r() * 80) * 4}" y="${Math.floor(r() * 80) * 4}" width="4" height="4" fill="${c.spark(.12 + r() * .3, r() > .8 ? c.accent : c.text)}"/>`;
      return [tile(320, 320, s)];
    } },

  { id: "player", name: "Media player", about: "Brushed metal, LCD numbers and an equalizer", fixed: true, mode: "dark", hue: 225, sat: .75, light: 1, accent: "#3dff6e", second: "#ffb300", font: `Tahoma, "Segoe UI", sans-serif`,
    dark: { "--top": "#3b3f52", "--side": "#05070a", "--side-2": "#2d3040", "--main": "#33374a", "--panel": "#3a3e52", "--panel-2": "#2b2e3e", "--row-h": "#15203a", "--row-on": "#0b2fa8", "--line": "#12141c", "--input": "#05070a",
      "--t1": "#f1f3fa", "--t2": "#d2d6e6", "--t3": "#b4bad0", "--t4": "#9299b4" },
    art: () => ["repeating-linear-gradient(0deg, #ffffff0a 0 1px, #00000012 1px 2px, transparent 2px 3px)", "linear-gradient(100deg, #4a4f66, #2c3042 30%, #43485e 55%, #262a3a 80%, #3a3f54)"] },

  { id: "terminal", name: "Terminal", mode: "dark", about: "An old green screen", hue: 135, sat: .8, light: .42, accent: "#35e06f", second: "#b6ff6a", font: `"Cascadia Mono", Consolas, monospace`,
    dark: { "--t1": "#c4f5d0", "--t2": "#8fd3a3", "--t3": "#62a878", "--t4": "#437a55" },
    art: c => {
      const cup = PIXELS.map((r, j) => `<text x="1090" y="${330 + j * 34}" xml:space="preserve">${r.replace(/\./g, " ").replace(/#/g, "#")}</text>`).join("");
      return [`repeating-linear-gradient(0deg, transparent 0 2px, ${c.alpha(c.light ? "#000000" : "#000000", c.light ? .035 : .28)} 2px 4px)`,
        scene(`<g fill="${c.tone(.2)}" font-family="Consolas,monospace" font-size="34" font-weight="700">${cup}</g>`),
        `radial-gradient(ellipse at 50% 45%, ${c.tone(.1)}, ${c.main} 75%)`];
    } },

  { id: "arcade", name: "Arcade", mode: "dark", about: "Neon lines and pixel trophies", hue: 250, sat: 1.6, light: .62, accent: "#ffd23f", second: "#ff3e7f", head: `"Bahnschrift SemiBold", Bahnschrift, "Segoe UI", sans-serif`,
    art: c => {
      const r = dice(77), pink = c.spark(.8, c.second), dim = c.spark(.34, c.second); let g = "";
      for (let i = -22; i <= 22; i++) g += `M${800 + i * 22} 640L${800 + i * 190} 900`;
      for (let i = 0; i < 10; i++) { const y = 640 + 260 * (i / 9) ** 2.2; g += `M0 ${n1(y)}H1600`; }
      let stars = ""; for (let i = 0; i < 90; i++) { const s = 2 + Math.floor(r() * 3); stars += `<rect x="${Math.round(r() * 400) * 4}" y="${Math.round(r() * 155) * 4}" width="${s}" height="${s}" fill="${c.spark(.25 + r() * .6, r() > .7 ? c.accent : c.text)}"/>`; }
      let sun = ""; for (let i = 0; i < 12; i++) { const y = 400 + i * 20, w = Math.sqrt(Math.max(0, 200 ** 2 - (y + 8 - 600) ** 2)); sun += `<rect x="${n1(800 - w)}" y="${y}" width="${n1(2 * w)}" height="${18 - i * 1.1}" fill="${c.tone(.16 + i * .025, i < 6 ? c.accent : c.second)}"/>`; }
      return [scene(`${stars}<rect y="640" width="1600" height="260" fill="${c.main}"/>${sun}<path d="${g}" stroke="${dim}" stroke-width="2" fill="none"/><path d="M0 640H1600" stroke="${pink}" stroke-width="3"/>${pixelCup(120, 420, 9, c.tone(.24))}${pixelCup(1365, 420, 9, c.tone(.24))}`)];
    } },

  { id: "platinum", name: "Platinum", about: "The trophy room. You found all eight!", secret: true, fixed: true, mode: "dark", hue: 348, sat: .7, light: .62, accent: "#e3bd62", second: "#dfe8f2", font: `"Segoe UI", system-ui, sans-serif`, head: `"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`,
    dark: { "--top": "#1c0d0a", "--side": "#190a0d", "--side-2": "#241014", "--main": "#1d070d", "--panel": "#1a0a0e", "--panel-2": "#2a1218", "--row-h": "#34161d", "--row-on": "#4a2028", "--line": "#4d3626", "--input": "#12060a",
      "--t1": "#f6efe4", "--t2": "#ded0c2", "--t3": "#b9a596", "--t4": "#917d71", "--gold": "#dfe8f2" },
    art: c => {
      const FOLD = 100, cup = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="${CUP}" fill="${c.tone(.24, "#b9c6d4")}"/><path d="M34 16H42V46C37 42 34 34 34 16Z" fill="${c.tone(.34, "#dfe8f2")}"/></g>`;
      const beam = (x, w) => `<path d="M${x - 26} -20H${x + 26}L${x + w} 900H${x - w}Z" fill="url(#b)"/>`;
      const stand = x => `<path d="M${x - 105} 770H${x + 105}V786H${x - 105}ZM${x - 88} 786H${x + 88}V900H${x - 88}Z" fill="${c.tone(.3, "#5d3320")}"/><path d="M${x - 105} 770H${x + 105}" stroke="${c.spark(.5)}" stroke-width="2"/><rect x="${x - 42}" y="812" width="84" height="26" rx="2" fill="${c.tone(.4)}"/><ellipse cx="${x}" cy="770" rx="98" ry="12" fill="#fff2cf" opacity=".1"/>`;
      return [scene(`<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9b8" stop-opacity=".17"/><stop offset="1" stop-color="#ffe9b8" stop-opacity=".015"/></linearGradient></defs>${[170, 800, 1430].map((x, i) => beam(x, i === 1 ? 330 : 210)).join("")}${stand(170)}${stand(1430)}${cup(87, 606, 1.87)}${cup(1347, 606, 1.87)}`),
        "radial-gradient(ellipse at 50% 30%, transparent 35%, #0009)",
        `linear-gradient(90deg, #0000 0, #0005 22%, #0007 34%, #0000 58%, ${c.alpha("#ff9aa8", .07)} 76%, #0000) 0 0 / ${FOLD}px 100%`, `linear-gradient(90deg, #0003, #0000 40%, #0004 70%, #0003) 0 0 / ${FOLD * 1.7}px 100%`];
    } },
];

/* Filters for covers: Dots = four greens with a dot pattern, Bits = big pixels, Lcd = four greens. */
const pixels = (n, src, out) => `<feFlood x="0" y="0" width="1" height="1" result="p"/><feComposite in="p" in2="p" width="${n}" height="${n}"/><feTile result="g0"/><feOffset in="g0" dx="${n >> 1}" dy="${n >> 1}" result="g1"/><feComposite in="${src}" in2="g1" operator="in"/><feMorphology operator="dilate" radius="${n >> 1}" result="${out}"/>`;
const RGB = ["R", "G", "B"], each = f => `<feComponentTransfer>${RGB.map((c, i) => f(c, i)).join("")}</feComponentTransfer>`;
const GREY = `<feColorMatrix values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/>${each(c => `<feFunc${c} type="gamma" exponent=".75"/>`)}`;
const STEPS = [[18, 51, 15], [60, 107, 47], [124, 158, 44], [184, 212, 78]];
const greens = each((c, i) => `<feFunc${c} type="discrete" tableValues="${STEPS.map(s => (s[i] / 255).toFixed(3)).join(" ")}"/>`);
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const bayer = n => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${4 * n}" height="${4 * n}" shape-rendering="crispEdges">${BAYER.map((r, y) => r.map((v, x) => { const g = Math.round(v / 15 * 255); return `<rect x="${x * n}" y="${y * n}" width="${n}" height="${n}" fill="rgb(${g},${g},${g})"/>`; }).join("")).join("")}</svg>`)}`;
const filter = (id, body) => `<filter id="pcfx${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${body}</filter>`;
const FX = `<svg width="0" height="0" style="position:fixed;top:0;left:0" aria-hidden="true"><defs>
${filter("Dots", `${GREY}<feOffset result="g"/>${pixels(3, "g", "big")}<feImage href="${bayer(3)}" x="0" y="0" width="12" height="12" preserveAspectRatio="none"/><feTile result="d"/><feComposite in="big" in2="d" operator="arithmetic" k2="1" k3=".26" k4="-.13"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1"/>${greens}`)}
${filter("Lcd", GREY + greens)}
${filter("Bits", pixels(3, "SourceGraphic", "o") + each(c => `<feFunc${c} type="discrete" tableValues="0 .14 .28 .42 .57 .71 .85 1"/>`))}</defs></svg>`;
const addFx = () => document.body.insertAdjacentHTML("beforeend", FX);
if (globalThis.document) document.body ? addFx() : addEventListener("DOMContentLoaded", addFx);
})();
