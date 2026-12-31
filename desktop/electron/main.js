const { app, BrowserWindow, ipcMain, dialog, shell, Menu, powerMonitor, desktopCapturer, systemPreferences, session: electronSession } = require("electron");
Menu.setApplicationMenu(null); // no File/Edit/View menu bar — this is a workspace shell, not a browser
// Windows notifications: must equal build.appId so toasts show the app logo and
// "Team Space" as the sender (instead of "electron.app.…").
if (process.platform === "win32") app.setAppUserModelId("com.example.teamspace");

// Hidden in the tray the window still has to answer the chat server on time.
app.commandLine.appendSwitch("disable-features", "IntensiveWakeUpThrottling");
const path = require("path");
const fs = require("fs");
const store = require("./store");
const work = require("./work");
const desk = require("./shell");
const { supabase, config } = require("./supabase");
const guard = require("./guard");
const update = require("./update");

let win;
let quitting = false, closing = false;
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

// One window per PC: opening the app again (or a jump list item) brings it forward.
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
const goArg = (argv) => (argv.find((a) => a.startsWith("--go=")) || "").slice(5);
app.on("second-instance", (_e, argv) => { desk.show(); const to = goArg(argv); if (to) send("shell:cmd", { cmd: "go", value: to }); });

// ---------- THEME (dark / light) ----------
const THEMES = {
  dark:  { bg: "#17181a", bar: "#17181a", symbol: "#cfd1d4" },   // = --frame in desk.css (the Windows min / max / close strip)
  light: { bg: "#eceded", bar: "#eceded", symbol: "#1d1e20" },
};
const getTheme = () => (store.get("theme") === "light" ? "light" : "dark");
function applyTitleBar() {
  const t = THEMES[getTheme()];
  try { win && !win.isDestroyed() && win.setTitleBarOverlay({ color: t.bar, symbolColor: t.symbol, height: 43 }); } catch {}
  try { win && !win.isDestroyed() && win.setBackgroundColor(t.bg); } catch {}
}

function createWindow() {
  const t = THEMES[getTheme()];
  win = new BrowserWindow({
    ...desk.savedBounds(), minWidth: 940, minHeight: 600,
    titleBarStyle: "hidden",                       // our own modern title bar…
    titleBarOverlay: { color: t.bar, symbolColor: t.symbol, height: 43 }, // …with the real Windows min/max/close buttons
    backgroundColor: t.bg,
    title: "Team Space",
    icon: path.join(__dirname, "..", "assets", "icon-256.png"),
    show: false,                                   // shown when painted → no white flash
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,                            // Dashboard tab
      spellcheck: false,                           // skips loading spell-check dictionaries (RAM + CPU)
      v8CacheOptions: "bypassHeatCheck",           // cache compiled JS → faster start on slow disks/CPUs
      backgroundThrottling: true,                  // minimised = timers slowed down
    },
  });
  const hidden = (process.argv.includes("--hidden") || store.get("startHidden")) && !!store.get("session");   // started with Windows, or updated while in the tray
  if (store.get("startHidden")) store.set("startHidden", false);
  const wasMax = !!store.get("winBounds")?.max;
  win.once("ready-to-show", () => { if (hidden) return; if (wasMax) win.maximize(); win.show(); });
  // Never stay invisible: if the page hasn't painted in 5 s (slow PC, a stuck script),
  // show the window anyway so the employee sees it and can sign out or restart.
  if (!hidden) setTimeout(() => { try { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); } catch {} }, 5000);
  // Ctrl+Shift+I opens the developer console (to send a screenshot if something goes wrong)
  win.webContents.on("before-input-event", (_e, input) => {
    if (input.type === "keyDown" && input.control && input.shift && input.key.toLowerCase() === "i") win.webContents.toggleDevTools();
  });

  desk.watchBounds(win);
  desk.contextMenu(win.webContents);
  // the page may only ever be our own files
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  // the page crashed (a graphics driver, out of memory): load it again instead of a white window
  let crashes = 0;
  win.webContents.on("render-process-gone", (_e, d) => {
    if (d.reason === "clean-exit" || closing || ++crashes > 3) return;
    setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, 500);
  });
  win.on("close", (e) => {
    if (closing || !store.get("session") || !desk.prefs().closeToTray) return;
    e.preventDefault(); win.hide(); desk.closedToTray();
  });
  win.on("session-end", () => { closing = true; });   // Windows is shutting down: don't hide in the tray
  win.webContents.on("did-finish-load", () => { lastIdle = -1; sendIdle(); });

  const session = store.get("session");
  win.loadFile(path.join(__dirname, "..", "renderer", session ? "desktop.html" : "login.html"));
}

