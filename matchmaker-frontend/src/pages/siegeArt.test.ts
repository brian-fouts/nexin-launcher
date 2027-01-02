// Nexin Siege's preview and body: the soldier's pose maths on a stick figure (the real model is private art), the flag in
// its three states, the shots, and the walk through the room (docs/art/nexin-siege.md checks 4, 5, 8 and 11).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ALL } from './menagerieLogic'
import { ACTION_S, HAS_FLAG, SOLDIER_ACTIONS, SOLDIER_GAITS, SOLDIER_LABELS, TOUR, clearAt, keysAt, shotWay, solidAt, tourKeys } from './siegeArtScript'
import { STREAK, SiegeShots } from './siegeArtShots'
import { CLOTH_H, CLOTH_W, buildFlag, clothAt, flagSide, hangDir, type FlagPose } from './siegeKitFlag'
import { CLIPS } from './siegeSoldierGraph'
import { CLIP_INFO, walkStep } from './siegeSoldierMotion'
import { DIE_S, RELOAD_S, SiegeSoldier, assembleSoldier, type SoldierArt } from './siegeSoldier'

/** name, parent, place: a plain figure with the soldier's bone names, arms forward */
const RIG: [string, string | null, [number, number, number]][] = [
  ['Hips', null, [0, 0.94, 0]], ['Spine', 'Hips', [0, 0.11, 0]], ['Spine1', 'Spine', [0, 0.127, 0]], ['Spine2', 'Spine1', [0, 0.146, 0]], ['Neck', 'Spine2', [0, 0.164, 0]], ['Head', 'Neck', [0, 0.061, 0.024]],
  ['pack', 'Spine2', [0, -0.03, -0.116]], ['gear_l', 'Spine2', [0.1, 0, -0.13]], ['gear_r', 'Spine2', [-0.1, 0, -0.13]],
  ['LeftShoulder', 'Spine2', [0.077, 0.14, 0]], ['LeftArm', 'LeftShoulder', [0.1, 0, 0.02]], ['LeftForeArm', 'LeftArm', [0.02, -0.16, 0.19]], ['LeftHand', 'LeftForeArm', [-0.12, 0.05, 0.21]],
  ['RightShoulder', 'Spine2', [-0.077, 0.14, 0]], ['RightArm', 'RightShoulder', [-0.1, 0, 0.02]], ['RightForeArm', 'RightArm', [-0.05, -0.22, 0.1]], ['RightHand', 'RightForeArm', [0.1, 0.1, 0.2]], ['weapon', 'RightHand', [0, 0.02, 0.08]],
  ['LeftUpLeg', 'Hips', [0.134, -0.06, 0]], ['LeftLeg', 'LeftUpLeg', [0, -0.41, 0.03]], ['LeftFoot', 'LeftLeg', [0, -0.36, -0.03]], ['LeftToeBase', 'LeftFoot', [0, -0.09, 0.14]],
  ['RightUpLeg', 'Hips', [-0.134, -0.06, 0]], ['RightLeg', 'RightUpLeg', [0, -0.41, 0.03]], ['RightFoot', 'RightLeg', [0, -0.36, -0.03]], ['RightToeBase', 'RightFoot', [0, -0.09, 0.14]],
]
function stickArt(): SoldierArt {
  const scene = new THREE.Group(), by: Record<string, THREE.Bone> = {}
  for (const [n, p, at] of RIG) { const b = new THREE.Bone(); b.name = n; b.position.set(...at); by[n] = b; (p ? by[p] : scene).add(b) }
  scene.updateMatrixWorld(true)
  const bones = Object.values(by)
  for (const n of ['near', 'far']) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(12), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial()); m.name = n; m.bind(new THREE.Skeleton(bones)); scene.add(m)
  }
  // clips: the chest and hips swing a few degrees, each clip its own way; gaits swing the legs with their ground
  const anims = CLIPS.map((name, k) => {
    const d = CLIP_INFO[name].dur, t = [0, d / 2, d], e = new THREE.Euler(), q = (x: number, y: number) => new THREE.Quaternion().setFromEuler(e.set(x, y, 0)).toArray()
    const sw = CLIP_INFO[name].loop && name !== 'idle' ? 0.45 : 0, turn = name.startsWith('die') ? -1.4 : 0
    return new THREE.AnimationClip(name, d, [
      new THREE.QuaternionKeyframeTrack('Spine2.quaternion', t, [...q(0, 0.1 * (k % 3)), ...q(0.05, 0.1 * (k % 3) + 0.15), ...q(0, 0.1 * (k % 3))]),
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', t, [...q(0, 0), ...q(turn / 2, 0), ...q(turn, 0)]),
      new THREE.VectorKeyframeTrack('Hips.position', t, [0, 0.9, 0, 0, turn ? 0.5 : 0.88, 0, 0, turn ? 0.2 : 0.9, 0]),
      new THREE.QuaternionKeyframeTrack('LeftUpLeg.quaternion', t, [...q(-sw, 0), ...q(sw, 0), ...q(-sw, 0)]), new THREE.QuaternionKeyframeTrack('RightUpLeg.quaternion', t, [...q(sw, 0), ...q(-sw, 0), ...q(sw, 0)]),
    ])
  })
  const gun = new THREE.Group(), mesh = (n: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = n; gun.add(m); return m }, r = mesh('rifle'); mesh('rifle-far')
  for (const [n, z] of [['support', 0.35], ['muzzle', 0.8]] as const) { const o = new THREE.Object3D(); o.name = n; o.position.set(0, n === 'muzzle' ? 0.058 : 0, z); r.add(o) }
  return assembleSoldier(scene, anims, gun, new THREE.Texture())
}

