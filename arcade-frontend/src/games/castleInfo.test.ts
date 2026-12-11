import { describe, expect, it } from "vitest";
import { buildingInfo, buildingText, priceOf, textLines, unitText, type BuildingSpec, type TowerSpec, type UnitSpec } from "./castleInfo";
import { selectionHtml } from "./hudLogic";

// Mirrors arcade-backend/arcade/games/castle.py BUILDINGS / UNITS / TOWER (only the fields the panel reads; brief
// "Roster: ground/air, melee/ranged, weapons" and "Towers", owner 2026-12-10).
const G = ["ground"], A = ["air"], GA = ["ground", "air"];
const U: Record<string, UnitSpec> = {
  footman: { name: "Orc Grunt", atk: "normal", armor: "heavy", range: 28, hits: G, weapon: "blades" },
  raider: { name: "Goblin Raider", atk: "normal", armor: "light", range: 26, hits: G, weapon: "blades" },
  knight: { name: "Minotaur", atk: "normal", armor: "medium", range: 30, hits: G, weapon: "blades" },
  archer: { name: "Centaur", atk: "pierce", armor: "light", range: 30, hits: G, weapon: "hooves" },
  bowman: { name: "Archer", atk: "pierce", armor: "light", range: 170, hits: GA, vs_air: 1.25, weapon: "arrows" },
  wizard: { name: "Dark Shaman", atk: "magic", armor: "light", range: 150, splash: 50, hits: GA, weapon: "magic" },
  catapult: { name: "Catapult Wagon", atk: "siege", armor: "medium", range: 220, splash: 60, hits: G, weapon: "siege" },
  drake: { name: "Fire Dragon", atk: "magic", armor: "medium", range: 120, splash: 70, fly: true, hits: G, weapon: "fire" },
  wyrm: { name: "Harpy", atk: "normal", armor: "medium", range: 30, fly: true, vs_air: 1.3, hits: A, weapon: "claws", shriek: true },
  troll: { name: "Troll", atk: "normal", armor: "heavy", range: 32, splash: 40, hits: G, weapon: "club" },
};
const B: Record<string, BuildingSpec> = {
  barracks: { label: "Orc War Camp", cost: 100, unit: "footman", income: 2 },
  kennel: { label: "Goblin Den", cost: 90, unit: "raider", income: 2 },
  stable: { label: "Minotaur Pen", cost: 160, unit: "knight", income: 3 },
  quarry: { label: "Troll Quarry", cost: 160, unit: "troll", income: 3 },
  range: { label: "Centaur Grove", cost: 110, unit: "archer", income: 2 },
  archery: { label: "Archery Range", cost: 100, unit: "bowman", income: 2 },
  mage: { label: "Shaman Hut", cost: 140, unit: "wizard", income: 3 },
  workshop: { label: "Siege Workshop", cost: 200, unit: "catapult", income: 4 },
  roost: { label: "Dragon Roost", cost: 240, unit: "drake", income: 4 },
  aerie: { label: "Harpy Eyrie", cost: 160, unit: "wyrm", income: 3 },
  tower: { label: "Arrow Tower", cost: 150, unit: null, income: 0 },
  shrine: { label: "Healing Shrine", cost: 160, unit: null, income: 1 },
  bank: { label: "Bank", cost: 150, unit: null, income: 10 },
};
const TOWER: TowerSpec = { atk: "pierce", vs_air: 0.5, step: 50 };
const all = Object.entries(B).map(([k, b]) => ({ k, b, u: b.unit ? U[b.unit] : null }));
const spawners = all.filter((x) => x.u);

