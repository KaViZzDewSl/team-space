// ============================================================
// Call health: watches the microphone, camera and connections during a call,
// repairs what a program can repair, and says plainly what a person has to do
// for the rest (a mute switch on the headset, a Windows privacy setting).
//
// Repaired without asking: microphone unplugged, plugged back in, default device
// changed, driver stopped or stuck, PC woke from sleep, sound processing stopped,
// microphone fell off a connection, a connection that carries no sound, speaker gone.
//
// Never done without asking: turning on a DIFFERENT working microphone while yours is
// silent, or unmuting you. Someone who pressed the switch on their headset must stay unheard.
// ============================================================
const Health = {
  issue: null, log: [], fails: 0, nextTry: 0, silentSince: 0, verified: "", brokenSince: 0, broken: 0, mutedTalk: 0, mutedShown: 0, lastTick: 0, ctxBad: 0, mutedRaw: 0, silentTries: 0, busy: false, other: null, camBad: 0,
  /** What was repaired, newest first (Settings › Devices). */
  note(text) {
    const l = this.log[0];
    if (l && l.text === text && Date.now() - l.at < 60000) { l.n = (l.n || 1) + 1; return; }
    this.log.unshift({ at: Date.now(), text }); this.log.length = Math.min(this.log.length, 30);
    console.info("[health]", text);
  },
  reset() { Object.assign(this, { fails: 0, nextTry: 0, silentSince: 0, brokenSince: 0, broken: 0, mutedTalk: 0, mutedShown: 0, ctxBad: 0, mutedRaw: 0, silentTries: 0, other: null, camBad: 0 }); this.set(null); },
  set(kind) { if (this.issue === kind) return; this.issue = kind; paintIssue(); },
};

// ---------- one way to (re)open the microphone, never two at the same time ----------
let renewing = null, renewAgain = false;
function renewMic(why) {
  if (renewing) { renewAgain = true; return renewing; }
  renewing = (async () => {
    let ok = false;
    do {
      renewAgain = false; ok = false;
      const client = S.voice.client;
      for (let i = 0; i < 60 && S.voice.client === client && client && !client.joined; i++) await new Promise((r) => setTimeout(r, 250));
      if (!client || S.voice.client !== client || !client.joined) return false;
      try {
        const mic = await TSAudio.acquire(Health.broken > 1 ? { direct: true } : null);
        if (S.voice.client !== client) { mic.release(); return false; }        // hung up meanwhile
        const old = S.voice.mic;
        S.voice.mic = mic; mic.onLost = micLost;
        await client.replaceStream(mic.stream);
        if (old) { old.onLost = null; old.release(); }
        client.peers.forEach((p) => p.micTransceiver && client.tune(p.micTransceiver.sender));
        ok = true; Health.fails = 0; Health.silentSince = Health.brokenSince = Health.ctxBad = Health.mutedRaw = 0;
        if (["blocked", "none", "busy"].includes(Health.issue)) Health.set(null);
        if (why) Health.note(why);
      } catch (e) { if (S.voice.client === client) micFailed(e); }
    } while (renewAgain);
    return ok;
  })().finally(() => { renewing = null; });
  return renewing;
}
function micLost() {                       // unplugged or the driver stopped
  if (!S.voice.client) return;
  renewMic("Your microphone stopped, so it was opened again").then((ok) => { if (ok && S.voice.mic) toast(`Using ${micName(S.voice.mic.label)}`); });
}
function micFailed(e) {
  Health.fails++;
  Health.nextTry = Date.now() + Math.min(10000, 2000 + Health.fails * 1500);   // keeps trying for the whole call
  const kind = e.name === "NotAllowedError" ? "blocked" : /NotFound|Overconstrained/.test(e.name) ? "none" : "busy";
  if (S.voice.ch?.special) return;         // on a break nobody needs a microphone warning
  Health.set(kind);
}
const micName = (l) => String(l || "your microphone").replace(/^(Default|Communications) - /, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "");

