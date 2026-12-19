// Linear blend skinning of a built GLB, as three.js's SkinnedMesh does it (art brief F10, owner 2026-12-19: the gates
// measure what the page plays, not joint stand-ins). Plain Node (16+), no npm packages: scripts/art-pose.mjs uses it for
// the shoulder-volume and shaft-clearance gates; scripts/art-skin-xcheck.mjs compares it with three.js itself.
//   skinned = sum_i w_i * (jointWorld_i * inverseBind_i) * position: three.js's GLTFLoader binds before the mesh joins its
//   parent (bindMatrix = identity), so the mesh node's own transform is ignored, as the glTF spec says.
import fs from 'fs'
import { parseGlb } from './art-check.mjs'
import { readAccessor, pose, mul, bone } from './art-pose.mjs'

/** The skinned primitives of a model file: positions, joints, weights, and per-skin joint node / inverse bind lists. */
export function loadSkin(file, model) {
  const { json, bin } = parseGlb(fs.readFileSync(file))
  const prims = []
  ;(json.nodes ?? []).forEach((n, ni) => {
    if (n.mesh === undefined || n.skin === undefined) return
    const skin = json.skins[n.skin], ibm = skin.inverseBindMatrices !== undefined ? readAccessor(json, bin, skin.inverseBindMatrices) : null
    for (const p of json.meshes[n.mesh].primitives) {
      if (p.attributes.JOINTS_0 === undefined) continue
      prims.push({
        node: ni, joints: skin.joints, ibm: skin.joints.map((_, k) => (ibm ? Array.from(ibm.subarray(k * 16, k * 16 + 16)) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])),
        index: p.indices !== undefined ? readAccessor(json, bin, p.indices) : null,
        pos: readAccessor(json, bin, p.attributes.POSITION), j: readAccessor(json, bin, p.attributes.JOINTS_0), w: readAccessor(json, bin, p.attributes.WEIGHTS_0),
      })
    }
  })
  const jointName = (prim, k) => bone(model.nodes[prim.joints[k]].name)
  return { prims, jointName }
}

/** Skinning matrices for one pose (world matrices from art-pose's pose()). */
function boneMats(prim, world) {
  return prim.joints.map((jn, k) => mul(world[jn], prim.ibm[k]))
}

/** Skinned vertex positions (Float64Array xyz) of every skinned primitive for a clip at time t (clip null: rest). */
export function skinAt(model, skin, clip, t, { only = null } = {}) {
  const world = pose(model, clip, t)
  return skin.prims.map((p, pi) => {
    const M = boneMats(p, world), n = p.pos.length / 3, idx = only ? only[pi] : null, cnt = idx ? idx.length : n
    const out = new Float64Array(cnt * 3)
    for (let q = 0; q < cnt; q++) {
      const v = idx ? idx[q] : q, x = p.pos[v * 3], y = p.pos[v * 3 + 1], z = p.pos[v * 3 + 2]
      let ox = 0, oy = 0, oz = 0, ws = 0
      for (let c = 0; c < 4; c++) {
        const w = p.w[v * 4 + c]; if (!w) continue
        const m = M[p.j[v * 4 + c]]; ws += w
        ox += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); oy += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); oz += w * (m[2] * x + m[6] * y + m[10] * z + m[14])
      }
      // three.js does not renormalize; glTF exporters write normalized weights. Keep three's behaviour.
      out[q * 3] = ox; out[q * 3 + 1] = oy; out[q * 3 + 2] = oz
    }
    return out
  })
}

/** Summed weight of a vertex on the joints whose bone name passes `test`. */
export function weightOn(skin, pi, v, test) {
  const p = skin.prims[pi]; let s = 0
  for (let c = 0; c < 4; c++) { const w = p.w[v * 4 + c]; if (w && test(skin.jointName(p, p.j[v * 4 + c]))) s += w }
  return s
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Points where the triangles `tris` (vertex index triples into skinned positions `sv`) cross the plane through `c` with
 *  normal `n` (unit): the mesh's cross-section outline, as points. */
export function section(sv, tris, c, n) {
  const out = [], P = (v) => [sv[v * 3], sv[v * 3 + 1], sv[v * 3 + 2]]
  for (const [a, b, d] of tris) {
    const pa = P(a), pb = P(b), pd = P(d), da = dot(sub(pa, c), n), db = dot(sub(pb, c), n), dd = dot(sub(pd, c), n)
    for (const [p, q, x, y] of [[pa, pb, da, db], [pb, pd, db, dd], [pd, pa, dd, da]]) {
      if ((x < 0) === (y < 0)) continue
      const u = x / (x - y); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u])
    }
  }
  return out
}

/** Triangles of primitive `pi` whose three vertices each pass `keep(v)`. */
export function trianglesWhere(skin, pi, keep) {
  const p = skin.prims[pi], n = p.index ? p.index.length : p.pos.length / 3, tri = []
  for (let i = 0; i + 2 < n; i += 3) {
    const a = p.index ? p.index[i] : i, b = p.index ? p.index[i + 1] : i + 1, d = p.index ? p.index[i + 2] : i + 2
    if (keep(a) && keep(b) && keep(d)) tri.push([a, b, d])
  }
  return tri
}
