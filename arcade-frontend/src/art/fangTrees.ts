// Of Fire and Fang trees: spruce, oak (autumn) and birch, code-built low-poly trunks and limbs with Poly Haven /
// ambientCG bark, and alpha-cut leaf/needle cards baked from ambientCG leaf atlases (brief section 3). Near LOD
// <= 1.5k triangles; far LOD = two crossed quads (4 triangles) carrying a render of the same tree baked at load, so
// colour and size match when the game swaps them at 60 m (cto R2). Instanced per kind (R1).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FAR_LOD_M, type TreeKind } from './fangLogic'
import { TexCache, cardNormals, foliageMaterial, photoMaterial } from './fangMaterials'
import { Fades, TREE_KEEP_M, capsuleHits, cutawayMaterial } from './fangCutaway'

function rand(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216 }
}

const UP = new THREE.Vector3(0, 1, 0)

/** A tapered limb from a to b (open cylinder), UVs in texture repeats of a `texM`-metre bark photo. */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number, texM: number, segs = 1): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length()
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, segs, true)
  g.translate(0, len / 2, 0)
  const uv = g.attributes.uv as THREE.BufferAttribute
  const around = Math.max(1, Math.round((2 * Math.PI * (r0 + r1) / 2) / texM * 2) / 2)
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, uv.getY(i) * len / texM)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()))
  g.translate(a.x, a.y, a.z)
  return g
}

/** Card normals point out from the crown's centre (a soft, rounded canopy light instead of flat card facets). */
function crownNormals(g: THREE.BufferGeometry, centre: THREE.Vector3, stretch = new THREE.Vector3(1, 1, 1), lift = 0.7) {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.set((p.getX(i) - centre.x) / stretch.x, (p.getY(i) - centre.y) / stretch.y, (p.getZ(i) - centre.z) / stretch.z).normalize()
    v.y += lift
    v.normalize()
    n.setXYZ(i, v.x, v.y, v.z)
  }
}

/** A leaf cluster: three cards through one point at random turns (volume from every side). */
function cluster(c: THREE.Vector3, size: number, r: () => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const yaw = r() * Math.PI
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(size, size)
    if (k === 2) g.rotateX(-Math.PI / 2 + (r() - 0.5) * 0.5) // the flat one
    else g.rotateY(yaw + k * Math.PI / 2)
    g.rotateZ((r() - 0.5) * 0.5)
    g.translate(c.x, c.y, c.z)
    out.push(g)
  }
  return out
}

/**
 * The shade proxy a crown must stay within (art brief 1.4c, cto SH2), in kit space for a tree `height` tall: spruce a
 * cone (base 0.20 h, apex 0.99 h, base radius 0.20 h + 0.35 m at 17 m), oak an ellipsoid (centre 0.70 h, radii 0.39 h
 * and 0.21 h). Same numbers as fang_maps' crown table (arcade fangCrowns.test.ts measures the kits against it).
 */
export function crownOvershoot(kind: 'spruce' | 'oak', height: number, x: number, y: number, z: number): number {
  if (kind === 'spruce') {
    const yb = 0.2 * height, rv = 0.79 * height, rh = 0.2 * height + 0.35 * (height / 17)
    const r = Math.hypot(x, z), t = (y - yb) / rv
    if (t < 0) return Math.max(yb - y, r - rh > 0 ? Math.hypot(yb - y, r - rh) : 0)
    if (t > 1) return Math.hypot(y - yb - rv, r)
    return Math.max(0, (r - rh * (1 - t)) * (rv / Math.hypot(rv, rh)))
  }
  const dy = y - 0.7 * height, rh = 0.39 * height, rv = 0.21 * height
  const k = Math.sqrt((x / rh) ** 2 + (z / rh) ** 2 + (dy / rv) ** 2)
  return k <= 1 ? 0 : Math.hypot(x, dy, z) * (1 - 1 / k)
}

/** Most a leaf card's centre may sit outside its proxy at scale 1 (0.4 m: still within 1.4c's 0.5 m at scale 1.2). */
export const CARD_SLACK = 0.4

/**
 * Pulls the leaf cards whose centre overshoots the proxy by more than CARD_SLACK in toward it (each card moved whole,
 * not reshaped), so the shade the game casts from the proxy matches the crown you see (1.4c). Cards are 4 vertices.
 */
