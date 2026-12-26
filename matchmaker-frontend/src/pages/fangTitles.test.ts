// Of Fire and Fang titles (art brief "skills" 13): the atlas's cells and texts, and the rule that picks labels in a huddle.
import { describe, expect, it } from 'vitest'
import { TITLES, TITLE_ATLAS, TITLE_LOOK, drawTitleAtlas, pickTitles, titleBox, titleCell, type Box, type Titled } from './fangTitles'
import { ALL } from './menagerieLogic'

const VIEW = { w: 1280, h: 720 }, PHONE = { w: 375, h: 812 }
const clear = (a: Box, b: Box, by: number) => a.x0 - by > b.x1 || a.x1 + by < b.x0 || a.y0 - by > b.y1 || a.y1 + by < b.y0
const man = (id: number, x: number, y: number, o: Partial<Titled> = {}, phone = false): Titled => ({ id, box: titleBox(x, y, 60 + 10 * (id % 19), !!o.selected, phone), head: { x0: x - 6, y0: y, x1: x + 6, y1: y + 14 }, selected: false, d2: id, ...o })
const huddle = (n: number, phone = false, sel = -1) => { // n heads in a crowd at the view's middle
  const v = phone ? PHONE : VIEW
  return Array.from({ length: n }, (_, i) => man(i, v.w / 2 + Math.cos(i * 2.4) * 24 * Math.sqrt(i), v.h / 2 + Math.sin(i * 2.4) * 17 * Math.sqrt(i), i === sel ? { selected: true } : {}, phone)) }

describe('the title atlas', () => {
  it('has the 18 texts in 2 columns of 9 cells inside 512 x 256', () => {
    expect(TITLES).toHaveLength(18); expect(new Set(TITLES).size).toBe(18)
    expect(TITLES.slice(9)).toEqual(TITLES.slice(0, 9).map((t) => 'Master ' + t))
    const seen = new Set(TITLES.map((_, i) => { const c = titleCell(i); expect(c.x + c.w).toBeLessThanOrEqual(TITLE_ATLAS.w); expect(c.y + c.h).toBeLessThanOrEqual(TITLE_ATLAS.h); return `${c.x},${c.y}` }))
    expect(seen.size).toBe(18)
  })
  it('draws each text once over its dark edge in its own cell, narrowed when it would not fit', () => {
    const calls: [string, string, number, number, number][] = []
    const g = { clearRect() {}, measureText: (t: string) => ({ width: t.length * 14 }), strokeText: (t: string, x: number, y: number, m: number) => calls.push(['edge', t, x, y, m]), fillText: (t: string, x: number, y: number, m: number) => calls.push(['bone', t, x, y, m]) }
    const w = drawTitleAtlas(g as never)
    expect(calls).toHaveLength(36)
    TITLES.forEach((t, i) => { expect(calls[2 * i].slice(0, 2)).toEqual(['edge', t]); expect(calls[2 * i + 1].slice(0, 2)).toEqual(['bone', t]); expect(w[i]).toBeLessThanOrEqual(TITLE_ATLAS.cellW) })
    expect(Object.assign({}, g)).toMatchObject({ font: expect.stringMatching(/^bold 24px Georgia/), fillStyle: '#e4dac4', strokeStyle: '#0c0c0c', lineWidth: 4 })
  })
  it('puts a label 8 px over the head, selected 3 over its marker's top, 12 px text (11 on a phone)', () => {
    const b = titleBox(100, 200, 120, false, false), s = titleBox(100, 200, 120, true, false), p = titleBox(100, 200, 120, false, true)
    expect(b).toEqual({ x0: 70, y0: 178, x1: 130, y1: 192 }); expect(s.y1).toBe(197); expect((p.x1 - p.x0) / 120 * 24).toBeCloseTo(11)
  })
})

describe('which labels a huddle shows', () => {
  for (const [name, phone] of [['a desktop', false], ['a phone', true]] as const) it(`never more than the limit, none touching, on ${name}`, () => {
    const all = huddle(60, phone, 41), v = phone ? PHONE : VIEW, got = pickTitles(all, new Set(), v), boxes = got.map((i) => all[i].box)
    expect(got.length).toBeGreaterThan(3); expect(got.length).toBeLessThanOrEqual(phone ? TITLE_LOOK.phoneMax : TITLE_LOOK.max)
    expect(got[0]).toBe(41) // the selected one first
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(clear(a, b, 4)).toBe(true)))
    for (const i of got.slice(1)) expect(clear(all[i].box, all[41].head, 0)).toBe(true)
  })
  it('fills up to 12 (6 on a phone) when they stand apart, nearest first', () => {
    const row = Array.from({ length: 30 }, (_, i) => man(i, 150 + (i % 5) * 220, 60 + Math.floor(i / 5) * 60, { d2: 30 - i }))
    expect(pickTitles(row, new Set(), VIEW)).toEqual(Array.from({ length: 12 }, (_, i) => 29 - i))
    const thin = Array.from({ length: 12 }, (_, i) => man(i, 187, 60 + i * 60, {}, true)); expect(pickTitles(thin, new Set(), PHONE)).toHaveLength(6)
  })
  it('keeps a label that already shows over a nearer newcomer, so labels do not swap to and fro', () => {
    const a = man(1, 400, 300, { d2: 9 }), b = man(2, 404, 302, { d2: 1 })
    expect(pickTitles([a, b], new Set(), VIEW)).toEqual([2]); expect(pickTitles([a, b], new Set([1]), VIEW)).toEqual([1])
    expect(pickTitles([a, { ...b, selected: true }], new Set([1]), VIEW)[0]).toBe(2)
  })
  it('an unselected label gives way over a selected head, not over any other', () => {
    const under = man(1, 400, 300), over = { ...man(2, 400, 320), box: { x0: 380, y0: 300, x1: 420, y1: 312 } }
    expect(pickTitles([{ ...under, box: { x0: 0, y0: 0, x1: 9, y1: 9 } }, over], new Set(), VIEW)).toContain(2)
    expect(pickTitles([{ ...under, selected: true, box: { x0: 0, y0: 0, x1: 9, y1: 9 } }, over], new Set(), VIEW)).toEqual([1])
  })
  it('never leaves the play view, and does not depend on the order of the list', () => {
    expect(pickTitles([man(1, 5, 300), man(2, 600, 10), man(3, 600, 300)], new Set(), VIEW)).toEqual([3])
    const all = huddle(60); expect(pickTitles(all.slice().reverse(), new Set(), VIEW)).toEqual(pickTitles(all, new Set(), VIEW))
  })
})

it('the Menagerie offers titles on both villagers only, flagged on the man', () => {
  expect(ALL.filter((c) => c.titles).map((c) => c.id)).toEqual(['fang-worker', 'fang-worker-girl'])
  expect(ALL.filter((c) => c.review?.includes("Titles over a villager's head.")).map((c) => c.id)).toEqual(['fang-worker'])
})
