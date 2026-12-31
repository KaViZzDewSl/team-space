// ============================================================
// Team Space — core
//   state · helpers · presence & status · navigation · overlays
// Loaded before chat.js, meet.js, apps.js (they share these globals).
// ============================================================

// Pinned apps. WhatsApp Web runs inside the app in its own session (QR sign-in once per PC).
const WEB_APPS = [
  { id: "whatsapp", name: "WhatsApp", full: "WhatsApp", url: "https://web.whatsapp.com/", icon: "whatsapp", color: "g-wa", partition: "persist:whatsapp" },
];

const IS_ELECTRON = navigator.userAgent.includes("Electron");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const I = (n, s = 18) => window.ICON(n, s);
const paintIcons = (root = document) => root.querySelectorAll("[data-icon]").forEach((el) => {
  el.outerHTML = I(el.dataset.icon, +(el.dataset.size || 18));
});
const ls = {
  get(k, d) { try { const v = localStorage.getItem("dg:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dg:" + k, JSON.stringify(v)); } catch {} },
};
// window.dg comes from the Electron preload (contextBridge). It is a fixed global there,
// so it must NOT be re-declared with const/let (that is a SyntaxError in Electron).
if (!window.dg) window.dg = {};
paintIcons();

// ===== app state =====
const S = {
  me: null,                 // { id, email, name, admin }
  sb: null,
  online: false,
  profiles: new Map(),      // id -> { id, email, full_name, role, is_active }
  channels: [],
  view: { type: "activity" },
  section: "activity",
  lastChannel: ls.get("lastChannel", null),
  lastDm: ls.get("lastDm", null),
  cache: new Map(),         // "c:<channelId>" | "d:<userId>" -> messages[]
  recent: new Map(),        // userId -> last DM {content, created_at, user_id}
  unread: new Map(),
  mentions: new Set(),
  presence: new Map(),      // uid -> meta
  pres: null,
  voice: { ch: null, client: null, mic: null, peers: [], speaking: new Set(), connecting: false, since: null, shares: new Map(), myShare: null, hand: false },
  call: null,               // 1:1 call state
  muted: false,
  deaf: false,
  away: false,
  manual: ls.get("manualStatus", null), // null | busy | dnd | brb | away
  theme: "light",
  closed: new Set(ls.get("closedSecs", [])),
  typing: new Map(),
  focus: null,              // { until, mins } while a focus timer runs
  notes: new Map(),         // uid -> today's note { plan, now_on, wrap }
  warnsToday: 0,
  breakToday: { dining: 0, afk: 0 },
  limits: { dining_warn_minutes: 60, afk_warn_minutes: 30, away_after_minutes: 5, idle_warn_minutes: 30 },
  activity: ls.get("activity", []),
  activitySeen: ls.get("activitySeen", 0),
  callLog: ls.get("callLog", []),
};

