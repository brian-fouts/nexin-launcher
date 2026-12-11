// The winged character's camera fit (17e fix round 1): measureReach on a synthetic skinned rig, the clip-set cache,
// the hips drift, and the fit itself (a lunge toward the camera stays inside the frame at any facing).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { cachedReach, hipsDrift, measureReach } from './menagerieCharacter'
import { CAMERA_DIR, REACH_LIMIT, REACH_PAD, easeDrift, ndcOf, reachFit, reachNdc, type Reach } from './menagerieLogic'

// A hips bone with one wing (upper arm + tip bone) and a skinned mesh with one vertex on the hips and one on the tip.
function rig() {
  const root = new THREE.Group()
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0)
  const wing = new THREE.Bone(); wing.name = 'wing_L_root'; wing.position.set(0.2, 0.3, 0)
  const tip = new THREE.Bone(); tip.name = 'wing_L_digit2'; tip.position.set(1, 0, 0)
  root.add(hips); hips.add(wing); wing.add(tip)
  root.scale.setScalar(1.1) // as CharacterActor: scaled to its height
  root.updateMatrixWorld(true)
  const g = new THREE.BufferGeometry()
  const at = [hips, tip].map((b) => root.worldToLocal(b.getWorldPosition(new THREE.Vector3())))
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap((v) => v.toArray()), 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 2, 0, 0, 0], 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4))
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial())
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton([hips, wing, tip]))
  return { root, hips, tip }
}

const times = (d: number) => Array.from({ length: 31 }, (_, i) => (d * i) / 30)
/** The wing swings out to the side (flare, 0..90 deg about z) while the hips move `forward` metres along z. */
function clip(name: string, d: number, flare: number, forward = 0) {
  const ts = times(d)
  const q = ts.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -flare * Math.sin((Math.PI * t) / d)).toArray())
  return new THREE.AnimationClip(name, d, [
    new THREE.QuaternionKeyframeTrack('wing_L_root.quaternion', ts, q),
    new THREE.VectorKeyframeTrack('mixamorigHips.position', ts, ts.flatMap((t) => [0, 1, (forward * t) / d])),
  ])
}

