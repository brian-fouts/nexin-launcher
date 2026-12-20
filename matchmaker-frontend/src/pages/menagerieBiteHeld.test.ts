// Of Fire and Fang 12.7, art review of 45dc6619 (ART_DIR): a red shard floated ~1 m over the hero through his grab and
// drag. Each human victim, fed on for a full 12 s feed, risen from, then grabbed, dragged and let go (the hands on
// the recorded grip, as menagerieGrabFold.test.ts): every bite strip that shows sits on the body that shows, every
// point within STAY of that body's skin (the skinned body's, the dragged mesh's while it is in his hands).
// Art review of 4b449e7b: in his hands the strip stood off as a thin red card (a fin 5-10 cm over the man's
// shoulder, a tongue under the hero's collar); the strip now rides the skin (skinOn) and is laid on the dragged pose.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VictimRig } from './menagerieVictim'
import { BUTTONS, figure, handsAt } from './menagerieVictim.testkit'
import { FANG_DRAG_VICTIMS, RELEASE_S } from './menagerieLogic'
import { GRAB } from './menagerieVictimLogic'
import LETGO from './menagerieLetGo.json'

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const ART = env.ART_DIR
const BTN: Record<string, 'feed' | 'drag' | 'drop' | 'cover'> = { ...BUTTONS, 'feed-kneel': 'feed', 'feed-rise': 'feed', 'hide-release': 'drop', 'hide-drag-hold': 'drag', [GRAB]: 'drag' }
/** how far any point of a strip may be from the skin it is on (m): on it (the art director: within about 2 cm) */
const STAY = 0.025
type Fs = { readFileSync(p: string): Uint8Array }
const nodeFs = async () => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
async function parse(bytes: Uint8Array): Promise<GLTF> {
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

const isStain = (o: THREE.Object3D) => /^fang-bite-stain/.test(o.name)
const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true }
/** the shown, non-stain skin under root as world triangles (skinned on the CPU) */
function skinTris(root: THREE.Object3D): Float32Array {
  const out: number[] = [], v = new THREE.Vector3()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || isStain(m) || /ground/.test(m.name) || !shown(m)) return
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
/** the distance from p to the nearest of the triangles */
function nearSkin(t: Float32Array, p: THREE.Vector3): number {
  let best = Infinity
  for (let k = 0; k < t.length; k += 9) {
    if (Math.abs(t[k] - p.x) > 0.5 || Math.abs(t[k + 1] - p.y) > 0.5 || Math.abs(t[k + 2] - p.z) > 0.5) continue
    TRI.a.set(t[k], t[k + 1], t[k + 2]); TRI.b.set(t[k + 3], t[k + 4], t[k + 5]); TRI.c.set(t[k + 6], t[k + 7], t[k + 8])
    const d = TRI.closestPointToPoint(p, Q).distanceTo(p)
    if (d < best) best = d // a degenerate triangle reads NaN: skipped
  }
  return best
}
/** each shown strip: its farthest point's distance to the skin (each point to its nearest skin triangle) */
function stains(v: VictimRig): number[] {
  v.object.updateMatrixWorld(true)
  const out: number[] = [], p = new THREE.Vector3()
  const t = skinTris(v.object)
  v.object.traverse((o) => {
    if (!isStain(o) || !shown(o)) return
    const m = o as THREE.Mesh, a = m.geometry.getAttribute('position')
    const d: number[] = []
    for (let i = 0; i < a.count; i++) d.push(nearSkin(t, p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)))
    out.push(Math.max(...d))
  })
  return out
}
/** the shown strip's size (its points' largest spread, m), 0 when none shows */
function size(v: VictimRig): number {
  let z = 0
  v.object.updateMatrixWorld(true)
  v.object.traverse((o) => {
    if (!isStain(o) || !shown(o)) return
    const m = o as THREE.Mesh, a = m.geometry.getAttribute('position'), pts: THREE.Vector3[] = []
    for (let i = 0; i < a.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld))
    for (const p of pts) for (const q of pts) z = Math.max(z, p.distanceTo(q))
  })
  return z
}
/** in his hands: the shown strips' highest centre over the grip (m, the dragged pose's frame: the grip at its origin) */
function overGrip(v: VictimRig): number {
  let top = -Infinity
  const inv = new THREE.Matrix4().copy(v.dragged.matrixWorld).invert()
  v.dragged.traverse((o) => {
    if (!isStain(o) || !shown(o)) return
    const m = o as THREE.Mesh
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
    top = Math.max(top, m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv).y)
  })
  return top
}
const world = (actor: THREE.Object3D, at: readonly number[]) => new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(actor.matrixWorld).toArray()

