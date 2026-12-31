// ============================================================
// Around the chat: reactions, polls, replies, edits, pins, saved messages and
// reminders, drafts, @mention suggestions, message search, older messages,
// and the Windows taskbar badge / call buttons.
// ============================================================

// ---------- reactions + poll votes ----------
const RX = new Map();                       // message id -> Map(emoji -> Set(uid))
const QUICK = ["👍", "✅", "👀", "❤️", "😂", "🎉"];
let rxReady = true;
async function loadReactions(ids) {
  ids = ids.filter((x) => typeof x === "number" || /^\d+$/.test(x));
  if (!rxReady || !ids.length || !S.sb) return;
  const { data, error } = await S.sb.from("message_reactions").select("message_id,user_id,emoji").in("message_id", ids);
  if (error) { if (missingTable(error)) rxReady = false; return; }
  ids.forEach((i) => RX.delete(String(i)));
  (data || []).forEach((r) => rxSet(r, true));
}
function rxSet(r, on) {
  const id = String(r.message_id); let m = RX.get(id);
  if (!m) { if (!on) return false; RX.set(id, m = new Map()); }
  let s = m.get(r.emoji); if (!s) { if (!on) return false; m.set(r.emoji, s = new Set()); }
  if (s.has(r.user_id) === on) return false;
  on ? s.add(r.user_id) : s.delete(r.user_id);
  if (!s.size) m.delete(r.emoji);
  return true;
}
function onReaction(r, on) {
  if (!r?.message_id || !rxSet(r, on)) return;
  const m = findMsg(r.message_id); if (!m) return;
  rerenderKey(msgKey(m));
  if (on && m.user_id === S.me.id && r.user_id !== S.me.id && !r.emoji.startsWith("poll:"))
    pushActivity({ kind: "react", uid: r.user_id, title: `${firstName(r.user_id)} reacted ${r.emoji}`, text: msgPreview(m).slice(0, 120), view: viewOfMsg(m), msg: m.id });
}
async function react(id, emoji) {
  const m = findMsg(id); if (!m) return;
  const uid = S.me.id, on = !RX.get(String(id))?.get(emoji)?.has(uid);
  const one = emoji.startsWith("poll:") && on ? [...(RX.get(String(id)) || new Map()).entries()].filter(([e, s]) => e.startsWith("poll:") && s.has(uid)).map(([e]) => e) : [];
  const flip = (e, v) => rxSet({ message_id: id, user_id: uid, emoji: e }, v);
  one.forEach((e) => flip(e, false)); flip(emoji, on); rerenderKey(msgKey(m));       // shown at once
  const T = () => S.sb.from("message_reactions");
  const res = await Promise.all([...one.map((e) => T().delete().eq("message_id", id).eq("user_id", uid).eq("emoji", e)),
    on ? T().insert({ message_id: id, user_id: uid, emoji }) : T().delete().eq("message_id", id).eq("user_id", uid).eq("emoji", emoji)]);
  const bad = res.find((r) => r.error && r.error.code !== "23505");
  if (bad) { flip(emoji, !on); one.forEach((e) => flip(e, true)); rerenderKey(msgKey(m)); toast(niceError(bad.error), { error: true, ms: 5000 }); }
}
function reactionsHtml(m) {
  const r = [...(RX.get(String(m.id)) || new Map()).entries()].filter(([e]) => !e.startsWith("poll:"));
  return r.length ? `<div class="rx">${r.map(([e, s]) => `<button type="button" class="${s.has(S.me.id) ? "on" : ""}" data-rx="${esc(e)}" title="${esc([...s].map((u) => (u === S.me.id ? "You" : nameOf(u))).join(", "))}"><span>${esc(e)}</span>${s.size}</button>`).join("")}</div>` : "";
}
function pollHtml(m) {
  const p = (m.attachments || []).find((a) => a.poll); if (!p) return "";
  const rx = RX.get(String(m.id)) || new Map(), votes = p.options.map((_, i) => rx.get("poll:" + i) || new Set());
  const total = new Set(votes.flatMap((v) => [...v])).size;
  return `<div class="poll">${p.options.map((o, i) => { const n = votes[i].size, mine = votes[i].has(S.me.id); return `<button type="button" class="${mine ? "on" : ""}" data-vote="${i}" aria-pressed="${mine}" title="${esc([...votes[i]].map(nameOf).join(", "))}"><i style="transform:scaleX(${total ? n / total : 0})"></i><span>${esc(o)}</span><b>${n || ""}</b></button>`; }).join("")}<small>${total ? `${total} ${total === 1 ? "vote" : "votes"}` : "No votes yet"}</small></div>`;
}
function newPoll(target) {
  if (!target) return;
  openModal({
    title: "New poll",
    body: `<div class="field"><label for="plQ">Question</label><input class="inp" id="plQ" maxlength="300" autofocus placeholder="Which cover should we use?"><span class="err" id="plE" role="alert"></span></div>
      <div class="field"><label>Choices</label>${[0, 1, 2, 3, 4].map((i) => `<input class="inp" data-opt maxlength="80" aria-label="Choice ${i + 1}" placeholder="${i < 2 ? "" : "(Optional)"}" style="margin-bottom:6px">`).join("")}<span class="help">Everyone sees who voted for what.</span></div>`,
    actions: [{ label: "Cancel" }, { label: "Post poll", kind: "primary", onClick: async (_c, m) => {
      const q = $("#plQ").value.trim(), options = [...m.querySelectorAll("[data-opt]")].map((x) => x.value.trim()).filter(Boolean);
      if (!q || options.length < 2) { $("#plE").textContent = q ? "Add at least two choices." : "Write the question first."; return false; }
      const { error } = await S.sb.from("messages").insert({ user_id: S.me.id, content: q, attachments: [{ poll: true, options }], ...(target.type === "dm" ? { recipient_id: target.id } : { channel_id: target.id }) });
      if (error) { $("#plE").textContent = niceError(error); return false; }
    } }],
  });
}
$$("[data-poll]").forEach((b) => b.addEventListener("click", () => newPoll(S.view.type === "meet" ? meetChatTarget() : S.view)));

