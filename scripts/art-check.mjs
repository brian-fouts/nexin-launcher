#!/usr/bin/env node
// Asset gate for the private art folder (plan 2026-12-08 step 15b, CTO F1-F6). scripts/art-image.sh runs it before
// hashing/building (also under DRY_RUN); a non-zero exit stops the build and leaves <service>/art.lock untouched.
// Plain Node (16+), no npm packages, no network: reads each GLB's JSON chunk, accessor counts and image headers.
//
// Usage: node scripts/art-check.mjs [--report] <folder>
//   Checks characters/*.glb (full models) and characters/game/*.glb (game LODs); nothing else in the folder.
//   --report prints the same table but always exits 0 (rollout, F5).
//
// Clips (F2): the clip names come from matchmaker-frontend/src/pages/menagerieClips.json, the list
// menagerieLogic.ts uses too. Every model needs a move, attack, hit and die clip, each longer than minSeconds.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const CLIPS = JSON.parse(fs.readFileSync(path.join(HERE, '../matchmaker-frontend/src/pages/menagerieClips.json'), 'utf8'))
export const KINDS = ['move', 'attack', 'hit', 'die']

const MB = 1024 * 1024
/** F3: full models, characters/*.glb */
export const FULL = { tris: 20000, joints: 65, imagePx: 2048, warnPx: 1024, textureBytes: 24 * MB, primitives: 4, materials: 4, fileBytes: 3 * MB }
/** F4: game LODs, characters/game/*.glb (joints: the same count as the full model, and <= 65) */
export const GAME = { tris: 3500, joints: 65, imagePx: 256, primitives: 1, materials: 1, fileBytes: 600 * 1024 }

/** F6: what the Menagerie's GLTFLoader decodes today (no Draco, meshopt or KTX2 decoder is wired up). */
const DECODED = (ext) => ext === 'EXT_texture_webp' || ext === 'KHR_texture_transform' || ext.startsWith('KHR_materials_')
const NO_DECODER = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu']

/**
 * Existing files that fail a rule, each with the reason (F5: never a silent skip). Path under the art folder ->
 * the rules it may fail. An entry that no longer fails is reported as stale so it can be removed.
 */
const MIXAMO = 'in the Menagerie before the gate (2026-12-10): Mixamo rig with finger bones, source textures and material split kept; re-export to the D5 budget before changing it'
const DRAGON = 'in the Menagerie before the gate: breath is a move on its fly clip, death is posed in code (dragonPose), no hit clip; 169-joint wing rig'
const CENTAUR = 'in the Menagerie before the gate: the source has only an idle; its gaits and actions are made in code (centaurClips.ts)'
const HARPY = 'landed in 826a4d4 just before the gate: source materials kept (feathers take the owner colour); reduce with art-lod.mjs before changing it'
/**
 * Existing files that fail a rule, each with the reason (F5: never a silent skip). Path under the art folder ->
 * the sha256 (first 12 hex) of the exact file allowed and the rules it may fail. A changed file must pass (the entry
 * no longer applies); an entry whose file passes now is reported as stale. From the report-mode run over the
 * matchmaker art folder on 2026-12-10 (table in the commit message); arcade/TD folders hold the same game LODs.
 */
