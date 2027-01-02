// What the Menagerie's Nexin Siege entries play (docs/art/nexin-siege.md "Pass or fail"): the keys a player would press,
// so the soldier is judged on the game's own movement. Each routine turns 45 or 135 degrees a round, so a minute shows
// every heading. Pure numbers, tested.
import { ROCKS, ROOM, ROOM_AT, FLAG_AT } from './siegeKitGeometry'

import type { GunName, SoldierClass } from './siegeArtGuns'

export const SOLDIER_GAITS = ['run', 'strafe', 'brake', 'sprint', 'spin', 'loaded', 'stuck'] as const
export type SoldierGait = (typeof SOLDIER_GAITS)[number] | 'idle'
export const SOLDIER_ACTIONS = ['attack', 'guns', 'reload', 'throw', 'rocket', 'heal', 'build', 'plasma', 'drops', 'recharge', 'stab', 'scope', 'vanish', 'hit', 'carry', 'death', 'fall'] as const
export type SoldierAction = (typeof SOLDIER_ACTIONS)[number]
export const SOLDIER_LABELS: Record<string, string> = { run: 'Run, all directions', strafe: 'Strafe left and right', brake: 'Run and stop', sprint: 'Sprint and stop', spin: 'Turn on the spot', loaded: 'Carrying too much', stuck: 'Far too much: stuck', guns: 'Every weapon and armour', throw: 'Throw a grenade', rocket: 'Fire a rocket', heal: 'Heal', build: 'Build and repair', plasma: 'Shoot the plasma sniper', drops: 'Shoot the plasma gun', recharge: 'Recharge the plasma gun', stab: 'Attack from behind', scope: 'Use the scope', vanish: 'Turn invisible and back', attack: 'Shoot', reload: 'Reload', hit: 'Get hit', carry: 'Carry the flag', death: 'Die, hit from the front', fall: 'Die, hit from behind' }
export const ACTION_S: Record<SoldierAction, number> = { attack: 2, guns: 8, reload: 4.3, throw: 2.6, rocket: 2.4, heal: 4, build: 4, plasma: 3, drops: 3, recharge: 4.4, stab: 2, scope: 3.6, vanish: 4, hit: 1.6, carry: 6, death: 1.6, fall: 1.6 }

/** what the buttons show for each class: only the heavy has the launcher, only the engineer builds */
export const actionsOf = (c: SoldierClass): SoldierAction[] => SOLDIER_ACTIONS.filter((a) => (a !== 'rocket' || c === 'heavy') && (a !== 'build' || c === 'engineer') && (!ENERGY.includes(a) || c !== 'heavy') && (!INFIL.includes(a) || c === 'infiltrator'))
const ENERGY: readonly SoldierAction[] = ['drops', 'recharge']
/** the plasma gun of each class that can carry one */
export const DROP_GUN = (c: SoldierClass): 'plasma-rifle' | 'plasma-carbine' => (c === 'rifleman' ? 'plasma-rifle' : 'plasma-carbine')
const INFIL: readonly SoldierAction[] = ['plasma', 'stab', 'scope', 'vanish']
/** the weapons each class can buy or starts with, as "Every weapon" shows them */
export const CLASS_GUNS: Record<SoldierClass, readonly GunName[]> = { rifleman: ['rifle', 'battle', 'plasma-rifle', 'smg', 'shotgun', 'pistol'], heavy: ['hmg', 'launcher', 'battle', 'smg', 'pistol'], medic: ['smg', 'shotgun', 'rifle', 'battle', 'plasma-carbine', 'pistol'], engineer: ['smg', 'shotgun', 'rifle', 'battle', 'plasma-carbine', 'pistol'], infiltrator: ['plasma', 'plasma-carbine', 'smg', 'shotgun', 'pistol'] }

