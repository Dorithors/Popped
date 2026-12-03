/* Look picker: full-screen gallery shown on first launch (and from Settings). */
"use strict";
(function () {
const P = window.Popped;

/* Small drawings of each layout. Plain boxes in each look's palette. */
const MOCK = {
  shelf: `<div class="mk mk-shelf"><i class="top"></i><i class="side"></i><div class="row">${"<b></b>".repeat(5)}</div><div class="row r2">${"<b></b>".repeat(5)}</div></div>`,
  couch: `<div class="mk mk-couch"><i class="top"></i><div class="row">${"<b></b>".repeat(4)}</div><i class="bar"></i></div>`,
  spotlight: `<div class="mk mk-spot"><i class="bg"></i><div class="row">${"<b></b>".repeat(7)}</div><i class="logo"></i><i class="btn"></i></div>`,
  dashboard: `<div class="mk mk-dash"><i class="hero"></i><div class="row">${"<b></b>".repeat(6)}</div><div class="row r2">${"<b></b>".repeat(6)}</div></div>`,
  crossbar: `<div class="mk mk-xmb"><i class="wave"></i><div class="cats">${"<b></b>".repeat(6)}</div><div class="items">${"<b></b>".repeat(4)}</div></div>`,
  tiles: `<div class="mk mk-tiles"><i class="guide"></i><i class="hero"></i><div class="row">${"<b></b>".repeat(4)}</div></div>`,
  channels: `<div class="mk mk-nxe"><div class="ch">${"<b></b>".repeat(4)}</div><div class="ch c2">${"<b></b>".repeat(4)}</div><div class="ch c3">${"<b></b>".repeat(4)}</div></div>`,
  blades: `<div class="mk mk-blades"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i><div class="panel"></div></div>`,
};

P.showPicker = ({ firstRun = false } = {}) => {
  const cur = P.state.settings.look;
  let sel = P.lookById(cur)?.ready ? cur : (P.LOOKS.find(l => l.ready) || {}).id;
  const el = document.createElement("div");
  el.className = "pk";
  el.innerHTML = `${P.winBar()}<div class="pk-in">
    <header><h1>${firstRun ? "Pick a look" : "Change look"}</h1>
      <p>Each look is its own layout. You can switch any time in Settings.</p></header>
    <div class="pk-grid">${P.LOOKS.map(l => `<button class="pk-card ${l.ready ? "" : "soon"} ${l.id === sel ? "on" : ""}" data-id="${l.id}" ${l.ready ? "" : "disabled"}>
        <div class="pk-mock">${MOCK[l.id] || ""}</div>
        <div class="pk-meta"><b>${P.esc(l.name)}</b><span>Inspired by ${P.esc(l.inspired)}</span>
          <em>${l.ready ? P.esc(l.blurb) : "Coming later"}</em></div></button>`).join("")}</div>
    <footer>${firstRun ? "" : `<button class="pk-btn ghost" id="pkCancel">Cancel</button>`}
      <button class="pk-btn" id="pkGo">${firstRun ? "Continue" : "Use this look"}</button></footer></div>`;
  document.body.appendChild(el);
  P.wireWin(el);
  P.$$(".pk-card", el).forEach(c => c.onclick = () => {
    sel = c.dataset.id; P.$$(".pk-card", el).forEach(x => x.classList.toggle("on", x === c));
  });
  P.$$(".pk-card", el).forEach(c => c.ondblclick = () => P.setLook(c.dataset.id));
  P.$("#pkGo", el).onclick = () => { if (sel === cur && !firstRun) el.remove(); else P.setLook(sel); };
  const cancel = P.$("#pkCancel", el); if (cancel) cancel.onclick = () => el.remove();
  const onKey = e => {
    if (e.key === "Escape" && !firstRun) { el.remove(); document.removeEventListener("keydown", onKey); }
    if (e.key === "Enter") P.$("#pkGo", el).click();
  };
  document.addEventListener("keydown", onKey);
};
})();
