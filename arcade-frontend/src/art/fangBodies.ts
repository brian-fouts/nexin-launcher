// Of Fire and Fang bodies (art brief 6.3): the drained look, the neck stain and the hide sink. Shared by the
// Menagerie's victim (menagerieVictim.ts) and the game's bodies (arcade-frontend/src/art/fangBodies.ts is a copy: edit
// here, then copy; scripts/tests/test_shared_art.sh checks). No gore: no pool, spray or wound geometry.
import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'

export const BODY = {
  /** drained (art-director round 2): skin and cloth ~60% toward ash (desaturated first, the texture's light and dark
   *  kept), lips and eyes darker (the reddest and the darkest texels) */
  desat: 0.6, ash: '#9a948c', ashMix: 0.6, lips: 0.5, eyes: 0.45,
  /** the neck stain: dried blood, matte (no sun glint: round 3), at most 0.25 m across (art-director round 2) */
  stain: '#3e0a0c', stainRough: 0.85, stainSize: 0.18,
  /** hide: the body sinks this far (or its own height, whichever is more) over the last `sinkS` seconds of the cover */
  sink: 0.4, sinkS: 2,
  /** the victim pales over this much feeding (s) */
  drainS: 3,
  /** leaf litter puffed up at the cover sweeps (ground colours, no glow) */
  litter: ['#5a4a32', '#6e5a3a', '#4a4030', '#7a6a48'],
} as const

/** How pale a body is after `fed` seconds of feeding over a feed of `over` seconds (0 fresh .. 1 drained). */
export const drainAt = (fed: number, over: number = BODY.drainS) => Math.min(1, Math.max(0, fed / Math.max(1e-6, over)))

/** How far (m) a body covered for `t` of `len` seconds has sunk: nothing until the last BODY.sinkS s, then eased down
 *  to `depth` (its own height + a margin: nothing stays above the ground) at the end (then it is gone). */
export function sinkAt(t: number, len: number, depth: number = BODY.sink): number {
  const a = Math.max(0, len - BODY.sinkS), k = Math.min(1, Math.max(0, (t - a) / Math.max(1e-6, len - a)))
  return Math.max(BODY.sink, depth) * k * k * (3 - 2 * k)
}

export type DrainU = { uDrain: { value: number } }

/** A copy of `m` with the drained look blended in by `u.uDrain` (0..1): desaturated BODY.desat and lifted toward ash.
 *  Keeps the material's own onBeforeCompile (the dye). One copy per material, shared by every body of a kind. */
