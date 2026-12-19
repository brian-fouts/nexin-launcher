// Of Fire and Fang's big creatures (art brief 8.1, 8.3, 8.4): bear, boar and wolf from procedural-animals (MIT) at the
// game LOD (at most 3k triangles: baked by scripts/fang-beasts-bake.mjs to public/models/fang/fang-<kind>.animal, which
// also holds their builds), their plain coats, the enchanted look and the drained carcass grade. Shared by the Menagerie (fang-bear, fang-boar, fang-wolf) and the game
// (arcade-frontend/src/art/fangBeasts.ts is a copy: edit here, then copy; scripts/tests/test_shared_art.sh checks).
// The looks are one shader patch on the coat (value, saturation, a cool shift) and the painted eyes (tint, pupil,
// roughness), driven by uniforms: no emissive, no glow, nothing drawn around the body.
import * as THREE from 'three'
import { createAnimal, type Animal } from 'procedural-animals'
import { BODY } from './fangBodies'
import { installAttack, installDie, installDrop, patchMouth } from './fangBeastClips'

export type BeastKind = 'bear' | 'boar' | 'wolf'
export type BeastLook = 'plain' | 'enchanted' | 'drained'

/** One grade: coat value and saturation multipliers, a cool shift (0..1 toward COOL), the eye tint (sRGB), how dark
 *  the painted pupil is (1 = the library's black pupil) and the eyes' roughness. */
export type Grade = { value: number; sat: number; cool: number; eye: string; pupil: number; eyeRough: number }

/** The cool shift's colour gain (a grey a touch bluer: toward #2f2d2c on the bear). */
export const COOL = [0.88, 0.95, 1.1] as const

/** Each creature's species (its motion and actions in procedural-animals), its bake and its plain coat grade (brief
 *  8.1 coat colours). The boar is the library's own wild boar (same package and licence: wedge snout with its disc,
 *  shoulder hump, dark mane along the spine, tusks made longer in the bake so they read from the game camera). */
export const BEASTS: Readonly<Record<BeastKind, { species: string; plain: Grade }>> = {
  // ~1.1 m at the hump, dark brown #3b2a1e..#4a3626 (the library's chocolate Eurasian coat, darkened), no sun bleach
  bear: { species: 'bear', plain: { value: 0.78, sat: 0.8, cool: 0, eye: '#1e140e', pupil: 1, eyeRough: 0.2 } },
  // ~0.9 m at the shoulder, ~1.5 m long, coarse grey-brown #3d3530 (the dark morph, darkened), ivory tusks
  boar: { species: 'boar', plain: { value: 1.0, sat: 0.85, cool: 0, eye: '#1e140e', pupil: 1, eyeRough: 0.2 } },
  // 0.8 m at the shoulder, grey #6a665f with the darker saddle and paler belly and legs (the grey morph, less tawny)
  wolf: { species: 'wolf', plain: { value: 0.8, sat: 0.55, cool: 0.18, eye: '#2a1c0e', pupil: 1, eyeRough: 0.2 } },
}

/** The bake's address. */
export const beastUrl = (kind: BeastKind) => `/models/fang/fang-${kind}.animal`

/** The enchanted look on top of the plain one (brief 8.3 with the look ruling of 2026-12-18): the coat goes cold ash
 *  grey (saturation 0, no brown left, a slight cool shift) and its mean luma moves at least 20% from the plain coat at
 *  the game camera: the near-black bear and boar lighter, toward ash #4a4a4d; the grey wolf darker and colder
 *  (ENCH_VALUE). Dull dark red eyes #5a1a14 that catch light (roughness 0.15), no emissive. The drained carcass (8.4,
 *  one rule for every species): value -15%, saturation -50%, eyes dulled (matte, grey-brown). Enchanted then drained
 *  keeps the enchanted coat (the carcass keeps it). */
export const LOOKS: Readonly<Record<Exclude<BeastLook, 'plain'>, Grade>> = {
  enchanted: { value: 1, sat: 0, cool: 1, eye: '#5a1a14', pupil: 0.35, eyeRough: 0.15 },
  drained: { value: 0.85, sat: 0.5, cool: 0, eye: '#3a3430', pupil: 0.5, eyeRough: 0.75 },
}
/** The enchanted coat's value against the plain one, per creature (measured at the game camera by day: see the
 *  ruling above). */
