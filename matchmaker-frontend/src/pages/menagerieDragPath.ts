// The Menagerie's travelling drag (feedback 2026-12-19 step 3, c11f1f2e; art brief docs/art/of-fire-and-fang.md 12.1,
// cto FB9): "Drag body" walks the vampire backward round a closed rounded rectangle at the clip's native speed, the
// body at his hands, until another button. The path is built once (arc lengths precomputed); a position by distance is
// written into a caller-owned scratch with an O(1) segment lookup (a cursor that only moves on), no allocation.
//
// Corner radius (brief 12.1): chosen by the measured foot slide, not the view. On a corner the planted foot is carried
// round the root by the turn; with today's hide-drag (stances ~0.75 s, the planted foot up to 0.4 m ahead of or behind
// the root) the turn's share of the slide is 5.5-6.1 cm at r = 1.5 m, 2.2-2.3 cm at 3.75 m, 2.1 cm at 4.25 m and 1.9 cm at
// 4.5 m (worse way round; menagerieDragFeet.json from scripts/drag-feet.mjs, measured in menagerieDragPath.test.ts).
// 4.5 m is the smallest radius (0.25 m steps) at <= 2 cm: a lap of ~34 m, ~34 s, turning 12.7 deg/s (the F6 cap,
// DRAG_TURN_DPS, is never reached). The Menagerie camera follows him round. (The rest of today's slide, ~7 cm on the
// straights, is the clip's stride against 1.0 m/s: step 5 re-bakes it.)
import { DRAG_SPEED, DRAG_TURN_DPS } from './fangDragMath'

export { DRAG_SPEED, DRAG_TURN_DPS }

/** The loop: straights of `long` and `short` m between four quarter turns of radius `r` m (brief 12.1: 2 m and 1 m). */
export const DRAG_PATH = { long: 2, short: 1, r: 4.5 } as const

/** Where he is on the path: x / z in the start frame (he faces +z at the start and walks toward -z), `facing` his
 *  heading (radians, 0 = +z: he faces back along the path, toward the body he pulls). */
export type PathAt = { x: number; z: number; facing: number }

type Seg = { s0: number; len: number; x: number; z: number; th: number; k: number }

/** A closed path of straights and arcs, measured once. `th` is the heading he moves along (backward: facing + pi). */
export class DragPath {
  readonly length: number
  private segs: Seg[] = []
  private cur = 0

  constructor(long: number = DRAG_PATH.long, short: number = DRAG_PATH.short, readonly r: number = DRAG_PATH.r) {
    let x = 0, z = 0, th = Math.PI, s = 0
    const k = 1 / r, quarter = Math.PI / 2
    for (const len of [long, short, long, short]) {
      this.segs.push({ s0: s, len, x, z, th, k: 0 })
      x += Math.sin(th) * len; z += Math.cos(th) * len; s += len
      this.segs.push({ s0: s, len: quarter * r, x, z, th, k })
      const th1 = th + quarter
      x += (Math.cos(th) - Math.cos(th1)) / k; z += (Math.sin(th1) - Math.sin(th)) / k
      th = th1; s += quarter * r
    }
    this.length = s
  }

  /** The turn rate (deg/s) at `speed` m/s on the corners. */
  turnDps(speed: number): number { return speed / this.r * 180 / Math.PI }

  /** Whether distance `s` (any, wraps) is on a corner. */
  onCorner(s: number): boolean { return this.seg(s).k !== 0 }

  /** Distance `s` (m, wraps round the lap) into `out`. */
  at(s: number, out: PathAt): PathAt {
    const g = this.seg(s), u = this.wrapped - g.s0
    if (g.k === 0) {
      out.x = g.x + Math.sin(g.th) * u; out.z = g.z + Math.cos(g.th) * u
      out.facing = g.th + Math.PI
    } else {
      const th = g.th + g.k * u
      out.x = g.x + (Math.cos(g.th) - Math.cos(th)) / g.k; out.z = g.z + (Math.sin(th) - Math.sin(g.th)) / g.k
      out.facing = th + Math.PI
    }
    out.facing = Math.atan2(Math.sin(out.facing), Math.cos(out.facing))
    return out
  }

  private wrapped = 0
  /** The segment at `s`: from the cursor, moving on (or back to the start when `s` went back): O(1) per frame. */
  private seg(s: number): Seg {
    const L = this.length
    const w = this.wrapped = ((s % L) + L) % L
    const n = this.segs.length
    let i = this.cur
    if (w < this.segs[i].s0) i = 0
    while (i < n - 1 && w >= this.segs[i].s0 + this.segs[i].len) i++
    this.cur = i
    return this.segs[i]
  }
}

/** The travelling drag on one actor: the path re-anchored where he stands each time Drag body starts. */
export class DragTravel {
  readonly path = new DragPath()
  /** metres walked since the start */
  s = 0
  private ax = 0
  private az = 0
  private ah = 0
  private p: PathAt = { x: 0, z: 0, facing: 0 }

  /** Starts the lap here: at (x, z), facing `heading` (radians, 0 = +z). */
  anchor(x: number, z: number, heading: number) { this.ax = x; this.az = z; this.ah = heading; this.s = 0 }

  /** Walks on `dt` s at `rate` (the clip's playback rate) and writes his place and heading into `out`. */
  step(dt: number, rate: number, out: PathAt): PathAt {
    this.s += DRAG_SPEED * rate * dt
    return this.place(out)
  }

  /** Where he is now (world x / z, heading) into `out`. */
  place(out: PathAt): PathAt {
    const p = this.path.at(this.s, this.p), c = Math.cos(this.ah), sn = Math.sin(this.ah)
    out.x = this.ax + p.x * c + p.z * sn
    out.z = this.az + p.z * c - p.x * sn
    out.facing = this.ah + p.facing
    return out
  }
}

/** The F6 turn cap in radians per second (the path never asks for more). */
export const TURN_CAP_RAD = DRAG_TURN_DPS * Math.PI / 180
