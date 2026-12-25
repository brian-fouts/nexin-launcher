// Of Fire and Fang repairs brief 12, fixes 1-3: battered and wrecked are told apart end-on too. Outlines are drawn as the
// game camera sees them (17 up, 15 back), on a 2.5 cm grid, in each of the four facings.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BOX_SLACK, BUILD_BUDGET, FANG_BOXES, FLAME_AT, buildingModel, modelBounds, sabotagePose, type FangBuild, type FangState, type PartKey } from './fangBuildings'

type Tri = { p: THREE.Vector3[]; pale: boolean; part: string }
/** every triangle but the fire's, with whether it is freshly broken (tinted pale) */
function tris(kind: FangBuild, state: FangState): Tri[] {
  const out: Tri[] = []
  for (const [part, g] of Object.entries(buildingModel(kind, 'wood', state).parts) as [PartKey, THREE.BufferGeometry][]) {
    if (part === 'flame') continue
    const a = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex(), n = idx ? idx.count : a.count
    for (let k = 0; k < n; k += 3) {
      const v = [0, 1, 2].map((j) => (idx ? idx.getX(k + j) : k + j))
      out.push({ part, p: v.map((i) => new THREE.Vector3().fromBufferAttribute(a, i)), pale: !!c && v.every((i) => c.getX(i) > 1.8) })
    }
  }
  return out
}
const G = 0.025, E = Math.atan2(17, 15)
/** the outline at a facing, as the set of grid cells it covers */
function outline(t: Tri[], facing: number): Set<number> {
  const out = new Set<number>(), q = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
  for (const { p } of t) {
    const s = p.map((v) => { q.copy(v).applyAxisAngle(Y, (facing * Math.PI) / 2); return [q.x / G, (q.y * Math.cos(E) - q.z * Math.sin(E)) / G] })
    const [a, b, c] = s, area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (Math.abs(area) < 1e-6) continue
    for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) {
      const X = x + 0.5, Yy = y + 0.5, u = ((b[0] - X) * (c[1] - Yy) - (c[0] - X) * (b[1] - Yy)) / area, v = ((c[0] - X) * (a[1] - Yy) - (a[0] - X) * (c[1] - Yy)) / area
      if (u >= 0 && v >= 0 && u + v <= 1) out.add((x + 1000) * 4096 + y + 1000)
    }
  }
  return out
}
/** how much of two outlines is not shared (0 = the same, 1 = nothing in common) */
function apart(a: Set<number>, b: Set<number>): number {
  let both = 0
  for (const k of a) if (b.has(k)) both++
  return 1 - both / (a.size + b.size - both)
}
const LOOKS: FangState[] = ['built', 'battered', 'damaged']
const flameAt = (kind: FangBuild, st: FangState) => new THREE.Box3().setFromBufferAttribute(buildingModel(kind, 'wood', st).parts.flame!.getAttribute('position') as THREE.BufferAttribute).getCenter(new THREE.Vector3())

