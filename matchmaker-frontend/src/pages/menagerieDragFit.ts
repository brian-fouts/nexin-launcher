// Of Fire and Fang step 6 review, round 2: the let-go and the grab cross-faded two see-through bodies (a ghost double,
// and dark leg pieces floating in the air from the transparent sort). Now one opaque body blends its pose: the lying
// (skinned) body's skeleton is fitted once, at load, to the dragged pose (the art's static mesh, A2: origin at the
// grip, +X toward the feet), so the skinned body can take the dragged pose's place and shape and its bones blend from
// there to lying and back. Rigid-chain ICP: every vertex rides its dominant bone; the hips fit as a rigid body, then
// each bone turns about its joint, parents first, onto the nearest points of the dragged mesh's surface.
import * as THREE from 'three'

/** The skeleton in the dragged pose: per fitted bone its local rotation, and the hips' world matrix in the dragged
 *  pose's own frame (dragBody local: the grip at the origin). */
export interface DragFit {
  bones: THREE.Object3D[] // [0] = the hips, then parents before children
  q: THREE.Quaternion[] // the dragged local rotation of bones[i]
  hips: THREE.Matrix4 // the hips' world in the dragged frame (with its scale)
  /** RMS distance of the skinned surface to the dragged surface (m), and the share of it within 5 cm */
  rms: number
  within: number
  /** RMS of the closest CORE_SHARE of it (m): how well the skeleton sits, whatever the two meshes don't share (the
   *  real dragged bake lacks the lying body's front bulge: 20 cm off on a quarter of the trunk, the bones still right) */
  core: number
  /** per fitted bone: its own vertices' RMS (m): the review harness */
  perBone: Record<string, number>
}

/** The bones worth fitting: the trunk, head and limbs (fingers and toes ride their hand / foot). */
const FIT = /(Hips|Spine\d?|Neck|Head|Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot)$/
/** A fit whose core is worse than this (m) is not used: the swap is then one frame, opaque (never a ghost). */
export const FIT_MAX_CORE = 0.03
export const CORE_SHARE = 0.7
/** a flat first guess fitting worse than this (RMS m) is tried again dropped onto the dragged pose's floor */
export const FLAT_MAX = 0.08
/** the first passes look this many 4 cm cells out (a body part far from where the first guess put it still pulls) */
const WIDE = 12

/** Horn's closed form: the unit quaternion turning points p onto q (both about their centres, or one fixed pivot),
 *  from the cross-covariance `s` (row-major, s[3 * a + b] = sum p_a q_b): the top eigenvector of Horn's 4x4. */
export function hornQuat(s: Float64Array, out: THREE.Quaternion): THREE.Quaternion {
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s
  const n = [
    xx + yy + zz, yz - zy, zx - xz, xy - yx,
    yz - zy, xx - yy - zz, xy + yx, zx + xz,
    zx - xz, xy + yx, -xx + yy - zz, yz + zy,
    xy - yx, zx + xz, yz + zy, -xx - yy + zz,
  ]
  const v = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  for (let sweep = 0; sweep < 30; sweep++) { // cyclic Jacobi
    let off = 0
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) off += n[i * 4 + j] ** 2
    if (off < 1e-24) break
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      const apq = n[p * 4 + q]
      if (Math.abs(apq) < 1e-30) continue
      const th = (n[q * 4 + q] - n[p * 4 + p]) / (2 * apq)
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c
      for (let k = 0; k < 4; k++) {
        const akp = n[k * 4 + p], akq = n[k * 4 + q]
        n[k * 4 + p] = c * akp - sn * akq; n[k * 4 + q] = sn * akp + c * akq
      }
      for (let k = 0; k < 4; k++) {
        const apk = n[p * 4 + k], aqk = n[q * 4 + k]
        n[p * 4 + k] = c * apk - sn * aqk; n[q * 4 + k] = sn * apk + c * aqk
      }
      for (let k = 0; k < 4; k++) {
        const vkp = v[k * 4 + p], vkq = v[k * 4 + q]
        v[k * 4 + p] = c * vkp - sn * vkq; v[k * 4 + q] = sn * vkp + c * vkq
      }
    }
  }
  let best = 0
  for (let i = 1; i < 4; i++) if (n[i * 5] > n[best * 5]) best = i
  return out.set(v[4 + best], v[8 + best], v[12 + best], v[best]).normalize()
}

