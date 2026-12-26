// Of Fire and Fang: the short pieces that close the openings between neighbouring walls (brief
// docs/art/of-fire-and-fang-plans.md section 1, cto TP-R4), so a wall reads as one unbroken line. Looks only: the server
// already lets nobody through there (whole 2 m cells), and a join is drawn only where that is so. Three shapes:
//   corner - a wall or gate ends against a wall's side: its own row runs on to it (0.7 m between the server's boxes);
//   step   - two parallel pieces one row (2 m) apart, overlapping by exactly one cell: a cross wall between them;
//   return - a wall ends against a gate's side: it turns inside its own cell and meets the gate's nearer post.
// Between two gates there is none: humans walk from one gate's cell into the other's. Nor at a cell's tip.
//
// Join frame: +x runs from the owning piece to its neighbour, +y up; origin on the owner's middle line.
// Shared copy: arcade-frontend/src/art/fangJoins.ts (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'
import { Builder, CUT, FRESH_BARK, FRESH_STONE, disc, partsTris, type FangState, type FangTier, type Parts } from './fangBuildings'
import { limb } from './fangTrees'
import { noise2 } from './terrainLogic'

/** A wall or gate as this viewer knows it, in scene metres (x, z its middle), `f` its facing in quarter turns (yaw). */
export interface JoinPiece { id: number; kind: 'wall' | 'gate'; tier: FangTier; state: FangState; x: number; z: number; f: number; /** solid: the server blocks its cells */ solid: boolean; /** height scale of a piece still rising */ sy?: number }
export type JoinForm = 'corner' | 'step' | 'return'
/** What a run ends on: a log row's middle line, or a flat face (stone, a gate's post or pier), at `at` metres. */
type End = { on: 'logs' | 'face'; at: number }
/** Everything a join's shape depends on (its cache key), nothing about where it stands. */
export interface JoinLook { form: JoinForm; tier: FangTier; state: 'site2' | 'built' | 'battered' | 'damaged'; v: number; /** site2: its height */ top: number; /** the row's middle line, across */ z0: number; /** the rails' side */ rail: 1 | -1; from: End; to: End; /** at a gate's end: narrow */ thin: boolean; /** return: the side the post is on */ q: 1 | -1 }
export interface Join { /** the owning piece */ id: number; /** unique per owner */ slot: string; look: JoinLook; key: string; x: number; z: number; yaw: number; sy: number; /** the neighbour */ to: number }

/** Triangle limits (TP-R4): a corner, and the longer shapes. */
export const JOIN_TRIS = { corner: 70, step: 110, return: 110 } as const
/** Log orders per look (TP-R4: at most 4). */
export const JOIN_ORDERS = 4
/** From a gate's middle to where a join may stand in its cells, and how far it may reach in from the gate's end. */
export const GATE_END_AT = 1.78, GATE_END_M = 0.45
const CELL = 2, ROW = -0.12
const POST = { wood: 0.2, stone: 0.3 } as const // a gate's post or pier, from its middle line

const DIR: [number, number][] = [[1, 0], [0, -1], [-1, 0], [0, 1]] // local +x of yaw f x 90 deg, in (x, z)
const quarter = (f: number) => ((Math.round(f) % 4) + 4) % 4
const at = (x: number, z: number) => `${Math.round(x * 4)},${Math.round(z * 4)}`
/** How high a half-built wall stands: its logs cut at 1.54 m; the stone one's courses stand, its coping is to come. */
const siteTop = (p: JoinPiece) => (p.state !== 'site2' ? Infinity : p.tier === 'stone' ? 2.645 : 1.54)
const ORDER = ['built', 'battered', 'damaged']

