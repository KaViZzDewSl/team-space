// ============================================================
// Team Space — meetings, 1:1 calls, break rooms, screen share
// ============================================================

// ---------- helpers ----------
const inRoom = (id) => !!id && S.voice.ch?.id === id;
function meetChatKey() {
  const ch = S.voice.ch;
  if (!ch) return null;
  if (ch.kind === "call") return S.call?.peers?.[0] ? "d:" + S.call.peers[0] : null;
  return "c:" + ch.id;
}
const meetChatTarget = () => {
  const k = meetChatKey(); if (!k) return null;
  return k.startsWith("d:") ? { type: "dm", id: k.slice(2) } : { type: "channel", id: k.slice(2) };
};

// ============================================================
// JOIN / LEAVE
// ============================================================
/** Join a channel room from the UI (meeting or break). */
function joinRoom(c) {
  if (!c) return;
  if (c.special) setView({ type: "break", id: c.id }); else setView({ type: "meet", id: c.id });
  return joinVoice(c);
}

let joinSeq = 0;          // a newer join or a hang-up makes an unfinished join give up
let closing = null;       // the last leave() still saying goodbye
async function joinVoice(ch, opt = {}) {
  if (!S.sb) return toast("Voice is offline right now.", { error: true });
  if (S.voice.ch?.id === ch.id) return;
  const switching = !!S.voice.ch;
  if (switching) leaveVoice({ switching: true });
  stopPreview();
  const seq = ++joinSeq;
  S.voice.connecting = true;
  S.voice.ch = ch; S.voice.since = Date.now(); S.voice.hand = false; S.voice.headsUp = false;
  S.voice.cams = new Map(); S.voice.myCam = null;
  // Every call starts with the microphone on, unless you switched it off on the Join page just now.
  // A mute or "deafen" left over from an earlier call used to leave people silent without knowing.
  if (ch.special) S.muted = true;                       // breaks start muted; unmute to chat
  else if (!opt.prejoin) S.muted = false;
  S.deaf = false;
  Health.reset();
  rerender();

  // the microphone and the call channel open at the same time
  let mic = null;
  const micReady = TSAudio.acquire().then((m) => {
    if (seq !== joinSeq) { m.release(); return null; }
    mic = m; S.voice.mic = m; m.onLost = micLost;
    return m.stream;
  }, (e) => { if (seq === joinSeq) micFailed(e); return null; });      // you still hear the others; it keeps trying

  const client = new window.TSVoice(S.sb, S.me, {
    onPeers: (list) => { S.voice.peers = list; onVoicePeers(list); if (S.view.type === "meet") renderStage(); },
    onSpeaking: (uid, on) => { on ? S.voice.speaking.add(uid) : S.voice.speaking.delete(uid); paintSpeaking(uid, on); },
    onShare: (uid, stream) => {
      const had = S.voice.shares.has(uid);
      if (stream) { S.voice.shares.set(uid, stream); if (!had) { TSSound.play("shareOn"); S.voice.focusShare = uid; } }
      else if (had) { S.voice.shares.delete(uid); TSSound.play("shareOff"); if (S.voice.focusShare === uid) S.voice.focusShare = null; }
      if (S.view.type === "meet") renderStage();
      renderMini();
    },
    onCam: (uid, stream) => { stream ? S.voice.cams.set(uid, stream) : S.voice.cams.delete(uid); if (S.view.type === "meet") renderStage(); },
    onRepair: (text) => Health.note(text),
    onLocalShareEnded: () => { S.voice.myShare = null; TSSound.play("shareOff"); trackPresence(); refreshCallUi(); },
    onBye: (uid) => { if (S.voice.ch?.kind === "call") endIfAlone(uid); },
    expected: () => [...voiceMembers(ch.id)],
  });
  S.voice.client = client;
  client.muted = S.muted; client.deaf = S.deaf;
  client.setVolume(TSAudio.settings.volume);
  client.setSink(TSAudio.settings.output);
  try {
    if (closing) await closing;                       // re-joining the same room needs the old channel gone
    if (seq !== joinSeq) return;
    const ok = await client.join(ch.id, micReady);
    if (!ok || seq !== joinSeq) return;
    client.setMuted(S.muted); client.setDeaf(S.deaf);
    if (ch.special) TSSound.play("breakIn");
    else if (switching && ch.kind !== "call") TSSound.play("switch");
    else if (ch.kind !== "call") TSSound.play("meetJoin");     // calls play this when the other side is heard
    dg.setVoiceState?.({ id: ch.id, name: ch.kind === "call" ? "Call: " + ch.name : ch.name, special: ch.special || null, call: ch.kind === "call" });
    if (opt.cam) startCam();
    if (opt.share) setTimeout(() => { if (seq === joinSeq) pickScreen(); }, 150);
  } catch (e) {
    if (seq !== joinSeq) return;
    toast("Couldn't connect. Check your internet and try again.", { error: true });
    console.warn("[voice]", e);
    joinSeq++;                                        // a microphone that opens late is released
    mic?.release();
    S.voice.ch = null; S.voice.client = null; S.voice.mic = null; S.voice.since = null;
    if (S.call && S.call.room === ch.id) { [...S.call.invited].forEach((u) => sendCall(u, "cancel", ch.id)); finishCall("failed"); }
  } finally {
    if (seq === joinSeq || !S.voice.ch) S.voice.connecting = false;
    trackPresence();
    rerender();
  }
}

async function leaveVoice(opt = {}) {
  if (!S.voice.ch) return;
  const ch = S.voice.ch;
  const client = S.voice.client, mic = S.voice.mic;
  joinSeq++;
  S.voice.connecting = false;
  S.voice.ch = null; S.voice.client = null; S.voice.mic = null; S.voice.since = null; S.voice.peers = [];
  S.voice.speaking.clear(); S.voice.shares.clear(); S.voice.myShare = null; S.voice.hand = false; S.voice.focusShare = null;
  clearTimeout(goneTimer); clearTimeout(noAudioTimer);
  mic?.release();
  S.voice.cams?.clear(); S.voice.myCam?.getTracks().forEach((t) => t.stop()); S.voice.myCam = null; Health.reset();
  if (ch.kind === "call" && S.call && S.call.room === ch.id) {
    const st = S.call.connectedAt || S.call.dir === "in" ? "answered" : "cancelled";
    [...(S.call.invited || [])].forEach((u) => sendCall(u, "cancel", S.call.room));
    finishCall(st);
  }
  S.muted = false; S.deaf = false;
  if (!opt.switching) {
    TSSound.play(ch.kind === "call" ? "callEnd" : ch.special ? "switch" : "meetLeave");
    dg.setVoiceState?.(null);
    trackPresence();
    if (ch.special) loadTodayStats();
  }
  rerender();
  // the screen changes now; saying goodbye to the others finishes in the background
  const done = closing = (client?.leave() || Promise.resolve()).catch(() => {}).then(() => { if (closing === done) closing = null; });
  if (opt.wait) await done;
}

function setMuted(b) {
  S.muted = !!b; if (!b && S.deaf) S.deaf = false;
  S.voice.client?.setMuted(S.muted); S.voice.client?.setDeaf(S.deaf);
  if (S.voice.ch) TSSound.play(S.muted ? "mute" : "unmute");
  trackPresence(); refreshCallUi();
}
function setDeaf(b) {
  S.deaf = !!b;
  S.voice.client?.setDeaf(S.deaf);
  trackPresence(); refreshCallUi();
}
function toggleHand() {
  if (!S.voice.ch) return;
  S.voice.hand = !S.voice.hand;
  if (S.voice.hand) TSSound.play("hand");
  trackPresence(); refreshCallUi();
}
function refreshCallUi() {
  if (S.view.type === "meet") { renderMeetControls(); renderStage(); }
  if (S.view.type === "break") renderView();
  renderMini(); renderPane();
}

