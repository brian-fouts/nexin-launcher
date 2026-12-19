// The vampire's hide-drag feet for the Menagerie's travelling drag (feedback 2026-12-19 step 3, cto FB12): samples the
// clip's LeftFoot / RightFoot joints (model space, metres at the Menagerie's height for him) at 60 fps into
// matchmaker-frontend/src/pages/menagerieDragFeet.json, which menagerieDragPath.test.ts walks round the path to measure
// the planted foot's slide, with every clip's length (clips: the held-state tests count plays per feed loop). Numbers
// only (two joints' positions, clip seconds), never the model. Re-run after the drag clip is re-baked
// (step 5), with the model the Menagerie serves:
//   node scripts/drag-feet.mjs <fang-vampire.glb> [height m, default 1.9]
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadModel, pose } from './art-pose.mjs'

const [file, h = '1.9'] = process.argv.slice(2)
if (!file) { console.error('usage: node scripts/drag-feet.mjs <fang-vampire.glb> [height]'); process.exit(2) }
const m = loadModel(file), clip = m.clips.find((c) => c.name === 'hide-drag')
if (!clip) { console.error('no hide-drag clip'); process.exit(1) }
// the Menagerie scales the model to its height (CharacterActor: the skinned mesh's box): the mesh's POSITION bounds
let lo = Infinity, hi = -Infinity
for (const mesh of m.json.meshes ?? []) for (const p of mesh.primitives) { const a = m.json.accessors[p.attributes.POSITION]; lo = Math.min(lo, a.min[1]); hi = Math.max(hi, a.max[1]) }
const scale = Number(h) / (hi - lo), FPS = 60, n = Math.round(clip.seconds * FPS)
const r3 = (v) => v.map((x) => Math.round(x * scale * 1000) / 1000)
const left = [], right = []
for (let i = 0; i < n; i++) {
  const w = pose(m, clip, (clip.seconds * i) / n)
  left.push(r3(w[m.byBone.LeftFoot].slice(12, 15))); right.push(r3(w[m.byBone.RightFoot].slice(12, 15)))
}
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../matchmaker-frontend/src/pages/menagerieDragFeet.json')
fs.writeFileSync(out, JSON.stringify({ about: 'hide-drag feet (LeftFoot, RightFoot; model space, m, the model faces +z) at the Menagerie height; scripts/drag-feet.mjs', sha256, seconds: clip.seconds, clips: Object.fromEntries(m.clips.map((c) => [c.name, Math.round(c.seconds * 1e4) / 1e4])), height: Number(h), scale: Math.round(scale * 1e4) / 1e4, fps: FPS, left, right }) + '\n')
console.log(`wrote ${out}: ${n} frames, scale ${scale.toFixed(4)}`)
