// Tests for scripts/art-prop.mjs (held-prop check; Of Fire and Fang owner feedback 2026-12-18: the hero held his axe
// upside down). Builds tiny skinned GLBs in a temp folder: a rig (Hips -> RightHand -> RightHandIndex1 -> Index2) with
// a hand axe weighted only to the hand, and checks that the right grip passes and each wrong one fails with its number.
// Run: node scripts/tests/test_art_prop.mjs   (plain Node, nothing committed)
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import { PROPS, checkProps, measureProp } from '../art-prop.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let fails = 0
const check = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got: ${got})`}`); if (!ok) fails++ }

const HAND = [-0.3, 1.0, 0] // RightHand's rest position (Hips at 0,1,0; hand 0.3 m to its right, -X)
const qx = (deg) => { const h = (deg * Math.PI) / 360; return [Math.sin(h), 0, 0, Math.cos(h)] }
/** The axe in the hand's frame (metres): a haft along `dir` (+1 = up) from `knob` below the fist, the head at the far
 *  end with its blade toward `edge` (+1 = forward, +Z). Fist = the finger joints at z 0.04. */
function axe({ dir = 1, edge = 1, knob = 0.05 } = {}) {
  const y0 = -knob * dir, y1 = (0.55 - knob) * dir, z = 0.04, v = [], tri = []
  const quad = (a, b, c, d) => { const i = v.length; v.push(a, b, c, d); tri.push(i, i + 1, i + 2, i, i + 2, i + 3) }
  quad([-0.015, y0, z], [0.015, y0, z], [0.015, y1, z], [-0.015, y1, z]) // haft
  const yh = y1 - 0.12 * dir // the head: a plate from the haft toward the edge
  quad([0, yh, z], [0, y1, z], [0, y1 + 0.02 * dir, z + 0.14 * edge], [0, yh - 0.02 * dir, z + 0.14 * edge])
  return { v, tri }
}
/** A rig GLB: hand axe weighted to RightHand, a body triangle on Hips. Clips: idle/walk/run/hit still; attack swings the
 *  hand about X from 80 deg back to 100 deg forward (the head goes over and down in front). */
function rigGlb(prop) {
  const parts = [], bufferViews = [], accessors = []
  let at = 0
  const acc = (arr, type, ct = 5126, extra = {}) => {
    const size = ct === 5126 ? 4 : ct === 5123 ? 2 : 1, b = Buffer.alloc(arr.length * size)
    arr.forEach((x, i) => (ct === 5126 ? b.writeFloatLE(x, i * size) : ct === 5123 ? b.writeUInt16LE(x, i * size) : b.writeUInt8(x, i)))
    const pad = Buffer.alloc((4 - (b.length % 4)) % 4)
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); parts.push(b, pad); at += b.length + pad.length
    const k = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
    accessors.push({ bufferView: bufferViews.length - 1, componentType: ct, type, count: arr.length / k, ...extra }); return accessors.length - 1
  }
  const body = [[0, 1.2, 0], [0.1, 1.2, 0], [0, 1.4, 0]]
  const verts = [...body, ...prop.v.map((p) => p.map((x, i) => x + HAND[i]))]
  const idx = [0, 1, 2, ...prop.tri.map((i) => i + 3)]
  const joints = verts.flatMap((_, i) => (i < 3 ? [0, 0, 0, 0] : [1, 0, 0, 0])), weights = verts.flatMap(() => [1, 0, 0, 0])
  const pos = verts.flat(), min = [0, 1, 2].map((c) => Math.min(...verts.map((p) => p[c]))), max = [0, 1, 2].map((c) => Math.max(...verts.map((p) => p[c])))
  const ibm = [[0, -1, 0], [0.3, -1, 0], [0.3, -1, -0.04], [0.3, -1, -0.08]].flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1])
  const prim = { attributes: { POSITION: acc(pos, 'VEC3', 5126, { min, max }), JOINTS_0: acc(joints, 'VEC4', 5121), WEIGHTS_0: acc(weights, 'VEC4') }, indices: acc(idx, 'SCALAR', 5123) }
  const still = (name) => ({ name, t: [0, 1], q: [...qx(0), ...qx(0)] })
  const clips = [still('idle'), still('walk'), still('run'), still('hit'), { name: 'attack', t: [0, 0.25, 0.5], q: [...qx(-80), ...qx(10), ...qx(100)] }]
  const animations = clips.map((c) => ({ name: c.name, samplers: [{ input: acc(c.t, 'SCALAR', 5126, { min: [c.t[0]], max: [c.t[c.t.length - 1]] }), output: acc(c.q, 'VEC4'), interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }] }))
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 5] }],
    nodes: [{ name: 'rig', children: [1] }, { name: 'mixamorig:Hips', translation: [0, 1, 0], children: [2] },
      { name: 'mixamorig:RightHand', translation: [-0.3, 0, 0], children: [3] }, { name: 'mixamorig:RightHandIndex1', translation: [0, 0, 0.04], children: [4] },
      { name: 'mixamorig:RightHandIndex2', translation: [0, 0, 0.04] }, { name: 'body', mesh: 0, skin: 0 }],
    meshes: [{ primitives: [prim] }], skins: [{ joints: [1, 2, 3, 4], inverseBindMatrices: acc(ibm, 'MAT4') }],
    animations, accessors, bufferViews, buffers: [{ byteLength: at }],
  }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts), chunk = (type, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, b]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'art-prop-'))
