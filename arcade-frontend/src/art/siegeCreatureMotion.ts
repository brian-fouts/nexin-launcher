// How a many-legged creature of The Diggings moves (docs/art/nexin-siege.md "How they move"). Numbers only, no three.js.
// The body's curves are baked clips (siegeScuttlerClips.json); the feet are real: a foot on the ground stays exactly
// where it came down until it lifts, and swings to where the body will be. So a planted foot never slides, straight or
// in a turn, the inside steps shorten by themselves, and braking is short quick steps. Two-jointed legs are solved from
// hip to foot, knee up. What one kind has and another hasn't (feelers, a tail), how many legs, how far they reach and how
// fast they go is the kind's own: siegeScuttler.ts, siegeSlinger.ts.
// Out: one 3 x 4 matrix a bone, for a texture. Nothing is allocated while it runs.
import { AnimFsm, type AnimGraph } from './animGraph'

export type ClipData = { dur: number; loop?: boolean; ch: number[]; steps?: number[][]; tuck?: number[]; fold?: number[][]; shake?: number }
type GaitData = { ch: number[]; n: number; on: number[]; len: number; lift: number; feet: number[][] }
export type CreatureClips = { channels: string[]; rig: { bones: string[]; parent: number[]; rest: number[]; coxa: number; femur: number; tibia: number; /** each leg's size, where they differ */ scale?: number[]; legs: string[]; foot: number[][]; fold: number[][]; fallen: number[][] }; hole: number; gaits: Record<string, GaitData>; clips: Record<string, ClipData> }

export const TAU = Math.PI * 2
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI }
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const frac = (v: number) => v - Math.floor(v)

export type CreatureDust = 'shake' | 'rim' | 'drop' | 'sink' | 'brake' | 'rake' | 'wall' | 'warn' | 'mend'
/** One kind of creature, in numbers: everything the moving below needs to know of its body. */
export type CreatureKind = {
  graph: AnimGraph
  /** curves in a clip's row: the shared ones (BX to HR below), then its own */
  channels: number
  /** how many legs, the bone the first begins at (three bones a leg), the first leg that hangs on the rear (bone 2) */
  legs: number; leg0: number; rearLeg: number
  /** the bone each leg hangs on, where there are more than two; rounds of steps a second on the spot, where it isn't 1.6 */
  legOn?: readonly number[]; beat?: number
  /** how many times bigger its steps on the spot are than a small creature's, and so their time */
  big?: number
  /** 0..1: how far a swinging foot cuts straight through instead of going round its hip, where nothing is in its way */
  chord?: number
  /** 0..1: how far a foot's place moves along with its own ring, where the body bends under the legs */
  follow?: number
  /** rounds a second more for each rad/s it turns on the way: the outer legs have further to go */
  bend?: number
  /** how much higher than the others each foot swings, where they differ */
  high?: readonly number[]
  /** the two halves of a walk: which one each foot steps with */
  group: readonly number[]
  /** per leg, which way round its hip is toward the body's middle line: 1 or -1 */
  inward: readonly number[]
  /** rad: a foot stands at most this far off its leg's rest direction, toward the middle line and away from it; it swings a little wider */
  legIn: number; legOut: number
  /** half width and length of the oval round shell and head that no foot stands in */
  oval: readonly [number, number]
  /** m from the hip: a foot on its way stays between these, and `soft` more at most */
  near: number; far: number; soft: number
  /** m from the hip: a standing foot nearer than this steps, or its knee would whirl round it in a tight turn */
  close?: number
  /** m/s a swinging foot may go at a ground speed, and rounds of steps a second */
  footV: (v: number) => number; cadence: (v: number) => number
  /** m/s: above it runs; a brake is asked for below `fast` only */
  run: number; fast: number
  /** the warning, the strike, what follows; s into the strike that it lands or leaves */
  strike: readonly [string, string, string]; at: number
  /** states in which it can't turn its body, and those in which it follows its target, no faster than this, rad/s */
  held: readonly string[]; aim?: Readonly<Record<string, number>>
  /** rad/s it can turn, where it is slower than TURN */
  turn?: number
  /** what its feet or its weight throw up: in this state, s into it, which dust */
  dust?: readonly (readonly [string, number, CreatureDust])[]
  /** the clips' hit, doubled while it stands: nothing else moves then */
  hard: number
  /** dead, its legs are drawn in to the belly (it lies on its side), not crumpled on the floor beside it */
  curls?: boolean
  /** m a dead one goes down into the dust, and s after which it hits the ground */
  sink: number; drop: number
}
/** m/s: below it stands */
export const STAND = 0.3
/** rad a second it can turn its body, and how far off it starts stepping round on the spot */
export const TURN = 11, TURN_AT = 0.3
/** m: a standing foot this far from its place steps back to it */
const TIDY = 0.06
/** m/s a foot that comes late may still go up or down */
const RISE = 2.5
const A_MAX = 60
// where the shared curves are in a clip's row; a kind's own follow
export const BX = 0, BY = 1, BZ = 2, BP = 3, BW = 4, BR = 5, RP = 6, RY = 7, HP = 8, HY = 9, HR = 10
// the bones every kind begins with
export const ROOT = 0, BODY = 1, REAR = 2, HEAD = 3

