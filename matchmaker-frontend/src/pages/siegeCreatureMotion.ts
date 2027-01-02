// How a many-legged creature of The Diggings moves (docs/art/nexin-siege.md "How they move"). Numbers only, no three.js.
// The body's curves are baked clips (siegeScuttlerClips.json); the feet are real: a foot on the ground stays exactly
// where it came down until it lifts, and swings to where the body will be. So a planted foot never slides, straight or
// in a turn, the inside steps shorten by themselves, and braking is short quick steps. Two-jointed legs are solved from
// hip to foot, knee up. Feelers, head, rear and shell slabs hang on springs: they lag and settle after every step.
// Out: one 3 x 4 matrix a bone, for a texture. Nothing is allocated while it runs.
import { AnimFsm, type AnimGraph } from './animGraph'

export const LEGS = 6, CH = 19
type ClipData = { dur: number; loop?: boolean; ch: number[]; steps?: number[][]; tuck?: number[]; fold?: number[][]; shake?: number }
type GaitData = { ch: number[]; n: number; on: number[]; len: number; lift: number; feet: number[][] }
export type CreatureClips = { channels: string[]; rig: { bones: string[]; parent: number[]; rest: number[]; coxa: number; femur: number; tibia: number; legs: string[]; foot: number[][]; fold: number[][]; fallen: number[][] }; hole: number; gaits: Record<string, GaitData>; clips: Record<string, ClipData> }

export const TAU = Math.PI * 2
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI }
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const frac = (v: number) => v - Math.floor(v)

/** Rounds of steps a second at a ground speed: 1.4 m a round at 7 m/s. */
export const cadence = (v: number) => (v < 2 ? 1.7 + 0.6 * v : v < 7 ? 2.9 + 0.42 * (v - 2) : Math.min(6.4, v / 1.4))
/** m/s: below it stands, above it runs */
export const STAND = 0.3, RUN = 3.4
/** rad a second it can turn its body, and how far off it starts stepping round on the spot */
export const TURN = 11, TURN_AT = 0.3
/** m: a standing foot this far from its place steps back to it */
const TIDY = 0.06
/** rad: a foot stands at most this far off its leg's rest direction, toward the body's middle line and away from it; it swings a little wider */
export const LEG_IN = 0.78, LEG_OUT = 1.05
/** half width and length of the oval round shell and head that no foot stands in, and m/s a swinging foot may go: this much, and more the faster it runs */
export const OVAL = [0.245, 0.40] as const, FOOT_V = (v: number) => 8 + 1.35 * v
/** m: the pincers, drawn in under the head; rad: wide open */
const JAW_IN = 0.165, JAW_WIDE = 0.62
const A_MAX = 60
// where the curves are in a clip's row
const BX = 0, BY = 1, BZ = 2, BP = 3, BW = 4, BR = 5, RP = 6, RY = 7, HP = 8, HY = 9, HR = 10, JAW = 11, FP = 12, FS = 13, FD = 14, SA = 15, SB = 16, SPLIT = 17, JOUT = 18
// bones, in the rig's order
const ROOT = 0, BODY = 1, REAR = 2, HEAD = 3, JAW_L = 4, FEEL_L = 6, SLAB_A = 8, SLAB_B = 9, LEG0 = 10
const GROUP = [0, 1, 1, 0, 0, 1] // the two threes of a walk

