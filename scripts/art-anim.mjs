// Animation cut-down shared by the full model and its game LOD (plan 2026-12-08 step 17b, CTO V2).
// Per channel: translation only on the Hips (and a bow's string/arrow), no scale tracks (but prop_* bones' show/hide scale, cut to its switches,
// except in a file whose props the code shows (WEAPON_BONES: Of Fire and Fang's soldier, F2b AD fail 2026-12-19): there no prop_* or bow_* scale at all), constant tracks at the rest pose dropped (other
// constant tracks keep 2 keys, or 1 when the source spans no time), at most MAX_FPS keys per second, then resample at TOLERANCE (a key goes when
// interpolating its kept neighbours lands within TOLERANCE on every component, as gltf-transform's resample()).
//
// The core (cutTrack, resample, cap) is plain JS on arrays, so scripts/tests/test_art_image.sh runs it on Node 16 with
// no packages. cutAnim(doc) applies it to a gltf-transform Document (art-lod.mjs uses it for the game LOD).
// Full model, run in node:22 with @gltf-transform/{core,extensions,functions}@4.2.1:
//   node scripts/art-anim.mjs <in.glb> <out.glb>
// Outputs go to the private art stage, never to git.

export const TOLERANCE = 1e-4
export const MAX_FPS = 30
/** Mixamo names the root bone mixamorig:Hips (mixamorig_Hips after some exporters, mixamorigHips after three.js's
 * FBXLoader + GLTFExporter: the fae, 2026-12-10), others just Hips. */
// a held prop's own bone (prop_<name>, e.g. Of Fire and Fang's villagers): its clips show it (scale 1) or hide it (0)
export const isProp = (name) => /(^|[:_|])prop_[A-Za-z0-9]+$/.test(name ?? '')
/** A prop bone's show/hide scale track: the keys where it switches and the ends (kept even when always shown, so a clip
 * never inherits the previous clip's hidden prop). */
export function propScale(times, values, tol = TOLERANCE) {
  const n = times.length, same = (i, j) => Math.abs(values[i * 3] - values[j * 3]) <= tol
  const keep = []
  for (let i = 0; i < n; i++) if (i === 0 || i === n - 1 || !same(i, i - 1) || !same(i, i + 1)) keep.push(i)
  if (!(times[n - 1] > times[0])) keep.splice(1)
  return { times: Float32Array.from(keep, (i) => times[i]), values: Float32Array.from(keep.flatMap((i) => [values[i * 3], values[i * 3 + 1], values[i * 3 + 2]])) }
}
/** A bow's moving parts (Of Fire and Fang's F2b soldier): the string's nock and the arrow move on their own (translation
 * kept) and the arrow shows only in the shot (its scale cut to switches, as a prop's). */
/** All four present = the code shows and hides the props (soldierWeapon.ts / fangLogic.ts propBones): a clip that keys
 *  their scale would overwrite that every frame and show all four weapons. */
export const WEAPON_BONES = ['prop_bow', 'prop_sword', 'prop_axe', 'prop_pike']
export const propsByCode = (names) => { const have = new Set(Array.from(names, (n) => String(n ?? '').replace(/^.*[:|]/, ''))); return WEAPON_BONES.every((n) => have.has(n)) }
export const isBowPart = (name) => /(^|[:_|])bow_(string|arrow)$/.test(name ?? '')
export const isHips = (name) => /(^|[:_|]|^mixamorig\d*)Hips$/.test(name ?? '')

const dot4 = (v, i, j) => v[i * 4] * v[j * 4] + v[i * 4 + 1] * v[j * 4 + 1] + v[i * 4 + 2] * v[j * 4 + 2] + v[i * 4 + 3] * v[j * 4 + 3]

/** Value at time t between keys a and b (linear, or normalized lerp for quaternions: within tolerance of slerp for 30 fps keys). */
function lerpAt(times, values, k, a, b, t, quat, out) {
  const u = times[b] === times[a] ? 0 : (t - times[a]) / (times[b] - times[a])
  let sign = 1
  if (quat && dot4(values, a, b) < 0) sign = -1
  let len = 0
  for (let c = 0; c < k; c++) { out[c] = values[a * k + c] * (1 - u) + sign * values[b * k + c] * u; len += out[c] * out[c] }
  if (quat) { len = Math.sqrt(len) || 1; for (let c = 0; c < k; c++) out[c] /= len }
  return out
}

