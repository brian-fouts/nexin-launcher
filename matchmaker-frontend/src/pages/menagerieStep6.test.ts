// Of Fire and Fang step 6 review of the vampire (Menagerie): the pure parts of the fixes. Drag -> Kneel to feed (the root
// follows his hips onto the body's neck: RootPin), Drag body again on a let-go body (a shuffle onto its wrists, then the
// grab: lying until his hands close, cross-faded into the dragged pose), the let-go blend and the camera's midpoint.
// The graph cut itself: menagerieGraph.test.ts ("step 6 review").
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { RootPin, smooth } from './menagerieRootPin'
import { BodyMoves, SHUFFLE_MAX, TURN_SPEED, type Mover } from './menagerieBodyMoves'
import { BODY_SHARE, easeShare, towardBody, RELEASE_S } from './menagerieLogic'
import { GRAB } from './menagerieVictimLogic'
import { SWAP_S, type VictimRig } from './menagerieVictim'
import { figure, handsAt, makeRig, makeSkinnedRig, realDrag } from './menagerieVictim.testkit'
import { NearGrid } from './menagerieDragFit'
import LETGO from './menagerieLetGo.json'

describe('RootPin', () => {
  it('holds the point where it is, then carries it smoothly to the target', () => {
    const p = new RootPin(), point = { x: 0, z: 0 }, d = { x: 0, z: 0 }
    p.start({ x: 0, z: 0 }, { x: 1, z: -0.5 }, 0.5)
    let last = 0
    for (let i = 0; i < 40 && p.active; i++) {
      p.step(1 / 60, point, d)
      point.x += d.x; point.z += d.z
      expect(Math.hypot(d.x, d.z)).toBeLessThan(0.06) // smooth: no frame jumps (0.5 m over 0.5 s, smoothstep peak 1.5x)
      expect(point.x).toBeGreaterThanOrEqual(last - 1e-9); last = point.x
    }
    expect(p.active).toBe(false)
    expect(point.x).toBeCloseTo(1, 6); expect(point.z).toBeCloseTo(-0.5, 6)
  })
  it('a delayed, eased pin starts at zero and bites gradually (no jump when it starts off its point)', () => {
    const p = new RootPin(), d = { x: 0, z: 0 }
    p.start({ x: 0.3, z: 0 }, { x: 0.3, z: 0 }, 0.4, 0.2, 0.1)
    expect(p.step(0.05, { x: 0, z: 0 }, d).x).toBe(0) // before the delay
    const steps: number[] = []
    const point = { x: 0, z: 0 }
    while (p.active) { p.step(1 / 60, point, d); point.x += d.x; steps.push(d.x) }
    expect(Math.max(...steps)).toBeLessThan(0.3 * 0.5)
    expect(point.x).toBeCloseTo(0.3, 3)
  })
  it('smooth', () => { expect(smooth(-1)).toBe(0); expect(smooth(0.5)).toBe(0.5); expect(smooth(2)).toBe(1) })
})

function mover(): Mover & { heading: number } {
  const object = new THREE.Group()
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0.4); object.add(hips)
  const m = { position: new THREE.Vector3(), object, heading: 0, get headingNow() { return m.heading }, move(o: { heading?: number }) { if (o.heading !== undefined) m.heading = o.heading } }
  return m
}

