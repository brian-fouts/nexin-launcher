// Of Fire and Fang buildings (art brief docs/art/of-fire-and-fang.md, step 5.3-5.4): wall, gate, watchtower,
// storehouse, torch, brazier, alarm bell in the wood tier (sharpened logs, planks, bark roofs) and the stone tier
// (castle-style grey stone), each in its build stages (footing, half, full), battered (90-50% HP), damaged (< 50%) and
// destroyed (a low rubble pile), a gate with its bar broken and a brazier torn down (brief of-fire-and-fang-repairs.md),
// plus the berry bush with its picked state. Code-built low-poly geometry wearing the 4a/4b CC0
// photo textures (credits: public/art-textures/fang/CREDITS.txt). The Stronghold shows them; the game instances
// them per kind, tier and state (cto R1/R4: one geometry per look, one material per material key).
//
// Frame: origin at the building's foot centre, +y up, +x along a wall / gate, +z the inside (village) face. Every
// building with a server shade box (FANG_BOXES, brief 5.3) stays within box + 0.3 m on every side and on top and fills
// it to within 0.3 m (fangBuildings.test.ts measures it); the gate (its leaves swing out of the box) and the watchtower
// (an open band under the roof) cast with a hidden proxy of the box instead (SHADOW_MODE 'proxy').
// Shared copy: arcade-frontend/src/art/fangBuildings.ts (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'
import { TEXEL } from './fangBodyShader'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise2 } from './terrainLogic'
import { TORCH } from './fangLogic'
import { TexCache, addPools, flameMaterial, foliageMaterial, photoMaterial, triplanarMaterial, type GroundPools } from './fangMaterials'
import { limb } from './fangTrees'
import { rand, rockGeometry, torchParts } from './fangLand'

export type FangBuild = 'wall' | 'gate' | 'watchtower' | 'storehouse' | 'torch' | 'brazier' | 'bell' | 'forge'
export const FANG_BUILDS: FangBuild[] = ['wall', 'gate', 'watchtower', 'storehouse', 'torch', 'brazier', 'bell', 'forge']
export type FangTier = 'wood' | 'stone'
/** site1/site2 = a site being built (footing, half height), built, battered (90-50% HP), damaged = wrecked (< 50%),
 *  rubble (destroyed). */
export type FangState = 'site1' | 'site2' | 'built' | 'battered' | 'damaged' | 'rubble'
export const FANG_STATES: FangState[] = ['site1', 'site2', 'built', 'battered', 'damaged', 'rubble']
/** The server's building kind codes (arcade-backend fang_village KINDS: wall, gate, tower, torch, brazier, bell,
 *  storehouse) as kit kinds: SERVER_KINDS[code]. */
export const SERVER_KINDS: FangBuild[] = ['wall', 'gate', 'watchtower', 'torch', 'brazier', 'bell', 'storehouse', 'forge']
/** A building row's look: its build stage (0..3, 3 = built: footing, half height, full) and HP in percent. */
export function buildState(stage: number, hpPct: number): FangState {
  if (stage >= 3 && hpPct <= 0) return 'rubble'
  if (stage <= 0) return 'site1'
  if (stage === 1) return 'site2'
  return hpPct < 50 ? 'damaged' : 'built'
}
/** The HP (percent, 5% steps) at and under which a finished building looks battered: the repair list's own line. */
export const BATTERED_HP = 90
/** What a building's row shows: its HP look and whether it is sabotaged (row[12]: a gate's bar broken, a brazier torn
 *  down). The two are separate: any HP look goes with either. */
export type FangLook = { state: FangState; sabotaged: boolean }
export const SABOTAGE_KINDS: FangBuild[] = ['gate', 'brazier']
/** A building row's full look, battered and sabotage included: a pure function of the row. The game still draws
 *  buildState's looks; build plan step 13 moves it to this one. */
export function buildLook(kind: FangBuild, stage: number, hpPct: number, sabotaged = false): FangLook {
  const s = buildState(stage, hpPct), done = stage >= 3 && s !== 'rubble'
  return { state: done && s === 'built' && hpPct <= BATTERED_HP ? 'battered' : s, sabotaged: done && sabotaged && SABOTAGE_KINDS.includes(kind) }
}
/** Which kinds have a stone tier (N4 upgrades; the watchtower's stone plinth is the brief's 5.3 look). */
export const STONE_TIER: Record<FangBuild, boolean> = { wall: true, gate: true, watchtower: true, storehouse: false, torch: false, brazier: false, bell: false, forge: false }

/** The server shade box per kind (brief 5.3: w along x, d along z, h; standing on the ground at its centre), or null
 *  for the small lights and the bell, which are not casters (SH8: their real shadow is cosmetic). */
export const FANG_BOXES: Record<FangBuild, { w: number; d: number; h: number } | null> = {
  wall: { w: 4.0, d: 0.6, h: 2.8 }, gate: { w: 4.0, d: 0.6, h: 2.8 }, watchtower: { w: 3.0, d: 3.0, h: 8.2 },
  storehouse: { w: 6.0, d: 4.0, h: 3.5 }, torch: null, brazier: null, bell: null, forge: { w: 3.5, d: 3.5, h: 2.5 },
}
/** How the shadow is cast: the model itself (it fits its box), a hidden box proxy (the model's own shadow off), or
 *  the model's cosmetic shadow (no server box). Rubble never casts tall (its box is gone): its model shadow is fine. */
export const SHADOW_MODE: Record<FangBuild, 'model' | 'proxy' | 'cosmetic'> = {
  wall: 'model', gate: 'proxy', watchtower: 'proxy', storehouse: 'model', torch: 'cosmetic', brazier: 'cosmetic', bell: 'cosmetic', forge: 'proxy',
}
/** The box tolerance (brief 5.3: inside box + 0.3 m, filling it to within 0.3 m). */
export const BOX_SLACK = 0.3
/** Triangle budgets (cto R2, brief section 2). */
export const BUILD_BUDGET: Record<FangBuild, number> = { wall: 300, gate: 2500, watchtower: 2500, storehouse: 2500, torch: 200, brazier: 2500, bell: 2500, forge: 2500 }
/** Gate leaves open/close time (brief 5.3: 0.8-1.2 s, eased) and the bell's swing (±25 deg, 2-3 decaying swings). */
export const GATE_SECONDS = 1.0
export const BELL = { amplitude: 25, period: 1.5, decay: 1.7, seconds: 5.5, clapperLag: 0.14, clapperMax: 16 }
/** Light point (flame centre) of the lit kinds, above the foot. */
export const FLAME_AT: Partial<Record<FangBuild, [number, number, number]>> = { torch: [0, TORCH.flame, 0], brazier: [0, 1.38, 0] }

export type PartKey = 'bark' | 'plank' | 'stone' | 'roof' | 'iron' | 'bronze' | 'pitch' | 'flame'
export type Parts = Partial<Record<PartKey, THREE.BufferGeometry>>
export type MovingName = 'leafL' | 'leafR' | 'bar' | 'bell' | 'clapper' | 'barL' | 'barR' | 'bowl' | 'coals'
/** A part that turns about `axis` through `pivot` (gate leaves on their hinges, the swing bar, bell and clapper). */
export type Moving = { name: MovingName; pivot: [number, number, number]; axis: 'x' | 'y' | 'z'; parts: Parts; parent?: MovingName }
export type FangModel = { parts: Parts; moving: Moving[]; tris: number; /** a torn-down wreck (sabotagePose) */ wreck?: boolean }

// ----------------------------------------------------------------------------------------------------- geometry kit
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export type RGB = [number, number, number]
/** Vertex colours multiply the photo textures: fresh-cut log ends read as pale wood on the bark (as the 4a palisade). */
export const CUT: RGB = [2.1, 1.75, 1.35], PLAIN: RGB = [1, 1, 1], SPLIT: RGB = [1.85, 1.5, 1.15]
/** Fresh breaks (repairs brief 2): wood #a38a64 on the bark's and the planks' mean colour, stone a lighter clean grey. */
const COAL: RGB = [0.75, 0.75, 0.78]
export const FRESH_BARK: RGB = [4.7, 4.4, 3.05], FRESH: RGB = [2.6, 2.2, 1.45], FRESH_STONE: RGB = [2.1, 2.1, 2.1]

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
export class Builder {
  parts: Record<string, THREE.BufferGeometry[]> = {}
  constructor(public lim = Infinity, public seed = 1) {}
  get site() { return this.lim < Infinity }
  add(key: PartKey, g: THREE.BufferGeometry, c: RGB = PLAIN) { (this.parts[key] ??= []).push(paint(g, c)) }
  /** A log from a to b (bark), skipped when it starts above the cut; capped with pale cut ends when `ends`. */
  log(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6, ends = false, key: PartKey = 'bark', texM = 2.0, tint: RGB = PLAIN) {
    if (Math.min(a.y, b.y) - r > this.lim) return
    this.add(key, limb(a, b, r, r * 0.97, sides, texM), tint)
    if (ends) for (const [p, q] of [[a, b], [b, a]] as const) this.add(key, disc(p, p.clone().sub(q).normalize(), r, sides), CUT)
  }
  /** An upright log from `y0` to `top`, a sharpened tip of `tip` m on top; cut flat (fresh end) at the site height. */
  post(x: number, z: number, r: number, y0: number, top: number, tip = 0, lean = 0, sides = 6, tipTint: RGB = CUT) {
    if (y0 > this.lim) return
    const cut = top > this.lim
    const neck = cut ? this.lim : top - tip
    const a = v3(x, y0, z), b = v3(x + lean * (neck - y0), neck, z)
    this.add('bark', limb(a, b, r, r * 0.97, sides, 2.0))
    if (cut || !tip) { this.add('bark', disc(b, v3(0, 1, 0), r * 0.95, sides - 1), CUT); return }
    const point = v3(x + lean * (top - y0), top, z)
    const cone = new THREE.ConeGeometry(r * 0.97, tip, sides - 1, 1, true).translate(0, tip / 2, 0)
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), point.clone().sub(b).normalize())).translate(b.x, b.y, b.z)
    this.add('bark', cone, tipTint)
  }
  /** A split / snapped log top (damage): the shaft ends in a ragged slanted point of pale splintered wood. */
  snapped(x: number, z: number, r: number, top: number, seed: number, tip = 0.25, tint: RGB = SPLIT) {
    const rr = rand(seed), len = tip * (1 + rr())
    this.add('bark', limb(v3(x, -0.3, z), v3(x, top, z), r, r * 0.97, 6, 2.0))
    const cone = new THREE.ConeGeometry(r * 0.97, len, 5, 1, true).translate(0, len / 2, 0)
    cone.rotateZ((rr() - 0.5) * 0.9).rotateY(rr() * 6).translate(x + (rr() - 0.5) * 0.08, top, z)
    this.add('bark', cone, tint)
  }
  /** A box (planks, stone, iron): skipped when its bottom is above the cut. */
  box(key: PartKey, c: [number, number, number], s: [number, number, number], o: { rot?: [number, number, number]; grain?: 'x' | 'y' | 'z'; texM?: number; tint?: RGB; uv?: [number, number] } = {}) {
    const bottom = c[1] - s[1] / 2
    if (bottom > this.lim) return
    const g = boxGeo(s[0], s[1], s[2], o.texM ?? 1.6, o.grain ?? 'x')
    if (o.uv) (g.attributes.uv as THREE.BufferAttribute).applyMatrix3(new THREE.Matrix3().makeTranslation(...o.uv)) // one piece of a bigger board: its photo carries on
    if (o.rot) g.rotateX(o.rot[0]).rotateY(o.rot[1]).rotateZ(o.rot[2])
    this.add(key, g.translate(c[0], c[1], c[2]), o.tint ?? PLAIN)
  }
  /** A square iron stud on a leaf's outside face (its front at `z`, looking -z): a low pyramid, 4 triangles. */
  stud(x: number, y: number, z: number) {
    this.add('iron', new THREE.ConeGeometry(0.045, 0.045, 4, 1, true).rotateY(Math.PI / 4).rotateX(-Math.PI / 2).translate(x, y, z + 0.02))
  }
  /** A snapped board's end: pale torn wood `h` high from `y`, its edge ragged (three splinters). */
  torn(x: number, y: number, z: number, w: number, t: number, h: number, up = 1, ry = 0) {
    const p: number[] = [], n = 3, top = [0.45, 1, 0.65]
    for (let k = 0; k < n; k++) {
      const x0 = -w / 2 + (w * k) / n, x1 = x0 + w / n, m = x0 + (w / n) * 0.4, y1 = up * h * top[k]
      for (const s of [1, -1]) {
        const zz = s * t / 2, a = [x0, 0, zz], b = [x1, 0, zz], c = [m, y1, zz]
        p.push(...a, ...(s * up > 0 ? [...b, ...c] : [...c, ...b]))
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.filter((_, i) => i % 3 !== 2).map((v) => v / 1.3), 2))
    g.computeVertexNormals()
    this.add('plank', g.rotateY(ry).translate(x, y, z), FRESH)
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
export function disc(p: THREE.Vector3, n: THREE.Vector3, r: number, sides: number): THREE.BufferGeometry {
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
  const damaged = state === 'damaged', battered = state === 'battered'
  logs.forEach((l, k) => {
    const lx = -2 + (l.x + 2) * spread
    if (damaged && (k === 4 || k === 9)) return // knocked out
    if (damaged && (k === 3 || k === 5 || k === 10)) { b.snapped(lx, -0.12, l.r, 1.1 + 0.5 * ((k * 7) % 3) / 2, 40 + k, 0.25, FRESH_BARK); return }
    if (battered && (k === 4 || k === 5)) { b.snapped(lx, -0.12, l.r, l.h - 1.0, 44 + k, 0.17, FRESH_BARK); return } // two neighbours, snapped 0.6-0.8 m under their tips
    b.post(lx, -0.12, l.r, -0.3, l.h, 0.32, l.lean, 6, (battered && (k === 3 || k === 6)) || (damaged && (k === 2 || k === 8 || k === 11)) ? FRESH_BARK : undefined) // the logs beside the break: tips split pale
  })
  b.log(v3(-2, 0.85, 0.13), v3(2, 0.85, 0.13), 0.065, 5)
  if (battered || damaged) { // the upper rail split where the logs went, its pale ends apart
    b.log(v3(-2, 2.05, 0.13), v3(-0.8, 1.98, 0.17), 0.065, 5); b.log(v3(-0.15, 1.93, 0.2), v3(2, 2.05, 0.13), 0.065, 5)
b.log(v3(-0.98, 1.99, 0.17), v3(-0.62, 1.95, 0.19), 0.068, 4, false, 'bark', 2, FRESH_BARK); b.log(v3(-0.3, 1.9, 0.22), v3(0.06, 1.94, 0.19), 0.068, 4, false, 'bark', 2, FRESH_BARK)
  } else b.log(v3(-2, 2.05, 0.13), v3(2, 2.05, 0.13), 0.065, 5)
  if (damaged) for (const s of [-1, 1]) { // the two logs knocked out of the row lie at its foot, one on each side, between the struts
    const z = s * 0.37, y = 0.145, a = v3(s * 0.62, y, z - 0.015), e = v3(-s * 0.63, y, z + 0.015), d = e.clone().sub(a).normalize()
    b.log(a, e, 0.15, 6); b.add('bark', disc(a, d.clone().negate(), 0.15, 6))
    const torn = new THREE.ConeGeometry(0.148, 0.26, 5, 1, true).translate(0, 0.13, 0) // the snapped end, pale
    b.add('bark', torn.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d)).translate(e.x, e.y, e.z), FRESH_BARK)
  }
  for (const bx of [-1.15, 1.15]) b.log(v3(bx, -0.05, 0.28), v3(bx, 2.0, 0.17), 0.06, 5)
  if (b.site) sitePile(b, 0, 1.3, 3, 3.2)
}

