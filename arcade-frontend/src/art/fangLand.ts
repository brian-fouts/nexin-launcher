// Of Fire and Fang pieces for the Terrain page (art brief docs/art/of-fire-and-fang.md, step 4a, deliverable 4):
// ground sets, spruce/oak/birch with their far versions, a river bend, the palisade with a torch, the three nest
// spots and the resource spots, each a small patch in a ring of far forest (the world edge never shows). Everything
// is code-built low-poly geometry wearing CC0 photo textures. Loaded only on the Terrain page.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise2, smoothstep, type FangKind } from './terrainLogic'
import { LIGHT_KEYS, TORCH, lineDistance, palisadeLogs, riverLine, type FangKey } from './fangLogic'
import { TexCache, flameMaterial, foliageMaterial, groundMaterial, photoMaterial, triplanarMaterial, waterMaterial } from './fangMaterials'
import { Forest, limb, treeKits, tris, type TreeSpot } from './fangTrees'

export function rand(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216 }
}
const n3 = (x: number, y: number, z: number, seed = 1) => noise2(x + z * 0.71, y + z * 0.37, seed) * 0.5 + noise2(y * 1.13 + x * 0.29, z + 0.5, seed + 7) * 0.5
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

type Weights = [number, number, number] // meadow, forest floor, mud
type GroundSpec = { inner: number; h: (x: number, z: number) => number; w: (x: number, z: number) => Weights }

/** Gentle rolling ground; far out it rolls a little more (hills under the far forest). */
function baseHeight(x: number, z: number) {
  const r = Math.hypot(x, z)
  return 0.35 * (noise2(x * 0.08, z * 0.08) - 0.5) + 0.12 * (noise2(x * 0.3, z * 0.3, 5) - 0.5) + 3.0 * smoothstep(60, 200, r) * (noise2(x * 0.015, z * 0.015, 9) - 0.3)
}

/** One ground mesh: dense in the middle (`inner` metres), stretching out to 320 m; <= 66k triangles (cto R2: 80k). */
function groundGeometry(spec: GroundSpec): THREE.BufferGeometry {
  const N = 180, k = 0.7, H = spec.inner / 2, R = 320
  const warp = (u: number) => (Math.abs(u) <= k ? (u / k) * H : Math.sign(u) * (H + (R - H) * ((Math.abs(u) - k) / (1 - k)) ** 2))
  const g = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2)
  const p = g.attributes.position as THREE.BufferAttribute
  const mix = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = warp(p.getX(i)), z = warp(p.getZ(i))
    p.setXYZ(i, x, spec.h(x, z), z)
    const w = spec.w(x, z)
    mix.set(w, i * 3)
  }
  g.setAttribute('aMix', new THREE.BufferAttribute(mix, 3))
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

/** A lumpy rock: a merged icosphere pushed in and out by noise (smooth normals, no facets). */
export function rockGeometry(seed: number, detail = 3, lumps = 0.28): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail)
  g.deleteAttribute('normal'); g.deleteAttribute('uv')
  g = mergeVertices(g)
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const d = 1 + lumps * (n3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3, seed) - 0.5) * 2 + 0.08 * (n3(v.x * 4, v.y * 4, v.z * 4 + seed, seed + 3) - 0.5)
    v.multiplyScalar(d)
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.4 // a flatter underside (rocks sit, they don't balance)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

/** A box roughened by noise (quarry blocks, broken masonry tops). `top` > 0 also breaks its top edge down by that much. */
export function roughBox(w: number, h: number, d: number, seed: number, amp: number, top = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w * 2)), Math.max(2, Math.round(h * 2)), Math.max(2, Math.round(d * 2)))
  g.deleteAttribute('normal'); g.deleteAttribute('uv')
  g = mergeVertices(g)
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    x += (n3(x * 0.9, y * 0.9, z * 0.9, seed) - 0.5) * amp
    z += (n3(z * 0.9 + 3, y * 0.9, x * 0.9, seed + 1) - 0.5) * amp
    y += (n3(y * 0.9 + 5, x * 0.9, z * 0.9, seed + 2) - 0.5) * amp * 0.6
    if (top && p.getY(i) > h / 2 - 0.01) y -= top * smoothstep(0.3, 0.8, noise2(x * 0.7 + seed, z * 0.7, seed + 4))
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g
}

function place(g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): THREE.BufferGeometry {
  return g.clone().scale(sx, sy, sz).rotateY(ry).translate(x, y, z)
}

/** A rock [x, y, z, sx, sy, sz, seed, lumps?] (lumps: rockGeometry's, default 0.28; lower is smoother). */
export type RockSpec = [number, number, number, number, number, number, number, number?]
/** Rocks merged into one geometry (each a lumpy rock, scaled, turned by its seed). */
export function rockPile(list: RockSpec[], detail = 3, spans?: [number, number][]): THREE.BufferGeometry {
  const geos = list.map(([x, y, z, sx, sy, sz, seed, lumps]) => place(rockGeometry(seed, detail, lumps ?? 0.28), x, y, z, sx, sy, sz, seed))
  if (spans) { let at = 0; for (const g of geos) { const n = g.attributes.position.count; spans.push([at, n]); at += n } } // each rock's vertex span
  const g = mergeGeometries(geos)!
  geos.forEach((x) => x.dispose())
  return g
}

export type NestKind = 'hollow' | 'crypt' | 'deepwood'
/** Where the nest pieces' meshes go: the Terrain page's piece, or the game's nest group. */
/** `roof` (cave roofs see-through, feedback 6517f251): which of a mesh's vertices are roof or overhang (`true`: all of
 *  them; else [start, count] vertex spans; for rocks, the indices into `list`). The game fades those over your hero
 *  (fangCutaway RoofCut); walls and floors never carry it. */
export type NestSink = {
  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast?: boolean, roof?: true | [number, number][]): unknown
  rocks(list: RockSpec[], mat?: THREE.Material, detail?: number, roof?: true | number[]): unknown
}
/** The Hollow's roof: the shelf (HOLLOW_ROCKS[3]); the lip lumps hang from it and are roof too. */
export const HOLLOW_ROOF_ROCKS = [3]
/** A nest's shape in its own frame: where a sleeper lies (on the ground, deepest in the mouth) and the mouth's
 *  outward direction (x, z): the game turns and places the model by these (art 6.5). */
export type NestShape = { sleep: THREE.Vector3; mouth: THREE.Vector2; plateC: THREE.Vector3; flat: THREE.Vector3 }
const CRYPT = { W: 6.0, D: 7.0, T: 0.5, breach: 4.3, lip: 2.2, z0: 0, floor: -1.6, top: 1.7 } // the crypt's broken front at z0, the body runs north
/** The Hollow's rocks [x, y, z, rx, ry, rz, seed, lumps] (rockGeometry is radius 1): two side rocks 4.5 m apart, the
 *  roof shelf on them, the back rock, two strays. The four big ones are smoother (lumps 0.12: closer to the fitted
 *  caster ellipsoids, fangNests.HOLLOW_CASTERS, 6.5 item 3). */
export const HOLLOW_ROCKS: RockSpec[] = [
  [-4.3, 1.3, -3.8, 1.9, 2.5, 4.0, 22, 0.12], [4.3, 1.2, -3.6, 1.9, 2.4, 3.9, 66, 0.12], [0, 1.4, -9.4, 5.6, 3.2, 2.2, 88, 0.12],
  [0, 2.95, -4.0, 5.6, 0.95, 4.8, 44, 0.12], [-6.9, 0.4, 0.8, 1.2, 0.9, 1.1, 29], [6.7, 0.3, 1.1, 0.9, 0.7, 0.9, 31],
]
/** Two rock lumps hanging from the roof shelf's front edge (step 11 task 6, 6c reviews): they break the straight top
 *  lip, and the west one covers the dark corner between the shelf and the west side rock (seen as a black notch from
 *  the game camera). Same [x, y, z, rx, ry, rz, seed, lumps] as HOLLOW_ROCKS; undersides >= 2.0 m (the doorway's
 *  headroom). Drawn only: in the game the Hollow casts nothing (its HOLLOW_CASTERS proxies do), so the shade is
 *  unchanged (SH7). */
export const HOLLOW_LIP_LUMPS: RockSpec[] = [[-2.05, 2.42, 0.6, 0.95, 0.42, 0.75, 71, 0.22], [1.05, 2.55, 0.5, 0.6, 0.45, 0.5, 73, 0.22]]
/** Where the sleeper lies in each piece (local z; the mouth opens toward +z): deep under the capstone / roof, its feet
 *  >= 2 m past the noon sun's edge (art 6.5 ruling 2026-12-18: shade beats seeing the sleeper). */
const HOLLOW_SLEEP_Z = -5.4, CRYPT_SLEEP_Z = -4.8
export const NEST_SLEEP = { hollow: HOLLOW_SLEEP_Z, crypt: CRYPT_SLEEP_Z }
/** The Hollow's cave floor colour (live round 1): as light as the lit rock and ground, so where the server has sun the
 *  floor reads sunlit; shade on it is the drawn shadow only. fangNestParts.test: luma >= HOLLOW_FLOOR_MIN_LUMA. */
