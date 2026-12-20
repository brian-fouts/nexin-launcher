// Of Fire and Fang buildings (art brief docs/art/of-fire-and-fang.md, step 5.3-5.4): wall, gate, watchtower,
// storehouse, torch, brazier, alarm bell in the wood tier (sharpened logs, planks, bark roofs) and the stone tier
// (castle-style grey stone), each in its build stages (footing, half, full), damaged (< 50% HP) and destroyed
// (a low rubble pile), plus the berry bush with its picked state. Code-built low-poly geometry wearing the 4a/4b CC0
// photo textures (credits: public/art-textures/fang/CREDITS.txt). The Stronghold shows them; the game instances
// them per kind, tier and state (cto R1/R4: one geometry per look, one material per material key).
//
// Frame: origin at the building's foot centre, +y up, +x along a wall / gate, +z the inside (village) face. Every
// building with a server shade box (FANG_BOXES, brief 5.3) stays within box + 0.3 m on every side and on top and fills
// it to within 0.3 m (fangBuildings.test.ts measures it); the gate (its leaves swing out of the box) and the watchtower
// (an open band under the roof) cast with a hidden proxy of the box instead (SHADOW_MODE 'proxy').
// Shared copy: arcade-frontend/src/art/fangBuildings.ts (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise2 } from './terrainLogic'
import { TORCH } from './fangLogic'
import { TexCache, addPools, flameMaterial, foliageMaterial, photoMaterial, triplanarMaterial, type GroundPools } from './fangMaterials'
import { limb } from './fangTrees'
import { rand, rockGeometry, torchParts } from './fangLand'

export type FangBuild = 'wall' | 'gate' | 'watchtower' | 'storehouse' | 'torch' | 'brazier' | 'bell'
export const FANG_BUILDS: FangBuild[] = ['wall', 'gate', 'watchtower', 'storehouse', 'torch', 'brazier', 'bell']
export type FangTier = 'wood' | 'stone'
/** site1/site2 = a site being built (footing, half height), built, damaged (< 50% HP), rubble (destroyed). */
export type FangState = 'site1' | 'site2' | 'built' | 'damaged' | 'rubble'
export const FANG_STATES: FangState[] = ['site1', 'site2', 'built', 'damaged', 'rubble']
/** The server's building kind codes (arcade-backend fang_village KINDS: wall, gate, tower, torch, brazier, bell,
 *  storehouse) as kit kinds: SERVER_KINDS[code]. */
export const SERVER_KINDS: FangBuild[] = ['wall', 'gate', 'watchtower', 'torch', 'brazier', 'bell', 'storehouse']
/** A building row's look: its build stage (0..3, 3 = built: footing, half height, full) and HP in percent. */
export function buildState(stage: number, hpPct: number): FangState {
  if (stage >= 3 && hpPct <= 0) return 'rubble'
  if (stage <= 0) return 'site1'
  if (stage === 1) return 'site2'
  return hpPct < 50 ? 'damaged' : 'built'
}
/** Which kinds have a stone tier (N4 upgrades; the watchtower's stone plinth is the brief's 5.3 look). */
export const STONE_TIER: Record<FangBuild, boolean> = { wall: true, gate: true, watchtower: true, storehouse: false, torch: false, brazier: false, bell: false }

/** The server shade box per kind (brief 5.3: w along x, d along z, h; standing on the ground at its centre), or null
 *  for the small lights and the bell, which are not casters (SH8: their real shadow is cosmetic). */
export const FANG_BOXES: Record<FangBuild, { w: number; d: number; h: number } | null> = {
  wall: { w: 4.0, d: 0.6, h: 2.8 }, gate: { w: 4.0, d: 0.6, h: 2.8 }, watchtower: { w: 3.0, d: 3.0, h: 8.2 },
  storehouse: { w: 6.0, d: 4.0, h: 3.5 }, torch: null, brazier: null, bell: null,
}
/** How the shadow is cast: the model itself (it fits its box), a hidden box proxy (the model's own shadow off), or
 *  the model's cosmetic shadow (no server box). Rubble never casts tall (its box is gone): its model shadow is fine. */
export const SHADOW_MODE: Record<FangBuild, 'model' | 'proxy' | 'cosmetic'> = {
  wall: 'model', gate: 'proxy', watchtower: 'proxy', storehouse: 'model', torch: 'cosmetic', brazier: 'cosmetic', bell: 'cosmetic',
}
/** The box tolerance (brief 5.3: inside box + 0.3 m, filling it to within 0.3 m). */
export const BOX_SLACK = 0.3
/** Triangle budgets (cto R2, brief section 2). */
export const BUILD_BUDGET: Record<FangBuild, number> = { wall: 300, gate: 2500, watchtower: 2500, storehouse: 2500, torch: 200, brazier: 2500, bell: 2500 }
/** Gate leaves open/close time (brief 5.3: 0.8-1.2 s, eased) and the bell's swing (±25 deg, 2-3 decaying swings). */
export const GATE_SECONDS = 1.0
export const BELL = { amplitude: 25, period: 1.5, decay: 1.7, seconds: 5.5, clapperLag: 0.14, clapperMax: 16 }
/** Light point (flame centre) of the lit kinds, above the foot. */
export const FLAME_AT: Partial<Record<FangBuild, [number, number, number]>> = { torch: [0, TORCH.flame, 0], brazier: [0, 1.38, 0] }

export type PartKey = 'bark' | 'plank' | 'stone' | 'roof' | 'iron' | 'bronze' | 'pitch' | 'flame'
export type Parts = Partial<Record<PartKey, THREE.BufferGeometry>>
export type MovingName = 'leafL' | 'leafR' | 'bar' | 'bell' | 'clapper'
/** A part that turns about `axis` through `pivot` (gate leaves on their hinges, the swing bar, bell and clapper). */
export type Moving = { name: MovingName; pivot: [number, number, number]; axis: 'x' | 'y' | 'z'; parts: Parts; parent?: MovingName }
export type FangModel = { parts: Parts; moving: Moving[]; tris: number }

// ----------------------------------------------------------------------------------------------------- geometry kit
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
type RGB = [number, number, number]
/** Vertex colours multiply the photo textures: fresh-cut log ends read as pale wood on the bark (as the 4a palisade). */
const CUT: RGB = [2.1, 1.75, 1.35], PLAIN: RGB = [1, 1, 1], SPLIT: RGB = [1.85, 1.5, 1.15]

function paint(g: THREE.BufferGeometry, c: RGB): THREE.BufferGeometry {
  const n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set(c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  if (!g.index) g.setIndex([...Array(n).keys()])
  return g
}

/** A box with UVs in texture repeats of a `texM`-metre photo, the texture's u (the plank grain) along `grain`. */
function boxGeo(sx: number, sy: number, sz: number, texM: number, grain: 'x' | 'y' | 'z' = 'x'): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz)
  const uv = g.attributes.uv as THREE.BufferAttribute
  // BoxGeometry faces (4 vertices each): px, nx (u along z, v along y), py, ny (u x, v z), pz, nz (u x, v y)
  const axes: ['x' | 'y' | 'z', 'x' | 'y' | 'z'][] = [['z', 'y'], ['z', 'y'], ['x', 'z'], ['x', 'z'], ['x', 'y'], ['x', 'y']]
  const size = { x: sx, y: sy, z: sz }
  for (let i = 0; i < uv.count; i++) {
    const [ua, va] = axes[Math.floor(i / 4)]
    let u = uv.getX(i) * size[ua] / texM, v = uv.getY(i) * size[va] / texM
    if (va === grain) [u, v] = [v, u]
    uv.setXY(i, u, v)
  }
  return g
}

