/* Share card designs: game case, trading card and one per theme. Drawn with share.js's helpers. */
"use strict";
(function () {
const P = window.Popped, K = P.cardKit, { load, img, art, cover, contain, cup, nf } = K;
const GOLD = "#e5c14a";

/* ---------- helpers ---------- */
function make(w, h, bg) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const c = cv.getContext("2d"); if (bg) { c.fillStyle = bg; c.fillRect(0, 0, w, h); }
  return [cv, c];
}
const box = (c, x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
const line = (c, x, y, w, h, stroke, t = 1) => { c.strokeStyle = stroke; c.lineWidth = t; c.strokeRect(x + t / 2, y + t / 2, w - t, h - t); };
function grad(c, x0, y0, x1, y1, ...stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => Array.isArray(s) ? g.addColorStop(s[0], s[1]) : g.addColorStop(i / (stops.length - 1), s));
  return g;
}
function round(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
let credit = true;   // "made with Popped" on the card.
function say(c, s, x, y, { size = 20, weight = 400, color = "#fff", max = 0, align = "left", font = K.FONT, space = 0 } = {}) {
  c.font = `${weight} ${size}px ${font}`; c.letterSpacing = space + "px";
  c.fillStyle = color; c.textAlign = align; c.textBaseline = "alphabetic";
  let t = String(s ?? "");
  if (!credit) t = t.replace(/^made with popped\.? ?/i, "");
  if (max) while (t.length > 1 && c.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + "…";
  c.fillText(t, x, y);
  const w = c.measureText(t).width; c.letterSpacing = "0px";
  return w;
}
/* The biggest size that fits on one line. */
function fitted(c, s, x, y, max, size, least, o = {}) {
  for (; size > least; size -= 2) { c.font = `${o.weight || 400} ${size}px ${o.font || K.FONT}`; if (c.measureText(s).width <= max) break; }
  return say(c, s, x, y, { ...o, size, max });
}
function wrap(c, s, max, lines) {
  const out = [""];
  for (const w of String(s || "").split(/\s+/)) {
    const t = out[out.length - 1] ? out[out.length - 1] + " " + w : w;
    if (c.measureText(t).width <= max) out[out.length - 1] = t; else out.push(w);
  }
  if (out.length > lines) { out.length = lines; let l = out[lines - 1]; while (l && c.measureText(l + "…").width > max) l = l.slice(0, -1); out[lines - 1] = l.trimEnd() + "…"; }
  return out;
}
/* Draws an upright picture as if it's turned away: the left and right side can have another height. */
function turned(c, src, x, w, y0, h0, y1, h1) {
  const iw = src.width, ih = src.height, n = w * 2, at = t => t * h1 / (h0 * (1 - t) + t * h1) * iw;
  for (let i = 0; i < n; i++) {
    const t = i / n, s0 = at(t), s1 = Math.min(iw, at((i + 1) / n)), e = i < n - 1 ? .5 : 0;
    c.drawImage(src, s0, 0, s1 - s0, ih, x + i / 2, y0 + (y1 - y0) * t, .5 + e, h0 + (h1 - h0) * t);
  }
}
/* A dark logo can't be read on a dark card: then the name is used. */
function bright(im) {
  if (!im) return null;
  const [, t] = make(60, 30); contain(t, im, 0, 0, 60, 30);
  const d = t.getImageData(0, 0, 60, 30).data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 90) { sum += Math.max(d[i], d[i + 1], d[i + 2]); n++; }
  return n && sum / n > 105 ? im : null;
}
let fonts;
const pixelFonts = () => fonts ||= Promise.all([["Popped Pixel", "pixel"], ["Popped LCD", "lcd"]].map(async ([name, file]) => {
  const f = new FontFace(name, `url(core/fonts/${file}.woff2)`); await f.load(); document.fonts.add(f);
})).catch(() => 0);
const PIX = '"Popped Pixel", "Lucida Console", monospace';

const hex = k => "#" + k.map(x => Math.round(x).toString(16).padStart(2, "0")).join("");
const rgbOf = color => { const [, c] = make(1, 1); c.fillStyle = "#1a9fff"; c.fillStyle = color; const h = c.fillStyle; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
/* The strongest colour in a picture. */
function glow(im) {
  if (!im) return [70, 110, 150];
  const [, t] = make(40, 40); t.drawImage(im, 0, 0, 40, 40);
  const d = t.getImageData(0, 0, 40, 40).data, sums = {};
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]], hi = Math.max(r, g, b), lo = Math.min(r, g, b); if (hi < 40) continue;
    const h = hi === lo ? 0 : hi === r ? ((g - b) / (hi - lo) + 6) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4;
    const w = (hi - lo) * hi / 255 + .5, s = sums[Math.floor(h * 2)] ||= [0, 0, 0, 0]; s[0] += r * w; s[1] += g * w; s[2] += b * w; s[3] += w;
  }
  const s = Object.values(sums).sort((a, b) => b[3] - a[3])[0]; if (!s) return [70, 110, 150];
  const k = [s[0] / s[3], s[1] / s[3], s[2] / s[3]], f = 170 / Math.max(...k, 1);
  return k.map(x => Math.round(Math.min(255, x * f)));
}
/* "accent" or "art" as [r, g, b]; null = the design's own colour. */
K.tint = (color, im) => color === "accent" ? rgbOf(getComputedStyle(document.documentElement).getPropertyValue("--acc").trim() || "#1a9fff") : color === "art" ? glow(im) : null;

/* What every design uses, for a game, your profile or your year. `cells` are the numbers, `rare` the unlocks it shows. */
const WHAT = { rarest: "Rarest", latest: "Latest", first: "First" };
const shortDay = t => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
async function facts(kind, g, o) {
  const on = k => !o.off.includes(k), p = P.state.player || {}, icon = async x => ({ ...x, im: await img(x.icon) });
  const f = { kind, g, on, shape: o.shape, what: WHAT[o.list] || "Rarest", all: [], easy: [], logo: null, done: false, date: "", genre: "", hours: null, player: on("name") ? p.name || "" : "" };
  if (kind === "game") {
    const a = g.assets || {}, all = g.achievements || [], rare = K.pick(all, o.list, 6);
    const easy = rare.length ? [] : all.filter(x => !x.achieved && x.pct != null).sort((x, y) => y.pct - x.pct).slice(0, 6);   // Nothing unlocked yet: the easiest ones.
    [f.hero, f.logo, f.cov, f.avatar, f.rare, f.easy] = await Promise.all([art(g.appid, "hero", [a.hero, a.sg_hero, a.header]), art(g.appid, "logo", [a.sg_logo]), art(g.appid, "cover", [a.cover, a.sg_cover]),
      on("name") ? img(p.avatar) : null, Promise.all(rare.map(icon)), Promise.all(easy.map(icon)), pixelFonts()]);
    Object.assign(f, { name: g.name, all, logo: bright(f.logo), got: g.unlocked || 0, total: g.total_ach || 0, done: !!g.done, pct: g.total_ach ? Math.floor(g.unlocked / g.total_ach * 100) : 0, genre: (g.genres || [])[0] || "" });
    const left = f.total - f.got;
    if (on("hours")) { f.hours = Math.round(g.playtime_h || 0); f.mins = Math.floor((g.playtime_h || 0) % 1 * 60); f.hm = Math.floor(g.playtime_h || 0); }
    if (on("date") && f.done && g.completed_at) { f.date = K.fmtDay(g.completed_at); f.day = shortDay(g.completed_at); }
    f.count = `${f.got}/${f.total}`; f.corner = f.pct + "%"; f.line = f.done ? f.total === 1 ? "The only achievement" : `All ${f.total} achievements` : `${f.got} of ${f.total} achievements`;
    f.tag = f.done ? "All clear" : `${left} to go`; f.bar = f.done ? "Everything is complete." : `${f.pct}% complete`; f.sort = [f.done ? "Perfect game" : "In progress", f.genre];
    f.trio = [[f.got, "unlocked"], [f.total, "total"], [f.pct + "%", "done"]]; f.lv = f.hours;
    f.cells = [["Achievements", f.count], f.hours != null && ["Hours", nf(f.hours)], f.done ? f.day && ["Finished", f.day] : ["Left", String(left)], f.player && ["Hunter", f.player]].filter(Boolean);
    return f;
  }
  const year = kind === "year", games = (year ? [...(g.top_games || []), ...(g.perfect || [])] : [...(g.perfect_recent || []), ...(g.most_played || [])]).slice(0, 4);
  const rare = (!year && o.list === "latest" ? g.latest : g.rarest) || []; if (year) f.what = "Rarest";
  f.rare = await Promise.all(rare.slice(0, 6).map(icon)); await pixelFonts(); f.avatar = on("name") || !year ? await img(g.avatar || p.avatar) : null; f.hero = null; f.cov = null;
  for (const x of games) if (!(f.hero = await art(x.appid, "hero"))) continue; else { f.cov = year || !f.avatar ? await art(x.appid, "cover") : f.avatar; break; }
  f.cov ||= f.avatar;
  if (year) {
    const now = new Date(), days = g.year === now.getFullYear() ? Math.ceil((now - new Date(g.year, 0, 1)) / 864e5) : 365, n = g.unlocks || 0, won = (g.perfect || []).length;
    Object.assign(f, { name: String(g.year), got: n, total: n, count: nf(n), corner: nf(n), pct: Math.min(100, Math.round((g.active_days || 0) / Math.max(1, days) * 100)), lv: null });
    f.line = `${nf(n)} unlocks in ${g.year}`; f.tag = `${nf(n)} unlocks`; f.bar = `An unlock on ${f.pct}% of the days`; f.sort = ["Year in achievements"];
    f.trio = [[n, "unlocks"], [g.games || 0, "games"], [won, "perfect"]];
    f.cells = [["Unlocks", nf(n)], ["Games", nf(g.games || 0)], ["Perfect", nf(won)], ["Active days", nf(g.active_days || 0)]];
  } else {
    const n = g.unlocked || 0;
    Object.assign(f, { name: g.name || "Me", player: g.name || "", got: n, total: n, count: nf(n), corner: `${g.avg ?? 0}%`, pct: Math.round(g.avg || 0), lv: g.level ?? null });
    if (on("hours")) { f.hours = f.hm = g.hours || 0; f.mins = null; }
    f.line = `${nf(n)} achievements, ${nf(g.perfect || 0)} perfect games`; f.tag = `${nf(g.perfect || 0)} perfect games`; f.bar = `${g.avg ?? 0}% on average`; f.sort = ["Achievement hunter", g.level != null ? `Level ${g.level}` : ""];
    f.trio = [[n, "unlocks"], [g.perfect || 0, "perfect"], [f.pct + "%", "average"]];
    f.cells = [["Achievements", nf(n)], ["Perfect games", nf(g.perfect || 0)], ["Average", `${g.avg ?? 0}%`], f.hours != null && ["Hours", nf(f.hours)]].filter(Boolean);
  }
  return f;
}

