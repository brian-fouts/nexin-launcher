// The crowd test's 3D view: N characters wandering a meadow under a top-down game camera (a character ~75 px
// tall), with live fps, draw calls and triangles. Loaded only on the Crowd page.
import * as THREE from 'three'
import { CharacterActor } from './menagerieCharacter'
import { CHARACTERS, characterUrl, frameDt, type CharacterDetail, type Creature } from './menagerieLogic'
import { FpsMeter, TARGET, animModeFor, cameraHeightFor, castOf, crowdRoster, groundInView, rng, scatter } from './crowdLogic'

export type CrowdStats = { fps: number; calls: number; triangles: number; updateMs: number; renderMs: number; count: number }

const FOV = 35
/** An actor counts as on screen while a sphere this big around its middle touches the view (body + gun + margin, so a
 *  gun last posed on screen never hangs at the edge once its body walks off). */
const VIEW_RADIUS = 1.6
const frustum = new THREE.Frustum()
const viewM = new THREE.Matrix4()
const sphere = new THREE.Sphere(new THREE.Vector3(), VIEW_RADIUS)

export class CrowdScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200)
  private sun = new THREE.DirectionalLight('#fff1dc', 2.8)
  private actors: { a: CharacterActor; goal: THREE.Vector3; next: number; busy: boolean }[] = []
  /** Everyone attacks over and over (gunners fire: the gunner.md B2 benchmark); off: now and then a fight move. */
  fire = false
  private field: [number, number] = [24, 16]
  private raf = 0
  private last = performance.now()
  private meter = new FpsMeter(1000)
  private token = 0
  private resizeObs: ResizeObserver
  private shown = 0
  private rand = rng(7)
  private timing = { update: 0, render: 0 }
  private frame = 0
  onStats: (s: CrowdStats) => void = () => {}

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.info.autoReset = true
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color('#a9bfd6')
    this.sun.position.set(8, 20, 6)
    this.sun.shadow.mapSize.set(2048, 2048)
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 })
    this.sun.shadow.bias = -0.0004
    this.scene.add(this.sun, new THREE.HemisphereLight('#dfe8f4', '#5c5444', 1.2))
    const load = (f: string, srgb: boolean) => {
      const t = new THREE.TextureLoader().load(`/art-textures/${f}`)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(40, 40)
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: load('grass_color.jpg', true), normalMap: load('grass_normal.jpg', false), roughness: 1 }))
    ground.receiveShadow = true
    this.scene.add(ground)
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    this.loop()
  }

  private resize() {
    const w = this.host.clientWidth || 900, h = this.host.clientHeight || 600
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    // the game's camera: straight down (a little tilt), a character TARGET.px tall
    const H = cameraHeightFor(TARGET.px, h, FOV)
    this.camera.position.set(0, H, H * 0.12)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
    const [gw, gd] = groundInView(H, FOV, w / h)
    this.field = [gw * 0.9, gd * 0.85]
  }

  /** Replaces the crowd: `count` characters from `cast` (default the whole roster), round robin, at the given detail. */
  async build(count: number, detail: CharacterDetail, shadows: boolean, onProgress?: (done: number) => void,
    cast: readonly Creature[] = crowdRoster(CHARACTERS)): Promise<boolean> {
    const token = ++this.token
    this.renderer.shadowMap.enabled = shadows
    this.sun.castShadow = shadows
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material) (m.material as THREE.Material).needsUpdate = true })
    this.actors.forEach(({ a }) => a.dispose())
    this.actors = []
    const who = castOf(count, cast)
    const spots = scatter(count, this.field[0], this.field[1], 3)
    const made: typeof this.actors = []
    for (let i = 0; i < count; i++) {
      const c = who[i]
      const a = await CharacterActor.load(characterUrl(c.model!, detail), new THREE.Vector3(spots[i][0], 0, spots[i][1]), c.prop, c.moves, { crowd: true, height: c.height, breath: c.breath, tint: c.tint, weapon: c.weapon })
      if (token !== this.token) { a.dispose(); made.forEach((m) => m.a.dispose()); return false }
      a.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = shadows })
      this.scene.add(a.object)
      made.push({ a, goal: this.pick(), next: performance.now() + 2000 + this.rand() * 6000, busy: false })
      onProgress?.(i + 1)
    }
    this.actors = made
    this.shown = count
    return true
  }

  private pick(): THREE.Vector3 {
    return new THREE.Vector3((this.rand() - 0.5) * this.field[0], 0, (this.rand() - 0.5) * this.field[1])
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = frameDt(now, this.last)
    this.last = now
    this.meter.tick(now)
    const t0 = performance.now()
    this.frame++
    this.camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(viewM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    for (let i = 0; i < this.actors.length; i++) {
      const s = this.actors[i]
      const p = s.a.position
      if (p.distanceTo(s.goal) < 0.5) s.goal = this.pick()
      s.a.move({ speed: s.a.gears.walk ?? 1.3, heading: Math.atan2(s.goal.x - p.x, s.goal.z - p.z) })
      if (this.fire && !s.busy && s.a.actions.includes('attack')) { // attack again as soon as the last one ends
        s.busy = true
        void s.a.play('attack').then(() => { s.busy = false })
      } else if (!this.fire && now > s.next) { // now and then a fight move, like in play
        const acts = s.a.actions.filter((n) => n !== 'die' && n !== 'hit')
        if (acts.length) void s.a.play(acts[Math.floor(this.rand() * acts.length)])
        s.next = now + 4000 + this.rand() * 8000
      }
      sphere.center.set(s.a.position.x, s.a.position.y + 0.9, s.a.position.z)
      s.a.update(dt, animModeFor(i, this.frame, frustum.intersectsSphere(sphere)))
    }
    const t1 = performance.now()
    this.renderer.render(this.scene, this.camera)
    const t2 = performance.now()
    this.timing.update = this.timing.update * 0.9 + (t1 - t0) * 0.1
    this.timing.render = this.timing.render * 0.9 + (t2 - t1) * 0.1
    const info = this.renderer.info.render
    if (Math.round(now / 250) !== Math.round((now - dt * 1000) / 250)) {
      this.onStats({ fps: this.meter.fps, calls: info.calls, triangles: info.triangles,
        updateMs: this.timing.update, renderMs: this.timing.render, count: this.shown })
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.token++
    this.resizeObs.disconnect()
    this.actors.forEach(({ a }) => a.dispose())
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