/** The joins of `pieces` (only walls and gates; others are ignored by not being passed). One pass over a cell map. */
export function findJoins(pieces: readonly JoinPiece[]): Join[] {
  const cells = new Map<string, JoinPiece>(), out: Join[] = []
  const live = pieces.filter((p) => p.solid && p.state !== 'site1' && p.state !== 'rubble')
  for (const p of live) for (const s of [1, -1]) { const u = DIR[quarter(p.f)]; cells.set(at(p.x + s * u[0], p.z + s * u[1]), p) }
  const add = (p: JoinPiece, n: JoinPiece, slot: string, form: JoinForm, yaw: number, off: [number, number], o: { z0: number; rail: 1 | -1; from: End; to: End; thin?: boolean; q?: 1 | -1 }) => {
    const site = p.state === 'site2' || n.state === 'site2'
    const state = site ? 'site2' : ORDER[Math.max(ORDER.indexOf(p.state), ORDER.indexOf(n.state))] as JoinLook['state']
    const look: JoinLook = { form, tier: p.tier, state, v: Math.abs(p.id * 7 + slot.charCodeAt(1) * 5 + slot.charCodeAt(2)) % JOIN_ORDERS, top: site ? Math.min(siteTop(p), siteTop(n)) : 0, z0: o.z0, rail: o.rail, from: o.from, to: o.to, thin: !!o.thin, q: o.q ?? 1 }
    out.push({ id: p.id, slot, look, key: joinKey(look), x: p.x + off[0], z: p.z + off[1], yaw: ((quarter(yaw)) * Math.PI) / 2, sy: Math.min(p.sy ?? 1, n.sy ?? 1), to: n.id })
  }
  /** Where a run toward `n` ends: `toward` its crossing middle line at `mid` m, along unit (dx, dz). */
  const end = (n: JoinPiece, mid: number, dx: number, dz: number, sign: 1 | -1): End => {
    const w = DIR[quarter(n.f - 1)] // its local +z
    if (n.kind === 'gate') return { on: 'face', at: mid - sign * POST[n.tier] }
    return n.tier === 'stone' ? { on: 'face', at: mid - sign * 0.3 } : { on: 'logs', at: mid + ROW * (w[0] * dx + w[1] * dz) + (n.state === 'damaged' ? sign * 0.05 : 0) } // deeper where logs may be missing
  }
  for (const p of live) {
    const f = quarter(p.f), u = DIR[f], w = DIR[quarter(f - 1)], gate = p.kind === 'gate'
    for (const s of [1, -1] as const) {
      const dx = s * u[0], dz = s * u[1]
      // straight past this end: something standing crosswise there
      const n = cells.get(at(p.x + 3 * dx, p.z + 3 * dz))
      if (n && n !== p && (quarter(n.f) - f) % 2 !== 0 && !(gate && n.kind === 'gate')) {
        const jf = s > 0 ? f : f + 2, z = DIR[quarter(jf - 1)]
        const from: End = { on: 'face', at: 2 }, z0 = gate || p.tier === 'stone' ? 0 : ROW * s
        if (n.kind === 'gate') { // to its nearer post
          const px = p.x + 3 * dx - n.x, pz = p.z + 3 * dz - n.z
          const q = px * z[0] + pz * z[1] > 0 ? 1 : -1
          add(p, n, s > 0 ? 'je0' : 'je1', 'return', jf, [0, 0], { z0, rail: (-q) as 1 | -1, from, to: end(n, 3, dx, dz, 1), thin: true, q })
        } else add(p, n, s > 0 ? 'je0' : 'je1', 'corner', jf, [0, 0], { z0, rail: s, from, to: end(n, 3, dx, dz, 1) })
      }
      // beside this end cell, one row over: a parallel piece that overlaps by just this cell
      for (const e of [1, -1] as const) {
        const ex = e * w[0], ez = e * w[1]
        const m = cells.get(at(p.x + dx + CELL * ex, p.z + dz + CELL * ez))
        if (!m || m === p || m.id < p.id || (quarter(m.f) - f) % 2 !== 0 || (gate && m.kind === 'gate')) continue
        if (Math.abs((m.x - p.x) * dx + (m.z - p.z) * dz - 2) > 0.1) continue // side by side: a double wall
        const along = gate ? GATE_END_AT : m.kind === 'gate' ? 2 - GATE_END_AT : 1
        const jf = e > 0 ? f - 1 : f + 1, z = DIR[quarter(jf - 1)]
        const mid = m.kind === 'gate' ? 1 : -1 // rails toward the gate's middle
        const rail = (dx * z[0] + dz * z[1]) * mid > 0 ? 1 : -1
        add(p, m, `js${s > 0 ? 0 : 2}${e > 0 ? 0 : 1}`, 'step', jf, [dx * along, dz * along], { z0: 0, rail, from: end(p, 0, ex, ez, -1), to: end(m, CELL, ex, ez, 1), thin: gate || m.kind === 'gate' })
      }
    }
  }
  return out
}