// ===== small helpers =====
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function prettyName(email) {
  const base = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return base ? base.replace(/\b\w/g, (c) => c.toUpperCase()) : "Employee";
}
function nameOf(uid) {
  if (uid === S.me?.id) return S.me.name;
  const p = S.profiles.get(uid);
  return p ? (p.full_name || prettyName(p.email)) : (S.presence.get(uid)?.name || "Someone");
}
const firstName = (uid) => nameOf(uid).split(" ")[0];
function initials(name) { return String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "TS"; }
const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function dayLabel(ts) {
  const d = new Date(ts), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (sameDay(d, t)) return "Today"; if (sameDay(d, y)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
}
function shortWhen(ts) {
  const d = new Date(ts);
  if (sameDay(d, new Date())) return fmtTime(ts);
  const diff = (Date.now() - d) / 864e5;
  return diff < 6 ? d.toLocaleDateString([], { weekday: "short" }) : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
function fmtDur(ms) { const m = Math.max(0, Math.floor(ms / 60000)); const h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; }
function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}
function chById(id) { return S.channels.find((c) => c.id === id); }
function chIcon(c, size = 18) {
  if (!c) return I("phone", size);
  if (c.kind === "call") return I("phone", size);
  if (c.kind === "text") return I("hash", size);
  if (c.special === "dining") return I("coffee", size);
  if (c.special === "afk") return I("sleep", size);
  return I("volume", size);
}
function greeting() {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return `${part}, ${(S.me?.name || "there").split(" ")[0]}`;
}
const limitMin = (special) => special === "dining" ? (+S.limits.dining_warn_minutes || 60) : (+S.limits.afk_warn_minutes || 30);

// ============================================================
// STATUS (Available / Busy / Do not disturb / Be right back / Away / In a call / On a break / Offline)
// ============================================================
const STATUS = {
  available: "Available", busy: "Busy", dnd: "Do not disturb", brb: "Be right back",
  away: "Away", call: "In a call", meeting: "In a meeting", break: "On a break", offline: "Offline",
};
function myStatus() {
  const v = S.voice.ch;
  if (S.focus && !v?.special) return { k: "dnd", focus: true, label: `Focusing until ${fmtTime(S.focus.until)}` };
  if (S.manual === "dnd") return { k: "dnd", label: STATUS.dnd };
  if (v?.special) return { k: "break", sp: v.special, label: v.special === "dining" ? "Dining" : "AFK", since: S.voice.since };
  if (S.manual === "busy" || S.manual === "brb" || S.manual === "away") return { k: S.manual, label: STATUS[S.manual] };
  if (v) return { k: "call", label: v.kind === "call" ? STATUS.call : STATUS.meeting };
  if (S.away) return { k: "away", label: STATUS.away };
  return { k: "available", label: STATUS.available };
}
function statusOf(uid) {
  if (uid === S.me?.id) return S.online ? myStatus() : { k: "offline", label: STATUS.offline };
  const m = S.presence.get(uid);
  if (!m) return { k: "offline", label: STATUS.offline };
  const k = m.status || (m.idle ? "away" : "available");
  return { k, sp: k === "break" ? (m.vspecial || (m.slabel === "AFK" ? "afk" : "dining")) : null, label: m.slabel || STATUS[m.status] || STATUS.available, since: m.since || null };
}
const isOnline = (uid) => statusOf(uid).k !== "offline";
function presGlyph(k, sp) {
  if (k === "break" && sp === "dining") return '<svg viewBox="0 0 12 12"><path d="M3.2 4.6h4.4v2.3a1.6 1.6 0 0 1-1.6 1.6H4.8a1.6 1.6 0 0 1-1.6-1.6zM7.6 5.2h.5a.9.9 0 0 1 0 1.8h-.5" fill="none" stroke="#fff" stroke-width="1.1" stroke-linejoin="round"/></svg>';
  if (k === "break" && sp === "afk") return '<svg viewBox="0 0 12 12"><path d="M8.6 7.1A3 3 0 1 1 5 3.4a2.4 2.4 0 0 0 3.6 3.7z" fill="#fff"/></svg>';
  if (k === "available") return '<svg viewBox="0 0 12 12"><path d="M3.4 6.2 5.2 8l3.4-3.6" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (k === "dnd") return '<svg viewBox="0 0 12 12"><path d="M3.5 6h5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>';
  if (k === "away" || k === "brb" || k === "break") return '<svg viewBox="0 0 12 12"><path d="M6 3.4V6l1.8 1.1" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return "";
}
function photoOf(uid) { const p = S.profiles.get(uid); const u = p?.avatar_url; return u && /^https:\/\//.test(u) ? u : null; }
// ---- levels: intern < assistant < executive < manager < admin ----
// Each level has its own ring colour, and illustrated avatars dress up as the level rises.
//   admin      role = admin
//   manager    title has manager / lead / head / director / CEO / founder / supervisor / chief, or someone reports to them
//   executive  title has executive / officer / specialist / senior / strategist / consultant
//   intern     title has intern / trainee
//   assistant  everyone else (title has assistant / junior / associate, or no keyword)
const ROLE_LABEL = { admin: "Admin", manager: "Manager", executive: "Executive", assistant: "Assistant", intern: "Intern" };
const LEVEL_ORDER = ["intern", "assistant", "executive", "manager", "admin"];
let supervisorIds = null; // people someone reports to count as managers
function roleOf(uid) {
  const p = uid === S.me?.id ? (S.profiles.get(uid) || { role: S.me?.admin ? "admin" : "" }) : S.profiles.get(uid);
  if (!p) return null;
  if (p.role === "admin") return "admin";
  const d = String(p.designation || "").toLowerCase();
  if (/\b(intern|trainee)\b/.test(d)) return "intern";
  if (/\b(manager|lead|head|director|ceo|founder|supervisor|chief)\b/.test(d)) return "manager";
  if (!supervisorIds) { supervisorIds = new Set(); S.profiles.forEach((x) => x.supervisor_id && supervisorIds.add(x.supervisor_id)); }
  if (supervisorIds.has(uid)) return "manager";
  if (/\b(executive|officer|specialist|senior|strategist|consultant)\b/.test(d)) return "executive";
  return "assistant";
}
/** avatar(uid, size, {status:true}) — photo, picked illustration, or a default illustration */
function avatar(uid, size = 32, opt = {}) {
  const st = opt.status ? statusOf(uid) : null;
  const sp = S.voice.speaking.has(uid) ? " speaking" : "";
  const level = roleOf(uid);
  const role = opt.noRole ? null : level;
  // a photo or an illustration they picked themselves; everyone else gets their initials
  const own = S.profiles.get(uid)?.avatar_url;
  const pic = own && window.TSAvatar ? TSAvatar.forUser(uid, own, level || "assistant") : null;
  const face = pic && !pic.auto
    ? `<span class="ini photo${pic.photo ? "" : " art"}"><img src="${esc(pic.src)}" alt="" width="${size}" height="${size}" decoding="async" draggable="false"></span>`
    : `<span class="ini pc${hash(uid) % 10}">${esc(initials(nameOf(uid)))}</span>`;
  const title = opt.title ? nameOf(uid) + (role ? ` · ${ROLE_LABEL[role]}` : "") : role ? ROLE_LABEL[role] : "";
  return `<span class="av s${size}${sp}${role ? " role-" + role : ""}" data-av="${esc(uid)}" ${title ? `title="${esc(title)}"` : ""}>${face}${st ? `<span class="pr ${st.k} ${st.sp || ""}" title="${esc(st.label)}">${presGlyph(st.k, st.sp)}</span>` : ""}</span>`;
}

// ============================================================
// TOASTS · MENUS · MODALS
// ============================================================
function toast(msg, opt = {}) {
  const t = document.createElement("div");
  t.className = "toast" + (opt.error ? " err" : "");
  t.innerHTML = `<span>${esc(msg)}</span>${opt.action ? `<button class="ta" type="button">${esc(opt.action)}</button>` : ""}`;
  if (opt.action) t.querySelector(".ta").addEventListener("click", () => { opt.onAction?.(); t.remove(); });
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), opt.ms || 3200);
}

