/**
 * Of Fire and Fang scenery kit (art brief section 13; cto FS1-FS3, FM4-FM5).
 *
 * The map lists scenery rows [kind, x, y, variant, yaw_deg, scale] (map metres; fang_scenery.item on the server); the
 * kinds' sizes and rules come from fangSceneryKinds.json (written by scripts/fang-map-export.py from
 * arcade-backend/arcade/games/fang_scenery.py). The client never scatters: it draws exactly the map's rows.
 *
 * Every prop is built here from the kit's CC0 textures (no cartoon kit pieces, nothing downloaded for this step): bark (Jolcham
 * Oak Bark 01), weathered planks, mossy rock, the crypt's stone brick, and one 1024 x 512 card atlas
 * (scenery_cards.png: the bush leaf card, the fern frond, grass blades cut from the Leafy Grass photo).
 *
 * Draw calls (FS1): one merged mesh per material, not one per kind: bark, planks, rock, crypt, cards, plus one hidden
 * caster mesh for the tall props that cast shade = 6 at most, whatever the number of kinds. Static scenery never
 * moves, so merging costs nothing per frame. Shadows (FS3, FM5): the visible props cast nothing; a boulder or wall
 * stub taller than its kind's `shade_over` casts from a hidden ellipsoid / box (sceneryCaster), the same shape the
 * server's shade bake uses (fang_scenery.shade_caster).
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PROP_MIN_M, ROCK_MIN_M, PropCut, cutAttribute, cutawayMaterial, cylOfBox } from './fangCutaway'
import kindsData from '../games/fangSceneryKinds.json'
import { foliageMaterial, triplanarMaterial, type TexCache } from './fangMaterials'
import { fernClump, rand, rockGeometry, roughBox } from './fangLand'
import { berryBush } from './fangBuildings'
import { toScene } from '../games/fangLogic'

export type SceneryRow = [string, number, number, number, number, number]
export type SceneryKind = {
  variants: string[]; shape: 'circle' | 'box'; r?: number[]; half?: [number, number][]; h: number[]
  walk: boolean; sight_over: number | null; shade_over: number | null; tris: number
}
export const SCENERY_KINDS = (kindsData as any).kinds as Record<string, SceneryKind>
/** The scenery that is rock: cut over your own unit at any height (art 17 step B). */
export const ROCK_KINDS = new Set(['boulder', 'rocks_small', 'outcrop'])
export type SceneryMat = 'bark' | 'planks' | 'rock' | 'crypt' | 'cards'
export const SCENERY_MATS: SceneryMat[] = ['bark', 'planks', 'rock', 'crypt', 'cards']
/** Props that lie along the ground follow the slope fully; upright ones lean at most this toward it (brief 13.3). */
export const MAX_TILT_DEG = 6
const FLAT: Record<string, boolean> = { log: true, outcrop: true, litter: true, rocks_small: true }
/** Base sunk 3-8 cm (brief 13.3), never more than a third of the prop's height. */
export const SINK = [0.03, 0.08] as const
/** Geometry seeds per variant: neighbours of the same kind and variant rarely share a shape (brief 13.6 item 4). */
export const SHAPES_PER_VARIANT = 3

// atlas regions in uv (three flips y: v = 1 is the image's top row)
const ATLAS = { bush: [0, 0, 0.5, 1], fern: [0.5, 0.75, 1, 1], grass: [0.5, 0, 1, 0.75] } as const

const C = (hex: string) => new THREE.Color(hex)
const TINT = {
  bark: C('#b8ab98'), endGrain: C('#d9c39a'), planks: C('#a39a8a'), iron: C('#3a3836'), rock: C('#c9c4b8'),
  crypt: C('#c4beb2'), grass: [C('#f0e8b8'), C('#fff0bc'), C('#d0d4a4')], bush: C('#c4c8bc'), bushLow: C('#b6b49c'), fern: C('#d0c4a0'),
}

