// Castle Squabble unit levels (docs/art/castle-levels.md "Units" and "Level-up moment", tech L4; plan 2026-12-12 step 5):
// the tier per level, the size cap under the castle wall, the clip rates, every kind's armour mask, the wagon's
// fittings, the level-up dust pool and settle, and the unit hover.
import { describe, expect, it } from "vitest";
import { ARMOUR, HIDE_VALUE, L10_HEIGHT, MAX_GROW, MODEL_HEIGHT, MIN_GROW, TIER_FRAG, TIER_PAINT_FRAG, armourOf, flierRate, hsv, levelScale, maxUnitScale, tierColors, unitTier,
  type VertexInfo } from "./castleUnitTier";
import { CASTLE_ROSTER, VEHICLES } from "./castleUnitsLogic";
import { gaitRate } from "../td/render/horde";
import { DUST, DustPool, settleScale } from "./castleDust";
import { WAGON_FIT, fitBox, fitMask } from "./catapultWagonLogic";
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

describe("size: every kind grows, 1.35x-1.63x by L10, at most ~140 units tall", () => {
  it("S10 = clamp(140 / L1 height, 1.35, 1.63)", () => {
    for (const h of [20, 60, 80, 88, 92, 100, 200]) expect(maxUnitScale(h)).toBeCloseTo(Math.min(MAX_GROW, Math.max(MIN_GROW, L10_HEIGHT / h)));
  });

  it("the brief's L10 table: Grunt/Goblin/Archer/Shaman/Dragon/Harpy 1.63, Centaur 1.59, Minotaur 1.52, Troll 1.40", () => {
    for (const k of ["footman", "raider", "bowman", "wizard", "drake", "wyrm"]) expect(kindScale(k, 10), k).toBeCloseTo(1.63, 2);
    expect(kindScale("archer", 10)).toBeCloseTo(140 / 88, 2);
    expect(kindScale("knight", 10)).toBeCloseTo(140 / 92, 2);
    expect(kindScale("troll", 10)).toBeCloseTo(1.4, 2);
  });

  it("the Menagerie's model heights are the roster's", () => {
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) expect(MODEL_HEIGHT[VEHICLES.has(kind) ? "wagon" : r.model], kind).toBe(r.height);
  });

  it("linear in level from 1 at L1; bigger at L4, L7 and L10", () => {
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      expect(kindScale(kind, 1)).toBe(1);
      const s10 = kindScale(kind, 10);
      expect(s10, kind).toBeGreaterThanOrEqual(MIN_GROW - 1e-9);
      expect(s10, kind).toBeLessThanOrEqual(MAX_GROW + 1e-9);
      expect(r.height * s10 <= L10_HEIGHT + 1e-6 || s10 === MIN_GROW, kind).toBe(true);
      expect(kindScale(kind, 4)).toBeCloseTo(1 + (s10 - 1) / 3);
      for (const l of [4, 7, 10]) expect(kindScale(kind, l)).toBeGreaterThan(kindScale(kind, l - 3));
    }
    expect(levelScale(80, 7)).toBeCloseTo(1 + 0.63 * 6 / 9);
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
    expect(vatSrc).toMatch(/flierRate\(spec\.rate, d\.scale\)/i); // the base of the march beat (art step 3: levelFlierRate)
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

  it("the Dark Shaman's gilt stays on its hem, cuffs and hood (not the legs)", () => {
    const v = (bone: string, h: number, hsvC: [number, number, number]) => armourOf("nightshade", { bone, mat: "Nightshade_MAT", h, e: h, hsv: hsvC });
    const plum: [number, number, number] = [0.9, 0.4, 0.3], grey: [number, number, number] = [0.6, 0.05, 0.5];
    expect(v("mixamorigLeftLeg", 0.1, plum)).toBe(0.5); // the robe's hem
    expect(v("mixamorigLeftLeg", 0.1, grey)).toBe(0); // the leg under it
    expect(v("mixamorigLeftLeg", 0.3, plum)).toBe(0); // the lower robe above the hem
  });

  it("the beasts darken their hide (hue kept) and cap their tips; the armoured go iron, steel + brass, steel + gilt", () => {
    for (const m of ["troll", "fire-dragon", "harpy"]) expect(ARMOUR[m].hide, m).toBe(true);
    expect(HIDE_VALUE).toEqual([1, 0.9, 0.8, 0.72]);
    const w = tierColors("warrok");
    expect(w.plate.slice(1)).toEqual(["#4f5357", "#7d848c", "#a5adb6"]);
    expect(w.trim.slice(1)).toEqual(["#3a3d40", "#b8893b", "#d4a73a"]);
    // tier 3 trim vs tier 0 (untinted) region: gilt differs from dark iron by >= 0.15 in value
    expect(hsv(0xd4 / 255, 0xa7 / 255, 0x3a / 255)[2] - hsv(0x3a / 255, 0x3d / 255, 0x40 / 255)[2]).toBeGreaterThan(0.15);
    // L10 vs L7 on the masked region: the plate (most of it) is >= 0.15 lighter, for every armoured kind
    const v = (c: string) => hsv(...([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number]))[2];
    for (const m of ["warrok", "archer", "goblin", "centaur", "minotaur", "nightshade"]) {
      const t = tierColors(m);
      expect(Math.abs(v(t.plate[3]) - v(t.plate[2])), m).toBeGreaterThanOrEqual(0.15);
    }
  });

  it("the owner's pigment (^paint) materials never take the tier", () => {
    expect(vatSrc).toContain('${paint ? TIER_PAINT_FRAG : TIER_FRAG}');
    expect(TIER_PAINT_FRAG).toContain("uTierHide > 0.5"); // only a beast's darkening, never a recolour
    expect(TIER_PAINT_FRAG).not.toMatch(/uTierPlate|uTierTrim/);
    expect(TIER_PAINT_FRAG).toContain("mix(vec3(dot(diffuseColor.rgb"); // value only: chroma pulled back as it darkens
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
    expect(WAGON_FIT.fitting[2]).toBe("#b8893b"); // aged brass
    // the frame's plates and the arm's finial come from the fragment's position in the part (a beam has no middle vertices)
    expect(fitBox("body", box(2))).toEqual([1, 0.5, 0.5, 0.5, 0.5]);
    expect(fitBox("arm", box(2))).toEqual([2, 0, 1, 0, 0]);
    expect(fitBox("wheel0", box(2))[0]).toBe(0);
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
