// ============================================================
// Updates, seen from the window. The new version is already downloaded when it says "ready".
// It installs itself when the app is in the tray or the person is away, never during a call,
// a break, an upload or while something is being typed. Or straight away with "Restart now".
// ============================================================
const Upd = { state: { status: "off" }, told: null, since: 0, idle: 0 };

dg.onIdle?.((s) => { Upd.idle = s?.locked ? 1e6 : s?.idleSec || 0; Upd.idleAt = Date.now(); });
dg.onUpdateState?.(updState);
dg.updateState?.().then((s) => s && updState(s)).catch(() => {});
function updState(s) {
  Upd.state = s; paintUpd();
  if (s.status !== "ready" || Upd.told === s.version) return;
  Upd.told = s.version; Upd.since = Date.now();
  if (!S.voice.ch) updToast();
}
function updToast() {
  toast(`Version ${Upd.state.version} is ready. It installs when you step away.`, { ms: 9000, action: "Restart now", onAction: () => updInstall(false) });
}
/** What would be lost by restarting now, or null. */
function updBusy() {
  if (S.voice.ch || S.call || S.incoming) return "call";
  if (!$("#modalBg").classList.contains("hidden")) return "dialog";
  if ([...TRAYS.values()].some((t) => t.busy || t.items.length)) return "files";
  const a = document.activeElement;
  if (a && /input|textarea/i.test(a.tagName) && a.value && a.id !== "composer") return "typing";
  return null;
}
async function updInstall(auto) {
  if (Upd.state.status !== "ready") return false;
  if (S.voice.ch) { if (!auto) toast("You're in a call. It installs after you hang up."); return false; }
  if (!auto) toast("Restarting…");
  return dg.installUpdate?.({ auto });
}
setInterval(() => {
  if (Upd.state.status !== "ready" || updBusy()) { Upd.free = 0; return; }
  const away = Upd.idle + (Upd.idleAt ? (Date.now() - Upd.idleAt) / 1000 : 0) * (Upd.idle > 30 ? 1 : 0) > 240;
  if (!document.hidden && !away) { Upd.free = 0; return; }
  Upd.free ||= Date.now();
  if (Date.now() - Upd.free > 60000) { Upd.free = 0; updInstall(true); }      // free for a whole minute
}, 10000);

// first start after an update
dg.appInfo?.().then((i) => {
  if (!i?.version) return;
  const was = ls.get("ver", null); ls.set("ver", i.version);
  if (was && was !== i.version) setTimeout(() => toast(`Updated to version ${i.version}`, { ms: 5000 }), 2500);
}).catch(() => {});

const UPD_TEXT = {
  off: () => "Updates work in the installed app.",
  idle: () => "Looks for a new version by itself.",
  checking: () => "Looking for a new version…",
  latest: () => "You have the newest version.",
  downloading: (s) => `Downloading version ${s.version}, ${s.percent}%`,
  ready: (s) => `Version ${s.version} is ready. It installs when you step away.`,
  error: (s) => (s.error === "offline" ? "Couldn't check: no internet. It tries again by itself." : "Couldn't check right now. It tries again by itself."),
};
function paintUpd() {
  const el = $("#updRow"); if (!el) return;
  const s = Upd.state;
  el.innerHTML = `<span class="lbl"><b>Version ${esc(APP_INFO.version || "")}</b><small>${esc((UPD_TEXT[s.status] || UPD_TEXT.idle)(s))}</small></span><span class="ctl">${s.status === "downloading" ? `<span class="upd-bar"><i style="width:${s.percent}%"></i></span>`
    : s.status === "ready" ? `<button class="btn sm primary" type="button" id="updGo">Restart now</button>`
    : s.status === "off" ? "" : `<button class="btn sm" type="button" id="updChk" ${s.status === "checking" ? "disabled" : ""}>Check now</button>`}</span>`;
  $("#updGo")?.addEventListener("click", () => updInstall(false));
  $("#updChk")?.addEventListener("click", () => dg.checkUpdate?.());
}
