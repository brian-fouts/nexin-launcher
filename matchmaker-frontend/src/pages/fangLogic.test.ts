import { describe, expect, it } from 'vitest'
import { BUDGET, FANG_PHASES, LIGHT_KEYS, POOLED_LIGHTS, TREE_HEIGHT, lineDistance, palisadeLogs, poolLights, riverLine, shadeContrast, startTime, sunDirection, sunOfDay, timeLight, toneGrey } from './fangLogic'
import { CARD_SLACK, buildBirch, buildOak, buildSpruce, crownOvershoot, farQuads, tris } from './fangTrees'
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
  it('opens on the time the address names (review shots; old Day = noon), else noon', () => {
    expect(startTime('?light=night')).toBe('night')
    expect(startTime('?light=dusk&pick=fang-river')).toBe('dusk')
    expect(startTime('?light=day')).toBe('noon')
    expect(startTime('?light=morning')).toBe('morning')
    expect(startTime('')).toBe('noon')
  })
  it('the page sun is the game sun: east at dawn, south and 50 degrees at noon, west at dusk (brief 1.4a, fangSun)', () => {
    expect(sunOfDay(0)).toEqual([90, 8]); expect(sunOfDay(0.5)).toEqual([180, 50]); expect(sunOfDay(1)[0]).toBe(270)
    expect(timeLight('dawn').key).toBe('dawn'); expect(timeLight('noon').key).toBe('day'); expect(timeLight('dusk').key).toBe('dusk')
    for (const t of ['dawn', 'dusk'] as const) { const e = timeLight(t).elevation; expect(e).toBeGreaterThanOrEqual(10); expect(e).toBeLessThanOrEqual(20) }
    for (const t of ['morning', 'afternoon'] as const) { const e = timeLight(t).elevation; expect(e).toBeGreaterThanOrEqual(20); expect(e).toBeLessThanOrEqual(40) }
    expect(timeLight('night').elevation).toBe(LIGHT_KEYS.night.sun.elevation)
  })
})

describe('Of Fire and Fang shadows you can hide in (brief 1.4a)', () => {
  const at = (key: 'day' | 'dawn' | 'dusk', el: number) => shadeContrast(LIGHT_KEYS[key], el)
  it('tone curve is three.js ACES + sRGB (mid grey, black, white)', () => {
    expect(toneGrey(0)).toBeCloseTo(0, 2); expect(toneGrey(100)).toBeCloseTo(1, 2)
    expect(toneGrey(0.18)).toBeGreaterThan(0.4); expect(toneGrey(0.18)).toBeLessThan(0.6)
  })
  it('noon: lit / shaded >= 2.2, shade >= 0.08 (dark, never black)', () => {
    const c = at('day', timeLight('noon').elevation)
    expect(c.ratio).toBeGreaterThanOrEqual(2.2); expect(c.shade).toBeGreaterThanOrEqual(0.08)
  })
  it('morning and afternoon (sun 20-40 degrees): >= 2.0, shade >= 0.07', () => {
    for (const el of [20, 30, 40, timeLight('morning').elevation, timeLight('afternoon').elevation]) {
      const c = at('day', el)
      expect(c.ratio).toBeGreaterThanOrEqual(2.0); expect(c.shade).toBeGreaterThanOrEqual(0.07)
    }
  })
  it('dawn and dusk (sun 10-20 degrees): >= 1.7, shade >= 0.06; dusk ground 0.11-0.20 and the sun carries it', () => {
    for (const key of ['dawn', 'dusk'] as const) for (const el of [10, 15, 20, timeLight(key).elevation]) {
      const c = at(key, el)
      expect(c.ratio).toBeGreaterThanOrEqual(1.7); expect(c.shade).toBeGreaterThanOrEqual(0.06)
    }
    const d = at('dusk', timeLight('dusk').elevation)
    expect(d.lit).toBeGreaterThanOrEqual(0.11); expect(d.lit).toBeLessThanOrEqual(0.20)
    for (const key of ['dawn', 'dusk'] as const) {
      expect(LIGHT_KEYS[key].sun.intensity).toBeGreaterThanOrEqual(0.9); expect(LIGHT_KEYS[key].sun.intensity).toBeLessThanOrEqual(1.1)
      expect(LIGHT_KEYS[key].hemi.intensity).toBeGreaterThanOrEqual(0.2); expect(LIGHT_KEYS[key].hemi.intensity).toBeLessThanOrEqual(0.25)
    }
  })
  it('fog leaves a shadow 40 m from the camera clear (<= 15%) by day, dawn and dusk', () => {
    for (const key of ['day', 'dawn', 'dusk'] as const) {
      const f = LIGHT_KEYS[key].fog
      expect(Math.max(0, (40 - f.near) / (f.far - f.near))).toBeLessThanOrEqual(0.15)
    }
  })
})

describe('Of Fire and Fang pieces (budgets cto R2, sizes brief 1.5)', () => {
  it('spruce and oak leaf cards stay within 0.4 m of their shade proxy (1.4c: 0.5 m up to scale 1.2)', () => {
    for (const [kind, t] of [['spruce', buildSpruce(7, 17)], ['oak', buildOak(11, 14)]] as const) {
      const a = t.leaves.attributes.position
      let worst = 0
      for (let i = 0; i + 3 < a.count; i += 4) {
        let x = 0, y = 0, z = 0
        for (let j = 0; j < 4; j++) { x += a.getX(i + j) / 4; y += a.getY(i + j) / 4; z += a.getZ(i + j) / 4 }
        worst = Math.max(worst, crownOvershoot(kind, t.height, x, y, z))
      }
      expect(worst).toBeLessThanOrEqual(CARD_SLACK)
    }
  })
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