describe('BodyMoves (Drag body again: onto the body, no jump)', () => {
  it('shuffles onto the spot smoothly and resolves true; farther than SHUFFLE_MAX: false at once', async () => {
    const b = new BodyMoves(), a = mover()
    expect(await b.shuffle(a, SHUFFLE_MAX + 0.1, 0, 0)).toBe(false)
    const done = b.shuffle(a, 0.6, 0.2, 1)
    let px = 0
    for (let i = 0; i < 90 && b.busy; i++) {
      b.step(a, 1 / 60)
      expect(Math.abs(a.position.x - px)).toBeLessThan(0.03); px = a.position.x
      expect(a.object.position.x).toBe(a.position.x)
    }
    expect(await done).toBe(true)
    expect(a.position.x).toBeCloseTo(0.6, 6); expect(a.position.z).toBeCloseTo(0.2, 6)
    expect(a.heading).toBe(1)
  })
  it('turns onto the spot gradually: the game camera turns with him (live check of 25e7d34b: the view swung ~50 degrees in a frame at the Drag body press)', async () => {
    const b = new BodyMoves(), a = mover()
    a.heading = 0.2
    const done = b.shuffle(a, 0.3, 0.1, 0.2 + 1) // the live case: ~57 degrees, 30 cm
    expect(a.heading).toBe(0.2) // the press itself turns nothing
    const deg = (r: number) => (r * 180) / Math.PI
    let last = a.heading, frames = 0, first = Infinity
    for (let i = 0; i < 240 && b.busy; i++) {
      b.step(a, 1 / 60); frames++
      const step = deg(Math.abs(a.heading - last)); last = a.heading
      if (i === 0) first = step
      expect(step).toBeLessThan(deg((1.5 * TURN_SPEED) / 60) + 1e-6) // smoothstep peak: 1.5x the mean turn rate
    }
    expect(first).toBeLessThan(0.5) // the first frame after the press: under half a degree
    expect(frames / 60).toBeGreaterThanOrEqual(1 / TURN_SPEED - 1e-6) // 1 rad: no quicker than TURN_SPEED
    expect(await done).toBe(true)
    expect(a.heading).toBeCloseTo(1.2, 9)
  })
  it('already there (Drop body, then Drag body): no pause', async () => {
    const b = new BodyMoves(), a = mover()
    expect(await b.shuffle(a, 0.01, 0, 0)).toBe(true)
    expect(b.busy).toBe(false)
  })
  it('another button stops a shuffle where it is (false)', async () => {
    const b = new BodyMoves(), a = mover()
    const done = b.shuffle(a, 0.8, 0, 0)
    b.step(a, 0.1); b.stop()
    expect(await done).toBe(false)
    expect(b.busy).toBe(false)
  })
  it('pinHips: the root moves so the hips go where asked; a state outside `keep` ends it', () => {
    const b = new BodyMoves(), a = mover()
    expect(b.pinHips(a, { x: 0.5, z: -0.3 }, 0.3, ['feed'])).toBe(true)
    b.entered('feed')
    expect(b.busy).toBe(true)
    for (let i = 0; i < 30; i++) b.step(a, 1 / 60)
    const h = b.hipsAt(a, { x: 0, z: 0 })!
    expect(h.x).toBeCloseTo(0.5, 5); expect(h.z).toBeCloseTo(-0.3, 5)
    b.pinHips(a, { x: 0, z: 0 }, 0.3, ['feed'])
    b.entered('idle')
    expect(b.busy).toBe(false)
  })
})

describe('camera frames the vampire and the body (step 6 review)', () => {
  it('towardBody: the midpoint at BODY_SHARE, x / z only', () => {
    const f = towardBody(new THREE.Vector3(0, 1.2, 0), { x: 2, z: -4 }, BODY_SHARE)
    expect(f.toArray()).toEqual([1, 1.2, -2])
  })
  it('easeShare: eases in and out, never a jump', () => {
    let s = 0
    for (let i = 0; i < 60; i++) { const n = easeShare(s, true, 1 / 60); expect(n - s).toBeLessThanOrEqual(0.03); s = n }
    expect(s).toBe(BODY_SHARE)
    for (let i = 0; i < 60; i++) s = easeShare(s, false, 1 / 60)
    expect(s).toBe(0)
  })
})

const bodyOf = (v: VictimRig) => v.object.children.find((c) => c !== v.dragged)!
const bonesOf = (v: VictimRig) => { v.object.updateMatrixWorld(true); const out: number[] = []; bodyOf(v).traverse((o) => { if ((o as THREE.Bone).isBone) out.push(...o.getWorldPosition(new THREE.Vector3()).toArray()) }); return out }


