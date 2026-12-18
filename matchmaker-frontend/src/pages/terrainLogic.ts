// Terrain: tile maps (the same letters the ice games use) turned into a landscape's shape. Pure, no three.js (tested).
// A map is rows of tiles; the walkable ones are flat at height 0, snow drifts rise between them and open water sinks.
import type { Ripple } from './iceRipples'

/** Tile letters, as in arcade-backend escape.py, plus ~ (open water) and r (a boulder in a drift). */
export type Surface = 'drift' | 'water' | 'ice' | 'mirror' | 'fast' | 'black' | 'packed' | 'bricks' | 'grass' | 'festive' | 'rock'
const LETTERS: Record<string, Surface> = {
  '#': 'drift', '~': 'water', '.': 'ice', m: 'mirror', f: 'fast', u: 'black', _: 'packed', S: 'packed', C: 'packed', E: 'packed', M: 'bricks', b: 'bricks', g: 'grass', j: 'festive', r: 'rock',
}
export function surfaceOf(ch: string | undefined): Surface {
  return (ch !== undefined && LETTERS[ch]) || 'drift'
}
/** Flat surfaces you can walk or slide on (everything else is a drift, a boulder or water). */
export const walkable = (s: Surface) => s === 'ice' || s === 'mirror' || s === 'fast' || s === 'black' || s === 'packed' || s === 'bricks' || s === 'grass' || s === 'festive'

export type TileMap = string[]

/** The surface under a point (x, z in tiles; outside the map: the nearest edge tile). */
export function surfaceAt(map: TileMap, x: number, z: number): Surface {
  const r = Math.min(map.length - 1, Math.max(0, Math.floor(z)))
  const c = Math.min(map[0].length - 1, Math.max(0, Math.floor(x)))
  return surfaceOf(map[r][c])
}

/** Distance (tiles) from a point to the nearest walkable tile, looking `reach` tiles around; reach if none. */
export function distanceToWalkable(map: TileMap, x: number, z: number, reach = 3): number {
  let best = reach
  const c0 = Math.floor(x), r0 = Math.floor(z)
  for (let r = r0 - reach; r <= r0 + reach; r++) {
    if (r < 0 || r >= map.length) continue
    for (let c = c0 - reach; c <= c0 + reach; c++) {
      if (c < 0 || c >= map[0].length || !walkable(surfaceOf(map[r][c]))) continue
      const dx = Math.max(c - x, 0, x - (c + 1)), dz = Math.max(r - z, 0, z - (r + 1))
      best = Math.min(best, Math.hypot(dx, dz))
    }
  }
  return best
}

/** Deterministic smooth noise in [0, 1] (value noise on a lattice). */
export function noise2(x: number, z: number, seed = 1): number {
  const h = (i: number, j: number) => {
    let n = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295
  }
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j
  const s = (t: number) => t * t * (3 - 2 * t)
  const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1)
  return a + (b - a) * s(fx) + (c - a) * s(fz) + (a - b - c + d) * s(fx) * s(fz)
}

export const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export type Shape = { drift: number; depth: number; tile: number; rim?: number }
/** A tile is 2 m; drifts reach ~1.4 m (head height on someone who fell in), water is 1.2 m down. */
// rim: the puffy snowbank lip right at the edge of the paths (owner's Ice Escape reference shots: every lane is walled
// by a lumpy raised snowbank that casts a soft shadow onto the ice)
/** Where a rock's snow cap starts and is full, by height up the rock (AD7 2026-12-17: only the top holds snow, so from
 * above a rock reads as grey rock, not as a lump of the deadly snow bank). */
export const ROCK_SNOW: [number, number] = [0.91, 0.97]
/** How much noise wobbles the cap's edge (small: one soft-edged cap on top, no white flecks down the sides). */
export const ROCK_SNOW_WOBBLE = 0.08
/** How much snow (0..1) a rock vertex holds (art-director, step 8 fix round 1: one soft-edged cap on the top of the
 *  rock, at most ~35% of it from above, none down the sides): by its height up the rock (`yFrac` 0 bottom .. 1 top,
 *  past ROCK_SNOW), only where the surface faces up (`ny`); `wob` 0..1 is noise for a soft, uneven edge. */
