// Of Fire and Fang canopy cut (art brief 13.10): whatever stands between the camera and your own hero fades out so the
// hero is always readable. The test volume is a capsule: the hero's feet to 0.5 m above the head, swept toward the
// camera, 1.5 m thick. A tree fades only its own pieces (a leaf cluster, a needle branch, a limb) whose bounds reach
// into the capsule, above 2.2 m (the trunk below stays), so the hole is a window round the hero, not the whole stand;
// a rock, ruin or prop over 2 m tall fades whole. The fade runs 0.25 s both ways and is dithered (a 4x4 Bayer screen
// door) only while it runs: at rest a cut piece is fully gone (round 2: no dot grid left on screen). Only drawn meshes
// fade: none of them casts (the hidden proxies do, SH7 / FM5), so the shade on the ground never changes.
import * as THREE from 'three'

export const CUT_R_M = 0.75 // capsule radius (1.5 m thick)
export const CUT_TOP_M = 2.4 // feet to 0.5 m above the head (heroes and vampires stand about 1.9 m)
export const TREE_KEEP_M = 2.2 // a cut tree keeps what is below this (its trunk)
export const PROP_MIN_M = 2 // props shorter than this never hide the hero and never fade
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
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    if (texU) shader.uniforms.fangCutTex = texU
    const head = texU
      ? 'attribute float aPiece;\nattribute float aTreeRow;\nuniform highp sampler2D fangCutTex;\n'
      : 'attribute float aCut;\n'
    const read = texU ? 'texelFetch(fangCutTex, ivec2(int(aPiece + 0.5), int(aTreeRow + 0.5)), 0).r' : 'aCut'
    shader.vertexShader = head + 'varying float vFangCut;\nvarying float vFangCutY;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vFangCut = ${read};
#ifdef USE_INSTANCING
  vFangCutY = (instanceMatrix * vec4(transformed, 1.0)).y - instanceMatrix[3].y;
#else
  vFangCutY = 1000.0;
#endif`)
    shader.fragmentShader = 'varying float vFangCut;\nvarying float vFangCutY;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  {
    float fangKeep = 1.0 - vFangCut * step(${TREE_KEEP_M.toFixed(2)}, vFangCutY);
    if (fangKeep < 0.004) discard;
    if (fangKeep < 0.996) {
      const float fangBayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
      int fangI = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
      if ((fangBayer[fangI] + 0.5) / 16.0 >= fangKeep) discard;
    }
  }`)
  }
  m.customProgramCacheKey = () => key() + (texU ? '|fang-cut-tree' : '|fang-cut')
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
  private objs: { c: Cyl; spans: Span[] }[] = []
  private fades = new Fades()
  private next = 0
  private last = 0
  private lastFocus = new THREE.Vector3(Infinity, 0, 0)
  get count() { return this.objs.length }
  /** How many props are faded (or fading) out right now. */
  get cut() { let n = 0; for (let i = 0; i < this.objs.length; i++) if (this.fades.hidden(i)) n++; return n }
  add(c: Cyl, spans: Span[]) { if (c.y1 - c.y0 > PROP_MIN_M && spans.length) { this.objs.push({ c, spans }); this.fades.add() } }
  /** Registers the parts of `list` (merged into `merged`, in that order) that have a cylinder. */
  addMerged(list: THREE.BufferGeometry[], merged: THREE.BufferGeometry, cyls: (Cyl | null)[]) {
    const a = cutAttribute(merged)
    let at = 0
    list.forEach((g, i) => { const n = g.attributes.position.count, c = cyls[i]; if (c) this.add(c, [{ a, start: at, count: n }]); at += n })
  }
  update(cam: P | null, focus: THREE.Vector3 | null, now = performance.now()) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0
    this.last = now
    const moved = !!focus && focus.distanceToSquared(this.lastFocus) > CUT_MOVE_M * CUT_MOVE_M
    if (moved || now >= this.next) {
      this.next = now + 200
      if (focus) this.lastFocus.copy(focus)
      this.objs.forEach((o, i) => this.fades.aim(i, !!(cam && focus) && capsuleHits(o.c, focus!, cam!)))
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
