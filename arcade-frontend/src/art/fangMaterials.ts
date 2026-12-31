// Of Fire and Fang materials for the Terrain page: CC0 photo textures (Poly Haven, ambientCG; credits in
// public/art-textures/fang/CREDITS.txt and /credits) at their true world scale. The ground blends three sets by
// weight with world-space UVs and macro variation (no grid shows); rocks, stone and quarry faces use world-space
// triplanar mapping, so nothing stretches. Loaded only on the Terrain page.
import * as THREE from 'three'
import { GROUND_METRES } from './fangLogic'

export const FANG_TEX = '/art-textures/fang/'

/** Art brief 15 fix 1: each texture's mean colour (sRGB, baked by scripts/fang-tex-means.py, which --check keeps
 *  current), the 1x1 stand-in a material samples until its file arrives: mid-tone, never black. */
export const TEX_MEAN: Record<string, string> = {
  'birch_bark_diff.jpg': '#a6a390',
  'birch_leaves.png': '#4e461d',
  'bite_ground.png': '#5a0d0f',
  'bite_stain.png': '#580d0f',
  'bush_leaves.png': '#424d30',
  'crypt_diff.jpg': '#6c6b69',
  'fern_frond.png': '#575025',
  'forest_diff.jpg': '#524639',
  'gravel_diff.jpg': '#4c4941',
  'iron_diff.jpg': '#4f493f',
  'meadow_diff.jpg': '#5d5e42',
  'mud_diff.jpg': '#3c352e',
  'oak_bark_diff.jpg': '#433c36',
  'oak_leaves.png': '#433121',
  'path_diff.jpg': '#504e3e',
  'pine_bark_diff.jpg': '#4c4137',
  'planks_diff.jpg': '#5c5348',
  'quarry_diff.jpg': '#7d7770',
  'rock_diff.jpg': '#686755',
  'scenery_cards.png': '#494d30',
  'spruce_branch.png': '#1f291c',
}
/** Normal maps stand in flat (+z) until they arrive: an unloaded one sampled (0, 0, 0), tilting every normal. */
export const FLAT_NORMAL = '#8080ff'
/** The stand-in texel [r, g, b, a] (0-255) of a texture: its mean colour, or a flat normal. A cut-out card (a PNG,
 *  alpha-tested) stands in fully transparent, so a crown never draws as a solid quad before its file lands. */
export function texPlaceholder(name: string, srgb = true): [number, number, number, number] {
  const hex = srgb ? (TEX_MEAN[name] ?? '#808080') : FLAT_NORMAL
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, srgb && name.endsWith('.png') ? 0 : 255]
}
type ImageLoad = (url: string, onLoad: (img: TexImageSource) => void, onError: () => void) => void
const imageLoad: ImageLoad = (url, onLoad, onError) => { new THREE.ImageLoader().load(url, onLoad as any, undefined, onError) }

/** Loads the Fang textures once each. A texture is handed out at once holding its 1x1 stand-in (texPlaceholder), and
 *  `map` is on the material from the first frame; when the file arrives its image becomes the texture's new source
 *  (same Texture object: no shader recompiles, the GPU texture is made anew at the full size). */
export class TexCache {
  private all = new Map<string, THREE.Texture>()
  private loads: Promise<unknown>[] = []
  /** Files asked for and not yet in (or failed): the bench and the load film wait for 0. */
  pending = 0
  constructor(private load: ImageLoad = imageLoad) {}
  /** Resolves when every texture asked for so far, and any asked for while waiting, has arrived (or failed: a missing
   *  one must not hang the page). */
  async ready(): Promise<unknown> {
    for (let n = -1; n !== this.loads.length;) { n = this.loads.length; await Promise.all(this.loads) }
    return undefined
  }
  get size() { return this.all.size }
  get(name: string, srgb = true): THREE.Texture {
    const key = name + (srgb ? '' : ':lin')
    let t = this.all.get(key)
    if (!t) {
      const px = new Uint8ClampedArray(texPlaceholder(name, srgb))
      const img = typeof ImageData !== 'undefined' ? new ImageData(px, 1, 1) : { data: px, width: 1, height: 1 }
      const tex = t = new THREE.Texture(img as any)
      tex.needsUpdate = true
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.anisotropy = 8
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace
      this.pending++
      this.loads.push(new Promise((done) => this.load(FANG_TEX + name, (image) => {
        // three keeps a GPU texture per texture object while its settings (not its source) are unchanged, and the
        // stand-in's is immutable 1x1 storage: a new source alone never reached the GPU (art 20: every render was
        // flat). dispose() frees it, so the next frame makes the texture anew at full size from the new source.
        tex.dispose()
        tex.source = new THREE.Source(image)
        tex.needsUpdate = true
        this.pending--
        done(undefined)
      }, () => { this.pending--; done(undefined) })))
      this.all.set(key, tex)
    }
    return t
  }
  dispose() { this.all.forEach((t) => t.dispose()); this.all.clear() }
}

/** A cheap value noise in GLSL, for macro variation (same idea as terrainLogic noise2). */
const NOISE_GLSL = `
float fangHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fangNoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fangHash(i), fangHash(i + vec2(1.0, 0.0)), u.x), mix(fangHash(i + vec2(0.0, 1.0)), fangHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`

