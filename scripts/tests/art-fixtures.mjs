// Tiny GLB fixtures for scripts/art-check.mjs (scripts/tests/test_art_image.sh). Plain Node, no packages.
// Each file carries only what the gate reads (accessor counts, skins, clip times, image headers), so it stays < 10 KB
// (except the file-size case, padded on purpose; it is generated in a temp folder, never committed).
//   node scripts/tests/art-fixtures.mjs <out folder> <case> [model id=beast]
// Cases: pass, no-move, no-attack, no-hit, no-die, short-clip, triangles, joints, image-size, file-size,
//        game-lod-missing, extension, anim-inputs, game-triangles, game-joints, game-joints-subset,
//        game-joints-renamed, all-clips, all-clips-missing
// Gun cases (G5, plan 18; characters/guns/ + characters/guns/game/): gun-pass (a 1 m rod), gun-triangles,
//        gun-no-muzzle, gun-skinned, gun-game-primitives, gun-long (a 2 m gun)
// Clip pose cases (scripts/art-pose.mjs, model id mummy): pose-pass, pose-floor, pose-hands-high, pose-reach,
//        pose-length, pose-start, pose-face-down, pose-end-upright, pose-foot-slide, pose-end-idle, pose-missing
//        Cloak hem cases (model id gunner, a 2-joint cloak on the Spine): pose-hem-pass, pose-hem-into, pose-hem-no-cloak
//        Hip string cases (gunner, cloak + a 2-joint string chain on the Hips): pose-strings-pass, pose-strings-still,
//        pose-strings-up, pose-strings-none (no string joints: not judged); with a right thigh (UpLeg -> Leg):
//        pose-strings-near (die ends on the thigh, walk 20 deg forward), pose-strings-far (die ends raked out past the
//        hip), pose-strings-fwd (walk juts 60 deg forward of the thigh)
// Motion cases (scripts/art-motion.mjs, model id werewolf; writes <out>/art, <out>/sources, <out>/art-sources.json):
//        motion-pass, motion-wing, motion-sign, motion-slide, motion-flip, motion-bend, motion-jitter, motion-sink, motion-float,
//        motion-loop, motion-hip-lift, motion-no-record, motion-joints, motion-units
import fs from 'fs'
import path from 'path'

const png = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6; return b }
const jpeg = (w, h) => { const b = Buffer.alloc(2 + 18 + 19); b.writeUInt16BE(0xffd8, 0); b.writeUInt16BE(0xffe0, 2); b.writeUInt16BE(16, 4); b.write('JFIF', 6, 'latin1'); b.writeUInt16BE(0xffc0, 20); b.writeUInt16BE(17, 22); b[24] = 8; b.writeUInt16BE(h, 25); b.writeUInt16BE(w, 27); b[29] = 3; return b }
const webp = (w, h) => { const b = Buffer.alloc(30); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(22, 4); b.write('WEBPVP8X', 8, 'latin1'); b.writeUInt32LE(10, 16); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b }

/** One GLB: `clips` = [[name, seconds]], `images` = header buffers, `pad` = extra bytes in BIN.
 *  Skin joints are distinct named nodes, `mixamorig:J<i>` (so a smaller LOD's joints are a by-name subset of the full
 *  model's); `rename` maps a joint index to another name (the game-joints-renamed case, M8). */
export function glb({ tris = 1000, primitives = 1, materials = 1, joints = 30, rename = {}, clips = [], images = [], required = [], pad = 0, flatTimes = false, props = [], propScale = null }) {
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
    const a = { name, channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }], samplers: [{ input: accessors.length - 2, output: accessors.length - 1 }] }
    if (propScale) { // a clip that keys a prop node's scale (prop-scale case)
      accessors.push({ componentType: 5126, type: 'VEC3', count: 2 })
      a.samplers.push({ input: accessors.length - 3, output: accessors.length - 1 }); a.channels.push({ sampler: 1, target: { node: 1 + joints + props.indexOf(propScale), path: 'scale' } })
    }
    return a
  })
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, skin: 0, ...(joints ? { children: Array.from({ length: joints }, (_, i) => i + 1) } : {}) },
      ...Array.from({ length: joints }, (_, i) => ({ name: rename[i] ?? `mixamorig:J${i}` })), ...props.map((name) => ({ name }))],
    meshes, accessors, animations, skins: [{ joints: Array.from({ length: joints }, (_, i) => i + 1) }],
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

