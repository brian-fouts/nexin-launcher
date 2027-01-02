// The sounds of The Diggings (docs/art/nexin-siege.md "Bug Hunt", "Sounds"): recorded clips, fetched when a match on that map
// opens. Beside SiegeSounds, and quieter in number: a whole pack is one patter, small creatures have four voices at most,
// so your own gun always sounds; the ground and the nests have two. Two loops: the generator within 15 m, and the
// digging that grows for 15 seconds. Places are map metres.
import { audioCtx, loadClips, loopVoice, play, type LoopVoice } from "../audio";
import { hear, type Rect } from "../games/escapeSound";
import type { DigEars } from "./siegeDig";
import type { NestEvent } from "./siegeNestWorks";

const n = (k: string, many: number) => Array.from({ length: many }, (_, i) => `nb_${k}${i + 1}`);
export const HUNT_CLIPS = { earth: n("patter", 3), steel: n("steel", 3), bite: n("bite", 2), gnaw: n("gnaw", 2), die: n("die", 2), stones: n("stones", 2), soft: n("soft", 4), slide: n("slide", 2), crack: n("crack", 2), burst: ["nb_burst"], ram: ["nb_ram"], down: ["nb_gdown"] } as const;
export type HuntSound = keyof typeof HUNT_CLIPS;
export const HUNT_LOOPS = ["nb_diesel", "nb_rough", "nb_stumble", "nb_dig"] as const;
export const HUNT_VOL: Record<HuntSound, number> = { earth: 0.34, steel: 0.3, bite: 0.55, gnaw: 0.42, die: 0.55, stones: 0.45, soft: 0.2, slide: 0.6, crack: 0.55, burst: 0.7, ram: 0.65, down: 0.7 };
const EVENT: Partial<Record<NestEvent, HuntSound>> = { trickle: "stones", slide: "slide", crack: "crack", spread: "slide", burst: "burst", bitten: "crack", blast: "down", heave: "slide", open: "slide", rammed: "ram" };
/** s: how long one holds its voice */
const HOLD: Partial<Record<HuntSound, number>> = { die: 0.9, slide: 1.6, burst: 2, down: 2, crack: 0.9, stones: 1 };
const SMALL = new Set<HuntSound>(["earth", "steel", "bite", "gnaw", "die"]);
/** voices of creatures, and of everything else here; s between two patters, however many run */
export const CREATURE_VOICES = 4, LAND_VOICES = 2, PATTER_S = 0.3;
/** m: the generator and the digging are heard this far */
export const ENGINE_M = 15, DIG_M = 24;
/** units per "tile" of escapeSound, as siegeSounds.ts: full within 6 m, silent past 36 m */
const T = 1.5;
type Play = (name: string, o: { vol: number; pan?: number; gap?: number }) => void;

export class SiegeHuntSounds implements DigEars {
  private x = 0; private y = 0; private view: Rect = [0, 0, 0, 0]; private t = 0; private asked = false; private wait = 0;
  private near = { earth: 0, steel: 0 }; private asks: { k: HuntSound; gain: number; pan: number; mine: boolean }[] = []; private ends: { small: boolean; till: number }[] = [];
  private loops = new Map<string, { voice: LoopVoice | null; want: number; now: number }>();
  constructor(private out: Play = play, private load: (n: readonly string[]) => Promise<void> = loadClips, private loop: (n: string) => LoopVoice | null = loopVoice) {}
  /** where you are and half of what you see, each frame */
  ear(x: number, y: number, halfW: number, halfH: number): void { this.x = x; this.y = y; this.view = [x - halfW, y - halfH, x + halfW, y + halfH]; }
  at(k: HuntSound, x: number, y: number, mine = false): void { const h = mine ? { gain: 1, pan: 0 } : hear(x, y, [this.x, this.y], this.view, T); if (h) this.asks.push({ k, gain: h.gain * HUNT_VOL[k], pan: h.pan, mine }); }
  event(w: NestEvent, x: number, y: number): void { const k = EVENT[w]; if (k) this.at(k, x, y); }
  /** a creature's feet come down */
  step(x: number, y: number, speed: number, steel: boolean): void { const k = Math.max(0, 1 - Math.hypot(x - this.x, y - this.y) / 14) * Math.min(1, 0.35 + speed / 8), q = steel ? "steel" : "earth"; this.near[q] = Math.max(this.near[q], k); }
  /** the generator, every frame: 0 whole, 1 damaged, 2 nearly broken, 3 broken */
  engine(step: number, x: number, y: number): void { const d = Math.hypot(x - this.x, y - this.y); HUNT_LOOPS.slice(0, 3).forEach((f, i) => this.want(f, i === step && d < ENGINE_M ? 0.42 * (1 - d / ENGINE_M) ** 1.3 : 0)); }
  /** they dig at (x, y), every frame while they do: `k` 0 to 1, how far; the nearest hole is heard */
  dig(k: number, x: number, y: number): void { const d = Math.hypot(x - this.x, y - this.y), l = this.loops.get("nb_dig"), v = (0.06 + 0.5 * k * k) * Math.max(0, 1 - d / DIG_M); this.want("nb_dig", Math.max(l?.want ?? 0, v)); }
  private want(f: string, v: number): void { const l = this.loops.get(f); if (l) l.want = v; else if (v > 0) this.loops.set(f, { voice: null, want: v, now: 0 }); }

  /** once a frame, after everything that happened was told */
  update(dt: number): void {
    if (!this.asked && audioCtx()) { this.asked = true; void this.load([...Object.values(HUNT_CLIPS).flat(), ...HUNT_LOOPS]); }
    this.t += dt; this.wait -= dt;
    for (const [f, l] of this.loops) {
      l.now += (l.want - l.now) * Math.min(1, dt * 4); if (l.want > 0) l.voice ??= this.loop(f); l.voice?.set(l.now);
      if (!l.want && l.now < 0.004) { l.voice?.stop(); this.loops.delete(f); } else if (f === "nb_dig") l.want = 0; // told anew while it lasts
    }
    const { earth, steel } = this.near, loud = Math.max(earth, steel);
    if (this.wait <= 0 && loud > 0.02) { const k = steel > earth ? "steel" : "earth"; this.wait = PATTER_S; this.near.earth = this.near.steel = 0; this.asks.push({ k, gain: loud * HUNT_VOL[k], pan: 0, mine: false }); }
    this.ends = this.ends.filter((e) => e.till > this.t);
    if (!this.asks.length) return;
    this.asks.sort((a, b) => Number(b.mine) - Number(a.mine) || b.gain - a.gain);
    for (const a of this.asks) {
      const small = SMALL.has(a.k); if (!a.mine && this.ends.filter((e) => e.small === small).length >= (small ? CREATURE_VOICES : LAND_VOICES)) continue;
      this.ends.push({ small, till: this.t + (HOLD[a.k] ?? 0.4) }); this.out(HUNT_CLIPS[a.k].join("|"), { vol: a.gain, pan: a.pan, gap: 0 });
    }
    this.asks.length = 0;
  }
  stop(): void { for (const l of this.loops.values()) l.voice?.stop(); this.loops.clear(); }
}
