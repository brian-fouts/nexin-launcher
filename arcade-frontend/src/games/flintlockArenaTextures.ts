// Flintlock Flags arena texture sets (level art plan 2026-12-11 step 2; brief docs/art/flintlock-flags.md "Level art
// pass"; tech L3/L4). Poly Haven CC0 1k JPG, graded offline to the brief: diffuse + nor_gl (OpenGL normal), roughness a
// material constant, skirt diffuse-only at 512. The files ship in the private art image (`/art/textures/flintlock/`,
// scripts/art-image.sh) except the cobble diffuse, which is the repo's graded copy shared with Castle Squabble.
// Only the selected arena's files are fetched, at their art-versioned URL (artVersion.ts). DOM-free: tested in flintlockArenaTextures.test.ts.

import { ART_VER, artUrl } from "../artVersion";

export type ArenaName = "Old Fort" | "Quarry";

export type TexSet = {
  /** Poly Haven asset id (credited on /credits). */
  id: string;
  use: string;
  diffuse: string;
  /** OpenGL normal map (nor_gl); none on the skirt. */
  normal?: string;
  /** Texture size in px (square). */
  px: number;
  /** World units per texture repeat (41 units = 1 m). Never a multiple of the 64-unit tile. */
  repeat: number;
  /** Material roughness: one value, or one per floor level (0 bottom .. 2 top). */
  roughness: number | [number, number, number];
  /** Measured mean Rec.709 luma of the graded diffuse (0-1). */
  albedo: number;
  /** Image angle of the grain (deg, y up): face UVs rotate by -grainDeg so it runs level (cut stone). */
  grainDeg?: number;
};

export type ArenaTextures = { sets: TexSet[]; skirt: TexSet };

const ART = "/art/textures/flintlock/";
const of = (arena: string, file: string) => `${ART}${arena}/${file}`;

export const ARENA_TEXTURES: Record<ArenaName, ArenaTextures> = {
  "Old Fort": {
    sets: [
      { id: "cobblestone_floor_08", use: "all floors, roads in the skirt", diffuse: "/art-textures/paving/cobblestone_floor_08_diff_1k.jpg",
        normal: of("old-fort", "cobblestone_floor_08_nor_gl.jpg"), px: 1024, repeat: 82, roughness: 0.9, albedo: 0.455 },
      { id: "stone_brick_wall_001", use: "cliff faces, braziers", diffuse: of("old-fort", "stone_brick_wall_001_diff.jpg"),
        normal: of("old-fort", "stone_brick_wall_001_nor_gl.jpg"), px: 1024, repeat: 103, roughness: 0.9, albedo: 0.42 },
    ],
    skirt: { id: "forest_ground_04", use: "earth outside the walls", diffuse: of("old-fort", "forest_ground_04_diff_512.jpg"),
      px: 512, repeat: 129, roughness: 1, albedo: 0.36 },
  },
  Quarry: {
    sets: [
      // step 5 (step-3 ruling): a coarser rock-strewn ground than rocky_gravel, whose grain averaged out to packed sand
      { id: "rocks_ground_01", use: "all floors (gravel and broken rock)", diffuse: of("quarry", "rocks_ground_01_diff.jpg"),
        normal: of("quarry", "rocks_ground_01_nor_gl.jpg"), px: 1024, repeat: 82, roughness: [0.75, 0.95, 0.95], albedo: 0.52 },
      { id: "quarry_wall", use: "cliff faces, rock blocks, lips, rock steps, scatter, braziers, the shelf face",
        diffuse: of("quarry", "quarry_wall_diff.jpg"), normal: of("quarry", "quarry_wall_nor_gl.jpg"),
        px: 1024, repeat: 74, roughness: 0.9, albedo: 0.5, grainDeg: -35 },
    ],
    // CTF Quarry edge fix: rocky_terrain read as a garden patio (pink flagstones, grass joints); rock_ground is grey-beige
    // broken rock graded to the pit's hue at saturation 0.11, a step darker than the floor, at 3x the old scale
    skirt: { id: "rock_ground", use: "the rim shelf top", diffuse: of("quarry", "rock_ground_diff_512.jpg"),
      px: 512, repeat: 900, roughness: 1, albedo: 0.45 },
  },
};

/** Every file the arena fetches (diffuse and normal of each set, then the skirt). */
export function arenaTextureUrls(arena: ArenaName): string[] {
  const t = ARENA_TEXTURES[arena];
  return [...t.sets, t.skirt].flatMap((s) => (s.normal ? [s.diffuse, s.normal] : [s.diffuse]));
}

/** The URLs the arena actually requests: arenaTextureUrls with the art version in the path, so a regraded texture is
 *  never served stale by CloudFront or the browser (artVersion.ts). Same order. */
export function arenaFetchUrls(arena: ArenaName, ver: string = ART_VER): string[] {
  return arenaTextureUrls(arena).map((u) => artUrl(u, ver));
}

/** GPU bytes of the arena's textures once uploaded: RGBA8 with a full mip chain (x4/3), as tech L3 counts them. */
export function arenaGpuBytes(arena: ArenaName): number {
  const t = ARENA_TEXTURES[arena];
  return [...t.sets, t.skirt].reduce((sum, s) => sum + (s.normal ? 2 : 1) * s.px * s.px * 4 * (4 / 3), 0);
}
