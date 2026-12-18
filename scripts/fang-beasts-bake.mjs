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
/** Triangles per creature at the game LOD (brief 8.1: at most 3k): the decimated body plus its fur tufts. */
const TRIS = 2950
/** Fur geometry (look round 2: "bear and boar fur looks rubbery", "the boar needs a real bristle mane that reads from
 *  above"): the boar's bristle mane along the spine, the bear's shaggy belly, elbows, cheeks and hump. Each tuft is a thin tapered blade (both windings: the coat draws front faces only) grown from a body vertex
 *  and skinned with it, so it moves with the body; it keeps that vertex's normal, so it shades as the coat does. Their
 *  triangles come out of the body's share. The wolf (passed) has none. */
const TUFTS = { bear: 300, boar: 280, wolf: 0 }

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
  const [idx, err] = S.simplifyWithAttributes(d.index, d.pos, 3, attr, 6, [0.4, 0.4, 0.4, 1, 1, 1], null, (TRIS - TUFTS[kind]) * 3, 1, [])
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
  if (TUFTS[kind]) addTufts(d, kind, TUFTS[kind])
  if (kind === 'boar') { flatBorders(d, 5); hornHooves(d, 5) }
  d.stats = { ...d.stats, nV: n, tris: d.index.length / 3 }
  d.quality = 'crowd' // drawn like the crowd tier: no shells or fins, eyes painted into the base
  const bytes = new Uint8Array(writeBake(d))
  readBake(bytes.buffer) // round trip
  for (const fe of ['matchmaker-frontend', 'arcade-frontend']) {
    const out = join(ROOT, fe, 'public/models/fang', `fang-${kind}.animal`)
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, bytes)
  }
  console.log(kind, 'tris', d.index.length / 3, 'verts', d.nV, 'error', err.toFixed(4), 'bytes', bytes.length)
}

// ------------------------------------------------------------------------------------------------------------ fur tufts
/** A small seeded random (the bake is reproducible). */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
function add(a, b, k = 1) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k] }

/** Appends fur blades to the build `d` (in place) until `budget` triangles: `blade(src, base, tip, width, side, tint)`
 *  per tuft. Body frame: +y up, +z toward the head, x across. */