export const HOLLOW_FLOOR_TINT = '#ffffff', HOLLOW_FLOOR_MIN_LUMA = 0.7
/** The Hollow's cave floor outlines in its frame [x, z] (z toward the mouth; live round 2, owner's roofed doorway
 *  2026-12-18). The rock-coloured plate out to under the lip: an irregular rock outline (two wobbles, rounded ends that
 *  curl back under the side rocks; no octagon corners). The dark floor: the roofed doorway (fangShade DOOR_*: z 0 to
 *  -3.4, |x| <= 2.1, shade at every sun) and the ground behind it that the server shades at all 72 buckets; it never
 *  leaves those (fangHollowFloor.test). */
export const HOLLOW_LIT_FLOOR: [number, number][] = (() => {
  const pts: [number, number][] = [[-3.6, -7.6]]
  for (let i = 0; i <= 40; i++) {
    const x = -3.6 + (7.2 * i) / 40, e = Math.min(1, Math.max(0, Math.abs(x) - 2.3) / 1.3) // 0 inside, 1 at the plate's ends
    pts.push([x, 0.44 + 0.1 * Math.sin(x * 2.3 + 0.6) + 0.05 * Math.sin(x * 5.3 + 1.1) - 1.6 * (1 - Math.sqrt(1 - e * e))])
  }
  pts.push([3.6, -7.6])
  return pts
})()
export const HOLLOW_DARK_FLOOR: [number, number][] = (() => {
  const W = 2.06, back = -3.6, side = (z: number) => W - 0.1 * (1 + Math.sin(z * 2.3 + 0.4)) - 0.05 * (1 + Math.sin(z * 5.7)) // a soft, never-straight side
  const pts: [number, number][] = [[-3.6, -7.0], [-3.6, back - 0.1]]
  for (let k = 0; k <= 4; k++) { const a = (k / 4) * (Math.PI / 2); pts.push([-W - (3.6 - W) * Math.cos(a), back + 0.12 * Math.sin(a)]) } // round inner corner
  for (let z = back + 0.3; z < -0.15; z += 0.1) pts.push([-side(z), z]) // 0.1 m steps: a smooth wavy side, no zigzag
  for (let i = 0; i <= 16; i++) { const x = -W + (2 * W * i) / 16; pts.push([x * 0.97, -0.06 - 0.06 * (1 + Math.sin(x * 2.6 + 0.9)) - 0.4 * (Math.abs(x) / W) ** 6]) }
  for (let z = -0.3; z > back + 0.15; z -= 0.1) pts.push([side(z), z])
  for (let k = 4; k >= 0; k--) { const a = (k / 4) * (Math.PI / 2); pts.push([W + (3.6 - W) * Math.cos(a), back + 0.12 * Math.sin(a)]) }
  pts.push([3.6, back - 0.1], [3.6, -7.0])
  return pts
})()
/** The root hollow's mound (section 18 wish b, section 19 rework): a bank of earth round the den centre `c` (ellipse
 *  DEN_MOUND.rf x rs along `flat` x `side`), open over the way in (-flat), DEN_MOUND.h high (+back at the back), its
 *  crest lumpy (two noise octaves along and across, the crest line wandering), its outer flank wide enough to show
 *  past the roof's edge from the game camera. Tapers into the ground at its ends and feet. Vertex colour = DEN_MOUND.tone
 *  (+-12% mottle; ridge x lighter, warmer on the crest and upper outer slope): the soil material darkens the mound to the forest floor's earth and lays leaf litter on its top
 *  (fangMaterials litter), and fangScene keeps it out of the shadow map (SH7). `at(a, t)` = the surface point at arc
 *  angle a, across t (0 inner foot .. 1 outer foot), for the roots that cross it. */
export const DEN_MOUND = { h: 0.95, w: 1.35, rf: 2.3, rs: 2.9, gap: 0.82, back: 0.25, top: 1.45, tone: 0.56, ridge: 1.27 }
export function rootMound(c: THREE.Vector3, flat: THREE.Vector3, side: THREE.Vector3): { g: THREE.BufferGeometry; a1: number; at: (a: number, t: number) => THREE.Vector3 } {
  const A = 64, W = 12, M = DEN_MOUND, pos: number[] = [], col: number[] = [], idx: number[] = []
  const a1 = Math.acos(-M.gap), a0 = -a1 // the arc that is not the way in (cos(a) >= -gap; the way in is -flat)
  const crestAt = (a: number) => 0.42 + 0.12 * (noise2(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 47) - 0.5) * 2 // the crest wanders across the bank
  const at = (a: number, t: number) => {
    const end = Math.min(1, (a1 - Math.abs(a)) / 0.3) // a short taper: the ridge runs on beside the mouth (section 20)
    const rag = 1 + 0.1 * (noise2(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 43) - 0.5) * 2
    const dir = flat.clone().multiplyScalar(Math.cos(a) * M.rf * rag).addScaledVector(side, Math.sin(a) * M.rs * rag)
    const out = dir.clone().normalize()
    const crest = crestAt(a)
    const prof = t < crest ? Math.sin((Math.PI / 2) * (t / crest)) : Math.max(0, Math.cos((Math.PI / 2) * Math.min(1, (t - crest) / (1 - crest)))) ** 0.8 // steep inside, long outer flank
    const p = c.clone().add(dir).addScaledVector(out, (t - 0.3) * 2 * M.w) // inner foot clear of the den bowl, a long outer flank
    const lump = 1 + 0.32 * (noise2(p.x * 1.1, p.z * 1.1, 51) - 0.5) * 2 + 0.18 * (noise2(p.x * 2.7, p.z * 2.7, 53) - 0.5) * 2 // lumps and clods
    const h = M.top * Math.tanh((M.h * (1 + M.back * Math.cos(a)) * lump * Math.sqrt(Math.max(0, end))) / M.top) // a soft cap: stays with the roof cut
    return p.setY(h * Math.max(0, prof) - 0.05) // feet just under the ground: no seam
  }
  for (let i = 0; i <= A; i++) {
    const a = a0 + ((a1 - a0) * i) / A
    for (let j = 0; j <= W; j++) {
      const p = at(a, j / W)
      pos.push(p.x, p.y, p.z)
      // section 20: the ridge and upper outer slope dry and lighter (ochre-brown litter, M.ridge over the slope), fading
      // to the floor's tone down the outer slope: a dark foot under a lighter ridge. The inner slope keeps the tone.
      const t = j / W, c0 = crestAt(a), up = t < c0 ? smoothstep(c0 - 0.08, c0, t) : 1 - smoothstep(c0 + 0.08, c0 + 0.4, t)
      const v = M.tone * (1 + 0.12 * (noise2(p.x * 1.7, p.z * 1.7, 57) - 0.5) * 2), k = 1 + (M.ridge - 1) * up
      col.push(v * k, v * k * (0.98 - 0.05 * up), v * k * (0.95 - 0.17 * up))
    }
  }
  for (let i = 0; i < A; i++) for (let j = 0; j < W; j++) {
    const k = i * (W + 1) + j
    idx.push(k, k + W + 1, k + 1, k + 1, k + W + 1, k + W + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  // faces up and out: flip the winding if this ring came out facing down
  g.computeVertexNormals()
  const n = g.attributes.normal as THREE.BufferAttribute
  if (n.getY(Math.floor(A / 2) * (W + 1) + Math.floor(W / 2)) < 0) { const ix = g.index!.array as Uint32Array | Uint16Array; for (let q = 0; q < ix.length; q += 3) { const t = ix[q + 1]; ix[q + 1] = ix[q + 2]; ix[q + 2] = t } g.computeVertexNormals() }
  return { g: g.toNonIndexed(), a1, at }
}
/** A cave floor patch for `poly` ([x, z] outline, local frame): the outline resampled every 0.15 m and pushed in or out
 *  by up to CAVE_EDGE.rag along its normal (two noise octaves: an irregular, rounded edge, no straight run or step),
 *  then a skirt CAVE_EDGE.skirt (+-40%) wide outside it whose vertex alpha runs 1 -> 0: the stone thins out into the
 *  ground instead of ending on a line (section 18 wish a). Lies flat at y 0. `inside`: the whole patch, skirt
 *  included, stays within `poly` (the Hollow's dark floor: only on ground the server has in shade, SH7). */
/** Marks a flat floor to lie `lift` m over the map's ground wherever it is placed (fangNestModels.drapeFloors): on
 *  sloped ground a flat slab dips under the terrain, whose triangles then cut it in straight, stepped edges. */
export function drape(g: THREE.BufferGeometry, lift: number) { g.userData.drape = lift; return g.translate(0, lift, 0) }
export const CAVE_EDGE = { step: 0.15, rag: 0.22, skirt: 0.5, cell: 0.5 }
/** Splits a non-indexed position-only geometry's triangles at their longest edge until none is longer than `max`. */
export function splitLong(g: THREE.BufferGeometry, max: number) {
  const src = g.attributes.position.array as Float32Array, out: number[] = [], stack: number[][] = []
  for (let i = 0; i < src.length; i += 9) stack.push(Array.from(src.subarray(i, i + 9)))
  while (stack.length) {
    const t = stack.pop()!, P = [0, 3, 6].map((k) => t.slice(k, k + 3))
    const len = [0, 1, 2].map((k) => Math.hypot(...[0, 1, 2].map((c) => P[k][c] - P[(k + 1) % 3][c])))
    const k = len.indexOf(Math.max(...len))
    if (len[k] <= max) { out.push(...t); continue }
    const a = P[k], b = P[(k + 1) % 3], c = P[(k + 2) % 3], m = [0, 1, 2].map((q) => (a[q] + b[q]) / 2)
    stack.push([...a, ...m, ...c], [...m, ...b, ...c]) // same winding as a, b, c
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return g
}
/** Point in polygon (even-odd), [x, z] outline. */
export function inPoly(poly: [number, number][], x: number, z: number) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
export function caveFloor(poly: [number, number][], seed: number, inside = false): THREE.BufferGeometry {
  const pts: [number, number][] = []
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CAVE_EDGE.step))
    for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n])
  }
  let area = 0
  for (let i = 0; i < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length]; area += ax * bz - bx * az }
  const out = Math.sign(area) || 1, N = pts.length
  const normal = (i: number): [number, number] => {
    const [ax, az] = pts[(i + N - 1) % N], [bx, bz] = pts[(i + 1) % N], l = Math.hypot(bx - ax, bz - az) || 1
    return [((bz - az) / l) * out, (-(bx - ax) / l) * out] // the outward side
  }
  const rag = (x: number, z: number, s: number) => (noise2(x * 0.9, z * 0.9, s) - 0.5) * 2 * 0.7 + (noise2(x * 2.3, z * 2.3, s + 3) - 0.5) * 2 * 0.3
  const edge: [number, number][] = [], rim: [number, number][] = []
  for (let i = 0; i < N; i++) {
    const k = inside ? 0.5 : 1 // inside: half as wide (its back wings are 1.5 m across: a full inset would fold them)
    const [x, z] = pts[i], [nx, nz] = normal(i), w = k * CAVE_EDGE.skirt * (1 + 0.4 * rag(x + 7, z - 3, seed + 11))
    const d = inside ? -w - k * CAVE_EDGE.rag * (1 + rag(x, z, seed)) / 2 : CAVE_EDGE.rag * rag(x, z, seed)
    if (!inside) { edge.push([x + nx * d, z + nz * d]); rim.push([x + nx * (d + w), z + nz * (d + w)]); continue }
    // inside: where the outline folds (its front corners) an inset can cross it: shrink the offset until it is in
    const at = (o: number): [number, number] => { for (let t = 1; t > 0.01; t *= 0.6) { const q: [number, number] = [x + nx * o * t, z + nz * o * t]; if (inPoly(poly, q[0], q[1])) return q } return [x, z] }
    edge.push(at(d)); rim.push(at(d + w))
  }
  const inner = new THREE.ShapeGeometry(new THREE.Shape(edge.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).toNonIndexed()
  inner.deleteAttribute('uv'); inner.deleteAttribute('normal')
  splitLong(inner, CAVE_EDGE.cell) // inner vertices, so a draped floor follows the ground inside too, not only at its edge
  const sp: number[] = []
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = edge[i], b = edge[j], c = rim[j], d = rim[i]
    for (const t of [[a, d, c], [a, c, b]]) {
      const [p0, p1, p2] = t, up = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) < 0 // faces +y
      for (const [x, z] of up ? t : [p0, p2, p1]) sp.push(x, 0, z)
    }
  }
  const skirt = new THREE.BufferGeometry()
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3))
  const rimSet = Array.from({ length: N }, (_, i) => new Set([rim[i], rim[(i + 1) % N]].map(([x, z]) => `${Math.fround(x).toFixed(5)},${Math.fround(z).toFixed(5)}`)))
  const g = mergeGeometries([inner, skirt])!
  const n = g.attributes.position.count, ni = inner.attributes.position.count, col = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const k = i - ni, q = k >= 0 ? Math.floor(k / 6) : -1
    const outer = q >= 0 && rimSet[q].has(`${g.attributes.position.getX(i).toFixed(5)},${g.attributes.position.getZ(i).toFixed(5)}`)
    col.set([1, 1, 1, outer ? 0 : 1], i * 4)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4))
  const nrm = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) nrm[i * 3 + 1] = 1
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  inner.dispose(); skirt.dispose()
  return g
}
/** The Crypt's blocking footprints in its own frame (art 6.5 / N12 round 3: the server occluders, model +- 0.3 m):
 *  [x0, z0, x1, z1, h]. The crypt roof is overhead (never a box): the way in stays open. The Hollow casts and blocks
 *  from one fitted ellipsoid per rock instead (fangNests.HOLLOW_CASTERS, 6b live round 1: no box shadow bands). */
