// Clip pose check (plan feedback-2026-12-11 "Mummy attack and rise" step 2a, CTO M2/M3, art-director A1).
// Reads a built full model (characters/<id>.glb) and its game LOD (characters/game/<id>.glb), samples every clip at
// >= MIN_FRAMES evenly spaced frames (30 per second when longer), poses the skeleton from the animation tracks and
// checks joint world positions (metres, glTF space: +Y up, the model faces +Z, the floor is Y = 0).
// Plain Node (16+), no npm packages. Per model, not part of the default gate (a model's rules are in POSE):
//   node scripts/art-check.mjs --clip-pose <id> <art folder>      (or: node scripts/art-pose.mjs <id> <art folder>)
// Motion checks for any model id (no POSE entry needed; W1-W5, scripts/art-motion.mjs):
//   node scripts/art-pose.mjs --motion <id> <art folder> [--sources <dir>] [--record <art-sources.json>]
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { parseGlb } from './art-check.mjs'

export const MIN_FRAMES = 12
export const FPS = 30
/** A foot is on the floor while its joint is within this of its height in the rest pose (bind, standing). */
export const PLANT_HEIGHT = 0.03

/**
 * Per-model rules. floor: lowest joint Y on every frame of every clip. Per clip: seconds [min, max]; handsBelowHead
 * (every frame); reach: both hands this far in front of Hips (+Z) at the clamp (the frame where the nearer hand is
 * furthest forward); start: frame 0 Hips Y max, spine (Hips->Head) max degrees from horizontal, face up; endUpright:
 * last-frame spine max degrees from vertical; feetPlanted: each foot's X/Z drift max while on the floor; endLikeIdle:
 * last frame vs `idle` frame 0 (of the full model): Hips height difference and spine angle. hemTrails (cloaked models): on
 * every frame the cloak's hem (Cloak1 -> Cloak<last>, seen from above) points within maxDeg of straight behind the
 * clip's move direction `move` ([x, z] in model space; the model faces +Z, its right is -X). stringsHang (models with
 * hanging string chains String<side>1 -> String<side>2 on the Hips): each chain swings at least swingDeg in the Hips'
 * frame over the clip (secondary motion, never still under a moving body) and on the last frame its lower joint is no
 * more than upTol m above its root (lies under gravity, never sticks up); nearTol: on the last frame each chain's tip
 * (last joint plus one bone) is within nearTol m of its thigh bone (UpLeg -> Leg; thigh radius ~0.11 + 5 cm), lying on
 * the body, never raked out onto the floor; fwdDeg: seen from the side, root -> tip never points more than fwdDeg
 * forward of the thigh on any frame (hangs and trails, no bristles). Files without String joints are not judged.
 * handsApart (owner 2026-12-19, the Vampire's Stand still: "the hands are crossed for some reason"): on every frame the
 * left hand stays on the left of the right hand across the body (measured along the shoulder line LeftArm -> RightArm
 * from its midpoint, i.e. relative to the spine) and the hands are at least minSep shoulder widths apart along it;
 * window [t0, t1] (seconds; negative = before the clip's end, null = the end) judges only those frames (the standing part of a
 * transition: AD ruling c88aa0c8).
 * headSteady (owner 2026-12-19, the Vampire's claw rake: "does weird things with his head and feet. it looks like a
 * joke"): on every frame the face (the head's rest forward) stays within maxDeg of its frame-0 direction (no whip, no
 * comic bob). feetFixed: each foot stays within this many metres (3D) of its frame-0 position on every frame: no hop,
 * no step, no slide (stricter than feetPlanted, which forgives a lifted foot).
 * propTravel (AD ruling aa02d8b6, the pike thrust read as "a pole nudged forward"): a held weapon's head, `along` metres
 * out along its prop node's +Y (the grip axis), measured in model space (+Z forward): it travels at least minTravel m
 * from its rearmost point before the contact to the contact (its foremost point), the foremost (the contact) lies in reach [min, max] m at a time in
 * contact [t0, t1] s, and it stays at or below maxY m (shoulder height) on every frame.
 */
