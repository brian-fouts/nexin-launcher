import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { clearShift, heldAt, holdsStill, LEG_CLEAR, VictimShow } from './menagerieVictimLogic'
import { contactOf, handAnchor, SWAP_S, VictimRig } from './menagerieVictim'
import { DRAG, dragQuat, solvePitch } from './fangDragMath'
import { BUTTONS, figure, handsAt, makeRig, realDrag } from './menagerieVictim.testkit'
import LETGO from './menagerieLetGo.json'
import { FANG_DRAG_VICTIMS, RELEASE_S } from './menagerieLogic'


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
  it('feed, then a control: hidden; feed then claw rake or its end: still lying (step 4 review: no pop out)', () => {
    const v = new VictimShow({ ...BUTTONS })
    v.start('feed'); v.hide()
    expect(v.kind).toBe(null)
    v.start('feed')
    expect(v.start('attack')).toBe('feed')
    expect(v.active).toBe(false) // lying, no longer being fed
    expect(v.stays).toBe(true)
    v.start('feed')
    expect(v.end('feed')).toBe('feed')
    expect(v.active).toBe(false)
    expect(v.start('hide-cover')).toBe('cover')
    expect(v.start('attack')).toBe(null) // a cover's body goes with another clip
  })
  it('another action keeps a lying body; a control keeps one in the hands or being fed on (he rises first)', () => {
    const v = new VictimShow({ ...BUTTONS, 'hide-release': 'drop' })
    for (const [b, action, control] of [['feed', true, true], ['hide-release', true, false], ['hide-drag', true, true], ['hide-cover', false, false]] as const) {
      v.start(b)
      expect([v.keepsOn(false), v.keepsOn(true)], b).toEqual([action, control])
    }
    v.start('feed'); v.end('feed') // fed and left lying: a control clears it
    expect([v.keepsOn(false), v.keepsOn(true)]).toEqual([true, false])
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
  it('hides when its clip ends, not when a replaced clip ends; another button hides a fed body', () => {
    const v = makeRig()
    v.start('feed', 3); v.start('hide-drag', 3)
    v.end('feed')
    expect(v.shown).toBe(true)
    v.end('hide-drag')
    expect(v.shown).toBe(false)
    v.start('feed', 3); v.start('attack', 1)
    expect(v.shown).toBe(true) // step 4 review: a fed body stays lying, no pop out
    expect(v.stays).toBe(true)
    v.hide()
    expect(v.shown).toBe(false)
  })
  it('a drag cut short by another clip (a hit, a death) lets go: the body lies there, never vanishes (FB12)', () => {
    const actor = figure(false), v = makeRig(true)
    v.start('hide-drag', 1.27, actor)
    for (let i = 0; i < 30; i++) v.update(1 / 60, actor)
    expect(v.dragging).toBe(true)
    v.start('attack', 1)
    expect(v.dragging).toBe(false)
    v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    expect(dragged(v).visible).toBe(false) // lying, at once
    v.start('hit', 1); v.end('attack')
    expect(v.shown).toBe(true) // it stays lying until a control hides it
    v.hide()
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

describe('step 4 review round 2: the reviewer\'s paths', () => {
  const neckOf = (v: VictimRig) => { v.object.updateMatrixWorld(true); return v.object.children.find((c) => c !== v.dragged)!.getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3()) }
  const bonesOf = (v: VictimRig) => { const out: number[] = []; v.object.children.find((c) => c !== v.dragged)!.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(...o.getWorldPosition(new THREE.Vector3()).toArray()) }); return out }
  // the real let-go: his grip over the clips (menagerieLetGo.json, scripts/drag-letgo.mjs) and the real dragged pose's
  // underside; the lowest point over every vertex (not a sample of them) within 2 cm of the ground every held frame
  for (const [path, clips] of [['Drag body -> Drop body', ['hide-drag', 'hide-release']], ['Drag hold -> Stand still (let-go)', ['hide-drag-hold', 'hide-release']],
    ['Drag body -> Cover body', ['hide-drag', 'hide-cover']]] as const) {
    it(`let-go on the real clips, ${path}: the dragged body's lowest point within +-2 cm`, () => {
      const actor = figure(false), v = makeRig(realDrag(LETGO.drag.underside), { 'hide-drag-hold': 'drag' })
      let lowest = Infinity, highest = -Infinity, held = 0
      for (const clip of clips) {
        const grip = LETGO.grip[clip]
        v.start(clip, grip.length / 60, actor)
        for (const at of grip) {
          handsAt(actor, at)
          v.update(1 / 60, actor)
          if (!dragged(v).visible) continue
          held++
          dragged(v).updateMatrixWorld(true)
          const y = new THREE.Box3().setFromObject(dragged(v), true).min.y
          lowest = Math.min(lowest, y); highest = Math.max(highest, y)
        }
      }
      expect(held).toBeGreaterThan(clips[0] === 'hide-drag' ? 90 : 160)
      expect(lowest).toBeGreaterThanOrEqual(-0.02)
      expect(highest).toBeLessThanOrEqual(0.02)
    })
  }
  it('Drag -> Feed: the body lets go, then he kneels and drinks; once it shows it never moves, its pose holds once its arms are down', () => {
    const actor = figure(false), v = makeRig(realDrag(LETGO.drag.underside), { 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    const neck = actor.getObjectByName('mixamorigNeck')!
    const feed = new THREE.AnimationClip('feed', 1, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1], [0, 0, 1.5, 0, 0, 1.5])])
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, at); v.update(1 / 60, actor) }
    v.start('hide-release', 0.367, actor) // the graph's route to Feed: let go, stand, kneel, drink
    let first: number[] | null = null, neck0: THREE.Vector3 | null = null
    const watch = () => {
      if (!v.shown || v.swapShare === 1) return
      const n = neckOf(v)
      if (!neck0) neck0 = n; else expect(n.distanceTo(neck0)).toBeLessThan(1e-6) // its place: from the first frame
      if (v.armsUp > 0 || v.swapShare > 0) return // step 6 review: the arms come down from over its head (ARMS_S)
      const now = bonesOf(v)
      if (!first) first = now
      else now.forEach((x, i) => expect(Math.abs(x - first![i])).toBeLessThan(1e-6))
    }
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, at); v.update(1 / 60, actor); watch() }
    v.end('hide-release'); v.update(1 / 60, actor); watch()
    handsAt(actor, [0.2, 0.9, 0.3])
    v.start('feed-kneel', 1, actor, feed); for (let i = 0; i < 42; i++) { v.update(1 / 60, actor); watch() }
    v.end('feed-kneel'); v.update(1 / 60, actor); watch() // the kneel runs out a frame before the drink starts (live order)
    v.start('feed', 1, actor, feed); for (let i = 0; i < 60; i++) { v.update(1 / 60, actor); watch() }
    expect(first).not.toBe(null)
    expect(v.drained).toBeGreaterThan(0.9) // fed on where it fell
    expect(neck.position.z).toBe(0)
  })
  it('Walk, Kneel to feed, Stand still: he rises from the body; it stays where it lay (it jumped 18 cm)', () => {
    const actor = figure(false), v = makeRig(false, { 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    const feed = new THREE.AnimationClip('feed', 1, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1], [0, 0, 0.3, 0, 0, 0.3])])
    v.hide() // Walk cleared the old body: a fresh one
    v.start('feed-kneel', 1, actor, feed)
    v.update(1 / 60, actor)
    const at = [...neckOf(v).toArray(), ...bonesOf(v)]
    // he kneels: his legs come forward (a body placed again now would be pushed clear of them)
    for (const n of ['mixamorigLeftUpLeg', 'mixamorigRightUpLeg']) actor.getObjectByName(n)!.rotation.x = -1.2
    actor.updateMatrixWorld(true)
    for (let i = 0; i < 41; i++) v.update(1 / 60, actor)
    v.end('feed-kneel'); v.update(1 / 60, actor) // the live order: the kneel ends, then the drink starts
    v.start('feed', 1, actor, feed)
    for (let i = 0; i < 60; i++) v.update(1 / 60, actor)
    // Stand still (the scene: a control hides the body unless it keeps on it), then the graph rises
    if (!v.keepsOn(true)) v.hide()
    v.start('feed-rise', 1, actor, feed); v.end('feed')
    for (let i = 0; i < 48; i++) {
      v.update(1 / 60, actor)
      expect(v.shown).toBe(true)
      ;[...neckOf(v).toArray(), ...bonesOf(v)].forEach((x, k) => expect(Math.abs(x - at[k])).toBeLessThan(1e-6))
    }
    v.end('feed-rise'); v.update(1 / 60, actor)
    expect(v.shown).toBe(true) // lying where it was until the next control
    expect(v.keepsOn(true)).toBe(false)
  })
})

