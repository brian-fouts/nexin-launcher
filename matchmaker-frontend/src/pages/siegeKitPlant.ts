// The camp's machine in The Diggings and the big gates (docs/art/nexin-siege.md "What the map lacks"): the generator that
// has to last the match, in every state of repair, and the posts of a 6 m gate. Pure geometry in the base kit's steel. Metres.
import { PAINT, box, hex, mul, newKit, quad, rnd, rod, tri, type Kit, type RGB, type V3 } from './siegeKitGeometry'
import { slab, type Step } from './siegeKitNest'

const S = (h: string) => hex(h, 0.61)
const BODY = S('#666b6b'), LID = S('#7d8282'), OCHRE = S('#9a7430'), DARK = S('#1b1d1e'), HOLE: RGB = [0.012, 0.011, 0.01], SKID = S('#3c4041'), PATCH = S('#a3a59d'), HULL = S('#17181a'), PIPE = S('#8a6a45'), CABLE = S('#2b2d2f')
/** the fan's middle and size */
export const FAN = { x: 1.12, y: 0.90, z: -0.55, r: 0.72 } as const
/** the second block's hinge: it sinks and leans about this point when it dies */
export const BLOCK_AT: V3 = [0.45, 0.2, 0.1]
/** where panels are bitten open, in order: on which block, x and z from its middle, width and depth */
const BITES = [[0, 0.06, 0.62, 0.62, 0.5], [1, -0.05, -0.55, 0.6, 0.55], [1, 0.08, 0.66, 0.66, 0.48], [0, -0.06, -0.5, 0.6, 0.6], [1, 0.0, 0.08, 0.7, 0.5], [0, 0.05, 0.05, 0.55, 0.42]] as const
/** how many of them at each step */
const OPEN = [0, 2, 6, 6] as const
const BX = [-1.42, -0.1], HIGH = 1.06, W = 1.1

/** One diesel block, its skid's middle at (ox, oy, oz): a housing with a raised lid, ochre corners, a stub of exhaust. */
function block(kit: Kit, which: number, ox: number, oy: number, oz: number, open: number, worst: number, burnt: boolean): void {
  const c = burnt ? HULL : BODY, lid = burnt ? mul(HULL, 1.3) : LID, x = BX[which] + ox, top = HIGH + oy
  box(kit, x, 0.2 + oy, 0.05 + oz, W, HIGH - 0.2, 2.5, c, { bevel: 0.07, edge: burnt ? mul(HULL, 1.8) : OCHRE, top: lid, foot: 0.55 })
  box(kit, x, top - 0.02, 0.35 + oz, 0.46, 0.2, 1.7, lid, { top: mul(lid, 1.12), foot: 0.8 }) // the heads under their cover
  rod(kit, [x + 0.36, top, 1.05 + oz], [x + 0.36, top + 0.42, 1.05 + oz], 0.1, 6, burnt ? HULL : PIPE, HOLE)
  for (let i = 0; i < 4; i++) { const a = x - 0.42 + i * 0.22; quad(kit, 'steel', [a, 0.34 + oy, 1.303 + oz], [a + 0.12, 0.34 + oy, 1.303 + oz], [a + 0.12, 0.84 + oy, 1.303 + oz], [a, 0.84 + oy, 1.303 + oz], DARK) } // the grille the camera sees
  BITES.forEach(([b, dx, dz, w, d], i) => {
    if (b !== which || i >= worst) return
    const y = top + 0.19, X = x + dx, Z = 0.25 + dz + oz, hw = w / 2, hd = d / 2, seed = 70 + i
    if (i >= open) { box(kit, X, y - 0.02, Z, w + 0.1, 0.04, d + 0.06, PATCH, { yaw: (rnd(seed, 30) - 0.5) * 0.35, top: mul(PATCH, 0.85 + rnd(seed, 31) * 0.25) }); return } // mended: a plate of another colour over it, crooked
    const ring = Array.from({ length: 8 }, (_, k): V3 => { const a = (k / 8) * 2 * Math.PI, q = 0.9 + rnd(seed, k) * 0.3; return [X + Math.sin(a) * hw * q, y, Z + Math.cos(a) * hd * q] }), mid: V3 = [X, y - 0.002, Z]
    ring.forEach((p, k) => { // bitten open: a black hole with torn lips and a pipe in it
      const q = ring[(k + 1) % 8]; tri(kit, 'steel', p, q, mid, HOLE)
      if (k % 2) return
      const t: V3 = [X + ((p[0] + q[0]) / 2 - X) * 1.3, y + 0.10 + 0.09 * rnd(seed, k, 20), Z + ((p[2] + q[2]) / 2 - Z) * 1.3]
      tri(kit, 'steel', p, q, t, mul(LID, 1.25)); tri(kit, 'steel', q, p, t, mul(BODY, 0.5))
    })
    const a = rnd(seed, 40) * 3, px = Math.cos(a) * hw * 0.8, pz = Math.sin(a) * hd * 0.8 // broken pipes in it
    for (const o of [-0.09, 0.08]) rod(kit, [X - px + o * pz * 3, y + 0.005, Z - pz - o * px * 3], [X + px * (o > 0 ? 0.2 : 0.7) + o * pz * 3, y + 0.005, Z + pz * (o > 0 ? 0.2 : 0.7) - o * px * 3], 0.03, 4, burnt ? HULL : mul(SKID, 1.3))
  })
}
/** The generator at a step, its middle at (0, 0), 4 x 3 m. `worst`: the lowest step it has been at; what was mended since carries
 *  patches. `still` stands, `block` is the second diesel round BLOCK_AT, `fan` lies round its own middle. */