export const POSE = {
  mummy: {
    floor: -0.02,
    idle: 'idle',
    clips: {
      attack: { seconds: [1.0, 2.2], handsBelowHead: true, reach: 0.35, feetPlanted: 0.05, endLikeIdle: { hips: 0.05, spineDeg: 10 } },
      rise: {
        seconds: [2.0, 4.5], start: { hipsY: 0.35, fromHorizontalDeg: 25, faceUp: true }, endUprightDeg: 10, feetPlanted: 0.05,
        endLikeIdle: { hips: 0.05, spineDeg: 10 },
      },
    },
  },
  // CTF live check 112e2600 (89006b01): the strafes' cloak trails behind-opposite the move, never into it (run_left's
  // hem pointed 114-144 deg off behind the move, i.e. into it; the brief and the run_right re-bake: within 45 deg).
  // Floor: not judged here (the die clip's gun and cloak lie on the floor).
  // owner 2026-12-19: the Vampire's Stand still crossed its forearms and clawed hands in front of the waist. Relaxed
  // arms at the sides in idle and the gaits (run: the swing comes inward, never across). Floor not judged (die, sleep).
  // W3a: the vampire with the grafted wings (S3), body tracks = S1's; the same hands rule on its look-check clips
  'fang-vampire-s3': {
    floor: -1,
    idle: 'idle',
    clips: { idle: { handsApart: { minSep: 0.8 } }, walk: { handsApart: { minSep: 0.8 } }, run: { handsApart: { minSep: 0.25 } } },
  },
  'fang-vampire': {
    floor: -1,
    idle: 'idle',
    clips: {
      idle: { handsApart: { minSep: 0.8 } },
      walk: { handsApart: { minSep: 0.8 } },
      run: { handsApart: { minSep: 0.25 } },
      // AD c88aa0c8: get-up's last second (upright, blending to idle); lie-down until the first hand reaches for the
      // ground (2.0 s; AD ccbcea66: hands on their own knees through the crouch, never clasped)
      'get-up': { handsApart: { minSep: 0.8, window: [-1.0, null] } },
      'lie-down': { handsApart: { minSep: 0.5, window: [0, 2.0] } },
      // owner 2026-12-19 (claw rake re-keyed): the old rake turned the head 94 deg and moved a foot 0.85 m
      attack: { handsApart: { minSep: 0.5 }, headSteady: { maxDeg: 12 }, feetFixed: 0.02 },
    },
  },
  // owner 2026-12-19 (the pike thrust looked overhead) + AD aa02d8b6 (too little travel): a level thrust from a deep
  // chamber. along = the pike head from the grip (3.4 m pike, grip 0.968 m above the butt).
  'fang-soldier': {
    floor: -1,
    idle: 'idle_pike',
    clips: {
      attack_pike: { seconds: [0.95, 1.05], propTravel: { node: 'prop_pike', along: 2.432, minTravel: 1.5, reach: [2.7, 3.1], contact: [0.38, 0.48], maxY: 1.4 } },
    },
  },
  gunner: {
    floor: -1,
    idle: 'idle',
    clips: {
      run_right: { hemTrails: { move: [-1, 0], maxDeg: 45 } },
      run_left: { hemTrails: { move: [1, 0], maxDeg: 45 } },
      walk_right: { hemTrails: { move: [-1, 0], maxDeg: 45 } },
      walk_left: { hemTrails: { move: [1, 0], maxDeg: 45 } },
      // open-work 2026-12-14 step 12: the three hip strings stuck out stiffly in the die end pose; now baked to fall
      // AD FAIL 568998cb: the end pose raked past the hip, run/walk jutted forward; tips near the thigh, <= 35 deg forward.
      // upTol 0.05: a string lying along the raised left thigh may end a little above its root
      die: { stringsHang: { swingDeg: 20, upTol: 0.05, nearTol: 0.16 } },
      walk: { stringsHang: { fwdDeg: 35 } },
      run: { stringsHang: { fwdDeg: 35 } },
    },
  },
}
/** Pose rules excused for one exact file (sha256 -> [rule, clip] pairs), like art-check's ALLOW: a new rule must not
 *  block an art build that still carries the file it was written against (main keeps working with today's art). Each
 *  entry names the step that deletes it; a replaced file must pass. */
export const POSE_ALLOW = {
  // TEMPORARY: today's fang-vampire (F6, art.lock 16dfb1f7) and its old claw rake; deleted when the re-keyed rake is pinned
  '71cd06e0468e6510809e54911613a040bff744e61feebfa188121814bea436f3': [['pose-head-steady', 'attack'], ['pose-feet-fixed', 'attack'], ['pose-hands-apart', 'attack']],
  '5b705c94619c73d3807760b816ed44bfeac6181f0007aa7d6a4205fd86b93143': [['pose-head-steady', 'attack'], ['pose-feet-fixed', 'attack'], ['pose-hands-apart', 'attack']],
  // TEMPORARY: today's fang-soldier (F2b v32, full + game) and its short pike thrust; deleted when the re-keyed thrust is pinned
  '51d1804cc06a7cf9b9c3b747020b0a313dcd7e4695a167ae103999fcc86e3071': [['pose-prop-travel', 'attack_pike']],
  '86c9ff3f77c8f62784e51b20a815ee803ff470f427afd8360bca17ba76dea94a': [['pose-prop-travel', 'attack_pike']],
}
/** Face up: the head's forward axis (+Z in the rest pose) at most this many degrees from straight up. */
export const FACE_UP_DEG = 45

