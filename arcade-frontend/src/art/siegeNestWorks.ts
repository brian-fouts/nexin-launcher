// What can be hit and what opens in The Diggings, alive (docs/art/nexin-siege.md "What the map lacks"): mouths, cores, the
// generator, the surge's holes and the rock pillars. The game says each frame what it knows (health 0..1, open, seconds
// dug), this finds the shape and plays the change: a side falls in, ribs spread, a fan limps, a hole opens. The thing
// itself shows its state: no bar, ring or glow. Geometry: siegeKitNest.ts, siegeKitPlant.ts. Calls: 1 to 3 a thing.
import * as THREE from 'three'
import { kitMeshes, type KitMaterials } from './siegeKit'
import { mul, newKit, rnd, type Kit, type RGB } from './siegeKitGeometry'
import { BLACK, EARTH, PALE, seenOnly } from './siegeKitEarth'
import { CORE_OPEN, CORE_S, FALL_S, SHUT_S, DISH, DISH_CUT, HEART_HZ, MOUTH, PILLAR_SKIN, core, fallsAt, mouth, pillar, stepOf, type Step } from './siegeKitNest'
import { BLOCK_AT, FAN, generator } from './siegeKitPlant'
import type { SiegeGrit } from './siegeGrit'

/** s: the surge digs this long; a rib snaps, a side falls, the generator dies in this */
export const DIG_S = 15, BLAST_S = 2
const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const free = (o: THREE.Object3D) => { o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.geometry.dispose() }); o.removeFromParent() }

/** what the sounds want to know; `a` how strong, 0..1 */
export type NestEvent = 'trickle' | 'slide' | 'crack' | 'spread' | 'burst' | 'bitten' | 'mended' | 'blast' | 'heave' | 'open' | 'rammed'
type Cutter = { pit(x: number, z: number, r: number): void }

/** Ribs on hinges in one mesh: moved on the processor, and only while they move. */
class Ribs {
  readonly mesh: THREE.Mesh
  private rest: Float32Array; private restN: Float32Array; private from: number[] = []; private at: number[][] = []; private out: number[][] = []; private was = -1
  constructor(parts: { kit: Kit; at: readonly number[]; out: readonly number[] }[], mat: THREE.Material) {
    const all = newKit().ground
    for (const p of parts) { this.from.push(all.pos.length / 3); this.at.push([...p.at]); this.out.push([...p.out]); for (const k of ['pos', 'nor', 'uv', 'col'] as const) for (const v of p.kit.ground[k]) all[k].push(v) }
    this.from.push(all.pos.length / 3); this.rest = new Float32Array(all.pos); this.restN = new Float32Array(all.nor)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(all.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(all.nor), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(all.uv), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(all.col), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.6)
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.pose(0)
  }
  /** 0 shut, 1 spread; each follows its neighbour a little later */
  pose(open: number): void {
    if (open === this.was) return
    this.was = open; const P = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, N = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute, p = P.array as Float32Array, n = N.array as Float32Array
    for (let i = 0; i + 1 < this.from.length; i++) {
      const k = smooth(open, 0.04 * i, 0.72 + 0.04 * i), a = CORE_OPEN * k * (1 + 0.1 * Math.sin(k * Math.PI)), c = Math.cos(a), s = Math.sin(a), [ox, , oz] = this.out[i], [ax, ay, az] = this.at[i]
      for (let v = this.from[i] * 3; v < this.from[i + 1] * 3; v += 3) for (const [to, r, x0, y0, z0] of [[p, this.rest, ax, ay, az], [n, this.restN, 0, 0, 0]] as const) {
        const o = r[v] * ox + r[v + 2] * oz, t = r[v] * oz - r[v + 2] * ox, y = r[v + 1], q = o * c + y * s // outward and up turn into each other; across stays
        to[v] = x0 + q * ox + t * oz; to[v + 1] = y0 + y * c - o * s; to[v + 2] = z0 + q * oz - t * ox
      }
    }
    P.needsUpdate = N.needsUpdate = true
  }
}

