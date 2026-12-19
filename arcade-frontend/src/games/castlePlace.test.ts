import { describe, expect, it } from "vitest";
import { GRID_STYLE, castleCell, gridKey, gridLines, placeAt, slotAt, slotCenter, type Zone } from "./castlePlace";
import castleSrc from "./castle.ts?raw";

// castle.py (plan "Feedback 2026-12-11" step 1): the West area, 12 x 13 slots of 75 from (30, 37.5)
const Z: Zone = { x0: 30, y0: 37.5, w: 900, h: 975, cell: 75 };

describe("castle placement snaps to the slot grid (owner 2026-12-11)", () => {
  it("snaps the pointer to the centre of the slot under it", () => {
    const [cx, cy] = slotCenter(Z, 4, 7);
    expect([cx, cy]).toEqual([30 + 4.5 * 75, 37.5 + 7.5 * 75]);
    expect(placeAt(Z, [], cx + 20, cy - 30)).toEqual({ x: cx, y: cy, ok: true, slot: [4, 7] });
    expect(placeAt(Z, [], cx + 37.4, cy + 37.4).slot).toEqual([4, 7]);
    expect(placeAt(Z, [], cx + 37.6, cy).slot).toEqual([5, 7]);
  });
  it("a taken slot is not ok; the slot beside it is", () => {
    const [cx, cy] = slotCenter(Z, 2, 2);
    expect(placeAt(Z, [[cx, cy]], cx - 30, cy + 30).ok).toBe(false);
    expect(placeAt(Z, [[cx, cy]], cx + 40, cy).ok).toBe(true);
  });
  it("outside the area: no slot, not ok", () => {
    for (const [x, y] of [[29, 200], [931, 200], [200, 37], [200, 1013]]) {
      expect(slotAt(Z, x, y)).toBeNull();
      expect(placeAt(Z, [], x, y).ok).toBe(false);
    }
    expect(slotAt(Z, 30, 37.5)).toEqual([0, 0]);
    expect(slotAt(Z, 929.9, 1012.4)).toEqual([11, 12]);
  });
  it("grid: 11 + 12 inner lines, one cached path per area (key)", () => {
    const lines = gridLines(Z);
    expect(lines).toHaveLength(11 + 12);
    expect(lines[0]).toEqual([105, 37.5, 105, 1012.5]);
    expect(lines[11]).toEqual([30, 112.5, 930, 112.5]);
    expect(gridKey(Z)).toBe(gridKey({ ...Z }));
    expect(gridKey(Z)).not.toBe(gridKey({ ...Z, x0: 4120 }));
  });
  it("the art brief's look: bone grey, no neon", () => {
    expect(GRID_STYLE.line).toBe("rgba(232,226,210,0.22)");
    expect(GRID_STYLE.hover).toBe("rgba(232,226,210,0.45)");
    expect(GRID_STYLE.bad).toBe("rgba(150,52,40,0.6)");
    expect([GRID_STYLE.ghost, GRID_STYLE.ghostBad]).toEqual([0.55, 0.35]);
  });
});

// owner 2026-12-19 (06eabe1b, plan "Feedback 2026-12-19" step 2, CQ4): the whole area behind the castle, 13 x 14 slots
// from the map's edge, full height; the castle's own cells refused (castle.py castle_cell, the same formula)
describe("castle build area: everything behind the castle", () => {
  const W = 5050;
  const west: Zone = { x0: 0, y0: 0, w: 975, h: 1050, cell: 75, castle: { x: 1005, y: 525, r: 60 } };
  const east: Zone = { x0: W - 975, y0: 0, w: 975, h: 1050, cell: 75, castle: { x: W - 1005, y: 525, r: 60 } };
  it("the four corners take a building on both sides", () => {
    for (const [c, r] of [[0, 0], [12, 0], [0, 13], [12, 13]]) {
      const [x, y] = slotCenter(west, c, r);
      expect(placeAt(west, [], x, y).ok, `west ${c},${r}`).toBe(true);
      const [ex, ey] = slotCenter(east, 12 - c, r);
      expect(placeAt(east, [], ex, ey).ok, `east ${12 - c},${r}`).toBe(true);
    }
  });
  it("the castle's cells are refused: West (12, 6), (12, 7); East (0, 6), (0, 7); the rest of both castle-side columns builds", () => {
    const bad = (z: Zone) => {
      const out: string[] = [];
      for (let c = 0; c < 13; c++) for (let r = 0; r < 14; r++) { const [x, y] = slotCenter(z, c, r); if (!slotAt(z, x, y)) out.push(`${c},${r}`); }
      return out;
    };
    expect(bad(west)).toEqual(["12,6", "12,7"]);
    expect(bad(east)).toEqual(["0,6", "0,7"]);
    expect(castleCell(west, 11, 6)).toBe(false);
    expect(placeAt(west, [], ...slotCenter(west, 12, 6)).ok).toBe(false);
    expect(13 * 14 - bad(west).length).toBe(180);
  });
  it("castle.ts gives the placement zone its castle", () => {
    expect(castleSrc).toMatch(/castle: \{ x: g\.cx\[g\.me\.tm\], y: g\.cyy, r: g\.cr \}/);
  });
});
