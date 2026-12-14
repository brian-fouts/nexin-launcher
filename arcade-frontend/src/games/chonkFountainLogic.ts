// Chonk Sticks' river fountain (inventory plan step 3b, docs/art/chonk-sticks.md "Inventory plan step 3b: the river
// fountain"): the numbers shared by the offline bake (tools/fountain-bake), the in-game drawing (chonkFountain.ts) and
// the orcs' depth occluder, free of canvas so they can be tested. Built behind BANK_SWITCH.rockless (live in step 4).
//
// World units (the arena's): M = 45 units per metre. The model is built round its centre with y up and z = the map's
// y; the orcs' camera (iceBoardCamera TILT) puts a ground point (x, z) at screen (x, z) and a height h TAN higher.
import { TILT } from "./iceBoardCamera";

/** arcade-backend chonk.py FOUNTAIN_R: the solid circle hooks bounce off and chonks walk round. */
export const FOUNTAIN_R = 45;
/** Step 3a (HC11): the fountain art is designed at FOUNTAIN_R and drawn scaled to the server's radius r (map block
 *  `fountain` [x, y, r], chonk.py FOUNTAIN_R 41): the drawn waterline is the circle hooks reflect off. */
export const fountainScale = (r: number) => (r > 0 ? r / FOUNTAIN_R : 1);
/** Where it stands: the river's middle (chonk.py FOUNTAIN = (MID, H / 2, FOUNTAIN_R)). */
export const fountainAt = (river: [number, number], h: number): [number, number] => [(river[0] + river[1]) / 2, h / 2];

/** How much higher on screen a height shows (the orcs' camera). */
export const TAN = Math.tan(TILT);

/** The basin (units). Outer face at the waterline = FOUNTAIN_R (the drawn waterline is the collision circle); a slight
 *  batter to the rim. Three courses of rough blocks, the rim at 0.75 m (an orc's thigh), the water inside a hand below
 *  it. The spout head sits on the upstream rim (-z, the top of the screen: the river flows down the screen) and tops out
 *  at ~1.4 m (brief: <= ~1.6 m, never hides more than an orc's legs). */
/** The carved head: its base on the upstream rim (z, height), scaled up a touch to read at the game camera and tipped
 *  back (tilt, radians about x) so its face looks up at the camera. */
const HEAD = { z: -36, base: 34, scale: 1.2, tilt: -0.45 };
/** A point of the carved head (relative to its base, before the scale and tilt) in model coords. */
export function headPoint([x, y, z]: [number, number, number]): [number, number, number] {
  const c = Math.cos(HEAD.tilt), s = Math.sin(HEAD.tilt);
  return [HEAD.scale * x, HEAD.base + HEAD.scale * (y * c - z * s), HEAD.z + HEAD.scale * (y * s + z * c)];
}
export const BASIN = {
  rOut: FOUNTAIN_R, rTop: 42.5, wall: 9.5, courses: [12, 11, 11] as const, water: 29,
  band: { y: 15.5, h: 4.4 }, // the rusted iron band round the middle course
  head: { ...HEAD, top: HEAD.base + 29 * HEAD.scale, mouth: headPoint([0, 9.2, 18.2]) },
  lip: 0.5 * Math.PI, // the overflow notch: downstream (+z), angle from +x
};
export const RIM_H = BASIN.courses.reduce((a, b) => a + b, 0);

/** Pixels per world unit in the baked sprite (sharp at 1920x1080 and dpr 2: drawn at <= ~2.3 px/unit). */
export const FOUNTAIN_SCALE = 2.5;
/** The sprite's frame round the fountain's centre (world units, screen space): room for the head above, the cast
 *  shadow down-right. */
export const FOUNTAIN_FRAME = { x0: -62, y0: -96, w: 136, h: 160 } as const;
/** The sprite's place on the map for a fountain at (fx, fy): x, y, w, h. */
export const fountainPlace = (fx: number, fy: number): [number, number, number, number] =>
  [fx + FOUNTAIN_FRAME.x0, fy + FOUNTAIN_FRAME.y0, FOUNTAIN_FRAME.w, FOUNTAIN_FRAME.h];

/** A model point (x, y up, z) of a fountain at (fx, fy) on screen (world units). */
export const toScreen = (fx: number, fy: number, x: number, y: number, z: number): [number, number] => [fx + x, fy + z - y * TAN];

// ---------------------------------------------------------------- hooks off the stone

/** A hook of radius hr moving from (x, y) along unit (dx, dy): how far until it touches the fountain (centre-to-centre
 *  FOUNTAIN_R + hr), or Infinity if it misses. */
