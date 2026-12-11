import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FRAME_VIEWS, GAME_TILT, frameCamera, framesRequest, validSeek } from './menagerieFrames'
import { CharacterActor } from './menagerieCharacter'

const LIST = [{ id: 'werewolf', model: 'werewolf' }, { id: 'wolf' }]

describe('?frames= request (CTO W9)', () => {
  it('needs frames=1 and a pick that names a character', () => {
    expect(framesRequest('?pick=werewolf&frames=1', LIST)).toBe('werewolf')
    expect(framesRequest('?pick=werewolf', LIST)).toBeNull()
    expect(framesRequest('?pick=werewolf&frames=yes', LIST)).toBeNull()
    expect(framesRequest('?pick=wolf&frames=1', LIST)).toBeNull() // a procedural animal: no clips to seek
    expect(framesRequest('?pick=nobody&frames=1', LIST)).toBeNull()
    expect(framesRequest('?frames=1', LIST)).toBeNull()
  })

  it('accepts only a known clip, a finite time inside it and a known view', () => {
    const clips = [{ name: 'walk', seconds: 1 }]
    expect(validSeek(clips, 'walk', 0, 'side')).toBe(true)
    expect(validSeek(clips, 'walk', 1, 'game')).toBe(true)
    for (const [c, t, v] of [['run', 0, 'side'], ['walk', -0.1, 'side'], ['walk', 1.5, 'side'], ['walk', NaN, 'side'], ['walk', '0', 'side'],
      ['walk', 0, 'top'], [{ toString: () => 'walk' }, 0, 'side']] as [unknown, unknown, unknown][]) expect(validSeek(clips, c, t, v)).toBe(false)
    expect(FRAME_VIEWS).toEqual(['side', 'game'])
  })
})

describe('frame strip cameras', () => {
  it('side: level, from the left (+x), at mid-height, 3.6 heights away', () => {
    const c = frameCamera('side', [9, 0, 0], 1.8)
    expect(c.target).toEqual([9, 0.9, 0])
    expect(c.position[0]).toBeCloseTo(9 + 6.48)
    expect(c.position[1]).toBeCloseTo(0.9)
    expect(c.position[2]).toBeCloseTo(0)
  })

  it('game: from the front (+z), tilted GAME_TILT from straight down', () => {
    const c = frameCamera('game', [0, 0, 0], 2)
    const d = c.position.map((x, i) => x - c.target[i])
    expect(Math.atan2(d[2], d[1])).toBeCloseTo(GAME_TILT)
    expect(d[0]).toBeCloseTo(0)
    expect(Math.hypot(...d)).toBeCloseTo(6.8)
  })
})

describe('CharacterActor.seek (frame strips by clip time, W6)', () => {
  function actor() {
    const model = new THREE.Group()
    model.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)))
    const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); model.add(hips)
    const track = (d: number) => new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, d], [0, 1, 0, 0, 1, 2])
    const clips = [new THREE.AnimationClip('idle', 1, [track(1)]), new THREE.AnimationClip('walk', 1, [track(1)]), new THREE.AnimationClip('die', 2, [track(2)])]
    const a = CharacterActor.fromModel(model, clips, new THREE.Vector3(0, 0, 0))
    let hip: THREE.Object3D | undefined
    a.object.traverse((o) => { if (o.name === 'mixamorigHips') hip = o })
    return { a, hipZ: () => hip!.position.z }
  }

  it('lists the clips with their lengths', () => {
    expect(actor().a.clipList()).toEqual([{ name: 'idle', seconds: 1 }, { name: 'walk', seconds: 1 }, { name: 'die', seconds: 2 }])
  })

  it('poses the clip alone at exactly t: no fade, one-shots hold their last frame', () => {
    const { a, hipZ } = actor()
    expect(a.seek('walk', 0.5)).toBe(true)
    expect(hipZ()).toBeCloseTo(1)
    expect(a.seek('die', 2)).toBe(true)
    expect(hipZ()).toBeCloseTo(2)
    expect(a.seek('die', 0.5)).toBe(true) // a held one-shot seeks again
    expect(hipZ()).toBeCloseTo(0.5)
    expect(a.seek('walk', 0.25)).toBe(true)
    expect(hipZ()).toBeCloseTo(0.5)
    expect(a.seek('fly', 0)).toBe(false)
  })
})
