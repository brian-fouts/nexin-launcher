// Of Fire and Fang trees: spruce, oak (autumn) and birch, code-built low-poly trunks and limbs with Poly Haven /
// ambientCG bark, and alpha-cut leaf/needle cards baked from ambientCG leaf atlases (brief section 3). Near LOD
// <= 1.5k triangles; far LOD = two crossed quads (4 triangles) carrying a render of the same tree baked at load, so
// colour and size match when the game swaps them at 60 m (cto R2). Instanced per kind (R1).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FAR_LOD_M, type TreeKind } from './fangLogic'
import { TexCache, cardNormals, foliageMaterial, photoMaterial } from './fangMaterials'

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

export type TreeSpot = { kind: TreeKind; x: number; y: number; z: number; scale: number; rot: number; far?: boolean }

/**
 * A stand of trees, instanced per kind: near trunk + near leaves + far quads. `update(camera)` moves each tree to the
 * near or far set by its distance (FAR_LOD_M); spots marked `far` always show the far version (side-by-side views).
 */
export class Forest {
  readonly group = new THREE.Group()
  private sets: { kind: TreeKind; trunk: THREE.InstancedMesh; leaves: THREE.InstancedMesh; far: THREE.InstancedMesh; spots: TreeSpot[] }[] = []
  private next = 0

  constructor(kits: Record<TreeKind, TreeKit>, spots: TreeSpot[]) {
    for (const kind of ['spruce', 'oak', 'birch'] as TreeKind[]) {
      const mine = spots.filter((s) => s.kind === kind)
      if (!mine.length) continue
      const k = kits[kind]
      const trunk = new THREE.InstancedMesh(k.parts.trunk, k.bark, mine.length)
      const leaves = new THREE.InstancedMesh(k.parts.leaves, k.foliage, mine.length)
      const far = new THREE.InstancedMesh(k.far, k.farMat, mine.length)
      for (const m of [trunk, leaves, far]) { m.castShadow = true; m.receiveShadow = m !== far; m.frustumCulled = false; this.group.add(m) }
      // (the far version's crossed quads would shadow themselves black: its baked crown already carries the shade)
      this.sets.push({ kind, trunk, leaves, far, spots: mine })
    }
    this.update(null, true)
  }

  update(camera: THREE.Camera | null, force = false) {
    const now = performance.now()
    if (!force && now < this.next) return
    this.next = now + 200
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    const cam = camera?.position
    for (const set of this.sets) {
      let n = 0, f = 0
      for (const t of set.spots) {
        q.setFromAxisAngle(UP, t.rot)
        m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.scale))
        const isFar = t.far || (cam ? Math.hypot(cam.x - t.x, cam.z - t.z) > FAR_LOD_M : false)
        if (isFar) set.far.setMatrixAt(f++, m)
        else { set.trunk.setMatrixAt(n, m); set.leaves.setMatrixAt(n, m); n++ }
      }
      set.trunk.count = set.leaves.count = n
      set.far.count = f
      for (const im of [set.trunk, set.leaves, set.far]) im.instanceMatrix.needsUpdate = true
    }
  }

  dispose() { this.group.removeFromParent(); this.sets.forEach((s) => [s.trunk, s.leaves, s.far].forEach((m) => m.dispose())) }
}