export const NEST_BOXES: Record<'crypt', [number, number, number, number, number][]> = {
  crypt: [[-3.0, -7.0, -2.5, 0, 3.9], [2.5, -7.0, 3.0, 0, 3.6], [-3.0, -7.0, 3.0, -6.5, 3.8], [-3.0, -0.5, -2.15, 0, 2.8], [2.15, -0.5, 3.0, 0, 2.1], [3.0, -3.6, 5.0, -1.2, 1.2]],
}
/** The game's deep-wood lift: on the map's flat ground (no pit) the plate and trunk stand this much higher, so the
 *  root hollow's mouth keeps its stoop height. */
export const DEEPWOOD_LIFT = 2.6
/** With the root hollow's roof cut (art 16), its bark and earth below this height (m over the ground) stay: the root
 *  stubs and the trunk's low end keep the den's outline, as the Hollow and the Crypt keep their walls. */
export const DEN_KEEP_M = 1.5

/** The three nest spots' own geometry (art 4a: the cave under a rock shelf, the ruined crypt, the fallen giant's root
 *  hollow), shared by the Terrain page and the game (art 6.5). `game`: on flat ground (the crypt's floor raised to the
 *  ground without its steps, the root plate lifted); `r` the piece's random stream (the roots use it). */
export function nestParts(kind: NestKind, tex: TexCache, sink: NestSink, r: () => number, game = false): NestShape {
  const none = v3(0, 0, 0)
  switch (kind) {
    case 'hollow': {
  // art 6.5 / N12 (2026-12-18): side rocks 4.5 m apart (>= 4.2, two nav cells) and a 4.6 m wide cave behind them, so
  // two attackers fit abreast all the way to the sleeper; the roof shelf rests on both and covers the cave
  const rock = triplanarMaterial(tex, 'rock_diff.jpg', 'rock_nor.jpg', 3.0, { topMoss: 0.7, key: 'rock' })
  sink.rocks(HOLLOW_ROCKS, rock, undefined, HOLLOW_ROOF_ROCKS)
  sink.rocks(HOLLOW_LIP_LUMPS, rock, undefined, true)
  // the inside of the cave: its rock floor, walls and roof seen through the mouth, darker (no sky reaches in). 6.5 item
  // 3: its floor runs out to the capstone's lip (z 0.6, 2.7 m up), so from the game camera the front reads as a dark
  // doorway the lip's height, not capstone down to the meadow
  const cave = triplanarMaterial(tex, 'rock_diff.jpg', 'rock_nor.jpg', 3.0, { tint: '#3c3836', key: 'rock-inner' })
  cave.side = THREE.BackSide
  // it goes with the roof (art 16: with the shelf faded it reads as a black hole; the side rocks are the walls you see)
  sink.mesh(new THREE.BoxGeometry(4.6, 3.0, 7.6).translate(0, 1.4, -4.4), cave, false, true)
  // the cave's floor (live round 1, art rule SH7: what looks shaded must be shaded): bare rock in the ordinary rock
  // colour out to just under the lip, where low sun reaches it, so it reads sunlit in sun and shaded only by the drawn
  // shadow; the dark floor only on ground in server shade at all 72 buckets (HOLLOW_DARK_FLOOR, fangNests test). Both
  // run on under the side rocks, so the rocks frame the doorway; soft wavy fronts (no sawtooth, no straight band)
  // section 18 wish a: irregular, soft edges (caveFloor: a ragged outline whose stone thins out into the ground) and
  // stone variation (STONES_GLSL), so it reads as a cave floor, not paving
  const floorMat = (tint: string, key: string) => Object.assign(triplanarMaterial(tex, 'rock_diff.jpg', 'rock_nor.jpg', 3.0, { tint, key, stones: true }), { vertexColors: true, transparent: true, depthWrite: false })
  const lit = floorMat(HOLLOW_FLOOR_TINT, 'rock-floor')
  sink.mesh(drape(caveFloor(HOLLOW_LIT_FLOOR, 5), 0.03), lit, false)
  const dark = floorMat('#2a2624', 'rock-floor-dark')
  sink.mesh(drape(caveFloor(HOLLOW_DARK_FLOOR, 9, true), 0.04), dark, false, true) // roof cut: the rock floor under it shows (art 16)
      return { sleep: v3(0, 0, HOLLOW_SLEEP_Z), mouth: new THREE.Vector2(0, 1), plateC: none, flat: none }
    }
    case 'crypt': {
  const stone = triplanarMaterial(tex, 'crypt_diff.jpg', 'crypt_nor.jpg', 2.5, { topMoss: 0.8, key: 'crypt' })
  const g: THREE.BufferGeometry[] = []
  const { W, D, z0, floor, top } = CRYPT
  const up = game ? -floor : 0 // in the game the floor sits on the map's ground (no pit, no steps)
  const wall = (x: number, z: number, w: number, d: number, y0: number, y1: number, seed: number, broken = 0.7) => g.push(roughBox(w, y1 - y0, d, seed, 0.06, broken).translate(x, (y0 + y1) / 2, z))
  const T = CRYPT.T, B = CRYPT.breach / 2 // art 6.5 / N12: the front wall is broken out 4.3 m wide, the nave behind 5 m
  wall(-W / 2 + T / 2, z0 - D / 2, T, D, floor - 0.4, top, 41) // west
  wall(W / 2 - T / 2, z0 - D / 2, T, D, floor - 0.4, top - 0.3, 43, 1.1) // east, more broken
  wall(0, z0 - D + T / 2, W, T, floor - 0.4, top + 0.5, 45) // back gable wall
  // what is left of the front wall: a broken stub at each corner, outside the breach
  wall(-(B + W / 2) / 2, z0 - T / 2, W / 2 - B, T, floor - 0.4, top - 0.5, 47, 1.0)
  wall((B + W / 2) / 2, z0 - T / 2, W / 2 - B, T, floor - 0.4, top - 1.2, 49, 1.0)
  // the wall still standing over the breach (it gave way below, 2.2 m up): the noon sun stops 1.9 m inside
  wall(0, z0 - T / 2, W - 0.2, T, floor + CRYPT.lip, top + 0.9, 50, 0.3) // up into the gable, under the roof
  // roof: both halves of the gable from the front wall back; the east half broken short (the north-east corner is
  // open to the sky), a fallen slab leaning on the east wall outside
  g.push(roughBox(W / 2 + 0.5, 0.26, D * 0.92, 55, 0.05).rotateZ(0.42).translate(-W / 4 - 0.05, top + 0.55, z0 - D * 0.46))
  g.push(roughBox(W / 2 + 0.5, 0.26, D * 0.6, 56, 0.08).rotateZ(-0.42).translate(W / 4 + 0.05, top + 0.55, z0 - D * 0.3))
  g.push(roughBox(2.6, 0.24, 2.2, 57, 0.05).rotateZ(-0.9).rotateY(0.2).translate(W / 2 + 0.9, -0.2, z0 - 2.4))
  // steps down to the door, between two retaining walls
  if (!game) for (let i = 0; i < 6; i++) { const y = -0.27 * i, h = y - floor; g.push(new THREE.BoxGeometry(1.5, h, 0.58).translate(0, y - h / 2, z0 + 3.2 - i * 0.58)) }
  if (!game) { wall(-1.05, z0 + 1.7, 0.4, 3.4, -2.0, 0.25, 59, 0.15); wall(1.05, z0 + 1.7, 0.4, 3.4, -2.0, 0.25, 61, 0.15) }
  const flatG = g.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => { x.deleteAttribute('uv'); return x })
  // the roof: the wall over the breach (an overhang over the way in) and both roof halves, pieces 5-7 of `g`
  const roof: [number, number][] = []
  let at = 0
  flatG.forEach((x, i) => { const n = x.attributes.position.count; if (i >= 5 && i <= 7) roof.push([at, n]); at += n })
  sink.mesh(mergeGeometries(flatG)!.translate(0, up, 0), stone, true, roof)
  g.forEach((x) => x.dispose())
  const dark = triplanarMaterial(tex, 'crypt_diff.jpg', 'crypt_nor.jpg', 2.5, { tint: '#2e2a28', key: 'crypt-inner' })
  dark.side = THREE.BackSide
  sink.mesh(new THREE.BoxGeometry(W - 1.0, top - floor + 0.2, D - 1.0).translate(0, (top + floor) / 2 + up, z0 - D / 2), dark, false, true) // roof cut: the stone walls inside show (art 16)
  // rubble from the breach, either side of the way in (never in it)
  sink.rocks([[-(B + 0.9), 0, 0.9, 0.55, 0.35, 0.5, 63], [B + 0.8, 0, 1.4, 0.45, 0.3, 0.45, 65], [-(B + 0.4), 0, 0.4, 0.35, 0.25, 0.3, 67]], stone, 2)
      return { sleep: v3(0, 0, CRYPT_SLEEP_Z), mouth: new THREE.Vector2(0, 1), plateC: none, flat: none }
    }
    case 'deepwood': {
      const lift = game ? DEEPWOOD_LIFT : 0
  const bark = photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg')
  bark.userData.fangCutKeep = DEN_KEEP_M // roof cut: the root stubs and the trunk's low end stay (art 16)
  const soil = triplanarMaterial(tex, 'mud_diff.jpg', 'mud_nor.jpg', 2.35, { roughness: 0.95, key: 'soil', litter: 1 })
  soil.vertexColors = true // white on the plate; the mound's darker tone (rootMound) picks its earth and leaf litter
  soil.userData.fangShadowWhite = true // only the white (plate) part casts: the mound casts nothing (SH7, fangScene.buildNests)
  soil.userData.fangCutKeep = DEN_KEEP_M
  soil.color.setScalar(1.7) // fresh torn earth reads lighter than the trodden bank mud
  // the fallen giant: its root end rests high on the torn-up root plate, the crown end on the ground far behind
  const base = v3(-1.0, 2.2 + lift, -1.4), tip = v3(11, 0.6, -14) // falls to the north-east: the plate faces the south-west sun
  const dir = tip.clone().sub(base).normalize()
  const flat = v3(dir.x, 0, dir.z).normalize(), side = v3(-flat.z, 0, flat.x)
  sink.mesh(limb(base.clone().addScaledVector(dir, 0.2), tip, 0.8, 0.35, 12, 2.0, 4), bark, true, true) // the den's roof
  // the root plate: a ragged disc of earth 5 m across stood on edge where the tree tore out, its foot lifted off
  // the ground so a dark way in opens under it
  const R = 2.5, plateC = v3(base.x - flat.x * 0.5, 2.8 + lift, base.z - flat.z * 0.5)
  const plate = rootPlate(R, 0.75, 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), flat.clone().negate())).translate(plateC.x, plateC.y, plateC.z)
  // section 19: the root mound rides in the plate's mesh (one draw call, same soil): the plate is white in the vertex
  // colour, the mound darker; only the plate's span is roof (the mound stays, as before)
  const plateFlat = plate.toNonIndexed(), plateN = plateFlat.attributes.position.count
  plateFlat.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(plateN * 3).fill(1), 3))
  const mound = game ? rootMound(plateC.clone().addScaledVector(flat, 1.5).setY(0), flat, side) : null
  sink.mesh(mound ? mergeGeometries([plateFlat, mound.g])! : plateFlat, soil, true, [[0, plateN]]) // overhangs the way in
  plate.dispose()
  if (mound) mound.g.dispose()
  // roots: out of the plate's face and rim, arching out and drooping to the earth; thick near the middle
  const roots: THREE.BufferGeometry[] = []
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + r() * 0.25, rr = R * (0.35 + 0.6 * r())
    const radial = side.clone().multiplyScalar(Math.cos(a)).add(v3(0, Math.sin(a), 0))
    const on = plateC.clone().addScaledVector(radial, rr).addScaledVector(flat, -0.3)
    const mid = on.clone().addScaledVector(radial, 0.3 + r() * 0.35).addScaledVector(flat, -(0.25 + r() * 0.35)).add(v3(0, -0.25, 0))
    const end = mid.clone().addScaledVector(radial, 0.1 + r() * 0.25).addScaledVector(flat, -(0.05 + r() * 0.25)).add(v3(0, -(0.9 + r() * 1.1), 0))
    if (end.y < 0.05) end.y = 0.05 + r() * 0.2
    const th = 0.07 + (1 - rr / R) * 0.12
    if (game && Math.sin(a) < -0.15) continue // in the game no root hangs across the way in: the camera sees the sleeper (art 6.5)
    roots.push(limb(on, mid, th, th * 0.6, 5, 1.0), limb(mid, end, th * 0.6, th * 0.15, 5, 1.0))
  }
  // and a ragged fringe of hair roots hanging over the way in
  for (let i = 0; i < 16; i++) {
    const x = (i / 15 - 0.5) * 2.6, from = plateC.clone().addScaledVector(side, x).add(v3(0, -R * 0.86 + Math.abs(x) * 0.25, 0)).addScaledVector(flat, -0.35)
    const hang = game ? 0.12 + r() * 0.18 : 0.3 + r() * 0.4 // in the game short, so the camera sees the sleeper under them (art 6.5)
    roots.push(limb(from, from.clone().add(v3((r() - 0.5) * 0.15, -hang, 0)).addScaledVector(flat, -0.08), 0.03, 0.008, 4, 1.0))
  }
  // root stubs round the den's rim (art 16): low enough to stay when the roof is cut (DEN_KEEP_M), so the den's
  // outline still reads with the plate and trunk gone, as the Hollow and Crypt keep their walls; none across the way in
  if (game) {
    const rs = rand(97), c = plateC.clone().addScaledVector(flat, 1.5).setY(0)
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.2 + rs() * 0.25, dir = flat.clone().multiplyScalar(Math.cos(a) * 1.5).addScaledVector(side, Math.sin(a) * 1.9)
      if (Math.cos(a) < -0.55) continue // the mouth (-flat): left open
      const foot = c.clone().add(dir.clone().multiplyScalar(1.05)), h = 0.45 + rs() * 0.75
      const top = c.clone().add(dir.clone().multiplyScalar(0.92)).setY(h) // leaning in over the den
      const th = 0.12 + rs() * 0.08
      roots.push(limb(foot, top, th, th * 0.55, 6, 1.0))
    }
  }
  // section 19: a few roots crossing the mound, from inside the den over the crest and down its outer flank into
  // the ground, lying on the earth (<= 0.11 m thick: no shade the server lacks to speak of, under DEN_KEEP_M)
  if (mound) {
    const rc = rand(131)
    for (const a of [-0.62, 0.15, 0.48, 1.7, -1.55]) {
      const aa = Math.max(-mound.a1 + 0.5, Math.min(mound.a1 - 0.5, a + (rc() - 0.5) * 0.2)), th = 0.07 + rc() * 0.04
      const pts = [0.08, 0.25, 0.42, 0.6, 0.8, 1.02].map((t, k) => mound.at(aa + (t - 0.4) * (rc() - 0.5) * 0.25, t).add(v3(0, th * (k === 5 ? -0.6 : 0.5), 0)))
      for (let k = 0; k + 1 < pts.length; k++) roots.push(limb(pts[k], pts[k + 1], th * (1 - k * 0.12), th * (1 - (k + 1) * 0.12), 5, 1.0))
    }
  }
  sink.mesh(mergeGeometries(roots)!, bark, true, true) // hang from the plate: they go with it
  roots.forEach((g) => g.dispose())
  // the den: a dark hollow under the plate and the trunk, its mouth about 1.8 m wide and 1.3 m high: a human stoops in
  const den = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.4, 1.5, 1.8)
  // in the game the den runs deeper under the trunk: the sleeper lies 1.5 m behind the plate's face (art 6.5)
  const denC = plateC.clone().addScaledVector(flat, game ? 1.5 : 0.5).add(v3(0, game ? -plateC.y : -4.05, 0))
  den.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), flat)).translate(denC.x, denC.y, denC.z)
  sink.mesh(den, new THREE.MeshStandardMaterial({ color: '#120e0b', roughness: 1, side: THREE.BackSide }), false, true) // roof cut: no dark arc left (art 16)
      return { sleep: v3(denC.x, 0, denC.z), mouth: new THREE.Vector2(-flat.x, -flat.z), plateC, flat }
    }
  }
}