export function rockSnow(ny: number, yFrac: number, wob: number): number {
  return smoothstep(ROCK_SNOW[0], ROCK_SNOW[1], yFrac + ROCK_SNOW_WOBBLE * (wob - 0.5)) * smoothstep(0.45, 0.7, ny)
}
export const ICE_SHAPE: Shape = { drift: 1.4, depth: 1.2, tile: 2, rim: 0.5 }

/**
 * Height (metres) of the ground at a point (in tiles): 0 at the edge of every walkable tile, rising into rolling
 * drifts (higher further from the path, with noise) or dropping under open water. Under walkable tiles it's a little
 * below 0 (the flat tile covers it).
 */
export function heightAt(map: TileMap, x: number, z: number, shape: Shape = ICE_SHAPE): number {
  return heightFrom(surfaceAt(map, x, z), (r) => distanceToWalkable(map, x, z, r), x, z, shape)
}

/**
 * heightAt for many points of one map (a landscape's whole heightfield): the same heights, with the map's walkable
 * tiles looked up once instead of letter by letter for every point (Polar Pickup step 11: the board build blocked the
 * page for seconds).
 */
export function heightSampler(map: TileMap, shape: Shape = ICE_SHAPE): (x: number, z: number) => number {
  const rows = map.length, cols = map[0].length
  const surf: Surface[] = [], walk = new Uint8Array(rows * cols)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const s = surfaceOf(map[r][c])
    surf.push(s)
    walk[r * cols + c] = walkable(s) ? 1 : 0
  }
  const dist = (x: number, z: number, reach: number) => {
    let best = reach * reach
    const c0 = Math.floor(x), r0 = Math.floor(z)
    for (let r = Math.max(0, r0 - reach); r <= Math.min(rows - 1, r0 + reach); r++) {
      const dz = Math.max(r - z, 0, z - (r + 1))
      if (dz * dz >= best) continue
      for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) {
        if (!walk[r * cols + c]) continue
        const dx = Math.max(c - x, 0, x - (c + 1)), d = dx * dx + dz * dz
        if (d < best) best = d
      }
    }
    return Math.sqrt(best)
  }
  return (x, z) => {
    const r = Math.min(rows - 1, Math.max(0, Math.floor(z))), c = Math.min(cols - 1, Math.max(0, Math.floor(x)))
    return heightFrom(surf[r * cols + c], (reach) => dist(x, z, reach), x, z, shape)
  }
}

function heightFrom(s: Surface, distance: (reach: number) => number, x: number, z: number, shape: Shape): number {
  if (walkable(s)) return -0.05
  const d = distance(3)
  if (s === 'water') return -shape.depth * smoothstep(0, 0.7, d)
  const roll = 0.65 + 0.35 * noise2(x * 0.45, z * 0.45) + 0.15 * noise2(x * 1.7, z * 1.7, 2)
  const lip = shape.rim ? shape.rim * smoothstep(0, 0.3, d) * (1 - 0.45 * smoothstep(0.3, 0.9, d)) * (0.7 + 0.3 * noise2(x * 3.1, z * 3.1, 7)) : 0
  return shape.drift * smoothstep(0, 1.3, d) * roll + lip
}

/** Every tile of one surface, as [column, row]. */
export function tilesOf(map: TileMap, s: Surface): [number, number][] {
  const out: [number, number][] = []
  map.forEach((row, r) => [...row].forEach((ch, c) => { if (surfaceOf(ch) === s) out.push([c, r]) }))
  return out
}

/** Walkable tile edges that face open water (the side of an ice floe), as [column, row, dx, dz] (dx, dz: outward). */
export function floeEdges(map: TileMap): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  map.forEach((row, r) => [...row].forEach((ch, c) => {
    if (!walkable(surfaceOf(ch))) return
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = map[r + dz]?.[c + dx]
      if (n !== undefined && surfaceOf(n) === 'water') out.push([c, r, dx, dz])
    }
  }))
  return out
}

export type Landscape = { id: string; name: string; blurb: string; map: TileMap; game?: string }

