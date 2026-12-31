// ============================================================
// Team Space — workspace apps · programs · search ·
// settings · admin channel management · shortcuts · boot
// ============================================================

// ============================================================
// APP BAR: pinned apps (WhatsApp)
// ============================================================
function renderAppbarApps() {
  $("#abApps").innerHTML = WEB_APPS.map((a) => `<button class="ab" type="button" data-app="${a.id}" title="${esc(a.full)}"><span class="ab-ico">${I(a.icon, 22)}</span><span class="ab-lbl">${esc(a.name)}</span><span class="ab-badge hidden" id="badge-app-${a.id}"></span></button>`).join("");
  $$("#abApps [data-app]").forEach((b) => b.addEventListener("click", () => openWebApp(WEB_APPS.find((a) => a.id === b.dataset.app))));
}

// ============================================================
// IN-APP WEB APPS (webviews). Loaded only when first opened, then kept alive
// in the background so WhatsApp notifications keep working.
// ============================================================
const viewsEl = $("#views");
const tabsEl = $("#tabs");
let tabs = [];
let activeTab = null;
const CHROME_UA = (() => { const v = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || "126.0.0.0"; return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`; })();

function createWebview(appCfg, tabObj) {
  if (IS_ELECTRON) {
    const wv = document.createElement("webview");
    wv.setAttribute("partition", appCfg.partition || "persist:work");
    wv.setAttribute("useragent", CHROME_UA);
    wv.setAttribute("allowpopups", "true");
    wv.setAttribute("src", appCfg.url);
    wv.className = "wv";
    wv.addEventListener("page-title-updated", (e) => { updateAppBadge(appCfg.id, e.title); });
    wv.addEventListener("page-favicon-updated", (e) => { tabObj.favicon = e.favicons?.[0] || null; if (activeTab === tabObj) renderAppTitle(); });
    wv.addEventListener("did-fail-load", (e) => { if (e.errorCode !== -3 && e.isMainFrame) toast(`${appCfg.full} couldn't load. Check your internet connection.`, { error: true }); });
    // links clicked inside WhatsApp open in the normal browser, not a new Electron window
    wv.addEventListener("new-window", (e) => { e.preventDefault?.(); if (/^https?:/i.test(e.url)) dg.openExternal?.(e.url); });
    return wv;
  }
  const div = document.createElement("div");
  div.className = "wv preview-page";
  div.textContent = appCfg.full + " opens here inside the desktop app";
  div.getURL = () => appCfg.url; div.getTitle = () => appCfg.name; div.reload = () => {};
  return div;
}
function updateAppBadge(id, title) {
  const n = +((String(title || "").match(/^\((\d+)\)/) || [])[1] || 0);
  const b = $("#badge-app-" + id); if (!b) return;
  b.dataset.n = n; b.classList.toggle("hidden", !n); b.textContent = n > 99 ? "99+" : n;
  // WhatsApp plays its own notification sound, so we only show the badge (no double sound)
}
function paintGlyph(id, url) {
  const g = $(`[data-glyph="${id}"]`); if (!g) return;
  if (url && /^https:\/\//.test(url)) { g.classList.add("fav"); g.innerHTML = `<img src="${esc(url)}" alt="" width="20" height="20">`; }
}
function openWebApp(appCfg, opt = {}) {
  const existing = tabs.find((t) => t.appId === appCfg.id);
  if (existing) { if (!opt.background) activateTab(existing); return; }
  const tabObj = { id: "t" + Date.now(), appId: appCfg.id, name: appCfg.name, full: appCfg.full, url: appCfg.url, favicon: null };
  const wv = createWebview(appCfg, tabObj);
  tabObj.webview = wv;
  wv.style.display = "none";
  viewsEl.appendChild(wv);
  tabs.push(tabObj);
  ls.set("used:" + appCfg.id, true);
  if (!opt.background) activateTab(tabObj);
  refreshRunning();
}
function activateTab(tab) {
  activeTab = tab;
  tabs.forEach((t) => { t.webview.style.display = t === tab ? "flex" : "none"; });
  setView({ type: "app", id: tab.appId });
  renderAppTitle();
  refreshRunning();
}
function renderAppTitle() {
  const t = activeTab; if (!t) return;
  const a = WEB_APPS.find((x) => x.id === t.appId);
  $("#appTitle").innerHTML = `<span class="app-glyph ${a?.color || ""} ${t.favicon ? "fav" : ""}">${t.favicon ? `<img src="${esc(t.favicon)}" alt="" width="18" height="18">` : I(a?.icon || "app", 14)}</span><b>${esc(t.full)}</b>`;
}
function refreshRunning() { $$("#abApps [data-app]").forEach((b) => b.classList.toggle("running", tabs.some((t) => t.appId === b.dataset.app))); }
VIEWS.app = () => {};
$("#reload").addEventListener("click", () => activeTab?.webview.reload());
$("#openExt").addEventListener("click", async () => {
  if (!activeTab) return;
  const r = await dg.openExternal?.(activeTab.url);
  toast(r?.ok ? "Opened in your browser" : "Couldn't open your browser.");
});
// WhatsApp used before on this PC → start it quietly in the background so new messages show a badge
setTimeout(() => WEB_APPS.forEach((a) => { if (ls.get("used:" + a.id, false)) openWebApp(a, { background: true }); }), 8000);

// ============================================================
// PROGRAMS (local apps on this PC)
// ============================================================
VIEWS.programs = async () => {
  const el = $("#v-programs");
  el.innerHTML = `<div class="page-head"><h1>My programs</h1><button class="btn primary" type="button" id="addProg">${I("plus", 16)}Add program</button></div>
    <div class="page"><div class="page-in"><div class="prog-grid" id="progGrid"><div class="sk" style="height:110px"></div><div class="sk" style="height:110px"></div></div></div></div>`;
  $("#addProg").addEventListener("click", addProgram);
  const list = (await dg.listApps?.()) || [];
  const grid = $("#progGrid"); if (!grid) return;
  grid.innerHTML = list.length ? list.map((a) => `<button class="prog" type="button" data-id="${esc(a.id)}"><span class="pi">${a.icon ? `<img src="${esc(a.icon)}" alt="">` : I("app", 24)}</span><span>${esc(a.name)}</span><span class="del" role="button" aria-label="Remove ${esc(a.name)}" data-del="${esc(a.id)}">${I("close", 13)}</span></button>`).join("")
    : `<div class="empty-note" style="grid-column:1/-1;padding:40px 0"><b>No programs yet</b>Add CapCut, Photoshop or any other app on this PC to open it from here.</div>`;
  grid.querySelectorAll(".prog").forEach((t) => t.addEventListener("click", async (e) => {
    const a = list.find((x) => x.id === t.dataset.id);
    if (e.target.closest("[data-del]")) { await dg.removeApp?.(a.id); renderView(); return; }
    const r = await dg.launchApp?.(a.path);
    toast(r?.ok ? `Opening ${a.name}…` : `Couldn't open ${a.name}: ${r?.error || "unknown error"}`, { error: !r?.ok });
  }));
};
async function addProgram() { const r = await dg.addApp?.(); if (r?.ok) { toast(`${r.item.name} added`); renderView(); } }

// ============================================================
// SEARCH / QUICK SWITCHER (Ctrl+K)
// ============================================================
let palItems = [], palSel = 0, palMode = null;
function openPalette(mode) {
  palMode = mode || null;
  $("#palette").classList.remove("hidden");
  $("#palInput").value = "";
  $("#palInput").placeholder = palMode === "people" ? "Start a chat with…" : "Search messages, people, channels and pages";
  buildPalette("");
  setTimeout(() => $("#palInput").focus(), 20);
}
function closePalette() { $("#palette").classList.add("hidden"); }
function buildPalette(q) {
  q = q.toLowerCase().trim();
  const people = [...S.profiles.values()].filter((p) => p.id !== S.me?.id && p.is_active !== false)
    .map((p) => ({ label: nameOf(p.id), sub: statusOf(p.id).label, icon: avatar(p.id, 24, { status: true }), go: () => setView({ type: "dm", id: p.id }) }));
  const items = palMode === "people" ? people : [
    ...S.channels.map((c) => ({ label: c.name, sub: c.category, icon: `<span class="pg">${chIcon(c, 16)}</span>`, go: () => openRoom(c) })),
    ...people,
    ...WEB_APPS.map((a) => ({ label: a.full, sub: "App", icon: `<span class="pg">${I(a.icon, 16)}</span>`, go: () => openWebApp(a) })),
    ...[["Today", "today", "today"], ["Team", "team", "team"], ["Tasks", "tasks", "tasks"], ["Saved messages", "bookmark", "saved"], ["Calls", "phone", "calls"], ["Programs", "grid", "programs"]].map(([label, ic, s]) => ({ label, sub: "Page", icon: `<span class="pg">${I(ic, 16)}</span>`, go: () => go(s) })),
    { label: "New task", sub: "Action", icon: `<span class="pg">${I("plus", 16)}</span>`, go: () => editTask({}) },
    { label: "Plan a meeting", sub: "Action", icon: `<span class="pg">${I("calendar", 16)}</span>`, go: () => planMeeting() },
    { label: "Start focus time (50 minutes)", sub: "Action", icon: `<span class="pg">${I("timer", 16)}</span>`, go: () => startFocus(50) },
    { label: "Settings", sub: "", icon: `<span class="pg">${I("settings", 16)}</span>`, go: () => openSettings() },
  ];
  palItems = q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items.slice(0, 50);
  palSel = 0; paintPalette();
  if (palMode !== "people") searchMessages(q, (found) => { if ($("#palette").classList.contains("hidden")) return; palItems = palItems.filter((i) => !i.msg).concat(found); paintPalette(); });
}
function paintPalette() {
  $("#palList").innerHTML = palItems.map((i, n) => `${i.msg && !palItems[n - 1]?.msg ? `<div class="pal-h">Messages</div>` : ""}<button type="button" role="option" class="pal-item ${n === palSel ? "sel" : ""}" data-n="${n}" aria-selected="${n === palSel}">${i.icon}<span>${esc(i.label)}</span><small>${esc(i.sub)}</small></button>`).join("")
    || `<div class="empty-note">Nothing matches that yet.</div>`;
  $("#palList .sel")?.scrollIntoView({ block: "nearest" });
}
$("#palInput").addEventListener("input", (e) => buildPalette(e.target.value));
$("#palInput").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { palSel = Math.min(palItems.length - 1, palSel + 1); paintPalette(); e.preventDefault(); }
  if (e.key === "ArrowUp") { palSel = Math.max(0, palSel - 1); paintPalette(); e.preventDefault(); }
  if (e.key === "Enter" && palItems[palSel]) { closePalette(); palItems[palSel].go(); }
});
$("#palList").addEventListener("click", (e) => { const b = e.target.closest("[data-n]"); if (b) { closePalette(); palItems[+b.dataset.n].go(); } });
$("#palette").addEventListener("click", (e) => { if (e.target.id === "palette") closePalette(); });
$("#searchBtn").addEventListener("click", () => openPalette());

