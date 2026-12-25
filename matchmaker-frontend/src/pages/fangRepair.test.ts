// Of Fire and Fang repairs brief 12, fixes 4 and 5 (ART_DIR: characters/fang-worker[-girl].glb and characters/game/...):
// the mallet's head stays 8 cm clear of the villager's head and neck in every frame, and from anywhere in the loop he
// steps back to idle without a foot sliding on the ground. Played by a real mixer on the graph's own route and fades.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { bodyGraphDef, compile, route } from './animGraph'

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
/** the mallet's vertices on its head: the thick end of the haft's axis (its bone's own frame: the haft runs along x) */
function malletHead(g: GLTF): { mesh: THREE.SkinnedMesh; verts: number[] }[] {
  return heldBy(g, /prop_mallet$/).map(({ mesh, verts }) => {
    const b = new THREE.Box3(), p = verts.map((i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i))
    p.forEach((v) => b.expandByPoint(v))
    // the haft is the longest extent; the head is what stands well off the haft's line
    const haftEnd = p.map((v, i) => ({ v, i })), size = b.getSize(new THREE.Vector3()), ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z'
    const others = (['x', 'y', 'z'] as const).filter((a) => a !== ax)
    const ends = [b.min[ax], b.max[ax]].map((e) => haftEnd.filter(({ v }) => Math.abs(v[ax] - e) < size[ax] * 0.3))
    const spread = (s: typeof haftEnd) => { const bb = new THREE.Box3(); s.forEach(({ v }) => bb.expandByPoint(v)); const z = bb.getSize(new THREE.Vector3()); return Math.max(...others.map((a) => z[a])) }
    const head = spread(ends[0]) > spread(ends[1]) ? ends[0] : ends[1]
    return { mesh, verts: head.map(({ i }) => verts[i]) }
  })
}
const T = new THREE.Triangle(), Q = new THREE.Vector3()
/** the smallest distance between the mallet's head and the villager's head and neck, as posed */
function clearance(hd: { mesh: THREE.SkinnedMesh; verts: number[] }[], face: Skin[]): number {
  const pts = hd.flatMap((h) => h.verts.map((i) => world(h.mesh, i)))
  let best = Infinity
  // the mallet's faces are flat and wide: its points alone would miss a chin over the middle of one
  const mid = new THREE.Vector3(); pts.forEach((p) => mid.addScaledVector(p, 1 / pts.length))
  const all = [...pts, mid, ...pts.map((p) => p.clone().lerp(mid, 0.5))]
  for (const f of face) for (let k = 0; k < f.tris.length; k += 3) {
    T.a.copy(world(f.mesh, f.tris[k])); T.b.copy(world(f.mesh, f.tris[k + 1])); T.c.copy(world(f.mesh, f.tris[k + 2]))
    for (const p of all) { const d = T.closestPointToPoint(p, Q).distanceTo(p); if (d < best) best = d }
  }
  return best
}

const BODIES = ['fang-worker.glb', 'fang-worker-girl.glb', 'game/fang-worker.glb', 'game/fang-worker-girl.glb']
describe.skipIf(!ART)('repair on the real art (ART_DIR)', () => {
  for (const file of BODIES) {
    it(`${file}: the mallet's head keeps 8 cm from the head and neck in every frame`, async () => {
      const g = await load(file), mx = new THREE.AnimationMixer(g.scene), c = clipOf(g, 'repair'), a = mx.clipAction(c)
      a.play()
      const hd = malletHead(g), face = heldBy(g, /(Head|Neck)$/)
      expect(hd.flatMap((h) => h.verts).length).toBeGreaterThan(8)
      let min = Infinity, at = 0
      for (let f = 0; f < Math.round(c.duration * 30); f++) {
        mx.setTime(f / 30); g.scene.updateMatrixWorld(true)
        const d = clearance(hd, face)
        if (d < min) { min = d; at = f / 30 }
      }
      console.log(`${file}: mallet to face ${(min * 100).toFixed(1)} cm at ${at.toFixed(2)} s`)
      expect(min).toBeGreaterThanOrEqual(0.08)
    }, 60000)

    it(`${file}: from anywhere in the loop he steps back to idle: a foot on the ground stays put, the front one lifts`, async () => {
      const g = await load(file), names = g.animations.map((a) => a.name), graph = compile(bodyGraphDef('human', (c) => names.includes(c)))
      const way = route(graph, 'repair', 'idle')
      expect(way).toEqual(['repair', 'repair~idle', 'idle'])
      const end = clipOf(g, 'repair-end'), loop = clipOf(g, 'repair')
      expect(end.duration).toBeGreaterThanOrEqual(0.3 - 1e-3); expect(end.duration).toBeLessThanOrEqual(0.4 + 1e-3)
      const fade = (a: number, b: number) => graph.fade[graph.ids[way[a]] * graph.n + graph.ids[way[b]]]
      const feet = ['Left', 'Right'].map((s) => ({ s, ankle: bone(g, `${s}Foot`), ball: bone(g, `${s}ToeBase`) })), v = new THREE.Vector3()
      let slide = 0, step = 0; const lift: Record<string, number> = { Left: Infinity, Right: Infinity }
      for (let from = 0; from < loop.duration; from += 0.15) {
        const mx = new THREE.AnimationMixer(g.scene), A = mx.clipAction(loop), B = mx.clipAction(end), C = mx.clipAction(clipOf(g, 'idle')), DT = 1 / 60
        C.play(); mx.update(0); g.scene.updateMatrixWorld(true)
        const rest = feet.map((f) => [f.ankle.getWorldPosition(v).y, f.ball.getWorldPosition(v).y])
        C.stop(); A.play(); A.time = from; mx.update(0)
        const down: (THREE.Vector3 | null)[] = [null, null], top = [0, 0]; let last: THREE.Vector3[] | null = null
        for (let t = -0.1; t < end.duration + 0.5; t += DT) {
          if (t >= 0 && !B.isRunning() && t < DT) { B.reset().setLoop(THREE.LoopOnce, 1).play(); B.clampWhenFinished = true; A.crossFadeTo(B, fade(0, 1), false) }
          if (t >= end.duration && t < end.duration + DT) { C.reset().play(); B.crossFadeTo(C, fade(1, 2), false) }
          mx.update(DT); g.scene.updateMatrixWorld(true)
          const now = feet.map((f) => f.ankle.getWorldPosition(new THREE.Vector3()))
          feet.forEach((f, i) => {
            const up = now[i].y - rest[i][0]; top[i] = Math.max(top[i], up)
            if (up > 0.012 || f.ball.getWorldPosition(v).y - rest[i][1] > 0.012) { down[i] = null; return } // off the ground
            down[i] ??= now[i].clone()
            slide = Math.max(slide, Math.hypot(now[i].x - down[i]!.x, now[i].z - down[i]!.z))
          })
          if (last) for (const [i, p] of now.entries()) step = Math.max(step, p.distanceTo(last[i]))
          last = now
        }
        feet.forEach((f, i) => { lift[f.s] = Math.min(lift[f.s], top[i]) })
        mx.stopAllAction()
      }
      console.log(`${file}: slide ${(slide * 100).toFixed(2)} cm, front foot lifts ${(lift.Left * 100).toFixed(1)} cm, fastest ${(step * 100).toFixed(1)} cm a frame`)
      expect(slide).toBeLessThan(0.02)
      expect(lift.Left).toBeGreaterThanOrEqual(0.04)
      expect(step).toBeLessThan(0.06) // nothing pops (3.6 m/s)
    }, 60000)
  }
})