export const ALLOW = {
  'characters/archer.glb': { sha: '3ccab35bdf92', rules: ['triangles', 'joints', 'primitives', 'materials', 'file-size', 'texture-memory'], reason: MIXAMO },
  'characters/centaur.glb': { sha: '7ddbe72fcd76', rules: ['move', 'attack', 'hit', 'die', 'joints', 'primitives', 'materials', 'file-size', 'texture-memory'], reason: CENTAUR },
  'characters/fire-dragon.glb': { sha: '66822bc38b2c', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'file-size', 'texture-memory'], reason: DRAGON },
  'characters/frost-giant.glb': { sha: '88f78467f2d1', rules: ['primitives', 'file-size'], reason: MIXAMO },
  'characters/ganfaul.glb': { sha: 'd94c7d684551', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/goblin.glb': { sha: 'b046e370370b', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/harpy.glb': { sha: '1487b8035622', rules: ['primitives', 'materials'], reason: HARPY },
  'characters/ice-dragon.glb': { sha: '1b3125bc1eec', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'file-size', 'texture-memory'], reason: DRAGON },
  'characters/knight.glb': { sha: 'ddbad591384e', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/minotaur.glb': { sha: '7b8644a0e876', rules: ['file-size'], reason: MIXAMO },
  'characters/mutant.glb': { sha: 'bf62deaa764c', rules: ['file-size'], reason: MIXAMO },
  'characters/nightshade.glb': { sha: '356fc788bcd9', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/ninja.glb': { sha: 'cdfe2efd840c', rules: ['triangles', 'file-size'], reason: MIXAMO },
  'characters/pirate.glb': { sha: '7b3b2481ca95', rules: ['triangles', 'joints', 'file-size'], reason: MIXAMO },
  'characters/skeleton.glb': { sha: '5e4998f114e7', rules: ['joints', 'primitives', 'file-size'], reason: MIXAMO },
  'characters/swordsman.glb': { sha: 'a64bd8179423', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/troll.glb': { sha: '6f783dad85c1', rules: ['file-size'], reason: MIXAMO },
  'characters/vampire.glb': { sha: '90cb684650d1', rules: ['joints', 'primitives', 'file-size'], reason: MIXAMO },
  'characters/warrok.glb': { sha: '94f2ca2a58d7', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/wendigo.glb': { sha: '0f3e0bcb4335', rules: ['triangles', 'joints', 'file-size', 'texture-memory'], reason: MIXAMO },
  'characters/zombie.glb': { sha: 'f29c2be8844c', rules: ['primitives', 'file-size'], reason: MIXAMO },
  'characters/game/archer.glb': { sha: 'a9b09e9df7d9', rules: ['joints', 'primitives', 'materials', 'file-size'], reason: MIXAMO },
  'characters/game/centaur.glb': { sha: 'af34e4c1bec3', rules: ['move', 'attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials'], reason: CENTAUR },
  'characters/game/fire-dragon.glb': { sha: 'e005d4d97cd0', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials', 'file-size', 'image-size'], reason: DRAGON },
  'characters/game/frost-giant.glb': { sha: '83338bd72ed0', rules: ['triangles', 'primitives'], reason: MIXAMO },
  'characters/game/ganfaul.glb': { sha: '82a51d66adc1', rules: ['joints'], reason: MIXAMO },
  'characters/game/goblin.glb': { sha: 'a4044ff95797', rules: ['joints', 'primitives'], reason: MIXAMO },
  'characters/game/harpy.glb': { sha: 'fadd1c714bff', rules: ['triangles', 'primitives', 'materials'], reason: HARPY },
  'characters/game/ice-dragon.glb': { sha: '26b9834a8b6f', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials', 'file-size', 'image-size'], reason: DRAGON },
  'characters/game/knight.glb': { sha: '5a412185bd92', rules: ['joints', 'primitives'], reason: MIXAMO },
  'characters/game/nightshade.glb': { sha: 'db98f10e172d', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/game/pirate.glb': { sha: '60d025303c81', rules: ['triangles', 'joints', 'file-size'], reason: MIXAMO },
  'characters/game/skeleton.glb': { sha: '4b9ed2360a3a', rules: ['joints', 'primitives', 'materials'], reason: MIXAMO },
  'characters/game/swordsman.glb': { sha: 'a1b224805339', rules: ['joints', 'primitives'], reason: MIXAMO },
  'characters/game/troll.glb': { sha: '3a9691006fb5', rules: ['file-size'], reason: MIXAMO },
  'characters/game/vampire.glb': { sha: '1592bb6fac89', rules: ['joints', 'primitives', 'materials', 'file-size'], reason: MIXAMO },
  'characters/game/warrok.glb': { sha: '36d26c09d491', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/game/wendigo.glb': { sha: '2c8451d2ae7d', rules: ['joints', 'primitives', 'materials', 'file-size'], reason: MIXAMO },
  'characters/game/zombie.glb': { sha: 'ac478ff21ff8', rules: ['primitives', 'materials', 'file-size'], reason: MIXAMO },
}

/**
 * Step 17b (CTO V3): models whose game LOD must carry every clip of the full model (the vampire mode loads the game
 * LOD, not the full model). id -> { drop, reason }: `drop` may name only takeoff, then land, and only if the game LOD
 * still fails 600 KB after the art-anim.mjs cut-down; the reason says so.
 */
export const ALL_CLIPS = {
  'vampire-demon': { drop: [], reason: 'vampire mode (plan step 17) plays every clip from the game LOD' },
}
/** The only clips ALL_CLIPS may leave out of a game LOD, in the order they may go. */
export const DROPPABLE = ['takeoff', 'land']
/** Models that must pass with no allowance (V1-V3; horror five, plan 2026-12-10 H1): an ALLOW entry for them is an
 * error, never applied. */
export const NEVER_ALLOW = ['vampire-demon', 'werewolf', 'mummy', 'flesh-golem', 'scarecrow', 'wraith']
const modelId = (rel) => path.basename(rel, '.glb')

/** Config errors: bad ALL_CLIPS drops (only takeoff, then land) and ALLOW entries for NEVER_ALLOW models. */
export function configErrors(allow = ALLOW, allClips = ALL_CLIPS) {
  const errs = []
  for (const [id, { drop }] of Object.entries(allClips)) {
    if (drop.some((c, i) => c !== DROPPABLE[i])) errs.push(`ALL_CLIPS ${id}: may drop only ${DROPPABLE.join(', then ')} (got ${drop.join(', ')})`)
  }
  for (const rel of Object.keys(allow)) if (NEVER_ALLOW.includes(modelId(rel))) errs.push(`ALLOW ${rel}: ${modelId(rel)} must pass, it may never be allowed`)
  return errs
}

// ---------- GLB parsing ----------

export function parseGlb(buf) {
  if (buf.length < 20 || buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB (bad magic)')
  if (buf.readUInt32LE(4) !== 2) throw new Error(`GLB version ${buf.readUInt32LE(4)}, want 2`)
  let json = null, bin = null
  for (let at = 12; at + 8 <= buf.length;) {
    const len = buf.readUInt32LE(at), type = buf.readUInt32LE(at + 4), body = buf.subarray(at + 8, at + 8 + len)
    if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8'))
    else if (type === 0x004e4942 && !bin) bin = body
    at += 8 + len
  }
  if (!json) throw new Error('GLB has no JSON chunk')
  return { json, bin }
}

/** Width and height from a PNG, JPEG or WebP header. */
export function imageSize(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) return { format: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1]
      if (m === 0xff) { i++; continue }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { format: 'jpeg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }
      i += 2 + b.readUInt16BE(i + 2)
    }
    throw new Error('JPEG without a frame header')
  }
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = b.toString('latin1', 12, 16)
    if (chunk === 'VP8 ') return { format: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }
    if (chunk === 'VP8L') return { format: 'webp', w: 1 + (((b[22] & 0x3f) << 8) | b[21]), h: 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)) }
    if (chunk === 'VP8X') return { format: 'webp', w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) }
  }
  throw new Error('image is not PNG, JPEG or WebP')
}

function imageBytes(json, bin, img, dir) {
  if (img.bufferView !== undefined) {
    const v = json.bufferViews[img.bufferView]
    return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
  }
  if (img.uri?.startsWith('data:')) return Buffer.from(img.uri.slice(img.uri.indexOf(',') + 1), 'base64')
  return fs.readFileSync(path.join(dir, decodeURIComponent(img.uri)))
}

/** The largest value of a float accessor (animation inputs carry `max`; read the data if not). */
function accessorMax(json, bin, i) {
  const a = json.accessors[i]
  if (a.max) return a.max[0]
  const v = json.bufferViews[a.bufferView], stride = v.byteStride || 4, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  let max = 0
  for (let k = 0; k < a.count; k++) max = Math.max(max, bin.readFloatLE(base + k * stride))
  return max
}

/** The numbers the rules look at, for one GLB file. */
export function measure(file) {
  const buf = fs.readFileSync(file)
  const { json, bin } = parseGlb(buf)
  let tris = 0, primitives = 0
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) {
    primitives++
    const n = json.accessors[p.indices ?? p.attributes.POSITION].count, mode = p.mode ?? 4
    tris += mode === 4 ? Math.floor(n / 3) : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0
  }
  const images = (json.images ?? []).map((img, i) => {
    try { return { i, ...imageSize(imageBytes(json, bin, img, path.dirname(file))) } } catch (e) { return { i, error: e.message } }
  })
  const clips = (json.animations ?? []).map((a, i) => ({
    name: a.name ?? `animation ${i}`,
    seconds: Math.max(0, ...a.channels.map((c) => accessorMax(json, bin, a.samplers[c.sampler].input))),
  }))
  return {
    bytes: buf.length, tris, primitives, materials: (json.materials ?? []).length,
    joints: Math.max(0, ...(json.skins ?? []).map((s) => s.joints.length)),
    images, clips, required: json.extensionsRequired ?? [], used: json.extensionsUsed ?? [],
  }
}

// ---------- rules ----------

/** The clip that stands for each kind (move/attack/hit/die), or why there is none. */
export function clipKinds(clips) {
  const out = {}
  for (const k of KINDS) {
    const named = clips.filter((c) => CLIPS[k].includes(c.name.toLowerCase()))
    const long = named.find((c) => c.seconds > CLIPS.minSeconds)
    out[k] = long ? { clip: long.name } : { error: named.length ? `${k} clip "${named[0].name}" is ${named[0].seconds.toFixed(2)} s (want > ${CLIPS.minSeconds})` : `no ${k} clip (${CLIPS[k].join('|')})` }
  }
  return out
}

const fmtMB = (n) => (n < MB ? (n / 1024).toFixed(0) + ' KB' : (n / MB).toFixed(2) + ' MB')
const sha12 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12)