/* ---------- game case ---------- */
/* A black DVD case: the paper runs around the spine, with a plastic edge on the other sides. "hinge" is the side with the spine. */
const CW = 850, CH = 1200;
const corners = L => L ? [3, 16, 16, 3] : [16, 3, 3, 16];
function shell(hinge) {
  const [cv, c] = make(CW, CH), L = hinge === "left";
  round(c, 0, 0, CW, CH, corners(L)); c.clip();
  box(c, 0, 0, CW, CH, grad(c, L ? 0 : CW, 0, L ? CW : 0, 0, "#17181a", "#0c0d0e", "#232527"));
  return { cv, c, x: L ? 0 : 17, y: 13, w: CW - 17, h: CH - 26, L };
}
function film(s) {   // The clear sleeve over the paper.
  const { c, x, y, w, h, L } = s, at = p => L ? p : CW - p;
  c.save(); c.globalCompositeOperation = "screen";
  c.beginPath(); c.moveTo(at(0), y); c.lineTo(at(w * .6), y); c.lineTo(at(0), y + h * .5); c.closePath();
  c.filter = "blur(26px)"; c.fillStyle = grad(c, at(0), y, at(w / 2), y + h * .35, "rgba(255,255,255,.22)", "rgba(255,255,255,.03)"); c.fill(); c.filter = "none";
  box(c, x, y, w, h, grad(c, at(0), 0, at(w), 0, [0, "rgba(255,255,255,.20)"], [.018, "rgba(255,255,255,.02)"], [.975, "rgba(255,255,255,0)"], [.99, "rgba(255,255,255,.18)"], [1, "rgba(255,255,255,.03)"]));
  c.restore();
  /* The two folds where the case opens. */
  for (const p of [17, 31]) { box(c, at(p) - 2, 0, 4, CH, "rgba(0,0,0,.42)"); box(c, at(p + 3) - 1, 0, 2, CH, "rgba(255,255,255,.20)"); }
  box(c, x, y - 2, w, 3, "rgba(0,0,0,.7)"); box(c, x, y + h - 1, w, 3, "rgba(0,0,0,.7)"); box(c, at(w) - 1, y, 3, h, "rgba(0,0,0,.7)");
  box(c, x, y - 4, w, 1.5, "rgba(255,255,255,.22)"); box(c, x, y + h + 3, w, 1.5, "rgba(255,255,255,.12)");
  /* The dent for your thumb. */
  c.save(); c.beginPath(); c.ellipse(at(CW + 3), CH / 2, 15, 58, 0, 0, 7); c.fillStyle = "#050506"; c.fill(); c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 2; c.stroke(); c.restore();
  c.strokeStyle = grad(c, 0, 0, 0, CH, "rgba(255,255,255,.5)", "rgba(255,255,255,.13)", "rgba(255,255,255,.08)"); c.lineWidth = 4; round(c, 0, 0, CW, CH, corners(L)); c.stroke();
}
/* The strip along the top: gold when you're done, silver when you're not. */
const bandOf = f => f.done ? ["#f7e6a2", "#cfa32b", "#241a00"] : ["#f4f6f7", "#aab2b8", "#14181c"];
function band(c, f, x, y, w, h) {
  const [a, b] = bandOf(f); box(c, x, y, w, h, grad(c, 0, y, 0, y + h, [0, a], [.5, b], [.52, b], [1, a])); box(c, x, y + h - 3, w, 3, "rgba(0,0,0,.45)");
}
/* A plain disc: a hole, and a ring around it. */
function disc(c, x, y, r, ink) {
  c.save(); c.fillStyle = ink; c.beginPath(); for (const k of [1, .44, .36, .17]) { c.moveTo(x + r * k, y); c.arc(x, y, r * k, 0, Math.PI * 2); } c.fill("evenodd"); c.restore();
}
/* Your hours, in a box like an age rating. */
function hoursBox(c, f, x, y, s) {
  box(c, x, y, s, s * 1.2, "#0b0c0d"); box(c, x + 4, y + 4, s - 8, s * .9 - 4, "#fff"); line(c, x - 2, y - 2, s + 4, s * 1.2 + 4, "rgba(255,255,255,.85)", 2);
  let z = Math.round(s * .72); for (; z > 20; z -= 2) { c.font = `800 ${z}px ${K.FONT}`; if (c.measureText(nf(f.hours)).width <= s - 18) break; }
  say(c, nf(f.hours), x + s / 2, y + s * .46 + z * .36, { size: z, weight: 800, color: "#0b0c0d", align: "center" });
  say(c, f.hours === 1 ? "HOUR" : "HOURS", x + s / 2, y + s * 1.12, { size: Math.round(s * .2), weight: 800, align: "center", space: 2 });
}
/* A name without a logo: as big as fits, over a few lines. */
function namePlate(c, s, x, y, max, size, lines) {
  let l; for (; size > 34; size -= 4) { c.font = `800 ${size}px ${K.FONT}`; l = wrap(c, s, max, 99); if (l.length <= lines && l.length * size < 230 * (lines > 3 ? 2 : .9) && l.every(t => c.measureText(t).width <= max)) break; }
  c.font = `800 ${size}px ${K.FONT}`; l = wrap(c, s, max, lines);
  l.forEach((t, i) => say(c, t, x, y + (i - (l.length - 1) / 2) * size * 1.12 + size * .35, { size, weight: 800, align: "center", max }));
}
/* The art is taller than the case: crop the top or bottom, whichever has the least on it (the title is often there). */
function coverCrop(c, im, x, y, w, h) {
  const iw = im.naturalWidth, ih = im.naturalHeight, sh = iw * h / w * 1.05, off = ih - sh;   // 5% squeezed, so less is lost.
  if (off <= 0) return cover(c, im, x, y, w, h);
  const [, t] = make(80, 120); t.drawImage(im, 0, 0, 80, 120); const d = t.getImageData(0, 0, 80, 120).data, n = Math.max(4, Math.round(off / ih * 120) + 4);
  const busy = (a, b) => { let s = 0; for (let r = a; r < b; r++) for (let k = 0; k < 79; k++) { const i = (r * 80 + k) * 4, q = Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]) + Math.abs(d[i + 2] - d[i + 6]); if (q > 60) s += q; } return s + 1; };
  const top = busy(0, n), low = busy(120 - n, 120), cut = low ** 2 / (top ** 2 + low ** 2);
  c.drawImage(im, 0, off * cut, iw, sh, x, y, w, h);
}
/* How much hard contrast (so: text) there is in a part of the picture. */
function crowd(c, x, y, w, h) {
  const [, t] = make(60, 60); t.drawImage(c.canvas, x, y, w, h, 0, 0, 60, 60); const d = t.getImageData(0, 0, 60, 60).data; let n = 0;
  for (let i = 0; i < d.length - 4; i += 4) if (Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]) + Math.abs(d[i + 2] - d[i + 6]) > 130) n++;
  return n;
}
function caseFront(f) {
  const s = shell("left"), { c, x, y, w, h } = s, bh = 96, ink = bandOf(f)[2];
  const im = f.cov || f.hero;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (im) (f.cov ? coverCrop : cover)(c, im, x, y + bh, w, h - bh); else box(c, x, y + bh, w, h - bh, grad(c, 0, y, 0, y + h, "#3a4450", "#191e25"));
  if (!f.cov) { box(c, x, y + h * .5, w, h * .5, grad(c, 0, y + h * .5, 0, y + h, "rgba(0,0,0,0)", "rgba(0,0,0,.8)")); namePlate(c, f.name, x + w / 2, y + h * .42, w - 110, 88, 5); }
  /* The hours and the seal go at the bottom, or under the strip when the title is there. */
  const up = (bx, s) => crowd(c, bx, y + h - s - 20, s, s) > 1.4 * crowd(c, bx, y + bh + 10, s, s) + 60;
  const hy = up(40, 170) ? y + bh + 26 : y + h - 158, sy = up(x + w - 270, 250) ? y + bh + 134 : y + h - 144;
  band(c, f, x, y, w, bh);
  let t = 54 + say(c, "PC", 54, y + 73, { size: 78, weight: 900, color: ink, space: -2 }) + 18;
  disc(c, t + 30, y + 47, 30, ink); t += 78;
  say(c, f.done ? "PERFECT" : "STILL", t, y + 44, { size: 33, weight: 800, color: ink, space: 3 }); say(c, f.done ? "GAME" : "HUNTING", t, y + 77, { size: 33, weight: 400, color: ink, space: 3 });
  say(c, `${f.got}/${f.total}`, x + w - 28, y + 62, { size: 42, weight: 700, color: ink, align: "right" });
  if (f.hours) hoursBox(c, f, 60, hy, 108);
  if (f.done && f.on("seal")) {   // A foil seal.
    c.save(); c.translate(x + w - 142, sy); c.rotate(-.14);
    c.beginPath(); for (let i = 0; i <= 180; i++) { const t = i / 180 * Math.PI * 2, r = 106 + 5 * Math.cos(t * 30); c.lineTo(Math.cos(t) * r, Math.sin(t) * r); } c.closePath();
    const g = c.createConicGradient(.6, 0, 0); ["#fff0b0", "#c9971f", "#f8e396", "#b98716", "#ffeeb0", "#cf9f28", "#f6df8c", "#bd8b1a", "#fff0b0"].forEach((k, i) => g.addColorStop(i / 8, k));
    c.shadowColor = "rgba(0,0,0,.55)"; c.shadowBlur = 16; c.shadowOffsetY = 5; c.fillStyle = g; c.fill(); c.shadowColor = "transparent";
    c.strokeStyle = "rgba(70,48,0,.75)"; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 90, 0, 7); c.stroke(); c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 84, 0, 7); c.stroke();
    cup(c, -19, -72, 38, "#3a2900"); say(c, "100%", 0, 20, { size: 56, weight: 800, color: "#3a2900", align: "center" }); say(c, "COMPLETE", 0, 48, { size: 20, weight: 700, color: "#3a2900", align: "center", space: 2 });
    c.restore();
  }
  c.restore(); film(s); return s.cv;
}
/* What the back says: how your hunt went. */
function blurb(f) {
  const t = f.all.filter(x => x.achieved && x.t).sort((a, b) => a.t - b.t), [first, last] = [t[0], t[t.length - 1]];
  if (!first) return f.got ? "" : "Nothing unlocked yet. These are the easiest ones to start with!";
  const on = x => f.on("date") ? ` on ${K.fmtDay(x.t)}` : "";
  if (f.done && first !== last) return `It started with “${first.name}”${on(first)}, and ended with “${last.name}”${on(last)}.`;
  return first === last ? `It started with “${first.name}”${on(first)}.` : `It started with “${first.name}”${on(first)}. The latest one is “${last.name}”.`;
}
function caseBack(f) {
  const s = shell("right"), { c, x, y, w, h } = s, ix = x + 36, iw = w - 36 - 56, mid = ix + iw / 2, dark = a => `rgba(12,14,17,${a})`;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  box(c, x, y, w, h, "#101317");
  const im = f.hero || f.cov;
  if (im) { c.filter = "blur(40px) saturate(1.2)"; cover(c, im, x - 60, y + 300, w + 120, h - 180); c.filter = "blur(3px)"; cover(c, im, x - 6, y - 6, w + 12, 446); c.filter = "none"; }
  box(c, x, y, w, 431, grad(c, 0, y, 0, y + 431, [0, dark(.2)], [.45, dark(.5)], [.8, dark(.93)], [1, dark(1)])); box(c, x, y + 430, w, h - 430, grad(c, 0, y + 430, 0, y + h, dark(1), dark(.7)));
  c.shadowColor = "rgba(0,0,0,.7)"; c.shadowBlur = 22;
  if (f.logo) contain(c, f.logo, ix + iw * .16, y + 38, iw * .68, 180, .5); else namePlate(c, f.name, mid, y + 130, iw, 70, 3);
  fitted(c, f.done ? "You found them all!" : f.got ? `${f.total - f.got} still hiding` : "The hunt starts here", mid, y + 290, iw, 56, 30, { weight: 800, align: "center" });
  c.shadowBlur = 8; c.font = `400 27px ${K.FONT}`; wrap(c, blurb(f), iw, 3).forEach((l, i) => say(c, l, mid, y + 338 + i * 37, { size: 27, color: "#e3e8ec", align: "center" }));
  c.shadowBlur = 0;
  /* Your rarest unlocks, where a real case has its screenshots. */
  const list = (f.rare.length ? f.rare : f.easy).slice(0, 3), gap = 24, tw = (iw - 2 * gap) / 3, ty = y + 462, x0 = ix + (iw - list.length * tw - (list.length - 1) * gap) / 2;
  list.forEach((r, i) => {
    const tx = x0 + i * (tw + gap); c.imageSmoothingQuality = "high";
    c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 16; box(c, tx, ty, tw, tw, "#e9edf0"); c.shadowBlur = 0; box(c, tx + 4, ty + 4, tw - 8, tw - 8, "#1c2129");
    if (r.im) cover(c, r.im, tx + 4, ty + 4, tw - 8, tw - 8);
    c.font = `600 26px ${K.FONT}`; const nm = wrap(c, r.name, tw, 2); nm.forEach((l, k) => say(c, l, tx + tw / 2, ty + tw + 37 + k * 31, { size: 26, weight: 600, align: "center", max: tw }));
    say(c, r.pct == null ? "" : `${r.pct}% have it`, tx + tw / 2, ty + tw + 37 + nm.length * 31 + 1, { size: 23, color: "#aeb8c1", align: "center" });
  });
  /* The system requirements, but about you. */
  const ly = y + h - 322, lh = 222, bw = 236, rw = iw - bw - 20;
  box(c, ix, ly, rw, lh, dark(.75)); line(c, ix, ly, rw, lh, "rgba(255,255,255,.7)", 2); box(c, ix, ly, rw, 38, "rgba(255,255,255,.92)");
  say(c, f.done ? "WHAT IT TOOK" : "SO FAR", ix + 16, ly + 27, { size: 22, weight: 800, color: "#101317", space: 2 });
  const low = Math.min(...f.all.filter(x => x.achieved && x.pct != null).map(x => x.pct));
  [["Achievements", `${f.got} of ${f.total}`], f.hours != null && ["Time", f.hours === 1 ? "1 hour" : `${nf(f.hours)} hours`], f.done ? f.day && ["Finished", f.day] : ["Progress", `${f.pct}%`], ["Rarest", low < 101 ? `${low}%` : "None yet"], f.player && ["Hunter", f.player]].filter(Boolean).forEach(([k, v], i) => {
    const ry = ly + 69 + i * 34; say(c, k + ":", ix + 16, ry, { size: 24, color: "#aeb8c1" }); say(c, v, ix + 186, ry, { size: 24, weight: 600, max: rw - 200 });
  });
  /* The bar code: one line per achievement, thin when you don't have it. */
  const bx0 = ix + iw - bw, n = Math.min(60, f.all.length), bl = bw - 44, st = bl / Math.max(1, n); box(c, bx0, ly, bw, lh, "#fff");
  f.all.slice(0, n).forEach((a, i) => box(c, bx0 + 22 + i * st, ly + 20, st * (a.achieved ? .4 + (i * 7 % 5) * .11 : .16), 150, "#0c0e10"));
  say(c, String(f.g.appid).padStart(8, "0"), bx0 + bw / 2, ly + 202, { size: 25, color: "#0c0e10", align: "center", font: "Consolas, monospace", space: 4 });
  /* The small print. */
  const by = y + h - 40, pw = say(c, "PC", ix, by, { size: 46, weight: 900, space: -1 }); disc(c, ix + pw + 28, by - 16, 17, f.done ? GOLD : "#fff"); cup(c, ix + iw - 30, by - 31, 30, f.done ? GOLD : "#fff");
  say(c, "Made with Popped. Disc not included.", ix + iw - 44, by - 8, { size: 23, color: "#c3ccd4", align: "right" });
  c.restore(); film(s); return s.cv;
}
function caseSpine(f, flip) {
  const [cv, c] = make(64, CH, "#101113"), y = 13, h = CH - 26, im = f.hero || f.cov, ink = bandOf(f)[2];
  box(c, 0, y, 64, h, "#14181d"); if (im) { c.save(); c.beginPath(); c.rect(0, y, 64, h); c.clip(); c.filter = "blur(14px) saturate(1.2)"; cover(c, im, -30, y - 30, 124, h + 60); c.filter = "none"; box(c, 0, y, 64, h, "rgba(12,14,18,.6)"); c.restore(); }
  band(c, f, 0, y, 64, 96); say(c, "PC", 32, y + 44, { size: 36, weight: 900, color: ink, align: "center", space: -1 }); disc(c, 32, y + 68, 15, ink);
  c.save(); c.translate(32, y + 124); c.rotate(Math.PI / 2);
  fitted(c, f.name, 0, 13, 820, 38, 22, { weight: 700 });
  say(c, `${f.got}/${f.total}`, h - 196, 10, { size: 27, weight: 600, color: "#dfe5ea", align: "right" }); c.restore();
  cup(c, 16, y + h - 46, 32, f.done ? GOLD : "#dfe5ea");
  box(c, 0, 0, 64, CH, flip ? grad(c, 0, 0, 64, 0, [0, "rgba(255,255,255,.28)"], [.12, "rgba(255,255,255,.03)"], [.6, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,.6)"]) : grad(c, 0, 0, 64, 0, [0, "rgba(0,0,0,.6)"], [.4, "rgba(0,0,0,.3)"], [.88, "rgba(255,255,255,.03)"], [1, "rgba(255,255,255,.28)"]));
  return cv;
}
async function gameCase(f) {
  /* Wide shows the front and the back, square and tall only the front. */
  const both = f.shape === "wide", W = both ? 1600 : 1200, H = both ? 840 : f.shape === "tall" ? 1500 : 1200, z = both ? 1 : f.shape === "tall" ? 1.76 : 1.4;
  const X = x => Math.round(both ? x : (x - 222) * z + (W - 542 * z) / 2), Y = y => both ? y : (y - 52) * z + (f.shape === "tall" ? 100 : 86);
  const k = f.tint || glow(f.cov || f.hero), rgba = a => `rgba(${k},${a})`;
  const [cv, c] = make(W * 2, H * 2, "#0c0e12"); c.scale(2, 2); c.imageSmoothingQuality = "high";
  /* A wall with a light behind the case, and a shiny floor. */
  const spot = (x, y, r, sy, ...st) => { c.save(); c.translate(x, y); c.scale(1, sy); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); st.forEach((s, i) => g.addColorStop(i / (st.length - 1), s)); c.fillStyle = g; c.fillRect(-W * 2, -H * 8, W * 4, H * 16); c.restore(); };
  const fy = Y(690), low = Y(700);
  spot(W / 2, H * .39, both ? 980 : 900, both ? .72 : H / W * .95, rgba(.8), rgba(.62), rgba(.36), rgba(.17), rgba(.07), rgba(.03));
  c.save(); c.beginPath(); c.rect(0, fy, W, H - fy); c.clip(); box(c, 0, fy, W, H - fy, "#0b0d11"); spot(W / 2, fy, 900, .16, rgba(.55), rgba(.2), rgba(0)); c.restore();
  box(c, 0, fy - 14, W, 28, grad(c, 0, fy - 14, 0, fy + 14, "rgba(11,13,17,0)", "rgba(11,13,17,.5)", "rgba(11,13,17,0)"));
  /* Parts: picture, left and right, then top and height on both sides. */
  const parts = [[caseSpine(f), 222, 260, 63, 679, 52, 704], [caseFront(f), 260, 764, 52, 704, 84, 630]];
  if (both) parts.push([caseBack(f), 836, 1340, 84, 630, 52, 704], [caseSpine(f, true), 1340, 1378, 52, 704, 63, 679]);
  const put = (to, im, [x0, x1, y0, h0, y1, h1], down) => turned(to, im, X(x0), X(x1) - X(x0), Y(y0 + (down ? h0 : 0)), h0 * z, Y(y1 + (down ? h1 : 0)), h1 * z);
  /* Reflection in the floor. */
  const [rv, R] = make(W * 2, H * 2); R.scale(2, 2);
  for (const [im, ...at] of parts) { const [u, U] = make(im.width, im.height); U.translate(0, im.height); U.scale(1, -1); U.drawImage(im, 0, 0); put(R, u, at, true); }
  R.globalCompositeOperation = "destination-in"; box(R, 0, low, W, H - low, grad(R, 0, low, 0, low + 130 * z, "rgba(0,0,0,.42)", "rgba(0,0,0,0)"));
  c.save(); c.filter = "blur(5px)"; c.drawImage(rv, 0, low * 2, W * 2, (H - low) * 2, 0, low, W, H - low); c.restore();
  /* Shadows on the floor. */
  for (const q of [[[226, 740], [260, 758], [764, 716], [710, 702]], [[890, 702], [836, 716], [1340, 758], [1374, 740]]].slice(0, both ? 2 : 1)) { c.save(); c.filter = "blur(14px)"; c.fillStyle = "rgba(0,0,0,.75)"; c.beginPath(); q.forEach(([x, y]) => c.lineTo(X(x), Y(y))); c.fill(); c.restore(); }
  for (const [im, ...at] of parts) put(c, im, at);
  /* The corner of the case catches the light. */
  for (const x of both ? [260, 1340] : [260]) box(c, X(x) - 1, Y(56), 2, 696 * z, grad(c, 0, Y(56), 0, Y(752), "rgba(255,255,255,.55)", "rgba(255,255,255,.12)"));
  if (!both) say(c, "made with Popped", W - 40, H - 34, { size: 20, color: "rgba(255,255,255,.55)", align: "right" });
  const [out, o] = make(W, H); o.imageSmoothingQuality = "high"; o.drawImage(cv, 0, 0, W, H);
  return out;
}

/* ---------- trading card ---------- */
async function tradingCard(f) {
  const H = 1200, W = { wide: 2280, square: 1200 }[f.shape] || 900, best = f.rare[0], tier = P.rarityTier(best?.pct) || { name: "Common", color: "#8b929a" }, edge = f.tint ? hex(f.tint) : tier.color;
  const [cv, c] = make(W, H, "#0d1015");
  if (W > 900 && f.hero) { c.filter = "blur(40px) brightness(.38) saturate(1.2)"; cover(c, f.hero, -90, -90, W + 180, H + 180); c.filter = "none"; }
  c.fillStyle = (() => { const g = c.createRadialGradient(W / 2, 560, 60, W / 2, 600, 760); g.addColorStop(0, edge + "66"); g.addColorStop(1, edge + "00"); return g; })(); c.fillRect(0, 0, W, H);
  const x = (W - 720) / 2, y = 60, w = 720, h = 1080;
  c.save(); c.shadowColor = "rgba(0,0,0,.8)"; c.shadowBlur = 50; c.shadowOffsetY = 20; round(c, x, y, w, h, 36); c.fillStyle = "#222"; c.fill(); c.restore();
  c.save(); round(c, x, y, w, h, 36); c.clip();
  /* Foil edge. */
  box(c, x, y, w, h, edge); box(c, x, y, w, h, grad(c, x, y, x + w, y + h, [0, "rgba(255,255,255,.75)"], [.18, "rgba(0,0,0,.25)"], [.36, "rgba(255,255,255,.6)"], [.55, "rgba(0,0,0,.35)"], [.74, "rgba(255,255,255,.65)"], [1, "rgba(0,0,0,.3)"]));
  const ix = x + 22, iy = y + 22, iw = w - 44, ih = h - 44;
  round(c, ix, iy, iw, ih, 20); c.clip();
  box(c, ix, iy, iw, ih, "#14181f"); if (f.hero) { c.filter = "blur(30px) brightness(.5) saturate(1.3)"; cover(c, f.hero, ix - 60, iy - 60, iw + 120, ih + 120); c.filter = "none"; }
  box(c, ix, iy, iw, ih, "rgba(13,16,21,.45)");
  fitted(c, f.name, ix + 28, iy + 60, 470, 42, 24, { weight: 700 });
  say(c, f.corner, ix + iw - 28, iy + 62, { size: 46, weight: 800, color: f.done ? GOLD : "#fff", align: "right" });
  /* The picture, with foil over it. */
  const ax = ix + 22, ay = iy + 84, aw = iw - 44, ah = 420;
  c.save(); c.beginPath(); c.rect(ax, ay, aw, ah); c.clip(); box(c, ax, ay, aw, ah, "#222831");
  if (f.hero) cover(c, f.hero, ax, ay, aw, ah, .62); else if (f.cov) cover(c, f.cov, ax, ay, aw, ah);
  const rainbow = grad(c, ax, ay, ax + aw, ay + ah, ...["#ff5d6c", "#ffd95d", "#69f58d", "#5dd8ff", "#a06bff", "#ff6bd0", "#ffd95d", "#5dffd0", "#6b8bff"].map((k, i) => [i / 8, k]));
  c.globalCompositeOperation = "soft-light"; c.globalAlpha = 1; box(c, ax, ay, aw, ah, rainbow);
  c.globalCompositeOperation = "screen"; c.globalAlpha = .26; c.fillStyle = rainbow;
  for (let i = -8; i < 22; i++) { c.beginPath(); const sx = ax + i * 44; c.moveTo(sx, ay); c.lineTo(sx + 14, ay); c.lineTo(sx + 174, ay + ah); c.lineTo(sx + 160, ay + ah); c.fill(); }
  c.globalAlpha = .13; for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) cup(c, ax + i * 58 + (j % 2 ? 29 : 0) - 10, ay + j * 56 + 8, 24, "#fff");
  c.restore();
  line(c, ax - 4, ay - 4, aw + 8, ah + 8, edge, 4);
  /* A ribbon with the kind of card. */
  box(c, ax - 4, ay + ah - 2, aw + 8, 44, edge); box(c, ax - 4, ay + ah - 2, aw + 8, 44, "rgba(0,0,0,.58)");
  say(c, f.sort.filter(Boolean).join("  ·  "), ax + 14, ay + ah + 29, { size: 22, weight: 600 });
  say(c, tier.name, ax + aw - 14, ay + ah + 29, { size: 22, weight: 700, align: "right" });
  if (f.kind !== "game" && f.avatar) { c.drawImage(f.avatar, ax + 18, ay + ah - 156, 132, 132); line(c, ax + 14, ay + ah - 160, 140, 140, "#fff", 4); }
  /* Your rarest unlocks are its attacks. */
  let ry = ay + ah + 60;
  f.rare.slice(0, 4).forEach((r, i) => {
    if (i) box(c, ax, ry - 8, aw, 1, "rgba(255,255,255,.22)");
    if (r.im) c.drawImage(r.im, ax, ry, 72, 72);
    say(c, r.name, ax + 92, ry + 29, { size: 28, weight: 700, max: aw - 220 });
    c.font = `400 20px ${K.FONT}`; say(c, wrap(c, r.desc || "A hidden one.", aw - 220, 1)[0], ax + 92, ry + 59, { size: 20, color: "#c3ccd4" });
    say(c, r.pct ?? "", ax + aw, ry + 48, { size: 40, weight: 800, align: "right", color: "#fff" });
    ry += 87;
  });
  const by = iy + ih - 92; box(c, ix, by, iw, 92, "rgba(0,0,0,.5)");
  f.cells.forEach(([k, v], i) => {
    const cw = aw / f.cells.length, sx = ax + i * cw; say(c, k, sx, by + 34, { size: 17, color: "#a9b4be", max: cw - 12 }); fitted(c, v, sx, by + 66, cw - 20, 25, 18, { weight: 700 });
  });
  c.globalCompositeOperation = "screen"; box(c, x, y, w, h, grad(c, x, y, x + w, y + h * .8, [0, "rgba(255,255,255,.14)"], [.33, "rgba(255,255,255,.02)"], [.46, "rgba(255,255,255,.16)"], [.52, "rgba(255,255,255,.02)"], [1, "rgba(255,255,255,0)"]));
  c.restore();
  say(c, "made with Popped", W / 2, 1178, { size: 18, color: "rgba(255,255,255,.5)", align: "center" });
  if (f.shape !== "wide") return cv;
  const [out, o] = make(1600, 842); o.imageSmoothingQuality = "high"; o.drawImage(cv, 0, 0, 1600, 842); return out;
}

