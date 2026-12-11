// Castle Squabble placement (owner 2026-12-11: "snap all towers to a grid so they are easier to place efficiently";
// docs/arcade/castle-squabble.md "Feedback 2026-12-11" step 1): a building stands on the centre of one CELL slot of your
// team's build area, one building a slot (the server, arcade-backend castle.py build(), snaps the same way). Pure.
export interface Zone { x0: number; y0: number; w: number; h: number; cell: number }

/** The slot (column, row) under (x, y), or null outside the area. */
export function slotAt(z: Zone, x: number, y: number): [number, number] | null {
  const c = Math.floor((x - z.x0) / z.cell), r = Math.floor((y - z.y0) / z.cell);
  const cols = Math.round(z.w / z.cell), rows = Math.round(z.h / z.cell);
  return c >= 0 && c < cols && r >= 0 && r < rows ? [c, r] : null;
}

/** The centre of slot (c, r). */
export const slotCenter = (z: Zone, c: number, r: number): [number, number] => [z.x0 + (c + 0.5) * z.cell, z.y0 + (r + 0.5) * z.cell];

/** Where a building would stand for the pointer at (x, y): the centre of the slot under it, and whether that slot is
 *  free (`taken`: the centres of your team's buildings). Outside the area: the pointer itself, not ok. */
export function placeAt(z: Zone, taken: [number, number][], x: number, y: number): { x: number; y: number; ok: boolean; slot: [number, number] | null } {
  const slot = slotAt(z, x, y);
  if (!slot) return { x, y, ok: false, slot: null };
  const [cx, cy] = slotCenter(z, slot[0], slot[1]);
  const free = taken.every(([bx, by]) => Math.abs(bx - cx) >= z.cell / 2 || Math.abs(by - cy) >= z.cell / 2);
  return { x: cx, y: cy, ok: free, slot };
}

/** The slot grid's cache key: the cached path is rebuilt only when the area changes (art brief step 1, U10). */
export const gridKey = (z: Zone) => `${z.x0},${z.y0},${z.w},${z.h},${z.cell}`;

/** The inner slot boundaries of the area as line segments [x1, y1, x2, y2] (world units): (cols - 1) + (rows - 1)
 *  lines; the area's edge is drawn apart (its existing 2 px line). */
export function gridLines(z: Zone): [number, number, number, number][] {
  const cols = Math.round(z.w / z.cell), rows = Math.round(z.h / z.cell), out: [number, number, number, number][] = [];
  for (let c = 1; c < cols; c++) out.push([z.x0 + c * z.cell, z.y0, z.x0 + c * z.cell, z.y0 + z.h]);
  for (let r = 1; r < rows; r++) out.push([z.x0, z.y0 + r * z.cell, z.x0 + z.w, z.y0 + r * z.cell]);
  return out;
}

/** The grid's look (docs/art/castle-squabble.md step 1): bone-grey hairlines, the slot under the cursor brighter, an
 *  invalid slot muted brick red; the ghost is the real sprite, translucent (desaturated and fainter when invalid). */
export const GRID_STYLE = {
  line: "rgba(232,226,210,0.22)", hover: "rgba(232,226,210,0.45)", bad: "rgba(150,52,40,0.6)",
  ghost: 0.55, ghostBad: 0.35,
} as const;
