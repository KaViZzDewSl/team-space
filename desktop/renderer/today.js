// ============================================================
// Today and Team: private work status, what everyone is working on,
// focus time, planned meetings, reminders.
// Tables: supabase/v6.0-work.sql. If it hasn't been run yet the screens still
// open and say so; chat and calls don't depend on it.
// ============================================================
const WK = { ready: true, rows: [], meetings: [], team: null, teamAt: 0, tab: "now", day: null, notes: null };
const dayStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const missingTable = (e) => !!e && /schema cache|does not exist|PGRST20|42P01|42883/i.test(`${e.code || ""} ${e.message || ""}`);
const SETUP = "This part isn't switched on yet. Ask your admin to run supabase/v6.0-work.sql.";
const niceError = (e) => (missingTable(e) ? SETUP : /fetch|network/i.test(e.message || "") ? "No connection. Try again in a moment." : e.message || "Something went wrong.");
const longDay = (d) => new Date(d).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

/** Put html into el only when it changed; keeps focus, scroll and running animations. */
function paint(el, html, bind) {
  if (!el || el._html === html) return false;
  el.innerHTML = el._html = html; bind?.(el); return true;
}

// ---------- load + live ----------
function startWorkday() {
  loadWork();
  S.sb.channel("ts-work")
    .on("postgres_changes", { event: "*", schema: "public", table: "day_notes" }, ({ new: n }) => { if (n?.user_id && n.day === dayKey()) { S.notes.set(n.user_id, n); refreshDay(); } })
    .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, (p) => onTaskChange(p))
    .on("postgres_changes", { event: "*", schema: "public", table: "meetings" }, () => loadMeetings())
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, ({ new: r }) => onReaction(r, true))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, ({ old: r }) => onReaction(r, false))
    .subscribe();
  clearInterval(startWorkday.t);
  startWorkday.t = setInterval(everyMinuteish, 20000);
}
async function loadWork() {
  if (!S.sb) return;
  await Promise.allSettled([loadNotes(), loadMyDay(), loadMeetings(), loadTasks(), loadSaved()]);
  refreshDay(); renderBadges();
}
async function loadNotes() {
  const { data, error } = await S.sb.from("day_notes").select("*").eq("day", dayKey());
  WK.ready = !missingTable(error);
  if (error) return;
  S.notes = new Map((data || []).map((n) => [n.user_id, n]));
  if (S.notes.get(S.me.id)?.now_on) trackPresence();
}
async function loadMyDay() {
  const from = dayStart().toISOString();
  let rows = [];
  for (let page = 0; page < 3; page++) {
    const { data, error } = await S.sb.from("activity_logs").select("ts,is_idle,channel_name,channel_special").eq("user_id", S.me.id)
      .gte("ts", from).order("ts", { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (error) return;
    rows = rows.concat(data || []);
    if ((data || []).length < 1000) break;
  }
  WK.rows = rows.map((r) => ({ at: Date.parse(r.ts), k: r.channel_special ? "break" : r.is_idle ? "away" : r.channel_name ? "call" : "work" }));
  WK.dayKey = dayKey();
}
async function loadMeetings() {
  const { data, error } = await S.sb.from("meetings").select("*").gte("starts_at", new Date(Date.now() - 12 * 36e5).toISOString()).order("starts_at", { ascending: true }).limit(100);
  if (error) return;
  WK.meetings = (data || []).filter((m) => !m.people?.length || m.people.includes(S.me.id) || m.created_by === S.me.id);
  refreshDay();
}
const refreshDay = () => { paintChip(); if (["activity", "team"].includes(S.view.type)) renderView(); };

dg.onWork?.((t) => {
  if (WK.dayKey && WK.dayKey !== dayKey()) { WK.rows = []; WK.dayKey = dayKey(); S.notes = new Map(); loadWork(); }
  WK.rows.push({ at: Date.now(), k: t.onBreak ? "break" : t.away ? "away" : t.inCall ? "call" : "work" });
  paintChip(); if (S.view.type === "activity") renderTimeline();
});

// ---------- my day in numbers ----------
function daySums(rows = WK.rows) {
  const s = { work: 0, call: 0, break: 0, away: 0 };
  rows.forEach((r) => s[r.k]++);
  return { ...s, total: s.work + s.call };
}
function segments(rows = WK.rows) {
  const out = [];
  rows.forEach((r) => {
    const l = out[out.length - 1];
    if (l && l.k === r.k && r.at - l.to < 4 * 60000) l.to = r.at + 60000;
    else out.push({ k: r.k, from: l && r.at - l.to < 4 * 60000 ? l.to : r.at, to: r.at + 60000 });
  });
  return out;
}
const mins = (n) => fmtDur(n * 60000);
function paintChip() {
  const c = $("#dayChip"); if (!c) return;
  const st = myStatus(), t = daySums().total;
  c.className = "day-chip " + (S.focus ? "focus" : st.k === "break" ? "break" : st.k === "away" ? "away" : "on");
  $("#dayText").textContent = S.focus ? `Focus ${fmtClock(Math.max(0, S.focus.until - Date.now()))}` : t ? `${mins(t)} today` : "Today";
}
$("#dayChip")?.addEventListener("click", (e) => {
  const s = daySums();
  openMenu(e.currentTarget, [
    { html: `<div class="sums">${[["At your desk", s.work], ["In calls", s.call], ["On a break", s.break], ["Away", s.away]].map(([k, v]) => `<div><span>${k}</span><b>${mins(v)}</b></div>`).join("")}</div>` },
    { sep: true },
    { label: "Open my day", icon: "today", onClick: () => go("today") },
    { label: S.focus ? "End focus time" : "Start focus time", icon: "timer", onClick: () => (S.focus ? endFocus() : focusMenu($("#dayChip"))) },
    { label: "What's shared about me", icon: "shield", onClick: () => openSettings("privacy") },
  ], { alignRight: true });
});

// ============================================================
// TODAY
// ============================================================
VIEWS.activity = () => {
  S.activitySeen = Date.now(); ls.set("activitySeen", S.activitySeen);
  const el = $("#v-activity");
  if (!el.querySelector(".td")) {
    el.innerHTML = `<div class="page"><div class="td">
      <header class="td-head"><div><h1 id="tdDate"></h1><p id="tdSub"></p></div>
        <div class="td-acts"><button class="btn" type="button" id="tdFocus"></button><button class="btn" type="button" id="tdWrap">${I("check", 16)}Finish my day</button></div></header>
      <section class="td-now" aria-label="What I'm working on"><label for="tdNow">Working on</label>
        <input id="tdNow" maxlength="140" autocomplete="off" placeholder="One line your team can see, like “Reels for the Friday launch”"><span class="td-saved" id="tdSaved" role="status"></span></section>
      <section class="td-line"><div class="sec-h"><h2>My day</h2><button class="lnk" type="button" id="tdWhat">What's shared?</button></div><div id="tdTime"></div></section>
      <div class="td-cols">
        <div><section><div class="sec-h"><h2>My tasks</h2><button class="lnk" type="button" id="tdTasks">All tasks</button></div><div id="tdTaskList"></div></section>
          <section><div class="sec-h"><h2>Updates</h2><button class="lnk" type="button" id="tdClear">Clear</button></div><div id="tdFeed"></div></section></div>
        <div><section><div class="sec-h"><h2>Meetings</h2><button class="lnk" type="button" id="tdPlan">Plan one</button></div><div id="tdMeet"></div></section>
          <section><div class="sec-h"><h2>In rooms now</h2></div><div id="ovLive"></div></section></div>
      </div></div></div>`;
    $("#tdFocus").addEventListener("click", (e) => (S.focus ? endFocus() : focusMenu(e.currentTarget)));
    $("#tdWrap").addEventListener("click", finishDay);
    $("#tdWhat").addEventListener("click", () => openSettings("privacy"));
    $("#tdTasks").addEventListener("click", () => go("tasks"));
    $("#tdPlan").addEventListener("click", () => planMeeting());
    $("#tdClear").addEventListener("click", () => { S.activity = []; ls.set("activity", []); renderFeed(); renderBadges(); });
    const now = $("#tdNow");
    now.addEventListener("keydown", (e) => { if (e.key === "Enter") now.blur(); if (e.key === "Escape") { now.value = S.notes.get(S.me.id)?.now_on || ""; now.blur(); } });
    now.addEventListener("blur", () => saveNow(now.value));
  }
  const st = myStatus(), team = [...S.profiles.values()].filter((p) => p.is_active !== false).length || 1;
  paint($("#tdDate"), esc(longDay(Date.now())));
  paint($("#tdSub"), S.online ? `${S.presence.size + 1} of ${team} online. You're showing as <b class="status-txt ${st.k} ${st.sp || ""}">${esc(st.label)}</b>` : "Connecting…");
  paint($("#tdFocus"), S.focus ? `${I("stop", 16)}End focus` : `${I("timer", 16)}Focus time`);
  const now = $("#tdNow"); if (document.activeElement !== now) now.value = S.notes.get(S.me?.id)?.now_on || "";
  renderTimeline(); renderLive(); renderFeed(); renderTodayMeetings(); renderTodayTasks();
  setTimeout(renderBadges, 0);
};

const KIND = { work: "At your desk", call: "In calls", break: "On a break", away: "Away" };
function renderTimeline() {
  const box = $("#tdTime"); if (!box) return;
  const segs = segments(), s = daySums();
  if (!segs.length) return paint(box, `<p class="quiet">Your day starts showing here a minute after you sign in.</p>`);
  // whole hours around what happened, at least four of them
  const h0 = new Date(segs[0].from).getHours(); let h1 = Math.min(24, new Date(segs[segs.length - 1].to).getHours() + 1);
  if (h1 - h0 < 4) h1 = Math.min(24, h0 + 4);
  const a = dayStart().getTime() + h0 * 36e5, span = (h1 - h0) * 36e5, x = (t) => Math.max(0, Math.min(100, (t - a) / span * 100));
  const step = h1 - h0 > 10 ? 2 : 1, ticks = [];
  for (let h = h0; h < h1; h += step) ticks.push(`<span style="left:${x(dayStart().getTime() + h * 36e5).toFixed(2)}%">${new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" })}</span>`);
  paint(box, `<div class="tl" role="img" aria-label="${Object.entries(KIND).map(([k, l]) => `${l} ${mins(s[k])}`).join(", ")}">${segs.map((g) => `<i class="k-${g.k}" style="left:${x(g.from).toFixed(2)}%;width:${Math.max(.25, x(g.to) - x(g.from)).toFixed(2)}%" title="${KIND[g.k]}, ${fmtTime(g.from)} to ${fmtTime(g.to)}"></i>`).join("")}</div>
    <div class="tl-h" aria-hidden="true">${ticks.join("")}</div>
    <dl class="tl-key">${Object.entries(KIND).map(([k, l]) => `<div><dt><i class="k-${k}"></i>${l}</dt><dd>${mins(s[k])}</dd></div>`).join("")}</dl>`);
}
function renderLive() {
  const box = $("#ovLive"); if (!box) return;
  const rooms = S.channels.filter((c) => c.kind === "voice").map((c) => ({ c, ppl: [...voiceMembers(c.id)] })).filter((r) => r.ppl.length);
  paint(box, rooms.length ? rooms.map(({ c, ppl }) => `<button class="li" type="button" data-vc="${esc(c.id)}"><span class="li-ico">${chIcon(c, 16)}</span>
      <span class="li-main"><b>${esc(c.name)}</b><small>${esc(ppl.length > 2 ? `${firstName(ppl[0])}, ${firstName(ppl[1])} and ${ppl.length - 2} more` : ppl.map(firstName).join(" and "))}</small></span>
      <span class="stack">${ppl.slice(0, 4).map((u) => avatar(u, 24)).join("")}</span></button>`).join("")
    : `<p class="quiet">${S.online ? "Nobody is in a room right now." : "Connecting…"}</p>`,
  (el) => el.querySelectorAll("[data-vc]").forEach((b) => b.addEventListener("click", () => openRoom(S.channels.find((c) => String(c.id) === b.dataset.vc)))));
}
function renderFeed() {
  const box = $("#tdFeed"); if (!box) return;
  $("#tdClear").classList.toggle("hidden", !S.activity.length);
  paint(box, S.activity.length ? S.activity.slice(0, 20).map((a, i) => `<button class="li" type="button" data-f="${i}">${a.uid ? avatar(a.uid, 32) : `<span class="li-ico">${I(FEED_ICON[a.kind] || "bell", 16)}</span>`}
      <span class="li-main"><b>${esc(a.title || "")}</b><small>${esc(a.text || "")}</small></span><time>${esc(shortWhen(a.at))}</time></button>`).join("")
    : `<p class="quiet">Mentions, missed calls and reminders land here.</p>`,
  (el) => el.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { const a = S.activity[+b.dataset.f]; if (a?.msg) jumpTo(a.view, a.msg); else if (a?.view) setView(a.view); })));
}