/** A geometry's per-vertex colour: `tint`, darkened toward its base (contact shade: the props cast no shadow). */
function paint(g: THREE.BufferGeometry, tint: THREE.Color, aoH = 0.18, ao = 0.55): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute
  const c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = ao + (1 - ao) * Math.min(1, Math.max(0, p.getY(i) / aoH))
    c.set([tint.r * k, tint.g * k, tint.b * k], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return g
}
/** Solids keep position, normal, color (the triplanar materials need no uv); cards keep uv too. */
function solid(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g : g
  for (const a of Object.keys(out.attributes)) if (!['position', 'normal', 'color'].includes(a)) out.deleteAttribute(a)
  if (!out.attributes.normal) out.computeVertexNormals()
  out = out.index ? out.toNonIndexed() : out
  return out
}
function card(g: THREE.BufferGeometry, region: readonly [number, number, number, number]): THREE.BufferGeometry {
  const uv = g.attributes.uv as THREE.BufferAttribute
  const [u0, v0, u1, v1] = region
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0))
  for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a)
  return g.index ? g.toNonIndexed() : g
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)))!
  list.forEach((x) => x.dispose())
  return g
}

/** A rough wooden cylinder along +z (length L, radius r), its end faces lighter (cut wood). */
function trunk(L: number, r: number, seed: number, radial = 8, segs = 3, bend = 0.05): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r * 0.92, r, L, radial, segs, false).rotateX(Math.PI / 2)
  const p = g.attributes.position as THREE.BufferAttribute, rr = rand(seed)
  const wob = Array.from({ length: radial + 1 }, () => 1 + (rr() - 0.5) * 0.16)
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), t = z / L
    const a = Math.atan2(p.getY(i), p.getX(i)), k = Math.round(((a + Math.PI) / (2 * Math.PI)) * radial) % (radial + 1)
    p.setX(i, p.getX(i) * wob[k] + bend * L * (0.25 - t * t))
    p.setY(i, p.getY(i) * wob[k])
  }
  g.computeVertexNormals()
  return g
}
function endGrain(g: THREE.BufferGeometry, axis: 'y' | 'z', at: number[], tol = 0.015) {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, c = g.attributes.color as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const v = axis === 'y' ? p.getY(i) : p.getZ(i), nn = Math.abs(axis === 'y' ? n.getY(i) : n.getZ(i))
    if (nn > 0.9 && at.some((a) => Math.abs(v - a) < tol)) c.setXYZ(i, TINT.endGrain.r, TINT.endGrain.g, TINT.endGrain.b)
  }
}
const stand = (g: THREE.BufferGeometry, r: number) => g.translate(0, r * 0.82, 0) // a log rests sunk a little

