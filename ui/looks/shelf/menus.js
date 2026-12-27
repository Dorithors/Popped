/* Shelf: right-click menus for games and friends, and a game's Properties. */
import { menu } from "./shared.js";
import { statusItems } from "./backlog.js";
import { openTagPicker, tagMenuItems, tagChips } from "./tags.js";
import { sideChanged } from "./frame.js";
const P = window.Popped, S = P.state, $ = P.$, $$ = P.$$, esc = P.esc;

/* Your owned game by appid, from the library list. */
async function ownedGame(appid) {
  const L = await P.data.lib().catch(() => null);
  return L && ([...L.games, ...(L.noach || [])].find(g => g.appid === appid) || null);
}
const at = e => { const dot = document.createElement("span"); return [dot, { x: e.clientX, y: e.clientY }]; };

export function playItem(g) {
  const st = g.inst_state, now = P.playState(g.appid);
  if (now) return { label: now === "running" ? "Stop…" : now === "force" ? "Force stop…" : P.playText(g.appid), on: () => { if (now === "running" || now === "force") P.actions.stopGame(g.appid, g.name); } };
  if (st === "downloading" || st === "paused") return { label: st === "paused" ? "Paused in Steam" : `Downloading${g.dl_pct != null ? ` ${g.dl_pct}%` : ""}`, on: () => P.go("downloads") };
  if (g.installed === false) return { label: "Install…", on: () => P.actions.install(g.appid, g.name) };
  return { label: st === "update" ? "Update and play" : "Play", on: () => P.actions.play(g.appid, g.name) };
}
/* What you can do with an installed game's files. */
export const fileItems = g => g.installed ? [
  { label: "Browse local files", on: () => P.actions.browseFiles(g.appid) },
  { label: "Verify game files…", hint: "in Steam", on: () => P.actions.verify(g.appid, g.name) },
  { label: `Uninstall…${g.size ? ` (${P.bytes(g.size)})` : ""}`, hint: "Steam asks first", on: () => P.actions.uninstall(g.appid) },
] : [];

function gameItems(g, at) {
  const page = !(P.route.name === "game" && +P.route.arg === g.appid);
  return [
    playItem(g),
    { sep: true },
    ...(page ? [{ label: g.no_ach ? "Game page" : "Achievements", on: () => P.go(`game/${g.appid}`) }] : []),
    { label: "Store page", on: () => P.go(`app/${g.appid}`) },
    { sep: true }, ...statusItems(g), { sep: true }, ...tagMenuItems(g, at),
    ...(g.installed ? [{ sep: true }, ...fileItems(g)] : []),
    { sep: true },
    ...(g.no_ach ? [] : [{ label: "Hide from library", on: () => P.actions.hide(g.appid, true) }]),
    { label: "Properties…", on: () => openProps(g.appid) },
  ];
}