// ---------- once a second during a call ----------
async function healthTick() {
  const now = Date.now(), gap = now - Health.lastTick; Health.lastTick = now;
  const c = S.voice.client, mic = S.voice.mic;
  if (!c || !c.joined) return;
  if (gap > 20000 && gap < 1e9) return afterSleep();                   // the PC slept and Windows didn't say so
  if (Math.floor(now / 1000) % 3 === 0) c.check();
  if (S.voice.myCam) camCheck(now);
  if (renewing || Health.busy) return;
  if (!mic) { if (now >= Health.nextTry) renewMic("Microphone found and connected"); return; }

  const track = mic.raw.getAudioTracks()[0];
  if (!track || track.readyState === "ended") return micLost();
  // Windows stopped sending sound for this device (driver restart, Bluetooth switching profile)
  if (track.muted) { Health.mutedRaw ||= now; if (now - Health.mutedRaw > 2500 && now >= Health.nextTry) { Health.nextTry = now + 8000; renewMic("Windows stopped the microphone, so it was opened again"); } return; }
  Health.mutedRaw = 0;
  if (mic.ctx.state !== "running") { mic.ctx.resume().catch(() => {}); Health.ctxBad ||= now; if (now - Health.ctxBad > 3000 && now >= Health.nextTry) { Health.nextTry = now + 8000; renewMic("Sound processing had stopped and was started again"); } return; }
  Health.ctxBad = 0;

  const peak = mic.rawPeak(), off = S.muted || S.deaf;
  // talking while muted
  if (off && !S.voice.ch.special && peak > 0.08) { if (++Health.mutedTalk >= 3 && now - Health.mutedShown > 20000) { Health.mutedShown = now; if (!Health.issue) Health.set("muted"); } }
  else if (Health.mutedTalk > 0) Health.mutedTalk -= 0.5;
  if (Health.issue === "muted" && (!off || now - Health.mutedShown > 8000)) Health.set(null);

  // the device hears you but nothing comes out of the processing
  if (peak > 0.05 && mic.outDb() < -110) { Health.brokenSince ||= now; if (now - Health.brokenSince > 4000) { Health.broken++; Health.brokenSince = 0; renewMic(Health.broken > 1 ? "Sound processing kept failing, so your microphone now goes straight through" : "Sound processing was restarted"); } }
  else Health.brokenSince = 0;

  // exactly nothing from the device
  if (peak > 0) { Health.silentSince = 0; Health.verified = ""; if (Health.issue === "silent") { Health.set(null); Health.silentTries = 0; } return; }
  Health.silentSince ||= now;
  if (off || S.voice.ch.special) return;
  if (now - Health.silentSince > 4000 && now >= Health.nextTry) checkSilent(mic);
}

// Noise suppression can also give pure silence in a quiet room, so listen to the device without it first.
async function checkSilent(mic) {
  Health.busy = true;
  try {
    const pk = await TSAudio.probe(mic.deviceId === "default" ? "" : mic.deviceId).catch(() => 0);
    if (S.voice.mic !== mic) return;
    if (pk > 0) { Health.nextTry = Date.now() + 20000; if (pk > 0.05) renewMic("Your microphone was heard by Windows but not by the call, so it was opened again"); else if (Health.issue === "silent") Health.set(null); return; }
    if (Health.silentTries++ < 1) { await renewMic("Your microphone was silent, so it was opened again"); Health.silentSince = Date.now() - 2500; Health.nextTry = 0; return; }
    Health.nextTry = Date.now() + 15000;
    const { inputs } = await TSAudio.devices();
    Health.other = inputs.find((d) => !/^(default|communications)$/.test(d.id) && d.id !== mic.deviceId && !micName(mic.label).includes(micName(d.label)) && !/stereo mix|virtual|cable/i.test(d.label)) || null;
    Health.set("silent");
  } finally { Health.busy = false; }
}

