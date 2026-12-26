// The Stronghold page's 3D view: one building on a patch of grass, orbiting. Towers and the castle are Tower
// Defense's own models (src/stronghold/td). Loaded only on the Stronghold page.
import * as THREE from 'three'

/** Every building model is shown about this big (world units): the castle's size, which the camera and fog suit. */
const MODEL_SIZE = 14
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildTower, type TowerModel } from '../stronghold/td/render/models'
import { buildCastle, type Castle } from '../stronghold/td/render/castle'
import { loadArt } from '../stronghold/td/render/art'
import { Particles, type FX } from '../stronghold/td/render/particles'
import { Effects } from '../stronghold/td/render/effects'
import { FlameJets, type JetInput } from '../stronghold/td/render/flame'
import type { ProjectileRow, PuddleRow } from '../stronghold/td/game/protocol'
import type { Building } from './strongholdLogic'
import { arc, dummyAt, fireOf, flight, shotsDue } from './strongholdFire'
import { BuildingActor } from './strongholdBuilding'
import { PLAYER_COLORS } from './menagerieLogic'
import type { FangYard } from './fangYard'
import type { FangState, FangTier } from './fangBuildings'
import type { FangTime } from './fangLogic'

/** An Of Fire and Fang piece's settings: tier, build state, sabotaged (bar broken / bowl down), time of day, and the game camera instead of the orbit. */
export type FangView = { tier: FangTier; state: FangState; sabotaged: boolean; time: FangTime; gameCam: boolean; /** the wall run: the closed yard */ corners?: boolean; /** the plan outlines: some of them as the piece built next */ next?: boolean }

/** How far the practice dummy walks from the tower (Tower Defense units; tower ranges are ~28-45). */
const RANGE = 30

type Shot = { id: number; kind: string; from: THREE.Vector3; born: number; level: number }
type Arrow = { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; born: number; dist: number }

/** A straw practice dummy on a post (what the towers shoot at when "Firing" is on). */
function buildDummy(): THREE.Group {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4426', roughness: 0.9 })
  const straw = new THREE.MeshStandardMaterial({ color: '#c9a95a', roughness: 1 })
  const sack = new THREE.MeshStandardMaterial({ color: '#a8875a', roughness: 1 })
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 6, 6), wood); post.position.y = 3
  const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.2, 6), wood); arms.position.y = 4.4; arms.rotation.x = Math.PI / 2
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 1.6, 4, 10), straw); body.position.y = 3.6
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), sack); head.position.y = 5.9
  for (const m of [post, arms, body, head]) { m.castShadow = true; g.add(m) }
  g.scale.setScalar(1.5)
  return g
}

function buildArrowBolt(): THREE.Group {
  const g = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4, 5).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7a5532' }))
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 6).rotateZ(-Math.PI / 2).translate(1.9, 0, 0), new THREE.MeshStandardMaterial({ color: '#3a3d42', metalness: 0.6, roughness: 0.4 }))
  const fl = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.03).translate(-1.4, 0, 0), new THREE.MeshStandardMaterial({ color: '#e8e2d6' }))
  const fl2 = fl.clone(); fl2.rotation.x = Math.PI / 2
  g.add(shaft, tip, fl, fl2)
  g.traverse((o) => { o.castShadow = true })
  return g
}

function softDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.75)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export class StrongholdScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 800)
  private controls: OrbitControls
  private sun = new THREE.DirectionalLight('#fff1dc', 2.8)
  private tower: TowerModel | null = null
  private castle: Castle | null = null
  private model: THREE.Object3D | null = null
  private built: BuildingActor | null = null
  private color = PLAYER_COLORS[0]
  private grass: HTMLImageElement | null = null
  private fx: FX
  private raf = 0
  private last = performance.now()
  private t = 0
  private resizeObs: ResizeObserver
  private token = 0
  private effects: Effects
  private jets = new FlameJets()
  private dummy = buildDummy()
  private shots: Shot[] = []
  private arrows: Arrow[] = []
  private puddles: { id: number; x: number; z: number; until: number }[] = []
  private nextId = 1
  private level = 1
  private firingOn = false
  private hemi = new THREE.HemisphereLight('#dfeaf7', '#5d6b3c', 1.2)
  private ground: THREE.Mesh
  private yard: FangYard | null = null
  private fangView: FangView = { tier: 'wood', state: 'built', sabotaged: false, time: 'noon', gameCam: false }

  get firing() { return this.firingOn }
  /** Fire at a practice dummy walking round the tower (each tower's real Tower Defense attack). */
  set firing(on: boolean) {
    this.firingOn = on
    this.dummy.visible = on && !!this.tower
    if (this.tower) this.frameObject(this.tower.root, on ? RANGE + 6 : 0)
    if (!on) this.stopFire()
  }

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color('#a9c3dc')
    this.scene.fog = new THREE.Fog('#a9c3dc', 140, 420)
    this.sun.position.set(40, 70, 30)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    Object.assign(this.sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 })
    this.sun.shadow.bias = -0.0004
    this.scene.add(this.sun, this.hemi)
    const ground = this.ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#6f8a4a', roughness: 1 }))
    ground.receiveShadow = true
    this.scene.add(ground)
    const dot = softDot()
    this.fx = { glow: new Particles(3000, dot, true), smoke: new Particles(2000, dot, false) }
    this.scene.add(this.fx.glow.points, this.fx.smoke.points)
    this.effects = new Effects(this.fx, host)
    this.scene.add(this.effects.group, this.jets.group, this.dummy)
    this.dummy.visible = false
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.48
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    this.loop()
  }

  private resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private stopFire() {
    this.shots = []
    for (const a of this.arrows) this.scene.remove(a.mesh)
    this.arrows = []
    this.puddles = []
    this.effects.setProjectiles(new Map(), 0)
    this.effects.setBeams([], this.t)
    this.effects.setPuddles([], this.t)
    this.jets.update([], this.t, 0.016)
  }

  private clear() {
    this.stopFire()
    this.dummy.visible = false
    if (this.tower) this.scene.remove(this.tower.root)
    if (this.castle) this.scene.remove(this.castle.group)
    if (this.model) this.scene.remove(this.model)
    this.built?.dispose()
    this.built = null
    this.tower = null
    this.castle = null
    this.model = null
  }

  /** The page's own sky, sun and grass (hidden while an Of Fire and Fang piece shows its game's light and meadow). */
  private ownLook(on: boolean) {
    this.sun.visible = this.hemi.visible = this.ground.visible = on
    if (this.yard) this.yard.group.visible = !on
    if (!on) return
    this.scene.background = new THREE.Color('#a9c3dc')
    Object.assign(this.scene.fog as THREE.Fog, { near: 140, far: 420 }); (this.scene.fog as THREE.Fog).color.set('#a9c3dc')
    this.renderer.toneMappingExposure = 1
    this.camera.fov = 40; this.camera.updateProjectionMatrix()
    this.controls.enabled = true
  }

  /** Shows a building: a tower at `level`, or the castle at damage `stage` (burning or not), or an Of Fire and Fang
   *  piece in `fang`'s tier, state and light. */
  async show(b: Building, level: number, stage: number, burning: boolean, fang?: FangView) {
    const token = ++this.token
    this.clear()
    if (fang) this.fangView = fang
    if (b.kind === 'fang') {
      if (!this.yard) {
        const { FangYard } = await import('./fangYard')
        if (token !== this.token) return
        this.yard ??= new FangYard(this.renderer, this.scene)
      }
      this.ownLook(false)
      const v = this.fangView
      this.yard.setTime(v.time)
      this.yard.corners = !!v.corners
      this.yard.next = !!v.next
      await this.yard.show(b.yard!, v.tier, v.state, v.sabotaged)
      if (token !== this.token) return
      this.frameYard()
      return
    }
    this.ownLook(true)
    if (b.kind === 'tower') {
      const t = buildTower(b.type!, b.color!)
      t.setLevel(level)
      this.level = level
      this.tower = t
      this.type = b.type!
      this.scene.add(t.root)
      this.dummy.visible = this.firingOn
      this.frameObject(t.root, this.firingOn ? RANGE + 6 : 0)
      return
    }
    if (b.kind === 'squabble' || b.kind === 'shop') { // built live from the game's recipe (or the shared stall), in metres
      const a = await BuildingActor.load(new THREE.Vector3(), b.recipe!, this.color, b.kind === 'squabble' ? level : 1)
      if (token !== this.token) { a.dispose(); return }
      this.built = a
      this.scene.add(a.object)
      this.frameObject(a.object)
      return
    }
    if (b.kind === 'model') { // a realistic building from the private art, framed whole
      try {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const g = await new GLTFLoader().loadAsync(`/art/buildings/${b.model}.glb`)
        if (token !== this.token) return
        const root = g.scene
        root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
        const box = new THREE.Box3().setFromObject(root)
        root.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2)) // on the ground, centred
        // every file comes in its own units (some hundreds across): scaled to the castle's size, so the page's camera
        // and fog suit it (owner: "the art you are talking about doesnt render": it was framed from far inside the fog)
        const size = box.getSize(new THREE.Vector3())
        const holder = new THREE.Group()
        holder.scale.setScalar(MODEL_SIZE / Math.max(size.x, size.y, size.z, 1e-6))
        holder.add(root)
        this.model = holder
        this.scene.add(holder)
        this.frameObject(holder)
      } catch { /* the file isn't there (no private art in this build) */ }
      return
    }
    const place = (c: Castle) => {
      c.setStage(stage)
      c.setBurning(burning)
      if (this.castle) this.scene.remove(this.castle.group)
      this.castle = c
      this.scene.add(c.group)
    }
    place(buildCastle(0, 0, 16, 0)) // the hand-built castle until the Castle Kit models load
    this.frameObject(this.castle!.group)
    try {
      const art = await loadArt()
      if (token === this.token) place(buildCastle(0, 0, 16, 0, art.castle))
    } catch { /* keep the hand-built castle */ }
  }

  /** Frames a building whole: far enough that its bounding sphere fits the view, looking a little down on it. */
  private frameObject(o: THREE.Object3D, reach = 0) {
    o.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(o)
    const c = box.getCenter(new THREE.Vector3())
    // firing: the dummy's circle too (a little cropped at the corners: the tower is what we look at)
    const r = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2, reach * 0.62)
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.05
    this.controls.target.copy(c)
    this.camera.position.copy(c).add(new THREE.Vector3(0.55, 0.45, 0.7).normalize().multiplyScalar(dist))
    this.controls.minDistance = r * 0.8
    this.controls.maxDistance = dist * 3
  }

  /** An Of Fire and Fang piece from its own focus: the orbit three-quarter view, or the game's follow camera
   *  (GAME_CAM, looking north) on the piece. */
  private frameYard() {
    const y = this.yard!, f = y.focus
    if (this.fangView.gameCam) {
      this.camera.fov = y.cam.fov; this.camera.updateProjectionMatrix()
      const look = new THREE.Vector3(f.x, 0, f.z)
      this.camera.position.set(look.x, y.cam.up, look.z + y.cam.back)
      this.camera.lookAt(look)
      this.controls.target.copy(look)
      this.controls.enabled = false
      return
    }
    this.camera.fov = 40; this.camera.updateProjectionMatrix()
    this.controls.enabled = true
    const dist = y.radius / Math.sin(THREE.MathUtils.degToRad(20)) * 0.95
    this.controls.target.copy(f)
    this.camera.position.copy(f).add(new THREE.Vector3(0.55, 0.32, 0.78).normalize().multiplyScalar(dist))
    this.controls.minDistance = 2
    this.controls.maxDistance = dist * 3
  }

  /** Of Fire and Fang controls: time of day, the camera, the server's shade box, the gate and the bell. */
  setFangSabotaged(on: boolean) { this.fangView.sabotaged = on; this.yard?.setSabotaged(on) }
  setFangTime(t: FangTime) { this.fangView.time = t; this.yard?.setTime(t) }
  setFangCam(game: boolean) { this.fangView.gameCam = game; if (this.yard?.group.visible) this.frameYard() }
  turnFang() { void this.yard?.turn() }
  setFangBoxes(on: boolean) { this.yard?.setBoxes(on) }
  toggleGate() { this.yard?.toggleGate() }
  ringBell() { this.yard?.ring() }
  setBushFill(f: number) { this.yard?.setBushFill(f) }

  setLevel(level: number) { this.level = level; if (this.tower) { this.tower.setLevel(level); this.frameObject(this.tower.root, this.firingOn ? RANGE + 6 : 0) } }

  private type = ''

  /** One frame of the tower's attack on the dummy at `target`. */
  private fire(dt: number, target: THREE.Vector3, aim: number) {
    const tw = this.tower!
    const f = fireOf(this.type)
    const muzzles = (tw.muzzles.length ? tw.muzzles : [tw.muzzle]).map((m) => m.getWorldPosition(new THREE.Vector3()))
    const n = shotsDue(this.t, dt, f.every)
    const hit = target.clone().setY(3.8)
    for (let k = 0; k < n; k++) {
      const shot = this.nextId++
      const from = muzzles[shot % muzzles.length]
      if (f.mode === 'tracer') this.effects.tracer(from, hit)
      else if (f.mode === 'lightning') this.effects.lightning([from, hit])
      else if (f.mode === 'ping') this.effects.ping(0, 0, 0, RANGE * 1.3, [hit])
      else if (f.mode === 'projectile' || f.mode === 'oil') {
        for (const m of muzzles) this.shots.push({ id: this.nextId++, kind: f.mode === 'oil' ? 'shell' : f.kind!, from: m, born: this.t, level: this.level })
      } else if (f.mode === 'arrow') {
        for (const m of muzzles) {
          const mesh = buildArrowBolt()
          this.scene.add(mesh)
          this.arrows.push({ mesh, from: m.clone(), to: hit.clone(), born: this.t, dist: m.distanceTo(hit) })
        }
      } else if (f.mode === 'aura') { // the beacon's boost: golden motes rising round it
        const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 3
        this.fx.glow.emit({ x: Math.cos(a) * r, y: 1, z: Math.sin(a) * r, life: 1.4, size: 1.2, endSize: 0.2, color: '#ffe08a', vy: 4, count: 2 })
      }
    }
    // continuous attacks
    this.effects.setBeams(f.mode === 'beam' ? muzzles.map((m, i) => ({ id: i + 1, from: m, to: hit, level: this.level })) : [], this.t)
    const jets: JetInput[] = f.mode === 'jet' ? muzzles.map((m, i) => ({ id: i + 1, x: m.x, y: m.y, z: m.z, aim, range: RANGE * 0.95, coneDegrees: 44 })) : []
    this.jets.update(jets, this.t, dt)
    // shots in flight: straight at the dummy; on arrival a blast (or, for oil, a slick)
    const rows = new Map<number, { row: ProjectileRow; x: number; z: number }>()
    this.shots = this.shots.filter((s) => {
      const k = flight(this.t - s.born, f.speed ?? 40, s.from.distanceTo(hit))
      if (k >= 1) {
        if (f.mode === 'oil') this.puddles.push({ id: s.id, x: hit.x, z: hit.z, until: this.t + 5 })
        else this.effects.blast(hit.x, hit.z, f.splash ?? 4, f.color)
        return false
      }
      const x = s.from.x + (hit.x - s.from.x) * k, z = s.from.z + (hit.z - s.from.z) * k
      rows.set(s.id, { row: [s.id, s.kind, x, z, s.level], x, z })
      return true
    })
    this.effects.setProjectiles(rows, dt)
    this.puddles = this.puddles.filter((p) => p.until > this.t)
    this.effects.setPuddles(this.puddles.map((p): PuddleRow => [p.id, p.x, p.z, 4, p.until - this.t, 0]), this.t)
    // arrows: a lob onto the dummy, nose along the flight; they stick for a moment, then go
    this.arrows = this.arrows.filter((a) => {
      const k = flight(this.t - a.born, f.speed ?? 60, a.dist)
      if (k > 2.5) { this.scene.remove(a.mesh); return false }
      const kk = Math.min(1, k)
      const lift = a.dist * 0.08
      const p = new THREE.Vector3().lerpVectors(a.from, a.to, kk).setY(arc(kk, a.from.y, a.to.y, lift))
      const ahead = new THREE.Vector3().lerpVectors(a.from, a.to, Math.min(1, kk + 0.02)).setY(arc(Math.min(1, kk + 0.02), a.from.y, a.to.y, lift))
      if (k < 1) { a.mesh.position.copy(p); a.mesh.lookAt(ahead); a.mesh.rotateY(-Math.PI / 2) }
      else if (!a.mesh.userData.hit) { a.mesh.userData.hit = true; this.fx.smoke.emit({ x: p.x, y: p.y, z: p.z, life: 0.5, size: 1, endSize: 2, color: '#c9a95a', alpha: 0.6, count: 4, spread: 0.6 }) }
      return true
    })
  }
  /** The player colour of a Castle Squabble building (roofs, flags, doors). */
  setColor(css: string) { this.color = css; this.built?.setColor(css) }

  /** A Castle Squabble building's baked sprite on grass as the game shows it (1x full-map camera, and 3x). */
  async gameView(): Promise<HTMLCanvasElement | null> {
    const a = this.built
    if (!a) return null
    if (!this.grass) {
      this.grass = new Image()
      this.grass.src = '/art-textures/grass_color.jpg'
    }
    await this.grass.decode().catch(() => undefined)
    return a.gameView(this.color, this.grass)
  }

  setStage(stage: number) { this.castle?.setStage(stage) }
  setBurning(on: boolean) { this.castle?.setBurning(on) }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.t += dt
    if (this.tower) {
      // the head turns to its target (TD convention: aim = atan2(z, x), head.rotation.y = -aim)
      const d = dummyAt(this.t, RANGE)
      const aim = this.firingOn ? d.aim : this.t * 0.6
      if (this.firingOn) { this.dummy.position.set(d.x, 0, d.z); this.dummy.rotation.y = -aim + Math.PI / 2 }
      if (this.tower.turns) this.tower.head.rotation.y = -aim
      this.tower.aimWeapons(null, aim)
      this.tower.animate(this.t, this.firingOn)
      this.tower.root.updateMatrixWorld(true)
      if (this.firingOn) this.fire(dt, this.dummy.position, aim)
    }
    this.effects.update(this.t, this.camera, this.host.clientWidth, this.host.clientHeight)
    if (this.castle) { this.castle.group.updateMatrixWorld(true); this.castle.update(this.t, dt, this.fx) }
    this.fx.glow.update(dt)
    this.fx.smoke.update(dt)
    if (this.yard?.group.visible) this.yard.update(dt, now)
    if (this.controls.enabled) this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.yard?.dispose()
    this.resizeObs.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
