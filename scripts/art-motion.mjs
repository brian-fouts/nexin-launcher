// Motion checks for any rigged model (plan docs/feedback-2026-12-11.md "Werewolf redo" step 2; CTO W1-W5 in
// docs/tech/feedback-2026-12-11.md). The owner rejected the first werewolf's motion after reviews judged stills only:
// these numbers catch skating feet, flips, backwards bends, jitter, floor sinking/floating and hidden hip lifts.
// Plain Node (16+), no npm packages. Runs on the full model and the game LOD, every clip, 30 fps samples:
//   node scripts/art-pose.mjs --motion <id> <art folder> [--sources <dir>] [--record <art-sources.json>]
// Files: characters/<id>.glb + characters/game/<id>.glb, else preview/<id>.glb + preview/game/<id>.glb (W8).
// Bones are found by Mixamo name with the rig prefix stripped (W4); glTF space: +Y up, the model faces +Z, floor Y = 0.
//
// W1 definitions (each failure names clip, joint, frame time and value):
//   planted: the toe (ToeBase, else Foot) is within PLANT_HEIGHT of its rest (bind) height and moves <= 0.25 m/s.
//     walk/run with no root motion are in place: the body is carried forward at the clip's ground speed (the
//     Menagerie's own measure, menagerieGait.ts plantedSpeed) before the feet are read, as the Menagerie shows them.
//   slide: X/Z drift of a planted toe over one contact, <= 0.05 m.
//   flip: angle of q(t)^-1 q(t+1) (|dot|, so a sign-flipped quaternion is no flip), <= 60 deg on every joint.
//   bend: knee and elbow flexion signed about the hinge axis fixed in the upper bone at bind (knees fold back, elbows
//     fold forward): hyperextension <= 10 deg, flexion <= 160 deg.
//   jitter: angular acceleration |w(t+1) - w(t)| <= 20 deg per 30 fps frame pair, and <= 2 direction reversals
//     (each a swing back of > 3 deg) per joint in any 0.3 s window.
//   floor: lowest skinned joint Y >= -0.02 always (sink), <= 0.05 while a foot is planted (float).
//   units: the bind pose's joints span 0.5-4 m (a centimetre file fails here rather than passing everything else).
// W2 loop seam: idle/walk/run last frame vs frame 0: every joint <= 10 deg, Hips Y <= 0.03 m.
// W3 no hip lift: matchmaker-frontend/art-sources.json records per model and clip the source { file (under the
//   sources folder, default ~/nexin-art-work), clip, scale, start? }; built Hips Y per frame = source Hips Y x scale
//   within 0.01 m. A missing record, file or clip is a FAIL, never a skip.
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadModel, sampleChannel, bone, frameTimes, trs, mul, PLANT_HEIGHT, FPS } from './art-pose.mjs'
import { isBowPart } from './art-anim.mjs'

export const MOTION = {
  plantSpeed: 0.25, slide: 0.05, flipDeg: 60, hyperDeg: 10, flexDeg: 160, accDeg: 20,
  reversalDeg: 3, reversalWindow: 0.3, reversals: 2, sink: -0.02, float: 0.05,
  seamDeg: 10, seamHips: 0.03, hipsTrack: 0.01, rootMotion: 0.1,
  /** Joint span of the bind pose (m): outside it the file is not in metres and no other number means anything. */
  height: [0.5, 4],
}
/** Clips that loop in the Menagerie and the games (W2 seam). */
export const LOOPS = ['idle', 'walk', 'run']
/** Gaits played in place while the character is moved at the clip's ground speed. */
export const GAITS = ['walk', 'run']
/** Directional gaits (Flintlock Gunner, brief AD5): looped in place and carried in their own direction (model faces +Z,
 *  her left is +X). They loop like walk/run (W2 seam). */
export const GAIT_DIRS = { run_back: [0, 0, -1], run_left: [1, 0, 0], run_right: [-1, 0, 0], walk_back: [0, 0, -1], walk_left: [1, 0, 0], walk_right: [-1, 0, 0] }
/** Direction a gait clip is carried in (unit, XZ), or null when it is not a gait. */
export const gaitDir = (name) => (GAITS.includes(name) ? [0, 0, 1] : GAIT_DIRS[name] ?? null)
const loops = (name) => LOOPS.includes(name) || name in GAIT_DIRS
/** Bones every check needs (W4); ToeBase and Neck are used when present. */
export const REQUIRED = ['Hips', 'Spine', 'Head', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot',
  'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']