export function hitDistance(x: number, y: number, dx: number, dy: number, fx: number, fy: number, hr: number, R = FOUNTAIN_R): number {
  const ox = x - fx, oy = y - fy, b = ox * dx + oy * dy, c = ox * ox + oy * oy - (R + hr) ** 2;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}

/** The circle-normal mirror of direction (dx, dy) at a hook centred at (hx, hy) touching the fountain at (fx, fy). */
export function reflectOff(dx: number, dy: number, hx: number, hy: number, fx: number, fy: number): [number, number] {
  const l = Math.hypot(hx - fx, hy - fy) || 1, nx = (hx - fx) / l, ny = (hy - fy) / l, d = dx * nx + dy * ny;
  return [dx - 2 * d * nx, dy - 2 * d * ny];
}

/** Where the hook touches the stone: on the circle, toward the hook's centre. */
export function contactPoint(hx: number, hy: number, fx: number, fy: number, R = FOUNTAIN_R): [number, number] {
  const l = Math.hypot(hx - fx, hy - fy) || 1;
  return [fx + ((hx - fx) / l) * R, fy + ((hy - fy) / l) * R];
}

// ---------------------------------------------------------------- sparks, chips, dust (pure: the particles' start)

/** One particle: start (x, y) on the ground plane, velocity (vx, vy) units/s, up-speed vz (height h, gravity G), its
 *  life (s) and size. `k`: 0 spark (orange-white streak), 1 stone chip (grey, falls), 2 droplet, 3 dust puff. */
export type Bit = { k: number; x: number; y: number; vx: number; vy: number; vz: number; life: number; size: number; seed: number };
export const G = 900; // units/s^2 (about 20 m/s^2: chips are light and the scale is toy-like; reads as a quick drop)

const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

/** A hook bounce at contact (cx, cy) with the reflected direction (rx, ry) and the surface normal (nx, ny): 6-10 short
 *  bright sparks shot fast out along the reflection (a narrow cone, never into the stone) that shrink and dim out in
 *  0.2-0.25 s; 2-3 grey-brown chips knocked off the normal that tumble and fall back within ~0.3 s; 3 droplets (a hook
 *  always hits at the waterline). Deterministic in `seed`. */
export function sparkBurst(cx: number, cy: number, rx: number, ry: number, nx: number, ny: number, seed: number): Bit[] {
  const out: Bit[] = [], ns = 6 + Math.floor(rnd(1, seed) * 5), base = Math.atan2(ry, rx);
  for (let i = 0; i < ns; i++) {
    let a = base + (rnd(i + 10, seed) - 0.5) * 0.9, vx = Math.cos(a), vy = Math.sin(a);
    if (vx * nx + vy * ny < 0.15) { a = Math.atan2(ny, nx) + (rnd(i + 30, seed) - 0.5) * 0.8; vx = Math.cos(a); vy = Math.sin(a); } // never into the stone
    const sp = 420 + 300 * rnd(i + 50, seed);
    out.push({ k: 0, x: cx, y: cy, vx: vx * sp, vy: vy * sp, vz: 40 + 90 * rnd(i + 70, seed), life: 0.2 + 0.05 * rnd(i + 90, seed), size: 2.5 + 2 * rnd(i + 110, seed), seed: seed + i });
  }
  const nc = 2 + Math.floor(rnd(2, seed) * 2);
  for (let i = 0; i < nc; i++) {
    const a = Math.atan2(ny, nx) + (rnd(i + 130, seed) - 0.5) * 1.4, sp = 60 + 70 * rnd(i + 150, seed), vz = 100 + 30 * rnd(i + 170, seed);
    out.push({ k: 1, x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz, life: (2 * vz) / G, size: 1.3 + 1.1 * rnd(i + 190, seed), seed: seed + 40 + i });
  }
  for (let i = 0; i < 3; i++) {
    const a = Math.atan2(ny, nx) + (rnd(i + 210, seed) - 0.5) * 1.8, sp = 40 + 60 * rnd(i + 230, seed), vz = 80 + 50 * rnd(i + 250, seed);
    out.push({ k: 2, x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz, life: (2 * vz) / G, size: 0.9 + 0.6 * rnd(i + 270, seed), seed: seed + 80 + i });
  }
  return out;
}

