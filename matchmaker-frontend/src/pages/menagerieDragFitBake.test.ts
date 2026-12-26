// Of Fire and Fang step 6 review round 3 (cto): the drag fit ran at load, a 0.5-4 s main-thread task on a real body.
// It is baked now (menagerieDragFit.json) and the game only reads it. Here: the bake is complete and well formed, a
// baked fit is the fit it was baked from (the skinned test figure), and, with the art at hand (ART_DIR: a folder with
// characters/<lying>.glb and characters/bodies/<body>.glb), the fit run on the real bodies matches the bake.
// scripts/drag-fit.sh <art dir> re-bakes (BAKE_FIT=1) after a victim or its dragged pose is re-baked.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import FITS from './menagerieDragFit.json'
import LOCK from '../../art.lock?raw'
import { FANG_DRAG_VICTIMS } from './menagerieLogic'
import { FIT_MAX_CORE, FLAT_MAX, bakeOf, fitDragPose, fitFromBake, type DragFit, type FitBake } from './menagerieDragFit'
import { VictimRig } from './menagerieVictim'
import { BUTTONS, bakedDrag, makeSkinnedRig, skinnedFigure } from './menagerieVictim.testkit'

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const ART = env.ART_DIR
const BAKE = env.BAKE_FIT === '1'
const BAKES = FITS.victims as Record<string, FitBake | null | undefined>
type Fs = { readFileSync(p: string): Uint8Array; writeFileSync(p: URL, s: string): void }
const nodeFs = async () => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs

const fitOf = (v: VictimRig) => (v as unknown as { fit: DragFit | null }).fit
const floorOf = (v: VictimRig) => (v as unknown as { floor: { mesh: THREE.SkinnedMesh; idx: Int32Array } | null }).floor
/** the largest turn (rad) between two fits' bone rotations, and the hips' largest matrix difference */
function diff(a: DragFit, b: DragFit) {
  let turn = 0, hips = 0
  a.q.forEach((q, i) => { // not angleTo: a rotation 1e-7 off unit length reads as 1e-3 rad there
    const r = q.clone().normalize().invert().multiply(b.q[i].clone().normalize())
    turn = Math.max(turn, 2 * Math.atan2(Math.hypot(r.x, r.y, r.z), Math.abs(r.w)))
  })
  a.hips.elements.forEach((x, i) => { hips = Math.max(hips, Math.abs(x - b.hips.elements[i])) })
  return { turn, hips }
}

/** the sha256 art.lock lists for `file` (e.g. characters/fang-worker.glb), or null */
function pinned(file: string): string | null {
  const re = new RegExp(`(^|[\\s/])${file.replace(/[.]/g, '\\.')}(\\s|$)`)
  const line = LOCK.split('\n').find((l) => re.test(l))
  return line?.match(/\b[0-9a-f]{64}\b/)?.[0] ?? null
}

