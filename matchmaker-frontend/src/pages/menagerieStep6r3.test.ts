// Of Fire and Fang step 6 review round 3 (vampire, Menagerie): through the let-go and the re-grab pose blend the
// body lifted flat ~15 cm off the ground and its legs swung 30-50 cm up (a kicking corpse from the game camera). The
// real worker's dragged bake is thicker than his skin can bend to (his back sags onto the ground), so the skeleton,
// fitted to it, held the skin over the ground. Now the blended body's lowest point stays on the ground every frame.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GRAB } from './menagerieVictimLogic'
import { floorPoints, lowCandidates, precompile, type VictimRig } from './menagerieVictim'
import { figure, handsAt, makeSkinnedRig } from './menagerieVictim.testkit'
import LETGO from './menagerieLetGo.json'

const bodyOf = (v: VictimRig) => v.object.children.find((c) => c !== v.dragged)!
const LEG = /(UpLeg|Leg|Foot|ToeBase|Toe_End)$/
const ARM = /(Shoulder|Arm|ForeArm|Hand)\d*$/

/** the skinned body's lowest point (its arms left out: they ease on their own) and its legs' lowest and highest */
function heights(v: VictimRig) {
  v.object.updateMatrixWorld(true)
  let mesh!: THREE.SkinnedMesh
  bodyOf(v).traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  const g = mesh.geometry, si = g.getAttribute('skinIndex'), p = new THREE.Vector3()
  let low = Infinity, legLo = Infinity, legHi = -Infinity
  for (let i = 0; i < g.getAttribute('position').count; i++) {
    const name = mesh.skeleton.bones[si.getX(i)].name
    if (ARM.test(name)) continue
    const y = mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).y
    low = Math.min(low, y)
    if (LEG.test(name)) { legLo = Math.min(legLo, y); legHi = Math.max(legHi, y) }
  }
  return { low, legLo, legHi }
}

type H = ReturnType<typeof heights>
/** the blend's frames hold to the ground: the lowest point where the lying body's is, the legs no more than 5 cm over
 *  the two poses' highest (the joints' turns arc them a little; the kick was 30-50 cm), never under the ground */
function onGround(frames: H[], lying: H, label: string) {
  expect(frames.length, label).toBeGreaterThan(8)
  const top = Math.max(lying.legHi, frames[0].legHi, frames[frames.length - 1].legHi)
  for (const [i, f] of frames.entries()) {
    expect(Math.abs(f.low - lying.low), `${label} frame ${i}: lowest point`).toBeLessThan(0.01)
    expect(f.legLo, `${label} frame ${i}: legs under the ground`).toBeGreaterThan(lying.low - 0.01)
    expect(f.legHi, `${label} frame ${i}: legs swing up`).toBeLessThan(top + 0.05)
  }
}

/** drag `n` frames (the grip cycling: its drag phase), then let go; the blended frames, and the body lying after */
function letGoAt(v: VictimRig, actor: THREE.Object3D, n: number) {
  const drag = LETGO.grip['hide-drag'], rel = LETGO.grip['hide-release']
  v.start('hide-drag', 1.3, actor)
  for (let i = 0; i < n; i++) { handsAt(actor, drag[i % drag.length]); v.update(1 / 60, actor) }
  v.start('hide-release', rel.length / 60, actor)
  const frames: H[] = []
  for (const at of rel) {
    handsAt(actor, at); v.update(1 / 60, actor)
    if (bodyOf(v).visible && v.swapShare > 0) frames.push(heights(v))
  }
  v.end('hide-release'); v.update(1 / 60, actor)
  while (v.swapShare > 0) { v.update(1 / 60, actor); if (v.swapShare > 0) frames.push(heights(v)) }
  for (let i = 0; i < 60; i++) v.update(1 / 60, actor)
  return { frames, lying: heights(v) }
}

const PHASES = [20, 37, 54, 71, 88] // frames of dragging before the let-go: five points of the drag's step cycle