// someone entered / left the room I'm in (from presence)
function onPersonJoinedRoom(u) {
  if (S.call && S.voice.ch?.kind === "call") callAnswered(u);
}
function callAnswered(u) {
  const c = S.call; if (!c) return;
  TSSound.stop("ringback");
  if (!c.peers.includes(u)) c.peers.push(u);
  c.invited?.delete(u);
  if (c.state === "connected") return;
  c.state = "connected";
  onVoicePeers(S.voice.peers);
  if (S.view.type === "meet") renderView();
}
// The clock starts when you can actually hear each other, not when someone pressed Accept.
let noAudioTimer = 0, goneTimer = 0;
function onVoicePeers(list) {
  const c = S.call; if (!c || S.voice.ch?.id !== c.room) return;
  if (list.some((p) => p.state === "connected")) {
    clearTimeout(noAudioTimer); noAudioTimer = 0;
    if (!c.connectedAt) { c.connectedAt = Date.now(); TSSound.stop("ringback"); TSSound.play("meetJoin"); if (c.state !== "connected") callAnswered(list[0].uid); tickTimers(); }
  } else if (c.state === "connected" && !c.connectedAt && !noAudioTimer) {
    noAudioTimer = setTimeout(() => {
      noAudioTimer = 0;
      if (S.call === c && !c.connectedAt) toast("Still no audio. One of you is on a network that blocks calls. Try another Wi-Fi or a phone hotspot.", { error: true, ms: 8000 });
    }, 15000);
  }
}
function onPersonLeftRoom(u) {
  const c = S.voice.client; if (!c) return;
  // Their connection to the server blinked but we still hear each other → wait and see.
  if (c.peers.get(u)?.state === "connected") {
    const room = S.voice.ch.id;
    setTimeout(() => {
      if (S.voice.ch?.id !== room || voiceMembers(room).has(u) || c.peers.get(u)?.state === "connected") return;
      c.drop(u); if (S.voice.ch.kind === "call") endIfAlone(u);
    }, 12000);
    return;
  }
  c.drop(u);
  if (S.voice.ch.kind === "call") endIfAlone(u);
}
function endIfAlone(u) {
  const c = S.call; if (!c || c.state !== "connected") return;
  if (S.voice.client?.peers.size || c.invited?.size) return;
  // someone else may still be connecting: give them a moment before closing the call
  const others = [...voiceMembers(c.room)].filter((x) => x !== S.me.id && x !== u);
  const end = () => { if (S.call === c && !S.voice.client?.peers.size) { toast(`${firstName(u)} left the call`); leaveVoice(); } };
  clearTimeout(goneTimer);
  if (others.length) goneTimer = setTimeout(end, 5000); else end();
}

// ============================================================
// MEETING VIEW (pre-join or stage)
// ============================================================
let lastPrejoin = null;
VIEWS.meet = () => {
  const id = S.view.id;
  const joined = inRoom(id);
  $("#prejoin").classList.toggle("hidden", joined);
  $("#stageWrap").classList.toggle("hidden", !joined);
  if (!joined && S.view.id !== lastPrejoin) { lastPrejoin = S.view.id; S.muted = !!S.voice.ch && S.muted; pjCamOn = false; }
  if (joined) { lastPrejoin = null; stopPreview(); renderMeetHeader(); renderMeetControls(); renderStage(); renderMeetSide(); }
  else renderPrejoin(chById(id));
};

function roomTitle() {
  const ch = S.voice.ch; if (!ch) return "";
  if (ch.kind === "call") {
    const ps = S.call?.peers || [];
    return ps.length > 1 ? ps.map(firstName).join(", ") : nameOf(ps[0]);
  }
  return ch.name;
}
function renderMeetHeader() {
  const ch = S.voice.ch; if (!ch) return;
  $("#meetIco").innerHTML = chIcon(ch, 16);
  $("#meetTitle").textContent = roomTitle();
  tickTimers();
}
function callElapsed() {
  if (S.call && S.voice.ch?.kind === "call") return S.call.connectedAt ? Date.now() - S.call.connectedAt : null;
  return S.voice.since ? Date.now() - S.voice.since : null;
}

function renderMeetControls() {
  const ch = S.voice.ch; if (!ch) return;
  const side = ls.get("meetSide", null);
  const sideOpen = !$("#meetSide").classList.contains("hidden");
  const micOff = S.muted || S.deaf;
  const sharing = !!S.voice.myShare;
  const pressed = document.activeElement?.closest?.("#meetCtrls") ? document.activeElement.id : null;
  const b = (id, icon, label, cls = "", aria) => `<button class="mc ${cls}" type="button" id="${id}" aria-label="${esc(aria || label)}" title="${esc(aria || label)}">${I(icon, 20)}<span>${esc(label)}</span></button>`;
  const html =
    b("mcPeople", "users", "People", sideOpen && side === "people" ? "on" : "") +
    b("mcChat", "chat", "Chat", sideOpen && side === "chat" ? "on" : "") +
    b("mcHand", "hand", S.voice.hand ? "Lower" : "Raise", S.voice.hand ? "raised" : "", S.voice.hand ? "Lower your hand (Ctrl+Shift+K)" : "Raise your hand (Ctrl+Shift+K)") +
    b("mcMore", "more", "More") +
    `<span class="mc-sep" aria-hidden="true"></span>` +
    b("mcMic", micOff ? "micOff" : "mic", micOff ? "Unmute" : "Mic", micOff ? "off" : "", (micOff ? "Unmute" : "Mute") + " (Ctrl+Shift+M)") +
    b("mcCam", S.voice.myCam ? "video" : "videoOff", "Camera", S.voice.myCam ? "on" : "", (S.voice.myCam ? "Turn camera off" : "Turn camera on") + " (Ctrl+Shift+O)") +
    b("mcShare", sharing ? "shareStop" : "share", sharing ? "Stop" : "Share", sharing ? "share-active" : "", sharing ? "Stop sharing" : "Share your screen (Ctrl+Shift+E)") +
    `<button class="mc leave" type="button" id="mcLeave" aria-label="Leave (Ctrl+Shift+H)" title="Leave (Ctrl+Shift+H)">${I("phoneOff", 18)}Leave</button>`;
  if ($("#meetCtrls")._html === html) return;
  $("#meetCtrls").innerHTML = $("#meetCtrls")._html = html;
  if (pressed) document.getElementById(pressed)?.focus({ preventScroll: true });
  $("#mcPeople").onclick = () => toggleSide("people");
  $("#mcChat").onclick = () => toggleSide("chat");
  $("#mcHand").onclick = toggleHand;
  $("#mcMic").onclick = () => setMuted(!(S.muted || S.deaf));
  $("#mcCam").onclick = toggleCam;
  $("#mcShare").onclick = () => (S.voice.myShare ? stopShare() : pickScreen());
  $("#mcLeave").onclick = () => leaveVoice();
  $("#mcMore").onclick = (e) => moreMenu(e.currentTarget);
}
function moreMenu(anchor) {
  const mode = TSAudio.settings.mode;
  const focus = ls.get("meetFocus", false);
  openMenu(anchor, [
    ...Object.entries(TSAudio.MODES).map(([k, m]) => ({ label: m.label, icon: k === "isolation" ? "wave" : k === "hifi" ? "headphones" : "mic", checked: mode === k, onClick: () => { TSAudio.save({ mode: k }); applyAudioSettings(["mode"]); toast(`Noise suppression: ${m.label}`); } })),
    { sep: true },
    { label: S.deaf ? "Undeafen" : "Deafen (hear nobody)", icon: S.deaf ? "headphones" : "headOff", onClick: () => setDeaf(!S.deaf) },
    { label: focus ? "Show the channel list" : "Hide the channel list", icon: "sidebar", onClick: () => { ls.set("meetFocus", !focus); setView(S.view); } },
    { label: "Fix my sound", icon: "reload", onClick: fixSound },
    { label: "Device settings", icon: "sliders", onClick: () => openSettings("devices") },
  ], { alignRight: true });
}

