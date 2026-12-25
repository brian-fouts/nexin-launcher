#!/usr/bin/env node
// Asset gate for the private art folder (plan 2026-12-08 step 15b, CTO F1-F6). scripts/art-image.sh runs it before
// hashing/building (also under DRY_RUN); a non-zero exit stops the build and leaves <service>/art.lock untouched.
// Plain Node (16+), no npm packages, no network: reads each GLB's JSON chunk, accessor counts and image headers.
//
// Usage: node scripts/art-check.mjs [--report] <folder>
//   Checks characters/*.glb (full models), characters/game/*.glb (game LODs) and the swappable long guns
//   characters/guns/*.glb + characters/guns/game/*.glb (plan 18, docs/tech/gunner.md G1-G4) and the dragged bodies
//   characters/bodies/*.glb (Of Fire and Fang F6 A2: BODY); nothing else.
//   --report prints the same table but always exits 0 (rollout, F5).
// Usage: node scripts/art-check.mjs --clip-pose <model id> <folder>
//        node scripts/art-check.mjs --clip-pose --all <folder>
//   The art build's pose gate (scripts/art-image.sh): every POSE_GATE model (the Gunner) the folder has, on the files
//   it has (the arcade folder ships only game LODs).
//   Clip pose check for one model (scripts/art-pose.mjs, plan feedback-2026-12-11 step 2a, CTO M2/M3): joint world
//   positions over sampled frames of the full model and its game LOD, against that model's rules in POSE.
//
// Clips (F2): the clip names come from matchmaker-frontend/src/pages/menagerieClips.json, the list
// menagerieLogic.ts uses too. Every model needs a move, attack, hit and die clip, each longer than minSeconds.
// Clip list (owner rule 2026-12-08, plan step 13): a model listed in menagerieModelClips.json must have exactly those
// clip names in its full .glb (rule clip-list; menagerieClipRule.test.ts checks the Menagerie entries against it).
// Usage: node scripts/art-check.mjs --clip-list <folder> [model id...]  prints the JSON lines to record.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { isProp, isBowPart, propsByCode } from './art-anim.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const CLIPS = JSON.parse(fs.readFileSync(path.join(HERE, '../matchmaker-frontend/src/pages/menagerieClips.json'), 'utf8'))
export const KINDS = ['move', 'attack', 'hit', 'die']
/** menagerieModelClips.json (ART_MODEL_CLIPS: another file, for the gate's own fixture tests). */
export const MODEL_CLIPS = JSON.parse(fs.readFileSync(process.env.ART_MODEL_CLIPS || path.join(HERE, '../matchmaker-frontend/src/pages/menagerieModelClips.json'), 'utf8'))
/** The only models ALLOW may excuse a missing move/attack/hit/die in the *file* (owner rule 2026-12-08: never add one).
 * Their clips are made in code, hit included since 2026-12-11: the centaur's walk, run, attack, die and hit in
 * centaurClips.ts; the dragons' breath on the fly clip, their death fall and their hit recoil in dragonPose.ts. The
 * Menagerie's own rule (menagerieClipRule.test.ts) checks all four kinds as the page plays them, with no exceptions. */
export const CLIP_KIND_EXCEPTIONS = ['centaur', 'fire-dragon', 'ice-dragon']
/** TEMPORARY look checkpoints (art-director briefs): a new body shipped with idle + walk only so the owner judges its look
 * in the Menagerie before the full clip set is built. ALLOW may excuse them attack, hit and die (never move); each names
 * the step that deletes it (matchmaker-frontend menagerieLogic.ts LOOK_CHECKPOINTS holds the same ids). */
export const LOOK_CHECKPOINTS = {
  'fang-vampire-s3': 'Of Fire and Fang W3a vampire wings look check (static, idle, walk, run); TEMPORARY: W3b adds every S1 clip and the wing attacks and deletes this entry',
}
const LOOK_KINDS = ['attack', 'hit', 'die']