/** [upper, middle, end, the way the middle folds in the bind pose (model faces +Z)]. */
export const HINGES = [['LeftUpLeg', 'LeftLeg', 'LeftFoot', [0, 0, -1]], ['RightUpLeg', 'RightLeg', 'RightFoot', [0, 0, -1]],
  ['LeftArm', 'LeftForeArm', 'LeftHand', [0, 0, 1]], ['RightArm', 'RightForeArm', 'RightHand', [0, 0, 1]]]
export const RECORD = fileURLToPath(new URL('../matchmaker-frontend/art-sources.json', import.meta.url))
export const SOURCES = process.env.NEXIN_ART_WORK || path.join(os.homedir(), 'nexin-art-work')

// ---------- small vector / quaternion maths ----------
const DEG = 180 / Math.PI
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const qconj = ([x, y, z, w]) => [-x, -y, -z, w]
const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((x) => x / l) }
/** Angle (deg) between two rotations; |dot| so q and -q are the same rotation. */
export const qangle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(dot4(qnorm(a), qnorm(b))))) * DEG
const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
/** Rotation vector (axis x angle, degrees) of a quaternion, shortest way round. */
export function rotvec(q) {
  let [x, y, z, w] = qnorm(q)
  if (w < 0) { x = -x; y = -y; z = -z; w = -w }
  const s = Math.hypot(x, y, z)
  if (s < 1e-9) return [0, 0, 0]
  const a = 2 * Math.atan2(s, w) * DEG
  return [(x / s) * a, (y / s) * a, (z / s) * a]
}
/** A world matrix's 3x3 times v, and its transpose times v (rotation part, uniform scale removed). */
const rot = (m, v) => unit([m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]])
const rotT = (m, v) => { const c = [0, 1, 2].map((i) => unit([m[i * 4], m[i * 4 + 1], m[i * 4 + 2]])); return unit([dot(c[0], v), dot(c[1], v), dot(c[2], v)]) }
const P = (m) => [m[12], m[13], m[14]]
const f2 = (x) => x.toFixed(2), f3 = (x) => x.toFixed(3), d0 = (x) => x.toFixed(0)

// ---------- posing ----------

/** Local rotations and world matrices of every node for a clip at time t (clip null: the bind pose). */
export function posed(model, clip, t) {
  const local = model.nodes.map((n) => (n.matrix ? null : { t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1], s: n.scale ?? [1, 1, 1] }))
  if (clip) for (const c of clip.channels) if (local[c.node]) local[c.node][c.path[0]] = sampleChannel(c, t)
  const world = new Array(model.nodes.length)
  const I = trs([0, 0, 0], [0, 0, 0, 1], [1, 1, 1])
  const walk = (i, m) => {
    world[i] = mul(m, local[i] ? trs(local[i].t, local[i].r, local[i].s) : model.nodes[i].matrix)
    for (const c of model.nodes[i].children ?? []) walk(c, world[i])
  }
  for (const r of model.roots) walk(r, I)
  return { local: local.map((l) => (l ? l.r : [0, 0, 0, 1])), world }
}

/** Ground speed of an in-place gait (menagerieGait.ts plantedSpeed, both feet averaged): median backward toe speed while low. */
export function gaitSpeed(feet, times, tolerance = PLANT_HEIGHT, dir = [0, 0, 1]) {
  const along = (p) => p[0] * dir[0] + p[2] * dir[2]
  const one = (ps) => {
    const minY = Math.min(...ps.map((p) => p[1])), v = []
    for (let i = 0; i + 1 < ps.length; i++) {
      const dt = times[i + 1] - times[i]
      if (ps[i][1] > minY + tolerance || ps[i + 1][1] > minY + tolerance || dt <= 0) continue
      const s = (along(ps[i]) - along(ps[i + 1])) / dt
      if (s > 0) v.push(s)
    }
    v.sort((a, b) => a - b)
    return v.length ? v[Math.floor(v.length / 2)] : 0
  }
  const s = feet.map(one).filter((x) => x > 0)
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0
}

