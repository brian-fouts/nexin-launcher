import { describe, expect, it } from "vitest";
import { BAR_H, barLayout, GAP, HINT_H, LEFT_W, nameFits, nameLines, PAD, ROW_H, TILE_H } from "./commandBarLogic";
import css from "./hud.css?raw";

describe("the command bar shows every option without scrolling", () => {
  it("Castle Squabble's 13 options (12 buildings + Rescue Strike) fit in one or two rows on a laptop screen", () => {
    const l = barLayout(13, 1400);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.rows).toBeLessThanOrEqual(2);
    expect(LEFT_W + l.cols * (l.tileW + GAP) + 3 * PAD).toBeLessThanOrEqual(1400 + GAP);
  });
  it("a narrow window adds rows instead of hiding tiles", () => {
    const l = barLayout(13, 700);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.rows * l.tileH + (l.rows - 1) * GAP + 2 * PAD).toBeLessThanOrEqual(BAR_H);
    expect(LEFT_W + l.cols * (l.tileW + GAP) + 3 * PAD).toBeLessThanOrEqual(700 + GAP);
  });
  it("few tiles: one row, no more columns than tiles", () => {
    expect(barLayout(5, 1600)).toMatchObject({ cols: 5, rows: 1 });
  });
});

describe("the bar never changes size (owner 2026-12-11: the hud cannot change. ever. in any game for any reason)", () => {
  it("is the same height for any number of tiles at any window width", () => {
    for (const w of [640, 700, 1024, 1280, 1440, 1920, 2560]) {
      for (let n = 0; n <= 40; n++) {
        const l = barLayout(n, w);
        expect(l.height, `${n} tiles at ${w}`).toBe(BAR_H);
        expect(l.rows * l.tileH + (l.rows - 1) * GAP, `${n} tiles at ${w}`).toBeLessThanOrEqual(BAR_H - 2 * PAD);
        expect(l.cols * l.rows).toBeGreaterThanOrEqual(n);
      }
    }
  });
  it("Flintlock out of base (7 tiles) and at base (16) at 1280: same bar; one row is full size, two rows share the row above the hint", () => {
    const out = barLayout(7, 1280), base = barLayout(16, 1280);
    expect(out.height).toBe(base.height);
    expect(out.tileH).toBe(TILE_H);
    expect(base.rows).toBe(2);
    expect(2 * base.tileH + GAP).toBeLessThanOrEqual(ROW_H);
    expect(base.tileH).toBeGreaterThanOrEqual(68);
  });
  it("art ruling 2026-12-14: the hint row runs under the status column, tiles and board, inside the fixed bar", () => {
    expect(ROW_H + GAP + HINT_H + 2 * PAD).toBe(BAR_H);
  });
});

describe("tile names are never cut off", () => {
  // Castle Squabble's building labels (arcade-backend castle.py BUILDINGS) and the other games' tiles
  const names = ["Orc War Camp", "Centaur Grove", "Goblin Den", "Minotaur Pen", "Shaman Hut", "Siege Workshop", "Dragon Roost",
    "Archery Range", "Harpy Eyrie", "Arrow Tower", "Healing Shrine", "Bank", "Rescue Strike", "Upgrades", "Tower", "Barricade", "Rally point", "Stop"];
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
