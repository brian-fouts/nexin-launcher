// Nexin Nebula's one surface material (docs/art/nexin-nebula.md): worn steel, dark plate and chipped team paint, lit by
// one key light. The textures are top views of high models (tools/nebula/kit.py), so the normals are stored in the
// model's own space and the light stays at the upper left of the screen at every heading. Team paint is a mask, not a
// texture set: one ship model serves four teams.
import { artUrl } from "../artVersion";
import { Color, MeshStandardMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3, Vector4, type Texture } from "three";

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
    const t = await loader.loadAsync(artUrl(`/art-textures/nebula/${name}_${k}.webp`));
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
  uGone: { value: number };  // a loose piece burning out, 0 whole .. 1 gone: it chars black, its last glow dies, then it fades (needs `transparent`)
  uPiece: { value: number }; // which piece of a broken thing this mesh shows (it is cut in the shader), -1 = all of it
  uMid: { value: Vector2[] };// the middles of those pieces on the model (x, z): every point belongs to the nearest
  uMids: { value: number };  // how many there are, at most MOST_PIECES
  uRag: { value: Vector2 };  // how far the breaks wander off a straight line (px), and how finely
  uFlash: { value: number }; // hit flash, 0..1
  uShield: { value: number };// skin-tight shimmer (launch protection), 0..1
  uTime: { value: number };
  uChurn: { value: number }; // how much what shines there boils
  uPane: { value: Color };   // what shines through a lit pane: warm windows, the ice-blue heads of a ship's shield studs
  uPatch: { value: Vector4 };// the shield where a shot just landed: x, z on the ship, strength 0..1, how much wider it is (px)
  uHurt: { value: number };  // a painted hull's scorched plates and dark seam, 0..1
  uSweep: { value: number }; // how far a new holder's light has run out over the deck from the well, px (1e4 = everywhere)
  uCrack: { value: number }; // cracks running from the orb's well into the deck, 0..1
  uWeak: { value: number };  // how many windows flicker: 0 a few .. 1 most (the orb is failing)
  uHole: { value: Vector4 }; // a torn hole: x, z, radius; w = 1 leaves the mesh out inside it, -1 shows only what is inside it, 0 = none
  uTear: { value: Vector3[] }; // holes shot into a big hull: x, z, radius (0 = none)
  uTorn: { value: number };  // how open those holes are, 0 closed .. 1
  uFloor: { value: number }; // what lies below this height stays in the holes: the ribs
  uHeat: { value: Vector4 }; // a railgun's slot: x of its rear and front end, how far the heat has run forward (0..1), how hot; hot < 0 = no such slot
  uTube: { value: Vector4 }; // one missile of a rack: nothing of it is drawn behind this x; its middle z and half width; how far it is still back in its tube
  uClip: { value: number };  // model x below this isn't drawn (an arm still inside its cowl)
}
export type NebulaMaterial = MeshStandardMaterial & { u: NebulaUniforms };

/** The middles of the pieces a station arm breaks into, on the arm (x out from its root, z across). */
export const PIECES: readonly (readonly [number, number])[] = [[20, -8], [35, 13], [54, -8], [70, 9]];
/** The same for a Scout that breaks up (x forward, z right). */
export const SCOUT_PIECES: readonly (readonly [number, number])[] = [[10.3, -0.6], [2.9, -2.4], [-6.1, -5.6], [-2.2, 4.0], [-13.4, -4.3], [-14.6, 1.4]];
const MOST_PIECES = 9;
const middles = (at: readonly (readonly [number, number])[]) => Array.from({ length: MOST_PIECES }, (_, i) => new Vector2(...(at[i] ?? [1e4, 1e4])));
/** Which pieces a material's mesh breaks into. `rag` = how far a break wanders (px), and how finely. */
export function breakInto(mat: NebulaMaterial, at: readonly (readonly [number, number])[], rag: readonly [number, number]) { mat.u.uMid.value = middles(at); mat.u.uMids.value = at.length; mat.u.uRag.value.set(...rag); }

/** `placed`: a part the Scout's sheet draws, on another hull: it is painted by where it sits there (its `paint` attribute, one
 *  weight a team), not by where it sat on the Scout. */
