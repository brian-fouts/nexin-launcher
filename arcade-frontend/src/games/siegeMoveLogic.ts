// Nexin Siege: one step of a soldier and one of a shot, exactly as the server takes them (arcade-backend/arcade/games/siege_move.py), so your
// own soldier answers at once and a shot is sent only once. siegeMove.fixture.json holds runs both must reproduce.
import { CAR, CAR_GUN, WEAPONS, weaponOf, type Weapon } from "./siegeGear";
import { KERB, LOW, OPEN, WALL, WORKS, type SiegeMap } from "./siegeMapLogic";

export const FWD = 1, BACK = 2, LEFT = 4, RIGHT = 8, FIRE = 16, SPRINT = 32, RELOAD = 64, SWAP = 128, THROW = 256, HEAL = 512, KIT = 1024, CLOAK = 2048, SCOPE = 4096, SMOKES = 8192, PULSE = 16384;
export const DT = 1 / 30;
const ACCEL = 6, COAST = Math.exp(-3 * DT), STOP = 0.05, BACKWARDS = 0.75, HALF = Math.sqrt(0.5), BOUNCES_A_STEP = 3;
const SPRINT_X = 8.1 / 6, SPRINT_COST = 20 * DT, REFILL = 12.5 * DT, REST_STEPS = 30, FRESH = 20, GUN_UP_STEPS = 6;
const SWAP_STEPS = 12, THROW_STEPS = 21, THROW_UP = 15, HEAL_COST = 8 * DT, HEAL_SLOW = 0.6;
/** steps until nobody sees an infiltrator any more, and until his scope is up; steps he is seen once he attacked */
export const VEIL_STEPS = 15, SCOPE_STEPS = 15;
const SHOWN_ATTACK = 60, VEIL_MOVING = 10 * DT, VEIL_STILL = 5 * DT, AIM_SLOW = 0.4;
/** a grenade: steps it flies, until it goes off, what a wall leaves of its speed, and m it is thrown at least and at most */
export const LOB_FLY = 30, LOB_FUSE = 45, LOB_BOUNCE = 1, LOB_NEAR = 1, LOB_REACH = 10;
/** and on a server of the release before */
export const OLD_FLY = 24, OLD_BOUNCE = 0.5;
/** the repelling pulse: m it reaches from his edge, steps it works, until the next one and until the gun is up again, and the speed (m/s) and steps a grenade flies off with */
export const PULSE_R = 3, PULSE_STEPS = 6, PULSE_V = 12, PULSE_FLY = 15;
const PULSE_GAP = 15, PULSE_UP = 9;
export const ENERGY = 100, LOW_OVER = 1.5;
export interface Body { x: number; y: number; vx: number; vy: number }
/** over: steps it still crosses low cover. */
export interface Shot extends Body { bounces: number; over: number }
/** A grenade; left: steps until it goes off, over: those it still flies. */
export interface Lob extends Shot { left: number }

/** All of your own soldier that an input changes (siege_field.py Soldier). `cool` in s, `away` the same of the guns put away; `rest`, `up`, `reload`, `thrown` and `firing` in steps; `cap` the
 *  speed it may not pass (0: none); `top`, `r` and `load` from its class and weight. `guns`: [weapon, rounds in it, rounds kept (-1: endless)] of
 *  each gun on it, `hold` the one in hand, whose rounds are `ammo` and `spare`. `heal`: its tool has somebody to heal (the server's word). `cloak`: he can turn invisible;
 *  `scope`, `veil`, `shown`, `aim`: steps, how far his scope is up, how far he is invisible, how long he is still seen, how long he has aimed. */
export interface Driven extends Body { energy: number; rest: number; tired: boolean; up: number; cool: number; away: number; reload: number; ammo: number; cap: number;
  top: number; r: number; load: number; w: Weapon; spare: number; guns: number[][]; hold: number; grenades: number; smokes: number; pulses: number; pushed: number; thrown: number; firing: number; heal: number; cloak: boolean; scope: number; veil: number; shown: number; aim: number }
/** What a step of the hands did. `pushed`: steps until he can use the next charge of his pulse. */
export const FIRED = 1, THREW = 2, SMOKED = 3, PULSED = 4;
/** `heal`: the tool has something to build or repair, which costs no energy */
export const BUILDING = 3;