// ---------- accessors and sampling ----------

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const COMP = { 5120: [1, 'readInt8', 127], 5121: [1, 'readUInt8', 255], 5122: [2, 'readInt16LE', 32767], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 1], 5126: [4, 'readFloatLE', 1] }

/** An accessor's values as a flat Float64Array (normalized integers mapped to -1..1 / 0..1). */
export function readAccessor(json, bin, i) {
  const a = json.accessors[i], k = SIZE[a.type], [bytes, fn, max] = COMP[a.componentType]
  if (a.sparse) throw new Error(`accessor ${i} is sparse (not supported)`)
  const out = new Float64Array(a.count * k)
  if (a.bufferView === undefined) return out
  const v = json.bufferViews[a.bufferView], stride = v.byteStride || bytes * k, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  for (let n = 0; n < a.count; n++) for (let c = 0; c < k; c++) {
    const x = bin[fn](base + n * stride + c * bytes)
    out[n * k + c] = a.componentType === 5126 ? x : a.normalized ? Math.max(x / max, -1) : x
  }
  return out
}

function slerp(a, b, u) {
  let [bx, by, bz, bw] = b, d = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw
  if (d < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; d = -d }
  let s0 = 1 - u, s1 = u
  if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); s0 = Math.sin((1 - u) * th) / sn; s1 = Math.sin(u * th) / sn }
  return normQ([a[0] * s0 + bx * s1, a[1] * s0 + by * s1, a[2] * s0 + bz * s1, a[3] * s0 + bw * s1])
}
const normQ = (q) => { const l = Math.hypot(...q) || 1; return q.map((x) => x / l) }

/** One channel's value at time t (STEP, LINEAR with slerp for rotations, CUBICSPLINE), clamped to its key range. */
export function sampleChannel({ times, values, k, interp, quat }, t) {
  const n = times.length, cubic = interp === 'CUBICSPLINE'
  const key = (i, part = 1) => Array.from(values.subarray(cubic ? (i * 3 + part) * k : i * k, (cubic ? (i * 3 + part) * k : i * k) + k))
  if (n === 1 || t <= times[0]) return quat ? normQ(key(0)) : key(0)
  if (t >= times[n - 1]) return quat ? normQ(key(n - 1)) : key(n - 1)
  let i = 0
  while (i < n - 2 && times[i + 1] <= t) i++
  const dt = times[i + 1] - times[i], u = dt > 0 ? (t - times[i]) / dt : 0
  if (interp === 'STEP') return key(i)
  if (cubic) {
    const p0 = key(i), m0 = key(i, 2), p1 = key(i + 1), m1 = key(i + 1, 0), u2 = u * u, u3 = u2 * u
    const v = p0.map((_, c) => (2 * u3 - 3 * u2 + 1) * p0[c] + (u3 - 2 * u2 + u) * dt * m0[c] + (-2 * u3 + 3 * u2) * p1[c] + (u3 - u2) * dt * m1[c])
    return quat ? normQ(v) : v
  }
  const a = key(i), b = key(i + 1)
  return quat ? slerp(a, b, u) : a.map((x, c) => x + (b[c] - x) * u)
}

// ---------- transforms (column-major 4x4) ----------

export function trs([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
export function mul(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
const I = trs([0, 0, 0], [0, 0, 0, 1], [1, 1, 1])
/** Matrix times a direction (no translation). */
const dir = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
const deg = (r) => (r * 180) / Math.PI

/** The bone name without its rig prefix: "mixamorig5:LeftHand", "mixamorig_LeftHand", "mixamorigLeftHand" -> "LeftHand". */
export const bone = (name) => (name ?? '').replace(/^.*[:|]/, '').replace(/^mixamorig\d*_?/, '')

/** A loaded model: its nodes, scene roots, skin joints and clips, ready to pose. */
export function loadModel(file) {
  const { json, bin } = parseGlb(fs.readFileSync(file))
  const nodes = json.nodes ?? [], parent = new Array(nodes.length).fill(-1)
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => (parent[c] = i)))
  const joints = [...new Set((json.skins ?? []).flatMap((s) => s.joints))]
  const byBone = {}
  for (const j of joints) byBone[bone(nodes[j].name)] ??= j
  const clips = (json.animations ?? []).map((a, ai) => {
    const channels = a.channels.filter((c) => c.target.node !== undefined && ['translation', 'rotation', 'scale'].includes(c.target.path)).map((c) => {
      const s = a.samplers[c.sampler], quat = c.target.path === 'rotation'
      return { node: c.target.node, path: c.target.path, times: readAccessor(json, bin, s.input), values: readAccessor(json, bin, s.output), k: quat ? 4 : 3, interp: s.interpolation ?? 'LINEAR', quat }
    })
    const seconds = Math.max(0, ...channels.map((c) => c.times[c.times.length - 1]))
    return { name: a.name ?? `animation ${ai}`, channels, seconds }
  })
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => parent[i] < 0)
  return { nodes, parent, roots, joints, byBone, clips }
}