const DT = 1 / 60, off = (s: SiegeSoldier, aim: number) => { const d = Math.atan2(s.barrel.x, s.barrel.z) - aim; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * (180 / Math.PI) }
const finite = (s: SiegeSoldier) => s.bones.every((b) => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w].every(Number.isFinite) && Math.abs(b.quaternion.length() - 1) < 1e-3)

describe('the soldier\'s body', () => {
  const art = stickArt()
  it('keeps the barrel within 10 degrees of the cursor whenever he can fire, in every routine and heading', () => {
    for (const g of SOLDIER_GAITS) {
      const s = new SiegeSoldier(art), p = { x: 0, z: 0, vx: 0, vz: 0 }
      s.reset(0, 0, 0)
      let ready = 0
      for (let i = 0; i < 20 * 60; i++) {
        const k = keysAt(g, i * DT); walkStep(p, DT, k.x, k.z, k.aim, k.sprint ? 8.1 : undefined); s.update(DT, p.x, p.z, p.vx, p.vz, k.aim, { sprint: k.sprint })
        if (!finite(s)) throw new Error(`${g}: broken pose at ${(i * DT).toFixed(2)}`)
        if (!s.ready) continue
        ready++
        expect(off(s, k.aim), `${g} at ${(i * DT).toFixed(2)}`).toBeLessThan(10)
      }
      expect(ready).toBeGreaterThan(300)
    }
  })
  it('holds a planted foot on its spot through strafes, stops and turns (5 cm at most)', () => {
    for (const g of SOLDIER_GAITS) {
      const s = new SiegeSoldier(art), p = { x: 0, z: 0, vx: 0, vz: 0 }, at = [new THREE.Vector3(), new THREE.Vector3()], was = [false, false]
      s.reset(0, 0, 0)
      for (let i = 0; i < 12 * 60; i++) {
        const k = keysAt(g, i * DT); walkStep(p, DT, k.x, k.z, k.aim, k.sprint ? 8.1 : undefined); s.update(DT, p.x, p.z, p.vx, p.vz, k.aim, { sprint: k.sprint })
        const M = s.motion
        for (const f of [0, 1]) { const on = (f ? M.right : M.left).planted; if (on && was[f]) expect(Math.hypot(s.feet[f].x - at[f].x, s.feet[f].z - at[f].z), `${g} at ${(i * DT).toFixed(2)}`).toBeLessThan(0.05); else at[f].copy(s.feet[f]); was[f] = on }
      }
    }
  })
  it('reloads in 2 s and can\'t fire meanwhile, then is ready again', () => {
    const s = new SiegeSoldier(art); s.reset(0, 0, 0)
    const run = (sec: number) => { for (let i = 0; i < sec * 60; i++) s.update(DT, 0, 0, 0, 0, 0) }
    run(0.3); expect(s.ready).toBe(true)
    s.reload(); run(0.5); expect(s.ready).toBe(false); run(RELOAD_S - 0.6); expect(s.ready).toBe(false); run(0.6); expect(s.ready).toBe(true)
  })
  it('comes back to aiming after a hit, and lies still after a death either way', () => {
    for (const k of [1, -1]) {
      const s = new SiegeSoldier(art, true); s.reset(0, 0, 0)
      const run = (sec: number) => { for (let i = 0; i < sec * 60; i++) s.update(DT, 0, 0, 0, 0, 0) }
      s.hit(0, -1); run(0.8); expect(s.ready).toBe(true)
      s.die(0, k); run(DIE_S + 0.2); expect(s.dead).toBe(true); expect(s.ready).toBe(false)
      const a = s.bones.map((b) => b.quaternion.clone()); run(1)
      s.bones.forEach((b, i) => expect(Math.abs(b.quaternion.dot(a[i]))).toBeGreaterThan(0.99999))
      expect(finite(s)).toBe(true)
      s.reset(0, 0, 0); s.update(DT, 0, 0, 0, 0, 0); expect(s.dead).toBe(false)
    }
  })
  it('brings the gun up again after a sprint', () => {
    const s = new SiegeSoldier(art), p = { x: 0, z: 0, vx: 0, vz: 0 }; s.reset(0, 0, 0)
    for (let i = 0; i < 60; i++) { walkStep(p, DT, 0, 1, 0, 8.1); s.update(DT, p.x, p.z, p.vx, p.vz, 0, { sprint: true }) }
    expect(s.ready).toBe(false)
    let t = 0; while (!s.ready && t < 1) { walkStep(p, DT, 0, 1, 0); s.update(DT, p.x, p.z, p.vx, p.vz, 0); t += DT }
    expect(t).toBeLessThan(0.3)
  })
})

