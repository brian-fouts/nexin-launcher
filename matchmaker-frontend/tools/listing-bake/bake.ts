// Offline bake of the game listing pictures (docs/art/game-listing.md; tech docs/tech/game-listing-pictures.md L3,
// P3). One picture per page load: ?pic=<slug> (specs/pictures.json). Renders the games' own models (Castle Squabble's
// castle, the Stronghold towers, TD's creeps, the Terrain snowman and pines) with one light rig, at 1024 x 1024, and
// leaves a PNG data URL in window.__bake for save.py, which downsamples it to the committed 256 x 256 WebP.
// Never part of the game build; private models are fetched from /art/ (vite.config.ts serves them in place).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import SPEC from './specs/pictures.json'
import { buildCastle } from '../../src/stronghold/td/render/castle'
import { loadArt } from '../../src/stronghold/td/render/art'
import { PuddleFires, type BurningSlick } from '../../src/stronghold/td/render/flame'
import { Particles, type FX } from '../../src/stronghold/td/render/particles'
import { buildTower } from '../../src/stronghold/td/render/models'
import { loadRock, setPlayer, stoneAll } from '../../src/castle/stoneShader'
import { attachToHand, makeAxe, makeDagger } from '../../src/pages/handWeapon'
import { buildSnowman, type PropMats } from '../../src/pages/iceProps'
import { PineForest, barkTexture } from '../../src/pages/terrainPines'
import { PLAYER_COLORS } from '../../src/pages/menagerieLogic'

type V3 = [number, number, number]
type Pic = { game: string; alt: string; kind: 'scene' | 'portrait'; seed: number; fov: number; camera: V3; target: V3;
  keyScale?: number; keyColor?: string; backdrop?: [string, string]; [k: string]: unknown }

const Q = new URLSearchParams(location.search)
const SLUG = Q.get('pic') ?? 'castle-squabble'
const PIC = (SPEC.pictures as Record<string, Pic>)[SLUG]
const N = SPEC.bake
const RED = PLAYER_COLORS[0]

/** Seeded random in [0, 1) (mulberry32). The bake also replaces Math.random with one, so the games' particle code
 *  (smoke, embers) gives the same picture every time (P3). */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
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

/** A smooth radial backdrop (centre colour to corner colour), drawn as the scene background (no grain: P/L2 bytes). */
function backdrop(centre: string, corner: string, cx = 0.5, cy = 0.45): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(512 * cx, 512 * cy, 0, 512 * cx, 512 * cy, 512 * 0.75)
  r.addColorStop(0, centre); r.addColorStop(1, corner)
  g.fillStyle = r; g.fillRect(0, 0, 512, 512)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const tex = (url: string, repeat = 1, srgb = true) => new THREE.TextureLoader().loadAsync(url).then((t) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
})

/** Particles.setViewportHeight for a perspective camera: point sizes in world units (size x (N/2)/tan(fov/2) / depth;
 *  the game's own Particles multiplies by 0.9). */
const pointScale = (fov: number) => N / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)) / 0.9

// ------------------------------------------------------------------------------------------------ the shared rig
type Rig = { key: THREE.DirectionalLight; fill: THREE.DirectionalLight; rim: THREE.DirectionalLight }

/** The set's light rig (brief "Light rig"), placed from the camera: key upper-left (azimuth -40, elevation 50), warm,
 *  the only shadow; fill from camera-right at ~22%; cool rim from behind-right at ~50%. `span`: shadow box size. */
