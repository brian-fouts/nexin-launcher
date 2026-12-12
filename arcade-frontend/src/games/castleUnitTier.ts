// Castle Squabble's unit levels (docs/art/castle-levels.md "Units", plan 2026-12-12 step 5): an upgraded building's
// monsters wear their level. Tier 0-3 (L1-3 / L4-6 / L7-9 / L10) tints a per-vertex ARMOUR MASK in the shader: 0.5 =
// plate or hide, 1 = trim or tips. Armoured kinds go dark iron, then steel + brass, then steel + gilt; beasts (Troll,
// Fire Dragon, Harpy) get darker hide and capped tusks, horns or talons. The mask is separate from the owner's pigment
// (`^paint`): armour never takes the owner's colour. Also the size each kind is drawn at per level (capped below the
// castle wall) and the fliers' wingbeat rate. Shared byte for byte with matchmaker-frontend/src/castle/ (the
// Menagerie's side-by-side levels; scripts/tests/test_shared_art.sh). The rules are pure (tested); armourMask reads a
// loaded model.
import * as THREE from "three";

/** Tier 0-3 of a level 1-10: L1-3 / L4-6 / L7-9 / L10. */
export function unitTier(lvl: number | undefined): number {
  const l = Math.min(10, Math.max(1, Math.round(lvl ?? 1)));
  return l >= 10 ? 3 : l >= 7 ? 2 : l >= 4 ? 1 : 0;
}

/** The tallest an L10 is drawn, in game units (~91 css px at the game camera; docs/art/castle-levels.md "Size",
 *  restated 2026-12-12: the owner's "make them bigger" is the minimum, so every kind grows). */
export const L10_HEIGHT = 140;
/** Every kind grows at least this much by L10, and at most MAX_GROW (the old L10 1.63x). */
export const MIN_GROW = 1.35;
export const MAX_GROW = 1.63;

/** How much bigger a kind `height` units tall at L1 is drawn at L10: clamp(140 / height, 1.35, 1.63). */
export const maxUnitScale = (height: number) => Math.min(MAX_GROW, Math.max(MIN_GROW, L10_HEIGHT / Math.max(1e-6, height)));

/** Each Castle Squabble model's L1 height in game units (castleUnitsLogic.ts CASTLE_ROSTER, tested equal), so the
 *  Menagerie (which has no roster) draws a level at the game's size; "wagon" = the Catapult Wagon (WAGON_HEIGHT). */
export const MODEL_HEIGHT: Record<string, number> = {
  warrok: 80, centaur: 88, minotaur: 92, nightshade: 84, archer: 72, troll: 100, goblin: 62, "fire-dragon": 60, harpy: 76, wagon: 44,
};

/** A kind `height` units tall at level `lvl` is drawn this much bigger: 1 at L1 up to maxUnitScale at L10. */
export function levelScale(height: number, lvl: number | undefined): number {
  const l = Math.min(10, Math.max(1, Math.round(lvl ?? 1)));
  return 1 + (maxUnitScale(height) - 1) * (l - 1) / 9;
}

/** A flier's wingbeat at drawn `scale`: bigger wings beat slower, x 1/sqrt(scale), never below 0.8 (always beating). */
export const flierRate = (rate: number, scale: number) => (rate <= 0 ? 0 : Math.max(0.8, rate / Math.sqrt(Math.max(1e-6, scale))));

// ---- the armour mask ----

/** What the mask rules see of one vertex: its dominant bone ("weapon" for a hand-held prop), its material's name
 *  ("metal"/"wood" for a prop's), its bind height 0 (feet) .. 1 (top), where it sits in its own material's height range
 *  0..1, and its texture colour at its uv as hue 0..1, saturation, value (null: no texture). */
export type VertexInfo = { bone: string; mat: string; h: number; e: number; hsv: [number, number, number] | null };
/** One condition: every field given must hold. `band`: h in [lo, hi]; `ends`: e within this of either end; `tex`: the
 *  texture colour test (false without a texture). */
export type Cond = { bone?: RegExp; notBone?: RegExp; mat?: RegExp; band?: [number, number]; ends?: number; tex?: (h: number, s: number, v: number) => boolean };
/** A model's mask: trim where any `trim` condition holds, else plate where any `plate` one does. `hide`: a beast (its
 *  plate is its hide, darkened per tier, not recoloured). */
export type ArmourRule = { plate: Cond[]; trim: Cond[]; hide?: boolean };