// ---------- devices came or went ----------
let devTimer = 0;
navigator.mediaDevices?.addEventListener?.("devicechange", () => { clearTimeout(devTimer); devTimer = setTimeout(devicesChanged, 700); });
async function devicesChanged() {
  const s = TSAudio.settings;
  lastDevices = await TSAudio.devices();
  TSSound.setSink(s.output);
  const c = S.voice.client, mic = S.voice.mic; if (!c) return;
  c.setSink(s.output);
  if (!mic) return renewMic("Microphone plugged in and connected");
  if (s.input !== "default") {
    const want = lastDevices.inputs.find((d) => d.id === s.input) || (s.inputLabel && lastDevices.inputs.find((d) => d.label === s.inputLabel));
    if (want && mic.deviceId !== want.id) return renewMic(`Back to ${micName(want.label)}`);
  } else {
    const def = lastDevices.inputs.find((d) => d.id === "default")?.label || "";
    if (def && def !== mic.defLabel) return renewMic(`Windows switched to ${micName(def)}, and so did the call`);
  }
}
function afterSleep() {
  Health.lastTick = Date.now();
  if (!S.voice.client) return;
  S.voice.client.onNet?.();
  setTimeout(() => renewMic("Your PC woke up, so the microphone was opened again"), 1500);
}

// ---------- what the person sees ----------
const ISSUES = {
  blocked: () => ["Windows is blocking the microphone", "Turn on “Let desktop apps access your microphone”. It connects by itself after that.", [["Open Windows settings", () => dg.openPrivacy?.("microphone")]]],
  none: () => ["No microphone found", "You can hear the others. Plug in a headset or microphone and it connects by itself.", [["Choose microphone", () => openSettings("devices")]]],
  busy: () => ["Your microphone isn't answering", "Another program may be using it. Trying again every few seconds.", [["Choose microphone", () => openSettings("devices")]]],
  silent: () => [`No sound from ${micName(S.voice.mic?.label)}`, "Check the mute switch on the headset or its cable.", [
    ...(Health.other ? [[`Use ${micName(Health.other.label)}`, () => useMic(Health.other)]] : []), ["Choose microphone", () => openSettings("devices")]]],
  muted: () => ["You're muted", "Nobody can hear you.", [["Unmute", () => { setMuted(false); Health.set(null); }]]],
};
function useMic(d) { TSAudio.save({ input: d.id, inputLabel: d.label }); Health.silentTries = 0; Health.set(null); renewMic(`Switched to ${micName(d.label)}`); }
function paintIssue() {
  const el = $("#callIssue"); if (!el) return;
  const def = Health.issue && S.voice.ch && ISSUES[Health.issue]?.();
  el.classList.toggle("hidden", !def);
  if (!def) { el.innerHTML = ""; return; }
  el.innerHTML = `<span class="ci-i">${I("micOff", 18)}</span><div class="ci-t"><b>${esc(def[0])}</b><span>${esc(def[1])}</span></div>${def[2].map((b, i) => `<button class="btn sm ${i ? "" : "primary"}" type="button" data-ci="${i}">${esc(b[0])}</button>`).join("")}`;
  el.querySelectorAll("[data-ci]").forEach((b) => b.addEventListener("click", () => def[2][+b.dataset.ci][1]()));
}

// ---------- camera ----------
function camCheck(now) {
  const t = S.voice.myCam.getVideoTracks()[0];
  if (t && t.readyState === "live" && !t.muted) { Health.camBad = 0; return; }
  Health.camBad ||= now;
  if (now - Health.camBad < 2500) return;
  Health.camBad = 0; const again = !Health.camTried || now - Health.camTried > 60000; Health.camTried = now;
  stopCam(true);
  if (again) startCam().then((ok) => ok && Health.note("The camera stopped, so it was opened again")); else toast("The camera stopped. Check its cable.", { error: true });
}

setInterval(() => healthTick().catch((e) => console.warn("[health]", e)), 1000);