function rig(scene: THREE.Scene, cam: THREE.PerspectiveCamera, target: THREE.Vector3, span: number, pic: Pic): Rig {
  const up = new THREE.Vector3(0, 1, 0)
  const back = cam.position.clone().sub(target).setY(0).normalize() // from the subject toward the camera
  const right = new THREE.Vector3().crossVectors(back.clone().negate(), up).normalize() // camera's right
  const dir = (az: number, el: number) => { // az: + to the camera's right, - left; from `back`
    const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el)
    const h = back.clone().multiplyScalar(Math.cos(a)).add(right.clone().multiplyScalar(Math.sin(a)))
    return h.multiplyScalar(Math.cos(e)).add(up.clone().multiplyScalar(Math.sin(e))).normalize()
  }
  const r = SPEC.rig, ks = pic.keyScale ?? 1
  const keyI = r.key.intensity * ks
  const key = new THREE.DirectionalLight(pic.keyColor ?? r.key.color, keyI)
  key.position.copy(target).add(dir(r.key.azimuth, r.key.elevation).multiplyScalar(span * 3))
  key.target.position.copy(target)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = span * 0.002
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: span * 0.5, far: span * 6 })
  const fill = new THREE.DirectionalLight(r.fill.color, r.key.intensity * r.fill.ratio)
  fill.position.copy(target).add(dir(75, 12).multiplyScalar(span * 3))
  fill.target.position.copy(target)
  const rim = new THREE.DirectionalLight(r.rim.color, r.key.intensity * r.rim.ratio)
  rim.position.copy(target).add(dir(145, 30).multiplyScalar(span * 3))
  rim.target.position.copy(target)
  scene.add(key, key.target, fill, fill.target, rim, rim.target)
  return { key, fill, rim }
}

async function environment(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  try {
    const hdr = await new HDRLoader().loadAsync(`/hdri/${SPEC.rig.hdri}`)
    hdr.mapping = THREE.EquirectangularReflectionMapping
    const pm = new THREE.PMREMGenerator(renderer)
    scene.environment = pm.fromEquirectangular(hdr).texture
    scene.environmentIntensity = SPEC.rig.envIntensity
    hdr.dispose(); pm.dispose()
  } catch { throw new Error(`no HDRI at /hdri/${SPEC.rig.hdri} (LISTING_HDRI)`) }
}

// ------------------------------------------------------------------------------------------------ pictures
type Built = { scene: THREE.Scene; step?: (t: number, dt: number) => void; time?: number; vignette?: number; env?: number }

/** Castle Squabble: the castle on fire (brief 4). The game's castle (TD castle on the Castle Kit, the game's stone,
 *  red banners), whole (stage 0), flames on 3 parts only, a smoke column out of the top-right, a few embers, fire
 *  light on grey stone, the key dimmed to dusk. */