/** A grapple biting the rim at (cx, cy), normal (nx, ny): a puff of stone dust (3-4 soft clouds, 0.6 s) and 2-3 chips. */
export function biteBurst(cx: number, cy: number, nx: number, ny: number, seed: number): Bit[] {
  const out: Bit[] = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.atan2(ny, nx) + (rnd(i + 300, seed) - 0.5) * 2, sp = 14 + 22 * rnd(i + 310, seed);
    out.push({ k: 3, x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 12 + 14 * rnd(i + 320, seed), life: 0.6, size: 5 + 4 * rnd(i + 330, seed), seed: seed + i });
  }
  const nc = 2 + Math.floor(rnd(3, seed) * 2);
  for (let i = 0; i < nc; i++) {
    const a = Math.atan2(ny, nx) + (rnd(i + 340, seed) - 0.5) * 1.6, sp = 50 + 60 * rnd(i + 350, seed);
    out.push({ k: 1, x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 90 + 80 * rnd(i + 360, seed), life: 0.35, size: 1.2 + 1 * rnd(i + 370, seed), seed: seed + 50 + i });
  }
  return out;
}

/** A particle `t` s after its start: ground position, height (>= 0) and life left (0-1, 0 = gone). Sparks and dust
 *  slow down (drag); chips and droplets fall. */
export function bitAt(b: Bit, t: number): { x: number; y: number; h: number; left: number } {
  const left = Math.max(0, 1 - t / b.life);
  const drag = b.k === 0 ? 1.2 : b.k === 3 ? 2.5 : 0.5, f = (1 - Math.exp(-drag * t)) / drag; // distance factor with drag
  const g = b.k === 3 ? 0 : b.k === 0 ? G * 0.4 : G;
  return { x: b.x + b.vx * f, y: b.y + b.vy * f, h: Math.max(0, b.vz * t - 0.5 * g * t * t), left };
}

// ---------------------------------------------------------------- water round the stone

/** Ripple rings from the waterline: a new ring every RIPPLE_EVERY s (each a little out of step), growing from the
 *  stone to +RIPPLE_GROW over RIPPLE_LIFE s, drifting downstream, fading. Ring i's radius, alpha and downstream offset
 *  at time t (s); several overlap, so no loop is seen. */
export const RIPPLE_EVERY = 1.3, RIPPLE_LIFE = 3.4, RIPPLE_GROW = 34, RIPPLE_DRIFT = 14; // units/s downstream
export function ripple(t: number, i: number): { r: number; a: number; dy: number } | null {
  const born = i * RIPPLE_EVERY + 0.35 * Math.sin(i * 2.399), age = t - born;
  if (age < 0 || age > RIPPLE_LIFE) return null;
  const u = age / RIPPLE_LIFE;
  return { r: FOUNTAIN_R + 3 + RIPPLE_GROW * Math.sqrt(u), a: 0.3 * (1 - u) * Math.min(1, age / 0.25), dy: RIPPLE_DRIFT * age };
}

/** The V wake's two arms: from the widest point of the stone (abeam), spreading downstream at ~19 degrees (a Kelvin
 *  wake's angle) out to `len` units. Arm side s (-1 left, +1 right), u 0-1 along it: the point. */
export const WAKE_LEN = 150, WAKE_ANGLE = 0.34;
export function wakePoint(fx: number, fy: number, s: number, u: number, out: [number, number] = [0, 0]): [number, number] {
  const d = u * WAKE_LEN;
  out[0] = fx + s * (FOUNTAIN_R + 2 + Math.sin(WAKE_ANGLE) * d); out[1] = fy + 4 + Math.cos(WAKE_ANGLE) * d; // (out: no allocation per frame)
  return out;
}

/** The bow wave: a raised foam crescent hugging the upstream half, `off` units out, angle a (radians from +x; the
 *  upstream half is a in [-PI, 0]). Thicker head-on, thinning toward the flanks. */
export function bowWidth(a: number): number {
  const up = Math.max(0, -Math.sin(a)); // 1 straight upstream, 0 abeam
  return 1.5 + 5 * up;
}

/** The spout: a thin arc from the head's mouth into the basin (model coords), as screen points (n + 1) for a fountain
 *  at (fx, fy). Falls under gravity: a parabola from the mouth to the water surface near the basin's middle. */
export function spoutArc(fx: number, fy: number, n = 12): [number, number][] {
  const [mx, my, mz] = BASIN.head.mouth, end: [number, number, number] = [0, BASIN.water, -6];
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = mx + (end[0] - mx) * u, z = mz + (end[2] - mz) * u;
    const y = my + (end[1] - my) * u + 7 * u * (1 - u); // a little lift first, then the fall
    out.push(toScreen(fx, fy, x, y, z));
  }
  return out;
}

// ---------------------------------------------------------------- the orcs' depth occluder

/** Solids for the orcs' 3D scene that hide the part of an orc standing behind the fountain (depth only, no colour): the
 *  basin (a cylinder a touch inside the stone, so no orc pixel is cut where the sprite has none) and the head block. */
export const OCCLUDER = { r: FOUNTAIN_R - 3, h: RIM_H - 2, head: { w: 18, d: 14, h: BASIN.head.top - 10, z: BASIN.head.z - 1 } };