/** everything worked out once from the clip file */
export type CreatureRig = { kind: CreatureKind; clips: CreatureClips; n: number; rest: Float64Array; legs: { out: [number, number]; frames: Float64Array; size: number }[]; reach: number }
export function makeRig(clips: CreatureClips, kind: CreatureKind): CreatureRig {
  const LEGS = kind.legs, LEG0 = kind.leg0, rest = Float64Array.from(clips.rig.rest), legs = []
  for (let l = 0; l < LEGS; l++) {
    const b = (LEG0 + l * 3) * 3, f = clips.rig.foot[l], h = [rest[b], rest[b + 1], rest[b + 2]], k = Math.hypot(f[0] - h[0], f[2] - h[2])
    legs.push({ out: [(f[0] - h[0]) / k, (f[2] - h[2]) / k] as [number, number], frames: new Float64Array(27), size: clips.rig.scale?.[l] ?? 1 })
  }
  const rig = { kind, clips, n: clips.rig.bones.length, rest, legs, reach: clips.rig.femur + clips.rig.tibia }
  // the three segments' own frames in the rest pose, from the same solver that poses them
  for (let l = 0; l < LEGS; l++) {
    const b = (LEG0 + l * 3) * 3, f = clips.rig.foot[l]
    solve(rig, l, rest[b], rest[b + 1], rest[b + 2], f[0], f[1], f[2], 0, 1, 0, legs[l].out[0], 0, legs[l].out[1]); legs[l].frames.set(SEG)
    for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) rest[b + 3 + k * 3 + i] = JOINT[k * 3 + i]
  }
  return rig
}

// ---- one leg: coxa end, knee and the three segments' frames (direction, side, their cross; rows)
const SEG = new Float64Array(27), JOINT = new Float64Array(6)
let strain = 0 // the last leg's length over its reach
function solve(rig: CreatureRig, leg: number, hx: number, hy: number, hz: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number, ox: number, oy: number, oz: number): void {
  const size = rig.legs[leg].size, coxa = rig.clips.rig.coxa * size, femur = rig.clips.rig.femur * size, tibia = rig.clips.rig.tibia * size, reach = rig.reach * size
  let dx = fx - hx, dy = fy - hy, dz = fz - hz
  // outward in the body's own floor, leaning to the rest direction so a foot right under the hip has one too
  let k = dx * ux + dy * uy + dz * uz, ax = dx - ux * k + ox * 0.03, ay = dy - uy * k + oy * 0.03, az = dz - uz * k + oz * 0.03
  let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l
  const sx = ay * uz - az * uy, sy = az * ux - ax * uz, sz = ax * uy - ay * ux // the leg's hinge
  const cx = hx + ax * coxa * 0.94 + ux * coxa * 0.34, cy = hy + ay * coxa * 0.94 + uy * coxa * 0.34, cz = hz + az * coxa * 0.94 + uz * coxa * 0.34
  dx = fx - cx; dy = fy - cy; dz = fz - cz
  k = dx * sx + dy * sy + dz * sz; dx -= k * sx; dy -= k * sy; dz -= k * sz
  l = Math.hypot(dx, dy, dz) || 1e-6; strain = l / reach
  const L = clamp(l, Math.abs(tibia - femur) * 1.08, reach * 0.998); dx /= l; dy /= l; dz /= l
  const ca = (femur * femur + L * L - tibia * tibia) / (2 * femur * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca))
  // up in the leg's plane, square to hip-foot: the knee's side
  let nx = sy * dz - sz * dy, ny = sz * dx - sx * dz, nz = sx * dy - sy * dx
  if (nx * (ux + ax) + ny * (uy + ay) + nz * (uz + az) < 0) { nx = -nx; ny = -ny; nz = -nz }
  const kx = cx + (dx * ca + nx * sa) * femur, ky = cy + (dy * ca + ny * sa) * femur, kz = cz + (dz * ca + nz * sa) * femur
  const ex = cx + dx * L, ey = cy + dy * L, ez = cz + dz * L
  JOINT[0] = cx; JOINT[1] = cy; JOINT[2] = cz; JOINT[3] = kx; JOINT[4] = ky; JOINT[5] = kz
  seg(0, cx - hx, cy - hy, cz - hz, sx, sy, sz); seg(9, kx - cx, ky - cy, kz - cz, sx, sy, sz); seg(18, ex - kx, ey - ky, ez - kz, sx, sy, sz)
}
function seg(o: number, dx: number, dy: number, dz: number, sx: number, sy: number, sz: number): void {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
  SEG[o] = dx; SEG[o + 1] = dy; SEG[o + 2] = dz; SEG[o + 3] = sx; SEG[o + 4] = sy; SEG[o + 5] = sz
  SEG[o + 6] = dy * sz - dz * sy; SEG[o + 7] = dz * sx - dx * sz; SEG[o + 8] = dx * sy - dy * sx
}

const B = new Float64Array(64), E = new Float64Array(9)
/** row `t` of a clip (rows, between two of them) into `out` */
function sample(c: { ch: number[] }, CH: number, n: number, t: number, loop: boolean, out: Float64Array): void {
  const q = loop ? frac(t) * n : clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), k = q - i, a = i * CH, b = a + CH, d = c.ch
  for (let j = 0; j < CH; j++) out[j] = (d[a + j] + (d[b + j] - d[a + j]) * k) * 0.001
}
/** turn: yaw, then pitch (nose down), then roll (left side up); columns are left, up, forward; row by row */
export function euler(pitch: number, yaw: number, roll: number, m: Float64Array): void {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll)
  m[0] = cy * cr + sy * sp * sr; m[1] = -cy * sr + sy * sp * cr; m[2] = sy * cp
  m[3] = cp * sr; m[4] = cp * cr; m[5] = -sp
  m[6] = -sy * cr + cy * sp * sr; m[7] = sy * sr + cy * sp * cr; m[8] = cy * cp
}

