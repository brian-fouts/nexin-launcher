// Nexin Siege: everything the page draws of a match but the HUD: the map (siegeMapArt.ts), the soldiers (siegeCrowd.ts),
// shots, marks and flags. The game hands over what it knows each frame, in the map's own metres and angles (x east,
// y south, a = atan2(vy, vx)), and this draws it: no rule of the game is here. docs/art/nexin-siege.md, budget in
// docs/tech/nexin-siege.md F. Loaded only when a match opens (siegeFiles.ts).
import * as THREE from "three";
import { artUrl } from "../artVersion";
import { SiegeLight, aimCamera, loadKit, type KitMaterials } from "./siegeKit";
import { MATS, type Kit } from "./siegeKitGeometry";
import { buildMap, type MapPicture } from "./siegeMapArt";

/** m: the map is cut in squares this big, so only what the camera (or the sun's shadow box) sees is drawn */
export const PIECE = 20;
/** One mesh per material per square. */
export function pieces(kit: Kit, m: KitMaterials, size = PIECE): THREE.Group {
  const out = new THREE.Group();
  for (const k of MATS) {
    const t = kit[k], at = new Map<string, number[]>();
    for (let i = 0; i < t.pos.length; i += 9) {
      const key = `${Math.floor((t.pos[i] + t.pos[i + 3] + t.pos[i + 6]) / 3 / size)},${Math.floor((t.pos[i + 2] + t.pos[i + 5] + t.pos[i + 8]) / 3 / size)}`;
      const l = at.get(key); if (l) l.push(i); else at.set(key, [i]);
    }
    for (const [, list] of at) {
      const g = new THREE.BufferGeometry();
      for (const [name, a, n] of [["position", t.pos, 3], ["normal", t.nor, 3], ["uv", t.uv, 2], ["color", t.col, 3]] as const) {
        const to = new Float32Array(list.length * 3 * n); let o = 0;
        for (const i of list) { const s = (i / 9) * 3 * n; for (let j = 0; j < 3 * n; j++) to[o++] = a[s + j]; }
        g.setAttribute(name, new THREE.BufferAttribute(to, n));
      }
      g.computeBoundingSphere();
      const o = new THREE.Mesh(g, m[k]); o.name = k; o.receiveShadow = k !== "glow"; o.castShadow = k === "steel" || k === "ground"; o.matrixAutoUpdate = false; out.add(o);
    }
  }
  return out;
}

export class SiegeScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera();
  readonly light: SiegeLight;
  readonly land: THREE.Group;
  constructor(map: MapPicture, readonly kit: KitMaterials) {
    this.scene.background = new THREE.Color("#4a3e34");
    this.light = new SiegeLight(this.scene, 24);
    this.land = pieces(buildMap(map), kit);
    this.scene.add(this.land);
  }
  /** the camera over (x, y) for a view of w by h pixels at `px` pixels a metre */
  look(x: number, y: number, w: number, h: number, px: number): void { this.light.follow(x, y); aimCamera(this.camera, x, y, w, h, px); }
}
/** The ground is seen at two sizes and turns at once, so nobody sees its ten-metre tile come round again. */
export function breakUp(m: THREE.Material): void {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#ifdef USE_MAP
  vec2 gA = vMapUv, gB = mat2(.78, .62, -.62, .78) * vMapUv * .63 + .37;
  float gW = clamp(.5 + .55 * sin(vMapUv.x * 2.9 + 1.3 * sin(vMapUv.y * 1.7)) * sin(vMapUv.y * 2.3 + 1.1 * sin(vMapUv.x * 1.9)), .22, .78);
  vec3 gC = mix(texture2D(map, gA).rgb, texture2D(map, gB).rgb, gW), gS = mix(textureLod(map, gA, 5.).rgb, textureLod(map, gB, 5.).rgb, gW), gM = textureLod(map, gA, 12.).rgb;
  diffuseColor.rgb *= gC * mix(vec3(1.), gM / max(gS, vec3(.01)), .6); // its own big dark blots mostly taken out
#endif`);
  };
  m.customProgramCacheKey = () => "siege-ground";
}
export async function loadSiegeKit(): Promise<KitMaterials> { const k = await loadKit(artUrl); breakUp(k.ground); return k; }
