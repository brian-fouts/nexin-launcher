// Nexin Tanks: one step of driving, walking and of a shot, exactly as the server does it (arcade-backend/arcade/games/
// tanks_drive.py), so your own tank answers at once. tanksDrive.fixture.json holds drives both must reproduce.
export const FWD = 1, BACK = 2, LEFT = 4, RIGHT = 8, FIRE = 16, BEAM = 32, ROCKET = 64;
export const DT = 1 / 30;
export const TANK_R = 0.95, SPEED = 6, REVERSE = 3, ACCEL = 12, TURN = Math.PI, WALK = 2.5, WALK_R = 0.35;
export const LAVA = 1, ROCK = 2;
/** x, y, w, h */
export type Box = readonly [number, number, number, number];
/** x, y, heading, speed */
export interface Body { x: number; y: number; a: number; v: number }
/** A city's centre and how its ground is mirrored. */
export type Site = readonly [number, number, number, number];
export interface Ground { at(x: number, y: number): number }

export class TankMap implements Ground {
  readonly size: number;
  readonly tiles: Uint8Array;
  constructor(file: { half: number; tiles: string }) {
    const h = file.half, n = this.size = 2 * h, raw = atob(file.tiles), t = this.tiles = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y < h ? y : n - 1 - y) * h + (x < h ? x : n - 1 - x);
      t[y * n + x] = (raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3;
    }
  }
  at(x: number, y: number) {
    return x < 0 || y < 0 || x >= this.size || y >= this.size ? ROCK : this.tiles[Math.floor(y) * this.size + Math.floor(x)];
  }
}

const out = (p: { x: number; y: number }, r: number, bx: number, by: number, bw: number, bh: number) => {
  const nx = Math.min(Math.max(p.x, bx), bx + bw), ny = Math.min(Math.max(p.y, by), by + bh);
  const dx = p.x - nx, dy = p.y - ny, d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return;
  if (d2 === 0) {
    const l = p.x - bx, q = bx + bw - p.x, u = p.y - by, d = by + bh - p.y, least = Math.min(l, q, u, d);
    if (least === l) p.x = bx - r; else if (least === q) p.x = bx + bw + r; else if (least === u) p.y = by - r; else p.y = by + bh + r;
    return;
  }
  const d = Math.sqrt(d2);
  p.x = nx + (dx / d) * r; p.y = ny + (dy / d) * r;
};

export function pushOut(m: Ground, p: { x: number; y: number }, r: number, boxes: readonly Box[]) {
  for (let k = 0; k < 2; k++) {
    // the tiles are chosen once, from where the round began
    const y0 = Math.floor(p.y - r), y1 = Math.floor(p.y + r);
    for (let ty = y0; ty <= y1; ty++) {
      const x0 = Math.floor(p.x - r), x1 = Math.floor(p.x + r);
      for (let tx = x0; tx <= x1; tx++) if (m.at(tx + 0.5, ty + 0.5)) out(p, r, tx, ty, 1, 1);
    }
    for (const b of boxes) out(p, r, b[0], b[1], b[2], b[3]);
  }
}

const toward = (v: number, want: number, by: number) => (v < want ? Math.min(want, v + by) : Math.max(want, v - by));

/** One step of a tank, in place. */
export function drive(m: Ground, s: Body, keys: number, boxes: readonly Box[], pace = 1) {
  const turn = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0), go = (keys & FWD ? 1 : 0) - (keys & BACK ? 1 : 0);
  s.a += turn * TURN * DT;
  if (s.a > Math.PI) s.a -= 2 * Math.PI; else if (s.a <= -Math.PI) s.a += 2 * Math.PI;
  s.v = toward(s.v, go > 0 ? SPEED * pace : go < 0 ? -REVERSE * pace : 0, ACCEL * DT);
  const ux = Math.cos(s.a), uy = Math.sin(s.a), x0 = s.x, y0 = s.y;
  s.x += ux * s.v * DT; s.y += uy * s.v * DT;
  pushOut(m, s, TANK_R, boxes);
  const along = ((s.x - x0) * ux + (s.y - y0) * uy) / DT;
  if (s.v > 0) s.v = Math.max(0, Math.min(s.v, along)); else if (s.v < 0) s.v = Math.min(0, Math.max(s.v, along));
}

/** The yard of a site's holding cell on the map, mirrored with the site. */
export function cellBox(site: Site, cell: Box): Box {
  const [cx, cy, sx, sy] = site, [x, y, w, h] = cell;
  return [cx + (sx > 0 ? x : -x - w), cy + (sy > 0 ? y : -y - h), w, h];
}
/** Its four walls, outside the yard. */
export function cellWalls(site: Site, cell: Box, k: number): Box[] {
  const [x, y, w, h] = cellBox(site, cell);
  return [[x - k, y - k, w + 2 * k, k], [x - k, y + h, w + 2 * k, k], [x - k, y, k, h], [x + w, y, k, h]];
}

/** One step of a person in the holding cell, in place. */
export function walk(yard: Box, s: Body, keys: number) {
  const dx = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0), dy = (keys & BACK ? 1 : 0) - (keys & FWD ? 1 : 0);
  if (!dx && !dy) { s.v = 0; return; }
  const k = (WALK * DT) / Math.sqrt(dx * dx + dy * dy), [bx, by, bw, bh] = yard;
  s.x = Math.min(Math.max(s.x + dx * k, bx + WALK_R), bx + bw - WALK_R);
  s.y = Math.min(Math.max(s.y + dy * k, by + WALK_R), by + bh - WALK_R);
  s.a = Math.atan2(dy, dx); s.v = WALK;
}

function enter(x: number, y: number, ux: number, uy: number, b: Box): number | null {
  let t0 = 0, t1 = Infinity;
  for (const [p, u, lo, hi] of [[x, ux, b[0], b[0] + b[2]], [y, uy, b[1], b[1] + b[3]]]) {
    if (u === 0) { if (p < lo || p > hi) return null; continue; }
    const a = (lo - p) / u, c = (hi - p) / u;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    if (t0 > t1) return null;
  }
  return t0;
}

/** How far a shot flies before rock or one of `boxes` stops it, at most `far`. Lava doesn't. */
export function rockAhead(m: Ground, x: number, y: number, ux: number, uy: number, far: number, boxes: readonly Box[]): number {
  let best = far;
  for (const b of boxes) { const t = enter(x, y, ux, uy, b); if (t !== null && t < best) best = t; }
  let tx = Math.floor(x), ty = Math.floor(y), d = 0;
  const sx = ux > 0 ? 1 : -1, sy = uy > 0 ? 1 : -1;
  let nx = ux ? (tx + (sx > 0 ? 1 : 0) - x) / ux : Infinity, ny = uy ? (ty + (sy > 0 ? 1 : 0) - y) / uy : Infinity;
  while (d < best) {
    if (m.at(tx + 0.5, ty + 0.5) === ROCK) return d;
    if (nx < ny) { d = nx; tx += sx; nx += Math.abs(1 / ux); } else { d = ny; ty += sy; ny += Math.abs(1 / uy); }
  }
  return best;
}