describe('the baked drag fits (menagerieDragFit.json)', () => {
  it.skipIf(BAKE)('every bake is of the art art.lock pins (cto re-review: the man\'s came from a stale cache; live he fell back to a one-frame swap)', () => {
    let n = 0
    for (const k of FANG_DRAG_VICTIMS) {
      const b = BAKES[k.lying]
      if (!b) continue
      n++
      expect(b.sha256.lying, `characters/${k.lying}.glb: re-run scripts/drag-fit.sh`).toBe(pinned(`characters/${k.lying}.glb`))
      expect(b.sha256.drag, `characters/bodies/${k.body}.glb: re-run scripts/drag-fit.sh`).toBe(pinned(`characters/bodies/${k.body}.glb`))
    }
    expect(n).toBeGreaterThanOrEqual(2)
    expect(pinned('characters/no-such-model.glb')).toBe(null)
  })

  it.skipIf(BAKE)('every drag victim has its entry: a fit (named bones, hips first, unit rotations, core within FIT_MAX_CORE) or none', () => {
    for (const k of FANG_DRAG_VICTIMS) {
      expect(BAKES, k.lying).toHaveProperty([k.lying])
      const b = BAKES[k.lying]
      if (!b) continue
      expect(b.body).toBe(k.body)
      expect(b.bones[0]).toMatch(/Hips$/)
      expect(b.q.length).toBe(b.bones.length)
      for (const q of b.q) expect(Math.hypot(...q)).toBeCloseTo(1, 5)
      expect(b.hips.length).toBe(16)
      expect(b.core).toBeLessThanOrEqual(FIT_MAX_CORE)
      expect(b.sha256.lying).toMatch(/^[0-9a-f]{64}$/)
      expect(b.floor!.idx.length).toBeGreaterThan(32)
      expect(b.floor!.idx.length).toBeLessThanOrEqual(128)
    }
    // the man and the girl at least blend
    expect(BAKES['fang-worker']).toBeTruthy()
    expect(BAKES['fang-worker-girl']).toBeTruthy()
  })

  it.skipIf(BAKE)('every bone of every fit lies on its dragged pose (art review of 45dc6619: the man a plank on his boots, his hips 28 cm off; the hero\'s neck over the grip, a red shard 1 m up, his hips 71 cm off)', () => {
    for (const k of FANG_DRAG_VICTIMS) {
      const b = BAKES[k.lying]
      if (!b) continue
      for (const [bone, rms] of Object.entries(b.perBone)) expect(rms, `${k.lying} ${bone}`).toBeLessThan(0.15)
      expect(b.rms, k.lying).toBeLessThan(FLAT_MAX)
    }
  })

  it('a baked fit is the fit (the skinned figure): same bones, rotations and hips; another dragged pose or skeleton: none', () => {
    const v = makeSkinnedRig()
    const fit = fitOf(v)!
    expect(fit).toBeTruthy()
    const drag = bakedDrag().geometry
    const bake = JSON.parse(JSON.stringify(bakeOf(fit, 'test-drag', drag, { lying: '0'.repeat(64), drag: '0'.repeat(64) }))) as FitBake
    const back = fitFromBake(skinnedFigure().root, bake, drag)!
    expect(back.bones.map((b) => b.name)).toEqual(fit.bones.map((b) => b.name))
    const d = diff(back, fit)
    expect(d.turn).toBeLessThan(1e-5)
    expect(d.hips).toBeLessThan(1e-5)
    expect(fitFromBake(skinnedFigure().root, bake, bakedDrag(1.8).geometry)).toBe(null) // a re-baked dragged pose
    const root = skinnedFigure().root
    root.getObjectByName(bake.bones[3])!.name = 'renamed'
    expect(fitFromBake(root, bake, drag)).toBe(null)
  })

  it('a rig reads its bake (no fit at load: well under a frame\'s worth of the 50 ms budget) and blends as the fitted one', () => {
    const fitted = makeSkinnedRig()
    const bake = bakeOf(fitOf(fitted)!, 'test-drag', bakedDrag().geometry, { lying: '0'.repeat(64), drag: '0'.repeat(64) })
    BAKES['test-baked'] = bake
    try {
      const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown, d?: THREE.Object3D) => VictimRig
      const { root, clips } = skinnedFigure()
      const box = new THREE.Box3().setFromObject(root, true)
      const v = new Rig(root, clips, { model: 'test-baked', height: box.max.y - box.min.y, buttons: { ...BUTTONS, 'hide-release': 'drop' } }, bakedDrag())
      expect(v.fitInfo.baked).toBe(true)
      expect(v.fitRms).toBeCloseTo(fitted.fitRms, 5)
      expect(diff(fitOf(v)!, fitOf(fitted)!).turn).toBeLessThan(1e-5)
      expect(v.fitInfo.ms).toBeLessThan(Math.max(5, fitted.fitInfo.ms / 10))
      // no bake for a body: no fit, no time spent (the swap is one frame)
      const none = new Rig(skinnedFigure().root, clips, { model: 'no-bake', height: 1.7, buttons: { ...BUTTONS, 'hide-release': 'drop' } }, bakedDrag())
      expect(none.fitRms).toBe(Infinity)
      // a bake that no longer fits its body (re-pinned art not re-baked): no fit, and one warning per body, not per load
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        for (let i = 0; i < 2; i++) {
          const stale = new Rig(skinnedFigure().root, clips, { model: 'test-baked', height: 1.7, buttons: { ...BUTTONS, 'hide-release': 'drop' } }, bakedDrag(1.8))
          expect(stale.fitRms).toBe(Infinity)
        }
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0][0])).toMatch(/test-baked.*drag-fit\.sh/)
      } finally { warn.mockRestore() }
    } finally { delete BAKES['test-baked'] }
  })
})

