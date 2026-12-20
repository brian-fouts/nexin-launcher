// Of Fire and Fang 12.7 (owner e0169739, art-director brief): the vampire bites the neck. The Menagerie's victim lies
// across his front with its bite point where the drink holds his snout, its head rolls away into `fed-on` over the
// kneel (no pop: only the neck and head turn), and the bite stain grows from nothing over BITE.growS s of feeding,
// holds, then dries darker after the rise; the body keeps it through the drag and the cover. Plus the let-go's far
// end (the man's boots, the girl's skirt) no longer lifts. Nothing allocated per frame through any of it.
// With the art at hand (ART_DIR: characters/<lying>.glb + characters/fang-vampire.glb with the bite feed), the snout
// stays on each human victim's bite point over the drink's loop.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import BITES from './fangBiteStain.json'
import { BITE, BITE_GROUND, HUG_LIFT, biteDry, biteGrowth, biteGeometry, biteGround, biteStain, hugSurface, placeGround, setBite, type BiteEntry } from './fangBodies'
import { BITE_SINK, BITE_YAWS, ROLL, UNSINK_S, VictimRig, biteTarget } from './menagerieVictim'
import { BUTTONS, bakedDrag, figure, handsAt, makeRig, realDrag, skinnedFigure } from './menagerieVictim.testkit'
import { FANG_DRAG_VICTIMS } from './menagerieLogic'
import { GRAB } from './menagerieVictimLogic'
import LETGO from './menagerieLetGo.json'
import FITS from './menagerieDragFit.json'

// three's maths classes wrapped to count constructor calls (as menagerieStep6r2.test.ts)
const made = vi.hoisted(() => ({ n: 0, counting: false }))
vi.mock('three', async (importOriginal) => {
  const T = await importOriginal<typeof import('three')>()
  const counted = <C extends new (...a: any[]) => object>(Base: C) => class extends Base {
    constructor(...a: any[]) { super(...a); if (made.counting) made.n++ }
  }
  return { ...T, Vector3: counted(T.Vector3), Quaternion: counted(T.Quaternion), Matrix4: counted(T.Matrix4), Euler: counted(T.Euler), Box3: counted(T.Box3), Color: counted(T.Color) }
})
const counting = (f: () => void): number => { made.n = 0; made.counting = true; try { f() } finally { made.counting = false } return made.n }

const S = BITES as Record<string, BiteEntry>
const Y = new THREE.Vector3(0, 1, 0)
const NECK_ROLL = 0.42, HEAD_ROLL = 0.63 // ~24 and 36 deg: the artist's 60 deg roll, neck 40 %, head 60 %
/** a 3 x 3 strip on the test figure's neck (metres: the figure is not scaled), the bite 3 cm up its side */
const TEST_STRIP: BiteEntry = {
  neck: 'mixamorigNeck', bite: [0.05, 0.05, 0], metresPerUnit: 1, rows: 3, cols: 3,
  positions: [0.04, 0.08, -0.02, 0.05, 0.08, 0, 0.04, 0.08, 0.02, 0.05, 0.04, -0.02, 0.06, 0.04, 0, 0.05, 0.04, 0.02, 0.06, -0.06, -0.02, 0.07, -0.06, 0, 0.06, -0.06, 0.02],
  normals: Array.from({ length: 9 }, () => [1, 0, 0]).flat(),
  ground: [0.16, -0.02, 0.01], groundDir: [1, 0, 0], groundUp: [0, 0, 1], // 11 cm out from the bite, running on away
}
const fedOn = () => new THREE.AnimationClip('fed-on', 0, [
  new THREE.QuaternionKeyframeTrack('mixamorigNeck.quaternion', [0], new THREE.Quaternion().setFromAxisAngle(Y, NECK_ROLL).toArray()),
  new THREE.QuaternionKeyframeTrack('mixamorigHead.quaternion', [0], new THREE.Quaternion().setFromAxisAngle(Y, HEAD_ROLL).toArray()),
  new THREE.QuaternionKeyframeTrack('mixamorigLeftUpLeg.quaternion', [0], new THREE.Quaternion().setFromAxisAngle(Y, 1).toArray()), // never played: only the neck and head
])
const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown, d?: THREE.Object3D) => VictimRig
const BTN: Record<string, 'feed' | 'drag' | 'drop' | 'cover'> = { ...BUTTONS, 'feed-kneel': 'feed', 'feed-rise': 'feed', 'hide-release': 'drop', 'hide-drag-hold': 'drag', [GRAB]: 'drag' }
/** the skinned test figure with a bite strip and a fed-on clip, and its baked dragged pose (its skeleton fits it) */
function biteRig(withFedOn = true): VictimRig {
  const { root, clips } = skinnedFigure()
  const box = new THREE.Box3().setFromObject(root, true)
  return new Rig(root, withFedOn ? [...clips, fedOn()] : clips, { model: 'test-bite', height: box.max.y - box.min.y, buttons: BTN, fitAtLoad: true }, bakedDrag())
}
const bodyOf = (v: VictimRig) => (v as unknown as { body: THREE.Group }).body
const bone = (v: VictimRig, n: string) => bodyOf(v).getObjectByName(`mixamorig${n}`)!
const biteMesh = (v: VictimRig) => (v as unknown as { bite: THREE.Mesh | null }).bite
const dragBite = (v: VictimRig) => (v as unknown as { dragBite: THREE.Mesh | null }).dragBite
const angle = (a: THREE.Quaternion, b: THREE.Quaternion) => { const r = a.clone().normalize().invert().multiply(b.clone().normalize()); return 2 * Math.atan2(Math.hypot(r.x, r.y, r.z), Math.abs(r.w)) }
const run = (v: VictimRig, actor: THREE.Object3D, s: number, each?: (t: number) => void) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { v.update(1 / 60, actor); each?.(t) } }
/** a standing actor turned to `deg` (0 faces +z) */
function standing(deg: number) {
  const a = figure(false)
  a.rotation.y = THREE.MathUtils.degToRad(deg)
  a.updateMatrixWorld(true)
  return a
}