/** World position and normal for the fragment shader, instancing included. */
function worldVaryings(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = 'varying vec3 vFangWp;\nvarying vec3 vFangWn;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 fangP = vec4(transformed, 1.0);
  vec3 fangN = objectNormal;
  #ifdef USE_INSTANCING
    fangP = instanceMatrix * fangP;
    fangN = mat3(instanceMatrix) * fangN;
  #endif
  #ifdef USE_BATCHING
    fangP = batchingMatrix * fangP;
    fangN = mat3(batchingMatrix) * fangN;
  #endif
  vFangWp = (modelMatrix * fangP).xyz;
  vFangWn = normalize(mat3(modelMatrix) * fangN);`)
  shader.fragmentShader = 'varying vec3 vFangWp;\nvarying vec3 vFangWn;\n' + NOISE_GLSL + shader.fragmentShader
}

/**
 * The ground: meadow, forest floor and mud blended by the vertex attribute `aMix` (weights), each photo set
 * sampled at its real size twice (a turned, offset second sample at 0.37x mixed by noise breaks the repeat) and
 * graded by a large-scale noise (patches tens of metres across).
 */
/** Torch pools as firelight, drawn on the ground itself in the human view (verifier 6a, art-director 6a): brightness
 *  f(x) = (1 - 0.6 x^2)^2.2 at x = d / R, faded by a smoothstep over [POOL_FADE, 1] and nothing at or past R (the
 *  detection edge); it multiplies the ground's own colour (the texture shows through), tinted from POOL_COLORS.centre
 *  through .mid (0.5 R) to .rim (0.9-1 R); a brightness-only flicker inside 0.9 R (the rim and the radius never move);
 *  overlapping pools take the brighter, capped at POOL_CAP. Up to GROUND_POOLS lit lights; a match has torchShadows on and reads every one (POOL_SLOTS). The actors standing in a
 *  pool get the same light (addPools); the point lights then leave the ground and the actors alone (gPointScale 0). */
export const GROUND_POOLS = 24
/** Room for every light a town may have (LS-R10), read with torchShadows on, as in a match; without it GROUND_POOLS. */
export const POOL_SLOTS = 32
/** Buildings in torchlight (docs/tech/of-fire-and-fang.md LS-R1 to R4, R10): the server's constants (fang_light.py, tied by
 *  fangLight.fixture.json), used by the client's tables (games/fangLight.ts) and by the shader below. A light has a row of
 *  `bins` angles: where the ray enters the first storehouse, forge or tower and where it leaves it. A spot past the face
 *  (+ `face`) and not before the far wall (- `skin`: a building's own inside) is cut off from that light. It is lit when its
 *  strongest clear light is as strong as the strongest cut one, or at least `close`. `soft`: metres an edge takes.
 *  `cells` x `cells` squares of `cell` m lie over the map again and again: which lights reach a square, and which are cut in it. */
export const LIGHT = { bins: 512, face: 0.05, skin: 0.3, close: 0.7, fall: 0.6, far: 99, soft: 0.25, cells: 128, cell: 1 } as const
/** Drawing only: how far under a clear light a cut one still counts, for the border where the two are even is a soft line
 *  too: half of LIGHT.soft at the steepest two slopes. */
export const LIGHT_EVEN = 0.03
/** How a building stands in its own shadow (drawing only: the ground and the people keep the server's rule). `front`: metres
 *  behind its box's lit face still lit; `store`, `forge`: dark this far before the far wall, so a door set back in it is as
 *  dark as the logs; `yard`: how far out the forge's walls begin, its open work area keeps the ground's rule; `lean`: where
 *  the storehouse's open end begins, its end wall's logs with it, dark `leanIn` in; a watchtower's legs and ladder are dark `under` in; from `deck` up only
 *  what faces the light is lit, the floor (below `floor`) keeps the ground's rule. A building never darkens its own roof. */
export const OWN = { front: 0.35, store: 0.6, forge: 0.6, yard: 1.35, lean: 1.8, leanIn: 1.6, under: 1, deck: 5.65, floor: 5.9, eaves: 7.8, ridge: 3.6 } as const
/** The neutral light a building keeps where one is cut off, people's view and night vision: how bright it must at least
 *  look there. It gives a dark wall what it lacks and a pale one next to nothing; its grain and its round logs still show. */
export const CUT_FILL = [0.0095, 0.03] as const
/** The kinds in a square's third number (fangLight.ts), with the sides of its box in tenths of a metre. */
export const OWN_KIND = { storehouse: 1, forge: 2, tower: 3 } as const
export const POOL_FADE = 0.92
export const POOL_GAMMA = 2.2
/** f is the brightness the eye sees (the art-director's targets are screen luma); the light added is poolLight(f),
 *  f through the night exposure and ACES backwards: (f^4 + 0.4 f) / 1.4, fitted on the bench (2026-12-17) so the
 *  hot spot, 0.5 R and 0.9 R all land in their bands (no single power of f does: the tone curve is steeper mid-pool
 *  than near the rim). Monotone, 0 at 0, 1 at 1. */
export const poolLight = (f: number) => (f ** 4 + 0.4 * f) / 1.4
/** Overlapping pools combine by max, never brighter than this: luma 0.70 on the meadow (the art-director's cap). A
 *  lone torch's centre (1) flickers up to it and is clipped at its brightest instants only. */
export const POOL_CAP = 1.03
/** Share of white in the light's tint: keeps the lit meadow's mean saturation under 0.50 (bench: 0.505 without). */
export const POOL_WHITE = 0.12
export const POOL_COLORS = { centre: '#ffd9a8', mid: '#ffb062', rim: '#c8702e' }
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The pool's brightness at d / R = x (the shader's maths), before flicker: 1 at the post, 0 at and past R. */
export function poolBrightness(x: number): number {
  if (x >= 1) return 0
  return Math.max(0, 1 - 0.6 * x * x) ** POOL_GAMMA * (1 - smooth(POOL_FADE, 1, x))
}
/** The night-vision pool (art 1.4b, step 11 task 1): the same pools at the same places and R as the human view, with
 *  the firmer edge: flat to 0.68 R, then down to 0 at R (80% near 0.78 R, 20% near 0.92 R), no ring. */
export const POOL_FIRM = [0.68, 1.0] as const
export function poolBrightnessFirm(x: number): number {
  if (x >= 1) return 0
  return 1 - smooth(POOL_FIRM[0], POOL_FIRM[1], x)
}
/** The flicker factor at time t (s) for a torch of phase phi: brightness only (1 +- 6.5%). */
export function poolFlicker(t: number, phi: number): number {
  const w = 2 * Math.PI
  return 1 + 0.03 * Math.sin(w * 0.7 * t) + poolFlickerOwn(t, phi)
}
/** The flicker as applied at x: full inside 0.8 R, eased out by 0.9 R (the rim is steady). */
export function poolFlickerAt(x: number, t: number, phi: number): number {
  const f = poolFlicker(t, phi)
  return f + (1 - f) * smooth(0.8, 0.9, x)
}
/** The flame's own part of it, without the slow breath all share. */
export const poolFlickerOwn = (t: number, phi: number) => 0.02 * Math.sin(2 * Math.PI * 7.3 * t + phi) + 0.015 * Math.sin(2 * Math.PI * 11.1 * t + 2 * phi)
/** A torch's flicker phase (spread by the golden angle so neighbours never pulse together). */
export const poolPhase = (k: number) => (k * 2.39996) % (2 * Math.PI)
/** The light's colour at x (linear RGB): centre -> mid by 0.5 R -> rim by 0.9 R. */
export function poolColor(x: number, out = new THREE.Color()): THREE.Color {
  const c0 = new THREE.Color(POOL_COLORS.centre), c1 = new THREE.Color(POOL_COLORS.mid), c2 = new THREE.Color(POOL_COLORS.rim)
  return x <= 0.5 ? out.copy(c0).lerp(c1, x / 0.5) : out.copy(c1).lerp(c2, Math.min(1, (x - 0.5) / 0.4))
}
/** Where on a pool a spot as bright as `best` lies, for its colour: two lights that are as bright there have one colour, so
 *  no line shows where one takes over from the other. Never paler than 0.6: a brazier's
 *  ground is brighter than any torch's, and firelight stays warm. Night vision's flat pools (`firm`): mid down to half, then the rim. */
export function poolHueAt(best: number, firm = false): number {
  if (firm) return 0.5 + 0.4 * Math.min(1, Math.max(0, 1 - 2 * best))
  return Math.max(0.6, Math.min(1, Math.sqrt(Math.max(0, 1 - Math.min(best, 1) ** (1 / POOL_GAMMA)) / 0.6)))
}
/** The same hue at unit luminance (the shader's tint): the brightness is f's alone, the colour only tints. */
export function poolTint(x: number, out = new THREE.Color()): THREE.Color {
  const c = poolColor(x, out), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  return c.multiplyScalar(1 / l)
}
/** Several pools at one point: the brighter one, capped. `v` = each pool's gain x brightness x flicker. */
export const poolCombine = (v: number[]) => Math.min(POOL_CAP, Math.max(0, ...v))

export interface GroundPools {
  gPoolPos: { value: THREE.Vector4[] } // xyz world (scene), w = R (0 off)
  gPoolK: { value: THREE.Vector2[] } // x = gain (1 = a torch on its post), y = flicker phase
  gPoolTime: { value: number } // seconds
  gPoolScale: { value: number } // irradiance (linear) of brightness 1
  gPointScale: { value: number }
  gPoolFirm: { value: number } // 0 the human view's soft pool, 1 the night vision's firm edge (poolBrightnessFirm)
  gPoolWhite: { value: number } // share of white in the tint (keeps the lit meadow's saturation <= 0.50)
  gPoolCell: { value: THREE.Texture | null } // RGBA32UI, LIGHT.cells squared: bit i = light i reaches the square; something may cut it there; the building in whose middle it lies; the light to begin with
  gPoolCut: { value: THREE.Texture | null } // RGBA16F, LIGHT.bins x POOL_SLOTS: metres to the first box and out of it, for the ray and the one after
  /** The nest lift (cave roofs, art 16): xz the nest's centre (scene), z the radius, w the strength 0..1 (0 off) */
  gLift: { value: THREE.Vector4 }
}
export function makePools(): GroundPools {
  return {
    gPoolPos: { value: Array.from({ length: POOL_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    gPoolK: { value: Array.from({ length: POOL_SLOTS }, () => new THREE.Vector2(0, 0)) },
    gPoolTime: { value: 0 }, gPoolScale: { value: 0 }, gPointScale: { value: 1 }, gPoolFirm: { value: 0 }, gPoolWhite: { value: POOL_WHITE },
    gPoolCell: { value: null }, gPoolCut: { value: null },
    gLift: { value: new THREE.Vector4(0, 0, 0, 0) },
  }
}
const glv = (css: string) => { const c = new THREE.Color(css), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return `(vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)}) / ${l.toFixed(5)})` }
const f2 = (v: number) => v.toFixed(3)
const f5 = (v: number) => v.toFixed(5)
/** GLSL: the uniforms and fangPoolLight(world position) -> linear irradiance; the same maths as the TS above. */
export const POOL_GLSL = `#ifdef FANG_LS
uniform vec4 gPoolPos[${POOL_SLOTS}]; uniform vec2 gPoolK[${POOL_SLOTS}];
uniform highp usampler2D gPoolCell; uniform highp sampler2D gPoolCut;
#else
uniform vec4 gPoolPos[${GROUND_POOLS}]; uniform vec2 gPoolK[${GROUND_POOLS}];
#endif
uniform float gPoolTime, gPoolScale, gPointScale, gPoolFirm, gPoolWhite;
uniform vec4 gLift;
// the nest lift (art 16): how much of the sun's / moon's shadow is lifted at wp: gLift.w inside the nest, easing to 0
// over its outer 40 % (soft edges, no hard line), 0 when no roof is cut
float fangLiftAt(vec3 wp) {
  if (gLift.w <= 0.0) return 0.0;
  return gLift.w * (1.0 - smoothstep(gLift.z * 0.6, gLift.z, length(wp.xz - gLift.xy)));
}
#ifdef FANG_LS
// torch shadows (LS): the share of a light that passes d metres along a ray that enters a building at cell.x and leaves it
// at cell.y: all of it up to the face, and on the building's own inside; the line at the far wall ${LIGHT.soft} m wide. A
// watchtower's cell.y is negative: the ground between its legs, where nobody can stand, is dark ${OWN.under} m in
float fangClear(vec2 cell, float d) {
  float inside = abs(cell.y) - ${f2(LIGHT.skin)};
#ifdef FANG_GROUND
  if (cell.y < 0.0) inside = min(cell.x + ${f2(OWN.under)}, inside);
#endif
  return clamp((max(cell.x + ${f2(LIGHT.face)}, inside) - d) / ${f2(LIGHT.soft)} + 0.5, 0.0, 1.0);
}
// atan to 0.0002 (0.02 of a ray), cheaper than the GPU's own
float fangAtan(float y, float x) {
  float a = abs(x), b = abs(y), m = min(a, b) / max(a, b), s = m * m, r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * m + m;
  if (b > a) r = ${f5(Math.PI / 2)} - r;
  if (x < 0.0) r = ${f5(Math.PI)} - r;
  return y < 0.0 ? -r : r;
}
#ifdef FANG_BUILDING
flat varying vec2 vFangBox; // half the sides of its own box (scene x, z)
varying vec2 vFangFrom; // from the box's middle to here
flat varying int vFangKind; // OWN_KIND, 0: it stops no light
flat varying vec2 vFangOut; // its front's way, in the scene (x, z)
varying vec3 vFangLocal; // in its own frame
vec3 fangUp; // the way this surface faces, in the scene
float fangCut; // how much of the light here is cut off, 0..1
vec3 fangFace; // xy: only what faces the light this way is lit, z: 1.5 for a surface it doesn't hang on
vec2 fangDeep; // lit until x metres behind the lit face of its box, or y metres before the far one, whichever is farther
// how this spot of its building stands in the building's own shadow, once a pixel; dark metres in is .x, 99: never
void fangStand() {
  fangFace = vec3(0.0, 0.0, 1.5); fangDeep = vec2(99.0);
#ifdef FANG_ROOF
#else
  vec3 at = vFangLocal;
  if (vFangKind == ${OWN_KIND.storehouse}) { // its barrels under the open end; the log along its ridge is roof
    if (at.y < ${f2(OWN.ridge)}) fangDeep = at.x > ${f2(OWN.lean)} ? vec2(${f2(OWN.leanIn)}, 99.0) : vec2(${f2(OWN.front)}, ${f2(OWN.store)});
  } else if (vFangKind == ${OWN_KIND.forge}) {
    fangDeep = abs(at.x) > ${f2(OWN.yard)} || at.z < -${f2(OWN.yard)} ? vec2(${f2(OWN.front)}, ${f2(OWN.forge)}) : vec2(${f2(LIGHT.face)}, ${f2(LIGHT.skin)});
  } else if (at.y < ${f2(OWN.deck)}) fangDeep = vec2(${f2(OWN.under)}, 99.0);
  else if (at.y < ${f2(OWN.floor)} && fangUp.y > 0.5) {
    fangDeep = vec2(${f2(LIGHT.face)}, ${f2(LIGHT.skin)});
    if (at.z > -0.2) fangFace = vec3(vFangOut, 0.5); // seen through the hatch: as dark as the planks round it
  } else if (at.y < ${f2(OWN.eaves)}) { fangDeep = vec2(${f2(OWN.front)}, 99.0); fangFace = vec3(fangUp.xz, 0.5); } // over that the boards round its roof
#endif
}
// the share of a light that reaches this spot, d metres from it along dir, as far as its own building goes
float fangOwn(vec2 dir, float d) {
#ifdef FANG_ROOF
  return 1.0;
#else
  vec2 inv = 1.0 / (dir + vec2(equal(dir, vec2(0.0))) * 1e-6), a = (vFangFrom + vFangBox) * inv, b = (vFangFrom - vFangBox) * inv; // metres back to the box's sides
  float on = min(max(a.x, b.x), max(a.y, b.y)), off = max(min(a.x, b.x), min(a.y, b.y)); // how far behind the lit face, and the far one
  return clamp(fangFace.z - 4.0 * dot(fangFace.xy, dir), 0.0, 1.0) * clamp(max(fangDeep.x - on, -fangDeep.y - off) / ${f2(LIGHT.soft)} + 0.5, 0.0, 1.0);
#endif
}
bool fangMine(vec2 at) { return all(lessThan(abs(at), vFangBox + 0.25)); }
#endif
// the share of slot i's light that passes: the two rays beside the spot, so an edge is one ray wide (<= 0.22 m) and the
// half-way line is the server's own edge (its nearest ray); on the same wall the line runs straight between the two
float fangPass(int i, vec2 v, float d) {
  if (d < 0.05) return 1.0; // at the post: no angle
  float a = fangAtan(-v.y, v.x) * ${f5(LIGHT.bins / (2 * Math.PI))}, k = floor(a);
  vec4 t = texelFetch(gPoolCut, ivec2(int(k) & ${LIGHT.bins - 1}, i), 0); // one look: this ray and the next
  vec2 p = t.xy, q = t.zw;
#ifdef FANG_BUILDING
  if (vFangKind > 0) { // what the light meets first may be the building this surface belongs to; both rays are within 0.25 m of the spot's own direction
    vec2 dir = v / d;
    bool mineP = fangMine(vFangFrom + dir * (p.x - d)), mineQ = fangMine(vFangFrom + dir * (q.x - d));
    if (mineP || mineQ) { float own = fangOwn(dir, d); return mix(mineP ? own : fangClear(p, d), mineQ ? own : fangClear(q, d), a - k); }
  }
#endif
  if (all(lessThan(abs(p - q), vec2(1.0)))) return fangClear(mix(p, q, a - k), d);
  return mix(fangClear(p, d), fangClear(q, d), a - k);
}
// the one rule: c = the strongest clear light and its slope, x = the strongest cut one; 1 lit, 0 dark, the line between
// them ${LIGHT.soft} m wide whatever the slopes are
float fangRule(vec3 c, vec3 x) {
  float over = (c.x - x.x) / max(1e-4, length(c.yz - x.yz) * ${f2(LIGHT.soft)}) + 0.5;
  float near = (c.x - ${f2(LIGHT.close)}) / max(1e-4, length(c.yz) * ${f2(LIGHT.soft)}) + 0.5;
  return clamp(max(over, near), 0.0, 1.0);
}
// one pool's brightness at x = d / R, its flicker in it (gPoolK[i].y: the flame's own part of it now, from LightShadows.place)
float fangPool(int i, float x, float p, float slow) {
  vec2 k = gPoolK[i];
  // night vision's pools are flat: a flame's own flicker stays by its post, or the line where another light takes over would show;
  // capped before it flickers: a brazier's ground, over the cap, breathes as a torch's does
  if (gPoolFirm >= 1.0) return min(1.0, k.x * (1.0 - smoothstep(${f2(POOL_FIRM[0])}, ${f2(POOL_FIRM[1])}, x))) * mix(1.0 + slow + smoothstep(0.93, 0.98, p) * k.y, 1.0, smoothstep(0.8, 0.9, x));
  float f = pow(p, ${f2(POOL_GAMMA)}) * (1.0 - smoothstep(${f2(POOL_FADE)}, 1.0, x));
  return k.x * mix(f, 1.0 - smoothstep(${f2(POOL_FIRM[0])}, ${f2(POOL_FIRM[1])}, x), gPoolFirm) * mix(1.0 + slow + k.y, 1.0, smoothstep(0.8, 0.9, x));
}
#endif
vec3 fangPoolLight(vec3 wp) {
#ifdef FANG_LS
  float best = 0.0, cutV = 0.0, share = 0.0, also = 0.0, alsoV = 0.0, gain = 0.0, less = 0.0, near = 0.04 * (1.0 - gPoolFirm); // near: in the people's view the flicker may still tell between two
  vec3 c = vec3(0.0), cut = vec3(0.0); // LS: the strongest clear light by the rule, and the strongest one a building cuts
  float slow = 0.03 * sin(6.28319 * 0.7 * gPoolTime);
  // only the lights that reach this square of the map, and a look at the table only where one may be cut
  uvec4 here = texelFetch(gPoolCell, ivec2(floor(vec2(wp.x, -wp.z) * ${f5(1 / LIGHT.cell)})) & ${LIGHT.cells - 1}, 0);
#ifdef FANG_OPEN_LOOP
  for (int n = 0; here.x != 0u; n++) {
#else
  for (int n = 0; n < ${POOL_SLOTS}; n++) { // a loop of a known length: one without costs half as much again (measured on a Mac)
    if (here.x == 0u) break;
#endif
    int i = n == 0 ? int(here.w) : int(floatBitsToUint(float(here.x & (~here.x + 1u))) >> 23) - 127; // the square's likely strongest first, then the lowest bit left (its power of two)
    here.x &= ~(1u << uint(i));
    vec4 pp = gPoolPos[i];
    vec2 off = wp.xz - pp.xz;
    float d2 = dot(off, off), r2 = pp.w * pp.w;
    if (d2 >= r2) continue; // R 0: an empty slot
    float p = 1.0 - ${f2(LIGHT.fall)} * d2 / r2, pass = 1.0;
    if (pp.y <= gain && p <= min(less, c.x - near)) continue; // weaker than a clear one and no brighter
    float x = sqrt(d2) / pp.w, v = min(fangPool(i, x, p, slow), ${f2(POOL_CAP)}); // capped before its edge, or half of a bright one would still look whole
    if (p <= less && v <= best) continue; // weaker than a clear one there is: clear or cut, it changes nothing
    if (((here.y >> uint(i)) & 1u) == 1u) pass = fangPass(i, off, x * pp.w);
    vec3 it = vec3(p, off * (${f2(-2 * LIGHT.fall)} / r2));
    best = max(best, pass * v); // on its own shadow's edge a light fades, whether it decides the rule here or not
    if (pass >= 1.0) {
      if (p > c.x) gain = pp.y + 0.002, c = it, less = p < ${f2(LIGHT.close + LIGHT_EVEN)} ? p - ${f2(LIGHT_EVEN)} : p; // just under it a cut one still darkens: half of the border's soft line
    } else if (p <= cut.x) { // a weaker cut one: on its own edge it still closes the stronger one's shadow, as far as it passes
      if (pass > 0.0) { float w = pass * fangRule(it, cut); also = max(also, w); alsoV = max(alsoV, w * v); }
    } else {
      if (share > 0.0) { float w = share * fangRule(cut, it); also = max(also, w); alsoV = max(alsoV, w * cutV); } // so does the one that was the strongest until now
      cut = it; cutV = v; share = pass;
    }
  }
  if (cut.x > 0.0) { // the one rule; on the soft edge of the strongest cut one, its share of the ground as if it were clear
    float every = best; // all that shines here, were the ground seen
#ifdef FANG_BUILDING
    float whole = max(best, cutV);
#endif
    best *= fangRule(c, cut);
    if (also > 0.0) best = mix(best, max(every, alsoV / also), also); // where two lights' edges meet, neither ends in a step
    if (share > 0.0) best = mix(best, max(every, cutV), share);
#ifdef FANG_BUILDING
    fangCut = smoothstep(0.0, 0.3, whole - best);
#endif
  }
#else
  float best = 0.0;
  float slow = 0.03 * sin(6.28319 * 0.7 * gPoolTime);
  for (int i = 0; i < ${GROUND_POOLS}; i++) {
    vec4 pp = gPoolPos[i];
    if (pp.w <= 0.0) continue;
    float x = length(wp.xz - pp.xz) / pp.w;
    if (x >= 1.0) continue;
    float f = mix(pow(max(0.0, 1.0 - 0.6 * x * x), ${f2(POOL_GAMMA)}) * (1.0 - smoothstep(${f2(POOL_FADE)}, 1.0, x)),
      1.0 - smoothstep(${f2(POOL_FIRM[0])}, ${f2(POOL_FIRM[1])}, x), gPoolFirm);
    float ph = gPoolK[i].y;
    float fl = 1.0 + slow + 0.02 * sin(6.28319 * 7.3 * gPoolTime + ph) + 0.015 * sin(6.28319 * 11.1 * gPoolTime + 2.0 * ph);
    float v = gPoolK[i].x * f;
    v = mix(v, min(1.0, v), gPoolFirm) * mix(fl, 1.0, smoothstep(0.8, 0.9, x)); // night vision: capped before it flickers, so all pools breathe alike
    if (v > best) best = v;
  }
#endif
  best = min(best, ${f2(POOL_CAP)});
  // the colour is the brightness's, not the light's own (poolHueAt)
  float bx = mix(max(0.6, min(1.0, sqrt(max(0.0, 1.0 - pow(min(best, 1.0), ${f5(1 / POOL_GAMMA)})) / 0.6))), 0.5 + 0.4 * clamp(1.0 - 2.0 * best, 0.0, 1.0), gPoolFirm);
  vec3 col = bx <= 0.5 ? mix(${glv(POOL_COLORS.centre)}, ${glv(POOL_COLORS.mid)}, bx / 0.5) : mix(${glv(POOL_COLORS.mid)}, ${glv(POOL_COLORS.rim)}, min(1.0, (bx - 0.5) / 0.4));
  col /= dot(col, vec3(0.2126, 0.7152, 0.0722)); // unit luminance: the tint never changes the brightness
  col = mix(col, vec3(1.0), gPoolWhite); // on green grass the amber alone reads past saturation 0.50
  return gPoolScale * (best * best * best * best + 0.4 * best) / 1.4 * col; // poolLight
}
`
/** The directional light's shadow in three's lights chunk, lifted toward 1 by `fangLiftK` (cave roofs, art 16: inside
 *  a nest whose roof is cut, the floor, walls and your hero read, moonlit at night). Exported for its test. */
export function liftDirShadow(chunk: string): string {
  return chunk.replace(/(directionalLightShadow = directionalLightShadows\[ i \];[\s\S]*?directLight\.color \*= \( directLight\.visible && receiveShadow \) \? )(getShadow\([\s\S]*?\))( : 1\.0;)/,
    '$1mix( $2, 1.0, fangLiftK )$3')
}
const SHADOWED = new WeakSet<GroundPools>()
/** Compiles buildings in the way of torch light (LS) into every material that has these pools, its clones too, or leaves it
 *  out: then the shader is the one it was before. The tables and the lights come with games/fangLight.ts LightShadows. Said
 *  once, before the first of them compiles (a match does); one that has compiled needs `needsUpdate`. Returns: is it a change? */
export function torchShadows(pools: GroundPools, on: boolean): boolean {
  if (SHADOWED.has(pools) === on) return false
  if (on) SHADOWED.add(pools); else SHADOWED.delete(pools)
  return true
}
const lsDefine = (pools: GroundPools) => (SHADOWED.has(pools) ? '#define FANG_LS\n' : '')
const lsKey = (pools: GroundPools) => (SHADOWED.has(pools) ? '|ls' : '')
/** Where three's light chunk goes over the point lights. In a match (torchShadows on) the pools stand for all of them
 *  (gPointScale 0): their share of the shader is left out, not worked out and multiplied by 0. */
export const POINTS_IF = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'
/** On Windows a browser hands the shader to Microsoft's compiler, which writes a loop of a known length out, pass by pass:
 *  seconds for the one over the lights. There its end is the last light that reaches the spot, which it can't foresee. */
const openLoop = () => (typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent) ? '#define FANG_OPEN_LOOP\n' : '')
/** Adds the pools to a lit material's shader (after its own patch): point lights x gPointScale, + the pool light;
 *  the directional shadow lifted inside a cut nest (gLift); `scale` multiplies the pool light (a building's height fade). */
function poolShader(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> }, pools: GroundPools, wp: string, scale = '1.0', own = '') {
  Object.assign(shader.uniforms, pools)
  const house = own.includes('FANG_BUILDING')
  shader.fragmentShader = own + lsDefine(pools) + openLoop() + POOL_GLSL + shader.fragmentShader
    .replace('#include <lights_fragment_begin>', `float fangLiftK = fangLiftAt(${wp});\n` + liftDirShadow(THREE.ShaderChunk.lights_fragment_begin).replace(POINTS_IF, POINTS_IF + ' && ! defined( FANG_LS )').replace(
      'getPointLightInfo( pointLight, geometryPosition, directLight );',
      'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= gPointScale;'))
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  {${!house ? '' : `
    #ifdef FANG_LS
    fangCut = 0.0; fangUp = inverseTransformDirection(nonPerturbedNormal, viewMatrix); fangStand();
    #endif`}
    // the tint colours the light but never its brightness on this surface: red light on green grass would
    // otherwise read darker than f says (the bench's rim came out at a third of its target)
    vec3 fangPl = fangPoolLight(${wp})${scale === '1.0' ? '' : ` * (${scale})`};
    float fangLr = dot(fangPl * material.diffuseColor, vec3(0.2126, 0.7152, 0.0722));
    if (fangLr > 0.0) fangPl *= dot(fangPl, vec3(0.2126, 0.7152, 0.0722)) * dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722)) / fangLr;
    reflectedLight.directDiffuse += fangPl * BRDF_Lambert(material.diffuseColor);${!house ? '' : `
    #ifdef FANG_LS
    if (fangCut > 0.0) {
      float have = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)), grain = dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722));
      float want = mix(${f5(CUT_FILL[0])}, ${f5(CUT_FILL[1])}, gPoolFirm) * pow(grain / 0.05 + 0.02, 0.15) * (0.75 + 0.25 * fangUp.y);
      reflectedLight.directDiffuse += fangCut * max(0.0, want - have) * mix(vec3(1.0), material.diffuseColor / max(grain, 0.001), 0.5);
    }
    #endif`}
  }`)
}
/** Actors in a pool get the ground's light (same falloff, colour, flicker): patches `mat` in place, once, keeping
 *  its own onBeforeCompile (the dye). Lit materials only. `fade` [y0, y1, k] (buildings, art brief 15 fix 3): above y0
 *  metres over the model's base the pool fades to k by y1 (a roof catches the warm wash on its near slope; walls and
 *  doors take it fully). The height is the model's own y (buildings stand on their base at 0). */
export type PoolFade = readonly [number, number, number]
const OWN_VERTEX = `#ifdef FANG_LS
uniform highp usampler2D gPoolCell;
flat varying vec2 vFangBox;
varying vec2 vFangFrom;
flat varying int vFangKind;
flat varying vec2 vFangOut;
varying vec3 vFangLocal;
#endif
`
const OWN_VERTEX_MAIN = `
  #ifdef FANG_LS
  {
    vec4 fangMid = vec4(0.0, 0.0, 0.0, 1.0), fangFront = vec4(0.0, 0.0, 1.0, 0.0);
    #ifdef USE_BATCHING
      fangMid = batchingMatrix * fangMid; fangFront = batchingMatrix * fangFront;
    #endif
    fangMid = modelMatrix * fangMid;
    uint fangIs = texelFetch(gPoolCell, ivec2(floor(vec2(fangMid.x, -fangMid.z) * ${f5(1 / LIGHT.cell)})) & ${LIGHT.cells - 1}, 0).z;
    vFangKind = int(fangIs & 3u);
    vFangBox = vec2(float((fangIs >> 2) & 255u), float((fangIs >> 10) & 255u)) * 0.05;
    vFangFrom = (modelMatrix * fangPw).xz - fangMid.xz;
    vFangOut = normalize((modelMatrix * fangFront).xz);
    vFangLocal = transformed;
  }
  #endif`
