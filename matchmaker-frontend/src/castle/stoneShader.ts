// One realistic look for the Kenney Castle Kit pieces (owner: the towers "look like a completely different art style";
// "nothing can be untextured"): the kit's flat pastel palette, toned down and matte, with real stone grain sampled
// triplanar in world space from the CC0 rock texture. Used by the baked buildings and the castles. Ownership (owner
// 2026-12-09: "features of the buildings should contain that color. mostly rooftops and trim - NOT stone"): the
// painted parts (aPaint = 1: roofs, flags, doors, wooden trim) take the player's colour; stone stays grey.
import * as THREE from "three";
import { GILT_SRGB, GOLD_SRGB, IRON_SRGB, isPaintUV } from "./castleBuildingsLogic";

let rockP: Promise<THREE.Texture> | null = null;
/** The CC0 rock texture, loaded once, repeating. */
export function loadRock(): Promise<THREE.Texture> {
  rockP ??= new THREE.TextureLoader().loadAsync("/art-textures/ice/rock_color.jpg").then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  return rockP;
}

/** The owner's colour on the painted parts: one uniform every stone program shares (no material per building, player
 *  or team); set it before rendering a player's building or a side's castle. */
export const PLAYER = { value: new THREE.Color(1, 1, 1) };
/** Sets the shared player colour (CSS hex; three.js converts it to linear), or back to white. */
export function setPlayer(css: string | null) {
  PLAYER.value.set(css ?? "#ffffff");
}
/** Painted parts are matte painted tile/cloth (brief: roughness 0.75), stone 0.95. */
export const PAINT_ROUGHNESS = 0.75;
/** The Bank's gold (aPaint = GOLD_PAINT): its colour (three.js converts the sRGB to linear) and a little sheen. */
export const GOLD = { value: new THREE.Color(GOLD_SRGB) };
export const GOLD_ROUGHNESS = 0.45;
/** The level tier pieces' dark iron and gilt (aPaint IRON_PAINT 3 / GILT_PAINT 4; docs/art/castle-levels.md). */
export const IRON = { value: new THREE.Color(IRON_SRGB) }, GILT = { value: new THREE.Color(GILT_SRGB) };
export const IRON_ROUGHNESS = 0.6, GILT_ROUGHNESS = 0.35;

/** Gives `geo` its `aPaint` attribute (1 on the kit's roof-blue and timber texels, 0 elsewhere: isPaintUV), once. A
 *  geometry without one renders as stone everywhere (WebGL's default attribute value is 0). */
export function paintAttr(geo: THREE.BufferGeometry, kit = true): THREE.BufferAttribute {
  const have = geo.getAttribute("aPaint") as THREE.BufferAttribute | undefined;
  if (have) return have;
  const uv = geo.getAttribute("uv"), n = geo.getAttribute("position").count, a = new Float32Array(n);
  if (uv && kit) for (let i = 0; i < n; i++) a[i] = isPaintUV(uv.getX(i), uv.getY(i)) ? 1 : 0;
  const attr = new THREE.BufferAttribute(a, 1);
  geo.setAttribute("aPaint", attr);
  return attr;
}

/** A copy of `m` with stone grain (or just matte, without the texture). `scale`: grain repeats per world unit, or a
 *  uniform object the caller may change between renders (one shared material for many buildings). `player`: the
 *  painted parts' colour (the shared PLAYER by default; a live scene with both sides at once, e.g. the Catapult
 *  Wagons, passes one per side). */