/** One prop (kind, variant, shape seed) in its own frame: foot at the origin, length along +z. */
export function sceneryParts(kind: string, v: number, seed = 1): Partial<Record<SceneryMat, THREE.BufferGeometry>> {
  const r = rand(seed * 977 + v * 31 + kind.length)
  const K = SCENERY_KINDS[kind]
  const H = K.h[v]
  switch (kind) {
    case 'stump': {
      const rad = K.r![v] * 0.92
      const g = new THREE.CylinderGeometry(rad * 0.84, rad, H, 9, 3, false).translate(0, H / 2, 0)
      const p = g.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i))
        const flare = 1 + 0.45 * Math.max(0, 1 - y / (H * 0.35)) * (0.6 + 0.4 * Math.sin(a * 5 + seed)) // root flare
        p.setX(i, p.getX(i) * flare); p.setZ(i, p.getZ(i) * flare)
        if (v === 1 && y > H - 0.01) { // broken: a jagged top, splinters up one side
          const j = 0.5 + 0.5 * Math.sin(a * 3 + seed * 1.7) + (r() - 0.5) * 0.4
          p.setY(i, y - H * 0.35 + H * 0.5 * Math.max(0, j))
        }
      }
      g.computeVertexNormals()
      paint(g, TINT.bark, 0.12)
      if (v === 0) endGrain(g, 'y', [H])
      return { bark: solid(g) }
    }
    case 'log': {
      const L = v === 0 ? 3 : 5, rad = K.h[v] / 2 / 0.82 * 0.82
      const g = stand(trunk(L, K.h[v] / 2, seed, 8, v === 0 ? 3 : 5), K.h[v] / 2)
      paint(g, TINT.bark, 0.1, 0.7)
      endGrain(g, 'z', [L / 2, -L / 2], 0.02)
      const parts = [g]
      for (let b = 0; b < 2; b++) { // two broken branch stubs
        const s = new THREE.ConeGeometry(0.06, 0.45, 5, 1).rotateZ(-Math.PI / 2 + (r() - 0.5) * 0.6).rotateY(r() * Math.PI)
        parts.push(paint(s.translate(0, rad + 0.05, (r() - 0.5) * L * 0.7), TINT.bark, 0.1, 1))
      }
      return { bark: solid(merge(parts.map(solid))) }
    }
    case 'rocks_small': {
      const list: THREE.BufferGeometry[] = []
      const n = 3 + Math.floor(r() * 2)
      for (let i = 0; i < n; i++) {
        const s = i === 0 ? 0.3 : 0.12 + r() * 0.14, a = r() * Math.PI * 2, d = i === 0 ? 0 : 0.25 + r() * 0.3
        list.push(paint(rockGeometry(seed * 13 + i, i === 0 ? 1 : 0, 0.3).scale(s, s * 0.8, s * (0.8 + r() * 0.4)).translate(Math.cos(a) * d, s * 0.45, Math.sin(a) * d), TINT.rock, 0.1, 0.7))
      }
      return { rock: merge(list.map(solid)) }
    }
    case 'boulder': {
      const rad = K.r![v]
      if (v === 0) return { rock: facetRock(seed * 7 + 3, 2, rad, H, rad * 0.88) }
      // split: two halves of one stone, the crack between them
      const a = facetRock(seed * 7 + 5, 1, rad * 0.6, H, rad * 0.85).translate(-rad * 0.4, 0, 0)
      const b = facetRock(seed * 7 + 6, 1, rad * 0.52, H * 0.78, rad * 0.78).translate(rad * 0.47, 0, 0.05)
      return { rock: merge([a, b]) }
    }
    case 'outcrop': {
      const [hl, hw] = K.half![v]
      const g = new THREE.PlaneGeometry(hw * 2, hl * 2, 8, 10).rotateX(-Math.PI / 2)
      const p = g.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / hw, z = p.getZ(i) / hl, e = Math.hypot(x, z)
        const edge = Math.max(0, 1 - e ** 3) // proud in the middle, under the ground at the rim: no hard seam
        const step = 0.5 + 0.5 * Math.sin(x * 4 + seed) * Math.cos(z * 3)
        p.setY(i, -0.12 + (H + 0.12) * edge * (0.7 + 0.3 * step))
        p.setX(i, p.getX(i) * (0.85 + 0.15 * Math.sin(z * 5 + seed)))
      }
      g.computeVertexNormals()
      return { rock: solid(paint(g, TINT.rock, 0.05, 0.85)) }
    }
    case 'fence': {
      const parts: THREE.BufferGeometry[] = []
      const posts = [-1.95, 0, 1.95]
      posts.forEach((z, i) => {
        const lean = v === 1 && i === 2 ? 0.35 : (r() - 0.5) * 0.06
        const post = new THREE.CylinderGeometry(0.07, 0.08, H + 0.1, 6, 1).translate(0, (H + 0.1) / 2 - 0.05, 0).rotateX(lean).translate(0, 0, z)
        parts.push(paint(post, TINT.planks, 0.15))
      })
      for (const [k, y] of [[0, 0.45], [1, 0.92]] as const) {
        const broken = v === 1 && k === 1
        const rail = trunk(broken ? 2.2 : 4.1, 0.055, seed + k * 5, 5, 2, 0.02)
        if (broken) rail.rotateX(0.42).translate(0.08, 0.5, 0.85) // the top rail dropped, one end on the ground
        else rail.translate(0.06 * (k ? -1 : 1), y, 0)
        parts.push(paint(rail, TINT.planks, 0.1, 1))
      }
      return { planks: merge(parts.map(solid)) }
    }
    case 'cart': {
      const parts: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = []
      const bedY = 0.82, L = 1.9, W = 1.2
      parts.push(new THREE.BoxGeometry(W, 0.08, L).translate(0, bedY, 0))
      for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.06, 0.28, L).translate(s * (W / 2 - 0.03), bedY + 0.16, 0))
      parts.push(new THREE.BoxGeometry(W, 0.28, 0.06).translate(0, bedY + 0.16, -L / 2 + 0.03))
      for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.07, 0.07, 1.5).rotateX(-0.62).translate(s * 0.38, bedY - 0.45, L / 2 + 0.45)) // shafts down to the ground
      parts.push(new THREE.CylinderGeometry(0.05, 0.05, W + 0.3, 6, 1).rotateZ(Math.PI / 2).translate(0, 0.45, 0)) // axle
      for (const s of [-1, 1]) {
        const off = v === 1 && s === 1
        const wheel = new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12, 1).rotateZ(Math.PI / 2)
        const rim = new THREE.TorusGeometry(0.45, 0.025, 4, 12).rotateY(Math.PI / 2)
        if (off) { wheel.rotateZ(Math.PI / 2).translate(s * 0.85, 0.04, 0.55); rim.rotateZ(Math.PI / 2).translate(s * 0.85, 0.06, 0.55) } // lying in the grass
        else { wheel.translate(s * (W / 2 + 0.1), 0.45, 0); rim.translate(s * (W / 2 + 0.14), 0.45, 0) }
        parts.push(wheel); iron.push(rim)
      }
      let g = merge([...parts.map((x) => solid(paint(x, TINT.planks, 0.3, 0.75))), ...iron.map((x) => solid(paint(x, TINT.iron, 0.1, 1)))])
      if (v === 1) g = g.rotateZ(0.2).translate(0, -0.12, 0) // down on its broken side
      return { planks: g }
    }
    case 'woodpile': {
      const parts: THREE.BufferGeometry[] = []
      if (v === 0) {
        const rows = [4, 3, 2], lr = 0.13
        rows.forEach((n, row) => {
          for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * lr * 2.05, y = lr + row * lr * 1.75
            const g = trunk(1.5 + (r() - 0.5) * 0.25, lr * (0.9 + r() * 0.2), seed + row * 7 + i, 6, 1, 0).translate(x, y, (r() - 0.5) * 0.15)
            paint(g, TINT.bark, 0.1, 0.8); endGrain(g, 'z', [], 0)
            parts.push(g)
          }
        })
        for (const s of [-1, 1]) parts.push(paint(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 5, 1).translate(s * 0.62, 0.47, 0), TINT.bark, 0.1))
      } else {
        for (let i = 0; i < 5; i++) { // sharpened stakes leaning on a ground beam
          const len = 1.25 + r() * 0.15
          const shaft = new THREE.CylinderGeometry(0.06, 0.07, len, 6, 1).translate(0, len / 2, 0)
          const tip = new THREE.ConeGeometry(0.06, 0.22, 6, 1).translate(0, len + 0.11, 0)
          const g = merge([shaft, tip]).rotateZ(-0.42 - r() * 0.08).translate(-0.12, 0, (i - 2) * 0.42 - 0.05)
          parts.push(paint(g, TINT.bark, 0.1))
        }
        parts.push(paint(trunk(2.0, 0.09, seed + 3, 6, 1, 0).translate(0, 0.08, 0), TINT.bark, 0.1, 0.8))
      }
      return { bark: merge(parts.map(solid)) }
    }
    case 'ruin_low': {
      const [hl, hw] = K.half![v]
      const parts: THREE.BufferGeometry[] = []
      if (v === 0) {
        parts.push(roughBox(hw * 2, H, hl * 2 * 0.9, seed * 3 + 1, 0.06, H * 0.45).translate(0, H / 2 - 0.08, 0))
        for (let i = 0; i < 3; i++) { // tumbled blocks beside the course
          const s = 0.22 + r() * 0.12
          parts.push(new THREE.BoxGeometry(s * 1.6, s, s).rotateY(r() * 3).rotateZ((r() - 0.5) * 0.5).translate((i % 2 ? -1 : 1) * (hw + 0.08), s / 2 - 0.04, (r() - 0.5) * hl * 1.6))
        }
      } else {
        parts.push(roughBox(hw * 2, H, hl * 2, seed * 3 + 2, 0.06, H * 0.38).translate(0, H / 2 - 0.08, 0))
        for (let i = 0; i < 2; i++) {
          const s = 0.25 + r() * 0.1
          parts.push(new THREE.BoxGeometry(s * 1.5, s, s).rotateY(r() * 3).translate((r() - 0.5) * 1.2, s / 2 - 0.04, hl + 0.35 + r() * 0.3))
        }
      }
      return { crypt: merge(parts.map((g) => solid(paint(g, TINT.crypt, 0.25, 0.65)))) }
    }
    case 'bush': {
      const ring = berryBush(seed * 5 + 2).leaves // the berry bush's leaf cards, no berries
      // its cards sit on a ring: from the game camera the middle showed through (a wreath), so a crown of leaf cards
      // lies over the top, tipped out a little, normals up like the ring's upper cards
      const crown: THREE.BufferGeometry[] = []
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + r(), d = i ? 0.3 : 0, s = 0.75 + r() * 0.2
        const c = new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2 + Math.cos(a) * 0.35).rotateZ(Math.sin(a) * 0.35).rotateY(r() * Math.PI)
        const n = c.attributes.normal as THREE.BufferAttribute
        for (let k = 0; k < n.count; k++) n.setXYZ(k, Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3)
        crown.push(c.translate(Math.cos(a) * d, 0.98 - d * 0.35, Math.sin(a) * d))
      }
      const g = mergeGeometries([ring, ...crown])!
      ring.dispose(); crown.forEach((c) => c.dispose())
      g.scale(K.r![v] / 0.85, H / 1.25, K.r![v] / 0.85)
      if (!g.attributes.uv) throw new Error('bush cards need uv')
      paint(g, v === 0 ? TINT.bush : TINT.bushLow, H * 0.5, 0.6)
      return { cards: card(g, ATLAS.bush) }
    }
    case 'fern': {
      const g = fernClump(seed * 11 + 1)
      g.computeBoundingBox()
      g.scale(0.62, H / g.boundingBox!.max.y, 0.62) // 9 fronds, as tall as the row says (brief 0.5-0.9 m)
      paint(g, TINT.fern, 0.25, 0.6)
      return { cards: card(g, ATLAS.fern) }
    }
    case 'grass': {
      const cards: THREE.BufferGeometry[] = []
      const n = 7, w = K.r![v] * 2.4, h = H
      for (let i = 0; i < n; i++) {
        const g = new THREE.PlaneGeometry(w * (0.8 + r() * 0.3), h * (0.85 + r() * 0.3), 1, 2).translate(0, h / 2, 0)
        const p = g.attributes.position as THREE.BufferAttribute
        for (let k = 0; k < p.count; k++) { const t = p.getY(k) / h; p.setZ(k, 0.12 * t * t) } // blades arch outward
        g.rotateY((i / n) * Math.PI + r() * 0.4).translate((r() - 0.5) * 0.22, 0, (r() - 0.5) * 0.22)
        const nn = g.attributes.normal as THREE.BufferAttribute
        for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0) // lit like the ground under it
        cards.push(g)
      }
      const g = mergeGeometries(cards)!
      cards.forEach((x) => x.dispose())
      paint(g, TINT.grass[v], h * 0.6, 0.72)
      return { cards: card(g, ATLAS.grass) }
    }
    case 'litter': {
      const parts: THREE.BufferGeometry[] = []
      for (let i = 0; i < 4; i++) {
        const t = new THREE.CylinderGeometry(0.012, 0.02, 0.5 + r() * 0.4, 4, 1, true).rotateZ(Math.PI / 2 + (r() - 0.5) * 0.1).rotateY(r() * Math.PI).translate((r() - 0.5) * 0.6, 0.03, (r() - 0.5) * 0.6)
        parts.push(paint(t, TINT.bark, 0.1, 0.85))
      }
      return { bark: merge(parts.map(solid)) }
    }
  }
  throw new Error(`no scenery kind ${kind}`)
}

