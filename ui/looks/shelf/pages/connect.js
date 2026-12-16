/* Shelf: connecting a Steam account. */
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;
// Until these are done, a wrong profile or key can still fail.
const FIRST = new Set(["Starting", "Finding your profile", "Loading your library"]);

export async function pConnect(main) {
  const route = P.route, saved = S.settings.user || "";
  const accs = P.IS_WEB ? [] : await P.api.steam_accounts().catch(() => []);
  if (P.route !== route) return;
  // The account you used last is picked already, unless you saved another profile.
  let pick = saved ? accs.find(a => saved.includes(a.steamid))?.steamid || "" : accs[0]?.steamid || "";
  main.innerHTML = `<div class="sh-page sh-connect"><div class="sh-panel">
    <h2>Connect your Steam account</h2>
    <ol><li>Get a free Steam Web API key at <a href="https://steamcommunity.com/dev/apikey">steamcommunity.com/dev/apikey</a>.</li>
      <li>On Steam, set <b>Profile › Edit Profile › Privacy Settings › Game details</b> to <b>Public</b>.</li>
      <li>${accs.length ? "Check your account, paste your key" : "Fill in both fields below"} and press Connect.</li></ol>
    ${accs.length ? `<div class="sh-accs"><b>${accs.length > 1 ? "Which one is you?" : "Is this you?"}</b>
      ${accs.slice(0, 5).map(a => `<button class="sh-acc" data-sid="${esc(a.steamid)}">${a.avatar ? `<img src="${a.avatar}" alt="">` : `<i>${esc(a.name[0].toUpperCase())}</i>`}<span>${esc(a.name)}</span><em></em></button>`).join("")}
      <button class="sh-acc-other">Use another profile</button></div>` : ""}
    <label id="cUserL">Steam profile<input class="sh-input" id="cUser" value="${esc(S.settings.user || "")}" placeholder="steamcommunity.com/id/yourname or SteamID64"></label>
    <label>Steam Web API key<input class="sh-input" id="cKey" type="password" placeholder="${S.settings.key_set ? "Saved. Paste a new one to replace it." : "32 characters"}"></label>
    ${S.installed ? `<label>Updates<select class="sh-select" id="cUpd">
      <option value="ask" ${S.settings.update_mode !== "auto" ? "selected" : ""}>Show what's new and ask me first</option>
      <option value="auto" ${S.settings.update_mode === "auto" ? "selected" : ""}>Update automatically when I quit Popped</option></select></label>` : ""}
    <div class="sh-gr"><button class="sh-play" id="cGo">Connect</button><span class="sh-dim small">The key is only stored on this PC. The first refresh can take a while.</span></div>
    <div class="sh-cmsg" id="cMsg" hidden></div>
    <p class="sh-dim small sh-connect-store">Just looking around? <a href="#/store">Browse the store</a>: it works without an account.</p>
    ${P.IS_WEB ? "" : `<p class="sh-dim small sh-connect-store">Coming from another PC? <a href="#" id="cBack">Restore a backup</a> first and add your key after that.</p>`}</div></div>`;
  const draw = () => {
    main.querySelectorAll(".sh-acc").forEach(b => {
      const on = b.dataset.sid === pick;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.querySelector("em").textContent = on ? "This is me" : "";
    });
    const other = $(".sh-acc-other", main); if (other) other.hidden = !pick;
    $("#cUserL", main).hidden = !!pick;
  };
  main.querySelectorAll(".sh-acc").forEach(b => b.onclick = () => { pick = b.dataset.sid; draw(); });
  const other = $(".sh-acc-other", main);
  if (other) other.onclick = () => { pick = ""; draw(); $("#cUser", main).focus(); };
  draw();
  const msg = (text, err) => { const m = $("#cMsg", main); if (m) { m.hidden = !text; m.className = "sh-cmsg" + (err ? " err" : ""); m.textContent = text; } };
  // A refresh that failed, or is still checking your key.
  if (S.settings.user && !S.has_data) (async () => {
    for (let i = 0; i < 240 && main.isConnected; i++) {
      const st = (await P.api.status().catch(() => null))?.refresh;
      if (!st || !main.isConnected) return;
      if (!st.running) { if (st.error) msg(st.error, true); return; }
      if (!FIRST.has(st.stage)) return;
      msg(`${st.stage}…`);
      await new Promise(r => setTimeout(r, 500));
    }
  })();
  const back = $("#cBack", main);
  if (back) back.onclick = e => { e.preventDefault(); P.chooseBackup(); };
  $("#cGo").onclick = async () => {
    const user = pick || $("#cUser").value.trim(), key = $("#cKey").value.trim();
    if (!user || (!key && !S.settings.key_set)) { msg(user ? "Paste your Steam Web API key." : "Fill in your Steam profile and API key.", true); return; }
    if (key && !/^[0-9A-Fa-f]{32}$/.test(key)) { msg("That doesn't look like a Steam Web API key: it's 32 letters and numbers (0–9, A–F).", true); return; }
    const btn = $("#cGo"); btn.disabled = true;
    const upd = $("#cUpd")?.value;
    await P.saveNow({ user, ...(key ? { key } : {}), ...(upd ? { update_mode: upd } : {}) });
    await P.actions.refresh(true);
    // Stay here until the first step is done, so errors show here.
    for (let i = 0; i < 120 && main.isConnected; i++) {
      const st = (await P.api.status().catch(() => null))?.refresh;
      if (!st) break;
      if (st.error && !st.running) { msg(st.error, true); btn.disabled = false; return; }
      if (st.running && !FIRST.has(st.stage)) break;
      msg(st.running ? `${st.stage}…` : ""); 
      if (!st.running) break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (main.isConnected) P.go("home");
  };
}