/** World matrices of every node for a clip at time t (clip null: the rest pose). */
export function pose(model, clip, t) {
  const local = model.nodes.map((n) => (n.matrix ? null : { t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1], s: n.scale ?? [1, 1, 1] }))
  if (clip) for (const c of clip.channels) if (local[c.node]) local[c.node][c.path[0]] = sampleChannel(c, t)
  const world = new Array(model.nodes.length)
  const walk = (i, m) => {
    world[i] = mul(m, local[i] ? trs(local[i].t, local[i].r, local[i].s) : model.nodes[i].matrix)
    for (const c of model.nodes[i].children ?? []) walk(c, world[i])
  }
  for (const r of model.roots) walk(r, I)
  return world
}

/** The sample times of a clip: at least MIN_FRAMES, else FPS per second, first and last frame included. */
export function frameTimes(seconds) {
  const n = Math.max(MIN_FRAMES, Math.ceil(seconds * FPS) + 1)
  return Array.from({ length: n }, (_, i) => (seconds * i) / (n - 1))
}

const pos = (m) => [m[12], m[13], m[14]]

/** Per frame: { t, joints: [[x,y,z]...], hips, head, hands: [l, r], feet: [l, r], face } (missing bones are null). */
export function frames(model, clip) {
  const B = model.byBone, rest = pose(model, null, 0)
  const headFwd = B.Head !== undefined ? dir(transpose3(rest[B.Head]), [0, 0, 1]) : null
  return frameTimes(clip.seconds).map((t) => {
    const w = pose(model, clip, t), at = (b) => (B[b] === undefined ? null : pos(w[B[b]]))
    return {
      t, joints: model.joints.map((j) => ({ name: model.nodes[j].name, p: pos(w[j]) })),
      hips: at('Hips'), head: at('Head'), hands: [at('LeftHand'), at('RightHand')], feet: [at('LeftFoot'), at('RightFoot')],
      face: headFwd ? unit(dir(w[B.Head], headFwd)) : null,
    }
  })
}
/** The inverse rotation of a (uniformly scaled) world matrix, as a matrix: transpose of the normalized 3x3. */
function transpose3(m) {
  const c = [0, 1, 2].map((i) => unit([m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]))
  return [c[0][0], c[1][0], c[2][0], 0, c[0][1], c[1][1], c[2][1], 0, c[0][2], c[1][2], c[2][2], 0, 0, 0, 0, 1]
}

/** Spine (Hips -> Head) angle from vertical, degrees. */
export const fromVertical = (f) => { const v = unit(f.head.map((x, i) => x - f.hips[i])); return deg(Math.acos(Math.max(-1, Math.min(1, v[1])))) }
const angleBetween = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, unit(a).reduce((s, x, i) => s + x * unit(b)[i], 0)))))
const spine = (f) => f.head.map((x, i) => x - f.hips[i])
const f2 = (x) => x.toFixed(2)

// ---------- rules ----------

