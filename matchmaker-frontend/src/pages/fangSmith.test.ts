// Of Fire and Fang villager skills brief 10 and 11: the smith's clip and hammer on the real art (ART_DIR), and the way in
// and out made at load from the repair's own steps (animGraph.ts smithWays).
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { bodyGraphDef, compile, route, smithWays } from './animGraph'

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const ART = env.ART_DIR
type Fs = { readFileSync(p: string): Uint8Array }
/** the model without its textures (Node has no image decoder) */
async function load(file: string): Promise<GLTF> {
  const bytes = ((await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs).readFileSync(`${ART}/characters/${file}`)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), len = dv.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len)))
  delete json.textures; delete json.images; delete json.samplers
  json.materials = (json.materials ?? []).map((m: { name?: string }) => ({ name: m.name }))
  const js = new TextEncoder().encode(JSON.stringify(json)), pad = (4 - (js.length % 4)) % 4, rest = bytes.subarray(20 + len)
  const out = new Uint8Array(20 + js.length + pad + rest.length), ov = new DataView(out.buffer)
  out.set(bytes.subarray(0, 12)); ov.setUint32(8, out.length, true); ov.setUint32(12, js.length + pad, true); ov.setUint32(16, 0x4e4f534a, true)
  out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + pad); out.set(rest, 20 + js.length + pad)
  return new Promise((res, rej) => new GLTFLoader().parse(out.buffer, '', res, rej))
}
const clipOf = (g: GLTF, name: string) => g.animations.find((a) => a.name === name)!
const bone = (g: GLTF, tail: string) => { let b: THREE.Object3D | undefined; g.scene.traverse((o) => { if (new RegExp(`${tail}$`).test(o.name) && !b) b = o }); return b! }

type Skin = { mesh: THREE.SkinnedMesh; verts: number[]; tris: number[] }
/** the vertices (and their triangles) mostly held by bones whose name matches */
function heldBy(g: GLTF, re: RegExp): Skin[] {
  const out: Skin[] = []
  g.scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight'), idx = m.geometry.getIndex()!, on = new Set<number>()
    for (let i = 0; i < si.count; i++) {
      let w = 0
      for (let k = 0; k < 4; k++) if (re.test(m.skeleton.bones[si.getComponent(i, k)].name)) w += sw.getComponent(i, k)
      if (w > 0.5) on.add(i)
    }
    const tris: number[] = []
    for (let k = 0; k < idx.count; k += 3) { const t = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)]; if (t.every((i) => on.has(i))) tris.push(...t) }
    if (on.size) out.push({ mesh: m, verts: [...on], tris })
  })
  return out
}
const world = (m: THREE.SkinnedMesh, i: number) => m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld)

describe('smithWays', () => {
  const src = () => ['repair-in', 'repair', 'repair-end', 'smith'].map((n) => new THREE.AnimationClip(n, 1, [
    new THREE.VectorKeyframeTrack('prop_mallet.scale', [0, 1], [0, 0, 0, 1, 1, 1]), new THREE.VectorKeyframeTrack('prop_mallet.position', [0, 1], [1, 2, 3, 1, 2, 3]), new THREE.VectorKeyframeTrack('Hips.position', [0, 1], [0, 1, 0, 0, 1, 0])]))
  it('copies the repair\'s steps with the hammer in the mallet\'s place and the mallet hidden; the repair stays as it was', () => {
    const clips = smithWays(src())
    expect(clips.map((c) => c.name)).toEqual(['repair-in', 'repair', 'repair-end', 'smith', 'smith-in', 'smith-end'])
    const c = clips[4], at = (n: string) => c.tracks.filter((t) => t.name === n)
    expect(c.tracks.map((t) => t.name).sort()).toEqual(['Hips.position', 'prop_hammer.position', 'prop_hammer.scale', 'prop_mallet.scale'])
    expect([...at('prop_hammer.scale')[0].values]).toEqual([0, 0, 0, 1, 1, 1]); expect([...at('prop_mallet.scale')[0].values]).toEqual([0, 0, 0, 0, 0, 0])
    expect(clips[0].tracks.map((t) => t.name)).toEqual(['prop_mallet.scale', 'prop_mallet.position', 'Hips.position']); expect([...clips[0].tracks[0].values]).toEqual([0, 0, 0, 1, 1, 1])
    expect(smithWays(clips)).toHaveLength(6) // once
  })
  it('leaves a body without a smith clip alone', () => expect(smithWays(src().slice(0, 3))).toHaveLength(3))
})