const MB = 1024 * 1024
/** F3: full models, characters/*.glb */
export const FULL = { tris: 20000, joints: 65, imagePx: 2048, warnPx: 1024, textureBytes: 24 * MB, primitives: 4, materials: 4, fileBytes: 3 * MB }
/** F4: game LODs, characters/game/*.glb (joints: a subset of the full model's, by name, and <= 65) */
export const GAME = { tris: 3500, joints: 65, imagePx: 256, primitives: 1, materials: 1, fileBytes: 600 * 1024 }
/** Game LODs allowed more by a CTO budget, id -> caps over GAME. Of Fire and Fang F2b (cto WC1): fang-soldier carries
 *  all four weapons in its one mesh: <= 4,000 tris with the props, and grows <= 0.5 MB over the 432,112-byte soldier
 *  (500,000 B: FB14's 932,112-byte ceiling). */
export const GAME_OVER = {
  'fang-soldier': { tris: 4000, fileBytes: 932112 },
  // Of Fire and Fang W3 (docs/art/of-fire-and-fang.md 8.4; cto R2/CA plan caps): the vampire at levels 7-8 = S1's game
  // body as is (3,398 tris) + the grafted wings <= 1,000 tris; <= 1.5x S1's 608,832-byte file
  'fang-vampire-s3': { tris: 4400, fileBytes: 913248 },
  // AS5 T3-T5 (docs/art/of-fire-and-fang.md 9): feed-kneel, feed-rise and the re-cut get-up add ~30 KB of keys to S1's
  // game file (630,676 B > 600 KB); the same cto R2/CA ceiling as W3: <= 1.5x S1's 608,832-byte file
  'fang-vampire': { fileBytes: 913248 },
  // Of Fire and Fang step 15 (docs/art/of-fire-and-fang.md 15): the girl's butcher, build and mine were one shared copy
  // of her chop; each now has its own grip keys (659,556 B > 600 KB). Cap just above that file (art-director round 2),
  // not 1.5x: tris, joints and textures unchanged (tech G15).
  'fang-worker-girl': { fileBytes: 680000 },
  // Of Fire and Fang repairs (docs/art/of-fire-and-fang-repairs.md 13.4): the man's repair clips; raised once, to the girl's
  'fang-worker': { fileBytes: 680000 },
}
/** G1: full guns, characters/guns/*.glb (no skin, joints or clips: G3) */
export const GUN_FULL = { tris: 3000, imagePx: 1024, textureBytes: 6 * MB, primitives: 2, materials: 2, fileBytes: 512 * 1024 }
/** G2: game guns, characters/guns/game/*.glb */
export const GUN_GAME = { tris: 400, imagePx: 128, primitives: 1, materials: 1, fileBytes: 64 * 1024 }
/** G1: guns allowed more triangles, id -> limit (a future multi-barrel volley gun: 4,000). */
export const GUN_TRIS = {}
/** G4: anchor nodes (metres, grip at the origin, barrel along +Z), each exactly once. */
export const GUN_ANCHORS = { names: ['grip', 'support', 'muzzle', 'butt'], origin: 0.01, muzzleOffAxis: 0.02, supportOffAxis: 0.03, butt: [0.3, 0.35], length: [0.6, 1.6] }

/** B1 (Of Fire and Fang F6 A2): a dragged victim, characters/bodies/*.glb: one static mesh in game-LOD budget (no skin,
 *  joints or clips), its origin at the grip, +X toward the feet and the ground below the origin: `length` m from the grip
 *  to the far end (feet or nose), the lowest point `grip` m under it. */
