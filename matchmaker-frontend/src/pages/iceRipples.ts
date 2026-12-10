// Rippled ice (owner: the ice itself is shaped in frozen waves round an epicenter, not an animation laid on top; only
// the ice, never the ground or the snow; harder to read, same steering; players and monsters ride over the bumps).
// Pure height maths (tested); iceLand.ts bends the ice surface to it. Shared with arcade-frontend src/art (copy).

/**
 * One source of frozen waves: epicenter (tiles), amplitude (metres, crest height), freq (intensity: crests per tile, so
 * higher packs the rings tighter), reach (tiles; the waves die down with distance).
 */
export type Ripple = { x: number; z: number; amp: number; freq: number; reach: number }

/** At most this many sources per map. */
export const MAX_RIPPLES = 4

/** Terrain page sliders: amplitude in metres, intensity in crests per tile. */
export const RIPPLE_SLIDERS = {
  amp: { min: 0, max: 1, step: 0.05 },
  freq: { min: 0.2, max: 2, step: 0.05 },
} as const

/** Height (metres) of the ice at (x, z) metres, with `tile` metres per tile: rings round each epicenter, fading out. */
export function rippleHeight(rs: Ripple[], x: number, z: number, tile = 2): number {
  let h = 0
  for (const r of rs.slice(0, MAX_RIPPLES)) {
    const d = Math.hypot(x - r.x * tile, z - r.z * tile)
    h += r.amp * Math.exp(-d / (r.reach * tile)) * Math.cos((2 * Math.PI * d * r.freq) / tile)
  }
  return h
}

/** The highest the ice can stand above (or sink below) flat anywhere: the sum of the amplitudes used. */
export const rippleBound = (rs: Ripple[]) => rs.slice(0, MAX_RIPPLES).reduce((s, r) => s + Math.abs(r.amp), 0)

/** Vertices per tile the rippled ice needs so its tightest rings stay round (about 8 per crest). */
export const rippleDetail = (rs: Ripple[]) => Math.min(24, Math.max(4, Math.ceil(8 * Math.max(0, ...rs.slice(0, MAX_RIPPLES).map((r) => r.freq)))))

/** The same sources with the Terrain page's slider values (amplitude, intensity) applied to every one. */
export const withSliders = (rs: Ripple[], amp: number, freq: number): Ripple[] => rs.map((r) => ({ ...r, amp, freq }))

/** How a sprite riding the ice looks: bigger on a crest (closer to the camera above), smaller in a trough. */
export const rideScale = (h: number) => 1 + 0.6 * h
