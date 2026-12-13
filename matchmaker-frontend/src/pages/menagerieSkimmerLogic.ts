// Skimmer Skirmish's ships and platform in the Menagerie (docs/art/skimmer-skirmish.md step 9): the pure parts of
// menagerieSkimmer.ts (buttons, timings, the move path, the showcase deck), tested in menagerieSkimmer.test.ts.

/** The game's view zoom (owner: a ship is about 1/20 of the view width, ~2.7x) and the close-up (3x that). */
export const GAME_ZOOM = 2.7
export const CLOSE_ZOOM = GAME_ZOOM * 3

export const SKIMMER_GAITS = ['idle', 'move'] as const
export const SKIMMER_ACTIONS = ['attack', 'ricochet', 'seeker', 'grenade', 'hit', 'shield', 'damaged', 'carry', 'die'] as const
export type SkimmerGait = (typeof SKIMMER_GAITS)[number]
export type SkimmerAction = (typeof SKIMMER_ACTIONS)[number]
/** Seconds each button plays. */
export const ACTION_TIME: Record<SkimmerAction, number> = {
  attack: 1.2, ricochet: 1.1, seeker: 1.4, grenade: 2.2, hit: 1.2, shield: 3, damaged: 4.6, carry: 4, die: 1.6,
}
/** Weapons are filmed at game zoom (how players see them) and the view stays there until another button. */
export const WEAPONS: readonly SkimmerAction[] = ['attack', 'ricochet', 'seeker', 'grenade']
/** Buttons during which the ship keeps moving (if Move is on). */
export const MOVING_ACTIONS: readonly SkimmerAction[] = ['hit', 'shield', 'damaged', 'carry']
/** The Damage button walks the server's hull levels 3, 2, 1, 0 (one per second; 4 = full) at a in s. */
export const damageLevel = (a: number) => Math.max(0, 3 - Math.floor(a))
export const SKIMMER_LABELS: Record<string, string> = {
  idle: 'Idle', move: 'Move', attack: 'Fire lasers', ricochet: 'Ricochet beam', seeker: 'Seeker missile', grenade: 'Grenade',
  hit: 'Hit', shield: 'Spawn shield', damaged: 'Damaged then critical', carry: 'Carry flag', die: 'Die',
}
/** Team picker of the geometric ship (the colour template: red, blue, yellow; green is the eye). */
export const GEO_TEAMS: [string, string, number][] = [['#e8343a', 'Red', 0], ['#3b8cff', 'Blue', 2], ['#ffd23a', 'Yellow', 3]]
/** ?team=<0..3> in the address picks the geometric ship's team (art-motion.py films blue and yellow this way). */
export function teamFromAddress(search: string, fallback = 0): number {
  const t = Number(new URLSearchParams(search).get('team'))
  return [0, 2, 3].includes(t) ? t : fallback
}
/** The platform pan (its Move button): the camera glides over the deck at game zoom (galaxy parallax behind the
 *  windows); centre of view in world px at t s. */
export function panPath(t: number, out = { x: 0, y: 0 }) {
  const w = (2 * Math.PI) / 12
  out.x = 9 * TILE + 5 * TILE * Math.sin(w * t)
  out.y = 5 * TILE + 2 * TILE * Math.sin(2 * w * t)
  return out
}
/** Is (x, y) solid for shrapnel (a wall or bounce wall of the showcase deck)? */
export const solidAt = (x: number, y: number) => '#%'.includes(DECK_MAP[Math.floor(y / TILE)]?.[Math.floor(x / TILE)] ?? '#')

/** The showcase deck: rails, pens, a low-wall window, space on the right, a conveyor, a teleporter pair, a bounce
 *  block, the neutral stand and a switch (skimmer_maps.py legend). */
export const DECK_MAP = [
  '~~~~~~~~~~~~~~~~~~',
  '~################~',
  '~#[[.........]]##~',
  '~#[[...oo....]]#~~',
  '~#..p..oo..%%..#~~',
  '~#.........%%...~~',
  '~#.>>>>>.......p#~',
  '~#.......*......#~',
  '~#####.......####~',
  '~~~~~#########~~~~',
]
export const TILE = 32
/** Where the close-up ship lives (world px): on open deck by the window, the bounce block and the conveyor. */
export const HOME = { x: 9.5 * TILE, y: 6 * TILE }
export const DECK_STANDS = [[3 * TILE, 4.5 * TILE], [13 * TILE, 5 * TILE]]
export const DECK_NEUTRAL = [6 * TILE, 7.5 * TILE]
export const CAPTURE_R = 48

/** The move path: a figure eight round HOME (world px; its speed in the close-up is a third of the game's 240 px/s so
 *  the motion reads); returns position and heading. */
export function movePath(t: number, out = { x: 0, y: 0, dir: 0 }) {
  const w = (2 * Math.PI) / 4, ax = 34, ay = 16
  out.x = HOME.x + ax * Math.sin(w * t)
  out.y = HOME.y + ay * Math.sin(2 * w * t)
  out.dir = Math.atan2(2 * ay * w * Math.cos(2 * w * t), ax * w * Math.cos(w * t))
  return out
}

export type SkimmerView = 'eye' | 'geo' | 'platform'