export type FangView = { camera: [number, number, number]; target: [number, number, number]; radius: number }

/** Spots for a ring of far forest round a piece (between `from` and `to` metres), clumped, deterministic. */
function forestRing(from: number, to: number, seed: number, step = 7): TreeSpot[] {
  const out: TreeSpot[] = []
  const r = rand(seed)
  for (let z = -to; z <= to; z += step) for (let x = -to; x <= to; x += step) {
    const jx = x + (r() - 0.5) * step, jz = z + (r() - 0.5) * step
    const d = Math.hypot(jx, jz)
    if (d < from || d > to) continue
    if (noise2(jx * 0.03, jz * 0.03, seed) < 0.3) continue // clearings
    const pick = r()
    out.push({ kind: pick < 0.5 ? 'spruce' : pick < 0.78 ? 'oak' : 'birch', x: jx, y: baseHeight(jx, jz) - 0.2, z: jz, scale: 0.85 + r() * 0.35, rot: r() * 6.28 })
  }
  return out
}

export class FangLand {
  readonly group = new THREE.Group()
  /** Flame positions: the light pool lights the nearest (cto L1). */
  readonly torches: THREE.Vector3[] = []
  view: FangView = { camera: [0, 12, 26], target: [0, 1, 0], radius: 30 }
  /** Resolves when textures are in and the far trees are baked (the page shows the piece complete). */
  readonly ready: Promise<void>
  private tex = new TexCache()
  private owned: { dispose(): void }[] = []
  private forests: Forest[] = []
  private flames: THREE.ShaderMaterial[] = []
  private flameMeshes: THREE.Object3D[] = []
  private waters: ReturnType<typeof waterMaterial>[] = []
  private trees: ReturnType<typeof treeKits>
  private disposed = false