const warm = (h: number, s: number, v: number) => (h < 0.09 || h > 0.93) && s > 0.28 && v > 0.12; // red-brown leather
const brown = (h: number, s: number, v: number) => h < 0.14 && s > 0.2 && v < 0.75;
const grey = (_h: number, s: number, v: number) => s < 0.22 && v > 0.12;
const notGreen = (h: number, s: number) => s < 0.12 || h < 0.13 || h > 0.5;
const bone = (h: number, s: number, v: number) => v > 0.55 && s < 0.4 && (h < 0.2 || s < 0.12); // ivory, horn, teeth
const notBoneTex = (h: number, s: number, v: number) => !bone(h, s, v);
const robe = (h: number, s: number) => s > 0.18 && (h > 0.7 || h < 0.06); // the Shaman's plum cloth (not legs, boots)
const HEAD = /Head|Jaw|Eye|Neck/;
const WEAPON_METAL: Cond = { bone: /^weapon$/, mat: /^metal$/ };

/** Per model file (castleUnitsLogic.ts CASTLE_ROSTER `model`). */
export const ARMOUR: Record<string, ArmourRule> = {
  // Orc Grunt: red leather pads, belt and bracers / the axe head
  warrok: { plate: [{ tex: warm, notBone: HEAD }, { bone: /Armour/ }], trim: [WEAPON_METAL] },
  // Archer: leather strap, bracers, quiver / bow tips
  archer: { plate: [{ mat: /Body|phong|Akai/, bone: /Spine1|Spine2|Shoulder|ForeArm/ }, { mat: /Body|phong/, tex: brown, notBone: HEAD }],
    trim: [{ mat: /Bow/, ends: 0.22 }] },
  // Goblin Raider: bracers and belt only (skin and rags kept) / the dagger blade
  goblin: { plate: [{ tex: notGreen, bone: /ForeArm$/ }, { tex: notGreen, bone: /Hips|Spine$|UpLeg/, band: [0.4, 0.5] }], trim: [WEAPON_METAL] },
  // Dark Shaman: the robe's hem and the cuffs (not the legs: round 2) / the hood's top
  nightshade: { plate: [{ band: [0.04, 0.2], notBone: /Foot|Toe/, tex: robe }, { bone: /ForeArm/ }], trim: [{ band: [0.93, 1] }, { bone: /Ribbon/ }] },
  // Centaur (melee, no bow in the game): torso band and bracers, a chest plate on the horse's breast (its chestnut
  // coat kept) / horseshoes
  centaur: { plate: [{ mat: /Humano/, bone: /Pecho|Collarbone|Arm2|Spine3_0[0-9]*$/ }, { mat: /Caballo/, bone: /Hub002/, band: [0.4, 0.68] }],
    trim: [{ mat: /Pezuna/ }] },
  // Minotaur: armour bits and loincloth belt / horn tips
  minotaur: { plate: [{ tex: grey, bone: /Hips|Spine_|Spine1|UpLeg|Leg_|Arm_|ForeArm|Shoulder/ }, { tex: brown, bone: /Hips|Spine_|UpLeg/ }],
    trim: [{ bone: /Head/, band: [0.86, 1] }] },
  // Troll: hide / tusks and claws
  troll: { hide: true, plate: [{ tex: notBoneTex }], trim: [{ bone: HEAD, tex: bone }, { bone: /Head/, band: [0.86, 1] },
    { bone: /Hand(Thumb|Index|Middle|Ring)[34]|Toe/, tex: bone }] },
  // Fire Dragon: hide / horns, teeth and claws
  "fire-dragon": { hide: true, plate: [{ mat: /Bake/ }], trim: [{ bone: /Teeth|horn|Horn|claw|Claw|toe|Toe/ }, { bone: /DEF-Bone/ }, { mat: /Material/ }] },
  // Harpy: feathers (the owner-colour wings and the hair, darkened) / talons, the feet capped too so they read
  harpy: { hide: true, plate: [{ mat: /^hair$|paint/ }, { mat: /^skin$/, bone: /Arm|Hand|UpLeg/ }],
    trim: [{ mat: /claws/ }, { mat: /^skin$/, bone: /Foot|Toe/ }] },
};

const holds = (c: Cond, v: VertexInfo) =>
  (!c.bone || c.bone.test(v.bone)) && (!c.notBone || !c.notBone.test(v.bone)) && (!c.mat || c.mat.test(v.mat)) &&
  (!c.band || (v.h >= c.band[0] && v.h <= c.band[1])) && (c.ends == null || v.e <= c.ends || v.e >= 1 - c.ends) &&
  (!c.tex || (!!v.hsv && c.tex(v.hsv[0], v.hsv[1], v.hsv[2])));

