// Snow-laden pines for the Terrain page and the ice games: a tapered bark trunk and whorls of drooping needle
// branches, each with a load of snow on top. A few variants are built once; a forest is instanced copies of them
// (one draw call per variant and material), or on a big map one merged mesh per chunk and material (sceneryBatch).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { batchPieces, type Piece } from './sceneryBatch'

/** Seeded random in [0, 1). */
function rand(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216 }
}

/** A branch spray: many needles off a twig, on a transparent card (drawn once). */
function needleTexture(): THREE.Texture {
  const W = 256, H = 128
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  const r = rand(11)
  const twig = (x0: number, y0: number, x1: number, y1: number, width: number, depth: number) => {
    g.strokeStyle = '#3b2a1c'; g.lineWidth = width
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
    const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 1.6)
    for (let i = 0; i < n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t
      const len = (8 + r() * 6) * (1 - t * 0.55) * (depth ? 0.8 : 1)
      for (const side of [-1, 1]) {
        const a = Math.atan2(y1 - y0, x1 - x0) + side * (0.75 + r() * 0.35)
        const shade = 30 + Math.floor(r() * 35)
        g.strokeStyle = `rgb(${shade * 0.45 | 0},${shade + 30},${shade * 0.6 + 12 | 0})`
        g.lineWidth = 1.1
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke()
      }
      if (!depth && i % 9 === 4 && t < 0.8) {
        const a = Math.atan2(y1 - y0, x1 - x0) + (r() < 0.5 ? -1 : 1) * 0.6
        const L = (W - x) * 0.45
        twig(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 1.2, 1)
      }
    }
  }
  twig(4, H / 2, W - 6, H / 2 + 4, 2.4, 0)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Clumps of snow lying on a branch (white, soft-edged, ragged). */
function snowTexture(): THREE.Texture {
  const W = 256, H = 128
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  const r = rand(23)
  for (let i = 0; i < 90; i++) {
    const x = 10 + r() * (W - 40) * (0.4 + 0.6 * r()), y = H / 2 + (r() - 0.5) * 50 * (1 - x / W)
    const rad = (6 + r() * 14) * (1 - (x / W) * 0.6)
    const grad = g.createRadialGradient(x, y, 0, x, y, rad)
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.7, 'rgba(245,250,255,0.95)'); grad.addColorStop(1, 'rgba(235,242,250,0)')
    g.fillStyle = grad
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill()
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function barkTexture(): THREE.Texture {
  const cv = document.createElement('canvas')
  cv.width = 64; cv.height = 256
  const g = cv.getContext('2d')!
  const r = rand(5)
  g.fillStyle = '#4a3526'; g.fillRect(0, 0, 64, 256)
  for (let i = 0; i < 120; i++) {
    const x = r() * 64, w = 1 + r() * 4, c = 40 + r() * 50
    g.fillStyle = `rgb(${c * 1.05 | 0},${c * 0.75 | 0},${c * 0.55 | 0})`
    g.fillRect(x, r() * 256, w, 20 + r() * 90)
  }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

type Parts = { trunk: THREE.BufferGeometry; needles: THREE.BufferGeometry; snow: THREE.BufferGeometry }

/** One pine, ~`height` m tall, as three geometries (trunk, needle cards, snow cards). */
export function buildPine(seed: number, height: number): Parts {
  const r = rand(seed)
  // the trunk tapers to a point inside the top whorls (owner feedback: bare trunk tops stuck out above the crowns)
  const trunk = new THREE.CylinderGeometry(height * 0.002, height * 0.035, height * 0.86, 7, 1, true).translate(0, height * 0.43, 0)
  trunk.scale(1, 1, 1)
  const needles: THREE.BufferGeometry[] = [], snow: THREE.BufferGeometry[] = []
  const whorls = 13 + Math.floor(r() * 4)
  const base = height * 0.14
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1) // 0 at the bottom whorl, 1 at the top
    const y = base + (height * 0.97 - base) * Math.pow(t, 0.92)
    const reach = height * 0.3 * Math.pow(1 - t, 0.95) + height * 0.05
    const count = Math.max(4, Math.round(9 - t * 4))
    const turn = r() * Math.PI * 2
    for (let b = 0; b < count; b++) {
      const a = turn + (b / count) * Math.PI * 2 + (r() - 0.5) * 0.4
      const len = reach * (0.85 + r() * 0.3)
      const droop = 0.18 + 0.25 * (1 - t) + r() * 0.1
      const card = (lift: number) => {
        const g = new THREE.PlaneGeometry(len, len * 0.5)
        g.translate(len / 2, 0, 0)
        g.rotateX(-Math.PI / 2 + 0.15) // lie flat, tipped up a little at the sides
        g.rotateZ(-droop)
        g.translate(0, lift, 0)
        g.rotateY(a)
        g.translate(0, y, 0)
        return g
      }
      needles.push(card(0))
      // snow lies thicker on the lower, longer branches, less near the windy top
      if (r() < 0.85 - t * 0.35) snow.push(card(len * 0.03 + 0.02))
    }
  }
  const out = { trunk, needles: mergeGeometries(needles)!, snow: mergeGeometries(snow)! }
  needles.forEach((g) => g.dispose()); snow.forEach((g) => g.dispose())
  return out
}

