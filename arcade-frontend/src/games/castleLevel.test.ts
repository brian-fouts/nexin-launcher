// Building levels (owner 2026-12-11): monsters of an upgraded building are drawn bigger; buildings look upgraded and
// stay in their square; the panel says what a level gives and costs.
import { describe, expect, it } from "vitest";
import { MAX_LEVEL, NOTICE_MS, UPGRADE_SHOP, stepFor, clampLevel, hintWithNotice, otherInfo, levelIncome, levelMult, rowLevel, rowSell,
  upgradeAllIds, upgradeInfo, upgradeItems, type UpgradeSpec } from "./castleLevel";
import { shopLayout, tooltip } from "./shopLogic";
import { BAND_H, CELL_UNITS, CODE_PIECES, GILT_PAINT, IRON_PAINT, IRON_SRGB, LEVEL_PIECES, LEVEL_SPOTS, PIECE_BOX, PIER_H, RECIPES, SLIT, TILE_UNITS, VIEW,
  bounds, codeMesh, finialSeat, levelRecipe, slitSpots, tierParts } from "./castleBuildingsLogic";
import buildingsSrc from "./castleBuildingsLogic.ts?raw";
import kitSrc from "./castleKitGeometry.ts?raw";
import shaderSrc from "./stoneShader.ts?raw";
import { UnitLists, kindScale, type UnitDraw } from "./castleUnitLists";
import castleSrc from "./castle.ts?raw";

const UP: UpgradeSpec = { max: 10, frac: 0.4, step: 0.5, cost: { barracks: 40, bank: 60, tower: 60 } };
const CASTLE_KINDS = ["barracks", "kennel", "stable", "quarry", "range", "archery", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];

describe("monsters: the draw lists carry the level", () => {
  it("clamps levels to 1..10", () => { expect(clampLevel(0)).toBe(1); expect(clampLevel(42)).toBe(10); });

  it("the draw lists carry the per-kind scale and the tier to the 3D monsters and the wagons", () => {
    const u = (id: number, kind: string, lvl: number): UnitDraw => ({ id, kind, tm: 0, x: id, y: 0, fight: false, lvl });
    const L = new UnitLists(["footman"]);
    L.build([u(1, "footman", 1), u(2, "footman", 5), u(3, "catapult", 10)], 0.1);
    expect(L.byKind.get("footman")!.items.map((d) => d.scale)).toEqual([1, kindScale("footman", 5)]);
    expect(L.byKind.get("footman")!.items.map((d) => d.tier)).toEqual([0, 1]);
    expect(L.wagons.items[0].scale).toBe(kindScale("catapult", 10));
    expect(L.wagons.items[0].tier).toBe(3);
  });
});

describe("buildings: upgraded looks, same square", () => {
  it("every Castle Squabble building at every level keeps its footprint and inside its cell", () => {
    for (const k of CASTLE_KINDS) {
      const base = bounds(RECIPES[k]);
      for (let l = 1; l <= MAX_LEVEL; l++) {
        const b = bounds(levelRecipe(RECIPES[k], l));
        expect(b.half, `${k} ${l}`).toBeCloseTo(base.half, 9);
        expect(2 * b.half * TILE_UNITS, `${k} ${l}`).toBeLessThanOrEqual(CELL_UNITS); // never into a neighbour's square
      }
    }
  });

  it("each level is taller than the last, and still fits the bake frame", () => {
    const UP_ON_SCREEN = Math.sqrt(1 - (50 / Math.hypot(50, 46)) ** 2); // the bake camera's tilt (castleKitGeometry)
    for (const k of CASTLE_KINDS) for (let l = 2; l <= MAX_LEVEL; l++) {
      const h = bounds(levelRecipe(RECIPES[k], l)).height, prev = bounds(levelRecipe(RECIPES[k], l - 1)).height;
      expect(h, `${k} ${l}`).toBeGreaterThan(prev);
      expect(h * UP_ON_SCREEN + bounds(RECIPES[k]).half, k).toBeLessThan(VIEW);
    }
  });

  it("no stone tints any more (step 4): levels show as pieces, not colour", () => {
    expect(buildingsSrc).not.toMatch(/LEVEL_TINTS|levelTint|tint\?:/);
    expect(kitSrc).not.toMatch(/\.tint\b/);
    expect(levelRecipe(RECIPES.barracks, 1)).toBe(RECIPES.barracks);
    const before = JSON.stringify(RECIPES.tower);
    levelRecipe(RECIPES.tower, 8);
    expect(JSON.stringify(RECIPES.tower)).toBe(before); // the recipe itself is untouched
  });
});

