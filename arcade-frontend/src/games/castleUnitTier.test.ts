// Castle Squabble unit levels (docs/art/castle-levels.md "Units" and "Level-up moment", tech L4; plan 2026-12-12 step 5):
// the tier per level, the size cap under the castle wall, the clip rates, every kind's armour mask, the wagon's
// fittings, the level-up dust pool and settle, and the unit hover.
import { describe, expect, it } from "vitest";
import { ARMOUR, HIDE_VALUE, MAX_GROW, TIER_FRAG, WALL_TOP, armourOf, flierRate, hsv, levelScale, maxUnitScale, tierColors, unitTier,
  type VertexInfo } from "./castleUnitTier";
import { CASTLE_ROSTER, VEHICLES } from "./castleUnitsLogic";
import { gaitRate } from "../td/render/horde";
import { DUST, DustPool, settleScale } from "./castleDust";
import { WAGON_FIT, fitMask } from "./catapultWagonLogic";
import { kindScale, unitLabel, unitUnder } from "./castleUnitLists";
import fixture from "./castleUnitTier.fixture.json";
import vatSrc from "./castleVat.ts?raw";
import castleSrc from "./castle.ts?raw";

describe("tier per level", () => {
  it("L1-3 / L4-6 / L7-9 / L10 are tiers 0 / 1 / 2 / 3", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(unitTier)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 3]);
    expect(unitTier(undefined)).toBe(0);
    expect(unitTier(42)).toBe(3);
  });

  it("goes to the shader in the instance data (aPaint.w), the mask as a vertex attribute; no emissive", () => {
    expect(vatSrc).toContain("attribute vec4 aPaint");
    expect(vatSrc).toContain("vTier = aPaint.w");
    expect(vatSrc).toContain('setAttribute("aArmor"');
    expect(vatSrc).toContain("P[i * 4 + 3] = u.tier");
    expect(TIER_FRAG).not.toMatch(/emissive/i);
  });
});

describe("size: capped below the castle wall", () => {
  it("the wall top is measured from the castle recipe", () => expect(WALL_TOP).toBeCloseTo(47.6, 1));

  it("max scale = min(1.63, 0.9 x wall / height), never below the L1 size", () => {
    for (const h of [20, 30, 44, 62, 80, 100]) {
      expect(maxUnitScale(h)).toBeCloseTo(Math.max(1, Math.min(MAX_GROW, (0.9 * WALL_TOP) / h)));
      expect(maxUnitScale(h)).toBeLessThanOrEqual(MAX_GROW);
    }
    expect(maxUnitScale(20)).toBe(MAX_GROW);
  });

  it("every kind at L10 is shorter than the wall, or no bigger than at L1", () => {
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      const s = kindScale(kind, 10);
      expect(s === 1 || r.height * s <= 0.9 * WALL_TOP + 1e-6, kind).toBe(true);
      expect(kindScale(kind, 1)).toBe(1);
      for (let l = 2; l <= 10; l++) expect(kindScale(kind, l)).toBeGreaterThanOrEqual(kindScale(kind, l - 1));
    }
    expect(levelScale(20, 10)).toBeCloseTo(MAX_GROW);
  });
});

describe("clip rates", () => {
  it("walk/run play at 1/scale (feet stay planted)", () => {
    for (const s of [1, 1.21, 1.42, 1.63]) expect(gaitRate(100, 80 * s, 0.5, false)).toBeCloseTo(gaitRate(100, 80, 0.5, false) / s);
  });

  it("fliers' wingbeat at 1/sqrt(scale), never below 0.8, always beating", () => {
    expect(flierRate(1, 1)).toBe(1);
    expect(flierRate(1, 1.44)).toBeCloseTo(1 / 1.2);
    expect(flierRate(1, 4)).toBe(0.8);
    expect(flierRate(0, 2)).toBe(0);
    expect(vatSrc).toContain("flierRate(spec.rate, d.scale)");
  });
});