export const ENCH_VALUE: Readonly<Record<BeastKind, number>> = { bear: 1.7, boar: 1.5, wolf: 0.7 }

/** Seconds from plain to enchanted on a successful ritual (8.3). */
export const ENCHANT_S = 0.6
/** Seconds the die clip takes to settle into the carcass pose (the library's slump and roll, then the legs go slack). */
export const DIE_S = 2.2
/** The carcass's neck stain across (m): at most 0.5 m (8.4); the bear's is the largest. */
export const STAIN_SIZE: Readonly<Record<BeastKind, number>> = { bear: 0.22, boar: 0.18, wolf: 0.16 }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const C1 = new THREE.Color(), C2 = new THREE.Color()

/** The grade shown for a creature: plain, then the enchanted look blended in by `enchant` (0..1), then the drained grade
 *  by `drain` (0..1). Pure (tests). */
export function gradeOf(kind: BeastKind, enchant: number, drain: number): Grade {
  const p = BEASTS[kind].plain, e = LOOKS.enchanted, d = LOOKS.drained
  const value = p.value * lerp(1, e.value * ENCH_VALUE[kind], enchant) * lerp(1, d.value, drain)
  const sat = p.sat * lerp(1, e.sat, enchant) * lerp(1, d.sat, drain)
  const cool = Math.min(1, p.cool + e.cool * enchant)
  C1.set(p.eye).lerp(C2.set(e.eye), enchant).lerp(C2.set(d.eye), drain)
  return { value, sat, cool, eye: '#' + C1.getHexString(), pupil: lerp(lerp(p.pupil, e.pupil, enchant), d.pupil, drain),
    eyeRough: lerp(lerp(p.eyeRough, e.eyeRough, enchant), d.eyeRough, drain) }
}

