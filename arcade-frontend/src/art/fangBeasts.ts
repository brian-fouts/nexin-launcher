// Of Fire and Fang's big creatures (art brief 8.1, 8.3, 8.4): bear, boar and wolf from procedural-animals (MIT) at the
// game LOD (at most 3k triangles: baked by scripts/fang-beasts-bake.mjs to public/models/fang/fang-<kind>.animal, which
// also holds their builds), their plain coats, the enchanted look and the drained carcass grade. Shared by the Menagerie (fang-bear, fang-boar, fang-wolf) and the game
// (arcade-frontend/src/art/fangBeasts.ts is a copy: edit here, then copy; scripts/tests/test_shared_art.sh checks).
// The looks are one shader patch on the coat (value, saturation, a cool shift) and the painted eyes (tint, pupil,
// roughness), driven by uniforms: no emissive, no glow, nothing drawn around the body.
import * as THREE from 'three'
import { createAnimal, type Animal } from 'procedural-animals'
import { BODY, neckStain } from './fangBodies'

export type BeastKind = 'bear' | 'boar' | 'wolf'
export type BeastLook = 'plain' | 'enchanted' | 'drained'

/** One grade: coat value and saturation multipliers, a cool shift (0..1 toward COOL), the eye tint (sRGB), how dark
 *  the painted pupil is (1 = the library's black pupil) and the eyes' roughness. */
export type Grade = { value: number; sat: number; cool: number; eye: string; pupil: number; eyeRough: number }

/** The cool shift's colour gain (a grey a touch bluer: toward #2f2d2c on the bear). */
export const COOL = [0.93, 0.97, 1.06] as const

/** Each creature's species (its motion and actions in procedural-animals), its bake and its plain coat grade (brief
 *  8.1 coat colours). The boar is the library's own wild boar (same package and licence: wedge snout with its disc,
 *  shoulder hump, dark mane along the spine, tusks made longer in the bake so they read from the game camera). */
export const BEASTS: Readonly<Record<BeastKind, { species: string; plain: Grade }>> = {
  // ~1.1 m at the hump, dark brown #3b2a1e..#4a3626 (the library's chocolate Eurasian coat, darkened), no sun bleach
  bear: { species: 'bear', plain: { value: 0.78, sat: 0.8, cool: 0, eye: '#1e140e', pupil: 1, eyeRough: 0.2 } },
  // ~0.9 m at the shoulder, ~1.5 m long, coarse grey-brown #3d3530 (the dark morph, darkened), ivory tusks
  boar: { species: 'boar', plain: { value: 1.0, sat: 0.85, cool: 0, eye: '#1e140e', pupil: 1, eyeRough: 0.2 } },
  // 0.8 m at the shoulder, grey #6a665f with the darker saddle and paler belly and legs (the grey morph, less tawny)
  wolf: { species: 'wolf', plain: { value: 0.8, sat: 0.55, cool: 0.3, eye: '#2a1c0e', pupil: 1, eyeRough: 0.2 } },
}

/** The bake's address. */
export const beastUrl = (kind: BeastKind) => `/models/fang/fang-${kind}.animal`

/** The enchanted look on top of the plain one (brief 8.3): value -25%, saturation -40%, a slight cool shift; dull dark
 *  red eyes #5a1a14 that catch light (roughness 0.15), no emissive. The drained carcass (8.4): value -15%, saturation
 *  -50%, eyes dulled (matte, grey-brown). Enchanted then drained keeps the enchanted coat (the carcass keeps it). */
export const LOOKS: Readonly<Record<Exclude<BeastLook, 'plain'>, Grade>> = {
  enchanted: { value: 0.75, sat: 0.6, cool: 0.6, eye: '#5a1a14', pupil: 0.35, eyeRough: 0.15 },
  drained: { value: 0.85, sat: 0.5, cool: 0, eye: '#3a3430', pupil: 0.5, eyeRough: 0.75 },
}

/** Seconds from plain to enchanted on a successful ritual (8.3). */
export const ENCHANT_S = 0.6
/** The carcass's neck stain across (m): at most 0.5 m (8.4); the bear's is the largest. */
export const STAIN_SIZE: Readonly<Record<BeastKind, number>> = { bear: 0.36, boar: 0.3, wolf: 0.26 }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const C1 = new THREE.Color(), C2 = new THREE.Color()

/** The grade shown for a creature: plain, then the enchanted look blended in by `enchant` (0..1), then the drained grade
 *  by `drain` (0..1). Pure (tests). */
