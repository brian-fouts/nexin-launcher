// Held-weapon and body-volume gates for scripts/art-pose.mjs (art brief F10, owner 2026-12-19: "the pike thrust from the
// soldier is still overhand. it should be an underhand grip starting from hip height. there should also be a pike swing
// action that attacks an area in front"; "the soldier's axe chop does weird stuff on the arm. the joint flattens into
// basically nothing at the shoulder"). Plain Node, no packages. Every number is measured in model space (metres, +Y up,
// the model faces +Z, its right is -X) on the clip's own frames (30 per second), plus the loop wrap where asked.
//
// pikeGrip (G1): both palms face up (palm normal y >= palmUpY: an underhand grip, never overhand or a sideways hammer
//   grip); the shaft axis passes `above` [min, max] m from each palm centre along its normal, within `side` m of it
//   across; the rear (right) hand within `rear` m of the pike's own rear grip point; both wrists and elbows at least
//   `belowShoulder` m under their shoulder joint and the whole shaft (butt to head) under shoulder height.
//   Palm: normal from the hand's knuckle joints (Middle1 - Hand) x (Index1 - Pinky1) (negated for the right hand), centre =
//   mean of Hand, Index1, Middle1, Ring1, Pinky1. The pike: node `node`, +Y = the shaft toward the head, the head `head` m
//   and the butt `butt` m along it from the node (the rear hand's grip).
// thrustPath (G2): frame 0 rear hand `hip` [min, max] m high and the head at most `head0` m high; the head rises at most
//   `rise` m from frame 0 to the contact (the frame where the head is furthest forward of the pelvis); shaft pitch
//   `pitch` [min, max] deg up toward the head at every frame; the head `reach` [min, max] m (horizontal) from the pelvis at
//   the contact, which lies in `contact` [t0, t1] s.
// swingArc (G3): the head's yaw about the pelvis relative to facing (+ = to his right) spans at least `span` deg inside
//   `window` [t0, t1] s, reaching both sides; at `centre` s it is within `centreTol` deg of facing; while |yaw| <= `band`
//   the head is `height` [min, max] m high and `reach` [min, max] m from the pelvis; the chest (Spine2) yaw changes by at
//   least `torso` deg over the clip.
// shaftClear (G4): the shaft, sampled every 5 cm from butt to head, keeps `clear` m off the torso and leg capsules
//   (Hips->Spine2->Neck, UpLeg->Leg->Foot; radii fitted to the skinned mesh at rest, see capsules()).
// loopSeam: the last frame equals frame 0 within `maxDeg` deg on every bone's rotation (and 1 cm on the Hips).
// keyRate / noRootMotion (G11): at most `keyRate` keys per second on any channel; no translation channel on the scene
//   root, and the Hips end where they start (within 1 cm, horizontal).
// shoulderVolume (G5): the upper arm's mesh cross-section (the triangles skinned to the Arm bone, cut by the plane square
//   to Arm -> ForeArm at `rings` fractions of its length; rings[0] = the deltoid, the `named` ring = 1/3 length) keeps its
//   width on two axes (carried by the Arm bone) at least `min` x its rest width on every frame; no ring's area falls
//   under `neighbour` x the mean of its neighbours' (a pinch); the upper arm's twist about its own axis stays within
//   `twist` [min, max] deg of the bind. Rest = the smaller width of the bind pose and the `ref` clip's frame 0 (a
//   relaxed stand): the bind is a T-pose no clip plays, and a lowered arm narrows the deltoid section in every body.
import { pose, frameTimes, bone } from './art-pose.mjs'
import { loadSkin, skinAt, weightOn, section, trianglesWhere } from './art-skin.mjs'

