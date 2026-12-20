// Of Fire and Fang on the Terrain page: the light keys (art brief docs/art/of-fire-and-fang.md section 1.4), the
// pooled-light rule (cto L1), budgets (R2) and the shapes of the pieces that are plain numbers. Pure, no three.js (tested).
import { noise2 } from './terrainLogic'

export type FangPhase = 'day' | 'dusk' | 'night'
export const FANG_PHASES: FangPhase[] = ['day', 'dusk', 'night']
/** A light key: the three phases plus Dawn (the game's morning edge, brief 1.4 table). */
export type FangKey = FangPhase | 'dawn'

/**
 * The Terrain page's sun clock (brief 1.4a): the five sun positions of the game's day plus Night. `u` is how far
 * through the day (arcade games/fangSun.ts sunAt: east at dawn, south at noon, west at dusk); `key` is the light key
 * the game shows then (its dawn and dusk edges pass through the Dawn and Dusk keys).
 */
export type FangTime = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'night'
export const FANG_TIMES: FangTime[] = ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night']
const TIME_KEY: Record<FangTime, FangKey> = { dawn: 'dawn', morning: 'day', noon: 'day', afternoon: 'day', dusk: 'dusk', night: 'night' }
const TIME_U: Record<Exclude<FangTime, 'night'>, number> = { dawn: 0.033, morning: 0.25, noon: 0.5, afternoon: 0.75, dusk: 0.967 }

/** [azimuth, elevation] of the game's sun u of the way through the day (fangSun.sunAt: elevation 8 -> 50 -> 8). */
export function sunOfDay(u: number): [number, number] {
  return [90 + 180 * u, 8 + 42 * Math.sin(Math.PI * u)]
}

/** The key and sun position of a time on the Terrain page (night: the key's own moon). */
export function timeLight(time: FangTime): { key: FangKey; light: LightKey; azimuth: number; elevation: number } {
  const light = LIGHT_KEYS[TIME_KEY[time]]
  const [azimuth, elevation] = time === 'night' ? [light.sun.azimuth, light.sun.elevation] : sunOfDay(TIME_U[time])
  return { key: TIME_KEY[time], light, azimuth, elevation }
}

/** The time the Terrain page opens on: ?light=<time> (review shots; the old `day` is noon), else noon. */
export function startTime(search: string): FangTime {
  const l = new URLSearchParams(search).get('light')
  return l === 'day' ? 'noon' : FANG_TIMES.find((p) => p === l) ?? 'noon'
}

/** Brief intensities are relative (sun 1.0 by day); the renderer's physical units need this much more. */
export const SUN_UNITS = 2.8
export const HEMI_UNITS = 4.0

export type LightKey = {
  sun: { color: string; intensity: number; elevation: number; azimuth: number }
  hemi: { sky: string; ground: string; intensity: number }
  fog: { color: string; near: number; far: number }
  /** Sky for the water's reflections: zenith and horizon. */
  sky: { zenith: string; horizon: string }
  /** Torches and braziers burn (lit from dusk, game rule). */
  torches: boolean
  exposure: number
  /**
   * Extra sky fill on top of HEMI_UNITS. The night sky colours are so dark that, taken literally, crowns and the forest
   * floor in moon shadow render pitch black; the brief's measurable targets (never < 0.04, forest floor >= 0.05) win.
   */
  ambient: number
}

/**
 * Section 1.4 colour keys. The sun moves (1.4a, the game's fangSun: east at dawn, south at noon, west at dusk), so a
 * key's own sun position is only its typical one; the moon stands behind the scene (north) at 45 degrees, so actors
 * facing the camera get a rim. Azimuth: degrees from north, clockwise (east 90, south 180). Day, Dawn and Dusk are
 * balanced for shadows you can hide in (1.4a): the shade side is lit by the sky alone, so the sun carries the light
 * and the sky only keeps shade from going black (shadeContrast checks the ratios).
 */
