// ============================================================
// Team Space — chat list, channels, messages
// ============================================================

const keyOf = (v) => (v.type === "dm" ? "d:" : "c:") + v.id;
function msgKey(m) { return m.channel_id ? "c:" + m.channel_id : "d:" + (m.user_id === S.me.id ? m.recipient_id : m.user_id); }

const FEED_ICON = { mention: "at", dm: "chat", missed: "phoneMissed", warning: "bell", break: "timer", call: "phone", meeting: "calendar", remind: "clock", task: "tasks", react: "smile" };

// ============================================================
// CHAT pane (people)
// ============================================================
PANES.chat = () => {
  const people = [...S.profiles.values()].filter((p) => p.id !== S.me?.id && p.is_active !== false);
  const recent = people.filter((p) => S.recent.has(p.id)).sort((a, b) => new Date(S.recent.get(b.id).created_at) - new Date(S.recent.get(a.id).created_at));
  const rest = people.filter((p) => !S.recent.has(p.id)).sort((a, b) => (isOnline(b.id) - isOnline(a.id)) || nameOf(a.id).localeCompare(nameOf(b.id)));
  const row = (p) => {
    const key = "d:" + p.id, n = S.unread.get(key) || 0;
    const last = S.recent.get(p.id), st = statusOf(p.id);
    const active = S.view.type === "dm" && S.view.id === p.id;
    const sub = last ? (last.user_id === S.me.id ? "You: " : "") + msgPreview(last) : st.label;
    return `<div class="row big ${active ? "active" : ""} ${n ? "unread" : ""} ${st.k === "offline" ? "offline" : ""}" data-dm="${p.id}" role="button" tabindex="0">
      ${avatar(p.id, 32, { status: true })}
      <span class="r-main"><span class="r-name">${esc(nameOf(p.id))}</span><span class="r-sub">${esc(sub)}</span></span>
      ${n ? `<span class="cnt">${n}</span>` : last ? `<span class="r-meta">${esc(shortWhen(last.created_at))}</span>` : ""}
      <button class="row-act" type="button" data-call="${p.id}" aria-label="Call ${esc(nameOf(p.id))}" title="Call">${I("phone", 16)}</button></div>`;
  };
  const sec = (id, title, list) => list.length ? `<div class="pane-sec ${S.closed.has(id) ? "closed" : ""}" data-sec="${id}"><button class="pane-sec-h" type="button">${I("chevDown", 12)}<span class="grow">${esc(title)}</span></button><div class="pane-sec-b">${list.map(row).join("")}</div></div>` : "";
  return {
    title: "Chat",
    actions: `<button class="icon-btn" type="button" data-new aria-label="New chat" title="New chat">${I("pencil", 18)}</button>`,
    bindActions: (el) => el.querySelector("[data-new]").addEventListener("click", () => openPalette("people")),
    body: S.online ? (sec("recent", "Recent", recent) + sec("contacts", recent.length ? "Contacts" : "People", rest) || `<div class="empty-note"><b>No teammates yet</b>Your admin adds people from the admin dashboard.</div>`) : `<div class="sk-list"><span></span><span></span><span></span><span></span></div>`,
    bind: bindPaneCommon,
  };
};