describe('the pose blend stays on the ground (round 3: it lifted ~15 cm and the legs kicked)', () => {
  it('a bake thicker than the skin: its fit is still used (the blend runs, as on the real worker)', () => {
    expect(makeSkinnedRig({}, 1.8).fitRms).toBeLessThan(Infinity)
  })
  for (const n of PHASES) {
    it(`the let-go after ${n} frames of drag: lowest point on the ground, legs trailing, every frame`, () => {
      const actor = figure(false), v = makeSkinnedRig({}, 1.8)
      const { frames, lying } = letGoAt(v, actor, n)
      onGround(frames, lying, `let-go ${n}`)
    })
  }
  for (const n of [PHASES[0], PHASES[2], PHASES[4]]) {
    it(`the re-grab after a let-go at ${n}: lowest point on the ground, legs trailing, until his hands hold it`, () => {
      const actor = figure(false), v = makeSkinnedRig({ [GRAB]: 'drag' }, 1.8)
      const { lying } = letGoAt(v, actor, n)
      v.start(GRAB, 1.367, actor)
      const frames: H[] = []
      for (const at of [...LETGO.grip['hide-release']].reverse()) {
        handsAt(actor, at); v.update(1 / 60, actor)
        if (bodyOf(v).visible && v.swapShare > 0 && v.swapShare < 1) frames.push(heights(v))
      }
      onGround(frames, lying, `re-grab ${n}`)
    })
  }
  it('floorPoints: a sample of the body without its arms; none on a mesh without a skeleton', () => {
    const v = makeSkinnedRig()
    const f = floorPoints(bodyOf(v))!
    expect(f.idx.length).toBeGreaterThan(50)
    const si = f.mesh.geometry.getAttribute('skinIndex'), sw = f.mesh.geometry.getAttribute('skinWeight')
    for (const i of f.idx) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) expect(ARM.test(f.mesh.skeleton.bones[si.getComponent(i, k)].name)).toBe(false)
    expect(floorPoints(figure(true))).toBe(null)
  })
  it('lowCandidates (cto round 3): the lowest of every pose sampled, round-robin by rank, `n` at most', () => {
    const idx = Int32Array.from([10, 11, 12, 13, 14, 15])
    const a = Float32Array.from([5, 4, 3, 2, 1, 0]), b = Float32Array.from([0, 1, 2, 3, 4, 5])
    expect(Array.from(lowCandidates(idx, [a, b], 4))).toEqual([15, 10, 14, 11])
    expect(lowCandidates(idx, [a, b], 8)).toBe(idx)
  })
  it('the blend reads the dragged pose\'s lowest point off its underside (exact: as the whole mesh, any pitch)', () => {
    const actor = figure(false), v = makeSkinnedRig({}, 1.8)
    const drag = LETGO.grip['hide-drag'], p = new THREE.Vector3()
    const priv = v as unknown as { dragLowest(): number; dragMesh: THREE.Mesh }
    v.start('hide-drag', 1.3, actor)
    for (let i = 0; i < 40; i++) {
      handsAt(actor, drag[i % drag.length]); v.update(1 / 60, actor)
      const m = priv.dragMesh, pos = m.geometry.getAttribute('position')
      m.updateWorldMatrix(true, false)
      let lo = Infinity
      for (let k = 0; k < pos.count; k++) lo = Math.min(lo, p.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld).y)
      expect(priv.dragLowest()).toBeCloseTo(lo, 5)
    }
  })
  it('precompile: the hidden bodies are compiled too, shown only for the call, never left shown', async () => {
    const v = makeSkinnedRig()
    const hidden: THREE.Object3D[] = []
    v.object.traverse((o) => { if (!o.visible) hidden.push(o) })
    expect(hidden.length).toBeGreaterThan(1) // the rig and its dragged pose wait hidden
    let seen = 0
    const renderer = { compileAsync: async (o: THREE.Object3D) => { o.traverse((x) => { if (x.visible) seen++ }); return o } }
    await precompile(renderer, v.object, new THREE.PerspectiveCamera(), new THREE.Scene())
    let all = 0
    v.object.traverse(() => { all++ })
    expect(seen).toBe(all)
    for (const o of hidden) expect(o.visible).toBe(false)
    // a failed compile is not an error
    await expect(precompile({ compileAsync: () => Promise.reject(new Error('lost context')) }, v.object, new THREE.PerspectiveCamera(), new THREE.Scene())).resolves.toBeUndefined()
  })
})
