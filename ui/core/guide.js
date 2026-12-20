/* Your own guides: a small Markdown drawn the same way in every look and the companion.
   # Heading, - [ ] step, - list, 1. list, > tip, **bold**, *italic*, [link](https://…),
   ![caption](pic:<name>) and {{ach:<apiname>}}. A heading with an achievement in it is that achievement's section. */
(() => {
  const P = window.Popped, esc = P.esc;
  const ACH = /\{\{ach:([^{}\s]{1,200})\}\}/g;
  const pic = (appid, name) => /^[0-9a-f]{12}\.(png|jpg|webp|gif)$/.test(name) && P.artBase ? `${P.artBase}/guidepic/${appid}/${name}` : "";
  function achChip(api, ctx) {
    const a = ctx.by?.[api];
    if (!a) return `<span class="pg-ach gone" title="This achievement isn't in the game any more">${esc(api)}</span>`;
    const icon = a.achieved ? a.icon : a.icongray || a.icon;
    return `<button type="button" class="pg-ach ${a.achieved ? "got" : ""}" data-ach="${esc(api)}" title="${esc(a.desc || "")}">`
      + `<i style="${icon ? `background-image:url('${esc(P.cached(icon))}')${a.achieved ? "" : P.greyIcon(a)}` : ""}"></i>`
      + `<b>${esc(a.name)}</b><em>${a.achieved ? "✓" : a.pct != null ? a.pct + "%" : ""}</em></button>`;
  }
  function inline(s, ctx) {
    const parts = String(s).split(ACH);   // Odd parts are apinames.
    return parts.map((p, i) => i % 2 ? achChip(p, ctx) : esc(p)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<i>$2</i>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s"]+)\)/g, (m, t, u) => `<a href="${u}">${t}</a>`)).join("");
  }
  /* The guide as HTML. ctx = {appid, by: {apiname: achievement}, edit: tick boxes work}. */
  function html(text, ctx = {}) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    let out = "", list = "", para = [];
    const endPara = () => { if (para.length) out += `<p>${para.join("<br>")}</p>`; para = []; };
    const endList = () => { if (list) out += `</${list}>`; list = ""; };
    const open = kind => { endPara(); if (list !== kind) { endList(); out += `<${kind}${kind === "ul" ? "" : ""}>`; list = kind; } };
    lines.forEach((raw, n) => {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { endPara(); endList(); return; }
      if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
        endPara(); endList();
        const lvl = m[1].length, apis = [...m[2].matchAll(ACH)].map(x => x[1]);
        out += `<h${lvl + 2} class="pg-h" data-line="${n}"${apis.length ? ` data-for="${esc(apis.join(" "))}"` : ""}>${inline(m[2], ctx)}</h${lvl + 2}>`;
      } else if ((m = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)/))) {
        open("ul");
        const done = m[1] !== " ";
        out += `<li class="pg-chk ${done ? "done" : ""}"><label><input type="checkbox" data-line="${n}" ${done ? "checked" : ""} ${ctx.edit === false ? "disabled" : ""}><span>${inline(m[2], ctx)}</span></label></li>`;
      } else if ((m = line.match(/^\s*!\[([^\]]*)\]\(pic:([^)\s]+)\)\s*$/))) {
        endPara(); endList();
        const src = pic(ctx.appid, m[2]);
        out += src ? `<figure class="pg-pic"><img src="${esc(src)}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${inline(m[1], ctx)}</figcaption>` : ""}</figure>`
          : `<p class="pg-nopic">${esc(m[1] || "Picture")}: not on this PC</p>`;
      } else if ((m = line.match(/^\s*[-*]\s+(.*)/))) {
        open("ul"); out += `<li>${inline(m[1], ctx)}</li>`;
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) {
        open("ol"); out += `<li>${inline(m[1], ctx)}</li>`;
      } else if ((m = line.match(/^>\s?(.*)/))) {
        endPara(); endList(); out += `<blockquote class="pg-tip">${inline(m[1], ctx)}</blockquote>`;
      } else {
        endList(); para.push(inline(line, ctx));
      }
    });
    endPara(); endList();
    return out;
  }
  /* The part of the guide under a heading that names this achievement, or "". */
  function section(text, api) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const tag = `{{ach:${api}}}`;
    const at = lines.findIndex(l => /^#{1,3}\s/.test(l) && l.includes(tag));
    if (at < 0) return "";
    const lvl = lines[at].match(/^#+/)[0].length;
    let end = lines.findIndex((l, i) => i > at && (l.match(/^(#{1,3})\s/)?.[1].length ?? 9) <= lvl);
    if (end < 0) end = lines.length;
    return lines.slice(at + 1, end).join("\n").trim() ? lines.slice(at, end).join("\n") : "";
  }
  /* Ticks or unticks the step on line n. */
  function toggle(text, n) {
    const lines = String(text || "").split("\n");
    if (lines[n] != null) lines[n] = lines[n].replace(/^(\s*[-*]\s+)\[([ xX])\]/, (m, a, b) => `${a}[${b === " " ? "x" : " "}]`);
    return lines.join("\n");
  }
  const steps = text => { const all = String(text || "").match(/^\s*[-*]\s+\[[ xX]\]/gm) || []; return { n: all.length, done: all.filter(s => !/\[ \]/.test(s)).length }; };
  P.guide = { html, section, toggle, steps, pic };
})();
