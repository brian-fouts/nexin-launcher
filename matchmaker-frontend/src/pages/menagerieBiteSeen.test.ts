// Of Fire and Fang 12.7 (ART_DIR): how much of the bite stain the game camera (fangScene CAM: 17 up, 15 back) sees over
// the drink, for the man and the girl, at the review headings (art-motion.py: game-000 behind him, 090 his right, 180 in
// front, 270 his left). Rays from the camera to the bite point and the strip's points (and the ground stain's, artist
// 12.7 fix 1), against his skinned mesh and the victim's own. 090 / 180 / 270 must show some of the strip. From 000
// nothing shows at ANY body yaw about the bite point (measured 2026-12-20 on the pinned art, every 30 deg: 0 of the
// points), so the layout cannot fix it while his snout holds the bite: that view is his back over the neck (art: his
// head / lean), recorded here so it is not re-tried (owner's coordinator: accepted as an art limit).
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VictimRig } from './menagerieVictim'
import { BITE_GROUND } from './fangBodies'
import { BUTTONS } from './menagerieVictim.testkit'
import { FANG_DRAG_VICTIMS } from './menagerieLogic'
import { GRAB } from './menagerieVictimLogic'

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const ART = env.ART_DIR
const BTN: Record<string, 'feed' | 'drag' | 'drop' | 'cover'> = { ...BUTTONS, 'feed-kneel': 'feed', 'feed-rise': 'feed', 'hide-release': 'drop', 'hide-drag-hold': 'drag', [GRAB]: 'drag' }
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
/** world triangles of every visible mesh under root (skinned on the CPU), skipping `skip` */
function tris(root: THREE.Object3D, skip?: THREE.Object3D | null): Float32Array {
  const out: number[] = [], v = new THREE.Vector3()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || o === skip || !o.visible) return
    let p: THREE.Object3D | null = o; while (p) { if (!p.visible) return; p = p.parent }
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.getIndex()
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton.update()
    const w: number[] = []
    for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); w.push(v.x, v.y, v.z) }
    const n = idx ? idx.count : pos.count
    for (let i = 0; i < n; i++) { const k = idx ? idx.getX(i) : i; out.push(w[k * 3], w[k * 3 + 1], w[k * 3 + 2]) }
  })
  return new Float32Array(out)
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), H = new THREE.Vector3()
function seen(cam: THREE.Vector3, p: THREE.Vector3, sets: Float32Array[]): boolean {
  const d = p.clone().sub(cam), len = d.length(), ray = new THREE.Ray(cam, d.normalize())
  for (const t of sets) for (let i = 0; i < t.length; i += 9) {
    A.fromArray(t, i); B.fromArray(t, i + 3); C.fromArray(t, i + 6)
    if (ray.intersectTriangle(A, B, C, false, H) && H.distanceTo(cam) < len - 0.015) return false
  }
  return true
}