// ---------- message menu: reply, edit, pin, save, remind, task ----------
const viewOfMsg = (m) => (m.channel_id ? { type: chById(m.channel_id)?.kind === "voice" ? (chById(m.channel_id).special ? "break" : "meet") : "channel", id: m.channel_id } : { type: "dm", id: m.user_id === S.me.id ? m.recipient_id : m.user_id });
function msgMenu(anchor, m) {
  const mine = m.user_id === S.me.id, saved = SV.map.has(String(m.id));
  openMenu(anchor, [
    { label: "Reply", icon: "reply", onClick: () => startReply(m) },
    ...(mine && m.content && !(m.attachments || []).some((a) => a.poll) ? [{ label: "Edit", icon: "pencil", onClick: () => startEdit(m) }] : []),
    ...(m.content ? [{ label: "Copy text", icon: "copy", onClick: () => { navigator.clipboard?.writeText(m.content); toast("Copied"); } }] : []),
    { sep: true },
    { label: saved ? "Remove from saved" : "Save for later", icon: "bookmark", onClick: () => saveMsg(m, !saved) },
    { label: "Remind me about this", icon: "clock", onClick: () => setTimeout(() => remindMenu(anchor, m), 0) },
    { label: "Make a task", icon: "tasks", onClick: () => editTask({ title: (m.content || msgPreview(m)).split("\n")[0].slice(0, 200), notes: m.content.length > 120 ? m.content : "", message_id: m.id }) },
    { label: m.pinned_at ? "Unpin" : "Pin to this chat", icon: "pin", onClick: () => pinMsg(m, !m.pinned_at) },
    ...(mine || (S.me.admin && m.channel_id) ? [{ sep: true }, { label: "Delete", icon: "trash", danger: true, onClick: () => deleteMsg(m.id) }] : []),
  ], { alignRight: true });
}
async function deleteMsg(id) {
  if (!(await confirmModal("Delete this message?", "It's removed for everyone in the conversation.", "Delete", true))) return;
  const { error } = await S.sb.from("messages").delete().eq("id", id);
  if (error) toast("Couldn't delete: " + niceError(error), { error: true }); else removeMessage(id);
}
async function pinMsg(m, on) {
  const { error } = await S.sb.rpc("pin_message", { mid: m.id, pin: on });
  if (error) return toast(niceError(error), { error: true, ms: 5000 });
  m.pinned_at = on ? new Date().toISOString() : null; rerenderKey(msgKey(m)); renderPins(); toast(on ? "Pinned for everyone here" : "Unpinned");
}
/** The strip under the chat header with the newest pinned message. */
const PINS = new Map();
async function loadPins(v) {
  const key = keyOf(v); if (!S.sb || PINS.has(key)) return renderPins();
  let q = S.sb.from("messages").select("*").not("pinned_at", "is", null).order("pinned_at", { ascending: false }).limit(20);
  q = v.type !== "dm" ? q.eq("channel_id", v.id) : q.is("channel_id", null).or(`and(user_id.eq.${S.me.id},recipient_id.eq.${v.id}),and(user_id.eq.${v.id},recipient_id.eq.${S.me.id})`);
  const { data, error } = await q;
  PINS.set(key, error ? [] : data || []); renderPins();
}
function renderPins() {
  const box = $("#pinBar"); if (!box) return;
  const v = S.view; if (!["channel", "dm"].includes(v.type)) return;
  const key = keyOf(v), seen = new Map();
  (PINS.get(key) || []).forEach((m) => seen.set(String(m.id), m));
  (S.cache.get(key) || []).forEach((m) => { if (m.pinned_at) seen.set(String(m.id), m); else seen.delete(String(m.id)); });
  const list = [...seen.values()].sort((a, b) => (a.pinned_at < b.pinned_at ? 1 : -1));
  box.classList.toggle("hidden", !list.length);
  if (!list.length) return paint(box, "");
  const m = list[0];
  paint(box, `${I("pin", 15)}<button type="button" class="pin-m" data-j><b>${esc(m.user_id === S.me.id ? "You" : firstName(m.user_id))}</b> ${esc(msgPreview(m).slice(0, 160))}</button>${list.length > 1 ? `<button type="button" class="lnk" data-all>${list.length} pinned</button>` : ""}`, (el) => {
    el.querySelector("[data-j]").addEventListener("click", () => jumpTo(v, m.id));
    el.querySelector("[data-all]")?.addEventListener("click", (e) => openMenu(e.currentTarget, list.map((x) => ({ iconHtml: avatar(x.user_id, 20), label: msgPreview(x).slice(0, 60), onClick: () => jumpTo(v, x.id) })), { alignRight: true }));
  });
}

