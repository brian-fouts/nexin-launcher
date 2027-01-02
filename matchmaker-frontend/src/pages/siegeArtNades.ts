// Nexin Siege in the Menagerie: both grenades, the smoke's cloud and the repelling pulse (docs/art/nexin-siege.md step
// 6c), seen by the game's own camera in its own light: everything happens twice at once, on steel at the left and on
// earth at the right, with both again at the real game sizes along the bottom.
import * as THREE from 'three'
import { SiegeSoldier, loadSoldier, type SoldierArt } from './siegeSoldier'
import { GAME_PX, SiegeLight, aimCamera, kitMeshes, loadKit, type KitMaterials } from './siegeKit'
import { THROW_OUT, type GrenadeName, type SoldierClass } from './siegeArtGuns'
import { GRENADE, SiegeBlasts, SiegeFlyers } from './siegeArtBlasts'
import { SiegeDebris } from './siegeArtDebris'
import { SiegeBuilts, loadBuilt } from './siegeKitBuilt'
import { SUPPLY_KINDS, SiegeSupplies, loadSupplies } from './siegeArtSupplies'
import { SiegePulses } from './siegeArtPulse'
import { SiegeSmoke } from './siegeArtSmoke'
import { SiegeShots } from './siegeArtShots'
import { CLOUD, NADE_ACTIONS, NADE_LABELS, NADE_S, PULSE, WALL_Z, cloudR, thrownAt, type NadeAction } from './siegeArtScript'
import { buildBase, ground, newKit } from './siegeKitGeometry'
import { bends } from './siegeKitShimmer'

const STEP = 1 / 60, SIDE = 5
type Man = { s: SiegeSoldier; x: number; z: number; vx: number; vz: number }

