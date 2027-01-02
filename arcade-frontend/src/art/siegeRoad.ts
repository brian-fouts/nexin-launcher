// Nexin Siege: the dirt roads of a large map (docs/arcade/nexin-siege.md, "The larger map as built"). Painted into the ground by its own
// shader from one small picture of how far the nearest road is, so they cost no triangles.
import * as THREE from "three";
import { offRoad, type Roads } from "../games/siegeMapLogic";

/** m: how far the picture knows of a road; its points on a metre */
export const FAR_OFF = 4, FINE = 2;

/** One byte for each half metre: 255 on the middle of a road, 0 from FAR_OFF on. */
export function roadPicture(roads: Roads, size: number): Uint8Array {
  const n = size * FINE, out = new Uint8Array(n * n);
  for (const r of roads) for (let i = 1; i < r.length; i++) {
    const one = [[r[i - 1], r[i]]], lo = (k: number) => Math.max(0, Math.floor((Math.min(r[i - 1][k], r[i][k]) - FAR_OFF) * FINE)), hi = (k: number) => Math.min(n - 1, Math.ceil((Math.max(r[i - 1][k], r[i][k]) + FAR_OFF) * FINE));
    for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) {
      const v = Math.round(255 * (1 - offRoad(one, (x + 0.5) / FINE, (y + 0.5) / FINE) / FAR_OFF));
      if (v > out[y * n + x]) out[y * n + x] = v;
    }
  }
  return out;
}

const picture = (a: Uint8Array, n: number): THREE.DataTexture => { const t = new THREE.DataTexture(a, n, n, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
const none = picture(new Uint8Array(1), 1), uRoad = { value: none as THREE.Texture }, uRoadM = { value: 1 };

/** The ground shows the roads of this map from now on; none when it has none. */
export function showRoads(roads: Roads | undefined, size: number): void {
  if (uRoad.value !== none) uRoad.value.dispose();
  uRoad.value = roads?.length ? picture(roadPicture(roads, size), size * FINE) : none; uRoadM.value = size;
}

/** What the ground's shader needs for it: pale trodden dust with a ragged edge, and two darker wheel lines; on flat ground only. */
export function roads(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }): void {
  s.uniforms.uRoad = uRoad; s.uniforms.uRoadM = uRoadM;
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoadW;").replace("#include <project_vertex>", "#include <project_vertex>\n vRoadW = (modelMatrix * vec4(transformed, 1.)).xyz;");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uRoad; uniform float uRoadM; varying vec3 vRoadW;")
    .replace("#include <color_fragment>", `#include <color_fragment>
  vec2 rP = vRoadW.xz; float rD = ${FAR_OFF.toFixed(1)} * (1. - texture2D(uRoad, rP / uRoadM).r);
  if (rD < 3. && vRoadW.y < .02) {
    float rN = sin(rP.x * 1.9 + 1.7 * sin(rP.y * 1.3)) * sin(rP.y * 2.3 + 1.4 * sin(rP.x * 1.1)), rK = 1. - smoothstep(1.35, 2.25, rD + .3 * rN);
    float rT = smoothstep(.34, .12, abs(rD - .8 + .07 * rN)) * (.75 + .25 * rN);
    diffuseColor.rgb *= mix(vec3(1.), vec3(1.8, 1.75, 1.66) * (1. - .36 * rT), rK);
  }`);
}