/** Nearest-point lookup on a point cloud (a uniform grid; no allocation per query). */
export class NearGrid {
  private min = [0, 0, 0]
  private dims = [1, 1, 1]
  private start: Int32Array
  private idx: Int32Array
  constructor(private pts: Float32Array, private cell = 0.04) {
    const n = pts.length / 3, max = [-Infinity, -Infinity, -Infinity]
    this.min = [Infinity, Infinity, Infinity]
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { this.min[k] = Math.min(this.min[k], pts[i * 3 + k]); max[k] = Math.max(max[k], pts[i * 3 + k]) }
    this.dims = [0, 1, 2].map((k) => Math.max(1, Math.ceil((max[k] - this.min[k]) / cell) + 1))
    const cells = this.dims[0] * this.dims[1] * this.dims[2], of = new Int32Array(n)
    this.start = new Int32Array(cells + 1)
    for (let i = 0; i < n; i++) { of[i] = this.key(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]); this.start[of[i] + 1]++ }
    for (let c = 0; c < cells; c++) this.start[c + 1] += this.start[c]
    const fill = this.start.slice(0, cells)
    this.idx = new Int32Array(n)
    for (let i = 0; i < n; i++) this.idx[fill[of[i]]++] = i
  }
  private ci(v: number, k: number) { return Math.min(this.dims[k] - 1, Math.max(0, Math.floor((v - this.min[k]) / this.cell))) }
  private key(x: number, y: number, z: number) { return (this.ci(z, 2) * this.dims[1] + this.ci(y, 1)) * this.dims[0] + this.ci(x, 0) }
  /** The nearest point to (x, y, z) into `out`; the squared distance (Infinity: none within `cells` cells). */
  nearest(x: number, y: number, z: number, out: THREE.Vector3, cells = 16): number {
    const cx = this.ci(x, 0), cy = this.ci(y, 1), cz = this.ci(z, 2), p = this.pts
    let best = Infinity, bi = -1
    for (let r = 0; r <= cells; r++) {
      for (let k = Math.max(0, cz - r); k <= Math.min(this.dims[2] - 1, cz + r); k++)
        for (let j = Math.max(0, cy - r); j <= Math.min(this.dims[1] - 1, cy + r); j++)
          for (let i = Math.max(0, cx - r); i <= Math.min(this.dims[0] - 1, cx + r); i++) {
            if (Math.max(Math.abs(i - cx), Math.abs(j - cy), Math.abs(k - cz)) !== r) continue // this shell only
            const c = (k * this.dims[1] + j) * this.dims[0] + i
            for (let s = this.start[c]; s < this.start[c + 1]; s++) {
              const q = this.idx[s] * 3, d = (p[q] - x) ** 2 + (p[q + 1] - y) ** 2 + (p[q + 2] - z) ** 2
              if (d < best) { best = d; bi = q }
            }
          }
      if (bi >= 0 && best <= (r * this.cell) ** 2) break // no farther shell holds a nearer point
    }
    if (bi >= 0) out.set(p[bi], p[bi + 1], p[bi + 2])
    return best
  }
}