/** Pose failures for one model file: [{ rule, clip, msg }]. `idle` = frames of the full model's idle clip (for game LODs). */
export function checkPose(model, rules, { idleFrames = null, kind = 'full' } = {}) {
  const fails = [], fail = (rule, clip, msg) => fails.push({ rule, clip, msg })
  const need = ['Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'].filter((b) => model.byBone[b] === undefined)
  if (need.length) return [{ rule: 'pose-joints', clip: '-', msg: `no ${need.join(', ')} joint in the skin` }]
  const rest = pose(model, null, 0), restFeet = ['LeftFoot', 'RightFoot'].map((b) => pos(rest[model.byBone[b]])[1])
  const idleClip = model.clips.find((c) => c.name === rules.idle)
  const idle0 = idleFrames ? idleFrames[0] : idleClip ? frames(model, idleClip)[0] : null
  for (const clip of model.clips) {
    const fr = frames(model, clip)
    // M3a: nothing through the floor
    let low = { y: Infinity }
    for (const f of fr) for (const j of f.joints) if (j.p[1] < low.y) low = { y: j.p[1], name: bone(j.name), t: f.t }
    if (low.y < rules.floor) fail('pose-floor', clip.name, `${low.name} at Y ${low.y.toFixed(3)} m (t ${f2(low.t)} s), want >= ${rules.floor}`)
    const r = rules.clips[clip.name]
    if (!r) continue
    // M2: length
    if (r.seconds && (clip.seconds < r.seconds[0] - 1e-3 || clip.seconds > r.seconds[1] + 1e-3)) fail('pose-length', clip.name, `${f2(clip.seconds)} s, want ${r.seconds[0]}-${r.seconds[1]} s`)
    // M3b: hands below the head on every frame, both forward at the clamp
    if (r.handsBelowHead) {
      const bad = fr.filter((f) => f.hands.some((h) => h[1] >= f.head[1]))
      if (bad.length) { const f = bad[0], h = Math.max(f.hands[0][1], f.hands[1][1]); fail('pose-hands-high', clip.name, `${bad.length}/${fr.length} frames with a hand above the head (first t ${f2(f.t)} s: hand Y ${f2(h)} m, head ${f2(f.head[1])} m)`) }
    }
    if (r.reach !== undefined) {
      const clamp = fr.reduce((b, f) => { const z = Math.min(f.hands[0][2], f.hands[1][2]) - f.hips[2]; return z > b.z ? { z, t: f.t } : b }, { z: -Infinity })
      if (clamp.z < r.reach) fail('pose-reach', clip.name, `both hands at most ${f2(clamp.z)} m in front of Hips (t ${f2(clamp.t)} s), want >= ${r.reach}`)
    }
    // M3c: rise starts lying flat face up and ends upright
    if (r.start) {
      const f = fr[0], hz = 90 - fromVertical(f)
      const s = r.start, why = []
      if (f.hips[1] > s.hipsY) why.push(`Hips Y ${f2(f.hips[1])} m (want <= ${s.hipsY})`)
      if (Math.abs(hz) > s.fromHorizontalDeg) why.push(`spine ${Math.abs(hz).toFixed(0)} deg from horizontal (want <= ${s.fromHorizontalDeg})`)
      if (s.faceUp && f.face && deg(Math.acos(Math.max(-1, Math.min(1, f.face[1])))) > FACE_UP_DEG) why.push(`face ${deg(Math.acos(Math.max(-1, Math.min(1, f.face[1])))).toFixed(0)} deg from up (want <= ${FACE_UP_DEG})`)
      if (why.length) fail('pose-start', clip.name, `frame 0 is not lying flat face up: ${why.join(', ')}`)
    }
    if (r.endUprightDeg !== undefined) {
      const a = fromVertical(fr[fr.length - 1])
      if (a > r.endUprightDeg) fail('pose-end-upright', clip.name, `last frame spine ${a.toFixed(0)} deg from vertical, want <= ${r.endUprightDeg}`)
    }
    // A1: feet planted (no sliding) while on the floor
    if (r.feetPlanted !== undefined) {
      for (const [i, side] of ['left', 'right'].entries()) {
        let start = null, worst = { d: 0 }
        for (const f of fr) {
          const p = f.feet[i]
          if (p[1] > restFeet[i] + PLANT_HEIGHT) { start = null; continue }
          if (!start) start = p
          const d = Math.hypot(p[0] - start[0], p[2] - start[2])
          if (d > worst.d) worst = { d, t: f.t }
        }
        if (worst.d > r.feetPlanted) fail('pose-foot-slide', clip.name, `${side} foot slides ${f2(worst.d)} m on the floor (by t ${f2(worst.t)} s), want <= ${r.feetPlanted}`)
      }
    }
    // the head holds its aim and the feet stay where they stand (headSteady, feetFixed)
    if (r.headSteady && fr[0].face) {
      const worst = fr.reduce((b, f) => { const a = angleBetween(f.face, fr[0].face); return a > b.a ? { a, t: f.t } : b }, { a: 0 })
      if (worst.a > r.headSteady.maxDeg) fail('pose-head-steady', clip.name, `the head turns ${worst.a.toFixed(0)} deg off its start aim (t ${f2(worst.t)} s), want <= ${r.headSteady.maxDeg}`)
    }
    if (r.feetFixed !== undefined) {
      for (const [i, side] of ['left', 'right'].entries()) {
        const worst = fr.reduce((b, f) => { const d = Math.hypot(...f.feet[i].map((x, k) => x - fr[0].feet[i][k])); return d > b.d ? { d, t: f.t } : b }, { d: 0 })
        if (worst.d > r.feetFixed) fail('pose-feet-fixed', clip.name, `${side} foot moves ${f2(worst.d)} m from where it stands (t ${f2(worst.t)} s), want <= ${r.feetFixed} (no hop, step or slide)`)
      }
    }
    // a held weapon's head travels far enough, reaches its contact in time and stays below the shoulder (propTravel)
    if (r.propTravel) {
      const P = r.propTravel, node = model.nodes.findIndex((n) => bone(n.name) === P.node)
      if (node < 0) fail('pose-prop-travel', clip.name, `no ${P.node} node`)
      else {
        let back = { z: Infinity }, front = { z: -Infinity }, high = { y: -Infinity }
        const tips = frameTimes(clip.seconds).map((t) => { const w = pose(model, clip, t)[node], a = unit(dir(w, [0, 1, 0])); return { t, p: pos(w).map((x, i) => x + a[i] * P.along) } })
        for (const { t, p } of tips) {
          if (p[2] > front.z) front = { z: p[2], t }
          if (p[1] > high.y) high = { y: p[1], t }
        }
        // travel = the drive: from the rearmost point before the contact to the contact
        for (const { t, p } of tips) if (t <= front.t && p[2] < back.z) back = { z: p[2], t }
        const travel = front.z - back.z, why = []
        if (travel < P.minTravel) why.push(`the head travels ${f2(travel)} m (rearmost t ${f2(back.t)} s, foremost t ${f2(front.t)} s), want >= ${P.minTravel}`)
        if (front.z < P.reach[0] || front.z > P.reach[1]) why.push(`reaches ${f2(front.z)} m, want ${P.reach[0]}-${P.reach[1]}`)
        if (front.t < P.contact[0] - 1e-6 || front.t > P.contact[1] + 1e-6) why.push(`contact at t ${f2(front.t)} s, want ${P.contact[0]}-${P.contact[1]} s`)
        if (P.maxY !== undefined && high.y > P.maxY) why.push(`the head rises to ${f2(high.y)} m (t ${f2(high.t)} s), want <= ${P.maxY} (below the shoulder)`)
        for (const w of why) fail('pose-prop-travel', clip.name, w)
      }
    }
    // the cloak's hem trails the move (hemTrails)
    if (r.hemTrails) {
      const top = model.byBone.Cloak1, hems = Object.keys(model.byBone).filter((b) => /^Cloak\d+$/.test(b)).sort((a, b) => +a.slice(5) - +b.slice(5))
      const hem = hems.length ? model.byBone[hems[hems.length - 1]] : undefined
      if (top === undefined || hem === undefined || hem === top) fail('pose-hem', clip.name, 'no Cloak1..CloakN joints in the skin')
      else {
        const [mx, mz] = unit([r.hemTrails.move[0], 0, r.hemTrails.move[1]]).filter((_, i) => i !== 1)
        let lo = Infinity, hi = -Infinity, worst = { d: -1 }
        for (const t of frameTimes(clip.seconds)) {
          const w = pose(model, clip, t), a = pos(w[top]), b = pos(w[hem]), hx = b[0] - a[0], hz = b[2] - a[2]
          // bearing of the hem off straight behind the move (-move), signed, degrees
          const d = deg(Math.atan2(hx * -mz - hz * -mx, hx * -mx + hz * -mz))
          lo = Math.min(lo, d); hi = Math.max(hi, d)
          if (Math.abs(d) > worst.d) worst = { d: Math.abs(d), t }
        }
        if (worst.d > r.hemTrails.maxDeg) fail('pose-hem', clip.name, `hem ${lo.toFixed(0)}..${hi.toFixed(0)} deg off straight behind the move (worst t ${f2(worst.t)} s), want within ${r.hemTrails.maxDeg}${worst.d > 90 ? ': it leans into the move' : ''}`)
      }
    }
    // hanging strings follow the body and lie down under gravity (stringsHang)
    if (r.stringsHang) {
      const R = r.stringsHang
      const sides = Object.keys(model.byBone).filter((b) => /^String\w+1$/.test(b) && model.byBone[b.slice(0, -1) + '2'] !== undefined).map((b) => b.slice(0, -1))
      // no string joints: an export from before the string bake (arcade's game LOD until its next art image), not judged
      const H = model.byBone.Hips, times = frameTimes(clip.seconds)
      for (const sd of sides) {
        const chain = []
        for (let i = 1; model.byBone[sd + i] !== undefined; i++) chain.push(model.byBone[sd + i])
        const leg = sd.endsWith('R') ? 'Right' : 'Left', hip = model.byBone[leg + 'UpLeg'], knee = model.byBone[leg + 'Leg']
        let first = null, swing = 0, last = null, near = 0, fwd = -Infinity
        for (const t of times) {
          const w = pose(model, clip, t), pa = pos(w[chain[0]]), pb = pos(w[chain[1]])
          // tip: the last joint plus one more bone (the bake's bones are equal length)
          const pl = pos(w[chain[chain.length - 1]]), pp = pos(w[chain[chain.length - 2]]), tip = pl.map((x, i) => 2 * x - pp[i])
          const local = unit(dir(transpose3(w[H]), pb.map((x, i) => x - pa[i])))
          if (!first) first = local
          swing = Math.max(swing, angleBetween(first, local))
          last = pb[1] - pa[1]
          if (hip !== undefined && knee !== undefined) {
            const A = pos(w[hip]), B = pos(w[knee]), ab = B.map((x, i) => x - A[i]), at = tip.map((x, i) => x - A[i])
            const u = Math.max(0, Math.min(1, at.reduce((a, x, i) => a + x * ab[i], 0) / ab.reduce((a, x) => a + x * x, 0)))
            near = Math.hypot(...tip.map((x, i) => x - A[i] - u * ab[i]))
            // forward of the thigh, seen from the side (model faces +Z, Y up)
            const pitch = (v) => (Math.atan2(v[2], -v[1]) * 180) / Math.PI, st = tip.map((x, i) => x - pa[i])
            fwd = Math.max(fwd, ((pitch(st) - pitch(ab) + 540) % 360) - 180)
          }
        }
        if (process.env.ART_POSE_DEBUG) console.log(clip.name, sd, { swing: +swing.toFixed(1), last: +last.toFixed(3), near: +near.toFixed(3), fwd: +fwd.toFixed(1) })
        if (R.swingDeg !== undefined && swing < R.swingDeg) fail('pose-strings', clip.name, `${sd} swings ${swing.toFixed(0)} deg against the hips, want >= ${R.swingDeg} (still strings under a moving body)`)
        if (R.upTol !== undefined && last > R.upTol) fail('pose-strings', clip.name, `${sd} ends ${f2(last)} m above its root, want <= ${R.upTol} (sticks up instead of lying down)`)
        if (R.nearTol !== undefined && near > R.nearTol) fail('pose-strings', clip.name, `${sd} tip ends ${f2(near)} m from the thigh bone, want <= ${R.nearTol} (rakes out past the hip instead of lying on the body)`)
        if (R.fwdDeg !== undefined && fwd > R.fwdDeg) fail('pose-strings', clip.name, `${sd} points ${fwd.toFixed(0)} deg forward of the thigh, want <= ${R.fwdDeg} (juts forward like bristles)`)
      }
    }
    // the hands never cross and stay apart (handsApart), along the shoulder line from its midpoint
    if (r.handsApart) {
      const L = model.byBone.LeftArm, R = model.byBone.RightArm
      if (L === undefined || R === undefined) fail('pose-hands-apart', clip.name, 'no LeftArm/RightArm joints in the skin')
      else {
        let crossed = 0, worst = { s: Infinity }
        const [t0, t1] = (r.handsApart.window ?? [0, null]).map((x) => (x === null ? clip.seconds : x < 0 ? clip.seconds + x : x))
        const times = frameTimes(clip.seconds).filter((t) => t >= t0 - 1e-6 && t <= t1 + 1e-6)
        for (const t of times) {
          const w = pose(model, clip, t), la = pos(w[L]), ra = pos(w[R]), lat = la.map((x, i) => x - ra[i]), sw = Math.hypot(...lat) || 1
          const mid = la.map((x, i) => (x + ra[i]) / 2), along = (p) => p.reduce((a, x, i) => a + (x - mid[i]) * lat[i], 0) / sw
          const s = (along(pos(w[model.byBone.LeftHand])) - along(pos(w[model.byBone.RightHand]))) / sw
          if (s <= 0) crossed++
          if (s < worst.s) worst = { s, t }
        }
        const n = times.length
        if (worst.s < r.handsApart.minSep) fail('pose-hands-apart', clip.name, crossed
          ? `the hands cross on ${crossed}/${n} frames (worst t ${f2(worst.t)} s: left hand ${f2(-worst.s)} shoulder widths right of the right hand)`
          : `the hands come ${f2(worst.s)} shoulder widths apart (t ${f2(worst.t)} s), want >= ${r.handsApart.minSep}`)
      }
    }
    // M2: the last frame blends into idle frame 0
    if (r.endLikeIdle) {
      if (!idle0) fail('pose-end-idle', clip.name, `no ${rules.idle} clip to compare the last frame with`)
      else {
        const last = fr[fr.length - 1], dh = Math.abs(last.hips[1] - idle0.hips[1]), da = angleBetween(spine(last), spine(idle0))
        if (dh > r.endLikeIdle.hips || da > r.endLikeIdle.spineDeg) fail('pose-end-idle', clip.name, `last frame vs ${rules.idle} frame 0: Hips height ${f2(dh)} m apart (want <= ${r.endLikeIdle.hips}), spine ${da.toFixed(0)} deg apart (want <= ${r.endLikeIdle.spineDeg})`)
      }
    }
  }
  if (kind === 'full') for (const name of Object.keys(rules.clips)) if (!model.clips.some((c) => c.name === name)) fail('pose-clip-missing', name, `no ${name} clip`)
  if (kind === 'game' && rules.clips.attack && !model.clips.some((c) => c.name === 'attack')) fail('pose-clip-missing', 'attack', 'no attack clip in the game LOD')
  return fails
}