export function addPools(mat: THREE.Material, pools: GroundPools, fade?: PoolFade): THREE.Material {
  const m = mat as THREE.MeshStandardMaterial
  if (m.userData.fangPools || !(m as any).isMeshStandardMaterial) return mat
  m.userData.fangPools = true
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m), roof = key().includes('fang-roof') // now: later the key is the text of this very function
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    // a building's own surfaces (those with a height fade) know whose they are: LS draws a building's shadow on itself its own way
    const own = fade ? '#define FANG_BUILDING\n' + (roof ? '#define FANG_ROOF\n' : '') : ''
    shader.vertexShader = (own && lsDefine(pools) + OWN_VERTEX) + 'varying vec3 vFangPw;\nvarying float vFangPh;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 fangPw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fangPw = instanceMatrix * fangPw;
  #endif
  #ifdef USE_BATCHING
    fangPw = batchingMatrix * fangPw; // the village's buildings (one BatchedMesh per material)
  #endif
  vFangPh = transformed.y; // height over the model's base (an instance or batch places it, never lifts it)
  vFangPw = (modelMatrix * fangPw).xyz;${own && OWN_VERTEX_MAIN}`)
    shader.fragmentShader = 'varying vec3 vFangPw;\nvarying float vFangPh;\n' + shader.fragmentShader
    poolShader(shader as any, pools, 'vFangPw', fade ? `mix(1.0, ${fade[2].toFixed(3)}, smoothstep(${fade[0].toFixed(3)}, ${fade[1].toFixed(3)}, vFangPh))` : '1.0', own)
  }
  m.customProgramCacheKey = () => key() + '|pools' + (fade ? fade.join(',') : '') + lsKey(pools)
  m.needsUpdate = true
  return mat
}
/** The pool's height fade at y metres (the shader's maths). */
export function poolFadeAt(y: number, fade?: PoolFade): number {
  return fade ? 1 + (fade[2] - 1) * smooth(fade[0], fade[1], y) : 1
}

/** A colour (hex) at unit luminance, linear. */
function unitLum(hex: string): THREE.Color {
  const c = new THREE.Color(hex)
  return c.multiplyScalar(1 / Math.max(1e-4, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b))
}
/** The ground's shade floor (art 20 call 1, like VAMP_FLOOR): ground the moon (or sun) doesn't reach, under canopy
 *  or in a building's shadow, gets at least `k` / exposure of light (luminance, before tone mapping) in the moon's
 *  colour, so the forest floor reads ~`screen` at night instead of black, its texture kept (the albedo multiplies it).
 *  Lit ground is far above it, so the moonlit meadow, the sky fill (art review 4b) and the day are unchanged; ground
 *  only (trunks and branches keep the night key). `k` solved on the bench (art-work/fang/night-r2 night-forest: k 0 ->
 *  forest floor 0.041, 0.9 -> ~0.06; 0.6 and below change nothing, the sky fill already gives more). */
export const SHADE_FLOOR = { k: 0.9, screen: 0.06, color: '#9fb3d9' }
export const shadeFloorAt = (exposure: number) => SHADE_FLOOR.k / Math.max(0.05, exposure)
/** The ground's floored light, the shader's maths: `have` the light's luminance, `exposure` the frame's. */
export const flooredLight = (have: number, exposure: number) => Math.max(have, shadeFloorAt(exposure))

/** Ground variety (brief 13.2): the path and gravel layers' sizes (m a repeat) and the wet/dry roughness. */
export const LAYER_METRES = { path: 3.2, gravel: 2.6 }
export const GROUND_ROUGH = { dry: 0.92, wet: 0.55 }
let NO_LAYERS: THREE.DataTexture | null = null
/** `layers` (fangGroundLayers.groundLayers): the path (R) and gravel (G) mask over `rect` (map x0, y0, x1, y1). */
export function groundMaterial(tex: TexCache, layers?: { tex: THREE.Texture; rect: [number, number, number, number] }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: GROUND_ROUGH.dry, metalness: 0 })
  if (!layers && !NO_LAYERS) { NO_LAYERS = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); NO_LAYERS.needsUpdate = true }
  const L = layers ?? { tex: NO_LAYERS!, rect: [0, 0, 1, 1] as [number, number, number, number] }
  const pools = makePools()
  m.userData.pools = pools
  const u = {
    gD0: { value: tex.get('meadow_diff.jpg') }, gN0: { value: tex.get('meadow_nor.jpg', false) },
    gD1: { value: tex.get('forest_diff.jpg') }, gN1: { value: tex.get('forest_nor.jpg', false) },
    gD2: { value: tex.get('mud_diff.jpg') }, gN2: { value: tex.get('mud_nor.jpg', false) },
    gScale: { value: new THREE.Vector3(GROUND_METRES.meadow, GROUND_METRES.forest, GROUND_METRES.mud) },
    gD3: { value: tex.get('path_diff.jpg') }, gN3: { value: tex.get('path_nor.jpg', false) },
    gD4: { value: tex.get('gravel_diff.jpg') }, gN4: { value: tex.get('gravel_nor.jpg', false) },
    gScale2: { value: new THREE.Vector2(LAYER_METRES.path, LAYER_METRES.gravel) },
    gLayer: { value: L.tex }, gRect: { value: new THREE.Vector4(...L.rect) },
    gRough: { value: new THREE.Vector2(GROUND_ROUGH.dry, GROUND_ROUGH.wet) },
    gShadeFloor: { value: shadeFloorAt(1) }, gShadeFloorC: { value: unitLum(SHADE_FLOOR.color) },
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = 'attribute vec3 aMix;\nvarying vec3 vMix;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMix = aMix;')
    worldVaryings(shader)
    shader.fragmentShader = `varying vec3 vMix;
