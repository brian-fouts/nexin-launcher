import { describe, expect, it } from "vitest";
import { grassBlades, PAVE_PAD, PAVE_R, PAVE_SHADOW, PAVING_LEVELS, PAVING_UNITS, PAVING_URL, pavingLevel, pavingRect, pavingScale } from "./castleGround";
import castleSrc from "./castle.ts?raw";

describe("Castle Squabble paving (owner: bricks way smaller, grey)", () => {
  it("one texture repeat is 56 game units: ~7 setts, a sett about a fifth of a 42-unit tower", () => {
    expect(PAVING_UNITS).toBe(56);
    const sett = PAVING_UNITS / 7;
    expect(sett / 42).toBeLessThanOrEqual(0.25);
    for (const l of PAVING_LEVELS) expect(pavingScale(l) * l).toBeCloseTo(PAVING_UNITS);
  });

  it("the texture is the graded Poly Haven scan, at most 1024 px", () => {
    expect(PAVING_URL).toMatch(/cobblestone_floor_08_diff_1k\.jpg$/);
    expect(Math.max(...PAVING_LEVELS)).toBeLessThanOrEqual(1024);
  });

  it("picks the smallest mip level at least as big as the tile on screen (no shimmer, no blow-up)", () => {
    expect(pavingLevel(20)).toBe(64);
    expect(pavingLevel(64)).toBe(64);
    expect(pavingLevel(65)).toBe(128);
    expect(pavingLevel(56 * 0.6 * 2)).toBe(128); // full map on a Retina screen
    expect(pavingLevel(56 * 2 * 2)).toBe(256); // 2x zoom
    expect(pavingLevel(5000)).toBe(1024);
  });
});

describe("paving tile repeat hidden (art-director, step 8 review)", () => {
  it("a low-frequency tone, its repeat far bigger than and out of step with the texture's", async () => {
    const { TONE_UNITS, TONE_PX, toneAt } = await import("./castleGround");
    expect(TONE_UNITS).toBeGreaterThan(10 * PAVING_UNITS);
    expect(TONE_UNITS % PAVING_UNITS).not.toBe(0);
    const vals: number[] = [];
    for (let y = 0; y < TONE_PX; y += 2) for (let x = 0; x < TONE_PX; x += 2) vals.push(toneAt(x, y));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.12); // around soft-light neutral: no overall darkening
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(0.3); // visible patches
    for (let i = 0; i < TONE_PX; i += 7) { // seamless: the tile's edges meet
      expect(toneAt(0, i)).toBeCloseTo(toneAt(TONE_PX, i), 6);
      expect(toneAt(i, 0)).toBeCloseTo(toneAt(i, TONE_PX), 6);
    }
  });
});

describe("M6: the ground costs the same on a map five screens long", () => {
  const CX = [1005, 11005], CY = 525;
  it("only the visible part of the paving is drawn, rounded only at its real ends", () => {
    const mid = pavingRect(CX[0], CX[1], CY, 4800, 7200)!;
    expect(mid).toEqual({ x: 4760, y: CY - PAVE_PAD, w: 2480, h: 2 * PAVE_PAD, r: [0, 0, 0, 0] });
    const west = pavingRect(CX[0], CX[1], CY, 0, 2457)!;
    expect(west.x).toBe(CX[0] - PAVE_PAD);
    expect(west.r).toEqual([PAVE_R, 0, 0, PAVE_R]);
    const east = pavingRect(CX[0], CX[1], CY, 12010 - 2457, 12010)!;
    expect(east.x + east.w).toBe(CX[1] + PAVE_PAD);
    expect(east.r).toEqual([0, PAVE_R, PAVE_R, 0]);
    const all = pavingRect(CX[0], CX[1], CY, -1e6, 1e6)!; // the bench's whole-map view: the full lane, both ends
    expect([all.x, all.w, all.r]).toEqual([CX[0] - PAVE_PAD, CX[1] - CX[0] + 2 * PAVE_PAD, [PAVE_R, PAVE_R, PAVE_R, PAVE_R]]);
    expect(pavingRect(CX[0], CX[1], CY, 0, 700)).toBeNull(); // only grass on screen
    for (let x = 0; x < 12010; x += 500) { // never wider than the view (+ margins), whatever the map's length
      const r = pavingRect(CX[0], CX[1], CY, x, x + 2457);
      if (r) expect(r.w).toBeLessThanOrEqual(2457 + 80);
    }
  });

  it("no per-frame shadow blur or createPattern in the ground pass; grass only over the visible rect", () => {
    const ground = castleSrc.slice(castleSrc.indexOf("// grass all round"), castleSrc.indexOf("// build zones"));
    expect(ground).not.toMatch(/shadowBlur|createPattern|fillRect\(0, 0, g\.w/);
    expect(ground).toMatch(/pavingRect\(/);
    expect(PAVE_SHADOW.length).toBeLessThanOrEqual(2);
  });
});

describe("Castle Squabble grass tile is seamless (art-director 2026-12-13: a faint line across the grass every tile)", () => {
  const S = 128;
  /** Blade cover of each pixel row of the tile (vertical length of blade inside the row), blades clipped to the tile. */
  const rowCover = (blades: number[][]) => {
    const rows = new Array(S).fill(0);
    for (const [, y0, , y1] of blades) {
      const a = Math.max(0, Math.min(y0, y1)), b = Math.min(S, Math.max(y0, y1));
      for (let y = Math.floor(a); y < b; y++) rows[y] += Math.min(b, y + 1) - Math.max(a, y);
    }
    return rows;
  };
  const band = (rows: number[], y0: number, y1: number) => rows.slice(y0, y1).reduce((n, v) => n + v, 0) / (y1 - y0);
  it("the edge rows are as grassy as the rest (blades cut at an edge come in on the other side)", () => {
    const all = grassBlades(S);
    const rows = rowCover(all), mean = band(rows, 0, S);
    expect(band(rows, 0, 4) / mean).toBeGreaterThan(0.85);
    expect(band(rows, S - 4, S) / mean).toBeGreaterThan(0.85);
    // without the wrapped copies the bottom rows were bare (blades grow up out of them, none come in from the next
    // tile): about half as grassy, the line the art-director saw
    const first = rowCover(grassBlades(S, false));
    expect(band(first, S - 4, S) / band(first, 0, S)).toBeLessThan(0.6);
  });
  it("every blade crossing an edge has its twin one tile over", () => {
    const all = grassBlades(S), key = (b: number[]) => b.slice(0, 4).map((v) => v.toFixed(3)).join(",");
    const have = new Set(all.map(key));
    for (const b of all) {
      if (Math.min(b[1], b[3]) < 0) expect(have.has(key([b[0], b[1] + S, b[2], b[3] + S]))).toBe(true);
      if (Math.min(b[0], b[2]) < 0) expect(have.has(key([b[0] + S, b[1], b[2] + S, b[3]]))).toBe(true);
    }
  });
});