/** The showcase map: every ice surface the games use, round a frozen lake by the polar sea. */
export const ICE_FIELD: Landscape = {
  id: 'ice-field',
  name: 'Ice field',
  blurb: 'Snow drifts, packed-snow paths, a frozen lake with mirror and fast ice, and the open polar sea with ice floes.',
  game: 'Ice Shenanigans, Polar Pickup',
  map: [
    '####################################',
    '####r####___________#######~~~~~~~~~',
    '###______________________###~~~~~~~~',
    '##__________....._________##~~~~~~~~',
    '##___r____.........._______#~~__~~~~',
    '###______.............______~~__~~~~',
    '####____...............______~~~~~~~',
    '####___.......mmmmm.....______~~~~~~',
    '#####__......mmmmmmm.....____~~~~~~~',
    '#####_.......mmmmmmm......___~~___~~',
    '####__........mmmmm.......___~~___~~',
    '####__....................___~~~~~~~',
    '###___.........ffffffffffff__~~~~~~~',
    '###___.........ffffffffffff__~~~~~~~',
    '###____..................____~~~~~~~',
    '####____................_____#~~~~~~',
    '#####_____............______##~~~~~~',
    '######______________________###~~~~~',
    '#######r_____________________###~~~~',
    '########_____####____________####~~~',
    '#########___######______r___######~~',
    '####################################',
  ],
}

export const LANDSCAPES: Landscape[] = [ICE_FIELD]

/**
 * The Terrain page's catalogue (owner: trees, rocks, ice, snow, one at a time, not whole levels; the page exists for
 * quick looks and feedback). Each piece is a small patch built by the same code as a level: its own tile map, and for
 * trees the spots to plant them on ([x, z, scale] in tiles).
 */
export type Piece = {
  id: string; name: string; group: 'Trees' | 'Rocks' | 'Snow' | 'Ice' | 'Water' | 'Weather' | 'Of Fire and Fang'; blurb: string; map: TileMap
  trees?: [number, number, number][]
  /** Extra scenery to show (none if left out: a piece shows only what it's about). */
  props?: Prop[]
  /** Low drifting fog over it. */
  fog?: boolean
  /** Frozen waves shaping its ice. */
  ripples?: Ripple[]
  /** Of Fire and Fang: built by fangLand (its own ground, trees and light rig, with the Dawn ... Dusk sun clock and Night). */
  fang?: FangKind
  /** Waiting for the owner's review: what to look at (flagged in the list). */
  review?: string
}

/** The Of Fire and Fang pieces (art brief docs/art/of-fire-and-fang.md, step 4a, deliverable 4). */
export type FangKind = 'ground' | 'trees' | 'forest' | 'deadwood' | 'river' | 'palisade' | 'hollow' | 'crypt' | 'deepwood' | 'resources'
/** Art 6.5 / N12 (2026-12-18): the nests widened for two attackers abreast, mouths toward the game camera. */
const NEST_REVIEW: Partial<Record<FangKind, string>> = {
  hollow: 'live round 2: the roofed doorway (owner) reads as a dark cave mouth, its dark floor only on ground the server shades at every sun; the plate under the lip an irregular rock outline',
  crypt: 'art 6.5 round 2 (shade wins): the wall still stands over the 4.3 m breach (2.2 m head room) and the sleeper lies 4.8 m in, 2.3 m past the noon sun; darker inside',
}
const FANG_REVIEW = 'shadows you can hide in (1.4a): step Dawn to Dusk, tree and wall shade must read at every sun angle; then Night'

/** Snow scenery (owner: 'extra snow environment flare'). Rocks come in shapes; positions in tiles, rot in radians. */
export type PropKind = 'log' | 'snowman' | 'rock-round' | 'rock-slab' | 'rock-spire' | 'rock-split' | 'puddle' | 'waterfall'
export type Prop = { kind: PropKind; x: number; z: number; scale: number; rot: number }

