import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { clearShift, heldAt, holdsStill, LEG_CLEAR, pushTrail, trailDir, VictimShow } from './menagerieVictimLogic'
import { contactOf, handAnchor, VictimRig } from './menagerieVictim'
import { DEMO, FANG_DRAG_VICTIMS, RELEASE_S, demoAt } from './menagerieLogic'

const BUTTONS = { feed: 'feed', 'hide-drag': 'drag', 'hide-cover': 'cover' } as const

describe('victim body shows only during its own clip (owner 2026-12-19)', () => {
  it('drag, then its clip ends: hidden', () => {
    const v = new VictimShow({ ...BUTTONS })
    expect(v.start('hide-drag')).toBe('drag')
    expect(v.end('hide-drag')).toBe(null)
  })
  it('drag, then Stand still (or a gait): hidden at once; the late clip end changes nothing', () => {
    const v = new VictimShow({ ...BUTTONS })
    v.start('hide-drag'); v.hide()
    expect(v.kind).toBe(null)
    expect(v.end('hide-drag')).toBe(null)
  })
  it('feed, then walk: hidden; feed then claw rake: hidden', () => {
    const v = new VictimShow({ ...BUTTONS })
    v.start('feed'); v.hide()
    expect(v.kind).toBe(null)
    v.start('feed')
    expect(v.start('attack')).toBe(null)
  })
  it('feed, then drag: the drag body; the replaced feed ending keeps it', () => {
    const v = new VictimShow({ ...BUTTONS })
    v.start('feed')
    expect(v.start('hide-drag')).toBe('drag')
    expect(v.end('feed')).toBe('drag')
    expect(v.end('hide-drag')).toBe(null)
  })
  it('other buttons never show it', () => {
    const v = new VictimShow({ ...BUTTONS })
    for (const b of ['attack', 'burn', 'sleep', 'lie-down', 'get-up', 'die', 'stand']) expect(v.start(b)).toBe(null)
  })
})

describe('clearShift', () => {
  it('pushes the body past the legs', () => expect(clearShift([0.1, 0.3], [0.2, 0.9])).toBeCloseTo(0.3 + LEG_CLEAR - 0.2))
  it('leaves a clear body alone', () => {
    expect(clearShift([0.1, 0.3], [0.3 + LEG_CLEAR + 0.01, 1])).toBe(0)
    expect(clearShift([], [0])).toBe(0)
  })
})

// a stick figure of named Mixamo bones (no meshes): lying along +x (feet at +x), or standing facing +z
function figure(lying: boolean) {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, p: [number, number, number]) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(...p); parent.add(b); return b
  }
  const L = (x: [number, number, number], s: [number, number, number]) => (lying ? x : s)
  const hips = bone('mixamorigHips', root, L([1, 0.1, 0], [0, 1, 0]))
  const spine = bone('mixamorigSpine', hips, L([-0.2, 0, 0], [0, 0.2, 0]))
  const spine2 = bone('mixamorigSpine2', spine, L([-0.2, 0, 0], [0, 0.2, 0]))
  const neck = bone('mixamorigNeck', spine2, L([-0.2, 0, 0], [0, 0.2, 0]))
  bone('mixamorigHead', neck, L([-0.15, 0, 0], [0, 0.15, 0]))
  for (const [s, n] of [[1, 'Left'], [-1, 'Right']] as const) {
    const arm = bone(`mixamorig${n}Arm`, spine2, L([-0.1, 0, 0.2 * s], [0.2 * s, 0.1, 0.1]))
    bone(`mixamorig${n}Hand`, arm, L([0.3, 0, 0.1 * s], [0, -0.1, 0.3])) // standing: hands out front
    const up = bone(`mixamorig${n}UpLeg`, hips, L([0.05, 0, 0.1 * s], [0.1 * s, -0.05, 0]))
    const leg = bone(`mixamorig${n}Leg`, up, L([0.45, 0, 0], [0, -0.45, 0.25])) // standing: knees forward
    bone(`mixamorig${n}Foot`, leg, L([0.45, 0, 0], [0, -0.45, 0]))
  }
  // a shape to measure (the rig scales the body to its height, lying or standing)
  const shape = new THREE.Mesh(new THREE.BoxGeometry(...L([1.7, 0.25, 0.4], [0.4, 1.7, 0.25])), new THREE.MeshStandardMaterial())
  shape.position.set(...L([0.85, 0.125, 0], [0, 0.85, 0]))
  root.add(shape)
  root.updateMatrixWorld(true)
  return root
}
/** A rig; `drag`: with a dragged pose (a 1.2 m box from the grip toward +X, the ground 0.94 m below). */
const makeRig = (drag = false) => {
  const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown, d?: THREE.Object3D) => VictimRig
  const d = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.4).translate(0.6, -0.6, 0), new THREE.MeshStandardMaterial())
  return new Rig(figure(true), [], { model: 'fang-worker', height: 1.72, buttons: { ...BUTTONS, 'hide-release': 'drop' } }, drag ? d : undefined)
}
const dragged = (v: VictimRig) => v.dragged
const ahead = (root: THREE.Object3D, re: RegExp) => {
  const d: number[] = []
  root.updateMatrixWorld(true)
  root.traverse((x) => { if ((x as THREE.Bone).isBone && re.test(x.name)) d.push(x.getWorldPosition(new THREE.Vector3()).z) })
  return d
}

