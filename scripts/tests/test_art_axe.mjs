// Tests for the soldier's axe rules in scripts/art-pose.mjs (Of Fire and Fang feedback 2026-12-19 13bef1b6, brief 12.4:
// "Fang soldier gets a real battle axe"): propGrip (the haft through both closed fists) and propClear (the axe head clear
// of his head, torso, legs and the floor). Builds a tiny skinned GLB in metres: Hips -> Spine -> Head, the hands on the
// Spine with four 3-joint fingers each (straight up: the fist centre 11 cm up the hand), the feet on the Hips, prop_axe in
// the right fist with its +Y (the haft) along +X through the left fist; one skinned point on the Head, the Spine and each
// foot. Cases: port arms in front (passes); the v51 grip, the haft up from the right fist (left fist 50 cm off: fails);
// the head 14 cm from his head (fails, want >= 15 cm); the head on the floor (fails). keyStep (AD 2026-12-20): a forearm
// keyed 20 deg a key passes, one that snaps 178 deg between two keys (the chop's flip at 0.567 s) fails, and the rule
// holds every soldier clip at 30 deg.
// Run: node scripts/tests/test_art_axe.mjs   (plain Node, nothing committed)
import fs from 'fs'
import os from 'os'
import path from 'path'
import { checkKeyStep, checkPose, loadModel, POSE } from '../art-pose.mjs'

let fails = 0
const check = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got: ${got})`}`); if (!ok) fails++ }
const qz = (deg) => { const h = (deg * Math.PI) / 360; return [0, 0, Math.sin(h), Math.cos(h)] }
const qy = (deg) => { const h = (deg * Math.PI) / 360; return [0, -Math.sin(h), 0, Math.cos(h)] } // the axe lies on +X at 0, foremost (+Z) at 90
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky']

/** hands: { left: [x, y, z], right: [x, y, z] } offsets from the Spine (m); haftUp: the v51 grip. */
function axeGlb({ left = [0.25, 0.1, 0.3], right = [-0.25, 0.1, 0.3], haftUp = false, twist = null, handYaw = false } = {}) {
  const nodes = [], parts = [], bufferViews = [], accessors = []
  let at = 0
  const add = (name, translation, parent, extra = {}) => { nodes.push({ name, translation, ...extra }); const i = nodes.length - 1; if (parent !== undefined) (nodes[parent].children ??= []).push(i); return i }
  const rig = add('rig', [0, 0, 0]), hips = add('mixamorig:Hips', [0, 1, 0], rig), spine = add('mixamorig:Spine', [0, 0.3, 0], hips)
  const head = add('mixamorig:Head', [0, 0.35, 0], spine)
  const lf = add('mixamorig:LeftFoot', [0.1, -0.9, 0], hips), rf = add('mixamorig:RightFoot', [-0.1, -0.9, 0], hips)
  const hand = { Left: add('mixamorig:LeftHand', left, spine), Right: add('mixamorig:RightHand', right, spine) }
  for (const s of ['Left', 'Right']) for (const f of FINGERS) { let p = hand[s]; for (const k of [1, 2, 3]) p = add(`mixamorig:${s}Hand${f}${k}`, [0, k === 1 ? 0.08 : 0.03, 0], p) }
  add('prop_axe', [0, 0.11, 0], hand.Right, { rotation: haftUp ? [0, 0, 0, 1] : qz(-90) })
  const joints = nodes.map((_, i) => i).filter((i) => i !== rig)
  // world bind positions (no rotations above the axe): the inverse binds are translations
  const world = []; const walk = (i, p) => { world[i] = p.map((x, c) => x + nodes[i].translation[c]); for (const k of nodes[i].children ?? []) walk(k, world[i]) }; walk(rig, [0, 0, 0])
  const acc = (arr, type, ct = 5126) => {
    const size = ct === 5126 ? 4 : 1, b = Buffer.alloc(arr.length * size)
    arr.forEach((x, i) => (ct === 5126 ? b.writeFloatLE(x, i * size) : b.writeUInt8(x, i)))
    const pad = Buffer.alloc((4 - (b.length % 4)) % 4)
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); parts.push(b, pad); at += b.length + pad.length
    const k = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    accessors.push({ bufferView: bufferViews.length - 1, componentType: ct, type, count: arr.length / k, ...(type === 'SCALAR' ? { min: [arr[0]], max: [arr[arr.length - 1]] } : {}) })
    return accessors.length - 1
  }
  const pts = [head, spine, lf, rf], slot = (n) => joints.indexOf(n)
  const pos = pts.flatMap((n) => world[n]), min = [0, 1, 2].map((c) => Math.min(...pts.map((n) => world[n][c]))), max = [0, 1, 2].map((c) => Math.max(...pts.map((n) => world[n][c])))
  const prim = { attributes: { POSITION: acc(pos, 'VEC3'), JOINTS_0: acc(pts.flatMap((n) => [slot(n), 0, 0, 0]), 'VEC4', 5121), WEIGHTS_0: acc(pts.flatMap(() => [1, 0, 0, 0]), 'VEC4') }, mode: 0 }
  accessors[prim.attributes.POSITION].min = min; accessors[prim.attributes.POSITION].max = max
  const ibm = joints.flatMap((n) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -world[n][0], -world[n][1], -world[n][2], 1])
  const t = acc([0, 2], 'SCALAR'), still = acc([0, 1, 0, 0, 1, 0], 'VEC3')
  const animations = [{ name: 'idle_axe', samplers: [{ input: t, output: still, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: hips, path: 'translation' } }] }]
  // twist: the right hand's roll per key (deg, 30 keys/s), a clip attack_axe
  if (twist) {
    const tt = acc(twist.map((_, i) => i / 30), 'SCALAR'), q = acc(twist.flatMap((d) => (handYaw ? qy(d) : qz(d))), 'VEC4') // handYaw: the level axe sweeps round to the front
    animations.push({ name: 'attack_axe', samplers: [{ input: tt, output: q, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: hand.Right, path: 'rotation' } }] })
  }
  nodes.push({ name: 'body', mesh: 0, skin: 0 })
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [rig, nodes.length - 1] }], nodes, meshes: [{ primitives: [prim] }],
    skins: [{ joints, inverseBindMatrices: acc(ibm, 'MAT4') }], animations, accessors, bufferViews, buffers: [{ byteLength: at }] }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts), chunk = (type, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, b]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'art-axe-'))