/** Rock shapes: stretch of a lumpy sphere (x, y, z) and how lumpy. */
export const ROCK_SHAPES: Record<'round' | 'slab' | 'spire' | 'split', { sx: number; sy: number; sz: number; lumps: number }> = {
  round: { sx: 1, sy: 0.72, sz: 1, lumps: 0.45 },
  slab: { sx: 1.6, sy: 0.38, sz: 1.1, lumps: 0.3 },
  spire: { sx: 0.6, sy: 1.7, sz: 0.55, lumps: 0.55 },
  split: { sx: 1.2, sy: 0.85, sz: 0.8, lumps: 0.7 },
}

/**
 * Where snow scenery goes in a level: fallen logs, snowmen, rocks of every shape and small frozen puddles, deep
 * enough in the drifts (>= `clear` tiles from any path) that they never hide play, spaced apart, deterministic.
 */
export function propSpots(map: TileMap, margin: number, clear = 1.3, seed = 31): Prop[] {
  const out: Prop[] = []
  const rows = map.length, cols = map[0].length
  // no snowmen deep in the drifts: they stand on the banks of the ice (bankSnowmen; owner: infrequent, ~5 a level)
  const kinds: PropKind[] = ['log', 'rock-round', 'rock-slab', 'rock-spire', 'rock-split', 'puddle', 'log', 'rock-slab', 'puddle', 'rock-round']
  for (let z = -margin + 0.5; z < rows + margin; z += 2.3) {
    for (let x = -margin + 0.5; x < cols + margin; x += 2.3) {
      const jx = x + (noise2(x * 1.7, z * 1.3, seed) - 0.5) * 1.6, jz = z + (noise2(x * 1.1, z * 1.9, seed + 1) - 0.5) * 1.6
      if (surfaceAt(map, jx, jz) !== 'drift') continue
      if (distanceToWalkable(map, jx, jz, 3) < clear) continue
      if (noise2(jx * 3.7, jz * 3.3, seed + 2) < 0.62) continue // sparse
      const pick = kinds[Math.floor(noise2(jx * 9.1, jz * 7.3, seed + 3) * kinds.length) % kinds.length]
      out.push({ kind: pick, x: jx, z: jz, scale: 0.8 + 0.4 * noise2(jx * 5, jz * 5, seed + 4), rot: noise2(jx * 6, jz * 4, seed + 5) * Math.PI * 2 })
    }
  }
  return out
}

const ICE_SURFACES: Surface[] = ['ice', 'mirror', 'fast', 'black']

/**
 * Snowmen on the banks of the ice (owner: infrequent, maybe 5 a level): drift right beside ice, spread as far apart as
 * the banks allow (each next one is the bank spot farthest from those already placed). Tile units, like propSpots.
 */
export function bankSnowmen(map: TileMap, n = 5, seed = 41): Prop[] {
  const rows = map.length, cols = map[0]?.length ?? 0
  const spots: [number, number][] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (surfaceOf(map[r][c]) !== 'drift') continue
    const byIce = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => ICE_SURFACES.includes(surfaceOf(map[r + dr]?.[c + dc])))
    if (byIce) spots.push([c + 0.5, r + 0.5])
  }
  if (!spots.length) return []
  const first = spots[Math.floor(noise2(cols * 0.37, rows * 0.71, seed) * spots.length) % spots.length]
  const picked: [number, number][] = [first]
  const d2 = (a: [number, number], b: [number, number]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
  while (picked.length < Math.min(n, spots.length)) {
    let best = spots[0], bestD = -1
    for (const s of spots) {
      const d = Math.min(...picked.map((p) => d2(p, s)))
      if (d > bestD) { bestD = d; best = s }
    }
    picked.push(best)
  }
  return picked.map(([x, z]) => ({ kind: 'snowman' as PropKind, x, z, scale: 0.85, rot: noise2(x * 3, z * 3, seed + 1) * Math.PI * 2 }))
}

const ring = (inner: string, w = 6, h = 5): TileMap => {
  const edge = '#'.repeat(w + 2)
  return [edge, ...Array.from({ length: h }, () => '#' + inner.repeat(w) + '#'), edge]
}