describe('VictimRig.load (CTO F6 round 1): a missing dragged pose degrades, never no victim', () => {
  const spec = { model: 'fang-worker', height: 1.72, buttons: { ...BUTTONS, 'hide-release': 'drop' } } as never
  const loader = (fail: RegExp) => ({
    loadAsync: (url: string) => fail.test(url) ? Promise.reject(new Error(`404 ${url}`)) : Promise.resolve({ scene: figure(true), animations: [] }),
  })
  it('drag GLB 404: still a rig with the feed body, no dragged pose', async () => {
    const v = await VictimRig.load('/body.glb', spec, '/drag.glb', loader(/drag/))
    expect(dragged(v).children.length).toBe(0)
    v.start('feed', 3); v.update(1 / 60, figure(false))
    expect(v.shown).toBe(true)
    v.start('hide-drag', 3); v.update(1 / 60, figure(false))
    expect(dragged(v).visible).toBe(false) // no pose to hold: the lying body stands in
  })
  it('the lying body itself failing still rejects (nothing to show)', async () => {
    await expect(VictimRig.load('/body.glb', spec, '/drag.glb', loader(/body/))).rejects.toThrow('404')
  })
  it('with both loaded: the dragged pose is there', async () => {
    const v = await VictimRig.load('/body.glb', spec, '/drag.glb', loader(/^$/))
    expect(dragged(v).children.length).toBe(1)
  })
})

describe('VictimRig (Stand still after a drag, owner screenshot 2026-12-19)', () => {
  it('feed / cover show it, never inside the legs; Stand still hides it at once', () => {
    const actor = figure(false), v = makeRig()
    for (const [b, k] of [['feed', 'feed'], ['hide-cover', 'cover']] as const) {
      v.start(b, 3)
      v.update(1 / 60, actor)
      expect(v.shown, k).toBe(true)
      expect(Math.min(...ahead(v.object, /./)), k).toBeGreaterThanOrEqual(Math.max(...ahead(actor, /(UpLeg|Leg|Foot)$/)) + LEG_CLEAR - 1e-6)
      v.hide()
      expect(v.shown, k).toBe(false)
      v.update(1 / 60, actor)
      expect(v.shown, k).toBe(false)
    }
  })
  it('hides when its clip ends, not when a replaced clip ends; another button hides it', () => {
    const v = makeRig()
    v.start('feed', 3); v.start('hide-drag', 3)
    v.end('feed')
    expect(v.shown).toBe(true)
    v.end('hide-drag')
    expect(v.shown).toBe(false)
    v.start('hide-drag', 3); v.start('attack', 1)
    expect(v.shown).toBe(false)
  })
})

