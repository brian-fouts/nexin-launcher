import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { DIE, FLOATERS, SWAY, WRAITH, floatsUpright, sinkCurve, wraithFloat } from './wraithFloat'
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

/**
 * `rig()` wearing a skinned robe: a skirt of rings from the hips (1 m) to the hem (floor), radius 0.2 m, and a blended
 * ring at the waist (Hips/Spine). `skirt`: 'hips' weights the whole skirt rigidly to the hips (the built Wraith today);
 * 'legs' weights its front to the thighs and its back to the thighs above the knee, the shins below (folds with the legs).
 */
function robed(skirt: 'hips' | 'legs') {
  const root = rig()
  root.updateMatrixWorld(true)
  const bones: THREE.Bone[] = []
  root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone) })
  const at = (n: string) => bones.findIndex((b) => b.name === `mixamorig${n}`)
  const pos: number[] = [], idx: number[] = [], wt: number[] = []
  const ring = (y: number, r: number, w: (x: number, z: number) => [number, number, number]) => {
    for (let i = 0; i < 12; i++) {
      const a = (2 * Math.PI * i) / 12, x = r * Math.sin(a), z = r * Math.cos(a), [i0, i1, w0] = w(x, z)
      pos.push(x, y, z); idx.push(i0, i1, 0, 0); wt.push(w0, 1 - w0, 0, 0)
    }
  }
  ring(1.1, 0.15, () => [at('Hips'), at('Spine'), 0.5])
  for (let y = 1.0; y >= -1e-9; y -= 0.1) {
    ring(Math.max(0, y), 0.15 + 0.05 * (1 - y), (x, z) => {
      const side = x >= 0 ? 'Left' : 'Right'
      if (skirt === 'hips' || y > 0.85) return [at('Hips'), 0, 1]
      return [at(z > 0.01 || y > 0.45 ? `${side}UpLeg` : `${side}Leg`), 0, 1]
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wt, 4))
  const robe = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial())
  robe.name = 'robe'
  root.add(robe)
  robe.bind(new THREE.Skeleton(bones))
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
  const k = (t: number) => THREE.MathUtils.smoothstep(t, 0.6, 1.8)
  return [
    new THREE.AnimationClip('walk', 1.2, [posTrack('Hips', w, (t) => 100 - 30 * Math.abs(Math.sin(Math.PI * t / 1.2))),
      quatTrack('Hips', w, (t) => 0.2 * Math.sin(5 * t)), quatTrack('LeftUpLeg', w, (t) => Math.sin(5 * t)), quatTrack('RightLeg', w, (t) => -Math.sin(5 * t))]),
    new THREE.AnimationClip('attack', 1.4, [posTrack('Hips', a, (t) => 100 - 20 * t),
      quatTrack('Hips', a, (t) => 0.6 * Math.sin(Math.PI * t / 1.4)), quatTrack('Spine1', a, (t) => 0.6 * Math.sin(Math.PI * t / 1.4)),
      quatTrack('Spine2', a, (t) => 0.3 * t, new THREE.Vector3(0, 0, 1))]),
    new THREE.AnimationClip('hit', 0.8, [quatTrack('Hips', h, (t) => -1.2 * Math.sin(Math.PI * t / 0.8)), quatTrack('LeftFoot', h, () => 0.5)]),
    // a kneeling fold like the built Wraith's (Kneeling Down + slump): hips 100 -> 40 cm, thighs forward, shins back
    new THREE.AnimationClip('die', 2.5, [posTrack('Hips', d, (t) => 100 - 60 * k(t)), quatTrack('Hips', d, (t) => 0.2 * k(t)),
      quatTrack('Spine1', d, (t) => 0.9 * k(t)), quatTrack('Spine2', d, (t) => 0.5 * k(t)),
      ...['Left', 'Right'].flatMap((s) => [quatTrack(`${s}UpLeg`, d, (t) => -1.45 * k(t)), quatTrack(`${s}Leg`, d, (t) => 2.9 * k(t))])]),
  ]
}

