// Of Fire and Fang step 6 review: the vampire's root follows one point of his body through a join the clips don't
// share a root for. Drag -> Kneel to feed: from the let-go crouch (hips ~0.5 m ahead of his root) straight into the
// drink (hips just behind it), the hips held where they are and carried on to where the drink puts his mouth on the
// body's neck. The grab: his hands held on the body's wrists while the release plays backward. Pure (x / z pairs),
// no allocation per frame.

export type XZ = { x: number; z: number }

/** Smoothstep on 0..1 (clamped). */
export function smooth(k: number): number { return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k) }

/**
 * Pins a point of the body (world x / z) to a spot that moves from `from` to `to` over `dur` s (smoothstep), starting
 * `delay` s in. Each frame `step` gives the root's correction: the spot minus where the point is now, eased in over
 * `ease` s so a pin begun a little off its point never jumps.
 */
export class RootPin {
  active = false
  private t = 0
  private fx = 0
  private fz = 0
  private tx = 0
  private tz = 0
  private dur = 0
  private ease = 0
  private delay = 0

  start(from: XZ, to: XZ, dur: number, ease = 0, delay = 0) {
    this.fx = from.x; this.fz = from.z; this.tx = to.x; this.tz = to.z
    this.dur = Math.max(1e-3, dur); this.ease = ease; this.delay = delay
    this.t = 0
    this.active = true
  }

  stop() { this.active = false }

  /** Where the pinned point should be `t` s after the start (the moving spot). */
  spotAt(t: number, out: XZ): XZ {
    const u = smooth((t - this.delay) / this.dur)
    out.x = this.fx + (this.tx - this.fx) * u
    out.z = this.fz + (this.tz - this.fz) * u
    return out
  }

  /** Advances `dt` and writes into `out` how far the root must move so `point` (where the pinned point is now, world)
   *  sits on the spot. Zero before `delay`; inactive once the spot has arrived and the pin has fully bitten. */
  step(dt: number, point: XZ, out: XZ): XZ {
    out.x = 0; out.z = 0
    if (!this.active) return out
    this.t += dt
    const into = this.t - this.delay
    if (into < 0) return out
    this.spotAt(this.t, out)
    const k = this.ease > 0 ? smooth(into / this.ease) : 1
    out.x = (out.x - point.x) * k
    out.z = (out.z - point.z) * k
    if (into >= Math.max(this.dur, this.ease)) this.active = false
    return out
  }
}
