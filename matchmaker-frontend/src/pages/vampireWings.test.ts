import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PARTS, WINGS, bakedWings, hasWings, timeline, vampireWings } from './vampireWings'
import characterSrc from './menagerieCharacter.ts?raw'

// The vampire-demon rig as the art build writes it (17R: the human vampire, model frame, metres, 1.9 m tall so the
// Menagerie scale is 1): hips, spine to Spine2, the 12 wing bones on Spine2 (roots in the back slits) with
// model-aligned bind frames and the extras (wingBindParent on the roots, wingTip on the digits). Values from the built glb.
const qS2 = [-0.01121, 0, 0, 0.99994]
const BONES = { root: [0.0693, 0.0272, -0.1124], upper: [0.0123, 0.106, 0.0302], forearm: [0.0389, 0.3356, 0.0956], digit: [0.0512, 0.4416, 0.1257] }
const TIP = { digit1: [0.4441, 0.7397, 0.4614], digit2: [1.4954, 0.4052, 0.4835], digit3: [0.9746, -0.8483, -0.2756] }
const SCALE = 1
/** Top of the shoulders above Spine2 (the LeftShoulder joint). */
const SHOULDER = 0.13
/** Ankle height (the LeftFoot joint of the built glb, 0.106 m): folded tips stay above it. */
const ANKLE = 0.11

function rig() {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, p: number[], q?: number[]) => {
    const b = new THREE.Bone(); b.name = name; b.position.fromArray(p); if (q) b.quaternion.fromArray(q); parent.add(b); return b
  }
  const hips = bone('mixamorigHips', root, [0, 1.0725, 0.0186])
  const spine2 = bone('mixamorigSpine2', bone('mixamorigSpine1', bone('mixamorigSpine', hips, [0, 0.1016, 0]), [0, 0.1185, 0]), [0, 0.1355, 0], qS2)
  const head = bone('mixamorigHead', bone('mixamorigNeck', spine2, [0, 0.1524, 0]), [0, 0.054, 0])
  void head
  for (const [S, m] of [['L', 1], ['R', -1]] as const) {
    const mx = (v: number[]) => [v[0] * m, v[1], v[2]]
    const wr = bone(`wing_${S}_root`, spine2, mx(BONES.root), new THREE.Quaternion().fromArray(qS2).invert().toArray())
    wr.userData.wingBindParent = qS2
    const up = bone(`wing_${S}_upper`, wr, mx(BONES.upper))
    const fa = bone(`wing_${S}_forearm`, up, mx(BONES.forearm))
    for (const d of ['digit1', 'digit2', 'digit3'] as const) bone(`wing_${S}_${d}`, fa, mx(BONES.digit)).userData.wingTip = mx(TIP[d])
  }
  root.scale.setScalar(SCALE) // as CharacterActor: scaled to its height, feet on the floor (y = 0)
  root.updateMatrixWorld(true)
  return root
}

const X = new THREE.Vector3(1, 0, 0)
const quatTrack = (name: string, d: number, angle: (t: number) => number) => {
  const times = Array.from({ length: 31 }, (_, i) => (d * i) / 30)
  return new THREE.QuaternionKeyframeTrack(`mixamorig${name}.quaternion`, times, times.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(X, angle(t)).toArray()))
}
const posTrack = (d: number, y: (t: number) => number, z: (t: number) => number = () => 0.0186) => {
  const times = Array.from({ length: 31 }, (_, i) => (d * i) / 30)
  return new THREE.VectorKeyframeTrack('mixamorigHips.position', times, times.flatMap((t) => [0, y(t), z(t)]))
}
const deg = THREE.MathUtils.degToRad
const s = (x: number) => Math.min(1, Math.max(0, x))

