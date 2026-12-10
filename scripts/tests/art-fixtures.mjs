// Tiny GLB fixtures for scripts/art-check.mjs (scripts/tests/test_art_image.sh). Plain Node, no packages.
// Each file carries only what the gate reads (accessor counts, skins, clip times, image headers), so it stays < 10 KB
// (except the file-size case, padded on purpose; it is generated in a temp folder, never committed).
//   node scripts/tests/art-fixtures.mjs <out folder> <case> [model id=beast]
// Cases: pass, no-move, no-attack, no-hit, no-die, short-clip, triangles, joints, image-size, file-size,
//        game-lod-missing, extension, anim-inputs, game-triangles, game-joints, all-clips, all-clips-missing
// Gun cases (G5, plan 18; characters/guns/ + characters/guns/game/): gun-pass (a 1 m rod), gun-triangles,
//        gun-no-muzzle, gun-skinned, gun-game-primitives, gun-long (a 2 m gun)
import fs from 'fs'
import path from 'path'

const png = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6; return b }
const jpeg = (w, h) => { const b = Buffer.alloc(2 + 18 + 19); b.writeUInt16BE(0xffd8, 0); b.writeUInt16BE(0xffe0, 2); b.writeUInt16BE(16, 4); b.write('JFIF', 6, 'latin1'); b.writeUInt16BE(0xffc0, 20); b.writeUInt16BE(17, 22); b[24] = 8; b.writeUInt16BE(h, 25); b.writeUInt16BE(w, 27); b[29] = 3; return b }
const webp = (w, h) => { const b = Buffer.alloc(30); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(22, 4); b.write('WEBPVP8X', 8, 'latin1'); b.writeUInt32LE(10, 16); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b }

/** One GLB: `clips` = [[name, seconds]], `images` = header buffers, `pad` = extra bytes in BIN. */
export function glb({ tris = 1000, primitives = 1, materials = 1, joints = 30, clips = [], images = [], required = [], pad = 0, flatTimes = false }) {
  const accessors = [], bufferViews = [], parts = []
  let at = 0
  const view = (buf) => { bufferViews.push({ buffer: 0, byteOffset: at, byteLength: buf.length }); parts.push(buf); at += buf.length; const p = (4 - (at % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); at += p } return bufferViews.length - 1 }
  const per = Math.floor(tris / primitives)
  const meshes = [{ primitives: Array.from({ length: primitives }, (_, i) => {
    accessors.push({ componentType: 5126, type: 'VEC3', count: 3 })
    accessors.push({ componentType: 5125, type: 'SCALAR', count: 3 * (i === 0 ? tris - per * (primitives - 1) : per) })
    return { attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: Math.min(i, materials - 1) }
  }) }]
  const animations = clips.map(([name, seconds]) => {
    const t = Buffer.alloc(8); t.writeFloatLE(flatTimes ? seconds : 0, 0); t.writeFloatLE(seconds, 4) // [0, s]; anim-inputs case: [s, s]
    accessors.push({ bufferView: view(t), componentType: 5126, type: 'SCALAR', count: 2, min: [flatTimes ? seconds : 0], max: [seconds] })
    accessors.push({ componentType: 5126, type: 'VEC4', count: 2 })
    return { name, channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }], samplers: [{ input: accessors.length - 2, output: accessors.length - 1 }] }
  })
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, skin: 0 }],
    meshes, accessors, animations, skins: [{ joints: Array.from({ length: joints }, () => 0) }],
    materials: Array.from({ length: materials }, (_, i) => ({ name: `m${i}` })),
    images: images.map((b) => ({ bufferView: view(b), mimeType: 'image/png' })),
    ...(required.length ? { extensionsUsed: required, extensionsRequired: required } : {}),
  }
  if (pad) view(Buffer.alloc(pad))
  json.bufferViews = bufferViews
  json.buffers = [{ byteLength: at }]
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts)
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}

/** A gun GLB: a root node with the mesh and the anchor nodes as children (`anchors`: name -> [x, y, z] metres). */
export function gunGlb({ tris = 2000, primitives = 1, materials = 1, anchors = {}, skinned = false, images = [] }) {
  const base = JSON.parse(parseJson(glb({ tris, primitives, materials, joints: 0, images })))
  const names = Object.keys(anchors)
  base.nodes = [{ name: 'gun', mesh: 0, children: names.map((_, i) => i + 1) }, ...names.map((n) => ({ name: n, translation: anchors[n] }))]
  base.scenes = [{ nodes: [0] }]
  if (skinned) { base.skins = [{ joints: [1, 2] }]; base.nodes[0].skin = 0 } else delete base.skins
  delete base.animations
  return withJson(glb({ tris, primitives, materials, joints: 0, images }), base)
}
const parseJson = (buf) => buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')
/** The same GLB with its JSON chunk replaced. */
function withJson(buf, json) {
  const jsonLen = buf.readUInt32LE(12), rest = buf.subarray(20 + jsonLen)
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const h = Buffer.alloc(8); h.writeUInt32LE(j.length, 0); h.writeUInt32LE(0x4e4f534a, 4)
  const out = Buffer.concat([Buffer.alloc(12), h, j, rest])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}