/** everything worked out once from the clip file */
export type CreatureRig = { clips: CreatureClips; n: number; rest: Float64Array; legs: { out: [number, number]; frames: Float64Array }[]; reach: number }
export function makeRig(clips: CreatureClips): CreatureRig {
  const rest = Float64Array.from(clips.rig.rest), legs = []
  for (let l = 0; l < LEGS; l++) {
    const b = (LEG0 + l * 3) * 3, f = clips.rig.foot[l], h = [rest[b], rest[b + 1], rest[b + 2]], k = Math.hypot(f[0] - h[0], f[2] - h[2])
    legs.push({ out: [(f[0] - h[0]) / k, (f[2] - h[2]) / k] as [number, number], frames: new Float64Array(27) })
  }
  const rig = { clips, n: clips.rig.bones.length, rest, legs, reach: clips.rig.femur + clips.rig.tibia }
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
function solve(rig: CreatureRig, _l: number, hx: number, hy: number, hz: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number, ox: number, oy: number, oz: number): void {
  const R = rig.clips.rig
  let dx = fx - hx, dy = fy - hy, dz = fz - hz
  // outward in the body's own floor, leaning to the rest direction so a foot right under the hip has one too
  let k = dx * ux + dy * uy + dz * uz, ax = dx - ux * k + ox * 0.03, ay = dy - uy * k + oy * 0.03, az = dz - uz * k + oz * 0.03
  let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l
  const sx = ay * uz - az * uy, sy = az * ux - ax * uz, sz = ax * uy - ay * ux // the leg's hinge
  const cx = hx + ax * R.coxa * 0.94 + ux * R.coxa * 0.34, cy = hy + ay * R.coxa * 0.94 + uy * R.coxa * 0.34, cz = hz + az * R.coxa * 0.94 + uz * R.coxa * 0.34
  dx = fx - cx; dy = fy - cy; dz = fz - cz
  k = dx * sx + dy * sy + dz * sz; dx -= k * sx; dy -= k * sy; dz -= k * sz
  l = Math.hypot(dx, dy, dz) || 1e-6; strain = l / rig.reach
  const L = clamp(l, Math.abs(R.tibia - R.femur) * 1.08, rig.reach * 0.998); dx /= l; dy /= l; dz /= l
  const ca = (R.femur * R.femur + L * L - R.tibia * R.tibia) / (2 * R.femur * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca))
  // up in the leg's plane, square to hip-foot: the knee's side
  let nx = sy * dz - sz * dy, ny = sz * dx - sx * dz, nz = sx * dy - sy * dx
  if (nx * (ux + ax) + ny * (uy + ay) + nz * (uz + az) < 0) { nx = -nx; ny = -ny; nz = -nz }
  const kx = cx + (dx * ca + nx * sa) * R.femur, ky = cy + (dy * ca + ny * sa) * R.femur, kz = cz + (dz * ca + nz * sa) * R.femur
  const ex = cx + dx * L, ey = cy + dy * L, ez = cz + dz * L
  JOINT[0] = cx; JOINT[1] = cy; JOINT[2] = cz; JOINT[3] = kx; JOINT[4] = ky; JOINT[5] = kz
  seg(0, cx - hx, cy - hy, cz - hz, sx, sy, sz); seg(9, kx - cx, ky - cy, kz - cz, sx, sy, sz); seg(18, ex - kx, ey - ky, ez - kz, sx, sy, sz)
}
function seg(o: number, dx: number, dy: number, dz: number, sx: number, sy: number, sz: number): void {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
  SEG[o] = dx; SEG[o + 1] = dy; SEG[o + 2] = dz; SEG[o + 3] = sx; SEG[o + 4] = sy; SEG[o + 5] = sz
  SEG[o + 6] = dy * sz - dz * sy; SEG[o + 7] = dz * sx - dx * sz; SEG[o + 8] = dx * sy - dy * sx
}

const B = new Float64Array(CH), E = new Float64Array(9)
/** row `t` of a clip (rows, between two of them) into `out` */
function sample(c: { ch: number[] }, n: number, t: number, loop: boolean, out: Float64Array): void {
  const q = loop ? frac(t) * n : clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), k = q - i, a = i * CH, b = a + CH, d = c.ch
  for (let j = 0; j < CH; j++) out[j] = (d[a + j] + (d[b + j] - d[a + j]) * k) * 0.001
}
/** turn: yaw, then pitch (nose down), then roll (left side up); columns are left, up, forward; row by row */
function euler(pitch: number, yaw: number, roll: number, m: Float64Array): void {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll)
  m[0] = cy * cr + sy * sp * sr; m[1] = -cy * sr + sy * sp * cr; m[2] = sy * cp
  m[3] = cp * sr; m[4] = cp * cr; m[5] = -sp
  m[6] = -sy * cr + cy * sp * sr; m[7] = sy * sr + cy * sp * cr; m[8] = cy * cp
}

