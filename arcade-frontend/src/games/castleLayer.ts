// Castle Squabble's building layers (docs/tech/castle-squabble.md U7): the buildings are static between building
// snapshots, so each team's buildings are drawn into one cached canvas at the current zoom step and the frame draws
// at most 2 images for all 312 of them. Pure (tested); castle.ts owns the canvases.

/** What a layer was drawn from: the team's building rows (id, kind, colour, x, y, damaged, level), the zoom step and
 *  whether every sprite was ready (a layer drawn with a placeholder is drawn again once the sprites come in). */
export type LayerState = { sig: string; scale: number; complete: boolean; t: number };

/** An incomplete layer (sprites still being made, a few a frame) is drawn again at most this often (ms). */
export const RETRY_MS = 100;

/** One snapshot building row (castle.py view `b`): [id, kind, team, colour, x, y, hp 0..1, mine, level?]. */
export type BuildingRow = [number, string, number, number, number, number, number, boolean, number?];

/** The layer's signature for team `tm`: changes when a building comes or goes, changes kind, colour, damage state or
 *  level; hp moving within "damaged" doesn't (the bars are drawn on the overlay). */
export function layerSig(rows: readonly BuildingRow[], tm: number): string {
  let s = "";
  for (const r of rows) if (r[2] === tm) s += `${r[0]}:${r[1]}:${r[3]}:${r[4]}:${r[5]}:${r[6] < 1 ? 1 : 0}:${r[8] ?? 1};`;
  return s;
}

/** The zoom step a layer is drawn at: screen px per world unit (dpr capped at 2, U7), to 1/20. */
export const layerScale = (s: number, dpr: number) => Math.max(0.05, Math.round(s * Math.min(2, dpr || 1) * 20) / 20);

/** Must the layer be drawn again? A new list (or damage / level) or zoom step: yes; the same and complete: no;
 *  incomplete: every RETRY_MS. */
export function layerNeedsRedraw(prev: LayerState | null, next: { sig: string; scale: number }, now = 0): boolean {
  if (!prev || prev.sig !== next.sig || prev.scale !== next.scale) return true;
  return !prev.complete && now - prev.t >= RETRY_MS;
}

/** The world rectangle a layer covers: the union of its buildings' sprite boxes (`box(row)` -> [x0, y0, w, h]),
 *  null for no buildings. */
export function layerBounds<T>(rows: readonly T[], box: (r: T) => [number, number, number, number]): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rows) {
    const [x, y, w, h] = box(r);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
  }
  return x0 === Infinity ? null : [x0, y0, x1 - x0, y1 - y0];
}

/** Bytes of a layer canvas (RGBA), for the sprite budget (U7: layers count in spriteMB). */
export const layerBytes = (w: number, h: number) => w * h * 4;

/** Building rows grouped by (kind, level): a layer asks for its sprites in this order, so one per-(kind, level) bake
 *  makes all its colours' composites before the bake cache (castleSpriteLogic BASE_CAP) drops it. */
export function byKindLevel(a: BuildingRow, b: BuildingRow): number {
  return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : (a[8] ?? 1) - (b[8] ?? 1);
}
