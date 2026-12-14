// Inventory plan step 6 (docs/art/chonk-sticks.md "Inventory plan step 6: the Wall"): the Wall's numbers. Damage shows
// only as the wood (4 stages) and a short shudder; planting, the creak-lean and the collapse run on these clocks; the
// drawn wall stands on the server's 24 x 120 rect; nothing but the wood is drawn (owner 2026-12-14: no particles).
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import {
  COLLAPSE, CREAK, FADE, LIE, PLANT, SHUDDER, WALL_FRAME, WALL_H, WALL_HITS, WALL_L, WALL_SCALE, WALL_SECS, WALL_W,
  collapseAt, footprint, leanAt, plantAt, plantedFor, shudderAt, stageOf, touches, wallSprite,
} from "./chonkWallLogic";
import { TAN } from "./chonkFountainLogic";
import { GRAPPLE, HIT0, HIT_DT, RIVER_END, WALL_PERIOD, WALL_SPOTS, bankHits, grappleAt, wallEvents, wallRows } from "./chonkWallScene";

describe("step 6: the Wall's damage stages", () => {
  it("fresh at 10 and 9 hits left, then chipped, split, nearly broken: never better as it takes hits", () => {
    expect([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(stageOf)).toEqual([0, 0, 1, 1, 1, 2, 2, 2, 3, 3]);
    for (let h = WALL_HITS; h > 1; h--) expect(stageOf(h - 1)).toBeGreaterThanOrEqual(stageOf(h));
  });
  it("one sprite per stage and the fallen pose, bank and river", () => {
    expect(wallSprite(0, false)).toBe("wall-s0.webp");
    expect(wallSprite(3, true)).toBe("wall-s3-river.webp");
    expect(wallSprite("fallen", true)).toBe("wall-fallen-river.webp");
  });
});

describe("step 6: planting, shudder, lean and collapse timing", () => {
  it("the stakes drive down from above over 0.25 s, no pop-in", () => {
    expect(PLANT).toBe(0.25);
    expect(plantAt(0).dy).toBeLessThan(-30);
    expect(plantAt(0).alpha).toBe(0);
    expect(plantAt(PLANT * 0.5).dy).toBeLessThan(0);
    expect(plantAt(PLANT)).toEqual({ dy: 0, alpha: 1 });
    expect(plantedFor(10 * WALL_SECS)).toBe(0);
    expect(plantedFor(10 * (WALL_SECS - 2.5))).toBeCloseTo(2.5);
  });
  it("a hit is a 0.15 s shudder and nothing after", () => {
    expect(SHUDDER).toBe(0.15);
    expect(Math.abs(shudderAt(0.02))).toBeGreaterThan(0.3);
    expect(shudderAt(SHUDDER)).toBe(0);
    expect(shudderAt(-0.01)).toBe(0);
  });
  it("no lean until the last 3 s, then a lean that grows toward the end", () => {
    expect(CREAK).toBe(3);
    for (const t of [0, 1.3, 2.7]) expect(leanAt(CREAK + 0.01, t)).toBe(0);
    expect(Math.abs(leanAt(1.5, 0))).toBeGreaterThan(0.02);
    expect(leanAt(0.05, 0)).toBeGreaterThan(leanAt(1.5, 0));
  });
  it("collapses over 0.4 s, lies a moment, fades over 0.5 s", () => {
    expect(COLLAPSE).toBe(0.4); expect(FADE).toBe(0.5);
    expect(collapseAt(0)).toMatchObject({ fall: 0, stand: 1, fallen: 0, done: false });
    expect(collapseAt(COLLAPSE).fall).toBeCloseTo(Math.PI / 2);
    expect(collapseAt(COLLAPSE).stand).toBeCloseTo(0);
    expect(collapseAt(COLLAPSE + LIE).fallen).toBe(1);
    expect(collapseAt(COLLAPSE + LIE + FADE / 2).fallen).toBeCloseTo(0.5);
    expect(collapseAt(COLLAPSE + LIE + FADE).done).toBe(true);
  });
});

describe("step 6: the drawn wall stands on the server's rect", () => {
  it("the footprint is chonk.py's 24 x 120 Wall rect centred on the row", () => {
    expect([WALL_W, WALL_L, WALL_HITS, WALL_SECS]).toEqual([24, 120, 10, 60]);
    expect(footprint(380, 250)).toEqual([368, 190, 24, 120]);
  });
  it("the sprite frame holds the footprint, the stakes' height and the shadow, at most 512 px", () => {
    const { x0, y0, w, h } = WALL_FRAME;
    expect(x0).toBeLessThanOrEqual(-WALL_W / 2);
    expect(x0 + w).toBeGreaterThanOrEqual(WALL_W / 2);
    expect(y0).toBeLessThanOrEqual(-WALL_L / 2 - WALL_H * TAN);
    expect(y0 + h).toBeGreaterThanOrEqual(WALL_L / 2);
    expect(Math.max(w, h) * WALL_SCALE).toBeLessThanOrEqual(512);
  });
  it("a bounce or a bite touches the wall it hit, not one far away", () => {
    expect(touches(393, 250, 380, 250)).toBe(true);
    expect(touches(500, 250, 380, 250)).toBe(false);
  });
});

describe("step 6: the preview's scene", () => {
  it("the bank Wall takes its 10 hits and breaks; the river one times out; the grapple bites then pulls", () => {
    expect(bankHits(0)).toBe(10);
    expect(bankHits(HIT0 + 9 * HIT_DT)).toBe(0);
    expect(wallRows(0.1).length).toBe(2);
    expect(wallRows(RIVER_END + 0.05).filter((r) => r[2] === WALL_SPOTS.river.x)).toEqual([]);
    expect(wallRows(WALL_PERIOD - 0.1)).toEqual([]);
    expect(grappleAt((GRAPPLE.BITE + GRAPPLE.PULL1) / 2).rows[0][3]).toBe("p");
    const ev = wallEvents(0, WALL_PERIOD).map((e) => e.k);
    expect(ev.filter((k) => k === "boing").length).toBe(10);
    expect(ev).toContain("grapple");
    expect(ev).toContain("wall_down");
  });
});

describe("step 6: only the wood is drawn (owner 2026-12-14)", () => {
  it("chonkWall.ts draws sprites and the lodged hook: no arcs, text, strokes, particles or tint", () => {
    const src = readFileSync(new URL("./chonkWall.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    for (const bad of ["arc(", "fillText", "strokeRect", "stroke(", "fillRect", "particle", "splinter", "shadowBlur", "filter ="]) expect(src).not.toContain(bad);
  });
});
