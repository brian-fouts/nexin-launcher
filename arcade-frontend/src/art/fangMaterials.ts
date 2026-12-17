// Of Fire and Fang materials for the Terrain page: CC0 photo textures (Poly Haven, ambientCG; credits in
// public/art-textures/fang/CREDITS.txt and /credits) at their true world scale. The ground blends three sets by
// weight with world-space UVs and macro variation (no grid shows); rocks, stone and quarry faces use world-space
// triplanar mapping, so nothing stretches. Loaded only on the Terrain page.
import * as THREE from 'three'
import { GROUND_METRES } from './fangLogic'

export const FANG_TEX = '/art-textures/fang/'

export class TexCache {
  private loader = new THREE.TextureLoader()
  private all = new Map<string, THREE.Texture>()
  private loads: Promise<unknown>[] = []
  /** Resolves when every texture asked for so far has arrived (or failed: a missing one must not hang the page). */
  ready(): Promise<unknown> { return Promise.all(this.loads) }
  get(name: string, srgb = true): THREE.Texture {
    const key = name + (srgb ? '' : ':lin')
    let t = this.all.get(key)
    if (!t) {
      let done: (v?: unknown) => void = () => {}
      this.loads.push(new Promise((res) => { done = res }))
      t = this.loader.load(FANG_TEX + name, () => done(), undefined, () => done())
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 8
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      this.all.set(key, t)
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
/** Torch pools drawn on the ground itself in the human view (verifier 6a): the server's pool shape 1 - 0.6 (d/R)^2 out
 *  to R, then gone by R (a short smoothstep from 0.94 R), so the drawn edge IS the detection edge. Up to GROUND_POOLS
 *  lit lights; the point lights then leave the ground alone (gPointScale 0) and light only what stands on it. */
export const GROUND_POOLS = 24
export const GROUND_POOL_EDGE = 0.94
/** The ground pool's shape at d / R = x (the shader's maths): 1 - 0.6 x^2, faded out over [GROUND_POOL_EDGE, 1]. */
export function groundPoolShape(x: number): number {
  const t = Math.min(1, Math.max(0, (x - GROUND_POOL_EDGE) / (1 - GROUND_POOL_EDGE)))
  return Math.max(0, 1 - 0.6 * x * x) * (1 - t * t * (3 - 2 * t))
}
export interface GroundPools { gPoolPos: { value: THREE.Vector4[] }; gPoolCol: { value: THREE.Vector3[] }; gPointScale: { value: number } }

export function groundMaterial(tex: TexCache): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 })
  const pools: GroundPools = {
    gPoolPos: { value: Array.from({ length: GROUND_POOLS }, () => new THREE.Vector4(0, 0, 0, 0)) }, // xyz world, w = R (0 off)
    gPoolCol: { value: Array.from({ length: GROUND_POOLS }, () => new THREE.Vector3()) }, // linear colour x irradiance at the centre
    gPointScale: { value: 1 },
  }
  m.userData.pools = pools
  const u = {
    ...pools,
    gD0: { value: tex.get('meadow_diff.jpg') }, gN0: { value: tex.get('meadow_nor.jpg', false) },
    gD1: { value: tex.get('forest_diff.jpg') }, gN1: { value: tex.get('forest_nor.jpg', false) },
    gD2: { value: tex.get('mud_diff.jpg') }, gN2: { value: tex.get('mud_nor.jpg', false) },
    gScale: { value: new THREE.Vector3(GROUND_METRES.meadow, GROUND_METRES.forest, GROUND_METRES.mud) },
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = 'attribute vec3 aMix;\nvarying vec3 vMix;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMix = aMix;')
    worldVaryings(shader)
    shader.fragmentShader = `varying vec3 vMix;
uniform sampler2D gD0, gN0, gD1, gN1, gD2, gN2; uniform vec3 gScale;
uniform vec4 gPoolPos[${GROUND_POOLS}]; uniform vec3 gPoolCol[${GROUND_POOLS}]; uniform float gPointScale;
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
  vec3 alb = c0 * w.x + c1 * w.y + c2 * w.z;
  alb *= 0.86 + 0.26 * big;
  diffuseColor.rgb *= alb;`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getPointLightInfo( pointLight, geometryPosition, directLight );',
        'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= gPointScale;'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  vec3 fangPool = vec3(0.0);
  for (int i = 0; i < ${GROUND_POOLS}; i++) {
    vec4 pp = gPoolPos[i];
    if (pp.w <= 0.0) continue;
    float x = length(vFangWp.xz - pp.xz) / pp.w;
    float t = clamp((x - ${GROUND_POOL_EDGE.toFixed(2)}) / ${(1 - GROUND_POOL_EDGE).toFixed(2)}, 0.0, 1.0);
    fangPool = max(fangPool, gPoolCol[i] * max(0.0, 1.0 - 0.6 * x * x) * (1.0 - t * t * (3.0 - 2.0 * t)));
  }
  reflectedLight.directDiffuse += fangPool * BRDF_Lambert(material.diffuseColor);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.72, w.z * 0.6);`)
      .replace('#include <normal_fragment_maps>', `
  vec3 n0 = texture2D(gN0, u0).xyz * 2.0 - 1.0, n1 = texture2D(gN1, u1).xyz * 2.0 - 1.0, n2 = texture2D(gN2, u2).xyz * 2.0 - 1.0;
  vec3 nt = normalize(n0 * w.x + n1 * w.y + n2 * w.z);
  vec3 Nw = normalize(vFangWn);
  vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x);
  vec3 Bw = cross(Nw, Tw);
  vec3 nWorld = normalize(Tw * nt.x * 1.2 + Bw * nt.y * 1.2 + Nw * nt.z);
  normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`)
  }
  m.customProgramCacheKey = () => 'fang-ground'
  return m
}

/**
 * World-space triplanar photo texture (rocks, crypt stone, quarry faces): `metres` per repeat; `tint` multiplies the
 * albedo; `topMoss` > 0 blends the meadow set onto upward faces (moss and grass on top of stones).
 */
export function triplanarMaterial(tex: TexCache, diff: string, nor: string, metres: number, opts: { tint?: string; roughness?: number; topMoss?: number; key?: string } = {}): THREE.MeshStandardMaterial {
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
  alb *= 0.88 + 0.24 * fangNoise(vFangWp.xz * 0.21 + vFangWp.y * 0.13);
  diffuseColor.rgb *= alb;`)
      .replace('#include <normal_fragment_maps>', `
  vec3 nx = texture2D(tN, ux).xyz * 2.0 - 1.0, ny = texture2D(tN, uy).xyz * 2.0 - 1.0, nz = texture2D(tN, uz).xyz * 2.0 - 1.0;
  // UDN blend: each plane's tangent-space bump added onto the surface normal along that plane's axes
  vec3 nW = normalize(Nw + vec3(0.0, nx.y, nx.x) * bw.x + vec3(ny.x, 0.0, ny.y) * bw.y + vec3(nz.x, nz.y, 0.0) * bw.z);
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
  }
  m.customProgramCacheKey = () => 'fang-tri-' + (opts.key ?? diff)
  return m
}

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

/** Leaf and needle cards: alpha cut-out, both sides, lit through (normals are set by the tree builder). */
export function foliageMaterial(tex: TexCache, card: string, tint = '#ffffff'): THREE.MeshStandardMaterial {
  return cardNormals(new THREE.MeshStandardMaterial({ map: tex.get(card), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: tint }))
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

/** A torch flame: crossed quads, additive, licking upward (procedural, no light of its own: the pool lights it). */
export function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { fTime: { value: 0 }, fOn: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE_GLSL + `uniform float fTime, fOn; varying vec2 vUv;
      void main(){
        vec2 p = vUv; float t = fTime;
        float n = fangNoise(vec2(p.x * 5.0, p.y * 3.0 - t * 4.0)) * 0.6 + fangNoise(vec2(p.x * 11.0, p.y * 7.0 - t * 7.0)) * 0.4;
        float w = (0.34 - 0.30 * p.y) * (0.75 + 0.5 * n);
        float body = smoothstep(w, w * 0.25, abs(p.x - 0.5 + (n - 0.5) * 0.12 * p.y)) * smoothstep(1.0, 0.45, p.y + n * 0.25) * smoothstep(0.0, 0.08, p.y);
        vec3 col = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.86, 0.55), smoothstep(0.35, 0.95, body) * (1.0 - p.y * 0.6));
        gl_FragColor = vec4(col * body * 1.6 * fOn, 1.0);
      }`,
  })
}
