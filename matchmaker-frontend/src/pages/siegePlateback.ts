// The Plateback of The Diggings (docs/art/nexin-siege.md "Bug Hunt", step A7): a door with legs. Its states, its body in
// numbers, and what hangs on it: the plate nods a beat after every step, the soft back slops after the plate. Its charge runs
// scrape > charge > hit_wall or skid > stuck > free, and nothing but death breaks it off. How it moves: siegeCreatureMotion.ts.
import { compile, type AnimGraph, type AnimGraphDef } from './animGraph'
import { BRAKE_S } from './siegeCreatureGraph'
import { BODY, CreatureMotion, HEAD, HP, HR, HY, REAR, RP, RY, STAND, Spring, clamp, wrap, type CreatureKind, type CreatureOrders, type CreatureRig } from './siegeCreatureMotion'

/** s: its warning, and how long it is stuck after a charge, as the server counts them (the clips are this long) */
export const SCRAPE_S = 1.1, STUCK_S = 2.5
/** m from its middle to the plate's front edge when the plate meets a wall */
export const PLATE_AHEAD = 1.05

export const PLATEBACK_DEF: AnimGraphDef = {
  name: 'siege-plateback', entry: 'climb_out', terminal: ['die_front', 'die_back'],
  states: [
    { name: 'climb_out', mode: 'once' },
    { name: 'idle' }, { name: 'look' }, { name: 'turn_l' }, { name: 'turn_r' }, { name: 'walk' }, { name: 'run' }, { name: 'brake', exit: [BRAKE_S, 1e9] },
    { name: 'scrape', mode: 'once' }, { name: 'charge' }, { name: 'hit_wall', mode: 'once' }, { name: 'skid', exit: [BRAKE_S, 1e9] }, { name: 'stuck', mode: 'once' }, { name: 'free', mode: 'once' },
    { name: 'ram' },
    { name: 'die_front', mode: 'once' }, { name: 'die_back', mode: 'once' },
  ],
  edges: [
    { from: 'climb_out', to: 'idle', fade: 0.12 },
    { from: 'idle', to: 'turn_l', fade: 0.15 }, { from: 'turn_l', to: 'idle', fade: 0.2 }, { from: 'idle', to: 'turn_r', fade: 0.15 }, { from: 'turn_r', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'walk', fade: 0.15 }, { from: 'turn_l', to: 'walk', fade: 0.15 }, { from: 'turn_r', to: 'walk', fade: 0.15 }, { from: 'walk', to: 'run', fade: 0.2 },
    { from: 'run', to: 'brake', fade: 0.1 }, { from: 'walk', to: 'brake', fade: 0.12 }, { from: 'brake', to: 'walk', fade: 0.15 }, { from: 'brake', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'look', fade: 0.25 }, { from: 'look', to: 'idle', fade: 0.25 }, { from: 'idle', to: 'ram', fade: 0.15 }, { from: 'ram', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'scrape', fade: 0.1 }, { from: 'turn_l', to: 'scrape', fade: 0.1 }, { from: 'turn_r', to: 'scrape', fade: 0.1 }, { from: 'brake', to: 'scrape', fade: 0.1 }, { from: 'ram', to: 'scrape', fade: 0.12 },
    { from: 'scrape', to: 'charge', fade: 0.08 }, { from: 'charge', to: 'hit_wall', fade: 0.02 }, { from: 'charge', to: 'skid', fade: 0.1 }, { from: 'skid', to: 'hit_wall', fade: 0.02 },
    { from: 'hit_wall', to: 'stuck', fade: 0.14 }, { from: 'skid', to: 'stuck', fade: 0.15 }, { from: 'stuck', to: 'free', fade: 0.03 }, { from: 'free', to: 'idle', fade: 0.1 },
    { from: '*', to: 'die_front', fade: 0.1 }, { from: '*', to: 'die_back', fade: 0.1 },
  ],
}
export const PLATEBACK: AnimGraph = compile(PLATEBACK_DEF)
export const PLATEBACK_CLIPS = ['climb_out', 'idle', 'look', 'scrape', 'hit_wall', 'stuck', 'free', 'ram', 'die_front', 'die_back', 'hit_front', 'hit_back'] as const
export const PLATEBACK_GAITS = ['walk', 'run', 'charge', 'brake', 'skid', 'turn_l', 'turn_r'] as const

export const PLATEBACK_KIND: CreatureKind = {
  graph: PLATEBACK, channels: 17, legs: 6, leg0: 10, rearLeg: 4,
  group: [0, 1, 1, 0, 0, 1], inward: [1, -1, 1, -1, -1, 1], legIn: 1.12, legOut: 1.12, oval: [0.34, 0.92], near: 0.16, far: 0.62, soft: 0.06,
  footV: (v) => 7 + 1.6 * v,
  cadence: (v) => (v < 3.4 ? 0.9 + 0.54 * v : Math.max(2.74, v / 2.4)), // 1.1 m a round at 2.4 m/s; 2.4 m a round at a charge
  run: 2.9, fast: 4, strike: ['scrape', 'charge', 'stuck'], at: 0,
  aim: { scrape: 1.2, charge: 1.2 }, held: ['hit_wall', 'skid', 'stuck', 'free', 'climb_out', 'ram'], turn: 2.6, hard: 1.3, sink: 0.72, drop: 0.36,
  dust: [['scrape', 0.02, 'warn'], ['scrape', 0.50, 'drop'], ['scrape', 0.60, 'rake'], ['scrape', 0.75, 'rake'], ['scrape', 0.885, 'rake'], ['hit_wall', 0.02, 'wall'], ['stuck', 0.44, 'rake'], ['stuck', 1.12, 'rake'], ['stuck', 1.80, 'rake'], ['free', 0.22, 'shake']],
}
const HZ = 11, BAGV = 12, BAGS = 13, HUMP = 14, RUMP = 15, SPLIT = 16
const BAG = 4, HAUNCH = 6, FOLD_A = 8, FOLD_B = 9