const WEAPONS = ['prop_bow', 'prop_sword', 'prop_axe', 'prop_pike', 'prop_quiver']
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
    case 'game-joints': return { full, game: { ...game, joints: 60 } }
    case 'game-joints-subset': return { full, game: { ...game, joints: 22 } }
    case 'game-joints-renamed': return { full, game: { ...game, joints: 22, rename: { 21: 'mixamorig:Extra' } } } // fewer joints, one not in the full model (M8)
    // F2b (AD fail 2026-12-19): a file whose props the code shows (all four weapon bones) may not key a prop's scale;
    // a file whose clips switch their own props (the workers) may
    case 'prop-scale': return both({ props: WEAPONS, propScale: 'prop_bow' })
    case 'prop-scale-arrow': return both({ props: [...WEAPONS, 'bow_arrow'], propScale: 'bow_arrow' })
    case 'prop-scale-clip-props': return both({ props: ['prop_basket', 'prop_axe'], propScale: 'prop_basket' })
    case 'weapons-no-scale': return both({ props: WEAPONS })
    case 'all-clips': return both({ clips: EXTRAS })
    case 'all-clips-missing': return { full: { ...full, clips: EXTRAS }, game: { ...game, clips: EXTRAS.filter(([n]) => n !== 'bite' && n !== 'takeoff') } }
    default: throw new Error(`unknown case ${name}`)
  }
}

// ---------- clip pose fixtures (scripts/art-pose.mjs; plan feedback-2026-12-11 step 2a, CTO M2/M3, A1) ----------
// A 7-joint stick rig under a root scaled 0.01 (Mixamo-style centimetres): Hips (1 m up) -> Spine -> Head (1.65 m),
// hands on the Spine, feet on the Hips (0.1 m up). The model faces +Z. Clips are keyed tracks: [node, path, times, values].
const HIPS = 1, SPINE = 2, HEAD = 3, LHAND = 4, RHAND = 5, LFOOT = 6, RFOOT = 7, CLOAK1 = 9, CLOAK2 = 10, STRING1 = 11, STRING2 = 12, RUPLEG = 13, RLEG = 14, LARM = 15, RARM = 16, PIKE = 17
/** the right hand's fingers (fang-vampire fixtures): Index, Middle, Ring, Pinky x joints 1-3 at FING + 3 f + k, along +Y */
const FING = 18
/** the soldier's axe (pose-pike-*, pose-axe-*): the left hand's fingers at LFING.., prop_axe under the right hand at AXE.
 *  Both fists close 11 cm up their hand (the mean of finger joints at 8, 11, 14 cm); prop_axe sits in the right fist with
 *  its +Y (the haft) along +X, through the left fist 50 cm away; one-hand: the haft points up (+Y), the v51 grip */
const LFING = 30, AXE = 42
const qz = (deg) => [0, 0, Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)]
/** The cloak swung `deg` about Z (the hem hangs 60 cm down: + swings it to +X, the Gunner's left), swaying 10 deg. */
const swing = (s, deg) => [[CLOAK1, 'rotation', keys(3, s), [deg - 5, deg + 5, deg - 5].flatMap(qz)]]
const qx = (deg) => [Math.sin((deg * Math.PI) / 360), 0, 0, Math.cos((deg * Math.PI) / 360)]
const keys = (n, s) => Array.from({ length: n }, (_, i) => (s * i) / (n - 1))
/** The die clip's string chain (hangs 20 cm down the Hips' front) swung about X through these angles (deg; 0 = hanging). */
const stringDie = (s, degs) => [...still(s), [STRING1, 'rotation', keys(degs.length, s), degs.flatMap(qx)]]
const still = (s, hips = [0, 100, 0]) => [[HIPS, 'translation', [0, s], [...hips, ...hips]]]
/** Hands held `x` cm either side of the spine (left +X; negative: crossed), for the whole clip (handsApart). */
/** Hands moving through [t, x] keys (x as in handsAt). */
const handsKeys = (s, k) => [...still(s), [LHAND, 'translation', k.map((p) => p[0]), k.flatMap(([, x]) => [x, 10, 0])], [RHAND, 'translation', k.map((p) => p[0]), k.flatMap(([, x]) => [-x, 10, 0])]]
const handsAt = (s, x) => [...still(s), [LHAND, 'translation', [0, s], [x, 10, 0, x, 10, 0]], [RHAND, 'translation', [0, s], [-x, 10, 0, -x, 10, 0]]]
/** The right hand's four fingers bent `deg` at every joint for the whole clip (0 = straight, 25 = a hooked claw, 80 = a fist). */
const fingersAt = (s, deg) => Array.from({ length: 12 }, (_, i) => [FING + i, 'rotation', [0, s], [...qx(deg), ...qx(deg)]])
/** The drag (hide-drag) in place: each foot planted for half the `s` s loop moving forward `stride` cm (+Z; he walks
 *  backward at 1.0 m/s, so 60 cm in 0.6 s matches), then lifted 20 cm and carried back. `dup`: the first key held one
 *  frame longer (a duplicated first frame: the hitch). */