/** Turning points of a 1-D signal with hysteresis: a reversal counts once the signal swings back more than `thr`. */
export function turningTimes(values, times, thr) {
  const out = []
  let dir = 0, ext = values[0], extT = times[0], hi = values[0], lo = values[0]
  for (let i = 1; i < values.length; i++) {
    const v = values[i]
    if (dir === 0) {
      hi = Math.max(hi, v); lo = Math.min(lo, v)
      if (v - lo > thr) { dir = 1; ext = v; extT = times[i] } else if (hi - v > thr) { dir = -1; ext = v; extT = times[i] }
    } else if (dir * (v - ext) > 0) { ext = v; extT = times[i] } else if (dir * (ext - v) > thr) { out.push(extT); dir = -dir; ext = v; extT = times[i] }
  }
  return out
}

/** The most turning points inside any window of `w` seconds, and where that window starts. */
export function densest(ts, w) {
  let best = { n: 0, t: 0 }
  for (let i = 0, j = 0; j < ts.length; j++) { while (ts[j] - ts[i] > w + 1e-9) i++; if (j - i + 1 > best.n) best = { n: j - i + 1, t: ts[i] } }
  return best
}

// ---------- the checks ----------

/** Per-clip motion numbers and failures for one loaded model. `source(clip)` -> { hipsY(t) } | { error }. */
export function checkMotion(model, { source = () => ({ error: 'no source lookup' }) } = {}) {
  const B = model.byBone, fails = [], rows = []
  const missing = REQUIRED.filter((b) => B[b] === undefined)
  if (missing.length) return { fails: [{ rule: 'motion-joints', clip: '-', msg: `no ${missing.join(', ')} joint in the skin (W4: Mixamo names)` }], rows }
  const bind0 = posed(model, null, 0), ys = model.joints.map((j) => P(bind0.world[j])[1]), tall = Math.max(...ys) - Math.min(...ys)
  if (!(tall >= MOTION.height[0] && tall <= MOTION.height[1])) return { fails: [{ rule: 'motion-units', clip: '-', msg: `the bind pose is ${f2(tall)} units tall: the checks are in metres, want ${MOTION.height[0]}-${MOTION.height[1]} m (scale the file, not the clips)` }], rows }
  const toes = ['Left', 'Right'].map((s) => B[`${s}ToeBase`] ?? B[`${s}Foot`])
  const toeNames = toes.map((j) => bone(model.nodes[j].name))
  const bind = bind0
  const restToeY = toes.map((j) => P(bind.world[j])[1])
  const joints = model.joints
  const bindQ = joints.map((j) => bind.local[j])
  // hinge axis per limb, fixed in the upper bone's frame
  const hinges = HINGES.map(([u, m, e, fold]) => {
    const up = sub(P(bind.world[B[m]]), P(bind.world[B[u]]))
    const axisW = unit(cross(up, fold))
    return { name: m, u: B[u], m: B[m], e: B[e], axis: rotT(bind.world[B[u]], axisW) }
  })
  // wing_* joints (the Vampire) carry no tracks in the file: vampireWings.ts poses them at load and keeps them off the
  // floor (vampireWings.test.ts "never below the floor"), so their static rest pose is left out of the floor checks
  const RELEASE = 0.25
  const codeMade = joints.map((j) => /^wing_/.test(bone(model.nodes[j].name)))
  for (const clip of model.clips) {
    const fail = (rule, msg) => fails.push({ rule, clip: clip.name, msg })
    const times = frameTimes(clip.seconds), n = times.length, dt = n > 1 ? times[1] - times[0] : 1 / FPS
    const fr = times.map((t) => posed(model, clip, t))
    const pos = fr.map((f) => joints.map((j) => P(f.world[j])))
    const rows0 = { clip: clip.name, seconds: clip.seconds }
    // carry an in-place gait at its ground speed (W1 planted)
    const hipsZ = fr.map((f) => P(f.world[B.Hips])[2])
    const root = Math.abs(hipsZ[n - 1] - hipsZ[0]) > MOTION.rootMotion
    const toeP = toes.map((j) => fr.map((f) => P(f.world[j])))
    const dir = gaitDir(clip.name)
    const carry = dir && !root ? gaitSpeed(toeP, times, PLANT_HEIGHT, dir) : 0
    rows0.carry = carry
    const cd = dir ?? [0, 0, 1]
    const carried = toeP.map((ps) => ps.map((p, i) => [p[0] + carry * times[i] * cd[0], p[1], p[2] + carry * times[i] * cd[2]]))
    // planted per foot per frame
    const planted = carried.map((ps, s) => ps.map((p, i) => {
      const a = ps[Math.max(0, i - 1)], b = ps[Math.min(n - 1, i + 1)], span = times[Math.min(n - 1, i + 1)] - times[Math.max(0, i - 1)]
      return p[1] <= restToeY[s] + PLANT_HEIGHT && (span <= 0 || len(sub(b, a)) / span <= MOTION.plantSpeed)
    }))
    // slide
    let slide = { d: 0 }
    carried.forEach((ps, s) => {
      let start = -1
      for (let i = 0; i < n; i++) {
        if (!planted[s][i]) { start = -1; continue }
        if (start < 0) start = i
        const d = Math.hypot(ps[i][0] - ps[start][0], ps[i][2] - ps[start][2])
        if (d > slide.d) slide = { d, joint: toeNames[s], t0: times[start], t: times[i] }
      }
    })
    rows0.slide = slide.d
    if (slide.d > MOTION.slide) fail('motion-slide', `${slide.joint} slides ${f3(slide.d)} m while planted (t ${f2(slide.t0)}-${f2(slide.t)} s), want <= ${MOTION.slide}`)
    // flip, jitter (per joint, local rotations)
    let flip = { a: 0 }, acc = { a: 0 }, rev = { n: 0 }
    const k30 = ((1 / FPS) / dt) ** 2 // acceleration per 30 fps frame pair
    joints.forEach((j, ji) => {
      const q = fr.map((f) => f.local[j]), name = bone(model.nodes[j].name)
      // a bow's arrow is handed to the game at the loose (fang.ts flies its own): it goes back into the quiver in one
      // frame. That one jump (> RELEASE m in a frame, bow_arrow/bow_string only) is not a joint flipping (F2b, 2026-12-19)
      const jump = (i) => isBowPart(name) && len(sub(pos[i + 1][ji], pos[i][ji])) > RELEASE
      const w = []
      for (let i = 0; i + 1 < n; i++) {
        const a = jump(i) ? 0 : qangle(q[i], q[i + 1])
        if (a > flip.a) flip = { a, joint: name, t: times[i], t1: times[i + 1] }
        w.push(rotvec(qmul(qconj(q[i]), q[i + 1])))
      }
      for (let i = 0; i + 1 < w.length; i++) {
        const a = jump(i) || jump(i + 1) ? 0 : len(sub(w[i + 1], w[i])) * k30
        if (a > acc.a) acc = { a, joint: name, t: times[i + 1] }
      }
      const r = q.map((x) => rotvec(qmul(qconj(bindQ[ji]), x)))
      for (let c = 0; c < 3; c++) {
        const d = densest(turningTimes(r.map((v) => v[c]), times, MOTION.reversalDeg), MOTION.reversalWindow)
        if (d.n > rev.n) rev = { n: d.n, joint: name, t: d.t }
      }
    })
    rows0.flip = flip.a; rows0.acc = acc.a; rows0.reversals = rev.n
    if (flip.a > MOTION.flipDeg) fail('motion-flip', `${flip.joint} turns ${d0(flip.a)} deg between t ${f2(flip.t)} and ${f2(flip.t1)} s, want <= ${MOTION.flipDeg}`)
    if (acc.a > MOTION.accDeg) fail('motion-jitter', `${acc.joint} angular acceleration ${d0(acc.a)} deg per frame pair at t ${f2(acc.t)} s, want <= ${MOTION.accDeg}`)
    if (rev.n > MOTION.reversals) fail('motion-jitter', `${rev.joint} reverses ${rev.n} times within ${MOTION.reversalWindow} s (from t ${f2(rev.t)} s), want <= ${MOTION.reversals}`)
    // bend
    let hyper = { a: -Infinity }, flex = { a: -Infinity }
    for (const h of hinges) fr.forEach((f, i) => {
      const u = sub(P(f.world[h.m]), P(f.world[h.u])), l = sub(P(f.world[h.e]), P(f.world[h.m])), axis = rot(f.world[h.u], h.axis)
      const a = Math.atan2(dot(cross(u, l), axis), dot(u, l)) * DEG
      if (-a > hyper.a) hyper = { a: -a, joint: h.name, t: times[i] }
      if (a > flex.a) flex = { a, joint: h.name, t: times[i] }
    })
    rows0.bend = [-hyper.a, flex.a]
    if (hyper.a > MOTION.hyperDeg) fail('motion-bend', `${hyper.joint} bends the wrong way by ${d0(hyper.a)} deg (t ${f2(hyper.t)} s), want <= ${MOTION.hyperDeg}`)
    if (flex.a > MOTION.flexDeg) fail('motion-bend', `${flex.joint} folds ${d0(flex.a)} deg (t ${f2(flex.t)} s), want <= ${MOTION.flexDeg}`)
    // floor
    let low = { y: Infinity }, high = { y: -Infinity }
    pos.forEach((ps, i) => {
      let y = Infinity, at = 0
      ps.forEach((p, k) => { if (!codeMade[k] && p[1] < y) { y = p[1]; at = k } })
      const name = bone(model.nodes[joints[at]].name)
      if (y < low.y) low = { y, joint: name, t: times[i] }
      if ((planted[0][i] || planted[1][i]) && y > high.y) high = { y, joint: name, t: times[i] }
    })
    rows0.floor = [low.y, high.y]
    if (low.y < MOTION.sink) fail('motion-sink', `${low.joint} at Y ${f3(low.y)} m (t ${f2(low.t)} s), want >= ${MOTION.sink}`)
    if (high.y > MOTION.float) fail('motion-float', `lowest joint ${high.joint} at Y ${f3(high.y)} m while a foot is planted (t ${f2(high.t)} s), want <= ${MOTION.float}`)
    // W2 loop seam
    if (loops(clip.name)) {
      let worst = { a: 0 }
      joints.forEach((j) => { const a = qangle(fr[0].local[j], fr[n - 1].local[j]); if (a > worst.a) worst = { a, joint: bone(model.nodes[j].name) } })
      const dh = Math.abs(P(fr[n - 1].world[B.Hips])[1] - P(fr[0].world[B.Hips])[1])
      rows0.seam = [worst.a, dh]
      if (worst.a > MOTION.seamDeg) fail('motion-loop', `${worst.joint} is ${d0(worst.a)} deg apart between the last frame and frame 0, want <= ${MOTION.seamDeg}`)
      if (dh > MOTION.seamHips) fail('motion-loop', `Hips Y ${f3(dh)} m apart between the last frame and frame 0, want <= ${MOTION.seamHips}`)
    }
    // W3 no hip lift
    const src = source(clip)
    if (src.layer) rows0.hips = null // an upper-body layer (fang-vampire burn): no Hips track, the base gait keeps them
    else if (src.error) { fail('motion-source', src.error); rows0.hips = null } else {
      let off = { d: 0, t: 0 }
      fr.forEach((f, i) => { const d = P(f.world[B.Hips])[1] - src.hipsY(times[i]); if (Math.abs(d) > Math.abs(off.d)) off = { d, t: times[i] } })
      rows0.hips = off.d
      if (Math.abs(off.d) > MOTION.hipsTrack) fail('motion-hip-lift', `Hips Y ${f3(off.d)} m off ${src.label} (t ${f2(off.t)} s), want within ${MOTION.hipsTrack}`)
    }
    rows.push(rows0)
  }
  return { fails, rows }
}

