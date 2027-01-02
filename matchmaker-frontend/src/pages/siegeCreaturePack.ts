// Every small creature on screen in at most three draw calls a kind (docs/art/nexin-siege.md "Bug Hunt", "Budget"): each is
// a CreatureMotion whose bones go into one texture, and a near, a far and a shadow batch draw them all from it, as the
// soldiers (siegeCrowd.ts). Size, brightness and a broken corner differ from one to the next. Only what is in view moves
// its bones. In: the game's own map metres and angles (x east, y south, a = atan2(vy, vx)). Nothing is allocated while it runs.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { TEXTURES } from './siegeKit'
import clipData from './siegeScuttlerClips.json'
import slingerData from './siegeSlingerClips.json'
import moundjawData from './siegeMoundjawClips.json'
import platebackData from './siegePlatebackClips.json'
import tenderData from './siegeTenderClips.json'
import delverData from './siegeDelverClips.json'
import { SCUTTLER_KIND, ScuttlerMotion } from './siegeScuttler'
import { SLINGER_KIND, SlingerMotion } from './siegeSlinger'
import { DIG_AHEAD, MOUNDJAW_KIND, MoundjawMotion } from './siegeMoundjaw'
import { PLATEBACK_KIND, PlatebackMotion } from './siegePlateback'
import { DELVER_KIND, DelverMotion } from './siegeDelver'
import { MEND_AT, STROKES, TENDER_KIND, TenderMotion, touches } from './siegeTender'
import type { SiegeMounds } from './siegeMounds'
import { makeRig, smooth, type CreatureClips, type CreatureDust, type CreatureKind, type CreatureMotion, type CreatureRig } from './siegeCreatureMotion'

export type CreatureArt = { rig: CreatureRig; make: (rig: CreatureRig, seed: number) => CreatureMotion; near: THREE.BufferGeometry; far: THREE.BufferGeometry; shadow: THREE.BufferGeometry; map: THREE.Texture; normal: THREE.Texture }
/** what the game knows of one this frame. `a`: where it faces; `up`: metres the ground under it is higher (a doorstep) */
export type CreatureView = { x: number; y: number; vx: number; vy: number; a: number; look?: boolean; gnaw?: boolean; /** it goes, or stays, under the earth */ under?: boolean; /** it mends the one that stands here (x, y): turn `a` toward it; `near`: MEND_AT of its kind */ mend?: { x: number; y: number; near?: number } | null; /** it runs for its life */ flee?: boolean; up?: number }

/** alive and on the ground at most; the ones nearest the middle that get the full model */
export const CREATURES = 48, CARCASSES = 10, NEAR_CREATURES = 12
/** s a body lies, and sinks into dust */
export const LIE_S = 4, SINK_S = 1
const facing = (a: number) => Math.PI / 2 - a

const loadKind = async (url: (u: string) => string, name: string, clips: unknown, kind: CreatureKind, make: CreatureArt['make']): Promise<CreatureArt> => {
  const tl = new THREE.TextureLoader(), tex = async (n: string, colour: boolean) => { const t = await tl.loadAsync(url(`${TEXTURES}${n}.webp`)); t.flipY = false; t.anisotropy = 4; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t }
  const [g, map, normal] = await Promise.all([new GLTFLoader().loadAsync(url(`/models/siege/${name}.glb`)), tex(name, true), tex(`${name}-n`, false)])
  return assembleCreature(g.scene, clips as CreatureClips, kind, make, map, normal)
}
export const loadScuttler = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'scuttler', clipData, SCUTTLER_KIND, (r, s) => new ScuttlerMotion(r, s))
export const loadSlinger = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'slinger', slingerData, SLINGER_KIND, (r, s) => new SlingerMotion(r, s))
export const loadMoundjaw = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'moundjaw', moundjawData, MOUNDJAW_KIND, (r, s) => new MoundjawMotion(r, s))
export const loadPlateback = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'plateback', platebackData, PLATEBACK_KIND, (r, s) => new PlatebackMotion(r, s))
export const loadDelver = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'delver', delverData, DELVER_KIND, (r, s) => new DelverMotion(r, s))
export const loadTender = (url: (u: string) => string = (u) => u): Promise<CreatureArt> => loadKind(url, 'tender', tenderData, TENDER_KIND, (r, s) => new TenderMotion(r, s))
/** the loaded file's three shapes, their bones in the clips' order */
export function assembleCreature(scene: THREE.Object3D, clips: CreatureClips, kind: CreatureKind, make: CreatureArt['make'], map: THREE.Texture, normal: THREE.Texture): CreatureArt {
  const shape = (n: string) => {
    const m = scene.getObjectByName(n) as THREE.SkinnedMesh, g = m.geometry, order = m.skeleton.bones.map((b) => clips.rig.bones.indexOf(b.name)), at = g.getAttribute('skinIndex')
    if (order.includes(-1)) throw new Error(`${n}: a bone the clips don't know`)
    const idx = new Float32Array(at.count * 4)
    for (let i = 0; i < at.count; i++) for (let k = 0; k < 4; k++) idx[i * 4 + k] = order[at.getComponent(i, k)]
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4)); return g
  }
  return { rig: makeRig(clips, kind), make, near: shape('near'), far: shape('far'), shadow: shape('shadow'), map, normal }
}

