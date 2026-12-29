// Skimmer Skirmish power-ups (docs/art/skimmer-skirmish.md "Power-ups"): the pixels and the maths, pure (no DOM). The six
// power-ups, the EMP shot and its arcs, the two canisters, the gas and the gravity well, the armor plates and the dark
// (disabled) hulls, the three HUD icons. Generated once, in the art worker, and only for a room with the option on
// (jobs.ts "power"); powerDraw.ts draws them. The pad is baked into the arena: platform.ts powerPad.
import { type Img, type RGB, clamp, cover, fbm, glow, hash, hex, img, mix, mixc, norm, over, put, shade, smooth, vnoise } from "./px";
import { SCALE, SHIP_R, TEAMS, eyeGeometry, geoGeometry, pupil, shadeGeometry, type GBuf, type Team } from "./ships";
import type { FxLayer } from "./fx";

/** The server's numbers the drawings are true to (skimmer.py POWER, skimmer_phys.json): the test compares them. */
export const POWER_R = { emp: 64, gas: 80, well: 160 };
export const PULL = { centre: 200, rim: 40 };
export const POWER_IDS = ["speed", "armor", "health", "emp", "gas", "gravity"] as const;
export type PowerId = (typeof POWER_IDS)[number];

const C = { white: hex("#c9d0d8"), steel: hex("#6b727c"), dark: hex("#33373d"), black: hex("#101215"), bolt: hex("#aab0b8"),
  bone: hex("#e4dac4"), red: hex("#8a1a1c"), copper: hex("#b8733a"), ochre: hex("#c9a24a"), arc: hex("#eaf4ff"), flame: hex("#bfe4ff"), rim: hex("#d8ccff") };

// ------------------------------------------------------------------------------------------------ solid parts
type Sd = (x: number, y: number) => number; // signed distance in world px, negative inside
const box = (x: number, y: number, w: number, h: number, r = 0) => {
  const dx = Math.abs(x) - w + r, dy = Math.abs(y) - h + r;
  return Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(0, Math.max(dx, dy)) - r;
};
const rod = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r: number) => {
  const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - ax - dx * u, y - ay - dy * u) - r;
};
function poly(p: number[][]): Sd {
  return (x, y) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[i], [bx, by] = p[j];
      d = Math.min(d, rod(x, y, ax, ay, bx, by, 0));
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside ? -d : d;
  };
}
/** A part's surface: `round` = a cylinder/ball edge this wide, else a flat top with a `bevel`; `tilt` bends the top. */
interface Mat { alb: RGB; spec?: number; gloss?: number; bevel?: number; round?: number; tilt?: (x: number, y: number) => [number, number]; paint?: (x: number, y: number, c: RGB) => RGB; grain?: number }
/** Paints one solid part over what is there: its contact shadow on the parts below, a dark outline, bevel, worn edge.
 *  `s` = image px per world px; the part is turned by `ang` about the image centre, the light stays where it is. */
