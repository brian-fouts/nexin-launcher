// The WebGL-free parts of modelLayer.ts and who is who in Shroom World and Bounty Hunters (owner: "all pc and npc art
// must be one of the models from the menagerie. all hazards must be either monsters themselves or created by
// monsters").
import * as THREE from "three";
import type { HordeDraw, RosterEntry } from "../td/render/horde";
import { DRAGON_MOUTH, dragonBreathP, type Breath } from "./breathFxLogic";

export type ModelDraw = { key: string; kind: string; x: number; y: number; heading?: number; speed?: number; fight?: boolean;
  tint?: string | null;
  /** its attack clip at this time (s) while fighting, driven by the game (Shroom World's archer: draw, hold, release) */
  clip?: number;
  /** the two snapshots being blended put it at the same spot (the server has it standing). false while they differ,
   *  even if no new snapshot came in time and the drawn position waits: a late snapshot is no stop. */
  halt?: boolean };

/** Stable small numbers for string keys (Horde keys its characters by number). */
export class IdTable {
  private map = new Map<string, number>();
  get(key: string): number {
    let id = this.map.get(key);
    if (id === undefined) { id = this.map.size + 1; this.map.set(key, id); }
    return id;
  }
}

type Prev = { x: number; y: number; heading: number; speed: number; frame: number; still: boolean };

/** Idle hysteresis (plan docs/feedback-2026-12-13.md step 3, SW5), as fractions of the kind's walk speed: a character
 *  starts its idle clip on the stop itself (its raw, this-frame speed about zero and the snapshots agree it stands:
 *  no treading in place, art-director fix round 1), and leaves it only once its smoothed speed clearly shows it moving
 *  again, so stop-start around one threshold never flickers between idle and run. */
export const IDLE_ENTER = 0.05, IDLE_LEAVE = 0.3;
/** How fast (1/s) an idling kind's smoothed speed (its gait rate, and leaving idle) follows its motion; monsters: 8. */
export const IDLE_SMOOTH = 20;

/** Standing still now? `was`: still last frame; `raw` this frame's speed; `smooth` the smoothed speed; `walk` the
 *  kind's walking speed; `halt` the snapshots' word (ModelDraw.halt; undefined: not known, raw speed alone). */
export function stillFrom(was: boolean, raw: number, smooth: number, walk: number, halt?: boolean): boolean {
  return was ? smooth <= IDLE_LEAVE * walk : raw < IDLE_ENTER * walk && halt !== false;
}

/** One frame's Horde draws per kind from a ModelLayer list, without allocating once warm (plan step 1c, SW23): the
 *  arrays, draw objects, facing/speed memory and tint colours are reused. A character whose feet are outside `rect`
 *  (the game's view plus its margin; Shroom World passes the view + 3 tiles) is drawn `off`: its Horde skips its mixer
 *  and matrices. Below the rect the margin grows by the kind's height + flying altitude (a tall one standing just under
 *  the view still pokes its head in, the camera looks forward-down), and half that at the sides. */
export class CastFrame {
  readonly byKind = new Map<string, HordeDraw[]>();
  private pool: HordeDraw[] = [];
  private prev = new Map<number, Prev>();
  private spare: Prev[] = [];
  private tints = new Map<string, THREE.Color>();
  private reach = new Map<string, number>();
  private frame = 0;
  readonly ids = new IdTable();

  /** `walk`: per kind, its walking speed in world units/s; those kinds play their idle clip when standing (stillFrom).
   *  Kinds not listed keep their gait as before. */
  constructor(roster: Record<string, RosterEntry>, private readonly walk: Readonly<Record<string, number>> = {}) {
    for (const [k, r] of Object.entries(roster)) { this.byKind.set(k, []); this.reach.set(k, r.height + (r.altitude ?? 0)); }
  }

  /** A character died (or left): forget its facing. */
  forget(id: number) { const p = this.prev.get(id); if (p) { this.prev.delete(id); this.spare.push(p); } }