/** how many steps round a plate of each band is */
const WIDE = [5, 3, 2, 1, 2]
/** The surge's hole: one sheet of plates that cracks, heaves, sinks into a funnel and falls in again. */
class Dish {
  readonly mesh: THREE.Mesh
  private tri: number[][] = [] // for each corner: ring, turn, plate, under?
  private was = ''
  constructor(readonly seed: number, mat: THREE.Material) {
    const n = DISH.n
    for (const under of [0, 1]) for (let k = 0; k + 1 < DISH.r.length; k++) for (let i = 0; i < n; i++) { const w = WIDE[k], plate = under ? -1 : k * 100 + Math.floor(i / w), A = [k, i], B = [k, i + 1], C = [k + 1, i], D = [k + 1, i + 1]; for (const t of k ? [[C, D, B], [C, B, A]] : [[C, D, A]]) for (const q of t) this.tri.push([...q, plate, under]) }
    const g = new THREE.BufferGeometry(), N = this.tri.length, uv = new Float32Array(N * 2)
    this.tri.forEach(([k, i], v) => { const a = (i / n) * Math.PI * 2; uv[v * 2] = (Math.sin(a) * DISH.r[k] + seed) / 10; uv[v * 2 + 1] = (Math.cos(a) * DISH.r[k]) / 10 })
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2)
    this.mesh = new THREE.Mesh(g, mat); this.mesh.receiveShadow = true
  }
  /** `dug`: s of digging, 0 to 15; `open` 0..1 after that (falling in again it goes back to 0 with dug 0); `t`: now, for the trembling */
  pose(dug: number, open: number, t: number): void {
    const shiver = dug > 0 && open < 1 ? Math.floor(t * 20) : 0, key = `${dug.toFixed(2)} ${open.toFixed(3)} ${shiver}`
    if (key === this.was) return
    this.was = key
    const crack = smooth(dug, 0, 5), heave = smooth(dug, 4.5, 9.5) * (1 - smooth(dug, 10, 12.5)), sink = Math.max(open, smooth(dug, 10, 15)), rough = 0.35 + 0.65 * crack
    const g = this.mesh.geometry, P = g.getAttribute('position').array as Float32Array, C = g.getAttribute('color').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, n = DISH.n, seed = this.seed
    const mid: RGB = mul(EARTH, 1.45), rim: RGB = [(EARTH[0] + PALE[0]) / 2, (EARTH[1] + PALE[1]) / 2, (EARTH[2] + PALE[2]) / 2]
    this.tri.forEach(([k, i, plate, under], v) => {
      const a0 = ((i + [0, 0, 0.5, 0.2, 0.6, 0.3][k]) / n) * Math.PI * 2, j = i % n, last = k === DISH.r.length - 1, wob = k && !last ? (rnd(seed, j, k) - 0.5) * 0.26 : 0
      let r = DISH.r[k] + wob + (last ? rnd(seed, j, 3) * 0.3 : 0), a = a0 + (k && !last ? (rnd(seed, j, k + 20) - 0.5) * 0.26 : 0)
      let y = DISH.dish[k] + (DISH.heave[k] - DISH.dish[k]) * heave + (DISH.open[k] - DISH.dish[k]) * sink * (1 - heave)
      if (sink) r += (k === 2 ? 0.05 : 0) * sink
      const black = smooth(-y, 0.18, 0.55)
      if (under) { y -= 0.05; const c = mul(EARTH, 0.34 * (1 - black)); C[v * 3] = Math.max(BLACK[0], c[0]); C[v * 3 + 1] = Math.max(BLACK[1], c[1]); C[v * 3 + 2] = Math.max(BLACK[2], c[2]) }
      else {
        const band = Math.floor(plate / 100), pi = plate % 100, wide = WIDE[band], pa = (((pi + 0.5) * wide + 0.3) / n) * Math.PI * 2, pr = (DISH.r[band] + DISH.r[band + 1]) / 2, q = (s: number) => rnd(seed, plate, s)
        // each plate shrinks from its neighbours, tips its own way and, while it is dug, jumps a little
        const gapK = last ? 0 : (0.03 + 0.07 * crack) * rough * (0.5 + q(6)), tip = (q(1) - 0.5) * (0.02 + 0.10 * crack + 0.30 * heave), jump = shiver && !last ? rnd(seed + shiver, plate, 4) ** 4 * 0.06 * Math.min(1, dug / 6) * (1 - sink) : 0
        r += (pr - r) * gapK; a += Math.atan2(Math.sin(pa - a), Math.cos(pa - a)) * gapK * 0.9
        y += tip * ((r - pr) * 2.2 + Math.sin(a - pa)) * (last ? 0 : 1) + jump + 0.012 * crack
        const tone = (0.86 + 0.28 * q(2)) * (1 - black), c = last ? mul(EARTH, 1.05) : mul(k >= 3 && !last ? [mid[0] + (rim[0] * 1.5 - mid[0]) * (0.25 + 0.75 * sink), mid[1] + (rim[1] * 1.5 - mid[1]) * (0.25 + 0.75 * sink), mid[2] + (rim[2] * 1.5 - mid[2]) * (0.25 + 0.75 * sink)] : mid, tone * (1 + 0.3 * crack * (1 - sink)))
        C[v * 3] = Math.max(BLACK[0], c[0]); C[v * 3 + 1] = Math.max(BLACK[1], c[1]); C[v * 3 + 2] = Math.max(BLACK[2], c[2])
      }
      P[v * 3] = Math.sin(a) * r; P[v * 3 + 1] = y; P[v * 3 + 2] = Math.cos(a) * r
    })
    for (let v = 0; v < P.length; v += 9) {
      const ax = P[v + 3] - P[v], ay = P[v + 4] - P[v + 1], az = P[v + 5] - P[v + 2], bx = P[v + 6] - P[v], by = P[v + 7] - P[v + 1], bz = P[v + 8] - P[v + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1
      for (let c = 0; c < 9; c += 3) { N[v + c] = x / l; N[v + c + 1] = y / l; N[v + c + 2] = z / l }
    }
    for (const k of ['position', 'color', 'normal']) g.getAttribute(k).needsUpdate = true
  }
}