describe('hurt looks told apart end-on (repairs brief 12)', () => {
  it('torch: three outlines in every facing; the splint reaches 0.45 m out, the break is 0.25 m high and pale on both pieces', () => {
    const looks = LOOKS.map((s) => tris('torch', s))
    for (const f of [0, 1, 2, 3]) {
      const o = looks.map((t) => outline(t, f)), d = [apart(o[0], o[1]), apart(o[1], o[2]), apart(o[0], o[2])]
      console.log(`torch facing ${f}: whole/battered ${d[0].toFixed(2)}, battered/wrecked ${d[1].toFixed(2)}, whole/wrecked ${d[2].toFixed(2)}`)
      for (const x of d) expect(x).toBeGreaterThan(0.15)
    }
    const splint = looks[1].filter((t) => t.pale).flatMap((t) => t.p).filter((v) => v.y > 1.3)
    expect(Math.max(...splint.map((v) => Math.hypot(v.x, v.z)))).toBeGreaterThanOrEqual(0.45)
    for (const v of [splint.reduce((a, b) => (Math.hypot(a.x, a.z) > Math.hypot(b.x, b.z) ? a : b))]) expect(Math.abs(Math.abs(v.x) - Math.abs(v.z))).toBeLessThan(0.15) // 45 degrees round
    const ys = looks[2].filter((t) => t.pale && t.part === 'bark').map((t) => t.p.map((v) => v.y))
    for (const piece of [ys.filter((y) => Math.min(...y) > 1.25), ys.filter((y) => Math.max(...y) < 1.25)]) expect(Math.max(...piece.flat()) - Math.min(...piece.flat())).toBeGreaterThanOrEqual(0.25)
  })

  it('wooden wall: wrecked has a log at its foot on each side, whichever end you look from; battered has none', () => {
    const near = (st: FangState) => tris('wall', st).filter((t) => t.p.every((v) => v.y < 0.32 && Math.abs(v.z) > 0.2 && Math.abs(v.x) < 1)) // on the ground, off the row, between the struts
    expect(near('battered')).toHaveLength(0); expect(near('built')).toHaveLength(0)
    const box = FANG_BOXES.wall!
    for (const side of [-1, 1]) {
      const log = near('damaged').filter((t) => t.p.every((v) => Math.sign(v.z) === side)), pts = log.flatMap((t) => t.p), xs = pts.map((v) => v.x)
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.4); expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1.6)
      const pale = log.filter((t) => t.pale).flatMap((t) => t.p.map((v) => v.x)) // one end only
      expect(Math.max(...pale) - Math.min(...pale)).toBeLessThan(0.4)
      expect(Math.max(...xs.map(Math.abs))).toBeLessThan(1.15 - 0.06) // clear of the struts
      expect(Math.max(...pts.map((v) => Math.abs(v.z)))).toBeLessThanOrEqual(box.d / 2 + BOX_SLACK)
      expect(Math.min(...pts.map((v) => v.y))).toBeGreaterThan(-0.02)
    }
    const looks = LOOKS.map((s) => tris('wall', s))
    for (const f of [1, 3]) { // end-on: a log wider than the wall's foot on both sides
      const wide = looks.map((t) => { const x = t.flatMap(({ p }) => p).filter((v) => v.y < 0.25 && Math.abs(v.x) < 1).map((v) => v.z); return Math.max(...x) - Math.min(...x) })
      expect(wide[2] - wide[1], `facing ${f}`).toBeGreaterThan(0.4)
      expect(apart(outline(looks[1], f), outline(looks[2], f))).toBeGreaterThan(0.08)
    }
  })

  it('brazier: tilts 15 and 28 degrees, a bite out of the rim on two sides, pale stone on all four, stones on the ground only when wrecked', () => {
    const tilt = { built: 0, battered: 15, damaged: 28 } as Record<string, number>
    for (const st of LOOKS) {
      const t = tris('brazier', st), iron = t.filter((x) => x.part === 'iron').flatMap((x) => x.p)
      // the bowl's own up: leaned about z, then turned to its side
      const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), (tilt[st] * Math.PI) / 180).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6)
      const foot = new THREE.Vector3(0, 0.86 + ((tilt[st] * Math.PI) / 180) * 0.12, 0)
      const lip = iron.map((v) => v.clone().sub(foot)).filter((d) => Math.abs(d.length() - Math.hypot(0.42, 0.26)) < 0.003) // the rim's edge (what is left of it)
      expect(lip.length).toBeGreaterThanOrEqual(12)
      for (const d of lip) expect(d.dot(up), `${st}: the bowl leans ${tilt[st]} degrees`).toBeCloseTo(0.26, 2)
      const rim = Array.from({ length: 48 }, (_, k) => { // the wall's height all round
        const a = (k / 48) * Math.PI * 2, ax = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyAxisAngle(new THREE.Vector3(0, 0, 1), (tilt[st] * Math.PI) / 180).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6)
        return Math.max(...iron.map((v) => v.clone().sub(foot)).filter((d) => { const r = d.clone().addScaledVector(up, -d.dot(up)); return r.length() > 0.15 && r.normalize().dot(ax) > Math.cos(st === 'built' ? 0.27 : 0.14) }).map((d) => d.dot(up)))
      })
      const cut = rim.map((y) => y < 0.26 - 0.12), runs = cut.filter((c, i) => c && !cut[(i + 47) % 48]).length
      expect(runs, st).toBe(st === 'built' ? 0 : 2)
      if (st !== 'built') expect(cut.filter((c, i) => c && (cut[(i + 23) % 48] || cut[(i + 24) % 48] || cut[(i + 25) % 48])).length, `${st}: the bites face each other`).toBe(cut.filter(Boolean).length)
      const stand = t.filter((x) => x.part === 'stone' && x.pale && x.p.every((v) => Math.hypot(v.x, v.z) < 0.45)), loose = t.filter((x) => x.part === 'stone' && x.pale && x.p.every((v) => Math.hypot(v.x, v.z) > 0.45))
      if (st === 'built') { expect(stand).toHaveLength(0); expect(loose).toHaveLength(0); continue }
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const side = stand.map((s) => s.p).filter((p) => { const c = p[0].clone().add(p[1]).add(p[2]); return (c.x * x + c.z * z) / Math.hypot(c.x, c.z) > Math.cos(0.6) }).flat()
        const along = side.map((v) => v.x * z + v.z * x), ys = side.map((v) => v.y)
        expect(Math.max(...along) - Math.min(...along), `${st} pale ${x},${z}`).toBeGreaterThanOrEqual(st === 'battered' ? 0.25 : 0.2)
        expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(st === 'battered' ? 0.4 : 0.3)
      }
      if (st === 'battered') { expect(loose).toHaveLength(0); expect(t.filter((x) => x.p.every((v) => v.y < 0.4 && Math.hypot(v.x, v.z) > 0.6))).toHaveLength(0); continue }
      for (const s of [1, -1]) { // one stone on each side, 0.5 m long, beside the stand in every facing
        const stone = loose.filter((x) => x.p.every((v) => Math.sign(v.x + v.z) === s)).flatMap((x) => x.p)
        const long = Math.max(...stone.map((a) => Math.max(...stone.map((b) => a.distanceTo(b)))))
        expect(long).toBeGreaterThan(0.42); expect(long).toBeLessThan(0.65)
        for (const [x, z] of [[1, 0], [0, 1]]) expect(Math.max(...stone.map((v) => s * (v.x * x + v.z * z)))).toBeGreaterThan(0.45 + 0.2)
      }
    }
  })

  it('the fire stays within 0.1 m of its light, and every look within its budget', () => {
    for (const kind of ['torch', 'brazier'] as const) for (const st of ['battered', 'damaged'] as const) {
      const a = flameAt(kind, 'built'), b = flameAt(kind, st)
      expect(Math.hypot(b.x - a.x, b.z - a.z), `${kind} ${st}`).toBeLessThanOrEqual(0.1)
      expect(FLAME_AT[kind]).toBeDefined()
    }
    for (const kind of ['wall', 'torch', 'brazier'] as const) {
      const n = LOOKS.map((s) => buildingModel(kind, 'wood', s).tris)
      console.log(`${kind}: ${n.join(' / ')} triangles (whole / battered / wrecked)`)
      for (const x of n) expect(x).toBeLessThanOrEqual(BUILD_BUDGET[kind])
    }
    const b = modelBounds(buildingModel('wall', 'wood', 'damaged')), box = FANG_BOXES.wall!
    expect(Math.max(-b.min.z, b.max.z)).toBeLessThanOrEqual(box.d / 2 + BOX_SLACK + 1e-3)
  })
})

