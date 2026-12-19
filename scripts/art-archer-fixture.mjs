// The archer's skeleton and "Shooting Arrow" clip for the Menagerie's archer pose tests (menagerieArcherPose.test.ts):
// the bones the pose layer moves, their rest transforms, their local rotations sampled at 30 fps and the bow's axis in
// its bone's frame. Reads a built archer.glb (art pipeline output, e.g. /art/characters/archer.glb).
//   node scripts/art-archer-fixture.mjs <archer.glb> > matchmaker-frontend/src/pages/archerShoot.fixture.json
import { loadModel, pose, bone, readAccessor, sampleChannel } from './art-pose.mjs'

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'LeftHandMiddle1', 'Left_arch1', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandIndex1']
const m = loadModel(process.argv[2])
const r4 = (a) => a.map((x) => Math.round(x * 1e4) / 1e4)
// each bone: its outermost node of that name (the one the clips animate); duplicates below it carry no transform
const outer = (b) => { let i = m.byBone[b]; while (m.parent[i] >= 0 && bone(m.nodes[m.parent[i]].name) === b) i = m.parent[i]; return i }
const idx = Object.fromEntries(BONES.map((b) => [b, outer(b)]))
const parentBone = (b) => { let i = m.parent[idx[b]]; while (i >= 0 && !BONES.includes(bone(m.nodes[i].name))) { if (m.nodes[i].translation || m.nodes[i].rotation || m.nodes[i].scale) throw new Error('transform between ' + b); i = m.parent[i] } return i < 0 ? null : bone(m.nodes[i].name) }
const rest = Object.fromEntries(BONES.map((b) => { const n = m.nodes[idx[b]]; return [b, { parent: parentBone(b), t: r4(n.translation ?? [0, 0, 0]), r: r4(n.rotation ?? [0, 0, 0, 1]) }] }))
// every mesh's bind-pose height: the Menagerie scales the model to 1.8 m by its box
let lo = Infinity, hi = -Infinity, bow = null
m.nodes.forEach((n) => {
  if (n.mesh === undefined) return
  const sk = m.json.skins[n.skin]
  for (const p of m.json.meshes[n.mesh].primitives) {
    const P = readAccessor(m.json, m.bin, p.attributes.POSITION)
    for (let k = 1; k < P.length; k += 3) { lo = Math.min(lo, P[k]); hi = Math.max(hi, P[k]) }
    const J = readAccessor(m.json, m.bin, p.attributes.JOINTS_0), W = readAccessor(m.json, m.bin, p.attributes.WEIGHTS_0)
    if (sk.joints.some((j, i) => bone(m.nodes[j].name) === 'Left_arch1' && [...J].some((x, k) => x === i && W[k] > 0.5))) bow = { P, sk }
  }
})
// the bow's axis (end to end) and middle in Left_arch1's frame: bind positions through its inverse bind matrix
const ji = bow.sk.joints.findIndex((j) => bone(m.nodes[j].name) === 'Left_arch1')
const IB = readAccessor(m.json, m.bin, bow.sk.inverseBindMatrices).slice(ji * 16, ji * 16 + 16)
const loc = []
for (let k = 0; k < bow.P.length; k += 3) { const v = [bow.P[k], bow.P[k + 1], bow.P[k + 2]]; loc.push([0, 1, 2].map((r) => IB[r] * v[0] + IB[4 + r] * v[1] + IB[8 + r] * v[2] + IB[12 + r])) }
const c = loc.reduce((s, v) => s.map((x, i) => x + v[i] / loc.length), [0, 0, 0])
const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
let e1 = loc[0]; for (const v of loc) if (d(v, c) > d(e1, c)) e1 = v
let e2 = e1; for (const v of loc) if (d(v, e1) > d(e2, e1)) e2 = v
const L = d(e1, e2), axis = e1.map((x, i) => (x - e2[i]) / L)
const sample = (name, times) => {
  const clip = m.clips.find((k) => k.name === name)
  const tracks = {}
  for (const b of BONES) {
    const ch = clip.channels.filter((x) => x.node === idx[b])
    const rc = ch.find((x) => x.path === 'rotation'), tc = ch.find((x) => x.path === 'translation')
    if (rc) tracks[b] = { r: times.map((t) => r4(sampleChannel(rc, t))) }
    if (tc && b === 'Hips') tracks[b].t = times.map((t) => r4(sampleChannel(tc, t)))
  }
  return tracks
}
const times = Array.from({ length: 151 }, (_, i) => Math.round(i * 1e4 / 30) / 1e4)
void pose
console.log(JSON.stringify({ source: 'archer.glb (Mixamo Erika, "Shooting Arrow")', scale: 1.8 / (hi - lo), bones: rest,
  bow: { axis: r4(axis), middle: r4(c), length: Math.round(L * 10) / 10 }, shoot: { times, tracks: sample('shoot', times) }, idle: sample('idle', [0]) }))