function toggleSide(which) {
  const side = $("#meetSide");
  const open = !side.classList.contains("hidden");
  if (open && ls.get("meetSide") === which) side.classList.add("hidden");
  else { side.classList.remove("hidden"); ls.set("meetSide", which); }
  renderMeetSide(); renderMeetControls();
}
function renderMeetSide() {
  const side = $("#meetSide");
  if (side.classList.contains("hidden")) return;
  const which = ls.get("meetSide", "people");
  $$("#meetSide [data-side]").forEach((b) => { b.classList.toggle("on", b.dataset.side === which); b.setAttribute("aria-selected", b.dataset.side === which); });
  $("#msPeople").classList.toggle("hidden", which !== "people");
  $("#msChat").classList.toggle("hidden", which !== "chat");
  if (which === "people") renderMeetPeople(); else renderMeetChat(true);
}
$$("#meetSide [data-side]").forEach((b) => b.addEventListener("click", () => { ls.set("meetSide", b.dataset.side); renderMeetSide(); renderMeetControls(); }));
$("#msClose").addEventListener("click", () => { $("#meetSide").classList.add("hidden"); renderMeetControls(); });

function renderMeetPeople() {
  const ch = S.voice.ch; if (!ch) return;
  const ppl = [...voiceMembers(ch.id)];
  const invited = S.call?.invited ? [...S.call.invited] : [];
  $("#msPeople").innerHTML = `${ch.kind === "call" ? `<button class="btn" type="button" id="addPeople" style="width:100%;margin-bottom:8px">${I("userPlus", 16)}Add people</button>` : ""}
    <div class="pane-sec-h" style="padding-left:8px">In this ${ch.kind === "call" ? "call" : "meeting"} (${ppl.length})</div>
    ${ppl.map((u) => { const m = memberMeta(u); return `<div class="row">${avatar(u, 32, { status: true })}<span class="r-main"><span class="r-name">${esc(nameOf(u))}${u === S.me.id ? " (You)" : ""}</span><span class="r-sub">${m.sharing ? "Presenting" : m.hand ? "Hand raised" : u === S.me.id ? "" : esc(peerStateLabel(u))}</span></span>${m.hand ? `<span class="r-ico" style="color:var(--yellow)">${I("hand", 16)}</span>` : ""}<span class="r-ico">${I(m.muted || m.deaf ? "micOff" : "mic", 16)}</span></div>`; }).join("")}
    ${invited.length ? `<div class="pane-sec-h" style="padding-left:8px;margin-top:8px">Ringing</div>${invited.map((u) => `<div class="row">${avatar(u, 32)}<span class="r-main"><span class="r-name">${esc(nameOf(u))}</span><span class="r-sub">Calling…</span></span></div>`).join("")}` : ""}`;
  $("#addPeople")?.addEventListener("click", addPeopleToCall);
}
function peerStateLabel(u) {
  const p = S.voice.peers.find((x) => x.uid === u);
  return !p ? "Connecting…" : p.state === "connected" ? "" : p.state === "reconnecting" ? "Reconnecting…" : "Connecting…";
}
function renderMeetChat(scroll) {
  const key = meetChatKey(); const t = meetChatTarget();
  if (!key || $("#msChat").classList.contains("hidden") || $("#meetSide").classList.contains("hidden")) return;
  S.unread.delete(key); S.mentions.delete(key);
  if (!S.cache.has(key)) { $("#mmsgs").innerHTML = `<div class="sk-list"><span></span><span></span></div>`; loadMessages(t).then(() => renderMeetChat(true)); return; }
  renderMessages($("#mmsgs"), key, { compact: true, toBottom: scroll, view: t });
}
wireComposer($("#mcomposer"), $("#msend"), meetChatTarget);

