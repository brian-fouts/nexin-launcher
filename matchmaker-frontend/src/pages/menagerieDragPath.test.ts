// The travelling drag's path (feedback 2026-12-19 step 3, cto FB9 / FB12, art brief 12.1): speed, a closed lap, the F6
// turn cap, a scratch written in place, and the planted foot's slide on the corners with today's hide-drag.
import { describe, expect, it } from 'vitest'
import feet from './menagerieDragFeet.json'
import { DRAG_PATH, DRAG_SPEED, DRAG_TURN_DPS, DragPath, DragTravel, type PathAt } from './menagerieDragPath'
import { DRAG } from './fangDragMath'

const DT = 1 / 60
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

describe('the drag path (cto FB9)', () => {
  it('the speed and turn cap are the game\'s (fangDragMath: equal to fang_vampire.py, test_shared_art.sh)', () => {
    expect(DRAG_SPEED).toBe(1.0)
    expect(DRAG_TURN_DPS).toBe(270)
    expect(DRAG.native).toBe(DRAG_SPEED)
  })

  it('walks DRAG_SPEED x rate x T (+-2%) at any rate', () => {
    for (const rate of [1, 0.8, 1.25]) {
      const t = new DragTravel(), p: PathAt = { x: 0, z: 0, facing: 0 }
      t.anchor(3, -2, 0.7)
      let walked = 0, px = 3, pz = -2
      const T = 50
      for (let i = 0; i < T / DT; i++) { t.step(DT, rate, p); walked += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z }
      expect(Math.abs(walked - DRAG_SPEED * rate * T) / (DRAG_SPEED * rate * T)).toBeLessThan(0.02)
    }
  })

  it('is closed: position(0) = position(L) within 1 cm, facing equal mod 2 pi; starts where he stands, facing his way', () => {
    const path = new DragPath(), a: PathAt = { x: 0, z: 0, facing: 0 }, b: PathAt = { x: 0, z: 0, facing: 0 }
    path.at(0, a); path.at(path.length, b)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.01)
    expect(Math.abs(wrap(a.facing - b.facing))).toBeLessThan(1e-9)
    path.at(path.length - 1e-6, b)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.01)
    expect(path.length).toBeCloseTo(2 * (DRAG_PATH.long + DRAG_PATH.short) + 2 * Math.PI * DRAG_PATH.r, 6)
    const t = new DragTravel(), p: PathAt = { x: 0, z: 0, facing: 0 }
    t.anchor(1.5, 4, -2)
    t.place(p)
    expect([p.x, p.z]).toEqual([1.5, 4]) // root jump 0
    expect(wrap(p.facing + 2)).toBeCloseTo(0, 9)
    t.step(0.5, 1, p) // backward: away from where he faces
    expect((p.x - 1.5) * Math.sin(-2) + (p.z - 4) * Math.cos(-2)).toBeCloseTo(-0.5, 6)
  })

  it('never turns faster than the F6 cap, nor jumps, at every frame of two laps', () => {
    const t = new DragTravel(), p: PathAt = { x: 0, z: 0, facing: 0 }
    t.anchor(0, 0, 0)
    t.place(p)
    let h = p.facing, x = p.x, z = p.z, maxDps = 0
    for (let i = 0; i < 2 * t.path.length / DRAG_SPEED / DT; i++) {
      t.step(DT, 1, p)
      maxDps = Math.max(maxDps, Math.abs(wrap(p.facing - h)) / DT * 180 / Math.PI)
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(DRAG_SPEED * DT * 1.01)
      h = p.facing; x = p.x; z = p.z
    }
    expect(maxDps).toBeLessThanOrEqual(DRAG_TURN_DPS)
    expect(maxDps).toBeCloseTo(t.path.turnDps(DRAG_SPEED), 1) // ~12 deg/s on the corners
  })

  it('writes into the caller\'s scratch (no object per call) and finds its segment from a cursor', () => {
    const path = new DragPath(), out: PathAt = { x: 0, z: 0, facing: 0 }
    expect(path.at(3.3, out)).toBe(out)
    const t = new DragTravel()
    expect(t.step(DT, 1, out)).toBe(out)
    // back to the start (a re-anchor) after a lap: the cursor resets
    path.at(path.length * 0.9, out); const late = { ...out }
    path.at(0.1, out)
    expect(out.z).toBeCloseTo(-0.1, 9)
    path.at(path.length * 0.9, out)
    expect(out).toEqual(late)
  })
})

