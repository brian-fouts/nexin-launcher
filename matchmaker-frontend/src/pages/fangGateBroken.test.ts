// A broken bar told from a damaged gate (skills brief 14): the leaves' angles, the torn gap, and that no leaf goes
// through a post, the lintel, the ground or a bar half at rest or while it swings.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BROKEN_GATE, LEAF_GAP, buildingModel, sabotagePose, type FangState, type FangTier, type Parts } from './fangBuildings'

const W = { wood: 1.6, stone: 1.2 }
const LOOKS: FangState[] = ['built', 'battered', 'damaged'], TIERS: FangTier[] = ['wood', 'stone']
/** A part's surface as points at most 5 cm apart. */
function skin(parts: Parts): THREE.Vector3[] {
  const out: THREE.Vector3[] = [], [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3())
  for (const g of Object.values(parts)) {
    const p = g!.getAttribute('position'), ix = g!.getIndex(), n = ix ? ix.count : p.count
    for (let i = 0; i < n; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k))
      const m = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.05))
      for (let u = 0; u <= m; u++) for (let v = 0; u + v <= m; v++) out.push(new THREE.Vector3().addScaledVector(a, 1 - (u + v) / m).addScaledVector(b, u / m).addScaledVector(c, v / m))
    }
  }
  const seen = new Set<string>()
  return out.filter((p) => { const k = p.toArray().map((v) => Math.round(v * 500)).join(); return !seen.has(k) && !!seen.add(k) })
}
/** How deep a point is inside a solid (positive = inside). */
type Solid = { name: string; depth: (p: THREE.Vector3) => number }
const box = (name: string, x: number, y: number, z: number, w: number, h: number, d: number): Solid => ({ name, depth: (p) => Math.min(w / 2 - Math.abs(p.x - x), h / 2 - Math.abs(p.y - y), d / 2 - Math.abs(p.z - z)) })
const log = (name: string, a: number[], b: number[], r: number): Solid => {
  const A = new THREE.Vector3(...a), n = new THREE.Vector3(...b).sub(A), len = n.length(), q = new THREE.Vector3(); n.normalize()
  return { name, depth: (p) => { q.copy(p).sub(A); const t = q.dot(n); return t < 0 || t > len ? -1 : r - q.addScaledVector(n, -t).length() } }
}
function frame(tier: FangTier, st: FangState): Solid[] {
  if (tier === 'stone') return [-1, 1].map((s) => box('pier', s * 1.6, 1.45, 0, 0.8, 2.9, 0.6))
  const posts = [-1, 1].map((s) => box('post', s * 1.8, 1.3, 0, 0.4, 3.5, 0.4))
  return [...posts, ...(st === 'damaged' ? [log('lintel', [-2, 2.95, 0], [-0.02, 2.8, 0.02], 0.15), log('lintel', [2, 2.95, 0], [0.2, 2.82, -0.02], 0.15)] : [log('lintel', [-2, 2.95, 0], [2, 2.95, 0], 0.15)])]
}