/* ---------- one per theme ---------- */
const THEME = {
  async terminal(f) {
    const [cv, c] = make(1200, 630, "#020a05"), M = '"Cascadia Mono", Consolas, monospace', hi = "#35e06f", mid = "#8fd3a3", low = "#437a55";
    const g = c.createRadialGradient(600, 300, 50, 600, 300, 760); g.addColorStop(0, "#0a2a15"); g.addColorStop(1, "#020a05"); c.fillStyle = g; c.fillRect(0, 0, 1200, 630);
    /* The cover, made of letters. */
    const im = f.cov || f.hero;
    if (im) {
      const cols = 62, rows = 46, [s, t] = make(cols, rows); cover(t, im, 0, 0, cols, rows);
      const px = t.getImageData(0, 0, cols, rows).data, v = []; for (let i = 0; i < px.length; i += 4) v.push(px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11);
      const sorted = [...v].sort((a, b) => a - b), lo = sorted[Math.floor(v.length * .05)], top = Math.max(lo + 30, sorted[Math.floor(v.length * .97)]);
      c.font = `700 12.6px ${M}`; c.textAlign = "center"; c.textBaseline = "middle";
      v.forEach((b, i) => { const k = Math.max(0, Math.min(1, (b - lo) / (top - lo))), ch = " .:-=+*#%@"[Math.round(k * 9)]; if (ch === " ") return; c.fillStyle = `rgba(${Math.round(53 + 120 * k * k)},${Math.round(130 + 125 * k)},${Math.round(80 + 70 * k)},${.35 + .65 * k})`; c.fillText(ch, 742 + (i % cols) * 7.05, 44 + Math.floor(i / cols) * 11.9); });
    }
    let y = 66; const out = (s, color = mid, o = {}) => { say(c, s, 48, y, { size: 22, font: M, color, max: 660, ...o }); y += o.step || 32; };
    out(`$ popped show "${f.name}"`, hi, { step: 50 });
    const n = 32, on = Math.round(f.pct / 100 * n); out(`[${"#".repeat(on)}${".".repeat(n - on)}] ${f.pct}%`, "#c4f5d0", { step: 48 });
    for (const [k, v] of f.cells) { say(c, k.toLowerCase().padEnd(14, "."), 48, y, { size: 22, font: M, color: low }); say(c, v, 250, y, { size: 22, font: M, color: "#c4f5d0", max: 450 }); y += 32; }
    y += 18; out(`$ popped ${f.what.toLowerCase()}`, hi, { step: 40 });
    f.rare.slice(0, 5).forEach(r => out(`${String(r.pct ?? "?").padStart(5)}%  ${r.name}`, mid));
    out(f.done ? "$ exit 0   # nothing left to hunt" : "$ _", hi);
    for (let i = 0; i < 630; i += 4) box(c, 0, i + 2, 1200, 2, "rgba(0,0,0,.26)");
    say(c, "made with Popped", 1160, 608, { size: 14, font: M, color: low, align: "right" });
    return cv;
  },
  async arcade(f) {
    const [cv, c] = make(1200, 630, "#0d0720"), pink = "#ff3e7f", yel = "#ffd23f", cy = "#5ce1ff";
    box(c, 0, 0, 1200, 440, grad(c, 0, 0, 0, 440, "#0a0420", "#2a0b4a", "#5c1458"));
    let s = 77; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 80; i++) box(c, Math.floor(r() * 300) * 4, Math.floor(r() * 90) * 4, r() > .8 ? 4 : 2, r() > .8 ? 4 : 2, r() > .7 ? yel : "#fff");
    for (let i = 0; i < 12; i++) { const y = 206 + i * 20, w = Math.sqrt(Math.max(0, 230 ** 2 - (y + 9 - 440) ** 2)); box(c, 600 - w, y, 2 * w, 19 - i * 1.1, grad(c, 0, 206, 0, 440, yel, pink)); }
    box(c, 0, 440, 1200, 190, "#12061f"); c.strokeStyle = pink; c.globalAlpha = .6; c.lineWidth = 2; c.beginPath();
    for (let i = -24; i <= 24; i++) { c.moveTo(600 + i * 20, 440); c.lineTo(600 + i * 150, 630); } for (let i = 0; i < 9; i++) { const y = 440 + 190 * (i / 8) ** 2.1; c.moveTo(0, y); c.lineTo(1200, y); } c.stroke(); c.globalAlpha = 1;
    const neon = (t, x, y, size, color, o = {}) => { c.shadowColor = color; c.shadowBlur = 18; fitted(c, t, x, y, o.max || 1100, size, 16, { font: PIX, color, ...o }); c.shadowBlur = 0; say(c, "", 0, 0); };
    neon(f.name.toUpperCase(), 600, 84, 54, yel, { align: "center" });
    neon(f.tag.toUpperCase(), 600, 130, 26, cy, { align: "center" });
    /* The cover in a neon frame. */
    if (f.cov) { c.shadowColor = pink; c.shadowBlur = 30; box(c, 66, 168, 268, 398, pink); c.shadowBlur = 0; cover(c, f.cov, 72, 174, 256, 386); }
    /* High scores: your rarest unlocks. */
    c.fillStyle = "rgba(8,3,24,.95)"; c.fillRect(376, 168, 758, 398); c.shadowColor = cy; c.shadowBlur = 16; line(c, 376, 168, 758, 398, cy, 4); c.shadowBlur = 0;
    say(c, "RANK", 404, 214, { size: 18, font: PIX, color: pink }); say(c, `${f.what} UNLOCKS`.toUpperCase(), 516, 214, { size: 18, font: PIX, color: pink }); say(c, "PLAYERS", 1106, 214, { size: 18, font: PIX, color: pink, align: "right" });
    f.rare.slice(0, 5).forEach((x, i) => { const y = 260 + i * 46, k = [yel, "#ffffff", "#ffb07a", cy, cy][i]; say(c, ["1ST", "2ND", "3RD", "4TH", "5TH"][i], 404, y, { size: 22, font: PIX, color: k }); say(c, x.name.toUpperCase(), 516, y, { size: 22, font: PIX, color: k, max: 430 }); say(c, `${x.pct}%`, 1106, y, { size: 22, font: PIX, color: k, align: "right" }); });
    box(c, 404, 478, 702, 3, pink);
    (f.kind === "game" ? [["SCORE", f.count], f.hours != null && ["TIME", `${f.hours}H`], f.player && ["PLAYER", f.player.toUpperCase()]].filter(Boolean) : f.cells.slice(0, 3)).forEach(([k, v], i) => { const x = 404 + i * 230; say(c, k.toUpperCase(), x, 508, { size: 16, font: PIX, color: pink, max: 215 }); say(c, v, x, 542, { size: 24, font: PIX, color: yel, max: i < 2 ? 215 : 240 }); });
    say(c, "MADE WITH POPPED", 600, 606, { size: 16, font: PIX, color: "#fff", align: "center" });
    return cv;
  },
  async handheld(f) {
    const ink = "#12330f", dark = "#3c6b2f", mid = "#7c9e2c", pale = "#b8d44e", [cv, c] = make(1200, 630, "#aac83e");
    /* The art in four greens, with big pixels. */
    const im = f.hero || f.cov, w = 240, h = 88;
    if (im) {
      const [s, t] = make(w, h); t.filter = "grayscale(1) contrast(1.2) brightness(1.15)"; cover(t, im, 0, 0, w, h, .6);
      const d = t.getImageData(0, 0, w, h), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], G = [[18, 51, 15], [60, 107, 47], [124, 158, 44], [184, 212, 78]];
      for (let i = 0; i < w * h; i++) { const v = d.data[i * 4] / 255 + (B[(Math.floor(i / w) % 4) * 4 + i % w % 4] / 15 - .5) * .3, k = G[Math.max(0, Math.min(3, Math.floor(v * 4)))]; [d.data[i * 4], d.data[i * 4 + 1], d.data[i * 4 + 2]] = k; }
      t.putImageData(d, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(s, 0, 0, 1200, 440); c.imageSmoothingEnabled = true;
    }
    const panel = (x, y, ww, hh) => { box(c, x, y, ww, hh, ink); box(c, x + 5, y + 5, ww - 10, hh - 10, pale); box(c, x + 15, y + 15, ww - 30, hh - 30, ink); box(c, x + 20, y + 20, ww - 40, hh - 40, pale); for (const [a, b] of [[x, y], [x + ww - 5, y], [x, y + hh - 5], [x + ww - 5, y + hh - 5]]) box(c, a, b, 5, 5, dark); };
    panel(700, 40, 460, 210); const px = (s, x, y, size = 24, o = {}) => say(c, s, x, y, { size, font: PIX, color: ink, ...o });
    fitted(c, f.name.toUpperCase(), 736, 96, 390, 28, 14, { font: PIX, color: ink }); if (f.lv != null) px(`LV${f.lv}`, 736, 136, 20); px(f.kind !== "game" ? "" : f.done ? "PERFECT" : "HUNTING", 1124, 136, 20, { align: "right" });
    px("HP", 736, 176, 20); box(c, 784, 156, 342, 24, ink); box(c, 789, 161, 332, 14, pale); box(c, 789, 161, 332 * f.pct / 100, 14, dark); px(f.count, 1124, 216, 22, { align: "right" });
    panel(20, 400, 1160, 214);
    px(`${f.player.toUpperCase() || "YOU"} ${f.done ? "caught all" : "caught"} ${nf(f.got)} achievements${f.kind === "year" ? ` in ${f.name}` : ""}!`, 66, 466, 28, { max: 1070 });
    const b = f.rare[0]; if (b) { px(`${f.what}: ${b.name}`, 66, 514, 24, { max: 880 }); if (b.pct != null) px(`${b.pct < 20 ? "Only " : ""}${b.pct}% of players have it.`, 66, 558, 24, { max: 880 }); }
    c.fillStyle = ink; c.beginPath(); c.moveTo(1104, 556); c.lineTo(1136, 556); c.lineTo(1120, 574); c.fill(); px("made with Popped", 1080, 576, 14, { align: "right" });
    c.fillStyle = "rgba(18,51,15,.07)"; for (let i = 0; i < 1200; i += 5) c.fillRect(i, 0, 1, 630); for (let i = 0; i < 630; i += 5) c.fillRect(0, i, 1200, 1);
    return cv;
  },
  async rpg(f) {
    const [cv, c] = make(1200, 630, "#05061c");
    if (f.hero) { const [s, t] = make(300, 158); cover(t, f.hero, 0, 0, 300, 158, .6); c.imageSmoothingEnabled = false; c.filter = "saturate(1.2)"; c.drawImage(s, 0, 0, 1200, 630); c.filter = "none"; c.imageSmoothingEnabled = true; }
    const win = (x, y, w, h) => { round(c, x, y, w, h, 12); c.fillStyle = "#fff"; c.fill(); round(c, x + 3, y + 3, w - 6, h - 6, 10); c.fillStyle = "#5a63d8"; c.fill(); round(c, x + 7, y + 7, w - 14, h - 14, 7); c.fillStyle = grad(c, 0, y, 0, y + h, "#2a33bd", "#0d1060"); c.fill(); };
    const px = (s, x, y, size = 22, o = {}) => { say(c, s, x + 3, y + 3, { size, font: PIX, ...o, color: "#000" }); return say(c, s, x, y, { size, font: PIX, color: "#fff", ...o }); };
    const hand = (x, y) => { c.fillStyle = "#ffe45c"; c.strokeStyle = "#000"; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + 20, y - 3); c.lineTo(x, y + 8); c.closePath(); c.stroke(); c.fill(); };
    win(24, 24, 1152, 88); px(f.kind === "year" ? `${f.name} gave you ${f.tag}!` : f.kind === "profile" ? `${f.name} won ${f.tag}!` : f.done ? `${f.name} was defeated!` : `${f.name} appears!`, 600, 80, 32, { align: "center", max: 1090 });
    win(24, 396, 660, 210); px(`${f.what} loot`, 60, 442, 18, { color: "#ffe45c" });
    f.rare.slice(0, 4).forEach((r, i) => { const y = 478 + i * 33; if (!i) hand(54, y - 4); px(r.name, 90, y, 20, { max: 440 }); px(`${r.pct}%`, 652, y, 20, { align: "right", color: "#b3b9f5" }); });
    win(700, 396, 476, 210); if (f.avatar) { c.drawImage(f.avatar, 730, 426, 84, 84); line(c, 728, 424, 88, 88, "#fff", 3); }
    const nx = f.avatar ? 836 : 730; px(f.player || "Hunter", nx, 456, 24, { max: 1146 - nx }); if (f.hours != null) px(`${nf(f.hours)} hours played`, nx, 492, 18, { color: "#b3b9f5" });
    px("AP", 730, 550, 20, { color: "#6ee06e" }); px(f.count, 1146, 550, 22, { align: "right" });
    box(c, 730, 566, 416, 16, "#000"); box(c, 733, 569, 410, 10, "#2b2f6e"); box(c, 733, 569, 410 * f.pct / 100, 10, f.done ? "#ffe45c" : "#6ee06e");
    px("made with Popped", 1146, f.hours != null ? 516 : 492, 13, { align: "right", color: "#b3b9f5" });
    return cv;
  },
  async player(f) {
    const [cv, c] = make(1200, 630, "#33374a"), LCD = '"Popped LCD", Consolas, monospace', TA = 'Tahoma, "Segoe UI", sans-serif', gr = "#3dff6e";
    box(c, 0, 0, 1200, 630, grad(c, 0, 0, 1200, 300, "#5a607a", "#2c3042", "#525871", "#262a3a", "#474d66")); for (let y = 0; y < 630; y += 3) box(c, 0, y, 1200, 1, "rgba(255,255,255,.05)");
    const raise = (x, y, w, h) => { box(c, x, y, w, 2, "rgba(255,255,255,.45)"); box(c, x, y, 2, h, "rgba(255,255,255,.3)"); box(c, x, y + h - 2, w, 2, "rgba(0,0,0,.6)"); box(c, x + w - 2, y, 2, h, "rgba(0,0,0,.6)"); };
    const sunk = (x, y, w, h) => { box(c, x - 2, y - 2, w + 4, h + 4, "#11131b"); box(c, x - 2, y + h, w + 4, 2, "rgba(255,255,255,.3)"); box(c, x, y, w, h, "#05070a"); };
    const strip = (x, y, w, t) => { box(c, x, y, w, 30, grad(c, 0, y, 0, y + 30, "#0b1a4a", "#1c3c9c", "#0a1538")); for (let i = 0; i < 4; i++) box(c, x + 10, y + 8 + i * 4, w - 20, 1, "rgba(255,255,255,.35)"); c.font = `700 15px ${TA}`; const tw = c.measureText(t).width + 24; box(c, x + (w - tw) / 2, y, tw, 30, "#12286e"); say(c, t, x + w / 2, y + 21, { size: 15, weight: 700, font: TA, align: "center" }); };
    raise(16, 16, 640, 340); strip(22, 22, 628, "POPPED"); sunk(40, 70, 250, 130);
    say(c, f.hours == null ? f.got : f.mins == null ? f.hm : `${f.hm}:${String(f.mins).padStart(2, "0")}`, 276, 128, { size: 56, font: LCD, color: gr, align: "right" }); say(c, f.hours == null ? "unlocks" : "hours played", 278, 190, { size: 14, font: TA, color: "#1f9c45", align: "right" });
    /* The equalizer: how many players have each unlock. */
    const bars = (f.all.length ? f.all : f.rare.map((r, i) => ({ pct: 70 - i * 11 }))).filter(a => a.pct != null).slice(0, 80), n = 16; for (let i = 0; i < n; i++) { const a = bars[Math.floor((i * 7 % n) * bars.length / n)], v = a ? Math.max(1, Math.round(Math.min(1, a.pct / 70) ** .6 * 8)) : 1; for (let k = 0; k < v; k++) box(c, 54 + i * 8, 188 - k * 6, 6, 4, k > 6 ? "#ff4b3d" : k > 4 ? "#ffb300" : gr); }
    sunk(310, 70, 326, 44); say(c, `${f.name.toUpperCase()}  ***  ${f.kind === "game" ? f.pct + "%" : f.tag.toUpperCase()}`, 322, 100, { size: 22, font: 'Consolas, monospace', weight: 700, color: gr, max: 302 });
    f.trio.forEach(([v, l], i) => { sunk(310 + i * 112, 134, 60, 32); fitted(c, v, 366 + i * 112, 157, 54, 19, 12, { font: 'Consolas, monospace', color: gr, align: "right" }); say(c, l, 310 + i * 112, 188, { size: 13, font: TA, color: "#d2d6e6" }); });
    sunk(40, 226, 596, 14); box(c, 44, 230, 588 * f.pct / 100, 6, "#ffb300"); const kx = 40 + 566 * f.pct / 100; box(c, kx, 219, 30, 28, grad(c, 0, 219, 0, 247, "#f4f6ff", "#8d93ab")); raise(kx, 219, 30, 28);
    ["M8 6v20M26 6 12 16l14 10z", "M10 6l18 10-18 10z", "M9 6v20M15 6v20M22 6v20", "M8 8h18v18H8z", "M24 6v20M8 6l14 10L8 26z"].forEach((d, i) => { const x = 40 + i * 72; box(c, x, 272, 66, 56, grad(c, 0, 272, 0, 328, "#cdd2e4", "#767c95")); raise(x, 272, 66, 56); c.save(); c.translate(x + 16, 284); c.strokeStyle = c.fillStyle = "#1a1d29"; c.lineWidth = 4; const p = new Path2D(d); c.stroke(p); if (i !== 2) c.fill(p); c.restore(); });
    say(c, f.done ? "REPEAT: OFF" : "REPEAT: ON", 636, 306, { size: 15, font: TA, weight: 700, color: f.done ? "#d2d6e6" : gr, align: "right" });
    /* Playlist. */
    raise(16, 368, 640, 246); strip(22, 374, 628, `${f.what} unlocks`.toUpperCase()); sunk(40, 416, 596, 180);
    f.rare.slice(0, 6).forEach((r, i) => { if (!i) box(c, 40, 418, 596, 30, "#0b2fa8"); const o = { size: 18, font: TA, color: i ? gr : "#fff" }; say(c, `${i + 1}. ${r.name}`, 52, 439 + i * 29, { ...o, max: 480 }); say(c, `${r.pct}%`, 626, 439 + i * 29, { ...o, align: "right" }); });
    raise(668, 16, 516, 598); strip(674, 22, 504, f.player.toUpperCase() || "NOW PLAYING"); sunk(692, 70, 468, 486);
    if (f.cov) { c.save(); c.beginPath(); c.rect(692, 70, 468, 486); c.clip(); c.filter = "blur(18px) brightness(.5)"; cover(c, f.cov, 660, 40, 530, 550); c.filter = "none"; cover(c, f.cov, 776, 88, 300, 450); c.restore(); }
    say(c, f.date ? `Finished ${f.date}` : f.line, 692, 592, { size: 17, font: TA, color: "#f1f3fa", max: 320 }); say(c, "made with Popped", 1160, 592, { size: 14, font: TA, color: "#b4bad0", align: "right" });
    return cv;
  },
  async desktop(f) {
    const [cv, c] = make(1200, 630, "#008080"), TA = 'Tahoma, "Microsoft Sans Serif", sans-serif', px = (s, x, y, o = {}) => say(c, s, x, y, { size: 18, font: TA, color: "#000", ...o });
    const bevel = (x, y, w, h, up = true, face = "#c0c0c0") => { const [a, b, d, e] = up ? ["#fff", "#dfdfdf", "#000", "#808080"] : ["#808080", "#000", "#fff", "#dfdfdf"]; box(c, x, y, w, h, d); box(c, x, y, w - 2, h - 2, a); box(c, x + 2, y + 2, w - 4, h - 4, e); box(c, x + 2, y + 2, w - 6, h - 6, b); box(c, x + 4, y + 4, w - 8, h - 8, face); };
    const win = (x, y, w, h, t, on = true) => { bevel(x, y, w, h); box(c, x + 6, y + 6, w - 12, 32, on ? "#000080" : "#808080"); px(t, x + 16, y + 29, { color: "#fff", weight: 700, max: w - 120 }); ["_", "□", "×"].forEach((s, i) => { bevel(x + w - 96 + i * 29, y + 9, 27, 26); px(s, x + w - 82.5 + i * 29, y + (i ? 28 : 24), { size: 18, weight: 700, align: "center" }); }); };
    ["My games", "Trophies", "Backlog"].forEach((t, i) => { const y = 30 + i * 112; if (i === 1) cup(c, 46, y, 46, "#ffe45c"); else { c.fillStyle = i ? "#dfe6e6" : "#ffd95e"; i ? (c.beginPath(), c.moveTo(48, y + 8), c.lineTo(88, y + 8), c.lineTo(83, y + 48), c.lineTo(53, y + 48), c.fill(), c.strokeStyle = "#666", c.lineWidth = 2, c.stroke()) : (c.fillRect(42, y + 6, 24, 8), c.fillRect(42, y + 12, 54, 34), line(c, 42, y + 12, 54, 34, "#7a5c00", 2)); } px(t, 69, y + 70, { size: 16, color: "#fff", align: "center" }); });
    win(160, 28, 600, 480, `${f.name} - Picture`, false); "File Edit View Help".split(" ").reduce((x, t) => x + px(t, x, 90, { size: 17 }) + 22, 182); bevel(172, 102, 576, 392, false, "#fff"); if (f.hero) cover(c, f.hero, 176, 106, 568, 384, .62);
    win(540, 150, 620, 420, `${f.name} Properties`);
    ["General", f.what].forEach((t, i) => { bevel(556 + i * 96, i ? 206 : 202, 96, 40); px(t, 604 + i * 96, 229, { size: 16, align: "center" }); }); bevel(556, 236, 588, 264); box(c, 560, 232, 88, 10, "#c0c0c0");
    if (f.cov) { bevel(576, 256, 104, 152, false, "#fff"); cover(c, f.cov, 580, 260, 96, 144); }
    [...f.cells, [f.what, f.rare[0] ? `${f.rare[0].name}${f.rare[0].pct == null ? "" : ` (${f.rare[0].pct}%)`}` : "None yet"]].forEach(([k, v], i) => { px(k + ":", 700, 278 + i * 31); px(v, 830, 278 + i * 31, { max: 296 }); });
    bevel(576, 428, 548, 34, false, "#fff"); const n = 34, on = Math.floor(n * f.pct / 100); for (let i = 0; i < on; i++) box(c, 582 + i * 15.8, 434, 13, 22, "#000080"); px(f.bar, 576, 488, { size: 16 });
    ["OK", "Cancel"].forEach((t, i) => { bevel(928 + i * 110, 514, 100, 36); px(t, 978 + i * 110, 538, { size: 17, align: "center" }); });
    bevel(-4, 584, 1208, 52); bevel(6, 591, 118, 34); cup(c, 15, 597, 22, "#000080"); px("Popped", 44, 614, { weight: 700 }); bevel(134, 591, 230, 34, false, "#dcdcdc"); px(f.name, 148, 614, { size: 16, weight: 700, max: 200 }); bevel(1000, 591, 194, 34, false); px(credit ? "made with Popped" : f.corner, 1097, 613, { size: 15, align: "center" });
    return cv;
  },
  async web(f) {
    const V = 'Verdana, Geneva, sans-serif', [cv, c] = make(1200, 630, "#00112b"); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) box(c, Math.floor(r() * 1200), Math.floor(r() * 630), r() > .85 ? 2 : 1, r() > .85 ? 2 : 1, ["#fff", "#9cf", "#68a", "#457"][Math.floor(r() * 4)]);
    const px = (t, x, y, o = {}) => say(c, t, x, y, { size: 16, font: V, color: "#000", ...o }), link = (t, x, y, o = {}) => { const w = px(t, x, y, { color: "#0000cc", ...o }); box(c, o.align === "center" ? x - w / 2 : x, y + 3, w, 1, "#0000cc"); return w; };
    const cell = (x, y, w, h, t) => { box(c, x, y, w, h, "#fff"); line(c, x, y, w, h, "#336699", 2); box(c, x, y, w, 28, grad(c, 0, y, 0, y + 28, "#6699cc", "#336699")); px(t, x + 10, y + 20, { size: 14, weight: 700, color: "#fff" }); };
    box(c, 60, 16, 1080, 598, "#e6eef7"); line(c, 60, 16, 1080, 598, "#9cf", 2);
    c.save(); c.beginPath(); c.rect(62, 18, 1076, 124); c.clip(); box(c, 62, 18, 1076, 124, "#369"); if (f.hero) cover(c, f.hero, 62, 18, 1076, 124, .6); box(c, 62, 18, 1076, 124, grad(c, 62, 0, 1138, 0, "rgba(0,20,60,.85)", "rgba(0,20,60,.2)")); c.restore();
    c.shadowColor = "#000"; c.shadowOffsetX = c.shadowOffsetY = 3; fitted(c, f.name, 84, 88, 820, 48, 24, { weight: 700, font: '"Trebuchet MS", Verdana, sans-serif', color: "#ffcc00" }); c.shadowOffsetX = c.shadowOffsetY = 0; c.shadowColor = "transparent"; px(f.kind === "game" ? `~ ${f.player ? f.player + "'s" : "my"} 100% shrine ~ since ${new Date().getFullYear()}` : f.kind === "year" ? `~ ${f.player ? f.player + "'s" : "my"} year in achievements ~` : "~ welcome to my trophy page ~", 86, 122, { size: 15, color: "#fff", max: 700 });
    box(c, 62, 142, 1076, 28, "#ffffcc"); line(c, 62, 142, 1076, 28, "#cc9", 1); px(f.kind !== "game" ? `*** NEWS: ${f.line}!! *** thanks for visiting! ***` : f.done ? `*** NEWS: i finally got all ${f.total} achievements!! *** thanks for visiting! ***` : `*** NEWS: ${f.got} of ${f.total} done, ${f.total - f.got} to go!! *** check back soon! ***`, 600, 162, { size: 15, weight: 700, color: "#cc0000", align: "center", max: 1050 });
    cell(74, 182, 200, 420, "Menu"); ["Home", "About me", `${f.what} unlocks`, "Screenshots", "Guestbook", "Links"].forEach((t, i) => { px("»", 88, 238 + i * 30, { color: "#cc0000", weight: 700 }); link(t, 108, 238 + i * 30, { size: 15 }); });
    px(f.hours == null ? "Unlocks:" : "Hours played:", 174, 452, { size: 14, align: "center" }); const dig = String(f.hours ?? f.got).padStart(5, "0").slice(-5); [...dig].forEach((d, i) => { box(c, 102 + i * 29, 462, 27, 36, "#000"); say(c, d, 115.5 + i * 29, 489, { size: 25, weight: 700, font: "Consolas, monospace", color: "#3f3", align: "center" }); });
    box(c, 98, 520, 152, 50, "#000"); box(c, 100, 522, 148, 46, grad(c, 100, 0, 248, 0, "#ffcc00", "#ff6600")); cup(c, 106, 530, 30, "#000"); px("Popped", 142, 543, { size: 15, weight: 700 }); px("NOW!", 142, 560, { size: 13, weight: 700, color: "#fff" });
    cell(286, 182, 560, 420, `${f.what} unlocks`); f.rare.slice(0, 5).forEach((x, i) => { const y = 222 + i * 73; box(c, 296, y - 4, 540, 70, i % 2 ? "#fff" : "#f2f6fb"); if (x.im) { c.drawImage(x.im, 304, y, 60, 60); line(c, 303, y - 1, 62, 62, "#369", 1); } link(x.name, 378, y + 25, { size: 17, weight: 700, max: 350 }); px(x.desc || "It's a secret!", 378, y + 49, { size: 13, color: "#444", max: 360 }); px(x.pct == null ? "" : `${x.pct}%`, 826, y + 36, { size: 18, weight: 700, color: "#b00", align: "right" }); });
    cell(858, 182, 268, 420, "My stats"); if (f.cov) { cover(c, f.cov, 912, 222, 160, 240); line(c, 910, 220, 164, 244, "#369", 2); }
    px(f.count.replace("/", " / "), 992, 500, { size: 24, weight: 700, align: "center" }); box(c, 880, 512, 224, 18, "#fff"); line(c, 880, 512, 224, 18, "#000", 1); box(c, 882, 514, 220 * f.pct / 100, 14, grad(c, 880, 0, 1104, 0, "#3c3", "#093")); px(f.kind !== "game" ? f.bar : `${f.pct}%${f.date ? ` on ${f.date}` : ""}`, 992, 554, { size: 14, align: "center", max: 250 }); link("made with Popped", 992, 584, { size: 13, align: "center" });
    return cv;
  },
  async glass(f) {
    const [cv, c] = make(1200, 630), S = '"Segoe UI", system-ui, sans-serif'; box(c, 0, 0, 1200, 630, grad(c, 0, 0, 900, 630, "#0a5a8c", "#12808f", "#1b9a78", "#0b4f7d"));
    c.filter = "blur(16px)"; c.fillStyle = grad(c, 0, 400, 1200, 100, "rgba(157,255,176,0)", "rgba(185,255,208,.8)", "rgba(72,224,192,0)"); c.fill(new Path2D("M-80 440C220 190 520 560 1280 100L1280 220C680 560 320 330-80 560Z")); c.fillStyle = grad(c, 0, 200, 1200, 360, "rgba(95,233,255,0)", "rgba(201,251,255,.75)", "rgba(42,159,224,0)"); c.fill(new Path2D("M-80 190C320 430 680 60 1280 350L1280 420C740 170 360 520-80 290Z")); c.filter = "none";
    if (f.hero) { c.globalAlpha = .28; c.globalCompositeOperation = "overlay"; cover(c, f.hero, 0, 0, 1200, 630); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; }
    const pane = (x, y, w, h, t) => {
      const [b, d] = make(1200, 630); d.filter = "blur(14px)"; d.drawImage(cv, 0, 0); c.save(); c.shadowColor = "rgba(0,0,0,.55)"; c.shadowBlur = 34; c.shadowOffsetY = 8; round(c, x, y, w, h, 10); c.fillStyle = "#345"; c.fill(); c.restore();
      c.save(); round(c, x, y, w, h, 10); c.clip(); c.drawImage(b, 0, 0); box(c, x, y, w, h, "rgba(215,236,248,.36)"); c.globalAlpha = .5; c.fillStyle = grad(c, x, y, x + w, y + h, [0, "rgba(255,255,255,.7)"], [.2, "rgba(255,255,255,.05)"], [.4, "rgba(255,255,255,.4)"], [.5, "rgba(255,255,255,.02)"], [1, "rgba(255,255,255,.2)"]); c.fillRect(x, y, w, h); c.globalAlpha = 1; c.restore();
      round(c, x + .5, y + .5, w - 1, h - 1, 10); c.strokeStyle = "rgba(0,20,35,.75)"; c.lineWidth = 1; c.stroke(); round(c, x + 2, y + 2, w - 4, h - 4, 9); c.strokeStyle = "rgba(255,255,255,.75)"; c.stroke();
      c.shadowColor = "#fff"; c.shadowBlur = 14; for (let i = 0; i < 3; i++) say(c, t, x + 18, y + 27, { size: 17, font: S, color: "#000", max: w - 190 }); c.shadowBlur = 0;
      const bx = x + w - 132; [["#dfeaf2", "#8aa5b8", 34], ["#dfeaf2", "#8aa5b8", 34], ["#f0a294", "#b3281a", 50]].reduce((q, [a, e, bw], i) => { box(c, q, y + 2, bw, 21, grad(c, 0, y, 0, y + 22, [0, a], [.5, e], [1, i === 2 ? "#e0603e" : "#c5d8e4"])); line(c, q, y + 2, bw, 21, "rgba(0,25,40,.6)", 1); say(c, ["–", "▫", "×"][i], q + bw / 2, y + 18, { size: 17, weight: 700, font: S, align: "center" }); return q + bw; }, bx);
      box(c, x + 9, y + 38, w - 18, h - 47, "#fbfdfe"); line(c, x + 8, y + 37, w - 16, h - 45, "rgba(0,30,50,.55)", 1);
    };
    const px = (t, x, y, o = {}) => say(c, t, x, y, { size: 19, font: S, color: "#243a49", ...o });
    pane(60, 40, 330, 520, f.kind === "profile" ? "You" : "Cover"); if (f.cov) { cover(c, f.cov, 85, 94, 280, 420); line(c, 85, 94, 280, 420, "rgba(0,0,0,.4)", 1); box(c, 86, 95, 278, 150, grad(c, 0, 95, 0, 245, "rgba(255,255,255,.4)", "rgba(255,255,255,.06)")); } px(f.date || f.tag, 225, 541, { size: 15, align: "center", max: 290 });
    pane(420, 40, 720, 520, f.name); fitted(c, f.done ? `You got all ${f.total} achievements` : f.line, 456, 132, 640, 34, 22, { font: S, color: "#0a4f8a" }); px([f.hours != null && `${nf(f.hours)} hours played`, f.player && f.kind !== "profile" && `by ${f.player}`, f.kind === "profile" && f.bar].filter(Boolean).join(f.kind === "profile" ? ", " : " ") || f.bar, 456, 166, { color: "#48606f", max: 640 });
    const gx = 456, gy = 186, gw = 648; round(c, gx, gy, gw, 26, 4); c.fillStyle = grad(c, 0, gy, 0, gy + 26, "#f5f7f8", "#c9ced2", "#e8ecee"); c.fill(); c.save(); c.clip(); box(c, gx, gy, gw * f.pct / 100, 26, grad(c, 0, gy, 0, gy + 26, [0, "#b8f5b0"], [.48, "#4fd355"], [.5, "#12b421"], [1, "#5fe068"])); box(c, gx + gw * f.pct / 100 - 190, gy, 150, 26, grad(c, gx + gw * f.pct / 100 - 190, 0, gx + gw * f.pct / 100 - 40, 0, "rgba(255,255,255,0)", "rgba(255,255,255,.65)", "rgba(255,255,255,0)")); c.restore(); round(c, gx, gy, gw, 26, 4); c.strokeStyle = "#8a979f"; c.lineWidth = 1; c.stroke();
    px(`${f.what} unlocks`, 456, 250, { size: 17, color: "#0a4f8a" }); box(c, 590, 244, 514, 1, "#b5cbe0");
    f.rare.slice(0, 4).forEach((r, i) => { const y = 266 + i * 70; if (!i) { round(c, 448, y - 4, 664, 66, 4); c.fillStyle = grad(c, 0, y, 0, y + 64, "#eef8fe", "#cdeafb"); c.fill(); c.strokeStyle = "#8fcdf0"; c.stroke(); } if (r.im) c.drawImage(r.im, 458, y + 1, 56, 56); px(r.name, 530, y + 25, { weight: 600, color: "#10202c", max: 470 }); px(r.desc || "A hidden one", 530, y + 49, { size: 16, color: "#5d7483", max: 470 }); px(r.pct == null ? "" : `${r.pct}%`, 1100, y + 37, { size: 22, align: "right" }); });
    box(c, 0, 588, 1200, 42, grad(c, 0, 588, 0, 630, [0, "rgba(180,215,235,.6)"], [.08, "rgba(40,70,95,.75)"], [.5, "rgba(10,25,40,.82)"], [1, "rgba(20,50,75,.8)"])); cup(c, 22, 596, 24, "#fff"); px("made with Popped", 1180, 615, { size: 15, color: "#fff", align: "right" });
    return cv;
  },
};

