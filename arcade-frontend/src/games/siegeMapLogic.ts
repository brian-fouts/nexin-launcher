// Nexin Siege: the map file as the page reads it (arcade-backend/arcade/games/siege_map.py). Fetched once from /siege/<id>.json.
export const OPEN = 0, WALL = 1, LOW = 2, SILL = 3;

export interface MapFile {
  id: string; name: string; size: number; landscape: number; cells: string;
  /** x, y, width, height */
  safe: number[][];
  mode: { kind: string };
}

export class SiegeMap {
  readonly size: number;
  readonly cells: Uint8Array;
  readonly haven: Uint8Array;
  constructor(file: MapFile) {
    const n = this.size = file.size, raw = atob(file.cells);
    this.cells = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) this.cells[i] = (raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3;
    this.haven = new Uint8Array(n * n);
    for (const [x, y, w, h] of file.safe) for (let j = y; j < y + h; j++) this.haven.fill(1, j * n + x, j * n + x + w);
  }
  /** What is in this cell. Past the edge is landscape: as wall. */
  at(cx: number, cy: number): number {
    return cx >= 0 && cy >= 0 && cx < this.size && cy < this.size ? this.cells[cy * this.size + cx] : WALL;
  }
  isHaven(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.size && cy < this.size && this.haven[cy * this.size + cx] === 1;
  }
}