uniform sampler2D gD0, gN0, gD1, gN1, gD2, gN2, gD3, gN3, gD4, gN4, gLayer; uniform vec3 gScale; uniform vec2 gScale2, gRough; uniform vec4 gRect; uniform float gShadeFloor; uniform vec3 gShadeFloorC;
vec2 fangTurn(vec2 p){ return mat2(0.8, -0.6, 0.6, 0.8) * p * 0.37 + vec2(0.31, 0.77); }
` + shader.fragmentShader
      .replace('#include <map_fragment>', `
  vec2 wuv = vec2(vFangWp.x, -vFangWp.z);
  float big = fangNoise(wuv * 0.045) * 0.6 + fangNoise(wuv * 0.11) * 0.4;
  float bomb = smoothstep(0.35, 0.65, fangNoise(wuv * 0.23 + 7.0));
  vec3 w = vMix / max(0.0001, vMix.x + vMix.y + vMix.z);
  vec2 u0 = wuv / gScale.x, u1 = wuv / gScale.y, u2 = wuv / gScale.z;
  vec3 c0 = mix(texture2D(gD0, u0).rgb, texture2D(gD0, fangTurn(u0) * 2.7).rgb, bomb * 0.6);
  vec3 c1 = mix(texture2D(gD1, u1).rgb, texture2D(gD1, fangTurn(u1) * 2.7).rgb, bomb * 0.6);
  vec3 c2 = mix(texture2D(gD2, u2).rgb, texture2D(gD2, fangTurn(u2) * 2.7).rgb, bomb * 0.6);
  // path (R) and gravel (G) from the map mask: painted over the base blend (wuv.y is the map's y)
  vec2 lw = texture2D(gLayer, (wuv - gRect.xy) / (gRect.zw - gRect.xy)).rg;
  float wp = lw.r, wg = lw.g * (1.0 - lw.r), wb = 1.0 - wp - wg;
  vec2 u3 = wuv / gScale2.x, u4 = wuv / gScale2.y;
  vec3 c3 = mix(texture2D(gD3, u3).rgb, texture2D(gD3, fangTurn(u3) * 2.7).rgb, bomb * 0.6);
  vec3 c4 = mix(texture2D(gD4, u4).rgb, texture2D(gD4, fangTurn(u4) * 2.7).rgb, bomb * 0.6);
  vec3 alb = (c0 * w.x + c1 * w.y + c2 * w.z) * wb + c3 * wp + c4 * wg;
  alb *= 0.86 + 0.26 * big;
  diffuseColor.rgb *= alb;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(gRough.x, gRough.y, w.z * wb); // wet mud darker and glossier, path and meadow dry (13.2)`)
      .replace('#include <normal_fragment_maps>', `
  vec3 n0 = texture2D(gN0, u0).xyz * 2.0 - 1.0, n1 = texture2D(gN1, u1).xyz * 2.0 - 1.0, n2 = texture2D(gN2, u2).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(gN3, u3).xyz * 2.0 - 1.0, n4 = texture2D(gN4, u4).xyz * 2.0 - 1.0;
  vec3 nt = normalize((n0 * w.x + n1 * w.y + n2 * w.z) * wb + n3 * wp + n4 * wg);
  vec3 Nw = normalize(vFangWn);
  vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x);
  vec3 Bw = cross(Nw, Tw);
  vec3 nWorld = normalize(Tw * nt.x * 1.2 + Bw * nt.y * 1.2 + Nw * nt.z);
  normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`)
    poolShader(shader as any, pools, 'vFangWp', '1.0', '#define FANG_GROUND\n')
    // art 20 call 1: the shade floor, after the torch pools (a pool already above it is left alone); light only, the
    // albedo multiplies it, so the texture keeps its contrast
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `{
    vec3 fangBr = BRDF_Lambert(material.diffuseColor);
    float fangB = max(1e-4, dot(fangBr, vec3(0.2126, 0.7152, 0.0722)));
    float fangHave = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)) / fangB;
    reflectedLight.indirectDiffuse += max(0.0, gShadeFloor - fangHave) * gShadeFloorC * fangBr;
  }
  #include <aomap_fragment>`)
  }
  m.userData.shadeFloor = u.gShadeFloor
  m.customProgramCacheKey = () => 'fang-ground' + lsKey(pools)
  return m
}

