// Of Fire and Fang's sun: the frontend mirror of arcade-backend/arcade/games/fang_sun.py (owner 2026-12-17: shadows
// from trees and buildings "changing the angle as dawn becomes noon becomes dusk"). One function of the game clock:
// the renderer's directional light and its shadow camera follow it; the server's shade query asks with the same sun.
// fangSun.test.ts checks this against the samples the Python writes (scripts/fang-map-export.py -> fangSunSamples.json).

export const DAY_S = 300, NIGHT_S = 240 // Normal (fang_maps.DAY_S / NIGHT_S)
export const SPEEDS: Record<string, number> = { slow: 1.5, normal: 1.0, fast: 0.6 } // time factor f
export const EL_MIN = 10, EL_MAX = 50, NIGHT_EL = -20 // N13: E_min 10 (step 6a)
export const MOON_EL_MAX = 35 // fang_sun.MOON_EL_MAX (cto SH1/SH6)

export const factor = (speed: string) => SPEEDS[speed] ?? 1

/** u in [0, 1) through the day at match time t, or null at night. */
export function dayProgress(t: number, speed: string): number | null {
  const f = factor(speed), day = DAY_S * f, night = NIGHT_S * f
  const cyc = day + night
  const p = t - Math.floor(t / cyc) * cyc
  return p < day ? p / day : null
}

/** [azimuth, elevation] in degrees (azimuth clockwise from north: east 90, south 180, west 270). */
export function sunAt(t: number, speed = "normal"): [number, number] {
  const u = dayProgress(t, speed)
  if (u === null) return [270, NIGHT_EL]
  return [90 + 180 * u, EL_MIN + (EL_MAX - EL_MIN) * Math.sin(Math.PI * u)]
}

/** u in [0, 1) through the night, or null by day (fang_sun.night_progress). */
export function nightProgress(t: number, speed: string): number | null {
  const f = factor(speed), day = DAY_S * f, night = NIGHT_S * f
  const cyc = day + night
  const p = t - Math.floor(t / cyc) * cyc
  return p >= day ? (p - day) / night : null
}

/** fang_sun.moon_at: the moon has the sun's path over the night, peaking at MOON_EL_MAX; down by day. */
export function moonAt(t: number, speed = "normal"): [number, number] {
  const u = nightProgress(t, speed)
  if (u === null) return [90, NIGHT_EL]
  return [90 + 180 * u, EL_MIN + (MOON_EL_MAX - EL_MIN) * Math.sin(Math.PI * u)]
}

/** Unit vector toward the sun in scene axes (x east, y up, z south), as art/fangLogic sunDirection. */
export function sunScene(az: number, el: number): [number, number, number] {
  const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]
}

export const EDGE_S = 20 // dawn and dusk at Normal (fang.EDGE_S)
export type Phase = "dawn" | "day" | "dusk" | "night";

/** fang.clock_at: [phase, seconds left in it, day number] at match time t; the match starts at dawn of day 1. */
export function clockAt(t: number, speed: string): [Phase, number, number] {
  const f = factor(speed), day = DAY_S * f, night = NIGHT_S * f, edge = EDGE_S * f
  const cyc = day + night
  const n = Math.floor(t / cyc), p = t - n * cyc
  if (p < edge) return ["dawn", edge - p, n + 1]
  if (p < day - edge) return ["day", day - edge - p, n + 1]
  if (p < day) return ["dusk", day - p, n + 1]
  return ["night", cyc - p, n + 1]
}

// --- light (step 6a, N13 / cto CL1): the same model as fang_sun.py; fangShade.test.ts checks it against the server
export const SUN_LIGHT = 1.0, SHADE_LIGHT = 0.3, DEEP_LIGHT = 0.15, MOON_LIGHT = 0.15, MOON_SHADE_LIGHT = 0.05;
/** A vampire at a light >= T_DETECT is seen by humans in range (CL2); the drawn pool's edge is exactly this value. */
export const T_DETECT = 0.4;
export const POOL_EDGE = 0.6;
export const BUCKETS = 72; // shade buckets a day (2.5 degrees of azimuth each, SH3)

/** fang_sun.pool: a torch / brazier pool's light d metres from it: 1 at the foot, T_DETECT at the edge R, then 0. */
export const pool = (d: number, r: number) => (d <= r ? 1 - POOL_EDGE * (d / r) ** 2 : 0);

/** fang_sun.light: by day sun / shade / deep shade by `depth` (casters toward the sun: 0, 1, 2+), by night the moon;
 *  then the brightest pool. */
export function light(night: boolean, depth: number, pools: number[] = []): number {
  const sky = night ? MOON_LIGHT : depth <= 0 ? SUN_LIGHT : depth === 1 ? SHADE_LIGHT : DEEP_LIGHT;
  return Math.max(sky, ...pools);
}

/** fang_sun.sun_of: [azimuth, elevation] at day share u (the same at every speed). */
export const sunOf = (u: number): [number, number] => [90 + 180 * u, EL_MIN + (EL_MAX - EL_MIN) * Math.sin(Math.PI * u)];
