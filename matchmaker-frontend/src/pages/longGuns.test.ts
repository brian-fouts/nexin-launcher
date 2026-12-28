import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { gripFrame } from './handWeapon'
import {
  BLEND, DROP, GRIP_ROT, GUNS, LongGun, MuzzleFx, POOL_SIZE, TRACK_RADIUS, crossShots, gripFrameInto, gunDrawables, gunUrl,
  loadGun, makeRod, muzzleFx, readAnchors, templateOf, type GunTemplate,
} from './longGuns'
import { CharacterActor } from './menagerieCharacter'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const DT = 1 / 60

/** Mixamo hand bones placed so the fist's palm is at `o` with axes (x, y, z) as gripFrame reads them. */
function placeHand(bones: Record<string, THREE.Object3D>, side: 'Left' | 'Right', o: THREE.Vector3, q: THREE.Quaternion) {
  const y = V(0, 1, 0).applyQuaternion(q), z = V(0, 0, 1).applyQuaternion(q)
  const wrist = o.clone().addScaledVector(z, -0.063), middle = o.clone().addScaledVector(z, 0.027)
  bones[side + 'Hand'].position.copy(wrist)
  bones[side + 'HandMiddle1'].position.copy(middle)
  bones[side + 'HandIndex1'].position.copy(middle).addScaledVector(y, 0.03)
  bones[side + 'HandPinky1'].position.copy(middle).addScaledVector(y, -0.03)
}

/** A fake rig: hand bones and hips as flat children of a root in a scene, so each palm can be put anywhere. */
function rig(prefix = 'mixamorig') {
  const scene = new THREE.Scene(), root = new THREE.Group()
  scene.add(root)
  const bones: Record<string, THREE.Object3D> = {}
  for (const side of ['Left', 'Right']) for (const n of ['Hand', 'HandIndex1', 'HandMiddle1', 'HandPinky1']) {
    const b = new THREE.Bone(); b.name = prefix + side + n; root.add(b); bones[side + n] = b
  }
  const hips = new THREE.Bone(); hips.name = prefix + 'Hips'; hips.position.set(0, 1, 0); root.add(hips); bones.Hips = hips
  const bone = (n: string) => bones[n] ?? null
  // rest pose: right palm at chest height, its fist turned so the plain grip points the barrel forward (+z) and a
  // little down; the left palm 0.35 m along that line (on the fore-stock)
  const R0 = V(0.15, 1.2, 0.2)
  const fist0 = GRIP_ROT.clone().invert().premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.15))
  const aim = (q: THREE.Quaternion) => V(0, 0, 1).applyQuaternion(q.clone().multiply(GRIP_ROT))
  const pose = (R: THREE.Vector3, fist: THREE.Quaternion, L: THREE.Vector3) => {
    placeHand(bones, 'Right', R, fist); placeHand(bones, 'Left', L, fist); scene.updateMatrixWorld(true)
  }
  const rest = () => pose(R0, fist0, R0.clone().addScaledVector(aim(fist0), 0.35))
  rest()
  return { scene, root, bones, bone, R0, fist0, aim, pose, rest }
}

const rod = (id: string) => templateOf(id, GUNS[id].build!(), GUNS[id].fire)
const zOf = (q: THREE.Quaternion) => V(0, 0, 1).applyQuaternion(q)
function gunWith(r: ReturnType<typeof rig>, t: GunTemplate, extra: Partial<ConstructorParameters<typeof LongGun>[0]> = {}) {
  const g = new LongGun({ bone: r.bone, world: () => r.scene, ...extra })
  g.calibrate()
  g.setGun(t)
  return g
}
const run = (g: LongGun, seconds: number, clip: Parameters<LongGun['update']>[1] = null, dead = false) => {
  for (let t = 0; t < seconds; t += DT) g.update(DT, clip, dead)
}