function solid(o: Img, s: number, sd: Sd, m: Mat, ang = 0): void {
  const ca = Math.cos(ang), sa = Math.sin(ang), n = [0, 0, 1], c = [0, 0, 0], e = 0.12, cx = o.w / 2, cy = o.h / 2;
  const at = (x: number, y: number) => sd(x * ca + y * sa, -x * sa + y * ca);
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5 - cx) / s, y = (py + 0.5 - cy) / s, i = (py * o.w + px) * 4, d = at(x, y);
    if (o.d[i + 3] > 0 && d > -0.5 && d < 3) { // the shadow it throws on the parts under it
      const k = 1 - 0.6 * (1 - smooth(-0.4, 1.3, at(x - 0.6, y - 0.75)));
      o.d[i] *= k; o.d[i + 1] *= k; o.d[i + 2] *= k;
    }
    const a = cover(d * s);
    if (a <= 0) continue;
    const gx = (at(x + e, y) - at(x - e, y)) / (2 * e), gy = (at(x, y + e) - at(x, y - e)) / (2 * e), dep = -d;
    const lx = x * ca + y * sa, ly = -x * sa + y * ca;
    let k: number;
    if (m.round) { k = clamp(1 - dep / m.round); k = k / Math.sqrt(Math.max(0.06, 1 - k * k)); } else { const b = m.bevel ?? 0.9; k = 1.25 * (1 - smooth(b * 0.55, b, dep)); }
    n[0] = gx * k; n[1] = gy * k; n[2] = 1;
    if (m.tilt) { const [tx, ty] = m.tilt(lx, ly); n[0] += tx * ca - ty * sa; n[1] += tx * sa + ty * ca; }
    norm(n);
    let alb: RGB = m.paint ? m.paint(lx, ly, m.alb) : m.alb;
    const g = (vnoise(lx * 0.9 + 31, ly * 7, 3) - 0.5) * (m.grain ?? 0.09) + (fbm(lx * 0.35 + 9, ly * 0.35, 3, 8) - 0.5) * 0.12;
    alb = [alb[0] * (1 + g), alb[1] * (1 + g), alb[2] * (1 + g)];
    if (!m.round) alb = mixc(alb, C.white, 0.35 * smooth(0.25, 0.5, dep) * (1 - smooth(0.5, 1, dep)));
    shade(n, alb, 1, m.spec ?? 0.5, m.gloss ?? 28, 0.45, c);
    const rim = mix(0.3, 1, smooth(0, 0.55, dep));
    put(o, px, py, c[0] * rim, c[1] * rim, c[2] * rim, a);
  }
}
/** Light laid over the picture (flames, arcs): colour by distance `sd` from a line, core and body radii in world px. */
function light(o: Img, s: number, sd: Sd, core: number, body: number, col: RGB, k = 1, ang = 0): void {
  const t = [0, 0, 0, 0], ca = Math.cos(ang), sa = Math.sin(ang);
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5 - o.w / 2) / s, y = (py + 0.5 - o.h / 2) / s, d = Math.max(0, sd(x * ca + y * sa, -x * sa + y * ca));
    if (d > body * 3.2) continue;
    glow(d, core, body, col, t, k);
    if (t[3] > 0.004) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
}
const bolt = (o: Img, s: number, x: number, y: number, r = 0.75) => solid(o, s, (a, b) => Math.hypot(a - x, b - y) - r, { alb: C.bolt, round: r, spec: 0.8, gloss: 40 });
/** A jagged line from (x0, y0) to (x1, y1) as a distance. */
function zigzag(x0: number, y0: number, x1: number, y1: number, n: number, amp: number, seed: number): Sd {
  const p: number[][] = [], L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L;
  for (let i = 0; i <= n; i++) {
    const u = i / n, off = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * amp * (0.45 + 0.55 * hash(i, seed, 71));
    p.push([x0 + (x1 - x0) * u - uy * off, y0 + (y1 - y0) * u + ux * off]);
  }
  return (x, y) => { let d = Infinity; for (let i = 0; i < n; i++) d = Math.min(d, rod(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], 0)); return d; };
}

