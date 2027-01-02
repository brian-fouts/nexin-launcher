// Nexin Siege: the vehicles this page knows of (the server's: arcade-backend/arcade/games/siege_cars.py). They are shown as people are: where
// they really were a moment ago, on the way they went (siegeWorld.ts Others). Only the one you steer runs ahead (Me). An enemy's is remembered
// where you saw it last until you see that place again.
import { CAR, CARS } from "./siegeGear";
import { gap } from "./siegeMoveLogic";
import type { SiegeMap } from "./siegeMapLogic";

const ON = 3, GAP = 12, FAR = 4; // as siegeWorld.ts: steps shown going on, steps out of sight and still shown driving on, m that is a jump
const mix = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
export interface CarSeen {
  id: number; ours: boolean; /** as the server told of it last */ x: number; y: number; a: number; gun: number;
  /** 0 to 1; money paid for it; 0 to 1 */
  done: number; paid: number; health: number; /** an enemy's unfinished one that they left alone */ left: boolean;
  /** who steers, and who is at its gun (0: nobody) */
  seats: [number, number];
  way: { s: number; x: number; y: number; a: number }[]; lost: boolean; ghost: boolean;
}
/** What V does here. */
export type CarOffer = { what: "board"; seat: 0 | 1; health: number } | { what: "taken" } | { what: "pay"; paid: number; done: number } | { what: "owned"; done: number } | { what: "start" };

export class Cars {
  readonly all = new Map<number, CarSeen>();
  /** the middles of the workshops' bays */
  constructor(private m: SiegeMap, private bays: readonly (readonly number[])[] = []) {}

  /** The rows of an update; `mine`: the one you sit in, which stops you at nothing. Gives back who is gone. */
  told(s: number, rows: readonly number[][] | undefined, mine: number, clock: number): number[] {
    const now = new Set<number>(), gone: number[] = [];
    for (const r of rows ?? []) {
      const [id, , cx, cy, ca, cg, ours, done, paid, health, driver, gunner] = r, x = cx / 100, y = cy / 100, a = ca / 1000, was = this.all.get(id), end = was?.way.at(-1);
      now.add(id);
      const on = was && end && !was.ghost && s - end.s <= GAP && Math.hypot(x - end.x, y - end.y) < FAR ? was : undefined, way = on ? on.way : [];
      if (!on || s > end!.s) way.push({ s, x, y, a }); if (way.length > 12) way.shift();
      this.all.set(id, { id, ours: ours > 0, x, y, a, gun: cg / 100, done: done / 100, left: ours < 0, paid, health: health / 100, seats: [driver, gunner], way, lost: false, ghost: false });
    }
    for (const c of this.all.values()) if (!now.has(c.id)) { if (c.ours) { this.all.delete(c.id); gone.push(c.id); } else { c.lost = true; this.fade(c, clock); } }
    this.m.cars = [...this.all.values()].filter((c) => c.id !== mine);
    return gone;
  }
  /** Those out of sight whose place is seen to be empty. */
  look(seen: (x: number, y: number) => boolean): number[] {
    const gone: number[] = [];
    for (const c of this.all.values()) if (c.ghost && seen(c.x, c.y)) { this.drop(c.id); gone.push(c.id); }
    return gone;
  }
  drop(id: number): void { this.all.delete(id); this.m.cars = this.m.cars.filter((c) => (c as CarSeen).id !== id); }
  clear(): number[] { const ids = [...this.all.keys()]; this.all.clear(); this.m.cars = []; return ids; }
  step(clock: number): void { for (const c of this.all.values()) this.fade(c, clock); }
  private fade(c: CarSeen, clock: number): void {
    if (!c.lost || c.ghost || clock <= c.way.at(-1)!.s + ON) return;
    Object.assign(c, this.at(c, clock)); c.ghost = true; c.seats = [0, 0];
  }
  /** Where it is shown when the server's step `t` is. */
  at(c: CarSeen, t: number): { x: number; y: number; a: number } {
    if (c.ghost) return { x: c.x, y: c.y, a: c.a };
    const w = c.way; let i = w.length - 1; while (i > 0 && w[i].s > t) i--;
    const p = w[i], n = w[i + 1];
    if (t <= p.s || (!n && !i)) return { x: p.x, y: p.y, a: p.a };
    const o = n ? p : w[i - 1], q = n ?? p, k = n ? (t - p.s) / (n.s - p.s) : 1 + Math.min(ON, t - p.s) / (p.s - o.s);
    return { x: o.x + (q.x - o.x) * k, y: o.y + (q.y - o.y) * k, a: mix(o.a, q.a, k) };
  }
  /** The one nearest to a place, within `far` m of its side. */
  near(x: number, y: number, far: number, ok: (c: CarSeen) => boolean = () => true): CarSeen | undefined {
    let best = far, who: CarSeen | undefined;
    for (const c of this.all.values()) if (ok(c)) { const d = gap(c, x, y); if (d <= best) { best = d; who = c; } }
    return who;
  }
  /** What V does for somebody who stands here (siege_cars.py press). */
  offer(x: number, y: number): CarOffer | null {
    const c = this.near(x, y, CARS.door, (q) => q.done >= 1);
    if (c) { const i = c.seats.indexOf(0); return i < 0 || (!c.ours && c.seats.some((n) => n)) ? { what: "taken" } : { what: "board", seat: i as 0 | 1, health: c.health }; }
    const f = this.near(x, y, CARS.reach, (q) => q.done < 1); if (f && !f.ours && !f.left) return { what: "owned", done: f.done }; if (f) return { what: "pay", paid: f.paid, done: f.done };
    return this.bays.some(([bx, by]) => gap({ x: bx, y: by, a: -Math.PI / 2 }, x, y) <= CARS.reach) ? { what: "start" } : null;
  }
  /** The one an engineer's tool would work on from here. */
  job(x: number, y: number): CarSeen | undefined { return this.near(x, y, CARS.reach, (c) => (c.done < 1 ? (c.ours || c.left) && c.done < c.paid / CAR.price - 0.005 : c.ours && c.health < 1)); }
}