app.whenReady().then(() => {
  // Allow the microphone for voice channels (and notifications). Everything else is denied.
  const allow = new Set(["media", "notifications", "clipboard-sanitized-write", "fullscreen", "display-capture", "speaker-selection"]);
  electronSession.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allow.has(perm)));
  electronSession.defaultSession.setPermissionCheckHandler((_wc, perm) => allow.has(perm));

  // Screen share: the renderer shows its own picker, tells us which screen/window
  // was chosen (screen:choose), then calls getDisplayMedia() — we answer with that source.
  electronSession.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    const pick = pendingShare; pendingShare = null;
    try {
      if (!pick) return callback({});
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"] });
      const src = sources.find((s) => s.id === pick.id);
      if (!src) return callback({});
      callback(pick.audio && process.platform === "win32" ? { video: src, audio: "loopback" } : { video: src });
    } catch { callback({}); }
  });

  // WhatsApp Web runs in its own session, looking like normal Chrome (it refuses unknown browsers).
  try {
    const wa = electronSession.fromPartition("persist:whatsapp");
    const ua = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
    wa.setUserAgent(ua);
    const waAllow = new Set(["notifications", "media", "clipboard-sanitized-write", "clipboard-read", "fullscreen"]);
    wa.setPermissionRequestHandler((_wc, perm, cb) => cb(waAllow.has(perm)));
    wa.setPermissionCheckHandler((_wc, perm) => waAllow.has(perm));
  } catch (e) { console.warn("whatsapp session", e.message); }

  // Links that WhatsApp / other in-app pages open in a new window → the normal browser.
  app.on("web-contents-created", (_e, wc) => {
    if (wc.getType() !== "webview") return;
    desk.contextMenu(wc);
    wc.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  });

  startIdleWatch();
  desk.init({ win: () => win, send, quit: () => app.quit() });
  createWindow();
  update.init({ send, prepare: () => { closing = true; }, isHidden: () => !win || win.isDestroyed() || !win.isVisible() });
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
// log "left channel" before quitting so break-room time is accurate
app.on("before-quit", (e) => {
  work.stop();
  closing = true;
  if (quitting) return;
  quitting = true;
  const uid = store.get("session")?.user?.id;
  if (uid || guard.currentChannel()) {
    e.preventDefault();
    Promise.allSettled([uid ? logSignIn("app_close", uid) : null, guard.currentChannel() ? guard.stop() : null]).finally(() => { desk.dispose(); app.quit(); });
  } else desk.dispose();
});

// ---------- AUTH ----------
ipcMain.handle("auth:login", async (_e, { email, password }) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: error.message };
  const sess = { access_token: data.session.access_token, refresh_token: data.session.refresh_token,
                 user: { id: data.user.id, email: data.user.email } };
  store.set("session", sess);
  restored = true;
  startWork(sess.user.id);
  logSignIn("sign_in", sess.user.id);
  return { ok: true, user: sess.user };
});

// Keep the saved tokens up to date: Supabase refreshes the login about every hour,
// and the old refresh token stops working. Without this, uploads silently fail after a restart.
supabase.auth.onAuthStateChange((event, session) => {
  if (session && store.get("session")) {
    store.set("session", { access_token: session.access_token, refresh_token: session.refresh_token,
                           user: { id: session.user.id, email: session.user.email } });
    // hand the fresh token to the chat/voice screen (it never refreshes on its own)
    if (win && !win.isDestroyed()) win.webContents.send("auth:tokens", { access_token: session.access_token, refresh_token: session.refresh_token });
  }
});

// The chat/voice screen talks to Supabase directly (realtime). It borrows the login from here.
ipcMain.handle("auth:tokens", () => {
  const s = store.get("session");
  return s ? { access_token: s.access_token, refresh_token: s.refresh_token } : null;
});
ipcMain.handle("config:get", () => ({ url: config.SUPABASE_URL, key: config.SUPABASE_ANON_KEY, ice: Array.isArray(config.ICE_SERVERS) ? config.ICE_SERVERS : null }));

