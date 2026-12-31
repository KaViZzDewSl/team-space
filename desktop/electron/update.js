// ============================================================
// Updates. New versions come from the public GitHub repository named in
// package.json (build.publish). The app looks 15 s after it starts, every
// 30 minutes, and when the PC wakes. A new version downloads in the background;
// the window (renderer/updates.js) installs it when nobody is using the app.
// GitHub's SHA-512 list (latest.yml) is checked before anything is installed.
// ============================================================
const { app, ipcMain } = require("electron");
const store = require("./store");

const EVERY = 30 * 60 * 1000;
let updater = null, send = () => {}, prepare = () => {}, isHidden = () => false;
let state = { status: "off", version: null, percent: 0, error: null, at: null };
const set = (p) => { state = { ...state, ...p }; send("update:state", state); };

function init(o) {
  ({ send, prepare, isHidden } = o);
  const tried = store.get("updateTry");
  if (tried && tried.version === app.getVersion()) store.set("updateTry", null);       // that update worked
  if (!app.isPackaged && !o.force) return;                                             // npm start
  if (parseInt(process.versions.electron, 10) < 23) return;                            // the Windows 7/8 build is updated by hand
  if (!o.updater) {
    try { if (/YOUR-ORG/.test(JSON.stringify(require("../package.json").build?.publish || "YOUR-ORG"))) return; } catch {}
  }
  try { updater = o.updater || require("electron-updater").autoUpdater; } catch (e) { console.warn("updater missing", e.message); return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  set({ status: "idle" });
  updater.on("checking-for-update", () => set({ status: "checking", error: null }));
  updater.on("update-not-available", () => set({ status: "latest", at: Date.now() }));
  updater.on("update-available", (i) => set({ status: "downloading", version: i.version, percent: 0, at: Date.now() }));
  updater.on("download-progress", (p) => { const n = Math.floor(p.percent); if (n !== state.percent) set({ percent: n }); });
  updater.on("update-downloaded", (i) => set({ status: "ready", version: i.version, percent: 100 }));
  updater.on("error", (e) => { console.warn("update:", e?.message || e); if (state.status !== "ready") set({ status: "error", error: /ENOTFOUND|ERR_INTERNET|net::|ETIMEDOUT|ECONN/i.test(String(e?.message)) ? "offline" : "server", at: Date.now() }); });
  setTimeout(check, o.firstCheck ?? 15000);
  setInterval(check, EVERY);
}
function check() {
  if (!updater || ["checking", "downloading", "ready"].includes(state.status)) return Promise.resolve(state);
  return updater.checkForUpdates().then(() => state, () => state);
}
/** auto = nobody pressed anything. The same version is only tried twice that way, so a failing install can't restart the app forever. */
function install(auto) {
  if (!updater || state.status !== "ready") return false;
  const t = store.get("updateTry"), n = t && t.version === state.version ? t.n : 0;
  if (auto && n >= 2) return false;
  store.set("updateTry", { version: state.version, n: n + 1 });
  store.set("startHidden", !!auto && isHidden());                                      // it was in the tray: come back in the tray
  prepare();
  setImmediate(() => updater.quitAndInstall(true, true));
  return true;
}
ipcMain.handle("update:state", () => state);
ipcMain.handle("update:check", () => check());
ipcMain.handle("update:install", (_e, o) => install(!!o?.auto));

module.exports = { init, check };
