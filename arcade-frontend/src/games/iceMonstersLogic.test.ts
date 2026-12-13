import { describe, expect, it } from "vitest";
import { beastFor, headingFrom, placeMonsters, spinToward } from "./iceMonstersLogic";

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

describe("pacing monsters turn round on the spot (owner: at most ~5 frames, not running backwards meanwhile)", () => {
  it("a half turn takes at most 5 frames at 60 fps, the short way round", () => {
    let h = 0;
    let frames = 0;
    while (h !== Math.PI && frames < 20) { h = spinToward(h, Math.PI, 1 / 60); frames++; }
    expect(frames).toBeLessThanOrEqual(5);
    expect(spinToward(3, -3, 1 / 600)).toBeGreaterThan(3); // across the +-pi seam: the short way
  });

  it("takes the server's facing (patrols face back while paused at an end)", () => {
    // facing +x in server coordinates -> heading pi/2 (atan2(x, z)); facing +y -> heading 0
    const [a, b] = placeMonsters([{ k: "patrol", p: [[16, 48], [16, 80]], f: [0, Math.PI / 2] }]);
    expect(a.face).toBeCloseTo(Math.PI / 2);
    expect(b.face).toBeCloseTo(0);
    expect(placeMonsters([{ k: "spin", p: [[1, 1]] }])[0].face).toBeUndefined();
  });
});

import { ICE_ROSTER, characterFor } from "./iceMonstersLogic";
describe("goblins, trolls and centaurs are real characters (owner: nothing invisible should kill a person)", () => {
  it("maps each to its art package model, and trolls are the biggest", () => {
    expect(characterFor("pack")?.model).toBe("goblin");
    expect(characterFor("guard")?.model).toBe("troll");
    expect(characterFor("charge")?.model).toBe("centaur");
    expect(characterFor("patrol")).toBeNull();
    expect(ICE_ROSTER.guard.height).toBeGreaterThan(ICE_ROSTER.charge.height);
    expect(ICE_ROSTER.charge.height).toBeGreaterThan(ICE_ROSTER.pack.height);
  });
});

describe("players in the ice games are Menagerie heroes, not circles", () => {
  it("maps colour slots to the four heroes and places only the living", async () => {
    const { heroKind, placeHeroes, ICE_ROSTER } = await import("./iceMonstersLogic");
    expect([0, 1, 2, 3, 4, 7].map(heroKind)).toEqual(["hero0", "hero1", "hero2", "hero3", "hero0", "hero3"]);
    for (const k of ["hero0", "hero1", "hero2", "hero3"]) expect(ICE_ROSTER[k].model).toBeTruthy();
    const out = placeHeroes([{ id: "a", al: true, c: 2, x: 32, y: 64, a: 0 }, { id: "b", al: false, c: 1, x: 0, y: 0 }]);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("hero2");
    expect(out[0].id).toBe("p:a");
    expect(out[0].face).toBeCloseTo(Math.PI / 2); // facing +x on the server is +x in metres: atan2(1, 0)
  });

  it("heroes stand idle when stopped and slide with still legs on ice (owner: no running in place)", async () => {
    const { heroStill, placeHeroes, HERO_STILL_SPEED } = await import("./iceMonstersLogic");
    expect(heroStill(0, false)).toBe(true); // standing on snow: idle, not running in place
    expect(heroStill(HERO_STILL_SPEED / 2, false)).toBe(true);
    expect(heroStill(5, false)).toBe(false); // running on snow
    expect(heroStill(5, true)).toBe(true); // on ice: slides, legs don't cycle
    const [p] = placeHeroes([{ id: "a", al: true, c: 0, x: 0, y: 0, ice: true }]);
    expect(p.hero).toBe(true);
    expect(p.ice).toBe(true);
    expect(placeHeroes([{ id: "b", al: true, c: 0, x: 0, y: 0 }])[0].ice).toBe(false);
  });
});
