// Nexin Siege: what an engineer builds (docs/art/nexin-siege.md "Bases and things you build"): the gun turret, the
// rocket turret, the sensor and the barricade, from rigid parts (ours, /models/siege/built.glb) that this moves. How far it is built,
// how damaged it is and where it points are all it is told; the same numbers always give the same picture. Everything
// on screen is one draw call (and one for the shadows), from pools made at the start.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SIEGE_TEAM } from './siegeSoldier'
import { smooth, wrap } from './siegeSoldierMotion'

export type BuiltKind = 'gun' | 'rocket' | 'barricade' | 'sensor'
export const BUILT_KINDS: readonly BuiltKind[] = ['gun', 'rocket', 'barricade', 'sensor']
/** x east, y south, metres; a: where it faces (a turret: where it points now), as a soldier's. done: 0 to 1, health: 0 to 1 */
export interface BuiltView { kind: BuiltKind; x: number; y: number; a: number; enemy: boolean; done?: number; health?: number }
/** below these parts of its health it shows dents, and then a plate missing and thin smoke */
export const DENTED = 0.66, BROKEN = 0.33
/** s: a wreck lies dark, then goes */
export const WRECK_S = 6, GO_S = 0.6
/** m over the floor: the middle of the gun's barrel, and of the rocket rack */
export const GUN_Y = 1.07, RACK_Y = 0.98
/** rad: as far as a blast rocks a turret back on its foot, and a barricade; s until it stands still again */
export const ROCK = Math.PI / 30, SHUDDER = Math.PI / 60, ROCK_S = 0.4
/** things and parts on screen at most */
export const BUILTS = 48, PARTS = 560
/** s: a tube is loaded again */
const LOAD_S = 1.6
/** radians a second: the sensor's dish, whole and broken; how high its middle is */
const SWEEP = 0.9, LIMP = 0.25, DISH_Y = 1.36
export const PART_NAMES = ['plate', 'flap', 'bundle', 'leg', 'column', 'head', 'barrel', 'ammo', 'shield', 'shield-dent', 'shield-broken', 'stump', 'rack', 'tubes', 'tubes-dent', 'tubes-broken', 'nose', 'rail', 'strut', 'panel', 'panel-dent', 'mast', 'dish', 'dish-dent', 'dish-broken'] as const
export type PartName = (typeof PART_NAMES)[number]
export type BuiltArt = { parts: Record<PartName, THREE.BufferGeometry>; base: THREE.MeshStandardMaterial }

/** Which outline it has: 0 folded case or plates, 1 legs, stump, mast or struts, 2 bare gun, empty rack or a dish that stands still, 3 finished but for its paint, 4 ready. A barricade has no 2. */
export function stageOf(kind: BuiltKind, done: number): 0 | 1 | 2 | 3 | 4 {
  if (done >= 1) return 4
  if (kind === 'barricade') return done < 0.33 ? 0 : done < 0.66 ? 1 : 3
  return done < 0.25 ? 0 : done < 0.5 ? 1 : done < 0.78 ? 2 : 3
}
/** how it looks by its health: 0 clean, 1 dented, 2 broken */
export const damageOf = (health: number): 0 | 1 | 2 => (health < BROKEN ? 2 : health < DENTED ? 1 : 0)

export function assembleBuilt(scene: THREE.Object3D): BuiltArt {
  const parts = {} as BuiltArt['parts']; let base: THREE.MeshStandardMaterial | null = null
  for (const n of PART_NAMES) {
    const m = scene.getObjectByName(n) as THREE.Mesh | undefined
    if (!m) throw new Error(`built.glb has no ${n}`)
    const g = new THREE.BufferGeometry(); g.index = m.geometry.index
    for (const k of ['position', 'normal', 'uv', 'uv1']) g.setAttribute(k, m.geometry.getAttribute(k))
    parts[n] = g; base ??= m.material as THREE.MeshStandardMaterial
  }
  return { parts, base: base! }
}
let cache: Promise<BuiltArt> | null = null
export function loadBuilt(): Promise<BuiltArt> { return (cache ??= new GLTFLoader().loadAsync('/models/siege/built.glb').then((g) => assembleBuilt(g.scene)).catch((e) => { cache = null; throw e })) }

