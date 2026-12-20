// Sound effects from recorded CC0 clips (public/sfx), layered, pitched and filtered per recipes.ts. Limits in
// limits.ts and a compressor keep a busy wave readable. The scream bypasses the compressor: it's meant to be loud.
import { Limiter } from "./limits";
import { LOOPS, loopEndFor, voicesFor, soundLength, type Voice } from "./recipes";

const MUTE_KEY = "td-muted";

export class Sound {
  private ctx: AudioContext | null = null;
  private fx!: GainNode; // effects bus -> compressor -> master
  private loud!: GainNode; // scream, trumpet: straight to master
  private master!: GainNode;
  private limiter = new Limiter();
  private buffers = new Map<string, AudioBuffer>();
  private loopsOn: Partial<Record<"laser" | "flame", { gain: GainNode; srcs: AudioBufferSourceNode[] }>> = {};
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
    void this.load(ctx);
  }

  /** Fetch and decode every clip once (about half a megabyte). */
  private async load(ctx: AudioContext) {
    const { CLIP_LENGTHS } = await import("./recipes");
    const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
    await Promise.all(Object.keys(CLIP_LENGTHS).map(async (name) => {
      try {
        const res = await fetch(`${base}sfx/${name}.mp3`);
        this.buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch {
        /* a missing clip just stays silent */
      }
    }));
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

  // ----------------------------------------------------------------------------------- playing
  private ok(kind: string, length: number): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== "running") return null;
    return this.limiter.allow(kind, ctx.currentTime, length) ? ctx : null;
  }

  /** Play the layers of one sound, panned (-1 left of the screen .. 1 right), into `bus`. */
  private voices(ctx: AudioContext, voices: Voice[], pan: number, bus: AudioNode, gain = 1) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    p.connect(bus);
    const t = ctx.currentTime;
    for (const v of voices) {
      const buf = this.buffers.get(v.clip);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = v.rate;
      let node: AudioNode = src;
      if (v.lowpass) {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = v.lowpass;
        node = node.connect(lp);
      }
      if (v.highpass) {
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = v.highpass;
        node = node.connect(hp);
      }
      const g = ctx.createGain();
      g.gain.value = v.gain * gain;
      node.connect(g).connect(p);
      src.start(t + v.delay);
    }
  }

  /** One-shot sound effects; pan: -1 (left of the screen) .. 1 (right). */
  play(kind: string, pan = 0) {
    const v = voicesFor(kind);
    const ctx = this.ok(kind, soundLength(v));
    if (ctx) this.voices(ctx, v, pan, this.fx);
  }

  /** Lasers hum and flamethrowers roar while they fire: level 0 (off) .. 1. */
  loops(laser: number, flame: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    for (const [kind, level] of [["laser", laser], ["flame", flame]] as const) {
      let on = this.loopsOn[kind];
      if (level > 0 && !on && !this.muted) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(this.fx);
        const srcs: AudioBufferSourceNode[] = [];
        for (const l of LOOPS[kind]) {
          const buf = this.buffers.get(l.clips[0]);
          if (!buf) continue;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.loopEnd = loopEndFor(l.clips[0], buf.duration); // skip mp3 end padding: no gap at the seam
          src.playbackRate.value = l.rate[0];
          let node: AudioNode = src;
          for (const [type, f] of [["lowpass", l.lowpass], ["highpass", l.highpass]] as const) {
            if (!f) continue;
            const flt = ctx.createBiquadFilter();
            flt.type = type;
            flt.frequency.value = f;
            node = node.connect(flt);
          }
          const g = ctx.createGain();
          g.gain.value = l.gain;
          node.connect(g).connect(gain);
          src.start(ctx.currentTime, Math.random() * buf.duration);
          srcs.push(src);
        }
        on = this.loopsOn[kind] = { gain, srcs };
      }
      if (!on) continue;
      on.gain.gain.setTargetAtTime(this.muted ? 0 : level, ctx.currentTime, 0.08);
      if (level === 0) {
        const stopping = on;
        delete this.loopsOn[kind];
        for (const s of stopping.srcs) s.stop(ctx.currentTime + 0.5);
      }
    }
  }

  /** A monster got through: a loud, silly scream (the classic movie one), never the same pitch twice. */
  scream(pan = 0) {
    const v = voicesFor("scream");
    const ctx = this.ok("scream", soundLength(v));
    if (ctx) this.voices(ctx, v, pan, this.loud);
  }

  /** Countdown tick for the last 3 seconds; the last one higher. */
  tick(second: number) {
    const v = voicesFor("tick").map((x) => ({ ...x, rate: second === 1 ? 1.25 : 1 }));
    const ctx = this.ok("tick", 0.3);
    if (ctx) this.voices(ctx, v, 0, this.loud);
  }

  /** A wave starts: a single war drum hit. */
  trumpet() {
    const v = voicesFor("trumpet");
    const ctx = this.ok("trumpet", soundLength(v));
    if (ctx) this.voices(ctx, v, 0, this.loud);
  }
}