// ---------- "Working on" and the end-of-day note ----------
async function saveNote(patch) {
  const cur = S.notes.get(S.me.id) || {};
  const row = { user_id: S.me.id, day: dayKey(), plan: cur.plan ?? null, now_on: cur.now_on ?? null, wrap: cur.wrap ?? null, ...patch, updated_at: new Date().toISOString() };
  const { error } = await S.sb.from("day_notes").upsert(row, { onConflict: "user_id,day" });
  if (error) { toast(niceError(error), { error: true, ms: 5000 }); return false; }
  S.notes.set(S.me.id, row); trackPresence(); refreshDay();
  return true;
}
async function saveNow(v) {
  v = v.trim();
  if (!S.sb || v === (S.notes.get(S.me.id)?.now_on || "")) return;
  if (!(await saveNote({ now_on: v || null }))) return;
  const s = $("#tdSaved"); if (s) { s.textContent = "Saved"; clearTimeout(saveNow.t); saveNow.t = setTimeout(() => { s.textContent = ""; }, 1800); }
}
function editNow() {
  const cur = S.notes.get(S.me.id)?.now_on || "";
  openModal({
    title: "What are you working on?",
    body: `<div class="field"><label for="enNow">One line for your team</label><input class="inp" id="enNow" maxlength="140" value="${esc(cur)}" autofocus placeholder="Reels for the Friday launch"><span class="help">Shows next to your name on the Team page.</span></div>`,
    actions: [{ label: "Cancel" }, { label: "Save", kind: "primary", onClick: () => saveNote({ now_on: $("#enNow").value.trim() || null }) }],
    onMount: enterSubmits,
  });
}
const enterSubmits = (m) => m.querySelectorAll("input.inp").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); m.querySelector(".btn.primary").click(); } }));
function finishDay() {
  const cur = S.notes.get(S.me.id) || {}, s = daySums(), done = TK.list.filter((t) => t.assignee === S.me.id && t.status === "done" && t.done_at && sameDay(t.done_at, Date.now()));
  const text = cur.wrap || done.map((t) => "Done: " + t.title).join("\n");
  const chans = S.channels.filter((c) => c.kind === "text");
  openModal({
    title: "Finish my day",
    body: `<p class="muted">${mins(s.total)} at work today, ${mins(s.call)} of it in calls.</p>
      <div class="field" style="margin-top:14px"><label for="fdWrap">What got done</label><textarea class="inp" id="fdWrap" rows="5" maxlength="1000" autofocus placeholder="Finished two reels, sent the caption list to Sachini">${esc(text)}</textarea><span class="help">Your team sees this under Team, Daily updates.</span></div>
      <div class="field"><label for="fdPost">Also post it in</label><select class="sel" id="fdPost"><option value="">Nowhere else</option>${chans.map((c) => `<option value="${esc(c.id)}" ${String(ls.get("wrapChannel", "")) === String(c.id) ? "selected" : ""}># ${esc(c.name)}</option>`).join("")}</select></div>`,
    actions: [{ label: "Cancel" }, { label: "Save", kind: "primary", onClick: async () => {
      const wrap = $("#fdWrap").value.trim(), post = $("#fdPost").value;
      if (!wrap) { toast("Write a line about your day first."); return false; }
      if (!(await saveNote({ wrap }))) return false;
      ls.set("wrapChannel", post);
      if (post) { const { error } = await S.sb.from("messages").insert({ user_id: S.me.id, channel_id: post, content: `**Today**\n${wrap}` }); if (error) toast("Saved, but it wasn't posted: " + niceError(error), { error: true }); }
      toast("Saved. Have a good evening.");
    } }],
  });
}