const sub = (a, b) => a.map((x, i) => x - b[i]), add = (a, b) => a.map((x, i) => x + b[i]), sc = (a, k) => a.map((x) => x * k)
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), len = (a) => Math.hypot(...a), unit = (a) => sc(a, 1 / (len(a) || 1))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const P = (w, i) => [w[i][12], w[i][13], w[i][14]], col = (w, i, c) => [w[i][c * 4], w[i][c * 4 + 1], w[i][c * 4 + 2]]
const f2 = (x) => x.toFixed(2), f3 = (x) => x.toFixed(3), deg = (r) => (r * 180) / Math.PI
const yawOf = (v) => deg(Math.atan2(-v[0], v[2])) // + = to his right (-X), 0 = facing (+Z)

/** Palm centre and normal of one hand (side 'Left' | 'Right') in a posed frame, or null if a knuckle joint is missing. */
export function palm(model, w, side) {
  const B = model.byBone, need = ['Hand', 'HandIndex1', 'HandMiddle1', 'HandRing1', 'HandPinky1'].map((b) => B[side + b])
  if (need.some((x) => x === undefined)) return null
  const [h, i1, m1, r1, p1] = need.map((j) => P(w, j))
  let n = unit(cross(sub(m1, h), sub(i1, p1))); if (side === 'Right') n = sc(n, -1)
  return { c: sc(add(add(add(h, i1), add(m1, r1)), p1), 1 / 5), n }
}

/** The pike in a posed frame: grip point, unit axis (toward the head), head and butt points. */
function pike(model, w, node, head, butt) {
  const g = P(w, node), ax = unit(col(w, node, 1))
  return { g, ax, head: add(g, sc(ax, head)), butt: add(g, sc(ax, butt)) }
}

/** Torso and leg capsules ([joint a, joint b, radius]) fitted to the skinned mesh at rest: per segment, the median distance
 *  of the vertices mostly skinned to it (the torso is wider than deep: the median sits between). */
export function capsules(model, skin) {
  const B = model.byBone, rest = pose(model, null, 0), sv = skinAt(model, skin, null, 0)[0]
  const segs = [['Hips', 'Spine2', ['Hips', 'Spine', 'Spine1']], ['Spine2', 'Neck', ['Spine2']], ['LeftUpLeg', 'LeftLeg', ['LeftUpLeg']], ['LeftLeg', 'LeftFoot', ['LeftLeg']], ['RightUpLeg', 'RightLeg', ['RightUpLeg']], ['RightLeg', 'RightFoot', ['RightLeg']]]
  return segs.filter(([a, b]) => B[a] !== undefined && B[b] !== undefined).map(([a, b, owners]) => {
    const A = P(rest, B[a]), C = P(rest, B[b]), d = []
    for (let v = 0; v < sv.length / 3; v++) if (weightOn(skin, 0, v, (n) => owners.includes(n)) > 0.6) d.push(segDist([sv[v * 3], sv[v * 3 + 1], sv[v * 3 + 2]], A, C))
    d.sort((x, y) => x - y)
    return { a, b, r: d.length ? d[Math.floor(d.length / 2)] : 0.08 }
  })
}
function segDist(p, a, b) { const ab = sub(b, a), u = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1))); return len(sub(p, add(a, sc(ab, u)))) }

const skins = new WeakMap()
// null when the file has no skinned triangles (the rig-only test fixtures): the rules that need the mesh then fail by name
const skinOf = (model) => {
  if (!skins.has(model)) { const s = model.file ? loadSkin(model.file, model) : null; skins.set(model, s && s.prims?.some((p) => p.pos?.length >= 9) ? s : null) }
  return skins.get(model)
}

