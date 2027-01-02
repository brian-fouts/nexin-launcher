// What the Menagerie's creature entries play (docs/art/nexin-siege.md "Bug Hunt"): paths at the game's real speeds, so the
// creature is judged on real movement. Every routine turns as it goes, so a minute shows every heading. Pure numbers, tested.
export const SCUTTLER_GAITS_SHOWN = ['walk', 'trot', 'run', 'stop', 'spin', 'pack'] as const
export const SCUTTLER_ACTIONS = ['climb', 'bite', 'gnaw', 'look', 'hit', 'death', 'fall'] as const
export const SCUTTLER_LABELS: Record<string, string> = { walk: 'Walk, 2 m/s', trot: 'Trot, 4 m/s', run: 'Full speed, 5.25 m/s', stop: 'Run and stop', spin: 'Turn on the spot', pack: 'A pack of 20', idle: 'Stand', climb: 'Climb out of its hole', bite: 'Bite, with its warning', gnaw: 'Gnaw at a crate', look: 'Search', hit: 'Get hit', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
/** s each button lasts */
export const ACTION_S: Record<string, number> = { climb: 2.6, bite: 2.2, gnaw: 4, look: 4.8, hit: 2.2, death: 6, fall: 6, throw: 3.4, far: 4.6, blast: 4.6, snap: 7.2, dig: 4, mend: 6, flinch: 5 }
/** one creature's page: its routines, its buttons, and its speeds, m/s (the game's own; change them here when the game does) */
export type NestShow = { gaits: readonly string[]; actions: readonly string[]; labels: Record<string, string>; speed: Record<string, number>; top: number; note: string }
export const SPEED: Record<string, number> = { walk: 2, trot: 4, run: 5.25 }
export const SCUTTLER_SHOW: NestShow = { gaits: SCUTTLER_GAITS_SHOWN, actions: SCUTTLER_ACTIONS, labels: SCUTTLER_LABELS, speed: SPEED, top: SPEED.run, note: '' }
export const SLINGER_SPEED: Record<string, number> = { walk: 2, trot: 3.4, back: 3 }
export const SLINGER_LABELS: Record<string, string> = { walk: 'Walk, 2 m/s', trot: 'Trot, 3.4 m/s', back: 'Back away, 3 m/s', stop: 'Trot and stop', spin: 'Turn on the spot', duel: 'Keep its distance and throw', idle: 'Stand', climb: 'Climb out of its hole', throw: 'Throw at the soldier', far: 'Throw as far as it can, 13 m', blast: 'Throw through a blast', look: 'Search', hit: 'Get hit', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
export const SLINGER_SHOW: NestShow = { gaits: ['walk', 'trot', 'back', 'stop', 'spin', 'duel'], actions: ['climb', 'throw', 'far', 'blast', 'look', 'hit', 'death', 'fall'], labels: SLINGER_LABELS, speed: SLINGER_SPEED, top: SLINGER_SPEED.trot, note: 'the lump flies 10 m/s' }
export const MOUNDJAW_SPEED: Record<string, number> = { walk: 2, trot: 3.75 }
/** m/s under the earth, and m from its prey at which it stops and the warning starts */
export const UNDER = 2.6, SNAP_AT = 0.7
export const MOUNDJAW_LABELS: Record<string, string> = { walk: 'Walk, 2 m/s', trot: 'Run, 3.75 m/s', stop: 'Run and stop', spin: 'Turn on the spot', hunt: 'Hunt: dig in, come near, snap, flee', idle: 'Stand', climb: 'Climb out of its hole', snap: 'Snap from below, with its warning', dig: 'Dig in and come up again', look: 'Search', hit: 'Get hit', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
export const MOUNDJAW_SHOW: NestShow = { gaits: ['walk', 'trot', 'stop', 'spin', 'hunt'], actions: ['climb', 'snap', 'dig', 'look', 'hit', 'death', 'fall'], labels: MOUNDJAW_LABELS, speed: MOUNDJAW_SPEED, top: MOUNDJAW_SPEED.trot, note: 'the warning lasts 1 s' }
export const TENDER_SPEED: Record<string, number> = { walk: 2, trot: 3.75, flee: 3.75 }
export const TENDER_LABELS: Record<string, string> = { walk: 'Walk, 2 m/s', trot: 'Run, 3.75 m/s', flee: 'Flee, 3.75 m/s', stop: 'Run and stop', spin: 'Turn on the spot', tend: 'Mend one after the other', group: 'Find it in a pack of 15', idle: 'Stand', climb: 'Climb out of its hole', mend: 'Mend the one beside it', flinch: 'Get hit while it mends', look: 'Search', hit: 'Get hit', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
export const TENDER_SHOW: NestShow = { gaits: ['walk', 'trot', 'flee', 'stop', 'spin', 'tend', 'group'], actions: ['climb', 'mend', 'flinch', 'look', 'hit', 'death', 'fall'], labels: TENDER_LABELS, speed: TENDER_SPEED, top: TENDER_SPEED.trot, note: 'it has no weapon' }
/** One round of its hunt, s: it digs in, goes under the earth, warns, and after 4 s in the open runs off */
export const HUNT = { dig: 0.5, go: 1.6, strike: 3.3, flee: 8.7, round: 11.2 } as const
/** how strong the bent ground over a hidden one is for a soldier `d` metres away, as for a hidden soldier: nothing beyond 6 m */
export const shimmerAt = (d: number): 0 | 1 | 2 | 3 => (d > 6 ? 0 : d > 4 ? 1 : d > 2 ? 2 : 3)
/** m: it throws from this far, and backs off when its prey is nearer */
export const THROW = 13, TOO_NEAR = 4

export type Mover = { x: number; z: number; vx: number; vz: number; face: number }
/** m/s2: how hard it pulls away, and how hard it brakes */
export const PULL = 26, BRAKE = 22
/** toward (tx, tz) at `top`; it slows so as to stop there when `end` */
export function drive(m: Mover, dt: number, tx: number, tz: number, top: number, end = false): void {
  const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), v = end ? Math.min(top, Math.sqrt(2 * BRAKE * 0.85 * Math.max(0, d - 0.02))) : top, k = d > 1e-4 ? v / d : 0
  const ax = dx * k - m.vx, az = dz * k - m.vz, a = Math.hypot(ax, az), s = Math.hypot(m.vx, m.vz), lim = (v < s ? BRAKE : PULL) * dt, q = a > lim ? lim / a : 1
  m.vx += ax * q; m.vz += az * q
  if (end && d < 0.04 && Math.hypot(m.vx, m.vz) < 0.5) m.vx = m.vz = 0
  m.x += m.vx * dt; m.z += m.vz * dt
  if (Math.hypot(m.vx, m.vz) > 0.25) m.face = Math.atan2(m.vx, m.vz)
}
/** radius of each half of the figure eight at a speed, m */
export const loopR = (v: number): number => 1.5 + v * 0.24
/** a place on a figure eight round (-r, 0) and (r, 0), `s` metres along it */
export function eight(s: number, r: number): { x: number; z: number; a: number } {
  const lap = 2 * Math.PI * r, u = ((s % (2 * lap)) + 2 * lap) % (2 * lap), side = u < lap ? 1 : -1, t = (u % lap) / r
  return { x: side * (r - r * Math.cos(t)), z: r * Math.sin(t), a: side * t }
}
/** where the run-and-stop goes next: 5 m, and the heading 135 degrees further each time */
export const leg = (n: number): number => (n * 3 * Math.PI) / 4
/** the pack: each keeps its own place in a loose crowd round a goal that moves on every 2.6 s */
export const PACK = 20
export function packPlace(i: number, t: number): { x: number; z: number; top: number } {
  const n = Math.floor(t / 2.6 + (i % 5) * 0.09), a = n * 2.3, g = i * 2.39996, r = 0.62 * Math.sqrt(i + 0.6)
  return { x: Math.sin(a) * 4.2 + Math.cos(g + n * 0.6) * r, z: Math.cos(a) * 1.7 + Math.sin(g + n * 0.6) * r, top: 4.05 + ((i * 7) % 5) * 0.3 }
}
/** keeps them from running into each other, as the server will: each gives way, sideways or back, before they touch */
export function spread(all: readonly Mover[], dt: number): void {
  const ease = 1 - Math.exp(-dt * 16)
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b.x - a.x || 0.01, dz = b.z - a.z, d = Math.hypot(dx, dz)
    if (d > 0.8) continue
    const k = ((0.8 - d) / d) * 0.5 * ease, mx = dx * k, mz = dz * k, near = Math.max(0, ((b.vx - a.vx) * dx + (b.vz - a.vz) * dz) / -d) * 0.5 * ease / d
    a.x -= mx; a.z -= mz; b.x += mx; b.z += mz
    a.vx -= dx * near; a.vz -= dz * near; b.vx += dx * near; b.vz += dz * near
  }
}