// ---------- stage ----------
const videoEls = new Map(); // uid -> <video>
function videoFor(uid, stream) {
  let v = videoEls.get(uid);
  if (!v) { v = document.createElement("video"); v.autoplay = true; v.playsInline = true; v.muted = true; videoEls.set(uid, v); }
  if (v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
  return v;
}
function tileHtml(u, size) {
  const m = memberMeta(u);
  const st = u === S.me.id ? "" : peerStateLabel(u);
  const special = S.voice.ch?.special;
  const brk = special && m.since ? `<span class="t-break mono" data-since="${m.since}">${fmtDur(Date.now() - m.since)}</span>` : "";
  const cam = camOf(u);
  return `<div class="tile ${cam ? "has-cam " + (u === S.me.id ? "me " : "") : ""}${S.voice.speaking.has(u) ? "speaking" : ""}" data-tile="${esc(u)}">
    ${avatar(u, size)}
    ${m.hand ? `<span class="t-hand" title="Hand raised">${I("hand", 15)}</span>` : ""}
    ${st ? `<span class="t-state">${esc(st)}</span>` : brk}
    <span class="t-name">${m.muted || m.deaf ? `<span class="mic-off">${I("micOff", 13)}</span>` : ""}<span>${esc(nameOf(u))}${u === S.me.id ? " (You)" : ""}</span></span></div>`;
}
const camOf = (u) => (u === S.me.id ? S.voice.myCam : S.voice.cams?.get(u)) || null;
/** Puts each camera picture into its tile. The same <video> is moved, never rebuilt, so it doesn't blink. */
function attachCams() {
  $$("#stage .tile.has-cam").forEach((t) => {
    const u = t.dataset.tile, st = camOf(u); if (!st) return;
    const v = videoFor("cam:" + u, st);
    if (v.parentElement !== t) t.prepend(v);
    if (v.paused) v.play().catch(() => {});
  });
  videoEls.forEach((v, k) => { if (k.startsWith("cam:") && !camOf(k.slice(4))) { v.srcObject = null; v.remove(); videoEls.delete(k); } });
}
function renderStage() { drawStage(); attachCams(); }
function drawStage() {
  const ch = S.voice.ch; const box = $("#stage");
  if (!ch || S.view.type !== "meet" || S.view.id !== ch.id) return;
  const ppl = [...voiceMembers(ch.id)];
  const others = ppl.filter((u) => u !== S.me.id);
  const sharers = [...S.voice.shares.keys()].filter((u) => S.voice.shares.get(u));
  // Repaint only when something on the stage changed: rebuilding it made a shared screen blink.
  const same = (h) => { const sig = h.replace(/ speaking/g, "").replace(/(data-since="\d+">)[^<]*/g, "$1"); if (box._sig === sig && box.firstElementChild) return true; box._sig = sig; return false; };
  const side = () => { if (!$("#meetSide").classList.contains("hidden") && ls.get("meetSide", "people") === "people") renderMeetPeople(); };
  let html = "";
  if (S.voice.myShare) html += `<div class="self-share">${I("share", 16)}<span>You're presenting your screen</span><button type="button" id="stopShareBtn">Stop presenting</button></div>`;

  if (sharers.length) {
    const focus = sharers.includes(S.voice.focusShare) ? S.voice.focusShare : sharers[0];
    // Watching this screen full screen → don't rebuild it (that would drop out of full screen).
    const fs = document.fullscreenElement;
    if (fs && fs.id === "shareBox" && fs.dataset.uid === focus) return;
    html += `<div class="share-main">
      ${sharers.length > 1 ? `<div class="share-tabs">${sharers.map((u) => `<button type="button" class="${u === focus ? "on" : ""}" data-focus="${esc(u)}">${esc(firstName(u))}'s screen</button>`).join("")}</div>` : ""}
      <div class="share-box" id="shareBox" data-uid="${esc(focus)}"><span class="share-label">${I("share", 14)}${esc(nameOf(focus))} is presenting</span>
        <button type="button" class="share-fs" id="shareFs" title="Full screen (F) — Esc to exit" aria-label="Watch full screen">${I("expand", 16)}<span>Full screen</span></button></div></div>
      <div class="strip">${ppl.map((u) => tileHtml(u, 40)).join("")}</div>`;
    if (same(html)) { videoFor(focus, S.voice.shares.get(focus)); return side(); }
    box.innerHTML = html;
    $("#shareBox").prepend(videoFor(focus, S.voice.shares.get(focus)));
    $("#shareFs").addEventListener("click", toggleShareFullscreen);
    $("#shareBox").addEventListener("dblclick", toggleShareFullscreen);
    box.querySelectorAll("[data-focus]").forEach((b) => b.addEventListener("click", () => { S.voice.focusShare = b.dataset.focus; renderStage(); }));
  } else if (!others.length) {
    const c = S.call;
    if (ch.kind === "call" && c && c.state === "ringing") {
      const u = c.peers[0];
      html += `<div class="meet-alone"><span class="ringing-pulse">${avatar(u, 96)}</span><h2>Calling ${esc(nameOf(u))}…</h2><p>Ringing</p></div>`;
    } else {
      html += `<div class="meet-alone">${avatar(S.me.id, 96)}<h2>${ch.kind === "call" ? "Connecting…" : "You're the only one here"}</h2><p>${ch.kind === "call" ? "" : "Others in your team can see you in this room and join any time."}</p></div>`;
    }
    if (same(html)) return side();
    box.innerHTML = html;
  } else {
    const n = ppl.length;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const size = n <= 2 ? 96 : n <= 4 ? 72 : 56;
    html += `<div class="grid" style="--cols:${cols}">${ppl.map((u) => tileHtml(u, size)).join("")}</div>`;
    if (same(html)) return side();
    box.innerHTML = html;
  }
  $("#stopShareBtn")?.addEventListener("click", stopShare);
  side();
}
function paintSpeaking(uid, on) {
  $$(`[data-av="${CSS.escape(uid)}"]`).forEach((el) => el.classList.toggle("speaking", on));
  $$(`[data-tile="${CSS.escape(uid)}"]`).forEach((el) => el.classList.toggle("speaking", on));
}

// ---------- pre-join ----------
let preview = null, previewRaf = 0;
let previewSeq = 0;     // leaving while the mic is still opening must not leave it on
function stopPreview() { stopPjCam(); stopMeter(); }
function stopMeter() { previewSeq++; cancelAnimationFrame(previewRaf); if (preview) { preview.release(); preview = null; } }
async function startPreview() {
  stopMeter();
  const seq = previewSeq;
  try {
    const mic = await TSAudio.acquire();
    if (seq !== previewSeq) { mic.release(); return; }
    preview = mic;
    const loop = () => { const bar = $("#pjMeter i"); if (!bar || !preview) return; bar.style.width = (S.muted ? 0 : preview.level() * 100) + "%"; previewRaf = requestAnimationFrame(loop); };
    loop();
  } catch { if (seq !== previewSeq) return; const n = $("#pjMicNote"); if (n) n.textContent = "No microphone found. You can still join and listen."; }
}
let lastDevices = { inputs: [], outputs: [] };
function renderPrejoin(c) {
  if (!c) return;
  const ppl = [...voiceMembers(c.id)];
  const other = S.voice.ch && S.voice.ch.id !== c.id ? S.voice.ch : null;
  // show the page at once; Windows can take a second to list the devices
  const { inputs, outputs } = lastDevices;
  const s = TSAudio.settings;
  const opt = (list, sel) => [`<option value="default">System default</option>`, ...list.filter((d) => d.id !== "default" && d.id !== "communications").map((d) => `<option value="${esc(d.id)}" ${sel === d.id ? "selected" : ""}>${esc(d.label)}</option>`)].join("");
  $("#prejoin").innerHTML = `<div class="pj-in">
    <div class="pj-head"><span class="ch-glyph">${chIcon(c, 20)}</span>
      <div><h1>${esc(c.name)}</h1><p>${esc(c.category)}${c.topic ? " · " + esc(c.topic) : ""}</p></div></div>
    <div class="pj-preview">${avatar(S.me.id, 96)}<span class="pj-name">${esc(S.me.name)}</span><div class="pj-meter" id="pjMeter" title="Microphone level"><i></i></div></div>
    <div class="pj-controls">
      ${other ? `<div class="note info">${I("info", 16)}<span>You're in <b>${esc(other.kind === "call" ? "a call with " + roomTitle() : other.name)}</b>. Joining moves you here.</span></div>` : ""}
      <div class="pj-row"><span class="r-ico">${I(S.muted ? "micOff" : "mic", 18)}</span><span class="lbl"><b>Microphone</b><small id="pjMicNote">${S.muted ? "You'll join muted" : "You'll join with your mic on"}</small></span>
        <label class="switch"><input type="checkbox" id="pjMic" ${S.muted ? "" : "checked"} aria-label="Microphone on"><i></i></label></div>
      <div class="pj-row"><span class="r-ico">${I(pjCamOn ? "video" : "videoOff", 18)}</span><span class="lbl"><b>Camera</b><small id="pjCamNote">${pjCamOn ? "The others will see you" : "Off"}</small></span>
        <label class="switch"><input type="checkbox" id="pjCam" ${pjCamOn ? "checked" : ""} aria-label="Camera on"><i></i></label></div>
      <div class="field" style="margin:0"><label for="pjMode">Noise suppression</label>
        <select class="sel" id="pjMode">${Object.entries(TSAudio.MODES).map(([k, m]) => `<option value="${k}" ${s.mode === k ? "selected" : ""}>${esc(m.label)}</option>`).join("")}</select>
        <span class="help" id="pjModeHelp">${esc(TSAudio.MODES[s.mode].hint)}</span></div>
      <div class="field" style="margin:0"><label for="pjIn">Microphone</label><select class="sel" id="pjIn">${opt(inputs, s.input)}</select></div>
      <div class="field" style="margin:0"><label for="pjOut">Speaker</label><select class="sel" id="pjOut">${opt(outputs, s.output)}</select></div>
      <div class="pj-actions"><button class="btn primary lg" type="button" id="pjJoin">${other ? "Move here" : "Join now"}</button></div>
    </div>
    <div class="pj-people">${ppl.length ? `<div class="ov-sec"><h2>In this meeting <span class="muted">${ppl.length}</span></h2><div style="display:flex;flex-wrap:wrap;gap:6px 18px">${ppl.map((u) => `<span style="display:inline-flex;align-items:center;gap:8px">${avatar(u, 24, { status: true })}${esc(nameOf(u))}</span>`).join("")}</div></div>` : `<p class="muted">No one is here yet. When you join, your team sees you in this room.</p>`}</div>
  </div>`;
  $("#pjMic").addEventListener("change", (e) => { S.muted = !e.target.checked; renderPrejoin(c); });
  $("#pjCam").addEventListener("change", (e) => { pjCamOn = e.target.checked; renderPrejoin(c); });
  paintPjCam();
  $("#pjMode").addEventListener("change", (e) => { TSAudio.save({ mode: e.target.value }); $("#pjModeHelp").textContent = TSAudio.MODES[e.target.value].hint; startPreview(); });
  $("#pjIn").addEventListener("change", (e) => { TSAudio.save({ input: e.target.value, inputLabel: e.target.selectedOptions[0]?.textContent || "" }); startPreview(); });
  $("#pjOut").addEventListener("change", (e) => { TSAudio.save({ output: e.target.value }); TSSound.setSink(e.target.value); });
  $("#pjJoin").addEventListener("click", () => joinVoice(c, { prejoin: true, cam: pjCamOn }));
  TSAudio.devices().then((d) => {
    lastDevices = d;
    const i = $("#pjIn"), o = $("#pjOut"); if (!i || !o) return;
    i.innerHTML = opt(d.inputs, s.input); o.innerHTML = opt(d.outputs, s.output);
  });
  if (!preview) startPreview();
}

// ============================================================
// BREAK ROOMS (Dining / AFK)
// ============================================================
VIEWS.break = () => {
  stopPreview();
  const c = chById(S.view.id); if (!c) return;
  const sp = c.special || "afk";
  const lim = limitMin(sp);
  const here = inRoom(c.id);
  const ppl = [...voiceMembers(c.id)].map((u) => ({ u, m: memberMeta(u) })).sort((a, b) => (a.m.since || 0) - (b.m.since || 0));
  const used = (S.breakToday[sp] || 0);
  const isDining = sp === "dining";
  const other = S.voice.ch && !here ? S.voice.ch : null;
  const title = isDining ? "Dining" : "AFK";
  const desc = isDining
    ? `Lunch and tea breaks. You get a reminder after ${lim} minutes here, and each person's time is shown to the team.`
    : `Away from your keyboard. You get a reminder after ${lim} minutes here, and each person's time is shown to the team.`;

  const card = here ? (() => {
    const b = breakState(sp, S.voice.since);
    return `<div class="br-card"><span class="lbl">Your ${isDining ? "break" : "AFK time"}</span>
      <div class="br-clock ${b.cls}" id="brClock" data-since="${S.voice.since}">${fmtClock(b.el)}</div>
      <div class="bar ${b.cls}" id="brBar"><i style="width:${b.pct}%"></i></div>
      <div class="state ${b.cls === "over" ? "over" : ""}" id="brState">${breakStateText(b)}</div>
      <div class="btns"><button class="btn primary" type="button" id="brEnd">${I("check", 16)}End break, back to work</button>
      <button class="btn" type="button" id="brMic" aria-label="${S.muted ? "Unmute to talk" : "Mute"}">${I(S.muted ? "micOff" : "mic", 16)}${S.muted ? "Talk" : "Mute"}</button></div></div>`;
  })() : `<div class="br-card"><span class="lbl">Take a break</span>
      <div class="state">Joining puts you in <b>${title}</b> with your mic muted. Your status shows “${title}” to the team.</div>
      ${other ? `<div class="note info">${I("info", 16)}<span>This leaves <b>${esc(other.kind === "call" ? "your call" : other.name)}</b>.</span></div>` : ""}
      <div class="btns"><button class="btn primary lg" type="button" id="brStart">${I(isDining ? "coffee" : "sleep", 18)}${isDining ? "Start lunch / tea break" : "Go AFK"}</button></div></div>`;

  $("#v-break").innerHTML = `<div class="br ${sp}"><div class="br-in">
    <div class="br-hero">
      <div><div class="br-title"><span class="bi">${I(isDining ? "coffee" : "sleep", 24)}</span><div><h1>${esc(c.name)}</h1><p>${esc(c.topic || desc)}</p></div></div>
        <div class="br-rules">
          <div><b class="mono">${lim} min</b>Reminder after</div>
          <div><b class="mono">${ppl.length}</b>Here now</div>
          <div><b class="mono" id="brUsed" data-base="${used}">${fmtDur(used + (here ? Date.now() - S.voice.since : 0))}</b>You today</div>
        </div></div>
      ${card}
    </div>
    <div class="br-list"><h2>In ${esc(c.name)} now <span class="muted">${ppl.length}</span></h2>
      ${ppl.length ? `<div class="br-head"><span>Person</span><span>Since</span><span>Time used</span><span>Time here</span></div>
      <div class="br-table">${ppl.map(({ u, m }) => {
        const b = breakState(sp, m.since);
        return `<div class="br-row" data-row="${esc(u)}">
          <div class="who">${avatar(u, 32, { status: true })}<div style="min-width:0"><b>${esc(nameOf(u))}${u === S.me.id ? " (You)" : ""}</b><small>${m.muted || m.deaf ? "Muted" : "Mic on"}</small></div></div>
          <span class="since mono">${m.since ? esc(fmtTime(m.since)) : "—"}</span>
          <div class="bar ${b.cls}" data-bar="${m.since || 0}"><i style="width:${b.pct}%"></i></div>
          <div class="el ${b.cls}" data-el="${m.since || 0}">${m.since ? fmtClock(b.el) : "—"}<small>${b.cls === "over" ? "Over by " + fmtDur(b.el - b.lim) : fmtDur(Math.max(0, b.lim - b.el)) + " left"}</small></div>
        </div>`;
      }).join("")}</div>` : `<div class="br-empty">Nobody is on a break here right now.</div>`}
    </div></div></div>`;
  $("#v-break").dataset.special = sp;
  $("#brStart")?.addEventListener("click", () => joinVoice(c));
  $("#brEnd")?.addEventListener("click", () => leaveVoice());
  $("#brMic")?.addEventListener("click", () => setMuted(!S.muted));
  $$("#v-break [data-row]").forEach((r) => r.addEventListener("click", () => openProfile(r.dataset.row)));
};
function breakStateText(b) {
  if (b.cls === "over") return `Over the limit by ${fmtDur(b.el - b.lim)} . Your team sees this too.`;
  return `${fmtDur(b.lim - b.el)} left before your reminder.`;
}

// ============================================================
// 1:1 CALLS (ringing over the presence channel)
// ============================================================
function sendCall(to, type, room, extra = {}) {
  S.pres?.send({ type: "broadcast", event: "call", payload: { type, to, from: S.me.id, room, name: S.me.name, ...extra } }).catch(() => {});
}
function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)); }