/** Run the F10 rules of one clip: calls fail(rule, msg) for each failure; returns measured values (for the report). */
export function checkGrip(model, clip, r, fail, { rules = {}, kind = 'full' } = {}) {
  const B = model.byBone, times = frameTimes(clip.seconds), out = {}
  const pk = rules.pike, pn = pk ? model.nodes.findIndex((n) => bone(n.name) === pk.node) : -1
  const W = (t) => pose(model, clip, t)
  if ((r.pikeGrip || r.thrustPath || r.swingArc || r.shaftClear) && pn < 0) { fail('pose-pike-grip', `no ${pk?.node ?? 'pike'} node`); return out }
  if (r.pikeGrip) {
    const G = r.pikeGrip, worst = { up: { v: Infinity }, above: { v: 0 }, side: { v: 0 }, rear: { v: 0 }, low: { v: -Infinity }, shaft: { v: -Infinity } }
    for (const t of times) {
      const w = W(t), s = pike(model, w, pn, pk.head, pk.butt)
      for (const side of ['Right', 'Left']) {
        const p = palm(model, w, side); if (!p) { fail('pose-pike-grip', `no ${side} hand knuckle joints`); return out }
        if (p.n[1] < worst.up.v) worst.up = { v: p.n[1], t, side }
        const d = sub(p.c, s.g), cl = add(s.g, sc(s.ax, dot(d, s.ax))), off = sub(cl, p.c), a = dot(off, p.n), x = len(sub(off, sc(p.n, a)))
        const miss = a < G.above[0] ? G.above[0] - a : a > G.above[1] ? a - G.above[1] : 0
        if (miss > worst.above.v) worst.above = { v: miss, a, t, side }
        if (x - G.side > worst.side.v) worst.side = { v: x - G.side, x, t, side }
        const sh = P(w, B[side + 'Arm'])[1], hi = Math.max(P(w, B[side + 'Hand'])[1], P(w, B[side + 'ForeArm'])[1]) - (sh - G.belowShoulder)
        if (hi > worst.low.v) worst.low = { v: hi, t, side, y: hi + sh - G.belowShoulder, sh }
      }
      const rear = len(sub(palm(model, w, 'Right').c, s.g)); if (rear > worst.rear.v) worst.rear = { v: rear, t }
      const shY = Math.min(P(w, B.LeftArm)[1], P(w, B.RightArm)[1]), top = Math.max(s.head[1], s.butt[1]) - shY
      if (top > worst.shaft.v) worst.shaft = { v: top, t, y: top + shY }
    }
    out.pikeGrip = { palmUpMin: +f2(worst.up.v), rearM: +f3(worst.rear.v) }
    if (worst.up.v < G.palmUpY) fail('pose-pike-grip', `${worst.up.side} palm faces ${worst.up.v < -0.5 ? 'down (overhand)' : 'sideways'} (normal y ${f2(worst.up.v)} at t ${f2(worst.up.t)} s), want >= ${G.palmUpY} (palm up, under the shaft)`)
    if (worst.above.v > 0) fail('pose-pike-grip', `the shaft lies ${f3(worst.above.a)} m off the ${worst.above.side} palm along its normal (t ${f2(worst.above.t)} s), want ${G.above[0]}-${G.above[1]} (resting in the palm)`)
    if (worst.side.v > 0) fail('pose-pike-grip', `the shaft passes ${f3(worst.side.x)} m beside the ${worst.side.side} palm (t ${f2(worst.side.t)} s), want <= ${G.side}`)
    if (worst.rear.v > G.rear) fail('pose-pike-grip', `the rear hand is ${f3(worst.rear.v)} m from the pike's rear grip (t ${f2(worst.rear.t)} s), want <= ${G.rear}`)
    if (worst.low.v > 0) fail('pose-pike-grip', `the ${worst.low.side} wrist or elbow rises to ${f2(worst.low.y)} m (t ${f2(worst.low.t)} s), want <= shoulder ${f2(worst.low.sh)} - ${G.belowShoulder} (arms stay low)`)
    if (worst.shaft.v > 0) fail('pose-pike-grip', `the shaft rises to ${f2(worst.shaft.y)} m (t ${f2(worst.shaft.t)} s), above the shoulder`)
  }
  if (r.thrustPath) {
    const G = r.thrustPath, fr = times.map((t) => { const w = W(t), s = pike(model, w, pn, pk.head, pk.butt), hp = P(w, B.Hips); return { t, s, hp, fwd: Math.hypot(s.head[0] - hp[0], s.head[2] - hp[2]), rear: palm(model, w, 'Right') } })
    const c = fr.reduce((b, f) => (f.s.head[2] - f.hp[2] > b.s.head[2] - b.hp[2] ? f : b)), f0 = fr[0]
    const pitch = fr.map((f) => ({ t: f.t, p: deg(Math.asin(Math.max(-1, Math.min(1, f.s.ax[1])))) }))
    const lo = pitch.reduce((b, x) => (x.p < b.p ? x : b)), hi = pitch.reduce((b, x) => (x.p > b.p ? x : b))
    out.thrustPath = { rearHand0: +f2(f0.rear.c[1]), head0: +f2(f0.s.head[1]), rise: +f2(c.s.head[1] - f0.s.head[1]), reach: +f2(c.fwd), contact: +f2(c.t), pitch: [+lo.p.toFixed(1), +hi.p.toFixed(1)] }
    if (f0.rear.c[1] < G.hip[0] || f0.rear.c[1] > G.hip[1]) fail('pose-thrust-path', `frame 0 rear hand ${f2(f0.rear.c[1])} m high, want ${G.hip[0]}-${G.hip[1]} (hip height)`)
    if (f0.s.head[1] > G.head0) fail('pose-thrust-path', `frame 0 head ${f2(f0.s.head[1])} m high, want <= ${G.head0}`)
    if (c.s.head[1] - f0.s.head[1] > G.rise) fail('pose-thrust-path', `the head rises ${f2(c.s.head[1] - f0.s.head[1])} m by the contact, want <= ${G.rise}`)
    if (lo.p < G.pitch[0] || hi.p > G.pitch[1]) fail('pose-thrust-path', `shaft pitch ${lo.p.toFixed(0)}..${hi.p.toFixed(0)} deg (t ${f2(lo.p < G.pitch[0] ? lo.t : hi.t)} s), want ${G.pitch[0]}-${G.pitch[1]} up toward the head`)
    if (c.fwd < G.reach[0] || c.fwd > G.reach[1]) fail('pose-thrust-path', `the head is ${f2(c.fwd)} m from the pelvis at the contact, want ${G.reach[0]}-${G.reach[1]}`)
    if (c.t < G.contact[0] - 1e-6 || c.t > G.contact[1] + 1e-6) fail('pose-thrust-path', `contact at t ${f2(c.t)} s, want ${G.contact[0]}-${G.contact[1]} s`)
  }
  if (r.swingArc) {
    const G = r.swingArc, ch = (w) => { const f = col(w, B.Spine2, 2); return yawOf([f[0], 0, f[2]]) }
    const fr = times.map((t) => { const w = W(t), s = pike(model, w, pn, pk.head, pk.butt), hp = P(w, B.Hips), v = sub(s.head, hp); return { t, yaw: yawOf(v), d: Math.hypot(v[0], v[2]), y: s.head[1], chest: ch(w) } })
    const win = fr.filter((f) => f.t >= G.window[0] - 1e-6 && f.t <= G.window[1] + 1e-6)
    const right = Math.max(...win.map((f) => f.yaw)), left = Math.min(...win.map((f) => f.yaw))
    const mid = fr.reduce((b, f) => (Math.abs(f.t - G.centre) < Math.abs(b.t - G.centre) ? f : b))
    const band = fr.filter((f) => f.t >= G.window[0] - 1e-6 && f.t <= G.window[1] + 1e-6 && Math.abs(f.yaw) <= G.band)
    const ys = band.map((f) => f.y), ds = band.map((f) => f.d), chest = fr.map((f) => f.chest)
    out.swingArc = { right: +right.toFixed(0), left: +left.toFixed(0), centre: +mid.yaw.toFixed(1), height: [+f2(Math.min(...ys)), +f2(Math.max(...ys))], reach: [+f2(Math.min(...ds)), +f2(Math.max(...ds))], torso: +(Math.max(...chest) - Math.min(...chest)).toFixed(0) }
    if (right - left < G.span || right <= 0 || left >= 0) fail('pose-swing-arc', `the head sweeps ${right.toFixed(0)} to ${left.toFixed(0)} deg (span ${(right - left).toFixed(0)}), want >= ${G.span} across the front`)
    if (Math.abs(mid.yaw) > G.centreTol) fail('pose-swing-arc', `at t ${f2(mid.t)} s the head is ${mid.yaw.toFixed(0)} deg off facing, want within ${G.centreTol}`)
    if (Math.min(...ys) < G.height[0] || Math.max(...ys) > G.height[1]) fail('pose-swing-arc', `the head is ${f2(Math.min(...ys))}-${f2(Math.max(...ys))} m high in the sweep, want ${G.height[0]}-${G.height[1]}`)
    if (Math.min(...ds) < G.reach[0] || Math.max(...ds) > G.reach[1]) fail('pose-swing-arc', `the head is ${f2(Math.min(...ds))}-${f2(Math.max(...ds))} m from the pelvis in the sweep, want ${G.reach[0]}-${G.reach[1]}`)
    if (Math.max(...chest) - Math.min(...chest) < G.torso) fail('pose-swing-arc', `the chest turns ${(Math.max(...chest) - Math.min(...chest)).toFixed(0)} deg, want >= ${G.torso} (the torso drives the sweep)`)
  }
  if (r.shaftClear) {
    const skin = skinOf(model); if (!skin) { fail('pose-shaft-clear', 'no skinned mesh to fit the body capsules'); return out }
    const caps = (model._caps ??= capsules(model, skin)); let worst = { v: Infinity }
    for (const t of times) {
      const w = W(t), s = pike(model, w, pn, pk.head, pk.butt), L = pk.head - pk.butt
      for (let k = 0; k * 0.05 <= L + 1e-9; k++) {
        const p = add(s.butt, sc(s.ax, k * 0.05))
        for (const c of caps) { const d = segDist(p, P(w, B[c.a]), P(w, B[c.b])) - c.r; if (d < worst.v) worst = { v: d, t, at: k * 0.05, cap: `${c.a}-${c.b}` } }
      }
    }
    out.shaftClear = +f3(worst.v)
    if (worst.v < r.shaftClear.clear) fail('pose-shaft-clear', `the shaft comes ${f3(worst.v)} m off the ${worst.cap} capsule (${f2(worst.at)} m from the butt, t ${f2(worst.t)} s), want >= ${r.shaftClear.clear}${worst.v < 0 ? ': it passes through the body' : ''}`)
  }
  if (r.loopSeam) {
    const a = pose(model, clip, 0), b = pose(model, clip, clip.seconds); let worst = { v: 0 }
    for (const j of model.joints) {
      const qa = rotOf(a, j), qb = rotOf(b, j), d = 2 * deg(Math.acos(Math.min(1, Math.abs(dot(qa, qb)))))
      if (d > worst.v) worst = { v: d, name: bone(model.nodes[j].name) }
    }
    const hd = len(sub(P(a, B.Hips), P(b, B.Hips)))
    out.loopSeam = +worst.v.toFixed(2)
    if (worst.v > r.loopSeam.maxDeg) fail('pose-seam', `the last frame differs from frame 0 by ${worst.v.toFixed(1)} deg on ${worst.name}, want <= ${r.loopSeam.maxDeg}`)
    if (hd > 0.01) fail('pose-seam', `the Hips end ${f3(hd)} m from where they start, want <= 0.01`)
  }
  if (r.keyRate !== undefined) {
    let worst = { v: 0 }
    for (const c of clip.channels) { const n = c.times.length, span = c.times[n - 1] - c.times[0]; if (n > 2 && span > 0) { const k = (n - 1) / span; if (k > worst.v) worst = { v: k, node: bone(model.nodes[c.node].name), path: c.path } } }
    if (worst.v > r.keyRate + 0.5) fail('pose-keys', `${worst.node} ${worst.path} has ${worst.v.toFixed(1)} keys per second, want <= ${r.keyRate}`)
  }
  if (r.noRootMotion) {
    const roots = new Set(model.roots), bad = clip.channels.find((c) => roots.has(c.node) && c.path === 'translation')
    if (bad) fail('pose-root-motion', `the scene root ${model.nodes[bad.node].name} has a translation track`)
    const a = P(pose(model, clip, 0), B.Hips), b = P(pose(model, clip, clip.seconds), B.Hips), h = Math.hypot(b[0] - a[0], b[2] - a[2])
    if (h > 0.01) fail('pose-root-motion', `the Hips travel ${f3(h)} m over the clip, want <= 0.01 (no root motion)`)
  }
  if (r.shoulderVolume) {
    const skin = skinOf(model); if (!skin) { fail('pose-shoulder', 'no skinned mesh to measure'); return out }
    out.shoulderVolume = {}
    for (const side of r.shoulderVolume.sides ?? ['Right', 'Left']) {
      const m = shoulderRings(model, skin, side, r.shoulderVolume, rules)
      const res = m.measure(clip); out.shoulderVolume[side] = res
      // gameMin: the game LOD's ~4k-triangle arm has fewer, coarser rings (its widths read ~3% under the full file's)
      const S = r.shoulderVolume, min = kind === 'game' ? (S.gameMin ?? S.min) : S.min
      if (res.min.v < min) fail('pose-shoulder', `${side} upper arm ring at ${f2(res.min.s)} of its length keeps ${Math.round(res.min.v * 100)}% of its rest width (t ${f2(res.min.t)} s, ${res.min.axis}), want >= ${Math.round(min * 100)}% (the shoulder flattens)`)
      if (res.pinch.v < S.neighbour) fail('pose-shoulder', `${side} upper arm ring at ${f2(res.pinch.s)} of its length is ${Math.round(res.pinch.v * 100)}% of its neighbours' area (t ${f2(res.pinch.t)} s), want >= ${Math.round(S.neighbour * 100)}% (a pinch)`)
      if (res.twist[0] < S.twist[0] || res.twist[1] > S.twist[1]) fail('pose-shoulder', `${side} upper arm twists ${res.twist[0].toFixed(0)}..${res.twist[1].toFixed(0)} deg about itself, want ${S.twist[0]}..${S.twist[1]}`)
    }
  }
  return out
}

