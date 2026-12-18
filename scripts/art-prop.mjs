// Held-prop check (Of Fire and Fang owner feedback 2026-12-18: "the hero is holding his axe upside down").
// A carried tool baked into a character's skinned mesh (vertices weighted only to the hand joint) is judged per clip:
// the fist sits near the haft's end (not mid-haft), the head is above the hand while the arm hangs or swings, the blade
// edge faces forward at rest and leads the cut at the fastest frame of the strike. Reads the GLB with the same reader as
// scripts/art-check.mjs; art-check.mjs runs it in its gate (scripts/art-image.sh), so an upside-down axe never reaches
// an art.lock. Both the full model (characters/<id>.glb) and the game LOD (characters/game/<id>.glb) are judged.
//   node scripts/art-prop.mjs <art folder>       prints one line per model file, exit 1 on any failure
// Space: glTF, +Y up, the model faces +Z. Plain Node (16+), no npm packages.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { parseGlb } from './art-check.mjs'
import { bone, loadModel, mul, pose, readAccessor } from './art-pose.mjs'

/** Per character id: the hand holding the prop, the grip rule and per-clip rules.
 *  gripMax: fist centre (the hand's finger roots) at most this far (m) from the haft's near end, measured along it.
 *  Per clip: upMin / upMean: grip -> head direction . world up (every frame / clip mean); edgeFwd: blade edge . +Z,
 *  clip mean; strikeLead: blade edge . head velocity at the clip's 3 fastest frames (the cut leads with the edge). */
export const PROPS = {
  // Beast Hunter's hand axe (F1 rig). Before the fix: head under the fist in every clip (idle up -0.85), the strike
  // led with the back of the head (lead -0.71), fist 12 cm up the haft. After: idle up 0.85, edge forward 0.76, strike
  // lead 0.69, fist 5-7 cm from the knob.
  'fang-hero': {
    hand: 'RightHand', gripMax: 0.09,
    clips: {
      idle: { upMin: 0.5, edgeFwd: 0.5 },
      walk: { upMean: 0.3 },
      run: { upMean: 0.5 },
      hit: { upMean: 0.3 },
      attack: { upMean: 0.3, strikeLead: 0.3 },
    },
  },
}

const sub = (a, b) => a.map((x, i) => x - b[i]), add = (a, b) => a.map((x, i) => x + b[i]), sc = (a, s) => a.map((x) => x * s)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => sc(a, 1 / (len(a) || 1))
const xf = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]
const xd = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]
const mean = (ps) => sc(ps.reduce(add, [0, 0, 0]), 1 / ps.length)
/** Inverse of a rigid (rotation + translation, uniform scale) column-major 4x4. */
function invRigid(m) {
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1].map((x, i) => (i % 4 < 3 && i < 12 ? x / s2 : x))
  const t = xd(r, [m[12], m[13], m[14]]); r[12] = -t[0]; r[13] = -t[1]; r[14] = -t[2]; return r
}