export const joinKey = (l: JoinLook) => `${l.form}:${l.tier}:${l.state}:${l.v}:${l.top}:${l.z0.toFixed(2)}:${l.rail}:${l.from.on}${l.from.at.toFixed(2)}:${l.to.on}${l.to.at.toFixed(2)}:${l.thin ? 1 : 0}:${l.q}`

// ----------------------------------------------------------------------------------------------------------- shapes
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
/** One upright of a join: `sides` corners, one of them pointing along the run (so neighbours touch), whole (a cut tip),
 *  sawn flat at a site's height or snapped off pale at `snap`. */
function log(b: Builder, x: number, z: number, r: number, top: number, sides: number, turn: number, how: 'whole' | 'site' | 'snap', seed: number) {
  const neck = how === 'site' ? top : how === 'snap' ? top : top - 0.32
  const part = (2 * Math.PI) / sides, a = Math.PI / 2 + turn // the same corners, turned as little as can be: the bark's plain side shows, as on the walls
  const spin = (g: THREE.BufferGeometry) => g.rotateY(a - Math.round(a / part) * part).translate(x, 0, z)
  b.add('bark', spin(limb(v3(0, -0.3, 0), v3(0, neck, 0), r, r, sides, 2.0)))
  if (how === 'site') { b.add('bark', spin(disc(v3(0, neck, 0), v3(0, 1, 0), r, sides)), CUT); return }
  const h = how === 'snap' ? 0.2 : 0.32, g = new THREE.ConeGeometry(r, h, sides, 1, true).translate(0, h / 2, 0)
  if (how === 'snap') { // splintered: the point thrown to one side
    const p = g.attributes.position as THREE.BufferAttribute, k = noise2(seed * 1.9, 4, 31) - 0.5
    for (let i = 0; i < p.count; i++) if (p.getY(i) > h * 0.9) p.setXYZ(i, r * 0.6 * Math.sign(k), h, r * k)
    g.computeVertexNormals()
  }
  b.add('bark', spin(g.translate(0, neck, 0)), how === 'snap' ? FRESH_BARK : CUT)
}

/** `n` log middles from a to c, evenly. */
const spread = (a: number, c: number, n: number) => [...Array(n).keys()].map((i) => (n === 1 ? c : a + ((c - a) * i) / (n - 1)))

