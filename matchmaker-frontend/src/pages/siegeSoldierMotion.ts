// Nexin Siege: how a soldier's legs follow his real velocity (docs/art/nexin-siege.md "Movement", checks 4 and 5).
// Numbers only, no three.js. Each frame: update() turns velocity and aim into gait clip weights, one shared step phase,
// body yaw, lean and hip drop; then plant() takes where the blended clips put each foot and answers where it really
// goes: a foot on the ground stays exactly where it landed until it lifts. So steps shorten as he brakes, the outside
// foot plants in a reversal, and standing turns are real steps. Never lags the server: only feet, lean and clips change.
import clips from './siegeSoldierClips.json'

type ClipInfo = { dur: number; loop: boolean; vel: number[]; feet?: Record<'L' | 'R', { on: number; len: number; x: number; z: number }> }
export const CLIP_INFO = clips as unknown as Record<string, ClipInfo>

export const TAU = Math.PI * 2
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI }
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const frac = (v: number) => v - Math.floor(v)

/** Gait clips by the angle between the move and the facing (0 forward, +90 deg his right). The pack's own forward-left
 *  and backward-right clips turn the pelvis the other way round, so those two diagonals are blends of their neighbours. */
const RING: readonly (readonly [number, string])[] = [[0, 'run_f'], [45, 'run_fr'], [90, 'run_r'], [180, 'run_b'], [225, 'run_bl'], [270, 'run_l'], [360, 'run_f']]
const WALK_RING: readonly (readonly [number, string])[] = [[0, 'walk_f'], [90, 'walk_r'], [180, 'walk_b'], [270, 'walk_l'], [360, 'walk_f']]
export const GAITS = ['run_f', 'run_fr', 'run_r', 'run_b', 'run_bl', 'run_l', 'walk_f', 'walk_r', 'walk_b', 'walk_l', 'sprint'] as const
const GI: Record<string, number> = Object.fromEntries(GAITS.map((g, i) => [g, i]))
const GAIT_INFO = GAITS.map((g) => CLIP_INFO[g])
const GAIT_STRIDE = GAIT_INFO.map((c) => Math.hypot(c.vel[0], c.vel[1]) * c.dur)
/** Clip contact starts are near 0.4 (left) and 0.9 (right); stored 0.0-0.3 means "past the wrap". */
const BASE_ON = [0.4, 0.9]
const FEET = GAIT_INFO.map((c) => (['L', 'R'] as const).map((k, i) => { const f = c.feet![k]; return { on: BASE_ON[i] + wrap((f.on - BASE_ON[i]) * TAU) / TAU, len: f.len, x: f.x, z: f.z } }))

/** Steps a second / 2 at a ground speed: quick short steps when slow, so a stop reads as braking steps. */
export const cadence = (s: number) => 1.55 + 0.45 * smooth(s, 0.5, 4.5) + 0.25 * smooth(s, 4.5, 7)
/** m/s: below it the soldier stands (the server's own stop is at 5% of top speed). */
export const STAND = 0.34
export const TURN_AT = Math.PI / 3
/** rad: the chest twists no further than this from the hips; past it the hips whip round after it (the gun never waits) */
export const TWIST_MAX = 1.65
/** rad a second of that whip: a 170-degree flick takes the hips three frames, never one */
export const WHIP = 30
/** m: a planted foot this far behind its stride lifts early (a reversal, a hard start). */
export const OVERSTRETCH = 0.34
/** rad at the full 36 m/s2 of a key press, and the hips' drop (m). */
export const LEAN = 0.24, DROP = 0.085
const A_MAX = 36
/** what weighs on him. over: how far past his limit, as a part of it (0 and below: nothing; 0.5: he can't move); push:
 *  the way he tries to go all the same, when he is stuck */
export type Burden = { over?: number; pushX?: number; pushZ?: number }
/** the limit past which nobody moves (numbers doc, section 5) */
export const STUCK = 0.5
/** rad: an overloaded man bows this far forward, rolls this far to each side; m: and sinks this far in his knees */
const BOW = 0.3, ROLL = 0.1, SAG = 0.1
/** s of one heave of a man who is stuck */
export const HEAVE_S = 1.15

