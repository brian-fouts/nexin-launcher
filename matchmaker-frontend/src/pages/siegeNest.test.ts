// The Scuttler's page and its parts (docs/art/nexin-siege.md "Bug Hunt", step A1): budget, files, paths, sounds.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import sounds from './sounds.json'
import clips from './siegeScuttlerClips.json'
import { MOUTH, mouth, spoil } from './siegeKitNest'
import { newKit } from './siegeKitGeometry'
import { NEST_CLIPS, NEST_HASH, PATTER_S, Patter } from './siegeNestSounds'
import { ACTION_S, SCUTTLER_ACTIONS, SCUTTLER_GAITS_SHOWN, SCUTTLER_LABELS, drive, eight, packPlace, spread, type Mover } from './siegeNestScript'

const PUB = new URL('../../public/', import.meta.url)
type Gltf = { meshes: { name: string; primitives: { indices: number; material?: number }[] }[]; accessors: { count: number }[]; skins: { joints: number[] }[] }
const glb = () => { const b = readFileSync(new URL('models/siege/scuttler.glb', PUB)); return { bytes: b.length, g: JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Gltf } }

describe('the Scuttler', () => {
  it('keeps its budget: 2,000 triangles near, 600 far, 300 for the shadow, 30 bones, 300 KB with its skin', () => {
    const { bytes, g } = glb(), n = (name: string) => { const m = g.meshes.find((q) => q.name.startsWith(name))!; expect(m.primitives.length).toBe(1); return g.accessors[m.primitives[0].indices].count / 3 }
    expect(n('near')).toBeLessThanOrEqual(2000); expect(n('far')).toBeLessThanOrEqual(600); expect(n('shadow')).toBeLessThanOrEqual(300)
    for (const s of g.skins) expect(s.joints.length).toBeLessThanOrEqual(30)
    expect(clips.rig.bones.length).toBe(28)
    expect(bytes + ['scuttler', 'scuttler-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(300_000)
  })
  it('every button has a name and a length', () => { for (const k of [...SCUTTLER_GAITS_SHOWN, ...SCUTTLER_ACTIONS]) expect(SCUTTLER_LABELS[k], k).toBeTruthy(); for (const a of SCUTTLER_ACTIONS) expect(ACTION_S[a]).toBeGreaterThan(1) })
})
describe('its paths', () => {
  it('the figure eight has no jump and turns both ways', () => {
    let was = eight(0, 2), l = 0, r = 0
    for (let s = 0.05; s < 8 * Math.PI * 2; s += 0.05) { const q = eight(s, 2), d = Math.atan2(Math.sin(q.a - was.a), Math.cos(q.a - was.a)); expect(Math.hypot(q.x - was.x, q.z - was.z)).toBeLessThan(0.051); expect(Math.abs(d)).toBeLessThan(0.03); if (d > 0) l++; else r++; was = q }
    expect(Math.min(l, r)).toBeGreaterThan(200)
  })
  it('drives to a place and stands there; a pack keeps apart', () => {
    const m: Mover = { x: 0, z: 0, vx: 0, vz: 0, face: 0 }; for (let i = 0; i < 180; i++) drive(m, 1 / 60, 3, 2, 7, true)
    expect(Math.hypot(m.x - 3, m.z - 2)).toBeLessThan(0.05); expect(m.vx).toBe(0)
    const all = Array.from({ length: 20 }, (_, i): Mover => ({ ...packPlace(i, 0), vx: 0, vz: 0, face: 0 })); let near = 9
    for (let t = 0; t < 8; t += 1 / 60) { all.forEach((q, i) => { const g = packPlace(i, t); drive(q, 1 / 60, g.x, g.z, g.top, true) }); spread(all, 1 / 60); if (t > 1) for (let i = 0; i < 20; i++) for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z)) }
    expect(near).toBeGreaterThan(0.35)
  })
})
describe('the mouth', () => {
  it('is a real pit in a ring of spoil, as high and as wide as the climb expects', () => {
    const k = newKit(); mouth(k, 0, 0); const p = k.ground.pos; let low = 0, high = 0, out = 0
    for (let i = 0; i < p.length; i += 3) { low = Math.min(low, p[i + 1]); high = Math.max(high, p[i + 1]); out = Math.max(out, Math.hypot(p[i], p[i + 2])) }
    expect(low).toBeCloseTo(-MOUTH.deep, 2); expect(high).toBeGreaterThan(0.25); expect(high).toBeLessThan(0.55); expect(out).toBeLessThan(1.2); expect(p.length / 9).toBeLessThan(1800)
    expect(spoil(MOUTH.crest)).toBeCloseTo(MOUTH.high); expect(spoil(0)).toBe(0); expect(clips.hole).toBeGreaterThan(MOUTH.out)
  })
})
describe('its sounds', () => {
  it('are in the catalogue, CC0, the version the page asks for', () => { for (const f of Object.values(NEST_CLIPS).flat()) { const s = sounds.sounds.find((q) => q.file === f)!; expect(s, f).toBeTruthy(); expect(s.hash).toBe(NEST_HASH[f]); expect(s.source).not.toMatch(/Epidemic/) } })
  it('a pack is one patter, never one sound a leg', () => {
    const p = new Patter(); let n = 0
    for (let t = 0; t < 3; t += 1 / 60) { for (let i = 0; i < 20; i++) p.step(i % 3 === 0, 2, 7); const s = p.update(1 / 60); if (s) { n++; expect(s.gain).toBeLessThanOrEqual(1) } }
    expect(n).toBeLessThanOrEqual(Math.ceil(3 / PATTER_S) + 1); expect(n).toBeGreaterThan(5)
    for (let i = 0; i < 60; i++) p.update(1 / 60)
    expect(p.update(1 / 60)).toBeNull()
  })
})