/** Wall segment, stone: coursed grey stone 0.6 thick, flat coping, two low merlons to 3.1 (squared and capped). */
function wallStone(b: Builder, state: FangState) {
  const damaged = state === 'damaged', battered = state === 'battered'
  // two halves so damage can chip one; a plinth course a touch proud
  b.box('stone', [0, 0.2, 0], [4.0, 0.4, 0.64], { texM: 2.2 })
  for (const hx of [-1, 1]) {
    if (damaged && hx === 1) {
      // the coping gone over this half and the courses under it broken down in two steps, pale where they broke
      b.box('stone', [1, 0.4 + 0.8, 0], [2.0, 1.6, 0.6], { texM: 2.2 })
      b.box('stone', [0.4, 2.2, 0], [0.8, 0.4, 0.6], { texM: 2.2 })
      b.box('stone', [0.42, 2.42, 0], [0.78, 0.08, 0.54], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0, -0.05] })
      b.box('stone', [1.38, 2.02, 0], [1.16, 0.08, 0.54], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0, -0.03] })
      b.box('stone', [0.82, 2.2, 0], [0.05, 0.36, 0.56], { texM: 2.2, tint: FRESH_STONE })
      b.box('stone', [0.02, 2.64, 0], [0.05, 0.38, 0.56], { texM: 2.2, tint: FRESH_STONE })
      continue
    }
    b.box('stone', [hx, 0.4 + 1.125, 0], [2.0, 2.25, 0.6], { texM: 2.2 })
    b.box('stone', [hx, 2.65 + 0.075, 0], [2.0, 0.15, 0.66], { texM: 2.2, tint: [1.08, 1.08, 1.08] })
    if (battered && hx === 1) { // the merlon knocked off: a pale scar on the coping, the stone at the wall's foot
      b.box('stone', [0.98, 2.82, 0], [1.06, 0.06, 0.56], { texM: 2.2, tint: FRESH_STONE })
      b.box('stone', [0.72, 2.87, 0.05], [0.34, 0.1, 0.4], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0.2, 0.12] })
      b.box('stone', [0.95, 0.27, 0.45], [1.0, 0.5, 0.25], { texM: 2.2, rot: [0, 0.03, 0.07] })
      b.box('stone', [1.36, 0.42, 0.46], [0.22, 0.26, 0.26], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0.03, 0.07] })
    } else if (!damaged) b.box('stone', [hx, 2.8 + 0.15, 0], [1.0, 0.3, 0.52], { texM: 2.2 })
    else b.box('stone', [hx - 0.2, 2.8 + 0.09, 0], [0.55, 0.18, 0.5], { texM: 2.2, tint: [0.8, 0.8, 0.82] })
  }
  if (damaged) rubbleChips(b, 0.9, 0.38, 61)
  if (b.site) stonePile(b, 0, 1.3)
}

/** A few stone chips at the foot of a damaged stone piece. */
function rubbleChips(b: Builder, x: number, z: number, seed: number) {
  const r = rand(seed)
  for (let i = 0; i < 4; i++) {
    const s = 0.1 + r() * 0.1
    b.add('stone', rockGeometry(seed + i, 0, 0.25).scale(s * 1.3, s * 0.8, s).translate(x + (r() - 0.5) * 0.9, s * 0.5, z + r() * 0.04), i % 2 ? PLAIN : FRESH_STONE)
  }
}
/** Dressed stones waiting by a stone site. */
function stonePile(b: Builder, x: number, z: number) {
  const lim = b.lim; b.lim = Infinity
  for (let i = 0; i < 6; i++) b.box('stone', [x + (i % 3 - 1) * 0.62, 0.17 + Math.floor(i / 3) * 0.34, z + (i >= 3 ? 0.1 : 0)], [0.58, 0.32, 0.4], { texM: 2.2 })
  b.lim = lim
}

/** The gate's frame: post width, the hinge's x (= a leaf's width) and the bar's length per tier; the shut bar's middle
 *  (gate space) and how much of a broken half is splinters. */
const GATE_DIMS: Record<FangTier, { pw: number; inner: number; barLen: number }> = { wood: { pw: 0.4, inner: 1.6, barLen: 2.7 }, stone: { pw: 0.8, inner: 1.2, barLen: 2.0 } }
const BAR_AT = { x: -0.22, y: 1.42, z: 0.24 }, BAR_SPLINTER = 0.32

/** Whether a point of a leaf (x from its hinge, y up) lies where the bar tore its boards out. */
const inGap = (x: number, y: number, lw: number) => { const n = Math.round(lw / 0.27), g = LEAF_GAP[n - 1 - Math.floor(x / lw * n)]; return !!g && y > g[0] - 0.05 && y < g[1] + 0.05 }
/** Gate: two posts (wood: squared 0.4 m timbers and a lintel log; stone: 0.8 m piers with capstones), two plank
 *  leaves with Z-braces and iron strap hinges swinging inward, and a swing bar pivoting on the left leaf. */
