// Shroom World's archer arrows in flight (plan docs/feedback-2026-12-13.md step 8, brief docs/art/shroom-world.md
// "Step 8: real arrows", tech SW18): the arrow nocked in the archer's hands while she draws, its arc from the bow to the
// spot and how it drives into the ground. Pure math (no three.js, no canvas): every pose is written into a reused
// object, nothing is allocated per frame. The pool of flights lives in groundMarksLogic (MarkPool.flights).

/** Arrows in the air (nocked ones too) at most, per client (SW18). */
export const FLIGHT_CAP = 32;
/** How long a flight lasts (s), shorter for close spots. */
export const FLIGHT = [0.3, 0.5] as const;
/** The arc's peak above the straight line from bow to spot, as a share of that line's length (brief: 0.3-0.45). */
export const PEAK = [0.3, 0.45] as const;
/** The steepest-down an arrow may land is at least this (degrees from the ground; brief: >= 55). */
export const MIN_LAND = 55;
/** The nose turns from the bow's aim onto the arc's tangent over this long after release (ms, 2 frames at 60 Hz). */
export const TURN = 33;
/** Settling into the stuck pose takes at most this long (ms, 2 frames), driving fully in at most DRIVE. */
export const SETTLE = 33, DRIVE = 120;

/** Erika's `shoot` clip ("Shooting Arrow", 5 s), measured on the game LOD (characters/game/archer.glb) at 60 Hz: she
 *  reaches for an arrow from START, it is on the string from NOCKED, at full draw from FULL, and the release frame is
 *  RELEASE, the last frame of the full-draw hold (after it both hands drop in the follow-through; the Menagerie's
 *  hand-gap rule fires at 4.42 s, when the hands are already at hip height mid-drop). */
export const SHOOT = { start: 0.9, nocked: 1.45, full: 3.3, release: 3.95, end: 5.0 } as const;
/** Real seconds for the draw (START to FULL) and the held aim (FULL to RELEASE) before the release. */
export const DRAW = 0.6, HOLD = 0.35;
/** The archer's height in world units (SHROOM_ROSTER.archer; a test keeps them equal). */
export const ARCHER_HEIGHT = 48;

/** The shoot clip's time (s) `u` seconds before the release (negative: after it), or -1: not shooting. The draw is
 *  played fast, the full draw is held, the release lands on RELEASE, then the follow-through plays at its own pace. */
export function shootClip(u: number): number {
  if (u > DRAW + HOLD) return -1;
  if (u > HOLD) return SHOOT.start + (SHOOT.full - SHOOT.start) * (1 - (u - HOLD) / DRAW);
  if (u >= 0) return SHOOT.full + (SHOOT.release - SHOOT.full) * (1 - u / HOLD);
  return -u <= SHOOT.end - SHOOT.release ? SHOOT.release - u : -1;
}

/** Flight time (s) for a spot `dist` world units from the bow (tile `T`): 0.35 s at 2 tiles, 0.5 s from 5 tiles. */
export function flightTime(dist: number, T: number): number {
  return Math.min(FLIGHT[1], Math.max(FLIGHT[0], 0.3 + 0.05 * (dist / T - 1)));
}

/** The arc from a head at height `h0` to a spot `D` (horizontal) away: its peak `H` above the straight line, aiming to
 *  land at `tilt` (radians), within PEAK and never shallower than MIN_LAND. Also returns the landing angle. */
export function planArc(D: number, h0: number, tilt: number, out: { H: number; land: number }) {
  const C = Math.hypot(D, h0);
  const lo = Math.max(PEAK[0] * C, (D * Math.tan(MIN_LAND * Math.PI / 180) - h0) / 4), hi = PEAK[1] * C;
  out.H = Math.min(hi, Math.max(lo, (D * Math.tan(tilt) - h0) / 4));
  out.land = Math.atan2(h0 + 4 * out.H, D);
  return out;
}

/** Hand positions over the shoot clip, every 0.1 s from 1.4 s to 4.0 s: the nock (drawing hand, 70% to its index
 *  knuckle) and the grip (bow hand, 40% to its middle knuckle), in heights, feet at 0, the model facing +z (as the
 *  Menagerie places its arrow, menagerieProps.ts). Measured from the game LOD; art data, not a simulation. */
export const HANDS: readonly (readonly number[])[] = [[-0.103, 0.576, 0.168, -0.051, 0.447, 0.194], [-0.076, 0.531, 0.151, -0.052, 0.444, 0.196], [-0.059, 0.525, 0.171, -0.047, 0.438, 0.197], [-0.051, 0.525, 0.168, -0.039, 0.427, 0.21], [-0.043, 0.525, 0.168, -0.032, 0.413, 0.225], [-0.049, 0.531, 0.152, -0.046, 0.416, 0.253], [-0.083, 0.576, 0.137, -0.074, 0.456, 0.297], [-0.121, 0.647, 0.135, -0.118, 0.551, 0.336], [-0.134, 0.743, 0.13, -0.142, 0.679, 0.356], [-0.118, 0.818, 0.106, -0.124, 0.791, 0.365], [-0.109, 0.855, 0.072, -0.098, 0.849, 0.361], [-0.103, 0.861, 0.035, -0.083, 0.864, 0.357], [-0.102, 0.861, 0.001, -0.079, 0.852, 0.357], [-0.098, 0.859, -0.026, -0.074, 0.834, 0.36], [-0.09, 0.867, -0.033, -0.076, 0.823, 0.362], [-0.092, 0.866, -0.023, -0.075, 0.813, 0.367], [-0.096, 0.861, -0.015, -0.072, 0.807, 0.373], [-0.095, 0.858, -0.009, -0.068, 0.814, 0.379], [-0.112, 0.863, -0.018, -0.059, 0.809, 0.386], [-0.104, 0.872, -0.033, -0.063, 0.797, 0.393], [-0.103, 0.875, -0.036, -0.067, 0.788, 0.396], [-0.107, 0.87, -0.033, -0.073, 0.783, 0.4], [-0.109, 0.867, -0.03, -0.072, 0.786, 0.402], [-0.111, 0.864, -0.028, -0.072, 0.792, 0.402], [-0.114, 0.862, -0.025, -0.069, 0.79, 0.403], [-0.118, 0.854, -0.029, -0.066, 0.782, 0.401], [-0.13, 0.819, -0.045, -0.049, 0.754, 0.398]];