// ------------------------------------------------------------------------------------------------ the six power-ups
/** World px across a power-up's picture (the object is 20-22). */
export const PICKUP_BOX = 25;
/** A claw reaching inward over a ball: its knuckle at `out`, its point at `tip` world px from the centre. */
const claw = (out: number, tip: number, w = 2.7) => poly([[out, -w], [out + 0.6, 0], [out, w], [out - 2.6, w * 0.95], [mix(out, tip, 0.65), w * 0.42], [tip, 0], [mix(out, tip, 0.65), -w * 0.42], [out - 2.6, -w * 0.95]]);
function ball(o: Img, s: number, r: number): void {
  solid(o, s, (x, y) => Math.hypot(x, y) - r, { alb: C.black, round: r, spec: 0.9, gloss: 55, grain: 0 });
  light(o, s, (x, y) => Math.abs(Math.hypot(x, y) - r + 0.55), 0.26, 0.6, C.rim, 0.85);
}
/** Paints a power-up at `s` image px per world px, centred. */
export function paintPower(o: Img, id: PowerId, s: number): void {
  if (id === "speed") { // a thruster unit: a swept delta cowl over two engine bells, a short steady flame in each
    for (const x of [-4.6, 4.6]) {
      light(o, s, (a, b) => Math.hypot((a - x) * (1 + Math.max(0, b - 8) * 0.22), Math.max(0, Math.abs(b - 8.6) - 1.8)), 0.75, 1.35, C.flame, 1);
      solid(o, s, poly([[x - 1.9, 2], [x + 1.9, 2], [x + 2.7, 8.2], [x - 2.7, 8.2]]), { alb: C.steel, bevel: 1.1, tilt: (a) => [(a - x) * 0.36, 0], paint: (_, b, c) => (Math.abs(((b * 0.9) % 1.6) - 0.8) < 0.22 ? [c[0] * 0.45, c[1] * 0.45, c[2] * 0.45] : c) });
      solid(o, s, (a, b) => box(a - x, b - 8.1, 2.7, 0.55, 0.4), { alb: C.white, bevel: 0.4 });
    }
    solid(o, s, poly([[0, -11], [2, -8], [10.6, 4], [10.4, 6.3], [7.6, 5.6], [0, 1.4], [-7.6, 5.6], [-10.4, 6.3], [-10.6, 4], [-2, -8]]), { alb: C.white, bevel: 1, spec: 0.65, tilt: (x) => [Math.sign(x) * 0.42, -0.08],
      paint: (x, y, c) => (Math.abs(Math.abs(x) * 0.82 - (y + 6.6) * 0.42) < 0.24 && y > -5 ? C.dark : c) });
    solid(o, s, poly([[0, -6.6], [1.7, -3], [1.4, 1.4], [-1.4, 1.4], [-1.7, -3]]), { alb: C.dark, bevel: 0.5 });
    light(o, s, (x, y) => rod(x, y, 0, -3.4, 0, -0.6, 0), 0.28, 0.75, C.flame, 0.9);
    bolt(o, s, -6.6, 3.2, 0.6); bolt(o, s, 6.6, 3.2, 0.6);
  } else if (id === "armor") { // a thick bent hull plate with a raised, bolted rim
    const P = poly([[-9.6, -8.4], [-8.6, -9.6], [8.6, -9.6], [9.6, -8.4], [9.6, 1.6], [7.6, 5], [1.4, 10.6], [-1.4, 10.6], [-7.6, 5], [-9.6, 1.6]]);
    solid(o, s, P, { alb: C.white, bevel: 1.1, spec: 0.7, gloss: 34 });
    solid(o, s, (x, y) => P(x, y) + 2.7, { alb: C.dark, bevel: 0.2 });
    solid(o, s, (x, y) => P(x, y) + 3.2, { alb: mixc(C.white, C.steel, 0.35), bevel: 0.7, tilt: (x) => [Math.sign(x) * smooth(0, 0.9, Math.abs(x)) * 0.5, 0.05], spec: 0.6 });
    for (const [x, y] of [[-8.1, -8.1], [8.1, -8.1], [0, -8.2], [-8.1, 0], [8.1, 0], [-4.4, 5.7], [4.4, 5.7]]) bolt(o, s, x, y, 0.85);
  } else if (id === "health") { // a repair case with a big plus standing proud of it
    const plus = (a: number, b: number): Sd => (x, y) => Math.min(box(x, y, a, b, 0.7), box(x, y, b, a, 0.7));
    solid(o, s, plus(10.4, 6.9), { alb: C.red, bevel: 1.3, spec: 0.55, paint: (x, y, c) => (Math.abs(Math.abs(x) - 6.9) < 0.18 || Math.abs(Math.abs(y) - 6.9) < 0.18 ? [0.1, 0.03, 0.03] : c) });
    for (const [x, y, w, h] of [[-9.4, 0, 1, 2.4], [9.4, 0, 1, 2.4], [0, -9.4, 2.4, 1], [0, 9.4, 2.4, 1]]) solid(o, s, (a, b) => box(a - x, b - y, w, h, 0.4), { alb: C.bolt, bevel: 0.5 });
    solid(o, s, plus(7.4, 2.7), { alb: C.bone, bevel: 1, spec: 0.35, gloss: 18, grain: 0.04 });
  } else if (id === "emp") { // a two-pronged fork on a wound coil, one frozen arc between its tips
    solid(o, s, (x, y) => box(x, y - 10, 2, 1.5, 0.5), { alb: C.steel, bevel: 0.7 });
    solid(o, s, (x, y) => (y > 0 ? Math.abs(Math.hypot(x, y) - 6) - 1.55 : Math.min(rod(x, y, -6, 0, -6, -9.4, 1.55), rod(x, y, 6, 0, 6, -9.4, 1.55))), { alb: C.steel, round: 1.55, spec: 0.7 });
    for (const x of [-6, 6]) solid(o, s, (a, b) => rod(a, b, x, -8.2, x, -9.9, 1.75), { alb: C.white, round: 1.7, spec: 0.8 });
    solid(o, s, (x, y) => box(x, y - 7.2, 4.1, 2.9, 0.9), { alb: C.copper, bevel: 0.6, spec: 0.8, gloss: 24, tilt: (x, y) => [x * 0.17, Math.sin(y * 5.6) * 0.5], paint: (_, y, c) => (Math.sin(y * 5.6 + 1.5) < -0.55 ? [c[0] * 0.35, c[1] * 0.3, c[2] * 0.25] : c) });
    light(o, s, zigzag(-5, -9.2, 5, -9.2, 5, 1.7, 3), 0.42, 1.1, C.arc);
  } else if (id === "gas") { // a tall bottle with a valve wheel and a bent nozzle
    solid(o, s, (x, y) => Math.min(rod(x, y, 0, -5.4, 4.9, -5.4, 0.95), rod(x, y, 4.9, -5.4, 5.9, -2.7, 0.95)), { alb: C.bolt, round: 0.95 });
    solid(o, s, (x, y) => box(x, y + 5.8, 1.5, 3.2, 0.3), { alb: C.steel, bevel: 0.7 });
    solid(o, s, (x, y) => rod(x, y, 0, 0.9, 0, 6.5, 4.3), { alb: hex("#59615a"), round: 4.3, spec: 0.6, paint: (_, y, c) => (y > 1.6 && y < 5.4 ? C.ochre : Math.abs(y - 1.3) < 0.3 || Math.abs(y - 5.7) < 0.3 ? C.dark : c) });
    solid(o, s, (x, y) => box(x, y + 9.4, 5.7, 1.25, 1.1), { alb: C.white, bevel: 0.8, paint: (x, _, c) => (Math.abs((((x + 40) % 1.9) + 1.9) % 1.9 - 0.95) < 0.24 ? C.dark : c) });
  } else { // a black ball held by three claws that point inward
    for (const a of [-Math.PI / 2, Math.PI / 6, 5 * Math.PI / 6]) solid(o, s, (x, y) => rod(x, y, 3, 0, 9, 0, 1.6), { alb: C.dark, round: 1.6 }, a);
    ball(o, s, 6.6);
    for (const a of [-Math.PI / 2, Math.PI / 6, 5 * Math.PI / 6]) { solid(o, s, claw(10.4, 3.6), { alb: C.white, bevel: 0.9, spec: 0.7, tilt: (_, y) => [0, y * 0.16] }, a); solid(o, s, (x, y) => Math.hypot(x - 9.1, y) - 0.8, { alb: C.dark, round: 0.8 }, a); }
  }
}
export function powerUp(id: PowerId): Img { const o = img(PICKUP_BOX * 4, PICKUP_BOX * 4); paintPower(o, id, 4); return o; }
/** The HUD icons of the three timed weapons: the same objects at 64 x 64 (26 CSS px in the tile, at 2x and more). */
export function powerIcon(id: PowerId): Img { const o = img(64, 64); paintPower(o, id, 64 / (PICKUP_BOX - 1)); return o; }