export function generator(step: Step, worst: Step = step): { still: Kit; block: Kit; fan: Kit } {
  const still = newKit(), second = newKit(), fan = newKit(), burnt = step === 3, open = OPEN[step], bad = Math.max(open, OPEN[worst]), skid = burnt ? HULL : SKID, lid = burnt ? mul(HULL, 1.3) : LID
  box(still, 0, 0, 0, 4, 0.2, 3, skid, { bevel: 0.05, edge: burnt ? mul(HULL, 1.6) : mul(OCHRE, 0.7), top: mul(skid, 1.15) })
  block(still, 0, 0, 0, 0, open, bad, burnt); block(second, 1, -BLOCK_AT[0], -BLOCK_AT[1], -BLOCK_AT[2], open, bad, burnt)
  // the fan's round cowl in its square box, looking up
  const N = 14, r = FAN.r + 0.06, h = FAN.y + 0.1, half = 0.84, rim = burnt ? mul(HULL, 2) : OCHRE
  const P = (i: number, q: number, y: number): V3 => { const a = (i / N) * 2 * Math.PI; return [FAN.x + Math.sin(a) * q, y, FAN.z + Math.cos(a) * q] }, sq = (i: number): V3 => { const a = (i / N) * 2 * Math.PI, s = Math.sin(a), k = Math.cos(a), m = half / Math.max(Math.abs(s), Math.abs(k)); return [FAN.x + s * m, h - 0.03, FAN.z + k * m] }
  for (let i = 0; i < N; i++) { quad(still, 'steel', sq(i), sq(i + 1), P(i + 1, r, h), P(i, r, h), lid, lid, rim, rim); quad(still, 'steel', P(i + 1, r, 0.3), P(i, r, 0.3), P(i, r, h), P(i + 1, r, h), HOLE, HOLE, DARK, DARK); tri(still, 'steel', P(i, r, 0.3), P(i + 1, r, 0.3), [FAN.x, 0.3, FAN.z], HOLE) }
  const X0 = FAN.x - half, X1 = FAN.x + half, Z0 = FAN.z - half, Z1 = FAN.z + half, body = burnt ? HULL : BODY, corner: [number, number][] = [[X0, Z1], [X1, Z1], [X1, Z0], [X0, Z0]]
  corner.forEach(([a, b], i) => { const [c, d] = corner[(i + 1) % 4]; quad(still, 'steel', [a, 0.2, b], [c, 0.2, d], [c, h - 0.03, d], [a, h - 0.03, b], mul(body, 0.5), mul(body, 0.5), body, body) })
  if (!burnt) for (const s of [-1, 1]) box(still, FAN.x, h - 0.02, FAN.z + s * 0.3, FAN.r * 1.95, 0.035, 0.07, mul(SKID, 1.1)) // two bars over it
  for (let i = 0; i < 6; i++) { // blades, pitched
    const a = (i / 6) * 2 * Math.PI, e = a + 0.62, q = FAN.r, p = (b: number, s: number, y: number): V3 => [Math.sin(b) * s, y, Math.cos(b) * s], k = burnt ? HULL : mul(LID, 1.15)
    quad(fan, 'steel', p(a, 0.12, -0.05), p(a, q, -0.07), p(e, q, 0.06), p(e, 0.12, 0.04), mul(k, 0.65), mul(k, 0.75), mul(k, 1.25), k); quad(fan, 'steel', p(e, 0.12, 0.04), p(e, q, 0.06), p(a, q, -0.07), p(a, 0.12, -0.05), mul(k, 0.4))
  }
  rod(fan, [0, -0.08, 0], [0, 0.09, 0], 0.16, 7, burnt ? HULL : OCHRE, burnt ? HULL : mul(OCHRE, 1.1))
  // the cable drum and its loose end
  const dz = 0.92, dr = 0.44, y = 0.2 + dr, cab = burnt ? HULL : CABLE, flange = burnt ? mul(HULL, 1.4) : mul(OCHRE, 0.85)
  rod(still, [0.72, y, dz], [1.52, y, dz], dr * 0.74, 9, cab); for (const x of [0.64, 1.52]) rod(still, [x, y, dz], [x + 0.08, y, dz], dr, 10, flange, mul(flange, 0.8))
  for (let i = 1; i < 5; i++) { const x = 0.76 + i * 0.15, t = y + dr * 0.745; quad(still, 'steel', [x, t, dz + 0.1], [x + 0.05, t, dz + 0.1], [x + 0.05, t, dz - 0.1], [x, t, dz - 0.1], S('#4a4d4f')) }
  rod(still, [0.45, 0.24, 1.38], [-1.9, 0.24, 1.43], 0.05, 5, cab)
  if (step >= 2) for (let i = 0; i < 4; i++) slab(still, -1.5 + i * 0.95, 0.235, 1.40, 0.3, 0.26, 0.03, i * 1.7, 0.1, 500 + i, burnt ? HULL : mul(BODY, 0.8), 'steel') // pieces of it on the skid
  return { still, block: second, fan }
}