async function castleScene(cam: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): Promise<Built> {
  const p = PIC as Pic & { gate: number; fires: number[][]; time: number }
  const scene = new THREE.Scene()
  scene.background = backdrop('#6a7686', '#1c222c', 0.7, 0.2)
  scene.fog = new THREE.Fog('#2a3140', 140, 320)
  const [art, rock, grass] = await Promise.all([loadArt(), loadRock(), tex('/art-textures/grass_color.jpg', 18)])
  const castle = buildCastle(0, 0, 16, p.gate, art.castle)
  stoneAll(castle.group, rock, 0.08)
  castle.setStage(0)
  scene.add(castle.group)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(260, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: grass, color: '#6d7258', roughness: 1 }))
  ground.receiveShadow = true
  scene.add(ground)
  const target = new THREE.Vector3(...p.target)
  const r = rig(scene, cam, target, 34, p)
  r.rim.intensity *= 0.7
  // flames: the game's tongues (PuddleFires) at 3 spots in the castle's space; the tongues are flat cards facing +z,
  // so they sit in a group turned to face the camera (positions turned back by the same angle)
  castle.group.updateMatrixWorld(true)
  const toCam = cam.position.clone().sub(target)
  const yaw = Math.atan2(toCam.x, toCam.z)
  const fireGroup = new THREE.Group()
  fireGroup.rotation.y = yaw
  const fires = new PuddleFires(60)
  fireGroup.add(fires.mesh)
  fires.mesh.visible = true
  scene.add(fireGroup)
  const spots = p.fires.map(([x, y, z, rad, tall]) => ({ w: castle.group.localToWorld(new THREE.Vector3(x, y, z)), rad, tall }))
  const slicks: BurningSlick[] = spots.map((s, i) => {
    const q = s.w.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw)
    return { id: 900 + i, x: q.x, y: q.y, z: q.z, r: s.rad, tall: s.tall, tongues: 6 }
  })
  for (const s of spots) { // warm firelight at each blaze (fire override)
    const l = new THREE.PointLight('#ff7a2a', 1400, 45, 2)
    l.position.copy(s.w).add(new THREE.Vector3(0, 4, 0))
    scene.add(l)
  }
  const dot = softDot()
  const fx: FX = { glow: new Particles(800, dot, true), smoke: new Particles(1200, dot, false) }
  fx.glow.setViewportHeight(pointScale(p.fov))
  fx.smoke.setViewportHeight(pointScale(p.fov))
  scene.add(fx.glow.points, fx.smoke.points)
  // the smoke column: soft sprites rising from the blazes, leaning out of the frame's top-right edge (a fixed seed)
  const smokeTex = softDot()
  smokeTex.colorSpace = THREE.SRGBColorSpace
  const sr = rng(p.seed + 1)
  const camRight = new THREE.Vector3().crossVectors(cam.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0, 1, 0)).normalize()
  spots.forEach((s, si) => {
    const puffs = si === 0 ? 34 : 18
    for (let i = 0; i < puffs; i++) {
      const k = i / puffs
      const pos = s.w.clone().add(new THREE.Vector3(0, 6 + k * 46, 0)).add(camRight.clone().multiplyScalar(k * 70 + (sr() - 0.5) * 3 * (1 + k)))
        .add(new THREE.Vector3((sr() - 0.5) * 2, (sr() - 0.5) * 2, (sr() - 0.5) * 2))
      const shade = new THREE.Color('#2e2a28').lerp(new THREE.Color('#8a8580'), k * 0.8 + sr() * 0.15)
      const m = new THREE.SpriteMaterial({ map: smokeTex, color: shade, transparent: true, opacity: (0.75 - 0.35 * k) * (si === 0 ? 1 : 0.7), depthWrite: false, fog: false })
      const sp = new THREE.Sprite(m)
      sp.position.copy(pos)
      sp.scale.setScalar((5 + k * 22) * (0.8 + sr() * 0.4))
      sp.renderOrder = 4
      scene.add(sp)
    }
  })
  let acc = 0
  const step = (t: number, dt: number) => {
    castle.update(t, dt, fx)
    fires.update(slicks, t)
    acc += dt
    while (acc > 0.02) {
      acc -= 0.02
      const s = spots[Math.floor(Math.random() * spots.length)]
      // (smoke: the sprite column below; point sprites cap their size on some GPUs)
      if (Math.random() < 0.25) fx.glow.emit({ x: s.w.x, y: s.w.y + 1, z: s.w.z, vx: 1, vy: 8, spread: 2.5, life: 1.2, size: 0.8,
        endSize: 0.2, color: '#ffb347', endColor: '#ff3a10' })
    }
    fx.glow.update(dt)
    fx.smoke.update(dt)
  }
  void renderer
  return { scene, step, time: p.time, vignette: 0.88, env: 0.15 }
}

/** A Menagerie character from the private art, posed at `phase` of its `clip`, feet on y = 0, `height` tall, with a
 *  weapon in its right fist (as TD's horde.ts dresses it). */
async function creep(model: string, clip: string, phase: number, height: number, weapon?: { kind: 'axe' | 'dagger'; metres: number }) {
  const g = await new GLTFLoader().loadAsync(`/art/characters/game/${model}.glb`)
  const root = g.scene
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root, true)
  const h = box.max.y - box.min.y || 1
  if (weapon) attachToHand(root, 'Right', weapon.kind === 'axe' ? makeAxe() : makeDagger(), h / weapon.metres)
  const c = g.animations.find((a) => a.name === clip) ?? g.animations.find((a) => /walk/i.test(a.name)) ?? g.animations[0]
  if (c) {
    const mixer = new THREE.AnimationMixer(root)
    mixer.clipAction(c).play()
    mixer.setTime(c.duration * phase)
  }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false } })
  root.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(root, true)
  root.position.y = -b2.min.y
  const wrap = new THREE.Group()
  wrap.add(root)
  wrap.scale.setScalar(height / h)
  return wrap
}

/** A ballista bolt (TD's loaded bolt: shaft, iron head, three fletches), along +x, `len` long. */
function bolt(len: number): THREE.Group {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: '#7a5532', roughness: 0.75 })
  const iron = new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.4, metalness: 0.7 })
  const fl = new THREE.MeshStandardMaterial({ color: '#e8e2d6', roughness: 0.9, side: THREE.DoubleSide })
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(len * 0.022, len * 0.022, len, 8).rotateZ(Math.PI / 2), wood))
  const head = new THREE.Mesh(new THREE.ConeGeometry(len * 0.06, len * 0.17, 8).rotateZ(-Math.PI / 2), iron)
  head.position.x = len * 0.58
  g.add(head)
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.16, len * 0.07), fl)
    f.position.x = -len * 0.42; f.position.y = 0
    f.rotation.x = (i / 3) * Math.PI
    f.translateY(len * 0.035)
    g.add(f)
  }
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** Tower Defense: a couple of towers attacking a creep wave (brief 11). The ballista and the frost tower (Stronghold
 *  models), a wave of TD's creeps on the road from the lower right, the ballista's bolt in flight, the frost bolt
 *  glowing, one creep taking a frost hit. Late-afternoon light. */
