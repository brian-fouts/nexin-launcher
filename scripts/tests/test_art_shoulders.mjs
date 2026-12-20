// Tests for the shoulders rule in scripts/art-pose.mjs (Of Fire and Fang owner 2026-12-19, live Menagerie: "soldier axe
// swing is terrible. the shoulder still collapses"). Builds a tiny skinned torso GLB: Hips -> Spine2 -> Neck and, per
// side, Shoulder (clavicle) -> Arm -> ForeArm, with a shoulder cap weighted half clavicle, half upper arm (as the soldier's
// skin was before its deltoid helpers) and an upper-arm ring on the arm. Widths are measured against the standing rest (the
// idle clip's first frame). Raising the arm overhead on the upper-arm joint alone folds the cap (fails); raising it 80 deg
// with the clavicle turning along keeps the shoulder (passes); a hunched clavicle fails on the height drop.
// Run: node scripts/tests/test_art_shoulders.mjs   (plain Node, nothing committed)
import fs from 'fs'
import os from 'os'
import path from 'path'
import { checkShoulders, loadModel, POSE } from '../art-pose.mjs'

let fails = 0
const check = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got: ${got})`}`); if (!ok) fails++ }
const qz = (deg) => { const h = (deg * Math.PI) / 360; return [0, 0, Math.sin(h), Math.cos(h)] }

// world rest positions (T-pose; X = the character's left)
const J = { Hips: [0, 1, 0], Spine2: [0, 1.35, 0], Neck: [0, 1.55, 0], LeftShoulder: [0.08, 1.5, 0], LeftArm: [0.3, 1.47, 0], LeftForeArm: [0.58, 1.47, 0],
  RightShoulder: [-0.08, 1.5, 0], RightArm: [-0.3, 1.47, 0], RightForeArm: [-0.58, 1.47, 0] }
const NAMES = Object.keys(J), PARENT = { Spine2: 'Hips', Neck: 'Spine2', LeftShoulder: 'Spine2', LeftArm: 'LeftShoulder', LeftForeArm: 'LeftArm',
  RightShoulder: 'Spine2', RightArm: 'RightShoulder', RightForeArm: 'RightArm' }

/** clips: { name: { bone: [deg at t0, deg at t1] } } rotations about Z (local = world here: rest rotations are identity). */
function torsoGlb(clips) {
  const parts = [], bufferViews = [], accessors = []
  let at = 0
  const acc = (arr, type, ct = 5126, extra = {}) => {
    const size = ct === 5126 ? 4 : 1, b = Buffer.alloc(arr.length * size)
    arr.forEach((x, i) => (ct === 5126 ? b.writeFloatLE(x, i * size) : b.writeUInt8(x, i)))
    const pad = Buffer.alloc((4 - (b.length % 4)) % 4)
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); parts.push(b, pad); at += b.length + pad.length
    const k = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    accessors.push({ bufferView: bufferViews.length - 1, componentType: ct, type, count: arr.length / k, ...extra }); return accessors.length - 1
  }
  const slot = (b) => NAMES.indexOf(b), verts = [], jw = []
  for (const [s, sx] of [['Left', 1], ['Right', -1]]) {
    const [ax, ay] = J[s + 'Arm']
    for (const [dx, dy, dz] of [[0, 0.06, 0], [0.03, 0.05, 0.03], [0.03, 0.05, -0.03], [-0.02, 0.06, 0.02], [-0.02, 0.06, -0.02]]) { // the cap
      verts.push([ax + dx * sx, ay + dy, dz]); jw.push([slot(s + 'Shoulder'), slot(s + 'Arm'), 0.5, 0.5])
    }
    for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; verts.push([ax + 0.09 * sx, ay + 0.05 * Math.cos(a), 0.05 * Math.sin(a)]); jw.push([slot(s + 'Arm'), 0, 1, 0]) } // the ring
  }
  const pos = verts.flat(), min = [0, 1, 2].map((c) => Math.min(...verts.map((p) => p[c]))), max = [0, 1, 2].map((c) => Math.max(...verts.map((p) => p[c])))
  const ibm = NAMES.flatMap((b) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -J[b][0], -J[b][1], -J[b][2], 1])
  const prim = { attributes: { POSITION: acc(pos, 'VEC3', 5126, { min, max }), JOINTS_0: acc(jw.flatMap((w) => [w[0], w[1], 0, 0]), 'VEC4', 5121), WEIGHTS_0: acc(jw.flatMap((w) => [w[2], w[3], 0, 0]), 'VEC4') }, mode: 0 }
  const animations = Object.entries(clips).map(([name, rot]) => {
    const t = acc([0, 1], 'SCALAR', 5126, { min: [0], max: [1] }), samplers = [], channels = []
    for (const [b, [d0, d1]] of Object.entries(rot)) { samplers.push({ input: t, output: acc([...qz(d0), ...qz(d1)], 'VEC4'), interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node: slot(b) + 1, path: 'rotation' } }) }
    if (!samplers.length) { samplers.push({ input: t, output: acc([...qz(0), ...qz(0)], 'VEC4'), interpolation: 'LINEAR' }); channels.push({ sampler: 0, target: { node: 1, path: 'rotation' } }) }
    return { name, samplers, channels }
  })
  const nodes = [{ name: 'rig', children: [1] }, ...NAMES.map((b) => {
    const p = PARENT[b] ? J[PARENT[b]] : [0, 0, 0], kids = NAMES.filter((c) => PARENT[c] === b).map((c) => slot(c) + 1)
    return { name: `mixamorig:${b}`, translation: J[b].map((x, i) => x - p[i]), ...(kids.length ? { children: kids } : {}) }
  }), { name: 'body', mesh: 0, skin: 0 }]
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, nodes.length - 1] }], nodes, meshes: [{ primitives: [prim] }],
    skins: [{ joints: NAMES.map((_, i) => i + 1), inverseBindMatrices: acc(ibm, 'MAT4') }], animations, accessors, bufferViews, buffers: [{ byteLength: at }] }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts), chunk = (type, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, b]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'art-shoulders-'))
