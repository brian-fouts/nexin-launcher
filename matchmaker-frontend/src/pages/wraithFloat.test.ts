import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { FLOATERS, WRAITH, floatsUpright, wraithFloat } from './wraithFloat'
import menagerieSrc from './menagerieScene.ts?raw'
import crowdSrc from './crowdScene.ts?raw'

// the shared load path: CharacterActor.load gets the model from GLTFLoader; here it gets the synthetic rig below
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class { loadAsync() { return Promise.resolve({ scene: rig(), animations: clips() }) } },
}))
vi.mock('./wraithFloat', async (orig) => {
  const m = await orig<typeof import('./wraithFloat')>()
  return { ...m, wraithFloat: vi.fn(m.wraithFloat) }
})

// a Mixamo-style rig as the loader names it (':' dropped): Armature at 0.01 scale, hips 100 cm up, spine to the neck
function rig() {
  const root = new THREE.Group()
  const arm = new THREE.Group(); arm.name = 'Armature'; arm.scale.setScalar(0.01); root.add(arm)
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const b = new THREE.Bone(); b.name = `mixamorig${name}`; b.position.set(x, y, z); parent.add(b); return b
  }
  const hips = bone('Hips', arm, 0, 100)
  const spine = bone('Spine', hips, 0, 10), spine1 = bone('Spine1', spine, 0, 12), spine2 = bone('Spine2', spine1, 0, 14)
  bone('Head', bone('Neck', spine2, 0, 15), 0, 10)
  for (const s of ['Left', 'Right']) {
    const x = s === 'Left' ? 9 : -9
    bone(`${s}ToeBase`, bone(`${s}Foot`, bone(`${s}Leg`, bone(`${s}UpLeg`, hips, x, -5), 0, -45), 0, -45), 0, -5, 10)
  }
  root.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0))) // gives the loader a height
  return root
}

const quatTrack = (name: string, times: number[], angle: (t: number) => number, axis = new THREE.Vector3(1, 0, 0)) =>
  new THREE.QuaternionKeyframeTrack(`mixamorig${name}.quaternion`, times, times.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(axis, angle(t)).toArray()))
const posTrack = (name: string, times: number[], y: (t: number) => number) =>
  new THREE.VectorKeyframeTrack(`mixamorig${name}.position`, times, times.flatMap((t) => [0, y(t), 0]))
const span = (d: number) => Array.from({ length: 31 }, (_, i) => (d * i) / 30)

// clips that would break the float: a deep crouching walk, a lunge bent 70 deg forward, a hit thrown back, a fall
function clips() {
  const w = span(1.2), a = span(1.4), h = span(0.8), d = span(2.5)
  return [
    new THREE.AnimationClip('walk', 1.2, [posTrack('Hips', w, (t) => 100 - 30 * Math.abs(Math.sin(Math.PI * t / 1.2))),
      quatTrack('Hips', w, (t) => 0.2 * Math.sin(5 * t)), quatTrack('LeftUpLeg', w, (t) => Math.sin(5 * t)), quatTrack('RightLeg', w, (t) => -Math.sin(5 * t))]),
    new THREE.AnimationClip('attack', 1.4, [posTrack('Hips', a, (t) => 100 - 20 * t),
      quatTrack('Hips', a, (t) => 0.6 * Math.sin(Math.PI * t / 1.4)), quatTrack('Spine1', a, (t) => 0.6 * Math.sin(Math.PI * t / 1.4)),
      quatTrack('Spine2', a, (t) => 0.3 * t, new THREE.Vector3(0, 0, 1))]),
    new THREE.AnimationClip('hit', 0.8, [quatTrack('Hips', h, (t) => -1.2 * Math.sin(Math.PI * t / 0.8)), quatTrack('LeftFoot', h, () => 0.5)]),
    new THREE.AnimationClip('die', 2.5, [posTrack('Hips', d, (t) => 100 - 85 * Math.min(1, t / 1.5)),
      quatTrack('Hips', d, (t) => 1.4 * Math.min(1, t / 1.5)), quatTrack('LeftUpLeg', d, () => 1.2)]),
  ]
}

const HEM = 1.0 // the test rig's hips stand 1 m above its (bind-pose) hem

/** Plays `clip` on `root` at `n` evenly spaced times: hem height (hips Y - hem offset) and the spine's lean (deg). */
function sample(root: THREE.Object3D, clip: THREE.AnimationClip, n = 12) {
  const mixer = new THREE.AnimationMixer(root)
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true // the last frame is the clip's end, not its start again
  action.play()
  const hips = root.getObjectByName('mixamorigHips')!, neck = root.getObjectByName('mixamorigNeck')!
  const out: { hem: number; lean: number }[] = []
  for (let i = 0; i < n; i++) {
    mixer.setTime((clip.duration * i) / (n - 1))
    root.updateMatrixWorld(true)
    const h = hips.getWorldPosition(new THREE.Vector3()), k = neck.getWorldPosition(new THREE.Vector3())
    out.push({ hem: h.y - HEM, lean: THREE.MathUtils.radToDeg(k.sub(h).angleTo(new THREE.Vector3(0, 1, 0))) })
  }
  mixer.stopAllAction()
  return out
}