// ============================================================
// "Check my sound": tests everything a call needs, one line each
// ============================================================
async function runCheck(paint) {
  const rows = [], add = (k, label) => { const r = { k, label, st: "run", text: "" }; rows.push(r); paint(rows); return (st, text, fix) => { Object.assign(r, { st, text, fix }); paint(rows); }; };
  let d = add("perm", "Windows permission");
  const acc = await dg.micAccess?.("microphone");
  acc === "denied" || acc === "restricted" ? d("bad", "Windows is blocking the microphone.", ["Open Windows settings", () => dg.openPrivacy?.("microphone")]) : d("ok", "Allowed");

  d = add("mic", "Microphone"); let mic = null;
  try {
    mic = await TSAudio.acquire();
    let pk = 0; d("run", "Say something…");
    for (const end = Date.now() + 5000; Date.now() < end && pk < 0.03;) { await new Promise((r) => setTimeout(r, 40)); pk = Math.max(pk, mic.rawPeak()); }
    if (!pk) pk = await TSAudio.probe(mic.deviceId === "default" ? "" : mic.deviceId).catch(() => 0);
    if (pk >= 0.03) d("ok", `${micName(mic.label)} hears you`);
    else if (pk > 0) d("warn", `${micName(mic.label)} works, but it's very quiet. Speak up, or raise Mic volume below.`);
    else d("bad", `No sound from ${micName(mic.label)}. Check the mute switch on the headset, or choose another microphone below.`);
  } catch (e) { d("bad", e.name === "NotAllowedError" ? "Blocked by Windows." : /NotFound/.test(e.name) ? "No microphone found. Plug one in." : "The microphone isn't answering. Close other programs that use it, or plug it in again."); }
  finally { mic?.release(); }

  d = add("spk", "Speaker");
  const outs = (await TSAudio.devices()).outputs, out = TSAudio.settings.output;
  if (!outs.length) d("bad", "No speaker or headset found.");
  else if (out !== "default" && !outs.some((o) => o.id === out)) { TSAudio.save({ output: "default" }); applyAudioSettings(["output"]); d("ok", "The chosen speaker is gone, so it now uses the Windows default."); }
  else if (TSAudio.settings.volume < 0.1) { TSAudio.save({ volume: 1 }); applyAudioSettings(["volume"]); d("ok", "People's voices were turned down to zero. Turned back up."); }
  else { TSSound.play("meetJoin", true); d("ok", "You should have heard a sound just now."); }

  d = add("net", "Calls between networks");
  const got = await iceTypes().catch(() => new Set());
  if (got.has("relay")) d("ok", "Works from any network");
  else if (got.has("srflx")) d("warn", "Works on the office network and most home ones. The relay for strict networks isn't switched on yet.");
  else d("bad", "This network blocks calls. Try another Wi-Fi or a phone hotspot.");

  d = add("srv", "Server"); S.online ? d("ok", "Connected") : d("bad", "Not connected. Check the internet.");
  return rows;
}
/** Which kinds of network path this PC can offer: host, srflx (direct over the internet), relay. */
function iceTypes() {
  return new Promise((resolve) => {
    const pc = new RTCPeerConnection({ iceServers: window.TSVoice.iceServers() }), got = new Set();
    const end = () => { clearTimeout(t); pc.close(); resolve(got); }, t = setTimeout(end, 6000);
    pc.onicecandidate = (e) => { if (!e.candidate) return end(); got.add(e.candidate.type); if (got.has("relay")) end(); };
    pc.createDataChannel("x"); pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(end);
  });
}
/** Reopens the microphone and every connection. For "nobody can hear me" moments. */
async function fixSound() {
  const c = S.voice.client; if (!c) return;
  if (S.deaf) setDeaf(false);
  if (S.muted) setMuted(false);
  Health.broken = 0;
  const ok = await renewMic("You asked for a sound repair");
  c.setSink(TSAudio.settings.output); c.rebuilds.clear();
  [...c.peers.values()].forEach((p) => c.rebuild(p));
  toast(ok ? "Microphone and connections restarted" : "Connections restarted. The microphone still isn't answering.", { error: !ok });
}