// clips shaped like the vampire's: a crouched walk and run, a leap, a fall onto the back
function clips() {
  const c = (name: string, d: number, tracks: THREE.KeyframeTrack[]) => new THREE.AnimationClip(name, d, tracks)
  return [
    c('idle', 4, [quatTrack('Spine', 4, (t) => deg(6 + 2 * Math.sin((2 * Math.PI * t) / 4)))]),
    c('walk', 1.1, [quatTrack('Spine', 1.1, () => deg(25)), posTrack(1.1, (t) => 1.0 + 0.03 * Math.sin((4 * Math.PI * t) / 1.1))]),
    c('run', 0.7, [quatTrack('Spine', 0.7, () => deg(35)), posTrack(0.7, (t) => 0.95 + 0.05 * Math.sin((4 * Math.PI * t) / 0.7))]),
    c('dash', 1, [quatTrack('Spine', 1, () => deg(40)), posTrack(1, () => 0.9)]),
    c('hiss', 2.2, [quatTrack('Spine', 2.2, (t) => deg(15 * Math.sin((Math.PI * t) / 2.2)))]),
    c('attack', 2.5, [quatTrack('Spine', 2.5, (t) => deg(30 * Math.sin((Math.PI * t) / 2.5)))]),
    c('pounce', 3, [quatTrack('Spine', 3, () => deg(30)), posTrack(3, (t) => 1.0 + 0.9 * Math.max(0, Math.sin((Math.PI * (t - 0.6)) / 1.4)) * (t > 0.6 && t < 2 ? 1 : 0))]),
    c('punch', 1.1, [quatTrack('Spine', 1.1, (t) => deg(10 + 15 * Math.sin((Math.PI * t) / 1.1)))]),
    c('wingstrike', 3, [quatTrack('Spine', 3, (t) => deg(10 + 30 * Math.max(0, Math.sin((Math.PI * (t - 1.2)) / 1.4)) * (t > 1.2 && t < 2.6 ? 1 : 0)))]),
    c('hit', 1, [quatTrack('Spine', 1, (t) => deg(-20 * Math.sin((Math.PI * t) / 1)))]),
    // falls back: hips down to 0.2 m, the body rotated 90 deg onto its back
    c('die', 3.3, [quatTrack('Hips', 3.3, (t) => deg(-90) * s(t / 1.5)), posTrack(3.3, (t) => 1.0725 - 0.87 * s(t / 1.5))]),
    c('bite', 2.5, [quatTrack('Spine', 2.5, () => deg(35))]),
    c('rise', 3, [quatTrack('Hips', 3, (t) => deg(-90) * (1 - s(t / 2.2))), posTrack(3, (t) => 0.2 + 0.92 * s(t / 2.2))]),
  ]
}

/** World positions (metres) of the wing joints and tips with `clip` applied at time t. */
function sample(clip: THREE.AnimationClip, t: number) {
  const root = rig(), mixer = new THREE.AnimationMixer(root)
  const act = mixer.clipAction(clip); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play(); mixer.setTime(t); root.updateMatrixWorld(true)
  const get = (n: string) => root.getObjectByName(n)!
  const out: Record<string, THREE.Vector3> = {}
  for (const S of ['L', 'R']) {
    for (const p of PARTS) out[`${S}_${p}`] = get(`wing_${S}_${p}`).getWorldPosition(new THREE.Vector3())
    for (const d of ['digit1', 'digit2', 'digit3']) {
      const b = get(`wing_${S}_${d}`)
      out[`${S}_${d}_tip`] = b.localToWorld(new THREE.Vector3().fromArray(b.userData.wingTip))
    }
  }
  return { at: out, spine2: get('mixamorigSpine2'), head: get('mixamorigHead'), root }
}
const built = () => { const r = rig(); return vampireWings(r, clips()) }
const byName = (cs: THREE.AnimationClip[], n: string) => cs.find((c) => c.name === n)!
const tips = (at: Record<string, THREE.Vector3>) => Object.entries(at).filter(([k]) => k.endsWith('_tip')).map(([, v]) => v)
const span = (at: Record<string, THREE.Vector3>) => { const xs = tips(at).map((v) => v.x); return Math.max(...xs) - Math.min(...xs) }

