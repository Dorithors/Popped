/* Your hunting timeline (a tab on the Popped profile): chapters named after the game you hunted most, and the On this day panel on Home. */
import { I } from "./shared.js";
import { recordText } from "./records.js";
import { hexBadge, BADGE_STEPS } from "./badgeart.js";
const P = window.Popped, $ = P.$, $$ = P.$$, esc = P.esc;

const PAGE = 60, HEXES = 6;
const day = t => new Date(t * 1000);
const fmt = (d, o) => d.toLocaleDateString(undefined, o);
const nf = n => P.nf.format(n);

/* Seasons only where the clock change shows which half of the world this is. Elsewhere the months are named. */
const NORTH = (() => { const o = m => new Date(2026, m, 1).getTimezoneOffset(); return o(0) === o(6) ? null : o(0) > o(6); })();
function when(c) {
  const a = day(c.start), b = day(c.end), y = b.getFullYear();
  if (a.getFullYear() === y && a.getMonth() === b.getMonth()) return fmt(a, { month: "long", year: "numeric" });
  const s = d => Math.floor(((d.getMonth() + 1) % 12) / 3), ys = d => d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);
  if (NORTH != null && s(a) === s(b) && ys(a) === ys(b)) {
    const name = ["Winter", "Spring", "Summer", "Autumn"][(s(a) + (NORTH ? 0 : 2)) % 4];
    return `${name} ${a.getFullYear() === y ? y : `${a.getFullYear()}–${String(y).slice(2)}`}`;
  }
  return `${fmt(a, a.getFullYear() === y ? { month: "long" } : { month: "long", year: "numeric" })} to ${fmt(b, { month: "long", year: "numeric" })}`;
}
const off = n => n < 60 ? `${Math.round(n / 7)} weeks` : n < 700 ? `${Math.round(n / 30.4)} months` : `${Math.round(n / 365)} years`;
const took = n => !n ? "" : n === 1 ? "in one day" : n < 60 ? `in ${n} days` : `in ${off(n)}`;
const icon = a => `<i class="tl-ic" style="background-image:url('${esc(P.cached(a.icon))}')"></i>`;
const openAch = k => {
  if (k[0] === "-") { sessionStorage.setItem("popped.retroAch", k.slice(1)); return P.go(`retro/${k.slice(1).split(":")[0]}`); }
  sessionStorage.setItem("popped.openAch", k); P.go(`game/${k.split(":")[0]}`);
};

function mark(m, x) {
  const row = (pic, title, sub, attr = "") => `<li${attr}>${pic}<span><b>${title}</b><em>${sub}</em></span><time>${fmt(day(m.t), { day: "numeric", month: "short" })}</time></li>`;
  const gl = svg => `<i class="tl-ic gl">${svg}</i>`;
  if (m.kind === "perfect") return row(gl(I.trophy), `${m.mastered ? "Mastered" : "100% in"} <a href="${P.gameHref(m.appid)}">${esc(m.name)}</a>`, [m.nth ? `Your ${P.nth(m.nth)} perfect game` : "", took(m.days)].filter(Boolean).join(", "), ' class="pf"');
  if (m.kind === "round") return row(icon(m.a), m.n === 1 ? "Your first achievement" : `Your ${nf(m.n)}th achievement`, `<a href="${P.gameHref(m.a.appid)}" data-ach="${esc(`${m.a.appid}:${m.a.api}`)}">${esc(m.a.name)}</a> · ${esc(m.a.game)}`);
  if (m.kind === "streak") return row(gl(I.streak), `${m.n} days in a row with an unlock`, m.best ? "Your longest streak" : "Your longest streak so far");
  if (m.kind === "record") { const [t, s] = recordText(m); return row(gl(I.flag), t, s, ' class="rec"'); }
  if (m.kind === "title") return row(gl(I.star), `New title: ${esc(m.title)}`, "On your Popped profile");
  if (m.kind === "look") return row(gl(I.star), `New card look: ${esc(m.name)}`, "From a challenge");
  return "";
}

const noteRow = n => `<li class="tl-note" data-note="${esc(n.id)}"><i class="tl-ic gl">${I.note}</i><span><b>${esc(n.text)}</b><em>Your note · ${P.fmtDate(new Date(n.date + "T12:00").getTime() / 1000)}</em></span><button class="sh-ico" data-edit title="Change this note">${I.edit}</button></li>`;