/** Built clip time -> source clip time for a record: `start` s in, `rate` source seconds per built second (a build that
 *  slowed the clip down, e.g. the fang-vampire run at 0.9, records rate 0.9; default 1), and with `loop` the source time
 *  wraps at its length (the built clip is one cycle of a looping source begun at `start`). `hold` (source seconds): the
 *  built clip holds that one source pose (fang-vampire sleep); `reverse` (source seconds): the built clip plays the
 *  span start .. start + reverse backwards (fang-vampire lie_down is its get-up reversed). */
export function sourceTime(r, seconds) {
  const start = r.start ?? 0, rate = r.rate ?? 1
  if (typeof r.hold === 'number') return () => r.hold
  if (typeof r.reverse === 'number') return (t) => start + r.reverse - t * rate
  return (t) => (r.loop && seconds > 0 ? (start + t * rate) % seconds : start + t * rate)
}

/** Source lookup for one model id from an art-sources.json record (W3). */
/** A record's deliberate whole-clip height change (m, `lift`: the build's LIFT op, e.g. the vampire's drag lowered into
 *  a deeper crouch with its feet kept on the floor): the hips track the source moved by it. */
export function hipsLift(r) { return typeof r?.lift === 'number' ? r.lift : 0 }

export function sourceLookup(id, record, sourcesDir) {
  const cache = new Map()
  return (clip) => {
    const r = record?.[id]?.[clip.name]
    if (r?.layer || r?.chain) return { layer: r.layer ?? 'chain' } // an upper-body layer or a clip chained from several sources: no single hips source
    if (!r || !r.file || !r.clip || typeof r.scale !== 'number') return { error: `no source recorded for ${id} ${clip.name} in art-sources.json (file, clip, scale)` }
    const file = path.resolve(sourcesDir, r.file)
    if (!fs.existsSync(file)) return { error: `source file ${r.file} not found under ${sourcesDir}` }
    if (!/\.glb$/i.test(file)) return { error: `source ${r.file} is not a .glb (convert the source clip to GLB, unchanged)` }
    if (!cache.has(file)) cache.set(file, loadModel(file))
    const m = cache.get(file), c = m.clips.find((x) => x.name === r.clip)
    if (!c) return { error: `source ${r.file} has no clip "${r.clip}" (has ${m.clips.map((x) => x.name).join(', ')})` }
    if (m.byBone.Hips === undefined) return { error: `source ${r.file} has no Hips joint` }
    const at = sourceTime(r, c.seconds)
    const lift = hipsLift(r)
    return { label: `source ${path.basename(r.file)} "${r.clip}" x ${r.scale}${lift ? ` lifted ${lift} m` : ''}`, hipsY: (t) => P(posed(m, c, at(t)).world[m.byBone.Hips])[1] * r.scale + lift }
  }
}

