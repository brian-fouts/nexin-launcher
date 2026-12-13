import { describe, expect, it } from "vitest";
import { goldPops } from "./castleGold";

describe("goldPops (kill gold feedback)", () => {
  it("floats +bounty over each of my kills", () => {
    const pops = goldPops([{ k: "die", x: 10, y: 20, by: "me", g: 6 }, { k: "die", x: 30, y: 40, by: "me", g: 14 }], "me");
    expect(pops).toEqual([{ x: 10, y: 20, text: "+6", big: false }, { x: 30, y: 40, text: "+14", big: false }]);
  });

  it("ignores other players' kills, unpaid kills (the castle gun) and other events", () => {
    const pops = goldPops([
      { k: "die", x: 1, y: 1, by: "them", g: 6 },
      { k: "die", x: 1, y: 1 },
      { k: "shot", x: 1, y: 1, by: "me", g: 6 },
      { k: "die", x: 1, y: 1, by: "me", g: 0 },
    ], "me");
    expect(pops).toEqual([]);
  });

  it("a razed building is a big pop", () => {
    expect(goldPops([{ k: "rubble", x: 5, y: 6, by: 7, g: 37 }], 7)).toEqual([{ x: 5, y: 6, text: "+37", big: true }]);
  });

  it("a castle-gun kill pops each share for everyone on the castle's team (balance fix round 1)", () => {
    const ev = [{ k: "die", x: 3, y: 4, gt: 0, g: 2 }];
    expect(goldPops(ev, "me", 0)).toEqual([{ x: 3, y: 4, text: "+2", big: false }]);
    expect(goldPops(ev, "me", 1)).toEqual([]); // the other team
    expect(goldPops(ev, "me")).toEqual([]); // no team known
    expect(goldPops([{ k: "die", x: 3, y: 4, gt: 0, g: 0 }], "me", 0)).toEqual([]); // a share of 0
  });

  it("a watcher (no me) gets nothing", () => {
    expect(goldPops([{ k: "die", x: 1, y: 1, by: "me", g: 6 }], undefined)).toEqual([]);
  });
});