const ROD = { grip: [0, 0, 0], support: [0, -0.02, 0.35], muzzle: [0, 0, 1.0], butt: [0, -0.03, -0.32] }

/** The full gun and game gun for one gun case. */
export function gunFixture(name) {
  const full = { tris: 2400, primitives: 2, materials: 2, anchors: ROD, images: [png(1024, 1024)] }
  const game = { tris: 380, primitives: 1, materials: 1, anchors: ROD, images: [png(128, 128)] }
  const { muzzle, ...noMuzzle } = ROD // eslint-disable-line no-unused-vars
  const long = { ...ROD, muzzle: [0, 0, 2.0] }
  switch (name) {
    case 'gun-pass': return { full, game }
    case 'gun-triangles': return { full: { ...full, tris: 3001 }, game }
    case 'gun-no-muzzle': return { full: { ...full, anchors: noMuzzle }, game: { ...game, anchors: noMuzzle } }
    case 'gun-skinned': return { full: { ...full, skinned: true }, game }
    case 'gun-game-primitives': return { full, game: { ...game, primitives: 2 } }
    case 'gun-long': return { full: { ...full, anchors: long }, game: { ...game, anchors: long } }
    default: throw new Error(`unknown gun case ${name}`)
  }
}

export function writeGun(dir, name, id = 'rod') {
  const { full, game } = gunFixture(name)
  fs.mkdirSync(path.join(dir, 'characters/guns/game'), { recursive: true })
  fs.writeFileSync(path.join(dir, `characters/guns/${id}.glb`), gunGlb(full))
  fs.writeFileSync(path.join(dir, `characters/guns/game/${id}.glb`), gunGlb(game))
}

const CLIPS = [['walk', 1.0], ['attack', 1.2], ['hit', 0.6], ['die', 2.0], ['idle', 3.0]]
const without = (name) => CLIPS.filter(([n]) => n !== name)
/** The vampire's extras (plan step 17): the game LOD must carry them all (rule game-clips-all). */
const EXTRAS = [...CLIPS, ['run', 0.8], ['bite', 1.5], ['hiss', 1.4], ['takeoff', 1.0], ['land', 0.9]]

/** The full model and game LOD for one case (game: null = no LOD). */
export function fixture(name) {
  const full = { tris: 12000, primitives: 2, materials: 2, joints: 52, clips: CLIPS, images: [png(1024, 1024), jpeg(512, 512)] }
  const game = { tris: 3000, primitives: 1, materials: 1, joints: 52, clips: CLIPS, images: [webp(256, 256)] }
  const both = (o) => ({ full: { ...full, ...o }, game: { ...game, ...o } })
  switch (name) {
    case 'pass': return { full, game }
    case 'no-move': return both({ clips: without('walk') })
    case 'no-attack': return both({ clips: without('attack') })
    case 'no-hit': return both({ clips: without('hit') })
    case 'no-die': return both({ clips: without('die') })
    case 'short-clip': return both({ clips: [...without('hit'), ['hit', 0.1]] })
    case 'triangles': return { full: { ...full, tris: 20001 }, game }
    case 'joints': return both({ joints: 66 })
    case 'image-size': return { full: { ...full, images: [png(4096, 4096)] }, game }
    case 'file-size': return { full: { ...full, pad: 3 * 1024 * 1024 }, game }
    case 'game-lod-missing': return { full, game: null }
    case 'extension': return { full: { ...full, required: ['KHR_draco_mesh_compression'] }, game }
    case 'anim-inputs': return { full: { ...full, flatTimes: true }, game }
    case 'game-triangles': return { full, game: { ...game, tris: 3501 } }
    case 'game-joints': return { full, game: { ...game, joints: 40 } }
    case 'all-clips': return both({ clips: EXTRAS })
    case 'all-clips-missing': return { full: { ...full, clips: EXTRAS }, game: { ...game, clips: EXTRAS.filter(([n]) => n !== 'bite' && n !== 'takeoff') } }
    default: throw new Error(`unknown case ${name}`)
  }
}

export function write(dir, name, id = 'beast') {
  const { full, game } = fixture(name)
  fs.mkdirSync(path.join(dir, 'characters/game'), { recursive: true })
  fs.writeFileSync(path.join(dir, `characters/${id}.glb`), glb(full))
  if (game) fs.writeFileSync(path.join(dir, `characters/game/${id}.glb`), glb(game))
}

if (process.argv[1] && process.argv[1].endsWith('art-fixtures.mjs')) (process.argv[3].startsWith('gun-') ? writeGun : write)(process.argv[2], process.argv[3], process.argv[4])
