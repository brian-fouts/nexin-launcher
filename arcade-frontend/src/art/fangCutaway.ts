// Of Fire and Fang canopy cut (art brief 13.10): whatever stands between the camera and your own hero fades out so the
// hero is always readable. The test volume is a capsule: the hero's feet to 0.5 m above the head, swept toward the
// camera, 1.5 m thick. A tree fades only its own pieces (a leaf cluster, a needle branch, a limb) whose bounds reach
// into the capsule, above 2.2 m (the trunk below stays), so the hole is a window round the hero, not the whole stand;
// a rock, ruin or prop over 2 m tall fades whole. The fade runs 0.25 s both ways and is dithered (a 4x4 Bayer screen
// door) only while it runs: at rest a cut piece is fully gone (round 2: no dot grid left on screen). Only drawn meshes
// fade: none of them casts (the hidden proxies do, SH7 / FM5), so the shade on the ground never changes.
import * as THREE from 'three'

export const CUT_R_M = 0.75 // capsule radius (1.5 m thick)
/** Hysteresis (live report 2026-12-20: a dot pattern stayed on screen with the hero standing still): a piece fades when
 *  the capsule reaches it, but comes back only once a capsule CUT_HOLD_M thicker misses it, so a hero jittering a few
 *  cm on the edge can't restart the 0.25 s fade forever (the dither shows only while a fade runs). */
export const CUT_HOLD_M = 0.4
/** The capsule radius for a piece that is `hidden` (held) or solid. */
export const holdR = (hidden: boolean) => (hidden ? CUT_R_M + CUT_HOLD_M : CUT_R_M)
export const CUT_TOP_M = 2.4 // feet to 0.5 m above the head (heroes and vampires stand about 1.9 m)
export const TREE_KEEP_M = 2.2 // a cut tree keeps what is below this (its trunk)
export const PROP_MIN_M = 2 // props shorter than this never hide the hero and never fade
/** Boulders, rock piles and outcrops join the cut at any height (art 17 step B: the vampire resting under a boulder):
 *  the capsule's own height test decides whether a low one is in the way. */
export const ROCK_MIN_M = 0
export const CUT_FADE_S = 0.25
/** The fade's top: the cut holds 0 (solid) .. CUT_MAX (gone: every pixel discarded). An unbound `aCut` reads 0: solid. */
export const CUT_MAX = 1
/** Pieces a tree kit may have (leaf clusters / needle branches + limbs): the width of a forest's cut texture. */
export const TREE_PIECES = 128

type P = { x: number; y: number; z: number }
/** A vertical cylinder in scene coordinates: what is tested against the capsule. */
export type Cyl = { x: number; z: number; r: number; y0: number; y1: number }

/** The cylinder `c` reaches into the capsule swept from `feet` (up CUT_TOP_M) toward `cam`, grown by `R`. Exact: at
 *  sweep fraction k the swept segment's ground point is feet + k (cam - feet) and its heights span
 *  [lo(k), lo(k) + (1 - k) top]; the k's where the heights meet the cylinder's (grown) and where the ground point is
 *  within r + R of its axis are intervals; the test is whether they overlap inside [0, 1]. */
export function capsuleHits(c: Cyl, feet: P, cam: P, R = CUT_R_M, top = CUT_TOP_M): boolean {
  let lo = 0, hi = 1
  const le = (a: number, b: number) => { // keep the k's with a + b k <= 0
    if (Math.abs(b) < 1e-9) { if (a > 0) hi = -1; return }
    if (b > 0) hi = Math.min(hi, -a / b); else lo = Math.max(lo, -a / b)
  }
  const dy = cam.y - feet.y
  le(feet.y - (c.y1 + R), dy) // the sweep's lowest point is below the cylinder's top
  le(c.y0 - R - feet.y - top, top - dy) // its highest point is above the cylinder's bottom
  if (lo > hi) return false
  const dx = cam.x - feet.x, dz = cam.z - feet.z, ox = feet.x - c.x, oz = feet.z - c.z, rr = c.r + R
  const A = dx * dx + dz * dz, B = 2 * (ox * dx + oz * dz), C = ox * ox + oz * oz - rr * rr
  if (A < 1e-12) return C <= 0
  const disc = B * B - 4 * A * C
  if (disc < 0) return false
  const s = Math.sqrt(disc)
  return Math.max(lo, (-B - s) / (2 * A)) <= Math.min(hi, (-B + s) / (2 * A))
}

