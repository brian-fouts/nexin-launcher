// Nexin Siege: what you see from where you stand, cell by cell, as the server decides it (arcade-backend/arcade/games/siege_sight.py).
// The page only shades with it what you can't see and keeps there what you saw last: whom you see is the server's word.
import { hidden, type Cloud } from "./siegeSmoke";
import { WALL, type SiegeMap } from "./siegeMapLogic";

/** m round him that he doesn't see through a scope (siege_data.py) */
const SCOPE_BLIND = 10;
/** A field reaches this many cells each way. */
export const FW = 25, FH = 15, SPAN = 2 * FW + 1;

/** 1 where nothing is between this cell and the one you look from: [(y - cy + FH) * SPAN + x - cx + FW]. The line runs from middle to
 *  middle; one exactly through a corner touches neither neighbour. The land around the map hides nothing. */
export function look(m: SiegeMap, cx: number, cy: number, out: Uint8Array = new Uint8Array(SPAN * (2 * FH + 1))): Uint8Array {
  for (let dy = -FH; dy <= FH; dy++) for (let dx = -FW; dx <= FW; dx++) out[(dy + FH) * SPAN + dx + FW] = line(m, cx, cy, dx, dy);
  return out;
}
function line(m: SiegeMap, cx: number, cy: number, dx: number, dy: number): number {
  const ax = Math.abs(dx), ay = Math.abs(dy), sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  let x = 0, y = 0, i = 0, j = 0, free = 1;
  while (x !== dx || y !== dy) {
    const a = (2 * i + 1) * ay, b = (2 * j + 1) * ax;
    if (ax && (!ay || a <= b)) { x += sx; i++; if (ay && a === b) { y += sy; j++; } } else { y += sy; j++; }
    if ((x !== dx || y !== dy) && cx + x >= 0 && cy + y >= 0 && cx + x < m.size && cy + y < m.size && m.at(cx + x, cy + y) === WALL) { free = 0; break; }
  }
  return free;
}

/** The shade over the ground you can't see, one value a cell, moving gently from step to step. */
export class Fog {
  private field: Uint8Array | null = null;
  private at = -1;
  private cx = 0; private cy = 0;
  readonly dark: Float32Array;
  constructor(private m: SiegeMap) { this.dark = new Float32Array(m.size * m.size).fill(1); }

  /** Through a scope: what is seen from here over the whole map, each line worked out when it is first asked for. 2: not yet */
  private far: Uint8Array | null = null; private out = false;
  /** He looks through a scope, or not: the same lines of sight, but as far as you like, and nothing near him. */
  scoped(on: boolean): void { this.out = on; if (on) this.far ??= new Uint8Array(this.m.size * this.m.size).fill(2); }
  private reaches(x: number, y: number): boolean {
    const n = this.m.size, u = Math.floor(x), v = Math.floor(y); if (u < 0 || v < 0 || u >= n || v >= n) return false;
    const i = v * n + u; if (this.far![i] === 2) this.far![i] = (u - this.cx) ** 2 + (v - this.cy) ** 2 >= SCOPE_BLIND ** 2 && line(this.m, this.cx, this.cy, u - this.cx, v - this.cy) ? 1 : 0;
    return this.far![i] === 1;
  }
  /** You stand at (x, y) now. */
  stand(x: number, y: number): void {
    this.px = x; this.py = y;
    const cx = Math.floor(x), cy = Math.floor(y), k = cy * this.m.size + cx;
    if (k === this.at) return;
    this.at = k; this.cx = cx; this.cy = cy; this.far = this.out ? new Uint8Array(this.m.size * this.m.size).fill(2) : null;
    this.field = look(this.m, cx, cy, this.field ?? undefined);
  }
  private px = 0; private py = 0; private behind: Uint8Array | null = null; private due = 0;
  /** the smoke there is now (siegeSmoke.ts) */
  clouds: readonly Cloud[] = [];
  /** Is (x, y) in plain sight, as far as a field reaches, with no more smoke between than anybody sees through? */
  sees(x: number, y: number): boolean { return this.open(x, y) && !(this.clouds.length && hidden(this.clouds, this.px, this.py, x, y)); }
  /** With no wall between: what flies is seen through smoke too. */
  open(x: number, y: number): boolean {
    if (this.out) return this.reaches(x, y);
    const dx = Math.floor(x) - this.cx + FW, dy = Math.floor(y) - this.cy + FH;
    return !!this.field && dx >= 0 && dy >= 0 && dx < SPAN && dy <= 2 * FH && this.field[dy * SPAN + dx] === 1;
  }
  private past = 0; // how much of the shade past the map's edge is gone
  /** The shade at a cell, 0 to 1. Past the map's edge as at the edge; through a scope, which looks out there, it is gone 2 m on. */
  shade(x: number, y: number): number {
    const n = this.m.size, u = Math.max(0, Math.min(n - 1, x)), v = Math.max(0, Math.min(n - 1, y));
    return this.dark[v * n + u] * (1 - this.past * Math.min(1, Math.max(Math.abs(x - u), Math.abs(y - v)) / 2));
  }
  /** Moves the shade on, for the cells within (w, h) m of (x0, y0), which is where you stand unless you look through a scope. */
  update(dt: number, w: number, h: number, x0 = this.cx, y0 = this.cy): void {
    x0 = Math.floor(x0); y0 = Math.floor(y0);
    const n = this.m.size, k = Math.min(1, dt / 0.12);
    if (!this.clouds.length) this.behind = null;
    else if (!this.behind || (this.due -= dt) <= 0) { // what smoke hides, worked out anew 15 times a second: it moves slowly, and so does the shade
      this.due = 1 / 15; const b = (this.behind ??= new Uint8Array(n * n)), near = this.clouds.filter((c) => Math.abs(c.x - x0) < w + 4 && Math.abs(c.y - y0) < h + 4);
      for (let y = Math.max(0, y0 - h); y <= Math.min(n - 1, y0 + h); y++) for (let x = Math.max(0, x0 - w); x <= Math.min(n - 1, x0 + w); x++) b[y * n + x] = near.length && hidden(near, this.px, this.py, x + 0.5, y + 0.5) ? 1 : 0;
    }
    this.past += ((this.out ? 1 : 0) - this.past) * k;
    for (let y = Math.max(0, y0 - h); y <= Math.min(n - 1, y0 + h); y++) for (let x = Math.max(0, x0 - w); x <= Math.min(n - 1, x0 + w); x++) {
      const i = y * n + x;
      this.dark[i] += ((this.open(x, y) && !this.behind?.[i] ? 0 : 1) - this.dark[i]) * k;
    }
  }
}