describe('a wrecked brazier torn down (repairs brief 13.2)', () => {
  const V = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, i)
  const soup = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g, a = q.getAttribute('position'); return Array.from({ length: a.count }, (_, i) => V(a, i)) }
  /** the triangles of the stones lying on the ground clear of the stand's foot */
  const loose = (sab: boolean, st: FangState) => { const p = soup(buildingModel('brazier', 'wood', st, sab).parts.stone!), out: THREE.Vector3[] = []; for (let k = 0; k < p.length; k += 3) if (p.slice(k, k + 3).every((v) => Math.hypot(v.x, v.z) > 0.53)) out.push(...p.slice(k, k + 3)); return out }
  it('keeps its own two big stones where they lay, triangle for triangle; whole and battered keep the small ones', () => {
    const was = loose(false, 'damaged'), now = loose(true, 'damaged')
    expect(now.length).toBeGreaterThan(100); expect(now.length).toBe(was.length)
    now.forEach((v, i) => expect(v.distanceTo(was[i])).toBeLessThan(1e-6))
    for (const st of ['built', 'battered'] as const) { const s = new THREE.Box3().setFromPoints(loose(true, st).filter((v) => v.z > 0)).getSize(new THREE.Vector3()); expect(Math.max(s.x, s.z)).toBeLessThan(0.4) }
    for (const st of LOOKS) expect(buildingModel('brazier', 'wood', st, true).tris).toBeLessThanOrEqual(1348)
  })
  it('the bowl and its coals clear both stones all the way down, and rest 0.5-0.8 m out on the camera side, inside the square', () => {
    const m = buildingModel('brazier', 'wood', 'damaged', true), M = new THREE.Matrix4(), T = new THREE.Triangle(), Q = new THREE.Vector3()
    const stones = loose(true, 'damaged')
    for (const f of [0, 1, 2, 3]) {
      let gap = Infinity
      for (const mv of m.moving) {
        const pts = Object.values(mv.parts).flatMap((g) => soup(g!)).filter((_, i) => i % 2 === 0)
        for (let t = 0; t <= 0.85; t += 1 / 30) {
          sabotagePose(mv.name, 'wood', f, t, M, m.wreck)
          for (const p0 of pts) { const p = p0.clone().applyMatrix4(M); if (p.y > 0.7) continue; for (let k = 0; k < stones.length; k += 3) { T.set(stones[k], stones[k + 1], stones[k + 2]); gap = Math.min(gap, T.closestPointToPoint(p, Q).distanceTo(p)) } }
        }
      }
      console.log(`wrecked brazier facing ${f}: bowl and coals stay ${(gap * 100).toFixed(1)} cm from the big stones`)
      expect(gap).toBeGreaterThan(0.05)
      sabotagePose('bowl', 'wood', f, Infinity, M, m.wreck)
      const at = new THREE.Vector3().setFromMatrixPosition(M), d = Math.hypot(at.x, at.z)
      expect(d).toBeGreaterThanOrEqual(0.5); expect(d).toBeLessThanOrEqual(0.8)
      expect(at.applyAxisAngle(new THREE.Vector3(0, 1, 0), (f * Math.PI) / 2).z).toBeGreaterThan(0.35)
      const b = modelBounds(m, { tier: 'wood', facing: f }), w = modelBounds(buildingModel('brazier', 'wood', 'damaged'))
      for (const [v, x] of [[-b.min.x, -w.min.x], [b.max.x, w.max.x], [-b.min.z, -w.min.z], [b.max.z, w.max.z]]) expect(v).toBeLessThanOrEqual(Math.max(1.02, x + 1e-6))
    }
  }, 60_000)
})