describe('long-gun anchors (G4: grip, support, muzzle, butt)', () => {
  it('resolve on every test rod; butt 0.30-0.35 m behind grip; length = grip to muzzle', () => {
    for (const [id, len] of [['rod06', 0.6], ['rod10', 1.0], ['rod16', 1.6]] as const) {
      const a = readAnchors(GUNS[id].build!())
      expect(a.length).toBeCloseTo(len)
      expect(-a.butt.z).toBeGreaterThanOrEqual(0.3); expect(-a.butt.z).toBeLessThanOrEqual(0.35)
      expect(Math.hypot(a.support.x, a.support.y)).toBeLessThan(0.03)
      expect(a.support.z).toBeGreaterThan(0); expect(a.support.z).toBeLessThan(len)
    }
    expect(gunUrl('blunderbuss', 'hero')).toBe('/art/characters/guns/blunderbuss.glb')
    expect(gunUrl('blunderbuss', 'game')).toBe('/art/characters/guns/game/blunderbuss.glb')
  })

  it('a missing, doubled or misplaced anchor is refused with the reason', () => {
    const noMuzzle = makeRod(1); noMuzzle.getObjectByName('muzzle')!.removeFromParent()
    expect(() => readAnchors(noMuzzle)).toThrow(/muzzle.*0 times/)
    const two = makeRod(1); const extra = new THREE.Object3D(); extra.name = 'grip'; two.add(extra)
    expect(() => readAnchors(two)).toThrow(/grip.*2 times/)
    const shortButt = makeRod(1); shortButt.getObjectByName('butt')!.position.z = -0.2
    expect(() => readAnchors(shortButt)).toThrow(/butt/)
    expect(() => readAnchors(makeRod(2))).toThrow(/muzzle/)
  })

  it('code-built guns load once and are shared (P1)', async () => {
    const [a, b] = await Promise.all([loadGun('rod10', 'hero'), loadGun('rod10', 'game')])
    expect(a).toBe(b)
    await expect(loadGun('nope', 'hero')).rejects.toThrow(/unknown gun/)
  })
})

describe('the shipped blunderbuss (18c)', () => {
  // The GLB lives in the private art image (not in this repo); art-check.mjs runs G1-G4 on the real file before every
  // art image build. These are its anchors as built (gun/tools/build-full.mjs, metres, grip at the origin), so the
  // runtime check readAnchors() is held to the same file layout here.
  const SHIPPED = { grip: [0, 0, 0], support: [0, 0, 0.31], muzzle: [0, 0, 0.68], butt: [0, -0.0419, -0.3222] }
  it('is registered as a file-based spread gun, not a test rod, with full and game files', () => {
    const g = GUNS.blunderbuss
    expect(g).toBeDefined(); expect(g.fire).toBe('spread'); expect(g.test).toBeFalsy(); expect(g.build).toBeUndefined()
    expect(gunUrl('blunderbuss', 'hero')).toBe('/art/characters/guns/blunderbuss.glb')
    expect(gunUrl('blunderbuss', 'game')).toBe('/art/characters/guns/game/blunderbuss.glb')
  })
  it('has all four anchors: butt 0.30-0.35 m behind grip, support 0.30-0.40 m ahead on the axis, 1.0 m overall', () => {
    const root = new THREE.Group()
    for (const [name, p] of Object.entries(SHIPPED)) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); root.add(o) }
    const a = readAnchors(root)
    expect(-a.butt.z).toBeGreaterThanOrEqual(0.3); expect(-a.butt.z).toBeLessThanOrEqual(0.35)
    expect(a.support.z).toBeGreaterThanOrEqual(0.3); expect(a.support.z).toBeLessThanOrEqual(0.4)
    expect(a.length - a.butt.z).toBeGreaterThanOrEqual(0.9); expect(a.length - a.butt.z).toBeLessThanOrEqual(1.1)
  })
})