export type Foot = {
  planted: boolean
  /** world position of the ball of the foot, its height above its flat-foot height, and its extra yaw over the clip */
  x: number; z: number; h: number; yaw: number
  /** the world yaw it was planted at (body yaw then) */
  at: number
  // swing: progress 0..1, seconds, where it came from relative to its target, and the arc it gets on top of the clip
  u: number; dur: number; ox: number; oz: number; oyaw: number; lift: number; forced: boolean
  /** where the stride wants it now */
  qx: number; qz: number
}
const foot = (): Foot => ({ planted: true, x: 0, z: 0, h: 0, yaw: 0, at: 0, u: 1, dur: 0.2, ox: 0, oz: 0, oyaw: 0, lift: 0, forced: false, qx: 0, qz: 0 })

/** Every class's top speed, m/s (the game's: siegeGear.json; siegeGear.test.ts compares them). */
export const TOPS = { rifleman: 4.5, heavy: 3.6, medic: 4.65, engineer: 4.2, infiltrator: 4.95 } as const
export type MotionState = 'idle' | 'turn' | 'strain' | 'move' | 'brake' | 'reverse' | 'sprint'

export class SoldierMotion {
  /** yaw: 0 faces +Z (south on screen), +90 deg faces +X (east). */
  body = 0
  aim = 0
  state: MotionState = 'idle'
  /** the shared step phase, 0..1: a gait clip's time = phase x its length */
  phase = 0
  /** weight per GAITS entry; `still` = the idle clip's */
  readonly w = new Float64Array(GAITS.length)
  still = 1
  /** lean: world-space tilt toward (x, z), rad; drop: hips down, m */
  leanX = 0; leanZ = 0; drop = 0
  /** rad he leans to his left: a loaded man rolls over the foot he stands on */
  sway = 0
  /** 0 free, 1 stuck fast: eased */
  load = 0
  private heavy = 0; private heave = 0
  /** the stride's stretch over the blended clip's own */
  k = 1
  readonly left = foot()
  readonly right = foot()
  speed = 0
  /** how fast his class runs, m/s: a sprint is what goes beyond it */
  top: number = TOPS.rifleman
  ax = 0; az = 0
  private x = 0; private z = 0; private vx = 0; private vz = 0
  private sx = 0; private sz = 0 // the move in the body's frame (left +x, forward +z), smoothed
  private cx = [0, 0]; private cz = [0, 0]; private on = [0.4, 0.9]; private len = [0.35, 0.35] // the blend's feet
  private mx = 0; private mz = 1 // the blended clips' own travel direction, body frame
  private revT = 1
  private started = false

  /** Stand at a place at once (spawn, seen again). */
  reset(x: number, z: number, aim: number): void {
    this.x = x; this.z = z; this.body = this.aim = aim; this.vx = this.vz = this.sx = this.sz = this.ax = this.az = 0
    this.w.fill(0); this.still = 1; this.leanX = this.leanZ = this.drop = 0; this.state = 'idle'; this.started = false; this.revT = 1; this.speed = 0; this.sway = this.load = this.heave = 0
  }

  get moving(): boolean { return this.state !== 'idle' && this.state !== 'turn' && this.state !== 'strain' }
  /** steps a second / 2 now: a heavy takes them slower, a loaded man slower still */
  private get pace(): number { return cadence(this.speed) * (1 - 0.1 * this.heavy) * (1 - 0.34 * this.load) }