// ------------------------------------------------------------------------------------------------ weapons in flight
/** The EMP shot, 24 x 8 world px, prongs toward +x; f = which of its 2 arcs. */
export function empShot(f: number): Img {
  const s = 4, o = img(27 * s, 11 * s);
  solid(o, s, (x, y) => box(x + 10.2, y, 1.8, 2, 0.6), { alb: C.dark, bevel: 0.6 });
  solid(o, s, (x, y) => (x < 0 ? Math.max(Math.abs(Math.hypot(x, y) - 2.9) - 1.05, -x - 6) : Math.min(rod(x, y, 0, -2.9, 10.6, -2.9, 1.05), rod(x, y, 0, 2.9, 10.6, 2.9, 1.05))), { alb: C.steel, round: 1.05, spec: 0.7 });
  solid(o, s, (x, y) => box(x + 5.8, y, 3.5, 3.4, 0.7), { alb: C.copper, bevel: 0.6, spec: 0.8, tilt: (x, y) => [Math.sin(x * 5) * 0.5, y * 0.2], paint: (x, _, c) => (Math.sin(x * 5 + 1.5) < -0.55 ? [c[0] * 0.35, c[1] * 0.3, c[2] * 0.25] : c) });
  for (const y of [-2.9, 2.9]) solid(o, s, (a, b) => rod(a, b, 9.8, y, 11, y, 1.2), { alb: C.white, round: 1.2 });
  const x = f ? 6.6 : 9.6;
  light(o, s, zigzag(x, -2.2, x + (f ? 1.4 : -0.6), 2.2, 4, 1.1, 5 + f), 0.4, 1, C.arc);
  return o;
}
/** The gas canister (12 x 20 world px) and the gravity canister (16 px, claws closed), 4 tumble frames each. */
export const TUMBLE = { gas: Math.PI / 4, gravity: Math.PI / 6 };
export function gasCan(f: number): Img {
  const s = 4, o = img(22 * s, 22 * s), a = f * TUMBLE.gas;
  solid(o, s, (x, y) => box(x - 8.4, y, 1.7, 1.7, 0.4), { alb: C.steel, bevel: 0.6 }, a);
  solid(o, s, (x, y) => box(x - 9.1, y, 0.9, 3.3, 0.7), { alb: C.white, bevel: 0.6 }, a);
  solid(o, s, (x, y) => rod(x, y, -4, 0, 1, 0, 6), { alb: hex("#59615a"), round: 6, spec: 0.6, paint: (x, _, c) => (x > -1.4 && x < 3 ? C.ochre : Math.abs(x + 1.7) < 0.3 || Math.abs(x - 3.3) < 0.3 ? C.dark : c) }, a);
  return o;
}
export function gravityCan(f: number): Img {
  const s = 4, o = img(18 * s, 18 * s);
  ball(o, s, 6.7);
  for (let i = 0; i < 3; i++) solid(o, s, claw(7.6, 1.1, 2.9), { alb: C.white, bevel: 0.9, spec: 0.7, tilt: (_, y) => [0, y * 0.16] }, -Math.PI / 2 + i * Math.PI * 2 / 3 + f * TUMBLE.gravity);
  return o;
}
/** The well's core: the canister lying open, its claws spread. */
export function wellCore(): Img {
  const s = 4, o = img(29 * s, 29 * s);
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 3;
    solid(o, s, poly([[4, -2.2], [9.4, -2.7], [13.6, 0], [9.4, 2.7], [4, 2.2]]), { alb: C.white, bevel: 0.9, spec: 0.6, tilt: (_, y) => [0.25, y * 0.16] }, a);
    solid(o, s, (x, y) => Math.hypot(x - 8.9, y) - 0.8, { alb: C.dark, round: 0.8 }, a);
  }
  ball(o, s, 8);
  return o;
}
/** The thin ring in the thrower's colour round a canister's body, seen from the side (turned with the tumble). */
export function canBand(col: RGB): Img {
  const o = img(12, 52);
  solid(o, 4, (x, y) => box(x + 0.35 * (1 - (y / 6) ** 2) - 0.2, y, 0.75, 6.1, 0.3), { alb: mixc(col, [1, 1, 1], 0.12), round: 0.9, spec: 0.3, grain: 0, tilt: (_, y) => [0, y * 0.13] });
  return o;
}