beforeAll(() => { S['test-bite'] = TEST_STRIP })
afterAll(() => { delete S['test-bite'] })

describe('the strip (fangBodies): the artist\'s data, grown by alpha test, dried by a uniform', () => {
  it('every victim\'s strip builds: rows x cols, <= 40 tris, uv rows down the image (flipY false)', () => {
    for (const k of FANG_DRAG_VICTIMS) {
      const e = S[k.lying], g = biteGeometry(e)
      expect(g.getIndex()!.count / 3, k.lying).toBeLessThanOrEqual(40)
      const uv = g.getAttribute('uv')
      expect([uv.getX(0), uv.getY(0)]).toEqual([0, 0]) // row 0: the image's top (3 cm above the bite)
      expect(uv.getY(uv.count - 1)).toBe(1)
    }
  })
  it('growth: 0 at the feed\'s start (nothing shows), full at BITE.growS (8-12 s); dries over BITE.dryS (~5 s)', () => {
    expect(BITE.growS).toBeGreaterThanOrEqual(8); expect(BITE.growS).toBeLessThanOrEqual(12)
    expect(BITE.dryS).toBeCloseTo(5, 0)
    expect(biteGrowth(0)).toBe(0); expect(biteGrowth(BITE.growS / 2)).toBeCloseTo(0.5); expect(biteGrowth(BITE.growS)).toBe(1); expect(biteGrowth(99)).toBe(1)
    expect(biteDry(0)).toBe(0); expect(biteDry(BITE.dryS)).toBe(1)
    const s = biteStain(TEST_STRIP, null), m = s.material as THREE.MeshStandardMaterial
    setBite(s, 0, 0)
    expect(s.visible).toBe(false); expect(m.alphaTest).toBe(1)
    setBite(s, 0.5, 0)
    expect(s.visible).toBe(true); expect(m.alphaTest).toBeCloseTo(0.5); expect(m.roughness).toBeCloseTo(BITE.wet)
    setBite(s, 1, 1)
    expect(m.alphaTest).toBeGreaterThan(0) // never 0: that is another shader program (a compile mid-play)
    expect(m.alphaTest).toBeLessThan(1 / 255) // every texel with any alpha shows
    expect(m.roughness).toBeCloseTo(BITE.dry); expect((m.userData.dry as { value: number }).value).toBe(1)
    expect(m.emissive.getHex()).toBe(0) // no glow
  })
  it('colours: the README blood pair only (fresh #6e0f12 at the bite, dried #3e0a0c), and it dries toward the dried one', () => {
    expect([BITE.fresh, BITE.dried]).toEqual(['#6e0f12', '#3e0a0c'])
    const s = biteStain(TEST_STRIP, null), m = s.material as THREE.MeshStandardMaterial
    const sh = { uniforms: {} as Record<string, unknown>, fragmentShader: '#include <common>\n#include <map_fragment>\n', vertexShader: '' }
    m.onBeforeCompile(sh as never, {} as never)
    const d = new THREE.Color(BITE.dried)
    expect(sh.fragmentShader).toContain(`vec3(${d.r.toFixed(5)}, ${d.g.toFixed(5)}, ${d.b.toFixed(5)}), uDry`)
    expect(m.color.getHex()).toBe(0xffffff) // the texture's own colours (the pair), untinted
  })
})

