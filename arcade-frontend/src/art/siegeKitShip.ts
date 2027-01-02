// Nexin Siege: the dropship everybody starts on and comes back to (docs/art/nexin-siege.md "The dropship"), as plain
// triangles in the base kit's own materials. A troop hold cut open from above, on a small map of its own: walls, floor and
// crates are the kit's, from cells; ours are the pit, the hull, benches, weapon racks, lockers, ammo cages and nets.
// Nobody's place: no blue, no orange, nothing lit but the pit. No three.js: siegeArtShip.ts draws it.
import { COVER_H, PAINT, WALL_H, box, buildBase, hex, mul, newKit, quad, rnd, rod, type Kit, type Plan, type Prop, type RGB, type V3 } from './siegeKitGeometry'

/** the ship's map is this many cells square; past its walls there is nothing to stand on */
export const SHIP_SIZE = 60
/** the deck inside the walls: x, z, width, depth */
export const DECK = [12, 21, 36, 18] as const
/** the pit: its middle, the radius you fall in at, and its rim's outer edge. Its cells are open ground */
export const PIT = { x: 30, z: 30, r: 3, rim: 3.5 } as const
/** m under the deck: where the light lies at the wall and in the middle, and how deep the shaft goes */
export const LIGHT_AT = [1.15, 0.8] as const, SHAFT = 1.5
/** where people come out: both ends, clear of the pit: x, z */
export const ARRIVE: readonly (readonly [number, number])[] = [15.5, 17.5, 19.5, 40.5, 42.5, 44.5].flatMap((x) => [25.5, 27.5, 33, 35].map((z) => [x, z] as const))

const S = (h: string) => hex(h, 0.61)
const BONE = S('#c9c2b0'), OCHRE = S('#9a7430'), IRON = S('#3a3f42'), HULL = S('#474b4b'), HULL2 = S('#504a42'), CANVAS = S('#5f5c4c'), STRAP = S('#2b2c2a'), GUN = S('#2c2f31'), VEST = S('#6f6a58'), NET = S('#8c8468')

// ---- what stands where. Solid: x, z, width, depth in cells from the deck's corner, all low cover against walls or free 3 m all round
type Kind = 'bench' | 'arms' | 'locker' | 'cage' | 'net' | 'trestle' | 'stands' | 'chest'
export const FITTED: readonly (readonly [Kind, number, number, number, number])[] = [
  ['cage', 0, 0, 2, 2], ['arms', 3, 0, 6, 1], ['bench', 10, 0, 5, 1], ['bench', 21, 0, 5, 1], ['locker', 27, 0, 8, 1],
  ['net', 0, 5, 2, 2], ['cage', 0, 11, 2, 2], ['trestle', 4, 8, 3, 1],
  ['stands', 29, 8, 3, 1], ['chest', 35, 4, 1, 2], ['net', 34, 11, 2, 2], ['chest', 35, 7, 1, 2],
  ['bench', 7, 17, 6, 1], ['bench', 23, 17, 6, 1],
]
const PROPS: readonly Prop[] = [{ kind: 'rack', x: 1, z: 18 }, { kind: 'crates', x: 5, z: 18 }, { kind: 'tanks', x: 32, z: 17 }, { kind: 'crate', x: 36, z: 18 }, { kind: 'crate', x: 15, z: 18 }, { kind: 'crates', x: 21, z: 18 }]
const SOLID: readonly (readonly [number, number, number, number])[] = [[0, 17, 3, 1], [4, 17, 2, 1], [31, 16, 2, 2], [35, 17, 1, 1], [14, 17, 1, 1], [20, 17, 2, 1], ...FITTED.map(([, x, z, w, d]) => [x, z, w, d] as const)]

/** The hold in the kit's letters, its walls round it: the plan's corner is one cell outside the deck's. */
export const SHIP_PLAN: Plan = Array.from({ length: DECK[3] + 2 }, (_, z) => Array.from({ length: DECK[2] + 2 }, (_, x) => {
  if (!x || !z || x === DECK[2] + 1 || z === DECK[3] + 1) return '#'
  const a = x - 1, b = z - 1
  if (Math.abs(a + 0.5 - DECK[2] / 2) < 4 && Math.abs(b + 0.5 - DECK[3] / 2) < 4) return ' ' // the collar round the pit
  if (SOLID.some(([i, j, w, d]) => a >= i && b >= j && a < i + w && b < j + d)) return 'o'
  return a < 9 ? ',' : a > 26 ? ';' : '.'
}).join(''))
/** can somebody stand in this cell of the ship's map? */
export const standable = (x: number, z: number): boolean => { const c = SHIP_PLAN[Math.floor(z) - DECK[1] + 1]?.[Math.floor(x) - DECK[0] + 1]; return !!c && c !== '#' && c !== 'o' }

const ring = (r: number, q: number, y: number): V3 => [PIT.x + Math.cos(q) * r, y, PIT.z + Math.sin(q) * r]
/** worn paint or steel along a line on the deck, `w` wide, in pieces of half a metre with gaps */
function line(kit: Kit, x0: number, z0: number, x1: number, z1: number, w: number, c: RGB, seed: number, y = 0.012, gaps = 0.14): void {
  const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 0.4)), ux = (x1 - x0) / l, uz = (z1 - z0) / l
  for (let i = 0; i < n; i++) {
    if (rnd(i, seed, 71) < gaps) continue
    const a = (i / n) * l, b = a + (l / n) * (rnd(i, seed, 72) < 0.2 ? 0.6 : 1), h = (w / 2) * (0.8 + 0.2 * rnd(i, seed, 73)), k = mul(c, 0.5 + 0.34 * rnd(i, seed, 74)), P = (t: number, s: number): V3 => [x0 + ux * t - uz * s, y, z0 + uz * t + ux * s]
    quad(kit, 'steel', P(a, h), P(b, h), P(b, -h), P(a, -h), k)
  }
}

