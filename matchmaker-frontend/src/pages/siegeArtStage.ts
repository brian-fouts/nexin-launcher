// Nexin Siege in the Menagerie: the five classes, what the engineer builds, and the first finished base room, seen by the game's own camera
// (orthographic, 60 degrees down, never turning) in the game's own light. It takes the 3D view's place on the page the
// way Skimmer's stage does (menagerieScene.ts). The soldier's entry shows your own and an enemy soldier side by side,
// close up, with both again at the two real game sizes along the bottom. Detail "Low" shows the far model.
import * as THREE from 'three'
import { MOVE, walkStep } from './siegeSoldierMotion'
import { SHOT_S, SiegeSoldier, loadSoldier, type SoldierArt } from './siegeSoldier'
import { GAME_PX, SiegeFlag, SiegeLight, aimCamera, kitMeshes, loadKit, type KitMaterials } from './siegeKit'
import { FLY, flyStep, socket } from './siegeKitFlag'
import { GUN_ART, THROW_OUT, isEnergy, type FlyerName, type SoldierClass } from './siegeArtGuns'
import { SiegeBlasts, SiegeFlyers } from './siegeArtBlasts'
import { BUILT_KINDS, SiegeBuilts, loadBuilt } from './siegeKitBuilt'
import { FLAME, HULL_TOP, OVER_HULL, SiegeCars, loadCar, type CarSeat } from './siegeArtCar'
import { FLAG_AT, PAINT, box, buildBase, buildRoom, ground, newKit } from './siegeKitGeometry'
import { DROP, SPLASH, SiegeShots, type EnergyGun } from './siegeArtShots'
import { SiegeShimmers, bends } from './siegeKitShimmer'
import { ACTION_S, DROP_GUN, BUILT_ACTIONS, BUILT_LABELS, BUILT_S, builtAt, CLASS_GUNS, HAS_FLAG, OVER, actionsOf, SOLDIER_GAITS, SOLDIER_LABELS, TOUR, keysAt, shotWay, tourKeys, type BuiltAction, type SoldierAction, type SoldierGait, CAR_ACTIONS, CAR_GAITS, CAR_LABELS, CAR_S, carAt, carStep, lapKeys, type CarAction, type Driven } from './siegeArtScript'

export type SiegeView = 'soldier' | 'heavy' | 'medic' | 'engineer' | 'infiltrator' | 'built' | 'car' | 'room'
const STEP = 1 / 60
const CLOSE = 118 // px a metre in the close-up
const APART = 2.6 // m between the two soldiers
/** the built things stand in two rows, yours in front; how much wider than the soldiers' close-up that is */
const COLS = [-4, -1.1, 1.6, 4], ROWS = [1.3, -1.2], BUILT_WIDE = 2.15
/** the car's close-up; the bay it is built in, on steel; earth starts at x 0 */
const CAR_WIDE = 2.7, BAY = [-6, 0] as const
/** s: getting in or out (siegeCrowd.ts CLIMB_S) */
const CLIMB = 0.5
type Man = { s: SiegeSoldier; x: number; z: number; vx: number; vz: number; flag: SiegeFlag; side: number; fly: number; air: Partial<Record<FlyerName, THREE.Mesh>> }

export class SiegeStage {
  readonly canvas: HTMLCanvasElement
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera()
  private light: SiegeLight
  private shots = new SiegeShots()
  private blasts = new SiegeBlasts()
  private flyers = new SiegeFlyers(this.blasts)
  private cls: SoldierClass
  private art: SoldierArt | null = null
  private mats: KitMaterials | null = null
  private men: Man[] = []
  private builts: SiegeBuilts | null = null
  private cars: SiegeCars | null = null
  private car: Driven = { x: BAY[0], y: BAY[1], a: 0.35, v: 0 }
  private extra: { flag: SiegeFlag; x: number; z: number; dx: number; dz: number; state: 'planted' | 'dropped' }[] = []
  private raf = 0
  private last = 0
  private owed = 0 // seconds not played yet, less than a step
  private t = 0 // seconds in the routine
  private next = 1
  private cx = 0; private cz = 0
  private gait: string = 'run'
  private acting: string | null = null
  private actT = 0
  private shotAt = 0
  private dead = false
  private done: ((r: string) => void) | null = null
  onState: () => void = () => {}

  constructor(private host: HTMLElement, readonly view: SiegeView, private far: boolean, private clock: () => number = () => performance.now()) {
    this.r = new THREE.WebGLRenderer({ antialias: true })
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap
    this.r.toneMapping = THREE.NoToneMapping
    this.r.autoClear = false
    this.canvas = this.r.domElement
    this.scene.background = new THREE.Color('#4a3e34')
    this.light = new SiegeLight(this.scene, view === 'room' ? 24 : 14)
    this.cls = view === 'heavy' || view === 'medic' || view === 'engineer' || view === 'infiltrator' ? view : view === 'built' || view === 'car' ? 'engineer' : 'rifleman'
    this.scene.add(this.shots.root, this.blasts.root)
    host.prepend(this.canvas)
  }