function dragKeys(s = 1.2, { stride = 60, dup = false } = {}) {
  const n = 13, t = keys(n, s), foot = (u) => { u %= 1; return u <= 0.5 ? [-stride / 2 + 2 * stride * u, -90] : [stride / 2 - 2 * stride * (u - 0.5), u >= 1 - 1e-9 ? -90 : -70] }
  const tr = (side, ph) => { const v = t.map((x) => { const [z, y] = foot(x / s + ph); return [side * 10, y, z] })
    return dup ? [[0, ...t.map((x) => x + 1 / 30)], [v[0], ...v]] : [t, v] }
  return [...still(dup ? s + 1 / 30 : s), ...[[LFOOT, 1, 0], [RFOOT, -1, 0.5]].map(([node, side, ph]) => { const [tt, v] = tr(side, ph); return [node, 'translation', tt, v.flat()] })]
}
/** The soldier's pike (prop_pike on the Hips, its +Y turned forward): the grip at [t, z cm, y cm] keys; its head sits
 *  2.432 m ahead of the grip, so a grip at z 0 puts the head 2.43 m in front of the Hips. */
const pikeKeys = (k) => [...still(1), [PIKE, 'translation', k.map((p) => p[0]), k.flatMap(([, z, y = 0]) => [-20, y, z])], [PIKE, 'rotation', [0, 1], [...qx(90), ...qx(90)]]]
/** The axe clips: carried still, and a chop driving both fists from 30 cm back (0.5 s) to 1.3 m ahead at 1.3 s. */
const axeClips = (late = false) => {
  const t = [0, 0.5, late ? 1.8 : 1.3, 2], z = [0, -30, 130, late ? 130 : 0]
  return { idle_axe: still(2), walk_axe: still(1.2), run_axe: still(0.7),
    attack_axe: [...still(2), [LHAND, 'translation', t, z.flatMap((v) => [25, 10, v])], [RHAND, 'translation', t, z.flatMap((v) => [-25, 10, v])]] }
}
/** Board-stiff rise: the body pivots up from the heels, `from` -> `to` degrees about X (-90 = lying face up). */
function rise(s, { from = -90, to = 0, slide = 0, n = 13 } = {}) {
  const t = keys(n, s), th = t.map((x) => from + ((to - from) * x) / s)
  const r = (d) => (d * Math.PI) / 180
  return [[HIPS, 'rotation', t, th.flatMap(qx)],
    [HIPS, 'translation', t, th.flatMap((d, i) => [0, 10 + 90 * Math.cos(r(d)), 90 * Math.sin(r(d)) + (slide * t[i]) / s])]]
}
/** Two-handed reach: the hands go from the sides to `reach` cm ahead at `y` cm above the Spine, then back. */
function grasp(s, { reach = 50, y = 15, endHips = 100 } = {}) {
  const t = [0, s / 2, s]
  return [[LHAND, 'translation', t, [25, 10, 0, 20, y, reach, 25, 10, 0]], [RHAND, 'translation', t, [-25, 10, 0, -20, y, reach, -25, 10, 0]],
    [HIPS, 'translation', [0, s], [0, 100, 0, 0, endHips, 0]]]
}
export function poseClips(name) {
  const c = { idle: still(2), walk: still(1), hit: still(0.6), die: still(2), attack: grasp(1.6), rise: rise(3) }
  switch (name) {
    case 'pose-pass': break
    case 'pose-floor': c.die = still(2, [0, 5, 0]); break
    case 'pose-hands-high': c.attack = grasp(1.6, { y: 40 }); break
    case 'pose-reach': c.attack = grasp(1.6, { reach: 20 }); break
    case 'pose-length': c.attack = grasp(3); break
    case 'pose-start': c.rise = still(3); break
    case 'pose-face-down': c.rise = rise(3, { from: 90 }); break
    case 'pose-end-upright': c.rise = rise(3, { to: -30 }); break
    case 'pose-foot-slide': c.rise = rise(3, { slide: 20 }); break
    case 'pose-end-idle': c.attack = grasp(1.6, { endHips: 92 }); break
    case 'pose-missing': delete c.rise; break
    // the strafes: moving right (-X) the hem trails to +X; moving left (+X) to -X
    case 'pose-hem-pass': case 'pose-hem-no-cloak': Object.assign(c, { run: still(0.5), run_right: swing(0.5, 30), walk_right: swing(1, 30), run_left: swing(0.5, -30), walk_left: swing(1, -30) }); break
    case 'pose-strings-pass': case 'pose-strings-still': case 'pose-strings-up': case 'pose-strings-none':
      Object.assign(c, { run: still(0.5), run_right: swing(0.5, 30), walk_right: swing(1, 30), run_left: swing(0.5, -30), walk_left: swing(1, -30) })
      if (name === 'pose-strings-pass') c.die = stringDie(2, [0, 50, 70, 80])
      if (name === 'pose-strings-still') c.die = stringDie(2, [0, 0])
      if (name === 'pose-strings-up') c.die = stringDie(2, [0, 90, 150])
      break
    // + X rotation swings the string back (-Z), - forward
    case 'pose-strings-near': case 'pose-strings-far': case 'pose-strings-fwd':
      Object.assign(c, { run: still(0.5), run_right: swing(0.5, 30), walk_right: swing(1, 30), run_left: swing(0.5, -30), walk_left: swing(1, -30) })
      c.die = stringDie(2, name === 'pose-strings-far' ? [0, 50, 80] : [0, 50, 20, 10])
      c.walk = stringDie(1, name === 'pose-strings-fwd' ? [0, -30, -60, -30] : [0, 20, -20, 0])
      break
    // handsApart (fang-vampire): shoulders 36 cm apart; hands at 25 cm pass, 8 cm come too close, -5 cm cross
    // get-up judged on its last 1.0 s, lie-down on 0-2.0 s: crossing outside the window passes (lying, on the ground)
    // the claw rake (owner 2026-12-19): the head whips 40 deg / the left foot hops 20 cm forward
    case 'pose-rake-head': case 'pose-rake-feet':
      Object.assign(c, { run: still(0.5), 'get-up': handsAt(2.5, 25), 'lie-down': handsAt(2.5, 25) })
      if (name === 'pose-rake-head') c.attack = [...grasp(1.6), [HEAD, 'rotation', [0, 0.8, 1.6], [0, 40, 0].flatMap(qy)]]
      if (name === 'pose-rake-feet') c.attack = [...grasp(1.6), [LFOOT, 'translation', [0, 0.8, 1.6], [10, -90, 0, 10, -80, 20, 10, -90, 0]]]
      break
    case 'pose-apart-pass': case 'pose-apart-no-arms': case 'pose-apart-close': case 'pose-apart-crossed': case 'pose-apart-getup-end': case 'pose-apart-liedown-start': case 'pose-apart-liedown-crouch':
      Object.assign(c, { run: still(0.5), 'get-up': handsKeys(2.5, [[0, -5], [1.2, -5], [1.5, 25], [2.5, 25]]), 'lie-down': handsKeys(2.5, [[0, 25], [2.0, 25], [2.3, -5], [2.5, -5]]) })
      if (name === 'pose-apart-close') c.idle = handsAt(2, 8)
      if (name === 'pose-apart-crossed') c.idle = handsAt(2, -5)
      if (name === 'pose-apart-getup-end') c['get-up'] = handsKeys(2.5, [[0, 25], [2.0, 25], [2.5, -5]])
      if (name === 'pose-apart-liedown-start') c['lie-down'] = handsKeys(2.5, [[0, -5], [0.5, 25], [2.5, 25]])
      if (name === 'pose-apart-liedown-crouch') c['lie-down'] = handsKeys(2.5, [[0, 25], [0.9, 25], [1.3, -5], [1.7, -5], [2.0, 25], [2.5, 25]])
      break
    // the soldier's pike thrust (AD aa02d8b6): chamber 1.1 m back at 0.17 s, contact 2.93 m at 0.43 s (1.6 m of travel);
    // short: 0.3 m back (0.8 m); high: the head lifted 60 cm (1.6 m up); late: the contact at 0.8 s
    case 'pose-pike-pass': case 'pose-pike-short': case 'pose-pike-high': case 'pose-pike-late': {
      const k = { 'pose-pike-pass': [[0, 0], [0.17, -110], [0.43, 50], [1, 0]], 'pose-pike-short': [[0, 0], [0.17, -30], [0.43, 50], [1, 0]],
        'pose-pike-high': [[0, 0], [0.17, -110, 60], [0.43, 50, 60], [1, 0, 60]], 'pose-pike-late': [[0, 0], [0.17, -110], [0.8, 50], [1, 40]] }[name]
      Object.assign(c, { idle_pike: still(2), attack_pike: pikeKeys(k) }, axeClips())
      break
    }
    // feedback 2026-12-19 13bef1b6 (brief 12.4): the axe in both fists (propGrip) and its chop's contact (propTravel);
    // one-hand: the v51 grip (the haft up from the right fist, the left fist 50 cm off it); late: the contact at 1.8 s
    case 'pose-axe-pass': case 'pose-axe-one-hand': case 'pose-axe-late':
      Object.assign(c, { idle_pike: still(2), attack_pike: pikeKeys([[0, 0], [0.17, -110], [0.43, 50], [1, 0]]) }, axeClips(name === 'pose-axe-late'))
      break
    // feedback 2026-12-19 (brief 12.2): the claw rake an open claw (handOpen), the held loops seamless (loopSeam) and the
    // drag's planted feet matched to 1.0 m/s (footSlide); fist: every finger joint 80 deg; seam: feed ends with the head
    // turned 10 deg; dup: the drag's first frame held (the hitch); slide: a 40 cm stance in 0.6 s (0.67 m/s)
    case 'pose-rake-open': case 'pose-rake-fist': case 'pose-loop-seam': case 'pose-loop-dup': case 'pose-loop-slide':
      Object.assign(c, { run: still(0.5), 'get-up': handsAt(2.5, 25), 'lie-down': handsAt(2.5, 25) })
      if (name === 'pose-rake-fist') c.attack = [...grasp(1.6), ...fingersAt(1.6, 80)]
      if (name === 'pose-loop-seam') c.feed = [...still(2), [HEAD, 'rotation', [0, 2], [...qx(0), ...qx(10)]]]
      if (name === 'pose-loop-dup') c['hide-drag'] = dragKeys(1.2, { dup: true })
      if (name === 'pose-loop-slide') c['hide-drag'] = dragKeys(1.2, { stride: 40 })
      break
    case 'pose-hem-into': Object.assign(c, { run: still(0.5), run_right: swing(0.5, 30), walk_right: swing(1, 30), run_left: swing(0.5, 30), walk_left: swing(1, -30) }); break
    default: throw new Error(`unknown pose case ${name}`)
  }
  // every fang-vampire fixture: an open claw in the rake and the held loops (feed, hide-drag, hide-drag-hold) unless set
  if (vampireCase(name)) {
    if (!c.attack.some(([node]) => node >= FING)) c.attack = [...c.attack, ...fingersAt(1.6, 25)]
    c.feed ??= still(2); c['hide-drag'] ??= dragKeys(); c['hide-drag-hold'] ??= still(2.4)
  }
  return c
}
const vampireCase = (name) => /^pose-(apart|rake|loop)/.test(name)
/** A rig-only GLB with these clips (no mesh: the pose check reads only nodes, the skin's joints and the animations). */
export function poseGlb(clips, { cloak = false, strings = false, thigh = false, arms = false, pike = false, fingers = false, axe = null } = {}) {
  const parts = [], bufferViews = [], accessors = []
  let at = 0
  const acc = (arr, type) => {
    const b = Buffer.alloc(arr.length * 4); arr.forEach((v, i) => b.writeFloatLE(v, i * 4))
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); parts.push(b); at += b.length
    const k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, type, count: arr.length / k, ...(type === 'SCALAR' ? { min: [arr[0]], max: [arr[arr.length - 1]] } : {}) })
    return accessors.length - 1
  }
  const animations = Object.entries(clips).map(([name, tracks]) => {
    const samplers = tracks.map(([, p, times, values]) => ({ input: acc(times, 'SCALAR'), output: acc(values, p === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' }))
    return { name, samplers, channels: tracks.map(([node, p], i) => ({ sampler: i, target: { node, path: p } })) }
  })
  const n = (name, translation, children) => ({ name: `mixamorig:${name}`, translation, ...(children ? { children } : {}) })
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 8] }],
    nodes: [{ name: 'rig', scale: [0.01, 0.01, 0.01], children: [HIPS] }, n('Hips', [0, 100, 0], [SPINE, LFOOT, RFOOT, ...(strings ? [STRING1] : []), ...(thigh ? [RUPLEG] : []), ...(pike ? [PIKE] : [])]), n('Spine', [0, 30, 0], [HEAD, LHAND, RHAND, ...(cloak ? [CLOAK1] : []), ...(arms ? [LARM, RARM] : [])]),
      n('Head', [0, 35, 0]), n('LeftHand', [25, 10, 0]), n('RightHand', [-25, 10, 0]), n('LeftFoot', [10, -90, 0]), n('RightFoot', [-10, -90, 0]), { name: 'body', skin: 0 },
      ...(cloak || strings ? [n('Cloak1', [0, 25, -12], [CLOAK2]), n('Cloak2', [0, -60, 0])] : []),
      ...(strings ? [n('StringR1', [-10, -10, 15], [STRING2]), n('StringR2', [0, -20, 0])] : []),
      ...(thigh ? [n('RightUpLeg', [-10, -5, 8], [RLEG]), n('RightLeg', [0, -40, 0])] : []),
      // the shoulders sit at fixed indices LARM/RARM: absent optional joints before them become unreachable pads
      ...(arms ? [...Array(LARM - 9 - (cloak || strings ? 2 : 0) - (strings ? 2 : 0) - (thigh ? 2 : 0)).fill({ name: 'pad' }), n('LeftArm', [18, 25, 0]), n('RightArm', [-18, 25, 0])] : [])],
    skins: [{ joints: [HIPS, SPINE, HEAD, LHAND, RHAND, LFOOT, RFOOT, ...(cloak || strings ? [CLOAK1, CLOAK2] : []), ...(strings ? [STRING1, STRING2] : []), ...(thigh ? [RUPLEG, RLEG] : []), ...(arms ? [LARM, RARM] : []), ...(pike ? [PIKE] : [])] }], animations, accessors, bufferViews, buffers: [{ byteLength: at }],
  }
  // the pike sits at fixed index PIKE, after pads
  if (pike) json.nodes.push(...Array(PIKE - json.nodes.length).fill({ name: 'pad' }), { name: 'prop_pike', translation: [-20, 0, 0] })
  // the fingers sit at fixed indices FING..FING+11 under RightHand, each 3 cm bones along +Y, after pads
  if (fingers) {
    json.nodes.push(...Array(FING - json.nodes.length).fill({ name: 'pad' }))
    ;['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, i) => [1, 2, 3].forEach((k) => json.nodes.push(n(`RightHand${f}${k}`, k === 1 ? [0, 8, 0] : [0, 3, 0], k < 3 ? [FING + 3 * i + k] : undefined))))
    json.nodes[RHAND] = { ...json.nodes[RHAND], children: [0, 1, 2, 3].map((i) => FING + 3 * i) }
    json.skins[0].joints.push(...Array.from({ length: 12 }, (_, i) => FING + i))
  }
  if (axe) {
    json.nodes.push(...Array(LFING - json.nodes.length).fill({ name: 'pad' }))
    ;['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, i) => [1, 2, 3].forEach((k) => json.nodes.push(n(`LeftHand${f}${k}`, k === 1 ? [0, 8, 0] : [0, 3, 0], k < 3 ? [LFING + 3 * i + k] : undefined))))
    json.nodes[LHAND] = { ...json.nodes[LHAND], children: [0, 1, 2, 3].map((i) => LFING + 3 * i) }
    json.nodes.push({ name: 'prop_axe', translation: [0, 11, 0], rotation: axe === 'one-hand' ? [0, 0, 0, 1] : qz(-90) })
    json.nodes[RHAND] = { ...json.nodes[RHAND], children: [...json.nodes[RHAND].children, AXE] }
    json.skins[0].joints.push(...Array.from({ length: 12 }, (_, i) => LFING + i), AXE)
  }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts), chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}
