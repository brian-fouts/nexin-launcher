import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { clearShift, LEG_CLEAR, VictimShow } from './menagerieVictimLogic'
import { contactOf, VictimRig } from './menagerieVictim'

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
const makeRig = () => {
  const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown) => VictimRig
  return new Rig(figure(true), [], { model: 'fang-worker', height: 1.72, buttons: { ...BUTTONS } })
}
const ahead = (root: THREE.Object3D, re: RegExp) => {
  const d: number[] = []
  root.updateMatrixWorld(true)
  root.traverse((x) => { if ((x as THREE.Bone).isBone && re.test(x.name)) d.push(x.getWorldPosition(new THREE.Vector3()).z) })
  return d
}

describe('VictimRig (Stand still after a drag, owner screenshot 2026-12-19)', () => {
  it('drag / feed / cover show it, never inside the legs; Stand still hides it at once', () => {
    const actor = figure(false), v = makeRig()
    for (const [b, k] of [['hide-drag', 'drag'], ['feed', 'feed'], ['hide-cover', 'cover']] as const) {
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
