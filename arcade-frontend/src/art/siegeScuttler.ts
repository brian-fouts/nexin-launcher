// The Scuttler of The Diggings (docs/art/nexin-siege.md "Bug Hunt"): its body in numbers, and what hangs loose on it:
// pincers, feelers, two shell slabs, head and rear, all on springs. How it moves: siegeCreatureMotion.ts.
import { SCUTTLER } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, Spring, clamp, wrap, type CreatureKind, type CreatureRig } from './siegeCreatureMotion'

export const SCUTTLER_KIND: CreatureKind = {
  graph: SCUTTLER, channels: 19, legs: 6, leg0: 10, rearLeg: 4,
  group: [0, 1, 1, 0, 0, 1], // three and three
  inward: [1, -1, 1, -1, -1, 1], legIn: 0.78, legOut: 1.05, oval: [0.245, 0.40], near: 0.2, far: 0.52, soft: 0.1,
  footV: (v) => 8 + 1.35 * v,
  cadence: (v) => (v < 2 ? 1.7 + 0.6 * v : v < 7 ? 2.9 + 0.42 * (v - 2) : Math.min(6.4, v / 1.4)), // 1.23 m a round at its 5.25 m/s
  run: 3.4, fast: 5.15, strike: ['crouch', 'hop_bite', 'settle'], at: 0.13,
  held: ['hop_bite', 'settle', 'climb_out', 'gnaw'], aim: { crouch: 11 }, hard: 2, sink: 0.34, drop: 0.37,
}
/** m: the pincers, drawn in under the head; rad: wide open */
const JAW_IN = 0.165, JAW_WIDE = 0.62
const JAW = 11, FP = 12, FS = 13, FD = 14, SA = 15, SB = 16, SPLIT = 17, JOUT = 18
const JAW_L = 4, FEEL_L = 6, SLAB_A = 8, SLAB_B = 9

export class ScuttlerMotion extends CreatureMotion {
  private sFp = new Spring(); private sFl = new Spring(); private sFr = new Spring(); private sRy = new Spring(); private sRp = new Spring(); private sHy = new Spring(); private sA = new Spring(); private sB = new Spring()
  constructor(rig: CreatureRig, seed = 0) { super(rig, seed); this.reset(0, 0, 0) }
  protected looseReset(): void { for (const s of [this.sFp, this.sFl, this.sFr, this.sRy, this.sRp, this.sHy, this.sA, this.sB]) s.reset() }
  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, J = c[JAW] * JAW_WIDE, ji = -JAW_IN * (1 - c[JOUT]), sp = c[SPLIT]
    const rp = this.sRp.step(c[RP], dt, 26, 0.45, this.ay * 0.9), ry = this.sRy.step(c[RY] - clamp(this.om * 0.055, -0.4, 0.4), dt, 17, 0.42), hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.45 * live + this.om * 0.03, -0.75, 0.75), dt, 24, 0.7)
    const fp = this.sFp.step(c[FP], dt, 15, 0.30, -this.ay * 2.4 - af * 1.2), fl = this.sFl.step(c[FS] + c[FD] - this.om * 0.08, dt, 14, 0.30), fr = this.sFr.step(c[FS] - c[FD] + this.om * 0.08, dt, 14, 0.30)
    const a = Math.max(-0.03, this.sA.step(c[SA], dt, 24, 0.28, -this.ay * 1.4)), b = Math.max(-0.03, this.sB.step(c[SB], dt, 21, 0.26, -this.ay * 1.8))
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0)
    this.bone(HEAD, BODY, c[HP], hy, c[HR], 0, 0, 0)
    this.bone(JAW_L, HEAD, 0, J, 0, 0, 0, ji); this.bone(JAW_L + 1, HEAD, 0, -J, 0, 0, 0, ji)
    this.bone(FEEL_L, HEAD, -fp, fl, 0, 0, 0, 0); this.bone(FEEL_L + 1, HEAD, -fp, -fr, 0, 0, 0, 0)
    this.bone(SLAB_A, BODY, a + sp * 0.10, sp * 0.16, sp * -0.20, sp * 0.045, sp * 0.012, sp * 0.055) // the slabs turn about their front edge: the back of them lifts
    this.bone(SLAB_B, REAR, b + sp * 0.06, sp * -0.22, sp * 0.16, sp * -0.055, sp * -0.015, sp * -0.060)
  }
}