export class SiegeNadeStage {
  readonly canvas: HTMLCanvasElement
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(); private light: SiegeLight
  private shots = new SiegeShots(); private blasts = new SiegeBlasts(); private flyers = new SiegeFlyers(this.blasts); private smoke = new SiegeSmoke(); private pulses = new SiegePulses(); private debris = new SiegeDebris()
  private art: SoldierArt | null = null; private mats: KitMaterials | null = null
  private men: Man[] = []; private builts: SiegeBuilts | null = null; private lying: SiegeSupplies | null = null; private hurt = 1; private air: Record<GrenadeName, THREE.Mesh>[] = []
  private raf = 0; private last = 0; private owed = 0; private t = 0; private actT = 0
  private gait = 'show'; private acting: NadeAction | null = null; private done: ((r: string) => void) | null = null
  onState: () => void = () => {}
  constructor(private host: HTMLElement, private far: boolean, private clock: () => number = () => performance.now()) {
    this.r = new THREE.WebGLRenderer({ antialias: true }); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.NoToneMapping; this.r.autoClear = false
    this.canvas = this.r.domElement; this.scene.background = new THREE.Color('#4a3e34'); this.light = new SiegeLight(this.scene, 16); this.smoke.low = far
    this.scene.add(this.shots.root, this.blasts.root, this.smoke.root, this.pulses.root, this.debris.root)
    this.flyers.onBounce = (x, y, z, dx, dz) => { this.debris.chip(x, y, z, dx, dz, x < 0); this.blasts.puff(x, y, z, 0.16, x < 0 ? 0.6 : 1.1, 0.4, 0.3, true) }
    host.prepend(this.canvas)
  }
  async load(): Promise<void> {
    const [art, mats, built, lying] = await Promise.all([loadSoldier(), loadKit(), loadBuilt(), loadSupplies()]); this.lying = new SiegeSupplies(lying); this.scene.add(this.lying.root); this.builts = new SiegeBuilts(built, this.blasts); this.scene.add(this.builts.root); this.builts.onPlate = (x, y, z, dx, dz) => this.debris.drop(x, y, z, dx, dz); this.art = art; this.mats = mats; for (const k of ['ground', 'floor', 'steel'] as const) bends(mats[k])
    const k = newKit(); ground(k, -40, -34, 40, 34); buildBase(k, Array.from({ length: 60 }, (_, i) => (i === 30 + WALL_Z - 1 ? '#'.repeat(80) : '.'.repeat(40) + ' '.repeat(40))), [], -40, -30); this.scene.add(kitMeshes(k, mats))
    for (let i = 0; i < 4; i++) { const s = new SiegeSoldier(art, i > 1); s.setKit('rifleman'); s.setFar(this.far); this.scene.add(s.root); this.men.push({ s, x: 0, z: 0, vx: 0, vz: 0 }) }
    const one = (n: GrenadeName) => { const a = art.arms[n]!.near, m = new THREE.Mesh(a.geometry, a.material); m.matrixAutoUpdate = false; m.castShadow = true; m.visible = false; this.scene.add(m); return m }
    for (let i = 0; i < 2; i++) this.air.push({ 'grenade-frag': one('grenade-frag'), 'grenade-smoke': one('grenade-smoke') })
    this.restart(); this.last = this.clock(); this.loop()
  }
  actor() { return { gaits: ['show'] as string[], actions: [...NADE_ACTIONS] as string[], labels: NADE_LABELS, gears: {} as Record<string, number>, stats: { vertices: 0, bones: this.art!.names.length }, note: 'left on steel, right on earth · game camera; real game sizes along the bottom' } }
  setTeam(_i: number): void { /* both sides are always on show */ }
  get state() { return { gait: this.gait, acting: this.acting as string | null, dead: false } }
  setGait(g: string): void { this.finish('interrupted'); this.gait = g === 'show' ? g : 'idle'; this.restart(); this.onState() }
  act(verb: string): Promise<string> {
    if (!(NADE_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
    this.finish('interrupted'); this.acting = verb as NadeAction; this.restart()
    if (verb === 'frag' || verb === 'smoke') for (const i of [0, 1]) this.men[i].s.throws(verb === 'frag' ? 'grenade-frag' : 'grenade-smoke')
    this.onState(); return new Promise((ok) => { this.done = ok })
  }
  private finish(r: string): void { const d = this.done; this.done = null; this.acting = null; d?.(r) }
  private restart(): void {
    this.actT = 0; this.hurt = 1; this.builts?.clear(); this.shots.clear(); this.blasts.clear(); this.flyers.clear(); this.smoke.clear(); this.pulses.clear(); this.debris.clear(); this.smoke.sight(null); this.lying?.clear()
    if (!this.acting) for (const o of [-SIDE, SIDE]) SUPPLY_KINDS.forEach((kind, i) => this.lying?.set(`${o}${kind}`, { kind, x: o + 0.35 + i * 0.85, y: 1.9 })) // what lies in buildings, packed
    this.men.forEach((m, i) => {
      const p = this.acting === 'pulse', cls: SoldierClass = p && i === 0 ? 'heavy' : i === 1 && p ? 'medic' : 'rifleman', [x, z, a] = this.place(i)
      m.s.setKit(cls); m.x = x; m.z = z; m.vx = m.vz = 0; m.s.reset(x, z, a)
    })
  }
  /** where each stands, and the way he points */
  private place(i: number): [number, number, number] {
    const o = i % 2 ? SIDE : -SIDE
    if (this.acting === 'pulse') return i < 2 ? [o, 1, Math.PI] : [o, -3.2, 0]
    if (this.acting === 'inside') return i < 2 ? [o, 0, Math.PI * 0.75] : [o + 2.9, -1.2, -Math.PI / 2]
    return i < 2 ? [o - 0.3, 3, Math.PI] : [o + 4.2, -1, -Math.PI / 2]
  }
  private loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(this.clock()) }
  /** plays up to `now` (ms) in the game's own 60 steps a second, then draws */
  frame(now: number): void { this.owed = Math.min(0.25, this.owed + Math.max(0, (now - this.last) / 1000)); this.last = now; for (; this.owed > STEP - 1e-4; this.owed -= STEP) this.step(STEP); this.draw() }

  private step(dt: number): void {
    this.t += dt; const a = this.acting, was = this.actT; if (a) this.actT += dt
    const t = this.actT, at = (s: number) => was < s && t >= s, T = t - THROW_OUT
    for (const i of [0, 1]) {
      const o = i ? SIDE : -SIDE, g = this.air[i]; for (const m of Object.values(g)) m.visible = false
      const fly = (kind: GrenadeName, x: number, y: number, z: number, id = 'g') => { g[kind].visible = true; this.flyers.grenade(`${id}${i}`, x, y, z, g[kind].matrix, kind) }
      const lie = (kind: GrenadeName, x: number, z: number, turn: number) => { g[kind].visible = true; g[kind].matrix.compose(V.set(x, 0.17, z), Q.setFromEuler(E.set(kind === 'grenade-smoke' ? Math.PI / 2 : 0.35, 0.5, turn)), S.setScalar(GRENADE)); this.blasts.under(x, z, 0, 0.3) }
      if (!a) { if (this.gait === 'show') { lie('grenade-frag', o - 0.55, 0.8, 0); lie('grenade-smoke', o + 0.5, 0.8, 0.7) } continue }
      const end = thrownAt(1.5 + 0.35, a === 'smoke')
      if (a === 'frag' && T >= 0) { const p = thrownAt(T, false); if (T < 1.5) fly('grenade-frag', o + p.x, p.y, p.z); else if (at(THROW_OUT + 1.5)) this.blast(o + p.x, p.z, i) }
      if (a === 'smoke' && T >= 0) { const p = thrownAt(T, true); if (T < 1.85) fly('grenade-smoke', o + p.x, p.y, p.z); else { const age = T - 1.85; if (age < CLOUD.s) this.cloud(i, o + end.x, end.z, age) } }
      if (a === 'inside') this.cloud(i, o + 0.6, -0.4, t, NADE_S.inside - 1.2)
      if (a === 'pulse') { // somebody's grenade comes at him; he throws it back
        const k = Math.min(1, t / 0.9), b = t - 0.9
        if (b < 0) fly('grenade-frag', o + 0.3, 0.2 + 2.2 * k * (1 - k) * 1.6, -3 + 2.3 * k)
        else if (b < 0.75) { fly('grenade-frag', o + 0.3 + b * 0.8, Math.max(0, 0.2 + 2.2 * b - 5 * b * b), Math.max(WALL_Z + 0.2, -0.7 - 7 * b)); if (at(0.9)) { const x = o, z = 1; this.men[i].s.pulses(); this.pulses.pulse(x, z, PULSE.r, PULSE.s, this.way(x, z), (q) => q < 0); this.debris.blow(x, z, PULSE.r, (q) => q < 0, this.way(x, z)); this.flyers.flung(o + 0.3, -0.7); this.blasts.puff(o + 0.3, 0.4, -0.7, 0.2, i ? 1.15 : 0.66, 0.5, 0.25, true); this.men[i + 2].s.jolt(0, -1) } }
        else if (at(1.65)) this.blast(o + 0.9, WALL_Z + 0.2, i)
      }
    }
    if (a === 'inside') { const m = this.men[0]; this.smoke.sight(t < NADE_S.inside - 1.2 ? { x: m.x, z: m.z, r: CLOUD.sight } : null) }
    this.men.forEach((m, i) => {
      const [x, z, aim] = this.place(i), o = i % 2 ? SIDE : -SIDE; let vx = 0
      if (a === 'smoke' && i > 1 && t > 3) { const u = t - 3, w = x - 4.2 - 4.2 * Math.sin(u * 0.5 - Math.PI / 2); vx = -4.2 * 0.5 * Math.cos(u * 0.5 - Math.PI / 2); m.x = w; m.z = z } else { m.x = x; m.z = z }
      const age = a === 'smoke' ? T - 1.85 : a === 'inside' ? t : -1, c = a === 'smoke' ? { x: o + thrownAt(1.85, true).x, z: thrownAt(1.85, true).z } : { x: o + 0.6, z: -0.4 }, chokes = age > 0 && age < (a === 'inside' ? NADE_S.inside - 1.2 : CLOUD.s) && Math.hypot(m.x - c.x, m.z - c.z) < cloudR(age)
      m.s.update(dt, m.x, m.z, vx, 0, a || i < 2 ? aim : this.t * 0.8, { choking: chokes })
    })
    // what engineers build stands beside where the frag goes off, and answers it
    if (a === 'frag') for (const i of [0, 1]) { const o = i ? SIDE : -SIDE, e = thrownAt(1.5, false); this.builts!.set(`t${i}`, { kind: 'gun', x: o + e.x - 1.7, y: e.z + 0.5, a: 1.2, enemy: true, health: this.hurt }); this.builts!.set(`b${i}`, { kind: 'barricade', x: o + e.x + 1.2, y: e.z + 1.3, a: 1.57, enemy: true, health: this.hurt }) }
    this.builts!.update(dt); this.shots.update(dt); this.blasts.update(dt); this.flyers.update(dt); this.smoke.update(dt); this.pulses.update(dt); this.debris.update(dt)
    if (a && t >= NADE_S[a]) { this.finish('done'); this.restart(); this.onState() }
  }
  /** a wall stands along the back */
  private way = (_x: number, z: number) => (_dx: number, dz: number, max: number): number => (dz < 0 ? Math.min(max, (WALL_Z - z) / dz) : max)
  private cloud(i: number, x: number, z: number, age: number, s: number = CLOUD.s): void { if (age < s) this.smoke.set(`c${i}`, { x, z, r: cloudR(age), age, left: s - age }, this.way(x, z)) }
  private blast(x: number, z: number, i: number): void { const w = this.way(x, z); this.blasts.blast(x, z, 3, w, 0.09, i ? 'earth' : 'steel'); this.shots.splinters(x, z, 3, w); this.debris.burst(x, z, 3, !i, w); this.builts!.shake(x, z, 3, w); this.hurt = 0.6; for (const m of this.men) if (Math.hypot(m.x - x, m.z - z) < 3) m.s.jolt(m.x - x, m.z - z) }

  private draw(): void {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500, dpr = Math.min(2, window.devicePixelRatio || 1), r = this.r
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h) }
    r.setScissorTest(true); r.clear(); this.light.follow(0, 0)
    const shot = (X: number, Y: number, W: number, H: number, px: number, x: number, z: number) => { r.setViewport(X, Y, W, H); r.setScissor(X, Y, W, H); aimCamera(this.cam, x, z, W, H, px); r.render(this.scene, this.cam) }
    const row = Math.round(Math.min(230, h * 0.42)), half = Math.floor(w / 2), z = this.acting ? -0.5 : 0.6
    r.shadowMap.autoUpdate = true; shot(0, row + 2, w, h - row - 2, this.acting ? Math.min(w / 19, (h - row) / 7.6) : Math.min(118, w / 14), 0, z)
    r.shadowMap.autoUpdate = false; shot(0, 0, half - 1, row, GAME_PX[0], 0, z); shot(half + 1, 0, w - half - 1, row, GAME_PX[1], SIDE, z); r.shadowMap.autoUpdate = true
  }
  dispose(): void {
    cancelAnimationFrame(this.raf); this.finish('interrupted'); for (const o of [this.shots, this.blasts, this.smoke, this.pulses, this.debris]) o.dispose(); this.builts?.dispose()
    const shared = Object.values(this.art?.arms ?? {}).flatMap((a) => [a.near.geometry, a.far.geometry])
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && !shared.includes(m.geometry)) m.geometry.dispose() })
    if (this.mats) for (const m of Object.values(this.mats)) { const k = m as THREE.MeshStandardMaterial; k.map?.dispose(); k.normalMap?.dispose(); k.dispose() }
    this.r.dispose(); this.canvas.remove()
  }
}
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3()