// ============================================================
// SETTINGS
// ============================================================
let setMeterRaf = 0, setMic = null, setLoop = null;
let setMicSeq = 0;     // closing Settings while the mic is still opening must not leave it on
let setCam = null, setCamSeq = 0;
function stopSetCam() { setCamSeq++; setCam?.getTracks().forEach((t) => t.stop()); setCam = null; $("#sCamOut")?.replaceChildren(); const b = $("#sCamT"); if (b) b.textContent = "Show picture"; }
function stopSettingsMic() { setMicSeq++; cancelAnimationFrame(setMeterRaf); if (setLoop) { setLoop.pause(); setLoop.srcObject = null; setLoop = null; } setMic?.release(); setMic = null; }
function openSettings(tab = "profile") {
  let cur = tab;
  openModal({
    title: "Settings", wide: true, bare: true,
    body: `<div class="set"><nav class="set-nav" aria-label="Settings sections">
        <button type="button" data-t="profile">${I("users", 16)}My profile</button>
        <button type="button" data-t="general">${I("settings", 16)}General</button>
        <button type="button" data-t="devices">${I("headphones", 16)}Devices</button>
        <button type="button" data-t="sounds">${I("bell", 16)}Notifications and sounds</button>
        <button type="button" data-t="privacy">${I("shield", 16)}Privacy</button>
      </nav><div class="set-body" id="setBody"></div></div>`,
    onClose: () => { stopSettingsMic(); stopSetCam(); },
    onMount: (m) => {
      const show = (t) => { cur = t; stopSettingsMic(); stopSetCam(); m.querySelectorAll("[data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); SETTINGS[t](); };
      m.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => show(b.dataset.t)));
      show(cur);
    },
  });
}
const sw = (id, on, label) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""} aria-label="${esc(label)}"><i></i></label>`;
const SETTINGS = {
  general() {
    const st = myStatus();
    $("#setBody").innerHTML = `<h3>Appearance</h3>
      <div class="radio-cards">${["light", "dark"].map((t) => `<button type="button" class="rc ${S.theme === t ? "on" : ""}" data-theme-pick="${t}"><span class="rc-ico">${I(t === "dark" ? "moon" : "sun", 18)}</span><span><b>${t === "dark" ? "Dark" : "Light"}</b><small>${t === "dark" ? "Easier on the eyes in low light" : "White background, best in a bright office"}</small></span></button>`).join("")}</div>
      <h3>Status</h3>
      <div class="set-row"><span class="lbl"><b>Your status</b><small>You show as <span class="status-txt ${st.k}">${esc(st.label)}</span>. Away is set automatically after ${+S.limits.away_after_minutes || 5} minutes without mouse or keyboard.</small></span>
        <span class="ctl"><select class="sel" id="setStatus">${[["", "Automatic"], ["busy", "Busy"], ["dnd", "Do not disturb"], ["brb", "Be right back"], ["away", "Appear away"]].map(([v, l]) => `<option value="${v}" ${(S.manual || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></span></div>
      <h3>Windows</h3>
      <div class="set-row"><span class="lbl"><b>Keep running when I close the window</b><small>Calls and messages still reach you. Quit from the icon next to the clock.</small></span><span class="ctl">${sw("sTray", true, "Keep running when the window is closed")}</span></div>
      <div class="set-row"><span class="lbl"><b>Open when Windows starts</b><small>Starts quietly next to the clock.</small></span><span class="ctl">${sw("sLogin", false, "Open when Windows starts")}</span></div>
      <h3>Updates</h3>
      <div class="set-row" id="updRow"></div>
      <h3>Notices and performance</h3>
      <div class="set-row"><span class="lbl"><b>Show when people move between rooms</b><small>A banner at the top: “Kavindu moved from Meeting Room to Dining”.</small></span><span class="ctl">${sw("sMoves", TSAudio.settings.moveBanners !== false, "Show room move banners")}</span></div>
      <div class="set-row"><span class="lbl"><b>Light mode for slower PCs</b><small>Turns off animations. Automatic: on for PCs with 4 CPU threads and 4 GB RAM or less.</small></span>
        <span class="ctl"><select class="sel" id="sLite"><option value="auto" ${TSAudio.settings.lite == null ? "selected" : ""}>Automatic</option><option value="on" ${TSAudio.settings.lite === true ? "selected" : ""}>On</option><option value="off" ${TSAudio.settings.lite === false ? "selected" : ""}>Off</option></select></span></div>
      <h3>Shortcuts</h3>
      <div class="set-row"><span class="lbl"><b>Search</b></span><span class="ctl"><kbd>Ctrl K</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Mute from any program during a call</b></span><span class="ctl"><kbd>Ctrl Alt M</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Switch pages</b></span><span class="ctl"><kbd>Ctrl 1</kbd> to <kbd>Ctrl 6</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Edit my last message</b></span><span class="ctl"><kbd>↑</kbd> in an empty box</span></div>
      <div class="set-row"><span class="lbl"><b>Mute / unmute</b></span><span class="ctl"><kbd>Ctrl Shift M</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Camera on / off</b></span><span class="ctl"><kbd>Ctrl Shift O</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Share screen</b></span><span class="ctl"><kbd>Ctrl Shift E</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Raise / lower hand</b></span><span class="ctl"><kbd>Ctrl Shift K</kbd></span></div>
      <div class="set-row"><span class="lbl"><b>Leave call</b></span><span class="ctl"><kbd>Ctrl Shift H</kbd></span></div>`;
    $$("#setBody [data-theme-pick]").forEach((b) => b.addEventListener("click", () => { (window.tsThemeSwitch || applyTheme)(b.dataset.themePick); SETTINGS.general(); }));
    paintUpd();
    const prefs = (p) => dg.shellPrefs?.(p).then((r) => { const t = $("#sTray"), l = $("#sLogin"); if (!r || !t) return; t.checked = r.closeToTray !== false; l.checked = !!r.openAtLogin; }).catch(() => {});
    prefs();
    $("#sTray").addEventListener("change", (e) => prefs({ closeToTray: e.target.checked }));
    $("#sLogin").addEventListener("change", (e) => prefs({ openAtLogin: e.target.checked }));
    $("#setStatus").addEventListener("change", (e) => { setManualStatus(e.target.value || null); SETTINGS.general(); });
    $("#sMoves").addEventListener("change", (e) => TSAudio.save({ moveBanners: e.target.checked }));
    $("#sLite").addEventListener("change", (e) => { TSAudio.save({ lite: e.target.value === "auto" ? null : e.target.value === "on" }); applyLite(); });
  },
  devices() {
    const s = TSAudio.settings;
    const { inputs, outputs } = lastDevices;     // shown at once; the lists fill in below
    const opt = (list, sel) => [`<option value="default">System default</option>`, ...list.filter((d) => d.id !== "default" && d.id !== "communications").map((d) => `<option value="${esc(d.id)}" ${sel === d.id ? "selected" : ""}>${esc(d.label)}</option>`)].join("");
    const gateOk = s.mode === "isolation" || s.mode === "standard";
    const cams = lastDevices.cameras || [];
    $("#setBody").innerHTML = `<h3>Sound check</h3>
      <div class="set-row"><span class="lbl"><b>Check my sound</b><small>Tests the microphone, speaker and connection, and fixes what it can. Takes about 10 seconds.</small></span><span class="ctl"><button class="btn sm primary" type="button" id="sCheck">Check now</button></span></div>
      <div id="sCheckOut"></div>
      ${Health.log.length ? `<div class="set-row"><span class="lbl"><b>Repaired by itself</b><small>${Health.log.slice(0, 4).map((l) => `${esc(fmtTime(l.at))} ${esc(l.text)}`).join("<br>")}</small></span></div>` : ""}
      <h3>Noise suppression</h3>
      <div class="radio-cards">${Object.entries(TSAudio.MODES).map(([k, m]) => `<button type="button" class="rc ${s.mode === k ? "on" : ""}" data-mode="${k}"><span class="rc-ico">${I(k === "isolation" ? "wave" : k === "hifi" ? "headphones" : k === "low" ? "speaker" : "mic", 18)}</span><span><b>${esc(m.label)}${k === "isolation" ? " (recommended)" : ""}</b><small>${esc(m.hint)}</small></span></button>`).join("")}</div>
      <h3>Microphone</h3>
      <div class="set-row"><span class="lbl"><b>Microphone</b></span><span class="ctl"><select class="sel" id="sIn">${opt(inputs, s.input)}</select></span></div>
      <div class="set-row"><span class="lbl"><b>Test your mic</b><small>Talk and watch the bar. Turn on “Hear myself” with headphones.</small></span><span class="ctl"><span class="meter" id="sMeter"><i></i></span><button class="btn sm" type="button" id="sHear">Hear myself</button></span></div>
      <div class="set-row"><span class="lbl"><b>Mic volume</b><small>Boost a quiet mic or lower a loud one.</small></span><span class="ctl"><input type="range" min="0.5" max="2" step="0.05" value="${s.gain}" id="sGain" aria-label="Mic volume"></span></div>
      <div class="set-row ${gateOk ? "" : "hidden"}"><span class="lbl"><b>Background noise gate</b><small>Higher cuts more noise between your words. Too high can clip quiet speech.</small></span><span class="ctl"><input type="range" min="0" max="1" step="0.05" value="${s.gate}" id="sGate" aria-label="Noise gate strength"></span></div>
      <div class="set-row ${s.mode === "hifi" || s.mode === "isolation" ? "hidden" : ""}"><span class="lbl"><b>Echo cancellation</b><small>Stops others hearing themselves through your speakers.</small></span><span class="ctl">${sw("sEcho", s.echo, "Echo cancellation")}</span></div>
      <div class="set-row ${s.mode === "hifi" ? "hidden" : ""}"><span class="lbl"><b>Automatic mic level</b><small>Keeps your voice at a steady volume.</small></span><span class="ctl">${sw("sAgc", s.agc, "Automatic mic level")}</span></div>
      <h3>Speaker</h3>
      <div class="set-row"><span class="lbl"><b>Speaker</b></span><span class="ctl"><select class="sel" id="sOut">${opt(outputs, s.output)}</select></span></div>
      <div class="set-row"><span class="lbl"><b>People's voices</b></span><span class="ctl"><input type="range" min="0" max="1" step="0.05" value="${s.volume}" id="sVol" aria-label="Voice volume"></span></div>
      <div class="set-row"><span class="lbl"><b>Test speaker</b></span><span class="ctl"><button class="btn sm" type="button" id="sTest">${I("play", 14)}Play test sound</button></span></div>
      <h3>Camera</h3>
      <div class="set-row"><span class="lbl"><b>Camera</b></span><span class="ctl"><select class="sel" id="sCam">${opt(cams, s.camera)}</select><button class="btn sm" type="button" id="sCamT">Show picture</button></span></div><div id="sCamOut"></div>`;
    TSAudio.devices().then((d) => {
      lastDevices = d;
      const i = $("#sIn"), o = $("#sOut"); if (!i || !o) return;
      i.innerHTML = opt(d.inputs, TSAudio.settings.input); o.innerHTML = opt(d.outputs, TSAudio.settings.output);
      const c = $("#sCam"); if (c) c.innerHTML = opt(d.cameras || [], TSAudio.settings.camera);
    });
    $("#sCheck").addEventListener("click", async (e) => {
      const b = e.currentTarget, out = $("#sCheckOut"); b.disabled = true; stopSettingsMic();
      const ico = { run: `<span class="spin"></span>`, ok: I("check", 16), warn: I("warn", 16), bad: I("close", 16) };
      await runCheck((rows) => {
        if (!out.isConnected) return;
        out.innerHTML = `<div class="chk-list">${rows.map((r, i) => `<div class="chk-row ${r.st}"><span class="ck">${ico[r.st]}</span><b>${esc(r.label)}</b><span class="tx">${esc(r.text || "Checking…")}</span>${r.fix ? `<button class="btn sm" type="button" data-fix="${i}">${esc(r.fix[0])}</button>` : "<span></span>"}</div>`).join("")}</div>`;
        out.querySelectorAll("[data-fix]").forEach((x) => x.addEventListener("click", () => rows[+x.dataset.fix].fix[1]()));
      }).catch((err) => console.warn("check", err));
      if (b.isConnected) { b.disabled = false; startMeter(); }
    });
    $("#sCam").addEventListener("change", (e) => { TSAudio.save({ camera: e.target.value }); if (S.voice.myCam) startCam(); if (setCam) { stopSetCam(); $("#sCamT")?.click(); } });
    $("#sCamT").addEventListener("click", async (e) => {
      const b = e.currentTarget; if (setCam) { stopSetCam(); return; }
      const seq = ++setCamSeq;
      try { const st = await TSAudio.openCamera(); if (seq !== setCamSeq || !b.isConnected) return st.getTracks().forEach((t) => t.stop()); setCam = st; const v = document.createElement("video"); v.className = "cam-test"; v.muted = v.autoplay = v.playsInline = true; v.srcObject = st; $("#sCamOut").replaceChildren(v); b.textContent = "Hide picture"; }
      catch (err) { $("#sCamOut").textContent = err.name === "NotAllowedError" ? "Windows is blocking the camera." : "No camera found, or another program is using it."; }
    });
    const save = (patch, keys) => { TSAudio.save(patch); applyAudioSettings(keys); };
    $$("#setBody [data-mode]").forEach((b) => b.addEventListener("click", () => { save({ mode: b.dataset.mode }, ["mode"]); stopSettingsMic(); SETTINGS.devices(); }));
    $("#sIn").addEventListener("change", (e) => { save({ input: e.target.value, inputLabel: e.target.selectedOptions[0]?.textContent || "" }, ["input"]); startMeter(); });
    $("#sOut").addEventListener("change", (e) => save({ output: e.target.value }, ["output"]));
    $("#sGain").addEventListener("input", (e) => { save({ gain: +e.target.value }, ["gain"]); setMic?.setGain(+e.target.value); });
    $("#sGate")?.addEventListener("change", (e) => { save({ gate: +e.target.value }, ["gate"]); startMeter(); });
    $("#sEcho")?.addEventListener("change", (e) => { save({ echo: e.target.checked }, ["echo"]); startMeter(); });
    $("#sAgc")?.addEventListener("change", (e) => { save({ agc: e.target.checked }, ["agc"]); startMeter(); });
    $("#sVol").addEventListener("input", (e) => save({ volume: +e.target.value }, ["volume"]));
    $("#sTest").addEventListener("click", () => TSSound.play("meetJoin", true));
    $("#sHear").addEventListener("click", (e) => {
      if (setLoop) { setLoop.pause(); setLoop.srcObject = null; setLoop = null; e.currentTarget.textContent = "Hear myself"; return; }
      if (!setMic) return;
      setLoop = new Audio(); setLoop.srcObject = setMic.stream;
      if (setLoop.setSinkId && TSAudio.settings.output !== "default") setLoop.setSinkId(TSAudio.settings.output).catch(() => {});
      setLoop.play().catch(() => {}); e.currentTarget.textContent = "Stop";
    });
    startMeter();
  },
  sounds() {
    const s = TSAudio.settings;
    const rows = [
      ["dms", "Direct messages", "Someone sends you a private message", "dm"],
      ["mentions", "Mentions", "Someone writes @your name in a channel", "mention"],
      ["everyone", "@everyone and announcements", "@everyone / @here, or a new post in an announcements channel", "everyone"],
      ["messages", "Other channel messages", "A quiet sound for normal posts (at most once every few seconds)", "message"],
      ["chat", "In-chat sounds", "A soft note when you send and when a reply arrives in the open chat", "sent"],
      ["calls", "Calls", "Incoming call ring and outgoing ringback", "ring"],
      ["meetings", "Meetings", "Joining, leaving, people coming in and out, screen share", "meetJoin"],
      ["channels", "Channel switching and breaks", "Moving from one room to another, starting a break", "switch"],
      ["warnings", "Break reminders", "When Dining or AFK time is up, or you've been away a while", "warning"],
    ];
    $("#setBody").innerHTML = `<h3>Sounds</h3>
      <div class="set-row"><span class="lbl"><b>Sound volume</b><small>Volume for app sounds (not people's voices).</small></span><span class="ctl"><input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" id="sSfx" aria-label="App sound volume"></span></div>
      ${rows.map(([k, l, d, demo]) => `<div class="set-row"><span class="lbl"><b>${esc(l)}</b><small>${esc(d)}</small></span><span class="ctl"><button class="btn subtle sm" type="button" data-demo="${demo}">${I("play", 13)}Preview</button>${sw("sfx-" + k, s.sfx[k] !== false, l)}</span></div>`).join("")}
      <h3>Notifications</h3>
      <div class="set-row"><span class="lbl"><b>Do not disturb</b><small>Silences message and call sounds and Windows pop-ups. Break reminders still play.</small></span><span class="ctl">${sw("sDnd", S.manual === "dnd", "Do not disturb")}</span></div>`;
    $("#sSfx").addEventListener("input", (e) => TSAudio.save({ sfxVolume: +e.target.value }));
    $("#sSfx").addEventListener("change", () => TSSound.play("message", true));
    $$("#setBody [data-demo]").forEach((b) => b.addEventListener("click", () => TSSound.play(b.dataset.demo, true)));
    rows.forEach(([k]) => $("#sfx-" + k).addEventListener("change", (e) => TSAudio.save({ sfx: { ...TSAudio.settings.sfx, [k]: e.target.checked } })));
    $("#sDnd").addEventListener("change", (e) => setManualStatus(e.target.checked ? "dnd" : null));
  },
  profile() {
    const p = S.profiles.get(S.me.id) || {};
    const fact = (k, v) => `<div class="set-row"><span class="lbl"><b>${k}</b></span><span class="ctl selectable" style="justify-content:flex-end;color:var(--text-2)">${v}</span></div>`;
    const curAv = String(p.avatar_url || "");
    const curPreset = (curAv.match(/^ts-avatar:(\d+)$/) || [])[1];
    $("#setBody").innerHTML = `<h3>Avatar</h3>
      <div class="av-cur">${avatar(S.me.id, 96)}<div class="av-cur-t"><b>${esc(S.me.name)}</b><small>Upload a clear photo of your face, or keep your initials. Everyone sees it in chats, calls and the people list.</small>
        <span class="av-btns"><button class="btn sm" type="button" id="pfPick">${I("image", 14)}${photoOf(S.me.id) ? "Change photo" : "Upload photo"}</button>${curAv ? `<button class="btn subtle sm" type="button" id="pfDel">Use my initials</button>` : ""}</span></div></div>
      <details class="av-more" ${curPreset ? "open" : ""}><summary>Or pick an illustration</summary><div class="av-grid" role="radiogroup" aria-label="Illustrated avatars">${Array.from({ length: TSAvatar.presets }, (_, i) => i + 1).map((n) => `<button type="button" role="radio" aria-checked="${+curPreset === n}" class="${+curPreset === n ? "on" : ""}" data-preset="${n}" aria-label="Avatar ${n}"><img src="${TSAvatar.presetUrl(n, roleOf(S.me.id) || "assistant")}" alt="" width="56" height="56" decoding="async"></button>`).join("")}</div></details>
      <input type="file" id="pfFile" accept="image/png,image/jpeg,image/webp" hidden>
      <div class="field"><span class="err" id="pfErr" role="alert"></span></div>
      <h3>Details</h3>
      ${fact("Designation", esc(p.designation || "—"))}
      ${fact("Supervisor", p.supervisor_id ? esc(nameOf(p.supervisor_id)) : "—")}
      ${fact("Joined", p.joined_on ? `${esc(fmtDay(p.joined_on))} · ${esc(tenure(p.joined_on))}` : "—")}
      ${fact("Phone", esc(p.phone || "—"))}
      ${fact("Work email", esc(p.work_email || "—"))}
      ${fact("Sign-in email", esc(S.me.email))}
      <p class="muted" style="font-size:12px;margin-top:8px">These details are set by your admin. Ask them if something is wrong.</p>
      <h3>Password</h3>
      <div class="set-row"><span class="lbl"><b>Change your password</b><small>You stay signed in on this PC.</small></span><span class="ctl"><button class="btn sm" type="button" id="pwBtn">${I("lock", 14)}Change password</button></span></div>`;
    $("#pfPick").addEventListener("click", () => $("#pfFile").click());
    $("#pfFile").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      $("#pfErr").textContent = ""; $("#pfPick").disabled = true; $("#pfPick").textContent = "Uploading…";
      try { await uploadMyPhoto(f); toast("Photo updated"); }
      catch (err) { $("#pfErr").textContent = /bucket|not found|relation|function/i.test(err.message || "") ? "Photos aren't set up yet — ask your admin to run supabase/v2.2-profiles.sql." : "Couldn't upload: " + (err.message || err); }
      SETTINGS.profile();
    });
    $$("#setBody [data-preset]").forEach((b) => b.addEventListener("click", async () => {
      const val = "ts-avatar:" + b.dataset.preset;
      const { error } = await S.sb.rpc("set_my_avatar", { url: val });
      if (error) { $("#pfErr").textContent = "Couldn't save your avatar: " + error.message; return; }
      S.profiles.set(S.me.id, { ...(S.profiles.get(S.me.id) || {}), avatar_url: val });
      rerender(); renderMe(); SETTINGS.profile();
    }));
    $("#pfDel")?.addEventListener("click", async () => {
      const { error } = await S.sb.rpc("set_my_avatar", { url: "" });
      if (error) { $("#pfErr").textContent = error.message; return; }
      S.profiles.set(S.me.id, { ...p, avatar_url: null }); rerender(); SETTINGS.profile();
    });
    $("#pwBtn").addEventListener("click", changePassword);
  },
  privacy() {
    const li = (icon, t, d) => `<div class="set-row"><span class="r-ico">${I(icon, 18)}</span><span class="lbl"><b>${t}</b><small>${d}</small></span></div>`;
    $("#setBody").innerHTML = `<h3>What your team sees</h3>
      ${li("status", "Your status", "Available, in a call, on a break, away or offline, and the line you write under “Working on”")}
      ${li("volume", "Rooms", "Which meeting, Dining or AFK room you're in and since when")}
      <h3>What admins also see</h3>
      ${li("clock", "Your hours", "Minutes at your desk, in calls, on breaks and away. You see the same numbers under Today.")}
      <h3>What this app never looks at</h3>
      ${li("lock", "Your screen, programs and websites", "No screenshots, no window titles, no list of programs or sites")}
      ${li("keyboard", "What you type or click", "The app only asks Windows how long ago the mouse or keyboard was last used")}
      ${li("chat", "Private chats, WhatsApp and calls", "Private chats are only for the two people in them. WhatsApp stays with WhatsApp. Calls aren't recorded.")}
      <p class="fine">Status stops the moment you sign out or quit the app.</p>`;
  },
};
// ---------- profile helpers ----------
const fmtDay = (d) => new Date(String(d).length === 10 ? d + "T00:00" : d).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
function tenure(d) {
  const a = new Date(d + "T00:00"), b = new Date();
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (b.getDate() < a.getDate()) m--;
  if (m < 0) return "starts soon";
  const y = Math.floor(m / 12), r = m % 12;
  return y ? `${y} year${y > 1 ? "s" : ""}${r ? ` ${r} month${r > 1 ? "s" : ""}` : ""}` : r ? `${r} month${r > 1 ? "s" : ""}` : "joined this month";
}
/** Center-crop to 256×256 WebP (~15–30 KB) so photos load fast everywhere. */
async function uploadMyPhoto(file) {
  if (file.size > 15 * 1024 * 1024) throw new Error("that picture is too large (max 15 MB).");
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
  const path = `${S.me.id}/${Date.now()}.webp`;
  const { error } = await S.sb.storage.from("avatars").upload(path, blob, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
  if (error) throw error;
  const url = S.sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const { error: e2 } = await S.sb.rpc("set_my_avatar", { url });
  if (e2) throw e2;
  S.profiles.set(S.me.id, { ...(S.profiles.get(S.me.id) || {}), avatar_url: url });
  rerender();
}
function changePassword() {
  openModal({
    title: "Change password",
    body: `<div class="field"><label for="pwOld">Current password</label><input class="inp" id="pwOld" type="password" autocomplete="current-password" autofocus></div>
      <div class="field"><label for="pwNew">New password</label><input class="inp" id="pwNew" type="password" autocomplete="new-password"><span class="help">At least 8 characters.</span></div>
      <div class="field"><label for="pwNew2">Type the new password again</label><input class="inp" id="pwNew2" type="password" autocomplete="new-password"><span class="err" id="pwErr" role="alert"></span></div>`,
    actions: [{ label: "Cancel" }, { label: "Change password", kind: "primary", onClick: async () => {
      const old = $("#pwOld").value, nw = $("#pwNew").value, nw2 = $("#pwNew2").value, err = $("#pwErr");
      err.textContent = "";
      if (!old) { err.textContent = "Enter your current password."; $("#pwOld").focus(); return false; }
      if (nw.length < 8) { err.textContent = "The new password needs at least 8 characters."; $("#pwNew").focus(); return false; }
      if (nw !== nw2) { err.textContent = "The two new passwords don't match."; $("#pwNew2").focus(); return false; }
      if (nw === old) { err.textContent = "Choose a password different from the current one."; return false; }
      // check the current password on a throw-away client (doesn't touch this session)
      const cfg = await dg.getConfig();
      const tmp = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: e1 } = await tmp.auth.signInWithPassword({ email: S.me.email, password: old });
      if (e1) { err.textContent = "Your current password is wrong."; $("#pwOld").select(); return false; }
      tmp.auth.signOut({ scope: "local" }).catch(() => {});
      const { error: e2 } = await S.sb.auth.updateUser({ password: nw });
      if (e2) { err.textContent = e2.message; return false; }
      toast("Password changed");
    } }],
  });
}
/** Email someone: default mail app (Outlook / Mail) or Gmail in the browser. */
function emailMenu(anchor, email, subject = "") {
  if (!email) return toast("No email address for this person.");
  const q = subject ? `?subject=${encodeURIComponent(subject)}` : "";
  openMenu(anchor, [
    { html: `<div class="mnote" style="padding-top:8px">${I("mail", 14)}<span class="selectable">${esc(email)}</span></div>` },
    { label: "Email with my mail app", icon: "mail", onClick: () => dg.openExternal?.(`mailto:${email}${q}`) },
    { label: "Email with Gmail", icon: "external", onClick: () => dg.openExternal?.(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}${subject ? "&su=" + encodeURIComponent(subject) : ""}`) },
    { label: "Copy email address", icon: "copy", onClick: () => { navigator.clipboard?.writeText(email); toast("Email address copied"); } },
  ]);
}
const emailOf = (uid) => { const p = S.profiles.get(uid) || {}; return p.work_email || p.email || ""; };

/** Teams-style profile card for any person. */
function openProfile(uid) {
  if (!uid) return;
  const p = S.profiles.get(uid) || {};
  const st = statusOf(uid);
  const note = uid !== S.me.id ? statusNoteText(uid) : null;
  const row = (icon, k, v) => v ? `<div class="pf-row">${I(icon, 16)}<div><small>${k}</small><div class="selectable">${v}</div></div></div>` : "";
  openModal({
    title: "",
    body: `<div class="pf">
      <div class="pf-top">${avatar(uid, 96, { status: true })}<div><h2>${esc(nameOf(uid))}</h2><div class="muted">${esc(p.designation || "")}</div>
        <div class="status-txt ${st.k} ${st.sp || ""}" style="margin-top:4px">${esc(st.label)}${st.k === "break" && st.since ? ` · ${esc(fmtDur(Date.now() - st.since))}` : ""}</div></div></div>
      ${(S.notes.get(uid)?.now_on || S.presence.get(uid)?.now) ? `<div class="dt-now"><span>Working on</span><b>${esc(S.notes.get(uid)?.now_on || S.presence.get(uid)?.now)}</b></div>` : ""}
      ${note && (st.k === "break" || st.k === "dnd") ? `<div class="status-note ${note.cls}" style="margin:14px 0 0;border-radius:6px">${I(note.icon, 16)}<span>${esc(note.text)}</span></div>` : ""}
      <div class="pf-rows">
        ${row("mail", "Work email", esc(p.work_email || p.email || ""))}
        ${row("phone", "Phone", esc(p.phone || ""))}
        ${row("users", "Supervisor", p.supervisor_id ? `<button type="button" class="who-link" data-sup="${esc(p.supervisor_id)}">${esc(nameOf(p.supervisor_id))}</button>` : "")}
        ${row("calendar", "Joined", p.joined_on ? `${esc(fmtDay(p.joined_on))} <span class="muted">· ${esc(tenure(p.joined_on))}</span>` : "")}
      </div></div>`,
    actions: uid === S.me.id ? [{ label: "Edit my photo", onClick: () => { setTimeout(() => openSettings("profile"), 0); } }]
      : [{ label: "Email", onClick: () => false }, { label: "Give a task", onClick: () => { setTimeout(() => editTask({ assignee: uid }), 0); } }, { label: "Chat", onClick: () => setView({ type: "dm", id: uid }) }, { label: "Call", kind: "primary", onClick: () => { setTimeout(() => startCall(uid), 0); } }],
    onMount: (m, close) => {
      m.querySelector("[data-sup]")?.addEventListener("click", () => { close(); openProfile(p.supervisor_id); });
      const eb = m.querySelector('[data-a="0"]'); if (eb && uid !== S.me.id) eb.addEventListener("click", (e) => { e.stopImmediatePropagation(); emailMenu(eb, emailOf(uid)); }, true);
    },
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#chatId [data-profile], #msPeople [data-profile], #paneBody [data-profile]");
  if (b) openProfile(b.dataset.profile);
});

async function startMeter() {
  stopSettingsMic();
  const seq = setMicSeq;
  try {
    const mic = await TSAudio.acquire();
    if (seq !== setMicSeq) { mic.release(); return; }
    setMic = mic;
    const loop = () => { const i = $("#sMeter i"); if (!i || !setMic) return; i.style.width = setMic.level() * 100 + "%"; setMeterRaf = requestAnimationFrame(loop); };
    loop();
  } catch { if (seq !== setMicSeq) return; const i = $("#sMeter"); if (i) i.outerHTML = `<span class="muted" style="font-size:12px">No microphone found</span>`; }
}

// ============================================================
// ADMIN — create / edit / delete channels and teams in the app
// ============================================================
function editChannel(c, preset = {}) {
  if (!S.me?.admin) return;
  const cats = [...new Set(S.channels.map((x) => x.category))];
  const v = c ? { ...c } : { name: "", kind: "text", category: preset.category || cats[0] || "General", topic: "", special: null };
  let kind = v.kind, special = v.special || "";
  const body = () => `
    <div class="field"><label for="ecName">Channel name</label><input class="inp" id="ecName" maxlength="60" value="${esc(v.name)}" autofocus placeholder="e.g. design-reviews" /><span class="err" id="ecErr"></span></div>
    <div class="field"><label>Type</label><div class="radio-cards">
      <button type="button" class="rc ${kind === "text" ? "on" : ""}" data-kind="text" ${c ? "disabled" : ""}><span class="rc-ico">${I("hash", 18)}</span><span><b>Text</b><small>Posts and messages</small></span></button>
      <button type="button" class="rc ${kind === "voice" ? "on" : ""}" data-kind="voice" ${c ? "disabled" : ""}><span class="rc-ico">${I("volume", 18)}</span><span><b>Meeting room</b><small>Voice, calls and screen share</small></span></button></div>
      ${c ? `<span class="help">The type can't be changed after a channel is created.</span>` : ""}</div>
    <div class="field ${kind === "voice" ? "" : "hidden"}" id="ecSpecialF"><label>Room kind</label><div class="radio-cards three">
      <button type="button" class="rc ${!special ? "on" : ""}" data-sp=""><span><b>Meeting</b><small>Normal room</small></span></button>
      <button type="button" class="rc ${special === "dining" ? "on" : ""}" data-sp="dining"><span><b>Dining</b><small>Reminder after ${+S.limits.dining_warn_minutes || 60} min</small></span></button>
      <button type="button" class="rc ${special === "afk" ? "on" : ""}" data-sp="afk"><span><b>AFK</b><small>Reminder after ${+S.limits.afk_warn_minutes || 30} min</small></span></button></div></div>
    <div class="field"><label for="ecCat">Team</label><input class="inp" id="ecCat" list="ecCats" value="${esc(v.category)}" /><datalist id="ecCats">${cats.map((x) => `<option value="${esc(x)}">`).join("")}</datalist><span class="help">Pick an existing team or type a new name.</span></div>
    <div class="field"><label for="ecTopic">Description</label><input class="inp" id="ecTopic" maxlength="140" value="${esc(v.topic || "")}" placeholder="Optional" /></div>`;
  openModal({
    title: c ? `Edit ${c.name}` : "New channel", body: body(),
    actions: [{ label: "Cancel" }, { label: c ? "Save" : "Create", kind: "primary", onClick: async () => {
      const name = $("#ecName").value.trim();
      const category = $("#ecCat").value.trim() || "General";
      if (!name) { $("#ecErr").textContent = "Enter a channel name."; $("#ecName").focus(); return false; }
      const sameCat = S.channels.filter((x) => x.category === category);
      const row = { name, category, topic: $("#ecTopic").value.trim() || null, special: kind === "voice" ? (special || null) : null };
      if (!c) {
        row.kind = kind;
        row.position = sameCat.length;
        row.category_position = sameCat[0]?.category_position ?? (Math.max(0, ...S.channels.map((x) => x.category_position || 0)) + 1);
      } else if (c.category !== category) {
        row.category_position = sameCat[0]?.category_position ?? (Math.max(0, ...S.channels.map((x) => x.category_position || 0)) + 1);
        row.position = sameCat.length;
      }
      const q = c ? S.sb.from("channels").update(row).eq("id", c.id) : S.sb.from("channels").insert(row);
      const { error } = await q;
      if (error) { $("#ecErr").textContent = error.message.includes("row-level") ? "Only admins can change channels." : error.message; return false; }
      toast(c ? "Channel saved" : `Created ${name}`);
      reloadChannels();
    } }],
    onMount: (m) => {
      const wire = () => {
        m.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => { kind = b.dataset.kind; m.querySelectorAll("[data-kind]").forEach((x) => x.classList.toggle("on", x === b)); $("#ecSpecialF").classList.toggle("hidden", kind !== "voice"); }));
        m.querySelectorAll("[data-sp]").forEach((b) => b.addEventListener("click", () => { special = b.dataset.sp; m.querySelectorAll("[data-sp]").forEach((x) => x.classList.toggle("on", x === b)); }));
      };
      wire();
      m.querySelector("#ecName").addEventListener("keydown", (e) => { if (e.key === "Enter") m.querySelector(".btn.primary").click(); });
    },
  });
}
async function deleteChannel(c) {
  if (!S.me?.admin) return;
  const ok = await confirmModal(`Delete ${c.name}?`, c.kind === "text" ? "All messages in this channel are deleted for everyone. This can't be undone." : "The room disappears for everyone. Time logs already recorded are kept.", "Delete", true);
  if (!ok) return;
  if (S.voice.ch?.id === c.id) await leaveVoice();
  const { error } = await S.sb.from("channels").delete().eq("id", c.id);
  if (error) return toast("Couldn't delete: " + error.message, { error: true });
  toast(`Deleted ${c.name}`);
  reloadChannels();
}
function categoryMenu(anchor, name) {
  const cats = [...new Set(S.channels.map((x) => x.category))];
  const idx = cats.indexOf(name);
  openMenu(anchor, [
    { label: "Add channel to this team", icon: "plus", onClick: () => editChannel(null, { category: name }) },
    { label: "Rename team", icon: "pencil", onClick: () => renameCategory(name) },
    { sep: true },
    { label: "Move up", icon: "chevUp", onClick: () => moveCategory(name, -1), sub: idx === 0 ? "First" : "" },
    { label: "Move down", icon: "chevDown", onClick: () => moveCategory(name, 1), sub: idx === cats.length - 1 ? "Last" : "" },
  ], { alignRight: true });
}
function renameCategory(name) {
  openModal({
    title: "Rename team",
    body: `<div class="field"><label for="rcName">Team name</label><input class="inp" id="rcName" value="${esc(name)}" maxlength="60" autofocus /><span class="err" id="rcErr"></span></div>`,
    actions: [{ label: "Cancel" }, { label: "Save", kind: "primary", onClick: async () => {
      const nv = $("#rcName").value.trim();
      if (!nv) { $("#rcErr").textContent = "Enter a name."; return false; }
      if (nv === name) return;
      const { error } = await S.sb.from("channels").update({ category: nv }).eq("category", name);
      if (error) { $("#rcErr").textContent = error.message; return false; }
      if (S.closed.has("cat:" + name)) { S.closed.delete("cat:" + name); S.closed.add("cat:" + nv); ls.set("closedSecs", [...S.closed]); }
      toast("Team renamed"); reloadChannels();
    } }],
  });
}
async function moveCategory(name, dir) {
  const cats = [...new Set(S.channels.map((x) => x.category))];
  const i = cats.indexOf(name), j = i + dir;
  if (j < 0 || j >= cats.length) return;
  [cats[i], cats[j]] = [cats[j], cats[i]];
  const results = await Promise.all(cats.map((c, n) => S.sb.from("channels").update({ category_position: n }).eq("category", c)));
  const err = results.find((r) => r.error);
  if (err) toast("Couldn't reorder: " + err.error.message, { error: true });
  reloadChannels();
}

// ============================================================
// KEYBOARD SHORTCUTS
// ============================================================
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (e.ctrlKey && !e.shiftKey && !e.altKey && k >= "1" && k <= "6" && $("#modalBg").classList.contains("hidden")) { e.preventDefault(); go(["today", "chat", "teams", "calls", "team", "tasks"][k - 1]); return; }
  if (e.ctrlKey && !e.shiftKey && k === "k") { e.preventDefault(); openPalette(); return; }
  if (e.ctrlKey && e.shiftKey && S.voice.ch) {
    if (k === "m") { e.preventDefault(); setMuted(!(S.muted || S.deaf)); }
    else if (k === "h") { e.preventDefault(); leaveVoice(); }
    else if (k === "k") { e.preventDefault(); toggleHand(); }
    else if (k === "e" && !S.voice.ch.special) { e.preventDefault(); S.voice.myShare ? stopShare() : pickScreen(); }
  }
  if (e.ctrlKey && e.shiftKey && S.incoming) {
    if (k === "s") { e.preventDefault(); acceptIncoming(); }
    else if (k === "d") { e.preventDefault(); declineIncoming(); }
  }
  if (e.key === "Escape") { closePalette(); closeMenu(); }
});

// stop the pre-join mic preview whenever we leave the pre-join screen
{
  const coreSetView = setView;
  setView = function (v, o) {
    if (!(v.type === "meet" && !inRoom(v.id))) stopPreview();
    return coreSetView(v, o);
  };
}

TSAudio.onChange((s) => TSSound.setSink(s.output));
TSSound.setSink(TSAudio.settings.output);

boot();

// The very first call connection makes Windows look for video hardware, which holds the app still for
// 2 to 3 seconds. Do it once behind the opening screen so nobody waits when they pick up a call.
{
  const warm = () => { try { window.__firstPc = new RTCPeerConnection(); } catch {} };
  document.hidden ? setTimeout(warm, 1500) : requestAnimationFrame(() => setTimeout(warm, 60));   // hidden: started with Windows
}
