// Effects: the special effects our games use, each shown looping on its own. Pure data and maths, no three.js (tested).
import { artItem, type ArtRef } from '../feedback/artRef'

export type Rgb = [number, number, number]
/** A colour over a particle's life (0..1), as stops [life, rgb]. */
export type Ramp = [number, Rgb][]

export function rampAt(ramp: Ramp, life: number): Rgb {
  const t = Math.min(1, Math.max(0, life))
  if (t >= ramp[ramp.length - 1][0]) return [...ramp[ramp.length - 1][1]]
  for (let i = 1; i < ramp.length; i++) {
    const [t1, c1] = ramp[i], [t0, c0] = ramp[i - 1]
    if (t <= t1) { const k = t1 === t0 ? 1 : (t - t0) / (t1 - t0); return [0, 1, 2].map((j) => c0[j] + (c1[j] - c0[j]) * k) as Rgb }
  }
  return ramp[ramp.length - 1][1]
}

export const RAMPS = {
  fire: [[0, [1, 0.95, 0.75]], [0.25, [1, 0.6, 0.15]], [0.6, [0.85, 0.2, 0.05]], [1, [0.2, 0.18, 0.17]]],
  frost: [[0, [1, 1, 1]], [0.3, [0.75, 0.9, 1]], [0.7, [0.55, 0.75, 0.95]], [1, [0.85, 0.9, 0.95]]],
  poison: [[0, [0.45, 0.75, 0.2]], [0.4, [0.25, 0.55, 0.12]], [1, [0.08, 0.2, 0.05]]],
  plague: [[0, [0.32, 0.34, 0.16]], [0.5, [0.2, 0.21, 0.11]], [1, [0.08, 0.08, 0.06]]],
  smoke: [[0, [0.3, 0.29, 0.28]], [0.5, [0.24, 0.24, 0.25]], [1, [0.18, 0.18, 0.2]]],
  water: [[0, [0.85, 0.95, 1]], [0.5, [0.45, 0.7, 0.9]], [1, [0.3, 0.5, 0.7]]],
  arcane: [[0, [1, 1, 1]], [0.3, [0.75, 0.55, 1]], [1, [0.35, 0.15, 0.8]]],
  holy: [[0, [1, 1, 0.92]], [0.4, [1, 0.92, 0.6]], [1, [1, 0.8, 0.4]]],
  oil: [[0, [0.08, 0.07, 0.06]], [1, [0.05, 0.05, 0.05]]],
} satisfies Record<string, Ramp>

export type EffectId = 'arrows' | 'fire' | 'frost' | 'water' | 'oil' | 'poison' | 'plague' | 'missile' | 'laser' | 'beam' | 'smoke' | 'explosion' | 'lightning' | 'blunderbuss' | 'fang-burn'

/** `review`: new or changed art waiting for the owner's OK (shown flagged, like the Menagerie's). */
export type Effect = { id: EffectId; name: string; blurb: string; usedIn?: string; period: number; review?: string[] }