/** A long low box of ammunition of ours, its lid's ends in the soldiers' blue, gone dull, three rounds stencilled on it; its
 *  long side runs north to south. Knee high: no cover. Nothing of it shines or moves, so it doesn't read as loot. */
export const AMMO_BOX = { w: 0.58, h: 0.40, l: 1.04 } as const
const TEAM = S('#3c6079'), LIDS = mul(PAINT.crateLid, 1.06)
export function ammoBox(kit: Kit, x: number, z: number, plate = false, yaw = 0): void {
  const { w, h, l } = AMMO_BOX, c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c]
  const at = (a: number, b: number, y: number, W: number, H: number, D: number, k: RGB, o: { bevel?: number; top?: RGB; foot?: number } = {}) => { const q = P(a, b); box(kit, q[0], y, q[1], W, H, D, k, { yaw, ...o }) }
  if (plate) { at(0, 0, 0, 1.5, 0.03, 1.9, PAINT.dark); const q = ([[-0.74, 0.94], [0.74, 0.94], [0.74, -0.94], [-0.74, -0.94]] as const).map(([a, b]): V3 => { const p = P(a, b); return [p[0], 0.032, p[1]] }); quad(kit, 'floor', q[0], q[1], q[2], q[3], [1, 1, 1]); for (const a of [-0.64, 0.64]) for (const b of [-0.84, 0.84]) at(a, b, 0.03, 0.07, 0.012, 0.07, PAINT.dark) } // on bare ground it brings its own piece of the walkways' dark floor, bolted down
  for (const b of [-0.34, 0.34]) at(0, b, 0, w * 0.96, 0.05, 0.1, PAINT.dark) // it stands on two slats
  at(0, 0, 0.05, w, h - 0.14, l, PAINT.crate, { foot: 0.6 }); at(0, 0, h - 0.10, w + 0.05, 0.10, l + 0.05, LIDS, { bevel: 0.03, foot: 0.7 })
  for (const e of [-1, 1]) { at(0, e * (l / 2 - 0.09), h - 0.095, w + 0.07, 0.105, 0.13, TEAM, { top: mul(TEAM, 1.1) }); at(0, e * (l / 2 + 0.04), 0.16, 0.26, 0.05, 0.05, PAINT.dark) } // painted ends, and a handle at each
  for (const b of [-0.16, 0.16]) at(w / 2 + 0.03, b, 0.2, 0.03, 0.12, 0.07, PAINT.metal) // latches
  const y = h + 0.006, k = mul(PAINT.crate, 0.45), up = (...v: [number, number][]) => v.map(([a, b]): V3 => { const q = P(a, b); return [q[0], y, q[1]] })
  for (const b of [-0.18, 0, 0.18]) { const q = up([0.17, b + 0.05], [0.17, b - 0.05], [-0.07, b - 0.05], [-0.07, b + 0.05]); quad(kit, 'steel', q[0], q[1], q[2], q[3], k); const t = up([-0.07, b + 0.05], [-0.07, b - 0.05], [-0.19, b]); tri(kit, 'steel', t[0], t[1], t[2], k) } // three rounds
}

