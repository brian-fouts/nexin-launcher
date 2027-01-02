// The armoured car (docs/art/nexin-siege.md "Vehicles"): built part by part, every stage its own outline, paint only from who
// sits in it, a body that reacts to how it drives, dust on earth only, and nothing that grows while it runs.
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { bare } from './siegeBareGlb.fixture'
import { CAR_L, CAR_PARTS, CAR_STEPS, CAR_W, CARS, DUST, LEAN, STEER, SiegeCars, assembleCar, bump, carStage, type CarArt, type CarView } from './siegeArtCar'
import { CAR_ACTIONS, CAR_MOVE, CAR_S, LAP, carAt, carStep, lapKeys } from './siegeArtScript'
import { WRECK_S } from './siegeKitBuilt'

const DT = 1 / 60
let art: CarArt
beforeAll(async () => { art = assembleCar((await bare('public/models/siege/car.glb')).scene) })
const at = (o: Partial<CarView> = {}): CarView => ({ x: 0, y: 0, a: 0, ...o })
function make(steel = false) {
  const puffs: number[][] = [], s = new SiegeCars(art, { puff: (...a) => { puffs.push(a as number[]) } }); s.steel = () => steel
  const run = (t: number) => { for (let i = 0; i < t / DT; i++) s.update(DT) }, names = Object.keys(art.parts), m = new THREE.Matrix4(), c = new THREE.Color(), p = new THREE.Vector3()
  const parts = () => Array.from({ length: s.drawn }, (_, i) => { s.root.getMatrixAt(i, m); s.root.getColorAt(i, c); return { name: names[s.root.getGeometryIdAt(i)], m: m.clone(), team: Math.round(c.r), burnt: c.g, dull: c.b % 2 } })
  const box = (skip: string[] = []) => { const b = new THREE.Box3(); for (const q of parts()) { if (skip.includes(q.name)) continue; const a = art.parts[q.name as keyof CarArt['parts']].getAttribute('position'); for (let i = 0; i < a.count; i++) b.expandByPoint(p.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(q.m)) } return b }
  const tilt = () => { const e = new THREE.Euler().setFromRotationMatrix(parts().find((q) => q.name === 'deck')!.m, 'YXZ'); return { pitch: e.x, roll: e.z } }
  /** drives for `t` seconds with these keys */
  const drive = (c: { x: number; y: number; a: number; v: number }, t: number, gas: number, steer = 0, each?: () => void) => { for (let i = 0; i < t / DT; i++) { carStep(c, DT, gas, steer); s.set('c', at({ x: c.x, y: c.y, a: c.a, crew: 'own' })); s.update(DT); each?.() } }
  return { s, run, parts, box, tilt, drive, puffs }
}
const car = () => ({ x: 0, y: 0, a: 0, v: 0 })

