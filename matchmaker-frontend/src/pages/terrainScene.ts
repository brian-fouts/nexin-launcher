// The Terrain page's 3D view: a tile map (terrainLogic) built as a landscape: photo-scanned snow drifts, glossy
// ice, packed-snow paths, the open sea with ice floes, snow-capped boulders and falling snow. Orbit it, or look
// straight down the way the games do. Loaded only on the Terrain page.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PineForest } from './terrainPines'
import { ICE_SHAPE, floeEdges, heightAt, noise2, smoothstep, surfaceMask, tilesOf, treeSpots, type Landscape, type Piece, type Surface } from './terrainLogic'

const TEX = '/art-textures/ice/'
const T = ICE_SHAPE.tile
const MARGIN_LEVEL = 10 // tiles of landscape beyond a level's edge, so it never ends in a cliff
const PIECE_MARGIN = 3 // a catalogue piece: a small patch, a little snow round it
const PER_TILE = 4 // heightfield vertices per tile

export type View = 'orbit' | 'game'

/** A texture loaded through a canvas filter (lighten, tint) so one photo scan serves several surfaces. */
function tuned(file: string, filter: string, repeat: number, srgb = true): THREE.Texture {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 512
  const tex = new THREE.CanvasTexture(cv)
  const img = new Image()
  img.onload = () => {
    const g = cv.getContext('2d')!
    g.filter = filter
    g.drawImage(img, 0, 0, 512, 512)
    tex.needsUpdate = true
  }
  img.src = TEX + file
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.anisotropy = 8
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
function plain(file: string, repeat: number): THREE.Texture {
  const t = new THREE.TextureLoader().load(TEX + file)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

/**
 * Lake ice: smooth, with depth showing through in soft cloudy patches, long white pressure cracks that branch, and
 * small trapped bubbles. Tiles seamlessly (everything is drawn wrapped).
 */
function lakeIce(base: string, seed: number): THREE.Texture {
  const N = 512
  const cv = document.createElement('canvas')
  cv.width = cv.height = N
  const g = cv.getContext('2d')!
  let st = seed
  const r = () => { st = (st * 16807) % 2147483647; return st / 2147483647 }
  g.fillStyle = base
  g.fillRect(0, 0, N, N)
  const wrap = (fn: (ox: number, oy: number) => void) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) fn(ox, oy) }
  for (let i = 0; i < 40; i++) { // cloudy depth
    const x = r() * N, y = r() * N, rad = 40 + r() * 120, light = r() < 0.5
    wrap((ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad)
      gr.addColorStop(0, light ? 'rgba(255,255,255,0.10)' : 'rgba(0,20,40,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2)
    })
  }
  const crack = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const pts: [number, number][] = [[x, y]]
    for (let k = 0; k < len; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]) }
    wrap((ox, oy) => {
      g.strokeStyle = `rgba(255,255,255,${0.35 + 0.3 * w})`; g.lineWidth = w
      g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)); g.stroke()
      g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = w * 5 // the frosted halo either side
      g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)); g.stroke()
    })
    if (depth < 2) for (let b = 0; b < 3; b++) { const [bx, by] = pts[Math.floor(r() * pts.length)]; crack(bx, by, a + (r() < 0.5 ? 1 : -1) * (0.6 + r()), len * 0.45, w * 0.6, depth + 1) }
  }
  for (let i = 0; i < 6; i++) crack(r() * N, r() * N, r() * Math.PI * 2, 30 + r() * 30, 1.6, 0)
  for (let i = 0; i < 260; i++) { // trapped bubbles
    const x = r() * N, y = r() * N, rad = 0.6 + r() * 2.2
    g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill()
  }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Polished streaks along x for fast ice (drawn, so they line up with the slide direction). */