/** Collects pieces per material, cut off at `lim` metres for a site being built. */
class Builder {
  parts: Record<string, THREE.BufferGeometry[]> = {}
  constructor(public lim = Infinity, public seed = 1) {}
  get site() { return this.lim < Infinity }
  add(key: PartKey, g: THREE.BufferGeometry, c: RGB = PLAIN) { (this.parts[key] ??= []).push(paint(g, c)) }
  /** A log from a to b (bark), skipped when it starts above the cut; capped with pale cut ends when `ends`. */
  log(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6, ends = false, key: PartKey = 'bark', texM = 2.0) {
    if (Math.min(a.y, b.y) - r > this.lim) return
    this.add(key, limb(a, b, r, r * 0.97, sides, texM))
    if (ends) for (const [p, q] of [[a, b], [b, a]] as const) this.add(key, disc(p, p.clone().sub(q).normalize(), r, sides), CUT)
  }
  /** An upright log from `y0` to `top`, a sharpened tip of `tip` m on top; cut flat (fresh end) at the site height. */
  post(x: number, z: number, r: number, y0: number, top: number, tip = 0, lean = 0, sides = 6) {
    if (y0 > this.lim) return
    const cut = top > this.lim
    const neck = cut ? this.lim : top - tip
    const a = v3(x, y0, z), b = v3(x + lean * (neck - y0), neck, z)
    this.add('bark', limb(a, b, r, r * 0.97, sides, 2.0))
    if (cut || !tip) { this.add('bark', disc(b, v3(0, 1, 0), r * 0.95, sides - 1), CUT); return }
    const point = v3(x + lean * (top - y0), top, z)
    const cone = new THREE.ConeGeometry(r * 0.97, tip, sides - 1, 1, true).translate(0, tip / 2, 0)
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), point.clone().sub(b).normalize())).translate(b.x, b.y, b.z)
    this.add('bark', cone, CUT)
  }
  /** A split / snapped log top (damage): the shaft ends in a ragged slanted point of pale splintered wood. */
  snapped(x: number, z: number, r: number, top: number, seed: number, tip = 0.25) {
    const rr = rand(seed), len = tip * (1 + rr())
    this.add('bark', limb(v3(x, -0.3, z), v3(x, top, z), r, r * 0.97, 6, 2.0))
    const cone = new THREE.ConeGeometry(r * 0.97, len, 5, 1, true).translate(0, len / 2, 0)
    cone.rotateZ((rr() - 0.5) * 0.9).rotateY(rr() * 6).translate(x + (rr() - 0.5) * 0.08, top, z)
    this.add('bark', cone, SPLIT)
  }
  /** A box (planks, stone, iron): skipped when its bottom is above the cut. */
  box(key: PartKey, c: [number, number, number], s: [number, number, number], o: { rot?: [number, number, number]; grain?: 'x' | 'y' | 'z'; texM?: number; tint?: RGB } = {}) {
    const bottom = c[1] - s[1] / 2
    if (bottom > this.lim) return
    const g = boxGeo(s[0], s[1], s[2], o.texM ?? 1.6, o.grain ?? 'x')
    if (o.rot) g.rotateX(o.rot[0]).rotateY(o.rot[1]).rotateZ(o.rot[2])
    this.add(key, g.translate(c[0], c[1], c[2]), o.tint ?? PLAIN)
  }
  geo(): Parts {
    const out: Parts = {}
    for (const [k, list] of Object.entries(this.parts)) {
      out[k as PartKey] = mergeGeometries(list)!
      list.forEach((g) => g.dispose())
    }
    this.parts = {}
    return out
  }
}

/** A flat n-gon cap at `p` facing `n` (a log's sawn end). */
function disc(p: THREE.Vector3, n: THREE.Vector3, r: number, sides: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, sides)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), n.clone().normalize())).translate(p.x, p.y, p.z)
  return g
}

const trisOf = (g?: THREE.BufferGeometry) => (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0)
export function partsTris(p: Parts): number { return Object.values(p).reduce((n, g) => n + trisOf(g), 0) }

/** Stage cut heights: a site shows the real model rising in thirds (brief 5.3), footing first. */
function stageLimit(state: FangState, h: number): number {
  return state === 'site1' ? Math.max(0.55, h * 0.22) : state === 'site2' ? h * 0.55 : Infinity
}

/** Logs lying ready by a site: a small pile at the foot (sites read as building, never as ghosts). */
function sitePile(b: Builder, x: number, z: number, n: number, len: number, along: 'x' | 'z' = 'x') {
  const lim = b.lim; b.lim = Infinity
  for (let i = 0; i < n; i++) {
    const row = i < 3 ? 0 : 1, k = row ? i - 3 : i, r = 0.13
    const off = (k - (row ? 0.5 : 1)) * 0.27, y = r + row * 0.23
    const a = along === 'x' ? v3(x - len / 2, y, z + off) : v3(x + off, y, z - len / 2)
    const e = along === 'x' ? v3(x + len / 2, y, z + off) : v3(x + off, y, z + len / 2)
    b.log(a, e, r, 5, true)
  }
  b.lim = lim
}

/** Destroyed: a low pile (<= 0.6 m) of the building's own logs or stones over its footprint. */
function rubble(b: Builder, w: number, d: number, stone: boolean, seed: number) {
  const r = rand(seed), small = w * d < 4, n = small ? 5 : Math.round(w * d * 0.7) + 4
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w * 0.9, z = (r() - 0.5) * Math.max(0.6, d) * 0.9
    if (stone) {
      const s = 0.13 + r() * 0.12
      const g = rockGeometry(seed * 31 + i, small ? 0 : 1, 0.22).scale(s * 1.4, s, s * 1.1).rotateY(r() * 6).translate(x, s * 0.6 + (i % 3) * 0.05, z)
      b.add('stone', g, [0.95, 0.95, 0.95])
    } else {
      const len = 0.9 + r() * Math.min(2.2, w * 0.6), a = r() * Math.PI, rr = 0.11 + r() * 0.04, y = rr + (i % 3 === 2 ? 0.17 : 0)
      const dx = Math.cos(a) * len / 2, dz = Math.sin(a) * len / 2 * (d < 1.5 ? 0.35 : 1)
      b.log(v3(x - dx, y, z - dz), v3(x + dx, y + r() * 0.06, z + dz), rr, 5, true)
    }
  }
  // a few stumps of the uprights still standing (wood) or the lowest course (stone)
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * w * 0.33 + (r() - 0.5) * 0.4
    if (stone) b.box('stone', [x, 0.2, 0], [Math.min(1.1, w * 0.25), 0.4, Math.min(0.6, d)], {})
    else b.snapped(x, 0, 0.15, 0.2 + r() * 0.12, seed + i * 7, 0.12)
  }
}