// microphone / camera: is Windows blocking it, and open the right settings page
const PRIV = new Set(["microphone", "camera"]);
ipcMain.handle("win:micAccess", (_e, k) => { try { return PRIV.has(k) ? systemPreferences.getMediaAccessStatus(k) : null; } catch { return null; } });
ipcMain.handle("win:privacy", (_e, k) => { if (PRIV.has(k)) shell.openExternal(k === "camera" ? "ms-settings:privacy-webcam" : "ms-settings:privacy-microphone"); });

// theme
ipcMain.handle("theme:get", () => getTheme());
ipcMain.handle("theme:set", (_e, t) => { store.set("theme", t === "light" ? "light" : "dark"); applyTitleBar(); return getTheme(); });

// voice channel the employee is in (null = none). Feeds the channel log + AFK/Dining limits.
ipcMain.handle("voice:state", async (_e, ch) => {
  await guard.setChannel(ch && ch.id ? { id: String(ch.id), name: String(ch.name || ""), special: ch.special || null, call: !!ch.call } : null);
  return { ok: true };
});
// "I'm back" on a reminder
ipcMain.handle("warning:ack", async (_e, id) => {
  await guard.ack(id ? Number(id) : null);
  return { ok: true };
});

// download a chat file (Windows "Save as" dialog)
ipcMain.handle("file:download", (_e, url) => {
  if (!/^https:\/\//i.test(url || "") || !win) return { ok: false };
  win.webContents.downloadURL(url);
  return { ok: true };
});

let restored = false;
ipcMain.handle("auth:current", async () => {
  const s = store.get("session");
  if (!s) return null;
  if (!restored) {
    // Don't let a slow network hold the window: give the server 8 s, otherwise carry on
    // with the saved login (it finishes in the background and the rest catches up).
    const attempt = supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token })
      .catch((e) => ({ error: e }));
    const { error, timeout } = await Promise.race([attempt, new Promise((r) => setTimeout(() => r({ timeout: true }), 8000))]);
    if (timeout) { attempt.then((r) => { if (!r.error) restored = true; }); startWork(s.user.id); return s.user; }
    // A rejected/expired login (not just "no internet") → ask the employee to sign in again.
    if (error && (error.status === 400 || error.status === 401 || /refresh token|invalid/i.test(error.message || ""))) {
      store.set("session", null);
      return null;
    }
    restored = true;
  }
  startWork(s.user.id);
  if (!openLogged) { openLogged = true; logSignIn("app_open", s.user.id); }
  return s.user;
});

// ---------- SIGN-IN LOG (admin sees who signed in, when, on which PC) ----------
// Table: supabase/v3.0-sign-ins.sql. Never blocks the app; failures are ignored.
let openLogged = false;
function logSignIn(event, userId) {
  if (!userId) return Promise.resolve();
  const row = { user_id: userId, event, device: require("os").hostname(), app_version: app.getVersion(), os: `${process.platform} ${require("os").release()}` };
  return Promise.race([
    supabase.from("login_events").insert(row).then(({ error }) => { if (error) console.warn("sign-in log", error.message); }),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});
}
ipcMain.handle("app:info", () => ({ version: app.getVersion(), device: require("os").hostname() }));

ipcMain.handle("auth:logout", async () => {
  await logSignIn("sign_out", store.get("session")?.user?.id);
  openLogged = false;
  work.stop();
  desk.setBadge(); desk.setCall(null);
  await guard.stop();
  store.set("session", null);
  restored = false;
  await supabase.auth.signOut().catch(() => {});
  win.loadFile(path.join(__dirname, "..", "renderer", "login.html"));
  return { ok: true };
});

ipcMain.handle("app:enter", () => {
  win.loadFile(path.join(__dirname, "..", "renderer", "desktop.html"));
});

function startWork(userId) {
  guard.start(userId, (w) => send("warning:new", w), desk.show);
  work.start(userId, (t) => send("work:tick", t));
}

