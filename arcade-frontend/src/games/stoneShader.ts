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

/** A copy of `m` with stone grain (or just matte, without the texture). */
export function stone(m: THREE.Material, rock: THREE.Texture | null, scale = 1.3): THREE.Material {
  const c = (m as THREE.MeshStandardMaterial).clone();
  c.roughness = 0.95; c.metalness = 0;
  if (!rock) return c;
  c.onBeforeCompile = (sh) => {
    sh.uniforms.uRock = { value: rock };
    sh.uniforms.uScale = { value: scale };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGNorm = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRock; uniform float uScale; varying vec3 vGPos; varying vec3 vGNorm;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec3 bw = pow(abs(vGNorm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 grain = texture2D(uRock, vGPos.zy * uScale).rgb * bw.x + texture2D(uRock, vGPos.xz * uScale).rgb * bw.y + texture2D(uRock, vGPos.xy * uScale).rgb * bw.z;
        float lum = dot(grain, vec3(0.299, 0.587, 0.114));
        float g0 = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 toned = mix(vec3(g0), diffuseColor.rgb, 0.72) * 0.8;
        diffuseColor.rgb = toned * (0.35 + lum * 1.45);`);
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
