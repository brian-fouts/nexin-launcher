// The Moundjaw of The Diggings (docs/art/nexin-siege.md "Bug Hunt"): its body in numbers, two jaws that are the halves of its
// head, and when it is under the earth, warns, strikes and comes up. How it moves: siegeCreatureMotion.ts; the earth: siegeMounds.ts.
import { MOUNDJAW } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, STAND, Spring, clamp, wrap, type CreatureKind, type CreatureOrders, type CreatureRig } from './siegeCreatureMotion'

export const MOUNDJAW_KIND: CreatureKind = {
  graph: MOUNDJAW, channels: 17, legs: 6, leg0: 10, rearLeg: 4,
  high: [1.5, 1.5, 1, 1, 1, 1], // the hands are lifted higher, and slap
  group: [0, 1, 1, 0, 0, 1], inward: [1, -1, 1, -1, -1, 1], legIn: 0.78, legOut: 1.05, oval: [0.30, 0.62], near: 0.2, far: 0.46, soft: 0.06,
  footV: (v) => 8 + 1.35 * v,
  cadence: (v) => (v < 1.5 ? 1.1 + 0.8 * v : v < 5 ? 2.3 + 0.533 * (v - 1.5) : Math.min(4.6, v / 1.2)), // 1.1 m a round at its 3.75 m/s
  run: 2.5, fast: 3.65, strike: ['bulge', 'burst_snap', 'lie_open'], at: 0.14,
  held: ['dig_in', 'bulge', 'burst_snap', 'lie_open', 'surface', 'climb_out'], hard: 1.9, curls: true, sink: 0.62, drop: 0.46,
}
/** rad: the clamp wide open. m: where its head goes into the earth, ahead of its middle */
const JAW_WIDE = 0.74
export const DIG_AHEAD = 0.52
const JAW = 11, FP = 12, FS = 13, SA = 14, SB = 15, SPLIT = 16
const JAW_L = 4, TAIL_L = 6, SLAB_A = 8, SLAB_B = 9

/** s it stays up once it had to come up without a strike */
export const UP_S = 2

export class MoundjawMotion extends CreatureMotion {
  private sRp = new Spring(); private sRy = new Spring(); private sHy = new Spring(); private sJ = new Spring(); private sA = new Spring(); private sB = new Spring(); private sFp = new Spring(); private sFl = new Spring(); private sFr = new Spring()
  private fresh = true
  constructor(rig: CreatureRig, seed = 0) { super(rig, seed); this.reset(0, 0, 0) }
  protected looseReset(): void { this.fresh = true }
  /** nothing of it is above the ground */
  override get below(): boolean { return this.state === 'under' || this.state === 'bulge' }
  /** it is under the earth now, without having dug itself in (the page first hears of it there) */
  sunk(): void { this.fsm.snap(this.graph.ids.under, this.clock); this.begin() }

  /** when it last came up without a strike: it stays up UP_S at least, whatever it is told */
  private rose = -9
  protected goal(name: string, v: number, along: number, go: boolean, off: number, o: CreatureOrders): string {
    if (name === 'surface') this.rose = this.clock
    if (name === 'bulge' || name === 'burst_snap') return 'lie_open' // once the earth lifts it runs to its end
    if (name === 'lie_open') { this.striking = false; if (this.t < this.rig.clips.clips.lie_open.dur - 1e-6) return 'lie_open' }
    if (this.striking && name === 'under') return 'lie_open'
    if (name === 'under') return o.under ? 'under' : 'surface'
    if (name === 'dig_in') return 'under'
    if (this.clock - this.rose < UP_S) return super.goal(name, v, along, go, off, { ...o, under: false })
    if (o.under || this.striking) return v > STAND && name !== 'lie_open' ? 'brake' : 'under' // it strikes from below only
    return super.goal(name, v, along, go, off, o)
  }

  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, sp = c[SPLIT]
    if (this.fresh) { this.fresh = false; for (const [s, j] of [[this.sRp, RP], [this.sRy, RY], [this.sHy, HY], [this.sA, SA], [this.sB, SB], [this.sFp, FP], [this.sFl, FS], [this.sFr, FS]] as const) s.reset(c[j]); this.sJ.reset() }
    // the soft rear is heavy: it is late in every turn and bounces after every step
    const rp = clamp(this.sRp.step(c[RP], dt, 19, 0.34, this.ay * 1.1), -0.5, 0.5), ry = this.sRy.step(c[RY] - clamp(this.om * 0.075, -0.45, 0.45), dt, 14, 0.38)
    const hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.35 * live + this.om * 0.02, -0.55, 0.55), dt, 20, 0.7)
    const jaw = Math.max(-0.02, c[JAW] + clamp(this.sJ.step(0, dt, 30, 0.35, this.ay * 0.35), -0.06, 0.06)) * JAW_WIDE // shut exactly when the clip shuts it; each step jars it a little
    const fp = this.sFp.step(c[FP], dt, 13, 0.3, -this.ay * 2 - af), fl = this.sFl.step(c[FS] - this.om * 0.1, dt, 12, 0.3), fr = this.sFr.step(c[FS] + this.om * 0.1, dt, 12, 0.3)
    const a = Math.max(-0.02, this.sA.step(c[SA], dt, 24, 0.3, -this.ay * 1.0)), b = Math.max(-0.02, this.sB.step(c[SB], dt, 20, 0.26, -this.ay * 1.6))
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0)
    this.bone(HEAD, BODY, c[HP], hy, c[HR], 0, 0, 0)
    this.bone(JAW_L, HEAD, 0, jaw, 0, 0, 0, 0); this.bone(JAW_L + 1, HEAD, 0, -jaw, 0, 0, 0, 0)
    this.bone(TAIL_L, REAR, fp, -fl, 0, 0, 0, 0); this.bone(TAIL_L + 1, REAR, fp, fr, 0, 0, 0, 0)
    this.bone(SLAB_A, BODY, a + sp * 0.06, sp * 0.10, sp * -0.10, sp * 0.03, sp * 0.02, sp * 0.03)
    this.bone(SLAB_B, REAR, b + sp * 0.10, sp * -0.16, sp * 0.12, sp * -0.05, sp * 0.01, sp * -0.05)
  }
}