const put = (name, prop, { game = true, full = true } = {}) => {
  const d = path.join(T, name, 'characters'); fs.mkdirSync(path.join(d, 'game'), { recursive: true })
  if (full) fs.writeFileSync(path.join(d, 'fang-hero.glb'), rigGlb(prop))
  if (game) fs.writeFileSync(path.join(d, 'game', 'fang-hero.glb'), rigGlb(prop))
  return path.join(T, name)
}
try {
  check('PROPS has fang-hero: right hand, head up in idle, edge forward, edge leads the attack, fist near the end',
    PROPS['fang-hero']?.hand === 'RightHand' && PROPS['fang-hero'].clips.idle.upMin >= 0.5 && PROPS['fang-hero'].clips.idle.edgeFwd >= 0.5 &&
    PROPS['fang-hero'].clips.attack.strikeLead >= 0.3 && PROPS['fang-hero'].gripMax <= 0.1, JSON.stringify(PROPS['fang-hero']))

  // the right grip: fist 5 cm from the knob, haft up, edge forward; the swing cuts edge first
  const okDir = put('ok', axe())
  const m = measureProp(path.join(okDir, 'characters/fang-hero.glb'))
  check('measures the haft (0.55 m) and the fist 5 cm from its end', Math.abs(m.geometry.length - 0.55) < 0.01 && Math.abs(m.geometry.grip - 0.05) < 0.01, `${m.geometry.length} ${m.geometry.grip}`)
  check('rest pose: head straight above the hand, edge forward', m.clips.idle.upMin > 0.95 && m.clips.idle.edgeFwd > 0.95, JSON.stringify(m.clips.idle))
  check('attack: the edge leads the cut', m.clips.attack.strikeLead > 0.9, m.clips.attack.strikeLead)
  const ok = checkProps(okDir)
  check('the right grip passes (full model and game LOD)', ok.failed === 0 && ok.lines.length === 2 && ok.lines.every((l) => l.startsWith('pass')), ok.lines.join(' | '))

  // the owner's bug: the axe upside down (head under the fist)
  const down = checkProps(put('down', axe({ dir: -1 })))
  check('upside down (head below the hand) fails, naming the clip and the number', down.failed === 2 && down.lines[0].includes('idle: head below the hand (grip->head . up min -1.00'), down.lines[0])
  // the head turned round: the back of the head leads the cut, edge faces back at rest
  const back = checkProps(put('back', axe({ edge: -1 })))
  check('edge facing back fails idle edge-forward and attack lead', back.failed === 2 && back.lines[0].includes('idle: blade edge faces back') && back.lines[0].includes('attack: the cut leads with the back of the head'), back.lines[0])
  // held mid-haft: fist 20 cm up from the end
  const mid = checkProps(put('mid', axe({ knob: 0.2 })))
  check('held mid-haft fails the grip rule', mid.failed === 2 && mid.lines[0].includes('fist 0.20 m up the haft from its end, want <= 0.09'), mid.lines[0])
  // a folder with only the game LOD (arcade-frontend) judges what it has; a folder without the hero judges nothing
  const gameOnly = checkProps(put('game-only', axe(), { full: false }))
  check('game LOD only: one line', gameOnly.lines.length === 1 && gameOnly.lines[0].includes('characters/game/fang-hero.glb'), gameOnly.lines.join(' | '))
  fs.mkdirSync(path.join(T, 'none'))
  check('no hero in the folder: nothing judged', checkProps(path.join(T, 'none')).lines.length === 0)

  // the art gate runs it: art-check.mjs exits 1 on an upside-down axe and prints the line
  let code = 0, out = ''
  try { out = execFileSync('node', [path.join(HERE, '..', 'art-prop.mjs'), path.join(T, 'down')], { encoding: 'utf8' }) } catch (e) { code = e.status; out = e.stdout }
  check('art-prop.mjs CLI exits 1 on the upside-down axe', code === 1 && out.includes('FAIL  held prop'), `${code} ${out}`)
  const gate = fs.readFileSync(path.join(HERE, '..', 'art-check.mjs'), 'utf8')
  check('art-check.mjs gate runs checkProps and fails on it', gate.includes("import('./art-prop.mjs')).checkProps(dir)") && gate.includes('props.failed'))
} finally {
  fs.rmSync(T, { recursive: true, force: true })
}
console.log(fails ? `${fails} failure(s)` : 'all passed')
process.exit(fails ? 1 : 0)
