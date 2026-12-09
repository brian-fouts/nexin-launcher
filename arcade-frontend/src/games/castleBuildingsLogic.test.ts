import { describe, expect, it } from "vitest";
import { CASTLE_PIECES } from "../td/render/art";
import { PIGMENTS, RECIPES, alphaFaults, imageUnits } from "./castleBuildingsLogic";
import { PIGMENT_CAP, PIGMENT_K, pigmentMul } from "./stoneShader";
import { COLORS } from "../util";
import bakeSrc from "./castleBuildings.ts?raw";
import castleSrc from "./castle.ts?raw";
import blingSrc from "./bling.ts?raw";
import shaderSrc from "./stoneShader.ts?raw";

describe("Castle Squabble's buildings (owner: real towers)", () => {
  it("every building is built from Castle Kit pieces", () => {
    expect(Object.keys(RECIPES).sort()).toEqual(["aerie", "bank", "barracks", "barricade", "fort", "fortress", "kennel", "mage", "range", "roost", "shrine", "stable", "tower", "workshop"]);
    for (const r of Object.values(RECIPES)) {
      const pieces = [...r.stack, ...(r.extras ?? []).flatMap((e) => e.stack ?? [e.piece])];
      for (const p of pieces) expect(CASTLE_PIECES).toContain(p);
    }
  });

  it("no team colour on any building: no tint, flag or banner in RECIPES (owner: pigment shift only)", () => {
    const json = JSON.stringify(RECIPES);
    expect(json).not.toMatch(/"team"|"gold"|tint/);
    expect(json).not.toMatch(/"flag/);
  });

  it("the bake has no team trim, plinth, tinted clone or flag, and renders each kind once per team with the pigment", () => {
    expect(bakeSrc).not.toMatch(/\btrim\b|\bslab\b|BoxGeometry|TINTS|tinted|art\.castle\.flag|this\.teams\[tm\]\s*[,}]/);
    expect(bakeSrc).not.toMatch(/MODEL_LIFT|DEFAULT_LIFT|#5d6470|emissive/);
    expect(bakeSrc).toMatch(/setPigment\(this\.teams\[tm\]\)/);
    expect(bakeSrc).toMatch(/ShadowMaterial/); // the shadow is baked, in the building's shape
    expect(bakeSrc).toMatch(/c\.transparent = false/); // realistic models forced opaque
  });

  it("no owner dot, no 2D shadow disc and no build-area fill under buildings (both games)", () => {
    expect(castleSrc).not.toMatch(/fillStyle = color\(col\);[^\n]*arc\(/);
    expect(castleSrc).not.toMatch(/\/\/ owner\s*$/m);
    expect(castleSrc).not.toMatch(/g2\.ellipse\(x \+ 4, y \+ 6/);
    expect(castleSrc).not.toMatch(/rgba\(255,255,255,\.10\)|rgba\(0,0,0,\.12\)/);
    expect(blingSrc).not.toMatch(/ellipse\(bs\.x \+ 6, bs\.y \+ 12/);
  });

  it("the image is a few cells across, so tall towers fit", () => {
    expect(imageUnits()).toBeGreaterThan(3 * 60);
  });

  it("every unit-spawning building has its own look (owner: completely unique from the others)", () => {
    const spawners = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie"];
    const look = (k: string) => JSON.stringify([RECIPES[k].stack, RECIPES[k].width,
      (RECIPES[k].extras ?? []).map((e) => [e.piece ?? e.stack, Math.round(e.x * 10), Math.round(e.z * 10)])]);
    expect(new Set(spawners.map(look)).size).toBe(spawners.length);
    const silhouettes = spawners.map((k) => `${RECIPES[k].stack.length}:${(RECIPES[k].extras ?? []).filter((e) => e.stack).length}`);
    expect(new Set(silhouettes).size).toBeGreaterThanOrEqual(6); // most differ even in their overall shape
  });

  it("every spawner is its own realistic building (owner: the kit towers didn't match the art style)", () => {
    const spawners = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie"];
    expect(new Set(spawners.map((k) => RECIPES[k].model)).size).toBe(spawners.length);
    for (const k of [...spawners, "tower", "fortress", "fort", "barricade"]) expect(RECIPES[k].model && RECIPES[k].size).toBeTruthy();
    expect(spawners.filter((k) => RECIPES[k].model!.startsWith("log-")).length).toBeLessThanOrEqual(1); // owner: log, at most one
  });
});

describe("ownership = a slight stone pigment shift", () => {
  const lin = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  it("K is slight (0.05, capped; brief max 0.10) and the shader uses one shared uniform, stone stays grey (at most a quarter of the kit hue)", () => {
    expect(PIGMENT_K).toBeGreaterThan(0); expect(PIGMENT_K).toBeLessThanOrEqual(0.08);
    expect(shaderSrc).toMatch(/uPigment = PIGMENT;/);
    expect(Number(/mix\(vec3\(g0\), diffuseColor\.rgb, ([0-9.]+)\)/.exec(shaderSrc)![1])).toBeLessThanOrEqual(0.25);
  });
  it("West reads faintly warm, East faintly cool, luminance within 3%", () => {
    const [w, e] = PIGMENTS.map((p) => pigmentMul(lin(p)));
    expect(w[0]).toBeGreaterThan(w[2]);
    expect(e[2]).toBeGreaterThan(e[0]);
    for (const m of [w, e]) {
      expect(Math.abs(m[0] * 0.299 + m[1] * 0.587 + m[2] * 0.114 - 1)).toBeLessThan(0.03);
      for (const x of m) expect(Math.abs(x - 1)).toBeLessThan(0.25);
    }
  });
  it("the shift is capped: no channel of any team's or Bling player's stone moves more than 2.5% (no mauve, pink, olive)", () => {
    expect(PIGMENT_CAP).toBeLessThanOrEqual(0.03);
    for (const hex of [...PIGMENTS, ...COLORS.slice(0, 8)]) {
      const m = pigmentMul(lin(hex));
      for (const x of m) expect(Math.abs(x - 1), hex).toBeLessThanOrEqual(PIGMENT_CAP + 1e-9);
      expect(Math.abs(m[0] * 0.299 + m[1] * 0.587 + m[2] * 0.114 - 1), hex).toBeLessThan(1e-9); // same brightness
    }
  });
});

describe("baked sprite alpha (no halo, no sticker edge)", () => {
  /** A 40x40 sprite: a solid building square with a 1 px anti-aliased edge, a black shadow at 35% beside it. */
  function sprite(halo: boolean): Uint8ClampedArray {
    const W = 40, d = new Uint8ClampedArray(W * W * 4);
    const set = (x: number, y: number, r: number, g: number, b: number, a: number) => { const i = (y * W + x) * 4; d.set([r, g, b, a], i); };
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      if (x >= 10 && x < 20 && y >= 10 && y < 20) set(x, y, 128, 128, 124, 255);
      else if ((x === 9 || x === 20) && y >= 10 && y < 20) set(x, y, 128, 128, 124, 120); // AA edge
      else if (x >= 21 && x < 30 && y >= 12 && y < 20) set(x, y, 0, 0, 0, 89); // baked shadow
      else if (halo && x >= 4 && x < 36 && y >= 4 && y < 36) set(x, y, 154, 148, 138, 60); // a pale plinth/halo
    }
    return d;
  }
  it("a clean bake passes; a pale halo or plinth round it fails", () => {
    expect(alphaFaults(sprite(false), 40, 40)).toBe(0);
    expect(alphaFaults(sprite(true), 40, 40)).toBeGreaterThan(100);
  });
});