// ---------- PRESENCE: idle feed for the automatic Available / Away status ----------
// Windows only tells us how long ago the last input was, nothing about what it was.
let idleTimer = null, locked = false, lastIdle = -1;
function sendIdle() {
  if (!win || win.isDestroyed()) return;
  let idleSec = 0;
  try { idleSec = powerMonitor.getSystemIdleTime(); } catch {}
  if (!locked && idleSec < 30 && lastIdle >= 0 && lastIdle < 30) return;   // at the desk, already said so
  lastIdle = locked ? 1e6 : idleSec;
  win.webContents.send("presence:idle", { idleSec, locked });
}
function startIdleWatch() {
  clearInterval(idleTimer);
  idleTimer = setInterval(sendIdle, 5000);
  const lock = (v) => () => { locked = v; work.setLocked(v); lastIdle = -1; sendIdle(); };
  powerMonitor.on("lock-screen", lock(true));
  powerMonitor.on("unlock-screen", lock(false));
  powerMonitor.on("suspend", lock(true));
  powerMonitor.on("resume", () => { lock(false)(); send("shell:cmd", { cmd: "wake" }); setTimeout(update.check, 20000); });
}

// ---------- SCREEN SHARE ----------
let pendingShare = null;
ipcMain.handle("screen:sources", async () => {
  try {
    const list = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 400, height: 225 }, fetchWindowIcons: true });
    return list
      .filter((s) => s.name && !/^Team Space$/i.test(s.name))
      .map((s) => ({
        id: s.id, name: s.name, type: s.id.startsWith("screen") ? "screen" : "window",
        thumb: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : null,
        icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null,
      }));
  } catch (e) { return []; }
});
ipcMain.handle("screen:choose", (_e, pick) => {
  pendingShare = pick && pick.id ? { id: String(pick.id), audio: !!pick.audio } : null;
  return { ok: true };
});

// ---------- WINDOW ATTENTION (incoming call / warning) ----------
ipcMain.handle("win:attention", () => { try { if (win && !win.isFocused()) win.flashFrame(true); } catch {} return true; });
ipcMain.handle("win:focus", () => { desk.show(); return true; });
ipcMain.handle("shell:prefs", (_e, p) => (p ? desk.setPrefs(p) : desk.prefs()));
ipcMain.on("shell:badge", (_e, b) => desk.setBadge(b));
ipcMain.on("shell:call", (_e, c) => desk.setCall(c));

// ---------- LOCAL APP LAUNCHER ----------
ipcMain.handle("apps:list", () => store.get("localApps") || []);

ipcMain.handle("apps:add", async () => {
  const res = await dialog.showOpenDialog(win, {
    title: "Select a program to add",
    properties: ["openFile"],
    filters: [{ name: "Programs", extensions: ["exe", "lnk", "bat", "app"] }, { name: "All", extensions: ["*"] }],
  });
  if (res.canceled || !res.filePaths[0]) return { ok: false };
  const filePath = res.filePaths[0];
  const name = path.basename(filePath).replace(/\.(exe|lnk|bat|app)$/i, "");

  // For a Windows shortcut (.lnk) the icon lives on the real target, so resolve it first.
  let iconSource = filePath;
  if (process.platform === "win32" && filePath.toLowerCase().endsWith(".lnk")) {
    try {
      const link = shell.readShortcutLink(filePath);
      if (link && link.target && fs.existsSync(link.target)) iconSource = link.target;
    } catch {}
  }

  let icon = await extractIcon(iconSource);
  if (!icon && iconSource !== filePath) icon = await extractIcon(filePath);

  const list = store.get("localApps") || [];
  const item = { id: Date.now().toString(), name, path: filePath, icon };
  list.push(item);
  store.set("localApps", list);
  return { ok: true, item };
});

// Pull the app's icon as a PNG data URL. Returns null (not a blank image) on failure,
// so the UI can fall back to its generic tile icon.
async function extractIcon(file) {
  try {
    const img = await app.getFileIcon(file, { size: "large" });
    if (!img || img.isEmpty()) return null;
    const png = img.toPNG();
    if (!png || png.length < 100) return null;
    return "data:image/png;base64," + png.toString("base64");
  } catch { return null; }
}

// Open a URL in the system's default browser (the "open in browser" button).
ipcMain.handle("open:external", async (_e, url) => {
  try {
    if (!/^(https?:\/\/|mailto:)/i.test(url || "")) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle("apps:remove", (_e, id) => {
  const list = (store.get("localApps") || []).filter((a) => a.id !== id);
  store.set("localApps", list);
  return { ok: true };
});

ipcMain.handle("apps:launch", async (_e, appPath) => {
  try { const err = await shell.openPath(appPath); return { ok: !err, error: err }; }
  catch (e) { return { ok: false, error: e.message }; }
});
