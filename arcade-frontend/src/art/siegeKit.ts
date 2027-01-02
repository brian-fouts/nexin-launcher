// Nexin Siege's base kit in three.js: the geometry of siegeKitGeometry.ts and siegeKitFlag.ts with four shared materials
// (so a whole base is a handful of draw calls), the game's one light set-up and its camera (docs/art/nexin-siege.md
// "Camera and scale").
import * as THREE from 'three'
import { buildFlag, FAN_LEAN, fanAngle, flagSide, type FlagPose, type FlagState } from './siegeKitFlag'
import { MATS, Mesh as Tris, type Kit, type Mat } from './siegeKitGeometry'

export const TEXTURES = '/art-textures/siege/'
export type KitMaterials = Record<Mat | 'cloth', THREE.Material>

export async function loadKit(url: (u: string) => string = (u) => u): Promise<KitMaterials> {
  const tl = new THREE.TextureLoader()
  const tex = async (n: string, colour: boolean) => { const t = await tl.loadAsync(url(`${TEXTURES}${n}.webp`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t }
  const mat = async (n: string, bump: number) => { const [map, normalMap] = await Promise.all([tex(n, true), tex(`${n}-n`, false)]); return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(bump, bump), vertexColors: true, roughness: 0.85, metalness: 0 }) }
  const [steel, floor, ground] = await Promise.all([mat('steel', 0.8), mat('floor', 1), mat('ground', 1)])
  return { steel, floor, ground, glow: new THREE.MeshBasicMaterial({ vertexColors: true }), cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }) }
}

function fill(g: THREE.BufferGeometry, t: Tris): void {
  for (const [name, a, k] of [['position', t.pos, 3], ['normal', t.nor, 3], ['uv', t.uv, 2], ['color', t.col, 3]] as const) {
    const was = g.getAttribute(name) as THREE.BufferAttribute | undefined
    if (was && was.array.length === a.length) { (was.array as Float32Array).set(a); was.needsUpdate = true } else g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), k))
  }
}
/** One mesh per material. The ground and the floor cast nothing. */
export function kitMeshes(kit: Kit, m: KitMaterials): THREE.Group {
  const out = new THREE.Group()
  for (const k of MATS) {
    if (!kit[k].tris) continue
    const g = new THREE.BufferGeometry(); fill(g, kit[k])
    const o = new THREE.Mesh(g, m[k]); o.name = k; o.receiveShadow = k !== 'glow'; o.castShadow = k === 'steel' || k === 'ground'; out.add(o)
  }
  return out
}

/** A flag that waves: planted, on a back, or dropped. */
export class SiegeFlag {
  readonly root = new THREE.Group()
  private pole = new THREE.BufferGeometry(); private sheet = new THREE.BufferGeometry()
  private side = 1; private dx = 1; private dz = 0; private lean = 0
  readonly n: number
  constructor(m: KitMaterials, n: number) {
    this.n = n
    for (const [g, k] of [[this.pole, m.steel], [this.sheet, m.cloth]] as const) { const o = new THREE.Mesh(g, k); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.root.add(o) }
  }
  /** (dx, dz): where the cloth streams; it swings round rather than jumping. The i-th of the k flags on one back: they fan out instead */
  update(state: FlagState, x: number, y: number, z: number, dx: number, dz: number, t: number, dt: number, i = 0, k = 1): void {
    const fan = state === 'carried' && k > 1 ? fanAngle(i, k) : 0
    if (fan) { dx = Math.sin(fan); dz = -Math.cos(fan); x += Math.sign(fan) * 0.16 }
    this.lean += (fan * FAN_LEAN - this.lean) * (1 - Math.exp(-dt * 9))
    const l = Math.hypot(dx, dz) || 1, a = Math.atan2(this.dx, this.dz), w = Math.atan2(dx / l, dz / l), d = Math.atan2(Math.sin(w - a), Math.cos(w - a)), b = a + d * (1 - Math.exp(-dt * 9))
    this.dx = Math.sin(b); this.dz = Math.cos(b); this.side = flagSide(this.side, this.dx, dt)
    const p: FlagPose = { state, x, y, z, dx: this.dx, dz: this.dz, t, side: this.side, lean: k > 1 ? this.lean : 0 }, f = buildFlag(p, this.n)
    fill(this.pole, f.steel.steel); fill(this.sheet, f.cloth.glow)
  }
  dispose(): void { this.pole.dispose(); this.sheet.dispose(); this.root.removeFromParent() }
}

/** from the ground to the sun */
export const SUN = [-0.47, 0.819, -0.329] as const
/** The one light set-up, the same everywhere on the map: a pale sun from the upper left (55 degrees, one 1024 shadow),
 *  a soft fill from the camera's side so the faces you see are never black, and a little sky. */
export class SiegeLight {
  readonly sun = new THREE.DirectionalLight('#fff0db', 2)
  private from = new THREE.Vector3(...SUN)
  constructor(scene: THREE.Scene, half = 24) {
    const s = this.sun, c = s.shadow.camera
    s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03
    c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 1; c.far = 120
    const f = new THREE.DirectionalLight('#eef4ff', 1.95); f.position.set(-1.5, 2.6, 9.6)
    scene.add(s, s.target, f, f.target, new THREE.HemisphereLight('#dbe6f2', '#5a5148', 1.05))
    this.follow(0, 0)
  }
  /** the shadow box moves with the view, in whole shadow texels so edges don't crawl */
  follow(x: number, z: number): void {
    const t = (2 * this.sun.shadow.camera.right) / 1024, a = Math.round(x / t) * t, b = Math.round(z / t) * t
    this.sun.target.position.set(a, 0, b); this.sun.position.copy(this.from).multiplyScalar(60).add(this.sun.target.position); this.sun.target.updateMatrixWorld()
  }
}

/** The game's camera: orthographic, 60 degrees down, never turning. Pixels per metre, not zoom. */
export const CAMERA_DOWN = Math.PI / 3
/** the two scales players see: 1280 x 720 and 1920 x 1080 */
export const GAME_PX = [28, 49] as const
export function aimCamera(c: THREE.OrthographicCamera, x: number, z: number, w: number, h: number, pxPerMetre: number, y = 0.9): void {
  c.left = -w / pxPerMetre / 2; c.right = -c.left; c.top = h / pxPerMetre / 2; c.bottom = -c.top; c.near = 1; c.far = 200
  c.position.set(x, y + Math.sin(CAMERA_DOWN) * 80, z + Math.cos(CAMERA_DOWN) * 80); c.up.set(0, 1, 0); c.lookAt(x, y, z); c.updateProjectionMatrix()
}
