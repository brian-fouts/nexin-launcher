// Cross-check of scripts/art-skin.mjs against three.js itself (art brief F10: "compare 50 vertices with a three.js
// SkinnedMesh skinning of the same frame, every one within 2 mm, else the gate is broken and the run fails").
// three.js is not a dependency of the scripts: pass the folder that holds node_modules/three (a frontend has it).
//   node scripts/art-skin-xcheck.mjs --three <dir with node_modules/three> <glb> <clip>@<seconds>[,<clip>@<seconds>...]
// Loads the GLB with three's GLTFLoader (images dropped: Node has no image decoder; skinning does not read them), plays
// the clip with an AnimationMixer at that time, skins 50 spread vertices with SkinnedMesh.getVertexPosition and compares
// them with skinAt(). Exit 1 if any vertex is more than 2 mm off.
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { parseGlb } from './art-check.mjs'
import { loadModel } from './art-pose.mjs'
import { loadSkin, skinAt } from './art-skin.mjs'

export const XCHECK_MM = 2
export const XCHECK_VERTS = 50

/** The GLB without images, textures or texture references (so three's GLTFLoader parses it in Node). */
export function glbWithoutImages(buf) {
  const { json, bin } = parseGlb(buf)
  delete json.images; delete json.textures; delete json.samplers
  for (const m of json.materials ?? []) {
    if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture }
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions
  }
  delete json.extensionsUsed; delete json.extensionsRequired
  let js = Buffer.from(JSON.stringify(json)); const pad = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(pad, 0x20)])
  const bpad = (4 - (bin.length % 4)) % 4, b = Buffer.concat([bin, Buffer.alloc(bpad)])
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + b.length, 8)
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4)
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(b.length, 0); c1.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([head, c0, js, c1, b])
}

export async function xcheck(threeDir, file, samples) {
  const req = (p) => import(pathToFileURL(path.join(threeDir, 'node_modules/three', p)).href)
  const THREE = await req('build/three.module.js'), { GLTFLoader } = await req('examples/jsm/loaders/GLTFLoader.js')
  const buf = glbWithoutImages(fs.readFileSync(file)), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(ab, '', ok, no))
  let mesh = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o })
  if (!mesh) throw new Error('no SkinnedMesh in the file')
  const model = loadModel(file), skin = loadSkin(file, model), n = skin.prims[0].pos.length / 3
  const pick = Array.from({ length: XCHECK_VERTS }, (_, i) => Math.floor(((i + 0.5) * n) / XCHECK_VERTS))
  const mixer = new THREE.AnimationMixer(gltf.scene), rows = []
  for (const [name, sec] of samples) {
    const clip = gltf.animations.find((a) => a.name === name), mine = model.clips.find((c) => c.name === name)
    if (!clip || !mine) throw new Error(`no ${name} clip`)
    mixer.stopAllAction(); const act = mixer.clipAction(clip); act.reset().play(); mixer.setTime(sec)
    gltf.scene.updateMatrixWorld(true)
    const ours = skinAt(model, skin, mine, sec, { only: [pick] })[0], v = new THREE.Vector3()
    let worst = 0
    pick.forEach((vi, q) => {
      mesh.getVertexPosition(vi, v); v.applyMatrix4(mesh.matrixWorld)
      worst = Math.max(worst, Math.hypot(v.x - ours[q * 3], v.y - ours[q * 3 + 1], v.z - ours[q * 3 + 2]))
    })
    rows.push({ clip: name, t: sec, worstMm: worst * 1000 })
  }
  return rows
}

export async function main(argv) {
  const i = argv.indexOf('--three'); if (i < 0) { console.error('usage: node scripts/art-skin-xcheck.mjs --three <dir> <glb> <clip>@<s>[,...]'); return 2 }
  const threeDir = argv[i + 1], rest = argv.filter((_, k) => k !== i && k !== i + 1), [file, spec] = rest
  if (!file || !spec) { console.error('usage: node scripts/art-skin-xcheck.mjs --three <dir> <glb> <clip>@<s>[,...]'); return 2 }
  const samples = spec.split(',').map((s) => { const [c, t] = s.split('@'); return [c, +t] })
  const rows = await xcheck(threeDir, file, samples); let bad = 0
  for (const r of rows) { const ok = r.worstMm <= XCHECK_MM; if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${r.clip} @ ${r.t.toFixed(3)} s: worst of ${XCHECK_VERTS} vertices ${r.worstMm.toFixed(3)} mm (want <= ${XCHECK_MM})`) }
  console.log(`skin cross-check vs three.js: ${bad ? `${bad} frame(s) off: the gates' skinning is broken` : 'pass'}`)
  return bad ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main(process.argv.slice(2)).then((c) => { process.exitCode = c }, (e) => { console.error(e); process.exitCode = 1 })
