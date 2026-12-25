// Nexin Nebula's one surface material (docs/art/nexin-nebula.md): worn steel, dark plate and chipped team paint, lit by
// one key light. The textures are top views of high models (tools/nebula/kit.py), so the normals are stored in the
// model's own space and the light stays at the upper left of the screen at every heading. Team paint is a mask, not a
// texture set: one ship model serves four teams.
import { Color, MeshStandardMaterial, SRGBColorSpace, TextureLoader, Vector4, type Texture } from "three";

/** Team colours and emblems (guide "Team colors"): paint, lamps, shots and minimap all read these. */
export const NEBULA_TEAMS = [
  { name: "Blue", color: "#3d86ff", emblem: "disc" },
  { name: "Orange", color: "#ff7a1a", emblem: "triangle" },
  { name: "Yellow", color: "#fff39a", emblem: "square" },
  { name: "Green", color: "#2fbf71", emblem: "diamond" },
] as const;
/** The lamps of a station nobody holds. */
export const NEUTRAL = "#8f979c";
/** `team` 0-3, or -1 for nobody. */
export const teamColor = (team: number) => (team >= 0 ? NEBULA_TEAMS[team % 4].color : NEUTRAL);

export interface SheetMaps { a: Texture; n: Texture; d: Texture; e: Texture; m?: Texture }

export async function loadSheet(name: string, painted: boolean): Promise<SheetMaps> {
  const loader = new TextureLoader();
  const one = async (k: string) => {
    const t = await loader.loadAsync(`/art-textures/nebula/${name}_${k}.webp`);
    t.flipY = false; t.anisotropy = 4;
    if (k === "a") t.colorSpace = SRGBColorSpace;
    return t;
  };
  const [a, n, d, e, m] = await Promise.all([one("a"), one("n"), one("d"), one("e"), painted ? one("m") : undefined]);
  return { a: a!, n: n!, d: d!, e: e!, m };
}

export interface NebulaUniforms {
  uTeam: { value: Color };   // paint and lamps
  uSel: { value: Vector4 };  // which paint mask: one of the four teams
  uLamp: { value: number };  // team lamps, 0 off .. 1
  uPower: { value: number }; // lit windows, 0 off .. 1
  uBurn: { value: number };  // 0 clean .. 1 charred, in the order the sheet gives
  uScar: { value: number };  // how much of the charring shows, 1 = all of it (a captured station is made whole)
  uGone: { value: number };  // a piece burning away, 0 whole .. 1 gone
  uGrain: { value: number }; // how fine it burns away: 0.35 a ship, 0.12 a station arm
  uFlash: { value: number }; // hit flash, 0..1
  uShield: { value: number };// skin-tight shimmer (launch protection), 0..1
  uTime: { value: number };
  uClip: { value: number };  // model x below this isn't drawn (an arm still inside its cowl)
}
export type NebulaMaterial = MeshStandardMaterial & { u: NebulaUniforms };

