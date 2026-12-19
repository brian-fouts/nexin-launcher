import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor } from './menagerieCharacter'
import { buttons } from './menagerieLogic'
import tsx from './Menagerie.tsx?raw'

// Owner/verifier 2026-12-19 (fang-worker-girl): the review note covered the model and Carry water didn't visibly
// start (a one-cycle carry played once over the walk). Carries are gaits now, and nothing sits over the view.
const X = new THREE.Vector3(1, 0, 0)
const still = (name: string, d: number, a = 0) => {
  const q = new THREE.Quaternion().setFromAxisAngle(X, a).toArray()
  return new THREE.AnimationClip(name, d, [new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, d], [...q, ...q])])
}
function model() {
  const g = new THREE.Group(); g.name = 'model'
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 0.3).translate(0, 0.85, 0)))
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); g.add(hips)
  return g
}

describe('carry clips are gaits', () => {
  const clips = () => [still('idle', 2), still('walk', 1), still('run', 0.7), still('carry_water', 1.1, 0.2), still('carry_wood', 1.1, 0.3), still('chop', 2)]
  it('listed with the gaits (green, highlighted while on), not as one-shot actions', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    expect(a.gaits).toEqual(expect.arrayContaining(['walk', 'run', 'carry_water', 'carry_wood']))
    expect(a.actions).not.toContain('carry_water')
    expect(a.actions).toContain('chop')
    const b = buttons(a.gaits, a.actions).find((x) => x.verb === 'carry_water')!
    expect(b.kind).toBe('gait')
  })
  it('choosing Carry water plays the carry loop and keeps playing it', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    a.move({ speed: 1, gait: 'walk' })
    for (let i = 0; i < 30; i++) a.update(1 / 60)
    a.move({ speed: 1, gait: 'carry_water' })
    for (let i = 0; i < 240; i++) { a.update(1 / 60); if (i % 60 === 0) a.move({ speed: 1, gait: 'carry_water' }) }
    const act = (a as unknown as { clips: Map<string, THREE.AnimationAction> }).clips.get("carry_water")!
    expect(act.isRunning()).toBe(true)
    expect(act.getEffectiveWeight()).toBeGreaterThan(0.99)
    expect((a as unknown as { clips: Map<string, THREE.AnimationAction> }).clips.get('walk')!.getEffectiveWeight()).toBeLessThan(0.01)
  })
})

describe('nothing covers the Menagerie view', () => {
  it('the name line and the review note are outside .mng-view', () => {
    const view = tsx.slice(tsx.indexOf('<div className="mng-view"'))
    const end = view.indexOf('</div>\n          {creature.vehicle')
    expect(end).toBeGreaterThan(0)
    const inView = view.slice(0, end)
    expect(inView).not.toContain('mng-caption')
    expect(inView).not.toContain('creature.review')
    expect(tsx.indexOf('data-testid="mng-title"')).toBeLessThan(tsx.indexOf('<div className="mng-view"'))
  })
})
