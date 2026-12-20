/* Runs with splits, drawn like a classic splits table. Used by the companion and the stream page (stream.py /timer).
 * A run: {since, splits (split times, ms), segs [{name, icon, pb, gold, sum, n}], was (times before the run you
 * just finished), attempts, cmp: "pb" | "best" | "avg"}. */
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const two = n => String(n).padStart(2, "0");
  /* 1:02:03.4, 2:03.4 or 3.4 (short = no tenths). */
  function time(ms, short = false) {
    if (ms == null) return "–";
    ms = Math.max(0, Math.round(ms));
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
    const out = h ? `${h}:${two(m)}:${two(r)}` : m ? `${m}:${two(r)}` : `${r}`;
    return short && s >= 60 ? out : `${out}.${Math.floor(ms % 1000 / 100)}`;
  }
  const delta = ms => (ms < 0 ? "−" : "+") + time(Math.abs(ms));
  const CMPS = [["pb", "Personal best"], ["best", "Best segments"], ["avg", "Average"]];

  /* Split times to compare with, one per segment (null where there's nothing to compare with). */
  function compare(segs, cmp) {
    let total = 0, gone = false;
    if (cmp === "pb") return segs.map(s => s.pb || null);
    return segs.map(s => {
      const seg = cmp === "best" ? s.gold : s.n ? s.sum / s.n : 0;
      if (!seg) gone = true;
      total += seg;
      return gone ? null : total;
    });
  }

  function view(x, now) {
    const running = !!x.since, splits = x.splits || [];
    const free = !x.segs.length;   // A run without segments yet: its splits are its rows.
    const done = !running && splits.length > 0 && (free || splits.length >= x.segs.length);
    const base = done && x.was?.length ? x.was : x.segs;   // After a finish: still the times from before.
    const cmps = compare(base, x.cmp);
    const at = running ? now - x.since : splits.at(-1) || 0;
    const count = free ? splits.length + (running ? 1 : 0) : x.segs.length;
    const rows = [];
    for (let i = 0; i < count; i++) {
      const s = x.segs[i] || { name: `Split ${i + 1}`, icon: "" }, b = base[i] || {}, c = cmps[i] ?? null;
      const row = { name: s.name, icon: s.icon, time: c, delta: null, cls: "", cur: running && i === splits.length };
      if (i < splits.length) {
        const t = splits[i], seg = t - (splits[i - 1] || 0);
        row.time = t;
        if (c) { row.delta = t - c; row.cls = row.delta < 0 ? "ahead" : "behind"; }
        if (!free && seg > 0 && (!b.gold || seg < b.gold)) row.cls = "gold";   // Your fastest time for this segment.
      } else if (row.cur && c && at > c) { row.delta = at - c; row.cls = "behind live"; }
      rows.push(row);
    }
    // The big timer: green while you're ahead, red when behind, gold for a new personal best.
    const i = Math.min(splits.length, count - 1), c = cmps[running ? splits.length : i];
    const oldPb = base.at?.(-1)?.pb;
    let cls = "";
    if (done) cls = oldPb && at < oldPb ? "gold" : oldPb ? (at < oldPb ? "ahead" : "behind") : "";
    else if (running && c) cls = at <= c ? "ahead" : "behind";
    const golds = x.segs.map(s => s.gold);
    const sob = golds.length && golds.every(Boolean) ? golds.reduce((a, b) => a + b, 0) : null;
    const left = golds.slice(splits.length);
    const bpt = running && !free && left.every(Boolean) ? Math.max(at, (splits.at(-1) || 0) + left.reduce((a, b) => a + b, 0)) : null;
    // How the last segment went against the comparison's segment.
    let prev = null;
    const k = splits.length - 1;
    if (k >= 0 && cmps[k] && (k === 0 || cmps[k - 1])) prev = (splits[k] - (splits[k - 1] || 0)) - (cmps[k] - (cmps[k - 1] || 0));
    return { rows, running, done, at, cls, seg: running ? at - (splits.at(-1) || 0) : null, sob, bpt, prev,
      pb: x.segs.at(-1)?.pb || null, attempts: x.attempts || 0, cmp: x.cmp };
  }

  /* The table, the big timer and the numbers under it. */
  function html(v, { info = true } = {}) {
    const row = r => `<div class="ps-r ${r.cur ? "cur" : ""}">${r.icon ? `<i class="ps-i" style="background-image:url('${esc(r.icon)}')"></i>` : `<i class="ps-i none"></i>`}
      <span class="ps-n">${esc(r.name)}</span><span class="ps-d ${r.cls}">${r.delta != null ? delta(r.delta) : ""}</span><span class="ps-t">${time(r.time, r.delta == null && !r.cur && r.time != null)}</span></div>`;
    const line = (label, value, cls = "") => value == null ? "" : `<div><span>${label}</span><b class="${cls}">${value}</b></div>`;
    return `<div class="ps-rows">${v.rows.map(row).join("")}</div>
      <div class="ps-big">${v.seg != null ? `<span class="ps-seg" data-ps="seg">${time(v.seg)}</span>` : ""}<b class="ps-timer ${v.cls}" data-ps="timer">${time(v.at)}</b></div>
      ${info ? `<div class="ps-info">
        ${line("Previous segment", v.prev != null ? delta(v.prev) : null, v.prev != null ? (v.prev < 0 ? "ahead" : "behind") : "")}
        ${line("Best possible time", v.bpt != null ? time(v.bpt) : null)}
        ${line("Sum of best", v.sob != null ? time(v.sob) : null)}
        ${line("Personal best", v.pb ? time(v.pb) : null)}
        ${line("Attempts", v.attempts ? v.attempts.toLocaleString() : null)}</div>` : ""}`;
  }

  /* Ten times a second: only the parts that move. Returns false when the whole table needs drawing again. */
  function tick(root, x, now) {
    const v = view(x, now), el = root.querySelector('[data-ps="timer"]');
    if (!el) return false;
    el.textContent = time(v.at);
    el.className = `ps-timer ${v.cls}`;
    const seg = root.querySelector('[data-ps="seg"]');
    if (seg && v.seg != null) seg.textContent = time(v.seg);
    const cur = v.rows.find(r => r.cur), d = root.querySelector(".ps-r.cur .ps-d");
    if (cur && d) { d.textContent = cur.delta != null ? delta(cur.delta) : ""; d.className = `ps-d ${cur.cls}`; }
    return true;
  }

  window.PoppedSplits = { view, html, tick, time, delta, CMPS };
})();