// ---------- reply / edit bar above the composer ----------
const CX = { reply: null, edit: null };
const cxBar = (ta) => ta.closest(".composer").querySelector(".cx-bar");
function startReply(m) { CX.edit = null; CX.reply = m; const ta = S.view.type === "meet" ? $("#mcomposer") : $("#composer"); paintCx(ta); ta.focus(); }
function startEdit(m) { CX.reply = null; CX.edit = m; const ta = S.view.type === "meet" ? $("#mcomposer") : $("#composer"); ta.value = m.content; ta.dispatchEvent(new Event("input")); paintCx(ta); ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }
function clearCx(ta, wipe) { if (CX.edit && wipe) { ta.value = ""; autoGrow(ta); ta.closest(".composer").querySelector(".send:not(.att)").classList.remove("ready"); } CX.reply = CX.edit = null; paintCx(ta); }
function paintCx(ta) {
  const bar = cxBar(ta), m = CX.edit || CX.reply; if (!bar) return;
  bar.classList.toggle("hidden", !m);
  if (!m) return;
  bar.innerHTML = `${I(CX.edit ? "pencil" : "reply", 14)}<span>${CX.edit ? "Editing your message" : `Replying to <b>${esc(m.user_id === S.me.id ? "yourself" : nameOf(m.user_id))}</b> ${esc(msgPreview(m).slice(0, 90))}`}</span><button type="button" class="icon-btn" aria-label="Cancel">${I("close", 14)}</button>`;
  bar.querySelector("button").addEventListener("click", () => { clearCx(ta, true); ta.focus(); });
}
async function saveEdit(ta) {
  const m = CX.edit, text = ta.value.trim();
  if (!text) return deleteMsg(m.id);
  const old = m.content; clearCx(ta, true);
  if (text === old) return;
  const list = S.cache.get(msgKey(m)) || [], cur = list.find((x) => x.id === m.id) || m;
  cur.content = text; const was = cur.edited_at; cur.edited_at = new Date().toISOString(); rerenderKey(msgKey(m));
  const { error } = await S.sb.rpc("edit_message", { mid: m.id, body: text });
  if (error) { cur.content = old; cur.edited_at = was; rerenderKey(msgKey(m)); toast(niceError(error), { error: true, ms: 5000 }); }
}
function quoteHtml(m) {
  if (!m.reply_to) return "";
  const q = findMsg(m.reply_to) || QUOTES.get(String(m.reply_to));
  if (q === undefined || q === null) fetchQuote(m.reply_to, msgKey(m));
  return `<button type="button" class="quote" data-jump="${esc(m.reply_to)}">${q && q.id ? `<b>${esc(q.user_id === S.me.id ? "You" : firstName(q.user_id))}</b> ${esc(msgPreview(q).slice(0, 140))}` : q === false ? "Message was deleted" : "…"}</button>`;
}
const QUOTES = new Map(), asked = new Set();
async function fetchQuote(id, key) {
  id = String(id); if (asked.has(id) || !S.sb) return; asked.add(id);
  const { data, error } = await S.sb.from("messages").select("*").eq("id", id).limit(1);
  if (error) { asked.delete(id); return; }
  QUOTES.set(id, data?.[0] || false); rerenderKey(key);
}