  /** Every tree of the piece (near, far-marked and the forest ring), for the budget counts. */
  readonly spots: TreeSpot[] = []

  constructor(readonly kind: FangKind, renderer: THREE.WebGLRenderer) {
    const spots = this.spots
    const spec = this.build(kind, spots)
    const ground = new THREE.Mesh(groundGeometry(spec), groundMaterial(this.tex))
    ground.receiveShadow = true
    this.add(ground)
    spots.push(...forestRing(Math.max(55, spec.inner * 0.9), 170, 77))
    for (const s of spots) if (s.y === undefined || Number.isNaN(s.y)) s.y = spec.h(s.x, s.z) - 0.2
    // the far trees are baked from the textured near trees once every photo has arrived
    this.trees = treeKits(renderer, this.tex)
    this.ready = this.trees.baked.then(() => {
      if (this.disposed) return
      const f = new Forest(this.trees.kits, spots)
      this.forests.push(f)
      this.group.add(f.group)
    })
  }

  /** Triangles drawn by the piece's own meshes (instanced counted per instance), ground separately; trees not included. */
  stats(): { ground: number; props: number } {
    let ground = 0, props = 0
    this.group.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const n = tris(m.geometry) * ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1)
      if ((m.material as THREE.Material).customProgramCacheKey?.() === 'fang-ground') ground += n
      else props += n
    })
    return { ground, props }
  }

  private add<T extends THREE.Object3D>(o: T, cast = false, receive = true): T {
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = receive } })
    this.group.add(o)
    o.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) { this.owned.push(m.geometry); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => this.owned.push(x)) }
    })
    return o
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true): THREE.Mesh {
    return this.add(new THREE.Mesh(geo, mat), cast)
  }

  private sink(): NestSink {
    return { mesh: (g, m, c) => this.mesh(g, m, c), rocks: (l, m, d) => this.rocks(l, m, d) }
  }

  private rocks(list: RockSpec[], mat?: THREE.Material, detail = 3) {
    const m = mat ?? triplanarMaterial(this.tex, 'rock_diff.jpg', 'rock_nor.jpg', 3.0, { topMoss: 0.6, key: 'rock' })
    this.mesh(rockPile(list, detail), m)
  }

  /** Bracken (autumn fern) clumps: arching fronds of the scanned fern card, green going rust-brown to the tips. */
  private ferns(spots: [number, number, number, number][]) {
    const clump = fernClump(3)
    const inst = new THREE.InstancedMesh(clump, foliageMaterial(this.tex, 'fern_frond.png'), spots.length)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion()
    spots.forEach(([x, y, z, s], i) => inst.setMatrixAt(i, m.compose(v3(x, y, z), q.setFromAxisAngle(v3(0, 1, 0), x * 3.1 + z), v3(s, s, s))))
    this.add(inst, true)
  }

  /** A bush: leaf clusters on a dome. */
  private bushGeometry(seed: number, radius: number, height: number, clusters: number): THREE.BufferGeometry {
    const r = rand(seed)
    const cards: THREE.BufferGeometry[] = []
    for (let i = 0; i < clusters; i++) {
      const a = r() * Math.PI * 2, e = r() * 1.2
      const c = v3(Math.cos(a) * Math.cos(e) * radius * 0.75, 0.25 + Math.sin(e) * height * 0.7, Math.sin(a) * Math.cos(e) * radius * 0.75)
      const yaw = r() * Math.PI
      for (let k = 0; k < 3; k++) {
        const g = new THREE.PlaneGeometry(radius * 1.1, radius * 1.1)
        if (k === 2) g.rotateX(-Math.PI / 2)
        else g.rotateY(yaw + k * Math.PI / 2)
        cards.push(g.translate(c.x, c.y, c.z))
      }
    }
    const g = mergeGeometries(cards)!
    cards.forEach((x) => x.dispose())
    const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) - height * 0.3, p.getZ(i)).normalize(); v.y += 0.4; v.normalize(); n.setXYZ(i, v.x, v.y, v.z) }
    return g
  }

  /** A torch on a post (<= 200 triangles, cto R2): pine post, iron basket, pitch rag, flame; lit from Dusk. */
  private torch(x: number, y: number, z: number) {
    const t = torchParts()
    const iron = new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.6, roughness: 0.55 })
    this.mesh(t.post.translate(x, y, z), photoMaterial(this.tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg'))
    this.mesh(t.iron.translate(x, y, z), iron)
    this.mesh(t.rag.translate(x, y, z), new THREE.MeshStandardMaterial({ color: '#1c1612', roughness: 0.95 }))
    const fm = flameMaterial()
    this.flames.push(fm)
    const flame = new THREE.Mesh(t.flame, fm)
    flame.position.set(x, y, z)
    flame.renderOrder = 2
    this.add(flame, false, false)
    this.flameMeshes.push(flame)
    this.torches.push(v3(x, y + TORCH.flame + 0.25, z))
  }

  /** A pond or river surface from a centre line (metres): across/along UVs, flow direction, shallows by the banks. */
  private waterRibbon(line: [number, number][], half: number, y: number) {
    const pts: THREE.Vector2[] = []
    for (let i = 0; i + 1 < line.length; i++) {
      const a = new THREE.Vector2(...line[i]), b = new THREE.Vector2(...line[i + 1])
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 1.0))
      for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n))
    }
    pts.push(new THREE.Vector2(...line[line.length - 1]))
    const across = 8
    const pos: number[] = [], uv: number[] = [], flow: number[] = [], col: number[] = [], idx: number[] = []
    const deep = new THREE.Color('#1e2a2c'), shallow = new THREE.Color('#3f4a44'), c = new THREE.Color()
    let along = 0
    pts.forEach((p, i) => {
      const t = (pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)])).normalize()
      if (i > 0) along += p.distanceTo(pts[i - 1])
      for (let j = 0; j <= across; j++) {
        const s = (j / across) * 2 - 1, o = s * half
        pos.push(p.x + t.y * o, y, p.y - t.x * o)
        uv.push(o, along)
        flow.push(t.x, t.y)
        c.copy(deep).lerp(shallow, smoothstep(0.55, 1.0, Math.abs(s)))
        col.push(c.r, c.g, c.b)
      }
      if (i > 0) for (let j = 0; j < across; j++) {
        const a = (i - 1) * (across + 1) + j, b = a + across + 1
        idx.push(a, b, a + 1, a + 1, b, b + 1)
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const n = g.attributes.normal as THREE.BufferAttribute
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
    const m = waterMaterial()
    this.waters.push(m)
    this.mesh(g, m, false)
  }

  /** The palisade: `count` segments of 4 m along x, centred at (x0, z0), walkway side toward +z. */
  private palisade(x0: number, z0: number, count: number) {
    const seg = palisadeSegment()
    const inst = new THREE.InstancedMesh(seg, photoMaterial(this.tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg', { vertexColors: true }), count)
    for (let i = 0; i < count; i++) inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x0 + (i - (count - 1) / 2) * 4, 0, z0))
    this.add(inst, true)
    const plank = new THREE.InstancedMesh(walkwayGeometry(), photoMaterial(this.tex, 'planks_diff.jpg', 'planks_nor.jpg'), count)
    for (let i = 0; i < count; i++) plank.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x0 + (i - (count - 1) / 2) * 4, 0, z0))
    this.add(plank, true)
  }

  /** Builds the piece; fills tree spots; returns its ground. */
  private build(kind: FangKind, spots: TreeSpot[]): GroundSpec {
    const r = rand(kind.length * 31 + 7)
    const tree = (k: TreeSpot['kind'], x: number, z: number, scale = 1, far = false) => spots.push({ kind: k, x, y: NaN, z, scale, rot: r() * 6.28, far })
    const meadow = (): Weights => [1, 0, 0]
    switch (kind) {
      case 'ground': {
        this.view = { camera: [-3, 16, 24], target: [0, 0, 0], radius: 26 }
        return {
          inner: 40, h: (x, z) => baseHeight(x, z) - 0.35 * smoothstep(4, 14, x),
          w: (x, z) => {
            const t = x + 5 * (noise2(x * 0.15, z * 0.15, 4) - 0.5)
            const far = Math.hypot(x, z) > 24 ? 1 : 0
            const m = 1 - smoothstep(-8, -4, t), mud = smoothstep(4, 8, t) * (1 - far)
            return [m * (1 - far), 1 - m * (1 - far) - mud, mud]
          },
        }
      }
      case 'trees': {
        this.view = { camera: [0, 12, 52], target: [0, 8, 0], radius: 34 }
        tree('spruce', -26, 0); tree('spruce', -18, 0, 1, true)
        tree('oak', -6, 0); tree('oak', 6, 0, 1, true)
        tree('birch', 17.5, 0); tree('birch', 24, 0, 1, true)
        return { inner: 70, h: baseHeight, w: (x, z) => (Math.hypot(x, z) > 40 ? [0.2, 0.8, 0] : meadow()) }
      }
      case 'forest': {
        this.view = { camera: [-12, 20, 38], target: [0, 5, 0], radius: 30 }
        const kinds: TreeSpot['kind'][] = ['spruce', 'oak', 'birch', 'spruce', 'birch', 'spruce', 'oak']
        const placed: [number, number][] = []
        for (let tries = 0; placed.length < 20 && tries < 2000; tries++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 17
          const x = Math.cos(a) * d, z = Math.sin(a) * d
          if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 4.2)) continue
          placed.push([x, z])
          tree(kinds[placed.length % kinds.length], x, z, 0.85 + r() * 0.3)
        }
        const fern: [number, number, number, number][] = []
        for (let i = 0; i < 28; i++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 19, x = Math.cos(a) * d, z = Math.sin(a) * d
          fern.push([x, baseHeight(x, z) - 0.05, z, 0.8 + r() * 0.5])
        }
        this.ferns(fern)
        return { inner: 50, h: baseHeight, w: (x, z) => { const f = 1 - smoothstep(18, 24, Math.hypot(x, z) + 4 * (noise2(x * 0.2, z * 0.2, 2) - 0.5)); return [1 - f, f, 0] } }
      }
      case 'deadwood': {
        this.view = { camera: [-4, 7, 13], target: [0, 0.6, -0.5], radius: 12 }
        const bark = photoMaterial(this.tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg')
        const end = photoMaterial(this.tex, 'planks_diff.jpg', null, { tint: '#d9b98c' })
        // the fallen spruce: trunk, snapped branch stubs, a small root plate
        const a = v3(-4.5, 0.32, 1.2), b = v3(5.5, 0.22, -2.6)
        const parts = [limb(a, b, 0.36, 0.2, 9, 2.0, 3)]
        for (let i = 0; i < 7; i++) {
          const p = a.clone().lerp(b, 0.25 + i * 0.1), s = i % 2 ? 1 : -1
          parts.push(limb(p, p.clone().add(v3(0.25 * s, 0.35 + r() * 0.4, 0.5 * s)), 0.06, 0.02, 5, 1.0))
        }
        this.mesh(mergeGeometries(parts)!, bark)
        parts.forEach((g) => g.dispose())
        const cap = new THREE.CircleGeometry(0.2, 9).rotateY(Math.PI / 2).rotateY(Math.atan2(-(b.z - a.z), b.x - a.x)).translate(b.x, b.y, b.z)
        this.mesh(cap, end)
        // stumps with their cut tops
        const stumps: THREE.BufferGeometry[] = [], tops: THREE.BufferGeometry[] = []
        for (const [x, z, rr, h] of [[2.6, 2.2, 0.42, 0.55], [-2.2, -2.8, 0.34, 0.75], [4.8, 0.9, 0.3, 0.4]]) {
          stumps.push(limb(v3(x, -0.3, z), v3(x, h, z), rr * 1.15, rr, 9, 2.0))
          tops.push(new THREE.CircleGeometry(rr, 9).rotateX(-Math.PI / 2).translate(x, h, z))
        }
        this.mesh(mergeGeometries(stumps)!, bark); this.mesh(mergeGeometries(tops)!, end)
        stumps.forEach((g) => g.dispose()); tops.forEach((g) => g.dispose())
        this.rocks([[-2.8, 0.2, 2.6, 1.1, 0.8, 0.9, 3], [0.8, 0.1, -3.6, 1.6, 0.9, 1.2, 5], [3.8, 0.05, -1.2, 0.6, 0.45, 0.55, 8], [-5.6, 0.1, -0.8, 1.3, 1.0, 1.1, 11]])
        const bush = this.bushGeometry(9, 1.0, 1.4, 11)
        const bm = foliageMaterial(this.tex, 'oak_leaves.png', '#9a9070')
        this.mesh(place(bush, -0.5, 0, 3.6), bm); this.mesh(place(bush, 6.5, 0, -3.2, 1.2, 1.1, 1.2, 1), bm.clone())
        bush.dispose()
        this.ferns([[1.2, 0, 1.6, 1], [-1.4, 0, 0.2, 0.9], [2.6, 0, -0.6, 1.1], [-3.8, 0, 1.2, 0.8], [0.2, 0, 3.0, 1], [4.2, 0, 2.8, 0.9], [-1.2, 0, -2.0, 1.2], [3.0, 0, -3.6, 1]])
        tree('spruce', -7, -9); tree('oak', 4, -11); tree('birch', -1, -10.5); tree('spruce', 9, -6, 0.9)
        return { inner: 34, h: (x, z) => baseHeight(x, z) * 0.4, w: (x, z) => { const f = 1 - smoothstep(7, 12, Math.hypot(x, z) + 3 * (noise2(x * 0.3, z * 0.3, 3) - 0.5)); return [1 - f * 0.9, f * 0.9, 0.1 * f] } }
      }
      case 'river': {
        this.view = { camera: [-4, 17, 30], target: [0, -0.5, -4], radius: 30 }
        const line = riverLine()
        const half = 5
        this.waterRibbon(line, half + 1.6, -0.6)
        const bank = (x: number, z: number) => lineDistance(line, x, z).d
        this.rocks([[-6.5, -0.2, -4.8, 0.8, 0.6, 0.7, 4], [3.5, -0.25, -2.0, 0.6, 0.45, 0.6, 6], [9.5, -0.3, -0.4, 1.0, 0.7, 0.8, 9], [-2, -0.1, -15.5, 1.2, 0.8, 1.0, 13]])
        tree('spruce', -14, -20); tree('oak', 0, -24, 1.1); tree('birch', 9, -19); tree('spruce', 15, -12, 0.9)
        tree('birch', -16, 6); tree('oak', 14, 9, 0.9)
        this.ferns([[-4, 0, 1.0, 1], [5, 0, 4, 0.9], [-9, 0, -12, 1.1], [7, 0, -9, 1]])
        return {
          inner: 64,
          h: (x, z) => { const d = bank(x, z); return baseHeight(x, z) * 0.6 - 1.5 * smoothstep(half + 3, half - 0.5, d) + 0.25 * smoothstep(half + 1, half + 4, d) * (1 - smoothstep(half + 4, half + 9, d)) },
          w: (x, z) => { const d = bank(x, z) + 1.5 * (noise2(x * 0.25, z * 0.25, 6) - 0.5); const mud = smoothstep(half + 5, half + 2, d); const f = smoothstep(14, 22, d) * 0.6; return [(1 - mud) * (1 - f), (1 - mud) * f, mud] },
        }
      }
      case 'palisade': {
        this.view = { camera: [7, 6.5, 15], target: [0, 1.8, 0], radius: 16 }
        this.palisade(0, 0, 3)
        this.torch(1.3, 0, 1.8)
        tree('spruce', -8, -12); tree('oak', 3, -15); tree('spruce', 10, -10, 0.9); tree('birch', -2, -9)
        return { inner: 40, h: (x, z) => baseHeight(x, z) * 0.3, w: (x, z) => { const trail = smoothstep(3.5, 1.2, Math.abs(z - 2.2) + 0.8 * (noise2(x * 0.4, z * 0.4, 8) - 0.5)) * 0.75; return [1 - trail, 0, trail] } }
      }
      case 'hollow': {
        this.view = { camera: [2.5, 6.5, 15], target: [0, 1.5, -1.5], radius: 14 }
        nestParts('hollow', this.tex, this.sink(), r)
        this.ferns([[-1.9, 0, 1.0, 0.8], [2.0, 0, 1.4, 0.7], [-4.5, 0, 2.6, 1], [4.4, 0, 2.6, 0.9]])
        tree('spruce', -6.5, 7.5); tree('spruce', 6.8, 8.5, 0.9); tree('oak', -8, -9); tree('spruce', 5, -10); tree('birch', 10, -3)
        return { inner: 36, h: (x, z) => baseHeight(x, z) * 0.4 + 0.25 * smoothstep(3, 8, -z), w: (x, z) => { const mouth = smoothstep(3.2, 1.0, Math.hypot(x * 0.8, z + 1.0)); const f = 0.75; return [(1 - mouth) * (1 - f), (1 - mouth) * f, mouth] } }
      }
      case 'crypt': {
        this.view = { camera: [6, 7, 14], target: [0, 0, -1.5], radius: 14 }
        nestParts('crypt', this.tex, this.sink(), r)
        this.ferns([[-3.4, 0, -1.2, 0.9], [3.2, 0, 0.8, 0.8], [-2.8, 0, -7.2, 1]])
        tree('oak', -7.5, 5.5); tree('spruce', 7, -9); tree('birch', -6, -10); tree('spruce', -10, -3, 0.9)
        const { W, D, z0, floor } = CRYPT
        const inPit = (x: number, z: number) => Math.abs(x) < 1.25 && z > z0 - 0.4 && z < z0 + 3.6
        const inside = (x: number, z: number) => Math.abs(x) < W / 2 - 0.2 && z < z0 - 0.1 && z > z0 - D + 0.3
        return {
          inner: 36,
          h: (x, z) => (inside(x, z) || inPit(x, z) ? floor - 0.05 : baseHeight(x, z) * 0.3),
          w: (x, z) => { const near = smoothstep(5, 2.5, Math.hypot(x, (z + 2.5) * 0.7)); return [0.6 * (1 - near), 0.4 + 0.3 * near, 0.3 * near] },
        }
      }
      case 'deepwood': {
        this.view = { camera: [-12, 5.0, 11], target: [-0.5, 1.3, -1.5], radius: 18 }
        const { plateC, flat } = nestParts('deepwood', this.tex, this.sink(), r)
        this.ferns([[-6, 0, 1.5, 1.1], [-4, 0, 3.0, 0.9], [-7.5, 0, -2, 1], [0, 0, 2.5, 1], [2.5, 0, -4.5, 1.1], [-5.5, 0, -4, 0.9]])
        tree('spruce', -9, -11); tree('spruce', -13, -5); tree('oak', 4, 6); tree('spruce', -3, -10); tree('spruce', 8, 2.5, 0.9); tree('birch', 13, -4); tree('spruce', -18, -9)
        const pit = (x: number, z: number) => Math.hypot(x - (plateC.x - flat.x * 0.5), (z - (plateC.z - flat.z * 0.5)) * 1.2)
        return {
          inner: 40,
          h: (x, z) => baseHeight(x, z) * 0.5 - 1.6 * smoothstep(2.8, 0.9, pit(x, z)),
          w: (x, z) => { const m = smoothstep(3.5, 1.5, pit(x, z)); return [0.1 * (1 - m), 0.9 * (1 - m), m] },
        }
      }
      case 'resources': {
        this.view = { camera: [-1.5, 21, 35], target: [-1.5, 0.5, -3], radius: 36 }
        // water: a pond edge
        const pond = { x: -17, z: -3, r: 5.5 }
        const disc = new THREE.CircleGeometry(pond.r + 1.5, 40).rotateX(-Math.PI / 2).translate(pond.x, -0.45, pond.z)
        const uvs = disc.attributes.uv as THREE.BufferAttribute, dp = disc.attributes.position as THREE.BufferAttribute
        const flow = new Float32Array(dp.count * 2), col = new Float32Array(dp.count * 3)
        const deep = new THREE.Color('#1e2a2c'), shallow = new THREE.Color('#3f4a44'), c = new THREE.Color()
        for (let i = 0; i < dp.count; i++) {
          uvs.setXY(i, dp.getX(i), dp.getZ(i)); flow[i * 2] = 0.3; flow[i * 2 + 1] = 1
          c.copy(deep).lerp(shallow, smoothstep(pond.r - 2.5, pond.r + 0.5, Math.hypot(dp.getX(i) - pond.x, dp.getZ(i) - pond.z))); col.set([c.r, c.g, c.b], i * 3)
        }
        disc.setAttribute('aFlow', new THREE.BufferAttribute(flow, 2)); disc.setAttribute('color', new THREE.BufferAttribute(col, 3))
        const wm = waterMaterial(); this.waters.push(wm); this.mesh(disc, wm, false)
        this.rocks([[-12.2, -0.1, -1.0, 0.6, 0.4, 0.5, 81], [-20.5, -0.1, 1.8, 0.7, 0.5, 0.6, 83]])
        // berry bush: leaves + dark red-black berries in bunches (<= 1.5k triangles)
        const bush = this.bushGeometry(17, 1.1, 1.4, 12)
        this.mesh(place(bush, -5, 0, 0.5), foliageMaterial(this.tex, 'oak_leaves.png', '#7d8a62'))
        bush.dispose()
        const berry = new THREE.IcosahedronGeometry(0.07, 1)
        const berries = new THREE.InstancedMesh(berry, new THREE.MeshStandardMaterial({ color: '#7a1424', roughness: 0.28, metalness: 0 }), 84)
        const m = new THREE.Matrix4(), q = new THREE.Quaternion()
        for (let i = 0; i < 84; i++) { // bunches of 7 sitting on the outside of the leaves, most on the side the paths see
          const bunch = Math.floor(i / 7), a = bunch * 2.1 + 0.9, e = 0.15 + (bunch % 3) * 0.3
          const cx = Math.cos(a) * Math.cos(e) * 1.18, cy = 0.35 + Math.sin(e) * 1.1, cz = Math.sin(a) * Math.cos(e) * 1.18
          berries.setMatrixAt(i, m.compose(v3(-5 + cx + (r() - 0.5) * 0.16, cy + (r() - 0.5) * 0.16, 0.5 + cz + (r() - 0.5) * 0.16), q, v3(1, 1, 1)))
        }
        this.add(berries, true)
        // felling stand: a log pile, two stumps and an axe in the chopping block
        const bark = photoMaterial(this.tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg')
        const end = photoMaterial(this.tex, 'planks_diff.jpg', null, { tint: '#d9b98c' })
        const logs: THREE.BufferGeometry[] = [], ends: THREE.BufferGeometry[] = []
        const L = 3.2
        for (const [row, n] of [[0, 3], [1, 2], [2, 1]]) for (let i = 0; i < n; i++) {
          const rr = 0.2, x = 4.2 + (i - (n - 1) / 2) * 0.42, y = rr + row * 0.36
          logs.push(limb(v3(x, y, -L / 2 - 0.8), v3(x, y, L / 2 - 0.8), rr, rr * 0.95, 8, 2.0))
          for (const s of [-1, 1]) ends.push(new THREE.CircleGeometry(rr * (s < 0 ? 1 : 0.95), 8).rotateY(s < 0 ? Math.PI : 0).translate(x, y, s * L / 2 - 0.8))
        }
        for (const [x, z, rr, h] of [[7.3, 1.5, 0.36, 0.5], [2.6, 1.8, 0.3, 0.35]]) {
          logs.push(limb(v3(x, -0.3, z), v3(x, h, z), rr * 1.15, rr, 9, 2.0))
          ends.push(new THREE.CircleGeometry(rr, 9).rotateX(-Math.PI / 2).translate(x, h, z))
        }
        this.mesh(mergeGeometries(logs)!, bark); this.mesh(mergeGeometries(ends)!, end)
        logs.forEach((g) => g.dispose()); ends.forEach((g) => g.dispose())
        // the axe: bitten into the block's top at an angle, a 90 cm pale ash handle, a forged head with a bright edge
        const handle = limb(v3(7.3, 0.55, 1.45), v3(6.95, 1.35, 2.1), 0.03, 0.026, 6, 1.0)
        this.mesh(handle, photoMaterial(this.tex, 'planks_diff.jpg', null, { tint: '#e0c49a' }))
        const head = new THREE.BoxGeometry(0.07, 0.17, 0.3).translate(0, 0, -0.06).rotateX(-0.9).translate(7.32, 0.56, 1.42)
        this.mesh(head, new THREE.MeshStandardMaterial({ color: '#55575c', metalness: 0.75, roughness: 0.38 }))
        const edge = new THREE.BoxGeometry(0.075, 0.18, 0.05).translate(0, 0, -0.22).rotateX(-0.9).translate(7.32, 0.56, 1.42)
        this.mesh(edge, new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: 0.9, roughness: 0.22 }))
        // quarry face with loose stones at its foot
        const quarry = triplanarMaterial(this.tex, 'quarry_diff.jpg', 'quarry_nor.jpg', 1.8, { key: 'quarry' })
        const q2: THREE.BufferGeometry[] = [
          roughBox(8, 4.6, 3, 91, 0.5).translate(13, 2.0, -5.5), roughBox(3.2, 2.4, 2.4, 93, 0.35).translate(10.5, 1.0, -2.6),
          roughBox(2.8, 1.5, 2.2, 95, 0.3).translate(15.5, 0.55, -2.8), roughBox(4, 5.6, 3, 97, 0.5).translate(18.5, 2.4, -6.5),
        ]
        this.mesh(mergeGeometries(q2)!, quarry)
        q2.forEach((g) => g.dispose())
        const stone = rockGeometry(5, 1, 0.35)
        const loose = new THREE.InstancedMesh(stone, quarry, 26)
        for (let i = 0; i < 26; i++) {
          const s = 0.14 + r() * 0.32
          loose.setMatrixAt(i, m.compose(v3(9 + r() * 9, s * 0.3, -1 + r() * 2.6), q.setFromAxisAngle(v3(0, 1, 0), r() * 6), v3(s * 1.2, s, s)))
        }
        this.add(loose, true)
        tree('spruce', -22, -12); tree('oak', -9, -11); tree('birch', 3, -9); tree('spruce', 7, -13, 0.9); tree('oak', 24, -14)
        return {
          inner: 56,
          h: (x, z) => baseHeight(x, z) * 0.4 - 1.3 * smoothstep(pond.r + 1.2, pond.r - 1.2, Math.hypot(x - pond.x, z - pond.z)),
          w: (x, z) => {
            const pd = Math.hypot(x - pond.x, z - pond.z), mud = Math.max(smoothstep(pond.r + 3, pond.r + 0.5, pd), smoothstep(6, 2, Math.hypot(x - 13, (z + 2) * 1.5)) * 0.8)
            const chips = smoothstep(4, 1.5, Math.hypot(x - 5, z - 0.3)) * 0.7
            return [(1 - mud) * (1 - chips), chips * (1 - mud), mud]
          },
        }
      }
    }
  }

  /** Light key: torches burn from Dusk to Dawn; the water reflects that key's sky. */
  setPhase(phase: FangKey, sky: THREE.Texture | null) {
    const on = LIGHT_KEYS[phase].torches
    this.flames.forEach((f) => { f.uniforms.fOn.value = on ? 1 : 0 })
    this.flameMeshes.forEach((o) => { o.visible = on })
    this.waters.forEach((w) => { w.envMap = sky; w.envMapIntensity = phase === 'night' ? 0.5 : 0.8; w.userData.glint.value = phase === 'night' ? 0 : 1; w.needsUpdate = true }) // no moon glitter on the ripples at night (it read as noise)
  }

  update(_dt: number, now: number, camera: THREE.Camera) {
    const t = now / 1000
    this.flames.forEach((f) => { f.uniforms.fTime.value = t })
    this.waters.forEach((w) => { w.userData.time.value = t })
    this.forests.forEach((f) => f.update(camera))
  }

  dispose() {
    this.disposed = true
    this.group.removeFromParent()
    this.forests.forEach((f) => f.dispose())
    this.owned.forEach((o) => o.dispose())
    this.trees.dispose()
    this.tex.dispose()
  }
}