/** Check one model's full file and game LOD in an art folder: { lines, failed }. */
export function checkModelPose(dir, id, rules = POSE[id], { present = false } = {}) {
  if (!rules) return { lines: [`no pose rules for ${id} (known: ${Object.keys(POSE).join(', ')})`], failed: 1, usage: true }
  const lines = [], fullFile = path.join(dir, `characters/${id}.glb`), gameFile = path.join(dir, `characters/game/${id}.glb`)
  let failed = 0, idleFrames = null
  for (const [rel, file, kind] of [[`characters/${id}.glb`, fullFile, 'full'], [`characters/game/${id}.glb`, gameFile, 'game']]) {
    if (!fs.existsSync(file)) {
      // present: an art folder may ship only the game LOD (arcade-frontend); check the files it has
      if (present) { lines.push(`skip     ${rel}  (not in this folder)`); continue }
      lines.push(`FAIL     ${rel}`, `           x pose-file: missing`); failed++; continue
    }
    let fails
    try {
      const model = loadModel(file)
      if (kind === 'full') { const idle = model.clips.find((c) => c.name === rules.idle); if (idle && model.byBone.Hips !== undefined && model.byBone.Head !== undefined) idleFrames = frames(model, idle) }
      fails = checkPose(model, rules, { idleFrames, kind })
      const allow = POSE_ALLOW[crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]
      if (allow) { const n = fails.length; fails = fails.filter((f) => !allow.some(([rule, clip]) => f.rule === rule && f.clip === clip)); if (fails.length < n) lines.push(`allow    ${rel}  ${n - fails.length} pose failure(s) excused for this exact file (POSE_ALLOW)`) }
      lines.push(`${fails.length ? 'FAIL' : 'pass'}     ${rel}  clips ${model.clips.map((c) => `${c.name} ${f2(c.seconds)}s`).join(', ')}`)
    } catch (e) { fails = [{ rule: 'glb', clip: '-', msg: e.message }]; lines.push(`FAIL     ${rel}`) }
    for (const f of fails) lines.push(`           x ${f.rule}: ${f.clip}: ${f.msg}`)
    if (fails.length) failed++
  }
  lines.push(`clip pose ${id}: ${failed ? `${failed} file(s) failing` : 'pass'}`)
  return { lines, failed }
}