/** Full rig (every clip) and game LOD rig (walk/attack/hit/die, as F4) for one pose case. */
export function writePose(dir, name, id = 'mummy') {
  const c = poseClips(name), { idle, rise: r, ...game } = c // eslint-disable-line no-unused-vars
  fs.mkdirSync(path.join(dir, 'characters/game'), { recursive: true })
  const cloak = (name.startsWith('pose-hem') && name !== 'pose-hem-no-cloak') || name.startsWith('pose-strings')
  const strings = name.startsWith('pose-strings') && name !== 'pose-strings-none'
  const thigh = ['pose-strings-near', 'pose-strings-far', 'pose-strings-fwd'].includes(name)
  const arms = (name.startsWith('pose-apart') && name !== 'pose-apart-no-arms') || name.startsWith('pose-rake')
  const pike = name.startsWith('pose-pike') || name.startsWith('pose-axe'), axe = pike ? (name === 'pose-axe-one-hand' ? 'one-hand' : 'two-hand') : null
  const fingers = vampireCase(name) || !!axe
  fs.writeFileSync(path.join(dir, `characters/${id}.glb`), poseGlb(c, { cloak, strings, thigh, arms: arms || name.startsWith('pose-loop'), pike, fingers, axe }))
  fs.writeFileSync(path.join(dir, `characters/game/${id}.glb`), poseGlb(game, { cloak, strings, thigh, arms: arms || name.startsWith('pose-loop'), pike, fingers, axe }))
}