/** Smoke and fire that stand as high as they are, so that a machine never hides its own: one draw call, 96 puffs at most. */
const PUFFS = 96
class Smoke {
  readonly mesh: THREE.Mesh
  private p = new Float32Array(PUFFS * 9); private at = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4); private look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3); private i = 0
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 at; attribute vec3 look; varying vec2 vP; varying vec3 vL; void main() { vP = position.xy; vL = look; vec4 v = viewMatrix * vec4(at.xyz, 1.); v.xy += position.xy * at.w; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec2 vP; varying vec3 vL; float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
void main() { float n = n2(vP * 2. + vL.z) * .65 + n2(vP * 5. - vL.z) * .35, r = length(vP) + (n - .5) * .8, a = vL.y * (1. - smoothstep(.2, .95, r)); if (a < .01) discard; vec3 c = (vL.x < -1. ? vec3(1., .78, .56) * (-1. - vL.x) : vec3(1., .96, .92) * (vL.x < 0. ? -vL.x : .06)) * mix(.55, 1.35, n); if (vL.x > 0.) c = mix(c, mix(vec3(.75, .12, .01), vec3(1., .52, .12), n), smoothstep(0., .5, vL.x)); gl_FragColor = vec4(c, a);\n#include <colorspace_fragment>\n}`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false
  }
  /** `hot` 1: fire that turns to smoke; below 0: smoke of that grey (the floor is .03, the housing .35); below -1: brown dust, as light as what is over */
  add(x: number, y: number, z: number, size: number, alpha: number, life: number, up: number, hot = 0): void { this.p.set([x, y, z, size, alpha, 0, life, up, hot], (this.i++ % PUFFS) * 9) }
  update(dt: number): void {
    let n = 0; const p = this.p
    for (let o = 0; o < p.length; o += 9) {
      if (p[o + 6] <= 0) continue
      const u = (p[o + 5] += dt) / p[o + 6]; if (u >= 1) { p[o + 6] = 0; continue }
      const t = p[o + 5]; this.at.setXYZW(n, p[o] + t * 0.35, p[o + 1] + p[o + 7] * t, p[o + 2] - t * 0.1, p[o + 3] * (0.6 + 1.1 * u)); this.look.setXYZ(n++, p[o + 8] > 0 ? Math.max(0, p[o + 8] - t * 2.6) : p[o + 8], p[o + 4] * Math.min(1, t * 24) * (1 - u), (o * 1.7) % 37)
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.mesh.visible = n > 0; if (n) this.at.needsUpdate = this.look.needsUpdate = true
  }
  clear(): void { this.p.fill(0) }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent() }
}