export function drainedMaterial(m: THREE.Material, u: DrainU): THREE.Material {
  const t = m.clone(), prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  const ash = new THREE.Color(BODY.ash), ashLum = 0.2126 * ash.r + 0.7152 * ash.g + 0.0722 * ash.b
  t.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDrain;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c0 = diffuseColor.rgb; float dl = dot(c0, vec3(0.2126, 0.7152, 0.0722));
    vec3 ashC = vec3(${ash.r.toFixed(4)}, ${ash.g.toFixed(4)}, ${ash.b.toFixed(4)});
    vec3 grey = mix(c0, vec3(dl), ${BODY.desat.toFixed(2)});
    grey = mix(grey, ashC * clamp(dl / ${ashLum.toFixed(4)}, 0.45, 1.25), ${BODY.ashMix.toFixed(2)}); // toward ash, the texture's light and dark kept
    float red = clamp((c0.r - max(c0.g, c0.b)) * 5.0, 0.0, 1.0) * smoothstep(0.05, 0.2, dl); // lips
    float dark = smoothstep(0.12, 0.03, dl); // eyes, brows
    grey *= 1.0 - ${BODY.lips.toFixed(2)} * red;
    grey = mix(grey, c0 * 0.55, dark * ${BODY.eyes.toFixed(2)} * 2.0);
    diffuseColor.rgb = mix(c0, grey, uDrain); }`)
  }
  t.customProgramCacheKey = () => key() + '|fang-drain'
  return t
}

/** A skinned copy of `root` (bones and all) wearing `one(material)` on every mesh, never culled. compileAsync on it
 *  builds the very programs the drawn body will use (skinning, dye, pools, the drain), without touching that body:
 *  the AS6 freeze was a plain-Mesh stand-in, whose program lacked skinning, so the real one compiled on the frame. */
export function drainProbe(root: THREE.Object3D, one: (m: THREE.Material) => THREE.Material): THREE.Object3D {
  const p = SkeletonUtils.clone(root)
  p.traverse((o) => {
    const me = o as THREE.Mesh
    if (!me.isMesh) return
    me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material)
    me.frustumCulled = false
  })
  return p
}

/** Every mesh under `root` on drained copies driven by one uniform (made once per body set). */
export function drainBody(root: THREE.Object3D): DrainU {
  const u: DrainU = { uDrain: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>()
  const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c) } return c }
  root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material) })
  return u
}

/** The small dark stain at the neck: a flattened blob on top of the neck (seen from the side and from the game
 *  camera), shown once the body is fed on. */
export function neckStain(): THREE.Mesh {
  const s = BODY.stainSize
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: BODY.stain, roughness: BODY.stainRough }))
  m.scale.set(s, s * 0.4, s * 0.75)
  m.name = 'fang-neck-stain'
  return m
}

/** The feeding bite (art brief 12.7, owner e0169739): a 40-tri strip on the victim's neck bone (fangBiteStain.json,
 *  the artist's, per victim: bone-local, shaped to the fed-on pose) wearing bite_stain.png (fresh #6e0f12 at the bite
 *  to dried #3e0a0c at the edges; alpha = the order it shows in). It grows from nothing at the bite over `growS` s of
 *  feeding (alpha test 1 - growth: a trickle that lengthens, a stain that spreads), holds while he feeds, and once he
 *  stops dries to #3e0a0c (wet roughness to dry) over `dryS` s. Never a pool, spray or glow. */
export const BITE = { growS: 10, dryS: 5, wet: 0.35, dry: 0.6, fresh: '#6e0f12', dried: '#3e0a0c', map: '/art-textures/fang/bite_stain.png' } as const

/** One victim's strip (fangBiteStain.json): `neck` the bone, `bite` the bite point, positions / normals rows x cols,
 *  all in the bone's local units. */
export type BiteEntry = {
  neck: string; bite: number[]; metresPerUnit: number; rows: number; cols: number; positions: number[]; normals: number[]
  /** the ground stain (humans; artist 12.7 fix 1): where the blood off the neck's outer side reaches the ground and
   *  the way it runs along it, in the neck's local units */
  ground?: number[]; groundDir?: number[]; groundUp?: number[]
}

/** The ground stain's quad (artist 12.7 fix 1): BITE_GROUND.size m square lying flat, its v along groundDir, its
 *  centre `ahead` m past `ground` along it; `lift` m over the ground (no z-fight). Art review of 45dc6619: at 0.15 m it
 *  read as a small crisp ~10 cm decal, so 0.27 m (1.8x), blended over its graded alpha (a soft edge), and unlit (it
 *  caught the light pale skin-pink from heading 90): dark blood from every heading. */
export const BITE_GROUND = { size: 0.27, ahead: 0.03, lift: 0.004, map: '/art-textures/fang/bite_ground.png' } as const

/** How far the stain has grown (0 nothing .. 1 full) after `fedS` s of feeding. */
export const biteGrowth = (fedS: number) => Math.min(1, Math.max(0, fedS / BITE.growS))
/** How dry it is (0 wet .. 1 dried) `sinceS` s after the feeding stopped. */
export const biteDry = (sinceS: number) => Math.min(1, Math.max(0, sinceS / BITE.dryS))

/** The strip's geometry: uv (col / (cols - 1), row / (rows - 1)), the image's top row at row 0 (glTF: flipY false). */
export function biteGeometry(e: BiteEntry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), uv: number[] = [], idx: number[] = []
  for (let r = 0; r < e.rows; r++) for (let c = 0; c < e.cols; c++) uv.push(c / (e.cols - 1), r / (e.rows - 1))
  for (let r = 0; r + 1 < e.rows; r++) for (let c = 0; c + 1 < e.cols; c++) {
    const a = r * e.cols + c, b = a + 1, d = a + e.cols, f = d + 1
    idx.push(a, d, b, b, d, f)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(e.positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(e.normals, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

/** The stain's texture (sRGB, flipY false as the strip's uv expect). One per page: share it. */
export function biteMap(loader: { load(url: string): THREE.Texture } = new THREE.TextureLoader(), url: string = BITE.map): THREE.Texture {
  const t = loader.load(url)
  t.flipY = false
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The least alpha test (above 0): a full stain shows every texel with any alpha, and the program never changes (an
 *  alpha test of exactly 0 is another program). */
const ALPHA_MIN = 0.5 / 255

/** The bite strip for `e` (a child of the victim's neck bone; hidden until fed on): its own material (each body grows
 *  and dries its own), drying toward BITE.dried by a uniform (no recompile). */
export function biteStain(e: BiteEntry, map: THREE.Texture | null): THREE.Mesh {
  return stainMesh(biteGeometry(e), map, 'fang-bite-stain')
}

/** The ground stain's flat quad (BITE_GROUND; local +z = along groundDir, +y up), hidden until placed and grown: the
 *  strip's material (same program, same growth and drying), with `map` = bite_ground.png. */
export function biteGround(map: THREE.Texture | null): THREE.Mesh {
  const h = BITE_GROUND.size / 2, g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-h, 0, -h, h, 0, -h, -h, 0, h, h, 0, h], 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)) // v 0: the image's top row (flipY false)
  g.setIndex([0, 2, 1, 1, 2, 3])
  g.computeBoundingSphere()
  return stainMesh(g, map, 'fang-bite-ground', false)
}

const GP = new THREE.Vector3(), GD = new THREE.Vector3(), GS = new THREE.Vector3(), GQ = new THREE.Quaternion(), GM = new THREE.Matrix4(), GI = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)
/** Lays the ground stain `s` (a child of `parent`) flat at world height `groundY`, where entry `e`'s ground point is
 *  under the neck bone `neck` as it lies now, running along its groundDir (flattened). False (left as it is) for an
 *  entry with no ground stain. No allocation. */
export function placeGround(s: THREE.Mesh, e: BiteEntry, neck: THREE.Object3D, groundY: number, parent: THREE.Object3D): boolean {
  if (!e.ground || !e.groundDir) return false
  neck.updateWorldMatrix(true, false)
  GD.fromArray(e.groundDir).transformDirection(neck.matrixWorld).setY(0)
  if (GD.lengthSq() < 1e-8) GD.set(0, 0, 1)
  GD.normalize()
  GP.fromArray(e.ground).applyMatrix4(neck.matrixWorld).addScaledVector(GD, BITE_GROUND.ahead).setY(groundY + BITE_GROUND.lift)
  GQ.setFromAxisAngle(UP, Math.atan2(GD.x, GD.z))
  GM.compose(GP, GQ, GS.set(1, 1, 1))
  parent.updateWorldMatrix(true, false)
  GM.premultiply(GI.copy(parent.matrixWorld).invert())
  GM.decompose(s.position, s.quaternion, s.scale)
  return true
}

/** `lit` false (the ground pool): unlit and blended over its alpha (a soft edge, no shine from any heading). */
function stainMesh(geo: THREE.BufferGeometry, map: THREE.Texture | null, name: string, lit = true): THREE.Mesh {
  const dry = { value: 0 }, d = new THREE.Color(BITE.dried)
  const m = lit
    ? new THREE.MeshStandardMaterial({ map, roughness: BITE.wet, metalness: 0, side: THREE.DoubleSide, alphaTest: 1 })
    : new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 1, transparent: true, depthWrite: false })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDry = dry
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDry;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${d.r.toFixed(5)}, ${d.g.toFixed(5)}, ${d.b.toFixed(5)}), uDry);`)
  }
  m.customProgramCacheKey = () => lit ? 'fang-bite' : 'fang-bite-ground'
  m.userData.dry = dry
  const s = new THREE.Mesh(geo, m)
  s.name = name
  s.frustumCulled = false
  s.visible = false
  return s
}

