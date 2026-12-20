// Art 20 round 2, next step (2026-12-20): at night the tree crowns beside the forest path read 0.006 (brief 1.4: no
// screen region under 0.04). The leaf and needle cards get a moon floor (CROWN_FLOOR, the same family as SHADE_FLOOR
// and VAMP_FLOOR): light from the moon's direction, cool, the leaf's brightness kept; no glow, rim, outline, light or
// draw call, and nothing by day. Bench (art-work/fang/moon-crowns-r1): crowns right of the path 0.005 -> 0.052.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CROWN_FLOOR, CROWN_FLOOR_U, TexCache, crownFloorAt, crownFloored, foliageMaterial, setCrownFloor } from "./fangMaterials";
import { LIGHT_KEYS } from "./fangLogic";

const compiled = (m: THREE.Material, lights = 1) => {
  const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
  m.onBeforeCompile(sh, undefined as any);
  return { sh, f: sh.fragmentShader as string, lights };
};

describe("the crowns' moon floor (art 20 round 2)", () => {
  it("k solved on the bench, scaled by the exposure and the look's night; 0 by day and at night = 0", () => {
    expect(CROWN_FLOOR.k).toBe(1.7);
    const n = LIGHT_KEYS.night.exposure;
    expect(crownFloorAt(n, 1)).toBeCloseTo(1.7 / n, 9);
    expect(crownFloorAt(n, 0.5)).toBeCloseTo(0.85 / n, 9); // dusk / dawn: fades with the night
    for (const k of Object.values(LIGHT_KEYS)) expect(crownFloorAt(k.exposure, 0)).toBe(0); // the day look untouched
    setCrownFloor(LIGHT_KEYS.day.exposure, 0); expect(CROWN_FLOOR_U.value).toBe(0);
    setCrownFloor(n, 1); expect(CROWN_FLOOR_U.value).toBeCloseTo(1.7 / n, 9);
    setCrownFloor(1, 0);
  });
  it("from the moon: cards facing it get the floor, undersides almost none, lit cards keep their light", () => {
    const n = LIGHT_KEYS.night.exposure, full = crownFloorAt(n, 1);
    expect(crownFloored(0, 1, n, 1)).toBeCloseTo(full, 9);
    expect(crownFloored(0, 0.2, n, 1)).toBeCloseTo(full, 9);
    expect(crownFloored(0, -1, n, 1)).toBeLessThan(full * 0.05); // the underside, facing straight away
    expect(crownFloored(0, -0.45, n, 1)).toBeGreaterThan(full * 0.4); // a side turned from the moon: lit through
    expect(crownFloored(3, 1, n, 1)).toBe(3);
    expect(crownFloored(0, 1, LIGHT_KEYS.day.exposure, 0)).toBe(0);
  });
  it("cool: the moon's colour, the leaf's brightness (not its hue) times it", () => {
    const c = new THREE.Color(CROWN_FLOOR.color);
    expect(c.b).toBeGreaterThan(c.r);
    expect(CROWN_FLOOR.color).toBe("#9fb3d9"); // SHADE_FLOOR's and the night key's moon
    expect(CROWN_FLOOR.screen).toBeGreaterThanOrEqual(0.05);
    expect(CROWN_FLOOR.screen).toBeLessThanOrEqual(0.08);
  });
  it("in the foliage shader: light only, after the lights, guarded by the moon (directional light 0), one shared uniform", () => {
    const tex = new TexCache(() => {});
    const a = foliageMaterial(tex, "oak_leaves.png"), b = foliageMaterial(tex, "spruce_branch.png", "#d6dccf");
    const { sh, f } = compiled(a);
    expect(f).toContain("max(0.0, cFloor * fangNl - fangHave) * cFloorC * fangB;");
    expect(f).toContain("dot(normal, directionalLights[0].direction)");
    expect(f).toMatch(/#if NUM_DIR_LIGHTS > 0\s+if \(cFloor > 0\.0\)/); // no moon (the far LOD's bake): nothing
    expect(f.indexOf("cFloor * fangNl")).toBeLessThan(f.indexOf("#include <aomap_fragment>"));
    expect(f).toContain("normal = normalize( vNormal );"); // cardNormals kept
    expect(f).not.toMatch(/totalEmissiveRadiance \+=|gl_FragColor\.rgb \+=/); // no glow, rim or outline
    expect(sh.uniforms.cFloor).toBe(CROWN_FLOOR_U);
    expect(compiled(b).sh.uniforms.cFloor).toBe(CROWN_FLOOR_U);
    expect(a.customProgramCacheKey()).toBe("fang-card-moon");
  });
  it("the clone a forest makes (fangTrees own()) keeps the floor", () => {
    const m = foliageMaterial(new TexCache(() => {}), "oak_leaves.png"), c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
    expect(compiled(c).sh.uniforms.cFloor).toBe(CROWN_FLOOR_U);
  });
  it("the scene sets it every frame from the light key's exposure and the look's night", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("../games/fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("setCrownFloor(k.exposure, look.night);");
  });
});
