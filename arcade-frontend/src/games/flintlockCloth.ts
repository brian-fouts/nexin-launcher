// The flag rooms' cloth material (art-director step 6 fix 1): the team dye times a greyscale wool weave + fold texture
// (Poly Haven poly_wool_herringbone, CC0), undyed wool trim, and the flag's pole in dark weathered wood (the mantlets'
// planks grain, sampled around the pole). One material per team, shared by the base flags, the banners and the carried
// flag. Classification and UVs: flintlockClothLogic.ts.
import * as THREE from "three";
import { bannerKinds, CLOTH_DESAT, clothUvs, flagKinds, TRIM_SRGB, WOOD_SRGB } from "./flintlockClothLogic";

/** Gives a kit flag or banner its `aCloth` kind and `aClothUv` attributes. */
export function clothAttrs(geo: THREE.BufferGeometry, piece: "flag" | "banner") {
  const p = geo.getAttribute("position").array as Float32Array, uv = geo.getAttribute("uv").array as Float32Array;
  geo.setAttribute("aCloth", new THREE.BufferAttribute(piece === "flag" ? flagKinds(p) : bannerKinds(p, uv), 1));
  geo.setAttribute("aClothUv", new THREE.BufferAttribute(clothUvs(p), 2));
}

/** Team `team`'s cloth material. `wool`: the weave texture, stored linear (a plain multiplier, no sRGB decode). */
export function clothMaterial(dye: string, team: number, wool: THREE.Texture, wood: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWool = { value: wool };
    sh.uniforms.uWood = { value: wood };
    sh.uniforms.uDye = { value: new THREE.Color(dye) };
    sh.uniforms.uTrim = { value: new THREE.Color(TRIM_SRGB) };
    sh.uniforms.uWoodC = { value: new THREE.Color(WOOD_SRGB) };
    sh.uniforms.uDesat = { value: CLOTH_DESAT[team] ?? 0 };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCloth; attribute vec2 aClothUv; varying float vCloth; varying vec2 vCUv; varying vec3 vOPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCloth = aCloth; vCUv = aClothUv; vOPos = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uWool; uniform sampler2D uWood; uniform vec3 uDye; uniform vec3 uTrim; uniform vec3 uWoodC; uniform float uDesat; varying float vCloth; varying vec2 vCUv; varying vec3 vOPos;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float wool = texture2D(uWool, vCUv).r;
        vec3 dyed = uDye * wool;
        dyed = mix(dyed, vec3(dot(dyed, vec3(0.2126, 0.7152, 0.0722))), uDesat * (0.5 + 0.5 * smoothstep(0.6, 1.0, wool))); // wool, not plastic: the brightest folds most
        vec3 trim = uTrim * wool;
        vec3 grain = texture2D(uWood, vec2(vOPos.y * 2.5, atan(vOPos.z, vOPos.x) * 0.08)).rgb; // the planks' grain runs up the pole
        vec3 wood = uWoodC * (0.3 + 1.4 * dot(grain, vec3(0.299, 0.587, 0.114)));
        diffuseColor.rgb = vCloth < 0.5 ? wood : vCloth < 1.5 ? trim : dyed;`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vCloth < 0.5 ? 0.82 : 0.95;");
  };
  m.customProgramCacheKey = () => "ff-cloth";
  return m;
}