/** How far a held strip lies over the dragged pose's skin (m): on it, no z-fight. */
export const HUG_LIFT = 0.003
/** A bite strip on a dragged (static) pose laid onto its skin (art review of 4b449e7b: placed rigidly where the fit
 *  puts the neck, it stood off the body as a thin red card, a fin over the man's shoulder and a tongue under the
 *  hero's collar). First the whole strip slides onto the skin (a few steps of its points' mean move to the nearest
 *  skin: its shape kept), then each point goes to the nearest point of `surface` (the pose's mesh, same frame) on a
 *  face turned its way (the strip's normal: never the far side of the neck), HUG_LIFT out along that face, its
 *  normal the face's. `strip` changed in place and returned. Only the surface's triangles within `reach` m of the
 *  strip are looked at; done once per pose, at load. */
export function hugSurface(strip: THREE.BufferGeometry, surface: THREE.BufferGeometry, reach = 0.3): THREE.BufferGeometry {
  const sp = strip.getAttribute('position') as THREE.BufferAttribute, sn = strip.getAttribute('normal') as THREE.BufferAttribute | undefined
  const a = surface.getAttribute('position'), idx = surface.getIndex()
  strip.computeBoundingSphere()
  const c = strip.boundingSphere!.center, r2 = (strip.boundingSphere!.radius + reach) ** 2
  const near = new Uint8Array(a.count), v = new THREE.Vector3()
  for (let i = 0; i < a.count; i++) near[i] = v.fromBufferAttribute(a, i).distanceToSquared(c) <= r2 ? 1 : 0
  const tris: number[] = [], n = idx ? idx.count : a.count
  for (let k = 0; k + 2 < n; k += 3) {
    const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2
    if (near[i0] || near[i1] || near[i2]) tris.push(i0, i1, i2)
  }
  if (!tris.length) return strip
  const t = new THREE.Triangle(), q = new THREE.Vector3(), fn = new THREE.Vector3(), pn = new THREE.Vector3()
  /** the nearest point to `p` on a face turned toward `dir` (any face when none is), into `out`; its normal into `on` */
  const nearest = (p: THREE.Vector3, dir: THREE.Vector3 | null, out: THREE.Vector3, on: THREE.Vector3): boolean => {
    let bd = Infinity, bt = Infinity
    for (let k = 0; k < tris.length; k += 3) {
      t.a.fromBufferAttribute(a, tris[k]); t.b.fromBufferAttribute(a, tris[k + 1]); t.c.fromBufferAttribute(a, tris[k + 2])
      t.getNormal(fn)
      if (fn.lengthSq() < 0.5) continue // degenerate
      const d = t.closestPointToPoint(p, q).distanceToSquared(p), turned = !dir || fn.dot(dir) > 0
      if (turned ? d < bt : bt === Infinity && d < bd) { if (turned) bt = d; else bd = d; out.copy(q); on.copy(fn) }
    }
    return bt < Infinity || bd < Infinity
  }
  const pt = new THREE.Vector3(), nt = new THREE.Vector3(), mv = new THREE.Vector3()
  for (let it = 0; it < 4; it++) { // the whole strip onto the skin, its shape kept
    mv.set(0, 0, 0)
    let m = 0
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i)
      if (nearest(v, sn ? pn.fromBufferAttribute(sn, i) : null, pt, nt)) { mv.add(pt.sub(v)); m++ }
    }
    if (!m) break
    mv.divideScalar(m)
    for (let i = 0; i < sp.count; i++) sp.setXYZ(i, sp.getX(i) + mv.x, sp.getY(i) + mv.y, sp.getZ(i) + mv.z)
  }
  for (let i = 0; i < sp.count; i++) { // then each point onto it
    v.fromBufferAttribute(sp, i)
    if (!nearest(v, sn ? pn.fromBufferAttribute(sn, i) : null, pt, nt)) continue
    pt.addScaledVector(nt, HUG_LIFT)
    sp.setXYZ(i, pt.x, pt.y, pt.z)
    if (sn) sn.setXYZ(i, nt.x, nt.y, nt.z)
  }
  sp.needsUpdate = true
  if (sn) sn.needsUpdate = true
  strip.computeBoundingSphere()
  return strip
}

/** Shows `s` grown `growth` (0..1) and dried `dry` (0..1): no allocation. Nothing shows at growth 0. */
export function setBite(s: THREE.Mesh, growth: number, dry: number) {
  const m = s.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
  s.visible = growth > 0
  m.alphaTest = Math.max(ALPHA_MIN, 1 - growth)
  if ('roughness' in m) m.roughness = BITE.wet + (BITE.dry - BITE.wet) * dry // the unlit pool has none
  ;(m.userData.dry as { value: number }).value = dry
}