// ---------- focus time ----------
function focusMenu(anchor) {
  openMenu(anchor, [
    { html: `<div class="mnote">Messages stay quiet and your team sees when you're back.</div>` },
    ...[25, 50, 90].map((m) => ({ label: `${m} minutes`, icon: "timer", sub: `until ${fmtTime(Date.now() + m * 60000)}`, onClick: () => startFocus(m) })),
  ], { alignRight: true });
}
function startFocus(m) { S.focus = { until: Date.now() + m * 60000, mins: m }; ls.set("focus", S.focus); focusChanged(); toast(`Focus time until ${fmtTime(S.focus.until)}`); }
function endFocus(done) {
  if (!S.focus) return;
  S.focus = null; ls.set("focus", null); focusChanged();
  if (done) { TSSound.play("mention"); toast("Focus time is over"); notify("Focus time is over", "Your messages are back on."); }
}
function focusChanged() { applyDnd(); renderMe(); trackPresence(); paintChip(); refreshDay(); }
{ const f = ls.get("focus", null); if (f && f.until > Date.now()) S.focus = f; }
setInterval(() => { if (S.focus) { if (Date.now() >= S.focus.until) endFocus(true); else if (!document.hidden) paintChip(); } }, 1000);

function notify(title, body, target) {
  if (quiet()) return;
  try { const n = new Notification(title, { icon: "../assets/logo-128.png", body, silent: true }); n.onclick = () => { dg.focusWindow?.(); if (target) setView(target); }; } catch {}
}

