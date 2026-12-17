// An ice landscape built from a tile map (terrainLogic: the ice games' letters): photo-scanned snow drifts, glossy lake,
// mirror and fast ice, packed-snow paths, the open sea with ice floes, snow-capped boulders, snowy pines and falling
// snow. Shared art: matchmaker-frontend/src/pages/iceLand.ts is the original (Terrain page); arcade-frontend keeps an
// identical copy for the ice games (scripts/tests/test_shared_art.sh checks they match). Textures: /art-textures/ice/.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PineForest, barkTexture } from './terrainPines'
import { IceMist, buildProp } from './iceProps'
import { batchPieces, gridChunks, piecesOf, type Piece } from './sceneryBatch'
import { rippleDetail, rippleHeight, type Ripple } from './iceRipples'
import { ICE_SHAPE, rockSnow, distanceToWalkable, floeEdges, heightAt, noise2, smoothstep, surfaceAt, surfaceMask, surfaceOf, heightSampler, tilesOf, treeSpots, propSpots, bankSnowmen, type Prop, type Surface, type TileMap } from './terrainLogic'

const TEX = '/art-textures/ice/'
const T = ICE_SHAPE.tile
const PER_TILE = 4 // heightfield vertices per tile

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
function lakeIce(base: string, seed: number, frost = 0): THREE.Texture {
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
  for (let k = 0; k < frost; k++) { // frost: pale, scalloped blotches all over (the owner's Ice Escape reference ice)
    const x = r() * N, y = r() * N, rad = 6 + r() * 22, a = 0.05 + r() * 0.12
    wrap((ox, oy) => {
      g.fillStyle = `rgba(235,248,255,${a})`
      g.beginPath()
      for (let j = 0; j <= 9; j++) { const t = (j / 9) * Math.PI * 2, rr = rad * (0.7 + 0.3 * Math.sin(t * 3 + x)); g.lineTo(x + ox + Math.cos(t) * rr, y + oy + Math.sin(t) * rr * 0.7) }
      g.fill()
    })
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

/** Brick paving (one picture per tile): weathered red-brown bricks in a running bond, snow dusting the joints. */
function bricks(): THREE.Texture {
  const N = 256
  const cv = document.createElement('canvas')
  cv.width = cv.height = N
  const g = cv.getContext('2d')!
  let st = 91
  const r = () => { st = (st * 16807) % 2147483647; return st / 2147483647 }
  g.fillStyle = '#d9dde0' // the joints, with snow in them
  g.fillRect(0, 0, N, N)
  const rows = 8, w = N / 4, h = N / rows
  for (let y = 0; y < rows; y++) {
    for (let x = -1; x < 5; x++) {
      const bx = x * w + (y % 2 ? w / 2 : 0), by = y * h
      const tone = 0.75 + r() * 0.35
      g.fillStyle = `rgb(${(128 * tone) | 0},${(72 * tone) | 0},${(56 * tone) | 0})`
      g.fillRect(bx + 3, by + 3, w - 6, h - 6)
      g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.12})` // frost on the brick faces
      g.fillRect(bx + 3, by + 3, w - 6, (h - 6) * r())
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.15})`; g.fillRect(bx + 3 + r() * (w - 8), by + 3 + r() * (h - 8), 2, 2) }
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Festive snowy path (one picture per tile): bright trodden snow with footprints, strewn with red, green and gold. */
function festive(): THREE.Texture {
  const N = 256
  const cv = document.createElement('canvas')
  cv.width = cv.height = N
  const g = cv.getContext('2d')!
  let st = 57
  const r = () => { st = (st * 16807) % 2147483647; return st / 2147483647 }
  g.fillStyle = '#eef1f4'
  g.fillRect(0, 0, N, N)
  for (let k = 0; k < 18; k++) { // boot prints
    const x = r() * N, y = r() * N, a = r() * Math.PI
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(120,130,150,.22)'
    g.beginPath(); g.ellipse(0, 0, 5, 11, 0, 0, Math.PI * 2); g.fill(); g.restore()
  }
  const cols = ['#c92a2a', '#2b8a3e', '#f2c94c', '#e8590c']
  for (let k = 0; k < 70; k++) { // confetti and fallen ornaments
    g.fillStyle = cols[k % cols.length]
    const x = r() * N, y = r() * N, big = r() < 0.15
    g.beginPath(); g.arc(x, y, big ? 5 : 1.8, 0, Math.PI * 2); g.fill()
    if (big) { g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 1.5, 0, Math.PI * 2); g.fill() }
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

/**
 * A tiling normal map of wind-driven waves: many wave trains in irregular directions (integer frequencies, so it still
 * tiles), short ones weaker. (Five long trains on a small texture repeated 24 times read as a grid: owner feedback.)
 */
function waves(): THREE.Texture {
  const N = 512, data = new Uint8Array(N * N * 4)
  let st = 91
  const r = () => { st = (st * 16807) % 2147483647; return st / 2147483647 }
  const trains: [number, number, number, number][] = []
  for (let i = 0; i < 48; i++) {
    const fx = Math.round((r() - 0.5) * 36), fy = Math.round((r() - 0.5) * 36)
    const k = Math.hypot(fx, fy)
    if (k < 2) continue
    trains.push([fx, fy, 1 / Math.pow(k, 1.1), r() * Math.PI * 2])
  }
  const h = (x: number, y: number) => {
    let v = 0
    for (const [fx, fy, a, ph] of trains) v += a * Math.sin(((x * fx + y * fy) / N) * Math.PI * 2 + ph)
    return v
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1)
    const n = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize()
    const i = (y * N + x) * 4
    data[i] = (n.x * 0.5 + 0.5) * 255; data[i + 1] = (n.y * 0.5 + 0.5) * 255; data[i + 2] = (n.z * 0.5 + 0.5) * 255; data[i + 3] = 255
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Arctic sea seen from above: slate teal, with soft lighter and darker patches (drawn wrapped, so it tiles). */
function seaColor(): THREE.Texture {
  const N = 512
  const cv = document.createElement('canvas')
  cv.width = cv.height = N
  const g = cv.getContext('2d')!
  let st = 57
  const r = () => { st = (st * 16807) % 2147483647; return st / 2147483647 }
  g.fillStyle = '#2b5866'
  g.fillRect(0, 0, N, N)
  for (let i = 0; i < 70; i++) {
    const x = r() * N, y = r() * N, rad = 30 + r() * 140, light = r() < 0.5
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad)
      gr.addColorStop(0, light ? 'rgba(120,170,175,0.16)' : 'rgba(8,30,42,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2)
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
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

/** A cold sky for reflections (deep blue overhead, pale at the horizon, snow below) and as the background. */
export function iceSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const pmrem = new THREE.PMREMGenerator(renderer)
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
    scene.environment = pmrem.fromScene(skyScene, 0).texture
    scene.environmentIntensity = 0.9
    dome.geometry.dispose(); (dome.material as THREE.Material).dispose()
    pmrem.dispose()
    scene.background = sky()
    scene.background = sky()
}

export type IceLandOptions = {
  /** Tiles of landscape beyond the map's edge, so it never ends in a cliff. */
  margin: number
  /** Where pines stand, [x, z, scale] in tiles; default: clumps deep in the drifts (treeSpots). */
  trees?: [number, number, number][]
  /** Snow scenery (logs, snowmen, rocks, puddles...); default: scattered deep in the drifts (propSpots). */
  props?: Prop[]
  /** Low drifting fog, 0..1 (default none). */
  fog?: number
  /** Frozen waves shaping the ice (every kind of ice; never the ground or snow). */
  ripples?: Ripple[]
  /** Vertices per tile for rippled ice (default: enough for these ripples; more if setRipples will tighten them). */
  rippleDetail?: number
  /**
   * Big maps (the ice games): merge the scenery (boulders, pines, props) into one mesh per chunk of this many tiles
   * and material, so a frame draws a few dozen meshes, not thousands. Default: props and pines stay separate objects
   * (the Terrain page frames them) and the boulders are one batch.
   */
  batch?: number
}

/** Boulder shapes: a few are built once per page and every boulder is one of them, turned and sized (sceneryBatch). */
export const BOULDER_VARIANTS = 8
/** Shapes of each kind of prop on a batched map (logs, rocks, snowmen...): built once, placed many times. */
export const PROP_VARIANTS = 6
/** AD7 (feedback 2026-12-17): a snow bank reads apart from rock by shape and colour. Rock: grey granite, snow only on
 * its flattest top (terrainLogic ROCK_SNOW); bank: soft white drift with cold blue shade at its foot. */
export const ROCK_COLOR = '#c9cdd1'
/** Rock's own glow: lifts the shadow side so granite never reads as black ink (art-director: >= 25% in shadow). */
export const ROCK_FILL = '#5f646b'
export const BANK_FOOT = '#86a9cf', BANK_FOOT_MIX = 0.85, BANK_FOOT_H = 2.2
/** Icosahedron detail of a boulder: 20 * (detail + 1)^2 triangles (320), the snow cap as many again. */
export const BOULDER_DETAIL = 3
let boulderCache: { rock: THREE.BufferGeometry; cap: THREE.BufferGeometry }[] | null = null

/**
 * The boulder shapes at unit size: rough rock (indexed, so it's smooth-shaded) and its snow cap, the same rock pushed
 * out a little where it faces up and sunk inside it elsewhere, so the snow's edge is a smooth line across the rock
 * (with a noisy wobble), not a ragged row of triangles. Shared by every map (never disposed).
 */
export function boulderShapes(): { rock: THREE.BufferGeometry; cap: THREE.BufferGeometry }[] {
  if (boulderCache) return boulderCache
  boulderCache = Array.from({ length: BOULDER_VARIANTS }, (_, k) => {
    const seed = k * 7 + 3, size = 1
    const ico = new THREE.IcosahedronGeometry(size, BOULDER_DETAIL)
    ico.deleteAttribute('normal')
    const g = mergeVertices(ico)
    ico.dispose()
    const p = g.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3(), n = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      n.copy(v).normalize()
      const f = 0.72 + 0.45 * noise2(n.x * 2.2 + seed, n.z * 2.2 + n.y * 1.7, seed) + 0.12 * noise2(n.x * 6, n.y * 6 + n.z * 3, seed + 1)
      v.multiplyScalar(f)
      v.y *= 0.72
      p.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    g.computeBoundingBox()
    const yLo = g.boundingBox!.min.y, yHi = g.boundingBox!.max.y
    const cap = g.clone()
    const cp = cap.attributes.position as THREE.BufferAttribute, nrm = g.attributes.normal as THREE.BufferAttribute
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i)
      n.fromBufferAttribute(nrm, i)
      // only the flattest top holds snow (AD7 2026-12-17: from above a boulder must read as grey rock, not a snow lump)
      const w = rockSnow(n.y, (v.y - yLo) / (yHi - yLo || 1), noise2(v.x * 2.5 + seed, v.z * 2.5, seed + 4)) // AD7: grey rock, one cap on top
      v.addScaledVector(n, size * (0.07 * w - 0.12 * (1 - w)))
      cp.setXYZ(i, v.x, v.y, v.z)
    }
    cap.computeVertexNormals()
    return { rock: g, cap }
  })
  return boulderCache
}

/**
 * The boulders on a map's rock tiles (a big one and two small ones each) as batch pieces: rock casts shadows, the
 * snow cap (just over the rock's top) only receives them.
 */
export function boulderPieces(map: TileMap, rockMat: THREE.Material, capMat: THREE.Material): Piece[] {
  const shapes = boulderShapes(), out: Piece[] = []
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), at = new THREE.Vector3()
  tilesOf(map, 'rock').forEach(([c, rr], k) => {
    const y = heightAt(map, c + 0.5, rr + 0.5) * 0.6
    for (let j = 0; j < 3; j++) {
      const size = (j === 0 ? 1.1 : 0.55) * (0.85 + noise2(k, j, 9) * 0.4), seed = k * 7 + j
      at.set((c + 0.5) * T, y, (rr + 0.5) * T)
      if (j) at.add(new THREE.Vector3(Math.cos(k + j * 2.3) * 1.1, -0.2, Math.sin(k + j * 2.3) * 1.1))
      const stretch = 0.85 + 0.3 * noise2(k, j, 19)
      const matrix = new THREE.Matrix4().compose(at, q.setFromAxisAngle(up, seed), sc.set(size * stretch, size, size / stretch))
      const s = shapes[seed % BOULDER_VARIANTS]
      out.push({ geo: s.rock, mat: rockMat, matrix, cast: true, receive: true }, { geo: s.cap, mat: capMat, matrix, cast: false, receive: true })
    }
  })
  return out
}

const ICE_KINDS: Surface[] = ['ice', 'mirror', 'fast', 'black']

/** Does a surface mask (`res` texels per tile, cols x rows tiles) show anything in this tile box? */
export function maskAny(m: Float32Array, cols: number, rows: number, res: number, x0: number, z0: number, x1: number, z1: number): boolean {
  const W = cols * res
  const a = Math.max(0, Math.floor(x0 * res)), b = Math.min(W, Math.ceil(x1 * res))
  const c = Math.max(0, Math.floor(z0 * res)), d = Math.min(rows * res, Math.ceil(z1 * res))
  for (let y = c; y < d; y++) for (let x = a; x < b; x++) if (m[y * W + x] > 0.01) return true
  return false
}

/** A surface mask as an alpha texture over the whole map. */
function maskTexture(m: Float32Array, mw: number, mh: number): THREE.DataTexture {
  const data = new Uint8Array(mw * mh * 4)
  for (let z = 0; z < mh; z++) for (let x = 0; x < mw; x++) {
    const v = Math.round(m[z * mw + x] * 255), i = ((mh - 1 - z) * mw + x) * 4 // texture rows run bottom-up
    data[i] = data[i + 1] = data[i + 2] = data[i + 3] = v
  }
  const t = new THREE.DataTexture(data, mw, mh)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** The landscape for one map: add `group` to a scene, call update() per frame, dispose() when done. */
export class IceLand {
  readonly group = new THREE.Group()
  /** The scenery props built (logs, snowmen...), so a viewer can frame them. */
  readonly props: THREE.Object3D[] = []
  /** World size of the map itself (metres): x across, z down the rows. */
  readonly width: number
  readonly depth: number
  private water: THREE.Mesh | null = null
  private snow: THREE.Points | null = null
  private mist: IceMist | null = null
  private disposables: { dispose(): void }[] = []
  /** Rippled ice: each mesh bent by the ripples, its flat heights, and how much ice is under each vertex (0..1). */
  private shaped: { geo: THREE.BufferGeometry; base: Float32Array; ice: Float32Array }[] = []

  constructor(map: TileMap, opts: IceLandOptions) {
    const MARGIN = opts.margin
    const cols = map[0].length, rows = map.length
    const W = cols * T, H = rows * T
    this.width = W
    this.depth = H
    const own = <X extends { dispose(): void }>(x: X) => { this.disposables.push(x); return x }

    // --- natural-edged surface masks (the walkable ground, the lake ice, mirror and fast ice), RES texels per tile
    const RES = 8
    const mw = cols * RES, mh = rows * RES
    const walkMask = surfaceMask(map, ['ice', 'mirror', 'fast', 'black', 'packed', 'bricks', 'grass', 'festive'], RES)
    const sample = (m: Float32Array, x: number, z: number) => {
      const fx = Math.min(mw - 1, Math.max(0, x * RES - 0.5)), fz = Math.min(mh - 1, Math.max(0, z * RES - 0.5))
      const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(mw - 1, x0 + 1), z1 = Math.min(mh - 1, z0 + 1), kx = fx - x0, kz = fz - z0
      const a = m[z0 * mw + x0] * (1 - kx) + m[z0 * mw + x1] * kx, b = m[z1 * mw + x0] * (1 - kx) + m[z1 * mw + x1] * kx
      return a * (1 - kz) + b * kz
    }

    // which surfaces this map has: a layer for a surface it doesn't have is never built (nor drawn)
    const present = new Set<Surface>(map.flatMap((row) => [...row].map((ch) => surfaceOf(ch))))
    const any = (ss: Surface[]) => ss.some((s) => present.has(s))

    // --- rippled ice: the drifts and the ice share one fine grid, so the snow under the ice follows its shape exactly
    const rip = opts.ripples?.length ? opts.ripples : null
    const perTile = rip ? Math.max(PER_TILE, opts.rippleDetail ?? rippleDetail(rip)) : PER_TILE
    const iceMask = rip || any(ICE_KINDS) ? surfaceMask(map, ICE_KINDS, RES) : null
    const iceAt = (x: number, z: number) => rip && iceMask && x >= 0 && z >= 0 && x < cols && z < rows ? sample(iceMask, x, z) : 0
    const shape = (geo: THREE.BufferGeometry) => {
      const p = geo.attributes.position as THREE.BufferAttribute
      const base = new Float32Array(p.count), ice = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) { base[i] = p.getY(i); ice[i] = iceAt(p.getX(i) / T, p.getZ(i) / T) }
      this.shaped.push({ geo, base, ice })
    }

    // --- snow: the drifts, and the shore under the water, as one heightfield with the map's margin
    const gx = (cols + MARGIN * 2) * perTile, gz = (rows + MARGIN * 2) * perTile
    const geo = own(new THREE.PlaneGeometry((cols + MARGIN * 2) * T, (rows + MARGIN * 2) * T, gx, gz).rotateX(-Math.PI / 2))
    geo.translate(W / 2, 0, H / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)
    const hAt = heightSampler(map)
    const white = new THREE.Color('#ffffff'), wetRock = new THREE.Color('#3d5566'), hollow = new THREE.Color('#dce9f7'), c = new THREE.Color()
    const foot = new THREE.Color(BANK_FOOT)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / T, z = pos.getZ(i) / T
      // drifts settle down onto the (rounded) edge of the walkable ground
      const raw = hAt(x, z), walk = x >= 0 && z >= 0 && x < cols && z < rows ? sample(walkMask, x, z) : 0
      const y = raw > 0 ? Math.max(-0.05, raw * (1 - walk) - 0.05 * walk) : walk > 0.5 ? -0.05 : raw
      pos.setY(i, y)
      // under water the snow turns to dark, wet rock-grey; drifts stay white with a faint blue in the hollows
      const wet = THREE.MathUtils.smoothstep(-y, 0.1, 0.9)
      c.copy(white).lerp(wetRock, wet)
      if (y > 0) c.lerp(hollow, 0.35 * (1 - noise2(x * 0.7, z * 0.7, 5)))
      // the foot of a bank: cold blue snow shade where the drift rises off the path (AD7: a soft snow bank, its edge
      // reads at the game camera; rock is grey)
      if (y > -0.1 && walk < 0.5) c.lerp(foot, BANK_FOOT_MIX * (1 - smoothstep(0, BANK_FOOT_H, Math.max(0, y))))
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (rip) shape(geo)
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
    this.group.add(drifts)
    // fine grids (cut into chunks on a big map, below) and the mask of what each layer on them shows
    const grids = [{ geo, gx, gz, x0: -MARGIN, z0: -MARGIN, perTile }]
    const masks = new Map<THREE.Mesh, Float32Array>()

    // --- the walkable ground: full-map layers, each cut out by its natural-edged mask (packed snow under all of it,
    // then the lake ice, then mirror and fast ice on top)
    const iceGeo = rip && any(ICE_KINDS) ? own(new THREE.PlaneGeometry(W, H, cols * perTile, rows * perTile).rotateX(-Math.PI / 2).translate(W / 2, 0, H / 2)) : null
    if (iceGeo) {
      shape(iceGeo)
      // the ice layers are see-through and write no depth, so a ring's far slope would paint over the crest in front:
      // an invisible copy of the rippled ice writes depth first (cut to the ice), and hidden slopes fail the test
      const pre = new THREE.Mesh(iceGeo, own(new THREE.MeshBasicMaterial({
        colorWrite: false, alphaMap: own(maskTexture(iceMask!, mw, mh)), alphaTest: 0.5,
      })))
      pre.position.y = -0.01
      pre.renderOrder = 0
      this.group.add(pre)
      grids.push({ geo: iceGeo, gx: cols * perTile, gz: rows * perTile, x0: 0, z0: 0, perTile })
      masks.set(pre, iceMask!)
    }
    const layer = (surfaces: Surface[], mat: THREE.MeshStandardMaterial, order: number, perTile = 0) => {
      const m = order === 0 ? walkMask : surfaces.length === ICE_KINDS.length && surfaces.every((x) => ICE_KINDS.includes(x)) && iceMask ? iceMask : surfaceMask(map, surfaces, RES)
      mat.alphaMap = own(maskTexture(m, mw, mh))
      mat.transparent = true
      mat.depthWrite = false
      mat.polygonOffset = true
      mat.polygonOffsetFactor = -1 - order
      mat.polygonOffsetUnits = -4 - order * 4
      const k = perTile || (order === 0 ? 2 : 12) // one ice picture spans 24 m, so its cracks don't visibly repeat (owner: looked tiled)
      for (const t of [mat.map, mat.normalMap]) if (t) t.repeat.set(cols / k, rows / k)
      if (mat.emissiveMap) mat.emissiveMap.repeat.set(cols / 2, rows / 2)
      // layers holding ice share the rippled grid (bent with it); the rest stay one flat quad
      const mesh = new THREE.Mesh(surfaces.some((s) => ICE_KINDS.includes(s)) && iceGeo ? iceGeo
        : own(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2).translate(W / 2, 0, H / 2)), mat)
      mesh.position.set(0, 0.02, 0)
      mesh.renderOrder = 1 + order
      mesh.receiveShadow = true
      this.group.add(mesh)
      masks.set(mesh, m)
    }
    layer(['packed', 'ice', 'mirror', 'fast', 'black', 'bricks', 'grass', 'festive'], own(new THREE.MeshStandardMaterial({
      // trodden snow: warm grey and grittier than the white banks either side (owner: the walkable snow has to read
      // clearly against the snow bank that kills you)
      map: own(tuned('packed_color.jpg', 'brightness(0.85) contrast(1.35) saturate(0.6)', 1)), normalMap: own(plain('packed_normal.jpg', 1)),
      normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.75, color: '#c9bba4',
    })), 0)
    if (any(ICE_KINDS)) layer(['ice', 'mirror', 'fast', 'black'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#4c8ac4', 11, 700)), // deep frosted blue, as in the owner's reference shots
      normalMap: own(plain('ice_normal.jpg', 1)), normalScale: new THREE.Vector2(0.12, 0.12),
      color: '#ffffff', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4,
    })), 1)
    if (any(['mirror'])) layer(['mirror'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#8a78c4', 23)),
      normalMap: own(plain('ice_normal.jpg', 1)), normalScale: new THREE.Vector2(0.1, 0.1),
      color: '#ffffff', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8,
    })), 2)
    if (any(['fast'])) layer(['fast'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#3f8fd0', 37)),
      normalMap: own(plain('ice2_normal.jpg', 1)), normalScale: new THREE.Vector2(0.08, 0.08),
      color: '#ffffff', roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 2,
      emissive: '#ffffff', emissiveMap: own(streaks()), emissiveIntensity: 0.25,
    })), 3)
    // walking paths: grass and festive snow, then brick paving (milestones and brick paths), on top of the packed snow
    const has = (letters: string) => map.some((row) => [...letters].some((ch) => row.includes(ch)))
    if (has('g')) {
      layer(['grass'], own(new THREE.MeshStandardMaterial({
        map: own(tuned('grass_color.jpg', 'brightness(0.95) saturate(1.15)', 1)), normalMap: own(plain('grass_normal.jpg', 1)), roughness: 1, color: '#d6efc0',
      })), 5, 1)
    }
    if (has('j')) layer(['festive'], own(new THREE.MeshStandardMaterial({ map: own(festive()), roughness: 0.8 })), 6, 1)
    if (has('Mb')) {
      layer(['bricks'], own(new THREE.MeshStandardMaterial({ map: own(bricks()), roughness: 0.85 })), 7, 1)
    }
    // black ice: clear and glassy over dark water, almost no cracks or bubbles (owner: ice you can't steer on, even with
    // skates); it reads as a dark, mirror-smooth sheet against the pale lake ice
    if (any(['black'])) layer(['black'], own(new THREE.MeshPhysicalMaterial({
      map: own(lakeIce('#14232e', 53)),
      normalMap: own(plain('ice2_normal.jpg', 1)), normalScale: new THREE.Vector2(0.03, 0.03),
      color: '#9fb4c2', roughness: 0.0, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 2.4, metalness: 0.1,
    })), 4)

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
      this.group.add(slab)
    }

    // --- the sea: slate-teal arctic water (patchy colour, irregular waves; one texture spans ~24 m so the repeat
    // doesn't show), with brash ice, small broken floes, drifting on it
    if (tilesOf(map, 'water').length) {
      const SW = (cols + MARGIN * 2) * T, SH = (rows + MARGIN * 2) * T
      const wn = own(waves()), col = own(seaColor())
      wn.repeat.set(SW / 18, SH / 18)
      col.repeat.set(SW / 30, SH / 30)
      const water = new THREE.Mesh(own(new THREE.PlaneGeometry(SW, SH).rotateX(-Math.PI / 2)),
        own(new THREE.MeshPhysicalMaterial({
          map: col, roughness: 0.12, metalness: 0, normalMap: wn, normalScale: new THREE.Vector2(0.45, 0.45),
          envMapIntensity: 1.2, clearcoat: 0.4, clearcoatRoughness: 0.15,
        })))
      water.position.set(W / 2, -0.32, H / 2)
      water.receiveShadow = true
      this.water = water
      this.group.add(water)
      const chips: [number, number, number, number][] = []
      for (let z = -MARGIN; z < rows + MARGIN; z += 0.35) for (let x = -MARGIN; x < cols + MARGIN; x += 0.35) {
        const jx = x + noise2(x * 3.3, z * 3.1, 61) * 0.5, jz = z + noise2(x * 2.9, z * 3.7, 62) * 0.5
        if (surfaceAt(map, jx, jz) !== 'water') continue
        // more of it near the floes and in drifting bands
        const near = distanceToWalkable(map, jx, jz, 3), band = noise2(jx * 0.35, jz * 0.35, 63)
        if (noise2(jx * 7, jz * 7, 64) > 0.25 + 0.5 * band - (near < 1.5 ? 0.3 : 0)) continue
        chips.push([jx * T, jz * T, 0.06 + 0.3 * noise2(jx * 11, jz * 11, 65) ** 2, noise2(jx * 5, jz * 5, 66) * 6.3])
      }
      if (chips.length) {
        const shape = own(new THREE.IcosahedronGeometry(1, 0).scale(1, 0.06, 1)) // a flat, jagged chip
        const chipMat = own(new THREE.MeshStandardMaterial({ color: '#e6f1f6', roughness: 0.55, emissive: '#3f6c80', emissiveIntensity: 0.08 }))
        const im = new THREE.InstancedMesh(shape, chipMat, chips.length)
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), at = new THREE.Vector3()
        chips.forEach(([x, z, r, a], i) => {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)
          sc.set(r * (0.6 + 0.8 * ((i * 0.37) % 1)), 1, r * (0.6 + 0.8 * ((i * 0.61) % 1)))
          im.setMatrixAt(i, m4.compose(at.set(x, -0.3, z), q, sc))
        })
        im.receiveShadow = true
        this.group.add(im)
      }
    }

    // --- boulders: rough rock with a cap of snow
    const rockMat = own(new THREE.MeshStandardMaterial({
      // mid-grey granite with visible grain (AD7 + fix round 1): clearly not snow, never black ink
      map: own(tuned('rock_color.jpg', 'brightness(2.6) contrast(1.15) saturate(0.25)', 1)), normalMap: own(plain('rock_normal.jpg', 1)), normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.85, color: ROCK_COLOR,
      emissive: ROCK_FILL, emissiveIntensity: 1,
    }))
    const capMat = own(snowMat.clone())
    capMat.vertexColors = false
    const chunk = opts.batch ? opts.batch * T : Infinity
    const pieces = boulderPieces(map, rockMat, capMat)

    // --- snowy pine forest, deep in the drifts
    const spots = opts.trees ?? treeSpots(map, MARGIN)
    if (spots.length) {
    const forest = own(new PineForest(spots.map(([x, z, k]) => [x * T, heightAt(map, x, z) - 0.15, z * T, k] as [number, number, number, number]), 3, opts.batch ? chunk : 0))
    this.group.add(forest.group)
    }

    // --- snow scenery: fallen logs, snowmen, rocks of every shape, frozen puddles, a frozen waterfall
    const bark = own(barkTexture())
    bark.repeat.set(3, 1)
    const propMats = {
      snow: capMat, rock: rockMat,
      bark: own(new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 })),
      ice: own(new THREE.MeshPhysicalMaterial({ color: '#7fa6bb', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 })),
    }
    // a big map batches them: each kind is built in PROP_VARIANTS shapes once, and every prop is one of those, placed
    // (this.props stays empty then: nothing to frame)
    const protos = new Map<string, Piece[]>()
    const place = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), at = new THREE.Vector3()
    ;(opts.props ?? [...propSpots(map, MARGIN), ...bankSnowmen(map)]).forEach((pr, k) => {
      const y = Math.max(0, heightAt(map, pr.x, pr.z)) - (pr.kind === 'puddle' ? 0.02 : 0.05)
      if (opts.batch) {
        const key = `${pr.kind}:${k % PROP_VARIANTS}`
        let proto = protos.get(key)
        if (!proto) protos.set(key, (proto = piecesOf(buildProp({ ...pr, x: 0, z: 0, rot: 0, scale: 1 }, (k % PROP_VARIANTS) * 13 + 5, propMats, own))))
        place.compose(at.set(pr.x * T, y, pr.z * T), q.setFromAxisAngle(up, pr.rot), sc.setScalar(pr.scale))
        for (const p of proto) pieces.push({ ...p, matrix: place.clone().multiply(p.matrix) })
        return
      }
      const o = buildProp(pr, k * 13 + 5, propMats, own)
      o.position.set(pr.x * T, y, pr.z * T)
      this.group.add(o)
      this.props.push(o)
    })
    for (const m of batchPieces(pieces, chunk)) { own(m.geometry); this.group.add(m) }

    // --- low drifting fog
    if (opts.fog) {
      const ox = -MARGIN * T / 2, oz = -MARGIN * T / 2
      this.mist = new IceMist(W + MARGIN * T, H + MARGIN * T, opts.fog, own, (x, z) => Math.max(0, heightAt(map, (x + ox) / T, (z + oz) / T)))
      this.mist.group.position.set(-MARGIN * T / 2, 0, -MARGIN * T / 2)
      this.group.add(this.mist.group)
    }

    // --- falling snow
    const N = 2500
    const flakes = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) flakes.set([Math.random() * W * 1.4 - W * 0.2, Math.random() * 30, Math.random() * H * 1.4 - H * 0.2], i * 3)
    const pg = own(new THREE.BufferGeometry())
    pg.setAttribute('position', new THREE.BufferAttribute(flakes, 3))
    this.snow = new THREE.Points(pg, own(new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.85, depthWrite: false })))
    this.group.add(this.snow)
    if (rip) this.setRipples(rip)
    // a big map: the fine grids in chunks, so the parts out of view aren't drawn, and a layer only where it shows
    // (its normals were worked out on the whole grid, so no seams); such a land can't be reshaped (setRipples)
    if (opts.batch) {
      for (const gr of grids) {
        const users = this.group.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).geometry === gr.geo)
        if (!users.length) continue
        for (const ch of gridChunks(gr.geo, gr.gx, gr.gz, opts.batch * gr.perTile)) {
          // the chunk's tiles in map coordinates, a tile wider each side (the masks' soft edges)
          const tx0 = gr.x0 + ch.i0 / gr.perTile - 1, tz0 = gr.z0 + ch.j0 / gr.perTile - 1
          const tx1 = gr.x0 + ch.i1 / gr.perTile + 1, tz1 = gr.z0 + ch.j1 / gr.perTile + 1
          let used = false
          for (const u of users) {
            const m = masks.get(u)
            if (m && !maskAny(m, cols, rows, RES, tx0, tz0, tx1, tz1)) continue
            const part = new THREE.Mesh(ch.geo, u.material)
            part.position.copy(u.position)
            part.renderOrder = u.renderOrder
            part.castShadow = u.castShadow
            part.receiveShadow = u.receiveShadow
            this.group.add(part)
            used = true
          }
          if (used) own(ch.geo)
          else ch.geo.dispose()
        }
        for (const u of users) u.removeFromParent()
        gr.geo.dispose()
      }
      this.shaped = []
    }
  }

  /** Bends the ice into these frozen waves (the Terrain page's sliders call it again; no rebuild). */
  setRipples(rs: Ripple[]) {
    for (const { geo, base, ice } of this.shaped) {
      const p = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) p.setY(i, base[i] + (ice[i] && ice[i] * rippleHeight(rs, p.getX(i), p.getZ(i), T)))
      p.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
    }
  }

  /** Animates the sea and the falling snow (hide the snow for a top-down camera: it would only speckle the view). */
  update(dt: number, now: number, showSnow = true) {
    this.mist?.update(now)
    if (this.water) {
      const m = this.water.material as THREE.MeshPhysicalMaterial
      m.normalMap!.offset.x += dt * 0.004
      m.normalMap!.offset.y += dt * 0.0025
    }
    if (this.snow) {
      const p = this.snow.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * (1.1 + (i % 7) * 0.12)
        if (y < 0) y += 30
        p.setXYZ(i, p.getX(i) + Math.sin(now * 0.0007 + i) * dt * 0.3, y, p.getZ(i))
      }
      p.needsUpdate = true
      this.snow.visible = showSnow
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const d of this.disposables) d.dispose()
    this.disposables = []
  }
}