/**
 * World-space triplanar photo texture (rocks, crypt stone, quarry faces): `metres` per repeat; `tint` multiplies the
 * albedo; `topMoss` > 0 blends the meadow set onto upward faces (moss and grass on top of stones).
 */
export function triplanarMaterial(tex: TexCache, diff: string, nor: string, metres: number, opts: { tint?: string; roughness?: number; topMoss?: number; key?: string; stones?: boolean; litter?: number } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: opts.roughness ?? 0.9, metalness: 0, color: opts.tint ?? '#ffffff' })
  const u = { tD: { value: tex.get(diff) }, tN: { value: tex.get(nor, false) }, tM: { value: tex.get('forest_diff.jpg') }, tScale: { value: 1 / metres }, tMoss: { value: opts.topMoss ?? 0 } }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    worldVaryings(shader)
    shader.fragmentShader = 'uniform sampler2D tD, tN, tM; uniform float tScale, tMoss;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
  vec3 Nw = normalize(vFangWn);
  vec3 bw = pow(abs(Nw), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec2 ux = vFangWp.zy * tScale, uy = vFangWp.xz * tScale, uz = vFangWp.xy * tScale;
  vec3 alb = texture2D(tD, ux).rgb * bw.x + texture2D(tD, uy).rgb * bw.y + texture2D(tD, uz).rgb * bw.z;
  float moss = tMoss * smoothstep(0.55, 0.85, Nw.y) * smoothstep(0.3, 0.6, fangNoise(vFangWp.xz * 0.9));
  alb = mix(alb, texture2D(tM, vFangWp.xz * 0.5).rgb * vec3(0.75, 0.9, 0.6), moss);
  alb *= 0.88 + 0.24 * fangNoise(vFangWp.xz * 0.21 + vFangWp.y * 0.13);${opts.stones ? STONES_GLSL : ''}${opts.litter ? LITTER_GLSL(opts.litter) : ''}
  diffuseColor.rgb *= alb;`)
      .replace('#include <normal_fragment_maps>', `
  vec3 nx = texture2D(tN, ux).xyz * 2.0 - 1.0, ny = texture2D(tN, uy).xyz * 2.0 - 1.0, nz = texture2D(tN, uz).xyz * 2.0 - 1.0;
  // UDN blend: each plane's tangent-space bump added onto the surface normal along that plane's axes
  vec3 nW = normalize(Nw + vec3(0.0, nx.y, nx.x) * bw.x + vec3(ny.x, 0.0, ny.y) * bw.y + vec3(nz.x, nz.y, 0.0) * bw.z);
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
  }
  m.name = opts.key ?? diff
  m.customProgramCacheKey = () => 'fang-tri' + (opts.stones ? '-stones' : '') + (opts.litter ? `-litter${opts.litter}` : '') // what is in the shader, not whose it is: rock and crypt share one
  return m
}
/** The root mound's leaf litter (section 19): where the vertex colour is under ~0.85 (the mound; the plate is white),
 *  the forest floor's own photo at the ground's scale (GROUND_METRES.forest) covers the up-facing earth in patches, so
 *  the bank is the forest floor heaved up, not a different, paler earth; the vertex colour then darkens it to tone. */
