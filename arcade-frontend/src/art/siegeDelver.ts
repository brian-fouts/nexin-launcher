// The Delver of The Diggings (docs/art/nexin-siege.md "Bug Hunt", step A9): a living plough, 5 m long. Its body in numbers, and
// three shell rings, a head and a heavy share that hang one behind the other and swing one after the other. So far it stands,
// walks and turns. How it moves: siegeCreatureMotion.ts.
import { compile, type AnimGraph, type AnimGraphDef } from './animGraph'
import { BRAKE_S } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, STAND, Spring, clamp, wrap, type CreatureKind, type CreatureRig } from './siegeCreatureMotion'

export const DELVER_DEF: AnimGraphDef = {
  name: 'siege-delver', entry: 'idle',
  states: [{ name: 'idle' }, { name: 'walk' }, { name: 'brake', exit: [BRAKE_S, 1e9] }, { name: 'turn_l' }, { name: 'turn_r' }],
  edges: [
    { from: 'idle', to: 'walk', fade: 0.3 }, { from: 'turn_l', to: 'walk', fade: 0.3 }, { from: 'turn_r', to: 'walk', fade: 0.3 }, { from: 'walk', to: 'brake', fade: 0.2 }, { from: 'brake', to: 'walk', fade: 0.25 }, { from: 'brake', to: 'idle', fade: 0.35 },
    { from: 'idle', to: 'turn_l', fade: 0.3 }, { from: 'turn_l', to: 'idle', fade: 0.35 }, { from: 'idle', to: 'turn_r', fade: 0.3 }, { from: 'turn_r', to: 'idle', fade: 0.35 },
  ],
}
export const DELVER: AnimGraph = compile(DELVER_DEF)
/** m/s and rad/s: set by the game-designer 2027-01-02; the turn is the artist's own until he says another */
export const DELVER_SPEED = { walk: 2.25, plough: 7.5 } as const, DELVER_TURN = 0.9

export const DELVER_KIND: CreatureKind = {
  graph: DELVER, channels: 17, legs: 8, leg0: 6, rearLeg: 4, legOn: [1, 1, 1, 1, 2, 2, 5, 5],
  group: [0, 1, 1, 0, 0, 1, 1, 0], inward: [1, -1, 1, -1, -1, 1, -1, 1], legIn: 1.5, legOut: 1.5, oval: [0.55, 1.9], near: 0.34, far: 1.16, soft: 0.1,
  footV: (v) => 5 + 3.4 * v,
  cadence: (v) => (v < 2.6 ? 0.36 + 0.257 * v : Math.max(1.03, v / 4)), beat: 0.55, // 2.4 m a round at 2.25 m/s; 4 m when it ploughs
  run: 99, fast: 99, strike: ['brake', 'brake', 'idle'], at: 0,
  held: [], turn: DELVER_TURN, big: 2.6, chord: 0.9, follow: 1, bend: 0.3, close: 0.34, hard: 1.6, sink: 1.7, drop: 2,
}
const TP = 11, TY = 12, TR = 13, PP = 14, RR = 15, HZ = 16
const PLOUGH = 4, TAIL = 5

export class DelverMotion extends CreatureMotion {
  private s = Array.from({ length: 11 }, () => new Spring()); private fresh = true
  constructor(rig: CreatureRig, seed = 0) { super(rig, seed); this.reset(0, 0, 0) }
  protected override goal(_name: string, v: number, along: number, go: boolean, off: number): string { return v > STAND ? (along < -1.5 && v < 2.2 ? 'brake' : 'walk') : go ? (off > 0 ? 'turn_l' : 'turn_r') : 'idle' }
  protected looseReset(): void { this.fresh = true }
  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, s = this.s, ay = this.ay * live
    if (this.fresh) { this.fresh = false; for (const [i, j] of [HP, HY, HR, PP, RP, RY, RR, TP, TY, TR].entries()) s[i].reset(c[j]) }
    // tons on a spine: each part comes after the one before it, the share last of all
    const look = clamp(wrap(this.face - this.yaw) * 0.45 * live, -0.35, 0.35)
    const hp = s[0].step(c[HP], dt, 15, 0.45, -ay * 0.5 - af * 0.15), hy = s[1].step(c[HY] + look, dt, 9, 0.7), hr = s[2].step(c[HR], dt, 13, 0.5), pp = s[3].step(c[PP], dt, 18, 0.35, -ay * 0.9 - af * 0.2)
    const rp = s[4].step(c[RP], dt, 14, 0.5, ay * 0.3), ry = s[5].step(c[RY] - clamp(this.om * 0.20, -0.3, 0.3), dt, 9, 0.55), rr = s[6].step(c[RR], dt, 12, 0.45)
    const tp = s[7].step(c[TP], dt, 11, 0.42, ay * 0.5), ty = s[8].step(c[TY] - clamp(this.om * 0.30, -0.4, 0.4), dt, 7, 0.5), tr = s[9].step(c[TR], dt, 10, 0.4)
    this.bone(HEAD, BODY, hp, hy, hr, 0, 0, c[HZ]); this.bone(PLOUGH, HEAD, pp, hy * 0.25, 0, 0, 0, 0)
    this.bone(REAR, BODY, rp, ry, rr, 0, 0, 0); this.bone(TAIL, REAR, tp, ty, tr, 0, 0, 0)
  }
}