/** A part on a spring: it lags behind, and swings past once. */
export class Spring { x = 0; v = 0; step(to: number, dt: number, w: number, z: number, push = 0): number { this.v += (w * w * (to - this.x) - 2 * z * w * this.v + push) * dt; this.x += this.v * dt; return this.x } reset(x = 0): void { this.x = x; this.v = 0 } }

export type CreatureOrders = { /** it searches: it lost whom it saw */ look?: boolean; /** it eats at a building */ gnaw?: boolean; /** it goes, or stays, under the earth */ under?: boolean; /** it mends the one it faces */ mend?: boolean; /** it runs for its life */ flee?: boolean }
const NONE: CreatureOrders = {}

/** The moving itself. A kind adds what hangs loose on it (`loose`) and, if it must, another choice of state (`goal`). */
export abstract class CreatureMotion {
  readonly fsm: AnimFsm; readonly kind: CreatureKind; readonly graph: AnimGraph
  /** yaw: 0 faces +z (south on screen), a quarter turn +x (east), as the soldiers */
  yaw = 0
  phase = 0
  speed = 0
  /** 0 walks, 1 runs */
  run = 0
  /** quicker steps while it brakes: eased, or a foot nearly down would jump to a new place */
  private haste = 1
  /** each foot: where it is, on the ground or not */
  readonly fx: Float64Array; readonly fy: Float64Array; readonly fz: Float64Array
  readonly planted: Uint8Array
  /** bit per foot that came down in the last update: dust and sound */
  landed = 0
  /** s in the state playing */
  t = 0
  dead = false
  /** each bone's turn (rows) and its joint's place, world */
  readonly R: Float64Array; readonly P: Float64Array
  private now = 0; private x = 0; private z = 0; protected vx = 0; protected vz = 0; private ax = 0; private az = 0; protected om = 0; protected face = 0; private first = true
  private u: Float64Array; private d: Float64Array; private lx: Float64Array; private ly: Float64Array; private lz: Float64Array; private up: Float64Array
  private stepAt: Int8Array // the clip's step this foot is on, -1 none
  private tuck: Float64Array // folded in under the body, 0..1
  private seen: Float64Array // where each foot was last drawn
  protected c: Float64Array; private was: Float64Array; private gap: Float64Array; private gapT = 1; private gapS = 0.1
  protected striking = false; private dieClip: 'die_front' | 'die_back' | null = null; private clipX = 0; private clipZ = 0; private clipYaw = 0
  private hitT = 9; private hitClip: ClipData; private hitSide = 0; private hitK = 1
  private by = 0.3; private vy = 0; protected ay = 0; private leanP = 0; private leanR = 0
  private reachK: Float64Array

  /** `seed` 0..1: its own beat and place in the round, so no two step in time */
  constructor(readonly rig: CreatureRig, readonly seed = 0) {
    const n = rig.kind.legs, f = (k = n) => new Float64Array(k), g = rig.kind.graph; this.kind = rig.kind; this.graph = g
    this.fx = f(); this.fy = f(); this.fz = f(); this.planted = new Uint8Array(n); this.u = f().fill(1); this.d = f(); this.lx = f(); this.ly = f(); this.lz = f(); this.up = f(); this.stepAt = new Int8Array(n); this.tuck = f(); this.seen = f(n * 3); this.reachK = f()
    this.c = f(rig.kind.channels); this.was = f(rig.kind.channels); this.gap = f(rig.kind.channels)
    this.fsm = new AnimFsm(g); this.R = new Float64Array(rig.n * 9); this.P = new Float64Array(rig.n * 3); this.hitClip = rig.clips.clips.hit_front
  }
  get state(): string { return this.graph.names[this.fsm.s] }
  /** the strike's moment has come: the pincers shut, the lump leaves */
  get struck(): boolean { return this.state === this.kind.strike[1] && this.t >= this.kind.at }

  /** nothing of it is above the ground now */
  get below(): boolean { return false }
  protected get clock(): number { return this.now }
  protected begin(): void { this.enter() }