describe("armour mask", () => {
  // colours a texture might have at a vertex: green skin, red leather, grey metal, brown leather, ivory, purple cloth, black
  const COLORS = [[0.35, 0.45, 0.3], [0.55, 0.15, 0.1], [0.5, 0.5, 0.52], [0.4, 0.28, 0.16], [0.85, 0.8, 0.7], [0.35, 0.2, 0.4], [0.05, 0.05, 0.05]]
    .map(([r, g, b]) => hsv(r, g, b));
  const sample = (model: string) => {
    const f = (fixture as Record<string, { bones: string[]; mats: string[] }>)[model];
    const vs: VertexInfo[] = [];
    for (const bone of [...f.bones, "weapon"]) for (const mat of [...f.mats, "metal", "wood"]) for (const h of [0.05, 0.2, 0.5, 0.8, 0.95])
      for (const c of [...COLORS, null]) vs.push({ bone, mat, h, e: h, hsv: c });
    return vs.map((v) => armourOf(model, v));
  };

  it("every Horde kind's model has a non-empty mask with both plate and trim", () => {
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      if (VEHICLES.has(kind)) continue;
      expect(ARMOUR[r.model], kind).toBeTruthy();
      const m = sample(r.model);
      expect(m.some((v) => v === 0.5), `${kind} plate`).toBe(true);
      expect(m.some((v) => v === 1), `${kind} trim`).toBe(true);
      expect(m.some((v) => v === 0), `${kind} untouched`).toBe(true);
    }
  });

  it("the beasts darken their hide (hue kept) and cap their tips; the armoured go iron, steel + brass, steel + gilt", () => {
    for (const m of ["troll", "fire-dragon", "harpy"]) expect(ARMOUR[m].hide, m).toBe(true);
    expect(HIDE_VALUE).toEqual([1, 0.9, 0.8, 0.72]);
    const w = tierColors("warrok");
    expect(w.plate.slice(1)).toEqual(["#4f5357", "#8d949c", "#8d949c"]);
    expect(w.trim.slice(1)).toEqual(["#3a3d40", "#b8893b", "#d4a73a"]);
    // tier 3 trim vs tier 0 (untinted) region: gilt differs from dark iron by >= 0.15 in value
    expect(hsv(0xd4 / 255, 0xa7 / 255, 0x3a / 255)[2] - hsv(0x3a / 255, 0x3d / 255, 0x40 / 255)[2]).toBeGreaterThan(0.15);
  });

  it("the owner's pigment (^paint) materials never take the tier", () => {
    expect(vatSrc).toContain('${paint ? "" : TIER_FRAG}');
  });
});

describe("the Catapult Wagon's fittings", () => {
  const box = (n: number) => { // a unit cube's corners and face centres, n x n x n
    const p: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) p.push(i / (n - 1), j / (n - 1), k / (n - 1));
    return p;
  };
  it("wheels, arm and frame get fittings; banner and boulder none; the arm has a tip", () => {
    for (const part of ["wheel0", "arm", "body"] as const) expect(fitMask(part, box(9)).some((v) => v > 0), part).toBe(true);
    expect(fitMask("arm", box(9)).some((v) => v === 1)).toBe(true);
    for (const part of ["banner", "boulder", null] as const) expect(fitMask(part, box(9)).every((v) => v === 0)).toBe(true);
    expect(WAGON_FIT.tip[3]).toBe("#d4a73a");
  });
});

describe("the level-up moment", () => {
  it("<= 40 particles a puff from one fixed pool: the same motes after 100 puffs", () => {
    expect(DUST.perPuff + DUST.grit).toBeLessThanOrEqual(40);
    expect(DUST.cap).toBeLessThanOrEqual(1200);
    const p = new DustPool(DUST.cap, () => 0.5), first = p.motes.slice();
    for (let i = 0; i < 100; i++) { p.puff(i, 0, 60, 75); p.update(0.05); }
    expect(p.motes.length).toBe(DUST.cap);
    expect(p.motes.every((m, i) => m === first[i])).toBe(true);
    expect(p.live).toBeLessThanOrEqual(DUST.cap);
    for (let i = 0; i < 40; i++) p.update(0.05);
    expect(p.live).toBe(0);
  });

  it("dust rises ~0.4 cell and is gone in 0.8 s; grit falls", () => {
    const p = new DustPool(60, () => 0.5);
    p.puff(0, 100, 60, 75);
    p.update(0.5);
    const dust = p.motes.filter((m) => m.on && !m.grit);
    expect(Math.min(...dust.map((m) => m.y))).toBeLessThan(100 - 0.15 * 75);
    expect(Math.min(...dust.map((m) => m.y))).toBeGreaterThan(100 - 0.6 * 75);
    for (let i = 0; i < 10; i++) p.update(0.05);
    expect(p.live).toBe(0);
  });

  it("the building settles 1.04x tall -> 1 over 0.25 s, ease-out, no bounce", () => {
    expect(settleScale(0)).toBeCloseTo(1.04);
    expect(settleScale(0.25)).toBe(1);
    let prev = 1.05;
    for (let t = 0; t < 0.25; t += 0.01) { const s = settleScale(t); expect(s).toBeLessThanOrEqual(prev); expect(s).toBeGreaterThanOrEqual(1); prev = s; }
    expect(settleScale(0.05) - 1).toBeLessThan(0.04 * 0.7); // ease-out: most of it early
  });

  it("castle.ts puffs on the upgrade event; no ring, glow or text", () => {
    const at = castleSrc.indexOf('e.k === "upgrade"');
    const handler = castleSrc.slice(at, castleSrc.indexOf("else if", at + 10));
    expect(handler).toContain("dust.puff(");
    expect(handler).not.toMatch(/ring|glow|text/);
  });
});

describe("hovering a unit shows its level", () => {
  it("finds the unit under the pointer, over its body", () => {
    const us = [{ kind: "footman", x: 100, y: 200, lvl: 4 }, { kind: "troll", x: 300, y: 200, lvl: 10 }];
    expect(unitUnder(us, 100, 180)?.lvl).toBe(4);
    expect(unitUnder(us, 300, 160)?.kind).toBe("troll");
    expect(unitUnder(us, 200, 100)).toBeNull();
    expect(unitLabel("footman", 4)).toBe("Orc Grunt · L4");
    expect(unitLabel("troll", undefined)).toBe("Troll · L1");
  });
});
