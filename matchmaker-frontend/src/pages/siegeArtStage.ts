// Nexin Siege in the Menagerie: the rifleman, and the first finished base room, seen by the game's own camera
// (orthographic, 60 degrees down, never turning) in the game's own light. It takes the 3D view's place on the page the
// way Skimmer's stage does (menagerieScene.ts). The soldier's entry shows your own and an enemy soldier side by side,
// close up, with both again at the two real game sizes along the bottom. Detail "Low" shows the far model.
import * as THREE from 'three'
import { MOVE, walkStep } from './siegeSoldierMotion'
import { SHOT_S, SiegeSoldier, loadSoldier, type SoldierArt } from './siegeSoldier'
import { GAME_PX, SiegeFlag, SiegeLight, aimCamera, kitMeshes, loadKit, type KitMaterials } from './siegeKit'
import { socket } from './siegeKitFlag'
import { FLAG_AT, buildBase, buildRoom, ground, newKit } from './siegeKitGeometry'
import { SiegeShots } from './siegeArtShots'
import { ACTION_S, HAS_FLAG, SOLDIER_ACTIONS, SOLDIER_GAITS, SOLDIER_LABELS, TOUR, keysAt, shotWay, tourKeys, type SoldierAction, type SoldierGait } from './siegeArtScript'

export type SiegeView = 'soldier' | 'room'
const STEP = 1 / 60
const CLOSE = 118 // px a metre in the close-up
const APART = 2.6 // m between the two soldiers
type Man = { s: SiegeSoldier; x: number; z: number; vx: number; vz: number; flag: SiegeFlag; side: number }