describe('the flag', () => {
  const pose = (state: FlagPose['state'], a: number, t = 1): FlagPose => ({ state, x: 0, y: state === 'carried' ? 0.98 : 0, z: 0, dx: Math.sin(a), dz: Math.cos(a), t })
  it('shows its cloth, not its edge, to the camera whichever way it flies', () => {
    const up = new THREE.Vector3(0, 0.5, -Math.sin(Math.PI / 3))
    for (let i = 0; i < 16; i++) for (const s of ['planted', 'carried'] as const) {
      const p = pose(s, (i / 16) * 2 * Math.PI + 0.01), P = [[0.3, 0.1], [0.95, 0.1], [0.95, 0.9], [0.3, 0.9]].map(([u, v]) => { const q = new THREE.Vector3(...clothAt(p, u, v)); return [q.x, q.dot(up)] })
      let area = 0; P.forEach((q, j) => { const r = P[(j + 1) % 4]; area += (q[0] * r[1] - r[0] * q[1]) / 2 })
      expect(Math.abs(area)).toBeGreaterThan(CLOTH_W * 0.65 * CLOTH_H * 0.8 * 0.5)
      expect(Math.hypot(...hangDir(p))).toBeCloseTo(1, 6)
    }
  })
  it('has its number in every state, above the floor', () => {
    for (const s of ['planted', 'carried', 'dropped'] as const) for (let n = 1; n <= 5; n++) { const f = buildFlag(pose(s, 1), n), c = f.cloth.glow; let ink = 0, low = 9; for (let i = 0; i < c.col.length; i += 3) { if (c.col[i] < 0.05) ink++; low = Math.min(low, c.pos[i + 1]) } expect(ink).toBeGreaterThan(20); expect(low).toBeGreaterThan(0) }
  })
  it('swings its cloth over when he turns, without a jump', () => { let s = 1; for (let i = 0; i < 60; i++) { const n = flagSide(s, -1, DT); expect(Math.abs(n - s)).toBeLessThan(0.2); s = n } expect(s).toBe(-1); expect(flagSide(-1, 0.1, DT)).toBe(-1) })
})

