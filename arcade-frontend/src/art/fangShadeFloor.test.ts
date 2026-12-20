// Art 20 (2026-12-20): the moonlit forest floor read 0.04 on screen (target 0.06). The ground under trees (and in a
// building's shadow) gets a shade floor, like VAMP_FLOOR: at least SHADE_FLOOR.k / exposure of light in the moon's
// colour, the albedo multiplying it (its texture kept). The sky fill is unchanged. The noon key (art 20 call 2): the
// sun and the sky fill raised together.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SHADE_FLOOR, TexCache, flooredLight, groundMaterial, shadeFloorAt } from "./fangMaterials";
import { LIGHT_KEYS } from "./fangLogic";

describe("the ground's shade floor (art 20 call 1)", () => {
  it("k solved on the bench (0.9: night forest floor ~0.06), scaled by the exposure; lit ground untouched", () => {
    expect(SHADE_FLOOR.k).toBe(0.9);
    expect(shadeFloorAt(LIGHT_KEYS.night.exposure)).toBeCloseTo(0.9 / LIGHT_KEYS.night.exposure, 9);
    expect(shadeFloorAt(2)).toBeLessThan(shadeFloorAt(1));
    expect(flooredLight(0.05, 1.9)).toBeCloseTo(0.9 / 1.9, 9); // shade: lifted to the floor
    expect(flooredLight(3, 1.9)).toBe(3); // moonlit or pool-lit ground: unchanged
  });
  it("in the ground shader after the torch pools: light only (the albedo multiplies it), a uniform the scene sets", () => {
    const m = groundMaterial(new TexCache(() => {})); // files never arrive: the stand-ins
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
    m.onBeforeCompile(sh, undefined as any);
    const f = sh.fragmentShader as string;
    expect(f).toContain("max(0.0, gShadeFloor - fangHave) * gShadeFloorC * fangBr");
    expect(f.indexOf("gShadeFloor - fangHave")).toBeGreaterThan(f.indexOf("fangPoolLight(")); // pools first
    expect(f).not.toMatch(/totalEmissiveRadiance \+=/);
    expect(m.userData.shadeFloor).toBe(sh.uniforms.gShadeFloor);
  });
});

describe("the noon key (art 20 call 2)", () => {
  it("sun 1.45 and sky fill 0.56 (x1.45 and x1.24 together), less tinted", () => {
    expect(LIGHT_KEYS.day.sun).toMatchObject({ color: "#fffaf4", intensity: 1.45 });
    expect(LIGHT_KEYS.day.hemi).toMatchObject({ sky: "#bccadc", intensity: 0.56 });
  });
});