async function startCall(uid, opt = {}) {
  if (!S.online) return toast("You're offline.", { error: true });
  if (uid === S.me.id) return;
  if (!isOnline(uid)) return toast(`${nameOf(uid)} is offline. Send a message instead.`);
  if (S.call && S.voice.ch?.kind === "call") {
    if (S.call.peers.includes(uid)) return setView({ type: "meet", id: S.voice.ch.id });
    return inviteToCall(uid);
  }
  const st = statusOf(uid);
  if (st.k === "break" || st.k === "dnd") {
    const note = statusNoteText(uid);
    const ok = await confirmModal(st.k === "break" ? `${firstName(uid)} is in ${st.sp === "afk" ? "AFK" : "Dining"}` : `${firstName(uid)} is on Do not disturb`, note.text + " Call anyway?", "Call anyway");
    if (!ok) return;
  }
  if (S.voice.ch) leaveVoice({ switching: true });
  const room = uuid();
  S.call = { room, peers: [uid], invited: new Set([uid]), dir: "out", state: "ringing", started: Date.now(), connectedAt: null, logPeer: uid };
  const ch = { id: room, name: nameOf(uid), kind: "call" };
  sendCall(uid, "ring", room, { video: !!opt.video });
  TSSound.loop("ringback");
  armNoAnswer(uid, room);
  setView({ type: "meet", id: room }, { section: "calls" });
  await joinVoice(ch, { share: !!opt.share, cam: !!opt.video });
}
function inviteToCall(uid) {
  if (!S.call) return;
  if (!isOnline(uid)) return toast(`${nameOf(uid)} is offline.`);
  S.call.invited.add(uid);
  sendCall(uid, "ring", S.call.room, { group: true });
  armNoAnswer(uid, S.call.room);
  toast(`Calling ${firstName(uid)}…`);
  renderMeetPeople();
}
const noAnswer = new Map();   // uid -> timer, so ringing someone again starts a fresh 35 s
function armNoAnswer(uid, room) {
  clearTimeout(noAnswer.get(uid));
  noAnswer.set(uid, setTimeout(() => {
    if (!S.call || S.call.room !== room || !S.call.invited?.has(uid)) return;
    S.call.invited.delete(uid);
    sendCall(uid, "cancel", room);
    toast(`${firstName(uid)} didn't answer`);
    if (S.call.state === "ringing" && !S.call.invited.size) { TSSound.stop("ringback"); S.call.noAnswer = true; leaveVoice(); }
    else if (S.view.type === "meet") renderMeetPeople();
  }, 35000));
}
function addPeopleToCall() {
  const ppl = [...S.profiles.values()].filter((p) => p.id !== S.me.id && p.is_active !== false && !voiceMembers(S.voice.ch.id).has(p.id));
  openModal({
    title: "Add people to this call",
    body: `<div class="pal-list" style="padding:0;max-height:50vh">${ppl.map((p) => { const st = statusOf(p.id); return `<button class="row big" type="button" data-add="${p.id}" ${st.k === "offline" ? "disabled" : ""}>${avatar(p.id, 32, { status: true })}<span class="r-main"><span class="r-name">${esc(nameOf(p.id))}</span><span class="r-sub">${esc(st.label)}</span></span><span class="r-ico">${I("phone", 16)}</span></button>`; }).join("") || `<div class="empty-note">Everyone is already here.</div>`}</div>`,
    onMount: (m, close) => m.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => { inviteToCall(b.dataset.add); close(); })),
  });
}

