// The ground, the nests and the camp's machine of The Diggings in the Menagerie, seen by the game's own camera in its own
// light (docs/art/nexin-siege.md "Bug Hunt", step A2): walk from thing to thing, damage it a step at a time, mend it, let
// it work. The two real game sizes run along the bottom. A rifleman and the scuttlers give the size.
import * as THREE from 'three'
import { SiegeSoldier, loadSoldier } from './siegeSoldier'
import { GAME_PX, SiegeLight, aimCamera, kitMeshes, loadKit, type KitMaterials } from './siegeKit'
import { buildBase, ground, newKit } from './siegeKitGeometry'
import { causeways, seenOnly } from './siegeKitEarth'
import { ammoBox, gatePosts } from './siegeKitPlant'
import { SINK_IN, SiegeEarth, SoftPrints, loadEarth, type EarthArt } from './siegeEarth'
import { DIG_S as SURGE_S, NestWorks } from './siegeNestWorks'
import { CreaturePack, loadScuttler, type CreatureArt } from './siegeCreaturePack'
import { SiegeGrit } from './siegeGrit'
import { SiegeBlasts } from './siegeArtBlasts'
import { WorkSounds } from './siegeWorkSounds'
import { DIG_ACTIONS, DIG_AT, DIG_GATE, DIG_LABELS, DIG_LAND, DIG_PLACES, DIG_PLAN, DIG_S, DIG_VIEW, RUN_V, runAt, type DigAction, type DigPlace } from './siegeDiggingsScript'

const STEP = 1 / 60
/** health at each press of "damage" */
const HEALTH = [1, 0.6, 0.3, 0] as const 
export class SiegeDiggingsStage {
  readonly canvas: HTMLCanvasElement
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(); private light: SiegeLight
  private grit = new SiegeGrit(); private prints = new SoftPrints(); private sounds = new WorkSounds(); private blasts = new SiegeBlasts()
  private mats: KitMaterials | null = null; private earthArt: EarthArt | null = null; private earth: SiegeEarth | null = null; private works: NestWorks | null = null
  private art: CreatureArt | null = null; private pack: CreaturePack | null = null; private man: SiegeSoldier | null = null
  private raf = 0; private last = 0; private owed = 0; private t = 0; private run = 0; private foot = 0; private tris = 0
  private place: DigPlace = 'ground'; private acting: DigAction | null = null; private actT = 0; private done: ((r: string) => void) | null = null
  private cx = 25; private cz = 11; private wide = 15
  private step = { mouth: 0, core: 0, generator: 0, pillar: 0 }; private open = false; private dug = -1; private climbs: number[] = []
  onState: () => void = () => {}