// ------------------------------------------------------------------------------------------------------- buildings
/** Wall segment, wood: 12 sharpened logs (Ø 0.30-0.35) to ~3.0 m, two rails and two raking braces inside. */
function wallWood(b: Builder, state: FangState) {
  const logs: { x: number; r: number; h: number; lean: number }[] = []
  let x = -2, i = 0
  while (true) {
    const r = 0.15 + 0.025 * noise2(i * 1.7, 3.1, 21)
    if (x + 2 * r > 2.001) break
    logs.push({ x: x + r, r, h: 2.98 + 0.12 * noise2(i * 2.3, 1, 22), lean: (noise2(i * 3.7, 1, 23) - 0.5) * 0.03 })
    x += 2 * r - 0.012
    i++
  }
  const spread = 4 / (x + 0.012 - -2) // the row spans exactly 4 m
  const damaged = state === 'damaged'
  logs.forEach((l, k) => {
    const lx = -2 + (l.x + 2) * spread
    if (damaged && (k === 4 || k === 9)) return // knocked out
    if (damaged && (k === 3 || k === 5 || k === 10)) { b.snapped(lx, -0.12, l.r, 1.1 + 0.5 * ((k * 7) % 3) / 2, 40 + k); return }
    b.post(lx, -0.12, l.r, -0.3, l.h, 0.32, l.lean)
  })
  for (const y of [0.85, 2.05]) b.log(v3(-2, y, 0.13), v3(2, y, 0.13), 0.065, 5)
  for (const bx of [-1.15, 1.15]) b.log(v3(bx, -0.05, 0.28), v3(bx, 2.0, 0.17), 0.06, 5)
  if (b.site) sitePile(b, 0, 1.3, 3, 3.2)
}

/** Wall segment, stone: coursed grey stone 0.6 thick, flat coping, two low merlons to 3.1 (squared and capped). */
function wallStone(b: Builder, state: FangState) {
  const damaged = state === 'damaged'
  // two halves so damage can chip one; a plinth course a touch proud
  b.box('stone', [0, 0.2, 0], [4.0, 0.4, 0.64], { texM: 2.2 })
  for (const hx of [-1, 1]) {
    const broken = damaged && hx === 1
    b.box('stone', [hx, 0.4 + 1.125, 0], [2.0, 2.25, 0.6], { texM: 2.2 })
    if (broken) {
      // chipped: the coping gone over this half, the top course broken down in steps, cracked darker
      b.box('stone', [hx - 0.45, 2.75, 0], [1.1, 0.2, 0.6], { texM: 2.2, tint: [0.78, 0.78, 0.8] })
      b.box('stone', [hx + 0.35, 2.7, 0.03], [0.5, 0.1, 0.5], { texM: 2.2, tint: [0.7, 0.7, 0.72] })
      continue
    }
    b.box('stone', [hx, 2.65 + 0.075, 0], [2.0, 0.15, 0.66], { texM: 2.2, tint: [1.08, 1.08, 1.08] })
    if (!(damaged && hx === -1)) b.box('stone', [hx, 2.8 + 0.15, 0], [1.0, 0.3, 0.52], { texM: 2.2 })
    else b.box('stone', [hx - 0.2, 2.8 + 0.09, 0], [0.55, 0.18, 0.5], { texM: 2.2, tint: [0.8, 0.8, 0.82] })
  }
  if (damaged) rubbleChips(b, 0.9, 0.45, 61)
  if (b.site) stonePile(b, 0, 1.3)
}

/** A few stone chips at the foot of a damaged stone piece. */
function rubbleChips(b: Builder, x: number, z: number, seed: number) {
  const r = rand(seed)
  for (let i = 0; i < 4; i++) {
    const s = 0.1 + r() * 0.1
    b.add('stone', rockGeometry(seed + i, 0, 0.25).scale(s * 1.3, s * 0.8, s).translate(x + (r() - 0.5) * 0.9, s * 0.5, z + r() * 0.4))
  }
}
/** Dressed stones waiting by a stone site. */
function stonePile(b: Builder, x: number, z: number) {
  const lim = b.lim; b.lim = Infinity
  for (let i = 0; i < 6; i++) b.box('stone', [x + (i % 3 - 1) * 0.62, 0.17 + Math.floor(i / 3) * 0.34, z + (i >= 3 ? 0.1 : 0)], [0.58, 0.32, 0.4], { texM: 2.2 })
  b.lim = lim
}

/** Gate: two posts (wood: squared 0.4 m timbers and a lintel log; stone: 0.8 m piers with capstones), two plank
 *  leaves with Z-braces and iron strap hinges swinging inward, and a swing bar pivoting on the left leaf. */
function gate(b: Builder, tier: FangTier, state: FangState): Moving[] {
  const stone = tier === 'stone', damaged = state === 'damaged'
  const pw = stone ? 0.8 : 0.4, px = 2 - pw / 2, inner = 2 - pw
  if (stone) {
    for (const s of [-1, 1]) {
      b.box('stone', [s * px, 1.45, 0], [pw, 2.9, 0.6], { texM: 2.2 })
      const chip = damaged && s === 1
      b.box('stone', [s * px, 3.0, 0], [pw + 0.08, 0.2, 0.68], { texM: 2.2, tint: chip ? [0.75, 0.75, 0.78] : [1.08, 1.08, 1.08], rot: chip ? [0.08, 0, 0.12] : undefined })
    }
    if (damaged) rubbleChips(b, 1.5, 0.5, 71)
  } else {
    for (const s of [-1, 1]) b.box('plank', [s * px, 1.3, 0], [pw, 3.5, pw], { grain: 'y', texM: 1.4 })
    b.log(v3(-2.0, 2.95, 0), v3(2.0, 2.95, 0), 0.15, 7, true)
  }
  if (b.site) { (stone ? stonePile : (bb: Builder, x: number, z: number) => sitePile(bb, x, z, 4, 2.6))(b, 0, 1.4); return [] }
  // leaves: hinged at the posts' inner faces; closed they meet at x = 0 in the middle of the depth
  const lw = inner, lh = 2.6, lt = 0.08, y0 = 0.08
  const leaf = (side: -1 | 1): Parts => {
    const L = new Builder(Infinity)
    const cx = -side * lw / 2 // leaf space: hinge at x = 0, the leaf runs toward the middle (-side)
    const boards = Math.round(lw / 0.27)
    for (let k = 0; k < boards; k++) {
      const bx = -side * (k + 0.5) * (lw / boards)
      const sag = damaged && side === 1 && k >= boards - 2 ? -0.35 - 0.2 * (k - boards + 2) : 0 // two boards split short
      L.box('plank', [bx, y0 + (lh + sag) / 2, 0], [lw / boards - 0.012, lh + sag, lt], { grain: 'y', texM: 1.3, tint: [0.92 + 0.08 * ((k * 5) % 3) / 2, 0.92, 0.9] })
    }
    // Z-brace on the inside face (+z): two ledgers and a diagonal between them
    for (const y of [0.55, 2.2]) L.box('plank', [cx, y, lt / 2 + 0.035], [lw - 0.06, 0.2, 0.07], { texM: 1.3 })
    const dl = Math.hypot(lw - 0.3, 1.65), ang = Math.atan2(1.65, lw - 0.3) * side
    L.box('plank', [cx, 1.375, lt / 2 + 0.035], [dl, 0.17, 0.065], { rot: [0, 0, ang], texM: 1.3 })
    // iron strap hinges on the outside face (-z), studs on the stone tier
    const strap = stone ? 0.14 : 0.09
    for (const y of [0.55, 2.2]) L.box('iron', [-side * lw * 0.36, y, -lt / 2 - 0.012], [lw * 0.72, strap, 0.022], { texM: 0.6 })
    if (stone) for (const y of [1.0, 1.4, 1.8]) for (let k = 0; k < 3; k++) L.box('iron', [-side * (0.3 + k * (lw - 0.5) / 2), y, -lt / 2 - 0.015], [0.05, 0.05, 0.03], { texM: 0.3 })
    // drop-bar brackets on the inside
    L.box('iron', [-side * (lw - 0.25), 1.4, lt / 2 + 0.1], [0.08, 0.2, 0.12], { texM: 0.3 })
    return L.geo()
  }
  const bar = new Builder(Infinity)
  const barLen = Math.min(2.7, lw * 2 - 0.4)
  bar.box('plank', [0, 0, 0], [barLen, 0.14, 0.11], { texM: 1.3 }) // pivot at its middle
  const pivotX = -0.22 // on the left leaf, near its free edge
  return [
    { name: 'leafL', pivot: [-inner, 0, 0], axis: 'y', parts: leaf(-1) },
    { name: 'leafR', pivot: [inner, 0, 0], axis: 'y', parts: leaf(1) },
    // the swing bar rides the left leaf: its pivot is given in the left leaf's space (hinge at x = 0)
    { name: 'bar', pivot: [inner + pivotX, 1.42, lt / 2 + 0.2], axis: 'z', parts: bar.geo(), parent: 'leafL' },
  ]
}