const MOSS = C('#8f9a62')
/** A broken boulder (review round 1: no smooth potatoes): an icosphere, lumped, then sheared by seeded planes into
 *  flat broken faces, its base cut flat (it sits sunk, sceneryMatrix), flat-shaded so each facet catches the light
 *  its own way; faces turned up carry moss (vertex tint here, the rock material's moss texture on top). Foot at y 0,
 *  top at `h`, half-widths `rx` / `rz`. */
export function facetRock(seed: number, detail: number, rx: number, h: number, rz: number): THREE.BufferGeometry {
  const r = rand(seed)
  const g = new THREE.IcosahedronGeometry(1, detail)
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  const lump = Array.from({ length: 4 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).normalize(), 0.08 + r() * 0.1] as const)
  const cuts = Array.from({ length: 7 }, (_, i) => {
    const n = i === 0 ? new THREE.Vector3((r() - 0.5) * 0.4, 1, (r() - 0.5) * 0.4) : new THREE.Vector3(r() - 0.5, (r() - 0.25) * 0.9, r() - 0.5)
    return [n.normalize(), i === 0 ? 0.62 + r() * 0.12 : 0.66 + r() * 0.2] as const
  })
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    let k = 1
    for (const [d, a] of lump) k += a * Math.max(0, v.dot(d))
    v.multiplyScalar(k)
    for (const [n, d] of cuts) { const o = v.dot(n) - d; if (o > 0) v.addScaledVector(n, -o) } // a broken face
    v.y = Math.max(v.y, -0.35) // the flat base
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeBoundingBox()
  const bb = g.boundingBox!
  g.translate(0, -bb.min.y, 0).scale(rx / Math.max(-bb.min.x, bb.max.x), h / (bb.max.y - bb.min.y), rz / Math.max(-bb.min.z, bb.max.z))
  const out = g.toNonIndexed()
  g.dispose()
  out.deleteAttribute('uv')
  out.computeVertexNormals() // non-indexed: one normal a face, the facets read
  paint(out, TINT.rock, h * 0.25, 0.6)
  const n = out.attributes.normal as THREE.BufferAttribute, c = out.attributes.color as THREE.BufferAttribute
  for (let i = 0; i < n.count; i++) {
    const m = THREE.MathUtils.smoothstep(n.getY(i), 0.5, 0.85) * 0.8
    c.setXYZ(i, c.getX(i) + (MOSS.r - c.getX(i)) * m, c.getY(i) + (MOSS.g - c.getY(i)) * m, c.getZ(i) + (MOSS.b - c.getZ(i)) * m)
  }
  return out
}