/** Points on a mesh's surface: its vertices and about `n` more spread by area (deterministic). */
export function surfacePoints(geo: THREE.BufferGeometry, n = 8000): Float32Array {
  const pos = geo.getAttribute('position'), index = geo.getIndex()
  const tri = Math.floor((index ? index.count : pos.count) / 3), at = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const area = new Float64Array(tri)
  let total = 0
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(pos, at(t, 0)); b.fromBufferAttribute(pos, at(t, 1)); c.fromBufferAttribute(pos, at(t, 2))
    area[t] = b.sub(a).cross(c.sub(a)).length() / 2; total += area[t]
  }
  const out: number[] = []
  for (let i = 0; i < pos.count; i++) out.push(pos.getX(i), pos.getY(i), pos.getZ(i))
  let seed = 12345, carry = 0
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  for (let t = 0; t < tri && total > 0; t++) {
    carry += (area[t] / total) * n
    a.fromBufferAttribute(pos, at(t, 0)); b.fromBufferAttribute(pos, at(t, 1)); c.fromBufferAttribute(pos, at(t, 2))
    for (; carry >= 1; carry--) {
      let u = rnd(), v = rnd()
      if (u + v > 1) { u = 1 - u; v = 1 - v }
      out.push(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v, a.z + (b.z - a.z) * u + (c.z - a.z) * v)
    }
  }
  return new Float32Array(out)
}

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _t = new THREE.Vector3()
const _w = new THREE.Quaternion(), _s = new THREE.Vector3()

/**
 * Fits the skinned `root`'s skeleton (as posed now: the caller lays it out roughly as dragged, arms over its head) to
 * `drag` (the dragged pose's geometry, in its own frame). `init` maps the root's world into that frame for the first
 * guess; it is also tried rolled half a turn about +X (face up / face down), the closer kept. The bones are left as
 * fitted (the hips' local place too): the caller puts its own pose back. Null without a skinned mesh or hips.
 */