/** Watchtower: log-crib legs with X braces to a plank platform at 5.8 m, a solid parapet to 6.9 m, an open band and a
 *  bark hip roof (eaves 8.0, apex 8.45); ladder on the inside face. Stone tier: the lowest 3 m a stone plinth-tower. */
function watchtower(b: Builder, tier: FangTier, state: FangState) {
  const stone = tier === 'stone', damaged = state === 'damaged', c = 1.32
  const base = stone ? 3.0 : -0.3
  if (stone) {
    b.box('stone', [0, 1.5, 0], [3.0, 3.0, 3.0], { texM: 2.2 })
    b.box('stone', [0, 3.04, 0], [3.1, 0.12, 3.1], { texM: 2.2, tint: [1.08, 1.08, 1.08] })
    if (damaged) rubbleChips(b, 1.0, 1.5, 81)
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    if (damaged && sx === 1 && sz === -1 && !stone) { b.snapped(sx * c, sz * c, 0.17, 3.2, 90); b.log(v3(sx * c, 3.4, sz * c), v3(sx * c, 8.0, sz * c), 0.15, 6); continue }
    b.log(v3(sx * c, base, sz * c), v3(sx * c, 6.9, sz * c), 0.17, 7)
    b.log(v3(sx * c, 6.9, sz * c), v3(sx * c * 0.98, 8.0, sz * c * 0.98), 0.1, 5)
  }
  // X braces on every face, in tiers between the legs
  const tiers = stone ? [[3.15, 5.6]] : [[0.35, 2.95], [2.95, 5.6]]
  for (const [y0, y1] of tiers) {
    for (let f = 0; f < 4; f++) {
      const ang = f * Math.PI / 2, out = c + 0.13
      const P = (u: number, y: number) => v3(Math.cos(ang) * out - Math.sin(ang) * u, y, Math.sin(ang) * out + Math.cos(ang) * u)
      if (damaged && f === 1 && y0 < 3) { b.log(P(-c, y0), P(0.1, (y0 + y1) / 2 - 0.3), 0.07, 5, true); continue }
      b.log(P(-c, y0), P(c, y1), 0.075, 5)
      b.log(P(c, y0), P(-c, y1), 0.075, 5)
      b.log(P(-c, y1), P(c, y1), 0.08, 5) // a ring beam
    }
  }
  if (b.site) { sitePile(b, 0, 2.4, 5, 3.0); if (stone) stonePile(b, 0, -2.3) }
  // platform (top at 5.8) on joists, parapet planks to 6.9 (a gap on the inside where the ladder comes up)
  for (const z of [-0.9, 0, 0.9]) b.log(v3(-1.5, 5.6, z), v3(1.5, 5.6, z), 0.1, 5)
  b.box('plank', [0, 5.74, 0], [3.0, 0.12, 3.0], { texM: 1.6 })
  for (let f = 0; f < 4; f++) {
    const rot = f * Math.PI / 2
    const g = (u: number, len: number) => {
      const cx = Math.cos(rot) * 1.47 - Math.sin(rot) * u, cz = Math.sin(rot) * 1.47 + Math.cos(rot) * u
      const broken = damaged && f === 3
      b.box('plank', [cx, 6.35 - (broken ? 0.2 : 0), cz], [0.06, broken ? 0.7 : 1.1, len], { rot: [0, -rot, 0], grain: 'z', texM: 1.4 })
    }
    if (f === 1) { g(-0.85, 1.25); g(0.85, 1.25) } else g(0, 2.88)
    // top rail
    b.box('plank', [Math.cos(rot) * 1.47, 6.93, Math.sin(rot) * 1.47], [0.12, 0.08, 3.0], { rot: [0, -rot, 0], grain: 'z' })
  }
  // ladder on the inside face (+z), within the footprint
  const lz = 1.05
  for (const lx of [-0.28, 0.28]) b.log(v3(lx, stone ? 3.05 : 0, lz), v3(lx, 6.3, lz - 0.12), 0.045, 4)
  for (let y = stone ? 3.35 : 0.3; y < 5.6; y += 0.36) {
    if (damaged && Math.abs(y - 1.38) < 0.2) continue
    b.log(v3(-0.3, y, lz - (y / 6.3) * 0.12), v3(0.3, y, lz - (y / 6.3) * 0.12), 0.03, 4)
  }
  if (stone) for (let y = 0.3; y < 3.0; y += 0.36) b.box('stone', [0, y, 1.56], [0.55, 0.1, 0.14], { texM: 2.2 }) // steps cut in the plinth's face
  // hip roof: four bark faces from the eaves square (±1.72 at 8.0) to the apex (8.45), a fascia board round the eaves
  if (b.lim < 8) return
  const e = 1.72, ey = 8.0, ay = damaged ? 8.3 : 8.45
  const roof = new THREE.BufferGeometry()
  const pos: number[] = [], uv: number[] = []
  const corners = [[-e, -e], [e, -e], [e, e], [-e, e]]
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4]
    pos.push(ax, ey, az, bx, ey, bz, 0, ay, 0)
    uv.push(0, 0, 2 * e / 1.2, 0, e / 1.2, Math.hypot(e, ay - ey) / 1.2)
  }
  roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  roof.computeVertexNormals()
  // the faces wind outward when seen from above; the underside is a second copy, reversed
  const under = roof.clone().translate(0, -0.06, 0)
  const top = winding(roof, 1)
  b.add('roof', top); b.add('roof', winding(under, -1), [0.6, 0.6, 0.6])
  for (let f = 0; f < 4; f++) b.box('plank', [Math.cos(f * Math.PI / 2) * e, ey - 0.06, Math.sin(f * Math.PI / 2) * e], [0.05, 0.16, 2 * e + 0.05], { rot: [0, -f * Math.PI / 2, 0], grain: 'z' })
}