let menuCleanup = null;
/** items: [{label, icon, onClick, danger, checked, sub, sep, html}] */
function openMenu(anchor, items, opt = {}) {
  closeMenu();
  const m = $("#menu");
  m.innerHTML = (opt.head || "") + items.map((it, i) => {
    if (it.sep) return `<div class="msep" role="separator"></div>`;
    if (it.html) return it.html;
    return `<button class="mi ${it.danger ? "danger" : ""}" role="menuitem" data-i="${i}" type="button">${it.iconHtml || (it.icon ? I(it.icon, 16) : "")}<span>${esc(it.label)}</span>${it.checked ? `<span class="chk">${I("check", 16)}</span>` : it.sub ? `<span class="sub">${esc(it.sub)}</span>` : ""}</button>`;
  }).join("");
  m.classList.remove("hidden");
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  let x = opt.alignRight ? r.right - w : r.left, y = r.bottom + 4;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 4);
  x = Math.max(8, Math.min(x, innerWidth - w - 8));
  m.style.left = x + "px"; m.style.top = y + "px";
  anchor.classList.add("menu-open");
  const onClick = (e) => {
    const b = e.target.closest("[data-i]");
    if (b) { const it = items[+b.dataset.i]; closeMenu(); it.onClick?.(); }
  };
  m.addEventListener("click", onClick);
  const outside = (e) => { if (!m.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  setTimeout(() => document.addEventListener("mousedown", outside), 0);
  m.querySelector(".mi")?.focus();
  menuCleanup = () => { m.removeEventListener("click", onClick); document.removeEventListener("mousedown", outside); anchor.classList.remove("menu-open"); };
}
function closeMenu() { $("#menu").classList.add("hidden"); menuCleanup?.(); menuCleanup = null; }

let modalClose = null;
/** openModal({title, body, actions:[{label, kind, onClick(close) → false keeps open}], wide, onMount(el, close)}) */
function openModal(o) {
  closeModal();
  const bg = $("#modalBg"), m = $("#modal");
  m.className = "modal" + (o.wide ? " wide" : "");
  m.setAttribute("aria-label", o.title || "Dialog");
  m.innerHTML = `${o.title ? `<div class="modal-h"><h2>${esc(o.title)}</h2><button class="icon-btn" type="button" data-x aria-label="Close">${I("close", 16)}</button></div>` : ""}
    <div class="modal-b">${o.body || ""}</div>
    ${(o.actions || []).length ? `<div class="modal-f">${o.actions.map((a, i) => `<button type="button" class="btn ${a.kind || ""}" data-a="${i}">${esc(a.label)}</button>`).join("")}</div>` : ""}`;
  if (o.bare) m.querySelector(".modal-b").style.padding = "0";
  bg.classList.remove("hidden");
  const close = () => { bg.classList.add("hidden"); m.innerHTML = ""; o.onClose?.(); modalClose = null; document.removeEventListener("keydown", key, true); };
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", key, true);
  m.querySelector("[data-x]")?.addEventListener("click", close);
  bg.onclick = (e) => { if (e.target === bg) close(); };
  m.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", async () => {
    const a = o.actions[+b.dataset.a];
    if (!a.onClick) return close();
    b.disabled = true;
    const r = await a.onClick(close, m);
    b.disabled = false;
    if (r !== false) close();
  }));
  modalClose = close;
  o.onMount?.(m, close);
  setTimeout(() => (m.querySelector("[autofocus]") || m.querySelector("input,select,textarea,.btn.primary"))?.focus(), 30);
  return close;
}
function closeModal() { modalClose?.(); }
function confirmModal(title, text, okLabel = "Confirm", danger = false) {
  return new Promise((res) => {
    let done = false;
    openModal({
      title, body: `<p class="muted" style="max-width:52ch">${esc(text)}</p>`,
      actions: [{ label: "Cancel", onClick: () => { done = true; res(false); } }, { label: okLabel, kind: danger ? "danger" : "primary", onClick: () => { done = true; res(true); } }],
      onClose: () => { if (!done) res(false); },
    });
  });
}

// ============================================================
// BOOT
// ============================================================
// Promise with a time limit: slow network never freezes the app.
const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(label || "timeout")), ms))]);
const splashMsg = (t) => { const el = $("#splashMsg"); if (el) el.textContent = t; };
const T0 = performance.now();
const mark = (what) => console.log(`[boot] ${what} +${Math.round(performance.now() - T0)}ms`);

async function boot() {
  S.theme = (await dg.getTheme?.()) || ls.get("theme", "light");
  applyTheme(S.theme, false);
  applyDnd();

  splashMsg("Signing you in…");
  let user = null;
  try { user = await withTimeout(dg.current?.(), 15000, "sign-in timeout"); }
  catch (e) { console.warn(e); }
  mark("signed in");
  // No valid saved login (expired, or the server couldn't be reached) → back to the sign-in screen
  if (!user) { splashMsg("Please sign in again…"); dg.logout?.(); return; }

  S.me = { id: user.id, email: user.email, name: prettyName(user.email), admin: false };
  renderMe();
  renderAppbarApps();
  setView({ type: "activity" });
  startClock();
  // Show the workspace right away; chat, channels and people fill in as they arrive.
  hideSplash(350);

  try { await connect(); mark("connected"); }
  catch (e) {
    console.error(e);
    const msg = /timeout|fetch|network/i.test(e.message || "") ? "Can't reach the server. Check the internet connection." : (e.message || String(e));
    $("#paneBody")._html = null;
    $("#paneBody").innerHTML = `<div class="empty-note"><b>You're offline</b>${esc(msg)}<div style="margin-top:10px"><button class="btn sm" type="button" onclick="location.reload()">Try again</button></div></div>`;
  }
}

