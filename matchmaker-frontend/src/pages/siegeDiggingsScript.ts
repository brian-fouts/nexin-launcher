// A corner of The Diggings for the Menagerie (docs/art/nexin-siege.md "Bug Hunt", step A2): one of each thing the map
// needs, close together, and what its buttons do. Pure, tested. Metres: x east, z south.
import type { Land } from './siegeKitEarth'

export const DIG_SIZE = 48
/** '#' wall, '.' ',' metal, ' ' soft earth, 'f' firm crust */
const ROWS: [number, number, number, number, string][] = [
  // x, z, width, depth, what: later ones lie over earlier ones
  [2, 1, 15, 14, 'f'], [26, 17, 9, 10, 'f'], [8, 15, 5, 5, ' '],
  [3, 2, 14, 11, '#'], [4, 3, 12, 9, ','], [16, 4, 1, 6, ','], [17, 4, 31, 6, '.'], [34, 10, 6, 6, '.'], [33, 15, 11, 9, '.'],
]
const at = (x: number, z: number): string => { let c = ' '; for (const [a, b, w, d, k] of ROWS) if (x >= a && z >= b && x < a + w && z < b + d) c = k; return c }
/** the floor and the walls, as buildBase() reads them */
export const DIG_PLAN: string[] = Array.from({ length: 24 }, (_, z) => Array.from({ length: DIG_SIZE }, (_, x) => at(x, z).replace('f', ' ')).join(''))
const on = (x: number, z: number) => x >= 0 && z >= 0 && x < DIG_SIZE && z < DIG_SIZE
export const DIG_LAND: Land = {
  size: DIG_SIZE, soft: (x, z) => on(x, z) && at(x, z) === ' ', solid: (x, z) => at(x, z) === '#',
  metal: (x, z) => on(x, z) && '.,'.includes(at(x, z)), way: (x, z) => on(x, z) && '.,'.includes(at(x, z)),
}
export const DIG_GATE = [16, 4, 1, 6] as const
/** where each thing stands */
export const DIG_AT = { mouth: [7, 9.5], hole: [9, 19], core: [11.5, 6], generator: [38.5, 19.5], surge: [18, 15.5], pillar: [24, 14] } as const

export type DigPlace = 'ground' | 'mouth' | 'core' | 'generator' | 'surge' | 'pillar' | 'gate'
export const DIG_PLACES: readonly DigPlace[] = ['ground', 'mouth', 'core', 'generator', 'surge', 'pillar', 'gate']
export type DigAction = 'hurt' | 'mend' | 'work'
export const DIG_ACTIONS: readonly DigAction[] = ['hurt', 'mend', 'work']
export const DIG_LABELS: Record<DigPlace | DigAction, string> = { ground: 'Ground and causeway', mouth: 'Hole', core: 'Core', generator: 'Generator', surge: 'Hole that is dug', pillar: 'Rock pillar', gate: 'Big gate', hurt: 'Damage it, one step', mend: 'Whole again', work: 'Let it work' }
/** s a button plays */
export const DIG_S: Record<DigAction, number> = { hurt: 2.4, mend: 1.2, work: 3 }
/** where the camera looks, and how many metres across the view is */
export const DIG_VIEW: Record<DigPlace, [number, number, number]> = { ground: [25, 11, 11], mouth: [7, 9.3, 7], core: [11.5, 6, 7], generator: [38.5, 19, 9], surge: [18, 15.5, 8], pillar: [24, 13.6, 8], gate: [16.5, 7.5, 17] }

/** the rifleman's round over soft earth, crust and metal, at his run; it turns both ways */
const WAY = [[20, 12], [29, 12], [30.5, 19], [27, 21], [26, 12.5], [25, 7], [20, 7]] as const
const LEN = WAY.map((p, i) => { const q = WAY[(i + 1) % WAY.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) }), ALL = LEN.reduce((a, b) => a + b, 0)
export const RUN_V = 4.5
/** where he is after `s` metres */
export function runAt(s: number): { x: number; z: number } {
  let d = ((s % ALL) + ALL) % ALL, i = 0; while (d > LEN[i]) d -= LEN[i++]
  const p = WAY[i], q = WAY[(i + 1) % WAY.length], k = d / LEN[i]; return { x: p[0] + (q[0] - p[0]) * k, z: p[1] + (q[1] - p[1]) * k }
}
