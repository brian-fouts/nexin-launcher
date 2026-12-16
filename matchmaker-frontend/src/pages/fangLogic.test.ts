import { describe, expect, it } from 'vitest'
import { BUDGET, FANG_PHASES, LIGHT_KEYS, POOLED_LIGHTS, TREE_HEIGHT, lineDistance, palisadeLogs, poolLights, riverLine, startPhase, sunDirection } from './fangLogic'
import { buildBirch, buildOak, buildSpruce, farQuads, tris } from './fangTrees'
import { palisadeSegment, torchParts, walkwayGeometry } from './fangLand'
import { PIECES } from './terrainLogic'
import { CREDITS } from './creditsData'

describe('Of Fire and Fang light keys (brief 1.4, cto L1)', () => {
  it('has Day, Dusk and Night; the day sun stands in the south at 45 degrees (fang_maps.py)', () => {
    expect(FANG_PHASES).toEqual(['day', 'dusk', 'night'])
    const [x, y, z] = sunDirection(LIGHT_KEYS.day.sun.elevation, LIGHT_KEYS.day.sun.azimuth)
    expect(x).toBeCloseTo(0, 5); expect(y).toBeCloseTo(Math.SQRT1_2, 5); expect(z).toBeCloseTo(Math.SQRT1_2, 5) // +z = south
  })
  it('dusk sun is low (long shadows), the moon is dim and cold, torches burn from dusk', () => {
    expect(LIGHT_KEYS.dusk.sun.elevation).toBeGreaterThanOrEqual(8); expect(LIGHT_KEYS.dusk.sun.elevation).toBeLessThanOrEqual(12)
    expect(LIGHT_KEYS.night.sun.intensity).toBeGreaterThanOrEqual(0.3); expect(LIGHT_KEYS.night.sun.intensity).toBeLessThanOrEqual(0.4)
    expect(LIGHT_KEYS.night.sun.color).toBe('#9fb3d9')
    expect([LIGHT_KEYS.day.torches, LIGHT_KEYS.dusk.torches, LIGHT_KEYS.night.torches]).toEqual([false, true, true])
  })
  it('the light pool always has exactly 4 lights, nearest fires first, whatever the number of fires (day -> night -> 32 torches)', () => {
    const focus: [number, number, number] = [0, 0, 0]
    expect(poolLights([], focus)).toEqual([-1, -1, -1, -1])
    expect(poolLights([[5, 0, 0]], focus)).toEqual([0, -1, -1, -1])
    const many = Array.from({ length: 32 }, (_, i) => [32 - i, 2, 0] as [number, number, number])
    const pick = poolLights(many, focus)
    expect(pick).toHaveLength(POOLED_LIGHTS)
    expect(pick).toEqual([31, 30, 29, 28])
  })
  it('opens on the light the address names (review shots), else Day', () => {
    expect(startPhase('?light=night')).toBe('night')
    expect(startPhase('?light=dusk&pick=fang-river')).toBe('dusk')
    expect(startPhase('?light=noon')).toBe('day')
    expect(startPhase('')).toBe('day')
  })
})

describe('Of Fire and Fang pieces (budgets cto R2, sizes brief 1.5)', () => {
  it('near trees stay within 1.5k triangles, far versions within 100', () => {
    for (const t of [buildSpruce(7, 17), buildOak(11, 14), buildBirch(5, 12)]) expect(tris(t.trunk) + tris(t.leaves)).toBeLessThanOrEqual(BUDGET.treeNear)
    expect(tris(farQuads(6, 17))).toBeLessThanOrEqual(BUDGET.treeFar)
  })
  it('trees stand at their kind\'s height', () => {
    for (const [kind, t] of [['spruce', buildSpruce(7, 17)], ['oak', buildOak(11, 14)], ['birch', buildBirch(5, 12)]] as const) {
      t.leaves.computeBoundingBox()
      const top = t.leaves.boundingBox!.max.y
      expect(top).toBeGreaterThanOrEqual(TREE_HEIGHT[kind][0] - 0.5)
      expect(top).toBeLessThanOrEqual(TREE_HEIGHT[kind][1] + 1.5)
    }
  })
  it('a palisade segment is pointed logs 25-35 cm thick, about 3 m high, 4 m long, <= 300 triangles with its walkway', () => {
    const logs = palisadeLogs(1)
    for (const l of logs) { expect(l.r * 2).toBeGreaterThanOrEqual(0.25); expect(l.r * 2).toBeLessThanOrEqual(0.35); expect(l.h).toBeGreaterThanOrEqual(2.9); expect(l.h).toBeLessThanOrEqual(3.3) }
    const span = logs[logs.length - 1].x + logs[logs.length - 1].r - (logs[0].x - logs[0].r)
    expect(span).toBeGreaterThan(3.7); expect(span).toBeLessThanOrEqual(4.01)
    expect(tris(palisadeSegment()) + tris(walkwayGeometry())).toBeLessThanOrEqual(BUDGET.wallSegment)
  })
  it('a torch is <= 200 triangles with its flame at ~2.1 m on a 2 m post', () => {
    const t = torchParts()
    expect(tris(t.post) + tris(t.iron) + tris(t.rag) + tris(t.flame)).toBeLessThanOrEqual(BUDGET.torch)
    t.post.computeBoundingBox(); t.flame.computeBoundingBox()
    expect(t.post.boundingBox!.max.y).toBeGreaterThan(1.8); expect(t.post.boundingBox!.max.y).toBeLessThanOrEqual(2.0)
    expect(t.flame.boundingBox!.min.y).toBeGreaterThan(1.95); expect(t.flame.boundingBox!.min.y).toBeLessThan(2.2)
  })
  it('the river line is continuous and measures distance to itself as 0', () => {
    const line = riverLine()
    for (let i = 1; i < line.length; i++) expect(Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])).toBeLessThan(13)
    expect(lineDistance(line, ...line[10]).d).toBeCloseTo(0, 6)
    expect(lineDistance(line, line[10][0], line[10][1] + 100).d).toBeGreaterThan(20)
  })
  it('the Terrain page lists the Of Fire and Fang group (step 4a deliverable 4), every piece flagged for review', () => {
    const fang = PIECES.filter((p) => p.group === 'Of Fire and Fang')
    expect(fang.map((p) => p.fang)).toEqual(['ground', 'trees', 'forest', 'deadwood', 'river', 'palisade', 'hollow', 'crypt', 'deepwood', 'resources'])
    for (const p of fang) { expect(p.review).toBeTruthy(); expect(p.id).toBe(`fang-${p.fang}`) }
  })
  it('credits every photo source the pieces use (CC0, Poly Haven and ambientCG)', () => {
    const used = CREDITS.flatMap((s) => s.items).filter((c) => c.usedIn.includes('Of Fire and Fang') && c.usedIn.includes('Terrain'))
    const urls = used.map((c) => c.url).join(' ')
    for (const id of ['leafy_grass', 'dry_decay_leaves', 'mud_forest', 'pine_bark', 'jolcham_oak_bark_01', 'mossy_rock', 'quarry_wall', 'stone_brick_wall_001', 'weathered_planks', 'LeafSet030', 'LeafSet007', 'LeafSet019', 'Bark005', 'fern_02'])
      expect(urls).toContain(id)
    for (const c of used) expect(c.license).toContain('CC0')
  })
})
