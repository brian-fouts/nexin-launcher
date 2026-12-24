// Shroom World's smooth path edge (feedback 116b1cba): organic, but honest about where the ground is. The server tests
// the player's centre against the square tiles, so the drawn outline must stay close to them.
import { describe, expect, it } from "vitest";
import bands from "./shroomBands.fixture.json"; // the real L1 and L5 maps
import { addLoops, cutLoops, MAX_OVER, MAX_SHAVE, pathOutline, type Loop } from "./shroomOutline";

const T = 32, PLAYER_R = 9; // escape.py R
const real = bands as unknown as Record<string, { map: string[] }>;
const MAPS: Record<string, string[]> = {
  L1: real.L1.map, L5: real.L5.map,
  "one-wide twists": ["#########", "#__###__#", "##_#_#_##", "##___#_##", "######_##", "#______##", "#########"],
  "diagonal touch": ["######", "#__###", "#__###", "###__#", "###__#", "######"],
  "other diagonal": ["######", "###__#", "#_#__#", "##_###", "#_####", "######"],
  "single islands": ["#####", "#_#_#", "#####", "#_###", "#####"],
  "to the border": ["__##", "____", "#_#_", "____"],
  "holes": ["#######", "#_____#", "#_#___#", "#___#_#", "#__##_#", "#_____#", "#######"],
};
const open = (m: string[], x: number, y: number) => (m[Math.floor(y / T)]?.[Math.floor(x / T)] ?? "#") !== "#";

/** Where the line at height `y` crosses the loops (sorted x): between the 1st and 2nd is ground, and so on. */
function crossings(loops: Loop[], y: number): number[] {
  const xs: number[] = [];
  for (const l of loops) for (let i = 0; i < l.length; i += 2) {
    const j = (i + 2) % l.length, y0 = l[i + 1], y1 = l[j + 1];
    if (y0 > y !== y1 > y) xs.push(l[i] + ((y - y0) / (y1 - y0)) * (l[j] - l[i]));
  }
  return xs.sort((a, b) => a - b);
}
/** Distance from (x, y) to the nearest tile that is open (`want`) or void (!want), up to about a tile. */
function toTile(m: string[], x: number, y: number, want: boolean): number {
  const c0 = Math.floor(x / T), r0 = Math.floor(y / T);
  let best = Infinity;
  for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = c0 - 1; c <= c0 + 1; c++) {
    if (((m[r]?.[c] ?? "#") !== "#") !== want) continue;
    best = Math.min(best, Math.hypot(Math.max(c * T - x, 0, x - (c + 1) * T), Math.max(r * T - y, 0, y - (r + 1) * T)));
  }
  return best;
}

describe("the outline is honest", () => {
  it("the allowances are a few units, less over the void, and under the player's body radius", () => {
    expect(MAX_OVER).toBeLessThanOrEqual(3);
    expect(MAX_SHAVE).toBeLessThan(PLAYER_R);
  });
  for (const [name, map] of Object.entries(MAPS)) it(`${name}: never over ${MAX_OVER} units into the void, never over ${MAX_SHAVE} short of the ground`, () => {
    const loops = pathOutline(map, T);
    let over = 0, shave = 0;
    const step = map.length > 20 ? 3 : 1;
    for (let y = 0.5; y < map.length * T; y += step) {
      const xs = crossings(loops, y);
      expect(xs.length % 2).toBe(0);
      let k = 0;
      for (let x = 0.5; x < map[0].length * T; x += step) {
        while (k < xs.length && xs[k] <= x) k++;
        const drawn = k % 2 === 1, ground = open(map, x, y);
        if (drawn && !ground) over = Math.max(over, toTile(map, x, y, true));
        if (!drawn && ground) shave = Math.max(shave, toTile(map, x, y, false));
      }
    }
    expect(over).toBeLessThanOrEqual(MAX_OVER);
    expect(shave).toBeLessThanOrEqual(MAX_SHAVE); // how deep the undrawn ground goes, from the nearest void tile
    // and the very tip of every corner of the squares, where the line is furthest away
    for (let r = 1; r < map.length; r++) for (let c = 1; c < map[0].length; c++) {
      const n = [[0, 0], [-1, 0], [0, -1], [-1, -1]].filter(([dc, dr]) => (map[r + dr][c + dc] ?? "#") !== "#").length;
      if (n !== 1 && n !== 3) continue;
      let d = Infinity;
      for (const l of loops) for (let i = 0; i < l.length; i += 2) {
        const j = (i + 2) % l.length, dx = l[j] - l[i], dy = l[j + 1] - l[i + 1], px = c * T - l[i], py = r * T - l[i + 1];
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(px - dx * t, py - dy * t));
      }
      expect(d, `corner ${c},${r}`).toBeLessThanOrEqual(n === 1 ? MAX_SHAVE : MAX_OVER);
    }
  });
  it("every tile of every map has its middle (and a body's width round it) on the drawn path", () => {
    for (const map of Object.values(MAPS)) {
      const loops = pathOutline(map, T);
      map.forEach((row, r) => { for (const dy of [-8, 0, 8]) {
        const xs = crossings(loops, (r + 0.5) * T + dy);
        [...row].forEach((ch, c) => { for (const dx of [-8, 0, 8])
          expect(xs.filter((v) => v <= (c + 0.5) * T + dx).length % 2, `${c},${r}`).toBe(ch === "#" ? 0 : 1); });
      } });
    }
  });
});