describe('measureReach (17e-a)', () => {
  it('holds the flared wing tip, hips-centred, and the lowest/highest point', () => {
    const { root, hips, tip } = rig(), mixer = new THREE.AnimationMixer(root)
    const clips = [clip('idle', 2, 0.2), clip('hiss', 2, Math.PI / 2), clip('feed', 2, 0.4, 1.5)]
    const r = measureReach(mixer, root, clips, hips)
    // the tip as the mixer puts it at the 9 poses measureReach samples, measured from the hips
    let far = 0, top = -Infinity, bottom = Infinity
    const h = new THREE.Vector3(), p = new THREE.Vector3()
    for (const c of clips) {
      const a = mixer.clipAction(c); a.reset().play()
      for (let i = 0; i <= 8; i++) {
        mixer.setTime((c.duration * i) / 8); root.updateMatrixWorld(true)
        hips.getWorldPosition(h); tip.getWorldPosition(p)
        far = Math.max(far, Math.hypot(p.x - h.x, p.z - h.z)); top = Math.max(top, p.y); bottom = Math.min(bottom, p.y, h.y)
      }
      a.stop()
    }
    expect(far).toBeGreaterThan(1.1) // the flare carried the tip a wing's length out
    expect(r.radius).toBeCloseTo(far, 4) // the feed's 1.5 m forward hips drift is removed
    expect(r.high).toBeCloseTo(top, 4)
    expect(r.low).toBeCloseTo(bottom, 4) // the hiss swings the tip down below the hips
    // the slices cover low..high and their widest is the radius
    expect(r.rings[0].y0).toBeCloseTo(r.low, 6); expect(r.rings[r.rings.length - 1].y1).toBeCloseTo(r.high, 6)
    expect(Math.max(...r.rings.map((g) => g.r))).toBeCloseTo(r.radius, 6)
  })

  it('measures a clip set once: the same clips give the same object, a different set starting alike is measured again (17e-c)', () => {
    const a = clip('idle', 1, 0.1), b = clip('hiss', 1, 1), c = clip('feed', 1, 1)
    let n = 0
    const measure = (): Reach => { n++; return { radius: n, low: 0, high: 2, rings: [] } }
    const first = cachedReach([a, b], measure)
    expect(cachedReach([a, b], measure)).toBe(first) // a second actor with the same (shared) clips
    expect(n).toBe(1)
    expect(cachedReach([a, c], measure)).not.toBe(first)
    expect(cachedReach([a], measure).radius).toBe(3)
    expect(n).toBe(3)
  })

  it('costs well under three\'s per-vertex skinning (17e-b: the vampire full model is ~90-120 ms once per session on the Mac)', () => {
    const { root, hips } = rig()
    const mesh = root.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh
    const n = 1500, pos = mesh.geometry.attributes.position // one sampled mesh: every vertex is visited
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => pos.array[i % 6]), 3))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : (i / 4) % 2 ? 2 : 0)), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4))
    mesh.geometry = g
    const clips = Array.from({ length: 11 }, (_, i) => clip(`c${i}`, 1, i / 10)), mixer = new THREE.AnimationMixer(root)
    const three = () => { // the old way: three's getVertexPosition at the same 99 poses
      const v = new THREE.Vector3()
      for (const c of clips) {
        const a = mixer.clipAction(c); a.reset().play()
        for (let i = 0; i <= 8; i++) { mixer.setTime(i / 8); root.updateMatrixWorld(true); for (let k = 0; k < n; k++) mesh.getVertexPosition(k, v) }
        a.stop()
      }
    }
    const time = (f: () => void) => { f(); let best = Infinity; for (let r = 0; r < 3; r++) { const t0 = performance.now(); f(); best = Math.min(best, performance.now() - t0) } return best }
    const ours = time(() => measureReach(mixer, root, clips, hips)), old = time(three)
    expect(ours).toBeLessThan(old * 0.6)
    expect(ours).toBeLessThan(300) // 11 clips x 9 poses x 1,500 vertices, even on a loaded machine
  })
})

describe('hipsDrift', () => {
  it('is ~0 in place and follows a clip that carries the hips away', () => {
    const { root, hips } = rig(), mixer = new THREE.AnimationMixer(root), out = new THREE.Vector3()
    const spot = new THREE.Vector3()
    const idle = mixer.clipAction(clip('idle', 2, 0.2)); idle.play(); mixer.setTime(1)
    expect(hipsDrift(hips, spot, out).length()).toBeLessThan(1e-6)
    idle.stop()
    const lunge = mixer.clipAction(clip('feed', 2, 0.4, 1.5)); lunge.play(); mixer.setTime(1.9)
    expect(hipsDrift(hips, spot, out)).toBe(out) // written in place: no allocation per frame
    expect(out.z).toBeGreaterThan(0.3)
    expect(out.y).toBe(0)
  })
})