// The coat shader patch (procedural-animals coatMaterial.js, the shell-less base the fang tier draws): anchors in the
// library's fragment shader; patchCoat throws if one is gone, so a library update fails loudly in the tests.
const FUR_GLSL = `
varying vec3 vFangP; // bind-pose position and hair direction (comb): the fur pattern sticks to the body
varying vec3 vFangC;
varying float vFangF; // fur amount (0 on nose, hooves, claws, tusks, eyes)
uniform vec4 uFangFur; // strand strength, clump strength, strands across per m, clumps across per m
float fangHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fangNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fangHash(i), fangHash(i + vec3(1, 0, 0)), f.x), mix(fangHash(i + vec3(0, 1, 0)), fangHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fangHash(i + vec3(0, 0, 1)), fangHash(i + vec3(1, 0, 1)), f.x), mix(fangHash(i + vec3(0, 1, 1)), fangHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Strands and clumps (locks): 3D noise on the bind-pose body smeared along the hair direction (taps along the comb), so
// the streaks follow the hair with no seams across faces; darker roots between them. Each fades out where it gets
// finer than a pixel (no shimmer at the game camera), so far away only the clumps' mottling stays.
float fangFur() {
  vec3 c = normalize(vFangC + vec3(0.0, -0.05, -0.05));
  vec3 a = vFangP * uFangFur.z, b = vFangP * uFangFur.w;
  float fa = 1.0 - smoothstep(0.25, 0.7, length(fwidth(a))), fb = 1.0 - smoothstep(0.25, 0.7, length(fwidth(b)));
  float st = 0.0, cl = 0.0;
  for (int k = 0; k < 6; k++) { float t = float(k) - 2.5; st += fangNoise(a + c * (t * 1.4)); }
  for (int k = 0; k < 5; k++) { float t = float(k) - 2.0; cl += fangNoise(b + c * (t * 0.8) + 7.3); }
  st = smoothstep(0.25, 0.75, st / 6.0); cl = smoothstep(0.3, 0.7, cl / 5.0);
  float f = mix(1.0, 0.55 + 0.8 * st, uFangFur.x * fa) * mix(1.0, 0.6 + 0.75 * cl, uFangFur.y * fb);
  return mix(1.0, f, vFangF);
}`
const PATCHES: [string, string][] = [
  ['uniform vec3 uBaseTone;', 'uniform vec3 uBaseTone;\nuniform vec3 uFangGrade; // value, saturation, cool shift\nuniform vec3 uFangCool;\nuniform vec2 uFangEye; // pupil, roughness\nuniform float uFangSheen;' + FUR_GLSL],
  ['alb *= uBaseTone;', 'alb *= uBaseTone;\n      alb *= fangFur();\n      { float fl = dot(alb, vec3(0.2126, 0.7152, 0.0722)); alb = mix(vec3(fl), alb, uFangGrade.y) * uFangGrade.x;\n        alb *= mix(vec3(1.0), uFangCool, uFangGrade.z); }'],
  ['eyeAlb = mix(uEyeTint[i], vec3(0.004), smoothstep(0.55, 0.3, de));', 'eyeAlb = mix(uEyeTint[i], vec3(0.004), smoothstep(0.55, 0.3, de) * uFangEye.x);'],
  ['if (painted > 0.5) { alb = eyeAlb; gRough = 0.1;', 'if (painted > 0.5) { alb = eyeAlb; gRough = uFangEye.y;'],
  // dry fur (8.1: roughness 0.85-0.9, no sheen): the hair highlight lobes scaled down
  ['vec3 spec = (vec3(0.035) * s1 + gAlb * 0.4 * s2)', 'vec3 spec = uFangSheen * (vec3(0.035) * s1 + gAlb * 0.4 * s2)'],
]
/** The vertex side of the fur pattern: the bind-pose position, normal, hair direction and fur amount, per vertex. */
const VERTEX_PATCH: [string, string] = ['void main() {', 'varying vec3 vFangP;\nvarying vec3 vFangC;\nvarying float vFangF;\nvoid main() {\n  vFangP = position; vFangC = aComb; vFangF = aCoat.w;']
/** Fur detail on the coat (8.1 "real fur", look round 2): strands and clumps in the albedo along the hair. x, y: how
 *  strong (0..1); z, w: strand and clump cells per metre (bear coarse and shaggy, boar bristly, wolf finer). */
export const FUR: Readonly<Record<BeastKind, readonly [number, number, number, number]>> = {
  bear: [0.8, 0.8, 160, 30],
  boar: [0.9, 0.65, 220, 45],
  wolf: [0.55, 0.45, 260, 50],
}
/** How much of the library's hair highlight the coats keep (dry fur, no sheen). */
export const SHEEN = 0.3

/** The library's coat fragment shader with the fang grade uniforms and the fur pattern. */
export function patchCoat(src: string): string {
  return patch(src, PATCHES)
}
/** The library's coat vertex shader with the fur pattern's inputs. */
export function patchCoatVertex(src: string): string {
  return patch(src, [VERTEX_PATCH])
}
function patch(src: string, list: [string, string][]): string {
  let out = src
  for (const [a, b] of list) {
    if (!out.includes(a)) throw new Error(`fangBeasts: the coat shader no longer has "${a}"`)
    out = out.replace(a, b)
  }
  return out
}

type Uniforms = Record<string, { value: unknown }>

/** The carcass's neck stain (8.4 and the look round 2 ruling): a flat decal on the ground, dried blood #3e0a0c, roughness
 *  0.6, no thickness, an irregular outline with a soft (alpha-feathered) edge; `size` across (m). Seeded per creature. */