type Feet = { seconds: number; fps: number; left: number[][]; right: number[][] }
const F = feet as unknown as Feet

/** The turn's share of each stance's slide (m): the planted foot's world path on the real lap minus where it would be had
 *  the heading stayed as it was at touch-down (the same stride, walked straight). Also the whole slide (the stride's own
 *  mismatch with 1.0 m/s, step 5's to fix). Planted: within 2 cm of the foot's lowest height in the loop. */
function slide(path: DragPath, turn = 1) {
  const n = F.left.length, step = 1 / F.fps, out: PathAt = { x: 0, z: 0, facing: 0 }
  let corner = 0, whole = 0, cornerStances = 0
  for (const foot of [F.left, F.right]) {
    const low = Math.min(...foot.map((f) => f[1]))
    const planted = (i: number) => foot[((i % n) + n) % n][1] <= low + 0.02
    const laps = Math.ceil(path.length / DRAG_SPEED / step)
    for (let i0 = 0; i0 < laps; i0++) {
      if (!planted(i0) || planted(i0 - 1)) continue // touch-down frames
      path.at(DRAG_SPEED * i0 * step, out)
      const x0 = turn * out.x, z0 = out.z, h0 = turn * out.facing // turn -1: mirrored in x (the other way round)
      let ex = 0, sl = 0, sx = 0, sz = 0, curved = false
      for (let j = 0; planted(i0 + j); j++) {
        const s = DRAG_SPEED * (i0 + j) * step, f = foot[(i0 + j) % n]
        path.at(s, out)
        curved ||= path.onCorner(s)
        const h = turn * out.facing, c = Math.cos(h), sn = Math.sin(h)
        const wx = turn * out.x + f[0] * c + f[2] * sn, wz = out.z - f[0] * sn + f[2] * c
        // straight on from touch-down: backward along -facing at the same speed
        const u = DRAG_SPEED * j * step, c0 = Math.cos(h0), s0 = Math.sin(h0)
        const bx = x0 - Math.sin(h0) * u + f[0] * c0 + f[2] * s0, bz = z0 - Math.cos(h0) * u - f[0] * s0 + f[2] * c0
        if (j === 0) { sx = wx; sz = wz }
        ex = Math.max(ex, Math.hypot(wx - bx, wz - bz))
        sl = Math.max(sl, Math.hypot(wx - sx, wz - sz))
      }
      if (curved) cornerStances++
      corner = Math.max(corner, ex); whole = Math.max(whole, sl)
    }
  }
  return { corner, whole, cornerStances }
}

describe('the planted foot on the corners (art brief 12.1, cto FB12: today\'s hide-drag, DRAG_SPEED)', () => {
  it('on the straights the planted foot holds: the stride matches DRAG_SPEED to <= 2 cm a stance (art brief 12.2, step 5)', () => {
    for (const turn of [1, -1]) expect(slide(new DragPath(), turn).whole, `turn ${turn}`).toBeLessThanOrEqual(0.02) // corners included
  })

  it('the fixture is the drag clip at the Menagerie height, both feet, a full loop', () => {
    expect(F.seconds).toBeCloseTo(1.267, 2) // the loop, no duplicated first frame (art brief 12.2)
    expect(F.left.length).toBe(Math.round(F.seconds * F.fps))
    expect(F.right.length).toBe(F.left.length)
  })

  it(`turns add <= 2 cm to any stance at r = ${DRAG_PATH.r} m (either way round); a 1.5 m corner would add > 5 cm`, () => {
    const path = new DragPath()
    for (const turn of [1, -1]) {
      const r = slide(path, turn)
      expect(r.cornerStances).toBeGreaterThan(10)
      expect(r.corner, `turn ${turn}`).toBeLessThanOrEqual(0.02)
    }
    expect(slide(new DragPath(DRAG_PATH.long, DRAG_PATH.short, 1.5)).corner).toBeGreaterThan(0.05) // why the radius is wide
    expect(slide(new DragPath(DRAG_PATH.long, DRAG_PATH.short, DRAG_PATH.r - 0.25), -1).corner).toBeGreaterThan(0.02) // the smallest that passes (0.25 m steps)
  })
})