/** Makes every triangle of a non-indexed geometry face up (`up` = 1) or down (-1). */
function winding(g: THREE.BufferGeometry, up: 1 | -1): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, a = v3(0, 0, 0), b = v3(0, 0, 0), c = v3(0, 0, 0)
  for (let k = 0; k < p.count; k += 3) {
    a.fromBufferAttribute(p, k); b.fromBufferAttribute(p, k + 1); c.fromBufferAttribute(p, k + 2)
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (Math.sign(n.y) !== up) {
      p.setXYZ(k + 1, c.x, c.y, c.z); p.setXYZ(k + 2, b.x, b.y, b.z)
      const uv = g.attributes.uv as THREE.BufferAttribute, u1 = [uv.getX(k + 1), uv.getY(k + 1)]
      uv.setXY(k + 1, uv.getX(k + 2), uv.getY(k + 2)); uv.setXY(k + 2, u1[0], u1[1])
    }
  }
  g.computeVertexNormals()
  return g
}

/** Storehouse: a log-crib house 5 x 3.7 (notched corners, log ends showing), plank door and gables, a low 17-degree
 *  bark roof over the whole 6.5 x 4.5 with a lean-to end sheltering a log pile and barrels. */
function storehouse(b: Builder, state: FangState) {
  const damaged = state === 'damaged'
  const x0 = -3.0, x1 = 2.0, z0 = -1.72, z1 = 1.72, r = 0.15, step = 0.142, top = 3.1 // notched: a wall's logs touch
  let course = 0
  for (let y = r; y < top; y += step, course++) {
    const along = course % 2 === 0
    if (along) {
      for (const z of [z0, z1]) {
        if (damaged && z === z1 && y > 2.3 && course % 4 === 0) continue // top logs of the front wall knocked off
        if (z === z1 && y < 1.95 && y > 0.2) { // the door gap (1.1 m) in the front wall
          b.log(v3(x0 - 0.28, y, z), v3(-0.6, y, z), r, 6, true); b.log(v3(0.5, y, z), v3(x1 + 0.28, y, z), r, 6, true); continue
        }
        b.log(v3(x0 - 0.28, y, z), v3(x1 + 0.28, y, z), r, 6, true)
      }
    } else {
      for (const x of [x0, x1]) b.log(v3(x, y, z0 - 0.28), v3(x, y, z1 + 0.28), r, 6, true)
    }
  }
  if (b.site) { sitePile(b, 2.6, 0.2, 5, 2.6, 'z'); return }
  b.box('plank', [-0.05, 1.0, z1 + 0.02], [1.15, 1.95, 0.08], { grain: 'y', texM: 1.3 }) // door
  b.box('plank', [-0.05, 2.07, z1 + 0.1], [1.4, 0.18, 0.16], { texM: 1.3 }) // lintel
  b.box('iron', [-0.4, 1.4, z1 + 0.07], [0.5, 0.07, 0.02], { texM: 0.4 }); b.box('iron', [-0.4, 0.55, z1 + 0.07], [0.5, 0.07, 0.02], { texM: 0.4 })
  // gables: plank triangles on the short ends, from the wall top to the ridge
  const ridge = 3.68, eave = 3.2, rz = 2.25, ry0 = 3.1
  for (const x of [x0, x1]) {
    const g = new THREE.BufferGeometry()
    const h = ridge - 0.14 - ry0, w = z1 + 0.15
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, ry0, -w, x, ry0, w, x, ry0 + h, 0, x, ry0, w, x, ry0, -w, x, ry0 + h, 0], 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2 * w / 1.3, 0, w / 1.3, h / 1.3, 0, 0, 2 * w / 1.3, 0, w / 1.3, h / 1.3], 2))
    g.computeVertexNormals()
    b.add('plank', g, [0.85, 0.85, 0.85])
  }
  // the roof: two slabs from the eaves (z = ±2.25 at 3.2) to the ridge (3.78), x from -3.25 to 3.25
  const run = Math.hypot(rz, ridge - eave), pitch = Math.atan2(ridge - eave, rz)
  for (const s of [-1, 1]) {
    const cut = damaged && s === 1 // the front slope (the side the game camera sees) torn open
    const len = cut ? 4.2 : 6.5, cx = cut ? -1.1 : 0
    b.box('roof', [cx, (eave + ridge) / 2 + 0.05, s * rz / 2], [len, 0.09, run + 0.05], { rot: [s * pitch, 0, 0], texM: 1.5 })
    if (cut) b.box('plank', [2.2, (eave + ridge) / 2 + 0.05, s * rz / 2], [1.8, 0.04, run], { rot: [s * pitch, 0, 0], texM: 1.5, tint: [0.75, 0.72, 0.7] }) // bare boards where the bark is torn off
  }
  b.log(v3(-3.25, ridge + 0.03, 0), v3(3.25, ridge + 0.03, 0), 0.085, 6, true) // ridge log
  // lean-to end: two posts under the roof, a log pile and barrels (inside the footprint)
  for (const z of [-1.95, 1.95]) b.log(v3(2.95, 0, z), v3(2.95, eave - 0.05, z), 0.09, 6)
  for (let i = 0; i < 6; i++) {
    const row = i < 3 ? 0 : i < 5 ? 1 : 2, k = row === 0 ? i : row === 1 ? i - 3 : 0, n = 3 - row
    const y = 0.13 + row * 0.23, z = -1.5 + (k - (n - 1) / 2) * 0.28
    b.log(v3(2.25, y, z - 0.0), v3(3.05, y, z), 0.13, 6, true)
  }
  for (const [bx, bz] of [[2.6, 0.5], [2.65, 1.25]]) { // barrels: staves (planks) and iron hoops
    const st = new THREE.CylinderGeometry(0.3, 0.3, 0.85, 10, 1, false)
    const pos = st.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), k = 1 + 0.1 * (1 - (2 * y / 0.85) ** 2); pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k) }
    st.computeVertexNormals()
    b.add('plank', st.translate(bx, 0.425, bz))
    for (const hy of [0.15, 0.7]) b.add('iron', new THREE.CylinderGeometry(0.315, 0.315, 0.05, 10, 1, true).translate(bx, hy, bz))
  }
  // sacks by the door
  for (const [sx, sz] of [[0.9, 1.95], [1.35, 1.92]]) b.add('plank', rockGeometry(sx * 10, 1, 0.12).scale(0.26, 0.36, 0.22).translate(sx, 0.32, sz), [1.25, 1.12, 0.92])
}

/** Torch (4b): post, iron cresset, pitch rag; the flame is its own part. */
function torch(b: Builder) {
  const t = torchParts()
  b.add('bark', t.post); b.add('iron', t.iron); b.add('pitch', t.rag); b.add('flame', t.flame)
}