// a body goes by coming apart into grains, so it needs no sorting and no see-through pass
const GRAIN = 'if (vBeast.y > 0. && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) < vBeast.y) discard;'
function materials(art: CreatureArt, bones: THREE.DataTexture): { paint: THREE.Material; depth: THREE.Material } {
  const skin = (s: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, normals: boolean) => {
    s.uniforms.uBones = { value: bones }
    // aBeast: row in the texture, which corner is broken, brightness, how far gone
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform highp sampler2D uBones; attribute vec4 skinIndex; attribute vec4 skinWeight; attribute vec4 aBeast; attribute vec2 uv1; varying vec2 vBeast; varying float vWet;
mat4 boneAt(float b) { int i = int(b) * 3, r = int(aBeast.x); vec4 x = texelFetch(uBones, ivec2(i, r), 0), y = texelFetch(uBones, ivec2(i + 1, r), 0), z = texelFetch(uBones, ivec2(i + 2, r), 0);
  return mat4(x.x, y.x, z.x, 0., x.y, y.y, z.y, 0., x.z, y.z, z.z, 0., x.w, y.w, z.w, 1.); }`)
    s.vertexShader = s.vertexShader.replace(normals ? '#include <beginnormal_vertex>' : '#include <begin_vertex>', `mat4 skinM = boneAt(skinIndex.x) * skinWeight.x + boneAt(skinIndex.y) * skinWeight.y; vBeast = aBeast.zw; vWet = step(7.5, uv1.x);
${normals ? '#include <beginnormal_vertex>\n objectNormal = mat3(skinM) * objectNormal;' : '#include <begin_vertex>'}`)
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 if (abs(uv1.x - aBeast.y) < .5) transformed -= vec3(normalize(transformed.xz + vec2(1e-4)) * uv1.y, uv1.y * .25).xzy;
 transformed = (skinM * vec4(transformed, 1.)).xyz;`)
  }
  const paint = new THREE.MeshStandardMaterial({ map: art.map, normalMap: art.normal, normalScale: new THREE.Vector2(1, -1), vertexColors: true, roughness: 0.82, metalness: 0 })
  paint.onBeforeCompile = (s) => {
    skin(s, true)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBeast; varying float vWet;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .45, vWet);').replace('#include <map_fragment>', `${GRAIN}\n#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), (1. - clamp((vBeast.x - .6) / .35, 0., 1.)) * .7) * vBeast.x;`)
  }
  paint.customProgramCacheKey = () => 'siege-creature'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (s) => { skin(s, false); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBeast;').replace('#include <clipping_planes_fragment>', `${GRAIN}\n#include <clipping_planes_fragment>`) }
  depth.customProgramCacheKey = () => 'siege-creature-depth'
  return { paint, depth }
}

class Beast {
  on = false; id = ''; seen = false; dead = false; far = false; lying = false; age = 0; x = 0; z = 0; vx = 0; vz = 0; face = 0; up = 0; rank = 0; size = 1; light = 1; chip = 0
  readonly o = { look: false, gnaw: false, under: false, mend: false, flee: false }; climbing = false; mx = 0; mz = 0; near = 0
  constructor(readonly m: CreatureMotion, readonly slot: number) {}
}
type Batch = { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; at: THREE.InstancedBufferAttribute; n: number }
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296 }