describe("the outline is natural", () => {
  it("no hard corners: the line never turns more than 40 degrees at a point", () => {
    for (const [name, map] of Object.entries(MAPS)) {
      if (name === "to the border") continue; // cut straight at the map's edge
      for (const l of pathOutline(map, T)) {
        const p: [number, number][] = [];
        for (let i = 0; i < l.length; i += 2) if (!p.length || Math.hypot(l[i] - p[p.length - 1][0], l[i + 1] - p[p.length - 1][1]) > 0.5) p.push([l[i], l[i + 1]]);
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= 0.5 || Math.hypot(c[0] - b[0], c[1] - b[1]) <= 0.5) continue;
          const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
          expect(Math.abs(Math.atan2(Math.sin(t), Math.cos(t))), name).toBeLessThan((40 * Math.PI) / 180);
        }
      }
    }
  });
  it("a long straight edge wobbles, and the same level always looks the same", () => {
    const map = ["#".repeat(30), "#" + "_".repeat(28) + "#", "#".repeat(30)];
    const [l] = pathOutline(map, T), ys = [];
    for (let i = 0; i < l.length; i += 2) if (l[i] > 80 && l[i] < 860 && l[i + 1] < 48) ys.push(l[i + 1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2);
    expect(pathOutline(map, T)).toEqual(pathOutline(map, T));
  });
  it("one loop a region: diagonal tiles stay apart, islands are their own, holes are cut out", () => {
    expect(pathOutline(MAPS["diagonal touch"], T).length).toBe(2);
    expect(pathOutline(MAPS["single islands"], T).length).toBe(3);
    expect(pathOutline(MAPS.holes, T).length).toBe(3); // the outside and two holes
    expect(pathOutline(["###", "###"], T)).toEqual([]);
  });
  it("stays inside the picture at the map's border (the glowing edge is not cut off)", () => {
    for (const l of pathOutline(MAPS["to the border"], T)) for (const v of l) { expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThanOrEqual(4 * T - 2); }
  });
});

describe("the piece round the view", () => {
  it("fills exactly what the whole outline fills inside the rect, with far fewer points", () => {
    const loops = pathOutline(MAPS.L1, T), rect = [1500, 1000, 2700, 1700] as const, cut = cutLoops(loops, rect);
    const size = (ls: Loop[]) => ls.reduce((a, l) => a + l.length, 0);
    expect(size(cut)).toBeLessThan(size(loops) / 3);
    for (const l of cut) for (let i = 0; i < l.length; i += 2) {
      expect(l[i]).toBeGreaterThanOrEqual(rect[0] - 1e-6); expect(l[i]).toBeLessThanOrEqual(rect[2] + 1e-6);
      expect(l[i + 1]).toBeGreaterThanOrEqual(rect[1] - 1e-6); expect(l[i + 1]).toBeLessThanOrEqual(rect[3] + 1e-6);
    }
    for (let y = rect[1] + 0.7; y < rect[3]; y += 9.3) {
      const a = crossings(loops, y), b = crossings(cut, y);
      for (let x = rect[0] + 0.7; x < rect[2]; x += 9.1)
        expect(b.filter((v) => v <= x).length % 2, `${x},${y}`).toBe(a.filter((v) => v <= x).length % 2);
    }
  });
  it("addLoops draws each loop closed", () => {
    const log: string[] = [];
    addLoops({ moveTo: () => log.push("M"), lineTo: () => log.push("L"), closePath: () => log.push("Z") }, [[0, 0, 1, 0, 1, 1], [5, 5, 6, 5, 6, 6]]);
    expect(log.join("")).toBe("MLLZMLLZ");
  });
});
