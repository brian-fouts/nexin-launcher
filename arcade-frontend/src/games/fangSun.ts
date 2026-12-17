// Of Fire and Fang's sun: the frontend mirror of arcade-backend/arcade/games/fang_sun.py (owner 2026-12-17: shadows
// from trees and buildings "changing the angle as dawn becomes noon becomes dusk"). One function of the game clock:
// the renderer's directional light and its shadow camera follow it; the server's shade query asks with the same sun.
// fangSun.test.ts checks this against the samples the Python writes (scripts/fang-map-export.py -> fangSunSamples.json).

export const DAY_S = 300, NIGHT_S = 240 // Normal (fang_maps.DAY_S / NIGHT_S)
export const SPEEDS: Record<string, number> = { slow: 1.5, normal: 1.0, fast: 0.6 } // time factor f
export const EL_MIN = 8, EL_MAX = 50, NIGHT_EL = -20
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