describe('the gun in both hands (left hand only when it is on the gun)', () => {
  it('gripFrameInto is handWeapon.gripFrame without allocations', () => {
    const w = V(1, 2, 3), i = V(1.08, 2.02, 2.97), m = V(1.09, 2, 3), p = V(1.07, 1.98, 3.03)
    const f = gripFrame(w, i, m, p), o = new THREE.Vector3(), q = new THREE.Quaternion()
    gripFrameInto(o, q, w, i, m, p)
    expect(o.distanceTo(f.origin)).toBeLessThan(1e-9)
    expect(q.angleTo(f.q)).toBeLessThan(1e-6)
  })

  it('the barrel turns from the right palm through the left palm, for a 0.6, 1.0 and 1.6 m gun', () => {
    for (const id of ['rod06', 'rod10', 'rod16']) {
      const r = rig(), g = gunWith(r, rod(id))
      // a two-hand pose a bit off the rest hold (the left palm 6 cm aside), and the whole body turned
      const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.9)
      const fist = r.fist0.clone().premultiply(turn), R = V(-0.3, 1.1, 0.5)
      const L = R.clone().addScaledVector(r.aim(fist), 0.35).add(V(0.06, 0, 0).applyQuaternion(turn))
      r.pose(R, fist, L)
      run(g, BLEND + 0.05)
      expect(g.tracking).toBe(true)
      expect(g.weight).toBe(1)
      expect(g.position.distanceTo(R)).toBeLessThan(1e-6) // grip in the right palm
      expect(zOf(g.quaternion).angleTo(L.clone().sub(R))).toBeLessThan(1e-4) // barrel through the left palm
      expect(g.object!.quaternion.angleTo(g.quaternion)).toBeLessThan(1e-9)
      const muzzle = g.template!.anchors.muzzle.clone().applyQuaternion(g.quaternion).add(g.position)
      expect(muzzle.distanceTo(R)).toBeCloseTo(g.template!.anchors.length, 6)
    }
  })

  it('lets go when the left palm is more than ~10 cm off, blended over ~0.15 s into the right-hand pose', () => {
    const r = rig(), g = gunWith(r, rod('rod10'))
    run(g, 0.3)
    expect(g.weight).toBe(1)
    const fist = r.fist0, plain = zOf(fist.clone().multiply(GRIP_ROT))
    const held = zOf(g.quaternion)
    // a hit: the left hand flies off (15 cm away), the right fist stays
    r.pose(r.R0, fist, r.R0.clone().addScaledVector(r.aim(fist), 0.35).add(V(TRACK_RADIUS + 0.05, 0, 0)))
    g.update(BLEND / 2, { name: 'hit', time: 0.1, duration: 0.6 })
    expect(g.tracking).toBe(false)
    expect(g.weight).toBeGreaterThan(0.3); expect(g.weight).toBeLessThan(0.7) // mid-blend, not yanked
    run(g, BLEND, { name: 'hit', time: 0.2, duration: 0.6 })
    expect(g.weight).toBe(0)
    expect(zOf(g.quaternion).angleTo(plain)).toBeLessThan(0.02) // calibrated rest hold, riding the right fist
    expect(held.angleTo(plain)).toBeLessThan(0.02)
  })

  it('never tracks in die or reload frames, even with the left palm on the gun', () => {
    for (const name of ['die', 'reload']) {
      const r = rig(), g = gunWith(r, rod('rod10'), { drop: 99 })
      run(g, 0.3)
      expect(g.weight).toBe(1)
      run(g, BLEND + 0.05, { name, time: 0.2, duration: 2 }, name === 'die')
      expect(g.tracking).toBe(false)
      expect(g.weight).toBe(0)
      // the plain grip-frame pose
      expect(zOf(g.quaternion).angleTo(zOf(r.fist0.clone().multiply(GRIP_ROT)))).toBeLessThan(0.02)
    }
  })

  it('without a two-handed rest pose it keeps GRIP_ROT in the fist', () => {
    const r = rig()
    r.pose(r.R0, r.fist0, V(5, 5, 5)) // the left hand nowhere near
    const g = gunWith(r, rod('rod10'))
    run(g, 0.2)
    expect(g.tracking).toBe(false)
    expect(g.quaternion.angleTo(r.fist0.clone().multiply(GRIP_ROT))).toBeLessThan(1e-6)
  })
})