/** Models whose POSE rules gate the art build (scripts/art-image.sh): the Gunner (89006b01 round 3: the strafe hem),
 *  the Vampire (hands apart in idle and the gaits, owner 2026-12-19), the soldier (the pike thrust's travel, AD aa02d8b6).
 *  The mummy stays a by-hand check (see the 2a note in scripts/tests/test_art_image.sh). */
export const POSE_GATE = ['gunner', 'fang-vampire', 'fang-vampire-s3', 'fang-soldier']
/** The art build's pose gate: each POSE_GATE model that has a file in the folder (full or game LOD) is checked on the
 *  files present, so a regression blocks the image. */
export function checkFolderPoses(dir, ids = POSE_GATE) {
  const lines = []; let failed = 0
  for (const id of ids) {
    if (![`characters/${id}.glb`, `characters/game/${id}.glb`].some((r) => fs.existsSync(path.join(dir, r)))) continue
    const r = checkModelPose(dir, id, POSE[id], { present: true }); lines.push(...r.lines); if (r.failed) failed++
  }
  lines.push(`clip pose (art build): ${failed ? `${failed} model(s) failing` : 'pass'}`)
  return { lines, failed }
}

export function main(argv) {
  if (argv[0] === '--all') {
    const dir = argv[1]
    if (!dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-check.mjs --clip-pose --all <art folder>'); return 2 }
    const { lines, failed } = checkFolderPoses(dir); console.log(lines.join('\n')); return failed ? 1 : 0
  }
  // generic motion checks for any model id (plan feedback-2026-12-11 "Werewolf redo" step 2, CTO W1-W5): art-motion.mjs
  if (argv[0] === '--motion') return import('./art-motion.mjs').then((m) => m.main(argv.slice(1)))
  const [id, dir] = argv
  if (!id || !dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-check.mjs --clip-pose <model id> <art folder>'); return 2 }
  const t0 = Date.now(), { lines, failed, usage } = checkModelPose(dir, id)
  console.log(lines.join('\n'))
  console.log(`art-pose ${id} ${dir}: ${Date.now() - t0} ms`)
  return usage ? 2 : failed ? 1 : 0
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) Promise.resolve(main(process.argv.slice(2))).then((c) => { process.exitCode = c })