function chapter(c, i, x, flip) {
  const y = day(c.end).getFullYear();
  const order = list => flip ? [...list].reverse() : list;
  const badges = c.marks.filter(m => m.kind === "badge"), marks = order(c.marks.filter(m => m.kind !== "badge"));
  const big = Math.max(...c.months.map(m => m.n));
  const facts = [`${P.plural(c.n, "unlock")} in ${P.plural(c.all_games, "game")}`, c.days > 1 ? `${c.days} days with an unlock` : "", c.levels ? `level ${c.levels[0]} to ${c.levels[1]}` : ""].filter(Boolean);
  return `<section class="tl-ch" data-i="${i}" data-y="${y}">
    <div class="tl-art">${P.img({ appid: c.appid, name: c.name }, "hero", { fallback: "hide" })}
      <div><span>${esc(when(c))}</span><h2><a href="${P.gameHref(c.appid)}">${esc(c.name)}</a></h2><p>${facts.join(" · ")}</p></div>
      <button class="sh-btn small" data-all>See the unlocks</button></div>
    <div class="tl-body">
      <div class="tl-games">${c.games.map(g => `<button data-game="${g.appid}" title="${esc(g.name)}">${P.img(g, "header", { alt: g.name, fallback: "text" })}<span>${g.done ? I.trophy : ""}${nf(g.n)}</span></button>`).join("")}
        ${c.all_games > c.games.length ? `<button class="tl-more" data-all>+${c.all_games - c.games.length}</button>` : ""}</div>
      ${c.months.length > 1 ? `<div class="tl-months">${order(c.months).map(m => `<button data-month="${m.s}" ${m.n ? "" : "disabled"} title="${esc(fmt(day(m.s), { month: "long", year: "numeric" }))}: ${P.plural(m.n, "unlock")}"><span>${fmt(day(m.s), { month: "short" })}</span><i><i style="width:${m.n / big * 100}%"></i></i><b>${m.n}</b></button>`).join("")}</div>` : ""}
      ${marks.length || c.notes.length ? `<ul class="tl-marks">${marks.map(m => mark(m, x)).join("")}${order(c.notes).map(noteRow).join("")}</ul>` : ""}
      ${c.rare.length || badges.length ? `<div class="tl-two">
        ${c.rare.length ? `<div class="tl-rare"><h4>Rarest${c.ultra ? `<span>${c.ultra} ultra rare</span>` : ""}</h4><div>${c.rare.map(a => `<a href="${P.gameHref(a.appid)}" data-ach="${esc(`${a.appid}:${a.api}`)}" title="${esc(a.name)} · ${esc(a.game)}">${icon(a)}<span>${a.pct}%</span></a>`).join("")}</div></div>` : ""}
        ${badges.length ? `<div class="tl-badges"><h4>Badges</h4><div>${badges.slice(-HEXES).map(m => { const b = x.badges.find(b => b.id === m.id); return `<a href="#/popped/badges" title="${esc(m.name)} · ${BADGE_STEPS[m.step]}">${hexBadge(b?.icon || "star", m.step + 1, 38)}</a>`; }).join("")}${badges.length > HEXES ? `<em>+${badges.length - HEXES}</em>` : ""}</div></div>` : ""}</div>` : ""}
    </div></section>`;
}

