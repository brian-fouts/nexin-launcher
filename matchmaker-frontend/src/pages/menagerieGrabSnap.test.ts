// Of Fire and Fang, live check of 25e7d34b (ART_DIR): Feed 12 s -> Stand still -> Drag body -> Stand still, on every
// dragged victim. (1) The grab snap: at the Drag body press the lying body seemed to turn ~50 degrees and its legs to
// jump while he still stood 1.5 m off. The body itself holds its lying pose: no bone moves in the first frames of the
// grab, before his hands reach it (the view swung with his snap turn: menagerieBodyMoves, menagerieStep6.test.ts).
// (2) The let-go colour: her face looked warm for a moment after the let-go. Every shown material keeps the drained
// look at 1 the whole way, the grab, the drag, the let-go and after.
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
/** the most a bone may move in the grab's first frames (m, degrees): it holds still until his hands reach it */
const HOLD_M = 0.02, HOLD_DEG = 2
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

const world = (actor: THREE.Object3D, at: readonly number[]) => new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(actor.matrixWorld).toArray()
const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true }

/** every bone of the lying body (the dragged mesh has none): its world place and turn */
function bones(v: VictimRig): { p: THREE.Vector3; q: THREE.Quaternion }[] {
  v.object.updateMatrixWorld(true)
  const out: { p: THREE.Vector3; q: THREE.Quaternion }[] = []
  v.object.traverse((o) => { if ((o as THREE.Bone).isBone) out.push({ p: o.getWorldPosition(new THREE.Vector3()), q: o.getWorldQuaternion(new THREE.Quaternion()) }) })
  return out
}
/** the drained share each shown body mesh's materials wear (the uniform the drained copy hands its program; -1 none) */
function drainOf(v: VictimRig): number[] {
  const out: number[] = []
  v.object.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !shown(m) || /stain|ground/.test(m.name)) return
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      const sh = { uniforms: {} as Record<string, { value: number }>, fragmentShader: '#include <common>\n#include <map_fragment>', vertexShader: '' }
      x.onBeforeCompile(sh as never, {} as never)
      out.push(sh.uniforms.uDrain?.value ?? -1)
    }
  })
  return out
}

describe.skipIf(!ART)('Feed -> Stand still -> Drag body -> Stand still on every victim (ART_DIR; live check of 25e7d34b)', () => {
  for (const who of FANG_DRAG_VICTIMS) {
    it(`the ${who.id}: holds its lying pose as the grab starts, and stays drained through the let-go`, async () => {
      const fs = await nodeFs()
      const load = { loadAsync: async (p: string) => parse(fs.readFileSync(p)) }
      const v = await VictimRig.load(`${ART}/characters/${who.lying}.glb`, { model: who.lying, height: who.height, buttons: BTN },
        `${ART}/characters/bodies/${who.body}.glb`, load)
      const actor = figure(false), drains: number[] = []
      const look = () => drains.push(...drainOf(v))
      const run = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) v.update(1 / 60, actor) }
      v.start('feed-kneel', 1, actor); run(1)
      v.start('feed', 12, actor); run(12)
      v.start('feed-rise', 1, actor); run(1); v.end('feed-rise')
      run(2) // Stand still
      expect(v.drained).toBe(1)
      // Drag body: he turns and shuffles onto the spot (the body is not told), then the grab starts there
      const spot = { x: 0, z: 0, fx: 0, fz: 0 }
      expect(v.grabSpot(spot)).toBe(true)
      const rel = LETGO.grip['hide-release'], crouch = rel[Math.min(rel.length - 1, Math.round(RELEASE_S.drop * 60))]
      const yaw = Math.atan2(spot.fx, spot.fz), h = new THREE.Vector3(crouch[0], crouch[1], crouch[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      actor.position.set(spot.x - h.x - 1.5 * spot.fx, 0, spot.z - h.z - 1.5 * spot.fz); actor.rotation.y = yaw + 0.9; actor.updateMatrixWorld(true)
      const before = bones(v)
      run(0.4) // the shuffle: 1.5 m off, turned ~50 degrees away
      actor.position.set(spot.x - h.x, 0, spot.z - h.z); actor.rotation.y = yaw; actor.updateMatrixWorld(true)
      v.start(GRAB, 1.367, actor)
      const back = [...rel].reverse()
      let worstM = 0, worstDeg = 0
      for (let i = 0; i < back.length; i++) {
        handsAt(actor, world(actor, back[i])); v.update(1 / 60, actor); look()
        if (i < 6) { // the grab's first 0.1 s: his hands are still on their way down
          bones(v).forEach((b, k) => { worstM = Math.max(worstM, b.p.distanceTo(before[k].p)); worstDeg = Math.max(worstDeg, (b.q.angleTo(before[k].q) * 180) / Math.PI) })
        }
      }
      expect(worstM, 'a bone moved (m) as the grab started').toBeLessThan(HOLD_M)
      expect(worstDeg, 'a bone turned (degrees) as the grab started').toBeLessThan(HOLD_DEG)
      v.end(GRAB)
      v.start('hide-drag', 1.3, actor)
      for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); look() }
      expect(v.dragged.visible).toBe(true)
      // Stand still: the let-go (the release clip from the crouch), then lying
      v.start('hide-release', rel.length / 60, actor)
      for (const at of rel) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); look() }
      v.end('hide-release')
      for (let i = 0; i < 90; i++) { v.update(1 / 60, actor); look() }
      expect(drains.length).toBeGreaterThan(0)
      expect(Math.min(...drains), 'every shown material drained the whole way').toBe(1)
    }, 120_000)
  }
})
