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
  const c = "#3d86ff";
  it("twelve full Scouts with needle guns at a burning station, one ship going down and two launching: no more than bare ones", () => {
    const n = count((fx) => {
      for (let i = 0; i < 12 * 8 * (460 / 900); i++) fx.needle(i, 0, 0, c);
      for (let i = 0; i < 12 * 8 * 0.4; i++) fx.stuck(i, 0, 0, c, (i % 38) / 38, 4, i); // every needle in a hull, the streaks long
      for (let i = 0; i < 12; i++) { fx.muzzle(i, 0, 0, c, 14, 0.2); fx.shipShadow(i, 0, 0, 60, 9); fx.jet(i, 0, 0, 24, 9, 1, 0); fx.burn(i, 0, 9, 1, i); }
      for (let i = 0; i < 4; i++) { fx.shell(i, 0, 0, c); fx.shell(i, 9, 0, c); fx.burn(i, 0, 19, 1, i); fx.burn(i, 0, 14, 1, i); }
      for (let i = 0; i < 2; i++) { fx.jet(i, 0, 0, 80, 20, 1, 0); fx.backwash(i, 0, 0, 92, 0.3); }
      fx.blast(0, 0, 46, 0.2, 1); fx.shards(0, 0, 34, 0.2, 1, null);
    });
    expect(n).toBeLessThan(600);
  });
  it("a repair bot needs twelve quiet seconds, so it never welds while its ship fights: twelve at once stay far under the limit", () => {
    expect(count((fx) => { for (let i = 0; i < 12; i++) fx.weld(i, 0, 1, i); })).toBeLessThan(80);
  });
  it("a colour's parts are worked out once, not anew every frame", () => {
    expect(srgb("#3d86ff")).toBe(srgb("#3d86ff")); expect(srgb("#ff0080")).toEqual([1, 0, 128 / 255]);
  });
  it("a hit has gone when its life ends", () => {
    expect(count((fx) => fx.impact(0, 0, 0, "#3d86ff", 19, 1, 3))).toBe(0);
  });
});
