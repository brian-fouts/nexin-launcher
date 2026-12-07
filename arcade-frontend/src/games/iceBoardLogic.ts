// The ice games' 3D board: pure helpers (tested). The server's map letters (arcade-backend escape.py) become the
// shared ice landscape's letters (src/art/terrainLogic.ts).

/** Items lie on packed snow; in Polar Pickup the deadly tiles are the open sea, not snow drifts. */
export function boardMap(map: string[], polar: boolean): string[] {
  return map.map((row) => row.replace(/[Bpo*]/g, "_").replace(/#/g, polar ? "~" : "#"));
}

/** Server world units per tile (escape.py T) and metres per tile in the landscape (ICE_SHAPE.tile). */
export const UNITS_PER_TILE = 32;
export const METRES_PER_TILE = 2;

/** A server position (x right, y down, in units) in landscape metres (x right, z down). */
export function toMetres(x: number, y: number): [number, number] {
  const k = METRES_PER_TILE / UNITS_PER_TILE;
  return [x * k, y * k];
}

/** Which board a level needs: rebuilt only when this changes. */
export const boardKey = (level: number, polar: boolean) => `${level}:${polar ? "polar" : "ice"}`;
