// Of Fire and Fang step 25 part A: the Stronghold's made-up corner yard (Wall run, "Corners") shows every join the game
// has, one of each kind the brief asks for, whichever way it is turned and in both materials. The joins' own tests (shut
// in every state, only where the server blocks): arcade-frontend/src/games/fangJoins.test.ts.
import { describe, expect, it } from 'vitest'
import { FANG_STATES } from './fangBuildings'
import { JOIN_TRIS, findJoins, joinTris } from './fangJoins'
import { cornerYard } from './fangYard'

const DIR = [[1, 0], [0, -1], [-1, 0], [0, 1]]
describe('the corner yard', () => {
  for (const turn of [0, 1, 2, 3]) it(`turn ${turn}: four corners, a T, a step and a gate against a wall, all joined, closed all round`, () => {
    const yard = cornerYard('wood', 'built', turn), js = findJoins(yard)
    expect(js.filter((j) => j.look.form === 'corner').length).toBe(5) // four corners (one of them the gate's) and the T
    expect(js.filter((j) => j.look.form === 'step').length).toBe(1)
    expect(js.some((j) => yard[j.id].kind === 'gate' && yard[j.to].kind === 'wall')).toBe(true)
    expect(new Set(js.map((j) => j.look.tier))).toEqual(new Set(['wood', 'stone']))
    // no way out: a flood over the 2 m cells from the middle never leaves the yard
    const cell = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`
    const wall = new Set(yard.flatMap((p) => [1, -1].map((s) => cell(p.x + s * DIR[p.f][0], p.z + s * DIR[p.f][1]))))
    expect(wall.size).toBe(yard.length * 2)
    const t = yard[13], beside = DIR[(t.f + 3) % 4], along = DIR[t.f] // from a cell beside the T
    const seen = new Set<string>(), todo = [[t.x + along[0] + 2 * beside[0], t.z + along[1] + 2 * beside[1]]]
    while (todo.length) {
      const [x, z] = todo.pop()!, k = cell(x, z)
      if (seen.has(k) || wall.has(k)) continue
      seen.add(k); expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(10)
      for (const [dx, dz] of DIR) todo.push([x + 2 * dx, z + 2 * dz])
    }
  })
  it('every tier and state: within the limits; none for footings and rubble', () => {
    for (const tier of ['wood', 'stone'] as const) for (const st of FANG_STATES) {
      const js = findJoins(cornerYard(tier, st))
      expect(js.length).toBe(st === 'site1' || st === 'rubble' ? 0 : 6)
      for (const j of js) expect(joinTris(j.look)).toBeLessThanOrEqual(JOIN_TRIS[j.look.form])
    }
  })
})
