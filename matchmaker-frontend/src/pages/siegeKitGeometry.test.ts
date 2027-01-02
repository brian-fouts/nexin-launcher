// Nexin Siege's base kit: walls join with no gap or overlap, cover and kerbs keep the sizes that keep soldiers visible
// (docs/art/nexin-siege.md "Walls never hide a soldier unfairly", checks 6 and 13).
import { describe, expect, it } from 'vitest'
import { COVER_H, FLAG_AT, KERB_D, KERB_H, MATS, PROP_SIZE, ROOM, ROOM_AT, ROOM_PROPS, WALL_H, bodyOf, buildBase, buildRoom, heights, kerbOnly, layPlates, newKit, PLATES, prop, type Plan } from './siegeKitGeometry'

const R = 5
describe('walls', () => {
  it('join: where two wall cells touch, both bodies meet over the same width', () => {
    const shapes: Plan[] = [ROOM, ['###', '#.#', '###'], ['.#.', '###', '.#.'], ['..#', '###', '#..'], ['##', '##'], ['#', '#', '#'], ['####']]
    for (const p of shapes) for (let z = 0; z < p.length; z++) for (let x = 0; x < p[z].length; x++) {
      if (p[z][x] !== '#' || kerbOnly(p, x, z)) continue
      const a = bodyOf(p, x, z)
      if (p[z][x + 1] === '#') { const b = bodyOf(p, x + 1, z), e = [0, 1, 2, 3, 4].map((i) => a[i * R + 4]), w = [0, 1, 2, 3, 4].map((i) => b[i * R]); expect(e).toEqual(w); expect(e.some(Boolean)).toBe(true) }
      if (p[z + 1]?.[x] === '#') { const b = bodyOf(p, x, z + 1); const s = a.slice(20).map((v, i) => v && b[i]); expect(s.some(Boolean), `${x},${z}`).toBe(true); expect(b.slice(0, 5).every((v, i) => !v || a[20 + i])).toBe(true) }
    }
  })
  it('fill their whole cell, so you stop where the wall is drawn', () => {
    const { w, h } = heights(ROOM)
    ROOM.forEach((row, z) => [...row].forEach((c, x) => { for (let b = 0; b < R; b++) for (let a = 0; a < R; a++) expect(h[(z * R + b) * w + x * R + a] > 0).toBe(c === '#') }))
  })
  it('have a kerb 0.6 m deep and 0.3 m high on every open north side', () => {
    const { w, h } = heights(ROOM)
    ROOM.forEach((row, z) => [...row].forEach((c, x) => {
      if (c !== '#' || z === 0 || ROOM[z - 1][x] === '#' || ROOM[z - 1][x] === '=') return
      for (let b = 0; b < KERB_D * R; b++) for (let a = 1; a <= 3; a++) expect(h[(z * R + b) * w + x * R + a]).toBe(KERB_H)
    }))
  })
  it('start as kerb for a metre south of a doorway, so nobody in the doorway is hidden', () => {
    const { w, h } = heights(ROOM), x = 17, door = 9
    expect([ROOM[door][x], ROOM[door + 1][x], ROOM[door + 2][x]]).toEqual(['=', '#', '#'])
    for (let b = 0; b < R; b++) for (let a = 0; a < R; a++) expect(h[((door + 1) * R + b) * w + x * R + a]).toBe(KERB_H)
    expect(h[(door + 2) * R * w + x * R + 2]).toBe(WALL_H)
    // whatever the kit draws there (the post too): from the camera it covers a body 0.3 m from the kerb to the shin at most
    const k = buildBase(newKit(), ROOM, []).steel, feet = door + 1 - 0.3
    let top = 0
    for (let i = 0; i < k.pos.length; i += 3) if (k.pos[i] > x + 0.1 && k.pos[i] < x + 0.9 && k.pos[i + 2] > door + 1 && k.pos[i + 2] < door + 3) top = Math.max(top, k.pos[i + 1] - (k.pos[i + 2] - feet) * Math.tan(Math.PI / 3))
    expect(top).toBeLessThan(0.45)
    expect(kerbOnly(['#', '=', '#', '#'], 0, 2)).toBe(true)
    expect(kerbOnly([' # ', ' = ', '###'], 1, 2)).toBe(false) // an east-west wall has its own kerb already
  })
  it('hide a soldier pressed against them no higher than mid-thigh from the camera', () => {
    const from = KERB_D + 0.3, hidden = WALL_H - from * Math.tan(Math.PI / 3) // he stands 0.3 m off the kerb
    expect(hidden).toBeLessThan(0.8)
    expect(COVER_H - 0.3 * Math.tan(Math.PI / 3)).toBeLessThan(0.8)
  })
})