describe('the bite layout: across his front, its bite point on his snout', () => {
  for (const deg of [0, 90, 180, 270]) it(`heading ${deg}: the bite point is where the drink holds his snout; the body lies across, feet to his left`, () => {
    const v = biteRig(), actor = standing(deg)
    v.start('feed-kneel', 3, actor)
    run(v, actor, 1.2) // the kneel: the head rolled into its fed-on pose, the pose it was laid out in
    const at = v.bitePoint(new THREE.Vector3())!, to = biteTarget(actor, new THREE.Vector3())
    expect(Math.hypot(at.x - to.x, at.z - to.z)).toBeLessThan(1e-3)
    const y = bodyOf(v).position.y // a bite point above his snout: the body lowered at most BITE_SINK, never lifted
    expect(y).toBeLessThanOrEqual(1e-9); expect(y).toBeGreaterThanOrEqual(-BITE_SINK - 1e-9)
    if (y > -BITE_SINK + 1e-6) expect(Math.abs(at.y - to.y)).toBeLessThan(1e-3)
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y, THREE.MathUtils.degToRad(deg)), left = new THREE.Vector3(fwd.z, 0, -fwd.x)
    const feet = bone(v, 'LeftFoot').getWorldPosition(new THREE.Vector3()).sub(bone(v, 'Neck').getWorldPosition(new THREE.Vector3())).setY(0).normalize()
    expect(feet.dot(left)).toBeGreaterThan(Math.cos(Math.max(...BITE_YAWS.map(Math.abs))) - 0.05) // across his front, feet to his left
    expect(Math.min(...BITE_YAWS)).toBeGreaterThanOrEqual(-Math.PI / 6 - 1e-9)
    expect(Math.max(...BITE_YAWS)).toBeLessThanOrEqual(Math.PI / 6 + 1e-9)
    // the same layout from every heading (his frame)
    const rel = (p: THREE.Vector3) => { p.sub(actor.position); return [p.dot(left), p.y, p.dot(fwd)].map((x) => +x.toFixed(4)) }
    expect(rel(bone(v, 'Hips').getWorldPosition(new THREE.Vector3()))).toEqual(relAt0())
  })
  let at0: number[] | null = null
  function relAt0() {
    if (at0) return at0
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 3, actor); run(v, actor, 1.2)
    const p = bone(v, 'Hips').getWorldPosition(new THREE.Vector3())
    return (at0 = [p.x, p.y, p.z].map((x) => +x.toFixed(4)))
  }
  it('the turn runs the stain away from him (never under his chest): the best of BITE_YAWS', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed', 3, actor); v.update(1 / 60, actor)
    expect(BITE_YAWS).toContain(v.biteYaw)
    const n = biteMesh(v)!.parent!, e = TEST_STRIP
    const run = () => { n.updateWorldMatrix(true, false); const a = new THREE.Vector3().fromArray(e.bite).applyMatrix4(n.matrixWorld); return new THREE.Vector3().fromArray(e.positions, 21).applyMatrix4(n.matrixWorld).sub(a).setY(0).normalize().z }
    const best = run()
    for (const d of BITE_YAWS) { bodyOf(v).rotation.y += d - v.biteYaw; bodyOf(v).updateMatrixWorld(true); expect(run()).toBeLessThanOrEqual(best + 1e-6); bodyOf(v).rotation.y -= d - v.biteYaw }
  })
  it('kneeling to a body he let go of: his hips go where the drink holds his snout on its bite point', () => {
    const v = biteRig(), actor = standing(0)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, at); v.update(1 / 60, actor) }
    run(v, actor, 1)
    const feed = new THREE.AnimationClip('feed', 1, [])
    const out = { x: 0, z: 0 }
    expect(v.feedHips(actor, feed, out)).toBe(true)
    // his root moved by (out - hips now) puts his snout on the bite
    const hips = actor.getObjectByName('mixamorigHips')!.getWorldPosition(new THREE.Vector3())
    actor.position.x += out.x - hips.x; actor.position.z += out.z - hips.z
    const at = v.bitePoint(new THREE.Vector3())!, to = biteTarget(actor, new THREE.Vector3())
    expect(Math.hypot(at.x - to.x, at.z - to.z)).toBeLessThan(0.05) // the figure's hips sit off its root
  })
})

describe('feeding on a body lying after a drag: turned across his front over the kneel (it kept its drag heading)', () => {
  for (const deg of [0, 270]) it(`heading ${deg}: eased round its bite point to feet-to-his-left, the bite away from his back`, () => {
    const v = biteRig(), actor = standing(deg)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, new THREE.Vector3(...(at as [number, number, number])).applyAxisAngle(Y, actor.rotation.y).toArray()); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, new THREE.Vector3(...(at as [number, number, number])).applyAxisAngle(Y, actor.rotation.y).toArray()); v.update(1 / 60, actor) }
    v.end('hide-release'); run(v, actor, 1)
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y, actor.rotation.y), left = new THREE.Vector3(fwd.z, 0, -fwd.x)
    const feet = () => bone(v, 'LeftFoot').getWorldPosition(new THREE.Vector3()).sub(bone(v, 'Neck').getWorldPosition(new THREE.Vector3())).setY(0).normalize()
    expect(feet().dot(left)).toBeLessThan(0.5) // the drag left it trailing behind him, not across his front
    v.start('feed-kneel', 1.2, actor)
    const pivot = v.bitePoint(new THREE.Vector3())!, yaw0 = bodyOf(v).rotation.y
    let last = yaw0, steps: number[] = [], drift = 0
    run(v, actor, ROLL.kneel + ROLL.s + 0.05, () => {
      const y = bodyOf(v).rotation.y; steps.push(Math.abs(y - last)); last = y
      const at = v.bitePoint(new THREE.Vector3())!; drift = Math.max(drift, Math.hypot(at.x - pivot.x, at.z - pivot.z))
    })
    const total = Math.abs(last - yaw0)
    expect(total).toBeGreaterThan(0.3)
    expect(steps[0]).toBeLessThan(0.01) // eased in: no pop at the kneel's start
    expect(Math.max(...steps)).toBeLessThan((total * 1.6) / ((ROLL.kneel + ROLL.s) * 60) + 1e-3)
    expect(drift).toBeLessThan(2e-3) // turned about its bite point: his snout's goal (feedHips) holds
    expect(feet().dot(left)).toBeGreaterThan(Math.cos(Math.PI / 6) - 0.05) // across his front, feet to his left
    expect(BITE_YAWS).toContain(v.biteYaw)
    v.start('feed', 3, actor); run(v, actor, 1)
    expect(bodyOf(v).rotation.y).toBe(last) // the drink: no second turn
  })
})

