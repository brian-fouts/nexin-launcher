// What the Menagerie's Delver page plays (docs/art/nexin-siege.md "Bug Hunt", step A9): it goes round a soldier and a Scuttler,
// so its size is always beside theirs. Pure numbers, tested.
import { type Mover, type NestShow } from './siegeNestScript'
import { DELVER_SPEED, DELVER_TURN } from './siegeDelver'

export const DELVER_LABELS: Record<string, string> = { walk: 'Walk, 2.25 m/s', stop: 'Walk and stop', spin: 'Turn on the spot', idle: 'Stand' }
export const DELVER_SHOW: NestShow = { gaits: ['walk', 'stop', 'spin'], actions: [], labels: DELVER_LABELS, speed: {}, top: DELVER_SPEED.walk, note: '5 m long, beside a soldier and a Scuttler' }
/** m: its round, two straights and two half circles; the soldier and the Scuttler stand in the middle */
export const ROUND = { x: 0, z: 6.2, r: 3.4, straight: 6 } as const, PAIR = { man: { x: 0.9, z: 6.2, a: -0.4 }, scuttler: { x: -0.9, z: 6.3, a: 0.5 } } as const
/** `s` metres along its round */
export function round(s: number): { x: number; z: number; a: number } {
  const L = ROUND.straight, H = Math.PI * ROUND.r, all = 2 * (L + H), q = ((s % all) + all) % all, far = q >= L + H, u = far ? q - L - H : q, k = far ? -1 : 1
  if (u < L) return { x: ROUND.x + k * (u - L / 2), z: ROUND.z - k * ROUND.r, a: (k * Math.PI) / 2 }
  const t = (u - L) / ROUND.r
  return { x: ROUND.x + k * (L / 2 + ROUND.r * Math.sin(t)), z: ROUND.z - k * ROUND.r * Math.cos(t), a: (k * Math.PI) / 2 - t }
}
/** m/s at `t` s: on and on, or 3.2 s of walking and 1.8 s of standing by turns */
export const paceAt = (t: number, stops: boolean): number => { const v = DELVER_SPEED.walk, u = stops ? t % 5 : t; return stops && u > 3.2 ? Math.max(0, v - 5 * (u - 3.2)) : Math.min(v, u * 3.2) }
export function goRound(m: Mover, dt: number, run: number): void { const q = round(run), x = m.x, z = m.z; m.x = q.x; m.z = q.z; m.vx = (q.x - x) / dt; m.vz = (q.z - z) / dt; m.face = q.a }
/** it turns where it stands, no faster than it can, a new way every 4 s */
export function turnRound(m: Mover, t: number, dt: number): void { const d = Math.atan2(Math.sin(Math.floor(t / 4) * 2 - m.face), Math.cos(Math.floor(t / 4) * 2 - m.face)); m.face += Math.max(-DELVER_TURN * dt, Math.min(DELVER_TURN * dt, d)) }