const HEM = 1.0 // the test rig's hips stand 1 m above its (bind-pose) hem

/**
 * Plays `clip` on `root` at `n` evenly spaced times: hem height (hips Y - hem offset), the spine's lean (deg), the hips'
 * height, the lowest robe vertex (skinned, exact; Infinity without a robe) and the lowest joint.
 */
function sample(root: THREE.Object3D, clip: THREE.AnimationClip, n = 12) {
  const mixer = new THREE.AnimationMixer(root)
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true // the last frame is the clip's end, not its start again
  action.play()
  const hips = root.getObjectByName('mixamorigHips')!, neck = root.getObjectByName('mixamorigNeck')!
  const robe = root.getObjectByName('robe') as THREE.SkinnedMesh | undefined
  const out: { hem: number; lean: number; hips: number; low: number; joint: number }[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    mixer.setTime((clip.duration * i) / (n - 1))
    root.updateMatrixWorld(true)
    const h = hips.getWorldPosition(new THREE.Vector3()), k = neck.getWorldPosition(new THREE.Vector3())
    let low = Infinity, joint = Infinity
    if (robe) for (let j = 0; j < robe.geometry.attributes.position.count; j++) low = Math.min(low, robe.getVertexPosition(j, v).applyMatrix4(robe.matrixWorld).y)
    root.traverse((o) => { if ((o as THREE.Bone).isBone) joint = Math.min(joint, o.getWorldPosition(v).y) })
    out.push({ hem: h.y - HEM, lean: THREE.MathUtils.radToDeg(k.sub(h).angleTo(new THREE.Vector3(0, 1, 0))), hips: h.y, low, joint })
  }
  mixer.stopAllAction()
  return out
}