async function tdScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC as Pic & { level: number; boltAt: number; iceAt: number }
  const scene = new THREE.Scene()
  scene.background = backdrop('#6f7f63', '#1a2016', 0.4, 0.3)
  scene.fog = new THREE.Fog('#4a5540', 120, 260)
  const [grass, grassN, road, roadN] = await Promise.all([tex('/td-textures/grass_color.jpg', 14), tex('/td-textures/grass_normal.jpg', 14, false),
    tex('/td-textures/road_color.jpg', 1), tex('/td-textures/road_normal.jpg', 1, false)])
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: grass, normalMap: grassN, roughness: 1, color: '#c8c8b8' }))
  ground.receiveShadow = true
  scene.add(ground)
  // the road: from the lower right (toward the camera) to the upper left, past the towers
  const roadDir = new THREE.Vector3(-1, 0, -0.55).normalize()
  const roadLen = 160
  road.repeat.set(roadLen / 10, 1); roadN.repeat.copy(road.repeat)
  const rm = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, 9).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: road, normalMap: roadN, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }))
  rm.rotation.y = Math.atan2(-roadDir.z, roadDir.x)
  rm.position.set(0, 0.03, 0)
  rm.receiveShadow = true
  scene.add(rm)
  const side = new THREE.Vector3(-roadDir.z, 0, roadDir.x) // left of the march direction... (+ = toward the far side)
  const along = (s: number, off = 0) => roadDir.clone().multiplyScalar(-s).add(side.clone().multiplyScalar(off)) // s > 0: toward the camera
  // towers beside the road
  const ballista = buildTower('arrow', RED)
  ballista.setLevel(p.level)
  ballista.root.position.copy(along(-2, -9.5))
  const ice = buildTower('ice', RED)
  ice.setLevel(p.level)
  ice.root.position.copy(along(-13, 9.5))
  scene.add(ballista.root, ice.root)
  // the wave: marching up the road toward the towers (heading = -s direction = roadDir)
  const wave: [string, string, number, number, { kind: 'axe' | 'dagger'; metres: number } | undefined, number, number][] = [
    ['warrok', 'walk', 0.1, 4.4, { kind: 'axe', metres: 2 }, 9, -1.6],
    ['goblin', 'run', 0.55, 3.4, { kind: 'dagger', metres: 1.3 }, 12.5, 1.9],
    ['minotaur', 'walk', 0.35, 4.8, undefined, 16, -1.0],
    ['warrok', 'walk', 0.62, 4.4, { kind: 'axe', metres: 2 }, 19.5, 1.8],
    ['goblin', 'run', 0.2, 3.4, { kind: 'dagger', metres: 1.3 }, 23, -2.0],
  ]
  const heading = Math.atan2(roadDir.x, roadDir.z) // models face +z
  const creeps = await Promise.all(wave.map(async ([m, clip, ph, h, w, s, off]) => {
    const c = await creep(m, clip, ph, h, w)
    c.position.copy(along(s, off))
    c.rotation.y = heading
    scene.add(c)
    return c
  }))
  // aim both towers: the ballista at the lead orc, the frost tower at the minotaur
  const aimAt = (t: ReturnType<typeof buildTower>, at: THREE.Vector3) => {
    const d = at.clone().sub(t.root.position)
    const aim = Math.atan2(d.z, d.x)
    t.head.rotation.y = -aim
    t.aimWeapons(null, aim)
    t.animate(1.3, true)
    t.root.updateMatrixWorld(true)
  }
  const lead = creeps[0].position.clone(), hitOne = creeps[2].position.clone()
  aimAt(ballista, lead)
  aimAt(ice, hitOne)
  // the bolt in flight on its lob (strongholdFire.arc), nose along the flight
  const from = ballista.muzzle.getWorldPosition(new THREE.Vector3())
  const to = lead.clone().setY(3.2)
  const lift = from.distanceTo(to) * 0.08
  const at = (k: number) => new THREE.Vector3().lerpVectors(from, to, k).setY(from.y + (to.y - from.y) * k + 4 * lift * k * (1 - k))
  const b = bolt(6)
  b.position.copy(at(p.boltAt))
  b.lookAt(at(p.boltAt + 0.02)); b.rotateY(-Math.PI / 2)
  scene.add(b)
  // the frost bolt: a glowing ice shard with a short trail, and its burst on the minotaur
  const ifrom = ice.muzzle.getWorldPosition(new THREE.Vector3())
  const ito = hitOne.clone().setY(3.4)
  const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshStandardMaterial({ color: '#d8f6ff',
    emissive: '#7fd8ff', emissiveIntensity: 2.2, roughness: 0.1, toneMapped: false }))
  shard.scale.set(2.2, 0.8, 0.8)
  shard.position.lerpVectors(ifrom, ito, p.iceAt)
  shard.lookAt(ito); shard.rotateY(Math.PI / 2)
  scene.add(shard)
  const iceLight = new THREE.PointLight('#8fdcff', 120, 18, 1.6)
  iceLight.position.copy(ito)
  scene.add(iceLight)
  const dot = softDot()
  const fx: FX = { glow: new Particles(600, dot, true), smoke: new Particles(200, dot, false) }
  fx.glow.setViewportHeight(pointScale(p.fov)); fx.smoke.setViewportHeight(pointScale(p.fov))
  scene.add(fx.glow.points, fx.smoke.points)
  for (let i = 0; i < 14; i++) { // trail behind the shard
    const k = p.iceAt - i * 0.012
    if (k < 0) break
    const q = new THREE.Vector3().lerpVectors(ifrom, ito, k)
    fx.glow.emit({ x: q.x, y: q.y, z: q.z, life: 1, size: 2.2 * (1 - i / 14), color: '#bff2ff', spread: 0.05 })
  }
  for (let i = 0; i < 26; i++) fx.glow.emit({ x: ito.x, y: ito.y, z: ito.z, spread: 2.6, life: 0.9, size: 0.9, endSize: 0.2, color: '#e6fbff', endColor: '#5fc8ff' })
  creeps[2].traverse((o) => { // the hit one: a frost sheen
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
      const c = (x as THREE.MeshStandardMaterial).clone()
      if (c.emissive) { c.emissive.set('#3aa6d8'); c.emissiveIntensity = 0.35 }
      return c
    })
    m.material = Array.isArray(m.material) ? mats : mats[0]
  })
  fx.glow.update(0.05)
  rig(scene, cam, new THREE.Vector3(...p.target), 40, p)
  return { scene, vignette: 0.95 }
}