export function fitDragPose(root: THREE.Object3D, drag: THREE.BufferGeometry, init: THREE.Matrix4, iters = 8): DragFit | null {
  let mesh: THREE.SkinnedMesh | undefined
  root.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  if (!mesh) return null
  const bones: THREE.Object3D[] = []
  root.traverse((o) => { if ((o as THREE.Bone).isBone && FIT.test(o.name)) bones.push(o) }) // parents first
  const hips = bones.find((b) => /Hips$/.test(b.name))
  if (!hips || !hips.parent) return null
  bones.splice(bones.indexOf(hips), 1); bones.unshift(hips)
  const fitOf = (o: THREE.Object3D | null): number => { for (; o; o = o.parent) { const i = bones.indexOf(o); if (i >= 0) return i } return -1 }
  // a sample of the vertices (~3000), each on its dominant bone, in that bone's frame
  root.updateMatrixWorld(true)
  const sk = mesh.skeleton, skin = mesh.geometry.getAttribute('skinIndex'), wt = mesh.geometry.getAttribute('skinWeight')
  if (!skin || !wt) return null
  // the smith's hammer (skills brief 11) is drawn at no size here: left out, so the sample, and with it the fit, is the body's own
  const hammer = sk.bones.findIndex((b) => b.name === 'prop_hammer'), held = (i: number) => hammer >= 0 && skin.getX(i) === hammer && wt.getX(i) > 0.5
  let body = 0; for (let i = 0; i < skin.count; i++) if (!held(i)) body++
  const stride = Math.max(1, Math.ceil(body / 3000))
  const vb: number[] = [], vl: number[] = []
  const inv = bones.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert())
  for (let i = 0, at = 0; i < skin.count; i++) {
    if (held(i) || at++ % stride) continue
    let best = 0, bw = -1
    for (let k = 0; k < 4; k++) if (wt.getComponent(i, k) > bw) { bw = wt.getComponent(i, k); best = skin.getComponent(i, k) }
    const f = fitOf(sk.bones[best] ?? null)
    if (f < 0) continue
    mesh.getVertexPosition(i, _p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv[f])
    vb.push(f); vl.push(_p.x, _p.y, _p.z)
  }
  const nv = vb.length
  if (nv < 20) return null
  const parentFit = bones.map((b, j) => (j === 0 ? -1 : fitOf(b.parent)))
  const sub = bones.map((_, j) => { const out: number[] = []; for (let i = 0; i < nv; i++) { let f = vb[i]; while (f >= 0 && f !== j) f = parentFit[f]; if (f === j) out.push(i) } return out })
  // the hips placed by the whole body, and also by its trunk alone (the closer kept): with the arms in, the rigid solve
  // laid the man as a plank from the grip to his boots, hips 28 cm off the bake (live he floated at the grab, art
  // review of 45dc6619); her bake fits better whole
  const ARM = /(Shoulder|Arm|ForeArm|Hand)$/
  const trunk = sub[0].filter((i) => { for (let f = vb[i]; f > 0; f = parentFit[f]) if (ARM.test(bones[f].name)) return false; return true })
  let hold = sub[0]
  const grid = new NearGrid(surfacePoints(drag))
  const world = new Float32Array(nv * 3), near = new Float32Array(nv * 3), d2 = new Float32Array(nv)
  const toFrame = new THREE.Matrix4()
  const place = (ids: number[] | null = null) => {
    root.updateMatrixWorld(true)
    const n = ids ? ids.length : nv
    for (let k = 0; k < n; k++) {
      const i = ids ? ids[k] : k
      _p.set(vl[i * 3], vl[i * 3 + 1], vl[i * 3 + 2]).applyMatrix4(bones[vb[i]].matrixWorld).applyMatrix4(toFrame)
      world[i * 3] = _p.x; world[i * 3 + 1] = _p.y; world[i * 3 + 2] = _p.z
    }
  }
  const match = (ids: number[] | null, cells = 6) => {
    const n = ids ? ids.length : nv
    for (let k = 0; k < n; k++) {
      const i = ids ? ids[k] : k
      d2[i] = grid.nearest(world[i * 3], world[i * 3 + 1], world[i * 3 + 2], _q, cells) // farther than cells x 4 cm: no match
      near[i * 3] = _q.x; near[i * 3 + 1] = _q.y; near[i * 3 + 2] = _q.z
    }
  }
  const S = new Float64Array(9), cp = new THREE.Vector3(), cq = new THREE.Vector3(), r = new THREE.Quaternion(), mv = new THREE.Vector3()
  /** the best turn (about `pivot`; or about the centres, its translation into mv) of vertices `ids` onto their matches */
  const solve = (ids: number[], pivot: THREE.Vector3 | null): boolean => {
    if (ids.length < 12) return false
    const sorted = ids.map((i) => d2[i]).sort((x, y) => x - y), cut = Math.max(0.12 ** 2, sorted[sorted.length >> 1] * 6.25)
    cp.set(0, 0, 0); cq.set(0, 0, 0)
    let n = 0
    for (const i of ids) if (d2[i] <= cut) { cp.x += world[i * 3]; cp.y += world[i * 3 + 1]; cp.z += world[i * 3 + 2]; cq.x += near[i * 3]; cq.y += near[i * 3 + 1]; cq.z += near[i * 3 + 2]; n++ }
    if (n < 12) return false
    if (pivot) { cp.copy(pivot); cq.copy(pivot) } else { cp.divideScalar(n); cq.divideScalar(n) }
    S.fill(0)
    for (const i of ids) {
      if (d2[i] > cut) continue
      const px = world[i * 3] - cp.x, py = world[i * 3 + 1] - cp.y, pz = world[i * 3 + 2] - cp.z
      const qx = near[i * 3] - cq.x, qy = near[i * 3 + 1] - cq.y, qz = near[i * 3 + 2] - cq.z
      S[0] += px * qx; S[1] += px * qy; S[2] += px * qz; S[3] += py * qx; S[4] += py * qy; S[5] += py * qz; S[6] += pz * qx; S[7] += pz * qy; S[8] += pz * qz
    }
    hornQuat(S, r)
    mv.copy(cq).sub(_t.copy(cp).applyQuaternion(r)) // p -> r p + mv
    return true
  }
  /** bone `b`'s world (in the frame) turned by r and moved by mv: W' = T(mv) R W, back into its parent's frame */
  const turn = (b: THREE.Object3D) => {
    _m.multiplyMatrices(toFrame, b.matrixWorld).decompose(_t, _w, _s)
    _w.premultiply(r); _t.applyQuaternion(r).add(mv)
    _m.compose(_t, _w, _s).premultiply(_inv.copy(toFrame).invert()).premultiply(_inv.copy(b.parent!.matrixWorld).invert())
    _m.decompose(_t, _w, _s)
    b.position.copy(_t); b.quaternion.copy(_w)
    b.updateMatrixWorld(true)
  }
  const run = (): number => {
    for (let it = 0; it < 8; it++) { place(); match(null, WIDE); if (solve(hold, null)) turn(hips) } // the whole body, rigid
    for (let it = 0; it < iters; it++) {
      for (let j = 0; j < bones.length; j++) {
        place(sub[j]); match(sub[j], it < 2 ? WIDE : 6)
        if (j === 0) { if (solve(hold, null)) turn(hips); continue }
        const pv = _q.setFromMatrixPosition(bones[j].matrixWorld).applyMatrix4(toFrame)
        if (solve(sub[j], pv.clone())) turn(bones[j]) // about its joint: mv keeps the joint where it is
      }
    }
    place(); match(null)
    let sum = 0
    for (let i = 0; i < nv; i++) sum += Math.min(d2[i], 1)
    return Math.sqrt(sum / nv)
  }
  const start = bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() }))
  const reset = () => { bones.forEach((b, i) => { b.position.copy(start[i].p); b.quaternion.copy(start[i].q) }); root.updateMatrixWorld(true) }
  let best: { rms: number; p: THREE.Vector3[]; q: THREE.Quaternion[]; frame: THREE.Matrix4 } | null = null
  let dragLow = Infinity
  { const a = drag.getAttribute('position'); for (let i = 0; i < a.count; i++) dragLow = Math.min(dragLow, a.getY(i)) }
  // the guesses in turn until one fits (FLAT_MAX), each both ways up: the whole body held by its hips' share, laid
  // out flat at the grip's height; then (art review of 45dc6619) the trunk alone (its arms out of the hips' solve: the
  // man's raised arms tipped him into a plank on his boots, his hips 28 cm off); then both dropped onto the dragged
  // pose's floor (flat at the grip's height the hero lay 80 cm over his bake, out of the first passes' reach, and fitted
  // with his neck over his hands: live, a red shard 1 m over him). A body that fits early keeps the pose its grab
  // blends were tuned on (dropped, the man's legs rose 22 cm through it)
  for (const [drop, by] of [[false, sub[0]], [false, trunk], [true, sub[0]], [true, trunk]] as const) {
    if (best && best.rms <= FLAT_MAX) break
    for (const roll of [0, Math.PI]) {
    reset()
    hold = by
    toFrame.makeRotationX(roll).multiply(init)
    if (drop) {
      place()
      let low = Infinity
      for (let i = 0; i < nv; i++) low = Math.min(low, world[i * 3 + 1])
      if (!(low < Infinity) || !(dragLow < Infinity)) continue
      toFrame.premultiply(_m.makeTranslation(0, dragLow - low, 0))
    }
    const rms = run()
    if (!best || rms < best.rms) best = { rms, p: bones.map((b) => b.position.clone()), q: bones.map((b) => b.quaternion.clone()), frame: toFrame.clone() }
  } }
  bones.forEach((b, i) => { b.position.copy(best!.p[i]); b.quaternion.copy(best!.q[i]) })
  toFrame.copy(best!.frame)
  place(); match(null)
  let within = 0
  for (let i = 0; i < nv; i++) if (d2[i] <= 0.05 ** 2) within++
  const sorted = Float32Array.from(d2).sort(), nc = Math.max(1, Math.floor(nv * CORE_SHARE))
  let cs = 0
  for (let i = 0; i < nc; i++) cs += Math.min(sorted[i], 1)
  const perBone: Record<string, number> = {}
  bones.forEach((b, j) => { let t = 0, n = 0; for (let i = 0; i < nv; i++) if (vb[i] === j) { t += Math.min(d2[i], 1); n++ } if (n) perBone[b.name] = Math.round(1000 * Math.sqrt(t / n)) / 1000 })
  return { bones, q: best!.q, hips: new THREE.Matrix4().multiplyMatrices(toFrame, hips.matrixWorld), rms: best!.rms, within: within / nv, core: Math.sqrt(cs / nc), perBone }
}

