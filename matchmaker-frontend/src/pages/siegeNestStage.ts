// The creatures of The Diggings in the Menagerie, seen by the game's own camera in the game's own light, beside a
// rifleman for size (docs/art/nexin-siege.md "Bug Hunt", step A1). It takes the 3D view's place on the page as
// siegeArtStage.ts does; the two real game sizes run along the bottom. Detail "Low" shows the far model.
import * as THREE from 'three'
import { SiegeSoldier, loadSoldier } from './siegeSoldier'
import { GAME_PX, SiegeLight, aimCamera, kitMeshes, loadKit, type KitMaterials } from './siegeKit'
import { buildBase, ground, newKit } from './siegeKitGeometry'
import { MOUTH, mouth } from './siegeKitNest'
import { CreaturePack, loadDelver, loadTender, loadPlateback, loadScuttler, loadMoundjaw, loadSlinger, type CreatureArt } from './siegeCreaturePack'
import { SiegePlateHits } from './siegePlateHits'
import { SiegeGrit } from './siegeGrit'
import { SiegeBlasts } from './siegeArtBlasts'
import { SiegeLumps } from './siegeLumps'
import type { SlingerMotion } from './siegeSlinger'
import { SiegeMounds } from './siegeMounds'
import { SiegeShimmers, bends } from './siegeKitShimmer'
import { NestSounds } from './siegeNestSounds'
import { ACTION_S, BRAKE, HUNT, MOUNDJAW_SHOW, PACK, SCUTTLER_SHOW, SLINGER_SHOW, SNAP_AT, TENDER_SHOW, THROW, TOO_NEAR, UNDER, drive, eight, leg, loopR, packPlace, shimmerAt, spread, type Mover, type NestShow } from './siegeNestScript'
import { PLATEBACK_ACTION_S, PLATEBACK_SHOW, WALL, charge, rush, turnTo } from './siegePlatebackScript'
import { SCRAPE_S } from './siegePlateback'
import { DELVER_SHOW, PAIR, ROUND, goRound, paceAt, round, turnRound } from './siegeDelverScript'
import { TendCast, WALK_S, besideHurt, tending, HURT } from './siegeTendShow'

const STEP = 1 / 60, CLOSE = 190
/** where things stand: the hole, the rifleman, a crate to eat */
const HOLE = { x: 0.6, z: -3.9 }, MAN = { x: 1.25, z: -0.1 }, CRATE = { x: -1.5, z: 0.35 }
/** steel floor west of here and earth east of it, in strips: it must be seen on both */
const strip = (x: number) => (((Math.floor(x / 6) % 2) + 2) % 2 === 0 ? ' ' : '.')
export const onSteel = (x: number): boolean => strip(Math.floor(x + 2)) === '.'

export class SiegeNestStage {
  readonly canvas: HTMLCanvasElement
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera()
  private light: SiegeLight
  private grit = new SiegeGrit(); private plates = new SiegePlateHits(); private blasts = new SiegeBlasts(); private lumps = new SiegeLumps(); private show: NestShow; private mounds: SiegeMounds | null = null; private shimmers = new SiegeShimmers(); private cast: TendCast | null = null
  private sounds = new NestSounds()
  private art: CreatureArt | null = null; private mats: KitMaterials | null = null; private pack: CreaturePack | null = null
  private man: SiegeSoldier | null = null
  private me: Mover = { x: 0, z: 0, vx: 0, vz: 0, face: 0 }
  private many: Mover[] = Array.from({ length: PACK }, () => ({ x: 0, z: 0, vx: 0, vz: 0, face: 0 }))
  private raf = 0; private last = 0; private owed = 0; private t = 0; private run = 0; private stopN = 0; private turn = 0
  private gait = ''; private acting: string | null = null; private actT = 0; private dead = false; private bitten = false; private thrown = 0; private foe = { x: 0, z: 0 }
  private beside: CreaturePack | null = null; private block: THREE.Object3D | null = null; private from = { x: 0, z: 0 }
  private cx = 0; private cz = 0; private wide = 1; private presses = 0
  private done: ((r: string) => void) | null = null
  onState: () => void = () => {}