const BODIES = ['fang-worker.glb', 'fang-worker-girl.glb', 'game/fang-worker.glb', 'game/fang-worker-girl.glb']
/** the anvil from where he stands (brief 5 and 10): the face 0.70 up, its middle 0.67 ahead */
const FACE = new THREE.Box3(new THREE.Vector3(-0.2, 0, 0.61), new THREE.Vector3(0.2, 0.7, 0.73))
describe.skipIf(!ART)('smith on the real art (ART_DIR)', () => {
  for (const file of BODIES) {
    const ready = async () => { const g = await load(file); smithWays(g.animations); return g }
    it(`${file}: two blows meet the anvil's face; the body works, the feet and the tongs' hand stay`, async () => {
      const g = await ready(), mx = new THREE.AnimationMixer(g.scene), c = clipOf(g, 'smith'), rep = mx.clipAction(clipOf(g, 'repair')), P = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
      const foot = ['LeftFoot', 'RightFoot'].map((n) => bone(g, n)), left = bone(g, 'LeftHandMiddle1'), hips = bone(g, 'Hips'), chest = bone(g, 'Spine2'), ham = bone(g, 'prop_hammer'), mal = bone(g, 'prop_mallet')
      rep.play(); mx.update(0); g.scene.updateMatrixWorld(true)
      const stood = foot.map(P); mx.stopAllAction()
      const held = heldBy(g, /prop_hammer$/), head = heldBy(g, /(Head|Neck)$/); expect(held).toHaveLength(1)
      const tris = held[0].tris.length / 3; expect(tris).toBeLessThanOrEqual(80); expect(tris).toBeGreaterThan(20)
      mx.clipAction(c).play()
      const n = Math.round(c.duration * 60), low: { y: number; p: THREE.Vector3 }[] = [], L: THREE.Vector3[] = [], H = new THREE.Box3(), C = new THREE.Box3()
      let slide = 0, face = Infinity, own = Infinity
      for (let f = 0; f < n; f++) {
        mx.setTime(f / 60); g.scene.updateMatrixWorld(true)
        const pts = held[0].verts.map((i) => world(held[0].mesh, i)), y = Math.min(...pts.map((p) => p.y)), at = pts.filter((p) => p.y < y + 0.004)
        low.push({ y, p: at.reduce((a, p) => a.addScaledVector(p, 1 / at.length), new THREE.Vector3()) })
        foot.forEach((b, i) => { slide = Math.max(slide, P(b).distanceTo(stood[i])) }); L.push(P(left)); H.expandByPoint(P(hips)); C.expandByPoint(P(chest))
        expect(ham.getWorldScale(new THREE.Vector3()).x).toBeGreaterThan(0.001); expect(mal.scale.x).toBeLessThan(1e-3)
        if (f % 3 === 0) for (const h of head) for (const i of h.verts) { const v = world(h.mesh, i); face = Math.min(face, FACE.distanceToPoint(v)); for (const p of pts) own = Math.min(own, p.distanceTo(v)) }
      }
      const blows = low.map((_, i) => i).filter((i) => low[i].y <= low[(i + n - 1) % n].y && low[i].y < low[(i + 1) % n].y && Math.max(...Array.from({ length: 16 }, (_, k) => low[(i + n - 1 - k) % n].y)) - low[i].y > 0.15)
      const flex = Math.max(...L.map((p) => Math.max(...L.map((q) => p.distanceTo(q)))))
      console.log(`${file}: blows at ${blows.map((i) => (i / 60).toFixed(2)).join(' and ')} s, ${blows.map((i) => `${low[i].p.z.toFixed(3)} ahead ${(-low[i].p.x).toFixed(3)} right ${low[i].y.toFixed(3)} up`).join('; ')}; ankles ${(slide * 100).toFixed(2)} cm, tongs hand ${(flex * 100).toFixed(2)} cm, head ${(face * 100).toFixed(1)} cm from the anvil and ${(own * 100).toFixed(1)} from the hammer, hammer ${tris} tris`)
      expect(blows).toHaveLength(2)
      expect(blows[0] / 60).toBeCloseTo(0.5, 1); expect(blows[1] / 60).toBeCloseTo(1.0, 1)
      expect(c.duration - blows[1] / 60 + 0.05).toBeGreaterThan(0.5) // then he looks at the work
      for (const i of blows) { expect(Math.abs(low[i].p.z - 0.67)).toBeLessThan(0.03); expect(-low[i].p.x).toBeGreaterThanOrEqual(-0.01); expect(-low[i].p.x).toBeLessThanOrEqual(0.15); expect(low[i].y).toBeGreaterThan(0.69); expect(low[i].y).toBeLessThan(0.725) }
      expect(slide).toBeLessThan(0.01); expect(flex).toBeLessThanOrEqual(0.03); expect(face).toBeGreaterThanOrEqual(0.3); expect(own).toBeGreaterThanOrEqual(0.07)
      expect(H.getSize(new THREE.Vector3()).length()).toBeGreaterThan(0.06); expect(C.getSize(new THREE.Vector3()).length()).toBeGreaterThan(0.1) // no still body under a moving arm
    }, 120000)

    it(`${file}: he steps up to the anvil and back: a foot on the ground stays put, the hammer is there full size or not at all, the mallet never`, async () => {
      const g = await ready(), names = g.animations.map((a) => a.name), graph = compile(bodyGraphDef('human', (c) => names.includes(c))), DT = 1 / 60, ham = bone(g, 'prop_hammer'), mal = bone(g, 'prop_mallet')
      const feet = ['Left', 'Right'].map((s) => ({ ankle: bone(g, `${s}Foot`), ball: bone(g, `${s}ToeBase`) })), P = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()), full = 1
      for (const [from, to] of [['idle', 'smith'], ['smith', 'idle']]) {
        const way = route(graph, from, to); expect(way).toEqual([from, `${from}~${to}`, to])
        const names3 = way.map((s) => graph.clips[graph.clip[graph.ids[s]]]), fade = (a: number, b: number) => graph.fade[graph.ids[way[a]] * graph.n + graph.ids[way[b]]]
        expect(names3[1]).toBe(from === 'idle' ? 'smith-in' : 'smith-end')
        let slide = 0, step = 0, bad = 0, who = ''; const src = clipOf(g, from), mid = clipOf(g, names3[1])
        for (let at = 0; at < src.duration; at += src.duration / 8) {
          const mx = new THREE.AnimationMixer(g.scene), [A, B, C] = names3.map((n) => mx.clipAction(clipOf(g, n)))
          const I = mx.clipAction(clipOf(g, 'idle')); I.play(); mx.update(0); g.scene.updateMatrixWorld(true); const rest = feet.map((f) => [P(f.ankle).y, P(f.ball).y]); I.stop()
          A.reset().play(); A.time = at; mx.update(0); g.scene.updateMatrixWorld(true)
          const down: (THREE.Vector3 | null)[] = [null, null]; let last: THREE.Vector3[] | null = null, k = 0, partial = 0
          for (let t = 0; t < mid.duration + 0.4; t += DT, k++) {
            if (k === 1) { B.reset().setLoop(THREE.LoopOnce, 1).play(); B.clampWhenFinished = true; A.crossFadeTo(B, fade(0, 1), false) }
            if (t - DT >= mid.duration && !C.isRunning()) { C.reset().play(); B.crossFadeTo(C, fade(1, 2), false) }
            mx.update(DT); g.scene.updateMatrixWorld(true)
            const s = ham.scale.x / full; if (s > 0.005 && s < 0.98 * Math.max(...[ham.scale.x, 0.99])) partial++
            if (mal.scale.x > 0.005) bad++
            const now = feet.map((f) => P(f.ankle))
            feet.forEach((f, i) => { if (now[i].y - rest[i][0] > 0.012 || P(f.ball).y - rest[i][1] > 0.012) { down[i] = null; return } down[i] ??= now[i].clone(); slide = Math.max(slide, Math.hypot(now[i].x - down[i]!.x, now[i].z - down[i]!.z)) })
            const body = [bone(g, 'Hips'), bone(g, 'Head')].map(P); if (last) body.forEach((p, i) => { const d = p.distanceTo(last![i]); if (d > step) { step = d; who = `${i ? 'head' : 'hips'}, left at ${at.toFixed(2)}, ${t.toFixed(2)} s in` } }); last = body
          }
          expect(partial, `${way[1]} from ${at.toFixed(2)}`).toBeLessThanOrEqual(1); mx.stopAllAction()
        }
        console.log(`${file} ${way.join(' > ')}: slide ${(slide * 100).toFixed(2)} cm, hips and head at most ${(step * 100).toFixed(1)} cm a frame (${who})`)
        expect(slide).toBeLessThan(0.02); expect(bad).toBe(0); expect(step).toBeLessThan(0.06) // as the repair: nothing pops (3.6 m/s)
      }
    }, 120000)
  }
  it('both game files keep 10 KB of room under their 680,000 B cap', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
    for (const f of ['fang-worker', 'fang-worker-girl']) { const n = fs.readFileSync(`${ART}/characters/game/${f}.glb`).length; console.log(`${f}: ${680000 - n} B free`); expect(680000 - n).toBeGreaterThanOrEqual(10240) }
  })
})