// ============================================================
// MEETINGS
// ============================================================
const upcoming = () => WK.meetings.filter((m) => Date.parse(m.starts_at) + m.minutes * 60000 > Date.now());
function whenText(m) {
  const at = Date.parse(m.starts_at), d = at - Date.now();
  if (d <= 0) return "Now";
  if (d < 60 * 60000) return `In ${Math.max(1, Math.round(d / 60000))} min`;
  return sameDay(at, Date.now()) ? fmtTime(at) : `${shortDay(at)}, ${fmtTime(at)}`;
}
const shortDay = (t) => { const d = Math.round((dayStart(t) - dayStart()) / 864e5); return d === 0 ? "Today" : d === 1 ? "Tomorrow" : d === -1 ? "Yesterday" : new Date(t).toLocaleDateString([], d > 1 && d < 7 ? { weekday: "long" } : { day: "numeric", month: "short" }); };
function renderTodayMeetings() {
  const box = $("#tdMeet"); if (!box) return;
  const list = upcoming().slice(0, 6);
  paint(box, list.length ? list.map((m) => {
    const c = S.channels.find((x) => x.id === m.channel_id), soon = Date.parse(m.starts_at) - Date.now() < 10 * 60000;
    return `<div class="li mt" data-mt="${m.id}"><span class="mt-when ${soon ? "soon" : ""}">${esc(whenText(m))}</span><button class="li-main" type="button" data-open><b>${esc(m.title)}</b><small>${m.minutes} min${c ? " in " + esc(c.name) : ""}</small></button>
      ${soon && c ? `<button class="btn sm primary" type="button" data-join>Join</button>` : ""}</div>`;
  }).join("") : `<p class="quiet">${WK.ready ? "Nothing planned." : SETUP}</p>`, (el) => el.querySelectorAll("[data-mt]").forEach((r) => {
    const m = () => WK.meetings.find((x) => String(x.id) === r.dataset.mt);
    r.querySelector("[data-join]")?.addEventListener("click", () => joinRoom(S.channels.find((c) => c.id === m().channel_id)));
    r.querySelector("[data-open]").addEventListener("click", () => planMeeting(m()));
  }));
}
function planMeeting(m) {
  if (!S.sb) return toast("You're offline.", { error: true });
  const mine = !m || m.created_by === S.me.id || S.me.admin;
  const rooms = S.channels.filter((c) => c.kind === "voice" && !c.special);
  const at = m ? new Date(m.starts_at) : new Date(Math.ceil((Date.now() + 5 * 60000) / 18e5) * 18e5);
  const hhmm = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  const sel = new Set(m?.people || []), dis = mine ? "" : "disabled";
  const ppl = [...S.profiles.values()].filter((p) => p.id !== S.me.id && p.is_active !== false).sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id)));
  openModal({
    title: m ? (mine ? "Edit meeting" : m.title) : "Plan a meeting",
    body: `<div class="field"><label for="pmT">Title</label><input class="inp" id="pmT" maxlength="120" value="${esc(m?.title || "")}" ${dis} ${m ? "" : "autofocus"} placeholder="Campaign review"><span class="err" id="pmE" role="alert"></span></div>
      <div class="f3"><div class="field"><label for="pmD">Day</label><input class="inp" id="pmD" type="date" value="${dayKey(at)}" ${dis}></div>
        <div class="field"><label for="pmH">Time</label><input class="inp" id="pmH" type="time" value="${hhmm}" ${dis}></div>
        <div class="field"><label for="pmL">Length</label><select class="sel" id="pmL" ${dis}>${[15, 30, 45, 60, 90, 120].map((n) => `<option value="${n}" ${(m?.minutes || 30) === n ? "selected" : ""}>${n < 60 ? n + " min" : n / 60 + (n === 60 ? " hour" : " hours")}</option>`).join("")}</select></div></div>
      <div class="field"><label for="pmR">Room</label><select class="sel" id="pmR" ${dis}><option value="">No room</option>${rooms.map((c) => `<option value="${esc(c.id)}" ${(m ? m.channel_id === c.id : c === rooms[0]) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label>People</label><div class="pick" id="pmP"><button type="button" data-all class="${sel.size ? "" : "on"}" ${dis}>Everyone</button>${ppl.map((p) => `<button type="button" data-p="${p.id}" class="${sel.has(p.id) ? "on" : ""}" ${dis}>${avatar(p.id, 20)}${esc(firstName(p.id))}</button>`).join("")}</div><span class="help">They get a reminder 5 minutes before.</span></div>`,
    actions: [...(m && mine ? [{ label: "Delete", kind: "subtle danger-t", onClick: async () => { const { error } = await S.sb.from("meetings").delete().eq("id", m.id); if (error) { toast(niceError(error), { error: true }); return false; } loadMeetings(); toast("Meeting deleted"); } }] : []),
      { label: mine ? "Cancel" : "Close" }, ...(mine ? [{ label: m ? "Save" : "Plan it", kind: "primary", onClick: async () => {
        const title = $("#pmT").value.trim(), when = new Date(`${$("#pmD").value}T${$("#pmH").value}`), err = $("#pmE");
        if (!title) { err.textContent = "Give the meeting a title."; $("#pmT").focus(); return false; }
        if (isNaN(when)) { err.textContent = "Pick a day and a time."; return false; }
        if (!m && when < Date.now() - 60000) { err.textContent = "That time has already passed. Pick a later one."; return false; }
        const row = { title, starts_at: when.toISOString(), minutes: +$("#pmL").value, channel_id: $("#pmR").value || null, people: [...sel] };
        const { error } = m ? await S.sb.from("meetings").update(row).eq("id", m.id) : await S.sb.from("meetings").insert({ ...row, created_by: S.me.id });
        if (error) { err.textContent = niceError(error); return false; }
        ls.set("mtTold", ls.get("mtTold", []).filter((x) => x !== m?.id));
        loadMeetings(); toast(m ? "Meeting saved" : `Planned for ${shortDay(when).toLowerCase()} at ${fmtTime(when)}`);
      } }] : [])],
    onMount: (el) => {
      enterSubmits(el);
      el.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { sel.has(b.dataset.p) ? sel.delete(b.dataset.p) : sel.add(b.dataset.p); b.classList.toggle("on"); el.querySelector("[data-all]").classList.toggle("on", !sel.size); }));
      el.querySelector("[data-all]").addEventListener("click", () => { sel.clear(); el.querySelectorAll("[data-p]").forEach((b) => b.classList.remove("on")); el.querySelector("[data-all]").classList.add("on"); });
    },
  });
}

// every 20 s: meetings about to start, saved messages to come back to
function everyMinuteish() {
  const told = ls.get("mtTold", []);
  WK.meetings.forEach((m) => {
    const left = Date.parse(m.starts_at) - Date.now();
    if (left > 5 * 60000 || left < -2 * 60000 || told.includes(m.id)) return;
    told.push(m.id); ls.set("mtTold", told.slice(-60));
    const c = S.channels.find((x) => x.id === m.channel_id), when = left > 45000 ? `starts in ${Math.round(left / 60000)} min` : "is starting now";
    TSSound.play("mention");
    toast(`${m.title} ${when}`, { ms: 12000, ...(c ? { action: "Join", onAction: () => joinRoom(c) } : {}) });
    notify(m.title, `${when[0].toUpperCase()}${when.slice(1)}${c ? " in " + c.name : ""}`, c ? { type: "meet", id: c.id } : null);
    pushActivity({ kind: "meeting", title: m.title, text: `${when[0].toUpperCase()}${when.slice(1)}`, view: c ? { type: "meet", id: c.id } : { type: "activity" } });
  });
  savedDue();
  if (S.view.type === "activity") renderTodayMeetings();
}

// ============================================================
// TEAM: who's here, what they're on, daily updates
// ============================================================
const ORDER = { call: 0, available: 1, busy: 1, dnd: 1, brb: 2, break: 2, away: 3, offline: 4 };
VIEWS.team = () => {
  const el = $("#v-team");
  if (!el.querySelector(".tm")) {
    el.innerHTML = `<div class="page"><div class="tm"><header class="td-head"><div><h1>Team</h1><p id="tmSub"></p></div>
      <div class="tabs" role="tablist"><button type="button" role="tab" data-tm="now">Right now</button><button type="button" role="tab" data-tm="updates">Daily updates</button></div></header><div id="tmBody"></div></div></div>`;
    el.querySelectorAll("[data-tm]").forEach((b) => b.addEventListener("click", () => { WK.tab = b.dataset.tm; VIEWS.team(); }));
  }
  el.querySelectorAll("[data-tm]").forEach((b) => { b.classList.toggle("on", b.dataset.tm === WK.tab); b.setAttribute("aria-selected", b.dataset.tm === WK.tab); });
  const ppl = [...S.profiles.values()].filter((p) => p.is_active !== false);
  const n = (f) => ppl.filter((p) => f(statusOf(p.id).k)).length;
  paint($("#tmSub"), S.online ? `${n((k) => ORDER[k] <= 1)} working, ${n((k) => k === "break" || k === "brb")} on a break, ${n((k) => k === "away")} away, ${n((k) => k === "offline")} offline` : "Connecting…");
  WK.tab === "now" ? teamNow(ppl) : teamUpdates(ppl);
};
function teamNow(ppl) {
  const admin = S.me?.admin;
  if (admin && Date.now() - WK.teamAt > 60000) loadTeamDay();
  const rows = ppl.map((p) => ({ p, st: statusOf(p.id) })).sort((a, b) => ORDER[a.st.k] - ORDER[b.st.k] || nameOf(a.p.id).localeCompare(nameOf(b.p.id)));
  const m = (u) => (u === S.me.id ? { now: S.notes.get(u)?.now_on, voice: S.voice.ch?.id, vname: S.voice.ch?.name, since: S.voice.since } : S.presence.get(u) || {});
  paint($("#tmBody"), `<table class="tbl"><thead><tr><th>Person</th><th>Status</th><th class="wide">Working on</th>${admin ? "<th class=\"num\">At work</th><th class=\"num\">Calls</th><th class=\"num\">Breaks</th>" : ""}<th><span class="vh">Actions</span></th></tr></thead><tbody>${rows.map(({ p, st }) => {
    const x = m(p.id), now = S.notes.get(p.id)?.now_on || x.now, d = WK.team?.get(p.id);
    const where = st.k === "call" && x.voice && x.vname && chById(x.voice) ? x.vname : "";
    return `<tr class="${st.k === "offline" ? "off" : ""}" data-u="${p.id}"><td><button type="button" class="who" data-prof>${avatar(p.id, 32, { status: true })}<span><b>${esc(nameOf(p.id))}${p.id === S.me.id ? " (you)" : ""}</b><small>${esc(p.designation || "")}</small></span></button></td>
      <td><span class="status-txt ${st.k} ${st.sp || ""}">${esc(st.label)}</span>${where ? `<small>${esc(where)}</small>` : ""}</td>
      <td class="wide">${now ? esc(now) : p.id === S.me.id ? `<button class="lnk" type="button" data-now>Add a line</button>` : `<span class="dim">Not set</span>`}</td>
      ${admin ? `<td class="num">${d ? mins(d.work_min) : "–"}</td><td class="num">${d ? mins(d.call_min) : "–"}</td><td class="num">${d ? mins(d.break_min) : "–"}</td>` : ""}
      <td class="act">${p.id === S.me.id ? "" : `<button class="icon-btn" type="button" data-chat aria-label="Message ${esc(nameOf(p.id))}" title="Message">${I("chat", 17)}</button><button class="icon-btn" type="button" data-call ${st.k === "offline" ? "disabled" : ""} aria-label="Call ${esc(nameOf(p.id))}" title="Call">${I("phone", 17)}</button>`}</td></tr>`;
  }).join("")}</tbody></table>${admin ? `<p class="fine">${WK.teamErr ? esc(WK.teamErr) : "Only admins see the hours, and everyone sees their own under Today."}</p>` : ""}`, (el) => el.querySelectorAll("[data-u]").forEach((r) => {
    const u = r.dataset.u;
    r.querySelector("[data-prof]").addEventListener("click", () => openProfile(u));
    r.querySelector("[data-now]")?.addEventListener("click", editNow);
    r.querySelector("[data-chat]")?.addEventListener("click", () => setView({ type: "dm", id: u }));
    r.querySelector("[data-call]")?.addEventListener("click", () => startCall(u));
  }));
}
async function loadTeamDay() {
  WK.teamAt = Date.now();
  const a = dayStart(), b = new Date(a.getTime() + 864e5);
  const { data, error } = await S.sb.rpc("work_day", { from_ts: a.toISOString(), to_ts: b.toISOString() });
  WK.teamErr = error ? niceError(error) : null;
  if (!error) WK.team = new Map((data || []).map((r) => [r.user_id, r]));
  if (S.view.type === "team") VIEWS.team();
}
async function teamUpdates(ppl) {
  const day = WK.day || dayKey(), today = day === dayKey();
  if (!today && WK.notes?.day !== day) {
    paint($("#tmBody"), `<div class="sk-list"><span></span><span></span><span></span></div>`);
    const { data, error } = await S.sb.from("day_notes").select("*").eq("day", day);
    if (error) toast(niceError(error), { error: true });
    WK.notes = { day, map: new Map((data || []).map((n) => [n.user_id, n])) };
    if (S.view.type !== "team" || WK.tab !== "updates" || (WK.day || dayKey()) !== day) return;
  }
  const map = today ? S.notes : WK.notes.map, has = (p) => { const n = map.get(p.id); return n && (n.wrap || n.now_on); };
  const list = ppl.filter(has).sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id))), none = ppl.filter((p) => !has(p));
  const move = (n) => { const d = new Date(day + "T12:00"); d.setDate(d.getDate() + n); WK.day = dayKey(d) === dayKey() ? null : dayKey(d); VIEWS.team(); };
  paint($("#tmBody"), `<div class="up-nav"><button class="icon-btn" type="button" data-d="-1" aria-label="Day before">${I("chevLeft", 18)}</button><b>${esc(today ? "Today" : longDay(day + "T12:00"))}</b><button class="icon-btn" type="button" data-d="1" aria-label="Day after" ${today ? "disabled" : ""}>${I("chevRight", 18)}</button></div>
    ${WK.ready ? "" : `<p class="quiet">${SETUP}</p>`}
    ${list.map((p) => { const n = map.get(p.id); return `<article class="up">${avatar(p.id, 32)}<div><b>${esc(nameOf(p.id))}</b>${n.now_on ? `<small>${today && !n.wrap ? "Working on" : "Worked on"} ${esc(n.now_on)}</small>` : ""}${n.wrap ? `<p>${esc(n.wrap)}</p>` : ""}</div></article>`; }).join("")}
    ${none.length ? `<p class="fine">No update from ${esc(none.length === ppl.length ? "anyone yet" : none.map((p) => firstName(p.id)).join(", "))}.</p>` : ""}`, (el) => el.querySelectorAll("[data-d]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.d))));
}
