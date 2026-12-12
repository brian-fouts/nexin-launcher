// P4 (docs/arcade/castle-squabble.md "Performance"): Castle Squabble's building sprites baked once per kind and
// composited per player colour in 2D, sized to the screen and kept under a memory cap. Pure (tested).
//
// The kind is baked twice with the GL tone mapping off and the lights divided by LIN_SCALE (so the lit, linear colour
// fits 8 bits, sRGB-encoded for precision in the darks): roofs/trim black, then white. Lighting is linear in the
// painted albedo (metalness 0, the paint's specular does not depend on its colour), so a player's colour c (linear) is
// lit = black + c * (white - black); the composite then applies the same ACES filmic curve and sRGB encoding the GL
// bake did (three.js ACESFilmicToneMapping, exposure 1). Same pixels as a GL bake per colour, without one.

/** The bake's lights are divided by this (lit colours up to LIN_SCALE fit 8 bits). */
export const LIN_SCALE = 3;
/** Composite sizes (px for the full bake frame); the bake itself is the largest. */
export const STEPS = [256, 384, 512] as const;
/** Live building canvases may hold at most this many MB in total (bakes + composites). */
export const SPRITE_MB = 48;

/** The composite size for a frame `px` wide on screen (device px): the next step up, 256..512. */
export function bakeStep(px: number): number {
  for (const s of STEPS) if (px <= s) return s;
  return STEPS[STEPS.length - 1];
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linearToSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
/** 8-bit sRGB -> linear (a table). */
export const DECODE = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
/** Linear 0..1 -> 8-bit sRGB (a 4096-entry table). */
const ENC_N = 4096;
const ENCODE = Uint8Array.from({ length: ENC_N + 1 }, (_, i) => Math.round(linearToSrgb(i / ENC_N) * 255));
const encode = (c: number) => ENCODE[Math.round(Math.min(1, Math.max(0, c)) * ENC_N)];

const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
/** three.js ACESFilmicToneMapping (exposure 1) of a linear colour, into `out` (0..1). */
export function aces(r: number, g: number, b: number, out: number[] | Float32Array) {
  r /= 0.6; g /= 0.6; b /= 0.6;
  const ir = fit(0.59719 * r + 0.35458 * g + 0.04823 * b), ig = fit(0.076 * r + 0.90834 * g + 0.01566 * b),
    ib = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  out[0] = Math.min(1, Math.max(0, 1.60475 * ir - 0.53108 * ig - 0.07367 * ib));
  out[1] = Math.min(1, Math.max(0, -0.10208 * ir + 1.10813 * ig - 0.00605 * ib));
  out[2] = Math.min(1, Math.max(0, -0.00327 * ir - 0.07276 * ig + 1.07602 * ib));
}

/** The player's sprite pixels (RGBA, straight alpha) from the black-paint and white-paint bakes (RGBA, straight
 *  alpha, sRGB-encoded linear / LIN_SCALE) and the colour `lin` (linear RGB 0..1). */
export function composite(black: Uint8ClampedArray, white: Uint8ClampedArray, lin: [number, number, number], out: Uint8ClampedArray) {
  const o = [0, 0, 0];
  for (let i = 0; i < out.length; i += 4) {
    const a = white[i + 3];
    out[i + 3] = a;
    if (a === 0) { out[i] = out[i + 1] = out[i + 2] = 0; continue; }
    const b0 = DECODE[black[i]], b1 = DECODE[black[i + 1]], b2 = DECODE[black[i + 2]];
    aces((b0 + lin[0] * (DECODE[white[i]] - b0)) * LIN_SCALE, (b1 + lin[1] * (DECODE[white[i + 1]] - b1)) * LIN_SCALE,
      (b2 + lin[2] * (DECODE[white[i + 2]] - b2)) * LIN_SCALE, o);
    out[i] = encode(o[0]); out[i + 1] = encode(o[1]); out[i + 2] = encode(o[2]);
  }
}

/** The smallest box holding every pixel with alpha (x, y, w, h; a 1 px margin), or null when empty. */
export function contentBox(rgba: Uint8ClampedArray, w: number, h: number): [number, number, number, number] | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (rgba[(y * w + x) * 4 + 3] === 0) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

export type SpriteEntry = { key: string; bytes: number; inUse: boolean; used: number; base?: boolean };
/** Which composites to drop so the total fits `capMB`: never a kind's bakes (`base`) nor one in use; the least
 *  recently used first. */
export function spriteBudget(entries: readonly SpriteEntry[], capMB = SPRITE_MB): string[] {
  let total = entries.reduce((a, e) => a + e.bytes, 0);
  const cap = capMB * 1048576, drop: string[] = [];
  for (const e of [...entries].filter((e) => !e.base && !e.inUse).sort((a, b) => a.used - b.used)) {
    if (total <= cap) break;
    drop.push(e.key);
    total -= e.bytes;
  }
  return drop;
}

/** Per-(kind, level) bakes kept at most (P4: "sprites live <= 13 x 2 + composites in use"; plan 2026-12-12 step 4).
 *  A bake is only needed to make a composite (a new colour or zoom step): with levels 1-10 there are up to 130 of
 *  them, so the least recently used go and are baked again when needed (a few ms each, BAKES_PER_FRAME). */
export const BASE_CAP = 13;
/** Which bakes to drop (keys) so at most `cap` stay: the least recently used first, never `keep` (the one just
 *  asked for). */
export function baseEvict(entries: readonly { key: string; used: number }[], keep: string | null, cap = BASE_CAP): string[] {
  if (entries.length <= cap) return [];
  return [...entries].filter((e) => e.key !== keep).sort((a, b) => a.used - b.used).slice(0, entries.length - cap).map((e) => e.key);
}

/** New building bakes per 16 ms frame at most (CTO review of step 4: an L10 bake is 4-10 ms unthrottled, ~4x that on
 *  a slow CPU; 3 a frame froze one for ~115 ms). The level-below stand-in covers a building until its bake runs. */
export const BAKES_PER_FRAME = 1;
/** A bake slower than this (ms) skips baking in the next frame. */
export const BAKE_SLOW_MS = 8;

/** Whether a bake may run now, at most `perFrame` a `frameMs` window and none in the frame after a slow one; counts
 *  every bake and keeps the last 10 s of them, and counts re-bakes (a key baked before, then evicted: the bench's
 *  `rebakes`, 0 in steady play; first bakes of a level the bots just built are expected). Pure (tested). */
export class BakeBudget {
  total = 0;
  rebakes = 0;
  private seen = new Set<string>();
  private t = -Infinity;
  private n = 0;
  private skipUntil = -Infinity;
  private times: number[] = [];
  constructor(readonly perFrame = BAKES_PER_FRAME, readonly frameMs = 16, readonly slowMs = BAKE_SLOW_MS) {}

  /** A bake may start at `now` (and is counted against this frame). */
  take(now: number): boolean {
    if (now < this.skipUntil) return false;
    if (now - this.t > this.frameMs) { this.t = now; this.n = 0; }
    if (this.n >= this.perFrame) return false;
    this.n++;
    return true;
  }

  /** A bake that started at `t0` ended at `t1`: counted; a slow one keeps the next frame free of bakes. */
  done(t0: number, t1: number) {
    this.total++;
    this.times.push(t1);
    while (this.times.length && t1 - this.times[0] > 10000) this.times.shift();
    if (t1 - t0 > this.slowMs) this.skipUntil = t1 + this.frameMs;
  }

  /** `bake()` timed with `clock`, if this frame may bake; null if not. */
  run<T>(clock: () => number, bake: () => T, key?: string): T | null {
    const t0 = clock();
    if (!this.take(t0)) return null;
    if (key !== undefined) { if (this.seen.has(key)) this.rebakes++; else this.seen.add(key); }
    try { return bake(); } finally { this.done(t0, clock()); }
  }

  /** Bakes in the last 10 s before `now`. */
  recent(now: number): number { let k = 0; for (const t of this.times) if (now - t <= 10000) k++; return k; }
}

/** Bakes a zoom step change may re-bake at most (CTO L3: 130 levels on the map, 13 bakes cached; re-baking them all
 *  after a zoom froze 4-8 s of 20-40 ms frames). */
export const ZOOM_REBAKES = 13;
/** How the composite at `step` is made, given the one at `haveStep` (null: none yet), whether its bake is cached and
 *  the zoom re-bakes left: "derive" scales the live composite (zooming out: final; zooming in past the allowance: an
 *  upscale, also final), "composite" colours the cached bake, "bake" bakes it first (a new building, or zooming in
 *  within ZOOM_REBAKES). Pure (tested). */
export function zoomPlan(haveStep: number | null, step: number, baseCached: boolean, rebakesLeft: number): "derive" | "composite" | "bake" {
  if (haveStep === null) return baseCached ? "composite" : "bake";
  if (haveStep > step) return "derive";
  if (baseCached) return "composite";
  return rebakesLeft > 0 ? "bake" : "derive";
}