/** The mask value of one vertex of `model`: 1 trim, 0.5 plate/hide, 0 untouched (and 0 for a model with no rule). */
export function armourOf(model: string, v: VertexInfo): number {
  const r = ARMOUR[model];
  if (!r) return 0;
  if (r.trim.some((c) => holds(c, v))) return 1;
  return r.plate.some((c) => holds(c, v)) ? 0.5 : 0;
}

/** RGB 0..1 to hue 0..1, saturation, value. */
export function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, mx > 0 ? d / mx : 0, mx];
}

// ---- tier colours ----

/** sRGB colours of the brief: dark iron, darker iron, steel (#7d848c, round 1), bright steel (L10: >= 0.15 lighter
 *  than L7's on the plate), aged brass, gilt; tusks yellowed bone. */
export const TIER_SRGB = { iron: "#4f5357", ironDark: "#3a3d40", steel: "#7d848c", brightSteel: "#a5adb6", brass: "#b8893b", gilt: "#d4a73a", boneYellow: "#d8c48e" };
/** Hide value per tier (multiply; hue kept): -10% / -20% / -28%. */
export const HIDE_VALUE = [1, 0.9, 0.8, 0.72];

/** Per model: plate and trim colours per tier (index 0 unused), sRGB; beasts' plate is HIDE_VALUE instead. */
export function tierColors(model: string): { plate: string[]; trim: string[]; hide: boolean } {
  const T = TIER_SRGB;
  if (ARMOUR[model]?.hide) return { hide: true, plate: ["#ffffff", "#ffffff", "#ffffff", "#ffffff"], trim: ["#ffffff", T.boneYellow, T.iron, T.gilt] };
  if (model === "nightshade") return { hide: false, plate: ["#ffffff", T.iron, T.steel, T.gilt], trim: ["#ffffff", T.iron, T.brass, T.gilt] };
  return { hide: false, plate: ["#ffffff", T.iron, T.steel, T.brightSteel], trim: ["#ffffff", T.ironDark, T.brass, T.gilt] };
}

/** Review pages only (tools/units-review): `mask` shows plate pure red and trim pure green at every tier above 0. */
export const TIER_DEBUG = { mask: false };

/** The shader's tier uniforms for `model` (linear colours; set once per material). `gain`: the colours x this, for a
 *  scene drawn at a higher exposure (castleUnits.ts UNITS_EXPOSURE 2: gain 0.45 shows the brief's colours). */
export function tierUniforms(model: string, gain = 1) {
  const c = TIER_DEBUG.mask ? { hide: false, plate: Array(4).fill("#ff0000"), trim: Array(4).fill("#00ff00") } : tierColors(model);
  return {
    uTierPlate: { value: c.plate.map((s) => new THREE.Color(s).multiplyScalar(TIER_DEBUG.mask ? 1 : gain)) },
    uTierTrim: { value: c.trim.map((s) => new THREE.Color(s).multiplyScalar(TIER_DEBUG.mask ? 1 : gain)) },
    uTierHide: { value: c.hide ? 1 : 0 },
    uHideValue: { value: HIDE_VALUE.slice() },
  };
}

/** Fragment declarations (add after `#include <common>`). The vertex shader sets vArmor (the mask) and vTier. */
export const TIER_FRAG_DECL = `uniform vec3 uTierPlate[4]; uniform vec3 uTierTrim[4]; uniform float uTierHide; uniform float uHideValue[4];
varying float vArmor; varying float vTier;`;
/** Fragment code after `#include <map_fragment>`: the masked region takes the tier's metal (its texture's light and
 *  shade kept as detail) or, on a beast's hide, the tier's darker value. Not emissive: lit like the rest. */
export const TIER_FRAG = `if (vTier > 0.5 && vArmor > 0.25) {
  int tierI = int(clamp(vTier + 0.5, 0.0, 3.0));
  float lumT = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float detailT = 0.5 + 0.6 * smoothstep(0.0, 0.35, lumT);
  if (vArmor > 0.75) diffuseColor.rgb = uTierTrim[tierI] * detailT;
  else if (uTierHide > 0.5) diffuseColor.rgb *= pow(uHideValue[tierI], 4.0); // (the value as seen: linear, after the tone curve)
  else diffuseColor.rgb = uTierPlate[tierI] * detailT;
}`;

/** For owner-pigment (^paint) materials: only a beast's darkening (the Harpy's painted wings), never a recolour. The
 *  owner colours are bright and the units pass (exposure 2, ACES) clips them, so the darkening is steeper (pow 8) to
 *  read as the same -10/-20/-28% on screen. */