/**
 * One 4 m wall segment (<= 300 triangles, cto R2): sharpened logs (bark shafts, fresh-cut pale points by vertex
 * colour), a rail on the walkway side and two struts. Origin at the segment's foot centre; walkway side +z.
 */
export function palisadeSegment(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const paint = (g: THREE.BufferGeometry, c: [number, number, number]) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) a.set(c, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return g
  }
  for (const l of palisadeLogs(1)) {
    const tipLen = 0.42
    const base = v3(l.x, -0.4, 0), neck = v3(l.x + l.lean * (l.h - tipLen), l.h - tipLen, 0), point = v3(l.x + l.lean * l.h, l.h, 0)
    parts.push(paint(limb(base, neck, l.r, l.r * 0.97, 6, 2.0), [1, 1, 1]))
    const cone = new THREE.ConeGeometry(l.r * 0.97, tipLen, 5, 1, true).translate(0, tipLen / 2, 0)
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), point.clone().sub(neck).normalize())).translate(neck.x, neck.y, neck.z)
    parts.push(paint(cone, [2.1, 1.75, 1.35]))
  }
  parts.push(paint(limb(v3(-2, 1.12, 0.2), v3(2, 1.12, 0.2), 0.075, 0.07, 5, 2.0), [0.9, 0.9, 0.9]))
  for (const x of [-1.2, 1.2]) parts.push(paint(limb(v3(x, -0.2, 1.3), v3(x, 1.05, 0.26), 0.07, 0.06, 5, 2.0), [0.9, 0.9, 0.9]))
  const g = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return g
}