/** Everything on the Effects page (owner's list, docs/art/README.md item 7, plus a few the games need). */
export const EFFECTS: Effect[] = [
  { id: 'arrows', name: 'Arrow volley', blurb: 'A volley of real arrows arcing onto a target, sticking where they land.', usedIn: 'Tower Defense, Bounty Hunters', period: 3 },
  { id: 'fire', name: 'Fire', blurb: 'A roaring blaze: white-hot core, orange flame, rising smoke and embers.', usedIn: 'Tower Defense (flamethrower), dragons', period: 4 },
  { id: 'frost', name: 'Frost burst', blurb: 'A blast of freezing mist that leaves frost on the ground.', usedIn: 'Tower Defense (ice), ice dragon', period: 3 },
  { id: 'water', name: 'Water splash', blurb: 'Something heavy hits water: a crown of spray and ripples.', usedIn: 'Ice games', period: 2.5 },
  { id: 'oil', name: 'Oil slick', blurb: 'Black oil spreads on the ground, then catches fire.', usedIn: 'Tower Defense (oil)', period: 6 },
  { id: 'poison', name: 'Poison cloud', blurb: 'A low green cloud that rolls and lingers.', usedIn: 'Tower Defense (poison)', period: 5 },
  { id: 'plague', name: 'Plague swarm', blurb: 'A dark miasma with a swarm of flies circling in it.', usedIn: 'Tower Defense (plague)', period: 5 },
  { id: 'missile', name: 'Magic missile', blurb: 'Seeking bolts of arcane light that curve onto their target.', usedIn: 'Wizards, necromancers', period: 2.5 },
  { id: 'laser', name: 'Laser', blurb: 'A burning beam with a hot core, sparks at the impact.', usedIn: 'Tower Defense (laser)', period: 3 },
  { id: 'beam', name: 'Light beam', blurb: 'A column of holy light from the sky with motes rising in it.', usedIn: 'Healers, revives', period: 4 },
  { id: 'smoke', name: 'Smoke cloud', blurb: 'A thick, billowing cloud of smoke that spreads and drifts.', usedIn: 'Castle Squabble, Bling My Grunt', period: 5 },
  { id: 'explosion', name: 'Explosion', blurb: 'A flash, a fireball, flying debris and a smoke column.', usedIn: 'Tower Defense (cannon, rocket)', period: 3.5 },
  { id: 'lightning', name: 'Lightning', blurb: 'A forked bolt that jumps between targets.', usedIn: 'Tower Defense (tesla)', period: 2 },
  { id: 'fang-burn', name: 'Of Fire and Fang: sun burn', blurb: 'A vampire in daylight: smoke rising off it, growing the longer it stays in the sun, a few embers, the skin scorching darker; into the shade it stops and the skin recovers.', usedIn: 'Of Fire and Fang', period: 10, review: ['smoke rises off a vampire in the sun', 'a few embers; the skin scorches darker', 'in the shade it stops and the skin recovers'] },
  { id: 'blunderbuss', name: 'Blunderbuss shot', blurb: 'A flared black-powder gun on a rest fires: a short flash, a fan of lead shot and soft grey smoke.', usedIn: 'Gunner (Menagerie)', period: 3 },
]

/** The effect a `?fx=<id>` link asks for (review links), or null. */
export function effectFromQuery(search: string): Effect | null {
  const id = new URLSearchParams(search).get('fx')
  return EFFECTS.find((e) => e.id === id) ?? null
}

/** Where a thrown or shot object is along a ballistic arc (start, end, peak height above the higher end; t 0..1). */
export function arc(from: [number, number, number], to: [number, number, number], peak: number, t: number): [number, number, number] {
  const k = Math.min(1, Math.max(0, t))
  const y = from[1] + (to[1] - from[1]) * k + 4 * peak * k * (1 - k)
  return [from[0] + (to[0] - from[0]) * k, y, from[2] + (to[2] - from[2]) * k]
}

/** A jagged lightning path from a to b: `segments` points with seeded sideways jitter, the ends exact. */
export function bolt(a: [number, number, number], b: [number, number, number], segments: number, jitter: number, seed: number): [number, number, number][] {
  let s = seed >>> 0 || 1
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216 - 0.5 }
  const out: [number, number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, w = i === 0 || i === segments ? 0 : jitter * Math.sin(Math.PI * t)
    out.push([a[0] + (b[0] - a[0]) * t + r() * w, a[1] + (b[1] - a[1]) * t + r() * w, a[2] + (b[2] - a[2]) * t + r() * w])
  }
  return out
}

/** The phase (0..1) of a looping effect `period` seconds long. */
export const phase = (time: number, period: number) => ((time % period) + period) % period / period

/** Blunderbuss recoil (plan 18c): kick back (m) and muzzle lift (rad), reached in `rise` s, settling at `decay` /s. */
export const KICK = { back: 0.06, lift: 0.12, rise: 0.03, decay: 9 } as const

/** Recoil envelope 0..1 for `age` seconds after a shot: a fast kick, then a damped settle back to rest. */
export function recoil(age: number): number {
  if (age < 0 || age > 1.5) return 0
  return age < KICK.rise ? age / KICK.rise : Math.exp(-(age - KICK.rise) * KICK.decay)
}

/** The effect shown, for art feedback (§12b): nothing else to set. */
export const artRef = (e: Pick<Effect, 'id'>): ArtRef => ({ page: 'effects', item: artItem(e.id), view: '' })