/* Right-click on any of your games, double-click a game in the left list to play it. */
let wired = false;
export function wireMenus() {
  if (wired) return;
  wired = true;
  document.addEventListener("contextmenu", async e => {
    if (!document.querySelector(".sh")) return;   // Another look is showing.
    const a = e.target.closest?.("a[href^='#/game/'], a[href^='#/app/'], [data-appid], a[href^='#/friend/']");
    if (!a || e.target.closest("input, textarea")) return;
    const fr = a.getAttribute("href")?.match(/^#\/friend\/(\d{17})$/);
    if (fr) { e.preventDefault(); return friendMenu(fr[1], a, e); }
    const id = +(a.dataset.appid || a.getAttribute("href")?.match(/^#\/(?:game|app)\/(\d+)/)?.[1]);
    if (!id) return;
    e.preventDefault();
    if (id < 0) {   // A retro game.
      const [dot, pos] = at(e), g = (await P.data.retro().catch(() => null))?.games.find(x => x.appid === id);
      return g && menu(dot, retroItems(g), { at: pos });
    }
    const g = await ownedGame(id);
    const [dot, pos] = at(e), no = a.closest(".sh-rc")?.querySelector(".sh-rc-x");   // On the Recommended page.
    const skip = no ? [{ sep: true }, { label: "Not interested", on: () => no.click() }] : [];
    menu(dot, g ? [...gameItems(g, pos), ...skip] : [{ label: "Store page", on: () => P.go(`app/${id}`) },
      { label: "Add to wishlist in Steam", on: () => P.actions.openUrl(`steam://store/${id}`) }, ...skip], { at: pos });
  });
  document.addEventListener("dblclick", async e => {
    const row = e.target.closest?.(".sh-row[data-appid]"); if (!row) return;
    const g = await ownedGame(+row.dataset.appid);
    if (g && !P.playState(g.appid)) playItem(g).on();
  });
}

const retroItems = g => [{ label: "Achievements", on: () => P.go(`retro/${-g.appid}`) },
  { label: "On RetroAchievements", on: () => P.actions.openUrl(`https://retroachievements.org/game/${-g.appid}`) }, { sep: true }, ...statusItems(g)];

/* Friends: their page, Steam chat and their Steam profile. */
function friendMenu(sid, a, e) {
  const [dot, pos] = at(e);
  const url = `https://steamcommunity.com/profiles/${sid}`;
  menu(dot, [
    ...(P.route.name === "friend" && P.route.arg === sid ? [] : [{ label: "View profile", on: () => P.go(`friend/${sid}`) }]),
    { label: "Message in Steam", on: () => P.actions.openUrl(`steam://friends/message/${sid}`) },
    { label: "Steam profile", on: () => P.actions.openUrl(`steam://openurl/${url}`) },
    { sep: true },
    { label: "Copy profile link", on: async () => { try { await navigator.clipboard.writeText(url); P.toast("Link copied"); } catch { P.toast(url); } } },
  ], { at: pos });
}

const ART = [["cover", "Cover", "The tall picture in your library"], ["header", "Wide picture", "The tiles on Home"], ["hero", "Background", "Behind the game's page"],
  ["logo", "Logo", "On top of the background. A see-through PNG looks best"], ["icon", "Icon", "The left list and small rows"]];
/* A game's Properties, like Steam's: General, Achievements, Artwork, Installed files. */
export async function openProps(appid) {
  const base = await ownedGame(appid);
  const [g, files, pop] = await Promise.all([
    base && !base.no_ach ? P.data.game(appid).catch(() => null) : null,
    P.api.game_files(appid).catch(() => ({ installed: false })),
    P.api.game_popup(appid).catch(() => null),
  ]);
  const x = g || base; if (!x) return P.toast("That game isn't in your library.");
  const tabs = [["general", "General"], ...(g ? [["ach", "Achievements"], ...(pop ? [["pop", "Popups"]] : [])] : []), ["art", "Artwork"], ["files", "Installed files"]];   // No achievements: no popups either.
  const ov = P.overlay(`<div class="sh-props"><nav>${tabs.map(([k, l]) => `<button data-pt="${k}">${l}</button>`).join("")}</nav>
    <div class="sh-props-b"><h3 id="ppName">${esc(x.name)}</h3><div id="ppBody"></div>
    <div class="sh-goal-acts"><span class="sh-sp"></span><button class="sh-btn primary" id="ppClose">Done</button></div></div></div>`, "sh-goal-ov sh-props-ov");
  const body = $("#ppBody", ov);
  let artView = 0;   // Goes up when you leave the art list, so a slow answer is dropped.
  let changed = false;
  const check = (id, on, label, sub = "") => `<label class="sh-props-ck"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><span><b>${label}</b>${sub ? `<em>${sub}</em>` : ""}</span></label>`;
  const draw = tab => {
    artView++;
    $$("[data-pt]", ov).forEach(b => b.classList.toggle("on", b.dataset.pt === tab));
    if (tab === "general") {
      body.innerHTML = `<label class="sh-props-f"><b>Status</b><select class="sh-select" id="ppStatus"><option value="">No status</option>
            ${Object.entries(P.STATUS).map(([k, l]) => `<option value="${k}" ${(g || x).status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
            <em>Playing games come first on Home and in the left list. Put them in order on the Backlog page.</em></label>`
        + `<div class="sh-props-f"><b>Your tags</b><span class="sh-props-tags" id="ppTags">${tagChips(g || x) || `<span class="sh-dim small">No tags</span>`}<button class="sh-link" id="ppTagBtn">${(g || x).tags?.length ? "Change" : "Add tags"}</button></span></div>`
        + `<label class="sh-props-f"><b>Your score</b><select class="sh-select" id="ppScore"><option value="">No score</option>
            ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => `<option value="${n}" ${(g || x).score === n ? "selected" : ""}>${n} out of 10</option>`).join("")}</select>
            <em>Only you see it. Sort and filter by it in Library.</em></label>`
        + `<label class="sh-props-f"><b>Name</b><input class="sh-input" type="text" id="ppNm" maxlength="120" spellcheck="false" value="${esc(x.steam_name ? x.name : "")}" placeholder="${esc(P.realName(x))}">
            <em>${x.steam_name ? `Steam calls it ${esc(x.steam_name)}. ` : ""}Your own name shows everywhere in Popped. Leave it empty for Steam's name.</em></label>`
        + (g ? `<label class="sh-props-f"><b>Your time to 100%</b><span><input class="sh-input" type="number" id="ppTime" min="0" max="10000" step="0.5" value="${g.time_src === "own" && g.c100_h ? g.c100_h : ""}" placeholder="hours"> hours</span>
            <em>Popped uses it for time left, forecasts and What next. Leave it empty to clear it.</em></label>` : "")
        + (g && !g.maxed ? `<label class="sh-props-f"><b>Difficulty</b><select class="sh-select" id="ppDiff"><option value="">${g.done ? "Popped's own" : `Popped's own (${P.DIFF[g.auto_diff || g.diff]})`}</option>
            ${["easy", "moderate", "hard", "brutal"].map(d => `<option value="${d}" ${g.own_diff === d ? "selected" : ""}>${P.DIFF[d]}</option>`).join("")}</select>
            <em>${g.done ? "This game is already perfect, so you only see it if it gets new achievements." : "Popped uses it for filters, sorting and suggestions."}</em></label>` : "")
        + (g ? check("ppHide", false, "Hide from library", "You can unhide it in Settings › Library.") : "");
      $("#ppStatus", ov)?.addEventListener("change", e => { changed = true; P.actions.setStatus(appid, e.target.value, x.name); });
      $("#ppScore", ov).addEventListener("change", e => { changed = true; (g || x).score = +e.target.value || null; P.actions.setScore(appid, +e.target.value || null); });
      const tagBtn = () => $("#ppTagBtn", ov).onclick = e => { changed = true; openTagPicker(e.currentTarget, g || x, null, () => {
        const box = $("#ppTags", ov); if (!box) return;
        box.innerHTML = `${tagChips(g || x) || `<span class="sh-dim small">No tags</span>`}<button class="sh-link" id="ppTagBtn">${(g || x).tags?.length ? "Change" : "Add tags"}</button>`; tagBtn();
      }); };
      tagBtn();
      $("#ppNm", ov).addEventListener("change", async e => {
        const real = P.realName(x), r = await P.actions.setName(appid, e.target.value).catch(() => null);
        if (!r?.name) return;
        changed = true; x.name = r.name; x.steam_name = r.name === real ? "" : real; sideChanged();
        P.toast(x.steam_name ? "Name saved" : "Using Steam's name");
        if (!ov.isConnected) return P.rerender();   // Saved by closing the window.
        $("#ppName", ov).textContent = x.name;
        if ($("#ppNm", ov)) { $("#ppNm", ov).value = x.steam_name ? x.name : ""; $("#ppNm", ov).nextElementSibling.textContent = `${x.steam_name ? `Steam calls it ${x.steam_name}. ` : ""}Your own name shows everywhere in Popped. Leave it empty for Steam's name.`; }
      });
      $("#ppNm", ov).onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
      $("#ppDiff", ov)?.addEventListener("change", e => {
        changed = true; g.auto_diff ||= g.diff; g.own_diff = e.target.value; P.actions.setDifficulty(appid, e.target.value || null);
        P.toast(e.target.value ? `Difficulty set to ${P.DIFF[e.target.value]}` : "Using Popped's own difficulty");
      });
      $("#ppTime", ov)?.addEventListener("change", e => {
        const v = e.target.value === "" ? null : +e.target.value;
        if (v != null && !(v > 0 && v <= 10000)) return P.toast("Use a number of hours from 0.5 to 10,000.");
        changed = true; P.actions.setTime(appid, v); P.toast(v == null ? "Time cleared" : `Saved: ${v} hours to 100%`);
      });
      $("#ppHide", ov)?.addEventListener("change", e => { if (!e.target.checked) return; P.closeOverlay(); P.actions.hide(appid, true).then(() => P.route.name === "game" && P.go("library")); });
    } else if (tab === "ach") {
      const sets = g.set_list || [], onl = g.online;
      const pick = (id, skip, extra = "") => `<select class="sh-select small" ${id} ${extra}><option value="count" ${skip ? "" : "selected"}>Counted</option><option value="skip" ${skip ? "selected" : ""}>Skipped</option></select>`;
      body.innerHTML = `<div class="sh-props-row"><b>Achievements</b><span>${g.unlocked}/${g.total_ach} unlocked</span></div>`
        + (onl?.n ? `<div class="sh-props-row"><b>Online achievements</b><span>${onl.only ? `This game is online only, so they always count (${onl.n}).` : `${onl.n} · ${pick(`id="ppOnl"`, onl.skip)}`}</span></div>` : "")
        + (sets.length > 1 ? `<h4>Achievement sets</h4>${sets.map(s => `<div class="sh-props-row"><b>${esc(P.setName(s.name, P.realName(g)))}${s.dlc ? " <em>DLC</em>" : ""}</b>
            <span>${s.unlocked}/${s.total} · ${pick(`data-set="${s.id}"`, s.skip)}</span></div>`).join("")}` : "")
        + `<p class="sh-dim small">Skipped achievements don't count for time left, difficulty, the hunt plan or your session goal. Steam's own numbers stay the same.</p>`;
      $("#ppOnl", ov)?.addEventListener("change", e => { changed = true; P.actions.setOnline(appid, (e.target.value === "skip") === !!S.settings.skip_online ? null : e.target.value); });
      $$("[data-set]", ov).forEach(sel => sel.onchange = () => {
        const s = sets.find(v => v.id === +sel.dataset.set); changed = true;
        P.actions.setSet(appid, s.id, (sel.value === "skip") === !!s.def ? null : sel.value);
      });
    } else if (tab === "pop") {
      drawPop();
    } else if (tab === "art") {
      drawArt();
    } else {
      body.innerHTML = files.installed ? `<div class="sh-props-row"><b>Folder</b><span class="sh-props-path">${esc(files.path || "Not found")}</span></div>
          <div class="sh-props-row"><b>Size on disk</b><span>${P.bytes(files.size)}</span></div>
          ${files.updated ? `<div class="sh-props-row"><b>Last updated</b><span>${P.fmtDate(files.updated)}</span></div>` : ""}
          ${files.dlc ? `<div class="sh-props-row"><b>DLC</b><span>${P.plural(files.dlc, "DLC")} you own</span></div>` : ""}
          <div class="sh-props-acts">${fileItems({ ...x, installed: true, size: files.size }).map((it, i) => `<button class="sh-btn ghost" data-fi="${i}">${esc(it.label)}</button>`).join("")}</div>
          <p class="sh-dim small">Verify and Uninstall happen in Steam. Popped only reads Steam's files.</p>`
        : `<p>${esc(x.name)} isn't installed on this PC.</p><div class="sh-props-acts"><button class="sh-btn" id="ppInst">Install…</button></div>`;
      const items = fileItems({ ...x, installed: true, size: files.size });
      $$("[data-fi]", ov).forEach(b => b.onclick = () => items[+b.dataset.fi].on());
      $("#ppInst", ov)?.addEventListener("click", () => P.actions.install(appid, x.name));
    }
  };
  /* Popups: on or off, another style and your own sounds for this game. */
  const drawPop = () => {
    const normal = P.allPopups().find(p => p[0] === S.settings.notify.style)?.[1] || "";
    const snd = (kind, label, test) => `<div class="sh-props-row"><b>${label}</b><span><i>${pop.sounds[kind] ? "Your file" : "Normal sound"}</i>
      <button class="sh-btn ghost small" data-ptest="${kind}">${test}</button><button class="sh-btn ghost small" data-pfile="${kind}">Choose file…</button>
      ${pop.sounds[kind] ? `<button class="sh-btn ghost small" data-pclear="${kind}">Reset</button>` : ""}</span></div>`;
    body.innerHTML = check("ppPop", pop.on, "Show achievement popups", "Switch them off for a game you'd rather play without them.")
      + `<label class="sh-props-f"><b>Style</b><select class="sh-select" id="ppStyle"><option value="">Same as other games (${normal})</option>
        ${P.allPopups().map(([id, l]) => `<option value="${id}" ${pop.style === id ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <h4>Sounds</h4>${snd("unlock", "Achievement unlocked", "Test")}${snd("complete", "Game completed", "Test")}
        <p class="sh-dim small">Your own sound for this game goes before the ones in Settings. Use an .mp3, .wav, .ogg or .m4a file up to 8 MB.</p>`;
    $("#ppPop", ov).onchange = e => { pop.on = e.target.checked; P.actions.setPopups(appid, pop.on, x.name); };
    $("#ppStyle", ov).onchange = async e => { pop.style = e.target.value; await P.api.set_popup_style(appid, pop.style); P.toast("Popup style saved"); };
    $$("[data-ptest]", body).forEach(b => b.onclick = () => P.api.preview_game_popup(appid, b.dataset.ptest));
    const sound = async (kind, file) => {
      if (!await P.actions.setGameSound(appid, kind, file)) return;
      pop.sounds[kind] = file ? file.name : "";
      if (ov.isConnected && $("[data-pt=pop]", ov).classList.contains("on")) drawPop();
    };
    $$("[data-pclear]", body).forEach(b => b.onclick = () => sound(b.dataset.pclear, null));
    $$("[data-pfile]", body).forEach(b => b.onclick = () => {
      const f = Object.assign(document.createElement("input"), { type: "file", accept: ".mp3,.wav,.ogg,.m4a,audio/*" });
      f.onchange = () => f.files[0] && sound(b.dataset.pfile, f.files[0]);
      f.click();
    });
  };
  /* Artwork: every picture with your own file, SteamGridDB or Steam's again. */
  const drawArt = () => {
    artView++;
    if (!P.artBase) { body.innerHTML = `<p class="sh-dim">${P.IS_WEB ? "Your own art needs Popped for Windows." : "Popped can't reach its art right now. Restart Popped and try again."}</p>`; return; }
    body.innerHTML = `<p class="sh-dim small">Use your own pictures for this game. Only Popped shows them, Steam stays the same.</p>` + ART.map(([k, label, hint]) => {
      const mine = P.ownArt[appid]?.[k];
      return `<div class="sh-art-row"><div class="sh-art-pic ${k}">${P.img(x, k, { cls: "", fallback: k === "icon" ? "letter" : k === "cover" ? "built" : k === "logo" ? "text" : "hide" })}</div>
        <div class="sh-art-t"><b>${label}${mine ? ` <em>Yours</em>` : ""}</b><span>${hint}</span><div class="sh-props-acts">
          <button class="sh-btn ghost" data-afile="${k}">Choose file…</button><button class="sh-btn ghost" data-asgdb="${k}">SteamGridDB…</button>
          ${mine ? `<button class="sh-btn ghost" data-aclear="${k}">Use Steam's</button>` : ""}</div></div></div>`;
    }).join("");
    $$("[data-afile]", body).forEach(b => b.onclick = () => {
      const f = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif" });
      f.onchange = () => f.files[0] && useArt(b.dataset.afile, f.files[0]);
      f.click();
    });
    $$("[data-aclear]", body).forEach(b => b.onclick = () => useArt(b.dataset.aclear, null));
    $$("[data-asgdb]", body).forEach(b => b.onclick = () => pickArt(b.dataset.asgdb));
  };
  const useArt = async (kind, from) => {
    if (!await P.actions.setArt(appid, kind, from)) return false;
    changed = true; sideChanged();
    if (ov.isConnected && $("[data-pt=art]", ov).classList.contains("on")) drawArt();
    return true;
  };
  /* The pictures on SteamGridDB. */
  const pickArt = async kind => {
    const view = ++artView, label = ART.find(a => a[0] === kind)[1];
    body.innerHTML = `<div class="sh-art-h"><button class="sh-btn ghost" id="ppBack">Back</button><b>${label}</b></div><div id="ppArt" class="sh-dim">Loading…</div>`;
    $("#ppBack", body).onclick = drawArt;
    const box = $("#ppArt", body);
    let page = 0;
    const load = async () => {
      const r = await P.api.art_options(appid, kind, page).catch(() => null);
      if (view !== artView || !ov.isConnected) return;
      $("#ppMore", body)?.remove();
      if (r?.need_key) {
        box.innerHTML = `<p>Popped needs your own SteamGridDB key to show these. It's free!</p><button class="sh-btn" id="ppKey">Add a key</button>`;
        $("#ppKey", box).onclick = () => { P.closeOverlay(); P.go("settings/data"); };
        return;
      }
      if (!r || r.error) {
        const msg = r?.error || "Something went wrong when loading the pictures.";
        return page ? P.toast(msg) : void (box.textContent = msg);
      }
      if (!page) box.innerHTML = r.items.length ? `<div class="sh-art-grid ${kind}"></div>` : "SteamGridDB doesn't have any for this game.";
      if (!r.items.length) return;
      const grid = box.firstElementChild;
      for (const it of r.items) {
        const b = document.createElement("button");
        b.title = [it.by && `By ${it.by}`, it.size].filter(Boolean).join(" · ");
        b.innerHTML = `<img src="${esc(it.thumb)}" alt="${esc(b.title || label)}" loading="lazy" referrerpolicy="no-referrer">`;
        b.onclick = async () => {
          if (grid.classList.contains("busy")) return;
          grid.classList.add("busy"); b.classList.add("on");
          if (!await useArt(kind, it.url)) { grid.classList.remove("busy"); b.classList.remove("on"); }
        };
        grid.append(b);
      }
      box.insertAdjacentHTML("beforeend", `<div id="ppMore" class="sh-props-acts">${r.more ? `<button class="sh-btn ghost">Show more</button>` : ""}<span class="sh-dim small">Art from SteamGridDB</span></div>`);
      const more = $("#ppMore button", box);
      if (more) more.onclick = () => { more.disabled = true; page++; load(); };
    };
    load();
  };
  $$("[data-pt]", ov).forEach(b => b.onclick = () => draw(b.dataset.pt));
  $("#ppClose", ov).onclick = () => P.closeOverlay();
  draw(tabs[0][0]);
  // Redraw the page behind once the dialog closes.
  new MutationObserver((_, mo) => { if (!ov.isConnected) { mo.disconnect(); if (changed) P.rerender(); } }).observe(document.body, { childList: true });
}