  async load(): Promise<void> {
    const [art, mats, built, car] = await Promise.all([loadSoldier(), loadKit(), this.view === 'built' ? loadBuilt() : null, this.view === 'car' ? loadCar() : null])
    if (car) { const c = new SiegeCars(car, this.blasts); this.cars = c; c.steel = (x) => x < 0; c.flame = (x, y, z) => this.shots.flame(x, y, z, 0.15, 1, FLAME); c.bays = [BAY]; this.scene.add(c.root); this.wide = CAR_WIDE }
    if (built) { this.builts = new SiegeBuilts(built, this.blasts); this.scene.add(this.builts.root); this.wide = BUILT_WIDE }
    this.art = art; this.mats = mats; if (this.cls === 'infiltrator') for (const k of ['ground', 'floor', 'steel'] as const) bends(mats[k])
    if (this.view === 'room') {
      const k = buildRoom(); socket(k, FLAG_AT.x, FLAG_AT.z); this.scene.add(kitMeshes(k, mats))
      this.add(TOUR[0][0], TOUR[0][1], false, 1); this.add(9.2, 2.6, true, 2); this.add(-8, 0.8, false, 3)
      this.extra.push({ flag: this.flag(1), x: FLAG_AT.x, z: FLAG_AT.z, dx: 1, dz: 0.25, state: 'planted' }, { flag: this.flag(4), x: 3.6, z: 5.6, dx: 0.9, dz: 0.45, state: 'dropped' })
    } else {
      const k = newKit(); ground(k, -60, -50, 60, 50); buildBase(k, Array.from({ length: 72 }, () => (this.cars ? '.'.repeat(45) + ' '.repeat(45) : '.'.repeat(90))), [], -45, -36)
      if (this.cars) for (const s of [-1, 1]) box(k, BAY[0] + s * 1.45, 0, 0, 0.16, 0.035, 13, PAINT.metal, { top: PAINT.edge })
      this.scene.add(kitMeshes(k, mats))
      this.add(-APART / 2, 0, false, 1); this.add(APART / 2, 0, true, 2); if (this.cars) this.add(0, 2, false, 3)
    }
    this.restart(); this.last = this.clock()
    this.loop()
  }
  private flag(n: number): SiegeFlag { const f = new SiegeFlag(this.mats!, n); this.scene.add(f.root); return f }
  private add(x: number, z: number, enemy: boolean, n: number): void {
    const s = new SiegeSoldier(this.art!, enemy); s.setKit(this.cls); s.setFar(this.far); this.scene.add(s.root)
    if (this.cls === 'infiltrator') s.gun.material = s.gunFar.material = (s.gun.material as THREE.Material).clone() // each side fades by itself
    const air: Man['air'] = {}
    for (const n of ['grenade-frag', 'rocket'] as const) { const a = this.art!.arms[n]?.near; if (a) { const g = new THREE.Mesh(a.geometry, a.material); g.matrixAutoUpdate = false; g.visible = false; g.castShadow = true; this.scene.add(g); air[n] = g } }
    this.men.push({ s, x, z, vx: 0, vz: 0, flag: this.flag(n), side: enemy ? 1 : -1, fly: FLY, air })
  }