export function nebulaMaterial(maps: SheetMaps, placed = false): NebulaMaterial {
  const painted = !!maps.m;
  const mat = new MeshStandardMaterial({ map: maps.a, roughness: 1, metalness: 1 }) as NebulaMaterial;
  mat.envMapIntensity = 1;
  const u: NebulaUniforms = { uTeam: { value: new Color(NEUTRAL) }, uSel: { value: new Vector4(1, 0, 0, 0) }, uLamp: { value: 0 },
    uPower: { value: 0 }, uBurn: { value: 0 }, uScar: { value: 1 }, uGone: { value: 0 }, uPiece: { value: -1 }, uMid: { value: middles(PIECES) }, uMids: { value: PIECES.length }, uRag: { value: new Vector2(15, 0.13) }, uFlash: { value: 0 }, uShield: { value: 0 }, uTime: { value: 0 }, uChurn: { value: 0 }, uPane: { value: new Color(1, 0.82, 0.55) }, uPatch: { value: new Vector4() }, uHurt: { value: 0 }, uSweep: { value: 1e4 }, uCrack: { value: 0 }, uWeak: { value: 0 }, uHole: { value: new Vector4(0, 0, 0, 0) }, uClip: { value: -1e4 }, uHeat: { value: new Vector4(0, 1, 0, -1) }, uTube: { value: new Vector4() },
    uTear: { value: [new Vector3(), new Vector3(), new Vector3()] }, uTorn: { value: 0 }, uFloor: { value: 0 } };
  mat.u = u;
  mat.customProgramCacheKey = () => `nebula${painted ? "P" : ""}${placed ? "L" : ""}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { tN: { value: maps.n }, tD: { value: maps.d }, tE: { value: maps.e } }, painted ? { tM: { value: maps.m } } : {});
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vObj; varying vec2 vTurn; uniform vec4 uTube;${placed ? " attribute vec4 paint; varying vec4 vPaint;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvObj = position; vTurn = vec2(1.0, 0.0); if (abs(position.z - uTube.y) < uTube.z) transformed.x -= uTube.w;${placed ? " vPaint = paint;" : ""}\n#ifdef USE_INSTANCING\nvTurn = normalize(instanceMatrix[0].xz);\n#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vObj; varying vec2 vTurn; ${placed ? "varying vec4 vPaint;" : ""} uniform vec3 uTear[3]; uniform float uTorn, uFloor; uniform vec4 uHeat, uTube;
        uniform mat3 normalMatrix;
        uniform sampler2D tN, tD, tE; ${painted ? "uniform sampler2D tM;" : ""}
        uniform vec3 uTeam; uniform vec4 uSel;
        uniform vec3 uPane; uniform vec4 uPatch; uniform vec4 uHole; uniform vec2 uMid[${MOST_PIECES}], uRag; uniform int uMids; uniform float uHurt, uPiece, uSweep, uCrack, uWeak; float nLit = 1.0, nFront = 0.0, nVein = 0.0; float nGlow, nSoot = 0.0, nTorn = 0.0; uniform float uLamp, uPower, uBurn, uScar, uGone, uFlash, uShield, uTime, uClip, uChurn;
        vec3 nN; vec4 nD, nE; float nPaint, nChar, nHot, nCoal = 0.0;
        float nHash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
        float nEmb1(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(nHash(i), nHash(i + vec2(1, 0)), f.x), mix(nHash(i + vec2(0, 1)), nHash(i + vec2(1, 1)), f.x), f.y); }
        float nEmber(vec2 q) { return nEmb1(q) * 0.6 + nEmb1(q * 2.3 + 3.1) * 0.4; }`)
      .replace("#include <map_fragment>", `
        if (vObj.x < uClip || (abs(vObj.z - uTube.y) < uTube.z && vObj.x - uTube.w < uTube.x)) discard;
        if (uHole.w != 0.0) { float r = distance(vObj.xz, uHole.xy) + 7.0 * (nEmb1(vObj.xz * 0.30) - 0.5); if ((uHole.z - r) * uHole.w > 0.0) discard; }
        float nRim = 0.0, rag2 = 0.0;
        if (uTorn > 0.0) { // holes shot into a big hull: ragged, the ribs under the plates showing in them
          float off = 1e3; vec2 rag = vec2(nEmb1(vObj.xz * 0.42), nEmb1(vObj.xz * 1.1 + 7.0)); rag2 = rag.y;
          for (int i = 0; i < 3; i++) if (uTear[i].z > 0.0) off = min(off, distance(vObj.xz, uTear[i].xy) - uTear[i].z * uTorn + 5.2 * (rag.x - 0.5) + 2.2 * (rag.y - 0.5));
          if (vObj.y > uFloor) { if (off < 0.0) discard; nRim = exp(-off * 0.55); nTorn = 0.0; } else nRim = -1.0;
        }
        if (uPiece >= 0.0) { // a broken arm or ship: every point belongs to its nearest piece, along a ragged break
          vec2 at = vObj.xz + (vec2(nEmb1(vObj.xz * uRag.y), nEmb1(vObj.xz * uRag.y + 9.0)) - 0.5) * uRag.x; float mine = 1e6, other = 1e6;
          for (int i = 0; i < ${MOST_PIECES}; i++) { if (i >= uMids) break; float d = distance(at, uMid[i]); if (i == int(uPiece + 0.5)) mine = d; else other = min(other, d); }
          float in1 = other - mine; if (in1 < 0.0) discard; ${painted ? "" : "diffuseColor.a *= min(1.0, in1 / max(0.001, fwidth(in1)));"} /* a ship's pieces are layered: a soft edge would hide the layer behind it */ nTorn = exp(-in1 * 4.5 / uRag.x);
        }
        if (uGone > 0.0) { nSoot = smoothstep(0.0, 0.5, uGone + 0.25 * (nEmber(vObj.xz * 0.09) - 0.5)); diffuseColor.a *= 1.0 - smoothstep(0.52, 1.0, uGone); }
        nN = texture2D(tN, vMapUv).rgb; nD = texture2D(tD, vMapUv); nE = texture2D(tE, vMapUv);
        vec3 bare = texture2D(map, vMapUv).rgb;
        nPaint = ${!painted ? "0.0" : placed ? "max(texture2D(tM, vMapUv).r, nN.b) * dot(vPaint, uSel)" : "dot(vec4(texture2D(tM, vMapUv).rgb, nN.b), uSel)"};
        float nDim = ${painted ? "0.0" : "nN.b"};
        float nOrd = 0.27 + 0.73 * nE.b;                                                    // the last places to burn, at the deck's edge, char fully too
        nChar = smoothstep(1.0 - uBurn, 1.25 - uBurn, nOrd) * step(0.001, uBurn);
        nGlow = nDim * min(1.0, 0.075 / max(0.02, dot(uTeam, vec3(0.2126, 0.7152, 0.0722)))); // equally dark in every colour
        nHot = 0.0;
        if (uBurn > 0.0 && uBurn < 1.0) { // the fire's glow running out over the deck: broad and soft, uneven, gone before it is all burnt
          float r = length(vObj.xz) + 34.0 * (nEmber(vObj.xz * 0.028 + 5.0) - 0.5), w = (r - uBurn * 200.0) / 24.0;
          nHot = exp(-w * w) * (0.45 + 0.55 * nEmber(vObj.xz * 0.07)) * smoothstep(0.0, 0.15, uBurn) * (1.0 - smoothstep(0.45, 0.9, uBurn));
        }
        nChar *= uScar; nChar = max(nChar, nE.b * uHurt);
 ${painted ? "" : `
        { float r = length(vObj.xz);
          if (uSweep < 1e3) { nLit = smoothstep(uSweep, uSweep - 16.0, r); float w = (r - uSweep + 6.0) / 11.0; nFront = exp(-w * w) * (1.0 - smoothstep(150.0, 185.0, uSweep)); }
          if (uCrack > 0.0 && r > 40.0) { // each crack wanders outwards and thins to nothing; no two are the same length
            float a = atan(vObj.z, vObj.x) * 1.7507 + 0.35, id = floor(a), len = 66.0 + uCrack * (20.0 + 60.0 * nHash(vec2(id, 4.0)));
            float bend = (nEmb1(vec2(r * 0.09, id * 7.0)) - 0.5) * 0.55 + (nEmb1(vec2(r * 0.33, id * 3.0)) - 0.5) * 0.14, off = abs(fract(a) - 0.5 + bend) * r / 1.7507;
            float wide = 1.7 * (1.0 - r / len); nVein = smoothstep(wide + 0.7, wide * 0.4, off) * smoothstep(len * 0.97, len * 0.72, r) * min(1.0, uCrack * 1.6); nChar = max(nChar, 0.75 * smoothstep(wide * 3.0 + 2.0, wide, off) * step(r, len)); }
        }`}
        if (uBurn > 0.0) {                                                                  // embers that go on glowing in and round the hollow
          float r = length(vObj.xz), k = nEmber(vObj.xz * 0.34), g2 = nEmber(vObj.xz * 0.034 + 7.0);
          nCoal = nChar * smoothstep(0.55, 1.0, uScar) * smoothstep(0.70, 0.94, k) * smoothstep(0.42, 0.72, g2 + 0.42 * smoothstep(80.0, 20.0, r)) * smoothstep(150.0, 60.0, r) * (0.75 + 0.25 * sin(uTime * 1.7 + g2 * 40.0));
        }
        diffuseColor.rgb = mix(bare, uTeam * nD.r * 1.12, nPaint) * (1.0 - (uTear[0].z > 0.0 ? 0.96 : 0.86) * nChar) * (1.0 - 0.9 * nE.r * uLamp) * (1.0 - 0.9 * nE.g * step(0.001, uChurn)) * (1.0 - 0.88 * nSoot) * (1.0 - 0.6 * nTorn);
        if (nRim > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.24, 0.225, 0.21) * (0.35 + 0.9 * rag2), vec3(0.010), smoothstep(0.80, 0.62, nRim)), smoothstep(0.14, 0.50, nRim)); // a bright bent lip, soot behind it`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(nD.g, max(nD.g, 0.52), nPaint) + 0.3 * max(nChar, nSoot);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = nD.b * (1.0 - nPaint) * (1.0 - nChar) * (1.0 - nSoot);")
      .replace("#include <normal_fragment_begin>", `
        vec2 nXZ = nN.rg * 2.0 - 1.0;
        vec3 nObj = normalize(vec3(nXZ.x, sqrt(max(0.02, 1.0 - dot(nXZ, nXZ))), nXZ.y));
        vec3 normal = normalize(normalMatrix * vec3(nObj.x * vTurn.x - nObj.z * vTurn.y, nObj.y, nObj.x * vTurn.y + nObj.z * vTurn.x)); // copies of one mesh turn by themselves
        if (!gl_FrontFacing) normal = -normal;
        vec3 nonPerturbedNormal = normal;`)
      .replace("#include <normal_fragment_maps>", "")
      .replace("#include <emissivemap_fragment>", `
        float dead = nChar * (uBurn > 0.0 ? smoothstep(0.55, 1.0, uScar) : 1.0), pane = 1.0; // the new holder's lamps shine through old soot
        totalEmissiveRadiance += (uTeam * nE.r + (uTeam * 0.35 + 0.06) * pow(nE.r, 5.0)) * uLamp * nLit * (1.0 - dead);
        totalEmissiveRadiance += uTeam * nGlow * uLamp * nLit * (1.0 - dead);
        ${painted ? "" : `{ vec2 q = floor(vObj.xz / 7.0); float c = nHash(q), few = 0.94 - 0.5 * uWeak; // some panes blink, some go dark for a while
          if (c > few) pane = 0.2 + 0.8 * step(0.35, nHash(vec2(c * 91.0, floor(uTime * 7.0 + c * 9.0)))); if (nHash(q + floor(uTime * 0.13 + c * 5.0)) > 0.9 - 0.3 * uWeak) pane = 0.08; }
        totalEmissiveRadiance += uTeam * nFront * (0.05 + 1.6 * nE.r + 1.2 * nDim) + mix(uTeam, vec3(1.0), 0.5) * nVein * (0.75 + 0.25 * sin(uTime * 11.0));`}
        float boil = 0.0; if (uChurn > 0.0 && nE.g > 0.01) { // plasma turning over behind its glass: bright knots on dark folds, stirred as they go
          vec2 q = vObj.xz * 0.52, w = vec2(nEmb1(q * 0.7 + vec2(uTime * 0.9, 3.0)), nEmb1(q * 0.7 + vec2(7.0, -uTime * 1.1))) * 2.6; float f = nEmb1(q + w + uTime * 0.7) * 0.6 + nEmb1(q * 2.1 - w + 5.0) * 0.4; boil = smoothstep(0.34, 0.72, f); pane = mix(1.0, 0.30 + 1.5 * boil, min(1.0, uChurn)); }
        if (uHeat.w >= 0.0) { // it heats from the rear to the front, whitest where it has been hot the longest
          float len = uHeat.y - uHeat.x, at = (vObj.x - uHeat.x) / len, run = uHeat.z * 1.08, on = smoothstep(run, run - 0.10, at), deep = clamp((run - at) * 1.6, 0.0, 1.0); pane = 0.02 + uHeat.w * on * (0.7 + 1.1 * deep);
          totalEmissiveRadiance += vec3(0.75) * nE.g * uHeat.w * on * deep * deep; }
        totalEmissiveRadiance += (uPane + boil * boil * boil * min(1.0, uChurn) * 0.40) * nE.g * uPower * nLit * pane * 0.9 * (1.0 - dead);
        totalEmissiveRadiance += vec3(1.0, 0.20, 0.03) * nHot * 0.13;
        totalEmissiveRadiance += mix(vec3(0.85, 0.05, 0.01), vec3(0.95, 0.15, 0.02), nCoal) * nCoal * 1.5;
        totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * uFlash * (0.35 + 0.4 * nD.r);
        if (uGone > 0.0 || uPiece >= 0.0) { // what still glows on a loose piece: its torn sides and a few deep patches, dying down
          float heat = nTorn * 0.34 + smoothstep(0.5, 0.95, nEmber(vObj.xz * 0.11 + 2.0)) * 0.10 * smoothstep(0.0, 0.2, uGone);
          totalEmissiveRadiance += vec3(0.80, 0.10, 0.015) * heat * (1.0 - smoothstep(0.15, 0.6, uGone));
        }
        if (uPatch.z > 0.0) { // a shot stopped by the shield: a patch of light tight on the skin, brightest on its edges, spreading as it fades
          float r = distance(vObj.xz, uPatch.xy), on = exp(-pow(r / (6.0 + uPatch.w + 6.0 * (1.0 - uPatch.z)), 2.0)) * uPatch.z;
          float slope = 1.0 - nObj.y, run = 0.5 + 0.5 * sin(r * 1.6 - (1.0 - uPatch.z) * 9.0);
          totalEmissiveRadiance += vec3(0.50, 0.80, 1.0) * on * (0.55 + 1.4 * slope + 0.45 * run);
        }
        if (uShield > 0.0) {
          // skin-tight: brightest where the hull turns away, with slow bands of light sliding over it
          float slope = 1.0 - nObj.y;
          float band = sin(vObj.x * 0.42 + vObj.z * 0.3 + uTime * 5.0) * sin(vObj.x * 0.23 - vObj.z * 0.47 - uTime * 3.4);
          totalEmissiveRadiance += vec3(0.55, 0.80, 1.0) * uShield * (0.16 + 0.95 * slope + 0.30 * smoothstep(0.1, 0.9, band));
        }`)
      .replace("#include <opaque_fragment>", `if (uTear[0].z > 0.0) outgoingLight *= 1.0 - 0.62 * nChar * (0.6 + 0.8 * nEmb1(vObj.xz * 0.5)); // a big hull's scorched plates are matt black, blotched
        if (uBurn > 0.0) { // soot swallows the light: darkest in the hollow, blotched outside it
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