function gate(b: Builder, tier: FangTier, state: FangState, sabotaged = false): Moving[] {
  const stone = tier === 'stone', damaged = state === 'damaged', battered = state === 'battered'
  const { pw, inner } = GATE_DIMS[tier], px = 2 - pw / 2
  if (stone) {
    for (const s of [-1, 1]) {
      b.box('stone', [s * px, 1.45, 0], [pw, 2.9, 0.6], { texM: 2.2 })
      if (s === 1 && damaged) { // the capstone lies at the pier's foot, the pier's top broken pale
        b.box('stone', [s * px, 2.93, 0], [pw - 0.06, 0.07, 0.54], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0, 0.05] })
        b.box('stone', [1.8, 0.34, 0.45], [0.86, 0.66, 0.2], { texM: 2.2, tint: [1.08, 1.08, 1.08], rot: [0, 0, 0.08] })
        b.box('stone', [1.5, 0.55, 0.455], [0.26, 0.28, 0.22], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0, 0.08] })
      } else if (s === 1 && battered) { // the capstone shoved off its bed and chipped
        b.box('stone', [s * px - 0.05, 2.925, 0], [pw - 0.1, 0.06, 0.56], { texM: 2.2, tint: FRESH_STONE })
        b.box('stone', [s * px + 0.14, 2.965, 0.03], [pw - 0.14, 0.2, 0.62], { texM: 2.2, tint: [1.08, 1.08, 1.08], rot: [0, 0.14, 0.09] })
        b.box('stone', [s * px - 0.16, 2.95, 0], [0.2, 0.17, 0.5], { texM: 2.2, tint: FRESH_STONE, rot: [0, 0.3, 0.35] })
      } else b.box('stone', [s * px, 3.0, 0], [pw + 0.08, 0.2, 0.68], { texM: 2.2, tint: [1.08, 1.08, 1.08] })
    }
    if (damaged) rubbleChips(b, 1.5, 0.38, 71)
  } else {
    for (const s of [-1, 1]) b.box('plank', [s * px, 1.3, 0], [pw, 3.5, pw], { grain: 'y', texM: 1.4 })
    if (damaged) { // cracked through: both halves sag 0.15 m to the middle, their pale ends apart
      b.log(v3(-2.0, 2.95, 0), v3(-0.02, 2.8, 0.02), 0.15, 7); b.log(v3(2.0, 2.95, 0), v3(0.2, 2.82, -0.02), 0.15, 7)
      b.log(v3(-0.42, 2.85, 0.02), v3(0.12, 2.79, 0.03), 0.155, 5, false, 'plank', 1.3, FRESH); b.log(v3(0.62, 2.88, -0.02), v3(0.08, 2.85, -0.05), 0.152, 5, false, 'plank', 1.3, FRESH)
      for (const x of [-2.0, 2.0]) b.add('bark', disc(v3(x, 2.95, 0), v3(x, 0, 0), 0.15, 7), CUT)
    } else if (battered) { // split along the grain: a metre of bark and wood torn off, pale on both faces
      b.log(v3(-2.0, 2.95, 0), v3(-0.35, 2.95, 0), 0.15, 7); b.log(v3(2.0, 2.95, 0), v3(0.75, 2.95, 0), 0.15, 7)
      for (const [x, e] of [[-0.35, 0.22], [0.75, 0.18]]) b.add('plank', limb(v3(x, 2.95, 0), v3(e, 2.92, 0), 0.149, 0.1, 7, 1.3), FRESH)
      for (const x of [-2.0, 2.0]) b.add('bark', disc(v3(x, 2.95, 0), v3(x, 0, 0), 0.15, 7), CUT)
    } else b.log(v3(-2.0, 2.95, 0), v3(2.0, 2.95, 0), 0.15, 7, true)
  }
  if (b.site) { (stone ? stonePile : (bb: Builder, x: number, z: number) => sitePile(bb, x, z, 4, 2.6))(b, 0, 1.4); return [] }
  // leaves: hinged at the posts' inner faces; closed they meet at x = 0 in the middle of the depth
  const lw = inner, lh = 2.6, lt = 0.08, y0 = 0.08
  const leaf = (side: -1 | 1): Parts => {
    const L = new Builder(Infinity)
    const cx = -side * lw / 2 // leaf space: hinge at x = 0, the leaf runs toward the middle (-side)
    const boards = Math.round(lw / 0.27), hurt = side === 1
    for (let k = 0; k < boards; k++) {
      const bx = -side * (k + 0.5) * (lw / boards), bw = lw / boards - 0.012
      // battered: the two boards at the free edge snapped 0.5 m short; wrecked: those 0.9 m, and two more gone at the foot
      const high = hurt && k >= boards - 2 ? (damaged ? 0.85 + 0.15 * (k - boards + 2) : battered ? 0.68 - 0.06 * (k - boards + 2) : 0) : 0
      const low = hurt && damaged && (k === 1 || k === 2) ? 0.75 - 0.2 * (k - 1) : 0
      const cap = damaged && !stone && k >= boards - 2 && !hurt ? 0.08 : 0 // under the sagging lintel
      const h = lh - high - low - cap
      const tint: RGB = [0.92 + 0.08 * ((k * 5) % 3) / 2, 0.92, 0.9], gap = sabotaged && !hurt ? LEAF_GAP[boards - 1 - k] : undefined
      if (gap) { // where the bar tore out: the board's foot and head, their torn ends toward each other
        for (const [a, e, up] of [[y0, gap[0], 1], [gap[1], y0 + h, -1]]) {
          L.box('plank', [bx, (a + e) / 2, 0], [bw, e - a, lt], { grain: 'y', texM: 1.3, tint })
          L.torn(bx, up > 0 ? e : a, 0, bw, lt, 0.2, up)
        }
        continue
      }
      L.box('plank', [bx, y0 + low + h / 2, 0], [bw, h, lt], { grain: 'y', texM: 1.3, tint })
      if (high) L.torn(bx, y0 + low + h, 0, bw, lt, 0.26)
      if (low) L.torn(bx, y0 + low, 0, bw, lt, 0.22, -1)
    }
    // Z-brace on the inside face (+z): two ledgers and a diagonal between them (wrecked: it hangs from its upper end)
    for (const y of [0.55, 2.2]) if (!(hurt && damaged && y < 1)) L.box('plank', [cx, y, lt / 2 + 0.035], [lw - 0.06, 0.2, 0.07], { texM: 1.3 })
    const dl = Math.hypot(lw - 0.3, 1.65), ang = Math.atan2(1.65, lw - 0.3) * side
    if (hurt && damaged) {
      L.box('plank', [cx + lw * 0.17, 0.55, lt / 2 + 0.035], [lw * 0.6, 0.2, 0.07], { texM: 1.3 })
      const hl = 1.45, ha = 1.2 // hanging nearly straight down off the upper ledger
      L.box('plank', [-side * 0.32 - Math.cos(ha) * hl / 2, 2.15 - Math.sin(ha) * hl / 2, lt / 2 + 0.1], [hl, 0.17, 0.06], { rot: [0, 0, ha], texM: 1.3 })
    } else L.box('plank', [cx, 1.375, lt / 2 + 0.035], [dl, 0.17, 0.065], { rot: [0, 0, ang], texM: 1.3 })
    // iron strap hinges on the outside face (-z), studs on the stone tier
    const strap = stone ? 0.14 : 0.09
    for (const y of [0.55, 2.2]) if (!(hurt && damaged && y < 1)) L.box('iron', [-side * lw * 0.36, y, -lt / 2 - 0.012], [lw * 0.72, strap, 0.022], { texM: 0.6 })
    if (stone) for (const y of [1.0, 1.4, 1.8]) for (let k = 0; k < 3; k++) if (!(sabotaged && !hurt && inGap(0.3 + k * (lw - 0.5) / 2, y, lw))) L.stud(-side * (0.3 + k * (lw - 0.5) / 2), y, -lt / 2 - 0.03)
    // drop-bar brackets on the inside
    if (!(sabotaged && !hurt)) L.box('iron', [-side * (lw - 0.25), 1.4, lt / 2 + 0.1], [0.08, 0.2, 0.12], { texM: 0.3 })
    return L.geo()
  }
  const { barLen } = GATE_DIMS[tier]
  const leaves: Moving[] = [
    { name: 'leafL', pivot: [-inner, 0, 0], axis: 'y', parts: leaf(-1) },
    { name: 'leafR', pivot: [inner, 0, 0], axis: 'y', parts: leaf(1) },
  ]
  if (sabotaged) { // the bar in two halves, each with one sawn end and one long splintered pale end (toward +x of its own frame)
    return [...leaves, ...(['barL', 'barR'] as const).map((name, i): Moving => {
      const h = new Builder(Infinity), len = barLen / 2, solid = len - BAR_SPLINTER
      h.box('plank', [-len / 2 + solid / 2, 0, 0], [solid, 0.14, 0.11], { texM: 1.3 })
      for (let k = 0; k < 4; k++) { // long splinters, uneven
        const l = BAR_SPLINTER * [1, 0.7, 0.85, 0.55][(k + i) % 4] + 0.06, y = [0.035, -0.035][k % 2], z = [0.028, -0.028][k >> 1]
        const g = new THREE.ConeGeometry(0.052, l, 4, 1, true).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2).translate(-len / 2 + solid - 0.05 + l / 2, y, z)
        h.add('plank', g, FRESH)
      }
      h.box('plank', [-len / 2 + solid - 0.07, 0, 0], [0.16, 0.146, 0.116], { texM: 1.3, tint: FRESH })
      return { name, pivot: [0, 0, 0], axis: 'y', parts: h.geo() }
    })]
  }
  const bar = new Builder(Infinity)
  bar.box('plank', [0, 0, 0], [barLen, 0.14, 0.11], { texM: 1.3 }) // pivot at its middle
  // the swing bar rides the left leaf: its pivot is given in the left leaf's space (hinge at x = 0)
  return [...leaves, { name: 'bar', pivot: [inner + BAR_AT.x, BAR_AT.y, BAR_AT.z], axis: 'z', parts: bar.geo(), parent: 'leafL' }]
}

/** Watchtower: log-crib legs with X braces to a plank platform at 5.8 m, a solid parapet to 6.9 m, an open band and a
 *  bark hip roof (eaves 8.0, apex 8.45); ladder on the inside face. Stone tier: the lowest 3 m a stone plinth-tower. */
