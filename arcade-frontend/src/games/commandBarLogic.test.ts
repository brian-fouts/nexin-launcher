import { describe, expect, it } from "vitest";
import { barLayout, GAP, LEFT_W, nameFits, nameLines, PAD, TILE_H, TILE_W } from "./commandBarLogic";
import css from "./hud.css?raw";

describe("the command bar shows every option without scrolling", () => {
  it("Castle Squabble's 13 options (12 buildings + Rescue Strike) fit in one or two rows on a laptop screen", () => {
    const l = barLayout(13, 1400);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.rows).toBeLessThanOrEqual(2);
    expect(LEFT_W + l.cols * (TILE_W + GAP) + 2 * PAD).toBeLessThanOrEqual(1400 + GAP);
  });
  it("a narrow window adds rows instead of hiding tiles", () => {
    const l = barLayout(13, 700);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.height).toBe(l.rows * TILE_H + (l.rows - 1) * GAP + 2 * PAD);
  });
  it("few tiles: one row, no more columns than tiles", () => {
    expect(barLayout(5, 1600)).toMatchObject({ cols: 5, rows: 1 });
  });
});

describe("tile names are never cut off", () => {
  // Castle Squabble's building labels (arcade-backend castle.py BUILDINGS) and the other games' tiles
  const names = ["Orc War Camp", "Centaur Grove", "Goblin Den", "Minotaur Pen", "Shaman Hut", "Siege Workshop", "Dragon Roost",
    "Archery Range", "Gargoyle Spire", "Arrow Tower", "Healing Shrine", "Bank", "Rescue Strike", "Upgrades", "Tower", "Barricade", "Rally point", "Stop"];
  it("every name fits in two lines at 1280 px, even with a wider font", () => {
    for (const n of names) expect(nameFits(n, 7.2), n).toBe(true);
    expect(nameLines("Orc War Camp")).toEqual(["Orc War", "Camp"]);
    expect(nameLines("Healing Shrine")).toEqual(["Healing", "Shrine"]);
  });
  it("the tile name style wraps and has no ellipsis", () => {
    const rule = css.match(/\.cmdtile \.nm \{[^}]*\}/)![0];
    expect(rule).toContain("white-space: normal");
    expect(rule).not.toContain("ellipsis");
    expect(rule).not.toContain("nowrap");
  });
});