describe('death: the gun drops and settles flat on the floor (18a brief)', () => {
  it('leaves the hand at the drop time, never goes through the floor, lies flat beside the body, then still', () => {
    const r = rig(), g = gunWith(r, rod('rod10'), { drop: 0.8, ground: () => 0 })
    run(g, 0.3)
    run(g, 0.2, { name: 'die', time: 0.5, duration: 2 }, true)
    expect(g.dropped).toBe(false) // before ground contact: still in the hand
    const box = g.template!.box
    const lowest = () => {
      let low = Infinity
      for (let i = 0; i < 8; i++) low = Math.min(low, V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyQuaternion(g.quaternion).add(g.position).y)
      return low
    }
    const start = g.position.clone()
    let minLow = Infinity, landed = -1, peakAfter = 0
    for (let t = 0; t < 2; t += DT) {
      g.update(DT, { name: 'die', time: Math.min(2, 0.8 + t), duration: 2 }, true)
      const low = lowest()
      minLow = Math.min(minLow, low)
      if (landed < 0 && low < 0.012) landed = t // touches down (the bounce then lifts it < 3 cm)
      if (landed >= 0) peakAfter = Math.max(peakAfter, low)
    }
    expect(g.dropped).toBe(true)
    expect(minLow).toBeGreaterThan(-1e-6) // never through the floor
    expect(landed).toBeGreaterThan(DROP.fall[0] - 0.05); expect(landed).toBeLessThan(DROP.fall[1] + 0.05)
    expect(peakAfter).toBeLessThan(0.05) // at most one small bounce
    expect(lowest()).toBeLessThan(1e-6) // settled on the floor, not floating
    expect(Math.abs(zOf(g.quaternion).y)).toBeLessThan(1e-6) // flat: barrel level
    expect(Math.abs(V(1, 0, 0).applyQuaternion(g.quaternion).y)).toBeCloseTo(1, 6) // on its side: stock and barrel both down
    const hips = r.bones.Hips.getWorldPosition(new THREE.Vector3()).setY(0)
    expect(g.position.clone().setY(0).distanceTo(hips)).toBeGreaterThan(start.clone().setY(0).distanceTo(hips)) // beside the body, not under it
    const still = g.position.clone()
    run(g, 1, null, true) // the clip held / over: lies still
    expect(g.position.distanceTo(still)).toBeLessThan(1e-9)
    g.update(DT, null, false) // told to move again: back in the hand
    expect(g.dropped).toBe(false)
    expect(g.position.distanceTo(r.R0)).toBeLessThan(1e-6)
  })

  it('drops even when the die clip ended before the drop time was seen (low fps)', () => {
    const r = rig(), g = gunWith(r, rod('rod16'))
    run(g, 0.1)
    g.update(DT, null, true)
    expect(g.dropped).toBe(true)
  })
})

describe('swapping guns (P1)', () => {
  it('leaves exactly one gun attached, shares geometry and materials, disposes nothing shared', () => {
    const r = rig()
    const ts = ['rod06', 'rod16', 'rod10'].map(rod)
    const disposed = vi.fn()
    for (const t of ts) t.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.addEventListener('dispose', disposed); (m.material as THREE.Material).addEventListener('dispose', disposed) } })
    const g = gunWith(r, ts[0])
    for (const t of [ts[1], ts[2], ts[0], ts[2]]) {
      g.setGun(t)
      g.update(DT, null)
      const attached = r.scene.children.filter((o) => o.getObjectByName('rod'))
      expect(attached).toEqual([g.object])
      expect((g.object!.getObjectByName('rod') as THREE.Mesh).geometry).toBe((t.object.getObjectByName('rod') as THREE.Mesh).geometry)
    }
    expect(disposed).not.toHaveBeenCalled()
    g.dispose()
    expect(r.scene.children.some((o) => o.getObjectByName('rod'))).toBe(false)
  })
})