const heals = (s: Driven, keys: number): boolean => !!(keys & HEAL) && s.heal > 0 && !(keys & FIRE) && (s.heal === BUILDING || !s.tired);

/** One step of the energy bar: what the top speed is times in it. */
function legs(s: Driven, keys: number): number {
  const works = heals(s, keys);
  if (works && s.heal !== BUILDING) {
    s.energy -= HEAL_COST; s.rest = REST_STEPS;
    if (s.energy <= 1e-9) { s.energy = 0; s.tired = true; }
    return HEAL_SLOW;
  }
  if (!works && keys & SPRINT && (keys & (FWD | BACK | LEFT | RIGHT)) === FWD && !(keys & FIRE) && !s.tired && s.load >= 1 && !s.cap) {
    s.energy -= SPRINT_COST;
    s.rest = REST_STEPS; s.up = GUN_UP_STEPS + 1;
    if (s.energy <= 1e-9) { s.energy = 0; s.tired = true; }
    return SPRINT_X;
  }
  if (s.rest > 0) s.rest--; else s.energy = Math.min(ENERGY, s.energy + REFILL);
  if (s.energy >= FRESH) s.tired = false;
  return works ? HEAL_SLOW : 1;
}

/** This gun is in hand now. */
export function draw(s: Driven, i: number): void { const g = s.guns[i]; if (!g) return; s.hold = i; s.w = weaponOf(g[0]); s.ammo = g[1]; s.spare = g[2]; }
/** The next gun on him in hand; `loaded`: the first one that can still shoot, the large one before the others. */
function swap(s: Driven, loaded: boolean): boolean {
  const n = s.guns.length;
  for (let i = 0; i < (loaded ? n : 1); i++) {
    const k = loaded ? i : (s.hold + 1) % n, g = s.guns[k];
    if (k === s.hold || (loaded && (weaponOf(g[0]).melee || (!g[1] && !g[2])))) continue;
    s.guns[s.hold] = [s.guns[s.hold][0], s.ammo, s.spare]; draw(s, k);
    s.reload = 0; s.up = SWAP_STEPS;
    const was = s.away; s.away = Math.max(s.away, s.cool); s.cool = Math.min(was, 1 / s.w.rate);
    return true;
  }
  return false;
}

/** One step of the hands: FIRED, THREW (a frag grenade), SMOKED (a smoke grenade), PULSED, or 0. */
function hands(s: Driven, keys: number, haven: boolean): number {
  const w = s.w;
  if (s.cool > 0) s.cool -= DT;
  if (s.away > 0) s.away -= DT;
  if (s.firing > 0) s.firing--;
  if (s.up > 0) s.up--;
  if (s.thrown > 0) s.thrown--;
  if (s.pushed > 0) s.pushed--;
  if (keys & PULSE && s.pulses > 0 && s.pushed <= 0 && s.scope <= 0 && !haven) { s.pulses--; s.pushed = PULSE_GAP; s.up = Math.max(s.up, PULSE_UP); return PULSED; } // whatever else his hands do
  if (w.aim) s.aim = (keys & FIRE || s.scope >= SCOPE_STEPS) && s.up <= 0 && s.reload <= 0 && !haven ? s.aim + 1 : 0;
  if (keys & SWAP && s.up <= 0 && swap(s, false)) return 0;
  if (keys & THROW && s.grenades > 0 && s.thrown <= 0 && s.up <= 0 && !haven) { s.grenades--; s.thrown = THROW_STEPS; s.up = THROW_UP; return THREW; }
  if (keys & SMOKES && s.smokes > 0 && s.thrown <= 0 && s.up <= 0 && !haven) { s.smokes--; s.thrown = THROW_STEPS; s.up = THROW_UP; return SMOKED; }
  const full = Math.round(w.reload * 30);
  if (s.reload > 0) {
    if (--s.reload <= 0) { const n = s.spare < 0 ? w.magazine - s.ammo : Math.min(w.magazine - s.ammo, s.spare); s.ammo += n; if (s.spare > 0) s.spare -= n; }
    return 0;
  }
  if (((keys & RELOAD && s.ammo < w.magazine) || s.ammo <= 0) && s.spare) { s.reload = full; return 0; }
  if (!(keys & FIRE) || s.up > 0 || haven) return 0;
  if (s.ammo <= 0) { swap(s, true); return 0; } // nothing left for this one
  if (s.cool > 1e-9 || (w.aim && s.aim < Math.round(w.aim * 30))) return 0;
  s.cool += 1 / w.rate; s.firing = 8; s.aim = 0;
  if (w.melee) return FIRED;
  if (--s.ammo <= 0 && s.spare) s.reload = full;
  return FIRED;
}