/** The sink never goes back up and has no pop: each step down at most `pop` metres. */
function sinksSmoothly(hips: number[], pop: number) {
  for (let i = 1; i < hips.length; i++) {
    expect(hips[i], `frame ${i} up`).toBeLessThanOrEqual(hips[i - 1] + 1e-6)
    expect(hips[i - 1] - hips[i], `frame ${i} pop`).toBeLessThanOrEqual(pop)
  }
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

  it('die (step 11 follow-up): a robe that folds with the legs sinks to a heap, hips <= DIE.hips, nothing below the floor', () => {
    const r = robed('legs'), die = wraithFloat(r, clips(), HEM).find((c) => c.name === 'die')!
    const s = sample(r, die, 60)
    expect(s[0].hips).toBeCloseTo(HEM + WRAITH.hover, 3)
    const end = s[s.length - 1]
    expect(end.hips).toBeLessThanOrEqual(DIE.hips + 1e-3)
    expect(end.low).toBeLessThanOrEqual(0.1)
    for (const { low, joint } of s) { expect(low).toBeGreaterThanOrEqual(-1e-6); expect(joint).toBeGreaterThanOrEqual(-1e-6) }
    sinksSmoothly(s.map((x) => x.hips), 0.08)
  })

  it('die: a robe rigid on the hips (the Wraith as built) stops with its hem on the floor, never below it', () => {
    const r = robed('hips'), die = wraithFloat(r, clips(), HEM).find((c) => c.name === 'die')!
    const s = sample(r, die, 60)
    expect(s[0].low).toBeCloseTo(WRAITH.hover, 3)
    expect(s[s.length - 1].low).toBeLessThanOrEqual(0.1)
    for (const { low, joint } of s) { expect(low).toBeGreaterThanOrEqual(-1e-6); expect(joint).toBeGreaterThanOrEqual(-1e-6) }
    sinksSmoothly(s.map((x) => x.hips), 0.08)
  })

  it('die sink: an eased curve of clip time, timed to the clip\'s own drop, monotone and flat at both ends', () => {
    const times = Array.from({ length: 101 }, (_, i) => i / 40), ys = times.map((t) => 1 - 0.6 * THREE.MathUtils.smoothstep(t, 0.6, 1.8))
    const h = sinkCurve(times, ys, 2.5, 1.2, 0.4)
    expect(h[0]).toBe(1.2)
    expect(h[h.length - 1]).toBeCloseTo(0.4, 9)
    for (let i = 1; i < h.length; i++) expect(h[i]).toBeLessThanOrEqual(h[i - 1])
    const moving = times.filter((_, i) => i > 0 && h[i] < h[i - 1])
    expect(moving[0]).toBeGreaterThan(0.6) // starts once the clip's drop has begun
    expect(moving[moving.length - 1]).toBeLessThan(1.8) // and has landed by the end of it
    const flat = sinkCurve(times, times.map(() => 1), 2.5, 1.2, 0.4) // no drop of its own: 15%-75% of the clip
    expect(flat[times.indexOf(0.375)]).toBe(1.2)
    expect(flat[times.indexOf(1.875)]).toBeCloseTo(0.4, 9)
  })

  it('[H8] every clip but die is unchanged by the die sink and its floor guard (with or without a robe)', () => {
    const plain = wraithFloat(rig(), clips(), HEM), legs = wraithFloat(robed('legs'), clips(), HEM)
    for (const name of ['walk', 'attack', 'hit']) {
      const a = plain.find((c) => c.name === name)!, b = legs.find((c) => c.name === name)!
      expect(b.tracks.map((t) => [t.name, Array.from(t.times), Array.from(t.values)]))
        .toEqual(a.tracks.map((t) => [t.name, Array.from(t.times), Array.from(t.values)]))
    }
  })

  it('loops (idle, walk) keep only the thigh/shin rotations (the robe sways with them); attack/hit keep no leg track', () => {
    const t = span(1)
    const legs = (name: string) => new THREE.AnimationClip(name, 1, [quatTrack('Spine', t, () => 0.1),
      ...['Left', 'Right'].flatMap((s) => [quatTrack(`${s}UpLeg`, t, (x) => 0.05 * Math.sin(6 * x)), quatTrack(`${s}Leg`, t, () => 0.02),
        quatTrack(`${s}Foot`, t, () => 0.5), quatTrack(`${s}ToeBase`, t, () => 0.3), posTrack(`${s}UpLeg`, t, () => -5)])])
    const out = wraithFloat(rig(), ['idle', 'walk', 'attack', 'hit'].map(legs), HEM)
    const legTracks = (c: THREE.AnimationClip) => c.tracks.map((k) => k.name).filter((n) => /(UpLeg|Leg|Foot|ToeBase)\./.test(n)).sort()
    for (const c of out.slice(0, 2)) {
      expect(SWAY).toContain(c.name)
      expect(legTracks(c)).toEqual(['mixamorigLeftLeg.quaternion', 'mixamorigLeftUpLeg.quaternion', 'mixamorigRightLeg.quaternion', 'mixamorigRightUpLeg.quaternion'])
    }
    for (const c of out.slice(2)) expect(legTracks(c)).toEqual([])
    for (const c of out) expect(c.tracks.some((k) => k.name === 'mixamorigSpine.quaternion')).toBe(true)
  })

  it('[H4] built once per clip and shared by every clone; all clips (die floor guard included) in <= 20 ms', () => {
    // the fastest of 5 fresh builds (new clips: no cache), so a loaded test machine can't fail it; the limit is unchanged
    const runs = Array.from({ length: 5 }, () => {
      const r = robed('legs'), fresh = clips(), t0 = performance.now()
      wraithFloat(r, fresh, HEM)
      return performance.now() - t0
    })
    expect(Math.min(...runs)).toBeLessThanOrEqual(20)
    const src = clips()
    const a = wraithFloat(rig(), src, HEM)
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