export const PIECES: Piece[] = [
  { id: 'pine', name: 'Snowy pine', group: 'Trees', blurb: 'Spruce-like pines with snow on every whorl, in three sizes.', map: ring('#', 4, 4),
    trees: [[3, 3.2, 1.25], [1.6, 4.4, 0.85], [4.6, 1.8, 0.6]] },
  { id: 'boulder', name: 'Snow-capped boulder', group: 'Rocks', blurb: 'Frozen rock with a cap of snow on its upper faces.', map: ['#######', '#_____#', '#__r__#', '#_____#', '#######'] },
  { id: 'rocks', name: 'Rock shapes', group: 'Rocks', blurb: 'Rounded, slab, spire and split rocks, each with its snow.', map: ring('#', 5, 4),
    props: [{ kind: 'rock-round', x: 2, z: 2.2, scale: 1, rot: 0.3 }, { kind: 'rock-slab', x: 4.6, z: 2.4, scale: 1, rot: 1.2 },
      { kind: 'rock-spire', x: 2.4, z: 4.4, scale: 1, rot: 0 }, { kind: 'rock-split', x: 4.8, z: 4.6, scale: 1, rot: 2 }] },
  { id: 'log', name: 'Fallen log', group: 'Trees', blurb: 'A fallen pine trunk, broken branches and a long cap of snow.', map: ring('#', 4, 4),
    props: [{ kind: 'log', x: 3, z: 3, scale: 1, rot: 0.5 }] },
  { id: 'snowman', name: 'Snowman', group: 'Snow', blurb: 'Three snowballs, coal eyes and buttons, a carrot nose, stick arms and a scarf.', map: ring('#', 3, 3),
    props: [{ kind: 'snowman', x: 2.5, z: 2.5, scale: 1, rot: 0.4 }] },
  { id: 'puddle', name: 'Frozen puddles', group: 'Ice', blurb: 'Small puddles of ice in the snow.', map: ring('#', 4, 3),
    props: [{ kind: 'puddle', x: 2, z: 2, scale: 1, rot: 0 }, { kind: 'puddle', x: 3.9, z: 2.9, scale: 0.7, rot: 1 }, { kind: 'puddle', x: 2.6, z: 3.8, scale: 0.5, rot: 2 }] },
  { id: 'waterfall', name: 'Frozen waterfall', group: 'Ice', blurb: 'A cascade frozen solid down a rock face, icicles along the lip and an iced-over pool.', map: ring('#', 5, 5),
    props: [{ kind: 'waterfall', x: 3.5, z: 3.2, scale: 1, rot: 0 }] },
  { id: 'fog', name: 'Fog', group: 'Weather', blurb: 'Low fog drifting through a snowy wood.', map: ring('#', 6, 5), fog: true,
    trees: [[2, 2, 1.1], [5.5, 2.6, 0.9], [3.6, 5.3, 1.2], [6.6, 5.6, 0.8]], props: [{ kind: 'log', x: 4.4, z: 3.8, scale: 1, rot: 2.2 }] },
  { id: 'drift', name: 'Snow drift', group: 'Snow', blurb: 'Deep powder that rises in soft drifts; fall in and you faceplant.', map: ring('#', 6, 5) },
  { id: 'packed', name: 'Packed snow', group: 'Snow', blurb: 'Trodden snow: solid footing, you can stop.', map: ring('_') },
  { id: 'ice', name: 'Lake ice', group: 'Ice', blurb: 'Clear ice with cracks and trapped bubbles; you slide.', map: ring('.') },
  { id: 'mirror', name: 'Mirror ice', group: 'Ice', blurb: 'Violet-tinted ice: steering is reversed.', map: ring('m') },
  { id: 'black', name: 'Black ice', group: 'Ice', blurb: 'Clear, glassy ice over dark water: nothing to grip, so no steering at all, even with skates.', map: ring('u') },
  { id: 'milestone', name: 'Milestone', group: 'Snow', blurb: 'Brick paving: reach it and your team regroups here; it becomes your respawn point.', map: ring('M', 4, 3) },
  { id: 'brick-path', name: 'Brick path', group: 'Snow', blurb: 'A walking path of frosted bricks: no sliding.', map: ['#########', '#bbbbbbb#', '#bbbbbbb#', '#########'] },
  { id: 'grass-path', name: 'Grass path', group: 'Snow', blurb: 'A thawed walking path of grass between the drifts.', map: ['#########', '#ggggggg#', '#ggggggg#', '#########'] },
  { id: 'festive-path', name: 'Festive snowy path', group: 'Snow', blurb: 'Trodden snow strewn with ornaments: a walking path.', map: ['#########', '#jjjjjjj#', '#jjjjjjj#', '#########'] },
  { id: 'ripples', name: 'Rippling ice', group: 'Ice', blurb: 'The ice itself is shaped in frozen rings round an epicenter (never the snow): harder to read, same steering.', map: ring('.', 9, 7),
    ripples: [{ x: 5, z: 4.5, amp: 0.35, freq: 0.6, reach: 5 }] },
  { id: 'fast', name: 'Fast ice', group: 'Ice', blurb: 'Polished blue ice with speed streaks: you slide faster.', map: ring('f') },
  { id: 'sea', name: 'Polar sea with floes', group: 'Water', blurb: 'Open water with ice floes you can stand on.',
    map: ['########', '#~~~~~~#', '#~..~~~#', '#~..~.~#', '#~~~~.~#', '#~~~~~~#', '########'] },
  ...([
    ['ground', 'Ground', 'Three grounds side by side: the meadow (grass and leaf litter), the forest floor under the trees (fallen oak and birch leaves) and the muddy river bank / trail.'],
    ['trees', 'Spruce, oak and birch', 'Each tree near (as you see it up close) with its far version beside it (what the game draws past 60 m).'],
    ['forest', 'Forest patch', 'About twenty spruces, oaks and birches on the forest floor, ferns between them. Zoom out: trees past 60 m switch to their far version.'],
    ['deadwood', 'Fallen trunk, stumps, rocks, ferns', 'A fallen spruce, stumps, mossy rocks, bushes and bracken.'],
    ['river', 'River bend', 'A cold dark river bending past muddy banks, the water flowing.'],
    ['palisade', 'Palisade with torch', 'Three 4 m wall segments of sharpened logs (3 m high), braces and a walkway plank inside, and a torch on a post: lit from Dusk.'],
    ['hollow', 'Nest: the Hollow', 'A cave mouth under a rock shelf, in the shade of spruces: where a vampire sleeps out the day.'],
    ['crypt', 'Nest: the Crypt', 'A ruined stone crypt with a broken roof and steps down to its broken-out front wall.'],
    ['deepwood', 'Nest: the Deep Wood', 'A root hollow under a fallen giant tree, deep in the wood.'],
    ['resources', 'Resource spots', 'What the village gathers: water at the pond edge, a berry bush, a felling stand (log pile, stumps, axe in the block) and a quarry face with loose stones.'],
  ] as const).map(([fang, name, blurb]): Piece => ({ id: `fang-${fang}`, name, group: 'Of Fire and Fang', blurb, map: ['#'], fang, review: NEST_REVIEW[fang] ?? FANG_REVIEW })),
]

