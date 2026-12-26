// Of Fire and Fang trees: spruce, oak (autumn) and birch, code-built low-poly trunks and limbs with Poly Haven /
// ambientCG bark, and alpha-cut leaf/needle cards baked from ambientCG leaf atlases (brief section 3). Near LOD
// <= 1.5k triangles; far LOD = two crossed quads (4 triangles) carrying a render of the same tree baked at load, so
// colour and size match when the game swaps them at 60 m (cto R2). Instanced per kind (R1).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FAR_LOD_M, type TreeKind } from './fangLogic'
import { TexCache, cardNormals, foliageMaterial, photoMaterial } from './fangMaterials'
import { CUT_HOLD_M, CUT_R_M, Fades, TREE_KEEP_M, TREE_PIECES, capsuleHits, cutawayMaterial, holdR, type Cyl } from './fangCutaway'

function rand(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216 }
}

const UP = new THREE.Vector3(0, 1, 0)

/** Tags every vertex of `g` as piece `id`: the canopy cut fades a tree piece by piece (a leaf cluster, a needle
 *  branch, a limb), so only what is really in the way opens up (art 13.10 round 2). */
function piece<G extends THREE.BufferGeometry>(g: G, id: number): G {
  g.setAttribute('aPiece', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1))
  return g
}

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
  let branch = 0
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
        cards.push(piece(g, branch))
      }
      branch++
    }
  }
  piece(trunk, branch)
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
    cards.push(...cluster(p, (2.6 + r() * 0.9) * k, r).map((g) => piece(g, i)))
  }
  parts.forEach((g, j) => piece(g, 56 + j))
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
    cards.push(...cluster(p, (1.7 + r() * 0.6) * k, r).map((g) => piece(g, i)))
  }
  parts.forEach((g, j) => piece(g, 44 + j))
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

/** A piece's box in the tree's own units (x scale): centre, half extents across, bottom and top. */
export type Piece = { x: number; z: number; hx: number; hz: number; y0: number; y1: number }
const CUT_MOVE_M = 0.75 // the hero moved this far: recheck the cut at once (not at the 200 ms LOD tick)

/** Every piece's box (by its `aPiece` id, over leaves and trunk); ids run 0 .. n - 1 and n <= TREE_PIECES. */
export function treePieces(parts: Pick<TreeParts, 'trunk' | 'leaves'>): Piece[] {
  const boxes: THREE.Box3[] = []
  for (const g of [parts.leaves, parts.trunk]) {
    const p = g.attributes.position, id = g.getAttribute('aPiece')
    if (!id) throw new Error('tree geometry without aPiece')
    for (let i = 0; i < p.count; i++) (boxes[id.getX(i)] ??= new THREE.Box3()).expandByPoint(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)))
  }
  if (boxes.length > TREE_PIECES) throw new Error(`tree has ${boxes.length} pieces, at most ${TREE_PIECES}`)
  return Array.from(boxes, (b) => b ? { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, hx: (b.max.x - b.min.x) / 2, hz: (b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y } : { x: 0, z: 0, hx: 0, hz: 0, y0: 0, y1: -1 })
}

/** The upright cylinder (scene coordinates) round piece `p` of the tree at `t`, from TREE_KEEP_M up (what can fade),
 *  or null when it is all below that. Its radius is the box's half diagonal: the tree turns, so no corner is lost. */
export function pieceCyl(p: Piece, t: TreeSpot): Cyl | null {
  const y0 = Math.max(t.y + TREE_KEEP_M, t.y + p.y0 * t.scale), y1 = t.y + p.y1 * t.scale
  if (y1 <= y0) return null
  const c = Math.cos(t.rot), s = Math.sin(t.rot)
  return { x: t.x + (p.x * c + p.z * s) * t.scale, z: t.z + (-p.x * s + p.z * c) * t.scale, r: Math.hypot(p.hx, p.hz) * t.scale, y0, y1 }
}

