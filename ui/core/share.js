/* Popped share cards: a PNG of a game (perfect or in progress), your profile, or your year in review.
 * Drawn on a canvas in the page (1200 x 630, the size Discord and most sites preview well), saved to
 * Pictures\Popped or copied to the clipboard. Art comes through the local art server (it allows canvas
 * reads); anything that fails to load is simply left out. Original layout: no console or Steam logos. */
"use strict";
(function () {
const P = window.Popped, api = P.api;
const W = 1200, H = 630;
const FONT = '"Segoe UI", "Motiva Sans", Arial, sans-serif';
const C = { bg: "#12161c", panel: "#1b2129", t1: "#ffffff", t2: "#c7d0d8", t3: "#8b929a", gold: "#e5c14a", blue: "#1a9fff", green: "#90ba3c", line: "#2c333d" };

/* ---------- images ---------- */
const STEAMISH = /^https:\/\/([^/]+\.)?(steamstatic\.com|steampowered\.com|steamgriddb\.com|steamusercontent\.com|akamaihd\.net)\//;
const via = url => url && P.artBase && STEAMISH.test(url) ? `${P.artBase}/img?u=${encodeURIComponent(url)}` : url;
function load(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    im.crossOrigin = "anonymous";
    const t = setTimeout(() => res(null), 8000);
    im.onload = () => { clearTimeout(t); res(im.naturalWidth ? im : null); };
    im.onerror = () => { clearTimeout(t); res(null); };
    im.src = src;
  });
}
/* first art that loads: the art server's own chain, then the URLs the game carries */
async function art(appid, kind, extra = []) {
  const list = [P.artBase ? `${P.artBase}/art/${appid}/${kind}` : "", ...extra.map(via)].filter(Boolean);
  for (const u of list) { const im = await load(u); if (im) return im; }
  return null;
}
const img = url => load(via(url));

/* ---------- drawing helpers ---------- */
function cover(ctx, im, x, y, w, h, align = 0.5) {   // like CSS background-size: cover
  const r = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const sw = w / r, sh = h / r;
  ctx.drawImage(im, (im.naturalWidth - sw) * align, (im.naturalHeight - sh) * 0.5, sw, sh, x, y, w, h);
}
function contain(ctx, im, x, y, w, h, alignX = 0) {
  const r = Math.min(w / im.naturalWidth, h / im.naturalHeight);
  const dw = im.naturalWidth * r, dh = im.naturalHeight * r;
  ctx.drawImage(im, x + (w - dw) * alignX, y + (h - dh) / 2, dw, dh);
  return { w: dw, h: dh };
}
function text(ctx, s, x, y, { size = 20, weight = 400, color = C.t1, max = 0, align = "left", base = "alphabetic" } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base;
  let t = String(s ?? "");
  if (max) while (t.length > 1 && ctx.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + "…";
  ctx.fillText(t, x, y);
  return ctx.measureText(t).width;
}
/* fit a title on up to two lines, shrinking the font if needed */
function title(ctx, s, x, y, maxW, size) {
  for (let sz = size; sz >= 28; sz -= 4) {
    ctx.font = `600 ${sz}px ${FONT}`;
    const words = String(s).split(/\s+/), lines = [""];
    for (const w of words) {
      const t = lines[lines.length - 1] ? lines[lines.length - 1] + " " + w : w;
      if (ctx.measureText(t).width <= maxW) lines[lines.length - 1] = t; else lines.push(w);
    }
    if (lines.length <= 2 || sz <= 28) {
      lines.slice(0, 2).forEach((l, i) => text(ctx, i === 1 && lines.length > 2 ? l + "…" : l, x, y + i * sz * 1.1, { size: sz, weight: 600, max: maxW }));
      return y + (Math.min(2, lines.length) - 1) * sz * 1.1;
    }
  }
  return y;
}
function cup(ctx, x, y, s, color) {   // a simple trophy glyph (original)
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24);
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(7, 3); ctx.lineTo(17, 3); ctx.lineTo(17, 9); ctx.arc(12, 9, 5, 0, Math.PI); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(7, 5); ctx.lineTo(3, 5); ctx.lineTo(3, 7); ctx.arc(6, 7, 3, Math.PI, Math.PI / 2, true); ctx.moveTo(17, 5); ctx.lineTo(21, 5); ctx.lineTo(21, 7); ctx.arc(18, 7, 3, 0, Math.PI / 2);
  ctx.moveTo(12, 14); ctx.lineTo(12, 18); ctx.moveTo(8, 21); ctx.lineTo(16, 21); ctx.lineTo(15, 18); ctx.lineTo(9, 18); ctx.closePath(); ctx.stroke();
  ctx.restore();
}
function bar(ctx, x, y, w, h, pct, color) {
  ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, pct / 100))), h);
}
function scrim(ctx, from, to, x0, x1) {   // a dark fade so text stays readable over art
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, from); g.addColorStop(1, to);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
async function footer(ctx, y = H - 46) {
  const p = P.state.player || {};
  const av = await img(p.avatar);
  if (av) ctx.drawImage(av, 56, y - 22, 36, 36);
  text(ctx, p.name || "", av ? 104 : 56, y + 3, { size: 20, weight: 600, color: C.t2, base: "middle", max: 600 });
  text(ctx, "made with Popped", W - 56, y + 3, { size: 16, color: C.t3, align: "right", base: "middle" });
}
function canvas() {
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  return [cv, ctx];
}
const fmtDay = t => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const nf = n => P.nf.format(n);

