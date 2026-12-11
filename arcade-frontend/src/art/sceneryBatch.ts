// Static scenery in batches (Polar Pickup step 11 frame budget: ~1700 draw calls for 1700 boulders, pines and props).
// Many small unmoving meshes (boulders, pines, logs, rocks...) are merged into one mesh per map chunk and material, so
// a frame draws a few dozen meshes instead of thousands, and chunks out of view are still skipped (frustum culling).
// Pure three.js, no DOM (tested in node). Shared art: arcade-frontend/src/art keeps an identical copy
// (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'

/** One piece of scenery: a geometry drawn with a material at a place (world matrix). */
export type Piece = { geo: THREE.BufferGeometry; mat: THREE.Material; matrix: THREE.Matrix4; cast: boolean; receive: boolean }

/** Which chunk (column, row) of `size` metres a point falls in; one chunk for everything when size is Infinity. */
export function chunkOf(x: number, z: number, size: number): [number, number] {
  return Number.isFinite(size) && size > 0 ? [Math.floor(x / size), Math.floor(z / size)] : [0, 0]
}

const colorKey = (c: THREE.Color | undefined) => (c ? c.getHexString() : '')

/**
 * Materials that draw the same (same kind, colour, textures, finish) get the same key, so the per-prop copies a
 * builder makes (each snowman's own coal, each log's own wood) still end up in one batch.
 */
export function materialKey(m: THREE.Material): string {
  const a = m as THREE.Material & Partial<THREE.MeshPhysicalMaterial>
  return [m.type, colorKey(a.color), colorKey(a.emissive), a.emissiveIntensity, a.roughness, a.metalness, a.clearcoat, a.clearcoatRoughness,
    a.envMapIntensity, a.map?.uuid, a.normalMap?.uuid, a.alphaMap?.uuid, a.emissiveMap?.uuid, m.transparent, m.opacity, m.alphaTest, m.side,
    m.depthWrite, a.vertexColors, a.flatShading].join('|')
}

/** The vertex attributes a batch keeps (every piece of a batch has the same set). */
const ATTRS = ['position', 'normal', 'uv', 'color'] as const
const attrsOf = (g: THREE.BufferGeometry) => ATTRS.filter((a) => g.getAttribute(a)).join(',')

/** Every piece's chunk, material and attribute set, as a batch key. */
export function batchKey(p: Piece, size: number, at = new THREE.Vector3()): string {
  at.setFromMatrixPosition(p.matrix)
  const [cx, cz] = chunkOf(at.x, at.z, size)
  return `${cx},${cz}|${materialKey(p.mat)}|${p.cast ? 1 : 0}${p.receive ? 1 : 0}|${attrsOf(p.geo)}`
}

/** Groups pieces into batches (chunk x material x shadows x attributes); each batch becomes one merged mesh. */
export function planBatches(pieces: Piece[], size: number): Piece[][] {
  const groups = new Map<string, Piece[]>()
  const at = new THREE.Vector3()
  for (const p of pieces) {
    if (!p.geo.getAttribute('position') || !p.geo.getAttribute('normal')) continue
    const k = batchKey(p, size, at)
    let g = groups.get(k)
    if (!g) groups.set(k, (g = []))
    g.push(p)
  }
  return [...groups.values()]
}

