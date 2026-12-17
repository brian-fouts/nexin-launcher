// Of Fire and Fang buildings (brief 5.3-5.4): every model fits its server shade box (+- 0.3 m) and fills it, stays
// within the triangle budgets, rises in stages, rubble is low, the gate and bell move as briefed, berries get picked.
import { describe, expect, it } from 'vitest'
import { BELL, BERRY_CLUSTERS, SERVER_KINDS, buildState, BOX_SLACK, BUILD_BUDGET, FANG_BOXES, FANG_BUILDS, STONE_TIER, berryBush, bellPose, buildingModel, gatePose, modelBounds, type FangState, type FangTier } from './fangBuildings'

const TIERS: FangTier[] = ['wood', 'stone']
const tiersOf = (k: (typeof FANG_BUILDS)[number]) => TIERS.filter((t) => t === 'wood' || STONE_TIER[k])

describe('Of Fire and Fang buildings', () => {
  for (const kind of FANG_BUILDS) for (const tier of tiersOf(kind)) {
    it(`${kind} (${tier}) fits its server box and fills it`, () => {
      const box = FANG_BOXES[kind]
      const b = modelBounds(buildingModel(kind, tier, 'built'))
      if (!box) return
      const s = BOX_SLACK + 1e-3
      expect(b.min.x).toBeGreaterThanOrEqual(-box.w / 2 - s); expect(b.max.x).toBeLessThanOrEqual(box.w / 2 + s)
      expect(b.min.z).toBeGreaterThanOrEqual(-box.d / 2 - s); expect(b.max.z).toBeLessThanOrEqual(box.d / 2 + s)
      expect(b.max.y).toBeLessThanOrEqual(box.h + s)
      // fills it: reaches each side and the top to within the slack
      expect(b.min.x).toBeLessThanOrEqual(-box.w / 2 + s); expect(b.max.x).toBeGreaterThanOrEqual(box.w / 2 - s)
      expect(b.min.z).toBeLessThanOrEqual(-box.d / 2 + s); expect(b.max.z).toBeGreaterThanOrEqual(box.d / 2 - s)
      expect(b.max.y).toBeGreaterThanOrEqual(box.h - s)
    })
    it(`${kind} (${tier}) is within its triangle budget in every state`, () => {
      for (const st of ['site1', 'site2', 'built', 'damaged', 'rubble'] as FangState[]) expect(buildingModel(kind, tier, st).tris, st).toBeLessThanOrEqual(BUILD_BUDGET[kind])
    })
    it(`${kind} (${tier}) rises in stages and falls to a low pile`, () => {
      const h = (st: FangState) => modelBounds(buildingModel(kind, tier, st)).max.y
      const full = h('built')
      expect(h('site1')).toBeLessThan(full)
      expect(h('site2')).toBeLessThan(full)
      expect(h('site1')).toBeLessThanOrEqual(h('site2') + 1e-6)
      expect(h('rubble')).toBeLessThanOrEqual(0.6)
    })
  }
  it('watchtower platform stands well above the wall top', () => {
    const wall = modelBounds(buildingModel('wall')).max.y
    expect(wall).toBeLessThanOrEqual(3.1 + 1e-3)
    expect(modelBounds(buildingModel('watchtower')).max.y).toBeGreaterThan(8)
  })
  it('wood and stone walls differ (pointed logs vs squared coping) and butt within 0.1 m', () => {
    const w = modelBounds(buildingModel('wall', 'wood')), s = modelBounds(buildingModel('wall', 'stone'))
    expect(Math.abs(w.max.x - s.max.x)).toBeLessThanOrEqual(0.1)
    expect(Math.abs(w.min.x - s.min.x)).toBeLessThanOrEqual(0.1)
    expect(Object.keys(buildingModel('wall', 'wood').parts)).toEqual(['bark'])
    expect(Object.keys(buildingModel('wall', 'stone').parts)).toEqual(['stone'])
  })
  it('the gate has two hinged leaves and a swing bar; it opens bar first, then the leaves 90 degrees', () => {
    const g = buildingModel('gate', 'wood')
    expect(g.moving.map((m) => m.name).sort()).toEqual(['bar', 'leafL', 'leafR'])
    expect(gatePose(0)).toEqual({ bar: 0, leaf: 0 })
    expect(gatePose(1).leaf).toBeCloseTo(Math.PI / 2)
    expect(gatePose(1).bar).toBeCloseTo(Math.PI / 2)
    expect(gatePose(0.2).leaf).toBe(0) // the bar is lifted before the leaves move
    for (let t = 0; t < 1; t += 0.05) expect(gatePose(t + 0.05).leaf).toBeGreaterThanOrEqual(gatePose(t).leaf) // no snap back
  })
  it('the bell swings within 25 degrees, settles, and the clapper stays inside', () => {
    let peak = 0, crossings = 0, side = 0
    for (let t = 0; t < BELL.seconds + 1; t += 1 / 60) {
      const p = bellPose(t)
      peak = Math.max(peak, Math.abs(p.bell))
      if (Math.abs(p.bell) > 0.02) { if (side && Math.sign(p.bell) !== side) crossings++; side = Math.sign(p.bell) }
      expect(Math.abs(p.clapper)).toBeLessThanOrEqual((BELL.clapperMax * Math.PI) / 180 + 1e-9)
    }
    expect(peak).toBeLessThanOrEqual((BELL.amplitude * Math.PI) / 180)
    expect(peak).toBeGreaterThan((15 * Math.PI) / 180)
    expect(crossings).toBeGreaterThanOrEqual(3) // 2-3 swings back and forth
    expect(bellPose(BELL.seconds + 0.5)).toEqual({ bell: 0, clapper: 0 })
  })
  it('the berry bush is a low shrub <= 1.5k triangles with ~24 clusters ranked for picking', () => {
    const b = berryBush()
    expect(b.tris).toBeLessThanOrEqual(1500)
    b.leaves.computeBoundingBox()
    const s = b.leaves.boundingBox!
    expect(s.max.y).toBeGreaterThanOrEqual(1.0); expect(s.max.y).toBeLessThanOrEqual(1.6)
    expect(s.max.x - s.min.x).toBeGreaterThanOrEqual(1.5); expect(s.max.x - s.min.x).toBeLessThanOrEqual(2.3)
    const ranks = new Set(Array.from(b.berries.getAttribute('aRank').array as Float32Array))
    expect(ranks.size).toBe(BERRY_CLUSTERS)
    expect(Math.max(...ranks)).toBeLessThan(1)
  })
  it('reads the server rows: kind codes in its order, stages 0..3 and HP to a look', () => {
    expect(SERVER_KINDS).toEqual(['wall', 'gate', 'watchtower', 'torch', 'brazier', 'bell', 'storehouse'])
    expect([0, 1, 2, 3].map((st) => buildState(st, 100))).toEqual(['site1', 'site2', 'built', 'built'])
    expect(buildState(3, 49)).toBe('damaged')
    expect(buildState(3, 0)).toBe('rubble')
  })
})
