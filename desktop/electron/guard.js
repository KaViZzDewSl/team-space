// ============================================================
// Break limits and the "still there?" reminder.
//  • Dining room longer than the limit (default 60 min)
//  • AFK room longer than the limit    (default 30 min)
//  • away from the desk without a status (default 30 min)
// A reminder is a normal Windows notification plus a bar inside the app.
// Limits come from the `app_settings` table (editable in the admin dashboard).
// ============================================================
const { Notification } = require("electron");
const path = require("path");
const { supabase } = require("./supabase");

const DEFAULTS = { idle_warn_minutes: 30, afk_warn_minutes: 30, dining_warn_minutes: 60, away_after_minutes: 5 };
let settings = { ...DEFAULTS };
let userId = null;
let notifyMain = () => {};
let openApp = () => {};
let settingsTimer = null;
let channel = null;            // { id, name, special, call, joinedAt, warned }
let idleWarned = 0;            // reminders sent during the current away streak

const num = (k) => +settings[k] || DEFAULTS[k];

async function loadSettings() {
  try {
    const { data } = await supabase.from("app_settings").select("key,value");
    const s = { ...DEFAULTS };
    (data || []).forEach((r) => { s[r.key] = r.value; });
    settings = s;
  } catch {}
}

function start(uid, onMainNotify, onOpen) {
  if (onMainNotify) notifyMain = onMainNotify;
  if (onOpen) openApp = onOpen;
  if (userId === uid) return;
  userId = uid;
  loadSettings();
  clearInterval(settingsTimer);
  settingsTimer = setInterval(loadSettings, 10 * 60 * 1000);
}

async function stop() {
  clearInterval(settingsTimer);
  if (channel) await setChannel(null);
  userId = null; idleWarned = 0;
}

// ---------- which room am I in (told by the window) ----------
async function setChannel(next) {
  const now = Date.now(), prev = channel;
  if (prev && next && prev.id === next.id) return;
  channel = next ? { id: next.id, name: next.name, special: next.special || null, call: !!next.call, joinedAt: now, warned: 0 } : null;
  if (!userId) return;
  const rows = [];
  const label = (c) => (c.call ? "Call" : c.name);           // who you called stays between the two of you
  if (prev) rows.push({ user_id: userId, channel_id: prev.id, channel_name: label(prev), special: prev.special, event: "leave",
                        duration_seconds: Math.round((now - prev.joinedAt) / 1000) });
  if (next) rows.push({ user_id: userId, channel_id: next.id, channel_name: label(channel), special: channel.special, event: "join" });
  if (rows.length) { try { await supabase.from("channel_events").insert(rows); } catch (e) { console.warn("channel_events", e.message); } }
}
const currentChannel = () => channel;

// ---------- once a minute ----------
function onTick({ idleSec }) {
  if (channel?.special) {
    const limit = channel.special === "dining" ? num("dining_warn_minutes") : num("afk_warn_minutes");
    const stayed = Math.floor((Date.now() - channel.joinedAt) / 60000);
    if (stayed >= limit * (channel.warned + 1)) {
      channel.warned = Math.floor(stayed / limit);
      fire(channel.special, `You've been in ${channel.name} for ${fmtMin(stayed)}. The limit is ${fmtMin(limit)}.`, { minutes: stayed, channel: channel.name });
    }
    return;
  }
  if (idleSec < 60) { idleWarned = 0; return; }
  if (channel) return;                                       // in a meeting or call: listening is working
  const limit = num("idle_warn_minutes"), idleMin = Math.floor(idleSec / 60);
  if (idleMin >= limit && !idleWarned) {                      // once per time away, no nagging
    idleWarned = 1;
    fire("idle", `You've been away for ${fmtMin(idleMin)}. If you're off your desk, set a status so the team knows.`, { minutes: idleMin });
  }
}
function fmtMin(m) { const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${m} min`; }

const TITLE = { idle: "Still there?", dining: "Your break is over", afk: "Your AFK time is up" };
async function fire(kind, message, details) {
  let id = null;
  if (userId) {
    try {
      const { data } = await supabase.from("warnings").insert({ user_id: userId, kind, message, details }).select("id").single();
      id = data?.id ?? null;
    } catch (e) { console.warn("reminder not saved", e.message); }
  }
  notifyMain({ id, kind, message, ts: new Date().toISOString(), minutes: details.minutes });
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: TITLE[kind], body: message, icon: path.join(__dirname, "..", "assets", "logo-128.png"), silent: true });
      n.on("click", () => openApp());
      n.show();
    }
  } catch {}
}

async function ack(id) {
  if (!id) return;
  try { await supabase.from("warnings").update({ acknowledged_at: new Date().toISOString() }).eq("id", id); } catch {}
}

module.exports = { start, stop, setChannel, currentChannel, onTick, ack, awayAfterMinutes: () => num("away_after_minutes") };
