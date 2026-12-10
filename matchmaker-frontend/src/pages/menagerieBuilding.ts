// A Castle Squabble building in the Menagerie's Buildings group (art brief 2026-12-10: the owner reviews new building
// art here): built live from the game's RECIPES (src/castle, shared copies of arcade-frontend's) with the stone
// shader, in metres at the game's scale, player colour from the swatches. `gameView` bakes the sprite exactly as the
// game does (same rig) and draws it on grass at the full-map camera (1x) and 3x.
import * as THREE from 'three'
import { flatten } from '../stronghold/td/render/art'
import { loadRock } from '../castle/stoneShader'
import { GRAIN_UNITS, RECIPES, TILE_UNITS } from '../castle/castleBuildingsLogic'
import { BakeRig, buildingMaterial, loadKit, recipeGeometry, type Kit } from '../castle/castleKitGeometry'
import { buildMerchantStall } from '../castle/merchantStall'
import { BUILDING, gameViewSize } from './menagerieLogic'

/** The shop building (docs/art/shop-stall.md): the shared merchant stall, Chonk Sticks' 36 x 60 footprint, game units
 *  in metres like the units (a grunt is 80 units, 1.8 m), lanterns lit (the in-reach look); the arcade's tilted camera. */
export const SHOP = { kind: 'shop', w: 36, d: 60, metres: 1.8 / 80, tilt: 0.6 }

type Listener = (e: { name?: string }) => void

export class BuildingActor {
  readonly object = new THREE.Group()
  readonly position = new THREE.Vector3()
  readonly gaits: string[] = []
  readonly actions: string[] = []
  readonly gears: Record<string, number> = { walk: 0 } // it never moves
  readonly stats = { vertices: 0, bones: 0, triangles: 0 }
  size = 1
  private player = { value: new THREE.Color() }
  private geo: THREE.BufferGeometry | null = null
  private mat: THREE.Material | null = null

  private constructor(at: THREE.Vector3, readonly kind: string, private kit: Kit | null, private rock: THREE.Texture | null, color: string) {
    this.position.copy(at)
    this.object.position.copy(at)
    this.player.value.set(color)
    if (kind === SHOP.kind) { this.shop(); return }
    if (!kit) return
    this.geo = recipeGeometry(kit, RECIPES[kind])
    if (!this.geo) return
    // grain: grainScale() repeats per kit tile, the building here is BUILDING.metres a tile
    this.mat = buildingMaterial(kit, rock, { value: TILE_UNITS / GRAIN_UNITS / BUILDING.metres }, this.player)
    const mesh = new THREE.Mesh(this.geo, this.mat)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.scale.setScalar(BUILDING.metres)
    this.object.add(mesh)
    this.stats.vertices = this.geo.attributes.position.count
    this.stats.triangles = this.geo.attributes.position.count / 3
    this.geo.computeBoundingBox()
    const s = this.geo.boundingBox!.getSize(new THREE.Vector3())
    this.size = Math.max(s.x, s.y, s.z) * BUILDING.metres * 1.8 // framed with room round it
  }

  static async load(at: THREE.Vector3, kind: string, color: string): Promise<BuildingActor> {
    if (kind === SHOP.kind) return new BuildingActor(at, kind, null, null, color)
    const [kit, rock] = await Promise.all([loadKit(flatten), loadRock().catch(() => null)])
    if (!RECIPES[kind]) throw new Error(`no building recipe "${kind}"`)
    return new BuildingActor(at, kind, kit, rock, color)
  }

  /** The shared shop stall, centred on the actor, lanterns lit. No player colour: every side's stall is the same. */
  private shop() {
    const s = buildMerchantStall({ w: SHOP.w, d: SHOP.d, lit: true })
    s.position.set(-SHOP.w / 2, 0, -SHOP.d / 2)
    const holder = new THREE.Group()
    holder.add(s)
    holder.scale.setScalar(SHOP.metres)
    this.object.add(holder)
    s.traverse((o) => { // the lanterns' lights shrink with the model: range in metres, strength by the falloff
      const l = o as THREE.PointLight
      if (l.isPointLight) { l.distance *= SHOP.metres; l.intensity *= Math.pow(SHOP.metres, l.decay) }
    })
    s.traverse((o) => {
      const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null
      if (!g) return
      this.stats.vertices += g.attributes.position.count
      this.stats.triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
    })
    this.size = SHOP.d * SHOP.metres * 2
  }