function addTufts(d, kind, budget) {
  const P = (i) => [d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]]
  const N = (i) => [d.nrm[i * 3], d.nrm[i * 3 + 1], d.nrm[i * 3 + 2]]
  const fur = (i) => d.coat[i * 4 + 3] > 0.9
  const J = d.joints, rand = rng(kind === 'bear' ? 11 : 23)
  const verts = [] // [src, position, comb, tintGain]
  const tris = []
  const vert = (src, p, comb, gain) => { verts.push([src, p, comb, gain]); return d.nV + verts.length - 1 }
  /** One blade: base centre `p` on the body, growing along `dir` for `len`, `w` wide across `side`; both windings. */
  const blade = (src, p, dir, len, w, side, tipGain, baseGain) => {
    if (tris.length + 2 > budget) return false
    const inset = add(p, N(src), -0.006)
    const a = vert(src, add(inset, side, -w / 2), dir, baseGain), b = vert(src, add(inset, side, w / 2), dir, baseGain)
    const t = vert(src, add(p, dir, len), dir, tipGain)
    tris.push([a, b, t], [b, a, t])
    return true
  }
  const picked = []
  /** Body vertices matching `pred`, at least `gap` apart (and from earlier picks), in a seeded order. */
  const pick = (pred, gap) => {
    const ids = []
    for (let i = 0; i < d.nV; i++) if (fur(i) && pred(P(i), N(i))) ids.push(i)
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]] }
    const out = []
    for (const i of ids) { const p = P(i); if (picked.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= gap)) { picked.push(p); out.push(i) } }
    return out
  }
  const DOWN = [0, -1, 0], BACK = [0, 0, -1]
  const tuft = (ids, dirOf, lenLo, lenHi, w, tipGain = 1.15) => {
    for (const i of ids) {
      const n = N(i), dir = norm(dirOf(n, P(i))), side = norm(cross(dir, n))
      if (!blade(i, P(i), dir, lenLo + (lenHi - lenLo) * rand(), w, side, tipGain, 0.9)) return
    }
  }
  if (kind === 'boar') {
    // the bristle mane: from the crown down the spine to the loins, longest at the withers, stood up and leaning back,
    // three blades a station (one upright, two splayed out to the sides so the ridge has width from above); dark, the
    // tips grizzled
    const z0 = J.occiput[2] + 0.03, z1 = J.lumbarMid[2] - 0.04, st = 46
    for (let k = 0; k < st; k++) {
      const z = z0 + (z1 - z0) * (k / (st - 1)) + (rand() - 0.5) * 0.008
      // the top of the back at this station (the highest midline vertex within a few cm), and the blade's skin from the
      // nearest top vertex that is not the head's over the neck (round 2: blades skinned to the head dipped into the
      // neck with it and left a gap at the withers)
      const top = (i) => Math.abs(P(i)[0]) < 0.07 && P(i)[1] > J.chestMid[1] && N(i)[1] > 0.3 && d.coat[i * 4 + 3] > 0.5
      let by = -1, best = -1, bd = Infinity
      for (let i = 0; i < d.nV; i++) {
        if (!top(i)) continue
        const dz = Math.abs(P(i)[2] - z)
        if (dz < 0.045) by = Math.max(by, P(i)[1])
        if (dz < bd && (z > J.occiput[2] - 0.05 || d.bones[d.skinIndex[i * 4]].name !== 'head')) { bd = dz; best = i }
      }
      if (best < 0 || by < 0) continue
      // unbroken from crown to loins (round 2 ruling): long over the neck and withers, tapering over the back
      const u = k / (st - 1), len = (0.1 + 0.035 * Math.exp(-(((u - 0.35) / 0.18) ** 2)) - 0.06 * Math.max(0, (u - 0.55) / 0.45)) * (0.88 + 0.24 * rand())
      const p = [0, by, z]
      for (const sp of [-0.75, 0, 0.75]) {
        const dir = norm([sp + (rand() - 0.5) * 0.3, 1, -0.6 - rand() * 0.4])
        if (!blade(best, add(p, [sp * 0.025, -0.004, (rand() - 0.5) * 0.02]), dir, len * (sp ? 0.8 : 1), 0.026, [0, 0, 1], 1.1, 0.4)) break
      }
    }
  }
  if (kind === 'bear') {
    // shaggy hair hanging under the belly and behind the elbows, the cheek ruff, a short ruffle over the shoulder hump
    tuft(pick((p, n) => n[1] < -0.45 && p[1] > 0.35 && p[2] > J.lumbosacral[2] - 0.05 && p[2] < J.chestMid[2] + 0.22, 0.042), (n) => add(add(DOWN, BACK, 0.35), n, 0.25), 0.07, 0.12, 0.04, 1.05)
    tuft(pick((p, n) => n[2] < -0.35 && p[1] > J.wristL[1] + 0.08 && p[1] < J.shoulderL[1] && Math.abs(p[2] - J.elbowL[2]) < 0.2, 0.045), (n) => add(add(DOWN, n, 0.6), BACK, 0.25), 0.05, 0.09, 0.035, 1.05)
    tuft(pick((p, n) => Math.abs(n[0]) > 0.5 && p[2] > J.neckBase[2] - 0.05 && p[2] < J.occiput[2] + 0.06 && p[1] > J.jawHinge[1] - 0.2, 0.045), (n) => add(add(BACK, n, 0.6), DOWN, 0.35), 0.04, 0.07, 0.035, 1.05)
    tuft(pick((p, n) => n[1] > 0.6 && Math.abs(p[0]) < 0.15 && p[2] > J.chestMid[2] - 0.1 && p[2] < J.occiput[2] - 0.05, 0.06), (n) => add(BACK, n, 0.4), 0.035, 0.055, 0.035, 1.05)
  }
  // append the new vertices: every channel copied from the body vertex, the comb along the blade, the tint scaled
  const n0 = d.nV, n1 = n0 + verts.length
  for (const [k, w] of Object.entries(PER_VERTEX)) {
    const src = d[k], out = new src.constructor(n1 * w)
    out.set(src.subarray(0, n0 * w))
    verts.forEach(([s0], j) => out.set(src.subarray(s0 * w, s0 * w + w), (n0 + j) * w))
    d[k] = out
  }
  verts.forEach(([, p, comb, gain], j) => {
    const v = n0 + j
    d.pos.set(p, v * 3)
    d.comb.set(comb, v * 3)
    for (let c = 0; c < 3; c++) d.tint[v * 4 + c] *= gain
  })
  const index = new Uint32Array(d.index.length + tris.length * 3)
  index.set(d.index)
  tris.forEach((t, j) => index.set(t, d.index.length + j * 3))
  d.index = index
  d.nV = n1
  console.log(kind, 'tufts', tris.length / 2, 'blades,', tris.length, 'triangles')
}