export const trisOf = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3
export function sceneryTris(kind: string, v: number, seed = 1): number {
  const p = sceneryParts(kind, v, seed)
  const n = Object.values(p).reduce((s, g) => s + trisOf(g!), 0)
  Object.values(p).forEach((g) => g!.dispose())
  return n
}

export const height = (row: SceneryRow) => SCENERY_KINDS[row[0]].h[row[3]] * row[5]
export const castsShade = (row: SceneryRow) => { const o = SCENERY_KINDS[row[0]].shade_over; return o !== null && height(row) > o }

/** A row's place: scene matrix (seeded sink, slope tilt, yaw, scale). `ground(x, y)` is the map's height. */
export function sceneryMatrix(row: SceneryRow, ground: (x: number, y: number) => number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const [kind, x, y, v, yaw, s] = row
  const K = SCENERY_KINDS[kind]
  const e = 0.6 * s
  const dhx = (ground(x + e, y) - ground(x - e, y)) / (2 * e), dhy = (ground(x, y + e) - ground(x, y - e)) / (2 * e)
  const n = new THREE.Vector3(-dhx, 1, dhy).normalize() // scene: x = map x, z = -map y
  const up = new THREE.Vector3(0, 1, 0)
  const full = new THREE.Quaternion().setFromUnitVectors(up, n)
  const ang = up.angleTo(n), cap = (MAX_TILT_DEG * Math.PI) / 180
  const tilt = FLAT[kind] || ang <= cap ? full : new THREE.Quaternion().slerp(full, cap / ang)
  // yaw: the prop's +z (its length) points along the map bearing `yaw` (cw from north): scene dir (sin a, 0, -cos a)
  const a = (yaw * Math.PI) / 180
  const q = tilt.multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI - a))
  // sit on the slope: the base goes to the lowest ground under the footprint (no gap shows) less a seeded sink,
  // never deeper than a third of its height below the centre's ground
  const half = K.shape === 'box' ? K.half![v] : [K.r![v], K.r![v]]
  const hl = half[0] * s, hw = half[1] * s
  const ca = Math.cos(a), sa = Math.sin(a)
  let low = ground(x, y)
  const tiltedFully = FLAT[kind] || ang <= cap
  if (!tiltedFully) {
    for (const [u, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const px = x + u * hl * sa + w * hw * ca, py = y + u * hl * ca - w * hw * sa
      low = Math.min(low, ground(px, py))
    }
  }
  const h = K.h[v] * s
  const sink = SINK[0] + (SINK[1] - SINK[0]) * fract(x * 12.9898 + y * 78.233)
  const base = Math.max(low - sink, ground(x, y) - h / 3)
  const [sx, sz] = toScene(x, y)
  return out.compose(new THREE.Vector3(sx, base, sz), q, new THREE.Vector3(s, s, s))
}
const fract = (v: number) => { const f = Math.sin(v) * 43758.5453; return f - Math.floor(f) }