// ------------------------------------------------------------------------------------------------ the EMP burst
export const EMP_DIRS = 12;
/** One jagged arc, 64 world px, its tip at the right end: white with a thin edge in the team's colour. `cut` = one that
 *  met a wall: a spark splashes at the tip. */
export const ARC_S = 3;
export function empArc(col: RGB, cut: boolean): Img {
  const w = POWER_R.emp * ARC_S, o = img(w, 30), pts: number[][] = [], n = 11;
  for (let i = 0; i <= n; i++) pts.push([(i + (i % n ? 0.7 * (hash(i, 8, 83) - 0.5) : 0)) / n * (POWER_R.emp - 0.6), i === 0 || i === n ? 0 : (hash(i, 9, 84) < 0.72 ? (i % 2 ? 1 : -1) : i % 2 ? -1 : 1) * (0.5 + 3 * hash(i, 5, 81))]);
  const fork = (i: number, dx: number, dy: number) => [pts[i][0], pts[i][1], pts[i][0] + dx, pts[i][1] + dy]; // two short side branches
  const forks = [fork(4, 7, 3.4), fork(7, 6, -3.2)];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < w; px++) {
    const x = (px + 0.5) / ARC_S, y = (py + 0.5 - 15) / ARC_S;
    let d = Infinity;
    for (let i = 0; i < n; i++) d = Math.min(d, rod(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0));
    for (const f of forks) d = Math.min(d, rod(x, y, f[0], f[1], f[2], f[3], 0) + 0.25);
    if (cut) for (let i = 0; i < 5; i++) { const a = Math.PI - 1.15 + i * 0.575; d = Math.min(d, rod(x, y, POWER_R.emp - 0.5, 0, POWER_R.emp - 0.5 + Math.cos(a) * 4.6, Math.sin(a) * 4.6, 0)); }
    const wd = 0.62 - 0.22 * x / POWER_R.emp, core = 1 - smooth(wd * 0.7, wd + 0.3, d), edge = Math.exp(-(d * d) / 1.5);
    const a = clamp(core + edge * 0.62);
    if (a < 0.01) continue;
    const c = mixc(col, C.arc, core);
    put(o, px, py, c[0], c[1], c[2], a);
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ gas and gravity
/** Two shared neutral pictures of the vapour: `wisps` (drawn turning, and as the crests of the body) and `folds` (how
 *  thick the body is, dark folds between lumps). Lumps from noise warped by noise: vapour, not a disc. */
export const WISP_R = 88; // world px the wisp picture reaches (a little past the cloud, whose cut path ends it)
const lumps = (x: number, y: number, sd: number) => { const wx = fbm(x * 0.021 + 5, y * 0.021, 3, sd), wy = fbm(x * 0.021, y * 0.021 + 9, 3, sd + 1); return fbm(x * 0.036 + wx * 2.6, y * 0.036 + wy * 2.6, 4, sd + 2); };
export function gasWisps(): Img {
  const N = 192, o = img(N, N);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = ((px + 0.5) / N * 2 - 1) * WISP_R, y = ((py + 0.5) / N * 2 - 1) * WISP_R, r = Math.hypot(x, y);
    const l = lumps(x, y, 131), a = smooth(0.46, 0.72, l) * (1 - smooth(WISP_R - 8, WISP_R, r));
    const lit = clamp((lumps(x + 3, y + 3, 131) - l) * -5 + 0.55); // the side toward the light
    const v = mix(0.62, 1, lit);
    put(o, px, py, v, v, v, a);
  }
  return o;
}
export function gasFolds(): Img {
  const N = 160, o = img(N, N);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = (px + 0.5) - N / 2, y = (py + 0.5) - N / 2;
    put(o, px, py, 1, 1, 1, mix(0.62, 1, smooth(0.32, 0.6, lumps(x, y, 141))));
  }
  return o;
}
/** The well's ground: a step to alpha 0.16 just inside 160 px, rising to 0.45 at the core. With a team: a torn fringe of
 *  radial scratches in its colour, their outer ends on 160, fading inward; no line or glow joins them (art review 1).
 *  Without: your own side's (drawn at two thirds), and what fades at the end. */
