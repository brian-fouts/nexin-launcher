// PERF-1 (docs/tech/castle-squabble.md, review of long-map step 3): one draw per creature kind. A model's materials
// (the Centaur's 12, the Harpy's 5, the Orc Grunt's axe) become one material when they differ only in what can be read
// per vertex: base colour, roughness, metalness, emissive, normal scale, owner paint and which texture each map is. The
// merged shader samples every texture of a map kind and picks the vertex's own (flat material index), or the value that
// changes nothing (white map, flat normal) for a material without that map, so each fragment gets exactly the colour
// and light its own material gave it. Materials that differ in anything else (side, blending, alpha, vertex colours,
// a map kind we don't merge) keep their own draw. This file is the pure part (tested); castleVat.ts writes the shader.
import * as THREE from "three";

/** The map kinds a merged material carries per member (each: the texture or "none"). */
export const MAP_KINDS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap"] as const;
export type MapKind = (typeof MAP_KINDS)[number];

/** What decides whether two materials may share a draw. */
export type MatDesc = {
  /** must be equal to share a draw (shader type, side, blending, alpha, depth, vertex colours...) */
  key: string;
  /** per map kind the texture's id, or null without that map */
  maps: Record<MapKind, string | null>;
  /** per map kind the uv transform + channel (the merged material uses its first texture's) */
  uv: Record<MapKind, string | null>;
  /** reads vertex colours (true), doesn't (false), or either (null: its vertices' colours are all white, as a mesh
   *  without colours is baked: the Orc Grunt's axe beside his vertex-coloured body) */
  vc: boolean | null;
};

/** Map slots on a MeshStandardMaterial that a merged material cannot carry per member: a material with any of them
 *  keeps its own draw. */
const UNMERGED_MAPS = ["aoMap", "lightMap", "bumpMap", "displacementMap", "alphaMap", "envMap"] as const;