/** One geometry holding every piece of a batch, already moved into place (positions and normals transformed). */
export function mergeBatch(batch: Piece[]): THREE.BufferGeometry {
  const names = ATTRS.filter((a) => batch[0].geo.getAttribute(a))
  let verts = 0, idx = 0
  for (const p of batch) {
    const n = p.geo.getAttribute('position').count
    verts += n
    idx += p.geo.index ? p.geo.index.count : n
  }
  const out = new THREE.BufferGeometry()
  const arrays: Record<string, Float32Array> = {}
  for (const a of names) arrays[a] = new Float32Array(verts * p0Size(batch, a))
  const index = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)
  const v = new THREE.Vector3(), nm = new THREE.Matrix3()
  let vo = 0, io = 0
  for (const p of batch) {
    const g = p.geo, n = g.getAttribute('position').count
    nm.getNormalMatrix(p.matrix)
    for (const a of names) {
      const src = g.getAttribute(a) as THREE.BufferAttribute, dst = arrays[a], s = src.itemSize
      if (a === 'position' || a === 'normal') {
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(src, i)
          if (a === 'position') v.applyMatrix4(p.matrix)
          else v.applyMatrix3(nm).normalize()
          dst[(vo + i) * 3] = v.x; dst[(vo + i) * 3 + 1] = v.y; dst[(vo + i) * 3 + 2] = v.z
        }
      } else {
        for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) dst[(vo + i) * s + c] = src.getComponent(i, c)
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index[io++] = g.index.getX(i) + vo
    else for (let i = 0; i < n; i++) index[io++] = i + vo
    vo += n
  }
  for (const a of names) out.setAttribute(a, new THREE.BufferAttribute(arrays[a], p0Size(batch, a)))
  out.setIndex(new THREE.BufferAttribute(index, 1))
  out.computeBoundingSphere()
  out.computeBoundingBox()
  return out
}

const p0Size = (batch: Piece[], a: string) => (batch[0].geo.getAttribute(a) as THREE.BufferAttribute).itemSize

/** Merges pieces into one mesh per batch (chunks of `size` metres). The caller owns (disposes) the new geometries. */
export function batchPieces(pieces: Piece[], size: number): THREE.Mesh[] {
  return planBatches(pieces, size).map((b) => {
    const m = new THREE.Mesh(mergeBatch(b), b[0].mat)
    m.castShadow = b[0].cast
    m.receiveShadow = b[0].receive
    m.matrixAutoUpdate = false
    return m
  })
}

/** The meshes under `root` as pieces (their world matrices), for batching built scenery. Instanced meshes are skipped. */
export function piecesOf(root: THREE.Object3D): Piece[] {
  root.updateMatrixWorld(true)
  const out: Piece[] = []
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.visible) return
    out.push({ geo: m.geometry, mat: m.material, matrix: m.matrixWorld.clone(), cast: m.castShadow, receive: m.receiveShadow })
  })
  return out
}

/**
 * Cuts a grid geometry (a PlaneGeometry of gx x gz cells: (gx + 1) * (gz + 1) vertices row by row) into chunks of up
 * to `cells` x `cells` cells. Every vertex attribute is copied (normals, uvs and colours from the whole grid, so the
 * chunks meet without seams); i0..i1 x j0..j1 is the chunk's cell range.
 */
export function gridChunks(geo: THREE.BufferGeometry, gx: number, gz: number, cells: number): { geo: THREE.BufferGeometry; i0: number; j0: number; i1: number; j1: number }[] {
  const out: { geo: THREE.BufferGeometry; i0: number; j0: number; i1: number; j1: number }[] = []
  const step = Math.max(1, Math.round(cells))
  const names = Object.keys(geo.attributes)
  for (let j0 = 0; j0 < gz; j0 += step) for (let i0 = 0; i0 < gx; i0 += step) {
    const i1 = Math.min(gx, i0 + step), j1 = Math.min(gz, j0 + step)
    const w = i1 - i0 + 1, h = j1 - j0 + 1
    const g = new THREE.BufferGeometry()
    for (const name of names) {
      const src = geo.getAttribute(name) as THREE.BufferAttribute, s = src.itemSize, arr = src.array as Float32Array
      const dst = new Float32Array(w * h * s)
      for (let y = 0; y < h; y++) {
        const from = ((j0 + y) * (gx + 1) + i0) * s
        dst.set(arr.subarray(from, from + w * s), y * w * s)
      }
      g.setAttribute(name, new THREE.BufferAttribute(dst, s))
    }
    const idx = (w * h > 65535 ? new Uint32Array((w - 1) * (h - 1) * 6) : new Uint16Array((w - 1) * (h - 1) * 6))
    let k = 0
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      // the same winding as PlaneGeometry
      const a = x + w * y, b = x + w * (y + 1), c = x + 1 + w * (y + 1), d = x + 1 + w * y
      idx[k++] = a; idx[k++] = b; idx[k++] = d
      idx[k++] = b; idx[k++] = c; idx[k++] = d
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    out.push({ geo: g, i0, j0, i1, j1 })
  }
  return out
}
