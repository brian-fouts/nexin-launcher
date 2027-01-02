// Nexin Siege: the map file as the page reads it (arcade-backend/arcade/games/siege_map.py). Fetched once (mapUrl).
export const OPEN = 0, WALL = 1, LOW = 2, SILL = 3, KERB = 4;
/** a barricade (siegeWorks.ts): stops feet, and shots as low cover does, which end there */
export const WORKS = 5;

/** The map a server plays on, by the hash of its contents: a server of the release before may still play on the map of that time. */
export const mapUrl = (id: string, hash: string): string => `/siege/${encodeURIComponent(id)}.${encodeURIComponent(hash)}.json`;

export interface MapFile {
  id: string; name: string; size: number; landscape: number; cells: string;
  /** x, y, width, height */
  safe: number[][];
  mode: { kind: string };
  /** x, y: cells that are wall in `cells` but only its 0.3 m foot: they stop feet and wheels, not sight or shots */
  kerbs?: number[][];
  /** what to draw: the floor of each cell (0 open ground, 1 grey, 2 olive, 3 rust, packed like `cells`) */
  floors?: string;
  /** kind, x, y of its north-west cell: the kit piece each low cover is */
  props?: [string, number, number][];
  /** middle and radius in metres, 1 as tall as a wall or 0 low: what is solid under it is the rock */
  rocks?: [number, number, number, number][];
  /** the middles of the dirt roads, in metres: ground colour only, 2 m to each side */
  roads?: Roads;
}

export class SiegeMap {
  readonly size: number;
  readonly cells: Uint8Array;
  readonly haven: Uint8Array;
  constructor(file: MapFile) {
    const n = this.size = file.size, raw = atob(file.cells);
    this.cells = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) this.cells[i] = (raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3;
    for (const [x, y] of file.kerbs ?? []) this.cells[y * n + x] = KERB;
    this.haven = new Uint8Array(n * n);
    for (const [x, y, w, h] of file.safe) for (let j = y; j < y + h; j++) this.haven.fill(1, j * n + x, j * n + x + w);
  }
  /** The vehicles that feet and wheels stop at: as the server told of them last. Not the one you sit in. */
  cars: { x: number; y: number; a: number }[] = [];
  /** What is in this cell. Past the edge is landscape: as wall. */
  at(cx: number, cy: number): number {
    return cx >= 0 && cy >= 0 && cx < this.size && cy < this.size ? this.cells[cy * this.size + cx] : WALL;
  }
  /** This cell is something else from now on, on this page. */
  put(cx: number, cy: number, c: number): void { if (cx >= 0 && cy >= 0 && cx < this.size && cy < this.size) this.cells[cy * this.size + cx] = c; }
  isHaven(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.size && cy < this.size && this.haven[cy * this.size + cx] === 1;
  }
}

export type Roads = readonly (readonly (readonly [number, number])[])[];
/** m: from a dirt road's middle to its edge */
export const ROAD = 2;
/** m to the middle of the nearest road; 99 where there is none. */
export function offRoad(roads: Roads, x: number, y: number): number {
  let best = 99;
  for (const r of roads) for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], u = r[i][0] - ax, v = r[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1)));
    best = Math.min(best, Math.hypot(x - ax - u * t, y - ay - v * t));
  }
  return best;
}
