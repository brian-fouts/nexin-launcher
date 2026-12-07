// Castle Squabble placement (owner: "none of the games should be on a grid system"): a building goes exactly where you
// point, inside your build area, as long as its square footprint doesn't overlap one of your buildings (the server,
// arcade-backend castle.py build(), applies the same rule).
export interface Zone { x0: number; y0: number; w: number; h: number; cell: number }

/** Where a building would stand for the pointer at (x, y), and whether it fits there. */
export function placeAt(z: Zone, mine: [number, number][], x: number, y: number): { x: number; y: number; ok: boolean } {
  const half = z.cell / 2;
  const inside = x >= z.x0 + half && x <= z.x0 + z.w - half && y >= z.y0 + half && y <= z.y0 + z.h - half;
  const free = mine.every(([bx, by]) => Math.abs(bx - x) >= z.cell || Math.abs(by - y) >= z.cell);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, ok: inside && free };
}