export class SiegeStage {
  readonly canvas: HTMLCanvasElement
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera()
  private light: SiegeLight
  private shots = new SiegeShots()
  private art: SoldierArt | null = null
  private mats: KitMaterials | null = null
  private men: Man[] = []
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
    this.light = new SiegeLight(this.scene, view === 'room' ? 24 : 10)
    this.scene.add(this.shots.root)
    host.prepend(this.canvas)
  }

  async load(): Promise<void> {
    const [art, mats] = await Promise.all([loadSoldier(), loadKit()])
    this.art = art; this.mats = mats
    if (this.view === 'room') {
      const k = buildRoom(); socket(k, FLAG_AT.x, FLAG_AT.z); this.scene.add(kitMeshes(k, mats))
      this.add(TOUR[0][0], TOUR[0][1], false, 1); this.add(9.2, 2.6, true, 2); this.add(-8, 0.8, false, 3)
      this.extra.push({ flag: this.flag(1), x: FLAG_AT.x, z: FLAG_AT.z, dx: 1, dz: 0.25, state: 'planted' }, { flag: this.flag(4), x: 3.6, z: 5.6, dx: 0.9, dz: 0.45, state: 'dropped' })
    } else {
      const k = newKit(); ground(k, -60, -50, 60, 50); buildBase(k, Array.from({ length: 72 }, () => '.'.repeat(90)), [], -45, -36); this.scene.add(kitMeshes(k, mats))
      this.add(-APART / 2, 0, false, 1); this.add(APART / 2, 0, true, 2)
    }
    this.restart(); this.last = this.clock()
    this.loop()
  }
  private flag(n: number): SiegeFlag { const f = new SiegeFlag(this.mats!, n); this.scene.add(f.root); return f }
  private add(x: number, z: number, enemy: boolean, n: number): void {
    const s = new SiegeSoldier(this.art!, enemy); s.setFar(this.far); this.scene.add(s.root)
    this.men.push({ s, x, z, vx: 0, vz: 0, flag: this.flag(n), side: enemy ? 1 : -1 })
  }

  actor() {
    const tris = (this.far ? [this.art!.far, this.art!.rifleFar] : [this.art!.near, this.art!.rifle]).reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0)
    return {
      gaits: this.view === 'room' ? ['tour'] : ([...SOLDIER_GAITS] as string[]), actions: this.view === 'room' ? [] : ([...SOLDIER_ACTIONS] as string[]),
      labels: SOLDIER_LABELS, gears: {} as Record<string, number>, stats: { vertices: 0, bones: this.art!.names.length },
      note: this.view === 'room' ? `${Math.round(this.r.info.render.triangles / 1000)}k triangles · game camera` : `${Math.round(tris).toLocaleString()} triangles with rifle · ${this.art!.names.length} bones · game camera; real game sizes along the bottom`,
    }
  }
  setTeam(_i: number): void { /* both sides are always on show */ }

  private restart(): void {
    this.t = 0; this.dead = false; this.next = 1; this.shots.clear()
    this.men.forEach((m, i) => {
      m.vx = m.vz = 0
      if (this.view === 'soldier') { m.x = (m.side * APART) / 2; m.z = 0 } else if (i === 0) { [m.x, m.z] = TOUR[0] }
      m.s.reset(m.x, m.z, this.view === 'room' ? [Math.PI, -2.2, 0.9][i] : keysAt(this.gait as SoldierGait, 0).aim)
    })
  }
  setGait(g: string): void {
    this.finish('interrupted')
    this.gait = (this.view === 'room' ? ['tour'] : (SOLDIER_GAITS as readonly string[])).includes(g) ? g : 'idle'
    if (this.dead) this.restart()
    this.t = 0; this.next = 1
    this.onState()
  }
  act(verb: string): Promise<string> {
    if (this.view === 'room' || !(SOLDIER_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
    if (this.dead) this.restart()
    this.finish('interrupted')
    this.acting = verb; this.actT = 0; this.shotAt = 0
    for (const m of this.men) {
      const a = m.s.motion.aim, fx = Math.sin(a), fz = Math.cos(a)
      if (verb === 'reload') m.s.reload()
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
    const shooting = this.acting === 'attack'
    if (this.acting) {
      const was = this.actT; this.actT += dt
      if (this.acting === 'hit' && was < 0.8 && this.actT >= 0.8) for (const m of this.men) { const a = m.s.motion.aim + Math.PI / 2; this.strike(m, Math.sin(a), Math.cos(a)) } // then one from the side
    }
    const fire = shooting && this.actT >= this.shotAt && this.actT < ACTION_S.attack - 0.3 && this.men[0].s.ready
    if (fire) this.shotAt = this.actT + SHOT_S
    this.men.forEach((m, i) => {
      let k = { x: 0, z: 0, aim: m.s.motion.aim, sprint: false as boolean | undefined }
      if (!this.dead) {
        if (this.view === 'soldier') k = { sprint: false, ...keysAt(this.gait as SoldierGait, this.t) }
        else if (i === 0 && this.gait === 'tour') { const q = tourKeys(m.x, m.z, this.next); this.next = q.next; const a = m.s.motion.aim, d = Math.atan2(Math.sin(q.keys.aim - a), Math.cos(q.keys.aim - a)); k = { ...q.keys, aim: a + d * (1 - Math.exp(-dt * 7)), sprint: false } }
        else if (i === 1) { const h = this.men[0]; if (Math.hypot(h.x - m.x, h.z - m.z) < 9) k.aim = Math.atan2(h.x - m.x, h.z - m.z) }
      }
      walkStep(m, dt, k.x, k.z, k.aim, k.sprint ? MOVE.sprint : undefined)
      if (fire) m.s.shot()
      m.s.update(dt, m.x, m.z, m.vx, m.vz, k.aim, { sprint: k.sprint, firing: shooting })
      if (fire) { const b = m.s.barrel, p = m.s.muzzle; this.shots.fire(p.x, p.y, p.z, b.x, b.z, this.view === 'room' ? shotWay(p.x, p.z, b.x, b.z, 12) : 7) }
      const carry = this.view === 'room' ? (i === 0 ? this.gait === 'tour' && HAS_FLAG(this.next) : i === 2) : this.acting === 'carry'
      m.flag.root.visible = carry
      if (carry) { const a = m.s.motion.body, v = Math.hypot(m.vx, m.vz), bx = -Math.sin(a), bz = -Math.cos(a); m.flag.update('carried', m.x + bx * 0.26, 0.98, m.z + bz * 0.26, v > 0.5 ? -m.vx : bx + 0.4, v > 0.5 ? -m.vz : bz, this.t, dt) }
    })
    for (const e of this.extra) { e.flag.root.visible = e.state !== 'planted' || !(this.gait === 'tour' && HAS_FLAG(this.next)); e.flag.update(e.state, e.x, e.state === 'planted' ? 0.2 : 0, e.z, e.dx, e.dz, this.t, dt) }
    this.shots.update(dt, (x, y, z, dx, dz) => { if (this.view === 'room') this.shots.spray(x, y, z, -dx, -dz, 'spark') })
    if (this.acting && this.actT >= ACTION_S[this.acting as SoldierAction]) { this.finish('done'); this.onState() }
  }

  private draw(): void {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500, dpr = Math.min(2, window.devicePixelRatio || 1), r = this.r
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h) }
    const room = this.view === 'room', whole = room && this.gait !== 'tour', a = this.men[0]
    // the camera stays on the soldier, as in the game; the whole room stands still
    const x = whole ? 3 : room ? a.x : (a.x + this.men[1].x) / 2, z = whole ? 0 : room ? a.z : (a.z + this.men[1].z) / 2
    this.cx = x; this.cz = z; this.light.follow(x, z)
    r.setScissorTest(true); r.clear()
    const shot = (X: number, Y: number, W: number, H: number, px: number) => { r.setViewport(X, Y, W, H); r.setScissor(X, Y, W, H); aimCamera(this.cam, this.cx, this.cz, W, H, px); r.render(this.scene, this.cam) }
    if (room) { shot(0, 0, w, h, whole ? Math.min(w / 31, h / 20) : GAME_PX[1]); return }
    const row = Math.round(Math.min(130, h * 0.26)), half = Math.floor(w / 2)
    r.shadowMap.autoUpdate = true; shot(0, row + 2, w, h - row - 2, Math.min(CLOSE, w / 6.5))
    r.shadowMap.autoUpdate = false; shot(0, 0, half - 1, row, GAME_PX[0]); shot(half + 1, 0, w - half - 1, row, GAME_PX[1])
    r.shadowMap.autoUpdate = true
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.finish('interrupted')
    this.shots.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && this.art && m.geometry !== this.art.rifle.geometry && m.geometry !== this.art.rifleFar.geometry) m.geometry.dispose() })
    if (this.mats) for (const m of Object.values(this.mats)) { const k = m as THREE.MeshStandardMaterial; k.map?.dispose(); k.normalMap?.dispose(); k.dispose() }
    this.r.dispose()
    this.canvas.remove()
  }
}