export class CreaturePack {
  readonly root = new THREE.Group()
  /** feet come down: where the creature is, how fast it goes, how many at once. Once a landing, not once a leg */
  onStep: ((x: number, y: number, speed: number, feet: number, id: string) => void) | null = null
  /** stones and dust: it shakes itself on the rim, its body hits the ground, its body is gone; `mend`: a comb strokes the one at (x, y) */
  onDust: ((what: CreatureDust, x: number, y: number, a: number) => void) | null = null
  /** the earth that one going under or coming up moves; the scene gives it, and keeps it up to date */
  mounds: SiegeMounds | null = null
  /** for the checks, and how many get the full model */
  posed = 0; near = 0; nearMost = NEAR_CREATURES
  private all: Beast[] = []; private byId = new Map<string, Beast>(); private ranked: Beast[] = []
  private bones: THREE.DataTexture; private data: Float32Array; private wide: number
  private batch: Batch[] = []
  private cx = 0; private cz = 0; private hw = 1e9; private hh = 1e9

  constructor(readonly art: CreatureArt) {
    const rows = CREATURES + CARCASSES; this.wide = art.rig.n * 3
    this.data = new Float32Array(this.wide * rows * 4); this.bones = new THREE.DataTexture(this.data, this.wide, rows, THREE.RGBAFormat, THREE.FloatType); this.bones.needsUpdate = true
    const { paint, depth } = materials(art, this.bones)
    for (const [k, g] of [art.near, art.far, art.shadow].entries()) {
      const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index
      for (const n of ['position', 'normal', 'uv', 'uv1', 'color', 'skinIndex', 'skinWeight']) if (g.getAttribute(n)) geo.setAttribute(n, g.getAttribute(n))
      const at = new THREE.InstancedBufferAttribute(new Float32Array(rows * 4), 4); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aBeast', at); geo.instanceCount = 0
      const mesh = new THREE.Mesh(geo, paint), b: Batch = { mesh, geo, at, n: 0 }; mesh.frustumCulled = false; mesh.customDepthMaterial = depth
      // the shadow has its own shape: that batch is drawn by the sun only, the other two by the camera only
      mesh.castShadow = k === 2; mesh.receiveShadow = k < 2
      if (k === 2) { mesh.onBeforeRender = () => { geo.instanceCount = 0 }; mesh.onBeforeShadow = () => { geo.instanceCount = b.n }; mesh.onAfterShadow = () => { geo.instanceCount = 0 } }
      this.root.add(mesh); this.batch.push(b)
    }
  }

