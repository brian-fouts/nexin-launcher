// Nexin Siege: one step of a soldier and one of a shot, exactly as the server takes them (arcade-backend/arcade/games/siege_move.py), so your
// own soldier answers at once and a shot is sent only once. siegeMove.fixture.json holds runs both must reproduce.
import { KERB, LOW, WALL, type SiegeMap } from "./siegeMapLogic";

export const FWD = 1, BACK = 2, LEFT = 4, RIGHT = 8, FIRE = 16, SPRINT = 32, RELOAD = 64;
export const DT = 1 / 30;
const ACCEL = 6, COAST = Math.exp(-3 * DT), STOP = 0.05, BACKWARDS = 0.75, HALF = Math.sqrt(0.5), BOUNCES_A_STEP = 3;
const SPRINT_X = 8.1 / 6, SPRINT_COST = 20 * DT, REFILL = 12.5 * DT, REST_STEPS = 30, FRESH = 20, GUN_UP_STEPS = 6;
export const ENERGY = 100, LOW_OVER = 1.5, REACH_UP = 8;
/** The rifleman and the rifle (siege_data.py JOBS, WEAPONS). */
export const RIFLEMAN = { top: 6, health: 100, r: 0.4 } as const;
export const RIFLE = { rate: 5, speed: 11, reach: 12, bounces: 1, magazine: 30, reload: 60 } as const;

export interface Body { x: number; y: number; vx: number; vy: number }
/** over: steps it still crosses low cover. */
export interface Shot extends Body { bounces: number; over: number }

/** All of your own soldier that an input changes (siege_field.py Soldier). `cool` in s, `rest`, `up` and `reload` in steps, `cap` the
 *  speed it may not pass (0: none). */
export interface Driven extends Body { energy: number; rest: number; tired: boolean; up: number; cool: number; reload: number; ammo: number; cap: number }

/** One step of the energy bar: what the top speed is times in it. */
function legs(s: Driven, keys: number): number {
  if (keys & SPRINT && (keys & (FWD | BACK | LEFT | RIGHT)) === FWD && !(keys & FIRE) && !s.tired && !s.cap) {
    s.energy -= SPRINT_COST;
    s.rest = REST_STEPS; s.up = GUN_UP_STEPS + 1;
    if (s.energy <= 1e-9) { s.energy = 0; s.tired = true; }
    return SPRINT_X;
  }
  if (s.rest > 0) s.rest--; else s.energy = Math.min(ENERGY, s.energy + REFILL);
  if (s.energy >= FRESH) s.tired = false;
  return 1;
}

/** One step of the rifle. True: it fires now. */
function hands(s: Driven, keys: number, haven: boolean): boolean {
  if (s.cool > 0) s.cool -= DT;
  if (s.up > 0) s.up--;
  if (s.reload > 0) {
    if (--s.reload <= 0) s.ammo = RIFLE.magazine;
    return false;
  }
  if (keys & RELOAD && s.ammo < RIFLE.magazine) { s.reload = RIFLE.reload; return false; }
  if (!(keys & FIRE) || s.cool > 1e-9 || s.up > 0 || haven) return false;
  s.cool += 1 / RIFLE.rate;
  if (--s.ammo <= 0) s.reload = RIFLE.reload;
  return true;
}

/** One input of your soldier, all of it, in place. True: it fires, from where it now stands. */
export function drive(m: SiegeMap, s: Driven, keys: number, a: number): boolean {
  const top = RIFLEMAN.top * legs(s, keys);
  move(m, s, keys, a, s.cap ? Math.min(top, s.cap) : top, 1, RIFLEMAN.r);
  return hands(s, keys, m.isHaven(Math.floor(s.x), Math.floor(s.y)));
}

/** A shot as it leaves the rifle, and the steps it flies. */
export function shot(x: number, y: number, a: number): Shot & { left: number } {
  const c = Math.cos(a), s = Math.sin(a), reach = s ? Math.min(RIFLE.reach, REACH_UP / Math.abs(s)) : RIFLE.reach;
  return { x, y, vx: c * RIFLE.speed, vy: s * RIFLE.speed, bounces: RIFLE.bounces, over: Math.ceil((LOW_OVER / RIFLE.speed) * 30), left: Math.floor((reach / RIFLE.speed) * 30) };
}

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