// Loading screen: short minimum so the logo doesn't flash, then fade and REMOVE it
// so its animation stops using CPU.
const BOOT_AT = performance.now();
function hideSplash(minMs = 600) {
  const sp = $("#splash"); if (!sp || sp.dataset.hiding) return;
  sp.dataset.hiding = "1";
  setTimeout(() => {
    sp.classList.add("out");
    setTimeout(() => sp.remove(), 320);
  }, Math.max(0, minMs - (performance.now() - BOOT_AT)));
}
// a script error must never leave the loading screen stuck
window.addEventListener("error", () => hideSplash(0));
window.addEventListener("unhandledrejection", () => hideSplash(0));
setTimeout(() => hideSplash(0), 8000); // last safety net

// Addresses for calls between different networks (supabase/functions/turn). They last a day, so they're
// fetched again every 6 hours. Without them calls still work on the office network and most home ones.
async function loadRelay() {
  try {
    const { data } = await S.sb.functions.invoke("turn", { body: {} });
    if (Array.isArray(data?.iceServers) && data.iceServers.length) window.TS_ICE = data.iceServers;
  } catch {}
}

// ============================================================
// SUPABASE (chat · presence · calls · voice signalling)
// ============================================================
async function connect() {
  if (!window.supabase) throw new Error("Chat library missing");
  const cfg = await dg.getConfig();
  const tokens = await dg.getTokens();
  if (!cfg?.url || !tokens) throw new Error("Not signed in");
  // optional TURN/STUN servers from config.json (ICE_SERVERS) — calls across different networks need a TURN relay
  if (Array.isArray(cfg.ice) && cfg.ice.length) window.TS_ICE = cfg.ice;
  const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  splashMsg("Connecting to your team…");
  const { error } = await withTimeout(sb.auth.setSession(tokens), 15000, "network timeout");
  if (error) throw error;
  sb.realtime.setAuth(tokens.access_token);
  dg.onTokens?.(async (t) => { try { await sb.auth.setSession(t); sb.realtime.setAuth(t.access_token); } catch {} });
  S.sb = sb;
  if (!window.TS_ICE) { loadRelay(); setInterval(loadRelay, 6 * 3600000); }

  const [{ data: profs }, { data: chans, error: e2 }, { data: settings }] = await withTimeout(Promise.all([
    sb.from("profiles").select("*"),
    sb.from("channels").select("*").order("category_position").order("category").order("position").order("name"),
    sb.from("app_settings").select("key,value"),
  ]), 20000, "network timeout");
  if (e2) throw new Error(e2.message.includes("does not exist") ? "Run supabase/channels-chat-warnings.sql first." : e2.message);
  (profs || []).forEach((p) => S.profiles.set(p.id, p)); supervisorIds = null;
  (settings || []).forEach((r) => { S.limits[r.key] = r.value; });
  const mine = S.profiles.get(S.me.id);
  if (mine?.full_name) S.me.name = mine.full_name;
  S.me.admin = mine?.role === "admin";
  S.channels = chans || [];
  S.online = true;
  renderMe(); startClock();

  rerender();                       // channels + people show now
  loadRecentDms().then(() => loadUnread()).then(() => rerender());   // recent chats and what I missed fill in after
  loadTodayStats();

  sb.channel("ts-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, ({ new: m }) => onMessage(m))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, ({ new: m }) => onMessageUpdate(m))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, ({ old }) => removeMessage(old.id))
    .on("postgres_changes", { event: "*", schema: "public", table: "channels" }, () => reloadChannels())
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, ({ new: p }) => {
      if (!p?.id) return;
      S.profiles.set(p.id, { ...(S.profiles.get(p.id) || {}), ...p }); supervisorIds = null;
      if (p.id === S.me.id) { if (p.full_name) S.me.name = p.full_name; S.me.admin = p.role === "admin"; }
      rerender();
    })
    .subscribe((status) => {
      // Realtime does not replay what was missed while the connection was down,
      // so every re-join after the first one triggers a catch-up.
      if (status === "SUBSCRIBED") { setLink(true); if (msgJoined) resync("rejoin"); msgJoined = true; }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLink(false);
    });

  // read receipts on their own channel: if v2.5-seen.sql isn't run yet, chat keeps working
  sb.channel("ts-reads")
    .on("postgres_changes", { event: "*", schema: "public", table: "chat_reads" }, ({ new: r }) => onRead(r))
    .subscribe();

  startWorkday();   // day notes, tasks, meetings, reactions (today.js)

  const pres = sb.channel("ts-presence", { config: { presence: { key: S.me.id }, broadcast: { self: false } } });
  S.pres = pres;
  pres.on("presence", { event: "sync" }, () => onPresenceSync());
  pres.on("broadcast", { event: "typing" }, ({ payload }) => onTyping(payload));
  pres.on("broadcast", { event: "seen" }, ({ payload }) => onRead(payload));
  pres.on("broadcast", { event: "call" }, ({ payload }) => onCallSignal(payload));
  pres.subscribe((status) => { if (status === "SUBSCRIBED") trackPresence(); });
  window.addEventListener("online", () => { trackPresence(); resync("online"); });
  window.addEventListener("offline", () => setLink(false));
  // back from sleep / a long time minimised → catch up
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 120000) resync("wake");
  });
}