function onCallSignal(p) {
  if (!p || p.to !== S.me.id) return;
  const { type, from, room } = p;
  if (type === "ring") {
    if (S.voice.ch?.id === room) return; // already in it
    // both pressed Call at the same moment → one of the two calls wins on both sides
    if (S.call?.dir === "out" && S.call.state === "ringing" && S.call.peers[0] === from && !p.group) {
      if (S.me.id < from) return;                       // mine wins, they join me
      TSSound.stop("ringback");
      S.call = null;
      S.incoming = { from, room, name: p.name, at: Date.now() };
      return acceptIncoming();
    }
    if (S.incoming && S.incoming.room !== room) return sendCall(from, "busy", room);
    showIncoming({ from, room, name: p.name, group: !!p.group, video: !!p.video });
  } else if (type === "cancel") {
    if (S.incoming?.room === room) { hideIncoming(); logCall({ peer: from, dir: "in", status: "missed", at: Date.now() }); pushActivity({ kind: "missed", uid: from, title: `Missed call from ${nameOf(from)}`, text: "Call back or send a message", view: { type: "dm", id: from } }); if (!quiet()) try { new Notification(`Missed call from ${nameOf(from)}`, { icon: "../assets/logo-128.png", silent: true }); } catch {} }
  } else if (type === "accept") {
    if (S.call?.room === room) callAnswered(from);
  } else if (type === "decline" || type === "busy") {
    if (S.call?.room !== room) return;
    S.call.invited.delete(from);
    TSSound.play("decline");
    toast(type === "busy" ? `${firstName(from)} is busy on another call` : `${firstName(from)} declined the call`);
    if (S.call.state === "ringing" && !S.call.invited.size) { TSSound.stop("ringback"); S.call.declined = true; leaveVoice(); }
    else if (S.view.type === "meet") renderMeetPeople();
  }
}

function showIncoming(inc) {
  S.incoming = { ...inc, at: Date.now() };
  const el = $("#incoming");
  el.innerHTML = `<div class="inc-top">${avatar(inc.from, 56)}<div class="it"><b>${esc(nameOf(inc.from))}</b><span>${inc.group ? "is inviting you to a group call" : inc.video ? "is calling you with video" : "is calling you"}</span></div></div>
    <div class="inc-btns">
      <button class="round decline" type="button" id="incDecline" aria-label="Decline">${I("phoneOff", 18)}Decline</button>
      ${inc.video ? `<button class="round accept" type="button" id="incVideo" aria-label="Accept with video">${I("video", 18)}Video</button>` : ""}
      <button class="round accept" type="button" id="incAccept" aria-label="Accept">${I("phone", 18)}${inc.video ? "Voice" : "Accept"}</button>
    </div>`;
  el.classList.remove("hidden");
  $("#incAccept").addEventListener("click", () => acceptIncoming());
  $("#incVideo")?.addEventListener("click", () => acceptIncoming({ cam: true }));
  $("#incDecline").addEventListener("click", declineIncoming);
  // never take the keyboard from someone typing: their next Enter would answer the call
  const at = document.activeElement;
  if (!at || !(/input|textarea|select/i.test(at.tagName) || at.isContentEditable)) $("#incAccept").focus();
  TSSound.loop("ring");
  dg.attention?.();
  if (!document.hasFocus()) try {
    const n = new Notification(`${nameOf(inc.from)} is calling you`, { icon: "../assets/logo-128.png", body: "Open Team Space to answer", silent: true, requireInteraction: true });
    n.onclick = () => dg.focusWindow?.();
  } catch {}
  clearTimeout(S.incomingTimer);
  S.incomingTimer = setTimeout(() => { if (S.incoming?.room === inc.room) { hideIncoming(); logCall({ peer: inc.from, dir: "in", status: "missed", at: Date.now() }); pushActivity({ kind: "missed", uid: inc.from, title: `Missed call from ${nameOf(inc.from)}`, text: "Call back or send a message", view: { type: "dm", id: inc.from } }); } }, 40000);
}
function hideIncoming() { TSSound.stop("ring"); clearTimeout(S.incomingTimer); S.incoming = null; $("#incoming").classList.add("hidden"); }
async function acceptIncoming(opt = {}) {
  const inc = S.incoming; if (!inc) return;
  hideIncoming();
  dg.focusWindow?.();
  sendCall(inc.from, "accept", inc.room);
  if (S.voice.ch) leaveVoice({ switching: true });
  S.call = { room: inc.room, peers: [inc.from], invited: new Set(), dir: "in", state: "connected", started: Date.now(), connectedAt: null, logPeer: inc.from };
  setView({ type: "meet", id: inc.room }, { section: "calls" });
  await joinVoice({ id: inc.room, name: nameOf(inc.from), kind: "call" }, { cam: !!opt.cam });
}
function declineIncoming() {
  const inc = S.incoming; if (!inc) return;
  sendCall(inc.from, "decline", inc.room);
  hideIncoming();
  logCall({ peer: inc.from, dir: "in", status: "declined", at: Date.now() });
}

function finishCall(status) {
  const c = S.call; if (!c) return;
  TSSound.stop("ringback");
  const st = c.declined ? "declined" : c.noAnswer ? "no-answer" : status;
  logCall({ peer: c.logPeer, dir: c.dir, status: st, at: c.started, dur: c.connectedAt ? Date.now() - c.connectedAt : 0 });
  S.call = null;
  if (S.view.type === "meet" && !chById(S.view.id)) setView({ type: "dm", id: c.logPeer });
}
function logCall(e) {
  S.callLog.unshift(e); S.callLog = S.callLog.slice(0, 100); ls.set("callLog", S.callLog);
  renderBadges(); if (S.section === "calls") { renderPane(); if (S.view.type === "calls") renderView(); }
}

