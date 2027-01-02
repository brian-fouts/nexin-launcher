import { MOVE, walkStep } from './siegeSoldierMotion'
// Nexin Siege's preview and body: the soldier's pose maths on a stick figure (the real model is private art), the flag in
// its three states, the shots, and the walk through the room (docs/art/nexin-siege.md checks 4, 5, 8 and 11).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ALL } from './menagerieLogic'
import { ACTION_S, BUILT_ACTIONS, BUILT_LABELS, HAS_FLAG, SOLDIER_ACTIONS, SOLDIER_GAITS, SOLDIER_LABELS, TOUR, clearAt, keysAt, shotWay, solidAt, tourKeys } from './siegeArtScript'
import { DROPS, FLARES, STREAK, SiegeShots } from './siegeArtShots'
import { CLOTH_H, CLOTH_W, buildFlag, clothAt, flagSide, hangDir, type FlagPose } from './siegeKitFlag'
import { ARM_NAMES, COILS } from './siegeArtGuns'
import { DIE_S, RELOAD_S, SiegeSoldier } from './siegeSoldier'
import { stickArt } from './siegeStickMan.fixture'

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
        const k = keysAt(g, i * DT); walkStep(p, DT, k.x, k.z, k.aim, k.sprint ? MOVE.sprint : undefined); s.update(DT, p.x, p.z, p.vx, p.vz, k.aim, { sprint: k.sprint })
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
        const k = keysAt(g, i * DT); walkStep(p, DT, k.x, k.z, k.aim, k.sprint ? MOVE.sprint : undefined); s.update(DT, p.x, p.z, p.vx, p.vz, k.aim, { sprint: k.sprint })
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
    for (let i = 0; i < 60; i++) { walkStep(p, DT, 0, 1, 0, MOVE.sprint); s.update(DT, p.x, p.z, p.vx, p.vz, 0, { sprint: true }) }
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
    expect(c.map((x) => x.siege).sort()).toEqual(['built', 'engineer', 'heavy', 'infiltrator', 'medic', 'room', 'soldier', 'soldier'])
    for (const x of c) expect(x.review!.length).toBeGreaterThan(1)
    for (const k of [...SOLDIER_GAITS, ...SOLDIER_ACTIONS]) expect(SOLDIER_LABELS[k]).toBeTruthy()
    for (const k of ['turn', 'idle', ...BUILT_ACTIONS]) expect(BUILT_LABELS[k]).toBeTruthy()
    for (const a of SOLDIER_ACTIONS) expect(ACTION_S[a]).toBeGreaterThan(1)
  })
  it('show all eight headings within a minute', () => {
    for (const g of ['run', 'strafe', 'brake', 'sprint', 'loaded', 'stuck', 'idle'] as const) { const s = new Set<number>(); for (let t = 0; t < 60; t += 0.5) s.add(Math.round((((keysAt(g, t).aim % 6.2831853) + 6.2831853) % 6.2831853) / (Math.PI / 4)) % 8); expect(s.size, g).toBe(8) }
  })
  it('walk the tour through both doorways without touching a wall, a crate or a rock', () => {
    const p = { x: TOUR[0][0], z: TOUR[0][1], vx: 0, vz: 0 }; let next = 1, laps = 0, flag = false
    for (let i = 0; i < 60 * 40 && laps < 2; i++) { const q = tourKeys(p.x, p.z, next); if (q.next === 0 && next !== 0) laps++; next = q.next; flag ||= HAS_FLAG(next); walkStep(p, DT, q.keys.x, q.keys.z, q.keys.aim); expect(clearAt(p.x, p.z), `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true) }
    expect(laps).toBe(2); expect(flag).toBe(true)
  })
  it('stop shots at walls', () => { expect(solidAt(-10.5, 0)).toBe(true); expect(solidAt(0, 0)).toBe(false); expect(shotWay(0, 0, -1, 0, 30)).toBeCloseTo(10, 0) })
})

describe('the guns\' file', () => {
  it('has every gun, tool and the energy core, near and far, and the plasma arms within their triangles', async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import('node:fs')
    const b = fs.readFileSync(new URL('../../public/models/siege/arms.glb', import.meta.url)) as Uint8Array, v = new DataView(b.buffer, b.byteOffset)
    const g = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + v.getUint32(12, true)))) as { nodes: { name: string; mesh?: number }[]; meshes: { primitives: { indices: number }[] }[]; accessors: { count: number }[] }
    const tris = (n: string) => { const o = g.nodes.find((q) => q.name === n); return o?.mesh === undefined ? 0 : g.meshes[o.mesh].primitives.reduce((s, p) => s + g.accessors[p.indices].count / 3, 0) }
    for (const n of ARM_NAMES) expect(tris(n), n).toBeGreaterThan(0)
    for (const [n, near, far] of [['plasma-rifle', 600, 110], ['plasma-carbine', 450, 90], ['energy-core', 200, 40]] as const) { expect(tris(n), n).toBeLessThanOrEqual(near); expect(tris(`${n}-far`), n).toBeLessThanOrEqual(far); expect(tris(`${n}-far`), n).toBeGreaterThan(0) }
  })
})

describe('an energy gun', () => {
  const art = stickArt(), local = (s: SiegeSoldier, n: string) => { s.root.updateMatrixWorld(true); return s.bones[art.names.indexOf(n)].getWorldPosition(new THREE.Vector3()) }
  const charge = (gun: 'plasma' | 'plasma-rifle' | 'plasma-carbine', vx = 0) => { const s = new SiegeSoldier(art); s.setKit('infiltrator', gun); s.reset(0, 0, 0); let z = 0; const run = (sec: number, o: { sprint?: boolean } = {}, f?: () => void) => { for (let i = 0; i < sec / DT; i++) { z += vx * DT; s.update(DT, 0, z, 0, vx, 0, o); f?.() } }; run(0.5); s.reload(); return { s, run } }
  it('is charged with a hand on its lever, its barrel down and its coil dark, and is back on aim in time', () => {
    for (const [gun, S] of [['plasma-rifle', 2.5], ['plasma-carbine', 2.5], ['plasma', 4]] as const) for (const v of [0, MOVE.top]) {
      const { s, run } = charge(gun, v), lever = COILS[gun]!.lever, hand = () => { s.root.updateMatrixWorld(true); const m = s.bones[art.names.indexOf('weapon')].matrixWorld, h = local(s, 'LeftHand'); return h.distanceTo(new THREE.Vector3(...lever).applyMatrix4(m)) }
      expect(s.dim).toBe(0)
      run(0.45); expect(s.dim, gun).toBeGreaterThan(0.9); expect(s.ready).toBe(false)
      const at: number[] = []; run(S * 0.5, {}, () => at.push(hand())); expect(Math.max(...at) - Math.min(...at), gun).toBeLessThan(0.05); expect(Math.max(...at)).toBeLessThan(0.26) /* his wrist: the palm is a hand ahead of it, the lever pulled back */; expect(s.barrel.y).toBeLessThan(-0.25)
      run(S - 0.45 - S * 0.5 - 0.1); expect(s.dim).toBeLessThan(0.35)
      run(0.5); expect(s.dim).toBe(0); expect(s.ready, gun).toBe(true); expect(off(s, 0)).toBeLessThan(10)
    }
  })
  it('never jumps while it is charged, and a sprint or another gun ends it within 0.2 s', () => {
    for (const how of ['full', 'sprint', 'pistol'] as const) {
      const { s, run } = charge('plasma-rifle', how === 'sprint' ? MOVE.sprint : 0); let was: THREE.Vector3 | null = null, most = 0
      const look = () => { const h = local(s, 'LeftHand').sub(local(s, 'Spine2')); if (was) most = Math.max(most, h.distanceTo(was)); was = h }
      run(1, {}, look); expect(s.dim).toBeGreaterThan(0.9)
      if (how === 'pistol') { s.setKit('infiltrator', 'pistol'); was = null }
      run(0.3, { sprint: how === 'sprint' }, look); if (how !== 'full') expect(s.dim, how).toBe(0)
      run(2, { sprint: how === 'sprint' }, look); expect(most, how).toBeLessThan(0.12)
    }
  })
  it('fills the air with drops and blots without running out: 32 men, one draw call more', () => {
    const S = new SiegeShots(); for (let i = 0; i < 300; i++) S.drop(i, 1, 0, 1, 0, 3, i % 2 ? 'plasma-rifle' : 'plasma-carbine'); for (let i = 0; i < 90; i++) S.flares(i, 1, 0, 1, 0)
    S.update(DT); const n = S.root.children.map((o) => (o as THREE.InstancedMesh).count)
    expect(DROPS).toBeGreaterThanOrEqual(130); expect(FLARES).toBeGreaterThanOrEqual(48); expect(n).toContain(DROPS); expect(n).toContain(FLARES)
    const g = S.root.children.find((o) => (o as THREE.InstancedMesh).count === DROPS) as THREE.InstancedMesh; expect(g.geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(40)
    S.update(DT); expect(g.count).toBe(0)
  })
})