const run = (name, clips, rest = 'idle', rule = POSE['fang-soldier'].shoulders) => { const f = path.join(T, `${name}.glb`); fs.writeFileSync(f, torsoGlb(clips)); return checkShoulders(loadModel(f), rule, rest) }
try {
  const r = POSE['fang-soldier']?.shoulders
  check('the soldier is gated on its shoulders', r && r.width >= 0.85 && r.arm > 0 && r.neck > 0 && r.drop > 0, JSON.stringify(r))
  let f = run('still', { idle: {} })
  check('a still pose passes', f.length === 0, JSON.stringify(f))
  // right arm raised 80 deg (-Z raises the right arm), 20 of it on the clavicle: the cap bends but keeps its shape
  f = run('shrug', { idle: {}, attack_axe: { RightShoulder: [0, -20], RightArm: [0, -60] } })
  check('arm raised 80 deg with the clavicle turning along passes', f.length === 0, JSON.stringify(f))
  // right arm overhead on the upper-arm joint alone: the half-and-half cap folds onto the joint
  f = run('fold', { idle: {}, attack_axe: { RightArm: [0, -170] } })
  check('arm overhead on the upper-arm joint alone fails', f.length > 0 && f.every((x) => x.clip === 'attack_axe'), JSON.stringify(f))
  check('...named with the side, the measure and the time', f.some((x) => /^right deltoid flattens to \d+% of its rest width \((across|deep), t 1\.00 s\), want >= 85%$/.test(x.msg)), JSON.stringify(f))
  // the clavicle pulled down 40 deg: the whole shoulder drops
  f = run('hunch', { idle: {}, hit: { LeftShoulder: [0, -40] } })
  check('a dropped shoulder fails on its height', f.some((x) => x.clip === 'hit' && /^left shoulder drops 0\.\d\d m below its rest height/.test(x.msg)), JSON.stringify(f))
  // the reference is the standing idle, not the bind: a character that idles with its arm down is not failed for that
  f = run('rest', { idle: { RightArm: [-60, -60] }, attack_axe: { RightArm: [-60, -60] } })
  check('a pose held from the idle passes (measured against the idle)', f.length === 0, JSON.stringify(f))
  // a clip's excused floors apply to that clip and side only
  const r0 = POSE['fang-soldier'].shoulders, loose = { ...r0, except: { attack_axe: { right: { width: 0, arm: 0, neck: 0 } } } }
  f = run('fold-excused', { idle: {}, attack_axe: { RightArm: [0, -170] }, attack_bow: { RightArm: [0, -170] } }, 'idle', loose)
  check('an excused clip passes at its floor', !f.some((x) => x.clip === 'attack_axe' && /flattens|neck|sinks/.test(x.msg)), JSON.stringify(f))
  check('...and the same fold in another clip still fails', f.some((x) => x.clip === 'attack_bow' && /^right deltoid flattens/.test(x.msg)), JSON.stringify(f))
  const ex = r0.except ?? {}
  // 4 since the 2026-12-20 chop redo (brief 12.8): attack_axe holds the plain rule now, its excuse is gone
  check('the soldier excuses only its 4 measured clips (not attack_axe), none below 78%', Object.keys(ex).length === 4 && !ex.attack_axe &&
    Object.values(ex).every((sides) => Object.values(sides).every((x) => (x.width ?? 1) >= 0.78 && (x.neck ?? 1) >= 0.78)), JSON.stringify(ex))
} finally { fs.rmSync(T, { recursive: true, force: true }) }
console.log(fails ? `${fails} failing` : 'all pass')
process.exit(fails ? 1 : 0)