/** what the entry of the things he builds plays, in seconds; while nothing plays the turrets turn about */
export const BUILT_ACTIONS = ['build', 'fire', 'damage', 'destroy'] as const
export type BuiltAction = (typeof BUILT_ACTIONS)[number]
export const BUILT_S: Record<BuiltAction, number> = { build: 9, fire: 4, damage: 9, destroy: 8 }
export const BUILT_LABELS: Record<string, string> = { turn: 'Turrets and sensor turn', idle: 'Stand still', build: 'Build, every stage', fire: 'Turn and fire', damage: 'Damaged, then repaired', destroy: 'Destroyed' }
/** how far built, how whole, whether an engineer works on it and whether it is a wreck, at second `t` of an action */
export function builtAt(a: BuiltAction | null, t: number): { done: number; health: number; work: boolean; dead: boolean } {
  if (a === 'build') return { done: Math.min(1, t / 7.5), health: 1, work: t < 7.5, dead: false }
  if (a === 'damage') return { done: 1, health: t < 0.6 ? 1 : t < 2.6 ? 0.5 : t < 5 ? 0.2 : Math.min(1, 0.2 + (t - 5) * 0.25), work: t > 5 && t < 8.2, dead: false }
  return { done: 1, health: 1, work: false, dead: a === 'destroy' && t > 0.5 && t < 7.4 }
}
/** what the armoured car's entry plays: it drives by itself, as with the keys of somebody at the wheel */
export const CAR_GAITS = ['drive', 'reverse'] as const
export const CAR_ACTIONS = ['build', 'steal', 'fire', 'damage', 'destroy'] as const
export type CarAction = (typeof CAR_ACTIONS)[number]
export const CAR_S: Record<CarAction, number> = { build: 20, steal: 8, fire: 5, damage: 9, destroy: 8 }
export const CAR_LABELS: Record<string, string> = { drive: 'Drive, turn and brake', reverse: 'Forward, brake, reverse', idle: 'Engine running', build: 'Build it in the workshop', steal: 'Get in, get out, stolen', fire: 'Turn the gun and fire', damage: 'Damaged, then repaired', destroy: 'Destroyed' }
/** m/s, m/s² and rad/s: the car of this entry; the top speed is the game's (docs/arcade/nexin-siege-balance.md section 7) */
export const CAR_MOVE = { top: 11, back: 5, pull: 9, brake: 20, turn: 1.8 } as const
export type Driven = { x: number; y: number; a: number; v: number }
/** one step at the wheel: gas -1 to 1 (against the way it goes it brakes), steer -1 to 1 */
export function carStep(c: Driven, dt: number, gas: number, steer: number): void {
  const m = CAR_MOVE, want = gas > 0 ? gas * m.top : gas * m.back, rate = gas === 0 ? 5 : want * c.v < 0 || Math.abs(want) < Math.abs(c.v) ? m.brake : m.pull
  c.v += Math.sign(want - c.v) * Math.min(Math.abs(want - c.v), rate * dt)
  c.a += steer * m.turn * dt * Math.min(1, Math.abs(c.v) / 4) * Math.sign(c.v || 1); c.x += Math.cos(c.a) * c.v * dt; c.y += Math.sin(c.a) * c.v * dt
}
/** where it drives round, half on earth and half on steel: metres; it brakes hard before every other corner */
export const LAP: readonly (readonly [number, number])[] = [[9, -7], [13, 1], [8, 8], [-6, 7], [-12, 0], [-7, -8]]
export function lapKeys(c: Driven, next: number): { next: number; gas: number; steer: number } {
  let [x, y] = LAP[next]; if (Math.hypot(x - c.x, y - c.y) < 3) { next = (next + 1) % LAP.length; [x, y] = LAP[next] }
  const d = Math.atan2(y - c.y, x - c.x) - c.a, off = Math.atan2(Math.sin(d), Math.cos(d)), near = Math.hypot(x - c.x, y - c.y) < 5
  return { next, steer: Math.max(-1, Math.min(1, off * 2.5)), gas: Math.abs(off) > 0.9 || (near && next % 2 > 0) ? 0.35 : 1 }
}
/** who sits where, how far built and how whole, at second `t` of an action of the car's */
export function carAt(a: CarAction | null, t: number): { done: number; paid: number; health: number; crew: 'own' | 'enemy' | null; driver: boolean; gunner: boolean; thief: boolean; work: boolean; dead: boolean } {
  const o = { done: 1, paid: 1, health: 1, crew: 'own' as 'own' | 'enemy' | null, driver: true, gunner: true, thief: false, work: false, dead: false }
  if (a === 'build') { const done = Math.min(1, t / 18); return { ...o, done, paid: Math.min(1, t / 15), crew: null, driver: false, gunner: false, work: done < 1 } }
  if (a === 'steal') { const own = t > 0.8 && t < 3.2, thief = t > 4.2 && t < 7.4; return { ...o, driver: own, gunner: false, thief, crew: own ? 'own' : thief ? 'enemy' : null } }
  if (a === 'damage') return { ...o, health: t < 0.6 ? 1 : t < 2.4 ? 0.5 : t < 3.8 ? 0.28 : t < 5.4 ? 0.12 : Math.min(1, 0.12 + (t - 5.4) * 0.3), driver: false, gunner: true, work: t > 5.4 && t < 8.4 }
  if (a === 'destroy') { const dead = t > 0.5 && t < 7.4; return { ...o, health: t < 0.5 ? 0.12 : 1, dead, crew: t < 0.5 ? 'own' : null, driver: t < 0.5, gunner: t < 0.5 } }
  return o
}
/** how far over his limit, and how fast he still goes: m = 0.5 - over, nothing from half over (docs/arcade/nexin-siege-balance.md) */
export const OVER = { loaded: 0.15, stuck: 0.6 } as const