/* ---------- shapes ---------- */
/* Designs that are wide by nature: on a backdrop of the game's art, with its logo (square) or cover (tall) above. */
function framed(cv, f) {
  if (f.shape === "wide") return cv;
  const W = 1200, H = f.shape === "tall" ? 1500 : 1200, [out, c] = make(W, H, "#12161c"), w = 1104, h = Math.round(w * cv.height / cv.width), x = 48, im = f.hero || f.cov;
  if (im) { c.filter = "blur(30px) brightness(.5) saturate(1.2)"; cover(c, im, -70, -70, W + 140, H + 140); c.filter = "none"; }
  box(c, 0, 0, W, H, "rgba(10,13,17,.3)");
  const shade = () => { c.shadowColor = "rgba(0,0,0,.65)"; c.shadowBlur = 40; c.shadowOffsetY = 12; };
  let y = H - h - (f.shape === "tall" ? 70 : 170); c.save(); shade();
  if (f.shape === "tall" && f.cov) { const ch = 700, sq = f.cov === f.avatar, cw = sq ? 560 : Math.round(ch / 1.5); if (sq) c.drawImage(f.cov, (W - cw) / 2, 140, cw, cw); else cover(c, f.cov, (W - cw) / 2, 75, cw, ch); }
  else if (f.logo) contain(c, f.logo, 250, (y - 230) / 2, 700, 230, .5);
  else namePlate(c, f.name, W / 2, y / 2, 1000, 110, 3);
  c.fillStyle = "#000"; c.fillRect(x, y, w, h); c.restore(); c.imageSmoothingQuality = "high"; c.drawImage(cv, x, y, w, h);
  return out;
}