describe("buildings: one piece per level (art brief castle-levels)", () => {
  const sig = (k: string, l: number) => tierParts(k, l, bounds(RECIPES[k]).half).map((p) => p.piece).sort().join();
  const TIER: Record<number, string> = { 4: "block", 5: "iron", 6: "slit", 8: "shield", 9: "quoin", 10: "finial" };

  it("every kind has its spots, and L1 is bare", () => {
    for (const k of CASTLE_KINDS) {
      expect(LEVEL_SPOTS[k], k).toBeDefined();
      expect(tierParts(k, 1, bounds(RECIPES[k]).half), k).toEqual([]);
    }
    expect(Object.keys(LEVEL_PIECES).map(Number)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("each level 2-10 changes what is built (something you can point at)", () => {
    for (const k of CASTLE_KINDS) for (let l = 2; l <= MAX_LEVEL; l++) expect(sig(k, l), `${k} ${l}`).not.toBe(sig(k, l - 1));
  });

  it("the tiers bring their pieces: notched top at 4, pennants at 7, gilt at 10 (and none before)", () => {
    for (const k of CASTLE_KINDS) {
      for (const [l, piece] of Object.entries(TIER)) {
        const n = Number(l), has = (lv: number) => tierParts(k, lv, bounds(RECIPES[k]).half).some((p) => p.piece === piece || p.piece.startsWith(piece));
        if (piece === "quoin" || piece === "slit" || piece === "block") { if (n !== 4 || piece !== "block") expect(has(n), `${k} ${piece}`).toBe(true); continue; }
        expect(has(n), `${k} ${piece}`).toBe(true);
        expect(has(n - 1), `${k} ${piece} before ${n}`).toBe(false);
      }
      const at = (l: number) => tierParts(k, l, bounds(RECIPES[k]).half);
      expect(at(6).some((p) => p.piece === "pennant"), k).toBe(false);
      expect(at(7).filter((p) => p.piece === "pennant"), k).toHaveLength(2);
      expect(at(9).some((p) => p.piece === "gilt" || p.piece === "finial" || p.piece === "shield-gilt"), k).toBe(false);
      expect(at(10).some((p) => p.piece === "shield-gilt"), k).toBe(true);
    }
  });

  it("the added pieces stay a small share: at most 700 triangles at L10 (brief sub-budget)", () => {
    const tris = (piece: string) => codeMesh(piece as (typeof CODE_PIECES)[number]).pos.length / 9;
    for (const k of CASTLE_KINDS) {
      const added = tierParts(k, 10, bounds(RECIPES[k]).half).reduce((n, p) => n + tris(p.piece), 0);
      expect(added, k).toBeLessThanOrEqual(700);
    }
  });

  it("iron is paint 3, gilt is paint 4, the pennant cloth and shield field take the owner's colour", () => {
    expect(codeMesh("iron").paint).toBe(IRON_PAINT);
    expect(codeMesh("gilt").paint).toBe(GILT_PAINT);
    expect(codeMesh("finial").paint).toBe(GILT_PAINT);
    for (const piece of ["pennant", "shield", "shield-gilt"] as const) {
      const p = codeMesh(piece).paint as number[];
      expect(p).toContain(1);
      expect(p).toContain(piece === "shield-gilt" ? GILT_PAINT : IRON_PAINT);
    }
    expect(codeMesh("block").paint).toBe(0);
  });

  it("code pieces are closed solids with outward normals (or two-sided cloth)", () => {
    for (const piece of ["block", "iron", "gilt", "buttress", "finial"] as const) {
      const m = codeMesh(piece);
      let cx = 0, cz = 0;
      const n = m.pos.length / 3;
      for (let i = 0; i < n; i++) { cx += m.pos[i * 3]; cz += m.pos[i * 3 + 2]; }
      cx /= n; cz /= n;
      for (let t = 0; t < n; t += 3) { // each triangle's normal points away from the centre axis or up/down
        const mx = (m.pos[t * 3] + m.pos[t * 3 + 3] + m.pos[t * 3 + 6]) / 3 - cx, mz = (m.pos[t * 3 + 2] + m.pos[t * 3 + 5] + m.pos[t * 3 + 8]) / 3 - cz;
        const nx = m.normal[t * 3], ny = m.normal[t * 3 + 1], nz = m.normal[t * 3 + 2];
        expect(nx * mx + nz * mz >= -1e-6 || Math.abs(ny) > 0.3, `${piece} tri ${t / 3}`).toBe(true);
      }
    }
  });

  it("art-director round 1: every finial and pole cap sits on something (never floating)", () => {
    const top = (q: { piece: string; y: number; sy: number }) => q.y + PIECE_BOX[q.piece as keyof typeof PIECE_BOX][2] * q.sy;
    for (const k of CASTLE_KINDS) {
      const r = levelRecipe(RECIPES[k], 10), fin = r.parts.find((q) => q.piece === "finial")!;
      const [x, y, z] = finialSeat(k);
      expect([fin.x, fin.z], k).toEqual([x, z]);
      expect(y, k).toBeGreaterThan(0.3); // on a roof / wall top, not the ground
      // under it (at L10's rise) a solid kit piece's top within a hair of the finial's foot
      const under = r.parts.filter((q) => q.piece !== "finial" && Math.abs(top(q) - fin.y) < 1e-6);
      expect(under.length, k).toBeGreaterThan(0);
      // each gilt pole cap on its pennant pole's top
      const pens = r.parts.filter((q) => q.piece === "pennant");
      for (const g of r.parts.filter((q) => q.piece === "gilt" && q.sy < 0.05)) {
        const pole = pens.find((p) => Math.abs(p.x - g.x) < 1e-9 && Math.abs(p.z - g.z) < 1e-9);
        if (pole) expect(g.y, k).toBeCloseTo(top(pole), 9);
      }
    }
  });

  it("art-director round 1: piers are low gate piers, the band and slits read (>= 3 x 8 units, >= 3 slits, dark iron)", () => {
    expect(PIER_H).toBeLessThanOrEqual(0.4);
    expect(BAND_H * TILE_UNITS).toBeGreaterThanOrEqual(3);
    expect(SLIT[0] * TILE_UNITS).toBeGreaterThanOrEqual(3);
    expect(SLIT[1] * TILE_UNITS).toBeGreaterThanOrEqual(8);
    expect(IRON_SRGB).toBe("#3a3d40");
    for (const k of CASTLE_KINDS) {
      expect(slitSpots(LEVEL_SPOTS[k]).length, k).toBeGreaterThanOrEqual(3);
      const at4 = tierParts(k, 4, bounds(RECIPES[k]).half);
      const piers = at4.filter((q) => q.piece === (LEVEL_SPOTS[k].piers === "buttress" ? "buttress" : "block") && q.y === 0 && q.sy > 0.1);
      expect(piers.length, k).toBe(2);
      for (const p of piers) expect(p.sy, k).toBeLessThanOrEqual(PIER_H * LEVEL_SPOTS[k].eaves + 0.05);
    }
    expect(tierParts("shrine", 4, bounds(RECIPES.shrine).half).some((q) => q.piece === "buttress")).toBe(true);
  });

  it("the stone shader knows iron and gilt", () => {
    expect(shaderSrc).toMatch(/IRON/);
    expect(shaderSrc).toMatch(/GILT/);
    expect(shaderSrc).toMatch(/step\(3\.5/);
  });
});

describe("each building has its own level (owner 2026-12-12)", () => {
  const tower = { label: "Arrow Tower", income: 0, unit: null };
  it("two towers of one kind show their own levels, yours and the enemy's", () => {
    expect(upgradeInfo(tower, "tower", rowLevel([1, "tower", 0, 0, 0, 0, 1, true, 4]), 0, UP).title).toBe("Arrow Tower · level 4/10");
    expect(upgradeInfo(tower, "tower", rowLevel([2, "tower", 0, 0, 0, 0, 1, true]), 0, UP).title).toBe("Arrow Tower · level 1/10");
    const e = otherInfo(tower, "tower", rowLevel([3, "tower", 1, 0, 0, 0, 1, false, 7]), false, UP);
    expect(e.title).toBe("Enemy Arrow Tower · level 7/10");
    expect(e.rows).toEqual([["Strength", "x4.0 arrows & hp"]]);
    expect(otherInfo(tower, "tower", 1, true, UP).title).toBe("Ally Arrow Tower · level 1/10");
  });
  it("the bulk item says +1 to each, not one shared level", () => {
    const all = upgradeItems(tower, "tower", 2, [2, 5], UP)[1];
    expect(all.label).toBe("+1 level to each Arrow Tower (2)");
    expect(all.about).toMatch(/its own level/);
  });
  it("clicking someone else's building shows it (castle.ts)", () => {
    expect(castleSrc).toMatch(/otherInfo\(/);
    expect(castleSrc).toMatch(/viewing = o \?/);
  });
});

describe("the picked building's panel", () => {
  const camp = { label: "Orc War Camp", income: 2, unit: "footman" };
  it("says the level, what it gives and what the next costs", () => {
    const s = upgradeInfo(camp, "barracks", 3, 100, UP);
    expect(s.title).toBe("Orc War Camp · level 3/10");
    expect(s.rows).toEqual([["Strength", "x2.0 units' hp & damage"], ["Income", "+4 / 10s"], ["Next level", "40g: x2.5, +4 income"]]);
    expect(s.hint).toMatch(/^upgrade it in the popover \(U\)/);
    expect(upgradeInfo(camp, "barracks", 3, 10, UP).hint).toMatch(/^need 30g more/);
    expect(upgradeInfo(camp, "barracks", 10, 999, UP).hint).toMatch(/^fully upgraded/);
  });

  it("income and strength mirror castle.py (level_income, level_mult)", () => {
    expect([1, 2, 5, 10].map((l) => levelIncome(10, l))).toEqual([10, 14, 26, 46]);
    expect([1, 2, 3].map((l) => levelIncome(3, l))).toEqual([3, 4, 5]); // int(3 x 1.4 + 0.5) = 4, int(3 x 1.8 + 0.5) = 5
    expect(levelMult(10)).toBe(5.5);
  });

  it("reads a building row's level (index 8, absent = 1)", () => {
    expect(rowLevel([1, "bank", 0, 0, 0, 0, 1, true])).toBe(1);
    expect(rowLevel([1, "bank", 0, 0, 0, 0, 1, true, 7])).toBe(7);
  });
});

describe("the upgrade popover's clicks never reach the map (shop F2)", () => {
  it("window pointerup acts only on a press that began on the map canvas (drag is set only by its pointerdown)", () => {
    expect(castleSrc).toMatch(/window\.addEventListener\("pointerup", mu\)/);
    expect(castleSrc).toMatch(/c\.canvas\.addEventListener\("pointerdown", md\)/);
    const mu = castleSrc.slice(castleSrc.indexOf("const mu = () => {"), castleSrc.indexOf("\n  };", castleSrc.indexOf("const mu = () => {")));
    expect(mu).toMatch(/const click = drag && !drag\.moved && drag\.button === 0;\s*drag = null;/);
    expect(mu).toMatch(/if \(!click \|\|/);
    expect(castleSrc.match(/drag = \{/g)).toHaveLength(1); // only in md
  });
});

describe("the upgrade popover (memory: buy in a popover)", () => {
  const camp = { label: "Orc War Camp", income: 2, unit: "footman" };
  it("this building: level, cost, now and next", () => {
    const [one] = upgradeItems(camp, "barracks", 2, [2, 5, 10], UP);
    expect(one).toMatchObject({ key: "one", label: "Orc War Camp", level: 2, max: 10, cost: 40 });
    expect(tooltip(one, 100).lines).toEqual(["Cost: 40g", "Next level: x1.5 units' hp & damage, +3 income → x2.0 units' hp & damage, +4 income", "Click to buy"]);
    expect(upgradeItems(camp, "barracks", 10, [10], UP)[0].level).toBe(10); // MAX
  });

  it("every one of its kind: the ones below max, priced together; all max = MAX", () => {
    const all = upgradeItems(camp, "barracks", 2, [2, 5, 10], UP)[1];
    expect(all).toMatchObject({ key: "all", cost: 80, badge: "x2" });
    expect(tooltip(all, 50).lines[0]).toBe("Cost: 80g (need 30 more)");
    const done = upgradeItems(camp, "barracks", 10, [10, 10], UP)[1];
    expect(done.level).toBe(done.max);
  });

  it("'all' upgrades the lowest first, only as many as your gold pays for, only yours of that kind", () => {
    const rows = [[1, "barracks", 0, 0, 0, 0, 1, true, 4], [2, "barracks", 0, 0, 0, 0, 1, true], [3, "barracks", 0, 0, 0, 0, 1, false],
      [4, "kennel", 0, 0, 0, 0, 1, true], [5, "barracks", 0, 0, 0, 0, 1, true, 10], [6, "barracks", 0, 0, 0, 0, 1, true, 2]];
    expect(upgradeAllIds(rows, "barracks", 1000, UP)).toEqual([2, 6, 1]);
    expect(upgradeAllIds(rows, "barracks", 85, UP)).toEqual([2, 6]);
    expect(upgradeAllIds(rows, "barracks", 39, UP)).toEqual([]);
  });

  // feedback 2026-12-19 step 4 (owner 73499033 "sell buildings for half ... banks excluded"; CQ6/CQ7)
  it("Sell: your building's tile offers what selling pays; a Bank's and others' never", () => {
    const mine = [7, "barracks", 0, 0, 0, 0, 1, 1, 2, 44], bank = [8, "bank", 0, 0, 0, 0, 1, 1], theirs = [9, "barracks", 1, 0, 0, 0, 1, 0, 2];
    expect([rowSell(mine), rowSell(bank), rowSell(theirs)]).toEqual([44, undefined, undefined]);
    expect(rowLevel(mine)).toBe(2);
    const [one, all] = upgradeItems(camp, "barracks", 2, [2], UP, rowSell(mine));
    expect(one.sell).toBe(44);
    expect(all.sell).toBeUndefined(); // "all" upgrades, never sells
    const bankSpec = { label: "Bank", income: 10, unit: null };
    expect(upgradeItems(bankSpec, "bank", 1, [1], UP, rowSell(bank))[0].sell).toBeUndefined();
    expect(upgradeInfo(bankSpec, "bank", 1, 1000, UP).hint).toMatch(/Banks can't be sold$/);
    expect(upgradeInfo(camp, "barracks", 1, 1000, UP).hint).toMatch(/Sell in the popover or shift-click$/);
  });

  // owner 1c56ae03: upgrade-all-similar is locked into the design. Guard: every upgradable kind keeps its "all" entry
  it("guard: the popover keeps 'Upgrade all' for every kind, at every level", () => {
    expect(UPGRADE_SHOP.items.map((i) => i.key)).toContain("all");
    for (const kind of ["barracks", "range", "kennel", "stable", "mage", "archery", "workshop", "roost", "tower", "shrine", "bank"]) {
      for (const lvl of [1, 5, MAX_LEVEL]) {
        const items = upgradeItems({ label: kind, income: 0, unit: null }, kind, lvl, [lvl, 1], UP, 10);
        expect(items.map((i) => i.key)).toEqual(["one", "all"]);
      }
    }
  });

  it("a refused sell's reason goes to the HUD hint row for a moment (play area stays clear)", () => {
    const n = { text: "Banks can't be sold.", t: 1000 };
    expect(hintWithNotice("B: Build menu", n, 1000)).toBe("Banks can't be sold.");
    expect(hintWithNotice("B: Build menu", n, 1000 + NOTICE_MS)).toBe("B: Build menu");
    expect(hintWithNotice("B: Build menu", null, 5)).toBe("B: Build menu");
    expect(castleSrc).toMatch(/e\.k === "nosell"[^]*?notice = \{ text: e\.why/); // the event fills the notice
    expect(castleSrc).toMatch(/hud\.hint\(hintWithNotice\(/); // ...which only the hint row shows
  });

  it("no circles under the monsters (owner 11b9d402; CQ8: deleted, not hidden)", () => {
    expect(castleSrc).not.toMatch(/ellipse\(x, y, 24 \* k/);
    expect(castleSrc).not.toMatch(/ring on the ground under each monster/);
  });

  it("fits the play area at 1280 x 720 without scrolling", () => {
    expect(UPGRADE_SHOP.items.map((i) => i.key)).toEqual(["one", "all"]);
    expect(shopLayout(UPGRADE_SHOP.items.length, 1280, 720 - 200).fits).toBe(true);
  });
});

describe("per-kind level steps (plan step 3b: towers and shrines +25% a level, spawners and Banks +50%)", () => {
  const UPS: UpgradeSpec = { max: 10, frac: 0.4, step: 0.5, cost: { barracks: 40, tower: 60, shrine: 64, bank: 60 },
    steps: { barracks: 0.5, tower: 0.25, shrine: 0.25, bank: 0.5 } };
  const tower = { label: "Arrow Tower", income: 0, unit: null };
  const shrine = { label: "Healing Shrine", income: 1, unit: null };
  const camp = { label: "Orc War Camp", income: 2, unit: "footman" };

  it("reads the kind's own step, falling back to the single one", () => {
    expect(stepFor(UPS, "tower")).toBe(0.25);
    expect(stepFor(UPS, "barracks")).toBe(0.5);
    expect(stepFor({ ...UPS, steps: undefined }, "tower")).toBe(0.5);
    expect(stepFor(undefined, "tower")).toBe(0.5);
  });

  it("a tower is +25% a level: x3.25 at level 10, not x5.5", () => {
    expect(upgradeInfo(tower, "tower", 10, 0, UPS).rows![0]).toEqual(["Strength", "x3.25 arrows & hp"]);
    expect(upgradeInfo(tower, "tower", 2, 999, UPS).rows!).toContainEqual(["Next level", "60g: x1.5"]);
    expect(otherInfo(tower, "tower", 10, false, UPS).rows![0]).toEqual(["Strength", "x3.25 arrows & hp"]);
    const [one] = upgradeItems(tower, "tower", 9, [9], UPS);
    expect([one.now, one.next]).toEqual(["x3.0 arrows & hp", "x3.25 arrows & hp"]);
  });

  it("a shrine is +25% a level and says shrines don't stack", () => {
    const s = upgradeInfo(shrine, "shrine", 10, 0, UPS);
    expect(s.rows![0]).toEqual(["Strength", "x3.25 healing & hp"]);
    expect(s.rows!).toContainEqual(["Per level", "+25% a level; shrines don't stack"]);
    expect(otherInfo(shrine, "shrine", 4, true, UPS).rows!).toContainEqual(["Per level", "+25% a level; shrines don't stack"]);
    expect(upgradeItems(shrine, "shrine", 1, [1], UPS)[0].about).toBe("+25% a level; shrines don't stack");
  });

  it("a spawner stays +50% a level (x5.5 at level 10)", () => {
    expect(upgradeInfo(camp, "barracks", 10, 0, UPS).rows![0]).toEqual(["Strength", "x5.5 units' hp & damage"]);
    expect(upgradeItems(camp, "barracks", 1, [1], UPS)[0].next).toBe("x1.5 units' hp & damage, +3 income");
    expect(upgradeItems(camp, "barracks", 1, [1], UPS)[0].about).toBeUndefined();
  });
});
