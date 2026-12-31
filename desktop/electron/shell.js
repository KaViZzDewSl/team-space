// ============================================================
// Windows 10 / 11 integration: tray icon, unread badge on the taskbar button,
// mute / leave buttons on the taskbar preview, jump list, start with Windows,
// remembered window size and a right-click menu for text.
// Everything here is optional: a failure never stops the app.
// ============================================================
const { app, Tray, Menu, nativeImage, globalShortcut, screen, shell, clipboard, BrowserWindow } = require("electron");
const path = require("path");
const store = require("./store");

const ICON = path.join(__dirname, "..", "assets", "icon-256.png");
let win = () => null, send = () => {}, quit = () => app.quit();
let tray = null, unread = 0, call = null;
const safe = (fn) => { try { return fn(); } catch (e) { console.warn("[shell]", e.message); } };

// ---------- settings ----------
const prefs = () => ({ closeToTray: store.get("closeToTray") !== false, openAtLogin: store.get("openAtLogin") === true });
function setPrefs(p) {
  if (typeof p?.closeToTray === "boolean") store.set("closeToTray", p.closeToTray);
  if (typeof p?.openAtLogin === "boolean") store.set("openAtLogin", p.openAtLogin);
  applyLogin();
  return prefs();
}
function applyLogin() {
  if (!app.isPackaged) return;
  safe(() => app.setLoginItemSettings({ openAtLogin: prefs().openAtLogin, args: ["--hidden"] }));
}

// ---------- window ----------
function show() {
  const w = win(); if (!w || w.isDestroyed()) return;
  safe(() => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); w.flashFrame(false); });
}
/** Last size and place, unless that monitor is gone. */
function savedBounds() {
  const b = store.get("winBounds");
  const def = { width: 1360, height: 840 };
  if (!b || !(b.width >= 940) || !(b.height >= 600)) return def;
  const seen = safe(() => screen.getAllDisplays().some(({ workArea: a }) => b.x + 80 < a.x + a.width && b.x + b.width - 80 > a.x && b.y >= a.y - 10 && b.y + 60 < a.y + a.height));
  return seen ? { x: b.x, y: b.y, width: b.width, height: b.height } : { width: b.width, height: b.height };
}
function watchBounds(w) {
  let t = 0;
  const save = () => { clearTimeout(t); t = setTimeout(() => { if (w.isDestroyed() || w.isMinimized() || w.isFullScreen()) return; store.set("winBounds", { ...w.getNormalBounds(), max: w.isMaximized() }); }, 600); };
  ["resize", "move", "maximize", "unmaximize"].forEach((e) => w.on(e, save));
}

// ---------- tray ----------
function setupTray() {
  if (tray) return;
  safe(() => {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16, quality: "best" }));
    tray.on("click", show);
    paintTray();
  });
}
function paintTray() {
  if (!tray) return;
  tray.setToolTip(unread ? `Team Space — ${unread} unread` : "Team Space");
  const st = (k, label) => ({ label, click: () => send("shell:cmd", { cmd: "status", value: k }) });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open", click: show },
    { type: "separator" },
    ...(call ? [{ label: call.muted ? "Unmute" : "Mute", click: () => send("shell:cmd", { cmd: "mute" }) }, { label: call.special ? "End break" : "Leave call", click: () => send("shell:cmd", { cmd: "leave" }) }, { type: "separator" }] : []),
    { label: "Status", submenu: [st(null, "Available"), st("busy", "Busy"), st("dnd", "Do not disturb"), st("brb", "Be right back")] },
    { type: "separator" },
    { label: "Quit", click: () => quit() },
  ]));
}
function closedToTray() {
  if (!tray || store.get("trayTold")) return;
  store.set("trayTold", true);
  safe(() => tray.displayBalloon({ iconType: "none", icon: nativeImage.createFromPath(ICON), title: "Still running here", content: "You'll get messages and calls. Right-click this icon to quit, or change it in Settings." }));
}

// ---------- taskbar ----------
const img = (url) => (typeof url === "string" && url.startsWith("data:image/png") ? nativeImage.createFromDataURL(url) : null);
function setBadge({ count = 0, icon = null } = {}) {
  unread = Math.max(0, +count || 0);
  const w = win(); if (!w || w.isDestroyed()) return;
  safe(() => w.setOverlayIcon(unread ? img(icon) : null, unread ? `${unread} unread` : ""));
  safe(paintTray);
}
const HOTKEY = "Control+Alt+M";
function setCall(c) {
  const was = call;
  call = c && c.on ? c : null;
  const w = win();
  safe(() => {
    if (!w || w.isDestroyed()) return;
    const mic = img(call?.micIcon), leave = img(call?.leaveIcon);
    w.setThumbarButtons(call && mic && leave ? [
      { tooltip: call.muted ? "Unmute" : "Mute", icon: mic, click: () => send("shell:cmd", { cmd: "mute" }) },
      { tooltip: call.special ? "End break" : "Leave", icon: leave, click: () => send("shell:cmd", { cmd: "leave" }) },
    ] : []);
  });
  // mute from any program, only while you're in a call
  safe(() => {
    if (call && !was) globalShortcut.register(HOTKEY, () => send("shell:cmd", { cmd: "mute" }));
    else if (!call && was) globalShortcut.unregister(HOTKEY);
  });
  safe(paintTray);
}
function setupJumpList() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  safe(() => app.setUserTasks([
    ["--go=today", "Today"], ["--go=chat", "Chat"], ["--go=tasks", "Tasks"],
  ].map(([args, title]) => ({ program: process.execPath, arguments: args, title, description: title, iconPath: process.execPath, iconIndex: 0 }))));
}

// ---------- right-click on text ----------
function contextMenu(wc) {
  wc.on("context-menu", (_e, p) => {
    const items = [];
    if (p.isEditable) items.push({ role: "undo", enabled: p.editFlags.canUndo }, { type: "separator" }, { role: "cut", enabled: p.editFlags.canCut }, { role: "copy", enabled: p.editFlags.canCopy }, { role: "paste", enabled: p.editFlags.canPaste }, { type: "separator" }, { role: "selectAll" });
    else if (p.selectionText.trim()) items.push({ role: "copy" });
    if (/^https?:/i.test(p.linkURL)) items.push(...(items.length ? [{ type: "separator" }] : []), { label: "Open link", click: () => shell.openExternal(p.linkURL) }, { label: "Copy link", click: () => clipboard.writeText(p.linkURL) });
    if (items.length) safe(() => Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(wc) || undefined }));
  });
}

function init(o) { win = o.win; send = o.send; quit = o.quit; applyLogin(); setupTray(); setupJumpList(); }
function dispose() { safe(() => globalShortcut.unregisterAll()); safe(() => tray?.destroy()); tray = null; }
module.exports = { init, dispose, show, prefs, setPrefs, savedBounds, watchBounds, closedToTray, setBadge, setCall, contextMenu };