/** One bracken clump at its foot (0, 0, 0): 9 fronds rising from the centre and arching over, each bent in 4 steps. */
export function fernClump(seed: number): THREE.BufferGeometry {
  const r = rand(seed)
  const fronds: THREE.BufferGeometry[] = []
  for (let i = 0; i < 9; i++) {
    const len = 0.85 + r() * 0.4, rise = 0.55 + r() * 0.35
    const g = new THREE.PlaneGeometry(len, len * 0.25, 4, 1).translate(len / 2, 0, 0).rotateX(-Math.PI / 2)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let k = 0; k < p.count; k++) {
      const t = p.getX(k) / len // 0 at the root, 1 at the tip: up steeply, then over and down (an arch)
      p.setY(k, len * (rise * t * 1.6 - (rise * 0.6 + 0.35) * t * t) + 0.02)
      p.setZ(k, p.getZ(k) * (1 - 0.35 * t))
    }
    g.rotateY((i / 9) * Math.PI * 2 + r() * 0.5)
    const n = g.attributes.normal as THREE.BufferAttribute
    for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0)
    fronds.push(g)
  }
  const clump = mergeGeometries(fronds)!
  fronds.forEach((g) => g.dispose())
  return clump
}

/** A torn-up root plate: a ragged, lumpy disc of radius `r` and thickness `t`, axis +y (rotate it to face out). */
export function rootPlate(r: number, t: number, seed: number): THREE.BufferGeometry {
  const g = mergeVertices(new THREE.CylinderGeometry(r, r * 0.92, t, 24, 2, false).deleteAttribute('normal').deleteAttribute('uv'))
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), d = Math.hypot(x, z) / r
    const rag = 1 + (noise2(Math.cos(a) * 2.3, Math.sin(a) * 2.3, seed) - 0.5) * 0.45 * d
    const bulge = (noise2(x * 0.9, z * 0.9, seed + 3) - 0.5) * 0.5 + (y > 0 ? 0.25 : 0.1) * (1 - d * d) * Math.sign(y)
    p.setXYZ(i, x * rag, y + bulge, z * rag)
  }
  g.computeVertexNormals()
  return g
}