function pit(kit: Kit): void {
  const n = 64, { x: cx, z: cz, r, rim } = PIT
  // the collar: one heavy plate 8 m square with a round hole, in sixteen worn segments
  for (let i = 0; i < n; i++) {
    const q = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2, out = (a: number): V3 => { const k = 4 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); return [cx + Math.cos(a) * k, 0, cz + Math.sin(a) * k] }
    const c = mul(IRON, 0.8 + 0.24 * rnd(i >> 2, 5) - (rnd(i, 15) < 0.22 ? 0.16 : 0)), g = mul(c, rnd(i, 16) < 0.3 ? 0.7 : 1.05); // soot runs out from the rim
    quad(kit, 'steel', ring(rim - 0.05, q, 0), ring(rim - 0.05, e, 0), out(e), out(q), g, g, c, c)
    if (i % 4 === 0) { const a = ring(rim, q - 0.005, 0.004), b = out(q - 0.003), d = out(q + 0.003), f = ring(rim, q + 0.005, 0.004); quad(kit, 'steel', [b[0], 0.004, b[2]], [d[0], 0.004, d[2]], f, [a[0], 0.004, a[2]], mul(IRON, 0.35)) }
    // a broken ring of bone-white blocks: here you step in
    if (i % 4 < 3 && rnd(i, 77) > 0.2) { const w = mul(BONE, 0.24 + 0.24 * rnd(i, 78)); quad(kit, 'steel', ring(3.72, q, 0.008), ring(3.72, e, 0.008), ring(3.9, e, 0.008), ring(3.9, q, 0.008), w) }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) { line(kit, cx + a * 4, cz - 4, cx + a * 4, cz + 4, 0.06, mul(IRON, 0.5), a + 3, 0.006, 0); line(kit, cx - 4, cz + b * 4, cx + 4, cz + b * 4, 0.06, mul(IRON, 0.5), b + 7, 0.006, 0); for (let i = 0; i < 3; i++) rod(kit, [cx + a * (3.75 - i * 0.55), 0, cz + b * 3.75], [cx + a * (3.75 - i * 0.55), 0.03, cz + b * 3.75], 0.07, 6, mul(PAINT.metal, 0.8)) }
  // the rim: half a metre of worn steel, its edges chipped down to ochre
  const H = 0.15
  for (let i = 0; i < n; i++) {
    const q = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2, seg = i >> 2, top = mul(PAINT.metal, (rnd(i, 26) < 0.16 ? 0.36 : 0.5) + 0.22 * rnd(seg, 6) + 0.14 * rnd(i, 27)), chip = (k: number) => { const v = rnd(i, k, 9); return v < 0.34 ? mul(OCHRE, 0.5 + 0.35 * rnd(i, k)) : v < 0.55 ? mul(PAINT.rust, 1) : mul(PAINT.metal, 0.7 + 0.35 * rnd(i, k)) }
    quad(kit, 'steel', ring(rim, q, 0), ring(rim - 0.08, q, H), ring(rim - 0.08, e, H), ring(rim, e, 0), mul(PAINT.metal, 0.5), mul(top, 0.9), mul(top, 0.9), mul(PAINT.metal, 0.5))
    quad(kit, 'steel', ring(rim - 0.08, q, H), ring(rim - 0.15, q, H + 0.002), ring(rim - 0.15, e, H + 0.002), ring(rim - 0.08, e, H), chip(1))
    quad(kit, 'steel', ring(rim - 0.15, q, H), ring(r + 0.07, q, H), ring(r + 0.07, e, H), ring(rim - 0.15, e, H), i % 4 === 3 ? mul(top, 0.8) : top)
    quad(kit, 'steel', ring(r + 0.07, q, H + 0.002), ring(r, q, H - 0.02), ring(r, e, H - 0.02), ring(r + 0.07, e, H + 0.002), chip(2))
    // the shaft's wall, which the light makes brighter toward its foot
    const w = mul(IRON, 0.8 + 0.25 * rnd(seg, 8)); for (const [a, b, k] of [[H - 0.02, -0.5, 1], [-0.5, -SHAFT, 1.3]] as const) quad(kit, 'steel', ring(r, e, b), ring(r, e, a), ring(r, q, a), ring(r, q, b), mul(w, k))
    if (i % 4 === 0) { const P = (rr: number, d: number, y: number) => ring(rr, q + d, y); quad(kit, 'steel', P(r - 0.16, 0.026, -SHAFT), P(r - 0.16, 0.026, 0.06), P(r - 0.16, -0.026, 0.06), P(r - 0.16, -0.026, -SHAFT), mul(PAINT.metal, 1)); for (const s of [-1, 1]) { const a = P(r, s * 0.03, -SHAFT), b = P(r, s * 0.03, 0.06), c = P(r - 0.16, s * 0.026, 0.06), d = P(r - 0.16, s * 0.026, -SHAFT); if (s > 0) quad(kit, 'steel', a, b, c, d, mul(IRON, 0.6)); else quad(kit, 'steel', d, c, b, a, mul(IRON, 0.6)) } quad(kit, 'steel', P(r, 0.03, 0.06), P(r, -0.03, 0.06), P(r - 0.16, -0.026, 0.06), P(r - 0.16, 0.026, 0.06), mul(PAINT.metal, 1.2)) }
    quad(kit, 'steel', ring(r - 0.07, q, -0.42), ring(r, q, -0.36), ring(r, e, -0.36), ring(r - 0.07, e, -0.42), PAINT.metal); quad(kit, 'steel', ring(r - 0.07, e, -0.56), ring(r - 0.07, e, -0.42), ring(r - 0.07, q, -0.42), ring(r - 0.07, q, -0.56), mul(PAINT.metal, 0.7)) // a hoop round it
  }
  // four thick cables under grating, and over the edge into the light
  const [dx, dz, dw, dd] = DECK
  for (const [ux, uz, far] of [[0, -1, cz - dz], [0, 1, dz + dd - cz], [-1, 0, cx - dx - 7.2], [1, 0, dx + dw - cx - 7.2]] as const) {
    const vx = -uz, vz = ux, P = (t: number, s: number, y: number): V3 => [cx + ux * t + vx * s, y, cz + uz * t + vz * s], flat = (t0: number, t1: number, s0: number, s1: number, y: number, a: RGB, b: RGB = a) => quad(kit, 'steel', P(t0, s1, y), P(t1, s1, y), P(t1, s0, y), P(t0, s0, y), b, b, a, a)
    flat(rim, far, -0.34, 0.34, 0.016, mul(IRON, 0.16))
    for (const s of [-0.15, 0.15]) { flat(rim, far, s - 0.12, s - 0.03, 0.02, mul(STRAP, 0.5), mul(STRAP, 1.9)); flat(rim, far, s - 0.03, s + 0.12, 0.02, mul(STRAP, 1.9), mul(STRAP, 0.4)) }
    for (let t = rim + 0.1; t < far - 0.05; t += 0.17) flat(t, t + 0.045, -0.34, 0.34, 0.028, mul(PAINT.metal, 0.62 + 0.25 * rnd(Math.round(t * 20), 3)))
    for (const s of [-1, 1]) { flat(rim, far, s * 0.38 - 0.05, s * 0.38 + 0.05, 0.03, mul(PAINT.metal, 0.9)); line(kit, ...xz(P(rim + 0.5, s * 0.5, 0)), ...xz(P(far - 0.1, s * 0.5, 0)), 0.07, OCHRE, s + ux * 5 + uz * 9, 0.014, 0.3) }
    for (const s of [-0.15, 0.15]) { rod(kit, P(rim + 0.34, s, -0.1), P(rim - 0.02, s, 0.2), 0.1, 8, mul(STRAP, 1.3)); rod(kit, P(rim - 0.05, s, 0.21), P(r - 0.06, s, 0.21), 0.1, 8, mul(STRAP, 1.3)); rod(kit, P(r - 0.06, s, 0.21), P(r - 0.2, s, -0.1), 0.1, 8, mul(STRAP, 1.3)); rod(kit, P(r - 0.2, s, -0.1), P(r - 0.3, s * 1.3, -SHAFT), 0.1, 8, mul(STRAP, 1.3)) }
    for (const t of [rim - 0.12, rim - 0.36]) { const a = P(t, 0, H); box(kit, a[0], H, a[2], ux ? 0.09 : 0.62, 0.16, ux ? 0.62 : 0.09, PAINT.metal, { bevel: 0.02, edge: OCHRE }) }
  }
}
const xz = (p: V3): [number, number] => [p[0], p[2]]