describe('vampireWings (17d, CTO V6)', () => {
  it('finds the wings on the vampire rig only', () => {
    expect(hasWings(rig())).toBe(true)
    const bare = rig(); bare.getObjectByName('wing_L_root')!.removeFromParent()
    expect(hasWings(bare)).toBe(false)
    const cs = clips()
    expect(vampireWings(bare, cs)).toEqual(cs) // nothing to do without wings
  })

  it('runs in the shared character load path (Menagerie and Crowd)', () => {
    expect(characterSrc).toMatch(/if \(hasWings\(body\) && !bakedWings\(animations\)\) animations = vampireWings\(body, animations\)/)
  })

  it('leaves clips alone that already carry baked wing tracks (Of Fire and Fang S3), adds them to clips that do not', () => {
    const src = clips()
    expect(bakedWings(src)).toBe(false)
    const once = vampireWings(rig(), src)
    expect(bakedWings(once)).toBe(true)
    // the load path skips a second pass: the baked tracks play exactly as the file has them
    const baked = once.map((c) => c.clone())
    const loaded = hasWings(rig()) && !bakedWings(baked) ? vampireWings(rig(), baked) : baked
    expect(loaded).toBe(baked)
    // body-only names never count as wing tracks
    expect(bakedWings([new THREE.AnimationClip('walk', 1, [new THREE.QuaternionKeyframeTrack('mixamorigSpine2.quaternion', [0], [0, 0, 0, 1])])])).toBe(false)
  })

  it('gives every clip rotation-only tracks on the 12 wing bones at <= 30 keys/s and keeps the body tracks', () => {
    const src = clips(), out = vampireWings(rig(), src)
    out.forEach((c, i) => {
      const wing = c.tracks.filter((t) => t.name.startsWith('wing_'))
      expect(wing).toHaveLength(12)
      for (const t of wing) {
        expect(t).toBeInstanceOf(THREE.QuaternionKeyframeTrack)
        expect(t.name).toMatch(/^wing_[LR]_(root|upper|forearm|digit[123])\.quaternion$/)
        expect(t.times.length / Math.max(c.duration, 1e-3)).toBeLessThanOrEqual(30 + 1 / Math.max(c.duration, 1e-3))
      }
      expect(c.tracks.filter((t) => !t.name.startsWith('wing_'))).toEqual(src[i].tracks)
      expect(c.duration).toBe(src[i].duration)
    })
  })

  it('is built once per clip and shared by every clone', () => {
    const src = clips(), a = vampireWings(rig(), src), b = vampireWings(rig(), src)
    a.forEach((c, i) => expect(b[i]).toBe(c))
  })

  it('builds all 11 clips fast (V6 budget 20 ms; test bound 60 ms for a loaded machine)', () => {
    vampireWings(rig(), clips()) // warm up
    // best of 7 fresh builds (fresh clips: no cache). The V6 budget is 20 ms in the browser (measured 4-8 ms); deploys
    // run this under parallel Docker builds (load 100+ gave 23-37 ms), so the bound is 3x the budget: it still catches
    // a real regression (an O(n^2) build or per-key allocation runs hundreds of ms) without failing on machine load.
    const ms = Array.from({ length: 7 }, () => { const r = rig(), cs = clips(), t0 = performance.now(); vampireWings(r, cs); return performance.now() - t0 })
    expect(Math.min(...ms)).toBeLessThanOrEqual(60)
  })

  it('loops idle, walk and run seamlessly', () => {
    for (const n of ['idle', 'walk', 'run']) {
      for (const t of byName(built(), n).tracks.filter((x) => x.name.startsWith('wing_'))) {
        const v = t.values, k = v.length - 4
        const dot = Math.abs(v[0] * v[k] + v[1] * v[k + 1] + v[2] * v[k + 2] + v[3] * v[k + 3])
        expect(dot, `${n} ${t.name}`).toBeGreaterThan(0.9999)
      }
    }
  })

  it('folds flat on the back in walk, run and dash: wrist peaks 0.25-0.4 m over the shoulders, tips above the ankles', () => {
    const cs = built()
    for (const n of ['walk', 'run', 'dash']) {
      const c = byName(cs, n)
      for (const t of [0, c.duration / 3, (2 * c.duration) / 3]) {
        const { at, spine2 } = sample(c, t)
        const shoulder = spine2.localToWorld(new THREE.Vector3(0, SHOULDER, 0)).y
        const back = spine2.getWorldPosition(new THREE.Vector3()).z
        for (const S of ['L', 'R']) {
          const peak = at[`${S}_digit1`].y - shoulder
          expect(peak, `${n}@${t} ${S} wrist peak`).toBeGreaterThanOrEqual(0.25)
          expect(peak, `${n}@${t} ${S} wrist peak`).toBeLessThanOrEqual(0.4)
        }
        for (const v of tips(at)) {
          expect(v.y, `${n}@${t} tip above the ankles`).toBeGreaterThan(ANKLE)
          expect(v.z, `${n}@${t} tips behind the body, not a cloak`).toBeLessThan(back + 0.05)
        }
        expect(span(at), `${n}@${t} folded, not a wall`).toBeLessThan(1.6)
      }
    }
  })

  it('folds flat on the back in idle too, the clothes in view (17R): tips behind the body, folded span', () => {
    const c = byName(built(), 'idle')
    for (const t of [0, 1, 2, 3]) {
      const { at, spine2 } = sample(c, t)
      const back = spine2.getWorldPosition(new THREE.Vector3()).z
      for (const v of tips(at)) {
        expect(v.z, `idle@${t} tips behind the body, not a cloak`).toBeLessThan(back + 0.05)
        expect(v.y, `idle@${t} tip above the ankles`).toBeGreaterThan(ANKLE)
      }
      expect(span(at), `idle@${t} folded, not a wall`).toBeLessThan(1.6)
    }
  })

  // spans tip to tip: the membrane's trailing edge reaches ~0.15 m past the tips each side, so 3.0 m here is a
  // 3.2 m+ wing (17R: the vampire's flared wing is ~3.3 m edge to edge)
  it('flares to a 3.2-4.0 m span in hiss (held >= 0.5 s), attack and pounce', () => {
    const cs = built()
    const hiss = byName(cs, 'hiss'), held = [0.3, 0.55, 0.85].map((t) => span(sample(hiss, t).at))
    for (const w of held) { expect(w).toBeGreaterThanOrEqual(3.0); expect(w).toBeLessThanOrEqual(4.0) }
    const atk = byName(cs, 'attack')
    const wind = span(sample(atk, 0.34 * atk.duration).at)
    expect(wind).toBeGreaterThanOrEqual(3.0); expect(wind).toBeLessThanOrEqual(4.0)
    // the strike sweeps the tips forward of the wind-up
    const fwd = (t: number) => sample(atk, t).at.L_digit2_tip.z
    expect(fwd(0.45 * atk.duration)).toBeGreaterThan(fwd(0.34 * atk.duration) + 0.3)
    // pounce (17Re): spread in the air with one full wingbeat (tips swing down, then back up), folded after landing
    // (the fixture's hips are up from 0.6 to 2.0 s)
    const p = byName(cs, 'pounce'), ts = Array.from({ length: 29 }, (_, i) => 0.6 + i * 0.05)
    const lowTip = (t: number) => { const y = tips(sample(p, t).at).map((v) => v.y); return y.reduce((a, b) => a + b, 0) / y.length } // mean tip height
    const ys = ts.map(lowTip), hi = ys.indexOf(Math.max(...ys)), lo = hi + ys.slice(hi).indexOf(Math.min(...ys.slice(hi)))
    expect(ys[hi] - ys[lo], 'downstroke').toBeGreaterThan(0.4)
    expect(Math.max(...ys.slice(lo)) - ys[lo], 'upstroke').toBeGreaterThan(0.4)
    const spans = ts.map((t) => span(sample(p, t).at))
    expect(Math.max(...spans)).toBeGreaterThanOrEqual(3.0); expect(Math.max(...spans)).toBeLessThanOrEqual(4.0)
    expect(span(sample(p, p.duration).at), 'pounce folded after landing').toBeLessThan(1.6)
  })

  // 17Rf (owner: "2 different attack animations: 1 with fists and one with the wings")
  it('fist strike: a small flare on the wind-up, tucked in on the punch, folded at the end', () => {
    const c = byName(built(), 'punch'), d = c.duration, rest = span(sample(c, 0).at)
    const wind = span(sample(c, 0.18 * d).at), hitS = span(sample(c, 0.55 * d).at)
    expect(wind).toBeGreaterThan(rest + 0.5); expect(wind).toBeLessThan(2.8)
    expect(hitS).toBeLessThanOrEqual(rest)
    expect(Math.abs(span(sample(c, d).at) - rest)).toBeLessThan(0.1)
  })
  it('wing strike: wound up flared back, whipped forward in front of him, refolded; within 4 m, above the floor', () => {
    const c = byName(built(), 'wingstrike'), d = c.duration, rest = span(sample(c, 0).at)
    const fwd = (t: number) => Math.max(...tips(sample(c, t).at).map((v) => v.z)), top = (t: number) => Math.max(...tips(sample(c, t).at).map((v) => v.y))
    const wind = 0.38 * d, hitT = 0.6 * d
    expect(fwd(wind), 'wound up behind').toBeLessThan(0.2)
    expect(fwd(hitT), 'tips slash in front').toBeGreaterThan(fwd(wind) + 1.5)
    expect(top(hitT), 'no sail over his head on the strike').toBeLessThan(top(wind))
    for (let t = 0; t <= d; t += 0.05) {
      expect(span(sample(c, t).at)).toBeLessThanOrEqual(4.0)
      expect(Math.min(...tips(sample(c, t).at).map((v) => v.y))).toBeGreaterThanOrEqual(0)
    }
    // round 2: after the slam the wings never hold still for more than 4 frames (15 fps), and the tips go on down
    const key = (t: number) => tips(sample(c, t).at).map((v) => v.toArray().map((x) => x.toFixed(3)).join()).join()
    let still = 0, most = 0
    for (let t = hitT - 0.1 * d; t < 0.85 * d; t += 1 / 15) { still = key(t) === key(t + 1 / 15) ? still + 1 : 0; most = Math.max(most, still) }
    expect(most, 'held frames after the slam').toBeLessThanOrEqual(3)
    const low = (t: number) => Math.min(...tips(sample(c, t).at).map((v) => v.y))
    expect(low(0.6 * d), 'follow-through goes on down').toBeLessThan(low(0.53 * d))
    expect(Math.abs(span(sample(c, d).at) - rest)).toBeLessThan(0.1)
  })

  it('feed unmantles over >= 6 frames at its end (round 2: no snap to the fold)', () => {
    // the tips' travel per 1/15 s over the last 0.8 s: no frame step carries more than a third of the whole move
    const c = byName(built(), 'bite'), d = c.duration, at = (t: number) => tips(sample(c, t).at)
    const dist = (a: THREE.Vector3[], b: THREE.Vector3[]) => Math.max(...a.map((v, i) => v.distanceTo(b[i])))
    const ts = Array.from({ length: 13 }, (_, i) => d - 0.8 + i / 15), total = dist(at(ts[0]), at(d))
    expect(total).toBeGreaterThan(0.3)
    for (let i = 1; i < ts.length; i++) expect(dist(at(ts[i - 1]), at(ts[i])), `step ${i}`).toBeLessThan(total / 3)
  })

  it('flinches out and up in hit, then refolds by the end', () => {
    const c = byName(built(), 'hit'), rest = span(sample(c, 0).at), flinch = span(sample(c, 0.2).at)
    expect(flinch).toBeGreaterThan(rest + 0.5)
    expect(flinch).toBeLessThan(2.8)
    expect(Math.abs(span(sample(c, c.duration).at) - rest)).toBeLessThan(0.1)
  })

  it('crumples limp on the floor at the end of die: within 0.05 m, never below; rise starts there', () => {
    const cs = built()
    for (const [n, t] of [['die', 3.3], ['rise', 0]] as const) {
      const { at } = sample(byName(cs, n), t)
      const ys = Object.values(at).map((v) => v.y)
      expect(Math.min(...ys), `${n} never below the floor`).toBeGreaterThanOrEqual(0)
      expect(Math.min(...tips(at).map((v) => v.y)), `${n} membrane on the floor`).toBeLessThanOrEqual(0.05)
      expect(Math.max(...tips(at).map((v) => v.y)), `${n} not standing up`).toBeLessThan(0.6)
    }
    expect(span(sample(byName(cs, 'rise'), 3).at)).toBeLessThan(1.6) // rise ends folded
  })

  it('keeps the angle limits in every clip: struts never cross or bend back past the forearm, nothing through the torso or head', () => {
    for (const c of built()) {
      for (let t = 0; t <= c.duration + 1e-6; t += 1 / WINGS.fps) {
        const { at, spine2 } = sample(c, t)
        const inv = spine2.matrixWorld.clone().invert()
        for (const S of ['L', 'R']) {
          const wrist = at[`${S}_digit1`], fore = wrist.clone().sub(at[`${S}_forearm`]).normalize()
          const d = [1, 2, 3].map((i) => at[`${S}_digit${i}_tip`].clone().sub(wrist).normalize())
          for (const v of d) expect(THREE.MathUtils.radToDeg(fore.angleTo(v)), `${c.name}@${t.toFixed(2)} ${S} digit past the forearm`).toBeLessThan(179)
          // same turning order forearm -> d1 -> d2 -> d3 (no crossing)
          const n12 = d[0].clone().cross(d[1]), n23 = d[1].clone().cross(d[2])
          // (struts closed within ~1 deg of each other count as together, not crossed)
          if (n12.length() > 0.02 && n23.length() > 0.02) expect(n12.normalize().dot(n23.normalize()), `${c.name}@${t.toFixed(2)} ${S} struts cross`).toBeGreaterThan(0)
          // tips and wrists outside the torso + head box (Spine2 frame, metres / scale)
          for (const k of [`${S}_digit1`, `${S}_digit1_tip`, `${S}_digit2_tip`, `${S}_digit3_tip`]) {
            const l = at[k].clone().applyMatrix4(inv)
            const inside = Math.abs(l.x) < 0.17 && l.y > -0.35 && l.y < 0.5 && Math.abs(l.z) < 0.14
            expect(inside, `${c.name}@${t.toFixed(2)} ${k} inside the body`).toBe(false)
          }
        }
      }
    }
  })

  it('times the key poses per the brief', () => {
    expect(timeline('hiss', 2.2).keys.map((k) => k[1])).toEqual(['fold', 'spread', 'spread', 'fold'])
    const h = timeline('hiss', 2.2).keys
    expect(h[2][0] - h[1][0]).toBeGreaterThanOrEqual(0.5)
    expect(WINGS.blend).toBeGreaterThanOrEqual(0.15); expect(WINGS.blend).toBeLessThanOrEqual(0.3)
    // the landing folds over 0.6 s (17Re: >= 8 frames at 15 fps), through a half-folded step
    const pk = timeline('pounce', 3, 2.2).keys
    expect(pk[pk.length - 1]).toEqual([expect.closeTo(2.8), 'fold'])
    expect(pk.map((k) => k[1])).toEqual(['fold', 'spread', 'beatDown', 'spread', 'spread', 'spreadHalf', 'fold'])
    // feed mantles while he bites; the rise's holds stir
    expect(timeline('bite', 3).keys.map((k) => k[1])).toContain('biteOpen')
    expect(timeline('rise', 6).keys.map((k) => k[1])).toEqual(expect.arrayContaining(['crumpleUp', 'halfFold']))
    expect(timeline('rise', 3).keys[0][1]).toBe('crumple')
    const dk = timeline('die', 3).keys
    expect(dk[dk.length - 1][1]).toBe('crumple')
  })
})
