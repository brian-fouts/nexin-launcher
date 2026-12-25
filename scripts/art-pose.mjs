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
 * still { seconds, min } (feedback 13bef1b6, the axe chop's wind-up stood like a statue for 0.6 s): in every window of
 * `seconds` up to the contact the head covers at least `min` m, so a short hang at the top passes and a freeze fails.
 * handOpen (feedback 2026-12-19 e81c8f1a, brief 12.2: the claw rake is an open, hooked claw, never a fist): on every
 * frame in window [t0, t1] s, the `side` hand's four fingers (Index, Middle, Ring, Pinky) bend between min and max deg at
 * each of their three joints (the angle between consecutive bones: metacarpal -> proximal, proximal -> middle, middle ->
 * distal along the last joint's +Y), and each fingertip (the last joint plus one bone) stays at least tipFrac of its
 * rest-pose distance from the palm centre (the midpoint of Hand and HandMiddle1): a fist curls the tips into the palm.
 * loopSeam (brief 12.2, cto FB11: feed, hide-drag, hide-drag-hold are held loops): the last frame equals the first (every
 * joint's local rotation within deg, the Hips within root m) and the loop does not stall at the join: no hips or foot
 * joint moving more than stall m a frame on one side of the join moves under a quarter of that on the other side
 * (a duplicated first frame, 2026-12-19's 1.30 s drag clip on a 1.267 s loop, stops the feet for a frame: the hitch).
 * footSlide (brief 12.1/12.2, cto FB12: the drag travels at the Menagerie's DRAG_SPEED, read from
 * matchmaker-frontend/src/pages/fangDragMath.ts, never a second copy): the clip played in place while its root moves
 * backward (-Z) at DRAG_SPEED, sampled at 60/s over two loops; a foot is planted while within 2 cm of its lowest height
 * in the loop, and from touch-down to lift-off it moves at most max m along the ground (straight path; the corners are
 * the Menagerie's vitest, menagerieDragPath.test.ts, on the same clip's feet).
 * shoulders (owner 2026-12-19, live: "soldier axe swing is terrible. the shoulder still collapses"; AD brief F10 G5;
 * model-wide, every clip, both sides, full and game LOD): the skinned mesh (linear blend skinning, as three.js) keeps its
 * shoulders against the character standing at rest (first frame of its idle clip): the deltoid ring (the loop around
 * the shoulder joint) and the upper-arm ring (20-45% down it) keep >= width of their rest width on two axes across the
 * bone, the shoulder top stays >= neck of its rest spacing from the neck and >= arm from the upper-arm ring, and drops
 * at most drop m along the chest.
 * propGrip (feedback 2026-12-19 13bef1b6, brief 12.4: the soldier's axe held in two closed fists, the haft running through
 * both): on every frame each named fist's centre (the mean of its Index/Middle/Ring/Pinky joints 1-3) lies at most max m
 * from the prop node's +Y line (the haft centreline), between the butt (-butt m) and the head (along m).
 * keyStep (AD review of the axe, 2026-12-20: the chop's IK baked a half-turn twist into the right forearm and hand
 * between two keys, so the axe flipped flat for a frame; the game samples any moment): model-wide, every clip, every
 * joint's rotation turns at most maxDeg between consecutive keys. except: per clip { maxDeg, skip: [bone names] }.
 * propClear (brief 12.4): the axe head, a grid of points `along` +-half m up the prop node's +Y and across its +Z out to
 * the bits' curved edges (width m at the middle, horn m at the tips: a parabola), keeps at least min.head m from the skinned head and neck, min.torso from the spine and hips, min.legs from
 * the legs and min.ground above the floor, on every frame in window [t0, t1] s (null = the whole clip).
 */
const AXE_GRIP = { node: 'prop_axe', fists: ['Right', 'Left'], max: 0.02, butt: 0.085, along: 1.065 }
const AXE_HEAD = { node: 'prop_axe', along: 0.955, half: 0.26, width: 0.285, horn: 0.215 }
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
      // feedback 2026-12-19 (brief 12.2): an open, hooked claw through the wind-up and the stroke; the held loops seamless
      attack: { handsApart: { minSep: 0.5 }, headSteady: { maxDeg: 12 }, feetFixed: 0.02, handOpen: { side: 'Right', window: [0, 0.8], min: 15, max: 40, tipFrac: 0.6 } },
      feed: { loopSeam: { deg: 2, root: 0.01, stall: 0.02 } },
      'hide-drag': { loopSeam: { deg: 2, root: 0.01, stall: 0.02 }, footSlide: { max: 0.02 } },
      'hide-drag-hold': { loopSeam: { deg: 2, root: 0.01, stall: 0.02 } },
    },
  },
  // owner 2026-12-19 (the pike thrust looked overhead) + AD aa02d8b6 (too little travel): a level thrust from a deep
  // chamber. along = the pike head from the grip (3.4 m pike, grip 0.968 m above the butt).
  'fang-soldier': {
    floor: -1,
    idle: 'idle_pike',
    // except: the v51 soldier's measured worst frames (min of full and game LOD, rounded down), art-director PASS
    // 2026-12-19 (F10 "Axe chop v51"); only these clips and sides, every other clip is held at the rule
    shoulders: { width: 0.85, arm: 0.6, neck: 0.85, drop: 0.12, except: {
      attack_bow: { right: { width: 0.78, neck: 0.84 } },
      attack_pike: { left: { width: 0.84 } }, attack_sword: { right: { width: 0.83 } }, guard_sword: { right: { width: 0.848 } } } },
    // AD 2026-12-20 (axe fix round 1): no joint snaps between keys. except: the v51 clips' measured worst steps (bow
    // 33 deg, sword 35 deg: a fast release / cut, reviewed in motion); the bow's arrow is hidden and re-nocked at 1.4 s
    keyStep: { maxDeg: 30, except: { attack_bow: { maxDeg: 34, skip: ['bow_arrow'] }, attack_sword: { maxDeg: 36 } } },
    clips: {
      attack_pike: { seconds: [0.95, 1.05], propTravel: { node: 'prop_pike', along: 2.432, minTravel: 1.5, reach: [2.7, 3.1], contact: [0.38, 0.48], maxY: 1.4 } },
      // feedback 2026-12-19 13bef1b6 (brief 12.4): the double-bladed axe, right fist at the butt, left a third up (the
      // haft 1.15 m, the right fist 0.085 m up it, the head's centre 0.955 m above the right fist); carried at port arms,
      // its head >= 15 cm from his head; the chop's wind-up >= 5 cm from it, contact in 1.2-1.6 s (fangLogic's axe timing)
      idle_axe: { propGrip: AXE_GRIP, propClear: { ...AXE_HEAD, min: { head: 0.15, torso: 0.02, legs: 0.02, ground: 0.02 } } },
      walk_axe: { propGrip: AXE_GRIP, propClear: { ...AXE_HEAD, min: { head: 0.15, torso: 0.02, legs: 0.02, ground: 0.02 } } },
      run_axe: { propGrip: AXE_GRIP, propClear: { ...AXE_HEAD, min: { head: 0.15, torso: 0.02, legs: 0.02, ground: 0.02 } } },
      attack_axe: { seconds: [1.95, 2.05], propGrip: AXE_GRIP, propClear: { ...AXE_HEAD, min: { head: 0.05, torso: 0.02, legs: 0.02, ground: 0.02 } },
        propTravel: { node: 'prop_axe', along: 0.955, minTravel: 1.0, reach: [1.1, 1.5], contact: [1.2, 1.6], still: { seconds: 0.3, min: 0.15 } } },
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
  return { nodes, parent, roots, joints, byBone, clips, json, bin }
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
/** The Menagerie's drag speed (m/s), read from its source so the gate and the travel can't drift apart (cto FB12). */
export function dragSpeed(file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../matchmaker-frontend/src/pages/fangDragMath.ts')) {
  const m = /export const DRAG_SPEED = ([0-9.]+)/.exec(fs.readFileSync(file, 'utf8'))
  if (!m) throw new Error(`no DRAG_SPEED in ${file}`)
  return Number(m[1])
}
const FINGER_NAMES = ['Index', 'Middle', 'Ring', 'Pinky']
/** Per finger: [flex at joint 1, 2, 3] (deg) and the tip's distance from the palm centre, in the world matrices w. */
export function fingerShape(model, w, side) {
  const B = model.byBone, P = (j) => pos(w[j]), sub = (a, b) => a.map((x, i) => x - b[i])
  const h = B[side + 'Hand'], mid = B[side + 'HandMiddle1']
  if (h === undefined || mid === undefined) return null
  const palm = P(h).map((x, i) => (x + P(mid)[i]) / 2)
  return FINGER_NAMES.map((f) => {
    const j = [1, 2, 3].map((k) => B[`${side}Hand${f}${k}`])
    if (j.some((x) => x === undefined)) return null
    const p = j.map(P), l3 = Math.hypot(...(model.nodes[j[2]].translation ?? [0, 0, 0])) || Math.hypot(...sub(p[2], p[1]))
    const tip = p[2].map((x, i) => x + unit(dir(w[j[2]], [0, 1, 0]))[i] * l3)
    const d = [sub(p[0], P(h)), sub(p[1], p[0]), sub(p[2], p[1]), sub(tip, p[2])]
    return { name: f, flex: [0, 1, 2].map((k) => angleBetween(d[k], d[k + 1])), reach: Math.hypot(...sub(tip, palm)) }
  })
}

// ---------- skinned shoulders ----------

/** The mesh skinning of a loaded model: positions, joints, weights, the skin's joint nodes and inverse binds. */
function skinData(model) {
  const { json, bin } = model, mi = (json.nodes ?? []).findIndex((n) => n.mesh !== undefined && n.skin !== undefined)
  if (mi < 0) return null
  const skin = json.skins[json.nodes[mi].skin], prims = json.meshes[json.nodes[mi].mesh].primitives
  const cat = (k) => { const parts = prims.map((p) => readAccessor(json, bin, p.attributes[k])), out = new Float64Array(parts.reduce((t, a) => t + a.length, 0)); let o = 0; for (const a of parts) { out.set(a, o); o += a.length } return out }
  if (prims.some((p) => p.attributes.JOINTS_0 === undefined || p.attributes.WEIGHTS_0 === undefined)) return null
  const ibm = readAccessor(json, bin, skin.inverseBindMatrices), joints = skin.joints
  return { pos: cat('POSITION'), jn: cat('JOINTS_0'), wt: cat('WEIGHTS_0'), joints, ibm: joints.map((_, i) => Array.from(ibm.subarray(i * 16, i * 16 + 16))),
    slot: Object.fromEntries(joints.map((j, i) => [bone(json.nodes[j].name), i])) }
}
/** Skinned positions of the vertices `vs` for node world matrices `world` (linear blend skinning). */
function skinned(S, world, vs) {
  const M = S.joints.map((j, i) => mul(world[j], S.ibm[i]))
  return vs.map((v) => {
    const x = S.pos[v * 3], y = S.pos[v * 3 + 1], z = S.pos[v * 3 + 2], o = [0, 0, 0]
    for (let k = 0; k < 4; k++) { const w = S.wt[v * 4 + k]; if (!w) continue; const a = M[S.jn[v * 4 + k]]
      o[0] += w * (a[0] * x + a[4] * y + a[8] * z + a[12]); o[1] += w * (a[1] * x + a[5] * y + a[9] * z + a[13]); o[2] += w * (a[2] * x + a[6] * y + a[10] * z + a[14]) }
    return o
  })
}
const vsub = (a, b) => a.map((x, i) => x - b[i]), vlen = (a) => Math.hypot(...a), vdot = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0)
const mean = (ps) => [0, 1, 2].map((c) => ps.reduce((t, p) => t + p[c], 0) / ps.length)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** Rotate v by the rotation part of the 4x4 column-major matrix m. */
const rot = (m, v) => [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2])
/** The width of a ring of points on two axes across its bone (max - min along each). */
const extents = (ps, e1, e2) => [e1, e2].map((e) => { const d = ps.map((p) => vdot(p, e)); return Math.max(...d) - Math.min(...d) })
/** Shoulder shape per side at one pose: the deltoid ring's width on two axes across the joint (the bind frame carried
 *  halfway between the clavicle and the upper arm), the upper-arm ring's width on two axes across the upper arm, the
 *  neck-to-shoulder-top and shoulder-top-to-upper-arm spacing, and the shoulder top's height along the chest (m). */
function shoulderShape(S, world, rest, sets) {
  const J = (b) => pos(world[S.joints[S.slot[b]]]), out = {}
  for (const s of ['Left', 'Right']) {
    const f = sets[s].frame
    // a bind direction carried by a bone's rotation from bind to this pose (rest has no scale)
    const carry = (b, v) => { const m = world[S.joints[S.slot[b]]], m0 = rest[S.joints[S.slot[b]]]; return unit(rot(m, [0, 1, 2].map((c) => vdot(v, [m0[c * 4], m0[c * 4 + 1], m0[c * 4 + 2]])))) }
    const half = (v) => unit(carry(s + 'Arm', v).map((x, i) => x + carry(s + 'Shoulder', v)[i])) // halfway between clavicle and upper arm
    const at = (u, v) => { const a = unit(u), b = unit(vsub(v, a.map((x) => x * vdot(v, a)))); return [b, cross(a, b)] }
    const [d1, d2] = at(half(f.ax), half(f.e1)), [r1, r2] = at(carry(s + 'Arm', f.ax), carry(s + 'Arm', f.e1))
    const nk = J('Neck'), up = unit(vsub(nk, J('Spine2')))
    const top = skinned(S, world, sets[s].top), cap = skinned(S, world, sets[s].cap), ring = skinned(S, world, sets[s].ring), tc = mean(top), rc = mean(ring)
    out[s] = { cap: extents(cap, d1, d2), ring: extents(ring, r1, r2), neck: vlen(vsub(tc, nk)), arm: vlen(vsub(rc, tc)), h: vdot(vsub(tc, nk), up) }
  }
  return out
}
/** Per clip and side, the worst frame of each shoulder measure as a fraction of the standing rest (h: metres from it). */
export function shoulderReport(model, restClip = null) {
  const S = skinData(model), need = ['Spine2', 'Neck', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftShoulder', 'RightShoulder']
  if (!S) return null // the gate fixtures carry bones only; a real character's mesh is checked by art-check
  const miss = need.filter((b) => S.slot[b] === undefined)
  if (miss.length) return { error: `no ${miss.join(', ')} joint in the skin` }
  const rest = pose(model, null, 0), sets = {}, w = (v, b) => { let t = 0; for (let k = 0; k < 4; k++) if (S.jn[v * 4 + k] === S.slot[b]) t += S.wt[v * 4 + k]; return t }
  const nv = S.pos.length / 3, all = Array.from({ length: nv }, (_, i) => i), R = skinned(S, rest, all), J = (b) => pos(rest[S.joints[S.slot[b]]])
  for (const s of ['Left', 'Right']) {
    const sh = J(s + 'Arm'), el = J(s + 'ForeArm'), L = vlen(vsub(el, sh)), ax = unit(vsub(el, sh))
    // the shoulder's own weight: clavicle + upper arm + a deltoid helper bone at the joint, if the rig has one
    const ws = (v) => w(v, s + 'Arm') + w(v, s + 'Shoulder') + (S.slot[s + 'Deltoid'] === undefined ? 0 : w(v, s + 'Deltoid'))
    const e1 = unit(vsub([0, 1, 0], ax.map((x) => x * ax[1]))) // 'across' = up in the bind, 'deep' = front-back
    sets[s] = { top: [], cap: [], ring: [], frame: { ax, e1 } }
    for (const v of all) {
      const d = vsub(R[v], sh), a = vdot(d, ax), rr = vlen(vsub(d, ax.map((x) => x * a)))
      // top of the shoulder (spacing to the neck and the arm, height): over the joint, skinned to the clavicle + upper arm
      if (ws(v) >= 0.5 && vlen(d) < 0.13 && a < 0.05 && d[1] > -0.01) sets[s].top.push(v)
      // deltoid ring: the loop around the shoulder joint, skinned to the clavicle + upper arm
      if (ws(v) >= 0.5 && Math.abs(a) <= 0.05 && rr < 0.25) sets[s].cap.push(v)
      // upper-arm ring around 1/3 of its length (20-45%: the game LOD keeps few vertices there)
      if (w(v, s + 'Arm') >= 0.8 && a > 0.2 * L && a < 0.45 * L) sets[s].ring.push(v)
    }
    if (sets[s].top.length < 3 || sets[s].cap.length < 3 || sets[s].ring.length < 3) return { error: `${s.toLowerCase()} shoulder: ${sets[s].top.length} top / ${sets[s].cap.length} deltoid / ${sets[s].ring.length} upper-arm ring vertices, want >= 3 each` }
  }
  // the reference shape: the character standing at rest (first frame of its idle clip), else the bind pose
  const idle = model.clips.find((c) => c.name === restClip), base = shoulderShape(S, idle ? pose(model, idle, 0) : rest, rest, sets), clips = {}
  for (const clip of model.clips) {
    const worst = {}, keep = (k, v, t) => { if (!worst[k] || v < worst[k].v) worst[k] = { v, t } }
    for (const t of frameTimes(clip.seconds)) {
      const q = shoulderShape(S, pose(model, clip, t), rest, sets)
      for (const s of ['Left', 'Right']) {
        for (const k of ['cap', 'ring']) for (const i of [0, 1]) keep(`${s} ${k}${i}`, q[s][k][i] / base[s][k][i], t)
        for (const k of ['neck', 'arm']) keep(`${s} ${k}`, q[s][k] / base[s][k], t)
        keep(`${s} h`, q[s].h - base[s].h, t)
      }
    }
    clips[clip.name] = worst
  }
  return { clips }
}
/** The shoulders rule over every clip: failures [{ clip, msg }] (worst frame per side and measure). */
export function checkShoulders(model, r0, restClip = null) {
  const rep = shoulderReport(model, restClip)
  if (!rep) return []
  if (rep.error) return [{ clip: '-', msg: rep.error }]
  const fails = [], AX = ['across', 'deep']
  for (const [clip, worst] of Object.entries(rep.clips)) for (const s of ['Left', 'Right']) {
    const side = s.toLowerCase(), r = { ...r0, ...(r0.except?.[clip]?.[side] ?? {}) } // a clip's excused floors, if any
    for (const [k, what] of [['cap', 'deltoid'], ['ring', 'upper arm']]) for (const i of [0, 1]) {
      const x = worst[`${s} ${k}${i}`]
      if (x.v < r.width) fails.push({ clip, msg: `${side} ${what} flattens to ${Math.floor(x.v * 100)}% of its rest width (${AX[i]}, t ${f2(x.t)} s), want >= ${Math.round(r.width * 1000) / 10}%` })
    }
    let x = worst[`${s} neck`]; if (x.v < r.neck) fails.push({ clip, msg: `${side} shoulder closes on the neck: ${Math.floor(x.v * 100)}% of its rest spacing at t ${f2(x.t)} s, want >= ${Math.round(r.neck * 1000) / 10}%` })
    x = worst[`${s} arm`]; if (x.v < r.arm) fails.push({ clip, msg: `${side} upper arm sinks into the shoulder: ${Math.floor(x.v * 100)}% of its rest spacing at t ${f2(x.t)} s, want >= ${Math.round(r.arm * 1000) / 10}%` })
    x = worst[`${s} h`]; if (x.v < -r.drop) fails.push({ clip, msg: `${side} shoulder drops ${f2(-x.v)} m below its rest height at t ${f2(x.t)} s, want <= ${r.drop}` })
  }
  return fails
}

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
        // no statue before the blow (still): in every `seconds` window up to the contact the head covers at least `min` m
        if (P.still) {
          const before = tips.filter(({ t }) => t <= front.t + 1e-6), run = [0]
          for (let i = 1; i < before.length; i++) run.push(run[i - 1] + vlen(vsub(before[i].p, before[i - 1].p)))
          let worst = { d: Infinity }
          for (let i = 0, j = 0; i < before.length; i++) {
            while (j < before.length && before[j].t - before[i].t < P.still.seconds - 1e-6) j++
            if (j === before.length) break
            if (run[j] - run[i] < worst.d) worst = { d: run[j] - run[i], t0: before[i].t, t1: before[j].t }
          }
          if (worst.d < P.still.min) why.push(`the head stands still before the blow: ${(worst.d * 100).toFixed(1)} cm from t ${f2(worst.t0)} to ${f2(worst.t1)} s, want >= ${P.still.min * 100} cm in any ${P.still.seconds} s`)
        }
        for (const w of why) fail('pose-prop-travel', clip.name, w)
      }
    }
    // the haft runs through the closed fists (propGrip)
    if (r.propGrip) {
      const G = r.propGrip, node = model.nodes.findIndex((n) => bone(n.name) === G.node)
      if (node < 0) fail('pose-prop-grip', clip.name, `no ${G.node} node`)
      else for (const side of G.fists) {
        const js = FINGER_NAMES.flatMap((f) => [1, 2, 3].map((k) => model.byBone[`${side}Hand${f}${k}`]))
        if (js.some((j) => j === undefined)) { fail('pose-prop-grip', clip.name, `no ${side}Hand finger joints`); continue }
        let worst = { d: -1 }
        for (const t of frameTimes(clip.seconds)) {
          const w = pose(model, clip, t), o = pos(w[node]), a = unit(dir(w[node], [0, 1, 0])), c = mean(js.map((j) => pos(w[j])))
          const v = vsub(c, o), s2 = vdot(v, a), off = s2 < -G.butt ? -G.butt - s2 : s2 > G.along ? s2 - G.along : 0
          const d = Math.hypot(vlen(vsub(v, a.map((x) => x * s2))), off)
          if (d > worst.d) worst = { d, t }
        }
        if (worst.d > G.max) fail('pose-prop-grip', clip.name, `${side.toLowerCase()} fist centre ${(worst.d * 100).toFixed(1)} cm off the ${G.node} haft (t ${f2(worst.t)} s), want <= ${G.max * 100} cm`)
      }
    }
    // the axe head clears his head, body, legs and the floor (propClear)
    if (r.propClear) {
      const C = r.propClear, node = model.nodes.findIndex((n) => bone(n.name) === C.node), S = skinData(model)
      if (node < 0) fail('pose-prop-clear', clip.name, `no ${C.node} node`)
      else if (S) {
        const groups = { head: /^(Head|Neck)/, torso: /^(Spine|Hips)/, legs: /(UpLeg|Leg|Foot|Toe)/ }, vg = { head: [], torso: [], legs: [] }
        for (let v = 0; v < S.pos.length / 3; v++) {
          let b = 0; for (let k = 1; k < 4; k++) if (S.wt[v * 4 + k] > S.wt[v * 4 + b]) b = k
          const name = bone(model.json.nodes[S.joints[S.jn[v * 4 + b]]].name)
          for (const [g, re] of Object.entries(groups)) if (re.test(name)) vg[g].push(v)
        }
        const grid = []
        for (let i = 0; i <= 8; i++) for (let k = 0; k <= 6; k++) { const u = i / 4 - 1, edge = C.width - (C.width - (C.horn ?? C.width)) * u * u; grid.push([C.along + C.half * u, edge * (k / 3 - 1)]) }
        const NEAR = 0.25 // body vertices further than this from the head box are not measured (a clearance past it reads as 25 cm)
        const [t0, t1] = C.window ?? [0, clip.seconds], worst = {}
        for (const t of frameTimes(clip.seconds).filter((x) => x >= t0 - 1e-6 && x <= t1 + 1e-6)) {
          const w = pose(model, clip, t), o = pos(w[node]), a = unit(dir(w[node], [0, 1, 0])), z = unit(dir(w[node], [0, 0, 1]))
          const pts = grid.map(([u, v]) => o.map((x, i) => x + a[i] * u + z[i] * v))
          const keep = (g, d) => { if (!worst[g] || d < worst[g].d) worst[g] = { d, t } }
          keep('ground', Math.min(...pts.map((p) => p[1])))
          const lo = [0, 1, 2].map((c) => Math.min(...pts.map((p) => p[c])) - NEAR), hi = [0, 1, 2].map((c) => Math.max(...pts.map((p) => p[c])) + NEAR)
          for (const g of ['head', 'torso', 'legs']) {
            const body = skinned(S, w, vg[g]).filter((b) => b.every((x, c) => x >= lo[c] && x <= hi[c]))
            let d = NEAR; for (const p of pts) for (const b of body) { const e = vlen(vsub(p, b)); if (e < d) d = e }
            keep(g, d)
          }
        }
        const what = { head: 'his head and neck', torso: 'his torso', legs: 'his legs', ground: 'the floor' }
        for (const g of ['head', 'torso', 'legs', 'ground']) if (worst[g] && C.min[g] !== undefined && worst[g].d < C.min[g])
          fail('pose-prop-clear', clip.name, `the ${C.node} head comes ${(worst[g].d * 100).toFixed(1)} cm from ${what[g]} (t ${f2(worst[g].t)} s), want >= ${C.min[g] * 100} cm`)
      }
    }
    // the claw stays open (handOpen): every finger joint in [min, max] deg, the tips out of the palm
    if (r.handOpen) {
      const H = r.handOpen, rest = fingerShape(model, pose(model, null, 0), H.side)
      if (!rest || rest.some((x) => !x)) fail('pose-hand-open', clip.name, `no ${H.side}Hand finger joints in the skin`)
      else {
        const [t0, t1] = H.window ?? [0, clip.seconds], why = []
        let bend = { a: null }, tip = { f: Infinity }
        for (const t of frameTimes(clip.seconds).filter((x) => x >= t0 - 1e-6 && x <= t1 + 1e-6)) {
          const fs2 = fingerShape(model, pose(model, clip, t), H.side)
          fs2.forEach((f, i) => {
            f.flex.forEach((a, k) => { const off = a < H.min ? H.min - a : a > H.max ? a - H.max : 0; if (off > 0 && (bend.a === null || off > bend.off)) bend = { a, off, f: f.name, k: k + 1, t } })
            const q = f.reach / rest[i].reach; if (q < tip.f) tip = { f: q, name: f.name, t }
          })
        }
        if (bend.a !== null) why.push(`${H.side} ${bend.f} joint ${bend.k} bends ${bend.a.toFixed(0)} deg (t ${f2(bend.t)} s), want ${H.min}-${H.max}`)
        if (tip.f < H.tipFrac) why.push(`${H.side} ${tip.name} tip ${f2(tip.f)} of its rest reach from the palm (t ${f2(tip.t)} s), want >= ${H.tipFrac}: a fist`)
        for (const w of why) fail('pose-hand-open', clip.name, w)
      }
    }
    // a held loop joins itself (loopSeam): last frame = first, no stall at the join
    if (r.loopSeam) {
      const S = r.loopSeam, T = clip.seconds, why = []
      let worst = { a: 0 }
      for (const ch of clip.channels) if (ch.path === 'rotation') { const a = sampleChannel(ch, 0), b = sampleChannel(ch, T), d = Math.abs(a.reduce((s2, x, i) => s2 + x * b[i], 0)); const ang = deg(2 * Math.acos(Math.min(1, d))); if (ang > worst.a) worst = { a: ang, name: bone(model.nodes[ch.node].name) } }
      if (worst.a > S.deg) why.push(`last frame ${worst.a.toFixed(1)} deg off the first at ${worst.name}, want <= ${S.deg}`)
      const J = ['Hips', 'LeftFoot', 'RightFoot'].map((b) => model.byBone[b]), at = (t) => pose(model, clip, t), d = (a, b, j) => Math.hypot(...pos(a[j]).map((x, i) => x - pos(b[j])[i]))
      const w0 = at(0), wT = at(T), dt = 1 / FPS, w1 = at(dt), wp = at(T - dt)
      const root = d(w0, wT, J[0]); if (root > S.root) why.push(`the Hips end ${f2(root * 100)} cm from where they start, want <= ${S.root * 100}`)
      let stall = { v: 0 }
      for (const j of J) { const a = d(w0, w1, j), b = d(wp, wT, j), v = Math.max(a, b); if (v > S.stall && Math.min(a, b) < 0.25 * v && v > stall.v) stall = { v, name: bone(model.nodes[j].name), a, b } }
      if (stall.v > 0) why.push(`the loop stalls at the join: ${stall.name} moves ${f2(stall.b * 100)} cm in the last frame but ${f2(stall.a * 100)} cm in the first (a held or duplicated frame): want the two frames either side of the join to move alike`)
      for (const w of why) fail('pose-loop-seam', clip.name, w)
    }
    // the planted foot holds the ground at the drag speed (footSlide)
    if (r.footSlide) {
      const v = dragSpeed(), T = clip.seconds, n = Math.max(2, Math.round(T * 60))
      for (const [i, side] of ['left', 'right'].entries()) {
        const j = model.byBone[i ? 'RightFoot' : 'LeftFoot'], pts = []
        for (let k = 0; k < 2 * n; k++) { const t = (k * T) / n, p = pos(pose(model, clip, t % T)[j]); pts.push([p[0], p[1], p[2] - v * t, t]) }
        const low = Math.min(...pts.map((p) => p[1]))
        let start = null, worst = { d: 0 }
        for (const p of pts) {
          if (p[1] > low + 0.02) { start = null; continue }
          if (!start) start = p
          const dd = Math.hypot(p[0] - start[0], p[2] - start[2]); if (dd > worst.d) worst = { d: dd, t: p[3] % T }
        }
        if (worst.d > r.footSlide.max) fail('pose-foot-slide', clip.name, `${side} foot slides ${f2(worst.d * 100)} cm while planted at ${v} m/s (by t ${f2(worst.t)} s), want <= ${r.footSlide.max * 100} cm (stride not matched to DRAG_SPEED)`)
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
  if (rules.shoulders) for (const f of checkShoulders(model, rules.shoulders, rules.idle)) fail('pose-shoulders', f.clip, f.msg)
  if (rules.keyStep) for (const f of checkKeyStep(model, rules.keyStep)) fail('pose-key-step', f.clip, f.msg)
  if (kind === 'full') for (const name of Object.keys(rules.clips)) if (!model.clips.some((c) => c.name === name)) fail('pose-clip-missing', name, `no ${name} clip`)
  if (kind === 'game' && rules.clips.attack && !model.clips.some((c) => c.name === 'attack')) fail('pose-clip-missing', 'attack', 'no attack clip in the game LOD')
  return fails
}

/** The keyStep rule: per clip, the joint whose rotation turns most between two consecutive keys, when over the limit. */
export function checkKeyStep(model, { maxDeg, except = {} }) {
  const out = []
  for (const clip of model.clips) {
    const ex = except[clip.name] ?? {}, lim = ex.maxDeg ?? maxDeg, skip = new Set(ex.skip ?? [])
    let worst = null
    for (const ch of clip.channels) {
      if (!ch.quat || skip.has(bone(model.nodes[ch.node].name))) continue
      const at = (i) => { const o = ch.interp === 'CUBICSPLINE' ? (i * 3 + 1) * 4 : i * 4; return normQ(Array.from(ch.values.subarray(o, o + 4))) }
      for (let i = 1; i < ch.times.length; i++) {
        const a = at(i - 1), b = at(i), d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])
        const step = deg(2 * Math.acos(Math.min(1, d)))
        if (step > lim && (!worst || step > worst.step)) worst = { step, name: bone(model.nodes[ch.node].name), t0: ch.times[i - 1], t1: ch.times[i] }
      }
    }
    if (worst) out.push({ clip: clip.name, msg: `${worst.name} turns ${worst.step.toFixed(0)} deg between keys ${worst.t0.toFixed(3)} and ${worst.t1.toFixed(3)} s, want <= ${lim}` })
  }
  return out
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
