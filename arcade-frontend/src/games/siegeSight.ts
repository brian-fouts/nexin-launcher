// Nexin Siege: what you see from where you stand, cell by cell, as the server decides it (arcade-backend/arcade/games/siege_sight.py).
// The page only shades with it what you can't see and keeps there what you saw last: whom you see is the server's word.
import { WALL, type SiegeMap } from "./siegeMapLogic";

/** A field reaches this many cells each way. */
export const FW = 25, FH = 15, SPAN = 2 * FW + 1;

/** 1 where nothing is between this cell and the one you look from: [(y - cy + FH) * SPAN + x - cx + FW]. The line runs from middle to
 *  middle; one exactly through a corner touches neither neighbour. The land around the map hides nothing. */
export function look(m: SiegeMap, cx: number, cy: number, out: Uint8Array = new Uint8Array(SPAN * (2 * FH + 1))): Uint8Array {
  for (let dy = -FH; dy <= FH; dy++) for (let dx = -FW; dx <= FW; dx++) {
    const ax = Math.abs(dx), ay = Math.abs(dy), sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    let x = 0, y = 0, i = 0, j = 0, free = 1;
    while (x !== dx || y !== dy) {
      const a = (2 * i + 1) * ay, b = (2 * j + 1) * ax;
      if (ax && (!ay || a <= b)) { x += sx; i++; if (ay && a === b) { y += sy; j++; } } else { y += sy; j++; }
      if ((x !== dx || y !== dy) && cx + x >= 0 && cy + y >= 0 && cx + x < m.size && cy + y < m.size && m.at(cx + x, cy + y) === WALL) { free = 0; break; }
    }
    out[(dy + FH) * SPAN + dx + FW] = free;
  }
  return out;
}

/** The shade over the ground you can't see, one value a cell, moving gently from step to step. */
export class Fog {
  private field: Uint8Array | null = null;
  private at = -1;
  private cx = 0; private cy = 0;
  readonly dark: Float32Array;
  constructor(private m: SiegeMap) { this.dark = new Float32Array(m.size * m.size).fill(1); }

  /** You stand at (x, y) now. */
  stand(x: number, y: number): void {
    const cx = Math.floor(x), cy = Math.floor(y), k = cy * this.m.size + cx;
    if (k === this.at) return;
    this.at = k; this.cx = cx; this.cy = cy;
    this.field = look(this.m, cx, cy, this.field ?? undefined);
  }
  /** Is (x, y) in plain sight, as far as a field reaches? */
  sees(x: number, y: number): boolean {
    const dx = Math.floor(x) - this.cx + FW, dy = Math.floor(y) - this.cy + FH;
    return !!this.field && dx >= 0 && dy >= 0 && dx < SPAN && dy <= 2 * FH && this.field[dy * SPAN + dx] === 1;
  }
  /** Moves the shade on, for the cells within (w, h) m. */
  update(dt: number, w: number, h: number): void {
    const n = this.m.size, k = Math.min(1, dt / 0.12);
    for (let y = Math.max(0, Math.floor(this.cy - h)); y <= Math.min(n - 1, this.cy + h); y++) for (let x = Math.max(0, Math.floor(this.cx - w)); x <= Math.min(n - 1, this.cx + w); x++) {
      const i = y * n + x;
      this.dark[i] += ((this.sees(x, y) ? 0 : 1) - this.dark[i]) * k;
    }
  }
}