describe('the ground stain (artist 12.7 fix 1): one flat quad under the neck, grown with the strip, left where the drink was', () => {
  const where = (v: VictimRig) => { const p = new THREE.Vector3(), d = new THREE.Vector3(), r = v.groundStain(p, d); return { p, d, ...r! } }
  it('the quad: BITE_GROUND.size square, flat, facing up, v along +z (the run), the image\'s top row at v 0', () => {
    const g = biteGround(null), pos = g.geometry.getAttribute('position'), uv = g.geometry.getAttribute('uv')
    const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute)
    expect([box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z].map((x) => +x.toFixed(6))).toEqual([BITE_GROUND.size, 0, BITE_GROUND.size])
    for (let i = 0; i < 4; i++) expect(uv.getY(i)).toBeCloseTo((pos.getZ(i) - box.min.z) / BITE_GROUND.size, 5)
    expect(g.visible).toBe(false)
    // art review of 45dc6619: unlit (it caught the light pale skin-pink from heading 90), blended over its graded alpha
    // (a soft edge, not a crisp decal), 1.5-2x its old 0.15 m; one program for every pool
    const gm = g.material as THREE.MeshBasicMaterial
    expect(gm).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect([gm.transparent, gm.depthWrite]).toEqual([true, false])
    expect(BITE_GROUND.size).toBeGreaterThanOrEqual(0.15 * 1.5); expect(BITE_GROUND.size).toBeLessThanOrEqual(0.15 * 2)
    expect(gm.customProgramCacheKey()).toBe((biteGround(null).material as THREE.Material).customProgramCacheKey())
    expect(gm.customProgramCacheKey()).not.toBe((biteStain(TEST_STRIP, null).material as THREE.Material).customProgramCacheKey())
    setBite(g, 1, 1); expect(gm.alphaTest).toBeGreaterThan(0); expect('roughness' in gm).toBe(false) // grows and dries, no shine
  })
  it('placeGround: at the entry\'s ground point flattened onto the ground, ahead along its run, under a turned, scaled parent', () => {
    const parent = new THREE.Group(), neck = new THREE.Object3D(), s = biteGround(null)
    parent.position.set(2, 0.5, -1); parent.rotation.y = 0.7; parent.scale.setScalar(1.6); parent.add(neck, s)
    neck.position.set(0.3, 0.2, 0.1); neck.rotation.set(0.4, -1.1, 0.3)
    expect(placeGround(s, TEST_STRIP, neck, 0.25, parent)).toBe(true)
    s.updateWorldMatrix(true, false)
    const run = new THREE.Vector3(...TEST_STRIP.groundDir!).transformDirection(neck.matrixWorld).setY(0).normalize()
    const want = new THREE.Vector3(...TEST_STRIP.ground!).applyMatrix4(neck.matrixWorld).addScaledVector(run, BITE_GROUND.ahead).setY(0.25 + BITE_GROUND.lift)
    expect(s.getWorldPosition(new THREE.Vector3()).distanceTo(want)).toBeLessThan(1e-6)
    expect(new THREE.Vector3(0, 0, 1).transformDirection(s.matrixWorld).distanceTo(run)).toBeLessThan(1e-6)
    expect(new THREE.Vector3(0, 1, 0).transformDirection(s.matrixWorld).y).toBeCloseTo(1, 6) // flat
    expect(s.getWorldScale(new THREE.Vector3()).toArray().map((x) => +x.toFixed(6))).toEqual([1, 1, 1]) // world size
    expect(placeGround(s, { ...TEST_STRIP, ground: undefined }, neck, 0, parent)).toBe(false) // the deer: none
  })
  it('laid at the drink\'s first frame on the ground under the neck, grown and dried with the strip; nothing over the kneel', () => {
    const v = biteRig(), actor = standing(90)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    expect(where(v)).toMatchObject({ laid: false, shown: false })
    v.start('feed', 3, actor); v.update(1 / 60, actor)
    const at = where(v), bite = v.bitePoint(new THREE.Vector3())!
    expect(at.laid).toBe(true)
    expect(at.p.y).toBeCloseTo(BITE_GROUND.lift, 9) // flat on the ground (the actor's), not on the lowered body
    expect(Math.hypot(at.p.x - bite.x, at.p.z - bite.z)).toBeLessThan(0.25)
    run(v, actor, 2)
    const m = (x: THREE.Mesh | null) => x!.material as THREE.MeshStandardMaterial, gm = (v as unknown as { ground: THREE.Mesh }).ground
    expect(m(gm).alphaTest).toBe(m(biteMesh(v)).alphaTest)
    expect(where(v).shown).toBe(true)
    expect(where(v).p.distanceTo(at.p)).toBe(0) // left where it was laid
    v.start('feed-rise', 1, actor); run(v, actor, 2); v.end('feed-rise')
    expect(where(v).p.distanceTo(at.p)).toBe(0) // the body's way back up does not lift it
    expect((m(gm).userData.dry as { value: number }).value).toBe((m(biteMesh(v)).userData.dry as { value: number }).value)
  })
  it('the drag and the let-go leave it where the drink was; a fresh body has none until fed on', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    v.start('feed', 2, actor); run(v, actor, 2)
    const at = where(v).p.clone()
    v.start(GRAB, 1.367, actor) // Drag body on it: the grab, then the drag
    for (const g of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, g); v.update(1 / 60, actor) }
    run(v, actor, 0.5); v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const g of LETGO.grip['hide-drag']) { handsAt(actor, g); v.update(1 / 60, actor) }
    expect(v.dragged.visible).toBe(true)
    expect(where(v)).toMatchObject({ laid: true, shown: true })
    expect(where(v).p.distanceTo(at)).toBe(0)
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const g of LETGO.grip['hide-release']) { handsAt(actor, g); v.update(1 / 60, actor) }
    v.end('hide-release'); run(v, actor, 1)
    expect(where(v).p.distanceTo(at)).toBe(0)
    v.hide(); v.start('feed-kneel', 1, actor); run(v, actor, 0.5) // another body
    expect(where(v)).toMatchObject({ laid: false, shown: false })
  })
  it('nothing allocated through the drink, its first frame (the laying) included', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    v.start('feed', 3, actor)
    expect(counting(() => run(v, actor, 1))).toBe(0)
    expect(where(v).laid).toBe(true)
  })
})