export async function timelineTab(root, x) {
  root.innerHTML = `<p class="sh-dim">Loading your timeline…</p>`;
  let r, kind = "", value = "", flip = P.kept("shelf.tlOrder", "new") !== "old", spy = null, ask = 0;
  const load = async () => {
    const mine = ++ask;
    const got = await P.api.timeline(kind, value).catch(() => null);
    if (mine !== ask || !root.isConnected) return;
    if (!got) { root.innerHTML = `<p class="sh-dim">Something went wrong when loading your timeline.</p>`; return; }
    r = got; draw();
  };
  const chapterWhen = c => `${when(c)}: ${c.name}`;

  function draw() {
    const items = flip ? [...r.items].reverse() : r.items;
    const chapters = r.items.filter(c => c.kind === "chapter");
    const years = [...new Set(items.filter(c => c.kind === "chapter").map(c => day(c.end).getFullYear()))];
    const opt = (k, v, l) => `<option value="${esc(`${k}:${v}`)}" ${k === kind && v === value ? "selected" : ""}>${esc(l)}</option>`;
    root.innerHTML = `<div class="tl-top"><select class="sh-select" id="tlF" aria-label="Which games">${opt("", "", "All games")}${opt("perfect", "", "100% games")}
          ${r.genres.length ? `<optgroup label="Genres">${r.genres.map(g => opt("genre", g, g)).join("")}</optgroup>` : ""}
          ${r.tags.length ? `<optgroup label="Your tags">${r.tags.map(t => opt("tag", t.id, t.name)).join("")}</optgroup>` : ""}</select>
        <span class="sh-dim">${P.plural(chapters.length, "chapter")} · ${P.plural(r.n, "unlock")}</span><span class="pp-grow"></span>
        <div class="pp-chips">${[["new", "Newest first"], ["old", "From the start"]].map(([k, l]) => `<button class="${(k === "new") === flip ? "on" : ""}" data-order="${k}">${l}</button>`).join("")}</div>
        <button class="sh-btn ghost small" id="tlAdd">${I.plus}Add a note</button></div>
      <div class="tl"><nav class="tl-years" aria-label="Years">${years.map(y => `<button data-year="${y}">${y}</button>`).join("")}</nav>
        <div class="tl-list">${items.map((c, i) => c.kind === "chapter" ? chapter(c, i, x, flip)
          : c.kind === "break" ? `<p class="tl-break"><span>${off(c.days)} off</span></p>`
          : `<ul class="tl-marks tl-loose">${noteRow(c)}</ul>`).join("") || `<p class="sh-dim">${kind ? "No unlocks in these games yet." : "Your timeline starts with your first unlock."}</p>`}
          ${r.undated ? `<p class="sh-dim">${P.plural(r.undated, "unlock")} from before Steam kept dates ${r.undated === 1 ? "isn't" : "aren't"} on here.</p>` : ""}</div></div>`;
    $("#tlF", root).onchange = e => { const v = e.target.value, i = v.indexOf(":"); kind = v.slice(0, i); value = v.slice(i + 1); load(); };
    $$("[data-order]", root).forEach(b => b.onclick = () => { flip = b.dataset.order === "new"; P.keep("shelf.tlOrder", b.dataset.order); draw(); });
    $("#tlAdd", root).onclick = () => noteForm(null, load);
    $$("[data-note]", root).forEach(n => $("[data-edit]", n).onclick = () => {
      const id = n.dataset.note;
      noteForm(r.items.flatMap(c => c.kind === "note" ? [c] : c.notes || []).find(m => m.id === id), load);
    });
    $$(".tl-ch", root).forEach(s => {
      const c = items[+s.dataset.i];
      $$("[data-all]", s).forEach(b => b.onclick = () => unlocks(chapterWhen(c), c.start, c.end, 0));
      $$("[data-game]", s).forEach(b => b.onclick = () => { const g = c.games.find(g => g.appid === +b.dataset.game); unlocks(`${when(c)}: ${g.name}`, c.start, c.end, g.appid); });
      $$("[data-month]", s).forEach(b => b.onclick = () => { const m = c.months.find(m => m.s === +b.dataset.month); unlocks(fmt(day(m.s), { month: "long", year: "numeric" }), Math.max(m.s, c.start), Math.min(m.e - 1, c.end), 0); });
    });
    $$("[data-ach]", root).forEach(a => a.onclick = e => { if (e.ctrlKey || e.shiftKey) return; e.preventDefault(); openAch(a.dataset.ach); });
    $$("[data-year]", root).forEach(b => b.onclick = () => {
      $(`.tl-ch[data-y="${b.dataset.year}"]`, root)?.scrollIntoView({ block: "start", behavior: "instant" });
      $$("[data-year]", root).forEach(o => o.classList.toggle("on", o === b));
    });
    // The year you're looking at.
    spy?.disconnect();
    spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$("[data-year]", root).forEach(b => b.classList.toggle("on", b.dataset.year === e.target.dataset.y)); }), { root: root.closest("#shMain"), rootMargin: "-20% 0px -75% 0px" });
    $$(".tl-ch", root).forEach(s => spy.observe(s));
    $("[data-year]", root)?.classList.add("on");
  }

  /* What you unlocked in a chapter, a month or one game. */
  async function unlocks(title, start, end, appid) {
    const ov = P.overlay(`<div class="sh-dlg tl-dlg"><header><h3>${esc(title)}</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
      <div class="tl-ul"><p class="sh-dim">Loading…</p></div>
      <footer>${appid ? `<a class="sh-link" href="${P.gameHref(appid)}">Game page</a>` : "<span></span>"}<button class="sh-btn" data-x>Done</button></footer></div>`);
    $$("[data-x]", ov).forEach(b => b.onclick = () => P.closeOverlay());
    const list = $(".tl-ul", ov);
    let n = 0, last = "";
    const more = async () => {
      const u = await P.api.timeline_unlocks(start, end, appid, kind, value, n).catch(() => null);
      if (!list.isConnected) return;
      if (!u) { list.innerHTML = `<p class="sh-dim">Something went wrong when loading your unlocks.</p>`; return; }
      if (!n) list.innerHTML = "";
      $(".tl-next", list)?.remove();
      n += u.items.length;
      list.insertAdjacentHTML("beforeend", u.items.map(a => {
        const d = P.fmtDate(a.t), h = d === last ? "" : `<h4>${d}</h4>`; last = d;
        return `${h}<button class="tl-u" data-ach="${esc(`${a.appid}:${a.api}`)}">${icon(a)}<span><b>${esc(a.name)}</b><em>${appid ? "" : `${esc(a.game)} · `}${a.pct == null ? "" : `${a.pct}% of players`}</em></span></button>`;
      }).join("") + (n < u.total && u.items.length ? `<button class="sh-btn ghost small tl-next">Show more (${nf(u.total - n)} left)</button>` : ""));
      $$("[data-ach]", list).forEach(b => b.onclick = () => { P.closeOverlay(); openAch(b.dataset.ach); });
      $(".tl-next", list)?.addEventListener("click", more);
    };
    more();
  }
  await load();
}