type Kind = 'mouth' | 'core' | 'generator' | 'surge' | 'pillar'
class Thing {
  root = new THREE.Group(); still: THREE.Group | null = null; step: Step = 0; from: Step = 0; /** 0..1: how far it has come from there; the shape is made anew until it is 1 */ u = 1; worst: Step = 0; t = 0; since = 99; next = 0; open = 0; want = 0
  ribs: Ribs | null = null; heart: THREE.Object3D | null = null; fan: THREE.Object3D | null = null; block: THREE.Object3D | null = null; dish: Dish | null = null; dug = 0; spin = 0; skin: THREE.Object3D | null = null; lost = 0; fx = 0; fz = 0; cut = false; metal = false; health = 1
  constructor(readonly kind: Kind, readonly x: number, readonly z: number, readonly seed: number) { this.root.position.set(x, 0, z) }
}
const hash = (x: number, z: number) => 1 + ((Math.round(x * 2) * 31 + Math.round(z * 2) * 7) % 97)

export class NestWorks {
  readonly root = new THREE.Group()
  onEvent: (what: NestEvent, x: number, z: number, kind: Kind) => void = () => {}
  /** the generator's one blast: the game's own fire and smoke (siegeArtBlasts.ts) go here */
  onBlast: (x: number, z: number, r: number) => void = () => {}
  private all = new Map<string, Thing>(); private n = 0; private time = 0; private smoke = new Smoke()
  /** `mats`: the plain kit, not SiegeEarth's */
  constructor(private mats: KitMaterials, private ground: Cutter, private grit: SiegeGrit) { this.root.add(this.smoke.mesh); grit.hole = (x, z) => { for (const q of this.all.values()) if (q.cut && q.step < 3 && Math.hypot(x - q.x, z - q.z) < (q.kind === 'surge' ? 0.7 : MOUTH.hole) && (q.kind === 'mouth' || (q.kind === 'surge' && q.open > 0.7))) return true; return false } }
  private r(): number { return rnd(this.n++, 77) }
  private get(id: string, kind: Kind, x: number, z: number): Thing { let q = this.all.get(id); if (!q) { q = new Thing(kind, x, z, hash(x, z)); this.all.set(id, q); this.root.add(q.root); this.build(q, true) } return q }
  /** the shape of a thing at its step; only now and then, when the step changes */
  private build(q: Thing, first = false): void {
    if (q.still) { free(q.still); q.still = null }
    const M = this.mats, add = (k: Kit, cast: boolean, parent: THREE.Object3D = q.root) => { const g = kitMeshes(k, M); g.traverse((o) => { o.castShadow = cast }); parent.add(g); return g }
    if (q.kind === 'mouth') { const k = newKit(); mouth(k, 0, 0, q.seed, q.step, q.metal, q.from, q.u); q.still = add(seenOnly(k), false); this.cut(q, MOUTH.out - 0.06) }
    if (q.kind === 'core') {
      const c = core(q.seed, q.step, q.from, q.u), sinking = q.step === 3 && q.u < 1, falling = q.u > 0 && q.u < 1; q.still = add(seenOnly(c.still), false)
      if (q.ribs && !(falling && q.step < 3)) { free(q.ribs.mesh); q.ribs = null }
      if (q.heart && sinking) { const s = smooth(q.u, 0, 0.9); q.heart.position.y = -0.75 * s; q.heart.scale.set(1 + 0.25 * s, 1 - 0.5 * s, 1 + 0.25 * s) } else if (q.heart && !falling) { free(q.heart); q.heart = null }
      if (q.step < 3 && !q.ribs) { q.ribs = new Ribs(c.ribs, M.ground); q.ribs.pose(q.open); q.root.add(q.ribs.mesh); q.heart = add(seenOnly(c.heart), false); q.heart.visible = q.open > 0.02 }
    }
    if (q.kind === 'generator') {
      for (const o of [q.fan, q.block]) if (o) free(o)
      const g = generator(q.step, q.worst); q.still = add(seenOnly(g.still), true); q.block = add(g.block, true); q.block.position.set(...(BLOCK_AT as [number, number, number])); q.fan = add(g.fan, false); q.fan.position.set(FAN.x, FAN.y, FAN.z)
    }
    if (q.kind === 'surge' && first) { q.dish = new Dish(q.seed, M.ground); q.dish.pose(0, 0, 0); q.root.add(q.dish.mesh); this.cut(q, DISH_CUT) }
    if (q.kind === 'pillar') { // one piece as long as nothing falls; the slab that falls is its own
      const k = newKit(); pillar(k, 0, 0, q.seed); for (let i = q.lost; i < PILLAR_SKIN; i++) pillar(k, 0, 0, q.seed, i); q.still = add(seenOnly(k), true)
      if (q.skin) { free(q.skin); q.skin = null } if (!first) { const s = newKit(); pillar(s, 0, 0, q.seed, q.lost - 1); q.skin = add(s, true) }
    }
  }
  private cut(q: Thing, r: number): void { if (!q.cut) { q.cut = true; this.ground.pit(q.x, q.z, r) } }
  private change(q: Thing, step: Step): void { if (step === q.step) return; const down = step > q.step; q.from = down ? q.step : step; q.u = down && (q.kind === 'mouth' || q.kind === 'core') ? 0 : 1; q.step = step; q.worst = Math.max(q.worst, step) as Step; q.since = 0; q.next = 0; this.build(q); if (!down) this.onEvent('mended', q.x, q.z, q.kind) }