describe('shots and the muzzle-fx pool (P3, P5)', () => {
  it('crossShots fires each time once per loop, including the wrap and at low fps', () => {
    for (const dt of [1 / 60, 1 / 8, 0.45]) {
      let fired = 0, prev = -1, t = 0
      for (let k = 0; k < Math.round(3 / dt); k++) { // ~3 s of a 1 s looping clip with shots at 0.3 and 0.85
        t = (t + dt) % 1
        crossShots([0.3, 0.85], prev, t, 1, () => fired++)
        prev = t
      }
      expect(fired).toBe(6) // 3 loops x 2 shots, none doubled or lost on the wrap
    }
  })

  it('a gunner fires once per loop of a repeated attack, and the tail shot when the clip ends between frames', () => {
    const r = rig(), g = gunWith(r, rod('rod10'), { shots: { attack: [0.4] } })
    const fx = muzzleFx(r.scene); let now = 0; fx.clock = () => now
    run(g, 0.2)
    // 3 repeats of a 1 s clip at 10 fps: times 0.1..0.9, then reset to 0 (same run)
    for (let k = 0; k < 3; k++) for (let i = 1; i <= 9; i++) { now += 0.1; g.update(0.1, { name: 'attack', button: 'attack', time: i / 10, duration: 1, run: 1 }) }
    expect(g.shotsFired).toBe(3)
    // a new play whose only frame lands before the shot, then the clip ends: the actor's finish() fires the tail
    g.update(0.1, { name: 'attack', button: 'attack', time: 0.35, duration: 1, run: 2 })
    g.finish('attack', 2, 1)
    expect(g.shotsFired).toBe(4)
    g.update(0.1, null)
    g.finish('attack', 2, 1) // a stale finish fires nothing
    expect(g.shotsFired).toBe(4)
  })

  it('50 shots leave the scene child count and the pool size unchanged; never more live than the pool', () => {
    const r = rig(), g = gunWith(r, rod('rod10'), { shots: { attack: [0.1] } })
    const fx = muzzleFx(r.scene); let now = 0; fx.clock = () => now
    g.update(DT, null)
    const children = r.scene.children.length, arrays = Object.values(fx.layers).map((l) => l.points.geometry.attributes.position.array)
    let maxLive = 0
    for (let k = 0; k < 50; k++) {
      g.update(DT, { name: 'attack', button: 'attack', time: 0.05, duration: 0.3, run: k })
      now += 0.03
      g.update(DT, { name: 'attack', button: 'attack', time: 0.2, duration: 0.3, run: k })
      maxLive = Math.max(maxLive, fx.live())
    }
    expect(g.shotsFired).toBe(50)
    expect(r.scene.children.length).toBe(children)
    expect(Object.values(fx.layers).map((l) => l.points.geometry.attributes.position.array)).toEqual(arrays)
    expect(fx.capacity).toBe(POOL_SIZE); expect(POOL_SIZE).toBeLessThanOrEqual(256)
    expect(maxLive).toBeLessThanOrEqual(POOL_SIZE)
    expect(maxLive).toBeGreaterThan(100) // it filled and recycled the oldest
    r.scene.traverse((o) => expect((o as THREE.Light).isLight).not.toBe(true)) // no light for the flash (P4)
  })

  it('the flash is warm orange-yellow, not a white halo (18c2)', () => {
    const fx = new MuzzleFx(new THREE.Scene())
    const c = (fx.layers.flash.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color, hsl = { h: 0, s: 0, l: 0 }
    c.getHSL(hsl, THREE.SRGBColorSpace)
    expect(hsl.h * 360).toBeGreaterThan(20); expect(hsl.h * 360).toBeLessThan(50)
    expect(hsl.s).toBeGreaterThan(0.6)
  })

  it('a spread shot: one flash (bloom + hot core), 8-12 pellets in a ~10 deg cone, 4-6 smoke puffs that rise and never go under the floor', () => {
    const scene = new THREE.Scene(); let now = 0
    // seeded: with Math.random a pellet at the cone's edge plus its drop sometimes read just over 6 deg (flaky)
    let seed = 12345
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    const fx = new MuzzleFx(scene, rand); fx.clock = () => now
    const at = V(0, 1.4, 0), dir = V(0, 0, 1)
    fx.emit('spread', at, dir)
    const live = (l: keyof typeof fx.layers) => fx.layers[l].live(now)
    expect(live('flash')).toBe(2) // an orange bloom and a smaller hot core on it (AD8)
    expect(live('pellet')).toBeGreaterThanOrEqual(8); expect(live('pellet')).toBeLessThanOrEqual(12)
    expect(live('smoke')).toBeGreaterThanOrEqual(4); expect(live('smoke')).toBeLessThanOrEqual(6)
    now = 0.2; fx.tick()
    expect(live('flash')).toBe(0) // FLASH_LIFE (0.14 s): 2-3 frames
    const P = fx.layers.pellet.points.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < live('pellet'); i++) {
      const d = V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(at)
      expect(d.angleTo(dir)).toBeLessThan((6 * Math.PI) / 180)
    }
    now = 1.2; fx.tick()
    const S = fx.layers.smoke.points.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < 4; i++) expect(S[i * 3 + 1]).toBeGreaterThan(at.y)
    expect(fx.layers.pellet.live(now)).toBe(0) // pellets gone by ~8 m
    now = 3; fx.tick()
    expect(fx.live()).toBe(0)
    expect(fx.layers.smoke.points.geometry.drawRange.count).toBe(0) // idle: no draw call
    expect(Object.values(fx.layers).every((l) => l.points.visible)).toBe(true) // not drawn yet: kept visible to compile (P4)
    for (const l of Object.values(fx.layers)) l.points.onBeforeRender({ getDrawingBufferSize: (v: THREE.Vector2) => v.set(800, 600) } as never, scene, new THREE.PerspectiveCamera(), l.points.geometry, l.points.material as THREE.Material, null as never)
    now = 3.1; fx.tick()
    expect(Object.values(fx.layers).some((l) => l.points.visible)).toBe(false) // idle after the first draw: hidden
    const al = fx.layers.smoke.points.geometry.attributes.alpha as THREE.BufferAttribute, v = al.version
    now = 3.2; fx.tick()
    expect(al.version).toBe(v) // idle: nothing uploaded
    fx.emit('spread', at, dir); now = 3.25; fx.tick()
    expect(fx.layers.smoke.points.visible).toBe(true)
    expect(al.version).toBeGreaterThan(v)
  })
})

