// The Effects page's 3D view: one special effect at a time, looping on a stone court at dusk (so light-giving
// effects read), with a straw target to hit. Particles are pooled sprites coloured over their life (effectsLogic
// ramps). Loaded only on the Effects page.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { KICK, RAMPS, arc, bolt, phase, rampAt, recoil, type EffectId, type Ramp } from './effectsLogic'
import { loadGun, muzzleFx, type GunTemplate, type MuzzleFx } from './longGuns'
import { makeArrow } from './menagerieProps'
import { SunBurnFx, addScorch, scorchStep, type ScorchU } from './fangBurn'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** Of Fire and Fang sun burn (art 6.2): the vampire runs in place in daylight for SUN_S of the loop, then in shade. */
const SUN_S = 6

const TARGET = new THREE.Vector3(0, 1.1, -3)
const ORIGIN = new THREE.Vector3(0, 1.4, 7)
/** Where the blunderbuss's grip sits on its rest, aimed at the target (plan 18c). */
const GUN_AT = new THREE.Vector3(0.5, 1.2, 3.4)

function softTexture(hard = 0.4): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(hard, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}
/** Lumpy smoke puff (noise inside a soft circle). */
function smokeTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 14 + Math.random() * 22
    const r = g.createRadialGradient(x, y, 0, x, y, rad)
    r.addColorStop(0, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
  }
  return new THREE.CanvasTexture(c)
}

type Kind = { tex: THREE.Texture; ramp: Ramp; additive: boolean; opacity: number }
type P = { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number; size: number; grow: number; lift: number; drag: number; kind: Kind; spin: number }

/** A pool of sprites: spawn with a velocity and a life; they move, rise or fall, grow and recolour. */
class Particles {
  private live: P[] = []
  private free: THREE.Sprite[] = []
  constructor(private parent: THREE.Object3D) {}
  spawn(kind: Kind, at: THREE.Vector3, v: THREE.Vector3, o: { life: number; size: number; grow?: number; lift?: number; drag?: number; spin?: number }) {
    const s = this.free.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }))
    const m = s.material
    m.map = kind.tex
    m.blending = kind.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    m.rotation = Math.random() * Math.PI * 2
    m.needsUpdate = true
    s.position.copy(at)
    s.visible = true
    this.parent.add(s)
    this.live.push({ s, v: v.clone(), age: 0, life: o.life, size: o.size, grow: o.grow ?? 1, lift: o.lift ?? 0, drag: o.drag ?? 0.5, kind, spin: o.spin ?? 0 })
  }
  update(dt: number) {
    for (const p of this.live) {
      p.age += dt
      const k = p.age / p.life
      p.v.multiplyScalar(Math.max(0, 1 - dt * p.drag))
      p.v.y += p.lift * dt
      p.s.position.addScaledVector(p.v, dt)
      if (p.s.position.y < 0.03) { p.s.position.y = 0.03; p.v.y = Math.abs(p.v.y) * 0.15 }
      const [r, g, b] = rampAt(p.kind.ramp, k)
      const m = p.s.material
      m.color.setRGB(r, g, b, THREE.SRGBColorSpace) // ramps are picked as sRGB colours
      m.opacity = p.kind.opacity * Math.min(1, k * 8) * (1 - k)
      m.rotation += p.spin * dt
      p.s.scale.setScalar(p.size * (1 + (p.grow - 1) * k))
    }
    this.live = this.live.filter((p) => { if (p.age < p.life) return true; p.s.visible = false; p.s.removeFromParent(); this.free.push(p.s); return false })
  }
  clear() { for (const p of this.live) { p.s.removeFromParent(); this.free.push(p.s) } this.live = [] }
  dispose() { this.clear(); for (const s of this.free) s.material.dispose() }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const randDir = () => new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize()

