import { describe, expect, it } from "vitest";
import { bloodBurst, chainLinks, stepDrops } from "./chonkArtLogic";

describe("Chonk Sticks art", () => {
  it("lays chain links evenly along the throw, alternating flat and edge-on", () => {
    const links = chainLinks(0, 0, 90, 0, 9);
    expect(links).toHaveLength(10);
    expect(links[0].x).toBeCloseTo(4.5);
    expect(links[9].x).toBeCloseTo(85.5);
    expect(links.map((l) => l.edge).slice(0, 4)).toEqual([false, true, false, true]);
    expect(chainLinks(0, 0, 3, 0)).toEqual([]);
  });

  it("erupts blood up and out, mostly away from the hook, and it lands as splatter", () => {
    let s = 1;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const drops = bloodBurst(100, 100, 0, 30, rand);
    expect(drops).toHaveLength(30);
    expect(drops.filter((d) => d.vx > 0).length).toBeGreaterThan(18); // the spray goes the way the hook pulled
    for (let i = 0; i < 120; i++) stepDrops(drops, 1 / 60);
    expect(drops.every((d) => d.landed && d.h === 0)).toBe(true);
    const spot = drops.map((d) => [d.x, d.y]);
    stepDrops(drops, 1);
    expect(drops.map((d) => [d.x, d.y])).toEqual(spot); // splatter stays put
  });
});