export type Pose = { x: number; y: number; z: number; dx: number; dy: number; dz: number };

/** The arrow on the string at clip time `clip` for an archer standing at world x, z (`ax`, `az`) facing `heading`
 *  (radians, 0 = +x, as Horde turns her): its nock at the drawing hand, pointing at the bow hand. Into `out`. */
export function nockedPose(ax: number, az: number, heading: number, clip: number, out: Pose): Pose {
  const f = Math.min(HANDS.length - 1, Math.max(0, (clip - 1.4) / 0.1)), i = Math.min(HANDS.length - 2, Math.floor(f)), k = f - i;
  const a = HANDS[i], b = HANDS[i + 1], h = (j: number) => (a[j] + (b[j] - a[j]) * k) * ARCHER_HEIGHT;
  const yaw = Math.PI / 2 - heading, c = Math.cos(yaw), s = Math.sin(yaw); // Horde: model +z faces `heading`
  const nx = h(0), ny = h(1), nz = h(2), gx = h(3), gy = h(4), gz = h(5);
  out.x = ax + nx * c + nz * s; out.y = ny; out.z = az - nx * s + nz * c;
  const dx = (gx - nx) * c + (gz - nz) * s, dy = gy - ny, dz = -(gx - nx) * s + (gz - nz) * c;
  const n = Math.hypot(dx, dy, dz) || 1;
  out.dx = dx / n; out.dy = dy / n; out.dz = dz / n;
  return out;
}

/** What a flight needs for its pose (a Flight in groundMarksLogic): its head at release (`sx`, `sy` up, `sz`), the
 *  nocked direction there (`d0*`), the spot on the ground (`ex`, `ez`), the arc's peak `H`, when it left and how long
 *  it flies (ms), its length, and how it ends: the stuck direction (`s*`) and share buried, or driven fully in. */
export type FlightPath = { sx: number; sy: number; sz: number; d0x: number; d0y: number; d0z: number; ex: number; ez: number;
  H: number; t0: number; dur: number; size: number; stick: boolean; bury: number; sdx: number; sdy: number; sdz: number };

/** How long after landing it settles (ms): along its landing speed, at most SETTLE (stuck) or DRIVE (all the way in). */
export function settleTime(f: FlightPath): number {
  const D = Math.hypot(f.ex - f.sx, f.ez - f.sz), v = Math.hypot(D, f.sy + 4 * f.H) / f.dur; // world units per ms
  return f.stick ? Math.min(SETTLE, f.size * f.bury / v) : Math.min(DRIVE, f.size / v);
}

/** The flying (or settling) arrow at `now`: its nock and the unit vector to its head, into `out`. The head follows the
 *  arc, the nose its tangent (after turning off the bow's aim over TURN ms); on landing it keeps going into the ground
 *  and turns onto the stuck pose within SETTLE (or drives fully in). */
export function flightPose(f: FlightPath, now: number, out: Pose): Pose {
  const u = (now - f.t0) / f.dur;
  let hx: number, hy: number, hz: number;
  if (u < 1) {
    const w = Math.max(0, u), lift = 4 * f.H * w * (1 - w);
    hx = f.sx + (f.ex - f.sx) * w; hz = f.sz + (f.ez - f.sz) * w; hy = f.sy * (1 - w) + lift;
    let dx = f.ex - f.sx, dy = -f.sy + 4 * f.H * (1 - 2 * w), dz = f.ez - f.sz; // the tangent
    let n = Math.hypot(dx, dy, dz);
    dx /= n; dy /= n; dz /= n;
    const k = Math.min(1, (now - f.t0) / TURN);
    if (k < 1) { dx = f.d0x + (dx - f.d0x) * k; dy = f.d0y + (dy - f.d0y) * k; dz = f.d0z + (dz - f.d0z) * k; n = Math.hypot(dx, dy, dz); dx /= n; dy /= n; dz /= n; }
    out.dx = dx; out.dy = dy; out.dz = dz;
  } else {
    let dx = f.ex - f.sx, dy = -f.sy - 4 * f.H, dz = f.ez - f.sz; // landing direction
    let n = Math.hypot(dx, dy, dz);
    dx /= n; dy /= n; dz /= n;
    const st = settleTime(f), k = Math.min(1, (now - f.t0 - f.dur) / Math.max(1, st));
    let depth: number;
    if (f.stick) {
      dx += (f.sdx - dx) * k; dy += (f.sdy - dy) * k; dz += (f.sdz - dz) * k;
      n = Math.hypot(dx, dy, dz); dx /= n; dy /= n; dz /= n;
      depth = f.size * f.bury * k;
    } else depth = f.size * k;
    hx = f.ex + dx * depth; hy = dy * depth; hz = f.ez + dz * depth;
    out.dx = dx; out.dy = dy; out.dz = dz;
  }
  out.x = hx - out.dx * f.size; out.y = hy - out.dy * f.size; out.z = hz - out.dz * f.size;
  return out;
}
