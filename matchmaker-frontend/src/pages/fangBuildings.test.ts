// Of Fire and Fang buildings (brief 5.3-5.4): every model fits its server shade box (+- 0.3 m) and fills it, stays
// within the triangle budgets, rises in stages, rubble is low, the gate and bell move as briefed, berries get picked.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { TexCache } from './fangMaterials'
import { BATTERED_HP, BROKEN_GATE, FANG_STATES, FLAME_AT, FangBuildingKit, FangBuildingObject, GATE_SECONDS, SABOTAGE_KINDS, SABOTAGE_SECONDS, buildLook, sabotagePose, BELL, BERRY_CLUSTERS, SERVER_KINDS, buildState, BOX_SLACK, BUILD_BUDGET, FANG_BOXES, FANG_BUILDS, STONE_TIER, berryBush, bellPose, buildingModel, gatePose, modelBounds, type FangState, type FangTier } from './fangBuildings'

const TIERS: FangTier[] = ['wood', 'stone']
const tiersOf = (k: (typeof FANG_BUILDS)[number]) => TIERS.filter((t) => t === 'wood' || STONE_TIER[k])

describe('Of Fire and Fang buildings', () => {
  for (const kind of FANG_BUILDS) for (const tier of tiersOf(kind)) {
    it(`${kind} (${tier}) fits its server box and fills it`, () => {
      const box = FANG_BOXES[kind]
      const b = modelBounds(buildingModel(kind, tier, 'built'))
      if (!box) return
      const s = BOX_SLACK + 1e-3
      expect(b.min.x).toBeGreaterThanOrEqual(-box.w / 2 - s); expect(b.max.x).toBeLessThanOrEqual(box.w / 2 + s)
      expect(b.min.z).toBeGreaterThanOrEqual(-box.d / 2 - s); expect(b.max.z).toBeLessThanOrEqual(box.d / 2 + s)
      expect(b.max.y).toBeLessThanOrEqual(box.h + s)
      // fills it: reaches each side and the top to within the slack
      expect(b.min.x).toBeLessThanOrEqual(-box.w / 2 + s); expect(b.max.x).toBeGreaterThanOrEqual(box.w / 2 - s)
      expect(b.min.z).toBeLessThanOrEqual(-box.d / 2 + s); expect(b.max.z).toBeGreaterThanOrEqual(box.d / 2 - s)
      expect(b.max.y).toBeGreaterThanOrEqual(box.h - s)
    })
    it(`${kind} (${tier}) is within its triangle budget in every state`, () => {
      for (const st of FANG_STATES) for (const sab of [false, true]) expect(buildingModel(kind, tier, st, sab).tris, `${st} ${sab}`).toBeLessThanOrEqual(BUILD_BUDGET[kind])
    })
    it(`${kind} (${tier}) rises in stages and falls to a low pile`, () => {
      const h = (st: FangState) => modelBounds(buildingModel(kind, tier, st)).max.y
      const full = h('built')
      expect(h('site1')).toBeLessThan(full)
      expect(h('site2')).toBeLessThan(full)
      expect(h('site1')).toBeLessThanOrEqual(h('site2') + 1e-6)
      expect(h('rubble')).toBeLessThanOrEqual(0.6)
    })
  }
  it('watchtower platform stands well above the wall top', () => {
    const wall = modelBounds(buildingModel('wall')).max.y
    expect(wall).toBeLessThanOrEqual(3.1 + 1e-3)
    expect(modelBounds(buildingModel('watchtower')).max.y).toBeGreaterThan(8)
  })
  it('wood and stone walls differ (pointed logs vs squared coping) and butt within 0.1 m', () => {
    const w = modelBounds(buildingModel('wall', 'wood')), s = modelBounds(buildingModel('wall', 'stone'))
    expect(Math.abs(w.max.x - s.max.x)).toBeLessThanOrEqual(0.1)
    expect(Math.abs(w.min.x - s.min.x)).toBeLessThanOrEqual(0.1)
    expect(Object.keys(buildingModel('wall', 'wood').parts)).toEqual(['bark'])
    expect(Object.keys(buildingModel('wall', 'stone').parts)).toEqual(['stone'])
  })
  it('the gate has two hinged leaves and a swing bar; it opens bar first, then the leaves 90 degrees', () => {
    const g = buildingModel('gate', 'wood')
    expect(g.moving.map((m) => m.name).sort()).toEqual(['bar', 'leafL', 'leafR'])
    expect(gatePose(0)).toEqual({ bar: 0, leaf: 0 })
    expect(gatePose(1).leaf).toBeCloseTo(Math.PI / 2)
    expect(gatePose(1).bar).toBeCloseTo(Math.PI / 2)
    expect(gatePose(0.2).leaf).toBe(0) // the bar is lifted before the leaves move
    for (let t = 0; t < 1; t += 0.05) expect(gatePose(t + 0.05).leaf).toBeGreaterThanOrEqual(gatePose(t).leaf) // no snap back
  })
  it('the bell swings within 25 degrees, settles, and the clapper stays inside', () => {
    let peak = 0, crossings = 0, side = 0
    for (let t = 0; t < BELL.seconds + 1; t += 1 / 60) {
      const p = bellPose(t)
      peak = Math.max(peak, Math.abs(p.bell))
      if (Math.abs(p.bell) > 0.02) { if (side && Math.sign(p.bell) !== side) crossings++; side = Math.sign(p.bell) }
      expect(Math.abs(p.clapper)).toBeLessThanOrEqual((BELL.clapperMax * Math.PI) / 180 + 1e-9)
    }
    expect(peak).toBeLessThanOrEqual((BELL.amplitude * Math.PI) / 180)
    expect(peak).toBeGreaterThan((15 * Math.PI) / 180)
    expect(crossings).toBeGreaterThanOrEqual(3) // 2-3 swings back and forth
    expect(bellPose(BELL.seconds + 0.5)).toEqual({ bell: 0, clapper: 0 })
  })
  it('the berry bush is a low shrub <= 1.5k triangles with ~24 clusters ranked for picking', () => {
    const b = berryBush()
    expect(b.tris).toBeLessThanOrEqual(1500)
    b.leaves.computeBoundingBox()
    const s = b.leaves.boundingBox!
    expect(s.max.y).toBeGreaterThanOrEqual(1.0); expect(s.max.y).toBeLessThanOrEqual(1.6)
    expect(s.max.x - s.min.x).toBeGreaterThanOrEqual(1.5); expect(s.max.x - s.min.x).toBeLessThanOrEqual(2.3)
    const ranks = new Set(Array.from(b.berries.getAttribute('aRank').array as Float32Array))
    expect(ranks.size).toBe(BERRY_CLUSTERS)
    expect(Math.max(...ranks)).toBeLessThan(1)
  })
  it('reads the server rows: kind codes in its order, stages 0..3 and HP to a look', () => {
    expect(SERVER_KINDS).toEqual(['wall', 'gate', 'watchtower', 'torch', 'brazier', 'bell', 'storehouse', 'forge'])
    expect([0, 1, 2, 3].map((st) => buildState(st, 100))).toEqual(['site1', 'site2', 'built', 'built'])
    expect(buildState(3, 49)).toBe('damaged')
    expect(buildState(3, 0)).toBe('rubble')
  })
})