// ---------- Calls section ----------
const CALL_TXT = { missed: "Missed", declined: "Declined", "no-answer": "No answer", cancelled: "Cancelled", answered: "", failed: "Failed" };
PANES.calls = () => {
  const ppl = [...S.profiles.values()].filter((p) => p.id !== S.me?.id && p.is_active !== false)
    .sort((a, b) => (isOnline(b.id) - isOnline(a.id)) || nameOf(a.id).localeCompare(nameOf(b.id)));
  return {
    title: "Calls",
    body: ppl.length ? `<div class="pane-sec"><div class="pane-sec-h">People</div>${ppl.map((p) => { const st = statusOf(p.id); return `<div class="row ${st.k === "offline" ? "offline" : ""}" data-dm="${p.id}" role="button" tabindex="0">${avatar(p.id, 32, { status: true })}<span class="r-main"><span class="r-name">${esc(nameOf(p.id))}</span><span class="r-sub">${esc(st.label)}</span></span><button class="row-act" type="button" data-call="${p.id}" aria-label="Call ${esc(nameOf(p.id))}" style="opacity:1">${I("phone", 16)}</button></div>`; }).join("")}</div>`
      : `<div class="empty-note">${S.online ? "No teammates yet." : "Connecting…"}</div>`,
    bind: bindPaneCommon,
  };
};
VIEWS.calls = () => {
  S.callLog.forEach((c) => { c.seen = true; }); ls.set("callLog", S.callLog); setTimeout(renderBadges, 0);
  const log = S.callLog;
  $("#v-calls").innerHTML = `<div class="page-head"><h1>History</h1>${log.length ? `<button class="btn subtle sm" type="button" id="clrCalls">Clear</button>` : ""}</div>
    <div class="calls-wrap"><div class="page-in" style="padding-top:8px">${log.length ? log.map((c, i) => {
      const missed = c.status === "missed";
      const ic = c.dir === "out" ? "phoneOut" : missed ? "phoneMissed" : "phoneIn";
      return `<div class="row big" style="border-bottom:1px solid var(--stroke);border-radius:0">${avatar(c.peer, 32, { status: true })}
        <span class="r-main"><span class="r-name" style="${missed ? "color:var(--red)" : ""}">${esc(nameOf(c.peer))}</span>
        <span class="r-sub" style="display:flex;gap:6px;align-items:center">${I(ic, 13)}${c.dir === "out" ? "Outgoing" : "Incoming"}${CALL_TXT[c.status] ? " · " + CALL_TXT[c.status] : ""}${c.dur ? " · " + fmtDur(c.dur) : ""}</span></span>
        <span class="r-meta">${esc(shortWhen(c.at))}</span>
        <button class="btn sm" type="button" data-cb="${i}">${I("phone", 14)}Call</button></div>`;
    }).join("") : `<div class="empty-note" style="padding:40px 0"><b>No calls yet</b>Call someone from the list on the left, or with the Call button in a chat.</div>`}</div></div>`;
  $("#clrCalls")?.addEventListener("click", () => { S.callLog = []; ls.set("callLog", []); renderView(); });
  $$("#v-calls [data-cb]").forEach((b) => b.addEventListener("click", () => startCall(S.callLog[+b.dataset.cb].peer)));
};

// ============================================================
// CAMERA
// ============================================================
let camSeq = 0;
async function startCam() {
  const client = S.voice.client, seq = ++camSeq; if (!client || S.voice.ch?.special) return false;
  let st;
  try { st = await TSAudio.openCamera(); }
  catch (e) {
    if (e.name === "NotAllowedError") toast("Windows is blocking the camera.", { error: true, ms: 8000, action: "Open Windows settings", onAction: () => dg.openPrivacy?.("camera") });
    else toast(/NotFound/.test(e.name) ? "No camera found." : "The camera isn't answering. Another program may be using it.", { error: true, ms: 5000 });
    return false;
  }
  if (S.voice.client !== client || seq !== camSeq) { st.getTracks().forEach((t) => t.stop()); return false; }
  try { st.getVideoTracks()[0].contentHint = "motion"; } catch {}
  S.voice.myCam = st; client.startCamera(st); refreshCallUi();
  return true;
}
function stopCam(quiet) { camSeq++; S.voice.client?.stopCamera(); S.voice.myCam?.getTracks().forEach((t) => t.stop()); S.voice.myCam = null; if (!quiet) refreshCallUi(); }
function toggleCam() { return S.voice.myCam ? stopCam() : startCam(); }
document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.shiftKey && e.code === "KeyO" && S.voice.client) { e.preventDefault(); toggleCam(); } });

// camera on the Join page
let pjCamOn = false, pjCam = null, pjCamSeq = 0;
function stopPjCam() { pjCamSeq++; pjCam?.getTracks().forEach((t) => t.stop()); pjCam = null; }
async function paintPjCam() {
  const box = $(".pj-preview"); if (!box) return;
  if (!pjCamOn) { stopPjCam(); box.querySelector("video")?.remove(); return; }
  if (!pjCam) {
    const seq = ++pjCamSeq;
    let st; try { st = await TSAudio.openCamera(); } catch { pjCamOn = false; const c = $("#pjCam"); if (c) c.checked = false; const n = $("#pjCamNote"); if (n) n.textContent = "No camera found, or Windows is blocking it"; return; }
    if (seq !== pjCamSeq || !$(".pj-preview")) return st.getTracks().forEach((t) => t.stop());
    pjCam = st;
  }
  const b = $(".pj-preview"); let v = b.querySelector("video");
  if (!v) { v = document.createElement("video"); v.muted = v.autoplay = v.playsInline = true; b.prepend(v); }
  if (v.srcObject !== pjCam) { v.srcObject = pjCam; v.play().catch(() => {}); }
}

// ============================================================
// SCREEN SHARE
// ============================================================
async function pickScreen() {
  if (!S.voice.client) return toast("Join a meeting or call first.");
  if (!dg.getScreenSources) { // plain browser (preview): use the browser's own picker
    try { const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); startShare(st); } catch {}
    return;
  }
  const sources = await dg.getScreenSources();
  if (!sources.length) return toast("No screens found to share.", { error: true });
  let tab = "screen", sel = sources.find((s) => s.type === "screen")?.id || sources[0].id;
  const grid = () => sources.filter((s) => s.type === tab).map((s) => `<button type="button" class="src ${s.id === sel ? "on" : ""}" data-src="${esc(s.id)}"><span class="th" style="background-image:url('${s.thumb || ""}')"></span><span class="nm">${s.icon ? `<img src="${s.icon}" alt="">` : I(s.type === "screen" ? "monitor" : "app", 14)}${esc(s.name)}</span></button>`).join("") || `<div class="empty-note">Nothing to show.</div>`;
  openModal({
    title: "Share your screen", wide: true,
    body: `<div class="src-tabs seg"><button type="button" data-tab="screen" class="on">Screens</button><button type="button" data-tab="window">Windows</button></div>
      <div class="src-grid" id="srcGrid">${grid()}</div>
      <div class="set-row" style="border:0;margin-top:8px"><span class="lbl"><b>Include computer sound</b><small>People hear videos and audio playing on your PC.</small></span><label class="switch"><input type="checkbox" id="srcAudio" ${TSAudio.settings.shareAudio ? "checked" : ""}><i></i></label></div>`,
    actions: [{ label: "Cancel" }, { label: "Share", kind: "primary", onClick: async () => {
      const audio = $("#srcAudio").checked;
      TSAudio.save({ shareAudio: audio });
      try {
        await dg.chooseScreenSource({ id: sel, audio });
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 }, width: { max: 1920 }, height: { max: 1080 } }, audio });
        startShare(stream);
      } catch (e) { toast("Couldn't share: " + (e.message || e.name), { error: true }); }
    } }],
    onMount: (m) => {
      const bindGrid = () => m.querySelectorAll("[data-src]").forEach((b) => b.addEventListener("click", () => { sel = b.dataset.src; $("#srcGrid").innerHTML = grid(); bindGrid(); }));
      m.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
        tab = b.dataset.tab; m.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("on", x === b));
        sel = sources.find((s) => s.type === tab)?.id || sel; $("#srcGrid").innerHTML = grid(); bindGrid();
      }));
      bindGrid();
    },
  });
}
// Watch a shared screen full screen: button, double-click, or the F key. Esc exits.
function toggleShareFullscreen() {
  const el = $("#shareBox");
  if (!el) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else el.requestFullscreen({ navigationUI: "hide" }).catch((e) => toast("Couldn't go full screen: " + (e.message || e.name), { error: true }));
}
document.addEventListener("fullscreenchange", () => {
  const on = document.fullscreenElement?.id === "shareBox";
  const b = $("#shareFs");
  if (b) b.innerHTML = `${I(on ? "collapse" : "expand", 16)}<span>${on ? "Exit full screen" : "Full screen"}</span>`;
  if (!on && S.view?.type === "meet") renderStage(); // catch up on anything skipped while full screen
});
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "f" || e.ctrlKey || e.altKey || e.metaKey) return;
  if (/input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
  if ($("#shareBox")) { e.preventDefault(); toggleShareFullscreen(); }
});