  // ---- what the game says, every frame for what the page may show
  /** `health` 0..1; at 0 it is shut. `metal`: it stands on a floor */
  mouth(id: string, x: number, z: number, health: number, metal = false): void {
    let q = this.all.get(id); if (!q) { q = new Thing('mouth', x, z, hash(x, z)); q.metal = metal; q.step = stepOf(health); this.all.set(id, q); this.root.add(q.root); this.build(q, true); return }
    const s = stepOf(health); if (s === q.step) return
    const was = q.step; this.change(q, s)
    if (s > was) { this.dust(x, z, s === 3 ? 0.95 : 0.6, s === 3 ? 9 : 5, s === 3 ? 0.35 : 0.2); this.ring(x, z, s === 3 ? 16 : 7, 0.8, 0.07, -1); this.onEvent(s === 3 ? 'slide' : 'crack', x, z, 'mouth') }
  }
  /** something climbs out of it in a second: dust comes up */
  stir(id: string): void { const q = this.all.get(id); if (!q) return; for (let i = 0; i < 4; i++) this.grit.puff(q.x + (this.r() - 0.5) * 0.7, q.z + (this.r() - 0.5) * 0.7, 0.45 + i * 0.12, 0.42, 1.1, 0.15 + i * 0.12); this.onEvent('trickle', q.x, q.z, q.kind) }
  /** `open`: all its mouths are shut */
  core(id: string, x: number, z: number, health: number, open: boolean): void {
    const q = this.get(id, 'core', x, z), s = stepOf(health); if (open && !q.want) this.onEvent('spread', x, z, 'core'); q.want = open ? 1 : 0
    if (s === q.step) return
    const down = s > q.step; this.change(q, s)
    if (!down) return
    if (s === 3) { this.ring(x, z, 34, 2.6, 0.11, 1); this.dust(x, z, 1.25, 16, 0.6); this.onEvent('burst', x, z, 'core') } else { this.ring(x, z, 12, 1.6, 0.08, 1); this.dust(x, z, 1, 7, 0.5); this.onEvent('crack', x, z, 'core') }
  }
  generator(id: string, x: number, z: number, health: number): void {
    const q = this.get(id, 'generator', x, z), s = stepOf(health); q.health = health; if (s === q.step) return
    const down = s > q.step; this.change(q, s)
    if (!down) return
    if (s === 3) { this.onBlast(x, z, 3); this.onEvent('blast', x, z, 'generator'); this.ring(x, z, 24, 3, 0.09, 1); for (let i = 0; i < 16; i++) this.smoke.add(x + (this.r() - 0.5) * 3.2, 0.7 + this.r() * 0.8, z + (this.r() - 0.5) * 2.2, 0.6 + 0.5 * this.r(), 0.95, 0.7 + this.r() * 1.3, 0.6 + this.r(), 1) } else { this.ring(x, z, 6, 1.5, 0.05, 1); this.onEvent('bitten', x, z, 'generator') }
  }
  /** `dug`: s of digging so far (0: it lies there), `open`: creatures come up */
  surge(id: string, x: number, z: number, dug: number, open: boolean): void {
    const q = this.get(id, 'surge', x, z), was = q.dug
    if (open && !q.want) this.onEvent('open', x, z, 'surge'); if (!open && q.want) { q.since = 0; this.onEvent('slide', x, z, 'surge'); this.grit.puff(x, z, 1.8, 0.5, 2, 0.1) }
    q.want = open ? 1 : 0; q.dug = open ? DIG_S : Math.min(DIG_S, Math.max(0, dug)); if (was < 5 && q.dug >= 5) this.onEvent('heave', x, z, 'surge')
  }
  pillar(id: string, x: number, z: number): void { this.get(id, 'pillar', x, z) }
  /** the Delver ran into it along (dx, dz): a slab of its face cracks off. It never breaks */
  rammed(id: string, dx: number, dz: number): void { const q = this.all.get(id); if (!q) return; q.since = 0; q.fx = dx; q.fz = dz; if (q.lost < PILLAR_SKIN) { q.lost++; this.build(q) } this.ring(q.x - dx, q.z - dz, 12, 1.8, 0.1, 1); this.grit.puff(q.x - dx, q.z - dz, 1.3, 0.5, 1.2, 0.5); this.onEvent('rammed', q.x, q.z, 'pillar') }
  gone(id: string): void { const q = this.all.get(id); if (!q) return; if (q.cut) this.ground.pit(q.x, q.z, 0); free(q.root); this.all.delete(id) }
  clear(): void { for (const id of [...this.all.keys()]) this.gone(id); this.smoke.clear() }
  get things(): number { return this.all.size }