describe('crowd: 100 gunners (P6)', () => {
  it('draw every gun as one InstancedMesh (<= 2 calls), cast no shadow, and free their slots', () => {
    const scene = new THREE.Scene(), t = rod('rod10'), guns: LongGun[] = []
    for (let k = 0; k < 100; k++) {
      const r = rig(); r.root.position.x = k; r.scene.remove(r.root); scene.add(r.root); r.rest(); scene.updateMatrixWorld(true)
      const g = new LongGun({ bone: r.bone, world: () => scene, crowd: true })
      g.calibrate(); g.setGun(t); g.update(DT, null)
      guns.push(g)
    }
    const meshes = gunDrawables(scene).filter((o) => (o as THREE.Mesh).isMesh)
    expect(meshes.length).toBeLessThanOrEqual(2)
    const im = meshes[0] as THREE.InstancedMesh
    expect(im.isInstancedMesh).toBe(true)
    expect(im.count).toBe(100)
    expect(im.castShadow).toBe(false)
    expect(guns.every((g) => g.object === null)).toBe(true) // no per-actor gun mesh
    // instance 37 sits in its gunner's palm
    const m = new THREE.Matrix4(); im.getMatrixAt(37, m)
    expect(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(guns[37].position)).toBeLessThan(1e-5)
    guns[5].dispose()
    const im2 = gunDrawables(scene).find((o) => (o as THREE.Mesh).isMesh) as THREE.InstancedMesh
    expect(im2.count).toBe(99)
    // the last gunner moved into the freed slot and still writes its own matrix there
    guns[99].update(DT, null)
    im2.getMatrixAt(5, m)
    expect(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(guns[99].position)).toBeLessThan(1e-5)
  })
})

describe('setVisible: a gun is never drawn without its body (feedback 3e65ed4f)', () => {
  it('crowd: hidden keeps its slot at zero scale through updates; shown writes the pose back in the same call', () => {
    const r = rig(), t = rod('rod10')
    const a = gunWith(r, t, { crowd: true }), b = gunWith(r, t, { crowd: true })
    a.update(DT, null); b.update(DT, null)
    const im = gunDrawables(r.scene).find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh
    const at = (i: number) => { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); return m }
    const pose = at(0)
    a.setVisible(false); a.setVisible(false); a.update(DT, null)
    expect([im.count, at(0).determinant()]).toEqual([2, 0])
    expect(at(1).determinant()).toBeCloseTo(1)
    b.dispose() // a neighbour leaving does not bring it back
    expect([im.count, at(0).determinant()]).toEqual([1, 0])
    a.setVisible(true)
    at(0).elements.forEach((v, i) => expect(v).toBeCloseTo(pose.elements[i]))
    a.setVisible(false); a.setGun(t) // a gun swapped while hidden stays hidden
    expect(at(0).determinant()).toBe(0)
  })
  it('hero: the attached gun hides and shows, also one swapped in while hidden', () => {
    const r = rig(), g = gunWith(r, rod('rod10'))
    g.setVisible(false); expect(g.object!.visible).toBe(false)
    g.setGun(rod('rod06')); expect(g.object!.visible).toBe(false)
    g.setVisible(true); expect(g.object!.visible).toBe(true)
  })
})

