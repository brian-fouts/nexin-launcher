import { describe, expect, it } from 'vitest'
import { ICE_FIELD, ICE_SHAPE, LANDSCAPES, PIECES, ROCK_SHAPES, propSpots, bankSnowmen, framePropPiece, distanceToWalkable, floeEdges, heightAt, heightSampler, noise2, surfaceAt, surfaceMask, surfaceOf, tilesOf, treeSpots, walkable } from './terrainLogic'

describe('terrain tiles', () => {
  it('reads the ice games letters', () => {
    expect(surfaceOf('#')).toBe('drift')
    expect(surfaceOf('.')).toBe('ice')
    expect(surfaceOf('m')).toBe('mirror')
    expect(surfaceOf('f')).toBe('fast')
    expect(['_', 'S', 'C', 'E'].map(surfaceOf)).toEqual(['packed', 'packed', 'packed', 'packed'])
    expect(surfaceOf('~')).toBe('water')
    expect(walkable('ice') && walkable('packed') && !walkable('drift') && !walkable('water')).toBe(true)
  })
  it('clamps points outside the map to its edge', () => {
    const map = ['#.', '~_']
    expect(surfaceAt(map, -5, -5)).toBe('drift')
    expect(surfaceAt(map, 9, 9)).toBe('packed')
  })
  it('every landscape map is rectangular and has every surface it claims', () => {
    for (const l of LANDSCAPES) expect(new Set(l.map.map((r) => r.length)).size).toBe(1)
    for (const s of ['drift', 'water', 'ice', 'mirror', 'fast', 'packed', 'rock'] as const) expect(tilesOf(ICE_FIELD.map, s).length).toBeGreaterThan(0)
  })
})

describe('terrain shape', () => {
  const map = ['#####', '#___#', '#####', '~~~~~']
  it('measures distance to the nearest walkable tile', () => {
    expect(distanceToWalkable(map, 1.5, 1.5)).toBe(0)
    expect(distanceToWalkable(map, 1.5, 0.5)).toBeCloseTo(0.5)
    expect(distanceToWalkable(map, 1.5, 3.5)).toBeCloseTo(1.5)
  })
  it('meets the path at height 0, rises into drifts and sinks under water', () => {
    expect(heightAt(map, 2.5, 0.99999)).toBeCloseTo(0, 3) // the drift side of the path edge
    expect(heightAt(map, 2.5, 1.5)).toBeLessThan(0) // under the flat tile
    expect(heightAt(map, 2.5, 0)).toBeGreaterThan(0.3)
    expect(heightAt(map, 2.5, 0.7)).toBeGreaterThan(0.3) // the snowbank lip rises steeply right at the edge (owner's reference shots)
    expect(heightAt(map, 2.5, 3.9)).toBeCloseTo(-ICE_SHAPE.depth, 1)
  })
  it('noise is deterministic and in 0..1', () => {
    expect(noise2(3.3, 4.4)).toBe(noise2(3.3, 4.4))
    for (let i = 0; i < 50; i++) { const n = noise2(i * 0.37, i * 0.91); expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1) }
  })
  it('finds the sides of the ice floes', () => {
    expect(floeEdges(['_~', '~~'])).toEqual([[0, 0, 1, 0], [0, 0, 0, 1]])
    expect(floeEdges(ICE_FIELD.map).length).toBeGreaterThan(10)
  })
})

describe('trees', () => {
  it('stand only in drifts, away from every path, and the field gets a forest', () => {
    const spots = treeSpots(ICE_FIELD.map, 10)
    expect(spots.length).toBeGreaterThan(40)
    for (const [x, z, s] of spots) {
      expect(surfaceAt(ICE_FIELD.map, x, z)).toBe('drift')
      expect(distanceToWalkable(ICE_FIELD.map, x, z)).toBeGreaterThanOrEqual(1.6)
      expect(s).toBeGreaterThan(0.7)
    }
  })
  it('is deterministic', () => expect(treeSpots(ICE_FIELD.map, 4)).toEqual(treeSpots(ICE_FIELD.map, 4)))
})

describe('surface masks', () => {
  const map = ['#####', '#...#', '#...#', '#...#', '#####']
  const m = surfaceMask(map, ['ice'], 8)
  const at = (tx: number, ty: number) => m[Math.floor(ty * 8) * 40 + Math.floor(tx * 8)]
  it('covers the middle of the surface and nothing far from it', () => {
    expect(at(2.5, 2.5)).toBe(1)
    expect(at(0.1, 0.1)).toBe(0)
  })
  it('keeps straight edges on the tile edge and rounds the corners', () => {
    expect(at(2.5, 1.06)).toBeGreaterThan(0.3) // just inside the top edge
    expect(at(2.5, 0.8)).toBeLessThan(0.3) // just outside it
    expect(at(1.05, 1.05)).toBeLessThan(at(2.5, 1.05)) // the corner is rounded off
  })
})