/** Polar Pickup: a snowman (brief 8): the Terrain snowman (iceProps.ts) in a snow drift, a snowy pine soft behind,
 *  a few falling flakes; cold overcast light, snow white-blue with sparkle. */
async function snowScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC
  const scene = new THREE.Scene()
  scene.background = backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  scene.fog = new THREE.Fog('#16222e', 5, 13)
  const [sc, sn] = await Promise.all([tex('/art-textures/ice/snow_color.jpg', 3), tex('/art-textures/ice/snow_normal.jpg', 3, false)])
  const snow = new THREE.MeshStandardMaterial({ map: sc, normalMap: sn, normalScale: new THREE.Vector2(0.8, 0.8), color: '#eef5ff', roughness: 0.82 })
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 })
  const mats: PropMats = { snow, rock: snow, bark, ice: snow }
  const own = <X,>(x: X) => x
  const man = buildSnowman(p.seed, mats, own)
  man.rotation.y = 0.5 // turned toward the right
  man.traverse((o) => { // packed snow reads soft: the snowballs' facets smoothed (same shape, merged normals)
    const m = o as THREE.Mesh
    if (m.isMesh && m.material === snow) { m.geometry = mergeVertices(m.geometry.deleteAttribute('normal').deleteAttribute('uv')); m.geometry.computeVertexNormals() }
  })
  scene.add(man)
  // the drift: a gently rolling mound, banked up round the snowman's foot
  const drift = new THREE.PlaneGeometry(14, 14, 120, 120).rotateX(-Math.PI / 2)
  const r = rng(p.seed)
  const bumps = Array.from({ length: 9 }, () => [r() * 10 - 5, r() * 10 - 7, 0.6 + r() * 1.4, 0.04 + r() * 0.1])
  const pos = drift.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    let y = 0.16 * Math.exp(-(x * x + z * z) / 0.6) // banked round the foot
    for (const [bx, bz, w, hgt] of bumps) y += hgt * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (w * w))
    pos.setY(i, y - 0.03)
  }
  drift.computeVertexNormals()
  const dm = new THREE.Mesh(drift, snow)
  dm.receiveShadow = true
  scene.add(dm)
  // a snowy pine behind, a little out of the light
  const pine = new PineForest([[-1.9, 0, -3.6, 0.62]], 1)
  scene.add(pine.group)
  // sparkle: tiny glints on the drift and the snowballs, and a few falling flakes in focus range
  const glints: number[] = []
  for (let i = 0; i < 260; i++) {
    const x = r() * 6 - 3, z = r() * 4 - 1.5
    let y = 0.16 * Math.exp(-(x * x + z * z) / 0.6) - 0.02
    for (const [bx, bz, w, hgt] of bumps) y += hgt * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (w * w))
    glints.push(x, y, z)
  }
  const gGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glints, 3))
  scene.add(new THREE.Points(gGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true,
    opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })))
  const flakes: number[] = []
  for (let i = 0; i < 28; i++) flakes.push(r() * 4 - 2, 0.4 + r() * 2.2, r() * 2.4 - 0.6)
  const fGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flakes, 3))
  scene.add(new THREE.Points(fGeo, new THREE.PointsMaterial({ map: softDot(), color: '#f2f8ff', size: 0.06, transparent: true,
    opacity: 0.9, depthWrite: false })))
  const lights = rig(scene, cam, new THREE.Vector3(...p.target), 3, p)
  lights.key.shadow.radius = 6
  lights.fill.color.set('#cfe2ff')
  lights.rim.intensity *= 1.2
  scene.add(new THREE.HemisphereLight('#bcd4f0', '#3a4a5a', 0.5))
  return { scene, vignette: 0.97 }
}