describe('shots', () => {
  it('fly at the game\'s 11 m/s, end where the wall is, and stay at least 3 x 12 px at 720p', () => {
    expect(STREAK.speed).toBe(11); expect(STREAK.width * 28).toBeGreaterThanOrEqual(3); expect(STREAK.length * 28 * Math.sin(Math.PI / 3)).toBeGreaterThanOrEqual(12)
    const s = new SiegeShots(); let hit: number[] | null = null, t = 0
    s.fire(0, 1.3, 0, 1, 0, 5.5)
    for (; !hit && t < 2; t += DT) s.update(DT, (x, _y, z) => { hit = [x, z] })
    expect(hit![0]).toBeCloseTo(5.5, 3); expect(t).toBeCloseTo(0.5, 1)
    s.dispose()
  })
})

describe('a hit on a soldier', () => {
  it('sprays a few small separate drops out of his far side', () => {
    const s = new SiegeShots(), m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), z = new THREE.Vector3()
    s.spray(-0.2, 1.25, 0, 1, 0, 'blood'); s.update(DT)
    const drops = s.root.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 0) as THREE.InstancedMesh[]
    expect(drops.length).toBe(1); expect(drops[0].count).toBeGreaterThan(4)
    for (let i = 0; i < drops[0].count; i++) { drops[0].getMatrixAt(i, m); m.decompose(v, q, z); expect(v.x).toBeGreaterThan(0.2); expect(z.x).toBeLessThan(0.09) }
    s.dispose()
  })
})

describe('the Menagerie\'s Siege entries', () => {
  it('are both there for review, and every button has a name and a length', () => {
    const c = ALL.filter((x) => x.vehicle === 'siege')
    expect(c.map((x) => x.siege).sort()).toEqual(['room', 'soldier'])
    for (const x of c) expect(x.review!.length).toBeGreaterThan(1)
    for (const k of [...SOLDIER_GAITS, ...SOLDIER_ACTIONS]) expect(SOLDIER_LABELS[k]).toBeTruthy()
    for (const a of SOLDIER_ACTIONS) expect(ACTION_S[a]).toBeGreaterThan(1)
  })
  it('show all eight headings within a minute', () => {
    for (const g of ['run', 'strafe', 'brake', 'sprint', 'idle'] as const) { const s = new Set<number>(); for (let t = 0; t < 60; t += 0.5) s.add(Math.round((((keysAt(g, t).aim % 6.2831853) + 6.2831853) % 6.2831853) / (Math.PI / 4)) % 8); expect(s.size, g).toBe(8) }
  })
  it('walk the tour through both doorways without touching a wall, a crate or a rock', () => {
    const p = { x: TOUR[0][0], z: TOUR[0][1], vx: 0, vz: 0 }; let next = 1, laps = 0, flag = false
    for (let i = 0; i < 60 * 40 && laps < 2; i++) { const q = tourKeys(p.x, p.z, next); if (q.next === 0 && next !== 0) laps++; next = q.next; flag ||= HAS_FLAG(next); walkStep(p, DT, q.keys.x, q.keys.z, q.keys.aim); expect(clearAt(p.x, p.z), `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true) }
    expect(laps).toBe(2); expect(flag).toBe(true)
  })
  it('stop shots at walls', () => { expect(solidAt(-10.5, 0)).toBe(true); expect(solidAt(0, 0)).toBe(false); expect(shotWay(0, 0, -1, 0, 30)).toBeCloseTo(10, 0) })
})