// ============================================================
// SYNC: catch up after a dropped connection
// ============================================================
let msgJoined = false, linkUp = true, resyncing = false, lastResync = 0;
function setLink(up) {
  if (up === linkUp) return;
  linkUp = up;
  document.body.classList.toggle("link-down", !up);
  if (!up) toast("Connection lost. Reconnecting…", { ms: 4000, error: true });
}
async function resync(why) {
  if (!S.sb || resyncing || Date.now() - lastResync < 5000) return;
  resyncing = true; lastResync = Date.now();
  console.log("[sync] catching up:", why);
  try {
    const before = S.recent;
    S.recent = new Map();
    await Promise.all([reloadChannels(), loadRecentDms()]);
    if (!S.recent.size && before.size) S.recent = before; // the fetch failed — keep what we had
    // direct messages that arrived while we were away count as unread
    const open = visibleKeys();
    S.recent.forEach((m, uid) => {
      const old = before.get(uid), k = "d:" + uid;
      if (m.user_id !== S.me.id && (!old || old.id !== m.id) && !open.includes(k)) S.unread.set(k, (S.unread.get(k) || 0) + 1);
    });
    // cached conversations may have gaps: drop them, reload the open one now
    [...S.cache.keys()].forEach((k) => { if (!open.includes(k)) S.cache.delete(k); });
    for (const k of open) {
      const id = k.slice(2);
      await loadMessages(k.startsWith("d:") ? { type: "dm", id } : { type: "channel", id: chById(+id) ? +id : id });
      rerenderKey(k);
    }
    trackPresence(); loadWork();
    rerender();
    if (why !== "wake") toast("Back online. Messages are up to date.");
  } catch (e) { console.warn("[sync] failed", e); }
  finally { resyncing = false; }
}

function onPresenceSync() {
  const st = S.pres.presenceState();
  const next = new Map();
  Object.entries(st).forEach(([uid, metas]) => { if (uid !== S.me.id && metas.length) next.set(uid, metas[metas.length - 1]); });
  const room = S.voice.ch?.id;
  const before = new Set([...S.presence.entries()].filter(([, m]) => room && m.voice === room).map(([u]) => u));
  const handsBefore = new Set([...S.presence.entries()].filter(([, m]) => m.hand && m.voice === room).map(([u]) => u));
  announceMoves(S.presence, next);
  S.presence = next;
  const after = new Set([...next.entries()].filter(([, m]) => room && m.voice === room).map(([u]) => u));
  if (room && !S.voice.connecting) {
    after.forEach((u) => { if (!before.has(u)) { TSSound.play("personIn"); onPersonJoinedRoom?.(u); } });
    before.forEach((u) => { if (!after.has(u)) { TSSound.play("personOut"); onPersonLeftRoom?.(u); } });
    next.forEach((m, u) => { if (m.hand && m.voice === room && !handsBefore.has(u)) { TSSound.play("hand"); toast(`${firstName(u)} raised their hand`); } });
  }
  rerender(true);
}

// ---------- top banner when someone moves between rooms (seen by everyone) ----------
let presSeeded = false;
function roomName(meta) { return meta?.voice && meta.vkind !== "call" ? (chById(meta.voice)?.name || meta.vname || "a room") : null; }
function announceMoves(before, after) {
  if (!presSeeded) { presSeeded = true; return; }           // first sync = who was already there, not a move
  if (!TSAudio.settings.moveBanners) return;
  after.forEach((m, uid) => {
    const was = before.get(uid);
    if (!was) return;                                           // just came online
    const a = roomName(was), b = roomName(m);
    if (a === b || (was.voice === m.voice)) return;
    const who = nameOf(uid);
    const sp = m.vspecial || chById(m.voice)?.special;
    const text = a && b ? `Moved from ${a} to ${b}` : b ? `Joined ${b}` : `Left ${a}`;
    const tone = sp ? (/dining/i.test(sp) ? "dining" : "afk") : b ? "join" : "leave";
    moveBanner(uid, text, b ? chIcon(chById(m.voice) || { kind: "voice", special: sp }, 14) : I("door", 14), b ? { type: sp ? "break" : "meet", id: m.voice } : null, { who, tone });
  });
}
// Top notification card: photo · name · what happened · View · close.
// Stays while the mouse is over it, otherwise leaves after 5 s.
function moveBanner(uid, text, icon, target, opt = {}) {
  const box = $("#banners");
  while (box.children.length >= 3) box.firstElementChild.remove();
  const el = document.createElement("div");
  el.className = `banner t-${opt.tone || "info"}`;
  el.setAttribute("role", "status");
  el.innerHTML = `${uid ? `<span class="b-av">${avatar(uid, 32)}</span>` : ""}
    <span class="b-txt">${opt.who ? `<b>${esc(opt.who)}</b>` : ""}<span class="b-sub"><span class="bi">${icon}</span>${esc(text)}</span></span>
    ${target ? `<button type="button" class="bgo">View</button>` : ""}
    <button type="button" class="bx" aria-label="Dismiss">${I("close", 14)}</button>`;
  const close = () => { if (el.classList.contains("out")) return; el.classList.add("out"); setTimeout(() => el.remove(), 200); };
  if (target) el.querySelector(".bgo").addEventListener("click", () => { setView(target); close(); });
  el.querySelector(".bx").addEventListener("click", close);
  let timer = setTimeout(close, 5000);
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", () => { timer = setTimeout(close, 2500); });
  box.appendChild(el);
}