describe.skipIf(!ART)('the bite stain from the game camera (ART_DIR)', () => {
  it('090 / 180 / 270 see part of it; 000 (behind him) sees none at any body yaw', async () => {
    const fs = await nodeFs()
    const vg = await parse(fs.readFileSync(`${ART}/characters/fang-vampire.glb`))
    const actor = new THREE.Group(); actor.add(vg.scene)
    vg.scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(vg.scene, true), k = 1.9 / (box.max.y - box.min.y)
    vg.scene.scale.multiplyScalar(k); vg.scene.position.y = -box.min.y * k
    const feed = vg.animations.find((c) => c.name === 'feed')!
    const mx = new THREE.AnimationMixer(vg.scene); mx.clipAction(feed).play()
    const yaws = [0, ...(env.YAWS ? env.YAWS.split(',').map(Number) : [])]
    for (const v of FANG_DRAG_VICTIMS.filter((x) => (env.ONLY ? new RegExp(env.ONLY) : /^fang-/).test(x.lying))) {
      const g = await parse(fs.readFileSync(`${ART}/characters/${v.lying}.glb`))
      const rig = await VictimRig.load('a', { model: v.lying, height: v.height, buttons: BTN }, undefined, { loadAsync: async () => g })
      const body = (rig as unknown as { body: THREE.Group }).body, bite = (rig as unknown as { bite: THREE.Mesh }).bite
      for (const deg of [0, 90, 180, 270]) {
        actor.rotation.y = THREE.MathUtils.degToRad(deg); mx.setTime(0); actor.updateMatrixWorld(true)
        rig.start('feed', feed.duration, actor, feed)
        for (let t = 0; t < 1; t += 1 / 60) rig.update(1 / 60, actor)
        const r0 = body.rotation.y, p0 = body.position.clone(), piv = rig.bitePoint(new THREE.Vector3())!
        const row: string[] = []
        for (const dy of yaws) {
          body.rotation.y = r0 + THREE.MathUtils.degToRad(dy); body.position.copy(p0); body.updateMatrixWorld(true)
          const at = rig.bitePoint(new THREE.Vector3())!; body.position.x += piv.x - at.x; body.position.z += piv.z - at.z; body.updateMatrixWorld(true)
          let vis = 0, tot = 0
          for (const f of [0.2, 0.5, 0.8]) {
            mx.setTime(feed.duration * f); actor.updateMatrixWorld(true)
            const cam = piv.clone().add(new THREE.Vector3(0, 17, 15))
            const occ = [tris(actor), tris(body, bite)]
            const pos = bite.geometry.getAttribute('position'), pts = [rig.bitePoint(new THREE.Vector3())!]
            for (let i = 0; i < pos.count; i += 2) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(bite.matrixWorld))
            for (const p of pts) { tot++; if (seen(cam, p, occ)) vis++ }
          }
          row.push(`${dy}:${(vis / tot).toFixed(2)}`)
        }
        if (env.YAWS) console.log(`${v.lying} actor ${deg} biteYaw ${(rig.biteYaw * 180 / Math.PI).toFixed(0)}  ${row.join(' ')}`)
        // the ground stain (laid at the drink's first frame): its drip and centre and 4 cm either side of them
        body.rotation.y = r0; body.position.copy(p0); body.updateMatrixWorld(true)
        const gs = (rig as unknown as { ground: THREE.Mesh }).ground
        gs.updateWorldMatrix(true, false)
        const gp = [[0, -BITE_GROUND.ahead], [0, 0], [-0.04, -BITE_GROUND.ahead], [0.04, -BITE_GROUND.ahead], [-0.04, 0], [0.04, 0]].map(([x, z]) => new THREE.Vector3(x, 0.002, z).applyMatrix4(gs.matrixWorld))
        let gv = 0
        for (const f of [0.2, 0.5, 0.8]) {
          mx.setTime(feed.duration * f); actor.updateMatrixWorld(true)
          const cam = piv.clone().add(new THREE.Vector3(0, 17, 15)), occ = [tris(actor), tris(body, bite)]
          for (const p of gp) if (seen(cam, p, occ)) gv++
        }
        const groundSeen = gv / (gp.length * 3)
        if (env.YAWS || env.GROUND) console.log(`${v.lying} actor ${deg} ground ${groundSeen.toFixed(2)} at ${gp[0].toArray().map((x) => x.toFixed(2))} bite ${piv.toArray().map((x) => x.toFixed(2))}`)
        const now = +row[0].split(':')[1], view = (540 - deg) % 360 // actor 180 faces away from the camera: game-000
        expect(Math.hypot(gp[0].x - piv.x, gp[0].z - piv.z), `${v.lying}: the ground stain beside the bite`).toBeLessThan(0.2)
        // the ground stain spreads out from under the neck on the open side (artist, 2026-12-20): every human's shows
        // from in front (game-180) and from game-090 (re-aimed on main's art 2026-12-20: seen 0.67-1.00 / 0.67-1.00);
        // from game-270 his own body covers it (the hero's shows), from game-000 his back
        if (view === 180) expect(groundSeen, `${v.lying}: the ground stain from game-180`).toBeGreaterThan(0.5)
        if (view === 90) expect(groundSeen, `${v.lying}: the ground stain from game-090`).toBeGreaterThan(v.lying === 'fang-soldier' ? 0.3 : 0.5)
        if (!/worker/.test(v.lying)) { rig.hide(); continue } // the strip's views: measured on the villagers
        if (view === 0) expect(now, `${v.lying} game-000`).toBe(0) // if this fails, his back no longer covers it: drop this line
        else expect(now, `${v.lying} game-${view}`).toBeGreaterThan(0.1)
        body.rotation.y = r0; body.position.copy(p0)
        rig.hide()
      }
    }
  }, 600_000)
})