/** A part on a spring: it lags behind, and swings past once. */
class Spring { x = 0; v = 0; step(to: number, dt: number, w: number, z: number, push = 0): number { this.v += (w * w * (to - this.x) - 2 * z * w * this.v + push) * dt; this.x += this.v * dt; return this.x } reset(x = 0): void { this.x = x; this.v = 0 } }

export type CreatureOrders = { /** it searches: it lost whom it saw */ look?: boolean; /** it eats at a building */ gnaw?: boolean }
const NONE: CreatureOrders = {}

export class CreatureMotion {
  readonly fsm: AnimFsm
  /** yaw: 0 faces +z (south on screen), a quarter turn +x (east), as the soldiers */
  yaw = 0
  phase = 0
  speed = 0
  /** 0 walks, 1 runs */
  run = 0
  /** each foot: where it is, on the ground or not */
  readonly fx = new Float64Array(LEGS); readonly fy = new Float64Array(LEGS); readonly fz = new Float64Array(LEGS)
  readonly planted = new Uint8Array(LEGS)
  /** bit per foot that came down in the last update: dust and sound */
  landed = 0
  /** s in the state playing */
  t = 0
  dead = false
  /** each bone's turn (rows) and its joint's place, world */
  readonly R: Float64Array; readonly P: Float64Array
  private now = 0; private x = 0; private z = 0; private vx = 0; private vz = 0; private ax = 0; private az = 0; private om = 0; private face = 0; private first = true
  private u = new Float64Array(LEGS).fill(1); private d = new Float64Array(LEGS); private lx = new Float64Array(LEGS); private ly = new Float64Array(LEGS); private lz = new Float64Array(LEGS); private up = new Float64Array(LEGS)
  private stepAt = new Int8Array(LEGS) // the clip's step this foot is on, -1 none
  private tuck = new Float64Array(LEGS) // folded in under the body, 0..1
  private seen = new Float64Array(LEGS * 3) // where each foot was last drawn
  private c = new Float64Array(CH); private was = new Float64Array(CH); private gap = new Float64Array(CH); private gapT = 1; private gapS = 0.1
  private biting = false; private dieClip: 'die_front' | 'die_back' | null = null; private clipX = 0; private clipZ = 0; private clipYaw = 0
  private hitT = 9; private hitClip: ClipData; private hitSide = 0; private hitK = 1
  private by = 0.3; private vy = 0; private ay = 0; private leanP = 0; private leanR = 0
  private sFp = new Spring(); private sFl = new Spring(); private sFr = new Spring(); private sRy = new Spring(); private sRp = new Spring(); private sHy = new Spring(); private sA = new Spring(); private sB = new Spring()
  private reachK = new Float64Array(LEGS)

  /** `seed` 0..1: its own beat and place in the round, so no two step in time */
  constructor(readonly rig: CreatureRig, readonly graph: AnimGraph, readonly seed = 0) {
    this.fsm = new AnimFsm(graph); this.R = new Float64Array(rig.n * 9); this.P = new Float64Array(rig.n * 3); this.hitClip = rig.clips.clips.hit_front; this.reset(0, 0, 0)
  }
  get state(): string { return this.graph.names[this.fsm.s] }
  /** the strike's moment: the pincers shut, once per bite */
  get bites(): boolean { return this.state === 'hop_bite' && this.t >= 0.13 }