  constructor(private host: HTMLElement, private far: boolean, private clock: () => number = () => performance.now()) {
    this.r = new THREE.WebGLRenderer({ antialias: true }); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.NoToneMapping; this.r.autoClear = false
    this.canvas = this.r.domElement; this.scene.background = new THREE.Color('#4a3e34'); this.light = new SiegeLight(this.scene, 14); this.scene.add(this.grit.root, this.prints.mesh, this.blasts.root); host.prepend(this.canvas)
  }
  async load(): Promise<void> {
    // the rifleman is private art: without him everything still stands here
    const [mats, earth, art, man] = await Promise.all([loadKit(), loadEarth(), loadScuttler(), loadSoldier().catch(() => null)])
    this.mats = mats; this.earthArt = earth; this.art = art; this.earth = new SiegeEarth(DIG_LAND, mats, earth)
    const k = newKit(); ground(k, -30, -30, 80, 80); buildBase(k, DIG_PLAN, [{ kind: 'crate', x: 13, z: 9 }, { kind: 'crate', x: 35, z: 22 }, { kind: 'tanks', x: 41, z: 16 }])
    causeways(k, DIG_LAND); gatePosts(k, ...DIG_GATE); ammoBox(k, 18.6, 4.65); seenOnly(k); this.tris = Math.round(Object.values(k).reduce((a, m) => a + m.pos.length / 9, 0)); this.scene.add(kitMeshes(k, this.earth.kit))
    this.works = new NestWorks(mats, this.earth, this.grit); this.works.onEvent = (w, x, z) => this.sounds.event(w, x - this.cx, z - this.cz); this.scene.add(this.works.root)
    this.works.onBlast = (x, z, r) => this.blasts.blast(x, z, r)
    this.pack = new CreaturePack(art); if (this.far) this.pack.nearMost = 0
    this.pack.warm(4); this.scene.add(this.pack.root); this.pack.onDust = (what, x, z) => { if (what === 'rim') this.grit.puff(x, z, 0.5, 0.4, 0.8, 0.2) }
    if (man) { this.man = new SiegeSoldier(man, false); this.man.setKit('rifleman'); this.man.setFar(this.far); this.scene.add(this.man.root); this.man.reset(20, 12, 0) }
    this.say(); this.last = this.clock(); this.loop()
  }
  actor() { return { gaits: [...DIG_PLACES] as string[], actions: [...DIG_ACTIONS] as string[], labels: DIG_LABELS as Record<string, string>, gears: {} as Record<string, number>, stats: { vertices: 0, bones: 0 }, note: `this corner: ${this.tris.toLocaleString()} triangles · game camera; real game sizes along the bottom` } }
  setTeam(_i: number): void { /* nothing here has a side */ }
  setGait(g: string): void {
    this.finish('interrupted'); this.place = (DIG_PLACES as readonly string[]).includes(g) ? (g as DigPlace) : 'ground'; [this.cx, this.cz, this.wide] = DIG_VIEW[this.place]; this.t = 0
    this.pack?.clear(); this.climbs = []; const m = this.man; if (m) { const [x, z] = this.stand(); m.reset(x, z, 0) }
    this.onState()
  }
  /** where the rifleman stands for size */
  private stand(): [number, number] { const v = DIG_VIEW[this.place]; return this.place === 'ground' ? [20, 12] : this.place === 'gate' ? [18.5, 7] : [v[0] + (this.place === 'generator' ? 3 : 2), v[1] + (this.place === 'generator' ? 2.4 : 1.3)] }
  act(verb: string): Promise<string> {
    if (!(DIG_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
    this.sounds.wake(); this.finish('interrupted'); this.acting = verb as DigAction; this.actT = 0
    const p = this.place, s = this.step, w = this.works!
    if (verb === 'hurt') {
      if (p === 'mouth' || p === 'core' || p === 'generator') { s[p] = Math.min(3, s[p] + 1); if (p === 'core') this.open = true }
      if (p === 'pillar') { const a = s.pillar++ * 1.7; w.rammed('pillar', Math.sin(a), Math.cos(a)) }
      if (p === 'surge') this.dug = -1
    } else if (verb === 'mend') { if (p === 'mouth' || p === 'core' || p === 'generator') s[p] = 0; if (p === 'core') { this.open = false; w.gone('core') } if (p === 'pillar') { s.pillar = 0; w.gone('pillar') } if (p === 'surge') this.dug = -1 }
    else { if (p === 'mouth' && s.mouth < 3) { w.stir('mouth'); this.climbs = [1, 1.9] } if (p === 'core') this.open = !this.open || s.core > 0; if (p === 'surge') this.dug = 0 }
    this.say(); this.onState(); return new Promise((ok) => { this.done = ok })
  }
  private finish(r: string): void { const d = this.done; this.done = null; this.acting = null; d?.(r) }
  get state() { return { gait: this.place, acting: this.acting, dead: false } }

  private say(): void {
    const w = this.works!, s = this.step, A = DIG_AT
    w.mouth('mouth', A.mouth[0], A.mouth[1], HEALTH[s.mouth], true); w.mouth('hole', A.hole[0], A.hole[1], 1); w.core('core', A.core[0], A.core[1], HEALTH[s.core], this.open); w.generator('generator', A.generator[0], A.generator[1], HEALTH[s.generator])
    w.surge('surge', A.surge[0], A.surge[1], Math.max(0, Math.min(SURGE_S, this.dug)), this.dug >= SURGE_S); w.pillar('pillar', A.pillar[0], A.pillar[1])
  }
  private loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(this.clock()) }
  frame(now: number): void { this.owed = Math.min(0.25, this.owed + Math.max(0, (now - this.last) / 1000)); this.last = now; for (; this.owed > STEP - 1e-4; this.owed -= STEP) this.tick(STEP); this.draw() }
  private tick(dt: number): void {
    this.t += dt; if (this.acting) { this.actT += dt; if (this.actT >= DIG_S[this.acting]) { this.finish('done'); this.onState() } }
    if (this.dug >= 0) { this.dug += dt; if (this.dug > SURGE_S + 6) this.dug = -1 }
    this.say(); const w = this.works!, p = this.pack!, [mx, mz] = DIG_AT.mouth
    this.climbs = this.climbs.filter((c, i) => { if (this.actT < c) return true; const a = i ? 2.2 : 0.7, d = this.art!.rig.clips.hole; p.climb(`c${c}`, mx + Math.sin(a) * d, mz + Math.cos(a) * d, Math.PI / 2 - a); return false })
    const m = this.man
    if (m) {
      if (this.place === 'ground') {
        const a = runAt(this.run); this.run += RUN_V * dt; const b = runAt(this.run), e = 1 - Math.exp(-dt * 5); this.cx += (b.x - this.cx) * e; this.cz += (b.z - this.cz) * e; const vx = (b.x - a.x) / dt, vz = (b.z - a.z) / dt, face = Math.atan2(vx, vz); m.update(dt, b.x, b.z, vx, vz, face, { firing: false })
        const deep = this.earth!.depth(b.x, b.z) > 0.05, metal = DIG_LAND.metal(Math.floor(b.x), Math.floor(b.z)); m.root.position.y = deep ? -SINK_IN : 0
        if (Math.floor(this.run / 0.85) !== this.foot) { this.foot = Math.floor(this.run / 0.85); const s = this.foot % 2 ? 0.11 : -0.11, c = Math.cos(face), q = Math.sin(face); this.sounds.boot(deep ? 'soft' : metal ? 'metal' : 'firm', b.x - this.cx, b.z - this.cz); if (deep) { this.prints.step(b.x + c * s, b.z - q * s, face); this.grit.kick(b.x + c * s, b.z - q * s, -q, -c, 2, 0.9, 0.028) } }
      } else { const [x, z] = this.stand(), v = DIG_VIEW[this.place]; m.update(dt, x, z, 0, 0, Math.atan2(v[0] - x, v[1] - z), { firing: false }); m.root.position.y = 0 }
    }
    w.update(dt); p.update(dt); this.grit.update(dt); this.blasts.update(dt); this.prints.update(dt); const g = DIG_AT.generator
    this.sounds.engine(this.step.generator, Math.hypot(g[0] - this.cx, g[1] - this.cz)); this.sounds.dig(this.dug >= 0 && this.dug < SURGE_S ? this.dug / SURGE_S : 0, Math.hypot(DIG_AT.surge[0] - this.cx, DIG_AT.surge[1] - this.cz)); this.sounds.update(dt)
  }
  private draw(): void {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500, dpr = Math.min(2, window.devicePixelRatio || 1), r = this.r
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h) }
    this.light.follow(this.cx, this.cz); r.setScissorTest(true); r.clear()
    const shot = (X: number, Y: number, W: number, H: number, px: number) => { r.setViewport(X, Y, W, H); r.setScissor(X, Y, W, H); aimCamera(this.cam, this.cx, this.cz, W, H, px, 0.35); r.render(this.scene, this.cam) }
    const row = Math.round(Math.min(220, h * 0.34)), half = Math.floor(w / 2)
    r.shadowMap.autoUpdate = true; shot(0, row + 2, w, h - row - 2, Math.min(150, w / this.wide, (h - row) / (this.wide * 0.55)))
    r.shadowMap.autoUpdate = false; shot(0, 0, half - 1, row, GAME_PX[0]); shot(half + 1, 0, w - half - 1, row, GAME_PX[1]); r.shadowMap.autoUpdate = true
  }
  dispose(): void {
    cancelAnimationFrame(this.raf); this.finish('interrupted'); this.sounds.dispose(); this.works?.dispose(); this.grit.dispose(); this.blasts.dispose(); this.prints.dispose(); this.earth?.dispose(); this.man?.root.removeFromParent(); this.pack?.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
    if (this.art) { for (const g of [this.art.near, this.art.far, this.art.shadow]) g.dispose(); this.art.map.dispose(); this.art.normal.dispose() }
    if (this.earthArt) for (const t of Object.values(this.earthArt)) t.dispose()
    if (this.mats) for (const m of Object.values(this.mats)) { const k = m as THREE.MeshStandardMaterial; k.map?.dispose(); k.normalMap?.dispose(); k.dispose() }
    this.r.dispose(); this.canvas.remove()
  }
}