describe.skipIf(!ART)('the bite strip stays on the body through the grab and the drag (ART_DIR; live: a shard 1 m over the hero)', () => {
  for (const who of FANG_DRAG_VICTIMS.filter((x) => !/deer/.test(x.lying))) {
    it(`the ${who.id}: every point within ${STAY * 100} cm of its skin, lying, blending, in his hands and let go`, async () => {
      const fs = await nodeFs()
      const load = { loadAsync: async (p: string) => parse(fs.readFileSync(p)) }
      const v = await VictimRig.load(`${ART}/characters/${who.lying}.glb`, { model: who.lying, height: who.height, buttons: BTN },
        `${ART}/characters/bodies/${who.body}.glb`, load)
      const actor = figure(false), worst = { lying: 0, grab: 0, held: 0, n: 0, heldN: 0, overGrip: -Infinity, size: { lying: 0, held: 0 } }
      let grabbing = false
      let frames = 0
      const look = (every = 1) => {
        if (++frames % every) return
        for (const d of stains(v)) { const k = v.dragged.visible ? 'held' : grabbing ? 'grab' : 'lying'; worst[k] = Math.max(worst[k], d); if (k === 'held') worst.heldN++; worst.n++ }
        if (v.dragged.visible) worst.overGrip = Math.max(worst.overGrip, overGrip(v))
        const z = size(v); if (z && !grabbing) worst.size.lying = z; if (z && v.dragged.visible) worst.size.held = z
      }
      const run = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { v.update(1 / 60, actor); look(10) } } // the lying body: every 10th frame
      v.start('feed-kneel', 1, actor); run(1)
      v.start('feed', 12, actor); run(12)
      v.start('feed-rise', 1, actor); run(1); v.end('feed-rise')
      run(0.5)
      const spot = { x: 0, z: 0, fx: 0, fz: 0 }
      expect(v.grabSpot(spot)).toBe(true)
      const rel = LETGO.grip['hide-release'], crouch = rel[Math.min(rel.length - 1, Math.round(RELEASE_S.drop * 60))]
      const yaw = Math.atan2(spot.fx, spot.fz), h = new THREE.Vector3(crouch[0], crouch[1], crouch[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      actor.position.set(spot.x - h.x, 0, spot.z - h.z); actor.rotation.y = yaw; actor.updateMatrixWorld(true)
      v.start(GRAB, 1.367, actor); grabbing = true
      for (const at of [...rel].reverse()) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); look() }
      v.end(GRAB)
      v.start('hide-drag', 1.3, actor)
      for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); look() }
      v.start('hide-release', rel.length / 60, actor)
      for (const at of rel) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); look() }
      v.end('hide-release'); run(0.5)
      if (env.SHOW) console.log(who.id, JSON.stringify(worst)) // SHOW=1: the measures
      expect(worst.heldN, 'the strip shows on the dragged body').toBeGreaterThan(0)
      expect(worst.lying, 'lying').toBeLessThan(STAY)
      expect(worst.grab, 'the grab and the let-go (the body blending to and from the dragged pose)').toBeLessThan(STAY)
      expect(worst.held, 'in his hands').toBeLessThan(STAY)
      // laid on the dragged pose, not squashed to a dot nor smeared down the arm: about the size it lies at (the bake's
      // coarser neck spreads it up to 1.4x: the soldier's 8 -> 12 cm)
      expect(worst.size.held / worst.size.lying, 'its size in his hands / lying').toBeGreaterThan(0.6)
      expect(worst.size.held / worst.size.lying, 'its size in his hands / lying').toBeLessThan(1.6)
      // the neck hangs under the wrists he holds over its head: the hero's fit put it 12 cm over them (a shard ~1 m up)
      expect(worst.overGrip, 'in his hands: under the grip').toBeLessThan(-0.1)
    }, 120_000)
  }
})