describe('feed and cover: the body lies still (owner 2026-12-19, "it like yanks the body")', () => {
  // the clip bends the creature: its neck (head on it) dips forward and down, bobbing
  const neckTrack = () => new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1, 1.5, 2, 3],
    [0, 0.2, 0, 0, 0, 0.35, 0, -0.05, 0.4, 0, 0.02, 0.3, 0, 0.2, 0])
  it('samples the contact frame (head lowest) and puts the bones back', () => {
    const actor = figure(false), neck = actor.getObjectByName('mixamorigNeck')!
    const before = neck.position.clone()
    const c = contactOf(actor, new THREE.AnimationClip('feed', 3, [neckTrack()]), 'feed')!
    expect(c.ahead).toBeGreaterThan(0.3)
    expect(neck.position.distanceTo(before)).toBeLessThan(1e-9)
  })
  for (const [button, kind] of [['feed', 'feed'], ['hide-cover', 'cover']] as const) {
    it(`${kind}: at most 1 cm a frame along the ground while the head and hands move`, () => {
      const actor = figure(false), neck = actor.getObjectByName('mixamorigNeck')!
      const clip = new THREE.AnimationClip(button, 3, [neckTrack()])
      const v = makeRig()
      v.start(button, 3, actor, clip)
      const mx = new THREE.AnimationMixer(actor)
      mx.clipAction(clip).play()
      let last: THREE.Vector3 | null = null
      for (let i = 0; i < 170; i++) {
        mx.update(1 / 60)
        neck.position.x += Math.sin(i) * 0.03 // jitter on top: still no chase
        v.update(1 / 60, actor)
        const p = v.object.children[0].getWorldPosition(new THREE.Vector3()).setY(0)
        if (last) expect(p.distanceTo(last)).toBeLessThanOrEqual(0.01)
        last = p
        expect(Math.min(...ahead(v.object, /./))).toBeGreaterThan(Math.max(...ahead(actor, /(UpLeg|Leg|Foot)$/)))
      }
    })
  }
})