function trackPresence() {
  if (!S.pres || !S.me) return;
  const ch = S.voice.ch, st = myStatus();
  S.pres.track({
    uid: S.me.id, name: S.me.name, status: st.k, slabel: st.label, idle: S.away,
    voice: ch?.id || null, vname: ch?.name || null, vkind: ch?.kind || null, vspecial: ch?.special || null,
    since: S.voice.since || null, muted: S.muted, deaf: S.deaf, hand: !!S.voice.hand, sharing: !!S.voice.myShare, at: Date.now(),
    // for the admin's "Signed in now" list, and what I said I'm working on
    online_since: ONLINE_SINCE, ver: APP_INFO.version || null, now: S.notes.get(S.me.id)?.now_on || null,
  }).catch(() => {});
}
const ONLINE_SINCE = Date.now();
let APP_INFO = {};
dg.appInfo?.().then((i) => { APP_INFO = i || {}; trackPresence(); }).catch(() => {});

async function reloadChannels() {
  const { data } = await S.sb.from("channels").select("*").order("category_position").order("category").order("position").order("name");
  S.channels = data || [];
  if (S.voice.ch && S.voice.ch.kind !== "call") { const fresh = chById(S.voice.ch.id); if (fresh) S.voice.ch = fresh; }
  if (["channel", "meet", "break"].includes(S.view.type) && !chById(S.view.id) && !(S.view.type === "meet" && S.voice.ch?.kind === "call")) setView({ type: "activity" });
  else rerender();
}

async function loadRecentDms() {
  try {
    const { data } = await S.sb.from("messages").select("*")
      .is("channel_id", null).or(`user_id.eq.${S.me.id},recipient_id.eq.${S.me.id}`)
      .order("created_at", { ascending: false }).limit(400);
    (data || []).forEach((m) => {
      const other = m.user_id === S.me.id ? m.recipient_id : m.user_id;
      if (!S.recent.has(other)) S.recent.set(other, m);
    });
  } catch {}
}

/** Messages that arrived while the app was closed (compares with my own read marks). */
async function loadUnread() {
  try {
    const { data: mine, error } = await S.sb.from("chat_reads").select("conv,last_read_at").eq("user_id", S.me.id);
    if (error) return;
    const read = new Map((mine || []).map((r) => [r.conv, Date.parse(r.last_read_at)]));
    const open = visibleKeys(), since = Date.now() - 7 * 864e5;
    S.recent.forEach((m, uid) => {
      const k = "d:" + uid, at = read.get(convOf(k));
      if (m.user_id !== S.me.id && !open.includes(k) && !S.unread.has(k) && Date.parse(m.created_at) > (at ?? since)) S.unread.set(k, 1);
    });
    const { data } = await S.sb.from("messages").select("id,user_id,channel_id,content,created_at").gte("created_at", new Date(since).toISOString())
      .not("channel_id", "is", null).order("created_at", { ascending: false }).limit(400);
    const n = new Map();
    (data || []).forEach((m) => {
      const k = "c:" + m.channel_id, at = read.get(k);
      if (at === undefined || m.user_id === S.me.id || Date.parse(m.created_at) <= at || open.includes(k)) return;   // a channel I never opened isn't "missed"
      n.set(k, (n.get(k) || 0) + 1);
      if (myNameRe().test(m.content)) S.mentions.add(k);
    });
    n.forEach((c, k) => { if (!S.unread.has(k)) S.unread.set(k, c); });
  } catch {}
}

async function loadTodayStats() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  try {
    const { count } = await S.sb.from("warnings").select("id", { count: "exact", head: true }).eq("user_id", S.me.id).gte("ts", d.toISOString());
    S.warnsToday = count || 0;
  } catch {}
  try {
    const { data } = await S.sb.from("channel_events").select("special,duration_seconds").eq("user_id", S.me.id).eq("event", "leave").gte("ts", d.toISOString());
    S.breakToday = { dining: 0, afk: 0 };
    (data || []).forEach((r) => { if (r.special && S.breakToday[r.special] != null) S.breakToday[r.special] += (r.duration_seconds || 0) * 1000; });
  } catch {}
  if (S.view.type === "break") renderView();
}

// ============================================================
// IDLE → AWAY (automatic status)
// ============================================================
dg.onIdle?.(({ idleSec, locked }) => {
  const after = (+S.limits.away_after_minutes || 5) * 60;
  const away = !!locked || idleSec >= after;
  if (away !== S.away) {
    S.away = away;
    renderMe(); trackPresence(); renderPane();
  }
});

const applyDnd = () => { TSSound.dnd = S.manual === "dnd" || !!S.focus; };
const quiet = () => S.manual === "dnd" || !!S.focus;     // no pop-ups, no sounds
function setManualStatus(k) {
  S.manual = k || null; ls.set("manualStatus", S.manual);
  applyDnd();
  renderMe(); trackPresence(); renderPane();
}

