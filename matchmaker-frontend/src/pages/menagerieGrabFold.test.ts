// Of Fire and Fang (live check of d2ff5b85): Feed -> Stand still -> Drag body. At the grab the body jackknifed in the
// lying -> dragged blend (SWAP_S): each joint slerped from the one pose to the other arcs through a fold, so the hips
// stayed low while the legs and the torso rose 30-40 cm for 0.2-0.3 s, on the first grab and on the re-grab. Here,
// through each grab's blend (and the let-go's): the highest leg and torso points stay within 8 cm of the higher end
// pose's, and the feet and the head (the far ends) within 8 cm of their end heights, blended.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GRAB } from './menagerieVictimLogic'
import { FANG_DRAG_VICTIMS, RELEASE_S } from './menagerieLogic'
import { profileAt, regionPoints, underProfile, VictimRig } from './menagerieVictim'
import { BUTTONS, figure, handsAt, makeSkinnedRig } from './menagerieVictim.testkit'
import LETGO from './menagerieLetGo.json'

const BODY = { pelvis: /Hips$/, chest: /Spine[12]$/, hem: /skirt_/ }
const LEG = /(UpLeg|Leg|Foot|Toe)[^/]*$/, TORSO = /(Spine|Neck|Head)[^/]*$/, ENDS = /(LeftFoot|RightFoot|Head)$/
type Part = { mesh: THREE.SkinnedMesh; leg: number[]; torso: number[]; ends: THREE.Object3D[]; body: Record<keyof typeof BODY, number[]> }
/** the skinned body's leg and torso points (by the bone that moves each most) and its far ends' bones */
function partsOf(v: VictimRig): Part {
  let mesh: THREE.SkinnedMesh | undefined
  v.object.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  const g = mesh!.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), bones = mesh!.skeleton.bones
  const leg: number[] = [], torso: number[] = [], body = { pelvis: [] as number[], chest: [] as number[], hem: [] as number[] }
  const n = g.getAttribute('position').count, step = Math.max(1, Math.floor(n / 1500))
  for (let i = 0; i < n; i += step) {
    let k = 0
    for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j
    const name = bones[si.getComponent(i, k)].name
    if (LEG.test(name)) leg.push(i); else if (TORSO.test(name)) torso.push(i)
    for (const k of Object.keys(BODY) as (keyof typeof BODY)[]) if (BODY[k].test(name)) body[k].push(i)
  }
  return { mesh: mesh!, leg, torso, ends: bones.filter((b) => ENDS.test(b.name)), body }
}
type Frame = { s: number; leg: number; torso: number; ends: number[]; low: Record<keyof typeof BODY, number> }
function frame(p: Part, s: number): Frame {
  p.mesh.updateMatrixWorld(true)
  const v = new THREE.Vector3(), top = (idx: number[]) => Math.max(...idx.map((i) => p.mesh.getVertexPosition(i, v).applyMatrix4(p.mesh.matrixWorld).y))
  const low = (idx: number[]) => (idx.length ? Math.min(...idx.map((i) => p.mesh.getVertexPosition(i, v).applyMatrix4(p.mesh.matrixWorld).y)) : 0) // world y: the ground is 0
  return { s, leg: top(p.leg), torso: top(p.torso), ends: p.ends.map((b) => b.getWorldPosition(v).y), low: { pelvis: low(p.body.pelvis), chest: low(p.body.chest), hem: low(p.body.hem) } }
}
/** how far a blend's frames rose over its end poses (`lying`, and its frame nearest the dragged pose) */
function rise(lying: Frame, blend: Frame[]) {
  expect(blend.length, 'the blend runs').toBeGreaterThan(5)
  const held = blend.reduce((a, b) => (b.s > a.s ? b : a))
  const over = (k: 'leg' | 'torso') => Math.max(...blend.map((f) => f[k] - Math.max(lying[k], held[k])))
  const ends = Math.max(...blend.map((f) => Math.max(...f.ends.map((y, i) => y - ((1 - f.s) * lying.ends[i] + f.s * held.ends[i])))))
  // the pelvis, the chest and a skirt's hem: their lowest points no higher over the ground than at either end
  const body = Math.max(...blend.map((f) => Math.max(...(Object.keys(BODY) as (keyof typeof BODY)[]).map((k) => f.low[k] - Math.max(lying.low[k], held.low[k])))))
  // the pelvis and a hem on the ground, easing onto the dragged mesh's underside under them at the hand-over (a few
  // cm up there): a32287d7 had her pelvis 16 cm up halfway, 31 cm at the hand-over
  const down = Math.max(...blend.map((f) => Math.max(...(['pelvis', 'hem'] as const).map((k) => f.low[k] - ((1 - f.s) * lying.low[k] + f.s * held.low[k])))))
  return { leg: over('leg'), torso: over('torso'), ends, body, down, handover: Math.max(held.low.pelvis - lying.low.pelvis, held.low.hem - lying.low.hem) }
}
const place = (actor: THREE.Object3D, x: number, z: number, yaw: number) => { actor.position.set(x, 0, z); actor.rotation.y = yaw; actor.updateMatrixWorld(true) }
const world = (actor: THREE.Object3D, at: readonly number[]) => new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(actor.matrixWorld).toArray()

