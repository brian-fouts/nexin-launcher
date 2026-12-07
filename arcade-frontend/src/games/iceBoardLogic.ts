// The ice games' 3D board: pure helpers (tested). The server's map letters (arcade-backend escape.py) become the
// shared ice landscape's letters (src/art/terrainLogic.ts).
import { distanceToWalkable, noise2, surfaceOf } from "../art/terrainLogic";

/**
 * Items lie on packed snow. Both ice games skate between snow banks (owner: no open sea in Polar Pickup) with pines
 * (the landscape plants those) and a few snow-capped boulders here, deep in the banks, away from the paths.
 */
export function boardMap(map: string[]): string[] {
  let flat = map.map((row) => row.replace(/[BKTpo*]/g, "_"));
  // a milestone's whole ground pad is brick paving (owner: milestones are ground tiled with bricks)
  const near = (r: number, c: number) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => map[r + dr]?.[c + dc] === "M"));
  flat = flat.map((row, r) => [...row].map((ch, c) => (ch === "_" && near(r, c) ? "M" : ch)).join(""));
  return flat.map((row, r) => [...row].map((ch, c) =>
    surfaceOf(ch) === "drift" && distanceToWalkable(flat, c + 0.5, r + 0.5, 3) >= 1.4 && noise2(c * 0.9, r * 0.9, 17) > 0.8 ? "r" : ch,
  ).join(""));
}

/** Server world units per tile (escape.py T) and metres per tile in the landscape (ICE_SHAPE.tile). */
export const UNITS_PER_TILE = 32;
export const METRES_PER_TILE = 2;

/** A server position (x right, y down, in units) in landscape metres (x right, z down). */
export function toMetres(x: number, y: number): [number, number] {
  const k = METRES_PER_TILE / UNITS_PER_TILE;
  return [x * k, y * k];
}

/** Which board a level needs: rebuilt only when this changes (the same level number in another game is another map). */
export const boardKey = (level: number, map: string[]) => `${level}:${map.join("/")}`;
