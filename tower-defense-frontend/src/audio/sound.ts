// Synthesized sound effects (Web Audio, no files). Each tower has its own short, recognizable sound; limits in
// limits.ts and a compressor keep a busy wave readable. The scream bypasses the compressor: it's meant to be loud.
import { Limiter, note, randomNote } from "./limits";

const MUTE_KEY = "td-muted";

/** Soft-to-hard clipping curve for the gunshot. */
const GUN_CURVE = (() => {
  const c = new Float32Array(1024);
  for (let i = 0; i < c.length; i++) {
    const x = (i / (c.length - 1)) * 2 - 1;
    c[i] = Math.tanh(x * 6);
  }
  return c;
})();

export class Sound {
  private ctx: AudioContext | null = null;
  private fx!: GainNode; // effects bus -> compressor -> master
  private loud!: GainNode; // scream, trumpet: straight to master
  private master!: GainNode;
  private noise!: AudioBuffer;
  private limiter = new Limiter();
  private laser: { osc: OscillatorNode; gain: GainNode } | null = null;
  private flame: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";

  /** Browsers only allow audio after a click or key press: call this from one. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(this.master);
    this.fx = ctx.createGain();
    this.fx.gain.value = 0.55;
    this.fx.connect(comp);
    this.loud = ctx.createGain();
    this.loud.gain.value = 1;
    this.loud.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** True while the browser is holding sound back (no click or key press on this page yet). */
  get blocked(): boolean {
    return !this.ctx || this.ctx.state !== "running";
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  // ----------------------------------------------------------------------------------- helpers
  private ok(kind: string, length: number): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== "running") return null;
    return this.limiter.allow(kind, ctx.currentTime, length) ? ctx : null;
  }

  /** A gain envelope into a stereo pan, ending at `bus`. */
  private voice(ctx: AudioContext, peak: number, attack: number, decay: number, pan: number, bus: AudioNode) {
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    g.connect(p).connect(bus);
    return g;
  }

  private osc(ctx: AudioContext, type: OscillatorType, f0: number, f1: number, len: number, out: AudioNode) {
    const o = ctx.createOscillator();
    const t = ctx.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    o.connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
    return o;
  }

  private noiseBurst(ctx: AudioContext, filter: BiquadFilterType, f0: number, f1: number, q: number, len: number, out: AudioNode) {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = ctx.createBiquadFilter();
    const t = ctx.currentTime;
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
    src.connect(f).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + len + 0.05);
  }

  // ------------------------------------------------------------------------------- tower sounds
  /** pan: -1 (left of the screen) .. 1 (right). */
  play(kind: string, pan = 0) {
    switch (kind) {
      case "gun": { // a gunshot, not a tick (owner): distorted low blast + short crack + rumble tail
        const ctx = this.ok(kind, 0.05);
        if (!ctx) return;
        const shot = this.voice(ctx, 0.7, 0.001, 0.2, pan, this.fx);
        const grit = ctx.createWaveShaper(); // hard clipping makes it a bang
        grit.curve = GUN_CURVE;
        grit.connect(shot);
        this.noiseBurst(ctx, "lowpass", 3200, 260, 0.8, 0.16, grit);
        this.osc(ctx, "sine", note("G2"), note("C1"), 0.14, grit);
        this.noiseBurst(ctx, "bandpass", 2000, 1200, 1.5, 0.03, this.voice(ctx, 0.25, 0.001, 0.03, pan, this.fx));
        this.noiseBurst(ctx, "lowpass", 500, 120, 0.7, 0.3, this.voice(ctx, 0.22, 0.02, 0.3, pan, this.fx));
        break;
      }
      case "shatter": { // glass shattering: a crash, then shards tinkling down (mid pitches, C major)
        const ctx = this.ok(kind, 0.12);
        if (!ctx) return;
        this.noiseBurst(ctx, "bandpass", 2600, 900, 0.9, 0.35, this.voice(ctx, 0.5, 0.001, 0.35, pan, this.fx));
        this.osc(ctx, "sine", note("G2"), note("C1"), 0.35, this.voice(ctx, 0.45, 0.003, 0.35, pan, this.fx));
        const shards = ["C6", "G5", "E6", "D6", "A5", "C6", "G5"];
        shards.forEach((n, i) => {
          const when = 40 + i * 45 + Math.random() * 35;
          setTimeout(() => {
            if (!this.ctx) return;
            const f = note(n);
            this.osc(this.ctx, "triangle", f, f, 0.12, this.voice(this.ctx, 0.07 * (1 - i / 9), 0.001, 0.12, pan, this.fx));
            this.noiseBurst(this.ctx, "highpass", 3500, 2500, 1, 0.04, this.voice(this.ctx, 0.08, 0.001, 0.04, pan, this.fx));
          }, when);
        });
        break;
      }
      case "cannon": { // low thump
        const ctx = this.ok(kind, 0.3);
        if (!ctx) return;
        this.osc(ctx, "sine", note("C3"), note("C2"), 0.28, this.voice(ctx, 0.8, 0.004, 0.28, pan, this.fx));
        this.noiseBurst(ctx, "lowpass", 900, 200, 0.8, 0.12, this.voice(ctx, 0.25, 0.002, 0.1, pan, this.fx));
        break;
      }
      case "boom": { // muffled explosion
        const ctx = this.ok(kind, 0.5);
        if (!ctx) return;
        this.noiseBurst(ctx, "lowpass", 1400, 120, 0.9, 0.5, this.voice(ctx, 0.55, 0.005, 0.5, pan, this.fx));
        this.osc(ctx, "sine", note("C2"), note("C1"), 0.35, this.voice(ctx, 0.5, 0.005, 0.35, pan, this.fx));
        break;
      }
      case "rocket": { // rising whoosh
        const ctx = this.ok(kind, 0.45);
        if (!ctx) return;
        this.noiseBurst(ctx, "bandpass", 500, 2600, 2.5, 0.42, this.voice(ctx, 0.35, 0.06, 0.38, pan, this.fx));
        break;
      }
      case "ice": { // a whoosh (owner: the chime was too high and annoying): airy noise sweeping up then away
        const ctx = this.ok(kind, 0.4);
        if (!ctx) return;
        this.noiseBurst(ctx, "bandpass", 350, 1100, 1.4, 0.38, this.voice(ctx, 0.32, 0.08, 0.32, pan, this.fx));
        this.osc(ctx, "sine", note("G3"), note("C3"), 0.3, this.voice(ctx, 0.06, 0.05, 0.25, pan, this.fx)); // a hint of cold tone
        break;
      }
      case "frost": { // the burst: a soft icy crunch, not a whistle
        const ctx = this.ok(kind, 0.5);
        if (!ctx) return;
        this.noiseBurst(ctx, "bandpass", 1400, 500, 1.0, 0.4, this.voice(ctx, 0.22, 0.01, 0.4, pan, this.fx));
        this.osc(ctx, "triangle", note("E4"), note("C4"), 0.25, this.voice(ctx, 0.05, 0.005, 0.25, pan, this.fx));
        break;
      }
      case "slime": { // wet bloop
        const ctx = this.ok(kind, 0.2);
        if (!ctx) return;
        this.osc(ctx, "sine", note("G4"), note("G2"), 0.18, this.voice(ctx, 0.45, 0.004, 0.18, pan, this.fx));
        break;
      }
      case "plague": { // two bubbling blips
        const ctx = this.ok(kind, 0.3);
        if (!ctx) return;
        const out = this.voice(ctx, 0.3, 0.004, 0.28, pan, this.fx);
        const o = this.osc(ctx, "triangle", note("E3"), note("G3"), 0.26, out);
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 22;
        depth.gain.value = 60;
        lfo.connect(depth).connect(o.frequency);
        lfo.start();
        lfo.stop(ctx.currentTime + 0.3);
        break;
      }
      case "oil": { // low glug
        const ctx = this.ok(kind, 0.35);
        if (!ctx) return;
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 500;
        f.connect(this.voice(ctx, 0.4, 0.01, 0.32, pan, this.fx));
        this.osc(ctx, "square", note("G2"), note("E2"), 0.14, f);
        setTimeout(() => this.ctx && this.osc(this.ctx, "square", note("E2"), note("C2"), 0.14, f), 150);
        break;
      }
      case "die": { // soft cartoon "splat": a falling squeak and a wet thud, quiet so swarms don't drown the towers
        const ctx = this.ok(kind, 0.25);
        if (!ctx) return;
        const f0 = randomNote(5, 6); // a different pitch each time, always in key
        this.osc(ctx, "triangle", f0, f0 / 2, 0.16, this.voice(ctx, 0.14, 0.003, 0.16, pan, this.fx));
        this.noiseBurst(ctx, "lowpass", 900, 250, 1, 0.14, this.voice(ctx, 0.2, 0.004, 0.14, pan, this.fx));
        break;
      }
      case "build": { // machinery: a motor winding up under a run of ratchet clanks, then a heavy clunk
        const ctx = this.ok(kind, 1.1);
        if (!ctx) return;
        const motor = ctx.createBiquadFilter();
        motor.type = "lowpass";
        motor.frequency.value = 600;
        motor.connect(this.voice(ctx, 0.18, 0.08, 0.85, pan, this.fx));
        this.osc(ctx, "sawtooth", note("C2"), note("C3"), 0.9, motor);
        this.osc(ctx, "square", note("G2"), note("G3"), 0.9, motor);
        for (let i = 0; i < 7; i++) { // ratchet: metallic ticks speeding up
          const at = 0.05 + i * (0.12 - i * 0.008);
          setTimeout(() => {
            if (!this.ctx) return;
            this.noiseBurst(this.ctx, "bandpass", 2400 + i * 120, 2000, 6, 0.035, this.voice(this.ctx, 0.3, 0.001, 0.04, pan, this.fx));
            this.osc(this.ctx, "square", note("C6"), note("G5"), 0.03, this.voice(this.ctx, 0.06, 0.001, 0.03, pan, this.fx));
          }, at * 1000);
        }
        setTimeout(() => { // clunk: it locks into place
          if (!this.ctx) return;
          this.osc(this.ctx, "sine", note("C3"), note("C2"), 0.22, this.voice(this.ctx, 0.6, 0.003, 0.22, pan, this.fx));
          this.noiseBurst(this.ctx, "lowpass", 1500, 300, 1, 0.1, this.voice(this.ctx, 0.35, 0.002, 0.1, pan, this.fx));
          this.osc(this.ctx, "triangle", note("E6"), note("E6"), 0.25, this.voice(this.ctx, 0.05, 0.002, 0.25, pan, this.fx)); // metal ring
        }, 850);
        break;
      }
      case "blaze": { // an oil slick goes up: a big low WHOOMP and a roar of flame
        const ctx = this.ok(kind, 1.3);
        if (!ctx) return;
        this.osc(ctx, "sine", note("G2"), note("C1"), 0.5, this.voice(ctx, 0.9, 0.01, 0.5, pan, this.fx));
        this.noiseBurst(ctx, "lowpass", 300, 2400, 0.8, 1.2, this.voice(ctx, 0.5, 0.12, 1.1, pan, this.fx));
        break;
      }
      case "zap": { // electric zap
        const ctx = this.ok(kind, 0.2);
        if (!ctx) return;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 1800;
        f.Q.value = 1.2;
        f.connect(this.voice(ctx, 0.32, 0.002, 0.18, pan, this.fx));
        const o = this.osc(ctx, "sawtooth", note("C2"), note("G1"), 0.18, f);
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.type = "square";
        lfo.frequency.value = 55;
        depth.gain.value = 400;
        lfo.connect(depth).connect(o.frequency);
        lfo.start();
        lfo.stop(ctx.currentTime + 0.2);
        this.noiseBurst(ctx, "highpass", 4000, 3000, 0.7, 0.12, this.voice(ctx, 0.12, 0.002, 0.1, pan, this.fx));
        break;
      }
    }
  }

  /** Laser hum and flamethrower roar: one voice each, a little louder with more towers firing. */
  loops(laser: number, flame: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    if (!this.laser) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const f = ctx.createBiquadFilter();
      osc.type = "sawtooth";
      osc.frequency.value = note("C4");
      f.type = "bandpass";
      f.frequency.value = note("C6");
      f.Q.value = 6;
      gain.gain.value = 0;
      osc.connect(f).connect(gain).connect(this.fx);
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 6;
      depth.gain.value = 4;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start();
      osc.start();
      this.laser = { osc, gain };
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 700;
      const fg = ctx.createGain();
      fg.gain.value = 0;
      src.connect(lp).connect(fg).connect(this.fx);
      src.start();
      this.flame = { src, gain: fg };
    }
    const t = ctx.currentTime;
    this.laser.gain.gain.setTargetAtTime(0.07 * laser, t, 0.08);
    this.flame!.gain.gain.setTargetAtTime(0.22 * flame, t, 0.12);
  }

  // ------------------------------------------------------------------------------- game sounds
  /** A monster got into the castle: a loud, silly cartoon scream ("AAAaaah!"). */
  scream(pan = 0) {
    const ctx = this.ok("scream", 1.2);
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = randomNote(4, 5); // every scream a bit different, always in key
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.9, t + 0.05);
    env.gain.setValueAtTime(0.9, t + 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.6, Math.min(0.6, pan));
    env.connect(p).connect(this.loud);
    // Two "aah" formants make it a voice.
    const formants = [[800, 6, 1], [1250, 8, 0.6], [2600, 10, 0.25]].map(([f, q, g]) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = g * 3;
      bp.connect(gg).connect(env);
      return bp;
    });
    for (const detune of [0, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.detune.value = detune;
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.18); // up a fifth...
      o.frequency.setValueAtTime(base * 1.5, t + 0.45);
      o.frequency.exponentialRampToValueAtTime(base * 0.5, t + 1.1); // ...and a long wail down an octave
      const wob = ctx.createOscillator();
      const depth = ctx.createGain();
      wob.frequency.value = 9;
      depth.gain.value = base * 0.06;
      wob.connect(depth).connect(o.frequency);
      for (const f of formants) o.connect(f);
      o.start(t);
      wob.start(t);
      o.stop(t + 1.2);
      wob.stop(t + 1.2);
    }
  }

  /** Countdown tick (the last one, at 1, is higher). */
  tick(second: number) {
    const ctx = this.ok("tick", 0.08);
    if (!ctx) return;
    const f = second === 1 ? note("C7") : note("G6");
    this.osc(ctx, "square", f, f, 0.05, this.voice(ctx, 0.35, 0.001, 0.06, 0, this.loud));
    this.noiseBurst(ctx, "bandpass", 2500, 2500, 2, 0.03, this.voice(ctx, 0.25, 0.001, 0.03, 0, this.loud));
  }

  /** The wave starts: a short brass fanfare. */
  trumpet() {
    const ctx = this.ok("trumpet", 1.4);
    if (!ctx) return;
    const notes: [number, number, number][] = [[note("G4"), 0, 0.14], [note("C5"), 0.15, 0.14], [note("E5"), 0.3, 0.14], [note("G5"), 0.45, 0.75]];
    for (const [freq, at, len] of notes) {
      const t = ctx.currentTime + at;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.32, t + 0.03);
      env.gain.setValueAtTime(0.28, t + len * 0.8);
      env.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.12);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(600, t);
      lp.frequency.exponentialRampToValueAtTime(3200, t + 0.06); // the brassy "blat" as it opens
      lp.connect(env).connect(this.loud);
      for (const detune of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        o.detune.value = detune;
        const vib = ctx.createOscillator();
        const depth = ctx.createGain();
        vib.frequency.value = 5.5;
        depth.gain.value = len > 0.5 ? 5 : 0;
        vib.connect(depth).connect(o.frequency);
        o.connect(lp);
        o.start(t);
        vib.start(t);
        o.stop(t + len + 0.15);
        vib.stop(t + len + 0.15);
      }
    }
  }
}