/** One numbers line per clip (W10: pasted into the reviews). */
export function rowLine(r) {
  const parts = [`slide ${f3(r.slide)} m`, `flip ${d0(r.flip)} deg`, `bend ${d0(r.bend[0])}/${d0(r.bend[1])} deg (hyper/flex)`,
    `acc ${d0(r.acc)} deg`, `reversals ${r.reversals}/0.3 s`, `floor ${f3(r.floor[0])}..${Number.isFinite(r.floor[1]) ? f3(r.floor[1]) : '-'} m`]
  if (r.seam) parts.push(`seam ${d0(r.seam[0])} deg/${f3(r.seam[1])} m`)
  parts.push(`hips ${r.hips === null ? '-' : f3(r.hips)} m`)
  if (r.carry) parts.push(`carried ${f2(r.carry)} m/s`)
  return `           ${r.clip} ${f2(r.seconds)}s: ${parts.join(', ')}`
}

/** Check one model's full file and game LOD in an art folder: { lines, failed }. */
export function checkModelMotion(dir, id, { record = readRecord(RECORD), sourcesDir = SOURCES } = {}) {
  const lines = [], base = fs.existsSync(path.join(dir, `characters/${id}.glb`)) || !fs.existsSync(path.join(dir, `preview/${id}.glb`)) ? 'characters' : 'preview'
  const source = sourceLookup(id, record, sourcesDir)
  let failed = 0
  for (const rel of [`${base}/${id}.glb`, `${base}/game/${id}.glb`]) {
    const file = path.join(dir, rel)
    if (!fs.existsSync(file)) { lines.push(`FAIL     ${rel}`, `           x motion-file: missing`); failed++; continue }
    let res
    try { res = checkMotion(loadModel(file), { source }) } catch (e) { res = { fails: [{ rule: 'glb', clip: '-', msg: e.message }], rows: [] } }
    lines.push(`${res.fails.length ? 'FAIL' : 'pass'}     ${rel}`)
    for (const r of res.rows) lines.push(rowLine(r))
    for (const f of res.fails) lines.push(`           x ${f.rule}: ${f.clip}: ${f.msg}`)
    if (res.fails.length) failed++
  }
  lines.push(`motion ${id}: ${failed ? `${failed} file(s) failing` : 'pass'}`)
  return { lines, failed }
}

export function readRecord(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return {} }
}

export function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); if (i < 0) return undefined; const v = argv[i + 1]; argv.splice(i, 2); return v }
  const sourcesDir = opt('--sources') ?? SOURCES, recordFile = opt('--record') ?? RECORD
  const [id, dir] = argv
  if (!id || !dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-pose.mjs --motion <model id> <art folder> [--sources <dir>] [--record <art-sources.json>]'); return 2 }
  const t0 = Date.now(), { lines, failed } = checkModelMotion(dir, id, { record: readRecord(recordFile), sourcesDir })
  console.log(lines.join('\n'))
  console.log(`art-pose --motion ${id} ${dir}: ${Date.now() - t0} ms`)
  return failed ? 1 : 0
}