/** Quaternion tracks: flip signs so neighbouring keys are on the same hemisphere (q and -q are the same rotation). */
export function continuous(values) {
  const v = Float32Array.from(values)
  for (let i = 1; i < v.length / 4; i++) if (dot4(v, i - 1, i) < 0) for (let c = 0; c < 4; c++) v[i * 4 + c] = -v[i * 4 + c]
  return v
}

/** At most `fps` keys per second: denser tracks are resampled onto an even grid (first and last key kept). */
export function cap(times, values, k, quat, fps = MAX_FPS) {
  const n = times.length, span = n > 1 ? times[n - 1] - times[0] : 0
  if (n < 3 || (n - 1) / span <= fps + 1e-6) return { times: Float32Array.from(times), values: Float32Array.from(values) }
  const steps = Math.max(1, Math.ceil(span * fps - 1e-6)), t2 = new Float32Array(steps + 1), v2 = new Float32Array((steps + 1) * k), tmp = new Array(k)
  for (let s = 0, j = 0; s <= steps; s++) {
    const t = s === steps ? times[n - 1] : times[0] + (span * s) / steps
    while (j < n - 2 && times[j + 1] <= t) j++
    t2[s] = t
    v2.set(lerpAt(times, values, k, j, j + 1, t, quat, tmp), s * k)
  }
  return { times: t2, values: v2 }
}

/** Drop keys whose value the kept neighbours already give within `tol` on every component. */
export function resample(times, values, k, quat, tol = TOLERANCE) {
  const n = times.length
  if (n < 3) return { times: Float32Array.from(times), values: Float32Array.from(values) }
  const keep = [0], tmp = new Array(k)
  for (let i = 1; i < n - 1; i++) {
    const a = keep[keep.length - 1]
    // removing i must keep every already-skipped key (a, i] within tol of the segment a -> i+1
    let ok = true
    for (let j = a + 1; j <= i && ok; j++) {
      lerpAt(times, values, k, a, i + 1, times[j], quat, tmp)
      const s = quat && tmp[0] * values[j * k] + tmp[1] * values[j * k + 1] + tmp[2] * values[j * k + 2] + tmp[3] * values[j * k + 3] < 0 ? -1 : 1
      for (let c = 0; c < k; c++) if (Math.abs(s * tmp[c] - values[j * k + c]) > tol) { ok = false; break }
    }
    if (!ok) keep.push(i)
  }
  keep.push(n - 1)
  const t2 = new Float32Array(keep.length), v2 = new Float32Array(keep.length * k)
  keep.forEach((i, o) => { t2[o] = times[i]; for (let c = 0; c < k; c++) v2[o * k + c] = values[i * k + c] })
  return { times: t2, values: v2 }
}

function constant(values, k, rest, quat, tol) {
  const n = values.length / k
  const near = (i, ref) => {
    const s = quat && values[i * k] * ref[0] + values[i * k + 1] * ref[1] + values[i * k + 2] * ref[2] + values[i * k + 3] * ref[3] < 0 ? -1 : 1
    for (let c = 0; c < k; c++) if (Math.abs(s * values[i * k + c] - ref[c]) > tol) return false
    return true
  }
  const first = Array.from(values.subarray(0, k))
  for (let i = 1; i < n; i++) if (!near(i, first)) return null
  return { atRest: !!rest && near(0, rest) }
}

/**
 * One channel through the cut-down. `node` = target node name, `path` = translation|rotation|scale|weights,
 * `rest` = the node's rest value for that path. Returns null (drop the channel) or { times, values, why }.
 */