describe('a gate with its bar broken (skills brief 14)', () => {
  for (const tier of TIERS) it(`${tier}: no leaf cuts a post, the lintel, the ground or a bar half by more than 1 cm in the 0.7 s and at rest`, () => {
    const M = new THREE.Matrix4(), H = new THREE.Matrix4(), q = new THREE.Vector3(), r = new THREE.Vector3(), worst: Record<string, [number, string]> = {}
    const len = tier === 'wood' ? 1.35 : 1.0
    for (const st of LOOKS) {
      const m = buildingModel('gate', tier, st, true), solids = frame(tier, st)
      for (const name of ['leafL', 'leafR'] as const) {
        const pts = skin(m.moving.find((x) => x.name === name)!.parts)
        for (let i = 0; i <= 43; i++) {
          const t = i === 43 ? Infinity : i / 60
          sabotagePose(name, tier, 0, t, M)
          const bars = (['barL', 'barR'] as const).map((b) => sabotagePose(b, tier, 0, t, H).clone().invert())
          const note = (what: string, d: number) => { if (d < 0.0005) return; const k = `${name} ${what}`; if (d > (worst[k]?.[0] ?? 0.0005)) worst[k] = [d, `${st} ${t.toFixed(2)} s at ${q.toArray().map((v) => v.toFixed(2))}`] }
          for (const p of pts) {
            q.copy(p).applyMatrix4(M)
            note('ground', -q.y)
            for (const s of solids) note(s.name, s.depth(q))
            if (t > 0.05) for (const b of bars) { r.copy(q).applyMatrix4(b); note('bar', Math.min(len / 2 - Math.abs(r.x), 0.07 - Math.abs(r.y), 0.055 - Math.abs(r.z))) }
          }
        }
      }
    }
    console.log(`${tier}: deepest overlap ${(Math.max(0, ...Object.values(worst).map(([d]) => d)) * 100).toFixed(1)} cm`)
    for (const [k, [d, at]] of Object.entries(worst)) expect(d, `${tier} ${k}: ${at}`).toBeLessThanOrEqual(0.01)
  }, 60_000)
  for (const tier of TIERS) it(`${tier}: the right leaf leans 9 degrees on its corner at 105 and never opens past 110; the left stands level at 75`, () => {
    const M = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), yaw = () => { M.extractBasis(x, y, z); return (Math.atan2(z.x, z.z) * 180) / Math.PI }
    let peak = 0
    for (let t = 0; t <= 0.71; t += 1 / 120) { sabotagePose('leafR', tier, 0, t, M); peak = Math.max(peak, yaw()) }
    expect(peak).toBeLessThanOrEqual(110.01); expect(peak).toBeGreaterThan(108)
    sabotagePose('leafR', tier, 0, Infinity, M); expect(yaw()).toBeCloseTo(105, 1); expect((Math.acos(y.y) * 180) / Math.PI).toBeCloseTo(9, 1)
    for (const st of LOOKS) { const low = Math.min(...skin(buildingModel('gate', tier, st, true).moving.find((m) => m.name === 'leafR')!.parts).map((p) => p.applyMatrix4(M).y)); expect(Math.abs(low), st).toBeLessThan(0.01) }
    sabotagePose('leafL', tier, 0, Infinity, M); expect(yaw()).toBeCloseTo(-75, 1); expect(y.y).toBeCloseTo(1, 6)
    expect(BROKEN_GATE.over).toBe(5)
  })
  for (const tier of TIERS) it(`${tier}: the left leaf has a see-through gap at bar height, only with the bar broken, whole, battered or wrecked`, () => {
    const w = W[tier], n = Math.round(w / 0.27), ray = new THREE.Raycaster(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    for (const st of LOOKS) for (const sab of [false, true]) {
      const m = buildingModel('gate', tier, st, sab), meshes = Object.values(m.moving.find((x) => x.name === 'leafL')!.parts).map((g) => new THREE.Mesh(g, mat))
      const open = (x: number, y: number) => { ray.set(new THREE.Vector3(x, y, -2), new THREE.Vector3(0, 0, 1)); return ray.intersectObjects(meshes).length === 0 }
      const free = Array.from({ length: 16 }, (_, k) => open(w * (1 - 0.5 / n), 1.0 + k * 0.055)).filter(Boolean).length, next = Array.from({ length: 7 }, (_, k) => open(w * (1 - 1.5 / n), 1.3 + k * 0.05)).filter(Boolean).length
      if (sab) { expect(free, `${st} free board`).toBeGreaterThanOrEqual(8); expect(next, `${st} next board`).toBeGreaterThanOrEqual(2) } else { expect(free + next, st).toBe(0) }
      expect(open(w * (1 - 0.5 / n), 0.7)).toBe(false); expect(open(w * (1 - 0.5 / n), 2.2)).toBe(false) // its foot and head still hang there
      expect(m.tris, `${st} ${sab}`).toBeLessThanOrEqual(600)
      if (sab) console.log(`${tier} ${st}, bar broken: ${m.tris} triangles`)
    }
    expect(LEAF_GAP).toEqual([[0.95, 1.9], [1.2, 1.7]])
  })
})