describe('wraith float (plan 2026-12-10 step 2, CTO H4/H5/H8)', () => {
  it('floats only the wraith, hero and game LOD alike', () => {
    expect(FLOATERS).toEqual(['wraith'])
    expect(floatsUpright('/art/characters/wraith.glb')).toBe(true)
    expect(floatsUpright('/art/characters/game/wraith.glb')).toBe(true)
    for (const id of ['zombie', 'skeleton', 'nightshade', 'werewolf', 'wraith-king']) expect(floatsUpright(`/art/characters/${id}.glb`)).toBe(false)
  })

  it('without the float the test clips do lean and sink (the fixture is a real test)', () => {
    const r = rig(), [walk, attack, hit] = clips()
    expect(Math.max(...sample(r, attack).map((s) => s.lean))).toBeGreaterThan(40)
    expect(Math.max(...sample(r, hit).map((s) => s.lean))).toBeGreaterThan(40)
    expect(Math.min(...sample(r, walk).map((s) => s.hem))).toBeLessThan(0)
  })

  it('[H8] every clip but die: spine within 20 deg of vertical, hem >= 0.05 m above the floor at >= 10 frames', () => {
    const r = rig()
    for (const clip of wraithFloat(r, clips(), HEM).filter((c) => c.name !== 'die')) {
      const s = sample(r, clip, 24)
      expect(s.length).toBeGreaterThanOrEqual(10)
      for (const { hem, lean } of s) {
        expect(lean, `${clip.name} lean`).toBeLessThanOrEqual(20)
        expect(hem, `${clip.name} hem`).toBeGreaterThanOrEqual(0.05)
        expect(hem, `${clip.name} hover`).toBeLessThanOrEqual(WRAITH.hover + WRAITH.bob + 1e-6)
      }
    }
  })

  it('[H8] die sinks to the floor: ends with the hem <= 0.1 m, never below it', () => {
    const r = rig(), die = wraithFloat(r, clips(), HEM).find((c) => c.name === 'die')!
    const s = sample(r, die, 30)
    expect(s[0].hem).toBeCloseTo(WRAITH.hover, 3)
    expect(s[s.length - 1].hem).toBeLessThanOrEqual(0.1)
    for (const { hem } of s) expect(hem).toBeGreaterThanOrEqual(-1e-6)
  })

  it('drops every leg track and keeps the rest', () => {
    const made = wraithFloat(rig(), clips(), HEM)
    const names = made.flatMap((c) => c.tracks.map((t) => t.name))
    expect(names.some((n) => /(UpLeg|Leg|Foot|ToeBase)\./.test(n))).toBe(false)
    expect(names).toContain('mixamorigSpine1.quaternion')
    expect(made.map((c) => [c.name, c.duration])).toEqual(clips().map((c) => [c.name, c.duration]))
  })

  it('[H4] built once per clip and shared by every clone; all clips in <= 20 ms', () => {
    const src = clips()
    const t0 = performance.now()
    const a = wraithFloat(rig(), src, HEM)
    const ms = performance.now() - t0
    expect(ms).toBeLessThanOrEqual(20)
    const b = wraithFloat(rig(), src, HEM) // another clone of the same model
    a.forEach((c, i) => expect(b[i]).toBe(c))
    a.forEach((c, i) => expect(c).not.toBe(src[i]))
  })

  it('[H5] the shared character loader floats the wraith for the Menagerie and the Crowd, and nothing else', async () => {
    const { CharacterActor } = await import('./menagerieCharacter')
    const { characterUrl, characterDetail } = await import('./menagerieLogic')
    const spy = vi.mocked(wraithFloat)
    spy.mockClear()
    const at = new THREE.Vector3()
    await CharacterActor.load(characterUrl('wraith', characterDetail('high')), at) // Menagerie, full model
    await CharacterActor.load(characterUrl('wraith', 'game'), at, undefined, undefined, { crowd: true }) // Crowd, game LOD
    expect(spy).toHaveBeenCalledTimes(2)
    spy.mockClear()
    await CharacterActor.load(characterUrl('zombie', characterDetail('high')), at)
    await CharacterActor.load(characterUrl('zombie', 'game'), at, undefined, undefined, { crowd: true })
    expect(spy).not.toHaveBeenCalled()
  })

  it('[H5] both the Menagerie and the Crowd load characters through CharacterActor.load(characterUrl(...))', () => {
    expect(menagerieSrc).toMatch(/CharacterActor\.load\(characterUrl\(/)
    expect(crowdSrc).toMatch(/CharacterActor\.load\(characterUrl\(/)
  })
})