// ---------- saved + reminders ----------
const SV = { map: new Map(), msgs: new Map() };
async function loadSaved() {
  const { data, error } = await S.sb.from("saved_messages").select("message_id,remind_at,created_at");
  if (!error) SV.map = new Map((data || []).map((r) => [String(r.message_id), r]));
}
async function saveMsg(m, on, remind = null) {
  const id = String(m.id), T = S.sb.from("saved_messages");
  const { error } = on ? await T.upsert({ user_id: S.me.id, message_id: m.id, remind_at: remind }, { onConflict: "user_id,message_id" }) : await T.delete().eq("user_id", S.me.id).eq("message_id", m.id);
  if (error) return toast(niceError(error), { error: true, ms: 5000 });
  on ? SV.map.set(id, { message_id: m.id, remind_at: remind, created_at: SV.map.get(id)?.created_at || new Date().toISOString() }) : SV.map.delete(id);
  SV.msgs.set(id, m); rerenderKey(msgKey(m)); if (S.view.type === "saved") VIEWS.saved();
  toast(remind ? `I'll remind you ${sameDay(remind, Date.now()) ? "at " + fmtTime(remind) : shortDay(remind).toLowerCase() + " at " + fmtTime(remind)}` : on ? "Saved for later" : "Removed from saved");
}
function remindMenu(anchor, m) {
  const at = (h, add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); d.setHours(h, 0, 0, 0); return d; };
  const list = [["In 20 minutes", new Date(Date.now() + 20 * 60000)], ["In 1 hour", new Date(Date.now() + 36e5)], ["In 3 hours", new Date(Date.now() + 3 * 36e5)], ["Tomorrow morning", at(9, 1)]];
  const pos = anchor.isConnected ? anchor : document.querySelector(`#msgs .m[data-id="${CSS.escape(String(m.id))}"] .bubble`) || $("#composer");
  openMenu(pos, list.map(([label, d]) => ({ label, icon: "clock", sub: fmtTime(d), onClick: () => saveMsg(m, true, d.toISOString()) })), { alignRight: true });
}
async function savedDue() {
  for (const r of SV.map.values()) {
    if (!r.remind_at || Date.parse(r.remind_at) > Date.now()) continue;
    r.remind_at = null;
    S.sb.from("saved_messages").update({ remind_at: null }).eq("user_id", S.me.id).eq("message_id", r.message_id).then(() => {});
    const m = await msgById(r.message_id); if (!m) continue;
    const v = viewOfMsg(m), text = msgPreview(m).slice(0, 120);
    TSSound.play("mention");
    toast("Reminder: " + text, { ms: 12000, action: "Open", onAction: () => jumpTo(v, m.id) });
    notify("Reminder", text, v);
    pushActivity({ kind: "remind", title: "Reminder", text, view: v, msg: m.id });
  }
}
async function msgById(id) {
  const hit = findMsg(id) || SV.msgs.get(String(id)); if (hit) return hit;
  const { data } = await S.sb.from("messages").select("*").eq("id", id).limit(1);
  if (data?.[0]) SV.msgs.set(String(id), data[0]);
  return data?.[0] || null;
}
VIEWS.saved = async () => {
  const el = $("#v-saved");
  if (!el.firstElementChild) el.innerHTML = `<div class="page"><div class="tks"><header class="td-head"><div><h1>Saved messages</h1><p>Only you can see this list.</p></div></header><div id="svList"></div></div></div>`;
  const ids = [...SV.map.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((r) => r.message_id);
  const msgs = (await Promise.all(ids.map(msgById))).filter(Boolean);
  paint($("#svList"), msgs.length ? msgs.map((m) => { const r = SV.map.get(String(m.id)); return `<div class="li" data-sv="${m.id}">${avatar(m.user_id, 32)}<button type="button" class="li-main" data-go><b>${esc(nameOf(m.user_id))}</b><small>${esc(msgPreview(m).slice(0, 200))}</small></button>${r?.remind_at ? `<span class="tk-d">${esc(sameDay(r.remind_at, Date.now()) ? fmtTime(r.remind_at) : shortDay(r.remind_at))}</span>` : ""}<button class="icon-btn" type="button" data-un aria-label="Remove" title="Remove">${I("close", 16)}</button></div>`; }).join("")
    : `<p class="quiet">${WK.ready ? "Nothing saved. Point at a message, open its menu and choose Save for later." : SETUP}</p>`, (b) => b.querySelectorAll("[data-sv]").forEach((r) => {
    const m = msgs.find((x) => String(x.id) === r.dataset.sv);
    r.querySelector("[data-go]").addEventListener("click", () => jumpTo(viewOfMsg(m), m.id));
    r.querySelector("[data-un]").addEventListener("click", () => saveMsg(m, false));
  }));
};

// ---------- jump to a message, older messages ----------
async function jumpTo(v, id) {
  if (!["channel", "dm"].includes(v.type)) return setView(v);
  const key = keyOf(v);
  if (S.view.type !== v.type || String(S.view.id) !== String(v.id)) setView(v);
  for (let i = 0; i < 40 && !S.cache.has(key); i++) await new Promise((r) => setTimeout(r, 100));
  for (let i = 0; i < 12 && !S.cache.get(key)?.some((m) => String(m.id) === String(id)); i++) if (!(await loadOlder(v))) break;
  await new Promise((r) => requestAnimationFrame(r));
  const el = $("#msgs").querySelector(`.m[data-id="${CSS.escape(String(id))}"]`);
  if (!el) return toast("That message isn't there any more.");
  el.scrollIntoView({ block: "center" });
 
  el.animate([{ backgroundColor: "var(--brand-soft)" }, { backgroundColor: "var(--brand-soft)", offset: 0.5 }, {}], { duration: 1800, easing: "ease-out" });
}
const OLD = { busy: false, end: new Set() };
/** 100 more messages above the ones on screen. Returns false when there are none. */
async function loadOlder(v) {
  const key = keyOf(v), list = S.cache.get(key);
  if (OLD.busy || !list?.length || OLD.end.has(key) || !S.sb) return false;
  OLD.busy = true;
  try {
    const first = list.find((m) => !m.pending); if (!first) return false;
    const { data, error } = await msgQuery(v).lt("created_at", first.created_at).limit(100);
    if (error) return false;
    if ((data || []).length < 100) OLD.end.add(key);
    const have = new Set(list.map((m) => m.id)), older = (data || []).filter((m) => !have.has(m.id)).reverse();
    if (!older.length || S.cache.get(key) !== list) return false;
    await loadReactions(older.map((m) => m.id));
    list.unshift(...older);
    const box = $("#msgs");
    if (["channel", "dm"].includes(S.view.type) && keyOf(S.view) === key) { const h = box.scrollHeight, t = box.scrollTop; renderMessages(box, key, { view: v, keep: true }); box.scrollTop = t + box.scrollHeight - h; }
    return true;
  } finally { OLD.busy = false; }
}
$("#msgs").addEventListener("scroll", () => { const b = $("#msgs"); if (b.scrollTop < 300 && b.scrollHeight > b.clientHeight && ["channel", "dm"].includes(S.view.type)) loadOlder(S.view); $("#toLatest").classList.toggle("show", b.scrollHeight - b.scrollTop - b.clientHeight > 700); }, { passive: true });
$("#toLatest").addEventListener("click", () => { const b = $("#msgs"); b.scrollTo({ top: b.scrollHeight, behavior: b.scrollHeight - b.scrollTop > 6000 ? "auto" : "smooth" }); });

// ---------- drafts: what you typed stays with the person you typed it to ----------
const DR = new Map(Object.entries(ls.get("drafts", {})));
let draftKey = null;
function keepDraft() {
  const ta = $("#composer"), t = trayFor(ta); if (!draftKey || CX.edit) return;
  const files = t?.items.length && !t.busy ? [...t.items] : null;
  ta.value.trim() || files ? DR.set(draftKey, { text: ta.value, files }) : DR.delete(draftKey);
  ls.set("drafts", Object.fromEntries([...DR].filter(([, d]) => (d.text || d).length).map(([k, d]) => [k, { text: d.text }])));
}
function swapDraft(key) {
  if (key === draftKey) return;
  const ta = $("#composer"), t = trayFor(ta);
  keepDraft(); clearCx(ta, true);
  draftKey = key; const d = DR.get(key);
  ta.value = d?.text || ""; if (t && !t.busy) { t.items = d?.files ? [...d.files] : []; renderTray(t); }
  autoGrow(ta); $("#sendBtn").classList.toggle("ready", !!ta.value.trim() || !!t?.items.length);
}
$("#composer").addEventListener("input", () => { clearTimeout(keepDraft.t); keepDraft.t = setTimeout(keepDraft, 500); });

// ---------- @mention suggestions ----------
[$("#composer"), $("#mcomposer")].forEach((ta) => {
  const box = document.createElement("div"); box.className = "at-box hidden"; box.setAttribute("role", "listbox"); document.body.appendChild(box);
  let items = [], sel = 0, from = -1;
  const hide = () => { box.classList.add("hidden"); items = []; };
  const draw = () => {
    box.innerHTML = items.map((x, i) => `<button type="button" role="option" aria-selected="${i === sel}" class="${i === sel ? "on" : ""}" data-i="${i}">${x.uid ? avatar(x.uid, 24, { status: true }) : `<span class="li-ico">${I("team", 14)}</span>`}<span>${esc(x.label)}</span><small>${esc(x.sub)}</small></button>`).join("");
    box.classList.remove("hidden");
    const r = ta.closest(".composer").getBoundingClientRect(); box.style.left = r.left + "px"; box.style.width = Math.min(340, r.width) + "px"; box.style.bottom = innerHeight - r.top + 6 + "px";
  };
  const pick = (x) => { const v = ta.value, end = ta.selectionStart; ta.value = v.slice(0, from) + "@" + x.ins + " " + v.slice(end); ta.selectionStart = ta.selectionEnd = from + x.ins.length + 2; hide(); ta.dispatchEvent(new Event("input")); ta.focus(); };
  ta.addEventListener("input", () => {
    const m = ta.value.slice(0, ta.selectionStart).match(/(?:^|\s)@([\w]*)$/);
    const t = S.view.type === "meet" ? meetChatTarget() : S.view;
    if (!m || t?.type === "dm") return hide();
    from = ta.selectionStart - m[1].length - 1; const q = m[1].toLowerCase();
    items = [...[...S.profiles.values()].filter((p) => p.id !== S.me.id && p.is_active !== false && nameOf(p.id).toLowerCase().split(" ").some((w) => w.startsWith(q))).map((p) => ({ uid: p.id, label: nameOf(p.id), sub: p.designation || "", ins: firstName(p.id) })),
      ...[["everyone", "Everyone in the channel"], ["here", "People online now"]].filter(([k]) => k.startsWith(q)).map(([k, s]) => ({ label: k, sub: s, ins: k }))].slice(0, 7);
    sel = 0; items.length ? draw() : hide();
  });
  ta.addEventListener("keydown", (e) => {
    if (items.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; draw(); }
      else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); pick(items[sel]); }
      else if (e.key === "Escape") { e.stopPropagation(); hide(); }
    } else if (e.key === "ArrowUp" && !ta.value) {
      const k = S.view.type === "meet" ? meetChatKey() : keyOf(S.view), last = [...(S.cache.get(k) || [])].reverse().find((x) => x.user_id === S.me.id && x.content && !x.pending && !(x.attachments || []).some((a) => a.poll));
      if (last) { e.preventDefault(); startEdit(last); }
    } else if (e.key === "Escape" && (CX.reply || CX.edit)) { e.stopPropagation(); clearCx(ta, true); }
  }, true);
  ta.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== ta) hide(); }, 150));
  box.addEventListener("mousedown", (e) => { const b = e.target.closest("[data-i]"); if (b) { e.preventDefault(); pick(items[+b.dataset.i]); } });
});

