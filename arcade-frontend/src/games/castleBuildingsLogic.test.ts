import { describe, expect, it } from "vitest";
import { CELL_UNITS, KIT_PIECES, PIECE_BOX, PIGMENTS, RECIPES, TILE_UNITS, alphaFaults, bounds, grainScale, imageUnits } from "./castleBuildingsLogic";
import * as logic from "./castleBuildingsLogic";
import { CASTLE_VIEW, spriteSize } from "./castleLook";
import { PIGMENT_CAP, PIGMENT_K, pigmentMul } from "./stoneShader";
import { COLORS } from "../util";
import bakeSrc from "./castleBuildings.ts?raw";
import castleSrc from "./castle.ts?raw";
import blingSrc from "./bling.ts?raw";
import shaderSrc from "./stoneShader.ts?raw";
import spriteSrc from "./castleSprite.ts?raw";

const SPAWNERS = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie"];
const SQUABBLE = [...SPAWNERS, "tower", "shrine", "bank"];

describe("buildings in the castle style (plan 2026-12-08 step 9)", () => {
  it("every building is built from Castle Kit pieces only, all of them in the repo", () => {
    expect(Object.keys(RECIPES).sort()).toEqual(["aerie", "bank", "barracks", "barricade", "fort", "fortress", "kennel", "mage", "range", "roost", "shrine", "stable", "tower", "workshop"]);
    const files = Object.keys(import.meta.glob("../../public/models/castle/*.glb")).map((f) => f.split("/").pop()!.replace(".glb", ""));
    for (const p of KIT_PIECES) expect(files, p).toContain(p);
    for (const p of Object.keys(PIECE_BOX)) expect(KIT_PIECES).toContain(p);
    for (const [k, r] of Object.entries(RECIPES)) {
      expect(r.parts.length + (r.castle ? 1 : 0), k).toBeGreaterThan(0);
      for (const q of r.parts) expect(KIT_PIECES, k).toContain(q.piece);
    }
    expect(RECIPES.fortress.castle).toBeTruthy(); // Bling's Garage = the main castle, smaller
  });

  it("no realistic models left: MODELS gone, no /art/buildings load, only the kit's .glb files", () => {
    expect((logic as Record<string, unknown>).MODELS).toBeUndefined();
    expect(JSON.stringify(RECIPES)).not.toMatch(/"model"|"size"/);
    for (const src of [bakeSrc, castleSrc, blingSrc]) expect(src).not.toMatch(/art\/buildings/);
    expect(bakeSrc).toMatch(/models\/castle\/\$\{n\}\.glb/);
  });

  it("one geometry and one shared stone material per building (tech D3), sprites at most 512 px", () => {
    expect(bakeSrc).toMatch(/mergeGeometries/);
    expect((bakeSrc.match(/\bstone\(/g) ?? []).length).toBe(1); // the one shared material
    expect(Number(/const PX = (\d+)/.exec(bakeSrc)![1])).toBeLessThanOrEqual(512);
  });

  it("no team colour on any building: no tint, flag or banner in RECIPES (owner: pigment shift only)", () => {
    const json = JSON.stringify(RECIPES);
    expect(json).not.toMatch(/"team"|"gold"|tint/);
    expect(json).not.toMatch(/"flag/);
    expect(bakeSrc).toMatch(/flag: none, "flag-banner-long": none/); // the Garage castle without its flags
  });

  it("the bake has no team trim, plinth, tinted clone or flag, and renders each kind once per team with the pigment", () => {
    expect(bakeSrc).not.toMatch(/\btrim\b|\bslab\b[^)]|BoxGeometry|TINTS|tinted|art\.castle\.flag|this\.teams\[tm\]\s*[,}]/);
    expect(bakeSrc).not.toMatch(/MODEL_LIFT|DEFAULT_LIFT|#5d6470|emissive/);
    expect(bakeSrc).toMatch(/setPigment\(this\.teams\[tm\]\)/);
    expect(bakeSrc).toMatch(/ShadowMaterial/); // the shadow is baked, in the building's shape
  });

  it("no owner dot, no 2D shadow disc and no build-area fill under buildings (both games)", () => {
    expect(castleSrc).not.toMatch(/fillStyle = color\(col\);[^\n]*arc\(/);
    expect(castleSrc).not.toMatch(/\/\/ owner\s*$/m);
    expect(castleSrc).not.toMatch(/g2\.ellipse\(x \+ 4, y \+ 6/);
    expect(castleSrc).not.toMatch(/rgba\(255,255,255,\.10\)|rgba\(0,0,0,\.12\)/);
    expect(blingSrc).not.toMatch(/ellipse\(bs\.x \+ 6, bs\.y \+ 12/);
  });

  it("no map emoji on a baked building (each spawner has its own silhouette)", () => {
    const at = castleSrc.indexOf("const img = towers?.get");
    expect(at).toBeGreaterThan(0);
    expect(castleSrc.slice(at, castleSrc.indexOf("continue;", at))).not.toMatch(/ICON|fillText/);
  });

  it("the image is a few cells across, so tall towers fit", () => {
    expect(imageUnits()).toBeGreaterThan(3 * 60);
  });

  it("every spawner has its own look and its own overall shape (owner: completely unique from the others)", () => {
    const look = (k: string) => JSON.stringify(RECIPES[k].parts.map((q) => [q.piece, Math.round(q.x * 10), Math.round(q.z * 10)]));
    expect(new Set(SPAWNERS.map(look)).size).toBe(SPAWNERS.length);
    const shape = (k: string) => { const b = bounds(RECIPES[k]); return `${Math.round(b.half * 10)}:${Math.round(b.height * 5)}:${[...new Set(RECIPES[k].parts.map((q) => q.piece))].sort()}`; };
    expect(new Set(SPAWNERS.map(shape)).size).toBe(SPAWNERS.length);
  });

  it("Troll Quarry is the widest low building; Goblin Den a low wide mound with a door (art-director, step 9 review)", () => {
    const q = bounds(RECIPES.workshop), d = bounds(RECIPES.kennel);
    for (const k of SQUABBLE) expect(q.half, k).toBeGreaterThanOrEqual(bounds(RECIPES[k]).half - 1e-9);
    expect(q.height).toBeLessThan(0.7);
    expect(RECIPES.workshop.parts.filter((p) => p.piece === "rocks-large").length).toBeGreaterThanOrEqual(5);
    const gate = RECIPES.workshop.parts.find((p) => p.piece === "wall-narrow-gate")!;
    expect(gate.sx).toBeLessThan(Math.max(...RECIPES.workshop.parts.filter((p) => p.piece === "rocks-large").map((p) => p.sx)));
    expect(d.half).toBeGreaterThan(0.45);
    expect(d.height).toBeLessThan(0.45);
    expect(RECIPES.kennel.parts.map((p) => p.piece)).toEqual(expect.arrayContaining(["wall-doorway", "gate"]));
  });

  it("rocks in the walls' stone tone and a dark door, through the one material's vertex shade", () => {
    expect(bakeSrc).toMatch(/vertexColors = true/);
    expect(bakeSrc).toMatch(/ROCK_SHADE = \[/);
    expect(bakeSrc).toMatch(/DOOR_SHADE = 0\.\d/);
  });

  it("scale: buildings 1.25x (a kit tile 52 -> 65 units), none wider than its 75-unit cell; the Arrow Tower about a corner tower's height, below the keep", () => {
    expect(TILE_UNITS).toBe(52 * 1.25);
    expect(CELL_UNITS).toBe(60 * 1.25);
    for (const k of SQUABBLE) expect(bounds(RECIPES[k]).half * 2 * TILE_UNITS, k).toBeLessThanOrEqual(CELL_UNITS);
    // the castle in game units: a castle unit = spriteSize(60) / (2 CASTLE_VIEW); corner towers ~14.5 castle units tall, keep ~21.4
    const cu = spriteSize(60) / (2 * CASTLE_VIEW), towerH = bounds(RECIPES.tower).height * TILE_UNITS;
    expect(towerH).toBeGreaterThan(14.5 * cu * 0.75);
    expect(towerH).toBeLessThan(21.4 * cu);
  });

  it("the stone grain repeats as on the main castle (castleSprite stoneAll 0.08 per castle unit)", () => {
    expect(spriteSrc).toMatch(/stoneAll\(next\.group, rock, 0\.08\)/);
    const castleRepeat = (1 / 0.08) * spriteSize(60) / (2 * CASTLE_VIEW);
    expect(TILE_UNITS / grainScale()).toBeCloseTo(castleRepeat, 0);
    expect(grainScale(1.9)).toBeCloseTo(1.9 * grainScale());
  });

  it("Bling draws each kind at its recipe's draw scale (so the grain matches)", () => {
    for (const k of ["fortress", "fort", "barricade"]) {
      const d = String(RECIPES[k].draw);
      expect(blingSrc.includes(`U * ${d}, U * ${d}`), k).toBe(true);
    }
  });

  it("the same light as the main castle: sun colour and strength, a neutral (not warm) sun", () => {
    const sun = (src: string) => /new THREE\.DirectionalLight\("(#[0-9a-f]+)", ([0-9.]+)\)/.exec(src)!.slice(1);
    expect(sun(bakeSrc)).toEqual(sun(spriteSrc));
    const [r, , b] = [1, 3, 5].map((i) => parseInt(sun(bakeSrc)[0].slice(i, i + 2), 16));
    expect(r - b).toBeLessThanOrEqual(20);
    expect(spriteSrc).toMatch(/shadow\.bias = -0\.0005/); // no shadow acne darkening the castle's walls
  });
});

describe("ownership = a slight stone pigment shift", () => {
  const lin = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  it("K is slight (0.05, capped; brief max 0.10) and the shader uses one shared uniform, stone stays grey (at most a quarter of the kit hue)", () => {
    expect(PIGMENT_K).toBeGreaterThan(0); expect(PIGMENT_K).toBeLessThanOrEqual(0.08);
    expect(shaderSrc).toMatch(/uPigment = PIGMENT;/);
    expect(Number(/mix\(vec3\(g0\), diffuseColor\.rgb, ([0-9.]+)\)/.exec(shaderSrc)![1])).toBeLessThanOrEqual(0.05); // neutral (art-director: walls read beige)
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