  update(dt: number, x: number, z: number, vx: number, vz: number, aim: number, sprint = false, b: Burden = NONE, heavy = 0): void {
    if (dt <= 0) return
    this.x = x; this.z = z; this.aim = aim
    const pv = this.vx * vx + this.vz * vz
    const ease = (tau: number) => 1 - Math.exp(-dt / tau)
    const ax = (vx - this.vx) / dt, az = (vz - this.vz) / dt, am = Math.hypot(ax, az), ak = am > A_MAX ? A_MAX / am : 1
    this.ax += (ax * ak - this.ax) * ease(0.045); this.az += (az * ak - this.az) * ease(0.045)
    this.vx = vx; this.vz = vz
    const s = this.speed = Math.hypot(vx, vz), a = Math.hypot(this.ax, this.az)
    const along = s > 0.05 ? (this.ax * vx + this.az * vz) / s : 0
    const over = b.over ?? 0
    this.heavy = heavy; this.load += ((over > 0 ? 0.55 + 0.45 * Math.min(1, over / STUCK) : 0) - this.load) * ease(0.18); if (this.load < 1e-3) this.load = 0
    const px = b.pushX ?? 0, pz = b.pushZ ?? 0, pl = Math.hypot(px, pz), strain = over >= STUCK && pl > 0.01
    // which state (the graph decides how to get there)
    const was = this.moving
    this.revT += dt
    if (a > 22 && (along < -18 || pv < 0) && this.revT > 0.12) this.revT = 0
    const go = was ? s > STAND : s > STAND * 1.5
    let twist = wrap(aim - this.body)
    if (Math.abs(twist) > TWIST_MAX) { this.body = wrap(this.body + Math.sign(twist) * Math.min(Math.abs(twist) - TWIST_MAX, WHIP * dt)); twist = wrap(aim - this.body) }
    if (go) this.state = this.revT < 0.3 ? 'reverse' : sprint && s > 1.05 * this.top ? 'sprint' : along < -0.9 && s < 1.25 * this.top && a < 4 * this.top ? 'brake' : 'move'
    else if (this.state === 'turn' ? Math.abs(twist) > 0.1 : Math.abs(twist) > TURN_AT) this.state = 'turn'
    else this.state = 'idle'
    if (strain && !go) this.state = 'strain'
    // the body's yaw: with the cursor while moving, only past 60 degrees while standing
    if (this.moving) this.body = wrap(this.body + twist * ease(0.09))
    else if (this.state === 'turn') this.body = wrap(this.body + clamp(twist, -9 * dt, 9 * dt) * clamp(Math.abs(twist) * 4, 0.25, 1))
    // the move in the body's frame; passing through zero in a reversal
    const c = Math.cos(this.body), n = Math.sin(this.body), e = ease(0.05)
    this.sx += (vx * c - vz * n - this.sx) * e; this.sz += (vx * n + vz * c - this.sz) * e
    if (this.moving && !was) this.startStep(vx, vz)
    this.weights(dt, sprint)
    if (this.moving) this.phase = frac(this.phase + this.pace * dt)
    // lean into the acceleration (the head leads), hips down under load
    const l = (LEAN / A_MAX) * (1 + 0.3 * heavy) * (1 - 0.5 * this.load), el = ease(0.05 + 0.05 * heavy + 0.08 * this.load)
    // a load bows him over his own front, and a stuck man heaves that way he wants to go: a slow pull, then he sags back
    this.heave = strain ? this.heave + dt / HEAVE_S : 0
    const u = this.heave % 1, pull = strain ? 0.34 * smooth(u, 0.05, 0.4) * (1 - smooth(u, 0.62, 0.95)) : 0, bow = BOW * this.load * (this.moving ? 1 : 0.7)
    const lx = this.ax * l + n * bow + (pl ? px / pl : 0) * pull, lz = this.az * l + c * bow + (pl ? pz / pl : 0) * pull
    this.leanX += (lx - this.leanX) * el; this.leanZ += (lz - this.leanZ) * el
    // he rolls over the foot he stands on and his knees give as it takes the weight (left foot down from 0.4, right from 0.9)
    const w = this.moving ? 0.28 * heavy + this.load : 0, st = Math.cos(TAU * (this.phase - 0.55)), rollTo = w * ROLL * st
    this.sway += (rollTo - this.sway) * ease(0.05)
    const give = w * 0.035 * Math.max(0, Math.sin(2 * TAU * (this.phase - 0.4)))
    this.drop += (DROP * Math.min(1, a / 26) + SAG * this.load + 0.02 * heavy + give + 0.1 * (pull / 0.34) * (strain ? 1 : 0) - this.drop) * ease(0.06)
  }