/** Steel with team paint where the model says so (uv1: 1 where painted, 0 where the enemy's dark bars go). The copy's colour: x whose
 *  paint (0 none yet, 1 own, 2 enemy), y how scorched, z how dull (0 to 1), and two more for every twentieth it has gone. */
export function paint(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = base.clone(); m.metalness = 0.4; m.roughness = 1; m.side = THREE.FrontSide
  m.onBeforeCompile = (s) => {
    s.uniforms.uOwn = { value: new THREE.Color(SIEGE_TEAM.own) }; s.uniforms.uFoe = { value: new THREE.Color(SIEGE_TEAM.enemy) }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying vec2 vPaint; varying vec3 vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vPaint = uv1; vPart = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uOwn; uniform vec3 uFoe; varying vec2 vPaint; varying vec3 vPart;
float bh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float bn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
 return mix(mix(mix(bh(i), bh(i + e.yxx), f.x), mix(bh(i + e.xyx), bh(i + e.yyx), f.x), f.y), mix(mix(bh(i + e.xxy), bh(i + e.yxy), f.x), mix(bh(i + e.xyy), bh(i + e.yyy), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `
  float team = floor(vColor.x + .5), gone = floor(vColor.z * .5) / 20., dull = vColor.z - floor(vColor.z * .5) * 2.;
  if (gone > 0. && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) < gone) discard;
#include <map_fragment>
  float wearL = dot(diffuseColor.rgb, vec3(.3, .6, .1)), foe = step(1.5, team), on = step(.5, team) * step(.5, vPaint.x), bar = step(vPaint.y, .5) * foe;
  vec3 pc = mix(uOwn, uFoe, foe) * clamp(.4 + wearL * 2., .4, 1.1);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(pc, vec3(.012, .011, .012), bar), on);
  // on paint only small spots that never join up, and none on the enemy's bars: a burnt plate still tells whose it is
  float burn = bn(vPart * 5.5 + 3.) * .65 + bn(vPart * 17.) * .35;
  burn = smoothstep(.72 - vColor.y * .2, .84 - vColor.y * .2, burn) * step(.01, vColor.y);
  float spot = smoothstep(.74, .8, bn(vPart * 13. + 9.)) * step(.01, vColor.y); burn = mix(burn, spot * (1. - bar), on);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .015, .013), burn * .85);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))) * .14 + vec3(.006, .005, .004), dull);`)
      .replace('#include <color_fragment>', '')
  }
  m.customProgramCacheKey = () => 'siege-built'
  return m
}

class Thing {
  on = false; id = ''; kind: BuiltKind = 'gun'; x = 0; z = 0; yaw = 0; aim = 0; stand = 0; enemy = false; done = 1; health = 1
  fresh = true; seen = false; fireT = 9; tube = 0; readonly load = [9, 9, 9, 9]; dead = -1; smoke = 0; seed = 0; turn = 0; rockT = 9; rx = 0; rz = 0
}
type Fx = { puff(x: number, y: number, z: number, size: number, grey?: number, alpha?: number, life?: number): void }
const HALF = Math.PI / 2, TUBES = [[-0.15, 0.5], [0.15, 0.5], [-0.15, 0.22], [0.15, 0.22]] as const
const LEG = 0.83, HUB = 0.67

export class SiegeBuilts {
  readonly root: THREE.BatchedMesh
  /** for the checks: parts drawn in the last frame */
  drawn = 0
  /** plates come off it, at a height, on the side (dx, dz) */
  onPlate: (x: number, y: number, z: number, dx: number, dz: number) => void = () => {}
  /** things in view */
  count = 0
  private shape = {} as Record<PartName, number>; private copy: { shape: number; on: boolean }[] = []
  private things: Thing[] = []; private byId = new Map<string, Thing>()
  private cx = 0; private cz = 0; private hw = 1e9; private hh = 1e9; private seed = 7
  private m0 = new THREE.Matrix4(); private m1 = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private c = new THREE.Color()
  private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private s = new THREE.Vector3()
  private at = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }

  constructor(art: BuiltArt, private fx: Fx) {
    const g = PART_NAMES.map((n) => art.parts[n]), sum = (f: (g: THREE.BufferGeometry) => number) => g.reduce((n, k) => n + f(k), 0)
    this.root = new THREE.BatchedMesh(PARTS, sum((k) => k.getAttribute('position').count), sum((k) => k.index!.count), paint(art.base))
    this.root.perObjectFrustumCulled = this.root.sortObjects = false; this.root.frustumCulled = false; this.root.castShadow = this.root.receiveShadow = true
    PART_NAMES.forEach((n, i) => { this.shape[n] = this.root.addGeometry(g[i]) })
    for (let i = 0; i < PARTS; i++) { this.root.addInstance(this.shape.plate); this.root.setColorAt(i, this.c.setRGB(0, 0, 0)); this.root.setVisibleAt(i, false); this.copy.push({ shape: this.shape.plate, on: false }) }
    for (let i = 0; i < BUILTS; i++) this.things.push(new Thing())
  }

  /** one thing, every frame or whenever it changes: it stays as it was last told of */
  set(id: string, o: BuiltView): void {
    let t = this.byId.get(id)
    if (!t) { const f = this.things.find((k) => !k.on); if (!f) return; t = f; t.on = t.fresh = true; t.id = id; t.dead = -1; t.fireT = 9; t.load.fill(9); t.tube = 0; t.smoke = 0; t.rockT = 9; t.seed = this.r(); t.turn = t.seed * 6.28; this.byId.set(id, t) }
    t.kind = o.kind; t.x = o.x; t.z = o.y; t.aim = HALF - o.a; t.enemy = o.enemy; t.done = o.done ?? 1; const was = damageOf(t.health); t.health = o.health ?? 1; if (!t.fresh && t.seen && t.done >= 1 && damageOf(t.health) > was) { const a = t.rockT < ROCK_S ? Math.atan2(t.rx, t.rz) : t.seed * 6.28; this.onPlate(t.x, t.kind === 'barricade' ? 0.6 : 1, t.z, Math.sin(a), Math.cos(a)) }
    if (t.fresh) { t.yaw = t.stand = t.aim; t.fresh = false }
  }
  /** A blast at (x, z) hurts within `r` metres: what stands there rocks away from it on its foot, the nearer the harder, and
   *  settles. `open`: how far the blast gets toward it before a wall. */
  shake(x: number, z: number, r: number, open?: (dx: number, dz: number, max: number) => number): void {
    for (const t of this.things) {
      if (!t.on || t.dead >= 0) continue
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz); if (d > r + 0.5 || (open && d > 0.6 && open(dx / d, dz / d, d) < d - 0.6)) continue
      const k = (1 - 0.55 * Math.min(1, d / r)) * (t.kind === 'barricade' ? SHUDDER : ROCK); t.rockT = 0; t.rx = (dx / (d || 1)) * k; t.rz = (dz / (d || 1)) * k
    }
  }
  /** out of sight, or taken away */
  gone(id: string): void { const t = this.byId.get(id); if (t) { t.on = false; this.byId.delete(id) } }
  clear(): void { for (const t of this.things) t.on = false; this.byId.clear() }
  has(id: string): boolean { return this.byId.has(id) }
  /** it fires: the barrel jumps back, or a rocket leaves its tube. Where from and which way, or null when it isn't in view */
  fired(id: string): { x: number; y: number; z: number; dx: number; dz: number; rocket: boolean } | null {
    const t = this.byId.get(id); if (!t || t.kind === 'barricade' || t.kind === 'sensor') return null
    t.fireT = 0; const o = this.at as typeof this.at & { rocket: boolean }; let side = 0, y = GUN_Y, out = 1.1
    if (t.kind === 'rocket') { const k = t.tube++ % 4; t.load[k] = 0; side = TUBES[k][0]; y = 0.62 + TUBES[k][1]; out = 0.6 }
    const dx = Math.sin(t.aim), dz = Math.cos(t.aim); t.yaw = t.aim // it has turned before it fires
    o.x = t.x + dx * out + dz * side; o.y = y; o.z = t.z + dz * out - dx * side; o.dx = dx; o.dz = dz; o.rocket = t.kind === 'rocket'
    return t.seen ? o : null
  }
  /** it is destroyed or falls apart: a dark wreck for WRECK_S. The same name may be built again. Where it stood */
  wreck(id: string): { x: number; z: number } | null { const t = this.byId.get(id); if (!t) return null; this.byId.delete(id); t.dead = 0; return t }
  view(x: number, z: number, hw: number, hh: number): void { this.cx = x; this.cz = z; this.hw = hw + 2; this.hh = hh + 2 }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }

  update(dt: number): void {
    let n = this.n = this.count = 0
    for (const t of this.things) {
      if (!t.on) continue
      if (t.dead >= 0 && (t.dead += dt) > WRECK_S + GO_S) { t.on = false; continue }
      t.fireT += dt; t.rockT += dt; for (let i = 0; i < 4; i++) t.load[i] += dt
      t.seen = Math.abs(t.x - this.cx) < this.hw && Math.abs(t.z - this.cz) < this.hh
      if (!t.seen) { t.yaw = t.aim; continue }
      if (t.dead < 0) t.yaw += wrap(t.aim - t.yaw) * (1 - Math.exp(-dt * 11))
      this.count++; this.smoke(t, dt)
      this.look(t)
      if (t.kind === 'sensor' && t.dead < 0 && t.done >= 1) t.turn += dt * (t.health < BROKEN ? LIMP * (1 + Math.sin(t.turn * 9)) : SWEEP)
      if (t.kind === 'barricade') this.barricade(t); else this.turret(t)
    }
    for (n = this.n; n < PARTS; n++) { const c = this.copy[n]; if (!c.on) break; c.on = false; this.root.setVisibleAt(n, false) }
    this.drawn = this.n; this.root.visible = this.n > 0
  }
  private n = 0
  /** paint comes on a part once it is in its place for good: two of the floor flaps first (a sensor's from the start: it is small), each plate of a barricade, a turret's roof last */
  private ready = true; private bare = new THREE.Color()
  /** thin smoke from a badly damaged one, and from a wreck while it is hot */
  private smoke(t: Thing, dt: number): void {
    if (!(t.dead >= 0 ? t.dead < 3.5 : t.done >= 1 && t.health < BROKEN)) return
    t.smoke -= dt; if (t.smoke > 0) return
    t.smoke = 0.14 + this.r() * 0.08
    const low = t.dead >= 0 || t.kind === 'barricade'
    this.fx.puff(t.x + (this.r() - 0.5) * 0.3, (low ? 0.5 : 1.1) + this.r() * 0.2, t.z - 0.1, 0.17 + this.r() * 0.1, 0.16, 0.34, 0.8)
  }
  private look(t: Thing): void {
    const dead = t.dead >= 0, d = damageOf(t.health), going = Math.min(19, Math.floor((Math.max(0, t.dead - WRECK_S) / GO_S) * 20))
    this.ready = t.done >= 1 || dead
    this.c.setRGB(t.enemy ? 2 : 1, dead ? 1 : d === 2 ? 0.85 : d ? 0.5 : 0, (dead ? 0.97 : 0) + going * 2); this.bare.copy(this.c).r = 0
  }
  /** part `n` at (x, y, z) in `to`, turned about its up, then its left, then its front axis; `m` keeps the place for what sits on it */
  private put(n: PartName | null, to: THREE.Matrix4, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, tall = 1, wide = 1, m = this.m2, painted = this.ready): THREE.Matrix4 {
    m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(wide, tall, wide)).premultiply(to)
    if (!n || this.n >= PARTS) return m
    const i = this.n++, c = this.copy[i], k = this.shape[n]
    if (c.shape !== k) { c.shape = k; this.root.setGeometryIdAt(i, k) }
    if (!c.on) { c.on = true; this.root.setVisibleAt(i, true) }
    this.root.setMatrixAt(i, m); this.root.setColorAt(i, painted ? this.c : this.bare)
    return m
  }

  /** where it stands, rocked back by a blast: once over and back a little less; a barricade shudders faster */
  private foot(t: Thing, yaw: number, b: THREE.Matrix4): void {
    let rx = 0, rz = 0
    if (t.rockT < ROCK_S) { const u = t.rockT / ROCK_S, k = Math.exp(-3 * u) * (1 - u) * Math.sin(u * (t.kind === 'barricade' ? 26 : 11)) * 1.75, c = Math.cos(yaw), s = Math.sin(yaw); rx = (t.rx * s + t.rz * c) * k; rz = -(t.rx * c - t.rz * s) * k }
    this.put(null, this.m1.identity(), t.x, 0, t.z, yaw, rx, rz, 1, 1, b)
  }
  private turret(t: Thing): void {
    const b = this.m0, d = t.done, dead = t.dead >= 0, f = dead ? smooth(t.dead, 0, 0.4) : 0, hop = dead ? Math.sin(f * Math.PI) * 0.35 : 0, gun = t.kind === 'gun', k = t.seed < 0.5 ? 1 : -1
    this.foot(t, t.stand, b)
    this.put('plate', b, 0, 0, 0)
    const open = smooth(d, 0.04, 0.22)
    for (let i = 0; i < 4; i++) { const u = Math.min(1, Math.max(0, open * 1.6 - i * 0.2)), s = Math.sin(i * HALF), c = Math.cos(i * HALF); this.put('flap', b, s * 0.26, 0, c * 0.26, i * HALF, -(1 - u) * HALF * 0.97 - f * 0.5 * (i === 1 ? 1 : 0), 0, 1, 1, this.m2, (u >= 1 || t.kind === 'sensor') && i % 2 > 0) }
    const packed = 1 - smooth(d, 0.25, 0.36)
    if (packed > 0.02 && !dead) this.put('bundle', b, 0, 0, 0, 0, 0, 0, packed)
    const up = smooth(d, 0.25, 0.46); if (up <= 0) return
    if (t.kind === 'sensor') { this.sensor(t, b, up, f, hop, k); return }
    const top = this.m1, head = smooth(d, 0.5, 0.6), last = smooth(d, 0.78, 0.9), droop = d < 1 && !dead ? 0.2 : 0
    const part: 0 | 1 | 2 = dead ? 2 : d < 1 ? 0 : damageOf(t.health)
    if (gun) {
      const hub = (0.12 + (HUB - 0.12) * up) * (1 - f * 0.5), out = Math.acos(Math.min(1, hub / LEG))
      for (let i = 0; i < 3; i++) this.put('leg', b, Math.sin((i * 2 + 1) * (Math.PI / 3)) * 0.07, hub + (dead && i === 0 ? 0.06 : 0), Math.cos((i * 2 + 1) * (Math.PI / 3)) * 0.07, (i * 2 + 1) * (Math.PI / 3) + f * 0.25 * k, -out)
      this.put('column', b, 0, 0, 0, 0, f * 0.3, f * 0.35 * k, hub / HUB)
      if (head <= 0) return
      // the head falls off its column and lies on its side by the legs
      if (dead) this.put('head', b, 0.34 * k * f, 0.9 - 0.72 * f + hop, 0.22 * f, t.yaw - t.stand + f * 0.7 * k, f * 0.18, f * 1.35 * k, 1, 1, top)
      else this.put('head', b, 0, 0.9 + (1 - head) * 0.35, 0, t.yaw - t.stand, droop, 0, 1, 1, top)
      const slide = smooth(d, 0.58, 0.68), kick = t.fireT < 0.3 ? Math.exp(-t.fireT * 26) * 0.1 : 0
      if (slide > 0) this.put('barrel', top, 0, 0, -0.45 * (1 - slide) - kick, 0, f * 0.14)
      if (smooth(d, 0.78, 0.84) > 0) this.put('ammo', top, 0, (1 - smooth(d, 0.78, 0.84)) * 0.3, 0)
      if (last <= 0) return
      if (dead) this.put('shield-broken', b, -0.45 * k * f, 0.9 - 0.68 * f + hop * 1.5, 0.25 * f, t.yaw - t.stand + f * 1.1, f * 1.15, -f * 0.3 * k)
      else this.put(part === 2 ? 'shield-broken' : part ? 'shield-dent' : 'shield', top, 0, (1 - last) * 0.3, 0)
      return
    }
    this.put('stump', b, 0, 0, 0, 0, f * 0.12, f * 0.2 * k, 0.15 + 0.85 * up)
    if (head <= 0) return
    if (dead) this.put('rack', b, 0.42 * k * f, 0.62 - 0.27 * f + hop, 0.1 * f, t.yaw - t.stand, f * 0.25, f * -1.2 * k, 1, 1, top)
    else this.put('rack', b, 0, 0.62 + (1 - head) * 0.35, 0, t.yaw - t.stand, droop, 0, 1, 1, top)
    if (last <= 0) return
    const kick = t.fireT < 0.4 ? Math.exp(-t.fireT * 14) * 0.07 : 0
    this.put(part === 2 ? 'tubes-broken' : part ? 'tubes-dent' : 'tubes', top, 0, (1 - last) * 0.35, -kick)
    if (d < 0.94 || dead) return
    for (let i = 0; i < 4; i++) { if (part === 2 && i === 1) continue; const u = smooth(t.load[i], LOAD_S * 0.6, LOAD_S); if (u > 0) this.put('nose', top, TUBES[i][0], TUBES[i][1], -0.1 + 0.34 * u) }
  }

  /** a thin mast and the dish on it: that it turns is all there is to see of its work. Where a turret points means nothing here */
  private sensor(t: Thing, b: THREE.Matrix4, up: number, f: number, hop: number, k: number): void {
    const d = t.done, dead = t.dead >= 0, on = smooth(d, 0.55, 0.68), part: 0 | 1 | 2 = dead ? 2 : d < 1 ? 0 : damageOf(t.health)
    this.put('mast', b, 0, 0.1 * f, 0, 0, f * 0.5, f * 1.3 * k, 0.12 + 0.88 * up) // wrecked: it lies across its case
    if (on <= 0) return
    if (dead) this.put('dish-broken', b, -0.95 * k * f, DISH_Y * (1 - f) + 0.2 * f + hop, 0.55 * f, t.turn, f * 0.5, f * 0.35 * k)
    else this.put(part === 2 ? 'dish-broken' : part ? 'dish-dent' : 'dish', b, 0, DISH_Y - (1 - on) * 0.5, 0, d < 1 ? 0.3 : t.turn, part === 2 ? 0.22 : d < 1 ? 1.1 * (1 - smooth(d, 0.78, 0.9)) : 0, // up the mast hanging down, then tipped upright
      part === 2 ? 0.25 * k : 0)
  }
  private barricade(t: Thing): void {
    const b = this.m0, d = t.done, dead = t.dead >= 0, f = dead ? smooth(t.dead, 0, 0.45) : 0, k = t.seed < 0.5 ? 1 : -1
    this.foot(t, t.aim, b)
    this.put('rail', b, 0, 0, 0)
    const up = smooth(d, 0.34, 0.5), part = dead ? 2 : d < 1 ? 0 : damageOf(t.health), lost = t.seed < 0.5 ? 0 : 2
    if (up > 0) for (const s of [-1, 1]) if (!(dead && s === k && f > 0.5)) this.put('strut', b, s * 0.5, 0.06, -0.06, 0, -f * 0.5, f * 0.4 * s, 0.1 + 0.9 * up)
    for (let i = 0; i < 3; i++) {
      // from a stack on the floor behind the rail each plate slides to its place and swings up, one after another
      const u = smooth(d, 0.66 + i * 0.07, 0.84 + i * 0.07), out = Math.min(1, u * 2), swing = smooth(u, 0.35, 1), side = (i - 1) * 0.655
      if (part === 2 && i === lost && !dead) continue
      const low = 0.06 + (1 - out) * i * 0.075
      if (dead) this.put(i === lost ? 'panel-dent' : 'panel', b, side * (1 + f * 0.12), 0.08, (i === 1 ? 0.14 : -0.05) * f, f * 0.22 * (i - 1) * k, i === 1 ? -0.1 + f * 1.5 : -0.1 - f * (1.2 + 0.2 * i), 0)
      else this.put(part && (i !== 1 || part === 2) ? 'panel-dent' : 'panel', b, side * out, low + swing * (0.08 - low), 0, 0, -HALF * 0.97 + swing * (HALF * 0.97 - 0.1), 0, 1, 1, this.m2, this.ready || u >= 1)
    }
  }
  dispose(): void { (this.root.material as THREE.Material).dispose(); this.root.dispose(); this.root.removeFromParent() }
}