  private take(id: string): Beast | null {
    let b = this.all.find((q) => !q.on)
    if (!b) { if (this.all.length >= CREATURES + CARCASSES) return null; b = new Beast(this.art.make(this.art.rig, (this.all.length * 0.618034) % 1), this.all.length); this.all.push(b) }
    const h = hash(id)
    b.on = true; b.id = id; b.seen = b.dead = b.lying = b.climbing = false; b.age = 0; b.up = 0; b.size = 0.95 + 0.1 * h; b.light = 0.96 + 0.08 * ((h * 97) % 1); b.chip = Math.floor(h * 4096) % 4; this.byId.set(id, b); return b
  }
  /** everything alive the page may show, every frame; a new name stands where it is */
  set(id: string, v: CreatureView): void {
    const b = this.byId.get(id) ?? this.take(id)
    if (!b) return
    b.x = v.x; b.z = v.y; b.vx = v.vx; b.vz = v.vy; b.face = facing(v.a); b.o.look = !!v.look; b.o.gnaw = !!v.gnaw; b.o.under = !!v.under; b.o.flee = !!v.flee; b.o.mend = !!v.mend; if (v.mend) { b.mx = v.mend.x; b.mz = v.mend.y; b.near = v.mend.near ?? MEND_AT.slinger } b.up = v.up ?? 0
  }
  /** it comes up out of a hole now, and will stand at (x, y) facing `a`, `art.rig.clips.hole` metres from the hole's middle */
  climb(id: string, x: number, y: number, a: number): void { const b = this.byId.get(id) ?? this.take(id); if (!b) return; b.x = x; b.z = y; b.vx = b.vz = 0; b.face = facing(a); b.seen = true; b.climbing = true; b.m.climb(x / b.size, y / b.size, b.face) }
  /** the warning starts, then the strike */
  strike(id: string): void { this.byId.get(id)?.m.strike() }
  /** its charge met a wall, now */
  wall(id: string): void { this.byId.get(id)?.m.wall() }
  hit(id: string, dx: number, dy: number): void { this.byId.get(id)?.m.hit(dx, dy) }
  /** does a shot that flew along (dx, dy) land on its plate (SiegePlateHits)? */
  plated(id: string, dx: number, dy: number): boolean { return this.byId.get(id)?.m.plated(dx, dy) ?? false }
  gone(id: string): void { const b = this.byId.get(id); if (b) { this.byId.delete(id); b.on = false } }
  /** It falls away from the shot. The body is its own from now on. */
  die(id: string, dx: number, dy: number): void {
    const b = this.byId.get(id)
    if (!b) return
    this.byId.delete(id); b.id = ''; b.dead = true; b.age = 0
    if (!b.seen) { b.m.reset(b.x / b.size, b.z / b.size, b.face); b.seen = true }
    if (b.m.below) this.mounds?.burst(id, b.x, b.z, b.m.yaw)
    b.m.die(dx, dy); this.mounds?.leave(id)
    let old: Beast | null = null, n = 0
    for (const q of this.all) if (q.on && q.dead) { n++; if (!old || q.age > old.age) old = q }
    if (n > CARCASSES && old) old.on = false
  }
  clear(): void { for (const b of this.all) b.on = false; this.byId.clear() }
  state(id: string): string | null { return this.byId.get(id)?.m.state ?? null }
  motion(id: string): CreatureMotion | null { return this.byId.get(id)?.m ?? null }
  /** makes `n` of them behind the loading screen */
  warm(n: number): void { for (let i = this.all.length; i < Math.min(n, CREATURES + CARCASSES); i++) this.all.push(new Beast(this.art.make(this.art.rig, (i * 0.618034) % 1), i)) }
  /** what the camera sees: its middle, and half its width and depth on the ground */
  view(x: number, y: number, halfW: number, halfH: number): void { this.cx = x; this.cz = y; const more = 1.5 * (this.art.rig.kind.big ?? 1); this.hw = halfW + more; this.hh = halfH + more }