function trimToProxy(leaves: THREE.BufferGeometry, kind: 'spruce' | 'oak', height: number) {
  const a = leaves.attributes.position
  const c = new THREE.Vector3(), q = new THREE.Vector3(), step = new THREE.Vector3(), start = new THREE.Vector3()
  for (let i = 0; i + 3 < a.count; i += 4) {
    c.set(0, 0, 0)
    for (let j = 0; j < 4; j++) c.add(q.fromBufferAttribute(a, i + j))
    c.multiplyScalar(0.25)
    start.copy(c)
    for (let n = 0; n < 40; n++) {
      const d = crownOvershoot(kind, height, c.x, c.y, c.z)
      if (d <= CARD_SLACK - 0.01) break
      if (kind === 'spruce') q.set(0, Math.min(Math.max(c.y, 0.2 * height + 0.5), 0.99 * height), 0)
      else q.set(0, 0.7 * height, 0)
      step.subVectors(q, c)
      if (step.lengthSq() < 1e-6) break
      c.addScaledVector(step.normalize(), Math.max(0.02, d - CARD_SLACK + 0.02))
    }
    step.subVectors(c, start)
    if (step.lengthSq() > 0) for (let j = 0; j < 4; j++) a.setXYZ(i + j, a.getX(i + j) + step.x, a.getY(i + j) + step.y, a.getZ(i + j) + step.z)
  }
  a.needsUpdate = true
}

export type TreeParts = { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry; height: number }

/** Spruce: straight tapering trunk, whorls of drooping needle branches, narrow dark cone (14-20 m). */
export function buildSpruce(seed: number, height: number): TreeParts {
  const r = rand(seed)
  const trunk = limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, height * 0.97, 0), height * 0.019, height * 0.002, 7, 2.0, 2)
  const cards: THREE.BufferGeometry[] = []
  const whorls = 17
  const base = height * 0.2
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1)
    const y = base + (height * 0.99 - base) * Math.pow(t, 0.95)
    const reach = height * 0.2 * Math.pow(1 - t, 0.9) + 0.35
    const count = Math.max(4, Math.round(8 - t * 4))
    const turn = r() * Math.PI * 2
    for (let b = 0; b < count; b++) {
      const a = turn + (b / count) * Math.PI * 2 + (r() - 0.5) * 0.35
      const len = reach * (0.85 + r() * 0.3)
      const droop = 0.12 + 0.3 * (1 - t) + r() * 0.08
      for (let k = 0; k < 2; k++) {
        const g = new THREE.PlaneGeometry(len, len * 0.5)
        g.translate(len / 2, 0, 0)
        if (k === 0) g.rotateX(-Math.PI / 2 + 0.2) // lying flat
        else g.rotateX(0.25) // standing on edge: the branch has depth from the side
        g.rotateZ(-droop)
        g.rotateY(a)
        g.translate(0, y, 0)
        cards.push(g)
      }
    }
  }
  const leaves = mergeGeometries(cards)!
  cards.forEach((g) => g.dispose())
  trimToProxy(leaves, 'spruce', height)
  crownNormals(leaves, new THREE.Vector3(0, height * 0.45, 0), new THREE.Vector3(1, 3, 1), 0.25)
  return { trunk, leaves, height }
}

/** Oak: a short thick trunk forking into spreading limbs, a broad rounded autumn crown (12-16 m). */
export function buildOak(seed: number, height: number): TreeParts {
  const r = rand(seed)
  const k = height / 14
  const fork = new THREE.Vector3((r() - 0.5) * 0.3, 4.0 * k, (r() - 0.5) * 0.3)
  const parts: THREE.BufferGeometry[] = [limb(new THREE.Vector3(0, -0.3, 0), fork, 0.5 * k, 0.36 * k, 9, 2.0, 2)]
  const centre = new THREE.Vector3(0, 9.0 * k, 0)
  const crown = new THREE.Vector3(5.4 * k, 3.8 * k, 5.4 * k)
  const tips: THREE.Vector3[] = []
  const n = 6
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.6
    const out = 0.55 + r() * 0.3
    const tip = new THREE.Vector3(Math.cos(a) * crown.x * out, centre.y + (r() - 0.3) * crown.y * 0.7, Math.sin(a) * crown.z * out)
    const mid = fork.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.8 * k, 0))
    parts.push(limb(fork, mid, 0.26 * k, 0.17 * k, 6, 2.0), limb(mid, tip, 0.17 * k, 0.05 * k, 5, 2.0))
    tips.push(tip, mid)
  }
  const cards: THREE.BufferGeometry[] = []
  for (let i = 0; i < 56; i++) {
    // points in the crown ellipsoid, mostly in its outer shell, more on top than underneath
    const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u)
    const d = 0.55 + 0.45 * Math.cbrt(r())
    const p = new THREE.Vector3(s * Math.cos(th) * crown.x * d, Math.max(-0.55, u) * crown.y * d, s * Math.sin(th) * crown.z * d).add(centre)
    cards.push(...cluster(p, (2.6 + r() * 0.9) * k, r))
  }
  const leaves = mergeGeometries(cards)!
  cards.forEach((g) => g.dispose())
  trimToProxy(leaves, 'oak', height)
  crownNormals(leaves, centre, crown)
  const trunk = mergeGeometries(parts)!
  parts.forEach((g) => g.dispose())
  return { trunk, leaves, height }
}

