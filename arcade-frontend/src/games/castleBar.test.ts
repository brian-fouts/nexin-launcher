import { describe, expect, it } from "vitest";
import { HOTKEYS, ORDER, PICK_KEYS, kindForKey } from "./castleBar";
import { barLayout } from "./commandBarLogic";
import castleSrc from "./castle.ts?raw";

describe("Castle Squabble command bar (brief \"The Troll returns\")", () => {
  it("13 building tiles, the Troll Quarry after the Minotaur Pen", () => {
    expect(ORDER).toHaveLength(13);
    expect(new Set(ORDER).size).toBe(13);
    expect(ORDER.indexOf("quarry")).toBe(ORDER.indexOf("stable") + 1);
    expect(castleSrc).toMatch(/from "\.\/castleBar"/); // the game uses this order and these keys
  });

  it("T picks the Troll Quarry; every other key is unchanged", () => {
    expect(kindForKey("T")).toBe("quarry");
    expect(kindForKey("t")).toBe("quarry");
    const before = { "1": "barracks", "2": "range", "3": "archery", "4": "kennel", "5": "stable", "6": "mage", "7": "workshop",
      "8": "roost", "9": "aerie", "0": "tower", "-": "shrine", "=": "bank" };
    for (const [key, kind] of Object.entries(before)) expect(kindForKey(key), key).toBe(kind);
    for (const taken of ["r", "R", "c", "C", "Escape", "ArrowLeft"]) expect(kindForKey(taken), taken).toBeNull();
    expect(Object.keys(HOTKEYS).sort()).toEqual([...ORDER].sort());
    expect(new Set(Object.values(HOTKEYS)).size).toBe(ORDER.length);
    expect(PICK_KEYS).toContain("T");
  });

  it("14 tiles (with the Rescue Strike) fit one row on a 1920 px window", () => {
    expect(barLayout(14, 1920).rows).toBe(1);
  });
});