describe('damage and sabotage looks (repairs brief 2, 3, 7)', () => {
  const HURT: FangState[] = ['battered', 'damaged']
  const lit = [...FANG_BUILDS].filter((k) => FLAME_AT[k])
  it('a row maps to one look: 90-50 battered, 45-5 wrecked, 0 rubble, and sabotage apart from HP', () => {
    for (const hp of [100, 95]) expect(buildLook('wall', 3, hp).state).toBe('built')
    for (const hp of [BATTERED_HP, 75, 50]) expect(buildLook('wall', 3, hp).state).toBe('battered')
    for (const hp of [45, 5]) expect(buildLook('wall', 3, hp).state).toBe('damaged')
    expect(buildLook('gate', 3, 0, true)).toEqual({ state: 'rubble', sabotaged: false })
    expect(buildLook('gate', 1, 60, true)).toEqual({ state: 'site2', sabotaged: false }) // a site shows its stage, never damage
    for (const hp of [100, 70, 30]) for (const k of SABOTAGE_KINDS) expect(buildLook(k, 3, hp, true).sabotaged).toBe(true)
    expect(buildLook('wall', 3, 100, true).sabotaged).toBe(false)
    for (let hp = 0; hp <= 100; hp += 5) expect(buildState(3, hp)).toBe(hp === 0 ? 'rubble' : hp < 50 ? 'damaged' : 'built') // the game's own look is as it was
  })
  for (const kind of FANG_BUILDS) for (const tier of tiersOf(kind)) it(`${kind} (${tier}): each step changes the model, stays in the box and uses the same materials`, () => {
    const built = buildingModel(kind, tier, 'built'), mats = (m: typeof built) => new Set([m.parts, ...m.moving.map((x) => x.parts)].flatMap((p) => Object.keys(p)))
    const all = mats(built), pos = (st: FangState) => JSON.stringify(Object.values(buildingModel(kind, tier, st).parts).map((g) => Array.from(g!.getAttribute('position').array)))
    expect(new Set([pos('built'), pos('battered'), pos('damaged')]).size).toBe(3)
    for (const st of HURT) {
      const m = buildingModel(kind, tier, st), b = modelBounds(m), box = FANG_BOXES[kind], s = BOX_SLACK + 1e-3
      for (const k of mats(m)) expect(['plank', 'bark', 'stone', 'pitch', ...all]).toContain(k)
      if (!box) continue
      expect(Math.max(-b.min.x, b.max.x)).toBeLessThanOrEqual(box.w / 2 + s); expect(Math.max(-b.min.z, b.max.z)).toBeLessThanOrEqual(box.d / 2 + s); expect(b.max.y).toBeLessThanOrEqual(box.h + s)
    }
  })
  it('fires still burn where the light is (within 0.1 m) in every hurt look', () => {
    for (const k of lit) {
      const centre = (st: FangState) => { const g = buildingModel(k, 'wood', st).parts.flame!; g.computeBoundingBox(); const b = g.boundingBox!; return new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2) }
      for (const st of HURT) expect(centre(st).distanceTo(centre('built')), `${k} ${st}`).toBeLessThanOrEqual(0.1)
    }
  })
  const M = new THREE.Matrix4(), T = [...Array(43).keys()].map((i) => i / 60)
  /** A part's vertices at `t`, in the building's frame. */
  const points = (tier: FangTier, kind: 'gate' | 'brazier', name: string, t: number, f = 0) => {
    const mv = buildingModel(kind, tier, 'built', true).moving.find((x) => x.name === name)!, out: THREE.Vector3[] = []
    sabotagePose(mv.name, tier, f, t, M)
    for (const g of Object.values(mv.parts)) { const p = g!.getAttribute('position'); for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M)) }
    return out
  }
  for (const tier of TIERS) it(`${tier} gate, bar broken: the halves lie low between uneven leaves, one leaf's corner on the ground`, () => {
    for (const n of ['barL', 'barR']) { const y = points(tier, 'gate', n, Infinity).map((p) => p.y); expect(Math.max(...y)).toBeLessThanOrEqual(0.2); expect(Math.min(...y)).toBeGreaterThanOrEqual(-0.01) }
    const right = points(tier, 'gate', 'leafR', Infinity), left = points(tier, 'gate', 'leafL', Infinity)
    expect(Math.min(...right.map((p) => p.y))).toBeGreaterThanOrEqual(-0.03); expect(Math.min(...right.map((p) => p.y))).toBeLessThanOrEqual(0.04)
    expect(Math.min(...left.map((p) => p.y))).toBeGreaterThan(0.05) // still on both its hinges
    expect(BROKEN_GATE.right - BROKEN_GATE.left).toBe(30)
  })
  for (const tier of TIERS) it(`${tier} gate: the halves never pass through a leaf while they fall, and the moment ends at rest`, () => {
    const inv = new THREE.Matrix4(), w = tier === 'wood' ? 1.6 : 1.2, q = new THREE.Vector3()
    for (const t of T) for (const [leaf, side] of [['leafL', -1], ['leafR', 1]] as const) {
      const halves = ['barL', 'barR'].flatMap((n) => points(tier, 'gate', n, t))
      inv.copy(sabotagePose(leaf, tier, 0, t, M)).invert()
      const inside = halves.filter((p) => { q.copy(p).applyMatrix4(inv); const x = -side * q.x; return x > 0.02 && x < w - 0.02 && q.y > 0.1 && q.y < 2.6 && Math.abs(q.z) < 0.035 })
      expect(inside.length, `${leaf} ${t.toFixed(2)} s`).toBe(0)
    }
    for (const n of ['leafL', 'leafR', 'barL', 'barR'] as const) {
      const a = sabotagePose(n, tier, 0, SABOTAGE_SECONDS.gate!, new THREE.Matrix4()).elements, b = sabotagePose(n, tier, 0, Infinity, M).elements
      a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4))
    }
  })
  it('a torn-down brazier: no fire, the bowl on the ground 0.5-0.8 m out on the camera side, all inside its 2 m square', () => {
    const kit = new FangBuildingKit(new TexCache((_u, _ok) => undefined))
    for (let f = 0; f < 4; f++) {
      expect(kit.make('brazier', 'wood', 'built', true, f).lit).toBe(false)
      const b = modelBounds(buildingModel('brazier', 'wood', 'built', true), { tier: 'wood', facing: f })
      for (const v of [-b.min.x, b.max.x, -b.min.z, b.max.z]) expect(v).toBeLessThanOrEqual(1.02)
      sabotagePose('bowl', 'wood', f, Infinity, M)
      const at = new THREE.Vector3().setFromMatrixPosition(M), d = Math.hypot(at.x, at.z), world = at.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (f * Math.PI) / 2)
      expect(d).toBeGreaterThanOrEqual(0.5); expect(d).toBeLessThanOrEqual(0.8); expect(world.z).toBeGreaterThan(0.35) // south: never behind the stand
      const y = points('wood', 'brazier', 'bowl', Infinity, f).map((p) => p.y)
      expect(Math.min(...y)).toBeGreaterThan(-0.03); expect(Math.min(...y)).toBeLessThan(0.05)
      for (const t of T) expect(Math.min(...points('wood', 'brazier', 'bowl', t, f).map((p) => p.y)), `${t}`).toBeGreaterThan(-0.05) // never through the ground
    }
  })
  it('a broken gate ignores walkers; mended, it shuts from the uneven leaves without a jump', () => {
    const kit = new FangBuildingKit(new TexCache((_u, _ok) => undefined)), broken = kit.make('gate', 'wood', 'built', true), whole = kit.make('gate', 'wood', 'built')
    const yaw = (o: FangBuildingObject, i: number) => { const p = o.group.children.filter((c) => !(c as THREE.Mesh).isMesh)[i], x = new THREE.Vector3(1, 0, 0).applyQuaternion(p.quaternion); return Math.atan2(-x.z, x.x) }
    const was = yaw(broken, 0)
    broken.setGate(0); expect(yaw(broken, 0)).toBe(was)
    whole.setMending(1)
    for (const i of [0, 1]) expect(yaw(whole, i)).toBeCloseTo(yaw(broken, i), 3)
    let last = [0, 1].map((i) => yaw(whole, i))
    for (let t = 0; t <= GATE_SECONDS; t += 1 / 60) {
      whole.setMending(1 - t / GATE_SECONDS)
      const now = [0, 1].map((i) => yaw(whole, i))
      now.forEach((v, i) => expect(Math.abs(v - last[i])).toBeLessThan(0.09)); last = now
    }
    whole.setMending(0)
    for (const i of [0, 1]) expect(yaw(whole, i)).toBeCloseTo(0, 6)
  })
})