describe('AS6 re-review: the rise keeps the drained body', () => {
  const neckOf = (v: VictimRig) => { v.object.updateMatrixWorld(true); return v.object.children.find((c) => c !== v.dragged)!.getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3()) }
  const bonesOf = (v: VictimRig) => { const out: number[] = []; v.object.children.find((c) => c !== v.dragged)!.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(...o.getWorldPosition(new THREE.Vector3()).toArray()) }); return out }
  it('feed ends, he stands 0.5 m off, then rises: same colour, same place, every frame of the rise and after', () => {
    const actor = figure(false), v = makeRig(false, { 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    const feed = new THREE.AnimationClip('feed', 1, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1], [0, 0, 0.3, 0, 0, 0.3])])
    v.hide()
    v.start('feed-kneel', 1, actor, feed)
    for (let i = 0; i < 42; i++) v.update(1 / 60, actor)
    v.end('feed-kneel'); v.update(1 / 60, actor)
    v.start('feed', 2, actor, feed)
    for (let i = 0; i < 120; i++) v.update(1 / 60, actor)
    v.end('feed'); v.update(1 / 60, actor) // the drink's end first (the Menagerie's Run -> Feed -> Stand order)
    const drained = v.drained, at = [...neckOf(v).toArray(), ...bonesOf(v)]
    expect(drained).toBeGreaterThan(0.9)
    actor.position.x += 0.5; actor.updateMatrixWorld(true) // his root drifted over the clip (past stillAt's 0.3 m)
    v.start('feed-rise', 0.8, actor, feed)
    for (let i = 0; i < 48; i++) {
      v.update(1 / 60, actor)
      expect(v.shown).toBe(true)
      expect(v.drained).toBe(drained) // never back to full colour, and no more drain while he rises
      ;[...neckOf(v).toArray(), ...bonesOf(v)].forEach((x, k) => expect(Math.abs(x - at[k])).toBeLessThan(1e-6))
    }
    v.end('feed-rise'); v.update(1 / 60, actor)
    expect(v.drained).toBe(drained)
    ;[...neckOf(v).toArray(), ...bonesOf(v)].forEach((x, k) => expect(Math.abs(x - at[k])).toBeLessThan(1e-6))
  })
})