export const LIGHT_KEYS: Record<FangKey, LightKey> = {
  day: {
    // art 20 call 2 (noon gloom, textured bench at noon): sun x1.45 and sky fill x1.24 together, both a touch less
    // tinted: lit meadow 0.38 -> 0.49, saturation 0.39 -> 0.28, shade 0.125 -> 0.16, ratio 3.0. The sun leads the
    // fill so 1.4a's morning ratio (sun 20 degrees) stays >= 2.0 (2.05; sky x1.4 gave 1.83)
    sun: { color: '#fffaf4', intensity: 1.45, elevation: 45, azimuth: 180 },
    hemi: { sky: '#bccadc', ground: '#4a4234', intensity: 0.56 },
    fog: { color: '#9aa3a3', near: 90, far: 300 },
    sky: { zenith: '#8a9cb0', horizon: '#c4cac8' },
    torches: false,
    exposure: 1.15,
    ambient: 0.8, // brief 1.4a: shade you can hide in, lit/shaded >= 2.2 at noon, >= 2.0 from 20 degrees (shadeContrast)
  },
  dawn: {
    sun: { color: '#e8b8a8', intensity: 1.0, elevation: 10, azimuth: 95 },
    hemi: { sky: '#8c95a8', ground: '#241e26', intensity: 0.22 },
    fog: { color: '#a0a2a8', near: 80, far: 140 },
    sky: { zenith: '#6a7488', horizon: '#c8b4b0' },
    torches: true,
    exposure: 3.6, // the sun comes from behind the trees toward the camera: a touch more so Dawn ground stays above Night
    ambient: 1, // as Dusk: the low sun carries the light so its shadows read (brief 1.4a)
  },
  dusk: {
    sun: { color: '#ffb27a', intensity: 1.0, elevation: 10, azimuth: 265 },
    hemi: { sky: '#c9805a', ground: '#241e26', intensity: 0.22 },
    fog: { color: '#6e5560', near: 80, far: 200 },
    sky: { zenith: '#3c3550', horizon: '#c9805a' },
    torches: true,
    exposure: 3.2, // the low sun lights flat ground at sin(12 deg): exposure, not sky fill, keeps Dusk ground 0.11-0.20
    ambient: 1, // brief 1.4a: sun 0.9-1.1 over sky 0.20-0.25 so dusk shade stays a place (lit/shaded >= 1.7)
  },
  night: {
    sun: { color: '#9fb3d9', intensity: 0.35, elevation: 45, azimuth: 340 },
    hemi: { sky: '#2b3550', ground: '#14121a', intensity: 0.30 },
    fog: { color: '#1a2030', near: 40, far: 120 },
    sky: { zenith: '#0c1020', horizon: '#26304a' },
    torches: true,
    exposure: 1.9, // the eye adapts to moonlight
    ambient: 9.5, // solved for the brief 1.4 targets: moonlit meadow <= 0.16, forest floor in moon shadow >= 0.05
  },
}

/** Unit vector toward the sun/moon in scene axes (x east, y up, z south), from elevation and azimuth in degrees. */
export function sunDirection(elevation: number, azimuth: number): [number, number, number] {
  const e = (elevation * Math.PI) / 180, a = (azimuth * Math.PI) / 180
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]
}

/** cto L1: exactly this many point lights, created once; the rest of the fires draw as flame only. */
export const POOLED_LIGHTS = 4

/**
 * Which light source each pooled light goes to: the `n` sources nearest the focus (nearest first), -1 for a pool
 * light with nothing to light (its intensity goes to 0; it is never removed, so shaders never recompile).
 */
export function poolLights(sources: [number, number, number][], focus: [number, number, number], n = POOLED_LIGHTS): number[] {
  const d = sources.map((s, i) => [Math.hypot(s[0] - focus[0], s[1] - focus[1], s[2] - focus[2]), i] as const)
  d.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return Array.from({ length: n }, (_, k) => (k < d.length ? d[k][1] : -1))
}

/** Torch light (brief N4: lights 10 m). Flicker stays small: a fire, not a strobe. */
export const TORCH = { color: '#ffb062', range: 10, intensity: 40, flicker: 0.08, post: 2.0, flame: 2.1 }

/** cto R2 triangle budgets the pieces must meet. */
export const BUDGET = { treeNear: 1500, treeFar: 100, wallSegment: 300, torch: 200, herd: 1500 }

/** Far LOD switch distance (cto R2). */
export const FAR_LOD_M = 60

/** Tree heights in metres (brief 1.5): spruce 14-20, oak 12-16, birch 10-14. */
export const TREE_HEIGHT = { spruce: [14, 20], oak: [12, 16], birch: [10, 14] } as const
export type TreeKind = keyof typeof TREE_HEIGHT

/** Ground texture repeats in metres: each photo sample's real size (Poly Haven dimensions), never the tile size. */
export const GROUND_METRES = { meadow: 2.0, forest: 2.0, mud: 2.35 }

