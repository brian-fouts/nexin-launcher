import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, BEASTS, ENCH_VALUE, FUR, LOOKS, STAIN_SIZE, gradeOf, stainDecal, patchCoat, patchCoatVertex, type BeastKind } from './fangBeasts'

const bake = (k: BeastKind) => { const b = readFileSync(new URL(`../../public/models/fang/fang-${k}.animal`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const KINDS: BeastKind[] = ['bear', 'boar', 'wolf']
const lum = (hex: string) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b }

describe('Of Fire and Fang creatures (art 8.1, 8.3, 8.4)', () => {
  it.each(KINDS)('%s: the bake is at most 3k triangles, sized per the brief, drawn shell-less with the fang grade', async (k) => {
    const beast = await Beast.create(k, { baked: bake(k) }), a = beast.animal
    expect(a.stats.triangles).toBeLessThanOrEqual(3000)
    expect(a.stats.triangles).toBeGreaterThan(2500)
    expect(BEASTS[k].species).toBe(k)
    const p = (a as unknown as { data: { pos: Float32Array } }).data.pos
    let top = 0, z0 = Infinity, z1 = -Infinity
    for (let i = 0; i < p.length; i += 3) { top = Math.max(top, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]) }
    // shoulder height, m (wolf: the ears; boar: the bristle mane stands up to ~0.12 m over the withers)
    const [lo, hi] = { bear: [1.05, 1.2], boar: [0.95, 1.1], wolf: [0.78, 0.95] }[k]
    expect(top).toBeGreaterThan(lo); expect(top).toBeLessThan(hi)
    if (k === 'boar') expect(z1 - z0).toBeGreaterThan(1.4)
    const base = a.object.getObjectByName('base') as THREE.Mesh, m = base.material as THREE.ShaderMaterial
    expect(m.fragmentShader).toContain('uFangGrade')
    expect(m.fragmentShader).toContain('fangFur()') // strands and clumps in the coat (look round 2)
    expect(m.vertexShader).toContain('vFangC = aComb')
    expect([...(m.uniforms.uFangFur.value as THREE.Vector4).toArray()]).toEqual([...FUR[k]])
    expect(m.uniforms.uShellsOn.value).toBe(0) // no fur shells or fins at the game LOD
    expect(m.uniforms.uPaintEyes.value).toBe(1)
    beast.set('enchanted', true)
    expect((m.uniforms.uEyeTint.value as THREE.Color[])[0].getHexString(THREE.SRGBColorSpace)).toBe('5a1a14')
    beast.dispose()
  }, 30000)

  it('enchanted: cold ash grey (no colour left), lighter for the dark bear and boar, darker for the wolf; dull red eyes that catch light, no emissive anywhere', () => {
    for (const k of KINDS) {
      const p = gradeOf(k, 0, 0), e = gradeOf(k, 1, 0)
      expect(e.value / p.value).toBeCloseTo(ENCH_VALUE[k], 5)
      expect(e.sat).toBe(0)
      expect(e.cool).toBeGreaterThan(p.cool)
      // the 2026-12-18 ruling: mean coat luma >= 20% away from the plain coat (measured at the game camera: bear +55%,
      // boar +28%, wolf -26%, chroma <= 0.01); the albedo factor leaves margin for the tone curve
      if (k === 'wolf') expect(ENCH_VALUE[k]).toBeLessThanOrEqual(0.75)
      else expect(ENCH_VALUE[k]).toBeGreaterThanOrEqual(1.4)
      expect(e.eye).toBe('#5a1a14')
      expect(e.eyeRough).toBeCloseTo(0.15)
      expect(p.eyeRough).toBeCloseTo(0.2)
    }
    expect(JSON.stringify({ BEASTS, LOOKS })).not.toMatch(/emissive|glow|bloom/i)
  })

  it('drained carcass: one rule for every species (value -15%, saturation -50%), dull eyes; a carcass keeps its enchanted coat', () => {
    for (const k of KINDS) {
      const p = gradeOf(k, 0, 0), d = gradeOf(k, 0, 1), ed = gradeOf(k, 1, 1), e = gradeOf(k, 1, 0)
      expect(d.value / p.value).toBeCloseTo(0.85, 5)
      expect(d.sat / p.sat).toBeCloseTo(0.5, 5)
      expect(d.eyeRough).toBeGreaterThan(0.5)
      expect(ed.value / e.value).toBeCloseTo(0.85, 5)
      expect(ed.sat).toBe(0)
      expect(STAIN_SIZE[k]).toBeLessThanOrEqual(0.25) // small (look round 2)
    }
    expect(lum(LOOKS.drained.eye)).toBeLessThan(lum('#808080'))
  })

  it('the coat patch fails loudly if the library shader changed', () => {
    expect(() => patchCoat('void main() {}')).toThrow(/no longer has/)
    expect(() => patchCoatVertex('void f() {}')).toThrow(/no longer has/)
  })

  it.each(KINDS)('%s: a carcass has its mouth closed (8.4 ruling: no open red mouth)', async (k) => {
    const beast = await Beast.create(k, { baked: bake(k) }), a = beast.animal
    const jaw = (a as unknown as { motion: { jaw: { x: number } } }).motion.jaw
    for (let i = 0; i < 10; i++) a.update(1 / 30)
    a.play('death')
    let open = 0
    for (let i = 0; i < 150; i++) { a.update(1 / 30); if (a.state.posture === 'dead') open = Math.max(open, jaw.x) }
    expect(a.state.posture).toBe('dead')
    expect(open).toBeLessThan(0.02) // the library leaves it at 0.1 rad
    beast.dispose()
  }, 30000)

  it('the boar has a bristle mane along the spine that stands above the back (reads from above)', async () => {
    const p = (await Beast.create('boar', { baked: bake('boar') })).animal as unknown as { data: { pos: Float32Array } }
    const pos = p.data.pos
    let ridge = 0
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]) < 0.12 && pos[i + 1] > 0.88 && pos[i + 2] > -0.35 && pos[i + 2] < 0.4) ridge++
    expect(ridge).toBeGreaterThan(100) // blade tips over the withers, neck and back (the bare round-1 back: 8)
  }, 30000)

  it('the boar mane is unbroken from crown to loins (look round 2 ruling: no gap at the withers)', async () => {
    const pos = ((await Beast.create('boar', { baked: bake('boar') })).animal as unknown as { data: { pos: Float32Array } }).data.pos
    // the ridge's top along the spine in 8 cm bins from the loins (z -0.36) to the crown (z 0.52): bristles everywhere, no dip
    const top = new Array(12).fill(-9)
    for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]) < 0.12) { const k = Math.floor((pos[i + 2] + 0.36) / 0.08); if (k >= 0 && k < 12) top[k] = Math.max(top[k], pos[i + 1]) }
    for (let k = 0; k < 11; k++) {
      expect(top[k]).toBeGreaterThan(0.8)
      expect(top[k]).toBeGreaterThan(Math.max(top[k - 1] ?? 0, top[k + 1]) - 0.09)
    }
  }, 30000)

  it('the boar hooves are one clean material: no triangle runs from the hoof into the coat (the pink band)', () => {
    // the Beast's data keeps tint.w, the library's material id (5: hoof), per vertex
    return Beast.create('boar', { baked: bake('boar') }).then((x) => {
      const d = (x.animal as unknown as { data: { tint: Float32Array; index: Uint32Array | Uint16Array } }).data
      let mixed = 0, hoof = 0
      for (let t = 0; t < d.index.length; t += 3) {
        const ids = [0, 1, 2].map((k) => Math.round(d.tint[d.index[t + k] * 4 + 3]))
        if (ids.includes(5)) { hoof++; if (ids.some((v) => v !== 5)) mixed++ }
      }
      expect(hoof).toBeGreaterThan(20)
      expect(mixed).toBe(0)
      for (let v = 0; v < d.tint.length / 4; v++) if (Math.round(d.tint[v * 4 + 3]) === 5) expect([...d.tint.subarray(v * 4, v * 4 + 3)].map((c) => +c.toFixed(4))).toEqual([0.0232, 0.0176, 0.0144]) // dark horn #2a2420 (linear)
    })
  }, 30000)

  it('the neck stain is a flat ground decal: no thickness, dried blood #3e0a0c, roughness 0.6, no shine, soft irregular edge', () => {
    const m = stainDecal(0.22, 3)
    const g = m.geometry
    g.computeBoundingBox()
    const bb = g.boundingBox!
    expect(bb.max.y - bb.min.y).toBe(0)
    expect(bb.max.x - bb.min.x).toBeLessThanOrEqual(0.22)
    const mat = m.material as THREE.MeshPhysicalMaterial
    expect('#' + mat.color.getHexString()).toBe('#3e0a0c')
    expect(mat.roughness).toBe(0.6)
    expect(mat.metalness).toBe(0)
    expect(mat.specularIntensity).toBe(0)
    expect(mat.emissive.getHex()).toBe(0)
    const a = g.getAttribute('color')
    const alphas = new Set(Array.from({ length: a.count }, (_, i) => a.getW(i)))
    expect(alphas.has(0) && alphas.has(1)).toBe(true) // feathered edge, solid core
    const p = g.getAttribute('position'), r = Array.from({ length: (p.count - 1) / 2 }, (_, i) => Math.hypot(p.getX(2 + i * 2), p.getZ(2 + i * 2)))
    expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(0.01) // irregular, not a disc
  })
})