function bindPaneCommon(el) {
  el.querySelectorAll(".pane-sec-h").forEach((h) => h.addEventListener("click", (e) => {
    if (e.target.closest(".sec-act")) return;
    const id = h.parentElement.dataset.sec;
    S.closed.has(id) ? S.closed.delete(id) : S.closed.add(id);
    ls.set("closedSecs", [...S.closed]); renderPane();
  }));
  el.querySelectorAll("[data-dm]").forEach((r) => {
    const open = (e) => { if (e.target.closest("[data-call]")) return; setView({ type: "dm", id: r.dataset.dm }); };
    r.addEventListener("click", open);
    r.addEventListener("keydown", (e) => { if (e.key === "Enter") open(e); });
  });
  el.querySelectorAll("[data-call]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); startCall(b.dataset.call); }));
}

// ============================================================
// TEAMS pane (channels grouped by team/category)
// ============================================================
function voiceMembers(cid) {
  const set = new Set();
  if (S.voice.ch?.id === cid) set.add(S.me.id);
  S.presence.forEach((m, uid) => { if (m.voice === cid) set.add(uid); });
  return set;
}
function memberMeta(uid) { return uid === S.me.id ? { muted: S.muted, deaf: S.deaf, since: S.voice.since, hand: S.voice.hand, sharing: !!S.voice.myShare } : (S.presence.get(uid) || {}); }
function breakState(special, since) {
  const lim = limitMin(special) * 60000, el = since ? Date.now() - since : 0;
  return { el, lim, pct: Math.min(100, el / lim * 100), cls: el >= lim ? "over" : el >= lim * 0.8 ? "near" : "" };
}

PANES.teams = () => {
  const cats = [];
  S.channels.forEach((c) => {
    let cat = cats.find((x) => x.name === c.category);
    if (!cat) cats.push(cat = { name: c.category, items: [] });
    cat.items.push(c);
  });
  let html = "";
  for (const cat of cats) {
    const id = "cat:" + cat.name;
    html += `<div class="pane-sec ${S.closed.has(id) ? "closed" : ""}" data-sec="${esc(id)}">
      <button class="pane-sec-h" type="button">${I("chevDown", 12)}<span class="grow">${esc(cat.name)}</span>${S.me?.admin ? `<span class="sec-act" role="button" tabindex="0" data-catmenu="${esc(cat.name)}" aria-label="Team options">${I("more", 16)}</span>` : ""}</button><div class="pane-sec-b">`;
    for (const c of cat.items) html += channelRow(c);
    html += `</div></div>`;
  }
  if (!cats.length) html = S.online ? `<div class="empty-note"><b>No channels yet</b>${S.me?.admin ? "Click + to create the first one." : "Ask your admin to add channels."}</div>` : `<div class="sk-list"><span></span><span></span><span></span><span></span></div>`;
  return {
    title: "Channels",
    actions: S.me?.admin ? `<button class="icon-btn" type="button" data-newch aria-label="New channel" title="New channel">${I("plus", 18)}</button>` : "",
    bindActions: (el) => el.querySelector("[data-newch]")?.addEventListener("click", () => editChannel(null)),
    body: html,
    bind: (el) => {
      bindPaneCommon(el);
      el.querySelectorAll("[data-ch]").forEach((r) => {
        const c = () => chById(r.dataset.ch);
        r.addEventListener("click", (e) => { if (e.target.closest(".row-act")) return; openRoom(c()); });
        r.addEventListener("keydown", (e) => { if (e.key === "Enter") openRoom(c()); });
        r.addEventListener("dblclick", () => { const ch = c(); if (ch.kind === "voice") joinRoom(ch); });
        r.addEventListener("contextmenu", (e) => { e.preventDefault(); channelMenu(r, c()); });
        r.querySelector(".row-act")?.addEventListener("click", (e) => { e.stopPropagation(); channelMenu(r, c()); });
      });
      el.querySelectorAll("[data-catmenu]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); categoryMenu(b, b.dataset.catmenu); }));
      el.querySelectorAll("[data-vp]").forEach((b) => {
        const open = () => { if (b.dataset.vp !== S.me.id) setView({ type: "dm", id: b.dataset.vp }); };
        b.addEventListener("click", open);
        b.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
      });
    },
  };
};

function channelRow(c) {
  const isText = c.kind === "text";
  const key = "c:" + c.id, n = S.unread.get(key) || 0;
  const active = (S.view.type === "channel" || S.view.type === "meet" || S.view.type === "break") && S.view.id === c.id;
  const ppl = isText ? [] : [...voiceMembers(c.id)];
  const inIt = S.voice.ch?.id === c.id;
  const showAct = true;
  let html = `<div class="row ${active ? "active" : ""} ${n ? "unread" : ""} ${inIt ? "in-call" : ""}" data-ch="${c.id}" role="button" tabindex="0">
    <span class="r-ico">${chIcon(c, 16)}</span>
    <span class="r-main"><span class="r-name">${esc(c.name)}</span></span>
    ${isMuted(key) ? `<span class="r-mute" title="Muted">${I("bellOff", 14)}</span>` : ""}
    ${!c.special && ppl.length ? `<span class="tag live" title="${ppl.length} in this room">${ppl.length}</span>` : ""}
    ${S.mentions.has(key) ? `<span class="cnt">${n || "@"}</span>` : ""}
    ${showAct ? `<button class="row-act" type="button" aria-label="Channel options">${I("more", 16)}</button>` : ""}</div>`;
  if (ppl.length) {
    html += `<div class="vpeople">` + ppl.map((u) => {
      const m = memberMeta(u);
      let t = "";
      if (c.special && m.since) { const b = breakState(c.special, m.since); t = `<span class="t ${b.cls}" data-since="${m.since}" data-special="${c.special}">${fmtDur(b.el)}</span>`; }
      return `<div class="vp" data-vp="${esc(u)}" role="button" tabindex="0" aria-label="${esc(nameOf(u))}">${avatar(u, 20)}<span class="nm">${esc(nameOf(u))}</span>${m.hand ? `<span class="ic" title="Hand raised">${I("hand", 13)}</span>` : ""}${m.sharing ? `<span class="ic" title="Presenting">${I("share", 13)}</span>` : ""}${m.muted || m.deaf ? `<span class="ic" title="Muted">${I("micOff", 13)}</span>` : ""}${t}</div>`;
    }).join("") + `</div>`;
  }
  return html;
}

function channelMenu(anchor, c) {
  const items = [];
  if (c.kind === "voice") {
    const inIt = S.voice.ch?.id === c.id;
    items.push(inIt ? { label: "Leave", icon: "phoneOff", onClick: () => leaveVoice() } : { label: c.special ? "Start break here" : "Join now", icon: c.special ? (c.special === "dining" ? "coffee" : "sleep") : "phone", onClick: () => joinRoom(c) });
  }
  if (c.kind === "text") items.push({ label: isMuted("c:" + c.id) ? "Turn sounds back on" : "Mute this channel", icon: isMuted("c:" + c.id) ? "bell" : "bellOff", sub: "", onClick: () => toggleMute("c:" + c.id) });
  if (S.me?.admin) {
    if (items.length) items.push({ sep: true });
    items.push({ label: "Edit channel", icon: "pencil", onClick: () => editChannel(c) });
    items.push({ label: "Delete channel", icon: "trash", danger: true, onClick: () => deleteChannel(c) });
  }
  if (items.length) openMenu(anchor, items, { alignRight: true });
}

// muted channels: no sounds and no "everyone" pop-ups, only your own name gets through
const MUTED = new Set(ls.get("mutedKeys", []));
const isMuted = (key) => MUTED.has(key);
function toggleMute(key) {
  MUTED.has(key) ? MUTED.delete(key) : MUTED.add(key);
  ls.set("mutedKeys", [...MUTED]); renderPane();
  toast(MUTED.has(key) ? "Muted. You still hear when someone writes your name." : "Sounds are back on for this channel");
}

// open a channel / voice room / break room in the content area
function openRoom(c) {
  if (!c) return;
  if (c.kind === "text") return setView({ type: "channel", id: c.id });
  if (c.special) return setView({ type: "break", id: c.id });
  setView({ type: "meet", id: c.id });
}

// live break timers in the list (no full re-render)
setInterval(() => {
  const now = Date.now();
  $$("#paneBody .vp .t[data-since]").forEach((t) => {
    const b = breakState(t.dataset.special, +t.dataset.since);
    t.textContent = fmtDur(now - +t.dataset.since);
    t.className = "t " + b.cls;
  });
}, 15000);

// ============================================================
// CHAT / CHANNEL view
// ============================================================
VIEWS.channel = VIEWS.dm = () => openChat(S.view);

// "Kavindu is in Dining · since 12:10 (34 min)" — shown to anyone who opens a chat with them
function statusNoteText(uid) {
  const st = statusOf(uid), n = firstName(uid);
  if (st.k === "break") {
    const where = st.sp === "afk" ? "AFK" : "Dining";
    const t = st.since ? ` since ${fmtTime(st.since)} (${fmtDur(Date.now() - st.since)})` : "";
    return { cls: st.sp || "dining", icon: st.sp === "afk" ? "sleep" : "coffee", text: `${n} is in ${where}${t}. They may reply or answer calls later.` };
  }
  if (st.k === "dnd") return { cls: "dnd", icon: "minusCircle", text: st.label.startsWith("Focusing") ? `${n} is ${st.label[0].toLowerCase()}${st.label.slice(1)}. Your message waits quietly.` : `${n} is on Do not disturb. They won't hear message or call sounds.` };
  if (st.k === "away" || st.k === "brb") return { cls: "away", icon: "away", text: `${n} ${st.k === "brb" ? "will be right back" : "is away"}. They may reply later.` };
  if (st.k === "call") return { cls: "busy", icon: "phone", text: `${n} is ${st.label.toLowerCase()} right now.` };
  if (st.k === "offline") return { cls: "offline", icon: "info", text: `${n} is offline. They'll see your message next time they sign in.` };
  return null;
}
function renderStatusNote(uid) {
  const el = $("#chatNote"); const n = statusNoteText(uid);
  if (!n) { el.classList.add("hidden"); return; }
  el.className = "status-note " + n.cls;
  el.innerHTML = `${I(n.icon, 16)}<span>${esc(n.text)}</span>`;
}

function renderChatHeader() {
  const v = S.view;
  if (!["channel", "dm"].includes(v.type)) return;
  if (v.type === "dm") {
    const st = statusOf(v.id);
    const sub = S.notes.get(v.id)?.now_on || S.presence.get(v.id)?.now || S.profiles.get(v.id)?.designation;
    $("#chatId").innerHTML = `<button type="button" class="who-btn" data-profile="${esc(v.id)}" aria-label="View ${esc(nameOf(v.id))}'s profile">${avatar(v.id, 32, { status: true })}<div class="stack-txt"><span class="ttl">${esc(nameOf(v.id))}</span><span class="sub"><span class="status-txt ${st.k} ${st.sp || ""}">${esc(st.label)}</span>${sub ? `<span class="hsub">${esc(sub)}</span>` : ""}</span></div></button>`;
    renderStatusNote(v.id);
    const inCallWith = S.call && S.call.peers?.includes(v.id);
    $("#chatActions").innerHTML = inCallWith
      ? `<button class="btn" type="button" data-back>${I("phone", 16)}Back to call</button>`
      : `<button class="btn" type="button" data-call aria-label="Audio call">${I("phone", 16)}Call</button>
         <button class="icon-btn" type="button" data-callvideo aria-label="Video call" title="Video call">${I("video", 18)}</button>
         <button class="icon-btn" type="button" data-callshare aria-label="Call and share your screen" title="Call and share your screen">${I("share", 18)}</button>
         <button class="icon-btn" type="button" data-email aria-label="Email ${esc(nameOf(v.id))}" title="Send an email">${I("mail", 18)}</button>`;
    $("#chatActions [data-call]")?.addEventListener("click", () => startCall(v.id));
    $("#chatActions [data-callvideo]")?.addEventListener("click", () => startCall(v.id, { video: true }));
    $("#chatActions [data-callshare]")?.addEventListener("click", () => startCall(v.id, { share: true }));
    $("#chatActions [data-email]")?.addEventListener("click", (e) => emailMenu(e.currentTarget, emailOf(v.id)));
    $("#chatActions [data-back]")?.addEventListener("click", () => setView({ type: "meet", id: S.voice.ch.id }));
  } else {
    $("#chatNote").classList.add("hidden");
    const c = chById(v.id);
    $("#chatId").innerHTML = `<span class="ch-glyph">${I("hash", 18)}</span><div class="stack-txt"><span class="ttl">${esc(c?.name || "")}</span><span class="sub">${esc(c?.topic || c?.category || "")}</span></div>`;
    $("#chatActions").innerHTML = S.me?.admin && c ? `<button class="icon-btn" type="button" data-edit aria-label="Edit channel" title="Edit channel">${I("pencil", 17)}</button>` : "";
    $("#chatActions [data-edit]")?.addEventListener("click", () => editChannel(c));
  }
}

async function openChat(v) {
  const key = keyOf(v), missed = S.unread.get(key) || 0;
  S.unread.delete(key); S.mentions.delete(key);
  renderBadges();
  renderChatHeader();
  swapDraft(key);
  $("#toLatest").classList.remove("show");
  const c = v.type === "channel" ? chById(v.id) : null;
  $("#composer").placeholder = v.type === "dm" ? `Message ${nameOf(v.id)}` : `Post in #${c?.name || ""}`;
  renderTyping();
  if (!S.cache.has(key)) {
    $("#msgs").innerHTML = `<div class="msgs-in"><div class="sk-list" style="padding:20px 0"><span></span><span></span><span></span></div></div>`;
    await loadMessages(v);
  }
  else loadReads(key).then(() => { if (keyOf(S.view) === key) rerenderKey(key); });
  if (keyOf(S.view) === key && ["channel", "dm"].includes(S.view.type)) {
    if (openChat.key !== key || missed) { const other = (S.cache.get(key) || []).filter((m) => m.user_id !== S.me.id); NEWFROM.set(key, missed ? other[Math.max(0, other.length - missed)]?.id : null); }
    openChat.key = key;
    renderMessages($("#msgs"), key, { toBottom: true, view: v }); loadPins(v); if (missed) renderPane(); $("#composer").focus(); markRead(key); }
}

const NEWFROM = new Map();   // key -> id of the first message that was new when I opened the chat
function msgQuery(v) {
  const q = S.sb.from("messages").select("*").order("created_at", { ascending: false });
  return v.type !== "dm" ? q.eq("channel_id", v.id)
    : q.is("channel_id", null).or(`and(user_id.eq.${S.me.id},recipient_id.eq.${v.id}),and(user_id.eq.${v.id},recipient_id.eq.${S.me.id})`);
}
async function loadMessages(v) {
  const key = keyOf(v);
  if (!S.sb) { S.cache.set(key, []); return; }
  const [{ data, error }] = await Promise.all([msgQuery(v).limit(100), loadReads(key)]);
  if (error) toast("Couldn't load messages: " + error.message, { error: true });
  OLD.end.delete(key); if ((data || []).length < 100) OLD.end.add(key);
  S.cache.set(key, (data || []).reverse());
  loadReactions((data || []).map((m) => m.id)).then(() => rerenderKey(key));
}

// ============================================================
// SEEN (read receipts)
//   chat_reads: one row per person per conversation = newest message they've seen.
//   Saved to Supabase (survives restarts) and broadcast on the presence channel (instant).
// ============================================================
const READS = new Map();       // client key ("c:<id>" | "d:<other uid>") -> Map(uid -> ms)
const myReadSent = new Map();  // key -> ms already reported
let readsTable = true;         // false if supabase/v2.5-seen.sql hasn't been run (broadcast still works)
function convOf(key) { return key.startsWith("d:") ? "d:" + [S.me.id, key.slice(2)].sort().join("_") : key; }
function keyOfConv(conv) {
  if (!conv.startsWith("d:")) return conv;
  const ids = conv.slice(2).split("_");
  if (!ids.includes(S.me.id)) return null;
  return "d:" + (ids[0] === S.me.id ? ids[1] : ids[0]);
}
async function loadReads(key) {
  if (!S.sb || !readsTable) return;
  try {
    const { data, error } = await S.sb.from("chat_reads").select("user_id,last_read_at").eq("conv", convOf(key));
    if (error) { if (/chat_reads|does not exist|schema cache/i.test(error.message)) readsTable = false; return; }
    const m = READS.get(key) || new Map();
    (data || []).forEach((r) => { if (r.user_id !== S.me.id) m.set(r.user_id, Math.max(m.get(r.user_id) || 0, Date.parse(r.last_read_at))); });
    READS.set(key, m);
  } catch {}
}
function onRead(r) {
  if (!r?.user_id || r.user_id === S.me?.id || !r.conv) return;
  const key = keyOfConv(r.conv); if (!key) return;
  const at = typeof r.last_read_at === "number" ? r.last_read_at : Date.parse(r.last_read_at);
  const m = READS.get(key) || new Map();
  if ((m.get(r.user_id) || 0) >= at) return;
  m.set(r.user_id, at); READS.set(key, m);
  rerenderKey(key);
}
let readTimer = 0;
/** Tell the others we've seen everything up to the newest message in `key`. */
function markRead(key) {
  if (!key || !S.sb || !document.hasFocus()) return;
  const list = S.cache.get(key); if (!list?.length) return;
  const last = [...list].reverse().find((m) => !m.pending && m.user_id !== S.me.id);
  if (!last) return;
  const at = Date.parse(last.created_at);
  if ((myReadSent.get(key) || 0) >= at) return;
  myReadSent.set(key, at);
  const conv = convOf(key), iso = new Date(at).toISOString();
  S.pres?.send({ type: "broadcast", event: "seen", payload: { user_id: S.me.id, conv, last_read_at: at } }).catch(() => {});
  clearTimeout(readTimer);
  readTimer = setTimeout(() => {
    if (!readsTable) return;
    S.sb.from("chat_reads").upsert({ user_id: S.me.id, conv, last_read_at: iso }, { onConflict: "user_id,conv" })
      .then(({ error }) => { if (error && /chat_reads|does not exist|schema cache/i.test(error.message)) readsTable = false; });
  }, 400);
}
const markVisibleRead = () => visibleKeys().forEach(markRead);
window.addEventListener("focus", () => setTimeout(markVisibleRead, 50));

// tick marks inside my bubbles: sending · sent · seen
const TICK = {
  pending: `<svg class="tick" viewBox="0 0 16 16" width="14" height="14" aria-label="Sending"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 5v3.2l2 1.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  sent: `<svg class="tick" viewBox="0 0 16 16" width="14" height="14" aria-label="Sent"><path d="m3.5 8.5 2.8 2.8 6.2-6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  seen: `<svg class="tick seen" viewBox="0 0 20 16" width="17" height="14" aria-label="Seen"><path d="m1.8 8.6 2.8 2.8 6.2-6.6M8.6 11.2l.4.4 6.2-6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

function myMentionRe() {
  const first = (S.me?.name || "").split(" ")[0];
  return first ? new RegExp(`@(${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|everyone|here)\\b`, "i") : /@(everyone|here)\b/i;
}
function myNameRe() {
  const first = (S.me?.name || "").split(" ")[0];
  return first ? new RegExp(`@${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : /$^/;
}
function formatText(t) {
  let h = esc(t);
  const links = [];
  // [text](https://… or mailto:…) written by the "Insert a link" button
  h = h.replace(/\[([^\]]{1,200})\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_, txt, url) => { links.push(/^mailto:/i.test(url) ? `<a data-mail="${url.slice(7)}">${txt}</a>` : `<a data-href="${url}">${txt}</a>`); return `\u0000${links.length - 1}\u0000`; });
  const keep = (html) => { links.push(html); return `\u0000${links.length - 1}\u0000`; };
  h = h.replace(/(https?:\/\/[^\s<\u0000]+)/g, (u) => keep(`<a data-href="${u}">${u}</a>`));
  h = h.replace(/(^|[\s(])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, (_, pre, mail) => pre + keep(`<a data-mail="${mail}">${mail}</a>`));
  h = h.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
  h = h.replace(/@([A-Za-z][\w.-]*)/g, (m, n) => {
    const l = n.toLowerCase();
    const hit = l === "everyone" || l === "here" || [...S.profiles.values()].some((p) => (p.full_name || prettyName(p.email)).split(" ")[0].toLowerCase() === l);
    return hit ? `<span class="mention">${m}</span>` : m;
  });
  h = h.replace(/\u0000(\d+)\u0000/g, (_, n) => links[+n]);
  return h;
}

/** Render messages for `key` into `box` (main chat or meeting chat panel). */
function renderMessages(box, key, opt = {}) {
  const list = S.cache.get(key) || [];
  const v = opt.view || S.view;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  let html = "";
  if (!opt.compact) {
    if (OLD.end.has(key)) {
      if (v.type === "dm") html += `<div class="welcome" data-k="welcome">${avatar(v.id, 56, { status: true })}<h3>${esc(nameOf(v.id))}</h3><p>Private between the two of you. Nobody else can read this, admins included.</p></div>`;
      else { const c = chById(v.id); html += `<div class="welcome" data-k="welcome"><h3># ${esc(c?.name || "channel")}</h3><p>${esc(c?.topic || "Everyone in the team can read and post here.")}</p></div>`; }
    } else if (list.length) html += `<div class="older" data-k="older"><span class="spin"></span></div>`;
  } else if (!list.length) html += `<div class="empty-note" data-k="empty">No messages yet. Messages sent here stay in ${v.type === "dm" ? "your chat with " + esc(nameOf(v.id)) : "the channel"} after the meeting.</div>`;
  const re = myMentionRe();
  const key2 = key;
  const reads = READS.get(key2) || new Map();
  const isDm = v.type === "dm";
  const otherRead = isDm ? (reads.get(v.id) || 0) : 0;
  const readersOf = (m) => { const t = Date.parse(m.created_at); return [...reads.entries()].filter(([u, at]) => u !== m.user_id && at >= t).map(([u]) => u); };
  const groupBreak = (a, b) => !a || !b || a.user_id !== b.user_id || !sameDay(a.created_at, b.created_at) || new Date(b.created_at) - new Date(a.created_at) > 5 * 60 * 1000;
  // newest message of mine (DM "Seen / Sent" line) and newest message overall (channel "Seen by")
  const lastMine = [...list].reverse().find((m) => m.user_id === S.me.id);
  const lastAny = list[list.length - 1];
  let prev = null;
  list.forEach((m, idx) => {
    if (!prev || !sameDay(prev.created_at, m.created_at)) { html += `<div class="day" data-k="day-${esc(new Date(m.created_at).toDateString())}"><span>${esc(dayLabel(m.created_at))}</span></div>`; prev = null; }
    if (!opt.compact && NEWFROM.get(key) === m.id) { html += `<div class="day newline" data-k="newline"><span>New</span></div>`; prev = null; }
    const poll = pollHtml(m), quote = quoteHtml(m);
    const first = groupBreak(prev, m) || !!quote;
    const mine = m.user_id === S.me.id;
    const mentioned = !mine && re.test(m.content);
    const at = `<time datetime="${esc(m.created_at)}" title="${esc(new Date(m.created_at).toLocaleString())}">${esc(fmtTime(m.created_at))}</time>`;
    const atts = attachmentsHtml(m);
    const flags = `${m.pinned_at ? `<span class="fl" title="Pinned">${I("pin", 13)}</span>` : ""}${SV.map.has(String(m.id)) ? `<span class="fl" title="Saved for later">${I("bookmark", 13)}</span>` : ""}`;
    html += `<div class="m ${first ? "first" : ""} ${mine ? "me" : ""} ${mentioned ? "mentioned" : ""} ${m.pending ? "pending" : ""} ${isJumbo(m.content) ? "jumbo" : ""}" data-id="${esc(m.id)}" data-k="m-${esc(m._k || m.id)}">
      <span class="gutter">${first ? `<button type="button" class="who-btn" data-profile="${esc(m.user_id)}" aria-label="View ${esc(nameOf(m.user_id))}'s profile">${avatar(m.user_id, 32)}</button>` : at}</span>
      <div class="body">${quote}${first ? `<div class="meta"><b class="who-link" data-profile="${esc(m.user_id)}">${esc(nameOf(m.user_id))}</b>${at}${flags}</div>` : ""}${m.content ? `<div class="bubble">${formatText(m.content)}${m.edited_at ? ` <span class="edited" title="${esc(new Date(m.edited_at).toLocaleString())}">(edited)</span>` : ""}${first ? "" : flags}</div>` : ""}${poll}${atts}${reactionsHtml(m)}</div>
      ${m.pending ? "" : `<div class="acts">${["👍", "✅", "👀"].map((e) => `<button type="button" class="em" data-react="${e}" aria-label="React ${e}">${e}</button>`).join("")}<button type="button" data-moreact aria-label="Another reaction" title="Another reaction">${I("smile", 16)}</button><button type="button" data-reply aria-label="Reply" title="Reply">${I("reply", 16)}</button><button type="button" data-mm aria-label="More" title="More">${I("more", 16)}</button></div>`}</div>`;
    // receipts line
    if (!opt.compact && isDm && m === lastMine && !m.pending) {
      const seen = otherRead >= Date.parse(m.created_at);
      html += `<div class="rcpt ${seen ? "seen" : ""}" data-k="rcpt">${seen ? TICK.seen : TICK.sent}<span>${seen ? "Seen" : isOnline(v.id) ? "Delivered" : "Sent"}</span></div>`;
    } else if (!opt.compact && !isDm && m === lastAny && !m.pending) {
      const who = readersOf(m).filter((u) => u !== S.me.id);
      if (who.length) html += `<div class="rcpt" data-k="rcpt"><span class="rc-stack">${who.slice(0, 5).map((u) => avatar(u, 16)).join("")}</span><span>Seen by ${esc(who.length === 1 ? firstName(who[0]) : who.length === 2 ? `${firstName(who[0])} and ${firstName(who[1])}` : `${firstName(who[0])} and ${who.length - 1} others`)}</span></div>`;
    }
    prev = m;
  });
  patchMessages(box, key, html);
  if (opt.toBottom || nearBottom) box.scrollTop = box.scrollHeight;
  hydrateAttachments(box, opt.toBottom || nearBottom);
}

// 1-3 emoji and nothing else are shown large, without a bubble
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\s){1,24}$/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
function isJumbo(t) {
  t = String(t || "").trim();
  return !!t && t.length <= 40 && EMOJI_ONLY.test(t) && [...graphemes.segment(t)].filter((s) => s.segment.trim()).length <= 3;
}

/**
 * Update only what changed. Rebuilding the whole list on every event reloaded photos and
 * cut the entrance of a sent message short as soon as the server confirmed it.
 * Every child carries data-k; a sent message keeps its key when "pending" becomes "saved".
 */
function patchMessages(box, key, html) {
  let root = box._tsKey === key ? box.querySelector(":scope > .msgs-in[data-live]") : null;
  const fresh = !!root;
  if (!root) { box.innerHTML = `<div class="msgs-in" data-live></div>`; root = box.firstElementChild; box._tsKey = key; }
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const old = new Map([...root.children].map((el) => [el.dataset.k, el]));
  const added = [];
  let at = root.firstElementChild;
  for (const n of [...tpl.content.children]) {
    const h = n.outerHTML.replace(/ speaking/g, "");
    let el = old.get(n.dataset.k);
    if (el) {
      old.delete(n.dataset.k);
      if (el._h !== h) { el.innerHTML = n.innerHTML; if (n.dataset.id) el.dataset.id = n.dataset.id; el._h = h; }
      if (el.className !== n.className) el.className = n.className;
    } else { el = n; el._h = h; if (el.classList.contains("m")) added.push(el); }
    if (el === at) at = at.nextElementSibling;
    else root.insertBefore(el, at);
  }
  old.forEach((el) => el.remove());
  if (fresh && added.length <= 3) added.forEach((el) => el.classList.add("new")); // ui.js animates these
}

async function onMsgsClick(e) {
  const im = e.target.closest("[data-img]");
  if (im) { openLightbox(im); return; }
  const dl = e.target.closest("[data-dl]");
  if (dl) { downloadAttachment(dl.dataset.dl, dl.dataset.name); return; }
  const pf = e.target.closest("[data-profile]");
  if (pf) { openProfile(pf.dataset.profile); return; }
  const mail = e.target.closest("a[data-mail]");
  if (mail) { e.preventDefault(); emailMenu(mail, mail.dataset.mail); return; }
  const a = e.target.closest("a[data-href]");
  if (a) { e.preventDefault(); dg.openExternal?.(a.dataset.href); return; }
  const row = e.target.closest(".m[data-id]");
  const j = e.target.closest("[data-jump]");
  if (j) { if (S.view.type !== "meet") jumpTo(S.view, j.dataset.jump); return; }
  const m = row && findMsg(row.dataset.id); if (!m) return;
  const hit = (a) => e.target.closest(`[data-${a}]`);
  let b;
  if ((b = hit("react"))) react(m.id, b.dataset.react);
  else if ((b = hit("rx"))) react(m.id, b.dataset.rx);
  else if ((b = hit("vote"))) react(m.id, "poll:" + b.dataset.vote);
  else if (hit("reply")) startReply(m);
  else if ((b = hit("moreact"))) TSPicker.pick(b, (em) => react(m.id, em));
  else if ((b = hit("mm"))) msgMenu(b, m);
}
// right-click a message for its menu (selected text keeps the normal copy menu)
function onMsgsMenu(e) {
  const row = e.target.closest(".m[data-id]"), m = row && findMsg(row.dataset.id);
  if (!m || m.pending || String(getSelection()).trim() || e.target.closest("a,img")) return;
  e.preventDefault(); msgMenu({ getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0), contains: () => false, classList: row.classList, isConnected: true }, m);
}
$("#msgs").addEventListener("contextmenu", onMsgsMenu);
$("#mmsgs").addEventListener("contextmenu", onMsgsMenu);
$("#msgs").addEventListener("click", onMsgsClick);
$("#mmsgs").addEventListener("click", onMsgsClick);