describe('the room', () => {
  const k = buildRoom()
  it('stands every piece of furniture on its own low-cover cells, and leaves none empty', () => {
    const left = new Set<string>()
    ROOM.forEach((row, z) => [...row].forEach((c, x) => { if (c === 'o') left.add(`${x},${z}`) }))
    for (const o of ROOM_PROPS) { const [w, d] = PROP_SIZE[o.kind]; for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) expect(left.delete(`${o.x + x},${o.z + z}`), `${o.kind} at ${o.x},${o.z}`).toBe(true) }
    expect([...left]).toEqual([])
  })
  it('keeps furniture inside its cells and no higher than cover', () => {
    for (const kind of Object.keys(PROP_SIZE) as (keyof typeof PROP_SIZE)[]) {
      const q = newKit(); prop(q, { kind, x: 0, z: 0 }, 0, 0)
      const [w, d] = PROP_SIZE[kind], P = [...q.steel.pos, ...q.glow.pos]
      for (let i = 0; i < P.length; i += 3) { expect(P[i]).toBeGreaterThan(-0.05); expect(P[i]).toBeLessThan(w + 0.05); expect(P[i + 1]).toBeLessThan(COVER_H + 0.05); expect(P[i + 2]).toBeGreaterThan(-0.05); expect(P[i + 2]).toBeLessThan(d + 0.05) }
    }
  })
  it('covers the floor once with plates that stay in one colour and never repeat side by side', () => {
    const on = new Map<string, number>(), plates = layPlates(ROOM)
    plates.forEach((o, i) => {
      const [, , w, d] = PLATES[o.slot]
      expect(o.turn % 2 ? [d, w] : [w, d]).toEqual([o.w, o.d])
      for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) { expect(on.has(`${x},${z}`)).toBe(false); on.set(`${x},${z}`, i) }
      const floor = new Set(ROOM.slice(o.z, o.z + o.d).flatMap((r) => [...r.slice(o.x, o.x + o.w)]).filter((c) => '.,;'.includes(c)))
      expect(floor.size).toBeLessThan(2)
    })
    ROOM.forEach((row, z) => [...row].forEach((c, x) => expect(on.has(`${x},${z}`)).toBe(c !== ' ')))
    // no 8 m (or any other) repeat: shifted by any distance up to 12 m, few plates match themselves
    const sig = (x: number, z: number) => { const o = plates[on.get(`${x},${z}`) ?? -1]; return o && `${o.slot},${o.turn},${x - o.x},${z - o.z}` }
    for (let s = 2; s <= 12; s++) { let same = 0, n = 0; for (let z = 1; z < 16; z++) for (let x = 1; x + s < 17; x++) { n++; if (sig(x, z) === sig(x + s, z)) same++ } expect(same / n).toBeLessThan(0.2) }
    const sheet = new Uint8Array(64)
    for (const [x, y, w, h] of PLATES) for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) sheet[b * 8 + a]++
    expect(sheet.every((v) => v === 1)).toBe(true)
  })
  it('has doorways four metres wide and a free place for the flag', () => {
    for (const run of ROOM.join('|').match(/=+/g)!) expect([1, 4]).toContain(run.length)
    for (let c = 0; c < ROOM[0].length; c++) for (const run of ROOM.map((r) => r[c] ?? ' ').join('').match(/=+/g) ?? []) expect([1, 4]).toContain(run.length)
    expect(ROOM[Math.floor(FLAG_AT.z - ROOM_AT.z)][Math.floor(FLAG_AT.x - ROOM_AT.x)]).toBe('.')
  })
  it('stays inside the frame budget and has sound triangles facing out', () => {
    const t = MATS.reduce((s, m) => s + k[m].tris, 0)
    expect(t).toBeLessThan(90_000) // of 300k on screen
    for (const m of MATS) {
      const g = k[m]
      expect(g.nor.length).toBe(g.pos.length); expect(g.col.length).toBe(g.pos.length); expect(g.uv.length * 3).toBe(g.pos.length * 2)
      expect(g.pos.every(Number.isFinite) && g.nor.every(Number.isFinite) && g.col.every((v) => v >= 0)).toBe(true)
    }
    const b = buildBase(newKit(), ['###'], []).steel // one wall: every top faces up, the camera's side faces south
    let up = 0, south = 0
    for (let i = 0; i < b.nor.length; i += 9) { if (b.nor[i + 1] > 0.99) up++; if (b.nor[i + 2] > 0.99) south++; expect(b.nor[i + 1]).toBeGreaterThan(-0.6) }
    expect(up).toBeGreaterThan(0); expect(south).toBeGreaterThan(0)
  })
})