/** The hidden shade caster of a tall boulder (ellipsoid) or wall stub (box), in the map plane + height: the same
 *  numbers as fang_scenery.shade_caster on the server. [shape, cx, cy, base, rx, ry, h, yaw_rad] */
export function sceneryCaster(row: SceneryRow, ground: (x: number, y: number) => number): ['ellipsoid' | 'box', number, number, number, number, number, number, number] | null {
  if (!castsShade(row)) return null
  const [kind, x, y, v, yaw, s] = row
  const K = SCENERY_KINDS[kind], h = K.h[v] * s
  if (K.shape === 'circle') return ['ellipsoid', x, y, ground(x, y), K.r![v] * s * 0.92, K.r![v] * s * 0.85, h, (yaw * Math.PI) / 180]
  return ['box', x, y, ground(x, y), K.half![v][1] * s, K.half![v][0] * s, h, (yaw * Math.PI) / 180]
}

export function sceneryMaterials(tex: TexCache): Record<SceneryMat, THREE.Material> {
  const m = sceneryMaterialsRaw(tex)
  for (const k of SCENERY_MATS) cutawayMaterial(m[k])
  return m
}
function sceneryMaterialsRaw(tex: TexCache): Record<SceneryMat, THREE.Material> {
  const tri = (diff: string, nor: string, m: number, key: string, o: { topMoss?: number; roughness?: number } = {}) => {
    const mat = triplanarMaterial(tex, diff, nor, m, { key, ...o })
    mat.vertexColors = true
    return mat
  }
  const cards = foliageMaterial(tex, 'scenery_cards.png')
  cards.vertexColors = true
  // every drawn kit material can fade where a tall prop stands between the camera and your hero (art 13.10)
  return {
    bark: tri('oak_bark_diff.jpg', 'oak_bark_nor.jpg', 1.1, 'scn-bark', { roughness: 0.92 }),
    planks: tri('planks_diff.jpg', 'planks_nor.jpg', 1.4, 'scn-planks', { roughness: 0.9 }),
    rock: tri('rock_diff.jpg', 'rock_nor.jpg', 2.4, 'scn-rock', { topMoss: 0.85 }),
    crypt: tri('crypt_diff.jpg', 'crypt_nor.jpg', 2.0, 'scn-crypt'),
    cards,
  }
}

