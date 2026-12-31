// ============================================================
// Audio — microphone modes + device settings.
//   Voice isolation  browser noise suppression + voice band filter + compressor + noise gate
//                    (keeps your voice, cuts keyboard, fans, people talking behind you)
//   Standard         browser noise suppression + gentle compressor
//   Low              only echo cancellation (natural sound, quiet rooms)
//   High fidelity    all processing off — music / instrument / audio demos
// The processed mic is a WebAudio graph → MediaStreamDestination, so mode,
// gain and gate can change live without dropping the call.
// ============================================================
(function () {
  const KEY = "dg:audio";
  const DEFAULTS = {
    mode: "isolation",     // isolation | standard | low | hifi
    input: "default",
    inputLabel: "",        // Windows can give the same microphone a new id: the name finds it again
    output: "default",
    camera: "default",
    echo: true,
    agc: true,
    gain: 1.0,             // 0.5 – 2.0
    gate: 0.5,             // noise gate sensitivity 0 (off) – 1 (strict)
    volume: 1.0,           // people's voices
    sfxVolume: 0.6,        // app sounds
    sfx: { dms: true, mentions: true, everyone: true, messages: true, calls: true, meetings: true, channels: true, warnings: true },
    moveBanners: true,     // top banner when people move between rooms
    lite: null,            // reduce effects (null = automatic on low-end PCs)
    shareAudio: false,
  };
  const load = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return { ...DEFAULTS, ...v, sfx: { ...DEFAULTS.sfx, ...(v.sfx || {}) } }; }
    catch { return { ...DEFAULTS }; }
  };

  const MODES = {
    isolation: { label: "Voice isolation", hint: "Only your voice. Removes keyboard, fans and people talking near you." },
    standard:  { label: "Standard",        hint: "Normal noise suppression for most rooms." },
    low:       { label: "Low",             hint: "Very light processing. Use in a quiet room." },
    hifi:      { label: "High fidelity",   hint: "No processing. For music or playing audio to the room. Use headphones." },
  };

  function constraintsFor(s) {
    const dev = s.input && s.input !== "default" ? { deviceId: { exact: s.input } } : {};
    const base = { channelCount: 1, sampleRate: 48000, ...dev };
    switch (s.mode) {
      case "hifi":     return { ...base, channelCount: 2, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      case "low":      return { ...base, echoCancellation: s.echo, noiseSuppression: false, autoGainControl: s.agc };
      case "standard": return { ...base, echoCancellation: s.echo, noiseSuppression: true, autoGainControl: s.agc };
      default:         return { ...base, echoCancellation: true, noiseSuppression: true, autoGainControl: s.agc, voiceIsolation: true };
    }
  }

  // The gate runs on the audio thread. As a timer on the page it slowed to once a second when the
  // window was minimised and cut the start of words. It also looks 6 ms ahead, so the first sound
  // of a word gets through whole.
  const GATE = `registerProcessor("ts-gate", class extends AudioWorkletProcessor {
    constructor(o) { super(); const p = o.processorOptions;
      this.open = Math.pow(10, p.threshold / 20); this.close = this.open * 0.6; this.floor = p.floor;
      this.env = 0; this.g = 1; this.hold = 0; this.isOpen = true;
      this.buf = new Float32Array(Math.round(sampleRate * 0.006)); this.i = 0;
      this.rel = Math.exp(-1 / (sampleRate * 0.02)); this.up = 1 - Math.exp(-1 / (sampleRate * 0.0015)); this.down = 1 - Math.exp(-1 / (sampleRate * 0.06)); }
    process(ins, outs) { const x = ins[0][0], y = outs[0][0]; if (!y) return true;
      for (let n = 0; n < y.length; n++) { const v = x ? x[n] : 0, a = Math.abs(v) * 0.7071;
        this.env = a > this.env ? a : this.env * this.rel;
        if (this.env > this.open) { this.isOpen = true; this.hold = sampleRate * 0.3; }
        else if (this.env > this.close && this.isOpen) this.hold = Math.max(this.hold, sampleRate * 0.1);
        else if (this.hold > 0) this.hold--; else this.isOpen = false;
        const t = this.isOpen ? 1 : this.floor; this.g += (t - this.g) * (t > this.g ? this.up : this.down);
        y[n] = this.buf[this.i] * this.g; this.buf[this.i] = v; this.i = (this.i + 1) % this.buf.length; }
      return true; } });`;
  let gateUrl = "";
  const gateModule = (ctx) => ctx.audioWorklet.addModule(gateUrl || (gateUrl = URL.createObjectURL(new Blob([GATE], { type: "text/javascript" }))));

  const rmsDb = (an, buf) => {
    an.getFloatTimeDomainData(buf);
    let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const r = Math.sqrt(sum / buf.length);
    return r > 0 ? 20 * Math.log10(r) : -120;
  };

  // A stuck driver can leave getUserMedia waiting forever, so every request gets 8 seconds.
  function getMic(audio) {
    return new Promise((resolve, reject) => {
      let late = false;
      const t = setTimeout(() => { late = true; reject(Object.assign(new Error("The microphone didn't answer"), { name: "NotReadableError" })); }, 8000);
      navigator.mediaDevices.getUserMedia({ audio, video: false }).then(
        (st) => { if (late) return st.getTracks().forEach((x) => x.stop()); clearTimeout(t); resolve(st); },
        (e) => { clearTimeout(t); if (!late) reject(e); });
    });
  }

  const TSAudio = {
    settings: load(),
    MODES,
    save(patch) {
      Object.assign(this.settings, patch || {});
      try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch {}
      this.listeners.forEach((fn) => { try { fn(this.settings); } catch {} });
    },
    listeners: new Set(),
    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },

    async devices() {
      try {
        const all = await navigator.mediaDevices.enumerateDevices();
        const pick = (k) => all.filter((d) => d.kind === k).map((d, i) => ({ id: d.deviceId, label: d.label || (k === "audioinput" ? `Microphone ${i + 1}` : `Speaker ${i + 1}`) }));
        return { inputs: pick("audioinput"), outputs: pick("audiooutput"), cameras: all.filter((d) => d.kind === "videoinput").map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` })) };
      } catch { return { inputs: [], outputs: [], cameras: [] }; }
    },
    /** What Windows calls the default microphone right now ("Default - Headset (Jabra)"). */
    async defaultInput() { return (await this.devices()).inputs.find((d) => d.id === "default")?.label || ""; },

    /** Open a microphone, trying simpler and simpler requests. Some drivers refuse the first ones. */
    async openRaw(s) {
      let last;
      if (s.input !== "default") {
        const { inputs } = await this.devices();
        if (inputs.length && !inputs.some((d) => d.id === s.input)) {
          const same = s.inputLabel && inputs.find((d) => d.label === s.inputLabel);
          s = { ...s, input: same ? same.id : "default" };
        }
      }
      const tries = [constraintsFor(s)];
      if (s.input !== "default") tries.push({ deviceId: { exact: s.input } }, constraintsFor({ ...s, input: "default" }));
      tries.push(true);
      for (const audio of tries) {
        try { return await getMic(audio); }
        catch (e) { last = e; if (e.name === "NotAllowedError") break; }
      }
      throw last;
    },

    /**
     * Is a microphone that sounds silent really dead? Listens to it for a moment without any processing.
     * @returns {Promise<number>} loudest sample, 0..1 (exactly 0 = the device sends nothing: hardware mute or a broken driver)
     */
    async probe(deviceId, ms = 1200) {
      const st = await getMic({ ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false });
      const ctx = new AudioContext();
      try {
        const an = ctx.createAnalyser(); an.fftSize = 8192; ctx.createMediaStreamSource(st).connect(an);
        await ctx.resume().catch(() => {});
        const buf = new Float32Array(8192); let pk = 0;
        for (const end = Date.now() + ms; Date.now() < end;) { await new Promise((r) => setTimeout(r, 100)); an.getFloatTimeDomainData(buf); for (const v of buf) if (Math.abs(v) > pk) pk = Math.abs(v); }
        return pk;
      } finally { st.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); }
    },

    /** Open the camera. Falls back to whatever the camera can do. */
    async openCamera() {
      const id = this.settings.camera, base = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } };
      const tries = [...(id && id !== "default" ? [{ ...base, deviceId: { exact: id } }] : []), base, true];
      let last;
      for (const video of tries) { try { return await navigator.mediaDevices.getUserMedia({ video, audio: false }); } catch (e) { last = e; if (e.name === "NotAllowedError") break; } }
      throw last;
    },

    /**
     * Open the microphone with the current settings.
     * @returns {Promise<{stream, raw, level():number, setGain(n), release()}>}
     */
    async acquire(overrides) {
      const s = { ...this.settings, ...(overrides || {}) };
      const raw = await this.openRaw(s);
      const defLabel = await this.defaultInput();
      const ctx = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 });
      const src = ctx.createMediaStreamSource(raw);
      const gainIn = ctx.createGain(); gainIn.gain.value = s.gain;
      src.connect(gainIn);      // was missing up to 4.4: calls connected but nobody could be heard
      const chainEnd = (() => {
        let n = gainIn;
        const add = (node) => { n.connect(node); n = node; return node; };
        if (s.mode === "isolation") {
          const hp = add(ctx.createBiquadFilter()); hp.type = "highpass"; hp.frequency.value = 110; hp.Q.value = 0.7;
          const lo = add(ctx.createBiquadFilter()); lo.type = "lowshelf"; lo.frequency.value = 200; lo.gain.value = -3;
          const pr = add(ctx.createBiquadFilter()); pr.type = "peaking"; pr.frequency.value = 3200; pr.Q.value = 0.9; pr.gain.value = 3;
          const lp = add(ctx.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 11000; lp.Q.value = 0.7;
          const cp = add(ctx.createDynamicsCompressor()); cp.threshold.value = -26; cp.knee.value = 12; cp.ratio.value = 4; cp.attack.value = 0.004; cp.release.value = 0.22;
        } else if (s.mode === "standard") {
          const hp = add(ctx.createBiquadFilter()); hp.type = "highpass"; hp.frequency.value = 80;
          const cp = add(ctx.createDynamicsCompressor()); cp.threshold.value = -22; cp.ratio.value = 2.5; cp.attack.value = 0.006; cp.release.value = 0.25;
        } else if (s.mode === "low") {
          const hp = add(ctx.createBiquadFilter()); hp.type = "highpass"; hp.frequency.value = 60;
        }
        return n;
      })();

      // noise gate (voice isolation + standard)
      const useGate = (s.mode === "isolation" || s.mode === "standard") && s.gate > 0;
      const dest = ctx.createMediaStreamDestination();
      let gate = null;
      if (useGate) {
        try {
          await gateModule(ctx);
          gate = new AudioWorkletNode(ctx, "ts-gate", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: {
            threshold: -72 + 36 * Math.max(0, Math.min(1, s.gate)),   // sensitivity 0..1 → -72 … -36 dB
            floor: s.mode === "isolation" ? 0.0001 : 0.06,
          } });
        } catch (e) { console.warn("noise gate off:", e.message); }
      }
      const tail = gate ? chainEnd.connect(gate) : chainEnd;
      tail.connect(dest);
      const postAn = ctx.createAnalyser(); postAn.fftSize = 1024; tail.connect(postAn);
      const postBuf = new Float32Array(postAn.fftSize);

      // straight from the microphone: tells a dead device apart from a broken processing chain
      const rawAn = ctx.createAnalyser(); rawAn.fftSize = 2048; src.connect(rawAn);
      const rawBuf = new Float32Array(rawAn.fftSize);
      // "direct" skips all processing: used when the chain itself has stopped working
      const out = s.direct ? new MediaStream([raw.getAudioTracks()[0].clone()]) : dest.stream;
      const info = raw.getAudioTracks()[0]?.getSettings?.() || {};
      // keep the raw track's enabled flag in sync so the OS mic light matches mute
      const handle = {
        onLost: null,          // called when the microphone is unplugged
        ctx, defLabel, deviceId: info.deviceId || "", label: raw.getAudioTracks()[0]?.label || "", direct: !!s.direct,
        /** Loudest sample from the device in the last 40 ms. Exactly 0 = nothing at all. */
        rawPeak() { rawAn.getFloatTimeDomainData(rawBuf); let pk = 0; for (const v of rawBuf) if (Math.abs(v) > pk) pk = Math.abs(v); return pk; },
        outDb() { return s.direct ? 0 : rmsDb(postAn, postBuf); },
        stream: out, raw, mode: s.mode, nodes: [src, dest],   // referenced here so they live as long as the call
        level() { // 0..1 for meters
          const db = rmsDb(postAn, postBuf);
          return Math.max(0, Math.min(1, (db + 60) / 50));
        },
        setGain(v) { gainIn.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
        setEnabled(on) { out.getAudioTracks().forEach((t) => (t.enabled = on)); },
        release() {
          raw.getTracks().forEach((t) => t.stop());
          out.getTracks().forEach((t) => t.stop());
          ctx.close().catch(() => {});
        },
      };
      raw.getAudioTracks()[0]?.addEventListener("ended", () => handle.onLost?.());
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return handle;
    },
  };
  window.TSAudio = TSAudio;
})();
