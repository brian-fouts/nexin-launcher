// The Menagerie's 3D view: one animal from procedural-animals (MIT) on a meadow, walking a wide circle while the
// camera follows; drag to orbit, scroll to zoom. Loaded only on the Menagerie page (three.js stays out of the rest).
import { TitleTag } from './fangTitleTag'
import * as THREE from 'three'
import { ShotFrame } from './menagerieShotFrame'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createAnimal, type Animal, type Quality } from 'procedural-animals'
import { installDrop } from './fangBeastClips'
import { PauseClock, clipKey, type PausedFrame } from './menageriePause'
import { RELEASE_S, easeShare, towardBody, CAMERA_DIR, PLAYER_COLORS, bodyUrl, characterDetail, characterUrl, defaultGait, driftShare, frameDt, easeDrift, focusOf, bodyFocus, reachFit, reviewOffset, type Creature, type ReviewView } from './menagerieLogic'
import { CharacterActor, holdsPose, type Move } from './menagerieCharacter'
import { WagonActor } from './menagerieWagon'
import { VictimRig, handsOf, precompile } from './menagerieVictim'
import { GRAB, holdsStill } from './menagerieVictimLogic'
import { BodyMoves } from './menagerieBodyMoves'
import { ToeLift } from './menagerieToeLift'
import { WAGON_RIG } from '../castle/catapultWagonLogic'
import { MARCH_LOOKS } from '../castle/marchClips'
import { frameCamera, validSeek, type FramesHook } from './menagerieFrames'
import { SIDE_LEVELS, dressLevel, hasLevels, levelLook, sideOffset } from './menagerieLevels'
import type { SkimmerStage } from './menagerieSkimmer'
import type { SiegeStage } from './siegeArtStage'
import type { SiegeNestStage } from './siegeNestStage'
import type { SiegeDiggingsStage } from './siegeDiggingsStage'
import { Beast, type BeastLook } from './fangBeasts'
import { LIE_FADE } from './fangBeastClips'
import { PENDING_VIA, VIA_FALLBACK_S } from './animGraph'
import { DIRECT_VERBS, GraphDriver, graphFor, graphKind, type GraphActor } from './menagerieGraph'
import { DragTravel, type PathAt } from './menagerieDragPath'
import { HELD_S, installRear } from './menagerieRear'

type Actor = Animal | CharacterActor | WagonActor
const isCharacter = (a: Actor): a is CharacterActor => a instanceof CharacterActor
/** Where an actor is headed (radians; 0 faces +z). */
/** A library creature with the graph's `drop` (AS5 T1) when its species rears. */
const installDropOn = (a: Animal) => { installDrop(a); installRear(a); return a }
const headingOf = (a: Actor) => (a as { headingNow?: number }).headingNow ?? 0

const CIRCLE = 9 // metres: the path the animal walks around
/** where the body the camera frames is (menagerieLogic towardBody), kept while the camera eases off it */
const BODY = new THREE.Vector3(), MID = new THREE.Vector3()
/** The let-go crouch straight into the drink (step 6 review): the cut's window into hide-release (s), its fade, and
 *  how long his hips take from the crouch to where the drink reaches the neck. */
/** Round 2 of the step 6 review: the grab (the release backward) sprang from the crouch to hunched upright in 0.2 s,
 *  the let-go's quick drop played in reverse. From the crouch (RELEASE_S.drop) back to the drag pose it now takes
 *  GRAB_RISE_S, about the feed-rise's pace; the stand-to-crouch part plays at its own speed. */
export const GRAB_RISE_S = 1
export const grabMove = (len: number): Move => ({ clip: 'hide-release', copy: true, start: len, warp: [[RELEASE_S.drop, -RELEASE_S.drop / GRAB_RISE_S], [Infinity, -1]] })
export const FEED_CUT = { at: RELEASE_S.drop + 0.05, until: 0.7, blend: 0.5, pin: 0.6 }
/** How far ahead of his root the let-go crouch has his hands (m; per creature, sampled once). */
const crouchHands = new WeakMap<object, { ahead: number; side: number } | null>()
const GRAB_SPOT = { x: 0, z: 0, fx: 0, fz: 1 }, HIPS_TO = { x: 0, z: 0 }
// per-frame scratch (no allocation per frame); EASED is the drift the camera follows, eased on its way back
const FOCUS = new THREE.Vector3(), SHIFT = new THREE.Vector3(), EASED = new THREE.Vector3(), PREV = new THREE.Vector3()
const SPOT = new THREE.Vector3()
const REVIEW_OFFSET = new THREE.Vector3(), REVIEW_AT = new THREE.Vector3(), HIPS = new THREE.Vector3(), HEAD = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ROW_SHIFT = new THREE.Vector3()
/** Where the camera looks this frame: the focus plus the part of a clip's hips drift past the dead zone; with a body
 *  out (drag, feed, lying), `share` of the way to it (BODY_SHARE: the middle of the two). */
function aim(a: Actor, dt: number, body?: THREE.Vector3, share = 0): THREE.Vector3 {
  FOCUS.copy(focusOf(a, isCharacter(a)) as THREE.Vector3)
  if (body && share > 0) towardBody(FOCUS, body, share)
  if (!isCharacter(a)) return FOCUS
  const d = a.drift(SHIFT)
  const k = driftShare(d.x, d.z)
  easeDrift(EASED, d.x * k, d.z * k, dt) // out at once, back eased: no lurch when the hips snap back (17e)
  return FOCUS.add(EASED)
}

