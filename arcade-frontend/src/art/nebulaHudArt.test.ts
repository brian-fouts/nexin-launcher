// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atlasProblems, hasAtlas } from "../games/shopLogic";
import { emblemStyle, MiniMap, NEBULA_SHOP_KEYS, nebulaShopAtlas, HUD_GUNS, NEBULA_SHEET, NEBULA_CROSSHAIR, nebulaCrosshair } from "./nebulaHudArt";
import { NEBULA_TEAMS } from "./nebulaMaterial";

const DIR = "public/art-textures/nebula/";
/** A WebP's size in px (VP8X, VP8L or VP8 header). */
function webp(name: string): [number, number] {
  const b = readFileSync(DIR + name), kind = b.toString("latin1", 12, 16);
  if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === "VP8L") { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

describe("Nexin Nebula HUD pictures", () => {
  it("every sheet is there, at the size the code cuts it by", () => {
    for (const [f, w, h] of [["hud_marks.webp", 512, 208], ["hud_marks2.webp", 1024, 416], ["hud_pics.webp", 832, 784], ["hud_map.webp", 292, 292]] as const) { expect(existsSync(DIR + f), f).toBe(true); expect(webp(f), f).toEqual([w, h]); }
  });
  it("a picture for everything the garage sells, one sheet a team, loaded by its own content's name", () => {
    const items = ["scout", "dreadnought", "shock", "interceptor", "gunship", "focus", "charged", "fighter", "frigate", "rail", "remote", "needle", ...["engine", "shield", "repair"].flatMap((p) => [1, 2, 3].map((n) => p + n))]; // arcade-backend nebula.py `offer`
    for (let team = 0; team < 4; team++) {
      const game = nebulaShopAtlas(team), dir = `public/sprites/${game}/`, a = JSON.parse(readFileSync(dir + "shop.json", "utf8"));
      expect([...NEBULA_SHOP_KEYS].sort()).toEqual([...items].sort()); expect(atlasProblems(a, items), game).toEqual([]); expect(hasAtlas(game)).toBe(true);
      expect(a.image).toMatch(/^shop-[0-9a-f]{8}\.webp$/); expect(existsSync(dir + a.image)).toBe(true); expect(readFileSync(dir + a.image).length).toBeLessThan(200_000);
NEBULA_SHEET.forEach((k, i) => expect(a.frames[k], k).toEqual({ x: (i % 5) * 160, y: Math.floor(i / 5) * 160, w: 160, h: 160 })); // the rack and the gun tile cut it by these places
      expect(Object.keys(a.frames)).toHaveLength(NEBULA_SHEET.length); for (const g of HUD_GUNS) expect(["base", "needle"].includes(g) || g in a.frames, g).toBe(true); expect(a).toMatchObject({ width: 800, height: 960 });
    }
  });
  it("four different emblems, each its own place on the sheet", () => {
    for (const size of ["score", "row", "big"] as const) expect(new Set(NEBULA_TEAMS.map((_, t) => emblemStyle(t, size))).size).toBe(4);
    expect(new Set(NEBULA_TEAMS.map((t) => t.emblem)).size).toBe(4);
  });
  it("you are always in the middle of the minimap, and crossing the map's edge moves nothing", () => {
    const S = MiniMap.SIZE;
    for (const x of [0, 5999.5, 3000]) expect(MiniMap.at({ size: 6000, x, y: x }, x, x)).toEqual([S / 2, S / 2]);
    const a = MiniMap.at({ size: 6000, x: 5999, y: 200 }, 300, 100), b = MiniMap.at({ size: 6000, x: 1, y: 200 }, 300, 100);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.1);
  });
  it("what lies further off waits inside the plate's edge", () => {
    for (let i = 0; i < 40; i++) for (const v of MiniMap.at({ size: 6000, x: 100, y: 4000 }, i * 150, i * 97)) { expect(v).toBeGreaterThan(MiniMap.EDGE); expect(v).toBeLessThan(MiniMap.SIZE - MiniMap.EDGE); }
  });
  it("the crosshair changes colour and shape over an enemy, with its hot spot in the middle", () => {
    const a = nebulaCrosshair(false), b = nebulaCrosshair(true);
    expect(a).toContain(encodeURIComponent(NEBULA_CROSSHAIR.idle)); expect(b).toContain(encodeURIComponent(NEBULA_CROSSHAIR.enemy)); expect(a).not.toBe(b);
    for (const c of [a, b]) expect(c).toMatch(/\) 16 16, crosshair$/);
  });
});