  /** Stands at a place at once (first seen). */
  reset(x: number, z: number, yaw: number): void {
    this.x = x; this.z = z; this.yaw = this.face = yaw; this.vx = this.vz = this.ax = this.az = this.om = this.speed = this.run = 0; this.phase = frac(this.seed * 7.13); this.t = this.seed * 3; this.dead = this.biting = false; this.dieClip = null
    this.fsm.snap(this.graph.ids.idle, this.now); this.gapT = this.gapS = 1; this.hitT = 9; this.first = true; this.by = this.rig.rest[4]; this.vy = this.ay = this.leanP = this.leanR = 0
    for (const s of [this.sFp, this.sFl, this.sFr, this.sRy, this.sRp, this.sHy, this.sA, this.sB]) s.reset()
    const c = Math.cos(yaw), n = Math.sin(yaw)
    for (let l = 0; l < LEGS; l++) { const f = this.rig.clips.rig.foot[l]; this.fx[l] = x + f[0] * c + f[2] * n; this.fz[l] = z - f[0] * n + f[2] * c; this.fy[l] = 0; this.planted[l] = 1; this.u[l] = 1; this.tuck[l] = 0; this.stepAt[l] = -1 }
  }
  /** Comes up out of a hole: it will stand at (x, z), the hole's middle is `rig.clips.hole` metres behind it. */
  climb(x: number, z: number, yaw: number): void { this.reset(x, z, yaw); this.fsm.snap(this.graph.ids.climb_out, this.now); this.enter() }
  /** Brakes if it must, drops flat, hops and bites. */
  bite(): void { if (!this.dead) this.biting = true }
  hit(dx: number, dz: number): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    const front = dx * s + dz * c <= 0; this.hitClip = this.rig.clips.clips[front ? 'hit_front' : 'hit_back']; this.hitK = front && this.speed < STAND ? 2 : 1; // nothing else moves then: it must still be seen
    this.hitSide = clamp(dx * c - dz * s, -1, 1); this.hitT = 0
  }
  die(dx: number, dz: number): void { if (this.dead) return; this.dead = true; this.dieClip = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) > 0 ? 'die_back' : 'die_front' }
  /** it lies still: it need not be worked out again */
  get still(): boolean { return this.dead && this.t > 1.2 }

  private enter(): void { // a new state: what it starts from, and its steps start anew
    this.t = 0; this.clipX = this.x; this.clipZ = this.z; this.clipYaw = this.yaw; this.stepAt.fill(-1)
    const c = this.rig.clips.clips[this.state]
    if (c?.tuck) for (let l = 0; l < LEGS; l++) { this.tuck[l] = c.tuck[l]; this.planted[l] = 0 }
  }

  update(dt: number, x: number, z: number, vx: number, vz: number, face: number, o: CreatureOrders = NONE): void {
    if (dt <= 0) return
    const ease = (tau: number) => 1 - Math.exp(-dt / tau), C = this.rig.clips
    this.now += dt; this.landed = 0
    const ax = (vx - this.vx) / dt, az = (vz - this.vz) / dt, am = Math.hypot(ax, az), ak = am > A_MAX ? A_MAX / am : 1
    this.ax += (ax * ak - this.ax) * ease(0.05); this.az += (az * ak - this.az) * ease(0.05)
    this.x = x; this.z = z; this.vx = vx; this.vz = vz; this.speed = Math.hypot(vx, vz); this.face = face
    const v = this.speed, along = v > 0.1 ? (this.ax * vx + this.az * vz) / v : 0
    // the body turns as fast as it can, never at once; on the spot only when it must
    const was = this.state, held = was === 'crouch' || was === 'hop_bite' || was === 'settle' || was === 'climb_out' || was === 'gnaw' || this.dead
    const off = wrap(face - this.yaw), turning = was === 'turn_l' || was === 'turn_r', go = v > STAND || Math.abs(off) > (turning ? 0.04 : TURN_AT)
    const want = held || !go ? 0 : clamp(off / 0.07, -TURN, TURN) * (v > STAND ? 1 : 0.6)
    this.om += (want - this.om) * ease(0.045); this.yaw = wrap(this.yaw + this.om * dt)

    // ---- which state (the graph decides the way there)
    const f = this.fsm, g = this.graph, name = this.state
    let goal: string
    if (this.dieClip) goal = this.dieClip
    else if (this.biting) { goal = v > STAND && name !== 'crouch' && name !== 'hop_bite' && name !== 'settle' ? 'brake' : 'settle'; if (name === 'settle') this.biting = false } // no warning before it stands still
    else if (name === 'crouch' || name === 'hop_bite') goal = 'settle' // once begun it runs to its end
    else if (v > STAND) goal = (along < -9 && v < 6.9) || (name === 'brake' && along < -3) ? 'brake' : v > (name === 'run' ? RUN - 0.6 : RUN) ? 'run' : 'walk'
    else goal = o.gnaw ? 'gnaw' : go ? (off > 0 ? 'turn_l' : 'turn_r') : o.look ? 'look' : 'idle'
    if (g.names[f.target] !== goal) f.request(g.ids[goal], this.now)
    const clip = C.clips[name]
    f.step(this.now, this.t, !!clip && !clip.loop && this.t >= clip.dur - 1e-6)
    if (f.changed) { // the curves go on from where they are, and the difference dies away
      this.was.set(this.c); this.enter(); this.gapT = 0; this.gapS = Math.max(0.01, f.fade || 0.1); this.curves(0); for (let j = 0; j < CH; j++) this.gap[j] = this.was[j] - this.c[j]
    } else this.t += dt
    const now = this.state, gait = now === 'walk' || now === 'run' || now === 'brake' || turningState(now)
    this.run += ((now === 'run' ? 1 : 0) - this.run) * ease(now === 'run' ? 0.07 : 0.05)
    const beat = (v > STAND ? cadence(v) : 1.6 + Math.min(1.6, Math.abs(this.om) * 0.35)) * (0.96 + 0.08 * this.seed) * (now === 'brake' ? 1.25 : 1)
    if (gait) this.phase = frac(this.phase + beat * dt)
    this.curves(dt)
    this.gapT += dt
    const k = 1 - smooth(this.gapT, 0, this.gapS)
    if (k > 0) for (let j = 0; j < CH; j++) this.c[j] += this.gap[j] * k
    if (this.hitT < this.hitClip.dur) { const h = this.hitClip; sample(h, h.ch.length / CH - 1, this.hitT / h.dur, false, B); for (let j = 0; j < CH; j++) this.c[j] += B[j] * this.hitK; this.c[BX] += this.hitSide * 0.35 * Math.abs(B[BZ]); this.c[BR] -= this.hitSide * 1.2 * B[BR]; this.hitT += dt }
    this.feet(dt, gait, beat)
    this.pose(dt)
    this.first = false
  }

  /** the body's curves of the state playing, into c */
  private curves(_dt: number): void {
    const C = this.rig.clips, s = this.state, c = this.c, clip = C.clips[s]
    if (clip) { const n = clip.ch.length / CH - 1; sample(clip, n, this.t / clip.dur, !!clip.loop, c); return }
    const a = C.gaits[s === 'run' ? 'walk' : s]; sample(a, a.n, this.phase, true, c)
    if (s === 'walk' || s === 'brake') { const k = smooth(this.speed, 0, s === 'walk' ? 1.6 : 3); for (let j = 0; j < CH; j++) c[j] *= k } // small steps move it less
    if (this.run > 1e-3 && (s === 'run' || s === 'walk')) { sample(C.gaits.run, C.gaits.run.n, this.phase, true, B); for (let j = 0; j < CH; j++) c[j] += (B[j] - c[j]) * this.run }
  }

  /** each foot: stays, or swings to where it is wanted */
  private feet(dt: number, gait: boolean, beat: number): void {
    const C = this.rig.clips, s = this.state, clip = C.clips[s], W = C.gaits[s === 'run' ? 'walk' : gait ? s : 'walk'], Q = C.gaits.run, run = this.run
    const len = W.len + (Q.len - W.len) * run, lift = W.lift + (Q.lift - W.lift) * run
    if (clip?.fold) { for (let l = 0; l < LEGS; l++) { const [a, b] = clip.fold[l]; this.tuck[l] = Math.max(this.tuck[l], smooth(this.t, a, b)); if (this.tuck[l] > 0) this.planted[l] = 0 } return }
    if (clip?.steps) { // the clip's own steps, on the ground where it began
      const c = Math.cos(this.clipYaw), n = Math.sin(this.clipYaw)
      for (let i = 0; i < clip.steps.length; i++) {
        const q: number[] = clip.steps[i], l = q[0], t0 = q[1], t1 = q[2]
        if (this.t < t0 || this.stepAt[l] >= i) continue
        this.stepAt[l] = i
        if (this.tuck[l] > 0.01) { this.fx[l] = this.seen[l * 3]; this.fy[l] = this.seen[l * 3 + 1]; this.fz[l] = this.seen[l * 3 + 2]; this.tuck[l] = 0 } // from where it is drawn in to the rim
        this.lift(l, Math.max(0.02, t1 - this.t), q[6])
      }
      for (let l = 0; l < LEGS; l++) {
        const i = this.stepAt[l]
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
        let go = false, dur = 0.12, high = 0.06
        if (gait) { if (!down) { go = true; dur = Math.max(0.045, (1 - ph) / beat); high = lift } }
        else { // standing: a foot out of its place steps back, three at a time at most
          const c = Math.cos(yaw), n = Math.sin(yaw), d = Math.hypot(this.fx[l] - this.x - rx * c - rz * n, this.fz[l] - this.z + rx * n - rz * c)
          if (d > TIDY) { go = true; for (let j = 0; j < LEGS; j++) if (!this.planted[j] && GROUP[j] !== GROUP[l]) go = false }
        }
        if (!go && this.across(l)) { go = true; dur = 0.075; high = 0.085 } // it would cross head or shell
        if (!go && this.reachK[l] > 1.0) { go = true; dur = 0.08; high = 0.07 } // the leg can't hold it any longer
        if (go) this.lift(l, dur, high)
      }
      if (!this.planted[l]) {
        // where the body will be when it comes down, and half its stay ahead of its middle
        const left = this.d[l] * (1 - this.u[l]), stay = gait ? len / beat : 0, t = left + stay / 2
        const sx = this.vx + clamp(this.ax * left, -Math.abs(this.vx), Math.abs(this.vx)) * 0.5, sz = this.vz + clamp(this.az * left, -Math.abs(this.vz), Math.abs(this.vz)) * 0.5
        const y = yaw + this.om * t, c = Math.cos(y), n = Math.sin(y)
        this.swing(l, dt, this.x + sx * t + rx * c + rz * n, 0, this.z + sz * t - rx * n + rz * c)
      }
    }
  }
  private lift(l: number, dur: number, high: number): void { this.planted[l] = 0; this.u[l] = 0; this.d[l] = dur; this.lx[l] = this.fx[l]; this.ly[l] = this.fy[l]; this.lz[l] = this.fz[l]; this.up[l] = high }
  /** where (x, z) lies for leg `l`: HIP[0] rad off its rest direction (above 0: toward the body's middle line), HIP[1] m from its hip; the answer: is it in the oval? */
  private seenFromHip(l: number, x: number, z: number): boolean {
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw), wx = x - this.x, wz = z - this.z, bx = wx * c - wz * n, bz = wx * n + wz * c, b = (LEG0 + l * 3) * 3, o = this.rig.legs[l].out
    const hx = bx - this.rig.rest[b], hz = bz - this.rig.rest[b + 2]
    HIP[0] = Math.atan2(o[0] * hz - o[1] * hx, o[0] * hx + o[1] * hz) * inward(l); HIP[1] = Math.hypot(hx, hz)
    return (bx / OVAL[0]) ** 2 + (bz / OVAL[1]) ** 2 < 1
  }
  private across(l: number): boolean { const on = this.seenFromHip(l, this.fx[l], this.fz[l]); return on || HIP[0] > LEG_IN || HIP[0] < -LEG_OUT }
  /** On its way: round the hip, never across the body (`round`), and never faster than a leg can go. */
  private swing(l: number, dt: number, tx: number, ty: number, tz: number, round = true): void {
    const u = this.u[l] = Math.min(1, this.u[l] + dt / this.d[l]), k = u * u * (3 - 2 * u), last = u >= 1
    let x = this.lx[l] + (tx - this.lx[l]) * k, z = this.lz[l] + (tz - this.lz[l]) * k
    if (round) {
      this.seenFromHip(l, this.lx[l], this.lz[l]); const a0 = HIP[0], r0 = HIP[1]; this.seenFromHip(l, tx, tz)
      const a1 = clamp(HIP[0], -LEG_OUT, LEG_IN * 0.9), a = clamp(a0 + (a1 - a0) * k, -LEG_OUT - 0.1, LEG_IN + 0.05) * inward(l), r = within(r0 + (HIP[1] - r0) * k)
      const o = this.rig.legs[l].out, b = (LEG0 + l * 3) * 3, ca = Math.cos(a), sa = Math.sin(a), bx = this.rig.rest[b] + (o[0] * ca - o[1] * sa) * r, bz = this.rig.rest[b + 2] + (o[1] * ca + o[0] * sa) * r, c = Math.cos(this.yaw), n = Math.sin(this.yaw)
      x = this.x + bx * c + bz * n; z = this.z - bx * n + bz * c
    }
    const dx = x - this.fx[l], dz = z - this.fz[l], d = Math.hypot(dx, dz), most = FOOT_V(this.speed) * dt, q = d > most ? most / d : 1
    this.fx[l] += dx * q; this.fz[l] += dz * q
    this.fy[l] = this.ly[l] + (ty - this.ly[l]) * k + (last && q === 1 ? 0 : Math.max(last ? 0.03 : 0, Math.sin(Math.PI * Math.min(1, u * 1.04)) * this.up[l]))
    if (last && q === 1) { this.planted[l] = 1; this.fy[l] = ty; this.landed |= 1 << l }
  }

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
    const J = c[JAW] * JAW_WIDE, ji = -JAW_IN * (1 - c[JOUT]), sp = c[SPLIT]
    const rp = this.sRp.step(c[RP], dt, 26, 0.45, this.ay * 0.9), ry = this.sRy.step(c[RY] - clamp(this.om * 0.055, -0.4, 0.4), dt, 17, 0.42), hy = this.sHy.step(clamp(c[HY] + wrap(this.face - this.yaw) * 0.45 * live + this.om * 0.03, -0.75, 0.75), dt, 24, 0.7)
    const fp = this.sFp.step(c[FP], dt, 15, 0.30, -this.ay * 2.4 - af * 1.2), fl = this.sFl.step(c[FS] + c[FD] - this.om * 0.08, dt, 14, 0.30), fr = this.sFr.step(c[FS] - c[FD] + this.om * 0.08, dt, 14, 0.30)
    const a = Math.max(-0.03, this.sA.step(c[SA], dt, 24, 0.28, -this.ay * 1.4)), b = Math.max(-0.03, this.sB.step(c[SB], dt, 21, 0.26, -this.ay * 1.8))
    this.bone(REAR, BODY, rp, ry, 0, 0, 0, 0)
    this.bone(HEAD, BODY, c[HP], hy, c[HR], 0, 0, 0)
    this.bone(JAW_L, HEAD, 0, J, 0, 0, 0, ji); this.bone(JAW_L + 1, HEAD, 0, -J, 0, 0, 0, ji)
    this.bone(FEEL_L, HEAD, -fp, fl, 0, 0, 0, 0); this.bone(FEEL_L + 1, HEAD, -fp, -fr, 0, 0, 0, 0)
    this.bone(SLAB_A, BODY, a + sp * 0.10, sp * 0.16, sp * -0.20, sp * 0.045, sp * 0.012, sp * 0.055) // the slabs turn about their front edge: the back of them lifts
    this.bone(SLAB_B, REAR, b + sp * 0.06, sp * -0.22, sp * 0.16, sp * -0.055, sp * -0.015, sp * -0.060)
    this.legs()
  }
  private bone(b: number, p: number, pitch: number, yaw: number, roll: number, dx: number, dy: number, dz: number): void {
    const R = this.R, P = this.P, rest = this.rig.rest, o = p * 9
    euler(pitch, yaw, roll, E); mul(R, p, E, b)
    const x = rest[b * 3] - rest[p * 3] + dx, y = rest[b * 3 + 1] - rest[p * 3 + 1] + dy, z = rest[b * 3 + 2] - rest[p * 3 + 2] + dz
    for (let i = 0; i < 3; i++) P[b * 3 + i] = P[p * 3 + i] + R[o + i * 3] * x + R[o + i * 3 + 1] * y + R[o + i * 3 + 2] * z
  }
  private legs(): void {
    const R = this.R, P = this.P, rig = this.rig, rest = rig.rest
    for (let l = 0; l < LEGS; l++) {
      const b = LEG0 + l * 3, p = l > 3 ? REAR : BODY, o = p * 9, hx = rest[b * 3] - rest[p * 3], hy = rest[b * 3 + 1] - rest[p * 3 + 1], hz = rest[b * 3 + 2] - rest[p * 3 + 2]
      const x = P[p * 3] + R[o] * hx + R[o + 1] * hy + R[o + 2] * hz, y = P[p * 3 + 1] + R[o + 3] * hx + R[o + 4] * hy + R[o + 5] * hz, z = P[p * 3 + 2] + R[o + 6] * hx + R[o + 7] * hy + R[o + 8] * hz
      let fx = this.fx[l], fy = this.fy[l], fz = this.fz[l]
      const k = this.tuck[l]
      if (k > 1e-3 && this.dead) { // crumpled beside it, on the floor
        const q = rig.clips.rig.fallen[l], a = Math.atan2(R[11], R[17]), s = Math.sin(a), c = Math.cos(a), gx = P[3] + q[0] * c + q[1] * s, gz = P[5] - q[0] * s + q[1] * c
        fx += (gx - fx) * k; fy += (0.012 - fy) * k + Math.sin(Math.PI * k) * 0.07; fz += (gz - fz) * k
      } else if (k > 1e-3) { // drawn in under the body
        const q = rig.clips.rig.fold[l], gx = P[3] + R[9] * q[0] + R[10] * q[1] + R[11] * q[2], gy = P[4] + R[12] * q[0] + R[13] * q[1] + R[14] * q[2], gz = P[5] + R[15] * q[0] + R[16] * q[1] + R[17] * q[2]
        fx += (gx - fx) * k; fy += (gy - fy) * k + Math.sin(Math.PI * k) * 0.10; fz += (gz - fz) * k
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
    const b = LEG0 + l * 3 + 2, f = this.rig.clips.rig.foot[l], r = this.rig.rest, x = f[0] - r[b * 3], y = f[1] - r[b * 3 + 1], z = f[2] - r[b * 3 + 2], o = b * 9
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
/** m from the hip: a foot on its way never comes right under it, nor further than the leg reaches */
const within = (r: number) => r < 0.2 ? 0.2 : r > 0.52 ? 0.52 + 0.1 * (1 - Math.exp((0.52 - r) / 0.1)) : r
/** which way round is toward the middle line: legs are left, right; front, middle, rear. The middle pair has no inside */
const inward = (l: number) => ((l & 1) === 0 ? 1 : -1) * (l > 3 ? -1 : 1)
const turningState = (s: string) => s === 'turn_l' || s === 'turn_r'
/** R[to] = R[from] x m */
function mul(R: Float64Array, from: number, m: Float64Array, to: number): void {
  const a = from * 9, b = to * 9
  for (let i = 0; i < 3; i++) { const x = R[a + i * 3], y = R[a + i * 3 + 1], z = R[a + i * 3 + 2]; for (let j = 0; j < 3; j++) R[b + i * 3 + j] = x * m[j] + y * m[3 + j] + z * m[6 + j] }
}