/* ---------- cards ---------- */
async function gameCard(g) {
  const [cv, ctx] = canvas();
  const a = g.assets || {};
  const [hero, logo] = await Promise.all([art(g.appid, "hero", [a.hero, a.sg_hero, a.header]), art(g.appid, "logo", [a.sg_logo])]);
  if (hero) cover(ctx, hero, 0, 0, W, H, 0.65);
  scrim(ctx, "rgba(10,13,17,.96)", "rgba(10,13,17,.25)", 0, W);
  ctx.fillStyle = "rgba(10,13,17,.55)"; ctx.fillRect(0, H - 92, W, 92);
  let y = 60;
  if (logo) { contain(ctx, logo, 56, y, 520, 150, 0); y += 178; }
  else { y = title(ctx, g.name, 56, y + 52, 640, 56) + 40; }
  const pct = g.total_ach ? g.unlocked / g.total_ach * 100 : 0;
  if (g.done) {
    cup(ctx, 56, y - 4, 56, C.gold);
    text(ctx, "100%", 128, y + 44, { size: 64, weight: 700, color: C.gold });
    text(ctx, g.total_ach === 1 ? "The only achievement" : `All ${g.total_ach} achievements`, 56, y + 92, { size: 24, weight: 600, color: C.t1 });
    text(ctx, [g.completed_at ? `Completed ${fmtDay(g.completed_at)}` : "", g.playtime_h ? `${nf(Math.round(g.playtime_h))} hours played` : ""].filter(Boolean).join("  ·  "), 56, y + 126, { size: 20, color: C.t2, max: 640 });
  } else {
    text(ctx, `${g.unlocked}`, 56, y + 50, { size: 64, weight: 700 });
    const w = ctx.measureText(`${g.unlocked}`).width;
    text(ctx, ` / ${g.total_ach}`, 56 + w, y + 50, { size: 34, weight: 400, color: C.t2 });
    bar(ctx, 56, y + 70, 520, 8, pct, C.blue);
    text(ctx, `${Math.floor(pct)}% of the achievements${g.playtime_h ? `  ·  ${nf(Math.round(g.playtime_h))} hours played` : ""}`, 56, y + 110, { size: 22, color: C.t2, max: 640 });
  }
  // rarest unlocked achievements
  const got = (g.achievements || []).filter(x => x.achieved && x.icon).sort((p, q) => (p.pct ?? 100) - (q.pct ?? 100)).slice(0, 8);
  const icons = await Promise.all(got.map(x => img(x.icon)));
  if (got.length) {
    text(ctx, g.done ? "Rarest unlocks" : "Rarest so far", 56, 426, { size: 15, weight: 700, color: C.t3 });
    got.forEach((x, i) => {
      const ix = 56 + i * 82;
      if (icons[i]) ctx.drawImage(icons[i], ix, 440, 64, 64);
      text(ctx, x.pct == null ? "" : `${x.pct}%`, ix + 32, 526, { size: 14, color: x.pct < 5 ? C.gold : C.t2, align: "center" });
    });
  }
  await footer(ctx);
  return cv;
}

async function profileCard(o) {
  const [cv, ctx] = canvas();
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, 250);
  const av = await img(o.avatar);
  if (av) ctx.drawImage(av, 56, 50, 150, 150);
  title(ctx, o.name || "Me", 236, 112, 560, 52);
  text(ctx, [o.level != null ? `Level ${o.level}` : "", o.years ? `${o.years} years on Steam` : "", `${nf(o.games_ach || 0)} games with achievements`].filter(Boolean).join("  ·  "), 236, 182, { size: 21, color: C.t2, max: 900 });
  const stats = [[nf(o.unlocked || 0), "achievements"], [String(o.perfect || 0), "perfect games"], [`${o.avg ?? 0}%`, "average completion"], [nf(o.hours || 0), "hours played"]];
  stats.forEach(([n, l], i) => {
    const x = 56 + i * 280;
    text(ctx, n, x, 318, { size: 44, weight: 300, color: i === 1 ? C.gold : C.t1 });
    text(ctx, l, x, 348, { size: 17, color: C.t3 });
  });
  // perfect games covers, or the rarest unlocks
  const perfect = (o.perfect_recent || []).slice(0, 7);
  if (perfect.length) {
    text(ctx, "Perfect games", 56, 400, { size: 15, weight: 700, color: C.t3 });
    const covers = await Promise.all(perfect.map(p => art(p.appid, "cover")));
    let x = 56;
    covers.forEach((im) => { if (!im) return; cover(ctx, im, x, 414, 96, 144); x += 108; });
    if (x === 56) perfect.length = 0;
  }
  if (!perfect.length) {
    const rare = (o.rarest || []).slice(0, 10);
    text(ctx, "Rarest unlocks", 56, 400, { size: 15, weight: 700, color: C.t3 });
    const ims = await Promise.all(rare.map(r => img(r.icon)));
    rare.forEach((r, i) => { if (ims[i]) ctx.drawImage(ims[i], 56 + i * 82, 416, 64, 64); text(ctx, `${r.pct}%`, 88 + i * 82, 502, { size: 14, color: C.gold, align: "center" }); });
  }
  await footer(ctx);
  return cv;
}

