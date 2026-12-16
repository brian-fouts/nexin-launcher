// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type * as THREE from 'three'
import { FangLand, fernClump, rootPlate } from './fangLand'
import { BUDGET, FAR_LOD_M } from './fangLogic'
import { buildBirch, buildOak, buildSpruce, tris } from './fangTrees'
import type { FangKind } from './terrainLogic'

// The pieces are built without a GPU: the far trees bake only once the photos arrive, which never happens here.
const renderer = {} as THREE.WebGLRenderer
const KINDS: FangKind[] = ['ground', 'trees', 'forest', 'deadwood', 'river', 'palisade', 'hollow', 'crypt', 'deepwood', 'resources']
const NEAR = { spruce: tris(buildSpruce(7, 17).trunk) + tris(buildSpruce(7, 17).leaves), oak: tris(buildOak(11, 14).trunk) + tris(buildOak(11, 14).leaves), birch: tris(buildBirch(5, 12).trunk) + tris(buildBirch(5, 12).leaves) }

/** What a piece draws from its opening camera: ground, props, near trees (< 60 m) and 4-triangle far trees. */
function pieceTriangles(kind: FangKind) {
  const land = new FangLand(kind, renderer)
  const { ground, props } = land.stats()
  const [cx, , cz] = land.view.camera
  let trees = 0, near = 0
  for (const s of land.spots) {
    const isNear = !s.far && Math.hypot(s.x - cx, s.z - cz) <= FAR_LOD_M
    trees += isNear ? NEAR[s.kind] : 4
    if (isNear) near++
  }
  land.dispose()
  return { ground, props, trees, near, total: ground + props + trees }
}

describe('Of Fire and Fang pieces: triangles from the opening camera (cto R2)', () => {
  it.each(KINDS)('%s: ground <= 80k, the rest of the piece small', (kind) => {
    const t = pieceTriangles(kind)
    console.log(`fang-${kind}: ground ${t.ground}, props ${t.props}, trees ${t.trees} (${t.near} near), total ${t.total}`)
    expect(t.ground).toBeLessThanOrEqual(80_000)
    expect(t.props).toBeLessThanOrEqual(25_000)
    expect(t.total).toBeLessThanOrEqual(160_000)
  })
  it('a bracken clump is 9 bent fronds (72 triangles); the root plate is one ragged disc', () => {
    expect(tris(fernClump(3))).toBe(72)
    expect(tris(rootPlate(2.5, 0.75, 7))).toBeLessThanOrEqual(BUDGET.treeNear)
  })
})