/** The prop's geometry in the hand's bind frame: { pts, knob, head, axis, length, edge, headC, fist, grip, offAxis }. */
export function propGeometry(file, hand = 'RightHand') {
  const { json, bin } = parseGlb(fs.readFileSync(file)), model = loadModel(file)
  const meshNode = (json.nodes ?? []).find((n) => n.mesh !== undefined && n.skin !== undefined)
  if (!meshNode) throw new Error('no skinned mesh')
  const skin = json.skins[meshNode.skin], k = skin.joints.findIndex((j) => bone(json.nodes[j].name) === hand)
  if (k < 0) throw new Error(`no ${hand} joint in the skin`)
  const ibm = readAccessor(json, bin, skin.inverseBindMatrices), IBM = Array.from(ibm.subarray(k * 16, k * 16 + 16))
  const pts = [], tris = []
  for (const p of json.meshes[meshNode.mesh].primitives) {
    const P = readAccessor(json, bin, p.attributes.POSITION), J = readAccessor(json, bin, p.attributes.JOINTS_0), W = readAccessor(json, bin, p.attributes.WEIGHTS_0)
    const n = P.length / 3, base = pts.length, only = []
    for (let i = 0; i < n; i++) { let ok = true; for (let c = 0; c < 4; c++) if (W[i * 4 + c] > 0.001 && J[i * 4 + c] !== k) ok = false; only.push(ok); pts.push(ok ? xf(IBM, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]) : null) }
    const idx = p.indices !== undefined ? readAccessor(json, bin, p.indices) : Array.from({ length: n }, (_, i) => i)
    for (let t = 0; t < idx.length; t += 3) tris.push([idx[t] + base, idx[t + 1] + base, idx[t + 2] + base])
  }
  // the prop: connected pieces (triangles, coincident vertices welded) made only of hand-weighted vertices
  const par = pts.map((_, i) => i), f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x] } return x }, u = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b }
  for (const [a, b, c] of tris) { u(a, b); u(a, c) }
  const pieces = new Map(); pts.forEach((_, i) => { const r = f(i); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(i) })
  const span = (ps) => { let A = ps[0], B = ps[0], m = 0; for (const a of ps) for (const b of ps) { const d = len(sub(a, b)); if (d > m) { m = d; A = a; B = b } } return { A, B, m } }
  const parts = [...pieces.values()].filter((vs) => vs.every((i) => pts[i])).map((vs) => vs.map((i) => pts[i])).map((ps) => ({ ps, ...span(ps) }))
  const prop = parts.flatMap((x) => x.ps)
  if (prop.length < 4) throw new Error(`no prop weighted only to ${hand}`)
  // the haft: the piece with the longest span (its far corners lie on the shaft, not across the head)
  const { A, B } = parts.reduce((a, b) => (b.m > a.m ? b : a))
  const handNode = skin.joints[k], rest = pose(model, null, 0), restHandInv = invRigid(rest[handNode])
  const local = (c) => xf(restHandInv, [rest[c][12], rest[c][13], rest[c][14]])
  // finger roots and their next joints: a fist closes round the haft between the knuckles and the finger middles
  const roots = (json.nodes[handNode].children ?? []).filter((c) => /Index|Middle|Ring|Pinky/.test(bone(json.nodes[c].name)))
  const fistPts = roots.flatMap((c) => [local(c), ...(json.nodes[c].children ?? []).map(local)])
  const fist = fistPts.length ? mean(fistPts) : [0, 0, 0]
  const end = (e) => mean(prop.filter((p) => len(sub(p, e)) < 0.03))
  let knob = end(A), head = end(B)
  if (len(sub(knob, fist)) > len(sub(head, fist))) [knob, head] = [head, knob]
  const axis = unit(sub(head, knob)), length = len(sub(head, knob))
  const headPts = prop.filter((p) => dot(sub(p, knob), axis) > length * 0.75), headC = mean(headPts)
  const edge = unit(sub(headC, add(knob, sc(axis, dot(sub(headC, knob), axis)))))
  const grip = dot(sub(fist, knob), axis), offAxis = len(sub(fist, add(knob, sc(axis, grip))))
  return { json, model, handNode, knob, head, axis, length, edge, headC, fist, grip, offAxis, count: prop.length }
}