/** One cylinder round all of a kit's pieces (tree axis, kit units): the broad phase before the per-piece test. */
export function hullOf(pieces: Piece[]): Piece {
  let r = 0, y0 = Infinity, y1 = -Infinity
  for (const p of pieces) { if (p.y1 < p.y0) continue; r = Math.max(r, Math.hypot(p.x, p.z) + Math.hypot(p.hx, p.hz)); y0 = Math.min(y0, p.y0); y1 = Math.max(y1, p.y1) }
  return { x: 0, z: 0, hx: r / Math.SQRT2, hz: r / Math.SQRT2, y0, y1 }
}

export type TreeSpot = { kind: TreeKind; x: number; y: number; z: number; scale: number; rot: number; far?: boolean }

/** cto FB1: full (near) trees only inside the camera's view and within NEAR_M of it; the far quads only in the view;
 *  a tree whose trunk and crown (treeShape) stay outside the view + VIEW_PAD_M is not drawn at all. NEAR_M stays FAR_LOD_M: at 35 m the
 *  trees at the top of the game's view turned into their far quads (a bright unshaded birch trunk on the bench's
 *  screenshot), and the view test alone brings the bench camera's trees to ~22k triangles (budget 60k). */
export const NEAR_M = FAR_LOD_M
export const VIEW_PAD_M = 1.5 // a walk between two relayouts is at most CUT_MOVE_M
/** Where the drawn trees cast themselves (the Terrain page; in the game crown proxies do, all of them, whatever is in
 *  view): this far round the view, so no shadow goes with a tree just out of the picture. */
export const VIEW_PAD_CAST_M = 12
const FRUSTUM = new THREE.Frustum(), VIEW_PM = new THREE.Matrix4()

/** The camera's view volume, or null for a stand-in without projection (tests, a camera-less relayout). */
export function viewOf(camera: THREE.Camera | null, out = FRUSTUM): THREE.Frustum | null {
  if (!camera || !(camera as THREE.PerspectiveCamera).isCamera) return null
  camera.updateMatrixWorld()
  return out.setFromProjectionMatrix(VIEW_PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
}

/** Heights a tree is cut into for the view test. */
export const SHAPE_SLICES = 8
/** A kit's trunk and crown for the view test: slices up the trunk (kit units), each as wide as the widest part of the
 *  tree at that height, as [bottom, top, radius] in a row. */
export function treeShape(parts: Pick<TreeParts, 'trunk' | 'leaves'>): Float32Array {
  let lo = Infinity, hi = -Infinity
  const geos = [parts.trunk, parts.leaves]
  for (const g of geos) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)) } }
  const h = (hi - lo) / SHAPE_SLICES || 1, out = new Float32Array(SHAPE_SLICES * 3)
  for (let k = 0; k < SHAPE_SLICES; k++) { out[k * 3] = lo + k * h; out[k * 3 + 1] = lo + (k + 1) * h }
  for (const g of geos) {
    const p = g.attributes.position, n = g.index ? g.index.count : p.count
    for (let i = 0; i < n; i += 3) { // a triangle widens every slice it passes through, by its widest corner
      let r = 0, y0 = Infinity, y1 = -Infinity
      for (let j = 0; j < 3; j++) { const v = g.index ? g.index.getX(i + j) : i + j, y = p.getY(v); r = Math.max(r, Math.hypot(p.getX(v), p.getZ(v))); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
      const a = Math.max(0, Math.floor((y0 - lo) / h)), b = Math.min(SHAPE_SLICES - 1, Math.floor((y1 - lo) / h))
      for (let k = a; k <= b; k++) out[k * 3 + 2] = Math.max(out[k * 3 + 2], r)
    }
  }
  return out
}

/** Does any slice of a tree of `shape` at spot `t` reach into `view` + `pad` m? (Each slice is an upright drum, so
 *  how the tree is turned doesn't matter.) No allocation. */
