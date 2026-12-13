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
import { gunnerMaterials } from '../../../arcade-frontend/src/games/flintlockGunner'
import { captionLayer, clearHair, hidePauldron, loadCinzel, meatHook, rng, rustedIron, wink, type Wink } from './parts'

type V3 = [number, number, number]
type Pic = { game: string; alt: string; kind: 'scene' | 'portrait'; seed: number; fov: number; camera: V3; target: V3;
  keyScale?: number; keyColor?: string; backdrop?: [string, string]; keyAz?: number; keyEl?: number; fillRatio?: number; fillEl?: number; mirror?: boolean; rimRatio?: number; vignette?: number
  [k: string]: unknown }

const Q = new URLSearchParams(location.search)
const SLUG = Q.get('pic') ?? 'castle-squabble'
const PIC = (SPEC.pictures as Record<string, Pic>)[SLUG]
const N = SPEC.bake
const RED = PLAYER_COLORS[0]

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
  const dir = (az: number, el: number) => { // az: + to the camera's right, - left; from `back` (mirrored pictures: flipped)
    const a = THREE.MathUtils.degToRad(pic.mirror ? -az : az), e = THREE.MathUtils.degToRad(el)
    const h = back.clone().multiplyScalar(Math.cos(a)).add(right.clone().multiplyScalar(Math.sin(a)))
    return h.multiplyScalar(Math.cos(e)).add(up.clone().multiplyScalar(Math.sin(e))).normalize()
  }
  const r = SPEC.rig, ks = pic.keyScale ?? 1
  const keyI = r.key.intensity * ks
  const key = new THREE.DirectionalLight(pic.keyColor ?? r.key.color, keyI)
  key.position.copy(target).add(dir(pic.keyAz ?? r.key.azimuth, pic.keyEl ?? r.key.elevation).multiplyScalar(span * 3))
  key.target.position.copy(target)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = span * 0.002
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: span * 0.5, far: span * 6 })
  const fill = new THREE.DirectionalLight(r.fill.color, r.key.intensity * (pic.fillRatio ?? r.fill.ratio))
  fill.position.copy(target).add(dir(75, pic.fillEl ?? 12).multiplyScalar(span * 3))
  fill.target.position.copy(target)
  const rim = new THREE.DirectionalLight(r.rim.color, pic.rimRatio ? keyI * pic.rimRatio : r.key.intensity * r.rim.ratio) // rimRatio: of this key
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
type Built = { scene: THREE.Scene; step?: (t: number, dt: number) => void; time?: number; vignette?: number; env?: number; overlay?: string }

/** Castle Squabble: the castle on fire (brief 4). The game's castle (TD castle on the Castle Kit, the game's stone,
 *  red banners), whole (stage 0), flames on 3 parts only, a smoke column out of the top-right, a few embers, fire
 *  light on grey stone, the key dimmed to dusk. */