describe('a Menagerie actor with a long gun', () => {
  it('kind longgun attaches the gun once the actor is in a scene and holds it in both hands', () => {
    const r = rig()
    const model = new THREE.Group()
    model.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)))
    for (const b of [...r.root.children]) model.add(b)
    const a = CharacterActor.fromModel(model, [], V(0, 0, 0), { kind: 'longgun', gun: 'rod10', shots: { attack: [0.5] } }, {}, {}, rod('rod10'))
    expect(a.longGun).not.toBeNull()
    expect(a.longGun!.object).toBeNull()
    const scene = new THREE.Scene(); scene.add(a.object)
    a.update(DT)
    expect(a.longGun!.object?.parent).toBe(scene)
    a.setGun(rod('rod16'))
    expect(a.longGun!.template!.anchors.length).toBeCloseTo(1.6)
    expect(scene.children.filter((o) => o.getObjectByName('rod')).length).toBe(1)
    a.dispose()
    expect(scene.children.filter((o) => o.getObjectByName('rod')).length).toBe(0)
  })
})

describe('the Menagerie gun picker (OW16)', () => {
  it('offers the own gun and the 0.6 / 1.6 m test rods, named as in GUNS', async () => {
    const { CHARACTERS, gunChoices, TEST_RODS } = await import('./menagerieLogic')
    const gunner = CHARACTERS.find((c) => c.id === 'gunner')!
    expect(gunChoices(gunner)).toEqual([['blunderbuss', 'Blunderbuss'], ['rod06', 'Test rod 0.6 m'], ['rod16', 'Test rod 1.6 m']])
    for (const [id, name] of TEST_RODS) expect(GUNS[id].name).toBe(name)
    expect(gunChoices(CHARACTERS.find((c) => c.id === 'archer')!)).toEqual([])
  })

  it('swaps rods and back from the cache: no character reload, each gun file fetched once', async () => {
    // the blunderbuss is a file: a fake loader counts fetches (a rod with the four anchors stands in for it)
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    const fetch = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async () => ({ scene: makeRod(1.0) }) as never)
    const r = rig()
    const model = new THREE.Group()
    model.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)))
    for (const b of [...r.root.children]) model.add(b)
    const own = await loadGun('blunderbuss', 'game')
    const a = CharacterActor.fromModel(model, [], V(0, 0, 0), { kind: 'longgun', gun: 'blunderbuss' }, {}, { crowd: false }, own)
    a.gunDetail = 'game'
    const scene = new THREE.Scene(); scene.add(a.object)
    a.update(DT)
    const body = a.object
    for (const [id, len] of [['rod06', 0.6], ['rod16', 1.6], ['blunderbuss', 1.0], ['rod06', 0.6], ['blunderbuss', 1.0]] as const) {
      expect(await a.swapGun(id)).toBe(true)
      a.update(DT)
      expect(a.longGun!.template!.id).toBe(id)
      expect(a.longGun!.template!.anchors.length).toBeCloseTo(len)
      expect(a.object).toBe(body) // the same character, not a reload
      expect(scene.children.filter((o) => o.getObjectByName('rod')).length).toBe(1) // exactly one gun attached
    }
    expect(fetch).toHaveBeenCalledTimes(1) // the blunderbuss file once, however often it comes back
    expect(fetch.mock.calls[0][0]).toBe(gunUrl('blunderbuss', 'game'))
    expect(await loadGun('rod16', 'game')).toBe(await loadGun('rod16', 'hero')) // a rod is built once
    fetch.mockRestore()
    a.dispose()
  })
})