/* A cover for a game without one. */
function madeCover(f) {
  const [cv, c] = make(600, 900); box(c, 0, 0, 600, 900, grad(c, 0, 0, 0, 900, "#33414f", "#151a20"));
  if (f.hero) { c.filter = "brightness(.6)"; cover(c, f.hero, 0, 0, 600, 900); c.filter = "none"; }
  namePlate(c, f.name, 300, 450, 520, 64, 6);
  cv.naturalWidth = 600; cv.naturalHeight = 900; return cv;
}

const DRAW = { case: gameCase, trading: tradingCard, theme: async (f, o) => framed(await THEME[o.theme](f), f) };
P.CARD_THEMES = Object.keys(THEME);
let queue = Promise.resolve();   // One at a time: `credit` is shared.
P.drawCard = (kind, data, o) => queue = queue.catch(() => 0).then(async () => {
  const f = await facts(kind, data, o); credit = f.on("made");
  if (o.design === "trading" || o.design === "theme") {   // No empty lists or frames.
    if (!f.rare.length && f.easy.length) { f.rare = f.easy; f.what = "Easiest"; }
    f.cov ||= madeCover(f);
  }
  f.tint = K.tint(o.color, o.design === "trading" ? f.hero || f.cov : f.cov || f.hero);
  return DRAW[o.design] ? DRAW[o.design](f, o) : framed(await K.normal[kind](data, { ...o, on: f.on, tint: f.tint ? hex(f.tint) : "" }), f);
});
})();