/** how far a gun rack leans back, metres a metre: so what lies on it is seen from above */
const SLOPE = 0.72
/** a gun lying on a sloping rack, butt down; (x, z) its foot */
function longGun(kit: Kit, x: number, y: number, z: number, kind: number): void {
  const h = [0.98, 0.84, 1.1][kind], b = mul(GUN, 1.1), wood = S('#57503f'), part = (dx: number, t: number, len: number, w: number, c: RGB, up = 0.05, thick = 0.06) => box(kit, x + dx, y + t * h, z - SLOPE * t * h + up, w, len * h, thick, c, { lean: SLOPE, top: mul(c, 1.5) })
  part(0, 0, 0.27, 0.1, kind === 1 ? b : wood); part(0, 0.27, 0.31, 0.11, mul(b, 1.5), 0.06, 0.08); part(0, 0.58, 0.42, 0.04, b); part(0, 0.58, 0.2, 0.085, kind === 1 ? mul(b, 1.3) : wood, 0.055)
  part(0.085, 0.34, 0.11, 0.1, mul(b, 0.8)); if (kind === 2) part(-0.075, 0.33, 0.26, 0.05, mul(b, 2.2), 0.1)
}
/** chest armour hung up by its shoulders; y its foot */
function vest(kit: Kit, x: number, y: number, z: number, c: RGB, yaw = 0): void {
  const P = (a: number, b: number): [number, number] => [x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw)], e = mul(c, 1.35)
  box(kit, x, y, z, 0.44, 0.2, 0.2, mul(c, 0.72), { yaw, bevel: 0.03 }); box(kit, x, y + 0.18, z, 0.52, 0.34, 0.26, c, { yaw, bevel: 0.05, edge: e })
  for (const s of [-1, 1]) { const q = P(s * 0.3, 0); box(kit, q[0], y + 0.36, q[1], 0.2, 0.15, 0.27, mul(c, 1.08), { yaw, bevel: 0.04, edge: e }) }
  for (const s of [-0.13, 0, 0.13]) { const q = P(s, 0.15); box(kit, q[0], y + 0.1, q[1], 0.1, 0.14, 0.07, mul(c, 0.6), { yaw }) }
}
const helmet = (kit: Kit, x: number, y: number, z: number, c: RGB): void => { box(kit, x, y, z, 0.25, 0.12, 0.3, c, { bevel: 0.03, edge: mul(c, 1.2) }); box(kit, x, y + 0.1, z, 0.22, 0.11, 0.26, c, { bevel: 0.07, edge: mul(c, 1.25) }); box(kit, x, y + 0.03, z + 0.15, 0.2, 0.06, 0.02, GUN) }

