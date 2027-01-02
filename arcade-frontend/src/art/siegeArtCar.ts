// Nexin Siege: the armoured car (docs/art/nexin-siege.md "Vehicles"), from rigid parts (ours, /models/siege/car.glb) that
// this moves. The game says where it stands, which way it and its gun point, how far it is built and paid for, how whole it
// is and who sits in it; everything else follows from how it moves: the body leans back, dives, rolls and rides over
// bumps on springs, each wheel turns, steers and climbs by itself. One draw call for all (and one for the shadows).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BROKEN, GO_S, WRECK_S, damageOf, paint } from './siegeKitBuilt'
import { smooth, wrap } from './siegeSoldierMotion'

export type CarSeat = 'drive' | 'gun'
/** x east, y south, metres; a: the way its nose points; gun: the way its gun points (ahead, unless told). crew: whose people
 *  sit in it, null when it is empty. done: how far it is built; paid: how much of its price is in (its parts lie ready). health: 0 to 1 */
export interface CarView { x: number; y: number; a: number; gun?: number; crew?: 'own' | 'enemy' | null; done?: number; paid?: number; health?: number }
/** m: what the game knocks against */
export const CAR_L = 4.6, CAR_W = 2.2
/** m over the floor: the middle of its gun's barrel; m from the ring's middle to the muzzle; the ring's middle behind the car's */
export const CAR_GUN_Y = 1.64, CAR_MUZZLE = 1.56, CAR_RING = 0.25
/** cars and parts on screen at most */
export const CARS = 8, CAR_PARTS = 240
/** under this part of its health there is fire on its engine */
export const BURNING = 0.2
/** how big the flames on its engine are; when it blows up: how high over the floor part of the blast is, so the hull doesn't hide it, and how wide */
export const FLAME = 2.3, HULL_TOP = 1.5, OVER_HULL = 0.68
/** rad: as far as the body ever leans, and the front wheels turn */
export const LEAN = 0.13, STEER = 0.55
/** s: the crane takes a part from the floor to its place; the plates on its roof turn over */
const LIFT_S = 1.15, FLIP_S = 0.36, RISE_S = 0.9
const WHEEL_R = 0.42, TRACK = 0.93, AXLE = 1.42, HALF = Math.PI / 2
export const CAR_PART_NAMES = ['frame', 'side-l', 'side-r', 'skirt-l', 'skirt-r', 'skirt-l-dent', 'skirt-r-dent', 'hood', 'hood-dent', 'roof', 'lid', 'deck', 'ring', 'wheel', 'slat', 'mount', 'gun', 'shield', 'shield-dent', 'jack', 'trolley', 'boom', 'head', 'wire', 'hook'] as const
export type CarPart = (typeof CAR_PART_NAMES)[number]
export type CarArt = { parts: Record<CarPart, THREE.BufferGeometry>; base: THREE.MeshStandardMaterial }

/** Every part that is put on, in order. at: how far the car is built when the crane fetches it; pay: how much is paid when it
 *  comes up through the floor; c: its own middle; home: that middle on the car; lies: that middle while it waits beside it,
 *  and how it lies (turned about x, y, z). Metres, x to the car's left, z ahead. */