/** Photo-scanned grass (ambientCG Grass004, CC0; the same as Tower Defense), one tile every 2.5 m. */
function meadow(): THREE.MeshStandardMaterial {
  const load = (f: string, srgb: boolean) => {
    const t = new THREE.TextureLoader().load(`/art-textures/${f}`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(160, 160)
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  return new THREE.MeshStandardMaterial({ map: load('grass_color.jpg', true), normalMap: load('grass_normal.jpg', false), roughness: 1 })
}

export type SceneState = { gait: string; acting: string | null; dead: boolean }

export class MenagerieScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 0.05, 400)
  private controls: OrbitControls
  private animal: Actor | null = null
  private victim: VictimRig | null = null // a feed / drag / cover body (Creature.victim)
  private angle = 0
  private speed = 0
  private gaitName = 'walk'
  /** The pause/play toggle's clock (menageriePause.ts): every animation clock here reads it, not the wall. */
  readonly clock = new PauseClock()
  private last = this.clock.ms()
  private raf = 0
  private token = 0
  private follow = new THREE.Vector3()
  private shotFrame = new ShotFrame()
  private resizeObs: ResizeObserver
  onState: (s: SceneState) => void = () => {}
  private acting: string | null = null
  private dead = false
  /** AS3: the creature's animation graph (null: its buttons play directly) */
  private graph: GraphDriver | null = null
  private span = 2
  private lift = 0
  /** Motion review (?review): the camera keeps this view of the creature's own heading; null = free orbit. */
  review: ReviewView | null = null
  /** The game review camera's heading round the creature (?yaw, degrees: 0 = behind, 90 = its right, 180 = in front). */
  reviewYaw = 0
  /** Castle Squabble levels side by side (menagerieLevels.ts): the first actor is L1, these walk beside it at L4/L7/L10. */
  levels = false
  private row: Actor[] = []
  private gap = 0
  /** ?frames= (framesHook): the clock is stopped; only seeks move the character, only the hook moves the camera. */
  private frozen = false
  /** A reported frame's link (showFrame): frozen like ?frames=, but the drag still orbits. */
  private orbitFrozen = false

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color('#a9bfd6')
    this.scene.fog = new THREE.Fog('#a9bfd6', 40, 140)
    // the Catapult Wagon's light in the game too (WAGON_RIG: castleUnits draws the wagons under it)
    const sun = new THREE.DirectionalLight(WAGON_RIG.sun.color, WAGON_RIG.sun.intensity)
    sun.position.set(...WAGON_RIG.sun.from)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 40 })
    sun.shadow.bias = -0.0004
    this.scene.add(sun, sun.target, new THREE.HemisphereLight(WAGON_RIG.sky.color, WAGON_RIG.sky.ground, WAGON_RIG.sky.intensity))
    this.sun = sun
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
      meadow())
    ground.receiveShadow = true
    this.scene.add(ground)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.addEventListener('start', () => this.shotFrame.cancel()) // any wheel or drag: back to her, the user's zoom and angle kept
    this.controls.enablePan = false
    this.controls.maxPolarAngle = Math.PI * 0.48
    this.controls.minDistance = 0.6
    this.controls.maxDistance = 30
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    this.loop()
  }

  private sun: THREE.DirectionalLight

  private resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Builds and shows a creature (replacing the current one). Resolves once it's on screen. */
  async show(c: Creature, quality: Quality = 'high', onProgress?: (m: string) => void): Promise<Actor | ReturnType<SkimmerStage['actor']> | null> {
    const token = ++this.token
    this.titled = !!c.titles
    if (this.orbitFrozen) this.frozen = this.orbitFrozen = false // leaving a reported frame: the next pick plays
    if (c.vehicle === 'skimmer') return this.showSkimmer(token, c.skimmer ?? 'eye')
    if (c.siegeNest === 'diggings') return this.showDiggings(token, quality === 'low')
    if (c.siegeNest) return this.showSiegeNest(token, c.siegeNest, quality === 'low')
    if (c.vehicle === 'siege') return this.showSiege(token, c.siege ?? 'soldier', quality === 'low')
    this.closeSkimmer()
    const start = new THREE.Vector3(CIRCLE, 0, 0)
    const side = this.levels && hasLevels(c)
    let beast: Beast | null = null // an Of Fire and Fang creature (its looks)
    const make = async (lvl: number): Promise<Actor> => {
      const x: Actor = c.vehicle === 'wagon'
        ? await WagonActor.load(start, this.color, lvl)
        : c.model
        ? await CharacterActor.load(characterUrl(c.model, characterDetail(side || quality === 'low' ? 'low' : 'high')), start, c.prop, c.moves, { height: c.height, breath: c.breath, flies: c.flies, tint: c.tint, weapon: c.weapon, dye: c.colors ? this.color : undefined, march: MARCH_LOOKS[c.model] })
        : c.beast
        ? (beast = await Beast.create(c.beast, { position: start, heading: 0 }), installRear(beast.animal), beast.animal) // the rear held, alive (step 3)
        : installDropOn(await createAnimal(c.species, { seed: c.seed, variant: c.variant, overrides: c.overrides, quality, onProgress, position: start, heading: 0 }))
      if (side && c.model && isCharacter(x)) {
        dressLevel(x.object, c.model, lvl)
        const look = levelLook(c.model, lvl, c.flies)
        x.object.scale.multiplyScalar(look.scale)
        x.rate = look.rate
      }
      if (side && x instanceof WagonActor) x.levelScale(levelLook('wagon', lvl).scale)
      return x
    }
    this.victimOf = c; this.victimQuality = quality
    const [[a, ...row], victim] = await Promise.all([Promise.all((side ? SIDE_LEVELS : [1]).map(make)),
      c.victim && !side ? this.loadVictim(c, quality) : Promise.resolve(null)])
    if (token !== this.token) { (beast ?? a).dispose(); row.forEach((r) => r.dispose()); victim?.dispose(); return null }

    this.victim?.dispose()
    this.victim = victim
    if (victim) { this.scene.add(victim.object); void precompile(this.renderer, victim.object, this.camera, this.scene) }
    this.dropActor()
    this.beast = beast
    this.beastLook = 'plain'
    this.row.forEach((r) => r.dispose())
    this.animal = a
    this.row = row
    for (const r of row) this.scene.add(r.object)
    this.angle = 0
    this.acting = null
    this.dead = false
    this.scene.add(a.object)
    this.graph = null
    this.dragging = false
    const kind = graphKind(c)
    if (kind && !(a instanceof WagonActor)) {
      const known = new Set([...a.gaits, ...a.actions])
      const fallback = c.beast ? { ...VIA_FALLBACK_S, getup: LIE_FADE[c.beast].up } : VIA_FALLBACK_S
      const d = new GraphDriver(graphFor(kind, a.gaits, a.actions), this.graphActor(a), a.gaits, (clip) => known.has(clip), fallback)
      d.onEnter = (name) => {
        // Drag body travels from where he stands (the path anchored there: no jump); any other state stops it there
        this.dragging = name === 'hide-drag' && isCharacter(a)
        if (this.dragging && isCharacter(a)) this.travel.anchor(a.position.x, a.position.z, a.headingNow)
        this.bodyMoves.entered(name)
        const cut = this.cutInto === name
        this.cutInto = null
        // kneeling to a body lying there (let go, or fed on): his hips go to where the drink reaches its neck
        if (isCharacter(a) && (cut || name === 'idle~feed')) this.pinFeed(a, cut ? FEED_CUT.pin : a.clipSeconds('feed-kneel'))
        this.dead = d.dead; this.emit()
      }
      if (kind === 'vampire' && isCharacter(a) && c.victim?.drag) {
        d.cuts = [{ from: 'hide-release', to: 'feed', at: FEED_CUT.at, until: FEED_CUT.until }]
        d.onCut = (_from, to) => { this.cutInto = to; this.nextBlend = FEED_CUT.blend }
        const rel = a.clipSeconds('hide-release')
        if (rel > 0) a.defineMove(GRAB, grabMove(rel))
        this.toeLift = new ToeLift()
      }
      this.graph = d
    }
    a.on('actionStart', (e) => {
      this.acting = (e as { name: string }).name
      if (this.victim && isCharacter(a)) {
        // kneel, feed and rise share one body placed against the drink (feed) itself: no jump at the joins
        const c = this.victim.kindOf(this.acting) === 'feed' && a.clipOf('feed') ? 'feed' : this.acting
        this.victim.start(this.acting, a.clipSeconds(c), a.object, a.clipOf(c))
      }
      this.emit()
    })
    a.on('actionEnd', (e) => { const n = (e as { name: string }).name; this.acting = null; this.victim?.end(n); this.emit() })
    a.on('death', () => { this.dead = true; this.emit() })
    // frame it: the camera distance from the animal's size (body length ~ size)
    // (the meshes carry a huge bounding sphere on purpose, so measure the built vertices instead)
    const wagon = a instanceof WagonActor // sized in code
    let span = isCharacter(a) || wagon ? a.size * 1.2 : 2.2
    if (!isCharacter(a) && !wagon) {
      const pos = (a as unknown as { data: { pos: Float32Array } }).data.pos
      span = Math.max(0.1, new THREE.Box3().setFromArray(pos).getSize(new THREE.Vector3()).length())
    }
    this.follow.copy(focusOf(a, isCharacter(a))) // a flyer is framed in the air
    EASED.set(0, 0, 0)
    let lift = span * 0.25
    if (isCharacter(a)) { // frame the posed body (a flying clip can carry it well above its origin)
      a.update(0.3)
      a.object.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(a.object, true)
      lift = box.getCenter(new THREE.Vector3()).y - a.object.position.y
      span = Math.max(span, box.getSize(new THREE.Vector3()).length() * 0.8)
      if (a.reach) { // winged: fit the widest pose of any clip (flared wings) at any facing, perspective included
        const fit = reachFit(a.reach, this.camera.fov, this.camera.aspect)
        lift = fit.lift
        span = Math.max(span, fit.span)
      }
    }
    // a gap of the actor's footprint (its widest horizontal extent: a dragon's wingspan, a centaur's length)
    const foot = new THREE.Box3().setFromObject(a.object).getSize(new THREE.Vector3())
    this.gap = Math.max((isCharacter(a) || wagon ? a.size : 2) * 0.75, Math.max(foot.x, foot.z) * 0.85) * 1.3
    if (row.length) span = Math.max(span, this.gap * (row.length + 1) * 1.25)
    this.shotFrame.reset()
    this.controls.target.copy(this.follow).add(new THREE.Vector3(0, lift, 0))
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3(...CAMERA_DIR).multiplyScalar(span))
    this.span = span
    this.lift = lift
    this.controls.minDistance = span * 0.5
    this.controls.maxDistance = span * 12
    this.setGait(defaultGait(a.gaits))
    return a
  }

  /** Skimmer Skirmish's art is 2D (the game's own canvas code, menagerieSkimmer.ts): it replaces the 3D view, so the
   *  page keeps exactly one canvas (art-motion.py films `.mng-view canvas`). */
  private skimmer: SkimmerStage | SiegeStage | SiegeNestStage | SiegeDiggingsStage | null = null
  private async showSkimmer(token: number, view: 'eye' | 'geo' | 'platform' | 'power') {
    const { SkimmerStage } = await import('./menagerieSkimmer')
    const st = new SkimmerStage(this.host, view, this.skimmerTeam, () => this.clock.ms())
    return this.openStage(token, st, view === 'platform' ? 'idle' : 'move')
  }
  /** Nexin Siege's own stage: its game camera and light (siegeArtStage.ts). */
  private async showSiege(token: number, view: 'soldier' | 'heavy' | 'medic' | 'engineer' | 'infiltrator' | 'built' | 'car' | 'room', far: boolean) {
    const { SiegeStage } = await import('./siegeArtStage')
    return this.openStage(token, new SiegeStage(this.host, view, far, () => this.clock.ms()), view === 'room' ? 'tour' : view === 'built' ? 'turn' : view === 'car' ? 'drive' : 'strafe')
  }
  /** the creatures of Nexin Siege's The Diggings (siegeNestStage.ts) */
  private async showSiegeNest(token: number, kind: 'scuttler' | 'slinger' | 'moundjaw' | 'plateback' | 'tender' | 'delver', far: boolean) {
    const { SiegeNestStage } = await import('./siegeNestStage')
    return this.openStage(token, new SiegeNestStage(this.host, kind, far, () => this.clock.ms()), kind === 'tender' ? 'tend' : kind === 'delver' ? 'walk' : kind === 'plateback' ? 'rush' : kind === 'moundjaw' ? 'hunt' : kind === 'slinger' ? 'trot' : 'run')
  }
  /** its ground, nests and generator (siegeDiggingsStage.ts) */
  private async showDiggings(token: number, far: boolean) {
    const { SiegeDiggingsStage } = await import('./siegeDiggingsStage')
    return this.openStage(token, new SiegeDiggingsStage(this.host, far, () => this.clock.ms()), 'ground')
  }
  private async openStage(token: number, st: SkimmerStage | SiegeStage | SiegeNestStage | SiegeDiggingsStage, gait: string) {
    try { await st.load() } catch (e) { st.dispose(); throw e }
    if (token !== this.token) { st.dispose(); return null }
    this.closeSkimmer()
    this.dropActor(); this.animal = null
    this.victim?.dispose(); this.victim = null
    this.row.forEach((r) => r.dispose()); this.row = []
    this.renderer.domElement.remove()
    cancelAnimationFrame(this.raf)
    this.skimmer = st
    st.onState = () => this.emit()
    st.setGait(gait)
    return st.actor()
  }
  private closeSkimmer() {
    if (!this.skimmer) return
    this.skimmer.dispose()
    this.skimmer = null
    this.host.prepend(this.renderer.domElement)
    this.last = this.clock.ms()
    this.loop()
  }
  private skimmerTeam = 0
  /** The geometric ship's team colour (0 red, 2 blue, 3 yellow). */
  /** The gun picker: hands the shown character (and its levels row) another long gun, from the cache (no reload). */
  async setGun(id: string): Promise<boolean> {
    const all = [this.animal, ...this.row].filter((a): a is CharacterActor => !!a && isCharacter(a))
    const done = await Promise.all(all.map((a) => a.swapGun(id)))
    return done.some(Boolean)
  }

  /** The creature whose victim is loaded, and at what quality (the victim picker reloads it). */
  private victimOf: Creature | null = null
  private victimQuality: Quality = 'high'
  private victimId: string | null = null
  /** Drag body (feedback 2026-12-19 step 3): the vampire walks backward round a closed loop at DRAG_SPEED x his rate
   *  until another button, from where he stood when it began. */
  private travel = new DragTravel()
  /** The vampire's moves to and with a lying body (the cut into the drink, the grab): menagerieBodyMoves.ts. */
  private bodyMoves = new BodyMoves()
  /** the vampire's toes off the ground through his cross-fades (menagerieToeLift; null for others) */
  private toeLift: ToeLift | null = null
  private nextBlend: number | undefined = undefined
  private cutInto: string | null = null
  private grabToken = 0
  /** How far the camera has eased toward the body (0..BODY_SHARE, menagerieLogic easeShare). */
  private bodyShare = 0
  private dragging = false
  private travelAt: PathAt = { x: 0, z: 0, facing: 0 }

  /** Another control: the victim body goes, unless it is in a drag's hands (the graph lets go through Drop body, and
   *  the body stays lying where it fell: FB12). Another action (`control` false, step 4 review: a Claw rake after a
   *  feed popped it out) leaves a lying body too: a fed or dropped one stays where it lies until a control. */
  private hideVictim(control = true) {
    if (this.graph && this.victim?.keepsOn(control)) return
    this.victim?.hide()
  }

  /** The victim for `c` (the picked one of its drag victims, else its own model). */
  private loadVictim(c: Creature, quality: Quality): Promise<VictimRig> {
    const v = c.victim!, k = v.drag?.find((d) => d.id === this.victimId) ?? v.drag?.[0]
    const spec = k ? { ...v, model: k.lying, height: k.height } : v
    return VictimRig.load(characterUrl(spec.model, characterDetail(quality === 'low' ? 'low' : 'high')), spec, k ? bodyUrl(k.body) : undefined)
  }

  /** The victim picker (F6 A3): swaps the body the feed / drag / cover buttons act on. */
  async setVictim(id: string): Promise<void> {
    this.victimId = id
    const c = this.victimOf, token = this.token
    if (!c?.victim || this.levels && hasLevels(c)) return
    const v = await this.loadVictim(c, this.victimQuality)
    if (token !== this.token || this.victimOf !== c) { v.dispose(); return }
    this.victim?.dispose()
    this.victim = v
    this.scene.add(v.object)
    void precompile(this.renderer, v.object, this.camera, this.scene)
  }

  setSkimmerTeam(i: number) { this.skimmerTeam = i; this.skimmer?.setTeam(i) }

  /** Of Fire and Fang's creature on show and the look picked on the page (the carcass returns to it on Stand). */
  private beast: Beast | null = null
  /** Disposes the actor on show (a creature with its look and stain). */
  private dropActor() {
    if (this.beast) this.beast.dispose(); else this.animal?.dispose()
    this.beast = null
  }
  private beastLook: Exclude<BeastLook, 'drained'> = 'plain'

  /** The Look row (fang-bear/boar/wolf): plain or Enchanted (eased in 0.6 s, as in the game); Carcass plays the die
   *  clip, then the drained grade and the neck stain (the carcass the game leaves). */
  async setLook(look: BeastLook): Promise<void> {
    const b = this.beast
    if (!b) return
    this.hideVictim()
    if (look !== 'drained') {
      this.beastLook = look
      if (this.dead) { this.reviveGraph(); this.setGait('walk') }
      b.set(look)
      return
    }
    await this.act('death')
    if (this.beast !== b || !this.dead) return
    b.set('drained')
    b.carcass(this.scene)
  }

  /** A gait button; 'refused' when the graph's body is dead (only Stand brings it back). */
  setGait(gait: string): string {
    if (this.skimmer) { this.skimmer.setGait(gait); return 'done' }
    const a = this.animal
    if (!a) return 'refused'
    this.interrupt()
    this.hideVictim() // the body shows only during its own button's clip
    if (this.graph?.routes(gait)) {
      if (this.graph.dead) return 'refused'
      void this.graph.request(gait, this.clock.sec())
      return 'done'
    }
    this.gaitName = gait
    if (this.dead) { if (!isCharacter(a)) a.play('stand'); this.dead = false; this.beast?.set(this.beastLook, true) }
    this.speed = a.gears[gait] ?? a.gears.walk ?? 1
    this.emit()
    return 'done'
  }

  /** The graph's body from dead to a new life at rest (Stand): no transition, the plain look back. */
  private reviveGraph() {
    if (!this.graph?.dead) return
    this.graph.revive(this.clock.sec())
    this.dead = false
    this.beast?.set(this.beastLook, true)
    this.emit()
  }

  /** The graph's hands on the body: gaits move it round the circle, actions play from a standstill. */
  private graphActor(a: Animal | CharacterActor): GraphActor {
    let posed = false // a beast left standing (a posture, an action, death): the library's stand clears it
    const halt = () => { this.speed = 0; this.gaitName = 'still' }
    return {
      gait: (g) => {
        if (isCharacter(a)) a.cancel()
        this.speed = a.gears[g] ?? a.gears.walk ?? 1
        this.gaitName = g
      },
      rest: () => {
        halt()
        if (isCharacter(a)) { a.cancel(); a.stop(); return }
        a.stop()
        if (posed) { posed = false; void a.play('stand') }
      },
      play: (clip) => {
        halt()
        a.stop()
        if (isCharacter(a)) return a.play(clip, false, true, this.takeBlend()) // AS6: held to the next clip's fade, never idle between
        posed = !PENDING_VIA.includes(clip) // a drop / getup ends on the stand frame: no stand reset after it
        // the rear (standup) is held until another button (feedback 2026-12-19): breathing and swaying, menagerieRear.ts
        return a.play(clip, clip === 'eat' || clip === 'drink' ? { duration: 4 } : clip === 'standup' ? { duration: HELD_S } : {})
      },
      // a held loop state (feed, sleep, the drag, a work loop): round and round, seamlessly, until another button
      loop: isCharacter(a) ? (clip) => { halt(); a.stop(); return a.play(clip, true, false, this.takeBlend()) } : undefined,
      fallback: () => { // a T1 drop / T2 getup this species lacks: the library's posture fade stands in
        halt()
        if (!isCharacter(a)) { a.stop(); posed = false; void a.play('stand') }
      },
    }
  }

  /** Any button: a grab or a kneel's move under way stops where it is. */
  private interrupt() { this.grabToken++; this.bodyMoves.stop() }

  /** A cut's fade, once (the next clip the graph starts). */
  private takeBlend(): number | undefined { const b = this.nextBlend; this.nextBlend = undefined; return b }

  /** Kneel to feed on a body lying there: his hips from where they are to where the drink puts his mouth on its neck,
   *  over `dur` s (the kneel, or the cut from the let-go crouch). Nothing when no body lies there or it is far. */
  private pinFeed(a: CharacterActor, dur: number) {
    const clip = a.clipOf('feed')
    if (!clip || !this.victim?.feedHips(a.object, clip, HIPS_TO)) return
    const now = this.bodyMoves.hipsAt(a, { x: 0, z: 0 })
    if (!now || Math.hypot(HIPS_TO.x - now.x, HIPS_TO.z - now.z) > 1.5) return
    this.bodyMoves.pinHips(a, HIPS_TO, dur, ['idle~feed', 'feed'])
  }

  /**
   * Drag body on a body lying where he let it go or fed (step 6 review: it jumped 1.5 m into his hands): he turns and
   * shuffles onto the spot where the let-go crouch puts his hands on its wrists, stoops (the release backward), his
   * hands held there as they close, then drags it from there. Resolves as the graph's request; null when there is no
   * body to grab (the plain drag).
   */
  private async grab(a: CharacterActor, g: GraphDriver): Promise<string | null> {
    const v = this.victim, rel = a.clipOf('hide-release')
    if (!v || !rel || g.dead || !v.grabSpot(GRAB_SPOT)) return null
    if (!crouchHands.has(a)) crouchHands.set(a, handsOf(a.object, rel, RELEASE_S.drop))
    const h = crouchHands.get(a)
    if (!h) return null
    const { x: gx, z: gz, fx, fz } = GRAB_SPOT
    const x = gx - fx * h.ahead - fz * h.side, z = gz - fz * h.ahead + fx * h.side // his right is (fz, -fx)
    if (Math.hypot(x - a.position.x, z - a.position.z) > 1) return null
    const token = ++this.grabToken
    if (g.state !== g.g.names[g.rest]) { // feeding: he rises first
      const r = await g.request('still', this.clock.sec())
      if (token !== this.grabToken) return 'interrupted'
      if (r !== 'done') return r
    }
    if (!(await this.bodyMoves.shuffle(a, x, z, Math.atan2(fx, fz))) || token !== this.grabToken) return 'interrupted'
    g.quiet(g.g.names[g.rest], this.clock.sec())
    // no pin on his hands: the shuffle put them over its wrists at the crouch, and from there the body follows them
    // (round 2: pinned, the root slid under the rise and a toe skated 20 cm)
    const r = await a.play(GRAB, false, true)
    if (token !== this.grabToken || r !== 'done') return 'interrupted'
    const d = await g.request('hide-drag', this.clock.sec())
    this.emit()
    return d
  }

  private color = PLAYER_COLORS[0]

  /** The player colour of art that carries one (the Catapult Wagon's banner). */
  setColor(css: string) {
    this.color = css
    if (this.animal instanceof WagonActor) this.animal.setColor(css)
    else if (this.animal && isCharacter(this.animal)) this.animal.setDye(css)
  }

  standStill() {
    if (this.skimmer) { this.skimmer.setGait('idle'); this.gaitName = 'still'; this.emit(); return }
    this.interrupt()
    if (this.graph) {
      this.hideVictim()
      if (this.graph.dead) this.reviveGraph()
      else void this.graph.request('still', this.clock.sec())
      return
    }
    this.speed = 0
    this.gaitName = 'still'
    this.victim?.hide()
    this.animal?.stop()
    this.emit()
  }

  /** Plays an action; resolves with the library's answer ('done', 'refused', ...). */
  async act(verb: string): Promise<string> {
    if (this.skimmer) return this.skimmer.act(verb)
    const a = this.animal
    if (!a) return 'refused'
    this.interrupt()
    if (!this.victim?.owns(verb)) this.hideVictim(false) // another button: a lying body stays, any other goes at once
    const g = this.graph
    if (verb === 'hide-drag' && g && isCharacter(a) && this.victim?.lying) {
      const r = await this.grab(a, g)
      if (r !== null) return r
    }
    if (g?.routes(verb) && !DIRECT_VERBS.includes(verb)) {
      if (g.dead) {
        if (g.g.terminal[g.stateOf(verb)]) return 'done' // Die on the dead: stays dead, never refused
        if (g.stateOf(verb) !== g.rest) return 'refused'
        this.reviveGraph()
        return 'done'
      }
      const r = await g.request(verb, this.clock.sec())
      this.emit()
      return r
    }
    if (g?.dead) return 'refused'
    // a body clip in place: he stands
    if (holdsStill(this.victim?.kindOf(verb))) { this.speed = 0; this.gaitName = 'still'; a.stop() }
    if (verb === 'death' || holdsPose(verb)) { this.speed = 0; this.gaitName = 'still'; a.stop() }
    if (verb === 'stand') this.dead = false
    if (verb === 'die') { this.speed = 0; this.gaitName = 'still'; a.stop() }
    if (verb === 'death' || verb === 'die') { this.dead = true; this.emit() }
    if (g && this.speed === 0) g.quiet(g.g.names[g.rest], this.clock.sec()) // a direct verb from a standstill
    const looping = verb === 'eat' || verb === 'drink'
    const r = isCharacter(a) ? await a.play(verb) : await a.play(verb, looping ? { duration: 4 } : {})
    this.emit()
    return r
  }

  /**
   * Frame strips (?frames=, scripts/art-frames.mjs, CTO W6/W9): stops the walk and the clock, faces the character +z,
   * and returns a hook that only seeks a clip and places the camera. null unless a character is on show.
   */
  framesHook(): FramesHook | null {
    const a = this.animal
    if (!a || !isCharacter(a)) return null
    this.frozen = true
    this.speed = 0
    a.stop()
    a.object.position.copy(a.position)
    a.object.quaternion.identity()
    const clips = a.clipList()
    return {
      clips,
      show: (clip, t, view) => {
        if (!validSeek(clips, clip, t, view) || !a.seek(clip, t)) return false
        const p = a.object.position, cam = frameCamera(view, [p.x, p.y, p.z], a.size)
        this.camera.position.set(...cam.position)
        this.controls.target.set(...cam.target)
        this.camera.lookAt(this.controls.target)
        this.renderer.render(this.scene, this.camera)
        return true
      },
    }
  }

  get state(): SceneState {
    if (this.skimmer) { const k = this.skimmer.state; return { gait: k.gait === 'idle' ? 'still' : k.gait, acting: k.acting, dead: k.dead } }
    const g = this.graph
    if (g) { // the lit button is the state asked for: the body may still be on its way there
      const t = g.target, rest = t === g.g.names[g.rest]
      return { gait: g.dead ? '' : rest ? 'still' : g.isGait(t) ? t : '', acting: rest || g.isGait(t) ? (DIRECT_VERBS.includes(this.acting ?? '') ? this.acting : null) : t, dead: g.dead }
    }
    return { gait: this.gaitName, acting: this.acting, dead: this.dead }
  }

  /** Pause or play every animation (the Menagerie's toggle); returns whether it is now paused. */
  togglePause(): boolean { return this.clock.toggle() }

  /** "Report this frame": the clip and clip time showing, and the camera relative to the character in its own frame
   *  (it faces +z), so `showFrame` rebuilds the same view. null with no creature on show. */
  pausedFrame(): PausedFrame | null {
    const a = this.animal
    if (!a) return null
    const o = a.object, inv = o.quaternion.clone().invert()
    const rel = (v: THREE.Vector3) => v.clone().sub(o.position).applyQuaternion(inv).toArray()
    const now = isCharacter(a) ? a.nowPlaying() : null
    return { clip: now?.name ?? null, t: now?.t ?? 0, cam: [...rel(this.camera.position), ...rel(this.controls.target)] }
  }

  /** A reported frame's link (?frame=&cam=): the character frozen on that clip time, the camera where it was; the
   *  camera still orbits. false (nothing frozen) when the character has no such clip. */
  showFrame(clip: string, t: number, cam: number[]): boolean {
    const hook = this.framesHook()
    const a = this.animal
    if (!hook || !a || !isCharacter(a)) { this.frozen = false; return false }
    const c = hook.clips.find((x) => clipKey(x.name) === clip)
    if (!c || !a.seek(c.name, Math.min(t, c.seconds))) { this.frozen = false; return false }
    const p = a.object.position
    this.camera.position.set(p.x + cam[0], p.y + cam[1], p.z + cam[2])
    this.controls.target.set(p.x + cam[3], p.y + cam[4], p.z + cam[5])
    this.camera.lookAt(this.controls.target)
    this.orbitFrozen = true
    return true
  }

  private emit() { this.onState(this.state) }

  /** The villager's title over his head, at the game's size (Creature.titles; brief "skills" 13): null = off. */
  private titleTag = new TitleTag(this.scene)
  private titled = false
  setTitle(text: string | null) { this.titleTag.text = text }
  private titleOwner() { return this.titled && !this.dead && this.animal && isCharacter(this.animal) ? this.animal.object : null }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = this.clock.ms()
    const dt = frameDt(now, this.last)
    this.last = now
    const a = this.animal
    if (this.frozen) { if (this.orbitFrozen) this.controls.update(); this.titleTag.step(this.titleOwner(), this.camera, this.host.clientHeight); this.renderer.render(this.scene, this.camera); return }
    if (a && !this.clock.paused) { // paused: nothing moves but the orbiting camera
      this.graph?.step(now / 1000)
      if (this.speed > 0 && !this.dead) {
        // round the circle: heading is the tangent (heading 0 faces +z; forward = (sin h, 0, cos h))
        const p = a.position
        this.angle = Math.atan2(p.z, p.x)
        const ahead = this.angle + Math.min(0.6, (this.speed * 1.2) / CIRCLE)
        const tx = Math.cos(ahead) * CIRCLE, tz = Math.sin(ahead) * CIRCLE
        a.move({ speed: this.speed, heading: Math.atan2(tx - p.x, tz - p.z), gait: this.gaitName })
      }
      const drag = this.dragging && isCharacter(a) ? this.dragStep(a, dt) : null
      a.update(dt)
      if (drag !== null) a.object.quaternion.setFromAxisAngle(UP, drag) // exactly on the path's heading, no turn lag
      if (isCharacter(a) && this.bodyMoves.busy) this.bodyMoves.step(a, dt)
      if (isCharacter(a) && this.toeLift) this.toeLift.step(a, dt, this.victim?.isGrabbing ?? false)
      this.beast?.update(dt)
      this.victim?.update(dt, a.object)
      this.driveRow(a, dt)
      // the camera keeps its offset and follows the animal
      PREV.copy(this.follow)
      const body = this.bodyFocus(dt)
      this.follow.lerp(aim(a, dt, BODY, body).add(this.rowShift(a, ROW_SHIFT)), 1 - Math.exp(-dt * 6)) // includes a flyer's altitude and a clip's root drift
      PREV.subVectors(this.follow, PREV)
      this.controls.target.add(PREV)
      this.camera.position.add(PREV)
      // an archer's arrow landed: the view glides to it and back, whatever way she faces (owner 2026-12-19)
      if (isCharacter(a)) this.shotFrame.step(dt, a.shotsLoosed, a.shotSpot(SPOT), this.camera, this.controls.target)
      if (this.review) this.reviewCamera(a, body)
      this.sun.position.set(this.follow.x + 6, 12, this.follow.z + 5)
      this.sun.target.position.copy(this.follow)
    }
    if (!this.review) this.controls.update()
    else this.camera.lookAt(this.controls.target)
    this.titleTag.step(this.titleOwner(), this.camera, this.host.clientHeight)
    this.renderer.render(this.scene, this.camera)
  }

  /** Drag body: the vampire `dt` further round the loop (backward at DRAG_SPEED x his rate); returns his heading. */
  private dragStep(a: CharacterActor, dt: number): number {
    const p = this.travel.step(dt, a.rate, this.travelAt)
    a.position.x = p.x; a.position.z = p.z
    a.move({ speed: 0, heading: p.facing })
    return p.facing
  }

  /** The levels row walks beside the first actor: same gait, speed and heading, one gap apart behind it. */
  private driveRow(a: Actor, dt: number) {
    if (!this.row.length) return
    const h = headingOf(a)
    this.row.forEach((r, i) => {
      const [dx, dz] = sideOffset(i + 1, h, this.gap)
      r.position.set(a.position.x + dx, a.position.y, a.position.z + dz)
      if (this.speed > 0 && !this.dead) r.move({ speed: this.speed, heading: h, gait: this.gaitName })
      else r.stop()
      r.update(dt)
    })
  }

  /** The middle of the levels row (the camera frames all four), or the first actor alone. */
  private rowShift(a: Actor, out: THREE.Vector3): THREE.Vector3 {
    if (!this.row.length) return out.set(0, 0, 0)
    const [dx, dz] = sideOffset(this.row.length / 2, headingOf(a), this.gap)
    return out.set(dx, 0, dz)
  }

  /** Eases the camera's share of the body (BODY: where it is, kept while it eases out) and returns it. */
  private bodyFocus(dt: number): number {
    const at = this.victim?.focus(SPOT) ?? null
    if (at) BODY.copy(at)
    return (this.bodyShare = easeShare(this.bodyShare, !!at, dt))
  }

  private reviewCamera(a: Actor, body = 0) {
    // locked on, no smoothing: the follow lerp trails a fast flyer off the frame
    const spot = body > 0 ? towardBody(MID.copy(focusOf(a, isCharacter(a)) as THREE.Vector3), BODY, body) : focusOf(a, isCharacter(a)) as THREE.Vector3
    // a beast: its body (hips to head), not its spot (lying on its side it sits up to 1 m beside it)
    const by = isCharacter(a) ? undefined : (a as unknown as { motion?: { sk?: { byName?: Record<string, THREE.Bone> } } }).motion?.sk?.byName
    const hips = by?.pelvis ? HIPS.setFromMatrixPosition(by.pelvis.matrixWorld) : undefined
    const head = by?.head ? HEAD.setFromMatrixPosition(by.head.matrixWorld) : undefined
    this.controls.target.copy(bodyFocus(spot, hips, head, REVIEW_AT)).add(REVIEW_OFFSET.set(0, this.lift, 0)).add(this.rowShift(a, ROW_SHIFT))
    const [x, y, z] = reviewOffset(this.review!, this.span, this.reviewYaw)
    const yaw = new THREE.Euler().setFromQuaternion(a.object.quaternion, 'YXZ').y
    REVIEW_OFFSET.set(x, y, z).applyAxisAngle(UP, yaw)
    this.camera.position.copy(this.controls.target).add(REVIEW_OFFSET)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.skimmer?.dispose()
    this.token++
    this.resizeObs.disconnect()
    this.dropActor()
    this.victim?.dispose(); this.victim = null
    this.row.forEach((r) => r.dispose())
    this.titleTag.dispose()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
