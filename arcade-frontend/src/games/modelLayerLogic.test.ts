import { describe, expect, it } from "vitest";
import { BOUNTY_ROSTER, bountyCast, CastFrame, faceFrom, HEROES, IdTable, SHROOM_ROSTER, shroomCast } from "./modelLayerLogic";

describe("Menagerie cast", () => {
  it("gives every string key a stable number", () => {
    const t = new IdTable();
    expect(t.get("a")).toBe(t.get("a"));
    expect(t.get("a")).not.toBe(t.get("b"));
  });

  it("faces the way it moved, and keeps facing when it stops", () => {
    expect(faceFrom(undefined, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(faceFrom({ x: 0, y: 0, heading: 1 }, 5, 0)).toBeCloseTo(0);
    expect(faceFrom({ x: 5, y: 0, heading: 1 }, 5, 0)).toBe(1);
  });

  it("draws every Shroom World player and hazard as a Menagerie character", () => {
    const g = { lvl: { i: 2 }, pl: [{ id: "a", c: 1, x: 10, y: 20, a: 0.5, al: true }, { id: "b", c: 0, x: 0, y: 0, a: 0, al: false }],
      en: [{ k: "patrol", p: [[1, 2]], f: [3] }, { k: "chase", p: [[4, 5]] }, { k: "spin", p: [[9, 9]], c: [7, 8] },
        { k: "boom", p: [[50, 50]], h: [50, 50], s: [10, 50], fz: 0.6, bl: false },
        { k: "boom", by: "fire-dragon", p: [[90, 90]], h: [90, 90], s: [90, 20], fz: 0.1, bl: true }] };
    const cast = shroomCast(g);
    expect(cast.map((c) => c.kind)).toEqual([HEROES[1], "mutant", "nightshade", "troll", "archer", "fire-dragon"]);
    for (const c of cast) expect(SHROOM_ROSTER[c.kind]).toBeTruthy();
    const archer = cast[4];
    expect([archer.x, archer.y]).toEqual([10, 50]); // standing off the path, at its post
    expect(archer.heading).toBeCloseTo(0); // aiming at the spot
    expect(archer.fight).toBe(true); // drawing its bow while the spot fills
    expect(cast[5].fight).toBe(true); // the dragon breathes when it blasts
    expect(new Set(cast.map((c) => c.key)).size).toBe(cast.length);
  });

  it("draws Bounty Hunters' hunters as dagger-wielding ninja assassins, stabbing when mid-stab", () => {
    const cast = bountyCast([{ id: "x", c: 2, x: 1, y: 2, a: 1.5, st: true }]);
    expect(cast).toEqual([{ key: "h:x", kind: "ninja", x: 1, y: 2, heading: 1.5, fight: true }]);
    expect(BOUNTY_ROSTER.ninja.weapon?.kind).toBe("dagger");
  });
});

describe("Shroom World dragons breathe Tower Defense's fire", () => {
  it("only a blasting fire dragon breathes, from its post onto the spot", async () => {
    const { shroomBreaths } = await import("./modelLayerLogic");
    const en = [{ k: "boom", by: "fire-dragon", bl: true, s: [10, 20], h: [110, 20], r: 40 },
      { k: "boom", by: "fire-dragon", bl: false, s: [0, 0], h: [1, 1], r: 40 },
      { k: "boom", bl: true, s: [0, 0], h: [5, 5], r: 20 }];
    const b = shroomBreaths(en);
    expect(b).toHaveLength(1);
    expect([b[0].x, b[0].z, b[0].x2, b[0].z2]).toEqual([10, 20, 110, 20]);
  });
});

// plan docs/feedback-2026-12-13.md step 1c (SW23)
describe("CastFrame: the ModelLayer's per-frame draws", () => {
  const rect = [0, 0, 320, 320] as const; // the game's view plus its margin
  const at = (x: number, y: number, kind = "knight") => ({ key: `${kind}:${x}:${y}`, kind, x, y });
  const off = (d: { key: string; kind: string; x: number; y: number }) =>
    new CastFrame(SHROOM_ROSTER).build([d], rect, 1 / 60).get(d.kind)![0].off;

  it("characters outside the rect are off; one standing just below it still pokes its head in, so stays on", () => {
    expect(off(at(160, 160))).toBe(false);
    expect(off(at(-60, 160))).toBe(true);
    expect(off(at(400, 160))).toBe(true);
    expect(off(at(160, -5))).toBe(true); // above: its body goes up, away from the view
    expect(off(at(160, 320 + 40))).toBe(false); // knight 47 tall, 40 below: its head is in
    expect(off(at(160, 320 + 60))).toBe(true);
    expect(off(at(160, 320 + 120, "fire-dragon"))).toBe(false); // 96 tall flying 40 up
    expect(off(at(-40, 160, "fire-dragon"))).toBe(false); // its wings reach in
  });

  it("allocates nothing once warm: same arrays, draw objects and tint colours every frame", () => {
    const cast = new CastFrame(SHROOM_ROSTER);
    const list = [at(10, 10), { ...at(20, 20, "mutant"), tint: "#ff0000" }, at(30, 30, "troll")];
    const first = cast.build(list, rect, 1 / 60);
    const arrays = [...first.values()], objs = [...first.values()].flat(), tint = first.get("mutant")![0].tint;
    for (let i = 0; i < 5; i++) {
      list[0].x += 1;
      const next = cast.build(list, rect, 1 / 60);
      expect(next).toBe(first);
      expect([...next.values()]).toEqual(arrays);
      [...next.values()].forEach((a, k) => expect(a).toBe(arrays[k]));
      [...next.values()].flat().forEach((d, k) => expect(d).toBe(objs[k]));
      expect(next.get("mutant")![0].tint).toBe(tint);
    }
    expect(first.get("knight")![0].heading).toBeCloseTo(0); // faces the way it moved
    expect(first.get("knight")![0].speed).toBeGreaterThan(0);
  });

  it("forgets a character that left (facing starts fresh when it comes back)", () => {
    const cast = new CastFrame(SHROOM_ROSTER);
    const k = { key: "k", kind: "knight" };
    cast.build([{ ...k, x: 0, y: 0 }], rect, 1 / 60);
    expect(cast.build([{ ...k, x: 5, y: 0 }], rect, 1 / 60).get("knight")![0].heading).toBeCloseTo(0); // remembered
    cast.build([], rect, 1 / 60);
    expect(cast.build([{ ...k, x: 5, y: 0 }], rect, 1 / 60).get("knight")![0].heading).toBeCloseTo(Math.PI / 2);
  });
});
