// Builds a character's game version from its full GLB (owner: full detail for cutscenes, a light one in play).
// Run in node:22 with @gltf-transform/{core,extensions,functions}@4.2.1, meshoptimizer@0.22.0, sharp@0.33.5:
//   node scripts/art-lod.mjs <full.glb> <game.glb> [triangles=3000] [texture px=256] [max error=0.02]
// Outputs go to the private art stage (characters/game/), never to git.
// Game LOD of a character GLB: same skeleton + clips, simplified mesh, small textures.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, simplify, textureCompress, prune, dedup, join, flatten } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import { joinPrimitives } from '@gltf-transform/functions'
import sharp from 'sharp'
import { cutAnim } from './art-anim.mjs'
const [src, out, target = '3000', tex = '256'] = process.argv.slice(2)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(src)
const tris = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)
const before = tris()
// one draw call per material: identical skins become one, then pieces sharing a material are joined
await doc.transform(dedup(), flatten())
// same attributes, same storage: joints u16, everything else float32, indices u32; then one primitive per material
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    for (const sem of prim.listSemantics()) {
      const a = prim.getAttribute(sem), n = a.getCount(), k = a.getElementSize(), out = sem.startsWith('JOINTS') ? new Uint16Array(n * k) : new Float32Array(n * k), el = []
      for (let i = 0; i < n; i++) { a.getElement(i, el); out.set(el, i * k) }
      a.setArray(out).setNormalized(false)
    }
    const idx = prim.getIndices()
    if (idx) idx.setArray(Uint32Array.from(idx.getArray()))
  }
  const byMat = new Map()
  for (const p of mesh.listPrimitives()) { const m = p.getMaterial(); byMat.set(m, [...(byMat.get(m) ?? []), p]) }
  for (const [, prims] of byMat) {
    if (prims.length < 2) continue
    const joined = joinPrimitives(prims)
    for (const p of prims) { mesh.removePrimitive(p); p.dispose() }
    mesh.addPrimitive(joined)
  }
}
// meshes that share one skeleton and material also become one
await doc.transform(join({ keepNamed: false }), weld())
// one ratio for all primitives, from the triangle budget; lockBorder off so seams can collapse
const ratio = Math.min(1, Number(target) / tris())
// the shared animation cut-down (art-anim.mjs, the same one the full model gets): Hips-only translation, no scale or
// constant tracks, <= 30 keys/s, resampled at tolerance 1e-4
cutAnim(doc)
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: Number(process.argv[6] ?? 0.02), lockBorder: false }),
  prune(), dedup(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [Number(tex), Number(tex)], quality: 80 }))
await io.write(out, doc)
console.log(src.split('/').pop(), Math.round(before), '->', Math.round(tris()), 'tris')