/** Per-object fade state: `aim` sets where each goes, `step` moves the moving ones at CUT_MAX / CUT_FADE_S a second
 *  and reports each new value. */
export class Fades {
  readonly cut: number[] = []
  private goal: number[] = []
  private live = new Set<number>()
  constructor(n = 0) { for (let i = 0; i < n; i++) this.add() }
  add(): number { this.cut.push(0); this.goal.push(0); return this.cut.length - 1 }
  aim(i: number, hide: boolean) {
    const g = hide ? CUT_MAX : 0
    if (this.goal[i] !== g) { this.goal[i] = g; this.live.add(i) }
  }
  hidden(i: number) { return this.goal[i] > 0 }
  /** `i` starts anew, solid (its object is gone, another takes its place). */
  reset(i: number) { this.cut[i] = 0; this.goal[i] = 0; this.live.delete(i) }
  /** Where `i` is headed is solid and it is there. */
  solid(i: number) { return this.goal[i] === 0 && this.cut[i] === 0 }
  get moving() { return this.live.size }
  step(dt: number, write: (i: number, cut: number) => void) {
    const d = (Math.max(0, dt) * CUT_MAX) / CUT_FADE_S
    for (const i of this.live) {
      const g = this.goal[i], v = this.cut[i], n = v < g ? Math.min(g, v + d) : Math.max(g, v - d)
      this.cut[i] = n
      write(i, n)
      if (n === g) this.live.delete(i)
    }
  }
}

/** Teaches a lit material the cut. Props: a float `aCut` per vertex (0 solid .. 1 gone). Trees (`tree` given, an
 *  InstancedMesh): per piece and instance from `tree.tex`, a TREE_PIECES-wide R8 texture, at (`aPiece` per vertex,
 *  `aTreeRow` per instance); only what is above TREE_KEEP_M (from the instance's base) fades. Pixels are discarded
 *  through a 4x4 Bayer screen door: a partial value dithers (only mid-fade), 1 discards every pixel, 0 none. Chains
 *  any onBeforeCompile already set. */
export function cutawayMaterial<T extends THREE.Material>(m: T, tree?: { tex: THREE.Texture }): T {
  if (m.userData.fangCut) return m
  m.userData.fangCut = true
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  const texU = tree ? { value: tree.tex } : null
  // `userData.fangCutKeep` (a plain mesh, cave roofs art 16): what is below this height over the mesh's origin stays,
  // like a tree's trunk (the root hollow keeps its root stubs and trunk base)
  const keepM: number | null = !tree && typeof m.userData.fangCutKeep === 'number' ? m.userData.fangCutKeep : null
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    if (texU) shader.uniforms.fangCutTex = texU
    const head = texU
      ? 'attribute float aPiece;\nattribute float aTreeRow;\nuniform highp sampler2D fangCutTex;\n'
      : 'attribute float aCut;\n'
    const read = texU ? 'texelFetch(fangCutTex, ivec2(int(aPiece + 0.5), int(aTreeRow + 0.5)), 0).r' : 'aCut'
    shader.vertexShader = head + 'varying float vFangCut;\nvarying float vFangCutY;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vFangCut = ${read};
${keepM !== null ? '  vFangCutY = (modelMatrix * vec4(transformed, 1.0)).y - modelMatrix[3].y;' : `#ifdef USE_INSTANCING
  vFangCutY = (instanceMatrix * vec4(transformed, 1.0)).y - instanceMatrix[3].y;
#else
  vFangCutY = 1000.0;
#endif`}`)
    shader.fragmentShader = 'varying float vFangCut;\nvarying float vFangCutY;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  {
    float fangKeep = 1.0 - vFangCut * step(${(keepM ?? TREE_KEEP_M).toFixed(2)}, vFangCutY);
    if (fangKeep < 0.004) discard;
    if (fangKeep < 0.996) {
      const float fangBayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
      int fangI = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
      if ((fangBayer[fangI] + 0.5) / 16.0 >= fangKeep) discard;
    }
  }`)
  }
  m.customProgramCacheKey = () => key() + (texU ? '|fang-cut-tree' : keepM !== null ? `|fang-cut-keep${keepM}` : '|fang-cut')
  return m
}