  private startStep(vx: number, vz: number): void {
    // the foot that is behind, seen along the move, steps first
    const l = this.left.x * vx + this.left.z * vz, r = this.right.x * vx + this.right.z * vz
    this.phase = l > r ? 0.5 : 0.0
  }

  private weights(dt: number, sprint: boolean): void {
    const m = Math.hypot(this.sx, this.sz), go = this.moving ? 1 : 0, e = 1 - Math.exp(-dt / 0.055), t = TARGET
    t.fill(0)
    if (go) {
      const deg = ((Math.atan2(-this.sx, this.sz) * 180) / Math.PI + 360) % 360, run = smooth(Math.max(m, this.speed * 0.8), 1.3, 3.6)
      const sp = sprint ? smooth(this.speed, 1.05 * this.top, 1.25 * this.top) * Math.max(0, Math.cos((deg * Math.PI) / 180)) : 0
      ring(RING, deg, run * (1 - sp)); ring(WALK_RING, deg, (1 - run) * (1 - sp)); t[GI.sprint] += sp
    }
    let sum = 0
    for (let i = 0; i < t.length; i++) { const v = (this.w[i] += (t[i] - this.w[i]) * e); if (v < 1e-3 && !t[i]) this.w[i] = 0; sum += this.w[i] }
    this.still = Math.max(0, 1 - sum)
    if (sum < 1e-3) return
    // the blend's own travel, stride and feet
    let gx = 0, gz = 0, st = 0
    this.cx.fill(0); this.cz.fill(0); this.on.fill(0); this.len.fill(0)
    for (let i = 0; i < t.length; i++) {
      const q = this.w[i] / sum
      if (!q) continue
      const ci = GAIT_INFO[i]
      gx -= q * ci.vel[1] * ci.dur; gz += q * ci.vel[0] * ci.dur; st += q * GAIT_STRIDE[i]
      for (let f = 0; f < 2; f++) { const F = FEET[i][f]; this.cx[f] += q * F.x; this.cz[f] += q * F.z; this.on[f] += q * F.on; this.len[f] += q * F.len }
    }
    const g = Math.hypot(gx, gz)
    if (g > 1e-3) { this.mx = gx / g; this.mz = gz / g }
    this.k = clamp(this.speed / this.pace / Math.max(g, st * 0.25), 0, 1.3)
  }

