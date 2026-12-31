// ============================================================
// Voice + screen share — peer-to-peer WebRTC (free, no media server).
// Supabase Realtime "broadcast" only carries connection details
// (offers / answers / ICE). Audio and screen video go directly PC→PC.
// Best on the office network; fine for rooms up to ≈ 8–10 people.
//
// v2: listen-only join (no mic), live mic swap (audio mode change
// mid-call), screen share (+ optional computer sound), output device.
//
// v5: mic and signalling open at the same time (faster connect), a dropped
// person is retried for the whole call, a restarted app is recognised at once
// (session id in "hello"), network changes restart ICE, voice gets priority
// and loss protection (Opus + RED), "bye" ends a call without waiting for presence.
//
// v6.1: camera video, and check() finds a connection that is open but carries
// no sound (either way) and sets it up again.
// ============================================================
(function () {
  // STUN finds a direct path (works on the office network). Calls between different networks
  // (home Wi-Fi, mobile data, strict NAT) also need a TURN relay: add ICE_SERVERS to config.json.
  const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  const iceServers = () => window.TS_ICE || STUN;

  class TSVoice {
    /**
     * @param sb     supabase client (signed in)
     * @param me     { id }
     * @param hooks  { onPeers(list), onSpeaking(uid,bool), onShare(uid, MediaStream|null), onCam(uid, MediaStream|null), onRepair(text), expected(): uid[] }
     */
    constructor(sb, me, hooks = {}) {
      this.sb = sb; this.me = me; this.hooks = hooks;
      this.peers = new Map();
      this.chan = null; this.room = null; this.joined = false;
      this.stream = null;      // processed mic stream (may be null = listen only)
      this.screen = null;      // my screen share stream
      this.camera = null;      // my camera stream
      this.muted = false; this.deaf = false;
      this.volume = 1; this.sinkId = "";
      this.ctx = null; this.localAn = null; this.speaking = new Map(); this.lastLoud = new Map();
      this.retries = new Map();   // uid -> how often a connection that never opened was set up again
      this.rebuilds = new Map();  // uid -> how often a silent connection was set up again, and when
      this.shareSids = new Map(); // uid -> stream id of their screen share
      this.loop = null; this.helloTimer = null;
      this.sid = Math.random().toString(36).slice(2);   // this run of the app, so others notice a restart
      this.onNet = () => this.peers.forEach((p) => { if (p.pc.connectionState !== "connected") this.restart(p); });
    }

    /** @param mic  a MediaStream, null (listen only) or a promise of either */
    async join(room, mic) {
      if (this.room) await this.leave();
      this.room = room; this.stream = null; this.joined = false;
      try { this.ctx = new AudioContext(); } catch {}

      const ch = this.sb.channel("voice-" + room, { config: { broadcast: { self: false, ack: false } } });
      this.chan = ch;
      ch.on("broadcast", { event: "hello" }, ({ payload }) => this.onHello(payload));
      ch.on("broadcast", { event: "signal" }, ({ payload }) => this.onSignal(payload));
      ch.on("broadcast", { event: "bye" }, ({ payload }) => { if (!payload?.from) return;
        const p = this.peers.get(payload.from); if (p?.sid && payload.sid && p.sid !== payload.sid) return;   // goodbye from an earlier session
        this.drop(payload.from); this.hooks.onBye && this.hooks.onBye(payload.from); });
      ch.on("broadcast", { event: "share" }, ({ payload }) => this.onShareMsg(payload));
      const subscribed = new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("Voice server timeout")), 12000);
        ch.subscribe((status) => {
          if (status === "SUBSCRIBED") { clearTimeout(t); resolve(); }
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(t); reject(new Error("Voice signalling " + status)); }
        });
      });
      let stream;
      try { [stream] = await Promise.all([mic, subscribed]); }
      catch (e) { if (this.chan === ch) await this.leave(); throw e; }
      if (this.chan !== ch) return false;       // hung up while connecting
      this.stream = stream || null; this.joined = true;
      this.applyMute();
      try { if (this.stream) this.localAn = this.analyser(this.stream); } catch {}
      addEventListener("online", this.onNet);

      this.sayHello();
      // for the whole call: anyone who should be here but isn't connected gets another hello
      this.helloTimer = setInterval(() => {
        const exp = (this.hooks.expected ? this.hooks.expected() : []).filter((u) => u !== this.me.id);
        // a connection that never opened is thrown away and set up again (one side does it, waiting longer each time)
        this.peers.forEach((p, u) => {
          if (p.polite || p.everConnected || p.pc.connectionState === "connected") return;
          const tries = this.retries.get(u) || 0;
          if (Date.now() - p.created > 15000 + tries * 10000) { this.retries.set(u, tries + 1); this.drop(u, true); }
        });
        if (exp.some((u) => !this.peers.has(u))) this.sayHello();
      }, 4000);
      this.loop = setInterval(() => this.measure(), 200);
      this.emit();
      return true;
    }

    sayHello() { this.send("hello", { from: this.me.id, sid: this.sid }); }

    async leave() {
      clearInterval(this.helloTimer); clearInterval(this.loop);
      removeEventListener("online", this.onNet);
      if (this.screen) this.stopShare(true);
      this.stopCamera();
      const chan = this.chan; this.chan = null; this.joined = false;
      const bye = chan ? chan.send({ type: "broadcast", event: "bye", payload: { from: this.me.id, sid: this.sid } }).catch(() => {}) : null;
      // stop hearing each other right away; the goodbye message finishes in the background
      for (const uid of [...this.peers.keys()]) this.drop(uid, true);
      try { this.ctx && this.ctx.close(); } catch {}
      this.room = null; this.stream = null; this.ctx = null; this.localAn = null;
      this.speaking.clear(); this.shareSids.clear(); this.retries.clear(); this.rebuilds.clear();
      this.emit();
      if (chan) {
        await Promise.race([bye, new Promise((r) => setTimeout(r, 1500))]);
        try { await this.sb.removeChannel(chan); } catch {}
      }
    }

    // ---------- mic ----------
    setMuted(b) { this.muted = !!b; this.applyMute(); }
    setDeaf(b) {
      this.deaf = !!b;
      this.peers.forEach((p) => p.audios.forEach((a) => (a.muted = this.deaf)));
      this.applyMute();
    }
    applyMute() { if (this.stream) this.stream.getAudioTracks().forEach((t) => (t.enabled = !(this.muted || this.deaf))); }

    /** Swap the microphone (new device or audio mode) without leaving. */
    async replaceStream(stream) {
      const track = stream ? stream.getAudioTracks()[0] : null;
      this.stream = stream || null;
      this.applyMute();
      try { this.localAn = stream ? this.analyser(stream) : null; } catch {}
      for (const p of this.peers.values()) {
        const tr = p.micTransceiver || p.pc.getTransceivers().find((t) => t.receiver.track && t.receiver.track.kind === "audio" && !p.screenSenders?.includes(t.sender));
        if (!tr) continue;
        try {
          await tr.sender.replaceTrack(track);
          if (track && stream) { try { tr.sender.setStreams(stream); } catch {} }
          const want = track ? "sendrecv" : "recvonly";
          if (tr.direction !== want) tr.direction = want; // triggers renegotiation
        } catch (e) { console.warn("replaceTrack", e); }
      }
    }

    // ---------- output ----------
    setVolume(v) { this.volume = v; this.peers.forEach((p) => p.audios.forEach((a) => (a.volume = Math.max(0, Math.min(1, v))))); }
    setSink(id) { this.sinkId = id && id !== "default" ? id : ""; this.peers.forEach((p) => p.audios.forEach((a) => this.applySink(a))); }
    // a speaker that was unplugged: play on the Windows default instead of nowhere
    applySink(a) { if (a.setSinkId) a.setSinkId(this.sinkId).catch(() => a.setSinkId("").catch(() => {})); }

    // ---------- camera ----------
    startCamera(stream) {
      const old = this.camera; this.camera = stream;
      this.peers.forEach((p) => this.addCam(p));
      if (old && old !== stream) old.getTracks().forEach((t) => t.stop());
      this.tuneCams();
    }
    addCam(p) {
      const track = this.camera && this.camera.getVideoTracks()[0]; if (!track) return;
      if (!p.camTr) { const s = p.pc.addTrack(track, this.camera); p.camTr = p.pc.getTransceivers().find((x) => x.sender === s) || null; return; }
      p.camTr.sender.replaceTrack(track).catch(() => {});
      try { p.camTr.sender.setStreams(this.camera); } catch {}
      if (p.camTr.direction === "recvonly") p.camTr.direction = "sendrecv"; else if (p.camTr.direction === "inactive") p.camTr.direction = "sendonly";
    }
    stopCamera() {
      const s = this.camera; if (!s) return; this.camera = null;
      this.peers.forEach((p) => { const t = p.camTr; if (!t) return;
        t.sender.replaceTrack(null).catch(() => {});
        if (t.direction === "sendrecv") t.direction = "recvonly"; else if (t.direction === "sendonly") t.direction = "inactive"; });
      s.getTracks().forEach((t) => t.stop());
    }
    /** Everyone gets their own copy of the picture, so it gets smaller as the room fills up. Voice always goes first. */
    tuneCams() {
      if (!this.camera) return;
      const n = this.peers.size;
      const q = n <= 1 ? [1500000, 1] : n <= 3 ? [600000, 1.5] : n <= 6 ? [300000, 2] : [150000, 4];
      this.peers.forEach((p) => p.camTr && this.tune(p.camTr.sender, { maxBitrate: q[0], scaleResolutionDownBy: q[1], maxFramerate: 24, priority: "low", networkPriority: "low" }, "balanced"));
    }

    // ---------- self-check: is sound really moving? ----------
    /** Called every 3 s. An open connection always carries packets, even in silence and when muted. */
    async check() {
      if (!this.joined || this.checking) return; this.checking = true;
      try {
        if (this.ctx && this.ctx.state !== "running") this.ctx.resume().catch(() => {});
        const mine = this.stream && this.stream.getAudioTracks()[0];
        for (const p of [...this.peers.values()]) {
          p.audios.forEach((a) => { if (a.srcObject && a.paused) a.play().catch(() => {}); });
          if (p.pc.connectionState !== "connected" || !p.micTransceiver) { p.sentAt = p.gotAt = 0; continue; }
          const now = Date.now(), dir = p.micTransceiver.currentDirection || "";
          if (mine && p.pc.signalingState === "stable" && (p.micTransceiver.sender.track !== mine || !/send/.test(dir))) {
            this.repair("Reconnected your microphone to the call"); await this.replaceStream(this.stream); continue;
          }
          let sent = 0, got = 0;
          (await p.pc.getStats()).forEach((s) => { if (s.kind !== "audio") return; if (s.type === "outbound-rtp") sent += s.packetsSent || 0; if (s.type === "inbound-rtp") got += s.packetsReceived || 0; });
          if (sent !== p.sent || !p.sentAt || !mine) { p.sent = sent; p.sentAt = now; }
          if (got !== p.got || !p.gotAt || !/recv/.test(dir)) { p.got = got; p.gotAt = now; }
          if (now - Math.min(p.sentAt, p.gotAt) > 8500) this.rebuild(p);
        }
      } catch (e) { console.warn("check", e); } finally { this.checking = false; }
    }
    repair(text) { this.hooks.onRepair && this.hooks.onRepair(text); }
    /** Throw one connection away and set it up again, on both sides. */
    rebuild(p) {
      const n = this.rebuilds.get(p.uid) || { n: 0, at: 0 };
      if (Date.now() - n.at < 15000 * (n.n + 1)) return;
      this.rebuilds.set(p.uid, { n: Math.min(n.n + 1, 6), at: Date.now() });
      this.repair("A connection stopped carrying sound and was set up again");
      this.drop(p.uid, true); this.emit();
      this.send("hello", { from: this.me.id, sid: this.sid, to: p.uid, again: true });
    }

    // ---------- screen share ----------
    startShare(stream) {
      this.screen = stream;
      this.send("share", { from: this.me.id, on: true, sid: stream.id });
      this.peers.forEach((p) => this.addScreen(p));
      stream.getVideoTracks().forEach((t) => (t.onended = () => { if (this.screen === stream) { this.stopShare(); this.hooks.onLocalShareEnded && this.hooks.onLocalShareEnded(); } }));
    }
    addScreen(p) {
      if (!this.screen || p.screenSenders) return;
      p.screenSenders = this.screen.getTracks().map((t) => p.pc.addTrack(t, this.screen));
      p.screenSenders.forEach((s) => s.track?.kind === "video" && this.tune(s, { maxBitrate: 3000000 }, "maintain-resolution"));
    }
    stopShare(silent) {
      const s = this.screen; if (!s) return;
      this.screen = null;
      if (!silent) this.send("share", { from: this.me.id, on: false });
      this.peers.forEach((p) => {
        (p.screenSenders || []).forEach((snd) => { try { p.pc.removeTrack(snd); } catch {} });
        p.screenSenders = null;
      });
      s.getTracks().forEach((t) => t.stop());
    }
    onShareMsg({ from, on, sid }) {
      if (!from || from === this.me.id) return;
      if (on) this.shareSids.set(from, sid);
      else {
        this.shareSids.delete(from);
        const p = this.peers.get(from);
        if (p) { p.screen = null; const a = p.audios.get(sid); if (a) { a.srcObject = null; } }
        this.hooks.onShare && this.hooks.onShare(from, null);
      }
    }

    /** One connection detail for one person. sid = this app session, cid = this connection, rcid = theirs. */
    signal(p, body) { return this.send("signal", { from: this.me.id, to: p.uid, sid: this.sid, cid: p.cid, rcid: p.rcid || undefined, ...(body.desc ? { cam: this.camera?.id || null } : {}), ...body }); }
    send(event, payload) {
      if (!this.chan) return Promise.resolve();
      return this.chan.send({ type: "broadcast", event, payload });
    }

    // ---------- peers ----------
    peer(uid) {
      let p = this.peers.get(uid);
      if (p) return p;
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      p = { uid, pc, polite: this.me.id < uid, makingOffer: false, ignoreOffer: false, tracks: false, cands: [],
            audios: new Map(), an: null, micSid: null, screen: null, screenSenders: null, micTransceiver: null,
            camTr: null, cam: null, camSid: null, sent: 0, got: 0, sentAt: 0, gotAt: 0,
            state: "connecting", failTimer: null, iceTimer: null, sid: null, created: Date.now(),
            cid: Math.random().toString(36).slice(2), rcid: null, answering: false };
      this.peers.set(uid, p);

      pc.onicecandidate = ({ candidate }) => { if (candidate) this.signal(p, { cand: candidate.toJSON() }); };
      pc.onnegotiationneeded = async () => {
        try {
          p.makingOffer = true;
          await pc.setLocalDescription();
          this.signal(p, { desc: pc.localDescription.toJSON() });
        } catch (e) { console.warn("negotiation", e); }
        finally { p.makingOffer = false; }
      };
      pc.ontrack = ({ streams, track }) => this.onTrack(p, track, (streams && streams[0]) || new MediaStream([track]));
      pc.onconnectionstatechange = () => {
        const s = pc.connectionState;
        p.state = s === "connected" ? "connected" : (s === "failed" || s === "disconnected") ? "reconnecting" : "connecting";
        clearTimeout(p.iceTimer);
        if (s === "connected") { p.everConnected = true; this.retries.delete(uid); clearTimeout(p.failTimer); p.failTimer = null; if (p.micTransceiver) this.tune(p.micTransceiver.sender); this.tuneCams(); }
        if (s === "failed") this.restart(p);
        // a short Wi-Fi hiccup heals by itself; after 2 s look for a new path
        if (s === "disconnected") p.iceTimer = setTimeout(() => { if (pc.connectionState === "disconnected") this.restart(p); }, 2000);
        if ((s === "failed" || s === "disconnected") && !p.failTimer) p.failTimer = setTimeout(() => { if (pc.connectionState !== "connected") this.drop(uid); }, 15000);
        if (s === "closed") this.drop(uid);
        this.emit();
      };
      this.emit();
      return p;
    }

    /** Look for a new network path. Only one side starts it, so the two don't collide. */
    restart(p) { if (!p.polite || p.pc.connectionState === "failed") { try { p.pc.restartIce(); } catch {} } }

    /** Voice goes first when the network is busy; high fidelity gets more room than speech. */
    async tune(sender, extra, degradation) {
      try {
        const q = sender.getParameters();
        if (!q.encodings || !q.encodings.length) return;
        const hifi = window.TSAudio && TSAudio.settings.mode === "hifi";
        Object.assign(q.encodings[0], extra || { maxBitrate: hifi ? 128000 : 40000, priority: "high", networkPriority: "high" });
        if (degradation) q.degradationPreference = degradation;
        await sender.setParameters(q);
      } catch {}
    }
    /** Prefer RED (sends each voice packet twice) so a lost packet isn't heard. */
    protect(tr) {
      try {
        const all = RTCRtpReceiver.getCapabilities("audio").codecs;
        const red = all.filter((c) => /\/red$/i.test(c.mimeType));
        if (tr && red.length) tr.setCodecPreferences([...red, ...all.filter((c) => !red.includes(c))]);
      } catch {}
    }

    onTrack(p, track, stream) {
      const isScreenStream = this.shareSids.get(p.uid) === stream.id || stream.getVideoTracks().length > 0;
      if (track.kind === "video" && p.camSid && stream.id === p.camSid) {
        p.cam = stream; this.hooks.onCam && this.hooks.onCam(p.uid, stream);
        return;                                       // switched off by the next description (camOff)
      }
      if (track.kind === "video") {
        p.screen = stream;
        this.hooks.onShare && this.hooks.onShare(p.uid, stream);
        const gone = () => { if (p.screen === stream && !stream.getVideoTracks().some((t) => t.readyState === "live" && !t.muted)) { p.screen = null; this.hooks.onShare && this.hooks.onShare(p.uid, null); } };
        track.onended = gone;
        stream.onremovetrack = gone;
        return;
      }
      let a = p.audios.get(stream.id);
      if (!a) { a = new Audio(); a.autoplay = true; p.audios.set(stream.id, a); this.applySink(a); }
      a.srcObject = stream; a.muted = this.deaf; a.volume = Math.max(0, Math.min(1, this.volume));
      a.play().catch(() => {});
      if (!isScreenStream && (!p.micSid || p.micSid === stream.id)) {
        p.micSid = stream.id;
        try { p.an = this.analyser(stream); } catch {}
      }
    }

    /** Which video is the camera comes with every description, so it is known before the picture arrives. */
    camOff(p, cam) {
      if (cam === undefined) return;
      const was = p.cam; p.camSid = cam;
      if (was && was.id !== cam) { p.cam = null; this.hooks.onCam && this.hooks.onCam(p.uid, null); }
    }
    addTracks(p) {
      if (!p.tracks) {
        p.tracks = true;
        const t = this.stream && this.stream.getAudioTracks()[0];
        if (t) { const s = p.pc.addTrack(t, this.stream); p.micTransceiver = p.pc.getTransceivers().find((x) => x.sender === s) || null; }
        else p.micTransceiver = p.pc.addTransceiver("audio", { direction: "recvonly" });
        this.protect(p.micTransceiver);
      }
      this.addScreen(p); this.addCam(p);
    }

    onHello({ from, sid, to, again }) {
      if (!from || from === this.me.id || !this.joined || (to && to !== this.me.id)) return;
      if (this.screen) this.send("share", { from: this.me.id, on: true, sid: this.screen.id });
      const old = this.peers.get(from);
      const restarted = old && sid && old.sid && old.sid !== sid;   // they closed the app and came back
      if (old && sid && !old.sid) old.sid = sid;
      if (old && !restarted && !again && old.pc.connectionState === "connected") return;
      if (old && !restarted && !again && Date.now() - old.created < 10000) return;
      if (old) this.drop(from, true);
      const p = this.peer(from); p.sid = sid || null;
      this.addTracks(p);
    }

    async onSignal({ from, to, desc, cand, sid, cid, rcid, cam }) {
      if (to !== this.me.id || !this.joined) return;
      let p = this.peers.get(from);
      if (!p && desc?.type !== "offer") return;      // a late message from someone who already left
      // Messages about an earlier connection must not touch the current one (quick re-join, restarted app).
      if (p && desc?.type === "offer") {
        if ((sid && p.sid && p.sid !== sid) || (cid && p.rcid && p.rcid !== cid)) { this.drop(from, true); p = null; }
      } else if (p) {
        if (desc && rcid && rcid !== p.cid) return;
        if (cand && cid && p.rcid && p.rcid !== cid) return;
      }
      if (!p) p = this.peer(from);
      if (sid && !p.sid) p.sid = sid;
      const pc = p.pc;
      try {
        if (desc) {
          const collision = desc.type === "offer" && (p.makingOffer || (pc.signalingState !== "stable" && !p.answering));
          p.ignoreOffer = !p.polite && collision;
          if (p.ignoreOffer) return;
          if (cid) p.rcid = cid;
          if (collision) await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
          this.camOff(p, cam);
          p.answering = desc.type === "answer";
          try { await pc.setRemoteDescription(desc); } finally { p.answering = false; }
          if (desc.type === "offer" && !p.tracks) {
            // answer side: reuse the transceiver the offer created for the mic
            p.tracks = true;
            const tr = pc.getTransceivers().find((x) => x.receiver.track && x.receiver.track.kind === "audio" && !x.sender.track);
            const t = this.stream && this.stream.getAudioTracks()[0];
            if (tr) {
              p.micTransceiver = tr; this.protect(tr);
              if (t) { await tr.sender.replaceTrack(t); try { tr.sender.setStreams(this.stream); } catch {} tr.direction = "sendrecv"; }
              else tr.direction = "recvonly";
            } else if (t) { const s = pc.addTrack(t, this.stream); p.micTransceiver = pc.getTransceivers().find((x) => x.sender === s) || null; }
            this.addScreen(p); this.addCam(p);
          }
          if (desc.type === "offer") {
            await pc.setLocalDescription();
            this.signal(p, { desc: pc.localDescription.toJSON() });
          }
          for (const c of p.cands.splice(0)) if (!c.cid || !p.rcid || c.cid === p.rcid) await pc.addIceCandidate(c.cand).catch(() => {});
        } else if (cand) {
          if (!pc.remoteDescription) p.cands.push({ cand, cid });
          else await pc.addIceCandidate(cand).catch((e) => { if (!p.ignoreOffer) console.warn(e); });
        }
      } catch (e) { console.warn("signal", e); }
    }

    drop(uid, silent) {
      const p = this.peers.get(uid);
      if (!p) return;
      clearTimeout(p.failTimer); clearTimeout(p.iceTimer);
      p.pc.onconnectionstatechange = p.pc.onnegotiationneeded = p.pc.onicecandidate = p.pc.ontrack = null;
      try { p.pc.close(); } catch {}
      p.audios.forEach((a) => { a.srcObject = null; });
      const hadScreen = !!p.screen;
      this.peers.delete(uid);
      this.speaking.delete(uid);
      if (hadScreen && this.hooks.onShare) this.hooks.onShare(uid, null);
      if (p.cam && this.hooks.onCam) this.hooks.onCam(uid, null);
      this.tuneCams();
      if (!silent) this.emit();
    }

    // ---------- speaking indicator ----------
    analyser(stream) {
      if (!this.ctx) return null;
      const src = this.ctx.createMediaStreamSource(stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 512; an.smoothingTimeConstant = 0.4;
      src.connect(an);
      return { an, buf: new Uint8Array(an.fftSize) };
    }
    level(a) {
      if (!a) return 0;
      a.an.getByteTimeDomainData(a.buf);
      let sum = 0;
      for (let i = 0; i < a.buf.length; i++) { const v = (a.buf[i] - 128) / 128; sum += v * v; }
      return Math.sqrt(sum / a.buf.length);
    }
    myLevel() { return this.muted || this.deaf ? 0 : this.level(this.localAn); }
    measure() {
      const now = Date.now();
      const set = (uid, loud) => {
        if (loud) this.lastLoud.set(uid, now);
        const on = now - (this.lastLoud.get(uid) || 0) < 450;   // don't flicker between words
        const was = this.speaking.get(uid) || false;
        if (was !== on) { this.speaking.set(uid, on); this.hooks.onSpeaking && this.hooks.onSpeaking(uid, on); }
      };
      set(this.me.id, !(this.muted || this.deaf) && this.level(this.localAn) > 0.03);
      this.peers.forEach((p) => set(p.uid, !this.deaf && this.level(p.an) > 0.03));
    }

    emit() {
      this.hooks.onPeers && this.hooks.onPeers([...this.peers.values()].map((p) => ({ uid: p.uid, state: p.state, sharing: !!p.screen })));
    }
  }

  TSVoice.iceServers = iceServers;
  window.TSVoice = TSVoice;
})();