/** Feed -> Stand still (as menagerieGrabFed.test.ts), then grab, drag, let go, twice: each blend's rise */
function grabTwice(v: VictimRig, feedS = 6) {
  const actor = figure(false), p = partsOf(v)
  expect(p.ends.length).toBe(3)
  const run = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) v.update(1 / 60, actor) }
  v.start('feed-kneel', 1, actor); run(1)
  v.start('feed', feedS, actor); run(feedS)
  v.start('feed-rise', 1, actor); run(1); v.end('feed-rise')
  run(0.5)
  const out: { what: string; leg: number; torso: number; ends: number; body: number; down: number; handover: number }[] = []
  for (const round of ['grab', 're-grab']) {
    // Drag body: the scene shuffles him onto the spot where the let-go crouch's hands are on its wrists
    const spot = { x: 0, z: 0, fx: 0, fz: 0 }
    expect(v.grabSpot(spot)).toBe(true)
    const rel = LETGO.grip['hide-release'], crouch = rel[Math.min(rel.length - 1, Math.round(RELEASE_S.drop * 60))]
    const yaw = Math.atan2(spot.fx, spot.fz)
    place(actor, 0, 0, yaw)
    const h = new THREE.Vector3(crouch[0], crouch[1], crouch[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    place(actor, spot.x - h.x, spot.z - h.z, yaw)
    v.start(GRAB, 1.367, actor)
    let lying: Frame | null = null
    const blend: Frame[] = []
    for (const at of [...LETGO.grip['hide-release']].reverse()) {
      handsAt(actor, world(actor, at)); v.update(1 / 60, actor)
      if (v.dragged.visible) {
        continue
      }
      if (v.swapShare === 0) lying = frame(p, 0); else blend.push(frame(p, v.swapShare))
    }
    expect(lying, 'lying before the hands close').not.toBeNull()
    out.push({ what: round, ...rise(lying!, blend) })
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    const back: Frame[] = []
    for (const at of LETGO.grip['hide-release']) {
      handsAt(actor, world(actor, at)); v.update(1 / 60, actor)
      if (!v.dragged.visible && v.swapShare > 0) back.push(frame(p, v.swapShare))
    }
    v.end('hide-release')
    for (let i = 0; i < 30; i++) { v.update(1 / 60, actor); if (v.swapShare > 0) back.push(frame(p, v.swapShare)) }
    out.push({ what: `${round}'s let-go`, ...rise(frame(p, 0), back) })
    run(1)
  }
  return out
}
function expectFlat(r: ReturnType<typeof grabTwice>, what = ['grab', "grab's let-go", 're-grab', "re-grab's let-go"]) {
  expect(r.map((x) => x.what)).toEqual(what)
  for (const x of r) {
    expect(x.leg, `${x.what}: legs`).toBeLessThan(0.08)
    expect(x.torso, `${x.what}: torso`).toBeLessThan(0.08)
    expect(x.ends, `${x.what}: feet / head`).toBeLessThan(0.08)
    expect(x.body, `${x.what}: pelvis / chest / hem off the ground`).toBeLessThan(0.03)
    expect(x.down, `${x.what}: pelvis / hem lifted on the way`).toBeLessThan(0.03)
    expect(x.handover, `${x.what}: pelvis / hem up at the hand-over`).toBeLessThan(0.1)
  }
}

const EXTRA: Record<string, 'feed' | 'drag' | 'drop' | 'cover'> = { [GRAB]: 'drag', 'feed-kneel': 'feed', 'feed-rise': 'feed' }
const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}

