import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MAX_TILT_DEG, SCENERY_KINDS, SCENERY_MATS, SHAPES_PER_VARIANT, SINK, buildScenery, castsShade, sceneryCaster, sceneryMatrix, sceneryParts, sceneryTris, type SceneryRow } from './fangScenery'
import { groundLayers, pathWeight } from './fangGroundLayers'
import { groundMaterial } from './fangMaterials'
import mapData from '../games/fangMap.json'

const flat = () => 0
const tex = { get: () => new THREE.Texture() } as any
const mats = Object.fromEntries(SCENERY_MATS.map((m) => [m, new THREE.MeshStandardMaterial()])) as any
const box = (kind: string, v: number, seed = 1) => {
  const b = new THREE.Box3()
  for (const g of Object.values(sceneryParts(kind, v, seed))) { g!.computeBoundingBox(); b.union(g!.boundingBox!) }
  return b
}

describe('scenery kit (art brief 13.1, cto FS2)', () => {
  it('every kind, variant and shape seed stays under its game-LOD triangle cap', () => {
    for (const [kind, k] of Object.entries(SCENERY_KINDS)) {
      k.variants.forEach((_, v) => {
        for (let s = 1; s <= SHAPES_PER_VARIANT; s++) {
          const t = sceneryTris(kind, v, s)
          expect(t, `${kind}/${v}/${s}`).toBeGreaterThan(0)
          expect(t, `${kind}/${v}/${s}`).toBeLessThanOrEqual(k.tris)
        }
      })
    }
  })
  it('each prop is as tall as its table row (sizes against a 1.75 m villager)', () => {
    for (const [kind, k] of Object.entries(SCENERY_KINDS)) {
      k.variants.forEach((_, v) => {
        const b = box(kind, v)
        expect(b.max.y, `${kind}/${v} height`).toBeGreaterThan(k.h[v] * 0.75)
        expect(b.max.y, `${kind}/${v} height`).toBeLessThan(k.h[v] * 1.3 + 0.05)
      })
    }
  })
  it('each prop fits its footprint (what nav blocks is what is drawn)', () => {
    for (const [kind, k] of Object.entries(SCENERY_KINDS)) {
      k.variants.forEach((_, v) => {
        const b = box(kind, v)
        const [hx, hz] = k.shape === 'box' ? [k.half![v][1], k.half![v][0]] : [k.r![v], k.r![v]]
        // the drawn prop spans most of its footprint and pokes out of it by little (cart shafts, tumbled blocks)
        expect(Math.max(-b.min.x, b.max.x), `${kind}/${v} x`).toBeLessThan(hx * 1.5 + 0.35)
        expect(Math.max(-b.min.z, b.max.z), `${kind}/${v} z`).toBeLessThan(hz * 1.5 + 0.35)
        expect(b.max.x - b.min.x + b.max.z - b.min.z, `${kind}/${v} spread`).toBeGreaterThan((hx + hz) * 0.8)
      })
    }
  })
  it('no Kenney piece and no model file: every prop is built from the kit textures', () => {
    const src = readFileSync(new URL('./fangScenery.ts', import.meta.url), 'utf8')
    expect(src.toLowerCase()).not.toContain('kenney')
    expect(src).not.toMatch(/\.glb|models\//)
    for (const f of ['scenery_cards.png', 'path_diff.jpg', 'path_nor.jpg', 'gravel_diff.jpg', 'gravel_nor.jpg']) {
      expect(existsSync(new URL(`../../public/art-textures/fang/${f}`, import.meta.url)), f).toBe(true)
    }
    const credits = readFileSync(new URL('../../public/art-textures/fang/CREDITS.txt', import.meta.url), 'utf8')
    for (const f of ['path_*', 'gravel_*', 'scenery_cards.png']) expect(credits).toContain(f)
  })
})

describe('placement (brief 13.3)', () => {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  it('sits on flat ground sunk 3-8 cm at its own scale', () => {
    for (let i = 0; i < 30; i++) {
      sceneryMatrix(['stump', 10 + i * 1.3, 20 + i * 0.7, 0, i * 30, 1.1], flat).decompose(p, q, s)
      expect(-p.y).toBeGreaterThanOrEqual(SINK[0] - 1e-6)
      expect(-p.y).toBeLessThanOrEqual(SINK[1] + 1e-6)
      expect(s.x).toBeCloseTo(1.1)
    }
  })
  it('an upright prop leans at most 6 degrees on a slope; a log lies along it', () => {
    const hill = (x: number) => x * 0.3 // about 17 degrees
    const up = new THREE.Vector3(0, 1, 0)
    sceneryMatrix(['fence', 50, 50, 0, 0, 1], hill).decompose(p, q, s)
    expect(THREE.MathUtils.radToDeg(up.clone().applyQuaternion(q).angleTo(up))).toBeLessThanOrEqual(MAX_TILT_DEG + 0.01)
    sceneryMatrix(['log', 50, 50, 0, 90, 1], hill).decompose(p, q, s)
    expect(THREE.MathUtils.radToDeg(up.clone().applyQuaternion(q).angleTo(up))).toBeGreaterThan(15)
  })
  it('on a slope an upright prop goes down to the low side (no gap), never deeper than a third of its height', () => {
    const hill = (x: number) => x * 0.3
    sceneryMatrix(['cart', 50, 50, 0, 0, 1], hill).decompose(p, q, s)
    expect(p.y).toBeLessThan(hill(50) - 0.1)
    expect(p.y).toBeGreaterThanOrEqual(hill(50) - SCENERY_KINDS.cart.h[0] / 3 - 1e-6)
  })
  it("the yaw turns the prop's length to the map bearing (0 = north = scene -z)", () => {
    const north = new THREE.Vector3(0, 0, 1).applyQuaternion(sceneryMatrix(['log', 0, 0, 0, 0, 1], flat).decompose(p, q, s) && q)
    expect(north.z).toBeCloseTo(-1)
    const east = new THREE.Vector3(0, 0, 1).applyQuaternion(sceneryMatrix(['log', 0, 0, 0, 90, 1], flat).decompose(p, q, s) && q)
    expect(east.x).toBeCloseTo(1)
  })
})

describe('draw calls and shadows (cto FS1, FS3, FM5)', () => {
  const rows: SceneryRow[] = []
  for (const [kind, k] of Object.entries(SCENERY_KINDS)) k.variants.forEach((_, v) => { for (let i = 0; i < 6; i++) rows.push([kind, i * 7 + v * 3, kind.length * 5, v, i * 47, 0.9 + i * 0.05]) })
  it('the whole kit, every kind and variant many times, is at most 6 meshes', () => {
    const { meshes, tris } = buildScenery(rows, flat, mats, new THREE.MeshBasicMaterial())
    expect(meshes.length).toBeLessThanOrEqual(6)
    expect(tris).toBeGreaterThan(rows.length * 20)
  })
  it('no drawn prop casts a shadow; tall boulders and wall stubs cast from the hidden casters only', () => {
    const { meshes } = buildScenery(rows, flat, mats, new THREE.MeshBasicMaterial())
    const casting = meshes.filter((m) => m.castShadow)
    expect(casting.map((m) => m.name)).toEqual(['scenery-caster'])
    const tall = rows.filter(castsShade)
    expect(tall.length).toBeGreaterThan(0)
    expect(new Set(tall.map((r) => r[0]))).toEqual(new Set(['boulder', 'ruin_low']))
    expect(sceneryCaster(['boulder', 3, 4, 0, 10, 1.2], flat)![0]).toBe('ellipsoid')
    expect(sceneryCaster(['boulder', 3, 4, 0, 10, 0.9], flat)).toBeNull()
    expect(sceneryCaster(['grass', 3, 4, 0, 10, 1.15], flat)).toBeNull()
  })
  it("the map's scenery stays under FS2's 140k triangles in all (the merged kit is drawn whole)", () => {
    const rows = ((mapData as any).scenery ?? []) as SceneryRow[]
    const { tris } = buildScenery(rows, flat, mats, new THREE.MeshBasicMaterial())
    expect(tris).toBeLessThanOrEqual(140_000)
  })
  it('the same rows build the same scenery (no client randomness)', () => {
    const a = buildScenery(rows, flat, mats, new THREE.MeshBasicMaterial()), b = buildScenery(rows, flat, mats, new THREE.MeshBasicMaterial())
    expect(a.tris).toBe(b.tris)
    const pa = a.meshes[0].geometry.attributes.position.array, pb = b.meshes[0].geometry.attributes.position.array
    expect(Array.from(pa.slice(0, 300))).toEqual(Array.from(pb.slice(0, 300)))
  })
})

describe('ground variety (brief 13.2)', () => {
  const map = {
    play: [0, 0, 40, 40], zones: [{ kind: 'quarry', x: 32, y: 32, r: 8 }],
    paths: [{ pts: [[0, 10], [40, 10]], w: 2 }], scenery: [['outcrop', 10, 30, 0, 0, 1]],
  }
  const L = groundLayers(map, flat)
  const at = (x: number, y: number) => { const i = Math.floor(x / 0.5), j = Math.floor(y / 0.5); return [L.path[j * L.w + i], L.gravel[j * L.w + i]] }
  it('a path reads as a path: full in the middle, gone a metre past its edge, ragged between', () => {
    expect(at(20, 10)[0]).toBeGreaterThan(0.95)
    expect(at(20, 13.2)[0]).toBeLessThan(0.05)
    const edge = Array.from({ length: 40 }, (_, i) => pathWeight(i, 11, [[0, 10], [40, 10]], 2))
    expect(Math.max(...edge) - Math.min(...edge)).toBeGreaterThan(0.3) // the edge wanders (no straight line)
  })
  it('gravel on the quarry side and round an outcrop, none on the open meadow or flat ground', () => {
    expect(at(32, 32)[1]).toBeGreaterThan(0.9)
    expect(at(10, 30)[1]).toBeGreaterThan(0.6)
    // no ring: round the outcrop the edge is torn (gravel at one bearing, grass at another, same distance)
    const ring = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return at(10 + Math.cos(a) * 1.1, 30 + Math.sin(a) * 1.6)[1] })
    expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(0.4)
    expect(at(12.2, 30)[1]).toBeLessThan(0.1) // 2.2 m out across the slab's 1.4 m half-width: meadow
    expect(at(20, 22)[1]).toBeLessThan(0.05)
  })
  it('gravel shows on steep slopes only', () => {
    const steep = groundLayers({ play: [0, 0, 20, 20], zones: [] }, (x) => x * 0.9)
    const gentle = groundLayers({ play: [0, 0, 20, 20], zones: [] }, (x) => x * 0.15)
    expect(Math.min(...steep.gravel)).toBeGreaterThan(0.9)
    expect(Math.max(...gentle.gravel)).toBeLessThan(0.05)
  })
  it('the ground material takes the mask, and works without one (the Terrain page)', () => {
    const m = groundMaterial(tex, L)
    const shader = { uniforms: {} as any, vertexShader: '#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\nvoid main(){}' }
    ;(m.onBeforeCompile as any)(shader, null)
    expect(shader.uniforms.gLayer.value).toBe(L.tex)
    expect(shader.fragmentShader).toContain('gD4')
    expect(() => (groundMaterial(tex).onBeforeCompile as any)({ uniforms: {}, vertexShader: shader.vertexShader, fragmentShader: '#include <map_fragment>' }, null)).not.toThrow()
  })
})