export function nebulaMaterial(maps: SheetMaps): NebulaMaterial {
  const painted = !!maps.m;
  const mat = new MeshStandardMaterial({ map: maps.a, roughness: 1, metalness: 1 }) as NebulaMaterial;
  mat.envMapIntensity = 1;
  const u: NebulaUniforms = { uTeam: { value: new Color(NEUTRAL) }, uSel: { value: new Vector4(1, 0, 0, 0) }, uLamp: { value: 0 },
    uPower: { value: 0 }, uBurn: { value: 0 }, uScar: { value: 1 }, uGone: { value: 0 }, uGrain: { value: 0.35 }, uFlash: { value: 0 }, uShield: { value: 0 }, uTime: { value: 0 }, uClip: { value: -1e4 } };
  mat.u = u;
  mat.customProgramCacheKey = () => `nebula${painted ? "P" : ""}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { tN: { value: maps.n }, tD: { value: maps.d }, tE: { value: maps.e } }, painted ? { tM: { value: maps.m } } : {});
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vObj;
        uniform mat3 normalMatrix;
        uniform sampler2D tN, tD, tE; ${painted ? "uniform sampler2D tM;" : ""}
        uniform vec3 uTeam; uniform vec4 uSel;
        uniform float uGrain; float nGlow; uniform float uLamp, uPower, uBurn, uScar, uGone, uFlash, uShield, uTime, uClip;
        vec3 nN; vec4 nD, nE; float nPaint, nChar, nHot, nCoal = 0.0;
        float nHash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
        float nEmb1(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(nHash(i), nHash(i + vec2(1, 0)), f.x), mix(nHash(i + vec2(0, 1)), nHash(i + vec2(1, 1)), f.x), f.y); }
        float nEmber(vec2 q) { return nEmb1(q) * 0.6 + nEmb1(q * 2.3 + 3.1) * 0.4; }`)
      .replace("#include <map_fragment>", `
        if (vObj.x < uClip) discard;
        float nEdge = 1.0;
        if (uGone > 0.0) { nEdge = nEmber(vObj.xz * uGrain) * 0.8 + 0.2 - uGone * 1.05; if (nEdge < 0.0) discard; }
        nN = texture2D(tN, vMapUv).rgb; nD = texture2D(tD, vMapUv); nE = texture2D(tE, vMapUv);
        vec3 bare = texture2D(map, vMapUv).rgb;
        nPaint = ${painted ? "dot(vec4(texture2D(tM, vMapUv).rgb, nN.b), uSel)" : "0.0"};
        float nDim = ${painted ? "0.0" : "nN.b"};
        float nOrd = 0.27 + 0.73 * nE.b;                                                    // the last places to burn, at the deck's edge, char fully too
        nChar = smoothstep(1.0 - uBurn, 1.25 - uBurn, nOrd) * step(0.001, uBurn);
        nGlow = nDim * min(1.0, 0.075 / max(0.02, dot(uTeam, vec3(0.2126, 0.7152, 0.0722)))); // equally dark in every colour
        nHot = pow(4.0 * nChar * (1.0 - nChar), 4.0) * smoothstep(0.35, 0.75, nEmber(vObj.xz * 0.16)) * smoothstep(0.30, 0.52, nOrd); // the edge that is burning now, ragged
        nChar *= uScar;
        if (uBurn > 0.0) {                                                                  // embers that go on glowing in and round the hollow
          float r = length(vObj.xz), k = nEmber(vObj.xz * 0.34), g2 = nEmber(vObj.xz * 0.034 + 7.0);
          nCoal = nChar * smoothstep(0.70, 0.94, k) * smoothstep(0.42, 0.72, g2 + 0.42 * smoothstep(80.0, 20.0, r)) * smoothstep(150.0, 60.0, r) * (0.75 + 0.25 * sin(uTime * 1.7 + g2 * 40.0));
        }
        diffuseColor.rgb = mix(bare, uTeam * nD.r * 1.12, nPaint) * (1.0 - 0.86 * nChar) * (1.0 - 0.9 * nE.r * uLamp);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(nD.g, max(nD.g, 0.52), nPaint) + 0.3 * nChar;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = nD.b * (1.0 - nPaint) * (1.0 - nChar);")
      .replace("#include <normal_fragment_begin>", `
        vec2 nXZ = nN.rg * 2.0 - 1.0;
        vec3 nObj = normalize(vec3(nXZ.x, sqrt(max(0.02, 1.0 - dot(nXZ, nXZ))), nXZ.y));
        vec3 normal = normalize(normalMatrix * nObj);
        if (!gl_FrontFacing) normal = -normal;
        vec3 nonPerturbedNormal = normal;`)
      .replace("#include <normal_fragment_maps>", "")
      .replace("#include <emissivemap_fragment>", `
        totalEmissiveRadiance += (uTeam * nE.r + (uTeam * 0.35 + 0.06) * pow(nE.r, 5.0)) * uLamp * (1.0 - nChar);
        totalEmissiveRadiance += uTeam * nGlow * uLamp * (1.0 - nChar);
        totalEmissiveRadiance += vec3(1.0, 0.82, 0.55) * nE.g * uPower * 0.9 * (1.0 - nChar);
        totalEmissiveRadiance += vec3(1.0, 0.16, 0.02) * nHot * 0.8;
        totalEmissiveRadiance += mix(vec3(0.85, 0.05, 0.01), vec3(0.95, 0.15, 0.02), nCoal) * nCoal * 1.5;
        totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * uFlash * (0.35 + 0.4 * nD.r);
        if (uGone > 0.0) totalEmissiveRadiance += mix(vec3(1.0, 0.10, 0.01), vec3(1.0, 0.55, 0.16), smoothstep(0.10, 0.0, nEdge)) * smoothstep(0.16, 0.0, nEdge) * 1.3;
        if (uShield > 0.0) {
          // skin-tight: brightest where the hull turns away, with slow bands of light sliding over it
          float slope = 1.0 - nObj.y;
          float band = sin(vObj.x * 0.42 + vObj.z * 0.3 + uTime * 5.0) * sin(vObj.x * 0.23 - vObj.z * 0.47 - uTime * 3.4);
          totalEmissiveRadiance += vec3(0.55, 0.80, 1.0) * uShield * (0.16 + 0.95 * slope + 0.30 * smoothstep(0.1, 0.9, band));
        }`)
      .replace("#include <opaque_fragment>", `if (uBurn > 0.0) { // soot swallows the light: darkest in the hollow, blotched outside it
          float hollow = smoothstep(62.0, 44.0, length(vObj.xz));
          outgoingLight = mix(outgoingLight, totalEmissiveRadiance + (outgoingLight - totalEmissiveRadiance) * mix(0.30 + 0.45 * nEmber(vObj.xz * 0.05 + 3.0), 0.22, hollow), nChar);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}

const SEL = [new Vector4(1, 0, 0, 0), new Vector4(0, 1, 0, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 0, 1)];
/** Paints a ship or lights a station for a team (-1 = nobody). */
export function setTeam(mat: NebulaMaterial, team: number) {
  mat.u.uTeam.value.set(teamColor(team)); mat.u.uSel.value.copy(SEL[Math.max(0, team) % 4]);
}