// which message key is visible right now (main chat or meeting chat panel)
function visibleKeys() {
  const ks = [];
  if (["channel", "dm"].includes(S.view.type)) ks.push(keyOf(S.view));
  const mk = meetChatKey();
  if (mk && S.view.type === "meet" && !$("#msChat").classList.contains("hidden") && !$("#meetSide").classList.contains("hidden")) ks.push(mk);
  return ks;
}
function rerenderKey(key) {
  if (["channel", "dm"].includes(S.view.type) && keyOf(S.view) === key) renderMessages($("#msgs"), key);
  if (S.view.type === "meet" && meetChatKey() === key) renderMeetChat();
}

let lastChannelDing = 0, lastPop = 0;
function onMessage(m) {
  const key = msgKey(m);
  const list = S.cache.get(key);
  if (list) {
    if (list.some((x) => x.id === m.id)) return;
    const pend = list.findIndex((x) => x.pending && x.user_id === m.user_id && x.content === m.content);
    if (pend >= 0) { m._k = list[pend]._k; list.splice(pend, 1, m); } else list.push(m);
  }
  if (!m.channel_id) { const other = m.user_id === S.me.id ? m.recipient_id : m.user_id; S.recent.set(other, m); }
  rerenderKey(key);
  if (m.user_id === S.me.id) { if (S.section === "chat") renderPane(); return; }
  clearTyping(key, m.user_id);
  const viewing = visibleKeys().includes(key) && document.hasFocus();
  if (viewing) {
    markRead(key);   // they're looking at it → tell the sender "Seen"
    if (Date.now() - lastPop > 1200) { lastPop = Date.now(); TSSound.play("receive"); }
  } else {
    S.unread.set(key, (S.unread.get(key) || 0) + 1);
    const isDm = !m.channel_id;
    const c = m.channel_id ? chById(m.channel_id) : null;
    const named = !isDm && myNameRe().test(m.content);
    const everyone = !isDm && !named && !isMuted(key) && (/@(everyone|here)\b/i.test(m.content) || /announce/i.test(c?.name || ""));
    const kind = isDm ? "dm" : named ? "mention" : everyone ? "everyone" : "message";
    const target = isDm ? { type: "dm", id: m.user_id } : (c?.kind === "voice" ? { type: c.special ? "break" : "meet", id: c.id } : { type: "channel", id: m.channel_id });
    if (kind !== "message") {
      S.mentions.add(key);
      TSSound.play(kind); // each kind has its own sound: dm · mention · everyone
      const title = isDm ? nameOf(m.user_id) : named ? `${nameOf(m.user_id)} mentioned you in ${c?.name || "a channel"}` : `${nameOf(m.user_id)} posted in ${c?.name || "a channel"}`;
      pushActivity({ kind: isDm ? "dm" : "mention", uid: m.user_id, title, text: msgPreview(m).slice(0, 140), view: target, msg: m.id });
      if (!quiet()) try {
        const n = new Notification(isDm ? nameOf(m.user_id) : `${nameOf(m.user_id)} · ${c?.name || "channel"}`, { icon: "../assets/logo-128.png", body: msgPreview(m).slice(0, 140), silent: true });
        n.onclick = () => { dg.focusWindow?.(); jumpTo(target, m.id); };
      } catch {}
    } else if (!isMuted(key) && Date.now() - lastChannelDing > 8000 && (S.voice.ch?.id === m.channel_id || document.hasFocus())) {
      lastChannelDing = Date.now();
      TSSound.play("message");
    }
  }
  renderPane(); renderBadges();
}
/** Edited, pinned or unpinned somewhere else. */
function onMessageUpdate(m) {
  const key = msgKey(m), list = S.cache.get(key), i = list ? list.findIndex((x) => x.id === m.id) : -1;
  if (i >= 0) { m._k = list[i]._k; list[i] = m; rerenderKey(key); }
  const pins = PINS.get(key);
  if (pins) { const k = pins.findIndex((x) => x.id === m.id); if (k >= 0) pins.splice(k, 1); if (m.pinned_at) pins.unshift(m); }
  if (!m.channel_id) { const o = key.slice(2); if (S.recent.get(o)?.id === m.id) { S.recent.set(o, m); renderPane(); } }
  if (["channel", "dm"].includes(S.view.type) && keyOf(S.view) === key) renderPins();
}
function removeMessage(id) {
  PINS.forEach((l) => { const i = l.findIndex((x) => x.id === id); if (i >= 0) l.splice(i, 1); });
  S.cache.forEach((list, key) => {
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) { list.splice(i, 1); rerenderKey(key); }
  });
  renderPins();
}