  /** The shop stall from the arcade's tilted game camera (sun top left, shadow to the bottom right), the same square
   *  of game units the building sprites cover; transparent around it. */
  private bakeShop(px: number): HTMLCanvasElement {
    const units = 2 * 2.4 * 65
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    r.setPixelRatio(1); r.setSize(px, px); r.setClearColor(0, 0)
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15
    const scene = new THREE.Scene()
    const s = buildMerchantStall({ w: SHOP.w, d: SHOP.d, lit: true })
    s.position.set(-SHOP.w / 2, 0, -SHOP.d / 2)
    scene.add(s, new THREE.HemisphereLight('#dfe8ff', '#6b7a53', 1.7))
    const sun = new THREE.DirectionalLight('#fff1dc', 2.6)
    sun.position.set(-50, 230, -62); sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 500 })
    sun.shadow.bias = -0.0005
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.38 }))
    ground.receiveShadow = true
    scene.add(sun, sun.target, ground)
    const c = Math.cos(SHOP.tilt), half = units / 2
    const cam = new THREE.OrthographicCamera(-half, half, half * c, -half * c, 1, 4000)
    cam.position.set(0, 1500 * c, 1500 * Math.sin(SHOP.tilt)); cam.lookAt(0, 0, 0)
    r.render(scene, cam)
    const out = document.createElement('canvas')
    out.width = out.height = px
    out.getContext('2d')!.drawImage(r.domElement, 0, 0)
    r.dispose()
    return out
  }

  /** The roofs', flags', doors' and targets' colour (a player's colour, CSS). */
  setColor(css: string) { this.player.value.set(css) }

  /** The baked sprite as the game draws it, on grass: 1x at the full-map camera and 3x beside it (CSS px, drawn at
   *  the screen's pixel ratio). */
  async gameView(css: string, grass: HTMLImageElement | null): Promise<HTMLCanvasElement> {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const { w, h, one, three } = gameViewSize()
    const out = document.createElement('canvas')
    out.width = Math.round(w * dpr); out.height = Math.round(h * dpr)
    out.style.maxWidth = `${w}px`; out.style.maxHeight = `${h}px`
    const g = out.getContext('2d')!
    g.scale(dpr, dpr)
    if (grass?.complete && grass.naturalWidth) {
      const pat = g.createPattern(grass, 'repeat')!
      pat.setTransform(new DOMMatrix().scale(BUILDING.grassPx / grass.naturalWidth))
      g.fillStyle = pat
    } else g.fillStyle = '#4c7a2c'
    g.fillRect(0, 0, w, h)
    let img: HTMLCanvasElement | HTMLImageElement
    if (this.kind === SHOP.kind) img = this.bakeShop(512)
    else {
      if (!this.geo || !this.kit) return out
      const rig = new BakeRig(this.kit, this.rock)
      img = rig.bake(this.geo, css, 512, RECIPES[this.kind].draw)
      rig.dispose()
    }
    g.drawImage(img, one.x - one.size / 2, one.y - one.size / 2, one.size, one.size)
    g.save() // the 3x view: the middle of the sprite, in its own square
    g.beginPath(); g.rect(three.x - three.size * 0.3, 24, three.size * 0.6, h - 24); g.clip()
    g.drawImage(img, three.x - three.size / 2, three.y - three.size / 2, three.size, three.size)
    g.restore()
    g.font = '12px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3
    for (const [t, x] of [['1x (full-map camera)', 8], ['3x', one.x + one.size / 2 + 8]] as const) { g.strokeText(t, x, h - 8); g.fillText(t, x, h - 8) }
    return out
  }

  on(_type: string, _fn: Listener) { /* a building never acts */ }
  move(_o: { speed: number; heading?: number; gait?: string }) { /* it never moves */ }
  stop() { /* */ }
  async play(verb: string, _opts?: unknown): Promise<string> { return verb === 'stand' ? 'done' : 'refused' }
  update(_dt: number) { /* still */ }

  dispose() {
    this.object.removeFromParent()
    this.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose() })
    this.geo?.dispose()
    this.mat?.dispose()
  }
}