/** Buildings (VS-R28): the cut is one number an instance, in the alpha of its BatchedMesh's colour texture (rgb stays 1): how
 *  much is kept (1 solid .. 0 gone) + 4 x the height above which it fades, scene y in steps of 2 cm from -20 m. An
 *  untouched instance (alpha 1) is solid. */
export const batchCut = (keep: number, cutY: number) => keep + 4 * Math.round((cutY + 20) * 50)
export function readBatchCut(a: number): { keep: number; cutY: number } {
  const k = Math.floor(a / 4 + 1e-4)
  return { keep: a - 4 * k, cutY: k / 50 - 20 }
}
/** Teaches a material shared by BatchedMeshes that cut: the same screen door as cutawayMaterial, per instance. A mesh
 *  without a colour texture (or no batch at all) draws as before. After every other change of the material's shader. */
export function batchCutMaterial<T extends THREE.Material>(m: T): T {
  if (m.userData.fangBatchCut) return m
  m.userData.fangBatchCut = true
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    shader.vertexShader = 'varying float vBatchKeep;\nvarying float vBatchOver;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_BATCHING_COLOR
  { // (this define is the vertex shader's alone: the fragment shader goes by the kept part)
    int fangAt = int(getIndirectIndex(gl_DrawID)), fangW = textureSize(batchingColorTexture, 0).x;
    float fangA = texelFetch(batchingColorTexture, ivec2(fangAt % fangW, fangAt / fangW), 0).a, fangK = floor(fangA / 4.0 + 0.0001);
    vBatchKeep = fangA - 4.0 * fangK;
    vBatchOver = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).y - (fangK / 50.0 - 20.0);
  }
#else
  vBatchKeep = 1.0; vBatchOver = 0.0;