// ============================================================
// THEME
// ============================================================
function applyTheme(t, save = true) {
  S.theme = t === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = S.theme;
  const tb = $("#themeBtn");
  if (tb) { tb.innerHTML = I(S.theme === "dark" ? "sun" : "moon", 18); tb.setAttribute("aria-label", S.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"); tb.title = tb.getAttribute("aria-label"); }
  ls.set("theme", S.theme);
  if (save) dg.setTheme?.(S.theme);
}

$("#themeBtn").addEventListener("click", () => applyTheme(S.theme === "dark" ? "light" : "dark"));

// Light mode for slow PCs: no shadows, blur or decorative animation.
// Automatic on ≤4 CPU threads with ≤4 GB RAM (or always, if set in Settings).
function applyLite() {
  const pref = TSAudio.settings.lite;
  const auto = (navigator.hardwareConcurrency || 8) <= 4 && (navigator.deviceMemory || 8) <= 4;
  document.documentElement.classList.toggle("lite", pref === null || pref === undefined ? auto : !!pref);
}
applyLite();

// ============================================================
// ME (title bar avatar + status menu)
// ============================================================
function renderMe() {
  if (!S.me) return;
  const html = avatar(S.me.id, 32, { status: true }), box = $("#meAvatar");
  if (box._html !== html) box.innerHTML = box._html = html;
  $("#meName").textContent = S.me.name;
  $("#meStatus").textContent = myStatus().label;
}
$("#meBtn").addEventListener("click", (e) => {
  const st = myStatus();
  const opt = (k, label) => ({ iconHtml: `<span class="av s20" style="width:16px;height:16px"><span class="pr ${k}" style="position:static;width:14px;height:14px;box-shadow:none">${presGlyph(k)}</span></span>`, label, checked: (S.manual || null) === (k === "available" ? null : k), onClick: () => setManualStatus(k === "available" ? null : k) });
  openMenu(e.currentTarget, [
    opt("available", "Available (automatic)"),
    opt("busy", "Busy"),
    opt("dnd", "Do not disturb"),
    opt("brb", "Be right back"),
    opt("away", "Appear away"),
    { sep: true },
    { label: S.focus ? "End focus time" : "Focus time", icon: "timer", sub: S.focus ? `until ${fmtTime(S.focus.until)}` : "", onClick: () => (S.focus ? endFocus() : focusMenu($("#meBtn"))) },
    { label: "What I'm working on", icon: "pencil", onClick: () => editNow() },
    { label: "Saved messages", icon: "bookmark", onClick: () => go("saved") },
    { sep: true },
    { label: S.theme === "dark" ? "Light theme" : "Dark theme", icon: S.theme === "dark" ? "sun" : "moon", onClick: () => (window.tsThemeSwitch || applyTheme)(S.theme === "dark" ? "light" : "dark") },
    { label: "Settings", icon: "settings", onClick: () => openSettings() },
    { sep: true },
    { label: "Sign out", icon: "logout", danger: true, onClick: async () => { await leaveVoice({ wait: true }); dg.logout?.(); } },
  ], {
    alignRight: true,
    head: `<div class="mhead">${avatar(S.me.id, 40, { status: true })}<div><b>${esc(S.me.name)}</b><small>${esc(S.me.email)}</small><div class="status-txt ${st.k}">${esc(st.label)}${S.me.admin ? " · Admin" : ""}</div></div></div><div class="msep"></div>`,
  });
});

// ============================================================
// NAVIGATION
//   section = app bar item; view = what the content area shows
// ============================================================
const PANES = {};   // section -> () => { title, actions, body }
const VIEWS = {};   // view.type -> render()
const VIEW_EL = { activity: "v-activity", team: "v-team", tasks: "v-tasks", saved: "v-saved", channel: "v-chat", dm: "v-chat", meet: "v-meet", break: "v-break", calls: "v-calls", app: "v-app", programs: "v-programs", blank: "v-blank" };

function sectionOf(v) {
  if (v.type === "dm") return "chat";
  if (v.type === "channel" || v.type === "break") return "teams";
  if (v.type === "meet") { const c = chById(v.id); return c ? "teams" : "calls"; }
  if (v.type === "calls") return "calls";
  if (v.type === "app") return "app:" + v.id;
  return v.type;
}

function setView(v, opt = {}) {
  const prev = S.view;
  S.view = v;
  S.section = opt.section || sectionOf(v);
  if (v.type === "channel" || v.type === "break" || (v.type === "meet" && chById(v.id))) { S.lastChannel = v; ls.set("lastChannel", v); }
  if (v.type === "dm") { S.lastDm = v; ls.set("lastDm", v); }
  $$("#content > .view").forEach((el) => el.classList.toggle("hidden", el.id !== VIEW_EL[v.type]));
  $$("#appbar .ab").forEach((b) => b.classList.toggle("active", b.dataset.go === S.section || ("app:" + b.dataset.app) === S.section));
  $("#pane").classList.toggle("collapsed", ["app", "programs", "team", "tasks", "saved", "activity"].includes(v.type) || (v.type === "meet" && ls.get("meetFocus", false) && S.voice.ch?.id === v.id));
  if (prev.type !== v.type || prev.id !== v.id) closeMenu();
  renderPane();
  renderView();
  renderMini();
}
function renderView() { VIEWS[S.view.type]?.(); }

let paneSig = "";
function renderPane() {
  const fn = PANES[S.section];
  const pane = $("#pane");
  if (!fn || pane.classList.contains("collapsed")) { renderPaneCall(); return; }
  const out = fn();
  if (out.title !== undefined) $("#paneTitle").textContent = out.title;
  const sig = S.section + "|" + (out.actions || "");
  if (sig !== paneSig) { $("#paneActions").innerHTML = out.actions || ""; paneSig = sig; out.bindActions?.($("#paneActions")); }
  const body = $("#paneBody");
  // presence syncs arrive every few seconds: leave the list alone when nothing in it changed
  if (body._html !== out.body || body._sec !== S.section) {
    const st = body._sec === S.section ? body.scrollTop : 0;
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset : null;
    body.innerHTML = out.body;
    body._html = out.body; body._sec = S.section;
    body.scrollTop = st;
    out.bind?.(body);
    const id = focused?.dm ? `[data-dm="${CSS.escape(focused.dm)}"]` : focused?.ch ? `[data-ch="${CSS.escape(focused.ch)}"]` : null;
    if (id) body.querySelector(id)?.focus({ preventScroll: true });
  }
  renderPaneCall();
}
// Many realtime events can arrive in a burst (presence sync, messages…).
// Coalesce them into one paint per animation frame — big win on slow PCs.
let rrRaf = 0, rrLight = true;
function rerender(light) {
  rrLight = rrLight && !!light;
  if (rrRaf) return;
  rrRaf = requestAnimationFrame(() => { const l = rrLight; rrRaf = 0; rrLight = true; rerenderNow(l); });
}
function rerenderNow(light) {
  renderPane();
  if (light && ["channel", "dm"].includes(S.view.type)) { renderChatHeader?.(); }
  else if (!light || ["activity", "meet", "break", "calls", "team"].includes(S.view.type)) renderView();
  renderBadges();
  renderMini();
  renderMe();
}

function renderBadges() {
  const dmUnread = [...S.unread.entries()].filter(([k]) => k.startsWith("d:")).reduce((a, [, n]) => a + n, 0);
  const chMentions = [...S.mentions].filter((k) => k.startsWith("c:")).length;
  const actNew = S.activity.filter((a) => a.at > S.activitySeen).length;
  const missed = S.callLog.filter((c) => c.status === "missed" && !c.seen).length;
  const set = (id, n) => { const b = $("#badge-" + id); if (!b) return; b.classList.toggle("hidden", !n); b.textContent = n > 99 ? "99+" : n; };
  set("tasks", typeof tasksDue === "function" ? tasksDue() : 0);
  window.paintTaskbar?.(dmUnread + chMentions + missed);
  set("chat", dmUnread); set("teams", chMentions); set("activity", actNew); set("calls", missed);
}

$$("#appbar [data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
function go(section) {
  if (section === "settings") return openSettings();
  if (["team", "tasks", "saved"].includes(section)) return setView({ type: section });
  if (section === "today") section = "activity";
  if (section === "activity") return setView({ type: "activity" });
  if (section === "calls") return setView({ type: "calls" });
  if (section === "programs") return setView({ type: "programs" });
  if (section === "chat") {
    const lc = S.lastDm;
    if (lc && S.profiles.has(lc.id)) return setView(lc);
    const first = [...S.recent.keys()][0];
    if (first) return setView({ type: "dm", id: first });
    return setView({ type: "blank" }, { section: "chat" });
  }
  if (section === "teams") {
    const lc = S.lastChannel;
    if (lc && chById(lc.id)) return setView(lc.type === "meet" && S.voice.ch?.id !== lc.id ? { type: chById(lc.id).special ? "break" : "meet", id: lc.id } : lc);
    const first = S.channels.find((c) => c.kind === "text");
    if (first) return setView({ type: "channel", id: first.id });
    return setView({ type: "blank" }, { section: "teams" });
  }
}

VIEWS.blank = () => {
  const el = $("#v-blank");
  const what = S.section === "chat" ? ["Start a conversation", "Pick a person from the list to send a private message or call them."] : ["Nothing here yet", S.me?.admin ? "Use the + button in the list to create your first channel." : "Ask your admin to create channels."];
  el.innerHTML = `<div class="page"><div class="page-in"><div class="empty-note" style="padding:60px 0"><b>${esc(what[0])}</b>${esc(what[1])}</div></div></div>`;
};

// ============================================================
// ACTIVITY FEED (local, last 120 events)
// ============================================================
function pushActivity(a) {
  S.activity.unshift({ ...a, at: Date.now() });
  S.activity = S.activity.slice(0, 120);
  ls.set("activity", S.activity);
  renderBadges();
  if (S.view.type === "activity") { S.activitySeen = Date.now(); renderFeed(); }
}

// ============================================================
// CLOCK + TRACKER STATUS + WARNINGS
// ============================================================
function startClock() {}

const WARN_UI = {
  idle:   { icon: "away",  title: "Still there?" },
  afk:    { icon: "sleep", title: "Your AFK time is up" },
  dining: { icon: "coffee", title: "Your break is over" },
};
dg.onWarning?.((w) => {
  S.warnsToday++;
  TSSound.play("warning");
  const ui = WARN_UI[w.kind] || { icon: "bell", title: "Reminder" };
  pushActivity({ kind: "warning", title: ui.title, text: w.message, wkind: w.kind });
  const b = $("#warnBar");
  const isBreak = w.kind === "dining" || w.kind === "afk";
  b.className = "msgbar warn k-" + (w.kind || "idle");
  b.innerHTML = `<span class="wi">${I(ui.icon, 18)}</span><span class="wt"><b>${esc(ui.title)}</b><span>${esc(w.message)}</span></span>
    <span class="wbtns">${isBreak && S.voice.ch?.special ? `<button class="btn primary sm" type="button" data-end>End break</button>` : ""}<button class="btn sm ${isBreak && S.voice.ch?.special ? "" : "primary"}" type="button" data-ok>${isBreak && S.voice.ch?.special ? "A bit longer" : "I'm here"}</button></span>`;
  b.classList.remove("hidden");
  const done = (end) => { dg.ackWarning?.(w.id); b.classList.add("hidden"); if (end) leaveVoice(); };
  b.querySelector("[data-ok]").addEventListener("click", () => done(false));
  b.querySelector("[data-end]")?.addEventListener("click", () => done(true));
});
window.addEventListener("focus", () => {
  if (["channel", "dm"].includes(S.view.type)) { const k = keyOf(S.view); if (S.unread.has(k) || S.mentions.has(k)) { S.unread.delete(k); S.mentions.delete(k); renderPane(); renderBadges(); } }
});
