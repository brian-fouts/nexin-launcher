// The Slinger of The Diggings (docs/art/nexin-siege.md "Bug Hunt"): its body in numbers, a tail of five joints that runs
// after every turn and every step, and the cup of three fingers with its lump of wet clay. How it moves: siegeCreatureMotion.ts.
import { SLINGER } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, STAND, Spring, clamp, smooth, wrap, type CreatureKind, type CreatureOrders, type CreatureRig } from './siegeCreatureMotion'

export const SLINGER_KIND: CreatureKind = {
  graph: SLINGER, channels: 19, legs: 4, leg0: 14, rearLeg: 2,
  group: [0, 1, 1, 0], // crossed pairs
  inward: [1, -1, -1, 1], legIn: 0.74, legOut: 1.05, oval: [0.21, 0.50], near: 0.26, far: 0.82, soft: 0.12,
  footV: (v) => 8 + 1.35 * v,
  cadence: (v) => (v < 1.5 ? 1.2 + 0.75 * v : v < 4.5 ? 2.325 + 0.378 * (v - 1.5) : Math.min(4.6, v / 1.3)), // 1.1 m a round at its 3.4 m/s
  run: 2.4, fast: 3.3, strike: ['draw', 'throw', 'reload'], at: 0.12,
  held: ['throw', 'reload', 'climb_out'], aim: { draw: 3 }, hard: 1.8, sink: 0.6, drop: 0.42,
}
const T1 = 11, CUP_C = 16, GRIP = 17, SIDE = 18
const TAIL = 4, CUP = 9, FINGER = 10, LUMP = 13
/** s into the reload that the cup closes round a new lump */
export const SCOOP_S = 0.56
/** how much of a turn each joint of the tail makes up for, and how quickly each answers (rad/s) */
const LATE = [0.30, 0.28, 0.24, 0.18, 0], QUICK = [34, 32, 30, 28, 27]

export class SlingerMotion extends CreatureMotion {
  /** a lump is in the cup: it can throw. The game may say so; a throw empties it, a reload fills it */
  loaded = true
  /** 0..1: how big the lump in the cup is drawn */
  held = 1
  private away = false
  private joint = QUICK.map(() => new Spring()); private side = QUICK.map(() => new Spring()); private sCup = new Spring(); private sGrip = new Spring()
  private fresh = true // the first frame after a start: everything loose hangs where the pose has it
  private sRy = new Spring(); private sRp = new Spring(); private sHy = new Spring(); private late = 0
  private axis = new Float64Array(9) // each finger's hinge
  constructor(rig: CreatureRig, seed = 0) {
    super(rig, seed)
    const r = rig.rest, c = CUP * 3, l = LUMP * 3, n = Math.hypot(r[l] - r[c], r[l + 1] - r[c + 1], r[l + 2] - r[c + 2]), a = [0, 1, 2].map((i) => (r[l + i] - r[c + i]) / n)
    for (let k = 0; k < 3; k++) { // across its own way out and the cup's axis
      const q = [0, 1, 2].map((i) => r[(FINGER + k) * 3 + i] - r[c + i]), x = a[1] * q[2] - a[2] * q[1], y = a[2] * q[0] - a[0] * q[2], z = a[0] * q[1] - a[1] * q[0], m = Math.hypot(x, y, z)
      this.axis.set([x / m, y / m, z / m], k * 3)
    }
    this.reset(0, 0, 0)
  }
  protected looseReset(): void { for (const s of [...this.joint, ...this.side, this.sCup, this.sGrip, this.sRy, this.sRp, this.sHy]) s.reset(); this.fresh = true; this.late = this.yaw; this.loaded = true; this.held = 1; this.away = false }

  /** An empty cup is filled as soon as it stands; it never throws without a lump. */
  protected goal(name: string, v: number, along: number, go: boolean, off: number, o: CreatureOrders): string {
    if (name === 'draw' || name === 'throw') { if (name === 'throw') this.striking = false; return 'reload' }
    if (this.striking && !this.loaded) this.striking = false
    if (this.striking) return v > STAND ? 'brake' : 'draw'
    if (v > STAND) {
      const ahead = (this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw)) / v; this.away = ahead < (this.away ? -0.1 : -0.4)
      if (this.away) return 'back_off'
    } else { this.away = false; if (!this.loaded || (name === 'reload' && this.t < this.rig.clips.clips.reload.dur)) return 'reload' }
    return super.goal(name, v, along, go, off, o)
  }
  /** where the lump in the cup is now, world metres: a throw starts here */
  get spot(): { x: number; y: number; z: number } { return { x: this.P[LUMP * 3], y: this.P[LUMP * 3 + 1], z: this.P[LUMP * 3 + 2] } }

  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, s = this.state
    if (this.fresh) { this.fresh = false; this.joint.forEach((j, i) => j.reset(c[T1 + i])); this.side.forEach((j) => j.reset(c[SIDE] * 0.25)); this.sCup.reset(c[CUP_C]); this.sGrip.reset(c[GRIP]); this.sRp.reset(c[RP]); this.sRy.reset(c[RY]); this.sHy.reset(c[HY]) }
    if (s === 'throw' && this.t >= this.kind.at) this.loaded = false
    if (s === 'reload' && this.t >= SCOOP_S) this.loaded = true
    this.held = this.loaded ? (s === 'reload' ? 0.35 + 0.65 * smooth(this.t, SCOOP_S, SCOOP_S + 0.09) : 1) : 0
    const rp = this.sRp.step(c[RP], dt, 24, 0.45, this.ay * 0.7), ry = this.sRy.step(c[RY] - clamp(this.om * 0.06, -0.35, 0.35), dt, 16, 0.45)
    const hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.45 * live + this.om * 0.03, -0.75, 0.75), dt, 20, 0.7)
    // the tail keeps looking where the body looked a tenth of a second ago
    this.late = wrap(this.late + wrap(this.yaw - this.late) * (1 - Math.exp(-dt / 0.10)))
    const lag = clamp(wrap(this.late - this.yaw), -0.9, 0.9) * live, free = s === 'draw' || s === 'throw' ? 0.25 : 1
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0)
    this.bone(HEAD, BODY, c[HP], hy, c[HR], 0, 0, 0)
    for (let i = 0; i < 5; i++) {
      const p = this.joint[i].step(c[T1 + i], dt, QUICK[i], 0.52, (-this.ay * (0.5 + 0.25 * i) - af * (i < 3 ? 0.9 : 0.3)) * free), y = this.side[i].step(c[SIDE] * 0.25 + lag * LATE[i], dt, QUICK[i] * 0.7, 0.42)
      this.bone(TAIL + i, i ? TAIL + i - 1 : REAR, p, y, 0, 0, 0, 0)
    }
    this.bone(CUP, TAIL + 4, this.sCup.step(c[CUP_C], dt, 30, 0.5, -this.ay * 1.2 * free), 0, 0, 0, 0, 0)
    const g = this.sGrip.step(c[GRIP], dt, 55, 0.7)
    for (let k = 0; k < 3; k++) this.hinge(FINGER + k, CUP, this.axis[k * 3], this.axis[k * 3 + 1], this.axis[k * 3 + 2], g)
    this.bone(LUMP, CUP, 0, 0, 0, 0, 0, 0); const h = Math.max(1e-3, this.held)
    for (let i = 0; i < 9; i++) this.R[LUMP * 9 + i] *= h
  }
}