/** What each surface is, for the page's key and the games' rules. */
export const SURFACE_NOTES: Record<Surface, string> = {
  drift: 'Snow drift: deep powder; fall in and you faceplant',
  water: 'Open water: the polar sea between the floes',
  ice: 'Ice: you slide and can only change where you face',
  mirror: 'Mirror ice: steering is reversed (skates to steer)',
  fast: 'Fast ice: polished, you slide faster (skates to steer)',
  black: 'Black ice: glassy and clear; no steering at all, even with skates',
  packed: 'Packed snow: solid footing, you can stop',
  bricks: 'Brick paving: a walking path (with a stone post: a milestone, where your team regroups and respawns)',
  grass: 'Grass path: a thawed patch, walk it (no sliding)',
  festive: 'Festive snowy path: trodden snow under string lights, walk it (no sliding)',
  rock: 'Boulder: frozen rock under a cap of snow',
}

/**
 * Where snowy pines stand: deep in the drifts (at least `clear` tiles from any path, so they never block the view
 * of play), in clumps (noise), never on water, including the landscape beyond the map's edge: a dense forest along
 * the edge, thinner (sparser clumps) more than BUFFER_EDGE tiles out, where a hero in a corner sees half a screen of
 * it (a full forest there cost Polar Pickup L1 ~12 fps of GPU, step 11). [x, z, scale] in tiles.
 */