/** The patchwork behind Shroom World (shroomTheme.ts: harlequin diamonds in the PATCH colours, blurred). */
const PATCH = ['#ff3b3b', '#ff9f1c', '#ffe14d', '#3ddc84', '#2f80ff', '#a64dff', '#ff4fb8']
function patchwork(dim: number): THREE.CanvasTexture {
  const size = 512
  const raw = document.createElement('canvas')
  raw.width = raw.height = size
  const g = raw.getContext('2d')!
  const d = size / 5
  for (let i = -1; i <= 6; i++) for (let j = -2; j <= 12; j++) {
    const cx = i * d + (j % 2 ? d / 2 : 0), cy = j * d / 2
    g.fillStyle = PATCH[(((i % 4) + 4) % 4 * 3 + (((j % 8) + 8) % 8) * 5) % PATCH.length]
    g.beginPath(); g.moveTo(cx, cy - d / 2); g.lineTo(cx + d / 2, cy); g.lineTo(cx, cy + d / 2); g.lineTo(cx - d / 2, cy); g.closePath(); g.fill()
  }
  const out = document.createElement('canvas')
  out.width = out.height = size
  const o = out.getContext('2d')!
  o.filter = 'blur(26px) saturate(1.2)'
  o.drawImage(raw, 0, 0)
  o.filter = 'none'
  o.fillStyle = `rgba(10,4,18,${1 - dim})` // darkened: the backdrop stays dark (brief: corners 5-10%)
  o.fillRect(0, 0, size, size)
  const r = o.createRadialGradient(size / 2, size * 0.42, 0, size / 2, size * 0.42, size * 0.75)
  r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(6,2,12,0.75)')
  o.fillStyle = r; o.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(out)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Shroom World: one giant spotted mushroom (brief 9), code-built: lathe cap red to magenta with raised white warts,
 *  cream stem with a skirt ring, faintly glowing gills, on a strip of the dark glittering purple path. */
async function shroomScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC
  const scene = new THREE.Scene()
  scene.background = patchwork(0.42)
  const r = rng(p.seed)
  const g = new THREE.Group()
  // stem: a lathe, swelling at the foot, the skirt ring two thirds up
  const stemPts: THREE.Vector2[] = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, y = t * 1.25
    const rad = 0.2 + 0.07 * Math.exp(-t * 6) + 0.025 * Math.sin(t * 3)
    stemPts.push(new THREE.Vector2(rad, y))
  }
  const cream = new THREE.MeshPhysicalMaterial({ color: '#f4ead8', roughness: 0.7, sheen: 0.4, sheenColor: new THREE.Color('#fff4e6') })
  const stem = new THREE.Mesh(new THREE.LatheGeometry(stemPts, 48), cream)
  g.add(stem)
  const skirtPts = [new THREE.Vector2(0.21, 0.92), new THREE.Vector2(0.27, 0.9), new THREE.Vector2(0.33, 0.8), new THREE.Vector2(0.35, 0.74), new THREE.Vector2(0.33, 0.73), new THREE.Vector2(0.25, 0.84), new THREE.Vector2(0.21, 0.86)]
  g.add(new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 48), new THREE.MeshPhysicalMaterial({ color: '#efe3cc', roughness: 0.75, side: THREE.DoubleSide })))
  // cap: a dome (lathe), colour from red at the crown to magenta at the rim (vertex colours)
  const R = 0.95, H = 0.62, base = 1.18
  const capPts: THREE.Vector2[] = []
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI / 2
    capPts.push(new THREE.Vector2(Math.sin(a) * R * (1 + 0.04 * Math.sin(a * 2)), base + Math.cos(a) * H))
  }
  capPts.push(new THREE.Vector2(R * 1.02, base - 0.06), new THREE.Vector2(R * 0.96, base - 0.1)) // a rolled rim
  capPts.reverse() // a lathe profile runs bottom to top for outward faces
  const capGeo = new THREE.LatheGeometry(capPts, 96)
  const cols: number[] = []
  const crown = new THREE.Color('#b80c18'), rim = new THREE.Color('#e0309a')
  const cp = capGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < cp.count; i++) {
    const k = Math.min(1, Math.max(0, 1 - (cp.getY(i) - base) / H)) // 0 at the crown, 1 at the rim
    const c = crown.clone().lerp(rim, Math.pow(k, 1.3))
    cols.push(c.r, c.g, c.b)
  }
  capGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  const capMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.4,
    sheen: 0.25, sheenColor: new THREE.Color('#ff7ac0'), sheenRoughness: 0.6, emissive: '#4a0420', emissiveIntensity: 0.1 })
  const cap = new THREE.Mesh(capGeo, capMat)
  g.add(cap)
  // gills: a shallow cone under the cap (rim up to the stem) lined with thin radial fins, faintly glowing
  const gillMat = new THREE.MeshStandardMaterial({ color: '#f6d6e6', emissive: '#ff6ad0', emissiveIntensity: 0.45, roughness: 0.8, side: THREE.DoubleSide })
  const inner = new THREE.Vector2(0.2, base + 0.22), outer = new THREE.Vector2(R * 0.97, base - 0.08)
  g.add(new THREE.Mesh(new THREE.LatheGeometry([outer, inner], 96), gillMat))
  const L = inner.distanceTo(outer), slope = Math.atan2(inner.y - outer.y, outer.x - inner.x)
  for (let i = 0; i < 110; i++) {
    const a = (i / 110) * Math.PI * 2
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.9, 0.05).translate(L * 0.45, -0.02, 0).rotateZ(-slope), gillMat)
    fin.position.set(Math.cos(a) * inner.x, inner.y, -Math.sin(a) * inner.x)
    fin.rotation.y = a
    g.add(fin)
  }
  // warts: raised white lumps on the cap (geometry, not decals), scattered by a fixed seed
  const wartMat = new THREE.MeshStandardMaterial({ color: '#f8f1e4', roughness: 0.85 })
  const wartGeo = new THREE.IcosahedronGeometry(1, 2)
  const wp = wartGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < wp.count; i++) { const k = 1 + 0.15 * (r() - 0.5); wp.setXYZ(i, wp.getX(i) * k, wp.getY(i) * k, wp.getZ(i) * k) }
  wartGeo.computeVertexNormals()
  for (let i = 0; i < 30; i++) { // on the cap's profile (its dome): position and normal from the angle off the crown
    const az = r() * Math.PI * 2, el = 0.12 + Math.sqrt(r()) * 1.3
    const rr = Math.sin(el) * R * (1 + 0.04 * Math.sin(el * 2)), y = base + Math.cos(el) * H
    const pt = new THREE.Vector3(Math.cos(az) * rr, y, Math.sin(az) * rr)
    const nrm = new THREE.Vector3(Math.cos(az) * Math.sin(el) / R, Math.cos(el) / H, Math.sin(az) * Math.sin(el) / R).normalize()
    const s = 0.045 + r() * 0.05 * (1 - el / 1.8)
    const w = new THREE.Mesh(wartGeo, wartMat)
    w.position.copy(pt)
    w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm)
    w.scale.set(s, s * 0.6, s)
    g.add(w)
  }
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
  g.rotation.z = -0.06 // leaning a touch toward the right
  scene.add(g)
  // the path: a strip of dark glittering purple with a raised glowing edge
  const path = new THREE.Mesh(new THREE.BoxGeometry(7, 0.12, 2.6), new THREE.MeshStandardMaterial({ color: '#3a1552', roughness: 0.55, metalness: 0.2 }))
  path.position.set(0, -0.06, 0.1)
  path.receiveShadow = true
  scene.add(path)
  for (const z of [-1.2, 1.4]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(7, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: '#d36bff', emissive: '#b04dff', emissiveIntensity: 0.9 }))
    edge.position.set(0, 0.03, z)
    scene.add(edge)
  }
  const glit: number[] = []
  for (let i = 0; i < 420; i++) glit.push(r() * 7 - 3.5, 0.005, r() * 2.6 - 1.2)
  const glitCols: number[] = []
  for (let i = 0; i < 420; i++) { const c = new THREE.Color(PATCH[Math.floor(r() * PATCH.length)]).lerp(new THREE.Color('#ffffff'), 0.5); glitCols.push(c.r, c.g, c.b) }
  const gg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glit, 3)).setAttribute('color', new THREE.Float32BufferAttribute(glitCols, 3))
  scene.add(new THREE.Points(gg, new THREE.PointsMaterial({ vertexColors: true, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })))
  const gl = new THREE.PointLight('#ff5ac8', 1.2, 3, 2) // the gills' glow on the stem and path
  gl.position.set(0, base - 0.3, 0)
  scene.add(gl)
  rig(scene, cam, new THREE.Vector3(...p.target), 3, p)
  return { scene, vignette: 0.96 }
}

