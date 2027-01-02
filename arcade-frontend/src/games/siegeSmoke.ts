// Nexin Siege: a smoke grenade's cloud as the server works it out (arcade-backend/arcade/games/siege_smoke.py; siegeMove.fixture.json keeps
// them alike): where it is and what it hides. The page only draws and shades with it: whom you see is the server's word.
import { WALL, type SiegeMap } from "./siegeMapLogic";

/** steps a smoke grenade takes to open, steps its cloud stays and grows, its radius, and m of it that anybody sees through */
export const SMOKE_FUSE = 35, SMOKE_STEPS = 300, SMOKE_GROWS = 30, SMOKE_R = 3.5, SMOKE_SEES = 2;
const WAYS = 64, STEP = 0.1, LOOK = 0.5, TAU = Math.PI * 2;

export class Cloud {
  r = 0; readonly ways: number[] = []; private walled = false;
  constructor(m: SiegeMap, public x: number, public y: number, public age = 0) {
    for (let i = 0; i < WAYS; i++) this.ways.push(open(m, x, y, Math.cos((i / WAYS) * TAU), Math.sin((i / WAYS) * TAU)));
    this.walled = Math.min(...this.ways) < SMOKE_R; this.grow(0);
  }
  /** So many steps on. False: it is gone. */
  grow(steps = 1): boolean { this.age += steps; this.r = SMOKE_R * Math.min(1, this.age / SMOKE_GROWS); return this.age < SMOKE_STEPS; }
  /** Is this place in the smoke? It gets round no wall. */
  holds(x: number, y: number): boolean {
    const dx = x - this.x, dy = y - this.y, d = dx * dx + dy * dy;
    if (d > this.r * this.r) return false;
    if (!this.walled || d < 1e-6) return true;
    const i = ((Math.floor((Math.atan2(dy, dx) / TAU) * WAYS) % WAYS) + WAYS) % WAYS;
    return d <= Math.min(this.ways[i], this.ways[(i + 1) % WAYS]) ** 2;
  }
  /** m of smoke on the line from here to there. */
  between(x: number, y: number, tx: number, ty: number): number {
    const dx = tx - x, dy = ty - y, fx = this.x - x, fy = this.y - y, ll = dx * dx + dy * dy;
    if (!ll) return 0;
    const t = (fx * dx + fy * dy) / ll, ex = fx - dx * t, ey = fy - dy * t, out = this.r * this.r - ex * ex - ey * ey;
    if (out <= 0) return 0;
    const half = Math.sqrt(out / ll), a = Math.max(0, t - half), b = Math.min(1, t + half);
    if (b <= a) return 0;
    const long = (b - a) * Math.sqrt(ll);
    if (!this.walled) return long;
    const n = Math.max(1, Math.ceil(long / LOOK)); let held = 0;
    for (let i = 0; i < n; i++) { const k = a + ((b - a) * (i + 0.5)) / n; if (this.holds(x + dx * k, y + dy * k)) held++; }
    return (long * held) / n;
  }
}
/** m to the first wall this way, at most SMOKE_R. */
function open(m: SiegeMap, x: number, y: number, dx: number, dy: number): number {
  for (let k = 1; k * STEP < SMOKE_R; k++) if (m.at(Math.floor(x + dx * k * STEP), Math.floor(y + dy * k * STEP)) === WALL) return k * STEP;
  return SMOKE_R;
}
/** Is there too much smoke between these two places? Two clouds on the same line count as both. */
export function hidden(clouds: readonly Cloud[], x: number, y: number, tx: number, ty: number): boolean {
  if ((tx - x) ** 2 + (ty - y) ** 2 <= SMOKE_SEES * SMOKE_SEES) return false;
  let of = 0; for (const c of clouds) if ((of += c.between(x, y, tx, ty)) > SMOKE_SEES) return true;
  return false;
}

interface Kept { key: string; id: number; n: number; c: Cloud }
/** Every cloud this page knows of: those the server tells of, and your own as soon as your grenade opens here. */
export class Smokes {
  readonly list: Kept[] = []; private made = 0;
  constructor(private m: SiegeMap) {}
  get clouds(): Cloud[] { return this.list.map((q) => q.c); }
  /** Your own grenade of input `n` opens here now, before the server says so. */
  mine(n: number, x: number, y: number): void { this.list.push({ key: `m${++this.made}`, id: 0, n, c: new Cloud(this.m, x, y) }); }
  /** Rows of an update, [id, x, y, steps since it opened, the input it was thrown on if it is yours], and how many steps this page is ahead. The new ones are returned. */
  told(rows: readonly number[][] | undefined, ack: number, lead: number): Kept[] {
    const fresh: Kept[] = [];
    for (const [id, x, y, age, n = -1] of rows ?? []) {
      const had = this.list.find((q) => q.id === id); if (had) { had.c.grow(Math.max(0, age + lead - had.c.age)); continue; } // it makes room for another
      const own = n >= 0 ? this.list.find((q) => q.n === n && !q.id) : undefined, u = x / 100, v = y / 100;
      if (own && Math.hypot(own.c.x - u, own.c.y - v) < 0.1) { own.id = id; continue; }
      const c = new Cloud(this.m, u, v, age + lead);
      if (own) { own.id = id; own.c = c; continue; }
      const q = { key: `s${id}`, id, n, c }; this.list.push(q); fresh.push(q);
    }
    for (let i = this.list.length - 1; i >= 0; i--) { const q = this.list[i]; if (!q.id && ack > q.n + SMOKE_FUSE + 6) this.list.splice(i, 1); } // the server knows of no such cloud
    return fresh;
  }
  step(): void { for (let i = this.list.length - 1; i >= 0; i--) if (!this.list[i].c.grow()) this.list.splice(i, 1); }
  clear(): void { this.list.length = 0; }
  /** Does anybody stand in smoke here? */
  at(x: number, y: number): boolean { return this.list.some((q) => q.c.holds(x, y)); }
}