describe('the layout\'s sink (BITE_SINK) is for the drink only: the body eases back up onto the ground after it', () => {
  const y = (v: VictimRig) => bodyOf(v).position.y
  it('held through the kneel and the drink; eased out over the rise (no pop); down again for another drink', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    expect(y(v)).toBeCloseTo(-BITE_SINK, 6) // the test figure's bite point is above his snout: the full sink
    v.start('feed', 3, actor); run(v, actor, 3)
    expect(y(v)).toBeCloseTo(-BITE_SINK, 6)
    v.start('feed-rise', 1, actor)
    const ys: number[] = []
    run(v, actor, 1, () => ys.push(y(v)))
    expect(ys[ys.length - 1]).toBeCloseTo(0, 9) // on the ground again, the hand-over to a grab measured from there
    const steps = ys.slice(1).map((x, i) => x - ys[i])
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(-1e-9) // only up
    expect(Math.max(...steps)).toBeLessThanOrEqual(BITE_SINK / UNSINK_S / 60 + 1e-9)
    expect(ys.findIndex((x) => x > -1e-9)).toBeLessThanOrEqual(Math.ceil(UNSINK_S * 60) + 1)
    v.end('feed-rise')
    v.start('feed', 3, actor); run(v, actor, 1) // Feed again where he stood: the same body, his snout on it again
    expect(y(v)).toBeCloseTo(-BITE_SINK, 6)
  })
  it('a grab with no rise first: up onto the ground while his hands reach for it', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    v.start('feed', 2, actor); run(v, actor, 2); v.end('feed')
    expect(y(v)).toBeCloseTo(-BITE_SINK, 6)
    v.start(GRAB, 1.367, actor); run(v, actor, UNSINK_S + 0.05)
    expect(bodyOf(v).visible && !v.dragged.visible).toBe(true) // still lying (the hands close later)
    expect(y(v)).toBeGreaterThan(-1e-6)
  })
  it('no allocation while it eases', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    v.start('feed', 2, actor); run(v, actor, 2)
    v.start('feed-rise', 1, actor); v.update(1 / 60, actor)
    expect(counting(() => run(v, actor, 0.5))).toBe(0)
  })
})

describe('fed-on: the head rolls away over the kneel, nothing else moves (the man\'s legs popped)', () => {
  it('eases in over the kneel\'s last ROLL.s s, then holds (the drained pose); only the neck and head turn', () => {
    const v = biteRig(), actor = standing(0)
    expect(ROLL.s).toBeCloseTo(0.6, 1)
    v.start('feed-kneel', 3, actor)
    v.update(1 / 60, actor)
    const others = new Map<THREE.Object3D, THREE.Quaternion>()
    bodyOf(v).traverse((o) => { if ((o as THREE.Bone).isBone && !/Neck$|Head$|Arm$/.test(o.name)) others.set(o, o.quaternion.clone()) })
    const neck = bone(v, 'Neck'), rolls: number[] = [], steps: number[] = []
    let last = neck.quaternion.clone()
    run(v, actor, 1.1, () => {
      rolls.push(v.rolled)
      steps.push(angle(last, neck.quaternion)); last = neck.quaternion.clone()
      for (const [o, q] of others) expect(angle(o.quaternion, q), o.name).toBeLessThan(1e-6) // the legs never move
    })
    expect(rolls[Math.floor(ROLL.kneel * 60) - 2]).toBe(0) // the kneel's start: as it died
    expect(rolls[rolls.length - 1]).toBe(1)
    for (let i = 1; i < rolls.length; i++) expect(rolls[i]).toBeGreaterThanOrEqual(rolls[i - 1])
    expect(Math.max(...steps)).toBeLessThan((NECK_ROLL * 1.6) / (ROLL.s * 60)) // eased: no pop
    const want = new THREE.Quaternion().setFromAxisAngle(Y, NECK_ROLL)
    expect(angle(neck.quaternion, want)).toBeLessThan(1e-4)
    v.start('feed', 3, actor); run(v, actor, 2)
    v.start('feed-rise', 1, actor); run(v, actor, 1)
    v.end('feed-rise'); run(v, actor, 1)
    expect(v.rolled).toBe(1) // kept as the drained pose
    expect(angle(neck.quaternion, want)).toBeLessThan(1e-4)
  })
  it('a drink with no kneel rolls over ROLL.s from its start; a fresh body is as it died again; no fed-on clip: no roll', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed', 3, actor)
    run(v, actor, ROLL.s / 2)
    expect(v.rolled).toBeGreaterThan(0.2); expect(v.rolled).toBeLessThan(0.8)
    run(v, actor, ROLL.s)
    expect(v.rolled).toBe(1)
    v.hide()
    v.start('feed-kneel', 3, actor); v.update(1 / 60, actor)
    expect(v.rolled).toBe(0)
    const n = biteRig(false)
    n.start('feed', 3, actor); run(n, actor, 1)
    expect(n.rolled).toBe(0)
  })
})

