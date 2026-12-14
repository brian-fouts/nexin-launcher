// The flag rooms' cloth (art-director step 6 fix 1): which part of the Kenney flag and banner is dyed wool, undyed
// trim or the wooden pole, and the cloth's own UVs for the wool weave + fold texture. Pure (no three.js): the kit
// pieces come in non-indexed (flintlockAssets.kitPiece), one triangle per 3 vertices.

/** Vertex kinds (the `aCloth` attribute): the pole is dark weathered wood, the trim undyed wool, the cloth team-dyed. */
export const WOOD = 0, TRIM = 1, DYED = 2;
export const WOOL_PATH = "art-textures/flintlock/wool_weave_512.jpg";
/** The trim's undyed wool (sRGB) and the pole's dark weathered wood tint (times the planks' grain). */
export const TRIM_SRGB = "#6f685c", WOOD_SRGB = "#5e4838";
/** The dye is pulled toward grey by half this, the brightest folds by all of it, so it stays wool (Gunner limits on
 *  the brightest folds as rendered: HSV saturation ≤ 0.75 Red, ≤ 0.55 Green); per team, like flintlockGunner's DESAT. */
export const CLOTH_DESAT = [0.5, 0.1];

const KIT_PAINT = (u: number, v: number) => u >= 0.5 && u < 0.75 && v >= 0.5 && v <= 1; // castleBuildingsLogic.isPaintUV

/** The kit flag: its cloth hangs off the pole along local -z (beyond the finial's 0.064 radius, plus its inner edge on
 *  the pole's axis plane); the rest is pole, finial and foot. */
export const isFlagCloth = (x: number, z: number) => z < -0.07 || (z < -0.02 && Math.abs(x) < 0.005);

/** The banner's hexagon-nut emblem (Kenney): unpainted faces on the front (x 0.04) inside this box. Removed: dyed. */
export const isBannerEmblem = (x: number, y: number, z: number) => x > 0.035 && Math.abs(z) <= 0.105 && y > 1.18 && y < 1.44;

/** Per-vertex kind for the kit flag (by position: the kit paints its pole and cloth alike). */
export function flagKinds(pos: ArrayLike<number>): Float32Array {
  const n = pos.length / 3, k = new Float32Array(n);
  for (let i = 0; i < n; i++) k[i] = isFlagCloth(pos[3 * i], pos[3 * i + 2]) ? DYED : WOOD;
  return k;
}

/** Per-vertex kind for the kit banner, by triangle (non-indexed): the kit's painted faces and the emblem are dyed,
 *  the border and top bar undyed trim. */
export function bannerKinds(pos: ArrayLike<number>, uv: ArrayLike<number>): Float32Array {
  const n = pos.length / 3, k = new Float32Array(n);
  for (let t = 0; t < n; t += 3) {
    let paint = true, emblem = true;
    for (let i = t; i < t + 3; i++) {
      paint &&= KIT_PAINT(uv[2 * i], uv[2 * i + 1]);
      emblem &&= isBannerEmblem(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
    }
    k[t] = k[t + 1] = k[t + 2] = paint || emblem ? DYED : TRIM;
  }
  return k;
}

/** The cloth's UVs, in kit units / CLOTH_TILE (one weave tile, 3 folds, across the banner's dyed field; the folds run down it):
 *  u across the cloth (z), v down it (y). The flag's pole gets them too (unused: the wood is sampled around it). */
export const CLOTH_TILE = 0.36;
export function clothUvs(pos: ArrayLike<number>): Float32Array {
  const n = pos.length / 3, uv = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { uv[2 * i] = (pos[3 * i + 2] + 0.18) / CLOTH_TILE; uv[2 * i + 1] = pos[3 * i + 1] / CLOTH_TILE; }
  return uv;
}