/** One step of invisibility: nobody sees him once `veil` is at VEIL_STEPS. */
function veil(s: Driven, keys: number): void {
  if (s.shown > 0) s.shown--;
  if (!(keys & CLOAK && s.cloak && s.shown <= 0 && s.scope <= 0 && !s.cap && !s.tired && (s.veil || s.energy >= FRESH))) { s.veil = 0; return; }
  s.veil = Math.min(VEIL_STEPS, s.veil + 1); s.energy -= s.vx || s.vy ? VEIL_MOVING : VEIL_STILL; s.rest = REST_STEPS;
  if (s.energy <= 1e-9) { s.energy = 0; s.tired = true; s.veil = 0; }
}

/** His last step was a sprint. (Changing guns and throwing keep the gun down too, so `up` alone doesn't tell.) */
export const sprints = (s: Driven): boolean => s.up === GUN_UP_STEPS && s.rest === REST_STEPS;

/** One input of your soldier, all of it, in place: what its hands did, from where it now stands. */
export function drive(m: SiegeMap, s: Driven, keys: number, a: number): number {
  if (keys & SCOPE && s.w.far && !s.cap && !m.isHaven(Math.floor(s.x), Math.floor(s.y))) s.scope = Math.min(SCOPE_STEPS, s.scope + 1); else if (s.scope) s.scope--;
  if (s.scope) keys &= ~(FWD | BACK | LEFT | RIGHT | SPRINT); // on, or on its way: his feet stay where they are
  let top = s.firing > 0 ? s.top * s.w.slows : s.top; if (s.w.aim && keys & FIRE) top *= AIM_SLOW;
  top *= legs(s, keys);
  move(m, s, keys, a, s.cap ? Math.min(top, s.cap) : top, s.load, s.r);
  const did = hands(s, keys, m.isHaven(Math.floor(s.x), Math.floor(s.y)));
  if (did) { s.shown = SHOWN_ATTACK; s.veil = 0; }
  veil(s, keys);
  return did;
}

/** The ways the shots of one pull of the trigger fly. `n`: the input it came with. */
export function aims(w: Weapon, a: number, n: number): number[] {
  if (w.pellets > 1) return Array.from({ length: w.pellets }, (_, i) => a + w.spread * ((2 * i) / (w.pellets - 1) - 1));
  return [w.spread ? a + w.spread * (((n * 7919) % 1000) / 499.5 - 1) : a];
}

/** A grenade as it leaves the hand, `reach` m to where he points. */
export function thrown(x: number, y: number, a: number, reach: number, fuse = LOB_FUSE): Lob {
  const v = Math.min(Math.max(reach, LOB_NEAR), LOB_REACH) / (LOB_FLY * DT);
  return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, bounces: 9, over: LOB_FLY, left: fuse };
}
/** How something flies that a pulse flings away: straight away from who pulsed, (dx, dy) from him; what is right on him, back the way it came. */
export function flung(vx: number, vy: number, dx: number, dy: number, a: number, speed: number): [number, number] {
  let d = Math.sqrt(dx * dx + dy * dy); const v = Math.sqrt(vx * vx + vy * vy);
  if (d < 0.3) [dx, dy, d] = v ? [-vx, -vy, v] : [Math.cos(a), Math.sin(a), 1];
  return [(dx / d) * speed, (dy / d) * speed];
}

/** One step of a grenade, in place: it flies, off walls too, then lies there. False: it goes off. */
export function lob(m: SiegeMap, q: Lob, bounce = LOB_BOUNCE): boolean {
  if (q.over > 0 && (q.vx || q.vy)) {
    const { vx, vy } = q;
    if (!fly(m, q)) q.vx = q.vy = 0; else if (vx !== q.vx || vy !== q.vy) { q.vx *= bounce; q.vy *= bounce; }
  } else q.vx = q.vy = 0;
  return --q.left > 0;
}
/** m over the floor: from the hand in a curve to the ground. `over`: steps it still flies, `of` all it does: a short way is a low one. */
export function lobHeight(over: number, of = LOB_FLY): number { const t = Math.min(1, Math.max(0, 1 - over / of)); return 1.3 * (1 - t) + 7 * Math.min(1, of / LOB_FLY) * t * (1 - t); }