export const WELL_RIM = 0.16, WELL_DARK = 0.45, WELL_PX = 208, WELL_OWN = 2 / 3, WELL_OWN_PX = 132, SCRATCHES = 56;
/** Scratch i: its angle, length (8-26 world px) and width at the outer end (1.5-2.5). */
export const scratch = (i: number): [number, number, number] =>
  [(i + 0.95 * (hash(i, 3, 161) - 0.5)) / SCRATCHES * Math.PI * 2, 8 + 18 * hash(i, 5, 162) ** 1.3, 1.5 + hash(i, 7, 163)];
export function wellGround(team: Team | null): Img {
  const N = team ? WELL_PX : WELL_OWN_PX, o = img(N, N), R = POWER_R.well, col = team ? hex(team.body) : null, sub = 3;
  const sc = Array.from({ length: SCRATCHES }, (_, i) => scratch(i));
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = (px + 0.5 - N / 2) * 2 * R / N, y = (py + 0.5 - N / 2) * 2 * R / N, r = Math.hypot(x, y);
    if (r >= R) continue;
    put(o, px, py, 0.01, 0.01, 0.02, mix(WELL_RIM, WELL_DARK, 1 - r / R) * (1 - smooth(R - 4, R, r)));
    if (!col || r < R - 28) continue;
    let a = 0; // supersampled: a scratch is about one pixel wide here
    for (let k = 0; k < sub * sub; k++) {
      const sx = x + ((k % sub + 0.5) / sub - 0.5) * 2 * R / N, sy = y + ((Math.floor(k / sub) + 0.5) / sub - 0.5) * 2 * R / N, sr = Math.hypot(sx, sy), an = Math.atan2(sy, sx);
      if (sr >= R) continue;
      for (const [sa, len, w] of sc) {
        const u = (R - sr) / len;
        if (u >= 1) continue;
        let d = Math.abs(an - sa) % (Math.PI * 2); d = Math.min(d, Math.PI * 2 - d);
        if (d * sr < w / 2 * (1 - 0.5 * u)) { a += 0.6 * (1 - u); break; }
      }
    }
    if (a) put(o, px, py, col[0], col[1], col[2], a / (sub * sub));
  }
  return o;
}
/** Seconds a streak takes from the edge to the core, and between two sets: exactly the pull, r' = -(200 - r), so an idle
 *  ship lies still against them: r(t) = 200 - 40 e^t. */
export const STREAK_T = Math.log(PULL.centre / PULL.rim), STREAK_SETS = 3, STREAKS = 12, STREAK_LEN = 14;
export const streakR = (t: number) => PULL.centre - PULL.rim * Math.exp(t);
/** The angle of streak i of set n: every set is turned, so the sets never line up. */
export const streakAngle = (i: number, n: number) => (i + (n * 0.382) % 1 + 0.3 * (hash(i, n % 97, 91) - 0.5)) / STREAKS * Math.PI * 2;

/** The free part (0..1) of the way from (x1, y1) to (x2, y2) by the server's sight rule `los`: walls and one-way walls,
 *  from either side. In the game: (a, b, c, d) => (grid.trace(a, b, c, d, hit, false) ? hit.t : 1). */