/** Birch: a slender white trunk, a little lean, thin rising limbs and a narrow airy crown of small leaves (10-14 m). */
export function buildBirch(seed: number, height: number): TreeParts {
  const r = rand(seed)
  const k = height / 12
  const lean = new THREE.Vector3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5)
  const a0 = new THREE.Vector3(0, -0.3, 0), a1 = new THREE.Vector3(0, 5.5 * k, 0).add(lean), a2 = new THREE.Vector3(0, height, 0).add(lean.clone().multiplyScalar(2.2))
  const parts: THREE.BufferGeometry[] = [limb(a0, a1, 0.17 * k, 0.12 * k, 8, 1.0, 2), limb(a1, a2, 0.12 * k, 0.02, 7, 1.0, 2)]
  const centre = new THREE.Vector3(0, 8.0 * k, 0).add(lean.clone().multiplyScalar(1.6))
  const crown = new THREE.Vector3(2.5 * k, 3.6 * k, 2.5 * k)
  for (let i = 0; i < 9; i++) {
    const t = 0.35 + 0.55 * (i / 8)
    const from = a0.clone().lerp(a2, t)
    const a = i * 2.4 + r()
    const to = from.clone().add(new THREE.Vector3(Math.cos(a) * crown.x * 0.8, 1.6 * k + r() * k, Math.sin(a) * crown.z * 0.8))
    parts.push(limb(from, to, 0.05 * k, 0.015, 4, 1.0))
  }
  const cards: THREE.BufferGeometry[] = []
  for (let i = 0; i < 44; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u)
    const d = 0.5 + 0.5 * Math.cbrt(r())
    const p = new THREE.Vector3(s * Math.cos(th) * crown.x * d, u * crown.y * d, s * Math.sin(th) * crown.z * d).add(centre)
    cards.push(...cluster(p, (1.7 + r() * 0.6) * k, r))
  }
  const leaves = mergeGeometries(cards)!
  cards.forEach((g) => g.dispose())
  crownNormals(leaves, centre, crown)
  const trunk = mergeGeometries(parts)!
  parts.forEach((g) => g.dispose())
  return { trunk, leaves, height }
}

export const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3

export type TreeKit = {
  kind: TreeKind
  parts: TreeParts
  bark: THREE.Material; foliage: THREE.Material
  far: THREE.BufferGeometry; farMat: THREE.MeshStandardMaterial; farTarget: THREE.WebGLRenderTarget
}

/**
 * Renders a near tree from the side into a texture (albedo: lit by an even white light of intensity pi, no tone
 * mapping) and builds the far LOD: two crossed quads of the tree's size wearing it. Lit in the scene like the crown.
 */
function bakeFar(renderer: THREE.WebGLRenderer, parts: TreeParts, bark: THREE.Material, foliage: THREE.Material, clear: string): { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; target: THREE.WebGLRenderTarget } {
  const scene = new THREE.Scene()
  scene.add(new THREE.AmbientLight('#ffffff', Math.PI))
  const t = new THREE.Mesh(parts.trunk, bark), l = new THREE.Mesh(parts.leaves, foliage)
  scene.add(t, l)
  const box = new THREE.Box3().setFromObject(l).union(new THREE.Box3().setFromObject(t))
  box.min.y = 0
  const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 1.02, h = box.max.y * 1.01
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -50, 50)
  cam.position.set(0, 0, 10)
  cam.lookAt(0, 0, 0)
  const target = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  const old = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() }
  renderer.setRenderTarget(target)
  renderer.setClearColor(clear, 0)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.setRenderTarget(old.target)
  renderer.setClearColor(old.color, old.alpha)
  const geo = farQuads(w, h)
  const mat = cardNormals(new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }))
  return { geo, mat, target }
}

/** The far LOD's shape: two crossed quads `w` wide, `h` tall, standing on y = 0 (4 triangles), normals up. */
export function farQuads(w: number, h: number): THREE.BufferGeometry {
  const quads = [0, Math.PI / 2].map((a) => {
    const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY(a)
    const n = g.attributes.normal as THREE.BufferAttribute
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
    return g
  })
  const geo = mergeGeometries(quads)!
  quads.forEach((g) => g.dispose())
  return geo
}