describe("castle building info (owner: tell me what it is, not 'click to build' / 'spawns every')", () => {
  it("13 buildings, each says what it is, with no build instructions or spawn timer", () => {
    expect(all.length).toBe(13);
    for (const { k, b, u } of all) {
      const t = buildingText(k, b, u, { tower: TOWER });
      expect(t).not.toMatch(/click|every \d|spawns every/i);
      if (u) expect(t).toContain(u.name!.split(" ")[0].replace(/y$/, "")); // Harpy -> Harpies
    }
  });

  it("every spawner states domain, melee/ranged, a Hits clause and a weapon word (brief: HUD info text)", () => {
    for (const { k, b, u } of spawners) {
      const t = buildingText(k, b, u);
      expect(t, k).toMatch(/: (ground|flying) (melee|ranged), /);
      expect(t, k).toMatch(/Hits (land only|air only|land & air)\./);
      expect(t, k).toMatch(/, (blades|claws|arrows \(pierce\)|hooves \(pierce\)|magic|fire \(magic\)|siege|club)[,.]/);
      expect(t, k).toMatch(/(Light|Medium|Heavy) armor\./);
    }
    expect(buildingText("archery", B.archery, U.bowman)).toMatch(/land & air/);
    expect(buildingText("mage", B.mage, U.wizard)).toMatch(/land & air/);
    expect(buildingText("workshop", B.workshop, U.catapult)).toMatch(/land only/);
    expect(buildingText("roost", B.roost, U.drake)).toMatch(/land only/);
    expect(buildingText("aerie", B.aerie, U.wyrm)).toMatch(/air only/);
  });

  it("matches the brief's examples exactly (generated from the unit data)", () => {
    expect(unitText(U.bowman)).toBe("Archers: ground ranged, arrows (pierce). Hits land & air. Light armor. Strong vs light, fliers.");
    expect(unitText(U.catapult)).toBe("Catapult Wagons: ground ranged, siege, area. Hits land only. Medium armor. Razes buildings; escort it."); // shortened: the brief's clause ran to 4 lines
    expect(unitText(U.drake)).toBe("Fire Dragons: flying ranged, fire (magic), area. Hits land only. Medium armor. Beats melee-only foes."); // shortened: the brief's clause ran to 4 lines
    // plan step 3a: the Harpy shrieks when no enemy flier is near ("useless if no enemy fliers" gone)
    expect(unitText(U.wyrm)).toBe("Harpies: flying melee, claws. Hits air only. Medium armor. Beats dragons; shrieks slow foes' attacks.");
    expect(textLines(unitText(U.wyrm))).toBeLessThanOrEqual(3);
    expect(unitText(U.wyrm)).toMatch(/shriek/);
    expect(unitText({ ...U.wyrm, shriek: false })).toMatch(/useless if no enemy fliers\.$/);
    expect(unitText(U.footman)).toBe("Orc Grunts: ground melee, blades. Hits land only. Heavy armor. Strong vs medium armor.");
    expect(unitText(U.archer)).toContain("hooves (pierce)");
    expect(unitText(U.wizard)).toContain("Strong vs heavy armor.");
    // brief "The Troll returns": ground melee with splash smashes crowds; weak to the type dealing >= 2.0 to heavy
    expect(unitText(U.troll)).toBe("Trolls: ground melee, club, area. Hits land only. Heavy armor. Smashes crowds; weak to magic.");
    expect(textLines(unitText(U.troll))).toBeLessThanOrEqual(3);
    expect(unitText({ ...U.troll, armor: "light" })).toMatch(/Smashes crowds\.$/); // nothing deals 2.0 to light
    expect(unitText(U.catapult)).not.toMatch(/Smashes/); // ranged area: not a crowd smasher
  });

  it("the Arrow Tower: current price in the title, weak vs air, no income, rising cost", () => {
    expect(buildingText("tower", B.tower, null, { tower: TOWER })).toBe(
      "Ranged, ground, arrows (pierce). Hits land & air (weak vs air). Vs cheap units. No income; +50 each."); // shortened: the brief's text ran to 4 lines
    expect(priceOf("tower", B.tower, { tower: 200 })).toBe(200);
    expect(priceOf("tower", B.tower)).toBe(150);
    expect(priceOf("barracks", B.barracks, { tower: 200 })).toBe(100);
    const info = buildingInfo("tower", B.tower, null, priceOf("tower", B.tower, { tower: 200 }), { tower: TOWER });
    expect(info.title).toBe("Arrow Tower · 200 gold");
    expect(info.text).toMatch(/no income/i);
  });

  it("fits the 260 px selection panel: title + at most 3 lines (bar 104 px: 12 pad + 20 title + 3 x 16 = 80 <= 84)", () => {
    for (const { k, b, u } of all) expect(textLines(buildingInfo(k, b, u, b.cost, { tower: TOWER }).text!), k).toBeLessThanOrEqual(3);
  });

  it("renders as title (with the cost) and text", () => {
    const html = selectionHtml(buildingInfo("barracks", B.barracks, U.footman));
    expect(html).toContain('class="hud-sel-title">Orc War Camp · 100 gold');
    expect(html).toContain('class="hud-sel-text">Orc Grunts: ground melee');
    expect(html).not.toContain("hud-sel-hint");
  });
  it("plurals: Harpy -> Harpies (owner 2026-12-10: the Harpy replaces the Gargoyle)", () => {
    expect(unitText(U.wyrm)).toMatch(/^Harpies: /);
  });
});