/** Brazier: an iron bowl at 1.1 m, 0.8 m wide, on a dry-stone stand, coals and a flame. */
function brazier(b: Builder, state: FangState) {
  const stand = new THREE.CylinderGeometry(0.27, 0.36, 0.86, 8, 2).translate(0, 0.43, 0)
  b.add('stone', stand)
  for (let k = 0; k < 6; k++) { // a ring of rough stones round the stand's foot (dry stone)
    const a = k / 6 * Math.PI * 2
    b.add('stone', rockGeometry(100 + k, 1, 0.2).scale(0.17, 0.12, 0.14).rotateY(a).translate(Math.cos(a) * 0.36, 0.09, Math.sin(a) * 0.36))
  }
  const prof = [[0.12, 0.86], [0.2, 0.9], [0.33, 1.0], [0.4, 1.1], [0.42, 1.12], [0.38, 1.1], [0.3, 1.0], [0.16, 0.93]].map(([r, y]) => new THREE.Vector2(r, y))
  if (state !== 'damaged') b.add('iron', new THREE.LatheGeometry(prof, 12))
  else b.add('iron', new THREE.LatheGeometry(prof, 12).rotateZ(0.2).translate(0.15, -0.05, 0))
  for (let k = 0; k < 3; k++) b.add('iron', new THREE.BoxGeometry(0.04, 0.3, 0.04).translate(0.3, 0.95, 0).rotateY(k * 2.09))
  b.add('pitch', rockGeometry(7, 1, 0.3).scale(0.33, 0.1, 0.33).translate(0, 1.03, 0)) // coals
  const quads = [0, Math.PI / 3, -Math.PI / 3].map((a) => new THREE.PlaneGeometry(0.85, 1.15).translate(0, 1.04 + 0.575, 0).rotateY(a + 0.3))
  b.add('flame', mergeGeometries(quads)!); quads.forEach((g) => g.dispose())
}

/** Alarm bell: a 3 m two-post frame with raking struts, a crossbeam under a small gable roof; the dark bronze bell
 *  (~0.6 m) swings on its axle with the clapper inside; the rope hangs from the yoke lever. */
function bellFrame(b: Builder, state: FangState): Moving[] {
  const damaged = state === 'damaged'
  for (const s of [-1, 1]) {
    b.box('plank', [s * 0.72, 1.3, 0], [0.2, 2.9, 0.2], { grain: 'y', texM: 1.4, rot: damaged && s === 1 ? [0, 0, 0.04] : undefined })
    for (const dz of [-1, 1]) {
      const len = Math.hypot(0.34, 1.0), ang = Math.atan2(0.34, 1.0)
      b.box('plank', [s * 0.72, 0.5, dz * 0.17], [0.1, len, 0.1], { grain: 'y', texM: 1.4, rot: [dz * ang, 0, 0] })
    }
  }
  b.box('plank', [0, 2.62, 0], [1.75, 0.22, 0.24], { texM: 1.4 })
  if (b.site) { sitePile(b, 0, 0.9, 3, 1.6); return [] }
  const pitch = 0.45
  for (const s of [-1, 1]) b.box('roof', [0, 2.86, s * 0.2], [1.9, 0.05, 0.5], { rot: [s * pitch, 0, 0], texM: 1.2 })
  b.box('plank', [0, 2.97, 0], [1.9, 0.06, 0.06], {})
  // the bell, its yoke and lever (they swing together), the clapper and the rope
  const bell = new Builder(Infinity)
  const prof = [[0.0, 0.0], [0.07, -0.01], [0.11, -0.05], [0.13, -0.16], [0.15, -0.3], [0.2, -0.44], [0.28, -0.55], [0.3, -0.6], [0.27, -0.6], [0.19, -0.5], [0.13, -0.32], [0.1, -0.14], [0.07, -0.06], [0.0, -0.05]]
  bell.add('bronze', new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y - 0.06)), 14))
  bell.box('plank', [0, 0.02, 0], [0.5, 0.14, 0.14], { texM: 0.8 }) // yoke
  bell.box('plank', [0, 0.02, 0.32], [0.08, 0.08, 0.5], { texM: 0.8 }) // lever toward the rope
  bell.log(v3(0, 0.02, 0.56), v3(0, -1.6, 0.56), 0.016, 4, false, 'plank', 0.4) // rope
  const clap = new Builder(Infinity)
  clap.add('iron', new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4).translate(0, -0.26, 0))
  clap.add('iron', new THREE.SphereGeometry(0.045, 6, 4).translate(0, -0.47, 0))
  const axle = 2.46
  b.box('iron', [0, axle, 0], [1.5, 0.04, 0.04], { texM: 0.4 }) // the axle through the posts
  return [
    { name: 'bell', pivot: [0, axle, 0], axis: 'x', parts: bell.geo() },
    { name: 'clapper', pivot: [0, -0.08, 0], axis: 'x', parts: clap.geo(), parent: 'bell' },
  ]
}

/** One building's geometry for a tier and state (new geometries every call: FangBuildingKit caches them). */
export function buildingModel(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built'): FangModel {
  const stone = tier === 'stone' && STONE_TIER[kind]
  const box = FANG_BOXES[kind], h = box?.h ?? (kind === 'bell' ? 3.0 : kind === 'brazier' ? 1.1 : 2.1)
  const b = new Builder(stageLimit(state, h), FANG_BUILDS.indexOf(kind) + 1)
  let moving: Moving[] = []
  if (state === 'rubble') {
    const w = box?.w ?? (kind === 'bell' ? 1.6 : 0.8), d = box?.d ?? (kind === 'bell' ? 0.8 : 0.8)
    if (kind === 'torch') { b.snapped(0, 0, 0.075, 0.3, 5, 0.1); b.log(v3(0.1, 0.07, 0.05), v3(1.6, 0.07, 0.4), 0.065, 6, true); b.add('iron', torchParts().iron.translate(0, -TORCH.post + 0.12, 0.6)) }
    else rubble(b, w, d, stone || kind === 'brazier', FANG_BUILDS.indexOf(kind) * 13 + (stone ? 5 : 0))
  } else if (kind === 'wall') (stone ? wallStone : wallWood)(b, state)
  else if (kind === 'gate') moving = gate(b, stone ? 'stone' : 'wood', state)
  else if (kind === 'watchtower') watchtower(b, stone ? 'stone' : 'wood', state)
  else if (kind === 'storehouse') storehouse(b, state)
  else if (kind === 'torch') { if (b.site) b.post(0, 0, 0.075, -0.3, TORCH.post - 0.12); else torch(b) }
  else if (kind === 'brazier') { if (b.site) { b.add('stone', new THREE.CylinderGeometry(0.3, 0.36, 0.45, 8, 1).translate(0, 0.22, 0)); stonePile(b, 0, 0.9) } else brazier(b, state) }
  else if (kind === 'bell') moving = bellFrame(b, state)
  const parts = b.geo()
  const tris = partsTris(parts) + moving.reduce((n, m) => n + partsTris(m.parts), 0)
  return { parts, moving, tris }
}

// ------------------------------------------------------------------------------------------------------- animation
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x) }
/** Gate pose for an opening fraction `open` (0 shut, 1 open; the game eases it over GATE_SECONDS): the swing bar lifts
 *  first (to upright on its pivot), then the leaves swing inward 90 degrees on their hinges. Radians. */
export function gatePose(open: number): { leaf: number; bar: number } {
  return { bar: ease(open / 0.3) * Math.PI / 2, leaf: ease((open - 0.22) / 0.78) * Math.PI / 2 }
}
/** Bell swing `t` seconds after it was rung (brief 5.3: ±25 deg, 2-3 decaying swings, the clapper lagging): radians
 *  of the bell about its axle and of the clapper relative to the bell. Rest (0, 0) after BELL.seconds. */
