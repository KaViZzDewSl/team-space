// Preview-only stand-ins for the Electron bridge (window.dg) and Supabase.
// tools/serve.js injects this into renderer pages opened with ?mock — never shipped.
(function () {
  const now = Date.now(), min = 60000, hr = 60 * min, day = 24 * hr;
  const ME = "u-me";
  const P = (id, full_name, designation, extra = {}) => ({ id, full_name, email: full_name.toLowerCase().replace(/ /g, ".") + "@example.com", designation, role: "employee", is_active: true, ...extra });
  const profiles = [
    P(ME, "Nimal Perera", "Team lead", { role: "admin" }),
    P("u-kav", "Kavindu Silva", "Graphic designer", { joined_on: "2025-03-10", phone: "+94 77 123 4567" }),
    P("u-ish", "Ishara Fernando", "Content writer", { supervisor_id: "u-sac", avatar_url: "ts-avatar:5" }),
    P("u-nim", "Nimesha Jayasinghe", "Social media executive"),
    P("u-tha", "Tharindu Bandara", "Video editor"),
    P("u-sac", "Sachini Wickramasinghe", "Social media manager"),
    P("u-ras", "Rashmika Gunawardena", "Senior copywriter"),
    P("u-hir", "Hiruni Dissanayake", "Brand intern"),
  ];
  const channels = [
    { id: 1, name: "general", kind: "text", category: "Work", category_position: 0, position: 0, topic: "Team-wide updates and quick questions" },
    { id: 2, name: "campaigns", kind: "text", category: "Work", category_position: 0, position: 1, topic: "Briefs, schedules and launch dates" },
    { id: 3, name: "design-review", kind: "text", category: "Work", category_position: 0, position: 2, topic: "Post drafts here for feedback" },
    { id: 4, name: "Meeting Room", kind: "voice", category: "Rooms", category_position: 1, position: 0 },
    { id: 5, name: "Daily stand-up", kind: "voice", category: "Rooms", category_position: 1, position: 1 },
    { id: 6, name: "Dining", kind: "voice", special: "dining", category: "Breaks", category_position: 2, position: 0 },
    { id: 7, name: "AFK", kind: "voice", special: "afk", category: "Breaks", category_position: 2, position: 1 },
  ];
  let mid = 100;
  const M = (from, to, content, ago, extra = {}) => ({ id: ++mid, user_id: from, recipient_id: to, channel_id: null, content, created_at: new Date(now - ago).toISOString(), ...extra });
  const C = (ch, from, content, ago, extra = {}) => ({ id: ++mid, user_id: from, recipient_id: null, channel_id: ch, content, created_at: new Date(now - ago).toISOString(), ...extra });
  const img = (name, w, h) => ({ path: "mock/" + name, name, size: 240000, type: "image/webp", img: true, w, h });
  const messages = [
    M("u-kav", ME, "Morning! The Avurudu post set is ready for review", day + 3 * hr),
    M(ME, "u-kav", "Nice, send them over", day + 2.9 * hr),
    M("u-kav", ME, "", day + 2.8 * hr, { attachments: [img("sample-1.webp", 1600, 900), img("sample-2.webp", 1600, 900)] }),
    M(ME, "u-kav", "The second one is stronger. Can we push the logo up a bit?", day + 2.5 * hr),
    M("u-kav", ME, "Sure, I'll fix it after lunch", day + 2.4 * hr),
    M("u-kav", ME, "Updated version plus the brief", 3 * hr, { attachments: [img("sample-3.webp", 1600, 900), { path: "mock/brief.pdf", name: "Avurudu campaign brief.pdf", size: 1840000, type: "application/pdf" }] }),
    M(ME, "u-kav", "Looks great. Sachini wants to boost it from Friday", 2.8 * hr),
    M("u-kav", ME, "Perfect. I'll export the story sizes too", 2.7 * hr),
    M("u-kav", ME, "Reference board: https://www.behance.net/gallery/avurudu", 40 * min),
    M("u-kav", ME, "@Nimal can you check the caption before 4?", 12 * min),
    M("u-ish", ME, "Blog draft is in the drive folder", 5 * hr),
    M(ME, "u-ish", "Thanks, reading it now", 4.8 * hr),
    M("u-nim", ME, "Instagram reach is up 18% this week", 26 * hr),
    M("u-tha", ME, "Rendering the reel, about 20 min", 50 * hr),
    C(1, "u-sac", "Ad budget for December is approved", 6 * hr),
    C(1, "u-nim", "Great news. I'll update the calendar", 5.8 * hr),
    C(1, "u-ras", "@everyone stand-up moved to 10:30 tomorrow", 2 * hr),
    C(2, "u-kav", "Avurudu campaign goes live Friday 9 AM", 3 * hr),
    C(3, "u-hir", "First draft of the poster, feedback welcome", 1 * hr, { attachments: [img("sample-4.webp", 1600, 900)] }),
  ];
  const presence = {
    "u-kav": { status: "available", slabel: "Available" },
    "u-ish": { status: "busy", slabel: "Busy" },
    "u-nim": { status: "call", slabel: "In a meeting", voice: 4, vname: "Meeting Room", vkind: "voice", since: now - 22 * min },
    "u-sac": { status: "call", slabel: "In a meeting", voice: 4, vname: "Meeting Room", vkind: "voice", since: now - 18 * min, muted: true },
    "u-tha": { status: "break", slabel: "Dining", voice: 6, vname: "Dining", vkind: "voice", vspecial: "dining", since: now - 41 * min },
    "u-ras": { status: "away", slabel: "Away", idle: true },
  };

  // ---------- work data ----------
  const iso = (t) => new Date(t).toISOString();
  const dk = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const today = dk(now);
  Object.assign(messages[8], { pinned_at: iso(now - 30 * min), pinned_by: ME });
  Object.assign(messages[3], { edited_at: iso(now - day) });
  Object.assign(messages[9], { reply_to: messages[5].id });
  messages.push(C(1, "u-sac", "Where should we shoot the New Year reel?", 1.5 * hr, { attachments: [{ poll: true, options: ["Galle Face", "Office rooftop", "Studio"] }] }));
  for (let i = 0; i < 260; i++) messages.push(C(2, ["u-kav", "u-ish", "u-nim"][i % 3], `Older campaign note ${i}`, 3 * day + i * 7 * min));
  const log = [];
  { const s0 = Math.max(new Date(now).setHours(0, 0, 0, 0), now - 7 * hr); for (let t = s0; t < now - min; t += min) { const m = (t - s0) / min; log.push({ user_id: ME, ts: iso(t), is_idle: m > 150 && m < 165, channel_name: (m > 60 && m < 95) || (m > 220 && m < 262) ? "x" : null, channel_special: m > 220 && m < 262 ? "dining" : null }); } }
  const DB = {
    profiles, channels, messages, activity_logs: log,
    chat_reads: [{ user_id: "u-kav", conv: "d:" + [ME, "u-kav"].sort().join("_"), last_read_at: iso(now - 2.75 * hr) }],
    day_notes: [["u-kav", "Avurudu story sizes and the Friday boost"], ["u-ish", "Blog: five tips for restaurant owners"], ["u-nim", "January content calendar"], ["u-sac", "Reviewing the ad budget"], [ME, "Campaign brief for January"]].map(([user_id, now_on], i) => ({ user_id, day: today, now_on, plan: null, wrap: i === 1 ? "Finished the blog draft and sent two captions to Kavindu.\nTomorrow: photos for the blog." : null, updated_at: iso(now - i * 9 * min) })),
    tasks: [["Approve the January content calendar", ME, "u-sac", today, "todo", true], ["Write the campaign brief", ME, ME, today, "doing"], ["Send logo files to the printer", ME, ME, dk(now - day), "todo"], ["Collect testimonials from three restaurants", ME, "u-sac", dk(now + 4 * day), "todo"], ["Book the studio", ME, ME, null, "done"], ["Export the story sizes", "u-kav", ME, today, "doing"], ["Cut the 15 second reel", "u-tha", ME, dk(now + day), "todo"], ["Blog draft", "u-ish", "u-sac", dk(now - day), "done"]].map(([title, assignee, created_by, due_on, status, urgent], i) => ({ id: "t" + i, title, assignee, created_by, due_on, status, urgent: !!urgent, notes: null, created_at: iso(now - i * hr), done_at: status === "done" ? iso(now - hr) : null })),
    meetings: [{ id: "mt1", title: "Campaign review", starts_at: iso(now + 25 * min), minutes: 30, channel_id: 4, people: ["u-kav", "u-sac", ME], created_by: "u-sac" }, { id: "mt2", title: "Daily stand-up", starts_at: iso(now + 20 * hr), minutes: 15, channel_id: 5, people: null, created_by: ME }],
    message_reactions: [{ message_id: messages[7].id, user_id: ME, emoji: "👍" }, { message_id: messages[7].id, user_id: "u-kav", emoji: "👍" }, { message_id: messages[14].id, user_id: "u-nim", emoji: "🎉" }, ...["u-kav", "u-ish", "u-nim"].map((u, i) => ({ message_id: messages[19].id, user_id: u, emoji: "poll:" + (i % 2) }))],
    saved_messages: [{ user_id: ME, message_id: messages[10].id, remind_at: null, created_at: iso(now - hr) }],
  };
  window.__off = new Set();        // table names that pretend not to exist yet

  // ---------- query builder (enough of PostgREST for this app) ----------
  const handlers = [];
  const fire = (table, eventType, o) => setTimeout(() => handlers.forEach((h) => h.table === table && (h.event === "*" || h.event === eventType) && h.cb({ eventType, new: {}, old: {}, ...o })), 60);
  const NOW_COLS = { messages: "created_at", tasks: "created_at", meetings: "created_at", saved_messages: "created_at" };
  function q(table) {
    const st = { f: [], op: "select", single: false, limit: 0, order: [], row: null };
    const add = (fn) => { st.f.push(fn); return b; };
    const cmp = (c, op, v) => (r) => { const x = r[c] ?? null; if (op === "is") return x === (v === "null" ? null : v); if (op === "eq") return x !== null && String(x) === String(v); if (op === "neq") return x !== null && String(x) !== String(v); if (x === null) return false; return op === "gte" ? x >= v : op === "gt" ? x > v : op === "lt" ? x < v : op === "lte" ? x <= v : false; };
    // splits "a.eq.1,and(b.eq.2,c.eq.3)" at the top level
    const parse = (s) => { const out = []; let d = 0, cur = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((p) => { const m = p.match(/^(and|or)\((.*)\)$/); if (m) { const l = parse(m[2]); return (r) => (m[1] === "and" ? l.every((f) => f(r)) : l.some((f) => f(r))); } const [c, op, ...v] = p.split("."); return cmp(c, op, v.join(".")); }); };
    const b = {
      select(_c, o) { if (o?.head) st.head = true; return b; }, order(c, o) { st.order.push([c, o?.ascending === false ? -1 : 1]); return b; },
      eq: (c, v) => add(cmp(c, "eq", v)), neq: (c, v) => add(cmp(c, "neq", v)), gte: (c, v) => add(cmp(c, "gte", v)), gt: (c, v) => add(cmp(c, "gt", v)), lt: (c, v) => add(cmp(c, "lt", v)), lte: (c, v) => add(cmp(c, "lte", v)),
      is: (c, v) => add((r) => (r[c] ?? null) === v), in: (c, l) => add((r) => l.map(String).includes(String(r[c]))),
      not: (c, op, v) => add((r) => (op === "is" ? (r[c] ?? null) !== v : !cmp(c, op, v)(r))),
      ilike: (c, v) => add((r) => String(r[c] || "").toLowerCase().includes(v.replace(/^%|%$/g, "").replace(/\\(.)/g, "$1").toLowerCase())),
      or(expr) { const l = parse(expr); return add((r) => l.some((f) => f(r))); },
      range(a, z) { st.range = [a, z]; return b; }, limit(n) { st.limit = n; return b; }, single() { st.single = true; return b; }, maybeSingle() { st.single = true; return b; },
      insert(r) { st.op = "insert"; st.row = r; return b; }, upsert(r, o) { st.op = "upsert"; st.row = r; st.on = (o?.onConflict || "id").split(","); return b; },
      update(r) { st.op = "update"; st.row = r; return b; }, delete() { st.op = "delete"; return b; },
      then(res, rej) { return new Promise((r) => setTimeout(r, 15)).then(run).then(res, rej); },
    };
    function run() {
      if (window.__off.has(table)) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` } };
      const all = (DB[table] = DB[table] || []);
      const hits = () => all.filter((r) => st.f.every((f) => f(r)));
      if (st.op === "insert" || st.op === "upsert") {
        const out = [].concat(st.row).map((r) => {
          const i = st.op === "upsert" ? all.findIndex((x) => st.on.every((c) => String(x[c]) === String(r[c]))) : -1;
          if (i >= 0) { all[i] = { ...all[i], ...r }; fire(table, "UPDATE", { new: { ...all[i] } }); return all[i]; }
          const row = { ...(table === "messages" ? { id: ++mid, channel_id: null, recipient_id: null } : { id: table[0] + ++mid }), ...(NOW_COLS[table] ? { [NOW_COLS[table]]: iso(Date.now()) } : {}), ...r };
          all.push(row); fire(table, "INSERT", { new: { ...row } }); return row;
        });
        return { data: st.single ? { ...out[0] } : out, error: null };
      }
      if (st.op === "update") { const h = hits(); h.forEach((r) => { Object.assign(r, st.row); fire(table, "UPDATE", { new: { ...r } }); }); return { data: h, error: null }; }
      if (st.op === "delete") { const h = hits(); h.forEach((r) => { all.splice(all.indexOf(r), 1); fire(table, "DELETE", { old: { ...r } }); }); return { data: h, error: null }; }
      let d = hits().map((r) => ({ ...r }));
      const n = d.length;
      if (st.order.length) d.sort((x, y) => { for (const [c, s] of st.order) { const a = x[c] ?? "", z = y[c] ?? ""; if (a < z) return -s; if (a > z) return s; } return 0; });
      if (st.range) d = d.slice(st.range[0], st.range[1] + 1);
      if (st.limit) d = d.slice(0, st.limit);
      return { data: st.head ? null : st.single ? d[0] || null : d, error: null, count: n };
    }
    return b;
  }
  const rpc = {
    set_my_avatar(a) { profiles.find((p) => p.id === ME).avatar_url = a?.url || null; return { error: null }; },
    edit_message({ mid: id, body }) { const m = messages.find((x) => x.id === id); if (!m || m.user_id !== ME) return { error: { message: "You can only edit your own messages." } }; m.content = body; m.edited_at = iso(Date.now()); fire("messages", "UPDATE", { new: { ...m } }); return { error: null }; },
    pin_message({ mid: id, pin }) { const m = messages.find((x) => x.id === id); m.pinned_at = pin ? iso(Date.now()) : null; m.pinned_by = pin ? ME : null; fire("messages", "UPDATE", { new: { ...m } }); return { error: null }; },
    work_day({ from_ts }) { return { error: null, data: [[ME, 262, 34, 41, 15], ["u-kav", 301, 48, 35, 22], ["u-ish", 244, 12, 40, 61], ["u-nim", 190, 96, 30, 18], ["u-sac", 210, 120, 25, 9], ["u-tha", 156, 0, 52, 74]].map(([user_id, work_min, call_min, break_min, away_min], i) => ({ user_id, work_min, call_min, break_min, away_min, first_on: iso(Date.parse(from_ts) + 8.5 * hr + i * 7 * min), last_on: iso(Math.max(Date.parse(from_ts) + 9 * hr, now - i * 5 * min)) })) }; },
  };

  // ---------- realtime ----------
  const chans = [];
  function channel(name, opts) {
    const ch = {
      name, ons: [], _state: {},
      on(type, filter, cb) {
        if (type === "postgres_changes") handlers.push({ table: filter.table, event: filter.event, cb });
        ch.ons.push({ type, filter, cb }); return ch;
      },
      subscribe(cb) { ch._cb = cb; setTimeout(() => { cb && cb("SUBSCRIBED"); if (name === "ts-presence") ch.emit("presence", "sync"); }, 30); return ch; },
      emit(type, event, payload) { ch.ons.filter((o) => o.type === type && o.filter.event === event).forEach((o) => o.cb(payload || {})); },
      presenceState() { const o = {}; Object.entries(presence).forEach(([u, m]) => (o[u] = [{ uid: u, ...m }])); return o; },
      track() { return Promise.resolve("ok"); }, untrack() { return Promise.resolve(); },
      send() { return Promise.resolve("ok"); }, unsubscribe() { return Promise.resolve(); },
    };
    chans.push(ch); return ch;
  }
  const IMGS = { "sample-1.webp": 1, "sample-2.webp": 1, "sample-3.webp": 1, "sample-4.webp": 1 };
  const signedFor = (p) => { const n = p.split("/").pop(); return IMGS[n] ? "/assets/wallpapers/" + n : null; };
  const client = {
    auth: { setSession: async () => ({ error: null }), updateUser: async () => ({ error: null }), signInWithPassword: async () => ({ error: null }) },
    realtime: { setAuth() {} },
    functions: { invoke: async () => ({ data: null, error: { message: "not in preview" } }) },
    from: q, channel, removeChannel: async () => {},
    rpc: async (fn, args) => (window.__off.has("rpc") || !rpc[fn] ? { data: null, error: { code: "PGRST202", message: `Could not find the function public.${fn} in the schema cache` } } : rpc[fn](args || {})),
    storage: { from: () => ({
      createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: signedFor(p) })) }),
      createSignedUrl: async (p) => ({ data: { signedUrl: signedFor(p) || "#" } }),
      upload: async () => ({ error: null }), remove: async () => ({ error: null }), list: async () => ({ data: [], error: null }), getPublicUrl: (p) => ({ data: { publicUrl: signedFor(p) || "" } }),
    }) },
  };
  window.supabase = { createClient: () => client };
  window.__mock = { presence, chans, ME, DB, fire,
    say(from, content, to = {}) { const m = { ...M(from, ME, content, 0), ...to }; messages.push(m); fire("messages", "INSERT", { new: { ...m } }); return m.id; },
    // a message that reached the server while this client was offline (no realtime event)
    offlineMessage(from, to, content) { const m = M(from, to, content, 0); messages.push(m); return m.id; },
    // pretend the realtime socket dropped and re-joined
    rejoin() { chans.filter((c) => c.name === "ts-messages").forEach((c) => c._cb && c._cb("SUBSCRIBED")); },ring(from = "u-kav") { window.showIncoming && showIncoming({ from, room: "mock-room", name: "x" }); } };

  // ---------- Electron bridge ----------
  const user = { id: ME, email: "you@example.com" };
  const known = {
    current: async () => (/login\.html/.test(location.pathname) ? null : user), getTheme: async () => (localStorage.getItem("dg:theme") || '"light"').replace(/"/g, ""),
    setTheme: async (t) => t, getConfig: async () => ({ url: "mock", key: "mock" }), getTokens: async () => ({ access_token: "a", refresh_token: "r" }),
    appInfo: async () => ({ version: "6.1.0", device: "PREVIEW" }), listApps: async () => [],
    login: async ({ email, password }) => (password === "wrong" ? { ok: false, error: "Invalid login credentials" } : { ok: true, user }),
    shellPrefs: async (p) => Object.assign(known._p, p || {}), _p: { closeToTray: true, openAtLogin: false },
    onUpdateState: (cb) => { window.__mock.upd = cb; }, installUpdate: async (o) => { (window.__mock.installs ||= []).push(o); return true; },
    onWork: (cb) => { window.__mock.work = cb; }, onCommand: (cb) => { window.__mock.cmd = cb; },
    enter: async () => { location.href = "desktop.html?mock"; }, logout: async () => { location.href = "login.html?mock"; },
  };
  window.dg = new Proxy(known, { get: (t, k) => t[k] || (() => Promise.resolve(null)) });
})();