  constructor(private host: HTMLElement, private kind: 'scuttler' | 'slinger' | 'moundjaw' | 'plateback' | 'tender' | 'delver', private far: boolean, private clock: () => number = () => performance.now()) {
    this.show = kind === 'tender' ? TENDER_SHOW : kind === 'delver' ? DELVER_SHOW : kind === 'plateback' ? PLATEBACK_SHOW : kind === 'moundjaw' ? MOUNDJAW_SHOW : kind === 'slinger' ? SLINGER_SHOW : SCUTTLER_SHOW
    this.r = new THREE.WebGLRenderer({ antialias: true })
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.NoToneMapping; this.r.autoClear = false
    this.canvas = this.r.domElement
    this.scene.background = new THREE.Color('#4a3e34')
    this.light = new SiegeLight(this.scene, 14)
    this.scene.add(this.grit.root, this.plates.mesh, this.blasts.root, this.lumps.root)
    this.grit.hole = (x, z) => Math.hypot(x - HOLE.x, z - HOLE.z) < MOUTH.hole
    host.prepend(this.canvas)
  }

  async load(): Promise<void> {
    // the rifleman is private art: without him the creature still stands here alone
    const big = this.kind === 'delver', [art, mats, man, small] = await Promise.all([big ? loadDelver() : this.kind === 'tender' ? loadTender() : this.kind === 'plateback' ? loadPlateback() : this.kind === 'moundjaw' ? loadMoundjaw() : this.kind === 'slinger' ? loadSlinger() : loadScuttler(), loadKit(), loadSoldier().catch(() => null), big ? loadScuttler() : null])
    this.art = art; this.mats = mats
    // the earth, with a real hole in it: the sheet is left out over the pit
    const sheet = newKit(); ground(sheet, -60, -50, 60, 50)
    const under = kitMeshes(sheet, mats); under.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = holed(m.material as THREE.MeshStandardMaterial); if (this.kind === 'moundjaw') bends(m.material) } }); this.scene.add(under)
    const k = newKit()
    buildBase(k, Array.from({ length: 72 }, () => Array.from({ length: 90 }, (_, i) => strip(i - 45 + 2)).join('')), [{ kind: 'crate', x: 0, z: 0 }].map((o) => ({ ...o, kind: 'crate' as const, x: 200, z: 200 })), -45, -36)
    const box = newKit(); buildBase(box, [' '], [{ kind: 'crate', x: 0, z: 0 }], CRATE.x - 0.5, CRATE.z - 0.5)
    mouth(box, HOLE.x, HOLE.z, 3)
    const floor = kitMeshes(k, mats); for (const o of [...floor.children]) if (o.name !== 'floor') o.removeFromParent()
    this.scene.add(floor, kitMeshes(box, mats))
    if (this.kind === 'plateback') { const w = newKit(); buildBase(w, Array.from({ length: WALL.long * 2 }, () => '#'), [], WALL.x - WALL.thick, WALL.z - WALL.long); this.block = kitMeshes(w, mats); this.block.visible = false; this.scene.add(this.block) }
    this.pack = new CreaturePack(art); if (this.far) this.pack.nearMost = 0
    this.pack.warm(PACK); this.scene.add(this.pack.root)
    if (this.kind === 'moundjaw') { this.mounds = new SiegeMounds(mats.ground, this.grit); this.scene.add(this.mounds.mesh); this.pack.mounds = this.mounds; this.mounds.onEvent = (what, x, z) => this.sounds.mound(what, x - this.cx, z - this.cz) }
    if (this.kind === 'tender') { this.cast = new TendCast(); await this.cast.load(this.scene, this.far) }
    this.pack.onStep = (x, z, v, n) => { if (big) { const m = this.pack!.motion('me')!; for (let l = 0; l < 8; l++) if ((m.landed >> l) & 1 && !onSteel(m.fx[l])) this.grit.puff(m.fx[l], m.fz[l], 0.34, 0.32, 0.7) } this.sounds.step(x - this.cx, z - this.cz, onSteel(x), v); if (v > 3 && n > 1 && !onSteel(x)) this.grit.puff(x, z + 0.05, 0.20, 0.20, 0.45) }
    this.lumps.onLand = (_id, x, z) => { this.sounds.splat(x - this.cx, z - this.cz); this.grit.puff(x, z, 0.3, 0.2, 0.5); if (Math.hypot(x - MAN.x, z - MAN.z) < 0.5) this.man?.hit(MAN.x - this.me.x, MAN.z - this.me.z) }
    this.sounds.heavy = big || this.kind === 'plateback'
    if (small) { this.beside = new CreaturePack(small); this.scene.add(this.beside.root) }
    this.pack.onDust = (what, x, z, a) => this.dust(what, x, z, a)
    if (man) { this.man = new SiegeSoldier(man, false); this.man.setKit('rifleman'); this.man.setFar(this.far); this.scene.add(this.man.root); this.man.reset(big ? PAIR.man.x : MAN.x, big ? PAIR.man.z : MAN.z, -1.2) }
    this.restart(); this.last = this.clock(); this.loop()
  }

  actor() {
    const n = (g: THREE.BufferGeometry) => Math.round((g.index?.count ?? 0) / 3)
    return {
      gaits: [...this.show.gaits], actions: [...this.show.actions], labels: this.show.labels, gears: {} as Record<string, number>, stats: { vertices: 0, bones: this.art!.rig.n },
      note: `${n(this.far ? this.art!.far : this.art!.near).toLocaleString()} triangles · ${this.art!.rig.n} bones ·${this.show.note && ` ${this.show.note} ·`} game camera; real game sizes along the bottom`,
    }
  }
  setTeam(_i: number): void { /* creatures have no side */ }

  private restart(): void {
    this.t = this.run = this.stopN = this.turn = 0; this.dead = this.bitten = false; this.pack!.clear(); this.grit.clear(); this.lumps.clear(); this.blasts.clear(); this.mounds?.clear(); this.shimmers.clear(); this.cast?.clear(); this.thrown = 0
    Object.assign(this.me, { x: 0, z: 0, vx: 0, vz: 0, face: 0.6 }); if (this.kind === 'delver') { const q = round(0); Object.assign(this.me, { x: q.x, z: q.z, face: q.a }) }
    this.many.forEach((m, i) => { const p = packPlace(i, 0); Object.assign(m, { x: p.x, z: p.z, vx: 0, vz: 0, face: i }) })
  }
  setGait(g: string): void {
    this.finish('interrupted'); this.gait = this.show.gaits.includes(g) ? g : 'idle'
    this.restart(); this.onState()
  }
  act(verb: string): Promise<string> {
    if (!this.show.actions.includes(verb)) return Promise.resolve('refused')
    this.sounds.wake(); this.finish('interrupted'); this.acting = verb; this.actT = 0; this.bitten = false
    const m = this.me, turn = (this.presses++ * 3 * Math.PI) / 4; this.cast?.clear()
    if (this.dead || this.gait === 'pack') { this.pack!.clear(); this.dead = false }
    m.vx = m.vz = 0; this.t = 0
    if (verb === 'climb') { // out over another side of the rim each time
      const d = this.art!.rig.clips.hole, a = turn + 0.3; this.pack!.clear(); Object.assign(m, { x: HOLE.x + Math.sin(a) * d, z: HOLE.z + Math.cos(a) * d, face: a }); this.pack!.climb('me', m.x, m.z, Math.PI / 2 - a)
    } else if (verb === 'throw') { const a = turn; Object.assign(m, { x: MAN.x - Math.sin(a) * 4.6, z: MAN.z - Math.cos(a) * 4.6, face: a }); this.aimAt(MAN.x, MAN.z); this.pack!.clear() }
    else if (verb === 'far' || verb === 'blast') { const a = this.presses % 2 ? -Math.PI / 2 : Math.PI / 2, k = verb === 'far' ? THROW : 9; Object.assign(m, { x: -Math.sin(a) * k / 2, z: 0.9, face: a }); this.aimAt(Math.sin(a) * k / 2, 0.9); this.pack!.clear() } // along the strips of steel and earth
    else if (verb === 'bite') { const a = turn; Object.assign(m, { x: MAN.x - Math.sin(a) * 2.6, z: MAN.z - Math.cos(a) * 2.6, face: a }); this.pack!.clear() } // it comes running at him
    else if (verb === 'snap') { const a = [Math.PI, 0.5, 0, Math.PI + 0.5][this.presses % 4]; Object.assign(m, { x: MAN.x - Math.sin(a) * 3.4, z: MAN.z - Math.cos(a) * 3.4, face: a }); this.pack!.clear() } // it comes under the earth, from the north or the south
    else if (verb === 'wall' || verb === 'miss') { const a = verb === 'wall' ? Math.PI / 2 : [Math.PI / 2, 2.2, -0.9, -Math.PI / 2][this.presses % 4]; Object.assign(m, verb === 'wall' ? { x: -0.3, z: WALL.z + 1.1, face: a } : { x: -Math.sin(a) * 4, z: 1 - Math.cos(a) * 3, face: a }); this.pack!.clear() } // its charge
    else if (verb === 'ram') { const a = [Math.PI / 2, 0, -Math.PI / 2, Math.PI][this.presses % 4]; Object.assign(m, { x: CRATE.x - Math.sin(a) * 1.72, z: CRATE.z - Math.cos(a) * 1.72, face: a }); this.pack!.clear() }
    else if (verb === 'mend' || verb === 'flinch') { const q = besideHurt(this.presses); Object.assign(m, { x: q.x, z: q.z, face: q.a }); this.pack!.clear() }
    else if (verb === 'gnaw') { const a = [Math.PI / 2, 0, -Math.PI / 2, Math.PI][this.presses % 4]; Object.assign(m, { x: CRATE.x - Math.sin(a) * 1.02, z: CRATE.z - Math.cos(a) * 1.02, face: a }); this.pack!.clear() }
    else { Object.assign(m, { x: 0, z: 0, face: turn }); this.pack!.clear() }
    this.onState()
    return new Promise((ok) => { this.done = ok })
  }
  private finish(r: string): void { const d = this.done; this.done = null; this.acting = null; d?.(r) }
  get state() { return { gait: this.gait, acting: this.acting, dead: this.dead } }

  private loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(this.clock()) }
  frame(now: number): void {
    this.owed = Math.min(0.25, this.owed + Math.max(0, (now - this.last) / 1000)); this.last = now
    for (; this.owed > STEP - 1e-4; this.owed -= STEP) this.step(STEP)
    this.draw()
  }

  private step(dt: number): void {
    const m = this.me, p = this.pack!, a = this.acting, was = this.actT
    this.t += dt; if (a) this.actT += dt
    if (!a && this.gait === 'pack') {
      this.many.forEach((q, i) => { const g = packPlace(i, this.t); drive(q, dt, g.x, g.z, g.top, true) }); spread(this.many, dt); this.many.forEach((q) => { around(q, MAN, 0.7); around(q, CRATE, 1.0); around(q, HOLE, 1.45) })
      this.many.forEach((q, i) => p.set(`p${i}`, { x: q.x, y: q.z, vx: q.vx, vy: q.vz, a: Math.PI / 2 - q.face }))
    } else if (!this.dead) {
      let look = false, gnaw = false, under = false, mend: { x: number; y: number; near: number } | null = null; const flee = !a && this.gait === 'flee', of = (n: number) => ({ x: HURT[n % HURT.length].x, y: HURT[n % HURT.length].z, near: HURT[n % HURT.length].near })
      const sling = this.kind === 'slinger' ? (p.motion('me') as SlingerMotion | null) : null
      if (a === 'bite') {
        const d = Math.hypot(MAN.x - m.x, MAN.z - m.z)
        if (this.actT < 0.5) drive(m, dt, MAN.x - ((MAN.x - m.x) / d) * 0.95, MAN.z - ((MAN.z - m.z) / d) * 0.95, 4.5, true)
        else { m.vx *= 0.7; m.vz *= 0.7; if (Math.hypot(m.vx, m.vz) < 0.1) m.vx = m.vz = 0 }
        if (was < 0.45 && this.actT >= 0.45) p.strike('me')
        const q = p.motion('me')
        if (q?.struck && !this.bitten) { this.bitten = true; this.sounds.bite(0, 0); this.man?.hit((MAN.x - m.x) / d, (MAN.z - m.z) / d) }
      } else if (a === 'throw' || a === 'far' || a === 'blast') {
        if (was < 0.5 && this.actT >= 0.5) this.draw1()
        if (a === 'blast') for (const [i, t] of [1.55, 1.8, 2.05].entries()) if (was < t && this.actT >= t) this.blasts.blast(m.x + (this.foe.x - m.x) * (0.28 + i * 0.24), m.z + [-0.35, 0.3, -0.1][i], 1.6)
      } else if (a === 'snap') {
        under = this.actT < 6.4; this.toMan(m, dt, this.actT > 0.2 && this.actT < 1.5); if (was < 1.5 && this.actT >= 1.5) { m.vx = m.vz = 0; this.bitten = false; p.strike('me') }
      } else if (a === 'wall' || a === 'miss') {
        if (was < 0.4 && this.actT >= 0.4) { p.strike('me'); this.from = { x: m.x, z: m.z } } const s = this.actT - 0.42 - SCRAPE_S; if (s > 0 && s < 3 && charge(m, dt, s, this.from, a === 'wall')) p.wall('me')
      } else if (a === 'ram') gnaw = this.actT < 3.4
      else if (a === 'dig') { under = this.actT > 0.4 && this.actT < 2.3 } else if (a === 'gnaw') { gnaw = this.actT < 3.6; const k = this.actT % 1; if (gnaw && this.actT > 0.4 && Math.abs(k - 0.4) < dt / 2) this.sounds.gnaw(0, 0) } else if (a === 'look') look = this.actT < 4.5
      else if (a === 'hit') { for (const [t, q] of [[0.3, 0], [0.9, Math.PI], [1.5, Math.PI / 2]] as const) if (was < t && this.actT >= t) { const w = m.face + Math.PI + q, dx = Math.sin(w), dz = Math.cos(w); if (this.kind === 'plateback') this.plates[p.plated('me', dx, dz) ? 'plate' : 'hide'](m.x - dx * (q ? 0.75 : 1), 0.75, m.z - dz * (q ? 0.75 : 1), dx, dz); else this.grit.kick(m.x - dx * 0.2, m.z - dz * 0.2, dx, dz, 3, 1.2, 0.035); p.hit('me', dx, dz) } }
      else if (a === 'death' || a === 'fall') {
        if (was < 0.35 && this.actT >= 0.35) { const k = a === 'death' ? -1 : 1, dx = Math.sin(m.face) * k, dz = Math.cos(m.face) * k; p.hit('me', dx, dz); p.die('me', dx, dz); this.dead = true; this.sounds.die(0, 0); this.grit.kick(m.x, m.z, dx, dz, 4, 1.3, 0.04) }
      } else if (a === 'mend' || a === 'flinch') { // beside one of the four
        this.cast!.wait(); if (this.actT > 0.5 && this.actT < (a === 'mend' ? 5 : 1.9)) mend = of(this.presses); if (a === 'flinch' && was < 1.9 && this.actT >= 1.9) { const w = m.face + Math.PI; p.hit('me', Math.sin(w), Math.cos(w)); this.grit.kick(m.x, m.z, Math.sin(w), Math.cos(w), 3, 1.2, 0.035) }
      } else if (!a && this.gait === 'tend') { const { n, u } = tending(this.t), q = besideHurt(n); this.cast!.wait(); if (this.t <= dt * 1.5) { Object.assign(m, { x: q.x, z: q.z, face: q.a }); p.clear() } if (u < WALK_S) { drive(m, dt, q.x, q.z, this.show.top, true); HURT.forEach((h, i) => { if (i !== n % HURT.length) around(m, h, 0.95) }) } else { m.vx = m.vz = 0; m.face = q.a; mend = of(n) }
      } else if (!a && this.gait === 'group') Object.assign(m, this.cast!.crowd(this.t, dt))
      else if (!a) { if (this.gait === 'rush') { const w = rush(m, dt, this.t, this.from); if (w === 'strike') p.strike('me'); else if (w) p.wall('me') } else if (this.gait === 'hunt') under = this.hunt(m, dt); else this.roam(m, dt) }
      if (sling?.struck && !this.bitten) { this.bitten = true; const q = sling.spot; this.lumps.fly(`l${this.thrown++}`, q.x, q.y, q.z, this.foe.x, this.foe.z) } // the aim is fixed as the lump leaves
      if (this.kind === 'moundjaw') { // over a hidden one the ground bends, for a soldier near enough; the snap hits who still stands there
        const q = p.motion('me'), d = Math.hypot(MAN.x - m.x, MAN.z - m.z), k = q?.state === 'under' ? shimmerAt(d) : 0; if (k) this.shimmers.set('me', m.x, m.z, k)
        if (q?.struck && !this.bitten && d < 1.2) { this.bitten = true; this.man?.hit((MAN.x - m.x) / d, (MAN.z - m.z) / d) }
      }
      if (!this.dead) p.set('me', { x: m.x, y: m.z, vx: m.vx, vy: m.vz, a: Math.PI / 2 - m.face, look, gnaw, under, mend, flee })
    }
    const by = this.kind === 'delver' ? PAIR.man : MAN
    if (this.beside) { const q = PAIR.scuttler; this.beside.set('s', { x: q.x, y: q.z, vx: 0, vy: 0, a: Math.PI / 2 - q.a }); this.beside.update(dt) }
    this.man?.update(dt, by.x, by.z, 0, 0, this.gait === 'pack' && !a ? -1.2 : Math.atan2(m.x - by.x, m.z - by.z), { firing: false })
    p.update(dt); this.cast?.update(dt); this.mounds?.update(dt); this.shimmers.update(dt); this.grit.update(dt); this.plates.update(dt); this.lumps.update(dt); this.blasts.update(dt); this.sounds.update(dt)
    const e = 1 - Math.exp(-dt * 8), far = (this.gait === 'pack' || this.gait === 'duel' || this.gait === 'rush') && !a, crowd = this.gait === 'group' && !a ? this.cast!.middle() : null, wide = a === 'far' || a === 'blast' || a === 'wall' || a === 'miss', toMan = a === 'bite' || a === 'throw' || a === 'snap' || (this.gait === 'hunt' && !a), hole = a === 'climb'
    if (this.man) this.man.root.visible = !(this.cast && ((this.gait === 'tend' || this.gait === 'group') && !a)) // he'd only stand in the way
    const tx = crowd ? crowd.x : far || wide ? (this.gait === 'duel' && !a ? (MAN.x + m.x) / 2 : wide ? (a === 'wall' ? 2 : a === 'miss' ? m.x : 0) : this.gait === 'rush' ? 1.8 : 0.6) : hole ? (HOLE.x + m.x) / 2 : toMan ? (m.x + MAN.x) / 2 : m.x, tz = crowd ? crowd.z : a === 'miss' ? m.z : a === 'wall' || (this.gait === 'rush' && !a) ? 1.3 : far || wide ? 0.7 : hole ? (HOLE.z + m.z) / 2 : toMan ? (m.z + MAN.z) / 2 : m.z
    if (this.kind === 'delver') { this.cx = m.x + (ROUND.x - m.x) * 0.3; this.cz = m.z + (ROUND.z - m.z) * 0.3 } // it, and the two it goes round
    else if (!a && !far && !toMan && !crowd && this.gait !== 'tend') { this.cx = tx; this.cz = tz } else { this.cx += (tx - this.cx) * e; this.cz += (tz - this.cz) * e }
    this.wide += ((this.kind === 'delver' ? 3.4 : this.kind === 'plateback' && (far || wide) ? 2.9 : this.gait === 'tend' && !a ? 1.6 : crowd ? 3.2 : a === 'mend' || a === 'flinch' ? 1.3 : a === 'far' ? 4.2 : far || wide ? 3.2 : a === 'throw' ? 2 + 1.3 * Math.abs(Math.cos(m.face)) : hole || a === 'bite' || a === 'snap' ? 1.6 : this.gait === 'hunt' && !a ? 1.8 : this.kind === 'plateback' ? 1.9 : this.kind === 'slinger' ? 1.4 : 1) - this.wide) * e
    if (this.block) this.block.visible = a === 'wall' || (this.gait === 'rush' && !a)
    if (a && this.actT >= ((this.kind === 'plateback' && PLATEBACK_ACTION_S[a]) || ACTION_S[a])) { this.finish('done'); if (this.dead) this.restart(); this.onState() }
  }
  private roam(m: Mover, dt: number): void {
    const g = this.gait
    if (g === 'duel') return this.duel(m, dt)
    if (this.kind === 'delver') { if (g === 'spin') turnRound(m, this.t, dt); else if (g !== 'idle') { this.run += paceAt(this.t, g === 'stop') * dt; goRound(m, dt, this.run) } return }
    if (this.show.speed[g]) { // round a figure eight, exactly at the speed
      const v = this.show.speed[g] * Math.min(1, this.t / 0.35), r = loopR(this.show.speed[g]); this.run += v * dt; const q = eight(this.run, r), was = { x: m.x, z: m.z }
      m.x = q.x; m.z = q.z; m.vx = (m.x - was.x) / dt; m.vz = (m.z - was.z) / dt; m.face = g === 'back' ? q.a + Math.PI : q.a
    } else if (g === 'stop') {
      const u = this.t % 2.2; if (this.t / 2.2 >= this.stopN + 1) this.stopN++
      const a = leg(this.stopN); if (u < 0.75) { m.vx += (Math.sin(a) * this.show.top - m.vx) * Math.min(1, dt * 9); m.vz += (Math.cos(a) * this.show.top - m.vz) * Math.min(1, dt * 9) } else { const s = Math.hypot(m.vx, m.vz), k = Math.max(0, s - 22 * dt) / (s || 1); m.vx *= k; m.vz *= k }
      m.x += m.vx * dt; m.z += m.vz * dt; if (Math.hypot(m.vx, m.vz) > 0.25) m.face = Math.atan2(m.vx, m.vz)
    } else if (g === 'spin' && this.kind === 'plateback') m.face = turnTo(m.face, 0.6 + Math.floor(this.t / 2.6) * 2.1, dt)
    else if (g === 'spin') { const n = Math.floor(this.t / 1.1); if (n !== this.turn) { this.turn = n; m.face += n % 4 === 3 ? -2.4 : Math.PI / 2 } }
    else if (g === 'idle') m.face = 0.6 + Math.floor(this.t / 4) * (Math.PI / 4)
  }
  /** under the earth toward the rifleman, to where it strikes from */
  private toMan(m: Mover, dt: number, go: boolean): void {
    const dx = MAN.x - m.x, dz = MAN.z - m.z, d = Math.hypot(dx, dz) || 1
    if (go) drive(m, dt, MAN.x - (dx / d) * SNAP_AT, MAN.z - (dz / d) * SNAP_AT, UNDER, true); else m.vx = m.vz = 0
  }
  /** As the game will have it: it digs itself in, comes under the earth, warns, snaps, lies open for 4 s and runs off. Answers: is it under? */
  private hunt(m: Mover, dt: number): boolean {
    const H = HUNT, u = this.t % H.round, was = u - dt, n = Math.floor(this.t / H.round), home = (k: number) => ({ x: MAN.x + [1.9, -1.4, 1.6, -0.8][k % 4], z: MAN.z + (k % 2 ? 4.4 : -3.6) })
    if (this.t <= dt * 1.5) { const h = home(0); Object.assign(m, { x: h.x, z: h.z, vx: 0, vz: 0, face: Math.atan2(MAN.x - h.x, MAN.z - h.z) }); this.pack!.clear() }
    if (u < H.flee) { this.toMan(m, dt, u > H.go && u < H.strike - 0.1); if (was < H.strike && u >= H.strike) { this.bitten = false; this.pack!.strike('me') } if (u < H.dig) m.face = Math.atan2(MAN.x - m.x, MAN.z - m.z); return u > H.dig && u < H.flee - 0.3 }
    const h = home(n + 1); drive(m, dt, h.x + (h.x > MAN.x ? 0.6 : -0.6) * (u < H.flee + 0.7 ? 1 : 0), h.z, this.show.top, true); return false
  }
  private aimAt(x: number, z: number): void { this.foe.x = x; this.foe.z = z }
  private draw1(): void { this.pack!.strike('me'); this.bitten = false; this.sounds.heave(this.me.x - this.cx, this.me.z - this.cz) }
  /** as the game will have it: it comes to throwing distance, throws, backs off when he is near, and goes on round him */
  private duel(m: Mover, dt: number): void {
    const u = this.t % 8.6, n = Math.floor(this.t / 8.6), was = (this.t - dt) % 8.6, dx = MAN.x - m.x, dz = MAN.z - m.z, d = Math.hypot(dx, dz), a = (n % 2 ? -1 : 1) * (Math.PI / 2 + 0.3 * Math.sin(n * 1.9)) // east and west of him, where the view is wide
    if (u < 2.2) drive(m, dt, MAN.x + Math.sin(a) * (TOO_NEAR - 0.6), MAN.z + Math.cos(a) * (TOO_NEAR - 0.6), this.show.speed.trot, true)
    else if (u < 3.6) { const v = this.show.speed.back, k = d < 6.2 ? 1 : 0; for (const [i, w] of [-dx / d, -dz / d].entries()) { const c = i ? m.vz : m.vx, g = w * v * k - c, s = Math.sign(g) * Math.min(Math.abs(g), BRAKE * dt); if (i) m.vz += s; else m.vx += s } m.x += m.vx * dt; m.z += m.vz * dt; m.face = Math.atan2(dx, dz) }
    else { m.vx = m.vz = 0; m.face = Math.atan2(dx, dz); for (const t of [3.9, 6.4]) if (was < t && u >= t) { this.aimAt(MAN.x, MAN.z); this.draw1() } }
  }
  private dust(what: string, x: number, z: number, a: number): void {
    const s = Math.sin(a), c = Math.cos(a), d = this.art!.rig.clips.hole
    if (what === 'rim') { const hx = x - s * (d - 0.7), hz = z - c * (d - 0.7); this.sounds.stones(hx - this.cx, hz - this.cz); this.grit.puff(hx, hz, 0.5, 0.45, 0.8, 0.2); for (let i = 0; i < 9; i++) { const k = (i - 4) * 0.09; this.grit.stone(hx + c * k, 0.32, hz - s * k, -s * (0.3 + i % 3 * 0.25), 0.7 + (i % 4) * 0.3, -c * (0.3 + i % 3 * 0.25), 0.04 + (i % 3) * 0.018) } }
    if (what === 'shake') { for (let i = 0; i < 4; i++) this.grit.puff(x + Math.sin(i * 1.6) * 0.3, z + Math.cos(i * 1.6) * 0.3, 0.34, 0.36, 0.75, 0.3); for (let i = 0; i < 8; i++) this.grit.stone(x, 0.45, z, Math.sin(i * 0.8) * 1.3, 0.8, Math.cos(i * 0.8) * 1.3, 0.025 + (i % 3) * 0.008, 0.9) }
    if (what === 'drop') { this.grit.puff(x, z, 0.55, 0.42, 0.9); this.grit.kick(x, z, 0, 0, 4, 0.9, 0.04) }
    if (what === 'warn') { this.sounds.warn(x - this.cx, z - this.cz); return }
    if (what === 'wall') { this.sounds.boom(x - this.cx, z - this.cz); const r = 1.0; this.grit.puff(x + s * r, z + c * r, 0.7, 0.5, 0.9, 0.5); for (let i = 0; i < 9; i++) { const k = (i - 4) * 0.16; this.grit.stone(x + s * r + c * k, 0.5 + (i % 3) * 0.25, z + c * r - s * k, -s * (0.9 + (i % 3) * 0.5) + c * k, 1.1 + (i % 4) * 0.3, -c * (0.9 + (i % 3) * 0.5) - s * k, 0.03 + (i % 3) * 0.015) } }
    if (what === 'sink') for (let i = 0; i < 5; i++) this.grit.puff(x + Math.sin(i * 1.26) * 0.25, z + Math.cos(i * 1.26) * 0.25, 0.42, 0.34, 1.2)
    if (what === 'rake' && this.kind === 'plateback') { if (!onSteel(x - s * 0.9)) { this.grit.kick(x - s * 1.1, z - c * 1.1, -s, -c, 8, 2, 0.085); for (const k of [0.15, 0.45, 0.75]) this.grit.puff(x - s * (0.95 + k) + c * 0.25, z - c * (0.95 + k) - s * 0.25, 0.75, 0.95, 0.9, 0, -s * 1.5, -c * 1.5) } return }
    if (what === 'rake' && !onSteel(x)) { this.grit.kick(x + s * 0.75, z + c * 0.75, -s, -c, 4, 1.1, 0.035); this.grit.puff(x + s * 0.75, z + c * 0.75, 0.24, 0.22, 0.5) }
    if (what === 'mend') { this.grit.puff(x - s * 0.15, z - c * 0.15, 0.36, 0.5, 0.9, 0.4); for (let i = 0; i < 5; i++) { const k = (i - 2) * 0.13; this.grit.stone(x - s * 0.2 + c * k, 0.5, z - c * 0.2 - s * k, -s * 0.5 + c * k * 2, 0.3 + (i % 3) * 0.25, -c * 0.5 - s * k * 2, 0.05 + (i % 3) * 0.018, 1.3) } } // what the combs stroke off its shell
    if (what === 'brake' && !onSteel(x)) this.grit.kick(x + s * 0.35, z + c * 0.35, s, c, 3, 1.3, 0.035)
  }

  private draw(): void {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500, dpr = Math.min(2, window.devicePixelRatio || 1), r = this.r
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h) }
    this.light.follow(this.cx, this.cz); r.setScissorTest(true); r.clear()
    const shot = (X: number, Y: number, W: number, H: number, px: number) => { r.setViewport(X, Y, W, H); r.setScissor(X, Y, W, H); aimCamera(this.cam, this.cx, this.cz, W, H, px, 0.35); r.render(this.scene, this.cam) }
    const row = Math.round(Math.min(150, h * 0.28)), half = Math.floor(w / 2)
    r.shadowMap.autoUpdate = true; shot(0, row + 2, w, h - row - 2, Math.min(CLOSE, w / 4) / this.wide)
    r.shadowMap.autoUpdate = false; shot(0, 0, half - 1, row, GAME_PX[0]); shot(half + 1, 0, w - half - 1, row, GAME_PX[1]); r.shadowMap.autoUpdate = true
  }

  dispose(): void {
    cancelAnimationFrame(this.raf); this.finish('interrupted'); this.sounds.dispose(); this.shimmers.clear(); this.cast?.dispose(); this.mounds?.dispose(); this.beside?.dispose(); this.grit.dispose(); this.plates.dispose(); this.lumps.dispose(); this.blasts.dispose()
    if (this.man) this.man.root.removeFromParent()
    this.pack?.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
    if (this.art) { for (const g of [this.art.near, this.art.far, this.art.shadow]) g.dispose(); this.art.map.dispose(); this.art.normal.dispose() }
    if (this.mats) for (const m of Object.values(this.mats)) { const k = m as THREE.MeshStandardMaterial; k.map?.dispose(); k.normalMap?.dispose(); k.dispose() }
    this.r.dispose(); this.canvas.remove()
  }
}
/** a thing in the way: round it, not through it */
function around(q: Mover, o: { x: number; z: number }, r: number): void { const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const k = (r - d) / d * 0.35; q.x += dx * k; q.z += dz * k } }
/** the ground's paint, left out over the pit */
function holed(m: THREE.MeshStandardMaterial): THREE.Material {
  const k = m.clone()
  k.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPit;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vPit = position.xz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPit;').replace('#include <map_fragment>', `if (distance(vPit, vec2(${HOLE.x.toFixed(2)}, ${HOLE.z.toFixed(2)})) < ${(MOUTH.out - 0.06).toFixed(2)}) discard;\n#include <map_fragment>`)
  }
  k.customProgramCacheKey = () => 'siege-holed'
  return k
}