export type Sight = (x1: number, y1: number, x2: number, y2: number) => number;
/** A cloud's true shape, by at most 96 rays: angles and reach (world px), anticlockwise order kept. */
export interface Cut { a: Float32Array; r: Float32Array; n: number }
export const GAS_RAYS = 96, GAS_EVEN = 72;
export const newCut = (): Cut => ({ a: new Float32Array(GAS_RAYS), r: new Float32Array(GAS_RAYS), n: 0 });
const reach = (sight: Sight, x: number, y: number, a: number, R: number) => R * sight(x, y, x + Math.cos(a) * R, y + Math.sin(a) * R);
/** Even rays first, then the rest where the edge jumps (the ends of walls), halving the gap there each time. */
export function gasCut(x: number, y: number, sight: Sight, out: Cut = newCut(), R = POWER_R.gas): Cut {
  const { a, r } = out;
  let n = GAS_EVEN;
  for (let i = 0; i < n; i++) { a[i] = i / n * Math.PI * 2; r[i] = reach(sight, x, y, a[i], R); }
  while (n < GAS_RAYS) {
    let at = -1, worst = 1.5;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, gap = (j ? a[j] : Math.PI * 2) - a[i], jump = Math.abs(r[i] - r[j]) * gap;
      if (gap > 0.012 && jump * 20 > worst) { worst = jump * 20; at = i; }
    }
    if (at < 0) break;
    const m = (a[at] + (at + 1 < n ? a[at + 1] : Math.PI * 2)) / 2;
    a.copyWithin(at + 2, at + 1, n); r.copyWithin(at + 2, at + 1, n);
    a[at + 1] = m; r[at + 1] = reach(sight, x, y, m, R); n++;
  }
  out.n = n;
  return out;
}
/** How far (world px, 0-3) the drawn outline comes in at angle a, so the edge is vapour, not a circle. `seed` = the cloud. */
export function outlineIn(a: number, seed: number): number {
  const N = 256;
  if (!OUTLINE.length) for (let i = 0; i < N; i++) { const q = i / N * Math.PI * 2; OUTLINE.push(3 * smooth(0.25, 0.75, fbm(Math.cos(q) * 5 + 40, Math.sin(q) * 5 + 40, 3, 171))); }
  const u = ((a / (Math.PI * 2) + seed * 0.618) % 1 + 1) % 1 * N, i = Math.floor(u) % N, f = u - Math.floor(u);
  return OUTLINE[i] * (1 - f) + OUTLINE[(i + 1) % N] * f;
}
const OUTLINE: number[] = []; // worked out once: a bake only looks it up
/** Is the point (dx, dy) from the centre inside the drawn cloud? (Tests compare it with the server's rule.) */
export function inCut(c: Cut, dx: number, dy: number): boolean {
  let inside = false;
  for (let i = 0, j = c.n - 1; i < c.n; j = i++) {
    const ax = Math.cos(c.a[i]) * c.r[i], ay = Math.sin(c.a[i]) * c.r[i], bx = Math.cos(c.a[j]) * c.r[j], by = Math.sin(c.a[j]) * c.r[j];
    if (ay > dy !== by > dy && dx < ((bx - ax) * (dy - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
/** How far each of the burst's 12 arcs gets (world px): 64, or the wall's face. */
export function empReach(x: number, y: number, sight: Sight, out = new Float32Array(EMP_DIRS)): Float32Array {
  for (let i = 0; i < EMP_DIRS; i++) out[i] = reach(sight, x, y, i / EMP_DIRS * Math.PI * 2, POWER_R.emp);
  return out;
}

// ------------------------------------------------------------------------------------------------ on the ships
/** The armor: four thick curved steel plates, r 12.5-15.5 world px, on the axes, clear gaps on the diagonals. */
export const ARMOR = { r0: 12.5, r1: 15.5, half: 0.58 };
const plateSd = (q: number): Sd => (x, y) => {
  const c = Math.cos(q * Math.PI / 2), s = Math.sin(q * Math.PI / 2), lx = x * c + y * s, ly = Math.abs(-x * s + y * c), r = Math.hypot(lx, ly);
  const end = ly * Math.cos(ARMOR.half) - lx * Math.sin(ARMOR.half); // past the plate's straight end
  return Math.max(Math.abs(r - (ARMOR.r0 + ARMOR.r1) / 2) - (ARMOR.r1 - ARMOR.r0) / 2, end, -lx);
};
export function armorPlates(only = -1): Img {
  const o = img(32 * SCALE, 32 * SCALE);
  for (let q = 0; q < 4; q++) {
    if (only >= 0 && only !== q) continue;
    const sd = plateSd(q);
    if (only < 0) for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) { // its shadow, down-right
      const d = sd((px + 0.5 - o.w / 2) / SCALE - 0.7, (py + 0.5 - o.h / 2) / SCALE - 0.9);
      if (d < 0.8) put(o, px, py, 0, 0, 0, 0.5 * (1 - smooth(-0.6, 0.8, d)));
    }
    solid(o, SCALE, sd, { alb: C.white, bevel: 0.95, spec: 0.75, gloss: 34, grain: 0.06 });
    for (const k of [-0.4, 0.4]) { const a = q * Math.PI / 2 + k, m = (ARMOR.r0 + ARMOR.r1) / 2; bolt(o, SCALE, Math.cos(a) * m, Math.sin(a) * m, 0.62); }
  }
  return o;
}
/** One plate alone, cropped, its anchor on the ship's centre (it springs off when the armor ends). */
export function armorPiece(q: number): FxLayer {
  const f = armorPlates(q);
  let x0 = f.w, y0 = f.h, x1 = 0, y1 = 0;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (f.d[(y * f.w + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const im = img(x1 - x0 + 1, y1 - y0 + 1);
  for (let y = 0; y < im.h; y++) im.d.set(f.d.subarray(((y + y0) * f.w + x0) * 4, ((y + y0) * f.w + x0 + im.w) * 4), y * im.w * 4);
  return { im, ax: f.w / 2 - x0, ay: f.h / 2 - y0, s: SCALE };
}
/** A disabled ship's hull: the same steel and enamel with every light out. The eye: iris at a quarter of its brightness
 *  behind a dull lens. The template: its core a dead glass diamond in the team's deep tone, its enamel at half brightness
 *  (hue kept), the bright glints and white levers down to 40% (art review 1). */
export function darkHull(team: Team, g: GBuf): Img {
  const off: GBuf = { ...g, emT: new Float32Array(g.emT.length), emH: new Float32Array(g.emH.length) };
  const o = shadeGeometry(off, team), on = team.design === "eye" ? shadeGeometry(g, team) : null, K = SCALE / 4, lens = 0.56 * SHIP_R * 4, deep = hex(team.deep), c = [0, 0, 0], n = [0, 0, 1];
  if (on) {
    const pu = pupil();
    over(on, pu, Math.round((on.w - pu.w) / 2), Math.round((on.h - pu.h) / 2));
  }
  if (!on) for (let i = 0; i < o.d.length; i += 4) {
    const hi = Math.max(o.d[i], o.d[i + 1], o.d[i + 2]), lo = Math.min(o.d[i], o.d[i + 1], o.d[i + 2]);
    if (hi <= 0) continue;
    const metal = hi > 0.25 ? (0.25 + (Math.min(1, hi) - 0.25) * 0.2) / hi : 1; // dark steel stays, white comes down to 0.4
    const k = mix(metal, 0.5, smooth(0.25, 0.5, (hi - lo) / hi));
    o.d[i] *= k; o.d[i + 1] *= k; o.d[i + 2] *= k;
  }
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5 - o.w / 2) / K, y = (py + 0.5 - o.h / 2) / K, i = (py * o.w + px) * 4;
    if (on) {
      const k = cover((Math.hypot(x, y) - lens) * K);
      if (k <= 0) continue;
      const film = 0.035 + 0.05 * clamp(0.5 - (x + y) / (2.6 * lens)); // the lens itself: grey, no glint
      for (let j = 0; j < 3; j++) o.d[i + j] = mix(o.d[i + j], on.d[i + j] * 0.25 + film, k);
    } else {
      const d = (Math.abs(x) + Math.abs(y) - 13) * Math.SQRT1_2, k = cover(d * K);
      if (k <= 0) continue;
      const b = smooth(-3.4, -2.6, d);
      n[0] = Math.sign(x) * mix(0.12, 0.8, b); n[1] = Math.sign(y) * mix(0.12, 0.8, b); n[2] = 1; norm(n);
      shade(n, [deep[0] * 0.5, deep[1] * 0.5, deep[2] * 0.5], 1, 0.28, 30, 0.25, c);
      const e = mix(0.35, 1, smooth(0, 0.9, -d));
      for (let j = 0; j < 3; j++) o.d[i + j] = mix(o.d[i + j], c[j] * e, k);
    }
  }
  return o;
}

/** Every power-up layer for these teams (atlas keys as powerDraw.ts uses them). */
export function powerLayers(teamIdx: number[], geo?: { eye?: GBuf; geo?: GBuf }): Map<string, FxLayer> {
  const m = new Map<string, FxLayer>(), L = (im: Img, s: number, ax = im.w / 2, ay = im.h / 2): FxLayer => ({ im, ax, ay, s });
  for (const id of POWER_IDS) m.set("up." + id, L(powerUp(id), 4));
  for (const id of ["emp", "gas", "gravity"] as const) m.set("icon." + id, L(powerIcon(id), 2));
  for (let f = 0; f < 4; f++) { m.set("gascan" + f, L(gasCan(f), 4)); m.set("gravcan" + f, L(gravityCan(f), 4)); m.set("plate" + f, armorPiece(f)); }
  m.set("emp0", L(empShot(0), 4)); m.set("emp1", L(empShot(1), 4));
  m.set("core", L(wellCore(), 4));
  m.set("wisps", L(gasWisps(), 192 / (2 * WISP_R))); m.set("folds", L(gasFolds(), 1));
  m.set("ground", L(wellGround(null), WELL_OWN_PX / (2 * POWER_R.well)));
  m.set("armor", L(armorPlates(), SCALE));
  let eye = geo?.eye, gm = geo?.geo;
  for (const i of teamIdx) {
    const t = TEAMS[i];
    if (!t) continue;
    const col = hex(t.body);
    m.set("band." + t.id, L(canBand(col), 4));
    m.set("arc." + t.id, L(empArc(col, false), ARC_S, POWER_R.emp * ARC_S)); m.set("arcx." + t.id, L(empArc(col, true), ARC_S, POWER_R.emp * ARC_S));
    m.set("ground." + t.id, L(wellGround(t), WELL_PX / (2 * POWER_R.well)));
    m.set("off." + t.id, L(darkHull(t, t.design === "eye" ? (eye ??= eyeGeometry()) : (gm ??= geoGeometry())), SCALE));
  }
  return m;
}