  actor() {
    const s = this.men[0].s, tris = (this.far ? [s.far, s.gunFar] : [s.near, s.gun]).reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0)
    return {
      gaits: this.view === 'room' ? ['tour'] : this.cars ? ([...CAR_GAITS] as string[]) : this.builts ? ['turn'] : ([...SOLDIER_GAITS] as string[]), actions: this.view === 'room' ? [] : this.cars ? ([...CAR_ACTIONS] as string[]) : this.builts ? ([...BUILT_ACTIONS] as string[]) : (actionsOf(this.cls) as string[]),
      labels: this.cars ? CAR_LABELS : this.builts ? BUILT_LABELS : SOLDIER_LABELS, gears: {} as Record<string, number>, stats: { vertices: 0, bones: this.art!.names.length },
      note: this.cars ? 'half the floor is steel, half is earth · game camera; real game sizes along the bottom' : this.builts ? `your side in front, the enemy behind · ${Math.round(this.r.info.render.triangles / 1000)}k triangles · game camera; real game sizes along the bottom` : this.view === 'room' ? `${Math.round(this.r.info.render.triangles / 1000)}k triangles · game camera` : `${Math.round(tris).toLocaleString()} triangles with his gun · ${this.art!.names.length} bones · game camera; real game sizes along the bottom`,
    }
  }
  setTeam(_i: number): void { /* both sides are always on show */ }

  private restart(): void {
    this.t = 0; this.dead = false; this.next = 1; this.shots.clear(); this.blasts.clear(); this.flyers.clear()
    this.cars?.clear(); this.car = { x: BAY[0], y: BAY[1], a: 0.35, v: 0 }; this.sat.fill(0)
    this.men.forEach((m, i) => {
      m.vx = m.vz = 0; m.s.setKit(this.cls)
      if (this.builts) { m.x = COLS[0] + 1.15; m.z = ROWS[i] - 0.1 } else if (this.view !== 'room') { m.x = (m.side * APART) / 2; m.z = 0 } else if (i === 0) { [m.x, m.z] = TOUR[0] }
      m.s.reset(m.x, m.z, this.view === 'room' ? [Math.PI, -2.2, 0.9][i] : keysAt(this.gait as SoldierGait, 0).aim)
    })
  }
  setGait(g: string): void {
    this.finish('interrupted')
    this.gait = (this.view === 'room' ? ['tour'] : this.cars ? [...CAR_GAITS] : this.builts ? ['turn'] : (SOLDIER_GAITS as readonly string[])).includes(g) ? g : 'idle'
    if (this.dead) this.restart()
    this.t = 0; this.next = 1
    this.onState()
  }
  act(verb: string): Promise<string> {
    if (this.cars) {
      if (!(CAR_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
      this.finish('interrupted'); this.restart(); if (verb === 'build') this.car.a = -Math.PI / 2; this.acting = verb; this.actT = 0; this.shotAt = 0; this.onState()
      return new Promise((ok) => { this.done = ok })
    }
    if (this.builts) {
      if (!(BUILT_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
      this.finish('interrupted'); this.acting = verb; this.actT = 0; this.shotAt = 0; this.onState()
      return new Promise((ok) => { this.done = ok })
    }
    if (this.view === 'room' || !(actionsOf(this.cls) as string[]).includes(verb)) return Promise.resolve('refused')
    if (this.dead) this.restart()
    this.finish('interrupted')
    this.acting = verb; this.actT = 0; this.shotAt = 0
    for (const m of this.men) {
      m.s.setKit(this.cls, verb === 'rocket' ? 'launcher' : verb === 'plasma' || verb === 'scope' ? 'plasma' : verb === 'drops' || verb === 'recharge' ? DROP_GUN(this.cls) : undefined)
      const a = m.s.motion.aim, fx = Math.sin(a), fz = Math.cos(a)
      if (verb === 'reload' || verb === 'recharge') m.s.reload()
      if (verb === 'throw') m.s.throws()
      if (verb === 'stab') m.s.stabs()
      if (verb === 'hit') this.strike(m, -fx, -fz)
      if (verb === 'death' || verb === 'fall') { const k = verb === 'death' ? -1 : 1; this.strike(m, fx * k, fz * k); m.s.die(fx * k, fz * k); this.dead = true }
    }
    this.onState()
    return new Promise((ok) => { this.done = ok })
  }
  private strike(m: Man, dx: number, dz: number): void { m.s.hit(dx, dz); this.shots.spray(m.x - dx * 0.2, 1.25, m.z - dz * 0.2, dx, dz, 'blood') }
  private finish(r: string): void { const d = this.done; this.done = null; this.acting = null; d?.(r) }
  get state() { return { gait: this.gait, acting: this.acting, dead: this.dead } }

  private loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(this.clock()) }
  /** plays up to `now` (ms) in the game's own 60 steps a second, then draws */
  frame(now: number): void {
    this.owed = Math.min(0.25, this.owed + Math.max(0, (now - this.last) / 1000)); this.last = now
    for (; this.owed > STEP - 1e-4; this.owed -= STEP) this.step(STEP)
    this.draw()
  }

  private step(dt: number): void {
    this.t += dt
    if (this.cars) return this.stepCar(dt)
    if (this.builts) return this.stepBuilt(dt)
    const shooting = this.acting === 'attack'
    if (this.acting) {
      const was = this.actT; this.actT += dt
      if (this.acting === 'hit' && was < 0.8 && this.actT >= 0.8) for (const m of this.men) { const a = m.s.motion.aim + Math.PI / 2; this.strike(m, Math.sin(a), Math.cos(a)) } // then one from the side
    }
    // every weapon, one after another, in each armour: a few shots from each
    const all = CLASS_GUNS[this.cls], each = ACTION_S.guns / all.length, g = Math.min(all.length - 1, Math.floor(this.actT / each))
    if (this.acting === 'guns') for (const m of this.men) m.s.setKit(this.cls, all[g], (g % 3) as 0 | 1 | 2)
    const until = this.acting === 'rocket' ? 0.7 : this.acting === 'plasma' || this.acting === 'scope' || this.acting === 'drops' ? 2.4 : this.acting === 'guns' ? (g + 1) * each - 0.35 : ACTION_S.attack - 0.3
    if (this.acting === 'stab' && this.actT - dt < 1 && this.actT >= 1) for (const m of this.men) m.s.stabs()
    const bolt = this.acting === 'plasma' || this.acting === 'scope' || this.acting === 'drops', fire = (shooting || this.acting === 'rocket' || (bolt && this.actT > (this.acting === 'scope' ? 1.2 : 0.3)) || (this.acting === 'guns' && this.actT > g * each + 0.45)) && this.actT >= Math.max(this.shotAt, this.acting === 'rocket' ? 0.5 : 0) && this.actT < until && this.men[0].s.ready
    if (fire) this.shotAt = this.actT + (this.acting === 'rocket' ? 9 : this.men[0].s.gunName === 'plasma' ? 2.5 : this.men[0].s.gunName === 'plasma-rifle' ? 1 / 3 : this.men[0].s.gunName === 'plasma-carbine' ? 0.2 : this.cls === 'heavy' || this.men[0].s.gunName === 'pistol' ? 0.25 : this.men[0].s.gunName === 'shotgun' || this.men[0].s.gunName === 'launcher' ? 1.1 : this.men[0].s.gunName === 'battle' ? 0.4 : SHOT_S)
    this.men.forEach((m, i) => {
      let k = { x: 0, z: 0, aim: m.s.motion.aim, sprint: false as boolean | undefined }
      if (!this.dead) {
        if (this.view !== 'room') k = { sprint: false, ...keysAt(this.gait as SoldierGait, this.t) }
        else if (i === 0 && this.gait === 'tour') { const q = tourKeys(m.x, m.z, this.next); this.next = q.next; const a = m.s.motion.aim, d = Math.atan2(Math.sin(q.keys.aim - a), Math.cos(q.keys.aim - a)); k = { ...q.keys, aim: a + d * (1 - Math.exp(-dt * 7)), sprint: false } }
        else if (i === 1) { const h = this.men[0]; if (Math.hypot(h.x - m.x, h.z - m.z) < 9) k.aim = Math.atan2(h.x - m.x, h.z - m.z) }
      }
      if (this.acting === 'scope') k.x = k.z = 0 // he can't walk while he looks through it
      const over = this.gait === 'loaded' || this.gait === 'stuck' ? OVER[this.gait] : 0, heal = this.acting === 'heal' ? (this.cls === 'medic' && i === 0 ? 'injector' as const : 'medkit' as const) : this.acting === 'build' ? 'welder' as const : null, heavy = this.cls === 'heavy'
      const top = (k.sprint ? MOVE.sprint * (heavy ? 0.8 : 1) : MOVE.top * (heavy ? 0.8 : 1)) * (heal ? 0.6 : 1) * (over ? Math.max(0, 0.5 - over) : 1)
      walkStep(m, dt, top ? k.x : 0, top ? k.z : 0, k.aim, top)
      if (fire) m.s.shot()
      m.s.update(dt, m.x, m.z, m.vx, m.vz, k.aim, { sprint: k.sprint, firing: shooting, scope: this.acting === 'scope' && this.actT < 3, blade: this.acting === 'stab', heal, over, pushX: k.x, pushZ: k.z })
      m.s.glow()
      if (heal === 'welder') this.sparks(m, dt)
      if (fire) this.launch(m)
      this.fly(m, i); this.lance(m, i, fire); this.veil(m, i)
      if (fire && m.s.gunName !== 'launcher' && !isEnergy(m.s.gunName)) { const b = m.s.barrel, p = m.s.muzzle; this.shots.fire(p.x, p.y, p.z, b.x, b.z, this.view === 'room' ? shotWay(p.x, p.z, b.x, b.z, 12) : 7) }
      const carry = this.view === 'room' ? (i === 0 ? this.gait === 'tour' && HAS_FLAG(this.next) : i === 2) : this.acting === 'carry'
      m.flag.root.visible = carry
      if (carry) { // as the game flies it (siegeCrowd.ts): to a side or up the screen, never down over him
        const a = m.s.motion.body, v = Math.hypot(m.vx, m.vz), bx = -Math.sin(a), bz = -Math.cos(a), wx = v > 0.5 ? -m.vx : bx + 0.4, wz = v > 0.5 ? -m.vz : bz, l = Math.hypot(wx, wz) || 1, far = this.cls === 'rifleman' ? 0.26 : 0.4
        m.fly = flyStep(m.fly, wx / l, wz / l, dt)
        m.flag.update('carried', m.x + bx * far + (m.fly / FLY) * 0.2 * Math.max(0, bz), 0.98, m.z + bz * far, Math.sin(m.fly), -Math.cos(m.fly), this.t, dt)
      }
    })
    for (const e of this.extra) { e.flag.root.visible = e.state !== 'planted' || !(this.gait === 'tour' && HAS_FLAG(this.next)); e.flag.update(e.state, e.x, e.state === 'planted' ? 0.2 : 0, e.z, e.dx, e.dz, this.t, dt) }
    this.shots.update(dt, (x, y, z, dx, dz) => { if (this.view === 'room') this.shots.spray(x, y, z, -dx, -dz, 'spark') })
    this.blasts.update(dt); this.flyers.update()
    const far = this.acting === 'throw' || this.acting === 'rocket' || this.acting === 'plasma' || this.acting === 'scope' || this.acting === 'drops', e = 1 - Math.exp(-dt * 9), aim = this.men[0].s.motion.aim
    this.wide += ((far ? 3.8 : this.acting === 'carry' ? 1.8 : 1) - this.wide) * e
    this.offX += ((far ? Math.sin(aim) * 3.6 : 0) - this.offX) * e; this.offZ += ((far ? Math.cos(aim) * (this.cls === 'infiltrator' ? 2 : 3.6) : 0) - this.offZ) * e
    if (this.acting && this.actT >= ACTION_S[this.acting as SoldierAction]) { this.finish('done'); this.onState() }
  }

  private weld = 0; private welds = 0
  /** small flickers and sparks at the tip of his tool, as the game draws them (siegeScene.ts) */
  private sparks(m: Man, dt: number): void {
    if (m.s.held !== 'welder' || (this.weld -= dt) > 0) return
    this.weld = 0.025 + ((this.welds * 7) % 5) * 0.009; const n = this.welds++ % 4, p = m.s.muzzle, d = m.s.barrel
    this.shots.blaze(p.x, p.y, p.z, d.x + (n - 1.5) * 0.5, d.z, 0.3); if (n !== 2) this.shots.spray(p.x, p.y, p.z, -d.x + (n - 1) * 0.8, -d.z, 'spark')
  }
  /** the turrets and the barricade of both sides, and an engineer of each beside his gun turret */
  private stepBuilt(dt: number): void {
    const B = this.builts!, a = this.acting as BuiltAction | null, was = this.actT; if (a) this.actT += dt
    const o = builtAt(a, this.actT), b = builtAt(a, was), t = this.t, turning = this.gait === 'turn' && !a
    const aim = (side: number, k: number) => Math.PI / 2 + (turning ? Math.round(Math.sin(t * 0.45 + k + side) * 2.4) * 0.8 : a === 'fire' ? (this.actT < 0.5 ? 0 : side ? 0.7 : -0.7) : 0)
    for (const side of [0, 1]) BUILT_KINDS.forEach((kind, k) => {
      const id = `${kind}${side}`, x = COLS[k], z = ROWS[side], to = kind === 'barricade' ? Math.PI / 2 : aim(side, k)
      if (o.dead && !b.dead) { B.wreck(id); this.blasts.blast(x, z, 1.5) }
      if (!o.dead) B.set(id, { kind, x, y: z, a: to, enemy: side > 0, done: o.done, health: o.health })
      const every = kind === 'gun' ? 0.2 : 1.1, n = (q: number) => Math.floor((q - 1) / every)
      if (a !== 'fire' || kind === 'barricade' || kind === 'sensor' || this.actT < 1 || this.actT > 3.6 || n(this.actT) === n(was)) return
      const m = B.fired(id); if (!m) return
      this.shots.blaze(m.x, m.y, m.z, m.dx, m.dz, 1.2)
      if (!m.rocket) this.shots.fire(m.x, m.y, m.z, m.dx, m.dz, 6)
      else { this.from.set(`b${side}`, { x: m.x, z: m.z, dx: m.dx, dz: m.dz }); this.age[side] = 0; for (let i = 0; i < 3; i++) this.blasts.puff(m.x - m.dx * (1.1 + i * 0.3), m.y, m.z - m.dz * (1.1 + i * 0.3), 0.2 + i * 0.05, 0.6, 0.4) }
    })
    this.men.forEach((m, i) => {
      const at = -Math.PI / 2 - (a === 'build' || a === 'damage' ? 0 : 0.6 * (i ? 1 : -1))
      walkStep(m, dt, 0, 0, at, 0); m.s.update(dt, m.x, m.z, 0, 0, at, { heal: o.work ? 'welder' : null }); if (o.work) this.sparks(m, dt); m.flag.root.visible = false
      const r = m.air.rocket, f = this.from.get(`b${i}`); this.age[i] += dt
      if (r) { r.visible = !!f && this.age[i] < 0.6; if (r.visible) { const d = 0.4 + this.age[i] * 10; this.flyers.rocket(`b${i}`, f!.x + f!.dx * d, 1.25, f!.z + f!.dz * d, f!.dx, f!.dz, r.matrix); this.shots.flame(f!.x + f!.dx * (d - 0.88), 1.25, f!.z + f!.dz * (d - 0.88), f!.dx, f!.dz) } }
    })
    B.update(dt); this.shots.update(dt); this.blasts.update(dt); this.flyers.update()
    if (a && this.actT >= BUILT_S[a]) { this.finish('done'); this.onState() }
  }
  private age = [9, 9]
  /** how far each man is into his seat; the seat he was last in */
  private sat = [0, 0, 0]; private chair: CarSeat[] = ['drive', 'gun', 'gun']
  private seat = { at: new THREE.Vector3(), yaw: 0, lean: new THREE.Quaternion(), beside: [0, 0, 0] as readonly [number, number, number] }
  /** the car: driven round by itself, or built, entered, stolen, hit and blown up */
  private stepCar(dt: number): void {
    const C = this.cars!, c = this.car, a = this.acting as CarAction | null, was = this.actT; if (a) this.actT += dt
    const o = carAt(a, this.actT), b = carAt(a, was), t = this.t
    if (!a && this.gait === 'drive') { const k = lapKeys(c, this.next); this.next = k.next; carStep(c, dt, k.gas, k.steer) }
    else if (!a && this.gait === 'reverse') { const u = t % 5.4, s = Math.sin(Math.floor(t / 5.4) * 2 + 1); carStep(c, dt, u < 1.7 ? 1 : u < 2.5 ? -0.01 : u < 4.4 ? -1 : 0.01, u < 1.7 ? s * 0.35 : u > 2.9 ? -s * 0.8 : 0) }
    else c.v = 0
    const gun = c.a + (a === 'fire' ? (this.actT < 0.6 ? 0 : this.actT < 2.4 ? 1.9 : -1.2) : a ? 0 : Math.sin(t * 0.7) * 1.5)
    if (o.dead && !b.dead) {
      C.wreck('c'); for (let i = 0; i < 7; i++) this.shots.blaze(c.x + Math.cos(i * 2.4) * 0.7, 1.4, c.y + Math.sin(i * 2.4) * 0.7, Math.cos(i * 0.9), Math.sin(i * 0.9), 3.2)
      this.blasts.blast(c.x, c.y, 2.8); this.blasts.blast(c.x, c.y, 2.8 * OVER_HULL, undefined, HULL_TOP); this.shots.splinters(c.x, c.y, 2.8)
    }
    if (!o.dead) C.set('c', { x: c.x, y: c.y, a: c.a, gun, crew: o.crew, done: o.done, paid: o.paid, health: o.health })
    if (a === 'fire' && this.actT > 1 && (this.actT < 2.2 || this.actT > 2.9) && this.actT < 4.2 && Math.floor(this.actT * 6) !== Math.floor(was * 6)) { const m = C.fired('c'); if (m) { this.shots.blaze(m.x, m.y, m.z, m.dx, m.dz, 1.45); this.shots.fire(m.x, m.y, m.z, m.dx, m.dz, 8) } }
    C.update(dt)
    // 0 drives, 1 is the thief, 2 stands at the gun; on foot they wait beside it
    this.men.forEach((m, i) => {
      const rides = [o.driver, o.thief, o.gunner][i], work = o.work && i !== 1, p = this.seat, [side, ahead] = [[1.8, 0.5], [-2.2, 1.2], [-1.8, -0.6]][i], foot = [c.x + Math.sin(c.a) * side + Math.cos(c.a) * ahead, c.y - Math.cos(c.a) * side + Math.sin(c.a) * ahead]
      if (i === 1 && !rides && this.sat[1] <= 0) m.s.root.visible = a === 'steal'; else m.s.root.visible = !o.dead
      m.flag.root.visible = false; if (rides) this.chair[i] = i === 2 ? 'gun' : 'drive'
      if (this.t <= dt * 1.5 && rides) this.sat[i] = 1
      this.sat[i] = Math.min(1, Math.max(0, this.sat[i] + (rides ? dt : -dt) / CLIMB))
      const k = this.sat[i], e = k * k * (3 - 2 * k), on = C.seat('c', this.chair[i], p); m.s.gun.visible = m.s.gunFar.visible = k < 0.3 && m.s.root.visible; if (k < 0.3) m.s.setFar(this.far)
      if (k >= 1 && on) { m.s.update(dt, p.at.x, p.at.z, 0, 0, p.yaw, { seat: { lift: p.at.y, lean: p.lean, hands: this.chair[i] === 'gun' ? [0.13, 1.23, 0.36] : [0.17, 1.02, 0.36], bare: this.chair[i] === 'drive' } }); m.s.gun.visible = m.s.gunFar.visible = false; return }
      const x = foot[0] + (on ? (p.at.x - foot[0]) * e : 0), z = foot[1] + (on ? (p.at.z - foot[1]) * e : 0), v = k > 0 ? 3 : 0, way = Math.atan2(c.x - x, c.y - z)
      m.s.update(dt, x, z, Math.sin(way) * v, Math.cos(way) * v, way, { heal: work ? 'welder' : null }); if (k > 0) m.s.root.position.y = p.at.y * e + Math.sin(k * Math.PI) * 0.5
      if (work) this.sparks(m, dt)
    })
    this.shots.update(dt); this.blasts.update(dt)
    if (a && this.actT >= CAR_S[a]) { this.finish('done'); if (a === 'destroy') this.restart(); this.onState() }
  }

  /** the launcher's flash and the smoke behind him */
  private launch(m: Man): void {
    if (m.s.gunName !== 'launcher') return
    const b = m.s.barrel, p = m.s.muzzle; this.shots.blaze(p.x, p.y, p.z, b.x, b.z, GUN_ART.launcher.flash)
    for (let i = 0; i < 4; i++) this.blasts.puff(p.x - b.x * (1.5 + i * 0.3), p.y, p.z - b.z * (1.5 + i * 0.3), 0.2 + i * 0.05, 0.6, 0.4)
  }
  /** the plasma bolt: out of his muzzle at the speed it flies in the game, and its burst */
  private bolts: Record<number, { x: number; y: number; z: number; dx: number; dz: number; t: number }> = {}
  private drops: { x: number; y: number; z: number; dx: number; dz: number; t: number; gun: EnergyGun }[] = []
  private lance(m: Man, i: number, fire: boolean): void {
    if (fire && m.s.gunName === 'plasma') { const p = m.s.muzzle, b = m.s.barrel; this.bolts[i] = { x: p.x, y: p.y, z: p.z, dx: b.x, dz: b.z, t: 0 }; this.shots.flares(p.x, p.y, p.z, b.x, b.z) }
    if (fire && (m.s.gunName === 'plasma-rifle' || m.s.gunName === 'plasma-carbine')) { const p = m.s.muzzle, b = m.s.barrel; this.drops.push({ x: p.x, y: p.y, z: p.z, dx: b.x, dz: b.z, t: 0, gun: m.s.gunName }); this.shots.flares(p.x, p.y, p.z, b.x, b.z, GUN_ART[m.s.gunName].flash) }
    if (!i) this.drops = this.drops.filter((f) => {
      f.t += STEP; const d = f.t * DROP.speed, x = f.x + f.dx * d, z = f.z + f.dz * d
      if (d < 7) this.shots.drop(x, f.y, z, f.dx, f.dz, d, f.gun); else this.shots.flares(x, f.y, z, -f.dx, -f.dz, SPLASH[f.gun])
      return d < 7
    })
    const f = this.bolts[i]; if (!f) return
    f.t += STEP; const d = f.t * 13, k = Math.min(1, d / 4), y = f.y + (1.25 - f.y) * k
    if (d < 7.5) this.shots.bolt(f.x + f.dx * d, y, f.z + f.dz * d, f.dx, f.dz, d); else { this.shots.flares(f.x + f.dx * d, y, f.z + f.dz * d, -f.dx, -f.dz, 1.5); delete this.bolts[i] }
  }
  /** invisible and back (siegeCrowd.ts draws it the same way): yours fades to half, an enemy to nothing but the bent ground */
  private bend = new SiegeShimmers()
  private veil(m: Man, i: number): void {
    const t = this.acting === 'vanish' ? this.actT : 9, on = t < 2.8, k = on ? Math.min(1, t / 0.4) : Math.max(0, 1 - (t - 2.8) / 0.15), a = 1 - k * (i ? 1 : 0.5)
    for (const o of [m.s.near, m.s.far, m.s.gun, m.s.gunFar]) for (const q of Array.isArray(o.material) ? o.material : [o.material]) {
      if (q.userData.veil === undefined) q.userData.veil = 0
      if (q.transparent !== a < 1) { q.transparent = a < 1; q.needsUpdate = true }
      q.opacity = a
    }
    m.s.root.visible = a > 0.01; m.s.near.castShadow = m.s.far.castShadow = m.s.gun.castShadow = m.s.gunFar.castShadow = a >= 1
    if (i) { if (k >= 1 && on) this.bend.set('e', m.x, m.z, 3); else this.bend.gone('e'); this.bend.update(STEP) }
  }
  private from = new Map<string, { x: number; z: number; dx: number; dz: number }>()
  /** a thrown grenade or a rocket on its way, and where it goes off */
  private fly(m: Man, i: number): void {
    const r = m.air.rocket, g = m.air['grenade-frag']
    if (g) {
      const t = this.acting === 'throw' ? this.actT - THROW_OUT : -1, key = `g${i}`; g.visible = t >= 0 && t < 1.5
      if (t < 0) this.from.delete(key)
      else if (!this.from.has(key)) { const a = m.s.motion.aim; this.from.set(key, { x: m.x + Math.sin(a) * 0.5, z: m.z + Math.cos(a) * 0.5, dx: Math.sin(a), dz: Math.cos(a) }) }
      const f = this.from.get(key)
      if (f && t >= 0) { const d = Math.min(t, 0.8) * 6 + Math.max(0, Math.min(0.5, t - 0.8)) * 2, h = t < 0.8 ? 1.5 + 3 * t - 6.1 * t * t : t < 1.04 ? 1.4 * (t - 0.8) - 5.8 * (t - 0.8) ** 2 : 0; this.end(g, `g${i}`, t < 1.5, f.x + f.dx * d, f.z + f.dz * d, Math.max(0, h), f, 3) }
    }
    if (r) {
      const t = this.acting === 'rocket' && this.shotAt > 1 ? this.actT - (this.shotAt - 9) : -1, key = `r${i}`; r.visible = t >= 0 && t < 0.5
      if (t < 0) this.from.delete(key)
      else if (!this.from.has(key)) { const b = m.s.barrel, p = m.s.muzzle; this.from.set(key, { x: p.x, z: p.z, dx: b.x, dz: b.z }) }
      const f = this.from.get(key)
      if (f && t >= 0) this.end(r, key, t < 0.5, f.x + f.dx * (0.5 + Math.min(t, 0.5) * 10), f.z + f.dz * (0.5 + Math.min(t, 0.5) * 10), 1.25, f, 2.5)
    }
  }
  /** the close-up steps back this many times while something flies and goes off, so all of it is in view */
  private wide = 1; private offX = 0; private offZ = 0
  private gone = new Set<string>()
  private end(o: THREE.Mesh, key: string, flying: boolean, x: number, z: number, y: number, f: { dx: number; dz: number }, r: number): void {
    if (flying) { this.gone.delete(key); if (key[0] === 'g') this.flyers.grenade(key, x, y, z, o.matrix); else { this.flyers.rocket(key, x, y, z, f.dx, f.dz, o.matrix); this.shots.flame(x - f.dx * 0.88, y, z - f.dz * 0.88, f.dx, f.dz) } }
    else if (!this.gone.has(key)) { this.gone.add(key); this.blasts.blast(x, z, r); this.shots.splinters(x, z, r) }
  }

  private draw(): void {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500, dpr = Math.min(2, window.devicePixelRatio || 1), r = this.r
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h) }
    const room = this.view === 'room', whole = room && this.gait !== 'tour', a = this.men[0]
    // the camera stays on the soldier, as in the game; the whole room stands still
    const x = this.cars ? this.car.x : this.builts ? 0 : whole ? 3 : room ? a.x : (a.x + this.men[1].x) / 2, z = this.cars ? this.car.y - 0.5 : this.builts ? 0.05 : whole ? 0 : room ? a.z : (a.z + this.men[1].z) / 2
    this.cx = x; this.cz = z; this.light.follow(x, z)
    r.setScissorTest(true); r.clear()
    const shot = (X: number, Y: number, W: number, H: number, px: number, ox = 0, oz = 0) => { r.setViewport(X, Y, W, H); r.setScissor(X, Y, W, H); aimCamera(this.cam, this.cx + ox, this.cz + oz, W, H, px); r.render(this.scene, this.cam) }
    if (room) { shot(0, 0, w, h, whole ? Math.min(w / 31, h / 20) : GAME_PX[1]); return }
    const row = Math.round(Math.min(this.cars ? 210 : 130, h * (this.cars ? 0.44 : 0.26))), half = Math.floor(w / 2)
    r.shadowMap.autoUpdate = true; shot(0, row + 2, w, h - row - 2, Math.min(CLOSE, w / 6.5) / this.wide, this.offX, this.offZ)
    r.shadowMap.autoUpdate = false; shot(0, 0, half - 1, row, GAME_PX[0]); shot(half + 1, 0, w - half - 1, row, GAME_PX[1], 0, this.builts ? ROWS[0] - 0.1 : 0) // the larger size holds one row: yours
    r.shadowMap.autoUpdate = true
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.finish('interrupted')
    this.shots.dispose(); this.blasts.dispose(); this.builts?.dispose(); this.cars?.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && !Object.values(this.art?.arms ?? {}).some((a) => a.near.geometry === m.geometry || a.far.geometry === m.geometry)) m.geometry.dispose() })
    if (this.mats) for (const m of Object.values(this.mats)) { const k = m as THREE.MeshStandardMaterial; k.map?.dispose(); k.normalMap?.dispose(); k.dispose() }
    this.r.dispose()
    this.canvas.remove()
  }
}