describe('the stain: grows over the feed, holds, dries after the rise, kept through the drag and the cover', () => {
  it('0 at the drink\'s start, full at BITE.growS, held while he feeds; the kneel grows nothing', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 3, actor); run(v, actor, 1.1)
    expect(v.biteLook).toEqual({ growth: 0, dry: 0, shown: false })
    v.start('feed', 3, actor)
    run(v, actor, BITE.growS / 2)
    expect(v.biteLook.growth).toBeCloseTo(0.5, 1); expect(v.biteLook.shown).toBe(true)
    expect((biteMesh(v)!.material as THREE.MeshStandardMaterial).alphaTest).toBeCloseTo(0.5, 1)
    run(v, actor, BITE.growS / 2 + 0.05)
    expect(v.biteLook.growth).toBe(1)
    run(v, actor, 20) // the 30 s hold
    expect(v.biteLook).toEqual({ growth: 1, dry: 0, shown: true })
  })
  it('after the rise it stays and dries to #3e0a0c over ~5 s; a drag and a cover from it keep it', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed', 3, actor); run(v, actor, BITE.growS + 1)
    v.start('feed-rise', 1, actor); run(v, actor, 1); v.end('feed-rise')
    run(v, actor, BITE.dryS - 1)
    expect(v.biteLook.growth).toBe(1); expect(v.biteLook.dry).toBeCloseTo(1, 1)
    run(v, actor, 1)
    expect(v.biteLook.dry).toBe(1)
    const m = biteMesh(v)!.material as THREE.MeshStandardMaterial
    expect(m.roughness).toBeCloseTo(BITE.dry)
    // Drag body on it: the grab (the release backward, his hands closing on it), then the drag; in the hands the
    // dragged pose wears it
    v.start(GRAB, 1.367, actor)
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, at); v.update(1 / 60, actor) }
    run(v, actor, 0.5)
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
    expect(v.dragged.visible).toBe(true)
    expect(dragBite(v)!.visible).toBe(true); expect(dragBite(v)!.material).toBe(m)
    expect(v.biteLook).toMatchObject({ growth: 1, dry: 1, shown: true })
    // on the dragged pose, where the fitted skeleton's neck lies in it (the figure's neck: within a few cm)
    const n = dragBite(v)!; n.updateWorldMatrix(true, false)
    const g = (v as unknown as { fit: { bones: THREE.Object3D[] } | null }).fit
    expect(g).toBeTruthy()
    // the cover after the drag: the same body, the stain on its neck
    v.start('hide-cover', 3, actor)
    run(v, actor, 1)
    expect(v.biteLook).toMatchObject({ growth: 1, dry: 1, shown: true })
    expect(v.drained).toBeGreaterThan(0.99) // and its pallor
  })
  it('a fresh body (another feed elsewhere, a plain drag) has none', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed', 3, actor); run(v, actor, 3)
    v.hide()
    v.start('hide-drag', 1.3, actor); v.update(1 / 60, actor)
    expect(v.biteLook).toEqual({ growth: 0, dry: 0, shown: false })
  })
})

/** each point of `m`'s strip: its distance to the nearest of `meshes`' triangles (skinned on the CPU), world */
function offSkin(m: THREE.Mesh, meshes: THREE.Mesh[]): number[] {
  const tri = new THREE.Triangle(), q = new THREE.Vector3(), v = new THREE.Vector3(), out: number[] = []
  m.updateWorldMatrix(true, false)
  const ws = meshes.map((x) => {
    x.updateWorldMatrix(true, false)
    const a = x.geometry.getAttribute('position'), w: THREE.Vector3[] = []
    for (let i = 0; i < a.count; i++) w.push(((x as THREE.SkinnedMesh).isSkinnedMesh ? (x as THREE.SkinnedMesh).getVertexPosition(i, new THREE.Vector3()) : new THREE.Vector3().fromBufferAttribute(a, i)).applyMatrix4(x.matrixWorld))
    return { w, idx: x.geometry.getIndex() }
  })
  const a = m.geometry.getAttribute('position')
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)
    let best = Infinity
    for (const { w, idx } of ws) for (let k = 0; k + 2 < (idx ? idx.count : w.length); k += 3) {
      const g = (j: number) => w[idx ? idx.getX(j) : j]
      tri.set(g(k), g(k + 1), g(k + 2))
      const d = tri.closestPointToPoint(v, q).distanceTo(v)
      if (d < best) best = d
    }
    out.push(best)
  }
  return out
}