export function stainDecal(size: number, seed = 1): THREE.Mesh {
  let a = seed * 9301 + 49297
  const rnd = () => { a = (a * 9301 + 49297) % 233280; return a / 233280 }
  const n = 24, pos: number[] = [0, 0, 0], col: number[] = [1, 1, 1, 1], idx: number[] = []
  const lobes = Array.from({ length: 3 }, () => [rnd() * Math.PI * 2, 0.12 + rnd() * 0.12])
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    let r = 0.5 * (0.78 + rnd() * 0.12)
    for (const [ph, amp] of lobes) r *= 1 + amp * Math.cos(t * 2 - ph) * 0.5 + amp * 0.3 * Math.cos(t * 3 + ph)
    r = Math.min(0.5, r)
    pos.push(Math.cos(t) * r * 0.88, 0, Math.sin(t) * r * 0.88); col.push(1, 1, 1, 1) // solid core
    pos.push(Math.cos(t) * r, 0, Math.sin(t) * r); col.push(1, 1, 1, 0) // feathered edge
  }
  for (let i = 0; i < n; i++) {
    const c = 1 + i * 2, o = c + 1, c2 = 1 + ((i + 1) % n) * 2, o2 = c2 + 1
    idx.push(0, c2, c, c, c2, o2, c, o2, o)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(idx)
  g.scale(size, 1, size)
  const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: BODY.stain, roughness: 0.6, metalness: 0, specularIntensity: 0, envMapIntensity: 0,
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  m.name = 'fang-neck-stain'
  m.renderOrder = 1
  return m
}

type Motion = { jaw: { x: number; v: number }; solveHead: (...a: unknown[]) => unknown }
/** A carcass's mouth is closed (8.4 ruling: no open red mouth): once the creature is dead its jaw spring is held shut
 *  before the library poses the head, every frame. Throws if the library's motion no longer has a jaw (tests). */
export function closeJawWhenDead(animal: Animal) {
  const mo = (animal as unknown as { motion: Motion }).motion
  if (!mo?.jaw || typeof mo.solveHead !== 'function') throw new Error('fangBeasts: the library motion no longer has a jaw')
  const solve = mo.solveHead.bind(mo)
  mo.solveHead = (...a: unknown[]) => {
    if (animal.state.posture === 'dead') { mo.jaw.x = 0; mo.jaw.v = 0 }
    return solve(...a)
  }
}

/** One fetch of each kind's bake per page (cto RV4 / A3): every creature of a kind reuses the promise (each creature
 *  builds from its own copy of the bytes, made once at creation, so the shared buffer can never be detached). A failed
 *  fetch is forgotten, so a later creature tries again. */
const bakes = new Map<BeastKind, Promise<ArrayBuffer>>()
export function bakeOf(kind: BeastKind, get: typeof fetch = (...a) => fetch(...a)): Promise<ArrayBuffer> {
  let p = bakes.get(kind)
  if (!p) {
    p = get(beastUrl(kind)).then((r) => { if (!r.ok) throw new Error(`${beastUrl(kind)}: ${r.status}`); return r.arrayBuffer() })
    p.catch(() => { if (bakes.get(kind) === p) bakes.delete(kind) })
    bakes.set(kind, p)
  }
  return p
}
/** Tests: forget the memoized bakes. */
export function resetBakes() { bakes.clear() }

/** A built creature with its look: `set` picks the look, `update(dt)` eases it (0.6 s into enchanted, at once to the
 *  carcass grade), `carcass()` adds the neck stain under its head on the ground. */
export class Beast {
  enchant = 0
  drain = 0
  private target = { enchant: 0, drain: 0 }
  private stain: THREE.Mesh | null = null
  private constructor(readonly kind: BeastKind, readonly animal: Animal, private u: Uniforms) { this.apply() }

