// The Ice bank lip (art-director, feedback 2026-12-17 step 8 fix round 1): a defined deadly edge exactly on the
// collision edge, a 2-3 px bright line on the snow side and a thin cold shade on the ice side, within +-2-3 px.
import { describe, expect, it } from "vitest";
import { BankLip, LIP_CHUNK, LIP_PX, NORMAL, SHADE_PX, bankEdges } from "./iceBankLip";

const T = 32;
const MAP = ["#####", "#..m#", "#.###", "#####"];

class FakePath { segs: number[][] = []; moveTo(x: number, y: number) { this.segs.push([x, y]); } lineTo(x: number, y: number) { this.segs[this.segs.length - 1].push(x, y); } }

describe("bankEdges: the collision edges of the snow, merged", () => {
  it("every edge between a snow tile and a path tile, once, with the snow side", () => {
    const e = bankEdges(MAP, T);
    const key = (s: any) => `${s.side}:${s.x0},${s.y0}-${s.x1},${s.y1}`;
    expect(e.map(key).sort()).toEqual([
      "n:32,32-128,32",   // the snow over the 3-tile row (merged run)
      "s:64,64-128,64",   // the snow under (2..3, 1)
      "s:32,96-64,96",    // under (1, 2)
      "e:128,32-128,64",  // right of (3, 1)
      "w:32,32-32,96",    // left of the path's column (merged over 2 rows)
      "e:64,64-64,96",    // right of (1, 2)
    ].sort());
    // every edge has snow on its snow side and path on the other (as escape.py's touching sees tiles)
    for (const s of e) {
      const [nx, ny] = NORMAL[s.side], mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2;
      const at = (d: number) => MAP[Math.floor((my + ny * d) / T)][Math.floor((mx + nx * d) / T)];
      expect(at(1)).toBe("#");
      expect(at(-1)).not.toBe("#");
    }
  });
});

describe("BankLip.draw: a bright line inside the snow and a shade outside it, on the edge", () => {
  const rec = () => {
    const calls: { style: string; w: number; dx: number; dy: number }[] = [];
    let tx = 0, ty = 0;
    const g: any = { save() {}, restore() {}, lineCap: "", strokeStyle: "", lineWidth: 0,
      translate(x: number, y: number) { tx += x; ty += y; },
      stroke() { calls.push({ style: g.strokeStyle, w: g.lineWidth, dx: tx, dy: ty }); } };
    return { g, calls };
  };

  it("at 3 px a unit: the lip spans 0..2.5 px into the snow, the shade 0..2 px onto the ice", () => {
    const lip = new BankLip(MAP, T, () => new FakePath() as any);
    const { g, calls } = rec();
    const px = 3;
    lip.draw(g, [0, 0, 160, 128], px);
    const sides = [...lip.chunks.values()].map((c) => c.side);
    expect(calls).toHaveLength(sides.length * 2);
    calls.forEach((c, i) => {
      const lipPass = i >= sides.length, [nx, ny] = NORMAL[sides[i % sides.length]];
      const off = (c.dx * nx + c.dy * ny) * px, half = (c.w * px) / 2; // along the normal, in screen px
      if (lipPass) { expect(off - half).toBeCloseTo(0); expect(off + half).toBeCloseTo(LIP_PX); expect(LIP_PX).toBeGreaterThanOrEqual(2); expect(LIP_PX).toBeLessThanOrEqual(3); }
      else { expect(off + half).toBeCloseTo(0); expect(off - half).toBeCloseTo(-SHADE_PX); expect(SHADE_PX).toBeLessThanOrEqual(2); }
    });
  });

  it("strokes only the chunks in view; a level's paths are built once", () => {
    const big = Array.from({ length: 40 }, (_, r) => (r % 4 === 1 ? "#" + ".".repeat(78) + "#" : "#".repeat(80)));
    let built = 0;
    const lip = new BankLip(big, T, () => { built++; return new FakePath() as any; });
    const n = built;
    const { g, calls } = rec();
    const span = LIP_CHUNK * T;
    lip.draw(g, [0, 0, span - 2, span - 2], 3);
    expect(built).toBe(n);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.length).toBeLessThan(lip.chunks.size * 2);
  });
});