describe('step 4 review: no sink, no pop, no jump', () => {
  const lyingShape = (v: VictimRig) => { v.object.updateMatrixWorld(true); return v.object.children.find((c) => c !== v.dragged)!.getObjectByName('mixamorigNeck')!.getWorldPosition(new THREE.Vector3()) }
  it('let-go: the hands come down to the ground, the dragged body\'s lowest point stays >= -2 cm', () => {
    for (const [b, k] of [['hide-cover', 'cover'], ['hide-release', 'drop']] as const) {
      const actor = figure(false), v = makeRig(true)
      const hands = ['mixamorigLeftHand', 'mixamorigRightHand'].map((n) => actor.getObjectByName(n)!)
      v.start('hide-drag', 1.3, actor)
      for (let i = 0; i < 20; i++) v.update(1 / 60, actor)
      v.start(b, 2.9, actor)
      let lowest = Infinity, frames = 0
      for (let t = 0; t < RELEASE_S[k]; t += 1 / 60) {
        for (const h of hands) h.position.y -= 1.3 / (RELEASE_S[k] * 60) // the hands to ~10 cm off the ground
        actor.updateMatrixWorld(true)
        v.update(1 / 60, actor)
        if (!dragged(v).visible) continue
        frames++
        dragged(v).updateMatrixWorld(true)
        lowest = Math.min(lowest, new THREE.Box3().setFromObject(dragged(v)).min.y)
      }
      expect(frames, k).toBeGreaterThan(10)
      expect(lowest, k).toBeGreaterThanOrEqual(-0.02)
      expect(lowest, k).toBeLessThanOrEqual(0.02) // the far end on the ground, not floating
    }
  })
  it('feed: lies where it was after the rise and a claw rake; Feed again from there takes the same body', () => {
    const actor = figure(false), v = makeRig(false, { 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    v.start('feed', 1, actor)
    for (let i = 0; i < 60; i++) v.update(1 / 60, actor)
    const at = lyingShape(v)
    v.start('feed-rise', 0.8, actor); v.end('feed')
    for (let i = 0; i < 50; i++) v.update(1 / 60, actor)
    v.end('feed-rise'); v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    expect(lyingShape(v).distanceTo(at)).toBeLessThan(1e-6)
    v.start('attack', 1.2, actor); v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    v.start('feed', 1, actor); v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    expect(lyingShape(v).distanceTo(at)).toBeLessThan(1e-6) // no pop in: the same body, where it lay
  })
  it('kneel -> feed -> rise: the body never moves more than 3 cm a frame (it jumped 19 cm at both joins)', () => {
    const actor = figure(false), v = makeRig(false, { 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    const neck = actor.getObjectByName('mixamorigNeck')!
    const kneel = new THREE.AnimationClip('feed-kneel', 0.7, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 0.7], [0, 0.2, 0, 0, 0, 3.4])])
    const feed = new THREE.AnimationClip('feed', 1, [new THREE.VectorKeyframeTrack('mixamorigNeck.position', [0, 1], [0, 0, 3.2, 0, 0, 3.2])])
    let last: THREE.Vector3 | null = null
    const run = (n: number) => { for (let i = 0; i < n; i++) {
      v.update(1 / 60, actor)
      const p = lyingShape(v)
      if (last) expect(p.distanceTo(last)).toBeLessThanOrEqual(0.03)
      last = p
    } }
    v.start('feed-kneel', 0.7, actor, kneel); run(40)
    expect(v.drained).toBe(0) // kneeling: the drink (and the drain) not begun
    v.start('feed', 1, actor, feed); v.end('feed-kneel'); run(60)
    expect(v.drained).toBeGreaterThan(0.9)
    v.start('feed-rise', 0.8, actor, kneel); v.end('feed'); run(48)
    expect(neck.position.z).toBe(0) // contact sampling put the bones back
  })
})

describe('F6 A3: the dragged body at the hand anchor', () => {
  it('drag and hold: the grip on the palms\' midpoint, feet away from the dragger; nothing lying', () => {
    const actor = figure(false), v = makeRig(true)
    v.start('hide-drag', 1.27, actor)
    v.update(1 / 60, actor)
    expect(v.shown).toBe(true)
    const d = dragged(v), feet = new THREE.Vector3(1, 0, 0).applyQuaternion(d.quaternion).setY(0).normalize()
    expect(feet.z).toBeGreaterThan(0.999) // the figure faces +z: the body lies ahead of it
    const at = handAnchor(actor, new THREE.Vector3())!
    expect(Math.hypot(at.x - d.position.x, at.z - d.position.z)).toBeLessThan(1e-6) // the grip under the hands
    expect(d.position.y - at.y).toBeGreaterThanOrEqual(0) // lifted at most DRAG.lift on a pull (the game's G4)
    expect(d.position.y - at.y).toBeLessThanOrEqual(DRAG.lift)
    expect(v.gripGap(actor)).toBeLessThanOrEqual(0.05) // FB12: the grip on the palms
    // G5: pitched about the grip as the game's solve gives (the far end toward the ground; this stick figure's hands
    // are too high for it to reach, so the pitch is at its limit)
    const want = dragQuat(new THREE.Quaternion(), v.dragYaw, solvePitch(d.position.y, { grip: 0.75, contactX: 0.6, midX: 0.6 }, 0))
    expect(d.quaternion.angleTo(want)).toBeLessThan(1e-6)
  })
  it('cover and drop: in the hands until RELEASE_S, then the lying body; the drop stays lying after its clip', () => {
    for (const [b, k] of [['hide-cover', 'cover'], ['hide-release', 'drop']] as const) {
      const actor = figure(false), v = makeRig(true)
      v.start(b, 2.9, actor)
      v.update(RELEASE_S[k] - 0.05, actor)
      expect(dragged(v).visible, k).toBe(true)
      v.update(0.1, actor)
      expect(v.gripGap(actor), k).toBe(Infinity)
      expect(dragged(v).visible, k).toBe(false) // no skeleton to fit (a stick figure): swapped at once, never see-through
      v.update(SWAP_S, actor)
      expect(dragged(v).visible, k).toBe(false)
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
      v.update(SWAP_S, actor) // the cross-fade over (step 6 review)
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
  it('heldAt: drag always, cover / drop until the let-go, feed never', () => {
    expect(heldAt('drag', 99)).toBe(true)
    expect(heldAt('cover', RELEASE_S.cover - 0.01)).toBe(true)
    expect(heldAt('cover', RELEASE_S.cover)).toBe(false)
    expect(heldAt('drop', RELEASE_S.drop + 0.01)).toBe(false)
    expect(heldAt('feed', 0)).toBe(false)
  })
  it('the drag victims: six, each a body file and a lying character', () => {
    expect(FANG_DRAG_VICTIMS.map((v) => v.id)).toEqual(['worker', 'girl', 'soldier', 'hero', 'hind', 'stag'])
    for (const v of FANG_DRAG_VICTIMS) expect(v.body).toBe('fang-drag-' + v.id)
  })
})
