import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CAN_S, CLOUDS, LUMPS, RAGS_S, SMOKE_H, SiegeSmoke } from './siegeArtSmoke'
import { FALL_S, FRONT_S, PULSES, SiegePulses } from './siegeArtPulse'
import { CHUNKS, SiegeDebris } from './siegeArtDebris'
import { BLASTS, DUST_S, SiegeBlasts, SiegeFlyers } from './siegeArtBlasts'
import { SHOVES } from './siegeKitShimmer'
import { CLOUD, NADE_S, NADE_ACTIONS, WALL_Z, cloudR, thrownAt } from './siegeArtScript'

const DT = 1 / 60
const drawn = (s: SiegeSmoke) => ((s.root.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount
const run = (s: SiegeSmoke, t: number, f?: (t: number) => void) => { for (let i = 0; i < Math.round(t / DT); i++) { f?.(i * DT); s.update(DT) } }

describe('the cloud of a smoke grenade', () => {
  it('is one draw call however many there are, and only the newest four boil', () => {
    const s = new SiegeSmoke(); expect(s.root.children.length).toBe(1)
    for (let i = 0; i < 6; i++) s.set(`c${i}`, { x: i * 3, z: 0, r: 3.5, age: 2, left: 8 }); s.update(DT)
    expect(drawn(s)).toBe(6 + 4 * LUMPS); expect(drawn(s)).toBeLessThanOrEqual(CLOUDS + 100)
    s.low = true; s.update(DT); expect(drawn(s)).toBeLessThan(6 + 4 * (LUMPS / 2 + 2))
    for (let i = 6; i < 14; i++) s.set(`c${i}`, { x: i * 3, z: 0, r: 3.5, age: 2, left: 8 }); s.update(DT); expect(s.count).toBe(CLOUDS)
  })
  it('stops at walls: what hides is what the game says', () => {
    const s = new SiegeSmoke(); s.set('a', { x: 0, z: 0, r: 3.5, age: 2, left: 8 }, (dx, _dz, max) => (dx > 0.01 ? Math.min(max, 1 / dx) : max)); s.update(DT)
    expect(s.hides(-2.5, 0)).toBe(true); expect(s.hides(0.8, 0)).toBe(true); expect(s.hides(1.3, 0)).toBe(false); expect(s.hides(0, 3.9)).toBe(false); expect(SMOKE_H).toBeGreaterThan(1.8)
  })
  it('hides nothing from the moment it ends, is gone a second later and leaves its can for five', () => {
    const s = new SiegeSmoke(), cans = () => { let n = 0; s.eachCan(() => n++); return n }
    run(s, 1, (t) => s.set('a', { x: 0, z: 0, r: cloudR(t), age: t, left: 1 - t })); expect(s.hides(0, 0)).toBe(true); expect(cans()).toBe(1)
    s.end('a'); expect(s.hides(0, 0)).toBe(false); s.update(DT); expect(s.count).toBe(1); run(s, RAGS_S + 0.1); expect(s.count).toBe(0); expect(drawn(s)).toBe(0); expect(cans()).toBe(1); run(s, CAN_S); expect(cans()).toBe(0)
    run(s, 1, (t) => s.set('b', { x: 0, z: 0, r: 1, age: t, left: 1 - t })); run(s, 0.2); expect(s.hides(0, 0)).toBe(false); run(s, RAGS_S); expect(s.count).toBe(0) // not told of any more: over
  })
  it('hides as much as before when a pulse shoves it', () => {
    const s = new SiegeSmoke(); s.set('a', { x: 0, z: 0, r: 3.5, age: 2, left: 8 }); s.update(DT); const places = Array.from({ length: 40 }, (_, i) => [Math.cos(i) * i * 0.1, Math.sin(i) * i * 0.1]), was = places.map(([x, z]) => s.hides(x, z))
    s.push(3, 0, 3); run(s, 0.1, () => s.set('a', { x: 0, z: 0, r: 3.5, age: 2, left: 8 })); expect(places.map(([x, z]) => s.hides(x, z))).toEqual(was)
  })
})

describe('the pulse', () => {
  it('is out at its reach in 0.12 s, hangs as long as it works and is gone 0.2 s later', () => {
    expect(SiegePulses.front(FRONT_S, 3)).toBe(3); expect(SiegePulses.front(FRONT_S / 2, 3)).toBeGreaterThan(1.8)
    const p = new SiegePulses(), on = () => p.root.children[0].visible; expect(p.root.children.length).toBe(1)
    for (let i = 0; i < PULSES + 3; i++) p.pulse(i, 0, 3, 0.2); for (let i = 0; i < 12; i++) p.update(DT); expect(on()).toBe(true)
    for (let i = 0; i < Math.ceil(FALL_S / DT) + 2; i++) p.update(DT); expect(on()).toBe(false); expect(SHOVES).toBe(4); p.dispose()
  })
})

describe('what flies', () => {
  it('goes up 1 to 1.5 m, comes down inside the blast and is gone within a second and a half', () => {
    const d = new SiegeDebris(), m = d.root.children[0] as THREE.InstancedMesh, a = new THREE.Matrix4(); let top = 0, far = 0; d.burst(0, 0, 3, false, (dx, _z, max) => (dx > 0 ? Math.min(max, 1 / dx) : max))
    for (let i = 0; i < 90; i++) { d.update(DT); for (let k = 0; k < m.count; k++) { m.getMatrixAt(k, a); top = Math.max(top, a.elements[13]); far = Math.max(far, Math.hypot(a.elements[12], a.elements[14])); expect(a.elements[12]).toBeLessThan(1.2) } }
    expect(top).toBeGreaterThan(1); expect(top).toBeLessThan(1.6); expect(far).toBeLessThan(3); expect(d.count).toBe(0); for (let i = 0; i < 40; i++) d.burst(i, 0, 3, true); d.update(DT); expect(d.count).toBeLessThanOrEqual(CHUNKS)
  })
  it('plates that come off lie a while and go', () => { const d = new SiegeDebris(); d.drop(0, 1, 0, 1, 0); for (let i = 0; i < 60; i++) d.update(DT); expect(d.count).toBe(4); for (let i = 0; i < 100; i++) d.update(DT); expect(d.count).toBe(0) })
  it('a blast stays until its dust has lain down, and no longer', () => {
    const b = new SiegeBlasts(), fan = b.root.children[0]; for (let i = 0; i < BLASTS + 2; i++) b.blast(i, 0, 3, undefined, 0.09, i % 2 ? 'steel' : 'earth'); let t = 0; do { b.update(DT); t += DT } while (fan.visible && t < 3); expect(t).toBeGreaterThan(DUST_S); expect(t).toBeLessThan(DUST_S + 0.2)
  })
  it('a grenade tells of its bounce once, and hops and spins when a pulse flings it', () => {
    const f = new SiegeFlyers(new SiegeBlasts()), m = new THREE.Matrix4(); let n = 0; f.onBounce = () => n++
    for (let i = 0; i < 60; i++) { f.grenade('g', i < 30 ? i * 0.1 : 6 - i * 0.1, 0.5, 0, m, 'grenade-smoke'); f.update(DT) }
    expect(n).toBe(1); f.flung(0.1, 0); let top = 0; for (let i = 0; i < 25; i++) { f.grenade('g', 0.1, 0.5, 0, m, 'grenade-smoke'); f.update(DT); top = Math.max(top, m.elements[13]) } expect(top).toBeGreaterThan(1)
  })
  it('the Menagerie throws off the wall and never through it', () => {
    for (const can of [false, true]) for (let t = 0; t < 3; t += 0.02) { const p = thrownAt(t, can); expect(p.z).toBeGreaterThan(WALL_Z); expect(p.y).toBeGreaterThanOrEqual(0) }
    expect(cloudR(5)).toBe(CLOUD.r); for (const a of NADE_ACTIONS) expect(NADE_S[a]).toBeGreaterThan(2)
  })
})