export function gradeOf(kind: BeastKind, enchant: number, drain: number): Grade {
  const p = BEASTS[kind].plain, e = LOOKS.enchanted, d = LOOKS.drained
  const value = p.value * lerp(1, e.value, enchant) * lerp(1, d.value, drain)
  const sat = p.sat * lerp(1, e.sat, enchant) * lerp(1, d.sat, drain)
  const cool = Math.min(1, p.cool + e.cool * enchant)
  C1.set(p.eye).lerp(C2.set(e.eye), enchant).lerp(C2.set(d.eye), drain)
  return { value, sat, cool, eye: '#' + C1.getHexString(), pupil: lerp(lerp(p.pupil, e.pupil, enchant), d.pupil, drain),
    eyeRough: lerp(lerp(p.eyeRough, e.eyeRough, enchant), d.eyeRough, drain) }
}

// The coat shader patch (procedural-animals coatMaterial.js, the shell-less base the fang tier draws): anchors in the
// library's fragment shader; patchCoat throws if one is gone, so a library update fails loudly in the tests.
const PATCHES: [string, string][] = [
  ['uniform vec3 uBaseTone;', 'uniform vec3 uBaseTone;\nuniform vec3 uFangGrade; // value, saturation, cool shift\nuniform vec3 uFangCool;\nuniform vec2 uFangEye; // pupil, roughness\nuniform float uFangSheen;'],
  ['alb *= uBaseTone;', 'alb *= uBaseTone;\n      { float fl = dot(alb, vec3(0.2126, 0.7152, 0.0722)); alb = mix(vec3(fl), alb, uFangGrade.y) * uFangGrade.x;\n        alb *= mix(vec3(1.0), uFangCool, uFangGrade.z); }'],
  ['eyeAlb = mix(uEyeTint[i], vec3(0.004), smoothstep(0.55, 0.3, de));', 'eyeAlb = mix(uEyeTint[i], vec3(0.004), smoothstep(0.55, 0.3, de) * uFangEye.x);'],
  ['if (painted > 0.5) { alb = eyeAlb; gRough = 0.1;', 'if (painted > 0.5) { alb = eyeAlb; gRough = uFangEye.y;'],
  // dry fur (8.1: roughness 0.85-0.9, no sheen): the hair highlight lobes scaled down
  ['vec3 spec = (vec3(0.035) * s1 + gAlb * 0.4 * s2)', 'vec3 spec = uFangSheen * (vec3(0.035) * s1 + gAlb * 0.4 * s2)'],
]
/** How much of the library's hair highlight the coats keep (dry fur, no sheen). */
export const SHEEN = 0.3

/** The library's coat fragment shader with the fang grade uniforms. */
export function patchCoat(src: string): string {
  let out = src
  for (const [a, b] of PATCHES) {
    if (!out.includes(a)) throw new Error(`fangBeasts: the coat shader no longer has "${a}"`)
    out = out.replace(a, b)
  }
  return out
}

type Uniforms = Record<string, { value: unknown }>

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
    const bytes = baked ?? await fetch(beastUrl(kind)).then((r) => { if (!r.ok) throw new Error(`${beastUrl(kind)}: ${r.status}`); return r.arrayBuffer() })
    const animal = await createAnimal(BEASTS[kind].species, { baked: bytes, worker: false, ...rest })
    const base = animal.object.getObjectByName('base') as THREE.Mesh
    const m = base.material as THREE.ShaderMaterial
    m.fragmentShader = patchCoat(m.fragmentShader)
    Object.assign(m.uniforms, { uFangGrade: { value: new THREE.Vector3(1, 1, 0) }, uFangCool: { value: new THREE.Vector3(...COOL) }, uFangEye: { value: new THREE.Vector2(1, 0.1) }, uFangSheen: { value: SHEEN } })
    m.needsUpdate = true
    return new Beast(kind, animal, m.uniforms as Uniforms)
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
    const at = parent.worldToLocal(h.lerp(k, 0.3))
    const s = neckStain(), size = STAIN_SIZE[this.kind] / BODY.stainSize
    s.scale.multiplyScalar(size)
    s.scale.y = 0.012 // a film on the ground (y is the blob's height)
    s.position.set(at.x, this.ground(at.x, at.z) + 0.004, at.z)
    s.rotation.y = Math.atan2(k.x - h.x, k.z - h.z)
    s.receiveShadow = true
    parent.add(s)
    this.stain = s
  }

  ground: (x: number, z: number) => number = () => 0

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