  /** `n` clouds over `r` metres, `h` up: thickest at once, gone in under a second, and what follows is the thing itself */
  private dust(x: number, z: number, r: number, n: number, h: number): void { for (let i = 0; i < n; i++) { const a = i * 2.4, k = r * Math.sqrt((i + 0.4) / n); this.smoke.add(x + Math.sin(a) * k, h * (0.5 + this.r()), z + Math.cos(a) * k, 0.42 + 0.3 * this.r(), 0.85, 0.35 + 0.4 * this.r(), 0.35, -1.2) } }
  /** `n` stones out from (or, way -1, into) the middle */
  private ring(x: number, z: number, n: number, v: number, size: number, way: number): void { for (let i = 0; i < n; i++) { const a = this.r() * 6.283, r = way < 0 ? 0.9 : 0.5 + this.r() * 0.5, k = way * v * (0.5 + this.r()); this.grit.stone(x + Math.sin(a) * r, 0.3, z + Math.cos(a) * r, Math.sin(a) * k, 1 + this.r() * 1.8, Math.cos(a) * k, size * (0.6 + 0.8 * this.r()), 1.8) } }

  update(dt: number): void {
    this.time += dt; this.smoke.update(dt)
    for (const q of this.all.values()) {
      q.t += dt; q.since += dt; q.next -= dt
      if (q.u < 1) { q.u = Math.min(1, q.since / (q.step === 3 ? SHUT_S : FALL_S)); this.build(q) }
      if (q.kind === 'mouth' && q.step === 2 && q.next <= 0) { // stones keep trickling in where it fell
        q.next = 0.5 + this.r() * 1.1; const a = fallsAt(q.seed) + (this.r() - 0.5); this.grit.stone(q.x + Math.sin(a) * 0.95, 0.12, q.z + Math.cos(a) * 0.95, -Math.sin(a) * 0.9, 0.3, -Math.cos(a) * 0.9, 0.05 + 0.04 * this.r(), 1.6); if (this.r() < 0.4) this.onEvent('trickle', q.x, q.z, 'mouth')
      }
      if (q.kind === 'core' && q.ribs) {
        if (q.open !== q.want) { const was = q.open; q.open = q.want > q.open ? Math.min(1, q.open + dt / CORE_S) : Math.max(0, q.open - dt / CORE_S); q.ribs.pose(q.open); if (q.heart) q.heart.visible = q.open > 0.02; if (Math.floor(was * 6) !== Math.floor(q.open * 6)) this.ring(q.x, q.z, 3, 0.9, 0.06, 1) }
        if (q.heart?.visible) { // it works like a chest: a slow swell, a shorter fall, a rest
          const u = (q.t * HEART_HZ * (1 + 0.35 * q.step)) % 1, b = smooth(u, 0, 0.42) * (1 - smooth(u, 0.45, 0.8)); q.heart.scale.set(1 + 0.11 * b, 0.94 + 0.13 * b, 1 + 0.11 * b)
        }
      }
      if (q.kind === 'generator') this.run(q, dt)
      if (q.kind === 'surge' && q.dish) {
        const back = q.want ? 1 : q.dug > 0 ? 0 : Math.max(0, 1 - q.since / 1.6); q.open = q.want ? Math.min(1, Math.max(q.open, 0.85) + dt) : q.dug > 0 ? 0 : Math.min(q.open, back)
        q.dish.pose(q.want ? DIG_S : q.dug, q.open, this.time)
        if (q.dug > 0 && !q.want && q.next <= 0) { // pebbles jump, more and more
          const k = q.dug / DIG_S; q.next = 0.5 - 0.42 * k; for (let i = 0; i < 1 + 3 * k; i++) { const a = this.r() * 6.283, r = this.r() * 1.3; this.grit.stone(q.x + Math.sin(a) * r, 0.05 + 0.3 * smooth(q.dug, 5, 9), q.z + Math.cos(a) * r, (this.r() - 0.5) * 0.8, 0.9 + 1.5 * k * this.r(), (this.r() - 0.5) * 0.8, 0.035 + 0.05 * this.r(), 0.9) } if (q.dug > 4) this.grit.puff(q.x + (this.r() - 0.5) * 1.8, q.z + (this.r() - 0.5) * 1.8, 0.5 + 0.7 * k, 0.16 + 0.2 * k, 1, 0.1)
        }
      }
      if (q.skin) { // the slab tips over, slides down and is rubble
        const u = smooth(q.since, 0.05, 0.75), side = [[0, 1], [1, 0], [-1, 0], [0.5, 1]][q.lost - 1]; q.skin.rotation.set(u * 0.9 * side[1], 0, -u * 0.9 * side[0]); q.skin.position.set(side[0] * u * 0.5, -u * u * 2.3, side[1] * u * 0.5)
        if (u >= 1) { free(q.skin); q.skin = null; this.ring(q.x + side[0], q.z + side[1], 8, 0.9, 0.12, 1); this.grit.puff(q.x + side[0], q.z + side[1], 1, 0.5, 1.1, 0.1) }
      }
    }
  }
  /** the generator at work, limping, and dead */
  private run(q: Thing, dt: number): void {
    const t = q.t, s = q.step, f = q.fan!, b = q.block!
    const want = s === 0 ? 7 : s === 1 ? 5.2 * (0.62 + 0.38 * Math.sin(t * 2.3) * Math.sin(t * 5.1)) * (Math.sin(t * 1.7) > 0.93 ? 0.1 : 1) : s === 2 ? 0.9 * Math.max(0, Math.sin(t * 1.9)) + 0.15 : 0
    q.spin += (want - q.spin) * (1 - Math.exp(-dt / (s === 2 ? 0.5 : 0.18))); if (s < 3) { f.rotation.y -= q.spin * dt; f.position.set(FAN.x, FAN.y, FAN.z); f.rotation.x = f.rotation.z = 0 }
    const beat = s === 0 ? 0.004 : s === 1 ? 0.009 : 0, lean = s === 2 ? smooth(q.since, 0, 0.9) : s === 3 ? 1.35 : 0
    b.position.set(BLOCK_AT[0], BLOCK_AT[1] - 0.05 * lean + beat * Math.sin(t * 61), BLOCK_AT[2] + 0.04 * lean); b.rotation.set(0.075 * lean, 0.05 * lean, -0.075 * lean)
    if (s === 3) { // the fan leaves its cowl, lands in front of it and lies there
      const u = Math.min(1, q.since / 0.85), v = smooth(q.since, 0.85, 1.25); f.position.set(FAN.x + 0.42 * u, FAN.y + 3.4 * u * (1 - u) + (0.62 - FAN.y) * u * u + 0.05 * Math.sin(v * Math.PI), FAN.z + 1.95 * u); f.rotation.set(0.62 * u + Math.sin(u * 6.283) * 0.8, f.rotation.y + (1 - u) * dt * 9, -0.25 * u)
      if (q.next <= 0 && q.since < 14) { q.next = 0.16; this.smoke.add(q.x - 0.3 + (this.r() - 0.5) * 1.6, 1.0, q.z + (this.r() - 0.5) * 0.8, 0.5, 0.6 * (1 - q.since / 16), 2, 1.1, -0.085) }
    } else if (s && q.next <= 0) { q.next = s === 1 ? 0.16 : 0.09; this.smoke.add(q.x + (s === 1 ? -1.36 : 0.45) + (this.r() - 0.5) * 0.12, 1.15, q.z + (s === 1 ? 0.87 : 0.55), s === 1 ? 0.2 : 0.36, s === 1 ? 0.55 : 0.9, s === 1 ? 1.5 : 2, 1.3, s === 1 ? -0.075 : -0.022) }
  }
  dispose(): void { this.clear(); this.smoke.dispose(); this.root.removeFromParent() }
}

