// Per-character budget table for Of Fire and Fang (tech CA1-CA5, plan "Player feedback 2026-12-18", added in F1).
// Reads each listed character's game LOD (characters/game/<id>.glb) from an art folder with the same GLB reader as
// scripts/art-check.mjs and fails with the measured number, so a later swap can't creep (F1 hero, F3 villagers). art-check.mjs runs it in its
// gate (scripts/art-image.sh), so an over-budget file never reaches an art.lock. Later F-steps add their ids, one line each.
//   node scripts/art-budget.mjs <art folder>        prints one numbers line per id, exit 1 on any failure
// Plain Node (16+), no npm packages.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { measure, parseGlb } from './art-check.mjs'
import { readAccessor } from './art-pose.mjs'

/** Caps per character id, game LOD. tris: incl. carried props (CA1; art-check's GAME 3,500 still applies until an
 *  exception is written); imagePx: art-check's game LOD 256 (CA3 allows <= 1024); maxBytes: 1.5x the file it replaced
 *  (CA5); images: albedo + at most one packed ORM/normal (CA3); keysPerSec: per animation channel after resample + dedup (CA5); joints / influences: CA4. */
export const CAPS = {
  // F1 (726ee76b): Beast Hunter, arms clear the coat. Replaced file 326,204 bytes (sha 1fbaf622, art.lock 2026-12-17).
  'fang-hero': { tris: 3500, primitives: 1, materials: 1, joints: 65, influences: 4, images: 2, imagePx: 256, maxBytes: Math.floor(326204 * 1.5), keysPerSec: 30 },
  // F3 (cd20dd7d): villagers re-keyed as townsfolk (walk, run, idle; same keys, same bytes). Game LODs already sit near
  // art-check's GAME file cap (600 KiB), which is stricter than 1.5x here, so the cap is GAME's.
  'fang-worker': { tris: 3500, primitives: 1, materials: 1, joints: 65, influences: 4, images: 2, imagePx: 256, maxBytes: 600 * 1024, keysPerSec: 30 },
  'fang-worker-girl': { tris: 3500, primitives: 1, materials: 1, joints: 65, influences: 4, images: 2, imagePx: 256, maxBytes: 600 * 1024, keysPerSec: 30 },
  // F2b (f589127a, 10c7f47a; cto WC1): the F2a-R body with bow, sword, axe and pike on prop bones in its one mesh and
  // clips per weapon. <= 4,000 tris with all props (art-check GAME_OVER), <= 0.5 MB over the old 432,112-byte soldier,
  // albedo + packed metal-rough (no normal map in the game LOD, CA3).
  'fang-soldier': { tris: 4000, primitives: 1, materials: 1, joints: 65, influences: 4, images: 2, imagePx: 256, maxBytes: 432112 + 512 * 1024, keysPerSec: 30 },
  // F9 (owner 2026-12-19): the villager man's new body, look checkpoint (Adam, bald, white beard, tunic, trousers, ankle
  // W3 (docs/art/of-fire-and-fang.md 8.4; cto R2/CA): the vampire at levels 7-8, S1's game body + wings <= 1,000 tris,
  // one 256 px atlas (wings in its bottom quarter), 64 joints, <= 1.5x S1's 608,832 B (art-check GAME_OVER)
  'fang-vampire-s3': { tris: 4400, primitives: 1, materials: 1, joints: 65, influences: 4, images: 1, imagePx: 256, maxBytes: 913248, keysPerSec: 30 },
  'fang-worker-recast': { tris: 3500, primitives: 1, materials: 1, joints: 65, influences: 4, images: 2, imagePx: 256, maxBytes: 600 * 1024, keysPerSec: 30 },
}

/** Everything the caps judge, for one GLB. */
export function measureBudget(file) {
  const m = measure(file), { json, bin } = parseGlb(fs.readFileSync(file))
  let influences = 0
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) {
    if (p.attributes.JOINTS_1 !== undefined) { influences = Math.max(influences, 8); continue }
    if (p.attributes.WEIGHTS_0 === undefined) continue
    const w = readAccessor(json, bin, p.attributes.WEIGHTS_0)
    for (let v = 0; v < w.length; v += 4) { let n = 0; for (let k = 0; k < 4; k++) if (w[v + k] > 0) n++; influences = Math.max(influences, n) }
  }
  let keysPerSec = 0
  for (const a of json.animations ?? []) for (const c of a.channels) {
    const t = readAccessor(json, bin, a.samplers[c.sampler].input), span = t.length > 1 ? t[t.length - 1] - t[0] : 0
    if (span > 0) keysPerSec = Math.max(keysPerSec, (t.length - 1) / span)
  }
  // an unreadable image header counts as over any cap
  const imagePx = Math.max(0, ...m.images.map((i) => (i.error ? Infinity : Math.max(i.w ?? 0, i.h ?? 0))))
  return { tris: m.tris, primitives: m.primitives, materials: m.materials, joints: m.joints, influences, images: m.images.length, imagePx, bytes: m.bytes, keysPerSec: +keysPerSec.toFixed(1) }
}

/** Failures of one measured file against its caps (empty = pass). */
export function budgetErrors(b, cap) {
  const e = []
  for (const k of ['tris', 'primitives', 'materials', 'joints', 'influences', 'images', 'imagePx', 'keysPerSec']) if (b[k] > cap[k]) e.push(`${k} ${b[k]} > ${cap[k]}`)
  if (b.bytes > cap.maxBytes) e.push(`bytes ${b.bytes} > ${cap.maxBytes}`)
  return e
}

/** Checks every CAPS id present in <dir>/characters/game. Returns { lines, failed }; a missing file is not judged. */
export function checkBudgets(dir, caps = CAPS) {
  const lines = []; let failed = 0
  for (const [id, cap] of Object.entries(caps)) {
    const file = path.join(dir, 'characters', 'game', `${id}.glb`)
    if (!fs.existsSync(file)) continue
    const b = measureBudget(file), e = budgetErrors(b, cap)
    if (e.length) failed++
    lines.push(`${e.length ? 'FAIL' : 'pass'}  budget ${id}: ${b.tris} tris, ${b.primitives} prim, ${b.materials} mat, ${b.joints} joints, ${b.influences} infl, ${b.images} img ${b.imagePx} px, ${b.bytes} bytes, ${b.keysPerSec} keys/s${e.length ? '  (' + e.join('; ') + ')' : ''}`)
  }
  return { lines, failed }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2]
  if (!dir) { console.error('usage: node scripts/art-budget.mjs <art folder>'); process.exit(2) }
  const { lines, failed } = checkBudgets(dir)
  for (const l of lines) console.log(l)
  process.exit(failed ? 1 : 0)
}
