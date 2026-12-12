/* Shelf: connecting a Steam account. */
const P = window.Popped, S = P.state, $ = P.$, esc = P.esc;

export async function pConnect(main) {
  main.innerHTML = `<div class="sh-page sh-connect"><div class="sh-panel">
    <h2>Connect your Steam account</h2>
    <ol><li>Get a free Steam Web API key at <a href="https://steamcommunity.com/dev/apikey">steamcommunity.com/dev/apikey</a>.</li>
      <li>On Steam, set <b>Profile › Edit Profile › Privacy Settings › Game details</b> to <b>Public</b>.</li>
      <li>Fill in both fields below and press Connect.</li></ol>
    <label>Steam profile<input class="sh-input" id="cUser" value="${esc(S.settings.user || "")}" placeholder="steamcommunity.com/id/yourname or SteamID64"></label>
    <label>Steam Web API key<input class="sh-input" id="cKey" type="password" placeholder="${S.settings.key_set ? "Saved. Paste a new one to replace it." : "32 characters"}"></label>
    ${S.installed ? `<label>Updates<select class="sh-select" id="cUpd">
      <option value="ask" ${S.settings.update_mode !== "auto" ? "selected" : ""}>Show what's new and ask me first</option>
      <option value="auto" ${S.settings.update_mode === "auto" ? "selected" : ""}>Update automatically when I quit Popped</option></select></label>` : ""}
    <div class="sh-gr"><button class="sh-play" id="cGo">Connect</button><span class="sh-dim small">The key is only stored on this PC. The first refresh can take a while.</span></div>
    <div class="sh-cmsg" id="cMsg" hidden></div>
    <p class="sh-dim small sh-connect-store">Just looking around? <a href="#/store">Browse the store</a>: it works without an account.</p>
    ${P.IS_WEB ? "" : `<p class="sh-dim small sh-connect-store">Coming from another PC? <a href="#" id="cBack">Restore a backup</a> first and add your key after that.</p>`}</div></div>`;
  const msg = (text, err) => { const m = $("#cMsg", main); if (m) { m.hidden = !text; m.className = "sh-cmsg" + (err ? " err" : ""); m.textContent = text; } };
  if (S.settings.user && !S.has_data) {   // A refresh that already failed.
    const st = await P.api.status().catch(() => null);
    if (st?.refresh?.error && !st.refresh.running) msg(st.refresh.error, true);
  }
  const back = $("#cBack", main);
  if (back) back.onclick = e => { e.preventDefault(); P.chooseBackup(); };
  $("#cGo").onclick = async () => {
    const user = $("#cUser").value.trim(), key = $("#cKey").value.trim();
    if (!user || (!key && !S.settings.key_set)) { msg("Fill in your Steam profile and API key.", true); return; }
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
      if (st.running && st.stage !== "Starting" && st.stage !== "Finding your profile") break;
      msg(st.running ? `${st.stage}…` : ""); 
      if (!st.running) break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (main.isConnected) P.go("home");
  };
}
