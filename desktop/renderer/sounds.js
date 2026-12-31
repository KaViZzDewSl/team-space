// ============================================================
// Sounds v6 — one soft mallet instrument for the whole app, made by tools/make-sounds.py.
// Sounds mark events only (a message, a call, someone joining). Buttons, menus, switches
// and the sign-in screen are silent. Loudness is balanced in the files themselves.
//
// Played through Web Audio: decoded once, then started instantly, routed to the chosen speaker.
// API: TSSound.play(name), .loop(name), .stop(name), .setSink(id) …
// ============================================================
(function () {
  const GROUP = {
    sent: "chat", receive: "chat",
    message: "messages", dm: "dms", mention: "mentions", everyone: "everyone",
    ring: "calls", ringback: "calls", callEnd: "calls", decline: "calls",
    meetJoin: "meetings", meetLeave: "meetings", personIn: "meetings", personOut: "meetings",
    shareOn: "meetings", shareOff: "meetings", hand: "meetings", mute: "meetings", unmute: "meetings",
    switch: "channels", breakIn: "channels",
    warning: "warnings",
  };

  // event → file
  const MAP = {
    sent: "sent", receive: "receive", message: "message", dm: "dm", mention: "mention", everyone: "everyone",
    ring: "ring", ringback: "ringback", callEnd: "end", decline: "decline",
    meetJoin: "join", meetLeave: "leave", personIn: "in", personOut: "out",
    shareOn: "shareon", shareOff: "shareoff", mute: "mute", unmute: "unmute", hand: "hand",
    switch: "switch", breakIn: "switch", warning: "warning",
  };
  const LOOP_MS = { ring: 4000, ringback: 4000 };

  let ctx = null, master = null, sinkId = "";
  const buffers = new Map(), loading = new Map(), loops = new Map();
  const playing = new Map(); // name → Set of sources still sounding (so a ringtone stops the moment you answer)

  function ac() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "interactive" });
      master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();          // stacked sounds never clip
      comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.15;
      master.connect(comp).connect(ctx.destination);
      applySink();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function applySink() {
    if (ctx && ctx.setSinkId) ctx.setSinkId(sinkId && sinkId !== "default" ? sinkId : "").catch(() => {});
  }

  // XHR works for file:// pages in Electron (fetch may not)
  function loadFile(name) {
    if (buffers.has(name)) return Promise.resolve(buffers.get(name));
    if (loading.has(name)) return loading.get(name);
    const p = new Promise((resolve) => {
      const x = new XMLHttpRequest();
      x.open("GET", "sounds/" + name + ".wav");
      x.responseType = "arraybuffer";
      x.onload = () => {
        if (!x.response || (x.status && x.status !== 200 && x.status !== 0)) return resolve(null);
        ac().decodeAudioData(x.response.slice(0)).then((b) => { buffers.set(name, b); resolve(b); }, () => resolve(null));
      };
      x.onerror = () => resolve(null);
      x.send();
    });
    loading.set(name, p);
    return p;
  }
  // decode everything shortly after start, so the first sound plays without a delay
  setTimeout(() => { new Set(Object.values(MAP)).forEach(loadFile); }, 800);

  function start(buf) {
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain();
    src.connect(g).connect(master);
    src.start();
    src.fade = g;
    return src;
  }
  function track(name, src) {
    if (!playing.has(name)) playing.set(name, new Set());
    playing.get(name).add(src);
    src.onended = () => playing.get(name)?.delete(src);
  }
  function playFile(name) {
    const file = MAP[name], b = buffers.get(file), asked = performance.now();
    if (b) return track(name, start(b));
    // still loading: play it only if it's ready soon, a late ping is worse than none
    loadFile(file).then((bb) => { if (bb && (LOOP_MS[name] ? loops.has(name) : performance.now() - asked < 600)) track(name, start(bb)); });
  }

  const TSSound = {
    prefs: () => (window.TSAudio ? window.TSAudio.settings : { sfxVolume: 0.6, sfx: {} }),
    allowed(name) {
      const p = this.prefs();
      const grp = GROUP[name];
      if (grp && p.sfx && p.sfx[grp] === false) return false;
      if (this.dnd && grp !== "warnings" && name !== "ringback" && name !== "sent") return false; // Do not disturb mutes everything except warnings
      return true;
    },
    dnd: false,
    play(name, force) {
      if (!MAP[name]) return;
      if (!force && !this.allowed(name)) return;
      try {
        ac();
        master.gain.value = Math.max(0, Math.min(1, this.prefs().sfxVolume ?? 0.6)) * 1.6;
        playFile(name);
      } catch {}
    },
    loop(name) {
      if (loops.has(name)) return;
      loops.set(name, setInterval(() => this.play(name), LOOP_MS[name] || 2500));
      this.play(name);
    },
    stop(name) {
      clearInterval(loops.get(name)); loops.delete(name);
      playing.get(name)?.forEach((src) => { try { src.fade.gain.setTargetAtTime(0, ctx.currentTime, 0.015); src.stop(ctx.currentTime + 0.08); } catch {} });  // a short fade, no click
      playing.delete(name);
    },
    stopAll() { [...loops.keys()].forEach((k) => this.stop(k)); },
    setSink(id) { sinkId = id || ""; applySink(); },
    list: () => Object.keys(MAP),
  };
  window.TSSound = TSSound;
})();