export type Keys = { x: number; z: number; aim: number; sprint?: boolean }
const E = Math.PI / 4
/** the keys at second `t` of a routine; x and z are world directions */
export function keysAt(g: SoldierGait, t: number): Keys {
  const go = (rel: number, aim: number, sprint = false): Keys => ({ x: Math.sin(aim + rel), z: Math.cos(aim + rel), aim, sprint })
  if (g === 'run') { const lap = Math.floor(t / 7.2), aim = lap * E, leg = Math.floor((t % 7.2) / 0.9); return go(leg * E, aim) } // the eight directions at one heading, then the next
  if (g === 'strafe') { const c = 3.6, n = Math.floor(t / c), u = t % c, aim = n * E; return u < 2.4 ? go(Math.floor(u / 0.6) % 2 ? Math.PI / 2 : -Math.PI / 2, aim) : { x: 0, z: 0, aim } }
  if (g === 'brake') { const c = 2.5, n = Math.floor(t / c), u = t % c, aim = n * 3 * E; return u < 1 ? go(0, aim) : { x: 0, z: 0, aim } }
  if (g === 'sprint') { const c = 3, n = Math.floor(t / c), u = t % c, aim = n * 3 * E; return u < 1.4 ? go(0, aim, true) : { x: 0, z: 0, aim } }
  if (g === 'loaded') { const c = 4.8, n = Math.floor(t / c), u = t % c, aim = n * 3 * E; return u < 3.6 ? go(0, aim) : { x: 0, z: 0, aim } }
  if (g === 'stuck') { const aim = Math.floor(t / 3.2) * 3 * E; return t % 3.2 < 2.6 ? go(0, aim) : { x: 0, z: 0, aim } }
  if (g === 'spin') return { x: 0, z: 0, aim: t * 1.9 }
  return { x: 0, z: 0, aim: Math.floor(t / 2.5) * E }
}

