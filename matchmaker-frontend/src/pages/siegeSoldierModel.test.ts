// Nexin Siege's soldier on his real skeleton: what a stick figure can't show (docs/art/nexin-siege.md checks 4 and 5).
// The model is private art, so this runs wherever it has been fetched and is skipped elsewhere.
// @ts-expect-error node only, as in favicon.test.ts
import { existsSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { COILS, type GunName, type SoldierClass } from './siegeArtGuns'
import { PALM, SHOT_S, SiegeSoldier, assembleSoldier, type SoldierArt } from './siegeSoldier'
import { bare } from './siegeBareGlb.fixture'
import { MOVE, TWIST_MAX, WHIP, walkStep, wrap } from './siegeSoldierMotion'

const BODY = 'public/art/siege/soldier.glb', GUN = 'public/models/siege/arms.glb', DT = 1 / 60
type Key = { x?: number; z?: number; aim: number; sprint?: boolean }
const S = Math.sin, C = Math.cos
const SCRIPTS: Record<string, (t: number) => Key> = {
  'stop from a sprint': (t) => (t < 1.2 ? { z: 1, aim: 0, sprint: true } : { aim: 0 }),
  'run while spinning': (t) => ({ x: 1, aim: t * 4 }),
  'strafe left and right': (t) => ({ x: Math.floor(t / 0.6) % 2 ? -1 : 1, aim: 0 }),
  'spin on the spot': (t) => ({ aim: t * 6 }),
  'flick behind': (t) => ({ aim: t < 0.3 ? 0 : 2.97 }),
  ...Object.fromEntries([0, 45, 90, 135, 180, 225, 270, 315].map((d) => [`run ${d} and stop`, (t: number): Key => (t < 1.6 ? { x: S((d * Math.PI) / 180), z: C((d * Math.PI) / 180), aim: 0 } : { aim: 0 })])),
}

const HEAVY = 'public/art/siege/heavy.glb'

describe.skipIf(!existsSync(BODY))('the real soldier', () => {
  let art: SoldierArt
  const ready = async () => (art ??= await (async () => { const [b, g] = await Promise.all([bare(BODY), bare(GUN)]); return assembleSoldier(b.scene, b.animations, g.scene, new THREE.Texture()) })())
  const play = (key: (t: number) => Key, secs: number, each: (s: SiegeSoldier, t: number, k: Key) => void) => {
    const s = new SiegeSoldier(art), p = { x: 0, z: 0, vx: 0, vz: 0 }
    s.reset(0, 0, key(0).aim)
    for (let i = 0; i < secs * 60; i++) { const k = key(i * DT); walkStep(p, DT, k.x ?? 0, k.z ?? 0, k.aim, k.sprint ? MOVE.sprint : undefined); s.update(DT, p.x, p.z, p.vx, p.vz, k.aim, { sprint: k.sprint }); s.root.updateMatrixWorld(true); each(s, i * DT, k) }
    return s
  }
  it('never drags a planted foot more than 5 cm', async () => {
    await ready()
    const v = new THREE.Vector3()
    for (const [name, key] of Object.entries(SCRIPTS)) {
      const from: (THREE.Vector3 | null)[] = [null, null]
      play(key, 3, (s, t) => { for (const f of [0, 1]) { if (!(f ? s.motion.right : s.motion.left).planted) { from[f] = null; continue } v.setFromMatrixPosition(s.bones[art.id[f ? 'RightToeBase' : 'LeftToeBase']].matrixWorld); from[f] ??= v.clone(); expect(Math.hypot(v.x - from[f]!.x, v.z - from[f]!.z), `${name}, foot ${f} at ${t.toFixed(2)}`).toBeLessThan(0.05) } })
    }
  })
  it('charges an energy gun with his palm on its lever, standing and running, and no planted foot slides', async () => {
    await ready()
    for (const gun of ['plasma-rifle', 'plasma-carbine', 'plasma'] as GunName[]) for (const vz of [0, MOVE.top]) {
      const s = new SiegeSoldier(art); s.setKit('infiltrator', gun); s.reset(0, 0, 0); const w = s.bones[art.id.weapon], l = s.bones[art.id.LeftHand], from: (THREE.Vector3 | null)[] = [null, null]; let z = 0
      for (let i = 0; i < (s.reloadS + 1) * 60; i++) {
        if (i === 30) s.reload()
        z += vz * DT; s.update(DT, 0, z, 0, vz, 0); s.root.updateMatrixWorld(true); const r = (i - 30) * DT / s.reloadS
        if (r > 0.3 && r < 0.75) expect(PALM.clone().applyMatrix4(l.matrixWorld).distanceTo(new THREE.Vector3(...COILS[gun]!.lever).applyMatrix4(w.matrixWorld)), `${gun} at ${r.toFixed(2)}`).toBeLessThan(0.08) // the lever comes back 5.5 cm
        if (i > 5) for (const f of [0, 1]) { if (!(f ? s.motion.right : s.motion.left).planted) { from[f] = null; continue } const v = new THREE.Vector3().setFromMatrixPosition(s.bones[art.id[f ? 'RightToeBase' : 'LeftToeBase']].matrixWorld); from[f] ??= v.clone(); expect(Math.hypot(v.x - from[f]!.x, v.z - from[f]!.z), `${gun} foot ${f}`).toBeLessThan(0.05) }
      }
    }
  })
  it('cuts with the same blow whatever he holds: ahead of him at 0.40 s, his left hand on the gun, no planted foot slides', async () => {
    const [b, h, g] = await Promise.all([bare(BODY), bare(HEAVY), bare(GUN)]), tex = new THREE.Texture(), all = assembleSoldier(b.scene, b.animations, g.scene, tex, { heavy: { body: h.scene, mask: tex } }), v = new THREE.Vector3()
    for (const [cls, gun, vz, busy] of [['rifleman', 'rifle', 0, ''], ['rifleman', 'rifle', MOVE.top, ''], ['rifleman', 'rifle', MOVE.sprint, 'sprint'], ['rifleman', 'battle', 0, 'reload'], ['infiltrator', 'plasma', 0, 'reload'], ['medic', 'smg', 0, 'heal'], ['heavy', 'hmg', 0, ''], ['heavy', 'launcher', 0, ''], ['heavy', 'plasma-cannon', 0, ''], ['heavy', 'plasma-cannon', 3, '']] as [SoldierClass, GunName, number, string][]) {
      const s = new SiegeSoldier(all), name = `${cls} ${gun} ${vz} ${busy}`, from: (THREE.Vector3 | null)[] = [null, null]; s.setKit(cls, gun); s.reset(0, 0, 0); let z = 0, far = 0, was = new THREE.Vector3()
      for (let i = 0; i < 110; i++) {
        if (i === 20 && busy === 'reload') s.reload()
        if (i === 40) s.stabs()
        z += vz * DT; s.update(DT, 0, z, 0, vz, 0, { sprint: busy === 'sprint', heal: busy === 'heal' ? 'injector' : null }); s.root.updateMatrixWorld(true); const t = (i - 40) * DT
        const hand = new THREE.Vector3().setFromMatrixPosition(s.bones[all.id.RightHand].matrixWorld).sub(v.set(0, 0, z)); if (i > 20) expect(hand.distanceTo(was), `${name}: his hand at ${t.toFixed(2)}`).toBeLessThan(0.34); was = hand
        if (i >= 40) expect(s.held, name).toBe(busy === 'heal' ? 'injector' : gun) // nothing he holds is put away
        if (Math.abs(t - 0.4) < 1e-6) { expect(Math.abs(Math.atan2(hand.x, hand.z)) * 57.3, `${name} at the hit`).toBeLessThan(18); expect(hand.z, name).toBeGreaterThan(0.45) }
        if (t > 0.13 && t < 0.58) far = Math.max(far, PALM.clone().applyMatrix4(s.bones[all.id.LeftHand].matrixWorld).distanceTo(new THREE.Line3(...([0, gun === 'launcher' ? -0.36 : 0].map((d) => all.arms[s.held]!.support.clone().add(v.set(0, 0, d)).applyMatrix4(s.bones[all.id.weapon].matrixWorld)) as [THREE.Vector3, THREE.Vector3])).closestPointToPoint(PALM.clone().applyMatrix4(s.bones[all.id.LeftHand].matrixWorld), true, new THREE.Vector3())))
        if (i > 5) for (const f of [0, 1]) { if (!(f ? s.motion.right : s.motion.left).planted) { from[f] = null; continue } const q = new THREE.Vector3().setFromMatrixPosition(s.bones[all.id[f ? 'RightToeBase' : 'LeftToeBase']].matrixWorld); from[f] ??= q.clone(); expect(Math.hypot(q.x - from[f]!.x, q.z - from[f]!.z), `${name} foot at ${t.toFixed(2)}`).toBeLessThan(0.05) }
      }
      expect(far, `${name}: left hand off the gun`).toBeLessThan(0.1); expect(s.armed).toBe(false)
    }
  }, 60000)
  it('takes his reload up again after the blow, where it would be by then', async () => {
    await ready(); const s = new SiegeSoldier(art); s.reset(0, 0, 0); let over = 0
    for (let i = 0; i < 240; i++) { if (i === 10) s.reload(); if (i === 40) s.stabs(); s.update(DT, 0, 0, 0, 0, 0); if (i > 20 && !over && s.ready) over = (i - 10) * DT }
    expect(over).toBeGreaterThan(s.reloadS); expect(over).toBeLessThan(s.reloadS + 0.35)
  })
  it('points the gun at once and never twists his spine past 100 degrees', async () => {
    await ready()
    for (const name of ['flick behind', 'spin on the spot', 'run while spinning']) { let over = 0, was: number | null = null; play(SCRIPTS[name], 2.5, (s, t, k) => {
      over = Math.abs(wrap(k.aim - s.motion.body)) > TWIST_MAX + 1e-6 ? over + 1 : 0
      expect(over, `${name}: frames in a row past the limit at ${t.toFixed(2)}`).toBeLessThanOrEqual(2) // the hips need three frames for a flick
      if (was !== null) expect(Math.abs(wrap(s.motion.body - was)), `${name}: hips jump at ${t.toFixed(2)}`).toBeLessThan(WHIP * DT + 0.3)
      was = s.motion.body
      if (s.ready && t > SHOT_S) expect(Math.abs(wrap(Math.atan2(s.barrel.x, s.barrel.z) - k.aim)) * 57.3, `${name} at ${t.toFixed(2)}`).toBeLessThan(10)
    }) }
    expect(TWIST_MAX * 57.3).toBeLessThan(100)
  })
  it('hands a batch the same bones his own mesh has', async () => {
    await ready()
    const s = play((t) => ({ x: 1, z: 0.4, aim: 0.7 + t }), 0.8, () => {}), out = new Float32Array(art.names.length * 12)
    s.root.updateMatrixWorld(true); const want = s.bones.map((b, i) => b.matrixWorld.clone().multiply(art.inverses[i]).elements), gun = s.bones[art.id.weapon].matrixWorld.clone()
    s.writeBones(out, 0)
    want.forEach((e, b) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) expect(out[b * 12 + r * 4 + c]).toBeCloseTo(e[c * 4 + r], 4) })
    gun.elements.forEach((v, i) => expect(s.gunAt.elements[i]).toBeCloseTo(v, 4))
  })
  it('wears one set of armour from the start, whatever he is told first', async () => {
    await ready()
    const s = new SiegeSoldier(art), k = art.kits.rifleman!.worn
    expect(s.near.geometry).toBe(k.near[0]); expect(s.far.geometry).toBe(k.far[0])
    s.setKit('rifleman'); expect(s.near.geometry).toBe(k.near[0])
    for (const a of [1, 2, 0] as const) { s.setKit('rifleman', 'rifle', a); expect(s.near.geometry).toBe(k.near[a]); expect(s.far.geometry).toBe(k.far[a]) }
    expect(k.near[0].index!.count).toBeLessThan(art.near.geometry.index!.count)
  })
  it('keeps the launcher clear of the heavy\'s head, and body, standing, running, sprinting, throwing, reloading, hit and firing', async () => {
    const [b, h, g] = await Promise.all([bare(BODY), bare(HEAVY), bare(GUN)]), tex = new THREE.Texture(), all = assembleSoldier(b.scene, b.animations, g.scene, tex, { heavy: { body: h.scene, mask: tex } })
    const s = new SiegeSoldier(all), head = all.id.Head; s.setKit('heavy', 'launcher')
    const geo = s.near.geometry, pos = geo.getAttribute('position'), si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight'), pts: number[] = [], trunk: [number, number][] = [], names = ['Spine', 'Spine1', 'Spine2', 'pack'].map((n) => all.id[n]), seen = new Set<number>()
    for (let i = 0; i < geo.index!.count; i++) { const v = geo.index!.getX(i); if (seen.has(v)) continue; seen.add(v); for (let c = 0; c < 4; c++) if (si.getComponent(v, c) === head && sw.getComponent(v, c) > 0.5) pts.push(v); let b = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(v, c) > sw.getComponent(v, b)) b = c; if (names.includes(si.getComponent(v, b))) trunk.push([v, si.getComponent(v, b)]) }
    expect(pts.length).toBeGreaterThan(50)
    // the tube on its own long axis with its rings, and the sight beside it (the gun's own metres: +x his left, +z ahead)
    const AY = 0.16, R = 0.088, p = new THREE.Vector3(), m = new THREE.Matrix4(), box = new THREE.Box3(new THREE.Vector3(0.07, 0.175, 0.04), new THREE.Vector3(0.13, 0.265, 0.2))
    const gaps: Record<string, number> = {}, bodies: Record<string, number> = {}
    for (const [name, v, dir] of [['stand', 0, 0], ['run', 4.8, 0], ['left', 4.8, 1.57], ['right', 4.8, -1.57], ['back', 3.6, 3.14], ['stop and turn', 0, 0], ['sprint', 6.5, 0]] as const) for (const act of ['', 'reload', 'fire', 'hit', 'throw']) {
      let gap = 9, body = 9, x = 0, z = 0; s.reset(0, 0, 0)
      for (let i = 0; i < 170; i++) {
        const aim = name === 'stop and turn' ? i * 0.03 : 0
        x += Math.sin(dir) * v * DT; z += Math.cos(dir) * v * DT
        if (i === 30) { if (act === 'reload') s.reload(); if (act === 'hit') s.hit(1, 0); if (act === 'throw') s.throws() } if (act === 'fire' && i > 30 && i % 40 === 0) s.shot()
        s.update(DT, x, z, Math.sin(dir) * v, Math.cos(dir) * v, aim, { firing: act === 'fire', sprint: name === 'sprint' }); if (i < 20) continue
        s.root.updateMatrixWorld(true); m.copy(s.gun.matrixWorld).invert()
        const hm = s.bones[head].matrixWorld.clone().multiply(all.inverses[head]).premultiply(m)
        for (const q of pts) { p.fromBufferAttribute(pos, q).applyMatrix4(hm); gap = Math.min(gap, Math.hypot(p.x, p.y - AY) - R, box.distanceToPoint(p) || -1) }
        if (i % 2 === 0) for (const q of trunk) { s.near.getVertexPosition(q[0], p).applyMatrix4(s.near.matrixWorld).applyMatrix4(m); if (p.z > -0.64 && p.z < 0.66) body = Math.min(body, Math.hypot(p.x, p.y - AY) - R) }
      }
      bodies[`${name} ${act}`] = Math.round(body * 1000) / 1000
      gaps[`${name} ${act}`] = Math.round(gap * 1000) / 1000
    }
    expect(trunk.length).toBeGreaterThan(500)
    for (const [k, v] of Object.entries(gaps)) expect(v, `head, ${k}`).toBeGreaterThan(0.005)
    for (const [k, v] of Object.entries(bodies)) expect(v, `body, ${k}`).toBeGreaterThan(0)
  }, 30000)
  it('goes with the knife that kills him within 0.1 s, whichever way he faces, and lies the way it went', async () => {
    await ready()
    for (let h = 0; h < 8; h++) {
      const aim = (h * Math.PI) / 4, s = new SiegeSoldier(art, true); s.reset(0, 0, aim); for (let i = 0; i < 20; i++) s.update(DT, 0, 0, 0, 0, aim)
      const head = () => { s.root.updateMatrixWorld(true); const e = s.bones[art.id.Head].matrixWorld.elements; return [e[12], e[13], e[14]] }, was = head()
      s.die(1, 0, true); for (let i = 0; i < 6; i++) s.update(DT, 0, 0, 0, 0, aim)
      expect(head()[0] - was[0], `heading ${h}`).toBeGreaterThan(0.25)
      for (let i = 0; i < 60; i++) s.update(DT, 0, 0, 0, 0, aim)
      const e = head(); expect(e[1]).toBeLessThan(0.5); expect(e[0], `heading ${h}`).toBeGreaterThan(0.2)
    }
  })
  it('lies flat and still a second after his death, in dull paint', async () => {
    await ready()
    for (const k of [1, -1]) {
      const s = new SiegeSoldier(art, true); s.reset(0, 0, 0); s.update(DT, 0, 0, 0, 0, 0); s.die(0, k)
      const high = () => { s.root.updateMatrixWorld(true); return s.bones.map((b) => b.matrixWorld.elements[13]) }
      for (let i = 0; i < 62; i++) s.update(DT, 0, 0, 0, 0, 0)
      const a = high(); for (let i = 0; i < 30; i++) s.update(DT, 0, 0, 0, 0, 0)
      high().forEach((y, i) => expect(Math.abs(y - a[i])).toBeLessThan(0.005))
      for (const n of ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot']) expect(a[art.id[n]], n).toBeLessThan(0.25)
      expect(Math.max(...a)).toBeLessThan(0.55)
      expect(s.near.material).toBe(art.fallen.enemy[art.fallen.enemy.length - 1])
      s.reset(0, 0, 0); expect(s.near.material).toBe(art.enemy)
    }
  })
})