describe('the winged camera fit (17e fix round 1)', () => {
  // the vampire-demon full model's measured reach (Menagerie, 2026-12-11; [y0, y1, radius] per slice) and the
  // 1400x900 review viewport
  const RINGS = [[-0.57, -0.50, 2.21], [-0.50, -0.25, 2.25], [-0.25, 0.00, 2.55], [0.00, 0.25, 2.55], [0.25, 0.50, 2.33], [0.50, 0.75, 2.47], [0.75, 1.00, 2.43], [1.00, 1.25, 2.42], [1.25, 1.50, 2.28], [1.50, 1.75, 2.29], [1.75, 2.00, 2.19], [2.00, 2.25, 2.40], [2.25, 2.50, 2.35], [2.50, 2.75, 2.22], [2.75, 3.00, 2.03], [3.00, 3.25, 1.70], [3.25, 3.30, 0.91]]
  const VAMPIRE: Reach = { radius: 2.55, low: -0.57, high: 3.30, rings: RINGS.map(([y0, y1, r]) => ({ y0, y1, r })) }
  const FOV = 35, ASPECT = 1.3246
  const padded = (r: Reach): Reach => ({ ...r, rings: r.rings.map((g) => ({ ...g, r: g.r + REACH_PAD })) })

  it('projects like three.js', () => {
    const cam = new THREE.PerspectiveCamera(FOV, ASPECT, 0.05, 400), span = 5
    cam.position.set(...CAMERA_DIR).multiplyScalar(span); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
    for (const p of [[1, 2, -1], [-2.5, -0.4, 2.5], [0.3, 1.7, 2.9]]) {
      const v = new THREE.Vector3(...p).project(cam), [x, y] = ndcOf(p[0], p[1], p[2], span, FOV, ASPECT)
      expect(x).toBeCloseTo(v.x, 6); expect(y).toBeCloseTo(v.y, 6)
    }
  })

  it('the old fit (0.6 x the widest-pose box diagonal, looking at its middle) lets a wing tip leave the frame at the worst facing; the new one never does', () => {
    const mid = (VAMPIRE.low + VAMPIRE.high) / 2, old = 0.6 * 7.11 // the old Box3 of the same model: 4.52 x 3.87 x 3.89 m
    expect(reachNdc(VAMPIRE, old, FOV, ASPECT, mid)).toBeGreaterThan(1) // Feed: the near wing below the bottom edge
    const { span, lift } = reachFit(VAMPIRE, FOV, ASPECT)
    expect(reachNdc(VAMPIRE, span, FOV, ASPECT, lift)).toBeLessThan(REACH_LIMIT)
    // with the hips up to the pad away from the camera's aim, in any direction, still inside the frame
    expect(reachNdc(padded(VAMPIRE), span, FOV, ASPECT, lift)).toBeLessThanOrEqual(REACH_LIMIT + 1e-9)
    // and no further back than it needs: the fit touches the limit, about 12% further than the old fit
    expect(reachNdc(padded(VAMPIRE), span, FOV, ASPECT, lift)).toBeGreaterThan(REACH_LIMIT - 1e-6)
    expect(span / old).toBeLessThan(1.15)
    expect(lift).toBeLessThan(mid) // the camera looks down: the near, low side binds
  })

  it('fits a portrait (phone) view too', () => {
    const { span, lift } = reachFit(VAMPIRE, FOV, 0.5)
    expect(reachNdc(padded(VAMPIRE), span, FOV, 0.5, lift)).toBeLessThanOrEqual(REACH_LIMIT + 1e-9)
  })
})

describe('easeDrift (no lurch when the hips snap back)', () => {
  it('follows a drift out at once and eases the return; the camera speed starts at zero', () => {
    const e = { x: 0, z: 0 }
    easeDrift(e, 2, 0, 1 / 60)
    expect(e).toEqual({ x: 2, z: 0 }) // a pounce: followed at once (the follow lerp smooths it)
    // the hips snap back: the scene's follow (rate 6/s) chases the eased drift
    let follow = 2, top = 0, first = -1
    for (let f = 0; f < 120; f++) {
      easeDrift(e, 0, 0, 1 / 60)
      const step = (e.x - follow) * (1 - Math.exp(-6 / 60))
      follow += step
      top = Math.max(top, Math.abs(step) * 60)
      if (first < 0) first = Math.abs(step) * 60
    }
    expect(first).toBeLessThan(1) // m/s in the first frame (was 11.6)
    expect(top).toBeLessThan(3) // m/s at most (was 11.6)
    expect(follow).toBeLessThan(0.05) // back over the spot within 2 s
  })
})
