// P5 (docs/arcade/castle-squabble.md "Performance"): Castle Squabble's units as one instanced draw per creature kind,
// animated from a vertex animation texture (VAT) baked at load (castleVat.ts). This file is the pure part: where each
// clip sits in the texture, which row a unit samples, each unit's clip state (cross-fades as the Horde's mixer did),
// the stable per-unit slots and the on-screen test. No WebGL (tested).

/** Frames baked per second of clip. */
export const VAT_FPS = 15;
/** Cross-fade between clips (s): the Horde's fadeIn/fadeOut. */
export const FADE_S = 0.15;
/** Cross-fade between the two gait clips, walk <-> march (s; art step 3 rule 4: phase-matched, 0.2 s). */
export const GAIT_FADE_S = 0.2;
/** Frames a second a march clip is baked at (its stance is short: >= 2 baked frames, art step 3 rule 7). */
export const MARCH_FPS = 30;

/** A clip in the texture: rows `start` .. `start + frames` (one extra row: a loop's first pose again, a one-shot's last
 *  pose held), so frame i and i + 1 are always both in the clip. */
export type VatClip = { start: number; frames: number; duration: number; loop: boolean };

/** Rows for each clip, one after the other; a clip may ask for its own frames a second (`fps`). */
export function layoutClips(clips: readonly { duration: number; loop: boolean; fps?: number }[], fps = VAT_FPS): VatClip[] {
  let start = 0;
  return clips.map(({ duration, loop, fps: own }) => {
    const frames = Math.max(1, Math.round(duration * (own ?? fps)));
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

/** PERF-1 (docs/tech/castle-squabble.md): the packed VAT is one RGBA16UI texture, texel (vertex v, frame f) at linear
 *  index f x verts + v (no row padding per frame): [width, height] of the smallest such texture, power-of-two wide,
 *  within `maxSize`. */
export function vatPacked(verts: number, frames: number, maxSize = 4096): [number, number] {
  const n = Math.max(1, verts * frames);
  let width = Math.min(maxSize, 2 ** Math.ceil(Math.log2(Math.sqrt(n))));
  while (Math.ceil(n / width) > maxSize && width < maxSize) width *= 2;
  const height = Math.ceil(n / width);
  if (height > maxSize) throw new Error(`castleVat: ${verts} vertices x ${frames} frames do not fit ${maxSize}²`);
  return [width, height];
}

/** Where texel (vertex v, frame f) of a packed VAT (`verts` vertices a frame, `width` wide) sits (the shader's vatAt). */
export function vatPackedTexel(v: number, f: number, verts: number, width: number): [number, number] {
  const i = f * verts + v;
  return [i % width, Math.floor(i / width)];
}

/** A unit normal as 16 bits: octahedral, 8 bits a component (low byte x, high byte y). The shader's vatOct decodes it. */
export function octEncode(x: number, y: number, z: number): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l, v = y / l;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b; }
  const q = (t: number) => Math.min(255, Math.max(0, Math.round((t * 0.5 + 0.5) * 255)));
  return q(u) | (q(v) << 8);
}

/** octEncode's inverse, as the shader does it (unit length). */
export function octDecode(e: number): [number, number, number] {
  let x = ((e & 255) / 255) * 2 - 1, y = ((e >> 8) / 255) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0);
  x += x >= 0 ? -t : t; y += y >= 0 ? -t : t;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** The GLSL of octDecode (the shader's twin; keep them equal). */
export const OCT_GLSL = `vec3 vatOct(uint e) {
  vec2 o = vec2(float(e & 255u), float(e >> 8u)) / 255.0 * 2.0 - 1.0;
  vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}`;

/** Vertices that always land on the same spot share one VAT column (PERF-1: glTF splits vertices at uv seams; their
 *  bind position, normal, skin and mesh are equal, so every baked frame is too). `key(i)` = that identity; returns
 *  each vertex's column and the column count. */
export function shareColumns(count: number, key: (i: number) => string): { col: Int32Array; n: number } {
  const col = new Int32Array(count), seen = new Map<string, number>();
  let n = 0;
  for (let i = 0; i < count; i++) {
    const k = key(i);
    let c = seen.get(k);
    if (c == null) seen.set(k, (c = n++));
    col[i] = c;
  }
  return { col, n };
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
  id: number; a: Track; b: Track; w: number; fighting: boolean; shrieking: boolean;
  /** the fade in progress (s) */
  fade: number;
  /** showing the march clip (walking kinds; hysteresis state) */
  marching: boolean;
  /** a flier's nose-down pitch now (radians, eased) */
  pitch: number;
  /** how far toward march speed it moves (0..1; a flier's wingbeat bob) */
  share: number;
  /** seconds since it died, -1 alive */
  dying: number;
  x: number; z: number; ground: number; alt: number; heading: number; height: number;
  paint: number; // index of its side's colour
  tier: number; // its level's tier 0-3 (castleUnitTier.ts): the armour mask's look
};

export const newAnim = (): UnitAnim => ({ id: 0, a: { clip: 0, t: 0, rate: 1 }, b: { clip: 0, t: 0, rate: 1 }, w: 1,
  fade: FADE_S, marching: false, pitch: 0, share: 0, fighting: false, shrieking: false, dying: -1, x: 0, z: 0, ground: 0, alt: 0, heading: 0, height: 1, paint: 0, tier: 0 });

/** A fresh unit on `clip` at time t (no fade). */
export function resetAnim(u: UnitAnim, id: number, clip: number, t: number, rate: number) {
  u.id = id; u.a.clip = u.b.clip = clip; u.a.t = u.b.t = t; u.a.rate = u.b.rate = rate; u.w = 1; u.fighting = false; u.shrieking = false; u.dying = -1;
  u.fade = FADE_S; u.marching = false; u.pitch = 0; u.share = 0;
}

/** Cross-fade to `clip` from time t at `rate` over `fade` s: what is showing now becomes the fading-out track. */
export function startClip(u: UnitAnim, clip: number, t: number, rate: number, fade = FADE_S) {
  const from = u.w >= 0.5 ? u.b : u.a; // the dominant pose fades out
  u.a.clip = from.clip; u.a.t = from.t; u.a.rate = from.rate;
  u.b.clip = clip; u.b.t = t; u.b.rate = rate;
  u.w = 0;
  u.fade = fade;
}

/** Both tracks advance; the fade moves on. */
export function stepAnim(u: UnitAnim, dt: number) {
  u.a.t += dt * u.a.rate;
  u.b.t += dt * u.b.rate;
  u.w = Math.min(1, u.w + dt / (u.fade > 0 ? u.fade : FADE_S));
}

/** Where in its cycle (0..1, 0 = the left foot's contact) a gait clip `clip` (length `duration`, left contact at
 *  `contact` of it) is at clip time t. */
export function gaitPhase(t: number, duration: number, contact: number): number {
  const p = t / duration - contact;
  return p - Math.floor(p);
}
/** The clip time that puts a gait clip at cycle phase `phase` (gaitPhase's inverse, within one loop). */
export function timeAtPhase(phase: number, duration: number, contact: number): number {
  const p = phase + contact;
  return (p - Math.floor(p)) * duration;
}

/** Switch a walking unit between its two gait clips, phase-matched (art step 3 rule 4): the incoming clip starts at
 *  the outgoing clip's phase, so the same foot is forward (no scissor), over GAIT_FADE_S. `gaits[i]` = the clip index's
 *  length and left contact (0..1). */
export function switchGait(u: UnitAnim, to: number, rate: number, gaits: Record<number, { duration: number; contact: number }>) {
  const cur = u.w >= 0.5 ? u.b : u.a, g0 = gaits[cur.clip], g1 = gaits[to];
  const t = g0 && g1 ? timeAtPhase(gaitPhase(cur.t, g0.duration, g0.contact), g1.duration, g1.contact) : 0;
  startClip(u, to, t, rate, GAIT_FADE_S);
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
  /** The unit is gone (faded out or left): its slot is free again. Only the slot's owner frees it: `slot`, when given,
   *  must be the one this id holds. */
  release(id: number, slot?: number) {
    const s = this.byId.get(id);
    if (s == null || (slot != null && s !== slot)) return;
    this.byId.delete(id);
    this.free.push(s);
  }
  get size() { return this.byId.size; }
}

/** Who holds which instance: the live units and the lying corpses, each with its own slot (its UnitAnim). Live bug
 *  2026-12-11: a killed unit still listed by a later snapshot re-entered live on its corpse's slot (one object in both
 *  lists); when the corpse faded the slot was freed under the live unit and a newcomer took it: one of the two vanished
 *  (empty rings). Now a corpse's id cannot re-enter live until its corpse is gone, and only a slot's owner frees it. */
export class UnitRoster {
  readonly live = new Map<number, UnitAnim>();
  readonly dead: UnitAnim[] = [];
  private corpses = new Set<number>();
  private slots: SlotTable;
  private anims: UnitAnim[] = [];
  private slotOf = new Map<UnitAnim, number>();

  constructor(readonly cap: number) {
    this.slots = new SlotTable(cap);
    for (let i = 0; i < cap; i++) { const u = newAnim(); this.anims.push(u); this.slotOf.set(u, i); }
  }

  /** A listed unit: its anim, `fresh` true if it just arrived (the caller resets it); null while it lies dead (killed,
   *  still listed) or when every slot is taken. */
  enter(id: number): { u: UnitAnim; fresh: boolean } | null {
    const have = this.live.get(id);
    if (have) { this.ret.u = have; this.ret.fresh = false; return this.ret; }
    if (this.corpses.has(id)) return null;
    const s = this.slots.take(id);
    if (s == null) return null;
    const u = this.anims[s];
    u.id = id;
    this.live.set(id, u);
    this.ret.u = u; this.ret.fresh = true;
    return this.ret;
  }
  private ret = { u: null as unknown as UnitAnim, fresh: false };

  /** A unit died: it moves to the corpses (same slot); null if it wasn't live. */
  kill(id: number): UnitAnim | null {
    const u = this.live.get(id);
    if (!u) return null;
    this.live.delete(id);
    this.corpses.add(id);
    this.dead.push(u);
    return u;
  }

  /** A live unit left without dying (not listed any more): its slot is free. */
  leave(id: number) {
    const u = this.live.get(id);
    if (!u) return;
    this.live.delete(id);
    this.slots.release(id, this.slotOf.get(u));
  }

  /** Keeps the corpses for which `keep(u)` is true; the others (faded out) free their slots. */
  sweep(keep: (u: UnitAnim) => boolean) {
    let k = 0;
    for (let i = 0; i < this.dead.length; i++) {
      const u = this.dead[i];
      if (keep(u)) { this.dead[k++] = u; continue; }
      this.corpses.delete(u.id);
      this.slots.release(u.id, this.slotOf.get(u));
    }
    this.dead.length = k;
  }

  /** The slot an anim object is (tests). */
  slot(u: UnitAnim) { return this.slotOf.get(u)!; }
}

/** A field rectangle (game units). */
export type Rect = { x0: number; y0: number; x1: number; y1: number };
/** Is a unit at game (x, y) on screen: inside `r` grown by `pad` (a monster's height and flight stand up out of it). */
export const onRect = (r: Rect, x: number, y: number, pad: number) => x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad;