// ---------- motion fixtures (scripts/art-motion.mjs; plan feedback-2026-12-11 "Werewolf redo" step 2, CTO W1-W5) ----------
// A 17-joint Mixamo-named stick rig under a root scaled 0.01 (centimetres), facing +Z: Hips 1 m up, Spine, Head,
// T-pose arms (Arm, ForeArm, Hand along X), legs UpLeg -> Leg (45 cm) -> Foot (45 cm) -> ToeBase (toes on the floor).
// The walk is a real in-place cycle (2-link IK, 20 keys/s): each toe moves back at 0.8 m/s while down, then swings.
const M = { HIPS: 1, SPINE: 2, HEAD: 3, LARM: 4, LFORE: 5, LHAND: 6, RARM: 7, RFORE: 8, RHAND: 9, LUP: 10, LLEG: 11, LFOOT: 12, LTOE: 13, RUP: 14, RLEG: 15, RFOOT: 16, RTOE: 17 }
const qy = (deg) => [0, Math.sin((deg * Math.PI) / 360), 0, Math.cos((deg * Math.PI) / 360)]
const neg = (q) => q.map((x) => -x)
/** Leg angles (deg) putting the foot joint `dz` cm ahead of / `dy` cm below the hip joint: [thigh forward swing, knee fold]. */
function legIK(dz, dy, L = 45) {
  const d = Math.min(Math.hypot(dz, dy), 2 * L - 1e-6), k = Math.PI - Math.acos((2 * L * L - d * d) / (2 * L * L))
  const a = Math.atan2(dz, dy) + Math.acos(d / (2 * L))
  return [(a * 180) / Math.PI, (k * 180) / Math.PI]
}
/** The in-place walk: Hips 95 cm (hip joints 90), a 1 s cycle, stance z +20 -> -20 cm, swing lifted 10 cm. */
function walkTracks(s = 1, n = 21) {
  const t = keys(n, s), foot = (u) => (u < 0.5 ? [20 - 80 * u, 85] : [-20 + 80 * (u - 0.5), 85 - 10 * Math.sin(Math.PI * (u - 0.5) * 2)])
  const legs = [[M.LUP, M.LLEG, M.LFOOT, 0], [M.RUP, M.RLEG, M.RFOOT, 0.5]].flatMap(([up, leg, ft, ph]) => {
    const ang = t.map((x) => legIK(...foot(((x / s) + ph) % 1)))
    return [[up, 'rotation', t, ang.flatMap(([a]) => qx(-a))], [leg, 'rotation', t, ang.flatMap(([, k]) => qx(k))], [ft, 'rotation', t, ang.flatMap(([a, k]) => qx(a - k))]]
  })
  return [[M.HIPS, 'translation', [0, s], [0, 95, 0, 0, 95, 0]], ...legs]
}
const hipsAt = (s, y = 100) => [M.HIPS, 'translation', [0, s], [0, y, 0, 0, y, 0]]
export function motionClips(name) {
  const sway = keys(5, 2), c = {
    idle: [hipsAt(2), [M.SPINE, 'rotation', sway, sway.flatMap((x) => qx(2 * Math.sin(Math.PI * x)))]],
    walk: walkTracks(),
    attack: [hipsAt(1.2), [M.RFORE, 'rotation', [0, 0.6, 1.2], [...qy(0), ...qy(90), ...qy(0)]]],
    hit: [hipsAt(0.6), [M.SPINE, 'rotation', [0, 0.3, 0.6], [...qx(0), ...qx(-10), ...qx(0)]]],
    die: [hipsAt(2)],
  }
  const t19 = keys(19, 0.6)
  switch (name) {
    case 'motion-pass': case 'motion-float': case 'motion-no-record': case 'motion-joints': case 'motion-units': case 'motion-wing': break
    // F2b: a bow's arrow handed to the game at the loose goes back into the quiver in one frame (60 cm jump + turn): not a flip;
    // the same turn with no jump is one
    case 'motion-release': c.hit.push([19, 'translation', [0, 0.3, 0.3001, 0.6], [0, 10, 0, 0, 10, 0, 0, 70, 0, 0, 70, 0]], [19, 'rotation', [0, 0.3, 0.3001, 0.6], [...qx(0), ...qx(0), ...qx(120), ...qx(120)]]); break
    case 'motion-arrow-flip': c.hit.push([19, 'rotation', [0, 0.3, 0.3001, 0.6], [...qx(0), ...qx(0), ...qx(120), ...qx(120)]]); break
    case 'motion-sign': c.idle[1] = [M.SPINE, 'rotation', sway, sway.flatMap((x, i) => (i % 2 ? neg : (q) => q)(qx(2 * Math.sin(Math.PI * x))))]; break
    case 'motion-slide': c.hit.push([M.LFOOT, 'translation', [0, 0.6], [0, -45, 0, 8, -45, 0]]); break
    case 'motion-flip': c.hit[1] = [M.SPINE, 'rotation', [0, 0.3, 0.3001, 0.6], [...qx(0), ...qx(0), ...qx(120), ...qx(120)]]; break // a pop between two frames
    case 'motion-bend': c.hit.push([M.LLEG, 'rotation', [0, 0.6], [...qx(-20), ...qx(-20)]]); break
    case 'motion-jitter': c.hit[1] = [M.SPINE, 'rotation', t19, t19.flatMap((_, i) => qx(i % 2 ? -6 : 6))]; break
    case 'motion-sink': c.die = [hipsAt(2, 97)]; break
    case 'motion-loop': c.idle[1] = [M.SPINE, 'rotation', [0, 2], [...qx(0), ...qx(30)]]; break
    case 'motion-hip-lift': c.die = [hipsAt(2, 105)]; break
    default: throw new Error(`unknown motion case ${name}`)
  }
  return c
}
/** A rig-only GLB (no mesh) with these clips; `lift` cm moves the whole rig up (float), `rename` renames joints, `scale` 1 = a centimetre file. */
export function motionGlb(clips, { lift = 0, rename = {}, scale = 0.01, wing = false, arrow = false } = {}) {
  const parts = [], bufferViews = [], accessors = []
  let at = 0
  const acc = (arr, type) => {
    const b = Buffer.alloc(arr.length * 4); arr.forEach((v, i) => b.writeFloatLE(v, i * 4))
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); parts.push(b); at += b.length
    const k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, type, count: arr.length / k, ...(type === 'SCALAR' ? { min: [arr[0]], max: [arr[arr.length - 1]] } : {}) })
    return accessors.length - 1
  }
  const animations = Object.entries(clips).map(([name, tracks]) => {
    const samplers = tracks.map(([, p, times, values]) => ({ input: acc(times, 'SCALAR'), output: acc(values, p === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' }))
    return { name, samplers, channels: tracks.map(([node, p], i) => ({ sampler: i, target: { node, path: p } })) }
  })
  const n = (name, translation, children) => ({ name: `mixamorig:${rename[name] ?? name}`, translation, ...(children ? { children } : {}) })
  const arm = (s, x) => [n(`${s}Arm`, [15 * x, 15, 0], [M[`${s[0]}FORE`]]), n(`${s}ForeArm`, [25 * x, 0, 0], [M[`${s[0]}HAND`]]), n(`${s}Hand`, [25 * x, 0, 0])]
  const leg = (s, x) => [n(`${s}UpLeg`, [10 * x, -5, 0], [M[`${s[0]}LEG`]]), n(`${s}Leg`, [0, -45, 0], [M[`${s[0]}FOOT`]]), n(`${s}Foot`, [0, -45, 0], [M[`${s[0]}TOE`]]), n(`${s}ToeBase`, [0, -5, 10])]
  const nodes = [{ name: 'rig', scale: [scale, scale, scale], translation: [0, lift / 100, 0], children: [M.HIPS] },
    n('Hips', [0, 100, 0], [M.SPINE, M.LUP, M.RUP]), n('Spine', [0, 20, 0], [M.HEAD, M.LARM, M.RARM, ...(wing || arrow ? [19] : [])]), n('Head', [0, 40, 0]),
    ...arm('Left', 1), ...arm('Right', -1), ...leg('Left', 1), ...leg('Right', -1), { name: 'body', skin: 0 },
    // motion-wing: a code-animated wing joint (vampireWings.ts poses it at load), static here 1.5 m down through the floor
    ...(wing ? [{ name: 'wing_L_digit1', translation: [0, -150, 0] }] : []), ...(arrow ? [{ name: 'bow_arrow', translation: [0, 10, 0] }] : [])]
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 18] }], nodes,
    skins: [{ joints: [...Array.from({ length: 17 }, (_, i) => i + 1), ...(wing || arrow ? [19] : [])] }], animations, accessors, bufferViews, buffers: [{ byteLength: at }],
  }
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts), chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]) }
  const out = Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, j), chunk(0x004e4942, bin)])
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8)
  return out
}
/**
 * Full rig (every clip) + game LOD (walk/attack/hit/die) under <dir>/art, the source clips under <dir>/sources/<id>-src.glb
 * (the case's own clips, except motion-hip-lift: the unlifted pass clips) and <dir>/art-sources.json recording them.
 */
