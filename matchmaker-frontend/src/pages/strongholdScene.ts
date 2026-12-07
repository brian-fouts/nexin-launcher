// The Stronghold page's 3D view: one building on a patch of grass, orbiting. Towers and the castle are Tower
// Defense's own models (src/stronghold/td). Loaded only on the Stronghold page.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildTower, type TowerModel } from '../stronghold/td/render/models'
import { buildCastle, type Castle } from '../stronghold/td/render/castle'
import { loadArt } from '../stronghold/td/render/art'
import { Particles, type FX } from '../stronghold/td/render/particles'
import type { Building } from './strongholdLogic'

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
  private fx: FX
  private raf = 0
  private last = performance.now()
  private t = 0
  private resizeObs: ResizeObserver
  private token = 0
  firing = false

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
    this.scene.add(this.sun, new THREE.HemisphereLight('#dfeaf7', '#5d6b3c', 1.2))
    const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#6f8a4a', roughness: 1 }))
    ground.receiveShadow = true
    this.scene.add(ground)
    const dot = softDot()
    this.fx = { glow: new Particles(3000, dot, true), smoke: new Particles(2000, dot, false) }
    this.scene.add(this.fx.glow.points, this.fx.smoke.points)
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

  private clear() {
    if (this.tower) this.scene.remove(this.tower.root)
    if (this.castle) this.scene.remove(this.castle.group)
    this.tower = null
    this.castle = null
  }

  /** Shows a building: a tower at `level`, or the castle at damage `stage` (burning or not). */
  async show(b: Building, level: number, stage: number, burning: boolean) {
    const token = ++this.token
    this.clear()
    if (b.kind === 'tower') {
      const t = buildTower(b.type!, b.color!)
      t.setLevel(level)
      this.tower = t
      this.scene.add(t.root)
      this.frameObject(t.root)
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
  private frameObject(o: THREE.Object3D) {
    o.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(o)
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2)
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.05
    this.controls.target.copy(c)
    this.camera.position.copy(c).add(new THREE.Vector3(0.55, 0.45, 0.7).normalize().multiplyScalar(dist))
    this.controls.minDistance = r * 0.8
    this.controls.maxDistance = dist * 3
  }

  setLevel(level: number) { if (this.tower) { this.tower.setLevel(level); this.frameObject(this.tower.root) } }
  setStage(stage: number) { this.castle?.setStage(stage) }
  setBurning(on: boolean) { this.castle?.setBurning(on) }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.t += dt
    if (this.tower) {
      const aim = this.t * 0.6
      if (this.tower.turns) this.tower.head.rotation.y = aim
      this.tower.aimWeapons(null, aim)
      this.tower.animate(this.t, this.firing)
    }
    if (this.castle) { this.castle.group.updateMatrixWorld(true); this.castle.update(this.t, dt, this.fx) }
    this.fx.glow.update(dt)
    this.fx.smoke.update(dt)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