export function cutTrack({ node, path, times, values, rest, interpolation = 'LINEAR', byCode = false }, tol = TOLERANCE, fps = MAX_FPS) {
  if (path === 'scale') return !byCode && (isProp(node) || isBowPart(node)) ? propScale(times, values, tol) : null
  if (path === 'translation' && !isHips(node) && !isBowPart(node)) return null
  if (interpolation !== 'LINEAR') return { times: Float32Array.from(times), values: Float32Array.from(values), why: `${interpolation} kept as is` }
  const k = values.length / times.length, quat = path === 'rotation'
  const v = quat ? continuous(values) : Float32Array.from(values)
  const c = constant(v, k, rest, quat, tol)
  if (c?.atRest) return null
  if (c) {
    const n = times.length
    // one key when the source has no time span (a single key, or all at one time): glTF wants strictly increasing times
    if (!(times[n - 1] > times[0])) return { times: Float32Array.of(times[0]), values: Float32Array.from(v.subarray(0, k)) }
    return { times: Float32Array.of(times[0], times[n - 1]), values: Float32Array.from([...v.subarray(0, k), ...v.subarray(0, k)]) }
  }
  const capped = cap(times, v, k, quat, fps)
  return resample(capped.times, capped.values, k, quat, tol)
}

/** Keys per second of a track (n - 1 intervals over its span). */
export const keysPerSecond = (times) => (times.length < 2 ? 0 : (times.length - 1) / (times[times.length - 1] - times[0] || 1))

/** gltf-transform Document: every animation through cutTrack. Run prune() after it to drop the old accessors. */
export function cutAnim(doc, { tol = TOLERANCE, fps = MAX_FPS, log = console.log } = {}) {
  const buffer = doc.getRoot().listBuffers()[0]
  const floats = (acc) => { const n = acc.getCount(), k = acc.getElementSize(), out = new Float32Array(n * k), el = []; for (let i = 0; i < n; i++) { acc.getElement(i, el); out.set(el, i * k) } return out }
  const stats = { before: 0, after: 0, dropped: 0 }
  const byCode = propsByCode(doc.getRoot().listNodes().map((n) => n.getName()))
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      const sampler = ch.getSampler(), node = ch.getTargetNode(), path = ch.getTargetPath()
      const times = floats(sampler.getInput()), values = floats(sampler.getOutput())
      stats.before += times.length
      const rest = !node ? null : path === 'translation' ? node.getTranslation() : path === 'rotation' ? node.getRotation() : path === 'scale' ? node.getScale() : null
      const out = cutTrack({ node: node?.getName(), path, times, values, rest, interpolation: sampler.getInterpolation(), byCode }, tol, fps)
      if (!out) {
        if (path === 'scale' && !byCode && values.length && !constant(values, 3, rest, false, tol)?.atRest) log(`art-anim: ${anim.getName()}: dropped a moving scale track on ${node?.getName()}`)
        ch.dispose(); if (!anim.listChannels().some((c) => c.getSampler() === sampler)) sampler.dispose()
        stats.dropped++; continue
      }
      if (out.why) log(`art-anim: ${anim.getName()}: ${node?.getName()} ${path}: ${out.why}`)
      stats.after += out.times.length
      const type = sampler.getOutput().getType()
      sampler.setInput(doc.createAccessor().setType('SCALAR').setArray(out.times).setBuffer(buffer))
      sampler.setOutput(doc.createAccessor().setType(type).setArray(out.values).setBuffer(buffer))
    }
  }
  log(`art-anim: ${stats.before} -> ${stats.after} keys, ${stats.dropped} channels dropped`)
  return stats
}

async function main([src, out]) {
  if (!src || !out) { console.error('usage: node scripts/art-anim.mjs <in.glb> <out.glb>'); return 2 }
  const { NodeIO } = await import('@gltf-transform/core')
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions')
  const { prune } = await import('@gltf-transform/functions')
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(src)
  cutAnim(doc)
  // only the replaced key data: nodes (empty leaves too), materials and textures stay as they are
  await doc.transform(prune({ propertyTypes: ['Accessor', 'AnimationSampler'], keepLeaves: true }))
  await io.write(out, doc)
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('art-anim.mjs')) main(process.argv.slice(2)).then((c) => { process.exitCode = c })
