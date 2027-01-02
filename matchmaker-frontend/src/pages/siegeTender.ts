// The Tender of The Diggings (docs/art/nexin-siege.md "Bug Hunt"): a low dome on four short legs, and four feathered arms
// that never stop waving. The wave is worked out here, every frame, so no change of state can stop it; speed, turns and
// steps push the arms, and they drift on and settle after it stands. How it moves: siegeCreatureMotion.ts.
import { TENDER } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, STAND, Spring, TAU, clamp, frac, wrap, type CreatureKind, type CreatureOrders, type CreatureRig } from './siegeCreatureMotion'

export const TENDER_KIND: CreatureKind = {
  graph: TENDER, channels: 19, legs: 4, leg0: 16, rearLeg: 2,
  group: [0, 1, 1, 0], // crossed pairs
  inward: [1, -1, -1, 1], legIn: 0.74, legOut: 1.05, oval: [0.20, 0.44], near: 0.13, far: 0.50, soft: 0.08, close: 0.14,
  footV: (v) => 8 + 1.35 * v,
  cadence: (v) => (v < 1.5 ? 1.1 + 0.8 * v : v < 3.75 ? 2.3 + 0.644 * (v - 1.5) : Math.min(5, v)), // 1.0 m a round at its 3.75 m/s
  run: 2.5, fast: 3.65, strike: ['', '', ''], at: 9, // it has no weapon
  held: ['flinch', 'climb_out'], aim: { mend: 2.5, reach: 5 }, hard: 1.8, sink: 0.62, drop: 0.43, dull: [0.6, 1.0], // its colour goes once its arms are shut
}
// its own curves: front arms raised, curled up, turned forward; the rear ones; how much they wave; left front arm against right
const FR = 11, RR = 14, WAVE = 17, ALT = 18
const ARM = 4
/** rounds a second of the wave, and how much later it is in each joint (rounds) */
export const WAVE_HZ = 0.55
const LATER = 0.16
/** how far each joint swings (rad), up and down and sideways; how quickly each follows (rad/s) */
const UP = [0.13, 0.21, 0.27], ACROSS = [0.17, 0.12, 0.10], QUICK = [17, 13, 10.5]
/** s into a round of `mend` at which a comb comes down the other one's shell: dust falls then */
export const STROKES = [0.3, 0.9] as const
/** m between the two middles at which it mends each kind, so that its combs lie on the other one's shell; and how much more the
 *  game allows before it must walk on. The game sends it there and keeps it turned to the one it mends. */
export const MEND_AT = { scuttler: 0.95, slinger: 1.1, moundjaw: 1.3, plateback: 1.4 } as const, MEND_MORE = 0.2
/** does it touch and face the one at (dx, dz) from it, `near` the distance for that kind? `yaw`: where its body points */
export const touches = (dx: number, dz: number, yaw: number, near: number): boolean => Math.hypot(dx, dz) <= near + MEND_MORE + 1e-6 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) < 0.4

export class TenderMotion extends CreatureMotion {
  private joint = Array.from({ length: 12 }, () => new Spring()); private side = Array.from({ length: 12 }, () => new Spring()); private sRp = new Spring(); private sRy = new Spring(); private sHy = new Spring()
  private fresh = true; private wave = 0; private wa = 1; private hurt = false
  /** each arm's hinge that lifts it (x, z, level) */
  private axis = new Float64Array(8)
  constructor(rig: CreatureRig, seed = 0) {
    super(rig, seed)
    const r = rig.rest
    for (let a = 0; a < 4; a++) { const p = (ARM + a * 3) * 3, q = p + 6, x = r[q] - r[p], z = r[q + 2] - r[p + 2], l = Math.hypot(x, z); this.axis[a * 2] = -z / l; this.axis[a * 2 + 1] = x / l } // out x up
    this.reset(0, 0, 0)
  }
  protected looseReset(): void { this.fresh = true; this.hurt = false; this.wave = frac(this.seed * 5.31); this.wa = 1 }
  override strike(): void { /* it never does */ }
  /** Only its mending breaks off when it is hit. */
  override hit(dx: number, dz: number): void { super.hit(dx, dz); if (this.state === 'mend' || this.state === 'reach') { this.hurt = true; this.hitK = 0.5 } } // the flinch itself shows the hit