  build(list: ModelDraw[], rect: readonly [number, number, number, number], dt: number): Map<string, HordeDraw[]> {
    const f = ++this.frame;
    for (const arr of this.byKind.values()) arr.length = 0;
    const [x0, y0, x1, y1] = rect;
    let used = 0;
    for (const d of list) {
      const arr = this.byKind.get(d.kind);
      const id = this.ids.get(d.key);
      let p = this.prev.get(id);
      const heading = d.heading ?? faceFrom(p, d.x, d.y);
      const walk = this.walk[d.kind];
      let speed = d.speed ?? 0, raw = speed;
      if (d.speed == null && p && dt > 0) {
        raw = Math.hypot(d.x - p.x, d.y - p.y) / dt;
        speed = p.speed + (raw - p.speed) * Math.min(1, dt * (walk ? IDLE_SMOOTH : 8));
      }
      const fresh = !p;
      if (!p) { p = this.spare.pop() ?? { x: 0, y: 0, heading: 0, speed: 0, frame: 0, still: false }; this.prev.set(id, p); }
      const was = !fresh && p.still;
      p.still = walk ? stillFrom(was, raw, speed, walk, d.halt) : false;
      if (p.still && !was) speed = raw; // stopped: the smoothed speed starts again from the stop (leaving needs new motion)
      p.x = d.x; p.y = d.y; p.heading = heading; p.speed = speed; p.frame = f;
      if (!arr) continue;
      const r = this.reach.get(d.kind) ?? 0;
      const o = this.pool[used] ?? (this.pool[used] = { id: 0, x: 0, y: 0, z: 0, heading: 0, scale: 1, speed: 0, frozen: false, tint: null });
      used++;
      o.id = id; o.x = d.x; o.y = 0; o.z = d.y; o.heading = heading; o.scale = 1; o.speed = speed; o.frozen = false;
      o.tint = d.tint ? this.tint(d.tint) : null;
      o.attacking = !!d.fight;
      o.clip = d.clip;
      o.still = p.still;
      o.off = d.x < x0 - r / 2 || d.x > x1 + r / 2 || d.y < y0 || d.y > y1 + r;
      arr.push(o);
    }
    for (const [id, p] of this.prev) if (p.frame !== f) { this.prev.delete(id); this.spare.push(p); }
    return this.byKind;
  }

  private tint(css: string): THREE.Color {
    let c = this.tints.get(css);
    if (!c) { c = new THREE.Color(css); this.tints.set(css, c); }
    return c;
  }
}

/** Facing from motion (radians, 0 = +x); standing still keeps the last facing; new: facing down the screen. */
export function faceFrom(prev: { x: number; y: number; heading: number } | undefined, x: number, y: number): number {
  if (!prev) return Math.PI / 2;
  const dx = x - prev.x, dy = y - prev.y;
  return Math.hypot(dx, dy) < 0.05 ? prev.heading : Math.atan2(dy, dx);
}

// ---------------------------------------------------------------- Shroom World (world units: a tile is 32)
/** The heroes the players are (by colour slot), and the monsters behind every hazard. */
export const HEROES = ["swordsman", "knight", "pirate", "ganfaul"];
/** Shroom World's walking speed (arcade-backend sugar.py: WALK / 2), world units/s: the heroes idle below 5% of it. */
export const SHROOM_WALK = 75;
// the archer stands at her post: idle between shots, never her walk on the spot (owner feedback 05184106)
export const SHROOM_IDLE: Record<string, number> = { ...Object.fromEntries(HEROES.map((h) => [h, SHROOM_WALK])), archer: SHROOM_WALK };
export const SHROOM_ROSTER: Record<string, RosterEntry> = {
  swordsman: { model: "swordsman", name: "Paladin", gait: "run", height: 46, attack: "slash" },
  knight: { model: "knight", name: "Knight", gait: "run", height: 47 },
  pirate: { model: "pirate", name: "Gunslinger", gait: "run", height: 46, attack: "shoot" },
  ganfaul: { model: "ganfaul", name: "Wizard", gait: "run", height: 47, attack: "cast" },
  mutant: { model: "mutant", name: "The Mutant", gait: "walk", height: 54 },
  nightshade: { model: "nightshade", name: "Nightshade", gait: "walk", height: 52, attack: "cast" },
  troll: { model: "troll", name: "Troll", gait: "walk", height: 66 },
  archer: { model: "archer", name: "Erika the archer", gait: "walk", height: 48, attack: "shoot" },
  "fire-dragon": { model: "fire-dragon", name: "Fire dragon", gait: "fly", height: 96, attack: "fly", rate: 1, altitude: 40,
    turn: 10 }, // eases into a new facing (~0.3 s), never snaps (art-director, L5)
};

/** What to draw for a Shroom World snapshot: every living player as their hero, every hazard's monster. `pl` is the
 *  blended players; `from`/`to` the two snapshots' players behind it (a hero whose two agree is standing: halt). */