type Step = { n: CarPart; at: number; pay: number; c: V3; home: V3; lies: V3; turn: V3; side?: 1 | -1 }
type V3 = readonly [number, number, number]
const whole = (n: CarPart, at: number, pay: number, c: V3, lies: V3, turn: V3): Step => ({ n, at, pay, c, home: c, lies, turn })
const wheel = (x: 1 | -1, z: 1 | -1, at: number, pay: number, lies: V3): Step => ({ n: 'wheel', at, pay, c: [0, 0, 0], home: [x * TRACK, WHEEL_R, z * AXLE], lies, turn: [0, 0, HALF], side: x })
export const CAR_STEPS: readonly Step[] = [
  whole('side-l', 0.25, 0.14, [0.78, 0.86, 0], [-1.68, 0.12, 0], [0, 0, HALF]), whole('side-r', 0.33, 0.2, [-0.78, 0.86, 0], [-1.68, 0.36, 0], [0, 0, HALF]),
  whole('deck', 0.41, 0.28, [0, 0.95, -1.55], [1.05, 0.45, -3.05], [0, HALF, 0]),
  wheel(1, 1, 0.5, 0.36, [-0.6, 0.48, -2.95]), wheel(-1, 1, 0.54, 0.42, [-1.55, 0.48, -2.95]), wheel(1, -1, 0.58, 0.48, [-0.6, 0.17, -2.95]), wheel(-1, -1, 0.62, 0.54, [-1.55, 0.17, -2.95]),
  whole('hood', 0.66, 0.6, [0, 0.95, 1.8], [-1.25, 0.24, 2.95], [0.48, 0, 0]), whole('roof', 0.71, 0.66, [0, 1.3, 0.78], [0.45, 0.08, 2.95], [0, 0, 0]),
  whole('skirt-l', 0.75, 0.7, [0.9, 0.8, 0], [-1.68, 0.16, 0.85], [0, 0, HALF]), whole('skirt-r', 0.785, 0.74, [-0.9, 0.8, 0], [-1.68, 0.16, -0.85], [0, 0, HALF]),
  whole('ring', 0.82, 0.8, [0, 1.3, -0.25], [0.45, 0.2, 2.95], [0, 0, 0]),
  { n: 'mount', at: 0.86, pay: 0.86, c: [0, 0, 0], home: [0, 1.37, -CAR_RING], lies: [1.72, 0, 2.6], turn: [0, 0, 0] },
  { n: 'gun', at: 0.895, pay: 0.9, c: [0, 0, 0.7], home: [0, CAR_GUN_Y, 0.7 - CAR_RING], lies: [1.72, 0.27, 3.3], turn: [0, 0, 0] },
  { n: 'shield', at: 0.93, pay: 0.95, c: [0, 0.2, 0.7], home: [0, CAR_GUN_Y + 0.2, 0.7 - CAR_RING], lies: [1.15, 0.06, 2.95], turn: [HALF, 0, 0] },
]
/** Which outline it has: 0 axles and frame, 1 open hull, 2 wheels and plates, 3 ring and gun, 4 ready. */
export const carStage = (done: number): 0 | 1 | 2 | 3 | 4 => (done >= 1 ? 4 : done >= 0.82 ? 3 : done >= 0.5 ? 2 : done >= 0.25 ? 1 : 0)

export function assembleCar(scene: THREE.Object3D): CarArt {
  const parts = {} as CarArt['parts']; let base: THREE.MeshStandardMaterial | null = null
  for (const n of CAR_PART_NAMES) {
    const m = scene.getObjectByName(n) as THREE.Mesh | undefined
    if (!m) throw new Error(`car.glb has no ${n}`)
    const g = new THREE.BufferGeometry(); g.index = m.geometry.index
    for (const k of ['position', 'normal', 'uv', 'uv1']) g.setAttribute(k, m.geometry.getAttribute(k))
    parts[n] = g; base ??= m.material as THREE.MeshStandardMaterial
  }
  return { parts, base: base! }
}
let cache: Promise<CarArt> | null = null
export function loadCar(): Promise<CarArt> { return (cache ??= new GLTFLoader().loadAsync('/models/siege/car.glb').then((g) => assembleCar(g.scene)).catch((e) => { cache = null; throw e })) }

/** how rough the ground is under a wheel, metres up: nothing on steel but a hair at its seams */
export function bump(x: number, z: number, steel: boolean): number {
  const n = Math.sin(x * 1.9 + 1.7 * Math.sin(z * 0.9)) * Math.sin(z * 2.1 + 1.3 * Math.sin(x * 1.1)) * 0.6 + Math.sin(x * 4.3 - z * 3.7) * 0.4
  return n * (steel ? 0.004 : 0.05)
}
/** one spring: where it is and how fast it goes */
class Spring {
  x = 0; v = 0
  step(dt: number, to: number, hz: number, damp: number): void { const w = hz * 2 * Math.PI, n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (to - this.x) - 2 * damp * w * this.v) * h; this.x += this.v * h } }
  set(x = 0): void { this.x = x; this.v = 0 }
}
class Car {
  on = false; id = ''; x = 0; z = 0; yaw = 0; gun = 0; gunAt = 0; crew: 'own' | 'enemy' | null = null; done = 1; paid = 1; health = 1
  fresh = true; seen = false; dead = -1; fireT = 9; smoke = 0; seed = 0; puffs = 0; way = 0; roar = 0
  px = 0; pz = 0; pyaw = 0; vx = 0; vz = 0; speed = 0; spin = 0; push = 0; slip = 0; steer = 0
  readonly pitch = new Spring(); readonly roll = new Spring(); readonly lift = new Spring()
  readonly wheels = [0, 1, 2, 3].map(() => ({ y: 0, turn: 0 }))
  /** seconds each part is out of the floor, and on its way to its place */
  readonly out = CAR_STEPS.map(() => 9); readonly going = CAR_STEPS.map(() => 9)
  flip = 0; team: 1 | 2 = 1; open = 1; crane = 0; readonly body = new THREE.Matrix4(); readonly ground = new THREE.Matrix4()
}
type Fx = { puff(x: number, y: number, z: number, size: number, grey?: number, alpha?: number, life?: number, over?: boolean): void }
/** given to puff() in place of a grey: dust the colour of the ground */
export const DUST = 1.3