const MAKE: Record<Kind, (kit: Kit, x: number, z: number, w: number, d: number) => void> = {
  /** folding seats along a wall, each with its harness; one or two are folded up */
  bench(kit, x, z, w) {
    const south = z > DECK[1] + 4, n = Math.floor(w / 0.62), at = (i: number) => x + (w - n * 0.62) / 2 + 0.31 + i * 0.62, back = south ? z + 0.64 : z, u = south ? -1 : 1 // where its back is, and which way the knees point
    for (const q of [x + 0.05, x + w / 2, x + w - 0.05]) { box(kit, q, 0, back + u * 0.42, 0.05, 0.44, 0.05, PAINT.metal); box(kit, q, 0.4, back + u * 0.25, 0.05, 0.05, 0.46, PAINT.metal) }
    rod(kit, [x, 0.45, back + u * 0.5], [x + w, 0.45, back + u * 0.5], 0.035, 6, mul(PAINT.metal, 1.2)); rod(kit, [x, 1.32, back + u * 0.1], [x + w, 1.32, back + u * 0.1], 0.03, 6, mul(PAINT.metal, 1.1))
    for (let i = 0; i < n; i++) {
      const q = at(i), c = mul(CANVAS, 0.85 + 0.35 * rnd(i, x, z)), up = rnd(i, x + 3, z) < 0.18
      if (!south) box(kit, q, 0.62, back + 0.05, 0.5, 0.66, 0.07, mul(c, 0.85), { bevel: 0.02 })
      if (up) { box(kit, q, 0.5, back + u * 0.14, 0.54, 0.5, 0.09, mul(c, 0.7), { bevel: 0.02, edge: PAINT.metal }); continue }
      box(kit, q, 0.43, back + u * 0.27, 0.54, 0.07, 0.46, c, { bevel: 0.025, edge: mul(c, 1.3) })
      const y = 0.505, lie = (a: number, b: number, e: number, f: number, k: RGB, hw = 0.03) => { const l = Math.hypot(e - a, f - b), vx = ((f - b) / l) * hw, vz = (-(e - a) / l) * hw; quad(kit, 'steel', [a + vx, y, b + vz], [a - vx, y, b - vz], [e - vx, y, f - vz], [e + vx, y, f + vz], k); quad(kit, 'steel', [e + vx, y, f + vz], [e - vx, y, f - vz], [a - vx, y, b - vz], [a + vx, y, b + vz], k) }
      const r = rnd(i, x, 5) - 0.5
      for (const s of [-1, 1]) { lie(q + s * 0.17, back + u * 0.08, q + s * 0.05 + r * 0.12, back + u * 0.34, STRAP); if (!south) box(kit, q + s * 0.14, 0.5, back + 0.095, 0.05, 0.8, 0.02, STRAP, { top: STRAP }) }
      box(kit, q + r * 0.12, 0.5, back + u * 0.35, 0.1, 0.03, 0.08, BONE); if (r > 0.1) box(kit, q + 0.2, 0.2, back + u * 0.52, 0.045, 0.3, 0.02, STRAP)
    }
  },
  /** guns upright in a steel rack on the wall */
  arms(kit, x, z, w) {
    for (let i = 0; i < w / 2; i++) {
      const X = x + 1 + i * 2, back = mul(S('#7f827c'), 0.9 + 0.15 * rnd(i, x)); box(kit, X, 0, z + 0.5, 1.88, 0.26, 0.9, PAINT.desk, { bevel: 0.03, foot: 0.5 }); box(kit, X, 0.26, z + 0.84, 1.84, 1.1, 0.05, back, { lean: SLOPE, top: PAINT.edge })
      for (const s of [-1, 1]) box(kit, X + s * 0.92, 0.26, z + 0.88, 0.07, 1.14, 0.12, PAINT.metal, { lean: SLOPE, top: PAINT.edge })
      for (const [t, c] of [[0.02, OCHRE], [0.8, mul(PAINT.metal, 0.7)]] as const) box(kit, X, 0.26 + t, z + 0.91 - SLOPE * t, 1.8, 0.06, 0.07, c, { lean: SLOPE })
      for (let k = 0; k < 7; k++) { const q = X - 0.72 + k * 0.24; if (rnd(i, k, x) > 0.24) longGun(kit, q, 0.3, z + 0.84, rnd(i, k, 3) < 0.2 ? (i + 1) % 3 : i % 3); else box(kit, q, 0.86, z + 0.44, 0.12, 0.05, 0.05, PAINT.metal) }
    }
  },
  /** armour lockers, most of them hanging open */
  locker(kit, x, z, w) {
    const n = Math.floor(w / 1), H = 1.9
    for (let i = 0; i < n; i++) {
      const X = x + 0.5 + i, c = mul(S('#5e6460'), 0.86 + 0.28 * rnd(i, 4)), open = rnd(i, 21) > 0.3
      box(kit, X, 0, z + 0.05, 0.96, H, 0.08, mul(c, 0.35)); for (const s of [-1, 1]) box(kit, X + s * 0.46, 0, z + 0.3, 0.05, H, 0.54, c, { foot: 0.6 })
      box(kit, X, H - 0.05, z + 0.3, 0.97, 0.06, 0.58, mul(c, 1.25), { bevel: 0.02, edge: PAINT.edge }); box(kit, X, 0, z + 0.3, 0.9, 0.12, 0.54, mul(c, 0.7))
      if (!open) { box(kit, X, 0.1, z + 0.56, 0.9, H - 0.16, 0.05, c, { foot: 0.7, edge: PAINT.edge, bevel: 0.015 }); for (let k = 0; k < 4; k++) box(kit, X, 1.5 + k * 0.07, z + 0.59, 0.4, 0.03, 0.02, mul(c, 0.4)); box(kit, X + 0.34, 0.95, z + 0.59, 0.05, 0.2, 0.04, PAINT.edge); box(kit, X - 0.1, 1.15, z + 0.588, 0.3, 0.16, 0.01, mul(BONE, 0.7)); continue }
      box(kit, X, 1.42, z + 0.3, 0.88, 0.04, 0.5, mul(c, 0.9)); if (rnd(i, 23) > 0.25) helmet(kit, X + 0.1, 1.46, z + 0.34, mul(VEST, 0.9)); box(kit, X - 0.24, 1.46, z + 0.34, 0.22, 0.14, 0.26, S('#4e4a3c'))
      rod(kit, [X - 0.42, 1.34, z + 0.3], [X + 0.42, 1.34, z + 0.3], 0.02, 5, PAINT.edge); if (rnd(i, 24) > 0.15) vest(kit, X, 0.72, z + 0.36, mul(rnd(i, 25) < 0.5 ? VEST : S('#62655c'), 1.3 + 0.3 * rnd(i, 26)))
      for (const s of [-0.18, 0.06]) box(kit, X + s, 0.12, z + 0.4, 0.13, 0.28, 0.3, S('#35322c'), { bevel: 0.02 }) // boots
      const yaw = -(1.95 + 0.35 * rnd(i, 27)); box(kit, X - 0.46 + Math.cos(yaw) * 0.42, 0.1, z + 0.58 - Math.sin(yaw) * 0.42, 0.86, H - 0.16, 0.035, mul(c, 0.95), { yaw, top: PAINT.edge, foot: 0.7 })
    }
  },
  /** ammunition behind wire, open on top */
  cage(kit, x, z, w, d) {
    const H = COVER_H, X = x + w / 2, Z = z + d / 2; box(kit, X, 0, Z, w - 0.1, 0.12, d - 0.1, PAINT.dark, { top: PAINT.metal })
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) { const r = rnd(i, k, x + z); if (r < 0.12) continue; const m = r < 0.4 ? 1 : r < 0.75 ? 2 : 3; for (let y = 0; y < m; y++) { const c = mul(y % 2 ? S('#4c5040') : S('#565a46'), 0.85 + 0.3 * rnd(i, k, y)), bx = x + 0.4 + i * 0.6, bz = z + 0.36 + k * 0.43; box(kit, bx, 0.12 + y * 0.27, bz, 0.5, 0.25, 0.34, c, { bevel: 0.02, edge: mul(c, 1.5) }); if (y === m - 1) { box(kit, bx, 0.37 + y * 0.27, bz, 0.2, 0.03, 0.05, PAINT.metal); box(kit, bx + 0.15, 0.371 + y * 0.27, bz + 0.1, 0.1, 0.004, 0.08, mul(BONE, 0.8)) } } }
    for (const a of [x + 0.06, x + w - 0.06]) for (const b of [z + 0.06, z + d - 0.06]) box(kit, a, 0, b, 0.08, H, 0.08, PAINT.metal, { top: OCHRE })
    for (const y of [0.3, 0.57, 0.84, H - 0.05]) { const t = y > 1 ? 0.06 : 0.018, c = y > 1 ? PAINT.edge : PAINT.metal; for (const b of [z + 0.06, z + d - 0.06]) box(kit, X, y, b, w - 0.12, t, t, c); for (const a of [x + 0.06, x + w - 0.06]) box(kit, a, y, Z, t, t, d - 0.12, c) }
    for (let i = 1; i < w / 0.25; i++) box(kit, x + i * 0.25, 0.12, z + d - 0.06, 0.016, H - 0.15, 0.016, PAINT.metal)
  },
  /** cargo under a lashed net */
  net(kit, x, z, w, d) {
    const H = COVER_H - 0.06, top: [number, number, number, number, number, RGB][] = [[0.52, 0.52, 0.86, 0.86, H, PAINT.crate], [1.46, 0.48, 0.84, 0.8, 0.82, PAINT.crate2], [0.5, 1.46, 0.8, 0.84, 0.7, PAINT.crate2], [1.44, 1.42, 0.9, 0.92, H - 0.1, PAINT.crate]]
    box(kit, x + w / 2, 0, z + d / 2, w - 0.06, 0.1, d - 0.06, S('#5c5040'), { foot: 0.6 })
    for (const [a, b, sx, sz, h, c] of top) box(kit, x + a, 0.1, z + b, sx, h - 0.1, sz, c, { bevel: 0.04, foot: 0.55, top: mul(c, 1.25) })
    const y = (a: number, b: number) => { let m = 0; for (const [p, q, sx, sz, h] of top) { const o = Math.max(Math.abs(a - p) - sx / 2, Math.abs(b - q) - sz / 2, 0); m = Math.max(m, h - o * 1.1) } return m + 0.03 }, n = 7, g = (i: number) => 0.08 + (i / n) * (w - 0.16), T = 0.014
    for (let i = 0; i <= n; i++) for (let k = 0; k < n; k++) for (const turn of [0, 1]) { const [a, b, e, f] = turn ? [g(i), g(k), g(i), g(k + 1)] : [g(k), g(i), g(k + 1), g(i)], ya = y(a, b), yb = y(e, f), c = mul(NET, 0.7 + 0.3 * rnd(i, k, turn)); if (turn) quad(kit, 'steel', [x + a - T, yb, z + f], [x + a + T, yb, z + f], [x + a + T, ya, z + b], [x + a - T, ya, z + b], c); else quad(kit, 'steel', [x + a, ya, z + b + T], [x + e, yb, z + b + T], [x + e, yb, z + b - T], [x + a, ya, z + b - T], c) }
    for (let i = 0; i <= n; i++) { const a = x + g(i); quad(kit, 'steel', [a - T, 0.02, z + d - 0.02], [a + T, 0.02, z + d - 0.02], [a + T, y(g(i), d - 0.08), z + d - 0.08], [a - T, y(g(i), d - 0.08), z + d - 0.08], mul(NET, 0.8)) }
    for (const s of [0.3, w - 0.3]) { box(kit, x + s, 0.1, z + d - 0.01, 0.09, H - 0.25, 0.03, BONE, { foot: 0.6 }); box(kit, x + s, 0.02, z + d - 0.01, 0.16, 0.1, 0.1, OCHRE) }
  },
  /** a work table with guns laid open on it */
  trestle(kit, x, z, w) {
    const X = x + w / 2, Z = z + 0.5; for (const s of [-1, 1]) for (const q of [-1, 1]) box(kit, X + s * 1.25, 0, Z + q * 0.3, 0.07, 0.86, 0.07, PAINT.metal)
    box(kit, X, 0.3, Z, 2.6, 0.04, 0.6, PAINT.metal, { top: mul(PAINT.metal, 0.7) }); box(kit, X, 0.84, Z, 2.86, 0.07, 0.86, S('#5d5344'), { bevel: 0.02, edge: PAINT.edge, top: S('#6a5f4e') }); box(kit, X - 0.5, 0.34, Z, 0.8, 0.34, 0.5, PAINT.crate, { bevel: 0.03 }); box(kit, X + 0.6, 0.34, Z, 0.5, 0.24, 0.44, PAINT.crate2, { bevel: 0.03 })
    for (const [a, b, l, yaw] of [[-0.85, -0.16, 0.95, 0.06], [-0.7, 0.18, 0.8, -0.1], [0.62, -0.12, 1.1, 0.04]] as const) { const c = mul(GUN, 1.5), q = Math.cos(yaw), r = Math.sin(yaw), P = (t: number): [number, number] => [X + a + t * q, Z + b - t * r]; box(kit, ...at3(P(-l * 0.33), 0.91), l * 0.28, 0.06, 0.1, mul(c, 0.8), { yaw }); box(kit, ...at3(P(0), 0.91), l * 0.38, 0.07, 0.11, mul(c, 1.3), { yaw }); box(kit, ...at3(P(l * 0.37), 0.93), l * 0.38, 0.03, 0.03, c, { yaw }) }
    for (let i = 0; i < 6; i++) box(kit, X + 0.35 + i * 0.13, 0.91, Z + 0.24, 0.07, 0.04, 0.16, i % 3 ? GUN : mul(GUN, 1.8)); box(kit, X + 1.25, 0.91, Z + 0.1, 0.2, 0.14, 0.3, S('#4c5040'), { bevel: 0.02 })
  },
  /** armour on stands */
  stands(kit, x, z, w) {
    for (let i = 0; i < w; i++) { const X = x + 0.5 + i, Z = z + 0.5, c = mul(i === 1 ? S('#62655c') : VEST, 1 + 0.15 * rnd(i, 3)); box(kit, X, 0, Z, 0.6, 0.06, 0.5, PAINT.metal, { bevel: 0.02 }); box(kit, X, 0.06, Z, 0.07, 0.9, 0.07, PAINT.metal); vest(kit, X, 0.42, Z, c, (rnd(i, 7) - 0.5) * 0.3); if (i !== 2) helmet(kit, X, 0.9, Z, c) }
  },
  /** a tool chest against the end wall, a drawer left open */
  chest(kit, x, z, _w, d) {
    const X = x + 0.56, Z = z + d / 2, c = S('#565b57'); box(kit, X, 0.08, Z, 0.78, 0.88, d - 0.16, c, { bevel: 0.03, foot: 0.6, edge: PAINT.edge, top: mul(c, 1.2) }); for (let i = 0; i < 2; i++) box(kit, X - 0.5, 0.3 + i * 0.3, Z - 0.4 + i * 0.75, 0.3, 0.16, 0.62, mul(c, 0.9), { top: PAINT.dark })
    for (const [a, b, l] of [[-0.1, -0.5, 0.4], [0.12, -0.2, 0.3], [-0.05, 0.35, 0.36]] as const) box(kit, X + a, 0.96, Z + b, 0.06, 0.04, l, PAINT.edge, { yaw: a * 4 }); box(kit, X + 0.1, 0.96, Z + 0.62, 0.34, 0.14, 0.24, S('#4e4a3c'), { bevel: 0.02 })
  },
}
const at3 = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z]

