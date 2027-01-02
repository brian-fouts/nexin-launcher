// What the Menagerie's Plateback page plays (docs/art/nexin-siege.md "Bug Hunt", step A7): its speeds, and its charge as the
// game will run it. Pure numbers, tested.
import { BRAKE, PULL, drive, type Mover, type NestShow } from './siegeNestScript'
import { PLATE_AHEAD, SCRAPE_S, STUCK_S } from './siegePlateback'

/** m/s and rad/s: the game's own, set by the game-designer 2027-01-02. Change them here, the steps follow */
export const PLATEBACK_SPEED = { walk: 2.4, charge: 6.75 } as const, PLATEBACK_TURN = (65 * Math.PI) / 180
/** m: how far it charges when nothing stops it */
export const CHARGE_M = 8
export const PLATEBACK_LABELS: Record<string, string> = { walk: 'Walk, 2.4 m/s', stop: 'Walk and stop', spin: 'Turn on the spot', rush: 'Hunt: come near, scrape, charge, hit the wall', idle: 'Stand', climb: 'Climb out of its hole', wall: 'Charge, and hit a wall', miss: 'Charge, and hit nothing', ram: 'Ram a crate', look: 'Search', hit: 'Get hit, plate then back', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
export const PLATEBACK_ACTION_S: Record<string, number> = { wall: 7, miss: 7.4, ram: 4.2, climb: 2.6, look: 4.8, hit: 2.4, death: 6, fall: 6 }
export const PLATEBACK_SHOW: NestShow = { gaits: ['walk', 'stop', 'spin', 'rush'], actions: ['climb', 'wall', 'miss', 'ram', 'look', 'hit', 'death', 'fall'], labels: PLATEBACK_LABELS, speed: { walk: PLATEBACK_SPEED.walk }, top: PLATEBACK_SPEED.walk, note: `it scrapes for ${SCRAPE_S} s, and is stuck for ${STUCK_S} s` }
/** the wall on its page: its middle, half its length, half its thickness, m; it runs north to south */
export const WALL = { x: 5.5, z: 0.5, long: 2, thick: 0.5 } as const

/** One step of its charge, `s` seconds after it started, from (x0, z0) along its heading. Answers: did it meet the wall now? */
export function charge(m: Mover, dt: number, s: number, from: { x: number; z: number }, wall: boolean): boolean {
  const sn = Math.sin(m.face), c = Math.cos(m.face), v = Math.hypot(m.vx, m.vz), gone = Math.hypot(m.x - from.x, m.z - from.z)
  if (s > 0.4 && v === 0) return false
  const w = gone > CHARGE_M - (PLATEBACK_SPEED.charge ** 2) / (2 * BRAKE) ? Math.max(0, v - BRAKE * dt) : Math.min(PLATEBACK_SPEED.charge, v + PULL * dt)
  m.vx = sn * w; m.vz = c * w; m.x += m.vx * dt; m.z += m.vz * dt
  if (!wall || Math.abs(m.z - WALL.z) > WALL.long + 0.5) return false
  const off = Math.abs(m.x - WALL.x) - WALL.thick - PLATE_AHEAD
  if (off > 0 || (WALL.x - m.x) * sn < 0) return false
  m.x += Math.sign(m.x - WALL.x) * -off; m.vx = m.vz = 0; return true
}
/** turns toward where it wants to look no faster than the game lets it */
export const turnTo = (face: number, to: number, dt: number): number => { const d = Math.atan2(Math.sin(to - face), Math.cos(to - face)), k = PLATEBACK_TURN * dt; return Math.abs(d) <= k ? to : face + Math.sign(d) * k }
/** s in one round of its hunt: it comes to its place, turns, warns, charges, is stuck, gets free */
export const RUSH = { come: 0, turn: 5.2, strike: 8.2, go: 8.2 + SCRAPE_S, round: 14.4 } as const
/** Where it starts its run, in turn from the south-west and the north-west of the wall, and on toward it */
export const lair = (n: number): { x: number; z: number } => ({ x: -0.9, z: n % 2 ? -0.5 : 1.5 })
/** The hunt, one step. `m` moves; answers what the page must do now */
export function rush(m: Mover, dt: number, t: number, from: { x: number; z: number }): 'strike' | 'wall' | null {
  const u = t % RUSH.round, n = Math.floor(t / RUSH.round), h = lair(n)
  if (t <= dt * 1.5) Object.assign(m, { x: h.x - 2.6, z: h.z + 1, vx: 0, vz: 0, face: 0 })
  if (u < RUSH.turn) { const was = m.face, dx = h.x - m.x, dz = h.z - m.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz); if (d > 0.1 && Math.abs(Math.atan2(Math.sin(to - was), Math.cos(to - was))) > 0.5) { m.vx = m.vz = 0; m.face = turnTo(was, to, dt) } else { drive(m, dt, h.x, h.z, PLATEBACK_SPEED.walk, true); m.face = turnTo(was, m.face, dt) } return null }
  if (u < RUSH.strike) { m.vx = m.vz = 0; m.face = turnTo(m.face, Math.PI / 2, dt); return null }
  if (u - dt < RUSH.strike) { from.x = m.x; from.z = m.z; return 'strike' }
  if (u < RUSH.go || u > RUSH.go + 3) { m.vx = m.vz = 0; return null }
  return charge(m, dt, u - RUSH.go, from, true) ? 'wall' : null
}