  /** Loads the bake (or takes its bytes: tests) and builds the creature at `position`. */
  static async create(kind: BeastKind, opts: { position?: THREE.Vector3; heading?: number; ground?: (x: number, z: number) => number; baked?: ArrayBuffer } = {}): Promise<Beast> {
    const { baked, ...rest } = opts
    const bytes = baked ?? (await bakeOf(kind)).slice(0)
    const animal = await createAnimal(BEASTS[kind].species, { baked: bytes, worker: false, ...rest })
    const base = animal.object.getObjectByName('base') as THREE.Mesh
    const m = base.material as THREE.ShaderMaterial
    m.fragmentShader = patchMouth(patchCoat(m.fragmentShader), kind === 'wolf') // the wolf's lying muzzle marks lifted (step 11 task 7)
    m.vertexShader = patchCoatVertex(m.vertexShader)
    Object.assign(m.uniforms, { uFangGrade: { value: new THREE.Vector3(1, 1, 0) }, uFangCool: { value: new THREE.Vector3(...COOL) }, uFangEye: { value: new THREE.Vector2(1, 0.1) }, uFangSheen: { value: SHEEN }, uFangFur: { value: new THREE.Vector4(...FUR[kind]) }, uFangMouth: { value: 0 }, uFangHead: { value: new THREE.Vector4() }, uFangMouthC: { value: new THREE.Vector3() }, uFangMarks: { value: 0 } })
    m.needsUpdate = true
    closeJawWhenDead(animal)
    // 8.2 clips on the creature's own rig: the die ends lying on its side, legs slack, mouth shut (the carcass); the
    // attack is a 1.0 s in-place loop, one per game strike
    installDie(animal, kind, rest.ground, m.uniforms.uFangMouth, { head: m.uniforms.uFangHead, colour: m.uniforms.uFangMouthC, marks: m.uniforms.uFangMarks })
    installAttack(animal, kind)
    // AS5 transitions: `getup` (installDie, from lying), `drop` (from the rear, species that rear)
    installDrop(animal)
    const b = new Beast(kind, animal, m.uniforms as Uniforms)
    if (rest.ground) b.ground = rest.ground
    return b
  }

  get look(): BeastLook { return this.target.drain > 0 ? 'drained' : this.target.enchant > 0 ? 'enchanted' : 'plain' }

  /** Enchanted (eased in over ENCHANT_S) or plain; `drained` keeps the enchant it has (a carcass keeps its look). */
  set(look: BeastLook, now = false) {
    if (look === 'drained') this.target.drain = 1
    else { this.target.drain = 0; this.target.enchant = look === 'enchanted' ? 1 : 0 }
    if (now || look !== 'enchanted') { this.enchant = this.target.enchant; this.drain = this.target.drain }
    if (look !== 'drained') this.removeStain()
    this.apply()
  }

  update(dt: number) {
    if (this.enchant === this.target.enchant) return
    const step = dt / ENCHANT_S
    this.enchant = this.enchant < this.target.enchant ? Math.min(this.target.enchant, this.enchant + step) : Math.max(this.target.enchant, this.enchant - step)
    this.apply()
  }

  /** The carcass's small dark stain (fangBodies' dried-blood blob, matte): flat on the ground under the neck, added to
   *  `parent` (the animal's own parent space). Call once the die clip has ended. */
  carcass(parent: THREE.Object3D) {
    this.removeStain()
    const head = this.animal.attachments.head, back = this.animal.attachments.back
    const h = head.getWorldPosition(new THREE.Vector3()), k = back.getWorldPosition(new THREE.Vector3())
    const at = parent.worldToLocal(h.lerp(k, 0.4))
    const s = stainDecal(STAIN_SIZE[this.kind], { bear: 3, boar: 5, wolf: 7 }[this.kind])
    s.position.set(at.x, this.ground(at.x, at.z) + 0.003, at.z)
    s.rotation.y = Math.atan2(k.x - h.x, k.z - h.z)
    s.receiveShadow = true
    parent.add(s)
    this.stain = s
  }

  ground: (x: number, z: number) => number = () => 0

  /** Plays the die clip (8.2); `now`: jump to its end (a creature first seen as a body: the carcass pose at once). */
  die(now = false) {
    void this.animal.play('death')
    if (now) for (let i = 0; i < DIE_S * 30; i++) this.animal.update(1 / 30)
  }

  private removeStain() {
    if (!this.stain) return
    this.stain.removeFromParent()
    this.stain.geometry.dispose()
    ;(this.stain.material as THREE.Material).dispose()
    this.stain = null
  }

  private apply() {
    const g = gradeOf(this.kind, this.enchant, this.drain)
    ;(this.u.uFangGrade.value as THREE.Vector3).set(g.value, g.sat, g.cool)
    ;(this.u.uFangEye.value as THREE.Vector2).set(g.pupil, g.eyeRough)
    const tint = C1.set(g.eye) // sRGB -> the working (linear) space
    for (const c of this.u.uEyeTint.value as THREE.Color[]) c.copy(tint)
  }

  dispose() { this.removeStain(); this.animal.dispose() }
}