describe('terrain pieces', () => {
  it('has trees, rocks, snow, ice and water, each a rectangular patch with unique ids', () => {
    expect(new Set(PIECES.map((p) => p.group))).toEqual(new Set(['Trees', 'Rocks', 'Snow', 'Ice', 'Water', 'Weather', 'Of Fire and Fang']))
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length)
    for (const p of PIECES) expect(new Set(p.map.map((r) => r.length)).size).toBe(1)
  })
  it('each surface piece shows its own surface', () => {
    const byId = Object.fromEntries(PIECES.map((p) => [p.id, p]))
    for (const s of ['packed', 'ice', 'mirror', 'fast'] as const) expect(tilesOf(byId[s].map, s).length).toBeGreaterThan(10)
    expect(tilesOf(byId.boulder.map, 'rock').length).toBe(1)
    expect(tilesOf(byId.sea.map, 'water').length).toBeGreaterThan(10)
    expect(floeEdges(byId.sea.map).length).toBeGreaterThan(0)
  })
  it('plants trees only inside the pine patch', () => {
    const pine = PIECES.find((p) => p.id === 'pine')!
    expect(pine.trees!.length).toBeGreaterThan(1)
    for (const [x, z] of pine.trees!) expect(x > 0 && z > 0 && x < pine.map[0].length && z < pine.map.length).toBe(true)
  })
})

describe('snow scenery (owner: logs, snowmen, rock shapes, puddles, frozen waterfall, fog)', () => {
  it('has a piece for each', () => {
    const kinds = new Set(PIECES.flatMap((p) => (p.props ?? []).map((q) => q.kind)))
    for (const k of ['log', 'snowman', 'rock-round', 'rock-slab', 'rock-spire', 'rock-split', 'puddle', 'waterfall']) expect(kinds.has(k as never)).toBe(true)
    expect(PIECES.some((p) => p.fog)).toBe(true)
    for (const p of PIECES) for (const q of p.props ?? []) expect(q.x > 0 && q.z > 0 && q.x < p.map[0].length && q.z < p.map.length).toBe(true)
  })
  it('rock shapes differ', () => {
    const r = Object.values(ROCK_SHAPES).map((s) => s.sy / s.sx)
    expect(Math.max(...r) / Math.min(...r)).toBeGreaterThan(3)
  })
  it('scatters scenery in a level only deep in the drifts, varied and deterministic', () => {
    const props = propSpots(ICE_FIELD.map, 4)
    expect(props.length).toBeGreaterThan(5)
    expect(new Set(props.map((p) => p.kind)).size).toBeGreaterThan(3)
    for (const p of props) {
      expect(surfaceAt(ICE_FIELD.map, p.x, p.z)).toBe('drift')
      expect(distanceToWalkable(ICE_FIELD.map, p.x, p.z)).toBeGreaterThanOrEqual(1.3)
    }
    expect(propSpots(ICE_FIELD.map, 4)).toEqual(props)
    expect(props.some((p) => p.kind === 'waterfall')).toBe(false) // needs a cliff: pieces only
    expect(props.some((p) => p.kind === 'snowman')).toBe(false) // snowmen stand on the banks instead
  })
  it('puts about 5 snowmen on the banks of the ice, spread apart (owner)', () => {
    const map = ['##############', '#............#', '#............#', '##############', '#gggg_bbbbjjj#', '##############']
    const men = bankSnowmen(map)
    expect(men).toHaveLength(5)
    for (const m of men) {
      expect(surfaceAt(map, m.x, m.z)).toBe('drift')
      expect(distanceToWalkable(map, m.x, m.z)).toBeLessThan(1)
    }
    const d = Math.min(...men.flatMap((a, i) => men.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))))
    expect(d).toBeGreaterThan(2)
    expect(bankSnowmen(['#####', '#ggg#', '#####'])).toEqual([]) // no ice, no bank
  })
  it('walking paths: bricks, grass and festive snow are walkable ground', () => {
    expect(['b', 'g', 'j', 'M'].map((ch) => surfaceOf(ch))).toEqual(['bricks', 'grass', 'festive', 'bricks'])
    for (const ch of 'bgjM') expect(walkable(surfaceOf(ch))).toBe(true)
  })
})

describe('framing a prop piece (owner: the snowman was not centred)', () => {
  it('aims at the middle of the props, not the ground under them', () => {
    // a 1.7 m snowman standing on a 1.4 m drift
    const f = framePropPiece([4.5, 1.4, 4.5], [5.5, 3.1, 5.5])
    expect(f.target).toEqual([5, 2.25, 5])
  })
  it('stands back in proportion to the size, above and in front', () => {
    const small = framePropPiece([0, 0, 0], [1, 2, 1]), big = framePropPiece([0, 0, 0], [4, 2, 4])
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    expect(d(big.camera, big.target)).toBeGreaterThan(d(small.camera, small.target))
    expect(small.camera[1]).toBeGreaterThan(small.target[1])
    expect(small.camera[2]).toBeGreaterThan(small.target[2])
  })
})

describe('heightfield sampler (the ice games build big maps fast)', () => {
  it('gives heightAt\'s heights everywhere, in and round the map', () => {
    const map = ICE_FIELD.map, h = heightSampler(map)
    for (let i = 0; i < 1500; i++) {
      const x = noise2(i, 1, 4) * (map[0].length + 2) - 1, z = noise2(i, 2, 4) * (map.length + 2) - 1
      expect(h(x, z)).toBeCloseTo(heightAt(map, x, z), 9)
    }
  })
})
