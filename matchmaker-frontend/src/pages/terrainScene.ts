// The Terrain page's 3D view: a tile map (terrainLogic) built as a landscape: photo-scanned snow drifts, glossy
// ice, packed-snow paths, the open sea with ice floes, snow-capped boulders and falling snow. Orbit it, or look
// straight down the way the games do. Loaded only on the Terrain page.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { IceLand, iceSky } from './iceLand'
import { RIPPLE_SLIDERS, rippleDetail, type Ripple } from './iceRipples'
import { ICE_SHAPE, framePropPiece, type Landscape, type Piece } from './terrainLogic'
import { FangLand } from './fangLand'
import { HEMI_UNITS, LIGHT_KEYS, POOLED_LIGHTS, SUN_UNITS, TORCH, poolLights, sunDirection, timeLight, type FangKey, type FangTime } from './fangLogic'

const T = ICE_SHAPE.tile
const MARGIN_LEVEL = 10 // tiles of landscape beyond a level's edge, so it never ends in a cliff
const PIECE_MARGIN = 3 // a catalogue piece: a small patch, a little snow round it

export type View = 'orbit' | 'game'

export class TerrainScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private persp = new THREE.PerspectiveCamera(40, 1, 0.5, 600)
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400)
  private controls: OrbitControls
  private land: IceLand | null = null
  private sun = new THREE.DirectionalLight('#fff4e6', 2.6)
  private raf = 0
  private last = performance.now()
  private size = new THREE.Vector2(1, 1)
  private resizeObs: ResizeObserver
  private view: View = 'orbit'
  private extent = new THREE.Vector2(1, 1)
  private fog = new THREE.Fog('#d4e0ea', 70, 220)
  private hemi = new THREE.HemisphereLight('#cfe0f5', '#8796a8', 1.1)
  /** Of Fire and Fang: the piece shown, its phase, and the fixed light pool (cto L1: created once, never removed). */
  private fang: FangLand | null = null
  private time: FangTime = 'noon'
  private key: FangKey = 'day'
  private pool: THREE.PointLight[] = []
  private ice: { env: THREE.Texture | null; bg: THREE.Color | THREE.Texture | null } = { env: null, bg: null }
  private skies = new Map<FangKey, THREE.Texture>()
  private fangBg = new THREE.Color()

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.95
    host.appendChild(this.renderer.domElement)
    iceSky(this.renderer, this.scene)
    this.ice = { env: this.scene.environment, bg: this.scene.background as THREE.Color | THREE.Texture | null }
    this.scene.fog = this.fog
    this.sun.position.set(-30, 40, 22)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.04
    this.scene.add(this.sun, this.sun.target, this.hemi)
    for (let i = 0; i < POOLED_LIGHTS; i++) {
      const l = new THREE.PointLight(TORCH.color, 0, TORCH.range, 2)
      this.pool.push(l)
      this.scene.add(l)
    }
    this.controls = new OrbitControls(this.persp, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.46
    this.controls.minDistance = 6
    this.controls.maxDistance = 140
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    this.loop()
  }

  private resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    this.size.set(w, h)
    this.renderer.setSize(w, h)
    this.persp.aspect = w / h
    this.persp.updateProjectionMatrix()
    this.fitOrtho()
  }

  /** Straight down, the whole map in view (as the games show a level). */
  private fitOrtho() {
    const [W, H] = [this.extent.x, this.extent.y]
    const aspect = this.size.x / this.size.y
    const half = Math.max(H / 2, W / 2 / aspect) * 1.04
    Object.assign(this.ortho, { left: -half * aspect, right: half * aspect, top: half, bottom: -half })
    this.ortho.position.set(W / 2, 120, H / 2)
    this.ortho.up.set(0, 0, -1)
    this.ortho.lookAt(W / 2, 0, H / 2)
    this.ortho.updateProjectionMatrix()
  }

  setView(v: View) {
    this.view = v
    this.scene.fog = v === 'orbit' ? this.fog : null // the top-down camera is high up: fog would grey it all
    this.controls.enabled = v === 'orbit'
  }

  /** Builds a landscape or one catalogue piece (replacing the one shown). */
  show(l: Landscape | Piece) {
    this.clear()
    if ('fang' in l && l.fang) { this.showFang(l); return }
    this.iceLook()
    const map = l.map
    const piece = 'group' in l
    const MARGIN = piece ? PIECE_MARGIN : MARGIN_LEVEL
    const cols = map[0].length, rows = map.length
    const W = cols * T, H = rows * T
    this.extent.set(W, H)
    this.fitOrtho()
    this.controls.target.set(W / 2, 0, H / 2)
    const tall = piece && (l.trees?.length || l.props?.some((p) => p.kind === 'waterfall')) ? 1 : 0 // trees stand ~8 m: look at their middle, from further off
    if (piece) {
      this.controls.target.set(W / 2, tall * 3.5, H / 2)
      // props are small (a snowman, a log): come in closer than for a surface
      const near = l.props?.length && !tall ? 0.6 : 1
      this.persp.position.set(W / 2 - W * 0.45 * near, Math.max(W, H) * (0.55 + tall * 0.2) * near, H / 2 + Math.max(W, H) * (1.05 + tall * 0.45) * near)
    }
    else this.persp.position.set(W / 2 - W * 0.15, Math.max(W, H) * 0.62, H / 2 + H * 1.05)
    const sc = this.sun.shadow.camera
    const r = Math.max(W, H) * 0.62
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 })
    sc.updateProjectionMatrix()
    this.sun.position.set(W / 2 - 30, 45, H / 2 + 24)
    this.sun.target.position.set(W / 2, 0, H / 2)

    this.land = new IceLand(map, { margin: MARGIN, trees: piece ? (l.trees ?? []) : undefined, props: piece ? (l.props ?? []) : undefined, fog: piece && l.fog ? 1 : 0, ripples: piece ? l.ripples : undefined,
      rippleDetail: rippleDetail([{ x: 0, z: 0, amp: 0, freq: RIPPLE_SLIDERS.freq.max, reach: 1 }]) }) // room for the tightest slider
    this.scene.add(this.land.group)
    if (piece && !tall && this.land.props.length) { // centre the props themselves (the snowman stands on a drift)
      this.land.group.updateMatrixWorld(true)
      const box = new THREE.Box3()
      for (const o of this.land.props) box.expandByObject(o)
      const f = framePropPiece(box.min.toArray(), box.max.toArray())
      this.controls.target.fromArray(f.target)
      this.persp.position.fromArray(f.camera)
      this.controls.update()
    }
  }

  /** The ice pieces' sky, light and fog (as before any Of Fire and Fang piece). */
  private iceLook() {
    this.scene.environment = this.ice.env
    this.scene.background = this.ice.bg
    this.fog.color.set('#d4e0ea'); this.fog.near = 70; this.fog.far = 220
    this.sun.color.set('#fff4e6'); this.sun.intensity = 2.6
    this.hemi.color.set('#cfe0f5'); this.hemi.groundColor.set('#8796a8'); this.hemi.intensity = 1.1
    this.renderer.toneMappingExposure = 0.95
    this.pool.forEach((p) => { p.intensity = 0 })
  }

  /** An Of Fire and Fang piece: its own ground and trees, lit by the Day / Dusk / Night keys (fangLogic). */
  private showFang(p: Piece) {
    this.fang = new FangLand(p.fang!, this.renderer)
    this.scene.add(this.fang.group)
    const v = this.fang.view
    this.controls.target.fromArray(v.target)
    this.persp.position.fromArray(v.camera)
    this.controls.update()
    this.scene.environment = null
    this.setTime(this.time)
  }

  /** A gradient sky for the water's reflections, one per phase (built once). */
  private skyFor(phase: FangKey): THREE.Texture {
    let t = this.skies.get(phase)
    if (t) return t
    const k = LIGHT_KEYS[phase].sky
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const sky = new THREE.Scene()
    const zen = new THREE.Color(k.zenith), hor = new THREE.Color(k.horizon)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { zen: { value: zen }, hor: { value: hor } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 zen, hor; varying vec3 d; void main(){ gl_FragColor = vec4(d.y > 0.0 ? mix(hor, zen, pow(d.y, 0.5)) : hor * 0.35, 1.0); }',
    }))
    sky.add(dome)
    t = pmrem.fromScene(sky, 0).texture
    dome.geometry.dispose(); (dome.material as THREE.Material).dispose(); pmrem.dispose()
    this.skies.set(phase, t)
    return t
  }

  /** Dawn ... Night for the Of Fire and Fang pieces: the game's moving sun and that time's key (brief 1.4, 1.4a; cto L1). */
  setTime(time: FangTime) {
    this.time = time
    if (!this.fang) return
    const { key, light: k, azimuth, elevation } = timeLight(time), v = this.fang.view
    this.key = key
    const [dx, dy, dz] = sunDirection(elevation, azimuth)
    const [tx, , tz] = v.target
    this.sun.color.set(k.sun.color)
    this.sun.intensity = k.sun.intensity * SUN_UNITS
    this.sun.position.set(tx + dx * 90, dy * 90, tz + dz * 90)
    this.sun.target.position.set(tx, 0, tz)
    const sc = this.sun.shadow.camera, r = v.radius * 1.35
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 260 })
    sc.updateProjectionMatrix()
    this.hemi.color.set(k.hemi.sky); this.hemi.groundColor.set(k.hemi.ground); this.hemi.intensity = k.hemi.intensity * HEMI_UNITS * k.ambient
    this.fog.color.set(k.fog.color); this.fog.near = k.fog.near; this.fog.far = k.fog.far
    this.scene.background = this.fangBg.set(k.fog.color)
    this.renderer.toneMappingExposure = k.exposure
    this.fang.setPhase(key, this.skyFor(key))
  }

  /** Points the pooled lights at the fires nearest the camera's focus; the rest stay dark (never removed). */
  private lightPool(now: number) {
    const torches = this.fang && LIGHT_KEYS[this.key].torches ? this.fang.torches : []
    const pick = poolLights(torches.map((t) => t.toArray() as [number, number, number]), this.controls.target.toArray() as [number, number, number])
    this.pool.forEach((l, i) => {
      const k = pick[i]
      if (k < 0) { l.intensity = 0; return }
      l.position.copy(torches[k])
      const f = Math.sin(now * 0.011 + k) * 0.5 + Math.sin(now * 0.023 + k * 2) * 0.3 + Math.sin(now * 0.0047) * 0.2
      l.intensity = TORCH.intensity * (1 + TORCH.flicker * f)
    })
  }

  /** Reshapes the rippled ice in place (the amplitude and intensity sliders). */
  setRipples(rs: Ripple[]) { this.land?.setRipples(rs) }

  private clear() {
    this.land?.dispose()
    this.land = null
    this.fang?.dispose()
    this.fang = null
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.land?.update(dt, now, this.view === 'orbit')
    if (this.fang) { this.fang.update(dt, now, this.persp); this.lightPool(now) }
    if (this.view === 'orbit') this.controls.update()
    this.renderer.render(this.scene, this.view === 'orbit' ? this.persp : this.ortho)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.clear()
    this.skies.forEach((t) => t.dispose())
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