export function bellPose(t: number): { bell: number; clapper: number } {
  const swing = (s: number) => (s <= 0 || s >= BELL.seconds ? 0 : THREE.MathUtils.degToRad(BELL.amplitude) * Math.exp(-s / BELL.decay) * Math.sin(2 * Math.PI * s / BELL.period) * Math.min(1, s / 0.15))
  const bell = swing(t), lag = swing(t - BELL.clapperLag) * 0.85
  const max = THREE.MathUtils.degToRad(BELL.clapperMax)
  return { bell, clapper: Math.max(-max, Math.min(max, lag - bell)) }
}

// ------------------------------------------------------------------------------------------------------- materials
export type BuildingMaterials = Record<PartKey, THREE.Material> & { flame: THREE.ShaderMaterial }
/** One material per key for every building (cto R4): bark, planks, stone (castle-style grey, world triplanar),
 *  bark roof, iron, dark bronze, pitch and the flame. */
export function buildingMaterials(tex: TexCache): BuildingMaterials {
  const stone = triplanarMaterial(tex, 'crypt_diff.jpg', 'crypt_nor.jpg', 2.2, { tint: '#cfcdc8', roughness: 0.92, key: 'fang-build-stone' })
  stone.vertexColors = true
  const iron = photoMaterial(tex, 'iron_diff.jpg', 'iron_nor.jpg', { vertexColors: true, roughness: 0.62 })
  iron.metalness = 0.55
  const bronze = photoMaterial(tex, 'iron_diff.jpg', 'iron_nor.jpg', { vertexColors: true, roughness: 0.42, tint: '#b08a55' })
  bronze.metalness = 0.75
  return {
    bark: photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg', { vertexColors: true }),
    plank: photoMaterial(tex, 'planks_diff.jpg', 'planks_nor.jpg', { vertexColors: true, roughness: 0.88 }),
    stone,
    roof: roofMaterial(photoMaterial(tex, 'oak_bark_diff.jpg', 'oak_bark_nor.jpg', { vertexColors: true, tint: '#c9c0b4' })),
    iron, bronze,
    pitch: photoMaterial(tex, 'pine_bark_diff.jpg', null, { vertexColors: true, tint: '#2c241e', roughness: 0.97 }),
    flame: flameMaterial(),
  }
}

/** The bark roof without a visible repeat (live review: a grid of light blotches on the storehouse from the game
 *  camera): the bark is sampled twice, at its own scale and at 0.43x turned 37 degrees, and averaged (macro variation,
 *  no tile grid), and its brightest flecks are compressed so no spot stands out of the roof. The compressed bark is then
 *  lifted by ROOF_LIFT (step 11 task 2: at 1x the storehouse roof read 0.022 on screen at night, a black slab; the
 *  lift is uniform, so the flecks stay compressed and the day roof stays an even weathered bark). Art brief 15 fix 2
 *  (2026-12-20, the roof a hole in the lit ground at dusk): 2.4 -> 3.35, the final mean albedo 0.065 -> 0.090 linear
 *  (the band 0.09-0.12, at its bottom so the roof stays darker than the planks' 0.091; scripts/fang-tex-means.py
 *  texels, the #c9c0b4 tint kept). Art 20 (2026-12-20, textured noon: the roof 0.33 read paler than the walls 0.22):
 *  3.35 -> 2.9, albedo about 0.078. The storehouse, watchtower and bell roofs share it. */
export const ROOF_LIFT = 2.9
/** Art brief 15 fix 3: torchlight on the buildings, full on walls and doors, fading above the flame's 2.6 m to half at
 *  the storehouse ridge (3.78 m) and above (the watchtower's roof at 8 m): [from, to, share] for addPools. */
export const BUILDING_POOL_FADE = [2.6, 3.78, 0.5] as const
/** Chains the ground's torch pools onto every lit building material (the flame and other shader materials are left
 *  alone): no glow, rim or outline, no new light or draw call. */
export function buildingPools(mats: BuildingMaterials, pools: GroundPools): void {
  for (const m of Object.values(mats)) addPools(m, pools, BUILDING_POOL_FADE)
}
export function roofMaterial(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = `#define ROOF_LIFT ${ROOF_LIFT.toFixed(2)}\n` + shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 fangA = texture2D( map, vMapUv );
  vec4 fangB = texture2D( map, mat2( 0.8, -0.6, 0.6, 0.8 ) * vMapUv * 0.43 + vec2( 0.37, 0.71 ) );
  vec4 sampledDiffuseColor = mix( fangA, fangB, 0.5 );
  sampledDiffuseColor.rgb = ROOF_LIFT * min( sampledDiffuseColor.rgb, vec3( 0.07 ) + 0.25 * max( sampledDiffuseColor.rgb - vec3( 0.07 ), vec3( 0.0 ) ) );
  diffuseColor *= sampledDiffuseColor;
#endif`)
  }
  m.customProgramCacheKey = () => 'fang-roof'
  return m
}

/** A built building as a scene object: meshes per material key, the moving parts on their pivots. */
export class FangBuildingObject {
  readonly group = new THREE.Group()
  private pivots = new Map<MovingName, THREE.Object3D>()
  private axes = new Map<MovingName, 'x' | 'y' | 'z'>()
  /** Whether it burns (a built torch or brazier): the game gives it a pooled light. */
  readonly lit: boolean
  constructor(readonly kind: FangBuild, model: FangModel, mats: BuildingMaterials, casts: boolean) {
    this.lit = !!model.parts.flame
    const meshes = (parts: Parts, into: THREE.Object3D) => {
      for (const [k, g] of Object.entries(parts)) {
        const m = new THREE.Mesh(g, mats[k as PartKey])
        m.castShadow = casts && k !== 'flame'; m.receiveShadow = k !== 'flame'
        into.add(m)
      }
    }
    meshes(model.parts, this.group)
    for (const mv of model.moving) { // moving parts are built in their pivot's frame (hinge / axle at the origin)
      const parent = mv.parent ? this.pivots.get(mv.parent)! : this.group
      const pv = new THREE.Group()
      pv.position.set(...mv.pivot)
      meshes(mv.parts, pv)
      parent.add(pv)
      this.pivots.set(mv.name, pv)
      this.axes.set(mv.name, mv.axis)
    }
  }
  private turn(name: MovingName, a: number) {
    const p = this.pivots.get(name)
    if (!p) return
    p.rotation.set(0, 0, 0)
    p.rotation[this.axes.get(name)!] = a
  }
  /** Gate opening fraction 0..1 (leaves swing inward, +z). */
  setGate(open: number) {
    const g = gatePose(open)
    this.turn('leafL', -g.leaf)
    this.turn('leafR', g.leaf)
    this.turn('bar', g.bar)
  }
  /** Bell `t` seconds after it was rung. */
  setBell(t: number) {
    const b = bellPose(t)
    this.turn('bell', b.bell)
    this.turn('clapper', b.clapper)
  }
}