export function shroomCast(g: { lvl: { i: number }; pl: any[]; en: any[]; from?: any[]; to?: any[] }): ModelDraw[] {
  const out: ModelDraw[] = [];
  for (const p of g.pl) if (p.al) out.push({ key: `p:${p.id}`, kind: HEROES[p.c % HEROES.length], x: p.x, y: p.y, heading: p.a,
    halt: g.from && g.to ? halted(g.from, g.to, p.id) : undefined });
  g.en.forEach((e, i) => {
    const key = `${g.lvl.i}:${i}`;
    if (e.k === "patrol" || e.k === "pack")
      e.p.forEach(([x, y]: number[], j: number) => out.push({ key: `${key}:${j}`, kind: "mutant", x, y, heading: e.f?.[j] }));
    else if (e.k === "chase") out.push({ key, kind: "nightshade", x: e.p[0][0], y: e.p[0][1] });
    else if (e.k === "spin") out.push({ key, kind: "troll", x: e.c[0], y: e.c[1], heading: Math.PI / 2, fight: true });
    else if (e.k === "boom") {
      const kind = e.by === "fire-dragon" ? "fire-dragon" : "archer";
      const [sx, sy] = e.s ?? e.h;
      // an archer's shoot clip is timed by her arrow (shroomHazards.ts writes it into `ac`: -1 not shooting); until
      // her blast can be told, she shoots over the end of the fuse
      const ac: number | undefined = kind === "archer" ? e.ac : undefined;
      out.push({ key, kind, x: sx, y: sy, heading: Math.atan2(e.h[1] - sy, e.h[0] - sx), speed: 0,
        // a dragon is fighting while it breathes (from late in its wind-up: dragonBreathP); it breathes in its "fly",
        // so its clip plays on unbroken (horde.ts)
        fight: kind === "archer" ? (ac !== undefined ? ac >= 0 : (e.fz ?? 0) > 0.35 || !!e.bl) : dragonBreathP(e.fz ?? 0, !!e.bl) !== null,
        clip: ac !== undefined && ac >= 0 ? ac : undefined });
    }
  });
  return out;
}

/** Do the two snapshots have player `id` at the same spot? (no allocation: a handful of players) */
function halted(from: any[], to: any[], id: unknown): boolean {
  let a: any, b: any;
  for (const q of from) if (q.id === id) { a = q; break; }
  for (const q of to) if (q.id === id) { b = q; break; }
  return !!a && !!b && a.x === b.x && a.y === b.y;
}

/** Fire dragons breathing onto their spots right now: Tower Defense's flame jet from the dragon's mouth (it flies:
 *  DRAGON_MOUTH above and ahead of its post) down onto the spot, from late in its wind-up through its whole blast, the
 *  spot burning once the blast starts (breathFx.ts, dragonBreathP). */
export function shroomBreaths(en: any[]): Breath[] {
  const out: Breath[] = [];
  en.forEach((e, i) => {
    if (e.k !== "boom" || e.by !== "fire-dragon") return;
    const p = dragonBreathP(e.fz ?? 0, !!e.bl);
    if (p === null) return;
    const [sx, sy] = e.s ?? e.h, a = Math.atan2(e.h[1] - sy, e.h[0] - sx);
    out.push({ id: 1000 + i, x: sx + Math.cos(a) * DRAGON_MOUTH.fwd, z: sy + Math.sin(a) * DRAGON_MOUTH.fwd, y: DRAGON_MOUTH.up,
      x2: e.h[0], z2: e.h[1], frost: false, p, r: e.r * 0.8 });
  });
  return out;
}

// ---------------------------------------------------------------- Bounty Hunters (world units: a hunter's radius is 16)
// the rogue assassin (owner: "it should look like a rogue assassin"): the Menagerie's Ninja with a dagger, knife stab clip
export const BOUNTY_ROSTER: Record<string, RosterEntry> = {
  ninja: { model: "ninja", name: "Ninja assassin", gait: "run", height: 76, weapon: { kind: "dagger", metres: 1.8 } },
};

/** Hunters (and their decoys) as ninja assassins (whose is whose: a ring in their colour on the 2D layer); `st` = mid-stab. */
export function bountyCast(hunters: any[]): ModelDraw[] {
  return hunters.map((h) => ({ key: `h:${h.id}`, kind: "ninja", x: h.x, y: h.y, heading: h.a, fight: !!h.st }));
}
