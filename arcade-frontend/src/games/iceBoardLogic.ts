// The ice games' 3D board: pure helpers (tested). The server's map letters (arcade-backend escape.py) become the
// shared ice landscape's letters (src/art/terrainLogic.ts).
import { distanceToWalkable, noise2, surfaceOf, walkable } from "../art/terrainLogic";
import { bufferTiles } from "./escapeCamera";

/** Tiles of snow drifts (with pines and props) the board builds past the map's edge all round: the escape games'
 *  landscape buffer (plan docs/feedback-2026-12-13.md step 11), so the camera never shows the world's edge. */
export const boardMargin = (map: string[]) => bufferTiles(map[0].length, map.length);

/**
 * Items lie on packed snow. Both ice games skate between snow banks (owner: no open sea in Polar Pickup) with pines
 * (the landscape plants those) and a few snow-capped boulders here, deep in the banks, away from the paths. Polar's
 * rock tiles (r, its land-maze walls) stay rocks: the Terrain page's snow-capped boulders on packed snow.
 */
export function boardMap(map: string[]): string[] {
  let flat = map.map((row) => row.replace(/[BKTo*]/g, "_"));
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

/**
 * The board camera is tilted forward (iceBoardCamera.ts), so a tall pine reaches up the screen over whatever lies
 * just north of it. Pines that would hide a path or the ice are left out: none with walkable ground within `reach`
 * tiles north of it (and a tile either side).
 */
export function pinesClearOfPaths(spots: [number, number, number][], map: string[], reach = 3): [number, number, number][] {
  return spots.filter(([x, z]) => {
    const c0 = Math.floor(x), r0 = Math.floor(z);
    for (let r = r0 - Math.ceil(reach); r <= r0; r++)
      for (let c = c0 - 1; c <= c0 + 1; c++)
        if (walkable(surfaceOf(map[r]?.[c]))) return false;
    return true;
  });
}

/**
 * The board merges its scenery (boulders, pines, props) into one mesh per chunk of this many tiles and material
 * (art/sceneryBatch.ts): Polar Pickup's big maps drew ~1700-2300 meshes a frame (step 11 verifier). A chunk is about a
 * third of a screen across, so chunks out of view (and out of the sun's shadow box) are skipped.
 */
export const SCENERY_CHUNK = 12;

/** Is a point (metres) inside the view [x0, z0, x1, z1] (metres) grown by `margin`? No view = everything is in it. */
export function inView(x: number, z: number, view: [number, number, number, number] | null, margin = 6): boolean {
  return !view || (x >= view[0] - margin && x <= view[2] + margin && z >= view[1] - margin && z <= view[3] + margin);
}

/** A ground box in metres: [x0, z0, x1, z1]. */
export type Box = [number, number, number, number];

/**
 * The landscape buffer (step 11) makes the board ~2x the objects (drift chunks, pine and prop batches past the map's
 * edge). three.js walks every object twice a frame (camera and sun shadow) plus its matrices, so the board's pieces go
 * into cells of CULL_CELL tiles that are hidden whole when out of view: a frame then walks a few dozen cells, not
 * every chunk of the board and its buffer. 2 scenery chunks a cell: on Ice L1 at 4x CPU throttle that walks no more
 * than the board did before the buffer (4 chunks a cell: ~1.4 ms more).
 */
export const CULL_CELL = 2 * SCENERY_CHUNK;
/** Metres kept round the view when culling cells: shadows cast into the view and tall pines leaning in (tilt). */
export const CULL_MARGIN = 16;

/** The cell (key) of a piece by its box's centre (cell = metres); null for a piece wider than a cell (stays out). */
export function cullCellOf(box: Box, cell: number): string | null {
  if (box[2] - box[0] > cell || box[3] - box[1] > cell) return null;
  return `${Math.floor((box[0] + box[2]) / 2 / cell)},${Math.floor((box[1] + box[3]) / 2 / cell)}`;
}

/** Does `box` touch the view grown by `margin` (all metres)? */
export function overlaps(box: Box, view: Box, margin: number): boolean {
  return box[0] <= view[2] + margin && box[2] >= view[0] - margin && box[1] <= view[3] + margin && box[3] >= view[1] - margin;
}