#endif`)
    shader.fragmentShader = 'varying float vBatchKeep;\nvarying float vBatchOver;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (vBatchKeep < 0.996 && vBatchOver > 0.0) {
    if (vBatchKeep < 0.004) discard;
    const float fangDoor[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    int fangJ = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
    if ((fangDoor[fangJ] + 0.5) / 16.0 >= vBatchKeep) discard;
  }`)
  }
  m.customProgramCacheKey = () => key() + '|fang-batch-cut'
  return m
}

/** Gives a geometry its `aCut` attribute (all solid) if it has none. */
export function cutAttribute(g: THREE.BufferGeometry): THREE.BufferAttribute {
  let a = g.getAttribute('aCut') as THREE.BufferAttribute | undefined
  if (!a) { a = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCut', a) }
  return a
}

type Span = { a: THREE.BufferAttribute; start: number; count: number }
const CUT_MOVE_M = 0.75 // the hero moved this far: retest at once (not at the 200 ms tick)

/** The tall props of merged meshes (scenery kit, rocks, ruins): each is a vertex span (or several, one per material)
 *  of a merged geometry with its own cylinder. `update(cam, focus)` runs every frame: the capsule is retested every
 *  200 ms or 0.75 m, the fades step every frame. */
export class PropCut {
  protected objs: { c: Cyl; spans: Span[] }[] = []
  protected fades = new Fades()
  private next = 0
  private last = 0
  private lastFocus = new THREE.Vector3(Infinity, 0, 0)
  get count() { return this.objs.length }
  /** How many props are faded (or fading) out right now. */
  get cut() { let n = 0; for (let i = 0; i < this.objs.length; i++) if (this.fades.hidden(i)) n++; return n }
  add(c: Cyl, spans: Span[], min = PROP_MIN_M) { if (c.y1 - c.y0 > min && spans.length) { this.objs.push({ c, spans }); this.fades.add() } }
  /** Registers the parts of `list` (merged into `merged`, in that order) that have a cylinder. */
  addMerged(list: THREE.BufferGeometry[], merged: THREE.BufferGeometry, cyls: (Cyl | null)[], min = PROP_MIN_M) {
    const a = cutAttribute(merged)
    let at = 0
    list.forEach((g, i) => { const n = g.attributes.position.count, c = cyls[i]; if (c) this.add(c, [{ a, start: at, count: n }], min); at += n })
  }
  update(cam: P | null, focus: THREE.Vector3 | null, now = performance.now()) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0
    this.last = now
    const moved = !!focus && focus.distanceToSquared(this.lastFocus) > CUT_MOVE_M * CUT_MOVE_M
    if (moved || now >= this.next) {
      this.next = now + 200
      if (focus) this.lastFocus.copy(focus)
      this.aimAll(cam, focus)
    }
    const touched = new Set<THREE.BufferAttribute>()
    this.fades.step(dt, (i, v) => {
      for (const s of this.objs[i].spans) {
        s.a.array.fill(v, s.start, s.start + s.count)
        s.a.addUpdateRange(s.start, s.count)
        touched.add(s.a)
      }
    })
    touched.forEach((a) => { a.needsUpdate = true })
  }
  protected aimAll(cam: P | null, focus: THREE.Vector3 | null) {
    this.objs.forEach((o, i) => this.fades.aim(i, !!(cam && focus) && capsuleHits(o.c, focus!, cam!, holdR(this.fades.hidden(i)))))
  }
}

/** Cave roofs (feedback 6517f251): a nest's roof and overhang pieces fade whole, together, like a tall prop, but only
 *  while your hero is in or under that nest (its gate: the plan squares of its overhang cells, grown by ROOF_PAD_M)
 *  and the capsule reaches one of its cells. The roof is tested as cells (ROOF_CELL_M squares of its surface, each a
 *  cylinder), so a long trunk or a wide shelf is not one fat cylinder. Same fade as the props:
 *  0.25 s dithered, fully gone at rest. The pieces may cast: the shadow pass draws with its own depth material, which
 *  never runs the cut, so the shade on the ground is unchanged. */
export const ROOF_CELL_M = 2
export const ROOF_PAD_M = 1.5 // the gate reaches this far past an overhang cell (the hero at the lip is under it)
export const OVERHANG_M = 1.5 // a cell whose underside is this far above the nest's ground is overhead (gates)
export const LIFT_PAD_M = 1.5 // the lift's disc reaches this far past the roof (its soft edge falls outside the walls)
/** How much of the sun's / moon's shadow is lifted inside a cut nest (art 16: the floor and your hero read). */
export const LIFT_K = 0.8
export type RoofPiece = { cells: Cyl[]; spans: Span[] }
type Gate = { x0: number; z0: number; x1: number; z1: number }

/** The cells of the triangles within vertices [start, start + count) of `g` (indexed or not), through `m` (the mesh's
 *  world matrix): one cylinder per ROOF_CELL_M plan square the surface passes through, spanning its heights there.
 *  Each triangle is sampled on a grid finer than half a cell, so a big flat face (a box side 7.6 m long has only its
 *  corners for vertices) still covers every cell it crosses. */
export function roofCells(g: THREE.BufferGeometry, start: number, count: number, m: THREE.Matrix4, cell = ROOF_CELL_M): Cyl[] {
  const pos = g.attributes.position as THREE.BufferAttribute, idx = g.index
  const boxes = new Map<string, THREE.Box3>()
  const put = (v: THREE.Vector3) => {
    const k = `${Math.floor(v.x / cell)},${Math.floor(v.z / cell)}`
    let b = boxes.get(k)
    if (!b) boxes.set(k, (b = new THREE.Box3()))
    b.expandByPoint(v)
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), v = new THREE.Vector3()
  const n = idx ? idx.count : pos.count, end = start + count
  for (let t = 0; t + 2 < n; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2
    if (i0 < start || i0 >= end || i1 < start || i1 >= end || i2 < start || i2 >= end) continue
    a.fromBufferAttribute(pos, i0).applyMatrix4(m); b.fromBufferAttribute(pos, i1).applyMatrix4(m); c.fromBufferAttribute(pos, i2).applyMatrix4(m)
    const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (cell / 2)))
    for (let u = 0; u <= steps; u++) for (let w = 0; w <= steps - u; w++) {
      const s1 = u / steps, s2 = w / steps
      put(v.copy(a).multiplyScalar(1 - s1 - s2).addScaledVector(b, s1).addScaledVector(c, s2))
    }
  }
  return [...boxes.values()].map((bx) => ({ x: (bx.min.x + bx.max.x) / 2, z: (bx.min.z + bx.max.z) / 2, r: Math.hypot(bx.max.x - bx.min.x, bx.max.z - bx.min.z) / 2, y0: bx.min.y, y1: bx.max.y }))
}

export class RoofCut extends PropCut {
  private cells: Cyl[][] = []
  private gates: Gate[][] = []
  private disc: { x: number; z: number; r: number }[] = []
  /** One nest model's roof pieces, faded together as one (a shelf gone with its inner shell's sides still standing
   *  would leave dark blades); `ground` its ground height (scene y). */
  addNest(pieces: RoofPiece[], ground: number) {
    const cells = pieces.flatMap((p) => p.cells), spans = pieces.flatMap((p) => p.spans)
    if (!cells.length || !spans.length) return
    const gates: Gate[] = []
    for (const c of cells) if (c.y0 - ground >= OVERHANG_M) { const r = c.r + ROOF_PAD_M; gates.push({ x0: c.x - r, z0: c.z - r, x1: c.x + r, z1: c.z + r }) }
    this.objs.push({ c: cells[0], spans })
    this.cells.push(cells)
    this.gates.push(gates)
    const over = cells.filter((c) => c.y0 - ground >= OVERHANG_M), use = over.length ? over : cells
    const x = use.reduce((a, c) => a + c.x, 0) / use.length, z = use.reduce((a, c) => a + c.z, 0) / use.length
    this.disc.push({ x, z, r: Math.max(...use.map((c) => Math.hypot(c.x - x, c.z - z) + c.r)) + LIFT_PAD_M })
    this.fades.add()
  }
  /** The lift (art 16) for the nest whose roof is most cut: its centre and radius (scene) and how far its roof is cut
   *  (0..1, so the lift fades in and out with the roof: no pop); null when no roof is cut. */
  lift(): { x: number; z: number; r: number; v: number } | null {
    let best = -1, v = 0
    for (let i = 0; i < this.objs.length; i++) if (this.fades.cut[i] > v) { v = this.fades.cut[i]; best = i }
    return best < 0 ? null : { ...this.disc[best], v: v / CUT_MAX }
  }
  get nestCount() { return this.objs.length }
  /** Your hero is in or under the nest `n` (scene x, z). */
  under(n: number, x: number, z: number, grow = 0) { return this.gates[n].some((g) => x >= g.x0 - grow && x <= g.x1 + grow && z >= g.z0 - grow && z <= g.z1 + grow) }
  protected aimAll(cam: P | null, focus: THREE.Vector3 | null) {
    for (let i = 0; i < this.objs.length; i++) {
      const held = this.fades.hidden(i) // hysteresis on the gate too (CUT_HOLD_M)
      const on = !!(cam && focus) && this.under(i, focus!.x, focus!.z, held ? CUT_HOLD_M : 0)
      const r = holdR(held)
      this.fades.aim(i, on && this.cells[i].some((c) => capsuleHits(c, focus!, cam!, r)))
    }
  }
}

/** The upright cylinder of a box (scene coordinates): its larger half-extent (a rock's outline is round, so the box's
 *  corners would overstate it and fade a rock that stands behind the hero). */
export function cylOfBox(b: THREE.Box3): Cyl {
  return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y }
}
export function cylOf(g: THREE.BufferGeometry): Cyl {
  g.computeBoundingBox()
  return cylOfBox(g.boundingBox!)
}