/** The walk through the room: in by the south door, take the flag, through the inner door, out and round. Metres. */
export const TOUR: readonly (readonly [number, number])[] = [[-1, 11], [-1, 4.5], [FLAG_AT.x, FLAG_AT.z + 0.9], [3.2, -0.3], [6.5, 0], [10.8, 0.4], [13, 3], [13, 6.6], [12.4, 9.8], [6, 11.4]]
/** tour legs on which he has the flag: from the socket to the far corner outside */
export const HAS_FLAG = (next: number): boolean => next >= 3 && next <= 8
/** keys toward the next place of the tour, and which place that is */
export function tourKeys(x: number, z: number, next: number): { next: number; keys: Keys } {
  let [tx, tz] = TOUR[next]
  if (Math.hypot(tx - x, tz - z) < 0.55) { next = (next + 1) % TOUR.length; [tx, tz] = TOUR[next] }
  const a = Math.atan2(tx - x, tz - z)
  return { next, keys: { x: Math.sin(a), z: Math.cos(a), aim: a } }
}

/** What stops a shot or a soldier at a place (walls and, for feet, furniture). */
export function solidAt(x: number, z: number, feet = false): boolean { const c = ROOM[Math.floor(z - ROOM_AT.z)]?.[Math.floor(x - ROOM_AT.x)]; return c === '#' || (feet && c === 'o') }
/** how far a shot goes from (x, z) along (dx, dz) before a wall, at most `max` */
export function shotWay(x: number, z: number, dx: number, dz: number, max: number): number { for (let d = 0; d < max; d += 0.05) if (solidAt(x + dx * d, z + dz * d)) return d; return max }
/** is a soldier of radius `r` clear of walls, furniture and rocks here? */
export function clearAt(x: number, z: number, r = 0.35): boolean {
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; if (solidAt(x + Math.sin(a) * r, z + Math.cos(a) * r, true)) return false }
  return ROCKS.every(([a, b, q]) => Math.hypot(a - x, b - z) > q * 1.25 + r)
}

/** what the entry of the grenades, the smoke and the pulse plays (siegeArtNades.ts) */
export const NADE_ACTIONS = ['frag', 'smoke', 'inside', 'pulse'] as const
export type NadeAction = (typeof NADE_ACTIONS)[number]
export const NADE_S: Record<NadeAction, number> = { frag: 3.6, smoke: 15, inside: 9, pulse: 3 }
export const NADE_LABELS: Record<string, string> = { show: 'Both grenades, side by side', idle: 'Stand still', frag: 'Throw a frag grenade off a wall', smoke: 'Smoke grenade, start to end', inside: 'Your own view inside smoke', pulse: 'Throw a grenade back with the pulse' }
/** the game's numbers: the cloud's radius, seconds and growth, your sight in it, the pulse's reach from his middle and its seconds */
export const CLOUD = { r: 3.5, s: 10, grow: 1, sight: 2 } as const, PULSE = { r: 3.35, s: 0.2 } as const
/** a cloud's radius `age` s after it began */
export const cloudR = (age: number): number => CLOUD.r * Math.min(1, Math.max(0, age) / CLOUD.grow)
/** the wall along the back of that stage */
export const WALL_Z = -4
/** where the thrown one is `t` s after it left the hand: into the wall, back off it, and rolling out. From his hand at (0, 2.6) */
export function thrownAt(t: number, can: boolean): { x: number; y: number; z: number } {
  const v = can ? 7.5 : 8, hit = (2.6 - (WALL_Z + 0.15)) / v, back = can ? 3.2 : 4.6, z = t < hit ? 2.6 - v * t : WALL_Z + 0.15 + back * (1 - Math.exp(-(t - hit) * 2.2)) / 2.2 * 1.9
  const a = 1.5 + 2.9 * t - 4.9 * t * t, b = t - 0.95
  return { x: 0.35 * t, y: Math.max(0, t < 0.95 ? a : b < 0.3 ? 1.5 * b - 5 * b * b : 0), z }
}