export function stone(m: THREE.Material, rock: THREE.Texture | null, scale: number | { value: number } = 1.3,
  player: { value: THREE.Color } = PLAYER): THREE.Material {
  // only lit (standard/physical) materials: the patch reads objectNormal and roughnessFactor, which an unlit
  // MeshBasicMaterial's program doesn't declare (verifier 2026-12-10: the castle's crack material failed to compile,
  // "'objectNormal' : undeclared identifier", and the cracks never drew)
  if (!isStoneable(m)) return m;
  const c = (m as THREE.MeshStandardMaterial).clone();
  c.roughness = 0.95; c.metalness = 0;
  if (!rock) return c;
  c.onBeforeCompile = (sh) => {
    sh.uniforms.uRock = { value: rock };
    sh.uniforms.uScale = typeof scale === "number" ? { value: scale } : scale;
    sh.uniforms.uPlayer = player;
    sh.uniforms.uGold = GOLD;
    sh.uniforms.uIron = IRON;
    sh.uniforms.uGilt = GILT;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPaint; varying float vPaint; varying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPaint = aPaint; vGPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGNorm = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRock; uniform float uScale; uniform vec3 uPlayer; uniform vec3 uGold; uniform vec3 uIron; uniform vec3 uGilt; varying float vPaint; varying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec3 bw = pow(abs(vGNorm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 grain = texture2D(uRock, vGPos.zy * uScale).rgb * bw.x + texture2D(uRock, vGPos.xz * uScale).rgb * bw.y + texture2D(uRock, vGPos.xy * uScale).rgb * bw.z;
        float lum = dot(grain, vec3(0.299, 0.587, 0.114));
        float g0 = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float gold = step(1.5, vPaint) - step(2.5, vPaint); // aPaint = GOLD_PAINT: the Bank's coin and gold heaps, never the player's colour
        float iron = step(2.5, vPaint) - step(3.5, vPaint); // IRON_PAINT: tier bands, caps, poles, shield rims
        float gilt = step(3.5, vPaint); // GILT_PAINT: the L10 finial, ridge, caps and rim
        float paint = step(0.5, vPaint) - step(1.5, vPaint);
        vec3 toned = mix(vec3(g0), diffuseColor.rgb, 0.03) * 0.8; // neutral grey stone: 3% of the kit's hue (art-director: walls read beige next to the paving) (owner: "all of the buildings are brown")
        vec3 stoneC = toned * (0.35 + lum * 1.45);
        vec3 paintC = uPlayer * mix(1.0, 0.35 + lum * 1.45, 0.5); // the player's colour, the grain at half strength
        diffuseColor.rgb = mix(stoneC, paintC, paint);
        diffuseColor.rgb = mix(diffuseColor.rgb, uGold * mix(1.0, 0.35 + lum * 1.45, 0.25), gold);
        diffuseColor.rgb = mix(diffuseColor.rgb, uIron * mix(1.0, 0.35 + lum * 1.45, 0.35), iron); // a little grain: forged, not plastic
        diffuseColor.rgb = mix(diffuseColor.rgb, uGilt * mix(1.0, 0.35 + lum * 1.45, 0.2), gilt);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${PAINT_ROUGHNESS.toFixed(2)}, step(0.5, vPaint));
        roughnessFactor = mix(roughnessFactor, ${GOLD_ROUGHNESS.toFixed(2)}, step(1.5, vPaint));
        roughnessFactor = mix(roughnessFactor, ${IRON_ROUGHNESS.toFixed(2)}, step(2.5, vPaint));
        roughnessFactor = mix(roughnessFactor, ${GILT_ROUGHNESS.toFixed(2)}, step(3.5, vPaint));`);
  };
  c.customProgramCacheKey = () => "stone-paint";
  return c;
}

/** Whether `m` takes the stone patch: MeshStandardMaterial and its subclasses (MeshPhysicalMaterial) only. */
export function isStoneable(m: THREE.Material): boolean {
  return !!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial;
}

/** Every mesh under `root` gets the stone look (and its painted parts marked). */
export function stoneAll(root: THREE.Object3D, rock: THREE.Texture | null, scale = 1.3) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // only the kit's colour-mapped pieces have paint cells; a hand-made plinth, box or cylinder has generic uvs
    // (its top cap would read as a painted courtyard: art-director round 1), so it is all stone
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (!mats.some(isStoneable)) return; // unlit pieces (the cracks) keep their own material
    paintAttr(m.geometry, mats.some((x) => !!(x as THREE.MeshStandardMaterial).map));
    m.material = Array.isArray(m.material) ? m.material.map((x) => stone(x, rock, scale)) : stone(m.material, rock, scale);
  });
}