describe('F6 A3: the dragged body at the hand anchor', () => {
  it('drag and hold: the grip on the palms\' midpoint, feet away from the dragger; nothing lying', () => {
    const actor = figure(false), v = makeRig(true)
    v.start('hide-drag', 1.27, actor)
    v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    const d = dragged(v), feet = new THREE.Vector3(1, 0, 0).applyQuaternion(d.quaternion)
    expect(feet.z).toBeGreaterThan(0.999) // the figure faces +z: the body lies ahead of it
    const at = handAnchor(actor, new THREE.Vector3())!
    expect(Math.hypot(at.x - d.position.x, at.z - d.position.z)).toBeLessThan(1e-6) // the grip under the hands
    expect(d.position.y).toBeCloseTo(0.75, 6) // on the ground: the box reaches 0.75 m below its grip
    expect(v.gripGap(actor)).toBeCloseTo(Math.abs(at.y - 0.75), 6)
  })
  it('cover and drop: in the hands until RELEASE_S, then the lying body; the drop stays lying after its clip', () => {
    for (const [b, k] of [['hide-cover', 'cover'], ['hide-release', 'drop']] as const) {
      const actor = figure(false), v = makeRig(true)
      v.start(b, 2.9, actor)
      v.update(RELEASE_S[k] - 0.05, actor)
      expect(dragged(v).visible, k).toBe(true)
      v.update(0.1, actor)
      expect(dragged(v).visible, k).toBe(false)
      expect(v.gripGap(actor), k).toBe(Infinity)
      v.end(b)
      expect(v.shown, k).toBe(k === 'drop')
      v.hide()
      expect(v.shown, k).toBe(false)
    }
  })
  it('the let-go swap: the lying body takes the dragged pose\'s place (centre moves <= 10 cm, G6), feet the same way', () => {
    for (const [b, k] of [['hide-cover', 'cover'], ['hide-release', 'drop']] as const) {
      const actor = figure(false), v = makeRig(true)
      v.start(b, 2.9, actor)
      v.update(RELEASE_S[k] - 0.05, actor)
      const before = new THREE.Box3().setFromObject(dragged(v)).getCenter(new THREE.Vector3())
      v.update(0.1, actor)
      v.object.updateMatrixWorld(true)
      let shape!: THREE.Object3D // the lying figure's shape (the 1.7 m box), not the dragged pose
      v.object.traverse((o) => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).geometry as THREE.BoxGeometry).parameters?.width === 1.7) shape = o })
      expect(shape.visible && dragged(v).visible === false, k).toBe(true)
      const after = new THREE.Box3().setFromObject(shape).getCenter(new THREE.Vector3())
      expect(Math.hypot(after.x - before.x, after.z - before.z), k).toBeLessThanOrEqual(0.10)
      const s = new THREE.Box3().setFromObject(shape).getSize(new THREE.Vector3())
      expect(s.z, k).toBeGreaterThan(s.x) // lies along the drag (+z), as the dragged pose did
    }
  })
  it('holdsStill: he stands for drag / cover / drop (the clips are in place), walks on for the rest', () => {
    for (const k of ['drag', 'cover', 'drop'] as const) expect(holdsStill(k), k).toBe(true)
    expect(holdsStill('feed')).toBe(false)
    expect(holdsStill(undefined)).toBe(false)
  })
  it('pushTrail: the blend into the clip (hands moving ahead) starts afresh, so the feet stay ahead of him', () => {
    const t: [number, number][] = []
    for (let z = 0.2; z <= 0.9; z += 0.05) pushTrail(t, [0, z], [0, 1]) // hands blend 0.7 m forward (round 2 bug)
    expect(t.length).toBe(1)
    expect(trailDir(t, [0, 1])).toEqual([0, 1])
    for (let z = 0.9; z >= -0.5; z -= 0.016) pushTrail(t, [0, z], [0, 1]) // then he walks back
    expect(trailDir(t, [0, 1])[1]).toBeCloseTo(1, 6)
    pushTrail(t, [0, -0.505], [0, 1]) // under 2 cm: no point
    expect(t[t.length - 1][1]).toBeGreaterThan(-0.51)
  })
  it('heldAt: drag always, cover / drop until the let-go, feed never', () => {
    expect(heldAt('drag', 99)).toBe(true)
    expect(heldAt('cover', RELEASE_S.cover - 0.01)).toBe(true)
    expect(heldAt('cover', RELEASE_S.cover)).toBe(false)
    expect(heldAt('drop', RELEASE_S.drop + 0.01)).toBe(false)
    expect(heldAt('feed', 0)).toBe(false)
  })
  it('trailDir: the facing until the hands move, then back along their path (a turn swings the feet)', () => {
    expect(trailDir([], [0, 1])).toEqual([0, 1])
    const back = trailDir([[0, 2], [0, 1.5], [0, 1], [0, 0.5], [0, 0]], [0, 1])
    expect(back[1]).toBeCloseTo(1, 6)
    const turned = trailDir([[0, 1], [0, 0.5], [0, 0], [-0.5, 0], [-1, 0]], [1, 0]) // the hands went -z, then turned to -x
    expect(turned[0]).toBeGreaterThan(0.99)
  })
  it('the drag victims: six, each a body file and a lying character', () => {
    expect(FANG_DRAG_VICTIMS.map((v) => v.id)).toEqual(['worker', 'girl', 'soldier', 'hero', 'hind', 'stag'])
    for (const v of FANG_DRAG_VICTIMS) expect(v.body).toBe('fang-drag-' + v.id)
  })
})

describe('F6 A3: the drag demo path', () => {
  it('4 m backwards at 1.0 m/s: straight, a 90-degree turn, straight; no jumps', () => {
    expect(DEMO).toMatchObject({ length: 4, speed: 1.0 })
    expect(demoAt(0)).toMatchObject({ x: 0, facing: 0 }); expect(demoAt(0).z).toBeCloseTo(0, 9)
    let walked = 0, prev = demoAt(0)
    for (let i = 1; i <= 400; i++) {
      const p = demoAt(i * 0.01)
      const step = Math.hypot(p.x - prev.x, p.z - prev.z)
      expect(step).toBeLessThan(0.0101)
      walked += step
      prev = p
    }
    expect(walked).toBeCloseTo(4, 2)
    expect(prev.facing).toBeCloseTo(Math.PI / 2, 6)
    // he walks backwards: the step is opposite his facing
    const a = demoAt(3), b = demoAt(3.01)
    expect((b.x - a.x) * Math.sin(a.facing) + (b.z - a.z) * Math.cos(a.facing)).toBeLessThan(0)
    expect(demoAt(9)).toEqual(demoAt(4))
  })
})