// ---------- message search (inside Ctrl+K) ----------
let msSeq = 0, msTimer = 0;
function searchMessages(q, done) {
  clearTimeout(msTimer); const seq = ++msSeq;
  if (!S.sb || q.length < 2) return;
  msTimer = setTimeout(async () => {
    const { data } = await S.sb.from("messages").select("*").ilike("content", `%${q.replace(/[%_\\]/g, "\\$&")}%`).order("created_at", { ascending: false }).limit(12);
    if (seq === msSeq) done((data || []).map((m) => { const v = viewOfMsg(m); return { label: m.content.replace(/\s+/g, " ").slice(0, 120), sub: `${v.type === "dm" ? firstName(v.id) : "#" + (chById(m.channel_id)?.name || "")}, ${shortWhen(m.created_at)}`, icon: avatar(m.user_id, 24), go: () => jumpTo(v, m.id), msg: true }; }));
  }, 220);
}

// ---------- Windows taskbar ----------
{
  const png = (w, draw) => { const c = document.createElement("canvas"); c.width = c.height = w; draw(c.getContext("2d")); return c.toDataURL("image/png"); };
  let last = -1, lastCall = "";
  window.paintTaskbar = (n) => {
    if (n === last) return; last = n;
    document.title = n ? `(${n}) Team Space` : "Team Space";
    dg.setBadge?.({ count: n, icon: n ? png(32, (g) => { g.fillStyle = "#d13438"; g.beginPath(); g.arc(16, 16, 16, 0, 7); g.fill(); g.fillStyle = "#fff"; g.font = `600 ${n > 9 ? 17 : 21}px "Segoe UI"`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(n > 99 ? "99" : n, 16, 17.5); }) : null });
  };
  const glyph = (paths) => png(32, (g) => { g.scale(32 / 24, 32 / 24); g.strokeStyle = "#fff"; g.lineWidth = 2; g.lineCap = g.lineJoin = "round"; paths.forEach((d) => g.stroke(new Path2D(d))); });
  const MIC = ["M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z", "M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"];
  window.paintCallButtons = () => {
    const ch = S.voice.ch, muted = S.muted || S.deaf, sig = ch ? `${muted}|${ch.special}` : "";
    if (sig === lastCall) return; lastCall = sig;
    dg.setCallButtons?.(ch ? { on: true, muted, special: ch.special || null, micIcon: glyph(muted ? [...MIC, "M3 3l18 18"] : MIC), leaveIcon: glyph(["M4 15c4-5 12-5 16 0l-3 2-2-2v-2a10 10 0 0 0-6 0v2l-2 2z"]) } : { on: false });
  };
  dg.onCommand?.(({ cmd, value }) => {
    if (cmd === "go") go(value);
    else if (cmd === "status") setManualStatus(value);
    else if (cmd === "mute" && S.voice.ch) setMuted(!(S.muted || S.deaf));
    else if (cmd === "leave" && S.voice.ch) leaveVoice();
    else if (cmd === "wake") { resync("wake"); afterSleep(); }
  });
}