let lone = 0, nextTex = 0;
const texIds = new WeakMap<THREE.Texture, string>();
/** A texture's identity for merging: the object itself (never its uuid, which a seeded Math.random can repeat). */
export function texId(t: THREE.Texture): string {
  let id = texIds.get(t);
  if (!id) texIds.set(t, (id = `tex${nextTex++}`));
  return id;
}
/** A material's merge descriptor. Only plain MeshStandardMaterials merge; anything else gets a key of its own. */
export function matDesc(m: THREE.Material, whiteColors = false): MatDesc {
  const s = m as THREE.MeshStandardMaterial;
  const maps = {} as Record<MapKind, string | null>, uv = {} as Record<MapKind, string | null>;
  for (const k of MAP_KINDS) {
    const t = s[k] as THREE.Texture | null | undefined;
    maps[k] = t ? texId(t) : null;
    if (t) t.updateMatrix();
    uv[k] = t ? `${t.channel}|${t.matrix.elements.map((e) => +e.toFixed(6)).join(",")}` : null;
  }
  const plain = m.type === "MeshStandardMaterial" && UNMERGED_MAPS.every((k) => !(s as any)[k]) && !s.flatShading && !s.wireframe
    && !(s.normalMap && s.normalMapType !== THREE.TangentSpaceNormalMap);
  const vc = whiteColors ? null : !!m.vertexColors;
  if (!plain) return { key: `lone-${lone++}`, maps, uv, vc };
  const key = [m.type, m.side, m.transparent ? `t${m.opacity}` : "o", m.blending, m.blendSrc, m.blendDst, m.blendEquation, m.premultipliedAlpha,
    m.alphaTest, m.alphaHash, m.alphaToCoverage, m.depthTest, m.depthWrite, m.depthFunc, m.colorWrite, m.toneMapped, m.dithering,
    m.polygonOffset ? `p${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : "", (s as any).fog, s.opacity].join("|");
  return { key, maps, uv, vc };
}

/** Groups materials (by index) that may share one draw, in first-seen order: same key, the same map kinds, the same uv
 *  transform per map kind, and at most `maxTextures` distinct textures in a group (sampler budget). */
export function mergeGroups(descs: readonly MatDesc[], maxTextures = 10): number[][] {
  type G = { key: string; has: string; uv: Partial<Record<MapKind, string>>; tex: Set<string>; members: number[]; vc: boolean | null };
  // only materials alike in having a base-colour map share a draw, and untextured ones also alike in having a normal map:
  // an untextured member beside a normal-mapped one reads neutral values that should change nothing, yet in the A/B
  // render the Orc Grunt's axe beside his body and the Centaur's hooves/teeth beside its normal-mapped hair differed by up
  // to 47/255 on 1-1.5 % of pixels (cause not found): not shipped. Textured members may differ in normal / roughness maps
  // (Bowman, Fire Dragon: A/B within the noise of the normal encoding).
  const has = (d: MatDesc) => (d.maps.map ? "map" : d.maps.normalMap ? "nm" : "none");
  const groups: G[] = [];
  descs.forEach((d, i) => {
    const mine = MAP_KINDS.map((k) => d.maps[k]).filter((t): t is string => !!t);
    const fits = (g: G) => g.key === d.key && g.has === has(d) && (d.vc == null || g.vc == null || d.vc === g.vc) && MAP_KINDS.every((k) => !d.uv[k] || !g.uv[k] || g.uv[k] === d.uv[k])
      && new Set([...g.tex, ...mine]).size <= maxTextures;
    let g = groups.find(fits);
    if (!g) groups.push((g = { key: d.key, has: has(d), uv: {}, tex: new Set(), members: [], vc: null }));
    g.members.push(i);
    g.vc ??= d.vc;
    for (const k of MAP_KINDS) if (d.uv[k]) g.uv[k] ??= d.uv[k]!;
    for (const t of mine) g.tex.add(t);
  });
  return groups.map((g) => g.members);
}

/** A group's texture table per map kind: the distinct textures (first-seen order) and each member's slot (-1: none). */
export function mapSlots(descs: readonly MatDesc[], members: readonly number[]): Record<MapKind, { textures: string[]; slot: number[] }> {
  const out = {} as Record<MapKind, { textures: string[]; slot: number[] }>;
  for (const k of MAP_KINDS) {
    const textures: string[] = [];
    const slot = members.map((i) => {
      const t = descs[i].maps[k];
      if (!t) return -1;
      let s = textures.indexOf(t);
      if (s < 0) { s = textures.length; textures.push(t); }
      return s;
    });
    out[k] = { textures, slot };
  }
  return out;
}

/** What a member reads for a map kind it does not have: the value that leaves its own shading unchanged (white for a
 *  multiplied map; a flat normal (0, 0, 1) for a normal map). */
export const MAP_NEUTRAL: Record<MapKind, string> = {
  map: "vec4(1.0)", normalMap: "vec4(0.5, 0.5, 1.0, 1.0)", roughnessMap: "vec4(1.0)", metalnessMap: "vec4(1.0)", emissiveMap: "vec4(1.0)",
};

/** The uniform name of texture `slot` of map kind `k` in a merged material (slot 0 is the material's own map). */
export const slotUniform = (k: MapKind, slot: number) => (slot === 0 ? k : `vatM_${k}${slot}`);

/** The GLSL that picks the member's texture of map kind `k` (all sampled: uniform control flow keeps mip selection). */
export function pickGlsl(k: MapKind, count: number): string {
  const samples = Array.from({ length: count }, (_, s) => `vec4 s${s} = texture2D(${slotUniform(k, s)}, uv);`).join(" ");
  let pick = MAP_NEUTRAL[k];
  for (let s = count - 1; s >= 0; s--) pick = `k == ${s} ? s${s} : ${pick}`;
  return `vec4 vatPick_${k}(vec2 uv) { ${samples} int k = vatMSlot_${k}[vMat]; return ${pick}; }`;
}