export class PlatebackMotion extends CreatureMotion {
  private sHp = new Spring(); private sHy = new Spring(); private sHr = new Spring(); private sRp = new Spring(); private sRy = new Spring()
  private sBl = new Spring(); private sBr = new Spring(); private sCl = new Spring(); private sCr = new Spring(); private sA = new Spring(); private sB = new Spring()
  private fresh = true; private walled = false
  constructor(rig: CreatureRig, seed = 0) { super(rig, seed); this.reset(0, 0, 0) }
  protected looseReset(): void { this.fresh = true; this.walled = false }
  /** its charge ends against something that holds: a wall, a rock, a closed gate */
  override wall(): void { if (this.state === 'charge' || this.state === 'skid') this.walled = true }

  /** the front 120 degrees; not before it stands beside its hole */
  override plated(dx: number, dz: number): boolean { return !this.dead && this.state !== 'climb_out' && -(dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) >= Math.hypot(dx, dz) * 0.5 }

  protected goal(name: string, v: number, along: number, go: boolean, off: number, o: CreatureOrders): string {
    if (name === 'scrape') { this.walled = false; return 'charge' } // once it scrapes it runs to its end
    if (name === 'charge' || name === 'skid') {
      this.striking = false
      if (this.walled) return 'hit_wall'
      if (name === 'skid') return v > STAND ? 'skid' : 'stuck'
      return this.t > 0.25 && (v < STAND || along < -9) ? 'skid' : 'charge'
    }
    if (name === 'hit_wall') return 'stuck'
    if (name === 'stuck') return 'free'
    if (name === 'free') return 'idle'
    if (this.striking) return v > STAND ? 'brake' : 'charge' // the way there is the warning
    const s = super.goal(name, v, along, go, off, o)
    return s === 'gnaw' ? 'ram' : s
  }

  protected loose(dt: number, af: number, live: number): void {
    const c = this.c, sp = c[SPLIT]
    if (this.fresh) { this.fresh = false; this.sHp.reset(c[HP]); this.sHy.reset(c[HY]); this.sHr.reset(c[HR]); this.sRp.reset(c[RP]); this.sRy.reset(c[RY]); for (const s of [this.sBl, this.sBr, this.sCl, this.sCr, this.sA, this.sB]) s.reset() }
    // the plate: heavy, on a stiff hinge. The body drops, the plate goes on; it turns, the plate comes after
    const ay = this.ay * live, hp = clamp(this.sHp.step(c[HP], dt, 30, 0.42, -ay * 1.1 - af * 0.35), -0.75, 0.6), hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.12 * live - this.om * 0.035, -0.5, 0.5), dt, 22, 0.55), hr = this.sHr.step(c[HR] - clamp(this.om * 0.03, -0.1, 0.1), dt, 20, 0.45)
    const rp = this.sRp.step(c[RP], dt, 22, 0.4, ay * 0.7), ry = this.sRy.step(c[RY] - clamp(this.om * 0.11, -0.35, 0.35), dt, 13, 0.42)
    // the hide slops: down after every drop, outward in every turn
    const bag = (s: Spring, to: number, w: number) => clamp(s.step(to, dt, w, 0.26, -ay * 2.2), -0.55, 0.75), v = c[BAGV] * 0.22, q = c[BAGS] * 0.16 + clamp(this.om * 0.10, -0.25, 0.25)
    const bl = bag(this.sBl, v + q, 15), br = bag(this.sBr, v - q, 15.8), cl = bag(this.sCl, v + q, 13), cr = bag(this.sCr, v - q, 13.7)
    const a = clamp(this.sA.step(c[HUMP], dt, 19, 0.28, -ay * 0.9), -0.10, 0.30), b = clamp(this.sB.step(c[RUMP], dt, 16, 0.26, -ay * 1.3), -0.16, 0.42)
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0)
    this.bone(HEAD, BODY, hp, hy, hr + sp * 0.05, 0, 0, c[HZ])
    this.bone(BAG, BODY, 0, 0, bl * 0.9, bl * 0.03, -bl * 0.07, 0); this.bone(BAG + 1, BODY, 0, 0, -br * 0.9, -br * 0.03, -br * 0.07, 0)
    this.bone(HAUNCH, REAR, 0, 0, cl * 0.9, cl * 0.03, -cl * 0.07, 0); this.bone(HAUNCH + 1, REAR, 0, 0, -cr * 0.9, -cr * 0.03, -cr * 0.07, 0)
    this.bone(FOLD_A, BODY, a * 0.5, hy * 0.25, 0, 0, a * 0.16 - sp * 0.05, 0)
    this.bone(FOLD_B, REAR, -b * 0.8, ry * 0.5, 0, 0, b * 0.10 - sp * 0.04, 0)
  }
}