describe('the grab blend (live: the body jackknifed, legs and torso up, only the hips on the ground)', () => {
  it('the skinned test figure: flat through the grab, the re-grab and their let-gos', () => {
    expectFlat(grabTwice(makeSkinnedRig(EXTRA)))
  })
  it('a leg whose lying and dragged turns are far apart (slerped, it swings up through the air): it stays down', () => {
    const v = makeSkinnedRig(EXTRA)
    // the lying left leg turned 155 degrees back along the body, its foot on the ground: blended joint by joint from
    // there to the dragged pose's it swings up over the hips (feet 29 cm, legs 12 cm over both poses before the fix)
    const rest = (v as unknown as { rest: Map<THREE.Object3D, THREE.Quaternion> }).rest
    const [leg] = [...rest.keys()].filter((b) => /LeftUpLeg$/.test(b.name))
    rest.get(leg)!.setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(155))
    // the grabs only: lying like that the leg props the body up, so the let-go's lying end is no pose to blend to
    expectFlat(grabTwice(v).filter((x) => !/let-go/.test(x.what)), ['grab', 're-grab'])
  })
  it('a dragged bake thicker than the skin (the fit floats on its top, as on her dress): the pelvis stays down', () => {
    // the art review of a32287d7: her hips, chest and skirt floated ~20 cm as one plank through the blend
    expectFlat(grabTwice(makeSkinnedRig(EXTRA, 1.8)))
  })
})

describe('the blend hold helpers', () => {
  it('underProfile: the lowest point in each square under the body, sags and all (the hull bridges them)', () => {
    const at = [0, 0, 0, 0.05, -0.1, 0, 0.1, 0.3, 0, 0.19, 0, 0, 0.19, 0.5, 0, 0.3, -0.2, 0.3]
    const prof = underProfile(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), 0.1)
    expect([[0.02, 0], [0.15, 0], [0.25, 0], [0.25, 0.3], [0.05, 0.3]].map(([x, z]) => +profileAt(prof, x, z).toFixed(3))).toEqual([-0.1, -0.1, 0, -0.2, Infinity])
    expect(profileAt(new Float32Array([0, 0, 0.1, 0]), 1, 0)).toBe(Infinity)
  })
  it('regionPoints: the points the named bones move most, about n of them', () => {
    let mesh: THREE.SkinnedMesh | undefined
    makeSkinnedRig().object.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
    const idx = regionPoints(mesh!, /Hips$/, 20), si = mesh!.geometry.getAttribute('skinIndex')
    expect(idx.length).toBeGreaterThan(5); expect(idx.length).toBeLessThanOrEqual(20)
    for (const i of idx) expect(mesh!.skeleton.bones[si.getX(i)].name).toMatch(/Hips$/)
  })
})

// --- the real art (ART_DIR: characters/fang-worker.glb, characters/bodies/fang-drag-worker.glb) ----------------------
const ART = env.ART_DIR
type Fs = { readFileSync(p: string): Uint8Array }
const nodeFs = async () => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
/** a GLB without its textures (node has no image decoding) */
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

describe.skipIf(!ART)('the grab blend on the real art, after a full feed (ART_DIR; live: legs up 37 cm over both poses, her body a plank; his a plank on his boots)', () => {
  for (const id of ['worker', 'girl']) {
    it(`the ${id}: flat and down through the grab, the re-grab and their let-gos`, async () => {
      const fs = await nodeFs()
      const load = { loadAsync: async (p: string) => parse(fs.readFileSync(p)) }
      const who = FANG_DRAG_VICTIMS.find((x) => x.id === id)!
      const v = await VictimRig.load(`${ART}/characters/${who.lying}.glb`, { model: who.lying, height: who.height, buttons: { ...BUTTONS, 'hide-release': 'drop', ...EXTRA } },
        `${ART}/characters/bodies/${who.body}.glb`, load)
      expect(v.fitRms).toBeLessThan(Infinity) // the baked fit (menagerieDragFit.json) on this art
      const r = grabTwice(v, 12) // a full feed, as the review plays it (12 s)
      expectFlat(r)
      // the man (art review of 45dc6619): his fit lay as a plank from the grip to his boots, hips 9 cm up at the
      // hand-over (a shadow under them, only the boots down). Her skirt's hem rests on her bake's top (8 cm): hers only.
      if (id === 'worker') for (const x of r) expect(x.handover, `${x.what}: his pelvis up at the hand-over`).toBeLessThan(0.04)
    }, 120_000)
  }
})