export const BODY = { tris: 3500, imagePx: 256, primitives: 1, materials: 1, fileBytes: 256 * 1024, length: [0.9, 2.6], grip: [0.75, 1.0] }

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
const IDLE_LAYER = 'the 2026-12-10 Mixamo file with only its idle rebuilt (2026-12-14, shroom-world.md "Hero idle breathing": breath + weight shift layered at build time): mesh, rig and textures unchanged, so the same rules as before; re-export to the D5 budget before changing anything else'
const LOOK_W3A = LOOK_CHECKPOINTS['fang-vampire-s3']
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
  'characters/ganfaul.glb': { sha: 'f560bc1fd723', rules: ['joints', 'file-size'], reason: IDLE_LAYER },
  'characters/goblin.glb': { sha: 'b046e370370b', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/harpy.glb': { sha: '1487b8035622', rules: ['primitives', 'materials'], reason: HARPY },
  'characters/ice-dragon.glb': { sha: '1b3125bc1eec', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'file-size', 'texture-memory'], reason: DRAGON },
  'characters/knight.glb': { sha: '5c35b1a8e3e3', rules: ['joints'], reason: IDLE_LAYER },
  'characters/minotaur.glb': { sha: '7b8644a0e876', rules: ['file-size'], reason: MIXAMO },
  'characters/mutant.glb': { sha: 'bf62deaa764c', rules: ['file-size'], reason: MIXAMO },
  'characters/nightshade.glb': { sha: '356fc788bcd9', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/ninja.glb': { sha: 'cdfe2efd840c', rules: ['triangles', 'file-size'], reason: MIXAMO },
  'characters/pirate.glb': { sha: 'de6f2f16cb28', rules: ['triangles', 'joints', 'file-size'], reason: IDLE_LAYER },
  'characters/skeleton.glb': { sha: '5e4998f114e7', rules: ['joints', 'primitives', 'file-size'], reason: MIXAMO },
  'characters/swordsman.glb': { sha: '32b7e16390ac', rules: ['joints', 'file-size'], reason: IDLE_LAYER },
  'characters/troll.glb': { sha: '6f783dad85c1', rules: ['file-size'], reason: MIXAMO },
  'characters/vampire.glb': { sha: '90cb684650d1', rules: ['joints', 'primitives', 'file-size'], reason: MIXAMO },
  'characters/warrok.glb': { sha: '94f2ca2a58d7', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/wendigo.glb': { sha: '0f3e0bcb4335', rules: ['triangles', 'joints', 'file-size', 'texture-memory'], reason: MIXAMO },
  'characters/zombie.glb': { sha: 'f29c2be8844c', rules: ['primitives', 'file-size'], reason: MIXAMO },
  'characters/fang-vampire-s3.glb': { sha: 'f93a85da06bd', rules: ['attack', 'hit', 'die'], reason: LOOK_W3A },
  'characters/game/fang-vampire-s3.glb': { sha: '5cce8a2b0296', rules: ['attack', 'hit', 'die'], reason: LOOK_W3A },
  'characters/game/archer.glb': { sha: 'a9b09e9df7d9', rules: ['joints', 'primitives', 'materials', 'file-size'], reason: MIXAMO },
  'characters/game/centaur.glb': { sha: 'af34e4c1bec3', rules: ['move', 'attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials'], reason: CENTAUR },
  'characters/game/fire-dragon.glb': { sha: 'e005d4d97cd0', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials', 'file-size', 'image-size'], reason: DRAGON },
  'characters/game/frost-giant.glb': { sha: '83338bd72ed0', rules: ['triangles', 'primitives'], reason: MIXAMO },
  'characters/game/ganfaul.glb': { sha: 'ddc71e8541d7', rules: ['joints'], reason: IDLE_LAYER },
  'characters/game/goblin.glb': { sha: 'a4044ff95797', rules: ['joints', 'primitives'], reason: MIXAMO },
  'characters/game/harpy.glb': { sha: 'fadd1c714bff', rules: ['triangles', 'primitives', 'materials'], reason: HARPY },
  'characters/game/ice-dragon.glb': { sha: '26b9834a8b6f', rules: ['attack', 'hit', 'die', 'triangles', 'joints', 'primitives', 'materials', 'file-size', 'image-size'], reason: DRAGON },
  'characters/game/knight.glb': { sha: 'e62299c309e6', rules: ['joints', 'primitives'], reason: IDLE_LAYER },
  'characters/game/nightshade.glb': { sha: 'db98f10e172d', rules: ['joints', 'file-size'], reason: MIXAMO },
  'characters/game/pirate.glb': { sha: '30b5d48096ae', rules: ['triangles', 'joints', 'file-size'], reason: IDLE_LAYER },
  'characters/game/skeleton.glb': { sha: '4b9ed2360a3a', rules: ['joints', 'primitives', 'materials'], reason: MIXAMO },
  'characters/game/swordsman.glb': { sha: '05519c93b96f', rules: ['joints', 'primitives'], reason: IDLE_LAYER },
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
  gunner: { drop: [], droppable: ['kneel', 'aim'], reason: 'Flintlock plays the game LOD (plan 18, L2; the jump clips are its own): every clip, unless the extras push it over 600 KB after art-anim; then kneel, aim (in that order) live in the full file only and are named in drop' },
}
/** The only clips ALL_CLIPS may leave out of a game LOD, in the order they may go (an entry's `droppable` overrides). */
export const DROPPABLE = ['takeoff', 'land']
/** Models that must pass with no allowance (V1-V3; horror five, plan 2026-12-10 H1): an ALLOW entry for them is an
 * error, never applied. */
export const NEVER_ALLOW = ['vampire-demon', 'werewolf', 'mummy', 'flesh-golem', 'scarecrow', 'wraith']
const modelId = (rel) => path.basename(rel, '.glb')

/** Config errors: bad ALL_CLIPS drops (only takeoff, then land) and ALLOW entries for NEVER_ALLOW models. */
/** An ALLOW entry's sha is one 12-hex prefix or a list of them (e.g. the live file and its replacement while both can ship). */
export function allowsSha(entry, sha) {
  return !!entry && [].concat(entry.sha).includes(sha)
}

export function configErrors(allow = ALLOW, allClips = ALL_CLIPS) {
  const errs = []
  for (const [id, { drop, droppable = DROPPABLE }] of Object.entries(allClips)) {
    if (drop.some((c, i) => c !== droppable[i])) errs.push(`ALL_CLIPS ${id}: may drop only ${droppable.join(', then ')} (got ${drop.join(', ')})`)
  }
  for (const rel of Object.keys(allow)) if (NEVER_ALLOW.includes(modelId(rel))) errs.push(`ALLOW ${rel}: ${modelId(rel)} must pass, it may never be allowed`)
  for (const [rel, { rules }] of Object.entries(allow)) {
    const kinds = rules.filter((r) => KINDS.includes(r))
    const look = LOOK_CHECKPOINTS[modelId(rel)] && kinds.every((k) => LOOK_KINDS.includes(k))
    if (kinds.length && !look && !CLIP_KIND_EXCEPTIONS.includes(modelId(rel))) errs.push(`ALLOW ${rel}: may not excuse ${kinds.join(', ')} (owner rule: move, attack, hit and die are required)`)
  }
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

/** Animation channels whose input times are not strictly increasing (glTF requires it): "clip/node.path" each. */
function badInputs(json, bin) {
  const out = []
  for (const [ai, a] of (json.animations ?? []).entries()) for (const c of a.channels) {
    const acc = json.accessors[a.samplers[c.sampler].input], v = json.bufferViews[acc.bufferView]
    const stride = v?.byteStride || 4, base = (v?.byteOffset ?? 0) + (acc.byteOffset ?? 0)
    const at = (k) => (v ? bin.readFloatLE(base + k * stride) : 0) // no bufferView: all zeros (glTF)
    for (let k = 1; k < acc.count; k++) {
      if (!(at(k) > at(k - 1))) {
        out.push(`${a.name ?? `animation ${ai}`}/${json.nodes[c.target.node]?.name ?? c.target.node}.${c.target.path}`); break
      }
    }
  }
  return out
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
    jointNames: [...new Set((json.skins ?? []).flatMap((s) => s.joints.map((j) => json.nodes?.[j]?.name ?? `node ${j}`)))],
    images, clips, required: json.extensionsRequired ?? [], used: json.extensionsUsed ?? [],
    badInputs: badInputs(json, bin), propScale: propScaleKeys(json),
  }
}

/** Clips that key a prop's scale in a file whose props the code shows and hides by scale (all four weapon bones: Of
 *  Fire and Fang's soldier, soldierWeapon.ts / fangLogic.ts): the mixer writes such a key every frame over the code's
 *  0, so every weapon shows (F2b AD fail 2026-12-19). Files whose clips switch their own props (the workers) are not
 *  asked. Returns "clip: node" per channel. */
export function propScaleKeys(json) {
  const name = (i) => json.nodes?.[i]?.name ?? ''
  if (!propsByCode((json.nodes ?? []).map((n) => n.name))) return []
  return (json.animations ?? []).flatMap((a, k) => a.channels.filter((c) => c.target?.path === 'scale' && (isProp(name(c.target.node)) || isBowPart(name(c.target.node))))
    .map((c) => `${a.name ?? `animation ${k}`}: ${name(c.target.node)}`))
}

// ---------- rules ----------

/** The clip that stands for each kind (move/attack/hit/die), or why there is none. */
/** A clip's kind name: a per-weapon clip (Of Fire and Fang F2b soldier: walk_pike, attack_bow) counts as its plain name. */
export const clipBase = (name) => name.toLowerCase().replace(/_(bow|sword|axe|pike|melee)$/, '')
export function clipKinds(clips) {
  const out = {}
  for (const k of KINDS) {
    const named = clips.filter((c) => CLIPS[k].includes(clipBase(c.name)))
    const long = named.find((c) => c.seconds > CLIPS.minSeconds)
    out[k] = long ? { clip: long.name } : { error: named.length ? `${k} clip "${named[0].name}" is ${named[0].seconds.toFixed(2)} s (want > ${CLIPS.minSeconds})` : `no ${k} clip (${CLIPS[k].join('|')})` }
  }
  return out
}

// ---------- swappable long guns (G1-G4) ----------

/** Column-major 4x4 helpers for node transforms (glTF `matrix` or TRS). */
function nodeMatrix(n) {
  if (n.matrix) return n.matrix.slice()
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0]
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
function mul(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}

/** Gun facts beyond measure(): skins, clips, cameras, lights, and the anchor nodes' positions in the scene. */
export function measureGun(file) {
  const m = measure(file), { json } = parseGlb(fs.readFileSync(file))
  const anchors = {}
  const walk = (i, parent) => {
    const n = json.nodes[i], w = mul(parent, nodeMatrix(n))
    if (GUN_ANCHORS.names.includes(n.name)) (anchors[n.name] ??= []).push([w[12], w[13], w[14]])
    for (const c of n.children ?? []) walk(c, w)
  }
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  for (const i of json.scenes?.[json.scene ?? 0]?.nodes ?? []) walk(i, I)
  const lights = (json.extensions?.KHR_lights_punctual?.lights ?? []).length + (json.nodes ?? []).filter((n) => n.extensions?.KHR_lights_punctual).length
  return { ...m, skins: (json.skins ?? []).length, animations: (json.animations ?? []).length, cameras: (json.cameras ?? []).length, lights, anchors }
}

/** G1-G4 failures for one gun file: [{ rule, msg }]. */
export function checkGun(m, kind, id = null) {
  const L = kind === 'gun' ? GUN_FULL : GUN_GAME, fails = [], warns = []
  const fail = (rule, msg) => fails.push({ rule, msg })
  const tris = kind === 'gun' && id && GUN_TRIS[id] ? GUN_TRIS[id] : L.tris
  if (m.tris > tris) fail('triangles', `${m.tris} triangles > ${tris}`)
  if (m.primitives > L.primitives) fail('primitives', `${m.primitives} primitives > ${L.primitives}`)
  if (m.materials > L.materials) fail('materials', `${m.materials} materials > ${L.materials}`)
  if (m.bytes > L.fileBytes) fail('file-size', `${fmtMB(m.bytes)} > ${fmtMB(L.fileBytes)}`)
  let texture = 0
  for (const img of m.images) {
    if (img.error) { fail('image-format', `image ${img.i}: ${img.error}`); continue }
    texture += img.w * img.h * 4 * 1.33
    if (Math.max(img.w, img.h) > L.imagePx) fail('image-size', `image ${img.i} is ${img.w}x${img.h} > ${L.imagePx}`)
  }
  if (L.textureBytes && texture > L.textureBytes) fail('texture-memory', `decoded textures ${fmtMB(texture)} > ${fmtMB(L.textureBytes)}`)
  const bad = [...new Set([...m.required.filter((e) => !DECODED(e)), ...m.used.filter((e) => NO_DECODER.includes(e))])]
  if (bad.length) fail('extensions', `no decoder for ${bad.join(', ')}`)
  if (m.skins || m.joints) fail('gun-skin', `a gun is a rigid prop: ${m.skins} skin(s), ${m.joints} joints`)
  if (m.animations) fail('gun-animations', `${m.animations} animation(s); a gun has none`)
  if (m.cameras || m.lights) fail('gun-camera-light', `${m.cameras} camera(s), ${m.lights} light(s); a gun has none`)
  const A = GUN_ANCHORS, a = m.anchors, off = (p) => Math.hypot(p[0], p[1])
  const counted = A.names.filter((n) => (a[n]?.length ?? 0) !== 1)
  if (counted.length) fail('gun-anchors', counted.map((n) => `"${n}" found ${a[n]?.length ?? 0} times`).join(', ') + ' (want each exactly once)')
  else {
    const [grip, support, muzzle, butt] = A.names.map((n) => a[n][0])
    if (Math.hypot(...grip) > A.origin) fail('gun-anchors', `grip is ${Math.hypot(...grip).toFixed(3)} m from the origin`)
    if (off(muzzle) > A.muzzleOffAxis || muzzle[2] <= 0) fail('gun-anchors', `muzzle not on +Z (${muzzle.map((v) => v.toFixed(3)).join(', ')})`)
    if (muzzle[2] < A.length[0] || muzzle[2] > A.length[1]) fail('gun-length', `grip to muzzle ${muzzle[2].toFixed(2)} m, want ${A.length[0]}-${A.length[1]} m (metres?)`)
    if (off(support) > A.supportOffAxis || support[2] <= 0 || support[2] >= muzzle[2]) fail('gun-anchors', `support ${(off(support) * 100).toFixed(1)} cm off the barrel axis (want <= ${A.supportOffAxis * 100}) or not between grip and muzzle`)
    if (-butt[2] < A.butt[0] - 1e-6 || -butt[2] > A.butt[1] + 1e-6) fail('gun-anchors', `butt ${(-butt[2]).toFixed(3)} m behind grip, want ${A.butt[0]}-${A.butt[1]}`)
  }
  return { fails, warns, kinds: {} }
}

/** B1 failures for one dragged body: [{ rule, msg }] (`m` from measureGun, `box` its mesh's bounds). */
export function checkBody(m, box) {
  const L = BODY, fails = []
  const fail = (rule, msg) => fails.push({ rule, msg })
  if (m.tris > L.tris) fail('triangles', `${m.tris} triangles > ${L.tris}`)
  if (m.primitives > L.primitives) fail('primitives', `${m.primitives} primitives > ${L.primitives}`)
  if (m.materials > L.materials) fail('materials', `${m.materials} materials > ${L.materials}`)
  if (m.bytes > L.fileBytes) fail('file-size', `${fmtMB(m.bytes)} > ${fmtMB(L.fileBytes)}`)
  for (const img of m.images) {
    if (img.error) fail('image-format', `image ${img.i}: ${img.error}`)
    else if (Math.max(img.w, img.h) > L.imagePx) fail('image-size', `image ${img.i} is ${img.w}x${img.h} > ${L.imagePx}`)
  }
  if (m.skins || m.joints) fail('body-skin', `a dragged body is one static mesh: ${m.skins} skin(s), ${m.joints} joints`)
  if (m.animations) fail('body-animations', `${m.animations} animation(s); a dragged body has none`)
  if (m.cameras || m.lights) fail('body-camera-light', `${m.cameras} camera(s), ${m.lights} light(s)`)
  if (!box) fail('body-bounds', 'no position bounds')
  else {
    const len = box.max[0], grip = -box.min[1]
    if (len < L.length[0] || len > L.length[1]) fail('body-origin', `grip to far end along +X ${len.toFixed(2)} m, want ${L.length[0]}-${L.length[1]} (origin at the grip, metres?)`)
    if (grip < L.grip[0] || grip > L.grip[1]) fail('body-origin', `lowest point ${grip.toFixed(2)} m under the grip, want ${L.grip[0]}-${L.grip[1]}`)
  }
  return { fails, warns: [], kinds: {} }
}

/** The bounds of every POSITION accessor (min / max as stored: the bodies carry no node transforms). */
export function bodyBounds(file) {
  const { json } = parseGlb(fs.readFileSync(file))
  if ((json.nodes ?? []).some((n) => n.matrix || n.rotation || n.scale || n.translation)) return null
  let box = null
  for (const me of json.meshes ?? []) for (const p of me.primitives) {
    const a = json.accessors[p.attributes.POSITION]
    if (!a?.min) continue
    box = box ? { min: box.min.map((v, i) => Math.min(v, a.min[i])), max: box.max.map((v, i) => Math.max(v, a.max[i])) } : { min: a.min, max: a.max }
  }
  return box
}

const fmtMB = (n) => (n < MB ? (n / 1024).toFixed(0) + ' KB' : (n / MB).toFixed(2) + ' MB')
const sha12 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12)

/** Failures and warnings for one model: [{ rule, msg }]. `full` is the matching full model's measure (game LODs). */
export function check(m, kind, full, id = null, allClips = ALL_CLIPS) {
  const L = kind === 'full' ? FULL : id && GAME_OVER[id] ? { ...GAME, ...GAME_OVER[id] } : GAME, fails = [], warns = []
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
  if (m.propScale?.length) fail('prop-scale', `${m.propScale.length} clip channel(s) key the scale of a prop the code shows and hides (a key overrides it every frame: all weapons show), e.g. ${m.propScale[0]}`)
  if (m.badInputs?.length) fail('anim-inputs', `${m.badInputs.length} animation channel(s) with input times not strictly increasing (glTF requires it), e.g. ${m.badInputs[0]}`)
  if (kind === 'game' && full) {
    // a game LOD may drop joints (fingers, end joints: the crowd's per-frame cost) but never add or rename one
    // (live verify 2026-12-11, 100 mummies at 4x throttle: 65 joints cost 15 ms update)
    const extra = (m.jointNames ?? []).filter((n) => !(full.jointNames ?? []).includes(n))
    if (m.joints > full.joints || extra.length) fail('game-joints', `${m.joints} joints, its full model has ${full.joints}${extra.length ? `; not in the full model: ${extra.slice(0, 3).join(', ')}` : ''}`)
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
/** clip-list: the full model's clip names against its menagerieModelClips.json line (unlisted models: no check). */
export function clipListFails(id, m, modelClips = MODEL_CLIPS) {
  const want = modelClips[id]
  if (!want || m.error) return []
  const have = m.clips.map((c) => c.name).sort()
  return have.join() === [...want].sort().join() ? [] : [{ rule: 'clip-list', msg: `clips ${have.join(', ')} but menagerieModelClips.json has ${want.join(', ')} (update it: node scripts/art-check.mjs --clip-list <folder> ${id})` }]
}

export function checkFolder(dir, allow = ALLOW, allClips = ALL_CLIPS, modelClips = MODEL_CLIPS) {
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
    if (kind === 'full') extra = [...extra, ...clipListFails(modelId(rel), m, modelClips)]
    const entry = NEVER_ALLOW.includes(modelId(rel)) ? null : allow[rel], fails = [...extra, ...r.fails]
    const rules = allowsSha(entry, sha12(path.join(dir, rel))) ? entry.rules : []
    rows.push({ file: rel, kind, m, warns: r.warns, kinds: r.kinds,
      fails: fails.filter((f) => !rules.includes(f.rule)), allowed: fails.filter((f) => rules.includes(f.rule)) })
  }
  for (const f of fullNames) add('characters/' + f, 'full', gameNames.includes(f) ? [] : [{ rule: 'game-lod-missing', msg: `no game LOD characters/game/${f}` }])
  for (const f of gameNames) add('characters/game/' + f, 'game')
  const gunNames = list(path.join(dir, 'characters/guns')), gunGames = list(path.join(dir, 'characters/guns/game'))
  const addGun = (rel, kind, extra = []) => {
    let m
    try { m = measureGun(path.join(dir, rel)) } catch (e) { m = { error: e.message } }
    const r = m.error ? { fails: [{ rule: 'glb', msg: m.error }], warns: [], kinds: {} } : checkGun(m, kind, modelId(rel))
    rows.push({ file: rel, kind, m, warns: r.warns, kinds: r.kinds, fails: [...extra, ...r.fails], allowed: [] }) // guns get no allowance
  }
  for (const f of gunNames) addGun('characters/guns/' + f, 'gun', gunGames.includes(f) ? [] : [{ rule: 'gun-game-missing', msg: `no game gun characters/guns/game/${f}` }])
  for (const f of gunGames) addGun('characters/guns/game/' + f, 'gun-game')
  for (const f of list(path.join(dir, 'characters/bodies'))) {
    const rel = 'characters/bodies/' + f
    let m, r
    try { m = measureGun(path.join(dir, rel)); r = checkBody(m, bodyBounds(path.join(dir, rel))) } catch (e) { m = { error: e.message }; r = { fails: [{ rule: 'glb', msg: e.message }], warns: [], kinds: {} } }
    rows.push({ file: rel, kind: 'body', m, warns: r.warns, kinds: r.kinds, fails: r.fails, allowed: [] }) // no allowance
  }
  const stale = [], config = configErrors(allow, allClips)
  for (const [rel, { rules }] of Object.entries(allow)) {
    if (NEVER_ALLOW.includes(modelId(rel))) continue // a config error, never applied
    const row = rows.find((r) => r.file === rel)
    if (!row) continue // another service's folder
    if (!allowsSha(allow[rel], sha12(path.join(dir, rel)))) { stale.push(`${rel}: allowed version ${allow[rel].sha} was replaced, the new file gets no allowance`); continue }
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

/** The menagerieModelClips.json lines for the full models in <folder>/characters (all, or the ids given). */
function clipList(dir, ids) {
  const d = dir && path.join(dir, 'characters')
  if (!d || !fs.existsSync(d)) { console.error('usage: node scripts/art-check.mjs --clip-list <art folder> [model id...]'); return 2 }
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.glb')).sort()) {
    const id = modelId(f)
    if (!ids.length || ids.includes(id)) console.log(`  ${JSON.stringify(id)}: ${JSON.stringify(measure(path.join(d, f)).clips.map((c) => c.name).sort())},`)
  }
  return 0
}

async function main(argv) {
  const reportOnly = argv.includes('--report'), dir = argv.filter((a) => a !== '--report')[0]
  if (!dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-check.mjs [--report] <art folder>'); return 2 }
  const t0 = Date.now(), { text, failed } = report(checkFolder(dir))
  console.log(text)
  // per-character budget table (scripts/art-budget.mjs, Of Fire and Fang CA1-CA5): fails with the measured number
  const budgets = (await import('./art-budget.mjs')).checkBudgets(dir)
  for (const l of budgets.lines) console.log(l)
  // held props baked into a character (scripts/art-prop.mjs, Fang hero axe 2026-12-18): head up, edge leading, fist at the end
  const props = (await import('./art-prop.mjs')).checkProps(dir)
  for (const l of props.lines) console.log(l)
  console.log(`art-check ${reportOnly ? '(report mode) ' : ''}${dir}: ${Date.now() - t0} ms`)
  return (failed || budgets.failed || props.failed) && !reportOnly ? 1 : 0
}

// run as a script (compare real paths: /var vs /private/var on macOS must not skip the gate)
if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  const argv = process.argv.slice(2)
  // per-model clip pose check (scripts/art-pose.mjs), not part of the default gate
  if (argv[0] === '--clip-pose') import('./art-pose.mjs').then((p) => { process.exitCode = p.main(argv.slice(1)) })
  else if (argv[0] === '--clip-list') process.exitCode = clipList(argv[1], argv.slice(2))
  else main(argv).then((code) => { process.exitCode = code })
}