export class PineForest {
  readonly group = new THREE.Group()
  private owned: { dispose(): void }[] = []

  /**
   * spots: [x, y, z, scale] in metres; one of `variants` pine shapes is chosen per tree. chunk > 0 (metres): merged
   * per chunk of the map, so pines out of view are skipped (instanced copies are all drawn every frame).
   */
  constructor(spots: [number, number, number, number][], variants = 3, chunk = 0) {
    const needleMat = new THREE.MeshStandardMaterial({ map: needleTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: '#c9d8cc' })
    const snowMat = new THREE.MeshStandardMaterial({ map: snowTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85 })
    const barkMat = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 })
    this.owned.push(needleMat, snowMat, barkMat, needleMat.map!, snowMat.map!, barkMat.map!)
    const shapes = Array.from({ length: variants }, (_, i) => buildPine(101 + i * 17, 7 + i * 1.4))
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
    if (chunk > 0) {
      const pieces: Piece[] = []
      spots.forEach(([x, y, z, k], i) => {
        const parts = shapes[i % variants]
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (x * 7.3 + z * 3.1) % (Math.PI * 2))
        const matrix = new THREE.Matrix4().compose(p.set(x, y, z), q, s.setScalar(k))
        for (const [geo, mat] of [[parts.trunk, barkMat], [parts.needles, needleMat], [parts.snow, snowMat]] as const)
          pieces.push({ geo, mat, matrix, cast: true, receive: mat !== barkMat })
      })
      for (const mesh of batchPieces(pieces, chunk)) { this.group.add(mesh); this.owned.push(mesh.geometry) }
      for (const parts of shapes) this.owned.push(parts.trunk, parts.needles, parts.snow)
      return
    }
    shapes.forEach((parts, v) => {
      const mine = spots.filter((_, k) => k % variants === v)
      if (!mine.length) return
      for (const [geo, mat] of [[parts.trunk, barkMat], [parts.needles, needleMat], [parts.snow, snowMat]] as const) {
        const inst = new THREE.InstancedMesh(geo, mat, mine.length)
        mine.forEach(([x, y, z, k], i) => {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (x * 7.3 + z * 3.1) % (Math.PI * 2))
          m.compose(p.set(x, y, z), q, s.setScalar(k))
          inst.setMatrixAt(i, m)
        })
        inst.castShadow = true
        inst.receiveShadow = mat !== barkMat
        this.group.add(inst)
        this.owned.push(geo)
      }
    })
  }

  dispose() {
    this.group.removeFromParent()
    this.owned.forEach((o) => o.dispose())
  }
}