/** A shot as it leaves the gun, and the steps it flies. `far`: through its scope. */
export function shot(x: number, y: number, a: number, w: Weapon = WEAPONS.rifle, far = false): Shot & { left: number } {
  const c = Math.cos(a), s = Math.sin(a), reach = far ? w.far : s ? Math.min(w.reach, w.up / Math.abs(s)) : w.reach;
  return { x, y, vx: c * w.speed, vy: s * w.speed, bounces: w.bounces, over: Math.ceil((LOW_OVER / w.speed) * 30), left: Math.floor((reach / w.speed) * 30) };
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
  if (m.cars.length) {
    const px = s.x, py = s.y; shove(m.cars, s, r);
    if (s.x !== px || s.y !== py) {
      pushOut(m, s, r);
      const qx = s.x, qy = s.y; shove(m.cars, s, r);
      if ((s.x - qx) ** 2 + (s.y - qy) ** 2 > 1e-4) { s.x = x0; s.y = y0; } else { s.x = qx; s.y = qy; } // no room between it and a wall: he stays where he is
    }
  }
  if (s.x !== x || s.y !== y) { // what got in the way takes that part of the speed
    let wx = (s.x - x0) / DT, wy = (s.y - y0) / DT;
    const was = Math.sqrt(vx * vx + vy * vy), now = Math.sqrt(wx * wx + wy * wy);
    if (now > was) { wx = (wx / now) * was; wy = (wy / now) * was; }
    s.vx = wx; s.vy = wy;
  }
}

/** A vehicle: where it stands, the way its nose points and how fast it goes along it (m/s). */
export interface Wheels { x: number; y: number; a: number; v: number }
type Place = { x: number; y: number };
type Parked = Place & { a: number };
/** m from its side to a place; 0 inside. */
export function gap(c: Parked, x: number, y: number): number {
  const ca = Math.cos(c.a), sa = Math.sin(c.a), dx = x - c.x, dy = y - c.y;
  return Math.hypot(Math.max(Math.abs(dx * ca + dy * sa) - CAR.half_l, 0), Math.max(Math.abs(dy * ca - dx * sa) - CAR.half_w, 0));
}
/** Somebody out of every vehicle, by its nearest side. */
export function shove(cars: readonly Parked[], p: Place, r: number): void {
  const L = CAR.half_l, W = CAR.half_w;
  for (const c of cars) {
    const dx = p.x - c.x, dy = p.y - c.y;
    if (dx * dx + dy * dy >= (L + W + r) ** 2) continue;
    const ca = Math.cos(c.a), sa = Math.sin(c.a); let u = dx * ca + dy * sa, v = dy * ca - dx * sa;
    const nu = Math.min(Math.max(u, -L), L), nv = Math.min(Math.max(v, -W), W), du = u - nu, dv = v - nv, d2 = du * du + dv * dv;
    if (d2 >= r * r) continue;
    if (d2 === 0) { if (W - Math.abs(v) <= L - Math.abs(u)) v = v >= 0 ? W + r : -W - r; else u = u >= 0 ? L + r : -L - r; }
    else { const d = Math.sqrt(d2); u = nu + (du / d) * r; v = nv + (dv / d) * r; }
    p.x = c.x + u * ca - v * sa; p.y = c.y + u * sa + v * ca;
  }
}
const FIT = 6, FIT_FAR = 0.6, RINGS = CAR.rings, at: Place = { x: 0, y: 0 };
/** Where a vehicle stands that wants to be here: out of everything that stops wheels, and of the others. Null: nowhere near. */
function fit(m: SiegeMap, x: number, y: number, a: number): Place | null {
  const ca = Math.cos(a), sa = Math.sin(a), W = CAR.half_w; let most = 0;
  for (let round = 0; round < FIT; round++) {
    let bx = 0, by = 0; most = 1e-12;
    for (const o of RINGS) {
      const x0 = x + ca * o, y0 = y + sa * o;
      at.x = x0; at.y = y0; pushOut(m, at, W, true);
      for (const q of m.cars) {
        if ((q.x - at.x) ** 2 + (q.y - at.y) ** 2 >= (2 * CAR.half_l + W) ** 2) continue;
        const cb = Math.cos(q.a), sb = Math.sin(q.a);
        for (const k of RINGS) {
          const dx = at.x - q.x - cb * k, dy = at.y - q.y - sb * k, d = Math.sqrt(dx * dx + dy * dy);
          if (d > 0 && d < 2 * W) { at.x += (dx / d) * (2 * W - d); at.y += (dy / d) * (2 * W - d); }
        }
      }
      const px = at.x - x0, py = at.y - y0, d = px * px + py * py;
      if (d > most) { most = d; bx = px; by = py; }
    }
    if (most <= 1e-12) return { x, y };
    if (most > FIT_FAR * FIT_FAR) return null;
    x += bx; y += by;
  }
  return most < 1e-4 ? { x, y } : null;
}
/** One step of the vehicle you steer, in place (siege_move.py roll): W and S on and back, each brakes the other way; A and D turn its front
 *  wheels. `m.cars`: the other vehicles, without this one. */