/** Round 2: at most one of the two bodies shows, and nothing is see-through. */
function opaqueOne(v: VictimRig) {
  expect(v.dragged.visible && bodyOf(v).visible).toBe(false)
  v.object.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && (o as THREE.Mesh).isMesh && o.visible) { expect(m.transparent).toBe(false); expect(m.opacity).toBe(1) } })
}
/** the skinned body's surface (world, every vertex) */
function skin(v: VictimRig): Float32Array {
  v.object.updateMatrixWorld(true)
  let mesh!: THREE.SkinnedMesh
  bodyOf(v).traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  const n = mesh.geometry.getAttribute('position').count, out = new Float32Array(n * 3), p = new THREE.Vector3()
  for (let i = 0; i < n; i++) { mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld); out.set([p.x, p.y, p.z], i * 3) }
  return out
}
/** the dragged mesh's surface (world) */
function dragSkin(v: VictimRig): Float32Array {
  v.object.updateMatrixWorld(true)
  const mesh = v.dragged.children[0] as THREE.Mesh, a = mesh.geometry.getAttribute('position'), out = new Float32Array(a.count * 3), p = new THREE.Vector3()
  for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld); out.set([p.x, p.y, p.z], i * 3) }
  return out
}
/** the largest move of any vertex between two frames */
const moved = (a: Float32Array, b: Float32Array) => { let m = 0; for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2])); return m }
/** RMS distance of the surface `a` to the nearest points of `b` */
const nearGap = (a: Float32Array, b: Float32Array) => { const g = new NearGrid(b), q = new THREE.Vector3(); let s = 0; for (let i = 0; i < a.length; i += 3) s += g.nearest(a[i], a[i + 1], a[i + 2], q); return Math.sqrt(s / (a.length / 3)) }
const gap = (v: VictimRig, skinNow: Float32Array) => nearGap(skinNow, dragSkin(v))
/** a 1.7 m body turning 35 deg over SWAP_S (smoothstep, peak 1.5x) moves its far end ~7 cm a frame; a pop is far more */
const STEP = 0.12
/** the fitted skeleton's surface to the dragged mesh's (RMS m, with one frame of his hands' motion): the swap of meshes is not seen */
const FIT_GAP = 0.04
/** round 3: the blend keeps the body's lowest point on the ground, so at the hand-over it sits on the dragged mesh's
 *  lowest point rather than where the fit put it (the bent knee fits ~5 cm off here): a little more surface gap */
const FIT_GAP_GROUND = 0.05
/** round 3: on top of the turn, the hold on the ground lowers the body up to ~10 cm over the blend */
const STEP_GROUND = 0.14

/** Drag body, then Drop body on the real let-go: the body lying where he let go. */
function letGo(skinned = false) {
  const extra = { [GRAB]: 'drag', 'feed-kneel': 'feed' }
  const actor = figure(false), v = skinned ? makeSkinnedRig(extra) : makeRig(realDrag(LETGO.drag.underside), extra)
  v.start('hide-drag', 1.3, actor)
  for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
  v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
  for (const at of LETGO.grip['hide-release']) { handsAt(actor, at); v.update(1 / 60, actor) }
  v.end('hide-release'); v.update(1 / 60, actor)
  for (let i = 0; i < 60; i++) v.update(1 / 60, actor) // the arms down, the swap done
  return { actor, v }
}

