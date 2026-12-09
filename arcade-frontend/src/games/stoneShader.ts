// One realistic look for the Kenney Castle Kit pieces (owner: the towers "look like a completely different art style";
// "nothing can be untextured"): the kit's flat pastel palette, toned down and matte, with real stone grain sampled
// triplanar in world space from the CC0 rock texture. Used by the baked buildings and the castles.
import * as THREE from "three";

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

/** Ownership on a building (owner: "unless you are using a shader to change the pigment slightly"): every stone
 *  program shares this one uniform, the per-channel multiplier for the owner (pigmentMul); set it before rendering a
 *  team's building. White = no shift. */
export const PIGMENT = { value: new THREE.Color(1, 1, 1) };
/** Strength of the pigment shift before the cap (brief: 0.08, max 0.10). */
export const PIGMENT_K = 0.05;
/** Hard cap on any channel's shift (art-director review of dd4e292: at K 0.05 uncapped West read mauve-brown, Bling
 *  players pink/olive). "Same grey, slightly warmer/cooler": no channel moves more than 2.5%. */
export const PIGMENT_CAP = 0.025;
/** The multiplier for colour c (linear rgb): mix(1, c / luminance(c), K), its deviation scaled down so no channel
 *  moves more than PIGMENT_CAP. Scaling keeps the luminance exactly the same. */
export function pigmentMul(c: [number, number, number], k = PIGMENT_K, cap = PIGMENT_CAP): [number, number, number] {
  const l = Math.max(1e-4, c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114);
  const d = c.map((x) => (x / l - 1) * k);
  const f = Math.min(1, cap / Math.max(1e-9, ...d.map(Math.abs)));
  return d.map((x) => 1 + x * f) as [number, number, number];
}
/** Sets the shared pigment to a team/player colour (CSS hex), or back to none. */
export function setPigment(css: string | null) {
  if (!css) { PIGMENT.value.setRGB(1, 1, 1); return; }
  const c = new THREE.Color(css); // linear
  PIGMENT.value.setRGB(...pigmentMul([c.r, c.g, c.b]));
}

/** A copy of `m` with stone grain (or just matte, without the texture). `scale`: grain repeats per world unit, or a
 *  uniform object the caller may change between renders (one shared material for many buildings). */
export function stone(m: THREE.Material, rock: THREE.Texture | null, scale: number | { value: number } = 1.3): THREE.Material {
  const c = (m as THREE.MeshStandardMaterial).clone();
  c.roughness = 0.95; c.metalness = 0;
  if (!rock) return c;
  c.onBeforeCompile = (sh) => {
    sh.uniforms.uRock = { value: rock };
    sh.uniforms.uScale = typeof scale === "number" ? { value: scale } : scale;
    sh.uniforms.uPigment = PIGMENT;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGNorm = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRock; uniform float uScale; uniform vec3 uPigment; varying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec3 bw = pow(abs(vGNorm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 grain = texture2D(uRock, vGPos.zy * uScale).rgb * bw.x + texture2D(uRock, vGPos.xz * uScale).rgb * bw.y + texture2D(uRock, vGPos.xy * uScale).rgb * bw.z;
        float lum = dot(grain, vec3(0.299, 0.587, 0.114));
        float g0 = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 toned = mix(vec3(g0), diffuseColor.rgb, 0.03) * 0.8; // neutral grey stone: 3% of the kit's hue (art-director: walls read beige next to the paving) (owner: "all of the buildings are brown")
        diffuseColor.rgb = toned * (0.35 + lum * 1.45);
        diffuseColor.rgb *= uPigment; // the owner's slight, capped shift (pigmentMul)`);
  };
  c.customProgramCacheKey = () => "stone";
  return c;
}

/** Every mesh under `root` gets the stone look. */
export function stoneAll(root: THREE.Object3D, rock: THREE.Texture | null, scale = 1.3) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => stone(x, rock, scale)) : stone(m.material, rock, scale);
  });
}