/** Failures and warnings for one model: [{ rule, msg }]. `full` is the matching full model's measure (game LODs). */
export function check(m, kind, full, id = null, allClips = ALL_CLIPS) {
  const L = kind === 'full' ? FULL : GAME, fails = [], warns = []
  const fail = (rule, msg) => fails.push({ rule, msg })
  const kinds = clipKinds(m.clips)
  for (const k of KINDS) if (kinds[k].error) fail(k, kinds[k].error)
  if (m.tris > L.tris) fail('triangles', `${m.tris} triangles > ${L.tris}`)
  if (m.joints > L.joints) fail('joints', `${m.joints} joints > ${L.joints}`)
  if (m.primitives > L.primitives) fail('primitives', `${m.primitives} primitives > ${L.primitives}`)
  if (m.materials > L.materials) fail('materials', `${m.materials} materials > ${L.materials}`)
  if (m.bytes > L.fileBytes) fail('file-size', `${fmtMB(m.bytes)} > ${fmtMB(L.fileBytes)}`)
  let texture = 0
  for (const img of m.images) {
    if (img.error) { fail('image-format', `image ${img.i}: ${img.error}`); continue }
    texture += img.w * img.h * 4 * 1.33
    if (Math.max(img.w, img.h) > L.imagePx) fail('image-size', `image ${img.i} is ${img.w}x${img.h} > ${L.imagePx}`)
    else if (L.warnPx && Math.max(img.w, img.h) > L.warnPx) warns.push(`image ${img.i} is ${img.w}x${img.h} (> ${L.warnPx} preferred)`)
  }
  if (L.textureBytes && texture > L.textureBytes) fail('texture-memory', `decoded textures ${fmtMB(texture)} > ${fmtMB(L.textureBytes)}`)
  const bad = [...new Set([...m.required.filter((e) => !DECODED(e)), ...m.used.filter((e) => NO_DECODER.includes(e))])]
  if (bad.length) fail('extensions', `no decoder for ${bad.join(', ')}`)
  if (kind === 'game' && full) {
    if (m.joints !== full.joints) fail('game-joints', `${m.joints} joints, its full model has ${full.joints}`)
    const fullKinds = clipKinds(full.clips), names = new Set(m.clips.map((c) => c.name))
    const missing = KINDS.map((k) => fullKinds[k].clip).filter((c) => c && !names.has(c))
    if (missing.length) fail('game-clips', `missing the full model's clips ${missing.join(', ')}`)
    if (id && allClips[id]) {
      const all = full.clips.map((c) => c.name).filter((c) => !names.has(c) && !allClips[id].drop.includes(c))
      if (all.length) fail('game-clips-all', `missing ${all.join(', ')} (${id} needs every clip of its full model in the game LOD)`)
    }
  }
  return { fails, warns, kinds }
}