function watchtower(b: Builder, tier: FangTier, state: FangState) {
  const stone = tier === 'stone', damaged = state === 'damaged', hurt = damaged || state === 'battered', c = 1.32
  const base = stone ? 3.0 : -0.3
  if (stone) {
    b.box('stone', [0, 1.5, 0], [3.0, 3.0, 3.0], { texM: 2.2 })
    b.box('stone', [0, 3.04, 0], [3.1, 0.12, 3.1], { texM: 2.2, tint: [1.08, 1.08, 1.08] })
    if (damaged) rubbleChips(b, 1.0, 1.58, 81)
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    if (damaged && sx === 1 && sz === -1 && !stone) { b.snapped(sx * c, sz * c, 0.17, 3.2, 90, 0.25, FRESH_BARK); b.log(v3(sx * c, 3.4, sz * c), v3(sx * c, 8.0, sz * c), 0.15, 6); continue }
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
      const broken = damaged && f === 3 // wrecked: this side's boards knocked down as well
      b.box('plank', [cx, 6.35 - (broken ? 0.2 : 0), cz], [0.06, broken ? 0.7 : 1.1, len], { rot: [0, -rot, 0], grain: 'z', texM: 1.4 })
    }
    // hurt: two opposite corners of the parapet broken out, so each of its four sides shows one gap (0.8 m)
    const out = f % 2 ? -1 : 1, cut = 0.8
    if (hurt) {
      const at = (u: number, r = 1.47) => [Math.cos(rot) * r - Math.sin(rot) * u, Math.sin(rot) * r + Math.cos(rot) * u] as const
      if (f === 1) { g(-0.42, 0.4); g(0.85, 1.25) } else if (f === 3) g(0.42 * 0.96, 2.04); else g(-0.42 * 0.96, 2.04)
      for (const [k, h] of [[0, 0.42], [1, 0.2], [2, 0.3]]) { // the boards' stumps, pale where they snapped
        const [x, z] = at(out * (0.78 + k * 0.25))
        b.box('plank', [x, 5.8 + h / 2, z], [0.06, h, 0.22], { rot: [0, -rot, 0], grain: 'z', texM: 1.4 })
        b.torn(x, 5.8 + h, z, 0.22, 0.06, 0.3, 1, Math.PI / 2 - rot)
      }
      const [rx, rz] = at(-out * cut / 2), [ex, ez] = at(out * 0.66)
      b.box('plank', [rx, 6.93, rz], [0.12, 0.08, 3.0 - cut], { rot: [0, -rot, 0], grain: 'z' })
      b.box('plank', [ex, 6.6, ez], [0.075, 0.62, 0.09], { rot: [0.12, -rot, 0], texM: 1.4, tint: FRESH }) // the torn edge of the boards that stand
      continue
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
    if (damaged && k === 1) { // one slab torn open from the eaves to near the apex, two bare rafters left across it
      const at = (sx: number, up: number) => { // sx along the eaves 0..1, up 0 (eaves) .. 1 (apex)
        const x = ax + (bx - ax) * sx, z = az + (bz - az) * sx
        return [x * (1 - up), ey + (ay - ey) * up, z * (1 - up)] as const
      }
      const A = at(0, 0), P = at(0, 1), B = at(1, 0), q1 = at(0.2, 0), q2 = at(0.34, 0.72), q3 = at(0.7, 0.66), q4 = at(0.84, 0)
      for (const t of [[A, q1, q2], [A, q2, P], [q2, q3, P], [q3, B, P], [q4, B, q3]]) for (const c of t) { pos.push(...c); uv.push((c[0] + c[2]) / 1.2, (c[0] - c[2]) / 1.2) }
      for (const [sx, top] of [[0.38, 0.75], [0.62, 0.7]]) b.log(v3(...at(sx, 0)).add(v3(0, -0.03, 0)), v3(...at(sx, top)).add(v3(0, -0.03, 0)), 0.05, 4, false, 'plank', 1.3, FRESH)
      const lip = at(0.2, 0), lip2 = at(0.34, 0.72); b.log(v3(...lip).add(v3(0, 0.02, 0)), v3(...lip2).add(v3(0, 0.02, 0)), 0.045, 4, false, 'plank', 1.3, FRESH)
      continue
    }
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
    const cut = damaged && s === 1 // the front slope torn open
    if (state === 'battered' || (damaged && s === -1)) { // a 0.8 x 0.6 m hole through the bark, bare boards in it (one a slope: any facing shows one)
      const mid = (eave + ridge) / 2 + 0.05, hx = s * 0.9, hw = 0.84, hd = 0.64, W = run + 0.05, strip = (W - hd) / 2
      const slab = (key: PartKey, x: number, d: number, w: number, l: number, o: { t?: number; tint?: RGB; dy?: number } = {}) =>
        b.box(key, [x, mid - d * Math.sin(pitch) + (o.dy ?? 0), s * (rz / 2 + d * Math.cos(pitch))], [w, o.t ?? 0.09, l], { rot: [s * pitch, 0, 0], texM: 1.5, tint: o.tint, uv: [(x - w / 2 + 3.25) / 1.5, (W / 2 - s * d - l / 2) / 1.5] })
      slab('roof', (-3.25 + hx - hw / 2) / 2, 0, hx - hw / 2 + 3.25, W); slab('roof', (3.25 + hx + hw / 2) / 2, 0, 3.25 - hx - hw / 2, W)
      slab('roof', hx, -(hd + strip) / 2, hw, strip); slab('roof', hx, (hd + strip) / 2, hw, strip)
      for (const [k, w] of [[-1, 0.25], [0, 0.27], [1, 0.24]]) slab('plank', hx + k * 0.285, 0, w, hd + 0.06, { t: 0.04, tint: FRESH, dy: k ? -0.015 : -0.03 })
      for (const [cx, d, yaw] of [[-0.4, -0.3, 0.7], [0.42, -0.22, -0.5], [0.3, 0.31, 0.5], [-0.38, 0.25, -0.9]]) // the bark's torn edge: loose flaps over the corners
        b.box('roof', [hx + cx, mid - d * Math.sin(pitch) + 0.03, s * (rz / 2 + d * Math.cos(pitch))], [0.3, 0.05, 0.2], { rot: [s * pitch, yaw, 0], texM: 1.5 })
      continue
    }
    const len = cut ? 4.2 : 6.5, cx = cut ? -1.1 : 0
    b.box('roof', [cx, (eave + ridge) / 2 + 0.05, s * rz / 2], [len, 0.09, run + 0.05], { rot: [s * pitch, 0, 0], texM: 1.5 })
    if (cut) b.box('plank', [2.2, (eave + ridge) / 2 + 0.05, s * rz / 2], [1.8, 0.04, run], { rot: [s * pitch, 0, 0], texM: 1.5, tint: [1.6, 1.4, 1.1] }) // bare boards where the bark is torn off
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

/** Torch (4b): post, iron cresset, pitch rag; the flame is its own part. Battered: the cresset bent 20 degrees over and
 *  a long splint of the post split off, reaching 0.45 m out; wrecked: the post snapped at 1.5 m and lashed upright beside
 *  its stump, leaning 15 degrees, the cresset crooked. The damage lies 45 degrees round the post: no facing sees it edge-on. The flame stays within 0.1 m of FLAME_AT in every look. */
function torch(b: Builder, state: FangState) {
  const t = torchParts(), top = TORCH.post - 0.12
  if (state === 'battered') {
    const bend = (g: THREE.BufferGeometry) => g.translate(0, -top, 0).rotateZ(-0.35).translate(0, top, 0)
    b.add('bark', t.post); b.add('iron', bend(t.iron)); b.add('pitch', bend(t.rag)); b.add('flame', t.flame.translate(0.06, 0, 0)) // fire stands up from the bent cresset
    b.box('plank', [0.02, 1.32, 0], [0.12, 0.8, 0.155], { grain: 'y', texM: 1.3, tint: FRESH }) // the bare wood where it split
    b.log(v3(0.075, 0.95, 0.02), v3(0.53, 1.62, 0.06), 0.05, 4, false, 'plank', 1.3, FRESH) // the splint, still held at its foot
    b.log(v3(0.115, 0.93, 0.02), v3(0.575, 1.57, 0.06), 0.045, 4) // the bark on its back: its dark edge shows by moon
  } else if (state === 'damaged') {
    const lean = (g: THREE.BufferGeometry) => g.translate(0, -1.2, 0).rotateZ(-LEAN).translate(-0.15, 1.2, 0), LEAN = 15 * D2R, at = (y: number) => -0.15 + Math.tan(LEAN) * (y - 1.2)
    t.post.dispose()
    b.log(v3(0.07, -0.3, 0), v3(0.07, 1.5, 0), 0.075, 6)
    b.add('bark', new THREE.ConeGeometry(0.08, 0.3, 5, 1, true).rotateZ(-0.25).translate(0.105, 1.62, 0), FRESH_BARK)
    b.log(v3(at(1.06), 1.06, 0.02), v3(at(top), top, 0), 0.07, 6)
    b.add('bark', new THREE.ConeGeometry(0.075, 0.3, 5, 1, true).rotateZ(Math.PI - LEAN).translate(at(0.93), 0.93, 0.02), FRESH_BARK)
    for (const y of [1.14, 1.4]) b.add('pitch', new THREE.CylinderGeometry(0.17, 0.17, 0.07, 6, 1, true).scale(1, 1, 0.62).rotateZ(-0.06).translate(-0.035, y, 0.01)) // the lashing
    const crook = (g: THREE.BufferGeometry) => lean(g.translate(0, -top, 0).rotateX(0.3).translate(0, top, 0))
    b.add('iron', crook(t.iron)); b.add('pitch', crook(t.rag)); b.add('flame', t.flame.translate(0.05, 0, 0.05))
  } else { b.add('bark', t.post); b.add('iron', t.iron); b.add('pitch', t.rag); b.add('flame', t.flame); return }
  for (const list of Object.values(b.parts)) for (const g of list) g.rotateY(Math.PI / 4)
}

/** The brazier bowl's half profile (radius, height above its foot): the lathe and its rest on the ground. */
const BOWL: [number, number][] = [[0.12, 0], [0.2, 0.04], [0.33, 0.14], [0.4, 0.24], [0.42, 0.26], [0.38, 0.24], [0.3, 0.14], [0.16, 0.07]]
const BOWL_FOOT = 0.86, BITE = Math.PI / 4 - 0.6
/** The iron bowl about its foot; `dent` pushes two stretches of the rim in and down. */
function bowlGeometry(dent: boolean): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(BOWL.map(([r, y]) => new THREE.Vector2(r, y)), dent ? 16 : 12)
  if (!dent) return g
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z)
    if (r < 0.28) continue
    const a = Math.atan2(z, x), k = Math.max(Math.max(0, Math.cos(a - 1.2)) ** 4, Math.max(0, Math.cos(a + 2.1)) ** 4) * (r - 0.28) / 0.14
    p.setXYZ(i, x * (1 - 0.42 * k), y - 0.12 * k, z * (1 - 0.42 * k))
  }
  g.computeVertexNormals()
  return g
}

/** The bowl with a bite out of its rim on two opposite sides: 0.3 m wide, the wall broken off 0.19 m under the rim. */
function bittenBowl(): THREE.BufferGeometry {
  const seg = 24, g = new THREE.LatheGeometry(BOWL.map(([r, y]) => new THREE.Vector2(r, y)), seg), p = g.attributes.position as THREE.BufferAttribute, n = BOWL.length
  const low: Record<number, [number, number]> = { 2: [0.225, 0.055], 3: [0.235, 0.065], 4: [0.24, 0.07], 5: [0.23, 0.08], 6: [0.21, 0.08] } // the rim's points, down the wall
  for (let i = 0; i < p.count; i++) {
    const col = Math.floor(i / n) % (seg / 2), to = low[i % n]
    if (!to || (col > 1 && col < seg / 2 - 1)) continue
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z)
    p.setXYZ(i, x / r * to[0], to[1], z / r * to[0])
  }
  g.computeVertexNormals()
  return g
}

/** A wrecked brazier's two stones out of the stand: 0.5 m long, on a diagonal, so each lies beside the stand whichever way
 *  it faces. Torn down it keeps them, same place, size and turn (repairs brief 13.2). */
function bigStones(b: Builder) {
  for (const [k, a] of [[0, Math.PI / 4], [1, Math.PI * 5 / 4]]) b.add('stone', rockGeometry(120 + k, 1, 0.2).scale(0.27, 0.2, 0.2).rotateY(-a).translate(Math.cos(a) * 0.8, 0.15, Math.sin(a) * 0.8), FRESH_STONE)
}

/** Brazier: an iron bowl at 1.1 m, 0.8 m wide, on a dry-stone stand, coals and a flame. Battered: two bites out of the
 *  rim, the bowl tilted 15 degrees, the stand chipped pale on all four sides; wrecked: tilted 28, two big stones out of
 *  the stand on the ground, one on each side. `sabotaged` (torn down): the stand still
 *  up with two stones out, the bowl and its dead coals on the ground (moving parts, sabotagePose), no flame. */
