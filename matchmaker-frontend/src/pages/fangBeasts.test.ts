import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, BEASTS, LOOKS, STAIN_SIZE, gradeOf, patchCoat, type BeastKind } from './fangBeasts'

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
    const [lo, hi] = { bear: [1.05, 1.2], boar: [0.85, 1.0], wolf: [0.78, 0.95] }[k] // shoulder (wolf: ears) height, m
    expect(top).toBeGreaterThan(lo); expect(top).toBeLessThan(hi)
    if (k === 'boar') expect(z1 - z0).toBeGreaterThan(1.4)
    const base = a.object.getObjectByName('base') as THREE.Mesh, m = base.material as THREE.ShaderMaterial
    expect(m.fragmentShader).toContain('uFangGrade')
    expect(m.uniforms.uShellsOn.value).toBe(0) // no fur shells or fins at the game LOD
    expect(m.uniforms.uPaintEyes.value).toBe(1)
    beast.set('enchanted', true)
    expect((m.uniforms.uEyeTint.value as THREE.Color[])[0].getHexString(THREE.SRGBColorSpace)).toBe('5a1a14')
    beast.dispose()
  }, 30000)

  it('enchanted: darker, greyer, cool; dull red eyes that catch light, no emissive anywhere', () => {
    for (const k of KINDS) {
      const p = gradeOf(k, 0, 0), e = gradeOf(k, 1, 0)
      expect(e.value / p.value).toBeCloseTo(0.75, 5)
      expect(e.sat / p.sat).toBeCloseTo(0.6, 5)
      expect(e.cool).toBeGreaterThan(p.cool)
      expect(e.eye).toBe('#5a1a14')
      expect(e.eyeRough).toBeCloseTo(0.15)
      expect(p.eyeRough).toBeCloseTo(0.2)
    }
    expect(JSON.stringify({ BEASTS, LOOKS })).not.toMatch(/emissive|glow|bloom/i)
  })

  it('drained carcass: value -15%, saturation -50%, dull eyes; a carcass keeps its enchanted coat', () => {
    for (const k of KINDS) {
      const p = gradeOf(k, 0, 0), d = gradeOf(k, 0, 1), ed = gradeOf(k, 1, 1)
      expect(d.value / p.value).toBeCloseTo(0.85, 5)
      expect(d.sat / p.sat).toBeCloseTo(0.5, 5)
      expect(d.eyeRough).toBeGreaterThan(0.5)
      expect(ed.value).toBeLessThan(d.value)
      expect(STAIN_SIZE[k]).toBeLessThanOrEqual(0.5)
    }
    expect(lum(LOOKS.drained.eye)).toBeLessThan(lum('#808080'))
  })

  it('the coat patch fails loudly if the library shader changed', () => {
    expect(() => patchCoat('void main() {}')).toThrow(/no longer has/)
  })
})