/** Geometry cache + materials for all buildings (the Stronghold, the Build popover icon bake, the game). */
export class FangBuildingKit {
  readonly mats: BuildingMaterials
  private cache = new Map<string, FangModel>()
  constructor(readonly tex: TexCache) { this.mats = buildingMaterials(tex) }
  model(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built'): FangModel {
    const key = `${kind}:${tier === 'stone' && STONE_TIER[kind] ? 'stone' : 'wood'}:${state}`
    let m = this.cache.get(key)
    if (!m) { m = buildingModel(kind, tier, state); this.cache.set(key, m) }
    return m
  }
  /** A scene object for one building; `casts` = the model casts its own shadow (SHADOW_MODE 'model'/'cosmetic',
   *  or any rubble); a 'proxy' building casts through a hidden box instead (proxyBox). */
  make(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built'): FangBuildingObject {
    const casts = SHADOW_MODE[kind] !== 'proxy' || state === 'rubble'
    return new FangBuildingObject(kind, this.model(kind, tier, state), this.mats, casts)
  }
  dispose() {
    for (const m of this.cache.values()) {
      Object.values(m.parts).forEach((g) => g.dispose())
      m.moving.forEach((mv) => Object.values(mv.parts).forEach((g) => g.dispose()))
    }
    this.cache.clear()
    Object.values(this.mats).forEach((m) => m.dispose())
  }
}

/** The hidden shadow proxy of a server box (brief 5.3: the gate and watchtower cast the box, never their frames):
 *  draws nothing, casts the box's shadow. */
export function proxyBox(kind: FangBuild): THREE.Mesh | null {
  const b = FANG_BOXES[kind]
  if (!b) return null
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d).translate(0, b.h / 2, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  m.castShadow = true
  m.receiveShadow = false
  return m
}

// ----------------------------------------------------------------------------------------------------- berry bush
/** Berry bush (brief 5.4): a low dense shrub 1.0-1.4 m high, 1.5-2 m across, dark leaf cards and 24 clusters of dark
 *  red-black berries. Each berry vertex carries `aRank` (its cluster's order, 0..1): the berry material hides clusters
 *  ranked at or above the bush's fill, so picked (0) and regrowing (1/3, 2/3) bushes share one mesh. */
export const BERRY_CLUSTERS = 24
export const BERRY_STEPS = [0, 1 / 3, 2 / 3, 1]
export function berryBush(seed = 17): { leaves: THREE.BufferGeometry; berries: THREE.BufferGeometry; tris: number } {
  const r = rand(seed), radius = 0.85, height = 1.25
  const cards: THREE.BufferGeometry[] = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + r() * 0.4, e = i < 6 ? 0.15 + r() * 0.25 : 0.45 + r() * 0.9
    const c = v3(Math.cos(a) * Math.cos(e) * radius * 0.78, 0.2 + Math.sin(e) * height * 0.62, Math.sin(a) * Math.cos(e) * radius * 0.78)
    const yaw = r() * Math.PI, s = radius * (0.95 + r() * 0.3)
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(s, s)
      if (k === 2) g.rotateX(-Math.PI / 2 + (r() - 0.5) * 0.4)
      else g.rotateY(yaw + k * Math.PI / 2)
      cards.push(g.translate(c.x, c.y, c.z))
    }
  }
  const leaves = mergeGeometries(cards)!
  cards.forEach((g) => g.dispose())
  const p = leaves.attributes.position as THREE.BufferAttribute, n = leaves.attributes.normal as THREE.BufferAttribute, v = v3(0, 0, 0)
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) - height * 0.3, p.getZ(i)).normalize(); v.y += 0.4; v.normalize(); n.setXYZ(i, v.x, v.y, v.z) }
  // berry clusters: 5 berries each, on the outside of the leaves, most of them on the upper half the camera sees
  const berries: THREE.BufferGeometry[] = []
  const order = [...Array(BERRY_CLUSTERS).keys()].sort(() => r() - 0.5)
  for (let i = 0; i < BERRY_CLUSTERS; i++) {
    const a = (i / BERRY_CLUSTERS) * Math.PI * 2 * 3 + r() * 0.5, e = 0.1 + r() * 0.95
    const cx = Math.cos(a) * Math.cos(e) * (radius + 0.08), cy = 0.25 + Math.sin(e) * height * 0.72, cz = Math.sin(a) * Math.cos(e) * (radius + 0.08)
    const rank = order[i] / BERRY_CLUSTERS
    for (let k = 0; k < 5; k++) {
      // each berry turned its own way, normals from its centre: a round glint, never a whole bush of facets flashing
      const b = new THREE.OctahedronGeometry(0.045 + r() * 0.015, 0).rotateX(r() * 6).rotateY(r() * 6)
      const bp = b.attributes.position as THREE.BufferAttribute, bn = b.attributes.normal as THREE.BufferAttribute
      for (let q = 0; q < bp.count; q++) { const d = v3(bp.getX(q), bp.getY(q), bp.getZ(q)).normalize(); bn.setXYZ(q, d.x, d.y, d.z) }
      b.translate(cx + (r() - 0.5) * 0.13, cy - k * 0.025 + (r() - 0.5) * 0.08, cz + (r() - 0.5) * 0.13)
      const rk = new Float32Array(b.attributes.position.count).fill(rank)
      b.setAttribute('aRank', new THREE.BufferAttribute(rk, 1))
      b.deleteAttribute('uv')
      berries.push(b)
    }
  }
  const bg = mergeGeometries(berries)!
  berries.forEach((g) => g.dispose())
  return { leaves, berries: bg, tris: trisOf(leaves) + trisOf(bg) }
}

/** The bush's leaves (the oak leaf card regraded to the brief's dark green #2c3a2a-#4a5233: bush_leaves.png) and its
 *  berries (glossy dark red-black, roughness 0.4, a dim sky reflection so no berry flashes white at the camera). `instanced`: the fill comes from the per-instance attribute `aBerry` (InstancedBufferAttribute,
 *  0..1), else from `material.userData.fill.value`. */
export function berryMaterials(tex: TexCache, instanced = false): { leaves: THREE.MeshStandardMaterial; berries: THREE.MeshStandardMaterial & { userData: { fill: { value: number } } } } {
  const leaves = foliageMaterial(tex, 'bush_leaves.png', '#c4c8bc')
  const berries = new THREE.MeshStandardMaterial({ color: '#4a0f18', roughness: 0.4, metalness: 0, envMapIntensity: 0.25 }) as THREE.MeshStandardMaterial & { userData: { fill: { value: number } } }
  const fill = { value: 1 }
  berries.userData.fill = fill
  berries.onBeforeCompile = (shader) => {
    shader.uniforms.uBerry = fill
    shader.vertexShader = 'attribute float aRank;\nuniform float uBerry;\n' + (instanced ? 'attribute float aBerry;\n' : '') + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  float fangFill = ${instanced ? 'aBerry' : 'uBerry'};
  if (aRank >= fangFill - 1e-4) transformed = vec3(0.0);`)
  }
  berries.customProgramCacheKey = () => 'fang-berries-' + (instanced ? 'i' : 'u')
  return { leaves, berries }
}

/** The model's bounds with every moving part in its rest pose (gate shut, bell still): the box-fit check. */
export function modelBounds(m: FangModel): THREE.Box3 {
  const box = new THREE.Box3(), tmp = new THREE.Box3()
  const grow = (parts: Parts, off: THREE.Vector3) => {
    for (const g of Object.values(parts)) { g.computeBoundingBox(); tmp.copy(g.boundingBox!).translate(off); box.union(tmp) }
  }
  grow(m.parts, v3(0, 0, 0))
  const at = new Map<MovingName, THREE.Vector3>()
  for (const mv of m.moving) {
    const o = v3(...mv.pivot).add(mv.parent ? at.get(mv.parent)! : v3(0, 0, 0))
    at.set(mv.name, o)
    grow(mv.parts, o)
  }
  return box
}