function brazier(b: Builder, state: FangState, sabotaged = false): Moving[] {
  const wrecked = state === 'damaged', hurt = wrecked || state === 'battered', open = wrecked || sabotaged
  const stand = new THREE.CylinderGeometry(0.27, 0.36, 0.86, sabotaged ? 12 : hurt ? 24 : 8, open || hurt ? 4 : 2).translate(0, 0.43, 0)
  if (sabotaged) { // chipped pale on two opposite sides (one shows whichever way it faces), the stones gone there
    const p = stand.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), bare = y > 0.4 && Math.abs(Math.sin(Math.atan2(z, x) - 0.4)) > 0.8
      c.set(bare ? FRESH_STONE : PLAIN, i * 3)
      if (bare) p.setXYZ(i, x * 0.45, y > 0.8 ? y - 0.12 : y, z * 0.45)
    }
    stand.computeVertexNormals()
    b.add('stone', stand)
    b.parts.stone[0].setAttribute('color', new THREE.BufferAttribute(c, 3))
    if (wrecked) bigStones(b) // a wreck's own two stay where they lay
    else for (const [k, a] of [[0, 1.97], [1, 5.1]]) b.add('stone', rockGeometry(120 + k, 1, 0.2).scale(0.17, 0.14, 0.13).rotateY(a).translate(Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62), k ? PLAIN : FRESH_STONE)
  } else if (hurt) { // a pale patch 0.31 x 0.43 m on each of the four sides, hard-edged; wrecked: two of them knocked in
    const p = stand.attributes.position as THREE.BufferAttribute
    if (wrecked) {
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.4 && Math.abs(p.getX(i)) / Math.hypot(p.getX(i), p.getZ(i), 1e-6) > 0.9) p.setXYZ(i, p.getX(i) * 0.55, p.getY(i) > 0.8 ? p.getY(i) - 0.12 : p.getY(i), p.getZ(i) * 0.7)
      stand.computeVertexNormals()
    }
    const g = stand.toNonIndexed(), q = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(q.count * 3)
    for (let i = 0; i < q.count; i += 3) {
      const x = (q.getX(i) + q.getX(i + 1) + q.getX(i + 2)) / 3, y = (q.getY(i) + q.getY(i + 1) + q.getY(i + 2)) / 3, z = (q.getZ(i) + q.getZ(i + 1) + q.getZ(i + 2)) / 3
      const side = Math.max(Math.abs(x), Math.abs(z)) / Math.max(1e-6, Math.hypot(x, z)), bare = y > 0.42 && side > Math.cos(0.5)
      for (let k = 0; k < 3; k++) c.set(bare ? FRESH_STONE : PLAIN, (i + k) * 3)
    }
    stand.dispose(); b.add('stone', g)
    b.parts.stone[0].setAttribute('color', new THREE.BufferAttribute(c, 3))
    if (wrecked) bigStones(b)
  } else b.add('stone', stand)
  for (let k = 0; k < 6; k++) { // a ring of rough stones round the stand's foot (dry stone)
    const a = k / 6 * Math.PI * 2
    b.add('stone', rockGeometry(100 + k, 1, 0.2).scale(0.17, 0.12, 0.14).rotateY(a).translate(Math.cos(a) * 0.36, 0.09, Math.sin(a) * 0.36))
  }
  for (let k = 0; k < 3; k++) if (!(sabotaged && k === 0)) b.add('iron', new THREE.BoxGeometry(0.04, 0.3, 0.04).translate(sabotaged ? 0.24 : 0.3, sabotaged ? 0.78 : 0.95, 0).rotateY(k * 2.09))
  const coals = rockGeometry(7, 1, 0.3).scale(0.33, 0.1, 0.33).translate(0, 0.17, 0)
  if (sabotaged) {
    const bowl = new Builder(Infinity), spill = new Builder(Infinity)
    bowl.add('iron', bowlGeometry(hurt))
    bowl.add('pitch', coals.scale(0.8, 0.5, 0.8), COAL)
    const r = rand(77)
    for (let k = 0; k < 13; k++) { // dead coals in a loose fan, thinner away from the bowl
      const d = 0.34 * Math.sqrt(r()), a = r() * Math.PI * 2, s = 0.05 + 0.05 * r() * (1 - d)
      spill.add('pitch', rockGeometry(200 + k, 0, 0.3).scale(s * 1.2, s * 0.8, s).rotateY(a).translate(Math.cos(a) * d * 1.15, s * 0.35, Math.sin(a) * d * 0.8), COAL)
    }
    return [{ name: 'bowl', pivot: [0, 0, 0], axis: 'y', parts: bowl.geo() }, { name: 'coals', pivot: [0, 0, 0], axis: 'y', parts: spill.geo() }]
  }
  const tilt = (wrecked ? 28 : hurt ? 15 : 0) * D2R
  const seat = (g: THREE.BufferGeometry) => (tilt ? g.rotateZ(tilt).rotateY(0.6) : g).translate(0, BOWL_FOOT + tilt * 0.12, 0)
  if (hurt) b.add('iron', seat(bittenBowl().rotateY(BITE)))
  else b.add('iron', new THREE.LatheGeometry(BOWL.map(([r, y]) => new THREE.Vector2(r, y + BOWL_FOOT)), 12))
  b.add('pitch', seat(hurt ? coals.scale(0.72, 0.8, 0.72) : coals)) // coals (hurt: fewer, or they would fill the bites)
  const quads = [0, Math.PI / 3, -Math.PI / 3].map((a) => new THREE.PlaneGeometry(0.85, 1.15).translate(0, 1.04 + 0.575, 0).rotateY(a + 0.3))
  b.add('flame', mergeGeometries(quads)!); quads.forEach((g) => g.dispose())
  return []
}

/** Alarm bell: a 3 m two-post frame with raking struts, a crossbeam under a small gable roof; the dark bronze bell
 *  (~0.6 m) swings on its axle with the clapper inside; the rope hangs from the yoke lever. Hurt: a strut broken off on
 *  each side of the frame (so both faces show one); wrecked: a post knocked askew and half the little roof gone too. */
