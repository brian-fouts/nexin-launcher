// Skimmer Skirmish's ships and platform in the Menagerie (docs/art/skimmer-skirmish.md step 9): the pure parts of
// menagerieSkimmer.ts (buttons, timings, the move path, the showcase deck), tested in menagerieSkimmer.test.ts.

/** The game's view zoom (owner: a ship is about 1/20 of the view width, ~2.7x) and the close-up (3x that). */
export const GAME_ZOOM = 2.7
export const CLOSE_ZOOM = GAME_ZOOM * 3

export const SKIMMER_GAITS = ['idle', 'move'] as const
export const SKIMMER_ACTIONS = ['attack', 'ricochet', 'seeker', 'grenade', 'hit', 'shield', 'armor', 'disabled', 'damaged', 'carry', 'die'] as const
export type SkimmerGait = (typeof SKIMMER_GAITS)[number]
export type SkimmerAction = (typeof SKIMMER_ACTIONS)[number]
/** The Armor button: the plates sit on the ship this long, then spring off. */
export const ARMOR_ON = 3
/** Seconds each button plays. */
export const ACTION_TIME: Record<SkimmerAction, number> = {
  attack: 1.2, ricochet: 1.1, seeker: 1.4, grenade: 2.2, hit: 1.2, shield: 3, armor: ARMOR_ON + 0.4, disabled: 3, damaged: 4.6, carry: 4, die: 1.6,
}
/** Weapons are filmed at game zoom (how players see them) and the view stays there until another button. */
export const WEAPONS: readonly SkimmerAction[] = ['attack', 'ricochet', 'seeker', 'grenade']
/** Buttons during which the ship keeps moving (if Move is on). */
export const MOVING_ACTIONS: readonly SkimmerAction[] = ['hit', 'shield', 'armor', 'disabled', 'damaged', 'carry']
/** The Damage button walks the server's hull levels 3, 2, 1, 0 (one per second; 4 = full) at a in s. */
export const damageLevel = (a: number) => Math.max(0, 3 - Math.floor(a))
export const SKIMMER_LABELS: Record<string, string> = {
  idle: 'Idle', move: 'Move', attack: 'Fire lasers', ricochet: 'Ricochet beam', seeker: 'Seeker missile', grenade: 'Grenade',
  hit: 'Hit', shield: 'Spawn shield', armor: 'Armor, then it ends', disabled: 'Weapons disabled', damaged: 'Damaged then critical', carry: 'Carry flag', die: 'Die',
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

/** The power-ups entry (docs/art/skimmer-skirmish.md "Power-ups"): six pads in a row, the last on a wall post as on Spoke
 *  Station; below them open deck with a wall, a one-way wall (E) and a window, where the weapons are shown. */
export const POWER_MAP = [
  '~~~~~~~~~~~~~~~~~~~~~~',
  '~....................~',
  '~............#.......~', // the post
  '~....................~',
  '~....................~',
  '~....................~',
  '~....................~',
  '~............#.......~',
  '~............#.......~',
  '~............#.......~',
  '~........#...........~',
  '~........E...........~',
  '~........E..~~~~.....~',
  '~........#..~~~~.....~',
  '~...........~~~~.....~',
  '~....................~',
  '~~~~~~~~~~~~~~~~~~~~~~',
]
export const PADS = [0, 1, 2, 3, 4, 5].map((i) => [(3.5 + 2 * i) * TILE, 2.5 * TILE])
/** Where the EMP, the gas and the gravity grenade land. */
export const ZONE_AT = { x: 11.5 * TILE, y: 10.5 * TILE }
export const POWER_ACTIONS = ['emp', 'gas', 'gasOwn', 'well', 'wellOwn'] as const
export type PowerAction = (typeof POWER_ACTIONS)[number]
/** Seconds in flight before the canister lands (the EMP: before it bursts), and how long each button plays. */
export const FLIGHT = 0.7
export const POWER_TIME: Record<PowerAction, number> = { emp: 3, gas: FLIGHT + 5.4, gasOwn: FLIGHT + 5.4, well: FLIGHT + 3.6, wellOwn: FLIGHT + 3.6 }
export const POWER_LABELS: Record<string, string> = {
  idle: 'Game zoom', move: 'Close up', emp: 'EMP', gas: "Gas, an enemy's", gasOwn: "Gas, your side's", well: "Gravity, an enemy's", wellOwn: "Gravity, your side's",
}
/** The thin bars (x, y, w, h) that stop sight on a map: the game's own rule (skimmerLogic.ts TileGrid), one-way walls too. */
export function wallBars(map: readonly string[]): number[][] {
  const W = 6, sol = (x: number, y: number) => '#E'.includes(map[y]?.[x] ?? '.'), out: number[][] = []
  map.forEach((row, y) => [...row].forEach((c, x) => {
    const mx = (x + 0.5) * TILE, my = (y + 0.5) * TILE, h = W / 2
    if (c === 'E') out.push([mx - h, y * TILE, W, TILE])
    if (c !== '#') return
    const x0 = sol(x - 1, y) ? x * TILE : mx - h, x1 = sol(x + 1, y) ? (x + 1) * TILE : mx + h
    const y0 = sol(x, y - 1) ? y * TILE : my - h, y1 = sol(x, y + 1) ? (y + 1) * TILE : my + h
    if (x1 - x0 > W || y1 - y0 <= W) out.push([x0, my - h, x1 - x0, W])
    if (y1 - y0 > W) out.push([mx - h, y0, W, y1 - y0])
  }))
  return out
}
/** The free part (0..1) of the way from (x1, y1) to (x2, y2). */
export function sightOver(bars: number[][]) {
  return (x1: number, y1: number, x2: number, y2: number): number => {
    let best = 1
    const dx = x2 - x1 || 1e-9, dy = y2 - y1 || 1e-9
    for (const [x, y, w, h] of bars) {
      const ax = (x - x1) / dx, bx = (x + w - x1) / dx, ay = (y - y1) / dy, by = (y + h - y1) / dy
      const a = Math.max(Math.min(ax, bx), Math.min(ay, by)), b = Math.min(Math.max(ax, bx), Math.max(ay, by))
      if (a <= b && b >= 0) best = Math.min(best, Math.max(0, a))
    }
    return best
  }
}

export type SkimmerView = 'eye' | 'geo' | 'platform' | 'power'