export const LITTER_GLSL = (k: number) => `
#ifdef USE_COLOR
  { float onMound = smoothstep(0.9, 0.8, vColor.r);
    float lit = ${k.toFixed(2)} * onMound * smoothstep(0.25, 0.7, Nw.y + 0.35 * (fangNoise(vFangWp.xz * 1.4 + 11.0) - 0.5));
    alb = mix(alb, texture2D(tM, vFangWp.xz / ${GROUND_METRES.forest.toFixed(2)}).rgb, lit); }
#endif`
/** A cave floor's stone variation (section 18 wish a): the same rock photo turned and scaled again under a patch
 *  mask (no one tiling repeat), stones lighter and darker on a ~1 m scale, a slight warm / cool shift between them. */
export const STONES_GLSL = `
  { vec2 sw = vFangWp.xz;
    vec3 alt = texture2D(tD, mat2(0.8, -0.6, 0.6, 0.8) * uy * 1.7 + 0.37).rgb;
    alb = mix(alb, alt, smoothstep(0.4, 0.7, fangNoise(sw * 0.45 + 3.0)));
    alb *= 0.8 + 0.34 * fangNoise(sw * 1.1 + 5.0);
    alb *= mix(vec3(1.04, 1.0, 0.94), vec3(0.95, 0.99, 1.05), fangNoise(sw * 0.7 + 9.0)); }`