function rotOf(w, j) { const c = [0, 1, 2].map((i) => unit(col(w, j, i))); return quatFromCols(c) }
function quatFromCols([x, y, z]) {
  const m00 = x[0], m11 = y[1], m22 = z[2], tr = m00 + m11 + m22; let q
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4] }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s] }
  return unit(q)
}

/** The upper arm's cross-section rings for one side: measure(clip) -> worst width ratio, worst pinch, twist range. */
export function shoulderRings(model, skin, side, S, rules = {}) {
  const key = `_rings${side}${S.rings.join()}`
  if (model[key]) return model[key]
  const B = model.byBone, arm = B[side + 'Arm'], fore = B[side + 'ForeArm']
  const tris = trianglesWhere(skin, 0, (v) => weightOn(skin, 0, v, (n) => n === side + 'Arm') > 0.3)
  const restW = pose(model, null, 0), frame = (w) => { const s = P(w, arm), e = P(w, fore); return { s, ax: unit(sub(e, s)), L: len(sub(e, s)), M: w[arm] } }
  const F0 = frame(restW), up0 = unit(sub([0, 1, 0], sc(F0.ax, F0.ax[1])))
  const toLocal = (M, v) => [0, 1, 2].map((i) => dot(unit(col([M], 0, i)), v)), toWorld = (M, v) => [0, 1, 2].map((r) => [0, 1, 2].reduce((s, i) => s + unit(col([M], 0, i))[r] * v[i], 0))
  const uL = toLocal(F0.M, up0)
  const widths = (sv, w) => {
    const F = frame(w); let u = toWorld(F.M, uL); u = unit(sub(u, sc(F.ax, dot(u, F.ax)))); const v = cross(F.ax, u)
    return S.rings.map((s) => {
      const c = add(F.s, sc(F.ax, s * F.L)), pts = section(sv, tris, c, F.ax).filter((p) => len(sub(p, c)) < 0.15)
      if (pts.length < 3) return [0, 0]
      const a = pts.map((p) => dot(sub(p, c), u)), b = pts.map((p) => dot(sub(p, c), v))
      return [Math.max(...a) - Math.min(...a), Math.max(...b) - Math.min(...b)]
    })
  }
  const bind = widths(skinAt(model, skin, null, 0)[0], restW)
  const refClip = model.clips.find((c) => c.name === S.ref), ref = refClip ? widths(skinAt(model, skin, refClip, 0)[0], pose(model, refClip, 0)) : bind
  const base = bind.map((b, k) => [Math.min(b[0], ref[k][0]), Math.min(b[1], ref[k][1])])
  // twist of the Arm bone about its own axis (+Y): swing-twist split against the nearer of two references (the bind, a
  // T-pose, and the `ref` clip's frame 0, arms hanging), plus that reference's own twist from the bind; + = outward
  // (external) on both sides. One reference alone is singular where the arm points away from it (swing near 180 deg).
  const bindQ = model.nodes[arm].rotation ?? [0, 0, 0, 1], sgn = side === 'Left' ? -1 : 1
  const armQ = (clip, t) => { const ch = clip?.channels.find((c) => c.node === arm && c.path === 'rotation'); return ch ? sampleQ(ch, t) : bindQ }
  const split = (ref, q) => { const r = qmul([-ref[0], -ref[1], -ref[2], ref[3]], q), tw = wrap(2 * deg(Math.atan2(r[1], r[3]))); return { tw, swing: 2 * deg(Math.acos(Math.min(1, Math.hypot(r[1], r[3])))) } }
  const refQ = refClip ? armQ(refClip, 0) : bindQ, refTw = split(bindQ, refQ).tw
  const twistAt = (clip, t) => {
    const q = armQ(clip, t), a = split(bindQ, q), b = split(refQ, q)
    return sgn * (a.swing <= b.swing ? a.tw : wrap(b.tw + refTw))
  }
  const res = { measure(clip) {
    let min = { v: Infinity }, pinch = { v: Infinity }, tw = [Infinity, -Infinity]
    for (const t of frameTimes(clip.seconds)) {
      const wt = widths(skinAt(model, skin, clip, t)[0], pose(model, clip, t))
      const rat = wt.map((x, k) => [x[0] / base[k][0], x[1] / base[k][1]])
      rat.forEach((r2, k) => { if (S.check.includes(k)) r2.forEach((x, a) => { if (x < min.v) min = { v: x, t, s: S.rings[k], axis: a ? 'front-back' : 'up-down' } }) })
      const area = rat.map((r2) => r2[0] * r2[1])
      for (let k = 1; k + 1 < area.length; k++) { const q = area[k] / ((area[k - 1] + area[k + 1]) / 2); if (q < pinch.v) pinch = { v: q, t, s: S.rings[k] } }
      const a = twistAt(clip, t); tw = [Math.min(tw[0], a), Math.max(tw[1], a)]
    }
    return { min, pinch, twist: tw }
  } }
  model[key] = res
  return res
}
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]] }
function sampleQ(ch, t) {
  const n = ch.times.length, k = (i) => Array.from(ch.values.subarray(i * 4, i * 4 + 4))
  if (t <= ch.times[0]) return k(0); if (t >= ch.times[n - 1]) return k(n - 1)
  let i = 0; while (i < n - 2 && ch.times[i + 1] <= t) i++
  const u = (t - ch.times[i]) / (ch.times[i + 1] - ch.times[i]), a = k(i); let b = k(i + 1); if (dot(a, b) < 0) b = sc(b, -1)
  return unit(a.map((x, c) => x + (b[c] - x) * u))
}
