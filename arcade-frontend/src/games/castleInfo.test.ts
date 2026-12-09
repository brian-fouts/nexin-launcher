import { describe, expect, it } from "vitest";
import { buildingInfo, buildingText, textLines, type BuildingSpec, type UnitSpec } from "./castleInfo";
import { selectionHtml } from "./hudLogic";

// Mirrors arcade-backend/arcade/games/castle.py BUILDINGS / UNITS (only the fields the panel reads).
const U: Record<string, UnitSpec> = {
  footman: { name: "Orc Grunt", atk: "normal", armor: "heavy", range: 28 },
  archer: { name: "Centaur", atk: "pierce", armor: "light", range: 30 },
  knight: { name: "Minotaur", atk: "normal", armor: "medium", range: 30 },
  wizard: { name: "Dark Shaman", atk: "magic", armor: "light", range: 150, splash: 50 },
  catapult: { name: "Troll Boulder-Hurler", atk: "siege", armor: "medium", range: 260, splash: 40 },
  raider: { name: "Goblin Raider", atk: "normal", armor: "light", range: 26 },
  drake: { name: "Fire Dragon", atk: "magic", armor: "medium", range: 120, splash: 70, fly: true, vs_air: 0.35 },
  wyrm: { name: "Gargoyle", atk: "normal", armor: "medium", range: 30, fly: true, vs_air: 1.3, air_only: true },
};
const B: Record<string, BuildingSpec> = {
  barracks: { label: "Orc War Camp", cost: 100, unit: "footman", income: 2 },
  range: { label: "Centaur Grove", cost: 110, unit: "archer", income: 2 },
  kennel: { label: "Goblin Den", cost: 90, unit: "raider", income: 2 },
  stable: { label: "Minotaur Pen", cost: 200, unit: "knight", income: 4 },
  mage: { label: "Shaman Hut", cost: 180, unit: "wizard", income: 3 },
  workshop: { label: "Troll Quarry", cost: 220, unit: "catapult", income: 4 },
  roost: { label: "Dragon Roost", cost: 260, unit: "drake", income: 4 },
  aerie: { label: "Gargoyle Spire", cost: 200, unit: "wyrm", income: 3 },
  tower: { label: "Arrow Tower", cost: 150, unit: null, income: 1 },
  shrine: { label: "Healing Shrine", cost: 160, unit: null, income: 1 },
  bank: { label: "Bank", cost: 150, unit: null, income: 10 },
};
const all = Object.entries(B).map(([k, b]) => ({ k, b, u: b.unit ? U[b.unit] : null }));

describe("castle building info (owner: tell me what it is, not 'click to build' / 'spawns every')", () => {
  it("says what each building is, with no build instructions or spawn timer", () => {
    for (const { k, b, u } of all) {
      const t = buildingText(k, b, u);
      expect(t).not.toMatch(/click|every \d|spawns every/i);
      if (u) expect(t).toContain(u.name!.split(" ")[0]);
    }
  });

  it("names the counter for ground spawners", () => {
    expect(buildingText("barracks", B.barracks, U.footman)).toMatch(/Strong vs medium armor/);
    expect(buildingText("mage", B.mage, U.wizard)).toMatch(/Strong vs heavy armor/);
  });

  it("says melee or ranged, ground or flying, and land / air / both (owner 2026-12-09)", () => {
    expect(buildingText("barracks", B.barracks, U.footman)).toMatch(/melee, ground, hits land only/);
    expect(buildingText("range", B.range, U.archer)).toMatch(/melee, ground, hits land only/);
    expect(buildingText("mage", B.mage, U.wizard)).toMatch(/ranged splash, ground, hits land & air/);
    expect(buildingText("workshop", B.workshop, U.catapult)).toMatch(/ranged splash, ground, hits land & air/);
    expect(buildingText("roost", B.roost, U.drake)).toMatch(/ranged splash, flying, hits land & air, best vs land/);
    expect(buildingText("aerie", B.aerie, U.wyrm)).toMatch(/melee, flying, hits air only/);
    expect(buildingText("tower", B.tower, null)).toMatch(/Ranged, ground, hits land & air/);
    for (const { k, b, u } of all) {
      const t = buildingText(k, b, u);
      if (u || k === "tower") expect(t, k).toMatch(/(melee|ranged)( splash)?, (ground|flying), hits (land (only|& air)|air only)/i);
    }
  });

  it("the Gargoyle Spire says its gargoyles hit air only and are useless without enemy fliers (brief: Gargoyle)", () => {
    const info = buildingInfo("aerie", B.aerie, U.wyrm);
    expect(info.title).toBe("Gargoyle Spire · 200 gold");
    expect(info.text).toBe("Gargoyles: melee, flying, hits air only. Medium armor. Beats dragons; useless if the enemy has no fliers.");
    expect(info.text).toContain("hits air only");
    expect(info.text).toContain("useless if the enemy has no fliers");
    expect(textLines(info.text!)).toBeLessThanOrEqual(3);
    expect(buildingText("roost", B.roost, U.drake)).not.toMatch(/useless/); // the Fire Dragon's text is unchanged
  });

  it("fits the 260 px selection panel: title + at most 3 lines (bar 104 px: 12 pad + 20 title + 3 x 16 = 80 <= 84)", () => {
    for (const { k, b, u } of all) expect(textLines(buildingInfo(k, b, u).text!), k).toBeLessThanOrEqual(3);
  });

  it("renders as title (with the cost) and text", () => {
    const html = selectionHtml(buildingInfo("barracks", B.barracks, U.footman));
    expect(html).toContain('class="hud-sel-title">Orc War Camp · 100 gold');
    expect(html).toContain('class="hud-sel-text">Orc Grunts: melee, ground');
    expect(html).toContain("100 gold");
    expect(html).not.toContain("hud-sel-hint");
  });
});