export function writeMotion(dir, name, id = 'werewolf') {
  const c = motionClips(name), { idle, ...game } = c // eslint-disable-line no-unused-vars
  const opts = { lift: name === 'motion-float' ? 6 : 0, rename: name === 'motion-joints' ? { LeftForeArm: 'LeftElbow' } : {}, scale: name === 'motion-units' ? 1 : 0.01, wing: name === 'motion-wing', arrow: name === 'motion-release' || name === 'motion-arrow-flip' }
  const art = path.join(dir, 'art')
  fs.mkdirSync(path.join(art, 'characters/game'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'sources'), { recursive: true })
  fs.writeFileSync(path.join(art, `characters/${id}.glb`), motionGlb(c, opts))
  fs.writeFileSync(path.join(art, `characters/game/${id}.glb`), motionGlb(game, opts))
  const src = name === 'motion-hip-lift' ? motionClips('motion-pass') : c
  fs.writeFileSync(path.join(dir, `sources/${id}-src.glb`), motionGlb(Object.fromEntries(Object.entries(src).map(([k, v]) => [`Source ${k}`, v])), opts))
  const rec = Object.fromEntries(Object.keys(c).filter((k) => !(name === 'motion-no-record' && k === 'hit')).map((k) => [k, { file: `${id}-src.glb`, clip: `Source ${k}`, scale: 1 }]))
  fs.writeFileSync(path.join(dir, 'art-sources.json'), JSON.stringify({ [id]: rec }, null, 1))
}

export function write(dir, name, id = 'beast') {
  const { full, game } = fixture(name)
  fs.mkdirSync(path.join(dir, 'characters/game'), { recursive: true })
  fs.writeFileSync(path.join(dir, `characters/${id}.glb`), glb(full))
  if (game) fs.writeFileSync(path.join(dir, `characters/game/${id}.glb`), glb(game))
}

if (process.argv[1] && process.argv[1].endsWith('art-fixtures.mjs')) (process.argv[3].startsWith('gun-') ? writeGun : process.argv[3].startsWith('pose-') ? writePose : process.argv[3].startsWith('motion-') ? writeMotion : write)(process.argv[2], process.argv[3], process.argv[4])