  /** Where the ball of a foot goes, from where the blended clips put it: (fx, fz) in the body's frame and its height over
   *  the flat foot. `f` 0 left, 1 right. */
  plant(f: 0 | 1, dt: number, fx: number, fz: number, fh: number): Foot {
    const F = f ? this.right : this.left, O = f ? this.left : this.right, move = this.moving
    let px = fx, pz = fz
    if (move) { // the stride stretched or shortened to the real speed, about where this foot stands
      const a = ((fx - this.cx[f]) * this.mx + (fz - this.cz[f]) * this.mz) * (this.k - 1)
      px += this.mx * a; pz += this.mz * a
    }
    // standing: step where the body will face
    const yaw = move ? this.body : this.body + clamp(wrap(this.aim - this.body), -0.7, 0.7) * (this.state === 'turn' ? 1 : 0)
    const c = Math.cos(yaw), n = Math.sin(yaw), qx = this.x + px * c + pz * n, qz = this.z - px * n + pz * c
    F.qx = qx; F.qz = qz
    if (!this.started) { F.x = qx; F.z = qz; F.at = this.body; F.planted = true; if (f) this.started = true }
    const ph = frac(this.phase - this.on[f]), stance = ph < this.len[f]
    if (F.planted) {
      const over = wrap(F.at - this.body)
      if (Math.abs(over) > 1) F.at = wrap(this.body + Math.sign(over)) // turned hard: he pivots on the ball of the foot
      const d = Math.hypot(F.x - qx, F.z - qz), ya = Math.abs(wrap(F.at - yaw))
      let up = false
      F.forced = false
      if (move) { const far = d > OVERSTRETCH || ya > 0.9; up = !stance || (far && (O.planted || d > OVERSTRETCH * 1.5)); F.forced = up && stance }
      else up = O.planted && (d > 0.09 || ya > 0.42)
      if (up) {
        F.planted = false; F.u = 0; F.ox = F.x - qx; F.oz = F.z - qz; F.oyaw = wrap(F.at - yaw)
        F.dur = move ? (F.forced ? 0.15 : Math.max(0.12, (1 - this.len[f] - Math.max(0, ph - this.len[f])) / this.pace)) : d > 0.3 ? 0.14 : 0.2 + Math.min(0.06, d * 0.15)
        F.lift = move ? (F.forced ? 0.09 : 0.02) : 0.065
      }
    }
    if (!F.planted) {
      F.u += dt / F.dur
      const q = F.u >= 1 ? 1 : F.u, k = 1 - q * q * (3 - 2 * q)
      F.x = qx + F.ox * k; F.z = qz + F.oz * k; F.yaw = F.oyaw * k + wrap(yaw - this.body)
      const arc = Math.sin(Math.PI * Math.min(1, F.u)) * F.lift
      F.h = move ? fh * clamp(0.4 + 0.6 * this.k, 0.4, 1) * (F.forced ? 0.5 : 1) + arc : Math.max(arc, fh * k)
      if (F.u >= 1 && (!move || stance || F.forced)) { F.planted = true; F.at = yaw; F.h = 0 }
      else if (move && stance && F.u > 0.72) { F.planted = true; F.at = wrap(this.body + F.yaw); F.h = 0 }
      if (F.planted) return F
    }
    if (F.planted) { F.yaw = wrap(F.at - this.body); F.h = 0 }
    return F
  }

  /** The leg can't reach its planted foot any more (only the real body knows): it leaves the ground now. */
  release(f: 0 | 1, dur = 0.15, lift = 0.08): void {
    const F = f ? this.right : this.left
    if (!F.planted) return
    F.planted = false; F.u = 0; F.ox = F.x - F.qx; F.oz = F.z - F.qz; F.oyaw = wrap(F.at - this.body); F.dur = dur; F.lift = lift; F.forced = true
  }
}

const NONE: Burden = {}
const TARGET = new Float64Array(GAITS.length)
function ring(r: readonly (readonly [number, string])[], deg: number, w: number): void {
  if (!w) return
  for (let i = 0; i + 1 < r.length; i++) {
    const [a, an] = r[i], [b, bn] = r[i + 1]
    if (deg < a || deg > b) continue
    const t = (deg - a) / (b - a)
    TARGET[GI[an]] += w * (1 - t); TARGET[GI[bn]] += w * t
    return
  }
}

/** The preview's (and a test's) soldier body: the numbers doc's movement, so the art is judged on the game's own feel
 *  (docs/arcade/nexin-siege-balance.md section 2). Moves at most MOVE.top, backwards 75%. */
export const MOVE = { top: 4.5, back: 0.75, sprint: 6.075, accel: 27, coast: 3, stop: 0.05 } as const
export function walkStep(p: { x: number; z: number; vx: number; vz: number }, dt: number, ix: number, iz: number, aim: number, top: number = MOVE.top): void {
  const m = Math.hypot(ix, iz)
  if (m < 0.01) {
    const e = Math.exp(-MOVE.coast * dt); p.vx *= e; p.vz *= e
    if (Math.hypot(p.vx, p.vz) < MOVE.stop * MOVE.top) p.vx = p.vz = 0
  } else {
    const back = (ix * Math.sin(aim) + iz * Math.cos(aim)) / m < -0.01 ? MOVE.back : 1
    const tx = (ix / m) * top * back, tz = (iz / m) * top * back, dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz), st = MOVE.accel * dt
    const k = d > st ? st / d : 1
    p.vx += dx * k; p.vz += dz * k
  }
  p.x += p.vx * dt; p.z += p.vz * dt
}