export function treeKits(renderer: THREE.WebGLRenderer, tex: TexCache): { kits: Record<TreeKind, TreeKit>; baked: Promise<void>; dispose(): void } {
  const pineBark = photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg')
  const oakBark = photoMaterial(tex, 'oak_bark_diff.jpg', 'oak_bark_nor.jpg')
  const birchBark = photoMaterial(tex, 'birch_bark_diff.jpg', null, { roughness: 0.8 })
  const spruceLeaf = foliageMaterial(tex, 'spruce_branch.png', '#d6dccf')
  const oakLeaf = foliageMaterial(tex, 'oak_leaves.png')
  const birchLeaf = foliageMaterial(tex, 'birch_leaves.png')
  const kit = (kind: TreeKind, parts: TreeParts, bark: THREE.Material, foliage: THREE.Material): TreeKit => ({
    kind, parts, bark, foliage, far: new THREE.BufferGeometry(), farMat: new THREE.MeshStandardMaterial(), farTarget: new THREE.WebGLRenderTarget(1, 1),
  })
  const kits: Record<TreeKind, TreeKit> = {
    spruce: kit('spruce', buildSpruce(7, 17), pineBark, spruceLeaf),
    oak: kit('oak', buildOak(11, 14), oakBark, oakLeaf),
    birch: kit('birch', buildBirch(5, 12), birchBark, birchLeaf),
  }
  const clears: Record<TreeKind, string> = { spruce: '#202a1e', oak: '#4a3520', birch: '#6a5a2a' }
  // the far versions are baked once the photo textures have arrived (an unloaded texture would bake black); build
  // forests after `baked`
  let gone = false
  const baked = tex.ready().then(() => {
    if (gone) return
    for (const k of Object.values(kits)) {
      k.farTarget.dispose(); k.far.dispose(); k.farMat.dispose()
      const b = bakeFar(renderer, k.parts, k.bark, k.foliage, clears[k.kind])
      k.far = b.geo; k.farMat = b.mat; k.farTarget = b.target
    }
  })
  return {
    kits, baked,
    dispose() {
      gone = true
      for (const k of Object.values(kits)) { k.parts.trunk.dispose(); k.parts.leaves.dispose(); k.far.dispose(); k.farMat.dispose(); k.farTarget.dispose() }
      for (const m of [pineBark, oakBark, birchBark, spruceLeaf, oakLeaf, birchLeaf]) m.dispose()
    },
  }
}

/** A crown as a vertical cylinder in the tree's own units (x scale): centre offset, radius, bottom and top. */
export type Crown = { x: number; z: number; r: number; y0: number; y1: number }
const CUT_MOVE_M = 0.75 // the hero moved this far: recheck the cut at once (not at the 200 ms LOD tick)
export function crownOf(leaves: THREE.BufferGeometry): Crown {
  leaves.computeBoundingBox()
  const b = leaves.boundingBox!
  return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y }
}
/** The tree at `t` reaches into the capsule from your hero's feet (`focus`) toward `cam` (art 13.10): the part that
 *  would fade (TREE_KEEP_M up to the crown's top, as wide as the crown; rotation ignored: it is round) is tested. */
export function crownHides(c: Crown, t: TreeSpot, focus: THREE.Vector3, cam: THREE.Vector3): boolean {
  const cyl = { x: t.x + c.x * t.scale, z: t.z + c.z * t.scale, r: c.r * t.scale, y0: t.y + TREE_KEEP_M, y1: t.y + c.y1 * t.scale }
  return cyl.y1 > cyl.y0 && capsuleHits(cyl, focus, cam)
}

export type TreeSpot = { kind: TreeKind; x: number; y: number; z: number; scale: number; rot: number; far?: boolean }

type TreeSet = {
  kind: TreeKind; trunk: THREE.InstancedMesh; leaves: THREE.InstancedMesh; far: THREE.InstancedMesh; spots: TreeSpot[]; crown: Crown
  fades: Fades; slot: Int32Array; cutT: THREE.InstancedBufferAttribute; cutL: THREE.InstancedBufferAttribute
}

/**
 * A stand of trees, instanced per kind: near trunk + near leaves + far quads. `update(camera)` moves each tree to the
 * near or far set by its distance (FAR_LOD_M); spots marked `far` always show the far version (side-by-side views).
 * With `focus` (your hero) the near trees in the canopy-cut capsule fade above TREE_KEEP_M (fangCutaway).
 */