  protected goal(name: string, v: number, along: number, go: boolean, off: number, o: CreatureOrders): string {
    if (this.hurt) { if (name !== 'flinch') return 'flinch'; this.hurt = false }
    if (name === 'flinch' && this.t < this.rig.clips.clips.flinch.dur) return 'flinch'
    if (o.flee && v > STAND) return along < -9 && v < this.kind.fast ? 'brake' : 'flee'
    if (o.mend && v <= STAND && (name === 'mend' || name === 'reach' || Math.abs(off) < 0.5)) return name === 'mend' || (name === 'reach' && this.t >= this.rig.clips.clips.reach.dur) ? 'mend' : 'reach' // the arms come round first
    return super.goal(name, v, along, go, off, o)
  }

  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, first = this.fresh, e = 1 - Math.exp(-dt / 0.12), v = this.speed
    if (first) { this.fresh = false; this.sRp.reset(c[RP]); this.sRy.reset(c[RY]); this.sHy.reset(c[HY]); this.wa = c[WAVE] }
    const rp = this.sRp.step(c[RP], dt, 18, 0.5, this.ay * 0.35), ry = this.sRy.step(c[RY] - clamp(this.om * 0.04, -0.25, 0.25), dt, 14, 0.5)
    const hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.4 * live + this.om * 0.03, -0.7, 0.7), dt, 15, 0.75)
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0); this.bone(HEAD, BODY, c[HP], hy, c[HR], 0, 0, 0)
    // the wave runs on by itself, a little quicker while it goes; dead, it dies away with the clip
    this.wave = frac(this.wave + WAVE_HZ * (0.92 + 0.16 * this.seed) * (1 + 0.09 * Math.min(v, 4)) * dt); this.wa += (c[WAVE] - this.wa) * e
    const ahead = (this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw)) * live, wind = clamp(ahead * 0.055, -0.3, 0.3)
    const shut = this.state === 'flinch', damp = shut ? 0.85 : 0.34, snap = shut ? 1.6 : 1 // shutting, they don't swing through
    for (let a = 0; a < 4; a++) {
      const rear = a > 1, left = a % 2 ? -1 : 1, k = rear ? RR : FR, beat = this.wave + [0, 0.42, 0.71, 0.21][a]
      for (let i = 0; i < 3; i++) {
        const w = TAU * (beat - LATER * i), n = a * 3 + i, out = 0.55 + 0.45 * i
        // up (+) and round the body toward its front (+)
        let u = (i === 0 ? c[k] : c[k + 1] * (i === 1 ? 0.9 : 1.1)) + this.wa * UP[i] * Math.sin(w), s = (i === 0 ? c[k + 2] : c[k + 2] * 0.06) + this.wa * ACROSS[i] * Math.sin(w + 1.9)
        if (!rear) { u += left * c[ALT] * (i === 0 ? 0.75 : 0.45); if (i === 0) s += -left * c[ALT] * 0.30 }
        s -= wind * (rear ? 0.55 : 1) * (i === 0 ? 1 : 0.45); u -= Math.abs(wind) * (i === 0 ? 0.30 : 0.16) // they stream back as it goes
        const push = live * out, su = this.joint[n], ss = this.side[n]
        if (first) { su.reset(u); ss.reset(s) }
        su.step(u, dt, QUICK[i] * snap, damp, -this.ay * 0.55 * push); ss.step(s, dt, QUICK[i] * snap, damp, -af * 0.3 * push)
        const turn = -this.om * 0.035 * live * out // the tips are late in a turn
        const x = this.axis[a * 2] * su.x, z = this.axis[a * 2 + 1] * su.x, y = -left * ss.x + turn, l = Math.hypot(x, y, z)
        const b = ARM + n, p = i ? b - 1 : rear ? REAR : BODY
        if (l < 1e-6) this.hinge(b, p, 0, 1, 0, 0); else this.hinge(b, p, x / l, y / l, z / l, l)
      }
    }
  }
}
