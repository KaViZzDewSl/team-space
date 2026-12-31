// ============================================================
// Work status — the only thing this app notes about a working day.
//
// Once a minute it saves one row: at the desk or away, and which room or call
// you're in. It comes from Windows' own "time since last input" number.
//
// It does NOT look at other programs, window titles, websites, keys, clicks,
// files or the screen, and nothing here can. The person sees the same numbers
// as their admin on the Today screen.
// ============================================================
const { powerMonitor } = require("electron");
const { supabase } = require("./supabase");
const guard = require("./guard");

const EVERY = 60 * 1000;
let userId = null, timer = null, locked = false, onTick = () => {};
let queue = [];               // rows that couldn't be sent yet (offline); kept for this session
let sending = false;

function start(uid, cb) {
  if (cb) onTick = cb;
  if (userId === uid && timer) return;
  stop();
  userId = uid;
  timer = setInterval(tick, EVERY);
  setTimeout(tick, 4000);
}
function stop() { clearInterval(timer); timer = null; userId = null; queue = []; }
function setLocked(v) { locked = !!v; }

function tick() {
  if (!userId) return;
  let idleSec = 0;
  try { idleSec = powerMonitor.getSystemIdleTime(); } catch {}
  const ch = guard.currentChannel();
  const inCall = !!ch && !ch.special;
  // people listen in meetings without touching the mouse, so a call counts as working
  const away = !inCall && (locked || idleSec >= guard.awayAfterMinutes() * 60);
  guard.onTick({ idleSec: locked ? Math.max(idleSec, 60) : idleSec });
  onTick({ away, inCall, onBreak: ch?.special || null, minutes: 1 });
  queue.push({ user_id: userId, ts: new Date().toISOString(), idle_seconds: Math.min(idleSec, 86400), is_idle: away,
               channel_name: ch ? (ch.call ? "Call" : ch.name) : null, channel_special: ch ? ch.special : null });
  if (queue.length > 720) queue = queue.slice(-720);
  flush();
}

async function flush() {
  if (sending || !queue.length) return;
  sending = true;
  const batch = queue.slice(0, 200);
  try {
    const { error } = await supabase.from("activity_logs").insert(batch);
    // a row the server will never accept must not block the ones after it
    if (!error || /violates|column|schema/i.test(error.message || "")) queue = queue.filter((r) => !batch.includes(r));
    if (error) console.warn("work status:", error.message);
  } catch {}
  sending = false;
}

module.exports = { start, stop, setLocked };