/** UV-mapped photo material (bark, planks): repeats come from the geometry's UVs, which are in texture repeats. */
export function photoMaterial(tex: TexCache, diff: string, nor: string | null, opts: { tint?: string; roughness?: number; vertexColors?: boolean } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: tex.get(diff), normalMap: nor ? tex.get(nor, false) : null, roughness: opts.roughness ?? 0.92, metalness: 0,
    color: opts.tint ?? '#ffffff', vertexColors: opts.vertexColors ?? false,
  })
}

/**
 * Two-sided cards keep their given normals on both faces: three flips a back face's normal, which turns the far side
 * of a crown (and an impostor seen from behind) toward the ground, so it renders near black.
 */
export function cardNormals<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal ); nonPerturbedNormal = normal;')
  }
  m.customProgramCacheKey = () => 'fang-card'
  return m
}

/** The crowns' moon floor (art 20 round 2, next step; the same family as SHADE_FLOOR and VAMP_FLOOR): at night a leaf
 *  card facing the moon gets at least `k` / exposure of light (luminance, before tone mapping) in the moon's colour,
 *  weighted by how it faces the moon (`wrap`: smoothstep of N.L, wrapped: leaf cards are lit through), whatever the
 *  crown proxies' shadow says. The added light takes the leaf's brightness, not its hue (moonlight is colourless to
 *  the eye), so crown tops read as cool moonlit leaves (~`screen` sRGB luma) instead of black; undersides stay dark. Light only, the albedo multiplies it: no glow, rim, outline, light or draw call. Scaled by
 *  the look's `night` (0 by day, so the day look is untouched). `k` solved on the bench (art-work/fang/moon-crowns-r1). */
