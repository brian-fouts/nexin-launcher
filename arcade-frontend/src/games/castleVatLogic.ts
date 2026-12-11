// P5 (docs/arcade/castle-squabble.md "Performance"): Castle Squabble's units as one instanced draw per creature kind,
// animated from a vertex animation texture (VAT) baked at load (castleVat.ts). This file is the pure part: where each
// clip sits in the texture, which row a unit samples, each unit's clip state (cross-fades as the Horde's mixer did),
// the stable per-unit slots and the on-screen test. No WebGL (tested).

/** Frames baked per second of clip. */
export const VAT_FPS = 15;
/** Cross-fade between clips (s): the Horde's fadeIn/fadeOut. */
export const FADE_S = 0.15;

/** A clip in the texture: rows `start` .. `start + frames` (one extra row: a loop's first pose again, a one-shot's last
 *  pose held), so frame i and i + 1 are always both in the clip. */
export type VatClip = { start: number; frames: number; duration: number; loop: boolean };

/** Rows for each clip, one after the other. */
export function layoutClips(clips: readonly { duration: number; loop: boolean }[], fps = VAT_FPS): VatClip[] {
  let start = 0;
  return clips.map(({ duration, loop }) => {
    const frames = Math.max(1, Math.round(duration * fps));
    const c = { start, frames, duration: Math.max(duration, 1e-3), loop };
    start += frames + 1;
    return c;
  });
}

/** Total texture rows (frames) of a layout. */
export const vatRows = (clips: readonly VatClip[]) => clips.reduce((n, c) => n + c.frames + 1, 0);

/** The (fractional) texture frame of `clip` at clip time `t` (s): a loop wraps, a one-shot holds its last pose. The
 *  shader blends frame floor(f) and floor(f) + 1 by fract(f). */
export function vatFrame(clip: VatClip, t: number): number {
  const d = clip.duration;
  const p = clip.loop ? (((t % d) + d) % d) / d : Math.min(1, Math.max(0, t / d));
  return clip.start + p * clip.frames;
}

/** The clip times a bake samples for frame i of n: evenly from 0 to the clip's end. */
export const bakeTime = (duration: number, i: number, frames: number) => (duration * i) / frames;

/** Where texel (vertex v, frame f) sits in a texture `width` wide with `rowsPerFrame` rows a frame. */
export function vatTexel(v: number, f: number, width: number, rowsPerFrame: number): [number, number] {
  return [v % width, f * rowsPerFrame + Math.floor(v / width)];
}

/** A texture shape for `verts` vertices x `frames` frames within `maxSize`: [width, rowsPerFrame, height]. */
export function vatShape(verts: number, frames: number, maxSize = 4096): [number, number, number] {
  let width = Math.min(Math.max(1, verts), 1024);
  while (Math.ceil(verts / width) * frames > maxSize && width < maxSize) width *= 2;
  const rows = Math.ceil(verts / width);
  return [width, rows, rows * frames];
}

/** One playing clip: index into the layout, time (s) and rate. */
export type Track = { clip: number; t: number; rate: number };

/** A unit's animation: `b` the current clip fading in over `a` (weight `w` of b); its spot and its death. */
export type UnitAnim = {
  id: number; a: Track; b: Track; w: number; fighting: boolean;
  /** seconds since it died, -1 alive */
  dying: number;
  x: number; z: number; ground: number; alt: number; heading: number; height: number;
  paint: number; // index of its side's colour
};

export const newAnim = (): UnitAnim => ({ id: 0, a: { clip: 0, t: 0, rate: 1 }, b: { clip: 0, t: 0, rate: 1 }, w: 1,
  fighting: false, dying: -1, x: 0, z: 0, ground: 0, alt: 0, heading: 0, height: 1, paint: 0 });

/** A fresh unit on `clip` at time t (no fade). */
export function resetAnim(u: UnitAnim, id: number, clip: number, t: number, rate: number) {
  u.id = id; u.a.clip = u.b.clip = clip; u.a.t = u.b.t = t; u.a.rate = u.b.rate = rate; u.w = 1; u.fighting = false; u.dying = -1;
}

/** Cross-fade to `clip` from time t at `rate`: what is showing now becomes the fading-out track. */
export function startClip(u: UnitAnim, clip: number, t: number, rate: number) {
  const from = u.w >= 0.5 ? u.b : u.a; // the dominant pose fades out
  u.a.clip = from.clip; u.a.t = from.t; u.a.rate = from.rate;
  u.b.clip = clip; u.b.t = t; u.b.rate = rate;
  u.w = 0;
}

/** Both tracks advance; the fade moves on. */
export function stepAnim(u: UnitAnim, dt: number) {
  u.a.t += dt * u.a.rate;
  u.b.t += dt * u.b.rate;
  u.w = Math.min(1, u.w + dt / FADE_S);
}

/** Stable slots per unit id (a unit keeps its slot while alive and while its corpse lies), at most `cap`. */
export class SlotTable {
  private byId = new Map<number, number>();
  private free: number[] = [];
  private used = 0;
  constructor(readonly cap: number) {}
  /** The unit's slot, a new one if it has none, null when full. */
  take(id: number): number | null {
    const s = this.byId.get(id);
    if (s != null) return s;
    const n = this.free.length ? this.free.pop()! : this.used < this.cap ? this.used++ : null;
    if (n == null) return null;
    this.byId.set(id, n);
    return n;
  }
  get(id: number) { return this.byId.get(id); }
  /** The unit is gone (faded out or left): its slot is free again. */
  release(id: number) {
    const s = this.byId.get(id);
    if (s == null) return;
    this.byId.delete(id);
    this.free.push(s);
  }
  get size() { return this.byId.size; }
}

/** A field rectangle (game units). */
export type Rect = { x0: number; y0: number; x1: number; y1: number };
/** Is a unit at game (x, y) on screen: inside `r` grown by `pad` (a monster's height and flight stand up out of it). */
export const onRect = (r: Rect, x: number, y: number, pad: number) => x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad;