const FROM = 1.785 // the middle of a wall's own last log, less the hair its corners stand off
function woodJoin(b: Builder, l: JoinLook) {
  const spots: { x: number; z: number; turn: number }[] = [], five = l.form !== 'corner', sides = five ? 5 : 6
  const wide = five ? 1.809 : 2 // how much of 2r a log covers along the run
  let r = 0.165, rail: [number, number]
  /** The middle of the last log against end `e` (its point reaches in), and of the first (its flat side does). */
  const last = (e: End) => (e.on === 'logs' ? e.at - r - (five ? 0.045 : 0.06) : e.at - r + 0.03)
  const first = (e: End) => (e.on === 'logs' ? e.at + r * 0.809 + 0.045 : e.at + r * 0.809 - 0.03)
  if (l.form === 'corner') {
    for (let k = 0; k < 3; k++) r = Math.min(0.2, Math.max(0.15, (last(l.to) - FROM) / 6 + 0.003))
    const p = (last(l.to) - FROM) / 3
    spread(FROM + p, last(l.to), 3).forEach((x) => spots.push({ x, z: l.z0, turn: 0 }))
    rail = [1.98, last(l.to) + 0.1]
  } else if (l.form === 'step') {
    let n = 5
    for (let k = 0; k < 4; k++) {
      const len = last(l.to) - first(l.from)
      n = Math.min(6, Math.max(5, Math.ceil(len / 0.335) + 1))
      r = Math.min(0.21, Math.max(0.15, (len / (n - 1) + 0.005) / wide))
    }
    if (l.thin) r = Math.min(r, 0.195)
    spread(first(l.from), last(l.to), n).forEach((x) => spots.push({ x, z: l.z0, turn: 0 }))
    rail = [first(l.from) - 0.1, last(l.to) + 0.1]
  } else { // out along its own last log, then on to the post
    r = 0.175
    const xr = GATE_END_AT, zr = l.q * GATE_END_AT_Z
    const n1 = 3, step = Math.abs(zr - l.z0) / n1
    for (let i = 1; i <= n1; i++) spots.push({ x: xr, z: l.z0 + l.q * step * i, turn: -l.q * Math.PI / 2 })
    const n2 = 3, end = last(l.to)
    for (let i = 1; i <= n2; i++) spots.push({ x: xr + ((end - xr) * i) / n2, z: zr, turn: 0 })
    rail = [xr, end + 0.1]
  }
  const rz = l.form === 'return' ? l.q * GATE_END_AT_Z : l.z0
  // which log goes: never the same one in every join
  const hit = (l.v + (l.form === 'corner' ? 0 : 1)) % (spots.length - 1) + (l.form === 'corner' ? 0 : 1)
  spots.forEach((s, i) => {
    const n = noise2(i * 2.3 + l.v * 5.1, 7, 22), top = 2.98 + 0.12 * n
    if (l.state === 'site2') log(b, s.x, s.z, r, l.top, sides, s.turn, 'site', i)
    else if (i === hit && l.state === 'battered') log(b, s.x, s.z, r, top - 0.8, sides, s.turn, 'snap', i + l.v)
    else if (i === hit && l.state === 'damaged') log(b, s.x, s.z, r, 1.5 + 0.2 * noise2(l.v * 3.3, 2, 9), sides, s.turn, 'snap', i + l.v)
    else log(b, s.x, s.z, r, top, sides, s.turn, 'whole', i)
  })
  const rr = l.thin ? 0.045 : 0.065, off = rz + l.rail * (l.thin ? 0.175 : 0.25), rs = five ? 3 : 4
  const bar = (y: number, x0: number, x1: number, y1 = y) => b.log(v3(x0, y, off), v3(x1, y1, off), rr, rs)
  bar(0.85, rail[0], rail[1])
  if (l.state === 'damaged') { const m = rail[0] + (rail[1] - rail[0]) * 0.45; bar(2.05, rail[0], m, 1.93) }
  else if (l.state !== 'site2') bar(2.05, rail[0], rail[1])
}
/** Across: from the wall's middle line to the post's, as far out as the gate's end allows. */
const GATE_END_AT_Z = GATE_END_AT - 1