export const CROWN_FLOOR = { k: 1.7, screen: 0.065, color: '#9fb3d9', wrap: [-1.1, 0.2] as [number, number] }
export const crownFloorAt = (exposure: number, night: number) => CROWN_FLOOR.k * Math.max(0, Math.min(1, night)) / Math.max(0.05, exposure)
/** The floored light of a card (the shader's maths): `have` its light's luminance, `nl` N.L toward the moon. */
export function crownFloored(have: number, nl: number, exposure: number, night: number): number {
  return Math.max(have, crownFloorAt(exposure, night) * smooth(CROWN_FLOOR.wrap[0], CROWN_FLOOR.wrap[1], nl))
}
/** One uniform for every crown material (cloned per forest set, the uniform object is shared). */
export const CROWN_FLOOR_U = { value: 0 }
/** Called with the frame's light key (fangScene.applyLook). */
export function setCrownFloor(exposure: number, night: number) { CROWN_FLOOR_U.value = crownFloorAt(exposure, night) }

/** Leaf and needle cards: alpha cut-out, both sides, lit through (normals are set by the tree builder). */
export function foliageMaterial(tex: TexCache, card: string, tint = '#ffffff'): THREE.MeshStandardMaterial {
  const m = cardNormals(new THREE.MeshStandardMaterial({ map: tex.get(card), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: tint }))
  const prev = m.onBeforeCompile.bind(m), cc = unitLum(CROWN_FLOOR.color), [w0, w1] = CROWN_FLOOR.wrap
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    shader.uniforms.cFloor = CROWN_FLOOR_U
    shader.uniforms.cFloorC = { value: cc }
    shader.fragmentShader = 'uniform float cFloor; uniform vec3 cFloorC;\n' + shader.fragmentShader.replace('#include <aomap_fragment>', `#if NUM_DIR_LIGHTS > 0
  if (cFloor > 0.0) { // the moon floor (CROWN_FLOOR): the moon's direction is directionalLights[0] (the only one)
    vec3 fangBr = BRDF_Lambert(material.diffuseColor);
    float fangB = max(1e-4, dot(fangBr, vec3(0.2126, 0.7152, 0.0722)));
    float fangHave = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)) / fangB;
    float fangNl = smoothstep(${w0.toFixed(3)}, ${w1.toFixed(3)}, dot(normal, directionalLights[0].direction));
    // the leaf's brightness, not its hue: moonlight reads cool (autumn oak and birch go silver-blue, not orange)
    reflectedLight.indirectDiffuse += max(0.0, cFloor * fangNl - fangHave) * cFloorC * fangB;
  }
#endif
  #include <aomap_fragment>`)
  }
  m.customProgramCacheKey = () => 'fang-card-moon'
  return m
}

/**
 * Dark river/pond water (brief: deep #1e2a2c, shallows #3f4a44, reflective, never cyan): ripples are normals from a
 * moving wave sum along the flow (`uv` = metres across, metres along); shallows by the vertex colour.
 */
export function waterMaterial(): THREE.MeshStandardMaterial & { userData: { time: { value: number }; glint: { value: number } } } {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.07, metalness: 0, envMapIntensity: 1 }) as THREE.MeshStandardMaterial & { userData: { time: { value: number }; glint: { value: number } } }
  const time = { value: 0 }, glint = { value: 1 }
  m.userData.time = time
  m.userData.glint = glint // how much of the sun's / moon's direct highlight the ripples show (the sky reflection stays)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.wTime = time
    shader.uniforms.wGlint = glint
    shader.vertexShader = 'attribute vec2 aFlow;\nvarying vec2 vFlow;\nvarying vec2 vWuv;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFlow = aFlow; vWuv = uv;')
    shader.fragmentShader = 'uniform float wTime, wGlint;\nvarying vec2 vFlow;\nvarying vec2 vWuv;\n' + NOISE_GLSL + shader.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  reflectedLight.directSpecular *= wGlint;').replace('#include <normal_fragment_maps>', `
  vec2 q = vec2(vWuv.x, vWuv.y - wTime * 0.55);
  float e = 0.05;
  #define WH(p) (fangNoise((p) * vec2(1.3, 0.55)) * 0.6 + fangNoise((p) * vec2(3.1, 1.4) + 3.0) * 0.3 + fangNoise((p) * vec2(7.0, 3.3) + vec2(0.0, wTime * 0.4)) * 0.12)
  float h0 = WH(q), hu = WH(q + vec2(e, 0.0)), hv = WH(q + vec2(0.0, e));
  float du = (hu - h0) / e * 0.10, dv = (hv - h0) / e * 0.10;
  vec2 fl = normalize(vFlow); vec2 ac = vec2(fl.y, -fl.x);
  vec3 nWorld = normalize(vec3(-(du * ac.x + dv * fl.x), 1.0, -(du * ac.y + dv * fl.y)));
  normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`)
  }
  m.customProgramCacheKey = () => 'fang-water'
  return m
}

/** A torch flame: crossed quads, additive, licking upward (procedural, no light of its own: the pool lights it); its
 *  brightness flickers with its pool (poolFlicker, phase per torch in the `aPhase` attribute). */
export function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { fTime: { value: 0 }, fOn: { value: 1 } },
    vertexShader: 'attribute float aPhase; varying vec2 vUv; varying float vPhase; void main(){ vUv = uv; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE_GLSL + `uniform float fTime, fOn; varying vec2 vUv; varying float vPhase;
      void main(){
        vec2 p = vUv; float t = fTime;
        float n = fangNoise(vec2(p.x * 5.0, p.y * 3.0 - t * 4.0)) * 0.6 + fangNoise(vec2(p.x * 11.0, p.y * 7.0 - t * 7.0)) * 0.4;
        float w = (0.34 - 0.30 * p.y) * (0.75 + 0.5 * n);
        float body = smoothstep(w, w * 0.25, abs(p.x - 0.5 + (n - 0.5) * 0.12 * p.y)) * smoothstep(1.0, 0.45, p.y + n * 0.25) * smoothstep(0.0, 0.08, p.y);
        vec3 col = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.86, 0.55), smoothstep(0.35, 0.95, body) * (1.0 - p.y * 0.6));
        float fl = 1.0 + 0.03 * sin(6.28319 * 0.7 * t) + 0.02 * sin(6.28319 * 7.3 * t + vPhase) + 0.015 * sin(6.28319 * 11.1 * t + 2.0 * vPhase); // its pool's flicker (poolFlicker)
        gl_FragColor = vec4(col * body * 1.6 * fl * fOn, 1.0);
      }`,
  })
}

/** Night vision's albedo floor for vampires (step 11 task 2, art 1.4b/1.3 "never a black blob"): their cloth is near
 *  black (linear albedo ~0.006), so in the vampire's own night vision a vampire in moonlight read as a black figure
 *  (0.06 on screen). With uNvLift 1 (the night-vision grade's strength) dark albedo is lifted to d x NV_FLOOR.keep +
 *  NV_FLOOR.add, never above what it was for light albedo: skin (~0.15) is untouched, cloth goes to ~0.03, so the
 *  cloth stays darker than the pale head and hands. Albedo only: no emissive, no glow, no rim, no fresnel. */
export const NV_FLOOR = { keep: 0.5, add: 0.03 }
export type NvLiftU = { uNvLift: { value: number } }
export const nvLifted = (d: number, k: number) => Math.max(d, d + (d * NV_FLOOR.keep + NV_FLOOR.add - d) * k)
export function nvFloorShader(sh: { fragmentShader: string }) {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uNvLift;')
    .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = max(diffuseColor.rgb, mix(diffuseColor.rgb, diffuseColor.rgb * ${NV_FLOOR.keep.toFixed(3)} + vec3(${NV_FLOOR.add.toFixed(4)}), uNvLift));`)
}
export function addNvFloor(m: THREE.Material, u: NvLiftU): THREE.Material {
  if (m.userData.fangNvFloor) return m
  m.userData.fangNvFloor = true
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => { prev(sh, r); Object.assign(sh.uniforms, u); nvFloorShader(sh) }
  m.customProgramCacheKey = () => key() + '|fang-nvfloor'
  m.needsUpdate = true
  return m
}