export class Forest {
  readonly group = new THREE.Group()
  private sets: TreeSet[] = []
  private next = 0
  private last = 0
  private lastFocus = new THREE.Vector3(Infinity, 0, 0)
  /** Trees being cut away (faded or fading out) this frame (verifier 5-local #6, art 13.10), for tests. */
  cut = 0

  constructor(kits: Record<TreeKind, TreeKit>, spots: TreeSpot[]) {
    for (const kind of ['spruce', 'oak', 'birch'] as TreeKind[]) {
      const mine = spots.filter((s) => s.kind === kind)
      if (!mine.length) continue
      const k = kits[kind]
      // own geometry copies: each carries this forest's per-instance cut
      const cutT = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
      const cutL = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
      const tg = k.parts.trunk.clone(), lg = k.parts.leaves.clone()
      tg.setAttribute('aCut', cutT); lg.setAttribute('aCut', cutL)
      const trunk = new THREE.InstancedMesh(tg, cutawayMaterial(k.bark), mine.length)
      const leaves = new THREE.InstancedMesh(lg, cutawayMaterial(k.foliage), mine.length)
      const far = new THREE.InstancedMesh(k.far, k.farMat, mine.length)
      for (const m of [trunk, leaves, far]) { m.castShadow = true; m.receiveShadow = m !== far; m.frustumCulled = false; this.group.add(m) }
      // (the far version's crossed quads would shadow themselves black: its baked crown already carries the shade)
      const fades = new Fades()
      mine.forEach(() => fades.add())
      this.sets.push({ kind, trunk, leaves, far, spots: mine, crown: crownOf(k.parts.leaves), fades, slot: new Int32Array(mine.length).fill(-1), cutT, cutL })
    }
    this.update(null, null, true)
  }

  /** Near / far by the camera's distance; with `focus` (your hero, scene coords) the trees whose upper part stands in
   *  the capsule toward the camera fade there (the trunk stays), so trees never hide you. Call every frame: the
   *  capsule and LOD are retested every 200 ms (or at once when the hero moved 0.75 m), the fades step every frame.
   *  Only the drawn trees change: the shadows come from the crown proxies (fangCrowns, SH7), so the shade stays true. */
  update(camera: THREE.Camera | null, focus: THREE.Vector3 | null = null, force = false, now = performance.now()) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0
    this.last = now
    const moved = !!focus && focus.distanceToSquared(this.lastFocus) > CUT_MOVE_M * CUT_MOVE_M
    if (force || moved || now >= this.next) this.relayout(camera, focus, now)
    for (const set of this.sets) {
      let any = false
      set.fades.step(dt, (i, v) => { const n = set.slot[i]; if (n >= 0) { set.cutT.setX(n, v); set.cutL.setX(n, v); any = true } })
      if (any) { set.cutT.needsUpdate = true; set.cutL.needsUpdate = true }
    }
  }

  private relayout(camera: THREE.Camera | null, focus: THREE.Vector3 | null, now: number) {
    this.next = now + 200
    if (focus) this.lastFocus.copy(focus)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    const cam = camera?.position
    this.cut = 0
    for (const set of this.sets) {
      let n = 0, f = 0
      set.spots.forEach((t, i) => {
        q.setFromAxisAngle(UP, t.rot)
        m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.scale))
        const isFar = t.far || (cam ? Math.hypot(cam.x - t.x, cam.z - t.z) > FAR_LOD_M : false)
        // far trees stand beyond the camera's reach (FAR_LOD_M from it): never between it and the hero
        set.fades.aim(i, !isFar && !!(cam && focus) && crownHides(set.crown, t, focus!, cam!))
        if (set.fades.hidden(i)) this.cut++
        if (isFar) { set.far.setMatrixAt(f++, m); set.slot[i] = -1 }
        else { set.slot[i] = n; set.cutT.setX(n, set.fades.cut[i]); set.cutL.setX(n, set.fades.cut[i]); set.trunk.setMatrixAt(n, m); set.leaves.setMatrixAt(n++, m) }
      })
      set.trunk.count = n
      set.leaves.count = n
      set.far.count = f
      for (const im of [set.trunk, set.leaves, set.far]) im.instanceMatrix.needsUpdate = true
      set.cutT.needsUpdate = true; set.cutL.needsUpdate = true
    }
  }

  dispose() {
    this.group.removeFromParent()
    this.sets.forEach((s) => { [s.trunk, s.leaves, s.far].forEach((m) => m.dispose()); s.trunk.geometry.dispose(); s.leaves.geometry.dispose() })
  }
}