/** a GLB without its textures (node has no image decoding): the geometry, skeleton and clips */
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
const sha = async (b: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)), (x) => x.toString(16).padStart(2, '0')).join('')

describe.skipIf(!ART)('the real bodies (ART_DIR)', () => {
  const load = async (k: (typeof FANG_DRAG_VICTIMS)[number], fitAtLoad: boolean) => {
    const fs = await nodeFs()
    const lying = fs.readFileSync(`${ART}/characters/${k.lying}.glb`), drag = fs.readFileSync(`${ART}/characters/bodies/${k.body}.glb`)
    const [g, d] = await Promise.all([parse(lying), parse(drag)])
    const spec = { model: k.lying, height: k.height, buttons: { ...BUTTONS, 'hide-release': 'drop' as const }, fitAtLoad }
    const rig = await VictimRig.load('a', spec, 'b', { loadAsync: async (u: string) => (u === 'a' ? g : d) })
    return { rig, sha256: { lying: await sha(lying), drag: await sha(drag) }, geo: d }
  }

  it.skipIf(!BAKE)('bakes them (scripts/drag-fit.sh)', async () => {
    const victims: Record<string, FitBake | null> = {}
    for (const k of FANG_DRAG_VICTIMS) {
      const { rig, sha256, geo } = await load(k, true)
      const fit = fitOf(rig)
      let mesh: THREE.Mesh | undefined
      geo.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
      geo.scene.updateMatrixWorld(true)
      const fl = floorOf(rig)
      victims[k.lying] = fit && mesh && fl ? { ...bakeOf(fit, k.body, mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), sha256), floor: { vertices: fl.mesh.geometry.getAttribute('position').count, idx: Array.from(fl.idx) } } : null
      console.log(k.lying, fit ? `rms ${fit.rms.toFixed(4)} core ${fit.core.toFixed(4)}` : `no usable fit (core ${rig.fitInfo.core.toFixed(3)})`, `${rig.fitInfo.ms.toFixed(0)} ms`)
    }
    const about = 'the Menagerie drag victims\' skeletons fitted to their dragged poses (menagerieDragFit fitDragPose: bone names, dragged local rotations, the hips\' world in the dragged frame), per lying model; null: no usable fit (a one-frame swap). Baked by scripts/drag-fit.sh <art dir>; re-run after a victim or its dragged pose is re-baked'
    ;(await nodeFs()).writeFileSync(new URL('./menagerieDragFit.json', import.meta.url), JSON.stringify({ about, victims }) + '\n')
  }, 300_000)

  it.skipIf(BAKE)('the fit run on each real body is the bake (same art), and the rig reads the bake in under 50 ms', async () => {
    for (const k of FANG_DRAG_VICTIMS) {
      const bake = BAKES[k.lying]
      const ran = await load(k, true), read = await load(k, false)
      expect(ran.sha256, `${k.lying}: the art changed, re-run scripts/drag-fit.sh`).toEqual(bake ? bake.sha256 : ran.sha256)
      const a = fitOf(ran.rig), b = fitOf(read.rig)
      expect(!!a, k.lying).toBe(!!bake)
      expect(!!b, k.lying).toBe(!!bake)
      if (!a || !b) continue
      const d = diff(a, b)
      expect(d.turn, k.lying).toBeLessThan(1e-4)
      expect(d.hips, k.lying).toBeLessThan(1e-4)
      expect(read.rig.fitInfo.baked).toBe(true)
      expect(Array.from(floorOf(read.rig)!.idx), k.lying).toEqual(Array.from(floorOf(ran.rig)!.idx)) // the baked floor points
      expect(read.rig.fitInfo.ms, k.lying).toBeLessThan(50)
    }
  }, 300_000)
})

// fitDragPose is imported so a rename breaks this file too (the bake runs it through the rig)
void fitDragPose