async function yearCard(y) {
  const [cv, ctx] = canvas();
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, H - 92);
  text(ctx, String(y.year), 56, 108, { size: 84, weight: 700, color: C.gold });
  text(ctx, "in achievements", 56, 148, { size: 26, color: C.t2 });
  const diff = y.prev_unlocks ? Math.round((y.unlocks - y.prev_unlocks) / y.prev_unlocks * 100) : null;
  const stats = [[nf(y.unlocks || 0), `unlocks${diff != null ? ` (${diff >= 0 ? "+" : ""}${diff}% on ${y.year - 1})` : ""}`], [String(y.games || 0), "games played"],
    [String((y.perfect || []).length), "perfect games"], [String(y.active_days || 0), "days with an unlock"]];
  stats.forEach(([n, l], i) => { const x = 56 + (i % 2) * 260, yy = 232 + Math.floor(i / 2) * 92; text(ctx, n, x, yy, { size: 44, weight: 300 }); text(ctx, l, x, yy + 28, { size: 16, color: C.t3, max: 240 }); });
  // unlocks per month
  const months = y.months || [], mx = Math.max(1, ...months.map(m => m.n || m.count || m || 0));
  const bx = 640, by = 330, bw = 500, bh = 200, step = bw / 12;
  text(ctx, "Unlocks per month", bx, 92, { size: 15, weight: 700, color: C.t3 });
  months.slice(0, 12).forEach((m, i) => {
    const v = typeof m === "number" ? m : (m.n ?? m.count ?? 0);
    const h = Math.round(v / mx * bh);
    ctx.fillStyle = v === mx ? C.gold : C.blue; ctx.fillRect(bx + i * step + 6, by - h, step - 12, h);
    text(ctx, "JFMAMJJASOND"[i], bx + i * step + step / 2, by + 24, { size: 14, color: C.t3, align: "center" });
  });
  // top games
  const top = (y.top_games || []).slice(0, 4);
  if (top.length) {
    text(ctx, "Most unlocks", 640, 392, { size: 15, weight: 700, color: C.t3 });
    const heads = await Promise.all(top.map(t => art(t.appid, "header")));
    top.forEach((t, i) => {
      const x = 640 + i * 128;
      if (heads[i]) cover(ctx, heads[i], x, 406, 118, 55);
      text(ctx, `${t.n}`, x, 486, { size: 18, weight: 600 }); text(ctx, " unlocks", x + ctx.measureText(`${t.n}`).width, 486, { size: 14, color: C.t3 });
    });
  }
  await footer(ctx);
  return cv;
}

/* ---------- preview dialog ---------- */
const KINDS = { game: gameCard, profile: profileCard, year: yearCard };
P.shareCard = async (kind, data, name) => {
  const ov = P.overlay(`<div class="pc-share"><h3>Share card</h3><div class="pc-share-img">Drawing…</div>
    <div class="pc-share-b"><span class="pc-share-msg"></span><button class="pc-share-copy" disabled>Copy image</button><button class="pc-share-save" disabled>Save PNG</button></div></div>`, "pc-share-ov");
  let url = "";
  try {
    const cv = await KINDS[kind](data);
    url = cv.toDataURL("image/png");
  } catch (e) {
    ov.querySelector(".pc-share-img").textContent = "The card couldn't be drawn.";
    return;
  }
  if (!ov.isConnected) return;
  ov.querySelector(".pc-share-img").innerHTML = `<img src="${url}" alt="">`;
  const msg = ov.querySelector(".pc-share-msg"), copy = ov.querySelector(".pc-share-copy"), save = ov.querySelector(".pc-share-save");
  copy.disabled = save.disabled = false;
  copy.onclick = async () => {
    try {
      const blob = await (await fetch(url)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      msg.textContent = "Copied. Paste it into Discord, a chat or a post.";
    } catch (e) {
      const r = await api.copy_png(url).catch(() => ({}));
      msg.textContent = r.ok ? "Copied. Paste it into Discord, a chat or a post." : "Couldn't copy. Use Save PNG instead.";
    }
  };
  save.onclick = async () => {
    const r = await api.save_share(name || "Popped card", url);
    if (!r.ok) { msg.textContent = r.message || "Couldn't save it."; return; }
    msg.innerHTML = `Saved to ${P.esc(r.path.replace(/\\[^\\]+$/, ""))}. <button class="pc-share-show">Show</button>`;
    msg.querySelector(".pc-share-show").onclick = () => api.show_file(r.path);
  };
};
})();