describe('Drag body again on a let-go body: the grab (it jumped 1.5 m into his hands)', () => {
  it('the grab spot is where it was let go; the body lies still until his hands close, then its pose blends into the drag (one opaque body)', () => {
    const { actor, v } = letGo(true)
    expect(v.lying).toBe(true)
    const spot = { x: 0, z: 0, fx: 0, fz: 0 }
    expect(v.grabSpot(spot)).toBe(true)
    expect(Math.hypot(spot.fx, spot.fz)).toBeCloseTo(1, 5)
    const neck0 = bodyOf(v).getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3())
    const len = 1.367, grabAt = len - RELEASE_S.drop
    v.start(GRAB, len, actor)
    expect(v.shown).toBe(true)
    let t = 0, lastShare = v.swapShare, armsLast = 0, last: Float32Array | null = null, firstDrag = Infinity
    const reversed = [...LETGO.grip['hide-release']].reverse()
    for (const at of reversed) {
      handsAt(actor, at); v.update(1 / 60, actor); t += 1 / 60
      const neck = bodyOf(v).getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3())
      if (t < grabAt - 1e-6) {
        expect(v.swapShare, `t ${t.toFixed(2)}`).toBe(0) // lying until his hands are there
        expect(neck.distanceTo(neck0)).toBeLessThan(1e-6) // it never moves on the ground
        expect(v.armsUp).toBeGreaterThanOrEqual(armsLast - 1e-9); armsLast = v.armsUp // its arms rise to his hands
      }
      expect(v.swapShare - lastShare).toBeLessThanOrEqual(1 / 60 / SWAP_S * 1.6) // a blend, never one frame
      lastShare = v.swapShare
      opaqueOne(v)
      if (bodyOf(v).visible) { const now = skin(v); if (last) expect(moved(last, now), `t ${t.toFixed(2)}`).toBeLessThan(STEP_GROUND); last = now }
      else if (firstDrag === Infinity) firstDrag = gap(v, last!) // the dragged mesh takes over where the skinned body is
      if (t > grabAt + SWAP_S + 0.05) break
    }
    expect(armsLast).toBeCloseTo(1, 1)
    expect(firstDrag).toBeLessThan(FIT_GAP)
    expect(v.swapShare).toBe(1)
    v.end(GRAB) // the grab ends into the drag: the body stays in his hands
    expect(v.shown).toBe(true)
  })
  it('focus: the body\'s middle while it is out (lying or held), null once hidden', () => {
    const { v } = letGo()
    const f = v.focus(new THREE.Vector3())
    expect(f).not.toBe(null)
    const box = new THREE.Box3().setFromObject(bodyOf(v)).getCenter(new THREE.Vector3())
    expect(Math.hypot(f!.x - box.x, f!.z - box.z)).toBeLessThan(0.3)
    v.hide()
    expect(v.focus(new THREE.Vector3())).toBe(null)
  })
  it('the let-go: one opaque body, its pose blending from the dragged one to lying (no ghost, no pop, nothing floating)', () => {
    const actor = figure(false), v = makeSkinnedRig()
    expect(v.fitRms).toBeLessThan(0.03)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    let lastShare = v.swapShare, sawMid = false, held: Float32Array | null = null, last: Float32Array | null = null, firstGap = -1
    const arms: number[] = []
    for (const at of LETGO.grip['hide-release']) {
      if (v.dragged.visible) held = dragSkin(v)
      handsAt(actor, at); v.update(1 / 60, actor)
      opaqueOne(v)
      expect(lastShare - v.swapShare).toBeLessThanOrEqual(1 / 60 / SWAP_S * 1.6)
      if (v.swapShare > 0.1 && v.swapShare < 0.9) sawMid = true
      lastShare = v.swapShare
      if (bodyOf(v).visible) {
        const now = skin(v)
        if (firstGap < 0) firstGap = nearGap(now, held!) // its first frame: where and as the dragged mesh was
        else expect(moved(last!, now)).toBeLessThan(STEP)
        last = now
      }
      if (v.swapShare < 1) arms.push(v.armsUp)
    }
    expect(sawMid).toBe(true)
    expect(firstGap).toBeGreaterThanOrEqual(0)
    expect(firstGap).toBeLessThan(FIT_GAP_GROUND)
    expect(arms[0]).toBeGreaterThan(0.9) // over its head as he held it
    expect(arms[arms.length - 1]).toBe(0)
    for (let i = 1; i < arms.length; i++) expect(arms[i]).toBeLessThanOrEqual(arms[i - 1] + 1e-9)
  })
  it('a stick figure (no skeleton to fit): swapped in one frame, still never see-through', () => {
    const actor = figure(false), v = makeRig(realDrag(LETGO.drag.underside))
    expect(v.fitRms).toBe(Infinity)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, at); v.update(1 / 60, actor); opaqueOne(v); expect([0, 1]).toContain(v.swapShare) }
  })
})

describe('Kneel to feed after a drag: onto the body (it fed the air 50 cm short)', () => {
  it('feedHips: his hips go behind the lying body\'s neck, facing as he faces, within reach of it', () => {
    const { actor, v } = letGo()
    const feed = new THREE.AnimationClip('feed', 1, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1], [0, 0, 0.3, 0, 0, 0.3])])
    const out = { x: 0, z: 0 }
    expect(v.feedHips(actor, feed, out)).toBe(true)
    const neck = bodyOf(v).getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3())
    expect(neck.z - out.z).toBeGreaterThan(0) // he faces +z: the neck lies ahead of his hips
    expect(Math.hypot(neck.x - out.x, neck.z - out.z)).toBeLessThan(1)
    const before = bonesOf(v)
    v.start('feed-kneel', 1, actor, feed)
    v.update(1 / 60, actor)
    bonesOf(v).forEach((x, i) => expect(Math.abs(x - before[i])).toBeLessThan(1e-6)) // the body stays where it lies
  })
  it('no lying body: no target', () => {
    const v = makeRig(realDrag(LETGO.drag.underside))
    expect(v.feedHips(figure(false), new THREE.AnimationClip('feed', 1, []), { x: 0, z: 0 })).toBe(false)
    expect(v.grabSpot({ x: 0, z: 0, fx: 0, fz: 0 })).toBe(false)
  })
})