  /** Stands at a place at once (first seen). */
  reset(x: number, z: number, yaw: number): void {
    this.x = x; this.z = z; this.yaw = this.face = yaw; this.vx = this.vz = this.ax = this.az = this.om = this.speed = this.run = 0; this.haste = 1; this.phase = frac(this.seed * 7.13); this.t = this.seed * 3; this.dead = this.striking = false; this.dieClip = null
    this.fsm.snap(this.graph.ids.idle, this.now); this.gapT = this.gapS = 1; this.hitT = 9; this.first = true; this.by = this.rig.rest[4]; this.vy = this.ay = this.leanP = this.leanR = 0
    this.looseReset()
    const c = Math.cos(yaw), n = Math.sin(yaw)
    for (let l = 0; l < this.kind.legs; l++) { const f = this.rig.clips.rig.foot[l]; this.fx[l] = x + f[0] * c + f[2] * n; this.fz[l] = z - f[0] * n + f[2] * c; this.fy[l] = 0; this.planted[l] = 1; this.u[l] = 1; this.tuck[l] = 0; this.stepAt[l] = -1 }
  }
  /** Comes up out of a hole: it will stand at (x, z), the hole's middle is `rig.clips.hole` metres behind it. */
  climb(x: number, z: number, yaw: number): void { this.reset(x, z, yaw); this.fsm.snap(this.graph.ids.climb_out, this.now); this.enter() }
  /** Brakes if it must, gives its warning, strikes. */
  strike(): void { if (!this.dead) this.striking = true }
  /** it ran into something that holds (a Plateback's charge) */
  wall(): void { /* the others never do */ }
  /** does a shot flying along (dx, dz) land on its plate? */
  plated(_dx: number, _dz: number): boolean { return false }
  hit(dx: number, dz: number): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    const front = dx * s + dz * c <= 0; this.hitClip = this.rig.clips.clips[front ? 'hit_front' : 'hit_back']; this.hitK = front && this.speed < STAND ? this.kind.hard : 1; // nothing else moves then: it must still be seen
    this.hitSide = clamp(dx * c - dz * s, -1, 1); this.hitT = 0
  }
  die(dx: number, dz: number): void { if (this.dead) return; this.dead = true; this.dieClip = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) > 0 ? 'die_back' : 'die_front' }
  /** it lies still: it need not be worked out again */
  get still(): boolean { return this.dead && this.t > 1.2 }

  private enter(): void { // a new state: what it starts from, and its steps start anew
    this.t = 0; this.clipX = this.x; this.clipZ = this.z; this.clipYaw = this.yaw; this.stepAt.fill(-1)
    const c = this.rig.clips.clips[this.state]
    if (c?.tuck) for (let l = 0; l < this.kind.legs; l++) { this.tuck[l] = c.tuck[l]; this.planted[l] = 0 }
  }

  update(dt: number, x: number, z: number, vx: number, vz: number, face: number, o: CreatureOrders = NONE): void {
    if (dt <= 0) return
    const ease = (tau: number) => 1 - Math.exp(-dt / tau), C = this.rig.clips, K = this.kind, CH = K.channels
    this.now += dt; this.landed = 0
    const ax = (vx - this.vx) / dt, az = (vz - this.vz) / dt, am = Math.hypot(ax, az), ak = am > A_MAX ? A_MAX / am : 1
    this.ax += (ax * ak - this.ax) * ease(0.05); this.az += (az * ak - this.az) * ease(0.05)
    this.x = x; this.z = z; this.vx = vx; this.vz = vz; this.speed = Math.hypot(vx, vz); this.face = face
    const v = this.speed, along = v > 0.1 ? (this.ax * vx + this.az * vz) / v : 0
    // the body turns as fast as it can, never at once; on the spot only when it must
    const was = this.state, held = K.held.includes(was) || this.dead
    const off = wrap(face - this.yaw), turning = was === 'turn_l' || was === 'turn_r', aim = K.aim?.[was], go = aim !== undefined || v > STAND || Math.abs(off) > (turning ? 0.04 : TURN_AT)
    const want = held || !go ? 0 : clamp(off / 0.07, -(aim ?? K.turn ?? TURN), aim ?? K.turn ?? TURN) * (v > STAND ? 1 : 0.6)
    this.om += (want - this.om) * ease(0.045); this.yaw = wrap(this.yaw + this.om * dt)

    // ---- which state (the graph decides the way there)
    const f = this.fsm, g = this.graph, name = this.state, goal = this.dieClip ?? this.goal(name, v, along, go, off, o)
    if (g.names[f.target] !== goal) f.request(g.ids[goal], this.now)
    const clip = C.clips[name]
    f.step(this.now, this.t, !!clip && !clip.loop && this.t >= clip.dur - 1e-6)
    if (f.changed) { // the curves go on from where they are, and the difference dies away
      this.was.set(this.c); this.enter(); this.gapT = 0; this.gapS = Math.max(0.01, f.fade || 0.1); this.curves(0); for (let j = 0; j < CH; j++) this.gap[j] = this.was[j] - this.c[j]
    } else this.t += dt
    const now = this.state, gait = now in C.gaits
    this.run += ((now === 'run' ? 1 : 0) - this.run) * ease(now === 'run' ? 0.07 : 0.05)
    this.haste += ((now === 'brake' ? 1.25 : 1) - this.haste) * ease(0.04)
    const beat = (v > STAND ? K.cadence(v) + (K.bend ?? 0) * Math.abs(this.om) : (K.beat ?? 1.6) + Math.min(K.beat ?? 1.6, Math.abs(this.om) * 0.35)) * (0.96 + 0.08 * this.seed) * this.haste
    if (gait) this.phase = frac(this.phase + beat * dt)
    this.curves(dt)
    this.gapT += dt
    const k = 1 - smooth(this.gapT, 0, this.gapS)
    if (k > 0) for (let j = 0; j < CH; j++) this.c[j] += this.gap[j] * k
    if (this.hitT < this.hitClip.dur) { const h = this.hitClip; sample(h, CH, h.ch.length / CH - 1, this.hitT / h.dur, false, B); for (let j = 0; j < CH; j++) this.c[j] += B[j] * this.hitK; this.c[BX] += this.hitSide * 0.35 * Math.abs(B[BZ]); this.c[BR] -= this.hitSide * 1.2 * B[BR]; this.hitT += dt }
    this.feet(dt, gait, beat)
    this.pose(dt)
    this.first = false
  }

  /** which state it should be in (the graph finds the way there). `along`: m/s2 it speeds up; `go`: it must move or turn */
  protected goal(name: string, v: number, along: number, go: boolean, off: number, o: CreatureOrders): string {
    const K = this.kind, [warn, hit, after] = K.strike
    if (this.striking) { if (name === after) this.striking = false; return v > STAND && name !== warn && name !== hit && name !== after ? 'brake' : after } // no warning before it stands still
    if (name === warn || name === hit) return after // once begun it runs to its end
    if (v > STAND) return (along < -9 && v < K.fast) || (name === 'brake' && along < -3) ? 'brake' : v > (name === 'run' ? K.run - 0.6 : K.run) ? 'run' : 'walk'
    return o.gnaw ? 'gnaw' : go ? (off > 0 ? 'turn_l' : 'turn_r') : o.look ? 'look' : 'idle'
  }

  /** the body's curves of the state playing, into c */
  private curves(_dt: number): void {
    const C = this.rig.clips, s = this.state, c = this.c, clip = C.clips[s], CH = this.kind.channels
    if (clip) { const n = clip.ch.length / CH - 1; sample(clip, CH, n, this.t / clip.dur, !!clip.loop, c); return }
    const a = C.gaits[s === 'run' ? 'walk' : s]; sample(a, CH, a.n, this.phase, true, c)
    if (s === 'walk' || s === 'brake') { const k = smooth(this.speed, 0, s === 'walk' ? 1.6 : 3); for (let j = 0; j < CH; j++) c[j] *= k } // small steps move it less
    if (this.run > 1e-3 && (s === 'run' || s === 'walk')) { sample(C.gaits.run, CH, C.gaits.run.n, this.phase, true, B); for (let j = 0; j < CH; j++) c[j] += (B[j] - c[j]) * this.run }
  }

  /** each foot: stays, or swings to where it is wanted */
  private feet(dt: number, gait: boolean, beat: number): void {
    const C = this.rig.clips, K = this.kind, LEGS = K.legs, s = this.state, clip = C.clips[s], W = C.gaits[s === 'run' ? 'walk' : gait ? s : 'walk'], Q = C.gaits.run, run = this.run
    const len = W.len + (Q.len - W.len) * run, lift = W.lift + (Q.lift - W.lift) * run
    if (clip?.fold && !clip.steps?.length) { for (let l = 0; l < LEGS; l++) { const [a, b] = clip.fold[l]; this.tuck[l] = Math.max(this.tuck[l], smooth(this.t, a, b)); if (this.tuck[l] > 0) this.planted[l] = 0 } return }
    if (clip?.steps) { // the clip's own steps, on the ground where it began
      const c = Math.cos(this.clipYaw), n = Math.sin(this.clipYaw)
      for (let i = 0; i < clip.steps.length; i++) {
        const q: number[] = clip.steps[i], l = q[0], t0 = q[1], t1 = q[2]
        if (this.t < t0 || this.stepAt[l] >= i || (clip.fold && this.t >= clip.fold[l][0])) continue
        this.stepAt[l] = i
        if (this.tuck[l] > 0.01) { this.fx[l] = this.seen[l * 3]; this.fy[l] = this.seen[l * 3 + 1]; this.fz[l] = this.seen[l * 3 + 2]; this.tuck[l] = 0 } // from where it is drawn in to the rim
        this.lift(l, Math.max(0.02, t1 - this.t), q[6])
      }
      for (let l = 0; l < LEGS; l++) {
        const i = this.stepAt[l]
        if (clip.fold && this.t >= clip.fold[l][0]) { this.tuck[l] = Math.max(this.tuck[l], smooth(this.t, ...(clip.fold[l] as [number, number]))); this.planted[l] = 0; continue } // stepped, and now drawn in
        if (i < 0 || this.planted[l]) continue
        const q: number[] = clip.steps[i]; this.swing(l, dt, this.clipX + q[3] * c + q[5] * n, q[4], this.clipZ - q[3] * n + q[5] * c, false)
      }
      return
    }
    const yaw = this.yaw
    for (let l = 0; l < LEGS; l++) {
      this.tuck[l] *= Math.exp(-dt / 0.05)
      const on = W.on[l] + run * (frac(Q.on[l] - W.on[l] + 0.5) - 0.5), ph = frac(this.phase - on), down = ph < len
      const F = W.feet[l], G = Q.feet[l], rx = gait ? F[0] + (G[0] - F[0]) * run : F[0], rz = gait ? F[1] + (G[1] - F[1]) * run : F[1]
      if (this.planted[l]) {
        const big = K.big ?? 1; let go = false, dur = 0.12 * big, high = 0.06 * big
        if (gait) { if (!down) { go = true; dur = Math.max(0.045, (1 - ph) / beat); high = lift } }
        else { // standing: a foot out of its place steps back, three at a time at most
          const c = Math.cos(yaw), n = Math.sin(yaw), d = Math.hypot(this.fx[l] - this.x - rx * c - rz * n - this.off(l, 0, rx, rz), this.fz[l] - this.z + rx * n - rz * c - this.off(l, 2, rx, rz))
          if (d > TIDY * big) { go = true; for (let j = 0; j < LEGS; j++) if (!this.planted[j] && K.group[j] !== K.group[l]) go = false }
        }
        if (!go && this.across(l)) { go = true; dur = 0.075 * big; high = 0.085 * big } // it would cross head or shell
        if (!go && this.reachK[l] > (big > 1 ? 0.965 : 1.0)) { go = true; dur = 0.08 * big; high = 0.07 * big } // the leg can't hold it any longer
        if (go) this.lift(l, dur, high)
      }
      if (!this.planted[l]) {
        // where the body will be when it comes down, and half its stay ahead of its middle
        const left = this.d[l] * (1 - this.u[l]), stay = gait ? len / beat : 0, t = left + stay / 2
        const sx = this.vx + clamp(this.ax * left, -Math.abs(this.vx), Math.abs(this.vx)) * 0.5, sz = this.vz + clamp(this.az * left, -Math.abs(this.vz), Math.abs(this.vz)) * 0.5
        const y = yaw + this.om * t, c = Math.cos(y), n = Math.sin(y)
        this.swing(l, dt, this.x + sx * t + rx * c + rz * n + this.off(l, 0, rx, rz), 0, this.z + sz * t - rx * n + rz * c + this.off(l, 2, rx, rz))
      }
    }
  }
  /** how far the place of leg `l` has gone with its ring, along x (0) or z (2), for a foot at (fx, fz) in the rest pose: its hip swung (0.6 m at most), and the way from hip to foot turned */
  private off(l: number, k: 0 | 2, fx = 0, fz = 0): number {
    const K = this.kind, b = (K.leg0 + l * 3) * 3, c = Math.cos(this.yaw), n = Math.sin(this.yaw), ax = this.rig.rest[b], az = this.rig.rest[b + 2]; if (!K.follow || this.first) return 0
    const y = this.turned(l), d = fx || fz ? 1 : 0, rx = (fx - ax) * d, rz = (fz - az) * d, C = Math.cos(y) - c, N = Math.sin(y) - n
    return K.follow * (k ? clamp(this.P[b + 2] - this.z + ax * n - az * c, -0.6, 0.6) - rx * N + rz * C : clamp(this.P[b] - this.x - ax * c - az * n, -0.6, 0.6) + rx * C + rz * N)
  }
  /** which way the ring of leg `l` points (the body's way where nothing bends under the legs) */
  private turned(l: number): number { const o = (this.kind.legOn?.[l] ?? 1) * 9; return this.kind.follow && !this.first ? Math.atan2(this.R[o + 2], this.R[o + 8]) : this.yaw }
  private lift(l: number, dur: number, high: number): void { this.planted[l] = 0; this.u[l] = 0; this.d[l] = dur; this.lx[l] = this.fx[l]; this.ly[l] = this.fy[l]; this.lz[l] = this.fz[l]; this.up[l] = high * (this.kind.high?.[l] ?? 1) }
  /** where (x, z) lies for leg `l`: HIP[0] rad off its rest direction (above 0: toward the body's middle line), HIP[1] m from its hip; the answer: is it in the oval? */
  private seenFromHip(l: number, x: number, z: number): boolean {
    const K = this.kind, c = Math.cos(this.yaw), n = Math.sin(this.yaw), wx = x - this.x - this.off(l, 0), wz = z - this.z - this.off(l, 2), bx = wx * c - wz * n, bz = wx * n + wz * c, b = (K.leg0 + l * 3) * 3, o = this.rig.legs[l].out
    const q = this.turned(l) - this.yaw, ux = bx - this.rig.rest[b], uz = bz - this.rig.rest[b + 2], hx = ux * Math.cos(q) - uz * Math.sin(q), hz = ux * Math.sin(q) + uz * Math.cos(q)
    HIP[0] = Math.atan2(o[0] * hz - o[1] * hx, o[0] * hx + o[1] * hz) * K.inward[l]; HIP[1] = Math.hypot(hx, hz)
    return (bx / K.oval[0]) ** 2 + (bz / K.oval[1]) ** 2 < 1
  }
  private across(l: number): boolean { const on = this.seenFromHip(l, this.fx[l], this.fz[l]); return on || HIP[0] > this.kind.legIn || HIP[0] < -this.kind.legOut || HIP[1] < (this.kind.close ?? 0) }
  /** On its way: round the hip, never across the body (`round`), and never faster than a leg can go. */
  private swing(l: number, dt: number, tx: number, ty: number, tz: number, round = true): void {
    const K = this.kind, u = this.u[l] = Math.min(1, this.u[l] + dt / this.d[l]), k = u * u * (3 - 2 * u), last = u >= 1
    let x = this.lx[l] + (tx - this.lx[l]) * k, z = this.lz[l] + (tz - this.lz[l]) * k
    if (round) {
      this.seenFromHip(l, this.lx[l], this.lz[l]); const a0 = HIP[0], r0 = HIP[1]; this.seenFromHip(l, tx, tz)
      const a1 = clamp(HIP[0], -K.legOut, K.legIn * 0.9), a = clamp(a0 + (a1 - a0) * k, -K.legOut - 0.1, K.legIn + 0.05) * K.inward[l], r = within(K, r0 + (HIP[1] - r0) * k, this.rig.legs[l].size)
      const o = this.rig.legs[l].out, b = (K.leg0 + l * 3) * 3, ca = Math.cos(a), sa = Math.sin(a), q = this.turned(l) - this.yaw, ex = (o[0] * ca - o[1] * sa) * r, ez = (o[1] * ca + o[0] * sa) * r, bx = this.rig.rest[b] + ex * Math.cos(q) + ez * Math.sin(q), bz = this.rig.rest[b + 2] - ex * Math.sin(q) + ez * Math.cos(q), c = Math.cos(this.yaw), n = Math.sin(this.yaw)
      const cut = K.chord ?? 0, rx = this.x + bx * c + bz * n + this.off(l, 0), rz = this.z - bx * n + bz * c + this.off(l, 2); x = rx + (x - rx) * cut; z = rz + (z - rz) * cut
      if (cut) { const hx = this.x + this.rig.rest[b] * c + this.rig.rest[b + 2] * n + this.off(l, 0), hz = this.z - this.rig.rest[b] * n + this.rig.rest[b + 2] * c + this.off(l, 2), d = Math.hypot(x - hx, z - hz), f = within(K, d, this.rig.legs[l].size) / (d || 1); x = hx + (x - hx) * f; z = hz + (z - hz) * f } // never down where the leg can't hold it
    }
    const dx = x - this.fx[l], dz = z - this.fz[l], d = Math.hypot(dx, dz), most = K.footV(this.speed) * dt, q = d > most ? most / d : 1
    this.fx[l] += dx * q; this.fz[l] += dz * q
    const y = this.ly[l] + (ty - this.ly[l]) * k + (last && q === 1 ? 0 : Math.max(last ? 0.02 : 0, Math.sin(Math.PI * Math.min(1, u * 1.04)) * this.up[l]))
    this.fy[l] = round ? this.fy[l] + (last ? clamp(y - this.fy[l], -RISE * dt, RISE * dt) : y - this.fy[l]) : y // a foot that comes late stays up a little longer, without a jump
    if (last && q === 1 && (!round || this.fy[l] - ty < 0.012)) { this.planted[l] = 1; this.fy[l] = ty; this.landed |= 1 << l }
  }

  /** the kind's own parts: head, rear and whatever hangs on them, by `bone()`. `af`: m/s2 forward; `live`: 1, 0 once dead */
  protected abstract loose(dt: number, af: number, live: number): void
  protected abstract looseReset(): void
  private pose(dt: number): void {
    const c = this.c, R = this.R, P = this.P, rest = this.rig.rest, cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), ease = (tau: number) => 1 - Math.exp(-dt / tau), live = this.dead ? 1 - smooth(this.t, 0, 0.15) : 1
    // speed changes tip it: nose down when it brakes, back on its heels when it starts; into the turn when it runs
    const af = (this.ax * sn + this.az * cs) * live, al = (this.ax * cs - this.az * sn) * live
    this.leanP += (clamp(-af * 0.0062, -0.2, 0.28) - this.leanP) * ease(0.05); this.leanR += (clamp(-al * 0.0052, -0.24, 0.24) - this.leanR) * ease(0.05)
    euler(0, this.yaw, 0, E); for (let i = 0; i < 9; i++) R[i] = E[i]
    P[0] = this.x; P[1] = 0; P[2] = this.z
    euler(c[BP] + this.leanP, c[BW], c[BR] + this.leanR, E); mul(R, ROOT, E, BODY)
    const ox = rest[3] + c[BX], oy = rest[4] + c[BY] - 0.03 * Math.abs(this.leanP), oz = rest[5] + c[BZ]
    P[3] = this.x + R[0] * ox + R[2] * oz; P[4] = oy; P[5] = this.z + R[6] * ox + R[8] * oz
    // what the loose parts feel: the body going up and down, and it turning
    const vy = (P[4] - this.by) / dt, ay = this.first ? 0 : clamp((vy - this.vy) / dt, -90, 90); this.by = P[4]; this.vy = this.first ? 0 : vy; this.ay += (ay - this.ay) * ease(0.02)
    this.loose(dt, af, live)
    this.legs()
  }
  protected bone(b: number, p: number, pitch: number, yaw: number, roll: number, dx: number, dy: number, dz: number): void {
    euler(pitch, yaw, roll, E); this.place(b, p, dx, dy, dz)
  }
  /** round an axis (a unit one, of the rest shape) through its joint */
  protected hinge(b: number, p: number, x: number, y: number, z: number, a: number): void {
    const c = Math.cos(a), s = Math.sin(a), k = 1 - c
    E[0] = c + x * x * k; E[1] = x * y * k - z * s; E[2] = x * z * k + y * s; E[3] = y * x * k + z * s; E[4] = c + y * y * k; E[5] = y * z * k - x * s; E[6] = z * x * k - y * s; E[7] = z * y * k + x * s; E[8] = c + z * z * k
    this.place(b, p, 0, 0, 0)
  }
  /** bone `b` on its parent, turned by E */
  private place(b: number, p: number, dx: number, dy: number, dz: number): void {
    const R = this.R, P = this.P, rest = this.rig.rest, o = p * 9; mul(R, p, E, b)
    const x = rest[b * 3] - rest[p * 3] + dx, y = rest[b * 3 + 1] - rest[p * 3 + 1] + dy, z = rest[b * 3 + 2] - rest[p * 3 + 2] + dz
    for (let i = 0; i < 3; i++) P[b * 3 + i] = P[p * 3 + i] + R[o + i * 3] * x + R[o + i * 3 + 1] * y + R[o + i * 3 + 2] * z
  }
  private legs(): void {
    const R = this.R, P = this.P, rig = this.rig, rest = rig.rest, { legs: LEGS, leg0: LEG0, rearLeg, legOn } = this.kind
    for (let l = 0; l < LEGS; l++) {
      const b = LEG0 + l * 3, p = legOn ? legOn[l] : l >= rearLeg ? REAR : BODY, o = p * 9, hx = rest[b * 3] - rest[p * 3], hy = rest[b * 3 + 1] - rest[p * 3 + 1], hz = rest[b * 3 + 2] - rest[p * 3 + 2]
      const x = P[p * 3] + R[o] * hx + R[o + 1] * hy + R[o + 2] * hz, y = P[p * 3 + 1] + R[o + 3] * hx + R[o + 4] * hy + R[o + 5] * hz, z = P[p * 3 + 2] + R[o + 6] * hx + R[o + 7] * hy + R[o + 8] * hz
      let fx = this.fx[l], fy = this.fy[l], fz = this.fz[l]
      const k = this.tuck[l]
      if (k > 1e-3 && this.dead && !this.kind.curls) { // crumpled beside it, on the floor
        const q = rig.clips.rig.fallen[l], a = Math.atan2(R[11], R[17]), s = Math.sin(a), c = Math.cos(a), gx = P[3] + q[0] * c + q[1] * s, gz = P[5] - q[0] * s + q[1] * c
        fx += (gx - fx) * k; fy += (0.012 - fy) * k + Math.sin(Math.PI * k) * 0.07; fz += (gz - fz) * k
      } else if (k > 1e-3) { // drawn in under the body
        const q = rig.clips.rig[this.dead ? 'fallen' : 'fold'][l], gx = P[3] + R[9] * q[0] + R[10] * q[1] + R[11] * q[2], gy = P[4] + R[12] * q[0] + R[13] * q[1] + R[14] * q[2], gz = P[5] + R[15] * q[0] + R[16] * q[1] + R[17] * q[2]
        fx += (gx - fx) * k; fy += (Math.max(this.dead ? 0.015 : -9, gy) - fy) * k + Math.sin(Math.PI * k) * 0.10; fz += (gz - fz) * k
      }
      this.seen[l * 3] = fx; this.seen[l * 3 + 1] = fy; this.seen[l * 3 + 2] = fz
      const [qx, qz] = rig.legs[l].out
      solve(rig, l, x, y, z, fx, fy, fz, R[o + 1], R[o + 4], R[o + 7], R[o] * qx + R[o + 2] * qz, R[o + 3] * qx + R[o + 5] * qz, R[o + 6] * qx + R[o + 8] * qz)
      this.reachK[l] = strain
      P[b * 3] = x; P[b * 3 + 1] = y; P[b * 3 + 2] = z; P.set(JOINT, b * 3 + 3)
      const S = rig.legs[l].frames
      for (let s = 0; s < 3; s++) { // turn = the new frame x the rest frame, turned back
        const w = (b + s) * 9, e = s * 9
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[w + i * 3 + j] = SEG[e + i] * S[e + j] + SEG[e + 3 + i] * S[e + 3 + j] + SEG[e + 6 + i] * S[e + 6 + j]
      }
    }
  }
  /** how stretched each leg is, 1 = straight: a check */
  get stretch(): Float64Array { return this.reachK }
  /** where the tip of leg `l` is drawn: what the eye sees of a slide */
  tip(l: number, out: Float64Array): Float64Array {
    const b = this.kind.leg0 + l * 3 + 2, f = this.rig.clips.rig.foot[l], r = this.rig.rest, x = f[0] - r[b * 3], y = f[1] - r[b * 3 + 1], z = f[2] - r[b * 3 + 2], o = b * 9
    for (let i = 0; i < 3; i++) out[i] = this.P[b * 3 + i] + this.R[o + i * 3] * x + this.R[o + i * 3 + 1] * y + this.R[o + i * 3 + 2] * z
    return out
  }

  /** The matrices a shader multiplies the rest shape with, three rows of four a bone. A creature of another size lives in
   *  its own measure: give update() its place and speed divided by `size`, and the same `size` here. `y`: metres up. */
  write(d: Float32Array, at: number, size = 1, y = 0): void {
    const R = this.R, P = this.P, rest = this.rig.rest
    for (let b = 0; b < this.rig.n; b++) {
      const o = b * 9, q = b * 3, rx = rest[q], ry = rest[q + 1], rz = rest[q + 2], w = at + b * 12
      for (let i = 0; i < 3; i++) {
        const a = R[o + i * 3], e = R[o + i * 3 + 1], f = R[o + i * 3 + 2]
        d[w + i * 4] = a * size; d[w + i * 4 + 1] = e * size; d[w + i * 4 + 2] = f * size
        d[w + i * 4 + 3] = (P[q + i] - a * rx - e * ry - f * rz) * size + (i === 1 ? y : 0)
      }
    }
  }
}
const HIP = new Float64Array(2)
const within = (K: CreatureKind, r: number, k: number) => { r /= k; return k * (r < K.near ? K.near : r > K.far ? K.far + K.soft * (1 - Math.exp((K.far - r) / K.soft)) : r) }
/** R[to] = R[from] x m */
function mul(R: Float64Array, from: number, m: Float64Array, to: number): void {
  const a = from * 9, b = to * 9
  for (let i = 0; i < 3; i++) { const x = R[a + i * 3], y = R[a + i * 3 + 1], z = R[a + i * 3 + 2]; for (let j = 0; j < 3; j++) R[b + i * 3 + j] = x * m[j] + y * m[3 + j] + z * m[6 + j] }
}