function noteForm(n, done) {
  const today = P.dayKey(new Date());
  const ov = P.overlay(`<div class="sh-dlg tl-dlg"><header><h3>${n ? "Your note" : "Add a note"}</h3><button class="sh-ico" data-x title="Close (Esc)">${I.x}</button></header>
    <label>Date<input class="sh-input" id="tnD" type="date" max="${today}" value="${esc(n?.date || today)}"></label>
    <label>What happened?<input class="sh-input" id="tnT" maxlength="300" placeholder="New PC, finally beat Malenia…" value="${esc(n?.text || "")}" autocomplete="off"></label>
    <footer>${n ? `<button class="sh-link" id="tnR">Remove</button>` : "<span></span>"}<button class="sh-btn primary" id="tnS">${n ? "Save" : "Add note"}</button></footer></div>`);
  $("[data-x]", ov).onclick = () => P.closeOverlay();
  const run = async fn => {
    const r = await fn().catch(e => ({ ok: false, message: e.message || String(e) }));
    if (!r) return;   // The web demo is read-only.
    if (!r.ok) return P.toast(r.message);
    P.closeOverlay(); done();
  };
  const save = () => run(() => P.api.timeline_note_save(n?.id || "", $("#tnD", ov).value, $("#tnT", ov).value));
  $("#tnS", ov).onclick = save;
  $("#tnT", ov).onkeydown = e => { if (e.key === "Enter") save(); };
  $("#tnR", ov)?.addEventListener("click", () => run(() => P.api.timeline_note_remove(n.id)));
  $("#tnT", ov).focus();
}

/* Home: what you did on this date in earlier years. Hidden on days with nothing. */
export async function drawToday(el) {
  const years = await P.api.on_this_day().catch(() => null);
  if (!years || !el.isConnected) return;
  el.hidden = !years.length;
  if (!years.length) return;
  el.innerHTML = `<header><h3>On this day</h3><a class="sh-link" href="#/popped/timeline">Timeline</a></header>
    ${years.slice(0, 4).map(y => `<div class="tl-day"><h4>${y.year}<span>${P.plural(y.ago, "year")} ago</span></h4>
      ${y.done.map(g => `<a href="${P.gameHref(g.appid)}"><i class="tl-ic gl pf">${I.trophy}</i><span><b>${g.mastered ? "Mastered" : "100% in"} ${esc(g.name)}</b></span></a>`).join("")}
      ${y.notes.map(t => `<p><i class="tl-ic gl">${I.note}</i><span><b>${esc(t)}</b></span></p>`).join("")}
      ${y.ach.map(a => `<a href="${P.gameHref(a.appid)}" data-ach="${esc(`${a.appid}:${a.api}`)}">${icon(a)}<span><b>${esc(a.name)}</b><em>${esc(a.game)}${a.pct == null ? "" : ` · ${a.pct}%`}</em></span></a>`).join("")}
      ${y.n > y.ach.length ? `<em class="tl-rest">and ${P.plural(y.n - y.ach.length, "more unlock")}</em>` : ""}</div>`).join("")}`;
  $$("[data-ach]", el).forEach(a => a.onclick = e => { if (e.ctrlKey || e.shiftKey) return; e.preventDefault(); openAch(a.dataset.ach); });
}
