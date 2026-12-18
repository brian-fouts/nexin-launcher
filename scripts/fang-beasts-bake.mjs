#!/usr/bin/env node
// Of Fire and Fang's bear, boar and wolf at the game LOD (docs/art/of-fire-and-fang.md 8.1: at most 3k triangles).
// procedural-animals (MIT) meshes on a uniform grid: its coarse tiers lose thin parts (the wolf's ears and a hind leg,
// the boar's legs), so each creature is built at the 'low' tier (~25k triangles) and decimated with meshoptimizer's
// attribute-aware simplifier, which keeps legs, ears, tail and tusks. Only the index changes; the kept vertices keep
// their skin weights and coat channels, so the library animates and shades the result as its own. Written as the
// library's .animal bake (loaded with createAnimal(species, { baked })) to public/models/fang/ in both frontends.
//
// Usage (node 22): node scripts/fang-beasts-bake.mjs <dir with node_modules/meshoptimizer@0.22.0>
// e.g. mkdir /tmp/mo && (cd /tmp/mo && npm i meshoptimizer@0.22.0) && node scripts/fang-beasts-bake.mjs /tmp/mo
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const mo = process.argv[2]
if (!mo) { console.error('usage: fang-beasts-bake.mjs <dir with node_modules/meshoptimizer>'); process.exit(2) }
const { MeshoptSimplifier: S } = await import(pathToFileURL(join(mo, 'node_modules/meshoptimizer/index.module.js')).href)
const pa = await import(pathToFileURL(join(ROOT, 'matchmaker-frontend/node_modules/procedural-animals/src/index.js')).href)
const { buildAnimalData, writeBake, readBake } = pa

/** The builds (8.1): species, variant, sex, seed and overrides; the boar is the library's own wild boar (tusks longer so
 *  they read from the game camera). Sizes: bear ~1.1 m at the hump, boar ~0.9 m at the shoulder and ~1.5 m long, wolf
 *  0.8 m at the shoulder. */
export const BUILDS = {
  bear: { species: 'bear', variant: 'grizzly', sex: 'male', seed: 1, overrides: { coat: 'dark', size: 1.18, bleach: 0, coatWarmth: 0, coatLightness: 0 } },
  boar: { species: 'boar', variant: 'adult', sex: 'male', seed: 1, overrides: { coat: 'dark', size: 1.17, tusks: { lower: 0.075, upper: 0.03, r: 0.011, curve: 0.5 } } },
  wolf: { species: 'wolf', variant: 'grey', sex: 'male', seed: 1, overrides: {} },
}
const TRIS = 2950

// per-vertex arrays in the build data and their widths
const PER_VERTEX = { pos: 3, nrm: 3, skinIndex: 4, skinWeight: 4, comb: 3, tint: 4, coat: 4, pat: 4, surf: 4 }

await S.ready
S.useExperimentalFeatures = true
for (const [kind, b] of Object.entries(BUILDS)) {
  const d = await buildAnimalData(b.species, { seed: b.seed, variant: b.variant, sex: b.sex, overrides: b.overrides, quality: 'low', worker: false })
  const nV = d.nV
  // attributes the error metric keeps: the normal (shape), the coat colour (tint rgb: saddle, mask, legs, tusks)
  const attr = new Float32Array(nV * 6)
  for (let i = 0; i < nV; i++) {
    attr.set(d.nrm.subarray(i * 3, i * 3 + 3), i * 6)
    attr.set(d.tint.subarray(i * 4, i * 4 + 3), i * 6 + 3)
  }
  const [idx, err] = S.simplifyWithAttributes(d.index, d.pos, 3, attr, 6, [0.4, 0.4, 0.4, 1, 1, 1], null, TRIS * 3, 1, [])
  // compact: keep the used vertices only, every per-vertex array remapped
  const map = new Int32Array(nV).fill(-1)
  let n = 0
  for (const v of idx) if (map[v] < 0) map[v] = n++
  for (const [k, w] of Object.entries(PER_VERTEX)) {
    const src = d[k], out = new src.constructor(n * w)
    for (let i = 0; i < nV; i++) if (map[i] >= 0) out.set(src.subarray(i * w, i * w + w), map[i] * w)
    d[k] = out
  }
  d.index = Uint32Array.from(idx, (v) => map[v])
  d.nV = n
  d.stats = { ...d.stats, nV: n, tris: d.index.length / 3 }
  d.quality = 'crowd' // drawn like the crowd tier: no shells or fins, eyes painted into the base
  const bytes = new Uint8Array(writeBake(d))
  readBake(bytes.buffer) // round trip
  for (const fe of ['matchmaker-frontend', 'arcade-frontend']) {
    const out = join(ROOT, fe, 'public/models/fang', `fang-${kind}.animal`)
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, bytes)
  }
  console.log(kind, 'tris', d.index.length / 3, 'verts', n, 'error', err.toFixed(4), 'bytes', bytes.length)
}