/** A torch's parts at its foot (0, 0, 0): post, iron basket + rim, pitch rag, flame quads. */
export function torchParts(): { post: THREE.BufferGeometry; iron: THREE.BufferGeometry; rag: THREE.BufferGeometry; flame: THREE.BufferGeometry } {
  const post = limb(v3(0, -0.3, 0), v3(0, TORCH.post - 0.12, 0), 0.075, 0.06, 6, 2.0)
  // the iron cresset (brief 5.3): a strap collar round the post top, six flat bars flaring out round the rag and an
  // open hoop band binding their tips (a dark iron cage the flame sits in, ~60 triangles in the torch's 200)
  const top = TORCH.post - 0.12, parts: THREE.BufferGeometry[] = []
  parts.push(new THREE.CylinderGeometry(0.084, 0.084, 0.1, 6, 1, true).translate(0, top - 0.03, 0))
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6
    const s0 = v3(Math.cos(a) * 0.08, top - 0.06, Math.sin(a) * 0.08), s1 = v3(Math.cos(a) * 0.17, TORCH.post + 0.2, Math.sin(a) * 0.17)
    const bar = new THREE.CylinderGeometry(0.016, 0.016, s0.distanceTo(s1), 3, 1, true).rotateY(-a)
    bar.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), s1.clone().sub(s0).normalize()))
    parts.push(bar.translate((s0.x + s1.x) / 2, (s0.y + s1.y) / 2, (s0.z + s1.z) / 2))
  }
  parts.push(new THREE.CylinderGeometry(0.172, 0.165, 0.05, 6, 1, true).translate(0, TORCH.post + 0.16, 0))
  const iron = mergeGeometries(parts)!
  parts.forEach((g) => g.dispose())
  const rag = new THREE.CylinderGeometry(0.09, 0.07, 0.22, 7).translate(0, TORCH.post, 0)
  const quads = [0, Math.PI / 2].map((a) => new THREE.PlaneGeometry(0.5, 0.95).translate(0, 0.475 + TORCH.post + 0.04, 0).rotateY(a + 0.4))
  const flame = mergeGeometries(quads)!
  quads.forEach((g) => g.dispose())
  return { post, iron, rag, flame }
}

/** The walkway plank resting on the rail (one box, 12 triangles). */
export function walkwayGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(3.96, 0.06, 0.42).translate(0, 1.22, 0.42)
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 0.25)
  return g
}

export { tris }