function streaks(): THREE.Texture {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const g = cv.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 256, x = Math.random() * 256, len = 40 + Math.random() * 160
    g.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.45})`
    g.lineWidth = 0.6 + Math.random() * 1.6
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (Math.random() - 0.5) * 3); g.stroke()
    g.beginPath(); g.moveTo(x - 256, y); g.lineTo(x - 256 + len, y); g.stroke()
  }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A tiling normal map of small wind-driven waves. */
function waves(): THREE.Texture {
  const N = 256, data = new Uint8Array(N * N * 4)
  const h = (x: number, y: number) => {
    let v = 0
    for (const [fx, fy, a] of [[3, 1, 1], [-2, 5, 0.6], [7, -4, 0.35], [11, 9, 0.2], [-13, 6, 0.15]]) v += a * Math.sin(((x * fx + y * fy) / N) * Math.PI * 2)
    return v
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1)
    const n = new THREE.Vector3(-dx * 1.4, -dy * 1.4, 1).normalize()
    const i = (y * N + x) * 4
    data[i] = (n.x * 0.5 + 0.5) * 255; data[i + 1] = (n.y * 0.5 + 0.5) * 255; data[i + 2] = (n.z * 0.5 + 0.5) * 255; data[i + 3] = 255
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

function sky(): THREE.Texture {
  const cv = document.createElement('canvas')
  cv.width = 2; cv.height = 256
  const g = cv.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#5f86b3'); grad.addColorStop(0.55, '#b9cde0'); grad.addColorStop(1, '#e4ecf3')
  g.fillStyle = grad; g.fillRect(0, 0, 2, 256)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class TerrainScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private persp = new THREE.PerspectiveCamera(40, 1, 0.5, 600)
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400)
  private controls: OrbitControls
  private land = new THREE.Group()
  private water: THREE.Mesh | null = null
  private snow: THREE.Points | null = null
  private sun = new THREE.DirectionalLight('#fff4e6', 2.6)
  private raf = 0
  private last = performance.now()
  private size = new THREE.Vector2(1, 1)
  private resizeObs: ResizeObserver
  private view: View = 'orbit'
  private extent = new THREE.Vector2(1, 1)
  private disposables: { dispose(): void }[] = []
  private fog = new THREE.Fog('#d4e0ea', 70, 220)

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.95
    host.appendChild(this.renderer.domElement)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    // reflections come from a cold sky (deep blue overhead, pale at the horizon, snow below), so ice and the sea read
    // blue from above, as on a drone shot, instead of mirroring a bright studio
    const skyScene = new THREE.Scene()
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 d; void main(){
        vec3 zen = vec3(0.10, 0.20, 0.36), hor = vec3(0.70, 0.78, 0.86), gnd = vec3(0.80, 0.84, 0.88);
        vec3 c = d.y > 0.0 ? mix(hor, zen, pow(d.y, 0.6)) : mix(hor, gnd, min(1.0, -d.y * 4.0));
        c += vec3(1.0, 0.95, 0.85) * pow(max(0.0, dot(d, normalize(vec3(-0.55, 0.6, 0.45)))), 64.0) * 6.0;
        gl_FragColor = vec4(c, 1.0); }`,
    }))
    skyScene.add(dome)
    this.scene.environment = pmrem.fromScene(skyScene, 0).texture
    this.scene.environmentIntensity = 0.9
    dome.geometry.dispose(); (dome.material as THREE.Material).dispose()
    pmrem.dispose()
    this.scene.background = sky()
    this.scene.fog = this.fog
    this.sun.position.set(-30, 40, 22)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.04
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight('#cfe0f5', '#8796a8', 1.1), this.land)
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
    const map = l.map
    const piece = 'group' in l
    const MARGIN = piece ? PIECE_MARGIN : MARGIN_LEVEL
    const cols = map[0].length, rows = map.length
    const W = cols * T, H = rows * T
    this.extent.set(W, H)
    this.fitOrtho()
    this.controls.target.set(W / 2, 0, H / 2)
    const tall = 'group' in l && l.trees?.length ? 1 : 0 // trees stand ~8 m: look at their middle, from further off
    if (piece) {
      this.controls.target.set(W / 2, tall * 3.5, H / 2)
      this.persp.position.set(W / 2 - W * 0.45, Math.max(W, H) * (0.55 + tall * 0.2), H / 2 + Math.max(W, H) * (1.05 + tall * 0.45))
    }
    else this.persp.position.set(W / 2 - W * 0.15, Math.max(W, H) * 0.62, H / 2 + H * 1.05)
    const sc = this.sun.shadow.camera
    const r = Math.max(W, H) * 0.62
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 })
    sc.updateProjectionMatrix()
    this.sun.position.set(W / 2 - 30, 45, H / 2 + 24)
    this.sun.target.position.set(W / 2, 0, H / 2)

    const own = <X extends { dispose(): void }>(x: X) => { this.disposables.push(x); return x }

    // --- natural-edged surface masks (the walkable ground, the lake ice, mirror and fast ice), RES texels per tile
    const RES = 8
    const mw = cols * RES, mh = rows * RES
    const walkMask = surfaceMask(map, ['ice', 'mirror', 'fast', 'packed'], RES)
    const sample = (m: Float32Array, x: number, z: number) => {
      const fx = Math.min(mw - 1, Math.max(0, x * RES - 0.5)), fz = Math.min(mh - 1, Math.max(0, z * RES - 0.5))
      const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(mw - 1, x0 + 1), z1 = Math.min(mh - 1, z0 + 1), kx = fx - x0, kz = fz - z0
      const a = m[z0 * mw + x0] * (1 - kx) + m[z0 * mw + x1] * kx, b = m[z1 * mw + x0] * (1 - kx) + m[z1 * mw + x1] * kx
      return a * (1 - kz) + b * kz
    }

    // --- snow: the drifts, and the shore under the water, as one heightfield with the map's margin
    const gx = (cols + MARGIN * 2) * PER_TILE, gz = (rows + MARGIN * 2) * PER_TILE
    const geo = own(new THREE.PlaneGeometry((cols + MARGIN * 2) * T, (rows + MARGIN * 2) * T, gx, gz).rotateX(-Math.PI / 2))
    geo.translate(W / 2, 0, H / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / T, z = pos.getZ(i) / T
      // drifts settle down onto the (rounded) edge of the walkable ground
      const raw = heightAt(map, x, z), walk = x >= 0 && z >= 0 && x < cols && z < rows ? sample(walkMask, x, z) : 0
      const y = raw > 0 ? Math.max(-0.05, raw * (1 - walk) - 0.05 * walk) : walk > 0.5 ? -0.05 : raw
      pos.setY(i, y)
      // under water the snow turns to dark, wet rock-grey; drifts stay white with a faint blue in the hollows
      const wet = THREE.MathUtils.smoothstep(-y, 0.1, 0.9)
      const c = new THREE.Color('#ffffff').lerp(new THREE.Color('#3d5566'), wet)
      if (y > 0) c.lerp(new THREE.Color('#dce9f7'), 0.35 * (1 - noise2(x * 0.7, z * 0.7, 5)))
      colors.set([c.r, c.g, c.b], i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const snowRepeat = (cols + MARGIN * 2) / 2
    const snowMat = own(new THREE.MeshStandardMaterial({
      map: own(tuned('snow_color.jpg', 'brightness(1.12) contrast(1.15)', snowRepeat)),
      normalMap: own(plain('snow_normal.jpg', snowRepeat)), normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.92, vertexColors: true,
    }))
    const drifts = new THREE.Mesh(geo, snowMat)
    drifts.receiveShadow = true
    drifts.castShadow = true
    this.land.add(drifts)

    // --- the walkable ground: full-map layers, each cut out by its natural-edged mask (packed snow under all of it,
    // then the lake ice, then mirror and fast ice on top)
    const layer = (surfaces: Surface[], mat: THREE.MeshStandardMaterial, order: number) => {
      const m = order === 0 ? walkMask : surfaceMask(map, surfaces, RES)
      const data = new Uint8Array(mw * mh * 4)
      for (let z = 0; z < mh; z++) for (let x = 0; x < mw; x++) {
        const v = Math.round(m[z * mw + x] * 255), i = ((mh - 1 - z) * mw + x) * 4 // texture rows run bottom-up
        data[i] = data[i + 1] = data[i + 2] = data[i + 3] = v
      }
      const alpha = own(new THREE.DataTexture(data, mw, mh))
      alpha.magFilter = alpha.minFilter = THREE.LinearFilter
      alpha.needsUpdate = true
      mat.alphaMap = alpha
      mat.transparent = true
      mat.depthWrite = false
      mat.polygonOffset = true
      mat.polygonOffsetFactor = -1 - order
      mat.polygonOffsetUnits = -4 - order * 4
      const k = order === 0 ? 2 : 6 // ice cracks read at a larger scale than packed snow
      for (const t of [mat.map, mat.normalMap]) if (t) t.repeat.set(cols / k, rows / k)
      if (mat.emissiveMap) mat.emissiveMap.repeat.set(cols / 2, rows / 2)
      const mesh = new THREE.Mesh(own(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2)), mat)
      mesh.position.set(W / 2, 0.02, H / 2)
      mesh.renderOrder = 1 + order
      mesh.receiveShadow = true
      this.land.add(mesh)
    }
    layer(['packed', 'ice', 'mirror', 'fast'], own(new THREE.MeshStandardMaterial({
      map: own(tuned('packed_color.jpg', 'brightness(0.92) contrast(1.1)', 1)), normalMap: own(plain('packed_normal.jpg', 1)),
      roughness: 0.8, color: '#dde3ea',
    })), 0)
    layer(['ice', 'mirror', 'fast'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#6f9fbe', 11)),
      normalMap: own(plain('ice_normal.jpg', 1)), normalScale: new THREE.Vector2(0.12, 0.12),
      color: '#ffffff', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4,
    })), 1)
    layer(['mirror'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#8a78c4', 23)),
      normalMap: own(plain('ice_normal.jpg', 1)), normalScale: new THREE.Vector2(0.1, 0.1),
      color: '#ffffff', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8,
    })), 2)
    layer(['fast'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#3f8fd0', 37)),
      normalMap: own(plain('ice2_normal.jpg', 1)), normalScale: new THREE.Vector2(0.08, 0.08),
      color: '#ffffff', roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 2,
      emissive: '#ffffff', emissiveMap: own(streaks()), emissiveIntensity: 0.25,
    })), 3)

    // --- floe sides: a slab of blue-white ice where a walkable tile meets open water
    const sides = floeEdges(map).map(([c, rr, dx, dz]) => {
      const g = new THREE.PlaneGeometry(T, 0.9)
      const cx = (c + 0.5 + dx * 0.5) * T, cz = (rr + 0.5 + dz * 0.5) * T
      g.rotateY(Math.atan2(dx, dz))
      g.translate(cx, -0.43, cz)
      return g
    })
    if (sides.length) {
      const merged = own(mergeGeometries(sides)!)
      sides.forEach((g) => g.dispose())
      const slab = new THREE.Mesh(merged, own(new THREE.MeshPhysicalMaterial({
        color: '#bfe3f7', roughness: 0.25, transmission: 0, clearcoat: 1, emissive: '#2a6f9a', emissiveIntensity: 0.15,
        map: own(tuned('ice_color.jpg', 'brightness(2.0) saturate(0.6)', 1)),
      })))
      this.land.add(slab)
    }

    // --- the sea
    if (tilesOf(map, 'water').length) {
      const wn = own(waves())
      wn.repeat.set(24, 24)
      const water = new THREE.Mesh(own(new THREE.PlaneGeometry((cols + MARGIN * 2) * T, (rows + MARGIN * 2) * T).rotateX(-Math.PI / 2)),
        own(new THREE.MeshPhysicalMaterial({
          color: '#0d3a52', roughness: 0.08, metalness: 0, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35),
          transparent: true, opacity: 0.88, envMapIntensity: 1.6, clearcoat: 0.6,
        })))
      water.position.set(W / 2, -0.32, H / 2)
      water.receiveShadow = true
      this.water = water
      this.land.add(water)
    }

    // --- boulders: rough rock with a cap of snow
    const rockMat = own(new THREE.MeshStandardMaterial({
      map: own(tuned('rock_color.jpg', 'brightness(1.3) saturate(0.6)', 1)), normalMap: own(plain('rock_normal.jpg', 1)), roughness: 0.95,
    }))
    const capMat = own(snowMat.clone())
    capMat.vertexColors = false
    tilesOf(map, 'rock').forEach(([c, rr], k) => {
      const at = new THREE.Vector3((c + 0.5) * T, heightAt(map, c + 0.5, rr + 0.5) * 0.6, (rr + 0.5) * T)
      for (let j = 0; j < 3; j++) {
        const size = (j === 0 ? 1.1 : 0.55) * (0.85 + noise2(k, j, 9) * 0.4)
        const off = j === 0 ? new THREE.Vector3() : new THREE.Vector3(Math.cos(k + j * 2.3) * 1.1, -0.2, Math.sin(k + j * 2.3) * 1.1)
        this.boulder(at.clone().add(off), size, k * 7 + j, rockMat, capMat, own)
      }
    })

    // --- snowy pine forest, deep in the drifts
    const spots = 'group' in l ? (l.trees ?? []) : treeSpots(map, MARGIN)
    if (spots.length) {
    const forest = own(new PineForest(spots.map(([x, z, k]) => [x * T, heightAt(map, x, z) - 0.15, z * T, k] as [number, number, number, number])))
    this.land.add(forest.group)
    }

    // --- falling snow
    const N = 2500
    const flakes = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) flakes.set([Math.random() * W * 1.4 - W * 0.2, Math.random() * 30, Math.random() * H * 1.4 - H * 0.2], i * 3)
    const pg = own(new THREE.BufferGeometry())
    pg.setAttribute('position', new THREE.BufferAttribute(flakes, 3))
    this.snow = new THREE.Points(pg, own(new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.85, depthWrite: false })))
    this.land.add(this.snow)
  }

  private boulder(at: THREE.Vector3, size: number, seed: number, rockMat: THREE.Material, snowMat: THREE.Material,
    own: <X extends { dispose(): void }>(x: X) => X) {
    // indexed (shared vertices), so the rock is smooth-shaded instead of faceted
    const ico = new THREE.IcosahedronGeometry(size, 4)
    ico.deleteAttribute('normal')
    const g = own(mergeVertices(ico))
    ico.dispose()
    const p = g.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const n = v.clone().normalize()
      const k = 0.72 + 0.45 * noise2(n.x * 2.2 + seed, n.z * 2.2 + n.y * 1.7, seed) + 0.12 * noise2(n.x * 6, n.y * 6 + n.z * 3, seed + 1)
      v.multiplyScalar(k)
      v.y *= 0.72
      p.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    const place = (m: THREE.Mesh) => {
      m.position.copy(at)
      m.rotation.y = seed
      m.castShadow = m.receiveShadow = true
      this.land.add(m)
    }
    place(new THREE.Mesh(g, rockMat))
    // the snow cap: the same rock pushed out a little where it faces up and sunk inside it elsewhere, so the snow's
    // edge is a smooth line across the rock (with a noisy wobble), not a ragged row of triangles
    const cap = own(g.clone())
    const cp = cap.attributes.position as THREE.BufferAttribute, nrm = g.attributes.normal as THREE.BufferAttribute
    const n = new THREE.Vector3()
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i)
      n.fromBufferAttribute(nrm, i)
      const w = smoothstep(0.35, 0.6, n.y + 0.3 * (noise2(v.x * 2.5 + seed, v.z * 2.5, seed + 4) - 0.5))
      v.addScaledVector(n, size * (0.07 * w - 0.12 * (1 - w)))
      cp.setXYZ(i, v.x, v.y, v.z)
    }
    cap.computeVertexNormals()
    place(new THREE.Mesh(cap, snowMat))
  }

  private clear() {
    this.land.clear()
    for (const d of this.disposables) d.dispose()
    this.disposables = []
    this.water = this.snow = null
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    if (this.water) {
      const m = this.water.material as THREE.MeshPhysicalMaterial
      m.normalMap!.offset.x += dt * 0.006
      m.normalMap!.offset.y += dt * 0.004
    }
    if (this.snow) {
      const p = this.snow.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * (1.1 + (i % 7) * 0.12)
        if (y < 0) y += 30
        p.setXYZ(i, p.getX(i) + Math.sin(now * 0.0007 + i) * dt * 0.3, y, p.getZ(i))
      }
      p.needsUpdate = true
      this.snow.visible = this.view === 'orbit'
    }
    if (this.view === 'orbit') this.controls.update()
    this.renderer.render(this.scene, this.view === 'orbit' ? this.persp : this.ortho)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.clear()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