export class EffectsScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300)
  private controls: OrbitControls
  private parts: Particles
  private stage = new THREE.Group() // the effect's own meshes (cleared on switch)
  private light = new THREE.PointLight('#ffffff', 0, 18)
  private raf = 0
  private last = performance.now()
  private time = 0
  private prev = 0
  private carry: Record<string, number> = {}
  private effect: EffectId = 'fire'
  private resizeObs: ResizeObserver
  private tex = { soft: softTexture(0.4), spark: softTexture(0.1), smoke: smokeTexture() }
  private K: Record<string, Kind>
  private stuck: { o: THREE.Object3D; until: number }[] = []
  private state: Record<string, unknown> = {}
  private framed = false
  // the blunderbuss (plan 18c): the shared gun file's node tree on a wooden rest, outside `stage` (whose meshes are
  // disposed on every switch: the gun's geometry and materials belong to the gun cache); its muzzle fx pool (P3)
  private gun = new THREE.Group()
  private gunKick = new THREE.Group()
  private gunT: GunTemplate | null = null
  private gunFx: MuzzleFx | null = null
  private gunLoading = false
  private shotAt = -1e9
  private scratch = { at: new THREE.Vector3(), dir: new THREE.Vector3() }
  // the sun burn (art 6.2): the private-art vampire under a day sun (its own rig, on only for this effect)
  private burnFx = new SunBurnFx()
  private vamp: { root: THREE.Object3D; mixer: THREE.AnimationMixer; u: ScorchU; anchors: THREE.Object3D[]; pts: THREE.Vector3[] } | null = null
  private vampLoading = false
  private day = new THREE.Group()
  private daySun = new THREE.DirectionalLight('#fff1dc', 3.2)

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color('#1b2330')
    this.scene.fog = new THREE.Fog('#1b2330', 25, 70)
    const moon = new THREE.DirectionalLight('#9fb3d6', 1.5)
    moon.position.set(-8, 14, 6)
    moon.castShadow = true
    this.scene.add(moon, new THREE.HemisphereLight('#6a7c9c', '#2a241e', 1.6), this.light, this.stage)
    // the court: flagstones (photo-scanned rock, darkened) in a ring of grass
    const load = (f: string, rep: number, srgb: boolean) => {
      const t = new THREE.TextureLoader().load(f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: load('/art-textures/grass_color.jpg', 64, true), normalMap: load('/art-textures/grass_normal.jpg', 64, false), roughness: 1 }))
    grass.receiveShadow = true
    const court = new THREE.Mesh(new THREE.CircleGeometry(12, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: load('/art-textures/ice/rock_color.jpg', 5, true), normalMap: load('/art-textures/ice/rock_normal.jpg', 5, false), roughness: 0.9, color: '#8a8580' }))
    court.position.y = 0.01
    court.receiveShadow = true
    this.scene.add(grass, court, this.target())
    this.gun.visible = false
    this.daySun.position.set(6, 14, 8); this.daySun.castShadow = true
    this.day.add(this.daySun, this.daySun.target, new THREE.HemisphereLight('#bcd2ee', '#5a5040', 1.4))
    this.day.visible = false
    this.scene.add(this.day, this.burnFx.points)
    this.gun.add(this.gunKick)
    this.scene.add(this.gun)
    this.parts = new Particles(this.scene)
    const k = (ramp: Ramp, tex: THREE.Texture, additive: boolean, opacity = 1): Kind => ({ ramp, tex, additive, opacity })
    this.K = {
      flame: k(RAMPS.fire, this.tex.soft, true, 0.9), smoke: k(RAMPS.smoke, this.tex.smoke, false, 0.45), ember: k(RAMPS.fire, this.tex.spark, true),
      frost: k(RAMPS.frost, this.tex.soft, true, 0.22), mist: k(RAMPS.frost, this.tex.smoke, false, 0.3),
      water: k(RAMPS.water, this.tex.spark, false, 0.9), spray: k(RAMPS.water, this.tex.soft, false, 0.5),
      poison: k(RAMPS.poison, this.tex.smoke, false, 0.3), bubble: k(RAMPS.poison, this.tex.spark, true, 0.8),
      plague: k(RAMPS.plague, this.tex.smoke, false, 0.35),
      arcane: k(RAMPS.arcane, this.tex.soft, true), holy: k(RAMPS.holy, this.tex.soft, true, 0.8),
      spark: k([[0, [1, 1, 0.9]], [0.5, [1, 0.6, 0.2]], [1, [0.6, 0.1, 0]]], this.tex.spark, true),
      streak: k([[0, [1, 1, 0.95]], [1, [0.7, 0.75, 0.8]]], this.tex.spark, true, 0.7),
      dust: k([[0, [0.5, 0.45, 0.4]], [1, [0.35, 0.32, 0.3]]], this.tex.smoke, false, 0.6),
    }
    this.camera.position.set(9, 6, 11)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 1.2, 0)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.48
    this.controls.minDistance = 3
    this.controls.maxDistance = 40
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    if (window.location.search.includes('debug')) (window as unknown as { __fx: EffectsScene }).__fx = this
    this.loop()
  }

  /** A straw archery butt on a stand, the thing every effect is aimed at. */
  private target(): THREE.Object3D {
    const g = new THREE.Group()
    const c = document.createElement('canvas'); c.width = c.height = 256
    const x = c.getContext('2d')!
    const rings = ['#d9c58a', '#f2efe6', '#2b2b2b', '#2f6db5', '#c8322b', '#e8c23a']
    rings.forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.arc(128, 128, 128 - i * 21, 0, Math.PI * 2); x.fill() })
    for (let i = 0; i < 900; i++) { x.strokeStyle = `rgba(120,90,40,${Math.random() * 0.25})`; x.beginPath(); const a = Math.random() * 6.3, r = Math.random() * 128; x.moveTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); x.lineTo(128 + Math.cos(a) * r + rnd(-6, 6), 128 + Math.sin(a) * r + rnd(-6, 6)); x.stroke() }
    const face = new THREE.CanvasTexture(c); face.colorSpace = THREE.SRGBColorSpace
    const straw = new THREE.MeshStandardMaterial({ color: '#b89a5a', roughness: 1 })
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.45, 40), [straw, new THREE.MeshStandardMaterial({ map: face, roughness: 1 }), straw])
    butt.rotation.x = Math.PI / 2
    butt.position.copy(TARGET)
    butt.castShadow = true
    const wood = new THREE.MeshStandardMaterial({ color: '#5a3d24', roughness: 0.85 })
    for (const sx of [-0.5, 0.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.08), wood)
      leg.position.set(TARGET.x + sx, 1.0, TARGET.z - 0.35)
      leg.rotation.x = -0.18
      leg.castShadow = true
      g.add(leg)
    }
    g.add(butt)
    return g
  }

  private resize() {
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  show(id: EffectId) {
    if (id !== this.effect || !this.framed) { // frame each effect (arrows are small: watch them from the side, close)
      this.framed = true
      const [cam, at] = id === 'arrows' ? [[7, 3.2, 3.5], [0, 2.3, 1.5]] : id === 'blunderbuss' ? [[2.3, 1.9, 6.1], [-0.1, 1.15, 1.2]] : id === 'fang-burn' ? [[5, 6.5, 10], [0, 1.7, 1]] : [[9, 6, 11], [0, 1.2, 0]]
      this.camera.position.set(cam[0], cam[1], cam[2])
      this.controls.target.set(at[0], at[1], at[2])
    }
    this.effect = id
    this.time = this.prev = 0
    this.parts.clear()
    for (const o of [...this.stage.children]) { o.removeFromParent(); o.traverse((m) => { if (m instanceof THREE.Mesh || m instanceof THREE.Line) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) } }) }
    this.stuck = []
    this.state = {}
    this.light.intensity = 0
    this.gun.visible = id === 'blunderbuss'
    const burn = id === 'fang-burn'
    this.day.visible = burn
    this.scene.background = new THREE.Color(burn ? '#9fb6cf' : '#1b2330'); (this.scene.fog as THREE.Fog).color.set(burn ? '#9fb6cf' : '#1b2330')
    if (this.vamp) { this.vamp.root.visible = burn; this.vamp.u.uScorch.value = 0 }
    for (let k = 0; k < 4; k++) this.burnFx.drop(k)
    if (burn) this.loadVampire()
    this.shotAt = -1e9
    if (id === 'blunderbuss') this.loadBlunderbuss()
  }

  /** `per` particles a second (fractional counts carry to the next frame). */
  private rate(key: string, per: number, dt: number, fn: () => void) {
    this.carry[key] = (this.carry[key] ?? 0) + per * dt
    for (; this.carry[key] >= 1; this.carry[key]--) fn()
  }
  /** True once each loop as the phase passes `at`. */
  private crossed(at: number, period: number) {
    const a = phase(this.prev, period), b = phase(this.time, period)
    return a <= b ? a < at && b >= at : a < at || b >= at
  }

  private tick(dt: number) {
    const P = this.parts, K = this.K, t = this.time
    const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const flicker = 0.75 + 0.25 * Math.sin(t * 23) * Math.sin(t * 7.7)
    switch (this.effect) {
      case 'fire': {
        const base = v3(0, 0.15, 0)
        if (!this.stage.children.length) this.logs()
        this.rate('f', 220, dt, () => P.spawn(K.flame, base.clone().add(v3(rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5))), v3(rnd(-0.3, 0.3), rnd(1.8, 3.2), rnd(-0.3, 0.3)), { life: rnd(0.5, 0.9), size: rnd(0.6, 0.9), grow: 0.3, lift: 1.5, drag: 1 }))
        this.rate('s', 30, dt, () => P.spawn(K.smoke, base.clone().add(v3(rnd(-0.3, 0.3), 1.6, rnd(-0.3, 0.3))), v3(rnd(-0.2, 0.4), rnd(1, 1.6), rnd(-0.2, 0.2)), { life: rnd(2.5, 4), size: 0.8, grow: 4, lift: 0.3, drag: 0.3, spin: rnd(-0.5, 0.5) }))
        this.rate('e', 25, dt, () => P.spawn(K.ember, base.clone().add(v3(rnd(-0.4, 0.4), 0.3, rnd(-0.4, 0.4))), v3(rnd(-0.6, 0.6), rnd(2.5, 5), rnd(-0.6, 0.6)), { life: rnd(1, 2), size: 0.07, grow: 0.5, lift: -0.5, drag: 0.4 }))
        this.light.color.set('#ff8a3c'); this.light.position.set(0, 1.2, 0); this.light.intensity = 30 * flicker
        break
      }
      case 'frost': {
        if (this.crossed(0.02, 3)) {
          for (let i = 0; i < 160; i++) { const d = randDir(); d.y = Math.abs(d.y) * 0.35; P.spawn(i % 3 ? K.frost : K.mist, v3(0, 0.6, 0), d.multiplyScalar(rnd(3, 9)), { life: rnd(0.8, 1.6), size: rnd(0.4, 0.8), grow: 2.2, lift: -0.8, drag: 2.2 }) }
          this.frostGround()
          this.shards()
        }
        const ph = phase(t, 3)
        this.light.color.set('#9fd6ff'); this.light.position.set(0, 1, 0); this.light.intensity = 40 * Math.max(0, 1 - ph * 4)
        this.fade(ph, 3)
        break
      }
      case 'water': {
        const pool = this.pool()
        const ph = phase(t, 2.5)
        const rock = this.state.rock as THREE.Mesh
        rock.position.set(0, ph < 0.3 ? 6 - 6 * (ph / 0.3) ** 2 : -1, 0)
        if (this.crossed(0.3, 2.5)) {
          for (let i = 0; i < 160; i++) { const a = rnd(0, Math.PI * 2), sp = rnd(1.5, 3.5); P.spawn(K.water, v3(Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5), v3(Math.cos(a) * sp, rnd(3, 6.5), Math.sin(a) * sp), { life: rnd(0.8, 1.3), size: rnd(0.08, 0.16), lift: -9.8, drag: 0.1 }) }
          for (let i = 0; i < 40; i++) P.spawn(K.spray, v3(rnd(-0.6, 0.6), 0.3, rnd(-0.6, 0.6)), v3(rnd(-1, 1), rnd(1, 3), rnd(-1, 1)), { life: rnd(0.8, 1.4), size: 0.6, grow: 2.5, lift: -2, drag: 1 })
          this.state.ripple = 0
        }
        const rip = this.state.ripples as THREE.Mesh[]
        rip.forEach((r, i) => {
          const k = ph < 0.3 ? 0 : (ph - 0.3) / 0.7 - i * 0.12
          r.visible = k > 0
          r.scale.setScalar(0.5 + Math.max(0, k) * 7)
          ;(r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - k))
        })
        void pool
        break
      }
      case 'oil': {
        const ph = phase(t, 6)
        const slick = this.slick()
        slick.scale.setScalar(0.2 + Math.min(1, ph / 0.35) * 2.8)
        ;(slick.material as THREE.MeshPhysicalMaterial).opacity = ph > 0.9 ? (1 - ph) * 10 : 1
        if (ph > 0.45 && ph < 0.92) {
          this.rate('of', 260, dt, () => { const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 2.6; P.spawn(K.flame, v3(Math.cos(a) * r, 0.15, Math.sin(a) * r * 0.75), v3(0, rnd(1.2, 2.6), 0), { life: rnd(0.5, 0.9), size: rnd(0.7, 1.1), grow: 0.35, lift: 1.2, drag: 1 }) })
          this.rate('os', 40, dt, () => P.spawn(K.smoke, v3(rnd(-1.5, 1.5), 1.4, rnd(-1.2, 1.2)), v3(rnd(-0.2, 0.3), rnd(1.2, 2), 0), { life: rnd(3, 4), size: 0.9, grow: 4, lift: 0.3, drag: 0.3 }))
          this.light.color.set('#ff7a30'); this.light.position.set(0, 1, 0); this.light.intensity = 35 * flicker
        } else { this.light.color.set('#dfe8ff'); this.light.position.set(2.5, 4, 4); this.light.intensity = 40 } // a lamp on the spill before it burns
        break
      }
      case 'poison': {
        this.rate('p', 45, dt, () => P.spawn(K.poison, v3(rnd(-2, 2), rnd(0.2, 0.6), rnd(-2, 2)), v3(rnd(-0.4, 0.4), rnd(0, 0.2), rnd(-0.4, 0.4)), { life: rnd(3, 5), size: rnd(1.5, 2.5), grow: 2, drag: 0.2, spin: rnd(-0.3, 0.3) }))
        this.rate('b', 12, dt, () => P.spawn(K.bubble, v3(rnd(-1.5, 1.5), 0.1, rnd(-1.5, 1.5)), v3(0, rnd(0.3, 0.8), 0), { life: rnd(1, 2), size: 0.12 }))
        this.light.color.set('#7dff5a'); this.light.position.set(0, 0.8, 0); this.light.intensity = 6
        break
      }
      case 'plague': {
        this.rate('m', 30, dt, () => P.spawn(K.plague, v3(rnd(-1.6, 1.6), rnd(0.3, 1.2), rnd(-1.6, 1.6)), v3(rnd(-0.3, 0.3), rnd(0, 0.3), rnd(-0.3, 0.3)), { life: rnd(3, 5), size: rnd(1.2, 2.2), grow: 1.8, drag: 0.2, spin: rnd(-0.3, 0.3) }))
        this.flies(t)
        break
      }
      case 'missile': {
        if (this.crossed(0.02, 2.5)) this.state.shots = [0, 1, 2].map((i) => ({ side: (i - 1) * 3.5, up: rnd(1.5, 3), delay: i * 0.12 }))
        const ph = phase(t, 2.5) * 2.5
        for (const s of (this.state.shots as { side: number; up: number; delay: number }[] | undefined) ?? []) {
          const k = (ph - s.delay) / 0.9
          if (k < 0 || k > 1) continue
          // a curve: out to the side, then in onto the target
          const a = ORIGIN, c = TARGET.clone().add(v3(0, 0, 0.3)), mid = a.clone().lerp(c, 0.5).add(v3(s.side, s.up, 0))
          const p = a.clone().multiplyScalar((1 - k) ** 2).add(mid.clone().multiplyScalar(2 * k * (1 - k))).add(c.clone().multiplyScalar(k * k))
          P.spawn(K.arcane, p, v3(0, 0, 0), { life: 0.35, size: 0.55, grow: 0.2, drag: 0 })
          P.spawn(K.arcane, p.clone().add(randDir().multiplyScalar(0.1)), randDir().multiplyScalar(0.5), { life: 0.7, size: 0.15, drag: 1 })
          if (k > 0.97) for (let i = 0; i < 30; i++) P.spawn(K.arcane, c, randDir().multiplyScalar(rnd(2, 5)), { life: rnd(0.3, 0.6), size: 0.2, drag: 3 })
        }
        this.light.color.set('#a070ff'); this.light.position.copy(TARGET).add(v3(0, 0, 1)); this.light.intensity = ph > 0.85 && ph < 1.3 ? 25 : 3
        break
      }
      case 'laser': {
        const beam = this.beam()
        const ph = phase(t, 3)
        const on = ph < 0.7
        beam.visible = on
        if (on) {
          const w = 1 + 0.15 * Math.sin(t * 60)
          beam.scale.set(w, 1, w)
          const hit = TARGET.clone().add(v3(0, 0, 0.25))
          this.rate('ls', 120, dt, () => P.spawn(K.spark, hit, randDir().add(v3(0, 0.6, 0.8)).normalize().multiplyScalar(rnd(2, 6)), { life: rnd(0.3, 0.8), size: 0.08, lift: -9, drag: 0.3 }))
          this.rate('lm', 15, dt, () => P.spawn(K.smoke, hit.clone().add(v3(0, 0.2, 0.2)), v3(0, 1, 0.3), { life: 2, size: 0.4, grow: 3, lift: 0.3 }))
          this.light.color.set('#ff3a2a'); this.light.position.copy(hit).add(v3(0, 0, 0.6)); this.light.intensity = 30
        } else this.light.intensity = 0
        break
      }
      case 'beam': {
        const col = this.column()
        const ph = phase(t, 4)
        const k = ph < 0.15 ? ph / 0.15 : ph > 0.8 ? (1 - ph) / 0.2 : 1
        col.scale.set(k, 1, k)
        ;(col.material as THREE.MeshBasicMaterial).opacity = 0.32 * k
        this.rate('h', 60 * k, dt, () => { const a = rnd(0, Math.PI * 2), r = rnd(0, 1.1); P.spawn(K.holy, v3(Math.cos(a) * r, 0.1, Math.sin(a) * r), v3(0, rnd(1, 3), 0), { life: rnd(1.5, 2.5), size: rnd(0.08, 0.18), drag: 0 }) })
        this.light.color.set('#fff0c0'); this.light.position.set(0, 2, 0); this.light.intensity = 30 * k
        break
      }
      case 'smoke': {
        if (this.crossed(0.02, 5)) for (let i = 0; i < 70; i++) P.spawn(K.smoke, v3(rnd(-0.5, 0.5), 0.4, rnd(-0.5, 0.5)), randDir().setY(Math.random() * 0.6).multiplyScalar(rnd(1.5, 4)), { life: rnd(4, 5), size: rnd(1.2, 2), grow: 3.5, lift: 0.15, drag: 0.8, spin: rnd(-0.4, 0.4) })
        this.rate('sk', 12, dt, () => P.spawn(K.smoke, v3(rnd(-1, 1), 0.5, rnd(-1, 1)), v3(rnd(-0.3, 0.3), rnd(0.3, 0.8), rnd(-0.3, 0.3)), { life: rnd(4, 5), size: 1.5, grow: 3, lift: 0.1, drag: 0.3, spin: rnd(-0.3, 0.3) }))
        break
      }
      case 'explosion': {
        const ph = phase(t, 3.5)
        if (this.crossed(0.02, 3.5)) {
          for (let i = 0; i < 120; i++) P.spawn(K.flame, v3(0, 0.6, 0), randDir().setY(Math.abs(Math.random())).multiplyScalar(rnd(2, 7)), { life: rnd(0.5, 1), size: rnd(1, 1.8), grow: 1.5, lift: 2, drag: 3 })
          for (let i = 0; i < 50; i++) P.spawn(K.smoke, v3(rnd(-0.5, 0.5), 1, rnd(-0.5, 0.5)), randDir().setY(Math.random() + 0.5).multiplyScalar(rnd(1, 3)), { life: rnd(3, 4), size: 1.5, grow: 3, lift: 0.8, drag: 1, spin: rnd(-0.5, 0.5) })
          for (let i = 0; i < 70; i++) P.spawn(K.spark, v3(0, 0.6, 0), randDir().setY(Math.random() * 1.5).normalize().multiplyScalar(rnd(6, 14)), { life: rnd(0.6, 1.4), size: 0.09, lift: -9.8, drag: 0.2 })
          this.debris()
        }
        this.light.color.set('#ffb060'); this.light.position.set(0, 1.5, 0); this.light.intensity = 120 * Math.max(0, 1 - ph * 6)
        break
      }
      case 'lightning': {
        const ph = phase(t, 2)
        this.lightning(ph)
        this.light.color.set('#b8d4ff'); this.light.position.set(0, 3, 0); this.light.intensity = ph < 0.25 ? 50 * (Math.sin(t * 80) > 0 ? 1 : 0.3) : 0
        break
      }
      case 'blunderbuss': {
        if (this.gunT && this.gunFx && this.crossed(0.12, 3)) {
          const m = this.gunKick.children[0], a = this.gunT.anchors
          m.updateWorldMatrix(true, false)
          const at = m.localToWorld(this.scratch.at.copy(a.muzzle)), dir = this.scratch.dir.set(0, 0, 1).transformDirection(m.matrixWorld)
          this.gunFx.emit('spread', at, dir) // flash, 8-12 pellets in a ~10 deg cone, 4-6 smoke puffs; no light (P4)
          this.shotAt = t
        }
        const k = recoil(t - this.shotAt)
        this.gunKick.position.z = -KICK.back * k
        this.gunKick.rotation.x = -KICK.lift * k
        break
      }
      case 'fang-burn': {
        const v = this.vamp
        if (!v) break
        const ph = phase(t, 10) * 10, inSun = ph < SUN_S
        this.daySun.intensity = inSun ? 3.2 : 0.7 // the shade: the sun off the vampire (a cloud's shadow over the court)
        v.mixer.update(dt)
        v.root.updateMatrixWorld(true)
        v.anchors.forEach((b, i) => b.getWorldPosition(v.pts[i]))
        this.burnFx.light = inSun ? 1 : 0.55
        this.burnFx.emit(0, v.pts, inSun ? ph : null, dt)
        v.u.uScorch.value = scorchStep(v.u.uScorch.value, inSun ? ph : null, dt)
        break
      }
      case 'arrows': {
        if (this.crossed(0.02, 3)) this.state.volley = Array.from({ length: 6 }, (_, i) => ({ at: TARGET.clone().add(v3(rnd(-0.45, 0.45), rnd(-0.45, 0.45), 0.25)), from: ORIGIN.clone().add(v3(rnd(-1.5, 1.5), 0, rnd(0, 1))), delay: i * 0.09, a: null as THREE.Object3D | null }))
        const ph = phase(t, 3) * 3
        for (const s of (this.state.volley as { at: THREE.Vector3; from: THREE.Vector3; delay: number; a: THREE.Object3D | null }[] | undefined) ?? []) {
          const k = (ph - s.delay) / 0.75
          if (k < 0) continue
          if (!s.a) { s.a = makeArrow(); s.a.scale.setScalar(2.5); this.stage.add(s.a) } // 2.5x: a real 8 mm shaft is sub-pixel here
          const kk = Math.min(1, k)
          const p = new THREE.Vector3(...arc(s.from.toArray() as [number, number, number], s.at.toArray() as [number, number, number], 1.6, kk))
          const q = new THREE.Vector3(...arc(s.from.toArray() as [number, number, number], s.at.toArray() as [number, number, number], 1.6, Math.min(1, kk + 0.01)))
          const dir = q.clone().sub(p).normalize()
          if (kk < 1) { s.a.position.copy(p); s.a.lookAt(p.clone().add(dir)); P.spawn(K.streak, p, new THREE.Vector3(), { life: 0.18, size: 0.14, grow: 0.4 }) }
          else if (!s.a.userData.hit) s.a.position.copy(s.at).addScaledVector(s.a.getWorldDirection(new THREE.Vector3()), -0.75 * 2.5 * 0.7) // head sunk in the straw
          if (k >= 1 && !s.a.userData.hit) { s.a.userData.hit = true; for (let i = 0; i < 8; i++) P.spawn(K.dust, s.at, randDir().multiplyScalar(1.2), { life: 0.6, size: 0.2, grow: 2 }) }
        }
        if (this.crossed(0.98, 3)) this.show('arrows')
        break
      }
    }
    for (const s of this.stuck) if (t > s.until) s.o.visible = false
  }

  /** The fang-vampire (private art at /art) running in place on the court with the burn layer over the run; loaded once.
   *  Its materials get the shared scorch uniform (fangBurn.addScorch). Missing art: the court stays empty. */
  private loadVampire() {
    if (this.vamp || this.vampLoading) return
    this.vampLoading = true
    new GLTFLoader().loadAsync('/art/characters/fang-vampire.glb').then((g) => {
      const root = g.scene, u: ScorchU = { uScorch: { value: 0 } }
      root.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(root, true)
      root.scale.multiplyScalar(1.9 / Math.max(0.1, box.max.y - box.min.y))
      root.position.set(0, 0, 1)
      root.rotation.y = Math.PI / 2
      const anchors: THREE.Object3D[] = []
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => addScorch(x, u)) }
        if (/(Head|LeftShoulder|RightShoulder|LeftHand|RightHand)$/.test(o.name)) anchors.push(o)
      })
      const mixer = new THREE.AnimationMixer(root), clip = (n: string) => g.animations.find((c) => c.name === n)
      const run = clip('run'), burn = clip('burn')
      if (run) mixer.clipAction(run).play()
      if (burn) mixer.clipAction(burn).setEffectiveWeight(10).play() // the upper-body layer wins over the run's arms
      this.scene.add(root)
      this.vamp = { root, mixer, u, anchors, pts: anchors.map(() => new THREE.Vector3()) }
      root.visible = this.effect === 'fang-burn'
      this.burnFx.setViewport(this.renderer.domElement.height || 600, this.camera.fov)
    }, () => { this.vampLoading = false })
  }

  /** The blunderbuss on a wooden shooting rest, aimed at the target; loaded once (the gun file is cached, P1). */
  private loadBlunderbuss() {
    if (this.gunT || this.gunLoading) return
    this.gunLoading = true
    loadGun('blunderbuss', 'hero').then((t) => {
      this.gunT = t
      this.gunFx = muzzleFx(this.scene)
      const g = t.object.clone() // shares geometry and materials with the cache
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
      this.gunKick.add(g)
      this.gun.position.copy(GUN_AT)
      this.gun.lookAt(TARGET) // +Z (the barrel) toward the target
      this.gun.updateMatrixWorld(true)
      // the rest: a forked post under the fore-stock and a block post under the butt, standing on the court
      const wood = new THREE.MeshStandardMaterial({ color: '#5a3d24', roughness: 0.85 })
      const post = (local: THREE.Vector3, r: number) => {
        const top = this.gun.localToWorld(local.clone())
        const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, top.y, 8), wood)
        p.position.set(top.x, top.y / 2, top.z)
        p.castShadow = true
        this.gun.attach(p)
        return top
      }
      const fork = post(new THREE.Vector3(0, -0.055, t.anchors.support.z), 0.03)
      for (const side of [-1, 1]) {
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.12, 6), wood)
        prong.position.copy(fork).add(new THREE.Vector3(side * 0.035, 0.04, 0))
        prong.rotation.z = -side * 0.35
        prong.castShadow = true
        this.gun.attach(prong)
      }
      post(new THREE.Vector3(0, -0.13, t.anchors.butt.z + 0.08), 0.045)
      // 18c2: the night court left the gun a dark shape; a small warm key from the front-right and a cool rim from
      // behind pick out the wood and the brass bell (no shadows, short range: they light the rest only)
      const key = new THREE.SpotLight('#ffd2a0', 6, 4, 0.45, 0.6), rim = new THREE.PointLight('#a8c4ff', 3, 2.5)
      key.position.copy(this.gun.localToWorld(new THREE.Vector3(1.1, 0.9, 0.4)))
      key.target.position.copy(this.gun.localToWorld(new THREE.Vector3(0, 0, t.anchors.support.z)))
      rim.position.copy(this.gun.localToWorld(new THREE.Vector3(-0.5, 0.6, t.anchors.butt.z - 0.5)))
      for (const l of [key, key.target, rim]) this.gun.attach(l)
    }).catch((e) => console.warn('blunderbuss', e)).finally(() => { this.gunLoading = false })
  }

  // ---- props each effect needs (built on first use, cleared when switching)
  private logs() {
    const bark = new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.95 })
    const char = new THREE.MeshStandardMaterial({ color: '#1a1410', roughness: 1, emissive: '#ff4a10', emissiveIntensity: 0.4 })
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.4, 10), i % 2 ? bark : char)
      log.rotation.set(Math.PI / 2 - 0.35, (i / 5) * Math.PI * 2, 0, 'YXZ')
      log.position.set(Math.cos((i / 5) * Math.PI * 2) * 0.35, 0.3, Math.sin((i / 5) * Math.PI * 2) * 0.35)
      log.castShadow = true
      this.stage.add(log)
    }
    const stones = new THREE.MeshStandardMaterial({ color: '#6c6862', roughness: 0.9 })
    for (let i = 0; i < 11; i++) {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + Math.random() * 0.06), stones)
      st.position.set(Math.cos((i / 11) * Math.PI * 2) * 1.05, 0.1, Math.sin((i / 11) * Math.PI * 2) * 1.05)
      st.scale.y = 0.7
      this.stage.add(st)
    }
  }
  private frostGround() {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(128, 128, 10, 128, 128, 128)
    r.addColorStop(0, 'rgba(240,250,255,0.95)'); r.addColorStop(0.7, 'rgba(210,235,250,0.6)'); r.addColorStop(1, 'rgba(210,235,250,0)')
    g.fillStyle = r; g.fillRect(0, 0, 256, 256)
    g.strokeStyle = 'rgba(255,255,255,0.8)'
    for (let i = 0; i < 60; i++) { const a = Math.random() * 6.3; g.beginPath(); g.moveTo(128, 128); let x = 128, y = 128; for (let s = 0; s < 8; s++) { x += Math.cos(a + rnd(-0.5, 0.5)) * 12; y += Math.sin(a + rnd(-0.5, 0.5)) * 12; g.lineTo(x, y) } g.stroke() }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, roughness: 0.3 }))
    m.position.y = 0.03
    m.name = 'fade'
    this.stage.add(m)
  }
  private shards() {
    const ice = new THREE.MeshPhysicalMaterial({ color: '#cdeeff', roughness: 0.05, transmission: 0.6, thickness: 0.5, clearcoat: 1, transparent: true })
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(rnd(0.08, 0.18), rnd(0.5, 1.3), 5), ice)
      const a = rnd(0, Math.PI * 2), r = rnd(0.6, 2.6)
      s.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r)
      s.rotation.set(rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5))
      s.name = 'fade'
      this.stage.add(s)
    }
  }
  private fade(ph: number, _period: number) {
    for (const o of this.stage.children) if (o.name === 'fade') {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial
      m.opacity = ph > 0.7 ? (1 - ph) / 0.3 : 1
    }
    if (ph > 0.97) for (const o of [...this.stage.children]) if (o.name === 'fade') o.removeFromParent()
  }
  private pool(): THREE.Mesh {
    if (this.state.pool) return this.state.pool as THREE.Mesh
    const w = new THREE.Mesh(new THREE.CircleGeometry(4, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#16384a', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.92 }))
    w.position.y = 0.04
    this.stage.add(w)
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4), new THREE.MeshStandardMaterial({ color: '#6c6862', roughness: 0.9 }))
    rock.castShadow = true
    this.stage.add(rock)
    const ringMat = () => new THREE.MeshBasicMaterial({ color: '#cfe8f5', transparent: true, depthWrite: false })
    const ripples = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.5, 64).rotateX(-Math.PI / 2), ringMat()); r.position.y = 0.06; this.stage.add(r); return r })
    Object.assign(this.state, { pool: w, rock, ripples })
    return w
  }
  private slick(): THREE.Mesh {
    if (this.state.slick) return this.state.slick as THREE.Mesh
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(128 + rnd(-50, 50), 128 + rnd(-50, 50), rnd(25, 70), 0, Math.PI * 2); g.fill() }
    const alpha = new THREE.CanvasTexture(c)
    // the sheen: thin rainbow bands swirled over brown-black oil, drawn into the colour map and (faintly) the
    // emissive map, so the slick reads on dark stone at dusk (owner: the oil couldn't be seen)
    const s = document.createElement('canvas'); s.width = s.height = 256
    const h = s.getContext('2d')!
    h.fillStyle = '#2a1d12'; h.fillRect(0, 0, 256, 256)
    h.lineWidth = 12
    h.filter = 'blur(5px)' // soft, broad bands: a real sheen, not neon lines
    for (let i = 0; i < 30; i++) {
      const x = rnd(20, 236), y = rnd(20, 236), r = rnd(15, 70), a = rnd(0, Math.PI * 2)
      h.strokeStyle = `hsla(${(i * 37) % 360}, 55%, 45%, 0.3)`
      h.beginPath(); h.ellipse(x, y, r, r * rnd(0.3, 0.7), a, 0, Math.PI * rnd(0.8, 1.8)); h.stroke()
    }
    const sheen = new THREE.CanvasTexture(s)
    sheen.colorSpace = THREE.SRGBColorSpace
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ map: sheen, emissive: '#ffffff', emissiveMap: sheen, emissiveIntensity: 0.15, roughness: 0.06, clearcoat: 1,
        iridescence: 1, iridescenceIOR: 1.6, envMapIntensity: 2, alphaMap: alpha, transparent: true, depthWrite: false }))
    m.position.y = 0.03
    this.stage.add(m)
    this.state.slick = m
    return m
  }
  private beam(): THREE.Mesh {
    if (this.state.beam) return this.state.beam as THREE.Mesh
    const from = new THREE.Vector3(-6, 3.5, 6), to = TARGET.clone().add(new THREE.Vector3(0, 0, 0.25))
    const len = from.distanceTo(to)
    const g = new THREE.Group()
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8), new THREE.MeshBasicMaterial({ color: '#fff4f0' }))
    const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, len, 12), new THREE.MeshBasicMaterial({ color: '#ff3020', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }))
    g.add(core, halo)
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.6, 16), new THREE.MeshStandardMaterial({ color: '#555b63', metalness: 0.7, roughness: 0.35 }))
    emitter.position.copy(from)
    emitter.lookAt(to); emitter.rotateX(Math.PI / 2)
    this.stage.add(emitter)
    const mesh = new THREE.Mesh() // pivot holder
    mesh.add(g)
    mesh.position.copy(from).lerp(to, 0.5)
    mesh.lookAt(to); mesh.rotateX(Math.PI / 2)
    this.stage.add(mesh)
    this.state.beam = mesh
    return mesh
  }
  private column(): THREE.Mesh {
    if (this.state.col) return this.state.col as THREE.Mesh
    const c = document.createElement('canvas'); c.width = 4; c.height = 128
    const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 128)
    gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(0.5, 'rgba(255,240,200,0.7)'); gr.addColorStop(1, 'rgba(255,250,230,1)')
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128)
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 30, 32, 1, true),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    m.position.y = 15
    this.stage.add(m)
    this.state.col = m
    return m
  }
  private flies(t: number) {
    let swarm = this.state.flies as THREE.Points | undefined
    const N = 120
    if (!swarm) {
      swarm = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)),
        new THREE.PointsMaterial({ color: '#0a0a08', size: 0.06 }))
      this.stage.add(swarm)
      this.state.flies = swarm
    }
    const p = swarm.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < N; i++) {
      const a = t * (1.5 + (i % 5) * 0.4) + i * 2.4, r = 0.6 + (i % 7) * 0.22
      p.setXYZ(i, Math.cos(a) * r + Math.sin(t * 3 + i) * 0.2, 0.8 + Math.sin(t * 2.3 + i * 1.7) * 0.5 + (i % 4) * 0.2, Math.sin(a) * r + Math.cos(t * 2.7 + i) * 0.2)
    }
    p.needsUpdate = true
  }
  private debris() {
    const rock = new THREE.MeshStandardMaterial({ color: '#4d4843', roughness: 0.95 })
    const bits: { m: THREE.Mesh; v: THREE.Vector3 }[] = []
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.05, 0.14)), rock)
      m.position.set(0, 0.5, 0)
      m.castShadow = true
      this.stage.add(m)
      bits.push({ m, v: randDir().setY(rnd(0.5, 1.5)).normalize().multiplyScalar(rnd(4, 9)) })
    }
    this.state.debris = bits
  }
  private lightning(ph: number) {
    let rods = this.state.rods as THREE.Vector3[] | undefined
    if (!rods) {
      rods = [new THREE.Vector3(-4, 3, 1), new THREE.Vector3(0, 0, -1), TARGET.clone().add(new THREE.Vector3(0, 0, 0.3)), new THREE.Vector3(4, 0.2, 1)]
      const metal = new THREE.MeshStandardMaterial({ color: '#6a5a44', metalness: 0.8, roughness: 0.3 })
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 3, 12), metal)
      coil.position.set(-4, 1.5, 1); coil.castShadow = true
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 16), new THREE.MeshStandardMaterial({ color: '#cfd8e8', metalness: 1, roughness: 0.15, emissive: '#6090ff', emissiveIntensity: 0.4 }))
      ball.position.set(-4, 3.1, 1)
      this.stage.add(coil, ball)
      this.state.rods = rods
    }
    for (const o of [...this.stage.children]) if (o.name === 'bolt') { o.removeFromParent(); (o as THREE.Line).geometry.dispose() }
    if (ph > 0.25) return
    const seed = Math.floor(this.time * 30)
    const mat = (this.state.boltMat as THREE.LineBasicMaterial) ?? (this.state.boltMat = new THREE.LineBasicMaterial({ color: '#e8f0ff', transparent: true, blending: THREE.AdditiveBlending }))
    for (let i = 0; i < rods.length - 1; i++) {
      for (const [jit, s] of [[0.5, 0], [0.8, 1]] as const) {
        const pts = bolt(rods[i].toArray() as [number, number, number], rods[i + 1].toArray() as [number, number, number], 14, jit, seed * 7 + i * 3 + s)
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((q) => new THREE.Vector3(...q))), mat as THREE.LineBasicMaterial)
        line.name = 'bolt'
        this.stage.add(line)
      }
      if (Math.random() < 0.5) this.parts.spawn(this.K.holy, rods[i + 1], randDir(), { life: 0.3, size: 0.8, drag: 2 })
    }
  }

  /** Runs the effect forward `seconds` without drawing (?debug: lets a slow headless check see later phases). */
  advance(seconds: number) {
    for (let k = 0; k < seconds * 30; k++) this.step(1 / 30)
  }

  private step(dt: number) {
    this.prev = this.time
    this.time += dt
    this.tick(dt)
    const bits = this.state.debris as { m: THREE.Mesh; v: THREE.Vector3 }[] | undefined
    if (bits) for (const b of bits) {
      b.v.y -= 9.8 * dt
      b.m.position.addScaledVector(b.v, dt)
      if (b.m.position.y < 0.05) { b.m.position.y = 0.05; b.v.set(b.v.x * 0.4, Math.abs(b.v.y) * 0.25, b.v.z * 0.4) }
      b.m.rotation.x += b.v.length() * dt
    }
    this.parts.update(dt)
    this.burnFx.update(dt)
    this.gunFx?.tick()
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    this.step(Math.min(0.05, (now - this.last) / 1000))
    this.last = now
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.show(this.effect)
    this.parts.dispose()
    this.burnFx.dispose()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
