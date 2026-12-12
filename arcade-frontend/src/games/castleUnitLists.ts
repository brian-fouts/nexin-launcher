// P8 (docs/arcade/castle-squabble.md "Performance"): the per-frame unit lists for CastleUnits, built into arrays and
// objects kept from frame to frame (no per-frame Map/array/object garbage at 400 units). Pure (tested).
import type { HordeDraw } from "../td/render/horde";
import type { WagonDraw } from "./catapultWagon";
import { CASTLE_ROSTER, VEHICLES, headingFrom } from "./castleUnitsLogic";
import { levelScale, unitTier } from "./castleUnitTier";

/** A Horde draw with its level's tier (castleUnitTier.ts: the armour mask's look; castleVat.ts aPaint.w). */
export type CastleDraw = HordeDraw & { tier?: number;
  /** its speed with almost no smoothing (u/s, ~33 ms): a walker's gait clip and cadence follow it, so a march that the
   *  server ends at once (an instant brake) leaves the run clip at once (art step 3 review r1: no held stride) */
  pace?: number };
/** How much bigger a unit of `kind` at level `lvl` is drawn (castleUnitTier.ts levelScale: capped per kind below the
 *  castle wall). */
export const kindScale = (kind: string, lvl: number | undefined) => levelScale(CASTLE_ROSTER[kind]?.height ?? 80, lvl);

export type UnitDraw = { id: number; kind: string; tm: number; x: number; y: number; fight: boolean;
  /** hp 0..1 and its side's colour (CSS): the Catapult Wagon shakes when hit and flies its side's banner */
  hp?: number; col?: string;
  /** its level 1-10 (castle.py: its building's): its tier's armour, drawn bigger (castleUnitTier.ts) */
  lvl?: number;
  /** a Harpy mid-shriek (castleShriek.ts ShriekClips): plays its shriek clip */
  shriek?: boolean;
  /** a fighting unit's target (castleUnitsLogic.ts Aims), NaN/undefined if unknown: it faces it, inside its cone */
  ax?: number; ay?: number };

/** How fast `pace` follows the measured speed (1/s): ~2 frames at 60 fps. */
export const PACE_RATE = 30;

type Prev = { x: number; y: number; heading: number; speed: number; pace: number; seen: number };

/** A growable list of reused objects: `next()` hands out the i-th one (made once), `items` is the live part. */
export class Pool<T> {
  readonly items: T[] = [];
  private all: T[] = [];
  constructor(private readonly make: () => T) {}
  reset() { this.items.length = 0; }
  next(): T {
    const n = this.items.length;
    if (n === this.all.length) this.all.push(this.make());
    const o = this.all[n];
    this.items.push(o);
    return o;
  }
}

export class UnitLists {
  /** Per Horde kind: this frame's draws (the same array and objects every frame). */
  readonly byKind = new Map<string, Pool<CastleDraw>>();
  readonly wagons = new Pool<WagonDraw>(() => ({ id: 0, x: 0, z: 0, heading: 0, speed: 0, attacking: false }));
  private prev = new Map<number, Prev>();
  private frame = 0;

  constructor(kinds: Iterable<string>) {
    for (const k of kinds) this.byKind.set(k, new Pool<CastleDraw>(() => ({ id: 0, x: 0, y: 0, z: 0, heading: 0, scale: 1, speed: 0, pace: 0, frozen: false, tint: null, shrieking: false, tier: 0 })));
  }

  /** This frame's units into byKind / wagons (heading from the last position, speed smoothed); units gone are forgotten. */
  build(list: readonly UnitDraw[], dt: number) {
    const f = ++this.frame;
    for (const p of this.byKind.values()) p.reset();
    this.wagons.reset();
    for (const u of list) {
      let p = this.prev.get(u.id);
      const heading = u.fight ? headingFrom(p, u.x, u.y, u.tm, dt, u.ax ?? NaN, u.ay ?? NaN) : headingFrom(p, u.x, u.y, u.tm, dt);
      let speed = 0, pace = 0;
      if (p && dt > 0) {
        const raw = Math.hypot(u.x - p.x, u.y - p.y) / dt;
        speed = p.speed + (raw - p.speed) * Math.min(1, dt * 8);
        pace = p.pace + (raw - p.pace) * Math.min(1, dt * PACE_RATE);
      }
      if (!p) this.prev.set(u.id, (p = { x: 0, y: 0, heading: 0, speed: 0, pace: 0, seen: 0 }));
      p.x = u.x; p.y = u.y; p.heading = heading; p.speed = speed; p.pace = pace; p.seen = f;
      if (VEHICLES.has(u.kind)) {
        const w = this.wagons.next();
        w.id = u.id; w.x = u.x; w.z = u.y; w.heading = heading; w.speed = speed; w.attacking = u.fight; w.hp = u.hp; w.color = u.col; w.scale = kindScale(u.kind, u.lvl); w.tier = unitTier(u.lvl);
        continue;
      }
      const pool = this.byKind.get(u.kind);
      if (!pool) continue;
      const d = pool.next();
      d.id = u.id; d.x = u.x; d.y = 0; d.z = u.y; d.heading = heading; d.scale = kindScale(u.kind, u.lvl); d.tier = unitTier(u.lvl); d.speed = speed; d.pace = pace; d.frozen = false;
      d.tint = null; d.attacking = u.fight; d.shrieking = !!u.shriek; d.color = u.col;
    }
    for (const [id, p] of this.prev) if (p.seen !== f) this.prev.delete(id);
  }

  /** A unit died: forget its last position. */
  forget(id: number) { this.prev.delete(id); }
}

/** The unit under the pointer at game point (px, py), or null: its body stands up from its ground point (the tilted
 *  camera shows ~0.68 of its height), so it is hit within a box over it; the nearest wins. */
export function unitUnder<T extends { kind: string; x: number; y: number; lvl?: number }>(items: readonly T[], px: number, py: number): T | null {
  let best: T | null = null, bd = Infinity;
  for (const u of items) {
    const h = (CASTLE_ROSTER[u.kind]?.height ?? 80) * kindScale(u.kind, u.lvl) * 0.68, half = Math.max(14, h * 0.3);
    const dx = Math.abs(px - u.x), up = u.y - py; // up: how far above its feet
    if (dx > half || up < -half * 0.5 || up > h + (CASTLE_ROSTER[u.kind]?.altitude ?? 0) * 0.68) continue;
    const d = dx + Math.abs(up - h / 2) * 0.5;
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

/** What hovering a unit shows: its name and level ("Orc Grunt · L4"). */
export const unitLabel = (kind: string, lvl: number | undefined) =>
  `${CASTLE_ROSTER[kind]?.name ?? kind} · L${Math.min(10, Math.max(1, Math.round(lvl ?? 1)))}`;
