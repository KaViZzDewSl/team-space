const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dg", {
  // auth
  login: (creds) => ipcRenderer.invoke("auth:login", creds),
  current: () => ipcRenderer.invoke("auth:current"),
  logout: () => ipcRenderer.invoke("auth:logout"),
  enter: () => ipcRenderer.invoke("app:enter"),
  appInfo: () => ipcRenderer.invoke("app:info"),
  onUpdateState: (cb) => ipcRenderer.on("update:state", (_e, s) => cb(s)),
  updateState: () => ipcRenderer.invoke("update:state"),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: (o) => ipcRenderer.invoke("update:install", o),
  micAccess: (kind) => ipcRenderer.invoke("win:micAccess", kind),
  openPrivacy: (kind) => ipcRenderer.invoke("win:privacy", kind),

  // local apps
  listApps: () => ipcRenderer.invoke("apps:list"),
  addApp: () => ipcRenderer.invoke("apps:add"),
  removeApp: (id) => ipcRenderer.invoke("apps:remove", id),
  launchApp: (p) => ipcRenderer.invoke("apps:launch", p),

  // open a page in the system default browser
  openExternal: (url) => ipcRenderer.invoke("open:external", url),

  // work status, once a minute: { away, inCall, onBreak }
  onWork: (cb) => ipcRenderer.on("work:tick", (_e, t) => cb(t)),

  // Windows: tray, taskbar badge and call buttons, jump list
  shellPrefs: (p) => ipcRenderer.invoke("shell:prefs", p),
  setBadge: (b) => ipcRenderer.send("shell:badge", b),
  setCallButtons: (c) => ipcRenderer.send("shell:call", c),
  onCommand: (cb) => ipcRenderer.on("shell:cmd", (_e, c) => cb(c)),

  // chat + voice (Supabase realtime runs in the window)
  getConfig: () => ipcRenderer.invoke("config:get"),
  getTokens: () => ipcRenderer.invoke("auth:tokens"),
  onTokens: (cb) => ipcRenderer.on("auth:tokens", (_e, t) => cb(t)),
  setVoiceState: (ch) => ipcRenderer.invoke("voice:state", ch),

  // theme
  getTheme: () => ipcRenderer.invoke("theme:get"),
  setTheme: (t) => ipcRenderer.invoke("theme:set", t),

  // reminders
  onWarning: (cb) => ipcRenderer.on("warning:new", (_e, w) => cb(w)),
  ackWarning: (id) => ipcRenderer.invoke("warning:ack", id),
  downloadFile: (url) => ipcRenderer.invoke("file:download", url),

  // presence: real system idle time (seconds) every 5 s + lock state
  onIdle: (cb) => ipcRenderer.on("presence:idle", (_e, s) => cb(s)),

  // screen share picker
  getScreenSources: () => ipcRenderer.invoke("screen:sources"),
  chooseScreenSource: (pick) => ipcRenderer.invoke("screen:choose", pick),

  // flash the taskbar / bring the window forward (incoming call)
  attention: () => ipcRenderer.invoke("win:attention"),
  focusWindow: () => ipcRenderer.invoke("win:focus"),
});