/** Every character file in an art folder, checked: [{ file, kind, m, fails, warns, allowed }]. */
export function checkFolder(dir, allow = ALLOW, allClips = ALL_CLIPS) {
  const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.glb')).sort() : [])
  const fullNames = list(path.join(dir, 'characters')), gameNames = list(path.join(dir, 'characters/game'))
  const measured = new Map(), rows = []
  const get = (rel) => {
    if (!measured.has(rel)) { try { measured.set(rel, measure(path.join(dir, rel))) } catch (e) { measured.set(rel, { error: e.message }) } }
    return measured.get(rel)
  }
  const add = (rel, kind, extra = []) => {
    const m = get(rel)
    const fullRel = 'characters/' + path.basename(rel), full = kind === 'game' && fullNames.includes(path.basename(rel)) ? get(fullRel) : null
    const r = m.error ? { fails: [{ rule: 'glb', msg: m.error }], warns: [], kinds: {} } : check(m, kind, full && !full.error ? full : null, modelId(rel), allClips)
    const entry = NEVER_ALLOW.includes(modelId(rel)) ? null : allow[rel], fails = [...extra, ...r.fails]
    const rules = entry && entry.sha === sha12(path.join(dir, rel)) ? entry.rules : []
    rows.push({ file: rel, kind, m, warns: r.warns, kinds: r.kinds,
      fails: fails.filter((f) => !rules.includes(f.rule)), allowed: fails.filter((f) => rules.includes(f.rule)) })
  }
  for (const f of fullNames) add('characters/' + f, 'full', gameNames.includes(f) ? [] : [{ rule: 'game-lod-missing', msg: `no game LOD characters/game/${f}` }])
  for (const f of gameNames) add('characters/game/' + f, 'game')
  const stale = [], config = configErrors(allow, allClips)
  for (const [rel, { rules }] of Object.entries(allow)) {
    if (NEVER_ALLOW.includes(modelId(rel))) continue // a config error, never applied
    const row = rows.find((r) => r.file === rel)
    if (!row) continue // another service's folder
    if (allow[rel].sha !== sha12(path.join(dir, rel))) { stale.push(`${rel}: allowed version ${allow[rel].sha} was replaced, the new file gets no allowance`); continue }
    for (const rule of rules) if (!row.allowed.some((a) => a.rule === rule)) stale.push(`${rel}: ${rule} (passes now, remove it)`)
  }
  return { rows, stale, config }
}