/** The map's scenery as at most 6 meshes (FS1): one merged mesh per material, plus the hidden casters. */
export function buildScenery(rows: SceneryRow[], ground: (x: number, y: number) => number, mats: Record<SceneryMat, THREE.Material>, casterMat: THREE.Material, cut?: PropCut): { group: THREE.Group; tris: number; meshes: THREE.Mesh[] } {
  const group = new THREE.Group()
  group.name = 'scenery'
  const cache = new Map<string, Partial<Record<SceneryMat, THREE.BufferGeometry>>>()
  const per: Record<SceneryMat, THREE.BufferGeometry[]> = { bark: [], planks: [], rock: [], crypt: [], cards: [] }
  // the tall rows' vertex spans per material, so `cut` fades each one whole (art 13.10)
  const tall: { box: THREE.Box3; spans: [SceneryMat, number, number][]; min: number }[] = []
  const at: Record<SceneryMat, number> = { bark: 0, planks: 0, rock: 0, crypt: 0, cards: 0 }
  const casters: THREE.BufferGeometry[] = []
  const m = new THREE.Matrix4()
  rows.forEach((row, i) => {
    const [kind, x, y, v] = row
    if (!SCENERY_KINDS[kind]) return
    const slot = Math.floor(fract(x * 3.17 + y * 7.31 + i * 0.013) * SHAPES_PER_VARIANT)
    const key = `${kind}/${v}/${slot}`
    let parts = cache.get(key)
    if (!parts) { parts = sceneryParts(kind, v, slot + 1); cache.set(key, parts) }
    sceneryMatrix(row, ground, m)
    const min = ROCK_KINDS.has(kind) ? ROCK_MIN_M : PROP_MIN_M // rocks at any height (art 17 step B)
    const t = cut && height(row) > min ? { box: new THREE.Box3(), spans: [] as [SceneryMat, number, number][], min } : null
    for (const mat of SCENERY_MATS) {
      const g = parts[mat]
      if (!g) continue
      const c = g.clone().applyMatrix4(m), n = c.attributes.position.count
      per[mat].push(c)
      if (t) { c.computeBoundingBox(); t.box.union(c.boundingBox!); t.spans.push([mat, at[mat], n]) }
      at[mat] += n
    }
    if (t) tall.push(t)
    const c = sceneryCaster(row, ground)
    if (c) {
      const [shape, cx, cy, base, rx, ry, h, a] = c
      const [sx, sz] = toScene(cx, cy)
      const g = shape === 'ellipsoid'
        ? new THREE.SphereGeometry(1, 12, 8).scale(rx, h / 2, ry).translate(0, h / 2, 0)
        : new THREE.BoxGeometry(rx * 2, h, ry * 2).translate(0, h / 2, 0)
      casters.push(g.rotateY(Math.PI - a).translate(sx, base, sz).toNonIndexed())
    }
  })
  cache.forEach((p) => Object.values(p).forEach((g) => g!.dispose()))
  const meshes: THREE.Mesh[] = []
  let tris = 0
  for (const mat of SCENERY_MATS) {
    if (!per[mat].length) continue
    const g = mergeGeometries(per[mat])!
    per[mat].forEach((x) => x.dispose())
    g.computeBoundingSphere()
    if (cut) cutAttribute(g)
    const mesh = new THREE.Mesh(g, mats[mat])
    mesh.name = 'scenery-' + mat
    mesh.castShadow = false // FS3 / FM5: drawn props cast nothing; tall ones cast from the hidden casters below
    mesh.receiveShadow = true
    tris += trisOf(g)
    meshes.push(mesh); group.add(mesh)
  }
  if (cut) {
    const byMat = new Map(meshes.map((x) => [x.name.slice('scenery-'.length) as SceneryMat, x.geometry.getAttribute('aCut') as THREE.BufferAttribute]))
    for (const t of tall) {
      cut.add(cylOfBox(t.box), t.spans.map(([mat, start, count]) => ({ a: byMat.get(mat)!, start, count })), t.min)
    }
  }
  if (casters.length) {
    for (const g of casters) { g.deleteAttribute('uv'); g.deleteAttribute('normal') }
    const mesh = new THREE.Mesh(mergeGeometries(casters)!, casterMat)
    casters.forEach((g) => g.dispose())
    mesh.name = 'scenery-caster'
    mesh.castShadow = true; mesh.receiveShadow = false
    meshes.push(mesh); group.add(mesh)
  }
  return { group, tris, meshes }
}