function bellFrame(b: Builder, state: FangState): Moving[] {
  const damaged = state === 'damaged', hurt = damaged || state === 'battered'
  for (const s of [-1, 1]) {
    b.box('plank', [s * 0.72, 1.3, 0], [0.2, 2.9, 0.2], { grain: 'y', texM: 1.4, rot: damaged && s === 1 ? [0, 0, 0.04] : undefined })
    for (const dz of [-1, 1]) {
      const len = Math.hypot(0.34, 1.0), ang = Math.atan2(0.34, 1.0)
      if (hurt && dz === s) { // a pale scar on the post, a splintered stub, the strut on the ground
        b.box('plank', [s * 0.72, 0.92, dz * 0.1], [0.21, 0.5, 0.03], { grain: 'y', texM: 1.4, tint: FRESH })
        b.box('plank', [s * 0.72, 0.1, dz * 0.31], [0.1, 0.26, 0.1], { grain: 'y', texM: 1.4, rot: [dz * ang, 0, 0] })
        b.box('plank', [s * 0.72, 0.27, dz * 0.255], [0.085, 0.16, 0.085], { grain: 'y', texM: 1.4, rot: [dz * ang, 0.3, 0], tint: FRESH })
        b.box('plank', [s * 0.12, 0.06, dz * 0.5], [0.74, 0.1, 0.1], { texM: 1.4, rot: [0, s * 0.22, 0] })
        b.box('plank', [-s * 0.33, 0.06, dz * 0.42], [0.24, 0.085, 0.085], { texM: 1.4, rot: [0, s * 0.3, 0], tint: FRESH })
        continue
      }
      b.box('plank', [s * 0.72, 0.5, dz * 0.17], [0.1, len, 0.1], { grain: 'y', texM: 1.4, rot: [dz * ang, 0, 0] })
    }
  }
  b.box('plank', [0, 2.62, 0], [1.75, 0.22, 0.24], { texM: 1.4 })
  if (b.site) { sitePile(b, 0, 0.9, 3, 1.6); return [] }
  const pitch = 0.45
  if (damaged) { // the right half of the roof torn off, bare pale boards left at the break
    for (const s of [-1, 1]) {
      b.box('roof', [-0.52, 2.86, s * 0.2], [0.86, 0.05, 0.5], { rot: [s * pitch, 0, 0], texM: 1.2 })
      b.box('plank', [0.02, 2.85, s * 0.19], [0.26, 0.035, 0.44], { rot: [s * pitch, s * 0.12, 0], texM: 1.2, tint: FRESH })
    }
    b.box('plank', [-0.4, 2.97, 0], [1.1, 0.06, 0.06], {})
  } else {
    for (const s of [-1, 1]) b.box('roof', [0, 2.86, s * 0.2], [1.9, 0.05, 0.5], { rot: [s * pitch, 0, 0], texM: 1.2 })
    b.box('plank', [0, 2.97, 0], [1.9, 0.06, 0.06], {})
  }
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

/** Where the smith stands and the anvil's face centre, in the forge's own frame (skills brief 3), and the turn that
 *  points a body (which faces +z) from the one to the other. The same in every standing look. */
export const FORGE_STAND = { x: 0.5, z: 2.2, anvil: [0.95, 0.7, 1.7] as [number, number, number], yaw: Math.atan2(0.45, -0.5) }
/** Coals: a dull red colour on the pitch, never a light (VS-R8: the same whether the forge works, waits or is full). */
const COALS: RGB = [9, 1.7, 0.9], SOOT: RGB = [0.3, 0.29, 0.28], WORN: RGB = [4.2, 4.2, 4.3], HIDE: RGB = [0.62, 0.45, 0.33]

/** The anvil with the bar and the tongs on it, built at its face centre with the smith looking along +z (his left +x). */
function anvilOn(bar: boolean): Builder {
  const a = new Builder()
  a.box('iron', [0, -0.255, 0], [0.32, 0.06, 0.22], { texM: 0.5 }); a.box('iron', [0, -0.17, 0], [0.17, 0.12, 0.11], { texM: 0.5 }) // foot, waist
  a.box('iron', [0, -0.063, 0], [0.4, 0.11, 0.12], { texM: 0.5 }); a.box('iron', [0, -0.004, 0], [0.4, 0.008, 0.12], { texM: 0.5, tint: WORN }) // body, its worn face
  a.add('iron', new THREE.ConeGeometry(0.055, 0.2, 6, 1).rotateZ(Math.PI / 2).scale(1, 0.85, 1).translate(-0.3, -0.055, 0), [1.6, 1.6, 1.65]) // the horn, on his right
  if (!bar) return a
  a.box('iron', [-0.02, 0.003, 0], [0.25, 0.01, 0.034], { texM: 0.5, tint: [1.25, 1.2, 1.15] })
  const fist = v3(0.2, 0.1, -0.2), jaw = v3(0.075, 0.012, -0.012), d = jaw.clone().sub(fist).normalize(), side = v3(0.73, 0, 0.66)
  for (const s of [-1, 1]) { // two reins, crossing at the rivet, their grips either side of where his fist is
    const o = side.clone().multiplyScalar(0.012 * s), end = fist.clone().addScaledVector(d, -0.065).add(o), pin = jaw.clone().addScaledVector(d, -0.07)
    a.log(end, pin, 0.008, 4, false, 'iron', 0.5); a.log(pin, jaw.clone().sub(o), 0.01, 4, false, 'iron', 0.5)
  }
  return a
}

/** The forge (skills brief 1-6, 9): a stone hearth and chimney under half a roof, low stone walls round an open yard with the
 *  anvil, a rack of weapons, a trough and the bellows. The front is +z. One look for either tier; it shows nothing about the work in it. */
function forge(b: Builder, state: FangState) {
  const site = b.site; b.lim = Infinity
  const hurt = state === 'battered' || state === 'damaged', wreck = state === 'damaged', st = { texM: 2.2 }
  const put = (src: Builder, m: THREE.Matrix4) => { for (const [k, list] of Object.entries(src.parts)) for (const g of list) (b.parts[k] ??= []).push(g.applyMatrix4(m)) }
  const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), v3(1, 1, 1))
  const anvilAt = at(...FORGE_STAND.anvil, 0, FORGE_STAND.yaw)
  const stump = () => {
    const [x, , z] = FORGE_STAND.anvil
    b.log(v3(x, -0.1, z), v3(x, 0.415, z), 0.21, 9); b.add('bark', disc(v3(x, 0.415, z), v3(0, 1, 0), 0.21, 9), [1.5, 1.3, 1.05])
    b.add('iron', new THREE.CylinderGeometry(0.221, 0.221, 0.05, 9, 1, true).translate(x, 0.3, z))
  }
  // side and back walls: a plinth, two courses of uneven blocks, a flat coping
  const wall = (x: number, h: number, gap: number) => {
    const low = 0.42, end = x > 0 ? 1.2 : 1.6 // what stands in the gap; where the wall ends: the right one short of the anvil, so it hides no blow
    b.box('stone', [x, 0.14, -0.05], [0.36, 0.28, 3.32], st)
    if (h < 0.5) return
    for (const [z0, z1] of gap ? [[-1.7, 0.35], [0.35 + gap, end]] : [[-1.7, end]]) {
      if (z1 - z0 < 0.1) continue
      const m = (z0 + z1) / 2, l = z1 - z0
      b.box('stone', [x, (0.28 + h) / 2, m], [0.29, h - 0.28, l], st)
      if (h > 1) { // uneven coping slabs, and stones that stand a little proud of the outer face (on the inner one they read as bars)
        const n = Math.max(1, Math.round(l / 0.55)), w = l / n
        for (let i = 0; i < n; i++) { const t = 0.9 + 0.28 * noise2(i * 3.1 + x, 5, 24); b.box('stone', [x + (t - 1.04) * 0.12, h - 0.055 + (t - 1.04) * 0.12, z0 + (i + 0.5) * w], [0.35 + (t - 1) * 0.1, 0.13, w - 0.012], { ...st, tint: [t, t, t], rot: [0, (t - 1.04) * 0.25, 0] }) }
        for (let i = 0; i < Math.round(l * 3); i++) { const q = noise2(i * 5.3, x, 25), z = z0 + 0.2 + (l - 0.4) * ((i * 0.618 + 0.3) % 1), c = 0.82 + q * 0.4; b.box('stone', [x + Math.sign(x) * 0.135, 0.45 + ((i * 0.37) % 1) * (h - 0.75), z], [0.07, 0.17 + q * 0.08, 0.24 + q * 0.18], { ...st, rot: [(q - 0.5) * 0.16, 0, 0], tint: [c, c, c * 1.01] }) }
      }
    }
    if (!gap) return
    b.box('stone', [x, 0.28 + low / 4, 0.35 + gap * 0.3], [0.29, low / 2, gap * 0.6], st); b.box('stone', [x, 0.3, 0.35 + gap / 2], [0.27, 0.05, gap], { ...st, tint: FRESH_STONE })
    for (const [z, s] of [[0.35, 1], [0.35 + gap, -1]]) b.box('stone', [x, h * 0.62, z + s * 0.012], [0.25, h * 0.5, 0.03], { ...st, tint: FRESH_STONE }) // where it broke: clean stone
    const o = Math.sign(x) // the blocks that fell in
    for (const [dx, y, z, s, a] of [[0.36, 0.13, 0.55, 0.26, 0.4], [0.3, 0.12, 0.98, 0.24, 1.1], [0.62, 0.1, 0.82, 0.2, 0.2], [0.33, 0.3, 0.72, 0.2, 0.7]]) b.box('stone', [x - o * dx, y, z], [s * 1.5, s, s], { ...st, rot: [0.15, a, 0.1], tint: s > 0.24 ? PLAIN : FRESH_STONE })
  }
  const back = (h: number) => { b.box('stone', [0, h / 2, -1.6], [2.9, h, 0.28], st); if (h > 1) b.box('stone', [0, h, -1.6], [2.9, 0.1, 0.34], { ...st, tint: [1.06, 1.06, 1.06] }) }
  const P: [number, number, number][] = [[-1.3, -0.44, 2.26], [1.3, -0.44, 2.26], [-1.3, -1.42, 2.0], [1.3, -1.42, 2.0]] // posts: x, z, top
  if (state === 'site1') {
    wall(-1.6, 0.28, 0); wall(1.6, 0.28, 0); back(0.28)
    for (const [x, z] of P) { b.log(v3(x, -0.2, z), v3(x, 0.5, z), 0.1, 6); b.add('bark', disc(v3(x, 0.5, z), v3(0, 1, 0), 0.097, 6), CUT) }
    stonePile(b, -0.45, 0.55); sitePile(b, 0.35, 1.3, 5, 1.9)
    return
  }
  if (site) {
    wall(-1.6, 0.65, 0); wall(1.6, 0.65, 0); back(0.65)
    b.box('stone', [0, 0.2, -1.15], [1.8, 0.4, 1.1], st); b.box('stone', [0, 0.415, -1.05], [0.9, 0.03, 0.7], { ...st, tint: [0.7, 0.7, 0.7] })
    for (const [x, z, top] of P) { b.log(v3(x, -0.2, z), v3(x, top, z), 0.1, 6); b.add('bark', disc(v3(x, top, z), v3(0, 1, 0), 0.097, 6), CUT) }
    stump(); stonePile(b, -0.55, 0.75)
    return
  }
  // ---- standing: hearth and chimney
  wall(-1.6, 1.3, hurt ? (wreck ? 1.0 : 0.7) : 0); wall(1.6, 1.3, 0); back(1.3)
  for (const s of [-1, 1]) b.box('stone', [s * 0.68, 0.4, -1.12], [0.44, 0.8, 1.05], st)
  b.box('stone', [0, 0.2, -1.12], [0.92, 0.4, 1.05], { ...st, tint: [0.8, 0.8, 0.8] }); b.box('stone', [0, 0.45, -0.63], [0.92, 0.13, 0.1], { ...st, tint: [0.75, 0.75, 0.75] }) // the bed, its front lip
  for (const s of [-1, 1]) b.box('stone', [s * 0.45, 0.6, -1.08], [0.03, 0.42, 0.98], { ...st, tint: SOOT })
  b.box('stone', [0, 0.95, -1.44], [0.92, 1.1, 0.06], { ...st, tint: SOOT }); b.box('stone', [0, 0.41, -1.05], [0.88, 0.04, 0.8], { ...st, tint: SOOT }) // soot
  const r = rand(77)
  for (let i = 0; i < 9; i++) { // the banked coals, black at the edge
    const k = i < 4 ? 0 : 1, a = i * 2.4, s = 0.075 + r() * 0.035
    b.add('pitch', new THREE.IcosahedronGeometry(1, 0).scale(s * 1.3, s * 0.8, s * 1.1).rotateY(a).translate(Math.cos(a) * 0.27 * k + (r() - 0.5) * 0.12, 0.46 + (k ? 0 : 0.045), -1.0 + Math.sin(a) * 0.24 * k + (r() - 0.5) * 0.1), wreck || i > 6 ? [1.1, 1.05, 1] : COALS)
  }
  const chim = wreck ? 1.8 : 2.66
  b.box('stone', [-0.6, 1.15, -1.3], [0.74, 0.72, 0.68], st); b.box('stone', [-0.6, (1.5 + chim) / 2, -1.3], [0.56, chim - 1.5, 0.52], st)
  b.box('stone', [0.06, 1.16, -1.3], [0.72, 0.13, 0.6], { ...st, rot: [0, 0, -0.55], tint: [0.62, 0.61, 0.6] }) // the hood's sloped shoulder, over the fire
  if (!hurt) { b.box('stone', [-0.6, 2.72, -1.3], [0.68, 0.16, 0.64], { ...st, tint: [0.5, 0.49, 0.48] }); b.box('pitch', [-0.6, 2.795, -1.3], [0.34, 0.01, 0.3]) }
  else if (!wreck) { // the top course chipped: half of it gone, clean stone under it
    b.box('stone', [-0.75, 2.72, -1.36], [0.36, 0.16, 0.5], { ...st, tint: [0.5, 0.49, 0.48] }); b.box('stone', [-0.42, 2.665, -1.28], [0.2, 0.04, 0.46], { ...st, tint: FRESH_STONE, rot: [0, 0, -0.18] }); b.box('stone', [-0.62, 2.68, -1.08], [0.4, 0.04, 0.08], { ...st, tint: FRESH_STONE })
  } else {
    b.box('stone', [-0.7, 1.88, -1.38], [0.34, 0.2, 0.32], { ...st, rot: [0, 0.1, 0.12] }); b.box('stone', [-0.58, 1.81, -1.28], [0.5, 0.05, 0.46], { ...st, tint: FRESH_STONE, rot: [0.08, 0, -0.14] })
    for (const [x, y, z, s, a] of [[-0.55, 0.13, -0.2, 0.28, 0.5], [-1.0, 0.12, 0.1, 0.24, 1.2], [-0.2, 0.1, -0.05, 0.2, 0.1], [-0.75, 0.34, -0.15, 0.22, 0.9]]) b.box('stone', [x, y, z], [s * 1.4, s, s], { ...st, rot: [0.1, a, 0.2], tint: s < 0.23 ? FRESH_STONE : [0.6, 0.59, 0.58] }) // its stones, sooty, before the hearth
  }
  // ---- the lean-to: posts, two beams, boards from the back eave (2.0) up to the front edge (2.45 with the boards on it)
  const Z0 = -1.78, Z1 = -0.28, Y0 = 2.0, Y1 = 2.35, run = Math.hypot(Z1 - Z0, Y1 - Y0), pitch = -Math.atan2(Y1 - Y0, Z1 - Z0)
  P.forEach(([x, z, top], i) => {
    if (wreck && i === 1) { b.snapped(x, z, 0.1, 1.0, 71, 0.2, FRESH_BARK); return }
    b.log(v3(x, -0.2, z), v3(x, wreck && i === 3 ? 1.9 : top, z), 0.1, 7)
  })
  if (hurt) for (let k = 0; k < 3; k++) for (const [px, pz, a] of wreck ? [[-1.3, -0.44, 0.8]] : [[1.3, -0.44, -0.8], [-1.3, -0.44, 0.8]]) // three claw marks down a post, on its corner
    b.box('bark', [px + Math.sin(a) * 0.094 + (k - 1) * 0.045 * Math.cos(a), 1.25 - k * 0.05, pz + Math.cos(a) * 0.094 - (k - 1) * 0.045 * Math.sin(a)], [0.022, 0.5, 0.03], { rot: [0, a, 0.12], tint: FRESH_BARK })
  const N = 7, bw = 3.62 / N
  const lean = (from: number, to: number, skip: number[]) => { // a stretch of roof, in its own frame: x across, z down the slope
    const f = new Builder(), x0 = -1.81 + from * bw, x1 = -1.81 + to * bw
    for (const z of [-0.55, 0.54]) f.log(v3(x0 + 0.05, -0.1, z), v3(x1 - 0.05, -0.1, z), 0.06, 5, true)
    f.box('plank', [(x0 + x1) / 2, -0.01, run / 2 - 0.01], [x1 - x0, 0.14, 0.05], { texM: 1.3 }); f.box('plank', [(x0 + x1) / 2, -0.035, 0], [x1 - x0, 0.02, run - 0.1], { grain: 'z', texM: 1.3, tint: [0.8, 0.8, 0.8] })
    if (skip.length) { f.parts.plank.pop(); for (let i = from; i < to; i++) if (!skip.includes(i)) f.box('plank', [-1.81 + (i + 0.5) * bw, -0.035, 0], [bw, 0.02, run - 0.1], { grain: 'z', texM: 1.3, tint: [0.8, 0.8, 0.8] }) }
    for (let i = from; i < to; i++) {
      const x = -1.81 + (i + 0.5) * bw
      if (skip.includes(i)) { f.box('roof', [x, 0.015, -run / 2 + 0.16], [bw * 0.9, 0.06, 0.32], { texM: 1.5 }); f.torn(x, 0.02, -run / 2 + 0.3, bw * 0.86, 0.05, 0.3); f.parts.plank[f.parts.plank.length - 1].translate(-x, -0.02, run / 2 - 0.3).rotateX(Math.PI / 2).translate(x, 0.02, -run / 2 + 0.3); continue }
      f.box('roof', [x, 0.012 + (i % 2) * 0.026, (i * 7 % 3 - 1) * 0.015], [bw + (i % 2 ? 0.05 : -0.01), 0.06, run + (i * 5 % 3) * 0.02], { texM: 1.5 })
    }
    return f
  }
  const mid = (Z0 + Z1) / 2, slope = at(0, (Y0 + Y1) / 2 + 0.03, mid, pitch)
  if (!wreck) put(lean(0, N, hurt ? [1, 5] : []), slope)
  else {
    put(lean(0, 3, [1]), slope)
    // the right side came down: its outer edge on the side wall, its inner one on the bellows' floor
    put(lean(3, N, [5]), at(0.38, 0.86, mid + 0.1, pitch * 0.5, 0.06, 0.34).multiply(new THREE.Matrix4().makeTranslation(-0.75, 0, 0)))
    b.log(v3(0.5, 0.1, 0.05), v3(1.35, 0.32, 0.5), 0.1, 6, true) // the snapped post's top
  }
  // ---- the bellows, beside the hearth
  if (!wreck) {
    const f = new Builder()
    for (const [y, a] of [[0.0, 0], [0.3, 0.3]]) f.box('plank', [0, y, 0], [0.42, 0.04, 0.85], { grain: 'z', texM: 1.0, rot: [a, 0, 0] })
    for (const [y, k, a] of [[0.07, 0.96, 0.08], [0.15, 0.99, 0.15], [0.23, 0.96, 0.22]]) f.box('plank', [0, y, 0.01], [0.4 * k, 0.05, 0.8 * k], { rot: [a, 0, 0], tint: HIDE }) // leather folds
    for (const g of f.parts.plank) { const q = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) * mix(0.3, 1, Math.min(1, (q.getZ(i) + 0.42) / 0.55))); g.computeVertexNormals() } // narrow at the nozzle
    f.log(v3(0, 0.03, -0.4), v3(-0.3, -0.05, -0.5), 0.03, 5, false, 'iron', 0.5); f.log(v3(0, 0.36, 0.36), v3(0, 0.52, 0.62), 0.022, 4, false, 'bark')
    put(f, at(1.17, 0.52, -1.0))
    for (const z of [-1.3, -0.7]) b.box('bark', [1.17, 0.24, z], [0.4, 0.5, 0.08], { grain: 'y' })
  }
  // ---- the quench trough: staves, two hoops, dark water
  b.box('plank', [0, 0.06, 0.5], [1.0, 0.1, 0.44], { texM: 1.2 })
  for (const s of [-1, 1]) { b.box('plank', [0, 0.27, 0.5 + s * 0.2], [1.0, 0.46, 0.05], { texM: 1.2 }); b.box('plank', [s * 0.47, 0.25, 0.5], [0.05, 0.42, 0.36], { grain: 'z', texM: 1.2 }) }
  b.box('pitch', [0, 0.41, 0.5], [0.9, 0.02, 0.36], { tint: [3.4, 4.6, 6.2] })
  for (const s of [-1, 1]) for (const k of [-1, 1]) b.box('iron', [s * 0.3, 0.27, 0.5 + k * 0.228], [0.05, 0.44, 0.012], { texM: 0.5 })
  // ---- the rack: always the same four, a bow, a sword, an axe and a pike (brief 4)
  {
    const f = new Builder()
    for (const s of [-1, 1]) f.log(v3(s * 0.5, -0.05, -0.05), v3(s * 0.5, 1.62, -0.05), 0.05, 6, true)
    for (const y of [0.45, 1.42]) f.log(v3(-0.55, y, -0.02), v3(0.55, y, -0.02), 0.035, 5)
    const Z = 0.05, X = [-0.36, -0.1, 0.13, 0.38]
    const bow = [0.18, 0.45, 0.8, 1.02, 1.37, 1.64].map((y, i) => v3(X[0] + [0.12, -0.03, -0.09, -0.09, -0.03, 0.12][i], y, Z))
    for (let i = 0; i < 5; i++) f.log(bow[i], bow[i + 1], i === 2 ? 0.03 : 0.024, 5, false, 'plank', 0.8, [1.7, 1.35, 1.0])
    f.log(bow[0], bow[5], 0.007, 3, false, 'plank', 0.8, [2.2, 2.1, 1.9])
    f.box('iron', [X[1], 0.62, Z], [0.075, 0.88, 0.016], { grain: 'y', texM: 0.6, tint: WORN }); f.add('iron', new THREE.ConeGeometry(0.053, 0.12, 4, 1).rotateX(Math.PI).rotateY(Math.PI / 4).scale(1, 1, 0.3).translate(X[1], 0.12, Z), WORN) // sword, point down
    f.box('iron', [X[1], 1.075, Z], [0.26, 0.045, 0.04], { texM: 0.6 }); f.box('bark', [X[1], 1.18, Z], [0.03, 0.17, 0.03]); f.box('iron', [X[1], 1.285, Z], [0.055, 0.05, 0.035], { texM: 0.6 })
    f.log(v3(X[2], 0.08, Z), v3(X[2], 1.6, Z), 0.023, 5, false, 'plank', 0.9) // axe
    f.box('iron', [X[2] + 0.05, 1.46, Z], [0.13, 0.1, 0.035], { texM: 0.5 }); { const e = new THREE.CylinderGeometry(0.2, 0.2, 0.024, 6, 1, false, 0.2, Math.PI - 0.4).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).rotateY(0); e.rotateZ(Math.PI / 2).scale(0.62, 1, 1).translate(X[2] + 0.1, 1.46, Z); f.add('iron', e, WORN) }
    f.log(v3(X[3], 0.03, Z), v3(X[3], 1.72, Z), 0.022, 5, false, 'plank', 0.9); f.add('iron', new THREE.ConeGeometry(0.06, 0.28, 4, 1).scale(1, 1, 0.45).translate(X[3], 1.83, Z), WORN) // pike
    put(f, wreck ? at(-0.9, 0, 1.36, 0.1, 0.1, -0.24) : at(-0.95, 0, 1.3, -0.05))
  }
  stump(); put(anvilOn(true), anvilAt)
}
/** The forge gone (at most 0.6 m): the hearth's stones, a wall's lowest course, a post, the tipped anvil. */
function forgeRubble(b: Builder) {
  const st = { texM: 2.2 }, r = rand(91)
  b.box('stone', [0, 0.14, -1.6], [2.9, 0.28, 0.28], st); b.box('stone', [1.6, 0.14, -0.55], [0.32, 0.28, 2.2], st); b.box('stone', [-1.6, 0.13, -1.0], [0.32, 0.26, 1.3], st)
  b.box('stone', [-0.68, 0.2, -1.12], [0.44, 0.4, 1.05], st); b.box('stone', [0.66, 0.16, -1.15], [0.44, 0.32, 0.9], st); b.box('stone', [0, 0.12, -1.12], [0.92, 0.24, 1.0], { ...st, tint: SOOT })
  for (let i = 0; i < 16; i++) {
    const s = 0.17 + r() * 0.13, x = (r() - 0.5) * 2.9, z = -1.2 + r() * 2.1
    b.box('stone', [x, s * 0.5 + (Math.abs(z + 1.1) < 0.6 && Math.abs(x) < 0.9 ? 0.26 : 0), z], [s * 1.5, s, s * 1.1], { ...st, rot: [(r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3], tint: i % 3 === 0 ? SOOT : i % 3 === 1 ? FRESH_STONE : PLAIN })
  }
  b.log(v3(-1.3, 0.12, 0.2), v3(0.75, 0.16, 1.1), 0.1, 6, true); b.log(v3(0.7, 0.34, -1.3), v3(1.35, 0.1, 0.5), 0.09, 6, true)
  for (const [x, z, a] of [[-0.4, 1.0, 0.5], [0.3, 0.1, 2.1], [-1.0, -0.2, 1.2]]) b.box('roof', [x, 0.09, z], [1.3, 0.06, 0.45], { rot: [0.05, a, 0.06], texM: 1.5 })
  const [x, , z] = FORGE_STAND.anvil
  b.log(v3(x + 0.1, -0.1, z), v3(x + 0.13, 0.22, z), 0.21, 9); b.add('bark', disc(v3(x + 0.13, 0.22, z), v3(0.1, 1, 0), 0.21, 9), SPLIT)
  const a = anvilOn(false), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 - 0.15, 0.7, 0, 'YXZ')).setPosition(x - 0.42, 0.075, z - 0.02) // on its side, beside the split stump
  for (const [k, list] of Object.entries(a.parts)) for (const g of list) (b.parts[k] ??= []).push(g.applyMatrix4(m))
}