describe('the armoured car', () => {
  it('is as big as the game says, its hull under 1.45 m so whoever is behind it shows, and light enough', () => {
    const { s, run, box } = make(true); s.set('c', at()); run(0.1)
    const b = box(['gun', 'shield', 'mount']), w = b.max.x - b.min.x, d = b.max.z - b.min.z
    expect(w).toBeGreaterThan(CAR_L - 0.15); expect(w).toBeLessThan(CAR_L + 0.2); expect(d).toBeGreaterThan(CAR_W - 0.15); expect(d).toBeLessThan(CAR_W + 0.12)
    expect(box(['gun', 'shield', 'shield-dent', 'mount', 'roof']).max.y).toBeLessThan(1.45); expect(box().max.y).toBeLessThan(2.15); expect(b.min.y).toBeGreaterThan(-0.05)
    const tris = (n: string) => art.parts[n as keyof CarArt['parts']].index!.count / 3
    expect(['side-l', 'side-r', 'skirt-l', 'skirt-r', 'hood', 'roof', 'lid', 'deck', 'ring', 'mount', 'gun', 'shield', ...Array(4).fill('wheel'), ...Array(2).fill('slat')].reduce((n, k) => n + tris(k), 0)).toBeLessThan(2900)
  })
  it('casts a plain shadow when it is whole, and its real one while it is built or wrecked', () => {
    const { s, run } = make(true); s.set('c', at()); run(0.1); expect(s.root.castShadow).toBe(false); expect(s.shade.visible && s.shade.count).toBe(1)
    s.set('d', at({ x: 8, done: 0.4 })); run(0.1); expect(s.root.castShadow).toBe(true); expect(s.shade.visible).toBe(false)
  })
  it('changes its outline at every stage, and has no paint until somebody sits in it', () => {
    const seen = new Set<string>()
    for (const done of [0.2, 0.45, 0.78, 0.97, 1]) { const { s, run, parts } = make(true); s.set('c', at({ done })); run(0.05); expect(parts().every((p) => p.team === 0 || (p.name === 'slat' && done === 1))).toBe(true); seen.add(`${carStage(done)} ${parts().filter((p) => p.name !== 'jack').map((p) => p.name).sort().join()}`) }
    expect(seen.size).toBe(5)
    expect(new Set([0, 0.25, 0.5, 0.82, 1].map(carStage)).size).toBe(5)
  })
  it('is paid for and built a part at a time: each comes up through the floor when it is paid, and is lifted to its place', () => {
    const { s, run, parts } = make(true); s.bays = [[0, 0]]; s.set('c', at({ done: 0.02, paid: 0 })); run(0.1)
    const count = () => parts().filter((p) => !['jack', 'trolley', 'boom', 'head', 'wire', 'hook'].includes(p.name)).length, mine = () => parts().find((p) => p.name === 'side-l')
    expect(count()).toBe(1); s.set('c', at({ done: 0.1, paid: 0.15 })); run(0.1); expect(count()).toBe(2); run(1.5)
    const lies = mine()!.m.clone(); s.set('c', at({ done: 0.26, paid: 0.15 })); let far = 0, was = lies.clone(), jump = 0
    for (let i = 0; i < 100; i++) { s.update(DT); const m = mine()!.m, d = (k: THREE.Matrix4) => Math.hypot(m.elements[12] - k.elements[12], m.elements[13] - k.elements[13], m.elements[14] - k.elements[14]); far = d(lies); jump = Math.max(jump, d(was)); was = m.clone() }
    expect(far).toBeGreaterThan(0.5); expect(jump).toBeLessThan(0.25) // it is carried, it never jumps
    expect(parts().filter((p) => p.name === 'hook').length).toBe(1)
    for (const q of CAR_STEPS) expect(q.pay, q.n).toBeLessThanOrEqual(q.at + 0.035)
  })
  it('comes into view as it is: nothing flies into place, nothing turns over', () => {
    const { s, run, parts } = make(true); s.set('c', at({ crew: 'enemy', done: 1 })); run(DT); const a = parts(); run(1); const b = parts()
    expect(b.length).toBe(a.length); a.forEach((p, i) => { expect(p.name).toBe(b[i].name); if (p.name !== 'wheel') expect(Math.abs(p.m.elements[13] - b[i].m.elements[13]), p.name).toBeLessThan(0.03) })
  })
  it('shows whose people are in it, and turns bare again when it is empty: a stolen car never keeps the old colour', () => {
    const { s, run, parts } = make(true), face = () => { const p = parts().filter((q) => q.name === 'slat'); return p.map((q) => (q.m.elements[5] > 0 ? q.team : 0)) }
    s.set('c', at({ crew: 'own' })); run(0.5); expect(face()).toEqual([1, 1])
    s.set('c', at({ crew: null })); run(0.5); expect(face()).toEqual([0, 0])
    s.set('c', at({ crew: 'enemy' })); run(0.5); expect(face()).toEqual([2, 2])
    s.set('c', at({ crew: 'own' })); run(0.6); expect(face()).toEqual([1, 1])
  })
  it('squats as it pulls away, dives as it brakes, leans out of a bend and swings back: never a stiff body', () => {
    const { tilt, drive } = make(true), c = car(); let back = 0, dive = 0, lean = 0, swing = 0
    drive(c, 0.8, 1, 0, () => { back = Math.min(back, tilt().pitch) }); drive(c, 1, 1)
    drive(c, 0.5, -0.01, 0, () => { dive = Math.max(dive, tilt().pitch) })
    expect(back).toBeLessThan(-0.05); expect(dive).toBeGreaterThan(0.08)
    drive(c, 0.6, 0, 0, () => { swing = Math.min(swing, tilt().pitch) }); expect(swing).toBeLessThan(-0.015)
    drive(c, 2, 1); drive(c, 1, 1, 1, () => { lean = Math.max(lean, Math.abs(tilt().roll)) }); expect(lean).toBeGreaterThan(0.06)
    expect(Math.max(-back, dive, lean)).toBeLessThanOrEqual(LEAN + 1e-3)
  })
  it('rides over the ground wheel by wheel on earth, and smoothly on steel', () => {
    const shake = (steel: boolean) => { const { drive, parts } = make(steel), c = car(); drive(c, 2, 1); const ys: number[] = []; drive(c, 1.5, 1, 0, () => { const w = parts().filter((p) => p.name === 'wheel').map((p) => p.m.elements[13]); ys.push(Math.max(...w) - Math.min(...w)) }); return Math.max(...ys) }
    expect(shake(false)).toBeGreaterThan(0.03); expect(shake(true)).toBeLessThan(0.012)
    for (let x = 0; x < 40; x += 0.3) expect(Math.abs(bump(x, x * 0.7, false))).toBeLessThan(0.056)
  })
  it('rolls its wheels as far as it goes, and steers the front pair into the bend, and keeps them so when it backs up with the same wheel', () => {
    const { s, drive, parts } = make(true), c = car(), axle = (i: number) => { const w = parts().filter((p) => p.name === 'wheel')[i], v = new THREE.Vector3(1, 0, 0).transformDirection(w.m); return Math.atan2(v.z, v.x) }
    drive(c, 1.5, 1, 0.6); const d = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), on = d(axle(0), axle(2)); expect(Math.abs(on)).toBeGreaterThan(0.05); expect(Math.abs(on)).toBeLessThan(STEER + 0.01)
    drive(c, 2.5, -1, 0.6); expect(Math.sign(d(axle(0), axle(2)))).toBe(Math.sign(on)); expect(s.going('c')!.speed).toBeLessThan(-3)
  })
  it('throws up dust on earth, more when it brakes hard, and none on steel or standing still', () => {
    const dust = (steel: boolean, f: (m: ReturnType<typeof make>) => void) => { const m = make(steel); f(m); return m.puffs.filter((p) => p[4] >= DUST) }
    const fast = dust(false, (m) => m.drive(car(), 2, 1)); expect(fast.length).toBeGreaterThan(15); expect(fast.length).toBeLessThan(60)
    expect(dust(true, (m) => m.drive(car(), 2, 1)).length).toBe(0); expect(dust(false, (m) => { m.s.set('c', at({ crew: 'own' })); m.run(2) }).length).toBe(0)
  })
  it('points its gun by itself and fires from the muzzle', () => {
    const { s, run } = make(true); s.set('c', at({ gun: 0 })); run(0.2); s.set('c', at({ gun: Math.PI / 2 })); run(DT); const m = s.fired('c')!
    expect(m.dz).toBeCloseTo(1); expect(m.z).toBeCloseTo(1.56, 1); expect(m.x).toBeCloseTo(-0.25, 1); expect(m.y).toBeGreaterThan(1.5)
  })
  it('seats both of them on the swaying body, the gunner facing with his gun, and lets them out beside it', () => {
    const { s, run } = make(true), o = { at: new THREE.Vector3(), yaw: 0, lean: new THREE.Quaternion(), beside: [0, 0, 0] as readonly [number, number, number] }
    s.set('c', at({ a: 0, gun: 1.2 })); run(1); expect(s.seat('c', 'gun', o)).toBe(true); expect(o.yaw).toBeCloseTo(Math.PI / 2 - 1.2, 1); expect(o.at.y).toBeGreaterThan(0.2)
    expect(Math.abs(o.beside[2])).toBeGreaterThan(CAR_W / 2 + 0.3); expect(s.seat('c', 'drive', o)).toBe(true); expect(o.at.x).toBeGreaterThan(0.5); expect(s.seat('nobody', 'drive', o)).toBe(false)
    s.wreck('c'); expect(s.seat('c', 'gun', o)).toBe(true) // whoever sat in it is still thrown out
  })
  it('shows its damage: dents, a plate missing with smoke, fire, a dark wreck that goes', () => {
    const { s, run, parts, puffs } = make(true); let flames = 0; s.flame = () => { flames++ }
    s.set('c', at({ health: 0.5 })); run(0.3); expect(parts().some((p) => p.name === 'hood-dent')).toBe(true); expect(puffs.length + flames).toBe(0)
    s.set('c', at({ health: 0.3 })); run(0.5); expect(parts().some((p) => /^(skirt-r|hood)/.test(p.name))).toBe(false); expect(parts().some((p) => p.name === 'frame')).toBe(true); expect(puffs.length).toBeGreaterThan(2); expect(flames).toBe(0)
    s.set('c', at({ health: 0.1 })); run(0.3); expect(flames).toBeGreaterThan(10)
    s.wreck('c'); run(1); expect(parts().every((p) => p.dull > 0.9)).toBe(true); expect(s.has('c')).toBe(false); run(WRECK_S); expect(s.drawn).toBe(0)
  })
  it('never needs more parts than there are, with every car on the map half built', () => {
    const { s, run } = make(true); s.bays = [[0, 0], [40, 0]]
    for (let i = 0; i < CARS + 3; i++) s.set(`c${i}`, at({ x: i * 20, done: 0.63 })); run(0.3); expect(s.drawn).toBeLessThan(CAR_PARTS); expect(s.count).toBe(CARS)
  })
  it('has an entry that builds it, drives it round its lap and keeps it on the floor there is', () => {
    const c = { x: -6, y: 0, a: 0.35, v: 0 }; let n = 1, laps = 0, top = 0
    for (let i = 0; i < 60 / DT; i++) { const k = lapKeys(c, n); if (k.next < n) laps++; n = k.next; carStep(c, DT, k.gas, k.steer); top = Math.max(top, c.v); expect(Math.hypot(c.x, c.y)).toBeLessThan(26) }
    expect(laps).toBeGreaterThan(3); expect(top).toBeGreaterThan(CAR_MOVE.top * 0.8); expect(LAP.some(([x]) => x < 0) && LAP.some(([x]) => x > 0)).toBe(true)
    for (const a of CAR_ACTIONS) expect(carAt(a, CAR_S[a] - 0.05).dead, a).toBe(false)
    expect(carAt('build', 0).done).toBe(0); expect(carAt('build', CAR_S.build).done).toBe(1); expect(carAt('steal', 2).crew).toBe('own'); expect(carAt('steal', 5).crew).toBe('enemy')
  })
})