/** A fit baked for one victim (menagerieDragFit.json, scripts/drag-fit.sh): the fit takes 0.5-4 s on a real body, so
 *  the game never runs it (cto, step 6 review round 3: a 3.7 s main-thread task at load). `drag` is the dragged pose
 *  it was fitted to (its vertex count and bounds in its own frame): a re-baked pose no longer matches, and the swap is
 *  then one frame until the bake is re-run. */
export interface FitBake {
  body: string
  sha256: { lying: string; drag: string }
  drag: { count: number; min: number[]; max: number[] }
  bones: string[]
  q: number[][]
  hips: number[]
  rms: number
  core: number
  within: number
  perBone: Record<string, number>
  /** the floor points the blend checks per frame (menagerieVictim lowCandidates) on the lying body's skinned mesh of
   *  `vertices` vertices (another level of detail finds its own at load) */
  floor?: { vertices: number; idx: number[] }
}

const r6 = (x: number) => Math.round(x * 1e6) / 1e6
/** The dragged pose's signature (its vertex count and bounds, m) in its own frame. */
export function dragSignature(geo: THREE.BufferGeometry): FitBake['drag'] {
  geo.computeBoundingBox()
  const b = geo.boundingBox!
  return { count: geo.getAttribute('position').count, min: b.min.toArray().map(r6), max: b.max.toArray().map(r6) }
}