export const BUFFER_EDGE = 6

export function treeSpots(map: TileMap, margin: number, clear = 1.6, seed = 3): [number, number, number][] {
  const out: [number, number, number][] = []
  const rows = map.length, cols = map[0].length
  for (let z = -margin; z < rows + margin; z += 0.9) {
    for (let x = -margin; x < cols + margin; x += 0.9) {
      const jx = x + (noise2(x * 3.1, z * 3.1, seed) - 0.5) * 0.8, jz = z + (noise2(x * 2.7, z * 2.9, seed + 1) - 0.5) * 0.8
      if (surfaceAt(map, jx, jz) !== 'drift') continue
      if (distanceToWalkable(map, jx, jz, 3) < clear) continue
      const inside = jx >= 0 && jz >= 0 && jx < cols && jz < rows
      const clump = noise2(jx * 0.28, jz * 0.28, seed + 2)
      const past = Math.max(-jx, -jz, jx - cols, jz - rows) // tiles past the map's edge
      if (clump < (inside ? 0.52 : past < BUFFER_EDGE ? 0.42 : 0.62)) continue
      out.push([jx, jz, 0.75 + 0.5 * noise2(jx * 5, jz * 5, seed + 3)])
    }
  }
  return out
}

/**
 * How much of a surface covers each texel of a map drawn `res` texels per tile, 0..1, with natural edges: the tile
 * mask is blurred (so square corners round off) and wobbled by noise, then sharpened again. A straight edge between
 * tiles stays where it is (the 0.5 contour), so play still matches the tiles. Rows top to bottom, `cols*res` wide.
 */
export function surfaceMask(map: TileMap, surfaces: Surface[], res = 8, seed = 7): Float32Array {
  const cols = map[0].length, W = cols * res, H = map.length * res
  const inside = map.map((row) => Array.from({ length: cols }, (_, c) => (surfaces.includes(surfaceOf(row[c])) ? 1 : 0)))
  let a: Float32Array = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = inside[Math.floor(y / res)][Math.floor(x / res)]
  const r = Math.max(1, Math.round(res * 0.35)), n = 2 * r + 1
  // a box blur along x (dx) or z, edges clamped: a running sum, so it costs the same for any radius
  const blur = (src: Float32Array, dx: number, _dy: number) => {
    const out = new Float32Array(W * H)
    const len = dx ? W : H, lines = dx ? H : W, step = dx ? 1 : W, line = dx ? W : 1
    for (let l = 0; l < lines; l++) {
      const o = l * line
      const at = (i: number) => src[o + Math.min(len - 1, Math.max(0, i)) * step]
      let s = 0
      for (let k = -r; k <= r; k++) s += at(k)
      for (let i = 0; i < len; i++) {
        out[o + i * step] = s / n
        s += at(i + r + 1) - at(i - r)
      }
    }
    return out
  }
  a = blur(blur(blur(blur(a, 1, 0), 0, 1), 1, 0), 0, 1)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wob = (noise2(x / res * 1.3, y / res * 1.3, seed) - 0.5) * 0.22
    a[y * W + x] = smoothstep(0.32, 0.68, a[y * W + x] + wob)
  }
  return a
}

/**
 * The orbit camera for a catalogue piece of small props (a snowman, a log): aim at the middle of the props' box
 * (a snowman stands on a drift, well above the ground the map sits at) and stand back far enough to see it all.
 */
export function framePropPiece(min: [number, number, number], max: [number, number, number]): { target: [number, number, number]; camera: [number, number, number] } {
  const target = [0, 1, 2].map((i) => (min[i] + max[i]) / 2) as [number, number, number]
  const span = Math.max(1.5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]))
  const dir = [-0.4, 0.45, 1], len = Math.hypot(...dir)
  const dist = span * 2.2 // 40° field of view: the props fill about half the height
  const camera = [0, 1, 2].map((i) => target[i] + (dir[i] / len) * dist) as [number, number, number]
  return { target, camera }
}