/** worn bone-white lanes: where you walk, from both ends round the pit */
function paint(kit: Kit): void {
  const [x, z, w, d] = DECK, cz = PIT.z
  for (const s of [-1, 1]) { line(kit, x + 2.5, cz + s * 5, x + w - 2.5, cz + s * 5, 0.13, BONE, 20 + s); for (const e of [0, 1]) for (let i = 0; i < 3; i++) { const X = e ? x + w - 9.6 - i * 0.7 : x + 9.6 + i * 0.7, u = e ? -1 : 1; line(kit, X, cz + s * 1.3, X + u * 0.5, cz + s * 0.72, 0.16, BONE, 30 + i + s * 3 + e * 9, 0.012, 0.08) } } // chevrons toward the pit
  for (let i = 0; i < 9; i++) line(kit, x + 2.6 + i * 0.42, z + d - 3.1, x + 2.6 + i * 0.42 + 0.5, z + d - 2.5, 0.1, OCHRE, 60 + i, 0.012, 0.3)
  for (const [a, b] of [[x + 2, z + 4.6], [x + w - 2, z + 2.4]] as const) line(kit, a, b, a, b + 2.8, 0.1, OCHRE, a)
}

/** plates between two lines on the hull, outside face up: a dark bed with loose plates on it */
function plates(kit: Kit, a: V3, b: V3, c: V3, d: V3, step: number, seed: number, col: RGB = HULL): void { // a b: the lower edge, d c: the upper
  quad(kit, 'steel', a, b, c, d, mul(col, 0.34)); const l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2])), n = Math.max(1, Math.round(l / step)), mix = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], g = 0.035 / (l / n)
  for (let i = 0; i < n; i++) {
    const t0 = i / n + g / n, t1 = (i + 1) / n - g / n, P = (t: number, v: number): V3 => { const p = mix(mix(a, b, t), mix(d, c, t), v); return [p[0], p[1] + 0.012, p[2]] }, r = rnd(i, seed, 91), k = mul(r < 0.16 ? HULL2 : r > 0.93 ? mul(HULL, 1.35) : col, 0.84 + 0.3 * rnd(i, seed, 92)), dark = mul(k, 0.82), v0 = 0.03, v1 = 0.97
    quad(kit, 'steel', P(t0, v0), P(t1, v0), P(t1, v1), P(t0, v1), dark, dark, k, k)
    if (r > 0.3 && r < 0.42) { const m = (t0 + t1) / 2, h = (t1 - t0) * 0.28; quad(kit, 'steel', P(m - h, 0.3), P(m + h, 0.3), P(m + h, 0.7), P(m - h, 0.7), mul(IRON, 0.5)); for (let j = 0; j < 4; j++) { const s = 0.34 + j * 0.09, q = (p: V3): V3 => [p[0], p[1] + 0.01, p[2]]; quad(kit, 'steel', q(P(m - h * 0.9, s)), q(P(m + h * 0.9, s)), q(P(m + h * 0.9, s + 0.04)), q(P(m - h * 0.9, s + 0.04)), mul(PAINT.metal, 0.7)) } }
  }
}
/** the ship's own body: shoulders and flanks falling away from the walls, nose east, tail west, four engines */
function hull(kit: Kit): void {
  const [x, z, w, d] = DECK, X0 = x - 0.8, X1 = x + w + 0.8, Z0 = z - 0.4, Z1 = z + d + 1, T = WALL_H - 0.02
  const at = (o: number, y: number): V3[] => { const c = o * 0.62; return [[X0, y, Z0 - o], [X1, y, Z0 - o], [X1 + o, y, Z0 - o + c], [X1 + o, y, Z1 + o - c], [X1, y, Z1 + o], [X0, y, Z1 + o], [X0 - o, y, Z1 + o - c], [X0 - o, y, Z0 - o + c]] }
  const A = at(0.02, T), B = at(1.25, T - 0.55), C = at(3, T - 2.5), D = at(2.4, T - 4.6)
  for (const [up, lo, step, seed] of [[A, B, 2.25, 1], [B, C, 3, 2], [C, D, 3, 3]] as const) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; plates(kit, lo[j], lo[i], up[i], up[j], step, seed * 10 + i, seed === 3 ? mul(HULL, 0.5) : HULL) }
  // frames over the flanks, and a broken bone-white line along the shoulder
  for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) { const X = X0 + 0.15 + (i / 8) * (X1 - X0 - 0.3), P = (o: number, y: number, e: number): V3 => [X + e, y, (s < 0 ? Z0 : Z1) + s * o]; for (const [o0, y0, o1, y1] of [[0.02, T, 1.25, T - 0.55], [1.25, T - 0.55, 3, T - 2.5]] as const) { const a = P(o1, y1 + 0.07, -s * 0.11), b = P(o1, y1 + 0.07, s * 0.11), c = P(o0, y0 + 0.07, s * 0.11), e = P(o0, y0 + 0.07, -s * 0.11); quad(kit, 'steel', b, a, e, c, mul(HULL, 0.95), mul(HULL, 0.95), mul(HULL, 1.35), mul(HULL, 1.35)) } }
  for (const s of [-1, 1]) for (let i = 0; i < 60; i++) { if (rnd(i, s, 44) < 0.25 || i % 15 > 10) continue; const a = X0 + 1 + i * 0.6, zz = (s < 0 ? Z0 : Z1) + s * 1.02, y = T - 0.42, k = mul(BONE, 0.34 + 0.2 * rnd(i, s, 45)); quad(kit, 'steel', [a, y - 0.03, zz + 0.1], [a + 0.56, y - 0.03, zz + 0.1], [a + 0.56, y + (s < 0 ? 0.05 : 0.05), zz - 0.1], [a, y + 0.05, zz - 0.1], k) }
  // the nose: two tapering decks and the cockpit's dark glass
  const nose: [V3, V3, V3, V3] = [[X1 + 1.2, T - 0.58, PIT.z + 6.2], [X1 + 9.5, T - 2.4, PIT.z + 2.1], [X1 + 9.5, T - 2.4, PIT.z - 2.1], [X1 + 1.2, T - 0.58, PIT.z - 6.2]]
  plates(kit, ...nose, 2.2, 61); const low: V3[] = [[X1 + 1.2, T - 3.2, PIT.z + 8.2], [X1 + 10.4, T - 3.6, PIT.z + 2.7], [X1 + 10.4, T - 3.6, PIT.z - 2.7], [X1 + 1.2, T - 3.2, PIT.z - 8.2]]
  plates(kit, low[0], low[1], nose[1], nose[0], 2.4, 62, mul(HULL, 0.8)); plates(kit, low[1], low[2], nose[2], nose[1], 2.4, 63, mul(HULL, 0.7)); plates(kit, low[2], low[3], nose[3], nose[2], 2.4, 64, mul(HULL, 0.9))
  box(kit, X1 + 4.2, T - 1.9, PIT.z, 3.6, 1.75, 4.4, mul(HULL, 1.05), { bevel: 0.5, edge: mul(HULL, 1.2), foot: 0.5 }); for (let i = 0; i < 4; i++) box(kit, X1 + 5.1, T - 0.17, PIT.z - 1.32 + i * 0.88, 0.95, 0.05, 0.74, S('#14181b'), { bevel: 0.02, edge: PAINT.metal }); for (let i = 0; i < 3; i++) box(kit, X1 + 4.0 + i * 0.7, T - 1.25, PIT.z + 2.21, 0.56, 0.5, 0.04, S('#14181b'))
  // the tail: the ramp, shut, between its two rams
  const E = X0 - 1.2; plates(kit, [E - 4.4, T - 2.6, PIT.z - 4.6], [E - 4.4, T - 2.6, PIT.z + 4.6], [E, T - 0.58, PIT.z + 5.4], [E, T - 0.58, PIT.z - 5.4], 1.8, 71, mul(HULL, 0.95)); plates(kit, [E - 4.4, T - 4, PIT.z + 4.6], [E, T - 3.2, PIT.z + 5.6], [E, T - 0.58, PIT.z + 5.4], [E - 4.4, T - 2.6, PIT.z + 4.6], 2.2, 72, mul(HULL, 0.6))
  for (const s of [-1, 1]) { rod(kit, [E + 0.6, T - 0.1, PIT.z + s * 4.3], [E - 3.4, T - 1.85, PIT.z + s * 4.0], 0.19, 8, mul(PAINT.metal, 0.9)); rod(kit, [E - 1.6, T - 1.06, PIT.z + s * 4.13], [E - 3.8, T - 2.02, PIT.z + s * 3.97], 0.11, 8, PAINT.edge) }
  for (const s of [-1, 1]) for (const e of [-1, 1]) engine(kit, PIT.x + e * 10.8, -1.15, (s < 0 ? Z0 : Z1) + s * 4.7, s)
}
/** one engine: intake east, nozzle west, on a thick arm from the hull; `s`: the side its hull is not on */
function engine(kit: Kit, x: number, y: number, z: number, s: number): void {
  const n = 14, c = mul(HULL, 0.92), seg: [number, number, number, RGB][] = [[-4.3, 0.98, 1.22, mul(IRON, 0.7)], [-3.2, 1.3, 1.5, c], [-1.5, 1.52, 1.62, HULL2], [-0.2, 1.62, 1.62, c], [1.6, 1.62, 1.5, mul(c, 1.1)], [2.9, 1.5, 1.3, mul(PAINT.metal, 0.62)]]
  seg.forEach(([a, r0, r1, k], i) => { const b = seg[i + 1]?.[0] ?? 3.5; rod(kit, [x + a + 0.04, y, z], [x + b - 0.04, y, z], r0, n, k, mul(IRON, 0.3), 'steel', r1) })
  for (const [a, r] of [[-3.2, 1.38], [-1.5, 1.68], [-0.2, 1.7], [1.6, 1.68], [2.9, 1.56]] as const) rod(kit, [x + a - 0.07, y, z], [x + a + 0.07, y, z], r, n, mul(PAINT.metal, 0.6))
  rod(kit, [x + 3.5, y, z], [x + 3.62, y, z], 1.12, n, mul(IRON, 0.25)); rod(kit, [x - 4.5, y, z], [x - 4.3, y, z], 0.8, n, mul(IRON, 0.25), mul(IRON, 0.2), 'steel', 0.95)
  for (let i = 0; i < 5; i++) box(kit, x - 1.1 + i * 0.3, y + 1.58, z, 0.12, 0.1, 1.0, mul(PAINT.metal, 0.8), { top: PAINT.metal }); for (let i = 0; i < 4; i++) if (rnd(i, x, z) > 0.2) box(kit, x + 0.5 + i * 0.28, y + 1.6, z, 0.18, 0.03, 0.9, mul(BONE, 0.5))
  box(kit, x - 0.2, y - 0.5, z - s * 2.0, 3.0, 1.0, 2.6, mul(HULL, 0.8), { bevel: 0.16, edge: mul(HULL, 1.1), foot: 0.6 }); rod(kit, [x + 0.8, y + 0.62, z - s * 2.9], [x + 0.8, y + 1.2, z - s * 0.9], 0.13, 8, PAINT.rust); rod(kit, [x - 1.1, y + 0.62, z - s * 2.9], [x - 1.1, y + 1.2, z - s * 0.9], 0.09, 8, PAINT.metal)
}