export function roll(m: SiegeMap, c: Wheels, keys: number): void {
  let v = c.v;
  if (keys & FWD && !(keys & BACK)) v = v < 0 ? Math.min(0, v + CAR.brake * DT) : Math.min(CAR.top, v + CAR.accel * DT);
  else if (keys & BACK && !(keys & FWD)) v = v > 0 ? Math.max(0, v - CAR.brake * DT) : Math.max(-CAR.back, v - CAR.accel * DT);
  else v = v > 0 ? Math.max(0, v - CAR.rolls * DT) : Math.min(0, v + CAR.rolls * DT);
  if (!v) { c.v = 0; return; }
  const side = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0), a = c.a + side * Math.max(-CAR.turns, Math.min(CAR.turns, v / CAR.bend)) * DT;
  for (const way of side ? [a, c.a] : [a]) {
    const ca = Math.cos(way), sa = Math.sin(way), p = fit(m, c.x + ca * v * DT, c.y + sa * v * DT, way);
    if (!p) continue;
    const went = ((p.x - c.x) * ca + (p.y - c.y) * sa) / (v * DT); // the part of its way that a wall leaves it
    c.x = p.x; c.y = p.y; c.a = way;
    if (went < 1 - 1e-6) v = v > 0 ? Math.min(v, CAR.top * Math.max(0, went)) : Math.max(v, -CAR.back * Math.max(0, went)); // along a wall it slides at that part of its top speed: a touch costs little, head on it stops
    c.v = v;
    return;
  }
  c.v = 0;
}
/** One step of who is at a vehicle's gun: does it fire? */
export function gunner(s: Driven, keys: number): boolean {
  if (s.cool > 0) s.cool -= DT;
  if (s.firing > 0) s.firing--;
  if (!(keys & FIRE) || s.cool > 1e-9) return false;
  s.cool += 1 / CAR_GUN.rate; s.firing = 8; return true;
}

/** A circle out of every cell that stops feet, or `wheels`: those stop at a doorway's sill and a safe area too. Two rounds, so a corner settles. */
function pushOut(m: SiegeMap, p: { x: number; y: number }, r: number, wheels = false): void {
  for (let round = 0; round < 2; round++) {
    const y0 = Math.floor(p.y - r), y1 = Math.floor(p.y + r); // the rows are chosen once, the columns once a row
    for (let cy = y0; cy <= y1; cy++) {
      const x0 = Math.floor(p.x - r), x1 = Math.floor(p.x + r);
      for (let cx = x0; cx <= x1; cx++) {
        const c = m.at(cx, cy);
        if (wheels ? c === OPEN && !m.isHaven(cx, cy) : c !== WALL && c !== LOW && c !== KERB && c !== WORKS) continue;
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

/** 0: a shot flies on here; 1: it bounces; 2: it is gone (a safe area, a barricade). */
function stops(m: SiegeMap, cx: number, cy: number, over: boolean): number {
  const c = m.at(cx, cy);
  if (c === WALL || (c === LOW && !over)) return 1;
  if (c === WORKS && !over) return 2;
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