/** target: {type:'channel'|'dm', id} */
async function sendMessage(target, ta) {
  if (CX.edit) return saveEdit(ta);
  const text = ta.value.trim();
  const tray = trayFor(ta);
  const pend = tray ? tray.items : [];
  if ((!text && !pend.length) || !S.sb) return;
  if (tray?.busy) return;
  const key = keyOf(target);
  let attachments = [];
  if (pend.length) {
    try { attachments = await uploadAll(tray, target); }
    catch (err) { toast(err.message || "Upload failed", { error: true }); return; }
  }
  const here = () => ta.id !== "composer" || draftKey === key;       // they may have opened another chat while a file went up
  const reply = CX.reply;
  if (here()) { ta.value = ""; autoGrow(ta); clearCx(ta); ta.closest(".composer").querySelector(".send:not(.att)")?.classList.remove("ready"); }
  if (ta.id === "composer") { DR.delete(key); keepDraft(); }
  const row = { user_id: S.me.id, content: text.slice(0, 4000) };
  if (attachments.length) row.attachments = attachments;
  if (reply) row.reply_to = reply.id;
  if (target.type === "dm") row.recipient_id = target.id; else row.channel_id = target.id;
  const tmp = { ...row, id: "tmp" + Date.now(), created_at: new Date().toISOString(), channel_id: row.channel_id || null, recipient_id: row.recipient_id || null, pending: true };
  tmp._k = tmp.id; // stays the same after the server gives it a real id
  if (!S.cache.has(key)) await loadMessages(target);
  const list = S.cache.get(key); list.push(tmp);
  rerenderKey(key);
  TSSound.play("sent");
  const { data, error } = await S.sb.from("messages").insert(row).select().single();
  const i = list.indexOf(tmp);
  if (error) {
    if (i >= 0) list.splice(i, 1); rerenderKey(key);
    if (here() && !ta.value) { ta.value = text; autoGrow(ta); if (reply) startReply(reply); } else if (ta.id === "composer" && !here()) DR.set(key, { text });
    toast(/reply_to/.test(error.message) ? "Replies aren't switched on yet. " + SETUP : /attachments|content_or_files/.test(error.message) ? "Files aren't set up yet — ask your admin to run supabase/v2.3-files.sql." : "Message not sent: " + error.message, { error: true });
    return;
  }
  if (tray) clearTray(tray);
  data._k = tmp._k;
  if (i >= 0) { if (list.some((x) => x !== tmp && x.id === data.id)) list.splice(i, 1); else list.splice(i, 1, data); }
  if (target.type === "dm") S.recent.set(target.id, data);
  rerenderKey(key);
  if (S.section === "chat") renderPane();
}
function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 200) + "px"; }
function wireComposer(ta, btn, getTarget) {
  ta.addEventListener("input", () => { autoGrow(ta); btn.classList.toggle("ready", !!ta.value.trim() || !!trayFor(ta)?.items.length); sendTyping(getTarget()); });
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); const t = getTarget(); if (t) sendMessage(t, ta); } });
  btn.addEventListener("click", () => { const t = getTarget(); if (t) sendMessage(t, ta); });
}
wireComposer($("#composer"), $("#sendBtn"), () => (["channel", "dm"].includes(S.view.type) ? S.view : null));