export const TIER_PAINT_FRAG = `if (vTier > 0.5 && vArmor > 0.25 && vArmor < 0.75 && uTierHide > 0.5) {
  float fP = pow(uHideValue[int(clamp(vTier + 0.5, 0.0, 3.0))], 8.0);
  diffuseColor.rgb *= fP;
  // the value only: darkening brings a bright colour out of the tone curve's white, which reads as more saturated, so
  // the chroma is pulled back toward its grey as it darkens (art-director round 2: saturation <= +5%)
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, 1.0 - 0.55 * (1.0 - fP));
}`;

// ---- reading a model ----

/** The armour mask of `meshes` (in this order, their vertices one after another) of `model`: per vertex its dominant
 *  bone, material, bind height and texture colour (the material's map, read once at 64 px). */
export function armourMask(model: string, meshes: THREE.Mesh[]): Float32Array {
  let n = 0;
  for (const m of meshes) n += m.geometry.attributes.position.count;
  const out = new Float32Array(n);
  if (!ARMOUR[model]) return out;
  // bind heights over the whole model, and each material's own range
  const ys: Float32Array[] = [], mats: string[][] = [], vmats: Int32Array[] = [];
  let lo = Infinity, hi = -Infinity;
  const range = new Map<string, [number, number]>();
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position, y = new Float32Array(p.count), names: string[] = [];
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const matList = Array.isArray(m.material) ? m.material : [m.material];
    // each vertex's material: from the groups over the index (most meshes have one material)
    const vm = new Int32Array(p.count);
    const idx = m.geometry.index;
    for (const gr of m.geometry.groups) {
      const end = Math.min(gr.start + gr.count, idx ? idx.count : p.count);
      for (let k = gr.start; k < end; k++) vm[idx ? idx.getX(k) : k] = gr.materialIndex ?? 0;
    }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); // (rest pose)
      y[i] = v.y;
      lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
      const mat = matList[vm[i]] ?? matList[0];
      const name = sk || !isProp(m) ? mat.name : propMat(mat);
      names.push(name);
      const r = range.get(name) ?? [Infinity, -Infinity];
      r[0] = Math.min(r[0], v.y); r[1] = Math.max(r[1], v.y); range.set(name, r);
    }
    ys.push(y); mats.push(names); vmats.push(vm);
  }
  const span = hi - lo || 1;
  let o = 0;
  meshes.forEach((m, mi) => {
    const g = m.geometry, p = g.attributes.position, uv = g.attributes.uv;
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const matList = Array.isArray(m.material) ? m.material : [m.material];
    const texOf = new Map<number, ReturnType<typeof texels>>();
    const tex = (k: number) => {
      if (!texOf.has(k)) texOf.set(k, texels(((matList[k] ?? matList[0]) as THREE.MeshStandardMaterial).map ?? null));
      return texOf.get(k) ?? null;
    };
    for (let i = 0; i < p.count; i++) {
      let bone = "weapon";
      if (sk && si && sw) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
        bone = sk.skeleton.bones[best]?.name ?? "";
      } else if (!m.parent || !isProp(m)) bone = m.parent?.name || m.name;
      const name = mats[mi][i], r = range.get(name)!;
      const y = ys[mi][i];
      const t = tex(vmats[mi][i]), c = t && uv ? t(uv.getX(i), uv.getY(i)) : null;
      out[o + i] = armourOf(model, { bone, mat: name, h: (y - lo) / span, e: (y - r[0]) / ((r[1] - r[0]) || 1), hsv: c });
    }
    o += p.count;
  });
  return out;
}

/** A hand-held prop's material: "metal" (an axe head, a dagger blade) or "wood". */
const propMat = (m: THREE.Material) => ((m as THREE.MeshStandardMaterial).metalness ?? 0) > 0.3 ? "metal" : "wood";
/** Not skinned and hung under a bone: a hand-held prop (handWeapon.ts). */
function isProp(m: THREE.Mesh): boolean {
  for (let p = m.parent; p; p = p.parent) if ((p as THREE.Bone).isBone) return true;
  return false;
}

/** The texture's colour at (u, v) as HSV (a 64 px copy), or null where it can't be read (no DOM, no image). */
function texels(t: THREE.Texture | null): ((u: number, v: number) => [number, number, number]) | null {
  const img = t?.image as CanvasImageSource | undefined;
  if (!img || typeof document === "undefined") return null;
  const S = 64, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  try { g.drawImage(img, 0, 0, S, S); } catch { return null; }
  const d = g.getImageData(0, 0, S, S).data;
  const flip = t!.flipY;
  return (u, v) => {
    const x = Math.min(S - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * S)));
    const vv = ((v % 1) + 1) % 1, y = Math.min(S - 1, Math.max(0, Math.floor((flip ? 1 - vv : vv) * S)));
    const k = (y * S + x) * 4;
    return hsv(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255);
  };
}