  update(dt: number): void {
    const r = this.ranked; r.length = 0
    for (const b of this.all) {
      if (!b.on) continue
      if (b.dead && (b.age += dt) > LIE_S + SINK_S) { b.on = false; continue }
      if (Math.abs(b.x - this.cx) > this.hw || Math.abs(b.z - this.cz) > this.hh) { if (!b.dead) b.seen = b.climbing = false; continue }
      b.rank = (b.x - this.cx) ** 2 + (b.z - this.cz) ** 2 - (b.far ? 0 : 3) + (b.dead ? 400 : 0); r.push(b)
    }
    r.sort(byRank)
    for (const q of this.batch) q.n = 0
    this.posed = 0; this.near = Math.min(r.length, this.nearMost)
    for (let i = 0; i < r.length; i++) {
      const b = r[i], m = b.m, k = 1 / b.size
      b.far = i >= this.nearMost
      const sinking = b.dead ? smooth(b.age, LIE_S, LIE_S + SINK_S) : 0
      if (!b.lying || sinking > 0) {
        if (!b.seen) { m.reset(b.x * k, b.z * k, b.face); b.seen = true; if (b.o.under && m instanceof MoundjawMotion) m.sunk() }
        const t = m.t, was = m.state
        if (!b.lying) m.update(Math.min(dt, 0.05), b.x * k, b.z * k, b.dead ? 0 : b.vx * k, b.dead ? 0 : b.vz * k, b.face, b.o)
        m.write(this.data, b.slot * this.wide * 4, b.size, b.up - m.kind.sink * sinking); this.posed++
        if (b.dead) { if (m.still) b.lying = true; if (t < m.kind.drop && m.t >= m.kind.drop) this.onDust?.('drop', b.x, b.z, 0); if (b.age >= LIE_S && b.age - dt < LIE_S) this.onDust?.('sink', b.x, b.z, 0) }
        else this.told(b, t, was)
      }
      if (m.below && !b.dead) continue
      const gone = smooth(b.age, LIE_S + 0.25, LIE_S + SINK_S) * (b.dead ? 1 : 0), light = b.light * (b.dead ? 1 - 0.42 * smooth(b.age, ...(this.art.rig.kind.dull ?? [0.1, 1])) : 1)
      this.put(this.batch[b.far ? 1 : 0], b, light, gone); if (sinking < 0.3) this.put(this.batch[2], b, light, gone)
    }
    this.bones.needsUpdate = this.posed > 0
    for (const [k, q] of this.batch.entries()) { q.geo.instanceCount = k === 2 ? 0 : q.n; q.mesh.visible = q.n > 0; if (q.n) q.at.needsUpdate = true }
  }
  /** what the dust and the sounds want to know */
  private told(b: Beast, t: number, was: string): void {
    const m = b.m
    if (m.state !== was) this.earth(b, was)
    if (m.state === 'lie_open' && t < 0.27 && m.t >= 0.27) this.onDust?.('drop', b.x, b.z, m.yaw)
    if (m.state === 'lie_open' && t < 3.72 && m.t >= 3.72) this.onDust?.('shake', b.x, b.z, m.yaw)
    if (m.state === 'reload' && was === 'reload') for (const at of [0.17, 0.31, 0.5]) if (t < at && m.t >= at) this.onDust?.('rake', b.x, b.z, m.yaw)
    if (m.kind.dust && m.state === was) for (const [s, at, what] of m.kind.dust) if (s === was && t < at && m.t >= at) this.onDust?.(what, b.x, b.z, m.yaw)
    if (m.state === 'mend' && was === 'mend' && touches(b.mx - b.x, b.mz - b.z, m.yaw, b.near)) for (const at of STROKES) if (t % 1.2 < at && (m.t % 1.2 >= at || m.t % 1.2 < t % 1.2)) this.onDust?.('mend', b.mx, b.mz, m.yaw)
    if (b.climbing) { if (t < 0.16 && m.t >= 0.16) this.onDust?.('rim', b.x, b.z, m.yaw); if (t < 0.82 && m.t >= 0.82) { this.onDust?.('shake', b.x, b.z, m.yaw); b.climbing = false } }
    if (m.state === 'brake' && was === 'run') this.onDust?.('brake', b.x, b.z, m.yaw)
    if (m.landed && m.state !== 'climb_out') { let n = 0; for (let l = m.landed; l; l &= l - 1) n++; this.onStep?.(b.x, b.z, m.speed * b.size, n, b.id) }
  }
  /** the ground moves with it: it digs itself in, bulges up, breaks through */
  private earth(b: Beast, was: string): void {
    const q = this.mounds, s = b.m.state, yaw = b.m.yaw
    if (!q) return
    if (s === 'dig_in') q.dig(b.id, b.x + Math.sin(yaw) * DIG_AHEAD * b.size, b.z + Math.cos(yaw) * DIG_AHEAD * b.size, yaw)
    else if (s === 'bulge') q.bulge(b.id, b.x, b.z, yaw)
    else if (s === 'burst_snap' || s === 'surface') q.burst(b.id, b.x, b.z, yaw)
    else if (was === 'lie_open' || was === 'surface' || s === 'under') q.leave(b.id)
  }
  private put(q: Batch, b: Beast, light: number, gone: number): void { const a = q.at.array as Float32Array, o = q.n++ * 4; a[o] = b.slot; a[o + 1] = b.chip || -9; a[o + 2] = light; a[o + 3] = gone }
  dispose(): void { this.bones.dispose(); for (const q of this.batch) { q.geo.dispose(); (q.mesh.material as THREE.Material).dispose(); q.mesh.customDepthMaterial?.dispose() } this.root.removeFromParent() }
}
const byRank = (a: Beast, b: Beast) => a.rank - b.rank