/** Everything that stands still of the ship, in the ship's own map's metres. */
export function buildShip(): Kit {
  const kit = newKit()
  buildBase(kit, SHIP_PLAN, PROPS, DECK[0] - 1, DECK[1] - 1)
  for (const [k, x, z, w, d] of FITTED) MAKE[k](kit, DECK[0] + x, DECK[1] + z, w, d)
  pit(kit); paint(kit); hull(kit)
  return kit
}
/** The lake of light in the pit, a little higher in the middle: triangles of x, y, z. And the mist over it, flat. */
export function buildLight(): { light: number[]; mist: number[] } {
  const light: number[] = [], mist: number[] = [], n = 48, R = [0, 0.9, 1.7, 2.35, 2.75, 2.99], y = (r: number) => -LIGHT_AT[1] - (LIGHT_AT[0] - LIGHT_AT[1]) * (r / 3) ** 3
  for (let i = 0; i < n; i++) { const q = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2; for (let k = 0; k + 1 < R.length; k++) { const a = ring(R[k], q, y(R[k])), b = ring(R[k + 1], q, y(R[k + 1])), c = ring(R[k + 1], e, y(R[k + 1])), d = ring(R[k], e, y(R[k])); light.push(...a, ...c, ...b); if (k) light.push(...a, ...d, ...c) } mist.push(...ring(0, 0, -0.3), ...ring(2.98, e, -0.3), ...ring(2.98, q, -0.3)) }
  return { light, mist }
}