/**
 * One 4 m palisade segment (brief 1.5: 3.0 m high, logs 25-35 cm thick, pointed): each log's centre along the
 * segment, radius, height to the tip and a small lean, deterministic per seed.
 */
export type Log = { x: number; r: number; h: number; lean: number }
export function palisadeLogs(seed = 1, length = 4): Log[] {
  const out: Log[] = []
  let x = 0
  let i = 0
  while (true) {
    const r = 0.125 + 0.05 * noise2(i * 1.7, seed * 3.1, 11)
    if (x + 2 * r > length + 0.001) break
    out.push({ x: x + r - length / 2, r, h: 2.95 + 0.3 * noise2(i * 2.3, seed, 12), lean: (noise2(i * 3.7, seed, 13) - 0.5) * 0.05 })
    x += 2 * r - 0.02 // logs touch (a little overlap so no light shows through)
    i++
  }
  return out
}

/**
 * The river bend's centre line (metres) as a polyline along the flow: a straight run in, a bend of about 110 degrees
 * (radius `r`, the brief's "10 m bend" seen from the bank), a straight run out, long enough to leave the view.
 */
export function riverLine(r = 13, run = 70): [number, number][] {
  const pts: [number, number][] = []
  const a0 = Math.PI * 0.95, a1 = Math.PI * 0.35 // the arc round (0, -6), from the west round the north to the east
  const cx = 0, cz = 2
  const at = (a: number): [number, number] => [cx + Math.cos(a) * r, cz - Math.sin(a) * r]
  const t0: [number, number] = [Math.sin(a0), Math.cos(a0)] // tangent at the start, along the flow (a decreasing)
  const s0 = at(a0)
  for (let k = 6; k >= 1; k--) pts.push([s0[0] - t0[0] * run * k / 6, s0[1] - t0[1] * run * k / 6])
  const n = 24
  for (let i = 0; i <= n; i++) pts.push(at(a0 + (a1 - a0) * i / n))
  const t1: [number, number] = [Math.sin(a1), Math.cos(a1)]
  const s1 = at(a1)
  for (let k = 1; k <= 6; k++) pts.push([s1[0] + t1[0] * run * k / 6, s1[1] + t1[1] * run * k / 6])
  return pts
}

/** Distance from (x, z) to a polyline, and how far along it (metres) the nearest point lies. */
export function lineDistance(pts: [number, number][], x: number, z: number): { d: number; along: number } {
  let best = Infinity, along = 0, acc = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz)
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)))
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t)
    if (d < best) { best = d; along = acc + t * L }
    acc += L
  }
  return { d: best, along }
}

// ------------------------------------------------------------------------------------- shadow contrast (brief 1.4a)
/** Linear luminance of an sRGB hex colour. */
export function linLum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** three.js ACESFilmicToneMapping + sRGB output on a grey value (exposure already applied). */
export function toneGrey(x: number): number {
  const v = x / 0.6
  const i = [0.59719 + 0.35458 + 0.04823, 0.07600 + 0.90834 + 0.01566, 0.02840 + 0.13383 + 0.83777].map((k) => k * v)
  const f = i.map((a) => (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.4329510) + 0.238081))
  const g = Math.min(1, Math.max(0, -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2])) // ODT row for green ~ luminance
  return g <= 0.0031308 ? 12.92 * g : 1.055 * g ** (1 / 2.4) - 0.055
}
/** Meadow ground's effective albedo in these units, measured from Terrain renders (lit vs sun-off frames, 2026-12-17). */
export const MEADOW_ALBEDO = 0.027
/**
 * Flat open ground under a key with the sun at `elevation`: its rendered luminance in sun and in shade (sky only),
 * and lit / shaded, the brief 1.4a contrast. Matches the renders within ~10% (lit/sun-off frame pairs).
 */
export function shadeContrast(k: LightKey, elevation: number, albedo = MEADOW_ALBEDO): { lit: number; shade: number; ratio: number } {
  const sun = linLum(k.sun.color) * k.sun.intensity * SUN_UNITS * Math.max(0, Math.sin((elevation * Math.PI) / 180))
  const sky = linLum(k.hemi.sky) * k.hemi.intensity * HEMI_UNITS * k.ambient
  const lit = toneGrey(albedo * (sun + sky) * k.exposure), shade = toneGrey(albedo * sky * k.exposure)
  return { lit, shade, ratio: lit / shade }
}