const run = (name, opts) => {
  const f = path.join(dir, `${name}.glb`); fs.writeFileSync(f, axeGlb(opts))
  const rules = { floor: -1, idle: 'idle_axe', clips: { idle_axe: POSE['fang-soldier'].clips.idle_axe } }
  return checkPose(loadModel(f), rules).map((x) => `${x.rule}: ${x.msg}`)
}
try {
  const R = POSE['fang-soldier'].clips
  check('rules: the four axe clips have propGrip (2 cm, both fists) and propClear; the carry 15 cm from his head, the chop 5 cm; contact 1.2-1.6 s',
    ['idle_axe', 'walk_axe', 'run_axe', 'attack_axe'].every((c) => R[c].propGrip.max === 0.02 && R[c].propGrip.fists.join() === 'Right,Left' && R[c].propClear.min.torso === 0.02 && R[c].propClear.min.ground === 0.02)
      && R.idle_axe.propClear.min.head === 0.15 && R.run_axe.propClear.min.head === 0.15 && R.attack_axe.propClear.min.head === 0.05 && R.attack_axe.propTravel.contact.join() === '1.2,1.6'
      && R.attack_axe.propTravel.still.seconds === 0.3 && R.attack_axe.propTravel.still.min === 0.15)
  let f = run('pass')
  check('port arms in front of the body passes', f.length === 0, f.join(' | '))
  f = run('one-hand', { haftUp: true })
  check('the v51 grip (haft up from the right fist) fails on the left fist', f.length === 1 && /pose-prop-grip: left fist centre 50\.0 cm off the prop_axe haft/.test(f[0]), f.join(' | '))
  f = run('head', { left: [-0.455, 0.1, 0], right: [-0.955, 0.1, 0] })
  check('the axe head 14 cm from his head fails', f.length === 1 && /pose-prop-clear: the prop_axe head comes 14\.0 cm from his head and neck/.test(f[0]), f.join(' | '))
  f = run('floor', { left: [0.25, -1.41, 0.3], right: [-0.25, -1.41, 0.3] })
  check('the axe head on the floor fails', f.some((x) => /pose-prop-clear: the prop_axe head comes -?0\.0 cm from the floor/.test(x)), f.join(' | '))
  const KS = POSE['fang-soldier'].keyStep
  check('rules: keyStep holds every soldier clip at 30 deg a key (the axe clips get no exception)', KS.maxDeg === 30 && !['idle_axe', 'walk_axe', 'run_axe', 'attack_axe'].some((c) => KS.except[c]))
  const ks = (name, twist) => { const f = path.join(dir, `${name}.glb`); fs.writeFileSync(f, axeGlb({ twist })); return checkKeyStep(loadModel(f), KS) }
  f = ks('smooth', [0, 20, 40, 60, 80, 100])
  check('a hand turning 20 deg a key passes keyStep', f.length === 0, JSON.stringify(f))
  f = ks('snap', [0, 10, 20, 198, 208])
  check('a hand snapping 178 deg between two keys fails keyStep', f.length === 1 && /RightHand turns 178 deg between keys 0\.067 and 0\.100 s, want <= 30/.test(f[0].msg), JSON.stringify(f))
  // the chop's wind-up (art-director 2026-12-20: "a statue" for 0.6 s, the head moved 3 cm in 0.3 s): the axe swings on its
  // hand's roll, the head 1 m out; a hang of 0.15 s is fine, 0.5 s is not
  const T = POSE['fang-soldier'].clips.attack_axe.propTravel
  const still = (name, twist) => {
    const f = path.join(dir, `${name}.glb`); fs.writeFileSync(f, axeGlb({ twist, handYaw: true }))
    return checkPose(loadModel(f), { floor: -1, idle: 'idle_axe', clips: { attack_axe: { propTravel: { ...T, minTravel: 0, reach: [-9, 9], contact: [0, 9] } } } }).map((x) => x.msg)
  }
  const wind = [0, -8, -16, -24, -32, -40, -48, -56, -64, -72], drive = [-50, -25, 0, 30, 60, 90]
  f = still('hang', [...wind, ...Array(4).fill(-72), ...drive])
  check('a wind-up that hangs 0.15 s passes', f.length === 0, f.join(' | '))
  f = still('statue', [...wind, ...Array(15).fill(-72), ...drive])
  check('a wind-up that stands still for 0.5 s fails', f.length === 1 && /stands still before the blow: 0\.0 cm from t 0\.3\d to 0\.6\d s, want >= 15 cm in any 0\.3 s/.test(f[0]), f.join(' | '))
} finally { fs.rmSync(dir, { recursive: true, force: true }) }
console.log(fails ? `${fails} failing` : 'all passed')
process.exit(fails ? 1 : 0)