export function treeInView(view: THREE.Frustum, shape: Float32Array, t: TreeSpot, pad = VIEW_PAD_M): boolean {
  for (let k = 0; k < shape.length; k += 3) {
    const y = t.y + (shape[k] + shape[k + 1]) / 2 * t.scale, hh = (shape[k + 1] - shape[k]) / 2 * t.scale, r = shape[k + 2] * t.scale
    let i = 0
    for (; i < 6; i++) {
      const { normal: n, constant } = view.planes[i]
      if (n.x * t.x + n.y * y + n.z * t.z + constant + Math.abs(n.y) * hh + Math.sqrt(n.x * n.x + n.z * n.z) * r < -pad) break
    }
    if (i === 6) return true
  }
  return false
}

type TreeSet = {
  shape: Float32Array
  kind: TreeKind; trunk: THREE.InstancedMesh; leaves: THREE.InstancedMesh; far: THREE.InstancedMesh; spots: TreeSpot[]
  pieces: Piece[]; hull: Piece; fades: Fades; data: Uint8Array; tex: THREE.DataTexture; row: THREE.InstancedBufferAttribute
  active: Set<number>; mats: THREE.Material[]
}

/**
 * A stand of trees, instanced per kind: near trunk + near leaves + far quads. `update(camera)` moves each tree to the
 * near or far set by its distance (`nearM`) and hides those outside its view (cto FB1); spots marked `far` always
 * show the far version (side-by-side views).
 * With `focus` (your hero) the near trees' pieces in the canopy-cut capsule fade above TREE_KEEP_M (fangCutaway).
 * The cut lives in one R8 texture per kind, a row per tree and a texel per piece (`cutOf` reads it back).
 */
export class Forest {
  readonly group = new THREE.Group()
  private sets: TreeSet[] = []
  private next = 0
  private last = 0
  private lastFocus = new THREE.Vector3(Infinity, 0, 0)
  /** Trees with a piece cut away (faded or fading out) this frame (verifier 5-local #6, art 13.10), for tests. */
  cut = 0
  /** Pieces cut away (faded or fading out) this frame, for tests. */
  piecesCut = 0

  /** `nearM`: full trees within this of the camera (the game: NEAR_M; the Terrain page's free camera: FAR_LOD_M). */
  constructor(kits: Record<TreeKind, TreeKit>, spots: TreeSpot[], private readonly nearM = FAR_LOD_M) {
    for (const kind of ['spruce', 'oak', 'birch'] as TreeKind[]) {
      const mine = spots.filter((s) => s.kind === kind)
      if (!mine.length) continue
      const k = kits[kind]
      const pieces = treePieces(k.parts)
      const data = new Uint8Array(TREE_PIECES * mine.length)
      const tex = new THREE.DataTexture(data, TREE_PIECES, mine.length, THREE.RedFormat, THREE.UnsignedByteType)
      tex.needsUpdate = true
      // own geometry copies (each instance carries its tree's row) and own materials (each reads this forest's cut)
      const row = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
      const tg = k.parts.trunk.clone(), lg = k.parts.leaves.clone()
      tg.setAttribute('aTreeRow', row); lg.setAttribute('aTreeRow', row)
      const own = (m: THREE.Material) => {
        const c = m.clone()
        c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey
        delete c.userData.fangCut
        return cutawayMaterial(c, { tex })
      }
      const mats = [own(k.bark), own(k.foliage)]
      const trunk = new THREE.InstancedMesh(tg, mats[0], mine.length)
      const leaves = new THREE.InstancedMesh(lg, mats[1], mine.length)
      const far = new THREE.InstancedMesh(k.far, k.farMat, mine.length)
      for (const m of [trunk, leaves, far]) { m.castShadow = true; m.receiveShadow = m !== far; m.frustumCulled = false; this.group.add(m) }
      // (the far version's crossed quads would shadow themselves black: its baked crown already carries the shade)
      this.sets.push({ shape: treeShape(k.parts), kind, trunk, leaves, far, spots: mine, pieces, hull: hullOf(pieces), fades: new Fades(TREE_PIECES * mine.length), data, tex, row, active: new Set(), mats })
    }
    this.relayout(null, null, 0) // not update(): its clock starts at the first frame (a fade never jumps a step)
  }

