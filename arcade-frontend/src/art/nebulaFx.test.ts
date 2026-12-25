import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { MAX_QUADS, NebulaFx, srgb } from "./nebulaFx";

const count = (draw: (fx: NebulaFx) => void) => { const fx = new NebulaFx(new Texture()); fx.begin(); draw(fx); return fx.over.count + fx.under.count; };

describe("Nexin Nebula effects", () => {
  it("twelve Scouts firing, every shot landing on the station, stay under 600 quads (tech F)", () => {
    const n = count((fx) => {
      for (let i = 0; i < 12 * 8 * 0.68; i++) fx.slug(i, 0, 0, "#3d86ff");
      for (let i = 0; i < 12 * 8 * 0.35; i++) fx.impact(i, 0, 0, "#3d86ff", 19, (i % 34) / 34, i);
      for (let i = 0; i < 12; i++) { fx.muzzle(i, 0, 0, "#3d86ff", 14, 0.2); fx.shipShadow(i, 0, 0, 60, 9); fx.jet(i, 0, 0, 24, 9, 1, 0); }
      for (let i = 0; i < 8; i++) { fx.shell(i, 0, 0, "#3d86ff"); fx.burn(i, 0, 19, 1, i); }
    });
    expect(n).toBeLessThan(600); expect(n).toBeLessThan(MAX_QUADS);
  });
  it("a colour's parts are worked out once, not anew every frame", () => {
    expect(srgb("#3d86ff")).toBe(srgb("#3d86ff")); expect(srgb("#ff0080")).toEqual([1, 0, 128 / 255]);
  });
  it("a hit has gone when its life ends", () => {
    expect(count((fx) => fx.impact(0, 0, 0, "#3d86ff", 19, 1, 3))).toBe(0);
  });
});
