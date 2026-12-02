// Realistic ground: photo-scanned CC0 textures (public/textures, tools/art/fetch.py) blended by a painted mask
// (textures.ts paintMask). Each surface is tiled in metres, sampled at two scales and rotated to hide repetition.
import * as THREE from "three";

export const SURFACES = ["grass", "road", "bank", "forest"] as const;
export type Surface = (typeof SURFACES)[number];
/** Metres one texture tile covers. */
export const TILE_M: Record<Surface, number> = { grass: 7, road: 5, bank: 6, forest: 6 };

export function textureUrl(surface: Surface, kind: "color" | "normal"): string {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  return `${base}textures/${surface}_${kind}.jpg`;
}

/**
 * A MeshStandardMaterial whose colour and normal come from the four surfaces. `size` = metres the mesh's 0..1 uv spans.
 * `mask` null = all grass (the far ground outside the playable square).
 */
export function groundMaterial(mask: THREE.Texture | null, size: number, maxAnisotropy: number): THREE.MeshStandardMaterial {
  const loader = new THREE.TextureLoader();
  const load = (s: Surface, k: "color" | "normal") => {
    const t = loader.load(textureUrl(s, k));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAnisotropy;
    if (k === "color") t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const maskTex = mask ?? blank;
  const mat = new THREE.MeshStandardMaterial({ map: maskTex, normalMap: load("grass", "normal"), roughness: 0.93, metalness: 0 });
  const uniforms: Record<string, THREE.IUniform> = { uSize: { value: size } };
  for (const s of SURFACES) {
    uniforms[`c_${s}`] = { value: load(s, "color") };
    uniforms[`n_${s}`] = { value: load(s, "normal") };
    uniforms[`k_${s}`] = { value: size / TILE_M[s] };
  }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const decl = SURFACES.map((s) => `uniform sampler2D c_${s}; uniform sampler2D n_${s}; uniform float k_${s};`).join("\n");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_pars_fragment>", `#include <map_pars_fragment>
${decl}
uniform float uSize;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
}
// Two scales of the same texture, mixed by low-frequency noise: no visible grid of repeats.
vec4 gSample(sampler2D t, vec2 uv, float m) {
  vec2 a = uv;
  vec2 b = mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.43 + 0.37;
  return mix(texture2D(t, a), texture2D(t, b), smoothstep(0.3, 0.7, m));
}
vec4 gWeights(vec2 uv) {
  vec3 m = texture2D(map, uv).rgb;
  float road = m.r, bank = m.g * (1.0 - road), forest = m.b * (1.0 - road) * (1.0 - bank);
  return vec4(max(0.0, 1.0 - road - bank - forest), road, bank, forest);
}`)
      .replace("#include <map_fragment>", `
vec4 gw = gWeights(vMapUv);
float gm = gNoise(vMapUv * uSize * 0.035);
vec3 gc = gw.x * gSample(c_grass, vMapUv * k_grass, gm).rgb + gw.y * gSample(c_road, vMapUv * k_road, gm).rgb
        + gw.z * gSample(c_bank, vMapUv * k_bank, gm).rgb + gw.w * gSample(c_forest, vMapUv * k_forest, gm).rgb;
// Large-scale tonal variation, as real fields have (sunnier and lusher patches).
gc *= 0.86 + 0.28 * gNoise(vMapUv * uSize * 0.012 + 7.0);
diffuseColor.rgb *= gc;`)
      .replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", `
vec4 nw = gWeights(vMapUv);
float nm = gNoise(vMapUv * uSize * 0.035);
vec3 mapN = (nw.x * gSample(n_grass, vMapUv * k_grass, nm).xyz + nw.y * gSample(n_road, vMapUv * k_road, nm).xyz
           + nw.z * gSample(n_bank, vMapUv * k_bank, nm).xyz + nw.w * gSample(n_forest, vMapUv * k_forest, nm).xyz) * 2.0 - 1.0;`);
  };
  mat.customProgramCacheKey = () => "nexin-ground";
  return mat;
}