function stoneJoin(b: Builder, l: JoinLook) {
  const T = l.thin ? { plinth: 0.41, wall: 0.39, cope: 0.43 } : { plinth: 0.63, wall: 0.59, cope: 0.65 }
  const x0 = l.from.on === 'logs' ? l.from.at + 0.02 : l.from.at - 0.02, x1 = l.to.on === 'logs' ? l.to.at - 0.02 : l.to.at + 0.03
  type Leg = { a: number; c: number; z: number; along: 'x' | 'z'; low: number }
  const legs: Leg[] = l.form === 'return'
    ? [{ a: 0.28, c: GATE_END_AT_Z + T.wall / 2, z: GATE_END_AT, along: 'z', low: 0 }, { a: GATE_END_AT + T.wall / 2 - 0.01, c: x1, z: l.q * GATE_END_AT_Z, along: 'x', low: 0.004 }]
    : [{ a: x0, c: x1, z: l.z0, along: 'x', low: 0 }]
  legs.forEach((g, i) => {
    // `low`: a hair under the wall's own tops and inside its faces, so nothing flickers where they run into each other
    const block = (a: number, c: number, y0: number, y1: number, t: number, o: { tint?: [number, number, number]; side?: number } = {}) => {
      const m = (a + c) / 2, len = c - a, y = (y0 + y1) / 2, h = y1 - y0
      if (g.along === 'x') b.box('stone', [m, y, g.z + (o.side ?? 0)], [len, h, t], { texM: 2.2, tint: o.tint })
      else b.box('stone', [g.z + (o.side ?? 0), y, l.q * m], [t, h, len], { texM: 2.2, tint: o.tint, grain: 'z' })
    }
    const COPE: [number, number, number] = [1.08, 1.08, 1.08], n = g.low, ends = l.form === 'return' && i === 0 ? 0.02 : 0
    block(g.a, g.c + ends / 2, -0.1, 0.395 - n, T.plinth)
    if (l.state === 'site2') { block(g.a, g.c, 0.39, l.top - n, T.wall); return }
    if (l.state === 'damaged') {
      const flip = l.v % 2 === 1 && l.form !== 'return', m = g.a + (g.c - g.a) * 0.5, last = i === legs.length - 1
      if (!last) { block(g.a, g.c, 0.39, 2.3, T.wall); return }
      block(g.a, g.c, 0.39, 1.95, T.wall)
      const [s, e] = flip ? [m, g.c] : [g.a, m]
      block(s, e, 1.94, 2.33, T.wall)
      const [s2, e2] = flip ? [g.a, m - 0.03] : [m + 0.03, g.c]
      block(s2 + 0.02, e2 - 0.02, 1.9, 1.99, T.wall - 0.05, { tint: FRESH_STONE })
      if (l.form !== 'return') block(s + 0.02, e - 0.02, 2.28, 2.37, T.wall - 0.05, { tint: FRESH_STONE })
      return
    }
    block(g.a, g.c, 0.39, 2.65 - n, T.wall)
    if (l.state === 'battered' && i === legs.length - 1) { // one corner of the coping broken off, pale underneath
      const m = g.a + (g.c - g.a) * (0.38 + 0.06 * l.v), side = -l.rail * T.cope * 0.27
      block(g.a, m, 2.64 - n, 2.795 - n, T.cope, { tint: COPE })
      block(m - 0.01, g.c, 2.64 - n, 2.785 - n, T.cope * 0.46, { tint: COPE, side })
      block(m, g.c, 2.6, 2.69 - n, T.wall - 0.02, { tint: FRESH_STONE })
    } else block(g.a, g.c + ends, 2.64 - n, 2.795 - n, T.cope, { tint: COPE })
    if (l.form === 'step') block((g.a + g.c) / 2 - 0.4, (g.a + g.c) / 2 + 0.4, 2.78, 3.08, l.thin ? 0.33 : 0.52)
  })
}

const cache = new Map<string, Parts>()
/** A look's geometry (bark or stone only, in the join frame), made once. */
export function joinParts(l: JoinLook, key = joinKey(l)): Parts {
  let p = cache.get(key)
  if (!p) {
    const b = new Builder()
    if (l.tier === 'stone') stoneJoin(b, l)
    else woodJoin(b, l)
    p = b.geo()
    cache.set(key, p)
  }
  return p
}
export const joinTris = (l: JoinLook) => partsTris(joinParts(l))
/** How many looks are held (tests). */
export const joinShapes = () => cache.size
/** The join's matrix at ground height `y`. */
export function joinMatrix(j: Pick<Join, 'x' | 'z' | 'yaw' | 'sy'>, y = 0, into = new THREE.Matrix4()): THREE.Matrix4 {
  return into.makeRotationY(j.yaw).scale(new THREE.Vector3(1, j.sy, 1)).setPosition(j.x, y, j.z)
}