/** Per clip: { up: [min, mean], edgeFwd, strikeLead, seconds } of the prop in a model file. */
export function measureProp(file, hand = 'RightHand') {
  const g = propGeometry(file, hand), out = {}
  for (const clip of g.model.clips) {
    const n = Math.max(12, Math.ceil(clip.seconds * 30) + 1), rows = []
    let upMin = 1, upSum = 0, fwdSum = 0, prev = null
    for (let i = 0; i < n; i++) {
      const t = (clip.seconds * i) / (n - 1), H = pose(g.model, clip, t)[g.handNode]
      const d = unit(xd(H, g.axis)), e = unit(xd(H, g.edge)), c = xf(H, g.headC)
      upMin = Math.min(upMin, d[1]); upSum += d[1]; fwdSum += e[2]
      if (prev) { const v = sub(c, prev.c), sp = len(v); if (sp > 1e-6) rows.push({ sp, lead: dot(unit(v), unit(add(e, prev.e))), t }) }
      prev = { c, e }
    }
    rows.sort((a, b) => b.sp - a.sp)
    const top = rows.slice(0, 3)
    out[clip.name] = { upMin, upMean: upSum / n, edgeFwd: fwdSum / n, strikeLead: top.length ? top.reduce((s, r) => s + r.lead, 0) / top.length : 0, strikeAt: top.map((r) => r.t), seconds: clip.seconds }
  }
  return { geometry: g, clips: out }
}

const f2 = (x) => x.toFixed(2)
/** Failures of one measured file against its rules (empty = pass). */
export function propErrors(m, rules) {
  const e = [], g = m.geometry
  if (g.grip > rules.gripMax) e.push(`fist ${f2(g.grip)} m up the haft from its end, want <= ${rules.gripMax} (hold it near the end)`)
  for (const [name, r] of Object.entries(rules.clips)) {
    const c = m.clips[name]
    if (!c) { e.push(`${name}: clip missing`); continue }
    if (r.upMin !== undefined && c.upMin < r.upMin) e.push(`${name}: head below the hand (grip->head . up min ${f2(c.upMin)}, want >= ${r.upMin})`)
    if (r.upMean !== undefined && c.upMean < r.upMean) e.push(`${name}: head mostly below the hand (grip->head . up mean ${f2(c.upMean)}, want >= ${r.upMean})`)
    if (r.edgeFwd !== undefined && c.edgeFwd < r.edgeFwd) e.push(`${name}: blade edge faces back (edge . forward ${f2(c.edgeFwd)}, want >= ${r.edgeFwd})`)
    if (r.strikeLead !== undefined && c.strikeLead < r.strikeLead) e.push(`${name}: the cut leads with the back of the head (edge . velocity ${f2(c.strikeLead)} at t ${c.strikeAt.map(f2).join('/')} s, want >= ${r.strikeLead})`)
  }
  return e
}

/** Checks every PROPS id's full model and game LOD present in <dir>. Returns { lines, failed }; a missing file is not judged. */
export function checkProps(dir, props = PROPS) {
  const lines = []; let failed = 0
  for (const [id, rules] of Object.entries(props)) {
    for (const rel of [`characters/${id}.glb`, `characters/game/${id}.glb`]) {
      const file = path.join(dir, rel)
      if (!fs.existsSync(file)) continue
      let e, m
      try { m = measureProp(file, rules.hand); e = propErrors(m, rules) } catch (err) { e = [err.message] }
      if (e.length) failed++
      const c = m?.clips ?? {}, nums = m ? `fist ${f2(m.geometry.grip)} m from the end; ${Object.keys(rules.clips).filter((k) => c[k]).map((k) => `${k} up ${f2(c[k].upMean)} edge-fwd ${f2(c[k].edgeFwd)}${rules.clips[k].strikeLead !== undefined ? ` lead ${f2(c[k].strikeLead)}` : ''}`).join(', ')}` : ''
      lines.push(`${e.length ? 'FAIL' : 'pass'}  held prop ${rel}: ${nums}${e.length ? '  (' + e.join('; ') + ')' : ''}`)
    }
  }
  return { lines, failed }
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  const dir = process.argv[2]
  if (!dir || !fs.existsSync(dir)) { console.error('usage: node scripts/art-prop.mjs <art folder>'); process.exit(2) }
  const { lines, failed } = checkProps(dir)
  for (const l of lines) console.log(l)
  process.exitCode = failed ? 1 : 0
}