/** `fit` as baked (the bone names, their dragged rotations and the hips' world in the dragged frame). */
export function bakeOf(fit: DragFit, body: string, geo: THREE.BufferGeometry, sha256: FitBake['sha256']): FitBake {
  return {
    body, sha256, drag: dragSignature(geo), bones: fit.bones.map((b) => b.name), q: fit.q.map((q) => q.toArray().map(r6)),
    hips: fit.hips.toArray().map(r6), rms: r6(fit.rms), core: r6(fit.core), within: r6(fit.within), perBone: fit.perBone,
  }
}

/** The baked fit on `root`'s skeleton: null when a bone is missing or `geo` (the dragged pose, own frame) is not the
 *  one it was baked for (1 mm). */
export function fitFromBake(root: THREE.Object3D, bake: FitBake, geo: THREE.BufferGeometry): DragFit | null {
  const sig = dragSignature(geo)
  if (sig.count !== bake.drag.count) return null
  for (let k = 0; k < 3; k++) if (Math.abs(sig.min[k] - bake.drag.min[k]) > 1e-3 || Math.abs(sig.max[k] - bake.drag.max[k]) > 1e-3) return null
  const named = new Map<string, THREE.Object3D>()
  root.traverse((o) => { if ((o as THREE.Bone).isBone) named.set(o.name, o) })
  const bones = bake.bones.map((n) => named.get(n))
  if (bones.some((b) => !b) || !bones[0]?.parent || bake.q.length !== bones.length) return null
  return {
    bones: bones as THREE.Object3D[], q: bake.q.map((q) => new THREE.Quaternion().fromArray(q).normalize()),
    hips: new THREE.Matrix4().fromArray(bake.hips), rms: bake.rms, within: bake.within, core: bake.core, perBone: { ...bake.perBone },
  }
}