  /** The cut (0 solid .. 1 gone) of every piece of the `n`-th spot of `kind` (tests). */
  cutOf(kind: TreeKind, n: number): number[] {
    const set = this.sets.find((s) => s.kind === kind)!
    return Array.from(set.data.subarray(n * TREE_PIECES, n * TREE_PIECES + set.pieces.length), (v) => v / 255)
  }

  /** Near / far by the camera's distance; with `focus` (your hero, scene coords) the pieces of the near trees that
   *  reach into the capsule toward the camera fade (the trunk below 2.2 m stays), so trees never hide you. Call every
   *  frame: the capsule and LOD are retested every 200 ms (or at once when the hero moved 0.75 m), the fades step
   *  every frame. Only the drawn trees change: the shadows come from the crown proxies (fangCrowns, SH7). */
  update(camera: THREE.Camera | null, focus: THREE.Vector3 | null = null, force = false, now = performance.now()) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0
    this.last = now
    const moved = !!focus && focus.distanceToSquared(this.lastFocus) > CUT_MOVE_M * CUT_MOVE_M
    if (force || moved || now >= this.next) this.relayout(camera, focus, now)
    for (const set of this.sets) {
      let any = false
      set.fades.step(dt, (i, v) => { set.data[i] = Math.round(v * 255); any = true })
      if (any) set.tex.needsUpdate = true
    }
  }

  private relayout(camera: THREE.Camera | null, focus: THREE.Vector3 | null, now: number) {
    this.next = now + 200
    if (focus) this.lastFocus.copy(focus)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    const cam = camera?.position
    const view = viewOf(camera) // FB1: what is outside the camera's view is not drawn
    this.cut = 0
    this.piecesCut = 0
    for (const set of this.sets) {
      let n = 0, f = 0
      set.spots.forEach((t, i) => {
        q.setFromAxisAngle(UP, t.rot)
        m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.scale))
        const seen = !view || treeInView(view, set.shape, t, set.trunk.castShadow ? VIEW_PAD_CAST_M : VIEW_PAD_M)
        const isFar = t.far || (cam ? Math.hypot(cam.x - t.x, cam.z - t.z) > this.nearM : false)
        // far trees stand beyond the camera's reach (nearM from it, more than the hero's distance): never between them
        const hull = !isFar && cam && focus ? pieceCyl(set.hull, t) : null
        const near = !!hull && capsuleHits(hull, focus!, cam!, CUT_R_M + CUT_HOLD_M) // grown: a held piece is retested
        if (near || set.active.has(i)) {
          let hid = 0, still = true
          set.pieces.forEach((pc, j) => {
            const c = near ? pieceCyl(pc, t) : null
            const k = i * TREE_PIECES + j
            set.fades.aim(k, !!c && capsuleHits(c, focus!, cam!, holdR(set.fades.hidden(k)))) // hysteresis: no dither left at rest
            if (set.fades.hidden(k)) hid++
            if (!set.fades.solid(k)) still = false
          })
          if (hid) { this.cut++; this.piecesCut += hid }
          if (still) set.active.delete(i); else set.active.add(i)
        }
        if (!seen) return // FB1: not drawn (a fade under way still steps above; the pieces keep their state)
        if (isFar) set.far.setMatrixAt(f++, m)
        else { set.row.setX(n, i); set.trunk.setMatrixAt(n, m); set.leaves.setMatrixAt(n++, m) }
      })
      set.trunk.count = n
      set.leaves.count = n
      set.far.count = f
      for (const im of [set.trunk, set.leaves, set.far]) im.instanceMatrix.needsUpdate = true
      set.row.needsUpdate = true
    }
  }

  dispose() {
    this.group.removeFromParent()
    this.sets.forEach((s) => {
      [s.trunk, s.leaves, s.far].forEach((m) => m.dispose()); s.trunk.geometry.dispose(); s.leaves.geometry.dispose()
      s.tex.dispose(); s.mats.forEach((m) => m.dispose())
    })
  }
}
