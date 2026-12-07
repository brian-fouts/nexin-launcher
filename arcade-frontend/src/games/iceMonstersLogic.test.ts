import { describe, expect, it } from "vitest";
import { beastFor, headingFrom, placeMonsters } from "./iceMonstersLogic";

describe("ice monsters", () => {
  it("are real beasts, not emoji", () => {
    expect(beastFor("patrol")).toMatchObject({ species: "wolf", variant: "pale" });
    expect(beastFor("chase")).toMatchObject({ species: "bear", polar: true });
    expect(beastFor("spin")).toBe("snowball");
    expect(beastFor("other")).toBeNull();
    expect(beastFor("pack")).toMatchObject({ species: "rat" }); // goblins
    expect(beastFor("guard")).toMatchObject({ species: "bear", variant: "grizzly" }); // trolls
    expect((beastFor("guard") as { scale: number }).scale).toBeGreaterThan(1);
    expect(beastFor("charge")).toMatchObject({ species: "wolf", variant: "black" }); // centaurs
    expect(beastFor("patrol", true)).toMatchObject({ species: "bear", polar: true }); // Polar Pickup: polar bears
  });
  it("places every monster in metres with stable ids", () => {
    const p = placeMonsters([{ k: "patrol", p: [[16, 48]] }, { k: "spin", p: [[32, 32], [64, 32]] }]);
    expect(p.map((m) => m.id)).toEqual(["0.0", "1.0", "1.1"]);
    expect(p[0]).toMatchObject({ kind: "patrol", x: 1, z: 3 });
    expect(p[2]).toMatchObject({ x: 4, z: 2 });
  });
  it("faces the way it moves, and keeps facing when still", () => {
    expect(headingFrom(0, 1, 2)).toBeCloseTo(0);
    expect(headingFrom(1, 0, 2)).toBeCloseTo(Math.PI / 2);
    expect(headingFrom(0, 0, 2)).toBe(2);
  });
});