const BUILDERS: Record<string, (cam: THREE.PerspectiveCamera, r: THREE.WebGLRenderer) => Promise<Built>> = {
  'castle-squabble': castleScene,
  'tower-defense': tdScene,
  'polar-pickup': snowScene,
  'shroom-world': shroomScene,
}

async function main() {
  if (!PIC || !BUILDERS[SLUG]) throw new Error(`unknown picture ${SLUG}`)
  Math.random = rng(PIC.seed) // the games' particles use Math.random: seeded, so a rebake is the same (P3)
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(N, N)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = SPEC.rig.exposure
  renderer.outputColorSpace = THREE.SRGBColorSpace
  document.body.appendChild(renderer.domElement)
  const cam = new THREE.PerspectiveCamera(PIC.fov, 1, 0.1, 1000)
  cam.position.set(...PIC.camera)
  cam.lookAt(...PIC.target)
  setPlayer(RED) // Castle Squabble's painted parts (roofs, banners) in red
  const scene0 = new THREE.Scene()
  await environment(renderer, scene0)
  const built = await BUILDERS[SLUG](cam, renderer)
  built.scene.environment = scene0.environment
  built.scene.environmentIntensity = built.env ?? scene0.environmentIntensity
  if (built.step) { // simulated time: fixed steps so smoke and fire settle into the same shapes every bake
    const T = built.time ?? 3, dt = 1 / 30
    for (let t = dt; t <= T + 1e-6; t += dt) built.step(t, dt)
  }
  renderer.render(built.scene, cam)
  // the vignette (scenes: corners to 6-12%) is applied by save.py
  const out = document.createElement('canvas')
  out.width = out.height = N
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0)
  ;(window as unknown as { __bake: unknown }).__bake = { slug: SLUG, alt: PIC.alt, vignette: built.vignette ?? 0.9, png: out.toDataURL('image/png') }
  document.body.appendChild(out)
}

main().catch((e) => { (window as unknown as { __bake: unknown }).__bake = { error: String(e?.stack ?? e) } })