/** One building's geometry for a tier and state (new geometries every call: FangBuildingKit caches them). `sabotaged`
 *  (a finished gate or brazier): the broken bar's halves / the bowl and coals as moving parts, placed by sabotagePose. */
export function buildingModel(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built', sabotaged = false): FangModel {
  const stone = tier === 'stone' && STONE_TIER[kind]
  const box = FANG_BOXES[kind], h = box?.h ?? (kind === 'bell' ? 3.0 : kind === 'brazier' ? 1.1 : 2.1)
  const b = new Builder(stageLimit(state, h), FANG_BUILDS.indexOf(kind) + 1)
  let moving: Moving[] = []
  if (state === 'rubble') {
    const w = box?.w ?? (kind === 'bell' ? 1.6 : 0.8), d = box?.d ?? (kind === 'bell' ? 0.8 : 0.8)
    if (kind === 'torch') { b.snapped(0, 0, 0.075, 0.3, 5, 0.1); b.log(v3(0.1, 0.07, 0.05), v3(1.6, 0.07, 0.4), 0.065, 6, true); b.add('iron', torchParts().iron.translate(0, -TORCH.post + 0.12, 0.6)) }
    else if (kind === 'forge') forgeRubble(b)
    else rubble(b, w, d, stone || kind === 'brazier', FANG_BUILDS.indexOf(kind) * 13 + (stone ? 5 : 0))
  } else if (kind === 'wall') (stone ? wallStone : wallWood)(b, state)
  else if (kind === 'gate') moving = gate(b, stone ? 'stone' : 'wood', state, sabotaged)
  else if (kind === 'watchtower') watchtower(b, stone ? 'stone' : 'wood', state)
  else if (kind === 'storehouse') storehouse(b, state)
  else if (kind === 'torch') { if (b.site) b.post(0, 0, 0.075, -0.3, TORCH.post - 0.12); else torch(b, state) }
  else if (kind === 'brazier') { if (b.site) { b.add('stone', new THREE.CylinderGeometry(0.3, 0.36, 0.45, 8, 1).translate(0, 0.22, 0)); stonePile(b, 0, 0.9) } else moving = brazier(b, state, sabotaged) }
  else if (kind === 'bell') moving = bellFrame(b, state)
  else if (kind === 'forge') forge(b, state)
  const parts = b.geo()
  const tris = partsTris(parts) + moving.reduce((n, m) => n + partsTris(m.parts), 0)
  return { parts, moving, tris, wreck: kind === 'brazier' && sabotaged && state === 'damaged' }
}

// ------------------------------------------------------------------------------------------------------- animation
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x) }
/** Gate pose for an opening fraction `open` (0 shut, 1 open; the game eases it over GATE_SECONDS): the swing bar lifts
 *  first (to upright on its pivot), then the leaves swing inward 90 degrees on their hinges. Radians. */
export function gatePose(open: number): { leaf: number; bar: number } {
  return { bar: ease(open / 0.3) * Math.PI / 2, leaf: ease((open - 0.22) / 0.78) * Math.PI / 2 }
}
/** Sabotage (repairs brief 3): the moment's length per kind (the bar breaks and the leaves fly open; the bowl falls)
 *  and how fast a torn-down brazier's fire dies. From the moment's end on, the pose is the building's resting look. */
export const SABOTAGE_SECONDS: Partial<Record<FangBuild, number>> = { gate: 0.7, brazier: 0.8 }
export const SABOTAGE_DARK_S = 0.3
/** A broken gate's leaves: the left one short of open, the right one past it, torn off its top hinge (tilted about its
 *  foot, lifted so its free corner stands on the ground) and pulled clear of its post by inX, inZ. Degrees, metres. */
export const BROKEN_GATE = { left: 75, right: 105, over: 5, tilt: 9, lift: { wood: 0.171, stone: 0.109 }, inX: 0.1, inZ: { wood: 0.15, stone: 0.235 } }
/** Bar broken: the gap torn in the left leaf at bar height, its free-edge board and the next one (from, to; metres up). */
export const LEAF_GAP: [number, number][] = [[0.95, 1.9], [1.2, 1.7]]
/** A leaf flung open turns about its hinges' pins on the braces' inside face, so no edge of it goes into its post. */
const PIN_Z = 0.11
/** Where the bar's halves come to rest (wood; the stone gate's are nearer by its leaf width): middle x, z and yaw. In
 *  the passage between the hanging leaves, where neither leaf sweeps over them; one reaches past the leaves' ends. */
