// Nexin Siege: one step of a soldier and one of a shot, exactly as the server takes them (arcade-backend/arcade/games/siege_move.py), so your
// own soldier answers at once and a shot is sent only once. siegeMove.fixture.json holds runs both must reproduce.
import { KERB, LOW, WALL, type SiegeMap } from "./siegeMapLogic";

export const FWD = 1, BACK = 2, LEFT = 4, RIGHT = 8, FIRE = 16;
export const DT = 1 / 30;
const ACCEL = 6, COAST = Math.exp(-3 * DT), STOP = 0.05, BACKWARDS = 0.75, HALF = Math.sqrt(0.5), BOUNCES_A_STEP = 3;

export interface Body { x: number; y: number; vx: number; vy: number }
/** over: steps it still crosses low cover. */
export interface Shot extends Body { bounces: number; over: number }

/** How much of your speed the weight you carry leaves: 1 up to the limit, half just over it, 0 from 50% over. */
export function loadFactor(weight: number, limit: number): number {
  const over = (weight - limit) / limit;
  return over <= 0 ? 1 : Math.max(0, 0.5 - over);
}

/** One step of a soldier, in place. Keys go by the way it faces (`a`). */
export function move(m: SiegeMap, s: Body, keys: number, a: number, top: number, load: number, r: number): void {
  const go = (keys & FWD ? 1 : 0) - (keys & BACK ? 1 : 0), side = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0);
  let { vx, vy } = s;
  if ((go || side) && load > 0) {
    let k = top * load;
    if (go < 0) k *= BACKWARDS;
    if (go && side) k *= HALF;
    const ca = Math.cos(a), sa = Math.sin(a);
    let dx = (ca * go - sa * side) * k - vx, dy = (sa * go + ca * side) * k - vy;
    const d = Math.sqrt(dx * dx + dy * dy), by = ACCEL * top * load * load * DT;
    if (d > by) { dx = (dx / d) * by; dy = (dy / d) * by; }
    vx += dx; vy += dy;
  } else if (vx || vy) {
    vx *= COAST; vy *= COAST;
    if (vx * vx + vy * vy < (STOP * top) ** 2) vx = vy = 0;
  }
  const x0 = s.x, y0 = s.y;
  s.vx = vx; s.vy = vy;
  if (!vx && !vy) return;
  const x = x0 + vx * DT, y = y0 + vy * DT;
  s.x = x; s.y = y;
  pushOut(m, s, r);
  if (s.x !== x || s.y !== y) { // what got in the way takes that part of the speed
    let wx = (s.x - x0) / DT, wy = (s.y - y0) / DT;
    const was = Math.sqrt(vx * vx + vy * vy), now = Math.sqrt(wx * wx + wy * wy);
    if (now > was) { wx = (wx / now) * was; wy = (wy / now) * was; }
    s.vx = wx; s.vy = wy;
  }
}

/** A circle out of every cell that stops feet. Two rounds, so a corner settles. */
function pushOut(m: SiegeMap, p: { x: number; y: number }, r: number): void {
  for (let round = 0; round < 2; round++) {
    const y0 = Math.floor(p.y - r), y1 = Math.floor(p.y + r); // the rows are chosen once, the columns once a row
    for (let cy = y0; cy <= y1; cy++) {
      const x0 = Math.floor(p.x - r), x1 = Math.floor(p.x + r);
      for (let cx = x0; cx <= x1; cx++) {
        const c = m.at(cx, cy);
        if (c !== WALL && c !== LOW && c !== KERB) continue;
        const nx = Math.min(Math.max(p.x, cx), cx + 1), ny = Math.min(Math.max(p.y, cy), cy + 1);
        const dx = p.x - nx, dy = p.y - ny, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 === 0) { // its middle is inside: out by the nearest side
          const l = p.x - cx, q = cx + 1 - p.x, u = p.y - cy, o = cy + 1 - p.y, least = Math.min(l, q, u, o);
          if (least === l) p.x = cx - r; else if (least === q) p.x = cx + 1 + r; else if (least === u) p.y = cy - r; else p.y = cy + 1 + r;
          continue;
        }
        const d = Math.sqrt(d2);
        p.x = nx + (dx / d) * r; p.y = ny + (dy / d) * r;
      }
    }
  }
}

/** 0: a shot flies on here; 1: it bounces; 2: it is gone (a safe area). */
function stops(m: SiegeMap, cx: number, cy: number, over: boolean): number {
  const c = m.at(cx, cy);
  if (c === WALL || (c === LOW && !over)) return 1;
  return m.isHaven(cx, cy) ? 2 : 0;
}

/** One step of a shot, in place, bouncing off walls at most three times. False: it ended, at (x, y). */
export function fly(m: SiegeMap, s: Shot): boolean {
  const over = s.over > 0;
  if (over) s.over--;
  let left = DT;
  for (let k = 0; k <= BOUNCES_A_STEP; k++) {
    const { x, y, vx, vy } = s;
    let cx = Math.floor(x), cy = Math.floor(y);
    const sx = vx > 0 ? 1 : -1, sy = vy > 0 ? 1 : -1;
    let tx = vx ? (cx + (vx > 0 ? 1 : 0) - x) / vx : Infinity, ty = vy ? (cy + (vy > 0 ? 1 : 0) - y) / vy : Infinity;
    let flipX = false, flipY = false, hit = 0, t = 0;
    for (;;) {
      t = Math.min(tx, ty);
      if (t >= left) { s.x = x + vx * left; s.y = y + vy * left; return true; }
      if (Math.abs(tx - ty) < 1e-9) { // exactly through a corner
        const a = stops(m, cx + sx, cy, over), b = stops(m, cx, cy + sy, over), c = stops(m, cx + sx, cy + sy, over);
        hit = Math.max(a, b, c);
        flipX = a > 0 || !b; flipY = b > 0 || !a;
        cx += sx; cy += sy; tx += Math.abs(1 / vx); ty += Math.abs(1 / vy);
      } else if (tx < ty) {
        cx += sx; hit = stops(m, cx, cy, over); flipX = true; tx += Math.abs(1 / vx);
      } else {
        cy += sy; hit = stops(m, cx, cy, over); flipY = true; ty += Math.abs(1 / vy);
      }
      if (hit) break;
      flipX = flipY = false;
    }
    s.x = x + vx * t; s.y = y + vy * t;
    if (hit === 2 || s.bounces <= 0) return false;
    s.bounces--;
    if (flipX) { s.vx = -vx; s.x -= sx * 1e-6; }
    if (flipY) { s.vy = -vy; s.y -= sy * 1e-6; }
    left -= t;
  }
  return false;
}