// ------------------------------------------------------------------------------------------------- material borders
/** The library's material id (tint.w: 0 coat, 5 hoof, ...) is interpolated across a triangle, so a triangle from the
 *  coat to a hoof runs through the ids between and draws a pink band (look round 2 ruling: "the boar's hooves"); the
 *  decimated mesh made those triangles big. Each triangle on the border of material `only` (the boar's hoof, 5) gets its own copies of
 *  those corners, all with its majority id (ties: the lower one): a clean hoof edge, no ids in between. Only vertices
 *  are added, never triangles. */
function flatBorders(d, only) {
  const id = (v) => Math.round(d.tint[v * 4 + 3])
  const add = [] // [source vertex, id]
  let n = 0
  for (let t = 0; t < d.index.length; t += 3) {
    const vs = [d.index[t], d.index[t + 1], d.index[t + 2]], ids = vs.map(id)
    if (ids[0] === ids[1] && ids[1] === ids[2]) continue
    if (!ids.includes(only)) continue // only that material's borders (the mouth and eyes keep the library's blend)
    const m = ids.filter((x) => x === ids[0]).length >= 2 ? ids[0] : ids.filter((x) => x === ids[1]).length >= 2 ? ids[1] : Math.min(...ids)
    for (let k = 0; k < 3; k++) if (ids[k] !== m) { d.index[t + k] = d.nV + add.length; add.push([vs[k], m]) }
    n++
  }
  const n0 = d.nV, n1 = n0 + add.length
  for (const [k, w] of Object.entries(PER_VERTEX)) {
    const src = d[k], out = new src.constructor(n1 * w)
    out.set(src.subarray(0, n0 * w))
    add.forEach(([v], j) => out.set(src.subarray(v * w, v * w + w), (n0 + j) * w))
    d[k] = out
  }
  // the copy takes the triangle's material whole: its id and that material's colour and surface (from a corner of it)
  add.forEach(([v, m], j) => {
    const o = n0 + j
    let like = -1
    for (let t = 0; t < d.index.length && like < 0; t++) if (id(d.index[t]) === m && d.index[t] < n0) {
      const u = d.index[t], dx = d.pos[u * 3] - d.pos[v * 3], dy = d.pos[u * 3 + 1] - d.pos[v * 3 + 1], dz = d.pos[u * 3 + 2] - d.pos[v * 3 + 2]
      if (dx * dx + dy * dy + dz * dz < 0.01) like = u
    }
    for (const [k, w] of [['tint', 4], ['surf', 4], ['coat', 4], ['pat', 4]]) {
      if (like >= 0) d[k].set(d[k].subarray(like * w, like * w + w), o * w)
    }
    d.tint[o * 4 + 3] = m
  })
  d.nV = n1
  console.log('flat material borders:', n, 'triangles,', add.length, 'vertices')
}

/** The boar's hooves are dark horn #2a2420 (look round 2 ruling), not the library's hoof colour. */
function hornHooves(d, hoof) {
  const lin = (c) => ((c / 255) <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  const horn = [0x2a, 0x24, 0x20].map(lin)
  let n = 0
  for (let v = 0; v < d.nV; v++) if (Math.round(d.tint[v * 4 + 3]) === hoof) { d.tint.set(horn, v * 4); n++ }
  console.log('horn hooves:', n, 'vertices')
}