/** A finished car's shadow is cast by a plain hull of a few boxes: nobody sees the difference, and it costs a tenth. */
function shade(): THREE.InstancedMesh {
  const at: number[] = []
  for (const [w, h, l, x, y, z] of [[1.5, 0.75, 3.7, 0, 0.9, -0.42], [1.5, 0.4, 1, 0, 0.72, 1.78], [0.3, 0.56, 1.5, 0.9, 0.8, 0], [0.3, 0.56, 1.5, -0.9, 0.8, 0], ...[1, -1].flatMap((a) => [1, -1].map((b) => [0.3, 0.8, 0.72, a * TRACK, 0.42, b * AXLE]))]) { const b = new THREE.BoxGeometry(w, h, l).translate(x, y, z).toNonIndexed(); at.push(...(b.getAttribute('position').array as Float32Array)) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), CARS); m.castShadow = true; m.frustumCulled = false; m.count = 0
  return m
}

export class SiegeCars {
  readonly root: THREE.BatchedMesh
  readonly shade = shade()
  /** for the checks: parts drawn in the last frame */
  drawn = 0
  /** cars in view */
  count = 0
  /** is the floor steel here (dust and bumps are for earth) */
  steel: (x: number, z: number) => boolean = () => false
  /** flames at a place, this frame only */
  flame: ((x: number, y: number, z: number) => void) | null = null
  /** the middles of the workshops' bays, x and z: a crane waits by each */
  bays: readonly (readonly number[])[] = []
  private shape = {} as Record<CarPart, number>; private copy: { shape: number; on: boolean }[] = []
  private cars: Car[] = []; private byId = new Map<string, Car>(); private busy = new Set<readonly number[]>()
  private cx = 0; private cz = 0; private hw = 1e9; private hh = 1e9; private seed = 11; private n = 0; private t = 0
  private m1 = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private m3 = new THREE.Matrix4(); private tint = new THREE.Color(); private c2 = new THREE.Color()
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private w = new THREE.Vector3(); private hook = new THREE.Vector3()
  private at = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }

  constructor(art: CarArt, private fx: Fx) {
    const g = CAR_PART_NAMES.map((n) => art.parts[n]), sum = (f: (g: THREE.BufferGeometry) => number) => g.reduce((n, k) => n + f(k), 0)
    this.root = new THREE.BatchedMesh(CAR_PARTS, sum((k) => k.getAttribute('position').count), sum((k) => k.index!.count), paint(art.base))
    this.root.perObjectFrustumCulled = this.root.sortObjects = false; this.root.frustumCulled = false; this.root.castShadow = this.root.receiveShadow = true; this.root.add(this.shade)
    CAR_PART_NAMES.forEach((n, i) => { this.shape[n] = this.root.addGeometry(g[i]) })
    for (let i = 0; i < CAR_PARTS; i++) { this.root.addInstance(this.shape.frame); this.root.setColorAt(i, this.tint.setRGB(0, 0, 0)); this.root.setVisibleAt(i, false); this.copy.push({ shape: this.shape.frame, on: false }) }
    for (let i = 0; i < CARS; i++) this.cars.push(new Car())
  }

  /** one car, every frame it may be seen */
  set(id: string, o: CarView): void {
    let t = this.byId.get(id)
    if (!t) { const f = this.cars.find((k) => !k.on); if (!f) return; t = f; t.on = t.fresh = true; t.id = id; t.dead = -1; t.fireT = 9; t.smoke = t.roar = t.way = t.crane = 0; t.seed = this.r(); this.byId.set(id, t) }
    const was = t.crew
    t.x = o.x; t.z = o.y; t.yaw = HALF - o.a; t.gun = o.gun === undefined ? t.yaw : HALF - o.gun; t.crew = o.crew ?? null; t.done = o.done ?? 1; t.paid = o.paid ?? 1; t.health = o.health ?? 1
    if (t.fresh) { // as it is: nothing flies into place or turns over because it came into view
      t.fresh = false; this.still(t); t.gunAt = t.gun; t.flip = t.crew ? 1 : 0; t.open = t.crew ? 0 : 1; if (t.crew) t.team = t.crew === 'enemy' ? 2 : 1
      CAR_STEPS.forEach((s, i) => { t!.out[i] = t!.paid >= s.pay || t!.done >= s.at ? 9 : -1; t!.going[i] = t!.done >= s.at ? 9 : -1 })
    } else if (t.crew && !was) { t.roar = 0.7; t.roll.v += 0.35; t.lift.v -= 0.25 } // somebody climbs in and the engine starts
    else if (!t.crew && was) t.roll.v -= 0.3
  }
  private still(t: Car): void { t.px = t.x; t.pz = t.z; t.pyaw = t.yaw; t.vx = t.vz = t.speed = t.spin = t.push = t.slip = t.steer = 0; t.pitch.set(); t.roll.set(); t.lift.set() }
  /** out of sight, or taken away */
  gone(id: string): void { const t = this.byId.get(id); if (t) { t.on = false; this.byId.delete(id) } }
  clear(): void { for (const t of this.cars) t.on = false; this.byId.clear() }
  has(id: string): boolean { return this.byId.has(id) }
  /** its gun fires: where from and which way, or null when it isn't in view */
  fired(id: string): { x: number; y: number; z: number; dx: number; dz: number } | null {
    const t = this.byId.get(id); if (!t) return null
    t.fireT = 0; t.gunAt = t.gun; const o = this.at, dx = Math.sin(t.gun), dz = Math.cos(t.gun), side = wrap(t.gun - t.yaw)
    t.pitch.v -= Math.cos(side) * 0.1; t.roll.v += Math.sin(side) * 0.16 // it rocks the car a little
    o.x = t.x - Math.sin(t.yaw) * CAR_RING + dx * CAR_MUZZLE; o.y = CAR_GUN_Y + t.lift.x; o.z = t.z - Math.cos(t.yaw) * CAR_RING + dz * CAR_MUZZLE; o.dx = dx; o.dz = dz
    return t.seen ? o : null
  }
  /** something flying along (dx, dz) hits it: `hard` 1 for a bullet, 10 for a rocket */
  hit(id: string, dx: number, dz: number, hard = 1): void {
    const t = this.byId.get(id); if (!t) return
    const l = Math.hypot(dx, dz) || 1, k = Math.min(1.6, hard * 0.16), s = Math.sin(t.yaw), c = Math.cos(t.yaw)
    t.pitch.v += ((dx * s + dz * c) / l) * k; t.roll.v -= ((dx * c - dz * s) / l) * k
  }
  /** a blast at (x, z) that hurts within `r` metres shoves every car near it on its springs, away from it */
  shake(x: number, z: number, r: number): void { for (const t of this.cars) if (t.on && t.dead < 0) { const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz), k = 1 - d / (r + 1.6); if (k > 0) { this.hit(t.id, dx, dz, 3 + 7 * k); t.lift.v += 0.5 * k } } }
  /** it is destroyed: a dark wreck for WRECK_S. Where it stood */
  wreck(id: string): { x: number; z: number } | null { const t = this.byId.get(id); if (!t) return null; this.byId.delete(id); t.dead = 0; t.crew = null; t.lift.v = 2.4; t.roll.v = t.seed < 0.5 ? 1.2 : -1.2; return t }
  view(x: number, z: number, hw: number, hh: number): void { this.cx = x; this.cz = z; this.hw = hw + 3.5; this.hh = hh + 3.5 }
  /** how fast it goes along its nose, m/s, and how hard it slides or brakes, 0 to 1 (for the sounds) */
  going(id: string): { speed: number; skid: number } | null { const t = this.byId.get(id); return t ? { speed: t.speed, skid: this.skid(t) } : null }
  /** Where somebody in a seat is: his feet, the way he faces, and how the car under him leans. False when there is no such car. */
  seat(id: string, seat: CarSeat, out: { at: THREE.Vector3; yaw: number; lean: THREE.Quaternion; beside: V3 }): boolean {
    const t = this.byId.get(id) ?? this.cars.find((k) => k.on && k.dead >= 0 && k.dead < 0.5 && k.id === id); if (!t) return false // who sat in it is thrown out beside the wreck, whichever the game tells of first
    const gun = seat === 'gun', s = Math.sin(t.yaw), c = Math.cos(t.yaw)
    this.q.setFromEuler(this.e.set(t.pitch.x, t.yaw, t.roll.x)); this.q2.setFromEuler(this.e.set(0, -t.yaw, 0)); out.lean.copy(this.q).multiply(this.q2)
    out.yaw = gun ? t.gunAt : t.yaw
    // the gunner stands a little behind the ring's middle as the gun points
    const g = wrap(t.gunAt - t.yaw), x = gun ? -Math.sin(g) * 0.1 : 0.34, z = gun ? -CAR_RING - Math.cos(g) * 0.1 : 0.76
    out.at.set(x, gun ? 0.4 : -0.3, z).applyQuaternion(this.q); out.at.x += t.x; out.at.z += t.z; out.at.y += t.lift.x
    const k = gun ? -1.75 : 1.75; out.beside = [t.x + c * k, 0, t.z - s * k]
    return true
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }
  private skid(t: Car): number { return Math.min(1, Math.max(0, Math.abs(t.slip) - 1) / 4 + (t.push * Math.sign(t.speed) < -9 && Math.abs(t.speed) > 1.5 ? 0.7 : 0)) }

  update(dt: number): void {
    this.n = this.count = this.shade.count = 0; let real = false; this.t += dt; this.busy.clear()
    for (const t of this.cars) {
      if (!t.on) continue
      if (t.dead >= 0 && (t.dead += dt) > WRECK_S + GO_S) { t.on = false; continue }
      t.fireT += dt; t.roar -= dt; t.seen = Math.abs(t.x - this.cx) < this.hw && Math.abs(t.z - this.cz) < this.hh
      this.drive(t, dt)
      CAR_STEPS.forEach((s, i) => { if (t.out[i] >= 0 || t.paid >= s.pay || t.done >= s.at) t.out[i] = Math.max(0, t.out[i]) + dt; if (t.going[i] >= 0 || (t.done >= s.at && t.out[i] > RISE_S)) t.going[i] = Math.max(0, t.going[i]) + dt })
      if (!t.seen) { t.gunAt = t.gun; continue }
      this.count++; if (t.dead < 0) t.gunAt += wrap(t.gun - t.gunAt) * (1 - Math.exp(-dt * 11))
      // the plates on the roof: bare side up first, then over again in the new colour
      const team = t.crew === 'enemy' ? 2 : 1, want = t.crew && (team === t.team || t.flip <= 0) ? 1 : 0
      if (t.dead < 0) { if (t.crew && t.flip <= 0) t.team = team; t.flip = Math.min(1, Math.max(0, t.flip + (want ? dt : -dt) / (FLIP_S / 2))); t.open += ((t.crew ? 0 : 1) - t.open) * (1 - Math.exp(-dt * 9)) }
      this.air(t, dt); this.draw(t, dt); if (t.dead >= 0 || t.done < 1) real = true; else this.shade.setMatrixAt(this.shade.count++, t.body)
    }
    for (const b of this.bays) if (!this.busy.has(b) && Math.abs(b[0] - this.cx) < this.hw && Math.abs(b[1] - this.cz) < this.hh + 5) this.crane(b[0], b[1], 0, null, 0)
    this.drawn = this.n; this.root.castShadow = real; this.shade.visible = !real; this.shade.instanceMatrix.needsUpdate = true
    for (let n = this.n; n < CAR_PARTS; n++) { const c = this.copy[n]; if (!c.on) break; c.on = false; this.root.setVisibleAt(n, false) }
    this.root.visible = this.n > 0
  }

  /** how it moves, from where it was told to be, and what that does to its springs and wheels */
  private drive(t: Car, dt: number): void {
    const far = Math.hypot(t.x - t.px, t.z - t.pz)
    if (dt <= 0) return
    if (far > Math.max(2, dt * 40)) this.still(t) // put somewhere else
    const k = 1 - Math.exp(-dt / 0.07), vx = (t.x - t.px) / dt, vz = (t.z - t.pz) / dt, s = Math.sin(t.yaw), c = Math.cos(t.yaw), run = (t.x - t.px) * s + (t.z - t.pz) * c, was = t.speed
    t.vx += (vx - t.vx) * k; t.vz += (vz - t.vz) * k; t.speed = t.vx * s + t.vz * c; t.slip = t.vx * c - t.vz * s
    t.spin += (wrap(t.yaw - t.pyaw) / dt - t.spin) * k; t.push += ((t.speed - was) / dt - t.push) * (1 - Math.exp(-dt / 0.06)); t.px = t.x; t.pz = t.z; t.pyaw = t.yaw
    const v = t.speed, want = Math.abs(v) < 0.4 ? Math.sign(t.spin) * Math.min(STEER, Math.abs(t.spin)) : Math.atan((t.spin * AXLE * 2) / v)
    t.steer += (Math.min(STEER, Math.max(-STEER, want)) - t.steer) * (1 - Math.exp(-dt * 12))
    let mid = 0, fore = 0, side = 0; const rolled = t.dead >= 0 ? 0 : run / WHEEL_R
    for (let i = 0; i < 4; i++) {
      const w = t.wheels[i], x = i % 2 ? -TRACK : TRACK, z = i < 2 ? AXLE : -AXLE, gx = t.x + x * c + z * s, gz = t.z - x * s + z * c
      // on the spot, and when it turns, the outer wheels go farther than the inner ones
      w.turn += rolled - (t.spin * dt * x) / WHEEL_R; const y = bump(gx, gz, t.done < 1 || this.steel(gx, gz)); w.y += (y - w.y) * (1 - Math.exp(-dt * 30))
      mid += y / 4; fore += (z > 0 ? y : -y) / 2; side += (x > 0 ? y : -y) / 2
    }
    const cap = (a: number) => Math.min(LEAN * 0.8, Math.max(-LEAN * 0.8, a)), hum = t.crew ? Math.sin(this.t * 44) * 0.0035 * (1 + Math.min(1, Math.abs(t.push) / 8)) : 0
    t.pitch.step(dt, cap(-t.push * 0.0105) - fore / (AXLE * 2), 1.9, 0.3); t.roll.step(dt, cap(v * t.spin * 0.0095) + side / (TRACK * 2) + hum, 1.7, 0.27); t.lift.step(dt, t.dead >= 0 ? -0.1 : mid, 2.2, 0.32)
    for (const p of [t.pitch, t.roll]) if (Math.abs(p.x) > LEAN) { p.x = Math.sign(p.x) * LEAN; p.v *= -0.2 }
    if (Math.abs(t.lift.x) > 0.13 && t.dead < 0) { t.lift.x = Math.sign(t.lift.x) * 0.13; t.lift.v *= -0.3 }
  }
  /** dust from the back wheels on earth, smoke from the exhausts as it pulls away, and from the engine when it is badly hit */
  private air(t: Car, dt: number): void {
    const s = Math.sin(t.yaw), c = Math.cos(t.yaw), put = (x: number, y: number, z: number, size: number, grey: number, alpha: number, life: number) => this.fx.puff(t.x + x * c + z * s, y, t.z - x * s + z * c, size, grey, alpha, life, y > 0)
    if (t.dead < 0 && t.done >= 1) {
      const hard = this.skid(t); t.way += Math.hypot(t.vx, t.vz) * dt * (1 + hard * 1.5)
      if (t.way > 0.5) { t.way %= 0.5; const k = t.puffs++ % 2 ? -1 : 1, back = t.speed < 0 ? 1 : -1, x = k * (TRACK + this.r() * 0.16), z = back * (AXLE + 0.35), v = Math.min(1, Math.hypot(t.vx, t.vz) / 9); if (!this.steel(t.x + x * c + z * s, t.z - x * s + z * c)) put(x, 0, z, 0.26 + 0.28 * v + hard * 0.2, DUST + this.r() * 0.25, 0.28 + 0.3 * v + hard * 0.15, 0.55 + 0.45 * v) }
    }
    if ((t.smoke -= dt) > 0) return
    t.smoke = (t.health < BURNING || t.dead >= 0 ? 0.075 : 0.1) + this.r() * 0.04
    const low = t.dead >= 0
    if (low ? t.dead < 4.5 : t.health < BROKEN) { const thick = low || t.health < BURNING; put((this.r() - 0.5) * 0.7, 1.5, -1.5, (thick ? 0.62 : 0.5) + this.r() * 0.2, thick ? 0.05 + (t.puffs++ % 2) * 0.14 : 0.34 + this.r() * 0.12, thick ? 0.85 : 0.7, 1.3) }
    else if (!low && t.crew && (t.roar > 0 || (t.push > 5 && t.speed > 0))) put(t.puffs++ % 2 ? 0.62 : -0.62, 1, -2.5, 0.16, 0.3, 0.4, 0.5)
  }

  /** part `n` at (x, y, z) in `to`, turned about its up, then its left, then its front axis */
  private put(n: CarPart | null, to: THREE.Matrix4, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, tall = 1, long = 1, m = this.m2): THREE.Matrix4 {
    m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(1, tall, long)).premultiply(to)
    if (n) this.add(n, m, this.tint)
    return m
  }
  private add(n: CarPart, m: THREE.Matrix4, c: THREE.Color): void {
    if (this.n >= CAR_PARTS) return
    const i = this.n++, q = this.copy[i], k = this.shape[n]
    if (q.shape !== k) { q.shape = k; this.root.setGeometryIdAt(i, k) }
    if (!q.on) { q.on = true; this.root.setVisibleAt(i, true) }
    this.root.setMatrixAt(i, m); this.root.setColorAt(i, c)
  }

  private draw(t: Car, dt: number): void {
    const dead = t.dead >= 0, f = dead ? smooth(t.dead, 0, 0.45) : 0, hop = dead ? Math.sin(f * Math.PI) : 0, k = t.seed < 0.5 ? 1 : -1, d = t.done, hurt = dead ? 2 : d < 1 ? 0 : damageOf(t.health), going = Math.min(19, Math.floor((Math.max(0, t.dead - WRECK_S) / GO_S) * 20))
    this.tint.setRGB(0, dead ? 1 : hurt === 2 ? 0.85 : hurt ? 0.5 : 0, (dead ? 0.97 : 0) + Math.max(0, going) * 2)
    const g = this.put(null, this.m1.identity(), t.x, 0, t.z, t.yaw, 0, 0, 1, 1, t.ground)
    // while it is built it stands on four jacks that come up with the frame, and is let down on its wheels at the end
    const up = d < 1 ? smooth(d, 0.02, 0.1) : 1, held = d < 1 ? 1 - smooth(d, 0.64, 0.67) : 0
    const b = this.put(null, g, 0, t.lift.x + (up - 1) * 0.3, 0, 0, t.pitch.x + f * 0.05, t.roll.x + f * 0.07 * k, 1, 1, t.body)
    if (held > 0 && !dead) for (const x of [-0.42, 0.42]) for (const z of [-1, 1]) this.put('jack', g, x, 0, z * 0.95, 0, 0, 0, (0.25 + 1.05 * up) * held)
    if (d < 1 || hurt === 2) this.put('frame', b, 0, 0, 0) // closed in by the hull when it is ready, until a plate is torn off
    let lifted: THREE.Vector3 | null = null
    for (let i = 0; i < CAR_STEPS.length; i++) {
      const s = CAR_STEPS[i]; if (t.out[i] < 0) continue
      const u = t.going[i] < 0 ? 0 : Math.min(1, t.going[i] / LIFT_S)
      if (dead && u < 1) continue
      const n = this.worn(s.n, hurt), sit = s.n === 'wheel' ? g : b
      if (u >= 1) { this.fixed(t, s, n, sit, f, hop, k); continue }
      // from the floor: up, across and down into its place, on the crane's hook
      const e = smooth(u, 0.18, 0.85), high = Math.sin(Math.min(1, u * 1.02) * Math.PI), y0 = s.lies[1] - (1 - smooth(t.out[i], 0, RISE_S)) * 1.1
      this.w.set(s.lies[0] + (s.home[0] - s.lies[0]) * e, y0 + (s.home[1] - y0) * e + high * (0.55 + 0.35 * (1 - e)), s.lies[2] + (s.home[2] - s.lies[2]) * e)
      this.q.setFromEuler(this.e.set(s.turn[0] * (1 - e), s.turn[1] * (1 - e), s.turn[2] * (1 - e) + (s.side === -1 ? Math.PI * e : 0)))
      this.m2.compose(this.w, this.q, this.s.set(1, 1, 1)); this.m3.makeTranslation(-s.c[0], -s.c[1], -s.c[2]); this.m2.multiply(this.m3).premultiply(g); this.add(n, this.m2, this.tint)
      if (u > 0 && !lifted) lifted = this.hook.copy(this.w)
    }
    if (d >= 1 || dead) {
      // the driver's lid stands open at his left while somebody sits under it
      this.put('lid', b, 0.66, 1.34, 0.78, 0, 0, -0.02 - 1.9 * (1 - t.open))
      this.c2.copy(this.tint).r = t.team
      for (const x of [-0.5, 0.5]) { this.put(null, b, x, 1.33, -1.27, 0, 0, (1 - t.flip) * Math.PI * (x < 0 ? 1 : -1)); this.add('slat', this.m2, this.c2) }
    }
    if (!dead && hurt === 2 && t.health < BURNING && this.flame) { const s = Math.sin(t.yaw), c = Math.cos(t.yaw); for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.42 + Math.sin(this.t * 9 + i * 2) * 0.06, z = -1.75 + Math.sin(this.t * 7 + i) * 0.08; this.flame(t.x + x * c + z * s, 1.3, t.z - x * s + z * c) } }
    if (d < 1 && !dead) { const bay = this.bays.find((q) => Math.abs(q[0] - t.x) < 1.5 && Math.abs(q[1] - t.z) < 2); t.crane += ((lifted ? 1 : d > 0.02 ? 0.999 : 0) - t.crane) * (1 - Math.exp(-dt * 5)); if (bay) { this.busy.add(bay); this.tint.setRGB(0, 0, 0); this.w.copy(lifted ?? this.v.set(0.9, 1.35, t.seed * 2 - 1)).applyMatrix4(g); this.crane(bay[0], bay[1], t.crane, this.hook.copy(this.w), lifted ? 1 : 0) } }
  }
  private worn(n: CarPart, hurt: number): CarPart { return hurt && (n === 'hood' || n === 'shield') ? `${n}-dent` : hurt && n === 'skirt-l' ? 'skirt-l-dent' : hurt === 2 && n === 'skirt-r' ? 'skirt-r-dent' : n }
  /** a part that is where it belongs, or where the blast left it */
  private fixed(t: Car, s: Step, n: CarPart, b: THREE.Matrix4, f: number, hop: number, k: number): void {
    const dead = t.dead >= 0
    if (s.n === 'wheel') {
      const i = (s.home[2] > 0 ? 0 : 2) + (s.home[0] > 0 ? 0 : 1), w = t.wheels[i], off = dead && i === (k > 0 ? 0 : 3), x = s.home[0], out = x > 0 ? 1 : -1
      // the front ones steer; each rides over its own piece of ground; in a wreck one lies beside it and the others splay
      if (off) { this.put('wheel', b, x + out * 0.85 * f, WHEEL_R * (1 - f) + 0.16 * f + hop * 0.7, s.home[2] + 0.35 * f, 0.6 * f, 0, out * HALF * f); return }
      const steer = i < 2 ? t.steer : 0, turn = w.turn * out
      this.put(null, b, x, WHEEL_R + w.y - 0.05 * f, s.home[2], steer + (x > 0 ? 0 : Math.PI), 0, f * 0.3 * out * (x > 0 ? 1 : -1), 1, 1, this.m3); this.put('wheel', this.m3, 0, 0, 0, 0, turn, 0)
      return
    }
    const a = wrap(t.gunAt - t.yaw)
    if (s.n === 'mount') this.put(n, b, 0, 1.37, -CAR_RING, a)
    else if (s.n === 'gun' || s.n === 'shield') {
      const kick = t.fireT < 0.3 && s.n === 'gun' ? Math.exp(-t.fireT * 24) * 0.11 : 0
      if (dead && s.n === 'gun') this.put(n, t.ground, -1.7 * k * f, CAR_GUN_Y * (1 - f) + 0.14 * f + hop * 1.1, -CAR_RING + 0.5 * f, a + f * 1.9 * k, 0, f * 1.4) // blown off its ring
      else this.put(n, b, -Math.sin(a) * kick, CAR_GUN_Y, -CAR_RING - Math.cos(a) * kick, a, dead ? f * 0.5 : 0)
    } else if (t.done >= 1 && damageOf(t.health) === 2 && (s.n === 'skirt-r' || s.n === 'hood') && !dead) return // the plate over its nose and one at its side are gone: you look into it
    else if (dead && s.n === 'roof') this.put(n, b, 0, 0.1 * f + hop * 0.25, 0, f * 0.12 * k, f * -0.06, f * 0.1)
    else if (dead && s.n === 'hood') this.put(n, b, 0, 0.5 * f, 0.9 * f, 0, f * -0.32)
    else this.put(n, b, 0, 0, 0)
  }
  /** The bay's crane: a trolley on the rail to the car's left, its post up while it works, its arm out to `to`. Parked it is folded low by the rail's end. */
  private crane(x: number, z: number, up: number, to: THREE.Vector3 | null, load: number): void {
    const rail = x + 1.45, home = z + 4.6, g = this.m1.identity(); if (!to) this.tint.setRGB(0, 0, 0)
    const tz = home + ((to ? Math.min(z + 3.6, Math.max(z - 3.6, to.z)) : home) - home) * up, high = 0.3 + 0.95 * up, top = 1.8 * high, reach = to ? Math.max(0.35, rail - to.x) : 1, out = 1 + (reach - 1) * up
    this.put('trolley', g, rail, 0.035, tz, 0, 0, 0, high)
    const ang = -HALF * up + Math.PI * (1 - up) // folded along the rail, then out over the car
    this.put('boom', g, rail, top, tz, ang, 0, 0, 1, out); const ex = rail + Math.sin(ang) * out, ez = tz + Math.cos(ang) * out
    this.put('head', g, ex, top, ez, ang)
    const low = to && load ? Math.min(top - 0.1, to.y + 0.12) : top - 0.12 - 0.3 * up
    this.put('wire', g, ex, low, ez, 0, 0, 0, Math.max(0.02, top - low)); this.put('hook', g, ex, low, ez, ang)
  }
  dispose(): void { this.shade.geometry.dispose(); (this.shade.material as THREE.Material).dispose(); this.shade.dispose(); (this.root.material as THREE.Material).dispose(); this.root.dispose(); this.root.removeFromParent() }
}