// window resized or the message box grew: someone reading the latest message keeps seeing it
{
  const box = $("#msgs"); let atEnd = true, h = box.clientHeight;
  box.addEventListener("scroll", () => { if (box.clientHeight === h) atEnd = box.scrollHeight - box.scrollTop - h < 60; }, { passive: true });
  new ResizeObserver(() => { if (atEnd) box.scrollTop = box.scrollHeight; h = box.clientHeight; }).observe(box);
}

// typing indicator
let lastTyping = 0;
function sendTyping(target) {
  if (!target || !S.pres || Date.now() - lastTyping < 2500) return;
  lastTyping = Date.now();
  const t = target.type === "dm" ? "d:" + target.id : "c:" + target.id;
  S.pres.send({ type: "broadcast", event: "typing", payload: { uid: S.me.id, target: t } }).catch(() => {});
}
function onTyping({ uid, target }) {
  if (!uid || uid === S.me.id) return;
  let key = target;
  if (target.startsWith("d:")) { if (target !== "d:" + S.me.id) return; key = "d:" + uid; }
  const m = S.typing.get(key) || new Map(); m.set(uid, Date.now() + 4000); S.typing.set(key, m);
  renderTyping(); setTimeout(renderTyping, 4100);
}
function clearTyping(key, uid) { S.typing.get(key)?.delete(uid); renderTyping(); }
function renderTyping() {
  const el = $("#typing");
  if (!["channel", "dm"].includes(S.view.type)) return;
  const m = S.typing.get(keyOf(S.view));
  const who = m ? [...m.entries()].filter(([, t]) => t > Date.now()).map(([u]) => firstName(u)) : [];
  el.innerHTML = who.length ? `<span class="dots"><i></i><i></i><i></i></span><span><b>${esc(who.slice(0, 3).join(", "))}</b> ${who.length > 1 ? "are" : "is"} typing…</span>` : "";
}