/** Both ends of a big gate of `w` x `d` cells from (x, z), its wall running along the long side: a post a cell outside each
 *  end, and its leaf folded back flat on the wall, chained. No beam, no sill. */
export function gatePosts(kit: Kit, x: number, z: number, w: number, d: number): void {
  const along = w >= d, len = along ? w : d, half = 0.45
  for (const end of [-1, 1]) {
    const a = end < 0 ? -0.5 : len + 0.5, px = along ? x + a : x + 0.5, pz = along ? z + 0.5 : z + a
    box(kit, px, 0, pz, half * 2, 2.6, half * 2, mul(OCHRE, 0.92), { bevel: 0.11, edge: OCHRE, top: mul(PAINT.metal, 0.8), foot: 0.5 })
    box(kit, px, 0, pz, 1.02, 0.34, 1.02, mul(PAINT.metal, 0.75), { bevel: 0.06, foot: 0.6 })
    box(kit, px, 1.62, pz, 0.96, 0.16, 0.96, mul(PAINT.metal, 0.85)) // the collar its hinge hangs on
    // (c along the wall from the post, o out from it, y): a box there
    const at = (c: number, o: number, y: number, long: number, high: number, deep: number, k: RGB, top?: RGB) => box(kit, along ? px + end * c : px + o, y, along ? pz + o : pz + end * c, along ? long : deep, high, along ? deep : long, k, { top, foot: 0.7 })
    for (let i = 0; i < 2; i++) { const c = half + 0.62 + i * 0.98, o = 0.55 + i * 0.05; at(c, o, 0.14, 0.94, 1.85, 0.09, mul(PAINT.metal, 0.62), PAINT.edge); for (const y of [0.3, 1.5]) at(c, o + 0.03, y, 0.94, 0.18, 0.09, mul(OCHRE, 0.85)) }
    for (let i = 0; i < 6; i++) { const t = i / 5; at(half + 0.22 + t * 1.75, 0.68, 1.18 - Math.sin(t * Math.PI) * 0.22, 0.16, i % 2 ? 0.05 : 0.11, 0.05, mul(PAINT.edge, 0.7)) } // the chain
  }
}