describe('the strip on the skin (art review of 4b449e7b: a thin red card standing off the body in his hands)', () => {
  it('hugSurface: a strip 5 cm off a ball lands on it (HUG_LIFT out), on the side it faces, its shape kept', () => {
    const ball = new THREE.SphereGeometry(0.1, 32, 16), strip = biteGeometry(TEST_STRIP)
    const pos = strip.getAttribute('position') as THREE.BufferAttribute, nor = strip.getAttribute('normal') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) { // a 4 x 6 cm patch 5 cm over the ball's top, facing up
      pos.setXYZ(i, (i % TEST_STRIP.cols) * 0.02 - 0.02, 0.15, Math.floor(i / TEST_STRIP.cols) * 0.06 / (TEST_STRIP.rows - 1) - 0.03)
      nor.setXYZ(i, 0, 1, 0)
    }
    hugSurface(strip, ball)
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i)
      expect(p.length()).toBeGreaterThan(0.1 + HUG_LIFT * 0.5); expect(p.length()).toBeLessThan(0.1 + HUG_LIFT * 1.5) // on it
      expect(p.y).toBeGreaterThan(0.08) // its top, not the far side
      expect(new THREE.Vector3().fromBufferAttribute(nor, i).dot(p.clone().normalize())).toBeGreaterThan(0.9) // facing out
    }
    strip.computeBoundingBox()
    const z = strip.boundingBox!.getSize(new THREE.Vector3())
    expect(z.x).toBeGreaterThan(0.03); expect(z.z).toBeGreaterThan(0.045) // not squashed to a dot
  })
  it('the strip rides the skin: lying, rolled, its arms raised (the grab) and laid on the dragged pose', () => {
    const v = biteRig(), actor = standing(0)
    const skins: THREE.Mesh[] = []
    bodyOf(v).traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !/stain/.test(o.name)) skins.push(o as THREE.Mesh) })
    expect((v as unknown as { onSkin: unknown }).onSkin).not.toBeNull()
    v.start('feed-kneel', 1, actor); run(v, actor, 1)
    v.start('feed', 3, actor); run(v, actor, 3)
    expect(Math.max(...offSkin(biteMesh(v)!, skins))).toBeLessThan(HUG_LIFT + 0.005)
    for (const n of ['LeftArm', 'RightArm', 'LeftShoulder', 'RightShoulder', 'Spine2']) { const b = bodyOf(v).getObjectByName(`mixamorig${n}`); if (b) b.rotation.z += 0.8 }
    v.update(1 / 60, actor)
    expect(Math.max(...offSkin(biteMesh(v)!, skins))).toBeLessThan(HUG_LIFT + 0.005) // carried with the shoulders, no fin
    const d = dragBite(v)!, drag: THREE.Mesh[] = []
    v.dragged.traverse((o) => { if ((o as THREE.Mesh).isMesh && !/stain/.test(o.name)) drag.push(o as THREE.Mesh) })
    expect(d.geometry).not.toBe(biteMesh(v)!.geometry) // its own: laid on the dragged pose
    expect(Math.max(...offSkin(d, drag))).toBeLessThan(HUG_LIFT + 0.005)
  })
})

describe('nothing allocated per frame (cto FB9): the drink, the drying, the drag and the cover with the bite', () => {
  it('after the feed\'s placement frame', () => {
    const v = biteRig(), actor = standing(0)
    v.start('feed-kneel', 3, actor); v.update(1 / 60, actor)
    expect(counting(() => run(v, actor, 1.1))).toBe(0) // the kneel and the roll
    v.start('feed', 3, actor)
    expect(counting(() => run(v, actor, 3))).toBe(0) // the drink: the stain grows
    v.start('feed-rise', 1, actor)
    expect(counting(() => { run(v, actor, 1); v.end('feed-rise'); run(v, actor, 2) })).toBe(0) // it dries
    v.start(GRAB, 1.367, actor)
    // the grab: none but on the frame the hands close (the swap's first, as menagerieStep6r2.test.ts)
    const swapT = () => (v as unknown as { swap: { t: number } }).swap.t
    let n = 0
    for (const at of [...LETGO.grip['hide-release']].reverse()) {
      handsAt(actor, at)
      const first = swapT() === Infinity && !v.dragged.visible, k = counting(() => v.update(1 / 60, actor))
      if (!(first && swapT() !== Infinity)) n += k
    }
    expect(n).toBe(0)
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    n = 0 // in the hands (handsAt itself allocates: outside the count)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); n += counting(() => v.update(1 / 60, actor)) }
    expect(v.dragged.visible).toBe(true)
    expect(n).toBe(0)
    v.start('hide-cover', 3, actor) // the cover: none but on the let-go's swap's first frame
    n = 0
    for (let t = 0; t < 3; t += 1 / 60) { const was = swapT(), k = counting(() => v.update(1 / 60, actor)); if (!(was === Infinity && swapT() !== Infinity)) n += k }
    expect(n).toBe(0)
  })
})

describe('the let-go and the grab: the far end stays on the ground (the man\'s boots rose 30 cm, the girl\'s skirt)', () => {
  it('through the release (hands down to the crouch) the dragged pose\'s far end never lifts more than 3 cm over the drag\'s', () => {
    const actor = figure(false), v = makeRig(realDrag(LETGO.drag.underside))
    const hull = LETGO.drag.underside, far = hull.reduce((a, b) => (b[0] > a[0] ? b : a))
    const p = new THREE.Vector3(), farY = () => { v.dragged.updateMatrixWorld(true); return p.set(far[0], far[1], 0).applyMatrix4(v.dragged.matrixWorld).y }
    let dragMax = -Infinity, relMax = -Infinity
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor); dragMax = Math.max(dragMax, farY()) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, at); v.update(1 / 60, actor); if (v.dragged.visible) relMax = Math.max(relMax, farY()) }
    expect(relMax).toBeLessThan(dragMax + 0.03) // was +0.47 m (the grip raised over the ground on the first pitch)
  })
  it('the grab: the same, the release played backward', () => {
    const actor = figure(false), v = makeRig(realDrag(LETGO.drag.underside))
    const hull = LETGO.drag.underside, far = hull.reduce((a, b) => (b[0] > a[0] ? b : a))
    const p = new THREE.Vector3(), farY = () => { v.dragged.updateMatrixWorld(true); return p.set(far[0], far[1], 0).applyMatrix4(v.dragged.matrixWorld).y }
    v.start('hide-drag', 1.3, actor)
    let dragMax = -Infinity
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor); dragMax = Math.max(dragMax, farY()) }
    // the hands from the crouch back up (the release backward): each frame the dragged pose is posed at them
    let m = -Infinity
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, at); v.update(1 / 60, actor); m = Math.max(m, farY()) }
    expect(m).toBeLessThan(dragMax + 0.03)
  })
})

// --- the real art (ART_DIR) -----------------------------------------------------------------------------------------
const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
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