const HALVES: Record<'barL' | 'barR', { x: number; z: number; yaw: number }> = { barL: { x: -0.27, z: 1.34, yaw: 1.234 }, barR: { x: 0.74, z: 1.755, yaw: 2.498 } }
const HALF_R = 0.07
const P3 = new THREE.Vector3(), Q3 = new THREE.Quaternion(), Q4 = new THREE.Quaternion(), S3 = new THREE.Vector3()
const AX = v3(1, 0, 0), AY = v3(0, 1, 0), AZ = v3(0, 0, 1)
const D2R = Math.PI / 180
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** One gate leaf's matrix: `yaw` radians open, `torn` 0..1 how far it hangs off its top hinge (the right leaf). */
function leafMatrix(side: -1 | 1, tier: FangTier, yaw: number, torn: number, out: THREE.Matrix4): THREE.Matrix4 {
  const g = BROKEN_GATE, end = g.right * D2R
  const x = PIN_Z * (Math.sin(yaw) ** 2 - Math.sin(end) ** 2 * torn) + g.inX * torn, z = PIN_Z * (Math.cos(end) * torn - Math.cos(yaw) + 1 - torn) + g.inZ[tier] * torn
  P3.set(side * (GATE_DIMS[tier].inner - x), g.lift[tier] * torn, z)
  Q3.setFromAxisAngle(AY, side * yaw).multiply(Q4.setFromAxisAngle(AZ, side * g.tilt * D2R * torn))
  return out.compose(P3, Q3, S3.set(1, 1, 1))
}
/** The leaves' swing in the moment: held for 0.05 s, slow to start, past the end by `over` at 0.55 s, settled at 0.7. */
function flungOpen(t: number, end: number): number {
  const peak = end + BROKEN_GATE.over, k = Math.max(0, Math.min(1, (t - 0.05) / 0.5))
  if (k < 1) return peak * (0.35 * k * k + 0.65 * ease(k)) * D2R
  return mix(peak, end, ease((t - 0.55) / 0.15)) * D2R
}
/** The height of the bowl's lowest point over its foot when its mouth leans `a` radians from straight up. */
function bowlDrop(a: number): number {
  let lo = Infinity
  for (const [r, y] of BOWL) lo = Math.min(lo, y * Math.cos(a) - r * Math.sin(Math.abs(a)))
  return lo
}
/** The scene direction the torn-down bowl lies in: toward the game camera (south, +z), to one side by the building's
 *  facing, so the stand never hides it. Radians from +z toward +x, in the model's own frame. `wreck`: to the other side,
 *  where no big stone of the wreck lies (they are on the model's +x+z and -x-z diagonal: bigStones). */
export const bowlSide = (facing: number, wreck = false) => (facing % 2 !== 0 === wreck ? 1 : -1) * (wreck ? BOWL_SIDE_WRECK : 40) * D2R - facing * Math.PI / 2
const COALS_FAR = 0.77, BOWL_FAR = 0.6, BOWL_LEAN = 74 * D2R, BOWL_ROLL = 50 * D2R, BOWL_SIDE_WRECK = 40, BOWL_ROLL_WRECK = 40 * D2R
/** A sabotaged building's moving part `t` seconds after it happened (Infinity: the resting look) as a matrix in the
 *  building's frame, written into `out` (no allocation while something falls). `facing`: the row's f 0..3; `wreck`: a
 *  wrecked brazier, whose bowl falls clear of its two big stones. */
export function sabotagePose(name: MovingName, tier: FangTier, facing: number, t: number, out: THREE.Matrix4, wreck = false): THREE.Matrix4 {
  const { inner, barLen } = GATE_DIMS[tier], k = inner / GATE_DIMS.wood.inner
  if (name === 'leafL') return leafMatrix(-1, tier, flungOpen(t, BROKEN_GATE.left), 0, out)
  if (name === 'leafR') return leafMatrix(1, tier, flungOpen(t, BROKEN_GATE.right), ease((t - 0.05) / 0.35), out)
  if (name === 'barL' || name === 'barR') {
    // each half's own frame: its middle at the origin, the splintered end toward +x (barR is turned round)
    const h = HALVES[name], s = name === 'barL' ? -1 : 1, x0 = BAR_AT.x + s * barLen / 4, y0 = s > 0 ? Math.PI : 0
    const u = Math.max(0, Math.min(1, t / 0.3)), go = 1 - (1 - u) ** 2, fall = u * u // knocked inward at once, then it drops
    const hop = t > 0.3 && t < 0.48 ? 0.05 * Math.sin(Math.PI * (t - 0.3) / 0.18) : 0, slide = ease((t - 0.3) / 0.3)
    const far = go * 0.9 + slide * 0.1
    const y1 = HALF_R + 0.002
    P3.set(mix(x0, h.x * k, far), mix(BAR_AT.y, y1, fall) + hop, mix(BAR_AT.z, h.z * k + (tier === 'stone' ? 0.14 : 0), far))
    // the break dips first: the halves fold at the crack, then land flat
    const dip = Math.sin(Math.PI * Math.min(1, u)) * 0.45 + (hop ? hop * 1.2 : 0)
    Q3.setFromAxisAngle(AY, mix(y0, h.yaw, far)).multiply(Q4.setFromAxisAngle(AZ, -dip))
    return out.compose(P3, Q3, S3.set(1, 1, 1))
  }
  // the bowl: tips over the stand's edge (0-0.3 s), drops to the ground (0.45), rolls a quarter turn round the stand on
  // its rim and settles leaning on a loose stone (0.8); its coals slide out as it lands
  const end = bowlSide(facing, wreck), dir = facing % 2 !== 0 === wreck ? -1 : 1
  const u = Math.max(0, Math.min(1, t / 0.45)), roll = ease((t - 0.42) / 0.38), a0 = end + dir * (wreck ? BOWL_ROLL_WRECK : BOWL_ROLL)
  const lean = t < 0.45 ? 1.75 * u * u * (1.4 - 0.4 * u) : mix(1.75, BOWL_LEAN, ease((t - 0.45) / 0.3)), ang = mix(a0, end, roll)
  const far = BOWL_FAR * Math.min(1, 0.25 * u + 0.75 * u * u), ground = -bowlDrop(lean)
  const hop = t > 0.45 && t < 0.6 ? 0.035 * Math.sin(Math.PI * (t - 0.45) / 0.15) : 0
  const y = Math.max(ground, mix(BOWL_FOOT + 0.1 * Math.sin(Math.PI * Math.min(1, u * 1.6)), ground, Math.max(0, (u - 0.45) / 0.55) ** 2)) + hop
  if (name === 'bowl') {
    P3.set(Math.sin(ang) * far, y, Math.cos(ang) * far)
    Q3.setFromAxisAngle(AY, ang).multiply(Q4.setFromAxisAngle(AX, lean)).multiply(Q4.setFromAxisAngle(AY, dir * mix(Math.PI / 2, 0, roll)))
    return out.compose(P3, Q3, S3.set(1, 1, 1))
  }
  // coals: in the bowl until it lands, then out of its mouth into a fan on the ground
  const o = ease((t - 0.4) / 0.32), at = end + dir * 0.12, mouth = 0.2 * Math.sin(lean)
  P3.set(mix(Math.sin(ang) * (far + mouth), Math.sin(at) * COALS_FAR, o), mix(y + 0.2 * Math.cos(lean), 0, o), mix(Math.cos(ang) * (far + mouth), Math.cos(at) * COALS_FAR, o))
  Q3.setFromAxisAngle(AY, end)
  const sc = mix(0.55, 1, o)
  return out.compose(P3, Q3, S3.set(sc, sc, sc))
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
    pitch: Object.assign(photoMaterial(tex, 'pine_bark_diff.jpg', null, { vertexColors: true, tint: '#2c241e', roughness: 0.97 }), { normalMap: TEXEL.normal }), // smooth, in the bark's own program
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
  /** Its flame's mesh, when it burns. */
  readonly flame: THREE.Mesh | null
  private m4 = new THREE.Matrix4()
  private wreck?: boolean
  constructor(readonly kind: FangBuild, model: FangModel, mats: BuildingMaterials, casts: boolean, readonly tier: FangTier = 'wood', readonly sabotaged = false) {
    this.lit = !!model.parts.flame; this.wreck = model.wreck
    const meshes = (parts: Parts, into: THREE.Object3D) => {
      for (const [k, g] of Object.entries(parts)) {
        const m = new THREE.Mesh(g, mats[k as PartKey])
        m.castShadow = casts && k !== 'flame'; m.receiveShadow = k !== 'flame'
        into.add(m)
      }
    }
    meshes(model.parts, this.group)
    this.flame = (this.group.children.find((o) => (o as THREE.Mesh).material === mats.flame) as THREE.Mesh | undefined) ?? null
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
  /** A broken gate or torn-down brazier `t` seconds after it happened (from SABOTAGE_SECONDS on: its resting look). */
  setSabotage(t = Infinity, facing = 0) {
    if (!this.sabotaged) return
    for (const [name, p] of this.pivots) {
      sabotagePose(name, this.tier, facing, t, this.m4, this.wreck)
      this.m4.decompose(p.position, p.quaternion, p.scale)
    }
  }
  /** Gate opening fraction 0..1 (leaves swing inward, +z); a broken gate never swings. */
  setGate(open: number) {
    if (this.sabotaged) return
    const g = gatePose(open)
    this.turn('leafL', -g.leaf)
    this.turn('leafR', g.leaf)
    this.turn('bar', g.bar)
  }
  /** A mended gate shutting (`open` 1 to 0 over GATE_SECONDS, eased as setGate): it starts from the broken gate's
   *  uneven leaves, which come level as they swing, and ends shut with the bar down. */
  setMending(open: number) {
    if (this.sabotaged) return
    const g = gatePose(open), w = ease((open - 0.4) / 0.6)
    for (const [name, side, end] of [['leafL', -1, BROKEN_GATE.left], ['leafR', 1, BROKEN_GATE.right]] as const) {
      const p = this.pivots.get(name)
      if (p) leafMatrix(side, this.tier, g.leaf * mix(1, end / 90, w), side > 0 ? w : 0, this.m4).decompose(p.position, p.quaternion, p.scale)
    }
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
  model(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built', sabotaged = false): FangModel {
    const key = `${kind}:${tier === 'stone' && STONE_TIER[kind] ? 'stone' : 'wood'}:${state}${sabotaged ? ':sab' : ''}`
    let m = this.cache.get(key)
    if (!m) { m = buildingModel(kind, tier, state, sabotaged); this.cache.set(key, m) }
    return m
  }
  /** A scene object for one building; `casts` = the model casts its own shadow (SHADOW_MODE 'model'/'cosmetic',
   *  or any rubble); a 'proxy' building casts through a hidden box instead (proxyBox). */
  make(kind: FangBuild, tier: FangTier = 'wood', state: FangState = 'built', sabotaged = false, facing = 0): FangBuildingObject {
    const casts = SHADOW_MODE[kind] !== 'proxy' || state === 'rubble', sab = sabotaged && SABOTAGE_KINDS.includes(kind) && (state === 'built' || state === 'battered' || state === 'damaged')
    const o = new FangBuildingObject(kind, this.model(kind, tier, state, sab), this.mats, casts, tier === 'stone' && STONE_TIER[kind] ? 'stone' : 'wood', sab)
    o.setSabotage(Infinity, facing)
    return o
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
export function modelBounds(m: FangModel, sab?: { tier: FangTier; facing: number }): THREE.Box3 {
  const box = new THREE.Box3(), tmp = new THREE.Box3()
  const grow = (parts: Parts, off: THREE.Vector3) => {
    for (const g of Object.values(parts)) { g.computeBoundingBox(); tmp.copy(g.boundingBox!).translate(off); box.union(tmp) }
  }
  grow(m.parts, v3(0, 0, 0))
  const at = new Map<MovingName, THREE.Vector3>()
  for (const mv of m.moving) {
    if (sab) { // a sabotaged building at rest
      const M = sabotagePose(mv.name, sab.tier, sab.facing, Infinity, new THREE.Matrix4(), m.wreck)
      for (const g of Object.values(mv.parts)) { const c = g.clone().applyMatrix4(M); c.computeBoundingBox(); box.union(c.boundingBox!); c.dispose() }
      continue
    }
    const o = v3(...mv.pivot).add(mv.parent ? at.get(mv.parent)! : v3(0, 0, 0))
    at.set(mv.name, o)
    grow(mv.parts, o)
  }
  return box
}