async function castleScene(cam: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): Promise<Built> {
  const p = PIC as Pic & { gate: number; fires: number[][]; time: number }
  const scene = new THREE.Scene()
  // a dusk sky (low camera: the sky fills the top of the frame), the ground fading into its horizon haze
  const sky = document.createElement('canvas')
  sky.width = 8; sky.height = 256
  const sg = sky.getContext('2d')!
  const lg = sg.createLinearGradient(0, 0, 0, 256)
  lg.addColorStop(0, '#262c48'); lg.addColorStop(0.2, '#4e4f6c'); lg.addColorStop(0.33, '#b47a60'); lg.addColorStop(0.4, '#6e5a52'); lg.addColorStop(1, '#3a3836')
  sg.fillStyle = lg; sg.fillRect(0, 0, 8, 256)
  const skyTex = new THREE.CanvasTexture(sky)
  skyTex.colorSpace = THREE.SRGBColorSpace
  scene.background = skyTex
  scene.fog = new THREE.Fog('#6e5a52', 90, 240)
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
  // the smoke column: dense dark sprites rising from the blazes and merging into one column that leans out of the
  // frame's top-right edge (#2a2724 low to #4a4540 aloft; a fixed seed)
  const smokeTex = softDot()
  smokeTex.colorSpace = THREE.SRGBColorSpace
  const sr = rng(p.seed + 1)
  const camRight = new THREE.Vector3().crossVectors(cam.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0, 1, 0)).normalize()
  const merge = spots[0].w.clone().add(new THREE.Vector3(0, 22, 0)).add(camRight.clone().multiplyScalar(14))
  const low = new THREE.Color('#2a2724'), high = new THREE.Color('#4a4540')
  const puff = (pos: THREE.Vector3, size: number, k: number, opacity: number) => {
    const m = new THREE.SpriteMaterial({ map: smokeTex, color: low.clone().lerp(high, Math.min(1, k + (sr() - 0.5) * 0.2)), transparent: true,
      opacity, depthWrite: false, fog: false, rotation: sr() * 6.28 })
    const sp = new THREE.Sprite(m)
    sp.position.copy(pos)
    sp.scale.setScalar(size)
    sp.renderOrder = 4
    scene.add(sp)
  }
  spots.forEach((s, si) => { // each blaze feeds the column
    const n = si === 0 ? 14 : 12
    for (let i = 0; i < n; i++) {
      const k = i / n
      const pos = s.w.clone().add(new THREE.Vector3(0, 5, 0)).lerp(merge, k).add(new THREE.Vector3((sr() - 0.5) * 2.5, (sr() - 0.5) * 2, (sr() - 0.5) * 2.5))
      puff(pos, (6 + k * 9) * (0.85 + sr() * 0.3), k * 0.3, 0.8)
    }
  })
  for (let i = 0; i < 46; i++) { // the merged column, widening as it climbs out of the frame
    const k = i / 46
    const pos = merge.clone().add(new THREE.Vector3(0, k * 60, 0)).add(camRight.clone().multiplyScalar(k * 70 + k * k * 45))
      .add(new THREE.Vector3((sr() - 0.5) * 6 * (1 + k), (sr() - 0.5) * 4, (sr() - 0.5) * 6 * (1 + k)))
    puff(pos, (14 + k * 34) * (0.85 + sr() * 0.3), 0.3 + k * 0.7, 0.85 - 0.2 * k)
  }
  const emberTex = softDot()
  for (let i = 0; i < 26; i++) { // a few embers lifting off the blazes (sprites: point sizes clamp on some GPUs)
    const s = spots[i % spots.length], k = sr()
    const m = new THREE.SpriteMaterial({ map: emberTex, color: k < 0.5 ? '#ffb347' : '#ff7a2a', transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    const e = new THREE.Sprite(m)
    e.position.copy(s.w).add(new THREE.Vector3((sr() - 0.5) * 7, 4 + k * 16, (sr() - 0.5) * 7)).add(camRight.clone().multiplyScalar(k * 8))
    e.scale.setScalar(0.5 + sr() * 0.5)
    e.renderOrder = 6
    scene.add(e)
  }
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
  ice.root.position.copy(along(-9, 10))
  scene.add(ballista.root, ice.root)
  // the wave: marching up the road toward the towers (heading = -s direction = roadDir)
  const wave: [string, string, number, number, { kind: 'axe' | 'dagger'; metres: number } | undefined, number, number][] = [
    ['warrok', 'walk', 0.1, 5.6, { kind: 'axe', metres: 2 }, 6.5, -1.7],
    ['goblin', 'run', 0.55, 4.3, { kind: 'dagger', metres: 1.3 }, 10.5, 2.1],
    ['minotaur', 'walk', 0.35, 6.0, undefined, 14, -1.2],
    ['warrok', 'walk', 0.62, 5.6, { kind: 'axe', metres: 2 }, 17.5, 2.0],
    ['goblin', 'run', 0.2, 4.3, { kind: 'dagger', metres: 1.3 }, 19, -3.2],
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
  shard.scale.set(2.6, 0.9, 0.9)
  shard.position.lerpVectors(ifrom, ito, p.iceAt)
  shard.lookAt(ito); shard.rotateY(Math.PI / 2)
  scene.add(shard)
  const iceLight = new THREE.PointLight('#8fdcff', 120, 18, 1.6)
  iceLight.position.copy(ito)
  scene.add(iceLight)
  // the frost bolt's trail and its burst on the target: additive sprites (point sizes clamp on some GPUs)
  const glowTex = softDot()
  const glowSprite = (at: THREE.Vector3, size: number, color: string, opacity: number) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false }))
    sp.position.copy(at); sp.scale.setScalar(size); sp.renderOrder = 5
    scene.add(sp)
  }
  glowSprite(shard.position, 5.5, '#7fd8ff', 0.9)
  for (let i = 1; i <= 16; i++) { // a short trail back toward the tower
    const k = p.iceAt - i * 0.022
    if (k < 0) break
    glowSprite(new THREE.Vector3().lerpVectors(ifrom, ito, k), 3.4 * (1 - i / 18), '#9fe6ff', 0.75 * (1 - i / 17))
  }
  const br = rng(p.seed + 3)
  glowSprite(ito, 6, '#8fe0ff', 0.45) // the frost burst on the minotaur
  for (let i = 0; i < 12; i++) {
    const a = br() * Math.PI * 2, d = 1 + br() * 2.2
    glowSprite(ito.clone().add(new THREE.Vector3(Math.cos(a) * d, (br() - 0.3) * 2.4, Math.sin(a) * d)), 0.9 + br() * 1.1, '#e6fbff', 0.9)
  }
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
  const lr = rig(scene, cam, new THREE.Vector3(...p.target), 40, p)
  lr.rim.intensity *= 2.2 // a strong cool rim: the creeps stand off the brown road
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
  // stem: a smooth lathe, swelling gently into the foot (no step: one curve)
  const stemPts: THREE.Vector2[] = []
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, y = t * 1.25
    const rad = 0.19 + 0.09 * Math.pow(1 - t, 3) + 0.012 * Math.sin(t * Math.PI)
    stemPts.push(new THREE.Vector2(rad, y))
  }
  stemPts.unshift(new THREE.Vector2(0, 0))
  const cream = new THREE.MeshPhysicalMaterial({ color: '#f1e6d2', roughness: 0.75, sheen: 0.4, sheenColor: new THREE.Color('#fff4e6') })
  // the cap casts no hard shadow on the stem (its edge read as a crease): a soft vertex-colour shade under it instead
  const stemGeo = new THREE.LatheGeometry(stemPts, 64)
  const sp = stemGeo.attributes.position as THREE.BufferAttribute, scol: number[] = []
  for (let i = 0; i < sp.count; i++) { const v = 1 - 0.38 * THREE.MathUtils.smoothstep(sp.getY(i), 0.55, 1.25); scol.push(v, v * 0.97, v * 0.97) }
  stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3))
  cream.vertexColors = true
  const stem = new THREE.Mesh(stemGeo, cream)
  g.add(stem)
  // the ring: a thin drooping skirt hanging from the stem, its hem a little wavy
  const ringGeo = new THREE.LatheGeometry([new THREE.Vector2(0.2, 0.97), new THREE.Vector2(0.25, 0.95), new THREE.Vector2(0.3, 0.88),
    new THREE.Vector2(0.32, 0.8), new THREE.Vector2(0.325, 0.74)], 96)
  const rpos = ringGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < rpos.count; i++) {
    const x = rpos.getX(i), z = rpos.getZ(i), y = rpos.getY(i)
    const k = Math.max(0, (0.95 - y) / 0.21), a = Math.atan2(z, x)
    const wv = 1 + k * 0.06 * Math.sin(a * 7 + 1.3)
    rpos.setXYZ(i, x * wv, y - k * 0.025 * (1 + Math.sin(a * 5)), z * wv)
  }
  ringGeo.computeVertexNormals()
  g.add(new THREE.Mesh(ringGeo, new THREE.MeshPhysicalMaterial({ color: '#ece0c8', roughness: 0.8, side: THREE.DoubleSide,
    sheen: 0.3, sheenColor: new THREE.Color('#fff4e6') })))
  // cap: a dome (lathe), red at the crown to magenta at the rim (vertex colours), matte (roughness ~0.6), mottled
  const R = 0.95, H = 0.62, base = 1.18
  const capPts: THREE.Vector2[] = []
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI / 2
    capPts.push(new THREE.Vector2(Math.sin(a) * R * (1 + 0.04 * Math.sin(a * 2)), base + Math.cos(a) * H))
  }
  capPts.push(new THREE.Vector2(R * 1.02, base - 0.06), new THREE.Vector2(R * 0.96, base - 0.1)) // a rolled rim
  capPts.reverse() // a lathe profile runs bottom to top for outward faces
  const capGeo = new THREE.LatheGeometry(capPts, 128)
  const cols: number[] = []
  const crown = new THREE.Color('#c0121c'), rim = new THREE.Color('#c81c86')
  const cp = capGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < cp.count; i++) {
    const k = Math.min(1, Math.max(0, 1 - (cp.getY(i) - base) / H)) // 0 at the crown, 1 at the rim
    const c = crown.clone().lerp(rim, THREE.MathUtils.smoothstep(k, 0.5, 1.0))
    cols.push(c.r, c.g, c.b)
  }
  capGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  // mottling: soft blotches a few percent darker/lighter (a canvas map on the lathe's UVs)
  const mc = document.createElement('canvas')
  mc.width = 512; mc.height = 256
  const mg = mc.getContext('2d')!
  mg.fillStyle = '#ececec'; mg.fillRect(0, 0, 512, 256)
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 256, rad = 6 + r() * 22, v = r() < 0.5 ? 205 : 255
    const gr = mg.createRadialGradient(x, y, 0, x, y, rad)
    gr.addColorStop(0, `rgba(${v},${v},${v},0.45)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`)
    mg.fillStyle = gr; mg.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  const mottle = new THREE.CanvasTexture(mc)
  mottle.colorSpace = THREE.SRGBColorSpace
  mottle.wrapS = THREE.RepeatWrapping
  const capMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: mottle, roughness: 0.62, sheen: 0.2,
    sheenColor: new THREE.Color('#ff4a5a'), sheenRoughness: 0.8 })
  // a slightly translucent rim: light through the thin edge (emissive rising toward the rim, from the view-side normal)
  capMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);
        totalEmissiveRadiance += vec3(0.55, 0.05, 0.28) * fres * smoothstep(0.35, 0.9, vColor.b * 2.4) * 0.6; }`)
  }
  const cap = new THREE.Mesh(capGeo, capMat)
  g.add(cap)
  // gills: a shallow cone under the cap (rim up to the stem) lined with thin radial fins, faintly glowing
  const gillMat = new THREE.MeshStandardMaterial({ color: '#f3d2e2', emissive: '#ff6ad0', emissiveIntensity: 0.35, roughness: 0.85, side: THREE.DoubleSide })
  const finMat = new THREE.MeshStandardMaterial({ color: '#e8bcd2', emissive: '#ff5ac8', emissiveIntensity: 0.22, roughness: 0.85, side: THREE.DoubleSide })
  const inner = new THREE.Vector2(0.2, base + 0.2), outer = new THREE.Vector2(R * 0.97, base - 0.07)
  g.add(new THREE.Mesh(new THREE.LatheGeometry([outer, inner], 128), gillMat))
  const L = inner.distanceTo(outer), slope = Math.atan2(inner.y - outer.y, outer.x - inner.x)
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.92, 0.07).translate(L * 0.46, -0.035, 0).rotateZ(-slope), finMat)
    fin.position.set(Math.cos(a) * inner.x, inner.y, -Math.sin(a) * inner.x)
    fin.rotation.y = a
    g.add(fin)
  }
  // warts: big irregular raised lumps (geometry, not decals), flattened toward the rim, by a fixed seed
  const wartMat = new THREE.MeshStandardMaterial({ color: '#f6eedf', roughness: 0.9 })
  for (let i = 0; i < 24; i++) { // on the cap's profile (its dome): position and normal from the angle off the crown
    const wartGeo = new THREE.IcosahedronGeometry(1, 3)
    const wp = wartGeo.attributes.position as THREE.BufferAttribute
    const ph = [r() * 6, r() * 6, r() * 6]
    for (let j = 0; j < wp.count; j++) {
      const x = wp.getX(j), y = wp.getY(j), z = wp.getZ(j)
      const k = 1 + 0.22 * Math.sin(x * 3 + ph[0]) * Math.sin(z * 3 + ph[1]) + 0.12 * Math.sin(y * 5 + ph[2])
      wp.setXYZ(j, x * k, Math.max(-0.2, y) * k, z * k)
    }
    wartGeo.computeVertexNormals()
    const az = i * 2.39996 + (r() - 0.5) * 0.5, el = 0.1 + Math.sqrt((i + 0.5) / 24) * 1.25 + (r() - 0.5) * 0.08 // spread out (golden angle)
    const rr = Math.sin(el) * R * (1 + 0.04 * Math.sin(el * 2)), y = base + Math.cos(el) * H
    const pt = new THREE.Vector3(Math.cos(az) * rr, y, Math.sin(az) * rr)
    const nrm = new THREE.Vector3(Math.cos(az) * Math.sin(el) / R, Math.cos(el) / H, Math.sin(az) * Math.sin(el) / R).normalize()
    const s = (0.075 + r() * 0.06) * (1 - 0.35 * el / 1.4)
    const w = new THREE.Mesh(wartGeo, wartMat)
    w.position.copy(pt)
    w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm)
    w.rotateY(r() * 6)
    w.scale.set(s * (0.8 + r() * 0.5), s * 0.75, s * (0.8 + r() * 0.5))
    g.add(w)
  }
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.position.y < 0.5 && m === stem; m.receiveShadow = m === stem ? false : true } })
  g.rotation.z = -0.06 // leaning a touch toward the right
  g.rotation.x = -0.08 // and its cap tipped back a little: with the low camera, the gills show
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

// ------------------------------------------------------------------------------------------------ portraits (batch B)
/** A character from the private art, posed at `phase` of `clip` (the mixer then stops, so bone tweaks stick), feet on
 *  y = 0, `height` metres tall, turned `yaw` (0 = facing the camera's +z). */
async function figure(url: string, clip: string, phase: number, height: number, yaw = 0) {
  const g = await new GLTFLoader().loadAsync(url)
  const root = g.scene
  const c = g.animations.find((a) => a.name === clip) ?? g.animations[0]
  if (c) {
    const mixer = new THREE.AnimationMixer(root)
    mixer.clipAction(c).play()
    mixer.setTime(c.duration * phase)
  }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false } })
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root, true)
  const h = box.max.y - box.min.y || 1
  root.position.y = -box.min.y
  const wrap = new THREE.Group()
  wrap.add(root)
  wrap.scale.setScalar(height / h)
  wrap.rotation.y = yaw
  wrap.updateMatrixWorld(true)
  const bone = (name: string) => {
    let hit: THREE.Object3D | null = null
    root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, '') === name) hit = o })
    if (!hit) throw new Error(`no bone ${name} in ${url}`)
    return hit as THREE.Object3D
  }
  const at = (name: string) => { wrap.updateMatrixWorld(true); return bone(name).getWorldPosition(new THREE.Vector3()) }
  return { wrap, root, bone, at, perM: h / height, clips: g.animations }
}

/** Portrait framing: spec camera/target are offsets in metres from `anchor` (a head point); the subject turned right. */
function frame(cam: THREE.PerspectiveCamera, anchor: THREE.Vector3, pic: Pic) {
  cam.position.copy(anchor).add(new THREE.Vector3(...pic.camera))
  const target = anchor.clone().add(new THREE.Vector3(...pic.target))
  cam.lookAt(target)
  cam.updateMatrixWorld(true)
  return target
}

/** Posed (skinned) vertex positions of every mesh under `root`, in world space. */
function posedVertices(root: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    const n = m.geometry.attributes.position.count
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3()
      if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(m.geometry.attributes.position as THREE.BufferAttribute, i)
      out.push(v.applyMatrix4(m.matrixWorld))
    }
  })
  return out
}

const gold = () => new THREE.MeshStandardMaterial({ color: '#e0a92a', metalness: 1, roughness: 0.34 })

/** Bling My Grunt: the grunt wearing a pimp chain (brief 1). Warrok chest-up, turned right, chin raised; a heavy gold
 *  curb chain (code-built torus links) lying on his chest down to the belly, the Bank's gold "$" medallion at the bottom. */
async function gruntScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC as Pic & { clip: string; phase: number; yaw: number; chin: number }
  const scene = new THREE.Scene()
  scene.background = backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  const f = await figure('/art/characters/game/warrok.glb', p.clip, p.phase, 2.1, p.yaw)
  f.bone('Head').rotation.x -= p.chin // chin up: smug
  f.bone('Neck').rotation.x -= p.chin * 0.5
  f.bone('Jaw').rotation.x += p.jaw // mouth shut: a smug set jaw, not the idle's roar
  hidePauldron(f.wrap, f.at('RightShoulder').lerp(f.at('RightArm'), 0.6), 0.8)
  scene.add(f.wrap)
  // the chain's path, in the grunt's own frame (x: his left, y up, z forward), laid onto his posed chest: each point
  // cast from in front onto the skinned body (three raycasts skinned meshes at their pose)
  f.wrap.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(f.wrap.matrixWorld).invert()
  const W = f.wrap.matrixWorld
  const toLocal = (v: THREE.Vector3) => v.clone().applyMatrix4(inv)
  const neck = toLocal(f.at('Neck')), hips = toLocal(f.at('Spine'))
  const chestDrop = neck.y - hips.y
  const ray = new THREE.Raycaster()
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(W)
  const surfZ = (x: number, y: number) => { // the front of the body at (x, y), wrap-local z
    const o = new THREE.Vector3(x, y, neck.z + chestDrop * 3).applyMatrix4(W)
    ray.set(o, fwd.clone().negate())
    const hit = ray.intersectObject(f.root, true)[0]
    return hit ? toLocal(hit.point).z : -Infinity
  }
  const unit = chestDrop // model units for ~ the neck-to-hips length
  const ctrl: [number, number][] = [ // (x, y below the neck) as fractions of `unit`: a U from shoulder to shoulder
    [-0.21, -0.04], [-0.21, 0.1], [-0.18, 0.3], [-0.12, 0.48], [-0.06, 0.6], [0, 0.64], [0.06, 0.6], [0.12, 0.48], [0.18, 0.3], [0.21, 0.1], [0.21, -0.04]]
  const linkR = unit * 0.028
  const pts = ctrl.map(([x, y]) => {
    const px = neck.x + x * unit, py = neck.y - y * unit
    const z = surfZ(px, py)
    if (!Number.isFinite(z)) throw new Error(`chain point (${x}, ${y}) misses the body`)
    return new THREE.Vector3(px, py, z + linkR * 1.4)
  })
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const chainG = new THREE.Group()
  const L = curve.getLength(), pitch = linkR * 2.3
  const n = Math.floor(L / pitch)
  const gm = gold()
  const linkGeo = new THREE.TorusGeometry(linkR, linkR * 0.36, 10, 20)
  for (let i = 0; i <= n; i++) {
    const u = i / n, pt = curve.getPointAt(u), t = curve.getTangentAt(u).normalize()
    let nrm = new THREE.Vector3(0, 0, 1)
    nrm.sub(t.clone().multiplyScalar(nrm.dot(t))).normalize()
    if (i % 2) nrm = new THREE.Vector3().crossVectors(t, nrm).normalize().applyAxisAngle(t, 0.5) // curb links: twisted
    const y = new THREE.Vector3().crossVectors(nrm, t)
    const l = new THREE.Mesh(linkGeo, gm)
    l.scale.set(1.45, 1, i % 2 ? 1 : 0.9)
    l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(t, y, nrm))
    l.position.copy(pt)
    l.castShadow = true
    chainG.add(l)
  }
  // the medallion: the Bank's coin (fist-sized), a raised rim and a dark "$", hanging from the chain's low point
  await loadCinzel()
  const medR = unit * 0.13
  const dc = document.createElement('canvas')
  dc.width = dc.height = 256
  const dg = dc.getContext('2d')!
  dg.fillStyle = '#ffffff'; dg.fillRect(0, 0, 256, 256)
  dg.fillStyle = '#1c1206'; dg.font = '900 200px CinzelBake'; dg.textAlign = 'center'; dg.textBaseline = 'middle'
  if (PIC.mirror) { dg.translate(256, 0); dg.scale(-1, 1) } // the picture is flipped afterwards: the "$" reads right
  dg.fillText('$', 128, 140)
  const dollar = new THREE.CanvasTexture(dc)
  dollar.colorSpace = THREE.SRGBColorSpace
  const faceMat = new THREE.MeshStandardMaterial({ color: '#e0a92a', metalness: 1, roughness: 0.36, map: dollar, bumpMap: dollar, bumpScale: -3 })
  const med = new THREE.Group()
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(medR, medR, medR * 0.18, 48).rotateX(Math.PI / 2), [gm, faceMat, gm])
  med.add(disc)
  const rimT = new THREE.Mesh(new THREE.TorusGeometry(medR * 0.98, medR * 0.08, 10, 48), gm)
  rimT.position.z = medR * 0.06
  med.add(rimT)
  const bail = new THREE.Mesh(new THREE.TorusGeometry(medR * 0.18, medR * 0.05, 8, 20), gm)
  bail.position.y = medR * 1.12
  bail.rotation.y = Math.PI / 2
  med.add(bail)
  const low = curve.getPointAt(0.5)
  const medY = low.y - medR * 1.25
  const medZ = Math.max(surfZ(low.x, medY), surfZ(low.x, medY + medR * 0.8), surfZ(low.x, medY - medR * 0.8))
  med.position.set(low.x, medY, medZ + medR * 0.15)
  med.rotation.x = -0.12
  med.traverse((o) => { o.castShadow = true })
  chainG.add(med)
  f.wrap.add(chainG) // wrap-local: the chain turns and scales with him
  const anchor = f.at('Head')
  const target = frame(cam, anchor, p)
  rig(scene, cam, target, 1.6, p)
  return { scene, vignette: 0.9 }
}

/** Bounty Hunters: a headshot of a cloaked assassin, the face in shadow (brief 2). The game's Ninja, head and
 *  shoulders, turned right, under a deep code-built charcoal wool cowl pulled forward; key high and behind (top-rim),
 *  fill 10%, so the hood, shoulders and dagger edge are lit and the face is not. A dagger held up near the chin. */
async function assassinScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC as Pic & { clip: string; phase: number; yaw: number; hood: boolean }
  const scene = new THREE.Scene()
  scene.background = backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  const f = await figure('/art/characters/game/ninja.glb', p.clip, p.phase, 1.8, p.yaw)
  scene.add(f.wrap)
  // the left arm from the idle pose (hanging, out of frame): only the dagger hand is raised
  const rest = await figure('/art/characters/game/ninja.glb', 'idle', 0.3, 1.8, p.yaw)
  rest.root.traverse((o) => {
    if (!/^mixamorig:?Left(Shoulder|Arm|ForeArm|Hand)/.test(o.name)) return
    f.root.getObjectByName(o.name)?.quaternion.copy(o.quaternion)
  })
  f.wrap.updateMatrixWorld(true)
  // the dagger in his right fist (as the game dresses him), raised by the guard frame to beside the chin
  attachToHand(f.root, 'Right', makeDagger(), 1) // (world units are metres here)
  f.wrap.updateMatrixWorld(true)
  // the cowl and mantle: one lathe round the head and over the shoulders (world metres), the face cut out at the
  // front, the brow pulled forward into a deep overhang, folds in the mantle; dark charcoal wool
  const head = f.at('Head')
  const prof: [number, number][] = [[0.46, -0.52], [0.4, -0.4], [0.31, -0.28], [0.2, -0.17], [0.15, -0.08], [0.145, 0.02], [0.155, 0.1],
    [0.15, 0.17], [0.125, 0.24], [0.085, 0.3], [0.04, 0.35], [0.0, 0.39]]
  const lat = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 72)
  const lp = lat.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i)
    const phi = Math.atan2(x, z) // 0 = his front
    const front = Math.max(0, Math.cos(phi))
    const fold = y < -0.08 ? 1 + 0.07 * Math.sin(phi * 9 + 0.6) * Math.min(1, (-0.08 - y) / 0.3) : 1 // hanging folds
    const brim = 0.13 * Math.pow(front, 3) * Math.exp(-Math.pow((y - 0.11) / 0.1, 2)) // the brow overhang
    const drape = 0.035 * Math.pow(front, 2) * Math.exp(-Math.pow((y + 0.1) / 0.07, 2)) // the sides closing under the chin
    const peak = y > 0.18 ? -(y - 0.18) * 0.75 : 0 // the crown drawn back into a peak
    lp.setXYZ(i, x * fold, y, z * fold + brim + drape + peak)
  }
  const idx = lat.index!.array, keep: number[] = []
  const cen = new THREE.Vector3()
  for (let t = 0; t < idx.length; t += 3) { // cut the face opening: whole quads (both triangles: no sawtooth edges)
    let y0 = Infinity, y1 = -Infinity, p0 = Infinity, p1 = -Infinity
    for (let k = 0; k < 3; k++) {
      cen.fromBufferAttribute(lp, idx[t + k])
      const a = Math.abs(Math.atan2(cen.x, cen.z))
      y0 = Math.min(y0, cen.y); y1 = Math.max(y1, cen.y); p0 = Math.min(p0, a); p1 = Math.max(p1, a)
    }
    const phi = (p0 + p1) / 2, y = (y0 + y1) / 2
    const half = y > -0.16 && y < 0.07 ? 0.55 : y <= -0.16 && y > -0.5 ? 0.2 * Math.min(1, (-0.16 - y) / 0.1) : 0 // face; cloak parted below
    if (phi > half) keep.push(idx[t], idx[t + 1], idx[t + 2])
  }
  lat.setIndex(keep)
  lat.computeVertexNormals()
  const wool = new THREE.MeshStandardMaterial({ color: '#3a3a40', roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 })
  const cowl = new THREE.Mesh(lat, wool)
  cowl.position.copy(head).add(new THREE.Vector3(0, 0.02, 0.01).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw))
  cowl.rotation.y = p.yaw
  cowl.castShadow = cowl.receiveShadow = true
  scene.add(cowl)
  const target = frame(cam, head, p)
  const lr = rig(scene, cam, target, 1.4, p)
  lr.key.shadow.normalBias = 0.012 // the cowl's own shadow on the face: no acne stripes
  lr.key.shadow.radius = 4
  // the hood shades the face from the fill too (deep cowl): the fill casts a soft shadow here
  lr.fill.castShadow = true
  lr.fill.shadow.mapSize.set(2048, 2048)
  lr.fill.shadow.normalBias = 0.012; lr.fill.shadow.radius = 6
  Object.assign(lr.fill.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.7, far: 8.4 })
  lr.rim.castShadow = true
  lr.rim.shadow.mapSize.set(2048, 2048)
  lr.rim.shadow.normalBias = 0.012; lr.rim.shadow.radius = 6
  Object.assign(lr.rim.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.7, far: 8.4 })
  return { scene, vignette: (p.vignette as number | undefined) ?? 0.9, env: p.env as number } // a light vignette: the backlit silhouette needs a light surround
}

/** Capture the Flag: the Gunner with a winky smile (brief 3). The Gunner (Mixamo Arissa, hero detail of the game's
 *  model, red team cloak through the game's own dye), head and shoulders, turned right, the blunderbuss on her
 *  shoulder. The wink and smile are a bake-time edit of her face (no blendshapes on this model): lid and mouth-corner
 *  vertices moved with a weighted falloff, and the closed eye's texture painted over with lid skin and a lash line. */
async function gunnerScene(cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = PIC as Pic & { clip: string; phase: number; yaw: number }
  const scene = new THREE.Scene()
  scene.background = backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  const f = await figure('/art/hero/gunner.glb', p.clip, p.phase, 1.79, p.yaw)
  // the team dye: the game's mask (drawn for the game LOD's atlas) plus, on the hero atlas, every pale undyed wool
  // texel (light, unsaturated), so the whole hood and scarf take the red as in the game
  const gmask = await new THREE.ImageLoader().loadAsync('/art/characters/game/gunner-team-mask.png')
  const baseImg = ((f.root.getObjectByProperty('isMesh', true) as THREE.Mesh).material as THREE.MeshStandardMaterial).map!.image as CanvasImageSource & { width: number; height: number }
  const MS = baseImg.width
  const mc = document.createElement('canvas'); mc.width = mc.height = MS
  const mg = mc.getContext('2d', { willReadFrequently: true })!
  mg.drawImage(baseImg, 0, 0)
  const tex0 = mg.getImageData(0, 0, MS, MS)
  mg.drawImage(gmask, 0, 0, MS, MS)
  const mk = mg.getImageData(0, 0, MS, MS)
  for (let i = 0; i < mk.data.length; i += 4) {
    const r = tex0.data[i], g = tex0.data[i + 1], b = tex0.data[i + 2]
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const pale = mx > 120 && (mx - mn) / mx < 0.16 ? 255 : 0
    const v = Math.max(mk.data[i], pale)
    mk.data[i] = mk.data[i + 1] = mk.data[i + 2] = v; mk.data[i + 3] = 255
  }
  mg.putImageData(mk, 0, 0)
  const mask = new THREE.CanvasTexture(mc)
  mask.flipY = false; mask.colorSpace = THREE.NoColorSpace
  f.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) m.material = gunnerMaterials(m.material as THREE.MeshStandardMaterial, mask)[0][0] // team red
  })
  // the wink and the smile: a bake-time edit of the body mesh, by UV (her face on the 1024 atlas: right eye, the one
  // nearer the camera, at EYE; mouth corners at MOUTH), nothing written back to the model files
  const body = f.root.getObjectByName('arissaBody_Geo') as THREE.SkinnedMesh
  const face = wink(body, p.wink as Wink)
  const cloak = f.root.getObjectByName('arissaCloak_Geo') as THREE.SkinnedMesh // her hair is on the cloak mesh
  const wk = p.wink as Wink
  if (wk.clearHair) clearHair(cloak, face.eyesMid, wk.clearHair * face.em)
  f.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false }) // hair and hood fringe striped her face with shadow
  scene.add(f.wrap)
  // the blunderbuss (the game's gun: metres, grip at the origin, muzzle along +z) resting on her shoulder on the
  // camera's far side, the bell up and behind her head, the grip below the frame
  const gun = (await new GLTFLoader().loadAsync('/art/characters/guns/game/blunderbuss.glb')).scene
  const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw)
  const [gx, gy, gz, gl] = p.gun as number[]
  const d = new THREE.Vector3(gx, gy, gz).normalize().applyQuaternion(yawQ)
  const [ox, oy, oz] = (p.gunAt as number[] | undefined) ?? [0, 0.075, 0] // from her right shoulder, in her facing
  const rest = f.at('RightArm').add(new THREE.Vector3(ox, oy, oz).applyQuaternion(yawQ))
  gun.position.copy(rest).addScaledVector(d, -gl)
  gun.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)
  gun.rotateZ(Math.PI / 2) // lock and trigger guard to the side, not into her shoulder
  gun.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = m.receiveShadow = true
  })
  // the bell in brass: the game model's dark grey iron (vertex colours) at the muzzle end becomes a polished brass
  // flare on its own metal material, so it reads as a blunderbuss and not a black pipe
  gun.updateMatrixWorld(true)
  const parts: THREE.Mesh[] = []
  gun.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh) })
  for (const m of parts) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    const col = g.attributes.color as THREE.BufferAttribute | undefined, ps = g.attributes.position as THREE.BufferAttribute
    if (!col) continue
    g.computeBoundingBox()
    const zTop = g.boundingBox!.max.z, zLen = zTop - g.boundingBox!.min.z
    const brass = new Uint8Array(ps.count / 3)
    for (let t = 0; t < ps.count; t += 3) {
      let iron = true
      for (let q = 0; q < 3; q++) {
        const r = col.getX(t + q), gg = col.getY(t + q), b = col.getZ(t + q)
        if (Math.max(r, gg, b) > 0.25 || Math.max(r, gg, b) - Math.min(r, gg, b) > 0.06 || ps.getZ(t + q) < zTop - 0.3 * zLen) iron = false
      }
      brass[t / 3] = iron ? 1 : 0
    }
    const pick = (want: number) => {
      const out = new THREE.BufferGeometry()
      for (const name of Object.keys(g.attributes)) {
        const a = g.attributes[name] as THREE.BufferAttribute, arr: number[] = []
        for (let t = 0; t < ps.count; t += 3) if (brass[t / 3] === want) for (let q = 0; q < 3; q++) for (let c = 0; c < a.itemSize; c++) arr.push(a.array[(t + q) * a.itemSize + c])
        out.setAttribute(name, new THREE.Float32BufferAttribute(arr, a.itemSize, a.normalized))
      }
      return out
    }
    if (!brass.some((x) => x)) throw new Error('gunner: no dark iron at the muzzle end to make brass')
    m.geometry = pick(0)
    const bell = new THREE.Mesh(pick(1), new THREE.MeshStandardMaterial({ color: '#b4893c', metalness: 0.9, roughness: 0.32, envMapIntensity: 2.5, side: THREE.DoubleSide }))
    bell.geometry.deleteAttribute('color')
    bell.castShadow = bell.receiveShadow = true
    m.add(bell)
  }
  scene.add(gun)
  const head = f.at('Head')
  const target = frame(cam, head, p)
  rig(scene, cam, target, 1.4, p)
  return { scene, vignette: 0.9 }
}

/** Chonk Sticks: a chonk hit by a hook, HEADSHOT (brief 6). Warrok at a big chonk size, head and upper body, at the
 *  instant the rusted meat hook strikes the side of his head (hit-react frame: head snapped away, mouth open), the
 *  chain trailing off the left edge, slight motion blur on hook and chain only, dust and sweat, no blood. */
async function chonkScene(cam: THREE.PerspectiveCamera): Promise<Built & { overlay?: string }> {
  const p = PIC as Pic & { clip: string; phase: number; yaw: number; jaw: number; bulk: [number, number]; hook: number[]; caption: number[] }
  const scene = new THREE.Scene()
  scene.background = backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  const f = await figure('/art/characters/game/warrok.glb', p.clip, p.phase, 2.1, p.yaw)
  f.bone('Jaw').rotation.x += p.jaw
  const [sy, sr0, sp] = p.snap as number[] // the hit react: the head snapped away from the hook (yaw, roll, pitch)
  f.bone('Head').rotation.y += sy; f.bone('Head').rotation.z += sr0; f.bone('Head').rotation.x += sp
  f.bone('Neck').rotation.z += sr0 * 0.5
  // chonk-wide: the belly (Spine) and chest (Spine1) swell; Spine2 undoes it so arms and head keep their size
  f.bone('Spine').scale.set(p.bulk[0], 1, p.bulk[1])
  f.bone('Spine1').scale.set(1.08, 1, 1.06)
  f.bone('Spine2').scale.set(1 / (p.bulk[0] * 1.08), 1, 1 / (p.bulk[1] * 1.06))
  f.wrap.scale.x *= 1.12
  f.wrap.updateMatrixWorld(true)
  scene.add(f.wrap)
  hidePauldron(f.wrap, f.at('RightShoulder').lerp(f.at('RightArm'), 0.6), 0.9) // the red spiked shoulder piece read as a blob beside his head
  const head = f.at('Head')
  const target = frame(cam, head, p)
  // where the hook strikes: cast from the camera's left at the head's height onto the posed head
  const camRight = new THREE.Vector3(1, 0, 0).transformDirection(cam.matrixWorld)
  const camFwd = cam.getWorldDirection(new THREE.Vector3())
  const [hy, hz, hscale, hroll] = p.hook
  const aimAt = head.clone().add(new THREE.Vector3(0, hy, 0)).addScaledVector(camFwd, hz)
  const ray = new THREE.Raycaster(aimAt.clone().addScaledVector(camRight, -2), camRight)
  const hit = ray.intersectObject(f.root, true)[0]
  if (!hit) throw new Error('hook ray misses the head')
  const iron = rustedIron(p.seed)
  const hookAt = (ghost: number, back: number) => {
    const h = meatHook(ghost ? rustedIron(p.seed, ghost) : iron)
    h.scale.setScalar(hscale)
    // hook plane facing the camera, flying along camRight, rolled a little
    const basis = new THREE.Matrix4().makeBasis(camRight, new THREE.Vector3().crossVectors(camFwd.clone().negate(), camRight), camFwd.clone().negate())
    h.quaternion.setFromRotationMatrix(basis)
    h.rotateZ(hroll)
    h.updateMatrixWorld(true)
    const strike = (h.userData.strike as THREE.Vector3).clone().applyQuaternion(h.quaternion).multiplyScalar(hscale)
    h.position.copy(hit.point).sub(strike).addScaledVector(camRight, -back)
    h.updateMatrixWorld(true)
    h.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = !ghost })
    scene.add(h)
    return h
  }
  const hook = hookAt(0, 0)
  // the chain: from the hook's eye off the left edge, a slight sag, links alternating flat and edge-on
  const eyeW = new THREE.Vector3(-17, 0, 0).applyMatrix4(hook.matrixWorld)
  const far = eyeW.clone().addScaledVector(camRight, -2.4).add(new THREE.Vector3(0, -0.25, 0))
  const mid = eyeW.clone().lerp(far, 0.5).add(new THREE.Vector3(0, -0.06, 0))
  const curve = new THREE.QuadraticBezierCurve3(eyeW, mid, far)
  const linkGeo = new THREE.TorusGeometry(2.8 * hscale, 1.1 * hscale, 8, 18)
  const chainOf = (mat: THREE.Material, back: number) => {
    const g = new THREE.Group()
    const L = curve.getLength(), pitch = 5.2 * hscale, n = Math.floor(L / pitch)
    for (let i = 1; i <= n; i++) {
      const u = i / n, pt = curve.getPointAt(u), t = curve.getTangentAt(u).normalize()
      let nrm = camFwd.clone().negate(); nrm.sub(t.clone().multiplyScalar(nrm.dot(t))).normalize()
      if (i % 2) nrm = new THREE.Vector3().crossVectors(t, nrm).normalize()
      const l = new THREE.Mesh(linkGeo, mat)
      l.scale.set(1.5, 1, 1)
      l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(t, new THREE.Vector3().crossVectors(nrm, t), nrm))
      l.position.copy(pt).addScaledVector(camRight, -back)
      l.castShadow = !(mat as THREE.MeshStandardMaterial).transparent
      g.add(l)
    }
    scene.add(g)
  }
  chainOf(iron, 0)
  for (let i = 1; i <= 4; i++) { // motion blur: faint copies trailing back along the flight (hook and chain only)
    const back = i * 0.022
    hookAt(0.22 - i * 0.04, back)
    chainOf(rustedIron(p.seed, 0.2 - i * 0.035), back)
  }
  // the impact: a puff of dust and a few sweat drops flung away from the hook (no blood)
  const dust = softDot(); dust.colorSpace = THREE.SRGBColorSpace
  const sr = rng(p.seed + 2)
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dust, color: '#b8a888', transparent: true, opacity: 0.35 + sr() * 0.25, depthWrite: false }))
    sp.position.copy(hit.point).addScaledVector(camRight, 0.02 + sr() * 0.12).add(new THREE.Vector3(0, (sr() - 0.4) * 0.16, 0)).addScaledVector(camFwd, -0.05)
    sp.scale.setScalar(0.04 + sr() * 0.08)
    scene.add(sp)
  }
  const sweatMat = new THREE.MeshPhysicalMaterial({ color: '#dff2ff', roughness: 0.05, metalness: 0, transmission: 0.6, thickness: 0.01, ior: 1.33, clearcoat: 1 })
  const across = head.clone().addScaledVector(camRight, 0.16) // flung off the far side of his face
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), sweatMat)
    d.position.copy(across).addScaledVector(camRight, 0.04 + sr() * 0.2).add(new THREE.Vector3(0, 0.05 + (sr() - 0.4) * 0.18, 0)).addScaledVector(camFwd, -0.05)
    const s = 0.005 + sr() * 0.005
    d.scale.set(s * 1.6, s, s) // stretched along the fling
    scene.add(d)
  }
  rig(scene, cam, target, 1.6, p)
  const [ccx, ccy, tilt] = p.caption
  const overlay = await captionLayer(N, 'HEADSHOT', ccx, ccy, tilt, ['#b8443a', '#8a2a22'])
  return { scene, vignette: 0.9, overlay }
}

const BUILDERS: Record<string, (cam: THREE.PerspectiveCamera, r: THREE.WebGLRenderer) => Promise<Built>> = {
  'castle-squabble': castleScene,
  'tower-defense': tdScene,
  'polar-pickup': snowScene,
  'shroom-world': shroomScene,
  'bling-my-grunt': gruntScene,
  'bounty-hunters': assassinScene,
  'capture-the-flag': gunnerScene,
  'chonk-sticks': chonkScene,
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
  const og = out.getContext('2d')!
  if (PIC.mirror) { og.translate(N, 0); og.scale(-1, 1) } // rendered facing left, shown facing right (the Gunner's wink)
  og.drawImage(renderer.domElement, 0, 0)
  ;(window as unknown as { __bake: unknown }).__bake = { slug: SLUG, alt: PIC.alt, vignette: built.vignette ?? 0.9, png: out.toDataURL('image/png'), overlay: built.overlay }
  document.body.appendChild(out)
}

main().catch((e) => { (window as unknown as { __bake: unknown }).__bake = { error: String(e?.stack ?? e) } })
