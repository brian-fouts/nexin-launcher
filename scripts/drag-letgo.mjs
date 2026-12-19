// The let-go numbers for the Menagerie victim tests (feedback 2026-12-19 step 4 review round 2: the dragged body lifted
// or sank while his hands came down; the tests replay the real clips): the vampire's grip (the mean of LeftHand,
// RightHand, LeftHandMiddle1, RightHandMiddle1; model space, m, at the Menagerie height, as fangDragMath handAnchor)
// at 60 fps over hide-drag, hide-drag-hold, hide-release and hide-cover, and the dragged pose's underside (the lower
// convex hull of its side outline, local x, y) with its bounds. Numbers only, never the model. Writes
// matchmaker-frontend/src/pages/menagerieLetGo.json; re-run after either model is re-baked:
//   node scripts/drag-letgo.mjs <fang-vampire.glb> <fang-drag-worker.glb> [height m, default 1.9]
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadModel, pose, readAccessor } from './art-pose.mjs'

const [file, dragFile, h = '1.9'] = process.argv.slice(2)
if (!file || !dragFile) { console.error('usage: node scripts/drag-letgo.mjs <fang-vampire.glb> <fang-drag-worker.glb> [height]'); process.exit(2) }
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const m = loadModel(file)
let lo = Infinity, hi = -Infinity
for (const mesh of m.json.meshes ?? []) for (const p of mesh.primitives) { const a = m.json.accessors[p.attributes.POSITION]; lo = Math.min(lo, a.min[1]); hi = Math.max(hi, a.max[1]) }
const scale = Number(h) / (hi - lo), FPS = 60
const hands = ['LeftHand', 'RightHand', 'LeftHandMiddle1', 'RightHandMiddle1'].map((b) => m.byBone[b] ?? m.byBone[b.replace('Middle1', '')])
const grip = {}
for (const name of ['hide-drag', 'hide-drag-hold', 'hide-release', 'hide-cover']) {
  const clip = m.clips.find((c) => c.name === name)
  if (!clip) { console.error(`no ${name} clip`); process.exit(1) }
  const n = Math.round(clip.seconds * FPS), out = []
  for (let i = 0; i <= n; i++) {
    const w = pose(m, clip, Math.min(clip.seconds, i / FPS)), g = [0, 0, 0]
    for (const j of hands) for (let k = 0; k < 3; k++) g[k] += w[j][12 + k] / hands.length
    out.push(g.map((x) => Math.round(x * scale * 1000) / 1000))
  }
  grip[name] = out
}
// the dragged pose: one static mesh, origin at the grip (menagerieLogic bodyUrl)
const d = loadModel(dragFile), prim = d.json.meshes[0].primitives[0], acc = d.json.accessors[prim.attributes.POSITION]
const pos = readAccessor(d.json, d.bin, prim.attributes.POSITION)
const pts = []
for (let i = 0; i < acc.count; i++) pts.push([pos[i * 3], pos[i * 3 + 1]])
pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
const hull = []
for (const q of pts) {
  while (hull.length >= 2) {
    const [ax, ay] = hull[hull.length - 2], [bx, by] = hull[hull.length - 1]
    if ((bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax) <= 0) hull.pop(); else break
  }
  hull.push(q)
}
const r4 = (x) => Math.round(x * 1e4) / 1e4
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../matchmaker-frontend/src/pages/menagerieLetGo.json')
fs.writeFileSync(out, JSON.stringify({
  about: 'let-go numbers: the vampire grip per clip (model space, m, Menagerie height, 60 fps) and the dragged pose underside (lower convex hull, local x, y); scripts/drag-letgo.mjs',
  vampire: { sha256: sha(file), height: Number(h), scale: r4(scale), fps: FPS }, grip,
  drag: { sha256: sha(dragFile), min: acc.min.map(r4), max: acc.max.map(r4), underside: hull.map(([x, y]) => [r4(x), r4(y)]) },
}) + '\n')
console.log(`wrote ${out}: hull ${hull.length} points, scale ${scale.toFixed(4)}`)
