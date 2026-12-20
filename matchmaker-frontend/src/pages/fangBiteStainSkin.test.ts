// Of Fire and Fang 12.7 (ART_DIR): every victim's bite strip (fangBiteStain.json), as he lies fed on (the die clip's
// end pose with the fed-on clip's last Neck / Head turn, as VictimRig lays it), sits on his skin: each point within
// STAY of the skinned body. game-dev found the hero's third column ~21 cm off the rest (it had missed the skin and
// dropped to the ground), so the match laid his strip ~11 cm off his neck.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import STAIN from './fangBiteStain.json'

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const ART = env.ART_DIR
/** how far a strip point may be from the skin (m): it lies on it, 3 mm proud */
const STAY = 0.03
type Fs = { readFileSync(p: string): Uint8Array }
const nodeFs = async () => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
async function parse(bytes: Uint8Array): Promise<GLTF> { // without textures (no image decoder in node)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), len = dv.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len)))
  delete json.textures; delete json.images; delete json.samplers
  for (const m of json.materials ?? []) {
    for (const k of Object.keys(m)) if (/Texture$/.test(k)) delete m[k]
    if (m.pbrMetallicRoughness) for (const k of Object.keys(m.pbrMetallicRoughness)) if (/Texture$/.test(k)) delete m.pbrMetallicRoughness[k]
  }
  const js = new TextEncoder().encode(JSON.stringify(json)), pad = (4 - (js.length % 4)) % 4, rest = bytes.subarray(20 + len)
  const out = new Uint8Array(20 + js.length + pad + rest.length), ov = new DataView(out.buffer)
  out.set(bytes.subarray(0, 12)); ov.setUint32(8, out.length, true); ov.setUint32(12, js.length + pad, true); ov.setUint32(16, 0x4e4f534a, true)
  out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + pad); out.set(rest, 20 + js.length + pad)
  return new Promise((res, rej) => new GLTFLoader().parse(out.buffer, '', res, rej))
}
/** the skinned meshes' world triangles */
function skinTris(root: THREE.Object3D): Float32Array {
  const out: number[] = [], v = new THREE.Vector3()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const a = m.geometry.getAttribute('position'), idx = m.geometry.getIndex(), sk = (m as THREE.SkinnedMesh).isSkinnedMesh
    const w = new Float32Array(a.count * 3)
    for (let i = 0; i < a.count; i++) {
      if (sk) (m as THREE.SkinnedMesh).getVertexPosition(i, v); else v.fromBufferAttribute(a, i)
      v.applyMatrix4(m.matrixWorld); w[i * 3] = v.x; w[i * 3 + 1] = v.y; w[i * 3 + 2] = v.z
    }
    const n = idx ? idx.count : a.count
    for (let k = 0; k < n; k++) { const i = idx ? idx.getX(k) : k; out.push(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]) }
  })
  return new Float32Array(out)
}
const TRI = new THREE.Triangle(), Q = new THREE.Vector3()
function nearSkin(t: Float32Array, p: THREE.Vector3): number {
  let best = Infinity
  for (let k = 0; k < t.length; k += 9) {
    if (Math.abs(t[k] - p.x) > 0.3 || Math.abs(t[k + 1] - p.y) > 0.3 || Math.abs(t[k + 2] - p.z) > 0.3) continue
    TRI.a.set(t[k], t[k + 1], t[k + 2]); TRI.b.set(t[k + 3], t[k + 4], t[k + 5]); TRI.c.set(t[k + 6], t[k + 7], t[k + 8])
    const d = TRI.closestPointToPoint(p, Q).distanceTo(p)
    if (d < best) best = d
  }
  return best
}

type Entry = { neck: string; positions: number[]; rows: number; cols: number }
describe.skipIf(!ART)('the bite strip on the lying body (ART_DIR)', () => {
  it('every column of every victim lies on his skin', async () => {
    const fs = await nodeFs()
    for (const [id, e] of Object.entries(STAIN as Record<string, Entry>)) {
      const g = await parse(fs.readFileSync(`${ART}/characters/${id}.glb`)), scene = g.scene
      const die = g.animations.find((c) => c.name === 'die'), fed = g.animations.find((c) => c.name === 'fed-on')
      if (die) { const mx = new THREE.AnimationMixer(scene); mx.clipAction(die).play(); mx.setTime(die.duration - 1e-3) }
      const san = THREE.PropertyBinding.sanitizeNodeName, neckName = san(e.neck)
      for (const tr of fed?.tracks ?? []) { // its Neck and Head only (as VictimRig's roll)
        const [name, prop] = tr.name.split('.'), b = scene.getObjectByName(name)
        if (b && prop === 'quaternion') b.quaternion.fromArray(tr.values, tr.values.length - 4).normalize()
      }
      scene.updateMatrixWorld(true)
      const neck = scene.getObjectByName(neckName)!, tris = skinTris(scene), worst: number[] = []
      for (let c = 0; c < e.cols; c++) {
        let w = 0
        for (let r = 0; r < e.rows; r++) {
          const p = new THREE.Vector3().fromArray(e.positions, (r * e.cols + c) * 3).applyMatrix4(neck.matrixWorld)
          w = Math.max(w, nearSkin(tris, p))
        }
        worst.push(w)
      }
      if (env.DBG) console.log(id, worst.map((x) => (x * 100).toFixed(1) + ' cm').join(' '))
      for (let c = 0; c < e.cols; c++) expect(worst[c], `${id} column ${c}`).toBeLessThan(STAY)
    }
  }, 300_000)
})