export function report({ rows, stale, config = [] }, allow = ALLOW) {
  const lines = ['result   file                                   tris  joints prims mats  images        MB     clips (move/attack/hit/die)']
  for (const r of rows) {
    const m = r.m, status = r.fails.length ? 'FAIL' : r.allowed.length ? 'ALLOWED' : 'pass'
    const imgs = m.images ? m.images.map((i) => (i.error ? '?' : Math.max(i.w, i.h))).join(',') || '-' : '-'
    const clips = KINDS.map((k) => r.kinds[k]?.clip ?? '-').join('/')
    lines.push(m.error ? `${status.padEnd(8)} ${r.file}` :
      `${status.padEnd(8)} ${r.file.padEnd(38)} ${String(m.tris).padStart(5)} ${String(m.joints).padStart(6)} ${String(m.primitives).padStart(5)} ${String(m.materials).padStart(4)}  ${imgs.padEnd(12)} ${(m.bytes / MB).toFixed(2).padStart(5)}  ${clips}`)
    for (const f of r.fails) lines.push(`           x ${f.rule}: ${f.msg}`)
    for (const f of r.allowed) lines.push(`           ~ ${f.rule}: ${f.msg} (allowed: ${allow[r.file].reason})`)
    for (const w of r.warns) lines.push(`           ! ${w}`)
  }
  for (const s of stale) lines.push(`stale allowlist entry: ${s}`)
  for (const c of config) lines.push(`x config: ${c}`)
  const failed = rows.filter((r) => r.fails.length).length + config.length
  lines.push(`${rows.length} files: ${failed} failing, ${rows.filter((r) => !r.fails.length && r.allowed.length).length} allowed, ${rows.filter((r) => !r.fails.length && !r.allowed.length).length} passing`)
  return { text: lines.join('\n'), failed }
}

function main(argv) {
  const reportOnly = argv.includes('--report'), dir = argv.filter((a) => a !== '--report')[0]
  if (!dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-check.mjs [--report] <art folder>'); return 2 }
  const t0 = Date.now(), { text, failed } = report(checkFolder(dir))
  console.log(text)
  console.log(`art-check ${reportOnly ? '(report mode) ' : ''}${dir}: ${Date.now() - t0} ms`)
  return failed && !reportOnly ? 1 : 0
}

// run as a script (compare real paths: /var vs /private/var on macOS must not skip the gate)
if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) process.exitCode = main(process.argv.slice(2))