describe.skipIf(!ART)('the real art (ART_DIR): his snout on each human victim\'s bite point at every pull', () => {
  it('within 2 cm over the drink\'s loop, at headings 0 / 90 / 180 / 270 (the hero: within its die pose\'s height)', async () => {
    const fs = await nodeFs()
    const vg = await parse(fs.readFileSync(`${ART}/characters/fang-vampire.glb`))
    const actor = new THREE.Group(); actor.add(vg.scene)
    vg.scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(vg.scene, true), k = 1.9 / (box.max.y - box.min.y) // as the Menagerie stands him
    vg.scene.scale.multiplyScalar(k); vg.scene.position.y = -box.min.y * k
    let head: THREE.Object3D | undefined
    vg.scene.traverse((o) => { if (!head && /Head$/.test(o.name)) head = o })
    const feed = vg.animations.find((c) => c.name === 'feed')!
    const mx = new THREE.AnimationMixer(vg.scene); mx.clipAction(feed).play()
    // the snout: the bite target carried by his head, from the first pull's top (0.75 s, the artist's note)
    mx.setTime(0.75); actor.updateMatrixWorld(true)
    const snout = head!.worldToLocal(biteTarget(actor, new THREE.Vector3()))
    for (const v of FANG_DRAG_VICTIMS.filter((x) => !/deer/.test(x.lying))) {
      const g = await parse(fs.readFileSync(`${ART}/characters/${v.lying}.glb`))
      expect(g.animations.map((c) => c.name), `${v.lying}: fed-on`).toContain('fed-on')
      const rig = await VictimRig.load('a', { model: v.lying, height: v.height, buttons: BTN }, undefined, { loadAsync: async () => g })
      for (const deg of [0, 90, 180, 270]) {
        actor.rotation.y = THREE.MathUtils.degToRad(deg); mx.setTime(0); actor.updateMatrixWorld(true)
        rig.start('feed', feed.duration, actor, feed)
        for (let t = 0; t < 1; t += 1 / 60) rig.update(1 / 60, actor) // the roll in
        let worst = 0
        for (let i = 0; i <= 60; i++) {
          mx.setTime((feed.duration * i) / 60); actor.updateMatrixWorld(true)
          const s = head!.localToWorld(snout.clone()), b = rig.bitePoint(new THREE.Vector3())!
          worst = Math.max(worst, v.lying === 'fang-hero' ? Math.hypot(s.x - b.x, s.z - b.z) : s.distanceTo(b))
        }
        expect(worst, `${v.lying} at ${deg}`).toBeLessThan(0.02)
        rig.hide()
      }
    }
  }, 120_000)
})

// The game draws the dragged body as one instanced mesh with no skeleton: the strip goes on it at the neck's place in
// the dragged pose, as the Menagerie draws it (dragBiteGeometry: laid on the pose's skin). Baked per drag pose into arcade-frontend's
// src/art/fangDragBite.json (WRITE_DRAG_BITE=1 with ART_DIR); checked against the art whenever ART_DIR is set.
describe.skipIf(!ART)('the game\'s dragged stain (ART_DIR): fangDragBite.json is the strip the Menagerie draws on each dragged pose', () => {
  it('matches (or, WRITE_DRAG_BITE=1, writes) every drag pose\'s strip (its points and normals, laid on the pose\'s skin)', async () => {
    const fs = await nodeFs() as Fs & { writeFileSync(p: URL, s: string): void }
    const file = new URL('../../../arcade-frontend/src/art/fangDragBite.json', import.meta.url)
    const out: Record<string, { p: number[]; n: number[] }> = {}
    for (const d of FANG_DRAG_VICTIMS) {
      const load = { loadAsync: async (p: string) => parse(fs.readFileSync(p)) }
      const rig = await VictimRig.load(`${ART}/characters/${d.lying}.glb`, { model: d.lying, height: d.height, buttons: BTN }, `${ART}/characters/bodies/${d.body}.glb`, load)
      const g = rig.dragBiteGeometry
      if (!(FITS.victims as Record<string, unknown>)[d.lying]) { expect(g).toBeNull(); continue } // no usable fit (the deer): no dragged stain
      expect(g, `${d.id}: a fit and a strip`).not.toBeNull()
      const r = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => Array.from({ length: a.count * 3 }, (_, i) => +a.getComponent(Math.floor(i / 3), i % 3).toFixed(k))
      out[d.id] = { p: r(g!.getAttribute('position'), 4), n: r(g!.getAttribute('normal'), 3) }
    }
    const about = 'Of Fire and Fang 12.7: the bite strip on each dragged pose (its points p and normals n in the pose\'s frame, laid on its skin), as the Menagerie draws it (matchmaker-frontend menagerieBite.test.ts, WRITE_DRAG_BITE=1 ART_DIR=...); the deer have no fit, so no dragged stain'
    if (env.WRITE_DRAG_BITE) fs.writeFileSync(file, `{\n "about": ${JSON.stringify(about)},\n "poses": {\n${Object.entries(out).map(([k, m]) => `  "${k}": ${JSON.stringify(m)}`).join(',\n')}\n }\n}\n`)
    const got = JSON.parse(new TextDecoder().decode(fs.readFileSync(file as never))).poses as Record<string, { p: number[]; n: number[] }>
    expect(Object.keys(got).sort()).toEqual(Object.keys(out).sort())
    for (const id of Object.keys(out)) for (const k of ['p', 'n'] as const) out[id][k].forEach((x, i) => expect(Math.abs(x - got[id][k][i]), `${id}.${k}[${i}]`).toBeLessThan(2e-3))
  }, 120_000)
})