function startShare(stream) {
  if (!S.voice.client) { stream.getTracks().forEach((t) => t.stop()); return; }
  stream.getVideoTracks().forEach((t) => { try { t.contentHint = "detail"; } catch {} });
  S.voice.client.startShare(stream);
  S.voice.myShare = stream;
  TSSound.play("shareOn");
  trackPresence(); refreshCallUi();
}
function stopShare() {
  if (!S.voice.myShare) return;
  S.voice.client?.stopShare();
  S.voice.myShare = null;
  TSSound.play("shareOff");
  trackPresence(); refreshCallUi();
}

// ============================================================
// AUDIO SETTINGS → live call
// ============================================================
let reacquireTimer = null;
function applyAudioSettings(keys) {
  const s = TSAudio.settings;
  TSSound.setSink(s.output);
  if (S.voice.client) { S.voice.client.setSink(s.output); S.voice.client.setVolume(s.volume); }
  if (keys.includes("gain") && S.voice.mic) S.voice.mic.setGain(s.gain);
  const needMic = keys.some((k) => ["mode", "input", "echo", "agc", "gate"].includes(k));
  if (needMic && S.voice.client) { clearTimeout(reacquireTimer); reacquireTimer = setTimeout(() => { Health.silentTries = 0; renewMic(""); }, 250); }
}

// ============================================================
// MINI CALL WINDOW + timers
// ============================================================
function renderPaneCall() { $("#paneCall").classList.add("hidden"); }
const miniVideo = document.createElement("video"); miniVideo.autoplay = true; miniVideo.muted = true; miniVideo.playsInline = true;
// Compact call pill in the title bar (replaces the floating window, which covered the chat box).
function renderMini() {
  window.paintCallButtons?.();
  $("#mini").classList.add("hidden");
  const el = $("#callPill");
  const ch = S.voice.ch;
  const onStage = ch && ((S.view.type === "meet" || S.view.type === "break") && S.view.id === ch.id);
  document.body.classList.toggle("in-call", !!ch && !onStage);
  if (!ch || onStage) { el.classList.add("hidden"); el.innerHTML = ""; return; }
  const ppl = [...voiceMembers(ch.id)];
  const micOff = S.muted || S.deaf;
  const sharing = S.voice.shares.size > 0;
  const kind = ch.special || (ch.kind === "call" ? "call" : "meet");
  const label = ch.special ? (ch.special === "dining" ? "Dining" : "AFK") : ch.kind === "call" ? roomTitle() : ch.name;
  el.className = "call-pill k-" + kind;
  el.innerHTML = `<button type="button" class="cp-main" id="cpBack" title="Back to ${ch.special ? "the break room" : "the call"}">
      <span class="cp-dot" aria-hidden="true"></span>
      <span class="cp-name">${esc(label)}</span>
      <span class="cp-time mono" id="miniTimer"></span>
      ${sharing ? `<span class="cp-tag" title="Someone is presenting">${I("share", 13)}</span>` : ""}
      <span class="cp-stack">${ppl.slice(0, 3).map((u) => avatar(u, 20)).join("")}${ppl.length > 3 ? `<span class="more">+${ppl.length - 3}</span>` : ""}</span>
    </button>
    <button type="button" class="cp-btn ${micOff ? "off" : ""}" id="cpMic" aria-label="${micOff ? "Unmute" : "Mute"}" title="${micOff ? "Unmute" : "Mute"} (Ctrl+Shift+M)">${I(micOff ? "micOff" : "mic", 15)}</button>
    <button type="button" class="cp-btn leave" id="cpLeave" aria-label="${ch.special ? "End break" : "Leave"}" title="${ch.special ? "End break" : "Leave"} (Ctrl+Shift+H)">${I("phoneOff", 15)}</button>`;
  const back = () => setView({ type: ch.special ? "break" : "meet", id: ch.id }, { section: ch.kind === "call" ? "calls" : "teams" });
  $("#cpBack").addEventListener("click", back);
  $("#cpMic").addEventListener("click", () => setMuted(!(S.muted || S.deaf)));
  $("#cpLeave").addEventListener("click", () => leaveVoice());
  tickTimers();
}

function tickTimers() {
  if (document.hidden) { breakHeadsUp(); return; } // minimised: skip all DOM work
  const el = callElapsed();
  const txt = el == null ? (S.call?.state === "ringing" ? "Ringing…" : S.call ? "Connecting…" : "") : fmtClock(el);
  const t1 = $("#meetTimer"); if (t1) t1.textContent = txt;
  const t2 = $("#miniTimer"); if (t2) t2.textContent = txt;
  const now = Date.now();
  // break view
  if (S.view.type === "break") {
    const sp = $("#v-break").dataset.special;
    const clock = $("#brClock");
    if (clock) {
      const b = breakState(sp, +clock.dataset.since);
      clock.textContent = fmtClock(b.el); clock.className = "br-clock " + b.cls;
      const bar = $("#brBar"); bar.className = "bar " + b.cls; bar.firstElementChild.style.width = b.pct + "%";
      const st = $("#brState"); st.textContent = breakStateText(b); st.className = "state " + (b.cls === "over" ? "over" : "");
    }
    const used = $("#brUsed"); if (used && S.voice.since && S.voice.ch?.special === sp) used.textContent = fmtDur(+used.dataset.base + now - S.voice.since);
    $$("#v-break [data-el]").forEach((e) => {
      const since = +e.dataset.el; if (!since) return;
      const b = breakState(sp, since);
      e.className = "el " + b.cls;
      e.innerHTML = `${fmtClock(b.el)}<small>${b.cls === "over" ? "Over by " + fmtDur(b.el - b.lim) : fmtDur(Math.max(0, b.lim - b.el)) + " left"}</small>`;
    });
    $$("#v-break [data-bar]").forEach((e) => { const since = +e.dataset.bar; if (!since) return; const b = breakState(sp, since); e.className = "bar " + b.cls; e.firstElementChild.style.width = b.pct + "%"; });
  }
  $$("#stage .t-break[data-since]").forEach((e) => (e.textContent = fmtDur(now - +e.dataset.since)));
  breakHeadsUp();
}
// break heads-up 5 minutes before the limit
function breakHeadsUp() {
  const ch = S.voice.ch;
  if (ch?.special && S.voice.since && !S.voice.headsUp) {
    const b = breakState(ch.special, S.voice.since);
    if (b.lim - b.el <= 5 * 60000 && b.el < b.lim) {
      S.voice.headsUp = true;
      TSSound.play("mention");
      toast(`${fmtDur(b.lim - b.el)} left on your ${ch.special === "dining" ? "break" : "AFK time"}`, { ms: 6000, action: "End break", onAction: () => leaveVoice() });
      pushActivity({ kind: "break", title: `${ch.special === "dining" ? "Break" : "AFK"} ends soon`, text: `About ${fmtDur(b.lim - b.el)} left in ${ch.name}.`, view: { type: "break", id: ch.id } });
    }
  }
}
setInterval(tickTimers, 1000);
window.addEventListener("beforeunload", () => { try { S.voice.client?.leave(); S.voice.mic?.release(); } catch {} });
